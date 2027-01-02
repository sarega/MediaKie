import {codexConsent} from '../src/components/workshop/codexSend';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ConnectionInfo,ReviewAgentSend} from '../src/components/workshop/AgentReview';
import {AgentControls,emptyAgentControls,modelOptions,readAgentFiles,runOptions,supportedContextTargets,validContextChoice} from '../src/components/workshop/AgentControls';
import {TrustedLocalSettings,trustedLocalRequest,canToggleTrustedLocal,loadTrustedLocal,updateTrustedLocal} from '../src/components/workshop/TrustedLocalSettings';
import {MAX_AGENT_FILES,MAX_AGENT_FILE_TEXT,type AgentStatus,type AgentReview} from '../src/models/workshopAgent';

const empty=emptyAgentControls();
assert.deepEqual(modelOptions(empty),{});
assert.deepEqual(runOptions(empty),{});
assert.deepEqual(modelOptions({...empty,model:'provider/model',effort:'high'}),{model:'provider/model',effort:'high'});
assert.deepEqual(runOptions({...empty,contextTokens:4096,rememberContext:true}),{contextTokens:4096,rememberContext:true});
const first=await readAgentFiles([new File(['ข้อความ'], 'article.MD'),new File(['{"a":1}'],'data.json')],[]);
assert.deepEqual(first,[
  {name:'article.MD',mime:'text/markdown',text:'ข้อความ'},
  {name:'data.json',mime:'application/json',text:'{"a":1}'},
]);
assert.deepEqual(runOptions({...empty,attachments:first}),{attachments:first});
assert.equal(empty.attachments.length,0);
await assert.rejects(readAgentFiles([new File(['abc'],'photo.png')],[]));
await assert.rejects(readAgentFiles([new File(['abc'],'bad.constructor')],[]));
await assert.rejects(readAgentFiles([new File([new Uint8Array([0xff,0xfe])],'broken.txt')],[]));
await assert.rejects(readAgentFiles([new File(['a\u0000b'],'binary.txt')],[]));
await assert.rejects(readAgentFiles([new File(['    '],'empty.txt')],[]));
await assert.rejects(readAgentFiles([new File(['abc'],'x'.repeat(181)+'.txt')],[]));
await assert.rejects(readAgentFiles(Array.from({length:MAX_AGENT_FILES+1},(_,i)=>new File(['a'],i+'.txt')),[]));
const max=await readAgentFiles([new File(['a'.repeat(MAX_AGENT_FILE_TEXT)],'big.txt')],[]);
await assert.rejects(readAgentFiles([new File(['b'],'extra.txt')],max));
assert.equal(max.length,1);
const status:AgentStatus={agent:'mediakie',engine:'kie-deepseek',model:'Test',destination:'Test',installed:true,connected:true,compatible:true,images:false,billing:'free',contextTokens:12000,outputCapEnforced:false};
assert.deepEqual(supportedContextTargets(status),[4096,8192]);
assert.equal(validContextChoice({...empty,contextTokens:16384},status),false);
assert.equal(validContextChoice({...empty,contextTokens:4096},status),true);
const plan:AgentReview={id:'review',projectId:'project',itemId:'item',versionId:'version',number:0,revision:0,status,mode:'chat',prompt:'test',summary:'',note:'',sent:[],expiresAt:Date.now()+1000,reserved:0};
const cli:AgentStatus={...status,agent:'codex',billing:'account',outputCapEnforced:undefined,globalInstructions:true};
const plain={...plan,status:cli};
assert.deepEqual(codexConsent(cli,plain),{allowAccount:true,includeGlobal:true});
for(const extra of [{credits:1},{production:true},{rememberContext:true},{attachments:first},{summary:'project data'},
  {expiresAt:0},{status:{...cli,globalInstructions:false}},{status:{...cli,outputCapEnforced:false}}]){
  assert.equal(codexConsent(cli,{...plain,...extra}),undefined);
}
const review=(p:AgentReview)=>renderToStaticMarkup(React.createElement(ReviewAgentSend,{plan:p,images:[],assets:[],name:'Test',sending:false,stale:false,onBack:()=>{},onSend:()=>{}}));
const uncapped=review(plan);
assert.match(uncapped,/data-testid="agent-allow-uncapped"/);
assert.match(uncapped,/<button[^>]*disabled=""[^>]*data-testid="agent-send"/);
const capped=review({...plan,status:{...status,outputCapEnforced:true}});
assert.doesNotMatch(capped,/data-testid="agent-allow-uncapped"/);
assert.doesNotMatch(capped,/<button[^>]*disabled=""[^>]*data-testid="agent-send"/);
// A permission change is separate from inference: enabling requires explicit confirmation.
assert.throws(()=>trustedLocalRequest(true),/Confirm the Trusted Local risks/);
assert.deepEqual(trustedLocalRequest(true,true),{enabled:true,confirmed:true});
assert.deepEqual(trustedLocalRequest(false),{enabled:false});
assert.equal(canToggleTrustedLocal(undefined,false,true),false);
assert.equal(canToggleTrustedLocal({enabled:false,available:false},false,false),true);
assert.equal(canToggleTrustedLocal({enabled:false,available:true},true,true),false);
assert.equal(canToggleTrustedLocal({enabled:true,available:false},true,true),true);
assert.equal(canToggleTrustedLocal({enabled:true,available:false},true,false),false);
// Exercise the project's local settings endpoint with a mocked transport: never a live model call.
{
  const oldFetch=globalThis.fetch;
  const calls:{path:string;method?:string;body?:unknown;localHeader:string|null}[]=[];
  globalThis.fetch=async(path,init)=>{
    const body=init?.body?JSON.parse(String(init.body)):undefined;
    calls.push({path:String(path),method:init?.method,body,localHeader:new Headers(init?.headers).get('X-MediaKie-Workshop')});
    return Response.json({enabled:body?.enabled===true,available:false});
  };
  try{
    assert.deepEqual(await loadTrustedLocal('project A'),{enabled:false,available:false});
    assert.throws(()=>updateTrustedLocal('project A',true));
    assert.equal(calls.length,1);
    assert.deepEqual(await updateTrustedLocal('project A',true,true),{enabled:true,available:false});
    assert.deepEqual(await updateTrustedLocal('project A',false),{enabled:false,available:false});
    const endpoint='/api/projects/project%20A/workshop-agent/runtime/trusted';
    assert.deepEqual(calls,[
      {path:endpoint,method:'GET',body:undefined,localHeader:'1'},
      {path:endpoint,method:'POST',body:{enabled:true,confirmed:true},localHeader:'1'},
      {path:endpoint,method:'POST',body:{enabled:false},localHeader:'1'},
    ]);
  }finally{globalThis.fetch=oldFetch;}
}
assert.equal(canToggleTrustedLocal({enabled:false,available:false,issue:'Trusted Local settings could not be verified. Reset permission in the local app.'},false,true),false);
const trustedInitial=renderToStaticMarkup(React.createElement(TrustedLocalSettings,{projectId:'project',disabled:false,onBusy:()=>{}}));
assert.match(trustedInitial,/role="switch" aria-label="Trusted Local \(experimental\)" aria-checked="false" disabled=""/);
assert.match(trustedInitial,/without an OS sandbox/);
assert.doesNotMatch(trustedInitial,/data-testid="agent-trusted-local-accept"/);
const controls=(openCode:boolean)=>renderToStaticMarkup(React.createElement(AgentControls,{
  projectId:'project',status,value:empty,change:()=>{},disabled:false,onReading:()=>{},openCode,
}));
assert.match(controls(true),/data-testid="agent-trusted-local"/);
assert.doesNotMatch(controls(false),/data-testid="agent-trusted-local"/);
const trustedStatus:AgentStatus={...status,engine:'opencode',trustedLocal:true};
const connection=(status:AgentStatus)=>renderToStaticMarkup(React.createElement(ConnectionInfo,{status,refresh:()=>{}}));
assert.match(connection(trustedStatus),/data-trusted-local="true"/);
assert.match(connection(trustedStatus),/Trusted Local selected \(no OS sandbox\)/);
assert.doesNotMatch(connection(status),/Trusted Local selected/);
const trustedReview=review({...plan,status:trustedStatus});
assert.match(trustedReview,/Trusted Local has no OS sandbox/);
assert.doesNotMatch(trustedReview,/other project files stay private/);
assert.match(trustedReview,/data-testid="agent-allow-uncapped"/);
assert.match(trustedReview,/<button[^>]*disabled=""[^>]*data-testid="agent-send"/);
console.log('Agent controls: Trusted Local default-off, explicit consent, route-specific visibility, review disclosure, context, reasoning, uncapped output consent, and bounded UTF-8 attachments passed.');
