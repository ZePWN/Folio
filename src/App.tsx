/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ManageTabId } from './components/ManagementConsole';
import { SlideshowCanvas } from './components/SlideshowCanvas';
import { api, normalizeAppState, resolveAppUrl } from './lib/api';
import { activateCastKeepAlive, isCastReceiverEnvironment } from './lib/castKeepAlive';
import { DEFAULT_SETTINGS } from './shared/types';
import type {
  AppState,
  CastOverviewResponse,
  DisplaySettings,
  RemoteCommandType,
  WeatherData,
} from './shared/types';

const ManagementConsole = lazy(() =>
  import('./components/ManagementConsole').then((m) => ({ default: m.ManagementConsole }))
);

export type OverlaysSubTabId = 'overlays' | 'kiosk';

function readTabFromHash(): {
  open: boolean;
  tab: ManageTabId;
  overlaysSubTab: OverlaysSubTabId;
} {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (!hash.startsWith('manage')) {
    return { open: false, tab: 'galleries', overlaysSubTab: 'overlays' };
  }
  const [, sub, nested] = hash.split('/');
  const allowed: ManageTabId[] = ['galleries', 'display', 'overlays', 'drive'];
  if (sub && allowed.includes(sub as ManageTabId)) {
    const overlaysSubTab: OverlaysSubTabId =
      sub === 'overlays' && nested === 'kiosk' ? 'kiosk' : 'overlays';
    return { open: true, tab: sub as ManageTabId, overlaysSubTab };
  }
  return { open: true, tab: 'galleries', overlaysSubTab: 'overlays' };
}

function readKioskFromSearch(): boolean {
  const params = new URLSearchParams(window.location.search);
  const val = params.get('kiosk')?.toLowerCase();
  return val === '1' || val === 'true';
}

function readNestFromSearch(): 'force_on' | 'force_off' | 'auto' {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode')?.toLowerCase();
  const nest = params.get('nest')?.toLowerCase();
  if (mode === 'nest' || nest === '1' || nest === 'true') return 'force_on';
  if (mode === 'standard' || nest === '0' || nest === 'false') return 'force_off';
  return 'auto';
}

function detectNestHubDevice(): boolean {
  return isCastReceiverEnvironment();
}

export default function App() {
  const [state, setState] = useState<AppState>({
    photos: [],
    galleries: [],
    schedules: [],
    settings: DEFAULT_SETTINGS,
    connectedDisplays: 0,
    version: 0,
  });
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [kioskMode] = useState<boolean>(() => readKioskFromSearch());
  const [urlNestOverride] = useState<'force_on' | 'force_off' | 'auto'>(() => readNestFromSearch());
  const [detectedNestHub] = useState<boolean>(() => detectNestHubDevice());

  // Management UI is completely removed when kiosk mode is active
  const [managerOpen, setManagerOpen] = useState<boolean>(() =>
    readKioskFromSearch() ? false : readTabFromHash().open
  );
  const [activeTab, setActiveTab] = useState<ManageTabId>(() => readTabFromHash().tab);
  const [overlaysSubTab, setOverlaysSubTab] = useState<OverlaysSubTabId>(
    () => readTabFromHash().overlaysSubTab
  );

  const nestMode =
    urlNestOverride === 'force_on'
      ? true
      : urlNestOverride === 'force_off'
      ? false
      : Boolean(state.settings.nestModeGlobal) ||
        ((state.settings.nestAutoDetect ?? true) && detectedNestHub);

  const [lastCommand, setLastCommand] = useState<{ command: RemoteCommandType; at: number } | null>(
    null
  );
  const [toast, setToast] = useState<{ message: string; tone: 'neutral' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: 'neutral' | 'error' = 'neutral') => {
    setToast({ message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const next = await api.getState();
      setState(next);
      setLoadError(null);
      setLoaded(true);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach Folio server.');
      setLoaded(true);
    }
  }, []);

  const sseInitReceivedRef = useRef(false);

  // Fallback initial fetch ONLY if SSE `init` hasn't arrived within 2.2s (e.g. buffered proxy),
  // avoiding duplicate full-library JSON fetches on every Nest Hub boot.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!sseInitReceivedRef.current) {
        void refreshState();
      }
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [refreshState]);

  // Prevent Nest Hub / Chromecast 10-minute idle timeout when Folio is cast via DashCast
  useEffect(() => {
    if (!loaded) return;
    if (!(state.settings.nestKeepAlive ?? true)) return;
    if (!detectedNestHub && urlNestOverride !== 'force_on') return;
    activateCastKeepAlive();
  }, [loaded, detectedNestHub, urlNestOverride, state.settings.nestKeepAlive]);

  // Live SSE sync with exponential backoff + jitter and immediate recovery when network comes back
  useEffect(() => {
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;
    let attempt = 0;

    const clearReconnect = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const connect = () => {
      if (disposed) return;
      clearReconnect();
      const role = !kioskMode && managerOpen ? 'manager' : 'display';
      source = new EventSource(resolveAppUrl(`/api/events?role=${role}`));

      source.onopen = () => {
        attempt = 0;
      };

      source.addEventListener('init', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as AppState;
          sseInitReceivedRef.current = true;
          attempt = 0;
          setState(normalizeAppState(data));
          setLoaded(true);
          setLoadError(null);
        } catch {
          // ignore malformed payload
        }
      });

      source.addEventListener('settings:updated', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as {
            settings: DisplaySettings;
            version: number;
          };
          setState((prev) => ({
            ...prev,
            settings: data.settings,
            version: data.version,
          }));
        } catch {
          // ignore
        }
      });

      source.addEventListener('library:updated', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as AppState;
          setState(normalizeAppState(data));
        } catch {
          // ignore
        }
      });

      source.addEventListener('presence', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { connectedDisplays: number };
          setState((prev) =>
            prev.connectedDisplays === data.connectedDisplays
              ? prev
              : { ...prev, connectedDisplays: data.connectedDisplays }
          );
        } catch {
          // ignore
        }
      });

      // Forward Cast status updates to CastSwitcherSection without opening a second SSE connection or re-rendering SlideshowCanvas
      source.addEventListener('cast:updated', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as CastOverviewResponse;
          window.dispatchEvent(new CustomEvent<CastOverviewResponse>('folio:cast-updated', { detail: data }));
        } catch {
          // ignore
        }
      });

      source.addEventListener('command', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as {
            command: RemoteCommandType;
            at: number;
          };
          setLastCommand(data);
        } catch {
          // ignore
        }
      });

      source.onerror = () => {
        source?.close();
        source = null;
        if (!disposed) {
          const baseDelay = Math.min(30_000, 1500 * Math.pow(2, Math.min(attempt, 5)));
          const jitter = Math.round(baseDelay * (0.8 + Math.random() * 0.4));
          attempt += 1;
          reconnectTimer = window.setTimeout(connect, jitter);
        }
      };
    };

    const onOnline = () => {
      if (disposed || source) return;
      attempt = 0;
      connect();
    };

    window.addEventListener('online', onOnline);
    connect();
    return () => {
      disposed = true;
      window.removeEventListener('online', onOnline);
      source?.close();
      source = null;
      clearReconnect();
    };
  }, [kioskMode, managerOpen]);

  // Fetch local weather whenever enabled or coordinates/units change (and every 20 mins)
  useEffect(() => {
    if (!state.settings.showWeather) return;
    let active = true;

    const loadWeather = async () => {
      try {
        const data = await api.getWeather(
          state.settings.weatherLat,
          state.settings.weatherLon,
          state.settings.weatherUnit,
          state.settings.weatherCity
        );
        if (active) setWeather(data);
      } catch {
        // Keep last good weather silently on display
      }
    };

    void loadWeather();
    const id = window.setInterval(loadWeather, 20 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [
    state.settings.showWeather,
    state.settings.weatherLat,
    state.settings.weatherLon,
    state.settings.weatherUnit,
    state.settings.weatherCity,
  ]);

  // Keep hash route synced for direct bookmarking (ignored in kiosk mode)
  useEffect(() => {
    if (kioskMode) return;
    const onHashChange = () => {
      const parsed = readTabFromHash();
      setManagerOpen(parsed.open);
      setActiveTab(parsed.tab);
      setOverlaysSubTab(parsed.overlaysSubTab);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [kioskMode]);

  const openManager = useCallback(
    (tab?: string) => {
      if (kioskMode) return;
      const allowed: ManageTabId[] = ['galleries', 'display', 'overlays', 'drive'];
      const [mainPart, subPart] = (tab || '').split('/');
      const nextTab =
        mainPart && allowed.includes(mainPart as ManageTabId)
          ? (mainPart as ManageTabId)
          : 'galleries';
      const nextSub: OverlaysSubTabId =
        nextTab === 'overlays' && subPart === 'kiosk' ? 'kiosk' : 'overlays';
      setActiveTab(nextTab);
      setOverlaysSubTab(nextSub);
      setManagerOpen(true);
      window.location.hash =
        nextTab === 'overlays' && nextSub === 'kiosk'
          ? '#/manage/overlays/kiosk'
          : `#/manage/${nextTab}`;
    },
    [kioskMode]
  );

  const closeManager = useCallback(() => {
    setManagerOpen(false);
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const handleTabChange = useCallback((tab: ManageTabId) => {
    setActiveTab(tab);
    if (tab !== 'overlays') {
      setOverlaysSubTab('overlays');
    }
    window.location.hash = `#/manage/${tab}`;
  }, []);

  const handleOverlaysSubTabChange = useCallback((sub: OverlaysSubTabId) => {
    setOverlaysSubTab(sub);
    window.location.hash = sub === 'kiosk' ? '#/manage/overlays/kiosk' : '#/manage/overlays';
  }, []);

  const handleUpdateSettings = useCallback(
    async (patch: Partial<DisplaySettings>) => {
      // Optimistic update
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
      try {
        const res = await api.updateSettings(patch);
        setState((prev) => ({
          ...prev,
          settings: res.settings,
          version: res.version,
        }));
      } catch (err) {
        await refreshState();
        showToast(err instanceof Error ? err.message : 'Could not update setting.', 'error');
      }
    },
    [refreshState, showToast]
  );

  const handleSendCommand = useCallback(
    async (command: RemoteCommandType) => {
      try {
        await api.sendCommand(command);
        if (command === 'next_spread') showToast('Sent next spread to displays.');
        else if (command === 'swap_panel') showToast('Swapped one panel on displays.');
        else if (command === 'pause') showToast('Displays paused.');
        else if (command === 'resume') showToast('Displays resumed.');
        else if (command === 'reload') showToast('Reload signal sent to displays.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Command failed.', 'error');
      }
    },
    [showToast]
  );

  const handleTogglePause = useCallback(() => {
    void handleUpdateSettings({ paused: !state.settings.paused });
  }, [handleUpdateSettings, state.settings.paused]);

  const handleSelectGallery = useCallback(
    (galleryId: string | null) => {
      if (galleryId === null) {
        void handleUpdateSettings({ playbackMode: 'shuffle_all', activeGalleryId: null });
      } else {
        void handleUpdateSettings({ playbackMode: 'gallery', activeGalleryId: galleryId });
      }
    },
    [handleUpdateSettings]
  );

  if (!loaded) {
    return <div className="fixed inset-0 bg-[#050505]" />;
  }

  if (loadError && state.photos.length === 0) {
    return (
      <div className="fixed inset-0 bg-[#050505] flex flex-col items-center justify-center p-6 text-center gap-4">
        <h1 className="font-[var(--font-display)] text-2xl font-light text-[#f4f4f5]">Folio</h1>
        <p className="text-sm text-[#a1a1aa] max-w-sm">{loadError}</p>
        <button
          onClick={() => void refreshState()}
          className="px-4 py-2 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-sm font-medium hover:bg-[#f0bc5c] cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <>
      <SlideshowCanvas
        state={state}
        weather={weather}
        onOpenManager={openManager}
        onTogglePause={handleTogglePause}
        onSelectGallery={handleSelectGallery}
        lastCommand={lastCommand}
        kioskMode={kioskMode}
        nestMode={nestMode}
        managerOpen={!kioskMode && managerOpen}
      />

      {/* Management UI is completely omitted in kiosk mode and only loaded on demand otherwise */}
      {!kioskMode && managerOpen && (
        <Suspense fallback={<div className="fixed inset-0 z-40 bg-[#0b0b0c]" />}>
          <ManagementConsole
            open={managerOpen}
            activeTab={activeTab}
            overlaysSubTab={overlaysSubTab}
            onTabChange={handleTabChange}
            onOverlaysSubTabChange={handleOverlaysSubTabChange}
            onClose={closeManager}
            state={state}
            weather={weather}
            onUpdateSettings={handleUpdateSettings}
            onSendCommand={handleSendCommand}
            onRefresh={refreshState}
            onToast={showToast}
          />
        </Suspense>
      )}

      {/* Minimal transient toast (not mounted in kiosk mode) */}
      {!kioskMode && toast && (
        <div
          role="status"
          className={`fixed bottom-6 right-6 z-[90] px-4 py-2.5 rounded-lg text-sm shadow-2xl border transition-all ${
            toast.tone === 'error'
              ? 'bg-red-950/95 border-red-800/70 text-red-100'
              : 'bg-[#18181b]/95 border-[#2c2c31] text-[#f4f4f5]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </>
  );
}
