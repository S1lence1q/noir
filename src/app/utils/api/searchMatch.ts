/**
 * Query ↔ text matching for search ranking and the artist card. Self-contained (no imports) so the
 * node tests can load it directly (`scripts/search-match.test.mjs`).
 *
 * - Folds case, accents and Danish letters: "brune ojne" finds "Brune Øjne", "trøje" finds "troje".
 * - Tolerates one typo in a word of 4+ letters, two in 8+ ("hvil i bass" → "Hvil i bas",
 *   "signalr" → "Signaler"). Short words must match exactly, so "mas" never matches "max".
 * - A word may also be the start of a longer word once it has 3+ letters ("gucc" → "Gucci").
 */

export function foldText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function foldTokens(value: string): string[] {
  const folded = foldText(value);
  return folded ? folded.split(' ') : [];
}

/** Optimal string alignment distance (Damerau–Levenshtein with adjacent swaps), capped. */
export function editDistance(a: string, b: string, cap = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => {
    const row = new Array<number>(cols).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j < cols; j++) d[0][j] = j;
  for (let i = 1; i < rows; i++) {
    let rowMin = Infinity;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2][j - 2] + 1);
      d[i][j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > cap) return cap + 1;
  }
  return d[rows - 1][cols - 1];
}

function typoBudget(word: string): number {
  if (word.length >= 8) return 2;
  if (word.length >= 4) return 1;
  return 0;
}

/** 1 = same word, 0.9 = folded prefix or one-letter variant ("bas"/"bass"), 0.8 = typo, 0 = no. */
export function wordMatch(queryWord: string, word: string): number {
  if (!queryWord || !word) return 0;
  if (queryWord === word) return 1;
  if (queryWord.length >= 3 && word.startsWith(queryWord)) return 0.9;
  // "bass" for "bas": one extra or missing letter at the end of a 3-letter word is still the word.
  if (queryWord.length >= 3 && word.length >= 3 && Math.abs(queryWord.length - word.length) === 1) {
    const [short, long] = queryWord.length < word.length ? [queryWord, word] : [word, queryWord];
    if (long.startsWith(short) && short.length >= 3) return 0.9;
  }
  const budget = Math.min(typoBudget(queryWord), typoBudget(word));
  if (budget === 0) return 0;
  return editDistance(queryWord, word, budget) <= budget ? 0.8 : 0;
}

/** Best match of one query word among a text's words. */
function bestWordMatch(queryWord: string, words: string[]): number {
  let best = 0;
  for (const word of words) {
    const m = wordMatch(queryWord, word);
    if (m > best) best = m;
    if (best === 1) break;
  }
  return best;
}

/**
 * How much of the query a text covers, 0–1: the mean of each query word's best match. A word joined
 * across a space also counts ("hvili" → "hvil i", "brune ojne" → "bruneojne" is not needed).
 */
export function coverage(query: string | string[], text: string): number {
  const q = Array.isArray(query) ? query : foldTokens(query);
  if (q.length === 0) return 0;
  const words = foldTokens(text);
  if (words.length === 0) return 0;
  const joined = words.join('');
  let sum = 0;
  for (const qw of q) {
    let m = bestWordMatch(qw, words);
    if (m < 1 && qw.length >= 4 && joined.includes(qw)) m = Math.max(m, 0.9);
    sum += m;
  }
  return sum / q.length;
}

/** The query names this text (an artist name) as a whole: every word matched, nothing extra in the name. */
export function sameName(query: string, name: string): boolean {
  const q = foldTokens(query);
  const n = foldTokens(name);
  if (q.length === 0 || n.length === 0) return false;
  if (q.join(' ') === n.join(' ')) return true;
  if (q.join('') === n.join('')) return true;
  if (q.length !== n.length) {
    // "hvil i bass" vs "hvil i bas" has equal counts; a different count is only the same name when glued.
    return false;
  }
  for (let i = 0; i < q.length; i++) {
    const m = wordMatch(q[i], n[i]);
    // A prefix is not the whole name ("tri" is not "Trim"); typo and one-letter variants are, but
    // only for words of 4+ letters ("mas" is not "Mass", "bass" is "bas").
    if (m === 1) continue;
    if (m === 0 || q[i].length < 4 || n[i].length < 3) return false;
    if (m === 0.9 && q[i].length + 1 < n[i].length) return false;
  }
  return true;
}

/**
 * Split the query into an artist part and a song part for a row: "trim gucci trøje" against
 * Trim — "Gucci trøje" covers fully. Returns 0–1, where 1 means every query word lands in either
 * the artist or the title, and both are touched (or the query is just the title).
 */
export function rowCoverage(query: string, artist: string, title: string): { all: number; artist: number; title: number } {
  const q = foldTokens(query);
  if (q.length === 0) return { all: 0, artist: 0, title: 0 };
  const artistWords = foldTokens(artist);
  const titleWords = foldTokens(title);
  let sum = 0;
  let artistHits = 0;
  let titleHits = 0;
  for (const qw of q) {
    const a = bestWordMatch(qw, artistWords);
    const t = bestWordMatch(qw, titleWords);
    sum += Math.max(a, t);
    if (a >= 0.8) artistHits += 1;
    if (t >= 0.8) titleHits += 1;
  }
  return { all: sum / q.length, artist: artistHits / q.length, title: titleHits / q.length };
}
