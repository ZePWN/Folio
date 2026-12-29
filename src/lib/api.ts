import type {
  AppState,
  CityResult,
  DisplaySettings,
  Gallery,
  NestCacheStats,
  NestPrewarmStatus,
  PhotoItem,
  RemoteCommandType,
  ScheduleRule,
  WeatherData,
} from '../shared/types';

export function resolveAppUrl(url: string): string {
  if (!url) return url;
  if (/^(?:https?:|data:|blob:|\/\/)/i.test(url)) return url;
  if (url.startsWith('./') || url.startsWith('../')) return url;
  return `./${url.replace(/^\/+/, '')}`;
}

export function normalizeAppState(state: AppState): AppState {
  return {
    ...state,
    photos: state.photos.map((photo) => ({
      ...photo,
      url: resolveAppUrl(photo.url),
      posterUrl: photo.posterUrl ? resolveAppUrl(photo.posterUrl) : undefined,
    })),
  };
}

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(resolveAppUrl(url), {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { error?: string };
      if (err?.error) message = err.error;
    } catch {
      // Keep status message
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  getState: async () => normalizeAppState(await jsonRequest<AppState>('/api/state')),

  getDriveConfig: () =>
    jsonRequest<{ configured: boolean; clientId: string | null }>('/api/drive-config'),

  updateSettings: (patch: Partial<DisplaySettings>) =>
    jsonRequest<{ settings: DisplaySettings; version: number }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  sendCommand: (command: RemoteCommandType) =>
    jsonRequest<{ ok: boolean; command: RemoteCommandType; paused: boolean }>('/api/command', {
      method: 'POST',
      body: JSON.stringify({ command }),
    }),

  createGallery: (name: string, description: string = '') =>
    jsonRequest<Gallery>('/api/galleries', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    }),

  updateGallery: (
    id: string,
    patch: Partial<Pick<Gallery, 'name' | 'description' | 'coverPhotoId'>> & { photoIds?: string[] }
  ) =>
    jsonRequest<Gallery>(`/api/galleries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteGallery: (id: string) =>
    jsonRequest<{ ok: boolean }>(`/api/galleries/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  saveSchedules: (schedules: ScheduleRule[]) =>
    jsonRequest<{ schedules: ScheduleRule[] }>('/api/schedules', {
      method: 'PUT',
      body: JSON.stringify({ schedules }),
    }),

  uploadFiles: (
    files: File[],
    galleryIds: string[],
    source: 'upload' | 'drive' = 'upload',
    signal?: AbortSignal
  ) => {
    const form = new FormData();
    for (const file of files) {
      form.append('files', file);
    }
    form.append('galleryIds', JSON.stringify(galleryIds));
    form.append('source', source);
    return jsonRequest<{
      addedCount: number;
      convertedCount?: number;
      trimmedCount?: number;
      added: PhotoItem[];
      skipped: string[];
      skippedDetails?: Array<{ filename: string; reason: string }>;
    }>('/api/upload', {
      method: 'POST',
      body: form,
      signal,
    });
  },

  updatePhoto: (
    id: string,
    patch: Partial<Pick<PhotoItem, 'title' | 'galleryIds'>> & {
      focalPoint?: PhotoItem['focalPoint'] | null;
    }
  ) =>
    jsonRequest<PhotoItem>(`/api/photos/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  bulkAssignPhotos: (photoIds: string[], galleryId: string, action: 'add' | 'remove') =>
    jsonRequest<{ ok: boolean }>('/api/photos/bulk-assign', {
      method: 'POST',
      body: JSON.stringify({ photoIds, galleryId, action }),
    }),

  bulkDeletePhotos: (photoIds: string[]) =>
    jsonRequest<{ deletedCount: number }>('/api/photos/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ photoIds }),
    }),

  deletePhoto: (id: string) =>
    jsonRequest<{ ok: boolean }>(`/api/photos/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  resetSamples: () =>
    jsonRequest<{ restored: number; total: number }>('/api/reset-samples', {
      method: 'POST',
    }),

  searchCities: (query: string) =>
    jsonRequest<{ results: CityResult[] }>(`/api/weather/search?q=${encodeURIComponent(query)}`),

  getWeather: (lat: number, lon: number, unit: 'C' | 'F', city: string) =>
    jsonRequest<WeatherData>(
      `/api/weather?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}&unit=${unit}&city=${encodeURIComponent(city)}`
    ),

  getNestCacheStats: () => jsonRequest<NestCacheStats>('/api/nest-cache/stats'),

  clearNestCache: () =>
    jsonRequest<{ ok: boolean; clearedFiles: number; stats: NestCacheStats }>('/api/nest-cache', {
      method: 'DELETE',
    }),

  getNestPrewarmStatus: () => jsonRequest<NestPrewarmStatus>('/api/nest-cache/prewarm'),

  startNestPrewarm: () =>
    jsonRequest<NestPrewarmStatus>('/api/nest-cache/prewarm', {
      method: 'POST',
    }),

  cancelNestPrewarm: () =>
    jsonRequest<NestPrewarmStatus>('/api/nest-cache/prewarm', {
      method: 'DELETE',
    }),

  getCastOverview: () => jsonRequest<import('../shared/types').CastOverviewResponse>('/api/cast/devices'),

  discoverCastDevices: () =>
    jsonRequest<{
      devices: import('../shared/types').DiscoveredCastDevice[];
      warning?: string;
    }>('/api/cast/discover', {
      method: 'POST',
    }),

  refreshCastStatuses: () =>
    jsonRequest<import('../shared/types').CastOverviewResponse>('/api/cast/status', {
      method: 'POST',
    }),

  addCastDevice: (payload: {
    name: string;
    host: string;
    port?: number;
    model?: string;
    dashboardUrl?: string;
    folioUrlOverride?: string;
    autoReturnMinutes?: number;
    isDefault?: boolean;
  }) =>
    jsonRequest<{
      device: import('../shared/types').CastDeviceWithStatus;
      overview: import('../shared/types').CastOverviewResponse;
    }>('/api/cast/devices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCastDevice: (
    id: string,
    patch: Partial<{
      name: string;
      host: string;
      port: number;
      model: string;
      dashboardUrl: string;
      folioUrlOverride: string;
      autoReturnMinutes: number;
      isDefault: boolean;
    }>
  ) =>
    jsonRequest<{
      device: import('../shared/types').CastDeviceWithStatus;
      overview: import('../shared/types').CastOverviewResponse;
    }>(`/api/cast/devices/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteCastDevice: (id: string) =>
    jsonRequest<{ ok: boolean; overview: import('../shared/types').CastOverviewResponse }>(
      `/api/cast/devices/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    ),

  castFolioToDevice: (id: string) =>
    jsonRequest<{
      ok: boolean;
      device: import('../shared/types').CastDeviceWithStatus;
      overview: import('../shared/types').CastOverviewResponse;
    }>(`/api/cast/devices/${encodeURIComponent(id)}/folio`, {
      method: 'POST',
    }),

  castDashboardToDevice: (id: string, returnMinutes?: number) =>
    jsonRequest<{
      ok: boolean;
      device: import('../shared/types').CastDeviceWithStatus;
      overview: import('../shared/types').CastOverviewResponse;
    }>(`/api/cast/devices/${encodeURIComponent(id)}/dashboard`, {
      method: 'POST',
      body: JSON.stringify(returnMinutes !== undefined ? { returnMinutes } : {}),
    }),

  stopCastOnDevice: (id: string) =>
    jsonRequest<{
      ok: boolean;
      device: import('../shared/types').CastDeviceWithStatus;
      overview: import('../shared/types').CastOverviewResponse;
    }>(`/api/cast/devices/${encodeURIComponent(id)}/stop`, {
      method: 'POST',
    }),
};
