import type {ProductionAsset} from './assets';
import {frameToAudioSample, fpsFfmpegString, SUPPORTED_FPS, type SequenceFps} from './timebase';

export const MAX_REFERENCES=16, MAX_SHARED_PARTS=8, MAX_EXCERPT=1600;
export const sourceRoles=['composition','timing','performance','dialogue','research'] as const;
export type ReferenceRole=typeof sourceRoles[number];
export const rangeModes=['frame','pair','clip','sound'] as const;
export type RangeMode=typeof rangeModes[number];
// Picture ticks are zero-based project frames. Sound ticks are 48 kHz integers.
// Both ranges are half-open, including when used on a fractional-rate sequence.
export type SampleRequest={
  origin:'library'|'v1'|'cue';
  id?:string;
  mode:RangeMode;
  from:number;
  to:number;
  fps?:SequenceFps;
  camera:boolean;
};
export type SourceSpan=SampleRequest&{
  sourceIds:string[];
  frames:string[];
  movieId?:string;
  audioId?:string;
};
export type DesignReference={
  id:string;
  kind:'video'|'audio'|'document'|'link';
  label:string;
  role:ReferenceRole;
  credit:string;
  locator:string;
  excerpt:string;
  url?:string;
  span?:SourceSpan;
};
export const selectableParts=['time','excerpt','origin'] as const;
export type SharePart=typeof selectableParts[number];
export type SourceGrant={id:string;part:SharePart};
export type SentSource=SourceGrant&Pick<DesignReference,'kind'|'role'>&{content:string};

export function sourceMedia(ref:DesignReference){
  const s=ref.span;
  return s?[...s.sourceIds,...s.frames,s.movieId,s.audioId].filter(Boolean):[];
}
export function mediaSamples(p:SampleRequest){
  return p.mode==='sound'?{from:p.from,to:p.to}:
    {from:frameToAudioSample(p.from,p.fps),to:frameToAudioSample(p.to,p.fps)};
}

const object=(o:unknown,allowed:string[])=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>allowed.includes(k));
const text=(s:unknown,n:number)=>typeof s==='string'&&s.length<=n&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s);
const id=(s:unknown)=>typeof s==='string'&&/^[\w-]{1,128}$/.test(s);
export function linkAllowed(s:string){
  if(!text(s,1200)||!/^https?:\/\//i.test(s)||/\s|\\/.test(s))return false;
  try{const parsed=new URL(s);return !!parsed.hostname&&!parsed.username&&!parsed.password;}catch{return false;}
}
const rangeFields=['mode','origin','id','from','to','fps','camera'];
export function validSample(r:SampleRequest,stored=false){
  if(!object(r,stored?[...rangeFields,'sourceIds','frames','audioId','movieId']:rangeFields)||
    !rangeModes.includes(r.mode)||!['v1','library','cue'].includes(r.origin)||
    (r.origin==='v1'?r.id!==undefined:!id(r.id))||typeof r.camera!=='boolean'||
    !Number.isSafeInteger(r.from)||!Number.isSafeInteger(r.to)||r.from<0||r.to<=r.from||
    (r.mode==='sound'?r.fps!==undefined||r.origin==='v1'||r.camera:
      !SUPPORTED_FPS.includes(r.fps)||r.origin==='cue'||r.camera&&r.mode!=='clip')||
    r.mode==='frame'&&r.to!==r.from+1||r.mode==='pair'&&r.to-r.from<2)return false;
  const span=mediaSamples(r);
  return span.from>=0&&span.to<=14400*48000&&span.to-span.from<=120*48000;
}
export function validReferences(list:DesignReference[],assets:Map<string,ProductionAsset['kind']>){
  if(!Array.isArray(list)||list.length>MAX_REFERENCES)return false;
  const seen=new Set<string>();
  return list.every(r=>{
    if(!object(r,['id','kind','label','role','credit','locator','excerpt','url','span'])||!id(r.id)||seen.has(r.id)||
      !text(r.label,160)||!r.label.trim()||!sourceRoles.includes(r.role)||!text(r.credit,240)||
      !text(r.locator,120)||!text(r.excerpt,MAX_EXCERPT))return false;
    seen.add(r.id);
    if(r.kind==='link')return r.span===undefined&&linkAllowed(r.url);
    if(r.url!==undefined)return false;
    if(r.kind==='document')return r.span===undefined&&!!r.excerpt.trim();
    const s=r.span;
    if(!validSample(s,true)||r.kind!==(s.mode==='sound'?'audio':'video')||
       !Array.isArray(s.sourceIds)||!s.sourceIds.length||s.sourceIds.length>500||
       new Set(s.sourceIds).size!==s.sourceIds.length||!s.sourceIds.every(a=>assets.get(a)==='video'||
         (s.origin==='v1'?assets.get(a)==='image'&&!s.camera:s.mode==='sound'&&assets.get(a)==='audio'))||
       s.origin==='library'&&(s.sourceIds.length!==1||s.sourceIds[0]!==s.id)||
       !Array.isArray(s.frames)||!s.frames.every(a=>assets.get(a)==='image')||
       s.frames.length!==(s.mode==='frame'?1:s.mode==='pair'?2:0))return false;
    if(s.mode==='clip'?assets.get(s.movieId)!=='video':s.movieId!==undefined)return false;
    return s.mode==='sound'||s.camera?assets.get(s.audioId)==='audio':s.audioId===undefined;
  });
}
export function validGrants(v:SourceGrant[]){
  return Array.isArray(v)&&v.length<=MAX_SHARED_PARTS&&v.every(g=>object(g,['id','part'])&&id(g.id)&&
    selectableParts.includes(g.part))&&new Set(v.map(g=>g.id+'/'+g.part)).size===v.length;
}
export function timingText(s:SourceSpan){
  const n=mediaSamples(s);
  const frames=s.mode==='sound'?'':'['+s.from+', '+s.to+') frames @ '+fpsFfmpegString(s.fps)+' fps · ';
  return frames+'['+n.from+', '+n.to+') samples @ 48000 Hz';
}
// The server reconstructs only the specific fields selected, from the saved version.
// Keep identifiers local. Never send automatic filenames, paths or unseen URL contents.
export function shareSources(sources:DesignReference[],grants:SourceGrant[]):SentSource[]{
  if(!validGrants(grants))throw Error('Check the message and selected attachments.');
  return grants.map(({id,part})=>{
    const r=sources.find(x=>x.id===id);
    const content=r&&(part==='time'?r.span&&timingText(r.span):part==='excerpt'?r.excerpt:
      [r.url,r.locator,r.credit].filter(Boolean).join(' · '));
    if(!content?.trim())throw Error('The design or assistant changed. Review this request again.');
    return {id,part,kind:r.kind,role:r.role,content};
  });
}
