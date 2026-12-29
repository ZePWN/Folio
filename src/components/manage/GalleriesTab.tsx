import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  Crosshair,
  FileArchive,
  FolderMinus,
  FolderPlus,
  ImageIcon,
  ImagePlus,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  classifyAspectRatio,
  focalPointToObjectPosition,
  formatBytes,
  formatDuration,
  isCustomFocalPoint,
  isVideoItem,
  resolveActiveScheduleRule,
} from '../../shared/types';
import type {
  DisplaySettings,
  FocalPoint,
  Gallery,
  PhotoItem,
  PlaybackMode,
  ScheduleRule,
} from '../../shared/types';
import { ConfirmModal } from '../ConfirmModal';
import { EditGalleryModal } from './EditGalleryModal';
import { FocalPointEditor } from './FocalPointEditor';
import { UploadQueuePanel } from './UploadQueuePanel';
import type { UploadQueueItem } from './UploadQueuePanel';

const CLIENT_SUPPORTED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.avif',
  '.heic',
  '.heif',
  '.mp4',
  '.mov',
  '.webm',
  '.m4v',
  '.zip',
]);
const CLIENT_SUPPORTED_MIMES = new Set([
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
const CLIENT_MAX_MEDIA_BYTES = 150 * 1024 * 1024;
const CLIENT_MAX_ZIP_BYTES = 300 * 1024 * 1024;

function getFileExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot).toLowerCase() : '';
}

function precheckUploadFile(file: File): string | null {
  const ext = getFileExtension(file.name || '');
  const mime = (file.type || '').toLowerCase();
  const isSupported =
    CLIENT_SUPPORTED_EXTENSIONS.has(ext) || (!ext && CLIENT_SUPPORTED_MIMES.has(mime));
  if (!isSupported) {
    return ext ? `Unsupported file format (${ext})` : 'Unsupported file type';
  }
  const limit = ext === '.zip' ? CLIENT_MAX_ZIP_BYTES : CLIENT_MAX_MEDIA_BYTES;
  if (file.size > limit) {
    return ext === '.zip' ? 'Exceeds 300 MB ZIP archive limit' : 'Exceeds 150 MB file limit';
  }
  return null;
}

interface GalleriesTabProps {
  photos: PhotoItem[];
  galleries: Gallery[];
  schedules: ScheduleRule[];
  settings: DisplaySettings;
  onUpdateSettings: (patch: Partial<DisplaySettings>) => Promise<void>;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'neutral' | 'error') => void;
}

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export const GalleriesTab: React.FC<GalleriesTabProps> = ({
  photos,
  galleries,
  schedules,
  settings,
  onUpdateSettings,
  onRefresh,
  onToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Gallery management state
  const [newName, setNewName] = useState('');
  const [editingGallery, setEditingGallery] = useState<Gallery | null>(null);
  const [galleryToDelete, setGalleryToDelete] = useState<Gallery | null>(null);

  // Unified filter & upload state (selecting a gallery card scopes both)
  const [filterGallery, setFilterGallery] = useState<string>('all');
  const [uploadTargetGallery, setUploadTargetGallery] = useState<string>('');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const pendingUploadsRef = useRef<Array<{ id: string; file: File; galleryIds: string[] }>>([]);
  const isProcessingQueueRef = useRef(false);
  const cancelQueueRef = useRef(false);
  const activeAbortRef = useRef<AbortController | null>(null);
  const batchStatsRef = useRef({
    added: 0,
    converted: 0,
    trimmed: 0,
    skipped: 0,
    failed: 0,
    targetGalleryId: '',
  });
  const [search, setSearch] = useState('');
  const [filterAspect, setFilterAspect] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [assignGalleryId, setAssignGalleryId] = useState<string>('');

  // Photo editor & delete state
  const [editingPhoto, setEditingPhoto] = useState<PhotoItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editGalleries, setEditGalleries] = useState<Set<string>>(() => new Set());
  const [editFocalPoint, setEditFocalPoint] = useState<FocalPoint>({ x: 50, y: 50 });
  const [focusCanvasOnOpen, setFocusCanvasOnOpen] = useState(false);
  const [confirmDeletePhotos, setConfirmDeletePhotos] = useState<{ ids: string[]; label: string } | null>(null);

  // Schedules state
  const [draftSchedules, setDraftSchedules] = useState<ScheduleRule[]>(schedules);
  const [savingSchedules, setSavingSchedules] = useState(false);

  useEffect(() => {
    setDraftSchedules(schedules);
  }, [schedules]);

  // Reset gallery filter if the selected gallery was deleted
  useEffect(() => {
    if (
      filterGallery !== 'all' &&
      filterGallery !== 'unassigned' &&
      !galleries.some((g) => g.id === filterGallery)
    ) {
      setFilterGallery('all');
      setUploadTargetGallery('');
    }
  }, [galleries, filterGallery]);

  // Capture Escape when the photo editor modal is open so it doesn't close the console
  useEffect(() => {
    if (!editingPhoto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setEditingPhoto(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editingPhoto]);

  const activeRule = resolveActiveScheduleRule(schedules, new Date());

  const activeFilterGalleryObj = useMemo(
    () => galleries.find((g) => g.id === filterGallery) || null,
    [galleries, filterGallery]
  );

  const selectGalleryFilter = (nextFilter: string) => {
    setFilterGallery(nextFilter);
    setSelectedIds(new Set());
    if (nextFilter === 'all' || nextFilter === 'unassigned') {
      setUploadTargetGallery('');
    } else {
      setUploadTargetGallery(nextFilter);
    }
  };

  const filteredPhotos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return photos.filter((p) => {
      if (filterGallery === 'unassigned' && p.galleryIds.length > 0) return false;
      if (
        filterGallery !== 'all' &&
        filterGallery !== 'unassigned' &&
        !p.galleryIds.includes(filterGallery)
      ) {
        return false;
      }
      if (filterAspect !== 'all' && classifyAspectRatio(p.aspectRatio) !== filterAspect) {
        return false;
      }
      if (q) {
        const hay = `${p.title} ${p.filename} ${p.exif?.camera || ''} ${p.exif?.location || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [photos, search, filterGallery, filterAspect]);

  // Gallery CRUD handlers
  const handleCreateGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      const created = await api.createGallery(newName.trim(), '');
      setNewName('');
      await onRefresh();
      selectGalleryFilter(created.id);
      onToast(`Created "${created.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create gallery.', 'error');
    }
  };

  const handleSaveGalleryEdit = async (
    galleryId: string,
    patch: { name: string; description: string; coverPhotoId: string | null; photoIds: string[] }
  ) => {
    try {
      await api.updateGallery(galleryId, patch);
      await onRefresh();
      onToast(`Updated "${patch.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update gallery.', 'error');
      throw err;
    }
  };

  const handleDeleteGallery = async () => {
    if (!galleryToDelete) return;
    try {
      await api.deleteGallery(galleryToDelete.id);
      if (filterGallery === galleryToDelete.id) {
        selectGalleryFilter('all');
      }
      await onRefresh();
      onToast(`Deleted "${galleryToDelete.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setGalleryToDelete(null);
    }
  };

  // Upload & Photo handlers (resilient sequential queue)
  const updateQueueItem = (id: string, patch: Partial<UploadQueueItem>) => {
    setUploadQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const processUploadQueue = async () => {
    if (isProcessingQueueRef.current) return;
    isProcessingQueueRef.current = true;
    cancelQueueRef.current = false;
    setUploading(true);

    let addedSinceRefresh = 0;

    try {
      while (pendingUploadsRef.current.length > 0 && !cancelQueueRef.current) {
        const nextTask = pendingUploadsRef.current.shift();
        if (!nextTask) break;

        updateQueueItem(nextTask.id, { status: 'uploading' });
        const controller = new AbortController();
        activeAbortRef.current = controller;

        try {
          const res = await api.uploadFiles(
            [nextTask.file],
            nextTask.galleryIds,
            'upload',
            controller.signal
          );

          const isZip = getFileExtension(nextTask.file.name) === '.zip';
          const converted = res.convertedCount || 0;
          const trimmed = res.trimmedCount || 0;
          const skippedDetails =
            res.skippedDetails && res.skippedDetails.length > 0
              ? res.skippedDetails
              : (res.skipped || []).map((label) => ({
                  filename: label,
                  reason: 'Unsupported or invalid file',
                }));

          if (res.addedCount > 0) {
            batchStatsRef.current.added += res.addedCount;
            batchStatsRef.current.converted += converted;
            batchStatsRef.current.trimmed += trimmed;
            batchStatsRef.current.skipped += skippedDetails.length;
            addedSinceRefresh += res.addedCount;

            const noteParts: string[] = [];
            if (isZip) {
              noteParts.push(`${res.addedCount} added`);
              if (converted > 0) noteParts.push(`${converted} from HEIC`);
              if (trimmed > 0) noteParts.push(`${trimmed} trimmed`);
              if (skippedDetails.length > 0) noteParts.push(`${skippedDetails.length} skipped`);
            } else if (converted > 0) {
              noteParts.push('Converted to JPEG');
            } else if (trimmed > 0) {
              noteParts.push('Trimmed to 30s');
            } else {
              noteParts.push('Added');
            }

            updateQueueItem(nextTask.id, {
              status: 'done',
              addedCount: res.addedCount,
              convertedCount: converted,
              trimmedCount: trimmed,
              note: noteParts.join(' · '),
              subSkipped: skippedDetails.length > 0 ? skippedDetails : undefined,
            });

            if (addedSinceRefresh >= 3) {
              addedSinceRefresh = 0;
              await onRefresh();
            }
          } else {
            const firstReason =
              skippedDetails[0]?.reason ||
              (isZip ? 'No supported media found in ZIP archive' : 'Unsupported or invalid file');
            batchStatsRef.current.skipped += Math.max(1, skippedDetails.length);

            updateQueueItem(nextTask.id, {
              status: 'skipped',
              reason: firstReason,
              subSkipped: isZip && skippedDetails.length > 0 ? skippedDetails : undefined,
            });
          }
        } catch (err) {
          const isAbort =
            cancelQueueRef.current ||
            (err instanceof DOMException && err.name === 'AbortError') ||
            (err instanceof Error && err.name === 'AbortError');
          if (isAbort) {
            updateQueueItem(nextTask.id, { status: 'skipped', reason: 'Cancelled' });
            break;
          }
          batchStatsRef.current.failed += 1;
          updateQueueItem(nextTask.id, {
            status: 'failed',
            reason: err instanceof Error ? err.message : 'Upload failed',
          });
        } finally {
          activeAbortRef.current = null;
        }
      }

      if (cancelQueueRef.current && pendingUploadsRef.current.length > 0) {
        const cancelledIds = new Set(pendingUploadsRef.current.map((t) => t.id));
        pendingUploadsRef.current = [];
        setUploadQueue((prev) =>
          prev.map((item) =>
            cancelledIds.has(item.id)
              ? { ...item, status: 'skipped', reason: 'Cancelled' }
              : item
          )
        );
      }

      if (addedSinceRefresh > 0) {
        await onRefresh();
      }

      const summary = batchStatsRef.current;
      const problemCount = summary.skipped + summary.failed;
      if (summary.added > 0) {
        const targetName = galleries.find((g) => g.id === summary.targetGalleryId)?.name;
        const where = targetName ? ` to "${targetName}"` : '';
        const notes: string[] = [];
        if (summary.converted > 0) {
          notes.push(`${summary.converted} converted from HEIC`);
        }
        if (summary.trimmed > 0) {
          notes.push(`${summary.trimmed} video${summary.trimmed === 1 ? '' : 's'} trimmed to 30s`);
        }
        if (problemCount > 0) {
          notes.push(`${problemCount} skipped`);
        }
        const extra = notes.length > 0 ? ` (${notes.join(', ')})` : '';
        onToast(`Added ${summary.added} item${summary.added === 1 ? '' : 's'}${where}${extra}.`);
      } else if (problemCount > 0) {
        onToast(
          `Skipped ${problemCount} file${problemCount === 1 ? '' : 's'} — see details below the upload bar.`,
          'error'
        );
      }
    } finally {
      isProcessingQueueRef.current = false;
      activeAbortRef.current = null;
      setUploading(false);
    }
  };

  const handleUploadFiles = (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const targetGalleries = uploadTargetGallery ? [uploadTargetGallery] : [];
    const startingFresh = !isProcessingQueueRef.current;
    if (startingFresh) {
      batchStatsRef.current = {
        added: 0,
        converted: 0,
        trimmed: 0,
        skipped: 0,
        failed: 0,
        targetGalleryId: uploadTargetGallery,
      };
    }

    const newQueueItems: UploadQueueItem[] = [];
    const newTasks: Array<{ id: string; file: File; galleryIds: string[] }> = [];
    let preSkippedCount = 0;

    for (const file of files) {
      const id = `uq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const preError = precheckUploadFile(file);
      if (preError) {
        preSkippedCount += 1;
        batchStatsRef.current.skipped += 1;
        newQueueItems.push({
          id,
          filename: file.name || 'Unnamed file',
          sizeBytes: file.size,
          status: 'skipped',
          reason: preError,
        });
      } else {
        newQueueItems.push({
          id,
          filename: file.name || 'Unnamed file',
          sizeBytes: file.size,
          status: 'queued',
        });
        newTasks.push({ id, file, galleryIds: targetGalleries });
      }
    }

    setUploadQueue((prev) => (startingFresh ? newQueueItems : [...prev, ...newQueueItems]));

    if (newTasks.length > 0) {
      pendingUploadsRef.current.push(...newTasks);
      void processUploadQueue();
    } else if (preSkippedCount > 0 && startingFresh) {
      onToast(
        `Skipped ${preSkippedCount} unsupported file${preSkippedCount === 1 ? '' : 's'} — see details below the upload bar.`,
        'error'
      );
    }
  };

  const handleCancelRemainingUploads = () => {
    cancelQueueRef.current = true;
    activeAbortRef.current?.abort();
  };

  const handleDismissUploadQueue = () => {
    if (isProcessingQueueRef.current) return;
    setUploadQueue([]);
  };

  const toggleSelectPhoto = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openPhotoEditor = (photo: PhotoItem, focusCrosshair = false) => {
    setEditingPhoto(photo);
    setEditTitle(photo.title);
    setEditGalleries(new Set(photo.galleryIds));
    setEditFocalPoint(photo.focalPoint ? { ...photo.focalPoint } : { x: 50, y: 50 });
    setFocusCanvasOnOpen(focusCrosshair);
  };

  const savePhotoEditor = async () => {
    if (!editingPhoto) return;
    try {
      await api.updatePhoto(editingPhoto.id, {
        title: editTitle.trim() || editingPhoto.title,
        galleryIds: Array.from(editGalleries),
        focalPoint: isCustomFocalPoint(editFocalPoint) ? editFocalPoint : null,
      });
      await onRefresh();
      setEditingPhoto(null);
      onToast(isVideoItem(editingPhoto) ? 'Video details updated.' : 'Photo details updated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update photo.', 'error');
    }
  };

  const handleBulkAssign = async () => {
    if (!assignGalleryId || selectedIds.size === 0) return;
    try {
      await api.bulkAssignPhotos(Array.from(selectedIds), assignGalleryId, 'add');
      await onRefresh();
      onToast(`Assigned ${selectedIds.size} photo${selectedIds.size === 1 ? '' : 's'}.`);
      setSelectedIds(new Set());
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Assignment failed.', 'error');
    }
  };

  const handleBulkRemoveFromActiveGallery = async () => {
    if (!activeFilterGalleryObj || selectedIds.size === 0) return;
    try {
      await api.bulkAssignPhotos(Array.from(selectedIds), activeFilterGalleryObj.id, 'remove');
      await onRefresh();
      onToast(
        `Removed ${selectedIds.size} photo${selectedIds.size === 1 ? '' : 's'} from "${activeFilterGalleryObj.name}".`
      );
      setSelectedIds(new Set());
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update gallery.', 'error');
    }
  };

  const executeDeletePhotos = async () => {
    if (!confirmDeletePhotos) return;
    try {
      if (confirmDeletePhotos.ids.length === 1) {
        await api.deletePhoto(confirmDeletePhotos.ids[0]);
      } else {
        await api.bulkDeletePhotos(confirmDeletePhotos.ids);
      }
      await onRefresh();
      setSelectedIds(new Set());
      if (editingPhoto && confirmDeletePhotos.ids.includes(editingPhoto.id)) {
        setEditingPhoto(null);
      }
      onToast(
        `Removed ${confirmDeletePhotos.ids.length} photo${confirmDeletePhotos.ids.length === 1 ? '' : 's'}.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setConfirmDeletePhotos(null);
    }
  };

  const handleRestoreSamples = async () => {
    try {
      const res = await api.resetSamples();
      await onRefresh();
      onToast(
        res.restored > 0
          ? `Restored ${res.restored} curated sample photo${res.restored === 1 ? '' : 's'}.`
          : 'All curated samples are already present.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not restore samples.', 'error');
    }
  };

  // Schedule handlers
  const addScheduleRule = () => {
    const fallbackGallery = galleries[0]?.id;
    if (!fallbackGallery) {
      onToast('Create a gallery first before adding a schedule.', 'error');
      return;
    }
    setDraftSchedules((prev) => [
      ...prev,
      {
        id: `sched-${Date.now()}`,
        galleryId: fallbackGallery,
        label: 'New Schedule Window',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        startTime: '08:00',
        endTime: '20:00',
        enabled: true,
      },
    ]);
  };

  const updateRule = (id: string, patch: Partial<ScheduleRule>) => {
    setDraftSchedules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const toggleDay = (id: string, day: number) => {
    setDraftSchedules((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const has = r.daysOfWeek.includes(day);
        const nextDays = has ? r.daysOfWeek.filter((d) => d !== day) : [...r.daysOfWeek, day];
        return { ...r, daysOfWeek: nextDays.length > 0 ? nextDays.sort() : [day] };
      })
    );
  };

  const saveSchedules = async () => {
    setSavingSchedules(true);
    try {
      await api.saveSchedules(draftSchedules);
      await onRefresh();
      onToast('Schedules saved and synced to displays.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save schedules.', 'error');
    } finally {
      setSavingSchedules(false);
    }
  };

  const aspectLabel = (ratio: number) => {
    const cls = classifyAspectRatio(ratio);
    if (cls === 'wide') return 'Wide';
    if (cls === 'landscape') return 'Landscape';
    if (cls === 'square') return 'Square';
    return 'Portrait';
  };

  const modes: Array<{ id: PlaybackMode; title: string; desc: string }> = [
    {
      id: 'shuffle_all',
      title: 'Shuffle All',
      desc: 'Cycle every photograph in your library.',
    },
    {
      id: 'gallery',
      title: 'Single Gallery',
      desc: 'Display one chosen collection continuously.',
    },
    {
      id: 'schedule',
      title: 'Time Schedule',
      desc: 'Switch collections automatically by hour and day.',
    },
  ];

  const uploadTargetName = galleries.find((g) => g.id === uploadTargetGallery)?.name;

  return (
    <div className="space-y-12">
      {/* 1. Playback Source */}
      <section className="space-y-4">
        <div>
          <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
            Playback Source
          </h2>
          <p className="text-sm text-[#a1a1aa] mt-0.5">
            Choose what connected screens display right now.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {modes.map((m) => {
            const active = settings.playbackMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => void onUpdateSettings({ playbackMode: m.id })}
                className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#e5a93b]/10 border-[#e5a93b]/70'
                    : 'bg-[#111113] border-[#222226] hover:border-[#34343a]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-sm font-medium ${active ? 'text-[#e5a93b]' : 'text-[#f4f4f5]'}`}>
                    {m.title}
                  </span>
                  {active && (
                    <span className="text-[11px] font-[var(--font-mono)] text-[#e5a93b]">Active</span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-[#a1a1aa] leading-relaxed">{m.desc}</p>
              </button>
            );
          })}
        </div>

        {settings.playbackMode === 'schedule' && (
          <div className="flex items-center gap-2 text-xs text-[#d4d4d8] pt-1">
            <CalendarClock className="w-4 h-4 text-[#e5a93b]" />
            {activeRule ? (
              <span>
                Currently scheduled:{' '}
                <strong className="font-medium text-[#f4f4f5]">
                  {galleries.find((g) => g.id === activeRule.galleryId)?.name || activeRule.label}
                </strong>{' '}
                ({activeRule.startTime}–{activeRule.endTime})
              </span>
            ) : (
              <span className="text-[#a1a1aa]">
                No schedule matches right now — falling back to shuffling all photographs.
              </span>
            )}
          </div>
        )}
      </section>

      {/* 2. Galleries Grid + Inline Creator */}
      <section className="space-y-5 pt-8 border-t border-[#222226]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
              Galleries
            </h2>
            <p className="text-sm text-[#a1a1aa] mt-0.5">
              Select a gallery to filter photographs and upload directly into it, or edit its details and cover.
            </p>
          </div>

          <form onSubmit={handleCreateGallery} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New gallery name"
              className="h-9 w-48 rounded-lg bg-[#141416] border border-[#262629] px-3 text-sm text-[#f4f4f5] placeholder:text-[#71717a] focus:outline-none focus:border-[#e5a93b]"
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="h-9 px-3.5 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[#f0bc5c] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create</span>
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {/* All Photos overview card */}
          <div
            onClick={() => selectGalleryFilter('all')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                selectGalleryFilter('all');
              }
            }}
            className={`rounded-xl overflow-hidden bg-[#111113] border transition-colors flex flex-col cursor-pointer ${
              filterGallery === 'all'
                ? 'border-[#e5a93b]/80'
                : 'border-[#222226] hover:border-[#34343a]'
            }`}
          >
            <div className="aspect-[16/9] bg-[#0a0a0c] overflow-hidden relative">
              {photos[0] ? (
                isVideoItem(photos[0]) && !photos[0].posterUrl ? (
                  <video
                    src={photos[0].url}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover"
                    style={{ objectPosition: focalPointToObjectPosition(photos[0].focalPoint) }}
                  />
                ) : (
                  <img
                    src={photos[0].posterUrl || photos[0].url}
                    alt="All Photographs"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    style={{ objectPosition: focalPointToObjectPosition(photos[0].focalPoint) }}
                  />
                )
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-xs text-[#71717a]">
                  <ImageIcon className="w-5 h-5 text-[#52525b]" />
                  <span>No media uploaded yet</span>
                </div>
              )}
            </div>

            <div className="p-4 flex flex-col flex-1 gap-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-[var(--font-serif)] text-xl text-[#f4f4f5] leading-tight truncate">
                    All Photographs
                  </h3>
                  <span className="font-[var(--font-mono)] text-[11px] text-[#8e8e96] tabular-nums shrink-0">
                    {photos.length} {photos.length === 1 ? 'photo' : 'photos'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#a1a1aa] line-clamp-2">
                  {filterGallery === 'all'
                    ? 'Showing entire library below.'
                    : 'View every photograph across all galleries.'}
                </p>
              </div>

              <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-[#222226]">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onUpdateSettings({ playbackMode: 'shuffle_all', activeGalleryId: null });
                  }}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    settings.playbackMode === 'shuffle_all'
                      ? 'text-[#e5a93b]'
                      : 'text-[#d4d4d8] hover:text-[#e5a93b]'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>
                    {settings.playbackMode === 'shuffle_all' ? 'Now Showing' : 'Shuffle on Displays'}
                  </span>
                </button>
                {filterGallery === 'all' && (
                  <span className="text-[11px] font-[var(--font-mono)] text-[#e5a93b]">Viewing</span>
                )}
              </div>
            </div>
          </div>

          {/* Individual Gallery Cards */}
          {galleries.map((g) => {
            const members = photos.filter((p) => p.galleryIds.includes(g.id));
            const cover =
              (g.coverPhotoId ? photos.find((p) => p.id === g.coverPhotoId) : undefined) || members[0];
            const isPlaying = settings.playbackMode === 'gallery' && settings.activeGalleryId === g.id;
            const isSelected = filterGallery === g.id;

            return (
              <div
                key={g.id}
                onClick={() => selectGalleryFilter(isSelected ? 'all' : g.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectGalleryFilter(isSelected ? 'all' : g.id);
                  }
                }}
                className={`rounded-xl overflow-hidden bg-[#111113] border transition-colors flex flex-col cursor-pointer ${
                  isSelected
                    ? 'border-[#e5a93b]/80'
                    : 'border-[#222226] hover:border-[#34343a]'
                }`}
              >
                <div className="aspect-[16/9] bg-[#0a0a0c] overflow-hidden relative">
                  {cover ? (
                    isVideoItem(cover) && !cover.posterUrl ? (
                      <video
                        src={cover.url}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover"
                        style={{ objectPosition: focalPointToObjectPosition(cover.focalPoint) }}
                      />
                    ) : (
                      <img
                        src={cover.posterUrl || cover.url}
                        alt={g.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        style={{ objectPosition: focalPointToObjectPosition(cover.focalPoint) }}
                      />
                    )
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-[#71717a]">
                      Empty collection
                    </div>
                  )}
                </div>

                <div className="p-4 flex flex-col flex-1 gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-[var(--font-serif)] text-xl text-[#f4f4f5] leading-tight truncate">
                        {g.name}
                      </h3>
                      <div className="flex items-center gap-1.5 font-[var(--font-mono)] text-[11px] tabular-nums shrink-0">
                        {isSelected && (
                          <>
                            <span className="text-[#e5a93b]">Viewing</span>
                            <span className="text-[#52525b]" aria-hidden="true">
                              ·
                            </span>
                          </>
                        )}
                        <span className="text-[#8e8e96]">
                          {members.length} {members.length === 1 ? 'photo' : 'photos'}
                        </span>
                      </div>
                    </div>
                    {g.description && (
                      <p className="mt-1 text-xs text-[#a1a1aa] line-clamp-2">{g.description}</p>
                    )}
                  </div>

                  <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-[#222226]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onUpdateSettings({
                          playbackMode: 'gallery',
                          activeGalleryId: g.id,
                        });
                      }}
                      className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        isPlaying ? 'text-[#e5a93b]' : 'text-[#d4d4d8] hover:text-[#e5a93b]'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{isPlaying ? 'Now Showing' : 'Show on Displays'}</span>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingGallery(g);
                        }}
                        aria-label={`Edit ${g.name}`}
                        className="h-7 px-2.5 rounded-md text-xs text-[#d4d4d8] hover:text-[#f4f4f5] hover:bg-white/8 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setGalleryToDelete(g);
                        }}
                        aria-label={`Delete ${g.name}`}
                        className="p-1.5 rounded-md text-[#71717a] hover:text-red-400 hover:bg-white/5 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Photographs & Context-Aware Uploader */}
      <section className="space-y-6 pt-8 border-t border-[#222226]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
              {activeFilterGalleryObj
                ? `Photographs in ${activeFilterGalleryObj.name}`
                : filterGallery === 'unassigned'
                  ? 'Unassigned Photographs'
                  : 'All Photographs'}
            </h2>
            <p className="text-sm text-[#a1a1aa] mt-0.5">
              Upload new photos, short videos, or ZIP archives, inspect EXIF details, or organize items across galleries.
            </p>
          </div>

          {activeFilterGalleryObj && (
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setEditingGallery(activeFilterGalleryObj)}
                className="text-[#e5a93b] hover:text-[#f0bc5c] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit gallery details</span>
              </button>
              <span className="text-[#3f3f46]" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={() => selectGalleryFilter('all')}
                className="text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
              >
                Show all photos
              </button>
            </div>
          )}
        </div>

        {/* Drop zone for individual photos or ZIP archives */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) {
              void handleUploadFiles(e.dataTransfer.files);
            }
          }}
          className={`rounded-xl border border-dashed transition-colors p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5 ${
            dragging
              ? 'border-[#e5a93b] bg-[#e5a93b]/8'
              : 'border-[#2f2f34] bg-[#111113] hover:border-[#44444a]'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#f4f4f5] font-medium text-base">
              <Upload className="w-4 h-4 text-[#e5a93b]" />
              <span>
                {uploadTargetName
                  ? `Upload photos, videos, or ZIP archives to ${uploadTargetName}`
                  : 'Upload photos, videos, or ZIP archives'}
              </span>
            </div>
            <p className="text-sm text-[#a1a1aa] max-w-xl leading-relaxed">
              Drop JPEG, PNG, HEIC/HEIF (auto-converted to JPEG), WebP, GIF, AVIF, MP4/MOV/WebM videos (trimmed to 30s), or ZIP archives. Unsupported files are skipped automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <select
              aria-label="Target gallery for uploads"
              value={uploadTargetGallery}
              onChange={(e) => setUploadTargetGallery(e.target.value)}
              className="h-10 rounded-lg bg-[#19191d] border border-[#2c2c31] px-3 text-sm text-[#e4e4e7] focus:outline-none focus:border-[#e5a93b]"
            >
              <option value="">No gallery (All only)</option>
              {galleries.map((g) => (
                <option key={g.id} value={g.id}>
                  Add to: {g.name}
                </option>
              ))}
            </select>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.heic,.heif,image/heic,image/heif,video/mp4,video/quicktime,video/webm,.mov,.m4v,.zip"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  handleUploadFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-10 px-4 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-sm font-medium inline-flex items-center gap-2 hover:bg-[#f0bc5c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {uploading ? (
                <FileArchive className="w-4 h-4 animate-pulse" />
              ) : (
                <ImagePlus className="w-4 h-4" />
              )}
              <span>{uploading ? 'Add More Files' : 'Select Files'}</span>
            </button>
          </div>
        </div>

        {/* Inline resilient upload queue & skipped/failed file report */}
        {uploadQueue.length > 0 && (
          <UploadQueuePanel
            items={uploadQueue}
            isActive={uploading}
            onCancelRemaining={handleCancelRemainingUploads}
            onDismiss={handleDismissUploadQueue}
          />
        )}

        {/* Filter & search bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#222226]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#71717a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search titles, cameras..."
                className="h-9 pl-9 pr-3 w-56 rounded-lg bg-[#141416] border border-[#262629] text-sm text-[#f4f4f5] placeholder:text-[#71717a] focus:outline-none focus:border-[#e5a93b]"
              />
            </div>

            <select
              aria-label="Filter by gallery"
              value={filterGallery}
              onChange={(e) => selectGalleryFilter(e.target.value)}
              className="h-9 rounded-lg bg-[#141416] border border-[#262629] px-3 text-sm text-[#e4e4e7] focus:outline-none focus:border-[#e5a93b]"
            >
              <option value="all">All galleries ({photos.length})</option>
              <option value="unassigned">Unassigned</option>
              {galleries.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by orientation"
              value={filterAspect}
              onChange={(e) => setFilterAspect(e.target.value)}
              className="h-9 rounded-lg bg-[#141416] border border-[#262629] px-3 text-sm text-[#e4e4e7] focus:outline-none focus:border-[#e5a93b]"
            >
              <option value="all">All ratios</option>
              <option value="wide">Wide (16:9+)</option>
              <option value="landscape">Landscape (3:2 / 4:3)</option>
              <option value="square">Square (1:1)</option>
              <option value="portrait">Portrait (3:4 / 9:16)</option>
            </select>
          </div>

          <div className="flex items-center gap-4 text-xs text-[#a1a1aa]">
            <span className="tabular-nums">
              Showing {filteredPhotos.length} of {photos.length}
            </span>
            <button
              type="button"
              onClick={handleRestoreSamples}
              className="inline-flex items-center gap-1.5 text-[#a1a1aa] hover:text-[#f4f4f5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Samples</span>
            </button>
          </div>
        </div>

        {/* Bulk selection bar */}
        {selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg bg-[#18181b] border border-[#2e2e33]">
            <div className="flex items-center gap-3 text-sm text-[#f4f4f5]">
              <span className="tabular-nums font-medium">{selectedIds.size} selected</span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-xs text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {activeFilterGalleryObj && (
                <button
                  type="button"
                  onClick={handleBulkRemoveFromActiveGallery}
                  className="h-8 px-3 rounded-md bg-[#26262a] hover:bg-[#323238] text-xs text-[#f4f4f5] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderMinus className="w-3.5 h-3.5" />
                  <span>Remove from Gallery</span>
                </button>
              )}

              <select
                aria-label="Gallery to assign"
                value={assignGalleryId}
                onChange={(e) => setAssignGalleryId(e.target.value)}
                className="h-8 rounded-md bg-[#111113] border border-[#2c2c31] px-2.5 text-xs text-[#e4e4e7]"
              >
                <option value="">Choose gallery...</option>
                {galleries.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!assignGalleryId}
                onClick={handleBulkAssign}
                className="h-8 px-3 rounded-md bg-[#26262a] hover:bg-[#323238] disabled:opacity-45 text-xs text-[#f4f4f5] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Assign</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfirmDeletePhotos({
                    ids: Array.from(selectedIds),
                    label: `${selectedIds.size} selected photo${selectedIds.size === 1 ? '' : 's'}`,
                  })
                }
                className="h-8 px-3 rounded-md bg-red-950/60 hover:bg-red-900/70 text-xs text-red-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        )}

        {/* Photo grid */}
        {filteredPhotos.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <p className="text-sm text-[#e4e4e7]">
              {activeFilterGalleryObj
                ? `No photographs in "${activeFilterGalleryObj.name}" yet.`
                : 'No photographs match the current filter.'}
            </p>
            <p className="text-xs text-[#71717a]">
              {activeFilterGalleryObj
                ? 'Drop images above to upload straight into this gallery, or click Edit on the gallery to add existing photos.'
                : 'Upload images above or clear your search criteria.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredPhotos.map((photo) => {
              const isSelected = selectedIds.has(photo.id);
              const galleryNames = photo.galleryIds
                .map((gid) => galleries.find((g) => g.id === gid)?.name)
                .filter(Boolean) as string[];

              return (
                <div
                  key={photo.id}
                  className={`group rounded-xl overflow-hidden bg-[#111113] border transition-colors ${
                    isSelected ? 'border-[#e5a93b]' : 'border-[#222226] hover:border-[#34343a]'
                  }`}
                >
                  <div className="relative aspect-[4/3] bg-[#09090b] overflow-hidden">
                    {isVideoItem(photo) && !photo.posterUrl ? (
                      <video
                        src={photo.url}
                        muted
                        playsInline
                        preload="metadata"
                        onClick={() => openPhotoEditor(photo)}
                        className="w-full h-full object-cover cursor-pointer transition-transform duration-500 group-hover:scale-[1.03]"
                        style={{ objectPosition: focalPointToObjectPosition(photo.focalPoint) }}
                      />
                    ) : (
                      <img
                        src={photo.posterUrl || photo.url}
                        alt={photo.title}
                        referrerPolicy="no-referrer"
                        onClick={() => openPhotoEditor(photo)}
                        className="w-full h-full object-cover cursor-pointer transition-transform duration-500 group-hover:scale-[1.03]"
                        style={{ objectPosition: focalPointToObjectPosition(photo.focalPoint) }}
                      />
                    )}
                    {isVideoItem(photo) && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-2.5 right-2.5 h-7 w-7 rounded-full bg-black/70 border border-white/20 text-[#f4f4f5] flex items-center justify-center"
                      >
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={isSelected ? `Deselect ${photo.title}` : `Select ${photo.title}`}
                      onClick={() => toggleSelectPhoto(photo.id)}
                      className={`absolute top-2.5 left-2.5 h-6 w-6 rounded-md border flex items-center justify-center transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#e5a93b] border-[#e5a93b] text-[#0b0b0c]'
                          : 'bg-black/55 border-white/25 text-transparent hover:border-white/60 group-hover:opacity-100'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    </button>
                    <button
                      type="button"
                      aria-label={
                        isCustomFocalPoint(photo.focalPoint)
                          ? `Adjust custom focus point for ${photo.title}`
                          : `Set focus point for ${photo.title}`
                      }
                      title={
                        isCustomFocalPoint(photo.focalPoint)
                          ? `Custom focus point (${Math.round(photo.focalPoint!.x)}%, ${Math.round(photo.focalPoint!.y)}%) — click to adjust`
                          : 'Set focus point'
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        openPhotoEditor(photo, true);
                      }}
                      className={`absolute top-2.5 right-2.5 h-6 w-6 rounded-md border flex items-center justify-center transition-all cursor-pointer ${
                        isCustomFocalPoint(photo.focalPoint)
                          ? 'bg-black/75 border-[#e5a93b]/85 text-[#e5a93b] opacity-100'
                          : 'bg-black/60 border-white/25 text-[#f4f4f5] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:border-[#e5a93b] hover:text-[#e5a93b]'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-3.5 space-y-1">
                    <button
                      type="button"
                      onClick={() => openPhotoEditor(photo)}
                      className="w-full text-left font-medium text-sm text-[#f4f4f5] truncate hover:text-[#e5a93b] transition-colors cursor-pointer"
                    >
                      {photo.title}
                    </button>
                    <div className="flex items-center gap-1.5 text-[12px] text-[#8e8e96] truncate">
                      {isVideoItem(photo) ? (
                        <>
                          <span className="text-[#d4d4d8]">Video</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-[var(--font-mono)] text-[11px] tabular-nums">
                            {photo.durationSec ? formatDuration(photo.durationSec) : '0:30'}
                          </span>
                        </>
                      ) : (
                        <span>{aspectLabel(photo.aspectRatio)}</span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-[var(--font-mono)] text-[11px] tabular-nums">
                        {photo.width}×{photo.height}
                      </span>
                      {photo.sizeBytes > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{formatBytes(photo.sizeBytes)}</span>
                        </>
                      )}
                    </div>
                    <div className="text-[12px] text-[#71717a] truncate">
                      {galleryNames.length > 0 ? galleryNames.join(' · ') : 'Unassigned'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Time-Based Schedule Rules */}
      <section className="space-y-5 pt-8 border-t border-[#222226]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
              Schedule Rules
            </h2>
            <p className="text-sm text-[#a1a1aa] mt-0.5">
              Supports overnight ranges (for example, 23:00 to 07:00). Enable Time Schedule playback above to activate.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={addScheduleRule}
              className="h-9 px-3.5 rounded-lg border border-[#2c2c31] bg-[#141416] text-sm text-[#e4e4e7] hover:bg-[#1e1e22] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Window</span>
            </button>
            <button
              type="button"
              disabled={savingSchedules}
              onClick={saveSchedules}
              className="h-9 px-4 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-sm font-medium hover:bg-[#f0bc5c] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {savingSchedules ? 'Saving...' : 'Save Schedule'}
            </button>
          </div>
        </div>

        <div className="divide-y divide-[#222226] border-t border-b border-[#222226]">
          {draftSchedules.length === 0 ? (
            <p className="py-8 text-sm text-[#71717a] text-center">
              No schedule rules yet. Add a window to automate gallery transitions throughout the day.
            </p>
          ) : (
            draftSchedules.map((rule) => (
              <div
                key={rule.id}
                className="py-5 flex flex-col lg:flex-row lg:items-center gap-4 justify-between"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => updateRule(rule.id, { enabled: e.target.checked })}
                    aria-label={`Enable ${rule.label}`}
                    className="h-4 w-4 accent-[#e5a93b] cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    value={rule.label}
                    onChange={(e) => updateRule(rule.id, { label: e.target.value })}
                    className="h-9 rounded-lg bg-[#141416] border border-[#262629] px-3 text-sm text-[#f4f4f5] w-full sm:w-48 focus:outline-none focus:border-[#e5a93b]"
                  />
                  <select
                    aria-label="Scheduled gallery"
                    value={rule.galleryId}
                    onChange={(e) => updateRule(rule.id, { galleryId: e.target.value })}
                    className="h-9 rounded-lg bg-[#141416] border border-[#262629] px-3 text-sm text-[#e4e4e7] focus:outline-none focus:border-[#e5a93b]"
                  >
                    {galleries.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5 font-[var(--font-mono)] text-xs text-[#d4d4d8]">
                    <input
                      type="time"
                      value={rule.startTime}
                      onChange={(e) => updateRule(rule.id, { startTime: e.target.value })}
                      className="h-9 rounded-lg bg-[#141416] border border-[#262629] px-2 text-xs text-[#f4f4f5] tabular-nums"
                    />
                    <span className="text-[#71717a]">–</span>
                    <input
                      type="time"
                      value={rule.endTime}
                      onChange={(e) => updateRule(rule.id, { endTime: e.target.value })}
                      className="h-9 rounded-lg bg-[#141416] border border-[#262629] px-2 text-xs text-[#f4f4f5] tabular-nums"
                    />
                  </div>

                  <div className="flex items-center gap-1">
                    {DAY_LABELS.map((label, dayIdx) => {
                      const on = rule.daysOfWeek.includes(dayIdx);
                      return (
                        <button
                          key={dayIdx}
                          type="button"
                          onClick={() => toggleDay(rule.id, dayIdx)}
                          className={`h-7 w-7 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            on
                              ? 'bg-[#e5a93b] text-[#0b0b0c]'
                              : 'bg-[#19191d] text-[#71717a] hover:text-[#d4d4d8]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setDraftSchedules((prev) => prev.filter((r) => r.id !== rule.id))}
                    aria-label={`Remove ${rule.label}`}
                    className="p-2 rounded-md text-[#71717a] hover:text-red-400 hover:bg-white/5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Edit Gallery Modal */}
      <EditGalleryModal
        gallery={editingGallery}
        photos={photos}
        onSave={handleSaveGalleryEdit}
        onClose={() => setEditingGallery(null)}
      />

      {/* Photo & Video Edit Modal with Interactive Focus Crosshair */}
      {editingPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditingPhoto(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] overflow-y-auto md:overflow-hidden rounded-xl bg-[#141416] border border-[#262629] grid grid-cols-1 md:grid-cols-12 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="md:col-span-7 flex flex-col">
              <FocalPointEditor
                photo={editingPhoto}
                focalPoint={editFocalPoint}
                onChange={setEditFocalPoint}
                autoFocusCanvas={focusCanvasOnOpen}
              />
            </div>

            <div className="md:col-span-5 p-6 flex flex-col gap-5 md:overflow-y-auto folio-scroll">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
                    {isVideoItem(editingPhoto) ? 'Edit Video' : 'Edit Photograph'}
                  </h3>
                  <p className="text-xs text-[#71717a] mt-0.5 truncate max-w-[240px]">
                    {editingPhoto.filename}
                    {isVideoItem(editingPhoto) && editingPhoto.durationSec
                      ? ` · ${formatDuration(editingPhoto.durationSec)}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingPhoto(null)}
                  className="p-1.5 rounded-lg text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-white/5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#a1a1aa]">Display Title</span>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full h-10 rounded-lg bg-[#0d0d0f] border border-[#2a2a2f] px-3 text-sm text-[#f4f4f5] focus:outline-none focus:border-[#e5a93b]"
                />
              </label>

              <div className="space-y-2">
                <span className="text-xs text-[#a1a1aa] block">Galleries</span>
                <div className="flex flex-wrap gap-2">
                  {galleries.length === 0 ? (
                    <span className="text-xs text-[#71717a]">No galleries created yet.</span>
                  ) : (
                    galleries.map((g) => {
                      const active = editGalleries.has(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() =>
                            setEditGalleries((prev) => {
                              const next = new Set(prev);
                              if (next.has(g.id)) next.delete(g.id);
                              else next.add(g.id);
                              return next;
                            })
                          }
                          className={`px-3 py-1.5 rounded-md text-xs border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#e5a93b]/15 border-[#e5a93b]/60 text-[#e5a93b]'
                              : 'bg-[#0d0d0f] border-[#262629] text-[#a1a1aa] hover:text-[#f4f4f5]'
                          }`}
                        >
                          {g.name}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {editingPhoto.exif && (
                <div className="pt-3 border-t border-[#222226] space-y-1.5">
                  <span className="text-xs text-[#a1a1aa] block">Metadata & EXIF</span>
                  <div className="grid grid-cols-2 gap-y-1.5 gap-x-3 text-xs font-[var(--font-mono)] text-[#d4d4d8] tabular-nums">
                    {editingPhoto.exif.camera && (
                      <div className="col-span-2 text-[#e4e4e7] font-[var(--font-sans)]">
                        {editingPhoto.exif.camera}
                        {editingPhoto.exif.lens ? ` · ${editingPhoto.exif.lens}` : ''}
                      </div>
                    )}
                    {editingPhoto.exif.focalLength && <span>{editingPhoto.exif.focalLength}</span>}
                    {editingPhoto.exif.aperture && <span>{editingPhoto.exif.aperture}</span>}
                    {editingPhoto.exif.shutterSpeed && <span>{editingPhoto.exif.shutterSpeed}</span>}
                    {editingPhoto.exif.iso && <span>ISO {editingPhoto.exif.iso}</span>}
                    {editingPhoto.exif.dateTaken && (
                      <span className="col-span-2 text-[#8e8e96]">{editingPhoto.exif.dateTaken}</span>
                    )}
                  </div>
                </div>
              )}

              <div className="mt-auto pt-4 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDeletePhotos({
                      ids: [editingPhoto.id],
                      label: `"${editingPhoto.title}"`,
                    })
                  }
                  className="text-xs text-red-400 hover:text-red-300 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPhoto(null)}
                    className="px-3.5 py-2 rounded-lg text-xs text-[#a1a1aa] hover:bg-white/5 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={savePhotoEditor}
                    className="px-4 py-2 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium hover:bg-[#f0bc5c] cursor-pointer"
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Gallery Confirmation */}
      <ConfirmModal
        open={Boolean(galleryToDelete)}
        title="Delete gallery?"
        description={`Removing "${galleryToDelete?.name || ''}" deletes the collection and its schedules, while keeping all uploaded photographs in your library.`}
        confirmLabel="Delete Gallery"
        destructive
        onConfirm={handleDeleteGallery}
        onCancel={() => setGalleryToDelete(null)}
      />

      {/* Delete Photographs Confirmation */}
      <ConfirmModal
        open={Boolean(confirmDeletePhotos)}
        title="Remove photographs?"
        description={`This will permanently remove ${confirmDeletePhotos?.label || 'the selected photos'} from your gallery library and server storage.`}
        confirmLabel="Delete"
        destructive
        onConfirm={executeDeletePhotos}
        onCancel={() => setConfirmDeletePhotos(null)}
      />
    </div>
  );
};
