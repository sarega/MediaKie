// Run after npm run build. All server state, generated media and browser data live in a disposable directory.
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, cp, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir, cpus, totalmem, platform, arch, release } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { build } from 'esbuild';
import { browserFixtureImports } from '../browser-fixture-css.mjs';
const exec = promisify(execFile);
const dir = await mkdtemp(join(platform() === 'darwin' ? '/private/tmp' : tmpdir(), 'mediakie-baseline-'));
const port = 39000 + Math.floor(Math.random() * 1000);
const base = 'http://127.0.0.1:' + port;
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const browser =
  process.env.CHROME_BIN ||
  (platform() === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'chromium');
let server, chrome, socket;
// Test actual frame labels at native speed independently of the WebView's
// much slower status polling. All clips and the probe live in the smoke dir.
async function measureScrub(media, digits) {
  const probe = join(dir, 'scrub-probe');
  await exec('clang', [
    '-fobjc-arc', '-fblocks', '-Wno-deprecated-declarations', '-O2',
    'scripts/desktop/scrub-probe.m', 'src-tauri/native/monitor.m', 'src-tauri/native/reverse-scrub.m',
    'src-tauri/native/compositor.m', 'src-tauri/native/timeline-mixer.m',
    ...['AppKit', 'AVFoundation', 'CoreMedia', 'CoreVideo', 'CoreImage', 'Metal', 'QuartzCore', 'CoreGraphics']
      .flatMap(name => ['-framework', name]), '-o', probe,
  ]);
  const cases = {};
  for (const mode of ['direct', 'cuts', 'proxy', 'mixed', 'fractional', 'vfr', 'uhd']) {
    let file = media;
    if (!['direct', 'cuts', 'proxy'].includes(mode)) {
      file = join(dir, mode + '.mp4');
      const size = mode === 'uhd' ? '3840x2160' : mode === 'mixed' ? '1280x720' : '1920x1080';
      const rate = mode === 'fractional' ? '24000/1001' : '30';
      const filters = ['drawbox=x=0:y=0:w=520:h=100:c=black:t=fill', ...digits];
      if (mode === 'vfr') filters.push("select='not(eq(mod(n,5),2))'");
      await exec(ffmpeg, [
        '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=s=${size}:r=${rate}:d=13`,
        '-vf', filters.join(','), '-fps_mode', 'vfr', '-c:v', 'libx264', '-preset', 'veryfast',
        '-pix_fmt', 'yuv420p', '-crf', '20', '-g', mode === 'uhd' ? '120' : '90', '-sc_threshold', '0', file,
      ]);
    }
    const { stdout } = await exec(probe, [file, mode], { timeout: 60000 });
    cases[mode] = JSON.parse(stdout);
    console.log('Scrub pixels', mode, cases[mode]);
  }
  return cases;
}
async function measureDialogue(summary, dist) {
  const probe = join(dir, 'guide-probe'), recipe = join(dir, 'recipe.json'), pcm = join(dir, 'mix.pcm');
  await exec('clang', ['-fobjc-arc','-fblocks','-Wno-deprecated-declarations','-O2',
    'src-tauri/native/audio-probe.m','src-tauri/native/compositor.m',
    ...['AppKit','Foundation','AVFoundation','CoreMedia','CoreVideo','CoreGraphics','CoreImage','Metal','AudioToolbox']
      .flatMap(n=>['-framework',n]),'-o',probe]);
  const clips = summary.clips.map(c => {
    if (!['fixture.mp4','voice.m4a','bed.m4a','overlap.mp4'].includes(c.file)) throw Error('Unexpected fixture');
    return {...c,file:join(dist,c.file)};
  });
  await writeFile(recipe,JSON.stringify(clips));
  await exec(probe,[recipe,pcm]);
  const samples=await readFile(pcm);
  if (process.env.MK_SCENE_DIR) {
    // The musical bed contains several frequencies, so a simple threshold
    // on the cue tone is insufficient. Correlate the decoded speech file
    // with the mixed PCM, emphasizing changes over the low bed frequencies.
    const raw=join(dir,'dialogue.pcm');
    await exec(ffmpeg,['-v','error','-i',join(dist,'voice.m4a'),'-t','5','-ac','1','-ar','48000','-f','s16le',raw]);
    const source=await readFile(raw);
    let best={offsetSamples:0,correlation:0};
    for(let offset=-9600;offset<=9600;offset+=4) {
      let xy=0,xx=0,yy=0;
      for(let i=4;i<Math.min(240000,source.length/2);i+=24) {
        const j=125*48000+offset+i;
        const x=source.readInt16LE(i*2)-source.readInt16LE((i-4)*2);
        const y=samples.readInt16LE(j*2)-samples.readInt16LE((j-4)*2);
        xy+=x*y;xx+=x*x;yy+=y*y;
      }
      const correlation=xy/Math.sqrt(xx*yy);
      if(correlation>best.correlation)best={offsetSamples:offset,correlation};
    }
    function rms(from) {
      let power=0,n=0;
      for(let i=from*48000;i<(from+.5)*48000;i++) {const v=samples.readInt16LE(i*2);power+=v*v;n++;}
      return +Math.sqrt(power/n).toFixed(2);
    }
    summary.offlineDialogueWaveform={offsetMs:+(best.offsetSamples/48).toFixed(2),correlation:+best.correlation.toFixed(4)};
    summary.offlineBedRms={start:rms(0),end:rms(299)};
    if(best.correlation<0.7 || Math.abs(best.offsetSamples/48)>1000/summary.fps ||
       summary.offlineBedRms.start<10 || summary.offlineBedRms.end<10)throw Error('Dialogue waveform or music mismatch');
    return;
  }
  // 20 ms windows at 1 ms intervals. Require a sustained tone to reject clicks.
  function voice(ms, frequency = 440) {
    let sin=0,cos=0;
    for(let i=0;i<960;i++){
      const sample=samples.readInt16LE(2*((ms-10)*48+i));
      const phase=2*Math.PI*frequency*i/48000;
      sin+=sample*Math.sin(phase);
      cos+=sample*Math.cos(phase);
    }
    return Math.hypot(sin,cos)/480>10;
  }
  function edge(at,on,frequency=440) {
    for(let t=at-200;t<=at+200;t++)
      if(voice(t,frequency)===on && voice(t+25,frequency)===on && voice(t+50,frequency)===on)return t-at;
    throw Error('Missing dialogue edge');
  }
  if(voice(124800)||!voice(127500)||voice(130200))throw Error('Bad dialogue tone');
  summary.offlineVoice={startErrorMs:edge(125000,true),endErrorMs:edge(130000,false)};
  if(summary.clips.some(c=>c.file==='overlap.mp4')) {
    summary.offlineOverlap={startErrorMs:edge(118000,true,660),endErrorMs:edge(123000,false,660)};
    if(voice(117800,660)||!voice(120500,660)||voice(123200,660))throw Error('Incorrect overlapping audio interval');
    if(summary.videoCount===3) {
      summary.offlineThird={startErrorMs:edge(119100,true,990),endErrorMs:edge(119300,false,990)};
      if(voice(118800,990)||!voice(119200,990)||voice(119800,990))throw Error('Incorrect third guide audio interval');
    }
  }
}
async function json(path, init) {
  const res = await fetch(base + path, init);
  if (!res.ok) throw Error(path + ' ' + res.status + ' ' + (await res.text()).slice(0, 200));
  return res.json();
}
async function stop(p) {
  if (!p || p.exitCode !== null || p.signalCode) return;
  const done = new Promise((r) => p.once('exit', r));
  p.kill();
  await Promise.race([done, sleep(2500)]);
  if (p.exitCode === null && !p.signalCode) p.kill('SIGKILL');
}
try {
  await cp('dist', join(dir, 'dist'), { recursive: true });
  const media = join(dir, 'fixture.mp4');
  const material = process.argv.includes('--material');
  const scrub = process.argv.includes('--scrub');
  const sceneDir = process.env.MK_SCENE_DIR;
  if (sceneDir && (!process.argv.includes('--full-guides') || !process.argv.includes('--native')))
    throw Error('MK_SCENE_DIR requires --full-guides --native');
  if (sceneDir) await cp(join(sceneDir,'fixture.mp4'),media);
  if (material) {
    if (process.argv.length !== 3 || !process.env.MK_MATERIAL)
      throw Error('Use --material alone with MK_MATERIAL set to a video file at least 10 seconds long');
    // Keep the original video packets, dropping audio and source tags in the disposable copy.
    await exec(ffmpeg, ['-v', 'error', '-i', resolve(process.env.MK_MATERIAL), '-map', '0:v:0', '-c:v', 'copy',
      '-t', '10', '-map_metadata', '-1', '-map_chapters', '-1', media]);
    const { stdout } = await exec('ffprobe', ['-v', 'error', '-show_entries', 'stream=duration', '-of', 'csv=p=0', media]);
    if (!(Number(stdout) >= 9.9)) throw Error('Video track too short');
  }
  // Ten binary frame digits top left, red/blue every 5 seconds and a 10ms click every second.
  const digits = Array.from(
    { length: 10 },
    (_, i) => 'drawbox=x=' + (32 + i * 48) + ":y=32:w=40:h=64:c=white:t=fill:enable='mod(floor(n/" + (1 << i) + "),2)'",
  );
  if (process.argv.includes('--mix')) digits.push(
    'drawbox=x=0:y=850:w=460:h=230:c=yellow:t=fill',
    'drawbox=x=1590:y=0:w=330:h=550:c=cyan:t=fill',
    'drawbox=x=360:y=250:w=300:h=160:c=lime:t=fill',
  );
  if (!material && !sceneDir) await exec(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    scrub ? 'testsrc2=s=1920x1080:r=30:d=31' : 'color=c=red:s=1920x1080:r=30:d=31',
    '-f',
    'lavfi',
    '-i',
    'aevalsrc=if(lt(mod(t\\,1)\\,0.01)\\,0.25*sin(2*PI*880*t)\\,0):s=48000:d=31',
    '-vf',
    [scrub ? 'drawbox=x=0:y=0:w=520:h=100:c=black:t=fill' : "drawbox=c=blue:t=fill:enable='gte(mod(t,10),5)'", ...digits].join(','),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-pix_fmt',
    'yuv420p',
    '-g',
    scrub ? '90' : '60',
    '-sc_threshold',
    '0',
    '-c:a',
    'aac',
    media,
  ]);
  const mix = process.argv.includes('--mix');
  const uhdTiles = process.argv.includes('--filmstrip-4k');
  const filmstrip = uhdTiles || process.argv.includes('--filmstrip');
  const fullGuides = process.argv.includes('--full-guides');
  const overlappingGuides = process.argv.includes('--overlap-guides');
  const nativeOverlap = overlappingGuides && !process.argv.includes('--webview');
  const guideVideos = Number(process.env.MK_GUIDE_VIDEOS || 2);
  if(overlappingGuides && ![2,3].includes(guideVideos))throw Error('MK_GUIDE_VIDEOS must be 2 or 3');
  if(overlappingGuides && !nativeOverlap && guideVideos!==2)throw Error('WebView overlap benchmark requires two videos');
  const guides = fullGuides || overlappingGuides || process.argv.includes('--guides');
  if (overlappingGuides && (fullGuides || process.argv.includes('--native'))) throw Error('Use --overlap-guides alone');
  const guideFps = Number(process.env.MK_GUIDE_FPS || 30);
  if (guides && ![24, 25, 30].includes(guideFps)) throw Error('MK_GUIDE_FPS must be 24, 25 or 30');
  if (fullGuides && !process.argv.includes('--native')) throw Error('Use --full-guides --native');
  const seam = process.argv.includes('--seam');
  const longEndurance = process.argv.includes('--endurance-30');
  const endurance = longEndurance || process.argv.includes('--endurance');
  const codecs = process.argv.includes('--codecs');
  const profile = process.argv.includes('--profile');
  const transport = process.argv.includes('--transport');
  if (
    guides ||
    filmstrip ||
    seam ||
    endurance ||
    mix ||
    codecs ||
    process.argv.includes('--webview') ||
    process.argv.includes('--native') ||
    material || transport || scrub || process.argv.includes('--editor')
  ) {
    const app = join(dir, 'Kai Media Studio.app');
    await cp(material ? '/Applications/Kai Media Studio.app' : 'src-tauri/target/release/bundle/macos/Kai Media Studio.app', app, { recursive: true });
    const dist = join(app, 'Contents/Resources/runtime/dist');
    await cp(media, join(dist, 'fixture.mp4'));
    if(process.argv.includes('--expect-native-proxy'))await exec(ffmpeg,['-v','error','-f','lavfi','-i','sine=frequency=220:duration=30','-af','volume=0.01','-c:a','aac',join(dist,'preview-audio.m4a')]);
    if (sceneDir) {
      for(const name of ['bed.m4a','voice.m4a','Anna.png','David.png','Mary.png','A.png','B.png'])
        await cp(join(sceneDir,name),join(dist,name));
    } else if (guides) {
      await exec(ffmpeg,['-v','error','-f','lavfi','-i','sine=frequency=110:duration=301','-af','volume=0.005','-c:a','aac',join(dist,'bed.m4a')]);
      await exec(ffmpeg,['-v','error','-f','lavfi','-i','sine=frequency=440:duration=6','-af','volume=0.005','-c:a','aac',join(dist,'voice.m4a')]);
    }
    if (overlappingGuides) {
      await exec(ffmpeg, ['-v','error','-f','lavfi','-i','color=c=lime:s=1920x1080:r=25:d=8',
        '-f','lavfi','-i',"aevalsrc=0.000625*sin(2*PI*660*t)+if(between(mod(t\\,2)\\,0.1\\,0.3)\\,0.008*sin(2*PI*990*t)\\,0):s=48000:d=8",
        '-vf',["drawbox=c=yellow:t=fill:enable='gte(mod(t,2),1)'",'drawbox=x=0:y=0:w=512:h=112:c=black:t=fill',...digits].join(','),
        '-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac',join(dist,'overlap.mp4')]);
    }
    const movies = [];
    const tileSources = [];
    if (endurance || filmstrip || seam) {
      for (let i = 0; i < 4; i++) {
        await exec(ffmpeg, [
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'testsrc2=s=1920x1080:r=30:d=16',
          '-f',
          'lavfi',
          '-i',
          'aevalsrc=if(lt(mod(t\\,1)\\,0.01)\\,0.25*sin(2*PI*880*t)\\,0):s=48000:d=16',
          '-vf',
          ['hue=h=' + i * 85, 'drawbox=x=0:y=0:w=512:h=112:c=black:t=fill', ...digits,
            ...(uhdTiles ? [
              'drawbox=x=520:y=0:w=160:h=112:c=black:t=fill',
              'drawbox=x='+(530+i*36)+':y=32:w=32:h=64:c=white:t=fill',
              'scale=3840:2160:flags=neighbor',
            ] : []),
          ].join(','),
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-g',
          '60',
          '-sc_threshold',
          '0',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          join(dist, 'motion' + i + '.mp4'),
        ]);
        if (uhdTiles) {
          const {stdout} = await exec('ffprobe',['-v','error','-select_streams','v:0','-show_entries',
            'stream=codec_name,profile,width,height,pix_fmt,avg_frame_rate,nb_frames','-of','json',join(dist,'motion'+i+'.mp4')]);
          const source = JSON.parse(stdout).streams[0];
          if (source.width!==3840 || source.height!==2160 || Number(source.nb_frames)!==480)
            throw Error('Unexpected 4K fixture');
          tileSources.push(source);
        }
      }
      if (endurance)
        await exec(ffmpeg, [
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=110:sample_rate=48000:d='+(longEndurance?1801:301),
          '-c:a',
          'aac',
          join(dist, 'bed.m4a'),
        ]);
    }
    if (codecs)
      for (const [name, fps, size] of [
        ['fps24', 24, '1920x1080'],
        ['fps25', 25, '1920x1080'],
        ['fps30', 30, '1920x1080'],
        ['vfr', 30, '1920x1080'],
        ['uhd', 30, '3840x2160'],
      ]) {
        if (profile && name !== 'uhd') continue;
        const file = join(dist, name + '.mp4');
        await exec(ffmpeg, [
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=c=blue:s=' + size + ':r=' + fps + ':d=2',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=660:sample_rate=48000:d=2',
          '-vf',
          [...digits, ...(name === 'vfr' ? ["select='not(eq(mod(n,5),2))'"] : [])].join(','),
          '-fps_mode',
          'vfr',
          '-c:v',
          'libx264',
          '-g',
          '120',
          '-sc_threshold',
          '0',
          '-pix_fmt',
          'yuv420p',
          '-preset',
          'veryfast',
          '-c:a',
          'aac',
          file,
        ]);
        const probe = await exec(process.env.FFPROBE_PATH || 'ffprobe', [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'frame=best_effort_timestamp_time',
          '-of',
          'json',
          file,
        ]);
        movies.push({
          name,
          fps,
          times: JSON.parse(probe.stdout).frames.map((f) => Number(f.best_effort_timestamp_time)),
        });
      }
    await build({
      entryPoints: ['scripts/desktop/webview.ts'],
      banner: {
        js:
          'window.profileTest=' +
          profile +
          ';window.uhdTiles=' + uhdTiles +
          ';window.filmstrip=' +
          filmstrip +
          ';window.fullGuides=' + fullGuides +
          ';window.guideFps=' + guideFps +
          ';window.sceneMaterial=' + !!sceneDir +
          ';window.overlappingGuides=' + overlappingGuides +
          ';window.guideVideos=' + guideVideos +
          ';window.guides=' + guides +
          ';window.seam=' +
          seam +
          ';window.endurance=' +
          endurance +
          ';window.longEndurance=' + longEndurance +
          ';window.mix=' +
          mix +
          ';window.movies=' +
          JSON.stringify(movies) +
          ';window.nativeTest=' +
          (process.argv.includes('--native') || nativeOverlap) +
          ';window.scrubTest=' + scrub +
          ';window.transportTest=' + (transport || scrub) +
          ';window.trimGesture=' + process.argv.includes('--trim-gesture') +
          ';window.audioEditTest=' + process.argv.includes('--audio-edits') +
          ';window.testAudioFallback=' + process.argv.includes('--mock-audio-fallback') +
          ';window.fineAudioProbe=' + process.argv.includes('--fine-audio-probe') +
          ';window.mockAudioTest=' + process.argv.includes('--mock-audio') +
          ';window.previewFullscreenTest=' + process.argv.includes('--preview-fullscreen') +
          ';window.expectNativeProxy=' + process.argv.includes('--expect-native-proxy') +
          ';window.editorTest=' +
          (material || process.argv.includes('--editor')) +
          ';window.material=' + material +
          ';',
      },
      bundle: true,
      jsx: 'automatic',
      define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
      outfile: join(dist, 'benchmark.js'),
    });
    await exec('codesign', ['--force', '--sign', '-', app]);
    const child = spawn(join(app, 'Contents/MacOS/mediakie'), ['--smoke-test', ...(endurance || fullGuides ? ['--endurance'] : [])], {
      cwd: dir,
      env: { ...process.env, MK_TILE_METRICS: filmstrip ? '1' : '0' },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let output = '';
    child.stdout.on('data', (b) => {
      output += b;
      console.log(String(b).slice(0, 90));
    });
    const rss = [];
    const resources = [];
    const resourceTimer = longEndurance && setInterval(async()=>{
      try {
        const [processes,gpu]=await Promise.all([exec('ps',['-axo','pid=,ppid=,rss=']),
          exec('ioreg',['-r','-d','1','-c','AGXAccelerator'])]);
        const rows=processes.stdout.trim().split('\n').map(line=>line.trim().split(/\s+/).map(Number));
        const descendants=new Set([child.pid]);
        let changed=true;
        while(changed){
          changed=false;
          for(const [pid,parent] of rows)if(descendants.has(parent)&&!descendants.has(pid)){descendants.add(pid);changed=true;}
        }
        const statistics=gpu.stdout.split('\n').find(line=>line.includes('\"PerformanceStatistics\"'));
        const field=name=>{
          const value=statistics?.match(new RegExp('\"'+name+'\"=(\\d+)'))?.[1];
          return value===undefined?null:Number(value);
        };
        resources.push({elapsedMs:Date.now()-resourceStart,appAndDescendantRssKiB:rows.filter(([pid])=>descendants.has(pid)).reduce((sum,row)=>sum+row[2],0),
          systemGpuInUseBytes:field('In use system memory'),systemGpuAllocatedBytes:field('Alloc system memory'),systemGpuUtilizationPercent:field('Device Utilization %')});
      } catch { /* Missing telemetry is represented by missing samples. */ }
    },15000);
    const resourceStart=Date.now();
    const memoryTimer =
      (endurance || fullGuides) &&
      setInterval(async () => {
        try {
          const { stdout } = await exec('ps', ['-p', String(child.pid), '-o', 'rss=']);
          if (Number(stdout) > 0) rss.push(Number(stdout));
        } catch {
          /* A process can exit during a sample. */
        }
      }, 5000);
    const { code, signal } = await new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));
    if (memoryTimer) clearInterval(memoryTimer);
    if (resourceTimer) clearInterval(resourceTimer);
    const report = output
      .split('\n')
      .filter((l) => l.startsWith('PART '))
      .map((l) => l.replace(/^PART [0-9]+ /, ''))
      .join('');
    if (code || !report) throw Error('Webview benchmark failed code=' + code + ' signal=' + signal);
    const data = JSON.parse(report);
    if (scrub) data.nativeFrames = await measureScrub(media, digits);
    if (guides && (process.argv.includes('--native') || nativeOverlap)) {
      const s = data.summary;
      if (!s.red || !s.blue || s.wrong || !s.visibleSamples) throw Error('Missing surface or incorrect guide frames');
      try {await measureDialogue(s, dist);}
      catch(error){data.offlineError=String(error);}
    }
    if (sceneDir) data.material = 'local still-derived motion, reference images, music and dialogue with diagnostic markers';
    if (uhdTiles) data.tileSources = tileSources;
    if (scrub || seam || guides || filmstrip || endurance) data.host = { os: [platform(), release(), arch()], cpu: cpus()[0]?.model, memory: totalmem() };
    if (endurance || fullGuides) data.hostRssKiBAt5sIntervals = rss;
    if (longEndurance) data.resourcesAt15sIntervals=resources;
    await writeFile(
      process.env.MK_REPORT ||
        (scrub ? 'docs/benchmarks/A5_REVERSE_SCRUB.json' : fullGuides ? `docs/benchmarks/A5_FULL_GUIDES${sceneDir?'_SCENE':''}${guideFps===30?'':'_'+guideFps}.json` : overlappingGuides ? (nativeOverlap?'docs/benchmarks/A5_OVERLAP_GUIDES.json':'docs/benchmarks/A5_OVERLAP_GUIDES_WEBVIEW.json') : transport ? 'docs/benchmarks/A5_TRANSPORT.json' : guides ? (process.argv.includes('--native') ? 'docs/benchmarks/A5_NATIVE_GUIDES.json' : 'docs/benchmarks/A5_GUIDES.json') : seam ? 'docs/benchmarks/A5_SEAM.json' : material ? 'docs/benchmarks/A5_MATERIAL.json' : profile
          ? codecs
            ? 'docs/benchmarks/A5_SEEK_PROFILE.json'
            : 'docs/benchmarks/A5_PLAY_PROFILE.json'
          : filmstrip
            ? (uhdTiles ? 'docs/benchmarks/A5_FILMSTRIP_4K.json' : 'docs/benchmarks/A5_FILMSTRIP.json')
            : endurance
              ? (longEndurance?'docs/benchmarks/A5_ENDURANCE_30.json':'docs/benchmarks/A5_ENDURANCE.json')
              : mix
                ? 'docs/benchmarks/A5_MIX.json'
                : codecs
                  ? 'docs/benchmarks/A5_CODECS.json'
                  : process.argv.includes('--editor')
                    ? 'docs/benchmarks/A5_EDITOR.json'
                    : process.argv.includes('--native')
                      ? 'docs/benchmarks/A5_AV.json'
                      : 'docs/benchmarks/A5_WEBVIEW.json'),
      JSON.stringify(data, null, 2) + '\n',
    );
    console.log(data.summary);
    if (data.offlineError) throw Error(data.offlineError);
    if (overlappingGuides) {
      if (!data.summary.overlapObservations || !data.summary.overlap?.n || data.summary.frameErrors?.length ||
          (guideVideos===3 && !data.summary.third?.n) ||
          (nativeOverlap && (data.summary.motion.n < 9*guideFps || data.summary.overlap.n < 4.8*guideFps ||
            data.summary.visibleSamples < 9*guideFps || (guideVideos===3 && data.summary.third.n < 1.9*guideFps))))
        throw Error('No advancing simultaneous video guides');
      if (['motion','overlap','third','voice','bed'].some(label=>data.summary[label]?.overOneFrame) ||
          (nativeOverlap && [data.summary.offlineVoice,data.summary.offlineOverlap,...(guideVideos===3?[data.summary.offlineThird]:[])].some(cue=>!cue || Object.values(cue).some(error=>Math.abs(error)>1000/guideFps))))
        throw Error('Overlapping guide drift exceeds one timeline frame');
    }
    if (scrub && (data.summary.runs?.length !== 5 || !data.summary.resumed ||
        data.summary.changes || data.summary.previewJobs || !data.nativeFrames?.uhd))
      throw Error('Incomplete reverse scrub checks');
    if (transport && (!data.explicitSeekHeld || data.summary.warmPlay.p95>100 || data.summary.warmPause.p95>100))
      throw Error('Warm Play/Pause exceeds target or explicit seek failed');
    if (fullGuides) {
      const s = data.summary;
      if (s.stoppedAt !== 300 || s.motion.overOneFrame || s.unloaded ||
          s.transitions.some(({t},i) => Math.abs(t-[0,30,120,240][i]) > 1/guideFps + 1e-8) ||
          (!sceneDir && Math.max(Math.abs(s.offlineVoice.startErrorMs),Math.abs(s.offlineVoice.endErrorMs)) > 1000/guideFps))
        throw Error('Guide timing, still loading or automatic stop outside tolerance');
    }
    if (uhdTiles && (data.summary.coldFirstObserved?.n !== 20 || data.summary.warmFirstObserved?.n !== 20 || data.summary.warmMountToDecode?.n < 20 || !data.summary.warmMountToDecode ||
        data.sourceMismatches !== 0 || tileSources.length !== 4))
      throw Error('Missing 4K tile observations');
    if (
      filmstrip &&
      (data.mismatches || data.sourceMismatches || data.labels < 40 || data.summary.warmAll?.n !== 20 || data.counters.final.errors)
    )
      throw Error('Incorrect filmstrip');
    if (
      endurance &&
      (data.summary.seeks !== 200 ||
        data.summary.wrongFrame ||
        data.summary.endTime < (longEndurance?1799.99:299.99) ||
        data.summary.observedFrames < 1)
    )
      throw Error('Endurance check incomplete or incorrect frame');
    if (longEndurance && (data.summary.reversals || data.summary.overOneFrame || resources.length<100 ||
        resources.at(-1).elapsedMs-resources[0].elapsedMs<1740000 || !resources.some(row=>row.systemGpuInUseBytes!==null)))
      throw Error('30 minute endurance drift or resource observations outside target');
    if (mix) {
      const counts = { affine:7, lower:6, lowerFade:7, lowerCrop:7, opacity: 7, transform: 3, 'speed-gap': 8, crossfade: 6, wipe: 6, fadeblack: 7, color: 3 };
      for (const [name, n] of Object.entries(counts)) {
        const row = data.summary[name];
        // Compare like-for-like AVFoundation output, retaining the WebKit center and edge checks.
        if (row?.n !== n || row.wrongTime !== 0 || !(row.maxNativeMean <= 8 && row.maxNativeOutside <= 23 &&
          row.maxChannelError <= 16 && row.maxOutside <= 23))
          throw Error('Mixed output differs from FFmpeg: ' + name);
        if (row.maxMean > 8) {
          const message = 'WebKit color difference above 8/255: ' + name + ' ' + row.maxMean;
          if (process.argv.includes('--strict-webkit')) throw Error(message);
          console.warn(message);
        }
      }
    }
    if (codecs && Object.values(data.summary).some((row) => row.misses || row.incorrectPixels || row.n !== 40))
      throw Error('Unexpected frame label or timestamp');
  } else {
    const env = {
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      TMPDIR: dir,
      TMP: dir,
      TEMP: dir,
      PATH: process.env.PATH,
      HOME: dir,
      FFMPEG_PATH: ffmpeg,
    };
    server = spawn(process.execPath, [resolve('dist/server.cjs')], {
      cwd: dir,
      env,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await new Promise((ok, fail) => {
      const timeout = setTimeout(() => fail(Error('startup timeout')), 10000);
      server.stdout.on('data', (chunk) => {
        if (String(chunk).includes('Server running on ' + base)) {
          clearTimeout(timeout);
          ok();
        }
      });
      server.once('exit', () => fail(Error('server exit')));
    });
    const { project } = await json('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Benchmark' }),
    });
    const api = '/api/projects/' + project.id;
    const { revision } = await json(api + '/production');
    const library = await json(api + '/assets/import', {
      method: 'POST',
      headers: { 'Content-Type': 'video/mp4', 'X-File-Name': 'fixture.mp4', 'X-Library-Revision': String(revision) },
      body: await readFile(media),
    });
    const css = (await readdir('dist/assets'))
      .filter((s) => s.endsWith('.css'))
      .map((s) => '<link rel="stylesheet" href="/assets/' + s + '">')
      .join('');
    await build({
      entryPoints: ['scripts/desktop/measure.tsx'],
      ...browserFixtureImports,
      bundle: true,
      jsx: 'automatic',
      define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
      outfile: join(dir, 'dist/measure.js'),
    });
    await writeFile(
      join(dir, 'dist/measure.html'),
      '<!doctype html><meta charset="utf-8">' +
        css +
        '<div id="root" style="height:95vh"></div><script>window.fixture=' +
        JSON.stringify({
          direct: process.argv.includes('--direct'),
          projectId: project.id,
          revision: library.revision,
          assets: library.assets,
          repeats: Number(process.env.MK_RUNS || 20),
        }) +
        '</script><script src="measure.js"></script>',
    );
    const profile = join(dir, 'chrome');
    chrome = spawn(
      browser,
      [
        '--headless',
        '--no-first-run',
        '--disable-background-networking',
        '--autoplay-policy=no-user-gesture-required',
        '--window-size=1440,900',
        '--user-data-dir=' + profile,
        '--remote-debugging-port=0',
        'about:blank',
      ],
      { stdio: 'ignore' },
    );
    let debug;
    for (let i = 0; i < 100 && !debug; i++) {
      debug = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0];
      if (!debug) await sleep(100);
    }
    if (!debug) throw Error('Chrome startup failed');
    const target = await (
      await fetch('http://127.0.0.1:' + debug + '/json/new?' + encodeURIComponent(base + '/measure.html'), {
        method: 'PUT',
      })
    ).json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => socket.addEventListener('open', r, { once: true }));
    let id = 0;
    async function read() {
      const msgId = ++id;
      return new Promise((ok, fail) => {
        const timeout = setTimeout(() => fail(Error('Chrome read timeout')), 15000);
        const receive = (e) => {
          const msg = JSON.parse(e.data);
          if (msg.id !== msgId) return;
          clearTimeout(timeout);
          socket.removeEventListener('message', receive);
          ok(msg.result?.result?.value);
        };
        socket.addEventListener('message', receive);
        socket.send(
          JSON.stringify({
            id: msgId,
            method: 'Runtime.evaluate',
            params: { expression: 'window.metrics', returnByValue: true },
          }),
        );
      });
    }
    let last = '';
    for (let i = 0; i < 1800; i++) {
      const m = await read();
      if (m?.error) throw Error(m.error);
      if (m?.step && m.step !== last) {
        last = m.step;
        console.log(last);
      }
      if (m?.done) {
        const data = {
          os: [platform(), release(), arch()],
          cpu: cpus()[0]?.model,
          memory: totalmem(),
          node: process.version,
          ffmpeg: (await exec(ffmpeg, ['-version'])).stdout.split('\n')[0],
          baseCommit: (await exec('git', ['rev-parse', '--short', 'HEAD'])).stdout.trim(),
          ...m,
        };
        await writeFile(
          process.env.MK_REPORT ||
            (process.argv.includes('--direct') ? 'docs/benchmarks/A5_DIRECT.json' : 'docs/benchmarks/A5_RERUN.json'),
          JSON.stringify(data, null, 2) + '\n',
        );
        console.log(m.summary);
        break;
      }
      if (i === 1799) throw Error('benchmark timeout');
      await sleep(500);
    }
  }
} finally {
  socket?.close();
  await stop(chrome);
  await stop(server);
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
}
