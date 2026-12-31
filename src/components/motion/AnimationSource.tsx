import React,{useEffect,useRef,useState} from 'react';
import {Check} from 'lucide-react';
import {ui} from '../../i18n';
import {parseScene,sourceLimit,type AnimationPicture} from '../../models/animationScene';
import {fpsExact} from '../../models/timebase';
import {motionDimensions} from '../../models/motion';
import type {ProductionSequence} from '../../models/assets';
import {checkScene,staticSceneWarning} from './animationRunner';
import {ExplainerSheet} from './ExplainerSheet';

export function AnimationSource({picture,q,frames,close,apply}:{
  picture:AnimationPicture;q:ProductionSequence;frames:number;close:()=>void;apply:(p:AnimationPicture,warning?:string)=>void;
}){
  const [html,markup]=useState(picture.html),[js,code]=useState(picture.js);
  const [error,warn]=useState(''),[checking,busy]=useState(false);
  const source=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    const position=error.match(/ · L(\d+)(?: · (\d+))?$/);
    if(!source.current||!position||checking)return;
    const lines=js.split('\n');
    const index=Number(position[1])-1;
    const start=lines.slice(0,index).reduce((sum,line)=>sum+line.length+1,0);
    const el=source.current;
    el.focus();
    el.setSelectionRange(start,start+lines[index].length);
    el.scrollTop=Math.max(0,(index-4)*parseFloat(getComputedStyle(el).lineHeight));
  },[error,checking]);
  const stop=useRef<AbortController>();
  useEffect(()=>()=>stop.current?.abort(),[]);
  async function validate(){
    const next={...picture,html,js};
    const abort=stop.current=new AbortController();
    busy(true);warn('');
    try{
      parseScene(html);
      const moving=await checkScene({...motionDimensions(q),fps:fpsExact(q.fps),frames,picture:next},abort.signal);
      if(!abort.signal.aborted)apply(next,moving?undefined:staticSceneWarning);
    }catch(e){if(!abort.signal.aborted)warn(e.message);}
    finally{if(!abort.signal.aborted)busy(false);}
  }
  return <ExplainerSheet title={'HTML + JavaScript'} testId="animation-source" close={close}>
    <label>{'HTML'}<textarea disabled={checking} data-testid="scene-html" className="ex-code" rows={4} spellCheck={false}
      value={html} maxLength={8000} onChange={e=>{warn('');markup(e.target.value);}}/></label>
    <label>{'JavaScript'}<textarea ref={source} disabled={checking} data-testid="scene-js" className="ex-code" rows={14} spellCheck={false}
      value={js} maxLength={sourceLimit} onChange={e=>{warn('');code(e.target.value);}}/></label>
    <details className="ex-code-help">
      <summary>{ui('Drawing tools')}{' · Canvas 2D · art.*'}</summary>
      <pre>{[
        'ctx · w · h · t · frame · frames · fps · progress (p)',
        'document.getElementById("title").style.opacity = p;',
        'const x = art.mix(w * .15, w * .85, art.ease(0,1));',
        'art.circle(x, h * .5, h * .08, "#70e8ca");',
        'art.box(x, y, width, height, color, radius)',
        'art.glow(x, y, radius, color)',
        'art.line(x, y, x2, y2, color, thickness)',
        'art.arrow(x, y, x2, y2, color, thickness)',
        'art.label(text, x, y, fontSize, color)',
        'art.path([[x, y], [x2, y2], …], color, strokeWidth)',
      ].join('\n')}</pre>
    </details>
    <div className="mt-row">
      {error?<span role="alert">{ui(error)}</span>:<small>{'draw(ctx, t, scene) · width · height · progress'}</small>}
      <div className="mt-space"/>
      <button type="button" className="mt-apply" data-testid="apply-source" disabled={checking} onClick={validate}>
        <Check/>{ui('Apply')}</button>
    </div>
  </ExplainerSheet>;
}
