import assert from 'node:assert/strict';
import {emptyStudio, studioAssetIds, type ProductionAsset, type ProductionShot} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
import {frameToAudioSample, frameToSeconds} from '../src/models/timebase';
import {createRehearsal, cueOverlap, intervals, movePanel, pinSelection, putBoard, readBoard, removeFromStory,
  reviewImpact, rollCut, setDecision, setRelation, totalFrames, validateBoard} from '../src/models/storyBoard';
import {activeDesign, approveDesign, assignDesign, attachSources, branchDesign, newDesign, putDesign, shotDesigns, withdrawn} from '../src/models/workshopDesign';
import {bindCamera, blockBoard, matchesBoard, sceneForBoard} from '../src/models/storyCamera';
import rehearsal from '../docs/virtual-production/v3/mali-cinema.previs.json';

const images=['design','face','costume','surface','new'].map((id):ProductionAsset=>({
  id,name:id,kind:'image',role:'other',source:'imported',url:'/library/'+id+'.png',createdAt:'',metadata:{},tags:[],
}));
const assets=[...images,{...images[0],kind:'audio' as const,id:'sound',metadata:{duration:12}}];
const base=emptyStudio();
const poster=attachSources(newDesign('Poster'),['design']);
let designs=putDesign(undefined,poster);
for(const [id,role] of [['surface','surface'],['face','face'],['costume','wardrobe'],['new','surface']] as const){
  if(activeDesign(designs).versions.at(-1).approval) designs=putDesign(designs,branchDesign(activeDesign(designs)));
  designs=approveDesign(designs,designs.items[0].activeVersionId,{assetId:id,id,role,approvedAt:new Date().toISOString()});
}
const shot=(sceneId:string):ProductionShot=>({sceneId,id:'',title:'',camera:'',lighting:'',action:'',dialogue:'',duration:3,referenceAssetIds:[],modelId:'',category:'',settings:{}});
const scene={id:'mali',title:'Cinema',notes:''};
base.development=designs;
const s={...base,...createRehearsal(base,shot,scene,rehearsal.scene.shots.map(k=>({title:k.name,action:k.action,camera:k.mode})),'surface')};
const [a,b,c]=s.shots;
const board=readBoard(s,scene.id);
board.master={assetId:'sound',startSample:6000};
s.shots=assignDesign(s,'face',[b.id]);
s.shots=assignDesign(s,'costume',[b.id]);
assert.deepEqual(shotDesigns(s,s.shots[1]).map(p=>p.version.number),[2,3]);
assert.deepEqual(reviewImpact(s,poster.id,'appearance','new').map(r=>r.shot.id),[a.id,c.id]);
assert.deepEqual(reviewImpact(s,poster.id,'position','new').map(r=>r.reason),['appearance','eyeline','appearance']);
const unknown=setRelation(board,b.id,poster.id,'unknown');
assert.equal(reviewImpact({...s,storyboard:putBoard(s,unknown)},poster.id,'appearance','new')[1].reason,'unknown');
s.shots[2].workshopUses[0].send=true;
const before=structuredClone(s);
const next={...s,...pinSelection(s,board,'new',[c.id],{kind:'beat',id:board.beats[1].id,from:288000,to:384000})};
assert.deepEqual(s,before);
assert.deepEqual(next.shots.slice(0,2),before.shots.slice(0,2));
assert.equal(next.shots[2].workshopUses[0].send,false);
assert.equal(next.shots[2].workshopUses[0].approvalId,'new');
assert.equal(next.shots[0].workshopUses[0].approvalId,'surface');
assert.deepEqual(next.sequence,before.sequence);
assert.deepEqual(next.storyboard,before.storyboard);
const locked={...next,shots:next.shots.map(p=>({...p,lockDesigns:p.id===c.id}))};
assert.throws(()=>pinSelection(locked,board,'surface',[c.id]));
assert.equal(reviewImpact(locked,poster.id,'position').at(-1).locked,true);
const disabled={...s,...setDecision(s,'surface',true)};
assert.equal(withdrawn(disabled,'surface'),true);
assert.equal(disabled.shots[2].workshopUses[0].send,false);
assert.equal(disabled.shots[2].workshopUses[0].approvalId,'surface');
assert.throws(()=>assignDesign(disabled,'surface',[b.id]));
const restored={...disabled,...setDecision(disabled,'surface',false)};
assert.equal(withdrawn(restored,'surface'),false);
assert.equal(restored.shots[2].workshopUses[0].send,false);
assert.deepEqual(cueOverlap(board,board.beats[1]),[b.id,c.id]);
assert.deepEqual(intervals(board.cuts.A).map(p=>p.first),[0,96,168]);
const rolled=rollCut(board,1,156);
assert.equal(totalFrames(rolled.cuts.A),240);
assert.equal(frameToAudioSample(168,24)-frameToAudioSample(156,24),24000);
assert.deepEqual(rolled.cuts.A,board.cuts.B);
assert.deepEqual(rolled.beats,board.beats);
assert.equal(rolled.beats[1].from,288000);
assert.equal(rolled.beats[1].to,384000);
assert.equal(rolled.master,board.master);
assert.throws(()=>rollCut(board,1,240));
assert.equal(movePanel(board,0,2).cuts.A.at(-1).shotId,a.id);
for(const fps of [24,29.97] as const){
  const rows=Array.from({length:1000},(_,i)=>({frames:i%31+2,shotId:String(i)}));
  const total=totalFrames(rows);
  const samples=intervals(rows).reduce((n,p)=>n+frameToAudioSample(p.end,fps)-frameToAudioSample(p.first,fps),0);
  assert.equal(samples,Math.round(48000*frameToSeconds(total,fps)));
}
assert.ok(studioAssetIds(next).includes('sound'));
const cameras={...next,...blockBoard(next,board)};
const bound=readBoard(cameras,scene.id);
const lab=sceneForBoard(cameras,bound);
assert.ok(matchesBoard(lab,bound));
lab.shots[2].keys=[{frame:36,key:{...lab.shots[2].start,d:3.3}}];
const retimed=rollCut(bound,1,156);
const copy=blockBoard(cameras,retimed);
assert.equal(copy.workshop.scenes[0].shots[2].keys[0].frame,36);
assert.equal(copy.workshop.scenes[1].shots[2].keys[0].frame,42);
assert.throws(()=>bindCamera(cameras,bound,c.id,lab.id,lab.shots[0].id));
for(const value of [base,s,next,disabled,restored,cameras,{...cameras,...copy},{...cameras,...removeFromStory(cameras,scene.id,b.id)},
  {...cameras,...removeFromStory(cameras,scene.id)}])validateStudio(JSON.parse(JSON.stringify(value)),assets);
for(const value of [{...next.storyboard,version:2},{...next.storyboard,scenes:[board,board]},
  putBoard(s,{...board,beats:[{...board.beats[0],shotIds:['missing']}]}),putBoard(s,{...board,master:{assetId:'face',startSample:0}}),
  putBoard(s,{...board,cuts:{...board.cuts,A:[board.cuts.A[0],board.cuts.A[0]]}})]) {
  assert.throws(()=>validateBoard({...s,storyboard:value as typeof next.storyboard},assets));
}
console.log('Story model passed · roles, scope, locks, continuity, approval history, cue and camera IDs, stable 24 and 30000/1001 time.');
