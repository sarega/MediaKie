import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import type {ProductionLibrary} from '../src/models/assets';
import {fields,integer} from '../src/models/motionData';
import {sceneEngine,sceneSourceId,validSceneSpec,sceneLength,sceneProfiles,type SceneRef,type SceneSource,type SceneSpec} from '../src/models/productionScene';
import {glbByteLimit,validSceneModel} from '../src/models/sceneModel';
import {SUPPORTED_FPS,fpsExact} from '../src/models/timebase';
import {sequenceIdentity} from '../src/models/namedSequences';
import {sha256} from './engine-files';
import {failure} from './engine-worker';

const hash=(v:any)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const id=(v:any)=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const engineVersion=(v:unknown)=>typeof v==='string'&&/^[\w][.\w-]{0,79}$/.test(v);
const digest=(spec:SceneSpec,code:string)=>sha256(JSON.stringify([spec,code]));
const stale='Scene changed. Reopen the approved source.';
export function validateSceneSources(library:ProductionLibrary){
  const sources=library.sceneSources===undefined?[]:library.sceneSources;
  if(!Array.isArray(sources)||sources.length>512||Buffer.byteLength(JSON.stringify(sources))>12*1024*1024)throw failure(stale);
  const heads=new Map<string,SceneSource>();
  const media=new Map(library.assets.map(a=>[a.id,a]));
  for(const s of sources){
    const prev=heads.get(s?.id);
    if(!fields(s,['id','revision','version','baseRevision','sequenceId','savedAt','spec','codeDigest','digest',
        ...(s?.engine===undefined?[]:['engine']),...(s?.origin===undefined?[]:['origin'])])||
      s.engine!==undefined&&!engineVersion(s.engine)||s.version!==1||!sceneSourceId({id:s.id,revision:s.revision})||
      s.revision!==(prev?.revision??0)+1||!integer(s.baseRevision,0,Number.MAX_SAFE_INTEGER)||
      prev&&(prev.baseRevision>=s.baseRevision||JSON.stringify(prev.origin)!==JSON.stringify(s.origin))||
      typeof s.sequenceId!=='string'||!/^[\w-]{1,100}$/.test(s.sequenceId)||typeof s.savedAt!=='string'||
      !Number.isFinite(Date.parse(s.savedAt))||new Date(s.savedAt).toISOString()!==s.savedAt||
      s.origin!==undefined&&(!fields(s.origin,['jobId','proposalId'])||!id(s.origin.jobId)||
        typeof s.origin.proposalId!=='string'||!/^proposal-[a-f0-9]{64}$/.test(s.origin.proposalId))||
      !validSceneSpec(s.spec)||!hash(s.codeDigest)||digest(s.spec,s.codeDigest)!==s.digest)throw failure(stale);
    if(s.spec.preset==='camera')for(const o of s.spec.objects){
      if(!o.assetId)continue;
      const a=media.get(o.assetId);
      if(!a||a.kind!=='archive'||!a.url.endsWith('.glb')||a.contentDigest!==o.assetDigest)throw failure(stale);
    }
    heads.set(s.id,s);
  }
  for(const a of library.assets){
    if(a.sceneModel!==undefined&&(!validSceneModel(a.sceneModel)||a.kind!=='archive'||!a.url.endsWith('.glb')||
      !hash(a.contentDigest)||!integer(a.metadata?.bytes,32,glbByteLimit)))throw failure(stale);
    const r=a.sceneRender;
    if(r===undefined)continue;
    if(!fields(r,['version','source','digest','jobId','engine','stamp','binaryDigest','role','profile','frames','frame','fps','spp'])||
      !sceneSourceId(r.source)||!hash(r.digest)||!id(r.jobId)||r.version!==1||!hash(r.stamp)||
      !engineVersion(r.engine)||!hash(r.binaryDigest)||
      typeof r.profile!=='string'||!Object.hasOwn(sceneProfiles,r.profile)||!integer(r.frame,0,480)||!integer(r.frames,1,480)||
      !SUPPORTED_FPS.some(f=>f===r.fps)||r.spp!==sceneProfiles[r.profile].spp)throw failure(stale);
    const {ext,width,height}=sceneProfiles[r.profile],m=a.metadata;
    if(!m||!hash(a.contentDigest)||r.role!==(ext==='glb'?'model':ext==='png'?'still':r.profile==='final'?'final':'previs')||
      (ext==='glb'?(!a.sceneModel||m.codec!=='glb'||m.mimeType!=='model/gltf-binary'):
        (m.width!==width||m.height!==height||a.kind!==(ext==='mp4'?'video':'image')||m.codec!==(ext==='mp4'?'h264':'png')))||
      (ext==='mp4'?(r.frame!==0||m.fps!==fpsExact(r.fps)||m.duration!==r.frames/m.fps):r.frames!==1))throw failure(stale);
    const local=sources.find(s=>s.id===r.source.id&&s.revision===r.source.revision);
    // Copied Library derivatives remain playable even without a local source.
    if(local){
      const {fps,frames}=sceneLength(local.spec);
      if(local.digest!==r.digest||local.engine&&r.engine!==local.engine||r.fps!==fps||r.frame>=frames||ext==='mp4'&&r.frames!==frames)
        throw failure(stale);
    }
  }
}
export function resolveScene(library:ProductionLibrary,spec:SceneSpec,source:SceneRef|null,codeDigest:string,
  engine:string,upgradeFrom?:unknown,origin?:SceneSource['origin']){
  const versions=library.sceneSources??[];
  const existing=source&&versions.find(s=>s.id===source.id&&s.revision===source.revision);
  if(source!==null&&(!sceneSourceId(source)||!existing||origin))throw failure(stale,409);
  if(existing&&(existing.spec.preset!==spec.preset||existing.spec.preset==='camera'&&spec.preset==='camera'&&
    (spec.sceneId!==existing.spec.sceneId||spec.shotId!==existing.spec.shotId)))throw failure(stale,409);
  const prior=existing?sceneEngine(existing,library.assets):undefined;
  const migrate=prior!==undefined&&prior!==engine;
  if(upgradeFrom!==(migrate?prior:undefined))throw failure('Engine changed. Review the render again.',409);
  // Editors may serialize record fields in another order. Keep the original
  // snapshot and its exact digest when only that ordering changed.
  if(existing&&!migrate&&existing.codeDigest===codeDigest&&isDeepStrictEqual(existing.spec,spec))
    return {existing,spec:existing.spec,digest:existing.digest,codeDigest,engine,baseRevision:library.revision};
  const stamp=digest(spec,codeDigest);
  const same=existing&&!versions.some(s=>s.id===existing.id&&s.revision>existing.revision);
  return {spec,digest:stamp,codeDigest,engine,baseRevision:library.revision,parent:same?source:null,
    sequenceId:library.studio?sequenceIdentity(library.studio).id:'main',origin:origin??existing?.origin};
}
export function sceneRevision(plan:ReturnType<typeof resolveScene>){
  if(plan.existing)return {ref:{id:plan.existing.id,revision:plan.existing.revision}};
  const ref={id:plan.parent?.id??'scene_'+randomUUID(),revision:(plan.parent?.revision??0)+1};
  const sceneSource:SceneSource={...ref,version:1,baseRevision:plan.baseRevision,sequenceId:plan.sequenceId,savedAt:new Date().toISOString(),
    spec:plan.spec,digest:plan.digest,codeDigest:plan.codeDigest,engine:plan.engine,...(plan.origin&&{origin:plan.origin})};
  return {ref,sceneSource};
}
