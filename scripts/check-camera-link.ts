import assert from 'node:assert/strict';
import {X509Certificate} from 'node:crypto';
import {request} from 'node:https';
import {createCameraSession} from '../providers/camera-link';
import {issueCameraTLS} from '../providers/camera-tls';
import {emptyStudio,type ProductionAsset,type SequenceAudio} from '../src/models/assets';
import {cameraCue,cameraInBin,cameraPlaced,cameraSlate,useCameraTake} from '../src/models/cameraTake';
import {validateStudio} from '../src/models/production';
import {compileShootingPlan} from '../src/models/shootingCompiler';
import {SUPPORTED_FPS} from '../src/models/timebase';
import {sequenceLayout} from '../src/models/sequence';

const address='127.0.0.1';
let now=Date.now(),active=true;
const tls=await issueCameraTLS(address);
const ca=new X509Certificate(tls.publicRoot.der);
assert(ca.ca&&ca.fingerprint256===tls.publicRoot.fingerprint);
assert((tls.expires-now)/3600000<25);
const leaf=new X509Certificate(tls.cert);
assert.equal(leaf.checkIP(address),address);
assert.equal(leaf.checkIP('192.168.1.1'),undefined);
assert(!leaf.ca&&leaf.verify(ca.publicKey));
const room=await createCameraSession({address,tls,language:'th',now:()=>now,live:async()=>active});
const {origin,hash}=new URL(room.info().url);
async function send(path:string,p?:object,access='',headers={}){
  const data=p?JSON.stringify(p):'';
  return await new Promise<{code:number;text:string}>( (resolve,reject)=>{
    const req=request(origin+path,{ca:ca.toString(),method:p?'POST':'GET',headers:{
      origin,'content-type':'application/json',authorization:'Bearer '+access,'user-agent':'iPhone Safari',...headers}},
      res=>{let body='';res.on('data',part=>body+=part);res.on('end',()=>resolve({code:res.statusCode,text:body}));});
    req.on('error',reject);req.end(data);
  });
}
try{
  const page=await send('/');
  assert.equal(page.code,200);
  assert.match(page.text,/เปิดกล้อง/);
  assert(!page.text.includes(hash.slice(1)));
  assert.doesNotMatch(page.text,/PRIVATE KEY|\/api\/|https?:\/\//);
  assert.equal((await send('/api/projects')).code,404);
  assert.equal((await send('/join',{link:hash.slice(1)},'',{origin:'https://example.invalid'})).code,403);
  assert.equal((await send('/join',{link:hash.slice(1)},'',{host:'127.0.0.1:5'})).code,403);
  assert.equal((await send('/join',{link:'bad'})).code,403);
  const joined=await send('/join',{link:hash.slice(1)});
  assert.equal(joined.code,200);
  const {access,match}=JSON.parse(joined.text);
  assert.match(match,/^\d{6}$/);assert.equal(room.info().device,'iPhone');
  assert.equal(room.info().match,match);
  assert(!room.info().url);
  assert.equal((await send('/join',{link:hash.slice(1)})).code,409);
  assert.equal((await send('/state',{})).code,403);
  assert.equal((await send('/offer',{},access)).code,403);
  await assert.rejects(room.update('approve',{match:'wrong'}),/six digits/);
  await room.update('approve',{match});
  assert.equal((await send('/offer',{id:'abcdef09',sdp:'v=0'},access)).code,400);
  assert.equal((await send('/state',{status:'denied'},access)).code,200);
  assert.equal(room.info().status,'denied');
  const sdp='v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n';
  assert.equal((await send('/offer',{id:'take1234',sdp},access)).code,200);
  assert.equal(room.info().offer.sdp,sdp);
  await assert.rejects(room.update('answer',{offerId:'wrong',sdp}),/offer changed/);
  await room.update('answer',{offerId:'take1234',sdp});
  const state=JSON.parse((await send('/state',{status:'live'},access)).text);
  assert.equal(state.answer,sdp);assert(!room.info().offer);
  assert.equal((await send('/state',{invalid:'f'.repeat(65000)},access)).code,413);
  active=false;now+=5000;
  await assert.rejects(room.update('pulse',{}),/ended/);
}finally{room.close();}
for(const jump of [36000,181000]){
  const tmp=await createCameraSession({address,language:'en',now:()=>now,live:async()=>true});
  now+=jump;
  await assert.rejects(tmp.update('pulse',{}),/ended/);tmp.close();
}
console.log('Camera pairing passed with trusted loopback TLS, code approval, one phone, denied camera, stale answer, private routes, expiry and revocation.');

for(const fps of SUPPORTED_FPS){
  const q={...emptyStudio().sequence,fps,binAssetIds:[],trackStates:{V2:{locked:true}}};
  const slate=cameraSlate(q,'main',123/fps,'phone',30);
  const asset:ProductionAsset={id:'camera01',name:'Take 01',kind:'video',role:'video',tags:['Camera'],source:'imported',createdAt:slate.startedAt,
    url:'/library/test.mp4',metadata:{duration:5.2,width:1280,height:720,fps:30},cameraTake:{...slate,inputDigest:'abc',audio:true}};
  const second={...asset,id:'camera02',name:'Take 02',cameraTake:{...asset.cameraTake,id:'another-take',cueId:'a1'}};
  const assets=[asset,second];
  assert.equal(slate.anchorFrame,123);
  const first=useCameraTake(q,'main',asset,'original',assets);
  assert.equal(first.sequence.clips[0].assetId,asset.id);
  assert.equal(first.sequence.clips[0].volume,1);
  const padded=useCameraTake(q,'main',{...asset,metadata:{duration:30.026}},'original',assets);
  assert.equal(padded.sequence.clips[0].end,30);
  const imported=useCameraTake(q,'main',{...asset,cameraTake:{...asset.cameraTake,source:'import'},metadata:{duration:45.2}},'original',assets);
  assert.equal(imported.sequence.clips[0].end,45.2);
  assert.equal(Math.round(sequenceLayout(first.sequence.clips,fps)[0].offset*fps),123);
  assert(cameraPlaced(first.sequence,asset));
  assert.throws(()=>useCameraTake(first.sequence,'main',asset,'original',assets),/already/);
  const take2=useCameraTake(first.sequence,'main',second,'original',assets);
  assert.equal(take2.sequence.overlays[0].track,1);
  assert.equal(take2.sequence.overlays[0].volume,0);
  assert.deepEqual(take2.sequence.clips,first.sequence.clips);
  assert.equal(cameraInBin(take2.sequence,second.id),take2.sequence);
  assert.throws(()=>useCameraTake(q,'elsewhere',asset,'original',assets),/original sequence/);
  const ref=useCameraTake(take2.sequence,'main',asset,'Motion',assets);
  assert.equal(ref.sequence.shooting.tracks[0].regions[0].inFrame,123);
  assert.deepEqual(ref.sequence.clips,first.sequence.clips);
  validateStudio({...emptyStudio(),sequence:ref.sequence},assets);
  assert.throws(()=>useCameraTake(ref.sequence,'main',asset,'Motion',assets),/already/);
  const check=compileShootingPlan({plan:ref.sequence.shooting,assets,sequenceId:'main',ratio:'16:9',resolution:'720p',
    requestRange:[123,123+Math.floor(5*fps)],modelId:'veo-3.1',directionText:'Hold position.'});
  assert.equal(check.status,'blocked');assert(check.issues.some(i=>i.code==='UNSUPPORTED_REFERENCE'));
  const cue={id:'song',offset:3,start:11,end:21,speed:2,volume:0.75} as SequenceAudio;
  assert.equal(cameraCue(cue,2,fps),undefined);
  assert.equal(cameraCue(cue,4,fps).start,13);
  assert.equal(cameraCue({...cue,muted:true},4,fps),undefined);
}
console.log('Camera takes passed at all 8 frame rates including 29.97. Anchors, V1/V3, cue, duplicates, independent references and Veo preflight verified.');
