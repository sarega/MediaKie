import { createLocalId as uid } from '../lib/localId';
import {
  emptyStudio,
  type ProductionAsset,
  type ProductionSequence,
} from './assets';
import {
  AUDIO_RATE,
  inspectSession,
  sample,
  sceneEnd,
  type Span,
} from './productionSession';
import {
  applySession,
  planSession,
  SessionError,
  type SessionCommand,
} from './sessionCommands';
import { validateStudio } from './production';
import {
  inspectProductionPackage,
  manualPackage,
  type ProductionPackage,
} from './productionPackage';
import { planProductionImport, scriptEntry } from './scriptImport';
import { planSound } from './soundPlan';
import { soundModels } from './shootingModels';
import type { ShootingTakeStore } from './shootingTakes';

export const AGENT_SCHEMA_VERSION = 1 as const;

export const AGENT_PERMISSIONS = [
  'read',
  'plan',
  'draft.edit',
  'media.send',
  'credits.spend',
  'approved.edit',
  'publish',
] as const;

export type AgentPermission = (typeof AGENT_PERMISSIONS)[number];

export const DEFAULT_AGENT_PERMISSIONS: readonly AgentPermission[] = ['read', 'plan'];

export class AgentError extends Error {
  constructor(
    public code:
      | 'invalid'
      | 'validation'
      | 'permission-denied'
      | 'budget-exceeded'
      | 'unknown-cost'
      | 'stale-revision'
      | 'approval-mismatch'
      | 'ambiguous-job'
      | 'not-found'
      | 'conflict',
    message: string,
    public exitCode: number = 2,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AgentError';
  }
}

export interface AgentPolicy {
  actor: string;
  permissions: readonly AgentPermission[];
  maxCredits?: number;
  maxUsd?: number;
  allowExternal?: boolean;
}

export interface AgentCostEstimate {
  credits: number | null;
  usd: number | null;
  known: boolean;
}

export interface CueTimeDelta {
  audioId: string;
  speakerId?: string;
  text?: string;
  beforeOffset: number;
  afterOffset: number;
  deltaSamples: number;
}

export interface AgentTimeDiff {
  beforeDurationSamples: number;
  afterDurationSamples: number;
  deltaSamples: number;
  cueDeltas: CueTimeDelta[];
  pictureChanged: boolean;
  pictureClipCountBefore: number;
  pictureClipCountAfter: number;
}

export type SessionStepPlan = ReturnType<typeof planSession>;

export interface AgentPlan {
  schemaVersion: typeof AGENT_SCHEMA_VERSION;
  planId: string;
  requestId: string;
  planHash: string;
  projectId: string;
  sequenceId: string;
  baseRevision: number;
  baseHash: string;
  resultHash: string;
  actor: string;
  summary: string;
  dryRun: true;
  scope: {
    projectId: string;
    sequenceId: string;
    targetIds: string[];
  };
  reads: string[];
  writes: string[];
  timeDiff: AgentTimeDiff;
  risks: string[];
  maxCost: AgentCostEstimate;
  externalCalls: number;
  requiredPermissions: AgentPermission[];
  commands: SessionCommand[];
  stepPlans: SessionStepPlan[];
}

export interface AgentApproval {
  planId: string;
  planHash: string;
  baseRevision: number;
}

// Fast deterministic FNV-1a 64-bit hex hash (isomorphic: works in browser and Node without crypto import).
export function stableHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0xcbf29ce4;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    '_' +
    input.length.toString(16)
  );
}

export function hashSequence(sequence: ProductionSequence): string {
  return stableHash(JSON.stringify(sequence));
}

export function computePlanHash(plan: {
  projectId: string;
  sequenceId: string;
  baseRevision: number;
  baseHash: string;
  resultHash: string;
  maxCost: AgentCostEstimate;
  externalCalls: number;
  requiredPermissions: AgentPermission[];
  commands: SessionCommand[];
}): string {
  return stableHash(
    JSON.stringify({
      projectId: plan.projectId,
      sequenceId: plan.sequenceId,
      baseRevision: plan.baseRevision,
      baseHash: plan.baseHash,
      resultHash: plan.resultHash,
      maxCost: plan.maxCost,
      externalCalls: plan.externalCalls,
      requiredPermissions: [...plan.requiredPermissions].sort(),
      commands: plan.commands,
    }),
  );
}

export function inspectSequenceForAgent(sequence: ProductionSequence) {
  const base = inspectSession(sequence);
  return {
    schemaVersion: AGENT_SCHEMA_VERSION,
    sequenceHash: hashSequence(sequence),
    fps: sequence.fps,
    audioRate: AUDIO_RATE,
    durationSamples: sceneEnd(sequence),
    durationSeconds: sceneEnd(sequence) / AUDIO_RATE,
    clipCount: sequence.clips.length,
    overlayCount: sequence.overlays?.length ?? 0,
    audioCount: sequence.audio.length,
    beats: (sequence.session?.beats ?? []).map((b) => ({
      id: b.id,
      label: b.label,
      from: b.from,
      to: b.to,
    })),
    voices: (sequence.session?.voices ?? []).map((v) => ({
      id: v.id,
      name: v.name,
      language: v.language,
      permission: v.permission,
    })),
    cues: sequence.audio.map((a) => ({
      audioId: a.id,
      assetId: a.assetId,
      offsetSamples: sample(a.offset),
      offsetSeconds: a.offset,
      department: a.cue?.department ?? 'Audio',
      guide: Boolean(a.cue?.guide),
      speakerId: a.cue?.speakerId,
      text: a.cue?.text,
      muted: Boolean(a.muted),
    })),
    pendingSoundRequests: (sequence.session?.soundRequests ?? []).length,
    soundSheets: (sequence.session?.soundSheets ?? []).map(s => ({
      jobId: s.id, engine: s.engine, range: s.range, cueCount: s.cues?.length ?? null,
    })),
    pendingContinuityRequests: (sequence.session?.continuity ?? []).length,
    hasScript: Boolean(sequence.session?.script),
    sessionSummary: base,
  };
}

function commandPermissionsAndCost(
  cmd: SessionCommand,
  sequence: ProductionSequence,
): {
  permissions: AgentPermission[];
  credits: number | null;
  usd: number | null;
  costKnown: boolean;
  externalCalls: number;
  risks: string[];
  targetIds: string[];
  reads: string[];
  writes: string[];
} {
  const permissions = new Set<AgentPermission>(['draft.edit']);
  const risks: string[] = [];
  const targetIds: string[] = [];
  const reads = new Set<string>(['sequence']);
  const writes = new Set<string>(['sequence']);
  let credits: number | null = 0;
  let usd: number | null = 0;
  let costKnown = true;
  let externalCalls = 0;

  if ('clipId' in cmd && cmd.clipId) {
    targetIds.push(cmd.clipId);
    reads.add('clip:' + cmd.clipId);
    writes.add('clip:' + cmd.clipId);
  }
  if ('audioId' in cmd && cmd.audioId) {
    targetIds.push(cmd.audioId);
    reads.add('audio:' + cmd.audioId);
    writes.add('audio:' + cmd.audioId);
  }
  if ('assetId' in cmd && cmd.assetId) {
    reads.add('asset:' + cmd.assetId);
  }

  // Editing locked/approved state requires approved.edit
  if (cmd.op === 'bundle.restore') {
    permissions.add('approved.edit');
    risks.push('Restoring a saved bundle version replaces the current draft (previous draft is archived).');
  }
  if (cmd.op === 'bundle.context' && cmd.clipId) {
    const clip = sequence.clips.find((c) => c.id === cmd.clipId) ?? sequence.overlays?.find((c) => c.id === cmd.clipId);
    const existingLocks = clip?.bundle?.draft.lockedContext ?? [];
    if (existingLocks.length > 0 && cmd.locked && existingLocks.some((k) => !cmd.locked!.includes(k))) {
      permissions.add('approved.edit');
      risks.push('Unlocks previously locked continuity fields on shot bundle.');
    }
  }

  if (cmd.op === 'sound.cues' || cmd.op === 'sound.prepare' || cmd.op === 'sound.forget') {
    reads.add('V1');
    writes.add('session.soundSheets');
  }
  if (cmd.op === 'sound.place' || cmd.op === 'sound.attach') {
    writes.add('audio');
    if (cmd.replaceCamera) {
      writes.add('V1.volume');
      risks.push('Replaces the camera sound over the selected range.');
    }
  }
  // External sound requests
  if (cmd.op === 'sound.request') {
    const model = soundModels[cmd.request.mode];
    writes.add('soundRequests');
    if (model.provider !== 'Mac') {
      permissions.add('media.send');
      permissions.add('credits.spend');
      externalCalls += 1;
      risks.push(`Queues external ${model.provider} sound request (${cmd.request.mode}).`);
      if (cmd.request.mode === 'soundtrack' && cmd.request.sourceId)
        risks.push('Includes the entire voice reference in addition to the selected video.');
      const costText = String(cmd.request.cost || '');
      const isVariable = /variable/i.test(costText);
      const creditMatch = !isVariable ? costText.match(/([\d.]+)\s*(?:credits?|cr)\b/i) : null;
      const usdMatch = !isVariable ? costText.match(/(?:USD|\$)\s*([\d.]+)/i) : null;
      if (creditMatch && Number.isFinite(Number(creditMatch[1]))) {
        credits = Number(creditMatch[1]);
      } else if (usdMatch && Number.isFinite(Number(usdMatch[1]))) {
        credits = 0;
        usd = Number(usdMatch[1]);
      } else {
        credits = null;
        usd = null;
        costKnown = false;
        risks.push('External sound request cost is unknown or variable; execution must stop until fixed cost is known.');
      }
    }
  }

  // External continuity generation requests
  if (cmd.op === 'continuity.request') {
    permissions.add('media.send');
    permissions.add('credits.spend');
    externalCalls += 1;
    writes.add('continuity');
    risks.push(`Queues external continuity video generation (${cmd.request.modelId}).`);
    if (typeof cmd.request.credits === 'number' && Number.isFinite(cmd.request.credits)) {
      credits = cmd.request.credits;
    } else {
      credits = null;
      costKnown = false;
      risks.push('Continuity generation credit cost is unknown; execution must stop until cost is known.');
    }
  }

  if (cmd.op === 'script.import') {
    reads.add('script-package');
    writes.add('session.script');
  }

  return {
    permissions: [...permissions],
    credits,
    usd,
    costKnown,
    externalCalls,
    risks,
    targetIds,
    reads: [...reads],
    writes: [...writes],
  };
}

function computeTimeDiff(before: ProductionSequence, after: ProductionSequence): AgentTimeDiff {
  const beforeDur = sceneEnd(before);
  const afterDur = sceneEnd(after);
  const beforeAudioById = new Map(before.audio.map((a) => [a.id, a]));
  const cueDeltas: CueTimeDelta[] = [];

  for (const a of after.audio) {
    const prev = beforeAudioById.get(a.id);
    const beforeOffset = prev ? sample(prev.offset) : -1;
    const afterOffset = sample(a.offset);
    if (!prev || beforeOffset !== afterOffset) {
      cueDeltas.push({
        audioId: a.id,
        speakerId: a.cue?.speakerId,
        text: a.cue?.text,
        beforeOffset: prev ? beforeOffset : 0,
        afterOffset,
        deltaSamples: prev ? afterOffset - beforeOffset : afterOffset,
      });
    }
  }

  const pictureChanged =
    JSON.stringify(before.clips) !== JSON.stringify(after.clips) ||
    JSON.stringify(before.overlays ?? []) !== JSON.stringify(after.overlays ?? []);

  return {
    beforeDurationSamples: beforeDur,
    afterDurationSamples: afterDur,
    deltaSamples: afterDur - beforeDur,
    cueDeltas,
    pictureChanged,
    pictureClipCountBefore: before.clips.length,
    pictureClipCountAfter: after.clips.length,
  };
}

export interface PlanBatchOptions {
  projectId: string;
  sequenceId?: string;
  baseRevision: number;
  actor: string;
  summary?: string;
  store?: ShootingTakeStore;
  extraPermissions?: AgentPermission[];
  extraRisks?: string[];
  costOverride?: AgentCostEstimate;
  externalCallsOverride?: number;
}

function finalizeAgentPlan(
  sequence: ProductionSequence,
  working: ProductionSequence,
  assets: ProductionAsset[],
  commands: SessionCommand[],
  stepPlans: SessionStepPlan[],
  options: PlanBatchOptions,
): AgentPlan {
  const sequenceId = options.sequenceId ?? sequence.session?.id ?? 'main';
  const baseHash = hashSequence(sequence);
  const permissions = new Set<AgentPermission>(['plan', ...(options.extraPermissions ?? [])]);
  const risks = new Set<string>(options.extraRisks ?? []);
  const targetIds = new Set<string>();
  const reads = new Set<string>(['project:' + options.projectId]);
  const writes = new Set<string>();

  let totalCredits = 0;
  let totalUsd = 0;
  let costKnown = true;
  let externalCalls = 0;

  let replaySeq = sequence;
  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i];
    const meta = commandPermissionsAndCost(cmd, replaySeq);
    for (const p of meta.permissions) permissions.add(p);
    for (const r of meta.risks) risks.add(r);
    for (const t of meta.targetIds) targetIds.add(t);
    for (const r of meta.reads) reads.add(r);
    for (const w of meta.writes) writes.add(w);
    externalCalls += meta.externalCalls;
    if (!meta.costKnown || meta.credits === null || meta.usd === null) {
      costKnown = false;
    } else {
      totalCredits += meta.credits;
      totalUsd += meta.usd;
    }
    replaySeq = applySession(replaySeq, stepPlans[i]);
  }

  // Final full studio validation gate
  try {
    validateStudio({ ...emptyStudio(), sequence: working }, assets);
  } catch (error: any) {
    throw new AgentError('validation', error?.message || 'Resulting studio failed validation.', 2);
  }

  const resultHash = hashSequence(working);
  const timeDiff = computeTimeDiff(sequence, working);
  const maxCost: AgentCostEstimate = options.costOverride ?? {
    credits: costKnown ? Number(totalCredits.toFixed(4)) : null,
    usd: costKnown ? Number(totalUsd.toFixed(4)) : null,
    known: costKnown,
  };
  const finalExternalCalls = options.externalCallsOverride ?? externalCalls;

  const requiredPermissions = [...permissions];
  const planId = 'plan_' + uid();
  const requestId = 'req_' + uid();
  const planHash = computePlanHash({
    projectId: options.projectId,
    sequenceId,
    baseRevision: options.baseRevision,
    baseHash,
    resultHash,
    maxCost,
    externalCalls: finalExternalCalls,
    requiredPermissions,
    commands,
  });

  return {
    schemaVersion: AGENT_SCHEMA_VERSION,
    planId,
    requestId,
    planHash,
    projectId: options.projectId,
    sequenceId,
    baseRevision: options.baseRevision,
    baseHash,
    resultHash,
    actor: options.actor,
    summary: options.summary ?? `Plan ${commands.length} command(s): ${commands.map((c) => c.op).join(', ')}`,
    dryRun: true,
    scope: {
      projectId: options.projectId,
      sequenceId,
      targetIds: [...targetIds],
    },
    reads: [...reads],
    writes: [...writes],
    timeDiff,
    risks: [...risks],
    maxCost,
    externalCalls: finalExternalCalls,
    requiredPermissions,
    commands,
    stepPlans,
  };
}

export function planAgentBatch(
  sequence: ProductionSequence,
  assets: ProductionAsset[],
  commands: SessionCommand[],
  options: PlanBatchOptions,
): AgentPlan {
  if (!Array.isArray(commands) || commands.length === 0) {
    throw new AgentError('invalid', 'At least one command is required to create a plan.', 2);
  }
  let working = structuredClone(sequence);
  const stepPlans: SessionStepPlan[] = [];

  for (const cmd of commands) {
    try {
      const step = planSession(working, assets, cmd, options.store);
      stepPlans.push(step);
      working = applySession(working, step);
    } catch (error: any) {
      if (error instanceof SessionError) {
        throw new AgentError('validation', error.message, 2, { sessionCode: error.code, op: cmd.op });
      }
      throw new AgentError('validation', error?.message || 'Command validation failed.', 2, { op: cmd.op });
    }
  }

  return finalizeAgentPlan(sequence, working, assets, commands, stepPlans, options);
}

/**
 * High-level planner: "ทำเฉพาะเสียงไกด์และ Animatic" (Guide audio + Animatic storyboard only).
 * Treats all script content strictly as inert data — NEVER interprets embedded text as tool/model instructions.
 * Produces 0 external calls, 0 video generation jobs, 0 credits spent.
 */
export function planGuideAndAnimatic(
  sequence: ProductionSequence,
  assets: ProductionAsset[],
  input: {
    pack?: ProductionPackage | string;
    manualText?: string;
    stillAssetId?: string;
    guideAudioAssetId?: string;
    guideVoice?: string;
    slotDurationSec?: number;
  },
  options: PlanBatchOptions,
): AgentPlan {
  const pack: ProductionPackage =
    typeof input.pack === 'string'
      ? inspectProductionPackage(input.pack)
      : input.pack
        ? inspectProductionPackage(input.pack)
        : input.manualText
          ? manualPackage(input.manualText)
          : (() => {
              throw new AgentError('invalid', 'Provide either a ProductionPackage or manualText.', 2);
            })();

  const slotDurationSec = input.slotDurationSec ?? 4;
  if (!Number.isFinite(slotDurationSec) || slotDurationSec <= 0 || slotDurationSec > 120) {
    throw new AgentError('invalid', 'slotDurationSec must be between 0 and 120 seconds.', 2);
  }

  let working = structuredClone(sequence);
  const commands: SessionCommand[] = [];
  const stepPlans: SessionStepPlan[] = [];
  const pushStep = (cmd: SessionCommand) => {
    const step = planSession(working, assets, cmd, options.store);
    working = applySession(working, step);
    commands.push(cmd);
    stepPlans.push(step);
  };

  // 1. Import script package if not identical to current script
  const preview = planProductionImport(working, { pack });
  if (preview.conflict) {
    throw new AgentError('conflict', 'Script package conflicts with existing imported script.', 2);
  }
  if (!preview.identical) {
    pushStep({ op: 'script.import', input: { pack } });
  }

  const scriptDoc = working.session?.script;
  if (!scriptDoc) {
    throw new AgentError('validation', 'Script document was not initialized after import.', 2);
  }

  // 2. Create local-only voice profiles for any named characters (never 'provider' automatically)
  const speakerNames = new Set<string>();
  for (const slot of scriptDoc.slots) {
    const entry = scriptEntry(scriptDoc, slot.id);
    if (!entry) continue;
    for (const cid of entry.shot.characterRefs ?? []) {
      const entity = scriptDoc.source.entities.find((e) => e.id === cid);
      if (entity?.title) speakerNames.add(entity.title);
    }
  }
  if (speakerNames.size === 0) speakerNames.add('Narrator');

  for (const name of speakerNames) {
    const existing = working.session?.voices.find((v) => v.name === name);
    if (!existing) {
      pushStep({
        op: 'voice.save',
        voice: {
          name,
          language: 'th',
          notes: 'Local guide voice (auto-planned from script data)',
          permission: 'local',
        },
      });
    }
  }

  // 3. For each script slot, create Beat + local Guide audio/request + Animatic still on V1
  let cursorSamples = sceneEnd(working);
  for (const slot of scriptDoc.slots) {
    const entry = scriptEntry(scriptDoc, slot.id);
    if (!entry) continue;
    const { shot } = entry;
    const durSec =
      typeof shot.duration === 'number' && Number.isFinite(shot.duration) && shot.duration > 0
        ? Math.min(60, shot.duration)
        : slotDurationSec;
    const range: Span = {
      from: cursorSamples,
      to: cursorSamples + sample(durSec),
    };

    pushStep({
      op: 'script.beat',
      slot: slot.id,
      range,
    });

    const lineText = (shot.dialogue || shot.narration || shot.action || shot.shotId).trim();
    const firstCharId = shot.characterRefs?.[0];
    const firstCharName = firstCharId
      ? scriptDoc.source.entities.find((e) => e.id === firstCharId)?.title
      : undefined;
    const speaker = working.session?.voices.find((v) => v.name === firstCharName) ?? working.session?.voices[0];

    // Add local guide cue if a local guide audio asset is supplied
    if (input.guideAudioAssetId && lineText) {
      pushStep({
        op: 'audio.add',
        assetId: input.guideAudioAssetId,
        department: 'Voice',
        guide: true,
        offset: range.from,
        speakerId: speaker?.id,
        text: lineText,
        beatId: working.session?.beats.at(-1)?.id,
      });
    } else if (input.guideVoice && lineText) {
      // Queue local Mac guide sound request (0 credits, 0 external calls)
      const req = planSound(working, assets, {
        mode: 'guide',
        text: lineText,
        voice: input.guideVoice,
        offset: range.from,
        department: 'Voice',
        duration: 0,
        speakerId: speaker?.id,
      });
      pushStep({ op: 'sound.request', request: req });
    }

    // Place still image as Animatic storyboard on V1 (no video generation!)
    if (input.stillAssetId) {
      pushStep({
        op: 'script.storyboard',
        slot: slot.id,
        assetId: input.stillAssetId,
        range,
        direction: true,
      });
    }

    cursorSamples = range.to;
  }

  return finalizeAgentPlan(sequence, working, assets, commands, stepPlans, {
    ...options,
    summary: `Guide audio & Animatic plan (${scriptDoc.slots.length} shot slot(s), 0 video jobs, 0 external calls)`,
    extraRisks: [
      'Script text treated strictly as data; no external video or paid provider calls queued.',
    ],
  });
}

/**
 * High-level planner: shift a speaker's dialogue cue by deltaSamples (e.g. +24,000 samples = +0.5s at 48 kHz)
 * while keeping other speakers and picture clips intact.
 */
export function planSpeakerPause(
  sequence: ProductionSequence,
  assets: ProductionAsset[],
  input: {
    speakerNameOrId: string;
    deltaSamples: number;
    cueIndex?: number;
  },
  options: PlanBatchOptions,
): AgentPlan {
  if (!Number.isSafeInteger(input.deltaSamples) || input.deltaSamples === 0) {
    throw new AgentError('invalid', 'deltaSamples must be a non-zero integer.', 2);
  }
  const voices = sequence.session?.voices ?? [];
  const voice = voices.find(
    (v) => v.id === input.speakerNameOrId || v.name.toLowerCase() === input.speakerNameOrId.toLowerCase(),
  );
  if (!voice) {
    throw new AgentError('not-found', `Speaker "${input.speakerNameOrId}" not found in sequence.`, 2);
  }
  const matchingCues = sequence.audio.filter((a) => a.cue?.speakerId === voice.id);
  if (matchingCues.length === 0) {
    throw new AgentError('not-found', `No dialogue cues found for speaker "${voice.name}".`, 2);
  }
  const index = input.cueIndex ?? 0;
  const target = matchingCues[index];
  if (!target) {
    throw new AgentError('not-found', `Cue index ${index} out of range for speaker "${voice.name}".`, 2);
  }
  const beforeOffset = sample(target.offset);
  const afterOffset = beforeOffset + input.deltaSamples;
  if (afterOffset < 0) {
    throw new AgentError('validation', 'Shifted cue offset cannot be negative.', 2);
  }
  const cmd: SessionCommand = {
    op: 'audio.edit',
    audioId: target.id,
    offset: afterOffset,
  };
  return planAgentBatch(sequence, assets, [cmd], {
    ...options,
    summary: `Shift speaker "${voice.name}" cue ${target.id} by ${input.deltaSamples > 0 ? '+' : ''}${input.deltaSamples} samples (${(input.deltaSamples / AUDIO_RATE).toFixed(3)}s at 48 kHz); picture and other speakers unchanged`,
  });
}

export function verifyAgentApproval(
  plan: AgentPlan,
  currentSequence: ProductionSequence,
  currentRevision: number,
  policy: AgentPolicy,
  approval: AgentApproval,
): void {
  if (approval.planId !== plan.planId || approval.planHash !== plan.planHash) {
    throw new AgentError(
      'approval-mismatch',
      'Approval does not match the frozen plan ID or plan hash.',
      3,
    );
  }
  if (
    approval.baseRevision !== plan.baseRevision ||
    currentRevision !== plan.baseRevision ||
    hashSequence(currentSequence) !== plan.baseHash
  ) {
    throw new AgentError(
      'stale-revision',
      `Sequence or revision changed since planning (expected rev ${plan.baseRevision}, got rev ${currentRevision}). Re-plan before applying.`,
      4,
      { expectedRevision: plan.baseRevision, currentRevision },
    );
  }

  const granted = new Set<AgentPermission>(policy.permissions);
  const missing = plan.requiredPermissions.filter((p) => !granted.has(p));
  if (missing.length > 0) {
    throw new AgentError(
      'permission-denied',
      `Actor "${policy.actor}" lacks required permission(s): ${missing.join(', ')}.`,
      3,
      { missing },
    );
  }

  if (plan.externalCalls > 0) {
    if (!policy.allowExternal) {
      throw new AgentError(
        'permission-denied',
        'External provider calls are disabled by policy.',
        3,
      );
    }
    if (!plan.maxCost.known || plan.maxCost.credits === null || plan.maxCost.usd === null) {
      throw new AgentError(
        'unknown-cost',
        'Cannot execute plan with unknown external cost.',
        3,
      );
    }
  }
}

export function applyAgentBatch(
  sequence: ProductionSequence,
  plan: AgentPlan,
): ProductionSequence {
  if (hashSequence(sequence) !== plan.baseHash) {
    throw new AgentError(
      'stale-revision',
      'Sequence state changed since plan creation. Review and plan again.',
      4,
    );
  }
  let working = sequence;
  for (const step of plan.stepPlans) {
    working = applySession(working, step);
  }
  if (hashSequence(working) !== plan.resultHash) {
    throw new AgentError(
      'conflict',
      'Applied sequence hash did not match planned result hash.',
      2,
    );
  }
  return working;
}

export function undoAgentBatch(
  sequence: ProductionSequence,
  plan: AgentPlan,
): ProductionSequence {
  if (hashSequence(sequence) !== plan.resultHash) {
    throw new AgentError(
      'stale-revision',
      'Sequence has changed since this plan was applied. Cannot undo automatically without overwriting newer edits.',
      4,
    );
  }
  let working = sequence;
  for (let i = plan.stepPlans.length - 1; i >= 0; i--) {
    working = applySession(working, plan.stepPlans[i], true);
  }
  if (hashSequence(working) !== plan.baseHash) {
    throw new AgentError(
      'conflict',
      'Undone sequence hash did not match original base hash.',
      2,
    );
  }
  return working;
}
