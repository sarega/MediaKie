import {gapDigest} from '../models/gapFrameBinding';
import {useEffect,useState} from 'react';
import type {GapFrame} from '../models/gapFrames';

export function useGapFrame(project:string,frame:GapFrame|null){
  const key=frame?JSON.stringify(frame):'';
  const base='/api/projects/'+encodeURIComponent(project);
  const [result,set]=useState<{key:string;base:string;url?:string;blob?:Blob;error?:string}>();
  useEffect(()=>{
    if(!key)return;
    const control=new AbortController();
    let url='';
    const timer=setTimeout(async()=>{
      try{
        const res=await fetch(base+'/gap-frame',{method:'POST',headers:{'Content-Type':'application/json'},body:key,signal:control.signal});
        if(!res.ok||!res.headers.get('content-type')?.startsWith('image/png'))throw Error('Cannot read the edited frame. Check the media and retry.');
        const blob=await res.blob();
        if(control.signal.aborted)return;
        url=URL.createObjectURL(blob);
        set({key,base,url,blob});
      }catch(e){if(!control.signal.aborted)set({key,base,error:e.message});}
    },100);
    return ()=>{clearTimeout(timer);control.abort();if(url)URL.revokeObjectURL(url);set(undefined);};
  },[key,base]);
  const ready=result?.key===key&&result?.base===base?result:undefined;
  return {key,url:ready?.url,error:ready?.error,async save(){
    if(!ready?.blob)throw Error('Wait for the edited frame preview.');
    // Persist exactly the PNG shown, without another seek or JPEG conversion.
    const res=await fetch(base+'/generation-reference',{method:'POST',headers:{'Content-Type':'image/png'},body:ready.blob});
    const data=await res.json();
    if(!res.ok||!data.url)throw Error(data.error||'Unable to save frame');
    return {digest:await gapDigest(ready.blob),url:data.url as string,previewUrl:data.url as string,width:undefined,height:undefined};
  }};
}
