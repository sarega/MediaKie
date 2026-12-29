import {ui} from '../i18n';
import React,{useEffect,useRef,useState} from 'react';
import type {ProductionAsset,ProductionSequence} from '../models/assets';
import {cutPair,reviewImages,modes,type CompareMode,type ReviewTarget} from '../models/cutReview';
import type {LiveScales} from '../models/gapFrames';
import {frameToSeconds} from '../models/timebase';
import {useGapFrame} from './useGapFrame';

const btn='min-h-8 rounded-lg border border-neutral-700 bg-neutral-900 px-2 text-[11px] text-neutral-200 hover:bg-neutral-800 aria-pressed:border-teal-400 aria-pressed:bg-teal-900 aria-pressed:text-white disabled:opacity-40';
type PictureProps={project:string;sequence:ProductionSequence;assets:ProductionAsset[];target:ReviewTarget;scales:LiveScales};
type Pair=ReturnType<typeof cutPair>;

function PairLabels({pair}:{pair:Pair}){
  if(!pair)return null;
  return <div className="flex w-full flex-wrap items-center justify-between gap-1 px-1 text-[11px] tabular-nums">
    <span className="text-amber-200">A · {pair.leftLabel} · {pair.leftFrame}{ui('f')}</span>
    {pair.distance!==0&&<span className="text-neutral-300">{pair.distance>0?ui('Gap') + ' ':ui('Overlap') + ' '}{Math.abs(pair.distance)}{ui('f')}</span>}
    <span className="text-teal-200">B · {pair.rightLabel} · {pair.rightFrame}{ui('f')}</span>
  </div>;
}
export function CompareImages({a,b,mode,amount,ratio}:{a?:string;b?:string;mode:CompareMode;amount:number;ratio:string}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [error,setError]=useState('');
  const [images,setImages]=useState<{a:string;b:string;pair:HTMLImageElement[]}>();
  useEffect(()=>{
    let active=true;
    setImages(undefined);setError('');
    if(a&&b)void Promise.all([a,b].map(async url=>{
      const img=new Image();img.src=url;await img.decode();return img;
    })).then(pair=>{if(active)setImages({pair,a,b});}).catch(()=>{if(active)setError(ui('Unable to decode one of the comparison frames.'));});
    return ()=>{active=false;};
  },[a,b]);
  const ready=images&&images.a===a&&images.b===b;
  useEffect(()=>{
    if(!ready||!canvas.current)return;
    const output=canvas.current,ctx=output.getContext('2d')!;
    const [left,right]=images.pair;
    const [rw,rh]=ratio.split(':').map(Number);
    const w=Math.min(1920,Math.max(left.naturalWidth,right.naturalWidth)),h=Math.round(w*rh/rw);
    output.width=mode==='Two-up'?w*2:w;output.height=h;
    let blink=false;
    function draw(){
      ctx.fillStyle='black';ctx.fillRect(0,0,output.width,h);
      ctx.drawImage(left,0,0,w,h);
      ctx.save();
      if(mode==='Wipe'){ctx.beginPath();ctx.rect(w*amount/100,0,w,h);ctx.clip();}
      if(mode==='Onion Skin')ctx.globalAlpha=amount/100;
      if(mode==='Difference')ctx.globalCompositeOperation='difference';
      if(mode!=='Blink A/B'||blink)ctx.drawImage(right,mode==='Two-up'?w:0,0,w,h);
      ctx.restore();
      if(mode==='Wipe'){ctx.fillStyle='#e2e8f0';ctx.fillRect(w*amount/100,0,2,h);}
      blink=!blink;
    }
    draw();
    if(mode==='Blink A/B'){
      const timer=window.setInterval(draw,500);return ()=>clearInterval(timer);
    }
  },[images,ready,mode,amount,ratio]);
  return <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
    <canvas ref={canvas} data-testid="cut-image" aria-label={ui(mode)+' ' + ui('cut comparison')} className="h-full w-full object-contain" style={{visibility:ready?'visible':'hidden'}}/>
    {!ready&&<p className="absolute text-xs text-neutral-400">{ui(error)||ui('Loading cut frames…')}</p>}
  </div>;
}
const blank='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180"/></svg>');
export function CutPictures({project,sequence,assets,target,scales,mode='Two-up',amount=50,composite}:PictureProps&{
  mode?:CompareMode;amount?:number;composite?:string;
}){
  const pair=cutPair(sequence,target);
  let frames:ReturnType<typeof reviewImages>,problem='';
  if(!composite)try{frames=reviewImages(sequence,target,assets,scales);}catch(e){problem=(e as Error).message;}
  const left=useGapFrame(project,frames?.a??null),right=useGapFrame(project,frames?.b??null);
  if(!pair)return <p className="text-xs text-neutral-400">{ui('Choose an adjoining cut on V1.')}</p>;
  const src=(n:number)=>composite.replace(/\/media$/,'/frame')+'?view=cut&time='+frameToSeconds(n,sequence.fps).toFixed(7);
  const error=problem||left.error||right.error;
  return <div data-testid="cut-pictures" data-left-frame={pair.leftFrame} data-right-frame={pair.rightFrame} className="flex h-full min-h-0 w-full flex-col gap-1">
    <PairLabels pair={pair}/>
    {error?<p role="alert" className="p-3 text-xs text-amber-200">{ui(error)}</p>:<CompareImages mode={mode} amount={amount} ratio={sequence.ratio}
      a={composite?src(pair.leftFrame):frames?.a?left.url:blank}
      b={composite?src(pair.rightFrame):frames?.b?right.url:blank}/>}
  </div>;
}

type View={mode:CompareMode;amount:number;composite:boolean};
export function CutViewer(props:PictureProps&{view:View;setView:(view:View)=>void;compositeUrl?:string;render:()=>void;busy:boolean;error:string}){
  const {mode,amount,composite}=props.view;
  const setMode=(mode:CompareMode)=>props.setView({...props.view,mode});
  const setAmount=(amount:number)=>props.setView({...props.view,amount});
  const setComposite=(composite:boolean)=>props.setView({...props.view,composite});
  return <div data-testid="cut-viewer" className="flex h-full min-h-0 w-full flex-col gap-1 bg-neutral-950 p-2">
    <div className="flex flex-wrap items-center gap-1">
      {modes.map(name=><button key={name} type="button" className={btn} aria-pressed={mode===name} onClick={()=>setMode(name)}>{ui(name)}</button>)}
      <select className={btn+' ml-auto'} aria-label={ui('Compare source')} value={composite?'all':'v1'}
        onChange={e=>{const all=e.target.value==='all';setComposite(all);if(all&&!props.compositeUrl)props.render();}}>
        <option value="v1">{ui('V1 · Edited')}</option><option value="all">{ui('All tracks · Preview')}</option>
      </select>
      {(mode==='Onion Skin'||mode==='Wipe')&&<label className="flex items-center gap-2 text-xs">
        <input aria-label={ui(mode)+' ' + ui('amount')} type="range" className="w-28 accent-teal-400" min="0" max="100" value={amount} onChange={e=>setAmount(+e.target.value)}/>{amount}%</label>}
    </div>
    {composite&&!props.compositeUrl?
      <div className="m-auto text-center text-xs text-neutral-400"><p>{props.busy?ui('Rendering all tracks…'):ui(props.error)||ui('Build the current composite to compare these frames.')}</p>
        {!props.busy&&<button className={btn} onClick={props.render}>{ui('Render composite')}</button>}</div>:
      <CutPictures {...props} mode={mode} amount={amount} composite={composite?props.compositeUrl:undefined}/>}
  </div>;
}

export const windowSizes=[.5,1,2,3] as const;
export function CutControls({sequence,target,setTarget,pre,post,setPre,setPost,playing,play,close,match,busy,suggestion,choose,accept,note,canMatch,trim}:{
 sequence:ProductionSequence;target:ReviewTarget;setTarget:(t:ReviewTarget)=>void;
 pre:number;post:number;setPre:(v:number)=>void;setPost:(v:number)=>void;
 playing:boolean;play:()=>void;close:()=>void;match:()=>void;busy:boolean;
 suggestion?:'A'|'B';choose:(which:'A'|'B')=>void;accept:()=>void;note?:string;canMatch:boolean;trim:()=>void;
}){
  const pair=cutPair(sequence,target);
  const selector=(label:string,n:number,set:(v:number)=>void)=><label className="flex items-center gap-1 text-[11px]">{ui(label)}
    <select aria-label={ui(label)+' ' + ui('cut')} className={btn} value={n} onChange={e=>set(+e.target.value)}>
      {windowSizes.map(x=><option key={x} value={x}>{x}{ui('s')}</option>)}
    </select></label>;
  return <aside aria-label={ui('Cut review')} className="studio-scroll h-full space-y-3 overflow-auto rounded-xl border border-neutral-800 bg-neutral-900 p-3 text-xs text-neutral-300">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-white">{ui('Compare cuts')}</h3>
      <button className={btn} onClick={close}>{ui('Close comparison')}</button></div>
    <div className="flex flex-wrap gap-2">
      {(['In','Out'] as const).map(side=><button className={btn} key={side} disabled={!cutPair(sequence,{...target,side})}
        aria-pressed={target.side===side} onClick={()=>setTarget({...target,side})}>{side==='In'?ui('Incoming cut'):ui('Outgoing cut')}</button>)}
    </div>
    <PairLabels pair={pair}/>
    <div className="flex flex-wrap gap-2">{selector('Before',pre,setPre)}{selector('After',post,setPost)}</div>
    <button type="button" aria-pressed={playing} className={btn+' w-full'} disabled={!pair} onClick={play}>{playing?ui('Pause loop'):ui('Play Around Cut')}</button>
    <p className="text-neutral-400">{ui('Playback loops the full mix. Close to return to your original position and In/Out.')}</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btn} onClick={trim}>{ui('Precision Trim…')}</button>
      <button type="button" className={btn} disabled={!canMatch||busy} onClick={match}>{ui('Match both cuts')}</button>
    </div>
    {note&&<p role="status" className="rounded-lg bg-neutral-950 p-2 text-amber-200">{note}</p>}
    {suggestion&&<>
      <div className="flex flex-wrap gap-1">
        <button className={btn} aria-pressed={suggestion==='A'} onClick={()=>choose('A')}>{ui('A · Original')}</button>
        <button className={btn} aria-pressed={suggestion==='B'} onClick={()=>choose('B')}>{ui('B · Matched')}</button>
      </div>
      <button className={btn+' w-full bg-teal-800'} disabled={suggestion!=='B'||!canMatch||busy} onClick={accept}>{ui('Accept match')}</button>
      <p className="text-neutral-400">{ui('Close without accepting to discard the proposed correction. Check both cuts first.')}</p>
    </>}
  </aside>;
}
