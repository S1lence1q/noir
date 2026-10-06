import { Play } from 'lucide-react';
import type { SearchResult } from '../../../types';
import { strings } from '../../../constants/strings';
import { useGraphicsTheme } from '../../../utils/graphicsTheme';
import { NoirHistoryHeat } from './NoirHistoryHeat';
import { heroField, heroInk, heroWorld } from './NoirHomeHero';

/**
 * History's one graphic: its own object — the week's plays of this song as a ribbon of beads on the
 * song's field. The graphics theme only changes the material (heat or dither, decision 006). It works
 * from the first listen and is never live: chosen when the page opens, so nothing moves while you look.
 */
export function NoirHistoryHero({
  track,
  eyebrow,
  meta,
  plays,
  onPlay,
}: {
  track: SearchResult;
  eyebrow: string;
  meta: string;
  plays: number;
  onPlay: () => void;
}) {
  const material = useGraphicsTheme();
  const world = heroWorld(track);
  return (
    <section
      className="noir-history-hero"
      data-art="heat"
      style={{ background: heroField(world), color: heroInk(world) }}
    >
      <NoirHistoryHeat world={world} seed={`${track.id}|${plays}`} plays={plays} material={material} />
      <div className="noir-history-hero-copy">
        <p className="noir-history-hero-eyebrow">{eyebrow}</p>
        <h2 className="noir-history-hero-title" data-tip={track.title}>
          {track.title}
        </h2>
        <p className="noir-history-hero-artist">{meta}</p>
        <button
          type="button"
          className="noir-play-round mt-5 noir-focus-ring"
          onClick={onPlay}
          aria-label={strings.library.historyPlayAgain}
          data-tip={strings.library.historyPlayAgain}
        >
          <Play className="ml-0.5 h-5 w-5 fill-current" />
        </button>
      </div>
    </section>
  );
}
