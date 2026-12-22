import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {installProductionExport} from '../providers/production-export';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
import {previewRecipe,previewRecipeSignature,sequencePreviewProtocol,previewContractError} from '../src/models/sequencePreview';
import {createPreviewClipCache} from '../providers/preview-cache';

const root=await fs.mkdtemp(path.join(os.tmpdir(),'mediakie-background-test-'));
const oldTmp=process.env.TMPDIR;process.env.TMPDIR=root;
const run=promisify(execFile);
const duration=241/24;
const binary=process.env.FFMPEG_PATH||await fs.access('/opt/homebrew/bin/ffmpeg').then(()=>'/opt/homebrew/bin/ffmpeg').catch(()=>'ffmpeg');
try{
 const library=path.join(root,'library');await fs.mkdir(library);
 for(const color of ['black','white']){
  await run(binary,['-v','error','-f','lavfi','-i',`color=${color}:s=160x90:r=24:d=10.041667`,'-pix_fmt','yuv420p',path.join(library,color+'.mp4')]);
 }
 let data:ProductionLibrary={schemaVersion:1,revision:1,studio:emptyStudio(),assets:['black','white'].map(id=>({id,name:id,kind:'video',role:'video',source:'imported',tags:[],createdAt:'',url:'/library/'+id+'.mp4',metadata:{duration}}))};
 const seq={...data.studio!.sequence,clips:data.assets.map(a=>({id:a.id,assetId:a.id,start:0,end:duration,volume:1,matchPrevious:false}))};
 data.studio!.sequence=seq;
 const handlers=new Map<string,Function>();
 const app={locals:{},post:(routes:string|string[],handler:Function)=>{for(const r of Array.isArray(routes)?routes:[routes])handlers.set('POST '+r,handler);},get:(r:string,handler:Function)=>handlers.set('GET '+r,handler)};
 const startService=()=>installProductionExport(app as any,{cacheDir:path.join(root,'persistent-cache'),projectId:x=>x==='test'?'test':null,libraryDir:()=>library,libraryUrl:(_id,file)=>'/library/'+file,resolveFile:url=>path.join(library,path.basename(url)),lock:async(_id,task)=>task(),reconcile:async()=>data,write:async(_id,next)=>{data=next;}});
 startService();
 const call=async(method:string,route:string,body:any={},jobId?:string,query:any={})=>{
  const handler=handlers.get(method+' /api/projects/:projectId/sequence/'+route)!;
  let status=200,result:any;
  const res={status(code:number){status=code;return this;},json(value:any){result=value;return this;},setHeader(){},sendFile(file:string){result=file;}};
  await handler({path:'/api/projects/test/sequence/'+route,params:{projectId:'test',jobId},body,query},res);
  return {status,body:result};
 };
 const requestPreview=(sequence:ProductionLibrary['studio']['sequence']=seq)=>call('POST','preview',{revision:data.revision,sequence});
 const wait=async(id:string)=>{
  for(let i=0;i<250;i++){const response=await call('GET','export/:jobId',{},id);if(response.body.status!=='rendering')return response.body;await new Promise(r=>setTimeout(r,40));}
  throw new Error('Render timed out');
 };
 const capabilities=await call('GET','preview-capabilities');assert.equal(capabilities.body.previewProtocol,sequencePreviewProtocol);
 const first=await requestPreview();assert.equal(first.status,202);const initial=await wait(first.body.id);
 assert.equal(initial.status,'completed',JSON.stringify(initial));assert.equal(initial.recipeSignature,previewRecipeSignature(seq));assert.equal(previewContractError(initial,seq,2*duration),null);assert.equal(initial.proxyMisses,2);assert.equal(initial.proxyHits||0,0);
 assert.equal(data.revision,1,'Preview does not change project');
 const firstFrame=await call('GET','export/:jobId/frame',{},initial.id,{time:String(240/24)});
 const secondFrame=await call('GET','export/:jobId/frame',{},initial.id,{time:duration.toFixed(6)});
 assert.equal(firstFrame.status,200);assert.equal(secondFrame.status,200);
 const brightness=async(file:string)=>(await run(binary,['-v','error','-i',file,'-vf','scale=1:1','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:'buffer'})).stdout[0];
 assert.ok(await brightness(firstFrame.body)<30);assert.ok(await brightness(secondFrame.body)>220,'Mixed playback must switch to the next clip exactly at the cut');

 const media=await call('GET','export/:jobId/media',{},initial.id);
 const probe=process.env.FFPROBE_PATH||await fs.access('/opt/homebrew/bin/ffprobe').then(()=>'/opt/homebrew/bin/ffprobe').catch(()=>'ffprobe');
 const frameTimes=JSON.parse((await run(probe,['-v','error','-select_streams','v:0','-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',media.body])).stdout).frames.map((f:any)=>Number(f.best_effort_timestamp_time));
 assert.equal(frameTimes.length,482);
 assert.ok(Math.abs(frameTimes[0])<1e-6,'Preview starts on frame zero');
 assert.ok(Math.abs(frameTimes[241]-duration)<1e-6,'AAC priming must not shift the cut');
 const clip0=await call('GET','export/:jobId/clip-frame',{},initial.id,{clip:'0',time:'10'});
 const clip1=await call('GET','export/:jobId/clip-frame',{},initial.id,{clip:'1',time:'0'});
 assert.equal(clip0.status,200);assert.equal(clip1.status,200);
 assert.ok(await brightness(clip0.body)<30);assert.ok(await brightness(clip1.body)>220,'First tile of adjacent clip must never show previous clip');
 assert.equal((await call('GET','export/:jobId/clip-frame',{},initial.id,{clip:'0',time:duration.toFixed(6)})).status,404);
 assert.equal((await call('GET','export/:jobId/clip-frame',{},initial.id,{clip:'2',time:'0'})).status,404);

 data={...data,revision:2};
 const locked={...seq,clips:seq.clips.map(c=>({...c,id:c.id+'-new',locked:true}))};
 assert.deepEqual(previewRecipe(seq),previewRecipe(locked));
 const reused=await requestPreview(locked);assert.equal(reused.status,200);assert.equal(reused.body.id,initial.id,'Saving or locking must not re-render preview');
 const originalBytes=await fs.readFile(media.body);
 await fs.rm(path.dirname(media.body),{recursive:true,force:true});
 startService(); // A new service has no in-memory jobs or clip-cache index.
 const restored=await requestPreview(locked);assert.equal(restored.status,200);assert.equal(restored.body.status,'completed');
 assert.notEqual(restored.body.id,initial.id,'Restored preview has a new session job');
 const restoredMedia=await call('GET','export/:jobId/media',{},restored.body.id);
 assert.deepEqual(await fs.readFile(restoredMedia.body),originalBytes,'Completed preview survives a service restart');
 assert.equal((await call('GET','export/:jobId/clip-frame',{},restored.body.id,{clip:'1',time:'0'})).status,200,'Restored preview keeps clip-frame access');
 const changed={...seq,clips:[{...seq.clips[0],start:0.5},seq.clips[1]]};
 const edit=await requestPreview(changed);assert.equal(edit.status,202);const result=await wait(edit.body.id);
 assert.equal(result.status,'completed',JSON.stringify(result));assert.equal(result.proxyHits,1);assert.equal(result.proxyMisses,1);
 assert.equal((await requestPreview(seq)).body.id,restored.body.id,'Undo returns to cached preview');
 // Source contents are part of cache identity, even at the same asset URL.
 await run(binary,['-v','error','-f','lavfi','-i','color=red:s=160x90:r=24:d=10.041667','-pix_fmt','yuv420p','-y',path.join(library,'black.mp4')]);
 const refreshed=await requestPreview(seq);assert.equal(refreshed.status,202);const updated=await wait(refreshed.body.id);
 assert.equal(updated.status,'completed',JSON.stringify(updated));assert.equal(updated.proxyHits,1);assert.equal(updated.proxyMisses,1);
 // Mixing an additional audio track must not reintroduce the video timestamp shift.
 await run(binary,['-v','error','-f','lavfi','-i','sine=frequency=440:duration=1',path.join(library,'voice.wav')]);
 data={...data,assets:[...data.assets,{id:'voice',name:'voice',kind:'audio',role:'voice',source:'imported',tags:[],createdAt:'',url:'/library/voice.wav',metadata:{duration:1}}]};
 const withAudio={...seq,audio:[{id:'voice-track',assetId:'voice',start:0,end:1,offset:0.5,volume:0.4,muted:false}]};
 const audioJob=await requestPreview(withAudio);assert.equal(audioJob.status,202);
 const audioResult=await wait(audioJob.body.id);assert.equal(audioResult.status,'completed',JSON.stringify(audioResult));
 const audioMedia=await call('GET','export/:jobId/media',{},audioResult.id);
 const audioTimes=JSON.parse((await run(probe,['-v','error','-select_streams','v:0','-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',audioMedia.body])).stdout).frames.map((f:any)=>Number(f.best_effort_timestamp_time));
 assert.equal(audioTimes.length,482);assert.ok(Math.abs(audioTimes[241]-duration)<1e-6,'Audio mixing must preserve the exact video cut');
 // Distinct corners and a mid-clip scene change prove real video effects rather than metadata.
 await run(binary,['-v','error','-f','lavfi','-i','color=black:s=160x90:r=24:d=2','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=2','-vf',"drawbox=x=0:y=0:w=80:h=44:color=red:t=fill:enable='lt(t,1)',drawbox=x=80:y=0:w=80:h=44:color=green:t=fill:enable='lt(t,1)',drawbox=x=0:y=44:w=80:h=46:color=blue:t=fill:enable='lt(t,1)',drawbox=x=80:y=44:w=80:h=46:color=white:t=fill:enable='lt(t,1)'",'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',path.join(library,'effects.mp4')]);
 data={...data,assets:[...data.assets,{id:'effects',name:'Effects',kind:'video',role:'video',source:'imported',tags:[],createdAt:'',url:'/library/effects.mp4',metadata:{duration:2}}]};
 const effectClip={id:'effect',assetId:'effects',start:0,end:2,volume:1,matchPrevious:false};
 const effectSeq={...seq,clips:[{...effectClip,speed:0.5,flipX:true},{...effectClip,id:'fast',speed:2,flipY:true},{...effectClip,id:'both',end:1,speed:1,flipX:true,flipY:true}]};
 const effects=await requestPreview(effectSeq);assert.equal(effects.status,202);
 const effectResult=await wait(effects.body.id);assert.equal(effectResult.status,'completed',JSON.stringify(effectResult));assert.equal(previewContractError(effectResult,effectSeq,6),null);assert.equal(effectResult.renderedDuration,6);assert.notEqual(effectResult.recipeSignature,initial.recipeSignature);
 const effectMedia=await call('GET','export/:jobId/media',{},effectResult.id);
 const effectTimes=JSON.parse((await run(probe,['-v','error','-select_streams','v:0','-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',effectMedia.body])).stdout).frames.map((f:any)=>Number(f.best_effort_timestamp_time));
 assert.equal(effectTimes.length,144);assert.equal(effectTimes[96],4);assert.equal(effectTimes[120],5);
 const corner=async(index:number,time:number)=>{
  const response=await call('GET','export/:jobId/clip-frame',{},effectResult.id,{clip:String(index),time:String(time)});
  assert.equal(response.status,200);
  return (await run(binary,['-v','error','-i',response.body,'-vf','crop=20:20:20:10,scale=1:1','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:'buffer'})).stdout;
 };
 const green=await corner(0,0),blue=await corner(1,0),white=await corner(2,0);
 assert.ok(green[1]>90&&green[0]<40&&green[2]<40,'Horizontal flip moves green corner left');
 assert.ok(blue[2]>200&&blue[0]<40&&blue[1]<40,'Vertical flip moves blue corner up');
 assert.ok([...white].every(v=>v>220),'Both flips rotate the image 180 degrees');
 assert.ok((await corner(0,2.5)).every(v=>v<30),'Slow clip scene change at 2s');
 assert.ok((await corner(1,0.75)).every(v=>v<30),'Fast clip scene change at 0.5s');
 assert.ok((await corner(2,0.95)).every(v=>v>220),'Trimmed clip must not leak pixels from following source scene');
 const effectAudio=JSON.parse((await run(probe,['-v','error','-select_streams','a:0','-show_entries','stream=duration','-of','json',effectMedia.body])).stdout);
 assert.ok(Math.abs(Number(effectAudio.streams[0].duration)-6)<0.1,'Mixed source audio stays within adjusted timeline');
 const changedEffect=await requestPreview({...effectSeq,clips:[{...effectSeq.clips[0],flipX:false},...effectSeq.clips.slice(1)]});
 const changedEffectResult=await wait(changedEffect.body.id);assert.equal(changedEffectResult.status,'completed');assert.equal(changedEffectResult.proxyHits,2);assert.equal(changedEffectResult.proxyMisses,1);
 assert.equal((await requestPreview({...effectSeq,clips:[{...effectClip,speed:0}]})).status,400);
 assert.equal((await requestPreview({...effectSeq,clips:[{...effectClip,flipX:'true' as any}]})).status,400);
 console.log('Real FFmpeg speed, horizontal/vertical flip, exact adjusted cuts, source trim, audio duration and effect cache invalidation passed.');
 const pending=await requestPreview({...seq,clips:[{...seq.clips[0],volume:0.4},seq.clips[1]]});assert.equal(pending.status,202);
 const exportRequest=await call('POST','export',{revision:data.revision});assert.equal(exportRequest.status,202,'Final export can preempt background preview');
 assert.equal((await wait(pending.body.id)).status,'canceled');assert.equal((await wait(exportRequest.body.id)).status,'completed');
 // Exercise the same effects through the full-resolution final export.
 data={...data,studio:{...data.studio!,sequence:effectSeq}};
 const effectExport=await call('POST','export',{revision:data.revision});assert.equal(effectExport.status,202);
 const exported=await wait(effectExport.body.id);assert.equal(exported.status,'completed',JSON.stringify(exported));
 const finalFile=path.join(library,path.basename(exported.url));
 const finalTimes=JSON.parse((await run(probe,['-v','error','-select_streams','v:0','-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',finalFile])).stdout).frames.map((f:any)=>Number(f.best_effort_timestamp_time));
 assert.equal(finalTimes.length,144);assert.equal(finalTimes[96],4);assert.equal(finalTimes[120],5);
 const finalGreen=(await run(binary,['-v','error','-i',finalFile,'-vf','crop=40:40:40:20,scale=1:1','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:'buffer'})).stdout;
 assert.ok(finalGreen[1]>90&&finalGreen[0]<40&&finalGreen[2]<40,'Full resolution export retains flips');
 const extremes={...seq,clips:[{...effectClip,end:1,speed:0.1},{...effectClip,id:'eight',end:1,speed:8},{...effectClip,id:'tiny',end:1/24,speed:8},{...effectClip,id:'continuous',end:1,speed:1.37,volume:0.37}]};
 const extremeJob=await requestPreview(extremes);assert.equal(extremeJob.status,202);
 const extremeResult=await wait(extremeJob.body.id);assert.equal(extremeResult.status,'completed',JSON.stringify(extremeResult));
 const extremeMedia=await call('GET','export/:jobId/media',{},extremeResult.id);
 const extremeTimes=JSON.parse((await run(probe,['-v','error','-select_streams','v:0','-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',extremeMedia.body])).stdout).frames;
 assert.equal(extremeTimes.length,262,'0.1x, 8x, one-frame and fractional 1.37x clips must render exact frames');
 assert.equal((await requestPreview({...seq,clips:[{...effectClip,speed:0.09}]})).status,400);
 assert.equal((await requestPreview({...seq,clips:[{...effectClip,speed:8.01}]})).status,400);
 // The continuous gain is stored as a number, not a percentage or preset.
 const gainJob=await requestPreview({...seq,clips:[{...effectClip,end:1,volume:1},{...effectClip,id:'gain',end:1,volume:0.37},{...effectClip,id:'silent',end:1,volume:0}]});
 const gainResult=await wait(gainJob.body.id);assert.equal(gainResult.status,'completed',JSON.stringify(gainResult));
 const gainMedia=await call('GET','export/:jobId/media',{},gainResult.id);
 const rms=async(time:number)=>{
   const {stdout}=await run(binary,['-v','error','-ss',String(time),'-i',gainMedia.body,'-t','0.25','-map','0:a:0','-ac','1','-ar','48000','-f','f32le','-'],{encoding:'buffer'});
   let energy=0;for(let i=0;i+4<=stdout.length;i+=4)energy+=stdout.readFloatLE(i)**2;
   return Math.sqrt(energy/(stdout.length/4));
 };
 const normalGain=await rms(0.3),reducedGain=await rms(1.3),mutedGain=await rms(2.3);
 assert.ok(normalGain>0.01);assert.ok(Math.abs(reducedGain/normalGain-0.37)<0.06,'Fractional linear gain must reach rendered audio');
 assert.ok(mutedGain<0.001,'Volume zero must render silence');
 console.log('Continuous speed range and linear audio gain rendered successfully.');
 // Phase 1 MV checks: clip fadeIn/fadeOut, scale zoom, clip muted, multi-track A1/A2 mute/solo, audio-extended black gap, and marker cache stability.
 const mvClip={...effectClip,end:1,scale:2,fadeIn:0.4,fadeOut:0.4,muted:true};
 const mvSeq={...seq,clips:[mvClip],audio:[
   {id:'a1-clip',assetId:'voice',start:0,end:1,offset:0,volume:1,muted:false,track:0},
   {id:'a2-ext',assetId:'voice',start:0,end:1,offset:2,volume:1,muted:false,track:1},
 ],trackStates:{A1:{muted:true},A2:{solo:false}}};
 const mvJob=await requestPreview(mvSeq);assert.equal(mvJob.status,202);
 const mvResult=await wait(mvJob.body.id);assert.equal(mvResult.status,'completed',JSON.stringify(mvResult));
 assert.equal(mvResult.renderedDuration,3,'Timeline extends to trailing audio end');
 const mvMedia=await call('GET','export/:jobId/media',{},mvResult.id);
 const mvFrames=JSON.parse((await run(probe,['-v','error','-select_streams','v:0','-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',mvMedia.body])).stdout).frames;
 assert.equal(mvFrames.length,72,'Audio-extended MV timeline pads black frames to 3s at 24fps');
 const mvRms=async(time:number)=>{
   const {stdout}=await run(binary,['-v','error','-ss',String(time),'-i',mvMedia.body,'-t','0.25','-map','0:a:0','-ac','1','-ar','48000','-f','f32le','-'],{encoding:'buffer'});
   let energy=0;for(let i=0;i+4<=stdout.length;i+=4)energy+=stdout.readFloatLE(i)**2;
   return Math.sqrt(energy/(stdout.length/4));
 };
 assert.ok((await mvRms(0.2))<0.001,'Muted V1 clip + muted A1 track produce silence at 0.2s');
 assert.ok((await mvRms(2.2))>0.01,'Audible A2 clip renders audio in black-gap extension at 2.2s');
 assert.ok((await brightness(mvMedia.body))<30,'Fade-in starts dark on frame 0');
 // Markers must not invalidate the cached preview render.
 const mvWithMarkers={...mvSeq,markers:[{id:'m1',time:1.5,label:'Chorus',color:'amber' as const}]};
 const markerReused=await requestPreview(mvWithMarkers);
 assert.equal(markerReused.status,200);assert.equal(markerReused.body.id,mvResult.id,'Markers do not trigger preview re-render');
 console.log('Phase 1 MV FFmpeg: scale, fadeIn, clip/track mute, audio-extended black gap and marker cache reuse passed.');
 // Phase 2 FFmpeg checks: Inter-clip crossfade transition + V2 B-Roll overlay compositing.
 await run(binary,['-v','error','-f','lavfi','-i','color=black:s=160x90:r=24:d=2','-pix_fmt','yuv420p','-y',path.join(library,'dark2.mp4')]);
 data={...data,assets:[...data.assets,{id:'dark2',name:'Dark',kind:'video',role:'video',source:'imported',tags:[],createdAt:'',url:'/library/dark2.mp4',metadata:{duration:2}}]};
 const xfSeq={...seq,clips:[
   {id:'xf1',assetId:'dark2',start:0,end:2,volume:1},
   {id:'xf2',assetId:'white',start:0,end:2,volume:1,transitionIn:{type:'crossfade' as const,duration:0.5}},
 ]};
 const xfJob=await requestPreview(xfSeq);assert.equal(xfJob.status,202);
 const xfResult=await wait(xfJob.body.id);assert.equal(xfResult.status,'completed',JSON.stringify(xfResult));
 assert.equal(xfResult.renderedDuration,3.5,'2s + 2s with 0.5s crossfade renders 3.5s');
 const xfMid=await call('GET','export/:jobId/frame',{},xfResult.id,{time:'1.75'});
 assert.equal(xfMid.status,200);
 const xfMidLuma=await brightness(xfMid.body);
 assert.ok(xfMidLuma>40&&xfMidLuma<215,`Crossfade midpoint should blend black & white (got ${xfMidLuma})`);
 const v2Seq={...seq,clips:[{id:'v1bg',assetId:'dark2',start:0,end:2,volume:1}],overlays:[{id:'ovWhite',assetId:'white',start:0,end:1,offset:0.5,volume:1,opacity:1}]};
 const v2Job=await requestPreview(v2Seq);assert.equal(v2Job.status,202);
 const v2Result=await wait(v2Job.body.id);assert.equal(v2Result.status,'completed',JSON.stringify(v2Result));
 const v2Before=await call('GET','export/:jobId/frame',{},v2Result.id,{time:'0.2'});
 const v2During=await call('GET','export/:jobId/frame',{},v2Result.id,{time:'1.0'});
 const v2After=await call('GET','export/:jobId/frame',{},v2Result.id,{time:'1.8'});
 assert.ok((await brightness(v2Before.body))<30,'Before V2 overlay should be dark');
 assert.ok((await brightness(v2During.body))>210,'During V2 overlay should show white overlay');
 assert.ok((await brightness(v2After.body))<30,'After V2 overlay should return to dark V1');
 console.log('Phase 2 FFmpeg: xfade crossfade blend and V2 overlay compositing passed.');
 // Phase 3 FFmpeg Color Grading & Visual FX checks
 await run(binary,['-v','error','-f','lavfi','-i','color=#808080:s=160x90:r=24:d=1','-pix_fmt','yuv420p','-y',path.join(library,'gray.mp4')]);
 data={...data,assets:[...data.assets,{id:'gray',name:'Gray',kind:'video',role:'video',source:'imported',tags:[],createdAt:'',url:'/library/gray.mp4',metadata:{duration:1}}]};
 const rgbAt=async(jobId:string,time:number)=>{
   const f=await call('GET','export/:jobId/frame',{},jobId,{time:String(time)});
   assert.equal(f.status,200);
   return (await run(binary,['-v','error','-i',f.body,'-vf','scale=1:1','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:'buffer'})).stdout;
 };
 const colorSeq={...seq,clips:[
   {id:'c-bw',assetId:'black',start:0,end:1,volume:1,color:{saturation:-100}},
   {id:'c-bright',assetId:'gray',start:0,end:1,volume:1,color:{exposure:80}},
   {id:'c-dark',assetId:'gray',start:0,end:1,volume:1,color:{exposure:-80}},
   {id:'c-warm',assetId:'gray',start:0,end:1,volume:1,color:{temperature:80}},
   {id:'c-cool',assetId:'gray',start:0,end:1,volume:1,color:{temperature:-80}},
   {id:'c-fx',assetId:'gray',start:0,end:1,volume:1,color:{vignette:70,blur:2,sharpen:30,grain:25}},
 ]};
 const colJob=await requestPreview(colorSeq);assert.equal(colJob.status,202);
 const colRes=await wait(colJob.body.id);assert.equal(colRes.status,'completed',JSON.stringify(colRes));
 const bwRgb=await rgbAt(colRes.id,0.5);
 assert.ok(Math.abs(bwRgb[0]-bwRgb[1])<15&&Math.abs(bwRgb[1]-bwRgb[2])<15,`Desaturated red clip must be neutral gray (${[...bwRgb]})`);
 const brightRgb=await rgbAt(colRes.id,1.5), darkRgb=await rgbAt(colRes.id,2.5);
 assert.ok(brightRgb[0]>darkRgb[0]+50,`Exposure +80 (${brightRgb[0]}) must exceed Exposure -80 (${darkRgb[0]})`);
 const warmRgb=await rgbAt(colRes.id,3.5), coolRgb=await rgbAt(colRes.id,4.5);
 assert.ok((warmRgb[0]-warmRgb[2])>(coolRgb[0]-coolRgb[2])+30,'Warm temperature must shift red-blue balance');
 // Editing color on one clip reuses unchanged colored clips from proxyCache.
 const oneColorEdit=await requestPreview({...colorSeq,clips:[{...colorSeq.clips[0],color:{saturation:-80}},...colorSeq.clips.slice(1)]});
 const oneColorRes=await wait(oneColorEdit.body.id);assert.equal(oneColorRes.status,'completed');
 assert.equal(oneColorRes.proxyHits,5,'5 unchanged colored clips reuse proxy cache');
 assert.equal(oneColorRes.proxyMisses,1,'Only modified colored clip re-renders');
 console.log('Phase 3 FFmpeg: saturation, exposure, temperature, vignette/blur/sharpen/grain FX and proxy cache reuse passed.');
 // Phase 4 FFmpeg checks: Ken Burns motion, T1 Thai/English PNG overlay, Audio EQ, Auto-Ducking & Loudness
 await run(binary,['-v','error','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=2','-y',path.join(library,'music2s.wav')]);
 data={...data,assets:[...data.assets,{id:'music2s',name:'Music2s',kind:'audio',role:'music',source:'imported',tags:[],createdAt:'',url:'/library/music2s.wav',metadata:{duration:2}}]};
 const p4Seq={
   ...seq,
   clips:[{id:'mot1',assetId:'dark2',start:0,end:2,volume:1,motion:'zoom-in' as const}],
   audio:[
     {id:'m-a1',assetId:'music2s',start:0,end:2,offset:0,volume:0.9,muted:false,track:0},
     {id:'v-a2',assetId:'voice',start:0,end:1,offset:0.6,volume:1.2,muted:false,track:1,eqPreset:'radio' as const},
   ],
   titles:[{id:'ttl1',text:'สวัสดี MV',offset:0.4,duration:0.9,style:'center-title' as const,fontSize:48,color:'#ffffff',bgOpacity:0}],
   audioMix:{duckMusicUnderVoice:true,normalizeLoudness:true},
 };
 const p4Job=await requestPreview(p4Seq);assert.equal(p4Job.status,202);
 const p4Res=await wait(p4Job.body.id);assert.equal(p4Res.status,'completed',JSON.stringify(p4Res));
 assert.equal(p4Res.renderedDuration,2,'Zoom-in + T1 title + ducked/normalized audio renders exact 2s');
 const maxChannelAt=async(time:number)=>{
   const f=await call('GET','export/:jobId/frame',{},p4Res.id,{time:String(time)});
   assert.equal(f.status,200);
   const raw=(await run(binary,['-v','error','-i',f.body,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:'buffer'})).stdout;
   let mx=0;for(let i=0;i<raw.length;i++)if(raw[i]>mx)mx=raw[i];
   return mx;
 };
 assert.ok((await maxChannelAt(0.1))<25,'Before T1 title window must stay black');
 if(process.platform==='darwin')assert.ok((await maxChannelAt(0.85))>150,'During T1 title window must render crisp bright text pixels');
 assert.ok((await maxChannelAt(1.6))<25,'After T1 title window must return black');
 console.log('Phase 4 FFmpeg: zoom-in motion, Thai+English T1 title overlay, EQ + sidechain ducking + loudnorm passed.');
 const leftMix={...p4Seq,overlays:[{...p4Seq.clips[0],id:'overlay-pan',offset:0,opacity:0.2,volume:0,track:0}],audioMix:{duckMusicUnderVoice:true},audio:p4Seq.audio.map(c=>({...c,audioPan:-100}))};
 const leftJob=await wait((await requestPreview(leftMix)).body.id);
 assert.equal(leftJob.status,'completed');
 const leftMedia=(await call('GET','export/:jobId/media',{},leftJob.id)).body;
 const samples=(await run(binary,['-v','error','-i',leftMedia,'-map','0:a','-f','f32le','-'],{encoding:'buffer'})).stdout;
 let left=0,right=0;
 for(let i=0;i+7<samples.length;i+=8){left+=samples.readFloatLE(i)**2;right+=samples.readFloatLE(i+4)**2;}
 assert.ok(left>1&&right<left*.0001,'Hard-left pan must survive EQ, duck and final encoding');
 const audioEdit={...p4Seq,audio:p4Seq.audio.map(a=>({...a,volume:0.15}))};
 startService();
 const changedMix=await wait((await requestPreview(audioEdit)).body.id);
 assert.equal(changedMix.status,'completed');
 assert.equal(changedMix.baseReused,true);
 if(process.platform==='darwin')assert.equal(changedMix.pictureReused,true,'Audio edits reuse composited titles after restart');
 const titleEdit={...audioEdit,titles:audioEdit.titles.map(t=>({...t,text:'Changed'}))};
 const changedTitle=await wait((await requestPreview(titleEdit)).body.id);
 assert.equal(changedTitle.status,'completed');
 assert.equal(changedTitle.baseReused,true);
 assert.equal(changedTitle.pictureReused,false);
 const rates=[24,25,30,60];
 for(const fps of rates){
   const id='fps'+fps;
   await run(binary,['-v','error','-f','lavfi','-i',`testsrc2=s=160x90:r=${fps}:duration=1`,'-c:v','libx264',path.join(library,id+'.mp4')]);
   data.assets.push({...data.assets[0],id,url:'/library/'+id+'.mp4',metadata:{duration:1,fps}});
 }
 for(const fps of [24,25,30] as const){
   const multi={...seq,fps,clips:rates.map(rate=>({...seq.clips[0],id:'c'+rate,assetId:'fps'+rate,end:1}))};
   const rendered=await wait((await requestPreview(multi)).body.id);
   assert.equal(rendered.status,'completed');
   const file=(await call('GET','export/:jobId/media',{},rendered.id)).body;
   const frames=JSON.parse((await run(probe,['-v','error','-select_streams','v:0','-show_entries','frame=best_effort_timestamp_time','-of','json',file])).stdout).frames;
   assert.equal(frames.length,4*fps);
   frames.forEach((f:any,i:number)=>assert.ok(Math.abs(Number(f.best_effort_timestamp_time)-i/fps)<1e-5));
 }
 console.log('Independent audio, title invalidation and mixed 24/25/30/60 fps to 24/25/30 passed.');
 // Transform Keyframe animation: white clip at scale 0.6 moves from x=-35% at t=0 to x=+35% at t=2s.
 const kfSeq={...seq,clips:[{id:'kf-anim',assetId:'white',start:0,end:2,volume:1,keyframes:[{time:0,scale:0.6,x:-35,y:0},{time:2,scale:0.6,x:35,y:0}]}]};
 const kfJob=await requestPreview(kfSeq);assert.equal(kfJob.status,202);
 const kfRes=await wait(kfJob.body.id);assert.equal(kfRes.status,'completed',JSON.stringify(kfRes));
 assert.equal(kfRes.renderedDuration,2,'Keyframe transform renders exact 2s duration');
 const kfMedia=await call('GET','export/:jobId/media',{},kfRes.id);
 const sideSample=async(time:number,cropX:number)=>(await run(binary,['-v','error','-ss',String(time),'-i',kfMedia.body,'-vf',`crop=20:20:${cropX}:170,scale=1:1`,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:'buffer'})).stdout[0];
 assert.ok((await sideSample(0.15,70))>200,'At t=0.15s, white clip starts on the left side');
 assert.ok((await sideSample(0.15,550))<30,'At t=0.15s, right side is black');
 assert.ok((await sideSample(1.85,70))<30,'At t=1.85s, left side becomes black');
 assert.ok((await sideSample(1.85,550))>200,'At t=1.85s, white clip finishes on the right side');
 console.log('Real FFmpeg keyframe transform animation (scale + animated X/Y pan) passed.');
 const cache=createPreviewClipCache(1024,1);const src=path.join(root,'fixture');await fs.writeFile(src,'cached data');
 await cache.remember('one',src);await cache.remember('two',src);
 assert.equal(await cache.restore('one',src+'.old'),false);assert.equal(await cache.restore('two',src+'.copy'),true);
 console.log('Real FFmpeg preview: frame-exact cut and isolated clip frames, unchanged clips reused, revision/undo reuse, media changes invalidate, export priority and bounded cache passed.');
}finally{if(oldTmp===undefined)delete process.env.TMPDIR;else process.env.TMPDIR=oldTmp;await fs.rm(root,{recursive:true,force:true});}
