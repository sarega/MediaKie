// Browser fallback for older local servers or an unavailable FFmpeg frame endpoint.
// One decoder at a time, reused for adjacent frames; no repeated video posters.
let queue=Promise.resolve();
let video:HTMLVideoElement|null=null;
let source='';
let release:ReturnType<typeof setTimeout>|undefined;
const cache=new Map<string,string>();
const abortError=()=>new DOMException('Canceled','AbortError');
function eventFor(media:HTMLVideoElement,event:string,signal:AbortSignal,action:()=>void){
 return new Promise<void>((resolve,reject)=>{
  const timeout=setTimeout(()=>finish(new Error('Frame seek timed out')),5000);
  const onEvent=()=>finish(),onError=()=>finish(new Error('Cannot decode frame')),onAbort=()=>finish(abortError());
  const finish=(error?:Error)=>{clearTimeout(timeout);media.removeEventListener(event,onEvent);media.removeEventListener('error',onError);signal.removeEventListener('abort',onAbort);error?reject(error):resolve();};
  if(signal.aborted){finish(abortError());return;}
  media.addEventListener(event,onEvent,{once:true});media.addEventListener('error',onError,{once:true});signal.addEventListener('abort',onAbort,{once:true});
  try{action();}catch(error){finish(error as Error);}
 });
}
export function browserFrame(url:string,time:number,signal:AbortSignal):Promise<string>{
 const key=url+'#'+time.toFixed(6);
 if(cache.has(key))return Promise.resolve(cache.get(key)!);
 const operation=queue.then(async()=>{
  if(signal.aborted)throw abortError();
  if(cache.has(key))return cache.get(key)!;
  if(release)clearTimeout(release);
  video??=document.createElement('video');const media=video;media.muted=true;media.playsInline=true;media.preload='auto';
  try{
   if(source!==url||media.readyState<1){
    source=url;await eventFor(media,'loadedmetadata',signal,()=>{media.src=url;media.load();});
   }
   const target=Math.max(0,Math.min(time+0.00001,Number.isFinite(media.duration)?Math.max(0,media.duration-0.00001):time+0.00001));
   if(Math.abs(media.currentTime-target)>0.000001||media.seeking)await eventFor(media,'seeked',signal,()=>{media.currentTime=target;});
   if(media.readyState<2)await eventFor(media,'loadeddata',signal,()=>{});
   if(signal.aborted||!media.videoWidth)throw new Error('Frame unavailable');
   const canvas=document.createElement('canvas');canvas.width=192;canvas.height=Math.max(1,Math.round(192*media.videoHeight/media.videoWidth));
   const context=canvas.getContext('2d');if(!context)throw new Error('Canvas unavailable');
   context.drawImage(media,0,0,canvas.width,canvas.height);
   const result=canvas.toDataURL('image/jpeg',0.82);cache.set(key,result);
   while(cache.size>256)cache.delete(cache.keys().next().value!);
   return result;
  }finally{release=setTimeout(()=>{if(video===media){media.removeAttribute('src');media.load();video=null;source='';}},5000);}
 });
 queue=operation.then(()=>{},()=>{});return operation;
}
