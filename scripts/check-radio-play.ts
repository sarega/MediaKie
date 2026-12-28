import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { installProductionExport } from '../providers/production-export';
import { emptyStudio, type ProductionLibrary, type ProductionSequence } from '../src/models/assets';
import { pilot, pilotAssets, span, tones } from './production-session-fixture';
import { applySession, planSession, type SessionCommand } from '../src/models/sessionCommands';
import { fromBuffer } from 'yauzl';
import { makeSoundSheet, type CueEngine } from '../src/models/soundCues';
import { planSound } from '../src/models/soundPlan';
import { sample } from '../src/models/productionSession';
import { compSequence, swipe } from '../src/models/takeStack';
const run = promisify(execFile);
const ffmpeg =
  process.env.FFMPEG_PATH ||
  (await fs.access('/opt/homebrew/bin/ffmpeg').then(
    () => '/opt/homebrew/bin/ffmpeg',
    () => 'ffmpeg',
  ));
const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'mediakie-radio-'));
const root = path.join(workspace, 'library');
await fs.mkdir(root);

function unzip(bytes: Buffer) {
  return new Promise<Map<string, Buffer>>((resolve, reject) => {
    fromBuffer(bytes, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      const files = new Map<string, Buffer>();
      zip.on('error', reject);
      zip.on('end', () => resolve(files));
      zip.on('entry', entry => zip.openReadStream(entry, (error, stream) => {
        if (error) return reject(error);
        const chunks: Buffer[] = [];
        stream.on('data', chunk => chunks.push(chunk));
        stream.on('error', reject);
        stream.on('end', () => {
          files.set(entry.fileName, Buffer.concat(chunks));
          zip.readEntry();
        });
      }));
      zip.readEntry();
    });
  });
}

function energy(pcm: Buffer, start: number, hz: number) {
  let re = 0,
    im = 0;
  for (let i = 0; i < 4800; i++) {
    const x = pcm.readInt16LE(4 * (sample(start) + i)),
      phase = (2 * Math.PI * i * hz) / 48000;
    re += x * Math.cos(phase);
    im += x * Math.sin(phase);
  }
  return Math.hypot(re, im) / 4800;
}
try {
  let data: ProductionLibrary = {
    schemaVersion: 1,
    revision: 1,
    studio: emptyStudio(),
    assets: structuredClone(pilotAssets),
  };
  for (const asset of data.assets) {
    if (asset.kind === 'audio')
      await run(ffmpeg, [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=' + tones[asset.id] + ':sample_rate=48000:duration=' + asset.metadata.duration,
        path.join(root, asset.id + '.wav'),
      ]);
  }
  await run(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=red:s=160x90:r=24:d=4',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=2500:sample_rate=48000:duration=4',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    path.join(root, 'camera.mp4'),
  ]);
  const routes = new Map<string, Function>();
  const app = {
    locals: {},
    get: (r: string, h: Function) => routes.set('GET ' + r, h),
    post: (r: string | string[], h: Function) => {
      for (const x of [r].flat()) routes.set('POST ' + x, h);
    },
  };
  let capped = false, local = true, opened = '', revealed = '';
  const handoff = path.join(workspace,'งาน-Local handoff');
  installProductionExport(app as any, {
    providers: {openaiKey: () => 'dummy', kieKey: () => 'dummy', elevenKey: () => 'mock', hasSpendCap: () => capped},
    soundDesktop: {root:handoff,open:async url=>{opened=url;},reveal:async dir=>{revealed=dir;}},
    soundStateDir:path.join(workspace,'receipts'),
    scratch: root,
    cacheDir: path.join(root, 'cache'),
    projectId: () => 'test',
    libraryDir: () => root,
    libraryUrl: (_, f) => '/library/' + f,
    resolveFile: (url) => path.join(root, path.basename(url)),
    lock: (_, task) => task(),
    reconcile: async () => data,
    write: async (_, next) => {
      data = next;
    },
  });
  async function call(method: string, route: string, body: any, jobId?: string) {
    let status = 200,
      result: any;
    const res = {
      once() {},
      set() {
        return this;
      },
      setHeader() {},
      type() {
        return this;
      },
      status(n: number) {
        status = n;
        return this;
      },
      send(v: any) {
        result = v;
      },
      json(v: any) {
        result = v;
      },
      sendFile(v: string) {
        result = v;
      },
    };
    await routes.get(method + ' /api/projects/:projectId/sequence/' + route)!(
      { headers: {host:'127.0.0.1:8765'}, socket: {remoteAddress: local ? '127.0.0.1' : '192.0.2.2'},
        path: '/api/projects/test/sequence/' + route, params: { projectId: 'test', jobId }, query: {}, body },
      res,
    );
    if (status >= 400) throw Error(status + ' ' + JSON.stringify(result));
    return result;
  }
  async function listen(sequence: ProductionSequence, monitor = 'dialogue', range = span(0, 72)) {
    const wav: Buffer = await call('POST', 'radio-play', { revision: data.revision, sequence, monitor, ...range });
    const dataIndex = wav.indexOf(Buffer.from('data'));
    assert(dataIndex > 0);
    const pcm = wav.subarray(dataIndex + 8);
    assert.equal(pcm.length, (range.to - range.from) * 4);
    return pcm;
  }
  const { animatic, audioOnly } = pilot();
  const dx = await listen(audioOnly);
  const saved = path.join(root, 'session.json');
  await fs.writeFile(saved, JSON.stringify(animatic));
  const reopened: ProductionSequence = JSON.parse(await fs.readFile(saved, 'utf8'));
  assert(dx.equals(await listen(reopened)));
  reopened.clips[1].end -= 1;
  reopened.clips[2].offset -= 1;
  reopened.clips[2].end += 1;
  assert(dx.equals(await listen(reopened)), 'DX changed across a retimed reaction cut');
  const full = await listen(animatic, 'radio'),
    final = await listen(animatic, 'final');
  assert(energy(full, 1, tones.guide) > 100);
  assert(energy(final, 1, tones.guide) < 1);
  assert(energy(final, 1, tones.rain) > 100);
  const one = await listen(animatic, 'dialogue', span(20.5, 25.5));
  assert(one.equals(dx.subarray(sample(20.5) * 4, sample(25.5) * 4)));
  let q = animatic;
  const edit = (cmd: SessionCommand) => {
    q = applySession(q, planSession(q, data.assets, cmd));
  };
  const actor = q.audio[1];
  edit({ op: 'audio.edit', audioId: actor.id, offset: sample(21.5) });
  const moved = await listen(q);
  assert(moved.subarray(0, sample(21) * 4).equals(dx.subarray(0, sample(21) * 4)));
  // Dialogue monitoring also includes the stationary Voice guide. FFmpeg's
  // sine fixture is not bit-periodic: even 600 whole cycles (0.5 s) can
  // differ by one PCM LSB. Compare the moving performance with the guide
  // muted, and verify the unchanged guide at the same absolute time.
  const withoutGuide = (sequence: ProductionSequence): ProductionSequence => ({
    ...sequence,
    audio: sequence.audio.map(a => a.cue?.guide ? { ...a, muted: true } : a),
  });
  const dialogueBefore = await listen(withoutGuide(animatic));
  const dialogueAfter = await listen(withoutGuide(q));
  assert(dialogueAfter.subarray(sample(21.5) * 4, sample(25) * 4)
    .equals(dialogueBefore.subarray(sample(21) * 4, sample(24.5) * 4)),
    'Moved dialogue must be bit-identical after exactly 24000 samples');
  const guideOnly: ProductionSequence = {
    ...q,
    audio: q.audio.map(a => a.cue?.guide ? a : { ...a, muted: true }),
  };
  const gap = span(21, 21.5);
  assert(moved.subarray(gap.from * 4, gap.to * 4).equals(await listen(guideOnly, 'dialogue', gap)),
    'Moving dialogue must leave the stationary guide unchanged');
  assert(energy(moved, 21.2, tones.B) < 1);
  assert(energy(moved, 21.2, tones.guide) > 100);
  await assert.rejects(
    call('POST', 'radio-play', { revision: 0, sequence: q, monitor: 'radio', ...span(0, 1) }),
    /409/,
  );
  await assert.rejects(listen(q, 'dialogue', span(-1, 2)), /400/);
  assert.equal((await fs.readdir(root)).filter((f) => f.startsWith('studio-radio-')).length, 0);
  q = emptyStudio().sequence;
  edit({ op: 'shot.add', assetId: 'camera', range: span(0, 4) });
  const clipId = q.clips[0].id;
  edit({ op: 'bundle.original', clipId, muted: true });
  edit({ op: 'audio.add', clipId, assetId: 'B', offset: 0, department: 'Dialogue' });
  const audioId = q.clips[0].bundle.draft.audio[0].id;
  edit({ op: 'take.add', clipId, audioId, assetId: 'word' });
  const takeId = q.clips[0].bundle.draft.audio[0].cue.takes[1].id;
  edit({ op: 'comp.use', clipId, audioId, takeId, range: span(1, 1.5), sourceIn: 0 });
  edit({ op: 'audio.add', clipId, assetId: 'fx', offset: sample(2), department: 'SFX' });
  edit({ op: 'audio.add', assetId: 'guide', offset: 0, department: 'Voice', guide: true });
  data.studio = { ...emptyStudio(), sequence: q };
  const pcm = await listen(q, 'final', span(0, 4));
  assert(energy(pcm, 1.1, tones.word) > 100 && energy(pcm, 1.1, tones.B) < 1);
  for (const kind of ['preview', 'export']) {
    let job = await call('POST', kind, {
      revision: data.revision,
      hardware: false,
      ...(kind === 'preview' ? { sequence: compSequence(q) } : {}),
    });
    for (let i = 0; job.status === 'rendering' && i < 1200; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      job = await call('GET', 'export/:jobId', {}, job.id);
    }
    assert.equal(job.status, 'completed', job.error);
    const file =
      kind === 'preview'
        ? await call('GET', 'export/:jobId/media', {}, job.id)
        : path.join(root, path.basename(job.url));
    const audio = (
      await run(ffmpeg, ['-v', 'error', '-i', file, '-vn', '-ac', '2', '-ar', '48000', '-f', 's16le', 'pipe:1'], {
        encoding: 'buffer',
        maxBuffer: 2000000,
      })
    ).stdout;
    assert(Math.abs(audio.length / 4 - sample(4)) < 1500, kind + ' leaked guide tail');
    for (const time of [0.2, 1.2, 1.7, 2.1, 3.7]) {
      assert(energy(audio, time, 2500) < 3, kind + ' embedded audio leaked');
      assert(energy(audio, time, tones.guide) < 3, kind + ' guide leaked');
      assert(
        energy(audio, time, time === 1.2 ? tones.word : tones.B) > 100,
        kind + ' wrong dialogue take at ' + time,
      );
      assert(energy(audio, time, time === 1.2 ? tones.B : tones.word) < 3, kind + ' doubled speech at ' + time);
    }
    assert(energy(audio, 2.1, tones.fx) > 100, kind + ' missing SFX');
  }
  const source = async (material: string) =>
    call('POST', 'shot-source', { material, clipId, sequence: q, revision: data.revision });
  const before = data.revision;
  const picture = await source('video');
  const movie = path.join(root, 'picture.mp4');
  await fs.writeFile(movie, picture);
  assert.equal(
    (
      await run(process.env.FFPROBE_PATH || 'ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type',
        '-of',
        'csv=p=0',
        movie,
      ])
    ).stdout.trim(),
    'video',
  );
  const embedded = await source('audio');
  const original = embedded.subarray(embedded.indexOf(Buffer.from('data')) + 8);
  assert(energy(original, 1.1, 2500) > 100 && energy(original, 1.1, tones.word) < 2);
  await run(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=blue:s=160x90:r=24:d=4',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    path.join(root, 'angle.mp4'),
  ]);
  edit({ op: 'picture.add', clipId, assetId: 'angle' });
  const camera = q.clips[0],
    stack = camera.takeStack;
  camera.takeStack = swipe(stack, stack.imports.at(-1).id, 'angle', 96, 95, 96, 0);
  for (const end of ['first', 'last']) {
    const png = await source(end);
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    const file = path.join(root, end + '.png');
    await fs.writeFile(file, png);
    const { stdout: color } = await run(
      ffmpeg,
      ['-v', 'error', '-i', file, '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'],
      { encoding: 'buffer' },
    );
    assert(
      end === 'first' ? color[0] > 190 && color[2] < 40 : color[0] < 40 && color[2] > 190,
      'Wrong comp frame ' + end + ' ' + color.toString('hex'),
    );
  }
  const scoped = await call('POST', 'shot-source', {
    material: 'video', clipId, sequence: q, revision: data.revision,
    range: { from: sample(3.5), to: sample(4) },
  });
  const scopedMovie = path.join(root, 'scoped.mp4');
  await fs.writeFile(scopedMovie, scoped);
  const { stdout: frames } = await run(
    ffmpeg,
    ['-v', 'error', '-i', scopedMovie, '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'],
    { encoding: 'buffer' },
  );
  assert.equal(frames.length, 12 * 3);
  assert(frames[0] > 190 && frames.at(-1) > 190, 'The scoped picture must include the active one-frame blue take.');
  await assert.rejects(
    call('POST', 'shot-source', { material: 'first', clipId, sequence: q, revision: data.revision - 1 }),
    /409/,
  );
  console.log('Boundary PNGs passed · red first frame and blue one-frame comp at the tail.');
  assert.equal(data.revision, before);
  // Drive the same HTTP handlers used by the desktop editor. Inspect actual
  // proxy streams and the handoff archive without contacting a provider.
  const originalQ = structuredClone(q);
  edit({op:'shot.add', assetId:'camera', range:span(4, 8)});
  const prepare = (engine: CueEngine, originalAudio: boolean, range = span(3, 5)) => {
    const sheet = makeSoundSheet(q, data.assets, {range, originalAudio, engine, direction:'ฟังจุดตัด'});
    edit({op:'sound.prepare',sheet});
    data.studio.sequence = q;
    return {revision:data.revision,engine,requestId:sheet.id};
  };
  for (const include of [false,true]) {
    const job = prepare('codex',include);
    const files = await unzip(await call('POST','sound-cues',job));
    assert.deepEqual([...files.keys()].sort(),['cues.schema.json','instructions.txt','shot.mp4']);
    const instructions = files.get('instructions.txt').toString();
    assert(instructions.includes(job.requestId) && instructions.includes('ฟังจุดตัด'));
    assert(!instructions.includes('/library/') && !instructions.includes('dummy'));
    const file = path.join(root,'codex-' + include + '.mp4');
    await fs.writeFile(file, files.get('shot.mp4'));
    const probe = await run(process.env.FFPROBE_PATH || 'ffprobe',
      ['-v','error','-show_entries','stream=codec_type,nb_frames,duration','-of','json',file]);
    const streams = JSON.parse(probe.stdout).streams;
    assert.equal(streams.length, include ? 2 : 1);
    assert.equal(+streams[0].nb_frames,48,'Selected two seconds across a cut');
    assert(Math.abs(+streams[0].duration - 2) < .01, JSON.stringify(streams));
    const pixels = (await run(ffmpeg, ['-v','error','-i',file,'-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],
      {encoding:'buffer'})).stdout;
    assert(pixels[22*3]>190 && pixels[23*3+2]>190 && pixels[24*3]>190,'One blue frame at the cut');
    if (include) {
      const pcm = (await run(ffmpeg, ['-v','error','-i',file,'-vn','-ac','2','-ar','48000','-f','s16le','pipe:1'],
        {encoding:'buffer'})).stdout;
      assert(Math.abs(pcm.length / 4 - sample(2)) < 2000, 'Camera stream longer than selection');
      for (const t of [.2, 1.3]) {
        assert(energy(pcm,t,2500) > 100, 'Missing original camera sound in Codex clip');
        for (const hz of Object.values(tones)) assert(energy(pcm,t,hz) < 4,'Extra audio leaked into Codex clip');
      }
    }
  }
  const soundJob = prepare('codex',false, span(.25,1.25));
  const open = await call('POST','sound-cues',{...soundJob, workspace:'open',askForAudio:true});
  assert(open.opened);
  const link = new URL(opened);
  assert.equal(link.protocol,'codex:');
  assert.equal(link.hostname,'threads');
  assert.equal(link.pathname,'/new');
  assert.deepEqual([...link.searchParams.keys()],['path','prompt']);
  assert(link.searchParams.get('prompt').includes('mix.wav'));
  assert(!link.searchParams.get('prompt').includes('ฟังจุดตัด'));
  const work = link.searchParams.get('path');
  assert.equal(path.dirname(work),await fs.realpath(handoff));
  assert.deepEqual((await fs.readdir(work)).sort(),['cues.schema.json','instructions.txt','shot.mp4']);
  await call('POST','sound-cues',{...soundJob,workspace:'reveal'});
  assert.equal(revealed,work);
  const readBack = () => call('POST','sound-cues',{...soundJob,workspace:'collect'});
  await assert.rejects(readBack(),/No new/);
  const answer = {jobId:soundJob.requestId,cues:[{start:0,end:1,department:'Dialogue' as const,text:'คำใหม่'}]};
  await fs.writeFile(path.join(work,'cues.json'),JSON.stringify({...answer,jobId:'another'}));
  await assert.rejects(readBack(),/different/);
  await fs.writeFile(path.join(work,'cues.json'),JSON.stringify(answer));
  await fs.copyFile(path.join(root,'fx.wav'),path.join(work,'mix.wav'));
  await fs.writeFile(path.join(work,'other.txt'),'ignore me');
  assert.deepEqual(await readBack(),{reply:answer,wavs:['mix.wav']});
  const fetchWav = (name:string) => call('POST','sound-cues',{...soundJob,workspace:'wav',name});
  assert((await fetchWav('mix.wav')).equals(await fs.readFile(path.join(root,'fx.wav'))));
  await assert.rejects(fetchWav('../library/fx.wav'), /numbered/);
  if (process.platform !== 'win32') {
    await fs.symlink(path.join(root,'fx.wav'), path.join(work,'cue-01.wav'));
    await assert.rejects(fetchWav('cue-01.wav'), /file type/);
  }
  await call('POST','sound-cues',{...soundJob,workspace:'open'});
  assert.equal((await readBack()).reply.jobId,soundJob.requestId,'Reopening must not delete results');
  edit({op:'sound.cues',reply:answer});
  edit({op:'sound.cues',reply:{...answer,cues:[{...answer.cues[0],text:'แก้โดยผู้กำกับ'}]},edit:true});
  data.studio.sequence = q;
  await fs.writeFile(path.join(work,'cues.json'), 'still writing');
  const more = await readBack();
  assert(!more.reply && more.wavs.includes('mix.wav'), 'Picking up WAVs must not re-read a previously imported cue file');
  assert.equal(q.session.soundSheets[0].cues[0].text,'แก้โดยผู้กำกับ');
  const audioRange = {from:sample(3)+123,to:sample(5)+345};
  const voiceInput = await call('POST','shot-source',{revision:data.revision,sequence:q,range:audioRange,material:'audio'});
  const selected = voiceInput.subarray(voiceInput.indexOf(Buffer.from('data'))+8);
  assert.equal(selected.length, (audioRange.to - audioRange.from)*4, 'Selected audio must be sample accurate');
  assert(energy(selected,.2,2500)>100 && energy(selected,1.3,2500)>100 && energy(selected,.2,tones.B)<3);
  await assert.rejects(call('POST','shot-source',{revision:data.revision,sequence:q,
    range:{from:sample(4)-2000,to:sample(4)},material:'audio'}), /No camera audio/);
  const previous = globalThis.fetch;
  try {
    let uploads=0, requests=0, deletes=0;
    const job=prepare('openai',true);
    let jobId = job.requestId;
    globalThis.fetch = async (url,init) => {
      if(init.method === 'DELETE') {
        deletes++;
        return Response.json({deleted:true});
      }
      if(init.body instanceof FormData) {
        uploads++;
        const file = init.body.get('file') as Blob;
        assert(file.size > 100);
        if (file.type === 'video/mp4') return Response.json({id:'file-clip'});
        assert.equal(file.type,'image/jpeg');
        assert.deepEqual([...new Uint8Array(await file.slice(0,2).arrayBuffer())],[255,216]);
        return Response.json({code:200, data:{downloadUrl:'https://fixture.invalid/sheet.jpg'}});
      }
      requests++;
      return Response.json({status:'completed',output:[
        {type:'video_read_call',call_id:'t1'},
        {type:'message',content:[{type:'output_text',text:JSON.stringify({
          jobId, cues:[{start:.1,end:.25,department:'SFX',text:'click'}],
        })}]},
      ]});
    };
    local=false;
    await assert.rejects(call('POST','sound-cues',job), /host computer/);
    local=true;
    await assert.rejects(call('POST','sound-cues',job), /Confirm/);
    const confirmed={...job,confirm:job.requestId};
    await assert.rejects(call('POST','sound-cues',{...confirmed,revision:0}),/changed/);
    capped=true;
    await assert.rejects(call('POST','sound-cues',confirmed),/cap/);
    capped=false;
    assert.equal(uploads,0);
    const reply = await call('POST','sound-cues',confirmed);
    assert.equal(reply.reply.jobId, jobId);
    assert.deepEqual(await call('POST','sound-cues',{...job,recover:true}), reply);
    await assert.rejects(call('POST','sound-cues',confirmed), /Already attempted/);
    assert.deepEqual([uploads,requests,deletes],[1,1,1]);
    const brief = {...job,reviewed:true,workspace:'open'};
    await assert.rejects(call('POST','sound-cues',brief), /saved analysis/);
    edit({op:'sound.cues',reply:reply.reply,report:reply.report});
    data.studio.sequence = q;
    await assert.rejects(call('POST','sound-cues',{...brief, confirm:job.requestId}), /local action/);
    await call('POST','sound-cues',brief);
    const first = new URL(opened).searchParams.get('path');
    assert.deepEqual(await fs.readdir(first),['reviewed-cues.txt']);
    assert(new URL(opened).searchParams.get('prompt').includes('mix.wav'));
    await fs.copyFile(path.join(root,'fx.wav'),path.join(first,'mix.wav'));
    edit({op:'sound.cues',edit:true,reply:{jobId,cues:[{start:.5,end:1.5,department:'Dialogue',text:'บทที่ตรวจแล้ว'}]}});
    data.studio.sequence = q;
    await assert.rejects(call('POST','sound-cues',{...brief,workspace:'collect'}),/folder/);
    await call('POST','sound-cues',{...brief,individual:true});
    const second = new URL(opened).searchParams.get('path');
    assert.notEqual(first,second);
    assert.deepEqual(await fs.readdir(second),['reviewed-cues.txt']);
    const script = await fs.readFile(path.join(second,'reviewed-cues.txt'),'utf8');
    assert(script.includes('บทที่ตรวจแล้ว') && !script.includes('ฟังจุดตัด') && !script.includes('click'));
    assert(!opened.includes(encodeURIComponent('บทที่ตรวจแล้ว')) && new URL(opened).searchParams.get('prompt').includes('cue-01.wav'));
    await fs.copyFile(path.join(root,'fx.wav'),path.join(second,'cue-01.wav'));
    assert.deepEqual((await call('POST','sound-cues',{...brief,workspace:'collect'})).wavs,['cue-01.wav']);
    const audio=await call('POST','sound-cues',{...brief,workspace:'wav',name:'cue-01.wav'});
    assert(audio.equals(await fs.readFile(path.join(first,'mix.wav'))));
    await fs.writeFile(path.join(second,'reviewed-cues.txt'),'changed by another process');
    await assert.rejects(call('POST','sound-cues',brief),/brief changed/);
    assert.deepEqual([uploads,requests,deletes],[1,1,1],'Review opened a new paid request');
    const stills=prepare('kie',false,span(.5,.8));
    jobId=stills.requestId;
    const result=await call('POST','sound-cues',{...stills,confirm:jobId});
    assert.equal(result.report.frames,2);
    assert.deepEqual([uploads,requests,deletes],[2,2,1]);
    assert((await fs.readdir(root)).every(name => !name.startsWith('studio-cues-')));
    const request = planSound(q, data.assets, {
      mode:'voice',range:audioRange,offset:audioRange.from,voice:'EXAVITQu4vr4xnSDxMaL',
      text:'',department:'Dialogue',duration:0,
    });
    edit({op:'sound.request',request});
    data.studio.sequence = q;
    let changedVoice = 0;
    globalThis.fetch = async(url,init) => {
      assert.equal(url,'https://api.elevenlabs.io/v1/voice-changer/'+request.voice);
      assert.equal(new Headers(init.headers).get('xi-api-key'),'mock');
      const body = init.body as FormData;
      const raw = Buffer.from(await (body.get('audio') as Blob).arrayBuffer());
      assert.equal(raw.length-raw.indexOf(Buffer.from('data'))-8,(audioRange.to-audioRange.from)*2);
      assert(!body.has('video'));
      changedVoice++;
      return new Response(new Uint8Array(await fs.readFile(path.join(root,'fx.wav'))),{headers:{'Content-Type':'audio/wav'}});
    };
    const voiceJob = {requestId:request.id,revision:data.revision,confirm:request.id};
    await assert.rejects(call('POST','sound',{...voiceJob,confirm:false}), /confirmation/);
    assert(!changedVoice);
    await call('POST','sound',voiceJob);
    assert.equal(changedVoice,1);
    assert.equal(data.assets[0].id,'sound_'+request.id);
    assert.equal(data.assets[0].metadata.duration,1);
    assert(!(await fs.readdir(workspace)).includes('.sound-receipts'));
    const files=await fs.readdir(path.join(workspace,'receipts'));
    assert(files.length>0);
    console.log('Codex desktop handoff and speech repair passed · isolated folder, safe draft, WAV return and exact 48 kHz camera selection.');
  } finally {
    globalThis.fetch=previous;
  }
  q = originalQ;
  data.studio.sequence = q;
  console.log('Astra clip checks passed · local ZIP, one-frame cut, optional isolated camera audio, JPEG, consent and local recovery.');
  if (process.platform === 'darwin') {
    const { voices } = await call('GET', 'sound-options', {});
    const voice = voices.find((v) => v.locale === 'th_TH') ?? voices[0];
    if (voice) {
      const request = planSound(q, data.assets, {
        mode: 'guide',
        text: voice.locale === 'th_TH' ? 'สวัสดีครับ' : 'Testing guide',
        voice: voice.name,
        offset: 0,
        department: 'Voice',
        duration: 0,
      });
      edit({ op: 'sound.request', request });
      data.studio.sequence = q;
      const updated = await call('POST', 'sound', { requestId: request.id, revision: data.revision });
      const guide = updated.assets[0];
      assert(guide.metadata.duration > 0);
      edit({ op: 'sound.place', id: request.id, assetId: guide.id, department: 'Voice', asTake: false });
      assert(!compSequence(q).audio.some((a) => a.assetId === guide.id));
      console.log('Local speech guide passed', voice.name, guide.metadata.duration);
    }
  }
  // A fitted take should keep all syllables. Verify the muxed movie, not
  // just the edit graph or the audio-only monitor.
  q = emptyStudio().sequence;
  edit({op:'shot.add',assetId:'camera',range:span(0,4)});
  const patch = makeSoundSheet(q,data.assets,{
    engine:'codex',originalAudio:false,range:span(1.125,1.875),direction:'ADR',
  });
  edit({op:'sound.prepare',sheet:patch});
  edit({op:'sound.attach',sheetId:patch.id,assetId:'fx',department:'Dialogue',replaceCamera:true,fit:true});
  data.studio.sequence = q;
  for (const kind of ['preview','export']) {
    let job = await call('POST',kind,{
      revision:data.revision,hardware:false,...(kind === 'preview' ? {sequence:compSequence(q)} : {}),
    });
    for(let i=0;job.status==='rendering'&&i<1200;i++){
      await new Promise(resolve=>setTimeout(resolve,50));
      job=await call('GET','export/:jobId',{},job.id);
    }
    assert.equal(job.status,'completed',job.error);
    const file = kind==='preview' ? await call('GET','export/:jobId/media',{},job.id) :
      path.join(root,path.basename(job.url));
    const pcm = (await run(ffmpeg,['-v','error','-i',file,'-vn','-ac','2','-ar','48000','-f','s16le','pipe:1'],
      {encoding:'buffer'})).stdout;
    for (const t of [.5,.95,2.05,3.3]) {
      assert(energy(pcm,t,2500)>100 && energy(pcm,t,tones.fx)<3,kind+' lost camera outside the patch at '+t);
    }
    for (const t of [1.2,1.45,1.68]) {
      assert(energy(pcm,t,2500)<5,kind+' original speech leaked into the patch at '+t);
      assert(energy(pcm,t,tones.fx)>90,kind+' fitted dialogue missing or changed pitch at '+t);
    }
  }
  console.log('Replacement ADR verified in preview and export · 0.75s fitted take, pitch retained, original camera outside.');
  console.log(
    'Radio Play and export passed · 72 s at 48 kHz, PCM-identical DX after picture trim and reload, 24000 sample move, exact guide bounce, picture mute, alternate word, effects, guide excluded in preview/export.',
  );
} finally {
  await fs.rm(workspace, { recursive: true, force: true });
}
