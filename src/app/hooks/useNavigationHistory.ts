import { useEffect, useRef } from 'react';

type Entry<T> = { key: string; snap: T; at: number };

/** Updates inside this window collapse into one step (a restore, or an overlay that opens in two renders). */
const SETTLE_MS = 80;
/** An artist overlay renamed this soon after it opened is the identity resolving, not a new page. */
const RENAME_MS = 1500;
/** A restore can take a few renders (a page mounts after the old one exits); states on the way are not steps. */
const RESTORE_MS = 800;

/**
 * Browser Back / Forward (mouse buttons, swipe, ⌘[ ⌘]) walk through NOIR's own navigation instead of
 * leaving the app. Each settled navigation state is one history entry; the snapshots live in memory
 * (history.state only carries the index), so nothing touches the URL.
 *
 * `key` identifies a navigation state; `apply` restores a snapshot. `isRename` says whether two keys
 * are the same page under a corrected name (replaced, not pushed).
 */
export function useNavigationHistory<T>(
  snapshot: T,
  key: string,
  apply: (snap: T) => void,
  isRename?: (fromKey: string, toKey: string) => boolean
) {
  const stackRef = useRef<Entry<T>[]>([]);
  const indexRef = useRef(0);
  const latestRef = useRef({ key, snapshot });
  latestRef.current = { key, snapshot };
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const isRenameRef = useRef(isRename);
  isRenameRef.current = isRename;
  const restoringRef = useRef<{ key: string; until: number } | null>(null);

  useEffect(() => {
    stackRef.current = [{ key: latestRef.current.key, snap: latestRef.current.snapshot, at: Date.now() }];
    indexRef.current = 0;
    window.history.replaceState({ ...(window.history.state ?? {}), noirNav: 0 }, '');

    const onPop = (e: PopStateEvent) => {
      const idx = (e.state as { noirNav?: unknown } | null)?.noirNav;
      if (typeof idx !== 'number') return;
      const entry = stackRef.current[idx];
      if (!entry) return;
      indexRef.current = idx;
      restoringRef.current = { key: entry.key, until: Date.now() + RESTORE_MS };
      applyRef.current(entry.snap);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      const { key: nextKey, snapshot: nextSnap } = latestRef.current;
      const restoring = restoringRef.current;
      if (restoring) {
        if (nextKey === restoring.key) restoringRef.current = null;
        else if (Date.now() < restoring.until) return;
        else restoringRef.current = null;
      }
      const current = stackRef.current[indexRef.current];
      if (current && current.key === nextKey) {
        current.snap = nextSnap;
        return;
      }
      if (current && Date.now() - current.at < RENAME_MS && isRenameRef.current?.(current.key, nextKey)) {
        current.key = nextKey;
        current.snap = nextSnap;
        return;
      }
      const idx = indexRef.current + 1;
      stackRef.current = [...stackRef.current.slice(0, idx), { key: nextKey, snap: nextSnap, at: Date.now() }];
      indexRef.current = idx;
      window.history.pushState({ noirNav: idx }, '');
    }, SETTLE_MS);
    return () => window.clearTimeout(t);
  }, [key]);
}
