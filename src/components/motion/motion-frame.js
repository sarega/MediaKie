// The only composition script, bundled verbatim by Vite. Runs inside the
// HyperFrames player's opaque, offline frame. No text is parsed as HTML.
(() => {
  const canvas = document.getElementById('motion-layer');
  // Capture to a second canvas on demand. The editor stays parked on the
  // reviewed frame while the runtime seeks through the full source for export.
  let raster,ctx=canvas.getContext('2d');
  const w = canvas.width, h = canvas.height, unit = Math.min(w,h)/720;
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
  function paint(c,f) {
    if (f<0 || f>=c.duration) return;
    const appear=Math.max(1,Math.min(rate*.42,c.duration*.34));
    const p=ease((f+1)/appear);
    const out=ease((c.duration-f)/Math.max(1,Math.min(rate*.24,c.duration*.25)));
    const x=c.x*w/100, y=c.y*h/100, tx=c.toX*w/100, ty=c.toY*h/100;
    const s=unit*c.size/100, accent=c.color, ink='#101724ed';
    const margin=22*unit;
    ctx.save();
    ctx.globalAlpha=p*out;
    ctx.lineJoin=ctx.lineCap='round';
    ctx.textAlign='center';
    const shadow=()=>{
      ctx.shadowColor='rgba(0,0,0,.65)';
      ctx.shadowBlur=12*unit;
      ctx.shadowOffsetY=3*unit;
    };
    if (c.kind==='arrow'||c.kind==='callout') {
      const arrow=c.kind==='arrow';
      const angle=Math.atan2(ty-y,tx-x);
      const endX=x+(tx-x)*p, endY=y+(ty-y)*p;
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

  let cues=[],lastTime,painted;
  function draw(time) {
    lastTime=time;
    painted=true;
    const frame=Math.round(time*rate);
    ctx.clearRect(0,0,w,h);
    for(const c of cues)paint(c,frame-c.start);
    return frame;
  }
  // Driven by the local HyperFrames runtime. A seek to the same time can be
  // deduplicated, so redraw edited text at the last acknowledged time as well.
  window.addEventListener('hf-seek',e=>draw(e.detail.time));
  let bound=false;
  window.addEventListener('message',event=>{
    if(bound||event.source!==parent||event.data!=='kai-motion' || !event.ports[0])return;
    bound=true;
    const port=event.ports[0];
    port.onmessage=async({data:{id,frame,items,capture}})=>{
      try{
        const target=capture?(raster??=canvas.cloneNode(false)):canvas;
        ctx=target.getContext('2d');
        cues=items;
        painted=false;
        const seek=window.__hf?.seek??window.__player.renderSeek;
        seek(frame/rate,{exact:true});
        if(lastTime===undefined||Math.round(lastTime*rate)!==frame)throw Error('Frame mismatch');
        if(!painted)draw(lastTime);
        const png=capture?await new Promise(resolve=>target.toBlob(resolve,'image/png')):undefined;
        if(capture&&!png)throw Error('Frame capture failed');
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
