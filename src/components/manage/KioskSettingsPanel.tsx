import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cast,
  Check,
  Copy,
  ExternalLink,
  Flame,
  HardDrive,
  MonitorOff,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatBytes } from '../../shared/types';
import type {
  DisplaySettings,
  NestPrewarmStatus,
  NestQualityPreset,
  NestVideoMode,
} from '../../shared/types';
import { CastSwitcherSection } from './CastSwitcherSection';

interface KioskSettingsPanelProps {
  settings: DisplaySettings;
  onUpdateSettings: (patch: Partial<DisplaySettings>) => Promise<void>;
  onToast: (message: string, tone?: 'neutral' | 'error') => void;
}

const REFRESH_OPTIONS: Array<{ hours: number; label: string }> = [
  { hours: 0, label: 'Off' },
  { hours: 2, label: '2h' },
  { hours: 4, label: '4h' },
  { hours: 6, label: '6h' },
  { hours: 12, label: '12h' },
  { hours: 24, label: '24h' },
];

const DISK_LIMIT_OPTIONS: Array<{ mb: number; label: string }> = [
  { mb: 100, label: '100 MB' },
  { mb: 250, label: '250 MB' },
  { mb: 500, label: '500 MB' },
  { mb: 1024, label: '1 GB' },
  { mb: 2048, label: '2 GB' },
  { mb: 0, label: 'Unlimited' },
];

const NEST_QUALITY_PRESETS: Array<{
  id: NestQualityPreset;
  label: string;
  specs: string;
  desc: string;
}> = [
  {
    id: 'ultra_light',
    label: 'Ultra-Light',
    specs: '640px · 480p 20fps',
    desc: 'Smallest RAM footprint when Home Assistant dashboard cards are heavy.',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    specs: '960px · 640p 24fps',
    desc: 'Recommended for Nest Hub 2 (1024×600). Sharp visuals at a fraction of the RAM.',
  },
  {
    id: 'crisp',
    label: 'Crisp',
    specs: '1200px · 720p 24fps',
    desc: 'Higher detail for Nest Hub Max or wall tablets with moderate memory.',
  },
];

const NEST_VIDEO_MODES: Array<{ id: NestVideoMode; label: string; desc: string }> = [
  {
    id: 'crushed',
    label: 'Crushed Video (Low-Bitrate MP4)',
    desc: 'Re-encodes clips server-side to compact 24fps H.264 and releases video decoders immediately after playback.',
  },
  {
    id: 'poster_only',
    label: 'Poster Frames Only (Zero Video RAM)',
    desc: 'Displays a crushed still frame for videos so Nest Hub never allocates a hardware video decoder.',
  },
];

function ToggleRow({
  checked,
  onChange,
  title,
  description,
  icon,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  description: string;
  icon?: React.ReactNode;
}) {
  return (
    <label className="flex items-start justify-between gap-4 p-4 rounded-xl border border-[#222226] bg-[#111113] hover:border-[#2e2e34] transition-colors cursor-pointer">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2 text-sm font-medium text-[#f4f4f5]">
          {icon}
          <span>{title}</span>
        </div>
        <p className="text-xs text-[#a1a1aa] leading-relaxed">{description}</p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 mt-1 accent-[#e5a93b] shrink-0"
      />
    </label>
  );
}

export const KioskSettingsPanel: React.FC<KioskSettingsPanelProps> = ({
  settings,
  onUpdateSettings,
  onToast,
}) => {
  const [nestIncludeKiosk, setNestIncludeKiosk] = useState(true);
  const [copiedKey, setCopiedKey] = useState<'url' | 'yaml' | null>(null);
  const [prewarm, setPrewarm] = useState<NestPrewarmStatus | null>(null);
  const [startingPrewarm, setStartingPrewarm] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  const nestUrl = useMemo(() => {
    if (typeof window === 'undefined') {
      return nestIncludeKiosk ? '/?mode=nest&kiosk=1' : '/?mode=nest';
    }
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}?mode=nest${nestIncludeKiosk ? '&kiosk=1' : ''}`;
  }, [nestIncludeKiosk]);

  const haIframeYaml = useMemo(
    () => `type: iframe\nurl: ${nestUrl}\naspect_ratio: 58.6%`,
    [nestUrl]
  );

  const copyText = async (key: 'url' | 'yaml', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('Could not copy to clipboard.', 'error');
    }
  };

  const loadPrewarmStatus = useCallback(async () => {
    try {
      const status = await api.getNestPrewarmStatus();
      setPrewarm(status);
    } catch {
      // Ignore transient status polling error
    }
  }, []);

  useEffect(() => {
    void loadPrewarmStatus();
  }, [loadPrewarmStatus, settings.nestCacheMaxMb]);

  // Poll pre-warm progress every 1.2s while a background job is running
  useEffect(() => {
    if (!prewarm?.running) return;
    const id = window.setInterval(() => {
      void loadPrewarmStatus();
    }, 1200);
    return () => window.clearInterval(id);
  }, [prewarm?.running, loadPrewarmStatus]);

  const handleStartPrewarm = async () => {
    setStartingPrewarm(true);
    try {
      const status = await api.startNestPrewarm();
      setPrewarm(status);
      onToast(
        status.total > 0
          ? `Pre-warming Nest cache for ${status.total} media ${status.total === 1 ? 'item' : 'items'}...`
          : 'No media items to pre-warm.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not start Nest cache pre-warm.', 'error');
    } finally {
      setStartingPrewarm(false);
    }
  };

  const handleCancelPrewarm = async () => {
    try {
      const status = await api.cancelNestPrewarm();
      setPrewarm(status);
      onToast('Stopping Nest cache pre-warm...');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not cancel pre-warm.', 'error');
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      const res = await api.clearNestCache();
      await loadPrewarmStatus();
      onToast(
        res.clearedFiles > 0
          ? `Cleared ${res.clearedFiles} cached Nest ${res.clearedFiles === 1 ? 'file' : 'files'}.`
          : 'Nest media cache is already empty.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not clear Nest cache.', 'error');
    } finally {
      setClearingCache(false);
    }
  };

  const stats = prewarm?.stats;
  const maxBytes =
    stats?.maxBytes ?? (settings.nestCacheMaxMb > 0 ? settings.nestCacheMaxMb * 1024 * 1024 : 0);
  const usedBytes = stats?.totalBytes ?? 0;
  const usagePct = maxBytes > 0 ? Math.min(100, Math.round((usedBytes / maxBytes) * 100)) : 0;
  const prewarmPct =
    prewarm && prewarm.total > 0
      ? Math.min(100, Math.round((prewarm.completed / prewarm.total) * 100))
      : 0;

  return (
    <div className="space-y-12">
      {/* Direct Cast & Home Assistant Dashboard Switcher */}
      <CastSwitcherSection
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onToast={onToast}
      />

      {/* Nest Hub & Low-Memory Cast Mode */}
      <section className="space-y-6 pt-8 border-t border-[#222226]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2">
              <Cast className="w-4 h-4 text-[#e5a93b]" />
              <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
                Nest Hub &amp; Cast Mode
              </h2>
            </div>
            <p className="text-sm text-[#a1a1aa] mt-1 leading-relaxed">
              Keeps every Folio feature — magazine spreads, transitions, overlays, and live sync —
              while crushing photos and videos down server-side and caching them on disk so
              low-memory devices like Google Nest Hub 2 never reboot in a Home Assistant Cast iframe.
            </p>
          </div>
          <label className="inline-flex items-center gap-2.5 text-sm text-[#e4e4e7] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.nestModeGlobal ?? false}
              onChange={(e) => void onUpdateSettings({ nestModeGlobal: e.target.checked })}
              className="h-4 w-4 accent-[#e5a93b]"
            />
            <span>Use Nest Mode on all displays</span>
          </label>
        </div>

        {/* Ready-to-paste Cast URL & HA Webpage Card */}
        <div className="rounded-xl border border-[#222226] bg-[#111113] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-medium text-[#f4f4f5]">Per-Device Nest Mode URL</h3>
              <p className="text-xs text-[#8e8e96] mt-0.5">
                Use this URL inside your Home Assistant iframe card so only your Nest Hub gets
                crushed media while desktop and TV displays stay full resolution.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#d4d4d8] cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={nestIncludeKiosk}
                onChange={(e) => setNestIncludeKiosk(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#e5a93b]"
              />
              <span>Remove management UI (kiosk=1)</span>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <code className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#08080a] border border-[#1d1d21] font-[var(--font-mono)] text-xs text-[#e5a93b] truncate">
              {nestUrl}
            </code>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void copyText('url', nestUrl)}
                className="h-9 px-3 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#f0bc5c] cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'url' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied URL</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy URL</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void copyText('yaml', haIframeYaml)}
                className="h-9 px-3 rounded-lg bg-[#161619] border border-[#2a2a2f] text-xs text-[#f4f4f5] hover:bg-[#1f1f24] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'yaml' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#e5a93b]" />
                    <span>Copied Card YAML</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy HA Card YAML</span>
                  </>
                )}
              </button>
              <a
                href={nestUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3 rounded-lg bg-[#161619] border border-[#2a2a2f] text-xs text-[#d4d4d8] hover:text-[#f4f4f5] hover:bg-[#1f1f24] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Preview</span>
              </a>
            </div>
          </div>
        </div>

        {/* Compression quality presets */}
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-medium text-[#f4f4f5]">Server-Side Compression Profile</h3>
            <p className="text-xs text-[#71717a] mt-0.5">
              Images are downscaled, auto-oriented, and stripped of bulky binary metadata before
              reaching the Nest Hub.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {NEST_QUALITY_PRESETS.map((p) => {
              const active = (settings.nestQuality ?? 'balanced') === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void onUpdateSettings({ nestQuality: p.id })}
                  className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#e5a93b]/10 border-[#e5a93b]/70'
                      : 'bg-[#111113] border-[#222226] hover:border-[#34343a]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`text-sm font-medium ${active ? 'text-[#e5a93b]' : 'text-[#f4f4f5]'}`}
                    >
                      {p.label}
                    </span>
                    <span className="font-[var(--font-mono)] text-[11px] text-[#8e8e96] tabular-nums">
                      {p.specs}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#a1a1aa] leading-relaxed">{p.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Video handling + panel cap + Ken Burns + auto-detect + audio strip */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h3 className="text-sm font-medium text-[#f4f4f5]">Video Handling in Nest Mode</h3>
            <div className="grid grid-cols-1 gap-3">
              {NEST_VIDEO_MODES.map((m) => {
                const active = (settings.nestVideosMode ?? 'crushed') === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void onUpdateSettings({ nestVideosMode: m.id })}
                    className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#e5a93b]/10 border-[#e5a93b]/70'
                        : 'bg-[#111113] border-[#222226] hover:border-[#34343a]'
                    }`}
                  >
                    <span
                      className={`text-sm font-medium ${active ? 'text-[#e5a93b]' : 'text-[#f4f4f5]'}`}
                    >
                      {m.label}
                    </span>
                    <p className="mt-1 text-xs text-[#a1a1aa] leading-relaxed">{m.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-[#222226] bg-[#111113] space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <span className="text-sm font-medium text-[#f4f4f5]">
                    Max Simultaneous Panels in Nest Mode
                  </span>
                  <p className="text-xs text-[#71717a] mt-0.5">
                    2 panels looks crisp on a 7-inch Nest Hub 2 and cuts decoded GPU texture RAM in
                    half.
                  </p>
                </div>
                <span className="font-[var(--font-mono)] text-xs text-[#d4d4d8] tabular-nums shrink-0">
                  {settings.nestMaxPanels ?? 2}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={settings.nestMaxPanels ?? 2}
                onChange={(e) => void onUpdateSettings({ nestMaxPanels: Number(e.target.value) })}
                className="folio-slider w-full"
              />
            </div>

            <ToggleRow
              checked={settings.nestKenBurns ?? false}
              onChange={(val) => void onUpdateSettings({ nestKenBurns: val })}
              title="Keep Ken Burns motion in Nest Mode"
              description="Off by default to prevent continuous GPU compositing. Turn on only if your display has headroom."
            />

            <ToggleRow
              checked={settings.nestAutoDetect ?? true}
              onChange={(val) => void onUpdateSettings({ nestAutoDetect: val })}
              title="Auto-detect Nest Hub (CrKey)"
              description="Automatically activates Nest Mode on Google Nest Hub and Chromecast receivers even without ?mode=nest in the URL (override with ?nest=0)."
              icon={<Cast className="w-4 h-4 text-[#e5a93b] shrink-0" />}
            />

            <ToggleRow
              checked={settings.nestKeepAlive ?? true}
              onChange={(val) => void onUpdateSettings({ nestKeepAlive: val })}
              title="Prevent 10-minute Cast timeout"
              description="Initializes Google's Cast Receiver keep-alive (disableIdleTimeout) when Folio runs on a Nest Hub so the gallery stays on screen indefinitely without recasting."
              icon={<Zap className="w-4 h-4 text-[#e5a93b] shrink-0" />}
            />

            <ToggleRow
              checked={settings.nestStripAudio ?? true}
              onChange={(val) => void onUpdateSettings({ nestStripAudio: val })}
              title="Strip audio from crushed Nest videos"
              description="Encodes Nest MP4 clips without an audio stream (-an), shrinking files further and avoiding Chromium's audio decoder pipeline."
              icon={<VolumeX className="w-4 h-4 text-[#e5a93b] shrink-0" />}
            />
          </div>
        </div>
      </section>

      {/* Kiosk Controls & Interface */}
      <section className="space-y-5 pt-8 border-t border-[#222226]">
        <div>
          <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
            Kiosk Interface &amp; Controls
          </h2>
          <p className="text-sm text-[#a1a1aa] mt-0.5 leading-relaxed">
            When <code className="font-[var(--font-mono)] text-xs text-[#e5a93b]">?kiosk=1</code> is
            applied, the entire management console is removed and never loaded into device memory.
            These controls apply to Kiosk and Nest displays.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <ToggleRow
            checked={settings.kioskHideControlBar ?? true}
            onChange={(val) => void onUpdateSettings({ kioskHideControlBar: val })}
            title="Hide control bar"
            description="Completely removes the floating bottom HUD and corner settings icon so taps or pointer movement never pop up controls or blur overlays."
            icon={<MonitorOff className="w-4 h-4 text-[#e5a93b] shrink-0" />}
          />

          <ToggleRow
            checked={settings.kioskDisableSwipes ?? true}
            onChange={(val) => void onUpdateSettings({ kioskDisableSwipes: val })}
            title="Disable swipe gestures"
            description="Turns off swipe-right / swipe-up slideshow gestures so Nest Hub and Home Assistant touch navigation pass through unobstructed."
          />

          <ToggleRow
            checked={settings.kioskDisableBackdropBlur ?? true}
            onChange={(val) => void onUpdateSettings({ kioskDisableBackdropBlur: val })}
            title="Remove backdrop blur"
            description="Uses a solid translucent dark background instead of GPU-heavy frosted glass whenever the control bar is kept enabled."
          />

          <ToggleRow
            checked={settings.kioskPauseWhenHidden ?? true}
            onChange={(val) => void onUpdateSettings({ kioskPauseWhenHidden: val })}
            title="Pause & unload when hidden"
            description="Pauses slideshow timers and releases hardware video decoder buffers whenever Home Assistant switches away from the Folio view."
            icon={<ShieldCheck className="w-4 h-4 text-[#e5a93b] shrink-0" />}
          />
        </div>
      </section>

      {/* Memory & Animation Stability */}
      <section className="space-y-6 pt-8 border-t border-[#222226]">
        <div>
          <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
            Memory &amp; Animation Stability
          </h2>
          <p className="text-sm text-[#a1a1aa] mt-0.5 leading-relaxed">
            Keep full magazine choreography by default, or switch on stricter low-RAM guardrails if
            a Nest Hub 2 still feels tight on memory.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <ToggleRow
            checked={settings.nestSimpleTransitions ?? true}
            onChange={(val) => void onUpdateSettings({ nestSimpleTransitions: val })}
            title="Simplified low-RAM transitions"
            description="Recommended for Nest Hub 1st & 2nd gen. Disables double-panel swaps and split/merge layout animations, using single-panel fade-through-black swaps so the outgoing image unmounts before the next decodes."
          />

          <div className="p-4 rounded-xl border border-[#222226] bg-[#111113] space-y-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-medium text-[#f4f4f5]">
                <RefreshCw className="w-4 h-4 text-[#e5a93b] shrink-0" />
                <span>Scheduled quiet self-refresh</span>
              </div>
              <p className="text-xs text-[#a1a1aa] leading-relaxed">
                Periodically reloads Kiosk and Nest screens to clear long-running Chromium WebView
                memory fragmentation before the Nest Hub reboots.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {REFRESH_OPTIONS.map((opt) => {
                const active = (settings.kioskAutoRefreshHours ?? 4) === opt.hours;
                return (
                  <button
                    key={opt.hours}
                    type="button"
                    onClick={() => void onUpdateSettings({ kioskAutoRefreshHours: opt.hours })}
                    className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#e5a93b] text-[#0b0b0c] border-[#e5a93b] font-medium'
                        : 'bg-[#161619] border-[#262629] text-[#a1a1aa] hover:text-[#f4f4f5]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Nest Media Cache & Pre-warming */}
      <section className="space-y-6 pt-8 border-t border-[#222226]">
        <div>
          <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
            Nest Media Cache &amp; Pre-warming
          </h2>
          <p className="text-sm text-[#a1a1aa] mt-0.5 leading-relaxed">
            Pre-warm crushed media in the background for instant transitions and cap disk usage on
            Home Assistant hosts.
          </p>
        </div>

        <div className="rounded-xl border border-[#222226] bg-[#111113] p-5 space-y-6">
          {/* Disk limit selector */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-medium text-[#f4f4f5]">
                <HardDrive className="w-4 h-4 text-[#e5a93b] shrink-0" />
                <span>Automatic Nest cache disk limit</span>
              </div>
              <p className="text-xs text-[#a1a1aa] leading-relaxed">
                Automatically evicts least-recently-used crushed files when the cache reaches this
                ceiling so your SD card or Docker volume stays healthy.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 shrink-0">
              {DISK_LIMIT_OPTIONS.map((opt) => {
                const active = (settings.nestCacheMaxMb ?? 500) === opt.mb;
                return (
                  <button
                    key={opt.mb}
                    type="button"
                    onClick={() => void onUpdateSettings({ nestCacheMaxMb: opt.mb })}
                    className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#e5a93b] text-[#0b0b0c] border-[#e5a93b] font-medium'
                        : 'bg-[#161619] border-[#262629] text-[#a1a1aa] hover:text-[#f4f4f5]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Usage bar */}
          <div className="space-y-2 pt-4 border-t border-[#1e1e22]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-[var(--font-mono)] tabular-nums">
              <span className="text-[#d4d4d8]">
                {stats
                  ? `${stats.fileCount} cached ${stats.fileCount === 1 ? 'file' : 'files'} · ${formatBytes(usedBytes)}`
                  : 'Checking cache...'}
              </span>
              <span className="text-[#8e8e96]">
                {maxBytes > 0 ? `${usagePct}% of ${formatBytes(maxBytes)} limit` : 'No disk limit'}
              </span>
            </div>
            {maxBytes > 0 && (
              <div className="h-1.5 w-full rounded-full bg-[#1c1c21] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    usagePct >= 90 ? 'bg-amber-500' : 'bg-[#e5a93b]'
                  }`}
                  style={{ width: `${usagePct}%` }}
                />
              </div>
            )}
          </div>

          {/* Pre-warm controls & live progress */}
          <div className="space-y-4 pt-4 border-t border-[#1e1e22]">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-medium text-[#f4f4f5]">
                  <Flame className="w-4 h-4 text-[#e5a93b] shrink-0" />
                  <span>Pre-warm Nest cache</span>
                </div>
                <p className="text-xs text-[#a1a1aa]">
                  Pre-crushes your current library in the background using the active compression
                  preset ({settings.nestQuality ?? 'balanced'}) so Nest Hub never waits on video or
                  image transcoding.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {prewarm?.running ? (
                  <button
                    type="button"
                    onClick={() => void handleCancelPrewarm()}
                    className="h-9 px-3.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs font-medium text-amber-300 hover:bg-amber-500/20 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Stop Pre-warm</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={startingPrewarm}
                    onClick={() => void handleStartPrewarm()}
                    className="h-9 px-3.5 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium hover:bg-[#f0bc5c] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>{startingPrewarm ? 'Starting...' : 'Pre-warm Cache Now'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={clearingCache}
                  onClick={() => void handleClearCache()}
                  className="h-9 px-3 rounded-lg border border-[#2a2a2f] bg-[#161619] hover:bg-[#1f1f24] text-xs text-[#d4d4d8] hover:text-[#f4f4f5] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{clearingCache ? 'Clearing...' : 'Clear Cache'}</span>
                </button>
              </div>
            </div>

            {prewarm && (prewarm.running || prewarm.finishedAt) && (
              <div className="rounded-lg border border-[#242429] bg-[#0b0b0d] px-3.5 py-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#e4e4e7]">
                    {prewarm.running
                      ? `Pre-warming: ${prewarm.currentTitle || 'Working...'}`
                      : prewarm.stoppedReason === 'disk_limit'
                      ? 'Pre-warm paused at disk limit'
                      : prewarm.stoppedReason === 'cancelled'
                      ? 'Pre-warm cancelled'
                      : 'Pre-warm complete'}
                  </span>
                  <span className="font-[var(--font-mono)] text-[#a1a1aa] tabular-nums">
                    {prewarm.completed}/{prewarm.total} ({prewarm.generated} new · {prewarm.cached} cached
                    {prewarm.failed > 0 ? ` · ${prewarm.failed} failed` : ''})
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#1c1c21] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      prewarm.stoppedReason === 'disk_limit' ? 'bg-amber-500' : 'bg-[#e5a93b]'
                    }`}
                    style={{ width: `${prewarmPct}%` }}
                  />
                </div>
              </div>
            )}

            <label className="inline-flex items-center gap-2.5 text-xs text-[#d4d4d8] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.nestPrewarmOnUpload ?? false}
                onChange={(e) => void onUpdateSettings({ nestPrewarmOnUpload: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#e5a93b]"
              />
              <span>Automatically pre-warm newly uploaded photos and videos in the background</span>
            </label>
          </div>
        </div>
      </section>
    </div>
  );
};
