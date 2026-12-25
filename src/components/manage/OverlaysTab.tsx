import React, { useState } from 'react';
import { CloudSun, Moon, Search } from 'lucide-react';
import { api } from '../../lib/api';
import type {
  CityResult,
  DisplaySettings,
  MetadataField,
  OverlayCorner,
  WeatherData,
} from '../../shared/types';

interface OverlaysTabProps {
  settings: DisplaySettings;
  weather: WeatherData | null;
  onUpdateSettings: (patch: Partial<DisplaySettings>) => Promise<void>;
  onToast: (message: string, tone?: 'neutral' | 'error') => void;
}

const CORNERS: Array<{ id: OverlayCorner; label: string }> = [
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
];

const META_FIELDS: Array<{ id: MetadataField; label: string }> = [
  { id: 'title', label: 'Title' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'camera', label: 'Camera' },
  { id: 'exposure', label: 'Exposure' },
  { id: 'date', label: 'Date' },
];

function CornerSelect({
  value,
  onChange,
  label,
}: {
  value: OverlayCorner;
  onChange: (corner: OverlayCorner) => void;
  label: string;
}) {
  return (
    <label className="space-y-1.5 block">
      <span className="text-xs text-[#a1a1aa]">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as OverlayCorner)}
        className="h-9 rounded-lg bg-[#141416] border border-[#262629] px-3 text-sm text-[#e4e4e7] focus:outline-none focus:border-[#e5a93b]"
      >
        {CORNERS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export const OverlaysTab: React.FC<OverlaysTabProps> = ({
  settings,
  weather,
  onUpdateSettings,
  onToast,
}) => {
  const [cityQuery, setCityQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [cityResults, setCityResults] = useState<CityResult[]>([]);
  const [latDraft, setLatDraft] = useState(String(settings.weatherLat));
  const [lonDraft, setLonDraft] = useState(String(settings.weatherLon));

  const runCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cityQuery.trim().length < 2) return;
    setSearching(true);
    try {
      const res = await api.searchCities(cityQuery.trim());
      setCityResults(res.results);
      if (res.results.length === 0) {
        onToast('No matching cities found.', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'City search failed.', 'error');
    } finally {
      setSearching(false);
    }
  };

  const applyCity = async (city: CityResult) => {
    setCityResults([]);
    setCityQuery('');
    setLatDraft(String(Number(city.latitude.toFixed(4))));
    setLonDraft(String(Number(city.longitude.toFixed(4))));
    await onUpdateSettings({
      weatherCity: city.name,
      weatherLat: Number(city.latitude.toFixed(4)),
      weatherLon: Number(city.longitude.toFixed(4)),
    });
    onToast(`Weather set to ${city.name}.`);
  };

  const applyCoordinates = async () => {
    const lat = Number.parseFloat(latDraft);
    const lon = Number.parseFloat(lonDraft);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      onToast('Enter valid latitude (-90 to 90) and longitude (-180 to 180).', 'error');
      return;
    }
    await onUpdateSettings({
      weatherLat: Number(lat.toFixed(4)),
      weatherLon: Number(lon.toFixed(4)),
    });
    onToast('Weather coordinates updated.');
  };

  const toggleMetadataField = (field: MetadataField) => {
    const has = settings.metadataFields.includes(field);
    const next = has
      ? settings.metadataFields.filter((f) => f !== field)
      : [...settings.metadataFields, field];
    void onUpdateSettings({ metadataFields: next });
  };

  return (
    <div className="space-y-12">
      {/* Clock & Date */}
      <section className="space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
              Clock & Date
            </h2>
            <p className="text-sm text-[#a1a1aa] mt-0.5">
              Whisper-thin geometric timekeeping over a subtle protective scrim.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-[#f4f4f5] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.showClock}
              onChange={(e) => void onUpdateSettings({ showClock: e.target.checked })}
              className="h-4 w-4 accent-[#e5a93b]"
            />
            <span>{settings.showClock ? 'Visible' : 'Hidden'}</span>
          </label>
        </div>

        <div className="flex flex-wrap items-end gap-6">
          <CornerSelect
            label="Position"
            value={settings.clockPosition}
            onChange={(corner) => void onUpdateSettings({ clockPosition: corner })}
          />

          <div className="space-y-1.5">
            <span className="text-xs text-[#a1a1aa] block">Format</span>
            <div className="inline-flex rounded-lg bg-[#141416] border border-[#262629] p-0.5">
              <button
                type="button"
                onClick={() => void onUpdateSettings({ clock24h: true })}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer ${
                  settings.clock24h ? 'bg-[#e5a93b] text-[#0b0b0c] font-medium' : 'text-[#a1a1aa] hover:text-[#f4f4f5]'
                }`}
              >
                24-Hour
              </button>
              <button
                type="button"
                onClick={() => void onUpdateSettings({ clock24h: false })}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer ${
                  !settings.clock24h ? 'bg-[#e5a93b] text-[#0b0b0c] font-medium' : 'text-[#a1a1aa] hover:text-[#f4f4f5]'
                }`}
              >
                12-Hour
              </button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-[#e4e4e7] h-9 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.showDate}
              onChange={(e) => void onUpdateSettings({ showDate: e.target.checked })}
              className="h-4 w-4 accent-[#e5a93b]"
            />
            <span>Show date below clock</span>
          </label>
        </div>
      </section>

      {/* Local Weather */}
      <section className="space-y-5 pt-8 border-t border-[#222226]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
              Local Weather
            </h2>
            <p className="text-sm text-[#a1a1aa] mt-0.5">
              Powered by Open-Meteo with server-side caching and no API key required.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-[#f4f4f5] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.showWeather}
              onChange={(e) => void onUpdateSettings({ showWeather: e.target.checked })}
              className="h-4 w-4 accent-[#e5a93b]"
            />
            <span>{settings.showWeather ? 'Visible' : 'Hidden'}</span>
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-4">
            <form onSubmit={runCitySearch} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#71717a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  placeholder={`Search city (current: ${settings.weatherCity})`}
                  className="h-10 w-full rounded-lg bg-[#141416] border border-[#262629] pl-9 pr-3 text-sm text-[#f4f4f5] placeholder:text-[#71717a] focus:outline-none focus:border-[#e5a93b]"
                />
              </div>
              <button
                type="submit"
                disabled={searching || cityQuery.trim().length < 2}
                className="h-10 px-4 rounded-lg bg-[#1c1c20] border border-[#2c2c31] text-sm text-[#f4f4f5] hover:bg-[#25252b] disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
              >
                {searching ? 'Searching...' : 'Search'}
              </button>
            </form>

            {cityResults.length > 0 && (
              <div className="rounded-lg border border-[#2a2a2f] bg-[#121215] divide-y divide-[#222226] overflow-hidden">
                {cityResults.map((c, idx) => (
                  <button
                    key={`${c.name}-${idx}`}
                    type="button"
                    onClick={() => void applyCity(c)}
                    className="w-full px-3.5 py-2.5 text-left flex items-center justify-between hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    <span className="text-sm text-[#f4f4f5]">
                      {c.name}
                      {c.admin1 ? `, ${c.admin1}` : ''}
                    </span>
                    <span className="text-xs text-[#8e8e96]">{c.country}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1 block">
                <span className="text-xs text-[#a1a1aa]">Latitude</span>
                <input
                  type="text"
                  value={latDraft}
                  onChange={(e) => setLatDraft(e.target.value)}
                  className="h-9 w-28 rounded-lg bg-[#141416] border border-[#262629] px-2.5 font-[var(--font-mono)] text-xs text-[#f4f4f5] tabular-nums"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-xs text-[#a1a1aa]">Longitude</span>
                <input
                  type="text"
                  value={lonDraft}
                  onChange={(e) => setLonDraft(e.target.value)}
                  className="h-9 w-28 rounded-lg bg-[#141416] border border-[#262629] px-2.5 font-[var(--font-mono)] text-xs text-[#f4f4f5] tabular-nums"
                />
              </label>
              <button
                type="button"
                onClick={() => void applyCoordinates()}
                className="h-9 px-3.5 rounded-lg border border-[#2c2c31] bg-[#141416] text-xs text-[#e4e4e7] hover:bg-[#1e1e22] cursor-pointer"
              >
                Use Coordinates
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-end gap-5">
              <CornerSelect
                label="Position"
                value={settings.weatherPosition}
                onChange={(corner) => void onUpdateSettings({ weatherPosition: corner })}
              />

              <div className="space-y-1.5">
                <span className="text-xs text-[#a1a1aa] block">Units</span>
                <div className="inline-flex rounded-lg bg-[#141416] border border-[#262629] p-0.5">
                  <button
                    type="button"
                    onClick={() => void onUpdateSettings({ weatherUnit: 'C' })}
                    className={`px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer ${
                      settings.weatherUnit === 'C'
                        ? 'bg-[#e5a93b] text-[#0b0b0c] font-medium'
                        : 'text-[#a1a1aa] hover:text-[#f4f4f5]'
                    }`}
                  >
                    °C
                  </button>
                  <button
                    type="button"
                    onClick={() => void onUpdateSettings({ weatherUnit: 'F' })}
                    className={`px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer ${
                      settings.weatherUnit === 'F'
                        ? 'bg-[#e5a93b] text-[#0b0b0c] font-medium'
                        : 'text-[#a1a1aa] hover:text-[#f4f4f5]'
                    }`}
                  >
                    °F
                  </button>
                </div>
              </div>
            </div>

            {weather && (
              <div className="flex items-center gap-3 text-sm text-[#d4d4d8]">
                <CloudSun className="w-5 h-5 text-[#e5a93b] stroke-[1.5]" />
                <span className="font-[var(--font-mono)] tabular-nums">
                  {weather.temperature}°{weather.unit}
                </span>
                <span className="text-[#71717a]">·</span>
                <span>{weather.city}</span>
                <span className="text-[#71717a]">·</span>
                <span className="text-[#a1a1aa]">{weather.condition}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Photo Metadata & EXIF */}
      <section className="space-y-5 pt-8 border-t border-[#222226]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
              Photo Metadata & EXIF
            </h2>
            <p className="text-sm text-[#a1a1aa] mt-0.5">
              Display quiet editorial captions and camera exposure details for the active panel.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-[#f4f4f5] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.showMetadata}
              onChange={(e) => void onUpdateSettings({ showMetadata: e.target.checked })}
              className="h-4 w-4 accent-[#e5a93b]"
            />
            <span>{settings.showMetadata ? 'Visible' : 'Hidden'}</span>
          </label>
        </div>

        <div className="flex flex-wrap items-end gap-6">
          <CornerSelect
            label="Position"
            value={settings.metadataPosition}
            onChange={(corner) => void onUpdateSettings({ metadataPosition: corner })}
          />

          <div className="space-y-1.5">
            <span className="text-xs text-[#a1a1aa] block">Fields shown</span>
            <div className="flex flex-wrap gap-2">
              {META_FIELDS.map((f) => {
                const active = settings.metadataFields.includes(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => toggleMetadataField(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#e5a93b]/15 border-[#e5a93b]/60 text-[#e5a93b]'
                        : 'bg-[#141416] border-[#262629] text-[#a1a1aa] hover:text-[#f4f4f5]'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Corner Settings Icon */}
      <section className="space-y-2 pt-8 border-t border-[#222226]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
              Corner Settings Icon
            </h2>
            <p className="text-sm text-[#a1a1aa] mt-0.5">
              Show the subtle top-right manage button while the control bar is hidden. Tapping the screen, pressing M/S, or visiting /#/manage still works when hidden.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-[#f4f4f5] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.showCornerSettings ?? true}
              onChange={(e) => void onUpdateSettings({ showCornerSettings: e.target.checked })}
              className="h-4 w-4 accent-[#e5a93b]"
            />
            <span>{(settings.showCornerSettings ?? true) ? 'Visible' : 'Hidden'}</span>
          </label>
        </div>
      </section>

      {/* Display Care: Nighttime Dimming & Burn-In Shift */}
      <section className="space-y-5 pt-8 border-t border-[#222226]">
        <div>
          <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
            Nighttime Dimming & Burn-In Care
          </h2>
          <p className="text-sm text-[#a1a1aa] mt-0.5">
            Protect OLED panels and keep bedroom or hallway displays calm after dark.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-4">
            <label className="inline-flex items-center gap-2.5 text-sm font-medium text-[#f4f4f5] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.nightDimEnabled}
                onChange={(e) => void onUpdateSettings({ nightDimEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#e5a93b]"
              />
              <Moon className="w-4 h-4 text-[#e5a93b]" />
              <span>Enable scheduled night dimming</span>
            </label>

            <div className="flex flex-wrap items-center gap-4">
              <label className="space-y-1 block">
                <span className="text-xs text-[#a1a1aa]">Dim from</span>
                <input
                  type="time"
                  value={settings.nightDimStart}
                  onChange={(e) => void onUpdateSettings({ nightDimStart: e.target.value })}
                  className="h-9 rounded-lg bg-[#141416] border border-[#262629] px-2.5 font-[var(--font-mono)] text-xs text-[#f4f4f5] tabular-nums"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-xs text-[#a1a1aa]">Until</span>
                <input
                  type="time"
                  value={settings.nightDimEnd}
                  onChange={(e) => void onUpdateSettings({ nightDimEnd: e.target.value })}
                  className="h-9 rounded-lg bg-[#141416] border border-[#262629] px-2.5 font-[var(--font-mono)] text-xs text-[#f4f4f5] tabular-nums"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#a1a1aa]">Dim darkness</span>
                <span className="font-[var(--font-mono)] text-[#e4e4e7] tabular-nums">
                  {Math.round(settings.nightDimOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.8}
                step={0.05}
                value={settings.nightDimOpacity}
                onChange={(e) => void onUpdateSettings({ nightDimOpacity: Number(e.target.value) })}
                className="folio-slider w-full"
              />
            </div>
          </div>

          <div className="space-y-4">
            <label className="inline-flex items-center gap-2.5 text-sm font-medium text-[#f4f4f5] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.pixelShiftEnabled}
                onChange={(e) => void onUpdateSettings({ pixelShiftEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#e5a93b]"
              />
              <span>Subtle OLED burn-in pixel shift</span>
            </label>
            <p className="text-xs text-[#a1a1aa] leading-relaxed">
              Gently offsets the entire frame by a few pixels at regular intervals so static overlays and edges never leave retention marks on always-on displays.
            </p>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#a1a1aa]">Shift interval</span>
                <span className="font-[var(--font-mono)] text-[#e4e4e7] tabular-nums">
                  {settings.pixelShiftIntervalSec}s
                </span>
              </div>
              <input
                type="range"
                min={30}
                max={600}
                step={30}
                value={settings.pixelShiftIntervalSec}
                onChange={(e) => void onUpdateSettings({ pixelShiftIntervalSec: Number(e.target.value) })}
                className="folio-slider w-full"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
