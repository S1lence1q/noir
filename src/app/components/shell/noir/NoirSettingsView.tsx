import { useMemo, useRef, useState } from 'react';
import { ChevronRight, Waves } from 'lucide-react';
import { setGraphicsTheme, useGraphicsTheme, type GraphicsTheme } from '../../../utils/graphicsTheme';
import { readLyricsTimingControls, setLyricsTimingControls } from '../../../utils/lyricsTiming';
import * as Slider from '@radix-ui/react-slider';
import { readProfileCountry, STOREFRONT_COUNTRIES } from '../../../utils/chartFeeds';
import { showMiniHUD } from '../../../utils/hudUtils';
import {
  downloadLibraryBackup,
  importLibraryBackup,
  importSpotifyExport,
  parseLibraryBackup,
  type ImportCounts,
} from '../../../services/libraryBackup';
import { parseSpotifyExport, readSpotifyFiles } from '../../../services/spotifyImport';
import { drainSpotifyAlbums, fillImportedCovers, queueSpotifyAlbums } from '../../../services/importCovers';
import { clearListeningEvents } from '../../../services/listening/eventsStore';
import { strings } from '../../../constants/strings';
import type { AutoplayPreference } from '../../../hooks/useQueueEndPrompt';
import type { SearchResult } from '../../../types';
import { NoirMark } from './NoirMark';
import { renderDitheredMark } from '../../../utils/markDither';
import { PARTNER_INK } from '../../../utils/monogram';
import { heroField, heroInk, heroWorld } from './NoirHomeHero';

const APP_VERSION = '1.0.0';
const GAPLESS_STASH_KEY = 'noir_crossfade_before_gapless';
const AUTOPLAY_STORAGE_KEY = 'noir_autoplay';

function readAutoplayPreference(): AutoplayPreference {
  const value = localStorage.getItem(AUTOPLAY_STORAGE_KEY);
  return value === 'on' || value === 'off' ? value : 'ask';
}

function SettingsCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="noir-settings-card">
      <h3 className="noir-settings-heading">{title}</h3>
      <div className="noir-settings-card-body">{children}</div>
    </section>
  );
}

function SettingsRow({
  label,
  description,
  children,
  stacked,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
  stacked?: boolean;
}) {
  return (
    <div className={`noir-settings-row ${stacked ? 'noir-settings-row--stacked' : ''}`}>
      <div className="noir-settings-row-label">
        <p className="text-[14px] font-medium text-[color:var(--noir-text-primary)]">{label}</p>
        {description && (
          <p className="mt-0.5 text-[13px] text-[color:var(--noir-text-tertiary)]">{description}</p>
        )}
      </div>
      <div className="noir-settings-row-control">{children}</div>
    </div>
  );
}

function NoirSwitch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`noir-settings-switch ${checked ? 'noir-settings-switch--on' : ''} ${disabled ? 'opacity-40' : ''}`}
    >
      <span className="noir-settings-switch-thumb" />
    </button>
  );
}

function ActionLink({
  label,
  onClick,
  destructive,
  hint,
}: {
  label: string;
  onClick: () => void;
  destructive?: boolean;
  /** Dim note before the chevron (what the action expects). */
  hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`noir-settings-action ${destructive ? 'noir-settings-action--destructive' : ''}`}
    >
      <span>{label}</span>
      {hint && <span className="noir-settings-action-hint">{hint}</span>}
      <ChevronRight className="h-4 w-4 shrink-0 opacity-40" strokeWidth={1.75} />
    </button>
  );
}

/** No history (or cleared): a painted stand-in cover, so Grain has colour to dither instead of a flat field. */
function standInCover(): string {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 200;
    const g = c.getContext('2d');
    if (!g) return '';
    g.fillStyle = '#10243a';
    g.fillRect(0, 0, 200, 200);
    const blobs: [number, number, number, string][] = [
      [60, 70, 90, '#e8744a'],
      [150, 120, 80, '#f2c27a'],
      [110, 175, 70, '#3c8fb5'],
    ];
    for (const [x, y, r, col] of blobs) {
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, col);
      grad.addColorStop(1, 'rgba(16,36,58,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 200, 200);
    }
    return c.toDataURL('image/jpeg', 0.8);
  } catch {
    return '';
  }
}

/** The mark in the 112 px preview tiles. */
const PREVIEW_MARK = 84;

const PREVIEW_FALLBACK = (): SearchResult => ({
  id: 'noir-preview',
  title: '',
  artist: 'NOIR',
  thumbnail: standInCover(),
  videoId: '',
});

/** A song you played, so the previews show your own covers. Read once when Settings opens. */
function readPreviewTrack(): SearchResult {
  try {
    const list = JSON.parse(localStorage.getItem('noir_recently_played') || '[]');
    const hit = Array.isArray(list) ? list.find((t: SearchResult) => t?.thumbnail) : null;
    return hit ?? PREVIEW_FALLBACK();
  } catch {
    return PREVIEW_FALLBACK();
  }
}

/** The graphics choice as the Home hero's object in each material, on the same song's field (decision 006). */
function GraphicsChoice({ value, track }: { value: GraphicsTheme; track: SearchResult }) {
  const world = heroWorld(track);
  const tiles: { theme: GraphicsTheme; label: string }[] = [
    { theme: 'heat', label: strings.settings.graphicsHeat },
    { theme: 'grain', label: strings.settings.graphicsGrain },
  ];
  return (
    <div className="noir-graphics-choice" role="radiogroup" aria-label={strings.settings.graphics}>
      {tiles.map(({ theme, label }) => (
        <button
          key={theme}
          type="button"
          role="radio"
          aria-checked={value === theme}
          data-active={value === theme ? 'true' : 'false'}
          className="noir-graphics-tile noir-focus-ring"
          onClick={() => setGraphicsTheme(theme)}
        >
          <span className="noir-graphics-tile-art" style={{ background: heroField(world), color: heroInk(world) }}>
            {theme === 'heat' ? (
              <NoirMark size={PREVIEW_MARK} variant="spray" color={PARTNER_INK[world]} />
            ) : (
              <img
                src={renderDitheredMark(PARTNER_INK[world], PREVIEW_MARK * 2)}
                alt=""
                width={PREVIEW_MARK}
                height={PREVIEW_MARK}
                className="noir-graphics-tile-dither"
              />
            )}
          </span>
          <span className="noir-graphics-tile-label">{label}</span>
        </button>
      ))}
    </div>
  );
}

function importSummary(counts: ImportCounts): string {
  const c = strings.settings.importCount;
  const parts = [
    counts.songs > 0 && c.songs(counts.songs),
    counts.playlists > 0 && c.playlists(counts.playlists),
    counts.albums > 0 && c.albums(counts.albums),
    counts.artists > 0 && c.artists(counts.artists),
    counts.events > 0 && c.plays(counts.events),
  ].filter((part): part is string => !!part);
  return parts.length > 0 ? strings.settings.imported(parts) : strings.settings.importNothing;
}

function clearCachedData() {
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (
      key.startsWith('noir_apple_chart_') ||
      key.startsWith('noir_discography_') ||
      key.startsWith('noir_artist_img_')
    ) {
      keysToRemove.push(key);
    }
  }
  // Stream ids chosen for songs, and the versions the user rejected.
  for (const key of ['noir_resolved_video_ids', 'noir_rejected_video_ids']) {
    if (localStorage.getItem(key) !== null) keysToRemove.push(key);
  }
  keysToRemove.forEach((key) => localStorage.removeItem(key));
  return keysToRemove.length;
}

export function NoirSettingsView() {
  const [crossfade, setCrossfade] = useState<number>(() => {
    const saved = localStorage.getItem('noir_crossfade_duration');
    return saved !== null ? parseFloat(saved) : 3.0;
  });

  const [country, setCountry] = useState(readProfileCountry);
  const [previewTrack] = useState(readPreviewTrack);
  const [autoplay, setAutoplay] = useState<AutoplayPreference>(() => readAutoplayPreference());
  const graphics = useGraphicsTheme();
  const [lyricsTiming, setLyricsTiming] = useState(readLyricsTimingControls);

  const gapless = crossfade === 0;

  const activeCountry = useMemo(
    () => STOREFRONT_COUNTRIES.find((c) => c.code === country) ?? STOREFRONT_COUNTRIES[0],
    [country]
  );

  const handleCrossfadeChange = (val: number) => {
    setCrossfade(val);
    localStorage.setItem('noir_crossfade_duration', String(val));
    if (val > 0) {
      localStorage.setItem(GAPLESS_STASH_KEY, String(val));
    }
  };

  const handleGaplessChange = (enabled: boolean) => {
    if (enabled) {
      if (crossfade > 0) {
        localStorage.setItem(GAPLESS_STASH_KEY, String(crossfade));
      }
      handleCrossfadeChange(0);
      return;
    }
    const stashed = localStorage.getItem(GAPLESS_STASH_KEY);
    const restore = stashed ? parseFloat(stashed) : 3;
    handleCrossfadeChange(restore > 0 ? restore : 3);
  };

  const handleCountryChange = (code: string) => {
    setCountry(code);
    localStorage.setItem('noir_profile_country', code);
    window.dispatchEvent(new CustomEvent('noir-profile-updated'));
  };

  const [confirmingClear, setConfirmingClear] = useState(false);

  const handleClearHistory = () => {
    setConfirmingClear(false);
    localStorage.setItem('noir_recently_played', '[]');
    window.dispatchEvent(new CustomEvent('noir-recently-played-cleared'));
    void clearListeningEvents().catch((error) => {
      console.warn('Failed to clear listening events:', error);
    });
    showMiniHUD(strings.settings.historyCleared);
  };

  const importInputRef = useRef<HTMLInputElement>(null);

  const handleExport = () => {
    downloadLibraryBackup()
      .then(() => showMiniHUD(strings.settings.exported))
      .catch(() => showMiniHUD(strings.settings.importFailed));
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const counts = await importLibraryBackup(parseLibraryBackup(await file.text()));
      showMiniHUD(importSummary(counts));
    } catch {
      showMiniHUD(strings.settings.importFailed);
    }
  };

  const spotifyInputRef = useRef<HTMLInputElement>(null);
  const [spotifyBusy, setSpotifyBusy] = useState(false);

  const handleSpotifyFiles = async (files: File[]) => {
    if (files.length === 0 || spotifyBusy) return;
    setSpotifyBusy(true);
    try {
      const data = parseSpotifyExport(await readSpotifyFiles(files));
      showMiniHUD(importSummary(await importSpotifyExport(data)));
      queueSpotifyAlbums(data.albums);
      void fillImportedCovers();
      void drainSpotifyAlbums();
    } catch {
      showMiniHUD(strings.settings.spotifyImportFailed);
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleClearCache = () => {
    const count = clearCachedData();
    showMiniHUD(count > 0 ? strings.settings.cacheCleared(count) : strings.settings.cacheEmpty);
  };

  const t = strings.settings;
  return (
    <div className="noir-settle-group noir-settings pb-10">
      <SettingsCard title={t.playback}>
        <SettingsRow label={t.crossfade} description={t.crossfadeDesc}>
          <div className={`noir-settings-slider-wrap ${gapless ? 'opacity-40 pointer-events-none' : ''}`}>
            <Waves className="h-4 w-4 shrink-0 text-[color:var(--noir-text-tertiary)]" strokeWidth={1.75} />
            <Slider.Root
              value={[gapless ? 3 : crossfade]}
              max={12}
              min={1}
              step={1}
              disabled={gapless}
              onValueChange={(val) => handleCrossfadeChange(val[0])}
              className="noir-settings-slider"
            >
              <Slider.Track className="noir-settings-slider-track">
                <Slider.Range className="noir-settings-slider-range" />
              </Slider.Track>
              <Slider.Thumb className="noir-settings-slider-thumb" />
            </Slider.Root>
            <span className="noir-settings-slider-value">{gapless ? t.crossfadeOff : `${crossfade}s`}</span>
          </div>
        </SettingsRow>

        <div className="noir-settings-divider" />

        <SettingsRow label={t.gapless} description={t.gaplessDesc}>
          <NoirSwitch checked={gapless} onChange={handleGaplessChange} />
        </SettingsRow>

        <div className="noir-settings-divider" />

        <SettingsRow label={t.autoplay} description={t.autoplayDesc}>
          <div className="noir-segmented" role="radiogroup" aria-label={t.autoplay}>
            {(
              [
                ['ask', t.autoplayAsk],
                ['on', t.autoplayOn],
                ['off', t.autoplayOff],
              ] as [AutoplayPreference, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={autoplay === value}
                data-active={autoplay === value ? 'true' : 'false'}
                className="noir-segmented-item noir-focus-ring"
                onClick={() => {
                  setAutoplay(value);
                  localStorage.setItem(AUTOPLAY_STORAGE_KEY, value);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </SettingsRow>

        <div className="noir-settings-divider" />

        <SettingsRow label={t.lyricsTiming} description={t.lyricsTimingDesc}>
          <NoirSwitch
            checked={lyricsTiming}
            onChange={(on) => {
              setLyricsTiming(on);
              setLyricsTimingControls(on);
            }}
          />
        </SettingsRow>

      </SettingsCard>

      <div className="noir-settings-side">
        <SettingsCard title={t.appearance}>
          <SettingsRow label={t.graphics} description={t.graphicsDesc} stacked>
            <GraphicsChoice value={graphics} track={previewTrack} />
          </SettingsRow>
        </SettingsCard>

        <SettingsCard title={t.library}>
          <SettingsRow label={t.chartsRegion} description={t.chartsRegionDesc}>
            <div className="noir-settings-select-wrap noir-settings-select-wrap--inline">
              <select
                value={country}
                onChange={(e) => handleCountryChange(e.target.value)}
                className="noir-settings-select"
                aria-label={t.chartsRegion}
              >
                {STOREFRONT_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[color:var(--noir-text-tertiary)]">
                ▾
              </span>
            </div>
          </SettingsRow>

          <div className="noir-settings-divider" />

          <ActionLink label={t.exportLibrary} onClick={handleExport} />
          <div className="noir-settings-divider" />
          <ActionLink label={t.importLibrary} onClick={() => importInputRef.current?.click()} />
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-hidden
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void handleImportFile(file);
            }}
          />
          <div className="noir-settings-divider" />
          <ActionLink
            label={spotifyBusy ? t.spotifyImporting : t.importSpotify}
            hint={t.importSpotifyHint}
            onClick={() => spotifyInputRef.current?.click()}
          />
          <input
            ref={spotifyInputRef}
            type="file"
            multiple
            accept=".zip,application/zip,application/json,.json"
            className="hidden"
            aria-hidden
            tabIndex={-1}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              void handleSpotifyFiles(files);
            }}
          />
          <div className="noir-settings-divider" />

          {confirmingClear ? (
            <div className="noir-settings-confirm" role="alertdialog" aria-label={t.clearHistoryAsk}>
              <span className="noir-settings-confirm-text">{t.clearHistoryAsk}</span>
              <button type="button" className="noir-settings-confirm-btn noir-focus-ring" onClick={() => setConfirmingClear(false)}>
                {t.cancel}
              </button>
              <button
                type="button"
                className="noir-settings-confirm-btn noir-settings-confirm-btn--destructive noir-focus-ring"
                onClick={handleClearHistory}
              >
                {t.clearHistoryConfirm}
              </button>
            </div>
          ) : (
            <ActionLink label={t.clearHistory} onClick={() => setConfirmingClear(true)} destructive />
          )}
          <div className="noir-settings-divider" />
          <ActionLink label={t.clearCache} onClick={handleClearCache} />
        </SettingsCard>

        <SettingsCard title={t.about}>
          <div className="noir-settings-about-brand">
            <span className="text-[12px] font-bold tracking-[0.34em] text-[color:var(--noir-text-primary)]">NOIR</span>
            <span className="text-[13px] tabular-nums text-[color:var(--noir-text-tertiary)]">v{APP_VERSION}</span>
          </div>

          <div className="noir-settings-divider" />

          <ActionLink
            label={t.shortcuts}
            onClick={() => {
              window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' }));
            }}
          />
        </SettingsCard>
      </div>
    </div>
  );
}
