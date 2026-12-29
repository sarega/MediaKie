import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {ffmpeg} from '../providers/thumbnails';
import {renderGapFrame} from '../providers/gap-frames';
import {alignBridge,matchSize as n} from '../providers/sequence-match';
import {gapFrame,bridgeCorrection} from '../src/models/gapFrames';
import {emptyStudio,type ProductionAsset} from '../src/models/assets';
import {applyFitToGap} from '../src/models/shootingPhaseC';

const binary=await ffmpeg(),dir=await mkdtemp(join(tmpdir(),'mk-gap-'));
try{
 const url=join(dir,'cut.mp4');
 execFileSync(binary,['-v','error','-f','lavfi','-i','color=c=black:s=320x180:r=30:d=1','-vf',
 "drawbox=color=white:t=fill:enable='eq(n,29)',drawbox=x=0:y=0:w=24:h=180:color=white:t=fill",
 '-c:v','libx264','-pix_fmt','yuv420p',url]);
 const q=emptyStudio().sequence;
 q.fps=30;q.resolution='1080p';
 const clip={id:'left',start:0,end:29/30,assetId:'asset',volume:1};
 const assets=[{id:'asset',url,kind:'video',metadata:{duration:1}} as ProductionAsset];
 q.clips=[clip,{...clip,id:'right',offset:59/30,locked:true}];
 const frame=gapFrame(q,assets,clip,0,true);
 assert(Math.abs(frame.time-28/30)<1e-6);
 const sample=async(f:typeof frame)=>(await renderGapFrame(binary,url,f,true)).buffer;
 const before=await sample(frame);
 assert(before[5]>230&&before[n/2]<20,'wrong outgoing frame');
 assert((await sample({...frame,time:29/30}))[n/2]>230,'wrong file tail');
 const zoom=gapFrame(q,assets,{...clip,keyframes:[{time:0,x:0,y:0,scale:1},{time:28/30,x:0,y:0,scale:1.25}]},0,true);
 assert.equal(zoom.scale,1.25);
 assert((await sample(zoom))[5]<20,'zoom did not crop stripe');
 assert((await sample({...zoom,x:12.5}))[5]>230,'missing pan');
 const png=(await renderGapFrame(binary,url,zoom)).buffer;
 assert.equal(png.readUInt32BE(16),1920);
 const panorama=await renderGapFrame(binary,url,{...frame,ratio:'15:4',frameSize:{width:960,height:256}});
 assert.equal(panorama.buffer.readUInt32BE(16),960);
 assert.equal(panorama.buffer.readUInt32BE(20),256);
 const chart=join(dir,'chart.png');
 execFileSync(binary,['-v','error','-f','lavfi','-i','testsrc2=size=640x360','-frames:v','1',chart]);
 const chartFrame=async(scale:number,x:number,y:number)=>(await renderGapFrame(binary,chart,{...frame,time:0,scale,x,y},true)).buffer;
 const raw=await chartFrame(1,0,0),target=await chartFrame(1.2,3,-2);
 const measured=alignBridge(target,raw);
 assert.equal(measured.status,'matched',JSON.stringify(measured));
 const after=await chartFrame(measured.scale,measured.x,measured.y);
 const delta=(pixels:Buffer)=>pixels.reduce((sum,p,i)=>sum+Math.abs(p-target[i]),0)/pixels.length;
 assert(delta(after)<delta(raw)*.2);
 console.log('FFmpeg seam luma error',delta(raw),'to',delta(after));
 const fit=applyFitToGap({sequence:q,asset:{...assets[0],id:'fill'},gapStartSec:29/30,gapEndSec:59/30,mode:'fit'});
 assert(fit.ok&&fit.insertedClip?.gapBridge,JSON.stringify(fit));
 assert.deepEqual(fit.sequence.clips[2],q.clips[1]);
 const pattern=(scale=1,x=0,y=0)=>Buffer.from(Array.from({length:n*n},(_,i)=>{
   const u=(i%n-n/2-x)/scale,v=(Math.floor(i/n)-n/2-y)/scale;
   return Math.round(128+40*Math.sin(u*.12)+38*Math.cos(v*.19)+36*Math.cos((u+v)*.28));
 }));
 const source=pattern(),a=alignBridge(pattern(1.2,4,-3),source),b=alignBridge(pattern(1.1,-2,2),source);
 assert(a.status==='matched'&&b.status==='matched');
 assert(Math.abs(a.scale-1.2)<.01&&Math.abs(a.x-400/n)<.3&&Math.abs(a.y+300/n)<.3);
 assert(Math.abs(b.scale-1.1)<.01);
 assert.equal(alignBridge(source,source).status,'unchanged');
 assert.equal(alignBridge(Buffer.alloc(n*n),source).status,'uncertain');
 assert.equal(alignBridge(pattern(.9),source).status,'needs-crop');
 const changed=bridgeCorrection(fit.insertedClip,30,a,b);
 assert(changed&&changed.keyframes[0].scale===a.scale&&changed.keyframes[1].scale===b.scale);
 assert.equal(changed.keyframes[1].time,1-1/30);
 console.log('Gap trim, zoom, pan, locked neighbor and both cuts passed',a,b);
}finally{await rm(dir,{recursive:true,force:true});}
