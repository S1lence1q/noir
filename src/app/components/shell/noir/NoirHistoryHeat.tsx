import { useEffect, useRef, useState } from 'react';
import { BAYER_8, type ColorWorld } from '../../../utils/ditherCover';
import { PARTNER_INK } from '../../../utils/monogram';
import { applyHeat, buildRamp, seededRandom } from '../../../utils/grainRender';
import { HEAT_RAMPS } from '../../../utils/heatFigure';

/**
 * History hero's object: a ribbon on the song's colour field, a bead for each play this week
 * (up to 12), so a song you keep returning to is a heavier form. Same inputs → same image.
 * Heat: blurred shape → heat ramp → grain (the Stats week pipeline). Grain: the same blurred shape
 * as 1-bit ordered dither in the field's partner ink (decision 006).
 */
const MAX_BEADS = 12;
/** Grain material: one dither cell, in CSS px (Board A's scale, like the Home hero). */
const CELL_CSS = 4;

export type HistoryFormMaterial = 'heat' | 'grain';

function render(canvas: HTMLCanvasElement, world: ColorWorld, seed: string, plays: number, material: HistoryFormMaterial) {
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (!cssW || !cssH) return false;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const shape = document.createElement('canvas');
  shape.width = w;
  shape.height = h;
  const sx = shape.getContext('2d');
  if (!ctx || !sx) return false;

  const rand = seededRandom(`history-heat:${seed}`);
  sx.fillStyle = '#000';
  sx.fillRect(0, 0, w, h);
  sx.filter = `blur(${Math.round(h * 0.05)}px)`;
  sx.fillStyle = '#fff';
  sx.strokeStyle = '#fff';
  sx.lineCap = 'round';
  sx.lineJoin = 'round';

  // A loose S-curve across the right side, different per song.
  const flip = rand() > 0.5 ? 1 : -1;
  const x0 = w * 0.42;
  const x1 = w * 1.04;
  const yAt = (t: number) => h * (0.5 + flip * 0.26 * Math.sin(t * Math.PI * 2) * (0.8 + 0.2 * Math.cos(t * 5)));
  const beads = Math.min(MAX_BEADS, Math.max(1, plays));
  const heft = 0.45 + 0.55 * Math.min(1, plays / 10);

  sx.lineWidth = h * (0.045 + 0.05 * heft);
  sx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const x = x0 + (x1 - x0) * t;
    const y = yAt(t);
    if (i) sx.lineTo(x, y);
    else sx.moveTo(x, y);
  }
  sx.stroke();

  for (let i = 0; i < beads; i++) {
    const t = beads === 1 ? 0.55 : 0.08 + (0.84 * i) / (beads - 1);
    const r = h * (0.07 + rand() * 0.1) * (0.7 + 0.5 * heft);
    sx.beginPath();
    sx.arc(x0 + (x1 - x0) * t, yAt(t), r, 0, Math.PI * 2);
    sx.fill();
  }

  if (material === 'grain') {
    const shapeData = sx.getImageData(0, 0, w, h).data;
    const cell = Math.max(2, Math.round(CELL_CSS * dpr));
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = PARTNER_INK[world];
    for (let cy = 0, gy = 0; cy < h; cy += cell, gy++)
      for (let cx = 0, gx = 0; cx < w; cx += cell, gx++) {
        const sxp = Math.min(w - 1, cx + (cell >> 1));
        const syp = Math.min(h - 1, cy + (cell >> 1));
        const v = shapeData[(syp * w + sxp) * 4] / 255;
        if (v > BAYER_8[(gy % 8) * 8 + (gx % 8)]) ctx.fillRect(cx, cy, cell, cell);
      }
    return true;
  }

  const out = ctx.createImageData(w, h);
  applyHeat(sx.getImageData(0, 0, w, h).data, out.data, buildRamp(HEAT_RAMPS[world]), seededRandom(seed));
  ctx.putImageData(out, 0, 0);
  return true;
}

export function NoirHistoryHeat({
  world,
  seed,
  plays,
  material = 'heat',
}: {
  world: ColorWorld;
  seed: string;
  plays: number;
  material?: HistoryFormMaterial;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let frame = 0;
    let lastW = 0;
    const draw = () => {
      if (canvas.clientWidth === lastW) return;
      lastW = canvas.clientWidth;
      if (render(canvas, world, seed, plays, material)) setReady(true);
    };
    setReady(false);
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
  }, [world, seed, plays, material]);

  return (
    <canvas
      ref={ref}
      className="noir-history-heat"
      data-material={material}
      data-ready={ready || undefined}
      aria-hidden
    />
  );
}
