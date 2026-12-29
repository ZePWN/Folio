import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  LayoutDashboard,
  Loader2,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Square,
  Star,
  Terminal,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { api, resolveAppUrl } from '../../lib/api';
import type {
  CastDeviceWithStatus,
  CastOverviewResponse,
  DiscoveredCastDevice,
  DisplaySettings,
} from '../../shared/types';

interface CastSwitcherSectionProps {
  settings: DisplaySettings;
  onUpdateSettings: (patch: Partial<DisplaySettings>) => Promise<void>;
  onToast: (message: string, tone?: 'neutral' | 'error') => void;
}

const AUTO_RETURN_OPTIONS: Array<{ minutes: number; label: string }> = [
  { minutes: 0, label: 'Off' },
  { minutes: 2, label: '2m' },
  { minutes: 5, label: '5m' },
  { minutes: 8, label: '8m' },
  { minutes: 15, label: '15m' },
  { minutes: 30, label: '30m' },
];

interface DeviceFormDraft {
  name: string;
  host: string;
  port: string;
  model: string;
  dashboardUrl: string;
  folioUrlOverride: string;
  autoReturnMinutes: number;
  isDefault: boolean;
}

const EMPTY_DRAFT: DeviceFormDraft = {
  name: '',
  host: '',
  port: '8009',
  model: '',
  dashboardUrl: '',
  folioUrlOverride: '',
  autoReturnMinutes: 5,
  isDefault: false,
};

function formatCountdown(returnAt: string | null, nowMs: number): string | null {
  if (!returnAt) return null;
  const diffSec = Math.max(0, Math.ceil((new Date(returnAt).getTime() - nowMs) / 1000));
  if (diffSec <= 0) return 'Returning now';
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `Returns in ${mins}:${String(secs).padStart(2, '0')}`;
}

function statusMeta(device: CastDeviceWithStatus, nowMs: number): {
  dotClass: string;
  label: string;
} {
  if (device.status.busy) {
    return { dotClass: 'bg-[#e5a93b] animate-pulse', label: 'Connecting...' };
  }
  switch (device.status.mode) {
    case 'folio':
      return { dotClass: 'bg-emerald-500', label: 'Showing Folio' };
    case 'dashboard': {
      const countdown = formatCountdown(device.status.returnAt, nowMs);
      return {
        dotClass: 'bg-[#e5a93b]',
        label: countdown ? `Showing Dashboard · ${countdown}` : 'Showing Dashboard',
      };
    }
    case 'idle':
      return { dotClass: 'bg-[#52525b]', label: 'Idle' };
    case 'other':
      return {
        dotClass: 'bg-sky-500',
        label: device.status.appName ? `Running ${device.status.appName}` : 'Busy',
      };
    case 'offline':
      return { dotClass: 'bg-red-500', label: 'Unreachable' };
    default:
      return { dotClass: 'bg-[#3f3f46]', label: 'Ready' };
  }
}

export const CastSwitcherSection: React.FC<CastSwitcherSectionProps> = ({
  settings,
  onUpdateSettings,
  onToast,
}) => {
  const [overview, setOverview] = useState<CastOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [scanResults, setScanResults] = useState<DiscoveredCastDevice[] | null>(null);
  const [scanWarning, setScanWarning] = useState<string | null>(null);

  const [baseUrlDraft, setBaseUrlDraft] = useState(settings.castBaseUrl || '');
  const [savingBaseUrl, setSavingBaseUrl] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [addDraft, setAddDraft] = useState<DeviceFormDraft>(EMPTY_DRAFT);
  const [submittingAdd, setSubmittingAdd] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<DeviceFormDraft>(EMPTY_DRAFT);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  const [showWebhooks, setShowWebhooks] = useState(false);
  const [webhookTargetId, setWebhookTargetId] = useState<string>('default');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    setBaseUrlDraft(settings.castBaseUrl || '');
  }, [settings.castBaseUrl]);

  const loadOverview = useCallback(async () => {
    try {
      const data = await api.getCastOverview();
      setOverview(data);
    } catch {
      // Ignore transient fetch failure
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Listen for live cast:updated SSE updates so timers & states stay synced across tabs
  useEffect(() => {
    const source = new EventSource(resolveAppUrl('/api/events?role=manager'));
    const onCastUpdated = (ev: Event) => {
      try {
        const next = JSON.parse((ev as MessageEvent).data) as CastOverviewResponse;
        setOverview(next);
      } catch {
        // ignore malformed payload
      }
    };
    source.addEventListener('cast:updated', onCastUpdated);
    return () => {
      source.removeEventListener('cast:updated', onCastUpdated);
      source.close();
    };
  }, []);

  const hasActiveCountdown = useMemo(
    () => Boolean(overview?.devices.some((d) => Boolean(d.status.returnAt))),
    [overview]
  );

  // Tick every second only when an auto-return countdown is active
  useEffect(() => {
    if (!hasActiveCountdown) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasActiveCountdown]);

  const devices = overview?.devices ?? [];
  const effectiveBaseUrl = overview?.effectiveBaseUrl || 'http://192.168.1.50:3000';
  const detectedBaseUrl = overview?.detectedBaseUrl || '';
  const baseUrlDirty = baseUrlDraft.trim() !== (settings.castBaseUrl || '').trim();
  const baseUrlLooksInternal =
    !settings.castBaseUrl &&
    /^http:\/\/(127\.0\.0\.1|localhost|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(effectiveBaseUrl);

  const copySnippet = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('Could not copy to clipboard.', 'error');
    }
  };

  const handleSaveBaseUrl = async () => {
    setSavingBaseUrl(true);
    try {
      await onUpdateSettings({ castBaseUrl: baseUrlDraft.trim() });
      await loadOverview();
      onToast(
        baseUrlDraft.trim()
          ? 'Saved Folio LAN URL override.'
          : 'Reverted to auto-detected Folio LAN URL.'
      );
    } finally {
      setSavingBaseUrl(false);
    }
  };

  const handleScan = async () => {
    setScanning(true);
    setScanWarning(null);
    try {
      const res = await api.discoverCastDevices();
      setScanResults(res.devices);
      setScanWarning(res.warning || null);
      if (res.devices.length === 0 && !res.warning) {
        onToast('No Google Cast devices responded on this network.');
      } else if (res.devices.length > 0) {
        onToast(`Found ${res.devices.length} Cast ${res.devices.length === 1 ? 'display' : 'displays'}.`);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Network scan failed.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleRefreshStatuses = async () => {
    setRefreshingStatus(true);
    try {
      const next = await api.refreshCastStatuses();
      setOverview(next);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not refresh display status.', 'error');
    } finally {
      setRefreshingStatus(false);
    }
  };

  const handleQuickSaveDiscovered = async (item: DiscoveredCastDevice) => {
    try {
      const res = await api.addCastDevice({
        name: item.name,
        host: item.host,
        port: item.port,
        model: item.model,
        autoReturnMinutes: 5,
      });
      setOverview(res.overview);
      setScanResults((prev) =>
        prev
          ? prev.map((d) =>
              d.host === item.host && d.port === item.port ? { ...d, alreadySaved: true } : d
            )
          : prev
      );
      onToast(`Saved "${item.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save display.', 'error');
    }
  };

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingAdd(true);
    try {
      const res = await api.addCastDevice({
        name: addDraft.name.trim() || addDraft.host.trim(),
        host: addDraft.host.trim(),
        port: Number.parseInt(addDraft.port, 10) || 8009,
        model: addDraft.model.trim() || undefined,
        dashboardUrl: addDraft.dashboardUrl.trim(),
        folioUrlOverride: addDraft.folioUrlOverride.trim(),
        autoReturnMinutes: addDraft.autoReturnMinutes,
        isDefault: addDraft.isDefault,
      });
      setOverview(res.overview);
      setAddDraft(EMPTY_DRAFT);
      setShowAddForm(false);
      onToast(`Added "${res.device.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add Cast display.', 'error');
    } finally {
      setSubmittingAdd(false);
    }
  };

  const openEditor = (device: CastDeviceWithStatus) => {
    if (editingId === device.id) {
      setEditingId(null);
      setConfirmDeleteId(null);
      return;
    }
    setEditingId(device.id);
    setConfirmDeleteId(null);
    setEditDraft({
      name: device.name,
      host: device.host,
      port: String(device.port),
      model: device.model || '',
      dashboardUrl: device.dashboardUrl || '',
      folioUrlOverride: device.folioUrlOverride || '',
      autoReturnMinutes: device.autoReturnMinutes,
      isDefault: device.isDefault,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent, deviceId: string) => {
    e.preventDefault();
    setSavingEdit(true);
    try {
      const res = await api.updateCastDevice(deviceId, {
        name: editDraft.name.trim(),
        host: editDraft.host.trim(),
        port: Number.parseInt(editDraft.port, 10) || 8009,
        model: editDraft.model.trim(),
        dashboardUrl: editDraft.dashboardUrl.trim(),
        folioUrlOverride: editDraft.folioUrlOverride.trim(),
        autoReturnMinutes: editDraft.autoReturnMinutes,
        isDefault: editDraft.isDefault,
      });
      setOverview(res.overview);
      setEditingId(null);
      onToast(`Updated "${res.device.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update display.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteDevice = async (device: CastDeviceWithStatus) => {
    try {
      const res = await api.deleteCastDevice(device.id);
      setOverview(res.overview);
      setEditingId(null);
      setConfirmDeleteId(null);
      onToast(`Removed "${device.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove display.', 'error');
    }
  };

  const handleCastFolio = async (device: CastDeviceWithStatus) => {
    setActingId(device.id);
    try {
      const res = await api.castFolioToDevice(device.id);
      setOverview(res.overview);
      onToast(`Casting Folio to ${device.name}.`);
    } catch (err) {
      await loadOverview();
      onToast(err instanceof Error ? err.message : 'Failed to cast Folio.', 'error');
    } finally {
      setActingId(null);
    }
  };

  const handleCastDashboard = async (device: CastDeviceWithStatus) => {
    if (!device.dashboardUrl.trim()) {
      openEditor(device);
      onToast(`Add a Home Assistant Dashboard URL for ${device.name} first.`, 'error');
      return;
    }
    setActingId(device.id);
    try {
      const res = await api.castDashboardToDevice(device.id);
      setOverview(res.overview);
      onToast(
        device.autoReturnMinutes > 0
          ? `Casting dashboard to ${device.name} (returning to Folio in ${device.autoReturnMinutes}m).`
          : `Casting dashboard to ${device.name}.`
      );
    } catch (err) {
      await loadOverview();
      onToast(err instanceof Error ? err.message : 'Failed to cast dashboard.', 'error');
    } finally {
      setActingId(null);
    }
  };

  const handleStopCast = async (device: CastDeviceWithStatus) => {
    setActingId(device.id);
    try {
      const res = await api.stopCastOnDevice(device.id);
      setOverview(res.overview);
      onToast(`Stopped casting on ${device.name}.`);
    } catch (err) {
      await loadOverview();
      onToast(err instanceof Error ? err.message : 'Failed to stop casting.', 'error');
    } finally {
      setActingId(null);
    }
  };

  const webhookEndpoints = useMemo(() => {
    const cleanBase = effectiveBaseUrl.replace(/\/+$/, '');
    if (webhookTargetId === 'default' || !devices.some((d) => d.id === webhookTargetId)) {
      return {
        folio: `${cleanBase}/api/cast/folio`,
        dashboard: `${cleanBase}/api/cast/dashboard`,
        stop: `${cleanBase}/api/cast/stop`,
      };
    }
    const id = encodeURIComponent(webhookTargetId);
    return {
      folio: `${cleanBase}/api/cast/devices/${id}/folio`,
      dashboard: `${cleanBase}/api/cast/devices/${id}/dashboard`,
      stop: `${cleanBase}/api/cast/devices/${id}/stop`,
    };
  }, [effectiveBaseUrl, webhookTargetId, devices]);

  const haRestCommandYaml = useMemo(
    () =>
      `rest_command:\n  folio_cast_folio:\n    url: "${webhookEndpoints.folio}"\n    method: POST\n  folio_cast_dashboard:\n    url: "${webhookEndpoints.dashboard}"\n    method: POST\n  folio_cast_stop:\n    url: "${webhookEndpoints.stop}"\n    method: POST`,
    [webhookEndpoints]
  );

  const haTrustedNetworksYaml = useMemo(
    () =>
      `homeassistant:\n  auth_providers:\n    - type: homeassistant\n    - type: trusted_networks\n      trusted_networks:\n        - 192.168.1.0/24  # Replace with your Nest Hub IP or subnet\n      allow_bypass_login: true`,
    []
  );

  return (
    <section className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2">
            <Tv className="w-4 h-4 text-[#e5a93b]" />
            <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
              Direct Cast &amp; Dashboard Switcher
            </h2>
          </div>
          <p className="text-sm text-[#a1a1aa] mt-1 leading-relaxed">
            Cast Folio or your Home Assistant dashboard straight to Google Nest Hub and Chromecast
            displays without CATT or Home Assistant Cast. Folio suppresses the 10-minute Cast
            timeout automatically and returns from dashboards back to your gallery on a timer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={scanning}
            onClick={() => void handleScan()}
            className="h-9 px-3.5 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium hover:bg-[#f0bc5c] inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {scanning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Radio className="w-3.5 h-3.5" />
            )}
            <span>{scanning ? 'Scanning LAN...' : 'Scan Local Network'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="h-9 px-3 rounded-lg bg-[#161619] border border-[#2a2a2f] text-xs text-[#f4f4f5] hover:bg-[#1f1f24] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showAddForm ? 'Close' : 'Add Manually'}</span>
          </button>

          {devices.length > 0 && (
            <button
              type="button"
              disabled={refreshingStatus}
              onClick={() => void handleRefreshStatuses()}
              title="Query live receiver status from saved displays"
              className="h-9 px-3 rounded-lg bg-[#161619] border border-[#2a2a2f] text-xs text-[#d4d4d8] hover:text-[#f4f4f5] hover:bg-[#1f1f24] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? 'animate-spin' : ''}`} />
              <span>Check Status</span>
            </button>
          )}
        </div>
      </div>

      {/* Folio LAN Address bar */}
      <div className="rounded-xl border border-[#222226] bg-[#111113] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-medium uppercase tracking-wider text-[#d4d4d8]">
              Folio LAN Address for Cast Displays
            </h3>
            <p className="text-xs text-[#8e8e96] mt-0.5">
              Nest Hubs connect to Folio directly over your local network. Override this if Folio
              runs behind Docker bridge networking or a reverse proxy.
            </p>
          </div>
          {detectedBaseUrl && (
            <span className="font-[var(--font-mono)] text-[11px] text-[#71717a] tabular-nums">
              Auto: {detectedBaseUrl}
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <input
            type="url"
            value={baseUrlDraft}
            onChange={(e) => setBaseUrlDraft(e.target.value)}
            placeholder={detectedBaseUrl || 'http://192.168.1.50:3000'}
            className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#08080a] border border-[#242429] text-xs font-[var(--font-mono)] text-[#f4f4f5] placeholder:text-[#52525b] focus:outline-none focus:border-[#e5a93b]"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!baseUrlDirty || savingBaseUrl}
              onClick={() => void handleSaveBaseUrl()}
              className="h-9 px-3 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium hover:bg-[#f0bc5c] disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              {savingBaseUrl ? 'Saving...' : 'Save URL'}
            </button>
            {settings.castBaseUrl && (
              <button
                type="button"
                disabled={savingBaseUrl}
                onClick={() => {
                  setBaseUrlDraft('');
                  void onUpdateSettings({ castBaseUrl: '' }).then(loadOverview);
                }}
                className="h-9 px-3 rounded-lg bg-[#161619] border border-[#2a2a2f] text-xs text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer whitespace-nowrap"
              >
                Use Auto
              </button>
            )}
          </div>
        </div>

        {baseUrlLooksInternal && (
          <p className="text-xs text-amber-400/90">
            Auto-detected address (<span className="font-[var(--font-mono)]">{effectiveBaseUrl}</span>)
            looks container-internal. Enter your Home Assistant or server LAN IP (for example{' '}
            <span className="font-[var(--font-mono)]">http://192.168.1.50:3000</span>) so your Nest
            Hub can reach Folio.
          </p>
        )}
      </div>

      {/* Discovery results drawer */}
      {scanResults !== null && (
        <div className="rounded-xl border border-[#2a2a2f] bg-[#111113] overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#1e1e22]">
            <div className="flex items-center gap-2 text-xs font-medium text-[#f4f4f5]">
              <Radio className="w-3.5 h-3.5 text-[#e5a93b]" />
              <span>
                Discovered on Local Network ({scanResults.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setScanResults(null);
                setScanWarning(null);
              }}
              className="text-xs text-[#8e8e96] hover:text-[#f4f4f5] cursor-pointer"
            >
              Dismiss
            </button>
          </div>

          {scanWarning && (
            <div className="px-4 py-2.5 text-xs text-amber-300 border-b border-[#1e1e22] bg-amber-500/5">
              {scanWarning}
            </div>
          )}

          {scanResults.length === 0 ? (
            <div className="px-4 py-5 text-xs text-[#a1a1aa] space-y-2">
              <p>
                No Google Cast receivers answered the local network scan. Auto-discovery requires
                host networking (enabled by default in the Home Assistant app, or{' '}
                <code className="font-[var(--font-mono)] text-[#e5a93b]">network_mode: host</code>{' '}
                in Docker) and being on the same subnet as your Nest Hub.
              </p>
              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="text-[#e5a93b] hover:underline font-medium cursor-pointer"
              >
                Add your Nest Hub by IP address instead
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#1e1e22]">
              {scanResults.map((item) => (
                <div
                  key={`${item.host}:${item.port}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#f4f4f5] truncate">{item.name}</div>
                    <div className="text-xs font-[var(--font-mono)] text-[#8e8e96] tabular-nums">
                      {item.host}:{item.port} · {item.model}
                    </div>
                  </div>
                  {item.alreadySaved ? (
                    <span className="inline-flex items-center gap-1 text-xs text-emerald-400 whitespace-nowrap">
                      <Check className="w-3.5 h-3.5" />
                      Saved
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleQuickSaveDiscovered(item)}
                      className="h-8 px-3 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium hover:bg-[#f0bc5c] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Save Display
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Manual Add Form */}
      {showAddForm && (
        <form
          onSubmit={(e) => void handleAddManual(e)}
          className="rounded-xl border border-[#2a2a2f] bg-[#111113] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-[#f4f4f5]">Add Cast Display</h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-[#8e8e96] hover:text-[#f4f4f5] cursor-pointer"
              aria-label="Close add display form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs text-[#a1a1aa]">Display Name</span>
              <input
                type="text"
                required
                value={addDraft.name}
                onChange={(e) => setAddDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="Kitchen Nest Hub"
                className="w-full h-9 px-3 rounded-lg bg-[#08080a] border border-[#242429] text-xs text-[#f4f4f5] placeholder:text-[#52525b] focus:outline-none focus:border-[#e5a93b]"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs text-[#a1a1aa]">Local IP or .local Host</span>
              <input
                type="text"
                required
                value={addDraft.host}
                onChange={(e) => setAddDraft((d) => ({ ...d, host: e.target.value }))}
                placeholder="192.168.1.42"
                className="w-full h-9 px-3 rounded-lg bg-[#08080a] border border-[#242429] text-xs font-[var(--font-mono)] text-[#f4f4f5] placeholder:text-[#52525b] focus:outline-none focus:border-[#e5a93b]"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs text-[#a1a1aa]">Cast Port</span>
              <input
                type="number"
                min={1024}
                max={65535}
                value={addDraft.port}
                onChange={(e) => setAddDraft((d) => ({ ...d, port: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg bg-[#08080a] border border-[#242429] text-xs font-[var(--font-mono)] text-[#f4f4f5] tabular-nums focus:outline-none focus:border-[#e5a93b]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs text-[#a1a1aa]">
                Home Assistant Dashboard URL <span className="text-[#71717a]">(optional)</span>
              </span>
              <input
                type="url"
                value={addDraft.dashboardUrl}
                onChange={(e) => setAddDraft((d) => ({ ...d, dashboardUrl: e.target.value }))}
                placeholder="http://homeassistant.local:8123/lovelace/kitchen"
                className="w-full h-9 px-3 rounded-lg bg-[#08080a] border border-[#242429] text-xs font-[var(--font-mono)] text-[#f4f4f5] placeholder:text-[#52525b] focus:outline-none focus:border-[#e5a93b]"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs text-[#a1a1aa] block">
                Auto-Return from Dashboard to Folio
              </span>
              <div className="flex flex-wrap gap-1.5">
                {AUTO_RETURN_OPTIONS.map((opt) => {
                  const active = addDraft.autoReturnMinutes === opt.minutes;
                  return (
                    <button
                      key={opt.minutes}
                      type="button"
                      onClick={() =>
                        setAddDraft((d) => ({ ...d, autoReturnMinutes: opt.minutes }))
                      }
                      className={`h-9 px-3 rounded-lg text-xs border transition-colors cursor-pointer ${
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1e1e22]">
            <label className="inline-flex items-center gap-2 text-xs text-[#d4d4d8] cursor-pointer">
              <input
                type="checkbox"
                checked={addDraft.isDefault}
                onChange={(e) => setAddDraft((d) => ({ ...d, isDefault: e.target.checked }))}
                className="h-3.5 w-3.5 accent-[#e5a93b]"
              />
              <span>Set as default display for shorthand webhooks</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="h-9 px-3 rounded-lg bg-[#161619] border border-[#2a2a2f] text-xs text-[#d4d4d8] hover:text-[#f4f4f5] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingAdd}
                className="h-9 px-4 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium hover:bg-[#f0bc5c] disabled:opacity-50 cursor-pointer"
              >
                {submittingAdd ? 'Saving...' : 'Save Display'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Saved Displays List */}
      <div className="rounded-xl border border-[#222226] bg-[#111113] overflow-hidden">
        {loading ? (
          <div className="p-6 text-xs text-[#8e8e96] flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#e5a93b]" />
            <span>Loading saved Cast displays...</span>
          </div>
        ) : devices.length === 0 ? (
          <div className="px-6 py-8 text-center space-y-3">
            <div className="text-sm font-medium text-[#f4f4f5]">No Cast displays saved yet</div>
            <p className="text-xs text-[#8e8e96] max-w-md mx-auto leading-relaxed">
              Scan your local network to discover Nest Hubs and Chromecasts automatically, or add a
              display manually using its local IP address.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                disabled={scanning}
                onClick={() => void handleScan()}
                className="h-9 px-3.5 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium hover:bg-[#f0bc5c] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Scan Local Network</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="h-9 px-3.5 rounded-lg bg-[#161619] border border-[#2a2a2f] text-xs text-[#f4f4f5] hover:bg-[#1f1f24] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Device Manually</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#1e1e22]">
            {devices.map((device) => {
              const meta = statusMeta(device, nowMs);
              const isBusy = device.status.busy || actingId === device.id;
              const isEditing = editingId === device.id;
              const hasDashboard = Boolean(device.dashboardUrl.trim());

              return (
                <div key={device.id} className="transition-colors">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-5 py-4 hover:bg-[#141417]">
                    {/* Left: Device identity & clean inline monospace metadata */}
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-medium text-[#f4f4f5] truncate">
                          {device.name}
                        </span>
                        {device.isDefault && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#e5a93b] shrink-0">
                            <Star className="w-3 h-3 fill-current" />
                            Default
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-[var(--font-mono)] text-[#8e8e96] tabular-nums pl-4.5">
                        <span>
                          {device.host}:{device.port}
                        </span>
                        {device.model && (
                          <>
                            <span className="text-[#3f3f46]">·</span>
                            <span>{device.model}</span>
                          </>
                        )}
                        <span className="text-[#3f3f46]">·</span>
                        <span
                          className={
                            device.status.mode === 'folio'
                              ? 'text-emerald-400'
                              : device.status.mode === 'dashboard'
                              ? 'text-[#e5a93b]'
                              : device.status.mode === 'offline'
                              ? 'text-red-400'
                              : 'text-[#a1a1aa]'
                          }
                        >
                          {meta.label}
                        </span>
                        {device.autoReturnMinutes > 0 && device.status.mode !== 'dashboard' && (
                          <>
                            <span className="text-[#3f3f46]">·</span>
                            <span className="text-[#71717a]">
                              Auto-return {device.autoReturnMinutes}m
                            </span>
                          </>
                        )}
                      </div>

                      {device.status.lastError && (
                        <p className="text-xs text-red-400/90 pl-4.5 truncate">
                          {device.status.lastError}
                        </p>
                      )}
                    </div>

                    {/* Right: Per-device switcher controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0 pl-4.5 lg:pl-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCastFolio(device)}
                        className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                          device.status.mode === 'folio'
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25'
                            : 'bg-[#e5a93b] text-[#0b0b0c] hover:bg-[#f0bc5c]'
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>Cast Folio</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCastDashboard(device)}
                        title={
                          hasDashboard
                            ? `Cast ${device.dashboardUrl}`
                            : 'Configure a Home Assistant Dashboard URL in Edit first'
                        }
                        className={`h-8 px-3 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                          device.status.mode === 'dashboard'
                            ? 'bg-[#e5a93b]/15 text-[#e5a93b] border-[#e5a93b]/50 hover:bg-[#e5a93b]/25'
                            : hasDashboard
                            ? 'bg-[#161619] border-[#2a2a2f] text-[#f4f4f5] hover:bg-[#1f1f24]'
                            : 'bg-[#131316] border-[#222226] text-[#71717a] hover:text-[#a1a1aa]'
                        }`}
                      >
                        <LayoutDashboard className="w-3.5 h-3.5" />
                        <span>Cast Dashboard</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStopCast(device)}
                        title="Stop active Cast session"
                        className="h-8 px-2.5 rounded-lg bg-[#161619] border border-[#2a2a2f] text-xs text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#1f1f24] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <Square className="w-3 h-3" />
                        <span>Stop</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditor(device)}
                        aria-label={`Edit ${device.name}`}
                        title="Configure display URLs and timer"
                        className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                          isEditing
                            ? 'bg-[#e5a93b]/15 border-[#e5a93b]/50 text-[#e5a93b]'
                            : 'bg-[#161619] border-[#2a2a2f] text-[#a1a1aa] hover:text-[#f4f4f5]'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Expandable inline edit panel */}
                  {isEditing && (
                    <form
                      onSubmit={(e) => void handleSaveEdit(e, device.id)}
                      className="px-5 py-4 bg-[#0d0d10] border-t border-[#1e1e22] space-y-4"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <label className="space-y-1.5">
                          <span className="text-xs text-[#a1a1aa]">Display Name</span>
                          <input
                            type="text"
                            required
                            value={editDraft.name}
                            onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))}
                            className="w-full h-9 px-3 rounded-lg bg-[#08080a] border border-[#242429] text-xs text-[#f4f4f5] focus:outline-none focus:border-[#e5a93b]"
                          />
                        </label>

                        <label className="space-y-1.5">
                          <span className="text-xs text-[#a1a1aa]">Local IP or .local Host</span>
                          <input
                            type="text"
                            required
                            value={editDraft.host}
                            onChange={(e) => setEditDraft((d) => ({ ...d, host: e.target.value }))}
                            className="w-full h-9 px-3 rounded-lg bg-[#08080a] border border-[#242429] text-xs font-[var(--font-mono)] text-[#f4f4f5] focus:outline-none focus:border-[#e5a93b]"
                          />
                        </label>

                        <label className="space-y-1.5">
                          <span className="text-xs text-[#a1a1aa]">Cast Port</span>
                          <input
                            type="number"
                            min={1024}
                            max={65535}
                            value={editDraft.port}
                            onChange={(e) => setEditDraft((d) => ({ ...d, port: e.target.value }))}
                            className="w-full h-9 px-3 rounded-lg bg-[#08080a] border border-[#242429] text-xs font-[var(--font-mono)] text-[#f4f4f5] tabular-nums focus:outline-none focus:border-[#e5a93b]"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <label className="space-y-1.5">
                          <span className="text-xs text-[#a1a1aa]">
                            Home Assistant Dashboard URL
                          </span>
                          <input
                            type="url"
                            value={editDraft.dashboardUrl}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, dashboardUrl: e.target.value }))
                            }
                            placeholder="http://homeassistant.local:8123/lovelace/default_view"
                            className="w-full h-9 px-3 rounded-lg bg-[#08080a] border border-[#242429] text-xs font-[var(--font-mono)] text-[#f4f4f5] placeholder:text-[#52525b] focus:outline-none focus:border-[#e5a93b]"
                          />
                        </label>

                        <label className="space-y-1.5">
                          <span className="text-xs text-[#a1a1aa]">
                            Custom Folio URL Override{' '}
                            <span className="text-[#71717a]">(optional)</span>
                          </span>
                          <input
                            type="url"
                            value={editDraft.folioUrlOverride}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, folioUrlOverride: e.target.value }))
                            }
                            placeholder={device.effectiveFolioUrl}
                            className="w-full h-9 px-3 rounded-lg bg-[#08080a] border border-[#242429] text-xs font-[var(--font-mono)] text-[#f4f4f5] placeholder:text-[#52525b] focus:outline-none focus:border-[#e5a93b]"
                          />
                        </label>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1.5">
                          <span className="text-xs text-[#a1a1aa] block">
                            Auto-Return from Dashboard to Folio
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {AUTO_RETURN_OPTIONS.map((opt) => {
                              const active = editDraft.autoReturnMinutes === opt.minutes;
                              return (
                                <button
                                  key={opt.minutes}
                                  type="button"
                                  onClick={() =>
                                    setEditDraft((d) => ({ ...d, autoReturnMinutes: opt.minutes }))
                                  }
                                  className={`h-8 px-2.5 rounded-lg text-xs border transition-colors cursor-pointer ${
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

                        <label className="inline-flex items-center gap-2 text-xs text-[#d4d4d8] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editDraft.isDefault}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, isDefault: e.target.checked }))
                            }
                            className="h-3.5 w-3.5 accent-[#e5a93b]"
                          />
                          <span>Default display for shorthand webhooks</span>
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#1e1e22]">
                        {confirmDeleteId === device.id ? (
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-red-300">Remove this display?</span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteDevice(device)}
                              className="h-8 px-2.5 rounded-lg bg-red-600 text-white font-medium hover:bg-red-500 cursor-pointer"
                            >
                              Confirm Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-8 px-2.5 rounded-lg bg-[#161619] border border-[#2a2a2f] text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(device.id)}
                            className="h-8 px-2.5 rounded-lg text-xs text-red-400 hover:bg-red-500/10 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove Display</span>
                          </button>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setConfirmDeleteId(null);
                            }}
                            className="h-8 px-3 rounded-lg bg-[#161619] border border-[#2a2a2f] text-xs text-[#d4d4d8] hover:text-[#f4f4f5] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingEdit}
                            className="h-8 px-3.5 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium hover:bg-[#f0bc5c] disabled:opacity-50 cursor-pointer"
                          >
                            {savingEdit ? 'Saving...' : 'Save Changes'}
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Collapsible Home Assistant Automations & Webhooks helper */}
      <div className="rounded-xl border border-[#222226] bg-[#111113] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowWebhooks((prev) => !prev)}
          className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#141417] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Terminal className="w-4 h-4 text-[#e5a93b] shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-medium text-[#f4f4f5]">
                Home Assistant Automations &amp; Webhooks
              </div>
              <div className="text-xs text-[#8e8e96] truncate">
                Trigger Cast Folio, Cast Dashboard, or Stop from motion sensors, buttons, or scenes.
              </div>
            </div>
          </div>
          {showWebhooks ? (
            <ChevronUp className="w-4 h-4 text-[#8e8e96] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#8e8e96] shrink-0" />
          )}
        </button>

        {showWebhooks && (
          <div className="px-4 pb-5 pt-2 border-t border-[#1e1e22] space-y-5">
            {devices.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[#a1a1aa]">Generate snippets for display:</span>
                <select
                  value={webhookTargetId}
                  onChange={(e) => setWebhookTargetId(e.target.value)}
                  className="h-8 px-2.5 rounded-lg bg-[#08080a] border border-[#242429] text-xs text-[#f4f4f5] focus:outline-none focus:border-[#e5a93b]"
                >
                  <option value="default">Default Display (shorthand endpoints)</option>
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.host})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Home Assistant rest_command YAML */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#d4d4d8]">
                  Home Assistant <code className="font-[var(--font-mono)] text-[#e5a93b]">configuration.yaml</code>
                </span>
                <button
                  type="button"
                  onClick={() => void copySnippet('rest_yaml', haRestCommandYaml)}
                  className="h-7 px-2.5 rounded-md bg-[#161619] border border-[#2a2a2f] text-[11px] text-[#d4d4d8] hover:text-[#f4f4f5] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'rest_yaml' ? (
                    <>
                      <Check className="w-3 h-3 text-[#e5a93b]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy YAML
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-[#08080a] border border-[#1d1d21] font-[var(--font-mono)] text-[11px] text-[#d4d4d8] overflow-x-auto leading-relaxed">
                {haRestCommandYaml}
              </pre>
            </div>

            {/* Passwordless HA dashboard note */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#d4d4d8]">
                  Passwordless Home Assistant Dashboard Tip
                </span>
                <button
                  type="button"
                  onClick={() => void copySnippet('trusted_yaml', haTrustedNetworksYaml)}
                  className="h-7 px-2.5 rounded-md bg-[#161619] border border-[#2a2a2f] text-[11px] text-[#d4d4d8] hover:text-[#f4f4f5] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'trusted_yaml' ? (
                    <>
                      <Check className="w-3 h-3 text-[#e5a93b]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy Snippet
                    </>
                  )}
                </button>
              </div>
              <p className="text-xs text-[#8e8e96] leading-relaxed">
                When casting a Home Assistant dashboard URL via DashCast, Home Assistant asks for a
                login unless your Nest Hub&apos;s IP is listed under{' '}
                <code className="font-[var(--font-mono)] text-[#d4d4d8]">trusted_networks</code>:
              </p>
              <pre className="p-3 rounded-lg bg-[#08080a] border border-[#1d1d21] font-[var(--font-mono)] text-[11px] text-[#a1a1aa] overflow-x-auto leading-relaxed">
                {haTrustedNetworksYaml}
              </pre>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
