import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  Folder,
  LogOut,
  Play,
  RefreshCw,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  downloadDriveMediaAsFile,
  getCachedDriveSession,
  isDriveVideo,
  listDriveFolderContents,
  signInWithGoogleDrive,
  signOutGoogleDrive,
} from '../../lib/driveAuth';
import type { DriveFile, DriveUser } from '../../lib/driveAuth';
import type { Gallery } from '../../shared/types';

interface DriveAndSystemTabProps {
  galleries: Gallery[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'neutral' | 'error') => void;
}

const DOCKER_COMPOSE_SNIPPET = `services:
  folio:
    build: .
    container_name: folio-gallery
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      - NODE_ENV=production
      - DATA_DIR=/data
      # Optional: Google Cloud OAuth 2.0 Web Client ID for Drive imports
      # - GOOGLE_CLIENT_ID=your-id.apps.googleusercontent.com
    volumes:
      - ./folio-data:/data`;

const BUILDX_SNIPPET = `docker buildx build \\
  --platform linux/amd64,linux/arm64,linux/arm/v7 \\
  -t your-registry/folio:latest --push .`;

export const DriveAndSystemTab: React.FC<DriveAndSystemTabProps> = ({
  galleries,
  onRefresh,
  onToast,
}) => {
  const [driveClientId, setDriveClientId] = useState<string | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [driveUser, setDriveUser] = useState<DriveUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id: string; name: string }>>([
    { id: 'root', name: 'My Drive' },
  ]);
  const [folders, setFolders] = useState<DriveFile[]>([]);
  const [media, setMedia] = useState<DriveFile[]>([]);
  const [loadingFolder, setLoadingFolder] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [targetGalleryId, setTargetGalleryId] = useState<string>('');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [importReport, setImportReport] = useState<{
    added: number;
    converted: number;
    trimmed: number;
    skipped: Array<{ filename: string; reason: string }>;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  useEffect(() => {
    let active = true;
    const loadConfig = async () => {
      try {
        const cfg = await api.getDriveConfig();
        if (!active) return;
        setDriveClientId(cfg.configured ? cfg.clientId : null);
        if (cfg.configured) {
          const cached = getCachedDriveSession();
          if (cached) {
            setDriveUser(cached.user);
            setToken(cached.accessToken);
          }
        }
      } catch {
        if (active) setDriveClientId(null);
      } finally {
        if (active) setConfigLoading(false);
      }
    };
    void loadConfig();
    return () => {
      active = false;
    };
  }, []);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1];

  const loadFolder = async (activeToken: string, folderId: string) => {
    setLoadingFolder(true);
    setAuthError(null);
    setSelectedIds(new Set());
    try {
      const content = await listDriveFolderContents(activeToken, folderId);
      setFolders(content.folders);
      setMedia(content.media);
    } catch (err) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED') {
        setToken(null);
        setDriveUser(null);
        setAuthError('Your Google Drive session expired. Please sign in again.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to browse Google Drive.');
      }
    } finally {
      setLoadingFolder(false);
    }
  };

  useEffect(() => {
    if (token && currentFolder) {
      void loadFolder(token, currentFolder.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, currentFolder?.id]);

  const handleSignIn = async () => {
    if (!driveClientId) return;
    setSigningIn(true);
    setAuthError(null);
    try {
      const result = await signInWithGoogleDrive(driveClientId);
      setDriveUser(result.user);
      setToken(result.accessToken);
      setBreadcrumbs([{ id: 'root', name: 'My Drive' }]);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Sign-in was cancelled or blocked. Allow pop-ups and try again.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutGoogleDrive();
    setDriveUser(null);
    setToken(null);
    setFolders([]);
    setMedia([]);
    setSelectedIds(new Set());
  };

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const importSelected = async () => {
    if (!token || selectedIds.size === 0) return;
    const toImport = media.filter((item) => selectedIds.has(item.id));
    setImporting(true);
    setImportReport(null);
    setImportProgress({ done: 0, total: toImport.length });
    const galleryIds = targetGalleryId ? [targetGalleryId] : [];
    let totalAdded = 0;
    let totalConverted = 0;
    let totalTrimmed = 0;
    const skippedItems: Array<{ filename: string; reason: string }> = [];
    let sessionExpired = false;

    try {
      for (let i = 0; i < toImport.length; i += 1) {
        const driveItem = toImport[i];
        try {
          const file = await downloadDriveMediaAsFile(token, driveItem);
          const res = await api.uploadFiles([file], galleryIds, 'drive');
          totalAdded += res.addedCount;
          totalConverted += res.convertedCount || 0;
          totalTrimmed += res.trimmedCount || 0;
          if (res.skippedDetails && res.skippedDetails.length > 0) {
            skippedItems.push(...res.skippedDetails);
          } else if (res.skipped && res.skipped.length > 0) {
            for (const label of res.skipped) {
              skippedItems.push({ filename: label, reason: 'Unsupported or invalid media file' });
            }
          } else if (res.addedCount === 0) {
            skippedItems.push({ filename: driveItem.name, reason: 'Unsupported or invalid media file' });
          }
        } catch (err) {
          if (err instanceof Error && err.message === 'UNAUTHORIZED') {
            sessionExpired = true;
            setToken(null);
            setDriveUser(null);
            setAuthError('Your Google Drive session expired during import. Please sign in again.');
            break;
          }
          skippedItems.push({
            filename: driveItem.name,
            reason: err instanceof Error ? err.message : 'Download or upload failed',
          });
        } finally {
          setImportProgress({ done: i + 1, total: toImport.length });
        }
      }

      if (totalAdded > 0) {
        await onRefresh();
      }
      if (!sessionExpired) {
        setSelectedIds(new Set());
      }
      if (totalAdded > 0 || skippedItems.length > 0) {
        setImportReport({
          added: totalAdded,
          converted: totalConverted,
          trimmed: totalTrimmed,
          skipped: skippedItems,
        });
      }

      if (!sessionExpired) {
        const notes: string[] = [];
        if (totalConverted > 0) {
          notes.push(`${totalConverted} converted from HEIC`);
        }
        if (totalTrimmed > 0) {
          notes.push(`${totalTrimmed} video${totalTrimmed === 1 ? '' : 's'} trimmed to 30s`);
        }
        if (skippedItems.length > 0) {
          notes.push(`${skippedItems.length} skipped`);
        }
        const suffix = notes.length > 0 ? ` (${notes.join(', ')})` : '';
        if (totalAdded > 0) {
          onToast(
            `Imported ${totalAdded} item${totalAdded === 1 ? '' : 's'} from Google Drive${suffix}.`
          );
        } else if (skippedItems.length > 0) {
          onToast(
            `Could not import ${skippedItems.length} selected file${skippedItems.length === 1 ? '' : 's'} from Google Drive.`,
            'error'
          );
        }
      }
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const copySnippet = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('Could not copy to clipboard.', 'error');
    }
  };

  return (
    <div className="space-y-12">
      {/* Optional Google Drive Connection */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
              Google Drive
            </h2>
            <p className="text-sm text-[#a1a1aa] mt-0.5">
              Optional read-only link to browse Drive folders and save photos or videos locally so screens keep running offline.
            </p>
          </div>
          {driveUser && token && (
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs text-[#a1a1aa] truncate max-w-[200px]">
                {driveUser.email || driveUser.displayName}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="h-9 px-3 rounded-lg border border-[#2c2c31] text-xs text-[#d4d4d8] hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            </div>
          )}
        </div>

        {authError && (
          <div className="rounded-lg border border-red-900/60 bg-red-950/35 px-4 py-3 text-sm text-red-200">
            {authError}
          </div>
        )}

        {configLoading ? (
          <div className="rounded-xl border border-[#222226] bg-[#111113] p-8 text-sm text-[#71717a]">
            Checking Google Drive configuration...
          </div>
        ) : !driveClientId ? (
          <div className="rounded-xl border border-[#222226] bg-[#111113] p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-medium text-[#f4f4f5]">
                Configure with your own Google OAuth Client ID
              </h3>
              <p className="text-xs text-[#a1a1aa] leading-relaxed max-w-2xl">
                Folio keeps all credentials out of the public repository. To enable read-only Google Drive imports on your host, supply a Google Cloud OAuth 2.0 Web Client ID at runtime:
              </p>
            </div>

            <ol className="list-decimal list-inside space-y-2 text-xs text-[#d4d4d8] leading-relaxed">
              <li>
                In Google Cloud Console, enable the <span className="text-[#f4f4f5]">Google Drive API</span> and create an <span className="text-[#f4f4f5]">OAuth 2.0 Client ID (Web application)</span>.
              </li>
              <li>
                Add your Folio URL under <span className="text-[#f4f4f5]">Authorized JavaScript origins</span>
                {currentOrigin && (
                  <span className="inline-flex items-center gap-1.5 ml-2 align-middle">
                    <code className="px-2 py-0.5 rounded bg-[#08080a] border border-[#262629] font-[var(--font-mono)] text-[11px] text-[#e5a93b]">
                      {currentOrigin}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copySnippet('origin', currentOrigin)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
                    >
                      {copiedKey === 'origin' ? (
                        <Check className="w-3 h-3 text-[#e5a93b]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedKey === 'origin' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </span>
                )}
                .
              </li>
              <li>
                Paste the Client ID (<code className="font-[var(--font-mono)] text-[#a1a1aa]">*.apps.googleusercontent.com</code>) into <span className="text-[#f4f4f5]">Home Assistant → Folio → Configuration → Google OAuth Client ID</span> (or set <code className="font-[var(--font-mono)] text-[#a1a1aa]">GOOGLE_CLIENT_ID</code> in Docker) and restart Folio.
              </li>
            </ol>

            <p className="text-xs text-[#71717a]">
              Google Drive is completely optional—you can upload photos, videos, and ZIP archives directly in the Galleries tab anytime.
            </p>
          </div>
        ) : !token ? (
          <div className="rounded-xl border border-[#222226] bg-[#111113] p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-lg">
              <h3 className="text-base font-medium text-[#f4f4f5]">
                Link your Google Drive folders
              </h3>
              <p className="text-sm text-[#a1a1aa] leading-relaxed">
                Sign in with Google to browse your folders and import selected photos or videos into any Folio gallery. Access is read-only and stays in memory during your session.
              </p>
            </div>

            <button
              type="button"
              disabled={signingIn}
              onClick={handleSignIn}
              className="gsi-material-button shrink-0"
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg viewBox="0 0 48 48" style={{ display: 'block' }}>
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {signingIn ? 'Connecting...' : 'Sign in with Google'}
                </span>
              </div>
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-[#222226] bg-[#111113] overflow-hidden">
            {/* Folder breadcrumb toolbar */}
            <div className="px-4 py-3 border-b border-[#222226] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 text-xs text-[#a1a1aa]">
                {breadcrumbs.map((bc, idx) => (
                  <React.Fragment key={bc.id}>
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#52525b]" />}
                    <button
                      type="button"
                      onClick={() => setBreadcrumbs((prev) => prev.slice(0, idx + 1))}
                      className={`hover:text-[#f4f4f5] transition-colors cursor-pointer ${
                        idx === breadcrumbs.length - 1 ? 'text-[#f4f4f5] font-medium' : ''
                      }`}
                    >
                      {bc.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {media.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(
                        selectedIds.size === media.length
                          ? new Set()
                          : new Set(media.map((i) => i.id))
                      )
                    }
                    className="text-xs text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
                  >
                    {selectedIds.size === media.length
                      ? 'Clear selection'
                      : `Select all (${media.length})`}
                  </button>
                )}

                <select
                  aria-label="Target gallery for Drive import"
                  value={targetGalleryId}
                  onChange={(e) => setTargetGalleryId(e.target.value)}
                  className="h-8 rounded-md bg-[#18181b] border border-[#2c2c31] px-2.5 text-xs text-[#e4e4e7]"
                >
                  <option value="">All Photos only</option>
                  {galleries.map((g) => (
                    <option key={g.id} value={g.id}>
                      Gallery: {g.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={importing || selectedIds.size === 0}
                  onClick={() => void importSelected()}
                  className="h-8 px-3 rounded-md bg-[#e5a93b] text-[#0b0b0c] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#f0bc5c] disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {importing && importProgress
                      ? `Importing ${importProgress.done}/${importProgress.total}`
                      : `Import (${selectedIds.size})`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void loadFolder(token, currentFolder.id)}
                  aria-label="Refresh Drive folder"
                  className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-[#2c2c31] text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingFolder ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {importReport && (
              <div className="px-4 py-3 border-b border-[#222226] bg-[#0e0e10] space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    {importReport.skipped.length > 0 ? (
                      <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#e5a93b] shrink-0" />
                    )}
                    <span className="text-[#f4f4f5] font-medium">Drive Import Summary</span>
                    <span className="text-[#52525b]" aria-hidden="true">·</span>
                    <span className="font-[var(--font-mono)] text-[#a1a1aa] tabular-nums">
                      {importReport.added} imported
                    </span>
                    {importReport.converted > 0 && (
                      <>
                        <span className="text-[#52525b]" aria-hidden="true">·</span>
                        <span className="font-[var(--font-mono)] text-[#e5a93b] tabular-nums">
                          {importReport.converted} converted from HEIC
                        </span>
                      </>
                    )}
                    {importReport.trimmed > 0 && (
                      <>
                        <span className="text-[#52525b]" aria-hidden="true">·</span>
                        <span className="font-[var(--font-mono)] text-[#a1a1aa] tabular-nums">
                          {importReport.trimmed} trimmed to 30s
                        </span>
                      </>
                    )}
                    {importReport.skipped.length > 0 && (
                      <>
                        <span className="text-[#52525b]" aria-hidden="true">·</span>
                        <span className="font-[var(--font-mono)] text-red-400 tabular-nums">
                          {importReport.skipped.length} skipped
                        </span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setImportReport(null)}
                    aria-label="Dismiss Drive import summary"
                    className="p-1 rounded text-[#71717a] hover:text-[#f4f4f5] cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {importReport.skipped.length > 0 && (
                  <ul className="max-h-40 overflow-y-auto divide-y divide-[#1d1d21] border-t border-[#1d1d21] pt-1">
                    {importReport.skipped.map((entry, idx) => (
                      <li
                        key={`${entry.filename}-${idx}`}
                        className="py-1.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="text-[#e4e4e7] truncate">{entry.filename}</span>
                        <span className="text-red-400/90 shrink-0 text-right">{entry.reason}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="p-4 space-y-5">
              {loadingFolder ? (
                <div className="py-12 text-center text-sm text-[#71717a]">
                  Loading Google Drive folder...
                </div>
              ) : folders.length === 0 && media.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#71717a]">
                  No subfolders, photos, or supported videos found in this Drive folder.
                </div>
              ) : (
                <>
                  {folders.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {folders.map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() =>
                            setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }])
                          }
                          className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#161619] border border-[#262629] hover:border-[#3d3d44] text-left transition-colors cursor-pointer"
                        >
                          <Folder className="w-4 h-4 text-[#e5a93b] shrink-0" />
                          <span className="text-sm text-[#e4e4e7] truncate">{folder.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {media.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      {media.map((item) => {
                        const selected = selectedIds.has(item.id);
                        const video = isDriveVideo(item);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => toggleItem(item.id)}
                            className={`text-left rounded-lg overflow-hidden border transition-colors cursor-pointer ${
                              selected
                                ? 'border-[#e5a93b] bg-[#e5a93b]/10'
                                : 'border-[#262629] bg-[#161619] hover:border-[#3c3c42]'
                            }`}
                          >
                            <div className="relative aspect-[4/3] bg-[#0b0b0c] overflow-hidden">
                              {item.thumbnailLink ? (
                                <img
                                  src={item.thumbnailLink}
                                  alt={item.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[11px] text-[#71717a]">
                                  {video ? 'Video' : 'Image'}
                                </div>
                              )}
                              {video && (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute bottom-2 right-2 h-6 w-6 rounded-full bg-black/70 border border-white/20 text-[#f4f4f5] flex items-center justify-center"
                                >
                                  <Play className="w-3 h-3 fill-current ml-0.5" />
                                </span>
                              )}
                              {selected && (
                                <div className="absolute top-2 right-2 h-5 w-5 rounded bg-[#e5a93b] text-[#0b0b0c] flex items-center justify-center">
                                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                </div>
                              )}
                            </div>
                            <div className="p-2 text-xs text-[#d4d4d8] truncate">{item.name}</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Self-Hosting: Docker & Home Assistant */}
      <section className="space-y-6 pt-8 border-t border-[#222226]">
        <div>
          <h2 className="font-[var(--font-display)] text-lg font-medium text-[#f4f4f5]">
            Docker & Home Assistant Deployment
          </h2>
          <p className="text-sm text-[#a1a1aa] mt-0.5">
            This repository ships with multi-architecture container definitions for x86_64, ARM64, and ARMv7 Raspberry Pi systems, plus Home Assistant add-on manifests.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#222226] bg-[#111113] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[#f4f4f5]">Docker Compose</span>
              <button
                type="button"
                onClick={() => void copySnippet('compose', DOCKER_COMPOSE_SNIPPET)}
                className="inline-flex items-center gap-1.5 text-xs text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
              >
                {copiedKey === 'compose' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#e5a93b]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-3.5 rounded-lg bg-[#08080a] border border-[#1d1d21] font-[var(--font-mono)] text-xs text-[#d4d4d8] overflow-x-auto leading-relaxed">
              {DOCKER_COMPOSE_SNIPPET}
            </pre>
            <p className="text-xs text-[#8e8e96] leading-relaxed">
              All uploaded photos, videos, galleries, schedules, and display settings live in the single mounted <code className="font-[var(--font-mono)] text-[#d4d4d8]">/data</code> volume for effortless backups.
            </p>
          </div>

          <div className="rounded-xl border border-[#222226] bg-[#111113] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[#f4f4f5]">Multi-Arch Build (x86 & Raspberry Pi)</span>
              <button
                type="button"
                onClick={() => void copySnippet('buildx', BUILDX_SNIPPET)}
                className="inline-flex items-center gap-1.5 text-xs text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
              >
                {copiedKey === 'buildx' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#e5a93b]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-3.5 rounded-lg bg-[#08080a] border border-[#1d1d21] font-[var(--font-mono)] text-xs text-[#d4d4d8] overflow-x-auto leading-relaxed">
              {BUILDX_SNIPPET}
            </pre>
            <p className="text-xs text-[#8e8e96] leading-relaxed">
              Pure-JavaScript ZIP extraction, dimension parsing, and EXIF reading eliminate native C++ build steps on ARMv7/ARM64. Home Assistant App Store manifests are included in <code className="font-[var(--font-mono)] text-[#d4d4d8]">repository.yaml</code> and <code className="font-[var(--font-mono)] text-[#d4d4d8]">folio/config.yaml</code>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
