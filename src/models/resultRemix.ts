import type {AIModel,GenerationLog,ModelParamConfig} from '../types';
import {modelKey} from './preferences';
import {remixDraft} from './creationDraft';
import {firstImageParameter,supportsWorkflow,type Workflow} from './workflows';

export type ResultRemixRole='image'|'first'|'reference';
export type ResultRemixTarget={model:AIModel;workflow:Workflow;param?:ModelParamConfig};

// Use only an enabled model with a real image input for the requested role.
// Prefer the original model, then its family, then the user's active compatible model.
export function resultRemixTarget(models:AIModel[],role:ResultRemixRole,original?:AIModel,preferred?:AIModel):ResultRemixTarget|undefined{
 const workflow:Workflow=role==='image'?'image-to-image':role==='first'?'image-to-video':'reference';
 const candidates=models.flatMap(model=>{
   if(!supportsWorkflow(model,workflow)||/decompos|upscale|segment/i.test(model.id+' '+model.name))return [];
   const param=firstImageParameter(model,workflow);
   if(!param&&!model.supportsImageUpload)return [];
   return [{model,workflow,param}];
 });
 const exact=(model?:AIModel)=>model&&candidates.find(x=>modelKey(x.model)===modelKey(model));
 return exact(original)|| (original?.familyId?candidates.find(x=>x.model.familyId===original.familyId):undefined) ||exact(preferred)||candidates[0];
}

// Remix is intentionally not a recipe replay: retain only compatible controls,
// discard old source slots and task dependencies, then attach the selected output.
export function resultRemixSettings(log:GenerationLog,target:ResultRemixTarget,url:string):Record<string,any>{
 if(!url)throw new Error('No result image to remix.');
 const old=log.settingsSnapshot||{};
 const compatible=Object.fromEntries(target.model.params.filter(p=>p.type!=='file'&&!/^(task_id|draft_task_id|mask_indexs|reference_task_type)$/.test(p.key)&&old[p.key]!==undefined).map(p=>[p.key,old[p.key]]));
 const draft=remixDraft(target.model,target.workflow,compatible);
 if(target.param)draft[target.param.key]=target.param.multiple?[url]:url;
 else draft.__sourceImage=url;
 return {...draft,__workflow:target.workflow,__recipeVersion:1};
}

// Use the exact displayed video frame (not a poster or timeline thumbnail).
// If decoding/seeking or cross-origin access prevents capture, the caller opens
// the existing frame picker at the same time rather than guessing a frame.
export function captureRemixFrame(video:HTMLVideoElement):string{
 video.pause();
 if(video.seeking||video.readyState<2||!video.videoWidth||!video.videoHeight)throw new Error('Wait for the selected video frame to finish loading.');
 const canvas=document.createElement('canvas');
 canvas.width=video.videoWidth;canvas.height=video.videoHeight;
 const context=canvas.getContext('2d');
 if(!context)throw new Error('Unable to capture video frame.');
 context.drawImage(video,0,0);
 return canvas.toDataURL('image/png');
}
