import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  emptyStudio,
  type ProductionLibrary,
  type ProductionSequence,
} from '../src/models/assets';
import { validateStudio } from '../src/models/production';
import {
  AGENT_SCHEMA_VERSION,
  AgentError,
  applyAgentBatch,
  hashSequence,
  inspectSequenceForAgent,
  planAgentBatch,
  planGuideAndAnimatic,
  planSpeakerPause,
  undoAgentBatch,
  verifyAgentApproval,
  type AgentApproval,
  type AgentPlan,
  type AgentPolicy,
} from '../src/models/sessionAgent';
import type { SessionCommand } from '../src/models/sessionCommands';
import type { ProductionPackage } from '../src/models/productionPackage';

export interface AgentJobRecord {
  jobId: string;
  requestId: string;
  idempotencyKey: string;
  planId: string;
  actor: string;
  provider: string;
  model: string;
  status: 'reserved' | 'dispatched' | 'completed' | 'failed' | 'unknown';
  reservedCredits: number;
  reservedUsd: number;
  actualCredits?: number;
  actualUsd?: number;
  createdAt: string;
  updatedAt: string;
  note?: string;
}

export interface AgentAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: 'plan' | 'apply' | 'undo' | 'recover' | 'job.dispatch' | 'job.reconcile';
  planId?: string;
  applyId?: string;
  requestId?: string;
  idempotencyKey?: string;
  baseRevision?: number;
  afterRevision?: number;
  status: 'ok' | 'rejected' | 'idempotent-replay';
  errorCode?: string;
  note?: string;
  externalCostsRefunded?: boolean;
}

export interface AppliedRecord {
  applyId: string;
  planId: string;
  requestId: string;
  idempotencyKey: string;
  actor: string;
  baseRevision: number;
  afterRevision: number;
  resultHash: string;
  externalCalls: number;
  reservedCredits: number;
  undoneAt?: string;
  timestamp: string;
}

export interface AgentLedger {
  schemaVersion: typeof AGENT_SCHEMA_VERSION;
  budgetSpentCredits: number;
  budgetSpentUsd: number;
  plans: Record<string, AgentPlan>;
  applied: Record<string, AppliedRecord>;
  idempotency: Record<string, string>; // idempotencyKey -> applyId
  jobs: AgentJobRecord[];
  audit: AgentAuditEntry[];
}

function emptyLedger(): AgentLedger {
  return {
    schemaVersion: AGENT_SCHEMA_VERSION,
    budgetSpentCredits: 0,
    budgetSpentUsd: 0,
    plans: {},
    applied: {},
    idempotency: {},
    jobs: [],
    audit: [],
  };
}

const productionPath = (projectDir: string) => path.join(projectDir, 'production.json');
const ledgerPath = (projectDir: string) => path.join(projectDir, 'agent-ledger.json');
const lockPath = (projectDir: string) => path.join(projectDir, '.agent.lock');

async function atomicWriteJson(filePath: string, data: unknown) {
  const tmp = `${filePath}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    await fs.rename(tmp, filePath);
  } finally {
    await fs.unlink(tmp).catch(() => {});
  }
}

export async function withProjectLock<T>(projectDir: string, fn: () => Promise<T>, timeoutMs = 10000): Promise<T> {
  const lockFile = lockPath(projectDir);
  const start = Date.now();
  let handle: fs.FileHandle | null = null;
  while (!handle) {
    try {
      handle = await fs.open(lockFile, 'wx', 0o600);
      await handle.writeFile(JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString() }));
    } catch (err: any) {
      if (err.code !== 'EEXIST') throw err;
      // Check stale lock older than 30 seconds
      const stat = await fs.stat(lockFile).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > 30000) {
        await fs.unlink(lockFile).catch(() => {});
        continue;
      }
      if (Date.now() - start > timeoutMs) {
        throw new AgentError('conflict', 'Timed out waiting for project agent lock.', 2);
      }
      await new Promise((r) => setTimeout(r, 15 + Math.floor(Math.random() * 25)));
    }
  }
  try {
    return await fn();
  } finally {
    await handle.close().catch(() => {});
    await fs.unlink(lockFile).catch(() => {});
  }
}

export async function readProductionLibrary(projectDir: string): Promise<ProductionLibrary> {
  let raw: string;
  try {
    raw = await fs.readFile(productionPath(projectDir), 'utf8');
  } catch (err: any) {
    if (err.code === 'ENOENT') {
      return { schemaVersion: 1, revision: 0, assets: [], studio: emptyStudio() };
    }
    throw err;
  }
  let data: ProductionLibrary;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new AgentError('validation', 'production.json is unreadable JSON.', 2);
  }
  if (data.schemaVersion !== 1 || !Number.isSafeInteger(data.revision) || !Array.isArray(data.assets)) {
    throw new AgentError('validation', 'Invalid production.json schema.', 2);
  }
  if (data.studio) {
    try {
      validateStudio(data.studio, data.assets);
    } catch (err: any) {
      throw new AgentError('validation', err?.message || 'Invalid studio metadata in production.json.', 2);
    }
  }
  return data;
}

export async function readAgentLedger(projectDir: string): Promise<AgentLedger> {
  try {
    const raw = await fs.readFile(ledgerPath(projectDir), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed?.schemaVersion !== AGENT_SCHEMA_VERSION) {
      throw new AgentError('validation', 'Unsupported agent-ledger.json schemaVersion.', 2);
    }
    return parsed as AgentLedger;
  } catch (err: any) {
    if (err.code === 'ENOENT') return emptyLedger();
    if (err instanceof AgentError) throw err;
    throw new AgentError('validation', 'agent-ledger.json is unreadable.', 2);
  }
}

function getSequence(lib: ProductionLibrary, sequenceId?: string): ProductionSequence {
  const studio = lib.studio ?? emptyStudio();
  if (!sequenceId || sequenceId === 'main' || sequenceId === studio.sequence.session?.id) {
    return studio.sequence;
  }
  const named = studio.savedSequences?.find((ns) => ns.id === sequenceId);
  if (named) return named.sequence;
  throw new AgentError('not-found', `Sequence "${sequenceId}" not found.`, 2);
}

function setSequence(lib: ProductionLibrary, nextSeq: ProductionSequence, sequenceId?: string): ProductionLibrary {
  const studio = structuredClone(lib.studio ?? emptyStudio());
  if (!sequenceId || sequenceId === 'main' || sequenceId === studio.sequence.session?.id) {
    studio.sequence = nextSeq;
  } else {
    const idx = studio.savedSequences?.findIndex((ns) => ns.id === sequenceId) ?? -1;
    if (idx < 0) throw new AgentError('not-found', `Sequence "${sequenceId}" not found.`, 2);
    studio.savedSequences![idx] = {
      ...studio.savedSequences![idx],
      sequence: nextSeq,
    };
  }
  // Always validate before writing
  validateStudio(studio, lib.assets);
  return {
    ...lib,
    revision: lib.revision + 1,
    studio,
  };
}

export function activeReservedBudget(ledger: AgentLedger): { credits: number; usd: number } {
  let credits = 0;
  let usd = 0;
  for (const job of ledger.jobs) {
    if (job.status === 'reserved' || job.status === 'dispatched' || job.status === 'unknown') {
      credits += job.reservedCredits;
      usd += job.reservedUsd;
    }
  }
  return { credits, usd };
}

export async function agentInspect(projectDir: string, sequenceId?: string) {
  const lib = await readProductionLibrary(projectDir);
  const ledger = await readAgentLedger(projectDir);
  const seq = getSequence(lib, sequenceId);
  const reserved = activeReservedBudget(ledger);
  return {
    schemaVersion: AGENT_SCHEMA_VERSION,
    projectDir,
    revision: lib.revision,
    assetCount: lib.assets.length,
    assets: lib.assets.map((a) => ({ id: a.id, name: a.name, kind: a.kind, duration: a.metadata?.duration })),
    sequence: inspectSequenceForAgent(seq),
    budget: {
      spentCredits: ledger.budgetSpentCredits,
      spentUsd: ledger.budgetSpentUsd,
      reservedCredits: reserved.credits,
      reservedUsd: reserved.usd,
    },
    pendingJobs: ledger.jobs.filter((j) => j.status === 'reserved' || j.status === 'dispatched' || j.status === 'unknown'),
    recentAudit: ledger.audit.slice(-10),
  };
}

export async function agentValidate(projectDir: string, sequenceId?: string) {
  const lib = await readProductionLibrary(projectDir);
  const seq = getSequence(lib, sequenceId);
  const studio = lib.studio ?? emptyStudio();
  validateStudio(studio, lib.assets);
  return {
    schemaVersion: AGENT_SCHEMA_VERSION,
    valid: true,
    revision: lib.revision,
    sequenceHash: hashSequence(seq),
    assetCount: lib.assets.length,
  };
}

export async function agentPlan(
  projectDir: string,
  input:
    | { kind: 'commands'; commands: SessionCommand[]; summary?: string }
    | {
        kind: 'guide-and-animatic';
        pack?: ProductionPackage | string;
        manualText?: string;
        stillAssetId?: string;
        guideAudioAssetId?: string;
        guideVoice?: string;
        slotDurationSec?: number;
      }
    | { kind: 'pause-speaker'; speakerNameOrId: string; deltaSamples: number; cueIndex?: number },
  options: {
    projectId?: string;
    sequenceId?: string;
    actor: string;
    persistPlan?: boolean;
  },
): Promise<AgentPlan> {
  const lib = await readProductionLibrary(projectDir);
  const seq = getSequence(lib, options.sequenceId);
  const baseOpts = {
    projectId: options.projectId ?? path.basename(projectDir),
    sequenceId: options.sequenceId,
    baseRevision: lib.revision,
    actor: options.actor,
    store: lib.studio?.shootingTakes,
  };

  let plan: AgentPlan;
  if (input.kind === 'commands') {
    plan = planAgentBatch(seq, lib.assets, input.commands, { ...baseOpts, summary: input.summary });
  } else if (input.kind === 'guide-and-animatic') {
    plan = planGuideAndAnimatic(seq, lib.assets, input, baseOpts);
  } else {
    plan = planSpeakerPause(seq, lib.assets, input, baseOpts);
  }

  // Dry-run by default: does NOT write production.json or call any provider.
  // Optionally saves plan metadata to agent-ledger.json so CLI apply can reference planId.
  if (options.persistPlan) {
    await withProjectLock(projectDir, async () => {
      const ledger = await readAgentLedger(projectDir);
      ledger.plans[plan.planId] = plan;
      ledger.audit.push({
        id: 'aud_' + randomUUID().slice(0, 12),
        timestamp: new Date().toISOString(),
        actor: options.actor,
        action: 'plan',
        planId: plan.planId,
        requestId: plan.requestId,
        baseRevision: plan.baseRevision,
        status: 'ok',
        note: plan.summary,
      });
      await atomicWriteJson(ledgerPath(projectDir), ledger);
    });
  }

  return plan;
}

export interface AgentApplyResult {
  schemaVersion: typeof AGENT_SCHEMA_VERSION;
  status: 'applied' | 'idempotent-replay';
  applyId: string;
  planId: string;
  requestId: string;
  idempotencyKey: string;
  actor: string;
  baseRevision: number;
  afterRevision: number;
  resultHash: string;
  reservedCredits: number;
  jobs: AgentJobRecord[];
}

export async function agentApply(
  projectDir: string,
  input: {
    plan?: AgentPlan;
    planId?: string;
    approval: AgentApproval;
    idempotencyKey: string;
    policy: AgentPolicy;
    sequenceId?: string;
    /** Optional mock/external dispatcher for testing crash/recovery without calling real providers */
    dispatchJob?: (job: AgentJobRecord) => Promise<'dispatched' | 'completed' | 'failed' | 'unknown'>;
  },
): Promise<AgentApplyResult> {
  if (!input.idempotencyKey || !input.idempotencyKey.trim()) {
    throw new AgentError('invalid', 'idempotencyKey is required for apply.', 2);
  }

  return withProjectLock(projectDir, async () => {
    const ledger = await readAgentLedger(projectDir);

    // 1. Idempotency check (even across restarts and after Undo)
    const existingApplyId = ledger.idempotency[input.idempotencyKey];
    if (existingApplyId && ledger.applied[existingApplyId]) {
      const rec = ledger.applied[existingApplyId];
      ledger.audit.push({
        id: 'aud_' + randomUUID().slice(0, 12),
        timestamp: new Date().toISOString(),
        actor: input.policy.actor,
        action: 'apply',
        planId: rec.planId,
        applyId: rec.applyId,
        requestId: rec.requestId,
        idempotencyKey: input.idempotencyKey,
        baseRevision: rec.baseRevision,
        afterRevision: rec.afterRevision,
        status: 'idempotent-replay',
        note: 'Duplicate idempotencyKey detected; returned prior result without re-applying or re-spending.',
      });
      await atomicWriteJson(ledgerPath(projectDir), ledger);
      return {
        schemaVersion: AGENT_SCHEMA_VERSION,
        status: 'idempotent-replay',
        applyId: rec.applyId,
        planId: rec.planId,
        requestId: rec.requestId,
        idempotencyKey: rec.idempotencyKey,
        actor: rec.actor,
        baseRevision: rec.baseRevision,
        afterRevision: rec.afterRevision,
        resultHash: rec.resultHash,
        reservedCredits: rec.reservedCredits,
        jobs: ledger.jobs.filter((j) => j.idempotencyKey === input.idempotencyKey),
      };
    }

    const plan = input.plan ?? (input.planId ? ledger.plans[input.planId] : undefined);
    if (!plan) {
      throw new AgentError('not-found', `Plan "${input.planId ?? '(none)'}" not found.`, 2);
    }

    const lib = await readProductionLibrary(projectDir);
    const currentSeq = getSequence(lib, input.sequenceId ?? plan.sequenceId);

    // 2. Verify approval binding, revision, hash, permissions, and known cost at executor
    try {
      verifyAgentApproval(plan, currentSeq, lib.revision, input.policy, input.approval);
    } catch (err: any) {
      ledger.audit.push({
        id: 'aud_' + randomUUID().slice(0, 12),
        timestamp: new Date().toISOString(),
        actor: input.policy.actor,
        action: 'apply',
        planId: plan.planId,
        requestId: plan.requestId,
        idempotencyKey: input.idempotencyKey,
        baseRevision: lib.revision,
        status: 'rejected',
        errorCode: err instanceof AgentError ? err.code : 'invalid',
        note: err?.message,
      });
      await atomicWriteJson(ledgerPath(projectDir), ledger);
      throw err;
    }

    // 3. Atomic budget reservation check (spent + active reserved + this plan <= cap)
    const planCredits = plan.maxCost.credits ?? 0;
    const planUsd = plan.maxCost.usd ?? 0;
    const active = activeReservedBudget(ledger);
    if (
      plan.externalCalls > 0 &&
      typeof input.policy.maxCredits === 'number' &&
      ledger.budgetSpentCredits + active.credits + planCredits > input.policy.maxCredits
    ) {
      const err = new AgentError(
        'budget-exceeded',
        `Budget cap exceeded: spent (${ledger.budgetSpentCredits}) + pending (${active.credits}) + requested (${planCredits}) > cap (${input.policy.maxCredits}).`,
        3,
        {
          spent: ledger.budgetSpentCredits,
          pending: active.credits,
          requested: planCredits,
          cap: input.policy.maxCredits,
        },
      );
      ledger.audit.push({
        id: 'aud_' + randomUUID().slice(0, 12),
        timestamp: new Date().toISOString(),
        actor: input.policy.actor,
        action: 'apply',
        planId: plan.planId,
        requestId: plan.requestId,
        idempotencyKey: input.idempotencyKey,
        baseRevision: lib.revision,
        status: 'rejected',
        errorCode: err.code,
        note: err.message,
      });
      await atomicWriteJson(ledgerPath(projectDir), ledger);
      throw err;
    }
    if (
      plan.externalCalls > 0 &&
      typeof input.policy.maxUsd === 'number' &&
      ledger.budgetSpentUsd + active.usd + planUsd > input.policy.maxUsd
    ) {
      throw new AgentError(
        'budget-exceeded',
        `USD budget cap exceeded: spent (${ledger.budgetSpentUsd}) + pending (${active.usd}) + requested (${planUsd}) > cap (${input.policy.maxUsd}).`,
        3,
      );
    }

    // 4. Reserve jobs in ledger BEFORE mutating or dispatching (crash safety)
    const createdJobs: AgentJobRecord[] = [];
    const now = new Date().toISOString();
    if (plan.externalCalls > 0) {
      const job: AgentJobRecord = {
        jobId: 'job_' + randomUUID().slice(0, 12),
        requestId: plan.requestId,
        idempotencyKey: input.idempotencyKey,
        planId: plan.planId,
        actor: input.policy.actor,
        provider: 'external',
        model: plan.commands.map((c) => c.op).join(','),
        status: 'reserved',
        reservedCredits: planCredits,
        reservedUsd: planUsd,
        createdAt: now,
        updatedAt: now,
      };
      ledger.jobs.push(job);
      createdJobs.push(job);
      // Persist reservation before any external dispatch
      await atomicWriteJson(ledgerPath(projectDir), ledger);
    }

    // 5. Apply document changes through shared applySession + validateStudio
    const nextSeq = applyAgentBatch(currentSeq, plan);
    const nextLib = setSequence(lib, nextSeq, input.sequenceId ?? plan.sequenceId);
    await atomicWriteJson(productionPath(projectDir), nextLib);

    // 6. Optional job dispatch (for mock/test crash scenarios)
    for (const job of createdJobs) {
      if (input.dispatchJob) {
        job.status = 'dispatched';
        job.updatedAt = new Date().toISOString();
        await atomicWriteJson(ledgerPath(projectDir), ledger);
        const outcome = await input.dispatchJob(job);
        job.status = outcome;
        job.updatedAt = new Date().toISOString();
        if (outcome === 'completed') {
          job.actualCredits = job.reservedCredits;
          job.actualUsd = job.reservedUsd;
          ledger.budgetSpentCredits += job.reservedCredits;
          ledger.budgetSpentUsd += job.reservedUsd;
        }
      }
    }

    // 7. Record applied entry & idempotency
    const applyId = 'app_' + randomUUID().slice(0, 12);
    ledger.plans[plan.planId] = plan;
    ledger.applied[applyId] = {
      applyId,
      planId: plan.planId,
      requestId: plan.requestId,
      idempotencyKey: input.idempotencyKey,
      actor: input.policy.actor,
      baseRevision: lib.revision,
      afterRevision: nextLib.revision,
      resultHash: plan.resultHash,
      externalCalls: plan.externalCalls,
      reservedCredits: planCredits,
      timestamp: new Date().toISOString(),
    };
    ledger.idempotency[input.idempotencyKey] = applyId;
    ledger.audit.push({
      id: 'aud_' + randomUUID().slice(0, 12),
      timestamp: new Date().toISOString(),
      actor: input.policy.actor,
      action: 'apply',
      planId: plan.planId,
      applyId,
      requestId: plan.requestId,
      idempotencyKey: input.idempotencyKey,
      baseRevision: lib.revision,
      afterRevision: nextLib.revision,
      status: 'ok',
      note: plan.summary,
    });
    await atomicWriteJson(ledgerPath(projectDir), ledger);

    return {
      schemaVersion: AGENT_SCHEMA_VERSION,
      status: 'applied',
      applyId,
      planId: plan.planId,
      requestId: plan.requestId,
      idempotencyKey: input.idempotencyKey,
      actor: input.policy.actor,
      baseRevision: lib.revision,
      afterRevision: nextLib.revision,
      resultHash: plan.resultHash,
      reservedCredits: planCredits,
      jobs: createdJobs,
    };
  });
}

export async function agentUndo(
  projectDir: string,
  input: {
    applyId: string;
    policy: AgentPolicy;
    sequenceId?: string;
  },
) {
  return withProjectLock(projectDir, async () => {
    const ledger = await readAgentLedger(projectDir);
    const rec = ledger.applied[input.applyId];
    if (!rec) {
      throw new AgentError('not-found', `Applied batch "${input.applyId}" not found.`, 2);
    }
    if (rec.undoneAt) {
      throw new AgentError('conflict', `Applied batch "${input.applyId}" was already undone at ${rec.undoneAt}.`, 2);
    }
    if (!input.policy.permissions.includes('draft.edit')) {
      throw new AgentError('permission-denied', `Actor "${input.policy.actor}" lacks draft.edit permission for undo.`, 3);
    }
    const plan = ledger.plans[rec.planId];
    if (!plan) {
      throw new AgentError('not-found', `Original plan "${rec.planId}" not found in ledger.`, 2);
    }

    const lib = await readProductionLibrary(projectDir);
    const currentSeq = getSequence(lib, input.sequenceId ?? plan.sequenceId);
    const restoredSeq = undoAgentBatch(currentSeq, plan);
    const nextLib = setSequence(lib, restoredSeq, input.sequenceId ?? plan.sequenceId);
    await atomicWriteJson(productionPath(projectDir), nextLib);

    rec.undoneAt = new Date().toISOString();
    ledger.audit.push({
      id: 'aud_' + randomUUID().slice(0, 12),
      timestamp: rec.undoneAt,
      actor: input.policy.actor,
      action: 'undo',
      planId: plan.planId,
      applyId: rec.applyId,
      requestId: rec.requestId,
      baseRevision: lib.revision,
      afterRevision: nextLib.revision,
      status: 'ok',
      externalCostsRefunded: false,
      note:
        rec.externalCalls > 0
          ? 'Document edits reverted. External provider jobs and credits are NOT cancelled or refunded.'
          : 'Document edits reverted cleanly.',
    });
    await atomicWriteJson(ledgerPath(projectDir), ledger);

    return {
      schemaVersion: AGENT_SCHEMA_VERSION,
      status: 'undone' as const,
      applyId: rec.applyId,
      planId: plan.planId,
      baseRevision: lib.revision,
      afterRevision: nextLib.revision,
      restoredHash: hashSequence(restoredSeq),
      externalCostsRefunded: false,
      mediaPreserved: true,
      note:
        rec.externalCalls > 0
          ? 'Document edits reverted; external provider jobs/charges cannot be reversed by undo.'
          : 'Document edits reverted; media and audit ledger preserved.',
    };
  });
}

export async function agentRecover(
  projectDir: string,
  options?: {
    actor?: string;
    retryJobId?: string;
    reconcile?: { jobId: string; outcome: 'completed' | 'failed'; actualCredits?: number; actualUsd?: number; note?: string };
  },
) {
  return withProjectLock(projectDir, async () => {
    const ledger = await readAgentLedger(projectDir);
    const actor = options?.actor ?? 'system-recover';

    // Block blind retry on dispatched/unknown jobs!
    if (options?.retryJobId) {
      const job = ledger.jobs.find((j) => j.jobId === options.retryJobId);
      if (!job) throw new AgentError('not-found', `Job "${options.retryJobId}" not found.`, 2);
      if (job.status === 'dispatched' || job.status === 'unknown') {
        throw new AgentError(
          'ambiguous-job',
          `Refusing to retry job "${job.jobId}" while status is "${job.status}". Reconcile provider outcome before retrying to prevent duplicate sends.`,
          2,
          { jobId: job.jobId, status: job.status },
        );
      }
      if (job.status === 'completed') {
        throw new AgentError('conflict', `Job "${job.jobId}" already completed; retry not allowed.`, 2);
      }
    }

    if (options?.reconcile) {
      const { jobId, outcome, actualCredits, actualUsd, note } = options.reconcile;
      const job = ledger.jobs.find((j) => j.jobId === jobId);
      if (!job) throw new AgentError('not-found', `Job "${jobId}" not found.`, 2);
      if (job.status === 'completed' || job.status === 'failed') {
        throw new AgentError('conflict', `Job "${jobId}" is already finalized (${job.status}).`, 2);
      }
      job.status = outcome;
      job.updatedAt = new Date().toISOString();
      if (note) job.note = note;
      if (outcome === 'completed') {
        job.actualCredits = actualCredits ?? job.reservedCredits;
        job.actualUsd = actualUsd ?? job.reservedUsd;
        ledger.budgetSpentCredits += job.actualCredits;
        ledger.budgetSpentUsd += job.actualUsd;
      } else {
        job.actualCredits = 0;
        job.actualUsd = 0;
      }
      ledger.audit.push({
        id: 'aud_' + randomUUID().slice(0, 12),
        timestamp: job.updatedAt,
        actor,
        action: 'job.reconcile',
        planId: job.planId,
        requestId: job.requestId,
        status: 'ok',
        note: `Reconciled job ${jobId} -> ${outcome}`,
      });
      await atomicWriteJson(ledgerPath(projectDir), ledger);
    }

    const ambiguous = ledger.jobs.filter((j) => j.status === 'dispatched' || j.status === 'unknown');
    const reserved = ledger.jobs.filter((j) => j.status === 'reserved');
    const budget = activeReservedBudget(ledger);

    return {
      schemaVersion: AGENT_SCHEMA_VERSION,
      ambiguousJobs: ambiguous,
      reservedJobs: reserved,
      canAutoRetry: ambiguous.length === 0,
      budget: {
        spentCredits: ledger.budgetSpentCredits,
        spentUsd: ledger.budgetSpentUsd,
        reservedCredits: budget.credits,
        reservedUsd: budget.usd,
      },
      allJobs: ledger.jobs,
    };
  });
}
