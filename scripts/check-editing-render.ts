import {transferEditing} from './portable-editing';
import {stackTracks,unstackTracks} from '../src/models/audition';
import {keepImportedPrompt,sessionShooting} from '../src/models/sessionShooting';
import {writeKey} from '../src/models/automation';
import {automationSlice} from '../src/models/automation';
import {splitSequence} from '../src/models/sequence';
import {gapFrame} from '../src/models/gapFrames';
import {renderGapFrame} from '../providers/gap-frames';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {installProductionExport} from '../providers/production-export';
import {emptyStudio,type ProductionLibrary,type ProductionSequence} from '../src/models/assets';
import {editingFixture,fiveTakes} from './editing-fixture';
import {replaceClip,attributes} from '../src/models/editing';

const run=promisify(execFile);
const ffmpeg=process.env.FFMPEG_PATH||await fs.access('/opt/homebrew/bin/ffmpeg').then(()=>'/opt/homebrew/bin/ffmpeg').catch(()=>'ffmpeg');
const root=await fs.mkdtemp(path.join(os.tmpdir(),'kai-editing-'));
let library=path.join(root,'outbox','projects','default','library');
const {q,assets}=editingFixture();
const filename=(id:string)=>path.join(library,path.basename(assets.find(a=>a.id===id)!.url));
const logos=['111101101101111','010110010010111','111001111100111','111001111001111','101101111001001','111100111001111','111100111101111','111001001001001','111101111101111','111101111001111'];
// Human-readable source numbers and a machine-readable 8-bit index, plus registration marks.
async function video(id:string,frames:number,frequency:number,gray:number){
  const raw=Buffer.alloc(160*90*frames,gray);
  const box=(f:number,x:number,y:number,w:number,h:number,v=255)=>{
    for(let i=y;i<y+h;i++){const start=f*14400+i*160+x;raw.fill(v,start,start+w);}
  };
  for(let f=0;f<frames;f++){
    for(const x of [8,144])for(const y of [8,74])box(f,x,y,8,8);
    box(f,34,22,8,30,0);
    for(let i=0;i<8;i++)box(f,40+i*10,62,8,6,f&(1<<i)?255:0);
    [...String(f).padStart(3,'0')].forEach((n,i)=>[...logos[Number(n)]].forEach((v,j)=>{
      if(v==='1')box(f,54+i*18+(j%3)*4,34+Math.floor(j/3)*4,4,4);
    }));
  }
  const input=path.join(root,id+'.gray');
  await fs.writeFile(input,raw);
  await run(ffmpeg,['-v','error','-f','rawvideo','-pixel_format','gray','-s','160x90','-r','24','-i',input,
    '-f','lavfi','-i','sine=frequency='+frequency+':sample_rate=48000:duration='+frames/24,
    '-c:v','libx264','-pix_fmt','yuv420p','-crf','10','-c:a','aac','-b:a','192k',filename(id)]);
}
async function read(file:string,audio=false){
  return (await run(ffmpeg,['-v','error','-i',file,...(audio?['-vn','-ar','48000','-ac','1','-f','f32le']:
    ['-an','-vf','scale=160:90,format=gray','-f','rawvideo']),'-'],{encoding:'buffer',maxBuffer:32e6})).stdout;
}
function tone(pcm:Buffer,hz:number,start:number,duration=.4){
  let sin=0,cos=0;
  const n=Math.round(duration*48000);
  for(let i=0;i<n;i++){
    const value=pcm.readFloatLE((Math.round(start*48000)+i)*4),angle=i*2*Math.PI*hz/48000;
    sin+=value*Math.sin(angle);cos+=value*Math.cos(angle);
  }
  return 2*Math.hypot(sin,cos)/n;
}
const pixel=(pixels:Buffer,frame:number,x:number,y:number)=>pixels[frame*14400+160*y+x];
const indexAt=(pixels:Buffer,f:number)=>Array.from({length:8},(_,i)=>pixel(pixels,f,44+10*i,65)>127?1<<i:0).reduce((a,b)=>a+b,0);
try{
  await fs.mkdir(library,{recursive:true});
  for(const [i,id] of ['A','B','C','B2','B3','B4','B5','B6'].entries())
    await video(id,Math.round(assets[i].metadata.duration!*24),300+180*i,35+i*24);
  for(const [id,d,signal] of [['dx',5,'sine=frequency=1860:sample_rate=48000'],['click',.25,'aevalsrc=if(eq(n\\,0)\\,0.4\\,0):s=48000']] as const)
    await run(ffmpeg,['-v','error','-f','lavfi','-i',signal,'-t',String(d),'-c:a','pcm_s16le',filename(id)]);
  await run(ffmpeg,['-v','error','-f','lavfi','-i','color=white:s=160x90','-frames:v','1',filename('ref')]);
  let data:ProductionLibrary={schemaVersion:1,revision:1,studio:{...emptyStudio(),sequence:q},assets};
  const handlers=new Map<string,Function>();
  const app={locals:{},post:(routes:string|string[],fn:Function)=>{for(const r of [routes].flat())handlers.set('POST '+r,fn);},
    get:(r:string,fn:Function)=>handlers.set('GET '+r,fn)};
  installProductionExport(app as any,{scratch:root,cacheDir:path.join(root,'cache'),projectId:x=>x==='test'?'test':null,
    libraryDir:()=>library,libraryUrl:(_id,file)=>'/library/'+file,resolveFile:url=>path.join(library,path.basename(url)),
    lock:async(_id,task)=>task(),reconcile:async()=>data,write:async(_id,next)=>{data=next;}});
  const call=async(method:string,route:string,body:any={},jobId?:string,query:any={})=>{
    const handler=handlers.get(method+' /api/projects/:projectId/sequence/'+route)!;
    let status=200,result:any;
    const res={status(code:number){status=code;return this;},json(value:any){result=value;return this;},setHeader(){},sendFile(file:string){result=file;},send(value:any){result=value;}};
    await handler({path:'/api/projects/test/sequence/'+route,params:{projectId:'test',jobId},body,query},res);
    assert.ok(status<400,route+' '+JSON.stringify(result).slice(0,300));
    return result;
  };
  async function render(sequence:ProductionSequence,preview=true){
    data={...data,revision:data.revision+1,studio:{...emptyStudio(),sequence}};
    const {id}=await call('POST',preview?'preview':'export',{revision:data.revision,sequence});
    for(let i=0;i<1500;i++){
      const job=await call('GET','export/:jobId',{},id);
      if(job.status==='rendering'){await new Promise(r=>setTimeout(r,40));continue;}
      assert.equal(job.status,'completed',JSON.stringify(job));
      const file=preview?await call('GET','export/:jobId/media',{},id):path.join(library,path.basename(job.url));
      return {id,file,pixels:await read(file),pcm:await read(file,true)};
    }
    throw Error('Timed out rendering '+id);
  }
  const replacement=replaceClip(q,'B',assets[3],assets,{keep:attributes,pictureOnly:true,mode:'From End'}).sequence;
  for(const preview of [true,false]){
    const {id,pixels,pcm}=await render(replacement,preview);
    if(preview)for(const f of [71,72,119,120]){
      const frame=await call('GET','export/:jobId/frame',{},id,{time:String(f/24),view:'cut'});
      assert.ok(frame.endsWith('.png'));
      const decoded=await read(frame);
      assert.equal(indexAt(decoded,0),indexAt(pixels,f),'Composite at '+f);
      assert.equal(await call('GET','export/:jobId/frame',{},id,{time:String(f/24),view:'cut'}),frame);
    }
    assert.equal(pixels.length,240*14400);
    assert.deepEqual([71,72,96,119,120].map(f=>indexAt(pixels,f)),[95,24,48,71,24]);
    assert.ok(pixel(pixels,96,25,30)>90,'Expected B2 picture');
    assert.ok(tone(pcm,480,3.5)>.04&&tone(pcm,840,3.5)<.005&&tone(pcm,1860,3.5)>.04,'Keep B audio and DX, mute B2');
    console.log(preview?'Preview':'Export','• 240 numbered frames, both cuts, B2 picture + original B and Dialogue verified.');
  }
  const {chosen,rows}=fiveTakes(q,assets);
  const shot3=sessionShooting(chosen,'B',assets,undefined,rows[2].id).shot;
  const ready=keepImportedPrompt(chosen,shot3,'Edited Take 3');
  const parked=stackTracks({...q,overlays:[{id:'parked',assetId:'B2',start:0,end:1,offset:3.5,volume:.5,disabled:true}]},
    ['B','parked'],assets,'Overlap');
  const moved=await transferEditing(root,ready,assets,[parked]);
  library=moved.library;
  const takes=moved.copy.studio!.sequence;
  assert.equal(sessionShooting(takes,'B',moved.copy.assets,undefined,rows[2].id).plan.directorState?.directionText,'Edited Take 3');
  assert.equal(unstackTracks(moved.copy.studio!.savedSequences![0].sequence,'B').overlays![0].disabled,true);
  for(const preview of [true,false]){
    const {pixels,pcm}=await render(takes,preview);
    assert.deepEqual([71,72,96,119,120].map(f=>indexAt(pixels,f)),[95,24,48,71,24]);
    assert.ok(Math.abs(pixel(pixels,96,25,30)-155)<7,'Take 3 picture');
    assert.ok(tone(pcm,1560,3.5)>.04&&tone(pcm,1860,3.5)>.04,'Take 5 audio + original Dialogue');
    for(const f of [480,840,1200,1380])assert.ok(tone(pcm,f,3.5)<.005,'Leaking '+f+' Hz');
    console.log(preview?'Preview':'Export','• Take 3 pixels, Take 5 audio, original Dialogue, C at 120 verified.');
  }
  const shot={...q.clips[0],assetId:'B2',start:0,end:2,matchPrevious:false,anchorX:-12,anchorY:8,flipX:true};
  for(const [lane,a,b] of [['scale',.85,1.24],['rotation',-12,44],['cropTop',4,20],['opacity',1,.6],['x',-4,18]] as const){
    Object.assign(shot,writeKey(shot,lane,{time:0,value:a,curve:lane==='x'?'Hold':[.15,.5,.6,.8]},24));
    Object.assign(shot,writeKey(shot,lane,{time:1,value:b},24));
  }
  const test={...q,clips:[shot],audio:[]};
  const motion=await render(test);
  const split=await render({...test,clips:splitSequence([shot],.375,24)},false);
  const mae=(a:Buffer,b:Buffer,f:number,g:number)=>{
    let sum=0;
    for(let i=0;i<14400;i++)sum+=Math.abs(a[f*14400+i]-b[g*14400+i]);
    return sum/14400;
  };
  for(const f of [0,6,8,9,12,18,23,24,47]){
    const clip={...shot,...automationSlice(shot,f/24),start:f/24};
    const edge=gapFrame({...test,clips:[clip]},assets,clip,0,false);
    const image=await renderGapFrame(ffmpeg,filename('B2'),edge);
    const name=path.join(root,'frame.png');await fs.writeFile(name,image.buffer);
    const reference=await read(name);
    const err=mae(motion.pixels,reference,f,0),splitErr=mae(motion.pixels,split.pixels,f,f);
    assert.ok(err<2.8&&splitErr<2.8,'Geometry mismatch at '+f+' gap '+err+' split '+splitErr);
  }
  const overlay=await render({...test,clips:[{...q.clips[0],end:3}],overlays:[{...shot,id:'layer',offset:0,track:1}]});
  assert.ok(pixel(overlay.pixels,0,1,1)>20,'Transformed V3 uncovered pixel should reveal V1');
  for(const preview of [true,false]){
    const under=await render({...test,clips:[{...q.clips[0],end:3,opacity:.5,matchPrevious:false}],
      overlays:[{...shot,visualKeys:undefined,keyframes:undefined,flipX:false,anchorX:0,anchorY:0,id:'bed',track:-1,offset:0}]},preview);
    const level=pixel(under.pixels,24,25,30);
    assert.ok(level>60&&level<83,'V1 at 50% should reveal B1, was '+level);
  }
  console.log('Animated affine, crop, anchor, flip and opacity • 9 rendered frames vs gap PNG and split export, V3 alpha passed.');
}finally{await fs.rm(root,{recursive:true,force:true});}
