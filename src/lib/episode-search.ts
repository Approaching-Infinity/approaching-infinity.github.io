export interface SearchPassage {
  text: string;
  start?: number;
}

export interface EpisodeSearchEntry {
  id: string;
  title: string;
  details: string;
  passages: SearchPassage[];
  annotatedStarts?: number[];
}

const commonWords = new Set('a an and are as at be by did do does for from how i in is it me of on or tell that the this to us was what when where which who why with you your'.split(' '));

function normalize(text: string) {
  return text.toLowerCase().normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\b(?:[a-z]\.){2,}/g, initials => initials.replaceAll('.', ''))
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function hasTerm(text: string, term: string) {
  const words = ` ${text} `;
  return words.includes(` ${term} `) ||
    (term.length >= 3 && (words.includes(` ${term}s `) ||
      (term.endsWith('s') && words.includes(` ${term.slice(0, -1)} `))));
}

export function prepareEpisodeSearch(entries: EpisodeSearchEntry[]) {
  return entries.map(entry => ({
    ...entry,
    titleText: normalize(entry.title),
    detailsText: normalize(entry.details),
    passages: entry.passages.map(passage => ({ ...passage, normalized: normalize(passage.text) })),
  }));
}

export function formatEpisodeTime(seconds: number) {
  const timestamp = Math.floor(seconds);
  const hours = Math.floor(timestamp / 3600);
  const minutes = Math.floor(timestamp / 60) % 60;
  const remainder = String(timestamp % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
}

function excerpt(text: string, terms: string[], phrase: string) {
  const words = text.split(/\s+/);
  const normalized = words.map(normalize);
  const sequence = phrase.split(' ');
  const exact = normalized.findIndex((word, i) => word === sequence[0] &&
    sequence.every((token, offset) => token === normalized[i + offset]));
  const found = exact >= 0 ? exact : normalized.findIndex(word => terms.some(term => hasTerm(word, term)));
  const first = Math.max(0, found - 8);
  const last = Math.min(first + 28, words.length);
  return `${first ? '…' : ''}${words.slice(first, last).join(' ')}${last < words.length ? '…' : ''}`;
}

export function searchEpisodes(entries: ReturnType<typeof prepareEpisodeSearch>, query: string) {
  const phrase = normalize(query);
  if (!phrase) return [];
  const words = [...new Set(phrase.split(' '))];
  const meaningful = words.filter(word => !commonWords.has(word));
  const terms = meaningful.length ? meaningful : words;

  return entries.flatMap(entry => {
    const hits = terms.map(term => {
      if (hasTerm(entry.titleText, term)) return 9;
      if (hasTerm(entry.detailsText, term)) return 5;
      return entry.passages.some(passage => hasTerm(passage.normalized, term)) ? 2 : 0;
    });
    if (hits.includes(0)) return [];

    let score = hits.reduce((sum, value) => sum + value, 0);
    if (hasTerm(entry.titleText, phrase)) score += 16;
    else if (hasTerm(entry.detailsText, phrase)) score += 8;

    let best: SearchPassage | undefined;
    let bestScore = 0;
    for (const passage of entry.passages) {
      const count = terms.filter(term => hasTerm(passage.normalized, term)).length;
      const relevance = count * 2 + (count && hasTerm(passage.normalized, phrase) ? 3 : 0);
      if (relevance > bestScore) {
        best = passage;
        bestScore = relevance;
      }
    }
    score += bestScore;
    return [{
      id: entry.id,
      score,
      excerpt: best?.start !== undefined && entry.annotatedStarts?.includes(best.start)
        ? 'Read this passage with the editor’s note.'
        : best ? excerpt(best.text, terms, phrase) : '',
      start: best?.start,
    }];
  }).sort((a, b) => b.score - a.score);
}
