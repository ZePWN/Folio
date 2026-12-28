import React, { useEffect } from 'react';
import { Play } from 'lucide-react';
import type { AppState, DisplaySettings, RemoteCommandType, WeatherData } from '../shared/types';
import { DisplayTab } from './manage/DisplayTab';
import { DriveAndSystemTab } from './manage/DriveAndSystemTab';
import { GalleriesTab } from './manage/GalleriesTab';
import { OverlaysTab } from './manage/OverlaysTab';
import { SettingsFooter } from './manage/SettingsFooter';

export type ManageTabId = 'galleries' | 'display' | 'overlays' | 'drive';
export type OverlaysSubTabId = 'overlays' | 'kiosk';

interface ManagementConsoleProps {
  open: boolean;
  activeTab: ManageTabId;
  overlaysSubTab: OverlaysSubTabId;
  onTabChange: (tab: ManageTabId) => void;
  onOverlaysSubTabChange: (sub: OverlaysSubTabId) => void;
  onClose: () => void;
  state: AppState;
  weather: WeatherData | null;
  onUpdateSettings: (patch: Partial<DisplaySettings>) => Promise<void>;
  onSendCommand: (command: RemoteCommandType) => Promise<void>;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'neutral' | 'error') => void;
}

const TABS: Array<{ id: ManageTabId; label: string }> = [
  { id: 'galleries', label: 'Galleries' },
  { id: 'display', label: 'Display' },
  { id: 'overlays', label: 'Overlays' },
  { id: 'drive', label: 'Drive & Host' },
];

export const ManagementConsole: React.FC<ManagementConsoleProps> = ({
  open,
  activeTab,
  overlaysSubTab,
  onTabChange,
  onOverlaysSubTabChange,
  onClose,
  state,
  weather,
  onUpdateSettings,
  onSendCommand,
  onRefresh,
  onToast,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 bg-[#0b0b0c] text-[#f4f4f5] flex flex-col overflow-hidden">
      {/* Clean 3-zone top bar contract */}
      <header className="border-b border-[#202024] bg-[#0b0b0c]/95 backdrop-blur-sm shrink-0">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={onClose}
            className="font-[var(--font-display)] text-lg font-medium tracking-tight text-[#f4f4f5] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Folio
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b ${
                    active
                      ? 'text-[#f4f4f5] border-[#e5a93b]'
                      : 'text-[#8e8e96] border-transparent hover:text-[#f4f4f5]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#f0bc5c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>View Slideshow</span>
          </button>
        </div>

        {/* Mobile tab strip */}
        <div className="md:hidden border-t border-[#1c1c20] overflow-x-auto flex items-center gap-5 px-5 py-2.5 text-sm">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-[#e5a93b] font-medium' : 'text-[#8e8e96]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1 overflow-y-auto folio-scroll">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-8 sm:py-10 pb-20">
          {activeTab === 'galleries' && (
            <GalleriesTab
              photos={state.photos}
              galleries={state.galleries}
              schedules={state.schedules}
              settings={state.settings}
              onUpdateSettings={onUpdateSettings}
              onRefresh={onRefresh}
              onToast={onToast}
            />
          )}
          {activeTab === 'display' && (
            <DisplayTab
              settings={state.settings}
              connectedDisplays={state.connectedDisplays}
              onUpdateSettings={onUpdateSettings}
              onSendCommand={onSendCommand}
            />
          )}
          {activeTab === 'overlays' && (
            <OverlaysTab
              settings={state.settings}
              weather={weather}
              subTab={overlaysSubTab}
              onSubTabChange={onOverlaysSubTabChange}
              onUpdateSettings={onUpdateSettings}
              onToast={onToast}
            />
          )}
          {activeTab === 'drive' && (
            <DriveAndSystemTab
              galleries={state.galleries}
              onRefresh={onRefresh}
              onToast={onToast}
            />
          )}

          <SettingsFooter />
        </div>
      </main>
    </div>
  );
};
