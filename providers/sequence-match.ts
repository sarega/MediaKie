export const matchSize=192;

// Compare centered scale candidates over the same interior pixels.
export function matchPreviousScale(previous: Buffer,current: Buffer) {
  const n=matchSize;
  if(previous.length!==n*n||current.length!==n*n)return 1;
  const error=(scale:number)=>{
    let sum=0,count=0;
    for(let y=12;y<n-12;y+=2)for(let x=12;x<n-12;x+=2){
      const sx=(x-n/2)/scale+n/2,sy=(y-n/2)/scale+n/2;
      const ix=Math.floor(sx),iy=Math.floor(sy),u=sx-ix,v=sy-iy,i=iy*n+ix;
      const a=current[i]*(1-u)+current[i+1]*u,b=current[i+n]*(1-u)+current[i+n+1]*u;
      sum+=Math.abs(previous[y*n+x]-(a*(1-v)+b*v));count++;
    }
    return sum/count;
  };
  const baseline=error(1);
  let best=baseline,scale=1;
  for(let step=-6;step<=6;step++){
    const candidate=1+step*0.0025,score=error(candidate);
    if(score<best){best=score;scale=candidate;}
  }
  return best<8&&baseline-best>=0.35&&best<baseline*0.8?scale:1;
}
