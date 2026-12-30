import React, { useLayoutEffect, useRef, useState } from 'react';
import { Image as ImageIcon, X } from 'lucide-react';
import { ui } from '../i18n';
import type { ProductionAsset } from '../models/assets';
import { SelectionToggle } from '../ui/ToggleSwitch';
import { MediaThumbnail } from './MediaThumbnail';

interface GridProps {
  assets: ProductionAsset[];
  selected: string[];
  change: (ids: string[]) => void;
  sheet?: boolean;
  searching?: boolean;
}

function FullReference({ asset, close }: {asset: ProductionAsset; close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog className="reference-full" ref={dialog} aria-label={ui('Preview {0}', asset.name)}
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="flex items-center justify-between gap-3 border-b border-neutral-800 px-4 py-2">
        <strong className="truncate text-sm">{asset.name}</strong>
        <button type="button" onClick={close} aria-label={ui('Close')} className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-neutral-800">
          <X size={18}/>
        </button>
      </div>
      {asset.kind === 'video'
        ? <video controls playsInline preload="metadata" src={asset.url} aria-label={asset.name}/>
        : <img src={asset.url} alt={asset.name}/>}
    </dialog>
  );
}

// The thumbnail opens a full view. Selection lives below the image so even a
// portrait or a small reference stays completely visible and can be inspected.
export function StudioReferenceGrid({ assets, selected, change, sheet, searching }: GridProps) {
  const grid = useRef<HTMLDivElement>(null);
  // Size an integral number of rows to the available area. Adding a sheet
  // or showing the selection strip can change it without a window resize.
  useLayoutEffect(() => {
    const node = grid.current;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      const columns = getComputedStyle(node).gridTemplateColumns.split(' ').filter(track => parseFloat(track)>0).length;
      const rows = Math.ceil(assets.length / Math.max(1, columns));
      const visible = Math.min(rows, Math.round(contentRect.height / 206));
      node.style.setProperty('--ref-rows', String(Math.max(1, visible)));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [assets.length]);
  const [preview, setPreview] = useState<string>();
  const active = preview && assets.find(asset => asset.id === preview);
  return (
    <div ref={grid} className="studio-scroll project-ref-grid" data-testid={sheet ? 'sheet-images' : 'story-images'}>
      {!assets.length && (
        <div className="col-span-full flex flex-col items-center justify-center gap-3 px-3 py-6 text-center text-xs text-neutral-400">
          <ImageIcon size={24} aria-hidden/>
          {searching ? ui('No matching media.') : ui('Import references in Library first.')}
        </div>
      )}
      {assets.map(asset => {
        const picked = selected.includes(asset.id);
        const label = sheet ? ui('Include') + ' ' + asset.name : ui('Select reference {0}', asset.name);
        return (
          <article key={asset.id} className={`flex min-w-0 flex-col overflow-hidden rounded-xl border bg-neutral-900/80 ${picked ? 'border-violet-400 ring-1 ring-violet-400/40' : 'border-neutral-800'}`}>
            <button type="button" aria-label={ui('Preview {0}', asset.name)} title={ui('Preview {0}', asset.name)}
              className="block min-h-0 w-full flex-1 cursor-zoom-in focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-violet-400"
              onClick={() => setPreview(asset.id)}>
              <MediaThumbnail url={asset.url} type={asset.kind} alt={asset.name} className="project-ref-thumb"/>
            </button>
            <div className="flex min-w-0 shrink-0 items-center gap-1.5 p-1.5">
              <div className="min-w-0 flex-1 pl-1 text-xs">
                <p title={asset.name} className="truncate text-neutral-200">{asset.name}</p>
                {!sheet && <p className="truncate text-[11px] text-neutral-400">{ui(asset.role)}</p>}
              </div>
              <SelectionToggle label={label} checked={picked}
                onChange={next => change(next ? [...selected, asset.id] : selected.filter(id => id !== asset.id))}/>
            </div>
          </article>
        );
      })}
      {active && <FullReference asset={active} close={() => setPreview(undefined)}/>}
    </div>
  );
}
