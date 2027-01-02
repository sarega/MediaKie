/**
 * Experimental OpenCode V2 adapter. There is no auto-install, login, shared
 * server, cloud fallback, project filesystem access or agent-owned memory.
 * Only a manually provisioned Mac runtime and an installed Ollama weight can
 * be selected. The fixture tests do not certify upstream CLI compatibility.
 *
 * Opt-in: app-private dataDir/opencode-runtime.json (0600), matching native
 * executable dataDir/opencode-runtime/opencode (not a shell/npm shim).
 * {"enabled":true,"version":"2.7.0","sha256":"<binary SHA-256>",
 *  "model":"<installed Ollama model>","modelDigest":"<Ollama digest>",
 *  "contextTokens":32768} // total model window, not input budget
 * Certification is deliberately disabled at build time. The official 2.7.0
 * darwin-arm64 package was downloaded temporarily and its npm SHA-512 checked.
 * Its native binary was extracted and both --version and run --help aborted
 * with exit 134 inside the restrictive macOS sandbox. The temporary package
 * and extracted binary were removed; no accounts, keys or inference were used.
 * Fixture tests inject a fake runner and local metadata; they exercise routing
 * and validation, NOT native startup or actual model inference. Do not change
 * the certification gate until a sandboxed upstream probe and disposable local
 * model proof succeed. Pin upgrades independently of source updates.
 */
import {createHash} from 'node:crypto';
import {createReadStream,constants,promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {AgentStatus} from '../src/models/workshopAgent';
import {OPENCODE_CONTEXT_LIMITS,OPENCODE_EFFORTS} from '../src/models/agentCapabilities';
import {OPENCODE_PIN,stableVersion,type OpenCodeLocal} from '../src/models/openCodeUpdates';
import {type Connection,type AgentToolInput,type AgentOutput,maxOutput,spawnWorkshopTool} from './workshop-agent-cli';

export {OPENCODE_PIN};
export const OPENCODE_RUNTIME_CERTIFIED:boolean=false;
const OLLAMA='http://127.0.0.1:11434';
const provider='mediakie-local';
const unavailable='OpenCode is experimental and has not been configured.';
const invalid='OpenCode requires a verified, pinned private runtime and local model.';
const uncertified='OpenCode is not certified for live use. Its native sandbox probe did not pass.';
const unsupported='OpenCode does not support this model, reasoning level or context setting.';
const failure='OpenCode did not return a complete, safe reply. No changes were applied.';
const contextError='The approved context budget is too small. Reduce the brief or increase the context setting.';
export type OpenCodeOptions={model?:string;effort?:string;contextTokens?:number};
type Config={enabled:true;version:string;sha256:string;model:string;modelDigest:string;contextTokens:number};
type Run=typeof spawnWorkshopTool;
type Deps={platform:NodeJS.Platform;spawn:Run;fetch:typeof fetch;fixtureOnly?:true};
const deps:Deps={platform:process.platform,spawn:spawnWorkshopTool,fetch};
const modelName=(value:unknown):value is string=>typeof value==='string'&&value.length<=120&&
  /^[A-Za-z0-9][A-Za-z0-9._/+:-]*$/.test(value)&&!/(?:^|[-:/.])cloud(?:$|[-:/.])/i.test(value);
const sha=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/i.test(value);
const digest=(value:unknown):value is string=>typeof value==='string'&&/^(?:sha256:)?[a-f0-9]{64}$/i.test(value);
const context=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&
  value>=OPENCODE_CONTEXT_LIMITS.min&&value<=OPENCODE_CONTEXT_LIMITS.max;
// Config is the model TOTAL context window; UI/request is an INPUT budget.
const totalContext=(value:unknown):value is number=>context(value)&&value>=10240;
const limits=(total:number)=>{
  const output=Math.min(8192,Math.floor(total/2));
  return {context:total,input:total-output-1024,output};
};
const validConfigShape=(value:any):value is Config=>!!value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===6&&value.enabled===true&&stableVersion(value.version)&&sha(value.sha256)&&
  modelName(value.model)&&digest(value.modelDigest)&&totalContext(value.contextTokens);
const rule=(action:string,resource:string,effect:'deny'|'allow'='deny')=>({action,resource,effect});
const digestOf=async(file:string)=>{
  const hash=createHash('sha256');
  for await (const chunk of createReadStream(file))hash.update(chunk);
  return hash.digest('hex');
};
const equalDigest=(a:string,b:string)=>a.replace(/^sha256:/,'').toLowerCase()===b.replace(/^sha256:/,'').toLowerCase();

export function privateOpenCodeConfig(model:string,contextTokens:number) {
  if(!modelName(model)||!totalContext(contextTokens))throw Error(unsupported);
  return {
    model:provider+'/offline',default_agent:'mediakie',update:'disable',share:'disabled',
    automations:false,snapshots:false,formatter:false,compaction:{auto:false,background:false},
    instructions:[],permissions:[rule('*','*')],
    policies:[rule('provider.use','*'),rule('provider.use',provider,'allow'),
      ...['tool.use','mcp.use','skill.use','plugin.use','websearch.use','integration.connect','experimental.server.pair'].map(a=>rule(a,'*'))],
    agents:{mediakie:{description:'MediaKie proposal writer',mode:'primary',
      system:'Draft replies only from the supplied brief. Do not use tools or inspect files.',permissions:[rule('*','*')]}},
    providers:{[provider]:{name:'MediaKie local only',package:'@opencode/ai/providers/openai-compatible',
      settings:{baseURL:OLLAMA+'/v1'},models:{offline:{modelID:model,
        capabilities:{tools:false,freeform:[],input:['text'],output:['text'],reasoning:{supported:false}},
        limit:limits(contextTokens)}}}},
  };
}
function environment(dir:string) {
  // Do not inherit credentials or user's OpenCode home, current login, plugins,
  // proxy settings, shell hooks, or service state. The sandbox is an additional
  // boundary; config/clean HOME alone would not isolate arbitrary code.
  return {HOME:dir,PATH:'/usr/bin:/bin',PWD:dir,TMPDIR:dir,LANG:'en_US.UTF-8',NO_COLOR:'1',TERM:'dumb',
    XDG_CONFIG_HOME:path.join(dir,'config'),XDG_DATA_HOME:path.join(dir,'data'),
    XDG_CACHE_HOME:path.join(dir,'cache'),XDG_STATE_HOME:path.join(dir,'state'),
    XDG_RUNTIME_DIR:path.join(dir,'runtime'),OPENCODE_DB:':memory:'};
}
function sandboxProfile(dir:string,binary:string) {
  const literal=(s:string)=>JSON.stringify(s);
  return '(version 1)\n(deny default)\n(allow process-fork)\n'+
    '(allow process-exec (literal '+literal(binary)+'))\n'+
    '(allow sysctl-read)\n(allow file-read* (subpath '+literal(dir)+') (subpath "/System/Library") (subpath "/usr/lib") (subpath "/usr/share") (literal "/dev/null") (literal "/dev/urandom") (literal "/dev/random"))\n'+
    '(allow file-write* (subpath '+literal(dir)+') (literal "/dev/null"))\n'+
    '(allow network-outbound (remote ip "localhost:11434"))\n';
}
async function inScratch<T>(binary:string,config:Config,settings:ReturnType<typeof privateOpenCodeConfig>,work:(dir:string,invoke:(args:string[],stdin:string,signal?:AbortSignal,timeout?:number)=>ReturnType<Run>)=>Promise<T>,d:Deps) {
  const dir=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'mediakie-opencode-')));
  try {
    const copy=path.join(dir,'opencode');
    await fs.copyFile(binary,copy,constants.COPYFILE_EXCL);
    await fs.chmod(copy,0o500);
    // Recheck the copy immediately before launching. Project-controlled paths,
    // symlinks, shell scripts and arbitrary argv never reach the runner.
    if((await digestOf(copy))!==config.sha256.toLowerCase())throw Error(invalid);
    for(const f of ['config/opencode','data','cache','state','runtime'])await fs.mkdir(path.join(dir,f),{recursive:true,mode:0o700});
    await fs.writeFile(path.join(dir,'config/opencode/opencode.json'),JSON.stringify(settings),{mode:0o600,flag:'wx'});
    const profile=sandboxProfile(dir,copy);
    return await work(dir,(args,stdin,signal,timeout)=>d.spawn('/usr/bin/sandbox-exec',['-p',profile,copy,...args],stdin,dir,environment(dir),signal,timeout));
  }finally {await fs.rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});}
}
async function installedBinary(dataDir:string) {
  const filename=path.join(dataDir,'opencode-runtime','opencode');
  const stat=await fs.lstat(filename);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size<4||stat.size>512*1024*1024||
    (stat.mode&0o022)!==0)throw Error(invalid);
  await fs.access(filename,constants.X_OK);
  if(await fs.realpath(filename)!==path.join(await fs.realpath(dataDir),'opencode-runtime','opencode'))throw Error(invalid);
  const file=await fs.open(filename,'r');
  try {
    const magic=Buffer.alloc(4);await file.read(magic,0,4,0);
    if(!['cffaedfe','feedfacf','cafebabe','cafebabf','bebafeca'].includes(magic.toString('hex')))throw Error(invalid);
  }finally {await file.close();}
  return filename;
}
async function localWeight(config:Config,d:Deps,signal?:AbortSignal) {
  const response=await d.fetch(OLLAMA+'/api/tags',{redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(3500)]):AbortSignal.timeout(3500)});
  if(!response.ok||!response.body)throw Error(invalid);
  const reader=response.body.getReader();
  let size=0;const parts:Buffer[]=[];
  try {
    for(;;){const {done,value}=await reader.read();if(done)break;if((size+=value.length)>maxOutput)throw Error(invalid);parts.push(Buffer.from(value));}
  }finally {await reader.cancel().catch(()=>{});}
  const data=JSON.parse(Buffer.concat(parts).toString('utf8'));
  if(!Array.isArray(data?.models)||!data.models.some((m:any)=>m?.model===config.model&&digest(m.digest)&&
    equalDigest(m.digest,config.modelDigest)&&Number.isFinite(m.size)&&m.size>0&&!m.remote_host&&!m.remote_model))throw Error(invalid);
}
export function parseOpenCodeEvents(stdout:string):AgentOutput {
  if(Buffer.byteLength(stdout)>maxOutput)throw Error(failure);
  let text='',session='',finished=false,started=false;
  let usage:AgentOutput['usage'];
  for(const line of stdout.split('\n').filter(l=>l.trim())){
    let event:any;try {event=JSON.parse(line);}catch{throw Error(failure);}
    if(typeof event?.sessionID!=='string'||!event.sessionID||session&&session!==event.sessionID||finished)throw Error(failure);
    session=event.sessionID;
    const part=event.part;
    if(event.type==='step_start'&&!started&&part?.type==='step-start')started=true;
    else if(started&&event.type==='text'&&part?.type==='text'&&typeof part.text==='string')text+=part.text;
    // Reasoning is never copied into the visible reply or persistent app memory.
    else if(started&&event.type==='reasoning'&&part?.type==='reasoning')continue;
    else if(started&&event.type==='step_finish'&&part?.type==='step-finish'&&part.reason==='stop'){
      finished=true;
      const input=part.tokens?.input,output=part.tokens?.output;
      usage={...(Number.isSafeInteger(input)&&input>=0?{input}:{}),...(Number.isSafeInteger(output)&&output>=0?{output}:{})};
    }else throw Error(failure); // tool use, unknown event, error, limit, multi-step
  }
  if(!finished||!text.trim())throw Error(failure);
  return {text,usage};
}
async function readPrivateConfig(dataDir:string) {
  const filename=path.join(dataDir,'opencode-runtime.json');
  const file=await fs.open(filename,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const stat=await file.stat();
    if(!stat.isFile()||stat.nlink!==1||stat.size>8192||(stat.mode&0o077)!==0||
      (process.getuid!==undefined&&stat.uid!==process.getuid()))throw Error(invalid);
    return JSON.parse(await file.readFile('utf8'));
  }finally{await file.close();}
}
async function readConfig(dataDir:string):Promise<Config>{
  const result=await readPrivateConfig(dataDir);
  if(!validConfigShape(result)||result.version!==OPENCODE_PIN)throw Error(invalid);
  return result;
}
// File inspection only. Never execute --version, start a local model, or
// return model IDs, paths, preferences or hashes to the update center.
export async function inspectOpenCodeCLI(dataDir:string):Promise<OpenCodeLocal['cli']>{
  if(process.platform!=='darwin')return {state:'unsupported'};
  try{
    const missing=(e:any)=>{if(e.code!=='ENOENT')throw e;return undefined;};
    const config=await readPrivateConfig(dataDir).catch(missing);
    const file=await installedBinary(dataDir).catch(missing);
    if(!file&&config===undefined)return {state:'not-installed'};
    if(!file||config===undefined)return {state:'incomplete'};
    if(!validConfigShape(config))return {state:'invalid'};
    if(await digestOf(file)!==config.sha256.toLowerCase())return {state:'invalid'};
    return {state:config.version===OPENCODE_PIN?'matches':'mismatch',version:config.version};
  }catch{return {state:'invalid'};}
}
export async function opencodeConnection(dataDir:string,options:OpenCodeOptions={},d:Deps=deps):Promise<Connection> {
  const status:AgentStatus={agent:'mediakie',engine:'opencode',model:'OpenCode V2',version:OPENCODE_PIN,destination:'Local Ollama',
    installed:false,connected:false,compatible:false,images:false,billing:'unknown',
    efforts:[...OPENCODE_EFFORTS],effort:'default',contextTokens:OPENCODE_CONTEXT_LIMITS.default};
  const blocked=(issue:string):Connection=>({status:{...status,connected:false,compatible:false,billing:'unknown',issue},stamp:'',
    run:async()=>{throw Error(issue);}});
  if(d.platform!=='darwin')return blocked(invalid);
  let config:Config;
  try {config=await readConfig(dataDir);}
  catch(e:any){return blocked(e?.code==='ENOENT'?unavailable:invalid);}
  const maxInput=limits(config.contextTokens).input;
  const model=options.model??config.model, effort=options.effort??'default',
    contextTokens=options.contextTokens??Math.min(OPENCODE_CONTEXT_LIMITS.default,maxInput);
  status.models=[config.model];
  status.model=config.model;status.contextTokens=maxInput;
  // Only an explicit injected test transport can bypass the build-time gate.
  // Neither HTTP input, project files nor a user's runtime config can certify it.
  if(!OPENCODE_RUNTIME_CERTIFIED&&!(d!==deps&&d.fixtureOnly===true))return blocked(uncertified);
  if(model!==config.model||effort!=='default'||!context(contextTokens)||contextTokens>maxInput)return blocked(unsupported);
  let binary:string;
  const settings=privateOpenCodeConfig(model,config.contextTokens);
  try {
    binary=await installedBinary(dataDir);status.installed=true;
    if((await digestOf(binary))!==config.sha256.toLowerCase())return blocked(invalid);
    await fs.access('/usr/bin/sandbox-exec',constants.X_OK);
    await inScratch(binary,config,settings,async(_,invoke)=>{
      const version=await invoke(['--version'],'',undefined,15000);
      if(version.code!==0||version.stdout.trim()!==OPENCODE_PIN)throw Error(invalid);
      const help=await invoke(['run','--help'],'',undefined,15000);
      if(help.code!==0||!['--standalone','--format','--model','--agent','--archived'].every(flag=>help.stdout.includes(flag)))throw Error(invalid);
    },d);
    await localWeight(config,d);
  }catch{return blocked(invalid);}
  status.connected=true;status.compatible=true;status.billing='free';
  const stamp=createHash('sha256').update(JSON.stringify([config,model,effort,contextTokens])).digest('hex');
  const run=async(input:AgentToolInput)=>{
    if(input.signal.aborted)throw Error('The request was stopped. Check account usage before sending again.');
    if(input.images.length)throw Error(unsupported);
    const prompt=input.instructions+'\n\n'+input.text+'\n';
    // Conservative byte-based upper estimate; not an exact provider tokenizer.
    if(Buffer.byteLength(prompt)>contextTokens)throw Error(contextError);
    try {
      const current=await readConfig(dataDir);
      if(JSON.stringify(config)!==JSON.stringify(current))throw Error(invalid);
      await localWeight(config,d,input.signal);
      return await inScratch(binary,config,settings,async(_,invoke)=>{
        const answer=await invoke(['run','--standalone','--format','json','--model',provider+'/offline',
          '--agent','mediakie','--archived','Follow the supplied brief and return only the requested answer.'],
          prompt,input.signal,input.mode==='explainer'?340000:140000);
        if(answer.code!==0)throw Error(failure);
        const result=parseOpenCodeEvents(answer.stdout);
        return {...result,model};
      },d);
    }catch(e:any){if(input.signal.aborted)throw Error('The request was stopped. Check account usage before sending again.');
      throw Error(failure);}
  };
  return {status,stamp,run};
}
