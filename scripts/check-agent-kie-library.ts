import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import express from 'express';
import {once} from 'node:events';
import {installKieSelection,readKieSelection} from '../providers/kie-agent-library';
import {mediaConnection,estimateAgentCredits} from '../providers/workshop-agent-model';
import {agentCapabilities,KIE_CAPABILITY_CATALOG} from '../src/models/agentCapabilities';
import {kiePlanner,kiePlannerIds} from '../src/models/kieAgentModels';
import {supportsProduction} from '../src/components/workshop/ProductionTools';

const home=await fs.mkdtemp(path.join(os.tmpdir(),'mk-agent-llm-'));
const app=express();
app.use(express.json());
installKieSelection(app,home);
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const url='http://127.0.0.1:'+(server.address() as any).port+'/api/providers/kie/agent-models';
const request=(body?:unknown)=>fetch(url,{method:body?'POST':'GET',headers:{'X-MediaKie-Workshop':'1','Content-Type':'application/json'},body:JSON.stringify(body)});
const message={mode:'chat' as const,instructions:'rules',text:'film',images:[],signal:new AbortController().signal};
try{
  assert.equal((await fetch(url)).status,403);
  assert.equal((await fetch(url,{headers:{'X-MediaKie-Workshop':'1',Origin:'https://example.org'}})).status,403);
  await fs.writeFile(path.join(home,'providers.json'),JSON.stringify({keys:{kie:'test-local'}}));
  const config=JSON.stringify({kieGeminiModel:'gemini-3-8-flash',localApiKey:'private',engine:'local'});
  await fs.writeFile(path.join(home,'prompt-llm.json'),config);
  assert.deepEqual(await (await request()).json(),{revision:0,ids:['deepseek-v4-1-flash','gemini-3-8-flash']});
  const id='claude-opus-5-6';
  for(const bad of [[id,id],['unreviewed'],['https://test.invalid'],[null],['toString']])
    assert.equal((await request({ids:bad,revision:0})).status,400);
  assert.equal((await request({ids:[id],revision:0,path:'bad'})).status,400);
  assert.equal((await request({ids:kiePlannerIds,revision:0})).status,200);
  assert.equal((await request({ids:[],revision:0})).status,409);
  assert.equal((await readKieSelection(home)).ids.length,47);
  assert(supportsProduction('mediakie','kie-library','chat'));
  for(const sample of KIE_CAPABILITY_CATALOG){
    assert.equal(kiePlanner(sample.exampleModel!)?.path,sample.endpoint);
    assert.equal(sample.liveVerified,false);
  }
  let calls=0;
  for(const model of kiePlannerIds){
    const plan=kiePlanner(model)!;
    const connection=await mediaConnection('kie-library',home,async(url,init)=>{
      calls++;
      assert.equal(url,'https://api.kie.ai'+plan.path);
      assert.equal(init.redirect,'error');
      assert.equal(new Headers(init.headers).get('Authorization'),'Bearer test-local');
      const body=JSON.parse(String(init.body));
      assert(!body.tools&&!body.tool_choice);
      assert.match(JSON.stringify(body),/rules/);
      assert.match(JSON.stringify(body),/film/);
      const usage={input_tokens:123,output_tokens:4};
      if(plan.protocol==='gemini'){
        assert(body.contents);return new Response('data: '+JSON.stringify({candidates:[{content:{parts:[{text:'ok'}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:123,candidatesTokenCount:4}})+'\n');
      }
      assert.equal(body.stream,false);
      if(plan.protocol!=='completions')assert.equal(body.model,model);
      if(plan.protocol==='responses'){
        assert(body.input);return Response.json({output:[{type:'message',content:[{type:'output_text',text:'ok'}]}],usage});
      }
      assert(body.messages);
      if(plan.protocol==='messages')return Response.json({stop_reason:'end_turn',content:[{type:'thinking',thinking:'private'},{type:'text',text:'ok'}],usage});
      return Response.json({choices:[{message:{content:'ok'},finish_reason:'stop'}],usage});
    },undefined,{model});
    const capability=agentCapabilities('kie-library',model);
    assert.equal(capability.images,connection.status.images);
    assert.equal(capability.toolCalling,false);
    assert.deepEqual(capability.efforts,connection.status.efforts??['default']);
    assert.equal(connection.status.model,model);
    assert.equal(connection.status.billing,'kie');
    assert.equal(connection.status.outputCapEnforced,false);
    assert.equal(connection.status.issue,undefined);
    assert(estimateAgentCredits({status:connection.status,mode:'chat',sent:[]} as any,'en',{rules:'r',input:'i'})!>0);
    if(!plan.images)await assert.rejects(connection.run({...message,images:['not shared']}),/text only/);
    const result=await connection.run(message);
    assert.deepEqual(result,{text:'ok',usage:{input:123,output:4}});
  }
  assert.equal(calls,47);
  for(const [model,invalid] of [
    [id,{content:[{type:'tool_use'}],stop_reason:'tool_use'}],
    ['gpt-6-3-astra',{output_text:'pretend',output:[{type:'function_call'}]}],
    ['gemini-4-neon-openai',{choices:[{message:{content:'a',tool_calls:[{}]}}]}],
    ['gemini-4-neon',{candidates:[{content:{parts:[{text:'a'},{functionCall:{}}]}}]}]
  ] as const){
    const c=await mediaConnection('kie-library',home,async()=>Response.json(invalid),undefined,{model});
    await assert.rejects(c.run(message));
  }
  const original=await mediaConnection('kie-library',home,fetch,undefined,{model:id});
  assert.equal((await request({ids:[],revision:1})).status,200);
  await assert.rejects(mediaConnection('kie-library',home,fetch,undefined,{model:id}));
  for(const legacy of ['kie-deepseek','kie-gemini'] as const)
    await assert.rejects(mediaConnection(legacy,home,fetch),{status:409});
  assert.equal((await request({ids:[id],revision:2})).status,200);
  const updated=await mediaConnection('kie-library',home,fetch,undefined,{model:id});
  assert.notEqual(updated.stamp,original.stamp);
  assert.equal(await fs.readFile(path.join(home,'prompt-llm.json'),'utf8'),config);
  console.log('PASS 47 allowlisted Kie planners, local selection, review invalidation, budgets, usage, four mock protocols and no tool calls.');
}finally{
  server.close();
  await fs.rm(home,{recursive:true,force:true});
}
