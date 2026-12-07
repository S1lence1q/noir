import { useEffect, useMemo, useRef, useState } from 'react';
import { seededRandom } from '../../../utils/grainRender';
import { yearDayDate, type YearDays } from '../../../services/listening/yearDays';

/**
 * "Your year": every day of the last year as one halftone dot in a Monday-first calendar (weeks
 * across, weekdays down). A dot's area is the minutes you listened that day, so a heavy month reads
 * as darker print; the biggest day is Ember; a day without music is a pin-prick, so gaps show.
 * Same data → same image. Hovering a day names it in the line under the grid (no tooltip).
 */
const INK = [237, 232, 222] as const; // Bone
const PEAK = [232, 80, 2] as const; // Ember

function render(canvas: HTMLCanvasElement, year: YearDays, hover: number | null) {
  const cssW = canvas.clientWidth;
  if (!cssW) return false;
  const cols = year.days.length / 7;
  const cell = cssW / cols;
  const cssH = cell * 7;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const rand = seededRandom('your-year');
  const max = Math.max(1, ...year.days.map((m) => m ?? 0));
  const TAU = Math.PI * 2;

  year.days.forEach((m, i) => {
    const wobble = 0.92 + 0.16 * rand();
    if (m === null) return;
    const x = (Math.floor(i / 7) + 0.5) * cell;
    const y = ((i % 7) + 0.5) * cell;
    const rgb = i === year.peakIndex ? PEAK : INK;
    const hovered = i === hover;
    if (m < 1) {
      ctx.fillStyle = `rgba(${INK[0]},${INK[1]},${INK[2]},${hovered ? 0.6 : 0.2})`;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.8, cell * 0.07), 0, TAU);
      ctx.fill();
      return;
    }
    // Area ∝ minutes: radius ∝ √minutes, with a floor so ten minutes still prints.
    const r = cell * 0.47 * Math.max(0.22, Math.sqrt(m / max)) * wobble;
    ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${hover !== null && !hovered ? 0.82 : 1})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  });

  if (hover !== null && year.days[hover] !== null) {
    const x = (Math.floor(hover / 7) + 0.5) * cell;
    const y = ((hover % 7) + 0.5) * cell;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, cell * 0.5, 0, TAU);
    ctx.stroke();
  }
  return true;
}

export function NoirYearHeat({
  year,
  onHover,
  className,
}: {
  year: YearDays;
  onHover?: (index: number | null) => void;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const key = year.days.join(',');

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let frame = 0;
    const draw = () => {
      if (render(canvas, year, hover)) setReady(true);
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
  }, [key, hover]);

  // Month names over the first column that holds the 1st of that month.
  const months = useMemo(() => {
    const cols = year.days.length / 7;
    const out: Array<{ label: string; left: number }> = [];
    let last = -Infinity;
    for (let i = year.firstIndex; i <= year.todayIndex; i++) {
      const d = yearDayDate(year, i);
      if (d.getDate() !== 1 && i !== year.firstIndex) continue;
      const col = Math.floor(i / 7);
      if (col - last < 3) continue; // a month starting two columns after the first label would collide
      last = col;
      out.push({ label: d.toLocaleDateString('en-GB', { month: 'short' }), left: (col / cols) * 100 });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const pick = (clientX: number, clientY: number) => {
    const canvas = ref.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cols = year.days.length / 7;
    const cell = rect.width / cols;
    const col = Math.floor((clientX - rect.left) / cell);
    const row = Math.floor((clientY - rect.top) / cell);
    if (col < 0 || col >= cols || row < 0 || row > 6) return null;
    const i = col * 7 + row;
    return year.days[i] === null ? null : i;
  };

  const update = (i: number | null) => {
    setHover(i);
    onHover?.(i);
  };

  return (
    <div className={className}>
      <div className="noir-year-months" aria-hidden>
        {months.map((m) => (
          <span key={`${m.label}-${m.left}`} style={{ left: `${m.left}%` }}>
            {m.label}
          </span>
        ))}
      </div>
      <canvas
        ref={ref}
        className="noir-year-canvas"
        data-ready={ready || undefined}
        aria-hidden
        onPointerMove={(e) => {
          const i = pick(e.clientX, e.clientY);
          if (i !== hover) update(i);
        }}
        onPointerLeave={() => update(null)}
      />
    </div>
  );
}
