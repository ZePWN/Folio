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
import { resolveAppUrl } from '../lib/api';
import {
  buildMagazineSpread,
  cellAspectRatio,
  mergeAdjacentSlot,
  nextSwapDirection,
  pickBestPhotoForCell,
  pickTemplate,
  splitSlotToIntroducePanel,
} from '../lib/layoutEngine';
import type { AspectMatchOptions, SpreadSlot } from '../lib/layoutEngine';
import {
  focalPointToObjectPosition,
  isNightDimActive,
  isVideoItem,
  resolveActiveScheduleRule,
  resolvePlayablePhotos,
} from '../shared/types';
import type {
  AppState,
  Gallery,
  MetadataField,
  MetadataLayout,
  MetadataPosition,
  MetadataStyle,
  PhotoItem,
  RemoteCommandType,
  TransitionStyle,
  WeatherData,
} from '../shared/types';
import { DisplayOverlays } from './DisplayOverlays';
import { PhotoMetadataCaption } from './PhotoMetadataCaption';

interface SlideshowCanvasProps {
  state: AppState;
  weather: WeatherData | null;
  onOpenManager: (tab?: string) => void;
  onTogglePause: () => void;
  onSelectGallery: (galleryId: string | null) => void;
  lastCommand: { command: RemoteCommandType; at: number } | null;
  kioskMode?: boolean;
  nestMode?: boolean;
  managerOpen?: boolean;
}

interface KenBurnsSpec {
  transform: string;
  durationSec: number;
}

interface SlideLayer {
  key: string;
  photo: PhotoItem;
  entering: boolean;
  exiting: boolean;
  direction: 'left' | 'right' | 'up' | 'down';
  kbSpec: KenBurnsSpec | null;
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

const MAX_VIDEO_PLAYBACK_SEC = 30;

const VideoSlideLayer: React.FC<{
  photo: PhotoItem;
  paused: boolean;
  exiting: boolean;
  videoSoundEnabled: boolean;
  loopVideo: boolean;
  nestMode?: boolean;
  onEnded: () => void;
  onError: () => void;
}> = ({ photo, paused, exiting, videoSoundEnabled, loopVideo, nestMode = false, onEnded, onError }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const endedTriggeredRef = useRef(false);

  useEffect(() => {
    endedTriggeredRef.current = false;
  }, [photo.url, loopVideo]);

  // Explicitly release Chromium hardware/software video decoder buffers on unmount (critical on 1 GB Nest Hub)
  useEffect(() => {
    return () => {
      const el = videoRef.current;
      if (!el) return;
      try {
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !videoSoundEnabled;
    if (paused || exiting) {
      el.pause();
      if (exiting && nestMode) {
        try {
          el.removeAttribute('src');
          el.load();
        } catch {
          // ignore cleanup error
        }
      }
      return;
    }
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Autoplay policy may block unmuted video before user gesture; fall back to muted playback
        if (videoRef.current) {
          videoRef.current.muted = true;
          void videoRef.current.play().catch(() => {});
        }
      });
    }
  }, [paused, exiting, nestMode, videoSoundEnabled, photo.url]);

  const fireEndedOnce = () => {
    if (exiting || paused || loopVideo || endedTriggeredRef.current) return;
    endedTriggeredRef.current = true;
    onEnded();
  };

  return (
    <video
      ref={videoRef}
      src={photo.url}
      poster={photo.posterUrl}
      autoPlay
      loop={loopVideo}
      playsInline
      muted={!videoSoundEnabled}
      preload={nestMode ? 'metadata' : 'auto'}
      onError={onError}
      onEnded={fireEndedOnce}
      onTimeUpdate={(e) => {
        const el = e.currentTarget;
        if (el.currentTime >= MAX_VIDEO_PLAYBACK_SEC) {
          if (loopVideo) {
            el.currentTime = 0;
          } else {
            el.pause();
            fireEndedOnce();
          }
        }
      }}
      className="w-full h-full object-cover select-none"
      style={{ objectPosition: focalPointToObjectPosition(photo.focalPoint) }}
    />
  );
};

const MosaicPanel: React.FC<{
  slot: SpreadSlot;
  gutterPx: number;
  radiusPx: number;
  transitionStyle: TransitionStyle;
  transitionDurationMs: number;
  kenBurnsActive: boolean;
  kenBurnsIntensity: number;
  kenBurnsDurationSec: number;
  paused: boolean;
  videoSoundEnabled: boolean;
  loopVideo: boolean;
  onVideoEnded: (photoId: string) => void;
  showMetadata: boolean;
  metadataPosition: MetadataPosition;
  metadataStyle: MetadataStyle;
  metadataLayout: MetadataLayout;
  metadataFields: MetadataField[];
  galleries: Gallery[];
  activeLabel: string;
  nestMode?: boolean;
  simpleTransitions?: boolean;
  hiddenAndUnloaded?: boolean;
}> = ({
  slot,
  gutterPx,
  radiusPx,
  transitionStyle,
  transitionDurationMs,
  kenBurnsActive,
  kenBurnsIntensity,
  kenBurnsDurationSec,
  paused,
  videoSoundEnabled,
  loopVideo,
  onVideoEnded,
  showMetadata,
  metadataPosition,
  metadataStyle,
  metadataLayout,
  metadataFields,
  galleries,
  activeLabel,
  nestMode = false,
  simpleTransitions = false,
  hiddenAndUnloaded = false,
}) => {
  const [layers, setLayers] = useState<SlideLayer[]>([
    {
      key: `${slot.photo.id}-${slot.revision}`,
      photo: slot.photo,
      entering: Boolean(slot.enterOnMount),
      exiting: false,
      direction: slot.direction,
      kbSpec: null,
    },
  ]);
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());
  const activeKeyRef = useRef(`${slot.photo.id}-${slot.revision}`);
  const pendingRevealRef = useRef<{
    key: string;
    direction: 'left' | 'right' | 'up' | 'down';
    markOthersExiting: boolean;
    scheduleCleanup: boolean;
  } | null>(null);
  const revealTimersRef = useRef<{
    outerRaf: number;
    innerRaf: number;
    fallback: number | null;
    cleanup: number | null;
  }>({ outerRaf: 0, innerRaf: 0, fallback: null, cleanup: null });

  const clearRevealTimers = useCallback(() => {
    const t = revealTimersRef.current;
    if (t.outerRaf) cancelAnimationFrame(t.outerRaf);
    if (t.innerRaf) cancelAnimationFrame(t.innerRaf);
    if (t.fallback !== null) window.clearTimeout(t.fallback);
    if (t.cleanup !== null) window.clearTimeout(t.cleanup);
    t.outerRaf = 0;
    t.innerRaf = 0;
    t.fallback = null;
    t.cleanup = null;
  }, []);

  const triggerReveal = useCallback(
    (targetKey: string) => {
      const pending = pendingRevealRef.current;
      if (!pending || pending.key !== targetKey) return;
      pendingRevealRef.current = null;

      const t = revealTimersRef.current;
      if (t.fallback !== null) {
        window.clearTimeout(t.fallback);
        t.fallback = null;
      }

      t.outerRaf = requestAnimationFrame(() => {
        t.innerRaf = requestAnimationFrame(() => {
          setLayers((prev) =>
            prev.map((layer) => {
              if (layer.key === targetKey) {
                return { ...layer, entering: false };
              }
              if (pending.markOthersExiting) {
                return {
                  ...layer,
                  entering: false,
                  exiting: true,
                  direction: pending.direction,
                };
              }
              return layer;
            })
          );
          if (pending.scheduleCleanup) {
            t.cleanup = window.setTimeout(() => {
              setLayers((prev) =>
                prev.filter((layer) => !layer.exiting || layer.key === targetKey)
              );
            }, transitionDurationMs + (nestMode ? 50 : 140));
          }
        });
      });
    },
    [transitionDurationMs, nestMode]
  );

  // Clean up any pending animation frames / timers on unmount
  useEffect(() => clearRevealTimers, [clearRevealTimers]);

  // Smoothly animate newly introduced split panels on mount (wait briefly for image decode)
  useEffect(() => {
    if (!slot.enterOnMount) return;
    const mountKey = `${slot.photo.id}-${slot.revision}`;
    pendingRevealRef.current = {
      key: mountKey,
      direction: slot.direction,
      markOthersExiting: false,
      scheduleCleanup: false,
    };
    if (isVideoItem(slot.photo)) {
      triggerReveal(mountKey);
    } else {
      revealTimersRef.current.fallback = window.setTimeout(
        () => triggerReveal(mountKey),
        nestMode ? 550 : 400
      );
    }
    return () => {
      if (pendingRevealRef.current?.key === mountKey) {
        pendingRevealRef.current = null;
      }
      clearRevealTimers();
    };
    // Run strictly on initial mount of this panel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const incomingKey = `${slot.photo.id}-${slot.revision}`;
    if (incomingKey === activeKeyRef.current) {
      // Keep active layer metadata (e.g. focalPoint, title) live-synced without triggering a transition
      setLayers((prev) => {
        let changed = false;
        const next = prev.map((layer) => {
          if (layer.key === incomingKey && layer.photo !== slot.photo) {
            changed = true;
            return { ...layer, photo: slot.photo };
          }
          return layer;
        });
        return changed ? next : prev;
      });
      return;
    }
    activeKeyRef.current = incomingKey;
    clearRevealTimers();

    if (simpleTransitions) {
      // Low-RAM fade-through-black: unmount old bitmap before decoding new one so RAM never doubles
      const fadeOutMs = Math.min(260, Math.max(120, Math.round(transitionDurationMs * 0.3)));

      setLayers((prev) => prev.map((layer) => ({ ...layer, entering: false, exiting: true })));

      const swapTimer = window.setTimeout(() => {
        pendingRevealRef.current = {
          key: incomingKey,
          direction: slot.direction,
          markOthersExiting: false,
          scheduleCleanup: false,
        };
        setLayers([
          {
            key: incomingKey,
            photo: slot.photo,
            entering: true,
            exiting: false,
            direction: slot.direction,
            kbSpec: null,
          },
        ]);
        if (isVideoItem(slot.photo)) {
          triggerReveal(incomingKey);
        } else {
          revealTimersRef.current.fallback = window.setTimeout(
            () => triggerReveal(incomingKey),
            550
          );
        }
      }, fadeOutMs);

      return () => {
        window.clearTimeout(swapTimer);
        if (pendingRevealRef.current?.key === incomingKey) {
          pendingRevealRef.current = null;
        }
        clearRevealTimers();
      };
    }

    // Hold the outgoing image visible while the incoming image finishes decoding (up to fallback timeout)
    // so Wi-Fi or on-the-fly Nest transcodes never flash a blank dark box.
    pendingRevealRef.current = {
      key: incomingKey,
      direction: slot.direction,
      markOthersExiting: true,
      scheduleCleanup: true,
    };

    setLayers((prev) => {
      const latest = prev[prev.length - 1];
      const next: SlideLayer[] = [];
      // On 1 GB Nest Hubs, never overlap an outgoing video decoder with an incoming photo/video
      const dropOutgoingVideo = Boolean(nestMode && latest && isVideoItem(latest.photo));
      if (latest && !dropOutgoingVideo) {
        // Preserve latest.kbSpec intact so the exiting photo holds its Ken Burns pose without snapping back
        next.push({ ...latest, entering: false, exiting: false });
      }
      next.push({
        key: incomingKey,
        photo: slot.photo,
        entering: true,
        exiting: false,
        direction: slot.direction,
        kbSpec: null,
      });
      return next;
    });

    if (isVideoItem(slot.photo)) {
      triggerReveal(incomingKey);
    } else {
      revealTimersRef.current.fallback = window.setTimeout(
        () => triggerReveal(incomingKey),
        nestMode ? 650 : 450
      );
    }

    return () => {
      if (pendingRevealRef.current?.key === incomingKey) {
        pendingRevealRef.current = null;
      }
      clearRevealTimers();
    };
  }, [
    slot.photo,
    slot.revision,
    slot.direction,
    transitionDurationMs,
    nestMode,
    simpleTransitions,
    clearRevealTimers,
    triggerReveal,
  ]);

  // Engage one-way Ken Burns motion when this single panel holds focus.
  // Once engaged on a layer, kbSpec is never cleared so the outgoing image never snaps back.
  useEffect(() => {
    if (!kenBurnsActive || paused || kenBurnsIntensity <= 0 || isVideoItem(slot.photo)) return;

    const currentKey = `${slot.photo.id}-${slot.revision}`;
    const factor = Math.max(0, Math.min(1, kenBurnsIntensity / 100));
    const scale = 1 + factor * 0.14;
    const signX = slot.revision % 2 === 0 ? -1 : 1;
    const signY = slot.revision % 3 === 0 ? 1 : -1;
    const tx = signX * factor * 2.1;
    const ty = signY * factor * 1.4;
    const spec: KenBurnsSpec = {
      transform: nestMode
        ? `scale(${scale.toFixed(4)}) translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%)`
        : `scale(${scale.toFixed(4)}) translate3d(${tx.toFixed(2)}%, ${ty.toFixed(2)}%, 0)`,
      durationSec: Math.max(3.5, kenBurnsDurationSec),
    };

    let innerRaf = 0;
    const outerRaf = requestAnimationFrame(() => {
      innerRaf = requestAnimationFrame(() => {
        setLayers((prev) =>
          prev.map((layer) => {
            if (layer.key !== currentKey || layer.exiting || layer.kbSpec) return layer;
            return { ...layer, kbSpec: spec };
          })
        );
      });
    });

    return () => {
      cancelAnimationFrame(outerRaf);
      cancelAnimationFrame(innerRaf);
    };
  }, [
    kenBurnsActive,
    paused,
    kenBurnsIntensity,
    kenBurnsDurationSec,
    nestMode,
    slot.photo,
    slot.revision,
  ]);

  const halfGutter = gutterPx / 2;

  return (
    <div
      className={`absolute z-10 bg-[#050505] ${nestMode || simpleTransitions ? '' : 'will-change-transform'}`}
      style={{
        left: `${slot.cell.x * 100}%`,
        top: `${slot.cell.y * 100}%`,
        width: `${slot.cell.w * 100}%`,
        height: `${slot.cell.h * 100}%`,
        padding: `${halfGutter}px`,
        boxSizing: 'border-box',
        transition: simpleTransitions || nestMode
          ? 'none'
          : `left ${transitionDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1), top ${transitionDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1), width ${transitionDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1), height ${transitionDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
      }}
    >
      <div
        className="relative w-full h-full overflow-hidden bg-[#0e0e10]"
        style={radiusPx > 0 ? { borderRadius: `${radiusPx}px` } : undefined}
      >
        {layers.map((layer) => {
          const isFailed = failedIds.has(layer.photo.id);
          const transform = simpleTransitions
            ? undefined
            : layer.entering
            ? getInitialTransform(transitionStyle, layer.direction)
            : layer.exiting
            ? getExitTransform(transitionStyle, layer.direction)
            : nestMode
            ? undefined
            : 'translate3d(0, 0, 0) scale(1)';
          const opacity = layer.entering || layer.exiting ? 0 : 1;
          const promoteLayer = !simpleTransitions && !nestMode;
          const simpleDurMs = Math.min(340, Math.max(140, Math.round(transitionDurationMs * 0.35)));

          return (
            <div
              key={layer.key}
              className="absolute inset-0 overflow-hidden"
              style={{
                opacity,
                transform,
                transition: simpleTransitions
                  ? `opacity ${simpleDurMs}ms ease-out`
                  : `opacity ${transitionDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1), transform ${transitionDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                willChange: promoteLayer ? 'transform, opacity' : 'auto',
              }}
            >
              {isFailed ? (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#161619] via-[#0e0e11] to-[#08080a] px-6 text-center">
                  <ImageIcon className="w-6 h-6 text-[#71717a] mb-2 stroke-[1.5]" />
                  <span className="font-[var(--font-serif)] text-lg text-[#d4d4d8]">
                    {layer.photo.title}
                  </span>
                </div>
              ) : isVideoItem(layer.photo) ? (
                hiddenAndUnloaded ? (
                  <div className="w-full h-full bg-[#0e0e10]" />
                ) : (
                  <VideoSlideLayer
                    photo={layer.photo}
                    paused={paused}
                    exiting={layer.exiting}
                    videoSoundEnabled={videoSoundEnabled}
                    loopVideo={loopVideo}
                    nestMode={nestMode}
                    onEnded={() => onVideoEnded(layer.photo.id)}
                    onError={() => {
                      setFailedIds((prev) => {
                        const next = new Set(prev);
                        next.add(layer.photo.id);
                        return next;
                      });
                    }}
                  />
                )
              ) : (
                <img
                  src={layer.photo.url}
                  alt={layer.photo.title}
                  decoding="async"
                  loading="eager"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onLoad={() => triggerReveal(layer.key)}
                  onError={() => {
                    triggerReveal(layer.key);
                    setFailedIds((prev) => {
                      const next = new Set(prev);
                      next.add(layer.photo.id);
                      return next;
                    });
                  }}
                  className="w-full h-full object-cover select-none folio-ken-burns-img"
                  style={
                    layer.kbSpec
                      ? {
                          objectPosition: focalPointToObjectPosition(layer.photo.focalPoint),
                          transform: layer.kbSpec.transform,
                          transition: `transform ${layer.kbSpec.durationSec}s cubic-bezier(0.2, 0.05, 0.8, 0.95)`,
                          willChange: nestMode ? undefined : 'transform',
                        }
                      : {
                          objectPosition: focalPointToObjectPosition(layer.photo.focalPoint),
                        }
                  }
                />
              )}

              {showMetadata && !isFailed && (
                <PhotoMetadataCaption
                  photo={layer.photo}
                  galleries={galleries}
                  activeLabel={activeLabel}
                  position={metadataPosition}
                  style={metadataStyle}
                  layout={metadataLayout}
                  fields={metadataFields}
                  nestMode={nestMode}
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
  kioskMode = false,
  nestMode = false,
  managerOpen = false,
}) => {
  const { settings, galleries, photos } = state;
  const isKioskOrNest = kioskMode || nestMode;
  const nestPreset = settings.nestQuality ?? 'balanced';
  const nestVideosMode = settings.nestVideosMode ?? 'crushed';
  const nestStripAudio = settings.nestStripAudio ?? true;
  const effectiveMaxPanels = nestMode
    ? Math.max(1, Math.min(settings.maxPanels, settings.nestMaxPanels ?? 2))
    : settings.maxPanels;
  const effectiveKenBurns = settings.kenBurns && (!nestMode || (settings.nestKenBurns ?? false));
  const simpleTransitions = isKioskOrNest && Boolean(settings.nestSimpleTransitions);
  const pauseWhenHidden = isKioskOrNest && (settings.kioskPauseWhenHidden ?? true);
  const hideControlBar = isKioskOrNest && (settings.kioskHideControlBar ?? true);
  const disableSwipes = isKioskOrNest && (settings.kioskDisableSwipes ?? true);
  const disableBackdropBlur = isKioskOrNest && (settings.kioskDisableBackdropBlur ?? true);
  const autoRefreshHours = isKioskOrNest ? (settings.kioskAutoRefreshHours ?? 4) : 0;
  const effectiveVideoSound =
    nestMode && nestStripAudio ? false : (settings.videoSoundEnabled ?? false);

  const [isPageHidden, setIsPageHidden] = useState<boolean>(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );
  const effectivePaused = settings.paused || (pauseWhenHidden && isPageHidden);

  const [now, setNow] = useState(() => new Date());
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [spreadKey, setSpreadKey] = useState(0);
  const [spreadTransitioning, setSpreadTransitioning] = useState(false);
  const [slots, setSlots] = useState<SpreadSlot[]>([]);
  const [exitingSlots, setExitingSlots] = useState<Array<{ key: string; slot: SpreadSlot }>>([]);
  const [hudVisible, setHudVisible] = useState(false);
  const [galleryMenuOpen, setGalleryMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pixelShift, setPixelShift] = useState({ x: 0, y: 0 });
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [kenBurnsIndex, setKenBurnsIndex] = useState<number | null>(0);
  const [beatCycle, setBeatCycle] = useState(0);

  const templateIdRef = useRef<string | undefined>(undefined);
  const revisionRef = useRef(1);
  const dynamicCellIdRef = useRef(1);
  const slotsRef = useRef<SpreadSlot[]>([]);
  const recentIdsRef = useRef<string[]>([]);
  const swapCountRef = useRef(0);
  const kenBurnsIndexRef = useRef<number | null>(0);
  const swapsUntilDoubleRef = useRef(3);
  const lastBeatWasStillRef = useRef(false);
  const lastSwappedIdxRef = useRef<number>(-1);
  const hudTimerRef = useRef<number | null>(null);
  const handledCmdAtRef = useRef<number>(0);
  const videoShownAtRef = useRef<{ key: string; at: number } | null>(null);
  const pageBootAtRef = useRef<number>(Date.now());
  const refreshDueRef = useRef<boolean>(false);
  const reloadCheckInFlightRef = useRef<boolean>(false);
  const spreadTimerRef = useRef<number | null>(null);
  const spreadRafRef = useRef<number>(0);
  const mergeTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      if (spreadTimerRef.current !== null) {
        window.clearTimeout(spreadTimerRef.current);
        spreadTimerRef.current = null;
      }
      if (spreadRafRef.current) {
        cancelAnimationFrame(spreadRafRef.current);
        spreadRafRef.current = 0;
      }
      for (const id of mergeTimersRef.current) {
        window.clearTimeout(id);
      }
      mergeTimersRef.current = [];
    };
  }, []);

  // Probe /api/health before a scheduled reload so a momentary HA restart or Wi-Fi drop never strands a Nest Hub on a browser error screen
  const safeReloadIfHealthy = useCallback(async () => {
    if (reloadCheckInFlightRef.current) return;
    reloadCheckInFlightRef.current = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(resolveAppUrl('/api/health'), {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (res.ok) {
        window.location.reload();
      }
    } catch {
      // Server temporarily unreachable — stay running smoothly from cache and retry on next tick
    } finally {
      window.clearTimeout(timer);
      reloadCheckInFlightRef.current = false;
    }
  }, []);

  // Track document visibility so hidden Home Assistant Cast iframes pause timers & unload video decoders
  useEffect(() => {
    const syncVisibility = () => {
      const hidden = document.visibilityState === 'hidden';
      setIsPageHidden(hidden);
      if (!hidden) {
        setNow(new Date());
        if (refreshDueRef.current && autoRefreshHours > 0 && !managerOpen) {
          void safeReloadIfHealthy();
        }
      }
    };
    const onPageHide = () => setIsPageHidden(true);
    const onPageShow = () => {
      setIsPageHidden(false);
      setNow(new Date());
    };
    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [autoRefreshHours, managerOpen, safeReloadIfHealthy]);

  // Scheduled quiet self-refresh to keep long-running Nest Hub Chromium WebViews free of heap fragmentation
  useEffect(() => {
    if (autoRefreshHours <= 0 || managerOpen) {
      refreshDueRef.current = false;
      return;
    }
    const intervalMs = autoRefreshHours * 3600 * 1000;
    const checkDue = () => {
      if (Date.now() - pageBootAtRef.current < intervalMs) return;
      if (document.visibilityState === 'hidden') {
        refreshDueRef.current = true;
      } else {
        void safeReloadIfHealthy();
      }
    };
    checkDue();
    const id = window.setInterval(checkDue, 60_000);
    return () => window.clearInterval(id);
  }, [autoRefreshHours, managerOpen, safeReloadIfHealthy]);

  // Only remap Nest media URLs when photos or Nest media settings change — NOT on SSE presence/version updates
  const effectivePhotos = useMemo(() => {
    if (!nestMode) return photos;
    return photos.map((photo) => {
      const encodedId = encodeURIComponent(photo.id);
      const posterUrl = resolveAppUrl(
        `/api/nest-media/${encodedId}?kind=poster&preset=${nestPreset}`
      );
      if (isVideoItem(photo)) {
        if (nestVideosMode === 'poster_only') {
          return {
            ...photo,
            mediaType: 'image' as const,
            url: posterUrl,
            posterUrl: undefined,
          };
        }
        return {
          ...photo,
          url: resolveAppUrl(
            `/api/nest-media/${encodedId}?preset=${nestPreset}&audio=${nestStripAudio ? '0' : '1'}`
          ),
          posterUrl,
        };
      }
      return {
        ...photo,
        url: resolveAppUrl(`/api/nest-media/${encodedId}?preset=${nestPreset}`),
      };
    });
  }, [photos, nestMode, nestPreset, nestVideosMode, nestStripAudio]);

  // Evaluate schedule rules only when the minute changes, and only recompute playable pool when the active rule ID actually switches.
  // This prevents the 15-second clock tick from creating a new `pool` array reference and resetting the slideshow interval!
  const scheduleMinuteKey =
    settings.playbackMode === 'schedule'
      ? `${now.getDay()}:${now.getHours()}:${now.getMinutes()}`
      : '';

  const activeScheduleRuleId = useMemo(() => {
    if (settings.playbackMode !== 'schedule') return null;
    return resolveActiveScheduleRule(state.schedules, now)?.id ?? null;
    // Intentionally keyed on scheduleMinuteKey rather than every 15s `now` Date object
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.playbackMode, state.schedules, scheduleMinuteKey]);

  const playable = useMemo(() => {
    if (settings.playbackMode === 'schedule' && activeScheduleRuleId) {
      const rule = state.schedules.find((r) => r.id === activeScheduleRuleId);
      if (rule) {
        const gallery = galleries.find((g) => g.id === rule.galleryId);
        const filtered = effectivePhotos.filter((p) => p.galleryIds.includes(rule.galleryId));
        if (filtered.length > 0) {
          return {
            photos: filtered,
            label: gallery ? gallery.name : rule.label,
            activeRule: rule,
            galleryId: rule.galleryId,
          };
        }
      }
    }
    return resolvePlayablePhotos(
      {
        photos: effectivePhotos,
        galleries,
        schedules: state.schedules,
        settings:
          settings.playbackMode === 'schedule'
            ? { ...settings, playbackMode: 'shuffle_all' }
            : settings,
      },
      now
    );
    // Intentionally omits `now` and unrelated `settings` keys so clock ticks and non-playback edits never reset slideshow timers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    effectivePhotos,
    galleries,
    state.schedules,
    settings.playbackMode,
    settings.activeGalleryId,
    activeScheduleRuleId,
  ]);
  const pool = playable.photos;
  const maxDistinctMedia = useMemo(() => {
    const videoCount = pool.filter((p) => isVideoItem(p)).length;
    const imageCount = pool.length - videoCount;
    return pool.length > 0 ? imageCount + (videoCount > 0 ? 1 : 0) : 0;
  }, [pool]);
  const poolKey = useMemo(
    () =>
      `${nestMode ? `nest:${nestPreset}:${nestVideosMode}:${nestStripAudio ? 'm' : 'a'}` : 'std'}:${playable.galleryId || 'all'}:${pool
        .map((p) => p.id)
        .join(',')}`,
    [nestMode, nestPreset, nestVideosMode, nestStripAudio, playable.galleryId, pool]
  );

  // Update clock every 15s (paused when hidden in kiosk/Nest mode)
  useEffect(() => {
    if (pauseWhenHidden && isPageHidden) return;
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, [pauseWhenHidden, isPageHidden]);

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

  // Burn-in protection micro pixel-shift (disabled on Nest Hub LCD panels to avoid full-screen compositor layers)
  useEffect(() => {
    if (nestMode || !settings.pixelShiftEnabled || (pauseWhenHidden && isPageHidden)) {
      if (nestMode || !settings.pixelShiftEnabled) setPixelShift({ x: 0, y: 0 });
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
  }, [nestMode, settings.pixelShiftEnabled, settings.pixelShiftIntervalSec, pauseWhenHidden, isPageHidden]);

  const recordRecent = useCallback((ids: string[], maxKeep: number) => {
    const merged = [...ids, ...recentIdsRef.current];
    recentIdsRef.current = merged.slice(0, Math.max(maxKeep, 4));
  }, []);

  const chooseNextKenBurnsIndex = useCallback(
    (slotsList: SpreadSlot[], candidates: number[], allowQuietStill = true): number | null => {
      if (!effectiveKenBurns || settings.kenBurnsIntensity <= 0 || slotsList.length <= 0) {
        return null;
      }
      const validPhotoCandidates = candidates.filter(
        (i) => i >= 0 && i < slotsList.length && !isVideoItem(slotsList[i].photo)
      );
      const fallbackPhotoIndices = slotsList
        .map((s, i) => (!isVideoItem(s.photo) ? i : -1))
        .filter((i) => i >= 0);
      const poolIndices =
        validPhotoCandidates.length > 0 ? validPhotoCandidates : fallbackPhotoIndices;
      if (poolIndices.length === 0) {
        return null;
      }
      // Leave ~38% of beats completely still so the flow feels calm and unhurried
      if (allowQuietStill && Math.random() < 0.38) {
        return null;
      }
      return poolIndices[Math.floor(Math.random() * poolIndices.length)];
    },
    [effectiveKenBurns, settings.kenBurnsIntensity]
  );

  const aspectOptions = useMemo<AspectMatchOptions>(
    () => ({
      enabled: settings.aspectRatioMatch ?? true,
      mode: settings.aspectRatioMode ?? 'balanced',
    }),
    [settings.aspectRatioMatch, settings.aspectRatioMode]
  );

  const triggerNewSpread = useCallback(
    (animateFade = true) => {
      if (pool.length === 0) {
        setSlots([]);
        return;
      }
      const nextTpl = pickTemplate(
        pool.length,
        effectiveMaxPanels,
        viewport.w,
        viewport.h,
        templateIdRef.current,
        pool,
        aspectOptions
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
        revisionRef.current,
        aspectOptions
      );
      recordRecent(
        nextSlots.map((s) => s.photo.id),
        Math.floor(pool.length * 0.65)
      );

      const initialKb = chooseNextKenBurnsIndex(
        nextSlots,
        nextSlots.map((_, i) => i),
        animateFade // Start active on initial load, allow quiet spreads later
      );

      const applySpread = () => {
        setExitingSlots([]);
        slotsRef.current = nextSlots;
        setSlots(nextSlots);
        setSpreadKey((k) => k + 1);
        setFeaturedIndex(0);
        kenBurnsIndexRef.current = initialKb;
        setKenBurnsIndex(initialKb);
        swapCountRef.current = 0;
        lastBeatWasStillRef.current = false;
        setBeatCycle((c) => c + 1);
      };

      if (spreadTimerRef.current !== null) {
        window.clearTimeout(spreadTimerRef.current);
        spreadTimerRef.current = null;
      }
      if (spreadRafRef.current) {
        cancelAnimationFrame(spreadRafRef.current);
        spreadRafRef.current = 0;
      }

      if (animateFade) {
        setSpreadTransitioning(true);
        spreadTimerRef.current = window.setTimeout(() => {
          spreadTimerRef.current = null;
          applySpread();
          spreadRafRef.current = requestAnimationFrame(() => {
            spreadRafRef.current = 0;
            setSpreadTransitioning(false);
          });
        }, Math.min(360, settings.transitionDurationMs * 0.4));
      } else {
        applySpread();
      }
    },
    [
      pool,
      effectiveMaxPanels,
      settings.transitionDurationMs,
      viewport.w,
      viewport.h,
      recordRecent,
      chooseNextKenBurnsIndex,
      aspectOptions,
    ]
  );

  const triggerSplitFrame = useCallback(
    (updateKenBurns = false): boolean => {
      const prev = slotsRef.current;
      const effectiveMax = Math.min(Math.max(1, effectiveMaxPanels), Math.max(1, maxDistinctMedia));
      if (prev.length === 0 || prev.length >= effectiveMax || pool.length <= prev.length) {
        return false;
      }

      dynamicCellIdRef.current += 1;
      revisionRef.current += 1;
      const recentSet = new Set(
        recentIdsRef.current.slice(0, Math.max(0, pool.length - prev.length - 1))
      );
      const result = splitSlotToIntroducePanel(
        prev,
        pool,
        viewport.w,
        viewport.h,
        recentSet,
        `dyn-${dynamicCellIdRef.current}`,
        revisionRef.current,
        kenBurnsIndexRef.current,
        aspectOptions
      );
      if (!result) return false;

      slotsRef.current = result.nextSlots;
      setSlots(result.nextSlots);
      recordRecent([result.newPhotoId], Math.floor(pool.length * 0.65));
      setFeaturedIndex(result.insertedIndex);

      if (updateKenBurns) {
        const calmIndices = result.nextSlots
          .map((_, idx) => idx)
          .filter((idx) => idx !== result.insertedIndex && idx !== result.croppedIndex);
        const nextKb = chooseNextKenBurnsIndex(result.nextSlots, calmIndices, true);
        kenBurnsIndexRef.current = nextKb;
        setKenBurnsIndex(nextKb);
      }

      return true;
    },
    [
      pool,
      maxDistinctMedia,
      effectiveMaxPanels,
      viewport.w,
      viewport.h,
      recordRecent,
      chooseNextKenBurnsIndex,
      aspectOptions,
    ]
  );

  const triggerMergeFrame = useCallback(
    (preferredRemoveIndex: number | null = null): boolean => {
      const prev = slotsRef.current;
      const result = mergeAdjacentSlot(prev, preferredRemoveIndex);
      if (!result) return false;

      const ghostKey = `ghost-${result.removedSlot.cell.id}-${Date.now()}`;
      setExitingSlots((existing) => [...existing, { key: ghostKey, slot: result.removedSlot }]);
      const mergeTimerId = window.setTimeout(() => {
        mergeTimersRef.current = mergeTimersRef.current.filter((id) => id !== mergeTimerId);
        setExitingSlots((existing) => existing.filter((item) => item.key !== ghostKey));
      }, settings.transitionDurationMs + (nestMode ? 60 : 180));
      mergeTimersRef.current.push(mergeTimerId);

      slotsRef.current = result.nextSlots;
      setSlots(result.nextSlots);

      const calmIndices = result.nextSlots
        .map((_, idx) => idx)
        .filter((idx) => idx !== result.expandedIndex);
      const nextKb = chooseNextKenBurnsIndex(result.nextSlots, calmIndices, true);
      kenBurnsIndexRef.current = nextKb;
      setKenBurnsIndex(nextKb);
      setFeaturedIndex(result.expandedIndex);

      return true;
    },
    [settings.transitionDurationMs, nestMode, chooseNextKenBurnsIndex]
  );

  const playOnceAndSwap =
    (settings.videoPlaybackMode ?? 'loop_until_swap') === 'play_once_and_swap';

  const triggerSingleSwap = useCallback(
    (allowDouble = true, forceIndex: number | null = null, manual = false) => {
      const prev = slotsRef.current;
      if (pool.length <= 1 || prev.length === 0) return;

      const videoIdx = prev.findIndex((s) => isVideoItem(s.photo));
      const protectVideo = !manual && forceIndex === null && playOnceAndSwap && videoIdx >= 0;
      if (protectVideo && prev.length === 1) {
        // In Play Once & Swap mode, wait for onEnded (or the 30s cap) to swap a solo video
        return;
      }

      const videoElapsedMs =
        videoIdx >= 0 && videoShownAtRef.current
          ? Date.now() - videoShownAtRef.current.at
          : 0;
      const videoDueForSwap =
        !protectVideo &&
        videoIdx >= 0 &&
        videoElapsedMs >= Math.min(29000, Math.max(settings.panelIntervalSec * 1000 - 300, 2500));

      // Swap out the panel that just completed its Ken Burns glide, a video due for rotation, or a fresh slot
      let primaryIdx: number;
      if (forceIndex !== null && forceIndex >= 0 && forceIndex < prev.length) {
        primaryIdx = forceIndex;
      } else if (
        kenBurnsIndexRef.current !== null &&
        kenBurnsIndexRef.current < prev.length &&
        (!protectVideo || kenBurnsIndexRef.current !== videoIdx)
      ) {
        primaryIdx = kenBurnsIndexRef.current;
      } else if (videoDueForSwap) {
        primaryIdx = videoIdx;
      } else {
        const eligibleSlots = prev
          .map((_, idx) => idx)
          .filter((idx) => !protectVideo || idx !== videoIdx);
        const freshSlots = eligibleSlots.filter((idx) => idx !== lastSwappedIdxRef.current);
        const poolIdx = freshSlots.length > 0 ? freshSlots : eligibleSlots;
        if (poolIdx.length === 0) return;
        primaryIdx = poolIdx[Math.floor(Math.random() * poolIdx.length)];
      }
      lastSwappedIdxRef.current = primaryIdx;

      // Periodically swap two panels at once (every ~3-4 swaps) when enough panels & photos exist
      // Disabled when simplified low-RAM transitions are enabled
      let shouldDouble = false;
      if (
        !simpleTransitions &&
        forceIndex === null &&
        allowDouble &&
        prev.length >= 2 &&
        pool.length >= prev.length + 1
      ) {
        if (swapsUntilDoubleRef.current <= 1) {
          shouldDouble = true;
          swapsUntilDoubleRef.current = 3 + Math.floor(Math.random() * 2);
        } else {
          swapsUntilDoubleRef.current -= 1;
        }
      }

      const swapIndices = new Set<number>([primaryIdx]);
      // If a video has finished its interval while a Ken Burns photo is also swapping, retire it cleanly
      if (
        forceIndex === null &&
        videoDueForSwap &&
        videoIdx !== primaryIdx &&
        (prev.length >= 3 || videoElapsedMs >= 24000)
      ) {
        swapIndices.add(videoIdx);
      } else if (shouldDouble) {
        const otherCandidates = prev
          .map((_, idx) => idx)
          .filter((idx) => idx !== primaryIdx && (!protectVideo || idx !== videoIdx));
        if (otherCandidates.length > 0) {
          const secondIdx =
            otherCandidates[Math.floor(Math.random() * otherCandidates.length)];
          swapIndices.add(secondIdx);
        }
      }

      const excludeIds = new Set(prev.map((s) => s.photo.id));
      const recentSet = new Set(
        recentIdsRef.current.slice(0, Math.max(0, pool.length - prev.length - swapIndices.size))
      );
      const newlyAddedIds: string[] = [];

      // Strictly enforce at most one video visible on screen across all unswapped and newly swapped panels
      let hasVideoInNext = prev.some(
        (s, idx) => !swapIndices.has(idx) && isVideoItem(s.photo)
      );

      const nextSlots = prev.map((s, idx) => {
        if (!swapIndices.has(idx)) return s;
        const ratio = cellAspectRatio(s.cell, viewport.w, viewport.h);
        const replacement = pickBestPhotoForCell(
          ratio,
          pool,
          excludeIds,
          recentSet,
          aspectOptions,
          hasVideoInNext
        );
        if (isVideoItem(replacement)) {
          hasVideoInNext = true;
        }
        excludeIds.add(replacement.id);
        newlyAddedIds.push(replacement.id);
        revisionRef.current += 1;
        return {
          ...s,
          photo: replacement,
          revision: revisionRef.current,
          direction: nextSwapDirection(revisionRef.current),
          enterOnMount: false,
        };
      });

      slotsRef.current = nextSlots;
      setSlots(nextSlots);
      recordRecent(newlyAddedIds, Math.floor(pool.length * 0.65));

      // Keep an untouched photo's Ken Burns glide undisturbed when a forced 30s video cap swap fires
      if (
        forceIndex !== null &&
        kenBurnsIndexRef.current !== null &&
        !swapIndices.has(kenBurnsIndexRef.current)
      ) {
        setFeaturedIndex(primaryIdx);
        return;
      }

      // Hand the single-frame Ken Burns baton to a calm, settled photo panel — or leave quiet (null)
      const settledCandidates = nextSlots
        .map((_, idx) => idx)
        .filter((idx) => !swapIndices.has(idx));
      const nextKbIdx = chooseNextKenBurnsIndex(
        nextSlots,
        settledCandidates.length > 0 ? settledCandidates : [(primaryIdx + 1) % nextSlots.length],
        true
      );

      kenBurnsIndexRef.current = nextKbIdx;
      setKenBurnsIndex(nextKbIdx);
      setFeaturedIndex(primaryIdx);
    },
    [
      pool,
      playOnceAndSwap,
      simpleTransitions,
      settings.panelIntervalSec,
      viewport.w,
      viewport.h,
      recordRecent,
      chooseNextKenBurnsIndex,
      aspectOptions,
    ]
  );

  const handleVideoEnded = useCallback(
    (photoId: string) => {
      if (effectivePaused || pool.length <= 1 || !playOnceAndSwap) return;
      if (settings.transitionMode === 'spread') {
        triggerNewSpread(true);
        return;
      }
      const idx = slotsRef.current.findIndex(
        (s) => s.photo.id === photoId && isVideoItem(s.photo)
      );
      if (idx >= 0) {
        triggerSingleSwap(false, idx);
      }
    },
    [effectivePaused, settings.transitionMode, pool.length, playOnceAndSwap, triggerNewSpread, triggerSingleSwap]
  );

  // Build initial spread or rebuild when library/maxPanels/active gallery/Nest mode changes
  useEffect(() => {
    triggerNewSpread(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolKey, effectiveMaxPanels]);

  // Sync in-place photo metadata updates (e.g. focalPoint or title edits via SSE) without resetting the spread
  useEffect(() => {
    const prev = slotsRef.current;
    if (prev.length === 0 || pool.length === 0) return;
    const byId = new Map(pool.map((item) => [item.id, item]));
    let changed = false;
    const nextSlots = prev.map((slot) => {
      const fresh = byId.get(slot.photo.id);
      if (!fresh) return slot;
      const fpChanged =
        (fresh.focalPoint?.x ?? 50) !== (slot.photo.focalPoint?.x ?? 50) ||
        (fresh.focalPoint?.y ?? 50) !== (slot.photo.focalPoint?.y ?? 50);
      const titleChanged = fresh.title !== slot.photo.title;
      if (!fpChanged && !titleChanged) return slot;
      changed = true;
      return { ...slot, photo: fresh };
    });
    if (changed) {
      slotsRef.current = nextSlots;
      setSlots(nextSlots);
    }
  }, [pool]);

  // Track when the active video entered screen and enforce a hard 30s playback cap
  const activeVideoKey = useMemo(() => {
    const vid = slots.find((s) => isVideoItem(s.photo));
    return vid ? `${vid.photo.id}-${vid.revision}` : null;
  }, [slots]);

  useEffect(() => {
    if (!activeVideoKey) {
      videoShownAtRef.current = null;
      return;
    }
    if (!videoShownAtRef.current || videoShownAtRef.current.key !== activeVideoKey) {
      videoShownAtRef.current = { key: activeVideoKey, at: Date.now() };
    }
    if (effectivePaused || pool.length <= 1) return;

    const elapsed = Date.now() - videoShownAtRef.current.at;
    const remainingMs = Math.max(250, MAX_VIDEO_PLAYBACK_SEC * 1000 - elapsed);
    const timer = window.setTimeout(() => {
      if (settings.transitionMode === 'spread') {
        triggerNewSpread(true);
      } else {
        const idx = slotsRef.current.findIndex((s) => isVideoItem(s.photo));
        if (idx >= 0) {
          triggerSingleSwap(false, idx);
        }
      }
    }, remainingMs);

    return () => window.clearTimeout(timer);
  }, [activeVideoKey, effectivePaused, settings.transitionMode, pool.length, triggerNewSpread, triggerSingleSwap]);

  // Mid-beat dynamic frame-crop introduction:
  // When e.g. 2 panels are visible and one is animating, occasionally crop the resting frame
  // midway through the glide to introduce a third image organically.
  // Disabled when simplified low-RAM transitions are enabled.
  useEffect(() => {
    const effectiveMax = Math.min(Math.max(1, effectiveMaxPanels), Math.max(1, maxDistinctMedia));
    if (
      simpleTransitions ||
      effectivePaused ||
      settings.transitionMode === 'spread' ||
      kenBurnsIndex === null ||
      slots.length < 2 ||
      slots.length >= effectiveMax ||
      pool.length <= slots.length
    ) {
      return;
    }

    const splitChance = slots.length === 2 ? 0.52 : 0.32;
    if (Math.random() > splitChance) return;

    const delayMs = Math.max(1800, Math.round(settings.panelIntervalSec * 460));
    const timer = window.setTimeout(() => {
      triggerSplitFrame(false);
    }, delayMs);

    return () => window.clearTimeout(timer);
    // Re-evaluate only on each new beat or spread
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beatCycle, simpleTransitions, effectivePaused, settings.transitionMode, settings.panelIntervalSec]);

  // Main slideshow cadence loop with varied, non-repetitive choreography
  useEffect(() => {
    if (effectivePaused || pool.length <= 1) return;

    const intervalMs =
      settings.transitionMode === 'spread'
        ? settings.spreadIntervalSec * 1000
        : settings.panelIntervalSec * 1000;

    const id = window.setInterval(() => {
      const hasPlayingOnceVideo =
        playOnceAndSwap && slotsRef.current.some((s) => isVideoItem(s.photo));

      if (settings.transitionMode === 'spread') {
        // In Play Once & Swap mode, let the active video finish once before rotating the spread
        if (hasPlayingOnceVideo) return;
        triggerNewSpread(true);
        return;
      }

      swapCountRef.current += 1;
      const swapsBeforeSpread = Math.max(
        3,
        Math.round(settings.spreadIntervalSec / Math.max(settings.panelIntervalSec, 3))
      );

      if (
        settings.transitionMode === 'mixed' &&
        swapCountRef.current >= swapsBeforeSpread &&
        !hasPlayingOnceVideo
      ) {
        triggerNewSpread(true);
        return;
      }

      const activeKb = kenBurnsIndexRef.current;

      // If a frame just completed its Ken Burns glide, always swap or retire it cleanly (zero snap-back)
      if (activeKb !== null) {
        lastBeatWasStillRef.current = false;
        if (!simpleTransitions && !hasPlayingOnceVideo && slots.length >= 3 && Math.random() < 0.22) {
          const merged = triggerMergeFrame(activeKb);
          if (!merged) triggerSingleSwap(true);
        } else {
          triggerSingleSwap(true);
        }
        setBeatCycle((c) => c + 1);
        return;
      }

      // Quiet beat (no active Ken Burns): vary organically between stillness, frame-crop split, merge, or swap
      const effectiveMax = Math.min(Math.max(1, effectiveMaxPanels), Math.max(1, maxDistinctMedia));
      const roll = Math.random();

      if (!lastBeatWasStillRef.current && roll < 0.22) {
        // Hold completely still with no transitions until the next beat
        lastBeatWasStillRef.current = true;
        const nextKb = chooseNextKenBurnsIndex(
          slotsRef.current,
          slotsRef.current.map((_, i) => i),
          true
        );
        kenBurnsIndexRef.current = nextKb;
        setKenBurnsIndex(nextKb);
        setBeatCycle((c) => c + 1);
        return;
      }

      lastBeatWasStillRef.current = false;

      if (!simpleTransitions && slots.length < effectiveMax && pool.length > slots.length && roll < 0.55) {
        const splitOk = triggerSplitFrame(true);
        if (!splitOk) triggerSingleSwap(true);
      } else if (!simpleTransitions && !hasPlayingOnceVideo && slots.length >= 3 && roll < 0.72) {
        const merged = triggerMergeFrame(null);
        if (!merged) triggerSingleSwap(true);
      } else {
        triggerSingleSwap(true);
      }
      setBeatCycle((c) => c + 1);
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [
    effectivePaused,
    simpleTransitions,
    settings.transitionMode,
    settings.panelIntervalSec,
    settings.spreadIntervalSec,
    effectiveMaxPanels,
    playOnceAndSwap,
    pool.length,
    maxDistinctMedia,
    slots.length,
    triggerNewSpread,
    triggerSingleSwap,
    triggerSplitFrame,
    triggerMergeFrame,
    chooseNextKenBurnsIndex,
  ]);

  // Handle remote commands broadcast from the management console via SSE
  useEffect(() => {
    if (!lastCommand || lastCommand.at === handledCmdAtRef.current) return;
    handledCmdAtRef.current = lastCommand.at;
    if (lastCommand.command === 'next_spread') {
      triggerNewSpread(true);
    } else if (lastCommand.command === 'swap_panel') {
      triggerSingleSwap(true, null, true);
    } else if (lastCommand.command === 'reload') {
      window.location.reload();
    }
  }, [lastCommand, triggerNewSpread, triggerSingleSwap]);

  const suppressMoveUntilRef = useRef<number>(0);
  const suppressClickUntilRef = useRef<number>(0);
  const touchStartRef = useRef<{ x: number; y: number; at: number } | null>(null);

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
    if (hideControlBar) return;
    setHudVisible(true);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => {
      if (!galleryMenuOpen) setHudVisible(false);
    }, 3200);
  }, [galleryMenuOpen, hideControlBar]);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (disableSwipes || photos.length === 0 || galleryMenuOpen || e.touches.length !== 1) {
        touchStartRef.current = null;
        return;
      }
      if (
        e.target instanceof Element &&
        e.target.closest('button, a, input, select, [data-no-gesture="true"]')
      ) {
        touchStartRef.current = null;
        return;
      }
      const touch = e.touches[0];
      touchStartRef.current = { x: touch.clientX, y: touch.clientY, at: Date.now() };
    },
    [disableSwipes, photos.length, galleryMenuOpen]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (disableSwipes || e.touches.length !== 1) {
        touchStartRef.current = null;
      }
    },
    [disableSwipes]
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (disableSwipes) {
        touchStartRef.current = null;
        return;
      }
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start || e.changedTouches.length === 0) return;

      const elapsed = Date.now() - start.at;
      if (elapsed > 850) return;

      const touch = e.changedTouches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const minDistance = 48;

      // Swipe right -> Next magazine spread
      if (dx >= minDistance && absX > absY * 1.25) {
        suppressClickUntilRef.current = Date.now() + 400;
        triggerNewSpread(true);
        return;
      }

      // Swipe up -> Swap a single panel
      if (dy <= -minDistance && absY > absX * 1.25) {
        suppressClickUntilRef.current = Date.now() + 400;
        triggerSingleSwap(true, null, true);
      }
    },
    [disableSwipes, triggerNewSpread, triggerSingleSwap]
  );

  const handleTouchCancel = useCallback(() => {
    touchStartRef.current = null;
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (hideControlBar) return;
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
        triggerSingleSwap(true, null, true);
        showHudTemporarily();
      } else if (e.key === 'Escape') {
        hideHud();
      } else if (!kioskMode && (e.key.toLowerCase() === 'm' || e.key.toLowerCase() === 's')) {
        onOpenManager();
      } else if (e.key.toLowerCase() === 'f') {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        } else {
          void document.documentElement.requestFullscreen?.().catch(() => {});
        }
      }
    };
    if (!hideControlBar) {
      window.addEventListener('pointermove', onMove, { passive: true });
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('keydown', onKey);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, [hideControlBar, kioskMode, showHudTemporarily, hideHud, onTogglePause, onOpenManager, triggerNewSpread, triggerSingleSwap]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  const dimActive = isNightDimActive(settings, now);
  const outerPad = settings.gutterPx / 2;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#050505] ${disableSwipes ? '' : 'touch-none'}`}
      onTouchStart={disableSwipes ? undefined : handleTouchStart}
      onTouchMove={disableSwipes ? undefined : handleTouchMove}
      onTouchEnd={disableSwipes ? undefined : handleTouchEnd}
      onTouchCancel={disableSwipes ? undefined : handleTouchCancel}
      onClick={
        hideControlBar
          ? undefined
          : () => {
              if (Date.now() < suppressClickUntilRef.current) return;
              if (galleryMenuOpen) {
                setGalleryMenuOpen(false);
              } else if (hudVisible) {
                hideHud();
              } else {
                showHudTemporarily();
              }
            }
      }
    >
      {/* Mosaic canvas with optional burn-in pixel shift */}
      {photos.length === 0 ? (
        <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center bg-[#050505]">
          <h1 className="font-[var(--font-display)] text-4xl font-light tracking-tight text-[#f4f4f5] mb-3">
            Folio
          </h1>
          <p className="text-sm text-[#a1a1aa] max-w-sm leading-relaxed mb-8">
            {kioskMode
              ? 'Your gallery is currently empty. Add photos from the Folio management console on another device.'
              : 'Your gallery is currently empty. Upload photos, short videos, drop a ZIP archive, or connect Google Drive to begin the slideshow.'}
          </p>
          {!kioskMode && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onOpenManager('galleries');
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-sm font-medium hover:bg-[#f0bc5c] transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Add Photos</span>
            </button>
          )}
        </div>
      ) : (
        <div
          className="absolute inset-0 transition-opacity ease-out"
          style={{
            opacity: spreadTransitioning ? 0 : 1,
            transitionDuration: `${Math.min(480, settings.transitionDurationMs * 0.45)}ms`,
            padding: `${outerPad}px`,
            boxSizing: 'border-box',
            transform:
              !nestMode && (pixelShift.x !== 0 || pixelShift.y !== 0)
                ? `translate3d(${pixelShift.x}px, ${pixelShift.y}px, 0)`
                : undefined,
          }}
        >
          <div key={spreadKey} className="relative w-full h-full">
            {/* Retired panels fading out underneath while an adjacent panel smoothly expands over them */}
            {exitingSlots.map(({ key, slot }) => (
              <div
                key={key}
                className="absolute z-0 pointer-events-none"
                style={{
                  left: `${slot.cell.x * 100}%`,
                  top: `${slot.cell.y * 100}%`,
                  width: `${slot.cell.w * 100}%`,
                  height: `${slot.cell.h * 100}%`,
                  padding: `${settings.gutterPx / 2}px`,
                  boxSizing: 'border-box',
                }}
              >
                <div
                  className="w-full h-full overflow-hidden bg-[#0e0e10]"
                  style={
                    settings.radiusPx > 0 ? { borderRadius: `${settings.radiusPx}px` } : undefined
                  }
                >
                  {isVideoItem(slot.photo) && !slot.photo.posterUrl ? (
                    nestMode ? (
                      <div className="w-full h-full bg-[#0e0e10]" />
                    ) : (
                      <video
                        src={slot.photo.url}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover opacity-80"
                        style={{ objectPosition: focalPointToObjectPosition(slot.photo.focalPoint) }}
                      />
                    )
                  ) : (
                    <img
                      src={slot.photo.posterUrl || slot.photo.url}
                      alt=""
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-80"
                      style={{ objectPosition: focalPointToObjectPosition(slot.photo.focalPoint) }}
                    />
                  )}
                </div>
              </div>
            ))}

            {slots.map((slot, idx) => (
              <MosaicPanel
                key={slot.cell.id}
                slot={slot}
                gutterPx={settings.gutterPx}
                radiusPx={nestMode && slots.length === 1 ? 0 : settings.radiusPx}
                transitionStyle={settings.transitionStyle}
                transitionDurationMs={settings.transitionDurationMs}
                kenBurnsActive={
                  effectiveKenBurns &&
                  settings.kenBurnsIntensity > 0 &&
                  !isVideoItem(slot.photo) &&
                  kenBurnsIndex !== null &&
                  idx === kenBurnsIndex % Math.max(1, slots.length)
                }
                kenBurnsIntensity={settings.kenBurnsIntensity}
                kenBurnsDurationSec={
                  settings.transitionMode === 'spread'
                    ? settings.spreadIntervalSec + 0.8
                    : settings.panelIntervalSec + 0.8
                }
                paused={effectivePaused}
                videoSoundEnabled={effectiveVideoSound}
                loopVideo={!playOnceAndSwap || pool.length <= 1}
                onVideoEnded={handleVideoEnded}
                showMetadata={settings.showMetadata}
                metadataPosition={settings.metadataPosition ?? 'bottom-left'}
                metadataStyle={settings.metadataStyle ?? 'hairline'}
                metadataLayout={settings.metadataLayout ?? 'inline'}
                metadataFields={settings.metadataFields}
                galleries={galleries}
                activeLabel={playable.label}
                nestMode={nestMode}
                simpleTransitions={simpleTransitions}
                hiddenAndUnloaded={pauseWhenHidden && isPageHidden}
              />
            ))}
          </div>
        </div>
      )}

      {/* Nighttime dimming scrim (only mounted when enabled or active) */}
      {(settings.nightDimEnabled || dimActive) && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10 bg-black transition-opacity duration-[2000ms]"
          style={{ opacity: dimActive ? settings.nightDimOpacity : 0 }}
        />
      )}

      {/* Minimal corner overlays: clock, date, weather */}
      {photos.length > 0 && (
        <DisplayOverlays
          settings={settings}
          weather={weather}
          now={now}
          nestMode={nestMode}
        />
      )}

      {/* Auto-hiding minimalist control HUD (completely omitted when hidden in Kiosk/Nest mode) */}
      {!hideControlBar && (
        <div
          data-no-gesture="true"
          onClick={(e) => e.stopPropagation()}
          className={`fixed bottom-7 left-1/2 -translate-x-1/2 z-30 transition-all duration-300 ${
            hudVisible || galleryMenuOpen
              ? 'opacity-100 translate-y-0 pointer-events-auto'
              : 'opacity-0 translate-y-2 pointer-events-none'
          }`}
        >
          {/* Quick gallery picker popover */}
          {galleryMenuOpen && (
            <div
              className={`mb-2.5 w-64 max-h-[60vh] overflow-y-auto touch-pan-y rounded-xl border border-[#262629] p-1.5 shadow-2xl ${
                disableBackdropBlur ? 'bg-[#111113]/96' : 'bg-[#111113]/95 backdrop-blur-md'
              }`}
            >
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

          <div
            className={`flex items-center gap-1 px-2 py-1.5 rounded-full border border-white/10 shadow-2xl ${
              disableBackdropBlur ? 'bg-[#111113]/96' : 'bg-[#111113]/88 backdrop-blur-md'
            }`}
          >
            <button
              onClick={onTogglePause}
              title={settings.paused ? 'Resume (Space)' : 'Pause (Space)'}
              className="h-9 w-9 inline-flex items-center justify-center rounded-full text-[#f4f4f5] hover:bg-white/10 transition-colors cursor-pointer"
            >
              {settings.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>

            <button
              onClick={() => triggerSingleSwap(true, null, true)}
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

            {!kioskMode && (
              <>
                <div className="w-px h-4 bg-white/15 mx-1" aria-hidden="true" />

                <button
                  onClick={() => onOpenManager('galleries')}
                  className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-full bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium hover:bg-[#f0bc5c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Manage</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Subtle corner manage button for touch screens before pointer move */}
      {!hudVisible &&
        !kioskMode &&
        !hideControlBar &&
        (settings.showCornerSettings ?? true) &&
        photos.length > 0 && (
          <button
            aria-label="Open management console"
            onClick={(e) => {
              e.stopPropagation();
              onOpenManager('galleries');
            }}
            className="fixed top-5 right-5 z-20 h-9 w-9 rounded-full bg-black/25 hover:bg-black/60 text-white/40 hover:text-white/95 inline-flex items-center justify-center transition-all duration-300 opacity-30 hover:opacity-100 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        )}
    </div>
  );
};
