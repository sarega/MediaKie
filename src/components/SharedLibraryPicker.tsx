import {useAgentTools} from './agent/agentBridge';
import {ui,uiDate} from '../i18n';
import {LibraryFeedback} from '../ui/LibraryFeedback';
import {notifyLibraryChanged, useLibraryRevision} from '../lib/libraryEvents';
import {confirmLibraryDelete, deleteLibraryAssets, deletionStatus} from '../ui/libraryDelete';
import type {GenerationLog} from '../types';
import {sortAssets, matchesAsset, inProject as isInProject, librarySortOptions, type LibrarySort} from '../models/librarySort';
import {workspaceDialog} from '../ui/workspaceDialog';
import {useHiddenAssets} from '../ui/useHiddenAssets';
import {RevealInFinder} from './RevealInFinder';
import React, { useEffect, useState, useRef } from 'react';
import { Check, Maximize2, Plus, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import {
  ASSET_ROLES,
  type ProductionLibrary,
  type SharedLibrary,
  type SharedAsset,
} from '../models/assets';
import { MediaThumbnail } from './MediaThumbnail';
import { SelectionToggle, ToggleSwitch } from '../ui/ToggleSwitch';
import { AssetPreviewModal } from './AssetPreviewModal';

type UnusedSharedAsset = SharedAsset & { sizeBytes: number; fileExists: boolean };
type UnusedSharedReport = {
  scannedAt: string;
  activeProjectCount: number;
  activeProjects: { id: string; name: string }[];
  totalSharedCount: number;
  inUseCount: number;
  unusedCount: number;
  totalUnusedBytes: number;
  orphanFilesCount: number;
  orphanFilesBytes: number;
  unused: UnusedSharedAsset[];
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

type GridDensity = 'large' | 'medium' | 'compact';

const KIND_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
  { id: 'archive', label: '3D' },
] as const;

const GRID_CLASSES: Record<GridDensity, string> = {
  large: 'grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3',
  medium: 'grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
  compact: 'grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
};

export function SharedLibraryPicker({
  projectId,
  onAttached,
  onHistoryChanged,
  onClose,
  inline = false,
  density = 'medium',
  attachedIds,
}: {
  projectId: string;
  onAttached?: (data: ProductionLibrary) => void;
  onHistoryChanged?: (logs:GenerationLog[],changedIds:string[])=>void;
  onClose?: () => void;
  inline?: boolean;
  density?: GridDensity;
  attachedIds?: string[];
}) {
  const revision=useLibraryRevision();
  const loading=useRef(0);
  const [data, setData] = useState<SharedLibrary>();
  const [localAttachedIds, setLocalAttachedIds] = useState<Set<string>>(
    () => new Set(attachedIds || []),
  );
  const [sort, setSort] = useState<LibrarySort>('newest');
  const [query, setQuery] = useState('');
  const visibility=useHiddenAssets('shared');
  const [kind, setKind] = useState('all');
  const [role, setRole] = useState('all');
  const [origin, setOrigin] = useState('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [detail, setDetail] = useState<SharedAsset | null>(null);
  const [name, setName] = useState('');
  const [editRole, setEditRole] = useState<SharedAsset['role']>('other');
  const [tags, setTags] = useState('');
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleanupScanning, setCleanupScanning] = useState(false);
  const [cleanupDeleting, setCleanupDeleting] = useState(false);
  const [cleanupReport, setCleanupReport] = useState<UnusedSharedReport | null>(null);
  const [cleanupSelected, setCleanupSelected] = useState<string[]>([]);
  const [cleanupIncludeOrphans, setCleanupIncludeOrphans] = useState(true);

  useEffect(() => {
    if (attachedIds) setLocalAttachedIds(new Set(attachedIds));
  }, [attachedIds?.join(',')]);

  const open = (asset: SharedAsset) => {
    setDetail(asset);
    setName(asset.name);
    setEditRole(asset.role);
    setTags(asset.tags.join(', '));
  };

  const request = async (url: string, options?: RequestInit) => {
    const res = await fetch(url, options);
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Shared Library request failed');
    return json;
  };

  const load = async () => {
    const token=++loading.current;
    setBusy(true);
    setError('');
    try {
      const shared:SharedLibrary = await request('/api/shared-library');
      if(token!==loading.current)return;
      setData(shared);
      if (shared.usageIncomplete) {
        setOrigin(value=>value===':unassigned'?'all':value);
        setCleanupReport(null);
        setCleanupOpen(false);
      }
      const visible=new Set(shared.assets.map(asset=>asset.id));
      setSelected(ids=>ids.filter(id=>visible.has(id)));
      setDetail(asset=>asset&&visible.has(asset.id)?asset:null);
      if (!attachedIds) {
        const prod:ProductionLibrary=await request('/api/projects/'+encodeURIComponent(projectId)+'/production');
        if(token===loading.current)setLocalAttachedIds(new Set(prod.assets.map(a=>a.globalAssetId||a.id)));
      }
    } catch (error: any) {
      if(token===loading.current)setError(error.message);
    } finally {
      if(token===loading.current)setBusy(false);
    }
  };

  useEffect(()=>{if(!inline)dialog.current?.showModal();},[inline]);
  useEffect(() => {
    void load();
    return ()=>{++loading.current;};
  }, [projectId, revision]);

  const attach = async (ids: string[]) => {
    if (!ids.length) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const next: ProductionLibrary = await request(
        '/api/projects/' + encodeURIComponent(projectId) + '/assets/attach-shared',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assetIds: ids }),
        },
      );
      setSelected([]);
      setLocalAttachedIds((current) => {
        const merged = new Set(current);
        ids.forEach((id) => merged.add(id));
        return merged;
      });
      setStatus(ids.length + ' asset(s) available in this project.');
      notifyLibraryChanged(projectId);
      onAttached?.(next);
    } catch (error: any) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const importFiles = async (input: FileList | null) => {
    if (!input || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const base = '/api/projects/' + encodeURIComponent(projectId);
      let current = await request(base + '/production');
      for (const file of Array.from(input)) {
        if (!file.size || file.size > 250 * 1024 * 1024)
          throw new Error(file.name + ': file must be between 1 byte and 250 MB');
        const formats: Record<string, string> = {
          png: 'image/png',
          jpg: 'image/jpeg',
          jpeg: 'image/jpeg',
          webp: 'image/webp',
          gif: 'image/gif',
          mp4: 'video/mp4',
          mov: 'video/quicktime',
          webm: 'video/webm',
          mp3: 'audio/mpeg',
          wav: 'audio/wav',
          ogg: 'audio/ogg',
          flac: 'audio/flac',
          m4a: 'audio/mp4',
        };
        const mime = formats[file.name.split('.').pop()?.toLowerCase() || ''] || file.type;
        current = await request(base + '/assets/import', {
          method: 'POST',
          headers: {
            'Content-Type': mime,
            'X-File-Name': encodeURIComponent(file.name),
            'X-Library-Revision': String(current.revision),
          },
          body: file,
        });
        onAttached?.(current);
      }
      setData(await request('/api/shared-library'));
      setStatus('Imported media into project and Shared Library');
      notifyLibraryChanged(projectId);
    } catch (error: any) {
      setError(error.message);
    } finally {
      setBusy(false);
      if (files.current) files.current.value = '';
    }
  };

  const saveDetail = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!detail || busy) return;
    setBusy(true);
    setError('');
    try {
      const next: SharedAsset = await request('/api/shared-library/' + detail.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          role: editRole,
          tags: tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      setData((current) =>
        current
          ? {
              ...current,
              assets: current.assets.map((a) =>
                a.id === next.id ? { ...next, originProjectName: a.originProjectName } : a,
              ),
            }
          : current,
      );
      setDetail(null);
      setStatus('Shared asset details saved');
      notifyLibraryChanged(projectId);
    } catch (error: any) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const removeMasters=async(ids:string[])=>{
    if(!data||data.usageIncomplete||!ids.length||busy)return;
    const masters=data.assets.filter(asset=>ids.includes(asset.id));
    if(masters.some(a=>data.memberships?.[a.id]?.length || isInProject(a,projectId,localAttachedIds))){
      setDetail(null);
      setError(ui('Media is still in a project. Remove it from all projects first.'));
      return;
    }
    const scope=await confirmLibraryDelete('shared',masters.map(a=>a.name));
    if(!scope)return;
    ++loading.current;
    setBusy(true);setError('');setStatus('');
    try {
      const next=await deleteLibraryAssets(projectId,'shared',ids,scope,undefined,masters);
      onHistoryChanged?.(next.logs,next.changedLogIds);
      onAttached?.(next);
      setData(current=>current&&{...current,assets:current.assets.filter(a=>!ids.includes(a.id))});
      setSelected(current=>current.filter(id=>!ids.includes(id)));
      setDetail(null);
      setStatus(deletionStatus(next));
      notifyLibraryChanged(projectId);
    }catch(e:any){setError(e.message);}finally{setBusy(false);}
  };

  const scanUnused = async (keepStatus = false) => {
    if (data?.usageIncomplete) return;
    setCleanupReport(null);
    setCleanupOpen(true);
    setCleanupScanning(true);
    setError('');
    if (!keepStatus) setStatus('');
    try {
      const report: UnusedSharedReport = await request('/api/shared-library/unused');
      setCleanupReport(report);
      setCleanupSelected(report.unused.map((a) => a.id));
      setCleanupIncludeOrphans(report.orphanFilesCount > 0);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCleanupScanning(false);
    }
  };

  const cleanupSelectedBytes = (cleanupReport?.unused || [])
    .filter((a) => cleanupSelected.includes(a.id))
    .reduce((sum, a) => sum + (a.sizeBytes || 0), 0)
    + (cleanupIncludeOrphans ? cleanupReport?.orphanFilesBytes || 0 : 0);

  const runCleanup = async () => {
    if (data?.usageIncomplete || !cleanupReport) return;
    const includeOrphans = cleanupIncludeOrphans && cleanupReport.orphanFilesCount > 0;
    if (!cleanupSelected.length && !includeOrphans) return;
    const parts: string[] = [];
    if (cleanupSelected.length) parts.push(cleanupSelected.length===1?ui('1 unused shared asset'):ui('{0} unused shared assets',cleanupSelected.length));
    if (includeOrphans) parts.push(cleanupReport.orphanFilesCount===1?ui('1 stray media file'):ui('{0} stray media files',cleanupReport.orphanFilesCount));
    const confirmed = await workspaceDialog(
      'Delete unused shared assets?',
      ui('Permanently remove {0} ({1}) from Shared Asset Library? Assets used by any currently active project are protected and will not be touched.',parts.join(' '+ui('and')+' '),formatBytes(cleanupSelectedBytes)),
      'Delete permanently',
    );
    if (!confirmed) return;
    setCleanupDeleting(true);
    setError('');
    try {
      const result = await request('/api/shared-library/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetIds: cleanupSelected,
          includeOrphanFiles: includeOrphans,
        }),
      });
      const removedTotal = (result.removedCount || 0) + (result.removedOrphanFilesCount || 0);
      const skippedNote = result.skippedInUseIds?.length
        ? ` (${result.skippedInUseIds.length} skipped because they are now in use)`
        : '';
      setStatus(
        `Cleaned up ${removedTotal} unused item${removedTotal === 1 ? '' : 's'} · freed ${formatBytes(result.freedBytes || 0)}${skippedNote}.`,
      );
      setSelected((ids) => ids.filter((id) => !(result.removedIds || []).includes(id)));
      notifyLibraryChanged(projectId);
      await scanUnused(true);
    } catch (e: any) {
      setCleanupReport(null);
      setError(e.message);
    } finally {
      setCleanupDeleting(false);
    }
  };
  const projects = data?.projects?.map(p=>[p.id,p.name] as const) ??
    [...new Map((data?.assets || []).map(a=>[a.originProjectId,a.originProjectName]))];
  const matches = sortAssets<SharedAsset>((data?.assets || []).filter(
    (a) => visibility.matches(a.id) &&
      (kind === 'all' || a.kind === kind) &&
      (role === 'all' || a.role === role) &&
      (origin === 'all' || (data?.memberships
        ? origin===':unassigned' ? !data.memberships[a.id]?.length : data.memberships[a.id]?.includes(origin)
        : a.originProjectId === origin)) &&
      matchesAsset(a, query),
  ), sort);

  const button =
    'inline-flex items-center gap-1.5 rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-800 disabled:opacity-40';
  const selectStyle =
    'rounded-lg border border-neutral-700/80 bg-neutral-900/90 px-2.5 py-2 text-xs text-neutral-200 focus:border-violet-500 focus:outline-none';

  const technical = (asset: SharedAsset) =>
    [
      asset.metadata?.mimeType,
      asset.metadata?.bytes != null ? `${(asset.metadata.bytes / 1024 / 1024).toFixed(2)} MB` : null,
      asset.metadata?.width && asset.metadata?.height
        ? `${asset.metadata.width} × ${asset.metadata.height}`
        : null,
      asset.metadata?.duration != null ? `${asset.metadata.duration.toFixed(2)} s` : null,
    ]
      .filter(Boolean)
      .join(' · ');

  useAgentTools(inline?{
    blocked:busy,revision:[data,selected,query],priority:2,label:ui('Shared Library'),
    summary:ui('{0} assets · {1} selected',matches.length,selected.length),
    actions:{
      search:value=>setQuery(String(value)),
      ...(query&&{clearSearch:()=>setQuery('')}),
      ...(selected.length>0&&{clearSelection:()=>setSelected([])}),
    },
  }:undefined);
  const content = (
    <div
      className={`space-y-4 rounded-2xl transition-colors ${
        dragActive ? 'bg-violet-500/5 ring-2 ring-violet-500/60 p-2 -m-2' : ''
      }`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={(e) => {
        setDragActive(false);
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          void importFiles(e.dataTransfer.files);
        }
      }}
    >
      <header className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h2 className="text-base font-semibold text-neutral-100">{ui('Shared Asset Library')}</h2>
          <p className="text-xs text-neutral-400">
            {ui('Browse every project. Add assets to this project\'s working bin without modifying original media.')}
          </p>
        </div>
        <input
          ref={files}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/quicktime,video/webm,audio/mpeg,audio/wav,audio/ogg,audio/flac,audio/mp4"
          className="hidden"
          onChange={(e) => void importFiles(e.target.files)}
        />
        <button
          type="button"
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-40"
          onClick={() => files.current?.click()}
        >
          <Upload size={14} />
          {ui('Import from Finder')}
        </button>
        <button type="button" className={button} aria-pressed={visibility.showing} onClick={()=>{setSelected([]);visibility.setShowing(!visibility.showing);}}>{visibility.showing?ui('Back to assets'):ui('Hidden assets')}</button>
        <button
          type="button"
          data-testid="shared-cleanup-scan-btn"
          disabled={busy || data?.usageIncomplete || cleanupScanning || cleanupDeleting}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
          onClick={() => void scanUnused()}
        >
          <Trash2 size={13} />
          {cleanupScanning ? ui('Scanning…') : ui('Cleanup Unused')}
        </button>
        <button type="button" disabled={busy} className={button} onClick={() => void load()}>
          <RefreshCw size={13} />
          {ui('Refresh')}
        </button>
        {onClose && (
          <button type="button" className={button} disabled={busy} onClick={onClose}>
            {ui('Close')}
          </button>
        )}
      </header>

      {data?.usageIncomplete && <p role="alert" className="rounded-lg bg-amber-950/60 p-3 text-xs text-amber-200">
        {ui('Usage check incomplete. Check project files and refresh. Cleanup and deletion are disabled.')}
      </p>}
      {cleanupOpen && !data?.usageIncomplete && (
        <section
          data-testid="shared-cleanup-panel"
          aria-label={ui('Unused shared assets cleanup')}
          className="space-y-3 rounded-xl border border-amber-500/35 bg-neutral-900/90 p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-amber-200">{ui('Unused Shared Assets Cleanup')}</h3>
              <p className="mt-0.5 text-xs text-neutral-400">
                {ui('Scans Shared Asset Library against currently available projects only (archived projects are excluded). Assets referenced by any active project are protected and never deleted.')}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={cleanupScanning || cleanupDeleting}
                className={button}
                onClick={() => void scanUnused()}
              >
                <RefreshCw size={12} />
                {cleanupScanning ? ui('Scanning…') : ui('Rescan')}
              </button>
              <button
                type="button"
                disabled={cleanupDeleting}
                className={button}
                aria-label={ui('Close cleanup panel')}
                onClick={() => setCleanupOpen(false)}
              >
                <X size={13} />
                {ui('Close')}
              </button>
            </div>
          </div>

          {cleanupScanning && !cleanupReport ? (
            <p className="py-4 text-center text-xs text-neutral-400">
              {ui('Scanning active projects and shared media…')}
            </p>
          ) : cleanupReport ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md border border-neutral-700/80 bg-neutral-950/70 px-2.5 py-1 text-neutral-300">
                  {ui('Active projects:')} <strong className="text-neutral-100">{cleanupReport.activeProjectCount}</strong>
                </span>
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-200">
                  {ui('Protected (in use):')} <strong>{cleanupReport.inUseCount}</strong>
                </span>
                <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-200">
                  {ui('Unused:')} <strong>{cleanupReport.unusedCount}</strong> ({formatBytes(cleanupReport.totalUnusedBytes)})
                </span>
                {cleanupReport.orphanFilesCount > 0 && (
                  <span className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-200">
                    {ui('Stray media files:')} <strong>{cleanupReport.orphanFilesCount}</strong> ({formatBytes(cleanupReport.orphanFilesBytes)})
                  </span>
                )}
              </div>

              {cleanupReport.unusedCount === 0 && cleanupReport.orphanFilesCount === 0 ? (
                <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  {ui('All shared assets are currently used by active projects. Nothing to clean up.')}
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-950/60 p-2.5 text-xs">
                    <button
                      type="button"
                      disabled={cleanupDeleting || !cleanupReport.unused.length}
                      className={button}
                      onClick={() => setCleanupSelected(cleanupReport.unused.map((a) => a.id))}
                    >
                      {ui('Select all (')}{cleanupReport.unused.length})
                    </button>
                    <button
                      type="button"
                      disabled={cleanupDeleting || !cleanupSelected.length}
                      className={button}
                      onClick={() => setCleanupSelected([])}
                    >
                      {ui('Clear')}
                    </button>
                    {cleanupReport.orphanFilesCount > 0 && (
                      <div className="ml-1 flex items-center gap-2">
                        <span className="text-neutral-300">
                          {ui('Include')} {cleanupReport.orphanFilesCount} {cleanupReport.orphanFilesCount===1?ui('stray file'):ui('stray files')}
                        </span>
                        <ToggleSwitch
                          checked={cleanupIncludeOrphans}
                          onChange={setCleanupIncludeOrphans}
                          disabled={cleanupDeleting}
                          label={cleanupReport.orphanFilesCount === 1 ? ui('Include {0} stray file',1) : ui('Include {0} stray files',cleanupReport.orphanFilesCount)}
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      data-testid="shared-cleanup-delete-btn"
                      disabled={
                        cleanupDeleting ||
                        cleanupScanning ||
                        (!cleanupSelected.length && !(cleanupIncludeOrphans && cleanupReport.orphanFilesCount > 0))
                      }
                      onClick={() => void runCleanup()}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-red-500/50 bg-red-600/80 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40"
                    >
                      <Trash2 size={13} />
                      {cleanupDeleting
                        ? ui('Deleting…')
                        : ui('Delete selected ({0}{1} · {2})', cleanupSelected.length, cleanupIncludeOrphans && cleanupReport.orphanFilesCount > 0 ? ` + ${cleanupReport.orphanFilesCount} stray` : '', formatBytes(cleanupSelectedBytes))}
                    </button>
                  </div>

                  {cleanupReport.unused.length > 0 && (
                    <ul className="studio-scroll max-h-72 space-y-1.5 overflow-y-auto pr-1">
                      {cleanupReport.unused.map((asset) => {
                        const checked = cleanupSelected.includes(asset.id);
                        return (
                          <li
                            key={asset.id}
                            className={`flex items-center gap-2.5 rounded-lg border p-2 text-xs transition-colors ${
                              checked
                                ? 'border-amber-500/40 bg-amber-500/5'
                                : 'border-neutral-800 bg-neutral-950/60'
                            }`}
                          >
                            <SelectionToggle
                              checked={checked}
                              disabled={cleanupDeleting}
                              label={ui('Select unused asset {0}', asset.name)}
                              onChange={(next) =>
                                setCleanupSelected((ids) =>
                                  next ? [...ids, asset.id] : ids.filter((id) => id !== asset.id),
                                )
                              }
                            />
                            <button
                              type="button"
                              onClick={() => open(asset)}
                              className="shrink-0 overflow-hidden rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400"
                              aria-label={ui('Preview {0}', asset.name)}
                            >
                              <MediaThumbnail
                                url={asset.url}
                                type={asset.kind}
                                alt={asset.name}
                                duration={asset.metadata?.duration}
                                className="h-11 w-16 object-cover"
                              />
                            </button>
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium text-neutral-100" title={asset.name}>
                                {asset.name}
                              </p>
                              <p className="truncate text-[11px] text-neutral-400">
                                {asset.kind} {ui('· Origin:')} {asset.originProjectName}
                              </p>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] tabular-nums text-neutral-300">
                              {asset.fileExists ? formatBytes(asset.sizeBytes) : ui('Missing file')}
                            </span>
                            {asset.available && (
                              <RevealInFinder
                                compact
                                projectId={projectId}
                                url={asset.url}
                                className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-neutral-700/80 bg-neutral-900 text-neutral-300 hover:border-violet-400 hover:text-violet-200"
                              />
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </>
          ) : null}
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-neutral-800/80 bg-neutral-900/50 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-44 flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
            />
            <input
              className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900/90 py-2 pl-9 pr-3 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-violet-500 focus:outline-none"
              aria-label={ui('Search shared assets')}
              placeholder={ui('Search name, file, model, prompt or project…')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select aria-label={ui('Sort shared library')} className={selectStyle} value={sort} onChange={e=>setSort(e.target.value as LibrarySort)}>
            {librarySortOptions.map(([value,label])=><option key={value} value={value}>{ui(label)}</option>)}
          </select>
          <select
            aria-label={ui('Filter source project')}
            className={selectStyle}
            value={origin}
            onChange={(e) => { setOrigin(e.target.value); setSelected([]); }}
          >
            <option value="all">{ui('All projects')}</option>
            {data?.memberships && !data.usageIncomplete && <option value=":unassigned">{ui('No project')}</option>}
            {projects.map(([id, projectName]) => (
              <option key={id} value={id}>
                {projectName}
              </option>
            ))}
          </select>
          <select
            aria-label={ui('Filter shared asset role')}
            className={selectStyle}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="all">{ui('All roles')}</option>
            {ASSET_ROLES.map((v) => (
              <option key={v} value={v}>
                {ui(v)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label={ui('Filter shared media type')} className="flex flex-wrap items-center gap-1.5">
            {KIND_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={kind === item.id}
                onClick={() => setKind(item.id)}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                  kind === item.id
                    ? 'border border-violet-500/40 bg-violet-500/20 text-violet-200'
                    : 'border border-neutral-800 bg-neutral-950/60 text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {ui(item.label)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-neutral-400">
              {matches.length} {ui('assets ·')} {selected.length} {ui('selected')}
            </span>
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() =>
                setSelected(
                  matches
                    .filter((a) => a.available)
                    .slice(0, 500)
                    .map((a) => a.id),
                )
              }
            >
              {ui('Select visible')}
            </button>
            <button
              type="button"
              className={button}
              disabled={busy || !selected.length}
              onClick={() => setSelected([])}
            >
              {ui('Clear')}
            </button>
            {selected.length>0&&<button type="button" className={button+' text-red-300'} disabled={busy || data?.usageIncomplete}
              onClick={()=>void removeMasters(selected)}><Trash2 size={14}/>{ui('Delete selected (')}{selected.length})</button>}
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-40"
              disabled={busy || !selected.length || selected.length > 500}
              onClick={() => void attach(selected)}
            >
              {ui('Add to project (')}{selected.length})
            </button>
          </div>
        </div>
      </div>

      {data?.warnings?.length ? (
        <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          {data.warnings.join(' · ')}
        </p>
      ) : null}
      <LibraryFeedback error={error} status={status} dismiss={()=>{setError('');setStatus('');}}
            reload={busy?undefined:()=>void load()}/>

      {!data ? (
        <p className="p-10 text-center text-sm text-neutral-400">
          {busy ? ui('Indexing asset library…') : ui('No library data')}
        </p>
      ) : !matches.length ? (
        <p className="rounded-2xl border border-dashed border-neutral-800 p-10 text-center text-sm text-neutral-400">
          {ui('No matching assets.')}
        </p>
      ) : (
        <div className={`grid ${inline ? GRID_CLASSES[density] : 'grid-cols-2 gap-3 md:grid-cols-3'}`}>
          {matches.map((a) => {
            const isSelected = selected.includes(a.id);
            const inProject = data.memberships?.[a.id]?.includes(projectId) || isInProject(a,projectId,localAttachedIds);
            const memberCount=data.memberships?.[a.id]?.length || 0;
            return (
              <article
                key={a.id}
                className={`group relative flex flex-col overflow-hidden rounded-xl border bg-neutral-900/80 transition-all hover:border-neutral-600 ${
                  isSelected ? 'border-violet-400 ring-1 ring-violet-400/50' : 'border-neutral-800'
                }`}
              >
                <div className="relative">
                  <SelectionToggle
                    className="absolute left-2.5 top-2.5 z-10 shadow-md"
                    label={ui('Select') + ' ' + a.name}
                    checked={isSelected}
                    disabled={busy || !a.available}
                    onChange={(next) =>
                      setSelected((s) => (next ? [...s, a.id] : s.filter((id) => id !== a.id)))
                    }
                  />
                  {(inProject || memberCount>0) && (
                    <span className="pointer-events-none absolute right-2.5 top-2.5 z-10 inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-950/85 px-2 py-0.5 text-[10px] font-medium text-emerald-200 backdrop-blur-sm">
                      <Check size={10} />
                      {inProject ? ui('In project') : ui('In {0} projects',memberCount)}
                    </span>
                  )}
                  {a.available && (
                    <RevealInFinder
                      compact
                      projectId={projectId}
                      url={a.url}
                      className="absolute bottom-2 left-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-neutral-700/80 bg-black/75 text-neutral-200 shadow-md backdrop-blur-sm hover:border-violet-400 hover:text-violet-200"
                    />
                  )}
                  <button
                    type="button"
                    className="block w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400"
                    aria-label={ui('Preview') + ' ' + a.name}
                    onClick={() => open(a)}
                  >
                    <MediaThumbnail
                      url={a.url}
                      type={a.kind}
                      alt={a.name}
                      duration={a.metadata?.duration}
                      className="aspect-video w-full [&_img]:object-contain [&_video]:object-contain"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1 rounded-md bg-black/70 px-2 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100"
                    >
                      <Maximize2 size={11} />
                      {ui('Preview')}
                    </span>
                  </button>
                </div>

                <div className="flex flex-1 flex-col gap-2 p-3 text-xs">
                  <button type="button" className="text-left" onClick={() => open(a)}>
                    <p className="truncate text-sm font-medium text-neutral-100" title={a.name}>
                      {a.name}
                    </p>
                    <p className="mt-0.5 truncate text-neutral-400">
                      {a.originProjectName} · {a.role}
                    </p>
                    <p className="truncate text-[11px] tabular-nums text-neutral-400">
                      {ui(a.kind)} · {uiDate(a.createdAt)}
                    </p>
                  </button>

                  {a.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {a.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-neutral-800/90 px-1.5 py-0.5 text-[11px] text-neutral-300"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1">
                    {a.available&&<RevealInFinder projectId={projectId} url={a.url} className={button}/>}
                    <button type="button" className={button} onClick={()=>{setSelected(ids=>ids.filter(id=>id!==a.id));visibility.toggle(a.id);}}>{visibility.showing?ui('Unhide'):ui('Hide')}</button>
                    <button type="button" className={button+' text-red-300'} disabled={busy || data.usageIncomplete} onClick={()=>void removeMasters([a.id])}>{ui('Delete')}</button>
                  </div>
                  <button
                    type="button"
                    className="mt-auto inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-500/20 px-2.5 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/30 disabled:opacity-40"
                    disabled={!a.available || busy}
                    onClick={() => void attach([a.id])}
                  >
                    {a.available ? (
                      <>
                        <Plus size={13} />
                        {ui('Add to project')}
                      </>
                    ) : (
                      ui('Source not saved locally')
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {detail && (
        <AssetPreviewModal
          projectId={projectId}
          asset={detail}
          assets={matches}
          onSelectAsset={(next) => open(next as SharedAsset)}
          onClose={() => setDetail(null)}
          busy={busy}
          error={error}
          onReload={() => void load()}
          originLabel={detail.originProjectName}
          technicalText={technical(detail)}
          name={name}
          onNameChange={setName}
          role={editRole}
          onRoleChange={setEditRole}
          tags={tags}
          onTagsChange={setTags}
          saveLabel="Save shared details"
          onSave={(event) => void saveDetail(event)}
          onDelete={data?.usageIncomplete ? undefined : ()=>void removeMasters([detail.id])}
          renderActions={() => (
            <>
              <RevealInFinder projectId={projectId} url={detail.url} className={button}/>
              <button
                type="button"
                disabled={!detail.available || busy}
                onClick={() => void attach([detail.id])}
                className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-40"
              >
                {detail.available ? ui('Add to project') : ui('Source not saved locally')}
              </button>
              <a
                className="rounded-lg bg-neutral-800 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-700"
                href={`/api/download?url=${encodeURIComponent(detail.url)}&filename=${encodeURIComponent(
                  detail.name.includes('.')
                    ? detail.name
                    : `${detail.name}.${detail.url.split('?')[0].split('.').pop() || detail.kind}`,
                )}`}
              >
                {ui('Download')}
              </a>
            </>
          )}
        />
      )}
    </div>
  );

  if (inline) return content;
  return (
    <dialog
      ref={dialog}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-24px)] max-w-5xl overflow-auto rounded-2xl border border-neutral-700 bg-neutral-950 p-4 text-neutral-100 shadow-2xl backdrop:bg-black/80 sm:p-5"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy && !detail) onClose?.();
      }}
      aria-label={ui('Shared Asset Library')}
    >
      {content}
    </dialog>
  );
}
