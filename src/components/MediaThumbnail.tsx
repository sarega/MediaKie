import {ui} from '../i18n';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Film,ImageOff,Loader2,Volume2,FileText} from 'lucide-react';
export const thumbnailUrl = (url:string,type:string) => type==='video' && (url.startsWith('/library/') || url.startsWith('/projects/') || url.startsWith('/shared-library/')) ? `/api/media/thumbnail?url=${encodeURIComponent(url)}` : null;

const formatBadgeDuration = (seconds?: number) => {
 if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null;
 const rounded = Math.round(seconds);
 const mins = Math.floor(rounded / 60);
 const secs = rounded % 60;
 return `${mins}:${String(secs).padStart(2, '0')}`;
};

export function MediaThumbnail({url,type,alt,className='w-full aspect-video',status,duration,poolSize}:{poolSize?:number;url?:string;type:string;alt:string;className?:string;status?:string;duration?:number}) {
 const root=useRef<HTMLDivElement>(null);const [visible,setVisible]=useState(false);const [posterFailed,setPosterFailed]=useState(false);const [failed,setFailed]=useState(false);const [ready,setReady]=useState(false);
 useEffect(()=>{setPosterFailed(false);setFailed(false);setReady(false);},[url]);
 useEffect(()=>{if(!root.current)return;const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){setVisible(true);observer.disconnect();}},{rootMargin:'250px'});observer.observe(root.current);return()=>observer.disconnect();},[]);
 const poolPreview=poolSize&&url&&['image','video'].includes(type)&&/^\/(?:library|projects|shared-library)\//.test(url)
   ?'/api/media/thumbnail?pool='+(poolSize<160?192:480)+'&url='+encodeURIComponent(url):null;
 const external=poolSize&&url&&['image','video'].includes(type)&&/^\/api\/projects\/[\w-]+\/pool\/links\//.test(url)
   ?url+'&pool='+(poolSize<160?192:480):null;
 const poster=external||poolPreview||(url?thumbnailUrl(url,type):null);
 useEffect(()=>{setPosterFailed(false);setFailed(false);},[poster]);
 const durationLabel=formatBadgeDuration(duration);
 const compact=poolSize!=null&&poolSize<116;
 if(compact&&['archive','audio','text'].includes(type)){
  const Icon=type==='audio'?Volume2:type==='archive'?Box:FileText;
  return <div data-thumbnail-kind={type} role="img" aria-label={alt}
   className={`grid place-items-center overflow-hidden bg-violet-950/40 text-violet-200 ${className}`}>
   <Icon size={poolSize<=48?16:22} aria-hidden/>
  </div>;
 }
 if(type==='text')return <div className={`flex flex-col items-center justify-center gap-2 bg-neutral-900 text-violet-200 ${className}`}><FileText className="h-7 w-7"/><span className="text-xs text-neutral-300">{status==='success'?ui('Score / text result'):status==='generating'?ui('Processing…'):status==='failed'?ui('Generation failed'):ui('No result yet')}</span></div>;
 if(type==='archive')return <div className={`relative flex flex-col items-center justify-center gap-1.5 overflow-hidden bg-gradient-to-br from-violet-950/60 via-neutral-900 to-indigo-950/50 text-violet-200 ${className}`}>
  <span className="absolute right-2 top-2 rounded bg-violet-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-violet-200 border border-violet-400/30">{ui('3D')}</span>
  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 border border-violet-400/20"><Box className="h-5 w-5 text-violet-300"/></div>
  <span className="text-xs font-medium text-neutral-300">{status==='generating'?ui('Generating 3D model…'):url?ui('3D model'):status==='failed'?ui('Generation failed'):ui('No model yet')}</span>
 </div>;
 if(type==='audio')return <div data-thumbnail-kind="audio" className={`relative flex flex-col items-center justify-center gap-1.5 overflow-hidden bg-gradient-to-br from-violet-500/15 via-neutral-900 to-neutral-950 text-violet-200 ${className}`}>
  <span className="absolute right-2 top-2 rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-sky-200 border border-sky-400/25">{ui('AUDIO')}</span>
  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 border border-violet-400/20"><Volume2 className="h-5 w-5 text-violet-300"/></div>
  <span className="text-xs font-medium text-neutral-300">{status==='generating'?ui('Generating audio…'):url?ui('Audio clip'):status==='failed'?ui('Generation failed'):ui('No audio yet')}</span>
  {!compact&&durationLabel&&<span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-neutral-200">{durationLabel}</span>}
 </div>;
 return <div ref={root} className={`relative overflow-hidden bg-neutral-900 ${className}`}>
  {!ready && !(poolSize&&type==='video'&&url&&!poster) && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-neutral-500 text-center text-xs">{failed?<ImageOff className="w-6 h-6"/>:url?<Loader2 className="w-5 h-5 animate-spin"/>:status==='generating'?<Loader2 className="w-5 h-5 animate-spin"/>:<Film className="w-6 h-6"/>}<span className={compact?'sr-only':undefined}>{failed?ui('Preview unavailable — open to retry'):url?ui('Loading preview…'):status==='generating'?ui('Generating…'):status==='failed'?ui('Generation failed'):ui('No media yet')}</span></div>}
  {visible && url && !failed && (poolSize&&type==='video'&&!poster?<Film className="absolute inset-0 m-auto h-6 w-6"/>:type!=='video' || poster&&!posterFailed ? <img decoding="async" src={poster&&!posterFailed?poster:url} alt={alt} className={`absolute inset-0 w-full h-full object-cover ${ready?'opacity-100':'opacity-0'}`} onLoad={()=>setReady(true)} onError={()=>{if(poster&&!posterFailed&&(type==='image'||!poolSize))setPosterFailed(true);else setFailed(true);}}/> : <video src={url} muted playsInline preload="auto" className={`absolute inset-0 w-full h-full object-cover ${ready?'opacity-100':'opacity-0'}`} onLoadedMetadata={e=>{const video=e.currentTarget;video.currentTime=Number.isFinite(video.duration)?Math.min(0.2,video.duration/2):0.2;}} onLoadedData={()=>setReady(true)} onSeeked={()=>setReady(true)} onError={()=>setFailed(true)}/>)}
  {type==='video'&&ready&&<span aria-hidden className="absolute bottom-1.5 left-1.5 flex items-center justify-center rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-white backdrop-blur-sm">▶</span>}
  {!compact&&durationLabel&&<span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-neutral-100 backdrop-blur-sm">{durationLabel}</span>}
 </div>;
}
