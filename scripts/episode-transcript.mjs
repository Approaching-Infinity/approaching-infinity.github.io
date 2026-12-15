import { decodeHTML } from 'entities';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const transcriber = fileURLToPath(new URL('./transcribe-episode.sh', import.meta.url));

export function seconds(value) {
  const parts = String(value ?? '').trim().replace(',', '.').split(':');
  if (parts.length > 3 || parts.some(p => !/^\d+(?:\.\d+)?$/.test(p))) return NaN;
  return parts.reduce((total, p) => 60 * total + Number(p), 0);
}

// Only the show's public, unstitched media. No redirects, local file URLs or ad trackers.
export function publisherAudio(audioUrl) {
  const match = /^https:\/\/anchor\.fm\/s\/aaecdd08\/podcast\/play\/\d+\/([^/?#]+)$/.exec(audioUrl);
  const src = match && decodeURIComponent(match[1]);
  if (!/^https:\/\/d3ctxlq1ktw2nl\.cloudfront\.net\/[a-z0-9_./-]+\.(?:m4a|mp3)$/i.test(src) || src.includes('..')) {
    throw new Error('Unrecognized public audio source');
  }
  return src;
}

export function captions(text) {
  const cues = [];
  for (const block of text.replace(/^\uFEFF/, '').replace(/\r/g, '').trim().split(/\n[ \t]*\n+/)) {
    const lines = block.trim().split('\n');
    if (/^(?:WEBVTT|NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
    const i = lines.findIndex(line => line.includes('-->'));
    const match = lines[i]?.match(/^([\d:.,]+)\s+-->\s+([\d:.,]+)(?:\s|$)/);
    if (!match) throw new Error('Invalid caption timestamp');
    cues.push({ start: seconds(match[1]), end: seconds(match[2]),
      text: decodeHTML(lines.slice(i + 1).join(' ').replace(/<[^>]+>/g, '')) });
  }
  return cues;
}

export function speechCues(raw) {
  return raw.transcription.map(({ offsets, text }) => ({
    start: offsets.from / 1000, end: offsets.to / 1000, text,
  }));
}

function clean(text) {
  return text.replace(/\s+/g, ' ').trim()
    .replace(/\bJustin (?:Rukner in it|Rochner in it|Ruknerian|Rufnerian|Roopnerine|Roopner|Roopnarain|Rubenerine|Rubinarine|Rupnarine|Rootnarine|Rupnerine|Roop Narine|Roofnery|Roof Noreen|Rueb Noreen|Root Nerine|Rupner|Ruppnering)\b/gi, 'Justin Roopnarine')
    .replace(/\bApproach(?:ing)? (?:Affinity|Infinity|Finney|Fendi)\b/gi, 'Approaching Infinity');
}

// Group adjacent cues, favoring sentence boundaries. Each anchor points to actual speech.
export function passages(cues, duration) {
  if (!Number.isFinite(duration) || duration < 1) throw new Error('No reliable duration');
  const result = [];
  let lastStart = -1, lastEnd = 0, words = 0, repeated = 0, previous = '';
  for (const { start, end, text } of cues) {
    if (!(start >= 0 && start >= lastStart && end >= start && end <= duration + 8)) {
      throw new Error('Out-of-order or out-of-range captions');
    }
    if (start - lastEnd > 18) throw new Error('Gap exceeds 18 seconds');
    lastStart = start;
    lastEnd = Math.max(lastEnd, end);
    const line = clean(text);
    if (!line || /^\s*\[(?:music|silence|blank_audio|applause)\]\s*$/i.test(line)) continue;
    repeated = previous === line ? repeated + 1 : 1;
    if (repeated >= 5) throw new Error('Possible speech-recognition loop');
    previous = line;
    words += line.split(' ').length;
    const group = result.at(-1);
    if (!group || start - group.start >= 32 || (start - group.start >= 16 && /[.!?]["”']?$/.test(group.text))) {
      result.push({ start: Math.floor(start), text: line });
    } else group.text += ' ' + line;
  }
  if (!result.length || lastEnd < duration - Math.min(30, duration * 0.1) || words < duration * 0.6) {
    throw new Error('Incomplete transcript');
  }
  return result.map(group => ({ ...group, text: clean(group.text) }));
}

export async function downloadCaptions(url) {
  if (!/^https:\/\/transcript-files\.spotifycdn\.com\/32jOxQ8WhZElwk4c3RjkmD\/[\w-]+\/transcript\.(?:srt|vtt)$/.test(url)) {
    throw new Error('Unsupported caption source');
  }
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error('Captions unavailable');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 5_000_000) throw new Error('Oversized transcript');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function transcribe(url, title) {
  const dir = await mkdtemp(join(tmpdir(), 'infinity-speech-'));
  try {
    await run('bash', [transcriber, dir, url, title.slice(0, 180)], { timeout: 70 * 60_000, maxBuffer: 4000000 });
    return JSON.parse(await readFile(join(dir, 'recording.json'), 'utf8'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function makeTranscript(item, { getCaptions = downloadCaptions, recognize = transcribe } = {}) {
  const audioUrl = item.enclosure?.['@_url'];
  const duration = seconds(item['itunes:duration']);
  const media = publisherAudio(audioUrl);
  if (!(duration > 0 && duration <= 4 * 3600)) throw new Error('Recording duration outside supported range');
  for (const track of [item['podcast:transcript']].flat().filter(Boolean)) {
    if (!/^en(?:-|$)/i.test(track['@_language'] || 'en')) continue;
    try {
      const text = await getCaptions(track['@_url']);
      return { audioUrl, source: 'feed-captions', passages: passages(captions(text), duration) };
    } catch {
      console.warn('Feed captions unavailable or timing mismatch. Using published audio.');
    }
  }
  const speech = await recognize(media, String(item.title ?? ''));
  return { audioUrl, source: 'whisper.cpp', passages: passages(speechCues(speech), duration) };
}
