import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ImagePlus, Images, X } from 'lucide-react';
import { ui } from '../../i18n';
import type { ProductionAsset } from '../../models/assets';
import { MAX_SOURCES, referenceUses, type DesignSource, type DesignVersion, type changeVersion } from '../../models/workshopDesign';
import { localImage } from './designRender';
import { sourceLabel } from './designLabels';

function SelectImages({ assets, limit, onClose }: {
  assets: ProductionAsset[]; limit: number; onClose: (ids?: string[])=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [ids,setIds] = useState<string[]>([]);
  const [search,setSearch] = useState('');
  useEffect(()=>{ dialog.current?.showModal(); },[]);
  const matches = assets.filter(a=>[a.name,...a.tags].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  return <dialog className="dw-dialog" ref={dialog} onCancel={()=>onClose()} aria-label={ui('Project images')}>
    <div className="dw-heading"><h3>{ui('Project images')}</h3>
      <button type="button" data-tip="" aria-label={ui('Close')} onClick={()=>onClose()}><X size={16}/></button>
    </div>
    <input type="search" aria-label={ui('Search images')} placeholder={ui('Search images')} value={search} onChange={e=>setSearch(e.target.value)}/>
    {!matches.length && <p className="dw-help">{ui('No other local images. Import files or choose a different search.')}</p>}
    <div className="dw-pictures">{matches.map(a=>{
      const selected = ids.includes(a.id);
      return <button key={a.id} type="button" aria-pressed={selected} disabled={!selected && ids.length>=limit}
        onClick={()=>setIds(selected ? ids.filter(id=>id!==a.id) : [...ids,a.id])}>
        <img src={a.url} alt="" loading="lazy"/>
        <span className="dw-ellipsis" title={a.name}>{a.name}</span>
        {selected && <span className="dw-check">{ids.indexOf(a.id)+1}</span>}
      </button>;
    })}</div>
    <div className="dw-row">
      <button type="button" disabled={!ids.length} onClick={()=>setIds([])}>{ui('Clear selection')}</button>
      <button type="button" data-testid="add-library-images" className="dw-primary" disabled={!ids.length}
        onClick={()=>onClose(ids)}>{ui('Add {0} images',ids.length)}</button>
    </div>
  </dialog>;
}

interface Props {
  version: DesignVersion;
  assets: ProductionAsset[];
  onEdit: (patch: Parameters<typeof changeVersion>[1], group?: string) => void;
  onAttach: (ids: string[])=>void;
  onImport: (files: File[])=>void;
  onExample?: ()=>void;
}

export function DesignSources({ version: v, assets, onEdit, onAttach, onImport, onExample }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [choosing,setChoosing] = useState(false);
  const count = v.sources.filter(s=>s.enabled).length;
  const room = MAX_SOURCES-v.sources.length;
  const readonly = !!v.approval;
  function changeSource(index: number, patch: Partial<DesignSource>) {
    onEdit({sources:v.sources.map((s,i)=>i===index ? {...s,...patch} : s)});
  }
  function swap(i: number,j: number) {
    const sources = v.sources.slice();
    [sources[i],sources[j]] = [sources[j],sources[i]];
    onEdit({sources});
  }
  return <>
    <div className="dw-heading">
      <h3>{ui('Sources')}</h3>
      <span>{ui('{0} of {1} selected',count,v.sources.length)}</span>
    </div>
    {!readonly && <>
      <input ref={picker} hidden data-testid="sketch-files" type="file" multiple accept="image/png,image/jpeg,image/webp"
        onChange={e=>{onImport(Array.from(e.target.files));e.target.value='';}}/>
      <div className="dw-row dw-actions">
        <button type="button" disabled={!room} data-tip="" aria-label={ui('Import images')} onClick={()=>picker.current?.click()}><ImagePlus size={18}/><span>{ui('Import')}</span></button>
        <button type="button" disabled={!room} data-testid="sketch-library" data-tip="" aria-label={ui('Project images')} onClick={()=>setChoosing(true)}><Images size={18}/><span>{ui('Library')}</span></button>
      </div>
      {choosing && <SelectImages limit={room}
        assets={assets.filter(a=>localImage(a) && !v.sources.some(s=>s.assetId===a.id))}
        onClose={ids=>{setChoosing(false); if(ids) onAttach(ids);}}/>}
    </>}
    {!v.sources.length && !readonly && <div className="dw-instruction">
      {onExample && <button type="button" data-testid="sketch-example" data-tip={ui('Try the poster example')} onClick={onExample}>{ui('Try example')}</button>}
    </div>}
    {!readonly && !!v.sources.length && <div className="dw-row dw-actions">
      <button type="button" className="dw-quiet" disabled={count===v.sources.length} onClick={()=>onEdit({sources:v.sources.map(s=>({...s,enabled:true}))})}>{ui('Select all')}</button>
      <button type="button" className="dw-quiet" data-testid="clear-sources" disabled={!count} onClick={()=>onEdit({sources:v.sources.map(s=>({...s,enabled:false}))})}>{ui('Clear selection')}</button>
    </div>}
    <div className="dw-sources">{v.sources.map((s,i)=>{
      const asset = assets.find(a=>a.id===s.assetId);
      const name = asset?.name ?? ui('Missing image');
      return <div className="dw-source" key={s.assetId} data-enabled={s.enabled}>
        <button type="button" className="dw-source-image" data-source={s.assetId} disabled={readonly}
          aria-label={ui('Select source {0}',name)} aria-pressed={s.enabled} onClick={()=>changeSource(i,{enabled:!s.enabled})}>
          {asset && localImage(asset) && <img src={asset.url} alt=""/>}
          <span className="dw-ellipsis" title={name}>{name}</span>{s.enabled && <span className="dw-check"><Check size={15}/></span>}
        </button>
        {readonly ? <span>{sourceLabel(s.role)}</span> : <div className="dw-row">
          <select value={s.role} onChange={e=>changeSource(i,{role:e.target.value as DesignSource['role']})}
            aria-label={ui('Use of {0}',name)}>
            {referenceUses.map(r=><option key={r} value={r}>{sourceLabel(r)}</option>)}
          </select>
          <button type="button" data-tip="" disabled={!i} onClick={()=>swap(i,i-1)} aria-label={ui('Move {0} up',name)}><ArrowUp size={14}/></button>
          <button type="button" disabled={i===v.sources.length-1} data-tip="" onClick={()=>swap(i,i+1)} aria-label={ui('Move {0} down',name)}><ArrowDown size={14}/></button>
          <button type="button" onClick={()=>onEdit({sources:v.sources.filter(a=>a!==s)})} aria-label={ui('Remove source {0}',name)}><X size={15}/></button>
        </div>}
      </div>;
    })}</div>
  </>;
}
