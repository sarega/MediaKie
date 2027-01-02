import {composeLayers} from '../src/models/motionComposition';
import {engineManifest,engineCapabilities} from '../src/models/productionEngines';
import {frameCues} from '../src/models/motionTrack';
import {editableRows} from '../src/models/explainer';
import {mergeMotionProposal,motionForAgent} from '../src/models/motionAgent';
import {readFileSync} from 'node:fs';

import assert from 'node:assert/strict';
import {emptyStudio,type ProductionAsset,type ProductionLibrary} from '../src/models/assets';
import {prepareMotionHandoff} from '../src/models/productionMotionHandoff';
import {createExplainer,pendingActions,validExplainer} from '../src/models/explainer';
import {validCues} from '../src/models/motion';
import {validProductionDirector} from '../src/models/productionDirector';
import type {ProductionMediaProposal} from '../src/models/productionTools';
import {fpsExact,secondsToFrame} from '../src/models/timebase';

const asset=(id:string,url:string,kind:ProductionAsset['kind']='image',duration?:number):ProductionAsset=>({
  id,url,kind,name:id,role:'other',tags:[],source:'generated',createdAt:'2027-01-02T00:00:00.000Z',
  metadata:{...(duration!==undefined&&{duration})}
});
const studio=emptyStudio();
const library:ProductionLibrary={schemaVersion:1,revision:12,studio,assets:[
  asset('photo','/projects/film/library/photo.png'),
  asset('video','/projects/film/library/clip.mp4','video',20),
  asset('attached','/shared-library/shared_'+'b'.repeat(64)+'.webp'),
  asset('audio','/projects/film/library/voice.wav','audio',20),
  {...asset('overlay','/projects/film/library/plate.mov','video',20),tags:['Motion']},
  asset('foreign','/projects/other/library/foreign.jpg')
]};
const original=structuredClone(library);
const proposal=(overrides:Partial<ProductionMediaProposal>={}):ProductionMediaProposal=>({
  id:'proposal-'+'a'.repeat(64),projectId:'film',baseRevision:12,mediaKind:'motion',
  prompt:'title "Original mountain" blue',assetIds:[],status:'review-required',budget:'review-required',...overrides
});
const draft=(overrides:Partial<ProductionMediaProposal>={},lib=library)=>prepareMotionHandoff(proposal(overrides),'film',lib);
const fps=studio.sequence.fps;
const first=draft({duration:1});
assert.equal(first.kind,'motion');assert.equal(first.prompt,'title "Original mountain" blue');
assert.equal(first.rows.length,1);assert.equal(first.rows[0].frames,secondsToFrame(1,fps));
assert.equal(first.rows[0].picture.kind,'matte');assert.equal(first.rows[0].title,'Original mountain');
assert.equal(first.rows[0].cues[0].kind,'title');assert.equal(first.rows[0].cues[0].color,'#62b8ff');
assert.equal(first.rows[0].cues[0].text,'Original mountain');
assert.ok(validProductionDirector(first.brief));assert.equal(first.brief.article,first.prompt);
// Planning and creating a revision candidate are local pure operations; real
// UI must still require the explicit existing Create and render workflow.
const prepared=createExplainer(studio,library.assets,first.rows,first.name,undefined,{mode:'off',modelId:'',voice:'',language:'',style:'',speed:1},first.brief);
assert.notEqual(prepared,studio);assert.equal(pendingActions(prepared.sequence.explainer).length,2);
assert.ok(validExplainer(prepared.sequence.explainer,new Map(library.assets.map(a=>[a.id,a]))));
assert.deepEqual(prepared.savedSequences.find(s=>s.id===prepared.sequence.explainer.sourceId).sequence,studio.sequence);
const multi=draft({assetIds:['photo','attached'],duration:27});
assert.equal(multi.rows.reduce((sum,r)=>sum+r.frames,0),secondsToFrame(27,fps));
assert.ok(multi.rows.some(r=>r.picture.kind==='media'&&r.picture.assetId==='photo'));
assert.ok(multi.rows.some(r=>r.picture.kind==='media'&&r.picture.assetId==='attached'));
assert.ok(multi.rows.every(r=>validCues(r.cues,r.frames)&&r.frames<=12*fpsExact(fps)+1));
const clip=draft({assetIds:['video'],duration:16});
assert.ok(clip.rows.length>1);assert.deepEqual(clip.rows.map(r=>r.picture.kind==='media'&&r.picture.inFrame),[0,clip.rows[0].frames]);
assert.ok(clip.rows.every(r=>r.picture.kind==='media'&&r.picture.muted));
const chart=draft({prompt:'bars "Visitors" "Guests"\nA,12\nB,8'});
assert.equal(chart.rows[0].cues[0].kind,'bars');assert.deepEqual(chart.rows[0].cues[0].data.rows.map(r=>r.value),[12,8]);
assert.throws(()=>draft({prompt:'bars "Missing rows"'}),/data rows/);
assert.equal(draft({prompt:'A longer original creative brief about an imaginary forest.'}).brief.article,'A longer original creative brief about an imaginary forest.');
for(const id of ['audio','overlay','foreign','missing'])assert.throws(()=>draft({assetIds:[id]}),/unsupported project media/);
for(const url of ['https://other.invalid/photo.png','/projects/film/library/../photo.png','/projects/film/library/%2e%2e/photo.png','file:///tmp/photo.png','/library/photo.png','/projects/film/library/photo.png?secret=1']) {
  assert.throws(()=>draft({assetIds:['photo']},{...library,assets:[asset('photo',url)]}),/unsupported project media/);
}
assert.throws(()=>draft({assetIds:['video'],duration:30}),/Shorten the shot/);
assert.throws(()=>draft({assetIds:['photo','attached'],duration:.01}),/Shorten the shot/);
assert.throws(()=>draft({shotId:'missing'}),/project changed/i);
assert.throws(()=>draft({projectId:'other'}),/project changed/i);
assert.throws(()=>draft({baseRevision:11}),/project changed/i);
assert.throws(()=>draft({modelId:'arbitrary'}),/Review the production proposal/);
assert.throws(()=>draft({prompt:'read file:///private/a.png'}),/Review the production proposal/);
assert.throws(()=>prepareMotionHandoff({...proposal(),html:'<script>'},'film',library),/Review the production proposal/);
assert.deepEqual(library,original);
console.log('Production Motion handoff: actual typed HyperFrames cues, scoped local media, exact bounded duration, source preservation and new-version render queue; invalid/stale inputs rejected; no project writes or inference.');

const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
for(const key of ['sdk','player','core','parsers','lint'] as const){
  const pkg=lock.packages['node_modules/@hyperframes/'+key];
  assert.equal(pkg.version,engineManifest.motion[key]);
  assert.match(pkg.integrity,/^sha512-/);
}
assert.ok(Object.values(engineCapabilities()).every(state=>state!=='review-only'));
assert.equal(engineCapabilities({template:true})['motion.template'],'review-only');
for(const item of [draft({prompt:'title "Night sky" "Chiang Mai"',assetIds:['photo']}),chart,
  draft({prompt:'diagram "Journey"\nStart\nFinish',assetIds:['video']})]){
  const row=item.rows[0];
  const request={fps,frames:row.frames,ratio:studio.sequence.ratio,cues:row.cues};
  const cues=await composeLayers(request);
  assert.deepEqual(await composeLayers(request),cues);
  assert.equal(cues.length,2);
  assert.equal(row.cues.length,1);
  assert.equal(cues[1].start,Math.floor(row.frames/4));
  assert.deepEqual(cues[1].data,row.cues[0].data);
  const snapshot=createExplainer(studio,library.assets,[{...row,cues}],item.name,undefined,
    {mode:'off',modelId:'',voice:'',language:'',style:'',speed:1},item.brief);
  const reopened=editableRows(JSON.parse(JSON.stringify(snapshot.sequence)))[0];
  assert.deepEqual(reopened.cues,cues);
  assert.deepEqual(reopened.picture,row.picture);
  if(cues[0].end){
    assert.equal(cues[1].text,'Chiang Mai');
    assert.equal(frameCues(cues,0)[0].y,38);
    assert.equal(frameCues(cues,row.frames-1)[0].y,45);
    const mid=Math.floor(row.frames/2);
    assert.deepEqual(frameCues(cues,mid),frameCues(reopened.cues,mid));
    assert.ok(frameCues(cues,mid)[0].y>42);
    const edit={...request,cues,selectedCue:0};
    const patch=motionForAgent(edit).cues;
    patch[0].text='New';
    assert.deepEqual(mergeMotionProposal(edit,patch)[0],{...cues[0],text:'New'});
    patch[1].color='#000000';
    assert.throws(()=>mergeMotionProposal(edit,patch));
    assert.ok(!validCues([{...cues[0],end:{...cues[0].end,x:101}}],row.frames));
    assert.ok(!validCues([{...cues[0],end:{...cues[0].end,script:'x'}}],row.frames));
  }
  await assert.rejects(composeLayers({...request,cues:[{...row.cues[0],url:'https://invalid'} as any]}));
}
console.log('SDK layers, source reopen, bounded keyframes and selected cue patches passed.');
