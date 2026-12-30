export type PhotoSource = 'sample' | 'upload' | 'drive';
export type MediaType = 'image' | 'video';

export interface PhotoExif {
  camera?: string;
  lens?: string;
  focalLength?: string;
  aperture?: string;
  shutterSpeed?: string;
  iso?: string;
  dateTaken?: string;
  location?: string;
}

export interface FocalPoint {
  x: number; // 0..100 percentage from left
  y: number; // 0..100 percentage from top
}

export interface PhotoItem {
  id: string;
  filename: string;
  title: string;
  url: string;
  mediaType?: MediaType;
  posterUrl?: string;
  durationSec?: number;
  width: number;
  height: number;
  aspectRatio: number;
  sizeBytes: number;
  source: PhotoSource;
  galleryIds: string[];
  uploadedAt: string;
  exif?: PhotoExif;
  focalPoint?: FocalPoint;
}

export interface Gallery {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  coverPhotoId?: string | null;
}

export interface ScheduleRule {
  id: string;
  galleryId: string;
  label: string;
  daysOfWeek: number[]; // 0 = Sun, 1 = Mon ... 6 = Sat
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
  enabled: boolean;
}

export type PlaybackMode = 'shuffle_all' | 'gallery' | 'schedule';
export type TransitionMode = 'single' | 'spread' | 'mixed';
export type TransitionStyle = 'slide_fade' | 'crossfade' | 'drift';
export type AspectRatioMode = 'relaxed' | 'balanced' | 'strict';
export type VideoPlaybackMode = 'loop_until_swap' | 'play_once_and_swap';
export type OverlayCorner = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';
export type MetadataPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';
export type MetadataStyle = 'hairline' | 'editorial' | 'technical' | 'minimal_caps';
export type MetadataLayout = 'inline' | 'stacked';
export type MetadataField = 'title' | 'gallery' | 'camera' | 'exposure' | 'date';
export type NestQualityPreset = 'ultra_light' | 'balanced' | 'crisp';
export type NestVideoMode = 'crushed' | 'poster_only';

export interface DisplaySettings {
  // Playback & layout
  playbackMode: PlaybackMode;
  activeGalleryId: string | null;
  paused: boolean;
  panelIntervalSec: number;
  spreadIntervalSec: number;
  transitionMode: TransitionMode;
  transitionStyle: TransitionStyle;
  transitionDurationMs: number;
  kenBurns: boolean;
  kenBurnsIntensity: number; // 0..100
  videoSoundEnabled: boolean;
  videoPlaybackMode: VideoPlaybackMode;
  maxPanels: number;
  gutterPx: number;
  radiusPx: number;
  aspectRatioMatch: boolean;
  aspectRatioMode: AspectRatioMode;

  // Clock & date overlay
  showClock: boolean;
  clock24h: boolean;
  showDate: boolean;
  clockPosition: OverlayCorner;

  // Weather overlay
  showWeather: boolean;
  weatherUnit: 'C' | 'F';
  weatherCity: string;
  weatherLat: number;
  weatherLon: number;
  weatherPosition: OverlayCorner;

  // Photo metadata & EXIF overlay (displayed per image)
  showMetadata: boolean;
  metadataPosition: MetadataPosition;
  metadataStyle: MetadataStyle;
  metadataLayout: MetadataLayout;
  metadataFields: MetadataField[];
  showCornerSettings: boolean;

  // Display care
  nightDimEnabled: boolean;
  nightDimStart: string;
  nightDimEnd: string;
  nightDimOpacity: number;
  pixelShiftEnabled: boolean;
  pixelShiftIntervalSec: number;

  // Nest Hub, Kiosk & Low-Memory Cast Mode
  nestModeGlobal: boolean;
  nestAutoDetect: boolean;
  nestKeepAlive: boolean;
  nestQuality: NestQualityPreset;
  nestMaxPanels: number;
  nestVideosMode: NestVideoMode;
  nestStripAudio: boolean;
  nestKenBurns: boolean;
  nestSimpleTransitions: boolean;
  nestCacheMaxMb: number; // 0 = unlimited, otherwise 50..4096 MB
  nestPrewarmOnUpload: boolean;
  kioskHideControlBar: boolean;
  kioskDisableSwipes: boolean;
  kioskDisableBackdropBlur: boolean;
  kioskPauseWhenHidden: boolean;
  kioskAutoRefreshHours: number; // 0 = off, 1..24 hours
  castBaseUrl: string; // Optional override for Folio's LAN base URL when casting
}

export type CastDeviceMode = 'folio' | 'dashboard' | 'idle' | 'other' | 'offline' | 'unknown';

export interface CastDevice {
  id: string;
  name: string;
  host: string;
  port: number;
  model?: string;
  dashboardUrl: string;
  folioUrlOverride: string;
  autoReturnMinutes: number; // 0 = off, 1..120 minutes
  isDefault: boolean;
  createdAt: string;
}

export interface CastDeviceRuntimeStatus {
  mode: CastDeviceMode;
  appName: string | null;
  statusText: string | null;
  returnAt: string | null;
  lastError: string | null;
  lastCheckedAt: string | null;
  busy: boolean;
}

export interface CastDeviceWithStatus extends CastDevice {
  status: CastDeviceRuntimeStatus;
  effectiveFolioUrl: string;
}

export interface DiscoveredCastDevice {
  id: string;
  name: string;
  host: string;
  port: number;
  model: string;
  alreadySaved: boolean;
}

export interface CastOverviewResponse {
  devices: CastDeviceWithStatus[];
  detectedBaseUrl: string;
  effectiveBaseUrl: string;
  castBaseUrl: string;
}

export interface NestCacheStats {
  fileCount: number;
  totalBytes: number;
  maxBytes: number;
}

export interface NestPrewarmStatus {
  running: boolean;
  total: number;
  completed: number;
  generated: number;
  cached: number;
  failed: number;
  currentTitle: string | null;
  preset: NestQualityPreset;
  stoppedReason: 'completed' | 'cancelled' | 'disk_limit' | null;
  startedAt: string | null;
  finishedAt: string | null;
  stats: NestCacheStats;
}

export interface AppState {
  photos: PhotoItem[];
  galleries: Gallery[];
  schedules: ScheduleRule[];
  settings: DisplaySettings;
  connectedDisplays: number;
  version: number;
}

export interface WeatherData {
  city: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  windSpeed: number;
  weatherCode: number;
  condition: string;
  isDay: boolean;
  unit: 'C' | 'F';
  updatedAt: string;
}

export interface CityResult {
  name: string;
  country: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

export type RemoteCommandType =
  | 'next_spread'
  | 'swap_panel'
  | 'pause'
  | 'resume'
  | 'toggle_pause'
  | 'reload';

export const DEFAULT_SETTINGS: DisplaySettings = {
  playbackMode: 'shuffle_all',
  activeGalleryId: null,
  paused: false,
  panelIntervalSec: 8,
  spreadIntervalSec: 26,
  transitionMode: 'mixed',
  transitionStyle: 'slide_fade',
  transitionDurationMs: 1100,
  kenBurns: true,
  kenBurnsIntensity: 45,
  videoSoundEnabled: false,
  videoPlaybackMode: 'loop_until_swap',
  maxPanels: 4,
  gutterPx: 8,
  radiusPx: 4,
  aspectRatioMatch: true,
  aspectRatioMode: 'balanced',

  showClock: true,
  clock24h: true,
  showDate: true,
  clockPosition: 'bottom-left',

  showWeather: true,
  weatherUnit: 'C',
  weatherCity: 'Copenhagen',
  weatherLat: 55.6761,
  weatherLon: 12.5683,
  weatherPosition: 'bottom-right',

  showMetadata: true,
  metadataPosition: 'top-left',
  metadataStyle: 'hairline',
  metadataLayout: 'inline',
  metadataFields: ['title', 'gallery', 'exposure'],
  showCornerSettings: true,

  nightDimEnabled: false,
  nightDimStart: '22:30',
  nightDimEnd: '06:30',
  nightDimOpacity: 0.48,
  pixelShiftEnabled: true,
  pixelShiftIntervalSec: 120,

  nestModeGlobal: false,
  nestAutoDetect: true,
  nestKeepAlive: true,
  nestQuality: 'balanced',
  nestMaxPanels: 2,
  nestVideosMode: 'crushed',
  nestStripAudio: true,
  nestKenBurns: false,
  nestSimpleTransitions: true,
  nestCacheMaxMb: 500,
  nestPrewarmOnUpload: false,
  kioskHideControlBar: true,
  kioskDisableSwipes: true,
  kioskDisableBackdropBlur: true,
  kioskPauseWhenHidden: true,
  kioskAutoRefreshHours: 4,
  castBaseUrl: '',
};

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => Number.parseInt(n, 10));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function isTimeInRange(nowMinutes: number, start: string, end: string): boolean {
  const s = parseMinutes(start);
  const e = parseMinutes(end);
  if (s === e) return true;
  if (s < e) {
    return nowMinutes >= s && nowMinutes < e;
  }
  // Overnight wrap (e.g. 22:00 -> 07:00)
  return nowMinutes >= s || nowMinutes < e;
}

export function resolveActiveScheduleRule(
  schedules: ScheduleRule[],
  now: Date = new Date()
): ScheduleRule | null {
  const day = now.getDay();
  const prevDay = (day + 6) % 7;
  const mins = now.getHours() * 60 + now.getMinutes();

  for (const rule of schedules) {
    if (!rule.enabled) continue;
    const s = parseMinutes(rule.startTime);
    const e = parseMinutes(rule.endTime);
    const wraps = s > e;

    if (!wraps) {
      if (rule.daysOfWeek.includes(day) && mins >= s && mins < e) {
        return rule;
      }
    } else {
      if (rule.daysOfWeek.includes(day) && mins >= s) {
        return rule;
      }
      if (rule.daysOfWeek.includes(prevDay) && mins < e) {
        return rule;
      }
    }
  }
  return null;
}

export function resolvePlayablePhotos(
  state: Pick<AppState, 'photos' | 'galleries' | 'schedules' | 'settings'>,
  now: Date = new Date()
): { photos: PhotoItem[]; label: string; activeRule: ScheduleRule | null; galleryId: string | null } {
  const { photos, galleries, schedules, settings } = state;
  if (photos.length === 0) {
    return { photos: [], label: 'Empty Library', activeRule: null, galleryId: null };
  }

  if (settings.playbackMode === 'gallery' && settings.activeGalleryId) {
    const gallery = galleries.find((g) => g.id === settings.activeGalleryId);
    const filtered = photos.filter((p) => p.galleryIds.includes(settings.activeGalleryId!));
    if (filtered.length > 0) {
      return {
        photos: filtered,
        label: gallery ? gallery.name : 'Selected Gallery',
        activeRule: null,
        galleryId: settings.activeGalleryId,
      };
    }
  }

  if (settings.playbackMode === 'schedule') {
    const activeRule = resolveActiveScheduleRule(schedules, now);
    if (activeRule) {
      const gallery = galleries.find((g) => g.id === activeRule.galleryId);
      const filtered = photos.filter((p) => p.galleryIds.includes(activeRule.galleryId));
      if (filtered.length > 0) {
        return {
          photos: filtered,
          label: gallery ? gallery.name : activeRule.label,
          activeRule,
          galleryId: activeRule.galleryId,
        };
      }
    }
  }

  return { photos, label: 'All Photographs', activeRule: null, galleryId: null };
}

export function isNightDimActive(settings: DisplaySettings, now: Date = new Date()): boolean {
  if (!settings.nightDimEnabled) return false;
  const mins = now.getHours() * 60 + now.getMinutes();
  return isTimeInRange(mins, settings.nightDimStart, settings.nightDimEnd);
}

export function classifyAspectRatio(ratio: number): 'portrait' | 'square' | 'landscape' | 'wide' {
  if (ratio < 0.82) return 'portrait';
  if (ratio <= 1.22) return 'square';
  if (ratio <= 1.65) return 'landscape';
  return 'wide';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isVideoItem(item: Pick<PhotoItem, 'mediaType'> | null | undefined): boolean {
  return item?.mediaType === 'video';
}

export function formatDuration(seconds?: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.max(1, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function isCustomFocalPoint(fp?: FocalPoint | null): boolean {
  if (!fp || !Number.isFinite(fp.x) || !Number.isFinite(fp.y)) return false;
  return Math.abs(fp.x - 50) >= 0.5 || Math.abs(fp.y - 50) >= 0.5;
}

export function focalPointToObjectPosition(fp?: FocalPoint | null): string {
  if (!fp || !Number.isFinite(fp.x) || !Number.isFinite(fp.y)) return '50% 50%';
  const x = Math.min(100, Math.max(0, fp.x));
  const y = Math.min(100, Math.max(0, fp.y));
  return `${Number(x.toFixed(1))}% ${Number(y.toFixed(1))}%`;
}
