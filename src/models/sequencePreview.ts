import {geometryRecipe} from './geometry';
import type {ProductionStudio,SequenceClip} from './assets';
import {audioTrackKey} from './sessionPlayback';
import {hasClipColor,normalizeClipColor} from './colorPresets';
import {audioTrackIndex,projectTrackVisibility,isTrackAudible,overlayTrackIndex,sequenceDuration,timelineTotalDuration,videoTrackKey} from './sequence';
type Sequence=ProductionStudio['sequence'];
// Only fields that affect the low-resolution preview. Project saves, selection,
// clip identity, markers and locking do not invalidate rendered pixels or sound.
export function previewRecipe(sequence:Sequence){
 sequence=projectTrackVisibility(sequence);
 const stage=(c:SequenceClip,key:string)=>{
   const strip=sequence.trackStates?.[key];
   return c.submix||c.clipGainDb||c.mixRamps?.length||strip?.pan||strip?.department||strip?.fader!==undefined&&strip.fader!==1?
     {mixer:[c.clipGainDb??0,c.mixRamps??[],strip?.fader??1,strip?.pan??0,strip?.department??'',c.submix]}:{};
 };
 const v1Audible=isTrackAudible('V1',sequence.trackStates);
 const videoDuration=sequenceDuration(sequence.clips,sequence.fps);
 const totalDuration=timelineTotalDuration(sequence);
 return {
  ratio:sequence.ratio,fps:sequence.fps,
  ...(totalDuration>videoDuration+1e-6?{totalDuration}:{}),
  clips:sequence.clips.map(c=>({...stage(c,'V1'),assetId:c.assetId,...geometryRecipe(c),...(c.disabled?{disabled:true}:{}),...(c.takePart?{frames:c.takePart.frames,fullFrames:c.takePart.fullFrames}:{}),volumeKeys:c.volumeKeys,panKeys:c.panKeys,audioPan:c.audioPan??0,...(c.pitchSemitones?{pitchSemitones:c.pitchSemitones}:{}),start:c.start,end:c.end,...(c.offset!==undefined?{offset:c.offset}:{}),volume:!v1Audible||c.muted?0:c.volume,...(c.gapBridge?{gapBridge:true}:{}),matchPrevious:c.matchPrevious!==false,speed:c.speed??1,flipX:!!c.flipX,flipY:!!c.flipY,scale:c.scale??1,x:c.x??0,y:c.y??0,fadeIn:c.fadeIn??0,fadeOut:c.fadeOut??0,...(c.keyframes?.length?{keyframes:[...c.keyframes].sort((a,b)=>a.time-b.time)}:{}),...(c.motion&&c.motion!=='none'?{motion:c.motion}:{}),...(hasClipColor(c.color)?{color:normalizeClipColor(c.color)}:{}),...(c.transitionIn?{transitionIn:c.transitionIn}:{})})),
  ...(sequence.overlays?.length?{overlays:sequence.overlays.map(ov=>{const track=overlayTrackIndex(ov);const trackAudible=isTrackAudible(videoTrackKey(track),sequence.trackStates);return {...stage(ov,videoTrackKey(track)),assetId:ov.assetId,...geometryRecipe(ov),...(ov.disabled?{disabled:true}:{}),...(ov.takePart?{frames:ov.takePart.frames}:{}),volumeKeys:ov.volumeKeys,panKeys:ov.panKeys,audioPan:ov.audioPan??0,...(ov.pitchSemitones?{pitchSemitones:ov.pitchSemitones}:{}),start:ov.start,end:ov.end,offset:ov.offset,...(track!==0?{track}:{}),opacity:ov.opacity??1,volume:!trackAudible||ov.muted?0:ov.volume,speed:ov.speed??1,flipX:!!ov.flipX,flipY:!!ov.flipY,scale:ov.scale??1,x:ov.x??0,y:ov.y??0,fadeIn:ov.fadeIn??0,fadeOut:ov.fadeOut??0,...(ov.keyframes?.length?{keyframes:[...ov.keyframes].sort((a,b)=>a.time-b.time)}:{}),...(ov.motion&&ov.motion!=='none'?{motion:ov.motion}:{}),...(hasClipColor(ov.color)?{color:normalizeClipColor(ov.color)}:{})};})}:{}),
  ...(sequence.titles?.length?{titles:sequence.titles.map(t=>({text:t.text,offset:t.offset,duration:t.duration,style:t.style,fontSize:t.fontSize??36,color:t.color||'#ffffff',bgColor:t.bgColor||'#000000',bgOpacity:t.bgOpacity??0.65,x:t.x??0,y:t.y??0,fadeIn:t.fadeIn??0,fadeOut:t.fadeOut??0}))}:{}),
  ...(sequence.adjustments?.length?{adjustments:sequence.adjustments.map(a=>({offset:a.offset,duration:a.duration,opacity:a.opacity??1,color:normalizeClipColor(a.color)}))}:{}),
  ...((sequence.audioMix?.duckMusicUnderVoice||sequence.audioMix?.normalizeLoudness)?{audioMix:{duckMusicUnderVoice:!!sequence.audioMix.duckMusicUnderVoice,normalizeLoudness:!!sequence.audioMix.normalizeLoudness}}:{}),
  audio:sequence.audio.filter(c=>!c.muted&&isTrackAudible(audioTrackKey(c),sequence.trackStates)).map(c=>({...stage(c,audioTrackKey(c)),...(c.audioPart?{department:c.audioPart.department,embedded:c.audioPart.embedded}:{}),assetId:c.assetId,...(c.disabled?{disabled:true}:{}),volumeKeys:c.volumeKeys,panKeys:c.panKeys,audioPan:c.audioPan??0,...((c.speed??1)!==1?{speed:c.speed}:{}),...(c.pitchSemitones?{pitchSemitones:c.pitchSemitones}:{}),track:audioTrackIndex(c),start:c.start,end:c.end,volume:c.volume,offset:c.offset,fadeIn:c.fadeIn??0,fadeOut:c.fadeOut??0,...(c.eqPreset&&c.eqPreset!=='flat'?{eqPreset:c.eqPreset}:{})})),
 };
}

// Explicit client/server contract: stale dev servers must not deliver a normal-speed
// preview under a retimed timeline signature.
export const sequencePreviewProtocol=15;
export const previewRecipeSignature=(sequence:Sequence)=>JSON.stringify(previewRecipe(sequence));
export const previewRestartMessage='The running Preview server is out of date. Restart Kai Media Studio (stop the server, then npm run dev) and try again.';
export function previewDurationMatches(actual:unknown,expected:number,fps:number){
  return typeof actual==='number'&&Number.isFinite(actual)&&Math.abs(actual-expected)<=1/fps+0.005;
}
export function previewContractError(job:any,sequence:Sequence,expectedDuration:number):string|null{
  if(job?.previewProtocol!==sequencePreviewProtocol)return previewRestartMessage;
  if(job.recipeSignature!==previewRecipeSignature(sequence))return 'Preview does not match the current timeline. Rebuild the preview.';
  if(job.status==='completed'&&(!job.url||!previewDurationMatches(job.renderedDuration,expectedDuration,sequence.fps)))return 'Preview duration does not match the current timeline. Rebuild the preview.';
  return null;
}
