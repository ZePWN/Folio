import React from 'react';
import {
  Monitor,
  Pause,
  Play,
  RefreshCw,
  Shuffle,
  SkipForward,
} from 'lucide-react';
import type {
  AspectRatioMode,
  DisplaySettings,
  RemoteCommandType,
  TransitionMode,
  TransitionStyle,
  VideoPlaybackMode,
} from '../../shared/types';

interface DisplayTabProps {
  settings: DisplaySettings;
  connectedDisplays: number;
  onUpdateSettings: (patch: Partial<DisplaySettings>) => Promise<void>;
  onSendCommand: (command: RemoteCommandType) => Promise<void>;
}

function SliderRow({
  label,
  value,
  unit,
  min,
  max,
  step = 1,
  onChange,
  description,
}: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step?: number;
  onChange: (val: number) => void;
  description?: string;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <span className="text-sm text-[#f4f4f5]">{label}</span>
          {description && <p className="text-xs text-[#71717a] mt-0.5">{description}</p>}
        </div>
        <span className="font-[var(--font-mono)] text-xs text-[#d4d4d8] tabular-nums shrink-0">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="folio-slider w-full"
      />
    </div>
  );
}

export const DisplayTab: React.FC<DisplayTabProps> = ({
  settings,
  connectedDisplays,
  onUpdateSettings,
  onSendCommand,
}) => {
  const transitionModes: Array<{ id: TransitionMode; label: string; desc: string }> = [
    { id: 'single', label: 'Single Panel', desc: 'Swap one photo in place while others rest.' },
    { id: 'spread', label: 'Full Spread', desc: 'Rotate entire magazine layout together.' },
    { id: 'mixed', label: 'Balanced Mix', desc: 'Blend calm panel swaps with new spreads.' },
  ];

  const transitionStyles: Array<{ id: TransitionStyle; label: string }> = [
    { id: 'slide_fade', label: 'Slide & Fade' },
    { id: 'crossfade', label: 'Pure Crossfade' },
    { id: 'drift', label: 'Soft Drift' },
  ];

  const aspectModes: Array<{ id: AspectRatioMode; label: string; desc: string }> = [
    {
      id: 'relaxed',
      label: 'Relaxed',
      desc: 'Gentle orientation nudge with maximum shuffle variety.',
    },
    {
      id: 'balanced',
      label: 'Balanced',
      desc: 'Square frames accept any photo; avoids harsh cross-orientation crops.',
    },
    {
      id: 'strict',
      label: 'Strict',
      desc: 'Tight crop limits on portrait and landscape frames.',
    },
  ];

  const videoPlaybackModes: Array<{ id: VideoPlaybackMode; label: string; desc: string }> = [
    {
      id: 'loop_until_swap',
      label: 'Loop Until Swap',
      desc: 'Loop shorter clips smoothly until the normal panel interval swaps them (up to 30s).',
    },
    {
      id: 'play_once_and_swap',
      label: 'Play Once & Swap',
      desc: 'Play each clip through once (up to 30s), then swap automatically when it ends.',
    },
  ];

  return (
    <div className="space-y-12">
      {/* Live Remote Control */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
              Remote Display Control
            </h2>
            <p className="text-sm text-[#a1a1aa] mt-0.5">
              Changes apply live across every connected browser or wall display.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-xs text-[#a1a1aa] font-[var(--font-mono)] tabular-nums">
            <Monitor className="w-3.5 h-3.5 text-[#e5a93b]" />
            <span>
              {connectedDisplays} {connectedDisplays === 1 ? 'display' : 'displays'} connected
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void onSendCommand(settings.paused ? 'resume' : 'pause')}
            className="h-10 px-4 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-sm font-medium inline-flex items-center gap-2 hover:bg-[#f0bc5c] cursor-pointer whitespace-nowrap shrink-0"
          >
            {settings.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            <span>{settings.paused ? 'Resume All' : 'Pause All'}</span>
          </button>

          <button
            type="button"
            onClick={() => void onSendCommand('swap_panel')}
            className="h-10 px-4 rounded-lg bg-[#161619] border border-[#2a2a2f] text-sm text-[#f4f4f5] inline-flex items-center gap-2 hover:bg-[#1f1f24] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Shuffle className="w-4 h-4" />
            <span>Swap One Panel</span>
          </button>

          <button
            type="button"
            onClick={() => void onSendCommand('next_spread')}
            className="h-10 px-4 rounded-lg bg-[#161619] border border-[#2a2a2f] text-sm text-[#f4f4f5] inline-flex items-center gap-2 hover:bg-[#1f1f24] cursor-pointer whitespace-nowrap shrink-0"
          >
            <SkipForward className="w-4 h-4" />
            <span>Next Magazine Spread</span>
          </button>

          <button
            type="button"
            onClick={() => void onSendCommand('reload')}
            className="h-10 px-4 rounded-lg bg-[#161619] border border-[#2a2a2f] text-sm text-[#a1a1aa] hover:text-[#f4f4f5] inline-flex items-center gap-2 hover:bg-[#1f1f24] cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Reload Screens</span>
          </button>
        </div>
      </section>

      {/* Motion & Transitions */}
      <section className="space-y-6 pt-8 border-t border-[#222226]">
        <div>
          <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
            Motion & Transitions
          </h2>
          <p className="text-sm text-[#a1a1aa] mt-0.5">
            Tune how panels glide, crossfade, and rotate across the black backdrop.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {transitionModes.map((m) => {
            const active = settings.transitionMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => void onUpdateSettings({ transitionMode: m.id })}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#e5a93b]/10 border-[#e5a93b]/70'
                    : 'bg-[#111113] border-[#222226] hover:border-[#34343a]'
                }`}
              >
                <span className={`text-sm font-medium ${active ? 'text-[#e5a93b]' : 'text-[#f4f4f5]'}`}>
                  {m.label}
                </span>
                <p className="mt-1 text-xs text-[#a1a1aa]">{m.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {transitionStyles.map((s) => {
            const active = settings.transitionStyle === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => void onUpdateSettings({ transitionStyle: s.id })}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#f4f4f5] text-[#0b0b0c] border-[#f4f4f5]'
                    : 'bg-[#141416] text-[#d4d4d8] border-[#262629] hover:border-[#3d3d44]'
                }`}
              >
                {s.label}
              </button>
            );
          })}

          <label className="ml-auto inline-flex items-center gap-2.5 text-sm text-[#e4e4e7] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.kenBurns}
              onChange={(e) => void onUpdateSettings({ kenBurns: e.target.checked })}
              className="h-4 w-4 accent-[#e5a93b]"
            />
            <span>Ken Burns motion (one frame at a time)</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 pt-2">
          <SliderRow
            label="Panel Swap Interval"
            value={settings.panelIntervalSec}
            unit="s"
            min={3}
            max={60}
            onChange={(val) => void onUpdateSettings({ panelIntervalSec: val })}
          />
          <SliderRow
            label="Spread Rotation Interval"
            value={settings.spreadIntervalSec}
            unit="s"
            min={10}
            max={180}
            step={2}
            onChange={(val) => void onUpdateSettings({ spreadIntervalSec: val })}
          />
          <SliderRow
            label="Transition Duration"
            value={settings.transitionDurationMs}
            unit="ms"
            min={300}
            max={2400}
            step={100}
            onChange={(val) => void onUpdateSettings({ transitionDurationMs: val })}
          />
          <div className={settings.kenBurns ? '' : 'opacity-45 transition-opacity'}>
            <SliderRow
              label="Ken Burns Intensity"
              value={settings.kenBurnsIntensity}
              unit="%"
              min={0}
              max={100}
              step={5}
              description="Animates one active frame at a time."
              onChange={(val) =>
                void onUpdateSettings({
                  kenBurnsIntensity: val,
                  kenBurns: val > 0 ? true : settings.kenBurns,
                })
              }
            />
          </div>
        </div>

        {/* Video Playback */}
        <div className="space-y-4 pt-6 border-t border-[#1e1e22]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-medium text-[#f4f4f5]">Video Playback</h3>
              <p className="text-xs text-[#71717a] mt-0.5">
                At most one video plays on screen at a time, capped at 30 seconds.
              </p>
            </div>
            <label className="inline-flex items-center gap-2.5 text-sm text-[#e4e4e7] cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={settings.videoSoundEnabled ?? false}
                onChange={(e) => void onUpdateSettings({ videoSoundEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#e5a93b]"
              />
              <span>Video sound (off by default)</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {videoPlaybackModes.map((m) => {
              const active = (settings.videoPlaybackMode ?? 'loop_until_swap') === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void onUpdateSettings({ videoPlaybackMode: m.id })}
                  className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#e5a93b]/10 border-[#e5a93b]/70'
                      : 'bg-[#111113] border-[#222226] hover:border-[#34343a]'
                  }`}
                >
                  <span className={`text-sm font-medium ${active ? 'text-[#e5a93b]' : 'text-[#f4f4f5]'}`}>
                    {m.label}
                  </span>
                  <p className="mt-1 text-xs text-[#a1a1aa]">{m.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Framing & Mosaic Grid */}
      <section className="space-y-6 pt-8 border-t border-[#222226]">
        <div>
          <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
            Mosaic Framing
          </h2>
          <p className="text-sm text-[#a1a1aa] mt-0.5">
            Fine-tune the architectural spacing and panel density against the stark black wall.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <SliderRow
            label="Maximum Panels per Spread"
            value={settings.maxPanels}
            unit=""
            min={1}
            max={5}
            onChange={(val) => void onUpdateSettings({ maxPanels: val })}
            description="Aspect-matched templates scale automatically."
          />
          <SliderRow
            label="Gutter Gap"
            value={settings.gutterPx}
            unit="px"
            min={0}
            max={28}
            onChange={(val) => void onUpdateSettings({ gutterPx: val })}
            description="Black margin separating image frames."
          />
          <SliderRow
            label="Corner Radius"
            value={settings.radiusPx}
            unit="px"
            min={0}
            max={20}
            onChange={(val) => void onUpdateSettings({ radiusPx: val })}
            description="0px for crisp gallery edges."
          />
        </div>

        {/* Aspect Ratio Matching */}
        <div className="space-y-4 pt-6 border-t border-[#1e1e22]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-medium text-[#f4f4f5]">Aspect Ratio Matching</h3>
              <p className="text-xs text-[#71717a] mt-0.5">
                Pairs photos and adapts frame shapes to keep intended compositions intact. Near-square frames accept any orientation.
              </p>
            </div>
            <label className="inline-flex items-center gap-2.5 text-sm text-[#e4e4e7] cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={settings.aspectRatioMatch ?? true}
                onChange={(e) => void onUpdateSettings({ aspectRatioMatch: e.target.checked })}
                className="h-4 w-4 accent-[#e5a93b]"
              />
              <span>Match photo orientation</span>
            </label>
          </div>

          <div
            className={`grid grid-cols-1 md:grid-cols-3 gap-4 transition-opacity ${
              (settings.aspectRatioMatch ?? true) ? '' : 'opacity-45 pointer-events-none'
            }`}
          >
            {aspectModes.map((m) => {
              const active = (settings.aspectRatioMode ?? 'balanced') === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void onUpdateSettings({ aspectRatioMode: m.id })}
                  className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#e5a93b]/10 border-[#e5a93b]/70'
                      : 'bg-[#111113] border-[#222226] hover:border-[#34343a]'
                  }`}
                >
                  <span className={`text-sm font-medium ${active ? 'text-[#e5a93b]' : 'text-[#f4f4f5]'}`}>
                    {m.label}
                  </span>
                  <p className="mt-1 text-xs text-[#a1a1aa]">{m.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
