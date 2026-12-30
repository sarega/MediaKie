import React, { useState } from 'react';
import { ArrowUpRight, Box, Check, CheckCircle2, Copy, Link2Off, Plus, Sparkles } from 'lucide-react';
import { ui, uiDate } from '../../i18n';
import { assistantNames } from '../../models/workshopAgent';
import { createLocalId } from '../../lib/localId';
import type { ProductionAsset, ProductionShot, ProductionStudio } from '../../models/assets';
import {
  withdrawn, designApprovals, designRoles, hasArtwork, studyKinds, suggestedStudy, assignDesign, MAX_VERSIONS,
  type DesignItem, type DesignRole, type DesignVersion, type StudyKind,
} from '../../models/workshopDesign';
import { roleLabel, studyLabel, versionLabel } from './designLabels';
import { localImage } from './designRender';

export type BoardPatch = Partial<Pick<ProductionStudio,'development'|'shots'|'scenes'>>;
export interface ShotTools {
  studio: ProductionStudio;
  assets: ProductionAsset[];
  buildShot: (scene: string)=>ProductionShot | undefined;
  openShot: (id: string)=>void;
  onImageTo3D?: (url: string)=>void;
  onChange: (patch: BoardPatch)=>void;
}
type VersionProps = {item: DesignItem; version: DesignVersion};
export function ApprovedShots({ item, version: v, assets, studio, onChange, buildShot, openShot, onFork, onError, onImageTo3D }:
  ShotTools & VersionProps & {onFork: ()=>void; onError:(message:string)=>void}) {
  const [targets,setTargets] = useState<string[]>([]);
  const [sceneId,setSceneId] = useState('');
  const scene = studio.scenes.find(s=>s.id===sceneId) ?? studio.scenes[0];
  const {approval} = v;
  const retired=withdrawn(studio,approval.id);
  const asset = assets.find(a=>a.id===approval.assetId);
  const index = designApprovals(studio.development);
  function findUse(shot: ProductionShot) {
    return shot.workshopUses?.map(u=>index.get(u.approvalId))
      .find(r=>r?.item.id===item.id && r.approval.role===approval.role);
  }
  const chosen = studio.shots.filter(s=>targets.includes(s.id) && findUse(s)?.version.id!==v.id);
  const replacing = chosen.filter(findUse);
  const pinned = studio.shots.filter(s=>findUse(s)?.version.id===v.id);
  function addShot() {
    const target = scene ?? { id:createLocalId(), title:ui('Scene {0}',1), notes:'' };
    const shot = buildShot(target.id);
    if (!shot) return;
    onChange({shots:[...studio.shots,shot],...(!scene ? {scenes:[target]} : {})});
    setTargets([...targets,shot.id]);
  }
  function unlink(id: string) {
    onChange({shots:studio.shots.map(s=>s.id===id
      ? {...s,workshopUses:s.workshopUses.filter(u=>u.approvalId!==approval.id)} : s)});
    setTargets(targets.filter(v=>v!==id));
  }
  return <>
    <div className="dw-heading">
      <h3 className="dw-success"><CheckCircle2 size={16}/>{retired?ui('Withdrawn'):ui('Approved')}</h3>
      <span>{uiDate(approval.approvedAt,true)}</span>
    </div>
    {asset && localImage(asset) && <img className="dw-approved-image" src={asset.url}
      alt={ui('Approved image for {0}',item.name)} data-testid="approved-sketch"/>}
    <p className="dw-title">{roleLabel(approval.role)} · {versionLabel(v)}</p>
    <div className="dw-row dw-approval-actions">
      <button type="button" className="dw-wide" data-tip={ui('This image is locked. A new draft keeps the existing shot guides intact.')}
        data-testid="fork-approval" disabled={item.versions.length>=MAX_VERSIONS}
        onClick={onFork}><Copy size={15}/>{ui('Start a new draft')}</button>
      {!retired && onImageTo3D && asset && localImage(asset) &&
        <button type="button" data-testid="approved-to-3d" data-tip={ui('Use this image as the front view in 3D')}
          aria-label={ui('Image → 3D')} onClick={()=>onImageTo3D(asset.url)}>
          <Box size={16}/>{ui('3D')}
        </button>}
    </div>
    <hr/>
    <div className="dw-heading">
      <h3>{ui('Board shots')}</h3>
      <span data-testid="pinned-count">{ui('{0} linked',pinned.length)}</span>
    </div>
    <small className="dw-help">{ui('Local guide')}</small>
    <div className="dw-row dw-add-shot">
      {studio.scenes.length>1 && <select value={scene.id} aria-label={ui('Scene for new shot')} onChange={e=>setSceneId(e.target.value)}>
        {studio.scenes.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}
      </select>}
      <button type="button" disabled={studio.shots.length>=1000} data-testid="new-board-shot" onClick={addShot}><Plus size={15}/>{ui('Add shot')}</button>
    </div>
    {studio.scenes.map(s=>{
      const shots = studio.shots.filter(shot=>shot.sceneId===s.id);
      if (!shots.length) return null;
      return <div key={s.id} className="dw-shot-list">
        <h4>{s.title}</h4>
        {shots.map(shot=>{
          const use = findUse(shot), here = use?.version.id===v.id, selected = targets.includes(shot.id);
          return <div className="dw-row" key={shot.id}>
            <button type="button" data-shot-target={shot.id} data-linked={here} disabled={here||retired||shot.lockDesigns}
              aria-pressed={here || selected} onClick={()=>setTargets(selected ? targets.filter(id=>id!==shot.id) : [...targets,shot.id])}>
              {(here || selected) && <Check size={14}/>}
              <span className="dw-ellipsis">{shot.title}</span>
              {use && <small>{versionLabel(use.version)}</small>}
            </button>
            {here && <button type="button" data-unlink-shot={shot.id} disabled={shot.lockDesigns} title={ui('Unlink from shot')}
              aria-label={ui('Unlink from {0}',shot.title)} onClick={()=>unlink(shot.id)}><Link2Off size={15}/></button>}
            <button type="button" aria-label={ui('Open {0} in Board',shot.title)} title={ui('Open in Board')}
              data-open-shot={shot.id} onClick={()=>openShot(shot.id)}><ArrowUpRight size={16}/></button>
          </div>;
        })}
      </div>;
    })}
    {!!replacing.length && <p className="dw-warning">{ui('Replace the same role in {0} selected shots. The new version starts with sending off.',replacing.length)}</p>}
    {pinned.length<studio.shots.length && <>
      <button type="button" className="dw-primary dw-wide" data-testid="pin-design" data-tip={ui('Link as a local guide. Sending to a model stays off until enabled in the shot.')} disabled={!chosen.length||retired||chosen.some(s=>s.lockDesigns)}
        onClick={()=>{
          try {
            onChange({shots:assignDesign(studio,approval.id,chosen.map(s=>s.id))});
            setTargets([]);
          } catch(e) {onError(ui(e.message));}
        }}>{ui('Link to {0} shots',chosen.length)}</button>
      {!!chosen.length && <button type="button" className="dw-quiet dw-wide" onClick={()=>setTargets([])}>{ui('Clear selection')}</button>}
    </>}
  </>;
}

export function LocalStudy({item, version: v, onDirection, onStudy, onApprove}: VersionProps & {
  onDirection: (value: string)=>void;
  onStudy: (study: StudyKind)=>void;
  onApprove: (role: DesignRole)=>void;
}) {
  const [choice,setChoice] = useState<StudyKind>();
  const [role,setRole] = useState<DesignRole>('design');
  const selected = v.sources.filter(s=>s.enabled);
  const kind = choice ?? suggestedStudy(v.direction);
  const valid = hasArtwork(v);
  const needsPictures = kind==='layout' && selected.filter(s=>s.role==='picture').length<2;
  const full = item.versions.length+2>MAX_VERSIONS;
  return <>
    <div className="dw-heading"><h3>{ui('Quick studies')}</h3><span>{ui('Local only')}</span></div>
    {!!v.note.trim() && <details><summary>{ui('Reference note')}</summary><p>{v.note}</p></details>}
    <label className="dw-control">{ui('Direction')}
      <textarea data-testid="sketch-direction" rows={3} maxLength={2000} value={v.direction}
        placeholder={ui('Try warm and cool light…')} onChange={e=>{setChoice(undefined);onDirection(e.target.value);}}/>
    </label>
    <label className="dw-control">{ui('Treatment')}
      <select data-testid="local-treatment" value={kind} onChange={e=>setChoice(e.target.value as StudyKind)}>
        {studyKinds.map(k=><option key={k} value={k}>{studyLabel(k)}</option>)}
      </select>
    </label>

    <button type="button" data-testid="local-study" data-tip={ui('Keywords suggest a preset. Both drafts are made here, without uploads or credits.')} className="dw-primary dw-wide" disabled={!valid || needsPictures || full}
      onClick={()=>onStudy(kind)}><Sparkles size={16}/>{ui('Create A/B')}</button>
    {full ? <p className="dw-warning">{ui('This design has reached its version limit.')}</p>
      : needsPictures ? <p className="dw-warning">{ui('Select at least two pictures for a layout study.')}</p>
      : !valid && <p className="dw-help">{ui('Choose a picture or sketch some lines first.')}</p>}
    <hr/>
    <label className="dw-control">{ui('Approved for')}
      <select data-testid="approval-role" value={role} onChange={e=>setRole(e.target.value as DesignRole)}>
        {designRoles.map(r=><option key={r} value={r}>{roleLabel(r)}</option>)}
      </select>
    </label>
    {v.crop && <p className="dw-help">{ui('Only the marked area · {0} × {1} px',v.crop.width,v.crop.height)}</p>}
    <button type="button" data-testid="approve-design" data-tip={v.crop?undefined:ui('Full canvas · Use Approval area to save just one detail.')} className="dw-wide dw-approve" disabled={!valid || !item.name.trim()}
      onClick={()=>onApprove(role)}><CheckCircle2 size={16}/>{v.crop ? ui('Approve marked area') : ui('Approve full canvas')}</button>
    {v.proposal && <details>
      <summary>{ui('Original request')}</summary>
      <p>{v.proposal.kind==='agent' ? assistantNames[v.proposal.agent]+' · '+v.proposal.model : studyLabel(v.proposal.kind)} · {v.proposal.variant}</p>
      <p>{v.proposal.direction}</p><p>{v.proposal.note}</p>
    </details>}
  </>;
}
