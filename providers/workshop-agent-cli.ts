import { spawn } from 'node:child_process';
import { constants, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentStatus, AgentJob, AgentMode } from '../src/models/workshopAgent';
import { agentSchema } from './workshop-agent-prompt';

type Tool = 'codex'|'claude';
type Result = { code: number; stdout: string; stderr: string };
export type AgentToolInput = {
  shotCount?:number;contextTokens?:number;production?:boolean;mode: AgentMode; instructions: string; text: string; images: string[]; signal: AbortSignal; language?:'th'|'en';
};
export type AgentOutput = { text: string; usage?: AgentJob['usage']; model?: string };
export type Connection = {
  status: AgentStatus;
  stamp: string;
  run: (input: AgentToolInput)=>Promise<AgentOutput>;
};

const noAccess = 'Open the desktop app on this computer to connect a CLI.';
const interrupted = 'The request was stopped. Check account usage before sending again.';
const notReady = 'Check the assistant connection before sending.';
const loginNeeded = 'Sign in with this CLI on your Mac, then check again.';
const oldTool = 'This CLI lacks the required isolation or output options. Update it and check again.';
export const maxOutput = 2*1024*1024;

// GUI apps don't usually inherit an interactive shell's PATH. Never accept
// binaries, commands, cwd, model flags or environment from HTTP or a project.
export function toolLocations(tool:Tool) {
  const home=os.homedir();
  const name=tool+(process.platform==='win32'?'.exe':'');
  const places=[
    path.join(home,'.local','bin',name), path.join(home,'.volta','bin',name),
    path.join(home,'.npm-global','bin',name),
    ...['/opt/homebrew/bin','/usr/local/bin','/usr/bin'].map(dir=>path.join(dir,name)),
    ...(tool==='codex' ? [
      '/Applications/Codex.app/Contents/Resources/codex',
      '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
      path.join(home,'Applications','Codex.app','Contents','Resources','codex'),
      path.join(home,'Applications','ChatGPT.app','Contents','Resources','codex-cli','CodexCLI.app','Contents','MacOS','codex'),
    ] : [path.join(home,'.claude','local','claude')]),
  ];
  if (process.platform==='win32') return [places[0],path.join(home,'AppData','Local','Programs',tool,name)];
  const extra=(process.env.PATH||'').split(path.delimiter).filter(dir=>
    path.isAbsolute(dir) && !dir.includes('node_modules') && !dir.startsWith(process.cwd()+path.sep) &&
    /\/(?:bin|shims|pnpm)$/.test(dir) && !/^\/(?:private\/)?(?:tmp|var\/folders)\//.test(dir));
  return [...new Set([...places,...extra.map(dir=>path.join(dir,name))])];
}
async function locate(tool:Tool) {
  for (const location of toolLocations(tool)) {
    try {
      await fs.access(location,constants.X_OK);
      const file=await fs.realpath(location);
      const stat=await fs.stat(file);
      if (stat.isFile() && !file.startsWith(process.cwd()+path.sep)) return {location,file,stamp:[file,stat.size,stat.mtimeMs].join('|')};
    } catch {}
  }
}
function environment(tool:Tool) {
  const env:NodeJS.ProcessEnv = {
    HOME:os.homedir(), PATH:[path.dirname(process.execPath),'/usr/bin','/bin','/usr/local/bin','/opt/homebrew/bin'].join(path.delimiter),
    LANG:'en_US.UTF-8', LC_ALL:'en_US.UTF-8', NO_COLOR:'1', TERM:'dumb',
  };
  for (const key of ['TMPDIR','TEMP','TMP','USER','LOGNAME','USERPROFILE','APPDATA','LOCALAPPDATA','SystemRoot',
    tool==='codex'?'CODEX_HOME':'CLAUDE_CONFIG_DIR'])
    if (process.env[key]) env[key]=process.env[key];
  if (tool==='claude') Object.assign(env,{
    DISABLE_AUTOUPDATER:'1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',CLAUDE_CODE_SAFE_MODE:'1',
  });
  return env;
}
export function spawnWorkshopTool(file:string, args:string[], input:string, cwd:string, env:NodeJS.ProcessEnv,
  signal?:AbortSignal, timeout=15000):Promise<Result> {
  return new Promise((resolve,reject)=>{
    if (signal?.aborted) {reject(Error(interrupted));return;}
    const group=process.platform!=='win32';
    const child=spawn(file,args,{cwd,env,windowsHide:true,shell:false,detached:group,stdio:['pipe','pipe','pipe']});
    let stdout='',stderr='',reason='',kill:NodeJS.Timeout;
    const stop=(sig:NodeJS.Signals)=>{
      try {if (group && child.pid) process.kill(-child.pid,sig); else child.kill(sig);} catch {}
    };
    const abort=(message:string)=>{
      if(reason)return;
      reason=message;
      stop('SIGTERM');
      kill=setTimeout(()=>stop('SIGKILL'),700);
    };
    const cancel=()=>abort(interrupted);
    const timer=setTimeout(()=>abort('The CLI timed out. Check account usage before sending again.'),timeout);
    signal?.addEventListener('abort',cancel,{once:true});
    const clear=()=>{clearTimeout(timer);clearTimeout(kill);signal?.removeEventListener('abort',cancel);};
    child.on('error',()=>{clear();reject(Error(notReady));});
    child.stdout.setEncoding('utf8').on('data',(chunk:string)=>{
      if(!reason) stdout+=chunk;
      if(stdout.length>maxOutput)abort('The CLI reply was too large.');
    });
    child.stderr.setEncoding('utf8').on('data',(chunk:string)=>{stderr=(stderr+chunk).slice(-4000);});
    child.once('close',code=>{
      clear();
      if(reason)reject(Error(reason)); else resolve({code:code??-1,stdout,stderr});
    });
    child.stdin.on('error',()=>{ /* An early child exit is reported by close. */ });
    child.stdin.end(input);
  });
}
async function temporary<T>(work:(dir:string)=>Promise<T>) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediakie-brief-'));
  try {return await work(dir);}
  finally {await fs.rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});}
}

export function cliArgs(tool:Tool, mode:AgentMode, instructions:string, count:number,shotCount?:number,effort?:string) {
  if(tool==='codex') {
    const args=['-a','never','exec','--ephemeral','--sandbox','read-only','--skip-git-repo-check',
      '--ignore-user-config','--no-read-memories','--no-subagents','--web-search','disabled',
      '--json','--color','never','--output-last-message','answer.txt',
      '-c','project_doc_max_bytes=0','-c','mcp_servers={}','-c','skills.include_instructions=false'];
    for (const key of ['apps','hooks','plugins','memories','shell_tool','unified_exec','image_generation',
      'browser_use','computer_use','multi_agent_v2','view_image','goals']) args.push('--disable',key);
    if(effort&&effort!=='default')args.push('--effort',effort);
    if (agentSchema(mode)) args.push('--output-schema','sketch.json');
    for(let i=0;i<count;i++) args.push('--image','frame-'+i+'.jpg');
    args.push('-');
    return args;
  }
  const args=['-p','--safe-mode','--restricted','--strict-mcp-config','--tools','','--permission-mode','dontAsk',
    '--disable-slash-commands','--no-session-persistence','--no-chrome','--input-format','stream-json',
    '--output-format','stream-json','--verbose','--system-prompt',instructions];
  if(effort&&effort!=='default')args.push('--effort',effort);
  if (agentSchema(mode)) args.push('--json-schema',JSON.stringify(agentSchema(mode,shotCount)));
  return args;
}

function usage(data:any) {
  const input=data?.input_tokens,output=data?.output_tokens;
  return {
    ...(Number.isSafeInteger(input)&&input>=0?{input}:{}),
    ...(Number.isSafeInteger(output)&&output>=0?{output}:{}),
  };
}
const denied = 'The CLI did not return a usable answer. Check sign-in and account limits.';
export function cliFailure(log:string) {
  if (/unauthorized|not logged in|please log in|authentication failed|login required|invalid api key/i.test(log)) return loginNeeded;
  if (/limit reached|quota|rate.?limit|out of credits|usage limit/i.test(log)) return 'The assistant reached its account limit.';
  if (/unexpected argument|unrecognized option|unknown option/i.test(log)) return oldTool;
  return denied;
}

export async function runCli(tool:Tool, file:string, request:AgentToolInput,effort?:string):Promise<AgentOutput> {
  if(effort&&!['default','low','medium','high'].includes(effort))throw Error('This reasoning level is unavailable.');
  return temporary(async dir=>{
    const {mode,text,instructions,images,signal}=request;
    let input:string;
    if (tool==='codex') {
      if(agentSchema(mode))await fs.writeFile(path.join(dir,'sketch.json'),JSON.stringify(agentSchema(mode,request.shotCount)),{flag:'wx',mode:0o600});
      for(const [index,image] of images.entries())
        await fs.writeFile(path.join(dir,'frame-'+index+'.jpg'),Buffer.from(image.split(',')[1],'base64'),{flag:'wx',mode:0o600});
      input=instructions+'\n\n'+text+'\n';
    } else {
      const content:any[]=images.map(image=>({type:'image',source:{
        type:'base64',media_type:'image/jpeg',data:image.split(',')[1],
      }}));
      content.push({type:'text',text});
      input=JSON.stringify({type:'user',message:{role:'user',content}})+'\n';
    }
    const response=await spawnWorkshopTool(file,cliArgs(tool,mode,instructions,images.length,request.shotCount,effort),input,dir,environment(tool),signal,mode==='explainer'?360000:150000);
    const events=response.stdout.split('\n').flatMap(line=>{try{return [JSON.parse(line)];}catch{return [];}});
    if(response.code!==0)throw Error(cliFailure(response.stderr+'\n'+response.stdout));
    if(tool==='claude'){
      const last=events.filter(e=>e?.type==='result').at(-1);
      if(!last || last.is_error || last.subtype!=='success')throw Error(cliFailure(response.stdout));
      const model=events.find(e=>e?.type==='system' && e.subtype==='init')?.model;
      return {text:last.structured_output?JSON.stringify(last.structured_output):String(last.result||''),
        model:typeof model==='string'&&/^[\w.-]{1,100}$/.test(model)?model:undefined,
        usage:usage(last.usage)};
    }
    const filename=path.join(dir,'answer.txt');
    const stat=await fs.lstat(filename).catch(()=>null);
    if (!stat?.isFile() || stat.nlink!==1 || stat.size>(mode==='explainer'?400000:100000) || !stat.size)throw Error(denied);
    const last=events.find(e=>e?.type==='turn.completed');
    return {text:await fs.readFile(filename,'utf8'),usage:usage(last?.usage)};
  });
}

// A per-user AGENTS.md is separate from project discovery in codex exec.
// Surface its presence without reading its contents or exposing its path.
export async function globalInstructionsStamp(home:string) {
  const parts:string[]=[];
  for (const file of ['AGENTS.override.md','AGENTS.md']) {
    const stat=await fs.stat(path.join(home,file)).catch((e:any)=>{
      if(e.code!=='ENOENT')throw e;
      return undefined;
    });
    if (stat?.size) parts.push([file,stat.ino,stat.mtimeMs,stat.size].join('/'));
  }
  return parts.join(',');
}

export async function cliConnection(tool: Tool, desktop:boolean,options:{effort?:string}={}):Promise<Connection> {
  const status:AgentStatus={agent:tool,model:tool==='codex'?'Codex':'Claude Code',
    destination:tool==='codex'?'OpenAI':'Anthropic',billing:'account',installed:false,
    connected:false,compatible:false,images:false};
  const unavailable=(issue:string):Connection=>({status:{...status,issue},stamp:'',
    run:async()=>{throw Error(issue);}});
  if(!desktop)return unavailable(noAccess);
  const binary=await locate(tool);
  if(!binary)return unavailable('CLI not found on this computer.');
  status.installed=true;
  const command=binary.location.startsWith(os.homedir()+'/.local/bin/')?'~/.local/bin/'+tool:
    binary.location.includes('.app/')?"'"+binary.location.replaceAll("'","'\\''")+"'":tool;
  status.login=command+(tool==='claude'?' auth login':' login');
  const env=environment(tool);
  try {
    return await temporary(async dir=>{
      const check=(args:string[])=>spawnWorkshopTool(binary.location,args,'',dir,env);
      const version=await check(['--version']);
      if (version.code!==0 || !(tool==='codex'?/codex-cli/.test(version.stdout):/Claude Code/.test(version.stdout)))
        return unavailable(oldTool);
      status.version=version.stdout.match(/\d+\.\d+\.\d+[\w.-]*/)?.[0]?.slice(0,48);
      const help=await check(tool==='codex'?['exec','--help']:['--help']);
      const flags=tool==='codex'?['--sandbox','--output-schema','--ignore-user-config',
        '--no-subagents','--no-read-memories','--ephemeral','--web-search','--disable','--output-last-message']:
        ['--no-session-persistence','--tools','--input-format','--safe-mode','--restricted','--disable-slash-commands',
          '--strict-mcp-config','--json-schema','--permission-mode','--no-chrome'];
      if(help.code!==0 || !flags.every(flag=>help.stdout.includes(flag)))return unavailable(oldTool);
      status.compatible=true;
      // Offer only levels common to documented CLI flags. Model-specific
      // effective support is not certified until a user-approved run returns.
      if(/--effort\s+<[^>]+>/.test(help.stdout)){
        status.efforts=['default','low','medium','high'];status.effort=options.effort??'default';
      }
      if(options.effort!==undefined&&(!status.efforts?.includes(options.effort)))return unavailable('This reasoning level is unavailable.');
      status.images=tool==='codex'?help.stdout.includes('--image'):help.stdout.includes('stream-json');
      const auth=await check(tool==='codex'?['login','status']:['auth','status','--json']);
      if (tool==='codex'){
        const report=auth.stdout+auth.stderr;
        status.connected=auth.code===0 && /logged in/i.test(report);
        if(status.connected && !/using ChatGPT/i.test(report))status.billing='unknown';
      } else {
        const account=JSON.parse(auth.stdout||'{}');
        status.connected=auth.code===0 && account.loggedIn===true;
        if(status.connected && account.authMethod!=='claude.ai')status.billing='unknown';
      }
      if(!status.connected)return unavailable(loginNeeded);
      if(status.billing==='unknown')return unavailable('Pricing is unavailable for this account or model. Sending is paused.');
      const extra=tool==='codex'?await globalInstructionsStamp(env.CODEX_HOME||path.join(os.homedir(),'.codex')):'';
      status.globalInstructions=!!extra;
      const stamp=binary.stamp+'|'+status.version+'|'+extra+'|'+(status.effort??'default');
      return {status,stamp,run:(input:AgentToolInput)=>runCli(tool,binary.location,input,options.effort)};
    });
  } catch {return unavailable('Could not check this CLI. Try again.');}
}
