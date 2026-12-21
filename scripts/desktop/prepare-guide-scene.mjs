// Build disposable local guide media from two supplied portraits and a location still.
import { mkdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
const run=promisify(execFile);
const [out,anna,david,location]=process.argv.slice(2);
if(process.platform!=='darwin'||!out||!anna||!david||!location)
  throw Error('Usage on Mac: node scripts/desktop/prepare-guide-scene.mjs NEW_OUTPUT_DIR ANNA_PNG DAVID_PNG LOCATION_PNG');
await mkdir(out);
const ff=(args)=>run('ffmpeg',['-v','error',...args]);
for (const [source,name] of [[anna,'Anna.png'],[david,'David.png'],[location,'A.png']])
  await ff(['-i',source,'-frames:v','1','-threads','1',join(out,name)]);
// Two profiles are available; the alternate crop is a stand-in for the third actor.
await ff(['-i',anna,'-vf','crop=iw*0.8:ih*0.8','-frames:v','1','-threads','1',join(out,'Mary.png')]);
await ff(['-i',location,'-vf','crop=iw*0.8:ih*0.8','-frames:v','1','-threads','1',join(out,'B.png')]);
const motion=(src,name,duration,marker=false)=>ff(['-loop','1','-i',src,'-vf',
  'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,zoompan=z=1.03+0.00015*on:x=iw/2-iw/zoom/2:y=ih/2-ih/zoom/2:d=1:s=1920x1080:fps=30'+
  (marker?",drawbox=x=936:y=516:w=48:h=48:c=red:t=fill,drawbox=x=936:y=516:w=48:h=48:c=blue:t=fill:enable='gte(mod(t,10),5)'":''),
  '-t',String(duration),'-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-g','60','-an',join(out,name)]);
await motion(location,'fixture.mp4',11,true);
await motion(david,'cut-a.mp4',3);
await motion(anna,'cut-b.mp4',3);
for(const angle of ['a','b'])await ff(['-stream_loop','49','-i',join(out,'cut-'+angle+'.mp4'),'-c','copy','-t','150',join(out,'cut-long-'+angle+'.mp4')]);
await ff(['-f','lavfi','-i','aevalsrc=0.015*(sin(2*PI*130.81*t)+sin(2*PI*164.81*t)+sin(2*PI*196*t))*(0.5+0.5*sin(2*PI*t/4)):s=48000:d=301','-c:a','aac',join(out,'bed.m4a')]);
await run('say',['-v','Kanya','-r','190','-o',join(out,'speech.aiff'),'ขอน้ำอีกแก้วได้ไหมคะ ขอบคุณค่ะ']);
await ff(['-i',join(out,'speech.aiff'),'-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=6','-filter_complex','[0:a]aresample=48000,volume=0.2,apad=whole_dur=6[s];[1:a]volume=0.012[m];[s][m]amix=inputs=2:duration=longest:normalize=0','-t','6','-c:a','aac',join(out,'voice.m4a')]);
console.log('Prepared local stills, three motion files, music and Thai dialogue');
