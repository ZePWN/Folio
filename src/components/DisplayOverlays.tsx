import React from 'react';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Moon,
  Sun,
} from 'lucide-react';
import type {
  DisplaySettings,
  Gallery,
  OverlayCorner,
  PhotoItem,
  WeatherData,
} from '../shared/types';

interface DisplayOverlaysProps {
  settings: DisplaySettings;
  weather: WeatherData | null;
  now: Date;
  featuredPhoto: PhotoItem | null;
  galleries: Gallery[];
  activeLabel: string;
}

const CORNER_CLASSES: Record<OverlayCorner, string> = {
  'top-left': 'top-6 left-7 text-left items-start',
  'top-right': 'top-6 right-7 text-right items-end',
  'bottom-left': 'bottom-6 left-7 text-left items-start',
  'bottom-right': 'bottom-6 right-7 text-right items-end',
};

function WeatherIcon({ code, isDay }: { code: number; isDay: boolean }) {
  const cls = 'w-5 h-5 stroke-[1.5] text-[#f4f4f5]/90';
  if (code === 0 || code === 1) return isDay ? <Sun className={cls} /> : <Moon className={cls} />;
  if (code === 2 || code === 3) return <Cloud className={cls} />;
  if (code === 45 || code === 48) return <CloudFog className={cls} />;
  if (code >= 51 && code <= 57) return <CloudDrizzle className={cls} />;
  if (code >= 61 && code <= 67) return <CloudRain className={cls} />;
  if (code >= 71 && code <= 77) return <CloudSnow className={cls} />;
  if (code >= 80 && code <= 82) return <CloudRain className={cls} />;
  if (code >= 85 && code <= 86) return <CloudSnow className={cls} />;
  if (code >= 95) return <CloudLightning className={cls} />;
  return isDay ? <Sun className={cls} /> : <Moon className={cls} />;
}

function formatClock(now: Date, use24h: boolean): { time: string; period?: string } {
  if (use24h) {
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    return { time: `${h}:${m}` };
  }
  const h24 = now.getHours();
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const m = String(now.getMinutes()).padStart(2, '0');
  return { time: `${h12}:${m}`, period };
}

function formatDate(now: Date): string {
  return now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

export const DisplayOverlays: React.FC<DisplayOverlaysProps> = ({
  settings,
  weather,
  now,
  featuredPhoto,
  galleries,
  activeLabel,
}) => {
  const clock = formatClock(now, settings.clock24h);
  const dateText = formatDate(now);

  // Group overlays that happen to share the same corner so they stack cleanly
  const buckets: Record<OverlayCorner, React.ReactNode[]> = {
    'top-left': [],
    'top-right': [],
    'bottom-left': [],
    'bottom-right': [],
  };

  if (settings.showClock) {
    buckets[settings.clockPosition].push(
      <div
        key="clock"
        className="flex flex-col select-none"
        style={{ textShadow: '0 2px 18px rgba(0,0,0,0.85)' }}
      >
        <div className="flex items-baseline gap-1.5 font-[var(--font-display)] leading-none tracking-tight text-[#f4f4f5]">
          <span className="text-[clamp(2.5rem,5.2vw,4.5rem)] font-light tabular-nums">
            {clock.time}
          </span>
          {clock.period && (
            <span className="text-sm font-normal tracking-wide text-[#f4f4f5]/75">
              {clock.period}
            </span>
          )}
        </div>
        {settings.showDate && (
          <div className="mt-1.5 text-[13px] tracking-[0.02em] text-[#f4f4f5]/80 font-normal">
            {dateText}
          </div>
        )}
      </div>
    );
  }

  if (settings.showWeather && weather) {
    buckets[settings.weatherPosition].push(
      <div
        key="weather"
        className="flex flex-col select-none"
        style={{ textShadow: '0 2px 16px rgba(0,0,0,0.85)' }}
      >
        <div className="flex items-center gap-2.5">
          <WeatherIcon code={weather.weatherCode} isDay={weather.isDay} />
          <span className="font-[var(--font-display)] text-[clamp(1.75rem,3vw,2.5rem)] font-light leading-none tabular-nums text-[#f4f4f5]">
            {weather.temperature}°
          </span>
        </div>
        <div className="mt-1 flex items-center gap-2 text-[12px] tracking-[0.02em] text-[#f4f4f5]/80">
          <span>{weather.city}</span>
          <span aria-hidden="true" className="text-[#f4f4f5]/45">·</span>
          <span>{weather.condition}</span>
        </div>
      </div>
    );
  }

  if (settings.showMetadata && featuredPhoto && settings.metadataFields.length > 0) {
    const fields = settings.metadataFields;
    const galleryNames = featuredPhoto.galleryIds
      .map((gid) => galleries.find((g) => g.id === gid)?.name)
      .filter(Boolean) as string[];
    const exif = featuredPhoto.exif;
    const exposureParts = [exif?.focalLength, exif?.aperture, exif?.shutterSpeed, exif?.iso ? `ISO ${exif.iso}` : undefined]
      .filter(Boolean) as string[];

    const primaryLine = fields.includes('title') ? featuredPhoto.title : null;
    const secondaryParts: string[] = [];
    if (fields.includes('gallery')) {
      secondaryParts.push(galleryNames[0] || activeLabel);
    }
    if (fields.includes('camera') && exif?.camera) {
      secondaryParts.push(exif.camera);
    }
    if (fields.includes('date') && exif?.dateTaken) {
      secondaryParts.push(exif.dateTaken);
    }
    const showExposure = fields.includes('exposure') && exposureParts.length > 0;

    if (primaryLine || secondaryParts.length > 0 || showExposure) {
      buckets[settings.metadataPosition].push(
        <div
          key="metadata"
          className="flex flex-col max-w-[360px] select-none transition-opacity duration-700"
          style={{ textShadow: '0 2px 16px rgba(0,0,0,0.88)' }}
        >
          {primaryLine && (
            <div className="font-[var(--font-serif)] text-[clamp(1.1rem,1.6vw,1.45rem)] font-medium tracking-[0.01em] text-[#f4f4f5]/95 leading-snug">
              {primaryLine}
            </div>
          )}
          {secondaryParts.length > 0 && (
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#f4f4f5]/75 tracking-[0.015em]">
              {secondaryParts.map((part, idx) => (
                <React.Fragment key={`${part}-${idx}`}>
                  {idx > 0 && (
                    <span aria-hidden="true" className="text-[#f4f4f5]/40">
                      ·
                    </span>
                  )}
                  <span>{part}</span>
                </React.Fragment>
              ))}
            </div>
          )}
          {showExposure && (
            <div className="mt-1 font-[var(--font-mono)] text-[11px] text-[#f4f4f5]/65 tabular-nums tracking-[0.02em]">
              {exposureParts.join('  ')}
            </div>
          )}
        </div>
      );
    }
  }

  const hasBottomLeft = buckets['bottom-left'].length > 0;
  const hasBottomRight = buckets['bottom-right'].length > 0;
  const hasTopLeft = buckets['top-left'].length > 0;
  const hasTopRight = buckets['top-right'].length > 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {/* Measured scrims ensure WCAG AA readability regardless of artwork brightness */}
      {(hasBottomLeft || hasBottomRight) && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[34vh] max-h-[260px] bg-gradient-to-t from-black/75 via-black/32 to-transparent"
        />
      )}
      {(hasTopLeft || hasTopRight) && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[24vh] max-h-[190px] bg-gradient-to-b from-black/68 via-black/24 to-transparent"
        />
      )}

      {(Object.keys(buckets) as OverlayCorner[]).map((corner) => {
        if (buckets[corner].length === 0) return null;
        return (
          <div
            key={corner}
            className={`absolute flex flex-col gap-3 transition-all duration-700 ${CORNER_CLASSES[corner]}`}
          >
            {buckets[corner]}
          </div>
        );
      })}
    </div>
  );
};
