import {validTake,type TakeInfo} from '../src/models/videoTake';
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { agentEngines, assistants, MAX_AGENT_IMAGES, MAX_MESSAGE, parseAgentReply,
  type AgentBrief, type AgentJob, type AgentReview, type Assistant, type AgentEngine } from '../src/models/workshopAgent';
import {parseBlockout,validBlockoutRequest,invalidBlockout} from '../src/models/blockout';
import {directorReview,validDirector,parseFilm,invalidFilm,invalidScene,invalidVoice} from '../src/models/explainerDirector';
import type {SpeechModel} from '../src/models/narration';
import {validMotionRequest} from '../src/models/motion';
import {parseMotion,invalidMotion} from '../src/models/motionAgent';
import {parseSceneReply} from '../src/models/canvasScene';
import {parseWorkspaceReply,threadId,validScope,workspaceAreas,type AgentArea} from '../src/models/agentActions';
import {shareSources,validGrants} from '../src/models/workshopSources';
import { activeDesign, designVersion, type DesignVersion } from '../src/models/workshopDesign';
import type { ProductionLibrary } from '../src/models/assets';
import { cliConnection, type Connection } from './workshop-agent-cli';
import { estimateAgentCredits, mediaConnection } from './workshop-agent-model';
import { workshopPrompt } from './workshop-agent-prompt';
import {opencodeConnection} from './opencode-harness';
import {isProductionEngine} from '../src/models/productionAgent';
import {productionHandoffCapabilities} from '../src/models/productionToolDispatch';
import {productionToolCatalog} from './production-tool-registry';
import {reviewProductionContext,parseProductionReply,deviceProductionReply,invalidProductionReply,staleProduction} from './production-agent';
import {readTrustedLocal,setTrustedLocal} from './opencode-trusted-settings';
import {trustedSdkAvailability,trustedSdkConnection} from './opencode-trusted-sdk';
import {buildAgentContext, validContextTarget, validateContextAttachments, readProjectMemory,
  pinProjectMemory, deleteProjectMemory, readContextHistory, memoryDigest, type ContextPack} from './agent-context';

type RouteOptions={model?:string;effort?:string;contextTokens?:number};
type Connect = (tool:Assistant,engine?: AgentEngine,localModel?:string,options?:RouteOptions)=>Promise<Connection>;
type Deps = {
  desktop:boolean;
  bloodshotReadiness?:()=>Promise<{available:boolean;reason:string;studies?:boolean}>;
  narrationModels?:()=>Promise<SpeechModel[]>;
  dataDir:string;
  projectId:(s:unknown)=>string;
  projectDir:(id:string)=>string;
  read:(id:string)=>Promise<ProductionLibrary>;
  lock:<T>(id:string,fn:()=>Promise<T>)=>Promise<T>;
};
type Scope={projectId:string;key:string;folder:string};
type Pending = {
  key:string; review:AgentReview; stamp:string; brief:AgentBrief; original:string; pack?:ContextPack;
};
const stale='The design or assistant changed. Review this request again.';
const unavailable='Could not check this assistant. Review settings and try again.';
const stopped='The request was stopped. Check account usage before sending again.';
const invalid='Check the message and selected attachments.';
const uid=(id:unknown):id is string=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
function requireValue(value:unknown,error=invalid,code=400):asserts value {
  if(!value)throw Object.assign(Error(error),{status:code});
}
function selection(b:any) {
  requireValue(b&&assistants.includes(b.agent) &&
    (b.agent==='mediakie'?agentEngines.includes(b.engine):b.engine===undefined)&&
    (b.localModel===undefined||b.engine==='local'&&typeof b.localModel==='string'&&b.localModel.length<=120)&&
    (b.model===undefined||(b.engine==='opencode'||b.engine==='kie-library')&&typeof b.model==='string'&&/^[\w./:+-]{1,120}$/.test(b.model))&&
    (b.effort===undefined||b.engine!=='device'&&typeof b.effort==='string'&&/^[\w-]{1,40}$/.test(b.effort))&&
    (b.contextTokens===undefined||validContextTarget(b.contextTokens)));
}
const fields=(value:unknown,allowed:string[])=>typeof value==='object'&&!!value&&!Array.isArray(value)&&
  Object.keys(value).every(k=>allowed.includes(k));

// A canvas JPEG must have a bounded, explicit frame size before its scan.
// Never let a MIME prefix alone turn a local path or an arbitrary blob into an attachment.
function resizedJpeg(body:Buffer) {
  if(body.length<32||body[0]!==255||body[1]!==216||body.at(-2)!==255||body.at(-1)!==217)return false;
  let frame=false;
  for(let offset=2;offset+4<body.length;){
    if(body[offset++]!==255)return false;
    while(body[offset]===255)offset++;
    const marker=body[offset++];
    if(offset+2>body.length)return false;
    const length=body.readUInt16BE(offset);
    if(length<2||offset+length>=body.length)return false;
    if(marker===0xda)return frame;
    if([0xc0,0xc1,0xc2].includes(marker)) {
      if(frame||length<11)return false;
      const h=body.readUInt16BE(offset+3),w=body.readUInt16BE(offset+5);
      if(!w||!h||Math.max(w,h)>768)return false;
      frame=true;
    }
    offset+=length;
  }
  return false;
}
function validateBrief(b:AgentBrief) {
  selection(b);
  const text=(s:unknown,n:number)=>typeof s==='string' && s.length<=n && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s);
  requireValue(fields(b,['agent','engine','localModel','model','effort','contextTokens','rememberContext','attachments','target','mode','language','prompt','summary','note','images','references','workspace','blockout','motion','director','production'])&&
    (b.references===undefined||validGrants(b.references))&&
    fields(b.target,['itemId','versionId','revision'])&&text(b.target.itemId,100)&&text(b.target.versionId,100)&&
    Number.isSafeInteger(b.target.revision)&&['chat','draft','blockout','reframe','object','motion','explainer'].includes(b.mode)&&['en','th'].includes(b.language)&&
    text(b.prompt,MAX_MESSAGE)&&b.prompt.trim()&&text(b.summary,MAX_MESSAGE)&&typeof b.note==='boolean'&&
    Array.isArray(b.images)&&b.images.length<=MAX_AGENT_IMAGES&&
    (b.rememberContext===undefined||typeof b.rememberContext==='boolean')&&
    (b.attachments===undefined||validateContextAttachments(b.attachments))&&
    (!(b.rememberContext||b.attachments?.length||b.contextTokens!==undefined)||
      b.engine!=='device'&&!!b.workspace));
  requireValue(b.production===undefined||typeof b.production==='boolean');
  if(b.production)requireValue(b.agent==='mediakie'&&isProductionEngine(b.engine)&&b.mode==='chat'&&
    !!b.workspace&&b.workspace.commands?.length===0&&!b.images.length&&!b.references?.length&&!b.note,
    'Production Agent requires a supported MediaKie route and a reviewed production request.');
  const directing=b.mode==='blockout'||b.mode==='reframe'||b.mode==='object';
  if(directing){
    requireValue(b.workspace?.area==='Camera Lab'&&b.workspace.commands?.length===0&&
      b.engine!=='device'&&!b.summary&&b.blockout?.kind===b.mode&&validBlockoutRequest(b.blockout));
  }else requireValue(b.blockout===undefined);
  if(b.mode==='motion'){
    requireValue(b.workspace?.area==='Editing'&&b.workspace.commands?.length===0&&
      b.engine!=='device'&&!b.summary&&validMotionRequest(b.motion));
  }else requireValue(b.motion===undefined);
  if(b.mode==='explainer'){
    requireValue((b.workspace?.area==='Editing'||b.workspace?.area==='Explainer Video')&&b.workspace.commands?.length===0&&
      b.engine!=='device'&&!b.summary&&validDirector(b.director));
  }else requireValue(b.director===undefined);
  if(b.workspace!==undefined){
    requireValue(validScope(b.workspace)&&(b.mode==='chat'||directing||b.mode==='motion'||b.mode==='explainer')&&!b.images.length&&!b.references?.length&&!b.note&&
      b.target.itemId===threadId(b.workspace.area)&&b.target.versionId==='workspace-v1'&&b.target.revision===0);
  }
  const selected=new Set<string>();
  for(const pic of b.images) {
    requireValue(fields(pic,['source','assetId','jpeg'])&&(pic.source==='image'?text(pic.assetId,140)&&!!pic.assetId:pic.source==='canvas'&&pic.assetId===undefined));
    const id=pic.source+':'+(pic.assetId||'');
    requireValue(!selected.has(id));
    selected.add(id);
    // UI encodes a fresh, resized canvas. No server-side file reads, URLs,
    // paths, EXIF names or arbitrary MIME types are accepted.
    const data=pic.jpeg;
    requireValue(typeof data==='string'&&data.length<=1024*1024&&
      /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/u.test(data));
    const body=Buffer.from(data.slice(23),'base64');
    requireValue(resizedJpeg(body)&&body.toString('base64')===data.slice(23));
  }
}
function target(library:ProductionLibrary,b:AgentBrief) {
  const item=activeDesign(library.studio?.development);
  const v=designVersion(item);
  requireValue(library.revision===b.target.revision&&item&&item.id===b.target.itemId&&
    v&&v.id===b.target.versionId,stale,409);
  const sent:AgentReview['sent']=b.images.map(pic=>{
    if(pic.source==='canvas')return {source:'canvas'};
    const match=v.sources.find(s=>s.enabled&&s.assetId===pic.assetId);
    requireValue(match && library.assets.some(a=>a.id===match.assetId&&a.kind==='image'),stale,409);
    return {source:'image',assetId:match.assetId,role:match.role};
  });
  let references:AgentReview['references'];
  if(b.references?.length)try{references=shareSources(v.references??[],b.references);}
  catch{requireValue(false,stale,409);}
  return {v,sent,references};
}
const signature=(v:DesignVersion)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const summary=({source,...rest}:AgentJob)=>rest;

export function installWorkshopAgents(app:Express,d:Deps,connect:Connect=async(agent,engine,localModel,options)=>
  agent==='mediakie'?engine==='opencode'?d.desktop&&(await readTrustedLocal(d.dataDir)).enabled?trustedSdkConnection(d.dataDir,options):opencodeConnection(d.dataDir,options):mediaConnection(engine,d.dataDir,fetch,localModel,options):
    cliConnection(agent,d.desktop,options)) {
  const prefix='/api/projects/:projectId/workshop-agent';
  const capabilitiesFor=async()=>{
    const ready=await d.bloodshotReadiness?.().catch(()=>undefined);
    return productionHandoffCapabilities.map(c=>c.kind==='3d'&&ready?{...c,state:ready.available?'review-only' as const:'unavailable' as const,reason:ready.reason,...(ready.studies&&{studies:true})}:c);
  };
  const plans=new Map<string,Pending>();
  const active=new Map<string,{key:string; controller:AbortController;credits:number;task:Promise<void>;trustedLocal?:boolean}>();
  const verified=new Set<string>();
  // Retain only ordering metadata, never messages or artwork, between polls.
  // A busy project must not push another design's replies out of reach.
  const indexes=new Map<string,Map<string,{itemId:string;createdAt:string}>>();
  let shuttingDown=false;
  const scope=async(projectId:string):Promise<Scope>=>{
    const dir=d.projectDir(projectId);
    const [meta,stat]=await Promise.all([
      fs.readFile(path.join(dir,'project.json'),'utf8').then(s=>JSON.parse(s)).catch(()=>null),
      fs.stat(dir).catch(()=>null),
    ]);
    requireValue(stat?.isDirectory() && meta?.id===projectId,'Project not found',404);
    // Keep private conversations out of exported portable archives. A new
    // import or replacement of the project directory gets its own inbox.
    const key=createHash('sha256').update(JSON.stringify([projectId,meta.createdAt,stat.ino,stat.birthtimeMs])).digest('hex');
    return {projectId,key,folder:path.join(d.dataDir,'workshop-agents',key)};
  };
  const route=(fn:(s:Scope,req:Request)=>Promise<unknown>)=>async(req:Request,res:Response)=>{
    res.set('Cache-Control','no-store');
    try {
      const id=d.projectId(req.params.projectId);
      requireValue(id,'Project not found',404);
      requireValue(!res.locals.remoteAccess&&!res.locals.browserAccess &&
        ['::1','::ffff:127.0.0.1','127.0.0.1'].includes(req.socket.remoteAddress) &&
        /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host||'')&&
        req.get('X-MediaKie-Workshop')==='1'&&(req.method==='GET'||req.is('application/json')),
        'Use the assistant in the local app on this computer.',403);
      for(const [key,item] of plans)if(item.review.expiresAt<=Date.now())plans.delete(key);
      res.json(await fn(await scope(id),req));
    } catch(e:any){
      res.status(e.status||500).json({error:e.status?e.message:unavailable});
    }
  };
  const filename=(s:Scope,id:string)=>path.join(s.folder,id+'.json');
  const atomic=async(file:string,data:unknown)=>{
    const temp=file+'.'+randomUUID()+'.tmp';
    try{
      await fs.writeFile(temp,JSON.stringify(data),{mode:0o600,flag:'wx'});
      await fs.rename(temp,file);
    }finally{await fs.unlink(temp).catch(()=>{});}
  };
  const write=async(s:Scope,job:AgentJob)=>{
    await fs.mkdir(s.folder,{recursive:true,mode:0o700});
    const file=filename(s,job.id);
    // A large drawing is needed only for comparing or accepting a result.
    // Keep it out of the small receipt read while polling other requests.
    if(job.state==='done'&&job.source)await atomic(file+'.drawing',job.source);
    await atomic(file,summary(job));
  };
  const diskRecord=async(file:string)=>{
    // A poll can overlap the atomic running → final rename. APFS can report
    // zero links for the displaced inode. Reopen once and validate the same
    // handle we read, without accepting a symlink or a shared record.
    for(let attempt=0;;attempt++){
      const entry=await fs.lstat(file).catch((e:any)=>{if(e.code!=='ENOENT')throw e;});
      if(!entry)return;
      requireValue(entry.isFile(),invalid);
      const handle=await fs.open(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
      try{
        const stat=await handle.stat();
        const replaced=stat.nlink===0||entry.ino!==stat.ino||entry.dev!==stat.dev;
        if(replaced&&attempt===0)continue;
        requireValue(!replaced&&stat.isFile()&&stat.nlink===1&&stat.size<8*1024*1024,invalid);
        return JSON.parse(await handle.readFile('utf8'));
      }finally{await handle.close();}
    }
  };
  const read=async(s:Scope,id:string,detail=false):Promise<AgentJob|undefined>=>{
    requireValue(uid(id));
    const file=filename(s,id);
    const wasActive=active.get(id)?.key===s.key;
    const job:AgentJob=await diskRecord(file);
    if(!job)return;
    requireValue(job.id===id&&job.projectId===s.projectId,invalid);
    if(job.state==='running' && !wasActive && active.get(id)?.key!==s.key)
      return {...job,state:'interrupted',issue:stopped};
    if(detail){
      const attachments=await diskRecord(file+'.attachments');
      if(attachments!==undefined){
        requireValue(validateContextAttachments(attachments),invalid);
        job.attachments=attachments;
      }
    }
    if(detail && job.reply?.drafts?.length && !job.source) {
      job.source=await diskRecord(file+'.drawing');
      requireValue(job.source?.id===job.versionId,'The original request is unavailable.',404);
    }
    return job;
  };
  // The per-project inbox is private to this installation. Keep original drafts
  // immutable and the small history index independent of the live timeline.
  const takeIndex=async(s:Scope):Promise<TakeInfo[]>=>await diskRecord(path.join(s.folder,'video-takes.index'))??[];
  const takePath=(s:Scope,id:string)=>path.join(s.folder,id+'.take');
  app.get(prefix+'/takes',route(takeIndex));
  app.get(prefix+'/takes/:id',route(async(s,req)=>{
    const id=req.params.id;
    requireValue(uid(id),invalid);
    const info=(await takeIndex(s)).find(t=>t.id===id);
    requireValue(info,'Take not found.',404);
    const draft=await diskRecord(takePath(s,id));
    requireValue(validTake(draft,await d.read(s.projectId)),'Check the source media for this take.',409);
    return {...draft,...info};
  }));
  app.post(prefix+'/takes',route(async(s,req)=>d.lock(s.projectId,async()=>{
    const {parent,draft}=req.body??{};
    requireValue(draft&&Object.keys(draft).every(k=>['kind','title','prompt','answer','film','scene'].includes(k))&&
      JSON.stringify(draft).length<=1200000&&validTake(draft,await d.read(s.projectId)),invalid);
    const index=await takeIndex(s);
    const base=parent&&index.find(t=>t.id===parent&&t.kind===draft.kind);
    requireValue(parent===undefined||!!base,'Take not found.',404);
    const id=randomUUID(),session=base?.session??id;
    const info:TakeInfo={id,session,parent,title:draft.title,kind:draft.kind,createdAt:new Date().toISOString(),
      number:1+index.filter(t=>t.session===session).length};
    const next=[info,...index];
    requireValue(Buffer.byteLength(JSON.stringify(next))<8*1024*1024,'Take history is full.',409);
    await fs.mkdir(s.folder,{recursive:true,mode:0o700});
    await atomic(takePath(s,id),draft);
    try{await atomic(path.join(s.folder,'video-takes.index'),next);}
    catch(e){await fs.unlink(takePath(s,id)).catch(()=>{});throw e;}
    return info;
  })));
  const inventory=async(b:AgentBrief)=>{
    if(!b.director)return;
    const voices=await d.narrationModels?.()??[];
    try{return directorReview(b.director,voices);}
    catch{requireValue(false,invalidVoice,409);}
  };
  const connection=async(b:Pick<AgentBrief,'agent'|'engine'|'localModel'|'model'|'effort'|'contextTokens'>)=>{
    selection(b);
    const c=await connect(b.agent,b.engine,b.localModel,{model:b.model,effort:b.effort,contextTokens:b.contextTokens});
    requireValue(c.status.agent===b.agent&&c.status.engine===b.engine,unavailable,409);
    if(!c.status.issue){
      requireValue(b.model===undefined||c.status.model===b.model,'The selected model is unavailable.',409);
      requireValue(b.effort===undefined||c.status.effort===b.effort,'This reasoning level is unavailable.',409);
    }
    return verified.has(c.stamp)?{...c,status:{...c.status,verified:true}}:c;
  };
  const reserved=()=>Math.round([...active.values()].reduce((n,w)=>n+w.credits,0)*1000)/1000;
  // App-wide assent is deliberately outside project/portable memory. Existing route
  // guard rejects LAN/browser callers; only the local desktop can change it.
  const trustedStatus=async()=>{
    requireValue(d.desktop,'Use the assistant in the local app on this computer.',403);
    const preference=await readTrustedLocal(d.dataDir);
    const runtime=await trustedSdkAvailability(d.dataDir);
    return {enabled:preference.enabled,available:runtime.available&&!preference.issue,
      ...(preference.issue||runtime.issue?{issue:preference.issue||runtime.issue}:{})};
  };
  app.get(prefix+'/runtime/trusted',route(async()=>trustedStatus()));
  app.post(prefix+'/runtime/trusted',route(async(_,req)=>{
    requireValue(d.desktop,'Use the assistant in the local app on this computer.',403);
    requireValue(fields(req.body,['enabled','confirmed'])&&typeof req.body.enabled==='boolean'&&
      (req.body.confirmed===undefined||typeof req.body.confirmed==='boolean'));
    await setTrustedLocal(d.dataDir,req.body.enabled,req.body.confirmed===true);
    // A permission change invalidates any OpenCode proposal. Revocation also
    // cancels active trusted work regardless of project; other engines continue.
    for(const [id,plan] of plans)if(plan.brief.engine==='opencode')plans.delete(id);
    if(!req.body.enabled)for(const job of active.values())if(job.trustedLocal)job.controller.abort();
    return trustedStatus();
  }));
  app.post(prefix+'/status',route(async(_,req)=>(await connection(req.body)).status));
  app.get(prefix+'/production/tools',route(async()=>({tools:productionToolCatalog,capabilities:await capabilitiesFor()})));
  app.get(prefix+'/memory',route(async(s)=>readProjectMemory(s.folder)));
  app.post(prefix+'/memory/pin',route(async(s,req)=>{
    requireValue(fields(req.body,['text']));
    return d.lock(s.projectId,async()=>{
      requireValue((await scope(s.projectId)).key===s.key,stale,409);
      return pinProjectMemory(s.folder,req.body.text);
    });
  }));
  app.post(prefix+'/memory/delete',route(async(s,req)=>{
    requireValue(fields(req.body,['id']));
    return d.lock(s.projectId,async()=>{
      requireValue((await scope(s.projectId)).key===s.key,stale,409);
      // A review snapshot may still contain this pin, so invalidate outstanding reviews.
      const result=await deleteProjectMemory(s.folder,req.body.id);
      for(const [id,plan] of plans)if(plan.key===s.key&&plan.pack?.pinDigest)plans.delete(id);
      return result;
    });
  }));
  app.post(prefix+'/review',route(async(s,req)=>{
    const b:AgentBrief=req.body;
    validateBrief(b);
    const {status,stamp}=await connection(b);
    requireValue(!status.issue,status.issue,409);
    requireValue(status.connected&&status.compatible&&!!stamp,unavailable,409);
    requireValue(status.billing!=='unknown','Pricing is unavailable for this account or model. Sending is paused.',409);
    requireValue(!b.images.length||status.images,'This assistant accepts text only. Remove the pictures or choose another assistant.');
    // Workspace conversations have their own private thread. They never
    // create a design, attach project files or acquire a project write lease.
    const work=b.workspace;
    const resolved=work?undefined:target(await d.read(s.projectId),b);
    const v=resolved?.v;
    const director=await inventory(b);
    const review:AgentReview={
      ...(director&&{director}),
      id:randomUUID(),projectId:s.projectId,itemId:b.target.itemId,versionId:b.target.versionId,number:v?.number??0,
      ...(work&&{workspace:work}),...(b.blockout&&{blockout:b.blockout}),...(b.motion&&{motion:b.motion}),
      revision:b.target.revision,mode:b.mode,status,prompt:b.prompt.trim(),summary:b.summary.trim(),
      ...(resolved?.references?{references:resolved.references}:{}),
      note:b.note?v.note:'',sent:resolved?.sent??[],expiresAt:Date.now()+5*60_000,reserved:reserved(),
    };
    let pack:ContextPack|undefined;
    const productionLibrary=b.production?await d.read(s.projectId):undefined;
    if(productionLibrary){
      review.production=true;
      const target=b.contextTokens??Math.min(status.contextTokens??32768,32768);
      review.productionContext=reviewProductionContext(s.projectId,productionLibrary,await capabilitiesFor(),target<8192,b.prompt);
    }
    if(b.rememberContext||b.attachments?.length||b.contextTokens!==undefined||b.production&&b.engine!=='device'){
      const allowed=[4096,8192,16384,32768].filter(n=>n<=(status.contextTokens??32768));
      const targetTokens=b.contextTokens??allowed.at(-1);
      requireValue(targetTokens,'The selected model has no supported estimated input context target.',409);
      requireValue(!status.contextTokens||targetTokens<=status.contextTokens,'Choose a context target supported by this model.',409);
      const [library,memory,history]=b.rememberContext?await Promise.all([
        productionLibrary??d.read(s.projectId),readProjectMemory(s.folder),readContextHistory(s.folder,s.projectId,b.target.itemId),
      ]):[undefined,undefined,[]];
      // Production's reviewed registry snapshot is already in the base prompt;
      // never add a duplicate unredacted project snapshot from memory assembly.
      pack=buildAgentContext({base:workshopPrompt(review,b.language),targetTokens,
        images:b.images.length,attachments:b.attachments,library:b.production?undefined:library,memory,history});
      if(review.productionContext){pack.meter.sourceCount+=3;pack.meter.truncated||=review.productionContext.truncated;}
      review.context=pack.meter;
      review.contextTokens=targetTokens;
      review.rememberContext=!!b.rememberContext;
      if(b.attachments?.length)review.attachments=b.attachments;
    }
    if(b.model!==undefined)review.model=b.model;
    if(b.effort!==undefined)review.effort=b.effort;
    review.credits=estimateAgentCredits(review,b.language,pack);
    if(plans.size>=8)plans.delete(plans.keys().next().value);
    plans.set(review.id,{key:s.key,review,stamp,brief:b,original:v?signature(v):'',pack});
    const expiry=setTimeout(()=>plans.delete(review.id),5*60_000);
    expiry.unref();
    return review;
  }));
  app.post(prefix+'/dismiss',route(async(s,req)=>{
    const id=req.body?.id;
    if(plans.get(id)?.key===s.key)plans.delete(id);
    return {ok:true};
  }));
  const execute=async(s:Scope,job:AgentJob,plan:Pending,cli:Connection,controller:AbortController)=>{
    const {brief,review}=plan;
    const timer=setTimeout(()=>controller.abort(),review.director?370000:160000);
    try {
      const {rules,input}=plan.pack??workshopPrompt(review,brief.language);
      const {text,usage,model}=review.production&&brief.engine==='device'?{text:deviceProductionReply(review,brief.language),usage:undefined,model:undefined}:
        await cli.run({mode:review.mode,language:brief.language,instructions:rules,
          ...(review.production&&{production:true}),
          ...(review.director&&{shotCount:review.director.kind==='voice'?0:review.director.kind==='shot'?1:review.director.count}),
          text:input,images:brief.images.map(pic=>pic.jpeg),signal:controller.signal,...(review.contextTokens&&{contextTokens:review.contextTokens})});
      if(controller.signal.aborted)throw Error(stopped);
      job.usage=usage;
      if(model) job.model=model;
      if(review.production){
        requireValue(review.productionContext&&(await scope(s.projectId)).key===s.key,staleProduction,409);
        const library=await d.read(s.projectId);
        if(controller.signal.aborted)throw Error(stopped);
        job.reply=parseProductionReply(text,{projectId:s.projectId,library,capabilities:await capabilitiesFor()},review.productionContext,review.prompt);
      }else if(review.director)job.reply=parseFilm(text,review.director);
      else if(review.workspace?.area==='3D Video'&&!review.workspace.commands.length)job.reply=parseSceneReply(text);
      else if(review.motion)job.reply=parseMotion(text,review.motion,review.prompt);
      else if(review.blockout){
        const blockout=parseBlockout(text,review.blockout);
        job.reply={blockout,answer:blockout.kind==='blockout'?blockout.plan.title:blockout.kind==='object'?
          (brief.language==='th'?'แก้วัตถุ':'Edit object'):blockout.camera.mm+' mm',drafts:[]};
      }else job.reply=review.workspace?parseWorkspaceReply(text,review.workspace.commands):parseAgentReply(text,review.mode,job.source);
      job.state='done';
      verified.add(cli.stamp);
    } catch(e:any) {
      job.state=controller.signal.aborted?'cancelled':'failed';
      job.issue=controller.signal.aborted?stopped:publicFailure(e);
    } finally {
      clearTimeout(timer);
      if(!job.reply?.drafts.length)delete job.source;
      // Keep the initial running receipt on an I/O error. After restart it is
      // classified as interrupted; it must never become an automatic retry.
      try{await write(s,job);} finally {active.delete(job.id);}
    }
  };
  app.post(prefix+'/send',route(async(s,req)=>{
    requireValue(fields(req.body,['id','confirmed','budget','allowAccount','includeGlobal','allowUncapped']));
    const {id,confirmed,budget,allowAccount,includeGlobal,allowUncapped}=req.body??{};
    requireValue(uid(id)&&confirmed===true,'Review this request before sending.',409);
    const existing=await read(s,id);
    if(existing)return summary(existing);
    const plan=plans.get(id);
    requireValue(plan?.key===s.key,stale,409);
    const {review,brief}=plan;
    requireValue(review.status.billing!=='account'||allowAccount===true,'Confirm one request on your CLI account.',409);
    requireValue(review.status.outputCapEnforced!==false||allowUncapped===true,'Confirm that this provider may exceed the estimated cost.',409);
    requireValue(!review.status.globalInstructions||includeGlobal===true,'Review your CLI instructions before sending.',409);
    if(review.director)requireValue(JSON.stringify((await inventory(brief)).models)===JSON.stringify(review.director.models),stale,409);
    const cli=await connection(brief);
    return d.lock(s.projectId,async()=>{
      const prior=await read(s,id);
      if(prior)return summary(prior);
      requireValue(cli.stamp===plan.stamp&&!cli.status.issue&&cli.status.compatible&&cli.status.connected&&
        cli.status.billing===review.status.billing&&cli.status.model===review.status.model&&
        cli.status.destination===review.status.destination&&cli.status.globalInstructions===review.status.globalInstructions&&
        cli.status.trustedLocal===review.status.trustedLocal&&cli.status.effort===review.status.effort&&cli.status.contextTokens===review.status.contextTokens&&cli.status.outputCapEnforced===review.status.outputCapEnforced&&
        (!brief.images.length||cli.status.images)&&
        (await scope(s.projectId)).key===s.key,stale,409);
      if(review.productionContext){
        const actual=await capabilitiesFor();
        requireValue(review.productionContext.capabilities.every(c=>actual.some(a=>a.kind===c.kind&&a.state===c.state&&!!a.studies===!!c.studies)),staleProduction,409);
      }
      const revision=review.productionContext?.revision??plan.pack?.memoryRevision;
      if(revision!==undefined)requireValue((await d.read(s.projectId)).revision===revision,review.production?staleProduction:stale,409);
      if(plan.pack?.pinDigest!==undefined)requireValue(memoryDigest(await readProjectMemory(s.folder))===plan.pack.pinDigest,stale,409);
      const v=brief.workspace?undefined:target(await d.read(s.projectId),brief).v;
      requireValue(plans.get(id)===plan&&review.expiresAt>Date.now()&&(!v||signature(v)===plan.original),stale,409);
      requireValue(!shuttingDown&&active.size<5,'Other assistant requests are running. Try again shortly.',409);
      if(review.credits!==undefined)requireValue(Number.isFinite(budget) && Math.round((review.credits+reserved())*1000)/1000<=budget,
        'The credit limit must cover this request and pending work.',409);
      const job:AgentJob={
        id,projectId:s.projectId,itemId:review.itemId,versionId:review.versionId,number:review.number,revision:review.revision,
        ...(review.workspace&&{workspace:review.workspace}),
        ...(review.production&&{production:true}),
        agent:brief.agent,engine:brief.engine,model:review.status.model,mode:review.mode,prompt:review.prompt,
        ...(review.references?.length?{references:review.references}:{}),
        note:review.note,summary:review.summary,sent:review.sent,credits:review.credits,
        ...(review.effort!==undefined&&{effort:review.effort}),
        ...(review.context&&{context:{estimatedTokens:review.context.estimatedTokens,targetTokens:review.context.targetTokens,
          sourceCount:review.context.sourceCount,truncated:review.context.truncated},contextTokens:review.contextTokens,rememberContext:review.rememberContext}),
        createdAt:new Date().toISOString(),state:'running',source:review.mode==='draft'?v:undefined,
      };
      const controller=new AbortController();
      const work={key:s.key,controller,credits:review.credits??0,task:Promise.resolve(),trustedLocal:cli.status.trustedLocal===true};
      active.set(id,work);
      try{
        if(review.attachments?.length){
          await fs.mkdir(s.folder,{recursive:true,mode:0o700});
          await atomic(filename(s,job.id)+'.attachments',review.attachments);
        }
        await write(s,job);
      }catch(e){active.delete(id);throw e;}
      plans.delete(id);
      const receipt=summary(job);
      work.task=execute(s,job,plan,cli,controller).catch(()=>{});
      return receipt;
    });
  }));
  app.get(prefix+'/jobs',route(async(s,req)=>{
    const {design,take,area}=req.query;
    requireValue(area===undefined||(typeof area==='string'&&workspaceAreas.includes(area as AgentArea)&&!design));
    requireValue(design===undefined||typeof design==='string'&&design.length<=100);
    requireValue(take===undefined||typeof take==='string'&&/^[1-9]\d{0,6}$/.test(take));
    const limit=Number(take??50);
    const files=await fs.readdir(s.folder).catch((e:any)=>{if(e.code==='ENOENT')return [];throw e;});
    const ids=files.filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5)).filter(uid);
    if(!indexes.has(s.key)){
      if(indexes.size>=4)indexes.delete(indexes.keys().next().value);
      indexes.set(s.key,new Map());
    }
    const index=indexes.get(s.key);
    const missing=ids.filter(id=>!index.has(id));
    for(let i=0;i<missing.length;i+=8){
      await Promise.all(missing.slice(i,i+8).map(async id=>{
        const record=await read(s,id);
        if(record)index.set(id,{itemId:record.itemId,createdAt:record.createdAt});
      }));
    }
    const sorted=ids.filter(id=>index.has(id)).sort((a,b)=>
      index.get(b).createdAt.localeCompare(index.get(a).createdAt)||b.localeCompare(a));
    let selected=0;
    const wanted=sorted.filter((id,i)=>{
      if(area!==undefined)return index.get(id).itemId===threadId(area as AgentArea)&&++selected<=limit;
      if(design&&index.get(id).itemId.startsWith('workspace/'))return false;
      const here=design&&index.get(id).itemId===design;
      if(here)selected++;
      return i<50||active.get(id)?.key===s.key||(here&&selected<=limit);
    });
    const jobs:Omit<AgentJob,'source'>[]=[];
    for(let i=0;i<wanted.length;i+=8){
      const rows=await Promise.all(wanted.slice(i,i+8).map(id=>read(s,id)));
      for(const row of rows)if(row){
        const item=summary(row);
        if(item.reply?.film)item.reply={answer:item.reply.answer,drafts:[]};
        jobs.push(item);
      }
    }
    return jobs;
  }));
  app.get(prefix+'/jobs/:id',route(async(s,req)=>{
    const job=await read(s,String(req.params.id),true);
    requireValue(job,'The original request is unavailable.',404);
    return job;
  }));
  app.post(prefix+'/cancel',route(async(s,req)=>{
    const id=req.body?.id;
    const job=await read(s,id);
    requireValue(job,'The original request is unavailable.',404);
    const work=active.get(id);
    if(work?.key===s.key && job.state==='running')work.controller.abort();
    return {ok:true};
  }));
  app.locals.stopWorkshopAgents=async()=>{
    shuttingDown=true;
    plans.clear();
    const running=[...active.values()];
    running.forEach(w=>w.controller.abort());
    await Promise.allSettled(running.map(w=>w.task));
  };
  return {verifyProductionProposal:async(projectId:string,jobId:string,proposal:unknown):Promise<boolean>=>{
    try{
      if(!uid(jobId)||d.projectId(projectId)!==projectId)return false;
      const job=await read(await scope(projectId),jobId,true);
      return !!(job?.production&&job.state==='done'&&job.reply?.productionProposal&&JSON.stringify(job.reply.productionProposal)===JSON.stringify(proposal));
    }catch{return false;}
  }};
}

// Never surface a process log, thrown OS path or provider response as UI text.
function publicFailure(e:any):string {
  const safe=[
    invalidBlockout,invalidMotion,invalidFilm,invalidScene,invalidVoice,invalidProductionReply,staleProduction,
    'The assistant returned an invalid proposal. Your drawing is unchanged.',
    'The assistant returned an invalid action. Nothing was changed.',
    'The model could not complete the request. Check the connection, model and credits.',
    'Could not reach the local model. Check the server, model and image support.',
    'Sign in with this CLI on your Mac, then check again.',
    'The assistant reached its account limit.',
    'The CLI did not return a usable answer. Check sign-in and account limits.',
    'The CLI timed out. Check account usage before sending again.',
    'The CLI reply was too large.',
    'This CLI lacks the required isolation or output options. Update it and check again.',
    'This reasoning level is unavailable.',
    'OpenCode is experimental and has not been configured.',
    'OpenCode requires a verified, pinned private runtime and local model.',
    'OpenCode does not support this model, reasoning level or context setting.',
    'OpenCode did not return a complete, safe reply. No changes were applied.',
    'The approved context budget is too small. Reduce the brief or increase the context setting.',
  ];
  return safe.includes(e?.message)?e.message:'No usable answer was received. Check the assistant and your account before trying again.';
}
