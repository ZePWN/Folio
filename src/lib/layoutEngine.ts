import type { PhotoItem } from '../shared/types';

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

export function pickTemplate(
  photoCount: number,
  maxPanels: number,
  viewportW: number,
  viewportH: number,
  previousTemplateId?: string
): MagazineTemplate {
  const effectiveMax = Math.min(Math.max(1, maxPanels), Math.max(1, photoCount));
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
  const pool = nonRepeating.length > 0 ? nonRepeating : candidates;

  return pool[Math.floor(Math.random() * pool.length)] || CLEAN_TEMPLATES[0];
}

export interface SpreadSlot {
  cell: CellRect;
  photo: PhotoItem;
  revision: number;
  direction: 'left' | 'right' | 'up' | 'down';
  enterOnMount?: boolean;
}

export function pickBestPhotoForCell(
  cellRatio: number,
  pool: PhotoItem[],
  excludeIds: Set<string>,
  recentIds: Set<string> = new Set()
): PhotoItem {
  const available = pool.filter((p) => !excludeIds.has(p.id));
  const source = available.length > 0 ? available : pool;

  // Prefer not recently shown photos first
  const fresh = source.filter((p) => !recentIds.has(p.id));
  const candidatePool = fresh.length > 0 ? fresh : source;

  // Score by aspect fit + small random jitter so repeated layouts stay alive and varied
  const scored = candidatePool
    .map((photo) => ({
      photo,
      score: aspectMismatch(photo.aspectRatio || 1.5, cellRatio) + Math.random() * 0.22,
    }))
    .sort((a, b) => a.score - b.score);

  return scored[0].photo;
}

const DIRECTIONS: Array<'left' | 'right' | 'up' | 'down'> = ['left', 'right', 'up', 'down'];

export function buildMagazineSpread(
  template: MagazineTemplate,
  pool: PhotoItem[],
  viewportW: number,
  viewportH: number,
  recentPhotoIds: Set<string>,
  baseRevision: number
): SpreadSlot[] {
  const usedInSpread = new Set<string>();
  return template.cells.map((cell, idx) => {
    const targetRatio = cellAspectRatio(cell, viewportW, viewportH);
    const photo = pickBestPhotoForCell(targetRatio, pool, usedInSpread, recentPhotoIds);
    usedInSpread.add(photo.id);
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
  avoidIndex: number | null = null
): SplitResult | null {
  if (slots.length === 0 || pool.length <= slots.length) return null;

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

  // Pick among the larger frames so splits look balanced and editorial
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

  const ratios = [0.46, 0.5, 0.54, 0.58];
  const f = ratios[Math.floor(Math.random() * ratios.length)];
  const keepFirst = Math.random() < 0.5;
  const c = chosen.slot.cell;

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

  const excludeIds = new Set(slots.map((s) => s.photo.id));
  const newRatio = cellAspectRatio(newCell, viewportW, viewportH);
  const newPhoto = pickBestPhotoForCell(newRatio, pool, excludeIds, recentPhotoIds);

  const nextSlots: SpreadSlot[] = slots.map((s, idx) =>
    idx === chosen.idx ? { ...s, cell: croppedCell, enterOnMount: false } : s
  );
  nextSlots.push({
    cell: newCell,
    photo: newPhoto,
    revision: newRevision,
    direction: enterDirection,
    enterOnMount: true,
  });

  return {
    nextSlots,
    croppedIndex: chosen.idx,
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

