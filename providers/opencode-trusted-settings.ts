// Trusted Local is an explicit app-wide authorization, NOT an OS sandbox.
import { promises as fs, constants } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import {OPENCODE_PIN} from '../src/models/openCodeUpdates';
export const TRUSTED_LOCAL_POLICY='opencode-sdk-'+OPENCODE_PIN+'-trusted-local-v1';
const name='opencode-trusted-local.json';
const corrupt='Trusted Local settings could not be verified. Reset permission in the local app.';
export type TrustedLocalPreference={enabled:boolean;issue?:string};
type RecordV1={version:1;policy:typeof TRUSTED_LOCAL_POLICY;enabled:boolean;changedAt:string};
export async function readTrustedLocal(dataDir:string):Promise<TrustedLocalPreference>{
  let file:Awaited<ReturnType<typeof fs.open>>|undefined;
  try{
    file=await fs.open(path.join(dataDir,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    const s=await file.stat();
    if(!s.isFile()||s.nlink!==1||s.size>4096||(s.mode&0o077)!==0||(process.getuid!==undefined&&s.uid!==process.getuid()))return {enabled:false,issue:corrupt};
    const v=JSON.parse(await file.readFile('utf8')) as RecordV1;
    if(!v||Object.keys(v).sort().join(',')!=='changedAt,enabled,policy,version'||
      v.version!==1||v.policy!==TRUSTED_LOCAL_POLICY||typeof v.enabled!=='boolean'||
      typeof v.changedAt!=='string'||!Number.isFinite(Date.parse(v.changedAt)))return {enabled:false,issue:corrupt};
    return {enabled:v.enabled};
  }catch(e:any){return e.code==='ENOENT'?{enabled:false}:{enabled:false,issue:corrupt};}
  finally{await file?.close().catch(()=>{});}
}
const pending=new Map<string,Promise<unknown>>();
export async function setTrustedLocal(dataDir:string,enabled:boolean,confirmed:boolean):Promise<TrustedLocalPreference>{
  if(typeof enabled!=='boolean'||enabled&&confirmed!==true)throw Object.assign(Error('Confirm the Trusted Local SDK security warning before enabling.'),{status:409});
  const key=path.resolve(dataDir);
  const before=pending.get(key)??Promise.resolve();
  const task=before.catch(()=>{}).then(async()=>{
    await fs.mkdir(dataDir,{recursive:true,mode:0o700});
    const dest=path.join(dataDir,name),tmp=dest+'.'+randomUUID()+'.tmp';
    const record:RecordV1={version:1,policy:TRUSTED_LOCAL_POLICY,enabled,changedAt:new Date().toISOString()};
    try{
      await fs.writeFile(tmp,JSON.stringify(record),{mode:0o600,flag:'wx'});
      await fs.rename(tmp,dest);
      return await readTrustedLocal(dataDir);
    }finally{await fs.unlink(tmp).catch(()=>{});}
  });
  pending.set(key,task);
  try{return await task;}finally{if(pending.get(key)===task)pending.delete(key);}
}
