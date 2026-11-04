/** Dev-only integration fixture: open /scripts/lyrics-check.html on a dedicated Vite port.
 * Uses the real App, player, useLyrics and Now Playing column with silent local audio.
 * All text is synthetic. No provider coverage or streaming is simulated by this check.
 */
import { saveLocalTrack } from '../src/app/utils/localTrackStorage.ts';

const marker = 'noir_lyrics_check_fixture';
if (localStorage.getItem('noir_favorites') && !localStorage.getItem(marker)) {
  throw new Error('Use a dedicated localhost port: this origin already has a library.');
}
localStorage.setItem(marker, '1');

// Ten minutes of silent PCM: actual local playback gives the real hook a duration and seeks.
const size = 8000 * 600;
const wave = new Uint8Array(44 + size).fill(128);
const view = new DataView(wave.buffer);
const str = (offset, value) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
str(0, 'RIFF'); view.setUint32(4, size + 36, true); str(8, 'WAVE'); str(12, 'fmt ');
view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true);
view.setUint16(34, 8, true); str(36, 'data'); view.setUint32(40, size, true);
const audio = new Blob([wave], { type: 'audio/wav' });
const titles = ['Lyrics check synced', 'Lyrics check plain', 'Lyrics check none', 'Lyrics check none again', 'Lyrics check synced again'];
const tracks = [];
for (let i = 0; i < titles.length; i++) {
  const id = `local_lyrics_check_${i}`;
  await saveLocalTrack(id, audio);
  const title = titles[i];
  const artist = 'Noir test';
  const color = ['#1f3fbf', '#2f7a3e', '#e9b21c', '#e85002', '#e07a9a'][i];
  const thumbnail = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="${color}"/><circle cx="150" cy="150" r="80" fill="none" stroke="white" stroke-width="14"/></svg>`)}`;
  tracks.push({ id, title, artist, thumbnail, videoId: '', audioUrl: URL.createObjectURL(audio), favoritedAt: Date.now() - i * 1000 });
  const synced = i === 0 || i === 4;
  const lyrics = Array.from({ length: i === 2 || i === 3 ? 0 : synced ? 60 : 8 }, (_, line) => ({
    time: synced ? line * 5 : 0,
    text: `${synced ? 'Timed' : 'Plain'} test line ${line + 1}${i === 4 ? ' again' : ''}`,
  }));
  const slug = `${title}_${artist}`.toLowerCase().replace(/[^a-z0-9]/g, '_');
  localStorage.setItem(`noir_custom_lyrics_${slug}`, JSON.stringify({ lyrics, isSynced: synced, rawText: '' }));
}
localStorage.setItem('noir_favorites', JSON.stringify(tracks));
localStorage.setItem('noir_np_side_panel', '0');
localStorage.setItem('noir_player_volume', '0');
localStorage.setItem('noir_crossfade_duration', '0');
if (new URLSearchParams(location.search).has('hook')) await import('./lyrics-hook-check.tsx');
else await import('../src/main.tsx');

// Read-only frame sampling, activated before using the app's real Next/Previous/search controls.
const panel = document.createElement('aside');
panel.style.cssText = 'position:fixed;z-index:99999;right:12px;top:8px;width:260px;background:#111;padding:8px;color:white;font:11px monospace;';
const capture = document.createElement('button');
capture.textContent = 'Capture lyrics transition';
const output = document.createElement('output');
output.id = 'lyrics-check-result';
output.style.cssText = 'display:block;white-space:pre-wrap;max-height:200px;overflow:auto;';
panel.append(capture, output);
document.body.append(panel);
capture.onclick = () => {
  const frames = [];
  const started = performance.now();
  capture.disabled = true;
  output.textContent = 'Recording for 4 seconds';
  const sample = () => {
    const scroller = document.querySelector('.noir-lyrics-scroll');
    const art = document.querySelector('.noir-now-playing-art-slot')?.getBoundingClientRect();
    const plain = scroller?.querySelector('.noir-lyrics-plain');
    frames.push({
      t: Math.round(performance.now() - started),
      title: document.querySelector('.noir-now-playing-title')?.textContent,
      stage: !!scroller,
      scroll: scroller?.scrollTop ?? null,
      synced: scroller?.querySelectorAll('.noir-lyrics-line').length ?? 0,
      plain: scroller?.querySelectorAll('.noir-lyrics-plain').length ?? 0,
      none: !!scroller?.querySelector('.noir-lyrics-none'),
      loading: !!scroller?.querySelector('.noir-lyrics-skeleton'),
      notice: !!scroller?.querySelector('.noir-lyrics-handoff'),
      stageActive: !!document.querySelector('.noir-now-playing-stage-row.has-lyrics'),
      waiting: !!document.querySelector('.noir-compact-lyrics--waiting'),
      art: art ? { x: art.x, y: art.y, width: art.width, height: art.height } : null,
      plainTop: plain && scroller ? plain.getBoundingClientRect().top - scroller.getBoundingClientRect().top : null,
    });
    if (performance.now() - started < 4000) return requestAnimationFrame(sample);
    const range = (key) => {
      const values = frames.map(f => f.art?.[key]).filter(v => v != null);
      return values.length ? Math.max(...values) - Math.min(...values) : null;
    };
    output.textContent = JSON.stringify({
      samples: frames.length, first: frames[0], last: frames.at(-1),
      stageMissingFrames: frames.filter(f => !f.stage).length,
      coverRange: { x: range('x'), y: range('y'), width: range('width'), height: range('height') },
      states: [...new Set(frames.map(f => f.loading ? 'loading' : f.none ? 'none' : f.plain ? 'plain' : f.synced ? 'synced' : 'blank'))],
      noticeFrom: frames.find(f => f.notice)?.t,
      noticeUntil: frames.filter(f => f.notice).at(-1)?.t,
      returnStartedAt: frames.find(f => !f.stageActive)?.t,
    }, null, 1);
    output.dataset.frames = JSON.stringify(frames);
    capture.disabled = false;
  };
  requestAnimationFrame(sample);
};
