import {tsImport} from 'tsx/esm/api';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

export async function checkCameraPool({create,catalog,stage,pool,base,temp,json,api,root}){
  const {emptyStudio}=await tsImport('../src/models/assets.ts',import.meta.url);
  const id=await create('On set'),target=await create('Edit'),here=base+api(id);
  const studio=emptyStudio();
  const put=async(revision,studio)=>{
    const r=await fetch(here+'/studio',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({revision,studio})});
    assert.equal(r.status,200);
    return r.json();
  };
  const original=await put((await catalog(id)).revision,studio);
  const slate={id:randomUUID(),sequenceId:'main',fps:studio.sequence.fps,anchorFrame:24,source:'import',
    limit:30,startedAt:new Date().toISOString(),gaps:[]};
  const video=path.join(temp,'camera.mp4');
  execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-f','lavfi','-i','color=blue:s=320x180:d=1',
    '-c:v','libx264','-pix_fmt','yuv420p','-metadata','prompt=Moon above a lake','-movflags','use_metadata_tags',video]);
  const take=await fetch(here+'/camera-takes',{method:'POST',headers:{'Content-Type':'video/mp4','X-MediaKie-Camera':'1',
    'X-Camera-Slate':encodeURIComponent(JSON.stringify(slate))},body:await readFile(video)});
  const captured=await take.json();
  assert.equal(take.status,200,captured.error);
  const asset=captured.assets[0];
  assert.equal(asset.cameraTake.id,slate.id);
  const manager=()=>json(api(id)+'/assets/manager');
  assert((await manager()).assets[0].usedBy.includes('Camera take in Scene Bin'));
  const selection={scope:'project',assetIds:[asset.id],revision:captured.revision};
  await pool(id,'trash',selection,409);
  await pool(id,'purge',selection,409);
  await pool(id,'edit',{action:'move',assetIds:[asset.id],binId:'',revision:original.revision},409);
  const transfer={assetIds:[asset.id],revision:captured.revision,targetProjectId:target,targetRevision:(await catalog(target)).revision};
  await json(api(id)+'/assets/transfer',{...transfer,action:'move'},409);
  await json(api(id)+'/assets/transfer',{...transfer,action:'copy'});
  const copy=(await catalog(target)).assets[0];
  assert.equal(copy.cameraTake,undefined);
  assert.equal(copy.contentDigest,asset.contentDigest);
  const archive=await json(api(id)+'/archive',{});
  const restored=await json('/api/project-archives/'+archive.file+'/restore',{});
  assert.deepEqual((await catalog(restored.project.id)).assets[0].cameraTake,asset.cameraTake);
  const dup=await pool(id,'duplicate',selection);
  assert(!dup.assets[0].cameraTake);
  assert.equal(dup.assets[0].name,asset.name+' (2)');
  assert.deepEqual(dup.assets[1].cameraTake,asset.cameraTake);
  const next=await put(dup.revision,{...studio,sequence:{...studio.sequence,binAssetIds:[]}});
  assert(!(await manager()).assets.some(a=>a.id===asset.id&&a.usedBy.includes('Camera take in Scene Bin')));
  await pool(id,'trash',{...selection,revision:next.revision});
  const rows=await json(api(id)+'/pool/recovery');
  const receipt=rows.rows.find(row=>row.recovery.sourceId===id);
  await pool(id,'restore',{version:rows.version,revision:(await catalog(id)).revision,receiptIds:[receipt.id],destination:'original'});
  const recovered=await catalog(id);
  assert.deepEqual(recovered.assets.find(a=>a.id===asset.id).cameraTake,asset.cameraTake);
  await pool(id,'import',{items:[{token:await stage(id,'embedded.mp4',video,'video/mp4')}],revision:recovered.revision,skipDuplicates:false});
  assert.equal((await catalog(id)).assets[0].generationPrompt.original,'Moon above a lake');
  console.log('PASS Camera Take, concurrent revisions, Scene Bin guard, copy without slate, archive and Trash with slate, MP4 prompt.');

  // Hybrid round B saves the phone original separately. Exercise a changed
  // cue and an empty bin, so no timeline or Scene Bin can mask a missing guard.
  const phone=(await catalog(id)).assets[0];
  const sound=path.join(temp,'cue.wav');
  execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-f','lavfi','-i','anullsrc=channel_layout=mono:sample_rate=8000:d=1',sound]);
  const clips=await Promise.all(['slate.wav','changed.wav'].map(async name=>({token:await stage(id,name,sound,'audio/wav')})));
  await pool(id,'import',{items:clips,revision:(await catalog(id)).revision,skipDuplicates:false});
  const fixture=await catalog(id);
  const [cue,edited]=fixture.assets.filter(a=>a.kind==='audio');
  const proxy=fixture.assets.find(a=>a.id===asset.id);
  const master={assetId:phone.id,digest:phone.contentDigest,only:false,leadFrames:0,audio:false,bytes:phone.metadata.bytes,
    checks:[],matched:true,receivedAt:new Date().toISOString(),transferMs:1000};
  Object.assign(proxy.cameraTake,{master,cueAssetId:cue.id,edit:{angle:'phone',inFrame:0,outFrame:20,leadFrames:0,offsetFrames:0,
    zeroFrame:0,cueAssetId:edited.id,lockCue:false,cameraSound:false,favorite:true,reviewed:true}});
  const save=async()=>{
    fixture.revision++;
    await writeFile(path.join(root,'projects',id,'production.json'),JSON.stringify(fixture));
  };
  await save();
  const assertDependencies=async()=>{
    const current=await manager();
    for(const [row,reason] of [[phone,'Camera original for a take'],[cue,'Camera cue'],[edited,'Camera cue']]){
      assert.ok(current.assets.find(a=>a.id===row.id)?.usedBy.includes(reason),reason);
      const guard={...selection,assetIds:[row.id],revision:(await catalog(id)).revision};
      await pool(id,'trash',guard,409);
      await pool(id,'purge',guard,409);
      await json(api(id)+'/assets/transfer',{...transfer,assetIds:guard.assetIds,action:'move',
        revision:guard.revision,targetRevision:(await catalog(target)).revision},409);
    }
  };
  await assertDependencies();
  assert((await manager()).assets.find(a=>a.id===asset.id).usedBy.includes('Favorite camera take'));
  await pool(id,'trash',{...selection,revision:fixture.revision},409);
  const roundTrip=await json(api(id)+'/archive',{});
  const rt=await json('/api/project-archives/'+roundTrip.file+'/restore',{});
  const saved=(await catalog(rt.project.id)).assets;
  assert.deepEqual(saved.find(a=>a.id===proxy.id).cameraTake,proxy.cameraTake);
  assert.equal(saved.find(a=>a.id===master.assetId).contentDigest,master.digest);
  const digest=master.digest;
  master.digest='0'.repeat(64);
  await save();
  assert.match((await json(api(id)+'/archive',{},400)).error,/camera original/);
  master.digest=digest;
  proxy.cameraTake.edit.favorite=false;
  await save();
  await pool(id,'trash',{...selection,revision:fixture.revision});
  await assertDependencies();
  const pending=await json(api(id)+'/pool/recovery');
  const hold=pending.rows.find(row=>row.recovery.sourceId===id);
  await pool(id,'restore',{version:pending.version,revision:(await catalog(id)).revision,receiptIds:[hold.id],destination:'original'});
  assert.deepEqual((await catalog(id)).assets.find(a=>a.id===asset.id).cameraTake,proxy.cameraTake);
  console.log('PASS Hybrid phone original, alternate cues, favorite, recovery holds and archive integrity.');

  const refs=await create('Hybrid reference pool');
  const items=await Promise.all(['actor','angle','look','build','still','set','composition','free'].map(async key=>({token:await stage(refs,key+'.png')})));
  items.push({token:await stage(refs,'footage.mp4',video,'video/mp4')},
    {token:await stage(refs,'song.wav',sound,'audio/wav')},{token:await stage(refs,'sync.wav',sound,'audio/wav')});
  await pool(refs,'import',{items,revision:(await catalog(refs)).revision,skipDuplicates:false});
  const data=await catalog(refs);
  const ids=Object.fromEntries(data.assets.map(a=>[a.name.split('.')[0],a.id]));
  const edition=()=>({id:randomUUID(),series:randomUUID(),version:1,createdAt:new Date().toISOString()});
  const anchor=(cueAssetId,cueId)=>({cueId,cueAssetId,cueStart:0,cueRate:1,cueTime:0});
  const hybrid={version:1,art:[{...edition(),kind:'character',name:'Actor design',note:'',generated:[],
      files:{base:ids.actor},angles:[ids.angle]}],
    looks:[{...edition(),name:'Scene lighting',scope:{kind:'project'},values:{},images:[ids.look]}],
    builds:[{id:randomUUID(),series:randomUUID(),createdAt:new Date().toISOString(),name:'Build',baseId:ids.build,
      description:'',imageModel:'image',textModel:'text',turnModel:'turn'}],
    shots:[{...edition(),sequenceId:'main',range:[0,20],fps:studio.sequence.fps,name:'Performance',intent:'keep',task:'edit',
      subject:'',protect:'',crowd:false,occlusion:false,reidentified:false,performance:{},direction:'',
      source:{assetId:ids.footage,sourceIn:0,duration:1,...anchor(ids.sync,'sync')},
      stillId:ids.still,environmentView:ids.set,look:{values:{},origins:{},images:[],ids:[]},
      model:'happywan/video-prime/edit',resolution:'720p',useTracks:true,frameOnly:false,frameAt:0},
      {...edition(),sequenceId:'main',range:[20,40],fps:studio.sequence.fps,name:'Cutaway',intent:'ai',task:'reference',
        subject:'',protect:'',crowd:false,occlusion:false,reidentified:false,performance:{},direction:'',
        compositionId:ids.composition,look:{values:{},origins:{},images:[],ids:[]},
        model:'veo-3.1',resolution:'720p',useTracks:false,frameOnly:true,frameAt:0}],
    trials:[],decisions:[],placements:[],cues:[{id:randomUUID(),sequenceId:'main',audioId:'song',anchor:anchor(ids.song,'song'),
      from:0,to:20,fps:studio.sequence.fps,part:'solo',singer:'',character:'',offscreen:true}]};
  const r=await fetch(base+api(refs)+'/studio',{method:'PUT',headers:{'content-type':'application/json'},
    body:JSON.stringify({revision:data.revision,studio:{...emptyStudio(),hybrid}})});
  const stored=await r.json();
  assert.equal(r.status,200,stored.error);
  const review=await json(api(refs)+'/assets/manager');
  assert.deepEqual(review.assets.filter(a=>!a.usedBy.length).map(a=>a.id),[ids.free]);
  for(const ref of [ids.actor,ids.angle,ids.look,ids.build,ids.still,ids.set,ids.composition,ids.footage,ids.song,ids.sync]){
    assert(review.assets.find(a=>a.id===ref).usedBy.includes('Hybrid Production reference'));
    await pool(refs,'trash',{scope:'project',revision:stored.revision,assetIds:[ref]},409);
  }
  // The import review should describe both the pool and its Hybrid consumers.
  // Even the unused twin belongs in the portable package.
  const prepared=await json(api(refs)+'/export?prepare=1');
  const zip=await fetch(base+api(refs)+'/export/'+prepared.ticket);
  assert.equal(zip.status,200);
  const inspected=await fetch(base+'/api/project-archives/inspect',{method:'POST',
    headers:{'Content-Type':'application/zip'},body:await zip.arrayBuffer()});
  const summary=await inspected.json();
  assert.equal(inspected.status,200,summary.error);
  assert.deepEqual(summary.shooting.hybrid,{shots:2,designs:1,looks:1,cues:1});
  assert.equal(summary.pool.cameraTakes,0);
  assert.equal(summary.assets,items.length);
  assert.deepEqual(summary.missingMedia,[]);
  const bundle=await json(api(refs)+'/archive',{});
  const clone=await json('/api/project-archives/'+bundle.file+'/restore',{});
  assert.deepEqual((await catalog(clone.project.id)).studio.hybrid,hybrid);
  console.log('PASS Hybrid Art, extra angle, Look, Character Build, shot views, composition, performance and cue anchors held outside timeline, free twin selectable, archive round-trip.');
}
