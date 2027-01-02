import {takeStore} from '../videoCanvas/takes';
import {filmFromTimeline,type TakeInfo,type FilmSource} from '../../models/videoTake';
import React,{useContext,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Mic,ArrowLeft,Bot,Check,Circle,Clapperboard,FileText,Film,Layers,Pause,Play,Plus,Sparkles,Type,X} from 'lucide-react';
import {ui} from '../../i18n';
import {emptyStudio,type ProductionAsset,type ProductionLibrary,type ProductionStudio} from '../../models/assets';
import {motionScript} from '../../models/motionSync';
import {continueVoice,createExplainer,editableRows,explainerPictures,explainerWork,sameExplainerFormat,maxSections,newSection,pendingActions,pictureProblem,seedSections,staleExplainer,
  type ExplainerRow,type SeedMode} from '../../models/explainer';
import {dataIssue} from '../../models/motionData';
import {MAX_MOTION_SECONDS,motionDimensions,validCues,type MotionCue} from '../../models/motion';
import {sequenceIdentity,suggestDuplicateName} from '../../models/namedSequences';
import {shootingBoards} from '../../models/shootingReferences';
import {defaultNarrator,narratorName,type Narrator} from '../../models/narration';
import {notifyLibraryChanged} from '../../lib/libraryEvents';
import {directedRow,unvoiced} from '../../models/explainerSpeech';
import type {GenerationLog} from '../../types';
import {maxArticleLength,type DirectorInput,type DirectedFilm} from '../../models/explainerDirector';
import type {ProductionDirectorBrief} from '../../models/productionDirector';
import {briefSection} from '../../models/motionBrief';
import {checkMotionDocument,motionFormat,sourceChanged,sourceInvalid,supportsMotionSource,type MotionDocument,type MotionRevision} from '../../models/motionDocument';
import {engineManifest} from '../../models/productionEngines';
import {MotionRenderSheet} from './MotionRenderSheet';
import {SourcePicker} from './SourcePicker';
import type {MotionHandoffDraft} from '../../models/productionMotionHandoff';
import {ExplainerNarration} from './ExplainerNarration';
import {ExplainerSheet} from './ExplainerSheet';
import {AnimationSource} from './AnimationSource';
import {ExplainerAgent,type FilmEngine} from './ExplainerAgent';
import {useNarrationSettings} from './NarratorPicker';
import type {GenerateSpeech} from './generateSpeech';
import {checkScene} from './animationRunner';
import {fpsExact,frameToSeconds} from '../../models/timebase';
import {AgentContext,useAgentTools} from '../agent/agentBridge';
import {chartIssue} from './chartLayout';
import {projectedSection,runExplainerJob} from './renderExplainer';
import type {Progress} from './renderMotion';
import {ExplainerInspector} from './ExplainerInspector';
import {ExplainerStage,type Playback} from './ExplainerStage';

type Props={
  logs?:GenerationLog[];generate?:GenerateSpeech;
  studio:ProductionStudio;assets:ProductionAsset[];projectId:string;close:()=>void;
  initialHandoff?:MotionHandoffDraft;
  library:ProductionLibrary;savedSource:(next:ProductionLibrary)=>void;
  flush:()=>Promise<ProductionLibrary>;save:(studio:ProductionStudio,revision:number)=>Promise<ProductionLibrary>;
  publish:(library:ProductionLibrary,previous:ProductionLibrary)=>void;
};
type Run={saving:boolean;task?:string;current?:number;total?:number;progress?:Progress};
const equals=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const nameOf=(mode:SeedMode)=>({brief:'Brief',story:'Storyboard',script:'Script',timeline:'Editing',prompts:'Prompts',write:'Write'})[mode];

export default function ExplainerDialog({studio,assets:catalog,logs=[],generate,projectId,flush,save,publish,close,initialHandoff:handoff,library,savedSource}:Props){
  const store=useMemo(()=>takeStore(projectId,'Explainer Video'),[projectId]);
  const [takes,setTakes]=useState<TakeInfo[]>([]);
  const [savingTake,lockTake]=useState(false);
  const [initialHandoff,setHandoff]=useState(handoff);
  const q=studio.sequence,{fps,ratio,explainer:plan}=q;
  const {width,height}=motionDimensions(q);
  const [takeId,linkTake]=useState(handoff?undefined:plan?.takeId);
  const currentTake=takes.find(t=>t.id===takeId);
  React.useEffect(()=>{let live=true;store.list().then(items=>{if(live)setTakes(items);}).catch(()=>{});
    return ()=>{live=false;};},[store]);
  const [recordings,record]=useState<ProductionAsset[]>([]);
  const assets=useMemo(()=>[...recordings.filter(a=>!catalog.some(b=>b.id===a.id)),...catalog],[catalog,recordings]);
  const [sheet,open]=useState<'narration'|'source'|'render'>();
  const [soundPrompt,confirmSound]=useState(false);
  const [director,direct]=useState<DirectorInput>();
  const [warnings,flag]=useState(()=>new Map<ExplainerRow['picture'],string>());
  const [engine,chooseEngine]=useState<FilmEngine>('codex');
  const [directorModel,chooseDirectorModel]=useState('');
  const settings=useNarrationSettings();
  const awaitingVoices=!settings.data&&!settings.issue;
  const voices=settings.data?.models??[];
  const [choice,chooseNarrator]=useState<Narrator>(initialHandoff?{...defaultNarrator,mode:'off'}:plan?.narrator);
  const narrator=choice??settings.data?.profile??defaultNarrator;
  const media=useMemo(()=>new Map(assets.map(a=>[a.id,a])),[assets]);
  const initial=useMemo(()=>editableRows(q),[q]);
  // Approved proposal handoff starts a new local editable draft only. The
  // timeline save and render both require explicit user actions.
  const [rows,setRows]=useState<ExplainerRow[]>(()=>initialHandoff?structuredClone(initialHandoff.rows):initial);
  const [choosing,choose]=useState(!initialHandoff&&!plan);
  const [directorBrief,setDirectorBrief]=useState<ProductionDirectorBrief>(initialHandoff?.brief??plan?.director);
  const [sourceText,write]=useState(initialHandoff?.prompt??plan?.director?.article??'');
  const oversized=sourceText.trim().length>maxArticleLength;
  const [name,rename]=useState(initialHandoff?.name??plan?.name??ui('Explainer'));
  const [index,select]=useState(0);
  const [cueIndex,selectCue]=useState(0);
  const [graphic,page]=useState(!!initialHandoff);
  const [frame,seek]=useState(initialHandoff?Math.floor((initialHandoff.rows[0].frames-1)/2):0);
  const [playback,setPlayback]=useState<Playback>();
  const [transcripts]=useState(()=>new Map());
  const [run,status]=useState<Run>();
  const [error,warn]=useState('');
  const dialog=useRef<HTMLDialogElement>();
  const host=useContext(AgentContext);
  const active=useRef<AbortController>();
  const acceptedHandoff=useRef(false);
  const catalogRevision=useRef(library.revision);
  const versions=library.motionSources??[];
  const [source,setSource]=useState<MotionRevision>(()=>!handoff&&plan?.motionRef?
    versions.find(v=>v.id===plan.motionRef.id&&v.revision===plan.motionRef.revision):undefined);
  const [authored,setAuthored]=useState(!!handoff||!!source);
  const documentDraft:MotionDocument=useMemo(()=>({version:1,name:name.trim(),...motionFormat(q),rows,
    ...(directorBrief&&{brief:directorBrief})}),[q,name,rows,directorBrief]);
  const upgrade=source&&source.sdk!==engineManifest.motion.sdk;
  const unchangedSource=!!source&&equals(source.document,documentDraft);
  const savedExactly=unchangedSource&&!upgrade;
  const historical=source&&versions.some(v=>v.id===source.id&&v.revision>source.revision);
  const canSaveSource=useMemo(()=>supportsMotionSource(rows),[rows]);
  const alive=useRef(true);
  const review=rows[index];
  const included=rows.filter(r=>r.included);
  const missingVoice=useMemo(()=>{
    if(narrator.mode==='off')return 0;
    try{return unvoiced(rows,narrator).length;}catch{return 0;}
  },[rows,narrator]);
  const length=included.reduce((n,r)=>n+r.frames,0);
  const existing=useMemo(()=>sameExplainerFormat(q)&&name===plan.name&&equals(initial,rows)&&equals(choice,plan.narrator)&&equals(directorBrief,plan.director),[q,initial,rows,name,choice,directorBrief]);
  const pending=useMemo(()=>existing?pendingActions(plan):[],[plan,existing]);
  const estimate=useMemo(()=>{
    const items=explainerWork(q,rows);
    const count=existing?pending.length:items.reduce((n,v)=>n+v.renders,0);
    const frames=existing?pending.reduce((n,v)=>n+v.row.frames,0):items.reduce((n,v)=>n+v.renders*v.row.frames,0);
    const ready=items.reduce((n,v)=>n+1+Number(!!v.row.cues.length),0)-count;
    return {count,frames,ready};
  },[rows,q,existing,pending]);
  const finished=existing&&!pending.length;
  const preview=useMemo(()=>{
    if(!review)return;
    try{return {row:projectedSection(studio,review),problem:''};}
    catch(e){return {row:review,problem:e.message};}
  },[studio,review]);
  const row=preview?.row;
  const at=Math.min(frame,(row?.frames||1)-1);
  const problems=useMemo(()=>rows.map(r=>!r.included?'':pictureProblem(studio,r,media,fps)||
    r.cues.map(c=>dataIssue(c.kind,c.data)).find(Boolean)||chartIssue(r.cues,width,height)||
    (!r.title.trim()?'Review the selected shots and data.':'')),[rows,studio,media,fps,width,height]);
  const note=row?.included&&(preview?.problem||problems[index]);
  const [composing,setComposing]=useState(false);
  const filmState=()=>({takeId,name,choice,directorBrief,sourceText,warnings,source,authored,initialHandoff});
  type Edit={film?:ReturnType<typeof filmState>;rows:ExplainerRow[];index:number;cueIndex:number;frame:number;graphic:boolean};
  const history=useRef<{past:Edit[];future:Edit[]}>({past:[],future:[]});
  const frozen=savingTake||composing||!!run||!!director||!!sheet||soundPrompt;
  const usable=useMemo(()=>{
    const available=new Set(explainerPictures(studio,assets).map(a=>a.id));
    return q.clips.filter(c=>!c.disabled&&available.has(c.assetId)).length;
  },[studio,assets]);
  const sources:[SeedMode,typeof Film,number][]=[
    ['story',Clapperboard,studio.shots.length],['script',FileText,motionScript(studio,q)?.slots.length??0],
    ['brief',Type,studio.brief.trim()?1:0],
    ['timeline',Film,usable],['prompts',Layers,studio.promptAssets?.length??0],
  ];
  useLayoutEffect(()=>{
    const el=dialog.current;alive.current=true;el.showModal();
    return ()=>{alive.current=false;active.current?.abort();el.close();};
  },[]);
  useLayoutEffect(()=>{
    const list=dialog.current?.querySelector<HTMLElement>('.ex-list');
    const item=list?.querySelector<HTMLElement>('[data-current=true]');
    if(!item)return;
    const reveal=()=>{
      const box=list.getBoundingClientRect(),rect=item.getBoundingClientRect();
      if(rect.left<box.left||rect.right>box.right)list.scrollLeft+=rect.left-box.left-8;
      if(rect.top<box.top||rect.bottom>box.bottom)list.scrollTop+=rect.top-box.top-8;
    };
    reveal();
    const observer=new ResizeObserver(reveal);
    observer.observe(list);
    return ()=>observer.disconnect();
  },[index,choosing,review?.id]);
  function begin(mode?:Playback['mode'],from=0,end=row?.frames){
    if(!mode){setPlayback(undefined);return;}
    if(mode==='all'){
      const i=rows.findIndex(r=>r.included);
      if(i<0)return;
      focus(rows,i);from=0;end=rows[i].frames;
    }else if(mode==='shot')from=at>=row.frames-1?0:at;
    setPlayback({mode,start:from,end});seek(from);
  }
  function advance(){
    if(!playback)return;
    const i=rows.findIndex((r,n)=>n>index&&r.included);
    if(playback.mode==='all'&&i>=0){
      focus(rows,i);seek(0);setPlayback({mode:'all',start:0,end:rows[i].frames});
    }else{seek(playback.end-1);setPlayback(undefined);}
  }
  function snapshot():Edit{return {rows,index,cueIndex,frame,graphic};}
  function recordEdit(){
    history.current={past:[...history.current.past.slice(-39),snapshot()],future:[]};
  }
  function resetSource(){
    linkTake(undefined);setHandoff(undefined);setSource(undefined);setAuthored(false);
    catalogRevision.current=library.revision;history.current={past:[],future:[]};
  }
  function focus(items:ExplainerRow[],i:number){
    setPlayback(undefined);
    warn('');setRows(items);
    const r=items[i];
    select(i);selectCue(0);seek(r?Math.floor((r.frames-1)/2):0);
    if(!r)choose(true);
  }
  function seed(mode:SeedMode){
    try{
      const items=seedSections(studio,assets,mode,sourceText);
      if(!items.length)throw Error('Add a shot or type a short script.');
      resetSource();setDirectorBrief(undefined);focus(items,0);choose(false);page(false);
    }catch(e){warn(e.message);}
  }
  function restore(direction:'past'|'future'){
    const edit=history.current[direction].pop();
    if(!edit)return;
    history.current[direction==='past'?'future':'past'].push({...snapshot(),...(edit.film&&{film:filmState()})});
    if(edit.film){
      const f=edit.film;
      linkTake(f.takeId);rename(f.name);chooseNarrator(f.choice);setDirectorBrief(f.directorBrief);write(f.sourceText);
      flag(f.warnings);setSource(f.source);setAuthored(f.authored);setHandoff(f.initialHandoff);
    }
    setPlayback(undefined);warn('');selectCue(edit.cueIndex);page(edit.graphic);
    setRows(edit.rows);select(edit.index);seek(edit.frame);
  }
  function openSource(item:MotionRevision){
    try{
      const doc=item.document;
      checkMotionDocument(doc,projectId,library);
      resetSource();setSource(item);setAuthored(true);setDirectorBrief(doc.brief);
      write(doc.brief?.article??'');rename(doc.name);
      chooseNarrator({...defaultNarrator,mode:'off'});
      focus(structuredClone(doc.rows),0);choose(false);page(true);
    }catch(e){warn(e.message);}
  }
  async function fromBrief(){
    if(frozen)return;
    setComposing(true);warn('');
    try{
      const text=sourceText.trim();
      const blocks=text.split(/\n\s*\n+/);
      if(!text||text.length>4000||blocks.length>maxSections)throw Error('Use up to 4,000 characters for a motion brief.');
      const {authorRows,composeLayers}=await import('../../models/motionComposition');
      const sections=blocks.map(block=>briefSection(block,fps,ratio));
      for(const [i,r] of sections.entries()){
        if(r.cues.length===1&&(r.cues[0].data||['title','text'].includes(r.cues[0].kind)))
          r.cues=await composeLayers({fps,ratio,frames:r.frames,cues:r.cues},i+1);
      }
      const items=await authorRows(sections,fps);
      if(!alive.current)return;
      resetSource();setAuthored(true);
      setDirectorBrief({version:1,article:text,direction:'',shotCount:0,targetSeconds:0});
      chooseNarrator({...defaultNarrator,mode:'off'});
      rename(items[0].title);focus(items,0);choose(false);page(true);
    }catch(e){warn(e.message==='Check the Motion command and its data rows.'||e.message==='Use up to 4,000 characters for a motion brief.'?
      e.message:'Could not compose layers.');}
    finally{if(alive.current)setComposing(false);}
  }
  async function saveDocument(){
    if(frozen||active.current)return;
    begin();warn('');status({saving:true});
    try{
      if(library.revision!==catalogRevision.current)throw Error(sourceChanged);
      checkMotionDocument(documentDraft,projectId,library);
      const {authorRows}=await import('../../models/motionComposition');
      const document={...documentDraft,rows:await authorRows(rows,fps)};
      if(!alive.current)return;
      const response=await fetch('/api/projects/'+encodeURIComponent(projectId)+'/production/motion-sources',{
        method:'PUT',headers:{'Content-Type':'application/json','X-MediaKie-Workshop':'1'},
        body:JSON.stringify({projectId,revision:library.revision,sequenceId:sequenceIdentity(studio).id,document,
          source:source&&!historical?{id:source.id,revision:source.revision}:null,
          ...(upgrade&&!historical&&{upgradeFrom:source.sdk}),
          ...(!source&&initialHandoff?.receipt&&!acceptedHandoff.current&&{receipt:initialHandoff.receipt})})
      });
      const result=await response.json();
      if(!response.ok)throw Error(result.error||sourceInvalid);
      if(!alive.current)return;
      const item:MotionRevision=result.motionSources.slice().reverse().find(v=>!source||historical||v.id===source.id);
      if(!item||!equals(item.document,document))throw Error(sourceChanged);
      catalogRevision.current=result.revision;acceptedHandoff.current=true;
      savedSource(result);setSource(item);setAuthored(true);
    }catch(e){if(alive.current)warn(e.message||sourceInvalid);}
    finally{if(alive.current)status(undefined);}
  }
  async function compose(){
    setPlayback(undefined);setComposing(true);
    try{
      const {composeLayers}=await import('../../models/motionComposition');
      const cues=await composeLayers({ratio,fps,frames:review.frames,cues:review.cues},index+1);
      if(alive.current)accept(cues);
    }catch{warn('Could not compose layers.');}
    finally{if(alive.current)setComposing(false);}
  }
  function update(next:ExplainerRow,i=index){
    if(!equals(next,rows[i]))recordEdit();
    setPlayback(undefined);
    warn('');setRows(rows.map((r,n)=>i===n?next:r));
  }
  function move(i:number){
    recordEdit();const items=rows.slice();[items[i],items[index]]=[items[index],items[i]];focus(items,i);
  }
  function add(){
    const next=newSection(ui('Shot')+' '+(rows.length+1),fps);
    recordEdit();const items=[...rows,next];focus(items,items.length-1);page(false);choose(false);
  }
  function ask(kind:DirectorInput['kind'],profile=narrator,text?:string){
    begin();warn('');
    const article=text??(kind==='article'?sourceText.trim():review.narration?.trim()||review.title);
    if(!article||article.length>maxArticleLength){warn('Use up to 24,000 characters.');return;}
    const previous=kind==='shot'&&review.picture.kind==='animation'?review.picture:undefined;
    const n=profile.mode==='agent'&&!voices.length?{...profile,mode:'off' as const,modelId:'',voice:''}:profile;
    open(undefined);direct({kind,article,width,height,fps,narrator:n,...(previous&&{previous})});
  }
  function sourceFor(items:ExplainerRow[],profile:Narrator,brief?:ProductionDirectorBrief):FilmSource{
    const {fps,ratio,resolution,frameSize}=q;
    return {format:{fps,ratio,resolution,frameSize},rows:items,narrator:profile,brief};
  }
  async function rememberTake(title:string,film:FilmSource,prompt:string,answer:string,parent=currentTake?.id){
    const draft={kind:'Explainer Video' as const,title,prompt,answer,film};
    const saved=await store.add(draft,parent);
    setTakes(old=>[saved,...old]);linkTake(saved.id);
    return saved.id;
  }
  async function openTake(id:string){
    if(!id||frozen)return;
    lockTake(true);warn('');
    try{
      const t=await store.read(id),f=t.film;
      if(f.format.fps!==fps||f.format.ratio!==ratio)throw Error('Open this take in Explainer Video to keep its format.');
      const previous={...snapshot(),film:filmState()};
      resetSource();
      if(previous.rows.length)history.current.past=[previous];
      setDirectorBrief(f.brief);write(f.brief?.article??t.prompt);chooseNarrator(f.narrator);
      linkTake(t.id);rename(t.title);focus(f.rows,0);choose(false);page(false);flag(new Map());
    }catch(e){warn(e.message);}finally{lockTake(false);}
  }
  async function useFilm(film:DirectedFilm,notes:string[],brief?:ProductionDirectorBrief,direction?:string,answer?:string){
    const {kind}=director;
    chooseNarrator(film.narrator);direct(undefined);
    if(kind==='voice'){open('narration');return;}
    const issues=kind==='article'?new Map():new Map(warnings);
    const items=film.shots.map((shot,i)=>{
      const next=directedRow(shot,fps,kind==='shot'?review:undefined);
      if(notes[i])issues.set(next.picture,notes[i]);
      return next;
    });
    flag(issues);
    if(kind==='article'){
      const past=rows.length?[...history.current.past.slice(-39),{...snapshot(),film:filmState()}]:[];
      resetSource();history.current.past=past;setDirectorBrief(brief);write(brief?.article??sourceText);
      focus(items,0);
      rename(film.title);choose(false);
    }else{
      history.current={past:[...history.current.past.slice(-39),{...snapshot(),film:filmState()}],future:[]};
      focus(rows.map((r,i)=>i===index?items[0]:r),index);
    }
    page(false);
    lockTake(true);
    try{
      const whole=kind==='article';
      let parent=currentTake?.id;
      // Start history for an older timeline before linking its first new variation.
      if(!parent&&plan&&existing){
        parent=await rememberTake(plan.name,filmFromTimeline(q),plan.director?.article??plan.name,plan.director?.direction??'');
      }
      const edited=whole?items:rows.map((r,i)=>i===index?items[0]:r);
      await rememberTake(whole?film.title:name,sourceFor(edited,film.narrator,whole?brief:directorBrief),
        whole?brief?.direction||brief?.article||direction:direction,answer||'',parent);
    }catch{warn('Could not save the take. The draft is still open.');}
    finally{lockTake(false);}
  }
  async function currentLibrary(){
    const saved=await flush();
    if(!saved||!equals(shootingBoards(saved.studio??emptyStudio()),studio))throw Error(staleExplainer);
    if(initialHandoff&&!acceptedHandoff.current&&saved.revision!==initialHandoff.baseRevision)
      throw Error('The project changed. Review the production proposal again.');
    return saved;
  }
  function accept(cues:MotionCue[]){
    if(!row||active.current)throw Error(staleExplainer);
    const i=cues.length>row.cues.length?row.cues.length:Math.min(cueIndex,cues.length-1);
    update({...row,cues});selectCue(i);page(true);seek(cues[i].start+Math.floor((cues[i].duration-1)/2));
  }
  const canSuggest=row&&row.frames<=Math.round(MAX_MOTION_SECONDS*fpsExact(fps))&&!choosing&&!frozen&&(!row.cues.length||validCues(row.cues,row.frames));
  useAgentTools({
    priority:5,area:'Editing',actions:{},label:ui('Explainer'),blocked:!canSuggest,
    revision:[rows,index,cueIndex,choosing,frozen],
    ...(canSuggest&&{motion:{request:{fps,ratio,frames:row.frames,cues:row.cues,
        ...(row.cues.length>0&&{selectedCue:cueIndex})},dialog,preview:accept}}),
  });
  async function start(sourceOnly=false){
    if(active.current||!included.length)return;
    if(finished){close();return;}
    if(missingVoice&&!soundPrompt&&choice){
      setPlayback(undefined);confirmSound(true);return;
    }
    confirmSound(false);
    setPlayback(undefined);
    const controller=new AbortController();
    active.current=controller;
    const {signal}=controller;
    warn('');status({saving:true});
    try{
      let next:ProductionStudio;
      if(!existing){
        const prepared=rows.map((item,i)=>{
          if(!item.included)return item;
          try{
            const r=projectedSection(studio,item);
            const issue=pictureProblem(studio,r,media,fps)||chartIssue(r.cues,width,height);
            if(issue||!r.title.trim()||r.cues.length&&!validCues(r.cues,r.frames))
              throw Error(issue||'Review the selected shots and data.');
            return r;
          }catch(e){focus(rows,i);throw e;}
        });
        const taken=[sequenceIdentity(studio).name,...studio.savedSequences?.map(s=>s.name)??[]];
        const title=taken.includes(name.trim())?suggestDuplicateName(name.trim(),taken):name.trim();
        next=createExplainer(studio,assets,prepared,title,undefined,choice,directorBrief);
        if(savedExactly)next.sequence.explainer.motionRef={id:source.id,revision:source.revision};
      }
      for(const task of pendingActions(next?.sequence.explainer??plan)){
        if(!task.plate||task.row.picture.kind!=='animation')continue;
        status({saving:false,task:task.row.title});
        try{await checkScene({width,height,frames:task.row.frames,fps:fpsExact(fps),picture:task.row.picture},signal);}
        catch(e){if(!signal.aborted)focus(rows,rows.findIndex(r=>r.id===task.row.id));throw e;}
      }
      signal.throwIfAborted();status({saving:true});
      let saved=await currentLibrary();
      signal.throwIfAborted();
      if(next){
        // A reopened timeline remains editable even if its local history was not transferred.
        const film=filmFromTimeline(next.sequence);
        try{
          const previous=currentTake&&await store.read(currentTake.id);
          const same=previous&&equals(previous.film,film);
          next.sequence.explainer.takeId=same?previous.id:
            await rememberTake(next.sequence.explainer.name,film,directorBrief?.article??name,directorBrief?.direction??'');
        }catch{
          // Remote clients can still create the timeline, whose plan includes the full draft.
        }
        signal.throwIfAborted();
        const result=await save(next,saved.revision);
        if(!alive.current)return;
        acceptedHandoff.current=true;catalogRevision.current=result.revision;
        publish(result,saved);saved=result;
        setRows(next.sequence.explainer.rows);rename(next.sequence.explainer.name);
      }
      if(sourceOnly)return;
      const tasks=pendingActions(saved.studio.sequence.explainer);
      for(const [n,task] of tasks.entries()){
        signal.throwIfAborted();
        const progress=(p?:Progress)=>{
          if(alive.current)status({task:task.row.title,current:n+1,total:tasks.length,progress:p,saving:p?.stage==='saving'});
        };
        progress();
        const result=await runExplainerJob(projectId,saved,task.id,signal,progress);
        if(!alive.current)return;
        catalogRevision.current=result.library.revision;publish(result.library,saved);saved=result.library;
      }
      if(alive.current)close();
    }catch(e){
      if(alive.current)warn(signal.aborted?'':e.message||'Motion render failed.');
    }finally{
      active.current=undefined;if(alive.current)status(undefined);
    }
  }
  function cancel(){
    if(run?.saving)return;
    if(active.current)active.current.abort();else close();
  }
  return <dialog ref={dialog} className="mt-dialog ex-dialog" data-testid="explainer" aria-label={ui('Explainer')}
    onCancel={e=>{e.preventDefault();cancel();}}>
    <header className="mt-row">
      {!choosing?<button type="button" aria-label={ui('Choose source')} title={ui('Choose source')}
        disabled={frozen} onClick={()=>{begin();choose(true);warn('');}}><ArrowLeft/>{ui('Edit brief')}</button>:<Clapperboard/>}
      <strong>{ui('Explainer')}</strong>
      {!!takes.length&&<select data-testid="ex-takes" aria-label={ui('Take history')} style={{maxWidth:'min(22vw,230px)'}}
        disabled={frozen} value={currentTake?.id??''} onChange={e=>void openTake(e.target.value)}>
        <option disabled value="">{ui('Take history')}</option>
        {takes.map(t=><option key={t.id} value={t.id}>{ui('Take {0}',t.number)} · {t.title}</option>)}
      </select>}
      <span>{authored?ui('Generative Motion · Experimental'):ui('Template Motion')} · {fps} fps</span>
      {initialHandoff&&<span data-testid="motion-handoff-origin" title={initialHandoff.prompt}>{ui('Production Agent')}</span>}
      <div className="mt-space"/>
      {!choosing&&review&&<>
        {graphic&&review.cues.length===1&&review.frames>=4&&
          (review.cues[0].data||['title','text'].includes(review.cues[0].kind))&&
          <button type="button" data-testid="ex-compose" disabled={frozen||!validCues(review.cues,review.frames,'agent')}
            onClick={()=>void compose()}>{ui('Compose layers')}</button>}
        <button type="button" data-testid="ex-undo" disabled={frozen||!history.current.past.length} onClick={()=>restore('past')}>{ui('Undo')}</button>
        <button type="button" data-testid="ex-redo" disabled={frozen||!history.current.future.length} onClick={()=>restore('future')}>{ui('Redo')}</button>
      </>}
      {!choosing&&canSaveSource&&<button type="button" data-testid="ex-save-source" title={ui('Save editable layers without changing the timeline or rendering.')}
        disabled={frozen||!name.trim()||!!note||savedExactly&&!historical} onClick={()=>void saveDocument()}>
        {historical?ui('Save as a copy'):upgrade?ui('Save new revision · SDK {0}',engineManifest.motion.sdk):
          savedExactly?ui('Source saved · v{0}',source.revision):ui('Save source')}</button>}
      {!choosing&&<input aria-label={ui('Timeline name')} disabled={frozen} value={name} maxLength={180}
        onChange={e=>rename(e.target.value)}/>}
      <button type="button" disabled={frozen} aria-label={ui('Close')} title={ui('Close')} onClick={close}><X/></button>
    </header>
    {!choosing&&upgrade&&<small role="status">{ui('Source uses SDK {0}. Review the layers before saving with SDK {1}. The original will remain available.',source.sdk,engineManifest.motion.sdk)}</small>}
    {choosing?<div className="ex-start">
      {!!versions.length&&<SourcePicker versions={versions} disabled={frozen} open={openSource}/>}
      <div className="ex-sources">
        {sources.filter(([,,n])=>n>0).map(([mode,Icon,n])=><button key={mode} type="button" data-seed={mode} disabled={frozen}
          onClick={()=>seed(mode)}><Icon/>{ui(nameOf(mode))}<small>{n}</small></button>)}
      </div>
      <label htmlFor="ex-script">{ui('Creative brief or script')}</label>
      <textarea id="ex-script" disabled={frozen} data-testid="ex-script" aria-label={ui('Script')} placeholder={ui('Paste an article or write one shot per line')}
        value={sourceText} aria-invalid={oversized} onChange={e=>{write(e.target.value);warn('');}}/>
      {oversized&&<span role="alert">{ui('Use up to 24,000 characters.')} · {sourceText.trim().length.toLocaleString()}</span>}
      <div className="mt-row">
        {rows.length>0&&<button type="button" disabled={frozen} onClick={()=>choose(false)}>{ui('Back to plan')}</button>}
        <div className="mt-space"/>
        <button type="button" title={ui('Generative Motion · Experimental')} data-testid="ex-brief-layers" disabled={frozen||!sourceText.trim()}
          onClick={()=>void fromBrief()}><Layers/>{ui('Create layers from brief')}</button>
        <button type="button" data-seed="write" disabled={frozen||oversized||!sourceText.trim()}
          onClick={()=>seed('write')}>{ui('Plan shots')}</button>
        <button type="button" className="mt-apply" data-testid="direct-article" disabled={frozen||oversized||awaitingVoices||!sourceText.trim()}
          onClick={()=>ask('article')}><Sparkles/>{ui('Direct article')}</button>
      </div>
      {error&&<span role="alert">{ui(error)}</span>}
    </div>:row&&<>
      <div className="ex-body">
        <fieldset className="ex-list" disabled={frozen}>
          {unchangedSource&&row.included&&!!row.cues.length&&<button type="button" data-testid="ex-render-shot"
            onClick={()=>{begin();open('render');}}><Film/>{ui('Render this shot')}</button>}
          {directorBrief&&<button type="button" data-testid="ex-regenerate" disabled={awaitingVoices}
            onClick={()=>ask('article',narrator,directorBrief.article)}><Sparkles/>{ui('Regenerate / Change language')}</button>}
          {directorBrief&&<details className="ex-brief"><summary>{ui('Original brief')}</summary>
            <p>{directorBrief.article}</p></details>}
          {rows.map((r,i)=><div className="ex-row" key={r.id} data-current={i===index} data-included={r.included}>
            <button type="button" aria-pressed={r.included} aria-label={ui('Include shot {0}',i+1)}
              title={ui('Include shot {0}',i+1)} onClick={()=>update({...r,included:!r.included},i)}>
              {r.included?<Check/>:<Circle/>}
            </button>
            <button type="button" data-ex-row={i} aria-current={index===i}
              title={problems[i]?ui(problems[i]):r.title} onClick={()=>focus(rows,i)}>
              <b>{(problems[i]||warnings.get(r.picture))&&<span className="mt-caution">{'⚠ '}</span>}{i+1} · {r.title}</b>
              <small>{frameToSeconds(r.frames,fps).toFixed(2)}s · {r.picture.kind==='camera'?ui('Camera Lab'):
                r.picture.kind==='matte'?ui('Solid color'):r.picture.kind==='animation'?ui('Animation'):media.get(r.picture.assetId)?.name}</small>
            </button>
          </div>)}
          <button type="button" className="ex-add" data-testid="ex-add" onClick={add} disabled={rows.length>=maxSections}>
            <Plus/>{ui('Shot')}</button>
        </fieldset>
        <ExplainerStage key={'stage-'+row.id} row={row} playback={playback} play={begin} showAll={included.length>1} advance={advance} projectId={projectId} studio={studio} assets={assets}
          frame={at} seek={seek} disabled={frozen}
          selected={graphic?cueIndex:-1} update={update}/>
        <ExplainerInspector key={'inspector-'+row.id} studio={studio} assets={assets} row={row} frame={at}
          cache={transcripts} audition={playback?.mode==='voice'} listen={(start,end)=>begin('voice',start,end)}
          seek={value=>{begin();seek(value);}}
          graphic={graphic} page={v=>{begin();page(v);}} index={Math.min(cueIndex,row.cues.length-1)} select={selectCue}
          across={row.included&&row.voice&&rows.slice(index+1).some(r=>r.included)?()=>{
            try{focus(continueVoice(rows,index,media.get(row.voice.assetId),fps),index);}catch(e){warn(e.message);}
          }:undefined}
          notice={warnings.get(row.picture)} editSource={()=>{begin();open('source');}} redirect={()=>ask('shot')}
          update={update} warn={warn} frozen={frozen} up={index>0?()=>move(index-1):undefined}
          down={index<rows.length-1?()=>move(index+1):undefined}
          remove={()=>{recordEdit();focus(rows.filter((_,i)=>i!==index),Math.max(0,index-1));}}/>
      </div>
      <footer className="mt-row">
        {host&&<button type="button" title={ui('Agent')} aria-label={ui('Agent')} data-testid="ex-agent"
          disabled={!canSuggest} onClick={()=>void host.open('toggle',true)}><Bot/></button>}
        <button type="button" data-testid="film-voice" className="ex-voice-button" disabled={frozen||awaitingVoices}
          title={narratorName(narrator,voices)||ui('Narration')} onClick={()=>{begin();warn('');open('narration');}}>
          <Mic/>{ui('Narration')}{missingVoice>0?' · '+missingVoice:narrator.mode==='manual'&&<small>{narratorName(narrator,voices)}</small>}
        </button>
        {run?<span role="status" data-testid="ex-progress">{run.total?run.current+' / '+run.total+' · '+run.task:run.task?ui('Checking shot {0}',run.task):ui('Saving…')}
          {run.progress?.stage==='drawing'?' · '+(run.progress.frame+1)+' f':run.progress?.stage==='encoding'?' · '+ui('Encoding…'):''}</span>:
          error||note?<span role="alert">{ui(error||note)}</span>:
            <span data-testid="ex-estimate" title={ui('{0} ready · {1} frames to render',estimate.ready,estimate.frames)}>
              {included.length} / {rows.length} · {ui('{0}s · 0 cr',frameToSeconds(length,fps).toFixed(2))}
              {!!directorBrief?.targetSeconds&&' · '+ui('Target {0}s',directorBrief.targetSeconds)}
              {!existing&&estimate.count>0&&' · '+ui('{0} to render',estimate.count)}
            </span>}
        <div className="mt-space"/>
        {!existing&&authored&&choice?.mode==='off'&&<button type="button" data-testid="ex-source"
          disabled={frozen||!included.length||!name.trim()||!!note} onClick={()=>void start(true)}>{ui('Create timeline without rendering')}</button>}
        {!finished&&<button type="button" data-testid="ex-cancel" disabled={run?.saving} onClick={cancel}>
          {run?<><Pause/>{ui('Pause')}</>:ui('Cancel')}</button>}
        <button type="button" className="mt-apply" data-testid="ex-create" disabled={frozen||!included.length||!name.trim()||!!note}
          onClick={()=>void start()}>
          {existing&&!finished?<><Play/>{ui('Resume')} · {pending.length}</>:<><Check/>{finished?ui('Done'):
            plan?ui('New version'):ui('Create timeline')}</>}
        </button>
      </footer>
    </>}
    {soundPrompt&&<ExplainerSheet title={ui('Narration')} testId="speech-prompt" close={()=>confirmSound(false)}>
      <p>{ui('{0} lines need a new recording.',missingVoice)}</p>
      <div className="mt-row">
        <button type="button" onClick={()=>void start()} data-testid="keep-current-sound">{ui('Keep current audio')}</button>
        <div className="mt-space"/>
        <button type="button" className="mt-apply" onClick={()=>{confirmSound(false);open('narration');}}><Mic/>{ui('Narration')}</button>
      </div>
    </ExplainerSheet>}
    {sheet==='render'&&unchangedSource&&<MotionRenderSheet projectId={projectId} source={source} row={row} library={library}
      close={()=>open(undefined)} flush={currentLibrary} save={next=>{catalogRevision.current=next.revision;savedSource(next);}}
      publish={(next,previous)=>{catalogRevision.current=next.revision;publish(next,previous);close();}}/>}
    {sheet==='source'&&row.picture.kind==='animation'&&<AnimationSource q={q} frames={row.frames} picture={row.picture}
      close={()=>open(undefined)} apply={(picture,warning)=>{
        const next=new Map(warnings);
        next.delete(row.picture);
        if(warning)next.set(picture,warning);
        flag(next);
        update({...review,picture});open(undefined);
      }}/>}
    {sheet==='narration'&&<ExplainerNarration projectId={projectId} profile={narrator} models={voices} rows={rows}
      index={index} fps={fps} logs={logs} generate={generate} flush={currentLibrary}
      close={()=>open(undefined)} ask={(n,script)=>ask('voice',n,script)}
      apply={n=>{chooseNarrator(n);open(undefined);}}
      done={(next,asset,n)=>{
        notifyLibraryChanged(projectId);
        record(items=>[asset,...items.filter(a=>a.id!==asset.id)]);
        chooseNarrator(n);setRows(items=>items.map(r=>r.id===next.id?next:r));
      }}/>}
    {director&&<ExplainerAgent repair={director.kind==='shot'?warnings.get(row.picture):undefined} projectId={projectId} engine={engine} chooseEngine={chooseEngine} model={directorModel} pick={chooseDirectorModel} input={director}
      priorBrief={director.kind==='article'?directorBrief:undefined} models={voices} close={()=>{if(director.kind==='voice')open('narration');direct(undefined);}} apply={useFilm}/>}
  </dialog>;
}
