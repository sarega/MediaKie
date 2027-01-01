import {writeSidecar} from '../src/models/poolSidecar';
import {digest} from './shared-library';
import type {Express,Response} from 'express';
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {poolError,type PoolStore} from './media-pool';
import {binIndex} from '../src/models/mediaBins';
import type {ProductionAsset} from '../src/models/assets';

export async function consumePoolGrant(root:string,ticket:unknown,purpose:'export'|'link'|'relink'|'import'){
  if(typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket))throw poolError('Choose a folder in the desktop app.',403);
  const receipt=path.join(root,'.pool-grants',ticket);
  const consumed=receipt+'.'+randomUUID();
  try{
    await fs.rename(receipt,consumed);
    const stat=await fs.lstat(consumed);
    if(!stat.isFile()||stat.size>(purpose==='import'?16*1024**2:32768)||Date.now()-stat.mtimeMs>120000)throw Error();
    const chosen=JSON.parse(await fs.readFile(consumed,'utf8'));
    if(chosen.purpose!==purpose)throw Error();
    return chosen;
  }catch{throw poolError('Choose a folder in the desktop app.',403);}
  finally{await fs.unlink(consumed).catch(()=>{});}
}
export async function selectedDirectory(root:string,ticket:unknown,purpose:'export'|'link'|'relink'){
  const chosen=await consumePoolGrant(root,ticket,purpose);
  try{
    if(typeof chosen.path!=='string'||!path.isAbsolute(chosen.path))throw Error();
    const actual=await fs.realpath(chosen.path);
    if(!(await fs.stat(actual)).isDirectory())throw Error();
    const dataDir=await fs.realpath(path.join(root,'data'));
    if(actual===dataDir||actual.startsWith(dataDir+path.sep))throw Error();
    return actual;
  }catch{throw poolError('Choose a folder outside the workspace data directory.',403);}
}
export const desktopOnly=(res:Response)=>{
  if(process.env.MEDIAKIE_DESKTOP!=='1'||res.locals.browserAccess||res.locals.remoteAccess)
    throw poolError('Choose a folder in the desktop app.',403);
};
function safePart(name:string){
  const cleaned=name.normalize('NFC').replace(/[\x00-\x1f<>:"/\\|?*]/g,'_').trim().replace(/^[. ]+|[. ]+$/g,'');
  let value='';
  for(const c of cleaned){if(Buffer.byteLength(value+c)>165)break;value+=c;}
  if(/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(value))value='_'+value;
  return value||'Media';
}
async function ensureFolder(root:string,folders:string[]){
  let dir=root;
  for(const part of folders){
    dir=path.join(dir,safePart(part));
    await fs.mkdir(dir,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
    if(!(await fs.lstat(dir)).isDirectory()||!(await fs.realpath(dir)).startsWith(root+path.sep))throw poolError('Cannot export through a linked folder.');
  }
  return dir;
}
export type ExportOptions={preserveFolders:boolean;collision:'skip'|'rename';includePrompt:boolean};
export async function exportFolder(root:string,assets:ProductionAsset[],data:ReturnType<typeof binIndex>,resolve:(a:ProductionAsset)=>string|null,opts:ExportOptions){
  root=await fs.realpath(root);
  const result={exported:0,skipped:0,failed:[] as string[]};
  const suffixes=new Map<string,number>();
  for(const a of assets){
    try{
      const source=resolve(a);
      if(!source||!(await fs.lstat(source)).isFile())throw Error('Missing media');
      const dir=await ensureFolder(root,opts.preserveFolders?data.path(a.binId??'').map(b=>b.name):[]);
      const ext=path.extname(source).toLowerCase();
      if(!/^\.[a-z0-9]{1,10}$/.test(ext))throw Error('Unsupported file');
      const name=safePart(a.name);
      const stem=name.toLowerCase().endsWith(ext)?name.slice(0,-ext.length):name;
      const key=path.join(dir,stem+ext);
      let index=suffixes.get(key)??1;
      for(;;){
        const output=path.join(dir,stem+(index===1?'':' ('+index+')')+ext);
        const sidecar=output+'.json';
        if(opts.includePrompt&&await fs.lstat(sidecar).catch(()=>null)){
          if(opts.collision==='skip'){result.skipped++;break;}
          index++;continue;
        }
        try{await fs.copyFile(source,output,constants.COPYFILE_EXCL);}
        catch(e:any){
          if(e.code!=='EEXIST')throw e;
          if(opts.collision==='skip'){result.skipped++;break;}
          index++;continue;
        }
        if(opts.collision==='rename')suffixes.set(key,index+1);
        if(opts.includePrompt)await fs.writeFile(sidecar,JSON.stringify({
          ...writeSidecar(a,await digest(output)),metadata:a.metadata,
        },null,2),{flag:'wx',mode:0o600});
        result.exported++;break;
      }
    }catch{result.failed.push(a.name);}
  }
  return result;
}

export function installPoolExport(app:Express,d:PoolStore){
  app.post('/api/projects/:projectId/pool/export-folder',d.route(async(req,res,id)=>{
    desktopOnly(res);
    const {assetIds,revision,ticket,collision,includePrompt,preserveFolders}=req.body??{};
    if(!Array.isArray(assetIds)||!assetIds.length||!['rename','skip'].includes(collision)||
      typeof includePrompt!=='boolean'||typeof preserveFolders!=='boolean')throw poolError('Invalid export selection.');
    const dir=await selectedDirectory(process.cwd(),ticket,'export');
    const result=await d.lock(id,async()=>{
      const data=await d.reconcile(id);
      d.assertRevision(data,revision);
      const selected=new Set(assetIds);
      const assets=data.assets.filter(a=>selected.has(a.id));
      if(assets.length!==selected.size)throw poolError('Selection has changed. Refresh the library.',409);
      return exportFolder(dir,assets,binIndex(data.bins),asset=>d.resolveFile(asset.url,id),{preserveFolders,collision,includePrompt});
    });
    res.json(result);
  }));
}
