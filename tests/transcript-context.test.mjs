import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { discussesInvesting, notesForTranscript, transcriptNotes } from '../src/lib/transcript-context.ts';
import { prepareEpisodeSearch, searchEpisodes } from '../src/lib/episode-search.ts';

function loadTranscript(id) {
  return JSON.parse(readFileSync(new URL(`../src/content/episode-transcripts/${id}.json`, import.meta.url))).passages;
}

test('each note matches recorded text and stays separate from the transcript', () => {
  for (const [id, expected] of Object.entries(transcriptNotes)) {
    const passages = loadTranscript(id);
    const before = JSON.stringify(passages);
    const notes = notesForTranscript(id, passages);
    assert.equal(notes.size, Object.keys(expected).length);
    for (const [start, note] of notes) {
      assert.equal(note, expected[start]);
      assert.ok(!before.includes(note.text));
      if (note.source) assert.equal(new URL(note.source.href).protocol, 'https:');
    }
    assert.equal(JSON.stringify(passages), before);
    assert.throws(() => notesForTranscript(id, []), /cue changed/);
  }
});

test('search takes the reader to the contextual note instead of quoting an isolated example', () => {
  const id = 'approaching-infinity-why-ai-is-leverage-not-a-strategy';
  const passages = loadTranscript(id);
  const notes = notesForTranscript(id, passages);
  assert.match(notes.get(1511).text, /example/);
  assert.throws(() => notesForTranscript(id, passages.map(p =>
    p.start === 1511 ? { ...p, text: 'Different audio' } : p)), /cue changed/);
  const index = prepareEpisodeSearch([{ id, title: '', details: '', passages, annotatedStarts: [...notes.keys()] }]);
  const [result] = searchEpisodes(index, '10x return in two years');
  assert.equal(result.start, 1511);
  assert.match(result.excerpt, /editor’s note/);
  assert.doesNotMatch(result.excerpt, /10x/);
});

test('the separate editorial review preserves the existing episode', () => {
  const id = 'approaching-infinity-show-understanding-investment-risk-fund';
  const passages = loadTranscript(id);
  assert.equal(notesForTranscript(id, passages).size, 0);
  assert.equal(discussesInvesting(passages, id), false);
});

test('new investing conversations can receive a general disclosure without inventing an annotation', () => {
  const passages = [{ start: 0, text: 'What are the risks of investing in a hedge fund?' }];
  assert.ok(discussesInvesting(passages));
  assert.equal(notesForTranscript('new-interview', passages).size, 0);
  assert.equal(discussesInvesting([{ start: 0, text: 'Investing in team culture takes time.' }]), false);
});
