// Offline contract test: fake executable bytes + injected runner + local model
// metadata fixture. Does NOT download, execute or authenticate OpenCode.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {opencodeConnection,OPENCODE_PIN,parseOpenCodeEvents,privateOpenCodeConfig} from '../providers/opencode-harness';
import {agentCapabilities,KIE_CAPABILITY_CATALOG} from '../src/models/agentCapabilities';
import type {AgentToolInput} from '../providers/workshop-agent-cli';

const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediakie-opencode-test-'));
const file=path.join(dir,'opencode-runtime','opencode');
const settings=path.join(dir,'opencode-runtime.json');
const binary=Buffer.from('cffaedfe0001020304050607','hex');
const modelDigest='f'.repeat(64);
const config={enabled:true,version:OPENCODE_PIN,sha256:createHash('sha256').update(binary).digest('hex'),
  model:'qwen:4b',modelDigest,contextTokens:32768};
const sessionID='ses_fixture';
const line=(type:string,part:any)=>JSON.stringify({type,part,sessionID});
const events=[
  line('step_start',{type:'step-start'}),
  line('reasoning',{type:'reasoning',text:'private fixture'}),
  line('text',{type:'text',text:'Fixture answer'}),
  line('step_finish',{type:'step-finish',reason:'stop',tokens:{input:3,output:2}}),
].join('\n');
let fetches=0,runs=0,mode:'normal'|'bad-version'|'unsafe'|'abort'='normal';
let currentModelDigest=modelDigest;
const injected={
  platform:'darwin' as const,
  fixtureOnly:true as const,
  fetch: (async(url:any,opts:any)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/tags');
    assert.equal(opts.redirect,'error');
    fetches++;
    return new Response(JSON.stringify({models:[{model:config.model,digest:currentModelDigest,size:2e9}]}),{status:200});
  }) as typeof fetch,
  spawn: (async(file:string,args:string[],stdin:string,cwd:string,env:NodeJS.ProcessEnv,signal?:AbortSignal)=>{
    assert.equal(file,'/usr/bin/sandbox-exec');
    assert.equal(args[0],'-p');
    assert.ok(args[1].includes('(deny default)'));
    assert.ok(args[1].includes('localhost:11434'));
    assert.ok(args[1].includes('(allow process-exec (literal'));
    assert.ok(args[2].startsWith(cwd+'/'));
    assert.equal(env.HOME,cwd);
    assert.equal(env.XDG_CONFIG_HOME,path.join(cwd,'config'));
    assert.equal(env.OPENCODE_DB,':memory:');
    assert.equal(env.KIE_API_KEY,undefined);
    assert.equal(env.ANTHROPIC_API_KEY,undefined);
    assert.equal(env.OPENAI_API_KEY,undefined);
    assert.equal(env.CODEX_HOME,undefined);
    const json=JSON.parse(await fs.readFile(path.join(cwd,'config/opencode/opencode.json'),'utf8'));
    assert.deepEqual(json.permissions,[{action:'*',resource:'*',effect:'deny'}]);
    assert.ok(json.policies.some((r:any)=>r.action==='tool.use'&&r.resource==='*'&&r.effect==='deny'));
    assert.ok(json.policies.some((r:any)=>r.action==='plugin.use'&&r.effect==='deny'));
    assert.deepEqual(Object.keys(json.providers),['mediakie-local']);
    assert.equal(json.providers['mediakie-local'].models.offline.capabilities.tools,false);
    assert.deepEqual(json.providers['mediakie-local'].models.offline.limit,{context:32768,input:23552,output:8192});
    if(args[3]==='--version')return {code:0,stdout:mode==='bad-version'?'2.6.9':OPENCODE_PIN,stderr:''};
    if(args[4]==='--help')return {code:0,stdout:'--standalone --format --model --agent --archived',stderr:''};
    assert.deepEqual(args.slice(3,12),['run','--standalone','--format','json','--model','mediakie-local/offline','--agent','mediakie','--archived']);
    assert.ok(!args.includes('--auto')&&!args.includes('--server')&&!args.includes('--continue'));
    assert.ok(stdin.includes('fixture prompt'));
    assert.ok(args.every(arg=>!arg.includes('fixture prompt')));
    runs++;
    if(mode==='abort')await new Promise((_,reject)=>{
      if(signal?.aborted)reject(Error('aborted'));
      else signal?.addEventListener('abort',()=>reject(Error('aborted')),{once:true});
    });
    return {code:0,stdout:mode==='unsafe'?events.replace('"reason":"stop"','"reason":"tool-calls"'):events,stderr:''};
  }),
};
const input=(signal=new AbortController().signal):AgentToolInput=>({
  mode:'chat',instructions:'fixture instructions',text:'fixture prompt',images:[],signal,language:'en',
});
try {
  assert.equal(agentCapabilities('opencode').status,'experimental');
  assert.deepEqual(agentCapabilities('opencode').efforts,['default']);
  assert.equal(agentCapabilities('unknown').toolCalling,false);
  assert.equal(KIE_CAPABILITY_CATALOG.length,6);
  assert.ok(KIE_CAPABILITY_CATALOG.every(c=>c.liveVerified===false&&c.autonomousTools===false));
  assert.deepEqual(KIE_CAPABILITY_CATALOG.filter(c=>c.implementation==='direct-planner-only').map(c=>c.family),['deepseek','gemini']);
  assert.ok(KIE_CAPABILITY_CATALOG.find(c=>c.family==='deepseek')?.documentedEfforts.includes('minimal'));
  assert.equal(KIE_CAPABILITY_CATALOG.find(c=>c.family==='deepseek')?.outputLimit,'unsupported');
  assert.throws(()=>privateOpenCodeConfig('cloud-bad',4096));
  assert.throws(()=>privateOpenCodeConfig('safe',500000));
  assert.equal((await opencodeConnection(dir,{},injected)).status.connected,false);
  assert.equal(fetches,0);
  await fs.mkdir(path.dirname(file),{mode:0o700});
  await fs.writeFile(file,binary,{mode:0o700});
  await fs.writeFile(settings,JSON.stringify(config),{mode:0o600});
  // Even a completely configured native path cannot activate production while
  // its sandbox certification is disabled. No actual binary will be executed.
  const gated=await opencodeConnection(dir,{});
  assert.equal(gated.status.connected,false);
  assert.equal(gated.stamp,'');
  assert.match(gated.status.issue??'',/not certified/);
  const noFixture=await opencodeConnection(dir,{}, {...injected,fixtureOnly:undefined});
  assert.match(noFixture.status.issue??'',/not certified/);
  assert.equal(fetches,0);
  assert.equal((await opencodeConnection(dir,{effort:'high'},injected)).status.connected,false);
  assert.equal((await opencodeConnection(dir,{contextTokens:32768},injected)).status.connected,false);
  assert.equal((await opencodeConnection(dir,{model:'other'},injected)).status.connected,false);
  assert.equal(fetches,0);
  mode='bad-version';
  assert.equal((await opencodeConnection(dir,{},injected)).status.connected,false);
  assert.equal(fetches,0);
  mode='normal';
  const connection=await opencodeConnection(dir,{contextTokens:8192},injected);
  assert.equal(connection.status.connected,true);
  assert.equal(connection.status.compatible,true);
  assert.equal(connection.status.billing,'free');
  assert.equal(connection.status.contextTokens,23552); // max input, not selected budget
  assert.equal(connection.status.images,false);
  assert.ok(connection.stamp);
  assert.deepEqual(await connection.run(input()),{text:'Fixture answer',usage:{input:3,output:2},model:config.model});
  assert.equal(runs,1);
  assert.equal(fetches,2);
  assert.ok(connection.stamp!==(await opencodeConnection(dir,{contextTokens:16384},injected)).stamp);
  await assert.rejects(connection.run({...input(),text:'fixture prompt'+'x'.repeat(10000)}),/context budget/);
  await assert.rejects(connection.run({...input(),images:['fixture']}),/does not support/);
  const cancelled=new AbortController();cancelled.abort();
  await assert.rejects(connection.run(input(cancelled.signal)),/stopped/);
  assert.equal(runs,1);
  mode='unsafe';
  await assert.rejects(connection.run(input()),/safe reply/);
  mode='abort';
  const controller=new AbortController();
  const abort=connection.run(input(controller.signal));
  setTimeout(()=>controller.abort(),20);
  await assert.rejects(abort,/stopped/);
  mode='normal';
  currentModelDigest='a'.repeat(64);
  assert.equal((await opencodeConnection(dir,{},injected)).status.connected,false);
  await assert.rejects(connection.run(input()),/safe reply/);
  currentModelDigest=modelDigest;
  await fs.writeFile(settings,JSON.stringify({...config,sha256:'b'.repeat(64)}),{mode:0o600});
  assert.equal((await opencodeConnection(dir,{},injected)).status.connected,false);
  await assert.rejects(connection.run(input()),/safe reply/);
  for(const bad of [
    events.split('\n').slice(0,3).join('\n'),
    events.replace('Fixture answer',''),
    events.replace('"reason":"stop"','"reason":"length"'),
    events.replace('"type":"text"','"type":"tool_use"'),
    events+'\n'+line('text',{type:'text',text:'extra'}),
    'not JSON',
  ])assert.throws(()=>parseOpenCodeEvents(bad),/safe reply/);
  assert.deepEqual(parseOpenCodeEvents(events),{text:'Fixture answer',usage:{input:3,output:2}});
  console.log('OpenCode adapter fixture: ok (no actual CLI or provider inference used)');
}finally{await fs.rm(dir,{recursive:true,force:true});}
