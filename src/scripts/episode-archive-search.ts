import { formatEpisodeTime, prepareEpisodeSearch, searchEpisodes } from '../lib/episode-search';
import type { EpisodeSearchEntry } from '../lib/episode-search';

const form = document.querySelector<HTMLFormElement>('[data-episode-search]');
const input = form?.querySelector<HTMLInputElement>('input');
const clear = form?.querySelector<HTMLButtonElement>('[data-search-clear]');
const status = document.querySelector<HTMLElement>('[data-search-status]');
const list = document.querySelector<HTMLElement>('[data-search-results]');

function setupArchiveSearch(form: HTMLFormElement, input: HTMLInputElement, clear: HTMLButtonElement, status: HTMLElement, list: HTMLElement) {
  const rows = Array.from(list.querySelectorAll<HTMLAnchorElement>('[data-search-episode]'), row => ({
    id: row.dataset.searchEpisode,
    row,
    href: row.getAttribute('href') ?? '',
    excerpt: row.querySelector<HTMLElement>('[data-search-excerpt]'),
  }));
  const rowById = new Map(rows.map(row => [row.id, row]));
  let index: Promise<ReturnType<typeof prepareEpisodeSearch>> | undefined;
  let revision = 0;
  let timer: number | undefined;

  function loadIndex() {
    // Revalidate on the first search after navigation, then reuse the index for each keystroke.
    index ??= fetch('/episodes/search-index.json', { cache: 'no-cache' })
      .then(response => {
        if (!response.ok) throw new Error('Episode search index could not be loaded');
        return response.json() as Promise<EpisodeSearchEntry[]>;
      })
      .then(prepareEpisodeSearch)
      .catch(error => {
        index = undefined;
        throw error;
      });
    return index;
  }

  function restoreArchive() {
    for (const item of rows) {
      item.row.hidden = false;
      item.row.href = item.href;
      if (item.excerpt) {
        item.excerpt.hidden = true;
        item.excerpt.textContent = '';
      }
      list.append(item.row);
    }
  }

  async function updateResults() {
    const current = ++revision;
    const query = input.value.trim();
    clear.hidden = query.length === 0;
    const url = new URL(location.href);
    if (query) url.searchParams.set('q', query);
    else url.searchParams.delete('q');
    if (url.href !== location.href) history.replaceState(history.state, '', url);

    if (!query) {
      restoreArchive();
      status.textContent = '';
      return;
    }

    status.textContent = 'Searching episodes…';
    try {
      const entries = await loadIndex();
      if (current !== revision) return;
      const results = searchEpisodes(entries, query);
      for (const item of rows) item.row.hidden = true;
      for (const result of results) {
        const item = rowById.get(result.id);
        if (!item) continue;
        const transcriptMatch = result.start !== undefined;
        item.row.hidden = false;
        item.row.href = transcriptMatch ? `${item.href}#transcript-${result.start}` : item.href;
        if (item.excerpt) {
          const label = result.start === undefined ? 'Show notes' : `Transcript · ${formatEpisodeTime(result.start)}`;
          item.excerpt.textContent = result.excerpt ? `${label} · ${result.excerpt}` : '';
          item.excerpt.hidden = !result.excerpt;
        }
        list.append(item.row);
      }
      status.textContent = results.length
        ? `${results.length} matching episode${results.length === 1 ? '' : 's'}`
        : 'No matching episodes. Try a guest’s last name or fewer keywords.';
    } catch {
      if (current !== revision) return;
      restoreArchive();
      status.textContent = 'Search could not load. Try again or browse all episodes below.';
    }
  }

  form.hidden = false;
  form.addEventListener('submit', event => {
    event.preventDefault();
    clearTimeout(timer);
    void updateResults();
  });
  input.addEventListener('input', () => {
    ++revision;
    clearTimeout(timer);
    timer = window.setTimeout(() => void updateResults(), 120);
  });
  clear.addEventListener('click', () => {
    clearTimeout(timer);
    input.value = '';
    void updateResults();
    input.focus();
  });
  input.value = new URLSearchParams(location.search).get('q')?.slice(0, input.maxLength) ?? '';
  if (input.value) void updateResults();
}

if (form && input && clear && status && list) setupArchiveSearch(form, input, clear, status, list);
