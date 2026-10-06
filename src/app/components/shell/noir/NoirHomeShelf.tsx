import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { prefersReducedMotion } from '../../../utils/motionPresets';
import { strings } from '../../../constants/strings';

function nearestVerticalScroller(from: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = from.parentElement;
  while (node && node !== document.body) {
    const { overflowY } = getComputedStyle(node);
    if (
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      node.scrollHeight > node.clientHeight + 1
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

type Reveal = 'static' | 'pending' | 'in';

/** Horizontal shelf that never traps vertical page scroll.
 *  A shelf that starts below the fold holds its items back and staggers them in the first time
 *  it scrolls into view; one already on screen at mount rides the page settle instead. */
export function NoirHomeShelf({
  children,
  className = '',
  ...rest
}: { children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const [reveal, setReveal] = useState<Reveal>('static');
  /** Which way the shelf can still scroll — the edge buttons only exist where there is more. */
  const [more, setMore] = useState({ prev: false, next: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const prev = el.scrollLeft > 4;
      const next = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setMore((m) => (m.prev === prev && m.next === next ? m : { prev, next }));
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
    };
  }, [children]);

  /** One page of cards, smoothly (mouse users have no horizontal wheel). */
  const step = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return;
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) return;
    setReveal('pending');
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setReveal('in');
        io.disconnect();
      },
      // First visible pixel: the cards start arriving as the shelf edge comes into view.
      { threshold: 0 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      // Shift-wheel / trackpad horizontal → keep native shelf scroll.
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

      const scroller = nearestVerticalScroller(el);
      if (!scroller) return;

      scroller.scrollTop += e.deltaY;
      e.preventDefault();
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div className="noir-home-shelf-wrap">
      <div
        ref={ref}
        className={`noir-home-shelf ${className}`.trim()}
        data-reveal={reveal === 'static' ? undefined : reveal}
        {...rest}
      >
        {children}
      </div>
      {/* Quiet edge buttons, shown on shelf hover where there is more to see. Not in the tab order:
          keyboard users scroll the shelf by tabbing through its cards. */}
      <button
        type="button"
        className="noir-shelf-step"
        data-dir="prev"
        data-show={more.prev || undefined}
        tabIndex={-1}
        aria-label={strings.home.shelfPrev}
        onClick={() => step(-1)}
      >
        <ChevronLeft className="h-4 w-4" strokeWidth={2} />
      </button>
      <button
        type="button"
        className="noir-shelf-step"
        data-dir="next"
        data-show={more.next || undefined}
        tabIndex={-1}
        aria-label={strings.home.shelfNext}
        onClick={() => step(1)}
      >
        <ChevronRight className="h-4 w-4" strokeWidth={2} />
      </button>
    </div>
  );
}
