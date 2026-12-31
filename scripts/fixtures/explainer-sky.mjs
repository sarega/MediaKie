// A deterministic model reply used by both the server and the interactive tests.
// Original hand-authored HTML + canvas animation. No external images, fonts or scripts.
export const article='กลางวันกับกลางคืนเกิดขึ้นเพราะโลกหมุนรอบตัวเอง ด้านที่หันเข้าหาดวงอาทิตย์จะสว่าง เมื่อจุดที่เรายืนอยู่หมุนไปทางด้านที่หันออกจากดวงอาทิตย์ แสงอาทิตย์จะส่องมาไม่ถึง เราจึงเห็นท้องฟ้ามืดลง';
const lines=[
  ['โลกหมุนรอบตัวเอง','โลกของเรา หมุนรอบตัวเองตลอดเวลา'],
  ['กลางวัน','เมื่อเราอยู่ด้านที่รับแสงอาทิตย์ เราจะเห็นท้องฟ้าสว่าง'],
  ['กลางคืน','พอโลกหมุนพาเราไปอีกด้านหนึ่ง ท้องฟ้าก็มืดลง'],
];
// The same camera and palette are used over all three cuts.
function draw(ctx,t){
  const q=(part+progress)/3,pi=Math.PI,tau=2*pi;
  const lerp=(a,b,v)=>a+(b-a)*v;
  const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
  const circle=(x,y,r,fill,stroke,l=1)=>{
    ctx.beginPath();ctx.arc(x,y,r,0,tau);
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=l;ctx.stroke()}
  };
  const line=(x,y,a,b,color,weight)=>{
    ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke()
  };
  const glow=(x,y,r,colors)=>{
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
    circle(x,y,r,g);
  };
  ctx.scale(w/1280,h/720);
  glow(771,339,640,['#174c68','#0d1b36','#0b112500']);
  for(let i=0;i<170;i++){
    const x=Math.random()*1280,y=Math.random()*720;
    const r=Math.random()*1.4+.3;
    ctx.globalAlpha=.45+.32*Math.sin(i+18*q);
    circle(x,y,r,'#d4f7ff');
  }
  ctx.globalAlpha=1;
  const zoom=1+.15*smooth(q*1.5);
  ctx.translate(780,367);ctx.scale(zoom,zoom);ctx.translate(-780,-367);
  const sx=187,sy=366;
  glow(sx,sy,334,['#ffae42','#f075333e','#fa592300']);
  for(let i=0;i<19;i++){
    const a=i*tau/19+q*.45;
    line(sx+Math.cos(a)*120,sy+Math.sin(a)*120,sx+Math.cos(a)*139,sy+Math.sin(a)*139,'#ffcb68',4)
  }
  glow(sx,sy,106,['#fff9d7','#ffe889','#ff932f']);
  for(let i=-2;i<=2;i++){
    const y=sy+i*63;
    ctx.globalAlpha=.18+.4*smooth(4*q);
    line(311,y,827,y,'#f8d68b',1.8);
    const x=295+((q*910+i*61+500)%487);
    ctx.globalAlpha=.92;
    line(x-16,y-7,x,y,'#ffe6a4',2.5);line(x-16,y+7,x,y,'#ffe6a4',2.5);
  }
  ctx.globalAlpha=1;
  const R=194;
  ctx.translate(860,sy);
  glow(0,0,R+50,['#40aeed','#6bdcfc66','#60ccfe00']);
  circle(0,0,R+4,'#a6e4ff');
  ctx.save();circle(0,0,R,'#298dbd');ctx.clip();
  const spin=pi*(q-2/3)*.74;
  for(let i=0;i<22;i++){
    const lon=i*2.4+spin-.1;
    const lat=Math.sin(i*1.77)*1.14;
    const z=Math.cos(lon);
    if(z<-.08)continue;
    ctx.save();ctx.translate(Math.sin(lon)*Math.cos(lat)*R,Math.sin(lat)*R);
    ctx.scale(Math.max(.05,z),Math.cos(lat));ctx.rotate(i*.4);
    ctx.beginPath();
    for(let j=0;j<=30;j++){
      const a=j*tau/30;
      const r=(1+.16*Math.sin(a*3)+.07*Math.cos(5*a))*(i%2?48:32);
      const x=1.45*r*Math.cos(a),y=r*Math.sin(a);
      if(j)ctx.lineTo(x,y);else ctx.moveTo(x,y)
    }
    ctx.fillStyle=i%2?'#6bd6ac':'#a6deb0';ctx.fill();ctx.restore();
  }
  for(let j=-2;j<=2;j++)line(-200,j*62,200,j*62,'#ffffff55',1);
  for(let j=0;j<6;j++){
    const a=j*pi/6+spin;
    ctx.beginPath();ctx.ellipse(0,0,Math.abs(R*Math.sin(a)),R,0,0,tau);
    ctx.strokeStyle='#ffffff44';ctx.lineWidth=1;ctx.stroke();
  }
  const dark=ctx.createLinearGradient(-45,0,34,0);
  dark.addColorStop(0,'#09133100');dark.addColorStop(1,'#08173bE9');
  ctx.fillStyle=dark;ctx.fillRect(-200,-200,400,400);
  ctx.restore();
  const x=R*Math.sin(spin),y=0;
  circle(x,y,13,'#ffcb64','#172343',4);
  circle(x,y,18+6*Math.sin(7*tau*q),null,'#fff8dd',2);
  line(x,y-19,x,y-57,'#fff8dd',2);
  ctx.fillStyle='#ffffff';ctx.textAlign='center';ctx.font='bold 23px sans-serif';
  ctx.fillText('เรา',x,y-68);
  ctx.beginPath();ctx.ellipse(0,0,248,69,-.08,.2,pi-.2);
  ctx.strokeStyle='#d2faff99';ctx.lineWidth=2;ctx.stroke();
  document.getElementById('headline').style.opacity=String(.3+.7*smooth(progress*7));
  document.getElementById('bar').style.width=(5+q*90)+'%';
}
export function response(kind,mac=true){
  return {answer:'ใช้จุดสีทองแทนตำแหน่งของเราขณะโลกหมุน',title:'ทำไมจึงมีกลางวันและกลางคืน',
    voice:mac?{modelId:'macos',speaker:'Kanya',style:''}:{modelId:'',speaker:'',style:''},
    shots:kind==='voice'?[]:lines.slice(0,kind==='shot'?1:3).map(([title,narration],i)=>({
      title,narration,seconds:4,
      html:'<main style="background:#0b1125"><canvas id="scene"></canvas>'+
        '<h1 id="headline" style="left:9%;top:12%;font-size:6%;text-align:left">'+title+'</h1>'+
        '<div id="bar" style="top:94%;height:4px;background:#61dec8;border-radius:2px"></div></main>',
      js:'const part='+i+';\n'+String(draw),
    }))};
}
