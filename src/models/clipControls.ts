// Numeric clip parameters are independent of slider position/display units.
// Future keyframes can interpolate these same playback-rate and linear-gain values.
export const clipSpeedRange={min:0.1,max:8,step:0.01,normal:1} as const;
export const clipVolumeRange={min:0,max:2,step:0.01,normal:1} as const;
export const clipScaleRange={min:0.25,max:3,step:0.01,normal:1} as const;
export const clipPanRange={min:-100,max:100,step:0.5,normal:0} as const;
export const clipFadeRange={min:0,max:5,step:0.05,normal:0} as const;
export const clipColorBipolarRange={min:-100,max:100,step:1,normal:0} as const;
export const clipHueRange={min:-180,max:180,step:1,normal:0} as const;
export const clipColorPositiveRange={min:0,max:100,step:1,normal:0} as const;
export const clipBlurRange={min:0,max:20,step:0.5,normal:0} as const;
export type ClipParameterRange={min:number;max:number;step:number;normal:number};
export function validClipParameter(value:unknown,range:ClipParameterRange):value is number{
  return typeof value==='number'&&Number.isFinite(value)&&value>=range.min&&value<=range.max;
}
export function normalizeClipParameter(value:number,range:ClipParameterRange){
  if(!Number.isFinite(value))return range.normal;
  const clamped=Math.max(range.min,Math.min(range.max,value));
  return Math.max(range.min,Math.min(range.max,Number((Math.round(clamped/range.step)*range.step).toFixed(8))));
}

// Two linear segments with the normal value at 50% of travel. The stored
// playback rate remains a real multiplier (not a normalized slider position).
export function centeredSliderPosition(value:number,range:ClipParameterRange){
  const safe=Math.min(range.max,Math.max(range.min,Number.isFinite(value)?value:range.normal));
  return safe<=range.normal
    ? 50*(safe-range.min)/(range.normal-range.min)
    : 50+50*(safe-range.normal)/(range.max-range.normal);
}
export function centeredSliderValue(position:number,range:ClipParameterRange){
  const pos=Math.min(100,Math.max(0,Number.isFinite(position)?position:50));
  return normalizeClipParameter(pos<=50
    ? range.min+(range.normal-range.min)*pos/50
    : range.normal+(range.max-range.normal)*(pos-50)/50,range);
}
