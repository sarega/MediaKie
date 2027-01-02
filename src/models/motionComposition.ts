import {openComposition} from '@hyperframes/sdk';
import {createMemoryAdapter} from '@hyperframes/sdk/adapters/memory';
import {defaultCue,validCues,validMotionRequest,type MotionRequest} from './motion';
import {fpsExact,type SequenceFps} from './timebase';
import type {ExplainerRow} from './explainer';
import type {MotionCue} from './motion';
import {unsafeMotionText} from './motionBriefPlan';

// Only generated placeholders enter the parser. Project storage is the typed
// Explainer revision. HTML is transient and never loaded into a preview.
export async function composeLayers(request:MotionRequest,ordinal=1){
  if(!validMotionRequest(request)||request.cues.length!==1||request.frames<4)
    throw Error('Invalid composition');
  const {frames,fps,cues:[source]}=request;
  const data=!!source.data;
  const parts=source.text.split(/\s*(?:[|:：]| — )\s*/).filter(Boolean);
  if(!data&&(!parts.length||source.kind!=='title'&&source.kind!=='text'))throw Error('Invalid composition');
  const start=Math.floor(frames/4);
  const layers=data?[
    {...defaultCue('title',frames,source.text),y:12,size:70,color:source.color},
    {...source,y:58,size:80,start,duration:frames-start}
  ]:[
    {...source,text:parts[0],detail:parts.length>1?source.detail:'',y:38,end:{x:source.x,y:45,ease:'out' as const}},
    {...defaultCue('lower-third',frames-start,parts.slice(1).join(' · ')||source.detail||String(ordinal).padStart(2,'0')),
      start,color:source.color,size:78}
  ];
  return authorLayers(layers,frames,fps);
}

export async function authorRows(rows:ExplainerRow[],fps:SequenceFps){
  const authored:ExplainerRow[]=[];
  for(const row of rows){
    const cues=row.cues.length?await authorLayers(row.cues,row.frames,fps):[];
    authored.push({...row,cues});
  }
  return authored;
}

async function authorLayers(layers:MotionCue[],frames:number,fps:SequenceFps){
  if(!validCues(layers,frames)||layers.some(c=>unsafeMotionText.test(c.text)||unsafeMotionText.test(c.detail)))
    throw Error('Invalid composition');
  const persist=createMemoryAdapter();
  const session=await openComposition(layers.map((_,i)=>
    `<div class="clip" data-track-index="${i}" data-start="0" data-duration="1">layer${i}</div>`).join(''),
    {persist,persistPath:'draft'});
  try{
    const ids=layers.map((_,i)=>session.find({text:'layer'+i})[0]);
    const rate=fpsExact(fps);
    session.batch(()=>layers.forEach((layer,i)=>{
      session.setText(ids[i],layer.text);
      session.setStyle(ids[i],{color:layer.color,left:layer.x+'%',top:layer.y+'%'});
      session.setTiming(ids[i],{start:layer.start/rate,duration:layer.duration/rate});
    }));
    await session.flush();
    const result=layers.map((layer,i)=>{
      const el=session.getElement(ids[i]);
      if(!el||el.start===null||el.duration===null||el.text!==layer.text||Math.round(el.start*rate)!==layer.start||
        Math.round(el.duration*rate)!==layer.duration)throw Error('Invalid composition');
      return {...layer,text:el.text,start:Math.round(el.start*rate),duration:Math.round(el.duration*rate)};
    });
    if(!validCues(result,frames))throw Error('Invalid composition');
    return result;
  }finally{session.dispose();}
}
