import type { SearchResult } from '../types';
import { normalizeName } from '../services/musicGraph/normalize';

/**
 * Real chart movement for Discover's "Climbing": the order of each chart is remembered once a day
 * (localStorage, last 8 days), and today's order is compared with the most recent earlier day.
 * No earlier day → no movement (the section hides; nothing is invented).
 */
const KEY = 'noir_chart_snapshots_v1';
const KEEP_DAYS = 8;

type Snapshots = Record<string, Record<string, string[]>>;

export type ChartMove = {
  track: SearchResult;
  chartId: string;
  position: number;
  /** Places climbed since the last snapshot; null = new entry. */
  climbed: number | null;
};

const trackKey = (t: Pick<SearchResult, 'title' | 'artist'>) => `${normalizeName(t.artist)}::${normalizeName(t.title)}`;

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function read(): Snapshots {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** Remember today's order of a chart (first load of the day wins; later loads the same day are ignored). */
export function recordChartSnapshot(chartId: string, tracks: SearchResult[]): void {
  if (tracks.length === 0) return;
  const all = read();
  const days = all[chartId] ?? {};
  const day = today();
  if (days[day]) return;
  days[day] = tracks.map(trackKey);
  const kept = Object.keys(days).sort().slice(-KEEP_DAYS);
  all[chartId] = Object.fromEntries(kept.map((d) => [d, days[d]]));
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage full: no movement, no harm */
  }
}

/** Songs that climbed or entered since the last earlier snapshot of this chart. */
export function chartMoves(chartId: string, tracks: SearchResult[]): ChartMove[] {
  const days = read()[chartId];
  if (!days) return [];
  const earlier = Object.keys(days)
    .filter((d) => d < today())
    .sort()
    .pop();
  if (!earlier) return [];
  const before = new Map(days[earlier].map((key, i) => [key, i + 1]));
  const moves: ChartMove[] = [];
  tracks.forEach((track, i) => {
    const position = i + 1;
    const was = before.get(trackKey(track));
    if (was === undefined) moves.push({ track, chartId, position, climbed: null });
    else if (was > position) moves.push({ track, chartId, position, climbed: was - position });
  });
  return moves;
}

/**
 * The biggest moves across charts, each song once. A new entry weighs like the places it would
 * have climbed from just outside the chart; a climb weighs its places.
 */
export function topMoves(charts: { id: string; tracks: SearchResult[] }[], limit = 6): ChartMove[] {
  const all = charts.flatMap(({ id, tracks }) =>
    chartMoves(id, tracks).map((move) => ({
      move,
      weight: move.climbed ?? tracks.length + 1 - move.position,
    }))
  );
  all.sort((a, b) => b.weight - a.weight || a.move.position - b.move.position);
  const seen = new Set<string>();
  const out: ChartMove[] = [];
  for (const { move } of all) {
    const key = trackKey(move.track);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(move);
    if (out.length >= limit) break;
  }
  return out;
}
