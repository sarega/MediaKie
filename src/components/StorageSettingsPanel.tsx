import {EngineManager} from './engines/EngineManager';
import {ui} from '../i18n';
import React, { useCallback, useEffect, useState } from 'react';
import { ToggleSwitch } from '../ui/ToggleSwitch';

interface StorageSizes {
  projectsBytes: number;
  sharedLibraryBytes: number;
  archivesBytes: number;
  workspaceBytes: number;
  thumbnailsBytes: number;
  sceneAnalysisBytes: number;
  desktopAudioBytes: number;
  previewCacheBytes: number;
  renderScratchBytes: number;
  cacheBytes: number;
}

interface StorageInfo {
  workspaceDir: string;
  dataDir: string;
  projectsDir: string;
  sharedLibraryDir: string;
  cacheDir: string;
  customCacheDir: string;
  projectCount: number;
  sizes: StorageSizes;
}

interface DesktopStorageConfig {
  configDir: string;
  activeWorkspaceDir: string;
  activeCacheDir: string;
  savedWorkspaceDir: string;
  savedCacheDir: string;
  defaultNewWorkspaceDir: string;
  isUsingApplicationSupport: boolean;
  restartPending: boolean;
}

interface FolderInspection {
  normalizedPath: string;
  adjustedFromDataDir: boolean;
  hasExistingWorkspace: boolean;
  existingProjectCount: number;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[idx]}`;
}

function tauriInvoke<T = any>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const invoke = (window as any).__TAURI_INTERNALS__?.invoke;
  if (typeof invoke !== 'function') {
    return Promise.reject(new Error('Desktop storage commands are only available in the desktop app.'));
  }
  return invoke(cmd, args);
}

export function StorageSettingsPanel() {
  const isDesktop = Boolean(
    (window as any).__MEDIAKIE_DESKTOP__ &&
      typeof (window as any).__TAURI_INTERNALS__?.invoke === 'function',
  );

  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [desktopCfg, setDesktopCfg] = useState<DesktopStorageConfig | null>(null);
  const [workspaceInput, setWorkspaceInput] = useState('');
  const [cacheInput, setCacheInput] = useState('');
  const [copyExisting, setCopyExisting] = useState(true);
  const [inspection, setInspection] = useState<FolderInspection | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [infoRes, cfgRes] = await Promise.all([
        fetch('/api/storage/info', { cache: 'no-store' }).then(async (r) => {
          const data = await r.json();
          if (!r.ok) throw new Error(data.error || 'Failed to read storage info');
          return data as StorageInfo;
        }),
        isDesktop ? tauriInvoke<DesktopStorageConfig>('get_storage_config') : Promise.resolve(null),
      ]);
      setInfo(infoRes);
      if (cfgRes) {
        setDesktopCfg(cfgRes);
        setWorkspaceInput(cfgRes.savedWorkspaceDir || cfgRes.activeWorkspaceDir);
        setCacheInput(cfgRes.savedCacheDir || '');
      } else {
        setWorkspaceInput(infoRes.workspaceDir);
        setCacheInput(infoRes.customCacheDir || '');
      }
    } catch (e: any) {
      setError(e?.message || ui('Unable to load storage settings.'));
    } finally {
      setLoading(false);
    }
  }, [isDesktop]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!isDesktop || !workspaceInput.trim()) {
      setInspection(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      tauriInvoke<FolderInspection>('inspect_workspace_folder', { path: workspaceInput.trim() })
        .then((result) => {
          if (!cancelled) setInspection(result);
        })
        .catch(() => {
          if (!cancelled) setInspection(null);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isDesktop, workspaceInput]);

  const activeWorkspace = desktopCfg?.activeWorkspaceDir || info?.workspaceDir || '';
  const activeCache = desktopCfg?.activeCacheDir || info?.customCacheDir || '';
  const effectiveWorkspace = inspection?.normalizedPath || workspaceInput.trim();
  const workspaceChanged = Boolean(effectiveWorkspace && effectiveWorkspace !== activeWorkspace);
  const cacheChanged = cacheInput.trim() !== activeCache;
  const hasPendingChanges = workspaceChanged || cacheChanged;
  const targetHasExisting = Boolean(workspaceChanged && inspection?.hasExistingWorkspace);

  async function browseFolder(target: 'workspace' | 'cache') {
    setError('');
    setNotice('');
    try {
      const currentPath =
        target === 'workspace'
          ? workspaceInput.trim() || desktopCfg?.defaultNewWorkspaceDir || ''
          : cacheInput.trim() || activeCache || activeWorkspace;
      const picked = await tauriInvoke<string | null>('pick_folder', {
        title:
          target === 'workspace'
            ? 'Choose Workspace Folder (Projects & Library)'
            : 'Choose Cache & Render Scratch Folder',
        defaultPath: currentPath || null,
      });
      if (!picked) return;
      if (target === 'workspace') {
        const inspected = await tauriInvoke<FolderInspection>('inspect_workspace_folder', {
          path: picked,
        }).catch(() => null);
        setWorkspaceInput(inspected?.normalizedPath || picked);
        setInspection(inspected);
      } else {
        setCacheInput(picked);
      }
    } catch (e: any) {
      setError(e?.message || ui('Could not open folder picker.'));
    }
  }

  async function openInFinder(folderPath: string) {
    setError('');
    try {
      await tauriInvoke('open_folder', { path: folderPath });
    } catch (e: any) {
      setError(e?.message || ui('Could not open folder.'));
    }
  }

  async function handleClearCache() {
    setClearing(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/storage/clear-cache', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to clear cache');
      if (data.info) setInfo(data.info);
      setNotice(
        data.freedBytes > 0
          ? ui('Cleared {0} of cache. Projects and media library were not touched.', formatBytes(data.freedBytes))
          : ui('Cache is already clean.'),
      );
    } catch (e: any) {
      setError(e?.message || ui('Failed to clear cache.'));
    } finally {
      setClearing(false);
    }
  }

  async function applyChanges(restartAfter: boolean) {
    if (!isDesktop) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await tauriInvoke<{
        ok: boolean;
        workspaceDir: string;
        cacheDir: string;
        copiedProjects: boolean;
        copiedSettings: boolean;
        filesCopied: number;
        bytesCopied: number;
        restartRequired: boolean;
      }>('save_storage_config', {
        workspaceDir: effectiveWorkspace,
        cacheDir: cacheInput.trim() || null,
        copyExisting: targetHasExisting ? false : copyExisting,
      });

      const refreshed = await tauriInvoke<DesktopStorageConfig>('get_storage_config');
      setDesktopCfg(refreshed);
      setWorkspaceInput(result.workspaceDir);
      setCacheInput(result.cacheDir);

      if (restartAfter && result.restartRequired) {
        setNotice(ui('Saved storage paths. Restarting Kai Media Studio…'));
        await tauriInvoke('restart_app');
        return;
      }

      const parts: string[] = [ui('Storage paths saved.')];
      if (result.copiedProjects) {
        parts.push(
          ui('Copied {0} files ({1}) to the new folder (original files kept intact).',result.filesCopied,formatBytes(result.bytesCopied)),
        );
      } else if (result.copiedSettings) {
        parts.push(ui('Carried over saved provider keys and LLM settings.'));
      }
      if (result.restartRequired) {
        parts.push(ui('Restart the app to start using the new folder.'));
      }
      setNotice(parts.join(' '));
    } catch (e: any) {
      setError(typeof e === 'string' ? e : e?.message || ui('Failed to save storage paths.'));
    } finally {
      setSaving(false);
    }
  }

  async function restartNow() {
    setError('');
    try {
      await tauriInvoke('restart_app');
    } catch (e: any) {
      setError(typeof e === 'string' ? e : e?.message || ui('Failed to restart app.'));
    }
  }

  const field =
    'w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs font-mono text-neutral-100';

  if (loading) {
    return <p className="text-sm text-neutral-400">{ui('Inspecting workspace and cache folders…')}</p>;
  }

  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200">
          {ui(error)}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200">
          {ui(notice)}
        </div>
      )}

      <EngineManager/>

      {isDesktop && desktopCfg?.restartPending && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-500/40 bg-violet-950/30 px-4 py-3 text-xs text-violet-100">
          <div>
            <p className="font-semibold">{ui('New storage path saved — restart required')}</p>
            <p className="text-violet-300/90 mt-0.5">
              {ui('Next launch will open')} <span className="font-mono">{desktopCfg.savedWorkspaceDir}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void restartNow()}
            className="rounded-lg bg-violet-600 px-3 py-1.5 font-medium text-white hover:bg-violet-500"
          >
            {ui('Restart App Now')}
          </button>
        </div>
      )}

      {isDesktop && desktopCfg?.isUsingApplicationSupport && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 px-4 py-3 text-xs text-amber-200">
          <p className="font-semibold">{ui('Currently saving inside macOS Application Support')}</p>
          <p className="mt-1 text-amber-200/80">
            {ui('Pick any normal folder (such as')} <span className="font-mono">{desktopCfg.defaultNewWorkspaceDir}</span> {ui('or an external SSD) below so your projects are easy to browse, back up, and move between Macs.')}
          </p>
        </div>
      )}

      {/* Workspace Folder Section */}
      <section className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-[1_1_220px]">
            <h3 className="font-semibold text-sm text-neutral-100">
              {ui('Workspace Folder (Projects & Shared Library)')}
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              {ui('Stores all projects, timelines, imported & generated media, and provider settings inside')}{' '}
              <span className="font-mono text-neutral-300">data/</span>.
            </p>
          </div>
          {info && (
            <div className="text-right text-xs text-neutral-300">
              <div className="font-semibold">{formatBytes(info.sizes.workspaceBytes)}</div>
              <div className="text-[11px] text-neutral-400">
                {info.projectCount} {info.projectCount === 1 ? ui('project') : ui('projects')}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            aria-label={ui('Workspace folder path')}
            className={`${field} flex-[1_1_240px] min-w-0 max-w-full`}
            value={workspaceInput}
            readOnly={!isDesktop}
            onChange={(e) => setWorkspaceInput(e.target.value)}
            placeholder="/Users/you/Movies/Kai Media Studio"
          />
          {isDesktop && (
            <>
              <button
                type="button"
                onClick={() => void browseFolder('workspace')}
                className="rounded-lg border border-violet-500/50 bg-violet-500/15 px-3 py-2 text-xs font-medium text-violet-100 hover:bg-violet-500/25"
              >
                {ui('Browse…')}
              </button>
              <button
                type="button"
                onClick={() => void openInFinder(activeWorkspace)}
                className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-800"
              >
                {ui('Open in Finder')}
              </button>
            </>
          )}
        </div>

        {isDesktop && desktopCfg && workspaceInput.trim() !== desktopCfg.defaultNewWorkspaceDir && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-400">
            <span>{ui('Quick preset:')}</span>
            <button
              type="button"
              onClick={() => setWorkspaceInput(desktopCfg.defaultNewWorkspaceDir)}
              className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 text-neutral-200 hover:border-neutral-500"
            >
              {ui('Use')} {desktopCfg.defaultNewWorkspaceDir}
            </button>
          </div>
        )}

        {inspection?.adjustedFromDataDir && (
          <p className="text-xs text-sky-300">
            {ui('Detected inner')} <span className="font-mono">data/</span> {ui('folder — will use parent workspace')}{' '}
            <span className="font-mono">{inspection.normalizedPath}</span> {ui('automatically.')}
          </p>
        )}

        {targetHasExisting && (
          <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
            {ui('Existing Kai Media Studio workspace detected (')}{inspection?.existingProjectCount}{' '}
            {inspection?.existingProjectCount === 1 ? ui('project') : ui('projects')}{ui(') — will open it directly without overwriting anything.')}
          </div>
        )}

        {isDesktop && workspaceChanged && !targetHasExisting && (
          <div className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-neutral-100">
                {ui('Copy existing projects & library to new folder')}
              </span>
              <ToggleSwitch
                label={ui('Copy existing projects and library to new folder')}
                checked={copyExisting}
                onChange={setCopyExisting}
              />
            </div>
            <p className="text-[11px] text-neutral-400">
              {copyExisting
                ? ui('ON: Copies projects, shared library, archives, and settings into the new folder (skips caches). Your original folder stays intact as a backup.')
                : ui('OFF: Starts fresh in the new folder and only carries over your saved provider keys & LLM settings.')}
            </p>
          </div>
        )}

        {info && (
          <div className="grid sm:grid-cols-3 gap-2 pt-1 text-[11px] text-neutral-400">
            <div className="rounded-lg bg-neutral-900/80 px-3 py-2">
              <div className="text-neutral-500">{ui('Projects')}</div>
              <div className="text-neutral-200 font-medium mt-0.5">{formatBytes(info.sizes.projectsBytes)}</div>
            </div>
            <div className="rounded-lg bg-neutral-900/80 px-3 py-2">
              <div className="text-neutral-500">{ui('Shared Library')}</div>
              <div className="text-neutral-200 font-medium mt-0.5">{formatBytes(info.sizes.sharedLibraryBytes)}</div>
            </div>
            <div className="rounded-lg bg-neutral-900/80 px-3 py-2">
              <div className="text-neutral-500">{ui('Archives')}</div>
              <div className="text-neutral-200 font-medium mt-0.5">{formatBytes(info.sizes.archivesBytes)}</div>
            </div>
          </div>
        )}
      </section>

      {/* Cache & Scratch Folder Section */}
      <section className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-[1_1_220px]">
            <h3 className="font-semibold text-sm text-neutral-100">
              {ui('Cache & Render Scratch Folder')}
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              {ui('Thumbnails, decoded timeline audio, rendered previews, and temporary render scratch. Safe to move to a fast SSD or clear anytime.')}
            </p>
          </div>
          {info && (
            <div className="text-right text-xs text-neutral-300">
              <div className="font-semibold">{formatBytes(info.sizes.cacheBytes)}</div>
              <div className="text-[11px] text-neutral-400">{ui('Total cache')}</div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            aria-label={ui('Cache folder path')}
            className={`${field} flex-[1_1_240px] min-w-0 max-w-full`}
            value={cacheInput}
            readOnly={!isDesktop}
            onChange={(e) => setCacheInput(e.target.value)}
            placeholder={ui('Default (inside Workspace: {0})', activeWorkspace || 'workspace')}
          />
          {isDesktop && (
            <>
              <button
                type="button"
                onClick={() => void browseFolder('cache')}
                className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 hover:bg-neutral-800"
              >
                {ui('Browse…')}
              </button>
              {cacheInput.trim() && (
                <button
                  type="button"
                  onClick={() => setCacheInput('')}
                  className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-300 hover:bg-neutral-800"
                >
                  {ui('Use Workspace')}
                </button>
              )}
              <button
                type="button"
                onClick={() => void openInFinder(activeCache || info?.cacheDir || activeWorkspace)}
                className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-800"
              >
                {ui('Open in Finder')}
              </button>
            </>
          )}
        </div>

        {info && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap gap-3 text-[11px] text-neutral-400">
              <span>{ui('Thumbnails:')} <strong className="text-neutral-200">{formatBytes(info.sizes.thumbnailsBytes)}</strong></span>
              <span>{ui('Audio:')} <strong className="text-neutral-200">{formatBytes(info.sizes.desktopAudioBytes)}</strong></span>
              <span>{ui('Previews:')} <strong className="text-neutral-200">{formatBytes(info.sizes.previewCacheBytes)}</strong></span>
              <span>{ui('Scratch:')} <strong className="text-neutral-200">{formatBytes(info.sizes.renderScratchBytes)}</strong></span>
            </div>
            <button
              type="button"
              disabled={clearing}
              onClick={() => void handleClearCache()}
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
            >
              {clearing ? ui('Clearing…') : ui('Clear Cache')}
            </button>
          </div>
        )}
      </section>

      {/* Apply / Save Controls (Desktop) */}
      {isDesktop ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-neutral-900/60 px-4 py-3">
          <div className="text-xs text-neutral-400">
            {hasPendingChanges
              ? ui('Save your new folder paths and restart Kai Media Studio to switch immediately.')
              : ui('All storage paths are active and up to date.')}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!hasPendingChanges || saving}
              onClick={() => void applyChanges(false)}
              className="rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-800 disabled:opacity-40"
            >
              {saving ? ui('Applying…') : ui('Save Only')}
            </button>
            <button
              type="button"
              disabled={!hasPendingChanges || saving}
              onClick={() => void applyChanges(true)}
              className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40"
            >
              {saving ? (copyExisting && workspaceChanged && !targetHasExisting ? ui('Copying & Saving…') : ui('Saving…')) : ui('Apply & Restart App')}
            </button>
          </div>
        </section>
      ) : (
        <p className="text-xs text-neutral-400">
          {ui('Running in web/browser mode. Open the Kai Media Studio desktop app to pick folders visually, or set')} <span className="font-mono">MEDIAKIE_CACHE_DIR</span> {ui('when starting the server.')}
        </p>
      )}

      {/* Moving Between Macs Tip */}
      <section className="rounded-xl border border-neutral-800/80 bg-neutral-950/30 px-4 py-3 text-xs text-neutral-400 space-y-1">
        <p className="font-medium text-neutral-300">{ui('Moving projects between Macs')}</p>
        <p>
          {ui('Put your Workspace Folder on an external SSD (or copy the folder over AirDrop/network), then point')} <strong className="text-neutral-200">{ui('Settings → Storage & Paths')}</strong> {ui('to that folder on the other Mac. Kai Media Studio opens existing workspaces directly without copying into Application Support.')}
        </p>
      </section>
    </div>
  );
}
