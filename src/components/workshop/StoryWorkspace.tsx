import {useAgentTools,appendText} from '../agent/agentBridge';
import React, {useEffect, useRef, useState} from 'react';
import { Aperture, ChevronLeft, ChevronRight, Film, PanelLeft, PanelRight, Plus, Redo2, Trash2, Undo2, X } from 'lucide-react';
import { ui } from '../../i18n';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { createLocalId } from '../../lib/localId';
import type { ProductionAsset, ProductionShot, ProductionStudio } from '../../models/assets';
import { frameToAudioSample, audioSampleToFrame, frameToSeconds, secondsToFrame } from '../../models/timebase';
import { designApprovals, shotDesigns, withdrawn } from '../../models/workshopDesign';
import {
  changeCut, createRehearsal, cueOverlap, intervals, movePanel, panelForShot, putBoard, readBoard,
  rollCut, totalFrames, type Beat, type Panel, type SceneBoard, type StoryPatch,
} from '../../models/storyBoard';
import { blockBoard, bindCamera, matchesBoard, sceneForBoard } from '../../models/storyCamera';
import { type CameraScene, MAX_WORKSHOP_SCENES } from '../../models/cameraLab';
import rehearsal from '../../../docs/virtual-production/v3/mali-cinema.previs.json';
import { useStoryPictures } from './useStoryPictures';
import { StoryMonitor } from './StoryMonitor';
import { StoryContinuity } from './StoryContinuity';
import { versionLabel } from './designLabels';
import { localImage } from './designRender';

type Props={
  projectId:string; studio:ProductionStudio; assets:ProductionAsset[]; sceneId?:string; onScene:(id:string)=>void;
  status:string; views:React.ReactNode; onChange:(patch:StoryPatch)=>void;
  buildShot:(id:string)=>ProductionShot; openShot:(id:string)=>void; openDesign:()=>void; openCamera:()=>void;
};
type Step={before:StoryPatch;after:StoryPatch;key?:string;time:number};

function NumberField({value,label,done,min=0,max=100000000,step=1,test}:{
  value:number;label:string;done:(v:number)=>void;min?:number;max?:number;step?:number;test?:string;
}) {
  const [text,set]=useState<string>();
  return <label>{label}<input type="number" data-testid={test} min={min} max={max} step={step} value={text??value}
    onFocus={e=>e.currentTarget.select()} onChange={e=>set(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape')set(undefined);}}
    onBlur={()=>{if(text&&Number.isFinite(+text)&&+text!==value)done(Math.min(max,Math.max(min,step===1?Math.round(+text):+text)));set(undefined);}}/></label>;
}
function Cue({c,b,shots,seek,update,remove}:{
  c:Beat; b:SceneBoard; shots:ProductionShot[]; seek:(n:number)=>void; update:(patch:Partial<Beat>,key?:string)=>void; remove:()=>void;
}) {
  return <div className="sb-beat" data-cue={c.id}>
    <div className="dw-row">
      <button type="button" onClick={()=>seek(audioSampleToFrame(c.from,b.fps))}>{ui('Go to beat')}</button>
      <span className="dw-spacer"/>
      <button type="button" aria-label={ui('Remove beat')} onClick={remove}><Trash2 size={15}/></button>
    </div>
    <textarea value={c.title} aria-label={ui('Beat or dialogue')} maxLength={2000} rows={2}
      onChange={e=>update({title:e.target.value},c.id)}/>
    <div className="dw-row sb-flex">
      <NumberField label={ui('In (s)')} value={c.from/48000} step={.001} max={(c.to-1)/48000} done={v=>update({from:Math.round(v*48000)})}/>
      <NumberField label={ui('Out (s)')} value={c.to/48000} step={.001} min={(c.from+1)/48000} done={v=>update({to:Math.round(v*48000)})}/>
    </div>
    <small>{ui('{0}–{1} samples',c.from,c.to)}</small>
    <div className="sb-grid">{shots.map(p=><button type="button" key={p.id} aria-pressed={c.shotIds.includes(p.id)}
      onClick={()=>update({shotIds:c.shotIds.includes(p.id)?c.shotIds.filter(id=>id!==p.id):[...c.shotIds,p.id]})}>{p.title}</button>)}</div>
    <button type="button" className="dw-quiet" onClick={()=>update({shotIds:cueOverlap(b,c)})}>{ui('Select shots in this range')}</button>
  </div>;
}
export default function StoryWorkspace({projectId,studio:s,assets,sceneId,onScene,status,views,onChange,buildShot,openShot,openDesign,openCamera}:Props) {
  const [left,setLeft]=useState(true),[right,setRight]=useState(true);
  const [error,warn]=useState(''),[playhead,seek]=useState(0),[page,side]=useState<'shot'|'design'>('shot');
  const [drag,begin]=useState<number>(),[poster,selectPoster]=useState<string>();
  const transport=useRef<(n:number)=>void>();
  const jump=(n:number)=>transport.current?transport.current(n):seek(n);
  const stack=useRef<{undo:Step[];redo:Step[]}>({undo:[],redo:[]});
  const scene=s.scenes.find(c=>c.id===sceneId)??s.scenes[0];
  const b=readBoard(s,scene?.id),cut=b.cuts[b.active], rows=intervals(cut);
  const shots=s.shots.filter(p=>p.sceneId===scene?.id);
  const absent=shots.filter(p=>!cut.some(o=>o.shotId===p.id));
  const total=totalFrames(cut), frame=Math.max(0,Math.min(playhead,total-1));
  const index=rows.findIndex(p=>frame<p.end), panel=rows[index], shot=shots.find(p=>p.id===panel?.shotId);
  const camera=sceneForBoard(s,b), binding=b.cameras.find(c=>c.shotId===shot?.id);
  const pictures=useStoryPictures(projectId,s,b,assets);
  const strip=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const el=strip.current,card=el?.children[index];
    if(!card)return;
    const bounds=el.getBoundingClientRect(),shot=card.getBoundingClientRect();
    if(shot.left<bounds.left||shot.right>bounds.right)el.scrollLeft+=shot.left-bounds.left-(el.clientWidth-shot.width)/2;
  },[index,b.active,b.sceneId]);
  const other=b.active==='A'?'B':'A';
  const linked=camera&&matchesBoard(camera,b);
  const approvals=[...designApprovals(s.development).values()].filter(r=>r.item.kind==='prop'&&!withdrawn(s,r.approval.id));
  const master=assets.find(a=>a.id===b.master?.assetId);
  const available=master?.metadata.duration-(b.master?.startSample??0)/48000;
  const chosenPoster=poster??approvals[0]?.approval.id??'';
  function safe(fn:()=>void) {
    try{warn('');fn();}catch(e){warn(ui(e.message));}
  }
  function apply(after:StoryPatch,key?:string) {
    const keys=Object.keys(after);
    const before=Object.fromEntries(keys.map(k=>[k,s[k]]));
    const h=stack.current, last=h.undo.at(-1),time=Date.now();
    if (key&&key===last?.key&&time-last.time<1000&&Object.keys(last.after).join()===keys.join()){
      last.after=after;last.time=time;
    }else h.undo=[...h.undo.slice(-39),{before,after,key,time}];
    h.redo=[];warn('');onChange(after);
  }
  function step(back:boolean) {
    const h=stack.current,from=back?h.undo:h.redo,to=back?h.redo:h.undo;
    const last=from.at(-1);
    if(!last)return;
    const expected=back?last.after:last.before;
    if(Object.keys(expected).some(k=>s[k]!==expected[k]&&JSON.stringify(s[k])!==JSON.stringify(expected[k]))) {
      warn(ui('The saved scene changed in another editor. Draft retained. Review the other edits before reloading.'));return;
    }
    to.push(from.pop());onChange(back?last.before:last.after);
  }
  function edit(board:SceneBoard,key?:string) {apply({storyboard:putBoard(s,board)},key);}
  function updateShot(patch:Partial<ProductionShot>) {
    apply({shots:s.shots.map(p=>p.id===shot.id?{...p,...patch}:p)},shot.id+Object.keys(patch)[0]);
  }
  function updatePanel(patch:Partial<Panel>) {
    edit(changeCut(b,cut.map((p,i)=>i===index?{...p,...patch}:p)));
  }
  function move(from:number,to:number) {
    const next=movePanel(b,from,to);
    edit(next);jump(intervals(next.cuts[b.active])[to].first);
  }
  function addShot() {
    const current=scene??{id:createLocalId(),title:ui('Scene {0}',1),notes:''};
    const p=buildShot(current.id);
    if(!p)return;
    const board=readBoard(s,current.id), row=panelForShot(p,board.fps);
    const next={...board,cuts:{A:[...board.cuts.A,row],B:[...board.cuts.B,row]}};
    apply({shots:[...s.shots,p],...(!scene?{scenes:[current]}:{}),storyboard:putBoard(s,next)});
    seek(total);onScene(current.id);side('shot');
  }
  function addExample() {
    const camera=structuredClone(rehearsal.scene) as CameraScene;
    camera.id=createLocalId();
    const poster=approvals.find(r=>r.approval.id===chosenPoster);
    if(poster) {camera.posterItemId=poster.item.id;camera.posterRole=poster.approval.role;}
    const target={id:createLocalId(),title:camera.title,notes:camera.idea};
    const patch=createRehearsal(s,buildShot,target,camera.shots.map(k=>({
      title:k.name,action:k.action,camera:ui('{0} mm',k.start.mm),
    })),chosenPoster||undefined);
    const board=patch.storyboard.scenes.at(-1);
    board.cameras=board.cuts.A.map((p,i)=>({shotId:p.shotId,sceneId:camera.id,cameraId:camera.shots[i].id}));
    apply({...patch,workshop:{...s.workshop,version:1,activeId:camera.id,scenes:[...(s.workshop?.scenes??[]),camera]}});
    onScene(target.id);seek(0);side(chosenPoster?'design':'shot');
  }
  function open3D(fork:boolean) {
    if(fork||!camera)apply(blockBoard(s,b));
    else onChange({workshop:{...s.workshop,activeId:camera.id}});
    openCamera();
  }
  const example=<div className="sb-example">
    <h4>{ui('Last show at the cinema')}</h4>
    <p className="dw-help">{ui('Rehearse three shots and two cuts with the same dialogue cue. A new scene and cameras will be added.')}</p>
    {approvals.length>0&&<label>{ui('Poster for A and C')}<select data-testid="example-poster" value={chosenPoster} onChange={e=>selectPoster(e.target.value)}>
      <option value="">{ui('No linked design')}</option>
      {approvals.map(r=><option key={r.approval.id} value={r.approval.id}>{r.item.name} · {versionLabel(r.version)}</option>)}
    </select></label>}
    <button type="button" data-testid="story-example" disabled={s.scenes.length>=100||s.shots.length>997||(s.workshop?.scenes.length??0)>=MAX_WORKSHOP_SCENES}
      onClick={()=>safe(addExample)}><Film size={15}/>{ui('Add cinema rehearsal')}</button>
  </div>;
  useAgentTools({
    area:'Story Board',priority:3,label:[scene?.title,shot?.title].filter(Boolean).join(' · '),
    revision:[s,scene?.id,index,frame,drag],blocked:drag!=null,
    summary:[scene?.title,scene?.notes,shot?.title,shot?.action,shot?.dialogue].filter(Boolean).join('\n'),
    actions:{
      ...(index>0&&{prevShot:()=>jump(rows[index-1].first)}),
      ...(index>=0&&index+1<rows.length&&{nextShot:()=>jump(rows[index+1].first)}),
      ...(shot&&{shotNotes:value=>{
        const next=appendText(shot.action,value);
        if(next.length>10000)throw Error('Action too long');
        updateShot({action:next});setRight(true);side('shot');
      }}),
      ...(frame>0&&{previousFrame:()=>jump(frame-1)}),
      ...(frame+1<total&&{nextFrame:()=>jump(frame+1)}),
      ...(stack.current.undo.length>0&&{undo:()=>step(true)}),
      showReview:()=>setRight(true),expandNotes:()=>setLeft(true),
    },
  });
  return <div className="draft-workshop story-workspace" data-testid="story-workspace">
    <div className="dw-head">{views}
      <button type="button" aria-label={ui('Story and beats')} aria-pressed={left} onClick={()=>setLeft(!left)}><PanelLeft size={16}/></button>
      {!!scene&&<select aria-label={ui('Scene')} value={scene.id} onChange={e=>{onScene(e.target.value);seek(0);}}>
        {s.scenes.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}
      </select>}
      <button type="button" disabled={s.scenes.length>=100} onClick={()=>{
        const id=createLocalId();apply({scenes:[...s.scenes,{id,title:ui('Scene {0}',s.scenes.length+1),notes:''}]});onScene(id);seek(0);
      }}><Plus size={14}/>{ui('Scene')}</button>
      <span className="dw-spacer">{status}</span>
      <button type="button" data-testid="story-undo" title={ui('Undo')} aria-label={ui('Undo')} disabled={!stack.current.undo.length} onClick={()=>step(true)}><Undo2 size={16}/></button>
      <button type="button" title={ui('Redo')} aria-label={ui('Redo')} disabled={!stack.current.redo.length} onClick={()=>step(false)}><Redo2 size={16}/></button>
      <button type="button" aria-label={ui('Shot inspector')} aria-pressed={right} onClick={()=>setRight(!right)}><PanelRight size={16}/></button>
    </div>
    {error&&<div role="alert" className="dw-error">{error}<button type="button" aria-label={ui('Dismiss')} onClick={()=>warn('')}><X size={16}/></button></div>}
    <div className="sb-body">
      {left&&scene&&<aside className="sb-side sb-left" key={scene?.id}>
        {scene&&<>
          <label>{ui('Scene name')}<input maxLength={200} value={scene.title} onChange={e=>apply({scenes:s.scenes.map(c=>c===scene?{...c,title:e.target.value}:c)},scene.id+'title')}/></label>
          <label>{ui('Scene notes')}<textarea maxLength={10000} value={scene.notes} onChange={e=>apply({scenes:s.scenes.map(c=>c===scene?{...c,notes:e.target.value}:c)},scene.id+'notes')}/></label>
          <hr/>
          <label>{ui('Master audio')}<select data-testid="story-master" value={b.master?.assetId??''}
            onChange={e=>edit({...b,master:e.target.value?{assetId:e.target.value,startSample:0}:undefined})}>
            <option value="">{ui('Silent rehearsal')}</option>
            {assets.filter(a=>a.kind==='audio').map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
          </select></label>
          {master&&<>
            <NumberField label={ui('Source start (s)')} value={b.master.startSample/48000} step={.001} max={master.metadata.duration||86400}
              done={v=>edit({...b,master:{...b.master,startSample:Math.round(v*48000)}})}/>
            <div className="dw-row" data-testid="story-guide-only">
              <span>{ui('Guide only')}</span><span className="dw-spacer"/>
              <ToggleSwitch label={ui('Guide only')} checked={!!b.master.guide}
                onChange={guide=>edit({...b,master:{...b.master,guide}})}/>
            </div>
            {b.master.guide&&<p className="dw-help">{ui('New animatics use this audio for rehearsal. The final mix excludes it.')}</p>}
            {available+.00001<frameToSeconds(total,b.fps)&&<p className="dw-warning">{ui('The master ends before the picture.')}</p>}
          </>}
          <div className="dw-heading"><h3>{ui('Beats')}</h3>
            <button type="button" disabled={b.beats.length>=2000} data-testid="new-beat" onClick={()=>{
              const from=frameToAudioSample(frame,b.fps),to=frameToAudioSample(panel?.end??secondsToFrame(3,b.fps),b.fps);
              edit({...b,beats:[...b.beats,{id:createLocalId(),title:'',from,to,shotIds:shot?[shot.id]:[]}]});
            }}><Plus size={14}/>{ui('Beat')}</button>
          </div>
          {b.beats.map(c=><React.Fragment key={c.id}><Cue c={c} shots={shots} b={b} seek={jump}
            update={(patch,key)=>edit({...b,beats:b.beats.map(x=>x===c?{...x,...patch}:x)},key)}
            remove={()=>edit({...b,beats:b.beats.filter(x=>x!==c)})}/></React.Fragment>)}
          <hr/>
        </>}
        {shot&&example}
      </aside>}
      <main className="sb-center">
        {shot?<><div className="dw-row sb-actions">
          {(['A','B'] as const).map(k=><button type="button" key={k} data-story-cut={k} aria-pressed={b.active===k} onClick={()=>edit({...b,active:k})}>{ui('Cut {0}',k)}</button>)}
          <small>{total} · {b.fps} fps</small>
          <span className="dw-spacer"/>
          <button type="button" data-testid="story-camera" className="dw-primary" onClick={()=>safe(()=>open3D(false))}>
            <Aperture size={15}/>{camera?ui('Open cameras'):ui('Block in 3D')}</button>
        </div>
        {camera&&!linked&&<div className="sb-notice">{ui('Camera timing or order differs. Keep the original or create a retimed copy.')}
          <button type="button" data-testid="retime-camera-copy" onClick={()=>safe(()=>open3D(true))}>{ui('Copy for cut {0}',b.active)}</button></div>}
        <React.Fragment key={b.sceneId}><StoryMonitor projectId={projectId} b={b} studio={s} assets={assets} shot={shot} panel={panel} frame={frame} seek={seek} transport={transport}/></React.Fragment>
        <div className="sb-strip" ref={strip}>
          {rows.map((row,i)=>{
            const p=shots.find(v=>v.id===row.shotId);
            const a=assets.find(a=>a.id===(row.stillId||p.storyboardAssetId||shotDesigns(s,p)[0]?.approval.assetId));
            const cameraCard=!row.draftId&&!row.stillId&&!p.storyboardAssetId&&pictures.get('camera/'+p.id);
            const picture=row.draftId?pictures.get('draft/'+row.draftId):cameraCard||(a&&localImage(a)?a.url:undefined);
            return <button type="button" key={p.id} data-story-panel={i} aria-pressed={i===index}
              style={{flexGrow:row.frames}} draggable onDragStart={e=>{begin(i);e.dataTransfer.setData('text/plain',p.id);}} onDragOver={e=>e.preventDefault()}
              onDrop={e=>{e.preventDefault();if(drag!=null)move(drag,i);begin(undefined);}} onDragEnd={()=>begin(undefined)}
              onClick={()=>jump(row.first)}>
              {picture?<span className="sb-contact"><img alt="" draggable={false} src={picture}/>
                {cameraCard&&<em data-testid="panel-camera">{ui('3D')}</em>}{row.draftId&&<em>{ui('Draft')}</em>}</span>
                :<span className="sb-num">{String(i+1).padStart(2,'0')}</span>}
              <span>{p.title}</span><small>{row.first}–{row.end-1} · {row.frames}</small>
            </button>;
          })}
        </div>
        <div className="dw-row sb-actions">
          <button type="button" aria-label={ui('Move shot left')} disabled={index===0} onClick={()=>move(index,index-1)}><ChevronLeft size={16}/></button>
          <button type="button" aria-label={ui('Move shot right')} disabled={index===cut.length-1} onClick={()=>move(index,index+1)}><ChevronRight size={16}/></button>
          <button type="button" data-testid="add-story-shot" disabled={s.shots.length>=1000} onClick={addShot}><Plus size={14}/>{ui('Add shot')}</button>
          <span className="dw-spacer"/>
          <button type="button" title={ui('Remove from this cut only')} onClick={()=>edit(changeCut(b,cut.filter(p=>p!==cut[index])))}>{ui('Omit from {0}',b.active)}</button>
        </div>
        <details className="sb-copy"><summary>{ui('Compare with cut {0}',other)}</summary>
          {intervals(b.cuts[other]).map(p=><p key={p.shotId}>{shots.find(v=>v.id===p.shotId).title} · {p.first}–{p.end-1}</p>)}
          <button type="button" onClick={()=>{if(window.confirm(ui('Replace cut {0} with a copy of {1}?',other,b.active))) edit({...b,cuts:{...b.cuts,[other]:cut.map(p=>({...p}))}});}}>{ui('Copy {0} to {1}',b.active,other)}</button>
        </details></>:<div className="sb-start">
          <Film size={36}/><h2>{ui('Build a scene over one soundtrack')}</h2>
          <p>{ui('Arrange your shots, try another cut and keep the dialogue in time.')}</p>
          <button type="button" className="dw-primary" disabled={s.shots.length>=1000} onClick={addShot}><Plus size={16}/>{ui('Add shot')}</button>
          {scene&&!!b.cuts[other].length&&<button type="button" onClick={()=>edit({...b,active:other})}>{ui('Cut {0}',other)}</button>}
          {example}
        </div>}
        {absent.length>0&&<div className="sb-grid">
          {absent.map(p=><button key={p.id} type="button" onClick={()=>{edit(changeCut(b,[...cut,panelForShot(p,b.fps)]));seek(total);}}><Plus size={14}/>{p.title}</button>)}
        </div>}
      </main>
      {right&&shot&&<aside className="sb-side sb-right" key={shot.id}>
        <div className="dw-row sb-flex">
          <button type="button" aria-pressed={page==='shot'} onClick={()=>side('shot')}>{ui('Shot')}</button>
          <button type="button" data-testid="continuity" aria-pressed={page==='design'} onClick={()=>side('design')}>{ui('Continuity')}</button>
        </div>
        {page==='design'?<StoryContinuity s={s} b={b} shot={shot} assets={assets}
            apply={apply} openDesign={openDesign}/>:<>
          <label>{ui('Shot name')}<input value={shot.title} maxLength={200} onChange={e=>updateShot({title:e.target.value})}/></label>
          <div className="dw-row sb-flex">
            <NumberField label={ui('Frames')} min={2} max={secondsToFrame(300,b.fps)} value={panel.frames} done={frames=>{updatePanel({frames});jump(panel.first);}}/>
            {rows[index+1]&&<NumberField label={ui('Roll cut at')} test="roll-cut" min={Math.max(panel.first+2,rows[index+1].end-secondsToFrame(300,b.fps))}
              max={Math.min(rows[index+1].end-2,panel.first+secondsToFrame(300,b.fps))} value={panel.end}
              done={n=>safe(()=>{edit(rollCut(b,index,n));jump(panel.first);})}/>}
          </div>
          <p className="dw-help">{ui('Rolling moves the cut between two shots. The scene duration and sound stay fixed.')}</p>
          <label>{ui('Board picture')}<select value={panel.draftId?'d/'+panel.draftId:panel.stillId?'i/'+panel.stillId:''}
            onChange={e=>{const v=e.target.value;updatePanel({draftId:v.startsWith('d/')?v.slice(2):undefined,stillId:v.startsWith('i/')?v.slice(2):undefined});}}>
            <option value="">{ui('Linked design or camera')}</option>
            {assets.filter(a=>localImage(a)).map(a=><option key={a.id} value={'i/'+a.id}>{a.name}</option>)}
            {s.development?.items.flatMap(item=>item.versions.filter(v=>!v.approval||v.id===panel.draftId).map(v=>
              <option key={v.id} value={'d/'+v.id}>{ui('Temporary draft')} · {item.name} · {versionLabel(v)}</option>))}
          </select></label>
          <label>{ui('Camera shot')}<select value={binding?JSON.stringify([binding.sceneId,binding.cameraId]):''} onChange={e=>{
            const [id,k]=JSON.parse(e.target.value||'[]');safe(()=>edit(bindCamera(s,b,shot.id,id,k)));
          }}>
            <option value="">{ui('Unlinked')}</option>
            {s.workshop?.scenes.flatMap(c=>c.shots.map((k,i)=>
              <option key={c.id+'/'+k.id} value={JSON.stringify([c.id,k.id])}>{c.title} / {k.name||ui('Shot {0}',i+1)}</option>))}
          </select></label>
          {binding&&!s.workshop?.scenes.some(c=>c.id===binding.sceneId&&c.shots.some(k=>k.id===binding.cameraId))&&
            <p className="dw-warning">{ui('Camera shot missing. Relink it before publishing.')}</p>}
          <label>{ui('Action')}<textarea maxLength={10000} value={shot.action} onChange={e=>updateShot({action:e.target.value})}/></label>
          <label>{ui('Dialogue')}<textarea maxLength={10000} value={shot.dialogue} onChange={e=>updateShot({dialogue:e.target.value})}/></label>
          <label>{ui('Camera')}<input maxLength={10000} value={shot.camera} onChange={e=>updateShot({camera:e.target.value})}/></label>
          <button type="button" onClick={()=>openShot(shot.id)}>{ui('Open in Board')}</button>
        </>}
      </aside>}
    </div>
  </div>;
}
