import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  FileArchive,
  FolderPlus,
  ImagePlus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { classifyAspectRatio, formatBytes } from '../../shared/types';
import type { Gallery, PhotoItem } from '../../shared/types';
import { ConfirmModal } from '../ConfirmModal';

interface LibraryTabProps {
  photos: PhotoItem[];
  galleries: Gallery[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'neutral' | 'error') => void;
}

export const LibraryTab: React.FC<LibraryTabProps> = ({
  photos,
  galleries,
  onRefresh,
  onToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadTargetGallery, setUploadTargetGallery] = useState<string>('');
  const [search, setSearch] = useState('');
  const [filterGallery, setFilterGallery] = useState<string>('all');
  const [filterAspect, setFilterAspect] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [editingPhoto, setEditingPhoto] = useState<PhotoItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editGalleries, setEditGalleries] = useState<Set<string>>(() => new Set());
  const [confirmDelete, setConfirmDelete] = useState<{ ids: string[]; label: string } | null>(null);
  const [assignGalleryId, setAssignGalleryId] = useState<string>('');

  const filteredPhotos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return photos.filter((p) => {
      if (filterGallery === 'unassigned' && p.galleryIds.length > 0) return false;
      if (filterGallery !== 'all' && filterGallery !== 'unassigned' && !p.galleryIds.includes(filterGallery)) {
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

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploading(true);
    try {
      const targetGalleries = uploadTargetGallery ? [uploadTargetGallery] : [];
      const res = await api.uploadFiles(files, targetGalleries, 'upload');
      await onRefresh();
      if (res.addedCount > 0) {
        const extra = res.skipped.length > 0 ? ` (${res.skipped.length} skipped)` : '';
        onToast(`Added ${res.addedCount} photo${res.addedCount === 1 ? '' : 's'}${extra}.`);
      } else {
        onToast(
          res.skipped.length > 0
            ? `No valid images added. Skipped: ${res.skipped.slice(0, 2).join(', ')}`
            : 'No supported image files found.',
          'error'
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openEditor = (photo: PhotoItem) => {
    setEditingPhoto(photo);
    setEditTitle(photo.title);
    setEditGalleries(new Set(photo.galleryIds));
  };

  const saveEditor = async () => {
    if (!editingPhoto) return;
    try {
      await api.updatePhoto(editingPhoto.id, {
        title: editTitle.trim() || editingPhoto.title,
        galleryIds: Array.from(editGalleries),
      });
      await onRefresh();
      setEditingPhoto(null);
      onToast('Photo details updated.');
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

  const executeDelete = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.ids.length === 1) {
        await api.deletePhoto(confirmDelete.ids[0]);
      } else {
        await api.bulkDeletePhotos(confirmDelete.ids);
      }
      await onRefresh();
      setSelectedIds(new Set());
      if (editingPhoto && confirmDelete.ids.includes(editingPhoto.id)) {
        setEditingPhoto(null);
      }
      onToast(`Removed ${confirmDelete.ids.length} photo${confirmDelete.ids.length === 1 ? '' : 's'}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setConfirmDelete(null);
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

  const aspectLabel = (ratio: number) => {
    const cls = classifyAspectRatio(ratio);
    if (cls === 'wide') return 'Wide';
    if (cls === 'landscape') return 'Landscape';
    if (cls === 'square') return 'Square';
    return 'Portrait';
  };

  return (
    <div className="space-y-8">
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
        className={`rounded-xl border border-dashed transition-colors p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5 ${
          dragging
            ? 'border-[#e5a93b] bg-[#e5a93b]/8'
            : 'border-[#2f2f34] bg-[#111113] hover:border-[#44444a]'
        }`}
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[#f4f4f5] font-medium text-base">
            <Upload className="w-4 h-4 text-[#e5a93b]" />
            <span>Upload photos or ZIP archives</span>
          </div>
          <p className="text-sm text-[#a1a1aa] max-w-xl leading-relaxed">
            Drop individual images (JPEG, PNG, WebP, GIF, AVIF) or bulk ZIP folders. Dimensions and EXIF metadata are extracted automatically for aspect-matched layouts.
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
            accept="image/*,.zip"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleUploadFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />

          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="h-10 px-4 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-sm font-medium inline-flex items-center gap-2 hover:bg-[#f0bc5c] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {uploading ? <FileArchive className="w-4 h-4 animate-pulse" /> : <ImagePlus className="w-4 h-4" />}
            <span>{uploading ? 'Processing...' : 'Select Files'}</span>
          </button>
        </div>
      </div>

      {/* Filter & search bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#222226]">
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
            onChange={(e) => setFilterGallery(e.target.value)}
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
              onClick={() => setSelectedIds(new Set())}
              className="text-xs text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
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
              disabled={!assignGalleryId}
              onClick={handleBulkAssign}
              className="h-8 px-3 rounded-md bg-[#26262a] hover:bg-[#323238] disabled:opacity-45 text-xs text-[#f4f4f5] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Assign</span>
            </button>
            <button
              onClick={() =>
                setConfirmDelete({
                  ids: Array.from(selectedIds),
                  label: `${selectedIds.size} selected photo${selectedIds.size === 1 ? '' : 's'}`,
                })
              }
              className="h-8 px-3 rounded-md bg-red-950/60 hover:bg-red-900/70 text-xs text-red-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* Photo grid */}
      {filteredPhotos.length === 0 ? (
        <div className="py-20 text-center space-y-2">
          <p className="text-sm text-[#e4e4e7]">No photographs match the current filter.</p>
          <p className="text-xs text-[#71717a]">Upload images above or clear your search criteria.</p>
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
                  <img
                    src={photo.url}
                    alt={photo.title}
                    referrerPolicy="no-referrer"
                    onClick={() => openEditor(photo)}
                    className="w-full h-full object-cover cursor-pointer transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <button
                    type="button"
                    aria-label={isSelected ? `Deselect ${photo.title}` : `Select ${photo.title}`}
                    onClick={() => toggleSelect(photo.id)}
                    className={`absolute top-2.5 left-2.5 h-6 w-6 rounded-md border flex items-center justify-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#e5a93b] border-[#e5a93b] text-[#0b0b0c]'
                        : 'bg-black/55 border-white/25 text-transparent hover:border-white/60 group-hover:opacity-100'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  </button>
                </div>

                <div className="p-3.5 space-y-1">
                  <button
                    onClick={() => openEditor(photo)}
                    className="w-full text-left font-medium text-sm text-[#f4f4f5] truncate hover:text-[#e5a93b] transition-colors cursor-pointer"
                  >
                    {photo.title}
                  </button>
                  <div className="flex items-center gap-1.5 text-[12px] text-[#8e8e96] truncate">
                    <span>{aspectLabel(photo.aspectRatio)}</span>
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

      {/* Photo edit modal */}
      {editingPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditingPhoto(null)}
        >
          <div
            className="w-full max-w-3xl rounded-xl bg-[#141416] border border-[#262629] overflow-hidden grid grid-cols-1 md:grid-cols-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#08080a] flex items-center justify-center min-h-[240px]">
              <img
                src={editingPhoto.url}
                alt={editingPhoto.title}
                referrerPolicy="no-referrer"
                className="w-full h-full max-h-[460px] object-contain"
              />
            </div>

            <div className="p-6 flex flex-col gap-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
                    Edit Photograph
                  </h3>
                  <p className="text-xs text-[#71717a] mt-0.5 truncate max-w-[240px]">
                    {editingPhoto.filename}
                  </p>
                </div>
                <button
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
                    setConfirmDelete({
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
                    onClick={saveEditor}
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

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Remove photographs?"
        description={`This will permanently remove ${confirmDelete?.label || 'the selected photos'} from your gallery library and server storage.`}
        confirmLabel="Delete"
        destructive
        onConfirm={executeDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
};
