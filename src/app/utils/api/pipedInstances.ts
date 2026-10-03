/** Checked 2026-10-04: only private.coffee answers with CORS headers; the others are flaky and kept in case they recover. */
export const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.leptons.xyz',
];

export const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://invidious.privacyredirect.com',
  'https://invidious.io.lol',
];

/** music_songs first; videos only as fallback with strict non-music filtering. Never use `all`. */
export const PIPED_SEARCH_FILTERS = ['music_songs', 'videos'] as const;

export const TOPIC_INVIDIOUS_INSTANCES = INVIDIOUS_INSTANCES;
