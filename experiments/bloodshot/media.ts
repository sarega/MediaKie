import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {sha256} from './shot';

export const profiles = {
  Previs: {width:960,height:540,spp:2,crf:19},
  Final: {width:1920,height:1080,spp:24,crf:14}
} as const;

export type Pass=keyof typeof profiles;
const execute=promisify(execFile);
const opts={env:{PATH:'/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin',LANG:'C'},timeout:90000,maxBuffer:1500000};
export async function checkFilm(path:string,pass:Pass,expectedFrames:number){
  const {width,height}=profiles[pass];
  const info=await execute('ffprobe',['-v','error','-threads','2','-protocol_whitelist','file',
    '-show_entries','stream=codec_type,codec_name,width,height,pix_fmt,avg_frame_rate,nb_frames,color_space,color_primaries,color_transfer,duration:frame=best_effort_timestamp_time',
    '-of','json','-i',path],opts);
  const {streams,frames}=JSON.parse(info.stdout);
  assert.equal(streams.length,1,'The silent shot should only have one video stream.');
  const v=streams[0];
  assert.equal(v.codec_type,'video');
  assert.equal(v.codec_name,'h264');
  assert.equal(v.width,width);
  assert.equal(v.height,height);
  assert.equal(v.avg_frame_rate,'24/1');
  assert.equal(v.pix_fmt,'yuv420p');
  for(const field of ['color_space','color_primaries','color_transfer'])assert.equal(v[field],'bt709');
  assert.equal(+v.nb_frames,expectedFrames);
  assert.equal(frames.length,expectedFrames);
  assert.ok(Math.abs(+v.duration-expectedFrames/24)<1e-6);
  for(const [i,f] of frames.entries())
    assert.ok(Math.abs(+f.best_effort_timestamp_time-i/24)<1e-6,'Timestamp mismatch at frame '+i);
  const {stdout}=await execute('ffmpeg',['-nostdin','-v','error','-xerror','-threads','2','-filter_threads','1','-protocol_whitelist','file','-i',path,
    '-vf','blackframe=amount=99:threshold=16,metadata=print:key=lavfi.blackframe.pblack:file=-',
    '-f','framemd5','-'],opts);
  assert.ok(!stdout.includes('lavfi.blackframe.pblack'),'Black frame detected.');
  const hashes=stdout.split('\n').filter(line=>/^0,/.test(line)).map(line=>line.split(',').pop()!.trim());
  assert.equal(hashes.length,expectedFrames);
  assert.equal(new Set(hashes).size,expectedFrames,'Duplicate decoded frame.');
  const bytes=await readFile(path);
  return {pass,...profiles[pass],frames:expectedFrames,seconds:+v.duration,bytes:bytes.length,sha256:sha256(bytes),
    codec:v.codec_name,format:v.pix_fmt,color:v.color_space,fps:24,audio:false};
}
