import {shootingBoards} from '../src/models/shootingReferences';
import {projectDimensions,previewDimensions} from '../src/models/projectFormat';
import {transparentPicture} from '../src/models/sequence';
import {frameFilter} from './frame-geometry';
import {geometryRecipe,needsGeometry} from '../src/models/geometry';
import {line} from '../src/models/motionData';
import {macVoices,renderSound} from './session-sound';
import {isLocalProviderRequest} from './service';
import {assertSelection,partType,renderCue,renderLibrarySample,v1Selection,type SamplePart} from './workshop-media';
import {openReviewedSound, openSoundWorkspace, readSoundWorkspace, type SoundDesktop} from './sound-handoff';
import {analyzeSoundCues, codexSoundPackage, cueContactSheet} from './sound-cues';
import {currentSoundSheet, makeSoundSheet, soundCameraInputs, soundProxy} from '../src/models/soundCues';
import {planSound,shotSequence,soundShotSequence} from '../src/models/soundPlan';
import {pictureLocation} from '../src/models/productionSession';
import {soundModels} from '../src/models/shootingModels';
import {compSequence,crossesTakeCut} from '../src/models/takeStack';
import {conformFilter} from '../src/models/timelineClock';
import {fpsFfmpegString,fpsRational} from '../src/models/timebase';
import {renderPreviewRanges,type RangeMetrics} from './preview-ranges';
import {previewStageKeys} from './preview-stages';
import {AUDIO_RATE,sceneEnd} from '../src/models/productionSession';
import {rangeInputs} from '../src/models/sessionPlayback';
import {planTimelineAudio,audioGain,radioArguments} from './timeline-audio';
import {tempoAndPitch} from './tempo';
import {liveMatch,matchSeamManual} from './live-match';
import {writeArchive} from './portable-zip';
import {createPortablePostArchive,renderPostDelivery,measureMix} from './post-delivery';
import {sequenceIdentity} from '../src/models/namedSequences';
import {storyPlayback,flattenHierarchy,renderCompoundInPlace,updateSequenceById} from '../src/models/storyHierarchy';
import {sessionAssetIds} from '../src/models/productionSession';
import type {Express} from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {hardwareEncode} from './desktop-encode';
import {randomUUID,createHash} from 'node:crypto';
import {execFile,spawn,type ChildProcess} from 'node:child_process';
import {promisify} from 'node:util';
import {studioAssetIds, type ProductionAsset, type ProductionLibrary, type ProductionStudio} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
import {createThumbnailer} from './thumbnails';
import {createPreviewClipCache} from './preview-cache';
import {createRenderedPreviewCache} from './rendered-preview-cache';
import {clipDuration,clipSpeed,clipSourceTime,isTrackAudible,overlayTrackIndex,sequenceDuration,sequenceLayout,timelineTotalDuration,videoTrackKey} from '../src/models/sequence';
import {activeAdjustmentsAt,clipColorFfmpegFilter,mergeClipColors} from '../src/models/colorPresets';
import {renderTitlePng} from './title-renderer';
import type {SequenceClip, TransformKeyframe} from '../src/models/assets';
import {previewRecipe,previewRecipeSignature,sequencePreviewProtocol,previewDurationMatches} from '../src/models/sequencePreview';
import {matchPreviousScale,matchSize} from './sequence-match';
import {hybridProvenance} from '../src/models/hybridStory';
const run = promisify(execFile);
type Dependencies = {
  soundDesktop?: SoundDesktop;
  soundStateDir?: string;
  providers?: {
    kieKey: () => string;
    openaiKey: () => string;
    elevenKey: () => string;
    hasSpendCap: () => boolean;
  };
  scratch?:string;
  cacheDir?:string;
  sharedLibraryDir?:string;
  projectId:(raw:unknown)=>string|null; libraryDir:(id:string)=>string; libraryUrl:(id:string,file:string)=>string;
  resolveFile:(url:string,id:string)=>string|null; lock:<T>(id:string,task:()=>Promise<T>)=>Promise<T>;
  reconcile:(id:string)=>Promise<ProductionLibrary>; write:(id:string,data:ProductionLibrary)=>Promise<void>;
};
type ExportJob = RangeMetrics & {guideCopy?:boolean;guideAudio?:boolean;includeOriginal?:boolean;scopedPicture?:boolean;material?:'compound'|'audio'|'video'|'first'|'last';playhead?:number;transitionRanges?:RangeMetrics;audioReused?:boolean;hardware?:boolean;encoder?:string;profile?: 'standard'|'high'|'prores-lt';id:string; projectId:string; status:'rendering'|'completed'|'failed'|'canceled'; progress:number; stage?:string; error?:string; url?:string; assetId?:string; previewKey?:string; previewProtocol?:number; recipeSignature?:string; renderedDuration?:number; nativePreviewUrl?:string; previewDir?:string; createdAt?:number; lastUsedAt?:number; previewBytes?:number; clipDurations?:number[]; baseReused?:boolean;pictureReused?:boolean;proxyHits?:number; proxyMisses?:number; controller:AbortController; activeChild?:ChildProcess; activeChildren?:Set<ChildProcess>;};
const publicJob = (job: ExportJob) => {
  const {controller:_c, previewDir:_p, activeChild:_a, activeChildren:_ac, ...rest} = job;
  return rest;
};
const killChildHard = (child?: ChildProcess) => {
  if (!child || child.killed || child.exitCode !== null) return;
  try { child.kill('SIGTERM'); } catch {}
  const killer = setTimeout(() => {
    if (child.exitCode === null) { try { child.kill('SIGKILL'); } catch {} }
  }, 600);
  killer.unref?.();
};
const killAllJobChildren = (job: ExportJob) => {
  killChildHard(job.activeChild);
  job.activeChild = undefined;
  if (job.activeChildren) {
    for (const child of job.activeChildren) killChildHard(child);
    job.activeChildren.clear();
  }
};
const cleanFfmpegError = (raw: string) => {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('frame=') && !l.startsWith('out_time'));
  return lines.slice(-2).join(' · ').slice(0, 220);
};
async function runPool<T>(
  items: T[],
  concurrency: number,
  signal: AbortSignal,
  worker: (item: T, index: number, poolSignal: AbortSignal) => Promise<void>,
  onAbort?: () => void,
) {
  if (!items.length) return;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const poolController = new AbortController();
  const forwardAbort = () => poolController.abort();
  if (signal.aborted) poolController.abort();
  else signal.addEventListener('abort', forwardAbort, { once: true });
  let nextIndex = 0;
  let firstError: unknown = null;
  const runWorker = async () => {
    while (true) {
      if (firstError || poolController.signal.aborted) return;
      const i = nextIndex++;
      if (i >= items.length) return;
      try {
        await worker(items[i], i, poolController.signal);
      } catch (err) {
        if (!firstError) {
          firstError = err;
          poolController.abort();
          onAbort?.();
        }
        return;
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: limit }, runWorker));
  } finally {
    signal.removeEventListener('abort', forwardAbort);
  }
  if (firstError) throw firstError;
}

export function installProductionExport(app:Express,d:Dependencies) {
  const useRanges=process.env.MEDIAKIE_FULL_PREVIEW!=='1';
  const inFlight=new Set<Promise<void>>();
  let shuttingDown=false;
  if(process.env.MEDIAKIE_DESKTOP==='1')app.locals.stopRenders=async()=>{
    shuttingDown=true;
    for(const job of jobs.values())if(job.status==='rendering'){
      job.controller.abort();
      killAllJobChildren(job);
    }
    await Promise.allSettled([...inFlight]);
    await Promise.allSettled([...jobs.values()].filter(job=>job.previewDir).map(job=>fs.rm(job.previewDir!,{recursive:true,force:true})));
  };
  const jobs = new Map<string,ExportJob>();
  app.locals.renderCount=()=>[...jobs.values()].filter(job=>job.status==='rendering').length;
  app.locals.renderingProject=(id:string)=>[...jobs.values()].some(job=>job.projectId===id&&job.status==='rendering');
  const proxyCache=createPreviewClipCache(512*1024*1024,200,d.cacheDir&&path.join(d.cacheDir,'clips'));
  const rangeCache=createPreviewClipCache(1024*1024*1024,4096,d.cacheDir&&path.join(d.cacheDir,'ranges'));
  const renderedCache=d.cacheDir?createRenderedPreviewCache(path.join(d.cacheDir,'timelines')):undefined;
  app.locals.resetPreviewCaches=()=>{proxyCache.reset();rangeCache.reset();};
  const attachPreview=(job:ExportJob)=>{
    job.url=`/api/projects/${job.projectId}/sequence/export/${job.id}/media`;
    if(d.scratch)job.nativePreviewUrl=`/desktop-preview/${path.basename(d.scratch)}/${path.basename(job.previewDir!)}/preview.mp4`;
    job.lastUsedAt=Date.now();job.status='completed';job.progress=100;job.stage='Ready';
  };
  const previewExtractors=new Map<string,ReturnType<typeof createThumbnailer>>();
  const matchCache=new Map<string,number>();
  const prunePreviews=async(protectedId?:string)=>{
    const completed=[...jobs.values()].filter(j=>j.previewKey&&j.status==='completed'&&j.previewDir)
      .sort((a,b)=>(a.lastUsedAt||a.createdAt||0)-(b.lastUsedAt||b.createdAt||0));
    let bytes=completed.reduce((sum,j)=>sum+(j.previewBytes||0),0),count=completed.length;
    for(const item of completed){
      if(item.id===protectedId)continue;
      if(count<=12&&bytes<=512*1024*1024&&(renderedCache||Date.now()-(item.lastUsedAt||item.createdAt||0)<=3600000))continue;
      if(jobs.get(item.id)!==item)continue;
      jobs.delete(item.id);previewExtractors.delete(item.id);count--;bytes-=item.previewBytes||0;
      await fs.rm(item.previewDir!,{recursive:true,force:true}).catch(()=>{});
    }
  };
  const binary = async (name:string) => process.env[`${name.toUpperCase()}_PATH`] || await fs.access(`/opt/homebrew/bin/${name}`).then(()=>`/opt/homebrew/bin/${name}`).catch(()=>name);
  const trustedFile = async (url:string,id:string,assetName?:string) => {
    const file=d.resolveFile(url,id);const stat=file&&await fs.lstat(file).catch(()=>null);
    const inProjectLib=Boolean(file && path.dirname(file)===d.libraryDir(id));
    const inSharedLib=Boolean(file && d.sharedLibraryDir && path.dirname(file)===d.sharedLibraryDir);
    if(!file || (!inProjectLib && !inSharedLib) || !stat?.isFile() || stat.isSymbolicLink()){
      const label=assetName?` "${assetName}"`:'';
      throw new Error(`Missing or unreadable media file${label} (${path.basename(url||'') || 'unknown'}). Consolidate or re-import the project media before exporting.`);
    }
    return file;
  };
  const snapshot = async (id:string,revision:unknown,temporary:string,sequence?:unknown,prepare?:(studio:ProductionStudio,fingerprints:Record<string,string>)=>boolean|Promise<boolean>,guideAudio=false) => d.lock(id,async()=>{
    const data=await d.reconcile(id);
    if(revision!==data.revision)throw Object.assign(new Error('Project changed. Reload before exporting.'),{status:409});
    const original=sequence===undefined?(data.studio&&shootingBoards(data.studio)):{...(data.studio||{brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[]}),sequence} as ProductionStudio;
    if(!original)throw new Error('Save a sequence first');
    validateStudio(original,data.assets);
    const studio={...original,sequence:sequence===undefined?storyPlayback(original,undefined,guideAudio?'radio':'final'):compSequence(original.sequence)};
    if(studio.sequence!==original.sequence)validateStudio(studio,data.assets);
    if(crossesTakeCut(studio.sequence))throw new Error('Shorten the transition or move the take cut out of the transition before rendering.');
    if(!studio.sequence.clips.length&&!studio.sequence.audio.length&&!(studio.sequence.overlays?.length)&&!(studio.sequence.titles?.length))throw new Error('Add clips before exporting');
    if(timelineTotalDuration(studio.sequence)>3600)throw new Error('Local export supports up to 60 minutes');
    const ids=[...new Set([...studio.sequence.clips,...studio.sequence.audio,...(studio.sequence.overlays||[])].map(c=>c.assetId))];
    const assets=data.assets.filter(a=>ids.includes(a.id));const files=new Map<string,string>();
    const fingerprints:Record<string,string>={};const sources=new Map<string,string>();
    for(const a of assets){const source=await trustedFile(a.url,id,a.name);const stat=await fs.stat(source);sources.set(a.id,source);fingerprints[a.id]=JSON.stringify([source,stat.size,stat.mtimeMs,stat.ctimeMs,a.kind]);}
    if(!prepare||await prepare(studio,fingerprints)){
      await runPool(assets.map((a,i)=>({a,i})), 8, new AbortController().signal, async ({a,i})=>{
        const source=sources.get(a.id)!;
        const target=path.join(temporary,`source-${i}${path.extname(source)}`);
        await fs.copyFile(source,target,fs.constants.COPYFILE_FICLONE);
        files.set(a.id,target);
      });
    }
    // A conformed original is a different asset from its preview. Preserve
    // the link at export start without copying unused preview media.
    const cameraOriginals=new Map<string,string>();
    for(const a of data.assets)if(a.cameraTake?.master)cameraOriginals.set(a.cameraTake.master.assetId,a.cameraTake.id);
    return {studio:structuredClone(studio),assets,files,fingerprints,cameraOriginals};
  });
  const route=(handler:(req:any,res:any,id:string)=>Promise<void>)=>async(req:any,res:any)=>{
    try{const id=d.projectId(req.params.projectId);if(!id)throw new Error('Invalid project');await handler(req,res,id);}
    catch(e:any){res.status(e.status||400).json({error:e.message||'Export failed',...(e.retryAfter?{retryAfter:e.retryAfter}:{})});}
  };
  app.post('/api/projects/:projectId/sequence/meters',route(async(req,res,id)=>{
    const scratch=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-meters-'));
    const abort=new AbortController();
    res.once?.('close',()=>abort.abort());
    try{
      const {sequence,revision,range}=req.body??{};
      const saved=await snapshot(id,revision,scratch,sequence);
      const result=await measureMix(saved.studio.sequence,saved.assets,saved.files,scratch,abort.signal,range);
      res.json(result);
    }finally{await fs.rm(scratch,{recursive:true,force:true});}
  }));
  // Bound reads by the visible source window. Never send decoded movie data
  // to WebKit just to draw its audio. Preserve peaks on either stereo channel.
  app.post('/api/projects/:projectId/sequence/waveform',route(async(req,res,id)=>{
    const {assetId,start,end}=req.body??{};
    if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>86400||end<=start||end-start>3600)
      throw Error('Invalid waveform window.');
    const abort=new AbortController();
    res.once?.('close',()=>abort.abort());
    const file=await d.lock(id,async()=>{
      const data=await d.reconcile(id);
      const a=data.assets.find(x=>x.id===assetId);
      if(!a||!['video','audio'].includes(a.kind))throw Error('Choose audio or video.');
      return trustedFile(a.url,id,a.name);
    });
    const step=Math.max(48,Math.ceil((end-start)*AUDIO_RATE/12000));
    const filter='aresample=48000,asetnsamples=n='+step+':p=0,astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=Peak_level,'+
      'ametadata=mode=print:key=lavfi.astats.Overall.Peak_level:file=-';
    const {stdout}=await run(await binary('ffmpeg'),['-nostdin','-v','error','-ss',String(start),'-t',String(end-start),
      '-protocol_whitelist','file,pipe','-i',file,'-map','0:a:0?','-vn','-af',filter,'-f','null','-'],
      {timeout:120000,signal:abort.signal,maxBuffer:3*1024*1024}).catch((error)=>{
        if(/does not contain any stream|no streams/i.test(error.stderr))return {stdout:''};
        throw error;
      });
    const peaks=Array.from(stdout.matchAll(/Peak_level=([-.0-9inf]+)/g),m=>Math.round(10000*10**(Number(m[1])/20))/10000);
    res.json({peaks,start,step:step/AUDIO_RATE});
  }));
  // Listen without committing or exporting a movie. Resolve only trusted
  // project media, never client paths. Nothing is added to the library here.
  app.post('/api/projects/:projectId/sequence/radio-play',route(async(req,res,id)=>{
    const {sequence,revision,from,to,monitor}=req.body??{};
    if(!sequence||!['radio','dialogue','final'].includes(monitor)||!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||
      from<0||to<=from||to>14400*AUDIO_RATE||to-from>1200*AUDIO_RATE)throw Error('Choose a range of up to 20 minutes.');
    const scratch=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-radio-'));
    const abort=new AbortController();
    res.once('close',()=>abort.abort());
    try {
      const {audio,files}=await d.lock(id,async()=>{
        const data=await d.reconcile(id);
        if(data.revision!==revision)throw Object.assign(Error('Project changed. Refresh before listening.'),{status:409});
        const studio={brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],sequence};
        validateStudio(studio,data.assets);
        if(to>sceneEnd(sequence))throw Error('Range extends beyond the scene.');
        const audio=rangeInputs(sequence,{from,to},monitor);
        if(!audio.length)throw Error('No audible audio in the chosen range.');
        validateStudio({...studio,sequence:{...sequence,clips:[],overlays:[],audio}},data.assets);
        const files=new Map<string,string>();
        for(const assetId of new Set(audio.map(a=>a.assetId))){
          const asset=data.assets.find(a=>a.id===assetId)!;
          const source=await trustedFile(asset.url,id,asset.name);
          const target=path.join(scratch,'audio-'+files.size+path.extname(source));
          await fs.copyFile(source,target,fs.constants.COPYFILE_FICLONE);
          files.set(assetId,target);
        }
        return {audio,files};
      });
      const wav=path.join(scratch,'monitor.wav');
      await run(await binary('ffmpeg'),radioArguments(audio,files,{from,to},wav,sequence),{signal:abort.signal,timeout:120000});
      res.set('Cache-Control','no-store').type('audio/wav').send(await fs.readFile(wav));
    } finally {await fs.rm(scratch,{recursive:true,force:true});}
  }));
  if(process.env.MEDIAKIE_DESKTOP==='1')app.post('/api/projects/:projectId/sequence/live-match',route(async(req,res,id)=>{
    const {sequence,revision,scale}=req.body;
    if(!sequence||sequence.clips?.length!==2||!Number.isFinite(scale)||Math.abs(scale-1)>.016)throw Error('Invalid match input');
    const {studio,assets}=await snapshot(id,revision,'',sequence,()=>false);
    const [a,b]=studio.sequence.clips;
    const files=await Promise.all([a,b].map(c=>trustedFile(assets.find(asset=>asset.id===c.assetId&&asset.kind==='video')?.url||'',id)));
    if(res.destroyed)return;
    const control=new AbortController();
    res.once('close',()=>control.abort());
    const value=await liveMatch(await binary('ffmpeg'),sequence.ratio,sequence.fps,a,b,files,scale,control.signal);
    res.json({scale:value});
  }));
  app.post('/api/projects/:projectId/sequence/match-seam',route(async(req,res,id)=>{
    const {sequence,revision}=req.body;
    if(!sequence||sequence.clips?.length!==2)throw Error('Two clips are required to match seam');
    const {studio,assets}=await snapshot(id,revision,'',sequence,()=>false);
    const [a,b]=studio.sequence.clips;
    const files=await Promise.all([a,b].map(c=>trustedFile(assets.find(asset=>asset.id===c.assetId&&asset.kind==='video')?.url||'',id)));
    if(res.destroyed)return;
    const control=new AbortController();
    res.once('close',()=>control.abort());
    const result=await matchSeamManual(await binary('ffmpeg'),sequence.ratio,sequence.fps,a,b,files,control.signal);
    res.json(result);
  }));
  const render = async (job:ExportJob,saved:Awaited<ReturnType<typeof snapshot>>,temporary:string) => {
    const {studio,assets,files,fingerprints}=saved;const q=studio.sequence;const videoDuration=sequenceDuration(q.clips,q.fps);const total=timelineTotalDuration(q);
    const size=d.scratch&&process.platform==='darwin'?720:360;
    const {width,height}=job.previewKey?previewDimensions(q.ratio,size):projectDimensions(q);
    const even=(n:number)=>Math.round(n/2)*2;
    const ffmpeg=await binary('ffmpeg');const ffprobe=await binary('ffprobe');const options={signal:job.controller.signal,timeout:30*60*1000,maxBuffer:2*1024*1024};
    let scriptNumber=0;
    // A long easing graph must not run into the OS argument size limit.
    const runFfmpeg=async(args:string[],track?:Parameters<typeof launchFfmpeg>[1])=>{
      for(let i=0;i<args.length-1;i++){
        if(['-vf','-af','-filter_complex'].includes(args[i])&&args[i+1].length>16000){
          const name=path.join(temporary,'graph-'+(++scriptNumber)+'.txt');
          await fs.writeFile(name,args[i+1]);
          args[i]='-/'+args[i].slice(1);
          args[++i]=name;
        }
      }
      return launchFfmpeg(args,track);
    };
    const launchFfmpeg = (args: string[], track?: { start: number; end: number; durationSec: number; stage?: string; watchAudio?:boolean; onFraction?: (frac: number) => void }) => new Promise<void>((resolve, reject) => {
      if (job.controller.signal.aborted) { reject(new Error('Render canceled')); return; }
      if (track?.stage && !track.onFraction) job.stage = track.stage;
      const finalArgs = track && track.durationSec > 0
        ? ['-progress', 'pipe:1', '-nostats', ...args]
        : args;
      const child = spawn(ffmpeg, finalArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
      // Throttle only background previews so explicit user exports get full Apple Silicon Performance cores.
      if(process.env.MEDIAKIE_DESKTOP==='1'&&job.previewKey&&child.pid){
        try{os.setPriority(child.pid,os.constants.priority.PRIORITY_BELOW_NORMAL);}catch{/* Process already exited or priority unavailable. */}
      }
      if (!job.activeChildren) job.activeChildren = new Set();
      job.activeChildren.add(child);
      job.activeChild = child;
      let stderrTail = '';
      let stdoutBuf = '';
      const onAbort = () => { killChildHard(child); };
      job.controller.signal.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(() => { killChildHard(child); }, 30 * 60 * 1000);
      timer.unref?.();
      let lastTime=-1,lastFrame=-1,stalled=false;
      const stallMs = track?.watchAudio
        ? (job.previewKey ? 45000 : 180000)
        : track && track.durationSec > 0
          ? (job.previewKey ? 45000 : 90000)
          : 0;
      const watchdog = stallMs > 0
        ? setTimeout(()=>{ stalled=true; killChildHard(child); }, stallMs)
        : undefined;
      watchdog?.unref();
      child.stdout?.on('data', (chunk: Buffer) => {
        if (!track || track.durationSec <= 0) return;
        stdoutBuf += chunk.toString('utf8');
        const lines = stdoutBuf.split('\n');
        stdoutBuf = lines.pop() || '';
        for (const line of lines) {
          if (line.startsWith('out_time_us=')) {
            const us = Number(line.slice(12).trim());
            if (Number.isFinite(us) && us >= 0) {
              if(us>lastTime){lastTime=us;watchdog?.refresh();}
              const frac = Math.max(0, Math.min(1, (us / 1_000_000) / track.durationSec));
              if (track.onFraction) {
                track.onFraction(frac);
              } else {
                job.progress = Math.max(job.progress, Math.round(track.start + (track.end - track.start) * frac));
              }
            }
          } else if (line.startsWith('frame=')) {
            const frameNum = Number(line.slice(6).trim());
            if (Number.isFinite(frameNum) && frameNum > lastFrame) {
              lastFrame = frameNum;
              watchdog?.refresh();
            }
          }
        }
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-1600);
      });
      child.on('error', (err) => {
        clearTimeout(timer);clearTimeout(watchdog);
        job.controller.signal.removeEventListener('abort', onAbort);
        job.activeChildren?.delete(child);
        if (job.activeChild === child) job.activeChild = undefined;
        reject(err);
      });
      child.on('close', (code, signal) => {
        clearTimeout(timer);clearTimeout(watchdog);
        job.controller.signal.removeEventListener('abort', onAbort);
        job.activeChildren?.delete(child);
        if (job.activeChild === child) job.activeChild = undefined;
        if (job.controller.signal.aborted) { reject(new Error('Render canceled')); return; }
        if(stalled){
          const stallCode = track?.watchAudio ? 'AUDIO_STALL' : 'RENDER_STALL';
          const detail = cleanFfmpegError(stderrTail);
          reject(Object.assign(Error(`${track?.stage || 'FFmpeg render'}${detail ? ' (' + detail + ')' : ''}`),{code:stallCode}));
          return;
        }
        if (code === 0) resolve();
        else reject(new Error(cleanFfmpegError(stderrTail) || `FFmpeg exited with code ${code ?? signal}`));
      });
    });
    const prores=job.profile==='prores-lt', high=job.profile==='high';
    const ext=prores?'mov':'mp4', audioCodec=prores?'pcm_s24le':'aac';
    // AAC priming and padding accumulate when independently encoded clips
    // are stream-copied together. Keep lossless audio through every cut and
    // encode delivery audio once, after the last concat or mix.
    const segmentAudio=prores?audioCodec:'alac';
    const hasOverlaysPass=(q.overlays||[]).some(ov=>ov.offset<total+1e-6);
    const hasTitlesPass=(q.titles||[]).some(t=>t.offset<total+1e-6);
    const layout=sequenceLayout(q.clips,q.fps);
    const hasTransitions=layout.some((item,i)=>i>0&&item.transitionInDuration>0);
    // Use fast near-lossless intermediate encoding when later compositing passes will re-encode the video.
    const v1IsFinalVideo=!hasTransitions&&!hasOverlaysPass&&!hasTitlesPass;
    const accelerated=job.hardware?await hardwareEncode(ffmpeg,even(width),even(height),high,job.controller.signal,job.profile||'standard'):null;
    if(job.hardware){
      job.encoder=accelerated?accelerated.label:(prores?'CPU ProRes (fallback)':'CPU libx264 (fallback)');
    }else if(!job.previewKey&&!job.encoder){
      job.encoder=prores?'CPU ProRes':'CPU libx264';
    }
    const pixFmt=prores?'yuv422p10le':'yuv420p';
    const alphaPixFmt=prores?'yuva444p10le':'yuva420p';
    let videoStageDone=false;
    const hwDecodeInputArgs = accelerated?.inputArgs ?? [];
    const intermediateVideoEncode=prores
      ?(accelerated?.outputArgs ?? ['-c:v','prores_ks','-profile:v','lt','-pix_fmt','yuv422p10le'])
      :(accelerated?.outputArgs ?? ['-c:v','libx264','-preset','ultrafast','-crf',job.previewKey?'26':high?'14':'18','-pix_fmt','yuv420p']);
    const intermediateEncode=[...intermediateVideoEncode,'-c:a',segmentAudio,'-ar','48000','-ac','2'];
    let verifying=false;
    const finalVideoEncode=accelerated?.outputArgs??(prores
      ?['-c:v','prores_ks','-profile:v','lt','-pix_fmt','yuv422p10le']
      :['-c:v','libx264','-preset',job.previewKey?'ultrafast':high?'fast':'veryfast','-crf',job.previewKey?'26':high?'16':'20','-pix_fmt','yuv420p']);
    const finalEncode=[...finalVideoEncode,'-c:a',segmentAudio,'-ar','48000','-ac','2'];
    const encode=v1IsFinalVideo?finalEncode:intermediateEncode;
    const canvas=(w:number,h:number)=>`scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
    const canvasAlpha=(w:number,h:number)=>`format=rgba,scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black@0,setsar=1`;
    const zoom=(scale:number,w:number,h:number)=>scale===1?'':`,scale=${even(w*scale)}:${even(h*scale)},pad=${Math.max(w,even(w*scale))}:${Math.max(h,even(h*scale))}:(ow-iw)/2:(oh-ih)/2,crop=${w}:${h}`;
    const zoomAlpha=(scale:number,w:number,h:number)=>scale===1?'':`,scale=${even(w*scale)}:${even(h*scale)},pad=${Math.max(w,even(w*scale))}:${Math.max(h,even(h*scale))}:(ow-iw)/2:(oh-ih)/2:color=black@0,crop=${w}:${h}`;
    const transformFilter=(clip:SequenceClip,autoScale:number,w:number,h:number,alpha=false)=>{
      const totalScale=Math.max(0.25,Math.min(3,(clip.scale??1)*autoScale));
      const panX=clip.x??0, panY=clip.y??0;
      if(totalScale===1&&panX===0&&panY===0)return '';
      if(panX===0&&panY===0)return alpha?zoomAlpha(totalScale,w,h):zoom(totalScale,w,h);
      const sw=even(Math.max(2,Math.round(w*totalScale))), sh=even(Math.max(2,Math.round(h*totalScale)));
      const padW=sw+2*w, padH=sh+2*h;
      const cropX=Math.max(0,Math.min(sw+w,Math.round(w+(sw-w)/2-(panX/100)*w)));
      const cropY=Math.max(0,Math.min(sh+h,Math.round(h+(sh-h)/2-(panY/100)*h)));
      return `,scale=${sw}:${sh},pad=${padW}:${padH}:${w}:${h}:${alpha?'color=black@0':'black'},crop=${w}:${h}:${cropX}:${cropY}`;
    };
    const flips=(clip:SequenceClip)=>[clip.flipX?'hflip':'',clip.flipY?'vflip':''].filter(Boolean).map(f=>','+f).join('');
    const motionFilter=(clip:SequenceClip,dur:number,w:number,h:number,fps:number)=>{
      const m=clip.motion;if(!m||m==='none')return '';
      if(m==='zoom-in'||m==='zoom-out'){
        const frames=Math.max(2,Math.round(dur*fps));
        const expr=m==='zoom-in'?`min(1.18,1+0.18*in/${frames})`:`max(1,1.18-0.18*in/${frames})`;
        return `,scale=${even(w*2)}:${even(h*2)},zoompan=z='${expr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${w}x${h}:fps=${fpsFfmpegString(fps)}`;
      }
      const xExpr=m==='pan-left'?`(iw-ow)*(1-min(1,t/${Math.max(0.1,dur)}))`:`(iw-ow)*min(1,t/${Math.max(0.1,dur)})`;
      return `,scale=${even(Math.round(w*1.16))}:${even(Math.round(h*1.16))},crop=${w}:${h}:x='${xExpr}':y='(ih-oh)/2'`;
    };
    const frame=async(index:number,tail:boolean,scale=1)=>{
      const clip=q.clips[index], file=files.get(clip.assetId)!;
      const time=tail?clipSourceTime(clip,clipDuration(clip,q.fps)-1/q.fps,q.fps):clip.start;
      const {width:w,height:h}=previewDimensions(q.ratio,720);
      const filter=canvas(w,h)+flips(clip)+zoom(scale,w,h)+`,scale=${matchSize}:${matchSize},format=gray`;
      return (await run(ffmpeg,['-v','error','-ss',String(time),'-protocol_whitelist','file,pipe','-i',file,'-map','0:v:0','-frames:v','1','-vf',filter,'-f','rawvideo','pipe:1'],{...options,encoding:'buffer',timeout:15000})).stdout;
    };
    const v1Audible=isTrackAudible('V1',q.trackStates);
    const scales:number[]=[];
    let previousScale=1;
    const probeHasAudioCache = new Map<string, Promise<boolean>>();
    const hasAudioStream = (assetId: string, file: string, kind: string) => {
      if (kind !== 'video') return Promise.resolve(false);
      let cachedProbe = probeHasAudioCache.get(assetId);
      if (!cachedProbe) {
        cachedProbe = run(ffprobe,['-v','error','-protocol_whitelist','file,pipe','-show_streams','-of','json',file],options)
          .then(({stdout}) => Boolean(JSON.parse(stdout).streams?.some((s:any)=>s.codec_type==='audio')));
        probeHasAudioCache.set(assetId, cachedProbe);
      }
      return cachedProbe;
    };
    const clipConcurrency = job.previewKey ? 1 : Math.min(4, Math.max(2, Math.floor(os.cpus().length / 2)));
    try{
      // Step 1: Precompute auto-match scales sequentially (fast 192x192 grayscale seam checks)
      for(const [i,c] of q.clips.entries()) {
        if(job.controller.signal.aborted)throw new Error('Render canceled');
        const asset=assets.find(a=>a.id===c.assetId)!;
        let scale=1;
        const contiguousWithPrev=i>0&&Math.abs(layout[i].offset-(layout[i-1].offset+layout[i-1].duration)+layout[i].transitionInDuration)<1/q.fps;
        if(contiguousWithPrev&&!c.disabled&&!q.clips[i-1].disabled&&!q.clips[i-1].gapBridge&&c.matchPrevious!==false&&asset.kind==='video'&&assets.find(a=>a.id===q.clips[i-1].assetId)?.kind==='video'&&q.clips[i-1].assetId!==c.assetId){
          const prev=q.clips[i-1];
          const matchKey=job.previewKey?JSON.stringify([fingerprints[prev.assetId],prev.start,prev.end,prev.speed,prev.flipX,prev.flipY,previousScale,fingerprints[c.assetId],c.start,c.flipX,c.flipY,q.fps,width,height]):undefined;
          if(matchKey&&matchCache.has(matchKey))scale=matchCache.get(matchKey)!;
          else try{
            scale=matchPreviousScale(await frame(i-1,true,previousScale),await frame(i,false));
            if(matchKey){matchCache.set(matchKey,scale);if(matchCache.size>1000)matchCache.delete(matchCache.keys().next().value!);}
          }catch(error){if(job.controller.signal.aborted)throw error;}
        }
        scales.push(scale);
        previousScale=scale;
      }

      // Step 2: Encode V1 clips (parallel workers for fast desktop exports, serial for background preview)
      const clipFracs = new Array<number>(q.clips.length).fill(0);
      const clipWeights = q.clips.map(c => Math.max(0.25, clipDuration(c, q.fps)));
      const totalClipWeight = clipWeights.reduce((a, b) => a + b, 0) || 1;
      let completedClips = 0;
      const updateV1Progress = () => {
        let doneWeight = 0;
        for (let k = 0; k < clipFracs.length; k++) doneWeight += clipFracs[k] * clipWeights[k];
        job.progress = Math.max(job.progress, Math.min(50, Math.round((doneWeight / totalClipWeight) * 50)));
        if (q.clips.length) {
          const modeHint = !job.previewKey && clipConcurrency > 1 ? ` · ${clipConcurrency}× parallel` : '';
          job.stage = `Rendering V1 clips (${completedClips}/${q.clips.length}${modeHint})…`;
        }
      };
      job.stage=q.clips.length?`Rendering V1 clips (0/${q.clips.length}${!job.previewKey&&clipConcurrency>1?` · ${clipConcurrency}× parallel`:''})…`:'Preparing timeline…';

      const makeGapSegment=async(name:string,dSec:number)=>{
        const safeDur=Math.max(1/q.fps,dSec);
        const gapFile=path.join(temporary,`${name}.${ext}`);
        await runFfmpeg(['-y','-v','error','-nostdin','-f','lavfi','-i',`color=c=black:s=${even(width)}x${even(height)}:r=${fpsFfmpegString(q.fps)}:d=${safeDur}`,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t',String(safeDur),...encode,gapFile]);
        return {file:gapFile,entry:`file '${name}.${ext}'\nduration ${safeDur}`};
      };
      await runPool(q.clips.map((c,i)=>({c,i})), clipConcurrency, job.controller.signal, async ({c,i}) => {
        if(job.controller.signal.aborted)throw new Error('Render canceled');
        const asset=assets.find(a=>a.id===c.assetId)!;const file=files.get(c.assetId)!;const duration=clipDuration(c,q.fps),sourceDuration=c.end-c.start,speed=clipSpeed(c);
        const scale=scales[i]??1;
        const strip=q.trackStates?.V1;
        const effectiveVolume=!v1Audible||c.muted?0:c.volumeKeys?.length?1:c.volume;
        const fi=Math.min(duration,Math.max(0,c.fadeIn??0)), fo=Math.min(duration,Math.max(0,c.fadeOut??0));
        const midTime=(layout[i]?.offset??0)+duration/2;
        const colorFilter=clipColorFfmpegFilter(mergeClipColors(c.color,activeAdjustmentsAt(q.adjustments,midTime)));
        if(c.disabled){
          await makeGapSegment('clip-'+i,duration);
          clipFracs[i]=1;completedClips++;updateV1Progress();
          return;
        }
        const clipFile=path.join(temporary,`clip-${i}.${ext}`);
        const key=job.previewKey?createHash('sha256').update(JSON.stringify([speed>2?'proxy-v9':'proxy-v8',fingerprints[c.assetId],c.start,c.end,...(c.takePart?[duration]:[]),effectiveVolume,c.clipGainDb??0,c.submix,strip?.fader??1,strip?.pan??0,...(c.volumeKeys||c.panKeys?[c.volumeKeys,c.panKeys]:[]),c.audioPan??0,c.pitchSemitones??0,speed,!!c.flipX,!!c.flipY,c.scale??1,c.x??0,c.y??0,fi,fo,colorFilter,c.motion||'none',c.keyframes||null,geometryRecipe(c),"affine-v1",scale,width,height,q.fps])).digest('hex'):undefined;
        if(key&&await proxyCache.restore(key,clipFile)){
          job.proxyHits=(job.proxyHits||0)+1;
          clipFracs[i]=1;completedClips++;updateV1Progress();
          return;
        }
        if(key)job.proxyMisses=(job.proxyMisses||0)+1;
        const audio=await hasAudioStream(c.assetId,file,asset.kind);
        const vFades=transparentPicture(c)?',drawbox=color=black:t=fill':(fi>0?`,fade=t=in:st=0:d=${fi}`:'')+(fo>0?`,fade=t=out:st=${Math.max(0,duration-fo)}:d=${fo}`:'');
        const aFades=audio&&effectiveVolume>0?(fi>0?`afade=t=in:st=0:d=${fi},`:'')+(fo>0?`afade=t=out:st=${Math.max(0,duration-fo)}:d=${fo},`:''):'';
        const hasKf=Boolean(c.keyframes?.length)||needsGeometry(c);
        const vTransform=hasKf?'':transformFilter(c,scale,even(width),even(height));
        const vMotion=hasKf?frameFilter(c,even(width),even(height),q.fps,false,scale):motionFilter(c,duration,even(width),even(height),q.fps);
        const args=['-y','-v','error','-nostdin', ...(job.previewKey?['-threads','2','-filter_threads','2']:[]), ...(asset.kind==='video'?hwDecodeInputArgs:[]), ...(asset.kind==='image'?['-loop','1']:['-ss',String(c.start)]),'-t',String(sourceDuration),'-protocol_whitelist','file,pipe','-i',file];
        if(!audio)args.push('-f','lavfi','-i','anullsrc=r=48000:cl=stereo');
        args.push('-t',String(duration),'-vf',`trim=duration=${sourceDuration},`+canvas(even(width),even(height))+(hasKf?'':flips(c))+vTransform+`,${conformFilter(q.fps,speed)}`+vMotion+colorFilter+vFades, '-af',`${audio?'atrim=duration='+sourceDuration+',asetpts=PTS-STARTPTS,'+tempoAndPitch(speed,c.pitchSemitones??0)+aFades:''}${audioGain(c,effectiveVolume,strip)},apad`, '-map','0:v:0','-map',audio?'0:a:0':'1:a:0',...encode,...(job.previewKey?['-threads','2']:[]),clipFile);
        await runFfmpeg(args,{
          start:0,end:50,durationSec:duration,
          stage:`Clip ${i+1}/${q.clips.length} (${asset.name})`,
          onFraction:(frac)=>{ clipFracs[i]=frac; updateV1Progress(); },
        });
        if(key&&!job.controller.signal.aborted)await proxyCache.remember(key,clipFile).catch(()=>{});
        clipFracs[i]=1;completedClips++;updateV1Progress();
      }, () => killAllJobChildren(job));
      // The joined V1 intermediate is opaque. Where a lower video is visible,
      // composite that shot once as RGBA above B1, keeping its audio on V1.
      const beds=(q.overlays??[]).filter(o=>overlayTrackIndex(o)<0&&!o.disabled);
      // A dissolve can connect several clips. Keep the entire chain on the
      // same surface so that the opaque joined pass cannot cover the bed at a cut.
      const alphaBase:NonNullable<typeof q.overlays>=[];
      for(let first=0;beds.length&&first<layout.length;){
        let end=first+1;
        while(end<layout.length&&layout[end].transitionInDuration>0)end++;
        const group=layout.slice(first,end);
        if(group.every(item=>!item.transitionInDuration||item.clip.transitionIn?.type==='crossfade')&&
          group.some(({clip,offset,duration})=>!clip.disabled&&!transparentPicture(clip)&&
            (needsGeometry(clip)||clip.keyframes?.length||clip.x||clip.y||(clip.scale??1)<1||clip.fadeIn||clip.fadeOut)&&
            beds.some(o=>o.offset<offset+duration&&o.offset+clipDuration(o,q.fps)>offset))){
          group.forEach(({clip,offset,transitionInDuration},j)=>{
            if(!clip.disabled&&!transparentPicture(clip))alphaBase.push({...clip,offset,track:0,muted:true,
              transitionIn:transitionInDuration?{type:'crossfade',duration:transitionInDuration}:undefined,
              scale:clip.keyframes?.length?clip.scale:(clip.scale??1)*(scales[first+j]??1)});
          });
        }
        first=end;
      }
      const alphaIds=new Set(alphaBase.map(c=>c.id));
      const composite=alphaIds.size?{...q,clips:q.clips.map(c=>alphaIds.has(c.id)?{...c,disabled:true}:c),
        overlays:[...alphaBase,...(q.overlays??[])]}:q;
      const stages=job.previewKey&&useRanges?previewStageKeys(job.projectId,q,fingerprints,size,scales):undefined;
      const renderRanges=async(joined?:string,overlayFiles:string[]=[])=>{
        try{
          return await renderPreviewRanges({
            q:joined?composite: {...q,overlays:[],titles:[],audio:[]},inputs:fingerprints,scales,width:even(width),height:even(height),dir:temporary,
            joined,overlayFiles,encode:finalVideoEncode,run:runFfmpeg,cache:rangeCache,
            signal:job.controller.signal,playhead:job.playhead??0,metrics:!joined&&(hasTitlesPass||hasOverlaysPass)?(job.transitionRanges={}):job,started:job.createdAt!,
            progress:fraction=>{
              job.stage='Rendering preview ranges…';
              job.progress=Math.max(job.progress,joined?72+Math.floor(fraction*17):50+Math.floor(fraction*6));
            },
            verify:async(file,frames)=>{
              const result=await run(ffprobe,['-v','error','-select_streams','v:0','-show_entries','stream=nb_frames,duration','-of','json',file],options);
              const stream=JSON.parse(result.stdout).streams?.[0];
              if(Number(stream?.nb_frames)!==frames||!Number.isFinite(Number(stream.duration))||Math.abs(Number(stream.duration)-frames/q.fps)>0.001)
                throw Error('Range assembly does not match timeline');
            },
          });
        }catch(error){
          if(job.controller.signal.aborted)throw error;
          job.rangeFallback='Using full picture render';
          console.warn('Preview range fallback',error);
        }
      };
      const joined=path.join(temporary,`joined.${ext}`);
      job.baseReused=!!stages&&await proxyCache.restore(stages.joined,joined);
      if(!job.baseReused){
        const tailGapDuration=Math.max(0,total-videoDuration);
        let tailGapEntry='';
        if(tailGapDuration>0.5/q.fps||!layout.length){
          tailGapEntry=(await makeGapSegment('gap-tail',tailGapDuration)).entry;
        }
        const transEncode=(!hasOverlaysPass&&!hasTitlesPass)?finalEncode:intermediateEncode;
        if(hasTransitions){
          // Build ordered segments (clips + any internal/leading gaps)
          const segFiles:{file:string;transitionInDuration:number;transitionType:string;offset:number}[]=[];
          let cursor=0;
          for(let i=0;i<layout.length;i++){
            const item=layout[i];
            const gapBefore=item.offset-cursor;
            if(gapBefore>0.5/q.fps){
              const g=await makeGapSegment(`gap-in-${i}`,gapBefore);
              segFiles.push({file:g.file,transitionInDuration:0,transitionType:'crossfade',offset:cursor});
              cursor+=gapBefore;
            }
            segFiles.push({
              file:path.join(temporary,`clip-${i}.${ext}`),
              transitionInDuration:item.transitionInDuration,
              transitionType:item.clip.transitionIn?.type||'crossfade',
              offset:item.offset,
            });
            cursor=item.offset+item.duration;
          }
          const transitionPicture=stages?await renderRanges():undefined;
          const tArgs=['-y','-v','error','-nostdin'];
          for(const seg of segFiles)tArgs.push('-i',seg.file);
          const tFilters:string[]=[];
          for(let i=0;i<segFiles.length;i++){
            if(!transitionPicture)tFilters.push(`[${i}:v]settb=AVTB,fps=${fpsFfmpegString(q.fps)},format=${pixFmt}[vi${i}]`);
            tFilters.push(`[${i}:a]asetpts=PTS-STARTPTS[ai${i}]`);
          }
          let vCur='vi0', aCur='ai0';
          for(let i=1;i<segFiles.length;i++){
            const td=segFiles[i].transitionInDuration;
            const vNext=i===segFiles.length-1?'vout':`vx${i}`;
            const aNext=i===segFiles.length-1?'aout':`ax${i}`;
            if(td>0){
              const xfName=segFiles[i].transitionType==='crossfade'?'fade':segFiles[i].transitionType==='zoomblur'?'zoomin':segFiles[i].transitionType;
              if(!transitionPicture)tFilters.push(`[${vCur}][vi${i}]xfade=transition=${xfName}:duration=${td}:offset=${segFiles[i].offset}[${vNext}]`);
              tFilters.push(`[${aCur}][ai${i}]acrossfade=d=${td}:c1=tri:c2=tri[${aNext}]`);
            }else{
              if(!transitionPicture)tFilters.push(`[${vCur}][vi${i}]concat=n=2:v=1:a=0,fps=${fpsFfmpegString(q.fps)}[${vNext}]`);
              tFilters.push(`[${aCur}][ai${i}]concat=n=2:v=0:a=1[${aNext}]`);
            }
            vCur=vNext;aCur=aNext;
          }
          const v1Out=tailGapEntry?path.join(temporary,`v1-trans.${ext}`):joined;
          if(transitionPicture)tArgs.push('-i',transitionPicture);
          const codecs=transitionPicture?['-c:v','copy',...transEncode.slice(transEncode.indexOf('-c:a'))]:transEncode;
          tArgs.push('-filter_complex',tFilters.join(';'),'-map',transitionPicture?`${segFiles.length}:v`:'[vout]','-map','[aout]',...codecs,v1Out);
          await runFfmpeg(tArgs,{start:50,end:58,durationSec:videoDuration,stage:'Rendering V1 transitions…'});
          if(tailGapEntry){
            await fs.writeFile(path.join(temporary,'concat.txt'),`file 'v1-trans.${ext}'\nduration ${videoDuration}\n${tailGapEntry}`);
            await runFfmpeg(['-y','-v','error','-nostdin','-f','concat','-safe','1','-i',path.join(temporary,'concat.txt'),'-c','copy',joined]);
          }
        }else{
          job.stage='Joining V1 clips…';
          const concatEntries:string[]=[];
          let cursor=0;
          for(let i=0;i<layout.length;i++){
            const item=layout[i];
            const gapBefore=item.offset-cursor;
            if(gapBefore>0.5/q.fps){
              concatEntries.push((await makeGapSegment(`gap-in-${i}`,gapBefore)).entry);
            }
            concatEntries.push(`file 'clip-${i}.${ext}'\nduration ${item.duration}`);
            cursor=item.offset+item.duration;
          }
          if(tailGapEntry)concatEntries.push(tailGapEntry);
          await fs.writeFile(path.join(temporary,'concat.txt'),concatEntries.join('\n'));
          await runFfmpeg(['-y','-v','error','-nostdin','-f','concat','-safe','1','-i',path.join(temporary,'concat.txt'),'-c','copy',joined]);
        }
        if(stages&&!job.controller.signal.aborted)await proxyCache.remember(stages.joined,joined).catch(()=>{});
      }
      job.progress=Math.max(job.progress,58);
      // Normalize the video stream independently before combining it with audio.
      const videoOnly=path.join(temporary,`video-only.${ext}`);
      job.pictureReused=!!stages&&(hasOverlaysPass||hasTitlesPass)&&await proxyCache.restore(stages.composite,videoOnly);
      if(!job.pictureReused)await runFfmpeg(['-y','-v','error','-nostdin','-i',joined,'-map','0:v:0','-c:v','copy',videoOnly]);
      // Multi-track Video Overlays (V2..V32 above V1) & Underlays (B1..B2 below V1)
      const overlays=(composite.overlays||[]).filter(ov=>ov.offset<total+1e-6).sort((a,b)=>overlayTrackIndex(a)-overlayTrackIndex(b));
      const overlayAudioTracks:{file:string;offset:number;volume:number;fadeIn:number;fadeOut:number;span:number}[]=[];
      const vEncode=hasTitlesPass?intermediateEncode.slice(0,intermediateEncode.indexOf('-c:a')):finalVideoEncode;
      let compositedVideo=videoOnly;
      const ovFiles:string[]=[];
      const ovHasAlpha:boolean[]=[];
      if(overlays.length){
        const ovFilesByIndex = new Array<string>(overlays.length);
        const ovHasAlphaByIndex = new Array<boolean>(overlays.length).fill(false);
        const ovAudioByIndex = new Array<{file:string;offset:number;volume:number;fadeIn:number;fadeOut:number;span:number}|undefined>(overlays.length);
        const ovFracs = new Array<number>(overlays.length).fill(0);
        let ovDone = 0;
        const updateOvProgress = () => {
          const avg = ovFracs.reduce((a, b) => a + b, 0) / overlays.length;
          job.progress = Math.max(job.progress, 58 + Math.round(avg * 14));
          job.stage = `Rendering video layers (${ovDone}/${overlays.length})…`;
        };
        const outW=even(width), outH=even(height);
        const alphaIntermediateEncode=['-c:v','utvideo','-pix_fmt','rgba','-c:a','pcm_s16le','-ar','48000','-ac','2'];
        await runPool(overlays.map((ov,oi)=>({ov,oi})), clipConcurrency, job.controller.signal, async ({ov,oi}) => {
          if(job.controller.signal.aborted)throw new Error('Render canceled');
          const asset=assets.find(a=>a.id===ov.assetId)!, file=files.get(ov.assetId)!;
          const ovDur=clipDuration(ov,q.fps), sourceDuration=ov.end-ov.start, speed=clipSpeed(ov);
          const strip=q.trackStates?.[videoTrackKey(overlayTrackIndex(ov))];
          const ovTrackAudible=isTrackAudible(videoTrackKey(overlayTrackIndex(ov)),q.trackStates);
          const effectiveVolume=!ovTrackAudible||ov.muted?0:ov.volumeKeys?.length?1:ov.volume;
          const fi=Math.min(ovDur,Math.max(0,ov.fadeIn??0)), fo=Math.min(ovDur,Math.max(0,ov.fadeOut??0));
          const ovColorFilter=clipColorFfmpegFilter(mergeClipColors(ov.color,activeAdjustmentsAt(q.adjustments,ov.offset+ovDur/2)));
          // zoompan loses alpha. Use the alpha-aware frame transform even
          // when a Motion layer has a simple camera preset and no custom keys.
          const hasOvKf=Boolean(ov.keyframes?.length)||needsGeometry(ov)||
            Boolean(ov.motionSource&&ov.motion&&ov.motion!=='none');
          const assetW=asset.metadata?.width, assetH=asset.metadata?.height;
          const aspectMatches=Boolean(assetW&&assetH&&Math.abs((assetW/assetH)-(outW/outH))<0.02);
          const dissolve=alphaIds.has(ov.id)?ov.transitionIn?.duration:undefined;
          const ovNeedsAlpha=!!ov.motionSource||!!dissolve||hasOvKf||overlayTrackIndex(ov)>=0&&(!ov.motion||ov.motion==='none')&&(
            asset.kind==='image'||
            (ov.scale??1)<0.999||
            Math.abs(ov.x??0)>1e-4||
            Math.abs(ov.y??0)>1e-4||
            !aspectMatches||
            /\.(mov|webm)$/i.test(file)
          );
          const ovTransform=hasOvKf?'':transformFilter(ov,1,outW,outH,ovNeedsAlpha);
          const ovMotion=hasOvKf?frameFilter(ov,outW,outH,q.fps,true):motionFilter(ov,ovDur,outW,outH,q.fps);
          const ovFile=path.join(temporary,`ov-${oi}.${ovNeedsAlpha?'mov':ext}`);
          const hasAudio=await hasAudioStream(ov.assetId,file,asset.kind);
          const aFades=hasAudio&&effectiveVolume>0?(fi>0?`afade=t=in:st=0:d=${fi},`:'')+(fo>0?`afade=t=out:st=${Math.max(0,ovDur-fo)}:d=${fo},`:''):'';
          const ovKey=job.previewKey?createHash('sha256').update(JSON.stringify([speed>2?'proxy-v10-ov':'proxy-v9-ov',ovNeedsAlpha?'alpha':'opaque',fingerprints[ov.assetId],ov.start,ov.end,effectiveVolume,ov.clipGainDb??0,ov.submix,strip?.fader??1,strip?.pan??0,...(ov.volumeKeys||ov.panKeys?[ov.volumeKeys,ov.panKeys]:[]),ov.audioPan??0,ov.pitchSemitones??0,speed,!!ov.flipX,!!ov.flipY,ov.scale??1,ov.x??0,ov.y??0,fi,fo,ovColorFilter,ov.motion||'none',ov.keyframes||null,geometryRecipe(ov),dissolve,"affine-v1",width,height,q.fps])).digest('hex'):undefined;
          if(!ovKey||!(await proxyCache.restore(ovKey,ovFile))){
            const ovArgs=['-y','-v','error','-nostdin',...(job.previewKey?['-threads','2','-filter_threads','2']:[]),...(asset.kind==='video'&&!ovNeedsAlpha?hwDecodeInputArgs:[]),...(asset.kind==='image'?['-loop','1']:['-ss',String(ov.start)]),'-t',String(sourceDuration),'-protocol_whitelist','file,pipe','-i',file];
            if(!hasAudio)ovArgs.push('-f','lavfi','-i','anullsrc=r=48000:cl=stereo');
            const ovAudioFilter=`${hasAudio?'atrim=duration='+sourceDuration+',asetpts=PTS-STARTPTS,'+tempoAndPitch(speed,ov.pitchSemitones??0)+aFades:''}${audioGain(ov,effectiveVolume,strip)},apad`;
            const baseVf=`trim=duration=${sourceDuration},`+(ovNeedsAlpha?canvasAlpha(outW,outH):canvas(outW,outH))+(hasOvKf?'':flips(ov))+ovTransform+`,${conformFilter(q.fps,speed)}`+ovMotion+
              (dissolve?`,format=rgba,fade=t=in:st=0:d=${dissolve}:alpha=1`:'');
            if(ovNeedsAlpha&&ovColorFilter){
              // Preserve RGBA alpha channel across color filters (eq/hue/unsharp/noise drop alpha otherwise).
              const fg=`[0:v]${baseVf},split[ovcol][ovalp];[ovcol]${ovColorFilter.slice(1)}[ovcg];[ovalp]alphaextract[ovam];[ovcg][ovam]alphamerge[ovout]`;
              ovArgs.push('-t',String(ovDur),'-filter_complex',fg,'-af',ovAudioFilter,'-map','[ovout]','-map',hasAudio?'0:a:0':'1:a:0',...alphaIntermediateEncode,...(job.previewKey?['-threads','2']:[]),ovFile);
            }else{
              ovArgs.push('-t',String(ovDur),'-vf',baseVf+ovColorFilter,'-af',ovAudioFilter,'-map','0:v:0','-map',hasAudio?'0:a:0':'1:a:0',...(ovNeedsAlpha?alphaIntermediateEncode:intermediateEncode),...(job.previewKey?['-threads','2']:[]),ovFile);
            }
            await runFfmpeg(ovArgs,{start:58,end:72,durationSec:ovDur,stage:`Video layer ${oi+1}/${overlays.length} (${asset.name})`,onFraction:(f)=>{ovFracs[oi]=f;updateOvProgress();}});
            if(ovKey&&!job.controller.signal.aborted)await proxyCache.remember(ovKey,ovFile).catch(()=>{});
          }
          ovFracs[oi]=1;ovDone++;updateOvProgress();
          ovFilesByIndex[oi]=ovFile;
          ovHasAlphaByIndex[oi]=ovNeedsAlpha;
          if(hasAudio&&effectiveVolume>0)ovAudioByIndex[oi]={file:ovFile,offset:ov.offset,volume:1,fadeIn:0,fadeOut:0,span:ovDur};
        }, () => killAllJobChildren(job));
        ovFiles.push(...ovFilesByIndex);
        ovHasAlpha.push(...ovHasAlphaByIndex);
        for(const item of ovAudioByIndex)if(item)overlayAudioTracks.push(item);
      }
      const ranged=stages&&!job.pictureReused&&(hasTitlesPass||hasOverlaysPass)
        ?await renderRanges(videoOnly,ovFiles):undefined;
      if(ranged)compositedVideo=ranged;
      // Joined V1 is already conformed to one size, format and clock. A
      // colour metadata change (e.g. untagged footage → BT.709 previs)
      // otherwise restarts the whole filter graph, discards a buffered fps
      // frame and resets the overlay frame index at the cut. Do not disable
      // reinitialisation on original, potentially variable-format inputs.
      const conformedInput=(file:string)=>['-reinit_filter','0','-i',file];
      if(overlays.length&&!job.pictureReused&&!ranged){
        const underlays=overlays.map((ov,oi)=>({ov,oi})).filter(({ov})=>overlayTrackIndex(ov)<0);
        const topOverlays=overlays.map((ov,oi)=>({ov,oi})).filter(({ov})=>overlayTrackIndex(ov)>=0);
        const compArgs=['-y','-v','error','-nostdin'];
        const compFilters:string[]=[];
        let baseLabel='base0';
        let stage=0;
        const appendOverlayStep=(inputIdx:number,ov:(typeof overlays)[number],tag:string,hasAlpha:boolean)=>{
          const ovDur=clipDuration(ov,q.fps);
          const fi=Math.min(ovDur,Math.max(0,ov.fadeIn??0)), fo=Math.min(ovDur,Math.max(0,ov.fadeOut??0));
          const op=ov.visualKeys?.opacity?.length?1:ov.opacity??1;
          const needsAlpha=hasAlpha||fi>0||fo>0||op<0.999;
          const startFrame=Math.ceil(ov.offset*q.fps-1e-7);
          const endFrame=Math.ceil((ov.offset+ovDur)*q.fps-1e-7);
          // Apply local-time fades & opacity BEFORE offsetting PTS to timeline position.
          const ovSteps=[
            'setpts=PTS-STARTPTS',
            needsAlpha?`format=${alphaPixFmt}`:'',
            fi>0?`fade=t=in:st=0:d=${fi}:alpha=1`:'',
            fo>0?`fade=t=out:st=${Math.max(0,ovDur-fo)}:d=${fo}:alpha=1`:'',
            op<0.999?`colorchannelmixer=aa=${op}`:'',
            `settb=expr=1/(${fpsFfmpegString(q.fps)}),setpts=N+${startFrame}`,
          ].filter(Boolean).join(',');
          compFilters.push(`[${inputIdx}:v]${ovSteps}[${tag}]`);
          const nextBase=`base${++stage}`;
          compFilters.push(`[${baseLabel}][${tag}]overlay=x=0:y=0:eof_action=pass:enable='between(n,${startFrame},${endFrame-1})'[${nextBase}]`);
          baseLabel=nextBase;
        };
        if(underlays.length){
          // Start with a black canvas of total duration, layer B2 -> B1 -> V1 (active clip spans only) -> V2..V32
          compArgs.push('-f','lavfi','-i',`color=c=black:s=${even(width)}x${even(height)}:r=${fpsFfmpegString(q.fps)}:d=${Math.max(1/q.fps,total)}`);
          compArgs.push(...conformedInput(videoOnly));
          for(const f of ovFiles)compArgs.push('-i',f);
          compFilters.push(`[0:v]settb=AVTB,fps=${fpsFfmpegString(q.fps)},format=${pixFmt}[base0]`);
          for(const {ov,oi} of underlays)appendOverlayStep(oi+2,ov,`und${oi}`,Boolean(ovHasAlpha[oi]));
          if(layout.length){
            const v1Enable=layout.filter(item=>!item.clip.disabled&&!transparentPicture(item.clip)&&!alphaIds.has(item.clip.id)).map(item=>`between(n,${Math.round(item.offset*q.fps)},${Math.round((item.offset+item.duration)*q.fps)-1})`).join('+')||'0';
            compFilters.push(`[1:v]settb=AVTB,fps=${fpsFfmpegString(q.fps)}[v1src]`);
            const nextBase=`base${++stage}`;
            compFilters.push(`[${baseLabel}][v1src]overlay=x=0:y=0:eof_action=pass:enable='${v1Enable}'[${nextBase}]`);
            baseLabel=nextBase;
          }
          for(const {ov,oi} of topOverlays)appendOverlayStep(oi+2,ov,`ovl${oi}`,Boolean(ovHasAlpha[oi]));
        }else{
          compArgs.push(...conformedInput(videoOnly));
          for(const f of ovFiles)compArgs.push('-i',f);
          compFilters.push(`[0:v]settb=AVTB,fps=${fpsFfmpegString(q.fps)},format=${pixFmt}[base0]`);
          for(const {ov,oi} of topOverlays)appendOverlayStep(oi+1,ov,`ovl${oi}`,Boolean(ovHasAlpha[oi]));
        }
        compositedVideo=path.join(temporary,`composited.${ext}`);
        compArgs.push('-filter_complex',compFilters.join(';'),'-map',`[${baseLabel}]`,'-an',...vEncode,compositedVideo);
        await runFfmpeg(compArgs,{start:72,end:84,durationSec:total,stage:`Compositing ${overlays.length} video layer${overlays.length>1?'s':''}…`});
      }
      job.progress=Math.max(job.progress,84);
      // T1 Title & Lyric Overlay Compositing
      const titles=(q.titles||[]).filter(t=>t.offset<total+1e-6);
      if(titles.length&&!job.pictureReused&&!ranged){
        job.stage=`Rendering ${titles.length} title${titles.length>1?'s':''}…`;
        const renderedTitles:{title:(typeof titles)[number];file:string}[]=[];
        for(const [ti,t] of titles.entries()){
          if(job.controller.signal.aborted)throw new Error('Render canceled');
          const pngFile=path.join(temporary,`title-${ti}.png`);
          if(await renderTitlePng(t,even(width),even(height),pngFile))renderedTitles.push({title:t,file:pngFile});
        }
        if(renderedTitles.length){
          const tArgs=['-y','-v','error','-nostdin',...conformedInput(compositedVideo)];
          const tFilters:string[]=[`[0:v]settb=AVTB,fps=${fpsFfmpegString(q.fps)},format=${pixFmt}[tb0]`];
          for(const [ti,{title:t,file}] of renderedTitles.entries()){
            tArgs.push('-loop','1','-t',String(t.duration),'-i',file);
            const fi=Math.min(t.duration,Math.max(0,t.fadeIn??0)), fo=Math.min(t.duration,Math.max(0,t.fadeOut??0));
            const steps=[
              'setpts=PTS-STARTPTS',
              `format=${alphaPixFmt}`,
              fi>0?`fade=t=in:st=0:d=${fi}:alpha=1`:'',
              fo>0?`fade=t=out:st=${Math.max(0,t.duration-fo)}:d=${fo}:alpha=1`:'',
              `setpts=PTS+${t.offset}/TB`,
            ].filter(Boolean).join(',');
            tFilters.push(`[${ti+1}:v]${steps}[ttl${ti}]`);
            tFilters.push(`[tb${ti}][ttl${ti}]overlay=x=0:y=0:eof_action=pass:enable='between(t,${t.offset},${t.offset+t.duration})'[tb${ti+1}]`);
          }
          const titledVideo=path.join(temporary,`titled.${ext}`);
          tArgs.push('-filter_complex',tFilters.join(';'),'-map',`[tb${renderedTitles.length}]`,'-an',...finalVideoEncode,titledVideo);
          await runFfmpeg(tArgs,{start:84,end:89,durationSec:total,stage:`Compositing ${renderedTitles.length} title${renderedTitles.length>1?'s':''}…`});
          compositedVideo=titledVideo;
        }
      }
      job.progress=Math.max(job.progress,89);
      if(stages&&!job.pictureReused&&compositedVideo!==videoOnly&&!job.controller.signal.aborted)
        await proxyCache.remember(stages.composite,compositedVideo).catch(()=>{});
      videoStageDone=true;
      const mixed=path.join(temporary,`final.${ext}`);
      const audibleTracks=await Promise.all(q.audio.map(async a=>!a.audioPart?.embedded||await hasAudioStream(a.assetId,files.get(a.assetId)!,'video')));
      const {duck,mix}=planTimelineAudio({...q,audio:q.audio.filter((_,i)=>audibleTracks[i])},files,overlayAudioTracks,total,temporary);
      const common=['-y','-v','error','-nostdin'];
      const audioFile=path.join(temporary,'preview-audio.mp4');
      const reuseAudio=stages&&(hasTitlesPass||hasOverlaysPass||hasTransitions);
      job.audioReused=!!reuseAudio&&await proxyCache.restore(stages.audio,audioFile);
      if(job.audioReused){
        try{
          await runFfmpeg([...common,'-i',compositedVideo,'-i',audioFile,'-map','0:v','-map','1:a','-c','copy','-movflags','+faststart',mixed]);
        }catch(error){
          if(job.controller.signal.aborted)throw error;
          job.audioReused=false;
        }
      }
      if(!job.audioReused){
        if(duck.length)await runFfmpeg([...common,...duck],
          {start:89,end:92,durationSec:total,stage:'Ducking music…',watchAudio:true});
        await runFfmpeg([...common,'-i',compositedVideo,'-i',joined,...mix,'-c:v','copy','-c:a',audioCodec,
          '-ar','48000','-ac','2','-t',String(total),'-movflags','+faststart',mixed],
          {start:duck.length?92:89,end:96,durationSec:total,stage:'Mixing timeline audio…',watchAudio:true});
        if(reuseAudio&&!job.controller.signal.aborted){
          // Keep one continuous AAC stream so picture edits never reset a compressor or add priming at GOP boundaries.
          await runFfmpeg([...common,'-i',mixed,'-map','0:a','-c','copy',audioFile])
            .then(()=>proxyCache.remember(stages.audio,audioFile)).catch(()=>{});
        }
      }
      verifying=true;
      job.stage='Verifying & saving…';
      const info=JSON.parse((await run(ffprobe,['-v','error','-show_entries','format=duration:stream=codec_type,width,height,duration','-of','json',mixed],options)).stdout);
      if(!info.streams?.some((s:any)=>s.codec_type==='video') || Math.abs(Number(info.format?.duration)-total)>0.25)throw new Error('Rendered output failed duration verification');
      if(job.material==='compound'){
        await fs.copyFile(mixed,path.join(temporary,'compound.mp4'));
        job.status='completed';return;
      }
      if(job.material){
        const file=path.join(temporary,job.material==='video'?'shot.mp4':job.material==='audio'?'original.wav':'frame.png');
        const frames=Math.round(total*q.fps);
        const rate=fpsRational(q.fps);
        // Scoped references already contain the selected timeline frames. Give
        // each one an exact clock tick and set the encoder time base explicitly;
        // CFR mode can duplicate frames on FFmpeg 9 when concat reports a
        // conflicting average frame rate.
        const args=job.material==='video'?[
          '-map','0:v:0',...(job.includeOriginal ? ['-map','0:a:0','-c:a','copy'] : ['-an']),...(job.scopedPicture
            ? ['-vf',`settb=expr=1/(${fpsFfmpegString(q.fps)}),setpts=N,fps=${fpsFfmpegString(q.fps)}:eof_action=pass`,'-enc_time_base',`${rate.den}:${rate.num}`,'-fps_mode','passthrough',...finalVideoEncode]
            : ['-c:v','copy']),'-movflags','+faststart']:
          job.material==='audio'?['-map','0:a:0','-vn','-ac','2','-ar','48000','-c:a','pcm_s16le']:
          ['-vf','trim=start_frame='+(job.material==='first'?0:frames-1)+',setpts=PTS-STARTPTS','-frames:v','1','-an'];
        await runFfmpeg([...common,'-i',mixed,...args,file]);
        const bytes=(await fs.stat(file)).size;
        if(!bytes||bytes>(job.material==='audio'?90:200)*1000000)throw Error('Shot reference is empty or exceeds the model size limit.');
        job.status='completed';return;
      }
      if(job.previewKey){
        const videoDuration=Number(info.streams.find((s:any)=>s.codec_type==='video')?.duration);
        if(!previewDurationMatches(videoDuration,total,q.fps))throw new Error('Preview video duration does not match the timeline');
        job.renderedDuration=videoDuration;
        if(job.controller.signal.aborted)throw new Error('Preview canceled');
        job.previewDir=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-preview-'));
        await fs.copyFile(mixed,path.join(job.previewDir,'preview.mp4'));
        job.previewBytes=(await fs.stat(path.join(job.previewDir,'preview.mp4'))).size;
        job.clipDurations=q.clips.map(c=>clipDuration(c,q.fps));
        for(const [i] of q.clips.entries()){
          const source=path.join(temporary,`clip-${i}.mp4`),target=path.join(job.previewDir,`clip-${i}.mp4`);
          await fs.copyFile(source,target,fs.constants.COPYFILE_FICLONE);
          job.previewBytes+=(await fs.stat(target)).size;
        }
        await renderedCache?.remember(job.previewKey,job.previewDir,{recipeSignature:job.recipeSignature!,renderedDuration:videoDuration,clipDurations:job.clipDurations}).catch(()=>{});
        if(job.controller.signal.aborted)throw new Error('Preview canceled');
        attachPreview(job);void prunePreviews(job.id);return;
      }
      await d.lock(job.projectId,async()=>{
        if(job.controller.signal.aborted)throw new Error('Export canceled');
        const current=await d.reconcile(job.projectId);const filename=`sequence-${job.id}.${ext}`;const destination=path.join(d.libraryDir(job.projectId),filename);
        // Publish a complete file in one operation when the desktop volume supports links.
        // Removing the scratch name on exit or restart preserves the library link.
        if(d.scratch){
          try{await fs.link(mixed,destination);}
          catch(e:any){
            if(!['EXDEV','ENOSYS','ENOTSUP','EPERM','EMLINK'].includes(e.code))throw e;
            await fs.copyFile(mixed,destination,fs.constants.COPYFILE_EXCL);
          }
        }else await fs.copyFile(mixed,destination,fs.constants.COPYFILE_EXCL);
        try {
          const id=`a_${randomUUID()}`;const url=d.libraryUrl(job.projectId,filename);
          const manifestName=`sequence-${job.id}.json`;
          await fs.writeFile(path.join(d.libraryDir(job.projectId),manifestName),JSON.stringify({
            schemaVersion:1,createdAt:new Date().toISOString(),exportProfile:job.profile||'standard',
            ...(job.guideCopy?{purpose:'guide',includeGuideAudio:!!job.guideAudio}:{}),studio,assets,
            hybridProvenance:hybridProvenance(studio,assets,saved.cameraOriginals),
          },null,2),{flag:'wx'});
          await d.write(job.projectId,{...current,revision:current.revision+1,assets:[{id,name:`${job.guideCopy?'Animatic · Guide':'Sequence'} ${new Date().toLocaleString()}`,kind:'video',role:'video',source:'imported',tags:job.guideCopy?['sequence-export','animatic-guide']:['sequence-export'],url,createdAt:new Date().toISOString(),metadata:{mimeType:prores?'video/quicktime':'video/mp4',width:even(width),height:even(height),duration:Number(info.format.duration),bytes:(await fs.stat(destination)).size},sequenceManifestUrl:d.libraryUrl(job.projectId,manifestName)} as any,...current.assets]});
          job.url=url;job.assetId=id;
        }catch(e){await fs.unlink(destination).catch(()=>{});await fs.unlink(path.join(d.libraryDir(job.projectId),`sequence-${job.id}.json`)).catch(()=>{});throw e;}
      });
      job.status='completed';job.progress=100;job.stage='Completed';
    }catch(e:any){
      if(accelerated&&e.code!=='AUDIO_STALL'&&e.code!=='ENOENT'&&e.code!=='ENOSPC'&&!videoStageDone&&!verifying&&!job.controller.signal.aborted){
        // Rebuild every segment with software encoder if hardware session failed or stalled.
        killAllJobChildren(job);
        job.hardware=false;job.encoder=prores?'CPU ProRes (fallback)':'CPU libx264 (fallback)';job.progress=0;job.stage='Hardware encoder unavailable — retrying with CPU…';
        await render(job,saved,temporary);
        return;
      }
      job.status=job.controller.signal.aborted?'canceled':'failed';
      job.stage=job.status==='canceled'?'Canceled':'Failed';
      const detail=typeof e?.message==='string'&&e.message.trim()?e.message.trim().slice(0,220):'';
      job.error=e.code==='AUDIO_STALL'
        ? `${e.message} Audio processing stopped advancing. Retry the render.`
        : e.code==='RENDER_STALL'
          ? `Render stalled at ${e.message}. Check that the source clip plays cleanly, then retry.`
          : e.code==='ENOENT'
            ? 'FFmpeg / ffprobe unavailable. Install them or configure FFMPEG_PATH and FFPROBE_PATH.'
            : job.status==='canceled'
              ? 'Export canceled; no partial output was added.'
              : detail
                ? `Local render failed: ${detail}`
                : 'Local render failed. Check media decoding and FFmpeg availability; no partial output was added.';
    }
    finally{killAllJobChildren(job);if(!job.material)await fs.rm(temporary,{recursive:true,force:true});if(job.previewDir&&job.status!=='completed'){await fs.rm(job.previewDir,{recursive:true,force:true});job.previewDir=undefined;}}
  };
  const renderReference = async (job: ExportJob, revision: number, q: ProductionStudio['sequence'], tmp: string) => {
    const saved = await snapshot(job.projectId, revision, tmp, q);
    if (shuttingDown || app.locals.renderingProject(job.projectId)) throw Error('Wait for the current render to finish.');
    job.controller.signal.throwIfAborted();
    jobs.set(job.id, job);
    const task = render(job, saved, tmp);
    inFlight.add(task);
    try {
      await task;
      if (job.status !== 'completed') throw Error(job.error || 'Unable to prepare this shot.');
    } finally {
      inFlight.delete(task);
      jobs.delete(job.id);
    }
  };

  // Extract camera sound without encoding or uploading picture. The same
  // crop supplies source audition, stem separation and speech conversion.
  const cameraWav = async (id:string, revision:number, sequence:ProductionStudio['sequence'],
    range:import('../src/models/productionSession').Span, scratch:string, signal:AbortSignal) => {
    const { audio, files } = await d.lock(id, async () => {
      const data = await d.reconcile(id);
      if (revision !== data.revision) throw Object.assign(Error('Project changed. Review the range.'), {status:409});
      validateStudio({brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],sequence}, data.assets);
      const audio = soundCameraInputs(sequence, range);
      const files = new Map<string,string>();
      for (const assetId of new Set(audio.map(a => a.assetId))) {
        const asset = data.assets.find(a => a.id === assetId && a.kind === 'video');
        if (!asset) throw Error('Choose V1 video sources for camera sound.');
        const source = await trustedFile(asset.url, id, asset.name);
        const target = path.join(scratch, 'camera-' + files.size + path.extname(source));
        await fs.copyFile(source, target, fs.constants.COPYFILE_FICLONE);
        files.set(assetId, target);
      }
      return {audio,files};
    });
    const ffprobe = await binary('ffprobe');
    for (const [assetId,file] of files) {
      const {stdout} = await run(ffprobe, ['-v','error','-protocol_whitelist','file,pipe','-select_streams','a:0',
        '-show_entries','stream=codec_type','-of','csv=p=0',file], {signal, timeout:30000});
      if (!stdout.trim()) files.delete(assetId);
    }
    const audible = audio.filter(a => files.has(a.assetId));
    if (!audible.length) throw Error('No camera audio track in the selected range.');
    const file = path.join(scratch,'original.wav');
    await run(await binary('ffmpeg'), radioArguments(audible, files, {from:0,to:range.to-range.from}, file),
      {signal, timeout:120000});
    return file;
  };

  // Workshop reads only saved, revision-bound local sources. The response is
  // a temporary preview. The director chooses whether to add it to the bin.
  app.post('/api/projects/:projectId/sequence/workshop-source',route(async(req,res,id)=>{
    if(!isLocalProviderRequest(req)||res.locals.remoteAccess||res.locals.browserAccess||
       req.get('X-MediaKie-Workshop')!=='1'||!req.is('application/json'))
      throw Error('Prepare references on the host computer.');
    const {revision,sample,part}: {revision:number;sample:import('../src/models/workshopSources').SampleRequest;part:SamplePart}=req.body??{};
    assertSelection(sample,part);
    const controller=new AbortController();
    res.once('close',()=>controller.abort());
    const tmp=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-reference-'));
    try{
      const library=await d.lock(id,async()=>{
        const data=await d.reconcile(id);
        if(data.revision!==revision)throw Object.assign(Error('Project changed. Review the range.'),{status:409});
        return data;
      });
      const q=library.studio?.sequence;
      const fileFor=async(assetId:string)=>{
        const asset=library.assets.find(a=>a.id===assetId);
        if(!asset||!['audio','video'].includes(asset.kind))throw Error('Choose audio or video.');
        const file=await trustedFile(asset.url,id,asset.name);
        const local=path.join(tmp,randomUUID()+path.extname(file));
        await fs.copyFile(file,local,fs.constants.COPYFILE_FICLONE);
        return local;
      };
      const out=path.join(tmp,part==='audio'?'original.wav':part==='movie'?'shot.mp4':'frame.png');
      let ids:string[];
      if(sample.origin==='library'){
        const asset=library.assets.find(a=>a.id===sample.id);
        const file=await fileFor(sample.id);
        await renderLibrarySample(await binary('ffmpeg'),file,asset,sample,part,out,controller.signal);
        ids=[asset.id];
      }else if(sample.origin==='cue'){
        ids=await renderCue(await binary('ffmpeg'),q,sample,fileFor,out,controller.signal);
      }else{
        const scoped=v1Selection(q,sample,part);
        ids=scoped.ids;
        if(part==='audio')await cameraWav(id,revision,q,scoped.range,tmp,controller.signal);
        else{
          const job:ExportJob={material:part==='movie'?'video':'first',scopedPicture:true,id:randomUUID(),projectId:id,
            status:'rendering',progress:0,controller,activeChildren:new Set()};
          await renderReference(job,revision,scoped.proxy,tmp);
        }
      }
      if(controller.signal.aborted)return;
      const {size}=await fs.stat(out);
      if(!size||size>200000000)throw Error('Reference too large. Shorten the selected range.');
      if(!ids.every(v=>/^[\w-]{1,128}$/.test(v))||ids.join(',').length>7600)throw Error('Choose fewer clips.');
      res.set('Cache-Control','no-store').set('X-Workshop-Sources',ids.join(',')).type(partType[part]).send(await fs.readFile(out));
    }finally{await fs.rm(tmp,{recursive:true,force:true});}
  }));

  // Render a single visible comp to scratch. A reference never becomes a timeline export.
  app.post('/api/projects/:projectId/sequence/shot-source',route(async(req,res,id)=>{
    const {material,revision,sequence,clipId,range}=req.body??{};
    if(!['audio','video','first','last'].includes(material)||!sequence)throw Error('Select a shot and reference type.');
    const loc=pictureLocation(sequence,clipId);
    const rangeAudio = range && material === 'audio';
    if(!rangeAudio && (!loc||(!range&&loc.duration>360)))throw Error('Choose a shot up to six minutes long.');
    if(range&&(!['audio','video'].includes(material)||!Number.isSafeInteger(range.from)||!Number.isSafeInteger(range.to)||
      range.from<0||range.to<=range.from||range.to-range.from>360*48000))
      throw Error('Choose a valid V1 picture range up to six minutes long.');
    const q=rangeAudio ? sequence : range?soundShotSequence(sequence,loc.clip,range):shotSequence(sequence,loc.clip,material==='audio');
    const tmp=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-shot-'));
    const job:ExportJob={material,scopedPicture:!!range,id:randomUUID(),projectId:id,status:'rendering',progress:0,controller:new AbortController(),activeChildren:new Set()};
    res.once('close',()=>job.controller.abort());
    try{
      if (rangeAudio) await cameraWav(id,revision,q,range,tmp,job.controller.signal);
      else await renderReference(job, revision, q, tmp);
      const [name,type]=material==='audio'?['original.wav','audio/wav']:material==='video'?['shot.mp4','video/mp4']:['frame.png','image/png'];
      res.set('Cache-Control','no-store').type(type).send(await fs.readFile(path.join(tmp,name)));
    }finally{await fs.rm(tmp,{recursive:true,force:true});}
  }));

  const elevenKey = () => d.providers?.elevenKey() ?? process.env.MEDIAKIE_ELEVENLABS_API_KEY;
  // A Mac voice requested in Explainer is final A1 narration. Sound Studio
  // scratch guides keep their own tags and export policy.
  app.post('/api/projects/:projectId/sequence/narration',route(async(req,res,id)=>{
    const {voice,text,requestId,preview}=req.body??{};
    if(!isLocalProviderRequest(req)||res.locals.browserAccess||req.get('X-MediaKie-Workshop')!=='1'||
      !line(text,500)||!text.trim()||!line(voice,96)||!voice.trim()||typeof preview!=='boolean'||
      typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{8,80}$/.test(requestId))
      throw Error('Check the narration and selected voice.');
    const tmp=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-narration-'));
    try{
      const wav=await renderSound({mode:'guide',voice,text},tmp,await binary('ffmpeg'));
      if(preview){res.set('Cache-Control','no-store').type('audio/wav').send(await fs.readFile(wav));return;}
      const duration=Number((await run(await binary('ffprobe'),['-v','error','-show_entries','format=duration','-of','csv=p=0',wav])).stdout.trim());
      if(!(duration>0&&duration<=300))throw Error('Check the narration and selected voice.');
      const bytes=(await fs.stat(wav)).size;
      const assetId='narration_'+requestId;
      const asset=await d.lock(id,async()=>{
        const data=await d.reconcile(id);
        const prior=data.assets.find(a=>a.id===assetId);
        if(prior)return prior;
        const filename='narration-'+randomUUID()+'.wav',dest=path.join(d.libraryDir(id),filename);
        await fs.copyFile(wav,dest,fs.constants.COPYFILE_EXCL);
        const item:ProductionAsset={id:assetId,name:voice+' · '+text.slice(0,55),modelName:'macOS · '+voice,
          kind:'audio',role:'voice',tags:['Narration'],createdAt:new Date().toISOString(),url:d.libraryUrl(id,filename),
          source:'generated',metadata:{duration,bytes,mimeType:'audio/wav',codec:'pcm_s16le'}};
        try{await d.write(id,{...data,revision:data.revision+1,assets:[item,...data.assets]});}
        catch(e){await fs.unlink(dest).catch(()=>{});throw e;}
        return item;
      });
      res.json(asset);
    }finally{await fs.rm(tmp,{recursive:true,force:true});}
  }));
  const directAllowed = (req: any) => isLocalProviderRequest(req) && !!elevenKey();
  app.get('/api/projects/:projectId/sequence/sound-options',route(async(req,res)=>{
    const local = isLocalProviderRequest(req);
    res.set('Cache-Control','no-store').json({
      local,
      desktop: local && !!d.soundDesktop,
      voices: await macVoices().catch(() => []),
      direct: directAllowed(req),
      openai: local && !!d.providers?.openaiKey(),
      kie: local && !!d.providers?.kieKey(),
      capped: !!d.providers?.hasSpendCap(),
    });
  }));

  app.post('/api/projects/:projectId/sequence/sound-cues', route(async (req, res, id) => {
    const { revision, requestId, engine, confirm, recover, workspace } = req.body ?? {};
    const reviewed = req.body?.reviewed === true;
    if (reviewed && (!workspace || confirm || recover)) throw Error('Choose a local action for the reviewed cues.');
    res.set('Cache-Control', 'no-store');
    if (!isLocalProviderRequest(req)) throw Error('Open Sound Studio on the host computer to analyze a clip.');
    const review = () => d.lock(id, async () => {
      const data = await d.reconcile(id);
      const sequence = data.studio?.sequence;
      if (!sequence || data.revision !== revision) throw Error('The project changed. Review the range again.');
      const sheet = currentSoundSheet(sequence, requestId);
      if (sheet.engine !== engine || (reviewed ? !sheet.cues?.length : engine !== 'codex' && sheet.cues))
        throw Error('Check the saved analysis request.');
      const verified = makeSoundSheet(sequence, data.assets, sheet, sheet.id);
      return { sheet: verified, saved: sheet, proxy: soundProxy(sequence, sheet.range, sheet.originalAudio) };
    });
    const { sheet, saved, proxy } = await review();
    if (workspace !== undefined) {
      if ((!reviewed && sheet.engine !== 'codex') || !d.soundDesktop || !['open','collect','reveal','wav'].includes(workspace))
        throw Error('Choose the local Codex connection.');
      if (workspace === 'open' && reviewed)
        return res.json(await openReviewedSound(d.soundDesktop,id,saved,req.body.individual===true));
      if (workspace !== 'open') {
        // The normalized request omits replies. Use the saved cue state here
        // so a later WAV pickup never tries to re-import a director's edits.
        const result = await readSoundWorkspace(d.soundDesktop,id,saved,workspace,req.body.name,reviewed);
        return Buffer.isBuffer(result) ? res.type('audio/wav').send(result) : res.json(result);
      }
    }
    const receipts = d.soundStateDir ?? path.join(path.dirname(d.libraryDir(id)), '.sound-receipts');
    const receipt = path.join(receipts, createHash('sha256').update(id + '|cues|' + sheet.id).digest('hex'));
    const signature = createHash('sha256').update(JSON.stringify(sheet)).digest('hex');
    if (recover === true) {
      const saved = await fs.readFile(receipt + '.json', 'utf8').catch(() => '');
      const local = saved && JSON.parse(saved);
      if (!local || local.signature !== signature) throw Error('No matching local reply yet. Check provider activity.');
      return res.json(local.result);
    }
    const readKey = () => engine === 'openai' ? d.providers?.openaiKey() : engine === 'kie' ? d.providers?.kieKey() : undefined;
    const key = readKey();
    if (engine !== 'codex') {
      if (!key || confirm !== sheet.id) throw Error('Confirm the connection, media and cost before analysis.');
      if (d.providers?.hasSpendCap()) throw Error('The generation cap blocks variable-cost analysis. Use the Codex package.');
    }
    const tmp = await fs.mkdtemp(path.join(d.scratch ?? os.tmpdir(), 'studio-cues-'));
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    try {
      await renderReference({
        material: 'video', scopedPicture: true, includeOriginal: sheet.originalAudio,
        id: randomUUID(), projectId: id, status: 'rendering', progress: 0, controller, activeChildren: new Set(),
      }, revision, proxy, tmp);
      if (engine === 'codex') {
        if (workspace === 'open') {
          await review();
          controller.signal.throwIfAborted();
          return res.json(await openSoundWorkspace(d.soundDesktop,id,sheet,tmp,proxy.fps,req.body.askForAudio===true));
        }
        const archive = await codexSoundPackage(tmp, sheet, proxy.fps);
        return res.type('application/zip').send(archive);
      }
      const media = engine === 'kie'
        ? await cueContactSheet(tmp, sheet, proxy.fps, await binary('ffmpeg'), controller.signal)
        : await fs.readFile(path.join(tmp, 'shot.mp4'));
      // Recheck the project after rendering. Never retry an ambiguous billed request.
      const current = await review();
      if (JSON.stringify(current.sheet) !== JSON.stringify(sheet) || readKey() !== key || d.providers?.hasSpendCap())
        throw Error('The analysis inputs or provider settings changed. Review the request again.');
      controller.signal.throwIfAborted();
      await fs.mkdir(receipts, { recursive: true, mode: 0o700 });
      await fs.writeFile(receipt, signature, { flag: 'wx', mode: 0o600 }).catch(err => {
        if (err.code === 'EEXIST') throw Error('Already attempted. Use Recover cues to retrieve a saved result.');
        throw err;
      });
      const result = await analyzeSoundCues(sheet, proxy.fps, media, key, controller.signal);
      const pending = receipt + '.tmp';
      await fs.writeFile(pending, JSON.stringify({ signature, result }), { mode: 0o600 });
      await fs.rename(pending, receipt + '.json');
      res.json(result);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  }));
  app.post('/api/projects/:projectId/sequence/sound',route(async(req,res,id)=>{
    const {revision,requestId,confirm}=req.body??{};
    const tmp=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-voice-'));
    try {
      const {r,source,camera}=await d.lock(id,async()=>{
        const data=await d.reconcile(id), q=data.studio?.sequence;
        if(data.revision!==revision||!q)throw Error('Save and review this request again.');
        const requested=q.session?.soundRequests?.find(x=>x.id===requestId);
        if(!requested||!['guide','voice','effects'].includes(requested.mode))throw Error('Missing sound request.');
        const r=planSound(q,data.assets,requested,requested.id);
        if(JSON.stringify(requested)!==JSON.stringify(r))throw Error('Sound inputs changed.');
        if(data.assets.some(a=>a.id==='sound_'+r.id))throw Error('This result is already in the Library.');
        if(r.mode!=='guide'&&(!directAllowed(req)||confirm!==r.id))throw Error('Local confirmation and a server-side ElevenLabs key are required.');
        const asset=data.assets.find(a=>a.id===r.sourceId);
        const source=asset?await trustedFile(asset.url,id,asset.name):undefined;
        if(source)await fs.copyFile(source,path.join(tmp,'recording'+path.extname(source)),fs.constants.COPYFILE_FICLONE);
        return {r,source:source?path.join(tmp,'recording'+path.extname(source)):undefined,
          camera:r.mode==='voice' && r.range && !r.sourceId ? q : undefined};
      });
      const controller = new AbortController();
      res.once('close', () => controller.abort());
      const recording = camera ? await cameraWav(id,revision,camera,r.range,tmp,controller.signal) : source;
      if (r.mode !== 'guide') {
        await d.lock(id, async () => {
          const data = await d.reconcile(id);
          if (data.revision !== revision || !directAllowed(req)) throw Error('Review sound inputs and connection again.');
          controller.signal.throwIfAborted();
          // Keep a receipt even after a lost response, restart or undo. Never retry a paid request automatically.
          const legacy = path.join(path.dirname(d.libraryDir(id)),'.sound-receipts');
          const receipts = d.soundStateDir ?? legacy;
          const name = createHash('sha256').update(id+'|'+r.id).digest('hex');
          if (receipts !== legacy && await fs.stat(path.join(legacy,name)).catch(e => {if(e.code!=='ENOENT')throw e;}))
            throw Error('Request already attempted. Check ElevenLabs history.');
          await fs.mkdir(receipts,{recursive:true,mode:0o700});
          await fs.writeFile(path.join(receipts,name),r.model,{flag:'wx',mode:0o600}).catch((e)=>{
            if(e.code==='EEXIST')throw Error('Request already attempted. Check ElevenLabs history.');throw e;
          });
        });
      }
      const wav=await renderSound(r,tmp,await binary('ffmpeg'),recording,elevenKey());
      const duration=Number((await run(await binary('ffprobe'),['-v','error','-show_entries','format=duration','-of','csv=p=0',wav])).stdout.trim());
      if(!(duration>0&&duration<=300))throw Error('Sound must be audible and no longer than five minutes.');
      const bytes=(await fs.stat(wav)).size;
      const library=await d.lock(id,async()=>{
        const data=await d.reconcile(id);
        if(data.assets.some(a=>a.id==='sound_'+r.id))return data;
        const filename='sound-'+randomUUID()+'.wav', dest=path.join(d.libraryDir(id),filename);
        await fs.copyFile(wav,dest,fs.constants.COPYFILE_EXCL);
        const next:ProductionLibrary={...data,revision:data.revision+1,assets:[{
          id:'sound_'+r.id,name:soundModels[r.mode].label+' · '+r.id.slice(0,8)+'.wav',modelName:r.model,
          kind:'audio',role:r.mode==='effects'?'other':'voice',tags:[r.mode],createdAt:new Date().toISOString(),
          url:d.libraryUrl(id,filename),source:'generated',metadata:{duration,bytes,mimeType:'audio/wav',codec:'pcm_s16le'}
        },...data.assets]};
        try{await d.write(id,next);}catch(e){await fs.unlink(dest).catch(()=>{});throw e;}
        return next;
      });
      res.json(library);
    }finally{await fs.rm(tmp,{recursive:true,force:true});}
  }));
  app.get('/api/projects/:projectId/sequence/preview-capabilities',route(async(_req,res,_id)=>{
    res.setHeader('Cache-Control','no-store');res.json({previewProtocol:sequencePreviewProtocol});
  }));
  app.post(['/api/projects/:projectId/sequence/export','/api/projects/:projectId/sequence/preview'],route(async(req,res,id)=>{
    const isPreview=req.path.endsWith('/preview');
    const guideCopy=!isPreview&&req.body?.guideCopy===true;
    const guideAudio=guideCopy&&req.body?.includeGuideAudio===true;
    if(!guideCopy&&req.body?.includeGuideAudio===true)throw new Error('Guide audio requires a guide export.');
    if(isPreview&&!req.body?.sequence)throw new Error('Preview requires a sequence');
    const profile=isPreview?'standard':req.body?.profile??'standard';
    if(profile!=='standard'&&profile!=='high'&&profile!=='prores-lt')throw new Error('Invalid export profile');
    for(const [key,value] of jobs){if(value.previewKey && value.status!=='rendering' && (!renderedCache||value.status!=='completed') && Date.now()-(value.lastUsedAt||value.createdAt||0)>3600000){jobs.delete(key);previewExtractors.delete(key);if(value.previewDir)await fs.rm(value.previewDir,{recursive:true,force:true});}}
    const temporary=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-render-'));
    let job:ExportJob|undefined,cached:ExportJob|undefined;
    try{
      const saved=await snapshot(id,req.body?.revision,temporary,isPreview?req.body.sequence:undefined,async(studio,fingerprints)=>{
        const recipe=previewRecipe(studio.sequence);
        const mediaIds=new Set([...recipe.clips,...(recipe.overlays??[]),...recipe.audio].map(c=>c.assetId));
        const referenced=Object.fromEntries([...mediaIds].sort().map(key=>[key,fingerprints[key]]));
        const previewKey=isPreview?createHash('sha256').update(JSON.stringify([sequencePreviewProtocol,useRanges?'ranges-v1':'full',id,recipe,referenced,d.scratch&&process.platform==='darwin'?720:360])).digest('hex'):undefined;
        const active=()=>[...jobs.values()].filter(j=>j.status==='rendering'&&!j.controller.signal.aborted);
        cached=previewKey?[...jobs.values()].find(j=>j.projectId===id&&j.previewKey===previewKey&&!j.controller.signal.aborted&&['rendering','completed'].includes(j.status)):undefined;
        // Only the current recipe may finish publishing, including on Undo.
        for(const existing of active())if(existing.projectId===id&&existing.previewKey&&existing!==cached){
          existing.controller.abort();killAllJobChildren(existing);
        }
        if(cached?.status==='completed'&&(!cached.previewDir||!(await fs.stat(path.join(cached.previewDir,'preview.mp4')).catch(()=>null))?.isFile())){
          jobs.delete(cached.id);previewExtractors.delete(cached.id);cached=undefined;
        }
        if(cached)return false;
        if(previewKey&&renderedCache){
          const sequence=studio.sequence;
          const signature=previewRecipeSignature(sequence);
          const previewDir=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-preview-'));
          const restored=await renderedCache.restore(previewKey,previewDir,{recipeSignature:signature,renderedDuration:timelineTotalDuration(sequence),clipDurations:sequence.clips.map(c=>clipDuration(c,sequence.fps))});
          if(restored&&previewDurationMatches(restored.renderedDuration,timelineTotalDuration(sequence),sequence.fps)){
            cached={id:randomUUID(),projectId:id,status:'completed',progress:100,profile,previewKey,previewProtocol:sequencePreviewProtocol,recipeSignature:signature,createdAt:Date.now(),controller:new AbortController(),previewDir,...restored};
            attachPreview(cached);jobs.set(cached.id,cached);void prunePreviews(cached.id);return false;
          }
          await fs.rm(previewDir,{recursive:true,force:true});
        }
        if(active().length>=2||active().some(j=>j.projectId===id))throw Object.assign(new Error('A local render is already running. Wait or cancel it first.'),{status:409,retryAfter:2});
        job={guideCopy,guideAudio,playhead:Number.isFinite(req.body?.playhead)?req.body.playhead:0,hardware:process.env.MEDIAKIE_DESKTOP==='1'&&!isPreview&&req.body?.hardware!==false,id:randomUUID(),projectId:id,status:'rendering',progress:0,stage:'Starting render…',profile,previewKey,previewProtocol:isPreview?sequencePreviewProtocol:undefined,recipeSignature:isPreview?previewRecipeSignature(studio.sequence):undefined,createdAt:Date.now(),controller:new AbortController(),activeChildren:new Set()};
        jobs.set(job.id,job);return true;
      },guideAudio);
      if(cached){cached.lastUsedAt=Date.now();res.json(publicJob(cached));await fs.rm(temporary,{recursive:true,force:true});return;}
      if(!job||shuttingDown)throw new Error('Render service is stopping');
      if(jobs.size>100)for(const [key,value] of jobs){if(jobs.size<=100)break;if(value.status!=='rendering'){jobs.delete(key);previewExtractors.delete(key);if(value.previewDir)await fs.rm(value.previewDir,{recursive:true,force:true});}}
      res.status(202).json({id:job.id,status:job.status,progress:0,stage:job.stage,profile:job.profile,createdAt:job.createdAt,previewProtocol:job.previewProtocol,recipeSignature:job.recipeSignature});
      const task=render(job,saved,temporary);
      inFlight.add(task);
      void task.then(()=>inFlight.delete(task),()=>inFlight.delete(task));
    }catch(e){if(job)jobs.delete(job.id);await fs.rm(temporary,{recursive:true,force:true});throw e;}
  }));
  app.get('/api/projects/:projectId/sequence/export/:jobId',route(async(req,res,id)=>{
    const key=req.params.jobId;
    const job=jobs.get(key);
    if(job?.projectId===id)return res.json(publicJob(job));
    if(process.env.MEDIAKIE_DESKTOP==='1'&&req.query.restore==='1'&&/^[a-f0-9-]{36}$/.test(key)){
      const current=await d.lock(id,()=>d.reconcile(id));
      const manifest=d.libraryUrl(id,`sequence-${key}.json`);
      const saved=current.assets.find(a=>a.sequenceManifestUrl===manifest);
      if(saved&&await fs.stat(await trustedFile(saved.url,id)).catch(()=>null)){
        const meta=JSON.parse(await fs.readFile(await trustedFile(manifest,id),'utf8'));
        return res.json({id:key,profile:meta.exportProfile,status:'completed',stage:'Completed',progress:100,url:saved.url,assetId:saved.id});
      }
      throw Object.assign(Error('Export was interrupted. Review your saved sequence and export again.'),{status:404});
    }
    throw Object.assign(new Error('Render not found. After a server restart, export again.'),{status:404});
  }));
  app.get('/api/projects/:projectId/sequence/export/:jobId/media',route(async(req,res,id)=>{
    const job=jobs.get(req.params.jobId);
    if(!job||job.projectId!==id||job.status!=='completed'||!job.previewDir)throw Object.assign(new Error('Preview unavailable. Build preview again.'),{status:404});
    if(!renderedCache&&Date.now()-(job.lastUsedAt||job.createdAt||0)>3600000){jobs.delete(job.id);previewExtractors.delete(job.id);await fs.rm(job.previewDir,{recursive:true,force:true});throw Object.assign(new Error('Preview expired. Build preview again.'),{status:410});}
    job.lastUsedAt=Date.now();res.setHeader('Cache-Control','private, max-age=3600');res.sendFile(path.join(job.previewDir,'preview.mp4'));
  }));
  app.get('/api/projects/:projectId/sequence/export/:jobId/frame',route(async(req,res,id)=>{
    const job=jobs.get(req.params.jobId);
    const time=typeof req.query.time==='string'&&req.query.time.trim()?Number(req.query.time):NaN;
    if(!job||job.projectId!==id||job.status!=='completed'||!job.previewDir||!Number.isFinite(time)||time<0||time>3600)throw Object.assign(new Error('Preview frame unavailable'),{status:404});
    job.lastUsedAt=Date.now();
    if(!previewExtractors.has(job.id))previewExtractors.set(job.id,createThumbnailer(path.join(job.previewDir,'frames')));
    const file=await previewExtractors.get(job.id)!(path.join(job.previewDir,'preview.mp4'),time,false,undefined,req.query.view==='cut');
    res.setHeader('Cache-Control','private, max-age=3600');res.sendFile(file);
  }));
  app.get('/api/projects/:projectId/sequence/export/:jobId/clip-frame',route(async(req,res,id)=>{
    const job=jobs.get(req.params.jobId);
    const index=typeof req.query.clip==='string'&&/^\d+$/.test(req.query.clip)?Number(req.query.clip):NaN;
    const time=typeof req.query.time==='string'&&req.query.time.trim()?Number(req.query.time):NaN;
    const duration=job?.clipDurations?.[index];
    if(!job||job.projectId!==id||job.status!=='completed'||!job.previewDir||duration===undefined||!Number.isFinite(time)||time<0||time>=duration)throw Object.assign(new Error('Clip frame unavailable'),{status:404});
    job.lastUsedAt=Date.now();
    if(!previewExtractors.has(job.id))previewExtractors.set(job.id,createThumbnailer(path.join(job.previewDir,'frames')));
    const file=await previewExtractors.get(job.id)!(path.join(job.previewDir,`clip-${index}.mp4`),time);
    res.setHeader('Cache-Control','private, max-age=3600');res.sendFile(file);
  }));
  app.post('/api/projects/:projectId/sequence/export/cancel-active',route(async(_req,res,id)=>{
    let canceled=0;
    for(const job of jobs.values()){
      if(job.projectId===id&&!job.previewKey&&job.status==='rendering'){
        job.status='canceled';
        job.stage='Canceled';
        job.error='Export canceled; no partial output was added.';
        job.controller.abort();
        killAllJobChildren(job);
        canceled++;
      }
    }
    res.json({ok:true,canceled});
  }));
  app.post('/api/projects/:projectId/sequence/export/:jobId/cancel',route(async(req,res,id)=>{
    const job=jobs.get(req.params.jobId);
    if(!job||job.projectId!==id){res.json({ok:true,status:'canceled'});return;}
    if(job.status==='rendering'){
      job.status='canceled';
      job.stage='Canceled';
      job.error='Export canceled; no partial output was added.';
      job.controller.abort();
      killAllJobChildren(job);
    }
    res.json({ok:true,...publicJob(job)});
  }));
  app.post('/api/projects/:projectId/sequence/compound-render',route(async(req,res,id)=>{
    const {revision,placementId}=req.body??{};
    if(typeof placementId!=='string'||!placementId)throw new Error('Choose a compound placement to render in place.');
    const temporary=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-compound-'));
    try{
      const {flat,renderStudio,picture,usedAssets,files}=await d.lock(id,async()=>{
        const data=await d.reconcile(id);
        if(revision!==data.revision)throw Object.assign(new Error('Project changed. Reload before rendering in place.'),{status:409});
        const studio=data.studio;
        if(!studio?.story)throw new Error('No story hierarchy found.');
        validateStudio(studio,data.assets);
        const placement=studio.story.placements.find(p=>p.id===placementId);
        if(!placement)throw new Error('Compound placement not found.');
        // Flatten only this placement (respecting nested trim & child compounds)
        const parentEntry=placement.parentSequenceId===sequenceIdentity(studio).id?studio.sequence:studio.savedSequences?.find(s=>s.id===placement.parentSequenceId)?.sequence;
        if(!parentEntry)throw new Error('Parent sequence not found.');
        const tempStudio=updateSequenceById(
          {...studio,story:{...studio.story,placements:[...studio.story.placements.filter(p=>p.parentSequenceId!==placement.parentSequenceId),{...placement,offsetFrames:0}]}},
          placement.parentSequenceId,
          {...structuredClone(parentEntry),clips:[],audio:[],overlays:[],titles:[],session:undefined,shooting:undefined,adjustments:[],trackStates:undefined},
        );
        const flat=flattenHierarchy(tempStudio,placement.parentSequenceId,undefined,{});
        const picture=Boolean(flat.sequence.clips.length||flat.sequence.overlays?.length||flat.sequence.titles?.length);
        const renderStudio={...tempStudio,sequence:flat.sequence};
        validateStudio(renderStudio,data.assets);
        const ids=[...new Set([...flat.sequence.clips,...flat.sequence.audio,...(flat.sequence.overlays||[])].map(c=>c.assetId).concat(sessionAssetIds(flat.sequence)))];
        const usedAssets=data.assets.filter(a=>ids.includes(a.id));
        const files=new Map<string,string>();
        for(const [i,a] of usedAssets.entries()){
          const source=await trustedFile(a.url,id,a.name);
          const target=path.join(temporary,`src-${i}${path.extname(source)}`);
          await fs.copyFile(source,target,fs.constants.COPYFILE_FICLONE);
          files.set(a.id,target);
        }
        return {flat,renderStudio,picture,usedAssets,files};
      });
      // Rendering may take minutes. Allow autosave, then check the revision again before publishing.
      let output:string;
      if(picture){
        const job:ExportJob={material:'compound',profile:'high',id:randomUUID(),projectId:id,status:'rendering',progress:0,controller:new AbortController(),activeChildren:new Set()};
        if(shuttingDown||app.locals.renderingProject(id))throw Error('Wait for the current render to finish.');
        res.once('close',()=>job.controller.abort());
        jobs.set(job.id,job);
        const task=render(job,{studio:renderStudio,assets:usedAssets,files,fingerprints:{},cameraOriginals:new Map()},temporary);
        inFlight.add(task);
        try{await task;}finally{inFlight.delete(task);jobs.delete(job.id);}
        if(job.status!=='completed')throw Error(job.error||'Compound render failed.');
        output=path.join(temporary,'compound.mp4');
      }else{
        const rendered=await renderPostDelivery({
          projectId:id,sequence:flat.sequence,assets:usedAssets,files,outputDir:path.join(temporary,'out'),
          includeMaster:false,ffmpegPath:await binary('ffmpeg'),ffprobePath:await binary('ffprobe'),
        });
        output=rendered.stems.find(s=>s.kind==='full-mix-pre-master')!.filePath;
      }
      const updated=await d.lock(id,async()=>{
        const data=await d.reconcile(id);
        if(!data.studio||data.revision!==revision)throw Object.assign(new Error('Project changed during render. Render again from the current edit.'),{status:409});
        const studio=data.studio;
        const placement=studio.story!.placements.find(p=>p.id===placementId)!;
        const fileName=`compound-${randomUUID()}.${picture?'mp4':'wav'}`;
        const destFile=path.join(d.libraryDir(id),fileName);
        await fs.copyFile(output,destFile);
        try{
          const stat=await fs.stat(destFile);
          const cacheAsset={
            id:'cmp_cache_'+randomUUID().slice(0,12),
            name:`Render in place · ${placement.label}`,
            kind:picture?'video' as const:'audio' as const,
            role:'other' as const,
            tags:['compound-cache'],
            url:d.libraryUrl(id,fileName),
            source:'generated' as const,
            createdAt:new Date().toISOString(),
            metadata:{bytes:stat.size,mimeType:picture?'video/mp4':'audio/wav',duration:timelineTotalDuration(flat.sequence),codec:picture?'h264':'pcm_f32le'},
          };
          const nextAssets=[cacheAsset,...data.assets];
          const nextStudio=renderCompoundInPlace(studio,placementId,cacheAsset.id,nextAssets);
          nextStudio.story!.placements.find(p=>p.id===placementId)!.renderInPlace!.playbackFps=flat.fps;
          validateStudio(nextStudio,nextAssets);
          const nextData={...data,revision:data.revision+1,assets:nextAssets,studio:nextStudio};
          await d.write(id,nextData);
          return nextData;
        }catch(error){await fs.unlink(destFile).catch(()=>{});throw error;}
      });
      res.json(updated);
    }finally{await fs.rm(temporary,{recursive:true,force:true});}
  }));
  app.post('/api/projects/:projectId/sequence/post-delivery',route(async(req,res,id)=>{
    const temporary=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-post-'));
    const stemsDir=path.join(temporary,'stems');
    const archive=path.join(temporary,'post-delivery.zip');
    try{
      const saved=await d.lock(id,async()=>{
        const data=await d.reconcile(id);
        if(req.body?.revision!==data.revision)throw Object.assign(new Error('Project changed. Reload before exporting.'),{status:409});
        if(!data.studio)throw new Error('Save a sequence first');
        validateStudio(data.studio,data.assets);
        const active=sequenceIdentity(data.studio);
        const hasNested=Boolean(data.studio.story?.placements.some(p=>p.parentSequenceId===active.id));
        const effectiveSequence=hasNested?flattenHierarchy(data.studio,active.id).sequence:data.studio.sequence;
        if(!effectiveSequence.clips.length&&!effectiveSequence.audio.length&&!(effectiveSequence.overlays?.length))throw new Error('Add clips or audio before exporting post delivery');
        const ids=[...new Set([...studioAssetIds(data.studio),...effectiveSequence.clips.map(c=>c.assetId),...effectiveSequence.audio.map(c=>c.assetId),...(effectiveSequence.overlays||[]).map(c=>c.assetId),...sessionAssetIds(effectiveSequence)])];
        const assets=data.assets.filter(a=>ids.includes(a.id));
        const files=new Map<string,string>();
        for(const [i,a] of assets.entries()){
          const source=await trustedFile(a.url,id,a.name);
          const target=path.join(temporary,`source-${i}${path.extname(source)}`);
          await fs.copyFile(source,target,fs.constants.COPYFILE_FICLONE);
          files.set(a.id,target);
        }
        return {studio:structuredClone(data.studio),effectiveSequence,resolved:storyPlayback(data.studio),assets,files};
      });
      const {studio,assets,files}=saved;
      const rendered=await renderPostDelivery({
        projectId:id,
        sequence:saved.effectiveSequence,
        resolved:saved.resolved,
        assets,
        files,
        outputDir:stemsDir,
        includeMaster:req.body?.includeMaster!==false,
        ffmpegPath:await binary('ffmpeg'),
        ffprobePath:await binary('ffprobe'),
      });
      await createPortablePostArchive({
        projectId:id,
        studio,
        assets,
        files,
        stems:rendered.stems,
        manifest:rendered.manifest,
        archivePath:archive,
      });
      res.download(archive,'post-delivery-stems.zip',()=>{void fs.rm(temporary,{recursive:true,force:true});});
    }catch(e){await fs.rm(temporary,{recursive:true,force:true});throw e;}
  }));
  app.post('/api/projects/:projectId/sequence/delivery',route(async(req,res,id)=>{
    const temporary=await fs.mkdtemp(path.join(d.scratch??os.tmpdir(),'studio-delivery-'));const archive=path.join(temporary,'delivery.zip');
    try{
      const saved=await snapshot(id,req.body?.revision,temporary);const {studio,assets,files}=saved;const manifest:any={schemaVersion:1,projectId:id,studio,assets,files:[]};
      for(const [i,c] of studio.sequence.clips.entries()){const a=assets.find(a=>a.id===c.assetId)!;const shot=studio.shots.find(s=>s.id===c.shotId);const name=`${String(i+1).padStart(3,'0')}-${(shot?.title||a.name).replace(/[^\p{L}\p{N}_-]/gu,'_').slice(0,70)}${path.extname(files.get(a.id)!)}`;await fs.copyFile(files.get(a.id)!,path.join(temporary,name));manifest.files.push({file:name,clip:c,assetId:a.id});}
      for(const [i,ov] of (studio.sequence.overlays||[]).entries()){const a=assets.find(a=>a.id===ov.assetId)!;const name=`overlay-${String(i+1).padStart(3,'0')}-${a.name.replace(/[^\p{L}\p{N}_-]/gu,'_').slice(0,60)}${path.extname(files.get(a.id)!)}`;await fs.copyFile(files.get(a.id)!,path.join(temporary,name));manifest.files.push({file:name,overlay:ov,assetId:a.id});}
      for(const [i,c] of studio.sequence.audio.entries()){const a=assets.find(a=>a.id===c.assetId)!;const name=`audio-${i+1}${path.extname(files.get(a.id)!)}`;await fs.copyFile(files.get(a.id)!,path.join(temporary,name));manifest.files.push({file:name,audio:c,assetId:a.id});}
      await fs.writeFile(path.join(temporary,'manifest.json'),JSON.stringify(manifest,null,2));
      await writeArchive(archive,['manifest.json',...manifest.files.map((f:any)=>f.file)].map(name=>path.join(temporary,name)));
      res.download(archive,'production-delivery.zip',()=>{void fs.rm(temporary,{recursive:true,force:true});});
    }catch(e){await fs.rm(temporary,{recursive:true,force:true});throw e;}
  }));
}
