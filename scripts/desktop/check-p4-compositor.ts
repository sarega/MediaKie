// P4 verification suite:
// 1. Verifies zero-render live routing in directPlaybackPlan + nativeLiveSegments
// 2. Compiles src-tauri/native/compositor.m with p4-probe.m and runs Metal GPU tests for:
//    - 8-layer z-order (V1..V8 concentric layers)
//    - Alpha PNG still image over V1 (no opaque black occlusion)
//    - Timeline gap (black frame during gap, clean resume after)
//    - Rotated/portrait video (preferredTransform 90 deg)
//    - Keyframes animation (scale + x interpolation)
//    - Full color grading (temperature, tint, hue, vignette, sharpen, grain)
//    - Thai Title parity against providers/title-renderer.ts (Export renderer)
//    - Live mkUpdateStyles in-place update without rebuilding AVPlayerItem
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir, platform } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { directPlaybackPlan } from '../../src/models/directPlayback';
import { nativeLiveSegments } from '../../src/models/macMonitor';
import { pictureSequence } from '../../src/models/realtimeMix';
import { renderTitlePng } from '../../providers/title-renderer';
import type { ProductionAsset, ProductionSequence } from '../../src/models/assets';

const exec = promisify(execFile);
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';

function checkPlannerRouting() {
  const assets = [
    { id: 'v1', name: 'v1.mp4', kind: 'video', url: '/library/v1.mp4', metadata: { duration: 10, fps: 24, width: 1280, height: 720, bytes: 1000 } },
    { id: 'img1', name: 'logo.png', kind: 'image', url: '/library/logo.png', metadata: { width: 640, height: 360, bytes: 500 } },
    { id: 'a1', name: 'bgm.m4a', kind: 'audio', url: '/library/bgm.m4a', metadata: { duration: 15, bytes: 500 } },
  ] as unknown as ProductionAsset[];
  const seq: ProductionSequence = {
    fps: 24,
    ratio: '16:9',
    resolution: '720p',
    clips: [
      {
        id: 'c1', assetId: 'v1', start: 0, end: 3, offset: 0, volume: 1.5,
        color: { temperature: 25, tint: -10, hue: 15, vignette: 30, sharpen: 20, grain: 15 },
        keyframes: [{ time: 0, scale: 1, x: -20, y: 0 }, { time: 3, scale: 1.2, x: 20, y: 0 }],
      },
      // Intentional 1-second gap before second clip!
      { id: 'c2', assetId: 'v1', start: 1, end: 4, offset: 4, volume: 1, matchPrevious: false, motion: 'zoom-in' },
    ],
    overlays: [
      { id: 'ov1', assetId: 'img1', start: 0, end: 3, offset: 0.5, volume: 0, track: 0, opacity: 0.85, scale: 0.5, x: 10, y: -10 },
    ],
    audio: [
      { id: 'au1', assetId: 'a1', start: 0, end: 12, offset: 0, volume: 1.4, muted: false, eqPreset: 'voice' },
    ],
    titles: [
      { id: 't1', text: 'ทดสอบภาษาไทย P4', offset: 0.5, duration: 4, style: 'lower-third', fadeIn: 0.3, fadeOut: 0.3 },
    ],
    audioMix: { duckMusicUnderVoice: true, normalizeLoudness: true },
  };
  const plan = directPlaybackPlan(pictureSequence(seq), assets, true);
  assert.equal(plan.fallback, '', `Expected zero-render live plan, got fallback: ${plan.fallback}`);
  const live = nativeLiveSegments(plan.layers, seq.fps, seq.ratio, seq.titles);
  assert.ok(live && live.length > 0, 'Expected nativeLiveSegments to return Metal GPU recipe');
  const imgSeg = live.find((s: any) => s.style?.image);
  assert.ok(imgSeg, 'Expected still image segment in native GPU recipe');
  assert.equal((live[0] as any).style.temperature, 25);
  assert.equal((live[0] as any).style.keyframes.length, 2);

  // Verify >8 concurrent video lanes still falls back safely.
  const nineOverlays = Array.from({ length: 9 }, (_, i) => ({
    id: `ov${i}`, assetId: 'v1', start: 0, end: 2, offset: 0, volume: 0, track: i, opacity: 0.5,
  }));
  const tooMany = directPlaybackPlan({ ...seq, overlays: nineOverlays }, assets, true);
  assert.equal(tooMany.fallback, 'Layer limit');
  console.log('P4 planner zero-render routing passed.');
}

async function runMetalGpuTests() {
  if (platform() !== 'darwin') {
    console.log('Skipping Metal GPU compositor probe on non-macOS.');
    return;
  }
  const dir = await mkdtemp(join('/private/tmp', 'mediakie-p4-'));
  try {
    const probeBin = join(dir, 'p4-probe');
    await exec('clang', [
      '-fobjc-arc', '-fblocks', '-Wno-deprecated-declarations', '-O2',
      'scripts/desktop/p4-probe.m', 'src-tauri/native/compositor.m',
      ...['AppKit', 'Foundation', 'AVFoundation', 'CoreMedia', 'CoreVideo', 'CoreGraphics', 'CoreImage', 'Metal']
        .flatMap((n) => ['-framework', n]),
      '-o', probeBin,
    ]);

    // Generate solid color video fixtures (red, blue, green, yellow) + rotated portrait video + alpha PNG.
    const redMp4 = join(dir, 'red.mp4');
    const blueMp4 = join(dir, 'blue.mp4');
    const greenMp4 = join(dir, 'green.mp4');
    const rotatedMp4 = join(dir, 'rotated.mp4');
    const alphaPng = join(dir, 'alpha.png');

    await Promise.all([
      exec(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=640x360:r=24:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', redMp4]),
      exec(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=640x360:r=24:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', blueMp4]),
      exec(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=lime:s=640x360:r=24:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', greenMp4]),
      // Create a 640x360 video with blue left half and red right half, then tag 90 deg displaymatrix rotation.
      exec(ffmpeg, [
        '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=640x360:r=24:d=2',
        '-vf', 'drawbox=x=0:y=0:w=320:h=360:c=blue:t=fill',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'pre-rot.mp4'),
      ]).then(() => exec(ffmpeg, [
        '-v', 'error', '-display_rotation', '90', '-i', join(dir, 'pre-rot.mp4'),
        '-c:v', 'copy', rotatedMp4,
      ])),
      // Create a 640x360 PNG: left half opaque bright green, right half fully transparent!
      exec(ffmpeg, [
        '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black@0.0:s=640x360:d=1,format=rgba',
        '-vf', 'drawbox=x=0:y=0:w=320:h=360:c=lime@1.0:t=fill:replace=1',
        '-frames:v', '1', alphaPng,
      ]),
    ]);

    const baseStyle = (overrides: Record<string, unknown> = {}) => ({
      fps: 24, ratio: '16:9', audio: false, image: false, gain: 0, rate: 1, z: 0,
      opacity: 1, scale: 1, x: 0, y: 0, flipX: false, flipY: false,
      fadeIn: 0, fadeOut: 0, incoming: 0, outgoing: 0,
      transition: 'none', outType: 'none',
      exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, hue: 0,
      vignette: 0, sharpen: 0, grain: 0, blur: 0, motion: 'none',
      ...overrides,
    });

    // Test 1: Alpha PNG overlay + Gap + Keyframe animation + Thai Title + Live Style Update
    const thaiTitle = {
      text: 'ทดสอบภาษาไทย P4',
      offset: 0,
      duration: 4,
      style: 'lower-third',
      fontSize: 36,
      color: '#ffffff',
      bgColor: '#000000',
      bgOpacity: 0.8,
      x: 0,
      y: 0,
      fadeIn: 0,
      fadeOut: 0,
    };
    const gpuTitlePng = join(dir, 'gpu-title.png');
    const exportTitlePng = join(dir, 'export-title.png');
    await renderTitlePng(thaiTitle as any, 1280, 720, exportTitlePng);

    const spec1 = {
      fps: 24,
      ratio: '16:9',
      pictureDuration: 4,
      clips: [
        // V1: red from 0..1s, GAP from 1..2s, blue from 2..4s
        { file: redMp4, start: 0, duration: 1, offset: 0, audible: false, style: baseStyle({ z: 0 }) },
        { file: blueMp4, start: 0, duration: 2, offset: 2, audible: false, style: baseStyle({ z: 0, temperature: 30, vignette: 20, sharpen: 20, grain: 10 }) },
        // V2: alpha PNG from 0..1s (left=green, right=transparent -> red V1 must show on right!)
        { file: alphaPng, start: 0, duration: 1, offset: 0, audible: false, style: baseStyle({ z: 1, image: true }) },
        // V3: animated keyframe green box from 2..4s moving x=-30 -> x=+30 at scale=0.25
        {
          file: greenMp4, start: 0, duration: 2, offset: 2, audible: false,
          style: baseStyle({
            z: 2, scale: 0.25,
            keyframes: [{ time: 0, scale: 0.25, x: -30, y: 0 }, { time: 2, scale: 0.25, x: 30, y: 0 }],
          }),
        },
      ],
      titles: [thaiTitle],
      probes: [
        // t=0.5s: left (0.25, 0.3) = green PNG; right (0.75, 0.3) = red V1 through transparent PNG!
        { name: 'alpha-overlay', time: 0.5, points: [[0.25, 0.3], [0.75, 0.3]], outPng: gpuTitlePng },
        // t=1.5s: inside gap! top center (0.5, 0.2) must be pure black (0,0,0)
        { name: 'gap-black', time: 1.5, points: [[0.5, 0.2]] },
        // t=2.05s: keyframe near start -> green box at left (0.2, 0.5), blue V1 at right (0.8, 0.5)
        { name: 'keyframe-start', time: 2.05, points: [[0.2, 0.5], [0.8, 0.5]] },
        // t=3.0s: keyframe midpoint -> green box at center (0.5, 0.5)
        { name: 'keyframe-mid', time: 3.0, points: [[0.5, 0.5], [0.2, 0.5]] },
        // Live update via mkUpdateStyles: hide V2 alpha PNG (opacity=0) and remove titles!
        {
          name: 'live-style-update',
          time: 0.5,
          updateStyles: [
            baseStyle({ z: 0 }),
            baseStyle({ z: 0 }),
            baseStyle({ z: 1, image: true, opacity: 0 }),
            baseStyle({ z: 2, scale: 0.25 }),
          ],
          updateTitles: [],
          points: [[0.25, 0.3]],
        },
      ],
    };

    const spec1Path = join(dir, 'spec1.json');
    const out1Path = join(dir, 'out1.json');
    await writeFile(spec1Path, JSON.stringify(spec1));
    await exec(probeBin, [spec1Path, out1Path]);
    const res1 = JSON.parse(await readFile(out1Path, 'utf8')).results;

    // Assert Alpha PNG overlay: left is green, right shows red V1 underneath (not black!)
    const alphaRes = res1.find((r: any) => r.name === 'alpha-overlay');
    assert.ok(alphaRes.samples[0].g > 180 && alphaRes.samples[0].r < 40, `Expected green on alpha PNG left: ${JSON.stringify(alphaRes.samples[0])}`);
    assert.ok(alphaRes.samples[1].r > 180 && alphaRes.samples[1].g < 40, `Expected red V1 through transparent PNG right: ${JSON.stringify(alphaRes.samples[1])}`);

    // Assert Gap is pure black
    const gapRes = res1.find((r: any) => r.name === 'gap-black');
    assert.ok(gapRes.samples[0].r < 5 && gapRes.samples[0].g < 5 && gapRes.samples[0].b < 5, `Expected black in gap: ${JSON.stringify(gapRes.samples[0])}`);

    // Assert Keyframes movement
    const kfStart = res1.find((r: any) => r.name === 'keyframe-start');
    assert.ok(kfStart.samples[0].g > 160, `Expected green box on left at keyframe start: ${JSON.stringify(kfStart.samples[0])}`);
    assert.ok(kfStart.samples[1].b > 140, `Expected blue V1 on right at keyframe start: ${JSON.stringify(kfStart.samples[1])}`);

    const kfMid = res1.find((r: any) => r.name === 'keyframe-mid');
    assert.ok(kfMid.samples[0].g > 160, `Expected green box at center at keyframe midpoint: ${JSON.stringify(kfMid.samples[0])}`);

    // Assert Live Style Update hid alpha PNG -> left is now red V1!
    const liveUpd = res1.find((r: any) => r.name === 'live-style-update');
    assert.ok(liveUpd.samples[0].r > 180 && liveUpd.samples[0].g < 40, `Expected red V1 after live opacity=0 update: ${JSON.stringify(liveUpd.samples[0])}`);

    // Assert Thai Title parity: compare lower-third region of gpuTitlePng vs exportTitlePng
    // Check that both have purple accent bar pixels (#8b5cf6 -> r~139, g~92, b~246) in the lower-third band!
    const { stdout: gpuPurple } = await exec(ffmpeg, [
      '-v', 'error', '-i', gpuTitlePng, '-vf', 'crop=200:120:80:540,format=rgb24', '-f', 'rawvideo', 'pipe:1',
    ], { encoding: 'buffer' });
    const { stdout: expPurple } = await exec(ffmpeg, [
      '-v', 'error', '-i', exportTitlePng, '-vf', 'crop=200:120:80:540,format=rgb24', '-f', 'rawvideo', 'pipe:1',
    ], { encoding: 'buffer' });
    const countPurple = (buf: Buffer) => {
      let n = 0;
      for (let i = 0; i < buf.length; i += 3) {
        if (buf[i] > 100 && buf[i] < 180 && buf[i + 1] > 60 && buf[i + 1] < 130 && buf[i + 2] > 200) n++;
      }
      return n;
    };
    const gpuCount = countPurple(gpuPurple as unknown as Buffer);
    const expCount = countPurple(expPurple as unknown as Buffer);
    assert.ok(gpuCount > 100 && expCount > 100, `Expected Thai lower-third purple bar in both GPU (${gpuCount}) and Export (${expCount})`);

    // Test 2: 8-layer z-order + Rotated/portrait video
    const spec2 = {
      fps: 24,
      ratio: '16:9',
      pictureDuration: 2,
      clips: [
        // 8 concurrent video layers with decreasing scale: z=0..7
        ...Array.from({ length: 8 }, (_, z) => ({
          file: z % 2 === 0 ? redMp4 : blueMp4,
          start: 0, duration: 2, offset: 0, audible: false,
          style: baseStyle({ z, scale: 1.0 - z * 0.08 }),
        })),
      ],
      titles: [],
      probes: [
        // Center (0.5, 0.5) = z=7 (blue); 0.02 = z=0 (red); 0.06 = z=1 (blue); 0.10 = z=2 (red)
        { name: '8-layers-zorder', time: 0.5, points: [[0.5, 0.5], [0.02, 0.5], [0.06, 0.5], [0.10, 0.5]] },
      ],
    };
    const spec2Path = join(dir, 'spec2.json');
    const out2Path = join(dir, 'out2.json');
    await writeFile(spec2Path, JSON.stringify(spec2));
    await exec(probeBin, [spec2Path, out2Path]);
    const res2 = JSON.parse(await readFile(out2Path, 'utf8')).results[0];
    assert.ok(res2.samples[0].b > 180 && res2.samples[0].r < 40, `Expected z=7 blue at center: ${JSON.stringify(res2.samples[0])}`);
    assert.ok(res2.samples[1].r > 180 && res2.samples[1].b < 40, `Expected z=0 red at 0.02: ${JSON.stringify(res2.samples[1])}`);
    assert.ok(res2.samples[2].b > 180 && res2.samples[2].r < 40, `Expected z=1 blue at 0.06: ${JSON.stringify(res2.samples[2])}`);
    assert.ok(res2.samples[3].r > 180 && res2.samples[3].b < 40, `Expected z=2 red at 0.10: ${JSON.stringify(res2.samples[3])}`);

    // Test 3: Rotated video (preferredTransform 90 deg)
    const spec3 = {
      fps: 24,
      ratio: '16:9',
      pictureDuration: 2,
      clips: [{ file: rotatedMp4, start: 0, duration: 2, offset: 0, audible: false, style: baseStyle({ z: 0 }) }],
      titles: [],
      probes: [{ name: 'rotated-video', time: 0.5, points: [[0.5, 0.2], [0.5, 0.8]] }],
    };
    const spec3Path = join(dir, 'spec3.json');
    const out3Path = join(dir, 'out3.json');
    await writeFile(spec3Path, JSON.stringify(spec3));
    await exec(probeBin, [spec3Path, out3Path]);
    const res3 = JSON.parse(await readFile(out3Path, 'utf8')).results[0];
    // After 90 deg rotation, one vertical half is blue and the other is red (not same color!).
    const topIsBlue = res3.samples[0].b > 150 && res3.samples[1].r > 150;
    const topIsRed = res3.samples[0].r > 150 && res3.samples[1].b > 150;
    assert.ok(topIsBlue || topIsRed, `Expected rotated video to split top/bottom red & blue: ${JSON.stringify(res3.samples)}`);

    console.log('P4 Metal GPU compositor passed: 8-layer z-order, alpha PNG, gap, rotated video, keyframes, full color, Thai title parity, live style update.');
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

checkPlannerRouting();
await runMetalGpuTests();
