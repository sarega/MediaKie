import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import type {Job} from './types';
import type {GenerationLog} from '../src/types';
const run=promisify(execFile);
export const archiveLimit=250*1024*1024;
export const isSeedJob=(job:Job)=>job.mapping?.modelId==='bytedance/seed3d-3-0-image-to-3d'||job.mapping?.modelId==='bytedance/seed3d-3-0-mesh-to-texture';
export function validateSeedZip(buffer:Buffer){
 if(buffer.length<22||buffer.length>archiveLimit||buffer.readUInt32LE(0)!==0x04034b50)throw Error('Kie did not return a valid ZIP archive.');
}
export async function saveSeedArchive(job:Job,dir:string,libraryUrl:(filename:string)=>string,download:(url:string)=>Promise<Buffer>){
 if(!/^[a-zA-Z0-9_-]+$/.test(job.id)||!job.outputs.length)throw Error('Seed3D result has no archive URL.');
 await fs.mkdir(dir,{recursive:true});
 const outputs:string[]=[];
 for(const [i,url] of job.outputs.entries()){
  if(/^\/(?:library\/|projects\/)/.test(url)){outputs.push(url);continue;}
  const filename='seed3d-'+job.id+'-'+i+'.zip',target=path.join(dir,filename);
  const existing=await fs.stat(target).catch(()=>null);
  if(!existing?.isFile()){
   const buffer=await download(url);validateSeedZip(buffer);
   const temp=target+'.tmp';try{await fs.writeFile(temp,buffer);await fs.rename(temp,target);}finally{await fs.rm(temp,{force:true});}
  }
  outputs.push(libraryUrl(filename));
 }
 return outputs;
}
// Only extract the documented exact entry. Never expand paths or write a ZIP tree.
export async function readSeedGlb(zipFile:string){
 const stat=await fs.stat(zipFile);
 if(!stat.isFile()||stat.size>archiveLimit)throw Error('Archive is too large for preview.');
 const listing=await run('unzip',['-Z1',zipFile],{timeout:10000,maxBuffer:1024*1024});
 if(listing.stdout.split(/\r?\n/).filter(n=>n==='model.glb').length!==1)throw Error('GLB preview requires model.glb in the ZIP. Download the original archive for other formats.');
 const {stdout}=await run('unzip',['-p',zipFile,'model.glb'],{encoding:'buffer',timeout:60000,maxBuffer:archiveLimit});
 const data=stdout as Buffer;
 if(data.length<20||data.toString('ascii',0,4)!=='glTF'||data.readUInt32LE(4)!==2||data.readUInt32LE(8)!==data.length)throw Error('The archive contains an invalid GLB.');
 const size=data.readUInt32LE(12);
 if(size>8*1024*1024||20+size>data.length||data.readUInt32LE(16)!==0x4e4f534a)throw Error('Invalid GLB metadata.');
 const document=JSON.parse(data.toString('utf8',20,20+size));
 if([...(document.buffers||[]),...(document.images||[])].some((entry:any)=>entry.uri&&!/^data:/i.test(entry.uri)))throw Error('Preview requires self-contained GLB textures and buffers.');
 return data;
}
export function seedJobLog(job:Job,previous?:GenerationLog):GenerationLog{
 const complete=job.status==='completed'&&!job.archivePending,failed=['failed','canceled','unknown'].includes(job.status);
 const metadata=complete||failed?{completedAt:job.updatedAt,durationMs:Math.max(0,Date.parse(job.updatedAt)-Date.parse(job.createdAt))}:{};
 return {...previous,id:job.historyId||job.id,timestamp:previous?.timestamp||job.createdAt,
  type:'archive',modelId:job.mapping.modelId,modelName:previous?.modelName||(job.mapping.modelId.endsWith('mesh-to-texture')?'Seed3D 3.0 Mesh to Texture':'Seed3D 3.0 Image to 3D'),
  provider:job.provider,prompt:previous?.prompt||job.prompt,logicalModel:job.logicalModel,
  settingsSnapshot:previous?.settingsSnapshot||job.settings,sourceMediaUrls:previous?.sourceMediaUrls||job.sourceMediaUrls,
  generationJobId:job.id,taskId:job.id,providerTaskId:job.taskId||undefined,normalizedStatus:job.archivePending?'saving-archive':job.status,
  status:complete?'success':failed?'failed':'generating',pollingState:complete||failed?undefined:'active',
  estimatedCost:job.estimatedCost,finalCost:job.finalCost,mediaUrl:complete?job.outputs[0]:undefined,mediaUrls:complete?job.outputs:undefined,
  error:failed?job.error:undefined,resultStorageError:job.archiveError,...metadata};
}
