import type { BlockoutPlan } from './blockout';
import { fpsExact } from './timebase';
import type { XYZ } from './stageMotion';
import { round, type CameraScene } from './cameraLab';

export type Chase = 'air'|'cars'|'runners';

// A deterministic first take. Each mark remains independent and editable by
// hand or by the director after the user accepts the preview.
export function actionBlockout(kind:Chase,{fps,ratio}:Pick<CameraScene,'fps'|'ratio'>,
    th:boolean,seconds=6,brief='',count=3):BlockoutPlan {
  const air=kind==='air', road=kind==='cars';
  const t=(a:string,b:string)=>th?a:b;
  const title=air?t('ไล่ล่ากลางฟ้า','Air pursuit'):road?t('รถไล่กัน','Car chase'):t('วิ่งหนี','On the run');
  const plan:BlockoutPlan={
    title,idea:brief.slice(0,500)||title,stage:'empty',night:false,
    lead:{name:t('ผู้สังเกต','Observer'),x:-2.2,z:1.15},
    prop:{kind:'box',x:-1.7,z:1.2,yaw:0,height:.48},
    objects:[],shots:[],staging:['lead','prop'].map(subject=>({subject,direction:{visible:false,marks:[]}})),
  };
  const end=Math.round(seconds*fpsExact(fps))-1;
  const at=(u:number,behind:boolean):XYZ=>{
    const lag=behind?1:0;
    const v=u-lag*(air?.145:road?.16:.18);
    if(air) return [round(-17+v*36,3), round(9.5+2.1*Math.sin(6*v)+lag*.65,3),
      round(3+3.7*Math.sin(5*v)-lag*1.7,3)];
    if(road)return [round(-12+30*u-lag*(6.7-u),3),.038,round(6.1+1.26*Math.sin(v*5.5+1.7*lag),3)];
    return [round(-6+15*v,3),0,6.25-lag*.94];
  };
  const rot=(u:number,behind:boolean):XYZ=>{
    const delta=at(u+.001,behind).map((n,i)=>n-at(u-.001,behind)[i]);
    return [air?round(-Math.atan2(delta[1],Math.hypot(delta[0],delta[2]))*180/Math.PI,1):0,
      round(Math.atan2(delta[0],delta[2])*180/Math.PI,1),
      air?round(-39*Math.sin((u-(behind?.145:0))*5),1):0];
  };
  for(const behind of [false,true]) {
    const id=behind?'pursuer':'leader';
    plan.objects.push({id,name:behind?t('ไล่ตาม','Pursuer'):t('นำหน้า','Leader'),
      kind:air?'plane':road?'car':behind?'man':'woman',color:behind?'#f2693d':'#2b85df',
      at:[behind?-8:-2,air?5:0,6],yaw:90,
      ...(air&&{size:[3.65,.87,4.35]})});
    // Keep the handles far enough apart to retime by hand. Runners only
    // need endpoints and a real parabolic jump, not sampled heights.
    const intervals=Math.min(air?16:road?12:1,end);
    const marks=Array.from({length:intervals+1},(_,i)=>{
      const frame=Math.round(end*i/intervals),u=frame/end;
      return {frame,at:at(u,behind),...(air||road||!i?{rotation:rot(u,behind)}:{}),
        ...(!air&&!road&&!i?{pose:'run' as const}:{})};
    });
    const duration=Math.max(2,Math.round(.2*end));
    const frame=Math.min(end-duration,Math.round((behind?.58:.4)*end));
    const action=air||road?undefined:{kind:'jump' as const,frame,height:.82,duration};
    plan.staging.push({subject:id,direction:{marks,...(action&&{action})}});
  }
  if(road)for(let i=0;i<11;i++){
    plan.objects.push({id:'lane'+i,kind:'road',name:t('ถนน','Road')+' '+(i+1),at:[0,0,6.1],size:[6,.038,8],yaw:90});
    plan.staging.push({subject:'lane'+i,direction:{marks:[{frame:0,at:[-40+8*i,0,6.1]}]}});
  }
  if(!air&&!road)plan.objects.push({id:'barrier',kind:'box',name:t('สิ่งกีดขวาง','Barrier'),
    color:'#ffb84a',at:[1.5,0,5.82],size:[.52,.45,2.45]});
  // Focal length, frame width, start orbit, sweep, camera height.
  // Stay on the same side of the chase. Vary elevation and focal length
  // across cuts while keeping the leader on screen right.
  const setups = air
    ? [[25,19,-30,7,17],[30,18.5,9,4,5],[34,15.5,19,-14,14.9]]
    : road
      ? [[27,17,-22,12,4.6],[42,14.1,-8,15,.45],[30,12.6,16,0,2.25]]
      : [[25,8.5,-32,6,2.94],[55,7,0,10,count===3?.62:1.12],[39,6.6,20,-6,1.9]];
  // Additional cuts land at different points on the climb and bank.
  if(count>3) {
    if(air) {
      setups[1]=[30,21,9,4,10];
      setups[2]=[30,21,18,-12,14.8];
    } else if(road) setups[1]=[42,15.1,-8,15,.45];
  }
  const [w,h]=ratio.split(':').map(Number);
  for(let i=0;i<count;i++){
    const j=i%3;
    const name=[t('เปิดฉาก','Establish'),t('ไล่ตาม','Pursuit'),t('แซง','Pass')][j];
    const [lens,span,orbit,sweep,height]=setups[j];
    // A wider film gate loses vertical headroom. Keep the rail distance
    // while widening the field of view for jumps and banks.
    const factor=Math.min(lens/14,Math.max(1,(w/h)/(road?3:16/9)));
    const mm=lens/factor,width=span*factor;
    const trackingRear=j===0||air&&j===1;
    const anchor=trackingRear?'left':'right';
    plan.shots.push({name,beat:title+' · '+name,seconds:seconds/count,subject:trackingRear?'pursuer':'leader',
      mm,from:{width,orbit,height,anchor},to:{width:width*.96,orbit:orbit+sweep,height:height*.95}});
  }
  return plan;
}
