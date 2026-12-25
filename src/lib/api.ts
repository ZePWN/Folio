import type {
  AppState,
  CityResult,
  DisplaySettings,
  Gallery,
  PhotoItem,
  RemoteCommandType,
  ScheduleRule,
  WeatherData,
} from '../shared/types';

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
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
  getState: () => jsonRequest<AppState>('/api/state'),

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

  uploadFiles: (files: File[], galleryIds: string[], source: 'upload' | 'drive' = 'upload') => {
    const form = new FormData();
    for (const file of files) {
      form.append('files', file);
    }
    form.append('galleryIds', JSON.stringify(galleryIds));
    form.append('source', source);
    return jsonRequest<{ addedCount: number; added: PhotoItem[]; skipped: string[] }>('/api/upload', {
      method: 'POST',
      body: form,
    });
  },

  updatePhoto: (id: string, patch: Partial<Pick<PhotoItem, 'title' | 'galleryIds'>>) =>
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
};
