import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatEpisodeTime, prepareEpisodeSearch, searchEpisodes } from '../src/lib/episode-search.ts';

const archive = prepareEpisodeSearch([
  {
    id: 'audit',
    title: 'Your Team Is Already Using Hidden AI with Sam Yates',
    details: 'Episode 35 and the practical five-day governance audit',
    passages: [
      { text: 'A quick inventory of vendor settings and personal tools.' },
      { text: 'They tested wearable smart rings with the leadership team.', start: 240 },
      { text: 'A specific transcript phrase: we assembled a spreadsheet before breakfast.', start: 765 },
    ],
  },
  {
    id: 'patent',
    title: 'What to Patent with Devin Miller',
    details: 'Episode 34 and protecting inventions',
    passages: [{ text: 'Smart rings might carry branding. Hidden AI is a separate topic.' }],
  },
  {
    id: 'guest-name',
    title: 'From Service to Civilian Work with A.J. Cox',
    details: 'Using prior experience to prepare for a new career',
    passages: [],
  },
]);

test('ranks title and guest hits above note mentions', () => {
  assert.deepEqual(searchEpisodes(archive, 'hidden AI').map(item => item.id), ['audit', 'patent']);
  assert.equal(searchEpisodes(archive, 'sam yates')[0].id, 'audit');
  assert.equal(searchEpisodes(archive, 'episode 34')[0].id, 'patent');
  assert.equal(searchEpisodes(archive, 'AJ Cox')[0].id, 'guest-name');
});

test('finds full show-note and transcript phrases with useful display metadata', () => {
  assert.equal(searchEpisodes(archive, 'inventory of vendor settings')[0].excerpt,
    'A quick inventory of vendor settings and personal tools.');
  const [transcript] = searchEpisodes(archive, 'assembled a spreadsheet');
  assert.equal(transcript.start, 765);
  assert.match(transcript.excerpt, /assembled a spreadsheet/);
  assert.equal(formatEpisodeTime(transcript.start), '12:45');
  assert.equal(formatEpisodeTime(3600), '1:00:00');
});

test('requires all meaningful words and does not use arbitrary substrings', () => {
  for (const query of ['hidden quux', 'pat', '<script>', '   ']) {
    assert.deepEqual(searchEpisodes(archive, query), [], query);
  }
  assert.equal(searchEpisodes(archive, 'smart ring')[0].id, 'audit');
});
