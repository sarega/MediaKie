// Project raster is independent of the formats supported by generation providers.
export type ProjectRatio = `${number}:${number}`;
export type FrameSize = {width:number;height:number};
export const MAX_FRAME_SIDE = 16384;
export const MAX_FRAME_PIXELS = 33554432;
export const BASIC_RATIOS = ['16:9','4:3','9:16','1:1'] as const;
export const ADVANCED_RATIOS: ReadonlyArray<{group:string;ratio:ProjectRatio;label:string}> = [
  {group:'Cinema',ratio:'137:100',label:'1.37:1 · Academy'},
  {group:'Cinema',ratio:'143:100',label:'1.43:1 · IMAX-style'},
  {group:'Cinema',ratio:'3:2',label:'1.50:1 · 3:2'},
  {group:'Cinema',ratio:'83:50',label:'1.66:1 · European widescreen'},
  {group:'Cinema',ratio:'37:20',label:'1.85:1 · Flat'},
  {group:'Cinema',ratio:'19:10',label:'1.90:1'},
  {group:'Cinema',ratio:'2:1',label:'2.00:1 · Univisium'},
  {group:'Cinema',ratio:'11:5',label:'2.20:1 · 70 mm'},
  {group:'Cinema',ratio:'47:20',label:'2.35:1 · Classic scope'},
  {group:'Cinema',ratio:'239:100',label:'2.39:1 · Scope'},
  {group:'Cinema',ratio:'12:5',label:'2.40:1'},
  {group:'Cinema',ratio:'51:20',label:'2.55:1 · Early CinemaScope'},
  {group:'Cinema',ratio:'69:25',label:'2.76:1 · Ultra Panavision'},
  {group:'Portrait / social',ratio:'4:5',label:'4:5'},
  {group:'Portrait / social',ratio:'3:4',label:'3:4'},
  {group:'Portrait / social',ratio:'2:3',label:'2:3'},
  {group:'Event panorama',ratio:'21:9',label:'21:9 · Ultrawide'},
  {group:'Event panorama',ratio:'32:9',label:'32:9 · Dual 16:9'},
  {group:'Event panorama',ratio:'16:3',label:'48:9 · Triple 16:9'},
  {group:'Event panorama',ratio:'64:9',label:'64:9 · Quad 16:9'},
];
export const DCI_RASTERS = [
  {label:'2K Flat',width:1998,height:1080}, {label:'2K Scope',width:2048,height:858},
  {label:'2K Full',width:2048,height:1080}, {label:'4K Flat',width:3996,height:2160},
  {label:'4K Scope',width:4096,height:1716}, {label:'4K Full',width:4096,height:2160},
];
function gcd(a:number,b:number):number {return b===0?a:gcd(b,a%b);}
export function ratioFromDimensions(width:number,height:number):ProjectRatio {
  const d=gcd(width,height);
  return `${width/d}:${height/d}`;
}
export function isProjectRatio(v:unknown):v is ProjectRatio {
  if(typeof v!=='string'||!/^\d{1,7}:\d{1,7}$/.test(v))return false;
  const [w,h]=v.split(':').map(Number);
  return w>0&&h>0&&w/h>=1/16&&w/h<=16;
}
export function parseProjectRatio(v:string):ProjectRatio|null {
  const m=v.trim().match(/^(\d{1,7}(?:\.\d{1,3})?)\s*:\s*(\d{1,7}(?:\.\d{1,3})?)$/);
  if(!m)return null;
  const w=Math.round(Number(m[1])*1000),h=Math.round(Number(m[2])*1000);
  if(!w||!h)return null;
  const ratio=ratioFromDimensions(w,h);
  return isProjectRatio(ratio)?ratio:null;
}
export function frameSizeError(f:FrameSize):string|null {
  if(!f||![f.width,f.height].every(n=>Number.isInteger(n)&&n>=64&&n<=MAX_FRAME_SIDE&&n%2===0))
    return 'Width and height must be even integers from 64 to 16384 pixels.';
  if(f.width*f.height>MAX_FRAME_PIXELS)return 'Frame exceeds the 33.55 megapixel limit.';
  if(!isProjectRatio(ratioFromDimensions(f.width,f.height)))return 'Aspect ratio must be between 1:16 and 16:1.';
  return null;
}
const even=(n:number)=>Math.max(2,Math.round(n/2)*2);
function shortEdgeDimensions(ratio:ProjectRatio,short:number):FrameSize {
  const [w,h]=ratio.split(':').map(Number);
  return w>=h?{width:even(short*w/h),height:even(short)}:{width:even(short),height:even(short*h/w)};
}
type Format = {ratio:ProjectRatio;resolution:string;frameSize?:FrameSize};
export function projectDimensions(f:Format):FrameSize {
  return f.frameSize??shortEdgeDimensions(f.ratio,parseInt(f.resolution,10));
}
export function projectFormatError(f:Format):string|null {
  if(!f||!isProjectRatio(f.ratio)||!['720p','1080p','1440p','2160p'].includes(f.resolution))return 'Invalid project format.';
  if(f.frameSize!==undefined&&(!f.frameSize||typeof f.frameSize!=='object'))return 'Invalid exact frame size.';
  const size=projectDimensions(f),error=frameSizeError(size);
  if(error)return error;
  if(f.frameSize){
    const [w,h]=f.ratio.split(':').map(Number);
    if(w*size.height!==h*size.width)return 'Aspect ratio does not match the exact frame size.';
  }
  return null;
}
// Preview keeps the project shape but bounds the long edge for the editor.
export function previewDimensions(ratio:ProjectRatio,short:number,scale=1):FrameSize {
  const base=shortEdgeDimensions(ratio,short);
  const factor=Math.min(1,1920/Math.max(base.width,base.height))*scale;
  return {width:even(base.width*factor),height:even(base.height*factor)};
}
export function projectRatioLabel(ratio:ProjectRatio):string {
  return ADVANCED_RATIOS.find(p=>p.ratio===ratio)?.label.split(' · ')[0]??ratio;
}
