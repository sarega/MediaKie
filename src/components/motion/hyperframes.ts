import type {ProductionAsset} from '../../models/assets';
import {frameCues} from '../../models/motionTrack';
import {motionPhoto,chartLayout} from './chartLayout';
import {HyperframesPlayer} from '@hyperframes/player';
import type {FrameAdapter} from '@hyperframes/core';
import {fpsExact,frameToSeconds} from '../../models/timebase';
import type {MotionCue,MotionRequest} from '../../models/motion';
import {sceneRunner} from './animationRunner';
import type {AnimationPicture} from '../../models/animationScene';
import script from './motion-frame.js?raw';

// Sealed srcdoc uses the player's bundled @hyperframes/core/runtime-script.
// Only dimensions and time enter the document. Even a label containing a
// closing script tag stays on the structured-clone channel and is drawn as text.
function composition(width:number,height:number,{fps,frames}:MotionRequest){
  const duration=frameToSeconds(frames,fps);
  return `<!doctype html><html><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
    <style>html,body,main,canvas{margin:0;overflow:hidden;background:transparent!important;display:block;color-scheme:light}</style>
    </head><body><main data-composition-id="motion" data-duration="${duration}" data-width="${width}" data-height="${height}">
      <canvas class="clip" id="motion-layer" data-start="0" data-duration="${duration}" data-track-index="0"
       width="${width}" height="${height}" data-rate="${fpsExact(fps)}"></canvas>
    </main><script>${script}</script></body></html>`;
}

export type MotionPlayer=FrameAdapter&{
  ready:Promise<void>;
  draw:(frame:number,cues:MotionCue[],capture?:boolean)=>Promise<Blob|undefined>;
};

export function mountMotion(host:HTMLElement,width:number,height:number,request:MotionRequest,assets:ProductionAsset[]=[],animation?:AnimationPicture):MotionPlayer{
  const runtime=animation&&sceneRunner({width,height,frames:request.frames,fps:fpsExact(request.fps),picture:animation});
  const player=new HyperframesPlayer();
  const frame=player.iframeElement;
  player.setAttribute('sandbox-origin','');
  player.setAttribute('audio-locked','');
  player.setAttribute('assets-loading-ui','none');
  player.setAttribute('disable-click-to-play','');
  player.setAttribute('disable-fullscreen','');
  player.setAttribute('width',String(width));
  player.setAttribute('height',String(height));
  // Browsers paint an opaque canvas when an iframe's colour scheme differs
  // from the embedding element. Keep both light even in the dark editor.
  player.style.cssText='width:100%;height:100%;background:transparent;pointer-events:none;color-scheme:light';
  frame.style.colorScheme='light';
  player.setAttribute('aria-hidden','true');
  frame.tabIndex=-1;
  const error=()=>Error('Motion preview unavailable. Reopen Motion to retry.');
  let port:MessagePort,closed=false,sequence=0;
  let acknowledge:()=>void,fail:(e:Error)=>void;
  const ready=new Promise<void>((resolve,reject)=>{acknowledge=resolve;fail=reject;});
  const timer=setTimeout(()=>fail(error()),15000);
  const pending=new Map<number,{finish:(png?:Blob)=>void;cancel:()=>void}>();
  const connect=()=>{
    if(closed||!frame.hasAttribute('srcdoc'))return;
    port?.close();
    const ch=new MessageChannel();
    port=ch.port1;
    port.onmessage=({data})=>{
      if(data.ready){clearTimeout(timer);acknowledge();return;}
      const task=pending.get(data.id);
      if(data.failed)task?.cancel();else task?.finish(data.png);
    };
    frame.contentWindow?.postMessage('kai-motion','*',[ch.port2]);
  };
  frame.addEventListener('load',connect);
  player.addEventListener('error',()=>fail(error()));
  player.setAttribute('srcdoc',composition(width,height,request));
  host.appendChild(player);
  const thumbs=new Map<string,Promise<ImageData>>();
  const sent=new Set<string>();
  async function draw(frame:number,cues:MotionCue[],capture=false){
    await ready;
    if(closed||!Number.isInteger(frame)||frame<0||frame>=request.frames)throw error();
    const commands=await runtime?.paint(frame);
    const items=frameCues(cues,frame).map(c=>c.data?{...c,layout:chartLayout(c,width,height)}:c);
    const images:[string,ImageData][]=[];
    for(const c of cues){
      const key=c.image?.assetId;
      if(!key||sent.has(key))continue;
      if(!thumbs.has(key))thumbs.set(key,motionPhoto(assets.find(a=>a.id===key)));
      images.push([key,await thumbs.get(key)]);
    }
    if(closed)throw error();
    return new Promise<Blob|undefined>((resolve,reject)=>{
      const id=++sequence;
      const clear=()=>{clearTimeout(timeout);pending.delete(id);};
      const cancel=()=>{clear();reject(error());};
      const timeout=setTimeout(cancel,15000);
      pending.set(id,{finish:png=>{clear();resolve(png);},cancel});
      port.postMessage({id,frame,items,capture,images,commands});
      for(const [key] of images)sent.add(key);
    });
  }
  return {id:'motion',getDurationFrames:()=>request.frames,ready,draw,
    seekFrame:async frame=>{await draw(frame,request.cues);},
    destroy:()=>{
      closed=true;runtime?.close();
      clearTimeout(timer);fail(error());
      for(const task of pending.values())task.cancel();
      port?.close();frame.removeEventListener('load',connect);player.remove();
    },
  };
}
