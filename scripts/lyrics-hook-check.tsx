/** Dev-only late-duration and delayed-provider cases, opened by lyrics-check.html?hook. */
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useLyrics } from '../src/app/hooks/useLyrics';
import { NoirNowPlayingView } from '../src/app/components/shell/noir/NoirNowPlayingView';
import '../src/styles/index.css';

const text = Array.from({ length: 60 }, (_, i) => `Fixture line ${i + 1}`);
const timed = text.map((line, i) => `[${String(Math.floor(i * 5 / 60)).padStart(2, '0')}:${String(i * 5 % 60).padStart(2, '0')}.00]${line}`).join('\n');
localStorage.setItem('noir_lyrics_cache_v1:late duration fixture::noir hook test', JSON.stringify({
  t: Date.now(), list: [{ duration: 300, syncedLyrics: timed, artistName: 'Noir hook test' }],
}));
const originalFetch = window.fetch.bind(window);
let delayed = false;
window.fetch = async (input, options) => {
  const url = String(input);
  if (url.startsWith('https://lrclib.net/')) {
    if (!delayed) { delayed = true; await new Promise(r => setTimeout(r, 900)); }
    return new Response(JSON.stringify([{ plainLyrics: text.slice(0, 8).join('\n'), artistName: 'Noir hook test' }]));
  }
  if (url.startsWith('https://itunes.apple.com/')) return new Response(JSON.stringify({ results: [], resultCount: 0 }));
  return originalFetch(input, options);
};

function HookCheck() {
  const [title, setTitle] = useState('Late duration fixture');
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const result = useLyrics({ title, artist: 'Noir hook test', artworkUrl: '', audioUrl: '/fixture' }, time, duration);
  return <>
    <div style={{ position: 'fixed', top: 8, left: 8, zIndex: 99999, display: 'flex', gap: 12 }}>
      <button onClick={() => setTime(225)}>Seek to line 45</button>
      <button onClick={() => setDuration(600)}>Set mismatched duration</button>
      <button onClick={() => { setTitle('Delayed plain fixture'); setTime(0); }}>Load delayed plain</button>
    </div>
    <div className="noir-shell" style={{ height: '100vh', paddingTop: 36 }}>
      <NoirNowPlayingView
        song={{ title, artist: 'Noir hook test', artworkUrl: '' }} queue={[]} onSelectFromQueue={() => {}}
        playback={{ duration, currentTime: time, isPlaying: false }} showLyrics sidePanelOpen={false}
        lyrics={result.lyrics} isLoadingLyrics={result.isLoadingLyrics}
        isLyricsSynced={result.isLyricsSynced} currentLyricIndex={result.currentLyricIndex}
      />
    </div>
  </>;
}
createRoot(document.getElementById('root')!).render(<HookCheck />);
