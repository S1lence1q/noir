/** Dev-only artist portrait regression cases; run node scripts/artist-check-server.mjs.
 * Real ArtistView/Artwork with synthetic local portraits and cached secondary data.
 * Delayed images use actual HTTP responses, not an Image/decode mock.
 */
import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { NoirArtistView } from '../src/app/components/shell/noir/NoirArtistView';
import { setGraphCache } from '../src/app/services/musicGraph/cache';
import type { SearchResult, VerifiedArtist } from '../src/app/types';
import '../src/styles/index.css';

const name = 'Portrait fixture';
// Avoid unrelated provider lookups during portrait tests; no user library is written.
for (const key of [`artist-albums-v3:${name.toLowerCase()}:50`, `similar-artists:${name.toLowerCase()}:10`, `artist-bio-v2:${name.toLowerCase()}`]) {
  await setGraphCache(key, key.includes('bio') ? { text: 'Synthetic portrait test.', source: 'wikipedia' } : [], 600000);
}
const tracks: SearchResult[] = Array.from({ length: 5 }, (_, i) => ({
  id: `portrait-test-${i}`, title: `Fixture track ${i + 1}`, artist: name, videoId: '', thumbnail: '',
}));
const portrait = (query = '') => `/__artist-check/portrait.svg?${query}`;
const valid = portrait('cached=1');
const cases = ['cold','warm','decode','failed','missing','cached','switch'];
function App() {
  const [artist, setArtist] = useState<VerifiedArtist>({ name, thumbnail: '' });
  const [identityPending, setIdentityPending] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [show, setShow] = useState(false);
  const [result, setResult] = useState('Choose a case');
  const [runningAll, setRunningAll] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const reportRef = useRef<HTMLOutputElement>(null);
  const runRef = useRef(0);
  const run = (kind: string) => {
    return new Promise<Record<string, any>>((resolve) => {
    const id = ++runRef.current;
    const fresh = (query: string) => portrait(`${query}&run=${id}`);
    setShow(true);
    setIdentityPending(kind === 'cold' || kind === 'warm');
    setIsLoading(kind === 'cold');
    setArtist({ name, thumbnail: kind === 'decode' ? fresh('delay=2000') : kind === 'failed' ? fresh('delay=800&fail=1') : kind === 'cached' || kind === 'switch' ? valid : '' });
    if (kind === 'cold' || kind === 'warm') setTimeout(() => {
      if (runRef.current !== id) return;
      setArtist({ name, thumbnail: valid }); setIdentityPending(false); setIsLoading(false);
    }, 2400);
    if (kind === 'missing') setIdentityPending(false);
    if (kind === 'switch') setTimeout(() => {
      if (runRef.current === id) setArtist({ name, thumbnail: fresh('delay=1500&color=rose') });
    }, 1000);
    setResult('Recording for 4 seconds');
    const start = performance.now();
    const frames: Record<string, any>[] = [];
    const tick = () => {
      if (runRef.current !== id) return;
      const box = document.querySelector('.noir-artist-hero-portrait');
      const rect = box?.getBoundingClientRect();
      const img = box?.querySelector('img');
      const imageStyle = img && getComputedStyle(img);
      const visibleImage = !!imageStyle && imageStyle.visibility !== 'hidden';
      frames.push({ t: Math.round(performance.now() - start), fallback: !!box?.querySelector('.noir-dither-cover'), image: visibleImage,
        loaded: !!img && img.complete && img.naturalWidth > 0,
        opacity: imageStyle ? Number(imageStyle.opacity) : null, fading: !!img?.classList.contains('is-fading-in'),
        src: img?.getAttribute('src'), x: rect?.x, y: rect?.y, width: rect?.width, height: rect?.height,
        titleY: document.querySelector('.noir-artist-hero-name')?.getBoundingClientRect().y,
      });
      if (performance.now() - start < 4000) return requestAnimationFrame(tick);
      const stable = frames.filter(f => f.t >= 1000);
      const range = (key: string) => {
        const values = stable.map(f => f[key]).filter(v => v != null);
        return values.length ? Math.max(...values) - Math.min(...values) : null;
      };
      const report = { kind, samples: frames.length, firstImageAt: frames.find(f => f.image)?.t,
        fallbackBeforePhoto: frames.filter(f => f.fallback && f.t < (frames.find(f => f.image)?.t ?? 4000)).length,
        unloadedImageFrames: frames.filter(f => f.image && !f.loaded).length,
        photoFadeFrames: frames.filter(f => f.image && f.fading && f.opacity < 1).length,
        fallbackAfter1s: stable.filter(f => f.fallback).length, last: frames.at(-1),
        settledRange: Object.fromEntries(['x','y','width','height','titleY'].map(k => [k,range(k)])),
      };
      setResult(JSON.stringify(report, null, 1));
      if (reportRef.current) reportRef.current.dataset.frames = JSON.stringify(frames);
      resolve(report);
    };
    requestAnimationFrame(tick);
    });
  };
  const runAll = async () => {
    setRunningAll(true);
    const reports = [];
    for (const kind of cases) reports.push(await run(kind));
    const failures = reports.filter(r =>
      r.unloadedImageFrames > 0 || Object.values(r.settledRange).some(n => typeof n === 'number' && n > 0.1) ||
      (['missing','failed'].includes(r.kind) ? !r.last.fallback : !r.last.image || r.fallbackBeforePhoto > 0) ||
      (['cold','warm'].includes(r.kind) && r.firstImageAt < 2300) ||
      (r.kind === 'decode' && r.firstImageAt < 1900) ||
      (['decode','switch'].includes(r.kind) && r.photoFadeFrames === 0)
    ).map(r => r.kind);
    setResult(JSON.stringify({ pass: failures.length === 0, failures, reports }, null, 1));
    setRunningAll(false);
  };
  return <>
    <aside hidden={!controlsVisible} style={{ position:'fixed',top:0,left:0,right:0,zIndex:99999,background:'#111',color:'white',padding:8,fontSize:12 }}>
      <button disabled={runningAll} onClick={runAll} style={{marginRight:16}}>Run all checks</button>
      {cases.map(kind => <button disabled={runningAll} key={kind} onClick={() => run(kind)} style={{marginRight:16}}>{kind}</button>)}
      <button disabled={runningAll} onClick={() => setControlsVisible(false)}>Hide test controls</button>
      <output id="artist-check-result" ref={reportRef} style={{ position:'absolute',right:8,top:38,width:300,maxHeight:250,overflow:'auto',whiteSpace:'pre-wrap',background:'#111',font:'10px monospace' }}>{result}</output>
    </aside>
    <main className="noir-shell" style={{ minHeight:'100vh',padding:'60px 32px' }}>
      {show && <NoirArtistView key={runRef.current} artist={artist} tracks={tracks} isLoading={isLoading} identityPending={identityPending}
        onSelectSong={() => {}} onAddToQueue={() => {}} />}
    </main>
  </>;
}
createRoot(document.getElementById('root')!).render(<App />);
