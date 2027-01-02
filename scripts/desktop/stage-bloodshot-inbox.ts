// Provision only the two local, independently approved offline candidates.
// No installation, activation, project mutation or user-supplied URL.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import {isAbsolute,join,resolve} from 'node:path';
import {packInbox,privateDirectory,supportedHost,verifiedTree} from '../../providers/engine-packs';
import {compilerPack,presetsPack} from '../../providers/bloodshot-packs';
import {requireSpace} from '../../providers/engine-worker';

const workspace=process.argv[2];
if(!workspace||!isAbsolute(workspace)||!supportedHost())throw Error('Supply an existing absolute Mac workspace path.');
const data=join(workspace,'data');
if(await fs.realpath(data)!==data||!(await fs.lstat(data)).isDirectory())throw Error('Invalid workspace.');
const inbox=packInbox(data);
const pending=[];
for(const pack of [presetsPack,compilerPack]){
  const source=resolve('build/ProductionEngines',pack.folder),destination=join(inbox,pack.folder);
  await verifiedTree(source,pack);
  const exists=await fs.lstat(inbox).catch(e=>{if(e.code!=='ENOENT')throw e;return undefined;});
  if(exists&&!exists.isDirectory())throw Error('Invalid inbox.');
  if(exists&&await fs.lstat(destination).catch(e=>{if(e.code!=='ENOENT')throw e;})){
    await verifiedTree(destination,pack);
    console.log('Already present and verified',pack.folder);
  }else pending.push({pack,source,destination});
}
if(pending.length){
  await requireSpace(data,pending.reduce((n,item)=>n+item.pack.bytes,0));
  await privateDirectory(inbox);
  const stage=await fs.mkdtemp(join(inbox,'.approved-'));
  try{
    for(const {pack,source} of pending){
      const copy=join(stage,pack.folder);
      await fs.cp(source,copy,{recursive:true,mode:constants.COPYFILE_FICLONE,force:false,errorOnExist:true});
      await verifiedTree(copy,pack);
    }
    for(const {pack,destination} of pending){
      if(await fs.lstat(destination).catch(e=>{if(e.code!=='ENOENT')throw e;}))throw Error('Inbox changed during staging.');
      await fs.rename(join(stage,pack.folder),destination);
      console.log('Verified and staged',pack.folder,pack.bytes);
    }
  }finally{await fs.rm(stage,{recursive:true,force:true,maxRetries:3});}
}
