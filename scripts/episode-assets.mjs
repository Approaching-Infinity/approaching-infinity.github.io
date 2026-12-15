import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { guestPortrait } from './episode-portrait.mjs';
import { episodeGuest, listeningCue } from './episode-editorial.mjs';
import { makeTranscript, publisherAudio, seconds } from './episode-transcript.mjs';

async function jsonIfPresent(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export function needsPortrait(front) {
  if (/^bonus: true$/m.test(front) || /^guestAppearance:/m.test(front)) return false;
  const value = front.match(/^episodeVisuals: (.+)$/m)?.[1];
  if (!value) return true;
  const visuals = JSON.parse(value);
  if (visuals.length === 0) return true;
  return visuals.every(v => v.src === '/guests/approaching-infinity-logo.webp');
}

export function field(front, key) {
  const raw = front.match(new RegExp('^' + key + ': (.+)$', 'm'))?.[1];
  return raw?.startsWith('"') ? JSON.parse(raw) : raw;
}

function setField(front, key, value) {
  const re = new RegExp('^' + key + ': .+$', 'm');
  const line = key + ': ' + JSON.stringify(value);
  return re.test(front) ? front.replace(re, () => line) : front + '\n' + line;
}

function recordingId(url) {
  return url?.match(/^https:\/\/anchor\.fm\/s\/aaecdd08\/podcast\/play\/(\d+)\//)?.[1];
}

export async function enrichEpisode({ root, item, slug, text, notes, dryRun = false },
  { portrait = guestPortrait, transcript = makeTranscript } = {}) {
  const [, original] = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/) ?? [];
  if (!original) throw new Error('Missing front matter for ' + slug);
  let front = original;
  const title = field(front, 'title');
  const audioUrl = field(front, 'audioUrl');
  const feedUrl = item.enclosure?.['@_url'];
  const pending = [];
  // Do not attach someone else's recording to a legacy date or number match.
  if (!audioUrl || (audioUrl !== feedUrl && (!recordingId(audioUrl) || recordingId(audioUrl) !== recordingId(feedUrl)))) {
    return { text, pending: ['recording identity'], changed: false };
  }
  const summary = field(front, 'listenerSummary');
  if (!field(front, 'listenerQuestion') && (!summary || /(?:…|\.\.\.)$/.test(summary))) {
    const cue = listeningCue(notes, title);
    for (const [key, value] of Object.entries(cue)) front = setField(front, key, value);
  }
  if (needsPortrait(front) && slug !== 'building-and-scaling-a-bank-inside-the-world-of-globify-bank') {
    const guest = episodeGuest(item, title, notes);
    if (guest && !dryRun) {
      try {
        const photo = await portrait(item, notes, guest, slug);
        if (photo) {
          const sourcesPath = join(root, 'docs/guest-portrait-sources.json');
          const sources = await jsonIfPresent(sourcesPath);
          await mkdir(join(root, 'src/assets/guests'), { recursive: true });
          await writeFile(join(root, 'src/assets', photo.visual.src), photo.data);
          await writeFile(sourcesPath, JSON.stringify([...sources.filter(s => s.slug !== slug), photo.source], null, 2) + '\n');
          front = setField(front, 'episodeVisuals', [photo.visual]);
        }
      } catch { pending.push('portrait acquisition'); }
    }
    if (needsPortrait(front)) pending.push('verified guest portrait');
  }

  const dir = join(root, 'src/content/episode-transcripts');
  const path = join(dir, slug + '.json');
  const old = await jsonIfPresent(path);
  let changed = false;
  if (old?.audioUrl !== feedUrl || !old?.passages?.length) {
    if (dryRun) pending.push('transcript generation');
    else {
      try {
        publisherAudio(feedUrl);
        const result = await transcript(item);
        if (result.audioUrl !== feedUrl || !result.passages?.length) throw new Error('Mismatched transcript');
        await mkdir(dir, { recursive: true });
        await writeFile(path, JSON.stringify(result, null, 2) + '\n');
        changed = true;
        console.log('Transcribed ' + slug + ' from ' + result.source);
      } catch (error) {
        pending.push('transcript');
        console.warn(slug + ': transcription unavailable (' + (error.code ?? error.name) + ')');
      }
    }
  }
  if (audioUrl !== feedUrl && !pending.some(p => p.startsWith('transcript'))) {
    publisherAudio(feedUrl);
    front = front.replace(/^audioUrl: .+$/m, () => 'audioUrl: ' + feedUrl);
    const duration = item['itunes:duration'];
    if (duration) {
      const length = seconds(duration);
      if (length > 0) front = setField(front, 'duration', Math.max(1, Math.round(length / 60)) + ' min');
    }
  }
  return { text: text.replace(original, () => front), pending, changed: changed || front !== original };
}
