import AdmZip from 'adm-zip';
import { execFile } from 'child_process';
import crypto from 'crypto';
import dotenv from 'dotenv';
import exifr from 'exifr';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import { imageSize } from 'image-size';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import { DEFAULT_SETTINGS } from './src/shared/types.ts';
import type {
  AppState,
  AspectRatioMode,
  CastDevice,
  CastOverviewResponse,
  DisplaySettings,
  Gallery,
  MetadataField,
  MetadataLayout,
  MetadataPosition,
  MetadataStyle,
  NestCacheStats,
  NestPrewarmStatus,
  NestQualityPreset,
  NestVideoMode,
  OverlayCorner,
  PhotoExif,
  PhotoItem,
  PhotoSource,
  PlaybackMode,
  RemoteCommandType,
  ScheduleRule,
  TransitionMode,
  TransitionStyle,
  VideoPlaybackMode,
  WeatherData,
} from './src/shared/types.ts';
import {
  CastManager,
  MAX_SAVED_CAST_DEVICES,
  detectLanBaseUrl,
  discoverCastDevices,
  sanitizeCastBaseUrl,
  validateCastAutoReturnMinutes,
  validateCastHost,
  validateCastPort,
  validateHttpUrl,
} from './src/server/castManager.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const execFileAsync = promisify(execFile);

const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const TMP_DIR = path.join(DATA_DIR, 'tmp');
const NEST_CACHE_DIR = path.join(DATA_DIR, 'nest-cache');
const ASSETS_DIR = path.resolve(__dirname, 'src', 'assets');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

const ALLOWED_STANDARD_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif']);
const ALLOWED_HEIC_EXTENSIONS = new Set(['.heic', '.heif']);
const ALLOWED_IMAGE_EXTENSIONS = new Set([
  ...ALLOWED_STANDARD_IMAGE_EXTENSIONS,
  ...ALLOWED_HEIC_EXTENSIONS,
]);
const ALLOWED_VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.webm', '.m4v']);
const ALLOWED_MEDIA_EXTENSIONS = new Set([...ALLOWED_IMAGE_EXTENSIONS, ...ALLOWED_VIDEO_EXTENSIONS]);
const SERVABLE_MEDIA_EXTENSIONS = new Set([
  ...ALLOWED_STANDARD_IMAGE_EXTENSIONS,
  ...ALLOWED_VIDEO_EXTENSIONS,
]);
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
  'application/zip',
  'application/x-zip-compressed',
]);
const IGNORED_ZIP_BASENAMES = new Set(['thumbs.db', 'desktop.ini']);

const MAX_UPLOAD_FILES = 30;
const MAX_SINGLE_FILE_BYTES = 150 * 1024 * 1024; // 150 MB (allows raw clips before 30s trim)
const MAX_ZIP_FILE_BYTES = 300 * 1024 * 1024; // 300 MB archive limit
const MAX_ZIP_ENTRIES = 160;
const MAX_ZIP_ENTRY_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_ZIP_TOTAL_BYTES = 300 * 1024 * 1024; // 300 MB
const MAX_VIDEO_DURATION_SEC = 30;

interface SkippedUploadDetail {
  filename: string;
  reason: string;
}

interface UploadRequest extends Request {
  skippedUploads?: SkippedUploadDetail[];
}

interface StoredState {
  photos: PhotoItem[];
  galleries: Gallery[];
  schedules: ScheduleRule[];
  settings: DisplaySettings;
  castDevices: CastDevice[];
  version: number;
}

interface SseClient {
  id: string;
  role: 'display' | 'manager';
  res: Response;
}

const sseClients = new Map<string, SseClient>();
const weatherCache = new Map<string, { data: WeatherData; expiresAt: number }>();

function ensureDirs(): void {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(NEST_CACHE_DIR, { recursive: true });
}

function readDimensionsSafe(buffer: Buffer, fallbackWidth = 1600, fallbackHeight = 1067) {
  try {
    const dim = imageSize(buffer);
    if (dim.width && dim.height && dim.width > 0 && dim.height > 0) {
      return { width: dim.width, height: dim.height };
    }
  } catch {
    // Fall back gracefully
  }
  return { width: fallbackWidth, height: fallbackHeight };
}

function sampleImagePath(urlPath: string): string {
  const relative = urlPath.replace(/^\/+/, '');
  return path.join(__dirname, relative);
}

function buildSeedState(): StoredState {
  const now = new Date().toISOString();

  const galleries: Gallery[] = [
    {
      id: 'gal-architecture',
      name: 'Architectural Light',
      description: 'Quiet concrete volumes, sunlit geometry, and sculptural form.',
      createdAt: now,
      coverPhotoId: 'sample-nordic-concrete',
    },
    {
      id: 'gal-horizons',
      name: 'Quiet Horizons',
      description: 'Atmospheric coasts, dusk ridges, and minimalist desert contours.',
      createdAt: now,
      coverPhotoId: 'sample-coastal-mist',
    },
    {
      id: 'gal-studies',
      name: 'Material Studies',
      description: 'Tactile stoneware, deep shadows, and silver-gelatin contrast.',
      createdAt: now,
      coverPhotoId: 'sample-ceramic-study',
    },
  ];

  const seeds: Array<{
    id: string;
    title: string;
    url: string;
    fallbackW: number;
    fallbackH: number;
    galleryIds: string[];
    exif?: PhotoExif;
  }> = [
    {
      id: 'sample-nordic-concrete',
      title: 'Concrete Steps in Late Sun',
      url: '/src/assets/images/sample_concrete_stairs_declan_sun.jpg',
      fallbackW: 2000,
      fallbackH: 1250,
      galleryIds: ['gal-architecture'],
    },
    {
      id: 'sample-coastal-mist',
      title: 'Basalt Sea Cliffs in Fog',
      url: '/src/assets/images/sample_basalt_cliffs_adam_jang.jpg',
      fallbackW: 2000,
      fallbackH: 1333,
      galleryIds: ['gal-horizons'],
      exif: {
        location: 'Vík, Iceland',
      },
    },
    {
      id: 'sample-ceramic-study',
      title: 'Stoneware & Linen Study',
      url: '/src/assets/images/sample_stoneware_vessel_priscilla_du_preez.jpg',
      fallbackW: 1800,
      fallbackH: 2700,
      galleryIds: ['gal-studies'],
    },
    {
      id: 'sample-monochrome-stairs',
      title: 'Monochrome Oculus',
      url: '/src/assets/images/sample_monochrome_atrium_eric_xie.jpg',
      fallbackW: 1800,
      fallbackH: 1200,
      galleryIds: ['gal-architecture', 'gal-studies'],
    },
    {
      id: 'sample-cypress-dusk',
      title: 'Cypress Ridge in Mist',
      url: '/src/assets/images/sample_tuscany_cypress_nella_n.jpg',
      fallbackW: 1800,
      fallbackH: 2400,
      galleryIds: ['gal-horizons'],
      exif: {
        location: 'Tuscany, Italy',
      },
    },
    {
      id: 'sample-desert-dune',
      title: 'Ochre Dunes, Low Light',
      url: '/src/assets/images/sample_ochre_dunes_wolfgang_hasselmann.jpg',
      fallbackW: 2000,
      fallbackH: 1333,
      galleryIds: ['gal-horizons'],
    },
  ];

  const photos: PhotoItem[] = seeds.map((s) => {
    let width = s.fallbackW;
    let height = s.fallbackH;
    let sizeBytes = 0;
    try {
      const diskPath = sampleImagePath(s.url);
      if (fs.existsSync(diskPath)) {
        const buf = fs.readFileSync(diskPath);
        sizeBytes = buf.length;
        const dim = readDimensionsSafe(buf, s.fallbackW, s.fallbackH);
        width = dim.width;
        height = dim.height;
      }
    } catch {
      // Keep fallback dimensions
    }
    return {
      id: s.id,
      filename: path.basename(s.url),
      title: s.title,
      url: s.url,
      width,
      height,
      aspectRatio: Number((width / height).toFixed(4)),
      sizeBytes,
      source: 'sample',
      galleryIds: s.galleryIds,
      uploadedAt: now,
      exif: s.exif,
    };
  });

  const schedules: ScheduleRule[] = [
    {
      id: 'sched-morning',
      galleryId: 'gal-architecture',
      label: 'Morning Architecture',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      startTime: '07:00',
      endTime: '17:00',
      enabled: true,
    },
    {
      id: 'sched-evening',
      galleryId: 'gal-horizons',
      label: 'Evening Horizons',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      startTime: '17:00',
      endTime: '23:00',
      enabled: true,
    },
    {
      id: 'sched-late',
      galleryId: 'gal-studies',
      label: 'Night Material Studies',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      startTime: '23:00',
      endTime: '07:00',
      enabled: true,
    },
  ];

  return {
    photos,
    galleries,
    schedules,
    settings: { ...DEFAULT_SETTINGS },
    castDevices: [],
    version: 1,
  };
}

function sanitizeStoredCastDevices(raw: unknown): CastDevice[] {
  if (!Array.isArray(raw)) return [];
  const out: CastDevice[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<CastDevice>;
    const hostCheck = validateCastHost(rec.host);
    if (!hostCheck.ok) continue;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 80) : `cast-${crypto.randomUUID().slice(0, 8)}`;
    const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 80) : hostCheck.value;
    const dashCheck = validateHttpUrl(rec.dashboardUrl, { allowEmpty: true });
    const folioCheck = validateHttpUrl(rec.folioUrlOverride, { allowEmpty: true });
    out.push({
      id,
      name,
      host: hostCheck.value,
      port: validateCastPort(rec.port, 8009),
      model: typeof rec.model === 'string' && rec.model.trim() ? rec.model.trim().slice(0, 80) : undefined,
      dashboardUrl: dashCheck.ok ? dashCheck.value : '',
      folioUrlOverride: folioCheck.ok ? folioCheck.value : '',
      autoReturnMinutes: validateCastAutoReturnMinutes(rec.autoReturnMinutes, 5),
      isDefault: Boolean(rec.isDefault),
      createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
    });
    if (out.length >= MAX_SAVED_CAST_DEVICES) break;
  }
  if (out.length > 0 && !out.some((d) => d.isDefault)) {
    out[0].isDefault = true;
  }
  return out;
}

function loadState(): StoredState {
  ensureDirs();
  if (!fs.existsSync(STATE_FILE)) {
    const seed = buildSeedState();
    saveStateAtomic(seed);
    return seed;
  }
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    const merged: StoredState = {
      photos: Array.isArray(parsed.photos) ? parsed.photos : [],
      galleries: Array.isArray(parsed.galleries) ? parsed.galleries : [],
      schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
      castDevices: sanitizeStoredCastDevices(parsed.castDevices),
      version: typeof parsed.version === 'number' ? parsed.version : 1,
    };

    // Migrate any persisted legacy bundled sample paths to the current bundled sample assets
    const currentSamples = new Map(buildSeedState().photos.map((p) => [p.id, p]));
    let migrated = false;
    merged.photos = merged.photos.map((photo) => {
      if (photo.source !== 'sample') return photo;
      const replacement = currentSamples.get(photo.id);
      if (!replacement) return photo;
      if (photo.url !== replacement.url && !fs.existsSync(sampleImagePath(photo.url))) {
        migrated = true;
        return {
          ...photo,
          filename: replacement.filename,
          title: replacement.title,
          url: replacement.url,
          width: replacement.width,
          height: replacement.height,
          aspectRatio: replacement.aspectRatio,
          sizeBytes: replacement.sizeBytes,
          exif: replacement.exif,
        };
      }
      return photo;
    });
    if (migrated) {
      saveStateAtomic(merged);
    }

    return merged;
  } catch (err) {
    console.error('Failed to read state.json, re-seeding:', err);
    const seed = buildSeedState();
    saveStateAtomic(seed);
    return seed;
  }
}

function saveStateAtomic(state: StoredState): void {
  ensureDirs();
  const tmpFile = `${STATE_FILE}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpFile, STATE_FILE);
}

let state: StoredState = loadState();

function countConnectedDisplays(): number {
  let count = 0;
  for (const client of sseClients.values()) {
    if (client.role === 'display') count += 1;
  }
  return count;
}

function publicState(): AppState {
  return {
    photos: state.photos,
    galleries: state.galleries,
    schedules: state.schedules,
    settings: state.settings,
    version: state.version,
    connectedDisplays: countConnectedDisplays(),
  };
}

function getEffectiveCastBaseUrl(): string {
  const custom = sanitizeCastBaseUrl(state.settings.castBaseUrl);
  return custom || detectLanBaseUrl(PORT);
}

function getCastOverview(): CastOverviewResponse {
  const detectedBaseUrl = detectLanBaseUrl(PORT);
  const castBaseUrl = sanitizeCastBaseUrl(state.settings.castBaseUrl);
  return {
    devices: castManager.listDevicesWithStatus(),
    detectedBaseUrl,
    effectiveBaseUrl: castBaseUrl || detectedBaseUrl,
    castBaseUrl,
  };
}

const castManager = new CastManager({
  getDevices: () => state.castDevices,
  getEffectiveBaseUrl: getEffectiveCastBaseUrl,
  onChange: () => {
    broadcast('cast:updated', getCastOverview(), 'manager');
  },
});

function broadcast(event: string, payload: unknown, targetRole?: 'display' | 'manager'): void {
  let serialized: string | null = null;
  for (const [id, client] of sseClients.entries()) {
    if (targetRole && client.role !== targetRole) continue;
    if (client.res.writableEnded || client.res.destroyed) {
      sseClients.delete(id);
      continue;
    }
    if (serialized === null) {
      serialized = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    }
    try {
      client.res.write(serialized);
    } catch {
      sseClients.delete(id);
    }
  }
}

function persistAndBroadcast(event: string, payload?: unknown): void {
  state.version += 1;
  saveStateAtomic(state);
  broadcast(event, payload ?? publicState());
}

function formatShutterSpeed(exposureTime: unknown): string | undefined {
  if (typeof exposureTime !== 'number' || exposureTime <= 0) return undefined;
  if (exposureTime >= 1) return `${Number(exposureTime.toFixed(1))}s`;
  const denom = Math.round(1 / exposureTime);
  return denom > 0 ? `1/${denom}s` : undefined;
}

async function extractExifSafe(buffer: Buffer): Promise<PhotoExif | undefined> {
  try {
    const parsed = await exifr.parse(buffer, {
      pick: [
        'Make',
        'Model',
        'LensModel',
        'FocalLength',
        'FNumber',
        'ExposureTime',
        'ISO',
        'DateTimeOriginal',
      ],
    });
    if (!parsed || typeof parsed !== 'object') return undefined;

    const make = typeof parsed.Make === 'string' ? parsed.Make.trim() : '';
    const model = typeof parsed.Model === 'string' ? parsed.Model.trim() : '';
    const camera = model
      ? make && !model.toLowerCase().startsWith(make.toLowerCase())
        ? `${make} ${model}`
        : model
      : make || undefined;
    const lens = typeof parsed.LensModel === 'string' ? parsed.LensModel.trim() || undefined : undefined;
    const focalLength =
      typeof parsed.FocalLength === 'number' && parsed.FocalLength > 0
        ? `${Math.round(parsed.FocalLength)}mm`
        : undefined;
    const aperture =
      typeof parsed.FNumber === 'number' && parsed.FNumber > 0
        ? `f/${Number(parsed.FNumber.toFixed(1))}`
        : undefined;
    const shutterSpeed = formatShutterSpeed(parsed.ExposureTime);
    const iso =
      typeof parsed.ISO === 'number' && parsed.ISO > 0 ? String(Math.round(parsed.ISO)) : undefined;

    let dateTaken: string | undefined;
    if (parsed.DateTimeOriginal instanceof Date && !Number.isNaN(parsed.DateTimeOriginal.getTime())) {
      dateTaken = parsed.DateTimeOriginal.toISOString().slice(0, 10);
    }

    if (!camera && !lens && !focalLength && !aperture && !shutterSpeed && !iso && !dateTaken) {
      return undefined;
    }
    return { camera, lens, focalLength, aperture, shutterSpeed, iso, dateTaken };
  } catch {
    return undefined;
  }
}

function titleFromFilename(name: string): string {
  const base = path.basename(name, path.extname(name));
  const cleaned = base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Untitled Photograph';
  return cleaned.slice(0, 120);
}

const HEIC_FTYP_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'msf1',
]);

function isAllowedHeicSignature(buf: Buffer): boolean {
  if (buf.length < 16) return false;
  if (buf.subarray(4, 8).toString('ascii') !== 'ftyp') return false;
  const majorBrand = buf.subarray(8, 12).toString('ascii').toLowerCase();
  if (HEIC_FTYP_BRANDS.has(majorBrand)) return true;

  const boxSize = buf.readUInt32BE(0);
  const scanEnd = Math.min(buf.length, boxSize >= 16 && boxSize <= 256 ? boxSize : 64);
  for (let offset = 16; offset + 4 <= scanEnd; offset += 4) {
    const brand = buf.subarray(offset, offset + 4).toString('ascii').toLowerCase();
    if (HEIC_FTYP_BRANDS.has(brand)) return true;
  }
  return false;
}

function isAllowedImageSignature(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === '.jpg' || ext === '.jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === '.png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === '.gif') {
    return buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46;
  }
  if (ext === '.webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (ext === '.avif') {
    return buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (ext === '.heic' || ext === '.heif') {
    return isAllowedHeicSignature(buf);
  }
  return false;
}

function detectStandardImageExt(buf: Buffer): string | null {
  if (isAllowedImageSignature(buf, '.jpg')) return '.jpg';
  if (isAllowedImageSignature(buf, '.png')) return '.png';
  if (isAllowedImageSignature(buf, '.webp')) return '.webp';
  if (isAllowedImageSignature(buf, '.gif')) return '.gif';
  if (isAllowedImageSignature(buf, '.avif') && !isAllowedHeicSignature(buf)) return '.avif';
  return null;
}

async function convertHeicToJpegBuffer(buffer: Buffer, stagedPath?: string): Promise<Buffer | null> {
  ensureDirs();
  const workDir = path.resolve(TMP_DIR, `heic-${crypto.randomUUID()}`);
  if (!workDir.startsWith(TMP_DIR + path.sep)) {
    throw new Error('Invalid conversion directory');
  }

  fs.mkdirSync(workDir, { recursive: true });
  const outputPath = path.join(workDir, 'output.jpg');

  const pickConvertedJpeg = (): Buffer | null => {
    try {
      if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
        const direct = fs.readFileSync(outputPath);
        if (isAllowedImageSignature(direct, '.jpg')) return direct;
      }
      const candidates = fs
        .readdirSync(workDir)
        .filter((name) => /\.(jpe?g)$/i.test(name) && !/(depth|aux|matte|gain)/i.test(name))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      for (const candidate of candidates) {
        const full = path.resolve(workDir, candidate);
        if (!full.startsWith(workDir + path.sep)) continue;
        if (fs.statSync(full).size <= 0) continue;
        const data = fs.readFileSync(full);
        if (isAllowedImageSignature(data, '.jpg')) return data;
      }
    } catch {
      // Fall through to next converter tier
    }
    return null;
  };

  try {
    let sourcePath = path.join(workDir, 'input.heic');
    if (stagedPath) {
      const resolvedStaged = path.resolve(stagedPath);
      if (resolvedStaged.startsWith(TMP_DIR + path.sep) && fs.existsSync(resolvedStaged)) {
        sourcePath = resolvedStaged;
      } else {
        fs.writeFileSync(sourcePath, buffer);
      }
    } else {
      fs.writeFileSync(sourcePath, buffer);
    }

    // Tier 1: Native libheif-tools (heif-convert) — primary fast path in multi-arch Docker
    try {
      await execFileAsync('heif-convert', ['-q', '92', sourcePath, outputPath], {
        timeout: 30000,
        maxBuffer: 2 * 1024 * 1024,
      });
      const result = pickConvertedJpeg();
      if (result) return result;
    } catch {
      // Fall through to Tier 2
    }

    // Tier 2: ImageMagick (convert) — native CLI fallback when libheif is bundled with ImageMagick
    try {
      await execFileAsync(
        'convert',
        [`${sourcePath}[0]`, '-auto-orient', '-quality', '92', outputPath],
        {
          timeout: 30000,
          maxBuffer: 2 * 1024 * 1024,
        }
      );
      const result = pickConvertedJpeg();
      if (result) return result;
    } catch {
      // Fall through to Tier 3
    }

    // Tier 3: Pure-JS/WASM fallback (heic-convert) when no system HEIC CLI is installed
    try {
      const mod = (await import('heic-convert')) as {
        default?: (opts: {
          buffer: Buffer | Uint8Array;
          format: 'JPEG' | 'PNG';
          quality?: number;
        }) => Promise<Buffer | Uint8Array>;
      };
      const convertFn = mod.default;
      if (typeof convertFn === 'function') {
        const rawOut = await convertFn({ buffer, format: 'JPEG', quality: 0.92 });
        const outBuf = Buffer.isBuffer(rawOut) ? rawOut : Buffer.from(rawOut);
        if (isAllowedImageSignature(outBuf, '.jpg')) return outBuf;
      }
    } catch (err) {
      console.warn('HEIC WASM conversion failed:', err instanceof Error ? err.message : err);
    }

    return null;
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup error
    }
  }
}

async function saveImageBuffer(
  buffer: Buffer,
  originalName: string,
  galleryIds: string[],
  source: PhotoSource,
  stagedPath?: string
): Promise<{ item: PhotoItem; converted: boolean } | { item: null; reason: string }> {
  const rawExt = path.extname(originalName).toLowerCase();
  const isHeicByExt = ALLOWED_HEIC_EXTENSIONS.has(rawExt);
  const isHeicBySig = isAllowedHeicSignature(buffer);

  let finalBuffer = buffer;
  let storeExt = rawExt;
  let converted = false;
  let preExtractedExif: PhotoExif | undefined;

  if (isHeicByExt || isHeicBySig) {
    if (isHeicBySig) {
      preExtractedExif = await extractExifSafe(buffer);
      const convertedBuf = await convertHeicToJpegBuffer(buffer, stagedPath);
      if (!convertedBuf) {
        return { item: null, reason: 'Could not decode HEIC/HEIF image' };
      }
      finalBuffer = convertedBuf;
      storeExt = '.jpg';
      converted = true;
    } else {
      // Some iOS share sheets already transcode to JPEG while keeping a .heic filename
      const detected = detectStandardImageExt(buffer);
      if (!detected) {
        return { item: null, reason: 'Invalid or corrupted HEIC/HEIF image' };
      }
      storeExt = detected;
    }
  } else {
    if (!ALLOWED_STANDARD_IMAGE_EXTENSIONS.has(storeExt)) {
      const detected = detectStandardImageExt(buffer);
      if (!detected) {
        return {
          item: null,
          reason: rawExt ? `Unsupported file format (${rawExt})` : 'Unsupported image format',
        };
      }
      storeExt = detected;
    } else if (!isAllowedImageSignature(buffer, storeExt)) {
      const detected = detectStandardImageExt(buffer);
      if (!detected) {
        return { item: null, reason: 'Invalid or corrupted image file' };
      }
      storeExt = detected;
    }
  }

  const id = `img-${crypto.randomUUID()}`;
  const storedName = `${id}${storeExt}`;
  const targetPath = path.resolve(UPLOAD_DIR, storedName);
  if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid destination path');
  }

  fs.writeFileSync(targetPath, finalBuffer);
  const { width, height } = readDimensionsSafe(finalBuffer);
  const exif = preExtractedExif ?? (await extractExifSafe(finalBuffer));

  const photo: PhotoItem = {
    id,
    filename: path.basename(originalName).slice(0, 180),
    title: titleFromFilename(originalName),
    url: `/api/uploads/${storedName}`,
    mediaType: 'image',
    width,
    height,
    aspectRatio: Number((width / Math.max(height, 1)).toFixed(4)),
    sizeBytes: finalBuffer.length,
    source,
    galleryIds,
    uploadedAt: new Date().toISOString(),
    exif,
  };
  return { item: photo, converted };
}

function isAllowedVideoSignature(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === '.webm') {
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  if (ext === '.mp4' || ext === '.mov' || ext === '.m4v') {
    const atom = buf.subarray(4, 8).toString('ascii');
    return atom === 'ftyp' || atom === 'moov' || atom === 'wide' || atom === 'mdat' || atom === 'free';
  }
  return false;
}

function readFileHeader(filePath: string, bytes = 16): Buffer {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const read = fs.readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, read);
  } finally {
    fs.closeSync(fd);
  }
}

interface VideoProbeInfo {
  width: number;
  height: number;
  durationSec: number;
  codecName: string;
}

async function probeVideoSafe(filePath: string): Promise<VideoProbeInfo | null> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 15000, maxBuffer: 2 * 1024 * 1024 }
    );
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        width?: number;
        height?: number;
        duration?: string;
        tags?: { rotate?: string };
        side_data_list?: Array<{ rotation?: number }>;
      }>;
      format?: { duration?: string };
    };
    const videoStream = parsed.streams?.find((s) => s.codec_type === 'video');
    if (!videoStream || !videoStream.width || !videoStream.height) return null;

    let width = Math.round(videoStream.width);
    let height = Math.round(videoStream.height);
    let rotation = 0;
    if (videoStream.tags?.rotate) {
      const r = Number.parseInt(videoStream.tags.rotate, 10);
      if (Number.isFinite(r)) rotation = r;
    } else if (Array.isArray(videoStream.side_data_list)) {
      const rotEntry = videoStream.side_data_list.find((d) => typeof d.rotation === 'number');
      if (rotEntry && typeof rotEntry.rotation === 'number') {
        rotation = rotEntry.rotation;
      }
    }
    if (Math.abs(rotation) % 180 === 90) {
      [width, height] = [height, width];
    }

    const rawDur = Number.parseFloat(videoStream.duration || parsed.format?.duration || '0');
    const durationSec = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0;
    return {
      width: Math.max(1, width),
      height: Math.max(1, height),
      durationSec,
      codecName: (videoStream.codec_name || '').toLowerCase(),
    };
  } catch (err) {
    console.warn('ffprobe failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function extractVideoPoster(
  videoPath: string,
  posterPath: string,
  durationSec: number
): Promise<boolean> {
  const seekAttempts = [
    Math.min(1, Math.max(0, durationSec > 0 ? durationSec / 3 : 0)).toFixed(2),
    '0',
  ];
  for (const seek of seekAttempts) {
    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-ss',
          seek,
          '-i',
          videoPath,
          '-frames:v',
          '1',
          '-q:v',
          '4',
          '-vf',
          "scale='min(960,iw)':-2",
          posterPath,
        ],
        { timeout: 25000, maxBuffer: 2 * 1024 * 1024 }
      );
      if (fs.existsSync(posterPath) && fs.statSync(posterPath).size > 0) {
        return true;
      }
    } catch {
      // Retry next seek position
    }
  }
  return false;
}

async function saveVideoFile(
  stagedPath: string,
  originalName: string,
  galleryIds: string[],
  source: PhotoSource
): Promise<{ item: PhotoItem; trimmed: boolean } | null> {
  const ext = path.extname(originalName).toLowerCase();
  if (!ALLOWED_VIDEO_EXTENSIONS.has(ext)) return null;
  if (!fs.existsSync(stagedPath)) return null;

  const header = readFileHeader(stagedPath, 16);
  if (!isAllowedVideoSignature(header, ext)) return null;

  const probe = await probeVideoSafe(stagedPath);
  if (!probe) return null;

  const id = `vid-${crypto.randomUUID()}`;
  const needsTrim = probe.durationSec > MAX_VIDEO_DURATION_SEC + 0.25;
  const keepWebm =
    ext === '.webm' && (probe.codecName === 'vp8' || probe.codecName === 'vp9') && !needsTrim;
  const outExt = keepWebm ? '.webm' : '.mp4';
  const storedName = `${id}${outExt}`;
  const posterName = `${id}-poster.jpg`;
  const targetPath = path.resolve(UPLOAD_DIR, storedName);
  const posterPath = path.resolve(UPLOAD_DIR, posterName);

  if (
    !targetPath.startsWith(UPLOAD_DIR + path.sep) ||
    !posterPath.startsWith(UPLOAD_DIR + path.sep)
  ) {
    throw new Error('Invalid destination path');
  }

  try {
    if (keepWebm) {
      fs.copyFileSync(stagedPath, targetPath);
    } else if (ext === '.mp4' && probe.codecName === 'h264' && !needsTrim) {
      try {
        await execFileAsync(
          'ffmpeg',
          ['-y', '-i', stagedPath, '-c', 'copy', '-movflags', '+faststart', targetPath],
          { timeout: 60000, maxBuffer: 2 * 1024 * 1024 }
        );
      } catch {
        fs.copyFileSync(stagedPath, targetPath);
      }
    } else {
      try {
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-i',
            stagedPath,
            '-t',
            String(MAX_VIDEO_DURATION_SEC),
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '23',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            targetPath,
          ],
          { timeout: 120000, maxBuffer: 4 * 1024 * 1024 }
        );
      } catch {
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-i',
            stagedPath,
            '-t',
            String(MAX_VIDEO_DURATION_SEC),
            '-c',
            'copy',
            '-movflags',
            '+faststart',
            targetPath,
          ],
          { timeout: 60000, maxBuffer: 4 * 1024 * 1024 }
        );
      }
    }

    if (!fs.existsSync(targetPath) || fs.statSync(targetPath).size === 0) {
      return null;
    }

    const finalProbe = (await probeVideoSafe(targetPath)) || probe;
    const finalDuration = Number(
      Math.min(MAX_VIDEO_DURATION_SEC, Math.max(0.5, finalProbe.durationSec || probe.durationSec || 5)).toFixed(1)
    );
    const posterOk = await extractVideoPoster(targetPath, posterPath, finalDuration);
    const stat = fs.statSync(targetPath);

    const item: PhotoItem = {
      id,
      filename: path.basename(originalName).slice(0, 180),
      title: titleFromFilename(originalName),
      url: `/api/uploads/${storedName}`,
      mediaType: 'video',
      posterUrl: posterOk ? `/api/uploads/${posterName}` : undefined,
      durationSec: finalDuration,
      width: finalProbe.width,
      height: finalProbe.height,
      aspectRatio: Number((finalProbe.width / Math.max(finalProbe.height, 1)).toFixed(4)),
      sizeBytes: stat.size,
      source,
      galleryIds,
      uploadedAt: new Date().toISOString(),
    };
    return { item, trimmed: needsTrim };
  } catch (err) {
    console.warn('Video processing failed:', err instanceof Error ? err.message : err);
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
      if (fs.existsSync(posterPath)) fs.unlinkSync(posterPath);
    } catch {
      // ignore cleanup error
    }
    return null;
  }
}

function safeUnlinkTmp(filePath: string | undefined): void {
  if (!filePath) return;
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(TMP_DIR + path.sep)) return;
  try {
    if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
  } catch {
    // ignore temp cleanup failure
  }
}

function safeUnlinkUpload(photoUrl: string | undefined): void {
  if (!photoUrl || !photoUrl.startsWith('/api/uploads/')) return;
  const filename = path.basename(photoUrl.slice('/api/uploads/'.length));
  if (!filename || filename.includes('..')) return;
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return;
  try {
    if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
  } catch (err) {
    console.warn('Could not unlink upload:', err);
  }
}

interface NestPresetConfig {
  maxImagePx: number;
  jpegQScale: number;
  imQuality: number;
  maxVideoW: number;
  videoFps: number;
  videoCrf: number;
  videoMaxRate: string;
  videoBufSize: string;
  audioBitrate: string;
}

const NEST_PRESETS: Record<NestQualityPreset, NestPresetConfig> = {
  ultra_light: {
    maxImagePx: 640,
    jpegQScale: 9,
    imQuality: 70,
    maxVideoW: 480,
    videoFps: 20,
    videoCrf: 32,
    videoMaxRate: '450k',
    videoBufSize: '700k',
    audioBitrate: '48k',
  },
  balanced: {
    maxImagePx: 960,
    jpegQScale: 6,
    imQuality: 76,
    maxVideoW: 640,
    videoFps: 24,
    videoCrf: 29,
    videoMaxRate: '700k',
    videoBufSize: '1000k',
    audioBitrate: '64k',
  },
  crisp: {
    maxImagePx: 1200,
    jpegQScale: 4,
    imQuality: 82,
    maxVideoW: 720,
    videoFps: 24,
    videoCrf: 27,
    videoMaxRate: '1000k',
    videoBufSize: '1400k',
    audioBitrate: '96k',
  },
};

const NEST_MAX_CONCURRENT_TRANSCODES = 2;
let activeNestTranscodes = 0;
const nestTranscodeWaiters: Array<() => void> = [];
const nestTranscodeInFlight = new Map<string, Promise<string | null>>();

async function runWithNestSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeNestTranscodes >= NEST_MAX_CONCURRENT_TRANSCODES) {
    await new Promise<void>((resolve) => nestTranscodeWaiters.push(resolve));
  }
  activeNestTranscodes += 1;
  try {
    return await fn();
  } finally {
    activeNestTranscodes -= 1;
    const next = nestTranscodeWaiters.shift();
    if (next) next();
  }
}

function sanitizeNestCachePrefix(photoId: string): string {
  return photoId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

function safeUnlinkNestCacheForPhoto(photoId: string): void {
  if (!fs.existsSync(NEST_CACHE_DIR)) return;
  const prefix = `${sanitizeNestCachePrefix(photoId)}-`;
  try {
    let removedAny = false;
    for (const entry of fs.readdirSync(NEST_CACHE_DIR)) {
      if (!entry.startsWith(prefix)) continue;
      const resolved = path.resolve(NEST_CACHE_DIR, entry);
      if (!resolved.startsWith(NEST_CACHE_DIR + path.sep)) continue;
      try {
        fs.unlinkSync(resolved);
        removedAny = true;
      } catch {
        // ignore single file cleanup failure
      }
    }
    if (removedAny) invalidateNestCacheStats();
  } catch {
    // ignore cache dir read failure
  }
}

function getNestCacheMaxBytes(): number {
  const mb = state.settings.nestCacheMaxMb ?? 500;
  if (!Number.isFinite(mb) || mb <= 0) return 0;
  return Math.round(Math.max(50, Math.min(4096, mb)) * 1024 * 1024);
}

let cachedNestStats: { fileCount: number; totalBytes: number; updatedAt: number } | null = null;
let nestStatsScanInFlight: Promise<{ fileCount: number; totalBytes: number }> | null = null;
let nestEvictInFlight: Promise<number> | null = null;
const NEST_STATS_TTL_MS = 10_000;

function invalidateNestCacheStats(): void {
  cachedNestStats = null;
}

function adjustNestCacheStatsDelta(fileDelta: number, byteDelta: number): void {
  if (!cachedNestStats) return;
  cachedNestStats = {
    fileCount: Math.max(0, cachedNestStats.fileCount + fileDelta),
    totalBytes: Math.max(0, cachedNestStats.totalBytes + byteDelta),
    updatedAt: Date.now(),
  };
}

async function scanNestCacheDirAsync(): Promise<
  Array<{ resolved: string; size: number; lastUsed: number }>
> {
  ensureDirs();
  const entries: Array<{ resolved: string; size: number; lastUsed: number }> = [];
  let names: string[];
  try {
    names = await fs.promises.readdir(NEST_CACHE_DIR);
  } catch {
    return entries;
  }

  // Stat in small async batches to avoid blocking the event loop or exhausting FDs on Raspberry Pi
  const BATCH_SIZE = 32;
  for (let i = 0; i < names.length; i += BATCH_SIZE) {
    const slice = names.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      slice.map(async (entry) => {
        if (entry.startsWith('tmp-')) return null;
        const resolved = path.resolve(NEST_CACHE_DIR, entry);
        if (!resolved.startsWith(NEST_CACHE_DIR + path.sep)) return null;
        try {
          const st = await fs.promises.stat(resolved);
          if (!st.isFile()) return null;
          return {
            resolved,
            size: st.size,
            lastUsed: Math.max(st.atimeMs || 0, st.mtimeMs || 0),
          };
        } catch {
          return null;
        }
      })
    );
    for (const item of batchResults) {
      if (item) entries.push(item);
    }
  }
  return entries;
}

async function getNestCacheStatsAsync(forceRefresh = false): Promise<NestCacheStats> {
  if (!forceRefresh && cachedNestStats && Date.now() - cachedNestStats.updatedAt < NEST_STATS_TTL_MS) {
    return {
      fileCount: cachedNestStats.fileCount,
      totalBytes: cachedNestStats.totalBytes,
      maxBytes: getNestCacheMaxBytes(),
    };
  }

  if (!nestStatsScanInFlight) {
    nestStatsScanInFlight = (async () => {
      const entries = await scanNestCacheDirAsync();
      let totalBytes = 0;
      for (const item of entries) totalBytes += item.size;
      const next = { fileCount: entries.length, totalBytes, updatedAt: Date.now() };
      cachedNestStats = next;
      return { fileCount: next.fileCount, totalBytes: next.totalBytes };
    })().finally(() => {
      nestStatsScanInFlight = null;
    });
  }

  const snapshot = await nestStatsScanInFlight;
  return {
    fileCount: snapshot.fileCount,
    totalBytes: snapshot.totalBytes,
    maxBytes: getNestCacheMaxBytes(),
  };
}

function getNestCacheStatsSnapshot(): NestCacheStats {
  return {
    fileCount: cachedNestStats?.fileCount ?? 0,
    totalBytes: cachedNestStats?.totalBytes ?? 0,
    maxBytes: getNestCacheMaxBytes(),
  };
}

function enforceNestCacheLimitAsync(protectPath?: string): Promise<number> {
  const maxBytes = getNestCacheMaxBytes();
  if (maxBytes <= 0) return Promise.resolve(0);
  if (nestEvictInFlight) return nestEvictInFlight;

  nestEvictInFlight = (async () => {
    const entries = await scanNestCacheDirAsync();
    let totalBytes = 0;
    for (const item of entries) totalBytes += item.size;
    cachedNestStats = { fileCount: entries.length, totalBytes, updatedAt: Date.now() };

    if (totalBytes <= maxBytes) return 0;

    const targetBytes = Math.floor(maxBytes * 0.9);
    entries.sort((a, b) => a.lastUsed - b.lastUsed);
    let evicted = 0;
    for (const item of entries) {
      if (totalBytes <= targetBytes) break;
      if (protectPath && item.resolved === protectPath) continue;
      try {
        await fs.promises.unlink(item.resolved);
        totalBytes -= item.size;
        evicted += 1;
      } catch {
        // ignore single eviction failure
      }
    }
    cachedNestStats = {
      fileCount: Math.max(0, entries.length - evicted),
      totalBytes: Math.max(0, totalBytes),
      updatedAt: Date.now(),
    };
    return evicted;
  })().finally(() => {
    nestEvictInFlight = null;
  });

  return nestEvictInFlight;
}

async function clearNestCacheAsync(): Promise<number> {
  ensureDirs();
  let cleared = 0;
  try {
    const names = await fs.promises.readdir(NEST_CACHE_DIR);
    for (const entry of names) {
      const resolved = path.resolve(NEST_CACHE_DIR, entry);
      if (!resolved.startsWith(NEST_CACHE_DIR + path.sep)) continue;
      try {
        await fs.promises.unlink(resolved);
        cleared += 1;
      } catch {
        // ignore single file failure
      }
    }
  } catch {
    // ignore
  }
  cachedNestStats = { fileCount: 0, totalBytes: 0, updatedAt: Date.now() };
  return cleared;
}

function resolvePhotoSourcePath(mediaUrl: string | undefined): string | null {
  if (!mediaUrl || typeof mediaUrl !== 'string') return null;
  if (mediaUrl.startsWith('/api/uploads/')) {
    const rawName = mediaUrl.slice('/api/uploads/'.length);
    const safeName = path.basename(rawName);
    if (!safeName || safeName !== rawName || safeName.includes('..')) return null;
    const ext = path.extname(safeName).toLowerCase();
    if (!SERVABLE_MEDIA_EXTENSIONS.has(ext)) return null;
    const resolved = path.resolve(UPLOAD_DIR, safeName);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) return null;
    return resolved;
  }
  if (mediaUrl.startsWith('/src/assets/')) {
    const rel = mediaUrl.slice('/src/assets/'.length);
    if (!rel || rel.includes('..')) return null;
    const resolved = path.resolve(ASSETS_DIR, rel);
    const ext = path.extname(resolved).toLowerCase();
    if (!SERVABLE_MEDIA_EXTENSIONS.has(ext)) return null;
    if (!resolved.startsWith(ASSETS_DIR + path.sep) || !fs.existsSync(resolved)) return null;
    return resolved;
  }
  return null;
}

async function detectImageExifRotationFilter(sourcePath: string): Promise<string | null> {
  try {
    const orientation = await exifr.orientation(sourcePath);
    switch (orientation) {
      case 2:
        return 'hflip';
      case 3:
        return 'hflip,vflip';
      case 4:
        return 'vflip';
      case 5:
        return 'transpose=0';
      case 6:
        return 'transpose=1';
      case 7:
        return 'transpose=3';
      case 8:
        return 'transpose=2';
      default:
        return null;
    }
  } catch {
    // Ignore files without EXIF orientation
  }
  return null;
}

async function getOrBuildNestMedia(
  photo: PhotoItem,
  kind: 'media' | 'poster',
  preset: NestQualityPreset,
  stripAudio = true
): Promise<{ filePath: string; contentType: string; fromCache: boolean; usedFallback: boolean } | null> {
  ensureDirs();
  const isVideoItemSource = photo.mediaType === 'video';
  const wantsCrushedVideo = kind === 'media' && isVideoItemSource;

  let sourcePath: string | null = null;
  let sourceIsVideo = false;
  if (kind === 'poster' && isVideoItemSource) {
    sourcePath = resolvePhotoSourcePath(photo.posterUrl);
    if (!sourcePath) {
      sourcePath = resolvePhotoSourcePath(photo.url);
      sourceIsVideo = true;
    }
  } else {
    sourcePath = resolvePhotoSourcePath(photo.url);
    sourceIsVideo = isVideoItemSource;
  }
  if (!sourcePath) return null;

  let stat: fs.Stats;
  try {
    stat = fs.statSync(sourcePath);
  } catch {
    return null;
  }

  const outExt = wantsCrushedVideo ? '.mp4' : '.jpg';
  const contentType = wantsCrushedVideo ? 'video/mp4' : 'image/jpeg';
  const audioFlag = wantsCrushedVideo ? (stripAudio ? 'mute' : 'audio') : 'img-v2';
  const sigHash = crypto
    .createHash('sha1')
    .update(`${stat.size}:${Math.round(stat.mtimeMs)}:${sourcePath}:${audioFlag}`)
    .digest('hex')
    .slice(0, 10);
  const cacheName = `${sanitizeNestCachePrefix(photo.id)}-${kind}-${preset}-${sigHash}${outExt}`;
  const cachePath = path.resolve(NEST_CACHE_DIR, cacheName);
  if (!cachePath.startsWith(NEST_CACHE_DIR + path.sep)) return null;

  if (fs.existsSync(cachePath)) {
    try {
      const cacheStat = fs.statSync(cachePath);
      if (cacheStat.size > 0) {
        // Touch access time at most once per hour so LRU keeps active files without wearing SD cards
        const lastUsed = Math.max(cacheStat.atimeMs || 0, cacheStat.mtimeMs || 0);
        if (Date.now() - lastUsed > 3600_000) {
          const now = new Date();
          try {
            fs.utimesSync(cachePath, now, now);
          } catch {
            // ignore utimes errors
          }
        }
        return { filePath: cachePath, contentType, fromCache: true, usedFallback: false };
      }
    } catch {
      // Rebuild below
    }
  }

  const existingJob = nestTranscodeInFlight.get(cacheName);
  if (existingJob) {
    const builtPath = await existingJob;
    return builtPath
      ? { filePath: builtPath, contentType, fromCache: false, usedFallback: false }
      : { filePath: sourcePath, contentType, fromCache: false, usedFallback: true };
  }

  const cfg = NEST_PRESETS[preset];
  const job = runWithNestSlot(async (): Promise<string | null> => {
    // Re-check cache after waiting for a transcode slot
    if (fs.existsSync(cachePath)) {
      try {
        if (fs.statSync(cachePath).size > 0) return cachePath;
      } catch {
        // Proceed
      }
    }

    const tmpOutPath = path.resolve(NEST_CACHE_DIR, `tmp-${crypto.randomUUID()}${outExt}`);
    if (!tmpOutPath.startsWith(NEST_CACHE_DIR + path.sep)) return null;

    const cleanupTmp = () => {
      try {
        if (fs.existsSync(tmpOutPath)) fs.unlinkSync(tmpOutPath);
      } catch {
        // ignore
      }
    };

    try {
      if (wantsCrushedVideo) {
        const audioArgs = stripAudio
          ? ['-an']
          : ['-c:a', 'aac', '-ac', '1', '-b:a', cfg.audioBitrate];
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-i',
            sourcePath!,
            '-t',
            String(MAX_VIDEO_DURATION_SEC),
            '-vf',
            `scale='min(${cfg.maxVideoW},iw)':-2,fps=${cfg.videoFps}`,
            '-c:v',
            'libx264',
            '-profile:v',
            'main',
            '-level',
            '3.1',
            '-preset',
            'veryfast',
            '-crf',
            String(cfg.videoCrf),
            '-maxrate',
            cfg.videoMaxRate,
            '-bufsize',
            cfg.videoBufSize,
            '-pix_fmt',
            'yuv420p',
            ...audioArgs,
            '-sn',
            '-dn',
            '-movflags',
            '+faststart',
            '-map_metadata',
            '-1',
            tmpOutPath,
          ],
          { timeout: 120000, maxBuffer: 4 * 1024 * 1024 }
        );
      } else {
        const filters: string[] = [];
        if (!sourceIsVideo) {
          const rotFilter = await detectImageExifRotationFilter(sourcePath!);
          if (rotFilter) filters.push(rotFilter);
        }
        filters.push(
          `scale='min(${cfg.maxImagePx},iw)':'min(${cfg.maxImagePx},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`
        );
        const vf = filters.join(',');
        const ffArgs = sourceIsVideo
          ? [
              '-y',
              '-ss',
              Math.min(1, Math.max(0, (photo.durationSec || 2) / 3)).toFixed(2),
              '-i',
              sourcePath!,
              '-frames:v',
              '1',
              '-vf',
              vf,
              '-q:v',
              String(cfg.jpegQScale),
              '-pix_fmt',
              'yuvj420p',
              '-map_metadata',
              '-1',
              tmpOutPath,
            ]
          : [
              '-y',
              '-noautorotate',
              '-i',
              sourcePath!,
              '-frames:v',
              '1',
              '-vf',
              vf,
              '-q:v',
              String(cfg.jpegQScale),
              '-pix_fmt',
              'yuvj420p',
              '-map_metadata',
              '-1',
              tmpOutPath,
            ];

        try {
          await execFileAsync('ffmpeg', ffArgs, {
            timeout: 25000,
            maxBuffer: 2 * 1024 * 1024,
          });
        } catch {
          if (!sourceIsVideo) {
            await execFileAsync(
              'convert',
              [
                `${sourcePath!}[0]`,
                '-auto-orient',
                '-resize',
                `${cfg.maxImagePx}x${cfg.maxImagePx}>`,
                '-strip',
                '-quality',
                String(cfg.imQuality),
                tmpOutPath,
              ],
              { timeout: 25000, maxBuffer: 2 * 1024 * 1024 }
            );
          } else {
            throw new Error('Video poster crush failed');
          }
        }
      }

      if (fs.existsSync(tmpOutPath)) {
        const outStat = await fs.promises.stat(tmpOutPath);
        if (outStat.size > 0) {
          await fs.promises.rename(tmpOutPath, cachePath);
          adjustNestCacheStatsDelta(1, outStat.size);
          const maxBytes = getNestCacheMaxBytes();
          if (maxBytes > 0 && (!cachedNestStats || cachedNestStats.totalBytes > maxBytes)) {
            void enforceNestCacheLimitAsync(cachePath);
          }
          return cachePath;
        }
      }
      cleanupTmp();
      return null;
    } catch (err) {
      cleanupTmp();
      console.warn('Nest media crush failed, falling back to original:', err instanceof Error ? err.message : err);
      return null;
    }
  });

  nestTranscodeInFlight.set(cacheName, job);
  try {
    const builtPath = await job;
    if (builtPath) {
      return { filePath: builtPath, contentType, fromCache: false, usedFallback: false };
    }
    return { filePath: sourcePath, contentType, fromCache: false, usedFallback: true };
  } finally {
    nestTranscodeInFlight.delete(cacheName);
  }
}

interface NestPrewarmJobState {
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
}

const nestPrewarmState: NestPrewarmJobState = {
  running: false,
  total: 0,
  completed: 0,
  generated: 0,
  cached: 0,
  failed: 0,
  currentTitle: null,
  preset: 'balanced',
  stoppedReason: null,
  startedAt: null,
  finishedAt: null,
};
let nestPrewarmCancelRequested = false;

async function getNestPrewarmStatusAsync(): Promise<NestPrewarmStatus> {
  return {
    ...nestPrewarmState,
    stats: await getNestCacheStatsAsync(),
  };
}

function getNestPrewarmStatus(): NestPrewarmStatus {
  return {
    ...nestPrewarmState,
    stats: getNestCacheStatsSnapshot(),
  };
}

function buildNestPrewarmTasks(
  photos: PhotoItem[],
  videosMode: NestVideoMode
): Array<{ photo: PhotoItem; kind: 'media' | 'poster' }> {
  const tasks: Array<{ photo: PhotoItem; kind: 'media' | 'poster' }> = [];
  for (const photo of photos) {
    if (photo.mediaType === 'video') {
      tasks.push({ photo, kind: 'poster' });
      if (videosMode !== 'poster_only') {
        tasks.push({ photo, kind: 'media' });
      }
    } else {
      tasks.push({ photo, kind: 'media' });
    }
  }
  return tasks;
}

function startNestPrewarm(): NestPrewarmStatus {
  if (nestPrewarmState.running) {
    return getNestPrewarmStatus();
  }

  const preset: NestQualityPreset = state.settings.nestQuality || 'balanced';
  const videosMode: NestVideoMode = state.settings.nestVideosMode || 'crushed';
  const stripAudio = state.settings.nestStripAudio ?? true;
  const tasks = buildNestPrewarmTasks(state.photos.slice(), videosMode);

  nestPrewarmCancelRequested = false;
  nestPrewarmState.running = true;
  nestPrewarmState.total = tasks.length;
  nestPrewarmState.completed = 0;
  nestPrewarmState.generated = 0;
  nestPrewarmState.cached = 0;
  nestPrewarmState.failed = 0;
  nestPrewarmState.currentTitle = tasks[0]?.photo.title || null;
  nestPrewarmState.preset = preset;
  nestPrewarmState.stoppedReason = null;
  nestPrewarmState.startedAt = new Date().toISOString();
  nestPrewarmState.finishedAt = null;

  void (async () => {
    try {
      for (const task of tasks) {
        if (nestPrewarmCancelRequested) {
          nestPrewarmState.stoppedReason = 'cancelled';
          break;
        }
        const maxBytes = getNestCacheMaxBytes();
        if (maxBytes > 0) {
          const currentStats = await getNestCacheStatsAsync();
          if (currentStats.totalBytes >= Math.floor(maxBytes * 0.96)) {
            nestPrewarmState.stoppedReason = 'disk_limit';
            break;
          }
        }

        nestPrewarmState.currentTitle = task.photo.title;
        try {
          const res = await getOrBuildNestMedia(task.photo, task.kind, preset, stripAudio);
          if (!res || res.usedFallback) {
            nestPrewarmState.failed += 1;
          } else if (res.fromCache) {
            nestPrewarmState.cached += 1;
          } else {
            nestPrewarmState.generated += 1;
          }
        } catch {
          nestPrewarmState.failed += 1;
        }
        nestPrewarmState.completed += 1;
      }

      if (!nestPrewarmState.stoppedReason) {
        nestPrewarmState.stoppedReason = nestPrewarmCancelRequested ? 'cancelled' : 'completed';
      }
    } finally {
      nestPrewarmState.running = false;
      nestPrewarmState.currentTitle = null;
      nestPrewarmState.finishedAt = new Date().toISOString();
    }
  })();

  return getNestPrewarmStatus();
}

function cancelNestPrewarm(): NestPrewarmStatus {
  if (nestPrewarmState.running) {
    nestPrewarmCancelRequested = true;
  }
  return getNestPrewarmStatus();
}

function prewarmPhotosInBackground(photos: PhotoItem[]): void {
  if (photos.length === 0) return;
  const preset: NestQualityPreset = state.settings.nestQuality || 'balanced';
  const videosMode: NestVideoMode = state.settings.nestVideosMode || 'crushed';
  const stripAudio = state.settings.nestStripAudio ?? true;
  const tasks = buildNestPrewarmTasks(photos, videosMode);
  void (async () => {
    for (const task of tasks) {
      const maxBytes = getNestCacheMaxBytes();
      if (maxBytes > 0) {
        const stats = await getNestCacheStatsAsync();
        if (stats.totalBytes >= Math.floor(maxBytes * 0.96)) {
          break;
        }
      }
      try {
        await getOrBuildNestMedia(task.photo, task.kind, preset, stripAudio);
      } catch {
        // Ignore single background pre-warm error
      }
    }
  })();
}

function wmoConditionText(code: number): string {
  if (code === 0) return 'Clear';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 65) return 'Rain';
  if (code >= 66 && code <= 67) return 'Freezing rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code >= 85 && code <= 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Fair';
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function sanitizeTime(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback;
}

function sanitizeSettingsPatch(patch: Record<string, unknown>, current: DisplaySettings): DisplaySettings {
  const playbackModes = new Set<PlaybackMode>(['shuffle_all', 'gallery', 'schedule']);
  const transitionModes = new Set<TransitionMode>(['single', 'spread', 'mixed']);
  const transitionStyles = new Set<TransitionStyle>(['slide_fade', 'crossfade', 'drift']);
  const aspectModes = new Set<AspectRatioMode>(['relaxed', 'balanced', 'strict']);
  const videoPlaybackModes = new Set<VideoPlaybackMode>(['loop_until_swap', 'play_once_and_swap']);
  const corners = new Set<OverlayCorner>(['bottom-left', 'bottom-right', 'top-left', 'top-right']);
  const metadataPositions = new Set<MetadataPosition>([
    'top-left',
    'top-center',
    'top-right',
    'bottom-left',
    'bottom-center',
    'bottom-right',
  ]);
  const metadataStyles = new Set<MetadataStyle>(['hairline', 'editorial', 'technical', 'minimal_caps']);
  const metadataLayouts = new Set<MetadataLayout>(['inline', 'stacked']);
  const metaFields = new Set<MetadataField>(['title', 'gallery', 'camera', 'exposure', 'date']);

  const next: DisplaySettings = { ...current };

  if (typeof patch.playbackMode === 'string' && playbackModes.has(patch.playbackMode as PlaybackMode)) {
    next.playbackMode = patch.playbackMode as PlaybackMode;
  }
  if (patch.activeGalleryId === null || typeof patch.activeGalleryId === 'string') {
    next.activeGalleryId = patch.activeGalleryId;
  }
  if (typeof patch.paused === 'boolean') next.paused = patch.paused;
  if (patch.panelIntervalSec !== undefined) {
    next.panelIntervalSec = clampNum(patch.panelIntervalSec, 3, 120, current.panelIntervalSec);
  }
  if (patch.spreadIntervalSec !== undefined) {
    next.spreadIntervalSec = clampNum(patch.spreadIntervalSec, 8, 300, current.spreadIntervalSec);
  }
  if (typeof patch.transitionMode === 'string' && transitionModes.has(patch.transitionMode as TransitionMode)) {
    next.transitionMode = patch.transitionMode as TransitionMode;
  }
  if (typeof patch.transitionStyle === 'string' && transitionStyles.has(patch.transitionStyle as TransitionStyle)) {
    next.transitionStyle = patch.transitionStyle as TransitionStyle;
  }
  if (patch.transitionDurationMs !== undefined) {
    next.transitionDurationMs = clampNum(patch.transitionDurationMs, 300, 2600, current.transitionDurationMs);
  }
  if (typeof patch.kenBurns === 'boolean') next.kenBurns = patch.kenBurns;
  if (patch.kenBurnsIntensity !== undefined) {
    next.kenBurnsIntensity = Math.round(clampNum(patch.kenBurnsIntensity, 0, 100, current.kenBurnsIntensity));
  }
  if (typeof patch.videoSoundEnabled === 'boolean') {
    next.videoSoundEnabled = patch.videoSoundEnabled;
  }
  if (
    typeof patch.videoPlaybackMode === 'string' &&
    videoPlaybackModes.has(patch.videoPlaybackMode as VideoPlaybackMode)
  ) {
    next.videoPlaybackMode = patch.videoPlaybackMode as VideoPlaybackMode;
  }
  if (patch.maxPanels !== undefined) {
    next.maxPanels = Math.round(clampNum(patch.maxPanels, 1, 5, current.maxPanels));
  }
  if (patch.gutterPx !== undefined) {
    next.gutterPx = Math.round(clampNum(patch.gutterPx, 0, 28, current.gutterPx));
  }
  if (patch.radiusPx !== undefined) {
    next.radiusPx = Math.round(clampNum(patch.radiusPx, 0, 20, current.radiusPx));
  }
  if (typeof patch.aspectRatioMatch === 'boolean') {
    next.aspectRatioMatch = patch.aspectRatioMatch;
  }
  if (typeof patch.aspectRatioMode === 'string' && aspectModes.has(patch.aspectRatioMode as AspectRatioMode)) {
    next.aspectRatioMode = patch.aspectRatioMode as AspectRatioMode;
  }

  if (typeof patch.showClock === 'boolean') next.showClock = patch.showClock;
  if (typeof patch.clock24h === 'boolean') next.clock24h = patch.clock24h;
  if (typeof patch.showDate === 'boolean') next.showDate = patch.showDate;
  if (typeof patch.clockPosition === 'string' && corners.has(patch.clockPosition as OverlayCorner)) {
    next.clockPosition = patch.clockPosition as OverlayCorner;
  }

  if (typeof patch.showWeather === 'boolean') next.showWeather = patch.showWeather;
  if (patch.weatherUnit === 'C' || patch.weatherUnit === 'F') next.weatherUnit = patch.weatherUnit;
  if (typeof patch.weatherCity === 'string') next.weatherCity = patch.weatherCity.trim().slice(0, 100);
  if (patch.weatherLat !== undefined) next.weatherLat = clampNum(patch.weatherLat, -90, 90, current.weatherLat);
  if (patch.weatherLon !== undefined) next.weatherLon = clampNum(patch.weatherLon, -180, 180, current.weatherLon);
  if (typeof patch.weatherPosition === 'string' && corners.has(patch.weatherPosition as OverlayCorner)) {
    next.weatherPosition = patch.weatherPosition as OverlayCorner;
  }

  if (typeof patch.showMetadata === 'boolean') next.showMetadata = patch.showMetadata;
  if (
    typeof patch.metadataPosition === 'string' &&
    metadataPositions.has(patch.metadataPosition as MetadataPosition)
  ) {
    next.metadataPosition = patch.metadataPosition as MetadataPosition;
  }
  if (
    typeof patch.metadataStyle === 'string' &&
    metadataStyles.has(patch.metadataStyle as MetadataStyle)
  ) {
    next.metadataStyle = patch.metadataStyle as MetadataStyle;
  }
  if (
    typeof patch.metadataLayout === 'string' &&
    metadataLayouts.has(patch.metadataLayout as MetadataLayout)
  ) {
    next.metadataLayout = patch.metadataLayout as MetadataLayout;
  }
  if (Array.isArray(patch.metadataFields)) {
    next.metadataFields = patch.metadataFields.filter(
      (f): f is MetadataField => typeof f === 'string' && metaFields.has(f as MetadataField)
    );
  }
  if (typeof patch.showCornerSettings === 'boolean') {
    next.showCornerSettings = patch.showCornerSettings;
  }

  if (typeof patch.nightDimEnabled === 'boolean') next.nightDimEnabled = patch.nightDimEnabled;
  if (patch.nightDimStart !== undefined) next.nightDimStart = sanitizeTime(patch.nightDimStart, current.nightDimStart);
  if (patch.nightDimEnd !== undefined) next.nightDimEnd = sanitizeTime(patch.nightDimEnd, current.nightDimEnd);
  if (patch.nightDimOpacity !== undefined) {
    next.nightDimOpacity = clampNum(patch.nightDimOpacity, 0.1, 0.85, current.nightDimOpacity);
  }
  if (typeof patch.pixelShiftEnabled === 'boolean') next.pixelShiftEnabled = patch.pixelShiftEnabled;
  if (patch.pixelShiftIntervalSec !== undefined) {
    next.pixelShiftIntervalSec = clampNum(patch.pixelShiftIntervalSec, 30, 600, current.pixelShiftIntervalSec);
  }

  const nestQualities = new Set<NestQualityPreset>(['ultra_light', 'balanced', 'crisp']);
  const nestVideoModes = new Set<NestVideoMode>(['crushed', 'poster_only']);
  if (typeof patch.nestModeGlobal === 'boolean') next.nestModeGlobal = patch.nestModeGlobal;
  if (typeof patch.nestAutoDetect === 'boolean') next.nestAutoDetect = patch.nestAutoDetect;
  if (typeof patch.nestKeepAlive === 'boolean') next.nestKeepAlive = patch.nestKeepAlive;
  if (typeof patch.nestQuality === 'string' && nestQualities.has(patch.nestQuality as NestQualityPreset)) {
    next.nestQuality = patch.nestQuality as NestQualityPreset;
  }
  if (patch.nestMaxPanels !== undefined) {
    next.nestMaxPanels = Math.round(clampNum(patch.nestMaxPanels, 1, 5, current.nestMaxPanels ?? 2));
  }
  if (
    typeof patch.nestVideosMode === 'string' &&
    nestVideoModes.has(patch.nestVideosMode as NestVideoMode)
  ) {
    next.nestVideosMode = patch.nestVideosMode as NestVideoMode;
  }
  if (typeof patch.nestStripAudio === 'boolean') next.nestStripAudio = patch.nestStripAudio;
  if (typeof patch.nestKenBurns === 'boolean') next.nestKenBurns = patch.nestKenBurns;
  if (typeof patch.nestSimpleTransitions === 'boolean') {
    next.nestSimpleTransitions = patch.nestSimpleTransitions;
  }
  if (patch.nestCacheMaxMb !== undefined) {
    const rawMb = Number(patch.nestCacheMaxMb);
    if (Number.isFinite(rawMb)) {
      next.nestCacheMaxMb = rawMb <= 0 ? 0 : Math.round(Math.max(50, Math.min(4096, rawMb)));
    }
  }
  if (typeof patch.nestPrewarmOnUpload === 'boolean') {
    next.nestPrewarmOnUpload = patch.nestPrewarmOnUpload;
  }
  if (typeof patch.kioskHideControlBar === 'boolean') {
    next.kioskHideControlBar = patch.kioskHideControlBar;
  }
  if (typeof patch.kioskDisableSwipes === 'boolean') {
    next.kioskDisableSwipes = patch.kioskDisableSwipes;
  }
  if (typeof patch.kioskDisableBackdropBlur === 'boolean') {
    next.kioskDisableBackdropBlur = patch.kioskDisableBackdropBlur;
  }
  if (typeof patch.kioskPauseWhenHidden === 'boolean') {
    next.kioskPauseWhenHidden = patch.kioskPauseWhenHidden;
  }
  if (patch.kioskAutoRefreshHours !== undefined) {
    const rawHours = Number(patch.kioskAutoRefreshHours);
    if (Number.isFinite(rawHours)) {
      next.kioskAutoRefreshHours = rawHours <= 0 ? 0 : Math.round(Math.max(1, Math.min(24, rawHours)));
    }
  }
  if (typeof patch.castBaseUrl === 'string') {
    const trimmed = patch.castBaseUrl.trim();
    next.castBaseUrl = trimmed === '' ? '' : sanitizeCastBaseUrl(trimmed) || current.castBaseUrl;
  }

  return next;
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      ensureDirs();
      cb(null, TMP_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ALLOWED_MEDIA_EXTENSIONS.has(ext) || ext === '.zip' ? ext : '.bin';
      cb(null, `up-${crypto.randomUUID()}${safeExt}`);
    },
  }),
  limits: {
    fileSize: MAX_ZIP_FILE_BYTES,
    files: MAX_UPLOAD_FILES,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').toLowerCase();
    const isAllowed =
      ALLOWED_MEDIA_EXTENSIONS.has(ext) ||
      ext === '.zip' ||
      (!ext && ALLOWED_MIME_TYPES.has(mime));
    if (!isAllowed) {
      const uploadReq = req as UploadRequest;
      if (!uploadReq.skippedUploads) uploadReq.skippedUploads = [];
      uploadReq.skippedUploads.push({
        filename: path.basename(file.originalname || 'unknown').slice(0, 180),
        reason: ext ? `Unsupported file format (${ext})` : 'Unsupported file type',
      });
      cb(null, false);
      return;
    }
    cb(null, true);
  },
});

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  const GOOGLE_CLIENT_ID_PATTERN = /^[a-zA-Z0-9._-]{8,200}\.apps\.googleusercontent\.com$/;

  const getConfiguredGoogleClientId = (): string | null => {
    const fromEnv =
      typeof process.env.GOOGLE_CLIENT_ID === 'string' ? process.env.GOOGLE_CLIENT_ID.trim() : '';
    if (fromEnv && GOOGLE_CLIENT_ID_PATTERN.test(fromEnv)) {
      return fromEnv;
    }
    const optionsPath = path.join(DATA_DIR, 'options.json');
    try {
      if (fs.existsSync(optionsPath)) {
        const parsed = JSON.parse(fs.readFileSync(optionsPath, 'utf-8')) as {
          google_client_id?: unknown;
        };
        const fromOptions =
          typeof parsed.google_client_id === 'string' ? parsed.google_client_id.trim() : '';
        if (fromOptions && GOOGLE_CLIENT_ID_PATTERN.test(fromOptions)) {
          return fromOptions;
        }
      }
    } catch {
      // Ignore unreadable or malformed Home Assistant options.json
    }
    return null;
  };

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      photos: state.photos.length,
      galleries: state.galleries.length,
      displays: countConnectedDisplays(),
    });
  });

  app.get('/api/drive-config', (_req: Request, res: Response) => {
    const clientId = getConfiguredGoogleClientId();
    res.json({
      configured: Boolean(clientId),
      clientId,
    });
  });

  app.get('/api/events', (req: Request, res: Response) => {
    const role = req.query.role === 'manager' ? 'manager' : 'display';
    const clientId = crypto.randomUUID();

    try {
      req.socket?.setKeepAlive?.(true, 30_000);
      req.socket?.setNoDelay?.(true);
    } catch {
      // ignore socket option failure
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    sseClients.set(clientId, { id: clientId, role, res });

    res.write(`event: init\ndata: ${JSON.stringify(publicState())}\n\n`);
    // Only manager consoles display connected display counts — avoid waking Cast displays
    broadcast('presence', { connectedDisplays: countConnectedDisplays() }, 'manager');

    const keepAlive = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        clearInterval(keepAlive);
        sseClients.delete(clientId);
        return;
      }
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(clientId);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(clientId);
      broadcast('presence', { connectedDisplays: countConnectedDisplays() }, 'manager');
    });
  });

  app.get('/api/state', (_req: Request, res: Response) => {
    res.json(publicState());
  });

  app.get('/api/uploads/:filename', (req: Request, res: Response) => {
    const rawName = String(req.params.filename || '');
    const safeName = path.basename(rawName);
    if (!safeName || safeName !== rawName || safeName.includes('..')) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const ext = path.extname(safeName).toLowerCase();
    if (!SERVABLE_MEDIA_EXTENSIONS.has(ext)) {
      res.status(400).json({ error: 'Unsupported file type' });
      return;
    }
    const resolved = path.resolve(UPLOAD_DIR, safeName);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Media not found' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  });

  app.get('/api/nest-media/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const photo = state.photos.find((p) => p.id === id);
    if (!photo) {
      res.status(404).json({ error: 'Media not found' });
      return;
    }
    const kind: 'media' | 'poster' = req.query.kind === 'poster' ? 'poster' : 'media';
    const rawPreset = typeof req.query.preset === 'string' ? req.query.preset : '';
    const preset: NestQualityPreset =
      rawPreset === 'ultra_light' || rawPreset === 'balanced' || rawPreset === 'crisp'
        ? rawPreset
        : state.settings.nestQuality || 'balanced';
    const audioParam = typeof req.query.audio === 'string' ? req.query.audio : '';
    const stripAudio =
      audioParam === '1'
        ? false
        : audioParam === '0'
        ? true
        : (state.settings.nestStripAudio ?? true);

    const result = await getOrBuildNestMedia(photo, kind, preset, stripAudio);
    if (!result) {
      res.status(404).json({ error: 'Media file not found' });
      return;
    }
    // Never pin uncrushed fallback originals in Nest Hub cache for a year
    res.setHeader(
      'Cache-Control',
      result.usedFallback ? 'no-store' : 'public, max-age=31536000, immutable'
    );
    res.type(result.contentType);
    res.sendFile(result.filePath);
  });

  app.get('/api/nest-cache/stats', async (_req: Request, res: Response) => {
    res.json(await getNestCacheStatsAsync(true));
  });

  app.delete('/api/nest-cache', async (_req: Request, res: Response) => {
    cancelNestPrewarm();
    const clearedFiles = await clearNestCacheAsync();
    res.json({ ok: true, clearedFiles, stats: await getNestCacheStatsAsync(true) });
  });

  app.get('/api/nest-cache/prewarm', async (_req: Request, res: Response) => {
    res.json(await getNestPrewarmStatusAsync());
  });

  app.post('/api/nest-cache/prewarm', async (_req: Request, res: Response) => {
    startNestPrewarm();
    res.json(await getNestPrewarmStatusAsync());
  });

  app.delete('/api/nest-cache/prewarm', async (_req: Request, res: Response) => {
    cancelNestPrewarm();
    res.json(await getNestPrewarmStatusAsync());
  });

  app.patch('/api/settings', (req: Request, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const prevCacheMaxMb = state.settings.nestCacheMaxMb ?? 500;
    const prevCastBaseUrl = state.settings.castBaseUrl ?? '';
    state.settings = sanitizeSettingsPatch(body, state.settings);
    if ((state.settings.nestCacheMaxMb ?? 500) !== prevCacheMaxMb) {
      void enforceNestCacheLimitAsync();
    }
    persistAndBroadcast('settings:updated', {
      settings: state.settings,
      version: state.version,
    });
    if ((state.settings.castBaseUrl ?? '') !== prevCastBaseUrl) {
      broadcast('cast:updated', getCastOverview(), 'manager');
    }
    res.json({ settings: state.settings, version: state.version });
  });

  app.post('/api/command', (req: Request, res: Response) => {
    const allowed = new Set<RemoteCommandType>([
      'next_spread',
      'swap_panel',
      'pause',
      'resume',
      'toggle_pause',
      'reload',
    ]);
    const command = req.body?.command as RemoteCommandType;
    if (!allowed.has(command)) {
      res.status(400).json({ error: 'Invalid remote command' });
      return;
    }
    if (command === 'pause') {
      state.settings.paused = true;
      persistAndBroadcast('settings:updated', { settings: state.settings, version: state.version });
    } else if (command === 'resume') {
      state.settings.paused = false;
      persistAndBroadcast('settings:updated', { settings: state.settings, version: state.version });
    } else if (command === 'toggle_pause') {
      state.settings.paused = !state.settings.paused;
      persistAndBroadcast('settings:updated', { settings: state.settings, version: state.version });
    }
    broadcast('command', { command, at: Date.now() });
    res.json({ ok: true, command, paused: state.settings.paused });
  });

  app.post('/api/galleries', (req: Request, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 240) : '';
    if (!name) {
      res.status(400).json({ error: 'Gallery name is required' });
      return;
    }
    const gallery: Gallery = {
      id: `gal-${crypto.randomUUID()}`,
      name,
      description,
      createdAt: new Date().toISOString(),
      coverPhotoId: null,
    };
    state.galleries.push(gallery);
    persistAndBroadcast('library:updated', publicState());
    res.status(201).json(gallery);
  });

  app.patch('/api/galleries/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const gallery = state.galleries.find((g) => g.id === id);
    if (!gallery) {
      res.status(404).json({ error: 'Gallery not found' });
      return;
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      gallery.name = req.body.name.trim().slice(0, 80);
    }
    if (typeof req.body?.description === 'string') {
      gallery.description = req.body.description.trim().slice(0, 240);
    }
    if (Array.isArray(req.body?.photoIds)) {
      const targetSet = new Set(
        req.body.photoIds.filter((pid: unknown): pid is string => typeof pid === 'string')
      );
      state.photos = state.photos.map((p) => {
        const shouldHave = targetSet.has(p.id);
        const has = p.galleryIds.includes(id);
        if (shouldHave && !has) {
          return { ...p, galleryIds: [...p.galleryIds, id] };
        }
        if (!shouldHave && has) {
          return { ...p, galleryIds: p.galleryIds.filter((gid) => gid !== id) };
        }
        return p;
      });
    }
    if (req.body?.coverPhotoId === null) {
      gallery.coverPhotoId = null;
    } else if (typeof req.body?.coverPhotoId === 'string') {
      const exists = state.photos.some((p) => p.id === req.body.coverPhotoId);
      gallery.coverPhotoId = exists ? req.body.coverPhotoId : null;
    }
    persistAndBroadcast('library:updated', publicState());
    res.json(gallery);
  });

  app.delete('/api/galleries/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const exists = state.galleries.some((g) => g.id === id);
    if (!exists) {
      res.status(404).json({ error: 'Gallery not found' });
      return;
    }
    state.galleries = state.galleries.filter((g) => g.id !== id);
    state.photos = state.photos.map((p) => ({
      ...p,
      galleryIds: p.galleryIds.filter((gid) => gid !== id),
    }));
    state.schedules = state.schedules.filter((s) => s.galleryId !== id);
    if (state.settings.activeGalleryId === id) {
      state.settings.activeGalleryId = null;
      if (state.settings.playbackMode === 'gallery') {
        state.settings.playbackMode = 'shuffle_all';
      }
    }
    persistAndBroadcast('library:updated', publicState());
    res.json({ ok: true });
  });

  app.put('/api/schedules', (req: Request, res: Response) => {
    const rawRules = Array.isArray(req.body?.schedules) ? req.body.schedules : null;
    if (!rawRules) {
      res.status(400).json({ error: 'Expected schedules array' });
      return;
    }
    const validGalleryIds = new Set(state.galleries.map((g) => g.id));
    const sanitized: ScheduleRule[] = [];
    for (const r of rawRules) {
      if (!r || typeof r !== 'object') continue;
      if (typeof r.galleryId !== 'string' || !validGalleryIds.has(r.galleryId)) continue;
      const days: number[] = Array.isArray(r.daysOfWeek)
        ? r.daysOfWeek.filter((d: unknown): d is number => typeof d === 'number' && d >= 0 && d <= 6)
        : [0, 1, 2, 3, 4, 5, 6];
      sanitized.push({
        id: typeof r.id === 'string' && r.id.trim() ? r.id.trim().slice(0, 64) : `sched-${crypto.randomUUID()}`,
        galleryId: r.galleryId,
        label: typeof r.label === 'string' && r.label.trim() ? r.label.trim().slice(0, 80) : 'Scheduled Gallery',
        daysOfWeek: days.length > 0 ? Array.from(new Set<number>(days)).sort((a, b) => a - b) : [0, 1, 2, 3, 4, 5, 6],
        startTime: sanitizeTime(r.startTime, '08:00'),
        endTime: sanitizeTime(r.endTime, '20:00'),
        enabled: Boolean(r.enabled),
      });
    }
    state.schedules = sanitized;
    persistAndBroadcast('library:updated', publicState());
    res.json({ schedules: state.schedules });
  });

  app.post('/api/upload', upload.array('files', MAX_UPLOAD_FILES), async (req: Request, res: Response) => {
    const files = (req.files as Express.Multer.File[]) || [];
    const preSkipped = ((req as UploadRequest).skippedUploads || []).slice();
    if (files.length === 0 && preSkipped.length === 0) {
      res.status(400).json({ error: 'No files uploaded' });
      return;
    }

    const sourceParam: PhotoSource = req.body?.source === 'drive' ? 'drive' : 'upload';
    const validGalleryIds = new Set(state.galleries.map((g) => g.id));
    let galleryIds: string[] = [];
    if (typeof req.body?.galleryIds === 'string' && req.body.galleryIds.trim()) {
      try {
        const parsed = JSON.parse(req.body.galleryIds);
        if (Array.isArray(parsed)) {
          galleryIds = parsed.filter((id): id is string => typeof id === 'string' && validGalleryIds.has(id));
        }
      } catch {
        galleryIds = req.body.galleryIds
          .split(',')
          .map((s: string) => s.trim())
          .filter((id: string) => validGalleryIds.has(id));
      }
    }

    const added: PhotoItem[] = [];
    const skippedDetails: SkippedUploadDetail[] = [...preSkipped];
    const recordSkip = (filename: string, reason: string) => {
      skippedDetails.push({
        filename: path.basename(filename || 'unknown').slice(0, 180),
        reason,
      });
    };
    let convertedCount = 0;
    let trimmedCount = 0;

    try {
      for (const file of files) {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const displayName = path.basename(file.originalname || 'unknown').slice(0, 180);

        if (ext !== '.zip' && file.size > MAX_SINGLE_FILE_BYTES) {
          recordSkip(displayName, 'Exceeds 150 MB file limit');
          continue;
        }

        if (ext === '.zip') {
          try {
            const zip = new AdmZip(file.path);
            const entries = zip.getEntries();
            if (entries.length > MAX_ZIP_ENTRIES * 2) {
              recordSkip(displayName, 'Archive contains too many entries');
              continue;
            }
            let extractedCount = 0;
            let totalBytes = 0;
            for (const entry of entries) {
              if (entry.isDirectory) continue;
              const entryName = entry.entryName;
              const entryBase = path.basename(entryName);
              if (
                entryName.includes('__MACOSX') ||
                entryBase.startsWith('.') ||
                IGNORED_ZIP_BASENAMES.has(entryBase.toLowerCase())
              ) {
                continue;
              }
              const entryExt = path.extname(entryBase).toLowerCase();
              if (!ALLOWED_MEDIA_EXTENSIONS.has(entryExt)) {
                recordSkip(
                  entryBase,
                  entryExt ? `Unsupported file format in ZIP (${entryExt})` : 'Unsupported file in ZIP'
                );
                continue;
              }
              if (entry.header.size > MAX_ZIP_ENTRY_BYTES) {
                recordSkip(entryBase, 'Exceeds 100 MB ZIP entry limit');
                continue;
              }
              if (extractedCount >= MAX_ZIP_ENTRIES || totalBytes + entry.header.size > MAX_ZIP_TOTAL_BYTES) {
                recordSkip(entryBase, 'ZIP extraction limit reached');
                break;
              }
              const buf = entry.getData();
              totalBytes += buf.length;
              if (ALLOWED_VIDEO_EXTENSIONS.has(entryExt)) {
                const entryTmp = path.resolve(TMP_DIR, `zip-${crypto.randomUUID()}${entryExt}`);
                if (!entryTmp.startsWith(TMP_DIR + path.sep)) continue;
                try {
                  fs.writeFileSync(entryTmp, buf);
                  const savedVid = await saveVideoFile(entryTmp, entryBase, galleryIds, sourceParam);
                  if (savedVid) {
                    added.push(savedVid.item);
                    if (savedVid.trimmed) trimmedCount += 1;
                    extractedCount += 1;
                  } else {
                    recordSkip(entryBase, 'Invalid or unsupported video codec');
                  }
                } finally {
                  safeUnlinkTmp(entryTmp);
                }
              } else {
                const saved = await saveImageBuffer(buf, entryBase, galleryIds, sourceParam);
                if (saved.item) {
                  added.push(saved.item);
                  if (saved.converted) convertedCount += 1;
                  extractedCount += 1;
                } else {
                  recordSkip(entryBase, saved.reason);
                }
              }
            }
          } catch (err) {
            console.warn('ZIP extraction failed:', err);
            recordSkip(displayName, 'Invalid or corrupted ZIP archive');
          }
        } else if (ALLOWED_VIDEO_EXTENSIONS.has(ext)) {
          const savedVid = await saveVideoFile(file.path, displayName, galleryIds, sourceParam);
          if (savedVid) {
            added.push(savedVid.item);
            if (savedVid.trimmed) trimmedCount += 1;
          } else {
            recordSkip(displayName, 'Invalid or unsupported video file');
          }
        } else {
          const buf = fs.readFileSync(file.path);
          const saved = await saveImageBuffer(buf, displayName, galleryIds, sourceParam, file.path);
          if (saved.item) {
            added.push(saved.item);
            if (saved.converted) convertedCount += 1;
          } else {
            recordSkip(displayName, saved.reason);
          }
        }
      }
    } finally {
      for (const file of files) {
        safeUnlinkTmp(file.path);
      }
    }

    if (added.length > 0) {
      state.photos.unshift(...added);
      persistAndBroadcast('library:updated', publicState());
      if (state.settings.nestPrewarmOnUpload) {
        prewarmPhotosInBackground(added);
      }
    }

    res.status(201).json({
      addedCount: added.length,
      convertedCount,
      trimmedCount,
      added,
      skipped: skippedDetails.map((s) => `${s.filename} (${s.reason})`),
      skippedDetails,
    });
  });

  app.patch('/api/photos/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const photo = state.photos.find((p) => p.id === id);
    if (!photo) {
      res.status(404).json({ error: 'Photo not found' });
      return;
    }
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      photo.title = req.body.title.trim().slice(0, 120);
    }
    if (Array.isArray(req.body?.galleryIds)) {
      const valid = new Set(state.galleries.map((g) => g.id));
      photo.galleryIds = req.body.galleryIds.filter(
        (gid: unknown): gid is string => typeof gid === 'string' && valid.has(gid)
      );
    }
    if (req.body?.focalPoint !== undefined) {
      if (req.body.focalPoint === null) {
        delete photo.focalPoint;
      } else if (
        typeof req.body.focalPoint === 'object' &&
        req.body.focalPoint !== null &&
        typeof req.body.focalPoint.x === 'number' &&
        typeof req.body.focalPoint.y === 'number' &&
        Number.isFinite(req.body.focalPoint.x) &&
        Number.isFinite(req.body.focalPoint.y)
      ) {
        const x = Math.round(Math.min(100, Math.max(0, req.body.focalPoint.x)) * 10) / 10;
        const y = Math.round(Math.min(100, Math.max(0, req.body.focalPoint.y)) * 10) / 10;
        if (Math.abs(x - 50) < 0.1 && Math.abs(y - 50) < 0.1) {
          delete photo.focalPoint;
        } else {
          photo.focalPoint = { x, y };
        }
      } else {
        res.status(400).json({ error: 'Invalid focalPoint coordinates' });
        return;
      }
    }
    persistAndBroadcast('library:updated', publicState());
    res.json(photo);
  });

  app.post('/api/photos/bulk-assign', (req: Request, res: Response) => {
    const photoIds = Array.isArray(req.body?.photoIds) ? (req.body.photoIds as string[]) : [];
    const galleryId = typeof req.body?.galleryId === 'string' ? req.body.galleryId : '';
    const action = req.body?.action === 'remove' ? 'remove' : 'add';
    if (!state.galleries.some((g) => g.id === galleryId)) {
      res.status(400).json({ error: 'Invalid gallery id' });
      return;
    }
    const idSet = new Set(photoIds);
    for (const photo of state.photos) {
      if (!idSet.has(photo.id)) continue;
      if (action === 'add' && !photo.galleryIds.includes(galleryId)) {
        photo.galleryIds.push(galleryId);
      } else if (action === 'remove') {
        photo.galleryIds = photo.galleryIds.filter((g) => g !== galleryId);
      }
    }
    persistAndBroadcast('library:updated', publicState());
    res.json({ ok: true });
  });

  app.post('/api/photos/bulk-delete', (req: Request, res: Response) => {
    const photoIds = Array.isArray(req.body?.photoIds) ? (req.body.photoIds as string[]) : [];
    const idSet = new Set(photoIds);
    const removed = state.photos.filter((p) => idSet.has(p.id));
    for (const photo of removed) {
      safeUnlinkUpload(photo.url);
      safeUnlinkUpload(photo.posterUrl);
      safeUnlinkNestCacheForPhoto(photo.id);
    }
    state.photos = state.photos.filter((p) => !idSet.has(p.id));
    persistAndBroadcast('library:updated', publicState());
    res.json({ deletedCount: removed.length });
  });

  app.delete('/api/photos/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const target = state.photos.find((p) => p.id === id);
    if (!target) {
      res.status(404).json({ error: 'Photo not found' });
      return;
    }
    safeUnlinkUpload(target.url);
    safeUnlinkUpload(target.posterUrl);
    safeUnlinkNestCacheForPhoto(target.id);
    state.photos = state.photos.filter((p) => p.id !== id);
    persistAndBroadcast('library:updated', publicState());
    res.json({ ok: true });
  });

  app.post('/api/reset-samples', (_req: Request, res: Response) => {
    const seed = buildSeedState();
    const existingUrls = new Set(state.photos.map((p) => p.url));
    let restored = 0;
    for (const sp of seed.photos) {
      if (!existingUrls.has(sp.url)) {
        state.photos.push(sp);
        restored += 1;
      }
    }
    for (const sg of seed.galleries) {
      if (!state.galleries.some((g) => g.id === sg.id)) {
        state.galleries.push(sg);
      }
    }
    persistAndBroadcast('library:updated', publicState());
    res.json({ restored, total: state.photos.length });
  });

  app.get('/api/weather/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    if (q.length < 2) {
      res.json({ results: [] });
      return;
    }
    try {
      const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
      url.searchParams.set('name', q);
      url.searchParams.set('count', '6');
      url.searchParams.set('language', 'en');
      url.searchParams.set('format', 'json');
      const upstream = await fetch(url.toString(), { signal: AbortSignal.timeout(7000) });
      if (!upstream.ok) {
        res.status(502).json({ error: 'Weather geocoding unavailable' });
        return;
      }
      const data = (await upstream.json()) as {
        results?: Array<{
          name: string;
          country?: string;
          admin1?: string;
          latitude: number;
          longitude: number;
        }>;
      };
      const results = (data.results || []).map((r) => ({
        name: r.name,
        country: r.country || '',
        admin1: r.admin1,
        latitude: r.latitude,
        longitude: r.longitude,
      }));
      res.json({ results });
    } catch {
      res.status(502).json({ error: 'Unable to reach weather geocoding service' });
    }
  });

  app.get('/api/weather', async (req: Request, res: Response) => {
    const latRaw = Number.parseFloat(String(req.query.lat ?? state.settings.weatherLat));
    const lonRaw = Number.parseFloat(String(req.query.lon ?? state.settings.weatherLon));
    const unit: 'C' | 'F' = req.query.unit === 'F' ? 'F' : req.query.unit === 'C' ? 'C' : state.settings.weatherUnit;
    const city =
      typeof req.query.city === 'string' && req.query.city.trim()
        ? req.query.city.trim().slice(0, 80)
        : state.settings.weatherCity;

    if (!Number.isFinite(latRaw) || !Number.isFinite(lonRaw) || latRaw < -90 || latRaw > 90 || lonRaw < -180 || lonRaw > 180) {
      res.status(400).json({ error: 'Invalid coordinates' });
      return;
    }

    const cacheKey = `${latRaw.toFixed(2)},${lonRaw.toFixed(2)},${unit}`;
    const cached = weatherCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ ...cached.data, city });
      return;
    }

    try {
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.searchParams.set('latitude', latRaw.toFixed(4));
      url.searchParams.set('longitude', lonRaw.toFixed(4));
      url.searchParams.set(
        'current',
        'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m'
      );
      url.searchParams.set('temperature_unit', unit === 'F' ? 'fahrenheit' : 'celsius');
      url.searchParams.set('wind_speed_unit', unit === 'F' ? 'mph' : 'kmh');
      const upstream = await fetch(url.toString(), { signal: AbortSignal.timeout(7000) });
      if (!upstream.ok) {
        res.status(502).json({ error: 'Weather service unavailable' });
        return;
      }
      const json = (await upstream.json()) as {
        current?: {
          temperature_2m: number;
          apparent_temperature: number;
          relative_humidity_2m: number;
          is_day: number;
          weather_code: number;
          wind_speed_10m: number;
        };
      };
      if (!json.current) {
        res.status(502).json({ error: 'Missing weather data' });
        return;
      }
      const payload: WeatherData = {
        city,
        temperature: Math.round(json.current.temperature_2m),
        apparentTemperature: Math.round(json.current.apparent_temperature),
        humidity: Math.round(json.current.relative_humidity_2m),
        windSpeed: Math.round(json.current.wind_speed_10m),
        weatherCode: json.current.weather_code,
        condition: wmoConditionText(json.current.weather_code),
        isDay: json.current.is_day === 1,
        unit,
        updatedAt: new Date().toISOString(),
      };
      weatherCache.set(cacheKey, { data: payload, expiresAt: Date.now() + 20 * 60 * 1000 });
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Unable to fetch weather forecast' });
    }
  });

  // Direct Cast & Home Assistant Dashboard Switcher routes
  app.get('/api/cast/devices', (_req: Request, res: Response) => {
    res.json(getCastOverview());
  });

  app.post('/api/cast/discover', async (_req: Request, res: Response) => {
    const result = await discoverCastDevices(state.castDevices);
    res.json(result);
  });

  app.post('/api/cast/status', async (_req: Request, res: Response) => {
    await castManager.refreshAllStatuses();
    res.json(getCastOverview());
  });

  app.post('/api/cast/devices', (req: Request, res: Response) => {
    if (state.castDevices.length >= MAX_SAVED_CAST_DEVICES) {
      res.status(400).json({ error: `Maximum of ${MAX_SAVED_CAST_DEVICES} saved Cast displays reached.` });
      return;
    }

    const hostCheck = validateCastHost(req.body?.host);
    if (!hostCheck.ok) {
      res.status(400).json({ error: hostCheck.error });
      return;
    }

    const dashCheck = validateHttpUrl(req.body?.dashboardUrl ?? '', {
      allowEmpty: true,
      label: 'Home Assistant Dashboard URL',
    });
    if (!dashCheck.ok) {
      res.status(400).json({ error: dashCheck.error });
      return;
    }

    const folioCheck = validateHttpUrl(req.body?.folioUrlOverride ?? '', {
      allowEmpty: true,
      label: 'Custom Folio URL',
    });
    if (!folioCheck.ok) {
      res.status(400).json({ error: folioCheck.error });
      return;
    }

    const port = validateCastPort(req.body?.port, 8009);
    const duplicate = state.castDevices.find(
      (d) => d.host.toLowerCase() === hostCheck.value && d.port === port
    );
    if (duplicate) {
      res.status(409).json({ error: `A display with ${hostCheck.value}:${port} is already saved ("${duplicate.name}").` });
      return;
    }

    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const name = rawName || hostCheck.value;
    const model =
      typeof req.body?.model === 'string' && req.body.model.trim()
        ? req.body.model.trim().slice(0, 80)
        : undefined;
    const autoReturnMinutes = validateCastAutoReturnMinutes(req.body?.autoReturnMinutes, 5);
    const makeDefault = Boolean(req.body?.isDefault) || state.castDevices.length === 0;

    if (makeDefault) {
      for (const existing of state.castDevices) {
        existing.isDefault = false;
      }
    }

    const device: CastDevice = {
      id: `cast-${crypto.randomUUID().slice(0, 8)}`,
      name,
      host: hostCheck.value,
      port,
      model,
      dashboardUrl: dashCheck.value,
      folioUrlOverride: folioCheck.value,
      autoReturnMinutes,
      isDefault: makeDefault,
      createdAt: new Date().toISOString(),
    };

    state.castDevices.push(device);
    saveStateAtomic(state);
    const overview = getCastOverview();
    broadcast('cast:updated', overview, 'manager');
    res.status(201).json({
      device: castManager.getDeviceWithStatus(device),
      overview,
    });
  });

  app.patch('/api/cast/devices/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const target = state.castDevices.find((d) => d.id === id);
    if (!target) {
      res.status(404).json({ error: 'Cast display not found.' });
      return;
    }

    if (req.body?.host !== undefined) {
      const hostCheck = validateCastHost(req.body.host);
      if (!hostCheck.ok) {
        res.status(400).json({ error: hostCheck.error });
        return;
      }
      const nextPort = req.body?.port !== undefined ? validateCastPort(req.body.port, target.port) : target.port;
      const conflict = state.castDevices.find(
        (d) => d.id !== id && d.host.toLowerCase() === hostCheck.value && d.port === nextPort
      );
      if (conflict) {
        res.status(409).json({ error: `Another display ("${conflict.name}") already uses ${hostCheck.value}:${nextPort}.` });
        return;
      }
      target.host = hostCheck.value;
      target.port = nextPort;
    } else if (req.body?.port !== undefined) {
      target.port = validateCastPort(req.body.port, target.port);
    }

    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      target.name = req.body.name.trim().slice(0, 80);
    }
    if (req.body?.model !== undefined) {
      target.model =
        typeof req.body.model === 'string' && req.body.model.trim()
          ? req.body.model.trim().slice(0, 80)
          : undefined;
    }
    if (req.body?.dashboardUrl !== undefined) {
      const dashCheck = validateHttpUrl(req.body.dashboardUrl, {
        allowEmpty: true,
        label: 'Home Assistant Dashboard URL',
      });
      if (!dashCheck.ok) {
        res.status(400).json({ error: dashCheck.error });
        return;
      }
      target.dashboardUrl = dashCheck.value;
    }
    if (req.body?.folioUrlOverride !== undefined) {
      const folioCheck = validateHttpUrl(req.body.folioUrlOverride, {
        allowEmpty: true,
        label: 'Custom Folio URL',
      });
      if (!folioCheck.ok) {
        res.status(400).json({ error: folioCheck.error });
        return;
      }
      target.folioUrlOverride = folioCheck.value;
    }
    if (req.body?.autoReturnMinutes !== undefined) {
      target.autoReturnMinutes = validateCastAutoReturnMinutes(req.body.autoReturnMinutes, target.autoReturnMinutes);
    }
    if (req.body?.isDefault === true) {
      for (const d of state.castDevices) {
        d.isDefault = d.id === id;
      }
    }

    saveStateAtomic(state);
    const overview = getCastOverview();
    broadcast('cast:updated', overview, 'manager');
    res.json({
      device: castManager.getDeviceWithStatus(target),
      overview,
    });
  });

  app.delete('/api/cast/devices/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const target = state.castDevices.find((d) => d.id === id);
    if (!target) {
      res.status(404).json({ error: 'Cast display not found.' });
      return;
    }
    castManager.removeDeviceRuntime(id);
    state.castDevices = state.castDevices.filter((d) => d.id !== id);
    if (state.castDevices.length > 0 && !state.castDevices.some((d) => d.isDefault)) {
      state.castDevices[0].isDefault = true;
    }
    saveStateAtomic(state);
    const overview = getCastOverview();
    broadcast('cast:updated', overview, 'manager');
    res.json({ ok: true, overview });
  });

  app.post('/api/cast/devices/:id/folio', async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!state.castDevices.some((d) => d.id === id)) {
      res.status(404).json({ error: 'Cast display not found.' });
      return;
    }
    try {
      const device = await castManager.castFolio(id);
      res.json({ ok: true, device, overview: getCastOverview() });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to cast Folio.',
        overview: getCastOverview(),
      });
    }
  });

  app.post('/api/cast/devices/:id/dashboard', async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!state.castDevices.some((d) => d.id === id)) {
      res.status(404).json({ error: 'Cast display not found.' });
      return;
    }
    try {
      const returnMinutesOverride =
        req.body?.returnMinutes !== undefined ? Number(req.body.returnMinutes) : undefined;
      const urlOverride = typeof req.body?.url === 'string' ? req.body.url : undefined;
      const device = await castManager.castDashboard(id, {
        returnMinutesOverride: Number.isFinite(returnMinutesOverride) ? returnMinutesOverride : undefined,
        urlOverride,
      });
      res.json({ ok: true, device, overview: getCastOverview() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to cast dashboard.';
      const status = msg.includes('Dashboard URL') || msg.includes('http://') ? 400 : 502;
      res.status(status).json({ error: msg, overview: getCastOverview() });
    }
  });

  app.post('/api/cast/devices/:id/stop', async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!state.castDevices.some((d) => d.id === id)) {
      res.status(404).json({ error: 'Cast display not found.' });
      return;
    }
    try {
      const device = await castManager.stopDevice(id);
      res.json({ ok: true, device, overview: getCastOverview() });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to stop casting.',
        overview: getCastOverview(),
      });
    }
  });

  // Convenience default-device webhook endpoints for Home Assistant rest_command automations
  app.post('/api/cast/folio', async (req: Request, res: Response) => {
    const deviceId =
      typeof req.body?.deviceId === 'string'
        ? req.body.deviceId
        : typeof req.query.deviceId === 'string'
        ? req.query.deviceId
        : null;
    try {
      const device = await castManager.castFolio(deviceId);
      res.json({ ok: true, device, overview: getCastOverview() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to cast Folio.';
      res.status(msg.includes('No saved Cast') ? 404 : 502).json({ error: msg, overview: getCastOverview() });
    }
  });

  app.post('/api/cast/dashboard', async (req: Request, res: Response) => {
    const deviceId =
      typeof req.body?.deviceId === 'string'
        ? req.body.deviceId
        : typeof req.query.deviceId === 'string'
        ? req.query.deviceId
        : null;
    try {
      const rawReturn = req.body?.returnMinutes ?? req.query.returnMinutes;
      const parsedReturn = rawReturn !== undefined ? Number(rawReturn) : undefined;
      const urlOverride =
        typeof req.body?.url === 'string'
          ? req.body.url
          : typeof req.query.url === 'string'
          ? req.query.url
          : undefined;
      const device = await castManager.castDashboard(deviceId, {
        returnMinutesOverride: Number.isFinite(parsedReturn) ? parsedReturn : undefined,
        urlOverride,
      });
      res.json({ ok: true, device, overview: getCastOverview() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to cast dashboard.';
      const status = msg.includes('No saved Cast')
        ? 404
        : msg.includes('Dashboard URL') || msg.includes('http://')
        ? 400
        : 502;
      res.status(status).json({ error: msg, overview: getCastOverview() });
    }
  });

  app.post('/api/cast/stop', async (req: Request, res: Response) => {
    const deviceId =
      typeof req.body?.deviceId === 'string'
        ? req.body.deviceId
        : typeof req.query.deviceId === 'string'
        ? req.query.deviceId
        : null;
    try {
      const device = await castManager.stopDevice(deviceId);
      res.json({ ok: true, device, overview: getCastOverview() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to stop casting.';
      res.status(msg.includes('No saved Cast') ? 404 : 502).json({ error: msg, overview: getCastOverview() });
    }
  });

  // Upload error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Server error:', err.message);
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'File exceeds the maximum upload size limit' });
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        res.status(400).json({ error: `Too many files in one request (max ${MAX_UPLOAD_FILES})` });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    res.status(400).json({ error: err.message || 'Request failed' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Folio server running on http://0.0.0.0:${PORT} (data: ${DATA_DIR})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Folio server:', err);
  process.exit(1);
});
