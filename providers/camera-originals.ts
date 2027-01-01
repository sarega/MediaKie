import {createReadStream,constants} from 'node:fs';
import {copyFile,mkdir,open,readFile,rename,stat,unlink,writeFile} from 'node:fs/promises';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {basename,join} from 'node:path';
import type {IncomingMessage} from 'node:http';
import type {ProductionAsset} from '../src/models/assets';
import {getSequenceById,updateSequenceById} from '../src/models/storyHierarchy';
import {cameraInBin,cameraMaxBytes,type CameraSlate} from '../src/models/cameraTake';
import type {CameraArm,CameraTransfer,CameraOriginal} from '../src/models/cameraTiming';
import {inspectCameraMedia,parseSlate,type CameraDependencies} from './camera-takes';
import {compareCameraFrames,inspectCameraFrames} from './camera-alignment';

const maxChunk=1024*1024;
// A queued original is scoped to the phone page's origin. Remember the
// actual listener, including a fallback when another Studio is running.
export const cameraPorts=[48367,48368,48369,48370,48371,48372,48373,48374];
type CameraPort={local:boolean;port:number};
const reject=(message:string,status=400):never=>{throw Object.assign(Error(message),{status});};
const hex=(value:string)=>createHash('sha256').update(value).digest('hex');
type Metadata={
  slate:CameraSlate; receiver:string; proof:string; created:number;
  total?:number; digest?:string; headMs?:number; started?:number; interrupted?:boolean; confirmed?:boolean;
};
type Signal=(t:CameraTransfer)=>void;
async function sha256(file:string){
  const hash=createHash('sha256');
  for await(const bytes of createReadStream(file))hash.update(bytes);
  return hash.digest('hex');
}
async function identify(file:string){
  const fd=await open(file,'r');
  try{
    const bytes=Buffer.alloc(12);
    if((await fd.read(bytes)).bytesRead<12)reject('Invalid original.');
    if(bytes.readUInt32BE(0)===0x1a45dfa3)return true;
    if(bytes.toString('ascii',4,8)!=='ftyp')reject('Invalid original.');
    return false;
  }finally{await fd.close();}
}
function sameSlate(a:CameraSlate,b:CameraSlate){
  return a.hybrid&&b.hybrid&&a.sequenceId===b.sequenceId&&a.id===b.id&&a.fps===b.fps&&
    a.anchorFrame===b.anchorFrame&&a.startedAt===b.startedAt&&a.cueId===b.cueId&&a.cueStart===b.cueStart&&
    a.limit===b.limit&&a.rangeFrames===b.rangeFrames;
}

// This store is separate from the HTTP media library. A project-bound,
// host-issued capability names exactly one take and never a filesystem path.
export function createCameraInbox(d:CameraDependencies){
  const busy=new Map<string,Promise<unknown>>();
  async function serial<T>(key:string,fn:()=>Promise<T>){
    const result=(busy.get(key)??Promise.resolve()).catch(()=>{}).then(fn);
    busy.set(key,result);
    try{return await result;}finally{if(busy.get(key)===result)busy.delete(key);}
  }
  const checking=new Map<string,Promise<void>>();
  const failures=new Set<string>();
  return async function cameraInbox(project:string){
    const root=d.projectDir(project);
    const stamp=async()=>{const s=await stat(root);return hex([root,s.ino,s.birthtimeMs].join('|'));};
    const receiver=await stamp();
    const location=(id:string)=>join(root,'.camera-inbox',id);
    const portPath=(local:boolean)=>join(root,'.camera-inbox',local?'local-port':'phone-port');
    async function savedPort(local:boolean){
      const value=await readFile(portPath(local),'utf8').catch(e=>{
        if(e.code==='ENOENT')return '';
        throw e;
      });
      return cameraPorts.find(p=>String(p)===value);
    }
    async function arm(raw:unknown,listener?:CameraPort):Promise<CameraArm>{
      const slate=parseSlate(encodeURIComponent(JSON.stringify(raw)));
      if(!slate.hybrid||await stamp()!==receiver)reject('Invalid camera take.');
      const {id}=slate;
      const dir=location(id);
      const ticket=randomBytes(32).toString('hex');
      await d.lock(project,async()=>{
        const data=await d.reconcile(project);
        const scene=data.studio&&getSequenceById(data.studio,slate.sequenceId);
        if(!scene||scene.sequence.fps!==slate.fps||data.assets.some(a=>a.cameraTake?.id===id))
          reject('Return to the original sequence to use this take.',409);
        await mkdir(join(root,'.camera-inbox'),{recursive:true,mode:0o700});
        if(listener){
          const {local,port}=listener;
          if(!cameraPorts.includes(port))reject('Invalid camera link.');
          await writeFile(portPath(local),String(port),{flag:'wx',mode:0o600}).catch(async e=>{
            if(e.code!=='EEXIST')throw e;
            if(await savedPort(local)!==port)reject('Camera link ended. Pair again.',409);
          });
        }
        await mkdir(dir,{mode:0o700});
        await writeFile(join(dir,'meta.json'),JSON.stringify({slate,receiver,proof:hex(ticket),created:Date.now()}),
          {mode:0o600,flag:'wx'});
      });
      return {id,ticket,receiver,maxMs:Math.min(1000*slate.limit,Math.ceil(1000*(slate.rangeFrames??slate.limit*slate.fps)/slate.fps))};
    }
    const saveMeta=async(dir:string,meta:Metadata)=>{
      const tmp=join(dir,'meta-'+randomUUID()+'.tmp');
      await writeFile(tmp,JSON.stringify(meta),{mode:0o600,flag:'wx'});
      await rename(tmp,join(dir,'meta.json'));
    };
    const localPath=(a:ProductionAsset)=>{
      const name=basename(a.url);
      if(!/^[a-f0-9-]{36}\.(mp4|webm)$/.test(name)||a.url!==d.libraryUrl(project,name))reject('Invalid camera take.');
      return join(d.libraryDir(project),name);
    };
    async function verifyAndAttach(dir:string,meta:Metadata){
      const file=join(dir,'source.part');
      const {slate}=meta;
      if((await stat(file)).size!==meta.total||await sha256(file)!==meta.digest){
        // A damaged partial must never count as an acknowledgement.
        await unlink(file);reject('Checksum failed.',409);
      }
      const webm=await identify(file);
      const info=await inspectCameraMedia(file,webm);
      if(info.duration>slate.limit+7||info.width*info.height>4096*2304)reject('Invalid original.');
      const phone=await inspectCameraFrames(file,webm).catch(()=>undefined);
      const duration=info.duration||phone?.duration;
      if(!Number.isFinite(duration)||duration*slate.fps<1||duration>slate.limit+7||phone&&phone.duration>slate.limit+7)
        reject('Invalid original.');
      const preview=async()=>d.lock(project,async()=>{
        const data=await d.reconcile(project);
        return data.assets.find(a=>a.cameraTake?.id===slate.id);
      });
      // Transcoding the preview can finish after the upload. Allow it to
      // arrive first, then recover a standalone take if the live feed died.
      let proxy=await preview();
      for(let i=0;i<16&&!proxy;i++){
        await new Promise(resolve=>setTimeout(resolve,500));
        proxy=await preview();
      }
      if(proxy&&!sameSlate(proxy.cameraTake,slate))reject('Camera take changed.',409);
      const live=proxy&&!proxy.cameraTake.master?await inspectCameraFrames(localPath(proxy)).catch(()=>undefined):undefined;
      const alignment=compareCameraFrames(live,phone,meta.headMs,slate.fps,
        !!(meta.interrupted||proxy?.cameraTake.interrupted||proxy?.cameraTake.gaps.length));
      await d.lock(project,async()=>{
        if(await stamp()!==receiver)reject('Project changed.',409);
        const data=await d.reconcile(project);
        const existing=data.assets.find(a=>a.cameraTake?.id===slate.id);
        const take=existing?.cameraTake;
        if(take&&!sameSlate(take,slate)||proxy&&proxy.id!==existing?.id)reject('Camera take changed.',409);
        if(take?.master){
          const present=data.assets.find(a=>a.id===take.master.assetId);
          if(take.master.digest!==meta.digest||!present||await sha256(localPath(present))!==meta.digest)
            reject('Camera take changed.',409);
          return;
        }
        const scene=data.studio&&getSequenceById(data.studio,slate.sequenceId);
        if(!scene||scene.sequence.fps!==slate.fps)reject('Sequence changed.',409);
        const filename=randomUUID()+(webm?'.webm':'.mp4');
        const assetId='a_'+randomUUID();
        const now=new Date().toISOString();
        const master:CameraOriginal={...alignment,assetId,only:!existing,audio:info.audio,digest:meta.digest,bytes:meta.total,
          receivedAt:now,transferMs:Math.max(0,Date.now()-meta.started)};
        const {audio,soundCodec,...metadata}=info;
        const original:ProductionAsset={id:assetId,name:existing?existing.name+' · Original':'Take · '+new Date(slate.startedAt).toTimeString().slice(0,8),
          kind:'video',role:'video',tags:['Camera','Original'],source:'imported',url:d.libraryUrl(project,filename),
          createdAt:now,metadata:{...metadata,duration,bytes:meta.total,mimeType:webm?'video/webm':'video/mp4'},
          contentDigest:meta.digest,...(!existing?{cameraTake:{...slate,interrupted:true,audio,inputDigest:meta.digest,master}}:{})};
        const assets=[original,...data.assets.map(a=>a!==existing?a:{...a,cameraTake:{...take,master,
          ...(take.edit?{edit:{...take.edit,leadFrames:master.leadFrames}}:{})}})];
        const q=existing?scene.sequence:cameraInBin(scene.sequence,original.id);
        const studio=q===scene.sequence?data.studio:updateSequenceById(data.studio,slate.sequenceId,q);
        const dest=join(d.libraryDir(project),filename);
        await copyFile(file,dest,constants.COPYFILE_EXCL);
        try{
          if(await sha256(dest)!==meta.digest)reject('Checksum failed.',409);
          await d.write(project,{...data,revision:data.revision+1,assets,studio});
        }catch(e){await unlink(dest).catch(()=>{});throw e;}
      });
      await saveMeta(dir,{...meta,confirmed:true});
      await unlink(file).catch(()=>{});
    }
    async function transfer(action:string,packet:any,req:IncomingMessage,signal:Signal){
      const {id,ticket}=packet;
      if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||typeof ticket!=='string'||ticket.length!==64)
        reject('Invalid transfer.',403);
      const dir=location(id);
      return serial(dir,async()=>{
        const meta:Metadata=await readFile(join(dir,'meta.json'),'utf8').then(JSON.parse).catch(()=>undefined);
        if(!meta||meta.proof!==hex(ticket)||meta.receiver!==receiver||await stamp()!==receiver)
          reject('Invalid transfer.',403);
        if(!Number.isSafeInteger(packet.total)||packet.total<12||packet.total>cameraMaxBytes||
          typeof packet.digest!=='string'||!/^[a-f0-9]{64}$/.test(packet.digest))reject('Invalid transfer.');
        if(!meta.total){
          if(action!=='status'||!Number.isInteger(packet.headMs)||packet.headMs<0||packet.headMs>5000)
            reject('Invalid original.');
          Object.assign(meta,{total:packet.total,digest:packet.digest,headMs:packet.headMs,started:Date.now(),interrupted:packet.interrupted===true});
          await saveMeta(dir,meta);
        }else if(meta.total!==packet.total||meta.digest!==packet.digest)reject('Original changed.',409);
        const total=meta.total;
        const reply=(phase:CameraTransfer['phase'],received:number)=>{
          signal({id,received,total,phase});
          return {id,received,total,phase,...(phase==='received'?{digest:meta.digest}:{})};
        };
        if(meta.confirmed)return reply('received',total);
        if(checking.has(dir))return reply('checking',total);
        const file=join(dir,'source.part');
        let received=await stat(file).then(s=>s.size).catch(e=>{if(e.code==='ENOENT')return 0;throw e;});
        if(action==='chunk'){
          const size=Number(req.headers['content-length']);
          if(!Number.isSafeInteger(size)||size<1||size>maxChunk||req.headers['content-encoding'])reject('Invalid chunk.',413);
          if(packet.offset!==received||received+size>total)reject('Check upload offset.',409);
          const chunks:Buffer[]=[];
          let count=0;
          for await(const bytes of req){count+=bytes.length;if(count>size)reject('Invalid chunk.',413);chunks.push(bytes);}
          if(size!==count)reject('Incomplete chunk.',409);
          const fd=await open(file,'a',0o600);
          try{await fd.writeFile(Buffer.concat(chunks));await fd.sync();received=(await fd.stat()).size;}finally{await fd.close();}
        }
        if(failures.has(dir)){
          if(action!=='retry')return reply('failed',received);
          failures.delete(dir);
        }
        if(action==='finish'&&received===total){
          const job=verifyAndAttach(dir,meta).then(()=>{reply('received',total);})
            .catch(()=>{failures.add(dir);reply('failed',received);})
            .finally(()=>{checking.delete(dir);});
          checking.set(dir,job);
          return reply('checking',received);
        }
        return reply('uploading',received);
      });
    }
    return {receiver,arm,transfer,savedPort};
  };
}
export type CameraInbox=Awaited<ReturnType<ReturnType<typeof createCameraInbox>>>;
