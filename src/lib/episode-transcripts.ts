import type { CollectionEntry } from 'astro:content';

export interface TranscriptPassage {
  start: number;
  text: string;
}

interface EpisodeTranscript {
  audioUrl: string;
  source?: 'feed-captions' | 'whisper.cpp';
  passages: TranscriptPassage[];
}

const transcripts = import.meta.glob<EpisodeTranscript>('../content/episode-transcripts/*.json', {
  eager: true,
  import: 'default',
});

export function getEpisodeTranscript(episode: CollectionEntry<'episodes'>) {
  const transcript = transcripts[`../content/episode-transcripts/${episode.id}.json`];
  return transcript?.audioUrl === episode.data.audioUrl ? transcript : undefined;
}
