import type {ProductionAsset,ProductionSequence,ProductionStudio} from './assets';
import type {MotionContext,MotionCue} from './motion';
import {fields,identifier,integer,line} from './motionData';
import {sample,type Span} from './productionSession';
import {clipSpeed,sequenceLayout} from './sequence';
import {audioSampleToFrame,frameToAudioSample,type SequenceFps} from './timebase';

export type TranscriptWord=Span&{text:string};
export type CueText={key:string;revision:string;excerpt:string};
export type CueSpan={start:number;duration:number};
// zero is the sample of this specific take at source Motion frame 0.
// rate is seconds in that take per second of the untrimmed overlay.
export type CueVoice=Span&{key:string;assetId:string;zero:number;rate:number};
export type TranscriptRef={name:string;revision:string};
export type MotionSync={locked:boolean;line?:CueText;voice?:CueVoice;words?:TranscriptWord[];transcript?:TranscriptRef};
export type ScriptOption={ref:CueText;group:string;range?:CueSpan;outside?:boolean};
export type MotionVoice={ref:CueVoice;media:ProductionAsset;group:string};
export type TimingSources={lines:ScriptOption[];voices:MotionVoice[]};
const maximum=48000*86400;
const validKey=(s:any)=>line(s,650)&&!!s.trim();
const validRange=(w:any)=>integer(w?.from,0,maximum-1)&&integer(w.to,w.from+1,maximum);
const validWord=(w:any)=>fields(w,['from','to','text'])&&validRange(w)&&line(w.text,100)&&!!w.text.trim();
const validWords=(words:any,limit:number)=>Array.isArray(words)&&words.length>0&&words.length<=limit&&
  words.every((w,i)=>validWord(w)&&(!i||words[i-1].from<=w.from&&words[i-1].to<=w.to));
const optional=(v:any,k:string)=>v?.[k]===undefined?[]:[k];
export function validSync(v:any):v is MotionSync{
  if(!fields(v,['locked',...optional(v,'line'),...optional(v,'voice'),...optional(v,'words'),...optional(v,'transcript')])||
    typeof v.locked!=='boolean')return false;
  const r=v.line,a=v.voice;
  return (r===undefined||fields(r,['key','revision','excerpt'])&&validKey(r.key)&&validKey(r.revision)&&
      line(r.excerpt,100)&&!!r.excerpt.trim())&&
    (a===undefined||fields(a,['key','assetId','zero','rate','from','to'])&&validKey(a.key)&&identifier(a.assetId)&&
      integer(a.zero,-maximum,maximum)&&Number.isFinite(a.rate)&&a.rate>0&&a.rate<=256&&validRange(a))&&
    (v.words===undefined||!!a&&validWords(v.words,64))&&
    (v.transcript===undefined||!!v.words&&fields(v.transcript,['name','revision'])&&
      line(v.transcript.name,180)&&!!v.transcript.name.trim()&&!/[\\/]/.test(v.transcript.name)&&
      typeof v.transcript.revision==='string'&&/^[a-f0-9]{16}_[a-f0-9]{1,12}$/.test(v.transcript.revision));
}

const badTranscript='Check the transcript and its timestamps.';
const clean=(s:string)=>s.replace(/\s+/g,' ').trim();
function timestamp(s:string){
  const m=s.match(/^(?:(\d{1,2}):)?([0-5]\d):([0-5]\d)[,.](\d{3})$/);
  if(!m)throw Error(badTranscript);
  return sample(Number(m[1]||0)*3600+Number(m[2])*60+Number(m[3])+Number(m[4])/1000);
}
// No markup or media URLs. Accept word/segment JSON in seconds, explicit
// 48 kHz sample pairs, SRT and WebVTT. Never interpolate missing word times.
export function readTranscript(text:string):TranscriptWord[]{
  if(!text||text.length>2*1024*1024)throw Error(badTranscript);
  const raw=text.trim().replace(/\r\n?/g,'\n');
  try{
    let words:TranscriptWord[];
    if(/^[\[{]/.test(raw)){
      const value=JSON.parse(raw);
      const list=Array.isArray(value)?value:value.words??value.segments;
      if(!Array.isArray(list)||list.length>20000)throw Error();
      words=list.flatMap(v=>Array.isArray(v.words)&&v.words.length?v.words:[v]).map(v=>{
        const text=clean(v.word??v.text);
        if(v.from!==undefined||v.to!==undefined)return {text,from:v.from,to:v.to};
        if(!Number.isFinite(v.start)||!Number.isFinite(v.end))throw Error();
        return {text,from:sample(v.start),to:sample(v.end)};
      });
    }else{
      const vtt=raw.replace(/^WEBVTT[^\n]*\n+/,'');
      words=vtt.split(/\n[ \t]*\n+/).filter(s=>!/^NOTE(?:\s|$)/.test(s)).map(block=>{
        const lines=block.trim().split('\n');
        if(!lines[0].includes('-->'))lines.shift();
        const timing=lines.shift()?.trim().match(/^(\S+)\s+-->\s+(\S+)/);
        if(!timing)throw Error();
        return {from:timestamp(timing[1]),to:timestamp(timing[2]),text:clean(lines.join(' ').replace(/<[^>]*>/g,''))};
      });
    }
    if(!validWords(words,20000))throw Error();
    return words;
  }catch{throw Error(badTranscript);}
}

// Suggest only an unambiguous, contiguous transcript span. The director
// auditions and accepts it explicitly. Never estimate timestamps from text.
const spelling=(s:string)=>s.normalize('NFC').toLowerCase().replace(/[\s\p{P}]/gu,'');
export function matchTranscript(words:TranscriptWord[],text:string):[number,number]|undefined{
  if(!text?.trim())return;
  const phrase=spelling(text);
  if(!phrase)return;
  const tokens=words.map(w=>spelling(w.text));
  let found:[number,number];
  for(let i=0;i<tokens.length;i++){
    if(!tokens[i]||!phrase.startsWith(tokens[i]))continue;
    let run='';
    for(let end=i;end<Math.min(tokens.length,i+64);end++){
      run+=tokens[end];
      if(!phrase.startsWith(run))break;
      if(run===phrase){
        if(found)return;
        found=[i,end];break;
      }
    }
  }
  return found;
}
export function syncRange(span:Span,voice:CueVoice,frames:number,fps:SequenceFps):CueSpan|undefined{
  const from=Math.max(voice.from,span.from),to=Math.min(voice.to,span.to);
  if(to<=from)return;
  const at=(s:number)=>audioSampleToFrame(Math.round((s-voice.zero)/voice.rate),fps);
  const a=at(from),b=at(to);
  const start=Math.max(0,a),end=Math.min(frames,b);
  if(end>start)return {start,duration:end-start};
  // Tiny word entirely inside a frame. Do not leak into an adjacent shot.
  if(a===b&&a>=0&&a<frames&&from>=voice.zero)return {start:a,duration:1};
}
export function wordRange(words:TranscriptWord[],voice:CueVoice,frames:number,fps:SequenceFps){
  if(!words.length)return;
  return syncRange({from:words[0].from,to:words.at(-1).to},voice,frames,fps);
}
export function voiceSample(voice:CueVoice,frame:number,fps:SequenceFps){
  return voice.zero+Math.round(frameToAudioSample(frame,fps)*voice.rate);
}
export function syncIssues(c:MotionCue,options:TimingSources){
  const problems:string[]=[];
  const {line:ref,voice}=c.sync??{};
  if(ref){
    const current=options.lines.find(s=>s.ref.key===ref.key);
    if(!current||current.ref.revision!==ref.revision||current.ref.excerpt!==ref.excerpt)problems.push('Script changed');
  }
  if(voice){
    const current=options.voices.find(v=>v.ref.key===voice.key)?.ref;
    if(!current||current.assetId!==voice.assetId||current.zero!==voice.zero||current.rate!==voice.rate||
        current.from!==voice.from||current.to!==voice.to)problems.push('Voice or timing changed');
  }
  return problems;
}

export function scriptLines(text = ''){
  const lines:string[]=[];
  for(const line of text.split(/\n+|(?<=[.!?。！？])\s+/u)){
    let rest=clean(line);
    while(rest){
      let size=100;
      if(rest.length>100){
        const space=rest.lastIndexOf(' ',100);
        if(space>40)size=space;
        if(/[\uD800-\uDBFF]/.test(rest[size-1]))size--;
      }
      lines.push(rest.slice(0,size));rest=rest.slice(size).trim();
    }
  }
  return lines;
}

// Explainers are independent cuts. Look up the script of the source cut,
// including across versions, without copying any of its production session.
export function motionScript(studio:ProductionStudio,source:ProductionSequence){
  const visited=new Set<string>();
  let q=source;
  while(q){
    if(q.session?.script)return q.session.script;
    const id=q.explainer?.sourceId;
    if(!id||visited.has(id))break;
    visited.add(id);
    q=studio.savedSequences?.find(s=>s.id===id)?.sequence;
  }
}
export function timingSources(studio:ProductionStudio,source:ProductionSequence,picture:ProductionSequence,
    assets:ProductionAsset[],context:MotionContext,firstFrame?:number):TimingSources{
  const {fps,frames}=context.request;
  const edit=context.edit?source.overlays?.find(c=>c.id===context.clipId):undefined;
  const speed=edit?clipSpeed(edit):1;
  const zero=frameToAudioSample(context.offsetFrame,fps)-Math.round(sample(edit?.start??0)/speed);
  const length=frameToAudioSample(frames,fps)/speed;
  const rows=sequenceLayout(source.clips,fps);
  const row=rows.find(r=>r.clip.id===context.clipId)??rows.find(r=>Math.round(r.offset*fps)<=context.offsetFrame&&
    context.offsetFrame<Math.round((r.offset+r.duration)*fps));
  const shotId=row?.clip.shotId??row?.clip.bundle?.shotId;
  const shot=studio.shots.find(s=>s.id===shotId);
  const media=new Map(assets.map(a=>[a.id,a]));
  const voices:MotionVoice[]=[];
  const lines:ScriptOption[]=[];
  function add(group:string,key:string,revision:string,text:string,span?:Span,origin=zero){
    if(!text)return;
    const clock={zero:origin,rate:1/speed,from:0,to:maximum,key:'',assetId:''};
    const range=span?syncRange(span,clock,frames,fps):undefined;
    for(const [n,excerpt] of scriptLines(text).entries()){
      const ref={key:key+':'+n,revision,excerpt};
      lines.push({group,ref,...(range?{range}:span?{outside:true}:{})});
    }
  }
  function voice(group:string,key:string,assetId:string,at:number,rate:number,from:number,to:number){
    const a=media.get(assetId);
    if(!a||!['audio','video'].includes(a.kind)||from>=to||at>=to||at+rate*length<=from)return;
    voices.push({media:a,group,ref:{key,assetId,from,to,rate:rate/speed,zero:Math.round(at)}});
  }
  if(shot){
    add('Dialogue','dialogue:'+shot.sceneId+':'+shot.id,'shot',shot.dialogue);
    add('Action','action:'+shot.sceneId+':'+shot.id,'shot',shot.action);
    const b=studio.storyboard?.scenes.find(b=>b.sceneId===shot.sceneId);
    if(b){
      const cut=b.cuts[b.active];
      const index=cut.findIndex(p=>p.shotId===shot.id);
      if(index>=0){
        const head=frameToAudioSample(cut.slice(0,index).reduce((n,p)=>n+p.frames,0),b.fps);
        const extra=firstFrame??source.explainer?.rows.find(r=>'exv_'+r.id===row.clip.id)?.origin?.panelOffset??0;
        const origin=head+frameToAudioSample(extra,fps)+zero-frameToAudioSample(Math.round(row.offset*fps),fps);
        for(const beat of b.beats)if(!beat.shotIds.length||beat.shotIds.includes(shot.id))
          add('Beat','board:'+b.sceneId+':'+beat.id,[b.active,origin,beat.from,beat.to].join(':'),beat.title,beat,origin);
        if(b.master){
          const {assetId,startSample}=b.master;
          const end=sample(media.get(assetId)?.metadata.duration??86400);
          voice('Master','master:'+b.sceneId,assetId,startSample+origin,1,startSample,end);
        }
      }
    }
  }
  for(const b of source.session?.beats??[])add('Beat','beat:'+b.id,[b.from,b.to,zero].join(':'),b.label||b.intent,b);
  const doc=motionScript(studio,source);
  for(const s of doc?.source.scenes??[])for(const sh of s.shots){
    const slot=doc.slots.find(p=>p.shotId===sh.shotId);
    const key=doc.id+':'+(slot?.id??sh.shotId);
    const rev=String(slot?.version??doc.revision);
    add('Narration','narration:'+key,rev,sh.narration);
    add('Dialogue','script:'+key,rev,sh.dialogue);
  }
  for(const p of [...row?.clip.bundle?.draft.prompts??[],...studio.promptAssets??[]]){
    const active=p.revisions.find(r=>r.id===p.active);
    if(active)add('Prompt','prompt:'+p.id,active.id,active.text);
  }
  for(const a of source.audio){
    if(a.cue?.text){
      const span={from:sample(a.offset),to:sample(a.offset+(a.end-a.start)/clipSpeed(a))};
      add('Dialogue','audio:'+a.id,[span.from,span.to,zero].join(':'),a.cue.text,span);
    }
  }
  for(const a of picture.audio){
    const rate=clipSpeed(a),from=sample(a.start);
    voice('Timeline','clip:'+a.id,a.assetId,from+(zero-sample(a.offset))*rate,rate,from,sample(a.end));
  }
  for(const a of assets)if(a.kind==='audio'){
    voice('Library','media:'+a.id,a.id,0,1,0,sample(a.metadata.duration??86400));
  }
  if(row&&media.get(row.clip.assetId)?.kind==='video'){
    const rate=clipSpeed(row.clip),from=sample(row.clip.start);
    voice('Shot','picture:'+row.clip.id,row.clip.assetId,from+(zero-frameToAudioSample(Math.round(row.offset*fps),fps))*rate,
      rate,from,sample(row.clip.end));
  }
  return {lines,voices};
}

export function linkedTiming(cue:MotionCue,ref:CueText|undefined,voice:CueVoice|undefined,words:TranscriptWord[],
  range:CueSpan|undefined,useText:boolean,transcript?:TranscriptRef):MotionCue{
  if(words.length&&(!voice||!range))throw Error('No transcript at this shot.');
  if(words.length>64)throw Error('Select a shorter phrase.');
  const spoken=words.map(w=>w.text).join(' ');
  const text=words.length&&(!ref||spelling(spoken)!==spelling(ref.excerpt))?spoken:ref?.excerpt;
  if(useText&&text?.length>100)throw Error('Select a shorter phrase.');
  const locked=cue.sync?.locked??false;
  return {...cue,...(!locked&&range),...(useText&&text&&{text}),
    sync:{locked,...(ref&&{line:ref}),...(voice&&{voice}),...(words.length>0&&{words,...(transcript&&{transcript})})}};
}
