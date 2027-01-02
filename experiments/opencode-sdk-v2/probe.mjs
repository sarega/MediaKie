// Offline-only conformance probe. Run using the private-HOME/no-network
// sandbox procedure in README.md; no API keys, network or real inference.
import { resolve } from 'node:path';
const project=resolve(process.cwd(),'project');
const provider='mediakie-local', model='fake-local';
const rule=(action,resource,effect='deny')=>({action,resource,effect});
const settings={
  model:provider+'/offline',default_agent:'mediakie',update:'disable',share:'disabled',
  automations:false,snapshots:false,formatter:false,lsp:false,websearch:false,
  compaction:{auto:false,background:false},instructions:[],plugins:[],
  permissions:[rule('*','*')],
  policies:[rule('provider.use','*'),rule('provider.use',provider,'allow'),
    ...['tool.use','mcp.use','skill.use','plugin.use','websearch.use','integration.connect','integration.use',
      'experimental.server.pair','experimental.tool.auto','experimental.permission.save'].map(a=>rule(a,'*'))],
  agents:{mediakie:{description:'Offline test',mode:'primary',system:'Return text only.',permissions:[rule('*','*')]}},
  providers:{[provider]:{name:'Offline test',package:'@opencode/ai/providers/openai-compatible',
    settings:{baseURL:'http://127.0.0.1:11434/v1',apiKey:false},
    models:{offline:{modelID:model,capabilities:{tools:false,freeform:[],input:['text'],output:['text'],
      reasoning:{supported:false}},limit:{context:32768,input:23552,output:8192}}}}}
};
let calls=0;
const fetchMock=async(input,init)=>{
  const r=new Request(input,init);
  console.log('Fetch intercepted:',r.method,r.url);
  if(r.url!=='http://127.0.0.1:11434/v1/chat/completions'||r.method!=='POST')throw Error('All non-mock requests denied');
  const request=await r.json();
  if(request.model!==model||request.tools?.length||!request.stream)throw Error('Unexpected model or tool request');
  calls++;
  const chunk=(delta,reason=null)=>({id:'chatcmpl-offline',object:'chat.completion.chunk',created:1,model,
    choices:[{index:0,delta,finish_reason:reason}]});
  const parts=[chunk({role:'assistant',content:'SDK-MOCK-PASSED'}),chunk({},'stop'),
    {id:'chatcmpl-offline',object:'chat.completion.chunk',created:1,model,choices:[],
      usage:{prompt_tokens:7,completion_tokens:3,total_tokens:10}}];
  return new Response(parts.map(c=>'data: '+JSON.stringify(c)+'\n\n').join('')+'data: [DONE]\n\n',
    {headers:{'content-type':'text/event-stream'}});
};
const {OpenCode}=await import('@opencode/sdk');
let host;
try {
  host=await OpenCode.create({database:{path:':memory:'},config:{project:false,claude:false,
    directory:process.env.XDG_CONFIG_HOME,content:JSON.stringify(settings)},instructions:{claude:false},
    models:{fetch:false,snapshot:false},fs:{filewatcher:false,fff:false},fetch:fetchMock});
  const info=await host.server.info();
  console.log('SDK startup passed:',{node:process.version,advertisedVersion:info.version});
  const s=await host.sessions.create({location:{directory:project},metadata:{threadID:'offline-probe'}});
  console.log('Session creation passed:',Boolean(s.id));
  const config=await host.config.get({location:{directory:project}});
  const configured=config.some(c=>c.info?.providers?.[provider]?.models?.offline?.modelID===model);
  console.log('Configuration accepted:',configured);
  if(!configured)throw Error('Config not accepted');
  await host.sessions.prompt({sessionID:s.id,text:'Return only a mock code'});
  await host.sessions.wait({sessionID:s.id});
  const ctx=await host.sessions.context({sessionID:s.id});
  const idle=ctx.findLast(c=>c.type==='idle');
  const answer=ctx.filter(c=>c.type==='assistant');
  const pass=calls===1&&idle?.outcome!=='failed'&&answer.length===1&&answer[0].finish==='stop'&&
    answer[0].content.every(p=>p.type==='text'||p.type==='reasoning')&&
    answer[0].content.filter(p=>p.type==='text').map(p=>p.text).join('')==='SDK-MOCK-PASSED';
  console.log('Conformance:',{pass,calls,outcome:idle?.outcome,error:idle?.error?.type});
  if(!pass)process.exitCode=2;
} finally {
  if(host){await host.close();console.log('SDK close passed');}
}
