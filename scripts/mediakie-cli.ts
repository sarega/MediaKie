#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  AGENT_PERMISSIONS,
  AGENT_SCHEMA_VERSION,
  AgentError,
  DEFAULT_AGENT_PERMISSIONS,
  type AgentPermission,
} from '../src/models/sessionAgent';
import { inspectProductionPackage } from '../src/models/productionPackage';
import { maxCueFileBytes, parseCueFile } from '../src/models/soundCues';
import {
  agentApply,
  agentInspect,
  agentPlan,
  agentRecover,
  agentUndo,
  agentValidate,
} from '../providers/agent-runtime';

function parseArgs(argv: string[]) {
  const command = argv[0];
  const flags: Record<string, string | boolean> = {};
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    }
  }
  return { command, flags };
}

function strFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const v = flags[key];
  return typeof v === 'string' ? v : undefined;
}

function parsePermissions(raw?: string): AgentPermission[] {
  if (!raw) return [...DEFAULT_AGENT_PERMISSIONS];
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const p of list) {
    if (!(AGENT_PERMISSIONS as readonly string[]).includes(p)) {
      throw new AgentError('invalid', `Unknown permission "${p}". Valid: ${AGENT_PERMISSIONS.join(', ')}`, 2);
    }
  }
  return list as AgentPermission[];
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));
  if (!command || command === '--help' || command === 'help') {
    console.log(
      JSON.stringify(
        {
          schemaVersion: AGENT_SCHEMA_VERSION,
          ok: true,
          command: 'help',
          usage: {
            inspect: 'mediakie-cli inspect --project-dir <dir> [--sequence <id>]',
            soundCues: 'mediakie-cli plan --project-dir <dir> --intent sound-cues --cues <cues.json> [--sequence <id>] [--save]',
            validate: 'mediakie-cli validate --project-dir <dir> [--package <json-file>]',
            plan: 'mediakie-cli plan --project-dir <dir> (--commands <json-file> | --intent guide-and-animatic --package <json-file> [--still <assetId>] [--guide-audio <assetId>] | --intent pause-speaker --speaker <name> --delta-samples <int>) [--actor <name>] [--save]',
            apply: 'mediakie-cli apply --project-dir <dir> --plan <planId> --approve <planHash> --base-revision <n> --idempotency-key <key> [--actor <name>] [--permissions read,plan,draft.edit] [--max-credits <n>] [--allow-external]',
            undo: 'mediakie-cli undo --project-dir <dir> --apply <applyId> [--actor <name>] [--permissions read,plan,draft.edit]',
            status: 'mediakie-cli status --project-dir <dir>',
            recover: 'mediakie-cli recover --project-dir <dir> [--retry-job <jobId>] [--reconcile <jobId> --outcome completed|failed]',
          },
          exitCodes: {
            0: 'ok',
            1: 'unexpected-error',
            2: 'invalid-or-conflict',
            3: 'permission-or-budget-denied',
            4: 'stale-revision',
          },
        },
        null,
        2,
      ),
    );
    return;
  }

  const projectDir = strFlag(flags, 'project-dir');
  if (!projectDir) {
    throw new AgentError('invalid', '--project-dir is required.', 2);
  }
  const absProjectDir = path.resolve(projectDir);
  const sequenceId = strFlag(flags, 'sequence');
  const actor = strFlag(flags, 'actor') ?? 'agent-cli';

  switch (command) {
    case 'inspect': {
      const result = await agentInspect(absProjectDir, sequenceId);
      console.log(JSON.stringify({ schemaVersion: AGENT_SCHEMA_VERSION, ok: true, command, result }, null, 2));
      return;
    }

    case 'validate': {
      const pkgFile = strFlag(flags, 'package');
      let packageSummary: { packageId: string; sceneCount: number; shotCount: number } | undefined;
      if (pkgFile) {
        const raw = await fs.readFile(path.resolve(pkgFile), 'utf8');
        const pack = inspectProductionPackage(raw);
        packageSummary = {
          packageId: pack.packageId,
          sceneCount: pack.scenes.length,
          shotCount: pack.scenes.reduce((acc, s) => acc + s.shots.length, 0),
        };
      }
      const result = await agentValidate(absProjectDir, sequenceId);
      console.log(
        JSON.stringify(
          { schemaVersion: AGENT_SCHEMA_VERSION, ok: true, command, result: { ...result, packageSummary } },
          null,
          2,
        ),
      );
      return;
    }

    case 'plan': {
      const intent = strFlag(flags, 'intent');
      const commandsFile = strFlag(flags, 'commands');
      const persistPlan = Boolean(flags.save);

      let plan;
      if (commandsFile) {
        const raw = await fs.readFile(path.resolve(commandsFile), 'utf8');
        const parsed = JSON.parse(raw);
        const commands = Array.isArray(parsed) ? parsed : parsed.commands;
        plan = await agentPlan(
          absProjectDir,
          { kind: 'commands', commands, summary: parsed.summary },
          { sequenceId, actor, persistPlan },
        );
      } else if (intent === 'sound-cues') {
        const file = strFlag(flags, 'cues');
        if (!file) throw new AgentError('invalid', 'Specify --cues <cues.json>.', 2);
        let reply;
        try {
          const stat = await fs.stat(file);
          if (!stat.isFile() || stat.size > maxCueFileBytes) throw Error('Choose a cue file up to 128 KiB.');
          reply = parseCueFile(await fs.readFile(file, 'utf8'));
        } catch (error) {
          throw new AgentError('invalid', error.message, 2);
        }
        plan = await agentPlan(
          absProjectDir,
          { kind: 'commands', commands: [{ op: 'sound.cues', reply }], summary: 'Import draft sound cues' },
          { sequenceId, actor, persistPlan },
        );
      } else if (intent === 'guide-and-animatic') {
        const pkgFile = strFlag(flags, 'package');
        const manualFile = strFlag(flags, 'manual');
        const pack = pkgFile ? await fs.readFile(path.resolve(pkgFile), 'utf8') : undefined;
        const manualText = manualFile ? await fs.readFile(path.resolve(manualFile), 'utf8') : undefined;
        plan = await agentPlan(
          absProjectDir,
          {
            kind: 'guide-and-animatic',
            pack,
            manualText,
            stillAssetId: strFlag(flags, 'still'),
            guideAudioAssetId: strFlag(flags, 'guide-audio'),
            guideVoice: strFlag(flags, 'guide-voice'),
          },
          { sequenceId, actor, persistPlan },
        );
      } else if (intent === 'pause-speaker') {
        const speaker = strFlag(flags, 'speaker');
        const deltaRaw = strFlag(flags, 'delta-samples');
        const cueIdxRaw = strFlag(flags, 'cue-index');
        if (!speaker || !deltaRaw) {
          throw new AgentError('invalid', '--speaker and --delta-samples are required for pause-speaker.', 2);
        }
        plan = await agentPlan(
          absProjectDir,
          {
            kind: 'pause-speaker',
            speakerNameOrId: speaker,
            deltaSamples: Number(deltaRaw),
            cueIndex: cueIdxRaw !== undefined ? Number(cueIdxRaw) : undefined,
          },
          { sequenceId, actor, persistPlan },
        );
      } else {
        throw new AgentError('invalid', 'Specify --commands <file> or --intent sound-cues|guide-and-animatic|pause-speaker.', 2);
      }

      // Omit bulky serialized stepPlans from stdout summary; full plan is persisted when --save is passed.
      const { stepPlans: _steps, ...printable } = plan;
      console.log(
        JSON.stringify(
          { schemaVersion: AGENT_SCHEMA_VERSION, ok: true, command, plan: printable, saved: persistPlan },
          null,
          2,
        ),
      );
      return;
    }

    case 'apply': {
      const planId = strFlag(flags, 'plan');
      const planHash = strFlag(flags, 'approve');
      const baseRevisionRaw = strFlag(flags, 'base-revision');
      const idempotencyKey = strFlag(flags, 'idempotency-key');
      if (!planId || !planHash || baseRevisionRaw === undefined || !idempotencyKey) {
        throw new AgentError(
          'invalid',
          '--plan, --approve <planHash>, --base-revision <n>, and --idempotency-key are required.',
          2,
        );
      }
      const maxCreditsRaw = strFlag(flags, 'max-credits');
      const result = await agentApply(absProjectDir, {
        planId,
        approval: {
          planId,
          planHash,
          baseRevision: Number(baseRevisionRaw),
        },
        idempotencyKey,
        sequenceId,
        policy: {
          actor,
          permissions: parsePermissions(strFlag(flags, 'permissions')),
          maxCredits: maxCreditsRaw !== undefined ? Number(maxCreditsRaw) : undefined,
          allowExternal: Boolean(flags['allow-external']),
        },
      });
      console.log(JSON.stringify({ schemaVersion: AGENT_SCHEMA_VERSION, ok: true, command, result }, null, 2));
      return;
    }

    case 'undo': {
      const applyId = strFlag(flags, 'apply');
      if (!applyId) throw new AgentError('invalid', '--apply <applyId> is required.', 2);
      const result = await agentUndo(absProjectDir, {
        applyId,
        sequenceId,
        policy: {
          actor,
          permissions: parsePermissions(strFlag(flags, 'permissions')),
        },
      });
      console.log(JSON.stringify({ schemaVersion: AGENT_SCHEMA_VERSION, ok: true, command, result }, null, 2));
      return;
    }

    case 'status': {
      const result = await agentRecover(absProjectDir, { actor });
      console.log(JSON.stringify({ schemaVersion: AGENT_SCHEMA_VERSION, ok: true, command, result }, null, 2));
      return;
    }

    case 'recover': {
      const retryJobId = strFlag(flags, 'retry-job');
      const reconcileId = strFlag(flags, 'reconcile');
      const outcome = strFlag(flags, 'outcome');
      if (reconcileId && outcome !== 'completed' && outcome !== 'failed') {
        throw new AgentError('invalid', '--outcome must be "completed" or "failed".', 2);
      }
      const result = await agentRecover(absProjectDir, {
        actor,
        retryJobId,
        reconcile: reconcileId
          ? { jobId: reconcileId, outcome: outcome as 'completed' | 'failed' }
          : undefined,
      });
      console.log(JSON.stringify({ schemaVersion: AGENT_SCHEMA_VERSION, ok: true, command, result }, null, 2));
      return;
    }

    default:
      throw new AgentError('invalid', `Unknown command "${command}". Run with --help for usage.`, 2);
  }
}

main().catch((err: unknown) => {
  if (err instanceof AgentError) {
    console.log(
      JSON.stringify(
        {
          schemaVersion: AGENT_SCHEMA_VERSION,
          ok: false,
          error: { code: err.code, message: err.message, details: err.details },
        },
        null,
        2,
      ),
    );
    process.exit(err.exitCode);
  }
  console.log(
    JSON.stringify(
      {
        schemaVersion: AGENT_SCHEMA_VERSION,
        ok: false,
        error: { code: 'internal', message: err instanceof Error ? err.message : String(err) },
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
