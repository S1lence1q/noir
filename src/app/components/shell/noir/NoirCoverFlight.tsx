import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { EASE_PREMIUM, MOTION, prefersReducedMotion } from '../../../utils/motionPresets';

/**
 * Collection cover flight: a cover flies from where you clicked it (Library card, sidebar thumb)
 * into the page header, and back into its card when you go back — Now Playing's cover flight,
 * used where it explains the most.
 *
 * A fixed ghost does the flying (no ancestor can clip it); the real cover is hidden until it lands.
 * Paced by rAF with the house ease (EASE_PREMIUM over MOTION.scene).
 * The ghost is a copy of the larger of the two covers, so it never flies blurry.
 */
type Pending = { rect: DOMRect; node: HTMLElement; at: number };
const pending = new Map<string, Pending>();
const MAX_WAIT_MS = 1500;
const DURATION_MS = MOTION.scene.duration * 1000;

/** cubic-bezier(x1, y1, x2, y2) as a function of time, for the rAF flight. */
function bezier([x1, y1, x2, y2]: number[]) {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}
const ease = bezier(EASE_PREMIUM as unknown as number[]);

function clippingAncestor(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflow } = getComputedStyle(node);
    if (overflow === 'hidden' || overflow === 'clip') return node;
  }
  return null;
}

/** Remember where a cover took off; the next slot with this key that mounts lands it. */
export function startCoverFlight(key: string, from: Element | null | undefined, rect?: DOMRect) {
  if (!from || prefersReducedMotion()) return;
  const r = rect ?? from.getBoundingClientRect();
  if (r.width === 0) return;
  pending.set(key, { rect: r, node: from.cloneNode(true) as HTMLElement, at: performance.now() });
}

function land(key: string, el: HTMLElement) {
  const from = pending.get(key);
  pending.delete(key);
  if (!from || performance.now() - from.at > MAX_WAIT_MS) return;
  const first = el.getBoundingClientRect();
  if (first.width === 0) return;

  const fromDest = first.width >= from.rect.width;
  const ghost = fromDest ? (el.cloneNode(true) as HTMLElement) : from.node;
  const box = fromDest ? first : from.rect;
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    margin: '0',
    zIndex: '9998',
    pointerEvents: 'none',
    transformOrigin: '0 0',
    visibility: 'visible',
  });
  document.body.appendChild(ghost);
  el.style.visibility = 'hidden';

  // The target can still be settling (a page rising into place), so it is re-measured every
  // frame and the ghost lands where the cover actually is — no jump at the hand-off.
  // A target cropped by its container (a hero that lets its art run off the edge) is cropped the
  // same way by the end of the flight, so nothing is cut away at the hand-off.
  const clipper = clippingAncestor(el);
  const a = from.rect;
  const t0 = performance.now();
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / DURATION_MS);
    const k = ease(p);
    const b = el.isConnected ? el.getBoundingClientRect() : first;
    const left = a.left + (b.left - a.left) * k;
    const top = a.top + (b.top - a.top) * k;
    const width = a.width + (b.width - a.width) * k;
    const height = a.height + (b.height - a.height) * k;
    const sx = width / box.width;
    const sy = height / box.height;
    ghost.style.transform = `translate(${left - box.left}px, ${top - box.top}px) scale(${sx}, ${sy})`;
    if (clipper) {
      const c = clipper.getBoundingClientRect();
      const inset = (edge: number) => Math.max(0, edge) * k;
      ghost.style.clipPath = `inset(${inset(c.top - top) / sy}px ${inset(left + width - c.right) / sx}px ${
        inset(top + height - c.bottom) / sy
      }px ${inset(c.left - left) / sx}px)`;
    }
    if (p < 1 && el.isConnected) requestAnimationFrame(step);
    else {
      el.style.visibility = '';
      ghost.remove();
    }
  };
  step(t0);
}

/**
 * Wraps a cover that can be flown to or from. `takeOffOnLeave` (the page header) starts the
 * return flight by itself when the page goes away, whatever closed it (back link, Back button).
 */
export function NoirCoverSlot({
  flightKey,
  takeOffOnLeave = false,
  className = '',
  children,
}: {
  flightKey: string;
  takeOffOnLeave?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) land(flightKey, el);
    if (!takeOffOnLeave || !el) return;
    // By the time the page unmounts, what replaces it is already in the DOM and has moved this
    // cover; so the take-off point is kept current (scroll, resize) and read from here.
    let rect = el.getBoundingClientRect();
    const remember = () => {
      rect = el.getBoundingClientRect();
    };
    const settle = window.setTimeout(remember, DURATION_MS + 50);
    window.addEventListener('scroll', remember, { capture: true, passive: true });
    window.addEventListener('resize', remember);
    return () => {
      window.clearTimeout(settle);
      window.removeEventListener('scroll', remember, { capture: true });
      window.removeEventListener('resize', remember);
      if (el.isConnected) startCoverFlight(flightKey, el, rect);
    };
  }, [flightKey, takeOffOnLeave]);
  return (
    <span ref={ref} data-cover-flight={flightKey} className={className}>
      {children}
    </span>
  );
}
