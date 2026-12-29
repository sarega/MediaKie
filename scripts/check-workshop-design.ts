import assert from 'node:assert/strict';
import { emptyStudio, studioAssetIds, type ProductionAsset, type ProductionShot } from '../src/models/assets';
import { shotRequest, validateStudio } from '../src/models/production';
import { duplicateSequence, sceneSequenceId } from '../src/models/namedSequences';
import { defaultsFor, MODEL_REGISTRY } from '../src/models/registry';
import { localImage, strokeAt } from '../src/components/workshop/designRender';
import {
  activeDesign, approveDesign, assertApprovalsUnchanged, assignDesign, attachSources, branchDesign,
  changeVersion, designApprovals, designVersion, hasArtwork, newDesign, putDesign, shotDesigns, suggestedStudy,
  type DesignApproval, type DesignVersion, type Development,
} from '../src/models/workshopDesign';

const makeAsset = (id: string): ProductionAsset=>({
  id, name:id, role:'other', tags:[], kind:'image', source:'imported', createdAt:'', url:'/library/'+id+'.png',metadata:{},
});
const images=['design','palette','off','face1','face2','costume'].map(makeAsset);
const model = MODEL_REGISTRY.find(m=>m.id==='minimax-h3/reference-to-video');
const shot = (id: string):ProductionShot=>({
  id,sceneId:'s1',title:id,action:'Walk',camera:'35 mm',lighting:'dusk',dialogue:'',
  duration:6,referenceAssetIds:[],modelId:model.id,category:model.category,settings:defaultsFor(model),
});
const studio = emptyStudio();
studio.scenes=[{id:'s1',title:'Cinema',notes:''}];
studio.shots=[shot('A'),shot('B'),shot('C')];
studio.shots[0].approvedAssetId='design';
studio.shots[0].takeNotes={design:'Keep this take'};
validateStudio(studio,images);
assert.equal(studio.development,undefined);
assert.ok(localImage(images[0]));
assert.ok(localImage({...images[0],url:'/projects/again/library/source.jpg'}));
assert.ok(localImage({...images[0],url:'/shared-library/s.webp'}));
assert.ok(!localImage({...images[0],url:'https://example.invalid/picture.jpg'}));
assert.ok(!localImage({...images[0],url:'//example.invalid/library/a.png'}));

const empty = newDesign('โปสเตอร์');
const approval = (img: string,role:DesignApproval['role']='face'):DesignApproval=>({
  role,id:'approval-'+img,assetId:img,approvedAt:'2026-12-29T12:00:00Z',
});
assert.equal(hasArtwork(designVersion(empty)),false);
assert.throws(()=>approveDesign(putDesign(undefined,empty),empty.activeVersionId,approval('face1')));
assert.throws(()=>branchDesign(empty,'light'));
assert.throws(()=>attachSources(empty,Array.from({length:13},(_,i)=>String(i))));
const imported=attachSources(empty,['design','palette','off','design']);
assert.equal(designVersion(imported).sources.length,3);
const line={color:'#123456',size:6,points:[0,0,300,500]};
assert.equal(strokeAt([line],150,250),0);
assert.equal(strokeAt([line],14,200),-1);
const draft=changeVersion(imported,{
  note:'โรงหนังรอบสุดท้าย',direction:'เก็บเส้นเรือไว้ ลองย้ายดวงจันทร์สองตำแหน่ง',
  strokes:[line],sources:[
    {assetId:'design',role:'picture',enabled:true},
    {assetId:'palette',role:'palette',enabled:true},
    {assetId:'off',role:'picture',enabled:false},
  ],
});
assert.throws(()=>branchDesign(draft,'layout'));
const kind=suggestedStudy(designVersion(draft).direction);
assert.equal(kind,'moon');
assert.equal(suggestedStudy('sketch'),'drawing');
assert.equal(suggestedStudy('แสงอุ่น'),'light');
assert.equal(suggestedStudy('ลองจัดวางภาพ'),'layout');
const pair=branchDesign(draft,kind,'demo-017');
assert.equal(branchDesign(pair,kind,'demo-017'),pair);
const [base,a,b]=pair.versions;
assert.equal(pair.activeVersionId,a.id);
assert.ok(!base.approval && !a.approval && !b.approval);
assert.ok(a.moon.x<b.moon.x);
assert.equal(a.parentId,base.id);assert.equal(b.parentId,base.id);
assert.deepEqual([a.proposal.variant,b.proposal.variant],['A','B']);
assert.deepEqual(b.proposal.sources.map(s=>s.assetId),['design','palette']);
assert.deepEqual(a.strokes,b.strokes);
const edited=changeVersion({...pair,activeVersionId:b.id},{
  direction:'Move this one again',strokes:[],moon:{x:710,y:230,radius:95},crop:{x:45,y:12,width:300,height:432},
});
assert.equal(designVersion(edited).proposal.direction,base.direction);
assert.equal(a.strokes.length,1);
assert.notDeepEqual(designVersion(edited).moon,b.moon);
const before=putDesign(undefined,edited);
const face1=approveDesign(before,b.id,approval('face1'));
const approved=activeDesign(face1);
assert.equal(approved.id,empty.id);
assert.throws(()=>approveDesign(before,a.id,approval('face1')));
assert.throws(()=>approveDesign(face1,b.id,approval('face1')));
assert.throws(()=>changeVersion(approved,{note:'overwrite'}));
assert.throws(()=>assertApprovalsUnchanged(undefined,face1));
assert.throws(()=>assertApprovalsUnchanged(face1,undefined));
assertApprovalsUnchanged(face1,structuredClone(face1));

studio.development=face1;
const oldShots=studio.shots;
studio.shots=assignDesign(studio,'approval-face1',['A','C']);
assert.equal(studio.shots[1],oldShots[1]);
assert.equal(studio.shots[0].approvedAssetId,'design');
assert.equal(studio.shots[0].takeNotes.design,'Keep this take');
assert.equal(shotDesigns(studio,studio.shots[0])[0].send,false);
assert.throws(()=>assignDesign(studio,b.id,['A']));
assert.throws(()=>assignDesign(studio,'approval-face1',['A','gone']));
assert.throws(()=>shotRequest(studio,studio.shots[0],images),/requires an image or video reference/);
assert.deepEqual(shotRequest(studio,{...studio.shots[0],referenceAssetIds:['palette']},images).input.reference_image_urls,[images[1].url]);
studio.shots=studio.shots.map(s=>s.workshopUses?{...s,workshopUses:s.workshopUses.map(u=>({...u,send:true}))}:s);
assert.deepEqual(shotRequest(studio,studio.shots[0],images).input.reference_image_urls,[images[3].url]);
assert.deepEqual(shotRequest(studio,{...studio.shots[0],referenceAssetIds:['palette']},images).input.reference_image_urls,[images[1].url,images[3].url]);
assert.deepEqual(shotRequest(studio,{...studio.shots[0],storyboardAssetId:'face1',referenceAssetIds:['palette']},images).input.reference_image_urls,[images[3].url,images[1].url]);
assert.equal(assignDesign(studio,'approval-face1',['A'])[0],studio.shots[0]);
assert.deepEqual(shotRequest(studio,{...studio.shots[0],referenceAssetIds:['face1']},images).input.reference_image_urls,[images[3].url]);

const addApproval=(d:Development,assetId:string,role:DesignApproval['role'])=>{
  const next=branchDesign(activeDesign(d));
  assert.equal(designVersion(next).approval,undefined);
  const fork=putDesign(d,changeVersion(next,{strokes:[line],crop:undefined}));
  assertApprovalsUnchanged(d,fork);
  return approveDesign(fork,next.activeVersionId,approval(assetId,role));
};
studio.development=addApproval(face1,'costume','wardrobe');
studio.shots=assignDesign(studio,'approval-costume',['A','B']);
studio.development=addApproval(studio.development,'face2','face');
studio.shots=assignDesign(studio,'approval-face2',['A']);
assert.equal(designApprovals(studio.development).size,3);
assert.deepEqual(studio.shots[0].workshopUses,[{approvalId:'approval-costume',send:false},{approvalId:'approval-face2',send:false}]);
assert.deepEqual(studio.shots[1].workshopUses,[{approvalId:'approval-costume',send:false}]);
assert.deepEqual(studio.shots[2].workshopUses,[{approvalId:'approval-face1',send:true}]);
let nextShot=0;
const sourceId=sceneSequenceId('s1');
const duplicate=duplicateSequence({...studio,activeSequence:{id:sourceId,name:'Original'}},sourceId,'next','Copy',{
  asScene:true,newSceneId:'s2',makeShotId:()=> 'copy-'+ (++nextShot),
});
assert.equal(duplicate.shots.length,6);
assert.deepEqual(duplicate.shots[5].workshopUses,[{approvalId:'approval-face1',send:false}]);
assert.equal(studio.shots[2].workshopUses[0].send,true);
assert.throws(()=>shotRequest(studio,studio.shots[0],images),/requires an image or video reference/);
assert.deepEqual(shotRequest(studio,studio.shots[2],images).input.reference_image_urls,[images[3].url]);
assert.deepEqual(new Set(studioAssetIds(studio)),new Set(images.map(a=>a.id)));
validateStudio(JSON.parse(JSON.stringify(studio)),images);
assert.throws(()=>validateStudio(studio,images.slice(1)));
assert.throws(()=>validateStudio({...studio,development:undefined},images));
const dup=structuredClone(studio);
dup.shots[0].workshopUses.push({approvalId:'approval-face1',send:false});
assert.throws(()=>validateStudio(dup,images));
const invalid=(edit:(v:DesignVersion, d:Development)=>void)=>{
  const copy=structuredClone(studio);
  edit(copy.development.items[0].versions[2],copy.development);
  assert.throws(()=>validateStudio(copy,images));
};
invalid((_,d)=>{d.activeItemId='missing';});
invalid((_,d)=>{(d as any).version=2;});
invalid(v=>v.id=a.id);
invalid(v=>v.parentId=v.id);
invalid(v=>v.proposal.variant='A');
invalid(v=>v.proposal.sources[0].enabled=false);
invalid(v=>v.approval.assetId='missing');
invalid(v=>v.moon.x=3000);
invalid(v=>v.crop.width=1201);
invalid(v=>v.strokes=[{...line,points:[1]}]);
invalid(v=>v.strokes=[{...line,points:[10,801]}]);
invalid(v=>v.sources.push({...v.sources[0]}));
const changed=structuredClone(studio.development);
changed.items[0].versions[2].sources[0].role='palette';
assert.throws(()=>assertApprovalsUnchanged(studio.development,changed));
console.log('Workshop designs passed · sources, local A/B replay, editable ink, frozen approvals, shot scope, provider inputs and invalid data.');
