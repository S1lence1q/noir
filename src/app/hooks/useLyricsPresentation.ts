import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { returnLyricsToButton } from '../utils/lyricsReturnMotion';
import { MOTION } from '../utils/motionPresets';

/** Only the transition from a song with lyrics earns a short explanation before returning the cover. */
export const LYRICS_MISSING_HOLD_MS = 1100;
type Phase = 'lyrics' | 'loading' | 'notice' | 'closing' | 'waiting';

export function useLyricsPresentation({
  songKey, preferred, hasLyrics, loading, visible,
}: {
  songKey: string; preferred: boolean; hasLyrics: boolean; loading: boolean; visible: boolean;
}) {
  const previous = useRef<{ key: string; hadLyrics: boolean } | null>(null);
  const [view, setView] = useState<{ key: string; phase: Phase }>({ key: songKey, phase: 'waiting' });

  useLayoutEffect(() => {
    if (!preferred) {
      previous.current = null;
      setView({ key: songKey, phase: 'waiting' });
      return;
    }
    if (loading) {
      setView(current => ({ key: songKey, phase: ['lyrics', 'loading', 'notice'].includes(current.phase) ? 'loading' : 'waiting' }));
      return;
    }
    const last = previous.current;
    previous.current = { key: songKey, hadLyrics: hasLyrics };
    if (hasLyrics) {
      setView({ key: songKey, phase: 'lyrics' });
    } else if (last?.hadLyrics && last.key !== songKey && visible) {
      setView({ key: songKey, phase: 'notice' });
    } else {
      setView(current => current.key === songKey && visible && ['notice', 'closing'].includes(current.phase)
        ? current : { key: songKey, phase: 'waiting' });
    }
  }, [songKey, preferred, hasLyrics, loading, visible]);

  useEffect(() => {
    if (!preferred || loading || hasLyrics || !visible || view.key !== songKey) return;
    if (view.phase !== 'notice' && view.phase !== 'closing') return;
    const next = view.phase === 'notice' ? 'closing' : 'waiting';
    const timer = window.setTimeout(() => setView(current => current.key === songKey
      ? { key: songKey, phase: next } : current),
    view.phase === 'notice' ? LYRICS_MISSING_HOLD_MS : MOTION.lyricsReturn.duration * 1000);
    return () => window.clearTimeout(timer);
  }, [view, songKey, preferred, hasLyrics, loading, visible]);

  useEffect(() => {
    if (preferred && visible && !loading && !hasLyrics && view.key === songKey && view.phase === 'closing') {
      return returnLyricsToButton();
    }
  }, [view, preferred, visible, loading, hasLyrics, songKey]);

  return {
    active: preferred && ['lyrics', 'loading', 'notice'].includes(view.phase),
    missingNotice: preferred && ['notice', 'closing'].includes(view.phase),
  };
}
