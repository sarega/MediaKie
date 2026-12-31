import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { totalmem } from 'node:os';
import path from 'node:path';
import type { AgentEngine, AgentStatus, AgentReview } from '../src/models/workshopAgent';
import { DEFAULT_PROMPT_LLM_CONFIG, resolveLlmEndpoint, readVisionAnswer, type PromptLlmConfig } from './prompt-enhancer';
import { maxOutput, type AgentToolInput, type Connection } from './workshop-agent-cli';
import { localAction } from '../src/models/agentActions';
import { runDeviceTools, agentSchema, workshopPrompt } from './workshop-agent-prompt';

const outputLimit = (mode:AgentReview['mode'])=>mode==='explainer'?16384:mode==='chat'||mode==='reframe'?1200:4096;
export const noPrice='Pricing is unavailable for this account or model. Sending is paused.';
// Published credits / 1M tokens. Deliberately ignore caching and use the
// undiscounted Gemini rate for reservations. See docs/virtual-production/v3/PHASE-02.md.
function rates(engine: AgentEngine, model:string) {
  if(engine==='kie-deepseek' && model==='deepseek-v4-1-flash')return [24,95];
  if(engine==='kie-gemini' && model==='gemini-3-8-flash')return [90,450];
  return null;
}
export function estimateAgentCredits(review:AgentReview, language:'en'|'th') {
  if(review.status.billing!=='kie')return undefined;
  const pair=rates(review.status.engine,review.status.model);
  if(!pair)throw Error(noPrice);
  const {rules,input}=workshopPrompt(review,language);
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
export async function mediaConnection(engine:AgentEngine,dataDir:string,fetchImpl:typeof fetch=fetch,localModel?:string):Promise<Connection> {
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
  const local=engine==='local',gemini=engine==='kie-gemini';
  const target=resolveLlmEndpoint(settings,engine);
  let model=target.model;
  if(typeof model!=='string'||!model.trim()||model.length>120||/[\0\r\n]/.test(model))
    throw Error('Review your model settings and check again.');
  status.model=model;
  status.images=true;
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
            if(match.size>totalmem()*.30)status.memoryWarning={
              sizeGB:Math.round(match.size/1e8)/10,memoryGB:Math.round(totalmem()/2**30),
            };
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
    const providers=await json(path.join(dataDir,'providers.json'));
    key=providers?.keys?.kie?.trim()||process.env.KIE_API_KEY;
    if(!rates(engine,model)) {
      status.billing='unknown';
      status.issue=noPrice;
    } else if (!key?.trim()) {
      status.connected=false;
      status.issue='Set your Kie API key in Settings first.';
    }
    if(gemini)url='https://api.kie.ai/gemini/v1/models/'+model+':streamGenerateContent';
  }
  const stamp=createHash('sha256').update(JSON.stringify([engine,model,url,key,modelDigest])).digest('hex');
  const run=async({mode,instructions,text,images,signal,shotCount}:AgentToolInput)=>{
    if(status.issue)throw Error(status.issue);
    const limit=outputLimit(mode);
    // Avoid reserving a large KV cache for a small on-device model. Leave
    // enough room for the voice inventory and a complete short film.
    const localContext=status.memoryWarning?12288:49152;
    const localOutput=status.memoryWarning?4608:limit;
    const body=gemini ? {
      contents:[{role:'user',parts:[
        {text:instructions},...images.map(img=>({inline_data:{mime_type:'image/jpeg',data:img.split(',')[1]}})),{text},
      ]}],generationConfig:{maxOutputTokens:limit,...(mode!=='chat'?{responseMimeType:'application/json'}:{})},
    } : ollama ? {
      model,stream:false,...(thinking?{think:false}:{}),
      ...(agentSchema(mode)?{format:agentSchema(mode,shotCount)}:{}),
      ...(status.memoryWarning?{keep_alive:0}:{}),
      options:{num_ctx:mode==='explainer'?localContext:mode==='blockout'||mode==='motion'?8192:4096,num_predict:mode==='explainer'?localOutput:mode==='blockout'||mode==='motion'?4096:mode==='draft'?1800:640,temperature:0.25},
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
      model,stream:false,instructions,max_output_tokens:limit,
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
      const answer=readVisionAnswer(raw,engine);
      if(answer.blocked || !answer.text) throw Error(fail);
      let data:any;
      if(!gemini)data=JSON.parse(raw);
      const usage=data?.usage??('usageMetadata' in answer?answer.usageMetadata:undefined);
      const input=usage?.input_tokens??usage?.prompt_tokens??usage?.promptTokenCount;
      const output=usage?.output_tokens??usage?.completion_tokens??usage?.candidatesTokenCount;
      const credits=data?.usage?.credits;
      return {text:answer.text,usage:{
        ...(Number.isSafeInteger(input)&&input>=0?{input}:{}),
        ...(Number.isSafeInteger(output)&&output>=0?{output}:{}),
        ...(!local&&Number.isFinite(credits)&&credits>=0?{credits}:{}),
      }};
    } catch {throw Error(fail);}
  };
  return {status,stamp,run};
}
