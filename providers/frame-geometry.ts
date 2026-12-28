import type {SequenceClip} from '../src/models/assets';
import {points,valueAt,type Lane} from '../src/models/automation';
import {envelope} from './automation-expression';
import {clipDuration} from '../src/models/sequence';
import {fpsRational} from '../src/models/timebase';

// The padded border supplies black/transparent pixels when the inverse sample
// falls outside the source. The working buffer stays within eight pixels of HD/4K.
export function frameFilter(c:SequenceClip,w:number,h:number,fps:number,alpha=false,autoScale=1,still=false){
  const {num,den}=fpsRational(fps);
  // libavfilter perspective numbers input frames from 1, while clip time starts at 0.
  const t='((in-1)*'+den+'/'+num+')',duration=clipDuration(c,fps);
  const lane=(name:Lane,base=0)=>envelope(points(c,name),c[name]??base,t);
  const animated=c.keyframes?.length;
  let scale='('+lane('scale',1)+')*'+(animated?1:autoScale),x=lane('x'),y=lane('y');
  if(!animated&&c.motion&&c.motion!=='none'){
    const p='clip('+t+'/'+duration+',0,1)';
    if(c.motion==='zoom-in')scale+='*(1+0.18*'+p+')';
    else if(c.motion==='zoom-out')scale+='*(1.18-0.18*'+p+')';
    else {scale+='*1.16';x='('+x+')+'+(c.motion==='pan-left'?'(-8+16*'+p+')':'(8-16*'+p+')');}
  }
  const filters=[alpha?'format=yuva444p':'format=yuv444p'];
  const commands=new Map<number,string[]>();
  const frames=still?1:Math.round(duration*fps);
  const command=(frame:number,str:string)=>{
    const list=commands.get(frame)??[];
    list.push(str);commands.set(frame,list);
  };
  const register=(name:Lane,at:(n:number)=>number,onChange:(frame:number,n:number)=>void)=>{
    let prev=at(valueAt(c,name,0));
    const keys=points(c,name);
    const until=keys.length?Math.min(frames,Math.ceil(keys.at(-1)!.time*fps)+2):0;
    for(let i=1;i<until;i++){
      const value=at(valueAt(c,name,i*den/num));
      if(value!==prev){onChange(i,value);prev=value;}
    }
  };
  for(const name of ['cropLeft','cropRight','cropTop','cropBottom'] as const){
    if(!c[name]&&!c.visualKeys?.[name]?.length)continue;
    const horizontal=name==='cropLeft'||name==='cropRight',low=name==='cropTop'||name==='cropLeft';
    const size=horizontal?w:h;
    const position=(percent:number)=>Math.round((low?1:-1)*size*(percent/100-1));
    const start=position(valueAt(c,name,0)),target='drawbox@'+name;
    filters.push(target+'=x='+(horizontal?start:0)+':y='+(horizontal?0:start)+':w='+w+':h='+h+':color=black'+(alpha?'@0':'')+':replace=1:t=fill');
    register(name,position,(f,v)=>command(f,target+(horizontal?' x ':' y ')+v));
  }
  const corners:string[]=[];
  for(let i=0;i<4;i++){
    // Registers 0-3 belong to the curve evaluator. Compute x and y in the same origin as CSS / Core Image.
    const prep='st(4,'+lane('anchorX')+'*'+w+'/100);st(5,'+lane('anchorY')+'*'+h+'/100);st(6,'+
      lane('rotation')+'*PI/180);st(7,'+scale+');st(8,('+(i&1?'W/2':'-W/2')+'-ld(4))*'+(c.flipX?-1:1)+
      ');st(9,('+(i&2?'H/2':'-H/2')+'-ld(5))*'+(c.flipY?-1:1)+');';
    corners.push("x"+i+"='"+prep+'W/2+ld(4)+('+x+')*'+w+"/100+ld(7)*(cos(ld(6))*ld(8)-sin(ld(6))*ld(9))'",
      "y"+i+"='"+prep+'H/2+ld(5)+('+y+')*'+h+"/100+ld(7)*(sin(ld(6))*ld(8)+cos(ld(6))*ld(9))'");
  }
  filters.push('pad='+(w+8)+':'+(h+8)+':4:4:color=black'+(alpha?'@0':''),
    'perspective=sense=destination:interpolation=cubic:eval=frame:'+corners.join(':'),'crop='+w+':'+h+':4:4');
  if(c.visualKeys?.opacity?.length||!alpha&&(c.opacity??1)!==1){
    const names=alpha?['aa']:['rr','gg','bb'],op=valueAt(c,'opacity',0);
    filters.push(alpha?'format=rgba':'format=gbrp','colorchannelmixer@op='+names.map(k=>k+'='+op).join(':'));
    register('opacity',v=>+v.toFixed(6),(i,v)=>names.forEach(k=>command(i,'colorchannelmixer@op '+k+' '+v)));
  }
  if(commands.size){
    const list=[...commands].sort((a,b)=>a[0]-b[0]).map(([i,cmds])=>((i-.25)*den/num).toFixed(7)+' '+cmds.join(', '));
    filters.unshift("sendcmd=c='"+list.join('; ')+"'");
  }
  return ','+filters.join(',');
}
