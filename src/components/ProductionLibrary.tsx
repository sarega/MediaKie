import {useAgentTools} from './agent/agentBridge';
import {ui,uiDate} from '../i18n';
import {LibraryFeedback} from '../ui/LibraryFeedback';
import {notifyLibraryChanged, useLibraryRevision} from '../lib/libraryEvents';
import {confirmLibraryDelete, deleteLibraryAssets, deletionStatus} from '../ui/libraryDelete';
import {useHiddenAssets} from '../ui/useHiddenAssets';
import { ProjectAssetManager } from './ProjectAssetManager';
import { SharedLibraryPicker } from './SharedLibraryPicker';
import type { ResultRemixRole } from '../models/resultRemix';
import {assetDate, matchesAsset, sortAssets, librarySortOptions, type LibrarySort } from '../models/librarySort';
import { SelectionToggle } from '../ui/ToggleSwitch';
import { localImage } from './workshop/designRender';
import { MAX_SOURCES } from '../models/workshopDesign';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Upload,
  Trash2,
  Search,
  Maximize2,
  LayoutGrid,
  Grid2x2,
  Grid3x3,
  Sparkles,
  RefreshCw,
  Send,
  Frame,
  FolderSync,
} from 'lucide-react';
import { ASSET_ROLES, bundleAssetIds, studioAssetIds, type ProductionAsset, type ProductionLibrary as LibraryData } from '../models/assets';
import { RevealInFinder } from './RevealInFinder';
import type { GenerationLog } from '../types';
import { MediaThumbnail } from './MediaThumbnail';
import { AssetPreviewModal } from './AssetPreviewModal';

type Props = {
  onSketch?: (ids: string[]) => void;
  projectId: string;
  logs: GenerationLog[];
  onRemix?: (log: GenerationLog, url: string, role: ResultRemixRole, video?: HTMLVideoElement | null) => void;
  onRegenerate?: (log: GenerationLog) => void;
  onUseVideoFrame?: (url: string, time: number) => void;
  onUse: (asset: ProductionAsset, action: 'animate' | 'reference' | 'input' | 'send' | 'edit') => void;
  onHistoryChanged: (logs: GenerationLog[], changedIds: string[]) => void;
};

type GridDensity = 'large' | 'medium' | 'compact';

const MAX_BYTES = 250 * 1024 * 1024;
const inputStyle =
  'w-full rounded-lg border border-neutral-700/80 bg-neutral-900/90 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-violet-500 focus:outline-none';
const selectStyle =
  'rounded-lg border border-neutral-700/80 bg-neutral-900/90 px-2.5 py-2 text-xs text-neutral-200 focus:border-violet-500 focus:outline-none';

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

export function ProductionLibrary({
  onSketch,
  projectId,
  logs,
  onRemix,
  onRegenerate,
  onUse,
  onUseVideoFrame,
  onHistoryChanged,
}: Props) {
  const visibility=useHiddenAssets(projectId);
  const [scope, setScope] = useState<'project' | 'shared'>('project');
  const [manageIds, setManageIds] = useState<string[] | null>(null);
  const [data, setData] = useState<LibraryData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [status,setStatus]=useState('');
  const revision=useLibraryRevision(projectId);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<LibrarySort>('newest');
  const [kind, setKind] = useState('all');
  const [role, setRole] = useState('all');
  const [source, setSource] = useState('all');
  const [density, setDensity] = useState<GridDensity>(() => {
    try {
      const saved = localStorage.getItem('mediakie-library-density');
      return saved === 'medium' || saved === 'compact' || saved === 'large' ? saved : 'large';
    } catch {
      return 'large';
    }
  });
  const [dragActive, setDragActive] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const bundleUsedIds = useMemo(()=>bundleAssetIds(data?.studio),[data?.studio]);
  const studioUsedIds = useMemo(() => new Set(studioAssetIds(data?.studio)), [data?.studio]);
  const [detail, setDetail] = useState<ProductionAsset | null>(null);
  const [name, setName] = useState('');
  const [editRole, setEditRole] = useState<ProductionAsset['role']>('other');
  const [tags, setTags] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const mounted = useRef(true);
  const operation = useRef(false);
  const loadCounter = useRef(0);
  const base = `/api/projects/${encodeURIComponent(projectId)}`;
  const logSignature = JSON.stringify(logs.map((l) => [l.id, l.status, l.completedAt, l.mediaUrl, l.mediaUrls]));

  const request = async (route: string, options?: RequestInit) => {
    const response = await fetch(base + route, options);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Library request failed');
    return body;
  };

  const load = async () => {
    const token = ++loadCounter.current;
    try {
      const next = await request('/production');
      if (mounted.current && token === loadCounter.current) {
        setData(next);
        const current=new Set(next.assets.map((a:ProductionAsset)=>a.id));
        setSelected(ids=>ids.filter(id=>current.has(id)));
        setDetail(asset=>asset&&current.has(asset.id)?asset:null);
        setError('');
      }
    } catch (e: any) {
      if (mounted.current && token === loadCounter.current) setError(e.message);
    }
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!operation.current) void load();
  }, [projectId, logSignature, revision]);

  const mutate = async (task: () => Promise<LibraryData>) => {
    if (operation.current) return false;
    operation.current = true;
    setStatus('');
    setBusy(true);
    setError('');
    ++loadCounter.current;
    try {
      const next = await task();
      notifyLibraryChanged(projectId);
      if (mounted.current) {
        setData(next);
        setSelected((ids) => ids.filter((id) => next.assets.some((a) => a.id === id)));
      }
      return true;
    } catch (e: any) {
      if (mounted.current) setError(e.message);
      return false;
    } finally {
      operation.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const open = (asset: ProductionAsset) => {
    if (!detail) previousFocus.current = document.activeElement as HTMLElement;
    setDetail(asset);
    setName(asset.name);
    setEditRole(asset.role);
    setTags(asset.tags.join(', '));
  };

  useEffect(() => {
    if (!detail) previousFocus.current?.focus();
  }, [detail]);

  const changeDensity = (next: GridDensity) => {
    setDensity(next);
    try {
      localStorage.setItem('mediakie-library-density', next);
    } catch {}
  };

  const importFiles = async (files: FileList | null) => {
    if (!files || !data) return;
    const pending = Array.from(files);
    await mutate(async () => {
      let current = data;
      for (const file of pending) {
        if (!file.size || file.size > MAX_BYTES)
          throw new Error(`${file.name}: file must be between 1 byte and 250 MB`);
        const extension = file.name.split('.').pop()?.toLowerCase();
        const fallback: Record<string, string> = {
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
        const next = await request('/assets/import', {
          method: 'POST',
          headers: {
            'Content-Type': fallback[extension || ''] || file.type || 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name),
            'X-Library-Revision': String(current.revision),
          },
          body: file,
        });
        current = next;
        if (mounted.current) setData(current);
      }
      return current;
    });
    if (fileInput.current) fileInput.current.value = '';
  };

  const remove = async (ids: string[]) => {
    if(ids.some(id=>bundleUsedIds.has(id))){
      setError(ui('Selection includes media saved in a Shooting bundle.'));
      return;
    }
    if(!data||!ids.length||busy)return;
    const scope=await confirmLibraryDelete('project',data.assets.filter(a=>ids.includes(a.id)).map(a=>a.name));
    if(!scope)return;
    const ok = await mutate(async () => {
      const next=await deleteLibraryAssets(projectId,'project',ids,scope,data);
      if(mounted.current){
        onHistoryChanged(next.logs,next.changedLogIds);
        setStatus(deletionStatus(next));
      }
      return next;
    });
    if (ok) setDetail(null);
  };

  const exportSelected = async (ids: string[]) => {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(base + '/assets/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetIds: ids }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error || 'Export failed');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'selected-assets.zip';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e: any) {
      if (mounted.current) setError(e.message);
    } finally {
      operation.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!data || !detail) return;
    const ok = await mutate(() =>
      request(`/assets/${encodeURIComponent(detail.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          revision: data.revision,
          name,
          role: editRole,
          tags: tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      }),
    );
    if (ok) setDetail(null);
  };

  const logsById = new Map(logs.map((log) => [log.id, log]));
  const matches = sortAssets(
    data?.assets.filter(
      (asset) => visibility.matches(asset.id) &&
        (kind === 'all' || asset.kind === kind) &&
        (role === 'all' || asset.role === role) &&
        (source === 'all' || asset.source === source) &&
        matchesAsset(asset, search, logsById.get(asset.generationLogId || '')),
    ) || [],
    sort, logsById,
  );

  const toggle = (id: string) =>
    setSelected((ids) => (ids.includes(id) ? ids.filter((a) => a !== id) : [...ids, id]));

  const technical = (asset: ProductionAsset) =>
    [
      asset.metadata.mimeType,
      asset.metadata.bytes != null ? `${(asset.metadata.bytes / 1024 / 1024).toFixed(2)} MB` : null,
      asset.metadata.width && asset.metadata.height
        ? `${asset.metadata.width} × ${asset.metadata.height}`
        : null,
      asset.metadata.duration != null ? `${asset.metadata.duration.toFixed(2)} s` : null,
    ]
      .filter(Boolean)
      .join(' · ');

  const attachedGlobalIds = (data?.assets || [])
    .map((asset) => asset.globalAssetId || asset.id)
    .filter(Boolean);

  const canSketch=!busy&&!!selected.length&&selected.length<=MAX_SOURCES&&selected.every(id=>data?.assets.some(a=>a.id===id&&localImage(a)));
  useAgentTools(scope==='project'?{
    blocked:!!(busy||detail||manageIds),revision:[data,selected,search,source,kind,role,sort,visibility.showing],
    label:ui('Project library'),summary:ui('{0} assets · {1} selected',matches.length,selected.length),
    actions:{
      search:value=>{setSelected([]);setSearch(String(value));},
      ...(search&&{clearSearch:()=>{setSelected([]);setSearch('');}}),
      ...(onSketch&&canSketch&&{sketchSelection:()=>onSketch(selected)}),
      ...(matches.length>0&&{selectAll:()=>setSelected(matches.map(a=>a.id))}),
      ...(selected.length>0&&{clearSelection:()=>setSelected([])}),
    },
  }:undefined);
  const detailLog = detail?.generationLogId ? logsById.get(detail.generationLogId) : undefined;

  return (
    <section aria-label={ui('Production library')} className="space-y-4">
      {/* Scope Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800/80 pb-3">
        <nav
          aria-label={ui('Library scope')}
          className="inline-flex rounded-xl border border-neutral-800 bg-neutral-900/70 p-1"
        >
          {(['project', 'shared'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${
                scope === value
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
              aria-pressed={scope === value}
              onClick={() => {
                if (value === scope) return;
                setSelected([]);
                setScope(value);
                if (value === 'project') void load();
              }}
            >
              {value === 'shared' ? ui('All projects') : ui('This project')}
            </button>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          {scope === 'project' && (
            <button
              type="button"
              data-testid="library-manage-assets"
              disabled={busy || !data}
              onClick={() => setManageIds(selected)}
              className="inline-flex items-center gap-2 rounded-lg border border-violet-500/50 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/20 disabled:opacity-40"
            >
              <FolderSync size={15} />
              {ui('Manage assets')}{selected.length > 0 && ' (' + selected.length + ')'}
            </button>
          )}
          <span className="text-xs text-neutral-500">
            {scope === 'project'
              ? (matches.length === 1 ? ui('{0} asset in project',matches.length) : ui('{0} assets in project',matches.length))
              : ui('Master catalog across all projects')}
          </span>
          <div
            className="hidden items-center rounded-lg border border-neutral-800 bg-neutral-900/70 p-0.5 sm:inline-flex"
            role="group"
            aria-label={ui('Grid card size')}
          >
            {(
              [
                ['large', 'Large cards', Grid2x2],
                ['medium', 'Medium cards', LayoutGrid],
                ['compact', 'Compact cards', Grid3x3],
              ] as const
            ).map(([value, title, Icon]) => (
              <button
                key={value}
                type="button"
                title={ui(title)}
                aria-label={ui(title)}
                aria-pressed={density === value}
                onClick={() => changeDensity(value)}
                className={`rounded-md p-1.5 transition-colors ${
                  density === value
                    ? 'bg-neutral-800 text-violet-300'
                    : 'text-neutral-500 hover:text-neutral-200'
                }`}
              >
                <Icon size={14} />
              </button>
            ))}
          </div>
        </div>
      </div>

      {manageIds && <ProjectAssetManager
        projectId={projectId}
        initialAssetIds={manageIds}
        onClose={() => setManageIds(null)}
        onChanged={() => setSelected([])}
      />}

      {scope === 'shared' ? (
        <SharedLibraryPicker
          projectId={projectId}
          inline
          density={density}
          attachedIds={attachedGlobalIds}
          onAttached={next=>{++loadCounter.current;setData(next);}}
          onHistoryChanged={onHistoryChanged}
        />
      ) : (
        <div
          className={`space-y-4 rounded-2xl transition-colors ${
            dragActive ? 'ring-2 ring-violet-500/60 bg-violet-500/5 p-2 -m-2' : ''
          }`}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('Files')) {
              event.preventDefault();
              setDragActive(true);
            }
          }}
          onDragLeave={(event) => {
            if (event.currentTarget === event.target) setDragActive(false);
          }}
          onDrop={(event) => {
            setDragActive(false);
            if (event.dataTransfer.files.length) {
              event.preventDefault();
              void importFiles(event.dataTransfer.files);
            }
          }}
        >
          {/* Filter & Action Toolbar */}
          <div className="flex flex-col gap-3 rounded-xl border border-neutral-800/80 bg-neutral-900/50 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInput}
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.webp,.gif,.mp4,.mov,.webm,.mp3,.wav,.ogg,.flac,.m4a"
                className="hidden"
                onChange={(e) => void importFiles(e.target.files)}
              />
              <button
                type="button"
                disabled={busy || !data}
                onClick={() => fileInput.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-40"
              >
                <Upload size={15} />
                {busy ? ui('Saving…') : ui('Import media')}
              </button>

              <button type="button" aria-pressed={visibility.showing} className="rounded-lg border border-neutral-700 px-3 py-2 text-xs" onClick={()=>{setSelected([]);visibility.setShowing(!visibility.showing);}}>{visibility.showing?ui('Back to assets'):ui('Hidden assets')}</button>
              <div className="relative min-w-44 flex-1">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
                />
                <input
                  aria-label={ui('Search production library')}
                  placeholder={ui('Search name, filename, tag, model or prompt…')}
                  value={search}
                  onChange={(e) => {setSelected([]); setSearch(e.target.value);}}
                  className={`${inputStyle} pl-9`}
                />
              </div>

              <select
                data-ui-role="sort-library" aria-label={ui('Sort library')}
                value={sort}
                onChange={(e) => setSort(e.target.value as LibrarySort)}
                className={selectStyle}
              >
                {librarySortOptions.map(([value, label]) => (
                  <option key={value} value={value}>
                    {ui(label)}
                  </option>
                ))}
              </select>
              <select
                aria-label={ui('Filter asset role')}
                className={selectStyle}
                value={role}
                onChange={(e) => {setSelected([]); setRole(e.target.value);}}
              >
                <option value="all">{ui('All roles')}</option>
                {ASSET_ROLES.map((v) => (
                  <option key={v} value={v}>
                    {ui(v)}
                  </option>
                ))}
              </select>
              <select
                aria-label={ui('Filter asset source')}
                className={selectStyle}
                value={source}
                onChange={(e) => {setSelected([]); setSource(e.target.value);}}
              >
                {['all', 'imported', 'generated'].map((v) => (
                  <option key={v} value={v}>
                    {v === 'all' ? ui('All sources') : ui(v)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div role="group" aria-label={ui('Filter media type')} className="flex flex-wrap items-center gap-1.5">
                {KIND_FILTERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={kind === item.id}
                    onClick={() => {if (item.id !== kind) setSelected([]); setKind(item.id);}}
                    className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                      kind === item.id
                        ? 'bg-violet-500/20 text-violet-200 border border-violet-500/40'
                        : 'border border-neutral-800 bg-neutral-950/60 text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    {ui(item.label)}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-neutral-500">
                {ui('Drop files from Finder anywhere here · Max 250 MB per file')}
              </p>
            </div>
          </div>

          <LibraryFeedback error={error} status={status} dismiss={()=>{setError('');setStatus('');}}
            reload={busy?undefined:()=>void load()}/>

          {selected.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-2.5 text-sm">
              <span className="mr-auto font-medium text-violet-200">{selected.length} {ui('selected')}</span>
              {onSketch && <button type="button" data-testid="library-sketch"
                className="rounded-lg border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200 hover:bg-emerald-500/10 disabled:opacity-40"
                title={ui('Select up to 12 local pictures for a new design.')}
                disabled={!canSketch}
                onClick={()=>onSketch(selected)}>{ui('Sketch in Workshop')}</button>}
              <button
                type="button"
                disabled={busy}
                onClick={() => setSelected(matches.map((a) => a.id))}
                className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs hover:bg-neutral-800"
              >
                {ui('Select all visible')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setSelected([])}
                className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs hover:bg-neutral-800"
              >
                {ui('Clear')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => exportSelected(selected)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs hover:bg-neutral-800"
              >
                <Download size={14} />
                {ui('Export ZIP')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove(selected)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/15 px-3 py-1.5 text-xs text-red-200 hover:bg-red-500/25"
              >
                <Trash2 size={14} />
                {ui('Remove from project')}
              </button>
            </div>
          )}

          {!data ? (
            <p className="p-12 text-center text-sm text-neutral-500">
              {error ? ui('Library could not be loaded.') : ui('Loading library…')}
            </p>
          ) : !matches.length ? (
            <div className="rounded-2xl border border-dashed border-neutral-800 p-12 text-center">
              <p className="text-sm text-neutral-400">
                {data.assets.length
                  ? ui('No assets match these filters.')
                  : ui('Import references or generate media to begin.')}
              </p>
            </div>
          ) : (
            <div className={`grid ${GRID_CLASSES[density]}`}>
              {matches.map((asset) => {
                const isSelected = selected.includes(asset.id);
                const inBundle = bundleUsedIds.has(asset.id);
                const inUse = inBundle || studioUsedIds.has(asset.id);
                const log = asset.generationLogId ? logsById.get(asset.generationLogId) : undefined;
                const timestamp = assetDate(asset, log);
                return (
                  <article
                    key={asset.id}
                    className={`group flex flex-col overflow-hidden rounded-xl border bg-neutral-900/80 transition-all hover:border-neutral-600 ${
                      isSelected ? 'border-violet-400 ring-1 ring-violet-400/50' : 'border-neutral-800'
                    }`}
                  >
                    <div className="relative">
                      <SelectionToggle
                        checked={isSelected}
                        onChange={() => toggle(asset.id)}
                        disabled={busy}
                        label={ui('Select {0}', asset.name)}
                        className="absolute left-2.5 top-2.5 z-10 shadow-md"
                      />
                      <RevealInFinder
                        compact
                        url={asset.url}
                        projectId={projectId}
                        className="absolute bottom-2 left-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-neutral-700/80 bg-black/75 text-neutral-200 shadow-md backdrop-blur-sm hover:border-violet-400 hover:text-violet-200"
                      />
                      <button
                        type="button"
                        onClick={() => open(asset)}
                        className="block w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400"
                        aria-label={ui('Open {0}', asset.name)}
                      >
                        <MediaThumbnail
                          url={asset.url}
                          type={asset.kind}
                          alt={asset.name}
                          duration={asset.metadata.duration}
                          className="aspect-video w-full [&_img]:object-contain [&_video]:object-contain"
                        />
                        {inUse && (
                          <span
                            data-testid="library-in-use-badge"
                            className="pointer-events-none absolute bottom-2 right-2 rounded bg-emerald-950/90 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 ring-1 ring-emerald-500/40"
                          >
                            {inBundle ? ui('In Shooting bundle') : ui('In timeline')}
                          </span>
                        )}
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-2.5 top-2.5 flex items-center gap-1 rounded-md bg-black/70 px-2 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100"
                        >
                          <Maximize2 size={11} />
                          {ui('Preview')}
                        </span>
                      </button>
                    </div>

                    <div className="flex flex-1 flex-col gap-2 p-3">
                      <button
                        type="button"
                        onClick={() => open(asset)}
                        className="text-left"
                      >
                        <p className="truncate text-sm font-medium text-neutral-100" title={[asset.name,asset.modelName].filter(Boolean).join(" · ")}>
                          {asset.name}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-neutral-400">
                          {ui(asset.role)} · {ui(asset.source)} · {uiDate(timestamp)}
                        </p>
                      </button>

                      {asset.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {asset.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-neutral-800/90 px-1.5 py-0.5 text-[11px] text-neutral-300"
                            >
                              {tag}
                            </span>
                          ))}
                          {asset.tags.length > 3 && (
                            <span className="rounded-md bg-neutral-800/60 px-1.5 py-0.5 text-[11px] text-neutral-500">
                              +{asset.tags.length - 3}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-neutral-800/80 pt-2.5">
                        {(asset.kind === 'image' || asset.kind === 'video') && (
                          <button
                            type="button"
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-violet-500/15 px-2.5 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
                            onClick={() => onUse(asset, 'send')}
                          >
                            {asset.kind === 'video' ? <Frame size={13} /> : <Send size={13} />}
                            {asset.kind === 'video' ? ui('Use video frame…') : ui('Send image to model…')}
                          </button>
                        )}
                        {asset.kind === 'archive' && (
                          <button
                            type="button"
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-violet-500/15 px-2.5 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
                            onClick={() => open(asset)}
                          >
                            <Maximize2 size={13} />
                            {ui('Inspect 3D')}
                          </button>
                        )}
                        {onRemix &&
                          log &&
                          (asset.kind === 'image' || asset.kind === 'video') && (
                            <button
                              type="button"
                              onClick={() =>
                                onRemix(log, asset.url, asset.kind === 'image' ? 'image' : 'first')
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-violet-500"
                            >
                              <Sparkles size={12} />
                              {asset.kind === 'image' ? ui('Remix Image') : ui('Remix Video')}
                            </button>
                          )}
                        {onRegenerate && log && (
                          <button
                            type="button"
                            title={ui('Regenerate')}
                            aria-label={ui('Regenerate')}
                            onClick={() => onRegenerate(log)}
                            className="inline-flex items-center gap-1 rounded-lg border border-neutral-700/80 bg-neutral-900 px-2.5 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800"
                          >
                            <RefreshCw size={12} />
                            {ui('Regenerate')}
                          </button>
                        )}
                        <button type="button" className="rounded-lg border border-neutral-700 px-2 py-1.5 text-xs" onClick={()=>{setSelected(ids=>ids.filter(id=>id!==asset.id));visibility.toggle(asset.id);}}>{visibility.showing?ui('Unhide'):ui('Hide')}</button>
                        <RevealInFinder
                          url={asset.url}
                          projectId={projectId}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700/80 bg-neutral-900 px-2.5 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800"
                        />
                        <button
                          type="button"
                          data-testid="library-remove-asset"
                          disabled={busy || inUse}
                          title={inBundle ? ui('Saved in a Shooting bundle') : inUse ? ui('Used in timeline or Studio — remove from timeline first') : ui('Remove from project')}
                          aria-label={ui('Remove {0} from project', asset.name)}
                          onClick={() => void remove([asset.id])}
                          className="rounded-lg border border-neutral-700/80 bg-neutral-900 px-2.5 py-1.5 text-xs text-red-300 hover:border-red-500/40 hover:bg-red-500/15 disabled:opacity-35"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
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
              onSelectAsset={(next) => open(next as ProductionAsset)}
              onClose={() => setDetail(null)}
              busy={busy}
              error={error}
              onReload={() => void load()}
              technicalText={technical(detail)}
              generationInfo={
                detailLog
                  ? {
                      modelName: detailLog.modelName,
                      prompt: detailLog.prompt,
                      settingsSnapshot: detailLog.settingsSnapshot,
                      fileFormat:
                        typeof detailLog.settingsSnapshot?.file_format === 'string'
                          ? detailLog.settingsSnapshot.file_format
                          : undefined,
                    }
                  : null
              }
              name={name}
              onNameChange={setName}
              role={editRole}
              onRoleChange={setEditRole}
              tags={tags}
              onTagsChange={setTags}
              onSave={(event) => void save(event)}
              onUseVideoFrame={
                detail.kind === 'video' && onUseVideoFrame
                  ? (url, time) => {
                      onUseVideoFrame(url, time);
                      setDetail(null);
                    }
                  : undefined
              }
              onDelete={() => void remove([detail.id])}
              renderActions={({ videoEl }) => (
                <>
                  {(detail.kind === 'image' || detail.kind === 'video') && (
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-lg bg-violet-500/20 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/30"
                      onClick={() => {
                        videoEl?.pause();
                        if (detail.kind === 'video' && onUseVideoFrame)
                          onUseVideoFrame(detail.url, videoEl?.currentTime || 0);
                        else onUse(detail, 'send');
                        setDetail(null);
                      }}
                    >
                      {detail.kind === 'video' ? ui('Use video frame…') : ui('Send image to model…')}
                    </button>
                  )}
                  {detail.kind === 'image' && (
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-lg bg-violet-500/20 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/30"
                      onClick={() => {
                        onUse(detail, 'edit');
                        setDetail(null);
                      }}
                    >
                      {ui('Edit selected area…')}
                    </button>
                  )}
                  {onRemix &&
                    detailLog &&
                    (detail.kind === 'image' || detail.kind === 'video') && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            onRemix(
                              detailLog,
                              detail.url,
                              detail.kind === 'image' ? 'image' : 'first',
                              videoEl,
                            );
                            setDetail(null);
                          }}
                          className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500"
                        >
                          {detail.kind === 'image' ? ui('Remix Image') : ui('Remix Video · Start frame')}
                        </button>
                        {detail.kind === 'video' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              onRemix(detailLog, detail.url, 'reference', videoEl);
                              setDetail(null);
                            }}
                            className="rounded-lg bg-violet-500/20 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/30"
                          >
                            {ui('Remix Video · Reference')}
                          </button>
                        )}
                      </>
                    )}
                  {onRegenerate && detailLog && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        onRegenerate(detailLog);
                        setDetail(null);
                      }}
                      className="rounded-lg bg-neutral-800 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-700"
                    >
                      {ui('Regenerate')}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      onUse(detail, 'input');
                      setDetail(null);
                    }}
                    className="rounded-lg bg-neutral-800 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-700"
                  >
                    {ui('Use as input')}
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
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => exportSelected([detail.id])}
                    className="rounded-lg bg-neutral-800 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-700"
                  >
                    {ui('Export ZIP')}
                  </button>
                  <RevealInFinder
                    url={detail.url}
                    projectId={projectId}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-800 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-700"
                  />
                </>
              )}
            />
          )}
        </div>
      )}
    </section>
  );
}
