import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {inventory,sha256} from './engine-files';
import {failure,requireSpace,type Work} from './engine-worker';

export type Pack={
  id:string;title:string;version:string;folder:string;bytes:number;files:number;hash:string;
  dependencies:string;license:string;source:string;capabilities:string[];
};
export const legacyMotionPack:Pack={
  id:'hyperframes',title:'HyperFrames Engine + Producer',version:'0.10.82',folder:'hyperframes-0.10.82',
  bytes:92662141,files:6938,hash:'c33c7663e323d5d7bc45ed0b2400909d9536fdd7a1e1491d92b32aacbf237691',
  dependencies:'Node 24 · Chrome 159 · FFmpeg 9.0.2',license:'Apache-2.0 · third-party notices in package',
  source:'MotionDocument/1',capabilities:['MP4','ProRes 4444','VP9 alpha']
};
export const motionPack:Pack={
  ...legacyMotionPack,version:'0.10.87',folder:'hyperframes-0.10.87',
  bytes:92741763,files:6943,hash:'4b91d71b3b65f3ce37d967dd723ae3da47432522a149e93908ac361ee605b682',
};
export type PackState={version:1;selected:string;enabled:boolean;previous?:string;verified?:string;checked?:string;passed?:boolean};
export type InstalledPack=Pack&{root:string;stamp:string};
export type PackAdapter={
  releases:Pack[]; // newest first, all explicitly audited
  dependencies:(pack:Pack)=>Promise<string>;
  smoke:(pack:InstalledPack,work:Work)=>Promise<void>;
};
export const engineHome=(dataDir:string)=>path.join(dataDir,'production-engines');
export const packInbox=(dataDir:string)=>path.join(dataDir,'engine-inbox');
export const supportedHost=()=>process.platform==='darwin'&&process.arch==='arm64';
export const unknownRuntime='This runtime version is not in the verified catalog. Reopen it with a compatible app version.';
export const unsupportedHost='This runtime needs an Apple Silicon Mac.';
export const knownVersions=(adapter:PackAdapter,state:PackState)=>
  [state.selected,state.previous].every(v=>!v||adapter.releases.some(p=>p.version===v));
export async function privateDirectory(dir:string){
  await fs.mkdir(dir,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
  if(!(await fs.lstat(dir)).isDirectory())throw failure('Invalid runtime directory.');
}
export async function verifiedTree(dir:string,pack:Pack){
  const tree=await inventory(dir);
  if(tree.hash!==pack.hash||tree.bytes!==pack.bytes||tree.files!==pack.files)throw failure('Runtime verification failed.',409);
  return tree;
}
function stateFile(dataDir:string,id:string){
  if(!/^[a-z][a-z0-9-]{0,48}$/.test(id))throw failure('Unknown runtime.');
  return path.join(engineHome(dataDir),id+'.json');
}
function validState(value:unknown):value is PackState{
  if(typeof value!=='object'||!value||Array.isArray(value)||
    Object.keys(value).some(k=>!['version','enabled','selected','previous','verified','checked','passed'].includes(k)))return false;
  const s=value as PackState;
  const version=(v:unknown)=>typeof v==='string'&&/^[\w][.\w-]{0,80}$/.test(v);
  return s.version===1&&typeof s.enabled==='boolean'&&version(s.selected)&&
    (s.previous===undefined||version(s.previous)&&s.previous!==s.selected)&&
    (s.verified===undefined||typeof s.verified==='string'&&/^[a-f0-9]{64}$/.test(s.verified))&&
    (s.checked===undefined||typeof s.checked==='string'&&Number.isFinite(Date.parse(s.checked))&&
      new Date(s.checked).toISOString()===s.checked)&&
    (s.passed===undefined||typeof s.passed==='boolean')&&(!s.passed||!!s.checked&&!!s.verified)&&(!s.enabled||s.passed===true);
}
export async function readPack(dataDir:string,id:string):Promise<PackState|undefined>{
  const root=engineHome(dataDir);
  try{
    if(!(await fs.lstat(root)).isDirectory())throw failure('Invalid runtime directory.');
    const file=stateFile(dataDir,id),stat=await fs.lstat(file);
    if(!stat.isFile()||stat.size>2048)throw failure('Invalid runtime record.');
    const state=JSON.parse(await fs.readFile(file,'utf8'));
    if(!validState(state))throw failure('Invalid runtime record.');
    return state;
  }catch(e:any){if(e.code==='ENOENT')return;throw e;}
}
async function writePack(dataDir:string,id:string,state:PackState){
  const file=stateFile(dataDir,id),temp=file+'.'+randomUUID();
  if(!validState(state))throw failure('Invalid runtime record.');
  try{
    await fs.writeFile(temp,JSON.stringify(state),{flag:'wx',mode:0o600});
    await fs.rename(temp,file);
  }finally{await fs.unlink(temp).catch(()=>{});}
}
export const packStamp=(pack:Pack,deps:string)=>sha256(JSON.stringify([pack.id,pack.version,pack.hash,deps]));
export async function inspectPack(dataDir:string,adapter:PackAdapter,version:string):Promise<InstalledPack>{
  const pack=adapter.releases.find(p=>p.version===version);
  if(!pack)throw failure(unknownRuntime,503);
  if(!supportedHost())throw failure(unsupportedHost,503);
  const home=engineHome(dataDir);
  if(!(await fs.lstat(home)).isDirectory())throw failure('Invalid runtime directory.');
  const root=path.join(home,pack.folder);
  const [,deps]=await Promise.all([verifiedTree(root,pack),adapter.dependencies(pack)]);
  return {...pack,root,stamp:packStamp(pack,deps)};
}
export async function enabledPack(dataDir:string,adapter:PackAdapter){
  try{
    const state=await readPack(dataDir,adapter.releases[0].id);
    if(!state?.enabled||!state.passed||!knownVersions(adapter,state))throw Error();
    const rt=await inspectPack(dataDir,adapter,state.selected);
    if(rt.stamp===state.verified)return rt;
  }catch{/* No engine fallback for a modified or incompatible pack. */}
  throw failure('Verify and enable the runtime in Engine Manager.',503);
}

// Air-gapped provisioning. No user path, shell installation or version lookup.
// Only exact releases in the app's catalog can cross the staging boundary.
export async function managePack(dataDir:string,adapter:PackAdapter,action:string,work:Work){
  const home=engineHome(dataDir),latest=adapter.releases[0],{id}=latest;
  work.signal.throwIfAborted();
  if(!supportedHost()&&!['disable','remove'].includes(action))throw failure(unsupportedHost,503);
  await privateDirectory(home);
  const old=await readPack(dataDir,id);
  if(action==='disable'&&old)return writePack(dataDir,id,{...old,enabled:false});
  if(old&&!knownVersions(adapter,old))throw failure(unknownRuntime,409);
  const installing=action==='install'||action==='update';
  const version=installing?latest.version:action==='rollback'?old?.previous:old?.selected;
  const pack=adapter.releases.find(p=>p.version===version);
  if(!pack||!['install','update','enable','verify','remove','rollback'].includes(action)||
    (action==='install'&&old)||(action==='update'&&(!old||old.selected===version)))
    throw failure('Review the runtime version again.',409);
  if(action==='remove'){
    if(old.enabled)throw failure('Disable this runtime before removing it.',409);
    // Refuse deletion of unknown content, even inside a named runtime.
    const folders:string[]=[];
    for(const release of adapter.releases){
      const dir=path.join(home,release.folder);
      if(!await fs.lstat(dir).catch(e=>{if(e.code!=='ENOENT')throw e;}))continue;
      await verifiedTree(dir,release);
      folders.push(dir);
    }
    for(const dir of folders)await fs.rm(dir,{recursive:true});
    return fs.unlink(stateFile(dataDir,id));
  }
  const dest=path.join(home,pack.folder);
  let staged=false;
  try{
    if(installing&&!await fs.lstat(dest).catch(e=>{if(e.code!=='ENOENT')throw e;})){
      const inbox=packInbox(dataDir),source=path.join(inbox,pack.folder);
      if(!(await fs.lstat(inbox)).isDirectory())throw failure('Missing offline runtime package.');
      await verifiedTree(source,pack);
      await requireSpace(home,pack.bytes);
      const staging=await fs.mkdtemp(path.join(home,'.stage-')),temp=path.join(staging,'package');
      try{
        work.signal.throwIfAborted();
        await fs.cp(source,temp,{recursive:true,force:false,errorOnExist:true,dereference:false});
        await verifiedTree(temp,pack);
        work.signal.throwIfAborted();
        await fs.rename(temp,dest);staged=true;
      }finally{await fs.rm(staging,{recursive:true,force:true});}
    }
    const rt=await inspectPack(dataDir,adapter,version);
    // Install already ran the smoke test. Avoid a second cold native build
    // when the user enables that exact, freshly checked bundle.
    const fresh=old?.passed&&old.verified===rt.stamp&&Date.now()-Date.parse(old.checked);
    if(!(action==='enable'&&typeof fresh==='number'&&fresh>=0&&fresh<300000))await adapter.smoke(rt,work);
    work.signal.throwIfAborted();
    if((await inspectPack(dataDir,adapter,version)).stamp!==rt.stamp)throw failure('Runtime changed during verification.',409);
    work.signal.throwIfAborted();
    await writePack(dataDir,id,{version:1,selected:version,previous:version!==old?.selected?old?.selected:old?.previous,
      enabled:action==='enable'||action!=='install'&&!!old?.enabled,verified:rt.stamp,checked:new Date().toISOString(),passed:true});
  }catch(e){
    if(staged)await verifiedTree(dest,pack).then(()=>fs.rm(dest,{recursive:true})).catch(()=>{});
    if(old&&old.selected===version)await writePack(dataDir,id,{...old,enabled:false,passed:false,checked:new Date().toISOString()});
    throw e;
  }
}
