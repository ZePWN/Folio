import React, { useEffect, useMemo, useState } from 'react';
import { Check, ImageIcon, Play, Search, Star, X } from 'lucide-react';
import { focalPointToObjectPosition, isVideoItem } from '../../shared/types';
import type { Gallery, PhotoItem } from '../../shared/types';

interface EditGalleryModalProps {
  gallery: Gallery | null;
  photos: PhotoItem[];
  onSave: (
    galleryId: string,
    patch: { name: string; description: string; coverPhotoId: string | null; photoIds: string[] }
  ) => Promise<void>;
  onClose: () => void;
}

export const EditGalleryModal: React.FC<EditGalleryModalProps> = ({
  gallery,
  photos,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [coverPhotoId, setCoverPhotoId] = useState<string | null>(null);
  const [memberIds, setMemberIds] = useState<Set<string>>(() => new Set());
  const [photoFilter, setPhotoFilter] = useState<'all' | 'in_gallery'>('all');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!gallery) return;
    setName(gallery.name);
    setDescription(gallery.description || '');
    setCoverPhotoId(gallery.coverPhotoId ?? null);
    setMemberIds(new Set(photos.filter((p) => p.galleryIds.includes(gallery.id)).map((p) => p.id)));
    setPhotoFilter('all');
    setSearch('');
  }, [gallery, photos]);

  // Capture Escape so closing the modal does not dismiss the whole management console
  useEffect(() => {
    if (!gallery) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [gallery, onClose]);

  const filteredPhotos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return photos.filter((p) => {
      if (photoFilter === 'in_gallery' && !memberIds.has(p.id)) return false;
      if (q) {
        const hay = `${p.title} ${p.filename} ${p.exif?.camera || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [photos, photoFilter, memberIds, search]);

  const previewCover = useMemo(() => {
    if (coverPhotoId) {
      const explicit = photos.find((p) => p.id === coverPhotoId);
      if (explicit) return explicit;
    }
    return photos.find((p) => memberIds.has(p.id)) || null;
  }, [coverPhotoId, photos, memberIds]);

  if (!gallery) return null;

  const toggleMember = (photoId: string) => {
    setMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) {
        next.delete(photoId);
        if (coverPhotoId === photoId) {
          setCoverPhotoId(null);
        }
      } else {
        next.add(photoId);
      }
      return next;
    });
  };

  const handleSetCover = (photoId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCoverPhotoId((prev) => (prev === photoId ? null : photoId));
    setMemberIds((prev) => {
      if (prev.has(photoId)) return prev;
      const next = new Set(prev);
      next.add(photoId);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      await onSave(gallery.id, {
        name: trimmed,
        description: description.trim(),
        coverPhotoId,
        photoIds: Array.from(memberIds),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] rounded-xl bg-[#141416] border border-[#262629] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#222226] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h3 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5] truncate">
              Edit Gallery
            </h3>
            <p className="text-xs text-[#8e8e96] mt-0.5 tabular-nums">
              {memberIds.size} {memberIds.size === 1 ? 'photo' : 'photos'} included
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close gallery editor"
            className="p-2 rounded-lg text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-white/5 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left column: Details & Cover */}
          <div className="lg:col-span-5 p-6 space-y-5 border-b lg:border-b-0 lg:border-r border-[#222226] lg:overflow-y-auto folio-scroll">
            <label className="space-y-1.5 block">
              <span className="text-xs text-[#a1a1aa]">Gallery Name</span>
              <input
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Collection name"
                className="w-full h-10 rounded-lg bg-[#0d0d0f] border border-[#2a2a2f] px-3 text-sm text-[#f4f4f5] placeholder:text-[#71717a] focus:outline-none focus:border-[#e5a93b]"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs text-[#a1a1aa]">Description</span>
              <textarea
                rows={3}
                maxLength={240}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional note or mood for this collection..."
                className="w-full rounded-lg bg-[#0d0d0f] border border-[#2a2a2f] p-3 text-sm text-[#f4f4f5] placeholder:text-[#71717a] focus:outline-none focus:border-[#e5a93b] resize-none leading-relaxed"
              />
            </label>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#a1a1aa]">Cover Photo</span>
                {coverPhotoId ? (
                  <button
                    type="button"
                    onClick={() => setCoverPhotoId(null)}
                    className="text-xs text-[#e5a93b] hover:text-[#f0bc5c] transition-colors cursor-pointer"
                  >
                    Use first photo automatically
                  </button>
                ) : (
                  <span className="text-xs text-[#71717a]">Automatic</span>
                )}
              </div>

              <div className="aspect-[16/9] rounded-lg overflow-hidden bg-[#0a0a0c] border border-[#222226] relative">
                {previewCover ? (
                  <>
                    {isVideoItem(previewCover) && !previewCover.posterUrl ? (
                      <video
                        src={previewCover.url}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover"
                        style={{ objectPosition: focalPointToObjectPosition(previewCover.focalPoint) }}
                      />
                    ) : (
                      <img
                        src={previewCover.posterUrl || previewCover.url}
                        alt={previewCover.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        style={{ objectPosition: focalPointToObjectPosition(previewCover.focalPoint) }}
                      />
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-3 py-2">
                      <p className="text-xs text-[#f4f4f5] truncate">{previewCover.title}</p>
                    </div>
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-xs text-[#71717a]">
                    <ImageIcon className="w-5 h-5 text-[#52525b]" />
                    <span>Select photos on the right</span>
                  </div>
                )}
              </div>
              <p className="text-xs text-[#71717a] leading-relaxed">
                Click the star icon on any photograph to choose a custom cover.
              </p>
            </div>
          </div>

          {/* Right column: Photo membership picker */}
          <div className="lg:col-span-7 p-6 flex flex-col min-h-[340px] lg:min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 shrink-0">
              <div className="inline-flex rounded-lg bg-[#0d0d0f] border border-[#262629] p-0.5">
                <button
                  type="button"
                  onClick={() => setPhotoFilter('all')}
                  className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    photoFilter === 'all'
                      ? 'bg-[#e5a93b] text-[#0b0b0c] font-medium'
                      : 'text-[#a1a1aa] hover:text-[#f4f4f5]'
                  }`}
                >
                  All Photos ({photos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoFilter('in_gallery')}
                  className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    photoFilter === 'in_gallery'
                      ? 'bg-[#e5a93b] text-[#0b0b0c] font-medium'
                      : 'text-[#a1a1aa] hover:text-[#f4f4f5]'
                  }`}
                >
                  In Gallery ({memberIds.size})
                </button>
              </div>

              <div className="relative flex-1 min-w-[160px] max-w-[240px]">
                <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter photos..."
                  className="h-8 w-full pl-8 pr-3 rounded-lg bg-[#0d0d0f] border border-[#262629] text-xs text-[#f4f4f5] placeholder:text-[#71717a] focus:outline-none focus:border-[#e5a93b]"
                />
              </div>
            </div>

            {filteredPhotos.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
                <p className="text-sm text-[#d4d4d8]">No photographs match this filter.</p>
                <p className="text-xs text-[#71717a] mt-1">
                  {photoFilter === 'in_gallery'
                    ? 'Switch to All Photos to add images to this gallery.'
                    : 'Try clearing your search term.'}
                </p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto folio-scroll pr-1 grid grid-cols-2 sm:grid-cols-3 gap-3 content-start">
                {filteredPhotos.map((photo) => {
                  const included = memberIds.has(photo.id);
                  const isCover = coverPhotoId === photo.id;

                  return (
                    <div
                      key={photo.id}
                      onClick={() => toggleMember(photo.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleMember(photo.id);
                        }
                      }}
                      className={`group relative rounded-lg overflow-hidden border transition-colors cursor-pointer text-left ${
                        included
                          ? 'border-[#e5a93b] bg-[#1a1814]'
                          : 'border-[#222226] bg-[#0e0e10] hover:border-[#3c3c44]'
                      }`}
                    >
                      <div className="relative aspect-[4/3] bg-[#08080a] overflow-hidden">
                        {isVideoItem(photo) && !photo.posterUrl ? (
                          <video
                            src={photo.url}
                            muted
                            playsInline
                            preload="metadata"
                            className={`w-full h-full object-cover transition-opacity duration-200 ${
                              included ? 'opacity-100' : 'opacity-65 group-hover:opacity-90'
                            }`}
                            style={{ objectPosition: focalPointToObjectPosition(photo.focalPoint) }}
                          />
                        ) : (
                          <img
                            src={photo.posterUrl || photo.url}
                            alt={photo.title}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-cover transition-opacity duration-200 ${
                              included ? 'opacity-100' : 'opacity-65 group-hover:opacity-90'
                            }`}
                            style={{ objectPosition: focalPointToObjectPosition(photo.focalPoint) }}
                          />
                        )}
                        {isVideoItem(photo) && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute bottom-2 right-2 h-6 w-6 rounded-full bg-black/70 border border-white/20 text-[#f4f4f5] flex items-center justify-center"
                          >
                            <Play className="w-3 h-3 fill-current ml-0.5" />
                          </span>
                        )}

                        {/* Membership indicator */}
                        <span
                          className={`absolute top-2 left-2 h-5 w-5 rounded flex items-center justify-center border transition-colors ${
                            included
                              ? 'bg-[#e5a93b] border-[#e5a93b] text-[#0b0b0c]'
                              : 'bg-black/60 border-white/30 text-transparent'
                          }`}
                        >
                          <Check className="w-3 h-3 stroke-[2.5]" />
                        </span>

                        {/* Set Cover button */}
                        <button
                          type="button"
                          onClick={(e) => handleSetCover(photo.id, e)}
                          title={isCover ? 'Remove custom cover' : 'Set as gallery cover'}
                          aria-label={isCover ? `Unset ${photo.title} as cover` : `Set ${photo.title} as cover`}
                          className={`absolute top-2 right-2 h-6 w-6 rounded flex items-center justify-center transition-all cursor-pointer ${
                            isCover
                              ? 'bg-[#e5a93b] text-[#0b0b0c]'
                              : 'bg-black/60 text-white/60 hover:text-[#e5a93b] hover:bg-black/80 opacity-0 group-hover:opacity-100 focus:opacity-100'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${isCover ? 'fill-current' : ''}`} />
                        </button>
                      </div>

                      <div className="px-2.5 py-2">
                        <p className="text-xs text-[#f4f4f5] truncate">{photo.title}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#222226] flex items-center justify-between gap-3 shrink-0 bg-[#111113]">
          <span className="text-xs text-[#71717a]">
            Click photos to add or remove from this gallery.
          </span>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg text-xs text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="h-9 px-4 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium hover:bg-[#f0bc5c] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
