import { notesForTranscript } from '../../lib/transcript-context';
import { decodeHTML } from 'entities';
import { getEpisodesNewestFirst } from '../../lib/episodes';
import { getEpisodeTranscript } from '../../lib/episode-transcripts';
import type { EpisodeSearchEntry } from '../../lib/episode-search';

function showNotePassages(body: string) {
  return body
    .replace(/<\/(?:p|li|h[1-6]|blockquote)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split(/\n+/)
    .map(line => decodeHTML(line)
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/^[\s#>*-]+|[*_\x60]/g, '')
      .replace(/\s+/g, ' ')
      .trim())
    .filter(line => line.length >= 12 &&
      !/^(?:follow approaching infinity|hosted by justin roopnarine|thank you for tuning|disclaimer\s*[:&]|nothing in this episode is|past performance is)/i.test(line))
    .map(text => ({ text }));
}

export async function GET() {
  const episodes = await getEpisodesNewestFirst();
  const index: EpisodeSearchEntry[] = episodes.map(episode => {
    const { data } = episode;
    const passages = getEpisodeTranscript(episode)?.passages ?? [];
    const annotatedStarts = [...notesForTranscript(episode.id, passages).keys()];
    const details = [
      data.bonus ? 'Bonus' : `Episode ${data.episodeNumber} S1E${data.episodeNumber}`,
      data.guest, data.guestAppearance?.show, data.guestAppearance?.host,
      data.listenerQuestion, data.listenerSummary, data.description,
    ].filter(Boolean).join(' ');
    return {
      id: episode.id,
      ...(annotatedStarts.length ? { annotatedStarts } : {}),
      title: data.title,
      details,
      passages: [
        ...showNotePassages(episode.body ?? ''),
        ...passages,
      ],
    };
  });

  return Response.json(index);
}
