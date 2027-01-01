import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {installProductionLibrary} from '../providers/production-library';
import {findMediaBinary} from '../providers/media-audio';
import {shootingBoards,videoReferencePlan} from '../src/models/shootingReferences';
import {resolveTrackMentions} from '../src/models/sceneRules';
import {prepareTakeMedia} from '../src/models/shootingMedia';
import {createTakeFromPlan} from '../src/models/shootingTakes';
import {placeTakes,placementKey,compSequence,referenceStackAt,takePlacement,usesTake} from '../src/models/takeStack';
import {activateShootingTake} from '../src/models/audition';
import {prepareKieInput} from '../providers/kie-input';
import {localMediaUrls} from '../src/models/assets';
import {archiveGenerationSettings} from '../src/models/generationRecipe';
import {parametersFor} from '../src/models/registry';
import {compileShootingPlan} from '../src/models/shootingCompiler';
import {buildShootingSubmitParams, resolveShootingRegistryModel} from '../src/models/shootingModels';
import {validateStudio} from '../src/models/production';
import {animaticCut, note, modelId} from './animatic-shooting-fixture';

const {studio,assets,plan,media}=animaticCut();
validateStudio(studio,assets);
const compile=()=>compileShootingPlan({plan,assets,sequenceId:'cut',ratio:'16:9',resolution:'480p',
  modelId,requestRange:[0,92],directionText:note});
assert.equal(studio.sequence.clips.length,0);
assert.equal(studio.sequence.overlays?.length??0,0);
assert.deepEqual(plan.tracks.filter(t=>t.id.startsWith('lab-')).map(t=>t.label),['Animatic']);
const guide=plan.tracks.find(t=>t.id==='lab-track-0')!;
const region=guide.regions[0];
assert.equal(region.kind,'media');
assert.equal(region.usage,'reference');
guide.mute=true;
const preview=compile();
assert.deepEqual(preview.payload.reference_image_urls,['/library/actor.jpg']);
assert.equal(preview.payload.reference_video_urls,undefined);
guide.mute=false;
const included=compile();
assert.deepEqual(included.issues.filter(i=>i.severity==='blocker'),[]);
assert.equal(included.segments.length,2);
assert.equal(included.manifest.length,2);
assert.equal(included.manifest.find(m=>m.tag==='Video1')?.clipDurationSec,3.833);
assert.equal(included.manifest.filter(m=>m.kind==='video').length,1);
assert.ok(included.costEstimate.credits!>preview.costEstimate.credits!);
assert.equal(included.compiledPrompt.match(/Use Video1/g)?.length,1);
assert.doesNotMatch(included.compiledPrompt,/@Animatic/);
const video=included.manifest.find(m=>m.tag==='Video1')!;
const alias='@Animatic';
assert.equal(resolveTrackMentions(alias,[{...video,trackLabels:['Animatic · Blockout']},{...video,trackLabels:['Animatic · Other'],tag:'Video2'}]),alias);
assert.equal(resolveTrackMentions('editor@Animatic.com',[video]),'editor@Animatic.com');
assert.equal(resolveTrackMentions('@Animatic_·_Blockout',[{...video,trackLabels:['Animatic · Blockout']}]),'Video1 (Animatic · Blockout)');
const alsoPreview={...guide,id:'extra',label:'Review',regions:[{...region,id:'p',usage:'preview' as const}]};
plan.tracks.unshift(alsoPreview);
assert.deepEqual(compile().payload.reference_video_urls,['/library/blockout.mp4']);
plan.tracks.shift();
// A regular imported movie and a separate audio file are first-class inputs.
// Old preview defaults, endpoints, restrictions and explicit user choices
// have different meanings. Do not mutate the take history while reopening it.
const imported=media('normal',6);
const sound={...media('voice',6),kind:'audio' as const,url:'/library/voice.wav',metadata:{duration:6,mimeType:'audio/wav'}};
assets.push(imported,sound);
const timed=(id:string,label:string,assetId:string)=>({...guide,id,label,regions:[{
  kind:'media' as const,id:id+'-r',inFrame:0,outFrame:92,assetIds:[assetId],sourceIn:1,sourceDuration:6,usage:'preview' as const,
}]});
const movie=timed('movie','Motion',imported.id);
const audio=timed('audio','Voice',sound.id);
const multi={...plan,tracks:[...plan.tracks,movie,audio]};
const full=videoReferencePlan(multi);
assert.equal(movie.regions[0].usage,'preview');
assert.equal(videoReferencePlan(full),full);
const mixed=(tracks=full,model=modelId,extra={})=>compileShootingPlan({plan:tracks,assets,sequenceId:'cut',ratio:'16:9',
  resolution:'480p',modelId:model,requestRange:[0,92],directionText:note,...extra});
const all=mixed();
assert.deepEqual(all.issues.filter(i=>i.severity==='blocker'),[]);
const combined=buildShootingSubmitParams({...all,requestId:'combined'});
const checked=prepareKieInput(resolveShootingRegistryModel(all.capability,all.payload),{...combined,prompt:all.compiledPrompt});
assert.deepEqual(checked.reference_image_urls,['/library/actor.jpg']);
assert.deepEqual(checked.reference_video_urls,['/library/blockout.mp4',imported.url]);
assert.deepEqual(checked.reference_audio_urls,[sound.url]);
assert.ok(!checked.first_frame_url&&!checked.last_frame_url);
const ordinary=mixed({...full,tracks:full.tracks.filter(t=>t!==guide && t.id!==guide.id)});
assert.deepEqual(ordinary.payload.reference_video_urls,[imported.url]);
assert.deepEqual(ordinary.payload.reference_audio_urls,[sound.url]);
const mutedMovie=mixed({...full,tracks:full.tracks.map(t=>t.id===movie.id?{...t,mute:true}:t)});
assert.deepEqual(mutedMovie.payload.reference_video_urls,['/library/blockout.mp4']);
assert.equal(mixed(videoReferencePlan(multi,new Set(['voice']))).payload.reference_audio_urls,undefined);
const privateMovie={...movie,regions:[{...movie.regions[0],previewOnly:true}]};
assert.deepEqual(mixed(videoReferencePlan({...plan,tracks:[...plan.tracks,privateMovie]})).payload.reference_video_urls,['/library/blockout.mp4']);
assert.equal(mixed(full,'kling/4-5-preview').status,'blocked');
assert.equal(mixed(full,modelId,{requestRange:[0,15]}).status,'blocked');
assert.equal(mixed(full,modelId,{firstFrameAssetId:'start'}).status,'blocked');
const frames=mixed({...plan,tracks:plan.tracks.filter(t=>t.id==='prompt')},modelId,{firstFrameAssetId:'start',lastFrameAssetId:'end'});
const pair=buildShootingSubmitParams({...frames,requestId:'pair'});
assert.ok(pair.first_frame_url&&pair.last_frame_url&&!Object.keys(pair).some(k=>/^reference_/.test(k)));
assert.equal(pair.__workflow,'frames');
assert.throws(()=>buildShootingSubmitParams({...all,payload:{...all.payload,first_frame_url:'frame'},requestId:'bad'}),/Reference/);
assert.equal(mixed(full,modelId,{requestRange:[0,24],lastFrameAssetId:'end'}).status,'blocked');

const submit=buildShootingSubmitParams({...included,requestId:'mock'});
assert.equal(submit.__workflow,'reference');
const params=Object.fromEntries(Object.entries(submit).filter(([k])=>!k.startsWith('__')));
const wan=resolveShootingRegistryModel(included.capability,included.payload);
assert.equal(wan.logicalId,submit.__studioModel);
const fields=parametersFor(wan,'kie');
for(const key of ['reference_image_urls','reference_video_urls'])
  assert.ok(fields.some(f=>f.type==='file' && f.key===key),key+' missing from reference uploads');
const recipe=await archiveGenerationSettings({...wan,params:fields},submit,included.compiledPrompt,
  undefined,undefined,submit.__workflow,async()=>{throw Error('Unexpected remote archive');});
assert.deepEqual(localMediaUrls(recipe).sort(),['/library/actor.jpg','/library/blockout.mp4']);
assert.equal(recipe.__workflow,'reference');
const wire=prepareKieInput(wan,{prompt:included.compiledPrompt,...params});
assert.deepEqual(wire.reference_image_urls,['/library/actor.jpg']);
assert.deepEqual(wire.reference_video_urls,['/library/blockout.mp4']);
assert.ok(!wire.first_frame_url&&!wire.last_frame_url);
assert.equal(wire.duration,4);
assert.equal(wire.resolution,'480P');
console.log('Wan 3.0: one video, one still. Credits (image only → mixed):',preview.costEstimate.credits,included.costEstimate.credits);

const {snapshot,job}=createTakeFromPlan({plan:included,projectId:'project',target:'V1',requestId:'r1',directionText:note});
const base=studio.sequence;
snapshot.autoPlace=true;
snapshot.shotId='live-shot';
snapshot.placement=placementKey(base);
const take=media('result-1',4.04);
take.metadata.fps=30;
assets.push(take);
const store={snapshots:[snapshot],jobs:[{...job,status:'ready' as const,outputAssetIds:[take.id]}]};
const original=structuredClone(base);
const placed=placeTakes(base,store,assets,'cut');
assert.equal(placed.store.jobs[0].status,'inserted');
const picture=placed.sequence.clips[0];
assert.equal(picture.offset??0,0);
assert.equal(picture.end,92/24);
assert.equal(picture.assetId,take.id);
assert.equal(picture.takeStack?.frames,97,'source remains extendable');
assert.deepEqual(placed.sequence.overlays,original.overlays);
assert.deepEqual(base,original);
assert.equal(compSequence(placed.sequence).clips[0].assetId,take.id);
validateStudio({...studio,sequence:placed.sequence,shootingTakes:placed.store},assets);
assert.equal(placeTakes(placed.sequence,placed.store,assets,'cut').sequence,placed.sequence);
console.log('Camera Lab → Shooting only. First generated take → V1 on the original frames.');

// A selected range must be the actual file Wan receives. Blue is exactly
// frames 25..60 and red is everything outside, including both adjacent frames.
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'kai-reference-test-'));
try {
  const source=path.join(dir,'blockout.mp4');
  const bin=await findMediaBinary('ffmpeg');
  execFileSync(bin,['-v','error','-f','lavfi','-i',
    "color=c=red:s=320x240:r=24,drawbox=0:0:iw:ih:blue:t=fill:enable='between(n,25,60)'",
    '-frames:v','92','-c:v','libx264','-pix_fmt','yuv420p',source]);
  const sourceBytes=await fs.readFile(source);
  execFileSync(bin,['-v','error','-f','lavfi','-i','color=c=green:s=320x240:r=24:d=6','-c:v','libx264',path.join(dir,'normal.mp4')]);
  execFileSync(bin,['-v','error','-f','lavfi','-i','aevalsrc=0.125*t:s=48000:d=6','-ac','2','-c:a','pcm_s16le',path.join(dir,'voice.wav')]);
  const slice=compileShootingPlan({plan:full,assets,sequenceId:'cut',requestRange:[25,61],directionText:'Camera',
    ratio:'16:9',resolution:'480p',modelId});
  const params=buildShootingSubmitParams({...slice,requestId:'partial'});
  const part=createTakeFromPlan({plan:slice,projectId:'project',target:'V2',requestId:'partial',directionText:'Camera'});
  const catalog={schemaVersion:1,revision:0,assets,studio:{...studio,shootingTakes:{snapshots:[part.snapshot],jobs:[part.job]}}};
  await fs.writeFile(path.join(dir,'production.json'),JSON.stringify(catalog));
  await fs.writeFile(path.join(dir,'project.json'),'{}');
  const handlers=new Map<string,Function>();
  installProductionLibrary({
    get(){},put(){},use(){},patch(){},delete(){},post(url:string,fn:Function){handlers.set(url,fn);},
  } as any,{
    projectDir:()=>dir,sharedDir:path.join(dir,'shared'),libraryDir:()=>dir,
    projectId:(id:string)=>id,resolveFile:(url:string)=>path.join(dir,path.basename(url)),
    libraryUrl:(_:string,name:string)=>'/library/'+name,
  } as any);
  const trim=async(slotId:string,snapshotId=part.snapshot.snapshotId)=>{
    let data:any;
    await handlers.get('/api/projects/:projectId/take-media-reference')!(
      {params:{projectId:'project'},body:{snapshotId,slotId}},
      {status(){return this;},json(result:unknown){data=result;}});
    if(!data?.url)throw Error(data?.error||'No clip');
    return data.url as string;
  };
  const prepared=await prepareTakeMedia(part.snapshot,assets,params,trim);
  const output=path.join(dir,path.basename((prepared.reference_video_urls as string[])[0]));
  assert.notEqual(output,source);
  const ordinaryFile=path.join(dir,path.basename((prepared.reference_video_urls as string[])[1]));
  const soundFile=path.join(dir,path.basename((prepared.reference_audio_urls as string[])[0]));
  const sampleBytes=execFileSync(bin,['-v','error','-i',soundFile,'-f','s16le','-']);
  assert.equal(sampleBytes.length,1.5*48000*4);
  const referenceBytes=execFileSync(bin,['-v','error','-i',path.join(dir,'voice.wav'),'-f','s16le','-'],{maxBuffer:2_000_000});
  const begin=Math.round((1+25/24)*48000)*4;
  assert.ok(sampleBytes.equals(referenceBytes.subarray(begin,begin+sampleBytes.length)),'Wrong audio in-point');
  assert.notEqual(ordinaryFile,path.join(dir,'normal.mp4'));
  const normalPixels=execFileSync(bin,['-v','error','-i',ordinaryFile,'-vf','scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-']);
  assert.equal(normalPixels.length,36*3);
  await assert.rejects(prepareTakeMedia(part.snapshot,assets,{...params,reference_video_urls:[imported.url,'/library/blockout.mp4']},trim),/references/);
  await assert.rejects(prepareTakeMedia(part.snapshot,assets,{...params,reference_audio_urls:[]},trim),/audio references/);
  console.log('A trimmed regular video, Animatic and WAV use the same 36 frames / 72000 stereo samples.');

  const pixels=execFileSync(bin,['-v','error','-i',output,'-vf','scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-']);
  assert.equal(pixels.length,36*3);
  for(let i=0;i<pixels.length;i+=3)assert.ok(pixels[i+2]>200&&pixels[i]<40,'Video included an unselected frame');
  assert.deepEqual(await fs.readFile(source),sourceBytes);
  assert.deepEqual(await fs.readFile(path.join(dir,'production.json'),'utf8'),JSON.stringify(catalog));
  await assert.rejects(trim('image_1'),/not found/);
  await assert.rejects(prepareTakeMedia(part.snapshot,assets,params,async()=>''),/prepare/);
  await assert.rejects(prepareTakeMedia(part.snapshot,assets,{reference_video_urls:[]},trim),/references/);
  const untrimmed=await prepareTakeMedia(snapshot,assets,submit,async()=>{throw Error('Re-encoded a full guide');});
  assert.deepEqual(untrimmed.reference_video_urls,submit.reference_video_urls);
  // Noise forces the high-quality cut above the 10 MB Wan Animate ceiling.
  // The retry must preserve every selected frame, plus the optional audio.
  const big=media('noise',5);
  const originalFile=path.join(dir,'noise.mp4');
  execFileSync(bin,['-v','error','-f','lavfi','-i','testsrc2=s=720x480:r=24:d=5,noise=alls=65:allf=t+u',
    '-f','lavfi','-i','anullsrc=sample_rate=48000:channel_layout=stereo','-t','5','-c:a','aac','-c:v','libx264',
    '-crf','14','-preset','ultrafast','-pix_fmt','yuv420p',originalFile]);
  big.metadata.bytes=(await fs.stat(originalFile)).size;
  assert.ok(big.metadata.bytes>10e6);
  const {plan:motion}=animaticCut();
  const t=timed('performance','Motion',big.id);
  t.regions[0]={...t.regions[0],sourceDuration:5};
  const active=videoReferencePlan({...motion,tracks:[...motion.tracks.filter(t=>t.id==='actor-track'),t]},new Set());
  const cut=compileShootingPlan({plan:active,assets:[...assets,big],sequenceId:'cut',requestRange:[0,92],ratio:'16:9',
    resolution:'720p',modelId:'wan/2-2-animate-replace'});
  assert.equal(cut.issues.some(i=>i.code==='PREPARE_COPY'),true);
  const swap=createTakeFromPlan({plan:cut,projectId:'project',target:'V2',requestId:'replace',directionText:''});
  const testCatalog={...catalog,assets:[...assets,big],studio:{...studio,shootingTakes:{snapshots:[swap.snapshot],jobs:[swap.job]}}};
  await fs.writeFile(path.join(dir,'production.json'),JSON.stringify(testCatalog));
  const result=await prepareTakeMedia(swap.snapshot,testCatalog.assets,buildShootingSubmitParams({...cut,requestId:'replace'}),
    slot=>trim(slot,swap.snapshot.snapshotId));
  const small=path.join(dir,path.basename(String(result.video_url)));
  assert.ok((await fs.stat(small)).size<=10e6);
  assert.equal((await fs.stat(originalFile)).size,big.metadata.bytes);
  const probe=await findMediaBinary('ffprobe');
  const info=JSON.parse(execFileSync(probe,['-v','error','-show_entries','stream=codec_type,nb_frames','-of','json',small],{encoding:'utf8'}));
  assert.equal(info.streams.find(s=>s.codec_type==='video').nb_frames,'92');
  assert.ok(info.streams.some(s=>s.codec_type==='audio'));
  console.log('Wan Animate: cut 92 frames with audio, '+big.metadata.bytes+' bytes → '+(await fs.stat(small)).size+' bytes.');
  console.log('One selected window → 36 exact frames. No source changes, full-file fallback or extra bin items.');
} finally {
  await fs.rm(dir,{recursive:true,force:true});
}

assert.equal(referenceStackAt(placed.sequence,placed.store,'cut',['blockout'],0,92,'V1'),snapshot.shotId);
assert.equal(referenceStackAt(placed.sequence,placed.store,'other',['blockout'],0,92,'V1'),undefined);
assert.equal(referenceStackAt(placed.sequence,placed.store,'cut',['changed'],0,92,'V1'),undefined);
assert.equal(takePlacement(base,'V1',[25,61]).target,'V1');
assert.equal(takePlacement({...base,trackStates:{V1:{locked:true}}},'V1',[0,92]).available,false);
assert.equal(takePlacement({...base,trackStates:{V1:{muted:true}}},'V1',[0,92]).available,true);
assert.equal(takePlacement({...base,trackStates:{V1:{hidden:true}}},'V1',[0,92]).available,false);
const reserved={...base,clips:[{...picture,id:'user',assetId:'before',takeStack:undefined}]};
assert.equal(takePlacement(reserved,'V1',[0,92]).available,false);
assert.equal(takePlacement({...base,animatic:undefined},'V1',[0,92]).available,true);
const shifted={...base,clips:[{...picture,id:'user',assetId:'other',offset:5,takeStack:undefined}]};
assert.deepEqual(placeTakes(shifted,store,assets,'cut').sequence.clips.map(c=>c.offset),[0,5]);
const late={...store,jobs:[{...store.jobs[0],held:true}]};
assert.equal(placeTakes(base,late,assets,'cut').sequence,base);
assert.equal(placeTakes(base,late,assets,'cut',snapshot.snapshotId).sequence.clips[0].end,92/24);
const disabled={...store,snapshots:[{...snapshot,autoPlace:false}]};
assert.equal(placeTakes(base,disabled,assets,'cut').sequence,base);
const partial={...snapshot,target:'V2' as const,anchorFrame:25,requestRange:[25,61] as [number,number]};
const mid={...store,snapshots:[partial]};
const inserted=placeTakes(base,mid,assets,'cut').sequence.overlays![0];
assert.equal(inserted.offset,25/24);
assert.equal(inserted.end,36/24);
const hidden={...base,clips:reserved.clips.map(c=>({...c,disabled:true}))};
assert.equal(placeTakes(hidden,mid,assets,'cut').sequence.overlays[0].track,0);
const muted={...base,trackStates:{V2:{muted:true}}};
assert.equal(placeTakes(muted,mid,assets,'cut').sequence.overlays[0].track,0,'Audio mute should not change the video target');
const alternate=media('result-2',4.04);
const second={...snapshot,requestId:'r2',snapshotId:'snap-r2',autoPlace:false};
const nextStore={
  snapshots:[second,snapshot],
  jobs:[{...store.jobs[0],snapshotId:second.snapshotId,requestId:second.requestId,outputAssetIds:[alternate.id]},...placed.store.jobs],
};
assets.push(alternate);
const retake=placeTakes(placed.sequence,nextStore,assets,'cut');
assert.equal(retake.sequence,placed.sequence);
assert.equal(retake.store.jobs[0].status,'ready');
assert.ok(!usesTake(retake.sequence.clips[0],second.snapshotId));
const switchTo=(q:typeof base,id:string)=>activateShootingTake(q,retake.store,assets,'cut',id);
const chosen=switchTo(retake.sequence,second.snapshotId);
assert.equal(compSequence(chosen).clips[0].assetId,alternate.id);
assert.equal(chosen.clips[0].takeStack?.comps.length,2);
assert.equal(chosen.clips[0].end,92/24);
assert.deepEqual(chosen.overlays,base.overlays);
assert.equal(switchTo(switchTo(chosen,snapshot.snapshotId),second.snapshotId).clips[0].takeStack?.comps.length,2);
assert.throws(()=>switchTo({...chosen,trackStates:{V1:{locked:true}}},snapshot.snapshotId),/Unlock/);
assert.throws(()=>switchTo({...chosen,clips:[...chosen.clips,{...picture,id:'duplicate',offset:10}]},snapshot.snapshotId),/split/);
assert.deepEqual(activateShootingTake(chosen,retake.store,assets,'other',snapshot.snapshotId),chosen);
validateStudio({...studio,sequence:chosen,shootingTakes:retake.store},assets);
console.log('Locked, occupied, muted, shifted, held, alternate, duplicate, subrange and non-destructive use passed.');
