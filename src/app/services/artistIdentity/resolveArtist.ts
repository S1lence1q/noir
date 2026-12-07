import { getArtistImage } from '../musicGraph';
import {
  getDeezerArtistPortraitById,
  getDeezerArtistTopTracks,
  proveDeezerArtist,
  searchDeezerArtists,
} from '../musicGraph/deezer';
import { artistPortraitUrl } from '../../utils/artwork';
import { resolveTopicChannelId } from '../../utils/api/channelApi';
import { getCachedIdentity, setCachedIdentity } from './identityCache';
import { getHandPickedImage } from '../../utils/api/artistHelpers';
import type { ArtistIdentity, ResolveArtistInput } from './types';
import { appleArtistHasAnyOf, getAppleNamesakes, proveAppleArtist } from '../musicGraph/apple';
import { getArtistPick, userTitlesForArtist } from './userEvidence';

const CHANNEL_RESOLVE_MS = 2800;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

function candidateFromDeezer(
  match: { id: number; name: string; image?: string; fans?: number; exactName: boolean },
  base?: Partial<ArtistIdentity>
): ArtistIdentity {
  return {
    canonicalName: match.name,
    deezerId: match.id,
    image: match.image || base?.image,
    channelId: base?.channelId,
    channelType: base?.channelType,
    mbid: base?.mbid,
    disambiguation: base?.disambiguation,
    country: base?.country,
    tags: base?.tags,
    confidence: match.exactName ? 'medium' : 'low',
  };
}

/**
 * Resolve a stable artist identity (IDs + confidence) without blocking on full discography.
 * Evidence order (decisions 010/011): the song it was opened from → the user's "Not this artist?"
 * pick → the user's own songs by that name → titles in the search results. The first song that
 * proves an Apple id decides Popular and releases; the same titles prove the Deezer id.
 */
export function resolveArtistIdentity(input: ResolveArtistInput): Promise<ArtistIdentity> {
  // The search card prefetches the profile; the click then asks the same question. One answer per
  // question for a minute (the person's pick is part of the question, so "Not this artist?" re-asks).
  const name = input.name.replace(/\s*-\s*Topic\s*$/i, '').trim();
  const key = JSON.stringify([
    name.toLowerCase(),
    input.channelId ?? null,
    input.deezerId ?? null,
    input.appleId ?? null,
    input.mbid ?? null,
    input.evidenceTitles ?? [],
    input.hintTitles ?? [],
    !!input.byNameSearch,
    !!input.isTopic,
    getArtistPick(name),
  ]);
  const hit = identityMemo.get(key);
  if (hit && Date.now() - hit.at < IDENTITY_MEMO_MS) return hit.value;
  const value = resolveArtistIdentityOnce(input);
  identityMemo.set(key, { at: Date.now(), value });
  value.catch(() => identityMemo.delete(key));
  if (identityMemo.size > 60) {
    const oldest = identityMemo.keys().next().value;
    if (oldest !== undefined) identityMemo.delete(oldest);
  }
  return value;
}

const IDENTITY_MEMO_MS = 60 * 1000;
const identityMemo = new Map<string, { at: number; value: Promise<ArtistIdentity> }>();

async function resolveArtistIdentityOnce(input: ResolveArtistInput): Promise<ArtistIdentity> {
  const name = input.name.replace(/\s*-\s*Topic\s*$/i, '').trim();
  const strong = (input.evidenceTitles ?? []).filter((t) => t?.trim());
  const pick = strong.length === 0 && input.appleId == null ? getArtistPick(name) : null;
  const own = strong.length === 0 && !pick ? await userTitlesForArtist(name).catch(() => []) : [];
  const hints = input.hintTitles ?? [];
  const titles = [...strong, ...own, ...hints].filter(
    (title, index, all) => !!title?.trim() && all.indexOf(title) === index
  );

  const knownApple = input.appleId ?? pick?.appleId;
  // Typing a bare name that several artists share (Trim, Fed, Mas): search results lean on the
  // stream source's region (US Trim). Apple's Danish catalog ranks the local one first, and its own
  // songs then prove the Deezer id too, so card, Popular and releases all mean the same artist.
  const askStorefront = !!input.byNameSearch && knownApple == null && strong.length + own.length === 0 && !!name;
  // The ordinary answer is started alongside Apple's, not after it: most names have one artist on
  // Apple, and then this is the answer (it is dropped when Apple has namesakes).
  const plainCore = resolveCore({
    ...input,
    deezerId: input.deezerId ?? pick?.deezerId,
    evidenceTitles: titles,
  });
  plainCore.catch(() => {});
  const storefront = askStorefront
    ? await getAppleNamesakes(name)
        .then((namesakes) => (namesakes.length > 1 ? namesakes[0] : null))
        .catch(() => null)
    : null;
  if (storefront) {
    const identity = await resolveCore({
      ...input,
      deezerId: input.deezerId ?? pick?.deezerId,
      evidenceTitles: storefront.songs,
    });
    return {
      ...identity,
      appleId: storefront.id,
      canonicalName: identity.canonicalName || storefront.name,
      image: identity.image || storefront.image,
      confidence: 'medium',
      candidates: undefined,
    };
  }
  let fromHintsOnly = false;
  const proveApple = async () => {
    if (knownApple != null || !name) return null;
    if (strong.length + own.length > 0) return proveAppleArtist(name, [...strong, ...own]);
    // Search results are noisy ("Michael Williams" lists several people's songs): they may only
    // pick an Apple artist when Apple has just one by that name. Otherwise Deezer decides and
    // "Not this artist?" is the way out.
    if (hints.length === 0) return null;
    const namesakes = await getAppleNamesakes(name);
    fromHintsOnly = true;
    return namesakes.length === 1 ? proveAppleArtist(name, hints) : null;
  };
  const [appleProven, identity] = await Promise.all([
    proveApple().catch(() => null),
    plainCore,
  ]);
  let appleId = knownApple ?? appleProven?.id;
  // Weak proof (search results only) must agree with Deezer: Apple may hold only a namesake
  // (it has a "Danjoo", just not the Danish one). No shared song → Deezer decides.
  if (appleId != null && knownApple == null && fromHintsOnly && identity.deezerId != null) {
    const deezerTitles = (await getDeezerArtistTopTracks(name, 50, identity.deezerId).catch(() => [])).map((t) => t.title);
    const agrees = await appleArtistHasAnyOf(appleId, name, deezerTitles).catch(() => false);
    if (!agrees) appleId = undefined;
  }
  if (appleId == null) return identity;
  // Apple keeps namesakes apart, so a proven Apple id settles any Deezer ambiguity.
  return {
    ...identity,
    appleId,
    canonicalName: identity.canonicalName || appleProven?.name || name,
    confidence: 'high',
    candidates: undefined,
  };
}

async function resolveCore(rawInput: ResolveArtistInput): Promise<ArtistIdentity> {
  const rawName = rawInput.name.trim();
  const name = rawName
    .replace(/\s*-\s*Topic\s*$/i, '')
    .replace(/\s*VEVO\s*$/i, '')
    .replace(/\s*Official\s*$/i, '')
    .trim();
  if (!name) {
    return { canonicalName: '', confidence: 'low' };
  }

  // Asked now, read below: the name search doesn't depend on the song proof (Deezer answers are memoised).
  void searchDeezerArtists(name, 5).catch(() => []);
  if (rawInput.deezerId != null) void getDeezerArtistPortraitById(rawInput.deezerId).catch(() => undefined);

  // Decision 010: a song we know is by this artist proves the Deezer id. Evidence beats a stored
  // id (recent artists, earlier guesses), so one wrong guess can't stick to a namesake.
  const proven = rawInput.evidenceTitles?.length
    ? await proveDeezerArtist(name, rawInput.evidenceTitles).catch(() => null)
    : null;
  const input: ResolveArtistInput = proven ? { ...rawInput, deezerId: proven.id } : rawInput;

  const isTopicChannel = !!(input.isTopic || /\btopic\b/i.test(rawName));

  const handPicked = getHandPickedImage(name);
  if (handPicked) {
    return {
      canonicalName: name,
      image: handPicked,
      channelId: input.channelId,
      channelType: isTopicChannel ? 'topic' : 'provided',
      confidence: 'high',
      deezerId: input.deezerId,
      mbid: input.mbid,
    };
  }

  const cached = await getCachedIdentity(name);
  let skipCached = false;
  if (cached && (cached.image?.includes('bda3b1eafdfb279826a590c67a3a629c') || cached.confidence === 'low')) {
    skipCached = true;
  }
  if (cached && input.deezerId != null && cached.deezerId !== input.deezerId) {
    skipCached = true;
  }
  if (cached && !skipCached && cached.confidence !== 'low' && !input.deezerId && !input.mbid) {
    const quick = await searchDeezerArtists(name, 5).catch(() => []);
    const exactCount = quick.filter((m) => m.exactName).length;
    if (exactCount >= 2) skipCached = true;
  }

  if (
    !skipCached &&
    cached &&
    cached.confidence !== 'low' &&
    (!input.channelId || cached.channelId === input.channelId || !cached.channelId)
  ) {
    let next = cached;
    if (input.channelId && !cached.channelId) {
      next = {
        ...cached,
        channelId: input.channelId,
        channelType: isTopicChannel ? 'topic' : cached.channelType || 'provided',
        confidence: 'high',
      };
      void setCachedIdentity(next);
    }
    // Heal artist image in the background — only exact/id portraits, never fuzzy swaps.
    void getArtistImage(name, next.deezerId)
      .then((graphImage) => {
        const portrait = artistPortraitUrl(graphImage);
        if (portrait && portrait !== next.image) {
          void setCachedIdentity({ ...next, image: portrait });
        }
      })
      .catch(() => {});
    return next;
  }

  // No Last.fm here: its mbid and picture come from a name search, so a namesake's (decision 010).
  const [deezerMatches, channel] = await Promise.all([
    searchDeezerArtists(name, 5).catch(() => []),
    input.channelId
      ? Promise.resolve({
          channelId: input.channelId,
          type: (isTopicChannel ? 'topic' : 'provided') as 'topic' | 'vevo' | 'official' | 'provided',
        })
      : input.skipChannelResolve
        ? Promise.resolve(null)
        : withTimeout(resolveTopicChannelId(name), CHANNEL_RESOLVE_MS),
  ]);

  const exactMatches = deezerMatches.filter((m) => m.exactName);
  // A known id picks its own entry; never let a namesake's portrait or name stand in for it.
  const exactDeezer =
    input.deezerId != null
      ? exactMatches.find((m) => m.id === input.deezerId) || null
      : exactMatches[0] || null;
  const topDeezer = exactDeezer || deezerMatches[0] || null;
  const resolvedDeezerId = input.deezerId ?? exactDeezer?.id;

  // Portraits only from exact / explicit IDs. Fuzzy Deezer hits keep song art (input.thumbnail).
  const portraitFromKnownId =
    resolvedDeezerId != null
      ? await getDeezerArtistPortraitById(resolvedDeezerId).catch(() => undefined)
      : undefined;
  const seedThumb = artistPortraitUrl(input.thumbnail);

  let image =
    artistPortraitUrl(portraitFromKnownId) ||
    artistPortraitUrl(exactDeezer?.image) ||
    seedThumb;

  const multiExact =
    !input.channelId && exactMatches.length >= 2 && !input.deezerId && !input.mbid;

  const ambiguous =
    multiExact ||
    (!input.channelId &&
      !exactDeezer &&
      deezerMatches.length >= 2 &&
      (deezerMatches[0]?.fans ?? 0) > 0 &&
      (deezerMatches[1]?.fans ?? 0) > 0 &&
      (deezerMatches[1]!.fans! / Math.max(1, deezerMatches[0]!.fans!)) > 0.35);

  if (ambiguous && !input.deezerId) {
    const pool = multiExact ? exactMatches : deezerMatches;
    const candidates = pool.slice(0, 3).map((m) =>
      candidateFromDeezer(m, {
        channelId: channel?.channelId,
        channelType: channel?.type,
        image: artistPortraitUrl(m.image) || image,
      })
    );
    return {
      canonicalName: exactDeezer?.name || name,
      deezerId: resolvedDeezerId,
      image: seedThumb || image,
      channelId: channel?.channelId,
      channelType: channel?.type,
      confidence: 'low',
      candidates,
    };
  }

  let confidence: ArtistIdentity['confidence'] = 'low';
  if (proven) {
    confidence = 'high';
  } else if (input.channelId || channel?.type === 'topic') {
    confidence = exactDeezer ? 'high' : 'medium';
  } else if (exactDeezer && exactMatches.length === 1) {
    // The only Deezer artist with this exact name (namesakes would have taken the picker above).
    confidence = 'high';
  } else if (exactDeezer || channel?.channelId) {
    confidence = 'medium';
  } else if (topDeezer) {
    confidence = 'low';
  }

  // When confidence is low, prioritize the song thumbnail rather than an unverified Deezer portrait.
  if (confidence === 'low' && seedThumb) {
    image = seedThumb;
  }

  const identity: ArtistIdentity = {
    canonicalName: proven?.name || exactDeezer?.name || name,
    mbid: input.mbid,
    deezerId: resolvedDeezerId,
    channelId: input.channelId || channel?.channelId,
    channelType:
      channel?.type || (input.channelId ? (isTopicChannel ? 'topic' : 'provided') : undefined),
    image,
    disambiguation: input.disambiguation,
    country: input.country,
    tags: input.tags,
    confidence,
  };

  if (identity.confidence !== 'low') {
    void setCachedIdentity(identity);
  }

  return identity;
}

export function identityToVerifiedArtist(
  identity: ArtistIdentity,
  fallback?: { thumbnail?: string }
): import('../../types').VerifiedArtist {
  return {
    name: identity.canonicalName
      .replace(/\s*-\s*Topic\s*$/i, '')
      .replace(/\s*VEVO\s*$/i, '')
      .replace(/\s*Official\s*$/i, '')
      .trim(),
    thumbnail: identity.image || fallback?.thumbnail || '',
    channelId: identity.channelId,
    mbid: identity.mbid,
    deezerId: identity.deezerId,
    appleId: identity.appleId,
    confidence: identity.confidence,
    disambiguation: identity.disambiguation,
    country: identity.country,
    tags: identity.tags,
    listeners: identity.listeners,
    isTopic: identity.channelType === 'topic',
  };
}
