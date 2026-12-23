import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ImageIcon,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Shuffle,
  SlidersHorizontal,
  SkipForward,
  Upload,
} from 'lucide-react';
import {
  buildMagazineSpread,
  cellAspectRatio,
  nextSwapDirection,
  pickBestPhotoForCell,
  pickTemplate,
} from '../lib/layoutEngine';
import type { SpreadSlot } from '../lib/layoutEngine';
import { isNightDimActive, resolvePlayablePhotos } from '../shared/types';
import type {
  AppState,
  Gallery,
  PhotoItem,
  RemoteCommandType,
  TransitionStyle,
  WeatherData,
} from '../shared/types';
import { DisplayOverlays } from './DisplayOverlays';

interface SlideshowCanvasProps {
  state: AppState;
  weather: WeatherData | null;
  onOpenManager: (tab?: string) => void;
  onTogglePause: () => void;
  onSelectGallery: (galleryId: string | null) => void;
  lastCommand: { command: RemoteCommandType; at: number } | null;
}

interface SlideLayer {
  key: string;
  photo: PhotoItem;
  entering: boolean;
  exiting: boolean;
  direction: 'left' | 'right' | 'up' | 'down';
}

function getInitialTransform(style: TransitionStyle, direction: 'left' | 'right' | 'up' | 'down'): string {
  if (style === 'crossfade') return 'translate3d(0, 0, 0) scale(1.015)';
  if (style === 'drift') return 'translate3d(0, 2.5%, 0) scale(1.05)';
  switch (direction) {
    case 'left':
      return 'translate3d(6%, 0, 0) scale(1.02)';
    case 'right':
      return 'translate3d(-6%, 0, 0) scale(1.02)';
    case 'up':
      return 'translate3d(0, 6%, 0) scale(1.02)';
    case 'down':
      return 'translate3d(0, -6%, 0) scale(1.02)';
  }
}

function getExitTransform(style: TransitionStyle, direction: 'left' | 'right' | 'up' | 'down'): string {
  if (style === 'crossfade') return 'translate3d(0, 0, 0) scale(0.99)';
  if (style === 'drift') return 'translate3d(0, -2%, 0) scale(1.02)';
  switch (direction) {
    case 'left':
      return 'translate3d(-5%, 0, 0) scale(1)';
    case 'right':
      return 'translate3d(5%, 0, 0) scale(1)';
    case 'up':
      return 'translate3d(0, -5%, 0) scale(1)';
    case 'down':
      return 'translate3d(0, 5%, 0) scale(1)';
  }
}

const MosaicPanel: React.FC<{
  slot: SpreadSlot;
  gutterPx: number;
  radiusPx: number;
  transitionStyle: TransitionStyle;
  transitionDurationMs: number;
  kenBurns: boolean;
  paused: boolean;
}> = ({
  slot,
  gutterPx,
  radiusPx,
  transitionStyle,
  transitionDurationMs,
  kenBurns,
  paused,
}) => {
  const [layers, setLayers] = useState<SlideLayer[]>([
    {
      key: `${slot.photo.id}-${slot.revision}`,
      photo: slot.photo,
      entering: false,
      exiting: false,
      direction: slot.direction,
    },
  ]);
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());
  const activeKeyRef = useRef(`${slot.photo.id}-${slot.revision}`);

  useEffect(() => {
    const incomingKey = `${slot.photo.id}-${slot.revision}`;
    if (incomingKey === activeKeyRef.current) return;
    activeKeyRef.current = incomingKey;

    setLayers((prev) => {
      const latest = prev[prev.length - 1];
      const next: SlideLayer[] = [];
      if (latest) {
        next.push({ ...latest, entering: false, exiting: true, direction: slot.direction });
      }
      next.push({
        key: incomingKey,
        photo: slot.photo,
        entering: true,
        exiting: false,
        direction: slot.direction,
      });
      return next;
    });

    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setLayers((prev) =>
          prev.map((layer) =>
            layer.key === incomingKey ? { ...layer, entering: false } : layer
          )
        );
      });
    });

    const cleanup = window.setTimeout(() => {
      setLayers((prev) => prev.filter((layer) => !layer.exiting || layer.key === incomingKey));
    }, transitionDurationMs + 120);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(cleanup);
    };
  }, [slot.photo, slot.revision, slot.direction, transitionDurationMs]);

  const halfGutter = gutterPx / 2;

  return (
    <div
      className="absolute will-change-transform"
      style={{
        left: `${slot.cell.x * 100}%`,
        top: `${slot.cell.y * 100}%`,
        width: `${slot.cell.w * 100}%`,
        height: `${slot.cell.h * 100}%`,
        padding: `${halfGutter}px`,
        boxSizing: 'border-box',
      }}
    >
      <div
        className="relative w-full h-full overflow-hidden bg-[#0e0e10]"
        style={{ borderRadius: `${radiusPx}px` }}
      >
        {layers.map((layer) => {
          const isFailed = failedIds.has(layer.photo.id);
          const transform = layer.entering
            ? getInitialTransform(transitionStyle, layer.direction)
            : layer.exiting
            ? getExitTransform(transitionStyle, layer.direction)
            : 'translate3d(0, 0, 0) scale(1)';
          const opacity = layer.entering || layer.exiting ? 0 : 1;

          return (
            <div
              key={layer.key}
              className="absolute inset-0 overflow-hidden"
              style={{
                opacity,
                transform,
                transition: `opacity ${transitionDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1), transform ${transitionDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                willChange: 'transform, opacity',
              }}
            >
              {isFailed ? (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#161619] via-[#0e0e11] to-[#08080a] px-6 text-center">
                  <ImageIcon className="w-6 h-6 text-[#71717a] mb-2 stroke-[1.5]" />
                  <span className="font-[var(--font-serif)] text-lg text-[#d4d4d8]">
                    {layer.photo.title}
                  </span>
                </div>
              ) : (
                <img
                  src={layer.photo.url}
                  alt={layer.photo.title}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onError={() => {
                    setFailedIds((prev) => {
                      const next = new Set(prev);
                      next.add(layer.photo.id);
                      return next;
                    });
                  }}
                  className={`w-full h-full object-cover select-none ${
                    kenBurns && !paused && !layer.exiting ? 'animate-ken-burns' : ''
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const SlideshowCanvas: React.FC<SlideshowCanvasProps> = ({
  state,
  weather,
  onOpenManager,
  onTogglePause,
  onSelectGallery,
  lastCommand,
}) => {
  const { settings, galleries, photos } = state;
  const [now, setNow] = useState(() => new Date());
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [spreadKey, setSpreadKey] = useState(0);
  const [spreadTransitioning, setSpreadTransitioning] = useState(false);
  const [slots, setSlots] = useState<SpreadSlot[]>([]);
  const [hudVisible, setHudVisible] = useState(false);
  const [galleryMenuOpen, setGalleryMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pixelShift, setPixelShift] = useState({ x: 0, y: 0 });
  const [featuredIndex, setFeaturedIndex] = useState(0);

  const templateIdRef = useRef<string | undefined>(undefined);
  const revisionRef = useRef(1);
  const recentIdsRef = useRef<string[]>([]);
  const swapCountRef = useRef(0);
  const hudTimerRef = useRef<number | null>(null);
  const handledCmdAtRef = useRef<number>(0);

  const playable = useMemo(() => resolvePlayablePhotos(state, now), [state, now]);
  const pool = playable.photos;
  const poolKey = useMemo(
    () => `${playable.galleryId || 'all'}:${pool.map((p) => p.id).join(',')}`,
    [playable.galleryId, pool]
  );

  // Update clock every 15s (keeps schedule + dim window + clock crisp)
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  // Track viewport size for optimal aspect-ratio matching
  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Track fullscreen status
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Burn-in protection micro pixel-shift
  useEffect(() => {
    if (!settings.pixelShiftEnabled) {
      setPixelShift({ x: 0, y: 0 });
      return;
    }
    const offsets = [
      { x: 0, y: 0 },
      { x: 2, y: 1 },
      { x: 3, y: -2 },
      { x: -1, y: -2 },
      { x: -3, y: 1 },
      { x: -1, y: 3 },
      { x: 2, y: 2 },
    ];
    let step = 0;
    const id = window.setInterval(() => {
      step = (step + 1) % offsets.length;
      setPixelShift(offsets[step]);
    }, settings.pixelShiftIntervalSec * 1000);
    return () => window.clearInterval(id);
  }, [settings.pixelShiftEnabled, settings.pixelShiftIntervalSec]);

  const recordRecent = useCallback((ids: string[], maxKeep: number) => {
    const merged = [...ids, ...recentIdsRef.current];
    recentIdsRef.current = merged.slice(0, Math.max(maxKeep, 4));
  }, []);

  const triggerNewSpread = useCallback(
    (animateFade = true) => {
      if (pool.length === 0) {
        setSlots([]);
        return;
      }
      const nextTpl = pickTemplate(
        pool.length,
        settings.maxPanels,
        viewport.w,
        viewport.h,
        templateIdRef.current
      );
      templateIdRef.current = nextTpl.id;
      revisionRef.current += 10;
      const recentSet = new Set(recentIdsRef.current.slice(0, Math.max(0, pool.length - nextTpl.cells.length)));
      const nextSlots = buildMagazineSpread(
        nextTpl,
        pool,
        viewport.w,
        viewport.h,
        recentSet,
        revisionRef.current
      );
      recordRecent(
        nextSlots.map((s) => s.photo.id),
        Math.floor(pool.length * 0.65)
      );

      if (animateFade) {
        setSpreadTransitioning(true);
        window.setTimeout(() => {
          setSlots(nextSlots);
          setSpreadKey((k) => k + 1);
          setFeaturedIndex(0);
          swapCountRef.current = 0;
          requestAnimationFrame(() => setSpreadTransitioning(false));
        }, Math.min(360, settings.transitionDurationMs * 0.4));
      } else {
        setSlots(nextSlots);
        setSpreadKey((k) => k + 1);
        setFeaturedIndex(0);
        swapCountRef.current = 0;
      }
    },
    [pool, settings.maxPanels, settings.transitionDurationMs, viewport.w, viewport.h, recordRecent]
  );

  const triggerSingleSwap = useCallback(() => {
    if (pool.length <= 1) return;
    setSlots((prev) => {
      if (prev.length === 0) return prev;
      const slotIdx = Math.floor(Math.random() * prev.length);
      const target = prev[slotIdx];
      const excludeIds = new Set(prev.map((s) => s.photo.id));
      const ratio = cellAspectRatio(target.cell, viewport.w, viewport.h);
      const recentSet = new Set(recentIdsRef.current.slice(0, Math.max(0, pool.length - prev.length - 1)));
      const replacement = pickBestPhotoForCell(ratio, pool, excludeIds, recentSet);
      revisionRef.current += 1;
      recordRecent([replacement.id], Math.floor(pool.length * 0.65));
      setFeaturedIndex(slotIdx);

      return prev.map((s, idx) =>
        idx === slotIdx
          ? {
              ...s,
              photo: replacement,
              revision: revisionRef.current,
              direction: nextSwapDirection(revisionRef.current),
            }
          : s
      );
    });
  }, [pool, viewport.w, viewport.h, recordRecent]);

  // Build initial spread or rebuild when library/maxPanels/active gallery changes
  useEffect(() => {
    triggerNewSpread(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolKey, settings.maxPanels]);

  // Main slideshow cadence loop (single swaps, full spreads, or balanced mix)
  useEffect(() => {
    if (settings.paused || pool.length <= 1) return;

    const intervalMs =
      settings.transitionMode === 'spread'
        ? settings.spreadIntervalSec * 1000
        : settings.panelIntervalSec * 1000;

    const id = window.setInterval(() => {
      if (settings.transitionMode === 'spread') {
        triggerNewSpread(true);
        return;
      }
      if (settings.transitionMode === 'single') {
        triggerSingleSwap();
        return;
      }
      // Mixed mode: alternate smooth single-panel swaps with periodic full magazine spread refreshes
      swapCountRef.current += 1;
      const swapsBeforeSpread = Math.max(2, Math.round(settings.spreadIntervalSec / Math.max(settings.panelIntervalSec, 3)));
      if (swapCountRef.current >= swapsBeforeSpread) {
        triggerNewSpread(true);
      } else {
        triggerSingleSwap();
      }
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [
    settings.paused,
    settings.transitionMode,
    settings.panelIntervalSec,
    settings.spreadIntervalSec,
    pool.length,
    triggerNewSpread,
    triggerSingleSwap,
  ]);

  // Handle remote commands broadcast from the management console via SSE
  useEffect(() => {
    if (!lastCommand || lastCommand.at === handledCmdAtRef.current) return;
    handledCmdAtRef.current = lastCommand.at;
    if (lastCommand.command === 'next_spread') {
      triggerNewSpread(true);
    } else if (lastCommand.command === 'swap_panel') {
      triggerSingleSwap();
    } else if (lastCommand.command === 'reload') {
      window.location.reload();
    }
  }, [lastCommand, triggerNewSpread, triggerSingleSwap]);

  const suppressMoveUntilRef = useRef<number>(0);

  const hideHud = useCallback(() => {
    if (hudTimerRef.current) {
      window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = null;
    }
    setGalleryMenuOpen(false);
    setHudVisible(false);
    suppressMoveUntilRef.current = Date.now() + 350;
  }, []);

  const showHudTemporarily = useCallback(() => {
    setHudVisible(true);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => {
      if (!galleryMenuOpen) setHudVisible(false);
    }, 3200);
  }, [galleryMenuOpen]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (Date.now() < suppressMoveUntilRef.current) return;
      showHudTemporarily();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === ' ') {
        e.preventDefault();
        onTogglePause();
        showHudTemporarily();
      } else if (e.key === 'ArrowRight') {
        triggerNewSpread(true);
        showHudTemporarily();
      } else if (e.key === 'ArrowLeft') {
        triggerSingleSwap();
        showHudTemporarily();
      } else if (e.key === 'Escape') {
        hideHud();
      } else if (e.key.toLowerCase() === 'm' || e.key.toLowerCase() === 's') {
        onOpenManager();
      } else if (e.key.toLowerCase() === 'f') {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        } else {
          void document.documentElement.requestFullscreen?.().catch(() => {});
        }
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('keydown', onKey);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, [showHudTemporarily, hideHud, onTogglePause, onOpenManager, triggerNewSpread, triggerSingleSwap]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  const dimActive = isNightDimActive(settings, now);
  const featuredPhoto = slots[featuredIndex]?.photo || slots[0]?.photo || null;
  const outerPad = settings.gutterPx / 2;

  return (
    <div
      className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#050505]"
      onClick={() => {
        if (galleryMenuOpen) {
          setGalleryMenuOpen(false);
        } else if (hudVisible) {
          hideHud();
        } else {
          showHudTemporarily();
        }
      }}
    >
      {/* Mosaic canvas with optional burn-in pixel shift */}
      {photos.length === 0 ? (
        <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center bg-[#050505]">
          <h1 className="font-[var(--font-display)] text-4xl font-light tracking-tight text-[#f4f4f5] mb-3">
            Folio
          </h1>
          <p className="text-sm text-[#a1a1aa] max-w-sm leading-relaxed mb-8">
            Your gallery is currently empty. Upload photos, drop a ZIP archive, or connect Google Drive to begin the slideshow.
          </p>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenManager('library');
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-sm font-medium hover:bg-[#f0bc5c] transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Add Photos</span>
          </button>
        </div>
      ) : (
        <div
          className="absolute inset-0 transition-opacity ease-out"
          style={{
            opacity: spreadTransitioning ? 0 : 1,
            transitionDuration: `${Math.min(480, settings.transitionDurationMs * 0.45)}ms`,
            padding: `${outerPad}px`,
            boxSizing: 'border-box',
            transform: `translate3d(${pixelShift.x}px, ${pixelShift.y}px, 0)`,
          }}
        >
          <div key={spreadKey} className="relative w-full h-full">
            {slots.map((slot) => (
              <MosaicPanel
                key={slot.cell.id}
                slot={slot}
                gutterPx={settings.gutterPx}
                radiusPx={settings.radiusPx}
                transitionStyle={settings.transitionStyle}
                transitionDurationMs={settings.transitionDurationMs}
                kenBurns={settings.kenBurns}
                paused={settings.paused}
              />
            ))}
          </div>
        </div>
      )}

      {/* Nighttime dimming scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 bg-black transition-opacity duration-[2000ms]"
        style={{ opacity: dimActive ? settings.nightDimOpacity : 0 }}
      />

      {/* Minimal corner overlays: clock, date, weather, photo metadata */}
      {photos.length > 0 && (
        <DisplayOverlays
          settings={settings}
          weather={weather}
          now={now}
          featuredPhoto={featuredPhoto}
          galleries={galleries}
          activeLabel={playable.label}
        />
      )}

      {/* Auto-hiding minimalist control HUD */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`fixed bottom-7 left-1/2 -translate-x-1/2 z-30 transition-all duration-300 ${
          hudVisible || galleryMenuOpen
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-2 pointer-events-none'
        }`}
      >
        {/* Quick gallery picker popover */}
        {galleryMenuOpen && (
          <div className="mb-2.5 w-64 rounded-xl bg-[#111113]/95 backdrop-blur-md border border-[#262629] p-1.5 shadow-2xl">
            <button
              onClick={() => {
                onSelectGallery(null);
                setGalleryMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                settings.playbackMode === 'shuffle_all'
                  ? 'bg-[#e5a93b]/15 text-[#e5a93b]'
                  : 'text-[#e4e4e7] hover:bg-white/5'
              }`}
            >
              <span>All Photographs</span>
              <span className="font-[var(--font-mono)] text-[11px] opacity-65 tabular-nums">
                {photos.length}
              </span>
            </button>
            {galleries.map((g: Gallery) => {
              const count = photos.filter((p) => p.galleryIds.includes(g.id)).length;
              const active = settings.playbackMode === 'gallery' && settings.activeGalleryId === g.id;
              return (
                <button
                  key={g.id}
                  onClick={() => {
                    onSelectGallery(g.id);
                    setGalleryMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                    active ? 'bg-[#e5a93b]/15 text-[#e5a93b]' : 'text-[#e4e4e7] hover:bg-white/5'
                  }`}
                >
                  <span className="truncate">{g.name}</span>
                  <span className="font-[var(--font-mono)] text-[11px] opacity-65 tabular-nums">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-1 px-2 py-1.5 rounded-full bg-[#111113]/88 backdrop-blur-md border border-white/10 shadow-2xl">
          <button
            onClick={onTogglePause}
            title={settings.paused ? 'Resume (Space)' : 'Pause (Space)'}
            className="h-9 w-9 inline-flex items-center justify-center rounded-full text-[#f4f4f5] hover:bg-white/10 transition-colors cursor-pointer"
          >
            {settings.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>

          <button
            onClick={() => triggerSingleSwap()}
            title="Swap one panel (Left Arrow)"
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-full text-xs text-[#e4e4e7] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Swap</span>
          </button>

          <button
            onClick={() => triggerNewSpread(true)}
            title="Next spread (Right Arrow)"
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-full text-xs text-[#e4e4e7] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Next</span>
          </button>

          <div className="w-px h-4 bg-white/15 mx-1" aria-hidden="true" />

          <button
            onClick={() => setGalleryMenuOpen((o) => !o)}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-full text-xs text-[#e4e4e7] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 max-w-[160px] cursor-pointer"
            title="Switch gallery"
          >
            <span className="truncate">{playable.label}</span>
          </button>

          <button
            onClick={toggleFullscreen}
            title="Toggle fullscreen (F)"
            className="h-9 w-9 inline-flex items-center justify-center rounded-full text-[#e4e4e7] hover:bg-white/10 transition-colors cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <div className="w-px h-4 bg-white/15 mx-1" aria-hidden="true" />

          <button
            onClick={() => onOpenManager('library')}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-full bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium hover:bg-[#f0bc5c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Manage</span>
          </button>
        </div>
      </div>

      {/* Subtle corner manage button for touch screens before pointer move */}
      {!hudVisible && photos.length > 0 && (
        <button
          aria-label="Open management console"
          onClick={(e) => {
            e.stopPropagation();
            onOpenManager('library');
          }}
          className="fixed top-5 right-5 z-20 h-9 w-9 rounded-full bg-black/25 hover:bg-black/60 text-white/40 hover:text-white/95 inline-flex items-center justify-center transition-all duration-300 opacity-30 hover:opacity-100 cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
