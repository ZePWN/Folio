import { isVideoItem } from '../shared/types';
import type { AspectRatioMode, PhotoItem } from '../shared/types';

export interface CellRect {
  id: string;
  // Normalized coordinates (0..1)
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MagazineTemplate {
  id: string;
  name: string;
  minPanels: number;
  preferredOrientations: Array<'landscape' | 'portrait' | 'any'>;
  cells: CellRect[];
}

export interface AspectMatchOptions {
  enabled: boolean;
  mode: AspectRatioMode;
}

export const DEFAULT_ASPECT_MATCH_OPTIONS: AspectMatchOptions = {
  enabled: true,
  mode: 'balanced',
};

type OrientationZone = 'portrait' | 'square' | 'landscape';

const SQUARE_MIN_RATIO = 0.82;
const SQUARE_MAX_RATIO = 1.22;

interface AspectModeConfig {
  crossPenalty: number;
  maxLogMismatch: number;
  jitter: number;
  templateTolerance: number;
}

function getAspectModeConfig(options: AspectMatchOptions): AspectModeConfig {
  if (!options.enabled) {
    return { crossPenalty: 0, maxLogMismatch: Infinity, jitter: 0.9, templateTolerance: Infinity };
  }
  if (options.mode === 'relaxed') {
    return { crossPenalty: 0.35, maxLogMismatch: Infinity, jitter: 0.28, templateTolerance: 0.32 };
  }
  if (options.mode === 'strict') {
    return { crossPenalty: 2.8, maxLogMismatch: 0.28, jitter: 0.08, templateTolerance: 0.14 };
  }
  // Balanced (default)
  return { crossPenalty: 1.15, maxLogMismatch: 0.42, jitter: 0.18, templateTolerance: 0.22 };
}

export function getOrientationZone(ratio: number): OrientationZone {
  const safe = Math.max(ratio, 0.1);
  if (safe < SQUARE_MIN_RATIO) return 'portrait';
  if (safe <= SQUARE_MAX_RATIO) return 'square';
  return 'landscape';
}

export function isCrossOrientation(photoRatio: number, frameRatio: number): boolean {
  const frameZone = getOrientationZone(frameRatio);
  if (frameZone === 'square') return false;
  const photoZone = getOrientationZone(photoRatio);
  if (photoZone === 'square') return false;
  return photoZone !== frameZone;
}

// Curated editorial magazine spreads for balanced dynamic composition
export const MAGAZINE_TEMPLATES: MagazineTemplate[] = [
  {
    id: 'hero-single',
    name: 'Full Bleed Solo',
    minPanels: 1,
    preferredOrientations: ['any'],
    cells: [{ id: 'c0', x: 0, y: 0, w: 1, h: 1 }],
  },
  {
    id: 'diptych-even',
    name: 'Diptych Split',
    minPanels: 2,
    preferredOrientations: ['landscape', 'portrait'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 0.5, h: 1 },
      { id: 'c1', x: 0.5, y: 0, w: 0.5, h: 1 },
    ],
  },
  {
    id: 'diptych-editorial-left',
    name: 'Editorial Left',
    minPanels: 2,
    preferredOrientations: ['landscape', 'any'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 0.64, h: 1 },
      { id: 'c1', x: 0.64, y: 0, w: 0.36, h: 1 },
    ],
  },
  {
    id: 'diptych-editorial-right',
    name: 'Editorial Right',
    minPanels: 2,
    preferredOrientations: ['landscape', 'any'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 0.36, h: 1 },
      { id: 'c1', x: 0.36, y: 0, w: 0.64, h: 1 },
    ],
  },
  {
    id: 'diptych-stacked',
    name: 'Horizon Stack',
    minPanels: 2,
    preferredOrientations: ['portrait'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 1, h: 0.5 },
      { id: 'c1', x: 0, y: 0.5, w: 1, h: 0.5 },
    ],
  },
  {
    id: 'triptych-feature-left',
    name: 'Feature + Stack',
    minPanels: 3,
    preferredOrientations: ['landscape'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 0.6, h: 1 },
      { id: 'c1', x: 0.6, y: 0, w: 0.4, h: 0.5 },
      { id: 'c2', x: 0.6, y: 0.5, w: 0.4, h: 0.5 },
    ],
  },
  {
    id: 'triptych-feature-right',
    name: 'Stack + Feature',
    minPanels: 3,
    preferredOrientations: ['landscape'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 0.4, h: 0.52 },
      { id: 'c1', x: 0, y: 0.52, w: 0.4, h: 0.48 },
      { id: 'c2', x: 0.4, y: 0, w: 0.6, h: 1 },
    ],
  },
  {
    id: 'triptych-columns',
    name: 'Three Columns',
    minPanels: 3,
    preferredOrientations: ['landscape'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 0.34, h: 1 },
      { id: 'c1', x: 0.34, y: 0, w: 0.32, h: 1 },
      { id: 'c2', x: 0.66, y: 0, w: 0.34, h: 1 },
    ],
  },
  {
    id: 'triptych-panorama-top',
    name: 'Cinema + Pair',
    minPanels: 3,
    preferredOrientations: ['portrait', 'landscape'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 1, h: 0.58 },
      { id: 'c1', x: 0, y: 0.58, w: 0.5, h: 0.42 },
      { id: 'c2', x: 0.5, y: 0.58, w: 0.5, h: 0.42 },
    ],
  },
  {
    id: 'quad-editorial-asymmetric',
    name: 'Magazine Spread',
    minPanels: 4,
    preferredOrientations: ['landscape'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 0.46, h: 0.62 },
      { id: 'c1', x: 0.46, y: 0, w: 0.24, h: 0.62 },
      { id: 'c2', x: 0.7, y: 0, w: 0.3, h: 1 },
      { id: 'c3', x: 0, y: 0.62, w: 0.7, h: 0.38 },
    ],
  },
  {
    id: 'quad-gallery-grid',
    name: 'Balanced Quartet',
    minPanels: 4,
    preferredOrientations: ['landscape', 'portrait'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 0.58, h: 0.54 },
      { id: 'c1', x: 0.58, y: 0, w: 0.42, h: 0.54 },
      { id: 'c2', x: 0, y: 0.54, w: 0.38, h: 0.46 },
      { id: 'c3', x: 0.38, y: 0.54, w: 0.62, h: 0.46 },
    ],
  },
  {
    id: 'quad-staggered',
    name: 'Offset Folio',
    minPanels: 4,
    preferredOrientations: ['landscape'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 0.32, h: 1 },
      { id: 'c1', x: 0.32, y: 0, w: 0.68, h: 0.56 },
      { id: 'c2', x: 0.32, y: 0.56, w: 0.36, h: 0.44 },
      { id: 'c3', x: 0.68, y: 0.56, w: 0.32, h: 0.44 },
    ],
  },
  {
    id: 'quint-bento',
    name: 'Monograph Quintet',
    minPanels: 5,
    preferredOrientations: ['landscape'],
    cells: [
      { id: 'c0', x: 0, y: 0, w: 0.46, h: 0.6 },
      { id: 'c1', x: 0.46, y: 0, w: 0.27, h: 0.6 },
      { id: 'c2', x: 0.73, y: 0, w: 0.27, h: 0.6 },
      { id: 'c3', x: 0, y: 0.6, w: 0.34, h: 0.4 },
      { id: 'c4', x: 0.34, y: 0.6, w: 0.66, h: 0.4 },
    ],
  },
];

const CLEAN_TEMPLATES: MagazineTemplate[] = MAGAZINE_TEMPLATES;

export function cellAspectRatio(cell: CellRect, viewportW: number, viewportH: number): number {
  const safeW = Math.max(viewportW, 1);
  const safeH = Math.max(viewportH, 1);
  return (cell.w * safeW) / Math.max(cell.h * safeH, 1);
}

/**
 * Aspect distortion score using symmetric log ratio so 2:1 vs 1:1 equals 1:2 vs 1:1.
 * Lower is a better visual fit with less cropping.
 */
export function aspectMismatch(photoRatio: number, targetRatio: number): number {
  const p = Math.max(photoRatio, 0.1);
  const t = Math.max(targetRatio, 0.1);
  return Math.abs(Math.log(p / t));
}

function photoFrameScore(
  photoRatio: number,
  frameRatio: number,
  options: AspectMatchOptions
): number {
  const cfg = getAspectModeConfig(options);
  const mismatch = aspectMismatch(photoRatio, frameRatio);
  const cross = isCrossOrientation(photoRatio, frameRatio) ? cfg.crossPenalty : 0;
  return mismatch + cross;
}

function isAcceptableFit(
  photoRatio: number,
  frameRatio: number,
  options: AspectMatchOptions
): boolean {
  const cfg = getAspectModeConfig(options);
  if (!options.enabled || !Number.isFinite(cfg.maxLogMismatch)) return true;
  // Near-square frames accept any orientation freely
  if (getOrientationZone(frameRatio) === 'square') return true;
  if (isCrossOrientation(photoRatio, frameRatio)) return false;
  return aspectMismatch(photoRatio, frameRatio) <= cfg.maxLogMismatch;
}

function scoreTemplateFit(
  template: MagazineTemplate,
  pool: PhotoItem[],
  viewportW: number,
  viewportH: number,
  options: AspectMatchOptions
): number {
  if (pool.length === 0) return 0;
  const used = new Set<string>();
  let usedVideo = false;
  let total = 0;

  for (const cell of template.cells) {
    const targetRatio = cellAspectRatio(cell, viewportW, viewportH);
    let bestScore = Infinity;
    let bestPhoto: PhotoItem | null = null;

    for (const photo of pool) {
      if (used.has(photo.id)) continue;
      if (usedVideo && isVideoItem(photo)) continue;
      const score = photoFrameScore(photo.aspectRatio || 1.5, targetRatio, options);
      if (score < bestScore) {
        bestScore = score;
        bestPhoto = photo;
      }
    }

    if (bestPhoto === null) {
      for (const photo of pool) {
        if (usedVideo && isVideoItem(photo)) continue;
        const score = photoFrameScore(photo.aspectRatio || 1.5, targetRatio, options);
        if (score < bestScore) {
          bestScore = score;
          bestPhoto = photo;
        }
      }
    }

    if (bestPhoto) {
      used.add(bestPhoto.id);
      if (isVideoItem(bestPhoto)) usedVideo = true;
    }

    total += Number.isFinite(bestScore) ? bestScore : 0;
  }

  return total / Math.max(template.cells.length, 1);
}

export function pickTemplate(
  photoCount: number,
  maxPanels: number,
  viewportW: number,
  viewportH: number,
  previousTemplateId?: string,
  pool?: PhotoItem[],
  aspectOptions: AspectMatchOptions = DEFAULT_ASPECT_MATCH_OPTIONS
): MagazineTemplate {
  const videoCount = pool ? pool.filter((p) => isVideoItem(p)).length : 0;
  const imageCount = pool ? pool.length - videoCount : photoCount;
  const maxDistinctMedia =
    pool && pool.length > 0 ? imageCount + (videoCount > 0 ? 1 : 0) : photoCount;
  const effectiveMax = Math.min(Math.max(1, maxPanels), Math.max(1, maxDistinctMedia));
  const orientation = viewportW >= viewportH ? 'landscape' : 'portrait';

  let candidates = CLEAN_TEMPLATES.filter((t) => t.cells.length <= effectiveMax);
  // Prefer richer multi-panel spreads when enough photos exist
  if (effectiveMax >= 3) {
    const rich = candidates.filter((t) => t.cells.length >= 2);
    if (rich.length > 0) candidates = rich;
  }
  const oriented = candidates.filter(
    (t) => t.preferredOrientations.includes('any') || t.preferredOrientations.includes(orientation)
  );
  if (oriented.length > 0) candidates = oriented;

  const nonRepeating = candidates.filter((t) => t.id !== previousTemplateId);
  const basePool = nonRepeating.length > 0 ? nonRepeating : candidates;

  if (!aspectOptions.enabled || !pool || pool.length === 0) {
    return basePool[Math.floor(Math.random() * basePool.length)] || CLEAN_TEMPLATES[0];
  }

  const cfg = getAspectModeConfig(aspectOptions);
  const scored = basePool
    .map((tpl) => ({
      tpl,
      score: scoreTemplateFit(tpl, pool, viewportW, viewportH, aspectOptions),
    }))
    .sort((a, b) => a.score - b.score);

  const bestScore = scored[0].score;
  const wellMatched = scored.filter((item) => item.score <= bestScore + cfg.templateTolerance);
  const pickFrom = wellMatched.length > 0 ? wellMatched : scored;

  return pickFrom[Math.floor(Math.random() * pickFrom.length)].tpl || CLEAN_TEMPLATES[0];
}

export interface SpreadSlot {
  cell: CellRect;
  photo: PhotoItem;
  revision: number;
  direction: 'left' | 'right' | 'up' | 'down';
  enterOnMount?: boolean;
}

function pickLowestScored(
  candidates: PhotoItem[],
  cellRatio: number,
  options: AspectMatchOptions,
  jitter: number
): PhotoItem {
  const scored = candidates
    .map((photo) => ({
      photo,
      score: photoFrameScore(photo.aspectRatio || 1.5, cellRatio, options) + Math.random() * jitter,
    }))
    .sort((a, b) => a.score - b.score);
  return scored[0].photo;
}

export function pickBestPhotoForCell(
  cellRatio: number,
  pool: PhotoItem[],
  excludeIds: Set<string>,
  recentIds: Set<string> = new Set(),
  aspectOptions: AspectMatchOptions = DEFAULT_ASPECT_MATCH_OPTIONS,
  disallowVideos = false
): PhotoItem {
  const filteredPool = disallowVideos ? pool.filter((p) => !isVideoItem(p)) : pool;
  const workingPool = filteredPool.length > 0 ? filteredPool : pool;
  const available = workingPool.filter((p) => !excludeIds.has(p.id));
  const source = available.length > 0 ? available : workingPool;
  const fresh = source.filter((p) => !recentIds.has(p.id));

  // Matching disabled: pure shuffle variety from unshown photos first
  if (!aspectOptions.enabled) {
    const target = fresh.length > 0 ? fresh : source;
    return target[Math.floor(Math.random() * target.length)];
  }

  const cfg = getAspectModeConfig(aspectOptions);

  // Relaxed mode: always prioritize unshown photos with gentle orientation weighting
  if (!Number.isFinite(cfg.maxLogMismatch)) {
    const target = fresh.length > 0 ? fresh : source;
    return pickLowestScored(target, cellRatio, aspectOptions, cfg.jitter);
  }

  // Balanced & Strict modes: two-stage fresh -> recent fallback to avoid bad crops
  const acceptableFresh = fresh.filter((p) =>
    isAcceptableFit(p.aspectRatio || 1.5, cellRatio, aspectOptions)
  );
  if (acceptableFresh.length > 0) {
    return pickLowestScored(acceptableFresh, cellRatio, aspectOptions, cfg.jitter);
  }

  // Allow recently shown photos (still not currently on screen) if they fit much better
  const acceptableAny = source.filter((p) =>
    isAcceptableFit(p.aspectRatio || 1.5, cellRatio, aspectOptions)
  );
  if (acceptableAny.length > 0) {
    return pickLowestScored(acceptableAny, cellRatio, aspectOptions, cfg.jitter);
  }

  // Next fallback: avoid cross-orientation even if ratio exceeds threshold
  const sameOrientFresh = fresh.filter(
    (p) => !isCrossOrientation(p.aspectRatio || 1.5, cellRatio)
  );
  if (sameOrientFresh.length > 0) {
    return pickLowestScored(sameOrientFresh, cellRatio, aspectOptions, cfg.jitter);
  }
  const sameOrientAny = source.filter(
    (p) => !isCrossOrientation(p.aspectRatio || 1.5, cellRatio)
  );
  if (sameOrientAny.length > 0) {
    return pickLowestScored(sameOrientAny, cellRatio, aspectOptions, cfg.jitter);
  }

  // Final fallback for uniform opposite-orientation libraries: closest ratio available
  return pickLowestScored(fresh.length > 0 ? fresh : source, cellRatio, aspectOptions, cfg.jitter);
}

const DIRECTIONS: Array<'left' | 'right' | 'up' | 'down'> = ['left', 'right', 'up', 'down'];

export function buildMagazineSpread(
  template: MagazineTemplate,
  pool: PhotoItem[],
  viewportW: number,
  viewportH: number,
  recentPhotoIds: Set<string>,
  baseRevision: number,
  aspectOptions: AspectMatchOptions = DEFAULT_ASPECT_MATCH_OPTIONS
): SpreadSlot[] {
  const usedInSpread = new Set<string>();
  let hasVideoOnScreen = false;
  return template.cells.map((cell, idx) => {
    const targetRatio = cellAspectRatio(cell, viewportW, viewportH);
    const photo = pickBestPhotoForCell(
      targetRatio,
      pool,
      usedInSpread,
      recentPhotoIds,
      aspectOptions,
      hasVideoOnScreen
    );
    usedInSpread.add(photo.id);
    if (isVideoItem(photo)) {
      hasVideoOnScreen = true;
    }
    return {
      cell,
      photo,
      revision: baseRevision + idx,
      direction: DIRECTIONS[(baseRevision + idx) % DIRECTIONS.length],
    };
  });
}

export function nextSwapDirection(seed: number): 'left' | 'right' | 'up' | 'down' {
  return DIRECTIONS[seed % DIRECTIONS.length];
}

export interface SplitResult {
  nextSlots: SpreadSlot[];
  croppedIndex: number;
  insertedIndex: number;
  newPhotoId: string;
}

/**
 * Smoothly crops one existing frame to introduce a newly aspect-matched panel in the carved space.
 * Preserves the cropped slot's cell.id so CSS transitions smoothly animate its frame bounds.
 */
export function splitSlotToIntroducePanel(
  slots: SpreadSlot[],
  pool: PhotoItem[],
  viewportW: number,
  viewportH: number,
  recentPhotoIds: Set<string>,
  newCellId: string,
  newRevision: number,
  avoidIndex: number | null = null,
  aspectOptions: AspectMatchOptions = DEFAULT_ASPECT_MATCH_OPTIONS
): SplitResult | null {
  if (slots.length === 0 || pool.length <= slots.length) return null;

  const hasVideoOnScreen = slots.some((s) => isVideoItem(s.photo));
  const excludeIds = new Set(slots.map((s) => s.photo.id));
  const waitingPhotos = pool.filter(
    (p) => !excludeIds.has(p.id) && (!hasVideoOnScreen || !isVideoItem(p))
  );
  if (waitingPhotos.length === 0) return null;

  const eligible = slots
    .map((slot, idx) => {
      const pxW = slot.cell.w * viewportW;
      const pxH = slot.cell.h * viewportH;
      const canSplitV = pxW >= 440 && slot.cell.w >= 0.44;
      const canSplitH = pxH >= 360 && slot.cell.h >= 0.54;
      return { slot, idx, pxW, pxH, canSplitV, canSplitH, area: slot.cell.w * slot.cell.h };
    })
    .filter((item) => item.canSplitV || item.canSplitH);

  if (eligible.length === 0) return null;

  // Prefer cropping a resting panel rather than one currently performing Ken Burns
  const preferred = eligible.filter((item) => item.idx !== avoidIndex);
  const candidates = preferred.length > 0 ? preferred : eligible;
  const ratios = [0.46, 0.5, 0.54, 0.58];

  interface SplitPlan {
    chosen: (typeof candidates)[number];
    splitVertical: boolean;
    croppedCell: CellRect;
    newCell: CellRect;
    enterDirection: 'left' | 'right' | 'up' | 'down';
    score: number;
  }

  const buildPlan = (
    item: (typeof candidates)[number],
    splitVertical: boolean,
    f: number,
    keepFirst: boolean
  ): SplitPlan => {
    const c = item.slot.cell;
    let croppedCell: CellRect;
    let newCell: CellRect;
    let enterDirection: 'left' | 'right' | 'up' | 'down';

    if (splitVertical) {
      const leftRect = { x: c.x, y: c.y, w: c.w * f, h: c.h };
      const rightRect = { x: c.x + c.w * f, y: c.y, w: c.w * (1 - f), h: c.h };
      if (keepFirst) {
        croppedCell = { ...leftRect, id: c.id };
        newCell = { ...rightRect, id: newCellId };
        enterDirection = 'left'; // Slides in from the right edge
      } else {
        croppedCell = { ...rightRect, id: c.id };
        newCell = { ...leftRect, id: newCellId };
        enterDirection = 'right'; // Slides in from the left edge
      }
    } else {
      const topRect = { x: c.x, y: c.y, w: c.w, h: c.h * f };
      const bottomRect = { x: c.x, y: c.y + c.h * f, w: c.w, h: c.h * (1 - f) };
      if (keepFirst) {
        croppedCell = { ...topRect, id: c.id };
        newCell = { ...bottomRect, id: newCellId };
        enterDirection = 'up'; // Slides in from the bottom edge
      } else {
        croppedCell = { ...bottomRect, id: c.id };
        newCell = { ...topRect, id: newCellId };
        enterDirection = 'down'; // Slides in from the top edge
      }
    }

    let score = 0;
    if (aspectOptions.enabled) {
      const croppedRatio = cellAspectRatio(croppedCell, viewportW, viewportH);
      const existingPhotoRatio = item.slot.photo.aspectRatio || 1.5;
      const keepFit = photoFrameScore(existingPhotoRatio, croppedRatio, aspectOptions);

      const newRatio = cellAspectRatio(newCell, viewportW, viewportH);
      let bestNewFit = Infinity;
      const checkPool = waitingPhotos.length > 0 ? waitingPhotos : pool;
      for (const p of checkPool) {
        const s = photoFrameScore(p.aspectRatio || 1.5, newRatio, aspectOptions);
        if (s < bestNewFit) bestNewFit = s;
      }

      // Slightly favor larger frames while protecting both existing and incoming compositions
      const areaBonus = (1 - item.area) * 0.2;
      score = keepFit * 1.15 + (Number.isFinite(bestNewFit) ? bestNewFit : 0) + areaBonus;
    } else {
      score = -item.area + Math.random() * 0.2;
    }

    return { chosen: item, splitVertical, croppedCell, newCell, enterDirection, score };
  };

  let selectedPlan: SplitPlan;
  if (aspectOptions.enabled) {
    const plans: SplitPlan[] = [];
    for (const item of candidates) {
      const f = ratios[Math.floor(Math.random() * ratios.length)];
      const keepFirst = Math.random() < 0.5;
      if (item.canSplitV) plans.push(buildPlan(item, true, f, keepFirst));
      if (item.canSplitH) plans.push(buildPlan(item, false, f, keepFirst));
    }
    plans.sort((a, b) => a.score - b.score);
    const bestScore = plans[0].score;
    const cfg = getAspectModeConfig(aspectOptions);
    const closePlans = plans.filter((p) => p.score <= bestScore + cfg.templateTolerance);
    selectedPlan = closePlans[Math.floor(Math.random() * closePlans.length)] || plans[0];
  } else {
    candidates.sort((a, b) => b.area - a.area);
    const topPool = candidates.slice(0, Math.min(2, candidates.length));
    const chosen = topPool[Math.floor(Math.random() * topPool.length)];
    let splitVertical: boolean;
    if (chosen.canSplitV && chosen.canSplitH) {
      if (chosen.pxW > chosen.pxH * 1.12) splitVertical = true;
      else if (chosen.pxH > chosen.pxW * 1.12) splitVertical = false;
      else splitVertical = Math.random() < 0.5;
    } else {
      splitVertical = chosen.canSplitV;
    }
    const f = ratios[Math.floor(Math.random() * ratios.length)];
    const keepFirst = Math.random() < 0.5;
    selectedPlan = buildPlan(chosen, splitVertical, f, keepFirst);
  }

  const newRatio = cellAspectRatio(selectedPlan.newCell, viewportW, viewportH);
  const newPhoto = pickBestPhotoForCell(
    newRatio,
    pool,
    excludeIds,
    recentPhotoIds,
    aspectOptions,
    hasVideoOnScreen
  );

  const nextSlots: SpreadSlot[] = slots.map((s, idx) =>
    idx === selectedPlan.chosen.idx
      ? { ...s, cell: selectedPlan.croppedCell, enterOnMount: false }
      : s
  );
  nextSlots.push({
    cell: selectedPlan.newCell,
    photo: newPhoto,
    revision: newRevision,
    direction: selectedPlan.enterDirection,
    enterOnMount: true,
  });

  return {
    nextSlots,
    croppedIndex: selectedPlan.chosen.idx,
    insertedIndex: nextSlots.length - 1,
    newPhotoId: newPhoto.id,
  };
}

export interface MergeResult {
  nextSlots: SpreadSlot[];
  removedSlot: SpreadSlot;
  expandedIndex: number;
}

/**
 * Merges two adjacent frames sharing an exact edge so one exits cleanly while its neighbor
 * smoothly expands to reclaim the full combined rectangle.
 */
export function mergeAdjacentSlot(
  slots: SpreadSlot[],
  preferredRemoveIndex: number | null = null
): MergeResult | null {
  if (slots.length <= 2) return null;
  const eps = 0.005;

  const pairs: Array<{ keepIdx: number; removeIdx: number; unionRect: { x: number; y: number; w: number; h: number } }> = [];

  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      const a = slots[i].cell;
      const b = slots[j].cell;

      let unionRect: { x: number; y: number; w: number; h: number } | null = null;
      // Stacked vertically (same x & w, touching top/bottom)
      if (
        Math.abs(a.x - b.x) < eps &&
        Math.abs(a.w - b.w) < eps &&
        (Math.abs(a.y + a.h - b.y) < eps || Math.abs(b.y + b.h - a.y) < eps)
      ) {
        unionRect = {
          x: Math.min(a.x, b.x),
          y: Math.min(a.y, b.y),
          w: a.w,
          h: a.h + b.h,
        };
      }
      // Side by side horizontally (same y & h, touching left/right)
      else if (
        Math.abs(a.y - b.y) < eps &&
        Math.abs(a.h - b.h) < eps &&
        (Math.abs(a.x + a.w - b.x) < eps || Math.abs(b.x + b.w - a.x) < eps)
      ) {
        unionRect = {
          x: Math.min(a.x, b.x),
          y: Math.min(a.y, b.y),
          w: a.w + b.w,
          h: a.h,
        };
      }

      if (unionRect) {
        pairs.push({ keepIdx: i, removeIdx: j, unionRect });
        pairs.push({ keepIdx: j, removeIdx: i, unionRect });
      }
    }
  }

  if (pairs.length === 0) return null;

  const matchingPreferred =
    preferredRemoveIndex !== null
      ? pairs.filter((p) => p.removeIdx === preferredRemoveIndex)
      : [];
  const pool = matchingPreferred.length > 0 ? matchingPreferred : pairs;
  const chosen = pool[Math.floor(Math.random() * pool.length)];

  const removedSlot = slots[chosen.removeIdx];
  const nextSlots: SpreadSlot[] = [];
  let expandedIndex = 0;

  for (let i = 0; i < slots.length; i += 1) {
    if (i === chosen.removeIdx) continue;
    if (i === chosen.keepIdx) {
      expandedIndex = nextSlots.length;
      nextSlots.push({
        ...slots[i],
        cell: { ...chosen.unionRect, id: slots[i].cell.id },
        enterOnMount: false,
      });
    } else {
      nextSlots.push(slots[i]);
    }
  }

  return { nextSlots, removedSlot, expandedIndex };
}

