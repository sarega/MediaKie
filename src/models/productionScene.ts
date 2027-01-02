import {validStageSpec,type StageSpec} from './stageSpec';
import {fields,integer} from './motionData';
import type {ProductionAsset} from './assets';

// Only preset-specific, finite values. The renderer converts sRGB to linear RGB.
// Film clock, isolation flags and render arguments never come from a proposal.
export const sceneControls={
  x:{label:'Subject X',min:-1,max:1,step:.01,unit:'m'},
  turn:{label:'Yaw',min:-90,max:90,step:1,unit:'°'},
  width:{label:'Width',min:.7,max:1.3,step:.01,unit:'×'},
  height:{label:'Camera height',min:.35,max:3.2,step:.01,unit:'m'},
  truck:{label:'Camera travel',min:-4,max:4,step:.1,unit:'m'},
  fov:{label:'Vertical field of view',min:21,max:55,step:1,unit:'°'},
  key:{label:'Key light X',min:-4,max:4,step:.1,unit:'m'}
} as const;
export type SceneControl=keyof typeof sceneControls;
export const controlNames=Object.keys(sceneControls) as SceneControl[];
export const presetTitles={runabout:'Electric runabout',room:'Reading room'} as const;
export type PresetName=keyof typeof presetTitles;
export type PresetSpec={version:1;preset:PresetName;color:string}&Record<SceneControl,number>;
export function defaultPreset(preset:PresetName):PresetSpec{
  return {version:1,preset,x:0,width:1,height:1.52,fov:32,key:-2.7,...(preset==='room'?
    {color:'#198C88',turn:-12,truck:-1.8}:{color:'#E85A28',turn:-22,truck:2.6})};
}
export function validPresetSpec(v:any):v is PresetSpec{
  return fields(v,['version','preset','color',...controlNames])&&v.version===1&&
    typeof v.preset==='string'&&Object.hasOwn(presetTitles,v.preset)&&typeof v.color==='string'&&/^#[A-Fa-f0-9]{6}$/.test(v.color)&&
    controlNames.every(k=>Number.isFinite(v[k])&&v[k]>=sceneControls[k].min&&v[k]<=sceneControls[k].max);
}
export const sceneProfiles={
  still:{title:'Preview still',width:960,height:540,spp:2,ext:'png'},
  previs:{title:'Previs',width:960,height:540,spp:2,ext:'mp4'},
  quality:{title:'High quality',width:1280,height:720,spp:8,ext:'mp4'},
  final:{title:'Final',width:1920,height:1080,spp:24,ext:'mp4'},
  glb:{title:'Static model',width:0,height:0,spp:0,ext:'glb'}
} as const;
export type SceneProfile=keyof typeof sceneProfiles;
export type SceneSpec=PresetSpec|StageSpec;
export type SceneRef={id:string;revision:number};
export type SceneSource=SceneRef&{
  version:1;baseRevision:number;sequenceId:string;savedAt:string;spec:SceneSpec;
  codeDigest:string;digest:string;engine?:string;origin?:{jobId:string;proposalId:string};
};
export type SceneOutput={
  version:1;source:SceneRef;digest:string;jobId:string;engine:string;stamp:string;binaryDigest:string;
  role:'previs'|'still'|'model'|'final';profile:SceneProfile;frames:number;frame:number;fps:number;spp:number;
};
export const sceneSourceId=(v:any):v is SceneRef=>fields(v,['id','revision'])&&typeof v.id==='string'&&
  /^scene_[a-f0-9-]{36}$/.test(v.id)&&integer(v.revision,1,10000);
export function sceneEngine(s:SceneSource,assets:ProductionAsset[]){
  // Early projects recorded the engine on the linked derivative only.
  return s.engine??assets.find(a=>a.sceneRender?.source.id===s.id&&
    a.sceneRender.source.revision===s.revision&&a.sceneRender.digest===s.digest)?.sceneRender.engine??'unversioned';
}
export const sceneLength=(spec:SceneSpec)=>spec.preset==='camera'?{fps:spec.fps,frames:spec.frames}:{fps:24,frames:48};
export const sceneTitle=(spec:SceneSpec)=>spec.preset==='camera'?'Camera Lab':presetTitles[spec.preset];
export const validSceneSpec=(v:unknown):v is SceneSpec=>validPresetSpec(v)||validStageSpec(v);
export function presetFromPrompt(prompt:unknown):PresetName|undefined{
  if(typeof prompt!=='string')return;
  const selector=prompt.trim().toLowerCase().replace(/\s+/g,' ');
  if(['bloodshot runabout','bloodshot รถไฟฟ้า'].includes(selector))return 'runabout';
  if(['bloodshot reading room','bloodshot ห้องอ่านหนังสือ'].includes(selector))return 'room';
}
