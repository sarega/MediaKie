import type {ShootingModelCapability as Cap} from './shootingModels';
import {isKlingMotion,isPerformanceSource,isWanAnimate,performanceDocs,performanceImageKey,
  performanceImageMB,performanceModels,performanceVideoKey,performanceVideoMB} from './performanceVideo';

export type VideoTask='reference'|'frames'|'edit'|'extend'|'motion'|'replace';
export function videoTask(cap:Cap):VideoTask {
  return cap.videoTask ?? 'reference';
}

// Keep a workflow-specific ID in the director state and take. All variants
// of the same provider model still share the Model Manager ID and pricing.
export function videoRoutes(base:readonly Cap[]):Cap[] {
  const prime=base.find(c=>c.logicalId==='happywan/video-prime')!;
  const wan=base.find(c=>c.logicalId==='wan/3-0-video')!;
  const standard:Cap={...prime,logicalId:'happywan/video',registryModelId:'happywan/video',
    name:'HappyWan Video',endpoint:'market/happywan/video',supportedResolutions:['480P','720P','1080P']};
  const wanPrime:Cap={...wan,logicalId:'wan/3-0-video-prime',registryModelId:'wan/3-0-video-prime',
    name:'Wan 3.0 Video Prime',endpoint:'market/wan/3-0-video-prime'};
  const veo:Cap={
    logicalId:'veo-3.1',registryModelId:'veo-3.1',provider:'Kie',modality:'video',
    name:'Veo 3.1 Lite',endpoint:performanceDocs['veo-3-1'],schemaRevision:'2027-01-01',schemaStatus:'verified',
    maxImages:3,maxVideos:0,maxAudio:0,maxImageBytes:30e6,supportsFirstLast:true,firstLastMutuallyExclusiveWithRefs:true,
    tagPrefix:'',tagNames:prime.tagNames,supportedDurations:[4,6,8],supportedResolutions:['720p','1080p','4k'],
    defaultResolution:'720p',maxPromptChars:20000,nativeFields:['generationType','duration','aspectRatio','resolution'],
  };
  const edits=[prime,standard].flatMap(c=>(['edit','extend'] as const).map((task):Cap=>({
    ...c,logicalId:c.logicalId+'/'+task,name:c.name+(task==='edit'?' · Edit':' · Extend'),
    videoTask:task,minVideos:1,maxVideos:1,supportsFirstLast:false,
    durationPolicy:task==='edit'?'auto':'requested',
    nativeFields:['reference_task_type','aspect_ratio','duration','resolution'],
  })));
  const performance:Cap[]=[{id:'happyhorse/video-edit',name:'HappyHorse Video Edit'},...performanceModels]
    .map(({id,name}):Cap=>{
      const kling=isKlingMotion(id),animate=isWanAnimate(id),move=id.endsWith('-move');
      return {
        logicalId:id,registryModelId:id,name,provider:'Kie',modality:'video',endpoint:performanceDocs[id],
        schemaRevision:'2027-01-01',schemaStatus:'verified',
        videoTask:kling||move?'motion':animate?'replace':'edit',
        minImages:kling||animate?1:0,maxImages:kling||animate?1:5,minVideos:1,maxVideos:1,maxAudio:0,
        maxImageBytes:performanceImageMB(id)*1e6,maxVideoBytes:performanceVideoMB(id)*1e6,
        minClipSec:animate?undefined:3,maxClipSec:kling||animate?30:15,maxTotalVideoSec:kling||animate?30:15,
        supportsFirstLast:false,firstLastMutuallyExclusiveWithRefs:true,tagPrefix:'',tagNames:prime.tagNames,
        durationPolicy:'source',mediaOnly:animate,maxPromptChars:kling?2500:5000,
        supportedResolutions:animate?(move?['720p']:['480p','580p','720p']):['720p','1080p'],
        defaultResolution:animate&&!move?'480p':'720p',
        nativeFields:kling?['mode','character_orientation']:animate?['resolution']:['resolution','audio_setting'],
      };
    });
  return [...base,standard,wanPrime,veo,...edits,...performance];
}

// Keep the compiler's canonical slot order through validation, URL replacement
// and range preparation. Scalar inputs cannot be implicitly reduced from lists.
export type MediaField={key:string;single:boolean};
export function videoField(cap:Cap,kind:'image'|'video'|'audio'|'first'|'last'):MediaField {
  const id=cap.registryModelId;
  if(kind==='first'||kind==='last')return {
    key:id==='veo-3.1'?(kind==='first'?'veo_start_frame_url':'veo_end_frame_url'):kind+'_frame_url',single:true};
  if(id==='veo-3.1'&&kind==='image')return {key:'veo_reference_image_urls',single:false};
  if(isPerformanceSource(id)&&kind!=='audio')return {
    key:kind==='video'?performanceVideoKey(id):performanceImageKey(id),
    single:isWanAnimate(id)||(id==='happyhorse/video-edit'&&kind==='video'),
  };
  return {key:'reference_'+kind+'_urls',single:false};
}
