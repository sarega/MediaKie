import {createHash,randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {Express,Request,Response} from 'express';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
import {fields,integer} from '../src/models/motionData';
import {sequenceIdentity} from '../src/models/namedSequences';
import {validProductionMediaProposal} from '../src/models/productionTools';
import {prepareMotionHandoff} from '../src/models/productionMotionHandoff';
import {engineManifest} from '../src/models/productionEngines';
import {motionProfiles,motionOutput} from '../src/models/motionRender';
import {motionDimensions} from '../src/models/motion';
import {checkMotionDocument,validMotionDocument,sourceAssetIds,sourceChanged,sourceInvalid,
  type MotionDocument,type MotionRevision} from '../src/models/motionDocument';

export const motionDigest=(doc:MotionDocument)=>createHash('sha256').update(JSON.stringify(doc)).digest('hex');
const maxBytes=8*1024*1024;
const error=(message:string,status=422)=>Object.assign(Error(message),{status});
const uuid=(s:unknown)=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const sha=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export function validateMotionSources(library:ProductionLibrary){
  const versions=library.motionSources===undefined?[]:library.motionSources;
  if(!Array.isArray(versions)||versions.length>512||Buffer.byteLength(JSON.stringify(versions))>maxBytes)throw Error(sourceInvalid);
  const media=new Map(library.assets.map(a=>[a.id,a]));
  const heads=new Map<string,MotionRevision>();
  for(const v of versions){
    if(!fields(v,['id','revision','sequenceId','baseRevision','savedAt','sdk','digest','document',...(v?.origin===undefined?[]:['origin'])])||
       typeof v.id!=='string'||!/^motion_[a-f0-9-]{36}$/.test(v.id)||typeof v.sequenceId!=='string'||!/^[\w-]{1,100}$/.test(v.sequenceId)||
       !integer(v.baseRevision,0,Number.MAX_SAFE_INTEGER)||v.revision!==(heads.get(v.id)?.revision??0)+1||
       typeof v.savedAt!=='string'||!Number.isFinite(Date.parse(v.savedAt))||new Date(v.savedAt).toISOString()!==v.savedAt||
       typeof v.sdk!=='string'||!/^\d+\.\d+\.\d+$/.test(v.sdk)||
       v.origin!==undefined&&(!fields(v.origin,['jobId','proposalId'])||!uuid(v.origin.jobId)||
         typeof v.origin.proposalId!=='string'||!/^proposal-[a-f0-9]{64}$/.test(v.origin.proposalId))||
       !validMotionDocument(v.document,media)||motionDigest(v.document)!==v.digest)throw Error(sourceInvalid);
    const prev=heads.get(v.id);
    if(prev&&(v.baseRevision<=prev.baseRevision||JSON.stringify(v.origin)!==JSON.stringify(prev.origin)))throw Error(sourceInvalid);
    heads.set(v.id,v);
  }
  for(const asset of library.assets){
    const r=asset.motionRender;
    if(r===undefined)continue;
    if(!fields(r,['id','revision','rowId','profile','version','engine','stamp','digest','jobId','frames','fps','baseRevision','inputs'])||
      r.version!==1||typeof r.id!=='string'||!/^motion_[a-f0-9-]{36}$/.test(r.id)||!integer(r.revision,1,512)||
      typeof r.rowId!=='string'||!/^[-\w]{1,80}$/.test(r.rowId)||!motionProfiles.includes(r.profile)||
      !sha(r.stamp)||!sha(r.digest)||!sha(asset.contentDigest)||!uuid(r.jobId)||!integer(r.baseRevision,0,Number.MAX_SAFE_INTEGER)||
      typeof r.engine!=='string'||!/^\d+\.\d+\.\d+$/.test(r.engine)||!integer(r.frames,1,864000)||
      !fields(r.fps,['num','den'])||!integer(r.fps.num,1,60000)||![1,1001].includes(r.fps.den)||
      !Array.isArray(r.inputs)||r.inputs.length>100||!r.inputs.every(i=>fields(i,['id','digest'])&&sha(i.digest)&&
        typeof i.id==='string'&&/^[\w-]{1,200}$/.test(i.id))||new Set(r.inputs.map(i=>i.id)).size!==r.inputs.length)
      throw Error(sourceInvalid);
    const m=asset.metadata;
    if(!m||asset.kind!=='video'||m.codec!==(r.profile==='alpha'?'prores':r.profile==='webm'?'vp9':'h264')||
      m.fps!==r.fps.num/r.fps.den||m.duration!==r.frames/m.fps)throw Error(sourceInvalid);
    const local=versions.find(v=>v.id===r.id&&v.revision===r.revision);
    if(!local)continue; // A reused derivative may be detached from its original project.
    const row=local.document.rows.find(row=>row.id===r.rowId);
    if(!row?.included||local.digest!==r.digest||local.sdk!==r.engine||!row.cues.length||
      JSON.stringify(sourceAssetIds([row]))!==JSON.stringify(r.inputs.map(i=>i.id)))throw Error(sourceInvalid);
    const {width,height,ratio,fps}=local.document;
    const dimensions=motionDimensions({...emptyStudio().sequence,ratio,fps,frameSize:{width,height}});
    const expected=motionOutput(dimensions,row.frames,fps,r.profile);
    if(r.frames!==expected.frames||r.fps.num!==expected.rate.num||r.fps.den!==expected.rate.den||
      m.width!==expected.width||m.height!==expected.height)throw Error(sourceInvalid);
  }
}
export function guardLocalEngine(req:Request,res:Response){
  if(res.locals.remoteAccess||res.locals.browserAccess||
     !['::1','::ffff:127.0.0.1','127.0.0.1'].includes(req.socket.remoteAddress)||
     !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host||'')||
     req.get('X-MediaKie-Workshop')!=='1'||req.get('Origin')&&req.get('Origin')!=='http://'+req.headers.host||
     (req.method!=='GET'&&!req.is('application/json')))throw error('Use the local editor on this computer.',403);
  res.set('Cache-Control','no-store');
}
type Store={
  projectId:(id:unknown)=>string|null;projectDir:(id:string)=>string;
  lock:<T>(id:string,task:()=>Promise<T>)=>Promise<T>;
  read:(id:string)=>Promise<ProductionLibrary>;write:(id:string,value:ProductionLibrary)=>Promise<void>;
  verifyProposal:(id:string,jobId:string,proposal:unknown)=>Promise<boolean>;
};
export function installMotionSources(app:Express,d:Store){
  app.put('/api/projects/:projectId/production/motion-sources',async(req,res)=>{
    try{
      guardLocalEngine(req,res);
      const id=d.projectId(req.params.projectId);
      const b=req.body;
      if(!id||!fields(b,['projectId','revision','sequenceId','source','document',...(b?.receipt===undefined?[]:['receipt']),
        ...(b?.upgradeFrom===undefined?[]:['upgradeFrom'])])||
         b.projectId!==id||Buffer.byteLength(JSON.stringify(b))>512*1024)throw error(sourceInvalid);
      const next=await d.lock(id,async()=>{
        await fs.access(path.join(d.projectDir(id),'project.json')).catch(()=>{throw error('Project not found',404);});
        const library=await d.read(id);
        const sequenceId=sequenceIdentity(library.studio??emptyStudio()).id;
        if(b.revision!==library.revision||b.sequenceId!==sequenceId)throw error(sourceChanged,409);
        const versions=library.motionSources??[];
        const existing=b.source===null?undefined:versions.slice().reverse().find(s=>s.id===b.source?.id);
        if(b.source!==null&&(!fields(b.source,['id','revision'])||!existing||b.source.revision!==existing.revision))throw error(sourceChanged,409);
        const upgrade=existing&&existing.sdk!==engineManifest.motion.sdk?existing.sdk:undefined;
        if(b.upgradeFrom!==upgrade)throw error('Review this SDK version before saving a new revision.',409);
        const doc:MotionDocument=b.document;
        try{checkMotionDocument(doc,id,library);}catch{throw error(sourceInvalid);}
        let origin=existing?.origin;
        if(b.receipt!==undefined){
          const r=b.receipt;
          if(existing||!fields(r,['jobId','proposal'])||!uuid(r.jobId)||!validProductionMediaProposal(r.proposal)||
             r.proposal.mediaKind!=='motion'||r.proposal.projectId!==id||r.proposal.baseRevision!==library.revision||
             !await d.verifyProposal(id,r.jobId,r.proposal))throw error(sourceChanged,409);
          const draft=prepareMotionHandoff(r.proposal,id,library);
          if(doc.brief?.article!==draft.prompt||sourceAssetIds(doc.rows).some(key=>!r.proposal.assetIds.includes(key)))
            throw error('Review the production proposal again.',409);
          origin={jobId:r.jobId,proposalId:r.proposal.id};
        }
        const digest=motionDigest(doc);
        if(!upgrade&&existing?.digest===digest)return library;
        const saved:MotionRevision={id:existing?.id??'motion_'+randomUUID(),revision:(existing?.revision??0)+1,
          sequenceId,baseRevision:library.revision,savedAt:new Date().toISOString(),sdk:engineManifest.motion.sdk,
          digest,document:doc,...(origin&&{origin})};
        const updated={...library,motionSources:[...versions,saved],revision:library.revision+1};
        try{validateMotionSources(updated);}catch{throw error(sourceInvalid);}
        await d.write(id,updated);
        return updated;
      });
      res.json(next);
    }catch(e:any){res.status(e.status||500).json({error:e.status?e.message:sourceInvalid});}
  });
}
