/** Real playback hook + actual audio/YouTube. Explicit RAF simulation is optional. */
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { usePlaybackCore } from '../src/app/hooks/usePlaybackCore';
import type { PlaybackSongData } from '../src/app/types/playback';

localStorage.setItem('noir_player_volume','25');
localStorage.setItem('noir_crossfade_duration',new URLSearchParams(location.search).has('hold-incoming')?'6':'1.5');
function wave(frequency:number) {
  const rate=8000, length=rate*10;
  const bytes=new ArrayBuffer(44+length*2); const v=new DataView(bytes);
  const text=(o:number,s:string)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
  text(0,'RIFF');v.setUint32(4,36+length*2,true);text(8,'WAVE');text(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,length*2,true);
  for(let i=0;i<length;i++)v.setInt16(44+i*2,Math.sin(i/rate*2*Math.PI*frequency)*2500,true);
  return URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
}
const local=[220,262,330,392].map((hz,i)=>({id:`local-${i}`,title:`Local track ${i+1}`,artist:'Test tone',videoId:'',audioUrl:wave(hz),thumbnail:''}));
const youtube=['M7lc1UVf-VE','jNQXAC9IVRw'].map((videoId,i)=>({id:videoId,title:`YouTube track ${i+1}`,artist:'Playback check',videoId,audioUrl:`https://www.youtube.com/watch?v=${videoId}`,thumbnail:''}));
function Player({mode,run}:{mode:'local'|'youtube';run:string}) {
  const queue=mode==='local'?local:youtube;
  const [index,setIndex]=useState(0);
  const song:PlaybackSongData={...queue[index],artworkUrl:''};
  const selected=useRef(0); const history=useRef<number[]>([0]);
  const core=usePlaybackCore({songData:song,queue,onSelectFromQueue:(id)=>{
    const next=queue.findIndex(t=>t.id===id); if(next<0)return;
    history.current.push(next);selected.current=next;setIndex(next);
  }});
  const latest=useRef(core); latest.current=core;
  useEffect(()=>{
    let raf=0,lastRaf=0,frame=0;
    const tick=()=>{raf++;frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);
    const log=(event:string)=>{
      const c=latest.current;
      const audio=(element:HTMLAudioElement|null)=>element?{time:element.currentTime,ended:element.ended,paused:element.paused,volume:element.volume}:null;
      const yt=(engine:string)=>{const player=window.YT?.get?.(`yt-player-container-${engine}`);return player?{state:player.getPlayerState(),time:player.getCurrentTime(),volume:player.getVolume(),muted:player.isMuted()}:null;};
      const data={run,event,holdIncoming:new URLSearchParams(location.search).has('hold-incoming'),crossfadeSeconds:Number(localStorage.getItem('noir_crossfade_duration')),t:Date.now(),visibility:document.visibilityState,nativeVisibility:realVisibility.call(document),simulated,focused:document.hasFocus(),selected:selected.current,history:history.current.slice(),engine:c.activeEngine,crossfading:c.isCrossfadingRef.current,playing:c.isPlaying,time:c.currentTime,duration:c.duration,rafSinceLast:raf-lastRaf,YTA:yt('A'),YTB:yt('B'),A:audio(c.audioRefA.current),B:audio(c.audioRefB.current)};
      lastRaf=raf;
      document.getElementById('trace')!.textContent=JSON.stringify(data,null,2);
      void fetch('/__playback-check/log',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),keepalive:true});
    };
    const visibility=()=>log('visibility');document.addEventListener('visibilitychange',visibility);
    const timer=setInterval(()=>log('tick'),1000);log('start');
    return()=>{cancelAnimationFrame(frame);clearInterval(timer);document.removeEventListener('visibilitychange',visibility);};
  },[run]);
  useEffect(()=>{
    if(mode!=='youtube'||!new URLSearchParams(location.search).has('hold-incoming'))return;
    const timer=setInterval(()=>{
      const player=window.YT?.get?.('yt-player-container-B');
      if(!player)return;
      player.loadVideoById=()=>{};player.playVideo=()=>{};
      clearInterval(timer);
    },50);
    return()=>clearInterval(timer);
  },[mode]);
  const sought=useRef(new Set<string>());
  useEffect(()=>{
    if(mode!=='youtube'||new URLSearchParams(location.search).has('hold-incoming'))return;
    const timer=setInterval(()=>{
      const c=latest.current;const key=`${history.current.length}:${selected.current}:${c.activeEngine}`;
      const player=window.YT?.get?.(`yt-player-container-${c.activeEngine}`);
      if(player?.getVideoData?.().video_id!==queue[selected.current].videoId || Math.abs(c.duration-(player?.getDuration?.() || 0))>0.1)return;
      if(c.isPlaying&&!c.isCrossfadingRef.current&&c.duration>12&&!sought.current.has(key)){
        sought.current.add(key);c.seekToAbsoluteTime(c.duration-8);
      }
    },500);
    return()=>clearInterval(timer);
  },[mode]);
  return <>
    <h2>{queue[index].title}</h2><p>Run: {run}</p>
    <button onClick={()=>core.togglePlayPause()}>{core.isPlaying?'Pause':'Play'}</button>{' '}
    <button onClick={()=>core.handleNextSong()}>Next</button>{' '}
    <button onClick={()=>core.seekToAbsoluteTime(Math.max(0,core.duration-3))}>Start transition now</button>{' '}
    <a href="/scripts/playback-background-other.html" target="_blank">Open another tab</a>
    <audio ref={core.audioRefA} onLoadedMetadata={e=>{if(core.activeEngine==='A')core.setDuration(e.currentTarget.duration);}}/>
    <audio ref={core.audioRefB} onLoadedMetadata={e=>{if(core.activeEngine==='B')core.setDuration(e.currentTarget.duration);}}/>
    <div style={{position:'absolute',width:0,height:0,overflow:'hidden'}}><div id="yt-player-container-A"/><div id="yt-player-container-B"/></div>
    <pre id="trace"/>
  </>;
}
// Explicit simulation for automation environments that keep every tab visible.
// Real browser visibility is recorded separately; never present this as a hidden-tab test.
const realVisibility=Object.getOwnPropertyDescriptor(Document.prototype,'visibilityState')!.get!;
const realRequest=requestAnimationFrame.bind(window), realCancel=cancelAnimationFrame.bind(window);
let simulated=false, blockedId=-1;
const blockedFrames=new Map<number,FrameRequestCallback>();
window.requestAnimationFrame=(callback)=>{
  if(!simulated)return realRequest(callback);
  const id=blockedId--;blockedFrames.set(id,callback);return id;
};
window.cancelAnimationFrame=(id)=>{if(id<0)blockedFrames.delete(id);else realCancel(id);};
function simulateBackground(value:boolean){
  simulated=value;
  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>simulated?'hidden':realVisibility.call(document)});
  document.dispatchEvent(new Event('visibilitychange'));
  if(!value){const pending=[...blockedFrames.values()];blockedFrames.clear();pending.forEach(fn=>realRequest(fn));}
}
function Check(){
  const [test,setTest]=useState<{mode:'local'|'youtube';run:string}|null>(null);
  const [hidden,setHidden]=useState(false);
  return <main style={{font:'16px system-ui',padding:32}}><h1>Background queue playback</h1>
    <button onClick={()=>setTest({mode:'local',run:`local-${Date.now()}`})}>Start local queue</button>{' '}
    <button autoFocus onClick={()=>setTest({mode:'youtube',run:`youtube-${Date.now()}`})}>Start YouTube queue</button>{' '}
    <button onClick={()=>{simulateBackground(!hidden);setHidden(!hidden);}}>{hidden?'Resume animation frames':'Simulate hidden tab (block RAF)'}</button>
    {new URLSearchParams(location.search).has('hold-incoming')&&<p>TEST: incoming engine B is deliberately held before playback.</p>}
    <p>{hidden?'SIMULATION: visibility overridden; animation frames blocked.':'Real visibility and animation frames.'}</p>
    {test&&<Player key={test.run} {...test}/>}</main>;
}
createRoot(document.getElementById('root')!).render(<Check/>);
