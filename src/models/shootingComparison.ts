import type {ProductionSequence} from './assets';
import type {ShootingTakeStore} from './shootingTakes';
import {shotCompiler,type CompileShootingInput,type GenerationPlan} from './shootingCompiler';
import {listShootingCapabilities,resolveShootingRegistryModel,type ShootingModelCapability} from './shootingModels';
import {videoTask,type VideoTask} from './shootingVideoRoutes';
import {videoResolution} from './videoGenPreferences';

export function routeDisabled(cap:ShootingModelCapability,disabled:readonly string[],payload?:Record<string,unknown>) {
  const model=resolveShootingRegistryModel(cap,payload);
  return !!model.unavailableReason || disabled.includes(model.logicalId) ||
    disabled.includes(cap.registryModelId) || disabled.includes(cap.logicalId);
}

export type TrackChoice={
  plan:GenerationPlan;resolution:string;disabled:boolean;task:VideoTask;
  mismatch:number;blocked:boolean;
};

export function videoChoices(input:CompileShootingInput,disabled:readonly string[],frames:boolean,preferred:string):TrackChoice[] {
  const compile=shotCompiler(input);
  const span=(input.requestRange[1]-input.requestRange[0])/input.plan.fps;
  return listShootingCapabilities('video').map(c=>{
    const resolution=c.logicalId===input.modelId?input.resolution:videoResolution(c.supportedResolutions,c.defaultResolution,preferred);
    const plan=compile(c.logicalId,resolution);
    const off=routeDisabled(c,disabled,plan.payload);
    return {plan,resolution,disabled:off,task:frames&&c.supportsFirstLast?'frames':videoTask(c),
      mismatch:Math.abs(plan.durationSec-span),
      blocked:off||plan.status==='blocked'||(frames&&!c.supportsFirstLast)};
  });
}

// Use the director's actual Audition marks. Ignore unreviewed takes, imports
// and duplicate comps. No automatic quality scores are inferred from cost.
export function reviewedTakes(sequence:ProductionSequence,store:ShootingTakeStore){
  const marks=new Map([...sequence.clips,...(sequence.overlays??[])].flatMap(clip=>
    (clip.takeStack?.ratings??[]).map(r=>[r.id,r.mark] as const)));
  const bills=new Map(store.jobs.map(j=>[j.snapshotId,j.actualCredits]));
  const result=new Map<string,{favorites:number;rejects:number;credits:number;billed:number}>();
  for(const take of store.snapshots){
    const mark=marks.get(take.snapshotId);
    if(!mark)continue;
    const counts=result.get(take.modelId)??{favorites:0,rejects:0,credits:0,billed:0};
    const cost=bills.get(take.snapshotId);
    if(Number.isFinite(cost)&&cost>=0){counts.credits+=cost;counts.billed++;}
    if(mark==='Favorite')counts.favorites++;else counts.rejects++;
    result.set(take.modelId,counts);
  }
  return result;
}

export function rankChoices(choices:TrackChoice[],task:VideoTask,resolution:string,reviews:ReturnType<typeof reviewedTakes>) {
  const preference=(choice:TrackChoice)=>{
    const marks=reviews.get(choice.plan.capability.logicalId);
    return !marks?0:Math.sign(marks.favorites-marks.rejects);
  };
  const different=(choice:TrackChoice)=>Number(choice.resolution.toLowerCase()!==resolution.toLowerCase());
  return choices.filter(choice=>choice.task===task).sort((a,b)=>
    Number(a.blocked)-Number(b.blocked) || a.mismatch-b.mismatch ||
    different(a)-different(b) || preference(b)-preference(a) ||
    (a.plan.costEstimate.credits??Infinity)-(b.plan.costEstimate.credits??Infinity));
}
