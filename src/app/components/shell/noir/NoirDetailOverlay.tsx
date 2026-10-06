import { ReactNode, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft } from 'lucide-react';
import { MOTION, prefersReducedMotion, withReducedMotion } from '../../../utils/motionPresets';
import { strings } from '../../../constants/strings';

type NoirDetailOverlayProps = {
  children: ReactNode;
  onClose: () => void;
  /** Shown centred in the header once the page's own hero has scrolled away — never twice on screen. */
  title?: string;
  /** Where Back goes ("Discover", "Favorites", an artist under a mix). */
  backLabel?: string;
};

let handoffAt = 0;

/**
 * Call right before a detail page opens from Now Playing. The page then arrives fully opaque and
 * in place: Now Playing dissolves over it, and the page underneath never shows through the gap
 * that the normal fade-in from just below would leave.
 */
export function markDetailHandoff() {
  handoffAt = Date.now();
}

/** True for a moment after `markDetailHandoff` (Now Playing reads it too, to skip its cover flight). */
export function isDetailHandoffFresh(): boolean {
  return Date.now() - handoffAt < 600;
}

const consumeDetailHandoff = isDetailHandoffFresh;

/** Roughly the hero's height: past this the hero (and its title) is out of view. */
const TITLE_AFTER_SCROLL = 200;

export function NoirDetailOverlay({ children, onClose, title, backLabel }: NoirDetailOverlayProps) {
  const reduced = prefersReducedMotion();
  const [handoff] = useState(consumeDetailHandoff);
  const [heroGone, setHeroGone] = useState(false);
  return (
    <motion.div
      // A page laid on top: settles in from just below. Close is the same move in reverse — the
      // page tucks down into a rounded card, shrinking and accelerating away (ease-in, so it
      // leaves with intent) while the page underneath brightens.
      initial={handoff ? false : reduced ? { opacity: 0 } : { opacity: 0, y: 28, scale: 0.985, borderRadius: 0 }}
      animate={{ opacity: 1, y: 0, scale: 1, borderRadius: 0 }}
      exit={
        reduced
          ? { opacity: 0, transition: { duration: 0.15 } }
          : {
              opacity: 0,
              y: '7%',
              scale: 0.94,
              borderRadius: 36,
              transition: { ...MOTION.tuck, opacity: { duration: 0.24, delay: 0.06 } },
            }
      }
      transition={reduced ? { duration: 0.15 } : { ...MOTION.settle, opacity: { duration: 0.22 } }}
      style={{ transformOrigin: '50% 30%' }}
      className="absolute inset-0 z-40 flex flex-col overflow-hidden bg-black"
    >
      {/* Same spot as Library's back link: on the content edge, on the page-title line. */}
      <header className="relative shrink-0 pb-2 pt-6">
        <div className="noir-content flex">
          <button
            type="button"
            onClick={onClose}
            className="noir-back-link group noir-focus-ring"
            aria-label={backLabel ? strings.nav.backTo(backLabel) : strings.nav.back}
          >
            <ArrowLeft
              className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5"
              strokeWidth={1.75}
            />
            {backLabel ?? strings.nav.back}
          </button>
        </div>
        {title && (
          <motion.p
            className="noir-detail-overlay-title"
            initial={false}
            animate={{ opacity: heroGone ? 1 : 0 }}
            transition={withReducedMotion(MOTION.panel)}
            aria-hidden
          >
            {title}
          </motion.p>
        )}
      </header>

      <div
        className="min-h-0 flex-1 overflow-y-auto scrollbar-none pb-10"
        onScroll={(e) => {
          const gone = e.currentTarget.scrollTop > TITLE_AFTER_SCROLL;
          if (gone !== heroGone) setHeroGone(gone);
        }}
      >
        <div className="noir-content">{children}</div>
      </div>
    </motion.div>
  );
}
