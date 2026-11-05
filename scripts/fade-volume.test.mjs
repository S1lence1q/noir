import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { transformWithEsbuild } from 'vite';

// Execute the production hook with controlled browser clocks. Hidden RAF callbacks
// deliberately never run; timers can also be delayed, as they are in real tabs.
const { code: source } = await transformWithEsbuild(readFileSync(new URL('../src/app/hooks/useFadeVolume.ts', import.meta.url), 'utf8'), 'useFadeVolume.ts', { format: 'cjs', target: 'es2022' });
function harness(initialVisibility = 'visible', youtube = false) {
  let now = 0, id = 0;
  const frames = new Map(), timers = new Map(), listeners = new Set(), cleanups = [];
  const document = {
    visibilityState: initialVisibility,
    addEventListener: (event, fn) => { if (event === 'visibilitychange') listeners.add(fn); },
    removeEventListener: (event, fn) => { if (event === 'visibilitychange') listeners.delete(fn); },
  };
  const context = {
    exports: {}, module: { exports: {} }, document, performance: { now: () => now },
    requestAnimationFrame: fn => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: key => frames.delete(key),
    setTimeout: (fn, delay) => { timers.set(++id, { fn, at: now + delay }); return id; },
    clearTimeout: key => timers.delete(key),
    require: name => {
      assert.equal(name, 'react');
      return {
        useRef: current => ({ current }), useCallback: fn => fn,
        useEffect: fn => { const cleanup = fn(); if (cleanup) cleanups.push(cleanup); },
      };
    },
  };
  context.window = context;
  vm.runInNewContext(source, context);
  const audio = { volume: 0 }, yt = {
    volume: 0, muted: true,
    setVolume(value) { this.volume = value; }, mute() { this.muted = true; }, unMute() { this.muted = false; },
  };
  const volumeRef = { current: 70 };
  const hook = context.module.exports.useFadeVolume({ volumeRef, audioRef: { current: audio }, ytPlayerRef: { current: yt }, isYouTubeRef: { current: youtube } });
  return {
    hook, audio, yt, volumeRef,
    frame(at) { now = at; const batch = [...frames.values()]; frames.clear(); for (const fn of batch) fn(now); },
    timer(at) { now = at; const batch = [...timers.entries()].filter(([, t]) => t.at <= now); for (const [key, t] of batch) { timers.delete(key); t.fn(); } },
    visibility(value) { document.visibilityState = value; for (const fn of listeners) fn(); },
    cleanup() { for (const fn of cleanups) fn(); },
    pending() { return frames.size + timers.size; },
  };
}

test('fade started hidden completes without a single animation frame', { timeout: 1000 }, async () => {
  const h = harness('hidden'); h.hook.faderRef.current = 0;
  let done = false; const fade = h.hook.fadeVolume(1, 800).then(() => { done = true; });
  h.timer(400); assert.ok(h.audio.volume > 0 && h.audio.volume < .7);
  h.timer(1200); await Promise.resolve(); assert.equal(done, true); await fade;
  assert.equal(h.audio.volume, .7); assert.equal(h.hook.faderRef.current, 1); assert.equal(h.pending(), 0);
});
test('foreground fade survives becoming hidden halfway through', { timeout: 1000 }, async () => {
  const h = harness(); h.hook.faderRef.current = 0;
  let done = false; const fade = h.hook.fadeVolume(1, 800).then(() => { done = true; });
  h.frame(300); const before = h.audio.volume; h.visibility('hidden');
  h.timer(1000); await Promise.resolve(); assert.equal(done, true); await fade;
  assert.ok(before > 0 && before < .7); assert.equal(h.audio.volume, .7); assert.equal(h.pending(), 0);
});
test('YouTube fade unmutes and sets final gain with stalled RAF', { timeout: 1000 }, async () => {
  const h = harness('hidden', true); h.hook.faderRef.current = 0;
  let done = false; const fade = h.hook.fadeVolume(1, 800).then(() => { done = true; });
  h.timer(1000); await Promise.resolve(); assert.equal(done, true); await fade;
  assert.equal(h.yt.muted, false); assert.equal(h.yt.volume, 70);
});
test('replacement cancels both clocks and resolves the previous fade once', { timeout: 1000 }, async () => {
  const h = harness(); h.hook.faderRef.current = 0;
  let oldResolves = 0; const first = h.hook.fadeVolume(1, 800).then(() => oldResolves++);
  h.frame(200); const second = h.hook.fadeVolume(0, 300); h.visibility('hidden'); h.timer(1000);
  await first; await second; assert.equal(oldResolves, 1); assert.equal(h.audio.volume, 0); assert.equal(h.pending(), 0);
});
test('foreground keeps equal-power interpolation and reads latest volume', { timeout: 1000 }, async () => {
  const h = harness(); h.hook.faderRef.current = 0;
  const fade = h.hook.fadeVolume(1, 800); h.frame(400);
  assert.equal(h.audio.volume, Math.round(70 * Math.sin(Math.PI / 4)) / 100);
  h.volumeRef.current = 30; h.frame(800); await fade;
  assert.equal(h.audio.volume, .3); assert.equal(h.pending(), 0);
});
test('unmount cancels work and releases an awaited fade', { timeout: 1000 }, async () => {
  const h = harness('hidden');
  let done = false; const fade = h.hook.fadeVolume(0, 800).then(() => { done = true; });
  h.cleanup(); await Promise.resolve(); assert.equal(done, true); await fade; assert.equal(h.pending(), 0);
});
test('returning visible mid-fade cancels the hidden timer', { timeout: 1000 }, async () => {
  const h = harness('hidden'); h.hook.faderRef.current = 0;
  const fade = h.hook.fadeVolume(1, 800); h.timer(200); h.visibility('visible');
  h.frame(800); await fade; h.timer(5000);
  assert.equal(h.audio.volume, .7); assert.equal(h.pending(), 0);
});
test('zero-duration fade applies the target immediately', { timeout: 1000 }, async () => {
  const h = harness('hidden'); await h.hook.fadeVolume(0, 0);
  assert.equal(h.audio.volume, 0); assert.equal(h.pending(), 0);
});
