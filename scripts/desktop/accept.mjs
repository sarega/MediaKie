import { mkdtemp, rm, mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { tmpdir, platform, arch, cpus } from 'node:os';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
const root = await mkdtemp(join(tmpdir(), 'mk-accept-'));
const bin = (name) => resolve('src-tauri/runtime/' + name + (platform() === 'win32' ? '.exe' : ''));
const script = resolve('src-tauri/runtime/server.cjs');
const exec = promisify(execFile);
const env = {
  ...process.env,
  MEDIAKIE_DESKTOP: '1',
  NODE_ENV: 'production',
  FFMPEG_PATH: bin('ffmpeg'),
  FFPROBE_PATH: bin('ffprobe'),
};
const report = { os: platform(), arch: arch(), cpu: cpus()[0].model, results: [] };
let child, base, cookie;
async function open(cwd) {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  listener.close();
  await once(listener, 'close');
  base = 'http://127.0.0.1:' + port;
  child = spawn(bin('node'), [script], {
    env: { ...env, PORT: String(port) },
    cwd,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const lines = createInterface({ input: child.stdout });
  for await (const line of lines)
    if (line.startsWith('MK_READY ')) {
      const response = await fetch(base + '/launch/' + line.slice(9), { redirect: 'manual' });
      assert.equal(response.status, 303);
      cookie = response.headers.get('set-cookie').split(';')[0];
      return;
    }
  throw Error('Desktop failed to start');
}
async function stop() {
  if (child && child.exitCode === null && child.signalCode === null) {
    const done = once(child, 'exit');
    child.stdin.end();
    await done;
  }
}
const api = '/api/projects/default';
async function call(route, data, method = data ? 'POST' : 'GET', headers = {}) {
  const binary = Buffer.isBuffer(data);
  const res = await fetch(base + (route.startsWith('/api/desktop/') ? '' : api) + route, {
    method,
    headers: { cookie, 'Content-Type': binary ? 'video/mp4' : 'application/json', ...headers },
    body: binary ? data : JSON.stringify(data),
  });
  if (!res.ok) throw Error(route + ' ' + res.status + ' ' + (await res.text()).slice(0, 160));
  return res.json();
}
// Exercise the bundled server and FFmpeg. Guide-only edits must not change the
// preview job, decoded video or decoded audio, including after a server restart.
async function guideExport() {
  await open(root);
  const sceneDir=process.env.MK_SCENE_DIR;
  const reviewZip=process.env.MK_SCENE_REVIEW_ZIP;
  const longScene=process.argv.includes('--scene-long-export') || Boolean(reviewZip);
  if(longScene&&!sceneDir)throw Error('--scene-long-export requires MK_SCENE_DIR');
  const clipLength=longScene?150:1;
  const outputLength=clipLength*2;
  if(sceneDir)report.material='local still-derived motion, reference images, music and dialogue';
  async function importFile(name, type, options, sceneFile=name) {
    const path = sceneDir ? join(sceneDir,sceneFile) : join(root, name);
    if(!sceneDir) await exec(bin('ffmpeg'), ['-v','error',...options,path]);
    const {revision} = await call('/production');
    const result = await call('/assets/import', await readFile(path), 'POST', {
      'Content-Type': type, 'X-File-Name': name, 'X-Library-Revision': String(revision),
    });
    const asset = result.assets.find(a => a.name === name);
    assert.ok(asset, name);
    return asset;
  }
  const video = (picture, frequency, length) => [
    '-f','lavfi','-i',picture+':r=30:d='+length,
    '-f','lavfi','-i','sine=frequency='+frequency+':sample_rate=48000:d='+length,
    '-c:v','libx264','-preset','veryfast','-g','30','-c:a','aac',
  ];
  const first = await importFile('first.mp4','video/mp4',video('testsrc2=size=640x360',440,2),longScene?'cut-long-a.mp4':'cut-a.mp4');
  const second = await importFile('second.mp4','video/mp4',video('color=c=blue:s=640x360',660,2),longScene?'cut-long-b.mp4':'cut-b.mp4');
  const motion = await importFile('motion.mp4','video/mp4',video('color=c=red:s=640x360',880,11),'fixture.mp4');
  const sound = await importFile('guide.m4a','audio/mp4',[
    '-f','lavfi','-i','sine=frequency=110:sample_rate=48000:d=301','-c:a','aac',
  ],'bed.m4a');
  const voice=sceneDir?await importFile('voice.m4a','audio/mp4',[]):motion;
  const images = {};
  for (const [name,color] of Object.entries({Anna:'green', David:'yellow', Mary:'purple', A:'cyan', B:'orange'})) {
    images[name] = await importFile(name+'.png','image/png',[
      '-f','lavfi','-i','color=c='+color+':s=320x180','-frames:v','1','-threads','1',
    ]);
  }
  async function render(sequence) {
    const {revision}=await call('/production');
    let job=sequence ? await call('/sequence/preview',{revision,sequence})
                     : await call('/sequence/export',{revision,profile:'standard',hardware:false});
    for(let n=0;job.status==='rendering' && n<(longScene?18000:1200);n++){
      await wait(50);
      job=await call('/sequence/export/'+job.id);
      if(longScene && n%200===199)console.error('Scene render',job.status,job.progress??0,'%');
    }
    assert.equal(job.status,'completed',job.error);
    if(sequence)return job;
    const file=join(root,'data/projects/default',job.url);
    const info=JSON.parse((await exec(bin('ffprobe'),['-v','error','-show_entries',
      'stream=codec_type,nb_frames,duration,avg_frame_rate','-of','json',file])).stdout);
    const picture=info.streams.find(s=>s.codec_type==='video');
    const audio=info.streams.find(s=>s.codec_type==='audio');
    assert.ok(Math.abs(Number(audio.duration)-outputLength)<.08);
    assert.ok(Math.abs(Number(picture.duration)-outputLength)<.001);
    const hashes=(await exec(bin('ffmpeg'),['-v','error','-i',file,'-map','0:v:0','-map','0:a:0',
      '-c:v','rawvideo','-c:a','pcm_s16le','-f','streamhash','-hash','sha256','pipe:1'])).stdout.trim().split('\n');
    assert.equal(hashes.length,2);
    return {frames:Number(picture.nb_frames),fps:picture.avg_frame_rate,hashes};
  }
  for(const fps of longScene?[30]:[24,25,30]){
    const sequence={fps,ratio:'16:9',resolution:'720p',audio:sceneDir?[{id:'bed',assetId:sound.id,start:0,end:outputLength,offset:0,volume:1,muted:false}]:[],
      clips:[first,second].map((asset,i)=>({id:'clip'+i,assetId:asset.id,start:0,end:clipLength,volume:1,...(sceneDir?{matchPrevious:false}:{})}))};
    const studio={brief:'',look:'',scenes:[],shots:[],defaultReferenceAssetIds:[],sequence};
    async function save(){
      const {revision}=await call('/production');
      await call('/studio',{revision,studio},'PUT');
    }
    await save();
    let before,preview;
    if(!reviewZip) {
      if(longScene)console.error('Rendering scene before adding references');
      before=await render();
      assert.equal(before.frames,outputLength*fps);
      assert.equal(before.fps,fps+'/1');
      if(longScene)console.error('Rendering scene preview');
      preview=await render(sequence);
    }
    const tracks=[];
    function cue(label,role,asset,start,end){
      tracks.push({id:label,label,role,color:'#abcdef',mute:false,solo:false,locked:false,
        regions:[{id:'r'+label,kind:'media',assetIds:[asset.id],inFrame:start*fps,outFrame:end*fps,
          sourceIn:0,...(asset.kind==='image'?{}:{sourceDuration:asset.metadata.duration}),usage:'preview'}]});
    }
    cue('Anna','Character',images.Anna,0,300);
    cue('David','Character',images.David,30,120);
    cue('Mary','Character',images.Mary,120,240);
    cue('A','Location',images.A,0,120);
    cue('B','Location',images.B,120,240);
    cue('A2','Location',images.A,240,300);
    cue('music','Sound',sound,0,300);
    cue('motion','Motion',motion,115,125);
    if(process.argv.includes('--overlap-guide-export'))cue('second motion','Motion',second,118,120);
    cue('dialogue','Dialogue',voice,125,130);
    sequence.shooting={version:1,fps,durationFrames:300*fps,tracks};
    await save();
    if(reviewZip) {
      await call('',{name:'A.5 Restaurant Playback QA'},'PATCH');
      const archive=await fetch(base+api+'/export',{headers:{cookie}});
      assert.equal(archive.status,200);
      const bytes=Buffer.from(await archive.arrayBuffer());
      const imported=await fetch(base+'/api/project-archives/import',{method:'POST',headers:{cookie,'Content-Type':'application/zip'},body:bytes});
      assert.ok(imported.ok,'Review archive restore failed: '+imported.status);
      const {project}=await imported.json();
      assert.notEqual(project.id,'default');
      const restored=await fetch(base+'/api/projects/'+encodeURIComponent(project.id)+'/production',{headers:{cookie}});
      assert.equal(restored.status,200);
      assert.deepEqual((await restored.json()).studio.sequence,sequence);
      await writeFile(reviewZip,bytes,{flag:'wx'});
      console.log('Verified review archive restore with 300-second edit and nine-track shooting plan');
      return;
    }
    const reused=await render(sequence);
    assert.equal(reused.id,preview.id,'Reference-only edit triggered new preview');
    await stop();
    await open(root);
    assert.deepEqual((await call('/production')).studio,studio);
    if(longScene)console.error('Rendering scene after adding references and reopening');
    const after=await render();
    assert.deepEqual(after,before,'Guide affected final picture or sound');
    assert.deepEqual((await call('/production')).studio,studio);
    report.results.push({fps,outputLength,tracks:tracks.length,previewReused:true,reopened:true,
      unchangedAfterExport:true,identicalDecodedStreams:true,output:after});
  }
  if(process.argv.includes('--guide-ui')){
    await stop();
    const result = await exec(process.execPath,['scripts/desktop/check-real-ui.mjs',
      join(root,'data/projects/default'),'--guide-roundtrip'],{env:{...process.env,MK_REPORT:''}});
    report.packagedUI=JSON.parse(result.stdout);
  }
  console.log(JSON.stringify(report,null,2));
  const output=process.env.MK_REPORT || (process.argv.includes('--report') && 'docs/benchmarks/A5_GUIDE_EXPORT_'+platform()+'.json');
  if(output)await writeFile(output,JSON.stringify(report,null,2)+'\n');
}
// Model a stopped atomic write on the disposable workspace. A stale fully
// written staging file is just as uncommitted as a truncated one.
async function libraryRecovery() {
  await open(root);
  const png = join(root, 'reference.png');
  await exec(bin('ffmpeg'), ['-v','error','-f','lavfi','-i','color=c=green:s=320x180',
    '-frames:v','1','-threads','1',png]);
  const {revision} = await call('/production');
  const imported = await call('/assets/import', await readFile(png), 'POST', {
    'Content-Type':'image/png','X-File-Name':'reference.png','X-Library-Revision':String(revision),
  });
  const studio = {brief:'Committed edit',look:'',scenes:[],shots:[],defaultReferenceAssetIds:[],
    sequence:{fps:30,ratio:'16:9',resolution:'720p',audio:[],clips:[]}};
  await call('/studio',{studio,revision:imported.revision},'PUT');
  const committed = await call('/production');
  await stop();
  const file = join(root,'data/projects/default/production.json');
  const bytes = await readFile(file);
  const candidate = {...committed,revision:committed.revision+1,studio:{...studio,brief:'Uncommitted edit'}};
  const staged = JSON.stringify(candidate,null,2);
  const partial = file+'.'+randomUUID()+'.tmp';
  const complete = file+'.'+randomUUID()+'.tmp';
  await writeFile(partial,staged.slice(0,Math.floor(staged.length/2)));
  await writeFile(complete,staged);
  await open(root);
  assert.deepEqual(await call('/production'),committed);
  assert.deepEqual(await readFile(file),bytes);
  const retry = {...studio,brief:'Retried edit'};
  await call('/studio',{studio:retry,revision:committed.revision},'PUT');
  await stop();
  await open(root);
  const recovered = await call('/production');
  assert.deepEqual(recovered.studio,retry);
  assert.deepEqual(recovered.assets,committed.assets);
  assert.equal(recovered.revision,committed.revision+1);
  const media = await fetch(base+recovered.assets[0].url,{headers:{cookie}});
  assert.equal(media.status,200);
  assert.deepEqual(Buffer.from(await media.arrayBuffer()),await readFile(png));
  report.libraryRecovery = {scenario:'simulated staging files before atomic rename',
    truncatedStagingIgnored:true,completeStagingIgnored:true,committedBytesPreserved:true,
    retryPersisted:true,assetBytesPreserved:true};
  if(process.env.MK_REPORT) await writeFile(process.env.MK_REPORT,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}
async function standard() {
  const source = join(root, 'source.mp4'),
    workspace = join(root, 'copy');
  await mkdir(workspace);
  await exec(bin('ffmpeg'), [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=1280x720:r=30:d=4',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=880:sample_rate=48000:d=4',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-g',
    '120',
    '-c:a',
    'aac',
    source,
  ]);
  await open(root);
  const initial = await call('/production');
  const library = await call('/assets/import', await readFile(source), 'POST', {
    'X-File-Name': 'fixture.mp4',
    'X-Library-Revision': String(initial.revision),
  });
  const asset = library.assets[0];
  const seq = {
    fps: 30,
    ratio: '16:9',
    resolution: '720p',
    clips: [
      { assetId: asset.id, id: 'a', start: 0.5, end: 1.5, volume: 1 },
      { assetId: asset.id, id: 'b', start: 2, end: 3, volume: 1 },
    ],
    audio: [],
    shooting: { fps: 30, version: 1, durationFrames: 60, tracks: [] },
  };
  const studio = {
    brief: '',
    look: '',
    scenes: [],
    shots: [],
    defaultReferenceAssetIds: [],
    sequence: seq,
    activeSequence: { id: 'a', name: 'First' },
    savedSequences: [{ id: 'b', name: 'Next', sequence: { ...seq, clips: seq.clips.slice(1) } }],
  };
  const saved = await call('/studio', { revision: library.revision, studio }, 'PUT');
  await stop();
  await exec(bin('node'), [script, '--import-data', join(root, 'data')], { cwd: workspace, env });
  await open(workspace);
  const reopened = await call('/production');
  assert.deepEqual(reopened.studio, studio);
  assert.equal(saved.revision, reopened.revision);
  const frames = await Promise.all(
    [0, 0.25, 0.5, 1, 1.5, 2].map(async (time) => {
      const res = await fetch(base + '/api/media/frame?tile=1&time=' + time + '&url=' + encodeURIComponent(asset.url), {
        headers: { cookie },
      });
      assert.equal(res.status, 200);
      return Buffer.from(await res.arrayBuffer()).toString('base64');
    }),
  );
  assert.equal(new Set(frames).size, 6);
  let lastJob;
  for (const [profile, hardware] of [
    ['standard', false],
    ['standard', true],
    ['high', false],
    ['high', true],
    ['prores-lt', true],
  ]) {
    const { revision } = await call('/production');
    const start = performance.now();
    let job = await call('/sequence/export', { revision, profile, hardware });
    for (let i = 0; i < 600 && job.status === 'rendering'; i++) {
      await wait(50);
      job = await call('/sequence/export/' + job.id);
    }
    lastJob = job;
    const ms = Math.round(performance.now() - start);
    assert.equal(job.status, 'completed', job.error);
    const file = join(workspace, 'data/projects/default', job.url);
    const info = JSON.parse(
      (
        await exec(bin('ffprobe'), [
          '-v',
          'error',
          '-show_entries',
          'stream=codec_name,codec_type,nb_frames,duration',
          '-of',
          'json',
          file,
        ])
      ).stdout,
    );
    const video = info.streams.find((s) => s.codec_type === 'video'),
      audio = info.streams.find((s) => s.codec_type === 'audio');
    assert.equal(video.codec_name, profile === 'prores-lt' ? 'prores' : 'h264');
    assert.equal(audio.codec_name, profile === 'prores-lt' ? 'pcm_s24le' : 'aac');
    assert.ok(Math.abs(+video.duration - 2) < 1/30);
    assert.equal(+video.nb_frames, 60);
    assert.ok(Math.abs(+audio.duration - 2) < 0.08);
    const pixels = async (file, filter) =>
      (
        await exec(
          bin('ffmpeg'),
          [
            '-v',
            'error',
            '-i',
            file,
            '-vf',
            filter + ',scale=64:36',
            '-pix_fmt',
            'gray',
            '-fps_mode',
            'vfr',
            '-f',
            'rawvideo',
            'pipe:1',
          ],
          { encoding: 'buffer' },
        )
      ).stdout;
    const actual = await pixels(file, "select='eq(n,0)+eq(n,29)+eq(n,30)+eq(n,59)'");
    const expected = await pixels(source, "select='eq(n,15)+eq(n,44)+eq(n,60)+eq(n,89)'");
    assert.equal(actual.length, expected.length);
    const mae = actual.reduce((s, x, i) => s + Math.abs(x - expected[i]), 0) / actual.length;
    assert.ok(mae < 5);
    report.results.push({ profile, hardware, encoder: job.encoder ?? video.codec_name, ms, mae, ...info });
  }
  const final = await call('/production');
  const pair = {
    ...seq,
    clips: [
      seq.clips[0],
      {
        ...seq.clips[1],
        assetId: final.assets.find((a) => a.id !== asset.id && a.kind === 'video').id,
        start: 0,
        end: 1,
      },
    ],
  };
  const match = await call('/sequence/live-match', { sequence: pair, revision: final.revision, scale: 1 });
  assert.ok(Math.abs(match.scale - 1) <= 0.016);
  const cancel = await call('/sequence/export', { revision: final.revision, profile: 'standard', hardware: true });
  await call('/sequence/export/' + cancel.id + '/cancel', {});
  assert.equal((await call('/sequence/export/' + cancel.id)).status, 'canceled');
  assert.equal((await call('/production')).revision, final.revision);
  await wait(250);
  const interrupted = await call('/sequence/export', { revision: final.revision, profile: 'prores-lt' });
  await stop();
  await open(workspace);
  assert.equal((await call('/sequence/export/' + lastJob.id + '?restore=1')).assetId, lastJob.assetId);
  await assert.rejects(call('/sequence/export/' + interrupted.id + '?restore=1'), /interrupted/);
  assert.equal((await call('/production')).revision, final.revision);
  assert.deepEqual((await call('/production')).studio, studio);
  // Kill only the disposable sidecar, after FFmpeg has created its first clip.
  const scratch = join(workspace, '.render-scratch');
  const sessions = await readdir(scratch);
  assert.equal(sessions.length, 1);
  const session = join(scratch, sessions[0]);
  const untouched = join(scratch, 'session-00000000-0000-0000-0000-000000000000');
  await mkdir(untouched);
  await writeFile(join(untouched, 'keep'), 'unmarked');
  const request = { revision: final.revision, profile: 'prores-lt' };
  const crashed = await call('/sequence/export', request);
  let started = false;
  for (let i = 0; i < 500 && !started; i++) {
    for (const name of await readdir(session)) {
      if (!name.startsWith('studio-render-')) continue;
      started = await stat(join(session, name, 'clip-0.mov')).then(() => true, () => false);
    }
    if (!started) await wait(10);
  }
  assert.ok(started, 'Render never reached the first clip');
  const died = once(child, 'exit');
  assert.ok(child.kill('SIGKILL'));
  await died;
  await open(workspace);
  await assert.rejects(stat(session), { code: 'ENOENT' });
  assert.equal(await readFile(join(untouched, 'keep'), 'utf8'), 'unmarked');
  await assert.rejects(call('/sequence/export/' + crashed.id + '?restore=1'), /interrupted/);
  assert.deepEqual(await call('/production'), final);
  assert.equal((await call('/sequence/export/' + lastJob.id + '?restore=1')).assetId, lastJob.assetId);
  let retry = await call('/sequence/export', request);
  for (let i = 0; i < 600 && retry.status === 'rendering'; i++) {
    await wait(50);
    retry = await call('/sequence/export/' + retry.id);
  }
  assert.equal(retry.status, 'completed', retry.error);
  await stop();
  await open(workspace);
  const recovered = await call('/production');
  assert.deepEqual(recovered.studio, studio);
  assert.equal(recovered.revision, final.revision + 1);
  assert.equal(recovered.assets.length, final.assets.length + 1);
  assert.equal((await call('/sequence/export/' + retry.id + '?restore=1')).assetId, retry.assetId);
  const decoded = await exec(bin('ffprobe'), ['-v', 'error', '-count_frames', '-select_streams', 'v:0',
    '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', join(workspace, 'data/projects/default', retry.url)]);
  assert.equal(Number(decoded.stdout), 60);
  report.recovery = { interrupted: 'sidecar killed during ProRes render', scratchRemoved: true,
    unmarkedPreserved: true, studioPreserved: true, retryFrames: Number(decoded.stdout), newAssets: 1 };
  console.log(JSON.stringify(report, null, 2));
  const output = process.env.MK_REPORT || (process.argv.includes('--report') && 'docs/benchmarks/A5_EXPORT_' + platform() + '.json');
  if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
}
try {
  if (process.argv.includes('--library-recovery')) await libraryRecovery();
  else if (process.argv.includes('--guide-export')) await guideExport();
  else if (process.argv.includes('--sync')) {
    await open(root);
    await (await import('./sync.ts')).sync(root, bin, call);
  } else await standard();
} finally {
  await stop();
  await rm(root, { force: true, recursive: true, maxRetries: 5 });
}
