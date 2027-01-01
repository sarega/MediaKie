import {cameraMaxBytes,type CameraSlate} from '../../models/cameraTake';

export type SavedInput={slate:CameraSlate;blob:Blob;name?:string};
export type Recording={stop:(interrupted?:boolean)=>void;elapsed:()=>number};
export type Guide={url:string;start:number;remaining:number;volume:number;rate:number};
type Events={
  recording:()=>void;
  receiving:()=>boolean;
  saving:()=>void;
  finish:(take:SavedInput)=>void;
  fail:(text:string)=>void;
  warn:(text:string)=>void;
};

export const stopMedia=(stream?:MediaStream|null)=>stream?.getTracks().forEach(track=>track.stop());
export function hasMic(stream?:MediaStream|null){
  return !!stream?.getAudioTracks().some(t=>t.readyState==='live'&&t.enabled&&!t.muted);
}

// Only record tracks received from the selected camera. A guide is played out
// of the Mac, never mixed into the saved file or sent to the phone.
export function recordCamera(stream:MediaStream,slate:CameraSlate,guide:Guide|undefined,e:Events):Recording{
  if(!window.MediaRecorder)throw Error('Live recording is unavailable. Import a video instead.');
  const audio=hasMic(stream);
  const mime=['video/webm;codecs=vp8'+(audio?',opus':''),'video/mp4','video/webm']
    .find(type=>MediaRecorder.isTypeSupported(type));
  const tracks=new MediaStream([...stream.getVideoTracks(),...(audio?stream.getAudioTracks():[])]);
  const recorder=new MediaRecorder(tracks,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:5500000});
  const parts:Blob[]=[];
  let bytes=0,started=-1,ended=-1,gap=-1,stopping=false,done=false;
  let timer:ReturnType<typeof setInterval>,limitTimer:ReturnType<typeof setTimeout>,guideTimer:ReturnType<typeof setTimeout>;
  const elapsed=()=>started<0?0:Math.min(slate.limit*1000,Math.max(0,Math.round((ended<0?performance.now():ended)-started)));
  const player=guide?new Audio(guide.url):undefined;
  const release=()=>{
    clearInterval(timer);clearTimeout(limitTimer);clearTimeout(guideTimer);
    if(player){player.pause();player.removeAttribute('src');player.load();}
  };
  const markGap=()=>{
    const endMs=elapsed();
    if(gap>=0&&endMs>gap&&slate.gaps.length<24)slate.gaps.push({startMs:gap,endMs});
    gap=-1;
  };
  const finish=()=>{
    if(done)return;
    done=true;
    if(!stopping)slate.interrupted=true;
    release();markGap();
    if(!bytes){e.fail('No video was captured. Wait for live video and try again.');return;}
    const type=(recorder.mimeType||parts[0].type||mime||'video/mp4').split(';')[0];
    e.finish({slate,blob:new Blob(parts,{type})});
    parts.length=0;
  };
  const stop=(interrupted=false)=>{
    if(stopping||done)return;
    stopping=true;ended=performance.now();
    if(interrupted)slate.interrupted=true;
    slate.elapsedMs=elapsed();release();markGap();e.saving();
    if(recorder.state!=='inactive')recorder.stop();
    // Some older engines fail to dispatch onstop after track loss.
    limitTimer=setTimeout(finish,8000);
  };
  recorder.ondataavailable=ev=>{
    if(done||!ev.data?.size)return;
    parts.push(ev.data);bytes+=ev.data.size;
    if(bytes>cameraMaxBytes-4*1024*1024)stop(true);
  };
  recorder.onerror=()=>stop(true);
  recorder.onstop=finish;
  recorder.onstart=()=>{
    if(stopping||done)return;
    started=performance.now();
    clearTimeout(limitTimer);
    limitTimer=setTimeout(()=>stop(),slate.rangeFrames?1000*slate.rangeFrames/slate.fps:slate.limit*1000);
    timer=setInterval(()=>{
      if(e.receiving())markGap();
      else if(gap<0)gap=Math.max(0,elapsed()-1000);
      else if(elapsed()-gap>=5000)stop(true);
      if(audio&&!hasMic(stream))slate.interrupted=true;
    },200);
    if(guide){
      const noGuide=()=>{
        if(!stopping&&!done){slate.interrupted=true;e.warn('The guide could not play. Check the audio on the Mac.');}
      };
      try{
        player.volume=guide.volume;player.playbackRate=guide.rate;player.currentTime=guide.start;
        player.onplaying=()=>{
          if(slate.guideDelayMs===undefined)slate.guideDelayMs=elapsed();
          clearTimeout(guideTimer);
          guideTimer=setTimeout(()=>player.pause(),1000*guide.remaining);
        };
        void player.play().catch(noGuide);
      }catch{noGuide();}
    }
    e.recording();
  };
  try{recorder.start(1000);}catch(err){release();throw err;}
  limitTimer=setTimeout(()=>stop(true),10000);
  return {stop,elapsed};
}
