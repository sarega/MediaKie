// This string runs ONLY in a fresh QuickJS heap, inside the animation worker.
// It has no callbacks into the host. The only result is a bounded JSON display list.
export const guest=String.raw`
(function(input){
  "use strict";
  const {width,height,frame,fps,frames,nodes}=input;
  const duration=frames/fps,t=frame/fps,progress=frame/Math.max(1,frames-1);
  const w=width,h=height,p=progress,time=t;
  let seed=18419;
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const list=[],stack=[],canvas=nodes.find(n=>n.tag==='canvas'),root=nodes[0];
  const document={
    getElementById(id){return nodes.find(n=>n.id===id)||null},
    querySelector(sel){return sel[0]==='#'?this.getElementById(sel.slice(1)):nodes.find(n=>n.tag===sel)||null}
  };
  function emit(...args){
    if(list.length>=12000)throw Error('Too many drawing commands');
    list.push(args);
  }
  const ctx={canvas};
  Object.assign(canvas,{width,height,getContext:k=>k==='2d'?ctx:null});
  const state={fillStyle:'#000000',strokeStyle:'#000000',lineWidth:1,globalAlpha:1,font:'10px sans-serif',
    textAlign:'start',textBaseline:'alphabetic',lineCap:'butt',lineJoin:'miter',lineDashOffset:0,
    shadowColor:'transparent',shadowBlur:0,shadowOffsetX:0,shadowOffsetY:0,globalCompositeOperation:'source-over'};
  for(const key of Object.keys(state))Object.defineProperty(ctx,key,{
    get(){return state[key]},set(value){state[key]=value;emit('set',key,value&&typeof value==='object'?value.g:value)}
  });
  for(const key of ['beginPath','closePath','moveTo','lineTo','rect','arc','arcTo','ellipse','bezierCurveTo',
    'quadraticCurveTo','fill','stroke','fillRect','strokeRect','clearRect','translate','scale','rotate',
    'transform','setTransform','resetTransform','clip','setLineDash']){
    ctx[key]=(...args)=>emit(key,...args);
  }
  ctx.save=()=>{stack.push({...state});emit('save')};
  ctx.restore=()=>{if(stack.length){Object.assign(state,stack.pop());emit('restore')}};
  ctx.roundRect=(x,y,w,h,r=0)=>emit('roundRect',x,y,w,h,Array.isArray(r)?r[0]:r);
  ctx.measureText=value=>({width:Array.from(String(value)).length*(parseFloat((state.font.match(/[\d.]+px/)||['10'])[0]))*.56});
  for(const k of ['strokeText','fillText'])ctx[k]=(v,x,y,max)=>emit(k,String(v),x,y,...(max==null?[]:[max]));
  let count=0;
  for(const k of ['createLinearGradient','createRadialGradient'])ctx[k]=(...params)=>{
    const g=++count;emit(k,g,...params);
    return {g,addColorStop:(at,color)=>emit('stop',g,at,color)};
  };
  const dim=(v,size,fallback)=>v==null?fallback:parseFloat(v)*(String(v).endsWith('%')?size/100:1);
  const background=el=>el.style.backgroundColor||el.style.background;
  const paintBox=(el)=>{
    const a=el.style;
    if(a.display==='none')return;
    const heading=el.tag==='h1'||el.tag==='h2';
    const x=dim(a.left,w,w/2),y=dim(a.top,h,heading?h*.12:h/2);
    const dw=dim(a.width,w,w*.9),dh=dim(a.height,h,h*.1);
    ctx.save();ctx.translate(x,y);
    if(a.opacity!=null)ctx.globalAlpha=Math.min(1,Math.max(0,+a.opacity));
    for(const m of String(a.transform||'').matchAll(/(scale|translateX|translateY|translate|rotate)\(([^)]+)\)/g)){
      const [v,b]=m[2].split(/,\s*|\s+/);
      if(m[1]==='scale')ctx.scale(+v,b?+b:+v);
      else if(m[1]==='rotate')ctx.rotate(parseFloat(v)*(v.endsWith('deg')?Math.PI/180:1));
      else ctx.translate(m[1]==='translateY'?0:dim(v,dw,0),dim(m[1]==='translateY'?v:b,dh,0));
    }
    if(background(el)){
      ctx.fillStyle=background(el);
      ctx.beginPath();ctx.roundRect(-dw/2,-dh/2,dw,dh,dim(a.borderRadius,dh,0));ctx.fill();
    }
    if(el.textContent.trim()){
      const big=heading;
      ctx.fillStyle=a.color||root.style.color||'#ffffff';
      ctx.textBaseline='middle';ctx.textAlign=a.textAlign||'center';
      ctx.font=(a.fontWeight||(big?'700':'500'))+' '+dim(a.fontSize,h,h*(big ? .077 : .043))+'px sans-serif';
      ctx.fillText(el.textContent.trim(),0,0,dw);
    }
    ctx.restore();
  };
  // Small drawing primitives for models that work better with short calls.
  // These use exactly the same checked Canvas protocol as handwritten code.
  const art={
    ease(a=0,b=1){const v=Math.min(1,Math.max(0,(p-a)/(b-a||1)));return v*v*(3-2*v)},
    mix(a,b,s=p){return a+(b-a)*s},
    circle(x,y,r,color){ctx.save();ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();ctx.restore()},
    box(x,y,w,h,color,r=0){ctx.save();ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();ctx.restore()},
    line(x,y,X,Y,color='#fff',size=3){
      ctx.save();ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.lineCap='round';
      ctx.strokeStyle=color;ctx.lineWidth=size;ctx.stroke();ctx.restore();
    },
    arrow(x,y,X,Y,color='#fff',size=4){
      const a=Math.atan2(Y-y,X-x),length=4*size;
      art.line(x,y,X,Y,color,size);
      for(const side of [-.5,.5])art.line(X,Y,X-length*Math.cos(a+side),Y-length*Math.sin(a+side),color,size);
    },
    label(text,x,y,size=36,color='#fff'){
      ctx.save();ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='600 '+size+'px sans-serif';ctx.fillText(text,x,y,w*.88);ctx.restore();
    },
    path(points,color,strokeWidth=0){
      ctx.save();ctx.beginPath();ctx.moveTo(...points[0]);for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
      if(strokeWidth>0){ctx.strokeStyle=color;ctx.lineWidth=strokeWidth;ctx.stroke()}
      else{ctx.closePath();ctx.fillStyle=color;ctx.fill()}
      ctx.restore();
    },
    glow(x,y,r,color){
      const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'transparent');
      art.circle(x,y,r,g);
    }
  };
  const scene={width,height,duration,fps,frames,frame,t,time,progress,document,canvas,art};
  (function(){
    /* AGENT SOURCE */
    if(typeof draw==='function')draw(ctx,t,scene);
  })();
  while(stack.length)ctx.restore();
  // Render the HTML background behind the transparent canvas and text above it.
  list.unshift(['save']);emit('restore');
  if(background(root)||background(canvas)){
    emit('save');emit('set','globalCompositeOperation','destination-over');
    emit('set','fillStyle',background(canvas)||background(root));emit('fillRect',0,0,w,h);emit('restore');
  }
  Object.assign(state,{globalAlpha:1});
  for(const node of nodes)if(node!==root&&node!==canvas)paintBox(node);
  return JSON.stringify(list);
})
`;
