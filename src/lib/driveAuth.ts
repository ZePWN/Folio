import { initializeApp, getApps } from 'firebase/app';
import type { FirebaseOptions } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
} from 'firebase/auth';
import type { Auth, User } from 'firebase/auth';

const SCOPES = ['https://www.googleapis.com/auth/drive.readonly'];

// Optional config load: succeeds cleanly in CI/Docker builds when firebase-applet-config.json is omitted
const configModules = import.meta.glob<{ default: FirebaseOptions }>(
  '../../firebase-applet-config.json',
  { eager: true }
);
const firebaseConfig = Object.values(configModules)[0]?.default ?? null;

let auth: Auth | null = null;
if (firebaseConfig && firebaseConfig.apiKey) {
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
}

export const isDriveConfigured = Boolean(auth);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;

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
}

export const initDriveAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  if (!auth) {
    cachedAccessToken = null;
    onAuthFailure?.();
    return () => {};
  }
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const signInWithGoogleDrive = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  if (!auth) {
    throw new Error('Google Drive sign-in is not configured on this host.');
  }
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Drive access token.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getDriveAccessToken = (): string | null => cachedAccessToken;

export const signOutGoogleDrive = async (): Promise<void> => {
  if (auth) {
    await auth.signOut();
  }
  cachedAccessToken = null;
};

export async function listDriveFolderContents(
  token: string,
  folderId: string = 'root'
): Promise<{ folders: DriveFile[]; images: DriveFile[] }> {
  const safeFolder = folderId.replace(/[^a-zA-Z0-9_-]/g, '');
  const q = encodeURIComponent(
    `'${safeFolder || 'root'}' in parents and trashed = false and (mimeType = 'application/vnd.google-apps.folder' or mimeType contains 'image/')`
  );
  const fields = encodeURIComponent(
    'files(id,name,mimeType,size,thumbnailLink,modifiedTime,imageMediaMetadata(width,height))'
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=100&orderBy=folder,name`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('UNAUTHORIZED');
  }
  if (!res.ok) {
    throw new Error(`Google Drive request failed (${res.status})`);
  }
  const data = (await res.json()) as { files?: DriveFile[] };
  const files = data.files || [];
  return {
    folders: files.filter((f) => f.mimeType === 'application/vnd.google-apps.folder'),
    images: files.filter((f) => f.mimeType.startsWith('image/')),
  };
}

export async function downloadDriveImageAsFile(
  token: string,
  driveFile: DriveFile
): Promise<File> {
  const safeId = encodeURIComponent(driveFile.id);
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${safeId}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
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
  };
  const hasExt = /\.(jpe?g|png|webp|gif|avif)$/i.test(driveFile.name);
  const filename = hasExt ? driveFile.name : `${driveFile.name}${extFromMime[driveFile.mimeType] || '.jpg'}`;
  return new File([blob], filename, { type: driveFile.mimeType || blob.type || 'image/jpeg' });
}
