import os from 'os';
import { createRequire } from 'module';
import type {
  CastDevice,
  CastDeviceMode,
  CastDeviceRuntimeStatus,
  CastDeviceWithStatus,
  DiscoveredCastDevice,
} from '../shared/types.ts';
import { CastV2Connection, DASHCAST_APP_ID } from './castProtocol.ts';

const require = createRequire(import.meta.url);

interface BonjourServiceRecord {
  name?: string;
  host?: string;
  port?: number;
  addresses?: string[];
  referer?: { address?: string };
  txt?: Record<string, string | undefined>;
}

interface BonjourBrowser {
  stop(): void;
}

interface BonjourInstance {
  find(
    opts: { type: string },
    onUp: (service: BonjourServiceRecord) => void
  ): BonjourBrowser;
  destroy(): void;
}

interface BonjourModule {
  Bonjour?: new () => BonjourInstance;
  default?: new () => BonjourInstance;
}

const bonjourPkg = require('bonjour-service') as BonjourModule | (new () => BonjourInstance);

const CAST_OP_TIMEOUT_MS = 10_000;
const STATUS_OP_TIMEOUT_MS = 5_000;
export const MAX_SAVED_CAST_DEVICES = 24;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPrivateLanIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
  if (octets.some((n) => n < 0 || n > 255)) return false;
  const [a, b] = octets;
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  return false;
}

export function validateCastHost(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Host or IP address is required.' };
  }
  const host = raw.trim().toLowerCase();
  if (!host || host.length > 120) {
    return { ok: false, error: 'Enter a valid local IP address or .local hostname.' };
  }
  if (
    host === 'localhost' ||
    host.startsWith('127.') ||
    host.startsWith('169.254.') ||
    host === '0.0.0.0' ||
    host.includes(':') ||
    host.includes('/') ||
    host.includes(' ')
  ) {
    return {
      ok: false,
      error: 'Cast target must be a private local-network IPv4 address (e.g. 192.168.1.42) or .local hostname.',
    };
  }
  if (isPrivateLanIpv4(host)) {
    return { ok: true, value: host };
  }
  // Allow mDNS .local hostnames or single-label LAN hostnames
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.local)?$/i.test(host)) {
    return { ok: true, value: host };
  }
  return {
    ok: false,
    error: 'Cast target must be a private LAN IPv4 address (192.168.x.x, 10.x.x.x, 172.16-31.x.x) or .local hostname.',
  };
}

export function validateCastPort(raw: unknown, fallback = 8009): number {
  const n = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n) || n < 1024 || n > 65535) return fallback;
  return Math.round(n);
}

export function validateCastAutoReturnMinutes(raw: unknown, fallback = 5): number {
  const n = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(120, Math.round(n)));
}

export function validateHttpUrl(
  raw: unknown,
  opts: { allowEmpty?: boolean; label?: string } = {}
): { ok: true; value: string } | { ok: false; error: string } {
  const label = opts.label || 'URL';
  if (raw === undefined || raw === null || raw === '') {
    return opts.allowEmpty
      ? { ok: true, value: '' }
      : { ok: false, error: `${label} is required.` };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: `${label} must be a valid http:// or https:// URL.` };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return opts.allowEmpty
      ? { ok: true, value: '' }
      : { ok: false, error: `${label} is required.` };
  }
  if (trimmed.length > 512) {
    return { ok: false, error: `${label} is too long (max 512 characters).` };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: `${label} must start with http:// or https://.` };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (hostname.startsWith('169.254.') || hostname === 'metadata.google.internal') {
      return { ok: false, error: `${label} points to a blocked address.` };
    }
    return { ok: true, value: parsed.toString().replace(/\/$/, trimmed.endsWith('/') ? '/' : '') };
  } catch {
    return { ok: false, error: `${label} must be a valid http:// or https:// URL.` };
  }
}

export function sanitizeCastBaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const check = validateHttpUrl(trimmed, { allowEmpty: true, label: 'Folio LAN URL' });
  if (!check.ok || !check.value) return '';
  try {
    const parsed = new URL(check.value);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

export function detectLanBaseUrl(port: number): string {
  const ifaces = os.networkInterfaces();
  let preferredPrivate: string | null = null;
  let fallbackIpv4: string | null = null;

  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue;
    // Skip virtual docker/bridge interfaces if a real LAN interface exists
    const isDockerBridge = /^(docker|br-|veth|virbr|lo)/i.test(name);
    for (const addr of list) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (addr.address.startsWith('169.254.')) continue;
      if (isPrivateLanIpv4(addr.address)) {
        if (!isDockerBridge) {
          preferredPrivate = addr.address;
          break;
        }
        if (!fallbackIpv4) fallbackIpv4 = addr.address;
      } else if (!fallbackIpv4) {
        fallbackIpv4 = addr.address;
      }
    }
    if (preferredPrivate) break;
  }

  const host = preferredPrivate || fallbackIpv4 || '127.0.0.1';
  return `http://${host}:${port}`;
}

export function buildEffectiveFolioUrl(device: CastDevice, effectiveBaseUrl: string): string {
  if (device.folioUrlOverride && device.folioUrlOverride.trim()) {
    return device.folioUrlOverride.trim();
  }
  const cleanBase = effectiveBaseUrl.replace(/\/+$/, '');
  return `${cleanBase}/?mode=nest&kiosk=1`;
}

function defaultRuntimeStatus(): CastDeviceRuntimeStatus {
  return {
    mode: 'unknown',
    appName: null,
    statusText: null,
    returnAt: null,
    lastError: null,
    lastCheckedAt: null,
    busy: false,
  };
}

function getBonjourConstructor(): (new () => BonjourInstance) | null {
  if (typeof bonjourPkg === 'function') return bonjourPkg;
  if (bonjourPkg && typeof bonjourPkg.Bonjour === 'function') return bonjourPkg.Bonjour;
  if (bonjourPkg && typeof bonjourPkg.default === 'function') return bonjourPkg.default;
  return null;
}

export async function discoverCastDevices(
  savedDevices: CastDevice[],
  timeoutMs = 3800
): Promise<{ devices: DiscoveredCastDevice[]; warning?: string }> {
  const BonjourCtor = getBonjourConstructor();
  if (!BonjourCtor) {
    return { devices: [], warning: 'Local network discovery module is unavailable.' };
  }

  const savedKeys = new Set(
    savedDevices.map((d) => `${d.host.toLowerCase()}:${d.port}`)
  );
  const found = new Map<string, DiscoveredCastDevice>();

  let bonjour: BonjourInstance | null = null;
  let browser: BonjourBrowser | null = null;

  try {
    bonjour = new BonjourCtor();
    browser = bonjour.find({ type: 'googlecast' }, (service: BonjourServiceRecord) => {
      try {
        const candidateIps = [
          ...(Array.isArray(service.addresses) ? service.addresses : []),
          service.referer?.address,
        ].filter((ip): ip is string => typeof ip === 'string' && ip.includes('.'));

        const validHost =
          candidateIps.find((ip) => validateCastHost(ip).ok) ||
          (service.host && validateCastHost(service.host).ok ? service.host : null);
        if (!validHost) return;

        const port = validateCastPort(service.port, 8009);
        const key = `${validHost.toLowerCase()}:${port}`;
        const txt = service.txt || {};
        const friendlyName = (txt.fn || service.name || validHost).trim().slice(0, 80);
        const model = (txt.md || 'Google Cast Device').trim().slice(0, 80);
        const id = (txt.id || key).trim().slice(0, 80);

        found.set(key, {
          id,
          name: friendlyName,
          host: validHost,
          port,
          model,
          alreadySaved: savedKeys.has(key),
        });
      } catch {
        // Ignore malformed mDNS records
      }
    });

    await sleep(timeoutMs);
  } catch (err) {
    return {
      devices: Array.from(found.values()),
      warning:
        err instanceof Error
          ? `Network scan unavailable (${err.message}). You can still add your Nest Hub manually by IP.`
          : 'Network scan unavailable. You can add your Nest Hub manually by IP.',
    };
  } finally {
    try {
      browser?.stop();
    } catch {
      // ignore
    }
    try {
      bonjour?.destroy();
    } catch {
      // ignore
    }
  }

  return {
    devices: Array.from(found.values()).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function isTransientCastError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('timed out') ||
    msg.includes('did not respond') ||
    msg.includes('closed the connection') ||
    msg.includes('econnreset') ||
    msg.includes('epipe') ||
    msg.includes('etimedout') ||
    msg.includes('econnrefused')
  );
}

async function withCastConnection<T>(
  host: string,
  port: number,
  timeoutMs: number,
  task: (conn: CastV2Connection) => Promise<T>,
  retries = 0
): Promise<T> {
  let attempt = 0;
  while (true) {
    let conn: CastV2Connection | null = null;
    try {
      conn = await CastV2Connection.connect(host, port, timeoutMs);
      return await task(conn);
    } catch (err) {
      if (attempt < retries && isTransientCastError(err)) {
        attempt += 1;
        await sleep(550);
        continue;
      }
      throw err;
    } finally {
      conn?.close();
    }
  }
}

export async function castUrlToDevice(host: string, port: number, url: string): Promise<void> {
  const hostCheck = validateCastHost(host);
  if (!hostCheck.ok) throw new Error(hostCheck.error);
  const urlCheck = validateHttpUrl(url, { label: 'Cast URL' });
  if (!urlCheck.ok) throw new Error(urlCheck.error);

  // Retry once on transient TLS/timeout errors (Nest Hubs often drop the first handshake waking from sleep)
  await withCastConnection(
    hostCheck.value,
    port,
    CAST_OP_TIMEOUT_MS,
    async (conn) => {
      // Stop any running app first (essential when switching URLs because DashCast force=true replaces the receiver page)
      try {
        const status = await conn.getStatus(4000);
        const apps = Array.isArray(status.applications) ? status.applications : [];
        let stoppedAny = false;
        for (const app of apps) {
          if (app.sessionId && !app.isIdleScreen) {
            await conn.stopSession(app.sessionId, 4000);
            stoppedAny = true;
          }
        }
        if (stoppedAny) {
          await sleep(600);
        }
      } catch {
        // Proceed to launch even if querying status failed
      }

      const session = await conn.launchDashCast(8000);
      await sleep(350);
      await conn.sendDashCastUrl(session.transportId!, urlCheck.value);
      // Allow DashCast receiver to ingest URL before tearing down sender connection
      await sleep(450);
    },
    1
  );
}

export async function stopCastOnDevice(host: string, port: number): Promise<void> {
  const hostCheck = validateCastHost(host);
  if (!hostCheck.ok) throw new Error(hostCheck.error);

  await withCastConnection(
    hostCheck.value,
    port,
    CAST_OP_TIMEOUT_MS,
    async (conn) => {
      const status = await conn.getStatus(4000);
      const apps = Array.isArray(status.applications) ? status.applications : [];
      for (const app of apps) {
        if (app.sessionId && !app.isIdleScreen) {
          await conn.stopSession(app.sessionId, 4000);
        }
      }
      await sleep(200);
    },
    1
  );
}

export async function queryCastDeviceStatus(
  host: string,
  port: number
): Promise<{
  reachable: boolean;
  appId: string | null;
  appName: string | null;
  statusText: string | null;
  isIdle: boolean;
  error: string | null;
}> {
  const hostCheck = validateCastHost(host);
  if (!hostCheck.ok) {
    return {
      reachable: false,
      appId: null,
      appName: null,
      statusText: null,
      isIdle: false,
      error: hostCheck.error,
    };
  }

  try {
    return await withCastConnection(hostCheck.value, port, STATUS_OP_TIMEOUT_MS, async (conn) => {
      const status = await conn.getStatus(STATUS_OP_TIMEOUT_MS);
      const apps = Array.isArray(status.applications) ? status.applications : [];
      const active = apps[0];
      if (!active || active.isIdleScreen) {
        return {
          reachable: true,
          appId: active?.appId || null,
          appName: active?.displayName || null,
          statusText: active?.statusText || null,
          isIdle: true,
          error: null,
        };
      }
      return {
        reachable: true,
        appId: active.appId || null,
        appName: active.displayName || null,
        statusText: active.statusText || null,
        isIdle: false,
        error: null,
      };
    });
  } catch (err) {
    return {
      reachable: false,
      appId: null,
      appName: null,
      statusText: null,
      isIdle: false,
      error: err instanceof Error ? err.message : 'Device unreachable',
    };
  }
}

export class CastManager {
  private runtime = new Map<string, CastDeviceRuntimeStatus>();
  private returnTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private deviceQueues = new Map<string, Promise<unknown>>();
  private getDevices: () => CastDevice[];
  private getEffectiveBaseUrl: () => string;
  private onChange: () => void;

  constructor(opts: {
    getDevices: () => CastDevice[];
    getEffectiveBaseUrl: () => string;
    onChange: () => void;
  }) {
    this.getDevices = opts.getDevices;
    this.getEffectiveBaseUrl = opts.getEffectiveBaseUrl;
    this.onChange = opts.onChange;
  }

  // Serialize Cast operations per device so concurrent webhooks/timers/clicks never race on port 8009
  private enqueueDeviceOp<T>(deviceId: string, op: () => Promise<T>): Promise<T> {
    const prev = this.deviceQueues.get(deviceId) || Promise.resolve();
    const next = prev.catch(() => undefined).then(op);
    const tail = next.finally(() => {
      if (this.deviceQueues.get(deviceId) === tail) {
        this.deviceQueues.delete(deviceId);
      }
    });
    this.deviceQueues.set(deviceId, tail);
    return next;
  }

  private getOrInitRuntime(deviceId: string): CastDeviceRuntimeStatus {
    let entry = this.runtime.get(deviceId);
    if (!entry) {
      entry = defaultRuntimeStatus();
      this.runtime.set(deviceId, entry);
    }
    return entry;
  }

  clearReturnTimer(deviceId: string): void {
    const existing = this.returnTimers.get(deviceId);
    if (existing) {
      clearTimeout(existing);
      this.returnTimers.delete(deviceId);
    }
    const rt = this.runtime.get(deviceId);
    if (rt && rt.returnAt) {
      rt.returnAt = null;
    }
  }

  removeDeviceRuntime(deviceId: string): void {
    this.clearReturnTimer(deviceId);
    this.runtime.delete(deviceId);
    this.deviceQueues.delete(deviceId);
  }

  getDeviceWithStatus(device: CastDevice): CastDeviceWithStatus {
    const rt = this.getOrInitRuntime(device.id);
    return {
      ...device,
      status: { ...rt },
      effectiveFolioUrl: buildEffectiveFolioUrl(device, this.getEffectiveBaseUrl()),
    };
  }

  listDevicesWithStatus(): CastDeviceWithStatus[] {
    return this.getDevices().map((d) => this.getDeviceWithStatus(d));
  }

  resolveDevice(deviceId?: string | null): CastDevice | null {
    const devices = this.getDevices();
    if (devices.length === 0) return null;
    if (deviceId) {
      return devices.find((d) => d.id === deviceId) || null;
    }
    return devices.find((d) => d.isDefault) || devices[0];
  }

  async castFolio(
    deviceId?: string | null,
    options?: { onlyIfDashCastActive?: boolean }
  ): Promise<CastDeviceWithStatus> {
    const initialDevice = this.resolveDevice(deviceId);
    if (!initialDevice) {
      throw new Error('No saved Cast display found. Add a Nest Hub or Chromecast first.');
    }

    return this.enqueueDeviceOp(initialDevice.id, async () => {
      const device = this.resolveDevice(initialDevice.id);
      if (!device) {
        throw new Error('Cast display was removed.');
      }

      const rt = this.getOrInitRuntime(device.id);
      this.clearReturnTimer(device.id);

      // When triggered by an auto-return timer, avoid hijacking the screen if someone opened another app (e.g. YouTube/Spotify)
      if (options?.onlyIfDashCastActive) {
        const probe = await queryCastDeviceStatus(device.host, device.port);
        if (probe.reachable && !probe.isIdle && probe.appId && probe.appId !== DASHCAST_APP_ID) {
          rt.mode = 'other';
          rt.appName = probe.appName || 'Another App';
          rt.statusText = probe.statusText || null;
          rt.returnAt = null;
          rt.lastError = null;
          rt.lastCheckedAt = new Date().toISOString();
          this.onChange();
          return this.getDeviceWithStatus(device);
        }
      }

      const url = buildEffectiveFolioUrl(device, this.getEffectiveBaseUrl());
      rt.busy = true;
      rt.lastError = null;
      this.onChange();

      try {
        await castUrlToDevice(device.host, device.port, url);
        rt.mode = 'folio';
        rt.appName = 'Folio';
        rt.statusText = 'Displaying Folio';
        rt.returnAt = null;
        rt.lastError = null;
        rt.lastCheckedAt = new Date().toISOString();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to cast Folio.';
        rt.mode = 'offline';
        rt.lastError = msg;
        rt.lastCheckedAt = new Date().toISOString();
        throw new Error(msg);
      } finally {
        rt.busy = false;
        this.onChange();
      }

      return this.getDeviceWithStatus(device);
    });
  }

  async castDashboard(
    deviceId?: string | null,
    options?: { returnMinutesOverride?: number; urlOverride?: string }
  ): Promise<CastDeviceWithStatus> {
    const initialDevice = this.resolveDevice(deviceId);
    if (!initialDevice) {
      throw new Error('No saved Cast display found. Add a Nest Hub or Chromecast first.');
    }

    const rawUrl = options?.urlOverride?.trim() || initialDevice.dashboardUrl.trim();
    const urlCheck = validateHttpUrl(rawUrl, { label: 'Home Assistant Dashboard URL' });
    if (!urlCheck.ok) {
      throw new Error(
        initialDevice.dashboardUrl
          ? urlCheck.error
          : `Set a Home Assistant Dashboard URL for "${initialDevice.name}" before casting the dashboard.`
      );
    }

    return this.enqueueDeviceOp(initialDevice.id, async () => {
      const device = this.resolveDevice(initialDevice.id);
      if (!device) {
        throw new Error('Cast display was removed.');
      }

      const rt = this.getOrInitRuntime(device.id);
      this.clearReturnTimer(device.id);
      rt.busy = true;
      rt.lastError = null;
      this.onChange();

      try {
        await castUrlToDevice(device.host, device.port, urlCheck.value);
        rt.mode = 'dashboard';
        rt.appName = 'Dashboard';
        rt.statusText = 'Showing Home Assistant dashboard';
        rt.lastError = null;
        rt.lastCheckedAt = new Date().toISOString();

        const returnMinutes =
          options?.returnMinutesOverride !== undefined
            ? validateCastAutoReturnMinutes(options.returnMinutesOverride, device.autoReturnMinutes)
            : device.autoReturnMinutes;

        if (returnMinutes > 0) {
          const delayMs = returnMinutes * 60_000;
          rt.returnAt = new Date(Date.now() + delayMs).toISOString();
          const targetId = device.id;
          const timer = setTimeout(() => {
            this.returnTimers.delete(targetId);
            void this.castFolio(targetId, { onlyIfDashCastActive: true }).catch((err) => {
              console.warn(
                `Auto-return to Folio failed for display ${targetId}:`,
                err instanceof Error ? err.message : err
              );
            });
          }, delayMs);
          this.returnTimers.set(targetId, timer);
        } else {
          rt.returnAt = null;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to cast dashboard.';
        rt.mode = 'offline';
        rt.returnAt = null;
        rt.lastError = msg;
        rt.lastCheckedAt = new Date().toISOString();
        throw new Error(msg);
      } finally {
        rt.busy = false;
        this.onChange();
      }

      return this.getDeviceWithStatus(device);
    });
  }

  async stopDevice(deviceId?: string | null): Promise<CastDeviceWithStatus> {
    const initialDevice = this.resolveDevice(deviceId);
    if (!initialDevice) {
      throw new Error('No saved Cast display found.');
    }

    return this.enqueueDeviceOp(initialDevice.id, async () => {
      const device = this.resolveDevice(initialDevice.id);
      if (!device) {
        throw new Error('Cast display was removed.');
      }

      const rt = this.getOrInitRuntime(device.id);
      this.clearReturnTimer(device.id);
      rt.busy = true;
      rt.lastError = null;
      this.onChange();

      try {
        await stopCastOnDevice(device.host, device.port);
        rt.mode = 'idle';
        rt.appName = null;
        rt.statusText = 'Idle';
        rt.returnAt = null;
        rt.lastError = null;
        rt.lastCheckedAt = new Date().toISOString();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to stop casting.';
        rt.mode = 'offline';
        rt.lastError = msg;
        rt.lastCheckedAt = new Date().toISOString();
        throw new Error(msg);
      } finally {
        rt.busy = false;
        this.onChange();
      }

      return this.getDeviceWithStatus(device);
    });
  }

  async refreshDeviceStatus(deviceId: string): Promise<CastDeviceWithStatus | null> {
    const device = this.resolveDevice(deviceId);
    if (!device) return null;

    const rt = this.getOrInitRuntime(device.id);
    const prevMode: CastDeviceMode = rt.mode;
    const probe = await queryCastDeviceStatus(device.host, device.port);
    rt.lastCheckedAt = new Date().toISOString();

    if (!probe.reachable) {
      rt.mode = 'offline';
      rt.lastError = probe.error;
      this.onChange();
      return this.getDeviceWithStatus(device);
    }

    rt.lastError = null;
    if (probe.isIdle) {
      rt.mode = 'idle';
      rt.appName = null;
      rt.statusText = 'Idle';
      this.clearReturnTimer(device.id);
    } else if (probe.appId === DASHCAST_APP_ID) {
      // Preserve whether we launched Folio or Dashboard if DashCast is still active
      rt.mode = prevMode === 'dashboard' ? 'dashboard' : 'folio';
      rt.appName = rt.mode === 'dashboard' ? 'Dashboard' : 'Folio';
      rt.statusText = probe.statusText || (rt.mode === 'dashboard' ? 'Showing dashboard' : 'Displaying Folio');
    } else {
      rt.mode = 'other';
      rt.appName = probe.appName || 'Another App';
      rt.statusText = probe.statusText || null;
      this.clearReturnTimer(device.id);
    }

    this.onChange();
    return this.getDeviceWithStatus(device);
  }

  async refreshAllStatuses(): Promise<CastDeviceWithStatus[]> {
    const devices = this.getDevices();
    await Promise.all(devices.map((d) => this.refreshDeviceStatus(d.id)));
    return this.listDevicesWithStatus();
  }
}
