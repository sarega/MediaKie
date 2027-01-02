import {kiePlanner} from '../src/models/kieAgentModels';
import {readKieSelection} from './kie-agent-library';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { totalmem } from 'node:os';
import path from 'node:path';
import type { AgentEngine, AgentStatus, AgentReview } from '../src/models/workshopAgent';
import { DEFAULT_PROMPT_LLM_CONFIG, resolveLlmEndpoint, readVisionAnswer, type PromptLlmConfig } from './prompt-enhancer';
import { maxOutput, type AgentToolInput, type Connection } from './workshop-agent-cli';
import { localAction } from '../src/models/agentActions';
import { runDeviceTools, agentSchema, workshopPrompt } from './workshop-agent-prompt';
import {productionReplySchema} from './production-agent';

const outputLimit = (mode:AgentReview['mode'])=>mode==='explainer'?16384:mode==='chat'||mode==='reframe'?1200:4096;
export const noPrice='Pricing is unavailable for this account or model. Sending is paused.';
// Published credits / 1M tokens. Deliberately ignore caching and use the
// undiscounted Gemini rate for reservations. See docs/virtual-production/v3/PHASE-02.md.
function rates(engine: AgentEngine, model:string) {
  if(engine==='kie-library'){
    const planner=kiePlanner(model);
    return planner?[planner.input,planner.output]:null;
  }
  if(engine==='kie-deepseek' && model==='deepseek-v4-1-flash')return [24,95];
  if(engine==='kie-gemini' && model==='gemini-3-8-flash')return [90,450];
  return null;
}
export function estimateAgentCredits(review:AgentReview, language:'en'|'th',prepared?:{rules:string;input:string}) {
  if(review.status.billing!=='kie')return undefined;
  const pair=rates(review.status.engine,review.status.model);
  if(!pair)throw Error(noPrice);
  const {rules,input}=prepared??workshopPrompt(review,language);
  const units=Buffer.byteLength(rules+input)+256+8192*review.sent.length;
  return Math.ceil((units*pair[0]+outputLimit(review.mode)*pair[1])/1000)/1000;
}

async function json(file:string) {
  try {return JSON.parse(await fs.readFile(file,'utf8'));}
  catch(e:any){if(e.code==='ENOENT')return {};throw Error('Review your model settings and check again.');}
}
async function limitedBody(response:Response) {
  const reader=response.body?.getReader();
  if(!reader)throw Error('Empty model response.');
  const pieces:Buffer[]=[];
  let length=0;
  try {
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if((length+=value.length)>maxOutput)throw Error('The model reply was too large.');
      pieces.push(Buffer.from(value));
    }
    return Buffer.concat(pieces).toString('utf8');
  } finally {await reader.cancel().catch(()=>{});}
}
// Discover installed weights without loading any of them. A server's cloud
// aliases must not be labelled free or chosen in place of a missing model.
async function ollamaModels(origin:string,fetchImpl:typeof fetch) {
  const response=await fetchImpl(origin+'/api/tags',{redirect:'error',signal:AbortSignal.timeout(3500)});
  if(response.status===404){await response.body?.cancel();return undefined;}
  if(!response.ok){await response.body?.cancel();throw Error();}
  const data=JSON.parse(await limitedBody(response));
  if(!Array.isArray(data.models))throw Error();
  return data.models.filter((m:any)=>typeof m?.model==='string'&&m.model.length<=120&&
    /^[\w./:+-]+$/.test(m.model)&&!m.remote_host&&!m.remote_model&&!/[-:]cloud(?:$|[-:])/i.test(m.model))
    .slice(0,200) as {model:string;size?:number;capabilities?:string[];digest?:string}[];
}
export async function mediaConnection(engine:AgentEngine,dataDir:string,fetchImpl:typeof fetch=fetch,localModel?:string,options:{model?:string;effort?:string}={}):Promise<Connection> {
  if(engine==='opencode')throw Error('Use the OpenCode runtime adapter.');
  const status:AgentStatus={agent:'mediakie',engine,model:'MediaKie',destination:'',billing:'free',
    installed:true,connected:true,compatible:true,images:false};
  if(engine==='device')return {
    status,stamp:'device/1',
    run:async({text,mode,language})=>{
      const data=JSON.parse(text);
      if(data.area&&Array.isArray(data.commands)){
        const action=localAction(data.instruction,data.commands);
        const answer=language==='th' ?
          (action?'ตรวจคำสั่งด้านล่างก่อนใช้กับหน้าปัจจุบัน':'ลองเลือกคำสั่งของหน้านี้ หรือเปลี่ยนเป็นโมเดลสนทนาเมื่อต้องการคำแนะนำ') :
          (action?'Review this command before applying it here.':'Choose a command for this workspace, or switch to a chat model for advice.');
        return {text:JSON.stringify({answer,action})};
      }
      const excerpts=(data.references||[]).filter(r=>r.part==='excerpt').map(r=>r.content);
      const note=[data.referenceNote,...excerpts].filter(Boolean).join('\n');
      return {text:runDeviceTools({mode,prompt:data.instruction,summary:data.directorSummary||'',note},language??'en')};
    },
  };
  const settings:PromptLlmConfig={...DEFAULT_PROMPT_LLM_CONFIG,...await json(path.join(dataDir,'prompt-llm.json'))};
  const selection=engine.startsWith('kie-')?await readKieSelection(dataDir):undefined;
  const planner=engine==='kie-library'&&options.model&&selection?.ids.includes(options.model)?kiePlanner(options.model):undefined;
  // After an explicit save, stale windows must not send through legacy
  // aliases for models that are no longer selected.
  if(engine==='kie-library'?!planner:!!selection?.revision)
    throw Object.assign(Error('Select a saved Kie model in Agent.'),{status:409});
  const local=engine==='local',gemini=engine==='kie-gemini'||planner?.protocol==='gemini';
  const target=engine==='kie-library'?{model:options.model!,url:'https://api.kie.ai'+planner!.path}:resolveLlmEndpoint(settings,engine);
  let model=target.model;
  if(typeof model!=='string'||!model.trim()||model.length>120||/[\0\r\n]/.test(model))
    throw Error('Review your model settings and check again.');
  status.model=model;
  status.images=planner?.images??true;
  let url=target.url;
  let key:string;
  let ollama=false,thinking=false,modelDigest='';
  if(local) {
    const endpoint=new URL(url);
    status.destination=endpoint.origin;
    if (!['http:','https:'].includes(endpoint.protocol)||endpoint.username||endpoint.password||
      !['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname)||endpoint.search||endpoint.hash) {
      status.issue='This model must use a local endpoint. Check the URL in Settings.';
      status.connected=false;
      status.billing='unknown';
    } else if(endpoint.port==='11434'&&/^\/(v1\/)?chat\/completions$/.test(endpoint.pathname)) {
      try {
        const models=await ollamaModels(endpoint.origin,fetchImpl);
        if(models){
          ollama=true;
          status.localModels=models.map(m=>m.model);
          const match=models.find(m=>m.model===(localModel||model))??
            models.find(m=>m.model===(localModel||model)+':latest');
          if(!match){
            status.issue=models.length?'Choose an installed Ollama model.':'No local models found in Ollama.';
            status.connected=false;
          }else {
            model=status.model=match.model;
            modelDigest=match.digest||'';
            status.images=!!match.capabilities?.includes('vision');
            thinking=!!match.capabilities?.includes('thinking');
            if(thinking){status.efforts=['default','none','high'];status.effort=options.effort??'default';}
            if(match.size>totalmem()*.30)status.memoryWarning={
              sizeGB:Math.round(match.size/1e8)/10,memoryGB:Math.round(totalmem()/2**30),
            };
            status.contextTokens=status.memoryWarning?7680:32768;
            url=endpoint.origin+'/api/chat';
          }
        }
      }catch{
        status.issue='Could not reach Ollama. Start it or check the local URL in Settings.';
        status.connected=false;
      }
    }
    if(!status.issue&&!ollama&&(localModel||/[-:]cloud(?:$|[-:])/i.test(model))) {
      status.connected=false;status.issue=noPrice;status.billing='unknown';
    }
    key=settings.localApiKey;
  } else {
    status.destination='api.kie.ai';
    status.billing='kie';
    // Kie model docs do not establish a verified hard output/cost cap here.
    // DeepSeek V4.1 explicitly ignores max_output_tokens. Keep this a single
    // proposal request, no tools, and require explicit uncapped consent.
    status.outputCapEnforced=false;
    if((engine==='kie-deepseek'||planner)&&model==='deepseek-v4-1-flash'){
      status.efforts=['default','none','minimal','low','medium','high','xhigh','max'];
      status.effort=options.effort??'default';
    }else if(gemini&&model==='gemini-3-8-flash'){
      status.efforts=['default','low','high'];status.effort=options.effort??'default';
    }
    const providers=await json(path.join(dataDir,'providers.json'));
    key=providers?.keys?.kie?.trim()||process.env.KIE_API_KEY;
    if(!rates(engine,model)) {
      status.billing='unknown';
      status.issue=noPrice;
    } else if (!key?.trim()) {
      status.connected=false;
      status.issue='Set your Kie API key in Settings first.';
    }
    if(engine==='kie-gemini')url='https://api.kie.ai/gemini/v1/models/'+model+':streamGenerateContent';
  }
  if(options.effort!==undefined&&!status.efforts?.includes(options.effort)){
    status.connected=false;status.issue='This reasoning level is unavailable.';
  }
  const effort=options.effort&&options.effort!=='default'?options.effort:undefined;
  const stamp=createHash('sha256').update(JSON.stringify([engine,model,url,key,modelDigest,effort,status.contextTokens,selection?.revision,planner])).digest('hex');
  const run=async({mode,instructions,text,images,signal,shotCount,contextTokens,production}:AgentToolInput)=>{
    if(status.issue)throw Error(status.issue);
    if(!status.images&&images.length)throw Error('This assistant accepts text only. Remove the pictures or choose another assistant.');
    const limit=outputLimit(mode);
    const message=instructions+'\n\n'+text;
    // Avoid reserving a large KV cache for a small on-device model. Leave
    // enough room for the voice inventory and a complete short film.
    const localContext=status.memoryWarning?12288:49152;
    const localOutput=status.memoryWarning?4608:limit;
    // No context promise for a generic OpenAI-compatible endpoint. Ollama
    // can accept a requested window, bounded to the existing memory policy.
    const requestedLocalWindow=contextTokens?Math.min(localContext,contextTokens+localOutput):undefined;
    if(ollama&&contextTokens&&contextTokens+localOutput>localContext)throw Error('Could not reach the local model. Check the server, model and image support.');
    const body=gemini ? {
      contents:[{role:'user',parts:[
        {text:instructions},...images.map(img=>({inline_data:{mime_type:'image/jpeg',data:img.split(',')[1]}})),{text},
      ]}],generationConfig:{maxOutputTokens:limit,...(mode!=='chat'||production?{responseMimeType:'application/json'}:{}),
      ...(effort&&{thinkingConfig:{thinkingLevel:effort,includeThoughts:false}})},
    } : planner?.protocol==='messages' ? {
      model,stream:false,max_tokens:limit,messages:[{role:'user',content:message}],
    } : planner?.protocol==='completions' ? {
      stream:false,messages:[{role:'user',content:message}],
    } : planner?.protocol==='responses'&&model!=='deepseek-v4-1-flash' ? {
      model,stream:false,input:[{role:'user',content:[{type:'input_text',text:message},
        ...images.map(image_url=>({type:'input_image',image_url}))]}],
    } : ollama ? {
      model,stream:false,...(thinking?{think:effort==='high'}:{}),
      ...(production?{format:productionReplySchema}:agentSchema(mode)?{format:agentSchema(mode,shotCount)}:{}),
      ...(status.memoryWarning?{keep_alive:0}:{}),
      options:{num_ctx:requestedLocalWindow??(mode==='explainer'?localContext:mode==='blockout'||mode==='motion'?8192:4096),num_predict:mode==='explainer'?localOutput:mode==='blockout'||mode==='motion'?4096:mode==='draft'?1800:production?1200:640,temperature:0.25},
      messages:[
        {role:'system',content:instructions},
        {role:'user',content:text,...(images.length?{images:images.map(img=>img.split(',')[1])}:{})},
      ],
    } : local ? {
      model,stream:false,max_tokens:limit,messages:[
        {role:'system',content:instructions},
        {role:'user',content:images.length?[{type:'text',text},...images.map(url=>({type:'image_url',image_url:{url}}))]:text},
      ],
    } : {
      model,stream:false,instructions,max_output_tokens:limit,...(effort&&{reasoning:{effort}}),
      input:[{role:'user',content:[...images.map(image_url=>({type:'input_image',image_url})),{type:'input_text',text}]}],
    };
    const headers:Record<string,string>={'Content-Type':'application/json'};
    if(key)headers.Authorization='Bearer '+key;
    const fail=local?'Could not reach the local model. Check the server, model and image support.':
      'The model could not complete the request. Check the connection, model and credits.';
    try {
      const res=await fetchImpl(url,{method:'POST',headers,body:JSON.stringify(body),signal,redirect:'error'});
      if(!res.ok) {await res.body?.cancel();throw Error(fail);}
      const raw=await limitedBody(res);
      if(ollama){
        const data=JSON.parse(raw);
        if(data.error||data.done!==true||data.done_reason==='length'||typeof data.message?.content!=='string'||
          !data.message.content.trim()||data.message.tool_calls?.length)throw Error(fail);
        const input=data.prompt_eval_count,output=data.eval_count;
        return {text:data.message.content,usage:{
          ...(Number.isSafeInteger(input)&&input>=0?{input}:{}),
          ...(Number.isSafeInteger(output)&&output>=0?{output}:{}),
        }};
      }
      const messages=planner?.protocol==='messages';
      const reply=messages?JSON.parse(raw):undefined;
      if(messages&&(!['end_turn','stop_sequence'].includes(reply?.stop_reason)||!Array.isArray(reply.content)||
        reply.content.some((item:any)=>!['text','thinking','redacted_thinking'].includes(item?.type))))throw Error(fail);
      const answer=messages?{blocked:false,text:reply.content.filter((c:any)=>c.type==='text'&&typeof c.text==='string')
        .map((c:any)=>c.text).join('').trim()}:readVisionAnswer(raw,gemini?'kie-gemini':local?'local':'kie-deepseek');
      if(answer.blocked || !answer.text) throw Error(fail);
      let data:any;
      let geminiCredits:number|undefined;
      if(gemini){
        const lines=raw.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trim()).filter(line=>line&&line!=='[DONE]');
        const events=lines.length?lines.map(line=>JSON.parse(line)):JSON.parse(raw);
        for(const e of Array.isArray(events)?events:[events]){
          if(e?.error||typeof e?.code==='number'&&e.code!==0&&e.code!==200||
            e?.candidates?.some?.((c:any)=>c?.content?.parts?.some?.((p:any)=>p?.functionCall)))throw Error(fail);
          if(Number.isFinite(e?.credits_consumed)&&e.credits_consumed>=0)geminiCredits=e.credits_consumed;
        }
      }else{
        data=JSON.parse(raw);
        if(data?.error||typeof data?.code==='number'&&data.code!==0&&data.code!==200||
          data?.status==='failed'||data?.status==='incomplete'||data?.choices?.some?.((c:any)=>
            c?.message?.tool_calls?.length||c?.message?.function_call||c?.finish_reason==='tool_calls')||
          data?.output?.some?.((item:any)=>item?.type&&item.type!=='message'&&item.type!=='reasoning'))
          throw Error(fail);
      }
      const usage=data?.usage??('usageMetadata' in answer?answer.usageMetadata:undefined);
      const input=usage?.input_tokens??usage?.prompt_tokens??usage?.promptTokenCount;
      const output=usage?.output_tokens??usage?.completion_tokens??usage?.candidatesTokenCount;
      const credits=gemini?geminiCredits:data?.usage?.credits??data?.credits_consumed;
      const reasoning=usage?.output_tokens_details?.reasoning_tokens??usage?.thinkingTokenCount;
      return {text:answer.text,usage:{
        ...(Number.isSafeInteger(input)&&input>=0?{input}:{}),
        ...(Number.isSafeInteger(output)&&output>=0?{output}:{}),
        ...(Number.isSafeInteger(reasoning)&&reasoning>=0?{reasoning}:{}),
        ...(!local&&Number.isFinite(credits)&&credits>=0?{credits}:{}),
      }};
    } catch {throw Error(fail);}
  };
  return {status,stamp,run};
}
