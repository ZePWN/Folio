import React from 'react';
import type {
  Gallery,
  MetadataField,
  MetadataLayout,
  MetadataPosition,
  MetadataStyle,
  PhotoItem,
} from '../shared/types';

export interface PhotoMetadataCaptionProps {
  photo: PhotoItem;
  galleries: Gallery[];
  activeLabel: string;
  position: MetadataPosition;
  style: MetadataStyle;
  layout: MetadataLayout;
  fields: MetadataField[];
  compact?: boolean;
  nestMode?: boolean;
}

const POSITION_CLASSES: Record<MetadataPosition, string> = {
  'top-left': 'top-3 left-3.5 sm:top-4 sm:left-4 text-left items-start',
  'top-center': 'top-3 left-1/2 -translate-x-1/2 sm:top-4 text-center items-center',
  'top-right': 'top-3 right-3.5 sm:top-4 sm:right-4 text-right items-end',
  'bottom-left': 'bottom-3 left-3.5 sm:bottom-4 sm:left-4 text-left items-start',
  'bottom-center': 'bottom-3 left-1/2 -translate-x-1/2 sm:bottom-4 text-center items-center',
  'bottom-right': 'bottom-3 right-3.5 sm:bottom-4 sm:right-4 text-right items-end',
};

const COMPACT_POSITION_CLASSES: Record<MetadataPosition, string> = {
  'top-left': 'top-2.5 left-3 text-left items-start',
  'top-center': 'top-2.5 left-1/2 -translate-x-1/2 text-center items-center',
  'top-right': 'top-2.5 right-3 text-right items-end',
  'bottom-left': 'bottom-2.5 left-3 text-left items-start',
  'bottom-center': 'bottom-2.5 left-1/2 -translate-x-1/2 text-center items-center',
  'bottom-right': 'bottom-2.5 right-3 text-right items-end',
};

const ALIGN_FLEX: Record<MetadataPosition, string> = {
  'top-left': 'justify-start text-left',
  'top-center': 'justify-center text-center',
  'top-right': 'justify-end text-right',
  'bottom-left': 'justify-start text-left',
  'bottom-center': 'justify-center text-center',
  'bottom-right': 'justify-end text-right',
};

interface CaptionSegment {
  key: MetadataField;
  text: string;
  isPrimary?: boolean;
  isMono?: boolean;
}

export const PhotoMetadataCaption: React.FC<PhotoMetadataCaptionProps> = ({
  photo,
  galleries,
  activeLabel,
  position,
  style,
  layout,
  fields,
  compact = false,
  nestMode = false,
}) => {
  if (!fields || fields.length === 0) return null;

  const galleryName =
    photo.galleryIds
      .map((gid) => galleries.find((g) => g.id === gid)?.name)
      .find(Boolean) || activeLabel;

  const exif = photo.exif;
  const exposureParts = [
    exif?.focalLength,
    exif?.aperture,
    exif?.shutterSpeed,
    exif?.iso ? `ISO ${exif.iso}` : undefined,
  ].filter(Boolean) as string[];
  const exposureText = exposureParts.join(' ');

  const titleText = fields.includes('title') ? photo.title : null;
  const galleryText = fields.includes('gallery') && galleryName ? galleryName : null;
  const cameraText = fields.includes('camera') && exif?.camera ? exif.camera : null;
  const dateText = fields.includes('date') && exif?.dateTaken ? exif.dateTaken : null;
  const showExposure = fields.includes('exposure') && exposureText.length > 0;

  const inlineSegments: CaptionSegment[] = [];
  if (titleText) inlineSegments.push({ key: 'title', text: titleText, isPrimary: true });
  if (galleryText) inlineSegments.push({ key: 'gallery', text: galleryText });
  if (cameraText) inlineSegments.push({ key: 'camera', text: cameraText });
  if (showExposure) inlineSegments.push({ key: 'exposure', text: exposureText, isMono: true });
  if (dateText) inlineSegments.push({ key: 'date', text: dateText, isMono: true });

  if (inlineSegments.length === 0) return null;

  const isTop = position.startsWith('top-');
  const isCentered = position.endsWith('-center');
  const posClass = compact ? COMPACT_POSITION_CLASSES[position] : POSITION_CLASSES[position];
  const widthClass = isCentered
    ? 'w-[calc(100%-2rem)] max-w-[92%]'
    : 'max-w-[calc(100%-2rem)]';

  const secondaryParts = [galleryText, cameraText, dateText].filter(Boolean) as string[];

  const renderInline = () => {
    if (style === 'hairline') {
      return (
        <div
          className={`flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-[var(--font-display)] font-extralight tracking-[0.06em] leading-snug ${
            compact ? 'text-[11px]' : 'text-[clamp(0.76rem,0.95vw,0.9rem)]'
          } ${ALIGN_FLEX[position]}`}
        >
          {inlineSegments.map((seg, idx) => (
            <React.Fragment key={seg.key}>
              {idx > 0 && (
                <span aria-hidden="true" className="text-white/35 font-thin select-none">
                  ·
                </span>
              )}
              <span
                className={
                  seg.isPrimary
                    ? 'text-white/92 font-extralight'
                    : seg.isMono
                    ? 'text-white/70 font-thin tabular-nums'
                    : 'text-white/72 font-thin'
                }
              >
                {seg.text}
              </span>
            </React.Fragment>
          ))}
        </div>
      );
    }

    if (style === 'editorial') {
      return (
        <div
          className={`flex flex-wrap items-baseline gap-x-2 gap-y-0.5 leading-snug ${ALIGN_FLEX[position]}`}
        >
          {inlineSegments.map((seg, idx) => (
            <React.Fragment key={seg.key}>
              {idx > 0 && (
                <span aria-hidden="true" className="text-white/40 text-[11px] select-none">
                  ·
                </span>
              )}
              <span
                className={
                  seg.isPrimary
                    ? `font-[var(--font-serif)] font-normal tracking-[0.01em] text-white/95 ${
                        compact ? 'text-[14px]' : 'text-[clamp(0.95rem,1.25vw,1.15rem)]'
                      }`
                    : seg.isMono
                    ? `font-[var(--font-mono)] font-light text-white/70 tabular-nums tracking-[0.02em] ${
                        compact ? 'text-[10px]' : 'text-[11px]'
                      }`
                    : `font-[var(--font-sans)] font-light text-white/78 tracking-[0.015em] ${
                        compact ? 'text-[10.5px]' : 'text-[11.5px]'
                      }`
                }
              >
                {seg.text}
              </span>
            </React.Fragment>
          ))}
        </div>
      );
    }

    if (style === 'technical') {
      return (
        <div
          className={`flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-[var(--font-mono)] font-light tabular-nums tracking-[0.03em] leading-snug ${
            compact ? 'text-[10px]' : 'text-[11px]'
          } ${ALIGN_FLEX[position]}`}
        >
          {inlineSegments.map((seg, idx) => (
            <React.Fragment key={seg.key}>
              {idx > 0 && (
                <span aria-hidden="true" className="text-white/35 select-none">
                  ·
                </span>
              )}
              <span className={seg.isPrimary ? 'text-white/92' : 'text-white/70'}>
                {seg.text}
              </span>
            </React.Fragment>
          ))}
        </div>
      );
    }

    // minimal_caps
    return (
      <div
        className={`flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-[var(--font-display)] font-light uppercase tracking-[0.16em] leading-snug ${
          compact ? 'text-[9.5px]' : 'text-[10px] sm:text-[10.5px]'
        } ${ALIGN_FLEX[position]}`}
      >
        {inlineSegments.map((seg, idx) => (
          <React.Fragment key={seg.key}>
            {idx > 0 && (
              <span aria-hidden="true" className="text-white/35 select-none">
                ·
              </span>
            )}
            <span className={seg.isPrimary ? 'text-white/92' : 'text-white/68 tabular-nums'}>
              {seg.text}
            </span>
          </React.Fragment>
        ))}
      </div>
    );
  };

  const renderStacked = () => {
    if (style === 'hairline') {
      return (
        <div className="flex flex-col gap-0.5 font-[var(--font-display)]">
          {titleText && (
            <div
              className={`font-extralight tracking-[0.05em] text-white/92 leading-snug ${
                compact ? 'text-[13px]' : 'text-[clamp(0.92rem,1.25vw,1.15rem)]'
              }`}
            >
              {titleText}
            </div>
          )}
          {secondaryParts.length > 0 && (
            <div
              className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-thin tracking-[0.06em] text-white/74 ${
                compact ? 'text-[10.5px]' : 'text-[11.5px]'
              } ${ALIGN_FLEX[position]}`}
            >
              {secondaryParts.map((part, idx) => (
                <React.Fragment key={`${part}-${idx}`}>
                  {idx > 0 && (
                    <span aria-hidden="true" className="text-white/35">
                      ·
                    </span>
                  )}
                  <span>{part}</span>
                </React.Fragment>
              ))}
            </div>
          )}
          {showExposure && (
            <div
              className={`font-thin tracking-[0.08em] text-white/62 tabular-nums ${
                compact ? 'text-[10px]' : 'text-[10.5px]'
              }`}
            >
              {exposureParts.join(' · ')}
            </div>
          )}
        </div>
      );
    }

    if (style === 'editorial') {
      return (
        <div className="flex flex-col gap-0.5">
          {titleText && (
            <div
              className={`font-[var(--font-serif)] font-normal tracking-[0.01em] text-white/95 leading-snug ${
                compact ? 'text-[15px]' : 'text-[clamp(1.05rem,1.45vw,1.35rem)]'
              }`}
            >
              {titleText}
            </div>
          )}
          {secondaryParts.length > 0 && (
            <div
              className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-[var(--font-sans)] font-light text-white/75 tracking-[0.015em] ${
                compact ? 'text-[10.5px]' : 'text-[11.5px]'
              } ${ALIGN_FLEX[position]}`}
            >
              {secondaryParts.map((part, idx) => (
                <React.Fragment key={`${part}-${idx}`}>
                  {idx > 0 && (
                    <span aria-hidden="true" className="text-white/40">
                      ·
                    </span>
                  )}
                  <span>{part}</span>
                </React.Fragment>
              ))}
            </div>
          )}
          {showExposure && (
            <div
              className={`mt-0.5 font-[var(--font-mono)] font-light text-white/65 tabular-nums tracking-[0.02em] ${
                compact ? 'text-[9.5px]' : 'text-[10.5px]'
              }`}
            >
              {exposureParts.join('  ')}
            </div>
          )}
        </div>
      );
    }

    if (style === 'technical') {
      return (
        <div className="flex flex-col gap-0.5 font-[var(--font-mono)] font-light tabular-nums tracking-[0.03em]">
          {titleText && (
            <div
              className={`text-white/92 leading-snug ${
                compact ? 'text-[11px]' : 'text-[12px]'
              }`}
            >
              {titleText}
            </div>
          )}
          {secondaryParts.length > 0 && (
            <div
              className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-white/70 ${
                compact ? 'text-[9.5px]' : 'text-[10.5px]'
              } ${ALIGN_FLEX[position]}`}
            >
              {secondaryParts.map((part, idx) => (
                <React.Fragment key={`${part}-${idx}`}>
                  {idx > 0 && (
                    <span aria-hidden="true" className="text-white/35">
                      ·
                    </span>
                  )}
                  <span>{part}</span>
                </React.Fragment>
              ))}
            </div>
          )}
          {showExposure && (
            <div
              className={`text-white/60 ${
                compact ? 'text-[9.5px]' : 'text-[10px]'
              }`}
            >
              {exposureParts.join(' · ')}
            </div>
          )}
        </div>
      );
    }

    // minimal_caps
    return (
      <div className="flex flex-col gap-0.5 font-[var(--font-display)] font-light uppercase tracking-[0.16em]">
        {titleText && (
          <div
            className={`text-white/92 leading-snug ${
              compact ? 'text-[10px]' : 'text-[11px]'
            }`}
          >
            {titleText}
          </div>
        )}
        {secondaryParts.length > 0 && (
          <div
            className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-white/68 ${
              compact ? 'text-[9px]' : 'text-[9.5px]'
            } ${ALIGN_FLEX[position]}`}
          >
            {secondaryParts.map((part, idx) => (
              <React.Fragment key={`${part}-${idx}`}>
                {idx > 0 && (
                  <span aria-hidden="true" className="text-white/35">
                    ·
                  </span>
                )}
                <span>{part}</span>
              </React.Fragment>
            ))}
          </div>
        )}
        {showExposure && (
          <div
            className={`text-white/58 tabular-nums ${
              compact ? 'text-[8.5px]' : 'text-[9.5px]'
            }`}
          >
            {exposureParts.join(' · ')}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
      {/* Localized edge gradient keeps captions legible on bright photography without dimming the center */}
      <div
        aria-hidden="true"
        className={
          isTop
            ? 'absolute inset-x-0 top-0 h-[34%] max-h-[120px] bg-gradient-to-b from-black/62 via-black/22 to-transparent'
            : 'absolute inset-x-0 bottom-0 h-[36%] max-h-[130px] bg-gradient-to-t from-black/68 via-black/26 to-transparent'
        }
      />

      <div
        className={`absolute flex flex-col ${widthClass} ${posClass}`}
        style={nestMode ? undefined : { textShadow: '0 1px 12px rgba(0, 0, 0, 0.85)' }}
      >
        {layout === 'inline' ? renderInline() : renderStacked()}
      </div>
    </div>
  );
};
