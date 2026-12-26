import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { listeningPlatforms, youtubeVideoId } from '../src/data/platforms.mjs';
const dir = process.argv[2] || 'dist';
const index = await readFile(`${dir}/episodes/index.html`, 'utf8');
const search = JSON.parse(await readFile(`${dir}/episodes/search-index.json`, 'utf8'));
const entries = new Map(search.map(entry => [entry.id, entry]));
let transcribed = 0, cues = 0;
const home = await readFile(`${dir}/index.html`, 'utf8');
// A short and its full episode can have different titles and share a destination.
const latest = home.match(/<section\b[^>]*\bid="episodes"[^>]*>[\s\S]*?<\/section>/)?.[0];
assert.ok(latest, 'Latest episodes section rendered on homepage');
const shorts = [...home.matchAll(/<a\b[^>]*data-strip="([\w-]+)"[^>]*>[\s\S]*?<\/a>/g)];
assert.equal(shorts.length, 3, 'Three featured shorts');
for (const [tile, id] of shorts) {
  const episode = tile.match(/href="\/episodes\/([^/]+)\/"/)?.[1];
  assert.ok(entries.has(episode), id + ': episode exists');
  const dialog = home.split('id="short-' + id + '"')[1]?.split('</dialog>')[0];
  assert.ok(dialog?.includes('href="/episodes/' + episode + '/"'), id + ': player links back to the same episode');
  for (const suffix of ['.jpg', '-preview.mp4', '.mp4', '.vtt']) {
    const asset = '/shorts/' + id + suffix;
    assert.ok((tile + dialog).includes('"' + asset + '"') && (await stat(dir + asset)).size, asset);
  }
  assert.match(tile, /<video [^>]*muted[^>]*preload="none"/);
  assert.match(dialog, /<track [^>]*kind="captions"/);
}
const resources = await readFile(dir + '/resources/index.html', 'utf8');
const shelf = resources.match(/<section\b[^>]*id="reading-list"[^>]*>[\s\S]*?<\/section>/)?.[0];
assert.ok(shelf && home.includes('href="/resources/#reading-list"'), 'Reading list linked from home');
const moments = [...shelf.matchAll(/href="\/episodes\/([^/]+)\/#transcript-(\d+)"/g)];
assert.equal(moments.length, 3, 'Each book links to a conversation');
for (const [, id, time] of moments) {
  assert.ok(entries.get(id)?.passages.some(cue => cue.start === Number(time)), id + ': reading list timestamp');
}
const decode = s => s.replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&#x27;', "'");
const audit = JSON.parse(await readFile('docs/episode-editorial-audit.json', 'utf8'));
const reviewed = new Set(audit.map(x => x.slug));
const files = (await readdir('src/content/episodes')).filter(f => f.endsWith('.md'));
let curated = 0, absent = 0, images = 0, appearances = 0, homeEpisodes = 0;
const uniqueImages = new Set();
for (const file of files) {
  const source = await readFile(`src/content/episodes/${file}`, 'utf8');
  const front = source.split('---')[1];
  const questionLine = front.match(/^listenerQuestion: (.+)$/m) ?? front.match(/^listenerSummary: (.+)$/m);
  const slug = file.slice(0, -3);
  const row = index.match(new RegExp(`<a\\b[^>]*href="/episodes/${slug}/"[^>]*>[\\s\\S]*?</a>`));
  assert.ok(row, `${slug}: existing episode link retained`);
  assert.ok(!row[0].includes('<button'), `${slug}: no nested control in row link`);
  const homeRow = latest.match(new RegExp(`<a\\b[^>]*href="/episodes/${slug}/"[^>]*>[\\s\\S]*?</a>`));
  if (homeRow) {
    homeEpisodes++;
    const title = JSON.parse(front.match(/^title: (.+)$/m)[1]);
    assert.ok(decode(homeRow[0]).includes(title), `${slug}: current title rendered on homepage`);
    if (questionLine) assert.ok(decode(homeRow[0]).includes(JSON.parse(questionLine[1])), `${slug}: homepage question rendered`);
  }
  if (questionLine) {
    assert.ok(decode(row[0]).includes(JSON.parse(questionLine[1])), `${slug}: curated question rendered`);
    assert.ok(row[0].includes('Why listen'));
    curated++;
  } else { assert.ok(!row[0].includes('ep-insight')); absent++; }
  const expected = JSON.parse(front.match(/^episodeVisuals: (.+)$/m)?.[1] ?? '[]');
  const actual = [...row[0].matchAll(/<img[^>]*src="([^\"]+)"[^>]*alt="([^\"]+)"/g)];
  const publisherArt = front.match(/^artwork: (https:\/\/\S+)$/m)?.[1];
  assert.equal(actual.length, expected.length || (publisherArt ? 1 : 0), 'Every curated or publisher image is rendered for ' + slug);
  if (reviewed.has(slug)) assert.ok(expected.length && questionLine, `${slug}: complete approved archive row`);
  for (let i = 0; i < actual.length; i++) {
    const [, src, alt] = actual[i];
    if (!expected.length) {
      assert.equal(decode(src), publisherArt);
      assert.equal(alt, 'Episode cover art');
      images++;
      continue;
    }
    assert.equal(decode(alt), expected[i].alt);
    assert.ok(src.startsWith('/_astro/') && src.endsWith('.webp'));
    assert.ok((await stat(`${dir}${src}`)).size < 60000, `${slug}: compact optimized image`);
    uniqueImages.add(src); images++;
  }
  const appearance = front.match(/^guestAppearance: (.+)$/m);
  const detail = await readFile(`${dir}/episodes/${slug}/index.html`, 'utf8');
  assert.ok(!/class="prose[^\"]*\breveal\b/.test(detail), `${slug}: long notes must not remain hidden by animation threshold`);
  const platforms = detail.match(/<nav class="episode-platforms"[^>]*>[^]*?<\/nav>/)?.[0] ?? '';
  assert.ok(platforms, 'Every episode has platform navigation');
  const field = name => front.match(new RegExp('^' + name + ': (.+)$', 'm'))?.[1]?.replace(/^"|"$/g, '');
  const entry = entries.get(slug);
  assert.equal(entry?.title, JSON.parse(front.match(/^title: (.+)$/m)[1]), slug + ': searchable title');
  const passages = entry.passages.filter(p => p.start !== undefined);
  if (passages.length) {
    transcribed++;
    const source = JSON.parse(await readFile('src/content/episode-transcripts/' + slug + '.json', 'utf8'));
    assert.equal(source.audioUrl, field('audioUrl'), slug + ': audio matches');
    assert.deepEqual(passages, source.passages);
    const anchors = [...detail.matchAll(/id="transcript-(\d+)"/g)].map(m => Number(m[1]));
    assert.deepEqual(anchors, passages.map(p => p.start), slug + ': every timestamp has an anchor');
    for (const [i, cue] of passages.entries()) {
      assert.ok(cue.text.trim() && Number.isInteger(cue.start) && cue.start > (passages[i-1]?.start ?? -1), slug);
      cues++;
    }
  } else assert.ok(!detail.includes('data-episode-transcript ') && !detail.includes('class="episode-transcript"'), slug + ': transcript must also be indexed');
  const expectedPlatformUrls = {
    apple: field('appleUrl'),
    amazon: field('amazonUrl'),
    spotify: field('spotifyEpisodeId') ? 'https://open.spotify.com/episode/' + field('spotifyEpisodeId') : field('spotifyUrl'),
    youtube: field('youtubeUrl') ?? (field('youtubeId') ? 'https://www.youtube.com/watch?v=' + field('youtubeId') : undefined),
  };
  const videoId = youtubeVideoId(field('youtubeUrl')) ?? field('youtubeId');
  const shareImage = field('shareVideoThumbnail') === 'true' && videoId
    ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    : 'https://approaching-infinity.github.io/og-image.png';
  assert.ok(detail.includes(`<meta property="og:image" content="${shareImage}">`));
  assert.ok(detail.includes(`<meta name="twitter:image" content="${shareImage}">`));
  if (videoId) {
    assert.ok(detail.includes('data-panel="watch"') && detail.includes('data-play-video'), 'Video poster for ' + slug);
    assert.ok(detail.includes('youtube-nocookie.com/embed/' + videoId + '?autoplay=1'), 'Correct video, loaded on play, for ' + slug);
    assert.match(detail, /class="tab-panel player-16x9 is-active"[^>]*data-panel="watch"/);
  } else {
    assert.ok(!detail.includes('data-panel="watch"'), 'Audio-only page for ' + slug);
  }
  for (const platform of listeningPlatforms) {
    const direct = expectedPlatformUrls[platform.id];
    if (platform.id === 'youtube' && (!direct || direct === platform.url)) {
      assert.ok(!platforms.includes(platform.icon), 'No video icon without a verified full video for ' + slug);
      continue;
    }
    assert.ok(decode(platforms).includes('href="' + (direct ?? platform.url) + '"'), 'Correct platform destination for ' + slug);
    assert.ok(platforms.includes(platform.icon), 'Platform icon for ' + slug);
  }
  if (appearance) {
    const credit = JSON.parse(appearance[1]);
    assert.ok(decode(row[0]).includes(`Justin featured on ${credit.show}`));
    assert.ok(decode(row[0]).includes(credit.host));
    assert.ok(decode(detail).includes(credit.show) && decode(detail).includes(credit.host));
    assert.ok(detail.includes(credit.url.replaceAll('&', '&amp;')) || decode(detail).includes(credit.url));
    appearances++;
  }
}
assert.equal(homeEpisodes, Math.min(4, files.length), 'homepage shows four current episode links');
assert.ok(index.includes('<h1>All episodes</h1>'));
assert.ok(!index.includes('High-signal conversations'));
assert.ok(!/class="ep-list[^\"]*\breveal\b/.test(index));
assert.ok(appearances >= 6);
assert.equal(search.length, files.length);
assert.ok(index.includes(transcribed + ' transcripts.'));
console.log('Archive search:', transcribed, 'transcripts and', cues, 'timestamped passages.');
console.log(`Episode UI: ${files.length} preserved links, ${curated} questions, ${absent} omissions, ${images} images/${uniqueImages.size} optimized files, ${appearances} credited guest appearances; latest/detail verified.`);
