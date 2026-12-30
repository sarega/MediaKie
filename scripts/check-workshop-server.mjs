import {asCue} from '../src/models/sessionCommands.ts';
import {checkWorkshopMedia,uploadSource} from './check-workshop-media.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm, readdir, writeFile } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { emptyStudio } from '../src/models/assets.ts';
import { makeCameraScene, arrangeShots, guideDimensions, startAt } from '../src/models/cameraLab.ts';
import { guideLocations } from '../src/models/guideUpdates.ts';
import { referenceBundles } from '../src/models/referenceBundles.ts';
import { validateStudio } from '../src/models/production.ts';
import { sequenceLayout } from '../src/models/sequence.ts';
import { frameToAudioSample } from '../src/models/timebase.ts';
import { resolveHybridPlaybackFrame } from '../src/models/shootingPhaseC.ts';
const dir = await mkdtemp(join(tmpdir(), 'mk-lab-http-'));
const port = 37000 + Math.floor(1000 * Math.random()),
  host = 'http://127.0.0.1:' + port;
await cp('dist', join(dir, 'dist'), { recursive: true });
const server = spawn(process.execPath, [resolve('dist/server.cjs')], {
  cwd: dir,
  env: {
    PATH: process.env.PATH,
    TMPDIR: dir,
    TMP: dir,
    TEMP: dir,
    HOME: dir,
    HOST: '127.0.0.1',
    PORT: String(port),
    NODE_ENV: 'production',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const project = '/api/projects/default',
  route = project + '/workshop/animatics';
const post = async (path, body, status = 200, method = 'POST') => {
  const r = await fetch(host + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  assert.equal(r.status, status, path + ' returned ' + r.status + ' ' + text.slice(0, 200));
  return text ? JSON.parse(text) : {};
};
const read = async () => await (await fetch(host + project + '/production')).json();
const jpeg = (color, s) => {
  const { width, height } = guideDimensions(s);
  const b = execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=' + color + ':s=' + width + 'x' + height,
    '-frames:v',
    '1',
    '-c:v',
    'mjpeg',
    '-f',
    'image2pipe',
    '-',
  ]);
  const header = Buffer.alloc(4);
  header.writeUInt32BE(b.length);
  return Buffer.concat([header, b]);
};
async function check() {
  const lib = await read(),
    studio = emptyStudio();
  studio.brief = 'Keep this';
  studio.sequence = { ...studio.sequence, ratio: '9:16', fps: 29.97, frameSize: { width: 180, height: 320 } };
  let s = makeCameraScene(studio.sequence, 'story');
  s = arrangeShots(s, 1, 'add').scene;
  s.shots.forEach((k, i) => {
    k.frameCount = 3 + i;
  });
  studio.workshop = { version: 1, activeId: s.id, scenes: [s] };
  const saved = await post(project + '/studio', { revision: lib.revision, studio }, 200, 'PUT');
  const options = { target: 'shooting', sceneId: s.id, pass: 'guide', revision: saved.revision };
  const start = async (overrides = {}) => route + '/' + (await post(route, { ...options, ...overrides })).id;
  const frames = async (job, part, offset, body, status = 200) => {
    const res = await fetch(host + job + '/frames?part=' + part + '&offset=' + offset, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body,
    });
    const text = await res.text();
    assert.equal(res.status, status, text.slice(0, 180));
  };
  const red = jpeg('red', s),
    blue = jpeg('blue', s);
  const fill = async (job, shots = s.shots) => {
    for (const [i, shot] of shots.entries()) {
      await frames(job, i, 0, red);
      await frames(job, i, 1, Buffer.concat(Array.from({ length: shot.frameCount - 1 }, () => blue)));
    }
  };
  const cancel = await start();
  await frames(cancel, 0, 0, Buffer.alloc(10), 400);
  await frames(cancel, 0, 2, red, 409);
  await frames(cancel, 0, 0, red);
  await post(cancel + '/finish', {}, 409);
  await post(cancel, undefined, 204, 'DELETE');
  await post(cancel + '/finish', {}, 404);
  assert.deepEqual(await read(), saved);
  const job = await start();
  await fill(job);
  const done = await post(job + '/finish', {});
  assert.equal(done.revision, saved.revision + 1);
  assert.equal(done.assets.length, 12);
  assert.deepEqual(done.studio.savedSequences[0].sequence, studio.sequence);
  assert.deepEqual(done.studio.workshop, studio.workshop);
  const q = done.studio.sequence;
  assert.equal(q.clips.length, 4);
  assert.equal(q.fps, 29.97);
  assert.equal(q.ratio, '9:16');
  assert.equal(q.session.beats.length, 4);
  assert.equal(referenceBundles(q.shooting.tracks).length, 4);
  assert.equal(q.shooting.durationFrames, startAt(s));
  validateStudio(done.studio, done.assets);
  await checkWorkshopMedia(host,project,dir,done);
  if(process.env.WORKSHOP_MEDIA_ONLY)return;
  for (const [i, c] of sequenceLayout(q.clips, q.fps).entries()) {
    const frame = startAt(s, i);
    assert.equal(Math.round(c.offset * q.fps), frame);
    assert.equal(q.session.beats[i].from, frameToAudioSample(frame, s.fps));
    const vf = resolveHybridPlaybackFrame({
      sequence: q,
      assets: done.assets,
      plan: q.shooting,
      timeSec: c.offset,
      mode: 'animatic',
    });
    assert.equal(vf.assetId, c.clip.assetId);
    const still = async (j) =>
      Buffer.from(
        await (
          await fetch(
            host + done.assets.find((a) => a.id === q.shooting.tracks[j].regions[i].assetIds[0]).url,
          )
        ).arrayBuffer(),
      );
    assert.deepEqual(await still(1), red.subarray(4));
    assert.deepEqual(await still(2), blue.subarray(4));
  }
  await post(job + '/finish', {}, 404);
  options.revision = done.revision;
  const race = await start({ target: 'editing' });
  const concurrent = await post(
    project + '/studio',
    { revision: done.revision, studio: { ...done.studio, brief: 'Newer edit' } },
    200,
    'PUT',
  );
  await fill(race);
  await post(race + '/finish', {}, 409);
  assert.deepEqual(await read(), concurrent);
  options.revision = concurrent.revision;
  for (const target of ['shot', 'movie']) {
    const index = 1,
      render = await start({ target, shotId: s.shots[index].id });
    await fill(render, target === 'shot' ? [s.shots[index]] : s.shots);
    const resp = await fetch(host + render + '/finish', { method: 'POST' });
    assert.equal(resp.status, 200);
    const buffer = Buffer.from(await resp.arrayBuffer());
    const { streams } = JSON.parse(
      execFileSync(
        process.env.FFPROBE_PATH || 'ffprobe',
        ['-v', 'error', '-show_streams', '-count_frames', '-of', 'json', 'pipe:0'],
        { input: buffer },
      ),
    );
    assert.equal(+streams[0].nb_read_frames, target === 'shot' ? s.shots[index].frameCount : startAt(s));
    assert.equal(streams[0].r_frame_rate,'30000/1001');
    if (target==='movie') {
      const colors=execFileSync(process.env.FFMPEG_PATH||'ffmpeg',[
        '-v','error','-i','pipe:0','-vf','scale=1:1','-an','-pix_fmt','rgb24','-f','rawvideo','pipe:1',
      ],{input:buffer});
      assert.equal(colors.length,startAt(s)*3);
      const redFrames=Array.from({length:startAt(s)},(_,i)=>i).filter(i=>colors[3*i]>colors[3*i+2]);
      assert.deepEqual(redFrames,s.shots.map((_,i)=>startAt(s,i)),'Download moved a cut');
    }
    assert.equal(streams[0].r_frame_rate, '30000/1001');
  }
  assert.deepEqual(await read(), concurrent);
  const tampered=structuredClone(concurrent.studio);
  tampered.sequence.animatic.renders[0].scene.shots[0].start.mm=85;
  await post(project+'/studio',{revision:concurrent.revision,studio:tampered},400,'PUT');
  const changed=structuredClone(concurrent.studio);
  const shot=changed.workshop.scenes[0].shots[2];
  const dest=guideLocations(changed,s,shot)[0].target;
  shot.frameCount+=3;
  const rev=await post(project+'/studio',{revision:concurrent.revision,studio:changed},200,'PUT');
  options.revision=rev.revision;
  await post(route,{...options,shotId:shot.id,placement:dest},422);
  const trim={shotId:shot.id,placement:{...dest,trim:true,sourceIn:2}};
  const updateJob=await start(trim);
  await frames(updateJob,0,0,Buffer.concat([blue,blue,red,blue,blue,blue,red,blue]));
  const updated=await post(updateJob+'/finish',{});
  const g=updated.studio.sequence.animatic.renders.at(-1).guides[0];
  for(const id of [g.start,g.end]) {
    const bytes=await (await fetch(host+updated.assets.find(a=>a.id===id).url)).arrayBuffer();
    assert.deepEqual(Buffer.from(bytes),red.subarray(4),'trimmed head/tail in the middle of a batch');
  }
  assert.deepEqual(updated.studio.sequence.clips.slice(0,2),q.clips.slice(0,2));
  assert.equal(updated.assets.length,15);
  options.revision=updated.revision;
  await post(route,{...options,...trim},422);
  const late=await start({...trim,placement:{...trim.placement,previous:g.id}});
  await fill(late,[shot]);
  const locked=structuredClone(updated.studio);
  locked.sequence.shooting.tracks[3].locked=true;
  const protectedCut=await post(project+'/studio',{revision:updated.revision,studio:locked},200,'PUT');
  await post(late+'/finish',{},409);
  await post(route,{...options,...trim,revision:protectedCut.revision,placement:{...trim.placement,previous:g.id}},422);
  assert.deepEqual(await read(),protectedCut);
  console.log('Guide service passed · immutable render, interior head and tail, stale frame selection, late result and locked camera.');
  const zip = await (await fetch(host + project + '/export')).arrayBuffer();
  const restored = await fetch(host + '/api/project-archives/import?mode=new', {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip' },
    body: zip,
  });
  assert.equal(restored.status, 200);
  const transferred = '/api/projects/' + (await restored.json()).project.id;
  const copy = await (await fetch(host + transferred + '/production')).json();
  assert.deepEqual(copy.studio, protectedCut.studio);
  assert.equal(copy.assets.length, 15);
  // Validate the edit is a real exportable cut, including after a project transfer.
  const exported = await post(transferred + '/sequence/export', { revision: copy.revision }, 202);
  let jobStatus;
  for (let i = 0; i < 300; i++) {
    jobStatus = await (await fetch(host + transferred + '/sequence/export/' + exported.id)).json();
    if (jobStatus.status !== 'rendering') break;
    await new Promise((done) => setTimeout(done, 100));
  }
  assert.equal(jobStatus.status, 'completed', JSON.stringify(jobStatus).slice(0, 400));
  const movie = join(dir, 'exported.mp4');
  await writeFile(movie, Buffer.from(await (await fetch(host + jobStatus.url)).arrayBuffer()));
  const { streams } = JSON.parse(
    execFileSync(process.env.FFPROBE_PATH || 'ffprobe', [
      '-v',
      'error',
      '-show_streams',
      '-count_frames',
      '-of',
      'json',
      movie,
    ]),
  );
  const output = streams.find((x) => x.codec_type === 'video');
  assert.equal(+output.nb_read_frames, startAt(s));
  assert.deepEqual([output.width, output.height], [180, 320]);
  // The first frame of every shot is red, all other frames are blue.
  const colors = execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-v',
    'error',
    '-i',
    movie,
    '-vf',
    'scale=1:1',
    '-an',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    'pipe:1',
  ]);
  assert.equal(colors.length, 3 * startAt(s));
  assert.deepEqual(
    Array.from({ length: startAt(s) }, (_, i) => i).filter((i) => colors[3 * i] > colors[3 * i + 2]),
    [0, 3, 7, 11, 12],
  );
  assert.deepEqual(
    (await readdir(dir)).filter((x) => x.startsWith('camera-lab-')),
    [],
  );
  // Confirm the rendered media itself, not just the guide flag in the form.
  const readCopy=async()=>await(await fetch(host+transferred+'/production')).json();
  const sound=join(dir,'rehearsal.wav');
  execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-f','lavfi','-i','sine=f=515:d=1:r=48000','-ac','2',sound]);
  const audioId=await uploadSource(host+transferred,sound,'audio/wav');
  const src=await readCopy();
  const line=asCue({id:'rehearsal',assetId:audioId,track:0,muted:false,volume:1,start:0,end:.4,offset:0},
    src.assets.find(a=>a.id===audioId),'Dialogue');
  line.cue.guide=true;
  src.studio.sequence.audio=[line];
  const mark=await post(transferred+'/studio',{revision:src.revision,studio:src.studio},200,'PUT');
  await post(transferred+'/sequence/export',{revision:mark.revision,includeGuideAudio:true},400);
  for(const [purpose,include] of [['guide',true],['final',false],['guide',false]]){
    const revision=(await readCopy()).revision;
    const job=await post(transferred+'/sequence/export',{revision,guideCopy:purpose==='guide',includeGuideAudio:include},202);
    let state;
    for(let i=0;i<300;i++){
      state=await(await fetch(host+transferred+'/sequence/export/'+job.id)).json();
      if(state.status!=='rendering')break;
      await new Promise(done=>setTimeout(done,100));
    }
    assert.equal(state.status,'completed',JSON.stringify(state).slice(0,350));
    const saved=await readCopy();
    assert.deepEqual(saved.studio.sequence.audio,[line]);
    const asset=saved.assets.find(a=>a.url===state.url);
    const manifest=await(await fetch(host+asset.sequenceManifestUrl)).json();
    assert.equal(manifest.purpose==='guide',purpose==='guide');
    assert.equal(!!manifest.includeGuideAudio,include);
    const file=join(dir,purpose+'-'+include+'.mp4');
    await writeFile(file,Buffer.from(await(await fetch(host+state.url)).arrayBuffer()));
    const stream=execFileSync(process.env.FFPROBE_PATH||'ffprobe',['-v','error','-select_streams','a',
      '-show_entries','stream=codec_type','-of','csv=p=0',file]).toString().trim();
    let peak=0;
    if(stream){
      const raw=execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-i',file,'-vn','-f','s16le','-']);
      for(let i=0;i<raw.length;i+=2)peak=Math.max(peak,Math.abs(raw.readInt16LE(i)));
    }
    assert.ok(include?peak>500:peak===0,'unexpected rehearsal mix peak '+peak);
    console.log('Guide cue · '+purpose+' · include '+include+' · decoded peak '+peak);
  }
  console.log(
    'Workshop server passed · cancellation, conflict, 4 clips, 15 assets, 2 timelines, 29.97 fps, portrait, first/last reference frames, downloads, portable archive and frame-checked timeline export.',
  );
}
try {
  await new Promise((ok, no) => {
    const timeout = setTimeout(() => no(Error('Server startup timed out.')), 10000);
    const output = (b) => {
      if (String(b).includes('Server running on ' + host)) {
        clearTimeout(timeout);
        ok();
      }
    };
    server.stdout.on('data', output);
    server.stderr.on('data', output);
    server.once('exit', () => {
      clearTimeout(timeout);
      no(Error('Server stopped'));
    });
  });
  await check();
} finally {
  if (server.exitCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  await rm(dir, { recursive: true, force: true });
}
