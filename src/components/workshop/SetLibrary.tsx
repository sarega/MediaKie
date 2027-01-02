import React, { useState } from 'react';
import {
  Armchair, Baby, BedDouble, Box, Car, Circle, Cone, Cylinder, DoorOpen, House, LayoutPanelLeft,
  PersonStanding, Plane, RectangleHorizontal, Route, Save, Table2, Trash2, UserRound, UsersRound,
} from 'lucide-react';
import { ui } from '../../i18n';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { createLocalId } from '../../lib/localId';
import type { CameraScene, Primitive } from '../../models/cameraLab';
import type { ProductionAsset, ProductionStudio } from '../../models/assets';
import { designApprovals, withdrawn } from '../../models/workshopDesign';
import { human, kit, saveItem, swapItem, type KitKind, type SetPreset } from '../../models/setPresets';
import { roleLabel, versionLabel } from './designLabels';

const icons={
  man:UserRound, woman:UserRound, child:Baby, figure:PersonStanding, gnm:UsersRound,
  chair:Armchair, table:Table2, sofa:Armchair, desk:Table2, bed:BedDouble,
  door:DoorOpen, window:LayoutPanelLeft, house:House, car:Car, road:Route,
  box:Box, cylinder:Cylinder, sphere:Circle, cone:Cone, panel:RectangleHorizontal, glb:Box, plane:Plane,
};
export const presetType='application/x-mediakie-preset';
export const presetName=(p:SetPreset)=>p.group==='saved'?p.name:ui(p.name);
export function projectModels(assets:ProductionAsset[], projectId:string) {
  const library=projectId==='default'?'/library/':'/projects/'+projectId+'/library/';
  return assets.filter(a=>a.kind==='archive' && /\.(zip|glb)$/i.test(a.url) &&
    (a.url.startsWith(library) || a.url.startsWith('/shared-library/'))&&/^[\w.-]+$/.test(a.url.split('/').at(-1))&&
    !a.url.includes('..')).map(a=>({
      id:'archive:'+a.id, name:a.name.replace(/\.(zip|glb)$/i,'').replace(/[\r\n\0]/g,' ').trim()||ui('3D model'),
      digest:a.contentDigest,
      group:'models' as const, kind:'glb' as const, tags:['3D','GLB'], color:0x388cbe, url:a.url,
    }));
}
const groups=()=>({
  all:ui('All'), people:ui('People'), interior:ui('Furniture'), set:ui('Set'), transport:ui('Transport'),
  shapes:ui('Shapes'), saved:ui('Saved presets'), models:ui('3D models'),
});
export function SetLibrary({add,full,presets,setPresets,models=[],compact=false}:{
  models?:ReturnType<typeof projectModels>;
  add:(id:string)=>void; full:boolean; presets:SetPreset[]; setPresets:(list:SetPreset[])=>void; compact?:boolean;
}) {
  const [filter,set]=useState(''), [group,choose]=useState('all');
  const [page,turn]=useState(0);
  const displayName=(p:SetPreset | typeof models[number])=>p.group==='models'?p.name:presetName(p);
  const found=[...models,...presets,...kit].filter(p=>(group==='all'||group===p.group)&&
    [p.name,displayName(p),p.kind,groups()[p.group],...p.tags].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  const count=compact?6:9;
  const pages=Math.ceil(found.length/count);
  const current=Math.max(0,Math.min(page,pages-1));
  return <div className={'kit-library'+(compact?' kit-small':'')}>
    <div className="bar"><b>{ui('Preset library')}</b><span className="grow"/>
      {pages>1&&<>
        <button type="button" aria-label={ui('Previous presets')} disabled={current===0} onClick={()=>turn(current-1)}>‹</button>
        <small>{current+1} / {pages}</small>
        <button type="button" aria-label={ui('Next presets')} disabled={current===pages-1} onClick={()=>turn(current+1)}>›</button>
      </>}</div>
    <div className="kit-filter">
      <input type="search" value={filter} placeholder={ui('Find by name or tag')} aria-label={ui('Search presets')} onChange={e=>{set(e.target.value);turn(0);}}/>
      <select aria-label={ui('Preset category')} value={group} onChange={e=>{choose(e.target.value);turn(0);}}>
        {Object.entries(groups()).filter(([key])=>key!=='models'||models.length||group===key).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
    </div>
    <div className="kit-list">
      {found.slice(current*count,current*count+count).map(p=>{
        const Icon=icons[p.kind]??Box;
        return <div key={p.id}>
          <button type="button" data-preset={p.id} disabled={full} draggable={!full}
            data-tip={p.group==='models'?ui('Place 3D model · {0}',p.name):[presetName(p),ui('{0} × {1} × {2} m',p.size[0],p.size[1],p.size[2]),...p.tags].join(' · ')}
            onClick={()=>add(p.id)} onDragStart={e=>{e.dataTransfer.effectAllowed='copy';e.dataTransfer.setData(presetType,p.id);}}>
            <Icon size={19} style={{color:'#'+p.color.toString(16).padStart(6,'0')}}/><span>{displayName(p)}</span>
          </button>
          {group==='saved'&&<button type="button" className="kit-remove" aria-label={ui('Remove preset {0}',p.name)}
            onClick={()=>{if(window.confirm(ui('Remove {0} from presets? Placed objects stay in the scene.',p.name)))setPresets(presets.filter(o=>p.id!==o.id));}}><Trash2 size={14}/></button>}
        </div>;
      })}
    </div>
    {(full || !found.length) && <p className="hint">{full?ui('Each scene supports up to 48 objects.'):ui('No matching presets.')}</p>}
  </div>;
}
type DetailProps={
  s:CameraScene; studio:ProductionStudio; selection:number; editExtra:(n:number,patch:Partial<Primitive>)=>void;
  presets:SetPreset[]; setPresets:(items:SetPreset[])=>void; loadObject:()=>void;
  follow:()=>void; say:(message:string)=>void;
};
export function ObjectDetails({s,studio,selection,editExtra,presets,setPresets,loadObject,follow,say}:DetailProps) {
  const p=s.extras[selection];
  const [typing,tags]=useState<string>();
  const edit=(patch:Partial<Primitive>)=>editExtra(selection,{...patch,id:p.id??createLocalId()});
  const item=studio.development?.items.find(i=>i.id===p.itemId);
  const v=item?.versions.find(v=>v.id===p.versionId);
  const title=p.name?.trim()||ui('Object {0}',selection+1);
  return <div className="kit-detail">
    <div className="kit-filter">
      <input aria-label={ui('Object name')} data-testid="object-name" placeholder={title} value={p.name??''} maxLength={80}
        onChange={e=>edit({name:e.target.value})}/>
      <input type="color" aria-label={ui('Object color')} value={'#'+p.color.toString(16).padStart(6,'0')} onChange={e=>edit({color:parseInt(e.target.value.slice(1),16)})}/>
    </div>
    <label>{ui('Tags')}<input aria-label={ui('Object tags')} data-testid="object-tags" placeholder={ui('Separate tags with commas')}
      value={typing??p.tags?.join(', ')??''} maxLength={390} onBlur={()=>tags(undefined)}
      onChange={e=>{tags(e.target.value);edit({tags:Array.from(new Set(e.target.value.split(',').map(t=>t.trim().slice(0,32)).filter(Boolean))).slice(0,12) as string[]});}}/></label>
    <div className="kit-filter">
      <button type="button" data-testid="track-object" onClick={follow}>{ui('Aim camera here')}</button>
      <button type="button" data-testid="save-preset" disabled={presets.length>=250} onClick={()=>{
        setPresets([saveItem(p,title),...presets]);say(ui('Saved {0} in project presets.',title));
      }}><Save size={14}/>{ui('Save preset')}</button>
    </div>
    <label>{ui('Change model')}<select data-testid="swap-model" value={p.kit??['box','cylinder','sphere','cone','panel'][p.shape]}
      onChange={e=>edit(swapItem(p,e.target.value as KitKind))}>
      {p.kit==='glb'&&<option value="glb">{ui('GLB')}</option>}
      {kit.map(o=><option key={o.id} value={o.kind}>{presetName(o)}</option>)}
    </select></label>
    {human(p.kit)&&p.kit!=='gnm'&&(['shoulders','legs'] as const).map(k=><label key={k}>
      {k==='shoulders'?ui('Shoulder width'):ui('Leg length')} · {Math.round((p[k]??1)*100)}%
      <input type="range" min={.65} max={1.35} step={.01} value={p[k]??1} onChange={e=>edit({[k]:+e.target.value})}/>
    </label>)}
    <button type="button" onClick={loadObject}>{ui('Replace mesh with GLB')}</button>
    <small>{ui('Keeps position, dimensions, motion and camera aim.')}</small>
    <label>{ui('Workshop design')}<select data-testid="cast-design" value={p.itemId??''} onChange={e=>{
      const item=studio.development?.items.find(i=>i.id===e.target.value);
      edit({itemId:item?.id,versionId:undefined,...(item&&!p.name?{name:item.name.slice(0,80)}:{})});
    }}>
      <option value="">{ui('Unlinked')}</option>
      {studio.development?.items.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
    </select></label>
    {item&&<label>{ui('Visual reference')}<select value={p.versionId??''} onChange={e=>edit({versionId:e.target.value||undefined})}>
      <option value="">{ui('Identity only')}</option>
      {item.versions.map(v=><option key={v.id} value={v.id} disabled={!!v.approval&&withdrawn(studio,v.approval.id)}>
        {versionLabel(v)} · {v.approval?roleLabel(v.approval.role):ui('Temporary draft')}
      </option>)}
    </select></label>}
    {v&&!v.approval&&<small className="kit-alert">{ui('Temporary draft')}</small>}
    {v?.approval&&withdrawn(studio,v.approval.id)&&<small className="kit-alert">{ui('Withdrawn')}</small>}
  </div>;
}
export function SetLabels({s,studio,patch}:{s:CameraScene;studio:ProductionStudio;patch:(p:Partial<CameraScene>)=>void}) {
  const options=new Map<string,string>();
  for(const {item,approval} of designApprovals(studio.development).values()) {
    if(!['surface','design'].includes(approval.role)||withdrawn(studio,approval.id))continue;
    options.set(item.id+'/'+approval.role,item.name+' · '+roleLabel(approval.role));
  }
  return <div className="kit-detail">
    <div className="bar">{ui('Names on plan')}<span className="grow"/>
      <ToggleSwitch label={ui('Names on plan')} checked={s.planLabels!==false} onChange={planLabels=>patch({planLabels})}/></div>
    <div className="bar">{ui('Names in Blockout')}<span className="grow"/>
      <ToggleSwitch label={ui('Names in Blockout')} checked={s.guideLabels===true} onChange={guideLabels=>patch({guideLabels})}/></div>
    {s.set==='cinema'&&<label>{ui('Poster linked by shot')}
      <select data-testid="poster-design" value={s.posterItemId?s.posterItemId+'/'+s.posterRole:''} onChange={e=>{
        const [id,role]=e.target.value.split('/');patch({posterItemId:id||undefined,posterRole:role as CameraScene['posterRole']});
      }}>
        <option value="">{ui('Built-in artwork')}</option>
        {[...options].map(([key,name])=><option key={key} value={key}>{name}</option>)}
      </select>
    </label>}
  </div>;
}
