import { MOTION, prefersReducedMotion, withReducedMotion } from './motionPresets';

/** One cancellable connection from the explanation to the remembered lyrics control. */
export function returnLyricsToButton(): () => void {
  if (prefersReducedMotion()) return () => {};
  const source = document.querySelector<SVGElement>('[data-lyrics-return-origin]');
  const button = document.querySelector<HTMLElement>('[data-fly-target="lyrics"]');
  const target = button?.querySelector('svg');
  if (!source || !button || !target) return () => {};
  const a = source.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  if (!a.width || !b.width) return () => {};
  const ghost = source.cloneNode(true) as SVGElement;
  ghost.removeAttribute('data-lyrics-return-origin');
  ghost.setAttribute('data-lyrics-return-flight', '');
  Object.assign(ghost.style, { position: 'fixed', left: `${a.x}px`, top: `${a.y}px`, width: `${a.width}px`, height: `${a.height}px`,
    color: 'rgba(255,255,255,.72)', pointerEvents: 'none', zIndex: '9998', transformOrigin: 'top left' });
  document.body.append(ghost);
  const previousVisibility = source.style.visibility;
  source.style.visibility = 'hidden';
  const dx = b.x - a.x, dy = b.y - a.y, scale = b.width / a.width;
  const token = withReducedMotion(MOTION.lyricsFlight);
  const flight = ghost.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * .48}px,${dy * .42}px) scale(${1 + (scale - 1) * .48})`, opacity: .9, offset: .48 },
    { transform: `translate(${dx}px,${dy}px) scale(${scale})`, opacity: .65 },
  ], { duration: token.duration * 1000, easing: `cubic-bezier(${token.ease.join(',')})` });
  let cancelled = false;
  let receive: Animation | undefined;
  void flight.finished.then(() => {
    ghost.remove();
    if (cancelled || !button.isConnected) return;
    receive = button.animate([
      { backgroundColor: 'rgba(255,255,255,.08)' },
      { backgroundColor: 'rgba(255,255,255,.16)', offset: .35 },
      { backgroundColor: 'rgba(255,255,255,0)' },
    ], { duration: MOTION.tap.duration * 1000, easing: 'ease-out' });
  }, () => ghost.remove());
  return () => {
    cancelled = true; flight.cancel(); receive?.cancel(); ghost.remove();
    source.style.visibility = previousVisibility;
  };
}
