import type {PlanIssue} from '../models/shootingCompiler';
import {ui} from '../i18n';
import type {ShootingModelCapability} from '../models/shootingModels';
import {videoTask,type VideoTask} from '../models/shootingVideoRoutes';

export const tasks:VideoTask[]=['reference','edit','extend','motion','replace','frames'];
export function issueText(issue:PlanIssue) {
  return issue.display ? ui(...issue.display) : ui(issue.message);
}
export function taskName(task:VideoTask) {
  switch(task){
    case 'reference':return ui('Generate from references');
    case 'frames':return ui('Start + End');
    case 'edit':return ui('Edit source video');
    case 'extend':return ui('Extend video');
    case 'motion':return ui('Transfer motion');
    case 'replace':return ui('Replace actor');
  }
}
export function taskHint(model:ShootingModelCapability) {
  if(model.mediaOnly)return videoTask(model)==='replace'
    ?ui('Replace the actor in one clip with the character in one image. No prompt is sent.')
    :ui('Animate one character image with motion from one clip. No prompt is sent.');
  if(model.logicalId==='veo-3.1')return ui('Up to three reference images for 8s, or start/end frames. No source video.');
  if(model.logicalId==='happyhorse/video-edit')return ui('One clip, 3–15s. Up to five images. Keep source audio when possible.');
  switch(videoTask(model)){
    case 'extend':return ui('Only the continuation is returned. Place it after the source clip.');
    case 'edit':return ui('One source clip. Automatic length and source framing.');
    case 'motion':return ui('One subject image and one motion clip. Follow the video orientation.');
    case 'frames':return ui('Start frame required. End frame optional.');
    default:return ui('Guide a new shot. Exact performance is not guaranteed.');
  }
}
export function shootingVideoLabel(model:ShootingModelCapability) {
  const {name,maxVideos,minClipSec,maxClipSec,maxTotalVideoSec}=model;
  const limits = !maxVideos ? ui('No video reference')
    : maxVideos===1 && maxClipSec ? (minClipSec?ui('One clip · {0}–{1}s',minClipSec,maxClipSec):ui('One clip · up to {0}s',maxClipSec))
    : ui('Video reference · {0} clips · {1}–{2}s each · {3}s total',maxVideos,minClipSec,maxClipSec,maxTotalVideoSec);
  return name+' — '+limits;
}
export function videoOption(model:ShootingModelCapability,incompatible:boolean) {
  return incompatible?'⚠ '+shootingVideoLabel(model)+' · '+ui('Incompatible'):shootingVideoLabel(model);
}
