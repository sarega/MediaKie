import {occupied} from './takeStack';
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
  guideDeliveryId?: string;
  shotId?:string;
  placement?:string;
  autoPlace?:boolean;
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
  compilerVersion: 'shooting-v1';
  compiledPrompt: string;
  manifest: Array<Omit<MediaManifestEntry, 'url'>>; // Never store signed URLs or secrets in snapshots
  estimatedCredits: number | null;
  createdAt: string;
}

export interface TakeJobRecord {
  held?:boolean;
  outputFps?:number;
  outputFrames?:number;
  snapshotId: string;
  requestId: string;
  status: TakeJobStatus;
  outputAssetIds: string[];
  insertedClipIds: string[];
  actualCredits?: number;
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
    outputAssetIds: [],
    insertedClipIds: [],
    updatedAt: now,
  };
  return { snapshot, job };
}

export function transitionTakeJob(
  job: TakeJobRecord,
  nextStatus: TakeJobStatus,
  patch: Partial<Pick<TakeJobRecord, 'outputAssetIds' | 'insertedClipIds' | 'actualCredits' | 'outputFps' | 'outputFrames' | 'errorCode' | 'errorMessage'>> = {},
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
    const rid = log.settingsSnapshot?.requestId || log.id;
    if (typeof rid === 'string' && rid) byRequestId.set(rid, log);
  }
  const now = Date.now();
  return jobs.map((job) => {
    if (job.status === 'inserted' || job.status === 'failed') return job;
    const match = byRequestId.get(job.requestId);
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
      return transitionTakeJob(job, 'failed', { errorMessage: String(match.error || 'Generation failed').replace(/https?:\/\/\S+/g,'[URL]') });
    }
    if (match.status === 'generating') {
      return job.status === 'pending' ? job : transitionTakeJob(job, 'pending',{errorMessage:undefined});
    }
    if (match.status === 'success') {
      const credits = typeof match.finalCost?.credits === 'number' ? match.finalCost.credits : undefined;
      const matchedAsset = assets.find(a=>a.generationLogId===match.id&&(!a.outputIndex||a.url===match.mediaUrl))
        ?? assets.find(a=>a.generationLogId===match.id)
        ?? assets.find(a=>!a.generationLogId && match.mediaUrl && a.url===match.mediaUrl);
      const nextOutputIds = matchedAsset ? [matchedAsset.id] : job.outputAssetIds;
      const outputFps=matchedAsset?.metadata?.fps;
      const outputFrames=outputFps&&matchedAsset?.metadata?.duration?Math.round(outputFps*matchedAsset.metadata.duration):undefined;
      if (job.status === 'ready' && job.outputAssetIds[0] === nextOutputIds[0] && job.outputFrames===outputFrames && job.actualCredits===credits) {
        return job;
      }
      return transitionTakeJob(job, 'ready', {
        errorMessage:undefined,actualCredits: credits,outputFps,outputFrames,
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
): { ok: boolean; reason?: string } {
  if (snapshot.guideDeliveryId) return {ok:false,reason:'Review guide results in Workshop Production.'};
  if (job.status === 'inserted') return { ok: false, reason: 'Take already inserted' };
  if (job.status !== 'ready') return { ok: false, reason: `Take status is ${job.status}, expected ready` };
  if (snapshot.sequenceId !== currentSequenceId) {
    return { ok: false, reason: 'Take belongs to a different sequence; switch sequence first.' };
  }
  if(snapshot.target==='Storyboard')return {ok:false,reason:'Board candidate only'};
  if(occupied(sequence,snapshot.target,snapshot.anchorFrame/snapshot.fps,snapshot.requestRange[1]/snapshot.fps))return {ok:false,reason:'Target occupied'};
  const trackKey = snapshot.target;
  if (sequence.trackStates?.[trackKey]?.locked) {
    return { ok: false, reason: `Target track ${trackKey} is locked.` };
  }
  return { ok: true };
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
