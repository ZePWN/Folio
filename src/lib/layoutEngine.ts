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
