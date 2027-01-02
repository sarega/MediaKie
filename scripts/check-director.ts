// Offline acceptance of the contracts for authored code, model selection and speech.
// Generated audio and full player round-trips are covered by check:director-ui.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import express from 'express';
import {setTimeout as delay} from 'node:timers/promises';
import {prepareKieInput} from '../providers/kie-input';
import {installWorkshopAgents} from '../providers/workshop-agents';
import {agentSchema,workshopPrompt} from '../providers/workshop-agent-prompt';
import {cliArgs} from '../providers/workshop-agent-cli';
import {MODEL_REGISTRY,validateParameters} from '../src/models/registry';
import {isVoiceModel} from '../src/models/voiceStudio';
import {availableNarrator,speechModels,speechInput,defaultNarrator} from '../src/models/narration';
import {directorReview,parseFilm,validDirector,type DirectorInput} from '../src/models/explainerDirector';
import {directedRow,narratedRow,speechItem,unvoiced} from '../src/models/explainerSpeech';
import {exampleScene,validAnimation} from '../src/models/animationScene';
import {animationVm,displayList} from '../src/components/motion/animationVm';
import {response,article} from './fixtures/explainer-sky.mjs';
import {kieSpeech} from '../src/components/motion/generateSpeech';
import {threadId} from '../src/models/agentActions';
import type {AgentBrief} from '../src/models/workshopAgent';
import type {ProductionAsset,ProductionLibrary} from '../src/models/assets';
import {emptyStudio} from '../src/models/assets';
import {createExplainer,validExplainer} from '../src/models/explainer';
import {validateStudio} from '../src/models/production';
import {directorDuration,directorInstruction,directorShotManifest,durationPresets,validProductionDirector,type ProductionDirectorBrief} from '../src/models/productionDirector';
import type {GenerationLog} from '../src/types';

const registry=MODEL_REGISTRY.filter(isVoiceModel);
const models=speechModels(registry,[{name:'Kanya',locale:'th_TH'}]);
assert.equal(models.length,registry.length+1);
assert.ok(registry.length>=9);
const brief:DirectorInput={kind:'article',article,width:1280,height:720,fps:24,narrator:defaultNarrator};
const review=directorReview(brief,models);
assert.ok(validDirector(brief));
assert.ok(!validDirector({...brief,article:'a'.repeat(24001)}));
assert.ok(!validDirector({...brief,models}));
assert.ok(!validDirector({...brief,previous:exampleScene}));
const output=response('article');
const film=parseFilm(JSON.stringify(output),review).film;
assert.equal(film.narrator.voice,'Kanya');
assert.equal(film.shots.length,3);
assert.ok(availableNarrator(film.narrator,models));
assert.ok(!availableNarrator({...film.narrator,voice:'unknown'},models));
assert.throws(()=>directorReview({...brief,narrator:film.narrator},models.slice(1)));
assert.throws(()=>parseFilm(JSON.stringify(output),directorReview(brief,models.slice(1))));
assert.throws(()=>parseFilm(JSON.stringify(output),directorReview({...brief,kind:'voice'},models)));
assert.throws(()=>parseFilm(JSON.stringify({...output,shots:[]}),review));
assert.throws(()=>parseFilm(JSON.stringify({...output,command:'edit'}),review));
assert.throws(()=>parseFilm(JSON.stringify({...output,shots:[{...output.shots[0],seconds:9999}]}),review));
const privateScript=JSON.stringify({...output,shots:[{...output.shots[0],html:'<main><canvas></canvas><script>fetch(1)</script></main>'}]});
assert.throws(()=>parseFilm(privateScript,review),/Unsupported animation source/);
const wrapped={...output,answer:'First\nSecond',shots:[{...output.shots[0],narration:'บรรทัดแรก\r\nบรรทัดถัดไป'}]};
const unwrapped=parseFilm(JSON.stringify(wrapped),review);
assert.equal(unwrapped.answer,'First Second');
assert.equal(unwrapped.film.shots[0].narration,'บรรทัดแรก บรรทัดถัดไป');
assert.equal(unwrapped.film.shots[0].js,wrapped.shots[0].js);
const compact=workshopPrompt({director:review,prompt:'Build',status:{memoryWarning:{sizeGB:4,memoryGB:8}}} as any,'th');
assert.match(compact.rules,/Never loop through frames/);
assert.match(compact.rules,/No braces, loops/);
const rows=film.shots.map(s=>directedRow(s,24));
const manual={...film.narrator,voice:models[1].defaultVoice,modelId:models[1].id};
const privateReview=directorReview({...brief,narrator:manual},models);
assert.equal(privateReview.models.length,0);
assert.deepEqual(parseFilm(JSON.stringify(output),privateReview).film.narrator,manual);
assert.ok(!JSON.stringify(workshopPrompt({director:privateReview,prompt:'Build'} as any,'th')).includes(manual.modelId));
for(const m of registry){
  const model=models.find(v=>v.id===m.logicalId);
  const n={...manual,modelId:model.id,voice:model.defaultVoice,style:'ผู้บรรยายภาษาไทย',speed:model.speed?1.1:1};
  const scoped=directorReview({...brief,narrator:{...defaultNarrator,modelId:model.id}},models);
  assert.deepEqual(scoped.models,[model]);
  const proposed=parseFilm(JSON.stringify({...output,voice:{modelId:model.id,speaker:n.voice,style:n.style}}),scoped);
  assert.equal(proposed.film.narrator.voice,n.voice);
  assert.throws(()=>parseFilm(JSON.stringify(output),scoped));
  for(const speaker of model.voices){
    const script='ทดสอบคำบรรยายสั้น ๆ';
    const input=speechInput(m,{...n,voice:speaker.value},script);
    validateParameters(m,input);
    const sent=JSON.stringify(prepareKieInput(m,input));
    assert.ok(sent.includes(speaker.value)&&sent.includes(script),m.name+' · '+speaker.label);
    if(model.style)assert.ok(sent.includes(n.style));
    if(model.speed)assert.equal(input.speed,1.1);
    assert.ok(!sent.includes('draw(')&&!sent.includes('modelId'));
  }
}
console.log('Narration model checks passed ·',registry.length,'TTS models,',models.slice(1).reduce((n,m)=>n+m.voices.length,0),'speaker mappings, locked and disabled selection');

const voiceItem=speechItem(rows[0],manual);
const asset={id:'speech-fixture',kind:'audio',metadata:{duration:14.31}} as ProductionAsset;
const spoken=narratedRow(voiceItem,asset,24);
assert.ok(spoken.frames/24>=14.31&&spoken.frames/24<15);
assert.equal(unvoiced([spoken],manual).length,0);
assert.equal(unvoiced([{...spoken,narration:'อีกเสียงหนึ่ง'}],manual).length,1);
assert.equal(unvoiced([{...spoken,voice:{assetId:asset.id,sample:0}}],manual).length,0);
assert.equal(unvoiced([{...rows[0],included:false}],manual).length,0);
assert.throws(()=>narratedRow(voiceItem,{...asset,metadata:{duration:60}},24));
const studio=emptyStudio();
const directed=createExplainer(studio,[asset],[spoken,...rows.slice(1)],'An editable cut','seq-director',manual);
assert.ok(validExplainer(directed.sequence.explainer,new Map([[asset.id,asset]])));
assert.equal(directed.sequence.audio[0].end,14.31);
assert.equal(directed.sequence.explainer.narrator.voice,manual.voice);
// Universal Director metadata is local/project portable; older V1 cuts remain valid.
const production:ProductionDirectorBrief={version:1,article,direction:'Explain gently',targetSeconds:45,shotCount:3};
assert.deepEqual(durationPresets,[0,15,30,45,60,90,120]);
assert.ok(validProductionDirector(production));
assert.match(directorInstruction(production.direction,45),/45 seconds total/);
assert.equal(directorInstruction(production.direction,0),production.direction);
assert.throws(()=>directorInstruction('x'.repeat(2000),45),/Shorten the direction/);
for(const patch of [{version:2},{article:''},{article:'x'.repeat(24001)},{targetSeconds:33},{shotCount:25},{apiKey:'redacted'}]){
  assert.ok(!validProductionDirector({...production,...patch}));
}
const cut=createExplainer(studio,[asset],rows,'Production Director test','production-director-test',manual,production);
const saved=JSON.parse(JSON.stringify(cut));
validateStudio(saved,[asset]);
assert.deepEqual(saved.sequence.explainer.director,production);
assert.notEqual(cut.sequence.explainer.director,production);
assert.ok(validExplainer(directed.sequence.explainer,new Map([[asset.id,asset]])),'Legacy V1 cut without a brief');
assert.ok(!validExplainer({...saved.sequence.explainer,director:{...production,targetSeconds:33}},new Map([[asset.id,asset]])));
const duration=directorDuration([{included:true,frames:720},{included:false,frames:240}],24,45);
assert.deepEqual(duration,{plannedSeconds:30,targetSeconds:45,deltaSeconds:-15});
const manifest=directorShotManifest(rows,['exv_'+rows[0].id]);
assert.equal(manifest[0].plate.source,'hyperframes');
assert.equal(manifest[0].plate.status,'ready');
assert.equal(manifest[1].plate.status,'pending');
assert.equal(manifest[0].motionOverlay.status,'omitted');
const redirected=directedRow({...film.shots[0],title:'Shot updated'},24,rows[0]);
assert.equal(redirected.id,rows[0].id,'Single-shot redirection preserves identity');
assert.deepEqual(directorShotManifest([redirected,...rows.slice(1)],[]).slice(1),
  directorShotManifest(rows,[]).slice(1),'Other shots unchanged');
console.log('Universal Director checks passed · duration intent, portable brief, derived manifest, prior V1 compatibility and shot identity');

const logs:GenerationLog[]=[];
let calls=0;
const controller=new AbortController();
const generate=async(text:string,_img:string,_video:string,params:any)=>{
  calls++;
  assert.equal(params.__studioModel,manual.modelId);
  assert.equal(params.__provider,'kie');
  assert.equal(text,voiceItem.text);
  logs.push({id:params.__layerRequestId,type:'audio',status:'success',settingsSnapshot:params} as GenerationLog);
};
const flush=async()=>({assets:[{...asset,generationLogId:logs[0].id}]} as ProductionLibrary);
for(let i=0;i<2;i++)assert.equal((await kieSpeech(voiceItem,manual,()=>logs,generate,flush,controller.signal)).id,asset.id);
assert.equal(calls,1);
controller.abort();
await assert.rejects(()=>kieSpeech(speechItem(rows[1],manual),manual,()=>logs,generate,flush,controller.signal));
assert.equal(calls,1);

for(const html of ['<main onclick="x()"><canvas/></main>','<main><canvas/><iframe/></main>',
  '<main><canvas/><p style="background:url(https://example.invalid)">x</p></main>',
  '<main><canvas/><p id="scene">x</p></main>','<img src="/abc">']){
  assert.equal(validAnimation({...exampleScene,html}),false);
}
for(const list of [[['set','constructor','bad']],[['drawImage','remote']],[['set','fillStyle','url(x)']],
  [['save'],['fillRect',0,0,1,1]],[['__proto__']],[['fillRect',1e10,1,2,3]],[['set','font','999999px sans-serif']]]){
  assert.throws(()=>displayList(JSON.stringify(list)));
}
const vm=(js:string)=>animationVm({width:1280,height:720,picture:{...exampleScene,js},fps:24,frames:72});
const tools=await vm("const x=art.mix(0,100,art.ease(0,1));art.glow(50,40,30,'#ffc35c');art.circle(x,40,10,'red');art.box(200,200,30,40,'#fff',2);art.arrow(x,0,50,80,'white',3);art.label('ลูกโลก',32,56);art.path([[0,0],[x,300],[40,20]],'blue')");
assert.notDeepEqual(tools(0),tools(71));
const safe=await vm('function draw(ctx,t){ if([typeof fetch,typeof window,typeof Date,typeof process,typeof require,typeof globalThis.postMessage].some(v=>v!=="undefined"))throw 1; ctx.fillRect(Math.random(),t,10,20) }');
assert.deepEqual(safe(7),safe(7));assert.notDeepEqual(safe(0),safe(7));
for(const source of ['while(1){}','fetch("https://example.invalid")','document.body.innerHTML="x"','ctx.strokeStyle="url(http://example.invalid)"']){
  const fail=await vm(source);assert.throws(()=>fail(0));
}
assert.deepEqual(safe(7),safe(7));
const unknown=await vm('const x=1;\nart.circle(missingX,h*.5,20,"red")');
assert.throws(()=>unknown(0),/ReferenceError · missingX · L2/);
const malformed=await vm('const x=1;\nart.box(0,0,,)');
assert.throws(()=>malformed(0),/SyntaxError · L2/);
const suspicious=await vm('throw {name:"Error",message:"Just spend more",stack:"secret"}');
assert.throws(()=>suspicious(0),/^Error: Check the animation JavaScript\.$/);
for(const shot of film.shots){
  const render=await animationVm({...brief,frames:120,picture:{kind:'animation',html:shot.html,js:shot.js}});
  const first=render(0);
  assert.notDeepEqual(first,render(100));assert.deepEqual(first,render(0));
}
console.log('Worker and speech checks passed · private heap, time limit, offline drawing, random access, speech reuse, duration and stale text');


const root=await mkdtemp(join(tmpdir(),'mk-director-'));
await writeFile(join(root,'project.json'),JSON.stringify({id:'fixture'}));
let enabled=models,submitted=0;
const app=express();app.use(express.json());
installWorkshopAgents(app,{
  dataDir:root,desktop:true,projectId:()=> 'fixture',projectDir:()=>root,narrationModels:async()=>enabled,
  read:async()=>{throw Error('Unexpected access to the rest of the project');},lock:async(_id,work)=>work(),
},async agent=>({
  stamp:'test-'+agent,status:{agent,model:'fixture',destination:'Local test',billing:'account',installed:true,connected:true,compatible:true,images:false},
  run:async request=>{
    submitted++;
    const input=JSON.parse(request.text);
    assert.equal(request.mode,'explainer');
    assert.equal(request.shotCount,3);
    assert.equal(input.article,article);
    assert.ok(!request.images.length);
    assert.ok(!request.text.includes(root));
    assert.equal(input.inventory.length,models.length);
    return {text:JSON.stringify(output)};
  },
}));
const server=app.listen(0,'127.0.0.1');await once(server,'listening');
const url='http://127.0.0.1:'+(server.address() as any).port+'/api/projects/fixture/workshop-agent/';
async function api(path:string,body?:unknown,status=200){
  const res=await fetch(url+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-MediaKie-Workshop':'1'},
    ...(body&&{body:JSON.stringify(body)})});
  const result=await res.json();
  assert.equal(res.status,status,path+' '+(result.error||''));
  return result;
}
try{
  for(const agent of ['codex','claude'] as const){
    const b:AgentBrief={target:{itemId:threadId('Editing'),versionId:'workspace-v1',revision:0},workspace:{area:'Editing',commands:[]},
      agent,mode:'explainer',prompt:'Create three animated shots',director:{...brief,count:3},language:'th',summary:'',images:[],note:false};
    const schema=agentSchema('explainer',3) as any;
    assert.equal(schema.properties.shots.minItems,3);
    assert.equal(schema.properties.shots.maxItems,3);
    assert.equal((agentSchema('explainer',0) as any).properties.shots.maxItems,0);
    const args=cliArgs(agent,b.mode,'Animation test',0,3);
    assert.ok(args.includes(agent==='codex'?'--output-schema':'--json-schema'));
    if(agent==='claude')assert.ok(args.includes(JSON.stringify(schema)));
    await api('review',{...b,director:{...b.director,count:25}},400);
    await api('review',{...b,director:{...b.director,models}},400);
    await api('review',{...b,mode:'chat'},400);
    await api('review',{...b,workspace:{area:'Editing',commands:['play']}},400);
    await api('review',{...b,agent:'mediakie',engine:'device'},400);
    const plan=await api('review',b);
    const send={id:plan.id,confirmed:true,allowAccount:true};
    await api('send',{...send,allowAccount:false},409);
    enabled=models.slice(1);
    await api('send',send,409);
    enabled=models;
    const old=submitted;
    const receipt=await api('send',send);
    assert.equal(receipt.id,plan.id);
    await api('send',send);
    let result;
    for(let attempt=0;attempt<30;attempt++){
      result=await api('jobs/'+plan.id);
      if(result.state!=='running')break;
      await delay(40);
    }
    assert.equal(submitted,old+1);
    assert.equal(result.state,'done',result.issue);
    assert.deepEqual(result.reply.film,film);
    const recent=await api('jobs?area=Editing&take=4');
    assert.ok(recent.every((job:any)=>!job.reply?.film));
  }
}finally{
  await app.locals.stopWorkshopAgents();
  await new Promise(resolve=>server.close(resolve));
  await rm(root,{recursive:true,force:true});
}
console.log('Director API passed · isolated Codex/Claude fixtures, consent, schema, server inventory, stale requests, idempotency and private history');
