import {frameFilter} from './frame-geometry';
import {extraLanes,validVisual} from '../src/models/automation';
import type {SequenceClip} from '../src/models/assets';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import type {GapFrame} from '../src/models/gapFrames';
import {clipColorFfmpegFilter} from '../src/models/colorPresets';
import {matchSize} from './sequence-match';

const run=promisify(execFile);
const even=(v:number)=>2*Math.round(v/2);

export async function renderGapFrame(binary:string,source:string,f:GapFrame,gray=false,signal?:AbortSignal){
  const image=/\.(png|jpe?g|webp|gif|avif|bmp|tiff?)$/i.test(source);
  if(!image&&!/\.(mp4|m4v|mov|mkv|webm|avi)$/i.test(source))throw Error('Unsupported gap frame source.');
  if(![f.time,f.scale,f.x,f.y].every(Number.isFinite)||f.time<0||f.time>14400||f.scale<.25||f.scale>3||
     Math.abs(f.x)>110||Math.abs(f.y)>110||!['16:9','9:16','1:1'].includes(f.ratio)||
     !['720p','1080p','1440p','2160p'].includes(f.resolution))throw Error('Invalid gap frame transform.');
  const short=gray?360:parseInt(f.resolution);
  const w=f.ratio==='16:9'?even(short*16/9):short,h=f.ratio==='9:16'?even(short*16/9):short;
  const transform:SequenceClip={id:'frame',assetId:'frame',start:0,end:1,volume:1,scale:f.scale,x:f.x,y:f.y,
    flipX:!!f.flipX,flipY:!!f.flipY,...Object.fromEntries(extraLanes.map(k=>[k,f[k]]))};
  if(!validVisual(transform))throw Error('Invalid frame geometry.');
  // Select the last presented image at or before the sample, never the next frame or the file tail.
  const seek=Math.max(0,f.time-.25);
  const filters=[
    !image&&'trim=end='+(f.time+.05).toFixed(7),
    !image&&"select='lte(t,"+(f.time+.00001).toFixed(7)+")'",!image&&'reverse',
    'scale='+w+':'+h+':force_original_aspect_ratio=decrease','pad='+w+':'+h+':(ow-iw)/2:(oh-ih)/2','setsar=1',
  ].filter(Boolean).join(',')+frameFilter(transform,w,h,24,false,1,true)+clipColorFfmpegFilter(f.color)+(gray?',scale='+matchSize+':'+matchSize+',format=gray':'');
  const {stdout}=await run(binary,['-v','error','-nostdin','-threads','2','-filter_threads','2',
    ...(!image?['-copyts','-start_at_zero','-ss',seek.toFixed(7)]:[]),'-protocol_whitelist','file,pipe','-i',source,
    '-map','0:v:0','-an','-frames:v','1','-vf',filters,...(gray?['-f','rawvideo']:['-f','image2pipe','-vcodec','png']),'pipe:1'],
    {encoding:'buffer',timeout:30000,maxBuffer:64*1024*1024,signal});
  if(gray?stdout.length!==matchSize*matchSize:stdout.length<24)throw Error('No image at the requested edit frame. Check the source timing.');
  return {buffer:stdout,width:w,height:h};
}
