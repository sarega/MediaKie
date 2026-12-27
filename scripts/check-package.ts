import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyStudio, studioAssetIds } from '../src/models/assets';
import { planSession, applySession, type SessionCommand } from '../src/models/sessionCommands';
import { inspectProductionPackage, manualPackage, type ProductionPackage } from '../src/models/productionPackage';
import { planSound, soundStale } from '../src/models/soundPlan';
import { lineChanged, planProductionImport, scriptEntry, sourceStatus } from '../src/models/scriptImport';
import { promptText } from '../src/models/productionSession';
import { validateStudio } from '../src/models/production';
import { pilotAssets, span } from './production-session-fixture';
const example = readFileSync(
  new URL('../docs/virtual-production/production-package.example.json', import.meta.url),
  'utf8',
);
const pack = inspectProductionPackage(example);
assert.equal(pack.scenes[0].title, 'ฝน');
assert.equal(pack.scenes.length, 2);
assert.throws(() => inspectProductionPackage('{'), /Invalid/);
assert.throws(() => inspectProductionPackage({ ...pack, schemaVersion: 2 }), /Expected/);
assert.throws(() => inspectProductionPackage({ ...pack, run: 'send' }), /Unknown/);
assert.throws(() => inspectProductionPackage({ ...pack, scenes: [...pack.scenes, pack.scenes[0]] }), /duplicate/);
assert.throws(() => inspectProductionPackage({ ...pack, assets: [] }), /Undeclared/);
assert.throws(
  () => inspectProductionPackage({ ...pack, entities: pack.entities.map((e) => ({ ...e, subtype: 'prop' })) }),
  /character/,
);
assert.throws(() => inspectProductionPackage({ ...pack, prompts: [] }), /index/);
assert.throws(
  () => inspectProductionPackage({ ...pack, assets: pack.assets.map((a) => ({ ...a, mimeType: 'image/png' })) }),
  /media kind/,
);
assert.throws(
  () =>
    inspectProductionPackage({
      ...pack,
      sourceTraceability: pack.sourceTraceability.map((r) => ({ ...r, sourceDocumentId: 'unknown' })),
    }),
  /Inconsistent/,
);
let q = emptyStudio().sequence;
function run(command: SessionCommand) {
  const before = JSON.stringify(q);
  const plan = planSession(q, pilotAssets, command);
  assert.equal(JSON.stringify(q), before, 'Planning must not alter source state');
  assert.equal(plan.externalCalls, 0);
  q = applySession(q, plan);
  return plan;
}
const receive = (pack: ProductionPackage) => run({ op: 'script.import', input: { pack } });
const preview = planProductionImport(q, { pack });
assert.equal(preview.missing.length, 1);
assert.equal(q.session, undefined);
const init = receive(pack);
const doc = q.session.script,
  slot = doc.slots[0].id;
assert.notEqual(slot, pack.scenes[0].shots[0].shotId);
assert.deepEqual(applySession(q, init, true), emptyStudio().sequence);
assert(receive(JSON.parse(example)).base === init.result);
assert.deepEqual(q.session.script, doc);
assert.equal(planProductionImport(q, { pack }).identical, true);
const refId = pack.assets[0].id;
assert.throws(() => run({ op: 'script.relink', refId, assetId: 'camera' }), /media type/);
run({ op: 'script.relink', refId, assetId: 'A' });
assert(studioAssetIds({ ...emptyStudio(), sequence: q }).includes('A'));
assert.equal(planProductionImport(q, { pack }).missing.length, 0);
run({ op: 'script.beat', range: span(1, 4), slot });
run({ op: 'script.storyboard', assetId: 'still', range: span(1, 4), slot, direction: true });
const clipId = q.clips[0].id,
  draft = () => q.clips[0].bundle.draft;
assert.equal(draft().media.find((m) => m.assetId === 'A').role, 'Guide');
assert.equal(draft().beatId, q.session.beats[0].id);
assert.equal(sourceStatus(q.session.script, draft().script), 'Current');
const prompt = draft().prompts[0];
assert.equal(promptText(prompt), 'River in rain');
run({ op: 'bundle.version', clipId });
run({ op: 'prompt.save', clipId, id: prompt.id, text: 'Director edit' });
run({ op: 'bundle.context', clipId, value: { lighting: 'locked blue' }, locked: ['lighting'] });
const prior = q;
const newer = structuredClone(pack);
newer.prompts[0].visualPrompt = newer.scenes[0].shots[0].visualPrompt = 'River at night';
newer.scenes[0].shots[0].lighting = 'green';
assert(planProductionImport(q, { pack: newer }).conflict);
assert.throws(() => receive(newer), /Conflict/);
newer.packageId = 'updated';
newer.sourceRevision = 'rev-2';
const change = planProductionImport(q, { pack: newer });
assert.deepEqual(
  change.rows.map((r) => r.state),
  ['changed', 'same'],
);
assert.deepEqual(change.rows[0].bundles, [clipId]);
const apply = receive(newer);
assert.equal(sourceStatus(q.session.script, draft().script), 'Outdated');
assert.deepEqual(prior.clips, q.clips);
assert.throws(() => applySession(q, apply), /changed/);
assert.deepEqual(applySession(q, apply, true), prior);
run({ op: 'script.bind', clipId, slot, direction: true });
assert.equal(draft().prompts[0].revisions.at(-1).text, 'River at night');
assert.equal(promptText(draft().prompts[0]), 'Director edit');
assert.equal(draft().context.lighting, 'locked blue');
assert.deepEqual(q.clips[0].bundle.versions, prior.clips[0].bundle.versions);
assert.deepEqual(q.clips[0].takeStack, prior.clips[0].takeStack);
const next = structuredClone(newer);
next.packageId = 'third';
next.sourceRevision = 'rev-3';
next.assets[0].checksum = 'changed';
for (const table of [next.prompts, next.sourceTraceability, next.generationIntent, next.scenes[0].shots])
  table[0].shotId = 'replacement';
const diff = planProductionImport(q, { pack: next });
assert.deepEqual(diff.removals[0].suggestions, ['replacement']);
assert.equal(diff.missing.length, 1);
assert.throws(
  () => run({ op: 'script.import', input: { pack: next }, mapping: [{ before: 'unknown', after: 'replacement' }] }),
  /Only map/,
);
run({ op: 'script.import', input: { pack: next }, mapping: [{ before: 'shot-th', after: 'replacement' }] });
assert.equal(scriptEntry(q.session.script, slot).shot.shotId, 'replacement');
assert.equal(sourceStatus(q.session.script, draft().script), 'Outdated');
const restored = JSON.parse(JSON.stringify({ ...emptyStudio(), sequence: q }));
validateStudio(restored, pilotAssets);
restored.sequence.session.script.source.prompts[0].visualPrompt = 'tampered';
assert.throws(() => validateStudio(restored, pilotAssets));
assert.throws(() => run({ op: 'script.import', input: { manual: 'a' } }), /different script/);
q = emptyStudio().sequence;
const manual = 'มายา | เธอจะกลับไหม | เธอมองนาฬิกา\nเขาเดินจากไป';
const script = manualPackage(manual);
assert.equal(script.scenes[0].shots[0].dialogue, 'เธอจะกลับไหม');
run({ op: 'script.import', input: { manual } });
const first = q.session.script.slots[0].id;
assert(planProductionImport(q, { manual }).identical);
assert.throws(
  () => run({ op: 'script.cue', slot: first, line: 'dialogue', assetId: 'A', offset: 48000, guide: true }),
  /voice/,
);
run({ op: 'voice.save', voice: { name: 'A', language: 'th', notes: '', permission: 'local' } });
run({
  op: 'script.cue',
  slot: first,
  line: 'dialogue',
  speakerId: q.session.voices[0].id,
  assetId: 'A',
  offset: 48000,
  guide: true,
});
assert.equal(q.audio[0].offset, 1);
assert.equal(q.audio[0].cue.text, 'เธอจะกลับไหม');
assert(q.audio[0].cue.guide);
run({ op: 'script.import', input: { manual: 'แสงเช้า\n' + manual } });
assert.equal(q.session.script.slots[1].id, first);
const guide = planSound(q, pilotAssets, {
  mode: 'guide',
  text: q.audio[0].cue.text,
  voice: 'Kanya',
  offset: 48000,
  duration: 0,
  department: 'Voice',
  audioId: q.audio[0].id,
});
run({ op: 'sound.request', request: guide });
run({ op: 'script.import', input: { manual: 'แสงเช้า\n' + manual.replace('เธอมองนาฬิกา', 'เธอหลับตา') } });
assert(!soundStale(q, guide), 'A change only to picture direction should not invalidate a spoken line.');
run({ op: 'script.import', input: { manual: 'แสงเช้า\n' + manual.replace('เธอจะกลับไหม', 'กลับมาได้ไหม') } });
assert(lineChanged(q.session.script, q.audio[0].cue.script));
assert(soundStale(q, guide), 'Changed script should flag related speech.');
assert.equal(q.audio[0].cue.text, 'เธอจะกลับไหม');
assert.equal(q.audio[0].assetId, 'A');
console.log(
  'Script passed · PromptPrim v1, strict references, manual lines, diff, conflict, mapping, relink, overrides, atomic undo and reload.',
);
