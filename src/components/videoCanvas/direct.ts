import {ui} from '../../i18n';
import {threadId} from '../../models/agentActions';
import type {AgentBrief,AgentReview,AgentJob,AgentStatus} from '../../models/workshopAgent';
import type {CanvasKind,TakeDraft,FilmSource} from '../../models/videoTake';
import {defaultPreset,sceneTitle} from '../../models/productionScene';
import {localScene} from '../../models/canvasScene';
import {motionDimensions} from '../../models/motion';
import {defaultNarrator} from '../../models/narration';
import {emptyStudio} from '../../models/assets';
import {directedRow} from '../../models/explainerSpeech';
import {authorRows} from '../../models/motionComposition';
import {briefSection} from '../../models/motionBrief';
import {fpsExact} from '../../models/timebase';
import {agentClient} from '../workshop/agentClient';
import {codexConsent} from '../workshop/codexSend';
import {checkScene} from '../motion/animationRunner';

type Input={initial:FilmSource['format'];kind:CanvasKind;projectId:string;prompt:string;current?:TakeDraft;index:number;
  language:'en'|'th';output:string;status?:AgentStatus;signal:AbortSignal};
export async function direct({initial,kind,projectId,prompt,current,index,language,output,status,signal}:Input):Promise<TakeDraft>{
  const prev=current?.film;
  const format=prev?.format??initial;
  const {fps,ratio}=format;
  const scene=current?.scene??defaultPreset('runabout');
  const narrator={...(prev?.narrator??defaultNarrator),mode:'off' as const,modelId:'',voice:'',language:output};
  const brief={version:1 as const,article:prev?.brief?.article||prompt,direction:prev?prompt:'',targetSeconds:0 as const,shotCount:0};
  if(!status){
    if(kind==='3D Video'){
      const next=localScene(prompt,scene);
      return {kind,prompt,title:ui(sceneTitle(next)),answer:ui('Scene updated.'),scene:next};
    }
    const lines=prompt.split(/\n+/).map(l=>l.trim()).filter(Boolean);
    if(lines.length>24||lines.some(l=>l.length>500))throw Error('Use up to 24 lines of 500 characters each.');
    const rows=await authorRows(lines.map(l=>({...briefSection(l,fps,ratio),narration:l})),fps);
    const revised=prev&&rows.length===1?prev.rows.map((r,i)=>i===index?rows[0]:r):rows;
    return {kind,prompt,title:revised[0].title,answer:ui('Preview ready.'),film:{format,rows:revised,brief,narrator}};
  }
  const client=agentClient(projectId);
  const {width,height}=motionDimensions({...emptyStudio().sequence,...format});
  const article=prev?JSON.stringify({original:brief.article.slice(0,3500),selectedShot:index+1,
    shots:prev.rows.map(r=>({title:r.title,narration:r.narration,seconds:r.frames/fpsExact(fps)}))}).slice(0,24000):prompt;
  const request:AgentBrief={agent:'codex',target:{itemId:threadId(kind),versionId:'workspace-v1',revision:0},
    workspace:{area:kind,commands:[]},note:false,images:[],language,prompt,summary:'',mode:'chat'};
  const shot=prev?.rows[index];
  const one=!!shot&&/(?:this|selected) shot|ช็อตนี้|ชอตนี้/i.test(prompt);
  if(kind==='Explainer Video'){
    request.mode='explainer';
    request.director=one?{kind:'shot',article:shot.narration||shot.title,width,height,fps,narrator,
      ...(shot.picture.kind==='animation'&&{previous:shot.picture})}:{kind:'article',article,width,height,fps,narrator};
  }else request.summary=JSON.stringify(scene);
  const plan=await client<AgentReview>('/review',request);
  const consent=codexConsent(status,plan,request.summary);
  if(signal.aborted||!consent){
    await client('/dismiss',{id:plan.id}).catch(()=>{});
    throw Error('Check the Codex connection and try again.');
  }
  const cancel=()=>void client('/cancel',{id:plan.id}).catch(()=>{});
  signal.addEventListener('abort',cancel,{once:true});
  try{
    let job=await client<AgentJob>('/send',{id:plan.id,confirmed:true,...consent});
    if(signal.aborted)cancel();
    while(!signal.aborted&&job.state==='running'){
      await new Promise(resolve=>setTimeout(resolve,850));
      signal.throwIfAborted();
      job=await client<AgentJob>('/jobs/'+plan.id);
    }
    signal.throwIfAborted();
    if(job.state!=='done'||!job.reply)throw Error(job.issue||'No usable answer was received.');
    const {answer,film,scene:result}=job.reply;
    if(kind==='3D Video'){
      if(!result)throw Error(answer);
      return {kind,prompt,title:ui(sceneTitle(result)),answer,scene:result};
    }
    if(!film?.shots.length)throw Error('No usable answer was received.');
    const rows=film.shots.map(shot=>directedRow(shot,fps));
    for(const row of rows){
      if(row.picture.kind==='animation')await checkScene({picture:row.picture,width,height,fps:fpsExact(fps),frames:row.frames},signal);
    }
    if(one){
      const replacement=directedRow(film.shots[0],fps,shot);
      if(replacement.narration!==shot.narration)delete replacement.voice;
      return {kind,prompt,title:current.title,answer,film:{...prev,brief,rows:prev.rows.map((r,i)=>i===index?replacement:r)}};
    }
    return {kind,prompt,title:film.title,answer,film:{format,rows,brief,narrator:film.narrator}};
  }finally{signal.removeEventListener('abort',cancel);}
}
