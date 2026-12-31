import {fields,integer,line} from './motionData';
import {validAnimation,type AnimationPicture} from './animationScene';
import {availableNarrator,validNarrator,type Narrator,type SpeechModel} from './narration';
import {SUPPORTED_FPS,type SequenceFps} from './timebase';
import {MAX_MOTION_SECONDS} from './motion';

export type DirectorInput={
  kind:'article'|'shot'|'voice';article:string;fps:SequenceFps;width:number;height:number;
  narrator:Narrator;previous?:AnimationPicture;count?:number;
};
export type DirectorReview=DirectorInput&{models:SpeechModel[]};
export type DirectedShot={title:string;narration:string;seconds:number;html:string;js:string};
export type DirectedFilm={title:string;shots:DirectedShot[];narrator:Narrator};
export const invalidFilm='The assistant returned an incomplete film. Try a shorter article or fewer shots.';
export const invalidScene='Unsupported animation source. Ask for a single canvas with simple HTML layers.';
export const invalidVoice='The chosen voice is unavailable. Review the narration settings.';
export const maxArticleLength=24000;
export const maxDirectedShots=24;
export function validDirector(v:any):v is DirectorInput{
  return fields(v,['kind','article','fps','width','height','narrator',...(v?.previous!==undefined?['previous']:[]),...(v?.count!==undefined?['count']:[])])&&
    (v.count===undefined||v.kind==='article'&&integer(v.count,1,maxDirectedShots))&&
    ['article','shot','voice'].includes(v.kind)&&typeof v.article==='string'&&v.article.trim().length>0&&
    v.article.length<=maxArticleLength&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v.article)&&SUPPORTED_FPS.includes(v.fps)&&
    integer(v.width,1,32768)&&integer(v.height,1,32768)&&validNarrator(v.narrator)&&
    (v.kind!=='voice'||v.narrator.mode==='agent')&&
    (v.previous===undefined||v.kind==='shot'&&validAnimation(v.previous));
}
export function directorReview(v:DirectorInput,inventory:SpeechModel[]):DirectorReview{
  if(!availableNarrator(v.narrator,inventory))throw Error(invalidVoice);
  const n=v.narrator;
  const locale=/^(ไทย|ภาษาไทย|thai|th(?:-th)?)$/i.test(n.language.trim())?'th':
    /^(อังกฤษ|ภาษาอังกฤษ|english|en(?:-\w+)?)$/i.test(n.language.trim())?'en':'';
  const models=n.mode==='agent'?inventory.filter(m=>!n.modelId||m.id===n.modelId).flatMap(m=>{
    if(m.id!=='macos'||!locale)return [m];
    const voices=m.voices.filter(v=>v.label.includes(' · '+locale+'-'));
    return voices.length?[{...m,voices,defaultVoice:voices[0].value}]:[];
  }):[];
  if(n.mode==='agent'&&!models.length)throw Error(invalidVoice);
  return {...v,models};
}
const title=(v:any)=>line(v,100)&&!!v.trim();
// A wrapped line of prose is still one cue. Keep code and speaker IDs byte-for-byte.
const prose=(v:any)=>typeof v==='string'?v.replace(/[\r\n\t]+/g,' ').trim():v;
export function parseFilm(text:string,review:DirectorReview):{answer:string;drafts:[];film:DirectedFilm}{
  let data:any;
  try{
    if(text.length>110000)throw Error();
    data=JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
  }catch{throw Error(invalidFilm);}
  if(data&&typeof data==='object'){
    if('answer' in data)data.answer=prose(data.answer);
    if('title' in data)data.title=prose(data.title);
  }
  if(!fields(data,['answer','title','voice','shots'])||!line(data.answer,1200)||!title(data.title)||
    !fields(data.voice,['modelId','speaker','style'])||!line(data.voice.modelId,150)||!line(data.voice.speaker,96)||
    !line(data.voice.style,240)||!Array.isArray(data.shots)||data.shots.length>maxDirectedShots||
    (review.kind==='voice'?data.shots.length!==0:review.kind==='shot'?data.shots.length!==1:review.count?data.shots.length!==review.count:!data.shots.length))throw Error(invalidFilm);
  const {voice,shots}=data;
  let narrator=review.narrator;
  if(narrator.mode==='agent'){
    const model=review.models.find(m=>m.id===voice.modelId);
    const speaker=model?.voices.find(v=>v.value===voice.speaker)??model?.voices.find(v=>v.label.split(' — ')[0]===voice.speaker);
    if(!speaker)throw Error(invalidVoice);
    narrator={...narrator,mode:'manual',modelId:model.id,voice:speaker.value,style:narrator.style||voice.style};
    if(!availableNarrator(narrator,review.models))throw Error(invalidVoice);
  }
  for(const shot of shots){
    if(!fields(shot,['title','narration','seconds','html','js']))throw Error(invalidFilm);
    shot.title=prose(shot.title);shot.narration=prose(shot.narration);
    if(!title(shot.title)||!line(shot.narration,500)||
      !shot.narration.trim()||!Number.isFinite(shot.seconds)||shot.seconds<1||shot.seconds>MAX_MOTION_SECONDS)throw Error(invalidFilm);
    if(!validAnimation({kind:'animation',html:shot.html,js:shot.js}))throw Error(invalidScene);
  }
  return {answer:data.answer||data.title,drafts:[],film:{title:data.title,shots,narrator}};
}
