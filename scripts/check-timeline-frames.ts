import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createThumbnailer,createSceneAnalyzer} from '../providers/thumbnails';
import {timelineFilmstrip,timelineRuler,sequenceSceneMarkers} from '../src/models/sequence';
import {cancelMediaScrub,hasPendingMediaScrub,seekPreviewMedia} from '../src/models/scrubMedia';

// A slow WebView decoder should finish its current seek, then go directly to
// the newest target. A late seeked event must never undo a release or play.
{
  const writes:number[]=[];
  let position=0;
  const decoder=Object.assign(new EventTarget(),{paused:true,readyState:2,seeking:false});
  const media=decoder as HTMLMediaElement;
  Object.defineProperty(decoder,'currentTime',{
    get:()=>position,
    set:(time:number)=>{writes.push(time);position=time;decoder.seeking=true;},
  });
  const complete=()=>{decoder.seeking=false;decoder.dispatchEvent(new Event('seeked'));};
  for(const time of [7,6,5,4])seekPreviewMedia(media,time,true);
  assert.deepEqual(writes,[7]);
  complete();
  assert.deepEqual(writes,[7,4]);
  seekPreviewMedia(media,3,true);
  seekPreviewMedia(media,2,false);
  complete();
  assert.deepEqual(writes,[7,4,2]);
  seekPreviewMedia(media,6,true);
  seekPreviewMedia(media,5,true);
  decoder.paused=false;
  complete();
  assert.equal(writes.at(-1),6);
  decoder.paused=true;
  seekPreviewMedia(media,1,true);
  seekPreviewMedia(media,0,true);
  cancelMediaScrub(media);
  complete();
  assert.deepEqual(writes,[7,4,2,6,1]);

  // WKWebView can acknowledge an early seek with a reset to frame zero.
  // Retry only the final destination, once, even if loadeddata also fires.
  decoder.readyState=1;
  seekPreviewMedia(media,3,true);
  seekPreviewMedia(media,2.5,true);
  seekPreviewMedia(media,2,false);
  assert.equal(hasPendingMediaScrub(media),true);
  assert.deepEqual(writes.slice(-2),[3,2]);
  decoder.readyState=4;
  position=0;
  complete();
  decoder.dispatchEvent(new Event('loadeddata'));
  complete();
  assert.deepEqual(writes.slice(-3),[3,2,2]);
  assert.equal(hasPendingMediaScrub(media),false);
  decoder.readyState=1;
  seekPreviewMedia(media,1.5,false);
  decoder.seeking=false;
  decoder.readyState=2;
  position=0;
  decoder.dispatchEvent(new Event('loadeddata'));
  assert.equal(position,1.5);
  assert.equal(hasPendingMediaScrub(media),false);
  complete();
  decoder.readyState=1;
  seekPreviewMedia(media,1,false);
  cancelMediaScrub(media);
  decoder.readyState=4;
  position=0;
  complete();
  decoder.dispatchEvent(new Event('loadeddata'));
  assert.equal(position,0);
}

const clip={id:'a',assetId:'video',start:0.5,end:2,volume:1};
const fps=24,zoom=fps*80;
const tiles=timelineFilmstrip(clip,0,zoom,fps,{left:0,width:640});
assert.equal(tiles[0].sourceTime,0.5);
assert.equal(tiles[0].width,80);
assert.equal(tiles[1].sourceTime,0.5+1/fps);
assert.equal(tiles[1].timelineTime,1/fps);
const range=timelineFilmstrip({...clip,start:10,end:1000},20,zoom,fps,{left:200000,width:800});
assert.ok(range.length>0&&range.length<=16,'Only visible frames and a small prefetch margin');
assert.ok(range[0].sourceTime>10);
assert.equal(timelineFilmstrip(clip,20,zoom,fps,{left:0,width:500}).length,0);
const ruler=timelineRuler(3600,zoom,fps,{left:200000,width:800});
assert.equal(ruler.step,1/fps);
assert.ok(ruler.ticks.length<=15);
assert.equal(timelineRuler(3600,zoom,30,{left:200000,width:800}).step,2/30);
const markers=sequenceSceneMarkers([clip,{...clip,id:'b',start:1.5,end:2.5}],{video:[0,0.5,1,1.8,2,2.3,3]});
assert.deepEqual(markers.map(m=>[m.clipId,Number(m.time.toFixed(3))]),[['a',0.5],['a',1.3],['b',1.8],['b',2],['b',2.3]]);
console.log('Frame-scale ruler, trimmed source coordinates, visible-range tiles and cut remapping passed.');

const run=promisify(execFile);
const binary=process.env.FFMPEG_PATH||await fs.access('/opt/homebrew/bin/ffmpeg').then(()=>'/opt/homebrew/bin/ffmpeg').catch(()=>'ffmpeg');
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-timeline-frames-'));
try{
 await run(binary,['-version']);
 const video=path.join(dir,'two-scenes.mp4');
 await run(binary,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=black:s=320x180:r=24:d=1','-f','lavfi','-i','color=c=white:s=320x180:r=24:d=1','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0','-pix_fmt','yuv420p','-y',video]);
 const thumbnail=createThumbnailer(path.join(dir,'frames'));
 const before=await thumbnail(video,23/24),after=await thumbnail(video,1);
 assert.notEqual(before,after);
 const brightness=async(filename:string)=>{const {stdout}=await run(binary,['-hide_banner','-loglevel','error','-i',filename,'-vf','scale=1:1','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:'buffer'});return stdout[0];};
 assert.ok(await brightness(before)<30,'Last black frame before the cut');
 assert.ok(await brightness(after)>220,'First white frame exactly at the cut');
 const cached=(await fs.stat(after)).mtimeMs;
 assert.equal(await thumbnail(video,1),after);assert.equal((await fs.stat(after)).mtimeMs,cached);
 assert.notEqual(await thumbnail(video),after,'Poster cache is separate');
 const vfr=path.join(dir,'held-frame.mp4');
 await run(binary,['-v','error','-i',video,'-vf',"select='not(between(n,23,25))'",'-fps_mode','vfr',vfr]);
 const held=await Promise.all([22/24,23/24,1,25/24,26/24,27/24].map(time=>thumbnail(vfr,time,'frame')));
 const colors=await Promise.all(held.map(brightness));
 assert.ok(colors.slice(0,4).every(value=>value<30),'A VFR frame must stay on screen until the next PTS');
 assert.ok(colors.slice(4).every(value=>value>220),'First frame after a VFR hold');
 assert.equal(await thumbnail(vfr,1,'frame'),held[2]);
 await assert.rejects(thumbnail(vfr,0.1,'frame',()=>false),/Viewport changed/);
 await assert.rejects(()=>thumbnail(video,-1));
 const analyze=createSceneAnalyzer(path.join(dir,'scenes'));
 const cuts=await analyze(video);assert.equal(cuts.length,1);
 assert.ok(Math.abs(cuts[0]-1)<1/24);
 assert.deepEqual(await analyze(video),cuts);
 console.log('Real FFmpeg adjacent frames, timestamp cache and scene-change detection passed.');
}finally{await fs.rm(dir,{recursive:true,force:true});}
