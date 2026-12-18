import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import express from 'express';
import {installProviders} from '../providers/service';
import {readSeedGlb,saveSeedArchive,seedJobLog} from '../providers/seed3d-archive';
import {seed3dImageId} from '../src/models/dec17';
import {MODEL_REGISTRY} from '../src/models/registry';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'mediakie-seed3d-test-'));
const originalFetch=globalThis.fetch;
let service:Awaited<ReturnType<typeof installProviders>>|undefined,server:ReturnType<express.Express['listen']>|undefined;
try{
 const json=Buffer.from(JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{}]}));
 const padded=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]),header=Buffer.alloc(20);
 header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(20+padded.length,8);header.writeUInt32LE(padded.length,12);header.writeUInt32LE(0x4e4f534a,16);
 const glb=Buffer.concat([header,padded]);await fs.writeFile(path.join(temp,'model.glb'),glb);
 await promisify(execFile)('zip',['-q','model.zip','model.glb'],{cwd:temp});
 const zip=await fs.readFile(path.join(temp,'model.zip'));
 assert.deepEqual(await readSeedGlb(path.join(temp,'model.zip')),glb);
 await fs.writeFile(path.join(temp,'model.obj'),'o mesh');
 await promisify(execFile)('zip',['-q','obj.zip','model.obj'],{cwd:temp});
 await assert.rejects(readSeedGlb(path.join(temp,'obj.zip')),/GLB preview requires/);
 await fs.writeFile(path.join(temp,'providers.json'),JSON.stringify({keys:{kie:'mock-key'}}));
 let submits=0,polls=0,downloads=0,history:any;
 const logicalModel=MODEL_REGISTRY.find(model=>model.id===seed3dImageId)!.logicalId;
 globalThis.fetch=async (url,options)=>{
  if(String(url).startsWith('http://127.0.0.1:'))return originalFetch(url,options);
  if(String(url)==='https://api.kie.ai/api/v1/jobs/createTask'){
   submits++;const request=JSON.parse(String(options?.body));assert.equal(request.model,seed3dImageId);
   assert.deepEqual(request.input,{front_image_url:'https://fixtures.invalid/front.png',geometry_quality:'medium',texture:true,texture_resolution:'4k',file_format:'glb'});
   return Response.json({code:200,data:{taskId:'fixture-seed-task'}});
  }
  if(String(url)==='https://api.kie.ai/api/v1/jobs/recordInfo?taskId=fixture-seed-task'){
   polls++;return Response.json({code:200,data:{state:'success',taskId:'fixture-seed-task',creditsConsumed:90.72,resultJson:JSON.stringify({resultUrls:['https://fixtures.invalid/model.zip']})}});
  }
  throw Error('Unexpected external request: '+url);
 };
 const hooks={archive:async(job:any)=>saveSeedArchive(job,path.join(temp,'library'),name=>'/library/'+name,async url=>{downloads++;assert.equal(url,'https://fixtures.invalid/model.zip');return zip;}),sync:async(job:any)=>{history=seedJobLog(job,history);}};
 const app=express();app.use(express.json());service=await installProviders(app,temp,async url=>new URL(url),hooks);
 server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server!.once('listening',resolve));
 const base='http://127.0.0.1:'+(server.address() as any).port;
 const get=async(route:string)=>(await fetch(base+route)).json();
 const request={logicalModel,input:{front_image_url:'https://fixtures.invalid/front.png'},projectId:'default',historyId:'seed-attempt',sourceMediaUrls:['/library/front.png'],policy:'manual',provider:'kie'};
 const post=()=>fetch(base+'/api/generation/jobs',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(request)});
 const response=await post();assert.equal(response.status,202);const job=await response.json();
 const duplicate=await (await post()).json();assert.equal(duplicate.id,job.id);
 for(let i=0;i<150&&!(history?.status==='success'&&history.mediaUrl?.startsWith('/library/'));i++)await new Promise(r=>setTimeout(r,100));
 assert.equal(history.status,'success');assert.equal(history.providerTaskId,'fixture-seed-task');assert.equal(history.finalCost.credits,90.72);
 assert.equal(submits,1);assert.ok(polls>=1);assert.equal(downloads,1);
 const saved=(await get('/api/generation/jobs/'+job.id));assert.equal(saved.status,'completed');assert.equal(saved.outputs[0],history.mediaUrl);
 assert.deepEqual(await readSeedGlb(path.join(temp,'library',path.basename(history.mediaUrl))),glb);
 // Restart queue in isolation: no resubmission or redownload, but history is restored.
 service.close();await new Promise<void>(resolve=>server!.close(()=>resolve()));server=undefined;
 history=undefined;const next=express();next.use(express.json());service=await installProviders(next,temp,async url=>new URL(url),hooks);
 for(let i=0;i<20&&!history;i++)await new Promise(r=>setTimeout(r,30));
 assert.equal(history.status,'success');assert.equal(submits,1);assert.equal(downloads,1);
 await assert.rejects(saveSeedArchive({...saved,id:'invalid',outputs:['https://fixtures.invalid/invalid']},path.join(temp,'library'),name=>'/library/'+name,async()=>Buffer.from('not a zip')),/valid ZIP/);
 console.log('Seed3D mock: exact submission, duplicate prevention, local ZIP, GLB extraction, history recovery after restart, credit accounting, and invalid ZIP rejection passed.');
}finally{
 service?.close();if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));
 globalThis.fetch=originalFetch;await fs.rm(temp,{recursive:true,force:true});
}
