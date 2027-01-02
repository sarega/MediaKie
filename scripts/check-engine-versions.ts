import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fixture} from './engine-fixture';
import {installHyperframes,motionAdapter} from '../providers/hyperframes-render';
import {installEngineManager} from '../providers/engine-manager';
import {motionPack,legacyMotionPack,packInbox} from '../providers/engine-packs';
import {trustedMediaTools} from '../providers/engine-worker';
import {motionFormat} from '../src/models/motionDocument';
import {briefSection} from '../src/models/motionBrief';
import {authorRows} from '../src/models/motionComposition';

// A portable v1 document with a legacy SDK tag. Both installed engines,
// capture, update, rollback, rendering and video decode here are real.
const f=await fixture(),{d,app,json,request,wait,read}=f;
installHyperframes(app,d,f.register);
installEngineManager(app,d,[motionAdapter]);
const manager='/api/desktop/production-engines',prefix='motion-render',jobs=prefix+'/jobs';
const current=async()=>(await json(manager)).items[0];
async function swap(action:'update'|'rollback'){
  const {review}=await current();
  await json(manager,{id:motionPack.id,action,review,confirm:true});
  return current();
}
try{
  await fs.mkdir(packInbox(d.dataDir),{recursive:true});
  await fs.cp(path.join('build/ProductionEngines',legacyMotionPack.folder),path.join(packInbox(d.dataDir),legacyMotionPack.folder),{recursive:true});
  const fresh=await current();
  assert.equal(fresh.available,false);assert.equal(fresh.restoreRelease.version,legacyMotionPack.version);
  await json(manager,{id:motionPack.id,action:'restore',review:fresh.restoreRelease.review,confirm:true});
  const restored=await current();
  assert.ok(!restored.ready&&restored.verified&&!restored.enabled);
  await json(manager,{id:motionPack.id,action:'enable',review:restored.review,confirm:true});
  await fs.cp(path.join('build/ProductionEngines',motionPack.folder),path.join(packInbox(d.dataDir),motionPack.folder),{recursive:true});
  const old=await current();
  assert.equal(old.installed,legacyMotionPack.version);assert.ok(old.ready);
  const initial=await read(),q=initial.studio.sequence;
  const row=briefSection('ฤดูกาล | เชียงใหม่ | บทนำ',q.fps,q.ratio,24);
  const document={version:1,name:'Versions',...motionFormat(q),rows:await authorRows([row],q.fps)};
  const create={projectId:'p',revision:initial.revision,source:null,sequenceId:'main',document};
  const portable=await json('motion-sources',create,'PUT');
  const source=portable.motionSources[0];
  assert.equal(source.sdk,motionPack.version);
  source.sdk=legacyMotionPack.version;
  await f.save(portable);
  const plan=async(version:number)=>({projectId:'p',revision:(await read()).revision,stamp:(await json(prefix+'/status')).stamp,
    intent:{profile:'preview',id:source.id,revision:version,rowId:row.id}});
  const render=async(version:number)=>{
    const body=await plan(version);
    const job=await wait(prefix,await json(jobs,body));
    return jobs+'/'+job.id;
  };
  const first=await render(1);
  const firstStamp=(await plan(1)).stamp;
  const movie=await json(first+'/save',{revision:portable.revision});
  assert.equal(movie.asset.motionRender.engine,legacyMotionPack.version);
  const pending=await render(1);
  const updated=await swap('update');
  assert.equal(updated.installed,motionPack.version);assert.ok(updated.ready);
  assert.equal(updated.previous,legacyMotionPack.version);
  assert.equal(updated.ownedBytes,legacyMotionPack.bytes+motionPack.bytes);
  assert.equal((await request(pending+'/save',{revision:movie.library.revision})).status,409);
  assert.equal((await request(jobs,await plan(1))).status,409);
  const upgrade={...create,revision:movie.library.revision,source:{id:source.id,revision:1}};
  assert.equal((await request('motion-sources',upgrade,'PUT')).status,409);
  assert.deepEqual(await read(),movie.library);
  const revised=await json('motion-sources',{...upgrade,upgradeFrom:source.sdk},'PUT');
  assert.equal(revised.motionSources[1].sdk,motionPack.version);
  assert.deepEqual(revised.motionSources[0],source);
  const second=await json((await render(2))+'/save',{revision:revised.revision});
  assert.equal(second.asset.motionRender.engine,motionPack.version);
  const ffmpeg=(await trustedMediaTools()).ffmpeg;
  const hashes=async(url:string)=>(await promisify(execFile)(ffmpeg,['-v','error','-i',d.resolveFile(url,'p'),
    '-map','0:v','-f','framemd5','pipe:1'])).stdout;
  const pixels=await hashes(movie.asset.url);
  assert.equal(pixels.split('\n').filter(line=>line.startsWith('0,')).length,15);
  assert.equal(await hashes(second.asset.url),pixels);
  const reverted=await swap('rollback');
  assert.equal(reverted.installed,legacyMotionPack.version);assert.ok(reverted.ready);
  assert.equal((await request(jobs,{...await plan(1),stamp:firstStamp})).status,409);
  assert.equal((await request(jobs,await plan(2))).status,409);
  const again=await render(1);
  assert.ok((await request(again+'/preview')).ok);
  assert.equal(await hashes(movie.asset.url),pixels);
  assert.deepEqual(await read(),second.library);
  assert.deepEqual(second.library.studio,initial.studio);
  console.log('PASS two real HyperFrames releases, update, invalidated review, explicit SDK migration, identical decoded frames, rollback and prior project.');
}finally{await f.close();}
