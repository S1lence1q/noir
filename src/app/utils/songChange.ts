import type { Variants } from 'motion/react';
import { MOTION } from './motionPresets';

/**
 * How the current song changed, in one place so every surface that shows it (bar, Home hero, Now Playing)
 * swaps the same way: Next arrives from the right, Previous from the left, a tapped song only fades.
 */
export type SongChangeDir = 'next' | 'prev' | 'jump';

const SHIFT_PX = 12;
let dir: SongChangeDir = 'jump';
let resetTimer: ReturnType<typeof setTimeout> | undefined;

/** Called by the playback actions just before the song changes; anything not marked is a jump. */
export function markSongChange(next: SongChangeDir) {
  dir = next;
  clearTimeout(resetTimer);
  resetTimer = setTimeout(() => {
    dir = 'jump';
  }, 1200);
}

export function getSongChangeDir(): SongChangeDir {
  return dir;
}

const shift = (d: SongChangeDir, sign: 1 | -1) => (d === 'next' ? SHIFT_PX * sign : d === 'prev' ? -SHIFT_PX * sign : 0);

/**
 * Variants for the element that carries the song: old leaves with `MOTION.exit`, new arrives with `MOTION.swap`,
 * both from the same frame. Pass the direction as `custom` on the element AND its AnimatePresence.
 * Reduced motion: fade only.
 */
export function songSwapVariants(reduced: boolean): Variants {
  return {
    initial: (d: SongChangeDir) => ({ opacity: 0, x: reduced ? 0 : shift(d, 1) }),
    animate: { opacity: 1, x: 0, transition: MOTION.swap },
    exit: (d: SongChangeDir) => ({ opacity: 0, x: reduced ? 0 : shift(d, -1), transition: MOTION.exit }),
  };
}
