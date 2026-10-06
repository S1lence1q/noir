import { BAYER_8 } from './ditherCover';

/** Five uneven arms (angle offset, length, width) so the mark reads hand-made, not as a font glyph. */
export const MARK_ARMS: { angle: number; length: number; width: number }[] = [
  { angle: -90, length: 46, width: 21 },
  { angle: -17, length: 44, width: 20 },
  { angle: 55, length: 47, width: 22 },
  { angle: 127, length: 45, width: 20 },
  { angle: 199, length: 46, width: 21 },
];

/** Cells across the object: ~4 CSS px per cell at the Home hero's 248 px (Board A's dither scale). */
const GRID = 64;
const cache = new Map<string, string>();
let fieldCanvas: HTMLCanvasElement | null = null;

/** Soft alpha of the mark on a GRID × GRID field (0…1), the spray edge as a blur of the solid shape. */
function markAlpha(scale: number, angle = 0): Float32Array {
  // One small canvas, reused: the turning hero asks for a new frame many times a second.
  fieldCanvas ??= Object.assign(document.createElement('canvas'), { width: GRID, height: GRID });
  const ctx = fieldCanvas.getContext('2d', { willReadFrequently: true });
  const alpha = new Float32Array(GRID * GRID);
  if (!ctx) return alpha;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, GRID, GRID);
  const k = (GRID / 100) * scale;
  const off = (GRID - 100 * k) / 2;
  ctx.setTransform(k, 0, 0, k, off, off);
  // Turning happens to the shape, before the threshold: the cells stay on the screen's grid.
  ctx.translate(50, 50);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.translate(-50, -50);
  ctx.fillStyle = '#000';
  for (const { angle, length, width } of MARK_ARMS) {
    ctx.save();
    ctx.translate(50, 50);
    ctx.rotate(((angle + 90) * Math.PI) / 180);
    ctx.beginPath();
    ctx.roundRect(-width / 2, -length, width, length, width * 0.28);
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(50, 50, 13, 0, Math.PI * 2);
  ctx.fill();

  const { data } = ctx.getImageData(0, 0, GRID, GRID);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3] / 255;

  // Two box-blur passes (radius 1): the edge dissolves over ~2 cells, the body stays solid.
  const tmp = new Float32Array(alpha.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < GRID; y++)
      for (let x = 0; x < GRID; x++) {
        let sum = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= GRID || yy >= GRID) continue;
            sum += alpha[yy * GRID + xx];
            n++;
          }
        tmp[y * GRID + x] = sum / n;
      }
    alpha.set(tmp);
  }
  return alpha;
}

/**
 * The NOIR mark as 1-bit ordered dither: square cells in `color` on a transparent field.
 * Same object as the Home hero's spray mark, in the Grain material (decision 006).
 * `scale` sizes the mark inside the square (the spray hero uses 0.72).
 */
function paintCells(ctx: CanvasRenderingContext2D, alpha: Float32Array, color: string, px: number) {
  ctx.clearRect(0, 0, px, px);
  ctx.fillStyle = color;
  const cell = px / GRID;
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      if (alpha[y * GRID + x] > BAYER_8[(y % 8) * 8 + (x % 8)]) {
        ctx.fillRect(Math.round(x * cell), Math.round(y * cell), Math.ceil(cell), Math.ceil(cell));
      }
    }
}

/**
 * The dithered mark turned by `angle` degrees, painted into a px × px canvas. Used by the Home hero
 * so the Grain mark turns like the spray one: the shape rotates, the 1-bit grid doesn't.
 */
export function drawDitheredMark(ctx: CanvasRenderingContext2D, color: string, px: number, angle: number, scale = 0.72) {
  paintCells(ctx, markAlpha(scale, angle), color, px);
}

export function renderDitheredMark(color: string, px: number, scale = 0.72): string {
  const key = `${color}|${px}|${scale}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const alpha = markAlpha(scale);
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  paintCells(ctx, alpha, color, px);
  const url = canvas.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
