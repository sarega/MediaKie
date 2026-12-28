import type {Curve,Point} from '../src/models/automation';

// Expressions are generated exclusively from finite numbers. Reserved registers 0..3
// are local to each filter expression. Only the active interval is evaluated.
function easing(curve:Curve|undefined,p:string){
  if(!curve||curve==='Linear')return p;
  if(curve==='Hold')return '0';
  const x='ld(0)';
  const formula=curve==='Ease In'?x+'*'+x:curve==='Ease Out'?x+'*(2-'+x+')':
    curve==='Ease In-Out'?x+'*'+x+'*(3-2*'+x+')':'';
  if(formula)return '(st(0,'+p+');'+formula+')';
  const [a,b,c,d]=curve as number[];
  const cubic=(a:number,b:number)=>'ld(3)*('+(3*a)+'+ld(3)*('+(3*b-6*a)+'+ld(3)*'+(1+3*a-3*b)+'))';
  return '(st(0,'+p+');st(1,0);st(2,1);while(gt(ld(2)-ld(1),0.00000003),st(3,(ld(2)+ld(1))/2);if(lt('+
    cubic(a,c)+',ld(0)),st(1,ld(3)),st(2,ld(3))));'+cubic(b,d)+')';
}
export function envelope(keys:Point[]|undefined,base:number,t='t'){
  if(!keys?.length)return String(base);
  if(keys.length===1)return String(keys[0].value);
  function segment(lo:number,hi:number):string{
    if(lo===hi){
      const a=keys[lo],b=keys[lo+1];
      if(!b||a.curve==='Hold'||a.value===b.value)return String(a.value);
      const p='clip(('+t+'-'+a.time+')/'+(b.time-a.time)+',0,1)';
      return '('+a.value+'+('+ (b.value-a.value) +')*'+easing(a.curve,p)+')';
    }
    const mid=Math.floor((lo+hi+1)/2);
    return 'if(lt('+t+'+0.000000001,'+keys[mid].time+'),'+segment(lo,mid-1)+','+segment(mid,hi)+')';
  }
  return segment(0,keys.length-1);
}
