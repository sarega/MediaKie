import {validateSceneSources} from './scene-sources';
import {validateMotionSources} from './motion-sources';
import {validateStaticGlb} from './scene-glb';
import {glbByteLimit} from '../src/models/sceneModel';
import {savedMotionAssets} from '../src/models/motionDocument';
import {stageAssets} from '../src/models/stageSpec';
import {isDeepStrictEqual} from 'node:util';
import type {installPoolLinks} from './pool-links';
import {downloadTickets} from './pool-download';
import type {ProductionLibrary} from '../src/models/assets';
import {validateBins} from '../src/models/mediaBins';
import type { Express, Request, Response } from 'express';
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { openPromise } from 'yauzl';
import { writeArchive } from './portable-zip';
import { ASSET_ROLES } from '../src/models/assets';
import { archiveEditCounts } from '../src/models/productionSession';
import { validateStudio } from '../src/models/production';

const json = async (file:string) => JSON.parse(await fs.readFile(file,'utf8'));
const productionFiles = ['production.json','production.before-shooting.json','production.before-sessions.json'];
const roots = ['project.json','history.json',...productionFiles,'layers.json'];
const archiveName = /^[0-9a-f-]{36}\.zip$/;
function poolCounts(data:ProductionLibrary){
  return {bins:data.bins?.length??0,collections:data.collections?.length??0,
    protected:data.assets.filter(a=>a.keep).length,cameraTakes:data.assets.filter(a=>a.cameraTake).length,
    prompts:data.assets.filter(a=>a.generationPrompt&&Object.values(a.generationPrompt).some(Boolean)).length};
}
const prefix = (id:string) => id==='default'?'/library/':'/projects/'+id+'/library/';
async function digest(file:string) {
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return hash.digest('hex');
}
function mapStrings(value:any, map:(s:string)=>string):any {
  if(typeof value==='string')return map(value);
  if(Array.isArray(value))return value.map(v=>mapStrings(v,map));
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,mapStrings(v,map)]));
  return value;
}
async function inventory(dir:string) {
  const files:Record<string,string>={};
  for(const name of (await fs.readdir(dir)).sort()){
    if(name==='.DS_Store'&&(await fs.lstat(path.join(dir,name))).isFile())continue;
    if(!roots.includes(name)&&name!=='library')throw Error('Unexpected project entry. Keep the original and review '+name);
    const file=path.join(dir,name);
    const stat=await fs.lstat(file);
    if(name==='library'&&stat.isDirectory()){
      for(const child of (await fs.readdir(file)).sort()){
        if(child==='.DS_Store'&&(await fs.lstat(path.join(file,child))).isFile())continue;
        const item=path.join(file,child);
        if(!(await fs.lstat(item)).isFile())throw Error('Only regular project media can be archived');
        files['library/'+child]=await digest(item);
      }
    }else if(stat.isFile()&&name!=='library')files[name]=await digest(file);
    else throw Error('Expected regular project files');
  }
  return files;
}
function safeDownloadName(name:string) {
  return String(name||'project').trim().replace(/[^a-zA-Z0-9ก-๙._-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64)||'project';
}
function sanitizeHistoryLogs(history:any):{history:any;sanitized:number} {
  if(!history||!Array.isArray(history.logs))return {history,sanitized:0};
  let sanitized=0;
  const logs=history.logs.map((l:any)=>{
    if(l&&l.status==='generating'){
      sanitized++;
      return {...l,status:'failed',normalizedStatus:'not-confirmed',error:l.error||'Generation was still in progress when this project was exported.'};
    }
    return l;
  });
  return {history:sanitized?{...history,logs}:history,sanitized};
}
async function validate(dir:string,opts?:{allowMissing?:boolean;hashes?:Record<string,string>}) {
  const project=await json(path.join(dir,'project.json'));
  const history=await json(path.join(dir,'history.json'));
  const library=await json(path.join(dir,'production.json'));
  if(typeof project.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(project.id)||typeof project.name!=='string'||
    !Array.isArray(history.logs)||history.logs.some((l:any)=>!l||typeof l.id!=='string'||l.status==='generating')||
    library.schemaVersion!==1||!Number.isSafeInteger(library.revision)||!Array.isArray(library.assets))
    throw Error('Invalid project or unfinished generations');
  if(new Set(library.assets.map((a:any)=>a?.id)).size!==library.assets.length||library.revision<0)throw Error('Invalid asset catalog');
  validateBins(library);
  if(library.linkedFolders?.length)throw Error('Archive contains external references. Export a portable copy first.');
  const names=new Set(await fs.readdir(path.join(dir,'library')));
  const base=prefix(project.id);
  const missingMedia:string[]=[];
  const assetsById=new Map((library as ProductionLibrary).assets.map(a=>[a.id,a]));
  for(const a of library.assets){
    const optionalText=(value:unknown)=>value==null||typeof value==='string';
    if(!a||!ASSET_ROLES.includes(a.role)||!['image','video','audio','archive'].includes(a.kind)||
      !['imported','generated'].includes(a.source)||typeof a.id!=='string'||!a.id||typeof a.name!=='string'||typeof a.url!=='string'||
      !a.metadata||typeof a.metadata!=='object'||Array.isArray(a.metadata)||!Array.isArray(a.tags)||a.tags.some((tag:unknown)=>typeof tag!=='string')||
      ![a.originalFilename,a.createdAt,a.addedAt,a.modifiedAt,a.sequenceManifestUrl,a.modelName,a.generationLogId,
        a.metadata.mimeType,a.metadata.codec].every(optionalText)||
      [a.metadata.bytes,a.metadata.width,a.metadata.height,a.metadata.duration,a.metadata.fps,a.poolOrder]
        .some(value=>value!=null&&!Number.isFinite(value))||
      a.contentDigest!=null&&(typeof a.contentDigest!=='string'||!/^[a-f0-9]{64}$/.test(a.contentDigest))||
      a.generationPrompt!=null&&(typeof a.generationPrompt!=='object'||Array.isArray(a.generationPrompt)||
        ![a.generationPrompt.original,a.generationPrompt.submitted,a.generationPrompt.direction].every(optionalText)))
      throw Error('Invalid project asset');
    const master=a.cameraTake?.master;
    if(master){
      const original=assetsById.get(master.assetId);
      if(a.kind!=='video'||original?.kind!=='video'||typeof original.url!=='string'||!original.url.startsWith(base)||
        (a.id===original.id)!==master.only||typeof master.digest!=='string'||!/^[a-f0-9]{64}$/.test(master.digest)||
        original.contentDigest&&original.contentDigest!==master.digest)
        throw Error('Invalid camera original');
      const name=original.url.slice(base.length);
      if(!names.has(name)||opts?.hashes&&opts.hashes['library/'+name]!==master.digest)
        throw Error('Missing or changed camera original');
    }
    for(const url of [a.url,a.sequenceManifestUrl].filter(Boolean)){
      if(!url.startsWith(base)||!names.has(url.slice(base.length))){
        if(opts?.allowMissing)missingMedia.push(a.name||path.basename(url));
        else throw Error('Missing local project media for '+a.name);
      }
    }
  }
  validateMotionSources(library);
  validateSceneSources(library);
  // The ZIP checksum alone cannot establish correspondence between an
  // editable source, a GLB's declared geometry and the actual media.
  if(opts?.hashes){
    const catalog=library as ProductionLibrary;
    // A portable project may include a derivative reused from a different
    // project. Only match inputs to locally attached source revisions.
    const sources=new Set(catalog.motionSources?.map(s=>s.id+'/'+s.revision));
    const checkInput=(id:string,expected?:string)=>{
      const asset=assetsById.get(id);
      if(!expected||!asset?.url.startsWith(base))return;
      const file=asset.url.slice(base.length);
      if(names.has(file)&&opts.hashes['library/'+file]!==expected)throw Error('Changed Motion input');
    };
    for(const id of savedMotionAssets(catalog))checkInput(id,assetsById.get(id)?.contentDigest);
    const inputs=new Set(catalog.sceneSources?.flatMap(s=>
      s.spec.preset==='camera'?stageAssets(s.spec):[])??[]);
    for(const a of catalog.assets){
      const render=a.motionRender;
      if(render&&sources.has(render.id+'/'+render.revision))
        for(const input of render.inputs)checkInput(input.id,input.digest);
      if(!a.sceneRender&&!a.motionRender&&!a.sceneModel&&!inputs.has(a.id))continue;
      const name=a.url.slice(base.length);
      if(!a.url.startsWith(base)||!names.has(name)){
        if(opts.allowMissing)continue;
        throw Error('Missing engine asset');
      }
      if(!a.contentDigest||opts.hashes['library/'+name]!==a.contentDigest)throw Error('Changed engine asset');
      const file=path.join(dir,'library',name);
      const size=(await fs.lstat(file)).size;
      if((a.sceneRender||a.motionRender||a.sceneModel)&&a.metadata.bytes!==size)throw Error('Invalid engine output size');
      if(a.sceneModel||inputs.has(a.id)){
        if(size>glbByteLimit)throw Error('Model too complex. Use a lower-detail GLB.');
        const {model}=validateStaticGlb(await fs.readFile(file));
        if(a.sceneModel&&!isDeepStrictEqual(model,a.sceneModel))throw Error('Invalid static model manifest');
      }
    }
  }
  if(library.studio)validateStudio(library.studio,library.assets);
  if(names.size!==0)for(const file of names)if(file.startsWith('sequence-')&&file.endsWith('.json'))await json(path.join(dir,'library',file));
  if((await fs.readdir(dir)).includes('layers.json'))await json(path.join(dir,'layers.json'));
  return {project,history,library,missingMedia};
}

async function extract(zipPath:string,dir:string,expected?:string,opts?:{allowMissing?:boolean;sanitizeStale?:boolean}) {
  const zip=await openPromise(zipPath,{autoClose:false,strictFileNames:true});
  const seen=new Set<string>();
  const actual:Record<string,string>={};
  let total=0;
  let manifestMeta:{kind?:string;originProjectId?:string;exportedAt?:string}|null=null;
  await fs.mkdir(path.join(dir,'library'));
  try{
    for await(const entry of zip.eachEntry()){
      const name:string=entry.fileName;
      if(name==='library/')continue;
      if(!roots.includes(name)&&name!=='archive.json'&&!/^library\/[^/\\:\x00-\x1f]+$/.test(name))throw Error('Unsupported archive entry');
      const leaf=path.basename(name);
      if(name.startsWith('library/')&&!/\.(png|jpe?g|webp|gif|avif|heic|heif|tiff?|bmp|mp4|mov|m4v|webm|mkv|avi|mp3|wav|ogg|flac|m4a|aac|opus|aiff?|zip|glb|gltf|json|srt|vtt|cube|bin)$/i.test(leaf)){
        if(leaf==='.DS_Store')continue;
        throw Error('Unsupported media type in archive');
      }
      if(leaf==='.'||leaf==='..'||/[. ]$/.test(leaf)||seen.has(name.toLowerCase())||entry.isEncrypted()||
        ((entry.externalFileAttributes>>>16)&0xf000)===0xa000)throw Error('Invalid or duplicate archive entry');
      seen.add(name.toLowerCase());
      total+=entry.uncompressedSize;
      if(seen.size>100000||total>512*1024**3||(!name.startsWith('library/')&&entry.uncompressedSize>128*1024**2))
        throw Error('Project archive exceeds import limits');
      const file=path.join(dir,name);
      const stream=await zip.openReadStreamPromise(entry);
      await pipeline(stream,createWriteStream(file,{flags:'wx',mode:0o600}));
      if(name!=='archive.json')actual[name]=await digest(file);
    }
  }finally{zip.close();}
  const hasChecksum=seen.has('archive.json');
  if(expected||hasChecksum){
    const manifest=await json(path.join(dir,'archive.json'));
    if(manifest.version!==1||!manifest.files||Object.keys(manifest.files).length!==Object.keys(actual).length||
      Object.entries(actual).some(([name,hash])=>manifest.files[name]!==hash))throw Error('Project checksum mismatch');
    manifestMeta={kind:manifest.kind,originProjectId:manifest.originProjectId,exportedAt:manifest.exportedAt};
    await fs.unlink(path.join(dir,'archive.json'));
  }
  let sanitizedGenerations=0;
  if(opts?.sanitizeStale&&seen.has('history.json')){
    const histPath=path.join(dir,'history.json');
    const {history,sanitized}=sanitizeHistoryLogs(await json(histPath));
    if(sanitized){
      sanitizedGenerations=sanitized;
      await fs.writeFile(histPath,JSON.stringify(history));
    }
  }
  const {project,history,library,missingMedia}=await validate(dir,{allowMissing:opts?.allowMissing,hashes:actual});
  if(expected&&project.id!==expected)throw Error('Archive project mismatch');
  return {project,history,library,hasChecksum,manifestMeta,fileCount:Object.keys(actual).length,sanitizedGenerations,missingMedia};
}

type Dependencies={
  poolLinks?:ReturnType<typeof installPoolLinks>;
  checkPoolReplacement?:(id:string,current:ProductionLibrary,incoming:ProductionLibrary)=>Promise<void>;
  dataDir:string;
  lock:<T>(id:string,task:()=>Promise<T>)=>Promise<T>;
  reconcile:(id:string)=>Promise<unknown>;
  busy:(id:string)=>boolean;
  resolve:(url:string,id:string)=>string|null;
  resetDefault:()=>Promise<unknown>;
  hide:(id:string)=>Promise<unknown>;
  reveal:(file:string)=>Promise<unknown>;
};
export function installArchives(app:Express,d:Dependencies){
  const projects=path.join(d.dataDir,'projects'), archives=path.join(d.dataDir,'archives');
  const tickets=new Map<string,{id:string;source:string;zip:string}>();
  const downloads=downloadTickets();
  const route=(fn:(req:Request,res:Response,tmp:string)=>Promise<void>)=>async(req:Request,res:Response)=>{
    let tmp:string|undefined;
    try{
      await fs.mkdir(archives,{recursive:true});
      tmp=await fs.mkdtemp(path.join(archives,'.work-'));
      await fn(req,res,tmp);
    }catch(e:any){res.status(400).json({error:e.code==='ENOSPC'?'Not enough disk space for this archive':e.message||'Project archive failed'});}
    finally{if(tmp)await fs.rm(tmp,{recursive:true,force:true}).catch(()=>{});}
  };
  const fileFor=(name:string)=>{
    if(!archiveName.test(name))throw Error('Invalid archive name');
    return path.join(archives,name);
  };
  function mediaPath(value:string) {
    const url=value.split(/[?#]/,1)[0];
    return /^\/(?:shared-library\/|projects\/[\w-]+\/library\/|library\/)[^/\\]+$/.test(url)?url:'';
  }
  async function scan(id:string) {
    if(!/^[\w-]+$/.test(id))throw Error('Invalid project');
    const dir=path.join(projects,id);
    const files=await fs.readdir(path.join(dir,'library'));
    const docs=new Map<string,any>();
    const links=new Set<string>();
    const names=[...roots,...files.filter(n=>/^sequence-.*\.json$/.test(n)).map(n=>'library/'+n)];
    for(const name of names){
      const file=path.join(dir,name);
      const stat=await fs.lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
      if(!stat)continue;
      if(!stat.isFile())throw Error('Expected regular project metadata');
      const data=await json(file);
      docs.set(name,data);
      mapStrings(data,s=>{
        const url=mediaPath(s);
        if(url&&!url.startsWith(prefix(id)))links.add(url);
        return s;
      });
    }
    if(docs.get('project.json')?.id!==id)throw Error('Project not found');
    return {dir,docs,links};
  }
  // Include project metadata, history, timeline, layer and sequence documents.
  // A revision number alone misses renames and asynchronous generation results.
  async function reviewVersion(id:string){
    const {docs}=await scan(id);
    return createHash('sha256').update(JSON.stringify([...docs].sort(([a],[b])=>a.localeCompare(b)))).digest('hex');
  }
  async function checkDependents(id:string){
    for(const other of await fs.readdir(projects)){
      if(other===id||!/^[\w-]+$/.test(other))continue;
      const {links,docs}=await scan(other);
      if([...links].some(url=>url.startsWith(prefix(id))||url.startsWith('/projects/'+id+'/library/')) ||
        [...docs.values()].some(doc=>JSON.stringify(doc).includes('/projects/'+id+'/library/')))
        throw Error('Run Consolidate in “'+docs.get('project.json').name+'” first. Original kept.');
    }
  }
  app.get('/api/project-overview',route(async(_req,res)=>{
    const items=[];
    for(const id of await fs.readdir(projects)){
      if(!/^[\w-]+$/.test(id))continue;
      try{
        const {docs,links}=await scan(id);
        const library=docs.get('production.json'),studio=library?.studio;
        items.push({id,external:links.size,assets:library?.assets?.length||0,
          generations:docs.get('history.json')?.logs?.length||0,
          sessions:studio?1+(studio.savedSequences?.length||0):0});
      }catch{items.push({id,error:true});}
    }
    res.json({items});
  }));
  app.post('/api/projects/:projectId/consolidate',route(async(req,res,tmp)=>{
    const id=req.params.projectId;
    if(!/^[\w-]+$/.test(id))throw Error('Invalid project');
    await d.lock(id,async()=>{
      if(d.busy(id))throw Error('Finish generation and export jobs first');
      const {dir,docs,links}=await scan(id);
      const copies=new Map<string,string>();
      const added:string[]=[],pending:string[]=[],committed:string[]=[];
      try{
        for(const url of links){
          const source=d.resolve(url,'default');
          if(!source||!(await fs.lstat(source).catch(()=>null))?.isFile())throw Error('Missing linked file: '+path.basename(url));
          const name='copy-'+randomUUID()+path.extname(source);
          const dest=path.join(dir,'library',name);
          await fs.copyFile(source,dest,fs.constants.COPYFILE_EXCL|fs.constants.COPYFILE_FICLONE);
          added.push(dest);
          if(await digest(source)!==await digest(dest))throw Error('Media verification failed');
          copies.set(url,prefix(id)+name);
        }
        if(copies.size){
          for(const [name,data] of docs){
            let changed=false;
            const next=mapStrings(data,s=>{
              const url=mediaPath(s);
              if(!copies.has(url))return s;
              changed=true;
              return copies.get(url)!+s.slice(url.length);
            });
            if(name==='project.json'){next.updatedAt=new Date().toISOString();changed=true;}
            if(!changed)continue;
            if(name==='production.json')next.revision++;
            const key=String(pending.length);
            await fs.copyFile(path.join(dir,name),path.join(tmp,key+'.old'));
            await fs.writeFile(path.join(tmp,key+'.new'),JSON.stringify(next,null,2),{mode:0o600});
            pending.push(name);
          }
          if(d.busy(id))throw Error('Project became busy. Try again later.');
          for(const [i,name] of pending.entries()){
            await fs.rename(path.join(tmp,i+'.new'),path.join(dir,name));
            committed.push(name);
          }
          if((await scan(id)).links.size)throw Error('Some links could not be resolved');
        }
        res.json({copied:copies.size});
      }catch(error){
        for(const [i,name] of committed.entries())await fs.rename(path.join(tmp,i+'.old'),path.join(dir,name));
        for(const file of added)await fs.unlink(file).catch(()=>{});
        throw error;
      }
    });
  }));
  app.get('/api/project-archives',route(async(_req,res)=>{
    const items=[];
    for(const file of await fs.readdir(archives)){
      if(!archiveName.test(file))continue;
      const info=await json(fileFor(file)+'.json').catch(()=>null);
      if(info)items.push({...info,file});
    }
    res.json({items:items.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))});
  }));
  app.get('/api/project-archives/:file/download',(req,res)=>{
    if(!archiveName.test(req.params.file))return res.sendStatus(404);
    res.download(fileFor(req.params.file),'Kai-project-'+req.params.file);
  });
  app.post('/api/project-archives/:file/reveal',route(async(req,res)=>{
    await d.reveal(fileFor(req.params.file));res.json({ok:true});
  }));
  const allowLinks=(res:Response)=>process.env.MEDIAKIE_DESKTOP==='1'&&!res.locals.browserAccess&&!res.locals.remoteAccess;
  async function buildPortableZip(id:string,tmp:string,opts:{sanitizeStale?:boolean;allowLinks:boolean}) {
    const dir=path.join(projects,id);
    if(d.busy(id))throw Error('Finish generation and export jobs first');
    const currentMeta=await json(path.join(dir,'project.json'));
    if(currentMeta.id!==id)throw Error('Project not found');
    await d.reconcile(id);
    const original=await inventory(dir);
    const stage=path.join(tmp,'snapshot');
    await fs.mkdir(path.join(stage,'library'),{recursive:true});
    const copied=new Map<string,string>();
    const rewrite=(s:string)=>{
      const url=mediaPath(s);
      if(!url||url.startsWith(prefix(id)))return s;
      if(!copied.has(url))copied.set(url,'copy-'+randomUUID()+path.extname(url));
      return prefix(id)+copied.get(url)+s.slice(url.length);
    };
    for(const name of Object.keys(original)){
      const src=path.join(dir,name),dest=path.join(stage,name);
      if(roots.includes(name)||/^library\/sequence-.*\.json$/.test(name)){
        let source=await json(src);
        if(name==='production.json'&&source.linkedFolders?.length){
          if(!opts.allowLinks||!d.poolLinks)throw Error('Export linked folders in the desktop app.');
          source=await d.poolLinks.portableLinks(id,source,path.join(stage,'library'));
        }
        if(productionFiles.includes(name))delete source.linkedFolders;
        let parsed=mapStrings(source,rewrite);
        if(opts?.sanitizeStale&&name==='history.json')parsed=sanitizeHistoryLogs(parsed).history;
        await fs.writeFile(dest,JSON.stringify(parsed));
      }else await fs.copyFile(src,dest,fs.constants.COPYFILE_FICLONE);
    }
    for(const [url,name] of copied){
      const src=d.resolve(url,'default');
      if(!src||!(await fs.lstat(src)).isFile())throw Error('Missing external media');
      await fs.copyFile(src,path.join(stage,'library',name),fs.constants.COPYFILE_EXCL|fs.constants.COPYFILE_FICLONE);
    }
    const files=await inventory(stage);
    const originProjectId=typeof currentMeta.originProjectId==='string'&&currentMeta.originProjectId?currentMeta.originProjectId:id;
    const exportedAt=new Date().toISOString();
    await fs.writeFile(path.join(stage,'archive.json'),JSON.stringify({version:1,kind:'portable-project',originProjectId,exportedAt,files}));
    const file=randomUUID()+'.zip',tempZip=path.join(tmp,file);
    await writeArchive(tempZip,(await fs.readdir(stage)).map(n=>path.join(stage,n)));
    await fs.rm(stage,{recursive:true});
    await fs.mkdir(stage);
    const verified=await extract(tempZip,stage,id);
    const bytes=(await fs.stat(tempZip)).size;
    return {file,tempZip,original,filesCount:Object.keys(files).length,bytes,meta:verified.project,exportedAt,pool:poolCounts(verified.library)};
  }
  async function storeArchive(built:Awaited<ReturnType<typeof buildPortableZip>>,beforeUpdate=false){
    const info={file:built.file,name:built.meta.name,createdAt:built.exportedAt,
      files:built.filesCount,bytes:built.bytes,pool:built.pool,beforeUpdate};
    const file=fileFor(built.file);
    await fs.rename(built.tempZip,file);
    await fs.writeFile(file+'.json',JSON.stringify(info),{flag:'wx',mode:0o600});
    return info;
  }
  async function findExistingMatch(originProjectId?:string,projectName?:string) {
    const targetName=(projectName||'').trim().toLowerCase();
    let nameMatch:{id:string;name:string;updatedAt:string;matchBy:'origin'|'name'}|null=null;
    for(const pid of await fs.readdir(projects)){
      if(!/^[\w-]+$/.test(pid))continue;
      const meta=await json(path.join(projects,pid,'project.json')).catch(()=>null);
      if(!meta||meta.id!==pid)continue;
      if(originProjectId&&(meta.id===originProjectId||meta.originProjectId===originProjectId)){
        return {id:meta.id,name:meta.name,updatedAt:meta.updatedAt||meta.createdAt||'',matchBy:'origin' as const};
      }
      if(!nameMatch&&targetName&&String(meta.name||'').trim().toLowerCase()===targetName){
        nameMatch={id:meta.id,name:meta.name,updatedAt:meta.updatedAt||meta.createdAt||'',matchBy:'name' as const};
      }
    }
    return nameMatch;
  }
  app.get('/api/projects/:projectId/export/:ticket',(req,res)=>{
    downloads.serve(req.params.projectId,req.params.ticket,res);
  });
  app.get('/api/projects/:projectId/export',async(req,res)=>{
    const id=req.params.projectId;
    if(!/^[a-zA-Z0-9_-]+$/.test(id))return res.status(400).json({error:'Invalid project id'});
    let tmp:string|undefined;
    try{
      await fs.mkdir(archives,{recursive:true});
      tmp=await fs.mkdtemp(path.join(archives,'.export-'));
      const built=await d.lock(id,()=>buildPortableZip(id,tmp!,{sanitizeStale:true,allowLinks:allowLinks(res)}));
      const stamp=built.exportedAt.slice(0,10);
      const filename=`${safeDownloadName(built.meta.name)}-${stamp}.kaiproject.zip`;
      if(req.query.prepare==='1'){
        const ticket=downloads.prepare(id,tmp,built.tempZip,filename);
        res.set('Cache-Control','no-store').json({ticket,filename,bytes:built.bytes,pool:built.pool});
        return;
      }
      res.download(built.tempZip,filename,async()=>{
        if(tmp)await fs.rm(tmp,{recursive:true,force:true}).catch(()=>{});
      });
    }catch(e:any){
      if(tmp)await fs.rm(tmp,{recursive:true,force:true}).catch(()=>{});
      if(!res.headersSent)res.status(e.code==='ENOENT'?404:400).json({error:e.code==='ENOSPC'?'Not enough disk space for this export':e.message||'Unable to export project package.'});
    }
  });
  app.post('/api/projects/:projectId/archive',route(async(req,res,tmp)=>{
    const id=req.params.projectId;
    if(!/^[a-zA-Z0-9_-]+$/.test(id))throw Error('Invalid project');
    await d.lock(id,async()=>{
      const built=await buildPortableZip(id,tmp,{allowLinks:allowLinks(res)});
      const zip=await digest(built.tempZip);
      const info=await storeArchive(built);
      tickets.set(built.file,{id,source:JSON.stringify(built.original),zip});
      res.json(info);
    });
  }));
  app.post('/api/project-archives/:file/remove-original',route(async(req,res,tmp)=>{
    const file=req.params.file,ticket=tickets.get(file);
    if(!ticket||ticket.id!==req.body?.projectId)throw Error('Create a new verified archive first');
    const id=ticket.id;
    await d.lock(id,async()=>{
      const source=path.join(projects,id);
      if(d.busy(id)||await digest(fileFor(file))!==ticket.zip||JSON.stringify(await inventory(source))!==ticket.source)
        throw Error('Project or archive changed. Keep the project and archive it again.');
      const current=await json(path.join(source,'production.json'));
      if(current.linkedFolders?.length){
        if(!allowLinks(res)||!d.poolLinks)throw Error('Export linked folders in the desktop app.');
        await d.poolLinks.verifyLinks(id,current);
      }
      await checkDependents(id);
      if(d.busy(id)||JSON.stringify(await inventory(source))!==ticket.source)throw Error('Project changed. Create a new archive first.');
      await d.hide(id);
      await fs.rename(source,path.join(tmp,'retired'));
      tickets.delete(file);
      if(current.linkedFolders?.length)await d.poolLinks?.release(id,current);
      if(id==='default')await d.resetDefault();
      res.json({removed:true});
    });
  }));
  app.post('/api/project-archives/inspect',route(async(req,res,tmp)=>{
    if(!req.is('application/zip'))throw Error('Choose a project ZIP (.kaiproject.zip or .zip)');
    const file=path.join(tmp,'inspect.zip');
    await pipeline(req,createWriteStream(file,{flags:'wx',mode:0o600}));
    const dir=path.join(tmp,'inspected');
    await fs.mkdir(dir);
    const info=await extract(file,dir,undefined,{allowMissing:true,sanitizeStale:true});
    const originId=info.manifestMeta?.originProjectId||info.project.originProjectId||info.project.id;
    const existingMatch=await findExistingMatch(originId,info.project.name);
    const warnings:string[]=[];
    if(!info.hasChecksum)warnings.push('Legacy backup ZIP without SHA-256 verification manifest.');
    if(info.sanitizedGenerations)warnings.push(`${info.sanitizedGenerations} unfinished generation entry will be marked as interrupted.`);
    if(info.missingMedia.length)warnings.push(`${info.missingMedia.length} linked media file(s) are not inside this ZIP (${info.missingMedia.slice(0,3).join(', ')}${info.missingMedia.length>3?'…':''}).`);
    const studio=info.library?.studio;
    const sequences=studio?[studio.sequence,...(studio.savedSequences??[]).map(v=>v.sequence)]:[];
    const bundles=sequences.flatMap(q=>[...q.clips,...(q.overlays??[])]).flatMap(c=>c.bundle?[c.bundle]:[]);
    const editing=archiveEditCounts(sequences);
    const shooting={
      tracks:sequences.reduce((n,q)=>n+(q.shooting?.tracks.length??0),0),
      referenceBundles:sequences.reduce((n,q)=>n+new Set(q.shooting?.tracks
        .flatMap(t=>t.regions.flatMap(r=>r.refBundle?[r.refBundle.id]:[]))).size,0),
      bundles:bundles.length,
      drafts:bundles.filter(b=>b.draft.shootingDraft).length,
      takes:studio?.shootingTakes?.snapshots.filter(s=>s.bundle).length??0,
      versions:studio?.shootingTakes?.versions?.length??0,
      prompts:studio?.promptAssets?.length??0,
      ...(studio?.hybrid?{hybrid:{shots:studio.hybrid.shots.length,designs:studio.hybrid.art.length,
        looks:studio.hybrid.looks.length,cues:studio.hybrid.cues.length}}:{}),
    };
    if(sequences.some(q=>q.clips.length)&&!shooting.hybrid?.shots&&!shooting.tracks&&!shooting.bundles&&!shooting.takes&&!shooting.versions&&!editing.takeSources)
      warnings.push('This ZIP has timeline clips but no saved reference tracks, Shot Bundles or take setups. Generation history may still contain prompts.');
    res.json({
      shooting,editing,pool:poolCounts(info.library),
      name:info.project.name,
      originProjectId:originId,
      exportedAt:info.manifestMeta?.exportedAt||info.project.updatedAt||null,
      hasChecksum:info.hasChecksum,
      packageKind:info.hasChecksum?'portable':'legacy-backup',
      files:info.fileCount,
      assets:info.library?.assets?.length||0,
      generations:info.history?.logs?.length||0,
      sessions:studio?1+(studio.savedSequences?.length||0):0,
      warnings,
      missingMedia:info.missingMedia,
      existingMatch:existingMatch?{...existingMatch,reviewVersion:await reviewVersion(existingMatch.id).catch(()=>null)}:null,
    });
  }));
  const restore=async(file:string,tmp:string,res:Response,opts?:{mode?:'new'|'replace';targetProjectId?:string;allowMissing?:boolean;sanitizeStale?:boolean;reviewVersion?:string})=>{
    const mode=opts?.mode==='replace'?'replace':'new';
    const targetId=mode==='replace'?String(opts?.targetProjectId||''):'';
    if(mode==='replace'&&!/^[a-zA-Z0-9_-]+$/.test(targetId))throw Error('Invalid target project for update.');
    const dir=path.join(tmp,'restored');
    await fs.mkdir(dir);
    const extracted=await extract(file,dir,undefined,{allowMissing:opts?.allowMissing,sanitizeStale:opts?.sanitizeStale});
    const old=extracted.project.id;
    const originProjectId=extracted.manifestMeta?.originProjectId||extracted.project.originProjectId||old;
    const id=mode==='replace'?targetId:'p_'+Date.now()+'_'+randomUUID().replaceAll('-','');
    const from=prefix(old);
    const externalRefs:string[]=[];
    const remap=(s:string)=>{
      if(s.startsWith(from))return prefix(id)+s.slice(from.length);
      if(/^\/(library|projects|shared-library)\//.test(s)){
        if(opts?.allowMissing){externalRefs.push(s);return s;}
        throw Error('Archive contains a reference outside this project');
      }
      return s;
    };
    const rewriteDir=async(minRevision?:number,current?:ProductionLibrary,original?:Record<string,string>)=>{
      const files=await inventory(dir);
      const prior=new Map(current?.assets.map(a=>[a.id,a]));
      for(const name of Object.keys(files)){
        if(!roots.includes(name)&&!/^library\/sequence-.*\.json$/.test(name))continue;
        const target=path.join(dir,name);
        const data=mapStrings(await json(target),remap);
        if(name==='project.json'){data.id=id;data.originProjectId=originProjectId;data.updatedAt=new Date().toISOString();}
        if(name==='history.json')for(const log of data.logs)log.projectId=id;
        if(productionFiles.includes(name)){
          // First-save backups must still refer to this copy when restored on another Mac.
          for(const asset of data.assets??[]){
            delete asset.globalAssetId;
            const local=prior.get(asset.id);
            if(name!=='production.json'||!local||!original)continue;
            // The incoming archive cannot assign a shared-library identity.
            // Preserve a live Exchange link only for identical verified media.
            const before=local.url.startsWith(prefix(id))?original['library/'+local.url.slice(prefix(id).length)]:undefined;
            const after=files['library/'+asset.url.slice(prefix(id).length)];
            if(!after||before!==after)throw Error('An existing asset has different media. Import as a new project.');
            if(local.globalAssetId)asset.globalAssetId=local.globalAssetId;
          }
          for(const take of data.studio?.shootingTakes?.snapshots??[])take.projectId=id;
          if(name==='production.json'&&minRevision!==undefined)data.revision=Math.max(Number(data.revision)||0,minRevision)+1;
        }
        await fs.writeFile(target,JSON.stringify(data));
      }
      return validate(dir,{allowMissing:opts?.allowMissing});
    };
    if(mode==='replace'){
      await d.lock(targetId,async()=>{
        if(d.busy(targetId))throw Error('Finish generation and export jobs in the target project first');
        if(extracted.missingMedia.length)throw Error('Missing media. Only import as a new project is available.');
        const liveDir=path.join(projects,targetId);
        const existingMeta=await json(path.join(liveDir,'project.json')).catch(()=>null);
        if(!existingMeta||existingMeta.id!==targetId)throw Error('Target project no longer exists');
        if(opts?.reviewVersion!==undefined&&opts.reviewVersion!==await reviewVersion(targetId))
          throw Error('The target changed after review. Inspect the package again.');
        await checkDependents(targetId);
        const built=await buildPortableZip(targetId,tmp,{sanitizeStale:true,allowLinks:allowLinks(res)});
        const existingProd=await json(path.join(liveDir,'production.json'));
        await d.checkPoolReplacement?.(targetId,existingProd,extracted.library);
        if(existingProd?.linkedFolders?.length&&!allowLinks(res))throw Error('Manage linked folders in the desktop app.');
        const validated=await rewriteDir(Number(existingProd?.revision)||0,existingProd,built.original);
        if(d.busy(targetId)||JSON.stringify(await inventory(liveDir))!==JSON.stringify(built.original))
          throw Error('The target changed after review. Inspect the package again.');
        if(existingProd.linkedFolders?.length)await d.poolLinks!.verifyLinks(targetId,existingProd);
        const backup=await storeArchive(built,true);
        // Keep the old directory out of route()'s unconditional cleanup until
        // the new project is in place. A failed rollback leaves both copies.
        const backupDir=path.join(archives,'.replaced-'+randomUUID());
        await fs.rename(liveDir,backupDir);
        try{
          await fs.rename(dir,liveDir);
        }catch(err){
          await fs.rename(backupDir,liveDir);
          throw err;
        }
        await fs.rm(backupDir,{recursive:true,force:true}).catch(()=>{});
        if(existingProd?.linkedFolders?.length)await d.poolLinks?.release(targetId,existingProd).catch(()=>{});
        res.json({project:validated.project,replaced:true,backup,missingMedia:validated.missingMedia,sanitizedGenerations:extracted.sanitizedGenerations});
      });
      return;
    }
    const validated=await rewriteDir(0);
    await fs.rename(dir,path.join(projects,id));
    res.json({project:validated.project,replaced:false,missingMedia:validated.missingMedia,sanitizedGenerations:extracted.sanitizedGenerations});
  };
  app.post('/api/project-archives/:file/restore',route(async(req,res,tmp)=>restore(fileFor(req.params.file),tmp,res)));
  app.post('/api/project-archives/import',route(async(req,res,tmp)=>{
    if(!req.is('application/zip'))throw Error('Choose a project ZIP');
    const file=path.join(tmp,'upload.zip');
    await pipeline(req,createWriteStream(file,{flags:'wx',mode:0o600}));
    const mode=req.query.mode==='replace'?'replace':'new';
    const targetProjectId=typeof req.query.targetProjectId==='string'?req.query.targetProjectId:undefined;
    const allowMissing=req.query.allowMissing==='1';
    const reviewVersion=typeof req.query.reviewVersion==='string'?req.query.reviewVersion:undefined;
    await restore(file,tmp,res,{mode,targetProjectId,allowMissing,sanitizeStale:true,reviewVersion});
  }));
}
