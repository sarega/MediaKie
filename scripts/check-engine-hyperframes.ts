import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {installHyperframes,motionAdapter} from '../providers/hyperframes-render';
import {engineHome,motionPack} from '../providers/engine-packs';
import {trustedMediaTools} from '../providers/engine-worker';
import {authorRows} from '../src/models/motionComposition';
import {motionFormat} from '../src/models/motionDocument';
import {changePosition} from '../src/models/motionKeys';
import {briefSection} from '../src/models/motionBrief';
import {validateStudio} from '../src/models/production';
import {fixture} from './engine-fixture';
const f=await fixture();
const {app,d,json,request,read,save,wait,media,scratch}=f;
const prefix='motion-render',jobs=prefix+'/jobs',status=()=>json(prefix+'/status');
installHyperframes(app,d,f.register);
try{
  assert.equal((await status()).available,false);
  assert.equal((await request(prefix+'/status',undefined,'GET',{Origin:'https://outside.invalid'})).status,403);
  const installed=performance.now();
  await f.provision(motionAdapter);
  assert.equal((await status()).available,false);
  await f.provision(motionAdapter,'enable');
  const {stamp}=await status();assert.ok(stamp);
  console.log('Verified install and smoke',Math.round(performance.now()-installed),'ms');
  if(process.argv.includes('--rates'))await (await import('./check-engine-rates')).motionRateMatrix(f,stamp);
  const lib=await read(),q=lib.studio.sequence;
  // A blank project need not create a Timeline just to preview a Source.
  await save({...lib,studio:undefined});
  const emptyRow=briefSection('Spring | Mist | Dawn',24,'16:9',24);
  const blank=await json('motion-sources',{projectId:'p',revision:1,sequenceId:'main',source:null,
    document:{version:1,...motionFormat(q),name:'Blank',rows:await authorRows([emptyRow],24)}},'PUT');
  const blankPreview=await wait(prefix,await json(jobs,{projectId:'p',revision:blank.revision,stamp,
    intent:{id:blank.motionSources[0].id,revision:1,rowId:emptyRow.id,profile:'preview'}}));
  assert.deepEqual(await read(),blank);assert.equal(blank.studio,undefined);
  await json(jobs+'/'+blankPreview.id,{},'DELETE');
  q.fps=29.97;
  q.clips=[{id:'shot',assetId:'plate',start:0,end:2,volume:1}];
  const {ffmpeg}=await trustedMediaTools();
  const exec=promisify(execFile);
  const plate=path.join(media,'plate.mp4');
  await exec(ffmpeg,['-v','error','-f','lavfi','-i','testsrc2=s=1280x720:r=30000/1001:d=2','-c:v','libx264','-preset','ultrafast',plate]);
  lib.assets.push({id:'plate',name:'Plate',url:d.libraryUrl('p','plate.mp4'),kind:'video',role:'video',tags:[],
    source:'imported',createdAt:new Date().toISOString(),metadata:{duration:2.002,fps:29.97,width:1280,height:720}});
  await save(lib);validateStudio(lib.studio,lib.assets);
  const row=briefSection('เชียงใหม่ | แม่น้ำปิง',q.fps,'16:9',30);
  row.picture={kind:'media',assetId:'plate',inFrame:0};
  const doc=async()=>({version:1,...motionFormat(q),name:'North',rows:await authorRows([row],q.fps)});
  const before=await json('motion-sources',{projectId:'p',revision:1,sequenceId:'main',source:null,document:await doc()},'PUT');
  const id=before.motionSources[0].id;
  row.cues[0]={...row.cues[0],...changePosition(row.cues[0],14,{x:60,alpha:46})};
  const after=await json('motion-sources',{projectId:'p',revision:2,sequenceId:'main',source:{id,revision:1},document:await doc()},'PUT');
  const body=(profile:string,revision=after.revision)=>({projectId:'p',revision,stamp,intent:{id,revision:2,rowId:row.id,profile}});
  const valid=body('movie');
  for(const bad of [{...valid,projectId:'other'},{...valid,stamp:'stale'},{...valid,revision:1},
    {...valid,intent:{...valid.intent,html:'<script/>'}},{...valid,intent:{...valid.intent,asset:'https://outside.invalid'}},
    {...valid,intent:{...valid.intent,profile:'../movie'}}])assert.ok(!(await request(jobs,bad)).ok);
  assert.deepEqual(await read(),after);
  assert.deepEqual(await fs.readdir(scratch),[]);
  const cancel=await json(jobs,valid);
  assert.equal((await request(jobs+'/'+cancel.id+'/save',{revision:3})).status,409);
  await json(jobs+'/'+cancel.id,{},'DELETE');
  assert.deepEqual(await fs.readdir(scratch),[]);
  assert.deepEqual(await read(),after);
  let alpha:string;
  for(const profile of ['preview','draft','movie','webm','alpha']){
    const revision=(await read()).revision;
    const job=await wait(prefix,await json(jobs,body(profile,revision)));
    assert.equal(job.metadata.fps,profile==='preview'?15:profile==='draft'?24:30000/1001);
    assert.equal(job.metadata.width,['preview','draft'].includes(profile)?640:1280);
    console.log(profile,job.elapsed,'ms',job.metadata);
    assert.equal((await read()).revision,revision);
    if(profile==='preview'||profile==='draft'){
      assert.equal((await json(jobs,body(profile,revision))).id,job.id);
      await json(jobs+'/'+job.id,{},'DELETE');continue;
    }
    const {asset,library}=await json(jobs+'/'+job.id+'/save',{revision});
    assert.equal(library.revision,revision+1);
    assert.deepEqual(library.studio,lib.studio);
    assert.deepEqual(library.motionSources,after.motionSources);
    assert.equal(asset.motionRender.digest,after.motionSources[1].digest);
    assert.equal(asset.motionRender.frames,30);
    assert.equal((await request(jobs+'/'+job.id+'/save',{revision})).status,409);
    if(profile==='alpha')alpha=asset.id;
  }
  const snapshot=await read();
  const apply={projectId:'p',revision:snapshot.revision,assetId:alpha,sequenceId:'main',clipId:'shot'};
  assert.ok(!(await request(prefix+'/apply',{...apply,clipId:'missing'})).ok);
  const beforeApply=await read(),noEdit=structuredClone(beforeApply);
  noEdit.studio.sequence.trackStates={V1:{locked:true}};
  await save(noEdit);
  assert.equal((await request(prefix+'/apply',apply)).status,422);
  assert.deepEqual(await read(),noEdit);await save(beforeApply);
  const timeline=await json(prefix+'/apply',apply);
  assert.deepEqual(timeline.studio.sequence.clips,q.clips);
  assert.equal(timeline.studio.sequence.overlays[0].assetId,alpha);
  assert.deepEqual(timeline.studio.sequence.overlays[0].motionSource.cues,row.cues);
  validateStudio(timeline.studio,timeline.assets);
  assert.equal((await request(prefix+'/apply',apply)).status,409);
  // Two placements use the same asset. Only replace the selected instance.
  const two=await json(prefix+'/apply',{...apply,revision:timeline.revision});
  const [first,other]=two.studio.sequence.overlays;
  row.cues[0]={...row.cues[0],text:'รุ่งอรุณ'};
  const revised=await json('motion-sources',{projectId:'p',revision:two.revision,sequenceId:'main',
    source:{id,revision:2},document:await doc()},'PUT');
  const third={...body('alpha',revised.revision),intent:{...body('alpha').intent,revision:3}};
  const job=await wait(prefix,await json(jobs,third));
  const {asset,library}=await json(jobs+'/'+job.id+'/save',{revision:revised.revision});
  assert.deepEqual(library.studio,two.studio);
  const replace={projectId:'p',revision:library.revision,assetId:asset.id,sequenceId:'main',overlayId:first.id};
  for(const mod of [{overlayId:'missing'},{clipId:'shot'},{assetId:alpha},{sequenceId:'other'}])
    assert.ok(!(await request(prefix+'/apply',{...replace,...mod})).ok);
  const locked=structuredClone(library);locked.studio.sequence.overlays[0].locked=true;
  await save(locked);
  assert.equal((await request(prefix+'/apply',replace)).status,409);
  assert.deepEqual(await read(),locked);
  locked.studio.sequence.overlays[0].locked=false;
  locked.studio.sequence.trackStates={V2:{locked:true}};await save(locked);
  assert.equal((await request(prefix+'/apply',replace)).status,409);
  assert.deepEqual(await read(),locked);await save(library);
  const replaced=await json(prefix+'/apply',replace);
  const [updated,sibling]=replaced.studio.sequence.overlays;
  assert.deepEqual(sibling,other);
  assert.equal(updated.assetId,asset.id);
  assert.deepEqual({...updated,assetId:alpha,motionSource:first.motionSource},first);
  assert.deepEqual(updated.motionSource.history.at(-1).cues,first.motionSource.cues);
  assert.equal(updated.motionSource.cues[0].text,'รุ่งอรุณ');
  assert.deepEqual(replaced.assets,library.assets);assert.deepEqual(replaced.motionSources,library.motionSources);
  assert.deepEqual(replaced.studio.sequence.clips,q.clips);
  assert.equal(replaced.studio.sequence.overlays.length,2);
  console.log('PASS blank project and selected instance replacement, previous bytes, history, second instance and shot retained');
  const final=await wait(prefix,await json(jobs,{...third,revision:replaced.revision}));
  const tamper=path.join(engineHome(f.dataDir),motionPack.folder,'capture.mjs');
  await fs.appendFile(tamper,'\n');
  assert.equal((await status()).available,false);
  assert.equal((await request(jobs,body('movie',replaced.revision))).status,503);
  assert.equal((await request(jobs+'/'+final.id+'/save',{revision:replaced.revision})).status,503);
  assert.deepEqual(await read(),replaced);
  console.log('PASS H2 SDK revision → Engine + Producer capture, 15/24 previews, 29.97 MP4/MOV/WebM, explicit overlay, cancellation, runtime tamper');
  await f.report('hyperframes');
}finally{await f.close();}
if(process.argv.includes('--versions'))await import('./check-engine-versions');
