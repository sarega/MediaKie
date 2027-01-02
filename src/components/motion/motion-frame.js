// The only composition script, bundled verbatim by Vite. Runs inside the
// HyperFrames player's opaque, offline frame. No text is parsed as HTML.
(() => {
  const canvas = document.getElementById('motion-layer');
  // Capture to a second canvas on demand. The editor stays parked on the
  // reviewed frame while the runtime seeks through the full source for export.
  let raster,ctx=canvas.getContext('2d');
  const w = canvas.width, h = canvas.height, unit = Math.min(w,h)/720;
  // Capture this exact seek before returning to the embedded player. Chromium
  // can postpone idle toBlob tasks for seconds per frame in an isolated player.
  // One bounded PNG crosses the port. No URL or source file leaves the frame.
  function snapshot(target){
    const png=target.toDataURL('image/png');
    if(!png.startsWith('data:image/png;base64,'))throw Error('Frame capture failed');
    const base64=png.slice(png.indexOf(',')+1);
    let bytes;
    if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(base64);
    else{
      const raw=atob(base64);
      bytes=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    }
    return new Blob([bytes],{type:'image/png'});
  }
  const rate = Number(canvas.dataset.rate);
  const ease = n => 1 - Math.pow(1 - Math.min(1,Math.max(0,n)),3);
  const limit = (x,a,b) => Math.max(a,Math.min(x,b));
  const font = (size,weight=650) => {
    ctx.font = weight+' '+size+'px -apple-system, BlinkMacSystemFont, "Segoe UI", "Thonburi", "Leelawadee UI", sans-serif';
    ctx.textBaseline = 'middle';
  };
  const box = (x,y,width,height,radius,color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x,y,width,height,radius);
    ctx.fill();
  };
  const line = (x,y,toX,toY,width,color) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x,y); ctx.lineTo(toX,toY);
    ctx.stroke();
  };
  const dot = (x,y,radius,color) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x,y,radius,0,Math.PI*2); ctx.fill();
  };
  function label(text,x,y,color,size,maxWidth,weight=650) {
    if (!text) return;
    font(size,weight);
    ctx.fillStyle=color;
    ctx.fillText(text,x,y,maxWidth);
  }
  const photos=new Map();
  function chart(c,f,p,x,y) {
    const {rows,unit:unitName,source}=c.data;
    const {width,height,scale,row,pad,title,note,label:labelSize,value,labelWidth,valueWidth}=c.layout;
    const bars=c.kind==='bars',diagram=c.kind==='diagram',accent=c.color;
    const margin=20*unit;
    const left=limit(x-width*scale/2,margin,w-margin-width*scale);
    const top=limit(y-height*scale/2,margin,h-margin-height*scale);
    ctx.translate(left,top+(1-p)*15*scale);
    ctx.scale(scale,scale);
    box(0,0,width,height,24,'#0c1423f2');
    box(pad,0,Math.min(130,width*.2)*p,5,2.5,accent);
    ctx.textAlign='left';
    const photo=photos.get(c.image?.assetId);
    if(photo){
      ctx.save();
      ctx.beginPath(); ctx.arc(pad+27,52,27,0,Math.PI*2);ctx.clip();
      ctx.drawImage(photo,pad,25,54,54);ctx.restore();
    }
    label(c.text,pad+(photo?72:0),52,'#ffffff',title,width-2*pad-(photo?72:0));
    line(pad,94,width-pad,94,1.4,'#ffffff30');
    const min=Math.min(0,...rows.map(r=>r.value));
    const max=Math.max(0,...rows.map(r=>r.value));
    const start=pad+labelWidth+18,end=width-pad-valueWidth-18;
    const per=(end-start)/(max-min||1);
    const baseline=start-min*per;
    const alpha=ctx.globalAlpha;
    const step=Math.max(1,c.duration*.62/rows.length);
    for(const [i,r] of rows.entries()){
      const cy=100+row*(i+.5);
      const t=bars?ease((f+1-i*step*.27)/Math.max(1,c.duration*.36)):ease((f+1-i*step)/step);
      ctx.globalAlpha=alpha*(.36+.64*t);
      if(bars){
        label(r.label,pad,cy,'#f4f6fb',labelSize,labelWidth);
        box(start,cy-10,end-start,20,6,'#ffffff17');
        if(r.value){
          const edge=baseline+per*r.value*t;
          box(Math.min(baseline,edge),cy-10,Math.abs(edge-baseline),20,4,accent);
        }
        line(baseline,cy-14,baseline,cy+14,2,'#ecf3ffbc');
        ctx.textAlign='right';
        label((r.value??'–')+' '+unitName,width-pad,cy,'#fff',value,valueWidth);
        ctx.textAlign='left';
      }else if(diagram){
        const middle=width/2;
        if(i){
          line(middle,cy-row+25,middle,cy-28,3,accent);
          line(middle-6,cy-35,middle,cy-28,3,accent);
          line(middle+6,cy-35,middle,cy-28,3,accent);
        }
        box(pad,cy-23,width-2*pad,46,13,'#ffffff18');
        box(pad,cy-13,4,26,2,accent);
        ctx.textAlign='center';
        label(r.label,middle,cy,'#ffffff',labelSize,labelWidth);
      }else{
        dot(pad+21,cy,21,'#ffffff1a');
        ctx.textAlign='center';
        label(String(i+1),pad+21,cy,accent,24,38);
        ctx.textAlign='left';
        label(r.label,pad+62+(1-t)*7,cy,'#fff',labelSize,labelWidth);
      }
    }
    ctx.globalAlpha=alpha;
    ctx.textAlign='left';
    if(source)label(source,pad,height-29,'#b9c7dd',note,width-2*pad,500);
  }
  function paint(c,f) {
    if (f<0 || f>=c.duration) return;
    const appear=Math.max(1,Math.min(rate*.42,c.duration*.34));
    const p=ease((f+1)/appear);
    const out=ease((c.duration-f)/Math.max(1,Math.min(rate*.24,c.duration*.25)));
    const x=c.x*w/100, y=c.y*h/100, tx=c.toX*w/100, ty=c.toY*h/100;
    const s=unit*c.size/100, accent=c.color, ink='#101724ed';
    const margin=22*unit;
    ctx.save();
    ctx.globalAlpha=p*out*((c.alpha??100)/100);
    ctx.lineJoin=ctx.lineCap='round';
    ctx.textAlign='center';
    const shadow=()=>{
      ctx.shadowColor='rgba(0,0,0,.65)';
      ctx.shadowBlur=12*unit;
      ctx.shadowOffsetY=3*unit;
    };
    if(c.data&&c.layout){
      chart(c,f,p,x,y);
    } else if (c.kind==='arrow'||c.kind==='callout') {
      const arrow=c.kind==='arrow';
      const angle=Math.atan2(ty-y,tx-x);
      const endX=c.attached?tx:x+(tx-x)*p, endY=c.attached?ty:y+(ty-y)*p;
      const d=Math.min(Math.hypot(tx-x,ty-y)/3,18*s)*p;
      ctx.save();
      shadow();
      line(x,y,endX,endY,(arrow?5:3)*s,accent);
      if (arrow) {
        for(const side of [-1,1]){
          const a=angle+side*.58;
          line(endX,endY,endX-Math.cos(a)*d,endY-Math.sin(a)*d,5*s,accent);
        }
      } else {
        dot(endX,endY,9*s,ink);
        dot(endX,endY,5*s,accent);
        ctx.beginPath();
        ctx.arc(endX,endY,(14+(1-p)*8)*s,0,Math.PI*2);
        ctx.strokeStyle=accent;ctx.lineWidth=2*s;ctx.stroke();
      }
      ctx.restore();
      if(c.text){
        font(29*s);
        const bw=Math.min(w*.82,ctx.measureText(c.text).width+42*s);
        const bx=limit(x,margin+bw/2,w-margin-bw/2);
        const by=limit(y,margin+31*s,h-margin-31*s);
        box(bx-bw/2,by-30*s,bw,60*s,12*s,ink);
        box(bx-bw/2,by-15*s,4*s,30*s,2*s,accent);
        label(c.text,bx,by,'#ffffff',29*s,bw-30*s);
      }
    } else if(c.kind==='lower-third') {
      font(38*s);
      const primary=ctx.measureText(c.text).width;
      font(24*s,500);
      const bw=Math.min(w-2*margin,Math.max(primary,ctx.measureText(c.detail).width)+63*s);
      const bh=(c.detail?118:84)*s;
      const bx=limit(x,margin,w-bw-margin), by=limit(y,bh/2+margin,h-bh/2-margin);
      ctx.translate(bx-36*unit*(1-p),by);
      box(0,-bh/2,bw,bh,8*s,ink);
      box(0,-bh*p/2,6*s,bh*p,3*s,accent);
      ctx.textAlign='left';
      label(c.text,28*s,c.detail?-17*s:0,'#ffffff',38*s,bw-50*s);
      label(c.detail,28*s,25*s,'#d3dfeb',24*s,bw-50*s,500);
    } else {
      const title=c.kind==='title';
      const mainSize=(title?68:48)*s;
      font(mainSize);
      const bw=Math.min(w*.87,ctx.measureText(c.text).width);
      const bh=(title&&c.detail?98:62)*s;
      const bx=limit(x,margin+bw/2,w-margin-bw/2),by=limit(y,margin+bh,h-margin-bh);
      ctx.translate(bx,by+(1-p)*24*s);
      shadow();
      if(title) {
        const width=Math.min(124*s,bw)*p;
        box(-width/2,-(c.detail?79:66)*s,width,5*s,3*s,accent);
        label(c.text,0,c.detail?-16*s:0,'#fff',mainSize,w*.87);
        label(c.detail,0,48*s,'#ffffff',27*s,Math.min(w*.87,2*Math.min(bx,w-bx)-2*margin),500);
      } else {
        ctx.scale(.92+p*.08,.92+p*.08);
        label(c.text,0,0,accent,mainSize,w*.87);
      }
    }
    ctx.restore();
  }

  // Everything in this list has passed the worker's exact Canvas allowlist.
  // The composition receives data only. No project scripts run in this document.
  function rasterize(ops){
    const gradients=[];
    ctx.save();ctx.beginPath();
    try{
      for(const [name,...a] of ops){
        if(name==='set'){
          const [key,value]=a;
          ctx[key]=typeof value==='number'&&(key==='fillStyle'||key==='strokeStyle')?gradients[value]:value;
        }else if(name==='createLinearGradient'||name==='createRadialGradient'){
          gradients[a[0]]=ctx[name](...a.slice(1));
        }else if(name==='stop')gradients[a[0]].addColorStop(a[1],a[2]);
        else ctx[name](...a);
      }
    }finally{ctx.restore();ctx.beginPath();}
  }
  let cues=[],commands,lastTime,painted;
  function draw(time) {
    lastTime=time;
    painted=true;
    const frame=Math.round(time*rate);
    ctx.clearRect(0,0,w,h);
    if(commands)rasterize(commands);
    for(const c of cues)paint(c,frame-c.start);
    return frame;
  }
  // The app-owned capture page installs no message listener. It receives
  // only validated, frame-resolved drawing data over the private CDP session.
  if(canvas.dataset.capture==='offline'){
    window.__mkPaint=(frame,items,images)=>{
      for(const [key,base64] of images){
        const bytes=Uint8ClampedArray.from(atob(base64),v=>v.charCodeAt(0));
        const thumb=document.createElement('canvas');
        thumb.width=thumb.height=160;
        thumb.getContext('2d').putImageData(new ImageData(bytes,160,160),0,0);
        photos.set(key,thumb);
      }
      cues=items;
      return draw(frame/rate);
    };
    return;
  }
  // Driven by the local HyperFrames runtime. A seek to the same time can be
  // deduplicated, so redraw edited text at the last acknowledged time as well.
  window.addEventListener('hf-seek',e=>draw(e.detail.time));
  let bound=false;
  window.addEventListener('message',event=>{
    if(bound||event.source!==parent||event.data!=='kai-motion' || !event.ports[0])return;
    bound=true;
    const port=event.ports[0];
    port.onmessage=({data:{id,frame,items,capture,images,commands:list}})=>{
      try{
        const target=capture?(raster??=canvas.cloneNode(false)):canvas;
        ctx=target.getContext('2d');
        for(const [key,pixels] of images||[]){
          const thumb=document.createElement('canvas');
          thumb.width=pixels.width;thumb.height=pixels.height;
          thumb.getContext('2d').putImageData(pixels,0,0);
          photos.set(key,thumb);
        }
        cues=items;commands=list;
        painted=false;
        const seek=window.__hf?.seek??window.__player.renderSeek;
        seek(frame/rate,{exact:true});
        if(lastTime===undefined||Math.round(lastTime*rate)!==frame)throw Error('Frame mismatch');
        if(!painted)draw(lastTime);
        const png=capture?snapshot(target):undefined;
        port.postMessage({id,frame,png});
      }catch{port.postMessage({id,failed:true});}
    };
    function ready(){
      if(!(window.__hf?.seek||window.__player?.renderSeek)){setTimeout(ready,20);return;}
      port.postMessage({ready:true});
    }
    ready();
  });
})();
