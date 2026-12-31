import type {AIModel} from '../types';
import type {ProductionAsset} from './assets';
import {createLocalId} from '../lib/localId';
import {validPlan,type ShootingPlan,type ReferenceRegion,type ReferenceTrack} from './shooting';

// Public preset identifiers from https://docs.kie.ai/market/elevenlabs/text-to-dialogue-v3
export const presets: [string,string][]=[["Adam","pNInz6obpgDQGcFmaJgB"],["Alice","Xb7hH8MSUJpSbSDYk0k2"],["Bill","pqHfZKP75CvOlQylNhV4"],["Brian","nPczCjzI2devNBz1zQrb"],["Callum","N2lVS1w4EtoT3dr4eOWO"],["Charlie","IKne3meq5aSn9XLyUdCD"],["Chris","iP95p4xoKVk53GoZ742B"],["Daniel","onwK4e9ZLuTAKqWW03F9"],["Eric","cjVigY5qzO86Huf0OWal"],["George","JBFqnCBsd6RMkjVDRZzb"],["Harry","SOYHLrjzK2X1ezoPC6cr"],["Jessica","cgSgspJ2msm6clMCkdW9"],["Laura","FGY2WhTYpPnrIDTdsKH5"],["Liam","TX3LPaxmHKxFdv7VOQHJ"],["Lily","pFZP5JQG7iQjIQuC4Bku"],["Matilda","XrExE9yKIg1WjnnlVkGX"],["River","SAz9YHcvj6GT2YYXdXww"],["Roger","CwhRBWXzGAHq8TQ4Fs17"],["Sarah","EXAVITQu4vr4xnSDxMaL"],["Will","bIHbv24MWmeRgasZH58o"]];
export const dialogueId='elevenlabs/text-to-dialogue-v3';
export const isVoiceModel=(m:AIModel)=>m.familyId==='elevenlabs-tts'||m.familyId==='google-gemini-tts';
export const voiceParam=(m:AIModel)=>m.params.find(p=>p.key==='voice'||p.key==='voice_name');
export function voiceOptions(m:AIModel){
  return voiceParam(m)?.options?.map(o=>({label:o.label,value:String(o.value)}))??presets.map(([label,value])=>({label,value}));
}
export const defaultVoice=(m:AIModel)=>String(voiceParam(m)?.defaultValue||voiceOptions(m)[0]?.value||'');
export const supportsTuning=(m:AIModel)=>m.params.some(p=>p.key==='similarity_boost');
export function voiceInput(m:AIModel,text:string,voice:string,cast:string[],options:{style?:string;temperature?:number;stability?:number;similarity?:number;expression?:number;speed?:number}={}):Record<string,any>{
  if(m.familyId==='google-gemini-tts')return {voice_name:voice,style:options.style?.trim()||'Warm, natural and clear.',temperature:options.temperature??1};
  const stability=options.stability??0.5;
  if(m.id===dialogueId){
    const dialogue=text.split(/\r?\n/).map((line,i)=>({text:line.trim(),voice:cast[i]||voice})).filter(t=>t.text);
    return {voice,stability,dialogue:JSON.stringify(dialogue)};
  }
  return {voice,stability,...(supportsTuning(m)?{similarity_boost:options.similarity??0.75,style:options.expression??0,speed:options.speed??1}:{})};
}

export function addBoardMedia(plan:ShootingPlan,assets:ProductionAsset[],asset:ProductionAsset,start:number,seconds:number,usage:'preview'|'reference'='reference'){
  const audio=asset.kind==='audio';
  const duration=audio?asset.metadata.duration:seconds;
  if((!audio&&asset.kind!=='image')||!Number.isFinite(duration)||duration<=0)throw Error('Check the source duration.');
  const end=start+(audio?Math.floor(duration*plan.fps+1e-6):Math.round(duration*plan.fps));
  if(end<=start)throw Error('Media is shorter than one frame.');
  const role=audio?'Dialogue':'Storyboard';
  const label=audio?(usage==='reference'?'Audio Ref':'Voice guide'):'Animatic';
  const region:ReferenceRegion={id:createLocalId(),kind:'media',usage,...(usage==='preview'?{previewOnly:true}:{}),assetIds:[asset.id],inFrame:start,outFrame:end,sourceIn:0,...(audio?{sourceDuration:duration}:{})};
  const lane=plan.tracks.find(t=>t.role===role&&t.label===label&&!t.locked&&!t.mute&&!t.regions.some(r=>r.inFrame<end&&r.outFrame>start));
  if(!lane&&plan.tracks.some(t=>t.role===role&&t.label===label&&!t.mute))throw Error('This lane is locked or occupied. Move the playhead or move the previous guide first.');
  const track:ReferenceTrack=lane?{...lane,regions:[...lane.regions,region].sort((a,b)=>a.inFrame-b.inFrame)}:
    {id:createLocalId(),label,role,locked:false,solo:false,mute:false,color:audio?'#c4b5fd':'#2dd4bf',regions:[region]};
  const next={...plan,durationFrames:Math.max(plan.durationFrames,end),tracks:lane?plan.tracks.map(t=>t===lane?track:t):[...plan.tracks,track]};
  if(!validPlan(next,plan.fps,assets))throw Error('Unable to add this guide. Check the timeline and source.');
  return next;
}
