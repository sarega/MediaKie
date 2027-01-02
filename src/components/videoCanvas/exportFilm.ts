import {emptyStudio,type ProductionLibrary} from '../../models/assets';
import {motionDimensions} from '../../models/motion';
import type {FilmSource} from '../../models/videoTake';
import type {ExplainerRow} from '../../models/explainer';
import {mountMotion,type MotionPlayer} from '../motion/hyperframes';
import {renderFrames,type Progress} from '../motion/renderMotion';

export async function exportFilm(projectId:string,saved:ProductionLibrary,title:string,rows:ExplainerRow[],format:FilmSource['format'],
  signal:AbortSignal,progress:(p:Progress)=>void){
  if(rows.some(r=>r.picture.kind!=='matte'&&r.picture.kind!=='animation'))
    throw Error('Render camera and media shots in the Video Editor.');
  const source={...emptyStudio().sequence,...format};
  const {width,height}=motionDimensions(source);
  const {fps,ratio}=source;
  const host=document.createElement('div');
  host.style.cssText='width:160px;height:90px;position:fixed;left:-200px;pointer-events:none';
  host.setAttribute('aria-hidden','true');
  document.body.appendChild(host);
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  const shots=rows.map(r=>({frames:r.frames,voice:r.voice?.assetId,offset:r.voice?.sample}));
  let player:MotionPlayer,index=0,start=0;
  try{
    return await renderFrames({projectId,saved,source,sequenceId:'',width,height,
      body:{canvas:{width,height,fps,title:title.trim().slice(0,120),shots}},frames:rows.reduce((n,r)=>n+r.frames,0),signal,progress,
      draw:async frame=>{
        if(frame>=start+rows[index].frames){
          player.destroy();player=undefined;host.replaceChildren();start+=rows[index++].frames;
        }
        const {picture,frames,cues}=rows[index];
        if(!player){
          player=mountMotion(host,width,height,{fps,ratio,frames,cues},saved.assets,picture.kind==='animation'?picture:undefined);
          await player.ready;
        }
        const png=await player.draw(frame-start,cues,true);
        if(picture.kind!=='matte')return png;
        const bitmap=await createImageBitmap(png);
        ctx.fillStyle=picture.color;ctx.fillRect(0,0,width,height);ctx.drawImage(bitmap,0,0);bitmap.close();
        return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Motion render failed.'))));
      }});
  }finally{player?.destroy();host.remove();}
}
