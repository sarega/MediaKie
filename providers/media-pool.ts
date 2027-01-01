import {readSidecar} from '../src/models/poolSidecar';
import {installNativePoolImport} from './pool-native-import';
import {digest} from './shared-library';
import type {Express,Request,Response} from 'express';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import {createWriteStream,constants} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Transform,type Readable} from 'node:stream';
import type {ProductionAsset,ProductionLibrary} from '../src/models/assets';
import {binIndex,binNameKey,portableAssetFields,validateBins} from '../src/models/mediaBins';

export type PoolStore={
  route:(handler:(req:Request,res:Response,id:string)=>Promise<unknown>)=>(req:Request,res:Response)=>Promise<void>;
  lock:<T>(id:string,task:()=>Promise<T>)=>Promise<T>;
  reconcile:(id:string)=>Promise<ProductionLibrary>;
  read:(id:string)=>Promise<ProductionLibrary>;
  write:(id:string,next:ProductionLibrary)=>Promise<void>;
  assertRevision:(data:ProductionLibrary,revision:unknown)=>void;
  describe:(file:string,mime:string)=>Promise<Pick<ProductionAsset,'metadata'|'generationPrompt'>>;
  metadata:(file:string,mime?:string)=>Promise<ProductionAsset['metadata']>;
  libraryDir:(id:string)=>string;
  libraryUrl:(id:string,name:string)=>string;
  resolveFile:(url:string,id:string)=>string|null;
  sharedDir:string;
  formats:Record<string,{kind:ProductionAsset['kind'];ext:string}>;
  validMedia:(buffer:Buffer,mime:string,bytes:number)=>boolean;
};
export const poolError=(message:string,status=400)=>Object.assign(Error(message),{status});
type Stage={project:string;file:string;asset:ProductionAsset;expires:number};
const hour=60*60*1000;
const maxBytes=128*1024**3;

export async function requireFreeSpace(folder:string,bytes:number){
  const {bavail,bsize}=await fs.statfs(folder);
  if(bavail*bsize < bytes+64*1024**2)throw poolError('Not enough disk space to import media.',507);
}

// Raw uploads stay outside of project inventories until a revision-checked batch commits.
// Only opaque, project-bound tickets cross the renderer boundary.
export function installPoolImport(app:Express,d:PoolStore){
  const dir=path.join(d.sharedDir,'.pool-incoming');
  const staged=new Map<string,Stage>();
  const discard=async(token:string)=>{
    const row=staged.get(token);
    if(!row)return;
    staged.delete(token);
    await fs.unlink(row.file).catch(()=>{});
  };
  const sweep=async()=>{
    for(const [token,row] of staged)if(row.expires<Date.now())await discard(token);
    // A crash can leave partial uploads. Don't touch other files or active sessions.
    for(const name of await fs.readdir(dir).catch(()=>[])){
      if(!/^[a-f0-9-]{36}\.[a-z0-9]{2,8}$/.test(name))continue;
      const file=path.join(dir,name);
      const stat=await fs.lstat(file).catch(()=>null);
      if(stat?.isFile()&&Date.now()-stat.mtimeMs>24*hour)await fs.unlink(file).catch(()=>{});
    }
  };
  void sweep();
  setInterval(()=>void sweep(),15*60*1000).unref();
  const base='/api/projects/:projectId/pool';
  const stage=async(id:string,name:string,mime:string,length:number,stream:Readable,companion?:unknown,checkSource?:()=>Promise<void>)=>{
    if(!Object.hasOwn(d.formats,mime))throw poolError('Unsupported media type.',415);
    if(!Number.isSafeInteger(length)||length<=0||length>maxBytes)throw poolError('Invalid media size.',413);
    if(!name.trim()||name.length>255||/[/\\\u0000-\u001f]/.test(name))throw poolError('Invalid file name.');
    await fs.mkdir(dir,{recursive:true,mode:0o700});
    await requireFreeSpace(dir,length);
    const token=randomUUID(),format=d.formats[mime];
    const filename=token+'.'+format.ext;
    const file=path.join(dir,filename);
    try{
      const hash=createHash('sha256');
      let bytes=0,head=Buffer.alloc(0);
      const scan=new Transform({transform(chunk,_encoding,done){
        bytes+=chunk.length;
        if(bytes>length)return done(poolError('Invalid media size.',413));
        if(head.length<32)head=Buffer.concat([head,chunk.subarray(0,32-head.length)]);
        hash.update(chunk);
        done(null,chunk);
      }});
      await pipeline(stream,scan,createWriteStream(file,{flags:'wx',mode:0o600}));
      await checkSource?.();
      if(bytes!==length||!d.validMedia(head,mime,length))throw poolError('Unsupported or invalid media.',422);
      const info=await d.describe(file,mime);
      const createdAt=new Date().toISOString();
      const asset:ProductionAsset={
        id:'a_'+randomUUID(),name,originalFilename:name,source:'imported',kind:format.kind,
        role:format.kind==='video'?'video':format.kind==='audio'?'music':'other',tags:[],
        createdAt,addedAt:createdAt,url:d.libraryUrl(id,filename),contentDigest:hash.digest('hex'),...info,
      };
      const fields=readSidecar(companion,asset.contentDigest!);
      staged.set(token,{project:id,file,asset:{...asset,...fields},expires:Date.now()+2*hour});
      return {token,contentDigest:asset.contentDigest!,bytes,ignored:companion!==undefined&&!fields};
    }catch(error){
      await fs.unlink(file).catch(()=>{});
      if((error as NodeJS.ErrnoException).code==='ENOSPC')throw poolError('Not enough disk space to import media.',507);
      throw error;
    }
  };
  installNativePoolImport(app,d,base,stage);
  app.post(base+'/stage',d.route(async(req,res,id)=>{
    const length=Number(req.get('content-length'));
    const mime=req.get('content-type')?.split(';')[0]?.toLowerCase()||'';
    let name:string;
    try{name=decodeURIComponent(req.get('x-file-name')??'');}catch{throw poolError('Invalid file name encoding');}
    res.json(await stage(id,name,mime,length,req));
  }));
  app.post(base+'/discard',d.route(async(req,res,id)=>{
    const tokens=req.body?.tokens;
    if(!Array.isArray(tokens)||tokens.length>500)throw poolError('Invalid import batch.');
    await d.lock(id,async()=>{for(const token of tokens)if(staged.get(token)?.project===id)await discard(token);});
    res.json({ok:true});
  }));
  app.post(base+'/import',d.route(async(req,res,id)=>{
    const {items,folders=[],binId='',skipDuplicates=true,revision}=req.body??{};
    if(!Array.isArray(items)||!Array.isArray(folders)||(!items.length&&!folders.length)||
        items.length>500||folders.length>10000||typeof skipDuplicates!=='boolean')throw poolError('Invalid import batch.');
    const result=await d.lock(id,async()=>{
      const data=await d.reconcile(id);
      d.assertRevision(data,revision);
      const bins=binIndex(data.bins);
      const ensure=(parts:unknown)=>{
        if(!Array.isArray(parts))throw poolError('Invalid folder path.');
        try{return bins.ensure(binId,parts,randomUUID);}catch(e:any){throw poolError(e.message);}
      };
      for(const folder of folders)ensure(folder);
      const existing=new Map(data.assets.filter(a=>a.contentDigest).map(a=>[(a.binId??'')+':'+a.contentDigest,a]));
      const seen=new Set<string>();
      const additions:ProductionAsset[]=[];
      const tokens=new Set<string>();
      const incoming:Stage[]=[];
      for(const entry of items){
        const row=staged.get(entry?.token);
        if(!row||row.project!==id||tokens.has(entry.token))throw poolError('Import expired. Choose the files again.',409);
        tokens.add(entry.token);
        const target=ensure(entry.path??[]);
        const key=target+':'+row.asset.contentDigest;
        if(skipDuplicates&&seen.has(key))continue;
        const previous=existing.get(key);
        if(skipDuplicates&&previous){
          const file=d.resolveFile(previous.url,id);
          // Metadata may be old or imported. Never discard the only readable copy.
          if(file&&(await fs.lstat(file).catch(()=>null))?.isFile()&&
            await digest(file).catch(()=>null)===row.asset.contentDigest){
            seen.add(key);continue;
          }
        }
        seen.add(key);
        additions.push({...row.asset,...readSidecar(entry.sidecar,row.asset.contentDigest!),binId:target});
        incoming.push(row);
      }
      const changed=additions.length>0||bins.byId.size!==(data.bins?.length??0);
      const next={...data,revision:data.revision+Number(changed),assets:[...additions,...data.assets],bins:[...bins.byId.values()]};
      validateBins(next);
      const created:string[]=[];
      try{
        for(const {file} of incoming){
          const target=path.join(d.libraryDir(id),path.basename(file));
          try{await fs.link(file,target);}
          catch(e:any){
            if(!['EXDEV','EPERM','ENOTSUP','EACCES'].includes(e.code))throw e;
            await fs.copyFile(file,target,constants.COPYFILE_EXCL);
          }
          created.push(target);
        }
        if(changed)await d.write(id,next);
      }catch(error){
        await Promise.allSettled(created.map(file=>fs.unlink(file)));
        throw error;
      }
      for(const token of tokens)await discard(token);
      return {revision:next.revision,added:additions.length,skipped:items.length-additions.length};
    });
    res.json(result);
  }));

  app.post('/api/projects/:projectId/pool/duplicate',d.route(async(req,res,id)=>{
    const {assetIds,revision,binId=''}=req.body??{};
    if(!Array.isArray(assetIds)||!assetIds.length||assetIds.some(k=>typeof k!=='string'))throw poolError('Select media first.');
    const ids=new Set(assetIds);
    const result=await d.lock(id,async()=>{
      const data=await d.reconcile(id);
      d.assertRevision(data,revision);
      if(binId&&!binIndex(data.bins).byId.has(binId))throw poolError('Folder not found. Refresh the library.',409);
      const items=data.assets.filter(a=>ids.has(a.id));
      if(ids.size!==items.length)throw poolError('Selection has changed. Refresh the library.',409);
      const files=[];
      let bytes=0;
      for(const item of items){
        const source=d.resolveFile(item.url,id);
        const stat=source&&await fs.lstat(source).catch(()=>null);
        if(!stat||!stat.isFile()||!/^\.[a-z0-9]{1,10}$/i.test(path.extname(source)))throw poolError('Media unavailable',409);
        files.push({item,source});bytes+=stat.size;
      }
      await requireFreeSpace(d.libraryDir(id),bytes);
      const created:string[]=[];
      const additions:ProductionAsset[]=[];
      const occupied=new Set(data.assets.filter(a=>(a.binId??'')===binId).map(a=>binNameKey(a.name)));
      const suffixes=new Map<string,number>();
      const reserve=(title:string)=>{
        const key=binNameKey(title);
        const extension=/\.[a-z0-9]{1,10}$/i.exec(title)?.[0]??'';
        const stem=title.slice(0,title.length-extension.length).slice(0,175);
        let name=title,suffix=suffixes.get(key)??2;
        while(occupied.has(binNameKey(name)))name=stem+' ('+(suffix++)+')'+extension;
        suffixes.set(key,suffix);
        occupied.add(binNameKey(name));
        return name;
      };
      try{
        for(const {item,source} of files){
          const filename='duplicate-'+randomUUID()+path.extname(source);
          const target=path.join(d.libraryDir(id),filename);
          await fs.copyFile(source,target,constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE);
          created.push(target);
          const {globalAssetId,generationLogId,outputIndex,sequenceManifestUrl,...fields}=portableAssetFields(item);
          additions.push({...fields,id:'a_'+randomUUID(),name:reserve(item.name),url:d.libraryUrl(id,filename),binId,source:'imported',
            contentDigest:await digest(target),addedAt:new Date().toISOString()});
        }
        const next={...data,revision:data.revision+1,assets:[...additions,...data.assets]};
        await d.write(id,next);
        return next;
      }catch(e){await Promise.allSettled(created.map(file=>fs.unlink(file)));throw e;}
    });
    res.json(result);
  }));
}
