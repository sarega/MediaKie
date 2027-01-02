// Air-gapped developer packaging. No runtime lookup, download, trust-on-first-
// use, checksum rewrite or install into a MediaKie workspace.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {compilerPack,compilerDigest,presetsPack,presetDigest,templateDigest} from '../providers/bloodshot-packs';
import {hashFile} from '../providers/engine-files';
import {verifiedTree,type Pack} from '../providers/engine-packs';
import {requireSpace,workerEnv} from '../providers/engine-worker';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {engineManifest} from '../src/models/productionEngines';

if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('Apple Silicon is required.');
const base=path.resolve('build/ProductionEngines');
const pilot=path.resolve('build/Bloodshot-Pilot/runtime/bloodshot-0.1.2');
const template=path.resolve('engines/bloodshot/previs.blood');
const bin='.toolchain/blood-'+compilerPack.version+'/bin';
await fs.mkdir(base,{recursive:true});
// Blood refuses to use a cache anywhere inside a git checkout.
const stage=await fs.mkdtemp(path.join(os.tmpdir(),'mk-bs-'));
async function publish(folder:string,pack:Pack){
  const tree=await verifiedTree(folder,pack);
  const dest=path.join(base,pack.folder);
  if(await fs.lstat(dest).catch(()=>null))await verifiedTree(dest,pack);
  else await fs.rename(folder,dest);
  console.log('Verified offline package',pack.folder,tree);
}
try{
  const compiler=path.join(stage,'compiler'),pack=path.join(stage,'studies');
  const coast=path.join(pilot,'target','coast');
  if(await hashFile(template)!==templateDigest||await hashFile(coast)!==engineManifest.preset.sha256)
    throw Error('The audited study or Island Run has changed.');
  for(const item of ['LICENSE','THIRD-PARTY-NOTICES.md','workspace.blood','src','tools','pkg',bin])
    await fs.cp(path.join(pilot,item),path.join(compiler,item),{recursive:true,dereference:false,
      filter:file=>path.basename(file)!=='coast.blood'});
  await verifiedTree(compiler,compilerPack);
  await fs.mkdir(pack);
  for(const name of ['LICENSE','THIRD-PARTY-NOTICES.md'])await fs.copyFile(path.join(compiler,name),path.join(pack,name));
  await fs.copyFile(coast,path.join(pack,'coast'));
  await fs.copyFile(template,path.join(pack,'previs.blood'));
  const exe=path.join(pack,'previs');
  const prior=path.join(base,presetsPack.folder,'previs');
  if(!process.argv.includes('--rebuild')&&await fs.lstat(prior).catch(()=>null)){
    if(await hashFile(prior)!==presetDigest)throw Error('Unverified study binary.');
    await fs.copyFile(prior,exe);
  }else{
    await requireSpace(stage,1300*1024*1024);
    const cwd=path.join(stage,'workspace'),blood=path.join(cwd,bin,'blood');
    await fs.cp(compiler,cwd,{recursive:true});
    await verifiedTree(cwd,compilerPack);
    if(await hashFile(blood)!==compilerDigest)throw Error('Unverified compiler.');
    await fs.copyFile(template,path.join(cwd,'src/examples/flagship/mediakie.blood'),fs.constants.COPYFILE_EXCL);
    await promisify(execFile)(blood,['build','bloodshot.mediakie.main','-o',exe],
      {cwd,timeout:360000,env:{...workerEnv(stage),PATH:'/usr/bin:/bin',
        DEVELOPER_DIR:'/Library/Developer/CommandLineTools',BLOOD_CACHE_DIR:path.join(stage,'cache')}});
    const hash=await hashFile(exe);
    if(hash!==presetDigest)throw Error('Rebuilt binary differs from the signed-off pack. Audit a separate release: '+hash);
  }
  await publish(compiler,compilerPack);
  await publish(pack,presetsPack);
}finally{await fs.rm(stage,{recursive:true,force:true,maxRetries:3});}
