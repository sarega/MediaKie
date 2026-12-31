import type {ProductionAsset,ProductionLibrary,ProductionStudio} from '../../models/assets';
import {stageFor,resolveExplainer,type ExplainerRow,type Picture} from '../../models/explainer';
import {guideDimensions} from '../../models/cameraLab';
import {sceneArt} from '../../models/setPresets';
import {motionContext,motionDimensions} from '../../models/motion';
import {sequenceIdentity} from '../../models/namedSequences';
import {fpsExact,frameToSeconds} from '../../models/timebase';
import {renderFrames,type Progress} from './renderMotion';
import {chartIssue} from './chartLayout';
import {mountMotion} from './hyperframes';
import {projectObject} from './projection';

export function projectedSection(studio:ProductionStudio,row:ExplainerRow){
  const {fps}=studio.sequence;
  const {picture}=row;
  const start=picture.kind==='matte'||picture.kind==='animation'?0:frameToSeconds(picture.inFrame??0,fps);
  const speed=picture.kind==='media'?picture.speed??1:1;
  const clip={id:row.id,assetId:row.id,start,speed,end:start+frameToSeconds(row.frames,fps)*speed,volume:1};
  const source={...studio.sequence,explainer:undefined,clips:[clip],overlays:[]};
  const ctx=motionContext(source,row.id,0);
  return {...row,cues:row.cues.map(cue=>{
    const t=cue.follow;
    if(t?.mode!=='3d')return cue;
    const s=studio.workshop?.scenes.find(scene=>scene.id===t.link.sceneId);
    return {...cue,follow:{...t,samples:projectObject(s,t.link,source,ctx)}};
  })};
}

export async function stageRenderer(studio:ProductionStudio,assets:ProductionAsset[],projectId:string,picture:Picture,
    signal:AbortSignal,limit:number){
  const stage=stageFor(studio,picture);
  if(!stage)throw Error('Choose a Camera Lab shot and object again.');
  const {scene,shot}=stage;
  const {player}=await import('../workshop/view');
  signal.throwIfAborted();
  const canvas=document.createElement('canvas');
  const g=player(canvas);
  try{
    g.resize(guideDimensions(scene,limit));
    if(scene.glbUrl){
      const {readModel}=await import('../workshop/setRenderer');
      const bytes=await readModel(scene.glbUrl,projectId,signal);
      await g.loadProp(bytes,{signal});
    }
    await g.prepareSet(scene,sceneArt(studio,scene,assets),projectId,signal);
    signal.throwIfAborted();
    return {dispose:()=>g.dispose(),draw:(f:number)=>{
      signal.throwIfAborted();
      if(g.lost())throw Error('Camera preview unavailable.');
      const i=Math.min(shot.frameCount-1,Math.round(frameToSeconds(f+(picture.kind==='camera'?picture.inFrame??0:0),studio.sequence.fps)*fpsExact(scene.fps)));
      g.render(scene,shot,i/(shot.frameCount-1),'look');
      return canvas;
    }};
  }catch(e){g.dispose();throw e;}
}

export function fittedStage(ctx:CanvasRenderingContext2D,image:HTMLCanvasElement){
  const {width,height}=ctx.canvas;
  ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);
  const ratio=Math.min(width/image.width,height/image.height);
  const w=image.width*ratio,h=image.height*ratio;
  ctx.drawImage(image,(width-w)/2,(height-h)/2,w,h);
}

export async function runExplainerJob(projectId:string,saved:ProductionLibrary,actionId:string,
    signal:AbortSignal,progress:(p:Progress)=>void){
  const {studio,assets}=saved;
  const {task,context}=resolveExplainer(studio,actionId);
  const source=studio.sequence;
  const {row}=task;
  const picture=row.picture;
  const {width,height}=motionDimensions(source);
  const options={projectId,saved,source,sequenceId:sequenceIdentity(studio).id,frames:row.frames,width,height,
    body:{actionId},signal,progress};
  const animation=task.plate&&picture.kind==='animation'?picture:undefined;
  if(task.plate&&!animation){
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');
    const stage=picture.kind==='camera'?await stageRenderer(studio,assets,projectId,picture,signal,Math.max(width,height)):undefined;
    let still:Blob;
    try{
      return await renderFrames({...options,draw:async(frame)=>{
        if(still)return still;
        if(stage)fittedStage(ctx,stage.draw(frame));
        else if(picture.kind==='matte'){
          ctx.fillStyle=picture.color;ctx.fillRect(0,0,width,height);
        }
        const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
          b=>b?resolve(b):reject(Error('Motion render failed.')),'image/png'));
        if(!stage)still=png;
        return png;
      }});
    }finally{stage?.dispose();}
  }
  const cues=animation?[]:row.cues;
  const issue=chartIssue(cues,width,height);
  if(issue)throw Error(issue);
  const host=document.createElement('div');
  host.style.cssText='width:160px;height:90px;position:fixed;left:-200px;pointer-events:none';
  host.setAttribute('aria-hidden','true');
  document.body.appendChild(host);
  let engine:ReturnType<typeof mountMotion>;
  try{
    const request=animation?{fps:source.fps,ratio:source.ratio,frames:row.frames,cues}:context.request;
    engine=mountMotion(host,width,height,request,assets,animation);
    await engine.ready;
    signal.throwIfAborted();
    return await renderFrames({...options,draw:frame=>engine.draw(frame,cues,true)});
  }finally{engine?.destroy();host.remove();}
}
