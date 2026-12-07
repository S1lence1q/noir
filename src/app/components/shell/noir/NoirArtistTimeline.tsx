import { useEffect, useRef, useState } from 'react';
import { seededRandom, smoothstep } from '../../../utils/grainRender';

/**
 * "You and X": your weeks with an artist as a printed strip. One column of halftone dots per
 * week, as tall as your listens that week (square root, so one heavy week doesn't flatten the
 * rest); the dots thin out toward the top like ink running dry, the busiest week is Ember, and a
 * week with nothing is a faint baseline so the gaps read as time. Same data → same image.
 */
const INK = [237, 232, 222] as const; // Bone
const PEAK = [232, 80, 2] as const; // Ember
const DOT_CSS = 6;

function render(canvas: HTMLCanvasElement, weeks: number[], peak: number, seed: string) {
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (!cssW || !cssH || weeks.length === 0) return false;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.clearRect(0, 0, w, h);

  const rand = seededRandom(`artist-weeks:${seed}`);
  const step = DOT_CSS * dpr;
  const colW = w / weeks.length;
  const perWeek = Math.max(1, Math.floor(colW / step));
  // A gutter between weeks once they are wide enough to need one.
  const drawn = perWeek >= 3 ? perWeek - 1 : perWeek;
  const max = Math.max(1, ...weeks);
  const rows = Math.floor(h / step);
  const TAU = Math.PI * 2;

  weeks.forEach((plays, week) => {
    const rgb = plays > 0 && week === peak ? PEAK : INK;
    const left = week * colW + (colW - perWeek * step) / 2;
    const height = plays > 0 ? Math.max(1.2, rows * 0.94 * Math.sqrt(plays / max)) : 0;
    for (let k = 0; k < drawn; k++) {
      const x = left + (k + 0.5) * step;
      if (plays === 0) {
        ctx.fillStyle = `rgba(${INK[0]},${INK[1]},${INK[2]},0.22)`;
        ctx.beginPath();
        ctx.arc(x, h - step / 2, dpr * 0.9, 0, TAU);
        ctx.fill();
        continue;
      }
      for (let r = 0; r < rows; r++) {
        const t = (r + 0.5) / height;
        const y = h - (r + 0.5) * step;
        if (t <= 1) {
          const size = 1 - 0.6 * smoothstep(0.45, 1, t);
          const wobble = 0.9 + 0.2 * rand();
          ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
          ctx.beginPath();
          ctx.arc(x, y, (step / 2) * 0.92 * size * wobble, 0, TAU);
          ctx.fill();
        } else if (t < 1.35) {
          // Stipple just above the column: a few fine dots, fading out.
          if (rand() > (1.35 - t) * 2.2) continue;
          ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.85)`;
          ctx.beginPath();
          ctx.arc(x + (rand() - 0.5) * step * 0.8, y + (rand() - 0.5) * step * 0.8, dpr * (0.5 + rand() * 0.5), 0, TAU);
          ctx.fill();
        }
      }
    }
  });
  return true;
}

export function NoirArtistTimeline({
  weeks,
  peakWeek,
  seed,
  className,
}: {
  weeks: number[];
  peakWeek: number;
  seed: string;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const key = weeks.join(',');

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let frame = 0;
    let lastW = 0;
    const draw = () => {
      if (canvas.clientWidth === lastW) return;
      lastW = canvas.clientWidth;
      if (render(canvas, weeks, peakWeek, seed)) setReady(true);
    };
    draw();
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    });
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, peakWeek, seed]);

  return <canvas ref={ref} className={className} data-ready={ready || undefined} aria-hidden />;
}
