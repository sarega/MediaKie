import {useAgentTools,appendText} from '../agent/agentBridge';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {ReferenceDrawer} from './ReferenceDrawer';
import { TabletPair } from './TabletPair';
import {addTabletBatch} from '../../models/tabletSketch';
import { ArrowRight, Bot, Tablet, Check, PanelLeft, PanelRight, SlidersHorizontal, Plus, Redo2, Undo2, X } from 'lucide-react';
import { ui } from '../../i18n';
import { workspaceDialog } from '../../ui/workspaceDialog';
import type { ProductionAsset } from '../../models/assets';
import {
  hasArtwork, activeDesign, attachSources, branchDesign, changeVersion, designVersion, itemKinds,
  MAX_DESIGNS, MAX_SOURCES, newDesign, putDesign, type DesignItem, type DesignRole, type DesignVersion, type StudyKind,
} from '../../models/workshopDesign';
import { approvedBitmap, loadDesignImage } from './designRender';
import { kindLabel, versionLabel } from './designLabels';
import { posterExample } from './designExample';
import { DesignSources } from './DesignSources';
import { SketchCanvas } from './SketchCanvas';
import { DesignVersions } from './DesignVersions';
import { ApprovedShots, LocalStudy, type BoardPatch, type ShotTools } from './DesignReview';
import { WorkshopAgent } from './WorkshopAgent';
import { receiveAgentDrafts } from '../../models/workshopAgent';

type Props = ShotTools & {
  projectId: string;
  starterDesign?:DesignItem;
  unsentMessages?:Map<string,string>;
  incoming?:import('../../models/workshopSources').SampleRequest;
  revision: number;
  prepareAgent: (item:DesignItem)=>Promise<number>;
  openSettings?: ()=>void;
  views: React.ReactNode;
  status: string;
  busy: boolean;
  storeFiles: (files: File[], approval?: {versionId:string; role:DesignRole}) => Promise<{ids:string[];assets:ProductionAsset[]}>;
};
type Step = {before: BoardPatch; after: BoardPatch; group?: string; time: number};

function useImageLoader(assets: ProductionAsset[]) {
  const cache = useRef(new Map<string,Promise<HTMLCanvasElement>>());
  // A catalog revision normally changes no URLs. Avoid decoding all pictures
  // or resetting a live stroke every time a draft autosaves.
  const signature = JSON.stringify(assets.filter(a=>a.kind==='image').map(a=>[a.id,a.url]));
  return useMemo(()=>{
    const local = new Map(assets.map(a=>[a.id,a]));
    return (id: string)=>{
      const asset = local.get(id);
      const key = id+'|'+asset?.url;
      if (!cache.current.has(key)) {
        if (cache.current.size>=24) cache.current.delete(cache.current.keys().next().value);
        cache.current.set(key,loadDesignImage(asset).catch(e=>{cache.current.delete(key);throw e;}));
      }
      return cache.current.get(key);
    };
  },[signature]);
}

export default function DraftWorkshop({onImageTo3D,views,starterDesign,unsentMessages,incoming,status,studio,assets,busy,onChange,buildShot,openShot,storeFiles,projectId,revision,prepareAgent,openSettings}: Props) {
  const d = studio.development;
  const [starter] = useState(()=>starterDesign??newDesign(ui('Design {0}',1)));
  const item = activeDesign(d) ?? starter;
  const v = designVersion(item);
  type StepView = 'idea' | 'sketch' | 'review';
  const [step,setStep]=useState<StepView>(()=>incoming?'idea':v.approval?'review':hasArtwork(v)?'sketch':'idea');
  const [expanded,setExpanded]=useState(false);
  const [left,setLeft] = useState(true);
  const [right,setRight] = useState(true);
  const [tablet,pairTablet]=useState('');
  const [agentOpen,setAgentOpen] = useState(false);
  const [agentUsed,setAgentUsed] = useState(false);
  const [floating,setFloating] = useState(false);
  const [agentCount,setAgentCount] = useState(0);
  const [compare,setCompare] = useState<string|DesignVersion>();
  const other = typeof compare==='object' ? compare : item.versions.find(e=>e.id===compare && e.id!==v.id);
  const showAgent=(open:boolean)=>{
    setAgentOpen(open);
    if(open)setAgentUsed(true);
    if(!open || !floating)setRight(true);
    if(typeof compare==='object')setCompare(undefined);
  };
  function focusStep(next:StepView) {
    if(agentOpen&&!floating)showAgent(false);
    if(next!=='sketch')setCompare(undefined);
    setExpanded(false);
    setLeft(true);
    setRight(true);
    setStep(next);
  }
  useEffect(()=>{if(incoming)setStep('idea');},[incoming]);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState('');
  const [dragging,setDragging] = useState(false);
  const working = useRef(false);
  const mounted = useRef(true);
  const history = useRef<{past:Step[]; future:Step[]}>({past:[],future:[]});
  const current = useRef(d);
  current.current = d;
  const load = useImageLoader(assets);
  const blocked = pending || busy;
  const canEdit = !blocked && !v.approval && !other;
  const canUndoInk = !v.approval && !!v.strokes.length;
  const actions = history.current;
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  useEffect(()=>{setError('');setCompare(undefined);},[item.id,v.id,v.approval?.id]);

  function commit(after: BoardPatch, group?: string) {
    const before: BoardPatch = {};
    for (const key of Object.keys(after) as (keyof BoardPatch)[]) Object.assign(before,{[key]:studio[key]});
    const last = actions.past.at(-1);
    const time = Date.now();
    if (group && last?.group===group && last.after.development===d && time-last.time<900) {
      last.after = after; last.time = time;
    } else {
      actions.past.push({before,after,group,time});
      if (actions.past.length>80) actions.past.shift();
    }
    actions.future = [];
    setError('');
    onChange(after);
  }
  function saveItem(next: DesignItem, group?: string) {
    if (next===item) return;
    try {commit({development:putDesign(d,next)},group);}
    catch(e) {setError(ui(e.message));}
  }
  function edit(patch: Parameters<typeof changeVersion>[1], group?: string) {
    if (canEdit) saveItem(changeVersion(item,patch),group);
  }
  function travel(redo=false) {
    if (blocked || working.current) return;
    const from = redo ? actions.future : actions.past;
    const to = redo ? actions.past : actions.future;
    let step = from.pop();
    // Ink is durable. On reopening an editable draft its last stroke can
    // still be undone even without an in-memory history.
    if (!step && !redo && canUndoInk) step = {
      before:{development:putDesign(d,changeVersion(item,{strokes:v.strokes.slice(0,-1)}))},
      after:{development:d},time:0,
    };
    if (!step) return;
    const expected = redo ? step.before : step.after;
    // Selection can change while inspecting a version. Discard stale history
    // if the underlying material or shot list has since changed elsewhere.
    const material = (patch: BoardPatch) => patch.development?.items.map(({activeVersionId,...data})=>data);
    const stale = ('development' in expected && expected.development!==d &&
        JSON.stringify(material(expected))!==JSON.stringify(material(studio))) ||
      (['shots','scenes'] as const).some(k=>k in expected && expected[k]!==studio[k] && JSON.stringify(expected[k])!==JSON.stringify(studio[k]));
    if (stale) {
      history.current={past:[],future:[]};
      setError(ui('The project changed. Earlier undo steps are no longer available.'));
      return;
    }
    to.push({...step,group:undefined});
    setCompare(undefined); setError('');
    onChange(redo ? step.after : step.before);
  }
  function choose(next: DesignItem) {
    if (!d || blocked) return;
    setCompare(undefined);
    onChange({development:putDesign(d,next)});
  }
  function chooseVersion(selected: DesignVersion) {
    if (v!==selected) choose({...item,activeVersionId:selected.id});
  }
  function branch(study?: StudyKind) {
    try { saveItem(branchDesign(item,study)); }
    catch (e) {setError(ui(e.message));}
  }
  async function removeDraft() {
    if (!d || v.approval || item.versions.some(e=>e.parentId===v.id)) return;
    const ok = await workspaceDialog('Remove draft','This removes the draft from the board. Its Library files will stay in the project.','Remove');
    if (!ok || current.current!==d || !mounted.current) return;
    const remaining = item.versions.filter(e=>e!==v);
    if (remaining.length) {
      saveItem({...item,versions:remaining,activeVersionId:v.parentId ?? remaining.at(-1).id});
    } else {
      const items = d.items.filter(i=>i!==item);
      commit({development:items.length ? {...d,items,activeItemId:items.at(-1).id} : undefined});
    }
  }
  function attach(ids: string[]) {
    if (!canEdit) return;
    try {saveItem(attachSources(item,ids));}
    catch (e) {setError(ui(e.message));}
  }
  async function task(fn: (check:()=>void)=>Promise<void>) {
    if (!canEdit || working.current) return;
    working.current=true; setPending(true); setError('');
    try {
      await fn(()=>{
        if (!mounted.current || d!==current.current) throw Error('The draft changed. Review it before approving.');
      });
    } catch(e) {if (mounted.current) setError(ui(e.message));}
    finally {working.current=false;if(mounted.current)setPending(false);}
  }
  function importFiles(files: File[]) {
    if (!files.length) return;
    void task(async check=>{
      if (files.length+v.sources.length>MAX_SOURCES) throw Error('Choose up to 12 source images.');
      for (const file of files) {
        if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>250*1024*1024 || file.name.length>200)
          throw Error('Use PNG, JPEG or WebP files up to 250 MB each.');
        const url = URL.createObjectURL(file);
        const image = new Image();
        try {image.src=url;await image.decode();}
        catch {throw Error('An image could not be opened. Select another local image.');}
        finally { URL.revokeObjectURL(url); }
      }
      check();
      const result = await storeFiles(files);
      check();
      saveItem(attachSources(item,result.ids));
    });
  }
  function example() {
    void task(async check=>{
      const demo = await posterExample();
      check();
      const {ids} = await storeFiles(demo.files);
      check();
      saveItem(changeVersion({...item,name:demo.name},{
        sources:[{assetId:ids[0],role:'picture',enabled:true},{assetId:ids[1],role:'palette',enabled:true}],
        strokes:demo.strokes,note:demo.note,direction:demo.direction,
      }));
    });
  }
  function approve(role: DesignRole) {
    void task(async check=>{
      const blob = await approvedBitmap(v,load);
      check();
      const file = new File([blob],item.name.trim()+' - '+role+' - v'+v.number+'.png',{type:'image/png'});
      await storeFiles([file],{versionId:v.id,role});
      history.current={past:[],future:[]};
      setRight(true);
    });
  }
  useEffect(()=>{
    const editable = (node: EventTarget | null) => node instanceof HTMLElement && !!node.closest('input,textarea,select,[contenteditable=true],dialog');
    const paste = (e: ClipboardEvent)=>{
      if (!canEdit || editable(e.target) || document.querySelector('dialog[open]')) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) {e.preventDefault();importFiles(files);}
    };
    const shortcut = (e: KeyboardEvent)=>{
      if (editable(e.target) || document.querySelector('dialog[open]') || e.defaultPrevented) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && ['z','y'].includes(e.key.toLowerCase())) {
        e.preventDefault(); travel(e.shiftKey || e.key.toLowerCase()==='y');
      }
      if (other && e.key==='Escape') setCompare(undefined);
    };
    window.addEventListener('paste',paste); window.addEventListener('keydown',shortcut);
    return ()=>{window.removeEventListener('paste',paste);window.removeEventListener('keydown',shortcut);};
  });

  useAgentTools({
    area:'Draft & Sketch',priority:3,label:item.name+' · '+versionLabel(v),
    revision:[step,expanded,item,v,agentOpen,left,right,other,dragging],blocked:blocked||dragging||!!tablet,
    summary:[item.name,v.direction,v.note].filter(Boolean).join('\n'),
    actions:{
      draftAgent:()=>showAgent(true),showSources:()=>{setLeft(true);setStep('idea');},
      showReview:()=>{setStep('review');if(agentOpen&&!floating)showAgent(false);setRight(true);},
      ...(canEdit&&{appendDirection:value=>{
        const next=appendText(v.direction,value);
        if(next.length>2000)throw Error('Direction too long');
        setStep('review');edit({direction:next});showAgent(false);setRight(true);
      }}),
      ...((actions.past.length||canUndoInk)&&{undo:()=>travel()}),
    },
  });
  const focus=expanded?'all':agentOpen&&!floating?'assistant':other?'sketch':step;
  const reviewLabel=v.approval?ui('Board shots'):ui('Review design');
  return <fieldset disabled={blocked} className="draft-workshop" data-testid="draft-workshop"
    data-focus={focus} data-empty={!hasArtwork(v) && !v.approval} data-start={!v.sources.length && !v.approval && !hasArtwork(v)} data-single={item.versions.length===1}
    data-drag={dragging} onDragOver={e=>{
      if (e.dataTransfer.types.includes('Files')) {e.preventDefault();e.stopPropagation();if(canEdit)setDragging(true);}
    }} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDragging(false);}}
    onDrop={e=>{
      e.preventDefault();e.stopPropagation();setDragging(false);
      if(canEdit)importFiles(Array.from(e.dataTransfer.files));
    }}>
    {tablet===v.id&&!v.approval&&!other&&<TabletPair projectId={projectId} item={item} prepare={prepareAgent} close={()=>pairTablet('')} load={load}
      apply={async batch=>{
        if(!canEdit||current.current!==d)throw Error('Select and save an editable draft first.');
        const strokes=addTabletBatch(v.strokes,batch);
        const next=strokes===v.strokes?item:changeVersion(item,{strokes});
        if(next!==item)commit({development:putDesign(d,next)});
        await prepareAgent(next);
      }}/>}
    <div className="dw-head">
      {views}
      <nav className="dw-steps" aria-label={ui('Draft & Sketch')}>
        {(['idea','sketch','review'] as const).map((id,index)=>
          <button key={id} type="button" data-step={id} aria-current={focus===id?'step':undefined}
            onClick={()=>focusStep(id)}><span>{index+1}</span>{[ui('Idea'),ui('Sketch'),reviewLabel][index]}</button>)}
      </nav>
      <button type="button" aria-label={ui('Sources')} data-tip="" aria-expanded={left} data-panel="sources"
        onClick={()=>setLeft(!left)}><PanelLeft size={16}/></button>
      <select aria-label={ui('Choose a design')} data-testid="design-list" value={item.id}
        onChange={e=>choose(d.items.find(i=>i.id===e.target.value))}>
        {(d?.items ?? [starter]).map(i=><option value={i.id} key={i.id}>{i.name || ui('Untitled')}</option>)}
      </select>
      <button type="button" data-testid="add-design" aria-label={ui('New design')} data-tip="" disabled={d?.items.length>=MAX_DESIGNS} onClick={()=>{
        saveItem(newDesign(ui('Design {0}',(d?.items.length ?? 0)+1)));setStep('idea');setLeft(true);setRight(true);
      }}><Plus size={15}/><span>{ui('New design')}</span></button>
      <div className="dw-spacer"><span>{status}</span></div>
      <span className={'dw-status '+(v.approval?'is-approved':'is-draft')}>
        {v.approval && <Check size={13}/>}{v.approval ? ui('Approved') : ui('Draft')} · {versionLabel(v)}
      </span>
      <button type="button" data-testid="sketch-undo" aria-label={ui('Undo')} data-tip=""
        disabled={!actions.past.length && !canUndoInk} onClick={()=>travel()}><Undo2 size={16}/></button>
      <button type="button" data-testid="sketch-redo" aria-label={ui('Redo')} data-tip=""
        disabled={!actions.future.length} onClick={()=>travel(true)}><Redo2 size={16}/></button>
      <button type="button" className="dw-agent-button" aria-pressed={agentOpen} data-testid="agent-panel"
        aria-label={ui('Sketch A/B')} data-tip={ui('Open sketch assistant')} onClick={()=>showAgent(!agentOpen)}><Bot size={16}/>{ui('Sketch A/B')}{agentCount>0 && <span>{agentCount}</span>}</button>
      <button type="button" data-testid="all-tools" data-tip="" aria-label={ui('All tools')} aria-pressed={expanded}
        onClick={()=>{setExpanded(!expanded);setLeft(true);setRight(true);}}><SlidersHorizontal size={17}/></button>
      <button type="button" data-panel="review" aria-expanded={right&&(!agentOpen||floating)} aria-label={ui('Assistant and approval')}
        data-tip="" onClick={()=>{if(agentOpen&&!floating)showAgent(false);else setRight(!right);}}><PanelRight size={16}/></button>
    </div>
    {error && <div className="dw-error" role="alert">{error}
      <button type="button" data-tip="" aria-label={ui('Dismiss')} onClick={()=>setError('')}><X size={14}/></button>
    </div>}
    {pending && <p className="dw-pending" role="status">{ui('Saving images to the project…')}</p>}
    <div className="dw-body">
      {left && <aside key={'left-'+v.id} className="dw-left" aria-label={ui('Sources')}>
        <fieldset className="dw-section" disabled={!!other}>
          <label className="dw-control dw-idea">{ui('What do you want to sketch?')}
            <textarea data-testid="sketch-note" value={v.note} readOnly={!canEdit} rows={3} maxLength={4000}
              placeholder={ui('A detail to preserve, a line from the story…')} onChange={e=>edit({note:e.target.value},'note')}/>
          </label>
          {!expanded&&<button type="button" className="dw-primary dw-next" onClick={()=>focusStep(v.approval?'review':'sketch')}>
            {v.approval?ui('Board shots'):ui('Sketch')}<ArrowRight size={16}/>
          </button>}
          <div className="dw-inputs">
          {canEdit&&<button type="button" data-testid="pair-tablet" aria-label={ui('Draw on iPad')} data-tip="" onClick={()=>pairTablet(v.id)}>
            <Tablet size={18}/><span>{ui('Draw on iPad')}</span></button>}
          {incoming&&v.approval&&<button type="button" data-testid="editor-branch" onClick={()=>branch()}>
            {ui('Start a draft for your timeline reference')}</button>}
          <ReferenceDrawer item={item} incoming={incoming} assets={assets} projectId={projectId} q={studio.sequence} prepare={prepareAgent} storeFiles={storeFiles}
            onSave={(references,frames)=>{
              if(!canEdit||d!==current.current)throw Error('The design or assistant changed. Review this request again.');
              const next=changeVersion(frames.length?attachSources(item,frames):item,{references});
              commit({development:putDesign(d,next)});
            }}/>
          </div>
          <DesignSources version={v} assets={assets} onEdit={edit} onImport={importFiles}
            onExample={!d ? example : undefined} onAttach={attach}/>
        </fieldset>
      </aside>}
      <main className="dw-center">
        <div className="dw-identity">
          <input type="text" data-testid="design-name" aria-label={ui('Design name')} value={item.name} maxLength={100}
            placeholder={ui('Design name')} onChange={e=>saveItem({...item,name:e.target.value},'name')}/>
          <select aria-label={ui('Design type')} value={item.kind} onChange={e=>saveItem({...item,kind:e.target.value as DesignItem['kind']})}>
            {itemKinds.map(k=><option key={k} value={k}>{kindLabel(k)}</option>)}
          </select>
          {focus==='sketch' && !other && hasArtwork(v) &&
            <button type="button" className="dw-primary dw-continue" onClick={()=>focusStep('review')}>
              {reviewLabel}<ArrowRight size={16}/>
            </button>}
        </div>
        <SketchCanvas version={v} other={other} load={load} onEdit={edit} disabled={blocked} onError={setError} endCompare={()=>setCompare(undefined)}/>
        <DesignVersions version={v} item={item} studio={studio} other={other} load={load} onSelect={chooseVersion}
          onCompare={setCompare} onFork={()=>branch()} onRemove={()=>void removeDraft()}/>
      </main>
      {right && (!agentOpen||floating) && <aside key={v.id} className="dw-right" aria-label={ui('Assistant and approval')}>
        {other && <button type="button" onClick={()=>setCompare(undefined)}>{ui('End comparison')}</button>}
        <fieldset className="dw-section" disabled={!!other}>
        {v.approval ? <ApprovedShots onImageTo3D={onImageTo3D} version={v} item={item} studio={studio} assets={assets} buildShot={buildShot}
          openShot={openShot} onChange={commit} onError={setError} onFork={()=>branch()}/>
          : <LocalStudy version={v} item={item} onDirection={direction=>edit({direction},'direction')}
            onStudy={branch} onApprove={approve}/>}
        </fieldset>
      </aside>}
      {agentUsed && <WorkshopAgent projectId={projectId} unsentMessages={unsentMessages} revision={revision} prepare={prepareAgent} openSettings={openSettings}
        item={item} version={v} assets={assets} development={d} load={load} visible={agentOpen}
        floating={floating} onFloat={setFloating} onRunning={setAgentCount} onClose={()=>showAgent(false)}
        comparing={typeof compare==='object'?compare.id:undefined} onCompare={setCompare}
        onOpen={(entry,selected)=>{choose({...entry,activeVersionId:selected.id});if(entry.id===item.id)showAgent(false);}}
        onReceive={job=>{
          if(current.current!==d || blocked)throw Error('The design or assistant changed. Review this request again.');
          const development=receiveAgentDrafts(projectId,d,job);
          if(development!==d)commit({development});
          setCompare(undefined);
        }}/>}
    </div>
  </fieldset>;
}
