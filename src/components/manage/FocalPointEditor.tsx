import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Pause, Play, RotateCcw } from 'lucide-react';
import {
  focalPointToObjectPosition,
  formatDuration,
  isCustomFocalPoint,
  isVideoItem,
} from '../../shared/types';
import type { FocalPoint, PhotoItem } from '../../shared/types';

interface FocalPointEditorProps {
  photo: PhotoItem;
  focalPoint: FocalPoint;
  onChange: (next: FocalPoint) => void;
  autoFocusCanvas?: boolean;
}

function clampCoord(val: number): number {
  return Math.round(Math.min(100, Math.max(0, val)) * 10) / 10;
}

export const FocalPointEditor: React.FC<FocalPointEditorProps> = ({
  photo,
  focalPoint,
  onChange,
  autoFocusCanvas = false,
}) => {
  const mediaBoxRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(photo.durationSec || 0);

  const isVideo = isVideoItem(photo);
  const isCustom = isCustomFocalPoint(focalPoint);
  const objectPosition = focalPointToObjectPosition(focalPoint);
  const previewSrc = isVideo ? photo.posterUrl || '' : photo.url;

  useEffect(() => {
    setVideoPlaying(false);
    setVideoTime(0);
    setVideoDuration(photo.durationSec || 0);
  }, [photo.id, photo.durationSec]);

  useEffect(() => {
    if (autoFocusCanvas) {
      mediaBoxRef.current?.focus();
    }
  }, [autoFocusCanvas, photo.id]);

  const updateFromClientPoint = (clientX: number, clientY: number) => {
    const el = mediaBoxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = clampCoord(((clientX - rect.left) / rect.width) * 100);
    const y = clampCoord(((clientY - rect.top) / rect.height) * 100);
    onChange({ x, y });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    setDragging(true);
    updateFromClientPoint(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.preventDefault();
    updateFromClientPoint(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onChange({ x: clampCoord(focalPoint.x - step), y: focalPoint.y });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onChange({ x: clampCoord(focalPoint.x + step), y: focalPoint.y });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      onChange({ x: focalPoint.x, y: clampCoord(focalPoint.y - step) });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      onChange({ x: focalPoint.x, y: clampCoord(focalPoint.y + step) });
    } else if (e.key === '0' || e.key === 'Backspace') {
      e.preventDefault();
      onChange({ x: 50, y: 50 });
    }
  };

  const toggleVideoPlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleScrub = (nextSec: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = nextSec;
    setVideoTime(nextSec);
  };

  return (
    <div className="bg-[#08080a] flex flex-col justify-between border-b md:border-b-0 md:border-r border-[#222226]">
      {/* Interactive Media Canvas */}
      <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-5 min-h-[260px]">
        <div
          ref={mediaBoxRef}
          tabIndex={0}
          role="application"
          aria-label={`Focal point crosshair for ${photo.title}. Current position ${Math.round(focalPoint.x)}% horizontal, ${Math.round(focalPoint.y)}% vertical. Click, drag, or use arrow keys to adjust.`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onKeyDown={handleKeyDown}
          className="relative inline-flex items-center justify-center max-w-full rounded-md overflow-hidden select-none touch-none cursor-crosshair focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a93b]"
        >
          {isVideo ? (
            <video
              ref={videoRef}
              src={photo.url}
              poster={photo.posterUrl}
              muted
              loop
              playsInline
              preload="metadata"
              onPlay={() => setVideoPlaying(true)}
              onPause={() => setVideoPlaying(false)}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) setVideoDuration(dur);
              }}
              onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
              className="block max-w-full max-h-[340px] w-auto h-auto pointer-events-none select-none"
            />
          ) : (
            <img
              src={photo.url}
              alt={photo.title}
              referrerPolicy="no-referrer"
              draggable={false}
              className="block max-w-full max-h-[340px] w-auto h-auto pointer-events-none select-none"
            />
          )}

          {/* Subtle rule-of-thirds composition guides while dragging */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${
              dragging ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
          </div>

          {/* High-contrast darkroom crosshair reticle */}
          <div
            aria-hidden="true"
            style={{
              left: `${focalPoint.x}%`,
              top: `${focalPoint.y}%`,
            }}
            className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 transition-transform duration-100 ${
              dragging ? 'scale-110' : 'scale-100'
            }`}
          >
            {/* Outer dark halo + crisp white ring */}
            <div className="relative w-9 h-9 rounded-full border-[1.5px] border-white/95 shadow-[0_0_0_1.5px_rgba(0,0,0,0.75),0_2px_10px_rgba(0,0,0,0.65)] flex items-center justify-center">
              {/* Four subtle crosshair ticks */}
              <span className="absolute -top-2 left-1/2 -translate-x-1/2 w-[1.5px] h-2 bg-white/95 shadow-[0_0_2px_rgba(0,0,0,0.9)]" />
              <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-[1.5px] h-2 bg-white/95 shadow-[0_0_2px_rgba(0,0,0,0.9)]" />
              <span className="absolute -left-2 top-1/2 -translate-y-1/2 h-[1.5px] w-2 bg-white/95 shadow-[0_0_2px_rgba(0,0,0,0.9)]" />
              <span className="absolute -right-2 top-1/2 -translate-y-1/2 h-[1.5px] w-2 bg-white/95 shadow-[0_0_2px_rgba(0,0,0,0.9)]" />
              {/* Warm amber center pip */}
              <span className="w-2 h-2 rounded-full bg-[#e5a93b] ring-1 ring-black/80" />
            </div>
          </div>
        </div>

        {/* Dedicated video transport strip (keeps crosshair drag unobstructed) */}
        {isVideo && (
          <div className="w-full mt-3 px-2 py-1.5 rounded-lg bg-[#111114] border border-[#222226] flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleVideoPlay}
              aria-label={videoPlaying ? 'Pause video preview' : 'Play video preview'}
              className="h-7 w-7 rounded-md bg-[#1a1a1f] hover:bg-[#24242b] text-[#f4f4f5] flex items-center justify-center shrink-0 cursor-pointer"
            >
              {videoPlaying ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, videoDuration || 1)}
              step={0.1}
              value={Math.min(videoTime, videoDuration || 1)}
              onChange={(e) => handleScrub(Number(e.target.value))}
              aria-label="Scrub video frame"
              className="folio-slider flex-1"
            />
            <span className="font-[var(--font-mono)] text-[11px] text-[#8e8e96] tabular-nums shrink-0">
              {formatDuration(videoTime)} / {formatDuration(videoDuration)}
            </span>
          </div>
        )}
      </div>

      {/* Coordinate Toolbar + Live Multi-Aspect Crop Previews */}
      <div className="px-4 sm:px-5 py-3.5 border-t border-[#1d1d21] bg-[#0b0b0d] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <Crosshair className="w-3.5 h-3.5 text-[#e5a93b] shrink-0" />
            <span className="text-[#d4d4d8] font-medium">Focus Point</span>
            <span className="text-[#3f3f46]">·</span>
            <span className="font-[var(--font-mono)] text-[11px] text-[#a1a1aa] tabular-nums">
              X {Math.round(focalPoint.x)}% · Y {Math.round(focalPoint.y)}%
            </span>
          </div>

          <button
            type="button"
            disabled={!isCustom}
            onClick={() => onChange({ x: 50, y: 50 })}
            className={`text-xs inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              isCustom
                ? 'text-[#e5a93b] hover:text-[#f0bc5c] cursor-pointer'
                : 'text-[#52525b] cursor-default'
            }`}
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Center</span>
          </button>
        </div>

        {/* Live Wide / Square / Portrait Crop Previews */}
        <div className="grid grid-cols-12 gap-2.5 items-end">
          {/* Wide 16:9 */}
          <div className="col-span-6 space-y-1">
            <div className="aspect-[16/9] rounded-md overflow-hidden bg-[#141417] border border-[#242429]">
              {previewSrc ? (
                <img
                  src={previewSrc}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                  style={{ objectPosition }}
                />
              ) : (
                <video
                  src={photo.url}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                  style={{ objectPosition }}
                />
              )}
            </div>
            <div className="text-[10px] font-[var(--font-mono)] text-[#71717a] uppercase tracking-wider">
              Wide · 16:9
            </div>
          </div>

          {/* Square 1:1 */}
          <div className="col-span-3 space-y-1">
            <div className="aspect-square rounded-md overflow-hidden bg-[#141417] border border-[#242429]">
              {previewSrc ? (
                <img
                  src={previewSrc}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                  style={{ objectPosition }}
                />
              ) : (
                <video
                  src={photo.url}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                  style={{ objectPosition }}
                />
              )}
            </div>
            <div className="text-[10px] font-[var(--font-mono)] text-[#71717a] uppercase tracking-wider">
              1:1
            </div>
          </div>

          {/* Portrait 2:3 */}
          <div className="col-span-3 space-y-1">
            <div className="aspect-[2/3] max-h-[96px] mx-auto w-full rounded-md overflow-hidden bg-[#141417] border border-[#242429]">
              {previewSrc ? (
                <img
                  src={previewSrc}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                  style={{ objectPosition }}
                />
              ) : (
                <video
                  src={photo.url}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                  style={{ objectPosition }}
                />
              )}
            </div>
            <div className="text-[10px] font-[var(--font-mono)] text-[#71717a] uppercase tracking-wider">
              Portrait
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
