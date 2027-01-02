import {isAceSong,isDec28Transcription} from './dec28';
import {decompositionModelId} from './december';
import {museVideoId,museWorkflows} from './museVideo';
import type {AIModel} from '../types';
export type Workflow = 'all'|'text-to-image'|'image-to-image'|'image-edit'|'text-to-video'|'image-to-video'|'text-to-speech'|'text-to-music'|'score-transcription'|'speech-to-text'|'lip-sync'|'reference'|'frames'|'video-to-video'|'extend'|'tools'|'image-to-3d'|'mesh-to-texture';
export const WORKFLOWS: {id:Workflow;label:string;hint:string;modality:'image'|'video'|'audio'|'music'|'3d'|'all'}[] = [
 {id:'all',label:'All workflows',hint:'Browse every workflow',modality:'all'},
 {id:'text-to-image',label:'Text → Image',hint:'Describe the image you want to create.',modality:'image'},
 {id:'image-to-image',label:'Image → Image',hint:'Add an image to transform or use as a visual reference.',modality:'image'},
 {id:'image-edit',label:'Edit image',hint:'Add an image, then describe your changes.',modality:'image'},
 {id:'text-to-video',label:'Text → Video (T2V)',hint:'Create a video from a prompt. Choose Image → Video to animate a still.',modality:'video'},
 {id:'text-to-music',label:'Text → Music',hint:'Describe the song and optionally enter lyrics or a score.',modality:'music'},
 {id:'score-transcription',label:'Audio → Score',hint:'Upload a recording to transcribe to ABC and MIDI.',modality:'music'},
 {id:'speech-to-text',label:'Speech → Text',hint:'Upload audio or video and choose transcription or translation.',modality:'audio'},
 {id:'lip-sync',label:'Audio + image → Lip Sync',hint:'Supply a portrait and source speech audio.',modality:'video'},
 {id:'text-to-speech',label:'Text → Speech',hint:'Write the words to speak, then direct the voice with a speaking style.',modality:'audio'},
 {id:'image-to-video',label:'Image → Video (I2V)',hint:'Add a starting image, then describe how it should move.',modality:'video'},
 {id:'reference',label:'Reference → Video',hint:'Use reference images to guide subjects or style; they need not be the opening frame.',modality:'video'},
 {id:'frames',label:'First + Last Frame',hint:'Add a starting frame and an ending frame to guide the transition.',modality:'video'},
 {id:'video-to-video',label:'Video → Video',hint:'Add a source clip to transform.',modality:'video'},
 {id:'extend',label:'Extend video',hint:'Continue an existing clip or provider task.',modality:'video'},
 {id:'image-to-3d',label:'Image → 3D',hint:'Supply a front image and optional additional views.',modality:'3d'},
 {id:'mesh-to-texture',label:'Mesh → Texture',hint:'Supply an untextured GLB and photos of the same object.',modality:'3d'},
 {id:'tools',label:'Upscale / Tools',hint:'Utilities such as upscaling and background removal.',modality:'all'},
];
export function primaryWorkflow(model:AIModel): Workflow {
 if(model.musicWorkflow)return model.musicWorkflow;
 if(isAceSong(model.id))return 'text-to-music';
 if(isDec28Transcription(model.id))return model.id.startsWith('ace-')?'score-transcription':'speech-to-text';
 if(model.id==='infinitalk/from-audio')return 'lip-sync';
 if(model.id==='wan/2-7-r2v')return 'reference';
 if (model.id.endsWith('mesh-to-texture'))return 'mesh-to-texture';
 if (/upscale|get-4k|get-1080p|remove-background|remove-bg/i.test(model.id+' '+model.name))return 'tools';
 if (/extend/.test(model.id))return 'extend';
 if (/reference-to-video/.test(model.id))return 'reference';
 if (/transition/.test(model.id))return 'frames';
 if(model.category==='text-to-audio')return 'text-to-speech';
 if(model.category==='text-to-text')return 'tools';
 return model.category;
}
export function workflowDefaults(model:AIModel, workflow:Workflow): Record<string,unknown> {
 if (!model.id.startsWith('happywan/')) return {};
 if (workflow === 'video-to-video') return {reference_task_type:'edit',aspect_ratio:'adaptive',duration:-1};
 if (workflow === 'extend') return {reference_task_type:'extend',aspect_ratio:'adaptive'};
 if (workflow === 'reference') return {reference_task_type:'reference'};
 return {};
}
export function supportsWorkflow(model:AIModel, workflow:Workflow) {
 if(model.id===decompositionModelId)return false;
 if(workflow==='all')return true;
 if(model.id===museVideoId)return museWorkflows.includes(workflow);
 const primary=primaryWorkflow(model);
 if(model.id.startsWith('happywan/') && ['image-to-video','video-to-video','extend'].includes(workflow))return true;
 if(workflow==='reference')return primary==='reference' || model.category.includes('video') && (model.params||[]).some(p=>p.type==='file' && /reference.*image|image.*reference/.test(p.key));
 if(workflow==='frames')return primary==='frames' || model.category.includes('video') && (model.params||[]).some(p=>/last_frame|end_frame|tail_image/.test(p.key));
 return primary===workflow;
}
export function firstImageParameter(model:AIModel, workflow:Workflow) {
 const imageParams=(model.params||[]).filter(p=>p.type==='file' && p.accept?.includes('image'));
 if(model.id===museVideoId&&workflow==='image-to-video')return imageParams.find(p=>p.key==='reference_image_urls');
 if(workflow==='reference')return imageParams.find(p=>/reference/.test(p.key)) || (primaryWorkflow(model)==='reference' ? imageParams[0] : undefined);
 return (model.id==='pixverse-v7/image-to-video'?imageParams.find(p=>p.key==='image_urls'):undefined) || imageParams.find(p=>/first_frame|start_frame/.test(p.key)) || (['image-to-image','image-edit'].includes(model.category) ? imageParams.find(p=>p.multiple && p.key===model.imageInputKey) : undefined) || (!model.supportsImageUpload ? imageParams.find(p=>!/last_frame|end_frame|mask/.test(p.key)) : undefined);
}
