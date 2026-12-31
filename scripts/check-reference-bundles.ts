import assert from 'node:assert/strict';
import { prepareKieInput } from '../providers/kie-input';
import { emptyStudio, type ProductionAsset } from '../src/models/assets';
import { emptyPlan, validPlan, type ReferenceTrack, type ReferenceRegion } from '../src/models/shooting';
import { bundlePlan } from '../src/models/shootingBundles';
import { validateStudio } from '../src/models/production';
import { MODEL_REGISTRY, validateParameters } from '../src/models/registry';
import { sequenceLayout } from '../src/models/sequence';
import { buildTimelineGenInput, createTimelineGenJob, placeFramePair, timelineGenModels } from '../src/models/timelineGenerate';
import { gapFrameKeys, verifyGapUpload } from '../src/models/gapFrameBinding';
import {
  bundlePortion, editReferences, newReferenceBundle, selectedReferences, referenceBundles, moveReferences, placeReferences, shotReferences,
} from '../src/models/referenceBundles';

const ids = (...values: string[]) => new Set(values);
const asset: ProductionAsset = { id:'actor', name:'Actor', kind:'video', url:'/actor.mp4', role:'video',
  tags:[], createdAt:'', source:'imported', metadata:{ duration:8 } };
const track = (id: string, ...regions: ReferenceRegion[]): ReferenceTrack =>
  ({ id, label:id, regions, role:'Other', locked:false, mute:false, solo:false, color:'#c4b5fd' });
const note = (id:string, start:number, end:number): ReferenceRegion => ({id, inFrame:start, outFrame:end, kind:'text', text:id});
const base = [
  track('camera', note('a', 24, 96), note('b', 144, 192)),
  track('actor-track', {kind:'media',id:'c',inFrame:48,outFrame:108,sourceIn:1.25,sourceDuration:8,assetIds:['actor'],usage:'reference'}),
  track('set', note('d', 60, 180)),
  track('scene', note('guide', 0, 250)),
];
const plan = (tracks:ReferenceTrack[]) => ({ ...emptyPlan(24), tracks });
assert.ok(validPlan(plan(base),24,[asset]));
const portion = bundlePortion(plan(base), ids('a','c'), 60,84);
assert.ok(validPlan(plan(portion.tracks),24,[asset]));
assert.deepEqual(portion.tracks[1].regions.map(r=>[r.inFrame,r.outFrame,r.kind==='media'?r.sourceIn:0]), [[48,60,1.25],[60,84,1.75],[84,108,2.75]]);
assert.deepEqual(referenceBundles(portion.tracks)[0].members,['a','c']);
assert.throws(()=>bundlePortion(plan(portion.tracks),ids('a','c'),60,70),/unbundled/);
assert.throws(()=>bundlePortion(plan(base),ids('a','c'),30,40),/marked range/);
const first = newReferenceBundle([]);
const one = editReferences(base, ids('a','c'), first);
const second = newReferenceBundle(referenceBundles(one));
const two = editReferences(one, ids('b','d'), second);
const groups = referenceBundles(two);
assert.deepEqual(groups.map(g=>[g.name,g.inFrame,g.outFrame,g.row]),[['Bundle 1',24,108,0],['Bundle 2',60,192,1]]);
assert.ok(!base[0].regions[0].refBundle);
const original = JSON.stringify(two);
const scoped = shotReferences(plan(two), groups[0]);
assert.deepEqual(scoped.tracks.flatMap(t=>t.regions.map(r=>r.id)), ['a','c','guide']);
const frozen = bundlePlan(scoped, [24,108], {});
const moved = moveReferences(two, ids('c'), -200);
assert.deepEqual([...moved.selected],['a','c']);
assert.deepEqual(moved.tracks[0].regions.map(r => [r.inFrame,r.outFrame]), [[0,72],[144,192]]);
assert.deepEqual(moved.tracks[1].regions[0], {...two[1].regions[0], inFrame:24, outFrame:84});
assert.equal(moved.tracks[2],two[2]);
assert.equal(frozen.tracks[0].regions[0].inFrame,24);
assert.throws(()=>moveReferences(two,ids('c'),60),/occupies/);
const locked = two.map(t=>t.id==='actor-track'?{...t,locked:true}:t);
assert.throws(()=>moveReferences(locked,ids('a'),24),/Unlock/);
assert.throws(()=>editReferences(locked,ids('a','c'),'delete'),/Unlock/);
assert.throws(()=>editReferences(locked,ids('actor-track'),'deleteTracks'),/Unlock/);
assert.throws(()=>editReferences(locked,ids('a'),'detach'),/Unlock/);
assert.throws(()=>editReferences(locked,ids('a','gone'),'delete'));
assert.equal(JSON.stringify(two),original);
const clone = placeReferences(two, selectedReferences(two,ids('a','c')),240);
const copy = referenceBundles(clone.tracks)[2];
assert.notEqual(copy.id,first.id);
assert.deepEqual(copy.members,[...clone.selected]);
assert.ok(!copy.members.some(id=>id==='a'||id==='c'));
assert.ok(validPlan(plan(JSON.parse(JSON.stringify(clone.tracks))),24,[asset]));
const subset = placeReferences(two, selectedReferences(two,ids('a','d','guide')),264);
assert.equal(referenceBundles(subset.tracks).length,2,'Clipboard created single-member bundles');
assert.ok(selectedReferences(subset.tracks,subset.selected).every(c=>!c.region.refBundle));
assert.equal(referenceBundles(editReferences(two,ids('a','c'),'detach')).length,1);
assert.equal(referenceBundles(editReferences(two,ids('camera'),'deleteTracks')).length,0);
assert.equal(editReferences(two,ids('c'),'delete')[0].regions[0].refBundle,undefined);
assert.equal(editReferences(two,ids('c'),'delete')[1].regions.length,0);
const extended = editReferences(two,ids('a','c','guide'),first);
assert.equal(referenceBundles(extended)[0].members.length,3);
const changed = editReferences(extended,ids('a','c','guide'),{...first,name:'Opening'});
assert.equal(referenceBundles(changed)[0].name,'Opening');
assert.ok(validPlan(plan(changed),24,[asset]));
const broken = structuredClone(changed);
broken[1].regions[0].refBundle = { ...first, name:'Inconsistent' };
assert.equal(validPlan(plan(broken),24,[asset]),false);
validateStudio({...emptyStudio(), sequence:{...emptyStudio().sequence,shooting:{...plan(two),directorState:{target:'V3'}}}},[asset]);
assert.equal(validPlan({...plan(two),directorState:{target:'V33' as any}},24,[asset]),false);

const pairModels = timelineGenModels('start-end', MODEL_REGISTRY);
const firstURL='https://example.com/a.png', lastURL='https://example.com/b.png';
assert.ok(pairModels.some(m=>m.id==='wan/3-0-video'));
assert.ok(pairModels.some(m=>m.id==='pixverse-v6/transition'));
assert.ok(!pairModels.some(m=>m.id==='wan/2-6-image-to-video'));
assert.ok(!timelineGenModels('start-end', MODEL_REGISTRY,[pairModels[0].logicalId]).some(m=>m.logicalId===pairModels[0].logicalId));
for (const m of pairModels) {
  const params = buildTimelineGenInput(m,'start-end',{startFrameUrl:firstURL,endFrameUrl:lastURL,aspectRatio:'16:9'});
  validateParameters(m,params);
  const keys = gapFrameKeys(params,firstURL,lastURL);
  assert.equal(verifyGapUpload(keys,params,params).verified,true);
  const wire = JSON.stringify(prepareKieInput(m,{...params,prompt:'A small boat crosses the lake at dawn.'}));
  assert.ok(wire.includes(firstURL) && wire.includes(lastURL), m.logicalId+' dropped a frame');
  assert.throws(()=>buildTimelineGenInput(m,'start-end',{startFrameUrl:firstURL}));
  assert.throws(()=>buildTimelineGenInput(m,'start-end',{endFrameUrl:lastURL}));
}
const job = createTimelineGenJob({ mode:'start-end', modelId:pairModels[0].logicalId, modelName:'test',prompt:'test',anchorTime:2,
  framePair:{sequenceId:'main',fps:24,ratio:'16:9'},targetTrack:'V3',durationHint:3,autoInsert:true });
const q = emptyStudio().sequence;
q.clips = [{ id:'v1',assetId:asset.id,start:0,end:8,volume:1 }];
q.overlays = [{...q.clips[0],id:'v2',offset:0,track:0,opacity:1}];
const video: ProductionAsset = {...asset,id:'video',metadata:{duration:3.75}};
const placed = placeFramePair(q,job,video,'main');
assert.equal(placed.sequence.clips,q.clips);
assert.equal(placed.sequence.overlays[0],q.overlays[0]);
assert.equal(placed.sequence.overlayTrackCount,2);
assert.deepEqual(placed.sequence.overlays[1],{id:placed.insertedId,assetId:'video',start:0,end:3.75,volume:1,offset:2,opacity:1,track:1});
assert.equal(placeFramePair(placed.sequence,job,video,'main').target,'V4');
assert.equal(placeFramePair(q,job,video,'main','V1').target,'V3');
assert.equal(placeFramePair(q,job,video,'main','V2').target,'V3');
assert.equal(placeFramePair({...q,trackStates:{V3:{locked:true}}},job,video,'main').target,'V4');
assert.throws(()=>placeFramePair(placed.sequence,{...job,autoInsert:false},video,'main'),/free range/);
assert.throws(()=>placeFramePair({...q,trackStates:{V3:{locked:true}}},{...job,autoInsert:false},video,'main'),/locked/);
assert.throws(()=>placeFramePair(q,job,video,'other'),/Sequence/);
assert.throws(()=>placeFramePair({...q,fps:25},job,video,'main'),/frame rate/);
assert.throws(()=>placeFramePair(q,job,{...video,metadata:{}},'main'),/duration/);
const free = {...q,clips:[{...q.clips[0],end:1},{...q.clips[0],id:'tail',offset:7}]};
const filled = placeFramePair(free,{...job,autoInsert:false},video,'main','V1');
assert.deepEqual(sequenceLayout(filled.sequence.clips,24).map(x=>[x.offset,x.duration]),[[0,1],[2,3.75],[7,8]]);
console.log('Reference bundles, locked edits, trims, independent shots and Start + End passed for '+pairModels.length+' provider mappings.');
