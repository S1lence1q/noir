import { SearchResult } from '../../types';
import { isLikelyNonMusicStream, cleanArtistName } from './musicStreamFilters';
import { foldText, rowCoverage, sameName } from './searchMatch';

/** Whole words only: "live" must not hit "Oliver" or "Alive", "cover" not "Discover", "edit" not "Credit". */
const word = (pattern: string) => new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${pattern})(?:$|[^\\p{L}\\p{N}])`, 'iu');

const RX = {
  live: word('live|concert|performance|live session|unplugged'),
  cover: word('cover|tribute|karaoke'),
  remix: word('remix|bootleg|sped up|slowed|nightcore|8d audio|reverb'),
  lyrics: word('lyrics|lyric video|lyric'),
  loop: word('10 hours|10h|1 hour|hour loop|hours loop|loop'),
  junk: word('reaction|reacts|review|vlog|behind the scenes|bts|interview|podcast|tutorial|how to'),
  officialAudio: word('official audio|original mix'),
  audio: word('audio'),
  musicVideo: word('official music video|music video'),
  officialVideo: word('official video'),
};

/** The words a person adds when they want that version: then it is not penalised. */
function asked(queryFolded: string, rx: RegExp): boolean {
  return rx.test(queryFolded);
}

/**
 * Rank stream results for a query. Relevance first (how much of the query the artist + title cover,
 * typos and Danish letters folded, see `searchMatch.ts`), then the version: the official audio of a
 * song over its video, live take, cover, remix or lyric upload, unless the query asks for one.
 */
export const rankAndSortSearchResults = (results: SearchResult[], query: string): SearchResult[] => {
  const queryFolded = foldText(query);
  const queryWords = queryFolded.split(' ').filter(Boolean);
  const multiWord = queryWords.length >= 2;

  return results
    .map((r, index) => {
      let score = 0;
      const title = r.title;
      const artistRaw = r.artist;
      const artistLower = artistRaw.toLowerCase();
      const artistClean = cleanArtistName(artistRaw);

      const isTopic = /\s-\s*topic\s*$/i.test(artistRaw) || artistLower.endsWith('topic');
      if (isTopic) score += 160;
      if (/vevo\s*$/i.test(artistRaw) && !asked(queryFolded, word('video'))) score -= 60;
      if (/\bofficial\s*$/i.test(artistRaw)) score += 60;

      // Relevance: how much of the query this row explains.
      const cov = rowCoverage(query, artistClean, title);
      score += Math.round(cov.all * 240);
      // "trim gucci trøje": the artist and the song both named, everything accounted for.
      if (multiWord && cov.all >= 0.95 && cov.artist > 0 && cov.title > 0) score += 140;
      // A bare artist name: that artist's own uploads first.
      if (sameName(query, artistClean)) score += 120;

      if (RX.officialAudio.test(title)) score += 90;
      else if (RX.audio.test(title) && !RX.lyrics.test(title)) score += 45;

      if (!asked(queryFolded, word('video'))) {
        if (RX.musicVideo.test(title)) score -= 120;
        else if (RX.officialVideo.test(title) && !RX.audio.test(title)) score -= 90;
      }

      if (!asked(queryFolded, RX.live) && (RX.live.test(title) || RX.live.test(artistRaw))) score -= 200;
      if (!asked(queryFolded, RX.cover) && (RX.cover.test(title) || RX.cover.test(artistRaw))) score -= 250;
      if (!asked(queryFolded, RX.remix) && (RX.remix.test(title) || RX.remix.test(artistRaw))) score -= 150;
      if (!asked(queryFolded, RX.lyrics) && (RX.lyrics.test(title) || RX.lyrics.test(artistRaw))) score -= 160;
      if (RX.loop.test(title) || RX.loop.test(artistRaw)) score -= 500;
      if (!asked(queryFolded, RX.junk) && (RX.junk.test(title) || RX.junk.test(artistRaw))) score -= 500;

      if (isLikelyNonMusicStream(title, r.duration, query)) score -= 800;

      // The source's own order breaks ties (it already knows popularity).
      score -= index * 4;

      return { result: r, score, relevance: cov.all };
    })
    // A row that matches nothing of the query and is a bad version anyway is noise.
    .filter((x) => x.score > -300 || x.relevance >= 0.5)
    .filter((x) => x.score > -600)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.result);
};
