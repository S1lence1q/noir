/** Dev-only timed regression/preview for the real presentation hook and player components.
 * Open /scripts/lyrics-presentation-check.html on a dedicated Vite port; ?reduced emulates reduced motion.
 */
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useLyricsPresentation } from '../src/app/hooks/useLyricsPresentation';
import { NoirNowPlayingView } from '../src/app/components/shell/noir/NoirNowPlayingView';
import { CompactPlayerBar } from '../src/app/components/shell/CompactPlayerBar';
import '../src/styles/index.css';

const reduced = new URLSearchParams(location.search).has('reduced');
if (reduced) {
  const original = window.matchMedia.bind(window);
  window.matchMedia = query => {
    const result = original(query);
    if (query.includes('prefers-reduced-motion')) Object.defineProperty(result, 'matches', { value: true });
    return result;
  };
  // Apply the app's actual reduce rules as well as its JS preference, without changing the OS setting.
  const rules: string[] = [];
  const read = (list: CSSRuleList) => {
    for (const rule of Array.from(list)) {
      if (rule instanceof CSSMediaRule && rule.conditionText.includes('prefers-reduced-motion: reduce')) rules.push(...Array.from(rule.cssRules).map(r => r.cssText));
      else if ('cssRules' in rule) read((rule as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) { try { read(sheet.cssRules); } catch {} }
  const style = document.createElement('style'); style.textContent = rules.join('\n'); document.head.append(style);
}
const lyrics = Array.from({ length: 8 }, (_, i) => ({ time: i * 10, text: `A little room for the music ${i + 1}` }));
const art = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><rect width="500" height="500" fill="#1f3fbf"/><circle cx="250" cy="250" r="136" fill="none" stroke="#ede8de" stroke-width="20"/></svg>');
type Song = { key: string; hasLyrics: boolean; loading?: boolean };
const first: Song = { key: 'With lyrics', hasLyrics: true };
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
async function framesFor(ms: number) {
  const start = performance.now(); const frames = [];
  do {
    await frame();
    const box = document.querySelector('.noir-now-playing-art-slot')?.getBoundingClientRect();
    const button = document.querySelector('[data-check-lyrics-button]')?.querySelector('button[aria-label*="lyrics"]');
    frames.push({ t: Math.round(performance.now() - start), active: !!document.querySelector('.has-lyrics'),
      flight: !!document.querySelector('[data-lyrics-return-flight]'), notice: !!document.querySelector('.noir-lyrics-handoff'), waiting: !!document.querySelector('.noir-compact-lyrics--waiting'),
      selected: button?.getAttribute('aria-pressed') === 'true', disabled: (button as HTMLButtonElement)?.disabled,
      x: box?.x, width: box?.width });
  } while (performance.now() - start < ms);
  return frames;
}
function Presenter({ song, preferred, setPreferred, visible }: { song: Song; preferred: boolean; setPreferred: (v:boolean)=>void; visible:boolean }) {
  const presentation = useLyricsPresentation({ songKey: song.key, preferred, hasLyrics: song.hasLyrics, loading: !!song.loading, visible });
  return <div className="noir-shell" style={{ height: '100vh', paddingTop: 36 }}>
    <div style={{height:'calc(100vh - 130px)' }}>
      {visible && <NoirNowPlayingView song={{title:song.key,artist:'Noir test',artworkUrl:art}} queue={[]} onSelectFromQueue={()=>{}}
        showLyrics={presentation.active} lyricsMissingNotice={presentation.missingNotice} sidePanelOpen={false}
        lyrics={song.hasLyrics ? lyrics : []} isLoadingLyrics={!!song.loading} isLyricsSynced currentLyricIndex={0}
        playback={{duration:180,currentTime:0,isPlaying:false}} />}
    </div>
    <div data-check-lyrics-button>
      <CompactPlayerBar song={{title:song.key,artist:'Noir test',artworkUrl:art}} playback={{duration:180,currentTime:0,isPlaying:false}}
        expanded={visible} onExpand={()=>{}} lyricsOpen={visible && presentation.active} lyricsPreferred={preferred}
        lyricsAvailable={song.hasLyrics} onToggleLyrics={()=>setPreferred(!preferred)} />
    </div>
  </div>;
}
function Check() {
  const [song,setSong] = useState<Song>(first); const [preferred,setPreferred] = useState(true);
  const [visible,setVisible] = useState(true); const [generation,setGeneration] = useState(0);
  const [report,setReport] = useState('Ready'); const [running,setRunning] = useState(false);
  const [controls,setControls] = useState(true);
  const show = async (next:Song,pref=true,vis=true,reset=false) => {
    setSong(next); setPreferred(pref); setVisible(vis); if(reset)setGeneration(g=>g+1); await frame(); await frame();
  };
  const run = async () => {
    setRunning(true); const checks: {name:string;pass:boolean}[]=[];
    await show(first,true,true,true);
    await framesFor(800); // Let the ordinary player entrance finish before measuring the handoff.
    await show({key:'Without lyrics',hasLyrics:false});
    const returned = await framesFor(2100);
    const reading = returned.filter(f=>f.t < 950);
    checks.push({name:'visible cover holds still while the explanation is read',pass:returned.every(f=>(f.width ?? 0)>100)&&Math.max(...reading.map(f=>f.x!))-Math.min(...reading.map(f=>f.x!))<0.5});
    checks.push({name:'cover returns smoothly and grows only after the reading pause',pass:returned.at(-1)!.width!>returned[0].width!+50&&returned.every((f,i)=>!i||f.width!>=returned[i-1].width!-0.5)});
    checks.push({name:'one short cue then return, preference still interactive',pass:returned.some(f=>f.notice)&&!returned.at(-1)!.active&&returned.at(-1)!.waiting&&returned.at(-1)!.selected&&!returned.at(-1)!.disabled});
    checks.push({name:'symbol returns to the actual button',pass:reduced ? returned.every(f=>!f.flight) : returned.some(f=>f.flight)});
    await show({key:'Another without',hasLyrics:false});
    const another=await framesFor(250);
    checks.push({name:'no repeated cue between missing songs',pass:another.every(f=>!f.notice&&!f.active&&f.waiting)});
    await show({key:'Lyrics return',hasLyrics:true});
    checks.push({name:'available lyrics reopen automatically',pass:(await framesFor(550)).at(-1)!.active});
    await show({key:'Fast missing',hasLyrics:false}); await framesFor(150);
    await show({key:'Fast available',hasLyrics:true});
    checks.push({name:'fast skip cancels old return timer',pass:(await framesFor(1750)).every(f=>f.active&&!f.notice)});
    await show({key:'Loading next',hasLyrics:false,loading:true});
    checks.push({name:'loading holds the stage without a missing cue',pass:(await framesFor(250)).every(f=>f.active&&!f.notice)});
    await show({key:'Loading next',hasLyrics:false});
    checks.push({name:'settled missing result gives the cue after loading',pass:(await framesFor(150)).some(f=>f.notice)});
    setPreferred(false);
    checks.push({name:'manual off cancels the pending return',pass:!(await framesFor(1100)).at(-1)!.selected});
    await show({key:'Available while off',hasLyrics:true},false);
    checks.push({name:'manual off stays off on next available song',pass:!(await framesFor(150)).at(-1)!.active});
    await show({key:'Initial missing',hasLyrics:false},true,true,true);
    checks.push({name:'no cue on a missing first song',pass:(await framesFor(250)).every(f=>!f.notice&&!f.active)});
    await show(first); await show({key:'Hidden missing',hasLyrics:false},true,false);
    await framesFor(200); setVisible(true);
    checks.push({name:'no replay when opening the player on a missing song',pass:(await framesFor(350)).every(f=>!f.notice&&!f.active)});
    setReport(JSON.stringify({pass:checks.every(c=>c.pass),reduced,checks,returnTiming:{firstCue:returned.find(f=>f.notice)?.t,lastCue:returned.filter(f=>f.notice).at(-1)?.t,stageClosedAt:returned.find(f=>!f.active)?.t},returnFrames:returned},null,1));
    setRunning(false);
  };
  return <>
    <aside hidden={!controls} style={{position:'fixed',top:0,left:0,right:0,zIndex:99999,background:'#111',color:'white',padding:8,fontSize:12}}>
      <button disabled={running} onClick={run}>Run handoff checks</button>{' · '}
      <button onClick={()=>show(first)}>With lyrics</button>{' · '}
      <button onClick={()=>show({key:'Without lyrics',hasLyrics:false})}>Without lyrics</button>{' · '}
      <button onClick={()=>setControls(false)}>Hide test controls</button>
      <output id="handoff-check-result" style={{display:'none'}}>{report}</output>
    </aside>
    <Presenter key={generation} song={song} preferred={preferred} setPreferred={setPreferred} visible={visible}/>
  </>;
}
createRoot(document.getElementById('root')!).render(<Check/>);
