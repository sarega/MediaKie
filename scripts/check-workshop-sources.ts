import assert from 'node:assert/strict';
import {editorReference} from '../src/models/workshopEntry';
import {emptyStudio,studioAssetIds,type ProductionAsset} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
import {changeVersion,newDesign,putDesign,designVersion,approveDesign,branchDesign,assertApprovalsUnchanged} from '../src/models/workshopDesign';
import {frameToAudioSample,SUPPORTED_FPS} from '../src/models/timebase';
import {linkAllowed,mediaSamples,validSample,validGrants,validReferences,shareSources,sourceMedia,
  type SampleRequest,type DesignReference} from '../src/models/workshopSources';

const assets:ProductionAsset[]=['movie','still1','still2','wav','crop','final'].map(id=>({
  id,name:id,kind:id==='movie'?'video':['wav','crop'].includes(id)?'audio':'image',role:'other',source:'imported',
  tags:[],metadata:{},url:'/library/'+id,createdAt:'2026-12-29T00:00:00.000Z',
}));
const byId=new Map(assets.map(a=>[a.id,a.kind]));
const req:SampleRequest={mode:'pair',from:16,to:72,origin:'library',id:'movie',fps:24,camera:false};
const pair:DesignReference={id:'pair',kind:'video',role:'composition',label:'Do not share this filename',credit:'profile',locator:'',
  excerpt:'Both ends',span:{...req,sourceIds:['movie'],frames:['still1','still2']}};
const words:DesignReference={id:'link',kind:'link',role:'research',label:'hidden',credit:'S',locator:'page 3',
  excerpt:'keep this only',url:'https://example.invalid/private'};
const voice:DesignReference={id:'line',kind:'audio',role:'dialogue',label:'Mali',credit:'actor',locator:'',excerpt:'ยังเก็บไว้เหรอ',
  span:{origin:'library',mode:'sound',id:'wav',from:288000,to:384000,sourceIds:['wav'],frames:[],camera:false,audioId:'crop'}};
const refs=[pair,words,voice];
assert.ok(validReferences(refs,byId));
assert.deepEqual(sourceMedia(voice),['wav','crop']);
for(const fps of SUPPORTED_FPS){
  let total=0;
  for(let i=0;i<5000;i++){
    const tick={...req,fps,from:i,to:i+1,mode:'frame' as const};
    assert.ok(validSample(tick));
    const span=mediaSamples(tick);
    assert.equal(span.from,total);
    total+=span.to-span.from;
    assert.equal(total,frameToAudioSample(i+1,fps));
  }
}
for(const change of [{camera:true},{id:undefined},{origin:'file'},{fps:21},{mode:'sound'},{to:17},{to:16},{from:0.1},{from:NaN},
  {to:40000},{video:'https://example.invalid'},{sourceIds:['still1']},{frames:['still2','wav']},{frames:['missing']},{audioId:'wav'}]){
  assert.ok(!validReferences([{...pair,span:{...pair.span,...change}}] as DesignReference[],byId));
}
for(const url of ['file:///tmp/file','javascript:alert(1)','https://person@private.invalid','http://localhost/foo bar','https://','ftp://example.com'])
  assert.ok(!linkAllowed(url));
assert.ok(!validGrants([{id:'link',part:'excerpt'},{id:'link',part:'excerpt'}]));
assert.ok(!validReferences([words,words],byId));
assert.ok(!validReferences([{...voice,excerpt:'x'.repeat(1601)}],byId));
assert.ok(!validReferences([{...words,kind:'document'}],byId));
assert.throws(()=>shareSources(refs,[{id:'link',part:'time'}]));
assert.deepEqual(shareSources(refs,[{id:'link',part:'excerpt'}]),[
  {id:'link',part:'excerpt',kind:'link',role:'research',content:'keep this only'},
]);
assert.deepEqual(shareSources(refs,[{id:'line',part:'time'}])[0].content,'[288000, 384000) samples @ 48000 Hz');
const item=changeVersion(newDesign('Poster'),{references:refs,strokes:[{color:'#ff0000',size:4,points:[45,120,65,148]}]});
const base=putDesign(undefined,item);
const studio={...emptyStudio(),development:base};
validateStudio(studio,assets);
for(const asset of assets.filter(a=>a.id!=='final')){
  assert.ok(studioAssetIds(studio).includes(asset.id));
  assert.throws(()=>validateStudio(studio,assets.filter(a=>a.id!==asset.id)));
}
const approved=approveDesign(base,designVersion(item).id,{id:'done',assetId:'final',role:'design',approvedAt:new Date().toISOString()});
const frozen=structuredClone(approved);
frozen.items[0].versions[0].references[0].excerpt='changed';
assert.throws(()=>assertApprovalsUnchanged(approved,frozen));
const fork=changeVersion(branchDesign(approved.items[0]),{references:[pair]});
assertApprovalsUnchanged(approved,putDesign(approved,fork));
assert.equal(fork.versions[0].references.length,3);
assert.equal(fork.versions[1].references.length,1);
console.log('Workshop source records passed · 40,000 absolute frame boundaries, file guards, approved versions, typed grants and invalid data.');

const q=emptyStudio().sequence;
q.clips=[{id:'A',assetId:'movie',volume:1,start:0,end:4},{id:'B',assetId:'movie',volume:1,start:4,end:7}];
q.audio=[{id:'line',assetId:'wav',start:0,end:4,offset:5,volume:1,muted:false}];
q.overlays=[{id:'V2',assetId:'movie',volume:0,muted:true,start:2,end:4,offset:6,speed:2}];
assert.deepEqual(editorReference(q,assets,undefined,4,null,null),
  {origin:'v1',mode:'frame',fps:24,from:96,to:97,camera:false});
assert.deepEqual(editorReference(q,assets,'B',0,null,null),
  {origin:'v1',mode:'pair',fps:24,from:96,to:168,camera:false});
assert.deepEqual(editorReference(q,assets,'A',0,2,6),
  {origin:'v1',mode:'clip',fps:24,from:48,to:144,camera:false});
assert.deepEqual(editorReference(q,assets,'line',0,6,8),
  {origin:'cue',id:'line',mode:'sound',from:288000,to:384000,camera:false});
assert.equal(editorReference(q,assets,'line',0,0,1),undefined);
assert.deepEqual(editorReference(q,assets,'V2',6.5,null,null),
  {origin:'library',id:'movie',mode:'frame',from:72,to:73,fps:24,camera:false});
console.log('Editor references passed · head, shot, In/Out, actor line and retimed V2 source.');
