import type {ProductionAsset} from '../../models/assets';
import type {MotionCue} from '../../models/motion';

// Layout is computed in the host with the same font as the sealed canvas.
// Never stretch the chart on portrait plates or squeeze a long label to fit.
let metrics:CanvasRenderingContext2D;
export function chartLayout(c:MotionCue,w:number,h:number){
  if(!c.data)return;
  const {rows,unit,source}=c.data;
  const bars=c.kind==='bars',diagram=c.kind==='diagram';
  const px=Math.min(w,h)/720;
  const length=rows.length;
  const row=diagram?79:66;
  const bottom=source?58:27;
  const height=100+row*length+bottom;
  const scale=Math.min(px*c.size/100,(h-40*px)/height,(w-40*px)/600);
  const width=Math.min(bars?838:700,(w-40*px)/scale);
  const pad=34;
  let overflow=false;
  function size(lines:string[],space:number,nominal:number,weight=650){
    if(typeof document==='undefined')return nominal;
    metrics??=document.createElement('canvas').getContext('2d');
    metrics.font=weight+' '+(nominal*scale)+'px -apple-system, BlinkMacSystemFont, "Segoe UI", "Thonburi", "Leelawadee UI", sans-serif';
    const max=Math.max(1,...lines.map(s=>metrics.measureText(s).width/scale));
    const fit=Math.min(1,space/max);
    if(fit<.68)overflow=true;
    return nominal*fit;
  }
  const content=width-pad*2;
  const title=size([c.text],content-(c.image?74:0),35);
  const note=size([source],content,20,500);
  const labelWidth=bars?content*.26:content-(diagram?44:70);
  const label=size(rows.map(r=>r.label),labelWidth,26);
  const valueWidth=content*.24;
  const value=bars?size(rows.map(r=>String(r.value??'–')+' '+unit),valueWidth,25):0;
  return {width,height,scale,row,pad,title,note,label,value,labelWidth,valueWidth,overflow};
}
export function chartIssue(cues:MotionCue[],w:number,h:number){
  return cues.some(c=>chartLayout(c,w,h)?.overflow)?'Shorten the chart title, labels, unit or source.':'';
}

// Send a bounded square raster to the offline frame. The frame receives
// neither a URL nor a DOM image. The same thumbnail supplies suggested inks.
export async function motionPhoto(asset:ProductionAsset){
  if(asset?.kind!=='image'||!/^\/(?:projects\/[^/]+\/)?library\/[^/]+$/.test(asset.url))
    throw Error('Check Motion reference media.');
  const image=new Image();
  image.src=asset.url;
  await image.decode();
  const side=Math.min(image.naturalWidth,image.naturalHeight);
  if(!side)throw Error('Check Motion reference media.');
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=160;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,160,160);
  return ctx.getImageData(0,0,160,160);
}
export function swatches({data}:ImageData){
  const groups=new Map<number,number[]>();
  for(let i=0;i<data.length;i+=16){
    if(data[i+3]<192)continue;
    const r=data[i],g=data[i+1],b=data[i+2];
    const k=(r>>5)*64+(g>>5)*8+(b>>5);
    const v=groups.get(k)??[0,0,0,0];
    v[0]+=r;v[1]+=g;v[2]+=b;v[3]++;
    groups.set(k,v);
  }
  const chosen:number[][]=[];
  for(const [r,g,b,count] of [...groups.values()].sort((a,b)=>b[3]-a[3])){
    const rgb=[r,g,b].map(n=>Math.round(n/count));
    if(chosen.every(([a,b,c])=>Math.hypot(rgb[0]-a,rgb[1]-b,rgb[2]-c)>68))chosen.push(rgb);
    if(chosen.length===4)break;
  }
  return chosen.map(rgb=>'#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join(''));
}
