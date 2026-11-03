import { useLayoutEffect, useRef, useState } from 'react';
import type { ColorWorld } from '../../../utils/ditherCover';
import { NoirDitherCover } from './NoirDitherCover';

export type NoirArtworkProps = {
  source?: string;
  /** Only used for the fallback when there is no image or it fails. */
  world: ColorWorld;
  seed: string;
  /** CSS px (square). */
  size: number;
  radius?: number;
  className?: string;
  /** Portraits render round. */
  round?: boolean;
  /** No source *yet* (still resolving): hold the skeleton instead of showing the fallback (D3). */
  pending?: boolean;
};

/** Decoded image URLs this session — revisits skip the fade once their own image has decoded. */
const decoded = new Set<string>();

/**
 * Decode an image ahead of showing it (page reveal gates). Resolves either way; once it has
 * resolved, NoirArtwork can skip that source's own fade.
 */
export function preloadArtwork(source: string): Promise<void> {
  if (decoded.has(source)) return Promise.resolve();
  const img = new Image();
  img.decoding = 'async';
  img.src = source;
  return img
    .decode()
    .then(() => {
      decoded.add(source);
    })
    .catch(() => undefined);
}

/**
 * Real artwork for real objects (albums, tracks, artists) — design rule D1.
 * Shows an exact-shape skeleton until the image has decoded, then fades in once (D3).
 * Falls back to the NOIR dither mark only when there is no image or it fails.
 */
export function NoirArtwork(props: NoirArtworkProps) {
  // Decode state belongs to one URL. A replacement must not borrow the previous image's
  // ready/failed state for a frame before its effect runs (D3: no undecoded image or fallback flash).
  const key = props.source ? `source:${props.source}` : props.pending ? 'pending' : 'missing';
  return <DecodedArtwork key={key} {...props} />;
}

function DecodedArtwork({
  source,
  world,
  seed,
  size,
  radius,
  className = '',
  round = false,
  pending = false,
}: NoirArtworkProps) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(() =>
    !source ? (pending ? 'loading' : 'failed') : 'loading'
  );
  const [instant] = useState(() => !!source && decoded.has(source));
  const imageRef = useRef<HTMLImageElement>(null);

  useLayoutEffect(() => {
    const img = imageRef.current;
    if (!source || !img) return;
    let cancelled = false;
    // Decode the actual displayed element. A URL decoded by a previous image is only a
    // fade hint: it cannot guarantee this new element has finished loading/decoding.
    img
      .decode()
      .then(() => {
        decoded.add(source);
        if (!cancelled) setStatus('ready');
      })
      .catch(() => !cancelled && setStatus('failed'));
    return () => {
      cancelled = true;
    };
  }, [source]);

  const borderRadius = round ? '50%' : radius ?? (size >= 120 ? 'var(--noir-radius-md)' : 'var(--noir-radius-sm)');

  if (status === 'failed') {
    return <NoirDitherCover world={world} seed={seed} size={size} radius={round ? 9999 : radius} className={className} />;
  }

  return (
    <span className={`noir-artwork ${className}`} style={{ width: size, height: size, borderRadius }} aria-hidden>
      {source && (
        <img
          ref={imageRef}
          src={source}
          decoding="async"
          alt=""
          draggable={false}
          style={{ visibility: status === 'ready' ? undefined : 'hidden' }}
          className={`noir-artwork-img${status === 'ready' && !instant ? ' is-fading-in' : ''}`}
        />
      )}
    </span>
  );
}
