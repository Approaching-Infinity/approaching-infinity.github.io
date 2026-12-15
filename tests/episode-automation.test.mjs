import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { syncFeed } from '../scripts/sync-episodes.mjs';
import { publicTitle, episodeDescription, episodeGuest, listeningCue } from '../scripts/episode-editorial.mjs';
import { makeTranscript, captions, passages, publisherAudio } from '../scripts/episode-transcript.mjs';
import { profileLinks, profileImage, guestPortrait } from '../scripts/episode-portrait.mjs';
import { episodeNotes } from '../scripts/episode-feed-content.mjs';
import { missingCuratedMetadata } from '../scripts/check-episode-metadata.mjs';

const media = 'https://d3ctxlq1ktw2nl.cloudfront.net/staging/episode.mp3';
const audio = 'https://anchor.fm/s/aaecdd08/podcast/play/998/' + encodeURIComponent(media);
const title = 'How Teams Make Decisions with Julie Donovan';
const body = '<p>Justin welcomes Julie Donovan to explore how teams weigh the risks of a new project.</p>' +
  '<p>Support and Connect with Julie</p><a href="https://www.example.org/">Company</a>' +
  '<p>Follow Approaching Infinity</p><p>What about the show?</p>';
const photo = '<img alt="Julie Donovan" src="/julie-donovan-headshot.jpg">';
const track = '1\r\n00:00:00,700 --> 00:00:03,600\r\nHow do you\r\nmake a decision?\r\n\r\n2\r\n00:00:04,010 --> 00:00:12,000\r\nWe find one way to test our idea &amp; start small.';
const item = { title, enclosure: { '@_url': audio }, 'itunes:duration': '00:00:12', 'podcast:transcript': { '@_url': 'fixture' } };
const feed = '<rss><channel><item><title>Approaching Infinity S1E99: ' + title +
  '</title><pubDate>Tue, 15 Dec 2026 10:00:00 GMT</pubDate><guid>id99</guid><itunes:episode>99</itunes:episode>' +
  '<description><![CDATA[' + body + ']]></description><itunes:duration>12</itunes:duration>' +
  '<enclosure url="' + audio + '"/><itunes:image href="https://example.org/show-logo.jpg"/></item></channel></rss>';

test('title, description and listening cue keep the episode identity and use only publisher text', () => {
  for (const prefix of ['Approaching Infinity S1E99: ', 'Season 1, Episode 99 - ', 'S1E99 | ']) {
    assert.equal(publicTitle(prefix + title, 99), title);
  }
  assert.equal(publicTitle('S1E13: Guest on Another Show', 0), 'S1E13: Guest on Another Show');
  assert.equal(publicTitle('S2E99: Other', 99), 'S2E99: Other');
  assert.equal(episodeDescription('S1E99. A story', title, 99, 1), 'S1E99. A story');
  assert.equal(episodeGuest(item, title, episodeNotes(body)), 'Julie Donovan');
  assert.equal(episodeGuest(item, title, episodeNotes('Unrelated person')), undefined);
  assert.deepEqual(listeningCue(episodeNotes(body), title), { listenerSummary: 'Learn how teams weigh the risks of a new project.' });
  assert.deepEqual(listeningCue(episodeNotes('<p>Why listen: What can we test this week?</p>'), title),
    { listenerQuestion: 'What can we test this week?' });
  assert.ok(!listeningCue(episodeNotes('In this episode ' + 'a'.repeat(240) + '.'), title).listenerSummary.includes('…'));
  assert.deepEqual(missingCuratedMetadata('---\nartwork: https://example.org/show.jpg\nlistenerSummary: "A thought cut short…"\n---\n'),
    ['listenerQuestion', 'episodeVisuals']);
});

test('published captions first, then offline recognition for incomplete or mistimed tracks', async () => {
  assert.equal(publisherAudio(audio), media);
  for (const value of [audio.replace('aaecdd08','abcdef'),audio.replace('cloudfront.net','cloudfront.net.example.org'), 'file:///tmp/ignored']) {
    assert.throws(() => publisherAudio(value));
  }
  const data = await makeTranscript(item, { getCaptions: () => track, recognize: () => assert.fail('did not need audio') });
  assert.deepEqual(data.passages, [{start:0, text:'How do you make a decision? We find one way to test our idea & start small.'}]);
  const vtt = captions('WEBVTT\n\n00:00.000 --> 00:12.000 align:start\n<i>Only plain text.</i>');
  assert.equal(vtt[0].text, 'Only plain text.');
  assert.throws(() => passages([], 60));
  assert.throws(() => passages(captions(track), 100));
  assert.throws(() => passages(captions(track).reverse(), 12));
  assert.throws(() => passages(Array.from({length: 8}, (_, i) => ({start:i, end:i+1, text:'The same line.'})), 8));
  const result = await makeTranscript(item, { getCaptions: () => track.replace('12,000', '59,000'),
    recognize: url => {
      assert.equal(url, media);
      return { transcription: [{ offsets: {from:2100,to:12000}, text:'Here is a complete thought from the audio itself.' }] };
    } });
  assert.equal(result.source,'whisper.cpp');
  assert.equal(result.passages[0].start,2);
});

test('a guest byline and matching single-person profile photo are required for the automatic crop', async () => {
  const notes = episodeNotes(body);
  const page = new URL('https://www.example.org/');
  assert.deepEqual(profileLinks(notes.html,'Julie Donovan').map(u => u.href), [page.href]);
  assert.deepEqual(profileLinks(notes.html,'Other Speaker'), []);
  assert.deepEqual(profileLinks(notes.html.replace('www.example.org','127.0.0.1'),'Julie Donovan'), []);
  for (const markup of [photo + photo.replace('headshot','portrait'), photo.replace('Julie','Jane'),
    photo.replace('Julie Donovan','Julie Donovan and Mary Gill'), photo.replace('src="/','src="https://other.example/'),
    photo.replace('headshot','logo'), '<script>' + photo + '</script>']) {
    assert.equal(profileImage(markup, page, 'Julie Donovan'), undefined);
  }
  const fixture = await sharp({create:{ width:500, height:610,channels:3,background:'blue' }}).png().toBuffer();
  const picture = await guestPortrait(item, notes, 'Julie Donovan', 'new-guest', async (url, type) =>
    type === 'image' ? fixture : Buffer.from(url.pathname === '/' ? '<a href="/about">About</a>' : photo));
  const result = await sharp(picture.data).metadata();
  assert.deepEqual([result.width,result.height,result.format], [304,304,'webp']);
  assert.equal(picture.source.source_page, 'https://www.example.org/about');
});

test('new import, partial failure, retry without new links, and a no-op preserve editorial work', async t => {
  const root = await mkdtemp(join(tmpdir(), 'episode-import-'));
  t.after(() => rm(root, {recursive:true,force:true}));
  const path = join(root,'src/content/episodes');
  await mkdir(path,{recursive:true});
  await mkdir(join(root,'docs'));
  await writeFile(join(root,'docs/guest-portrait-sources.json'),'[]');
  let calls = 0;
  const opts = { root, catalog:async()=>()=>({}), assets:{
    portrait:async()=>undefined, transcript:async()=>{calls++; throw Error('not ready');} } };
  await syncFeed(feed,{...opts,dryRun:true});
  assert.deepEqual(await readdir(path),[]);
  const first = await syncFeed(feed,opts);
  assert.equal(first.created.length,1);
  assert.match(first.pending[0],/portrait.+transcript/);
  const file = join(path,first.created[0].filename);
  const initial = await readFile(file,'utf8');
  assert.ok(initial.includes('title: "' + title + '"'));
  assert.match(initial,/description: "S1E99\./);
  assert.match(initial,/listenerSummary:/);
  const reviewed = initial.replace(/listenerSummary: .*/, 'listenerQuestion: "What would you test first?"');
  await writeFile(file,reviewed);
  opts.assets.transcript = async () => {calls++;return {audioUrl:audio,source:'fixture',passages:[{start:0,text:'Hi there.'}]};};
  opts.assets.portrait = async () => ({ data:Buffer.from('test'), visual:{src:'/guests/julie.webp',alt:'Julie Donovan',kind:'portrait'}, source:{slug:'fixture'} });
  const retry = await syncFeed(feed,opts);
  assert.equal(retry.enriched.length,1);
  assert.deepEqual(retry.pending,[]);
  const enriched = await readFile(file,'utf8');
  assert.ok(enriched.includes('What would you test first?'));
  assert.ok(enriched.includes('/guests/julie.webp'));
  assert.equal((await syncFeed(feed,opts)).enriched.length,0);
  assert.equal(calls,2);
  assert.equal(await readFile(file,'utf8'), enriched);
  const wrong = await syncFeed(feed.replace('play/998/', 'play/999/'),opts);
  assert.match(wrong.pending[0],/recording identity/);
  assert.equal(calls,2);
});

test('the backfilled archive has one matching, ordered transcript per published recording', async () => {
  let numbered = 0, appearances = 0;
  for (const file of await readdir('src/content/episodes')) {
    if (!file.endsWith('.md')) continue;
    const front = (await readFile(join('src/content/episodes', file),'utf8')).split('---')[1];
    const number = Number(front.match(/^episodeNumber: (\d+)/m)?.[1]);
    const audio = front.match(/^audioUrl: (\S+)/m)?.[1];
    const id = audio?.match(/\/play\/(\d+)\//)?.[1];
    const feature = ['127385224','126402904','125593066','124492705','124344618','122179478'].includes(id);
    if (!(number > 0 && number <= 35) && !feature) continue;
    const slug = file.slice(0,-3);
    const record = JSON.parse(await readFile(join('src/content/episode-transcripts', slug + '.json'),'utf8'));
    assert.equal(record.audioUrl, audio, slug);
    if (feature) {
      assert.match(front, /^guestAppearance: /m);
      appearances++;
    } else numbered++;
    assert.ok(record.passages.length > 10, slug);
    const duration = Number(front.match(/^duration: "?(\d+) min/m)?.[1]) * 60;
    assert.ok(record.passages[0].start < 45, slug);
    assert.ok(Math.abs(duration - record.passages.at(-1).start) < 90, slug);
    for (const [i,p] of record.passages.entries()) {
      assert.ok(p.text.trim().length && Number.isInteger(p.start) && p.start > (record.passages[i-1]?.start ?? -1), slug);
    }
  }
  assert.equal(numbered,35);
  assert.equal(appearances,6);
});
