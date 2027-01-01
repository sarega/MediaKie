import {takePlacement,videoDestination} from './takeStack';
import {isShootingTarget} from './videoTracks';
import type {TimelineGenJob} from './timelineGenerate';
import type {ShootingPlan,ShootingDirectorState,ShootingTarget} from './shooting';
// B3: Immutable TakeSnapshot, Job Lifecycle, Reload Recovery & Retake Diffs.
// Separates frozen input snapshots from mutable job polling state so polling
// never pollutes Undo history and duplicate/delayed callbacks never double-insert.
import type { ProductionAsset, ProductionSequence } from './assets';
import type { GenerationLog } from '../types';
import {
  compileShootingPlan,
  type CompileShootingInput,
  type GenerationPlan,
  type MediaManifestEntry,
} from './shootingCompiler';

export type TakeJobStatus =
  | 'prepared'
  | 'submitting'
  | 'pending'
  | 'ready'
  | 'inserted'
  | 'failed'
  | 'unknown';

export interface TakeSnapshot {
  hybrid?:import('./hybridData').HybridTicket;
  guideDeliveryId?: string;
  shotId?:string;
  placement?:string;
  autoPlace?:boolean;
  newTrack?:boolean;
  versionId?:string;
  bundle?:{session?:import('./productionSession').ShotBundle;sharedAssetIds?:string[];plan:ShootingPlan;director:ShootingDirectorState;ratio:ProductionSequence['ratio'];compiled:string;parameters:Record<string,unknown>};
  snapshotId: string;
  requestId: string;
  parentTakeId?: string;
  projectId: string;
  sequenceId: string;
  fps: number;
  anchorFrame: number;
  requestRange: [number, number];
  target: 'Storyboard' | ShootingTarget;
  directionText: string;
  modelId: string;
  provider: string;
  endpoint: string;
  compilerVersion: 'shooting-v1'|'start-end-v1';
  framePair?: TimelineGenJob['framePair'];
  compiledPrompt: string;
  manifest: Array<Omit<MediaManifestEntry, 'url'>>; // Never store signed URLs or secrets in snapshots
  estimatedCredits: number | null;
  createdAt: string;
}

export interface TakeJobRecord {
  held?:boolean;
  binAdded?:boolean;
  outputFps?:number;
  outputFrames?:number;
  snapshotId: string;
  requestId: string;
  status: TakeJobStatus;
  outputAssetIds: string[];
  insertedClipIds: string[];
  actualCredits?: number;
  durationMs?: number;
  errorCode?: string;
  errorMessage?: string;
  updatedAt: string;
}

export interface ShootingTakeStore {
  migrated?:boolean;
  versions?:import('./shootingBundles').BundleVersion[];
  snapshots: TakeSnapshot[];
  jobs: TakeJobRecord[];
}

// The dedicated Start + End panel uses the same durable delivery queue
// as Reference. Persist timing and project identity, never temporary URLs.
export function createFramePairTake(source:TimelineGenJob,projectId:string) {
  const frame=source.framePair;
  if(!frame || source.mode!=='start-end' || !isShootingTarget(source.targetTrack))throw Error('Invalid frame pair destination.');
  const anchorFrame=Math.round(source.anchorTime*frame.fps);
  const now=new Date().toISOString();
  const snapshotId='snap-'+source.requestId;
  const snapshot:TakeSnapshot={
    snapshotId,projectId,sequenceId:frame.sequenceId,requestId:source.requestId,
    fps:frame.fps,anchorFrame,requestRange:[anchorFrame,anchorFrame+Math.max(1,Math.round(source.durationHint*frame.fps))],
    target:source.targetTrack,newTrack:source.newTrack,autoPlace:source.autoInsert,framePair:frame,
    modelId:source.modelId,provider:'kie',endpoint:source.modelId,compilerVersion:'start-end-v1',
    directionText:source.prompt,compiledPrompt:source.prompt,manifest:[],estimatedCredits:null,createdAt:now,
  };
  const job:TakeJobRecord={snapshotId,requestId:source.requestId,status:'submitting',binAdded:false,
    outputAssetIds:[],insertedClipIds:[],updatedAt:now};
  return {snapshot,job};
}

export function createTakeFromPlan(params: {
  plan: GenerationPlan;
  projectId: string;
  directionText: string;
  target: TakeSnapshot['target'];
  requestId: string;
  parentTakeId?: string;
}): { snapshot: TakeSnapshot; job: TakeJobRecord } {
  const { plan, projectId, directionText, target, requestId, parentTakeId } = params;
  if (plan.status === 'blocked') {
    throw new Error(`Cannot freeze a blocked GenerationPlan (${plan.issues.map((i) => i.code).join(', ')})`);
  }
  const now = new Date().toISOString();
  const snapshotId = `snap-${requestId}`;
  const snapshot: TakeSnapshot = {
    snapshotId,
    requestId,
    ...(parentTakeId ? { parentTakeId } : {}),
    projectId,
    sequenceId: plan.sequenceId,
    fps: plan.fps,
    anchorFrame: plan.requestRange[0],
    requestRange: plan.requestRange,
    target,
    directionText,
    modelId: plan.capability.logicalId,
    provider: plan.capability.provider,
    endpoint: plan.capability.endpoint,
    compilerVersion: plan.compilerVersion,
    compiledPrompt: plan.compiledPrompt,
    manifest: plan.manifest.map(({ url: _stripped, ...safe }) => safe),
    estimatedCredits: plan.costEstimate.credits,
    createdAt: now,
  };
  const job: TakeJobRecord = {
    snapshotId,
    requestId,
    status: 'prepared',
    binAdded: false,
    outputAssetIds: [],
    insertedClipIds: [],
    updatedAt: now,
  };
  return { snapshot, job };
}

export function transitionTakeJob(
  job: TakeJobRecord,
  nextStatus: TakeJobStatus,
  patch: Partial<Pick<TakeJobRecord, 'outputAssetIds' | 'insertedClipIds' | 'actualCredits' | 'durationMs' | 'outputFps' | 'outputFrames' | 'errorCode' | 'errorMessage'>> = {},
): TakeJobRecord {
  // Never re-insert an already-inserted take on duplicate/delayed poll responses.
  if (job.status === 'inserted' || (job.status === 'ready' && nextStatus !== 'inserted' && nextStatus !== 'ready')) {
    return job;
  }
  return {
    ...job,
    ...patch,
    status: nextStatus,
    updatedAt: new Date().toISOString(),
  };
}

export function failSubmission(store:ShootingTakeStore,requestId:string,errorMessage:string):ShootingTakeStore{
  const jobs=store.jobs.map(j=>j.requestId===requestId&&(j.status==='submitting'||j.status==='unknown')
    ?transitionTakeJob(j,'failed',{errorMessage}):j);
  return jobs.some((j,i)=>j!==store.jobs[i])?{...store,jobs}:store;
}

// Reconcile persisted jobs against server GenerationLog entries by requestId
// (never by URL alone) to survive reload, delayed callbacks, and sequence switches.
export function reconcileTakeJobs(
  jobs: TakeJobRecord[],
  logs: GenerationLog[],
  assets: ProductionAsset[] = [],
  submittingGraceMs = 0,
): TakeJobRecord[] {
  const byRequestId = new Map<string, GenerationLog>();
  for (const log of logs) {
    byRequestId.set(log.id,log);
    const rid = log.settingsSnapshot?.requestId;
    if (typeof rid === 'string' && rid) byRequestId.set(rid, log);
  }
  const byLog=new Map<string,ProductionAsset>();
  const playable=(a:ProductionAsset)=>a.kind!=='video'||a.metadata?.duration>0;
  for(const asset of assets){
    if(!asset.generationLogId)continue;
    const prior=byLog.get(asset.generationLogId);
    // Some histories acquire a local URL after a provisional media URL.
    // Prefer a playable copy of this job, then the primary output.
    if(!prior || (playable(asset)!==playable(prior) ? playable(asset) : asset.outputIndex===0))
      byLog.set(asset.generationLogId,asset);
  }
  const now = Date.now();
  return jobs.map((job) => {
    if (job.status === 'inserted' || job.status === 'failed') return job;
    const log = byRequestId.get(job.requestId);
    // A durable generated asset can outlive its log or arrive ahead of a
    // stale history poll. Match only this project's exact request ID.
    const result = byLog.get(job.requestId);
    const match = result && (!log || log.status==='generating')
      ? {id:job.requestId,status:'success' as const,mediaUrl:result.url,finalCost:log?.finalCost} : log;
    if (!match) {
      // Submitting without log acknowledgement becomes 'unknown' after the optional grace window — never auto-resubmits!
      if (job.status === 'submitting') {
        const ageMs = now - Date.parse(job.updatedAt);
        if (submittingGraceMs > 0 && Number.isFinite(ageMs) && ageMs >= 0 && ageMs < submittingGraceMs) {
          return job;
        }
        return transitionTakeJob(job, 'unknown', { errorMessage: 'Missing server acknowledgement; reconcile before retrying.' });
      }
      return job;
    }
    if (job.status === 'ready' && match.status!=='success')return job;
    if (match.status === 'failed') {
      return transitionTakeJob(job, 'failed', {
        ...(Number.isFinite(match.finalCost?.credits)?{actualCredits:match.finalCost.credits}:{}),
        ...(Number.isFinite(log?.durationMs)&&log.durationMs>=0?{durationMs:log.durationMs}:{}),
        errorMessage: String(match.error || 'Generation failed').replace(/https?:\/\/\S+/g,'[URL]') });
    }
    if (match.status === 'generating') {
      return job.status === 'pending' ? job : transitionTakeJob(job, 'pending',{errorMessage:undefined});
    }
    if (match.status === 'success') {
      // An asset-only reconciliation (trimmed log or stale poll) cannot
      // invalidate a previously reported bill or measured job duration.
      const credits = Number.isFinite(match.finalCost?.credits) ? match.finalCost.credits : job.actualCredits;
      const durationMs = Number.isFinite(log?.durationMs)&&log.durationMs>=0?log.durationMs:job.durationMs;
      // An imported reference or another take can share the same URL.
      // Wait for this request's own generated Library record.
      const matchedAsset = byLog.get(match.id) ?? result;
      const nextOutputIds = matchedAsset ? [matchedAsset.id] : job.outputAssetIds;
      const same=job.outputAssetIds[0]===nextOutputIds[0];
      const outputFps=matchedAsset?.metadata?.fps??(same?job.outputFps:undefined);
      const outputFrames=outputFps&&matchedAsset?.metadata?.duration?Math.round(outputFps*matchedAsset.metadata.duration):same?job.outputFrames:undefined;
      if (job.status === 'ready' && same && job.outputFps===outputFps && job.outputFrames===outputFrames &&
          job.actualCredits===credits && job.durationMs===durationMs) {
        return job;
      }
      return transitionTakeJob(job, 'ready', {
        errorMessage:undefined,actualCredits: credits,durationMs,outputFps,outputFrames,
        ...(matchedAsset && job.outputAssetIds[0]!==matchedAsset.id ? {binAdded:false} : {}),
        outputAssetIds: nextOutputIds,
      });
    }
    return job;
  });
}

// Validate that inserting a ready take won't violate sequence identity or track locks.
export function validateTakeInsertion(
  snapshot: TakeSnapshot,
  job: TakeJobRecord,
  currentSequenceId: string,
  sequence: ProductionSequence,
): { ok: boolean; reason?: string; target?: ShootingTarget } {
  if (snapshot.guideDeliveryId) return {ok:false,reason:'Review guide results in Workshop Production.'};
  if (job.status === 'inserted') return { ok: false, reason: 'Take already inserted' };
  if (job.status !== 'ready') return { ok: false, reason: `Take status is ${job.status}, expected ready` };
  if (snapshot.sequenceId !== currentSequenceId) {
    return { ok: false, reason: 'Take belongs to a different sequence; switch sequence first.' };
  }
  if(snapshot.target==='Storyboard')return {ok:false,reason:'Board candidate only'};
  const {offset,duration}=takePlacement(sequence,snapshot.target,snapshot.requestRange,snapshot.fps);
  const target=videoDestination(sequence,snapshot.target,offset,duration,snapshot.newTrack);
  return target ? {ok:true,target} : {ok:false,reason:'Video track limit reached'};
}

// Retake: recompile from parent snapshot preserving range, model, media pins,
// and technical settings while changing ONLY the new direction text.
export function compileRetakeFromSnapshot(params: {
  parent: TakeSnapshot;
  newDirectionText: string;
  compileInput: Omit<CompileShootingInput, 'requestRange' | 'modelId' | 'directionText'>;
}): { plan: GenerationPlan; diff: { directionChanged: boolean; promptBefore: string; promptAfter: string; manifestUnchanged: boolean } } {
  const { parent, newDirectionText, compileInput } = params;
  const plan = compileShootingPlan({
    ...compileInput,
    requestRange: parent.requestRange,
    modelId: parent.modelId,
    directionText: newDirectionText,
  });
  const beforeSlots = parent.manifest.filter((m) => m.status === 'included').map((m) => `${m.tag}:${m.assetId}:${m.sourceIn}-${m.sourceOut}`).join('|');
  const afterSlots = plan.manifest.filter((m) => m.status === 'included').map((m) => `${m.tag}:${m.assetId}:${m.sourceIn}-${m.sourceOut}`).join('|');
  return {
    plan,
    diff: {
      directionChanged: parent.directionText.trim() !== newDirectionText.trim(),
      promptBefore: parent.compiledPrompt,
      promptAfter: plan.compiledPrompt,
      manifestUnchanged: beforeSlots === afterSlots,
    },
  };
}

export function loadShootingTakeStore(projectId: string): ShootingTakeStore {
  try {
    const raw = localStorage.getItem(`mediakie-shooting-takes-${projectId}`);
    if (!raw) return { snapshots: [], jobs: [] };
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.snapshots) && Array.isArray(parsed?.jobs)) return parsed;
  } catch {
    /* ignore storage errors */
  }
  return { snapshots: [], jobs: [] };
}
