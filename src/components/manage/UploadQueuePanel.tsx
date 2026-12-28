import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  X,
  XCircle,
} from 'lucide-react';
import { formatBytes } from '../../shared/types';

export type UploadQueueStatus = 'queued' | 'uploading' | 'done' | 'skipped' | 'failed';

export interface UploadSkippedEntry {
  filename: string;
  reason: string;
}

export interface UploadQueueItem {
  id: string;
  filename: string;
  sizeBytes: number;
  status: UploadQueueStatus;
  addedCount?: number;
  convertedCount?: number;
  trimmedCount?: number;
  note?: string;
  reason?: string;
  subSkipped?: UploadSkippedEntry[];
}

interface UploadQueuePanelProps {
  items: UploadQueueItem[];
  isActive: boolean;
  onCancelRemaining: () => void;
  onDismiss: () => void;
}

export const UploadQueuePanel: React.FC<UploadQueuePanelProps> = ({
  items,
  isActive,
  onCancelRemaining,
  onDismiss,
}) => {
  const [showAllFiles, setShowAllFiles] = useState(false);

  const stats = useMemo(() => {
    let settled = 0;
    let added = 0;
    let converted = 0;
    let trimmed = 0;
    let activeIndex = 0;
    const problemRows: Array<{
      key: string;
      filename: string;
      kind: 'skipped' | 'failed';
      reason: string;
    }> = [];

    items.forEach((item, index) => {
      if (item.status === 'uploading') {
        activeIndex = index + 1;
      }
      if (item.status === 'done' || item.status === 'skipped' || item.status === 'failed') {
        settled += 1;
      }
      if (item.status === 'done') {
        added += item.addedCount ?? 1;
        converted += item.convertedCount ?? 0;
        trimmed += item.trimmedCount ?? 0;
        if (item.subSkipped && item.subSkipped.length > 0) {
          item.subSkipped.forEach((sub, subIdx) => {
            problemRows.push({
              key: `${item.id}-sub-${subIdx}`,
              filename: sub.filename,
              kind: 'skipped',
              reason: sub.reason,
            });
          });
        }
      } else if (item.status === 'skipped' || item.status === 'failed') {
        if (item.subSkipped && item.subSkipped.length > 0) {
          item.subSkipped.forEach((sub, subIdx) => {
            problemRows.push({
              key: `${item.id}-sub-${subIdx}`,
              filename: sub.filename,
              kind: item.status === 'failed' ? 'failed' : 'skipped',
              reason: sub.reason,
            });
          });
        } else {
          problemRows.push({
            key: item.id,
            filename: item.filename,
            kind: item.status,
            reason:
              item.reason ||
              (item.status === 'failed' ? 'Upload failed' : 'Unsupported or invalid file'),
          });
        }
      }
    });

    const total = items.length;
    const pct = total > 0 ? Math.round((settled / total) * 100) : 0;
    const currentStep = isActive ? Math.max(activeIndex, Math.min(settled + 1, total)) : total;

    return {
      total,
      settled,
      added,
      converted,
      trimmed,
      pct,
      currentStep,
      problemRows,
    };
  }, [items, isActive]);

  if (items.length === 0) return null;

  const hasProblems = stats.problemRows.length > 0;
  const listVisible = showAllFiles || isActive;

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl bg-[#111113] border border-[#222226] overflow-hidden"
    >
      {/* Hairline progress bar */}
      <div className="h-[2px] w-full bg-[#1c1c20]">
        <div
          className={`h-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            !isActive && hasProblems && stats.added === 0 ? 'bg-red-400/80' : 'bg-[#e5a93b]'
          }`}
          style={{ width: `${isActive ? Math.max(4, stats.pct) : 100}%` }}
        />
      </div>

      {/* Summary header */}
      <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            {isActive ? (
              <Loader2 className="w-4 h-4 text-[#e5a93b] animate-spin shrink-0" />
            ) : hasProblems ? (
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#e5a93b] shrink-0" />
            )}
            <span className="font-[var(--font-display)] text-sm font-medium text-[#f4f4f5] tabular-nums">
              {isActive
                ? `Uploading ${stats.currentStep} of ${stats.total}`
                : hasProblems
                  ? stats.added > 0
                    ? 'Upload finished with skipped files'
                    : 'No supported files uploaded'
                  : 'Upload complete'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-[var(--font-mono)] tabular-nums text-[#a1a1aa] pl-6">
            <span>{stats.added} added</span>
            {stats.converted > 0 && (
              <>
                <span className="text-[#3f3f46]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[#e5a93b]">{stats.converted} converted from HEIC</span>
              </>
            )}
            {stats.trimmed > 0 && (
              <>
                <span className="text-[#3f3f46]" aria-hidden="true">
                  ·
                </span>
                <span>{stats.trimmed} trimmed to 30s</span>
              </>
            )}
            {hasProblems && (
              <>
                <span className="text-[#3f3f46]" aria-hidden="true">
                  ·
                </span>
                <span className="text-red-400">{stats.problemRows.length} skipped</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 pl-6 sm:pl-0 shrink-0">
          {!isActive && (
            <button
              type="button"
              onClick={() => setShowAllFiles((prev) => !prev)}
              className="text-xs text-[#a1a1aa] hover:text-[#f4f4f5] inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>{showAllFiles ? 'Hide queue' : `All files (${stats.total})`}</span>
              {showAllFiles ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {isActive ? (
            <button
              type="button"
              onClick={onCancelRemaining}
              className="h-7 px-2.5 rounded-md border border-[#2c2c31] bg-[#161619] text-xs text-[#d4d4d8] hover:text-[#f4f4f5] hover:border-[#3f3f46] transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancel remaining
            </button>
          ) : (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss upload summary"
              className="h-7 px-2.5 rounded-md border border-[#2c2c31] bg-[#161619] text-xs text-[#d4d4d8] hover:text-[#f4f4f5] hover:border-[#3f3f46] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>Dismiss</span>
            </button>
          )}
        </div>
      </div>

      {/* Persistent Skipped & Failed breakdown whenever any files were skipped or failed */}
      {hasProblems && !listVisible && (
        <div className="border-t border-[#1e1e22] bg-[#0e0e10] px-4 py-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-[var(--font-mono)] uppercase tracking-wider text-[#8e8e96]">
            <span>Skipped & Failed ({stats.problemRows.length})</span>
            <span>Reason</span>
          </div>
          <ul className="max-h-48 overflow-y-auto divide-y divide-[#1a1a1e]">
            {stats.problemRows.map((row) => (
              <li
                key={row.key}
                className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {row.kind === 'failed' ? (
                    <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  )}
                  <span className="text-[#e4e4e7] truncate">{row.filename}</span>
                </div>
                <div className="flex items-center gap-1.5 pl-5 sm:pl-0 shrink-0 text-right">
                  <span
                    className={
                      row.kind === 'failed' ? 'text-red-400 font-medium' : 'text-amber-300/90'
                    }
                  >
                    {row.kind === 'failed' ? 'Failed' : 'Skipped'}
                  </span>
                  <span className="text-[#52525b]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#a1a1aa]">{row.reason}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Live / expanded per-file queue rows */}
      {listVisible && (
        <div className="border-t border-[#1e1e22] bg-[#0e0e10] px-4 py-1.5">
          <ul className="max-h-64 overflow-y-auto divide-y divide-[#1a1a1e]">
            {items.map((item) => (
              <li key={item.id} className="py-2 space-y-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {item.status === 'uploading' && (
                      <Loader2 className="w-3.5 h-3.5 text-[#e5a93b] animate-spin shrink-0" />
                    )}
                    {item.status === 'queued' && (
                      <Clock className="w-3.5 h-3.5 text-[#71717a] shrink-0" />
                    )}
                    {item.status === 'done' && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#e5a93b] shrink-0" />
                    )}
                    {item.status === 'skipped' && (
                      <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                    {item.status === 'failed' && (
                      <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    )}

                    <span className="text-[#e4e4e7] truncate">{item.filename}</span>
                    {item.sizeBytes > 0 && (
                      <>
                        <span className="text-[#3f3f46] shrink-0" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-[var(--font-mono)] text-[11px] text-[#71717a] tabular-nums shrink-0">
                          {formatBytes(item.sizeBytes)}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="pl-5 sm:pl-0 flex items-center gap-1.5 shrink-0 text-[11px] font-[var(--font-mono)]">
                    {item.status === 'queued' && <span className="text-[#71717a]">Queued</span>}
                    {item.status === 'uploading' && (
                      <span className="text-[#e5a93b]">
                        {/\.hei[cf]$/i.test(item.filename)
                          ? 'Converting HEIC...'
                          : /\.zip$/i.test(item.filename)
                            ? 'Extracting ZIP...'
                            : 'Uploading...'}
                      </span>
                    )}
                    {item.status === 'done' && (
                      <span className="text-[#a1a1aa]">{item.note || 'Added'}</span>
                    )}
                    {item.status === 'skipped' && (
                      <>
                        <span className="text-amber-300/90">Skipped</span>
                        {item.reason && (
                          <>
                            <span className="text-[#52525b]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#a1a1aa] font-[var(--font-sans)]">
                              {item.reason}
                            </span>
                          </>
                        )}
                      </>
                    )}
                    {item.status === 'failed' && (
                      <>
                        <span className="text-red-400">Failed</span>
                        {item.reason && (
                          <>
                            <span className="text-[#52525b]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#a1a1aa] font-[var(--font-sans)]">
                              {item.reason}
                            </span>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Inline skipped ZIP entries beneath archive row */}
                {item.subSkipped && item.subSkipped.length > 0 && (
                  <ul className="pl-5 pt-1 space-y-1">
                    {item.subSkipped.map((sub, idx) => (
                      <li
                        key={`${item.id}-detail-sub-${idx}`}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-3 text-[11px] text-[#a1a1aa]"
                      >
                        <span className="truncate text-[#d4d4d8]">{sub.filename}</span>
                        <span className="text-amber-300/85 shrink-0">{sub.reason}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
