import { useEffect, useRef, useState } from 'react';

/**
 * Long song lists (a Spotify import can bring thousands of liked songs) render in slices: the
 * first `initial` rows at once, then `step` more whenever the space below them comes within reach
 * of the viewport. A spacer the height of the rows not yet drawn keeps the page as tall as the
 * full list, so the scrollbar doesn't jump. Measured: 3000 favorites opened in ~4.9 s and each
 * wheel step took ~1 s before this.
 */
export function useProgressiveList(total: number, { initial = 120, step = 240, rowPitch = 74 } = {}) {
  const [count, setCount] = useState(() => Math.min(total, initial));
  const spacerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCount((c) => Math.min(total, Math.max(c, initial)));
  }, [total, initial]);

  useEffect(() => {
    const el = spacerRef.current;
    if (!el || count >= total) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setCount((c) => Math.min(total, c + step));
      },
      // The page scrolls inside the canvas, not the window: margins only reach ahead from there.
      { root: el.closest('.overflow-y-auto'), rootMargin: '1600px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [count, total, step]);

  const shown = Math.min(count, total);
  return { count: shown, spacerRef, spacerHeight: Math.max(0, total - shown) * rowPitch };
}
