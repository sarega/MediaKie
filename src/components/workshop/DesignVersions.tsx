import React, { useEffect, useRef } from 'react';
import { Columns2, Copy, Trash2 } from 'lucide-react';
import { ui } from '../../i18n';
import type { ProductionStudio } from '../../models/assets';
import { MAX_VERSIONS, type DesignItem, type DesignVersion } from '../../models/workshopDesign';
import { roleLabel, versionLabel } from './designLabels';
import { fullArtwork, paintDesignBase, type ImageLoader } from './designRender';

export function Miniature({version:v, load}: {version: DesignVersion; load: ImageLoader}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const el = canvas.current;
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const observer = new IntersectionObserver(entries=>{
      if (!entries[0].isIntersecting) return;
      observer.disconnect();
      // Repaint only visible, settled thumbnails. Never save them to Library.
      timer = setTimeout(async()=>{
        const context = el.getContext('2d');
        try {
          const base = await paintDesignBase(v,load);
          if (cancelled) return;
          const image = fullArtwork(base,v.strokes,v.moon);
          const area = v.approval && v.crop;
          if (area) {
            const {x,y,width,height} = area;
            const scale = Math.min(el.width/width,el.height/height);
            context.clearRect(0,0,el.width,el.height);
            context.drawImage(image,x,y,width,height,(el.width-width*scale)/2,(el.height-height*scale)/2,width*scale,height*scale);
          } else context.drawImage(image,0,0,el.width,el.height);
        } catch { if (!cancelled) context.clearRect(0,0,el.width,el.height); }
      },150);
    });
    observer.observe(el);
    return ()=>{cancelled=true;clearTimeout(timer);observer.disconnect();};
  },[v.sources,v.strokes,v.moon,v.layout,v.look,v.approval,v.crop,load]);
  return <canvas width={300} height={200} aria-hidden="true" ref={canvas}/>;
}

type Props = {
  item: DesignItem;
  studio: ProductionStudio;
  version: DesignVersion;
  other?: DesignVersion;
  load: ImageLoader;
  onSelect: (v: DesignVersion)=>void;
  onCompare: (id?: string)=>void;
  onFork: ()=>void;
  onRemove: ()=>void;
};

export function DesignVersions({item,studio,version:v,load,other,onSelect,onCompare,onFork,onRemove}: Props) {
  const drafts = item.versions.filter(e=>!e.approval);
  const approved = item.versions.filter(e=>e.approval);
  const rows = v.approval ? approved : drafts;
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const el = selected.current;
    if (!el) return;
    const strip = el.parentElement;
    if (el.offsetLeft < strip.scrollLeft || el.offsetLeft+el.offsetWidth>strip.scrollLeft+strip.clientWidth)
      strip.scrollLeft = Math.max(0,el.offsetLeft-(strip.clientWidth-el.offsetWidth)/2);
  },[v.id]);
  const parent = item.versions.find(p=>p.id===v.parentId);
  const sibling = v.proposal && item.versions.find(p=>p!==v && p.proposal?.requestId===v.proposal.requestId);
  const target = sibling ?? parent ?? item.versions.find(p=>p!==v);
  const versionName = (e: DesignVersion)=>(e.approval ? ui('Approved') : ui('Draft'))+' · '+versionLabel(e);
  return <div className="dw-versions">
    <div className="dw-row dw-tabs">
      <button type="button" disabled={!drafts.length} aria-pressed={!v.approval} data-version-tab="draft"
        onClick={()=>{if(v.approval)onSelect(drafts.at(-1));}}>{ui('Drafts · {0}',drafts.length)}</button>
      <button type="button" disabled={!approved.length} aria-pressed={!!v.approval} data-version-tab="approved"
        onClick={()=>{if(!v.approval)onSelect(approved.at(-1));}}>{ui('Approved · {0}',approved.length)}</button>
      {target && <button type="button" aria-pressed={!!other} data-testid="compare-design"
        title={ui('Compare versions')} onClick={()=>onCompare(other ? undefined : target.id)}>
        <Columns2 size={15}/>{ui('Compare')}</button>}
      {other && <select aria-label={ui('Compare with')} value={other.id} onChange={e=>onCompare(e.target.value)}>
        {!item.versions.includes(other)&&<option value={other.id}>{ui('Proposal {0}',other.proposal?.variant)}</option>}
        {item.versions.filter(p=>p!==v).map(p=><option key={p.id} value={p.id}>{versionName(p)}</option>)}
      </select>}
      {!v.approval && !other && <>
        <button type="button" aria-label={ui('Duplicate as draft')} title={ui('Duplicate as draft')}
          disabled={item.versions.length>=MAX_VERSIONS} onClick={onFork}><Copy size={15}/></button>
        <button type="button" aria-label={ui('Remove draft')} title={ui('Remove draft')}
          disabled={!studio.development || item.versions.some(p=>p.parentId===v.id)} onClick={onRemove}><Trash2 size={15}/></button>
      </>}
    </div>
    <div className="dw-strip">
      {rows.map(e=>{
        const parent = item.versions.find(p=>p.id===e.parentId);
        const used = e.approval && studio.shots.filter(s=>s.workshopUses?.some(u=>u.approvalId===e.approval.id)).length;
        return <button type="button" key={e.id} ref={v===e ? selected : undefined}
          data-version={e.number} aria-pressed={v===e} onClick={()=>onSelect(e)}>
          <Miniature version={e} load={load}/>
          <span>{versionLabel(e)}
            <small>{e.approval ? roleLabel(e.approval.role)+' · '+ui('{0} linked',used)
              : parent ? ui('From version {0}',parent.number) : ui('Original draft')}</small>
          </span>
        </button>;
      })}
    </div>
  </div>;
}
