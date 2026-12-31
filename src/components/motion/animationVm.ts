import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import {DefaultIntrinsics,newQuickJSWASMModuleFromVariant,type QuickJSContext,type QuickJSHandle} from 'quickjs-emscripten-core';
import {parseScene,validAnimation,type AnimationPicture} from '../../models/animationScene';
import {guest} from './animationProgram';

export type SceneSettings={width:number;height:number;frames:number;fps:number;picture:AnimationPicture};
const moduleReady=newQuickJSWASMModuleFromVariant(variant);
const numbers:Record<string,number>={
  save:0,restore:0,beginPath:0,closePath:0,moveTo:2,lineTo:2,rect:4,roundRect:5,arcTo:5,bezierCurveTo:6,
  quadraticCurveTo:4,stroke:0,clip:0,fillRect:4,strokeRect:4,clearRect:4,translate:2,scale:2,rotate:1,
  transform:6,setTransform:6,resetTransform:0,
};
const numeric=(n:any)=>Number.isFinite(n)&&Math.abs(n)<=1e6;
const color=(s:any)=>typeof s==='string'&&s.length<=100&&/^(?:#[0-9a-f]{3,8}|[a-z]+|(?:rgba?|hsla?)\([0-9.,%\s+/-]+\))$/i.test(s);
const oneOf=(s:any,...choices:string[])=>choices.includes(s);
function style(k:any,v:any,gradients:number){
  switch(k){
    case 'fillStyle':case 'strokeStyle':return color(v)||(Number.isInteger(v)&&v>0&&v<=gradients);
    case 'shadowColor':return color(v);
    case 'lineCap':return oneOf(v,'round','square','butt');
    case 'lineJoin':return oneOf(v,'round','bevel','miter');
    case 'textAlign':return oneOf(v,'center','left','right','start','end');
    case 'textBaseline':return oneOf(v,'top','middle','bottom','hanging','alphabetic','ideographic');
    case 'globalCompositeOperation':return oneOf(v,'source-over','source-atop','source-in','screen','multiply','overlay','lighter','destination-out','destination-over');
    case 'font':return typeof v==='string'&&v.length<180&&/^[a-zA-Z0-9."'\s,-]+$/.test(v)&&
      !!v.match(/(?:^|\s)([\d.]+)px\s/i)&&parseFloat(v.match(/(?:^|\s)([\d.]+)px\s/i)[1])<=2048;
    case 'shadowBlur':return numeric(v)&&v>=0&&v<=64;
    case 'shadowOffsetX':case 'shadowOffsetY':case 'lineDashOffset':case 'globalAlpha':case 'lineWidth':return numeric(v);
    default:return false;
  }
}
// Never trust guest output. Only the exact method/property names below can reach Canvas.
export function displayList(data:string){
  const error=()=>Error('Unsupported drawing command or value.');
  if(data.length>800000)throw error();
  const ops=JSON.parse(data);
  if(!Array.isArray(ops)||ops.length>12000)throw error();
  let depth=0,gradients=0,marks=0;
  for(const item of ops){
    if(!Array.isArray(item)||item.length>10||typeof item[0]!=='string')throw error();
    const [op,...a]=item;
    const n=a.length;
    if(op==='save'&&++depth>64||op==='restore'&&--depth<0)throw error();
    if(['fill','stroke','fillRect','strokeRect','fillText','strokeText','clearRect','clip'].includes(op)&&++marks>2000)throw error();
    if(Object.hasOwn(numbers,op)&&n===numbers[op]&&a.every(numeric))continue;
    if(op==='set'&&n===2&&style(a[0],a[1],gradients))continue;
    if(op==='arc'||op==='ellipse'){
      const count=op==='arc'?5:7;
      if((n===count||n===count+1&&typeof a[count]==='boolean')&&a.slice(0,count).every(numeric)&&a[2]>=0&&(count===5||a[3]>=0))continue;
    }
    if((op==='fillText'||op==='strokeText')&&(n===3||n===4)&&typeof a[0]==='string'&&a[0].length<=1000&&a.slice(1).every(numeric))continue;
    if(op==='setLineDash'&&n===1&&Array.isArray(a[0])&&a[0].length<=32&&a[0].every((v:any)=>numeric(v)&&v>=0))continue;
    if(op==='fill'&&(n===0||n===1&&oneOf(a[0],'evenodd','nonzero')))continue;
    if((op==='createLinearGradient'&&n===5||op==='createRadialGradient'&&n===7)&&a[0]===gradients+1&&gradients<64&&a.every(numeric)){gradients++;continue;}
    if(op==='stop'&&n===3&&Number.isInteger(a[0])&&a[0]>0&&a[0]<=gradients&&numeric(a[1])&&a[1]>=0&&a[1]<=1&&color(a[2]))continue;
    throw error();
  }
  if(depth||!marks)throw error();
  return ops;
}

const sourceOffset=guest.slice(0,guest.indexOf('/* AGENT SOURCE */')).split('\n').length-1;
// Never forward the thrown value, stack or code verbatim into a repair request.
// Use a known JS exception class and positions relative to the editable source.
function diagnostic(vm:QuickJSContext,exception:QuickJSHandle,source:string){
  const generic='Check the animation JavaScript.';
  if(vm.typeof(exception)!=='object'||vm.eq(exception,vm.null))return generic;
  const read=(k:string)=>{
    const property=vm.getProp(exception,k);
    try{return vm.typeof(property)==='string'?vm.getString(property).slice(0,1000):'';}
    finally{property.dispose();}
  };
  try{
    const name=read('name');
    if(!['ReferenceError','SyntaxError','TypeError','RangeError'].includes(name))return generic;
    const detail=read('message');
    const field=detail.match(/^'([A-Za-z_$][\w$]{0,50})' is not defined/)?.[1];
    const loc=read('stack').match(/\bshot\.js:(\d{1,6})(?::(\d{1,6}))?/);
    const count=source.split('\n').length;
    const line=Number(loc?.[1])-sourceOffset;
    const position=line>0&&line<=count+4?'L'+Math.min(line,count)+(line<=count&&loc[2]?' · '+loc[2]:''):'';
    return ['JS',name,field,position].filter(Boolean).join(' · ');
  }catch{return generic;}
}

export async function animationVm({width,height,frames,fps,picture}:SceneSettings){
  if(!validAnimation(picture))throw Error('Check the animation HTML and JavaScript.');
  const nodes=parseScene(picture.html);
  const engine=await moduleReady;
  const source=guest.replace('/* AGENT SOURCE */',()=>picture.js+'\n');
  return (frame:number)=>{
    const vm=engine.newContext({intrinsics:{...DefaultIntrinsics,Date:false}});
    try{
      vm.runtime.setMemoryLimit(16*1024*1024);
      vm.runtime.setMaxStackSize(512*1024);
      const until=performance.now()+100;
      vm.runtime.setInterruptHandler(()=>performance.now()>until);
      const code=source+'('+JSON.stringify({width,height,frame,frames,fps,nodes})+')';
      const result=vm.evalCode(code,'shot.js',{type:'global'});
      if(!('value' in result)){
        const reason=performance.now()>=until?'Animation exceeded the frame time limit.':diagnostic(vm,result.error,picture.js);
        result.error.dispose();
        throw Error(reason);
      }
      try{
        if(vm.typeof(result.value)!=='string')throw Error('Check the animation JavaScript.');
        return displayList(vm.getString(result.value));
      }finally{result.value.dispose();}
    }finally{vm.dispose();}
  };
}
