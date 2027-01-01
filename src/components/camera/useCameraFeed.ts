import {useCallback,useEffect,useRef,useState} from 'react';
import {hasMic,stopMedia} from './cameraRecorder';

export function useCameraFeed(onLoss:()=>void){
  const preview=useRef<HTMLVideoElement>(null);
  const feed=useRef<MediaStream>(null);
  const latest=useRef(onLoss);latest.current=onLoss;
  const [stream,setStream]=useState<MediaStream>(null);
  const [ready,setReady]=useState(false);
  const [audio,setAudio]=useState(false);
  const frame=useRef(-Infinity);
  const decoded=useCallback(()=>{frame.current=performance.now();},[]);
  const [inputs,setInputs]=useState<MediaDeviceInfo[]>([]);
  const [opening,setOpening]=useState(false);
  const [error,setError]=useState('');
  const generation=useRef(0);
  const cleanup=useRef<()=>void>(()=>{});
  const receiving=useCallback(()=>{
    const video=feed.current?.getVideoTracks()[0];
    return !!video&&video.readyState==='live'&&!video.muted&&performance.now()-frame.current<1050;
  },[]);
  const disconnect=useCallback(()=>{
    ++generation.current;
    cleanup.current();
    if(feed.current)latest.current();
    stopMedia(feed.current);
    feed.current=null;frame.current=-Infinity;
    if(preview.current)preview.current.srcObject=null;
    setError('');setOpening(false);setReady(false);setAudio(false);setStream(null);
  },[]);
  const receive=useCallback((s:MediaStream)=>{
    const v=preview.current;
    if(!v){stopMedia(s);return;}
    if(feed.current===s)return;
    disconnect();
    feed.current=s;v.srcObject=s;v.muted=true;v.playsInline=true;
    setStream(s);
    const track=s.getVideoTracks()[0];
    const ended=()=>{
      if(feed.current!==s)return;
      disconnect();setError('Camera disconnected. Reconnect to record again.');
    };
    track.addEventListener('ended',ended);
    let handle=0,previous=-1,frames=0;
    const seen=()=>{
      if(feed.current!==s)return;
      frame.current=performance.now();
      handle=v.requestVideoFrameCallback(seen);
    };
    const callback=typeof v.requestVideoFrameCallback==='function';
    if(callback)handle=v.requestVideoFrameCallback(seen);
    const observer=setInterval(()=>{
      if(track.readyState==='ended'){ended();return;}
      // A covered preview can stop receiving compositor callbacks while
      // the recorder continues to receive decoded frames.
      const count=v.getVideoPlaybackQuality?.().totalVideoFrames??0;
      if(count>frames){frames=count;decoded();}
      if(!callback&&!count&&v.currentTime!==previous&&v.readyState>=2){
        frame.current=performance.now();previous=v.currentTime;
      }
      setReady(receiving()&&v.readyState>=2&&v.videoWidth>0);
      setAudio(hasMic(s));
    },150);
    cleanup.current=()=>{
      clearInterval(observer);
      if(handle)v.cancelVideoFrameCallback?.(handle);
      track.removeEventListener('ended',ended);
      cleanup.current=()=>{};
    };
    void v.play().catch(()=>{if(feed.current===s)setError('Tap the preview to resume live video.');});
  },[disconnect,receiving,decoded]);
  const scan=useCallback(()=>{
    if(navigator.mediaDevices?.enumerateDevices)
      void navigator.mediaDevices.enumerateDevices().then(setInputs).catch(()=>{});
  },[]);
  useEffect(()=>{
    const devices=navigator.mediaDevices;
    devices?.addEventListener('devicechange',scan);
    window.addEventListener('pagehide',disconnect);
    return ()=>{
      devices?.removeEventListener('devicechange',scan);
      window.removeEventListener('pagehide',disconnect);
      disconnect();
    };
  },[disconnect,scan]);
  const open=async(videoId:string,mic:boolean,micId:string)=>{
    disconnect();
    if(!navigator.mediaDevices?.getUserMedia){setError('Live recording is unavailable. Import a video instead.');return;}
    const attempt=generation.current;
    setOpening(true);
    try{
      const s=await navigator.mediaDevices.getUserMedia({
        video:{width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30},...videoId?{deviceId:{exact:videoId}}:{}},
        audio:mic?(micId?{deviceId:{exact:micId}}:true):false,
      });
      if(generation.current!==attempt){stopMedia(s);return;}
      receive(s);scan();
    }catch(e){
      if(generation.current!==attempt)return;
      setOpening(false);
      setError(e.name==='NotAllowedError'||e.name==='SecurityError'?
        'Camera or mic access denied. Check permissions, turn off the mic or import a video.':
        'Check the selected camera and mic. Close other camera apps and try again.');
    }
  };
  return {preview,stream,ready,audio,opening,inputs,error,open,receive,disconnect,scan,receiving,decoded};
}
