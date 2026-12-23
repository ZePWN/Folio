import React, { useEffect, useState } from 'react';
import { CalendarClock, Play, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { resolveActiveScheduleRule } from '../../shared/types';
import type { DisplaySettings, Gallery, PhotoItem, PlaybackMode, ScheduleRule } from '../../shared/types';
import { ConfirmModal } from '../ConfirmModal';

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
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [draftSchedules, setDraftSchedules] = useState<ScheduleRule[]>(schedules);
  const [savingSchedules, setSavingSchedules] = useState(false);
  const [galleryToDelete, setGalleryToDelete] = useState<Gallery | null>(null);

  useEffect(() => {
    setDraftSchedules(schedules);
  }, [schedules]);

  const activeRule = resolveActiveScheduleRule(schedules, new Date());

  const handleCreateGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      await api.createGallery(newName.trim(), newDesc.trim());
      setNewName('');
      setNewDesc('');
      await onRefresh();
      onToast('Gallery created.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create gallery.', 'error');
    }
  };

  const handleDeleteGallery = async () => {
    if (!galleryToDelete) return;
    try {
      await api.deleteGallery(galleryToDelete.id);
      await onRefresh();
      onToast(`Deleted "${galleryToDelete.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setGalleryToDelete(null);
    }
  };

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

  return (
    <div className="space-y-12">
      {/* Playback Mode */}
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
                  {active && <span className="text-[11px] font-[var(--font-mono)] text-[#e5a93b]">Active</span>}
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

      {/* Galleries List + Creator */}
      <section className="space-y-5 pt-8 border-t border-[#222226]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
              Galleries
            </h2>
            <p className="text-sm text-[#a1a1aa] mt-0.5">
              Organize photographs into curated moods or time-of-day sets.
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
          {galleries.map((g) => {
            const members = photos.filter((p) => p.galleryIds.includes(g.id));
            const cover = members[0] || photos.find((p) => p.id === g.coverPhotoId);
            const isPlaying = settings.playbackMode === 'gallery' && settings.activeGalleryId === g.id;

            return (
              <div
                key={g.id}
                className="rounded-xl overflow-hidden bg-[#111113] border border-[#222226] flex flex-col"
              >
                <div className="aspect-[16/9] bg-[#0a0a0c] overflow-hidden relative">
                  {cover ? (
                    <img
                      src={cover.url}
                      alt={g.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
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
                      <span className="font-[var(--font-mono)] text-[11px] text-[#8e8e96] tabular-nums shrink-0">
                        {members.length} photos
                      </span>
                    </div>
                    {g.description && (
                      <p className="mt-1 text-xs text-[#a1a1aa] line-clamp-2">{g.description}</p>
                    )}
                  </div>

                  <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-[#222226]">
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateSettings({
                          playbackMode: 'gallery',
                          activeGalleryId: g.id,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                        isPlaying ? 'text-[#e5a93b]' : 'text-[#d4d4d8] hover:text-[#e5a93b]'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{isPlaying ? 'Now Showing' : 'Show on Displays'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setGalleryToDelete(g)}
                      aria-label={`Delete ${g.name}`}
                      className="p-1.5 rounded-md text-[#71717a] hover:text-red-400 hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Time-Based Schedule Rules */}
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

      <ConfirmModal
        open={Boolean(galleryToDelete)}
        title="Delete gallery?"
        description={`Removing "${galleryToDelete?.name || ''}" deletes the collection and its schedules, while keeping all uploaded photographs in your library.`}
        confirmLabel="Delete Gallery"
        destructive
        onConfirm={handleDeleteGallery}
        onCancel={() => setGalleryToDelete(null)}
      />
    </div>
  );
};
