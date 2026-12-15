const fullName = /^(?:(?:Dr|Prof|Mr|Mrs|Ms)\.\s+)?\p{Lu}[\p{L}’'.-]+(?: (?:\p{Lu}[\p{L}’'.-]*|de|van|von)){1,4}$/u;
const guestName = name => String(name ?? '').replace(/^(?:Dr|Prof|Mr|Mrs|Ms)\.\s+/, '').trim();
const comparable = text => guestName(text).replace(/\b[A-Z]\.\s/g, '').toLowerCase();

export function publicTitle(title, number, season = 1) {
  if (!number) return title.trim(); // Preserve original show and host on appearances.
  const prefix = /^(?:Approaching Infinity\s*[:|–—-]?\s*)?(?:(?:S(?:eason)?\s*(\d+)\s*[,|:-]?\s*)?E(?:p(?:isode)?)?\.?\s*#?(\d+))\b\s*[:|–—-]?\s*/i;
  const match = title.match(prefix);
  if (match && Number(match[2]) === number && (!match[1] || Number(match[1]) === season)) {
    return title.slice(match[0].length).trim() || title;
  }
  return title.replace(/^Approaching Infinity\s*[:|–—-]\s*/i, '').trim() || title;
}

export function episodeGuest(item, title, notes) {
  const people = [item['podcast:person']].flat().filter(p => p?.['@_role'] === 'guest');
  if (people.length > 1) return;
  const name = String(people[0]?.['#text'] ?? title.split(/\s+with\s+/i).slice(1).at(-1) ?? '').trim();
  if (!fullName.test(name) || /\b(and|with|the)\b/i.test(name)) return;
  if (people.length || comparable(notes.text).includes(comparable(name))) return name;
}

export function episodeDescription(text, title, number, season) {
  const label = number ? 'S' + season + 'E' + number + '. ' : '';
  const body = (text || title).replace(/^S\d+E\d+\b[.: -]*/i, '');
  return (label + body).slice(0, 400).trim();
}

// Only extract an intact line, an actual question, or a title-based listening cue.
// No generated quotes, claims, links or fragments from the disclaimer.
export function listeningCue(notes, title) {
  const explicit = notes.text.match(/(?:^|\s)why listen\s*[:?]\s*(.{10,155}?[?!.])(?:\s|$)/i)?.[1];
  const candidates = [explicit, ...(notes.sentences ?? []), notes.summary]
    .filter(s => s && s.length >= 10 && s.length <= 160 && !/…|\.\.\.|https?:|\bS\d+E\d+\b/.test(s) && /[?.!]$/.test(s));
  const question = candidates.find(s => s.endsWith('?') && s.length <= 140 && !/^why listen/i.test(s));
  if (question) return { listenerQuestion: question };
  if (explicit && candidates.includes(explicit)) return { listenerSummary: explicit };
  for (const sentence of notes.sentences ?? []) {
    const excerpt = sentence.match(/\b(?:to explore|to discuss|explains?|breaks? down|shares?|discusses?)\s+((?:how|why|when|what|where|which)\s+.{15,143}\.)$/i)?.[1];
    if (excerpt && !/…|\.\.\.|https?:/.test(excerpt)) return { listenerSummary: 'Learn ' + excerpt };
  }
  const topic = title.split(/\s+with\s+(?=[A-Z])|\s+\|\s+/)[0].trim();
  if (/^(?:how|why|when|what|where|who|which)\b/i.test(topic) && topic.length <= 130) {
    const line = 'Explore ' + topic[0].toLowerCase() + topic.slice(1).replace(/[.?!]$/, '') + '.';
    return { listenerSummary: line };
  }
  const sentence = candidates.find(s => !/^(?:In (?:this|the) episode|Welcome|Join us|This (?:week|episode)|Subscribe|Follow|Hosted by)\b/i.test(s));
  if (sentence) return { listenerSummary: sentence };
  if (topic.length >= 5 && topic.length <= 133) return { listenerSummary: 'Hear the story behind “' + topic.replace(/[.]$/, '') + '.”' };
  return {};
}
