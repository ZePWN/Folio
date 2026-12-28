const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GisTokenResponse) => void;
    error_callback?: (error: GisErrorResponse) => void;
  }) => GisTokenClient;
  revoke: (accessToken: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

export interface DriveUser {
  displayName: string;
  email: string;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  thumbnailLink?: string;
  modifiedTime?: string;
  imageMediaMetadata?: {
    width?: number;
    height?: number;
  };
  videoMediaMetadata?: {
    width?: number;
    height?: number;
    durationMillis?: string;
  };
}

let gisLoadPromise: Promise<GoogleAccountsOAuth2> | null = null;
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;
let cachedUser: DriveUser | null = null;

function loadGisOAuth2(): Promise<GoogleAccountsOAuth2> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In is only available in a browser.'));
  }
  const existing = window.google?.accounts?.oauth2;
  if (existing) return Promise.resolve(existing);

  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<GoogleAccountsOAuth2>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;

    const timeout = window.setTimeout(() => {
      gisLoadPromise = null;
      reject(new Error('Timed out loading Google Sign-In. Check your internet connection.'));
    }, 12000);

    script.onload = () => {
      window.clearTimeout(timeout);
      const oauth2 = window.google?.accounts?.oauth2;
      if (oauth2) {
        resolve(oauth2);
      } else {
        gisLoadPromise = null;
        reject(new Error('Google Identity Services loaded but OAuth2 client is unavailable.'));
      }
    };

    script.onerror = () => {
      window.clearTimeout(timeout);
      gisLoadPromise = null;
      reject(new Error('Failed to load Google Sign-In script.'));
    };

    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

async function fetchDriveUserProfile(token: string): Promise<DriveUser> {
  try {
    const res = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        user?: { displayName?: string; emailAddress?: string };
      };
      if (data.user?.emailAddress || data.user?.displayName) {
        return {
          displayName: data.user.displayName || data.user.emailAddress || 'Google Drive User',
          email: data.user.emailAddress || '',
        };
      }
    }
  } catch {
    // Fallback to generic label if profile lookup fails
  }
  return { displayName: 'Google Drive Connected', email: '' };
}

export function getCachedDriveSession(): { user: DriveUser; accessToken: string } | null {
  if (!cachedAccessToken || !cachedUser) return null;
  if (Date.now() >= cachedTokenExpiresAt) {
    cachedAccessToken = null;
    cachedUser = null;
    return null;
  }
  return { user: cachedUser, accessToken: cachedAccessToken };
}

export async function signInWithGoogleDrive(clientId: string): Promise<{
  user: DriveUser;
  accessToken: string;
}> {
  const oauth2 = await loadGisOAuth2();

  const tokenResponse = await new Promise<GisTokenResponse>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (response) => {
        if (response.error) {
          reject(new Error(response.error_description || response.error));
          return;
        }
        if (!response.access_token) {
          reject(new Error('Google did not return an access token.'));
          return;
        }
        resolve(response);
      },
      error_callback: (err) => {
        if (err.type === 'popup_closed') {
          reject(new Error('Sign-in popup was closed before completing.'));
        } else if (err.type === 'popup_failed_to_open') {
          reject(new Error('Sign-in popup was blocked by the browser. Allow pop-ups and try again.'));
        } else {
          reject(new Error(err.message || 'Google sign-in failed.'));
        }
      },
    });
    client.requestAccessToken({ prompt: '' });
  });

  const accessToken = tokenResponse.access_token!;
  const expiresInSec =
    typeof tokenResponse.expires_in === 'number' && tokenResponse.expires_in > 60
      ? tokenResponse.expires_in
      : 3500;
  const user = await fetchDriveUserProfile(accessToken);

  cachedAccessToken = accessToken;
  cachedTokenExpiresAt = Date.now() + (expiresInSec - 60) * 1000;
  cachedUser = user;

  return { user, accessToken };
}

export async function signOutGoogleDrive(): Promise<void> {
  const tokenToRevoke = cachedAccessToken;
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  cachedUser = null;

  if (tokenToRevoke && typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
    await new Promise<void>((resolve) => {
      window.google?.accounts?.oauth2?.revoke(tokenToRevoke, () => resolve());
      window.setTimeout(resolve, 1500);
    });
  }
}

export function isDriveVideo(file: DriveFile): boolean {
  return file.mimeType.startsWith('video/');
}

export async function listDriveFolderContents(
  token: string,
  folderId: string = 'root'
): Promise<{ folders: DriveFile[]; media: DriveFile[] }> {
  const safeFolder = folderId.replace(/[^a-zA-Z0-9_-]/g, '');
  const q = encodeURIComponent(
    `'${safeFolder || 'root'}' in parents and trashed = false and (` +
      `mimeType = 'application/vnd.google-apps.folder' or ` +
      `mimeType contains 'image/' or ` +
      `mimeType = 'video/mp4' or mimeType = 'video/quicktime' or mimeType = 'video/webm' or mimeType = 'video/x-m4v'` +
      `)`
  );
  const fields = encodeURIComponent(
    'files(id,name,mimeType,size,thumbnailLink,modifiedTime,imageMediaMetadata(width,height),videoMediaMetadata(width,height,durationMillis))'
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=100&orderBy=folder,name`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    cachedUser = null;
    throw new Error('UNAUTHORIZED');
  }
  if (!res.ok) {
    throw new Error(`Google Drive request failed (${res.status})`);
  }
  const data = (await res.json()) as { files?: DriveFile[] };
  const files = data.files || [];
  return {
    folders: files.filter((f) => f.mimeType === 'application/vnd.google-apps.folder'),
    media: files.filter(
      (f) => f.mimeType.startsWith('image/') || f.mimeType.startsWith('video/')
    ),
  };
}

export async function downloadDriveMediaAsFile(
  token: string,
  driveFile: DriveFile
): Promise<File> {
  const safeId = encodeURIComponent(driveFile.id);
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${safeId}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    cachedUser = null;
    throw new Error('UNAUTHORIZED');
  }
  if (!res.ok) {
    throw new Error(`Failed to download ${driveFile.name}`);
  }
  const blob = await res.blob();
  const extFromMime: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/avif': '.avif',
    'image/heic': '.heic',
    'image/heif': '.heif',
    'image/heic-sequence': '.heic',
    'image/heif-sequence': '.heif',
    'video/mp4': '.mp4',
    'video/quicktime': '.mov',
    'video/webm': '.webm',
    'video/x-m4v': '.m4v',
  };
  const hasExt = /\.(jpe?g|png|webp|gif|avif|heic|heif|mp4|mov|webm|m4v)$/i.test(driveFile.name);
  const filename = hasExt
    ? driveFile.name
    : `${driveFile.name}${extFromMime[(driveFile.mimeType || '').toLowerCase()] || '.jpg'}`;
  return new File([blob], filename, { type: driveFile.mimeType || blob.type || 'image/jpeg' });
}
