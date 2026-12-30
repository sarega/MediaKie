import {mountMotion} from '../src/components/motion/hyperframes';
import {defaultCue,motionKinds,type MotionRequest} from '../src/models/motion';
import {SUPPORTED_FPS} from '../src/models/timebase';

async function test(){
  const host=document.body.appendChild(document.createElement('div'));
  const canvas=document.createElement('canvas');
  canvas.width=480; canvas.height=270;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const bytes=async (png:Blob)=>{
    const bmp=await createImageBitmap(png);
    ctx.clearRect(0,0,480,270);
    ctx.drawImage(bmp,0,0);bmp.close();
    return ctx.getImageData(0,0,480,270).data;
  };
  for(const fps of SUPPORTED_FPS){
    const request:MotionRequest={fps,ratio:'16:9',frames:96,cues:[]};
    const renderer=mountMotion(host,480,270,request);
    const player=host.querySelector('hyperframes-player') as import('@hyperframes/player').HyperframesPlayer;
    try{
      await renderer.ready;
      if(player.iframeElement.sandbox.contains('allow-same-origin'))throw Error('Composition must be isolated');
      for(const kind of motionKinds){
        const cue={...defaultCue(kind,45,'ม้วนฟิล์ม','สาธิต'),start:5};
        const snap=async (frame:number,text=cue.text)=>bytes(await renderer.draw(frame,[{...cue,text}],true));
        const middle=await snap(35),start=await snap(5),end=await snap(50);
        if(!middle.some(x=>x)||middle[3]||end.some(x=>x)||!start.some((x,i)=>x!==middle[i]))throw Error(kind+' timing or alpha at '+fps);
        if(!(await snap(35)).every((x,i)=>x===middle[i]))throw Error('seek mismatch '+kind+' '+fps);
        const changed=await snap(35,'<img src=x> test');
        if(!changed.some((x,i)=>x!==middle[i]))throw Error('same-frame edit '+kind+' '+fps);
        if((await snap(4)).some(x=>x))throw Error('early start');
      }
    }finally{renderer.destroy();}
  }
}
test().then(()=>document.body.textContent='MOTION_RASTER_PASS').catch(e=>document.body.textContent='MOTION_RASTER_FAIL '+e.stack);
