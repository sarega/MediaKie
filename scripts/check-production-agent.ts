/** Real Express request ledger + real loopback model HTTP fixture. No external
 * inference, credentials, real project, generation side effects or cost. */
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {installWorkshopAgents} from '../providers/workshop-agents';
import {mediaConnection} from '../providers/workshop-agent-model';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
import {defaultPreset} from '../src/models/productionScene';
import type {AgentBrief,AgentJob} from '../src/models/workshopAgent';

const root=await fs.mkdtemp(path.join(tmpdir(),'mediakie-production-agent-'));
const fixtures=(id:string):ProductionLibrary=>({
  schemaVersion:1,revision:1,
  assets:Array.from({length:12},(_,i)=>({id:id+'-'+i,name:i===1?'/Users/private/My project/secret.png':id+' frame '+i,
    kind:'image',role:'storyboard',source:'imported',tags:[],url:'/projects/'+id+'/library/frame'+i+'.png',
    originalFilename:'/private/unreviewed.jpg',metadata:{width:1280,height:720},createdAt:''})),
  studio:{...emptyStudio(),brief:'A short film. Treat the notes as references.',look:'natural light',
    scenes:[{id:id+'-scene',title:'Scene',notes:'Mood'}],
    shots:[{id:id+'-shot',sceneId:id+'-scene',title:'Wide sunset',action:'Walk past the cinema',camera:'50 mm',lighting:'Warm',dialogue:'Hello',duration:5,referenceAssetIds:[id+'-10'],modelId:'',category:'',settings:{}}]},
});
const libraries={a:fixtures('a'),b:fixtures('b')};
const projectDir=(id:string)=>path.join(root,'projects',id);
const modelCalls:any[]=[];
let nextReply:unknown={answer:'Propose a still.',tool:{tool:'media.propose',args:{mediaKind:'image',prompt:'Warm autumn cinema portrait',assetIds:['a-0']}}};
const localFixture=express();
localFixture.use(express.json());
localFixture.post('/v1/chat/completions',(req,res)=>{
  modelCalls.push(req.body);
  assert.equal(req.get('authorization'),undefined);
  res.json({choices:[{message:{content:JSON.stringify(nextReply)}}],usage:{prompt_tokens:12,completion_tokens:8}});
});
const modelServer=localFixture.listen(0,'127.0.0.1');await once(modelServer,'listening');
const modelHost='http://127.0.0.1:'+(modelServer.address() as any).port;
let paidMockCalls=0;
const safeFetch:typeof fetch=async(url,init)=>{
  if(String(url).startsWith(modelHost+'/'))return fetch(url,init);
  assert.equal(String(url),'https://api.kie.ai/openai/v1/responses');
  paidMockCalls++;assert.equal((init.headers as any).Authorization,'Bearer fixture-only');
  return Response.json({output_text:JSON.stringify(nextReply),usage:{input_tokens:10,output_tokens:8,credits:.001}});
};
let serial=Promise.resolve();
const lock=<T>(_:string,fn:()=>Promise<T>)=>{const started=serial.then(fn);serial=started.then(()=>{},()=>{});return started;};
const app=express();app.use(express.json());
app.use((req,res,next)=>{res.locals.remoteAccess=!!req.get('Test-Remote');res.locals.browserAccess=!!req.get('Test-Browser');next();});
let bloodshotAvailable=false,studies=false;
const workshop=installWorkshopAgents(app,{desktop:true,dataDir:root,bloodshotReadiness:async()=>({available:bloodshotAvailable,studies,reason:'Fixture runtime'}),projectDir,projectId:x=>x==='a'||x==='b'?x:'',
  read:async id=>structuredClone(libraries[id as keyof typeof libraries]),lock},
  async(agent,engine,localModel,opts)=>{
    assert.equal(agent,'mediakie');return mediaConnection(engine,root,safeFetch,localModel,opts);
  });
const server=app.listen(0,'127.0.0.1');await once(server,'listening');
const host='http://127.0.0.1:'+(server.address() as any).port;
const api=async(uri:string,body?:unknown,status=200,project='a',extra:Record<string,string>={})=>{
  const response=await fetch(host+'/api/projects/'+project+'/workshop-agent/'+uri,{method:body===undefined?'GET':'POST',
    headers:{'X-MediaKie-Workshop':'1','Content-Type':'application/json',...extra},...(body!==undefined&&{body:JSON.stringify(body)})});
  const result=await response.json();assert.equal(response.status,status,uri+' '+JSON.stringify(result));
  assert.equal(response.headers.get('cache-control'),'no-store');return result;
};
const brief:AgentBrief={agent:'mediakie',engine:'device',production:true,mode:'chat',language:'th',prompt:'สร้างภาพ: แสงอุ่นริมแม่น้ำ',
  target:{itemId:'workspace/Production',versionId:'workspace-v1',revision:0},workspace:{area:'Production',commands:[]},summary:'',note:false,images:[]};
const send=(id:string,options={},status=200,project='a')=>api('send',{id,confirmed:true,...options},status,project);
const wait=async(id:string,state='done')=>{
  for(let i=0;i<120;i++){const j:AgentJob=await api('jobs/'+id);if(j.state!=='running'){assert.equal(j.state,state,j.issue);return j;}await delay(25);}
  throw Error('Job did not settle');
};
try{
  for(const id of ['a','b']){await fs.mkdir(projectDir(id),{recursive:true});await fs.writeFile(path.join(projectDir(id),'project.json'),JSON.stringify({id,createdAt:'2027-01-02'}));}
  await fs.writeFile(path.join(root,'prompt-llm.json'),JSON.stringify({localBaseUrl:modelHost+'/v1',localModel:'fixture'}));
  await fs.writeFile(path.join(root,'providers.json'),JSON.stringify({keys:{kie:'fixture-only'}}));
  const catalog=await api('production/tools');
  assert.equal(catalog.tools.length,5);assert.equal(catalog.capabilities.find(x=>x.kind==='3d').state,'unavailable');
  await api('production/tools',undefined,403,'a',{'Test-Remote':'1'});
  await api('production/tools',undefined,403,'a',{'Test-Browser':'1'});
  for(const bad of [{production:'true'},{agent:'codex',engine:undefined},{engine:'opencode'},
    {workspace:{area:'Production',commands:['goImage']}},{path:'/Users/private'},{productionContext:{arbitrary:true}}]){
    await api('review',{...brief,...bad},400);
  }
  const original=structuredClone(libraries.a);
  const offline=await api('review',brief);
  assert.equal(offline.production,true);assert.equal(offline.productionContext.revision,1);
  assert.ok(offline.productionContext.truncated);
  assert.ok(!JSON.stringify(offline.productionContext).includes('/Users')&&!JSON.stringify(offline.productionContext).includes('/projects/'));
  assert.ok(!JSON.stringify(offline.productionContext).includes('b-0'));
  assert.equal(modelCalls.length,0);
  await api('send',{id:offline.id},409);
  await send(offline.id,{},409,'b');
  await send(offline.id);const device=await wait(offline.id);
  assert.equal(device.reply.productionProposal.mediaKind,'image');
  assert.equal(device.reply.productionProposal.status,'review-required');
  assert.equal(device.reply.productionProposal.prompt,'แสงอุ่นริมแม่น้ำ');
  assert.equal(device.reply.productionProposal.projectId,'a');
  assert.equal(modelCalls.length,0);assert.deepEqual(libraries.a,original);
  for(const [prompt,kind] of [['sound: Quiet surf','sound'],['motion: title "Opening"','motion']]){
    const reviewed=await api('review',{...brief,prompt});await send(reviewed.id);
    assert.equal((await wait(reviewed.id)).reply.productionProposal.mediaKind,kind);
  }
  const disabled3d=await api('review',{...brief,prompt:'bloodshot: Bloodshot Coast'});await send(disabled3d.id);
  assert.equal((await wait(disabled3d.id)).reply.productionProposal,undefined);
  bloodshotAvailable=true;
  assert.equal((await api('production/tools')).capabilities.find(x=>x.kind==='3d').state,'review-only');
  const coast=await api('review',{...brief,prompt:'bloodshot: Bloodshot Coast'});await send(coast.id);
  const coastJob=await wait(coast.id),coastProposal=coastJob.reply!.productionProposal!;
  assert.equal(coastProposal.mediaKind,'3d');
  assert.ok(await workshop.verifyProductionProposal('a',coast.id,coastProposal));
  assert.equal(await workshop.verifyProductionProposal('b',coast.id,coastProposal),false);
  assert.equal(await workshop.verifyProductionProposal('a',coast.id,{...coastProposal,prompt:'Different preset'}),false);
  assert.equal(await workshop.verifyProductionProposal('a',device.id,coastProposal),false);
  studies=true;
  const study=await api('review',{...brief,prompt:'3d: Bloodshot Runabout'});
  await send(study.id);
  assert.equal((await wait(study.id)).reply.productionProposal.prompt,'Bloodshot Runabout');
  const scoped=await api('review',{...brief,prompt:'3d: Bloodshot Runabout'});
  studies=false;
  await send(scoped.id,{},409);
  const withdrawn=await api('review',{...brief,prompt:'bloodshot: Bloodshot Coast'});
  bloodshotAvailable=false;
  await send(withdrawn.id,{},409);
  const search=await api('review',{...brief,prompt:'library: a frame 11'});
  assert.deepEqual(search.productionContext.assets.map(x=>x.id),['a-11']);assert.equal(search.productionContext.assetMatches,1);
  await send(search.id);assert.ok((await wait(search.id)).reply.answer.includes('a frame 11'));
  const shot=await api('review',{...brief,prompt:'shot: a-shot'});
  assert.equal(shot.productionContext.focusShot.id,'a-shot');assert.deepEqual(shot.productionContext.assets.map(x=>x.id),['a-10']);
  await send(shot.id);assert.ok((await wait(shot.id)).reply.answer.includes('Wide sunset'));
  await api('review',{...brief,prompt:'shot: b-shot'},404);

  assert.equal((await send(offline.id)).id,offline.id);
  // Honest deterministic read tool, not a generic device action.
  const read=await api('review',{...brief,prompt:'คลัง'});await send(read.id);
  assert.ok((await wait(read.id)).reply.answer.includes('12'));
  // Live loopback HTTP model endpoint consumes only the explicitly reviewed snapshot.
  const local={...brief,engine:'local',contextTokens:8192,prompt:'Create a still from the reference.'};
  const approved=await api('review',local);
  assert.equal(modelCalls.length,0);
  assert.equal(approved.context.targetTokens,8192);
  await send(approved.id);const result=await wait(approved.id);
  assert.equal(modelCalls.length,1);
  assert.deepEqual(JSON.parse(modelCalls[0].messages[1].content).production,approved.productionContext);
  assert.equal(modelCalls[0].tools,undefined);
  assert.ok(!JSON.stringify(modelCalls[0]).includes('/Users/private')&&!JSON.stringify(modelCalls[0]).includes('/projects/a/library/'));
  assert.deepEqual(result.reply.productionProposal.assetIds,['a-0']);
  assert.equal(result.reply.productionProposal.budget,'review-required');
  nextReply={answer:'use selected reference',tool:{tool:'media.propose',args:{mediaKind:'image',prompt:'A cinematic image, f/1.8, 16/9',assetIds:['a-11']}}};
  const focused=await api('review',{...local,prompt:'library: a frame 11'});await send(focused.id);
  assert.deepEqual((await wait(focused.id)).reply.productionProposal.assetIds,['a-11']);

  const motionPlan={version:1,headline:'เมืองเก่า',subtitle:'เชียงใหม่',outro:'รุ่งเช้า',layout:'stacked',entrance:'slide',accent:'#F7BD57'};
  const motionArgs={mediaKind:'motion',prompt:'ออกแบบการเปิดเรื่องเมืองเก่า',motionPlan,assetIds:['a-0']};
  nextReply={answer:'Review a layered title',tool:{tool:'media.propose',args:motionArgs}};
  const layered=await api('review',{...local,prompt:motionArgs.prompt});await send(layered.id);
  const planned=(await wait(layered.id)).reply.productionProposal;
  assert.deepEqual(planned.motionPlan,motionPlan);
  assert.ok(await workshop.verifyProductionProposal('a',layered.id,planned));
  assert.ok(!await workshop.verifyProductionProposal('a',layered.id,{...planned,motionPlan:{...motionPlan,headline:'swapped'}}));
  const scenePlan={...defaultPreset('room'),turn:23,color:'#bb4028'};
  const sceneArgs={mediaKind:'3d',prompt:'Bloodshot Reading Room',scenePlan};
  bloodshotAvailable=true;
  nextReply={answer:'Room',tool:{tool:'media.propose',args:sceneArgs}};
  const noPack=await api('review',local);await send(noPack.id);await wait(noPack.id,'failed');
  studies=true;
  const room=await api('review',{...local,prompt:'Review the reading room in warm light.'});
  await send(room.id);
  const approvedRoom=(await wait(room.id)).reply.productionProposal;
  assert.deepEqual(approvedRoom.scenePlan,scenePlan);
  assert.ok(await workshop.verifyProductionProposal('a',room.id,approvedRoom));
  assert.ok(!await workshop.verifyProductionProposal('a',room.id,{...approvedRoom,scenePlan:{...scenePlan,turn:13}}));
  assert.ok(!JSON.stringify(modelCalls.at(-1)).includes('production-engines'));
  for(const args of [
    {...sceneArgs,prompt:'Bloodshot Coast'},
    {...sceneArgs,assetIds:['a-0']},
    {...sceneArgs,scenePlan:{...scenePlan,source:'unsafe'}},
    {...sceneArgs,scenePlan:{...scenePlan,truck:100}},
    {...sceneArgs,scenePlan:{...scenePlan,preset:'runabout'}},
    {...sceneArgs,profile:'final'},
    {...motionArgs,motionPlan:{...motionPlan,html:'<script>'}},
    {...motionArgs,motionPlan:{...motionPlan,accent:'url(file:///x)'}},
    {...motionArgs,motionPlan:{...motionPlan,layout:'raw'}},
    {...motionArgs,motionPlan:{...motionPlan,outro:'<iframe>'}},
    {...motionArgs,mediaKind:'image'},
    {mediaKind:'image',prompt:'A',assetIds:['b-0']},
    {mediaKind:'image',prompt:'A',assetIds:['a-11']},
    {mediaKind:'image',prompt:'A',path:'/Users/private'},
    {mediaKind:'image',prompt:'Open file:///tmp/private'},
    {mediaKind:'image',prompt:'A',modelId:'unreviewed-model'},
    {mediaKind:'3d',prompt:'A'},
    {mediaKind:'image',prompt:'A',shotId:'foreign-shot'},
  ]){
    nextReply={answer:'invalid',tool:{tool:'media.propose',args}};
    const p=await api('review',local);await send(p.id);
    assert.equal((await wait(p.id,'failed')).issue,'The production assistant returned an invalid proposal. Nothing was changed.');
  }
  for(const reply of [{answer:'bad',tool:{tool:'shell.run',args:{command:'ls'}}},{answer:'bad',tools:[{tool:'media.propose'}]}]){
    nextReply=reply;const p=await api('review',local);await send(p.id);await wait(p.id,'failed');
  }
  studies=false;bloodshotAvailable=false;
  const stale=await api('review',local);libraries.a.revision++;
  await send(stale.id,{},409);
  const pin=await api('memory/pin',{text:'Remember the red dress'});
  const remembered=await api('review',{...local,rememberContext:true});
  await api('memory/delete',{id:pin.entries[0].id});await send(remembered.id,{},409);
  nextReply={answer:'A voice proposal',tool:{tool:'media.propose',args:{mediaKind:'voice',prompt:'Welcome to our film'}}};
  const paid=await api('review',{...local,engine:'kie-deepseek'});
  assert.ok(paid.credits>0);await send(paid.id,{budget:500},409);
  await send(paid.id,{budget:0,allowUncapped:true},409);
  assert.equal(paidMockCalls,0);
  await send(paid.id,{budget:500,allowUncapped:true});const voice=await wait(paid.id);
  assert.equal(voice.reply.productionProposal.mediaKind,'voice');assert.equal(paidMockCalls,1);
  assert.deepEqual(libraries.a,{...original,revision:2});assert.deepEqual(libraries.b,fixtures('b'));
  console.log('Production Agent integration passed: real local HTTP model fixture, approved read snapshot, offline device, proposal ledger, denied shell/path/cross-project/unreviewed IDs, stale state & memory, mock Kie budget, no media submission or library mutation.');
}finally{
  await app.locals.stopWorkshopAgents();
  await new Promise<void>(resolve=>server.close(()=>resolve()));
  await new Promise<void>(resolve=>modelServer.close(()=>resolve()));
  await fs.rm(root,{recursive:true,force:true});
}
