/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ManagementConsole } from './components/ManagementConsole';
import type { ManageTabId } from './components/ManagementConsole';
import { SlideshowCanvas } from './components/SlideshowCanvas';
import { api, normalizeAppState, resolveAppUrl } from './lib/api';
import { DEFAULT_SETTINGS } from './shared/types';
import type { AppState, DisplaySettings, RemoteCommandType, WeatherData } from './shared/types';

function readTabFromHash(): { open: boolean; tab: ManageTabId } {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (!hash.startsWith('manage')) return { open: false, tab: 'galleries' };
  const [, sub] = hash.split('/');
  const allowed: ManageTabId[] = ['galleries', 'display', 'overlays', 'drive'];
  if (sub && allowed.includes(sub as ManageTabId)) {
    return { open: true, tab: sub as ManageTabId };
  }
  return { open: true, tab: 'galleries' };
}

function readKioskFromSearch(): boolean {
  const params = new URLSearchParams(window.location.search);
  const val = params.get('kiosk')?.toLowerCase();
  return val === '1' || val === 'true';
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
  const [managerOpen, setManagerOpen] = useState<boolean>(() => readTabFromHash().open);
  const [activeTab, setActiveTab] = useState<ManageTabId>(() => readTabFromHash().tab);
  const [kioskMode] = useState<boolean>(() => readKioskFromSearch());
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

  // Initial fetch
  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  // Live SSE sync with automatic reconnection
  useEffect(() => {
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const role = managerOpen ? 'manager' : 'display';
      source = new EventSource(resolveAppUrl(`/api/events?role=${role}`));

      source.addEventListener('init', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as AppState;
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
          setState((prev) => ({ ...prev, connectedDisplays: data.connectedDisplays }));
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
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      source?.close();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
    };
  }, [managerOpen]);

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

  // Keep hash route synced for direct bookmarking (e.g., #/manage on a phone)
  useEffect(() => {
    const onHashChange = () => {
      const parsed = readTabFromHash();
      setManagerOpen(parsed.open);
      setActiveTab(parsed.tab);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const openManager = useCallback((tab?: string) => {
    const allowed: ManageTabId[] = ['galleries', 'display', 'overlays', 'drive'];
    const nextTab = tab && allowed.includes(tab as ManageTabId) ? (tab as ManageTabId) : 'galleries';
    setActiveTab(nextTab);
    setManagerOpen(true);
    window.location.hash = `#/manage/${nextTab}`;
  }, []);

  const closeManager = useCallback(() => {
    setManagerOpen(false);
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const handleTabChange = useCallback((tab: ManageTabId) => {
    setActiveTab(tab);
    window.location.hash = `#/manage/${tab}`;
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
      />

      <ManagementConsole
        open={managerOpen}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        onClose={closeManager}
        state={state}
        weather={weather}
        onUpdateSettings={handleUpdateSettings}
        onSendCommand={handleSendCommand}
        onRefresh={refreshState}
        onToast={showToast}
      />

      {/* Minimal transient toast */}
      {toast && (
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
