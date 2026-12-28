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

export interface DetailedSeamMatch {
  rawScale: number;
  target: 'previous' | 'current';
  applyScale: number;
  baselineError: number;
  bestError: number;
  improvementPct: number;
  confident: boolean;
}

function normalizeGray(buf: Buffer): Float32Array {
  const out = new Float32Array(buf.length);
  let mean = 0;
  for (let i = 0; i < buf.length; i++) mean += buf[i];
  mean /= buf.length || 1;
  let variance = 0;
  for (let i = 0; i < buf.length; i++) {
    const d = buf[i] - mean;
    out[i] = d;
    variance += d * d;
  }
  const std = Math.sqrt(variance / (buf.length || 1)) || 1;
  for (let i = 0; i < buf.length; i++) out[i] /= std;
  return out;
}

// Wide-range bidirectional scale matcher (0.80x - 1.25x) using zero-mean normalized
// luminance so slight AI exposure/color drift never prevents a seam match.
// If current is more zoomed-in than previous (rawScale < 1), returns target='previous'
// with applyScale = 1/rawScale > 1 so we zoom the previous clip IN instead of creating black borders.
export function matchSeamDetailed(previous: Buffer, current: Buffer): DetailedSeamMatch {
  const n = matchSize;
  if (previous.length !== n * n || current.length !== n * n) {
    return { rawScale: 1, target: 'current', applyScale: 1, baselineError: 0, bestError: 0, improvementPct: 0, confident: false };
  }
  const prevNorm = normalizeGray(previous);
  const currNorm = normalizeGray(current);
  const margin = 22;
  const scoreScale = (scale: number) => {
    let sum = 0;
    let count = 0;
    for (let y = margin; y < n - margin; y += 2) {
      for (let x = margin; x < n - margin; x += 2) {
        const sx = (x - n / 2) / scale + n / 2;
        const sy = (y - n / 2) / scale + n / 2;
        if (sx < 0 || sy < 0 || sx >= n - 1 || sy >= n - 1) continue;
        const ix = Math.floor(sx);
        const iy = Math.floor(sy);
        const u = sx - ix;
        const v = sy - iy;
        const idx = iy * n + ix;
        const a = currNorm[idx] * (1 - u) + currNorm[idx + 1] * u;
        const b = currNorm[idx + n] * (1 - u) + currNorm[idx + n + 1] * u;
        sum += Math.abs(prevNorm[y * n + x] - (a * (1 - v) + b * v));
        count++;
      }
    }
    return count > 0 ? sum / count : 999;
  };

  const baselineError = scoreScale(1);
  let bestError = baselineError;
  let bestScale = 1;

  // Coarse pass: 0.88 to 1.14 step 0.01 (realistic AI crop/zoom drift without wild false matches)
  for (let s = 88; s <= 114; s++) {
    const candidate = s / 100;
    const err = scoreScale(candidate);
    if (err < bestError) {
      bestError = err;
      bestScale = candidate;
    }
  }
  // Fine pass: +-0.012 step 0.001
  const fineMin = Math.max(0.86, bestScale - 0.012);
  const fineMax = Math.min(1.16, bestScale + 0.012);
  for (let candidate = fineMin; candidate <= fineMax + 1e-6; candidate += 0.001) {
    const err = scoreScale(candidate);
    if (err < bestError) {
      bestError = err;
      bestScale = candidate;
    }
  }

  const improvementPct = baselineError > 1e-6 ? ((baselineError - bestError) / baselineError) * 100 : 0;
  const confident = Math.abs(bestScale - 1) >= 0.003 && improvementPct >= 8.0 && bestError < 0.65;
  const target: 'previous' | 'current' = bestScale < 1 ? 'previous' : 'current';
  const applyScale = bestScale < 1 ? +(1 / bestScale).toFixed(4) : +bestScale.toFixed(4);
  return {
    rawScale: +bestScale.toFixed(4),
    target,
    applyScale,
    baselineError: +baselineError.toFixed(4),
    bestError: +bestError.toFixed(4),
    improvementPct: +improvementPct.toFixed(1),
    confident,
  };
}

// Register each end of the bridge against its untouched neighbour. Positive
// x/y are percentages of canvas size, as in the editor and Metal compositor.
export function alignBridge(reference:Buffer,bridge:Buffer){
  const n=matchSize;
  if(reference.length!==n*n||bridge.length!==n*n)throw Error('Incomplete match frames');
  function score(scale:number,x:number,y:number,stride:number){
    let a=0,b=0,aa=0,bb=0,ab=0,count=0;
    for(let j=16;j<n-16;j+=stride)for(let i=16;i<n-16;i+=stride){
      const u=(i-n/2-x)/scale+n/2,v=(j-n/2-y)/scale+n/2;
      if(u<0||u>=n-1||v<0||v>=n-1)continue;
      const ix=Math.floor(u),iy=Math.floor(v),dx=u-ix,dy=v-iy,k=iy*n+ix;
      const p=reference[j*n+i],q=(bridge[k]*(1-dx)+bridge[k+1]*dx)*(1-dy)
        +(bridge[k+n]*(1-dx)+bridge[k+n+1]*dx)*dy;
      a+=p;b+=q;aa+=p*p;bb+=q*q;ab+=p*q;count++;
    }
    const va=aa-a*a/count,vb=bb-b*b/count;
    if(Math.min(va,vb)<count*25)return -1;
    return (ab-a*b/count)/Math.sqrt(va*vb);
  }
  const baseline=score(1,0,0,2);
  let best={scale:1,x:0,y:0,score:baseline};
  for(const [ds,dp,steps,stride] of [[.04,4,6,7],[.01,1,4,4],[.0025,.25,4,2]]){
    const center=best;
    best={...center,score:score(center.scale,center.x,center.y,stride)};
    const lo=stride===7?-.2:-steps*ds,hi=stride===7?.48:steps*ds;
    for(let d=lo;d<=hi+1e-7;d+=ds){
      const scale=center.scale+d;
      if(scale<.8||scale>1.5)continue;
      for(let i=-steps;i<=steps;i++)for(let j=-steps;j<=steps;j++){
        const x=center.x+i*dp,y=center.y+j*dp;
        const s=score(scale,x,y,stride);
        if(s>best.score+1e-6)best={scale,x,y,score:s};
      }
    }
  }
  const scale=+best.scale.toFixed(4),x=+(best.x*100/n).toFixed(3),y=+(best.y*100/n).toFixed(3);
  const confidence=Math.round(best.score*100);
  const status=best.score<.82?'uncertain':baseline>.995||best.score-baseline<.004?'unchanged':
    scale<1||Math.max(Math.abs(x),Math.abs(y))>(scale-1)*50?'needs-crop':'matched';
  return {scale,x,y,confidence,status} as const;
}
