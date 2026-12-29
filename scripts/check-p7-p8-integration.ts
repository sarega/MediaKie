import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { emptyStudio, type ProductionAsset, type ProductionLibrary, type ProductionSequence, type ProductionStudio } from '../src/models/assets';
import { applySession, planSession, type SessionCommand } from '../src/models/sessionCommands';
import { AUDIO_RATE, sample } from '../src/models/productionSession';
import { storyPlayback, placeCompound, registerHierarchyNode } from '../src/models/storyHierarchy';
import { installProductionExport } from '../providers/production-export';
import { openPortablePostArchive } from '../providers/post-delivery';
import { media, span } from './production-session-fixture';

const execFileAsync = promisify(execFile);

async function resolveBin(name: string) {
  const envVal = process.env[`${name.toUpperCase()}_PATH`];
  if (envVal) return envVal;
  const brew = `/opt/homebrew/bin/${name}`;
  return fs
    .access(brew)
    .then(() => brew)
    .catch(() => name);
}

async function makeToneWav(ffmpeg: string, file: string, freqHz: number, durSec: number) {
  await execFileAsync(ffmpeg, [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=${freqHz}:sample_rate=48000:duration=${durSec}`,
    '-af',
    'volume=0.25,aformat=channel_layouts=stereo',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-c:a',
    'pcm_f32le',
    file,
  ]);
}

const ffmpeg = await resolveBin('ffmpeg');
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mediakie-int-p7-p8-'));
const libDir = path.join(root, 'library');
await fs.mkdir(libDir, { recursive: true });

try {
  // Create real audio files in project library
  await Promise.all([
    makeToneWav(ffmpeg, path.join(libDir, 'dx.wav'), 330, 4),
    makeToneWav(ffmpeg, path.join(libDir, 'fx.wav'), 880, 4),
    makeToneWav(ffmpeg, path.join(libDir, 'mx.wav'), 220, 4),
    makeToneWav(ffmpeg, path.join(libDir, 'guide.wav'), 1200, 4),
  ]);

  const assets: ProductionAsset[] = [
    media('dx', 'audio', 4),
    media('fx', 'audio', 4),
    media('mx', 'audio', 4),
    media('guide', 'audio', 4),
  ];

  // Build Scene 1 (4s: DX + FX) and Scene 2 (4s: MX + Guide)
  const buildScene = (cmds: SessionCommand[]) => {
    let q: ProductionSequence = { ...emptyStudio().sequence, fps: 24 };
    for (const c of cmds) q = applySession(q, planSession(q, assets, c));
    return q;
  };
  const scene1 = buildScene([
    { op: 'audio.add', assetId: 'dx', department: 'Dialogue', offset: 0, text: 'ฉากหนึ่ง' },
    { op: 'audio.add', assetId: 'fx', department: 'SFX', offset: 0 },
  ]);
  const scene2 = buildScene([
    { op: 'audio.add', assetId: 'mx', department: 'Music', offset: 0 },
    { op: 'audio.add', assetId: 'guide', department: 'Voice', offset: 0, guide: true, text: 'ไกด์ฉากสอง' },
  ]);

  // Active sequence is story_main with EMPTY direct clips/audio — all content lives inside nested Act -> Scenes!
  let studio: ProductionStudio = {
    ...emptyStudio(),
    activeSequence: { id: 'story_main', name: 'Master Story' },
    sequence: { ...emptyStudio().sequence, fps: 24 },
    savedSequences: [
      { id: 'act_1', name: 'Act 1', sequence: { ...emptyStudio().sequence, fps: 24 } },
      { id: 'scene_1', name: 'Scene 1', sequence: scene1 },
      { id: 'scene_2', name: 'Scene 2', sequence: scene2 },
    ],
  };
  studio = registerHierarchyNode(studio, 'story_main', 'story');
  studio = registerHierarchyNode(studio, 'act_1', 'act');
  studio = registerHierarchyNode(studio, 'scene_1', 'scene');
  studio = registerHierarchyNode(studio, 'scene_2', 'scene');

  const p1 = placeCompound(studio, { parentSequenceId: 'act_1', childSequenceId: 'scene_1', offsetFrames: 0 });
  studio = p1.studio;
  const p2 = placeCompound(studio, { parentSequenceId: 'act_1', childSequenceId: 'scene_2', offsetFrames: 96 });
  studio = p2.studio;
  const pTop = placeCompound(studio, { parentSequenceId: 'story_main', childSequenceId: 'act_1', offsetFrames: 0 });
  studio = pTop.studio;

  let data: ProductionLibrary = { schemaVersion: 1, revision: 1, assets, studio };
  let readsUntilEdit = 0;

  // Mount real Express app with installProductionExport
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  installProductionExport(app, {
    projectId: (raw) => (raw === 'demo' ? 'demo' : null),
    libraryDir: () => libDir,
    libraryUrl: (_id, file) => '/library/' + file,
    resolveFile: (url) => (url.startsWith('/library/') ? path.join(libDir, path.basename(url)) : null),
    lock: (_id, task) => task(),
    reconcile: async () => {
      if (readsUntilEdit > 0 && --readsUntilEdit === 0) data.revision++;
      return structuredClone(data);
    },
    write: async (_id, next) => {
      data = structuredClone(next);
    },
  });

  const server = app.listen(0);
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}/api/projects/demo/sequence`;

  try {
    // 1. Test real HTTP Render in Place (/sequence/compound-render)
    const renderRes = await fetch(`${baseUrl}/compound-render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: data.revision, placementId: p2.placement.id }),
    });
    assert.equal(renderRes.status, 200, 'compound-render must return 200');
    const updatedLib: ProductionLibrary = await renderRes.json();
    assert.equal(updatedLib.revision, 2);
    const placedAfter = updatedLib.studio!.story!.placements.find((p) => p.id === p2.placement.id)!;
    assert(placedAfter.renderInPlace?.assetId, 'Placement must now have renderInPlace cache assetId');
    const cacheAsset = updatedLib.assets.find((a) => a.id === placedAfter.renderInPlace!.assetId)!;
    assert(cacheAsset && cacheAsset.kind === 'audio');
    const ffprobe=await resolveBin("ffprobe");
    const probe = async (a:ProductionAsset) => JSON.parse((await execFileAsync(ffprobe,
      ['-v','error','-show_entries','format=duration:stream=codec_type,duration_ts','-of','json',path.join(libDir,path.basename(a.url))])).stdout);
    assert.equal((await probe(cacheAsset)).streams[0].duration_ts,192000);
    const cached = storyPlayback(data.studio!,data.assets);
    assert.equal(cached.audio.find(c=>c.assetId===cacheAsset.id)?.offset,4);
    assert(!cached.audio.some(c=>c.assetId==='mx'));
    assert(storyPlayback(data.studio!).audio.some(c=>c.assetId==='mx'));
    const rehearsal=storyPlayback(data.studio!,data.assets,'radio');
    assert(!rehearsal.audio.some(c=>c.assetId===cacheAsset.id),'Final cache cannot stand in for rehearsal dialogue');
    assert.equal(rehearsal.audio.find(c=>c.assetId==='guide')?.offset,4);
    assert(!storyPlayback(data.studio!).audio.some(c=>c.assetId==='guide'),'No persistent change to final mix');

    // 2. Test real HTTP Post Delivery (/sequence/post-delivery) on unflattened Story!
    // studio.sequence itself has 0 clips and 0 audio — server MUST flatten Story -> Act -> Scene 1 + Scene 2 (8s = 384,000 samples)!
    assert.equal(data.studio!.sequence.clips.length, 0);
    assert.equal(data.studio!.sequence.audio.length, 0);

    const postRes = await fetch(`${baseUrl}/post-delivery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: data.revision, includeMaster: true }),
    });
    assert.equal(postRes.status, 200, 'post-delivery on nested Story must succeed (flatten automatically)');
    const zipBuf = Buffer.from(await postRes.arrayBuffer());
    const zipPath = path.join(root, 'http-story-delivery.zip');
    await fs.writeFile(zipPath, zipBuf);

    // Render the second placement again with picture, then export from the empty parent.
    await execFileAsync(ffmpeg,['-v','error','-f','lavfi','-i','color=c=blue:s=320x180:r=24:d=4',
      '-c:v','libx264','-pix_fmt','yuv420p',path.join(libDir,'blue.mp4')]);
    data.assets.push(media('blue','video',4));
    const second=data.studio!.savedSequences!.find(s=>s.id==='scene_2')!.sequence;
    second.clips.push({id:'shot',assetId:'blue',start:0,end:4,volume:1,muted:true});
    data.revision++;
    assert.equal(storyPlayback(data.studio!,data.assets).clips[0].assetId,'blue');
    const post=async (endpoint:string,params:object={})=>{
      const res=await fetch(baseUrl+'/'+endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision:data.revision,...params})});
      const body=await res.json();
      assert(res.ok,JSON.stringify(body));
      return body;
    };
    await post('compound-render',{placementId:p2.placement.id});
    const video=storyPlayback(data.studio!,data.assets).clips[0];
    assert.equal(video.offset,4);
    assert.notEqual(video.assetId,'blue');
    const mp4=await probe(data.assets.find(a=>a.id===video.assetId)!);
    assert(Math.abs(+mp4.format.duration-4)<.05);
    assert.deepEqual(mp4.streams.map((s:any)=>s.codec_type).sort(),['audio','video']);
    assert.equal(storyPlayback(data.studio!).clips[0].assetId,'blue');
    const sampleFrame = async (a:ProductionAsset, time:number) => {
      const file=path.join(libDir,path.basename(a.url));
      const result=await execFileAsync(ffmpeg,['-v','error','-ss',String(time),'-i',file,'-frames:v','1',
        '-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{encoding:'buffer'});
      assert.equal(result.stdout.length,3);
      return result.stdout[2];
    };
    assert(await sampleFrame(data.assets.find(a=>a.id===video.assetId)!,1)>180,'Cache has no picture at local second 1');
    const job=await post('export');
    let result=job;
    for(let i=0;i<600&&result.status==='rendering';i++){
      await new Promise(resolve=>setTimeout(resolve,100));
      result=await (await fetch(baseUrl+'/export/'+job.id)).json();
    }
    assert.equal(result.status,'completed',result.error);
    const film=await probe(data.assets.find(a=>a.id===result.assetId)!);
    assert(Math.abs(+film.format.duration-8)<.05,film.format.duration);
    const movie=data.assets.find(a=>a.id===result.assetId)!;
    assert(await sampleFrame(movie,1)<25,'Unexpected picture before second scene');
    assert(await sampleFrame(movie,5)>180,'Second scene picture missing at story second 5');
    const audio=await execFileAsync(ffmpeg,['-v','error','-ss','5','-i',path.join(libDir,path.basename(movie.url)),
      '-t','0.25','-vn','-ac','1','-ar','48000','-f','f32le','pipe:1'],{encoding:'buffer'});
    const level=(hz:number)=>{
      let x=0,y=0;
      for(let i=0;i<12000;i++){
        const v=audio.stdout.readFloatLE(i*4),a=2*Math.PI*i*hz/48000;
        x+=v*Math.sin(a);y+=v*Math.cos(a);
      }
      return Math.hypot(x,y)/12000;
    };
    assert(level(220)>.001 && level(1200)<.0001,'Music missing or voice guide leaked into movie');
    assert.equal(data.studio!.sequence.clips.length,0);
    // Simulate an edit between taking the render snapshot and publishing its cache.
    const beforeRender = structuredClone(data);
    readsUntilEdit = 2;
    const conflict = await fetch(`${baseUrl}/compound-render`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: data.revision, placementId: p2.placement.id }),
    });
    assert.equal(conflict.status, 409);
    assert.deepEqual(data, { ...beforeRender, revision: beforeRender.revision + 1 });
    // Delete original library directory so source paths are unreachable, then reopen archive!
    await fs.rm(libDir, { recursive: true, force: true });
    const reopenDir = path.join(root, 'reopened-from-http');
    const reopened = await openPortablePostArchive(zipPath, reopenDir);

    assert.equal(reopened.library.studio!.sequence.audio.length,0,'Archive must preserve editable nested sequences');
    assert.equal(storyPlayback(reopened.library.studio!).audio.length,3);
    assert.equal(reopened.manifest.stems.length, 6, 'All 6 WAV stems delivered over HTTP');
    assert.equal(
      reopened.manifest.totalSamples,
      sample(8),
      `Flattened Story duration must be 8s (${sample(8)} samples), got ${reopened.manifest.totalSamples}`,
    );
    assert.equal(reopened.manifest.routing.DX.length, 1, 'DX from Scene 1 included');
    assert.equal(reopened.manifest.routing.FX.length, 1, 'FX from Scene 1 included');
    assert.equal(reopened.manifest.routing.MX.length, 1, 'MX from Scene 2 included');
    assert.equal(reopened.manifest.excludedGuides.length, 1, 'Guide from Scene 2 excluded');

    console.log(
      `P7+P8 HTTP Integration passed · compound-render cached (${cacheAsset.id}), post-delivery auto-flattened Story (${reopened.manifest.totalSamples} samples @ ${AUDIO_RATE}Hz across 6 stems), archive reopened after deleting source library.`,
    );
  } finally {
    server.close();
  }
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
