import type { SearchResult } from '../types';

/** Self-contained name fold (node tests load this file directly). */
const fold = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export type Collaborator = {
  name: string;
  /** Their shared songs, best (earliest in the artist's list) first. */
  songs: SearchResult[];
};

/**
 * The artists credited on this artist's own songs ("Thor Farlov, KESI, Mas"): proven by the songs,
 * never guessed from a name (decision 010), so even a small act's page can say who they work with.
 * Ordered by how many songs they share, then by where the first shared song sits in the list.
 */
export function collaboratorsFromTracks(artistName: string, tracks: SearchResult[], limit = 10): Collaborator[] {
  const self = fold(artistName);
  if (!self) return [];
  const byKey = new Map<string, Collaborator & { first: number }>();
  tracks.forEach((track, index) => {
    const names = track.credits && track.credits.length > 1 ? track.credits : [];
    const credited = names.some((n) => fold(n) === self) || fold(track.artist) === self;
    if (!credited) return;
    for (const raw of names) {
      const name = raw.trim();
      const key = fold(name);
      // Not the artist, and not a part of the artist's own name ("Kim Larsen" in "Kim Larsen & Kjukken").
      if (!key || key === self || self.includes(key) || key.includes(self)) continue;
      const entry = byKey.get(key) ?? { name, songs: [], first: index };
      if (!entry.songs.some((s) => fold(s.title) === fold(track.title))) entry.songs.push(track);
      byKey.set(key, entry);
    }
  });
  return [...byKey.values()]
    .sort((a, b) => b.songs.length - a.songs.length || a.first - b.first)
    .slice(0, limit)
    .map(({ first: _first, ...c }) => c);
}
