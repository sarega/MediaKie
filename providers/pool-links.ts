import {poolMime} from '../src/models/poolFormats';
import type {Express} from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import type {ProductionAsset,ProductionLibrary} from '../src/models/assets';
import type {FolderLink,LinkedClip,LinkReport} from '../src/models/poolLinks';
import {binIndex,cleanBinName,validateBins} from '../src/models/mediaBins';
import {poolError,requireFreeSpace,type PoolStore} from './media-pool';
import {digest} from './shared-library';
import {mapFiles} from './pool-io';
import {desktopOnly,selectedDirectory} from './pool-folders';
import {createThumbnailer} from './thumbnails';
import {readSidecar,sidecarLimit} from '../src/models/poolSidecar';

type Entry={key:string;relative:string[];mime:string;bytes:number;mtime:number;digest:string;
  embedded?:Pick<ProductionAsset,'metadata'|'generationPrompt'>;
  changed?:boolean;fields?:Partial<NonNullable<ReturnType<typeof readSidecar>>>};
type Manifest={owner:string;root:string;files:Entry[];folders:string[][];skipped:number};
const unavailable=()=>poolError('Linked media is offline or changed. Relink the original folder before continuing.',409);
const stale=()=>poolError('Selection has changed. Refresh the library.',409);
const safe=(s:string)=>s&&s.length<=255&&!s.startsWith('.')&&!/[/\\:\x00-\x1f]/.test(s);
const normalize=(s:string)=>path.normalize(s).normalize('NFC');
const same=(a:string,b:string)=>normalize(a)===normalize(b);
const key=(parts:string[])=>parts.join('/').normalize('NFC');

async function checkRoot(root:string){
  if(!path.isAbsolute(root)||!(await fs.lstat(root)).isDirectory()||!same(await fs.realpath(root),root))throw unavailable();
}
async function checkedFile(root:string,relative:string[]){
  if(!relative.length||relative.some(s=>!safe(s)))throw unavailable();
  let file=root;
  for(const part of relative){
    file=path.join(file,part);
    if((await fs.lstat(file)).isSymbolicLink())throw unavailable();
  }
  if(!same(file,await fs.realpath(file)))throw unavailable();
  const stat=await fs.lstat(file);
  if(!stat.isFile())throw unavailable();
  return {file,stat};
}
const readFile=async(manifest:Manifest,entry:Entry,verify=false)=>{
  try{
    if(entry.changed)throw unavailable();
    const {file,stat}=await checkedFile(manifest.root,entry.relative);
    if(stat.size!==entry.bytes||stat.mtimeMs!==entry.mtime||verify&&await digest(file)!==entry.digest)throw unavailable();
    return file;
  }catch{throw unavailable();}
};
// Catalog media always has an app-owned file. These read-only sources cannot
// be resolved by the normal project deletion, export or history code paths.
export function installPoolLinks(app:Express,d:PoolStore&{writeCatalog:PoolStore['write']}){
  const home=process.cwd(),store=path.join(home,'.pool-links');
  const thumbs=createThumbnailer(path.join(d.sharedDir,'.link-previews'));
  const route='/api/projects/:projectId/pool/links';
  const location=(ref:FolderLink)=>{
    if(!/^[a-f0-9-]{36}$/.test(ref.id)||!/^[a-f0-9-]{36}$/.test(ref.version))throw unavailable();
    return path.join(store,ref.id+'.'+ref.version+'.json');
  };
  const cached=new Map<string,Manifest>();
  const read=async(id:string,ref:FolderLink)=>{
    const name=location(ref);
    let doc=cached.get(name);
    if(!doc){
      try{
        if(!(await fs.lstat(name)).isFile())throw unavailable();
        doc=JSON.parse(await fs.readFile(name,'utf8')) as Manifest;
      }catch{throw unavailable();}
      if(cached.size>=8)cached.delete(cached.keys().next().value!);
      cached.set(name,doc);
    }
    if(doc.owner!==id||!Array.isArray(doc.files)||!Array.isArray(doc.folders))throw unavailable();
    return doc;
  };
  const forget=async(ref:FolderLink)=>{
    const name=location(ref);
    cached.delete(name);await fs.unlink(name).catch(()=>{});
  };
  const get=(data:ProductionLibrary,key:unknown)=>{
    const ref=data.linkedFolders?.find(l=>l.id===key);
    if(!ref)throw stale();
    return ref;
  };
  const scan=async(id:string,root:string,prior?:Manifest,relink=false):Promise<Manifest>=>{
    try{await checkRoot(root);}catch{throw unavailable();}
    const data=await fs.realpath(path.dirname(d.sharedDir));
    if(same(data,root)||root===path.parse(root).root||data.startsWith(root+path.sep)||root.startsWith(data+path.sep))throw poolError('Choose a folder outside the workspace data directory.',403);
    const previous=new Map(prior?.files.map(f=>[key(f.relative),f]));
    const byExt=new Map(Object.entries(poolMime));
    let skipped=0;
    const folders:string[][]=[],paths:string[][]=[];
    const companions=new Map<string,string[]>();
    const walk=async(parts:string[])=>{
      const dir=path.join(root,...parts);
      if(!same(dir,await fs.realpath(dir))||!(await fs.lstat(dir)).isDirectory())throw unavailable();
      const entries=await fs.readdir(dir,{withFileTypes:true});
      for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}))){
        if(entry.name.startsWith('.'))continue;
        if(!safe(entry.name)||entry.isSymbolicLink()){skipped++;continue;}
        const sub=[...parts,entry.name];
        if(entry.isDirectory()){
          if(sub.length>60||entry.name.length>200){skipped++;continue;}
          folders.push(sub);
          await walk(sub);
        }else if(entry.isFile()&&byExt.has(path.extname(entry.name).slice(1).toLowerCase()))paths.push(sub);
        else if(entry.isFile()&&entry.name.endsWith('.json'))companions.set(key(sub).slice(0,-5),sub);
        else skipped++;
      }
    };
    try{await walk([]);}catch{throw unavailable();}
    const entries=await mapFiles(paths,async(relative):Promise<Entry|null>=>{
      const old=previous.get(key(relative));
      const mime=byExt.get(path.extname(relative.at(-1)!).slice(1).toLowerCase())!;
      try{
        const {file,stat}=await checkedFile(root,relative);
        const handle=await fs.open(file,'r');
        const head=Buffer.alloc(32);
        try{await handle.read(head,0,head.length,0);}finally{await handle.close();}
        if(!d.validMedia(head,mime,stat.size))throw unavailable();
        const hash=await digest(file);
        if(old&&hash!==old.digest)throw unavailable();
        const after=await fs.lstat(file);
        if(after.mtimeMs!==stat.mtimeMs||after.size!==stat.size)throw unavailable();
        const companion=companions.get(key(relative));
        let fields:Entry['fields'];
        if(companion){
          try{
            const side=await checkedFile(root,companion);
            if(side.stat.size<=sidecarLimit)fields=readSidecar(JSON.parse(await fs.readFile(side.file,'utf8')),hash);
            if(fields)companions.delete(key(relative));
          }catch{} // Count malformed companions separately from usable media.
        }
        // Once bytes match, re-use probe results. Companion files may change
        // independently of their media, so always validate those separately.
        const embedded=old?.embedded??await d.describe(file,mime);
        return {key:old?.key??randomUUID(),relative,mime,bytes:stat.size,mtime:stat.mtimeMs,digest:hash,embedded,fields};
      }catch{skipped++;return null;}
    },2);
    const files=entries.filter((e):e is Entry=>!!e);
    if(new Set(files.map(f=>key(f.relative))).size!==files.length)throw poolError('Conflicting folder or file names.');
    const found=new Set(files.map(e=>e.key));
    const lost=prior?.files.filter(e=>!found.has(e.key))??[];
    if(relink&&lost.length)throw unavailable();
    // A disconnected SSD or a replaced file never silently drops an entry.
    files.push(...lost.map(f=>({...f,changed:true})));
    return {owner:id,root,files,folders,skipped:skipped+companions.size};
  };
  const report=async(ref:FolderLink,manifest:Manifest):Promise<LinkReport>=>{
    const offline=!(await checkRoot(manifest.root).then(()=>true).catch(()=>false));
    const clips=await mapFiles(manifest.files,async(f):Promise<LinkedClip>=>{
      const info=offline?null:await checkedFile(manifest.root,f.relative).catch(()=>null);
      const state=!info?'offline':f.changed||info.stat.mtimeMs!==f.mtime||info.stat.size!==f.bytes?'changed':'linked';
      const name=f.relative.at(-1)!;
      const kind=d.formats[f.mime].kind;
      return {id:f.key,state,relative:f.relative,kind,role:kind==='video'?'video':kind==='audio'?'music':'other',
        metadata:{bytes:f.bytes,mimeType:f.mime},...f.embedded,name,originalFilename:name,tags:[],source:'imported',contentDigest:f.digest,
        url:state==='linked'?'/api/projects/'+encodeURIComponent(manifest.owner)+'/pool/links/'+ref.id+'/media/'+f.key+'?version='+ref.version:'',
        createdAt:new Date(f.mtime).toISOString(),...f.fields};
    });
    return {link:ref,clips,folders:manifest.folders,skipped:manifest.skipped,offline};
  };
  // Copy to a project-owned UUID, never write into the linked source. Both a
  // manual import and the archive snapshot use the same path and byte checks.
  async function materialize(id:string,data:ProductionLibrary,ref:FolderLink,output:string,created:string[],
    selected?:Set<string>,binId=ref.binId){
    const manifest=await read(id,ref);
    try{await checkRoot(manifest.root);}catch{throw unavailable();}
    const files=selected?manifest.files.filter(f=>selected.has(f.key)):manifest.files;
    if(selected&&files.length!==selected.size)throw stale();
    const tree=binIndex(data.bins);
    tree.path(binId);
    const folder=(relative:string[])=>tree.ensure(binId,[ref.name,...relative],randomUUID);
    if(files.length===manifest.files.length){
      folder([]);
      for(const path of manifest.folders)folder(path);
    }
    const known=new Map<string,ProductionAsset>();
    const identity=(bin:string,name:string,hash:string)=>JSON.stringify([bin,name.normalize('NFC'),hash]);
    for(const a of data.assets)if(a.contentDigest)known.set(identity(a.binId||'',a.originalFilename||a.name,a.contentDigest),a);
    const plan=files.map(entry=>{
      const bin=folder(entry.relative.slice(0,-1)),name=entry.relative.at(-1)!;
      return {bin,name,entry,previous:known.get(identity(bin,name,entry.digest))};
    });
    await fs.mkdir(output,{recursive:true});
    const items=await mapFiles(plan,async item=>{
      const source=await readFile(manifest,item.entry);
      const existing=item.previous&&d.resolveFile(item.previous.url,id);
      if(existing&&await digest(existing).catch(()=>'')===item.entry.digest){
        if(await digest(source).catch(()=>'')!==item.entry.digest)throw unavailable();
        return null;
      }
      return {...item,source};
    },2);
    await requireFreeSpace(output,items.reduce((total,item)=>total+(item?.entry.bytes||0),0));
    const now=new Date().toISOString();
    const copied=await mapFiles(items,async(item):Promise<ProductionAsset|null>=>{
      if(!item)return null;
      const {bin,name,entry}=item;
      const {kind,ext}=d.formats[entry.mime];
      const filename=randomUUID()+'.'+ext,dest=path.join(output,filename);
      try{
        const source=await readFile(manifest,entry);
        await fs.copyFile(source,dest,fs.constants.COPYFILE_EXCL|fs.constants.COPYFILE_FICLONE);
        created.push(dest);
        if(await digest(dest)!==entry.digest)throw unavailable();
      }catch(e:any){
        if(e.code==='ENOSPC')throw poolError('Not enough disk space to import media.',507);
        throw unavailable();
      }
      return {id:'a_'+randomUUID(),name,originalFilename:name,source:'imported',kind,
        role:kind==='video'?'video':kind==='audio'?'music':'other',tags:[],binId:bin,createdAt:new Date(entry.mtime).toISOString(),
        addedAt:now,url:d.libraryUrl(id,filename),contentDigest:entry.digest,
        ...await d.describe(dest,entry.mime),...entry.fields};
    },2);
    const added=copied.filter((a):a is ProductionAsset=>a!==null);
    const next={...data,bins:[...tree.byId.values()],assets:[...data.assets,...added]};
    validateBins(next);
    return {next,imported:added.length,skipped:files.length-added.length};
  }
  const portableLinks=async(id:string,data:ProductionLibrary,output:string)=>{
    let next=data;
    for(const ref of data.linkedFolders??[]){
      const result=await materialize(id,next,ref,output,[]);
      next=result.next;
    }
    const {linkedFolders,...portable}=next;
    return portable;
  };
  const verifyLinks=async(id:string,data:ProductionLibrary)=>{
    for(const ref of data.linkedFolders??[]){
      const manifest=await read(id,ref);
      try{await checkRoot(manifest.root);}catch{throw unavailable();}
      await mapFiles(manifest.files,async f=>{await readFile(manifest,f,true);},2);
    }
  };
  app.get(route+'/:linkId',d.route(async(req,res,id)=>{
    desktopOnly(res);
    const ref=get(await d.read(id),req.params.linkId);
    res.set('Cache-Control','no-store').json(await report(ref,await read(id,ref)));
  }));
  app.get(route+'/:linkId/media/:key',d.route(async(req,res,id)=>{
    desktopOnly(res);
    const ref=get(await d.read(id),req.params.linkId);
    if(req.query.version!==ref.version)throw stale();
    const manifest=await read(id,ref);
    const entry=manifest.files.find(f=>f.key===req.params.key);
    if(!entry)throw stale();
    const file=await readFile(manifest,entry);
    const width=req.query.pool==='192'?192:req.query.pool==='480'?480:undefined;
    const source=width?await thumbs(file,undefined,false,()=>!res.destroyed,false,width):file;
    res.set('Cache-Control','private, no-store').set('X-Content-Type-Options','nosniff');
    if(!width)res.type(entry.mime);
    res.sendFile(source,{dotfiles:'allow'},error=>{
      if(error&&!res.headersSent&&!res.destroyed)res.status((error as any).status===416?416:404).end();
    });
  }));
  app.post(route,d.route(async(req,res,id)=>{
    desktopOnly(res);
    const {action,revision,linkId,ticket,binId,clipIds}=req.body??{};
    if(!['link','rescan','relink','disconnect','import'].includes(action))throw poolError('Invalid library operation.');
    const current=await d.read(id);
    d.assertRevision(current,revision);
    const previous=action==='link'?undefined:get(current,linkId);
    if(action==='import'){
      if(!Array.isArray(clipIds)||!clipIds.length||clipIds.some(v=>typeof v!=='string'))throw stale();
      const result=await d.lock(id,async()=>{
        const data=await d.reconcile(id);
        d.assertRevision(data,revision);
        const ref=get(data,linkId);
        const created:string[]=[];
        try{
          const {next,imported,skipped}=await materialize(id,data,ref,d.libraryDir(id),created,new Set(clipIds),binId);
          if(imported||next.bins.length!==(data.bins?.length??0)){
            next.revision++;
            await d.write(id,next);
          }
          return {revision:next.revision,imported,skipped};
        }catch(error){await mapFiles(created,file=>fs.unlink(file).catch(()=>{}));throw error;}
      });
      res.json(result);return;
    }
    // Hashing a large SSD must not block the editor's save lock. A changed
    // project or a second scan will force a fresh review at commit.
    let ref:FolderLink|undefined,manifest:Manifest|undefined;
    if(action!=='disconnect'){
      const prior=previous?await read(id,previous):undefined;
      const root=action==='rescan'?prior!.root:await selectedDirectory(home,ticket,action);
      if(action==='link'){
        const others=await mapFiles(current.linkedFolders??[],async link=>(await read(id,link).catch(()=>null))?.root);
        if(others.some(p=>p&&same(p,root)))throw poolError('This folder is already linked.',409);
      }
      const name=previous?.name??cleanBinName(path.basename(root));
      manifest=await scan(id,root,prior,action==='relink');
      ref={id:previous?.id??randomUUID(),version:randomUUID(),name,binId:previous?.binId??binId??'',
        count:manifest.files.length,updatedAt:new Date().toISOString()};
    }
    const result=await d.lock(id,async()=>{
      const data=await d.read(id);
      d.assertRevision(data,revision);
      const linkedFolders=(data.linkedFolders??[]).filter(link=>link.id!==previous?.id);
      if(ref)linkedFolders.push(ref);
      const next={...data,linkedFolders,revision:revision+1};
      validateBins(next);
      if(ref){
        await fs.mkdir(store,{recursive:true,mode:0o700});
        await fs.writeFile(location(ref),JSON.stringify(manifest),{flag:'wx',mode:0o600});
      }
      try{await d.writeCatalog(id,next);}
      catch(error){if(ref)await forget(ref);throw error;}
      if(previous)await forget(previous);
      return {revision:next.revision,link:ref};
    });
    res.json(result);
  }));
  return {portableLinks,verifyLinks,release:async(id:string,data:ProductionLibrary)=>{
    if(!Array.isArray(data.linkedFolders))return;
    for(const ref of data.linkedFolders)if(await read(id,ref).catch(()=>null))await forget(ref);
  }};
}
