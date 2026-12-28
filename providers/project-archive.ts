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
async function validate(dir:string,opts?:{allowMissing?:boolean}) {
  const project=await json(path.join(dir,'project.json'));
  const history=await json(path.join(dir,'history.json'));
  const library=await json(path.join(dir,'production.json'));
  if(typeof project.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(project.id)||typeof project.name!=='string'||
    !Array.isArray(history.logs)||history.logs.some((l:any)=>!l||typeof l.id!=='string'||l.status==='generating')||
    library.schemaVersion!==1||!Number.isSafeInteger(library.revision)||!Array.isArray(library.assets))
    throw Error('Invalid project or unfinished generations');
  if(new Set(library.assets.map((a:any)=>a?.id)).size!==library.assets.length||library.revision<0)throw Error('Invalid asset catalog');
  if(library.studio)validateStudio(library.studio,library.assets);
  const names=new Set(await fs.readdir(path.join(dir,'library')));
  const base=prefix(project.id);
  const missingMedia:string[]=[];
  for(const a of library.assets){
    if(!a||!ASSET_ROLES.includes(a.role)||!['image','video','audio','archive'].includes(a.kind)||
      !['imported','generated'].includes(a.source)||typeof a.id!=='string'||typeof a.name!=='string'||typeof a.url!=='string'||!a.metadata||!Array.isArray(a.tags))
      throw Error('Invalid project asset');
    for(const url of [a.url,a.sequenceManifestUrl].filter(Boolean)){
      if(!url.startsWith(base)||!names.has(url.slice(base.length))){
        if(opts?.allowMissing)missingMedia.push(a.name||path.basename(url));
        else throw Error('Missing local project media for '+a.name);
      }
    }
  }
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
      if(name.startsWith('library/')&&!/\.(png|jpe?g|webp|gif|avif|heic|tiff?|bmp|mp4|mov|m4v|webm|mkv|avi|mp3|wav|ogg|flac|m4a|aac|opus|aiff?|zip|glb|gltf|json|srt|vtt|cube|bin)$/i.test(leaf)){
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
  const {project,history,library,missingMedia}=await validate(dir,{allowMissing:opts?.allowMissing});
  if(expected&&project.id!==expected)throw Error('Archive project mismatch');
  return {project,history,library,hasChecksum,manifestMeta,fileCount:Object.keys(actual).length,sanitizedGenerations,missingMedia};
}

type Dependencies={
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
  async function buildPortableZip(id:string,tmp:string,opts?:{sanitizeStale?:boolean}) {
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
        let parsed=mapStrings(await json(src),rewrite);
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
    return {file,tempZip,original,filesCount:Object.keys(files).length,bytes,meta:verified.project,exportedAt};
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
  app.get('/api/projects/:projectId/export',async(req,res)=>{
    const id=req.params.projectId;
    if(!/^[a-zA-Z0-9_-]+$/.test(id))return res.status(400).json({error:'Invalid project id'});
    let tmp:string|undefined;
    try{
      await fs.mkdir(archives,{recursive:true});
      tmp=await fs.mkdtemp(path.join(archives,'.export-'));
      const built=await d.lock(id,()=>buildPortableZip(id,tmp!,{sanitizeStale:true}));
      const stamp=built.exportedAt.slice(0,10);
      const filename=`${safeDownloadName(built.meta.name)}-${stamp}.kaiproject.zip`;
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
      const built=await buildPortableZip(id,tmp);
      const info={file:built.file,name:built.meta.name,createdAt:built.exportedAt,files:built.filesCount,bytes:built.bytes};
      const zip=await digest(built.tempZip);
      await fs.rename(built.tempZip,fileFor(built.file));
      await fs.writeFile(fileFor(built.file)+'.json',JSON.stringify(info));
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
      for(const other of await fs.readdir(projects)){
        if(other===id)continue;
        if(!/^[\w-]+$/.test(other))continue;
        const {links,docs}=await scan(other);
        if([...links].some(url=>url.startsWith(prefix(id))||url.startsWith('/projects/'+id+'/library/')) ||
           [...docs.values()].some(doc=>JSON.stringify(doc).includes('/projects/'+id+'/library/')))
          throw Error('Run Consolidate in “'+docs.get('project.json').name+'” before removing this project. Original kept.');
      }
      if(d.busy(id)||JSON.stringify(await inventory(source))!==ticket.source)throw Error('Project changed. Create a new archive first.');
      await d.hide(id);
      await fs.rename(source,path.join(tmp,'retired'));
      tickets.delete(file);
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
    };
    if(sequences.some(q=>q.clips.length)&&!shooting.tracks&&!shooting.bundles&&!shooting.takes&&!shooting.versions&&!editing.takeSources)
      warnings.push('This ZIP has timeline clips but no saved reference tracks, Shot Bundles or take setups. Generation history may still contain prompts.');
    res.json({
      shooting,editing,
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
      existingMatch,
    });
  }));
  const restore=async(file:string,tmp:string,res:Response,opts?:{mode?:'new'|'replace';targetProjectId?:string;allowMissing?:boolean;sanitizeStale?:boolean})=>{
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
    const rewriteDir=async(minRevision=0)=>{
      for(const name of Object.keys(await inventory(dir))){
        if(!roots.includes(name)&&!/^library\/sequence-.*\.json$/.test(name))continue;
        const target=path.join(dir,name);
        const data=mapStrings(await json(target),remap);
        if(name==='project.json'){data.id=id;data.originProjectId=originProjectId;data.updatedAt=new Date().toISOString();}
        if(name==='history.json')for(const log of data.logs)log.projectId=id;
        if(productionFiles.includes(name)){
          // First-save backups must still refer to this copy when restored on another Mac.
          for(const asset of data.assets??[])delete asset.globalAssetId;
          for(const take of data.studio?.shootingTakes?.snapshots??[])take.projectId=id;
          if(name==='production.json'&&minRevision>0)data.revision=Math.max(Number(data.revision)||0,minRevision)+1;
        }
        await fs.writeFile(target,JSON.stringify(data));
      }
      return validate(dir,{allowMissing:opts?.allowMissing});
    };
    if(mode==='replace'){
      await d.lock(targetId,async()=>{
        if(d.busy(targetId))throw Error('Finish generation and export jobs in the target project first');
        const liveDir=path.join(projects,targetId);
        const existingMeta=await json(path.join(liveDir,'project.json')).catch(()=>null);
        if(!existingMeta||existingMeta.id!==targetId)throw Error('Target project no longer exists');
        const existingProd=await json(path.join(liveDir,'production.json')).catch(()=>null);
        const validated=await rewriteDir(Number(existingProd?.revision)||0);
        const backupDir=path.join(tmp,'replaced-backup');
        await fs.rename(liveDir,backupDir);
        try{
          await fs.rename(dir,liveDir);
        }catch(err){
          await fs.rename(backupDir,liveDir).catch(()=>{});
          throw err;
        }
        res.json({project:validated.project,replaced:true,missingMedia:validated.missingMedia,sanitizedGenerations:extracted.sanitizedGenerations});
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
    await restore(file,tmp,res,{mode,targetProjectId,allowMissing,sanitizeStale:true});
  }));
}
