import type { Express, Request, Response } from 'express';
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { openPromise } from 'yauzl';
import { writeArchive } from './portable-zip';
import { ASSET_ROLES } from '../src/models/assets';
import { validateStudio } from '../src/models/production';

const json = async (file:string) => JSON.parse(await fs.readFile(file,'utf8'));
const roots = ['project.json','history.json','production.json','production.before-shooting.json','layers.json'];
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
async function validate(dir:string) {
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
  for(const a of library.assets){
    if(!a||!ASSET_ROLES.includes(a.role)||!['image','video','audio','archive'].includes(a.kind)||
      !['imported','generated'].includes(a.source)||typeof a.id!=='string'||typeof a.name!=='string'||typeof a.url!=='string'||!a.metadata||!Array.isArray(a.tags))
      throw Error('Invalid project asset');
    for(const url of [a.url,a.sequenceManifestUrl].filter(Boolean)){
      if(!url.startsWith(base)||!names.has(url.slice(base.length)))throw Error('Missing local project media for '+a.name);
    }
  }
  if(names.size!==0)for(const file of names)if(file.startsWith('sequence-')&&file.endsWith('.json'))await json(path.join(dir,'library',file));
  if((await fs.readdir(dir)).includes('layers.json'))await json(path.join(dir,'layers.json'));
  return project;
}

async function extract(zipPath:string,dir:string,expected?:string) {
  const zip=await openPromise(zipPath,{autoClose:false,strictFileNames:true});
  const seen=new Set<string>();
  const actual:Record<string,string>={};
  let total=0;
  await fs.mkdir(path.join(dir,'library'));
  try{
    for await(const entry of zip.eachEntry()){
      const name:string=entry.fileName;
      if(name==='library/')continue;
      if(!roots.includes(name)&&name!=='archive.json'&&!/^library\/[^/\\:\x00-\x1f]+$/.test(name))throw Error('Unsupported archive entry');
      const leaf=path.basename(name);
      if(name.startsWith('library/')&&!/\.(png|jpe?g|webp|gif|avif|heic|tiff?|bmp|mp4|mov|m4v|webm|mkv|avi|mp3|wav|ogg|flac|m4a|aac|opus|aiff?|zip|glb|gltf|json|srt|vtt|bin)$/i.test(leaf)){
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
  if(expected||seen.has('archive.json')){
    const manifest=await json(path.join(dir,'archive.json'));
    if(manifest.version!==1||!manifest.files||Object.keys(manifest.files).length!==Object.keys(actual).length||
      Object.entries(actual).some(([name,hash])=>manifest.files[name]!==hash))throw Error('Project checksum mismatch');
    await fs.unlink(path.join(dir,'archive.json'));
  }
  const project=await validate(dir);
  if(expected&&project.id!==expected)throw Error('Archive project mismatch');
  return project;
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
  app.post('/api/projects/:projectId/archive',route(async(req,res,tmp)=>{
    const id=req.params.projectId;
    if(!/^[a-zA-Z0-9_-]+$/.test(id))throw Error('Invalid project');
    await d.lock(id,async()=>{
      const dir=path.join(projects,id);
      if(d.busy(id))throw Error('Finish generation and export jobs first');
      if((await json(path.join(dir,'project.json'))).id!==id)throw Error('Project not found');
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
        if(roots.includes(name)||/^library\/sequence-.*\.json$/.test(name))
          await fs.writeFile(dest,JSON.stringify(mapStrings(await json(src),rewrite)));
        else await fs.copyFile(src,dest,fs.constants.COPYFILE_FICLONE);
      }
      for(const [url,name] of copied){
        const src=d.resolve(url,'default');
        if(!src||!(await fs.lstat(src)).isFile())throw Error('Missing external media');
        await fs.copyFile(src,path.join(stage,'library',name),fs.constants.COPYFILE_EXCL|fs.constants.COPYFILE_FICLONE);
      }
      const files=await inventory(stage);
      await fs.writeFile(path.join(stage,'archive.json'),JSON.stringify({version:1,files}));
      const file=randomUUID()+'.zip',tempZip=path.join(tmp,file);
      await writeArchive(tempZip,(await fs.readdir(stage)).map(n=>path.join(stage,n)));
      await fs.rm(stage,{recursive:true});
      await fs.mkdir(stage);
      const meta=await extract(tempZip,stage,id);
      const info={file,name:meta.name,createdAt:new Date().toISOString(),files:Object.keys(files).length,bytes:(await fs.stat(tempZip)).size};
      const zip=await digest(tempZip);
      await fs.rename(tempZip,fileFor(file));
      await fs.writeFile(fileFor(file)+'.json',JSON.stringify(info));
      tickets.set(file,{id,source:JSON.stringify(original),zip});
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
  const restore=async(file:string,tmp:string,res:Response)=>{
    const dir=path.join(tmp,'restored');
    await fs.mkdir(dir);
    const project=await extract(file,dir);
    const old=project.id,id='p_'+Date.now()+'_'+randomUUID().replaceAll('-','');
    const from=prefix(old);
    const remap=(s:string)=>{
      if(s.startsWith(from))return prefix(id)+s.slice(from.length);
      if(/^\/(library|projects|shared-library)\//.test(s))throw Error('Archive contains a reference outside this project');
      return s;
    };
    for(const name of Object.keys(await inventory(dir))){
      if(!roots.includes(name)&&!/^library\/sequence-.*\.json$/.test(name))continue;
      const target=path.join(dir,name);
      const data=mapStrings(await json(target),remap);
      if(name==='project.json'){data.id=id;data.updatedAt=new Date().toISOString();}
      if(name==='history.json')for(const log of data.logs)log.projectId=id;
      if(name==='production.json')for(const asset of data.assets)delete asset.globalAssetId;
      await fs.writeFile(target,JSON.stringify(data));
    }
    const restored=await validate(dir);
    await fs.rename(dir,path.join(projects,id));
    res.json({project:restored});
  };
  app.post('/api/project-archives/:file/restore',route(async(req,res,tmp)=>restore(fileFor(req.params.file),tmp,res)));
  app.post('/api/project-archives/import',route(async(req,res,tmp)=>{
    if(!req.is('application/zip'))throw Error('Choose a project ZIP');
    const file=path.join(tmp,'upload.zip');
    await pipeline(req,createWriteStream(file,{flags:'wx',mode:0o600}));
    await restore(file,tmp,res);
  }));
}
