import type {Express} from 'express';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
import {sequenceIdentity} from '../src/models/namedSequences';
import {validateStudio} from '../src/models/production';
import {checkMotionDocument,sourceAssetIds} from '../src/models/motionDocument';
import {applyMotion,defaultCue,motionDimensions} from '../src/models/motion';
import {motionProfiles,motionOutput,motionShots,replaceableOverlays,type MotionIntent} from '../src/models/motionRender';
import {cueAssetIds,fields} from '../src/models/motionData';
import {frameCues} from '../src/models/motionTrack';
import {chartLayout} from '../src/components/motion/chartLayout';
import {fpsExact,fpsRational} from '../src/models/timebase';
import {guardLocalEngine,motionDigest} from './motion-sources';
import {hashFile,sha256} from './engine-files';
import {projectScope,type EngineStore,type RenderResult,type engineRoutes} from './engine-jobs';
import {failure,runEngine,trustedMediaTools,type Work} from './engine-worker';
import {bundledEngineTools} from './engine-tool-pins';
import {enabledPack,motionPack,legacyMotionPack,packStamp,verifiedTree,type InstalledPack,type PackAdapter} from './engine-packs';
import {captureFrames} from './engine-capture';
import {encode,mediaInput,projectInput,validateMovie,type Tools} from './engine-media';

const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const framework='/Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Framework.framework/Versions/Current/Google Chrome Framework';
const mb=1024*1024;
async function dependencies(){
  const [tools,browser,lib,node]=await Promise.all([trustedMediaTools(),hashFile(chrome),hashFile(framework,750*mb),
    hashFile(await fs.realpath(process.execPath))]);
  if(browser!=='e0c92936cb30387f11e6e008f8b488c32fdc806ca8b322ad3860b0c6eec2c468'||
    lib!=='1e6862848fc47c7aeb2057ade0255cb310282029927a477b69516519d20576e4'||
    !['8288454af1db13d1d230cc32cf3b1fe063dfdac2884aaa18bace16ee75b19ed9',
      bundledEngineTools.node].includes(node))
    throw failure('Use a verified Chrome and Node build.',503);
  return sha256([tools.stamp,browser,lib,node].join('/'));
}
async function capture(pack:InstalledPack,work:Work,input:{frames:unknown[];[key:string]:unknown}){
  const data=JSON.stringify(input);
  if(Buffer.byteLength(data)>20*mb)throw failure('Reduce the number of layers or frames.');
  await captureFrames(work,data,input.frames.length,(attempt,timeout,onLine)=>
    runEngine(process.execPath,['--max-old-space-size=384',path.join(pack.root,'capture.mjs')],attempt,{
      timeout,browser:true,maxDisk:550*mb,onLine,
      env:{PRODUCER_HEADLESS_SHELL_PATH:chrome,HYPERFRAMES_CHROME_SANDBOX:'1'},
    }),async()=>{
    await verifiedTree(pack.root,pack);
    if(pack.stamp!==packStamp(pack,await dependencies()))
      throw failure('Runtime changed during verification.',409);
  });
}
const pngInput=(rate:string)=>['-protocol_whitelist','file,pipe','-f','image2pipe','-framerate',rate,'-c:v','png','-i','frames.pngs'];
const movieArgs=(frames:number)=>['-map_metadata','-1','-frames:v',String(frames),'-an','-c:v','libx264','-threads','3','-crf','18',
  '-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart'];
export const motionAdapter:PackAdapter={
  releases:[motionPack,legacyMotionPack],dependencies,
  async smoke(rt,work){
    const tools=await trustedMediaTools();
    const rate={num:24,den:1};
    await capture(rt,work,{width:320,height:180,frames:Array.from({length:4},()=>[defaultCue('title',4,'Motion ทดสอบ')]),
      rate,images:[],profile:'preview'});
    await encode(tools,[...pngInput('24'),...movieArgs(4),'test.mp4'],work,30000);
    await validateMovie(tools,work,path.join(work.dir,'test.mp4'),{width:320,height:180,frames:4,rate,codec:'h264'});
  }
};
function sourceFor(library:ProductionLibrary,id:string,intent:MotionIntent){
  if(!fields(intent,['id','revision','rowId','profile'])||!motionProfiles.includes(intent.profile))throw failure('Invalid motion render.');
  const v=library.motionSources?.find(x=>x.id===intent.id&&x.revision===intent.revision);
  const row=v?.document.rows.find(r=>r.id===intent.rowId&&r.included&&r.cues.length);
  if(!row||!v||!motionAdapter.releases.some(p=>p.version===v.sdk)||motionDigest(v.document)!==v.digest)throw failure('Reopen the original source.',409);
  try{checkMotionDocument(v.document,id,library);}catch{throw failure('Check the source and its local media.',409);}
  return {row,v};
}
async function motionPlan(d:EngineStore,id:string,data:ProductionLibrary,intent:MotionIntent,rt:InstalledPack){
  const {row,v}=sourceFor(data,id,intent);
  if(v.sdk!==rt.version)throw failure('Use the matching runtime or save a new source revision with the current SDK.',409);
  const inputs=await Promise.all(sourceAssetIds([row]).map(async key=>{
    try{return await projectInput(d,id,data.assets.find(a=>a.id===key),512*mb);}
    catch{throw failure('Source media changed.',409);}
  }));
  const {profile}=intent,fps=v.document.fps;
  return {row,digest:v.digest,intent:{id:v.id,revision:v.revision,rowId:row.id,profile},inputs,fps,baseRevision:data.revision,
    output:motionOutput(motionDimensions((data.studio??emptyStudio()).sequence),row.frames,fps,profile)};
}
type Plan=Awaited<ReturnType<typeof motionPlan>>;
async function background(plan:Plan,tools:Tools,work:Work){
  const {row:{picture},inputs,fps,output:{width,height,rate}}=plan;
  const clock=rate.num+'/'+rate.den;
  if(picture.kind==='matte')return {args:['-f','lavfi','-i','color=c=0x'+picture.color.slice(1)+':size='+width+'x'+height+':rate='+clock],filter:'setsar=1'};
  if(picture.kind!=='media')throw failure('Choose a local picture.');
  const media=inputs.find(a=>a.id===picture.assetId);
  const args=await mediaInput(tools,work,media);
  const video=media.kind==='video';
  return {args:[...args,...(video?['-ss',String(picture.inFrame/fpsExact(fps))]:[]),'-i',media.file],
    filter:'setpts=(PTS-STARTPTS)/'+(video?picture.speed??1:1)+',scale='+width+':'+height+
      ':force_original_aspect_ratio=decrease,pad='+width+':'+height+':(ow-iw)/2:(oh-ih)/2,setsar=1,tpad=stop_mode=clone:stop_duration='+(video?'0.15':'13')+',fps='+clock};
}
async function render(plan:Plan,rt:InstalledPack,work:Work,jobId:string):Promise<RenderResult>{
  const {row,inputs,output,intent,fps}=plan,{width,height,frames,rate}=output;
  const {profile}=intent,alpha=profile==='alpha'||profile==='webm',vp9=profile==='webm';
  const clock=rate.num+'/'+rate.den,tools=await trustedMediaTools();
  const images=[];
  for(const id of new Set(cueAssetIds(row.cues))){
    const pic=inputs.find(i=>i.id===id);
    if(pic?.kind!=='image')throw failure('Select a local still image.');
    const pixels=await encode(tools,[...await mediaInput(tools,work,pic),'-i',pic.file,'-frames:v','1',
      '-vf','scale=160:160:force_original_aspect_ratio=increase,crop=160:160','-pix_fmt','rgba','-f','rawvideo','pipe:1'],work,15000);
    if(pixels.length!==160*160*4)throw failure('Could not read image.');
    images.push([id,pixels.toString('base64')]);
  }
  const plate=await background(plan,tools,work);
  const indices=Array.from({length:frames},(_,i)=>Math.min(row.frames-1,Math.round(i*fpsExact(fps)*rate.den/rate.num)));
  await capture(rt,work,{...output,profile,indices,sourceRate:fpsRational(fps),images,
    frames:indices.map(i=>frameCues(row.cues,i).map(c=>c.data?{...c,layout:chartLayout(c,width,height)}:c))});
  const extension=vp9?'webm':alpha?'mov':'mp4';
  const file=path.join(work.dir,'output.'+extension);
  work.progress('Encoding',72);
  if(alpha){
    await encode(tools,[...pngInput(clock),'-map_metadata','-1','-an','-frames:v',String(frames),'-threads','3',
      ...(vp9?['-c:v','libvpx-vp9','-pix_fmt','yuva420p','-auto-alt-ref','0','-deadline','good','-cpu-used','4','-b:v','0','-crf','20']:
        ['-c:v','prores_ks','-profile:v','4444','-pix_fmt','yuva444p10le','-alpha_bits','16']),file],work);
  }
  work.progress('Compositing',84);
  const preview=alpha?path.join(work.dir,'proxy.mp4'):file;
  const proxy=alpha?motionOutput({width,height},row.frames,fps,'draft'):output;
  await encode(tools,[...(alpha?[...(vp9?['-c:v','libvpx-vp9']:[]),'-i',file]:pngInput(clock)),...plate.args,
    '-filter_complex','[1:v]'+plate.filter+'[bg];[bg][0:v]overlay=shortest=1:format=auto,scale='+proxy.width+':'+proxy.height+
      (alpha?',tpad=stop_mode=clone:stop_duration=0.1,fps=24':'')+',format=yuv420p[out]','-map','[out]',...movieArgs(proxy.frames),preview],work);
  work.progress('Verifying output',94);
  const metadata=await validateMovie(tools,work,file,{...output,codec:vp9?'vp9':alpha?'prores':'h264'});
  if(alpha)await validateMovie(tools,work,preview,{...proxy,codec:'h264'});
  await fs.unlink(path.join(work.dir,'frames.pngs'));
  return {file,preview,extension,asset:{name:('Motion · '+row.title+' · v'+intent.revision+' · '+profile).slice(0,180),
    kind:'video',role:'video',tags:['Motion','HyperFrames',profile],metadata,
    motionRender:{version:1,jobId,stamp:rt.stamp,engine:rt.version,...intent,frames,fps:rate,
      digest:plan.digest,baseRevision:plan.baseRevision,inputs:inputs.map(({id,digest})=>({id,digest}))}}};
}
export function installHyperframes(app:Express,d:EngineStore,install:ReturnType<typeof engineRoutes>){
  install({name:'motion-render',runtime:()=>enabledPack(d.dataDir,motionAdapter),
    plan:(id,data,intent,rt)=>motionPlan(d,id,data,intent as MotionIntent,rt),
    render:(_id,p,rt,work,jobId)=>render(p,rt,work,jobId)});
  app.post('/api/projects/:projectId/production/motion-render/apply',async(req,res)=>{
    try{
      guardLocalEngine(req,res);
      const id=d.projectId(req.params.projectId),b=req.body;
      const edit=b?.overlayId!==undefined;
      if(!d.desktop||!id||!fields(b,['projectId','revision','sequenceId','assetId',edit?'overlayId':'clipId'])||id!==b.projectId)
        throw failure('Check the selected project and shot.');
      const identity=await projectScope(d,id);
      const result=await d.lock(id,async()=>{
        const data=await d.read(id),studio=data.studio,q=studio?.sequence;
        if(!q||data.revision!==b.revision||sequenceIdentity(studio).id!==b.sequenceId||identity!==await projectScope(d,id))
          throw failure('Project changed. Review the source again.',409);
        const asset=data.assets.find(a=>a.id===b.assetId),r=asset?.motionRender;
        if(!r||r.profile!=='alpha'||asset.kind!=='video'||asset.metadata.codec!=='prores'||!asset.contentDigest||
           !asset.url.endsWith('.mov')||!asset.url.startsWith(d.libraryUrl(id,'')))throw failure('Select a ProRes overlay.');
        const {v,row}=sourceFor(data,id,{id:r.id,revision:r.revision,rowId:r.rowId,profile:r.profile});
        const old=edit&&replaceableOverlays(q,data.assets,asset.id).find(o=>o.id===b.overlayId);
        const shot=!edit&&motionShots(q,row.frames).find(x=>x.clip.id===b.clipId);
        if(r.digest!==v.digest||r.frames!==row.frames)throw failure('Reopen the original source.',409);
        if(edit&&!old)throw failure('Select an unlocked overlay from the same source.',409);
        if(!edit&&!shot)
          throw failure('Select an unlocked shot long enough for this overlay.');
        await projectInput(d,id,asset,250*mb);
        const target=old?{clipId:old.id,offsetFrame:Math.round(old.offset*q.fps),edit:true}:
          {clipId:shot.clip.id,offsetFrame:Math.round(shot.offset*q.fps),edit:false};
        const next=applyMotion(q,target,row.cues,asset.id,'motion_'+randomUUID(),edit?undefined:row.frames);
        const updated={...data,revision:data.revision+1,studio:{...studio,sequence:next.sequence}};
        validateStudio(updated.studio,updated.assets);
        await d.write(id,updated);
        return updated;
      });
      res.json(result);
    }catch(e:any){res.status(e.status||422).json({error:e.status?e.message:'Check the shot and free an unlocked overlay track.'});}
  });
}
