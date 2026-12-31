import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { emptyStudio, type ProductionAsset } from '../src/models/assets';
import {
  cameraPoints,
  cameraNote,
  putCameraKey,
  moveCameraKey,
  deleteCameraKey,
  setCameraMode,
  retimeCameraShot,
  type CameraShot,
  makeCameraScene,
  arrangeShots,
  removePrimitive,
  startAt,
  timelineAt,
  validateCameraScene,
  validateWorkshop,
  guideDimensions,
  shotSeconds,
  solveEnd,
  MAX_CAMERA_SHOTS,
  type CameraScene,
  type CameraFormat,
} from '../src/models/cameraLab';
import {
  applyCameraMove,
  cameraChannels,
  channelLocked,
  editCameraChannel,
  moveNames,
  type CameraChannel,
} from '../src/models/cameraMotion';
import { cameraAt, setCamera, bake, readSceneFile, focusPoint } from '../src/components/workshop/camera';
import { SUPPORTED_FPS, frameToAudioSample } from '../src/models/timebase';
import { appendAnimatic, type ShotMedia } from '../src/models/workshopAnimatic';
import { sequenceLayout } from '../src/models/sequence';
import { referenceBundles } from '../src/models/referenceBundles';
import { switchSequence } from '../src/models/namedSequences';
import { resolveHybridPlaybackFrame } from '../src/models/shootingPhaseC';

const initial = emptyStudio();
const format: CameraFormat = { fps: 24, ratio: '16:9', resolution: '1080p' };
const close = (actual: number, expected: number, epsilon = 1e-7) =>
  assert.ok(Math.abs(actual - expected) < epsilon, actual + ' != ' + expected);
const blank = makeCameraScene(format);
const lens = makeCameraScene(format, 'camera');
const cart = makeCameraScene(format, 'story');
for (const s of [blank, lens, cart]) validateCameraScene(s);
assert.throws(() => arrangeShots(blank, 0, 'remove'));
const extra = arrangeShots(lens, 2, 'add');
assert.equal(lens.shots.length, 3);
assert.equal(extra.frame, 216);
assert.equal(extra.scene.shots.length, 4);
assert.equal(extra.scene.shots[3].start.d, 8);
assert.deepEqual(extra.scene.shots[3].start, solveEnd(lens.shots[2]));
const copy = arrangeShots(extra.scene, 1, 'duplicate');
assert.deepEqual(copy.scene.shots[2].start, copy.scene.shots[1].start);
assert.notEqual(copy.scene.shots[2].id, copy.scene.shots[1].id);
copy.scene.shots[2].start.mm = 85;
assert.equal(copy.scene.shots[1].start.mm, 35);
const ordered = arrangeShots(copy.scene, 2, 0);
assert.equal(ordered.frame, 0);
assert.equal(ordered.scene.shots[0].start.mm, 85);
assert.deepEqual(arrangeShots(ordered.scene, 0, 'remove').scene, extra.scene);
const large = structuredClone(blank);
for (let i = 1; i < MAX_CAMERA_SHOTS; i++) large.shots.push({ ...blank.shots[0], id: 'shot-' + i });
validateCameraScene(large);
assert.throws(() => arrangeShots(large, 1, 'add'));
assert.equal(timelineAt(large, startAt(large) - 1).i, MAX_CAMERA_SHOTS - 1);
assert.throws(() => validateCameraScene({ ...blank, shots: [...blank.shots, ...blank.shots] }));
assert.throws(() =>
  validateCameraScene({ ...blank, glbUrl: 'https://example.invalid/model.glb', glbDims: [1, 1, 1] }),
);
assert.throws(() => validateWorkshop({ version: 1, scenes: [blank], activeId: 'missing' }));
assert.throws(() => validateWorkshop({ version: 1, scenes: [blank, blank], activeId: blank.id }));
for (const n of [0, 1, NaN, Infinity, 3.2, 1441])
  assert.throws(() => validateCameraScene({ ...blank, shots: [{ ...blank.shots[0], frameCount: n }] }));

const [zoom, dolly, comp] = lens.shots;
close(cameraAt(lens, zoom, 0).d, cameraAt(lens, zoom, 1).d);
close(cameraAt(lens, dolly, 0).focal, cameraAt(lens, dolly, 1).focal);
for (const t of [0, 0.3, 0.5, 1]) close(cameraAt(lens, comp, t).frameWidth, (4 * 36) / 35);
for (const ratio of ['9:16', '16:9', '1:1', '239:100', '64:9'] as const) {
  const s = makeCameraScene({ ...format, ratio });
  const { width, height } = guideDimensions(s);
  assert.equal((width % 2) + (height % 2), 0);
  assert.ok(Math.max(width, height) <= 1280);
  const camera = new PerspectiveCamera();
  const pose = cameraAt(s, s.shots[0], 0.35);
  setCamera(camera, pose);
  close(camera.getFocalLength(), pose.focal);
  close(camera.getFilmWidth(), pose.gate);
  close(camera.getEffectiveFOV(), pose.vfov);
}
const portable = bake(cart);
assert.equal(portable.cuts[1].inFrame, 72);
assert.equal(portable.cuts[1].samples.length, 60);
assert.equal(portable.cuts[2].outFrame, 216);
const v2 = JSON.parse(JSON.stringify(portable));
const loaded = readSceneFile(JSON.parse(JSON.stringify(portable)));
assert.deepEqual({ ...loaded, id: cart.id }, cart);
const old = readSceneFile({
  format: portable.format,
  version: 1,
  scene: { ...cart, shots: cart.shots.map((k) => ({ ...k, duration: shotSeconds(cart, k) })) },
});
assert.equal(startAt(old), 216);
const malicious = readSceneFile({
  ...portable,
  scene: { ...portable.scene, glbUrl: 'https://example.invalid/' },
});
assert.equal(malicious.glbUrl, undefined);
for (const k of cart.shots) k.subject = 'moving';
for (let n = 0; n < startAt(cart); n++) {
  const cut = timelineAt(cart, n);
  const pose = cameraAt(cart, cut.k, cut.t);
  close(pose.target[0], -3 + (n * 6) / 215);
  if (n === cut.first) assert.equal(cut.t, 0);
  if (n === cut.last) assert.equal(cut.t, 1);
}
const tracked = structuredClone(cart);
tracked.shots[1].targetIndex = 3;
validateCameraScene(tracked);
const targetBefore = cameraAt(tracked, tracked.shots[1], 0.45).target;
const removed = removePrimitive(tracked, 1);
assert.equal(removed.shots[1].targetIndex, 2);
assert.deepEqual(cameraAt(removed, removed.shots[1], 0.45).target, targetBefore);
assert.equal(removePrimitive(removed, 2).shots[1].subject, 'prop');
tracked.shots[1].targetIndex = 999;
assert.throws(() => validateCameraScene(tracked));

// The moving rig and the framed subject can be different objects. Removing
// either must not silently retarget the other at the next object in the array.
const framed = makeCameraScene(format, 'story');
Object.assign(framed.extras[3], { id: 'hero', name: 'Lead' });
framed.shots[0].aimLock = { subject: 'moving', targetId: 'hero', anchor: 'right' };
framed.shots[1].targetIndex = 1;
framed.shots[1].aimLock = { subject: 'moving', targetId: 'hero', targetIndex: 3, anchor: 'left' };
framed.shots[2].aimLock = { subject: 'moving', targetIndex: 1, anchor: 'center' };
validateCameraScene(framed);
const shifted = removePrimitive(framed, 0);
validateCameraScene(shifted);
assert.equal(shifted.shots[1].targetIndex, 0);
assert.equal(shifted.shots[1].aimLock.targetIndex, 2);
assert.equal(shifted.shots[2].aimLock.targetIndex, 0);
assert.equal(framed.shots[1].aimLock.targetIndex, 3);
assert.match(cameraNote(shifted, shifted.shots[0]), /aim locked on Lead · screen right/);
const withoutRig = removePrimitive(shifted, 0);
validateCameraScene(withoutRig);
assert.equal(withoutRig.shots[1].subject, 'prop');
assert.equal(withoutRig.shots[1].aimLock.targetIndex, 1);
assert.equal(withoutRig.shots[2].aimLock, undefined);
const withoutSubject = removePrimitive(shifted, 2);
validateCameraScene(withoutSubject);
assert.equal(withoutSubject.shots[1].targetIndex, 0);
assert.equal(withoutSubject.shots[1].aimLock, undefined);
assert.equal(withoutSubject.shots[0].aimLock, undefined);
assert.deepEqual(withoutSubject.shots[2].aimLock, shifted.shots[2].aimLock);
for (const action of ['duplicate', 'add'] as const) {
  const newShot = arrangeShots(framed, 1, action).scene.shots[2];
  assert.deepEqual(newShot.aimLock, framed.shots[1].aimLock);
  assert.notEqual(newShot.aimLock, framed.shots[1].aimLock);
}
assert.equal(arrangeShots(framed, 1, 0).scene.shots[0].aimLock.anchor, 'left');
assert.equal(retimeCameraShot(framed.shots[1], 150).aimLock.targetId, 'hero');
for (const bad of [
  null, {}, { subject: 'unknown', anchor: 'center' }, { subject: 'prop', anchor: 'middle' },
  { subject: 'actor', anchor: 'left', targetIndex: 0 }, { subject: 'moving', anchor: 'right' },
  { subject: 'moving', anchor: 'left', targetId: 'missing' },
  { subject: 'moving', anchor: 'left', targetId: 'hero', targetIndex: 2 },
  { subject: 'moving', anchor: 'center', targetIndex: -1 },
]) {
  assert.throws(() => validateCameraScene({ ...framed, shots: [{ ...framed.shots[0], aimLock: bad as any }] }));
}
assert.throws(() => validateCameraScene({
  ...blank, shots: [{ ...blank.shots[0], aimLock: { subject: 'sign', anchor: 'center' } }],
}));

function mediaFor(s: CameraScene, prefix = ''): ShotMedia[] {
  return s.shots.map((k) => {
    const asset = (label: string, video = false): ProductionAsset => {
      const id = prefix + label + '-' + k.id;
      return {
        id,
        source: 'imported',
        url: '/library/' + id + (video ? '.mp4' : '.jpg'),
        name: id,
        kind: video ? 'video' : 'image',
        role: video ? 'video' : 'storyboard',
        createdAt: '2026-01-01T00:00:00Z',
        tags: [],
        metadata: video ? { duration: shotSeconds(s, k), fps: s.fps } : {},
      };
    };
    return { shotId: k.id, clip: asset('v', true), start: asset('start'), end: asset('end') };
  });
}
const framedCut = appendAnimatic(initial, [], framed, 'guide', mediaFor(framed), 'framed').studio.sequence;
const framedRender = framedCut.animatic.renders[0];
assert.deepEqual(framedRender.scene.shots[1].aimLock, framed.shots[1].aimLock);
assert.notEqual(framedRender.scene.shots[1].aimLock, framed.shots[1].aimLock);
assert.match(framedRender.guides[1].camera, /aim locked on Lead · screen left/);
console.log('Aim lock passed · rig independence, stable IDs, legacy indices, removal, cuts and guide snapshots.');
for (const fps of SUPPORTED_FPS) {
  // Both subjects must stay in frame throughout the sample, including the
  // reversal at the third key. Project their focus points with the actual lens.
  const sample = makeCameraScene({ ...format, fps }, 'motion');
  const shot = sample.shots[0];
  const camera = new PerspectiveCamera();
  validateCameraScene(sample);
  assert.equal(cameraPoints(shot).length, 4);
  for (let frame = 0; frame < shot.frameCount; frame++) {
    setCamera(camera, cameraAt(sample, shot, frame / (shot.frameCount - 1)));
    for (const point of ['actor', 'prop']) {
      const p = new Vector3(...focusPoint(sample, point)).project(camera);
      assert.ok(
        Math.abs(p.x) < 0.7 && Math.abs(p.y) < 0.8 && Math.abs(p.z) < 1,
        point + ' cropped at F' + frame,
      );
    }
  }
  let scene = makeCameraScene({ ...format, fps }, 'story');
  for (let n = 3; n < 19; n++) scene = arrangeShots(scene, n - 1, 'add').scene;
  scene.shots.forEach((k, i) => {
    k.frameCount = i === 0 ? 2 : 3 + ((i * i) % 100);
    k.action = 'ฉาก | ' + i;
  });
  scene.title = 'ทดสอบ ' + fps;
  const before = structuredClone(initial);
  const media = mediaFor(scene);
  assert.throws(() => appendAnimatic(initial, [], scene, 'guide', media.slice(1), 'missing'));
  const { studio, assets } = appendAnimatic(initial, [], scene, 'guide', media, 'first');
  assert.deepEqual(initial, before);
  const q = studio.sequence;
  assert.equal(q.session.script.slots.length, 19);
  assert.equal(q.shooting.durationFrames, startAt(scene));
  assert.equal(referenceBundles(q.shooting.tracks).length, 19);
  assert.equal(sequenceLayout(q.clips, fps).length, 0);
  assert.equal(q.overlays?.length??0,0);
  assert.deepEqual(q.shooting.tracks.map(t=>t.label),['Animatic']);
  assert.equal(q.shooting.tracks[0].regions.length,19);
  for (const [i, c] of q.shooting.tracks[0].regions.entries()) {
    const at = startAt(scene, i);
    assert.equal(c.inFrame, at);
    assert.equal(c.outFrame-c.inFrame, scene.shots[i].frameCount);
    assert.equal(c.kind,'media');
    assert.equal(c.usage,'reference');
    assert.equal(q.session.beats[i].from, frameToAudioSample(at, fps));
    assert.equal(q.session.beats[i].to, frameToAudioSample(at + scene.shots[i].frameCount, fps));
    const refs = q.shooting.tracks.map((t) => t.regions[i]);
    assert.ok(refs.every((r) => r.inFrame === at && r.refBundle.id === refs[0].refBundle.id));
    const preview = resolveHybridPlaybackFrame({
      sequence: q,
      assets,
      plan: q.shooting,
      mode: 'animatic',
      timeSec: at/fps,
    });
    assert.equal(preview.assetId, media[i].clip.id);
  }
  const v2 = appendAnimatic(studio, assets, scene, 'wire', mediaFor(scene, 'new-'), 'second');
  assert.equal(v2.studio.activeSequence.name, studio.activeSequence.name + ' (v2)');
  assert.deepEqual(switchSequence(v2.studio, 'first').sequence, q);
}
console.log(
  'Camera Lab passed · multi-shot editing, lens and gate, continuous action, round-trip, versioning, 19 cuts × 8 project rates, exact frame/sample ranges.',
);

// Multi-key shots must use the same sampled pose on the monitor and in the
// editable file. Test uneven timing, locks, motion directions and old files.
const anim = makeCameraScene(format);
const start = { ...anim.shots[0].start, orbit: 0, elevation: 0, pan: 0, tilt: 0, roll: 0 };
let arc: CameraShot = { ...anim.shots[0], frameCount: 41, start, end: { ...start }, smooth: 'linear' };
anim.shots = [arc];
const key = {
  ...start,
  mm: 85,
  pan: 12,
  tilt: 15,
  roll: 6,
  truck: 1,
  pedestal: 0.8,
  focus: 'manual' as const,
  focusM: 2,
};
arc = putCameraKey(arc, 10, key);
arc = putCameraKey(arc, 30, { ...start, mm: 44, pan: -5, tilt: -4, curve: 'hold' });
anim.shots = [arc];
validateCameraScene(anim);
const at = (n: number, k = arc) => cameraAt(anim, k, n / (k.frameCount - 1));
close(at(5).focal, 60);
close(at(15).pan, 7.75);
close(at(10).tilt, 15);
close(at(10).roll, 6);
close(at(10).focus, 2);
for (const name of Object.keys(cameraChannels) as CameraChannel[]) {
  const { min, max } = cameraChannels[name];
  assert.equal(editCameraChannel(arc, 10, name, NaN), arc);
  assert.equal(editCameraChannel(arc, 8, name, 100), arc);
  for (const [input, expected] of [
    [-1000, min],
    [1000, max],
  ]) {
    const edited = editCameraChannel(arc, 10, name, input);
    close(at(10, edited).key[name], expected);
    assert.deepEqual(edited.keys[1], arc.keys[1]);
    assert.deepEqual(edited.start, arc.start);
    assert.deepEqual(edited.end, arc.end);
    validateCameraScene({ ...anim, shots: [edited] });
  }
}
for (const [mode, fields] of [
  ['dolly', ['mm', 'orbit']],
  ['compensate', ['d', 'truck']],
  ['zoom', ['d', 'pedestal', 'elevation']],
] as const) {
  const linked = { ...arc, mode };
  for (const field of fields) {
    assert.ok(!channelLocked(linked, 0, field));
    assert.ok(channelLocked(linked, 30, field));
    assert.equal(editCameraChannel(linked, 30, field, 1), linked);
  }
}
close(at(10, editCameraChannel(arc, 10, 'tilt', -4.39)).tilt, -4.4);
close(at(10).at[0], at(0).at[0] + 1);
close(at(10).at[1], at(0).at[1] + 0.8);
close(at(35).pan, -5);
close(at(40).pan, 0);
close(at(5, putCameraKey(arc, 0, { ...start, curve: 'in' })).pan, 3);
close(at(5, putCameraKey(arc, 0, { ...start, curve: 'out' })).pan, 9);
close(at(5, putCameraKey(arc, 0, { ...start, curve: 'ease' })).pan, 6);
const smooth = putCameraKey(putCameraKey(arc, 0, { ...start, curve: 'smooth' }), 10, {
  ...key,
  mm: 40,
  curve: 'smooth',
});
for (let i = 0; i < 30; i++) assert.ok(at(i + 1, smooth).focal >= at(i, smooth).focal);
const velocity = (n: number) => at(n + 0.0001, smooth).focal - at(n, smooth).focal;
close(velocity(10), velocity(9.9999), 1e-8);
assert.ok(velocity(10) > 0);
const file = bake(anim);
assert.equal(file.version, 3);
assert.deepEqual(
  file.cuts[0].keys.map((p) => p.frame),
  [0, 10, 30, 40],
);
assert.deepEqual(readSceneFile(JSON.parse(JSON.stringify(file))).shots, anim.shots);
for (const p of file.cuts[0].samples) {
  const view = at(p.frame);
  close(view.focal, p.lensMm, 1e-6);
  close(view.focus, p.focusM, 1e-6);
  p.quaternion.forEach((v, i) => close(v, view.rot[i]));
  p.positionM.forEach((v, i) => close(v, view.at[i]));
}
assert.deepEqual(readSceneFile({ ...v2, version: 2 }).shots, loaded.shots);
for (const bad of [
  null,
  {},
  [{ frame: 0, key }],
  [{ frame: 40, key }],
  [{ frame: 1.2, key }],
  [
    { frame: 1, key },
    { frame: 1, key },
  ],
  [
    { frame: 22, key },
    { frame: 1, key },
  ],
  [{ frame: 1, key: { ...key, curve: 'unknown' } }],
  [{ frame: 1, key: { ...key, pedestal: Infinity } }],
  [{ frame: 1, key: { ...key, truck: -21 } }],
]) {
  assert.throws(() => validateCameraScene({ ...anim, shots: [{ ...arc, keys: bad as any }] }));
  assert.throws(() => readSceneFile({ ...file, scene: { ...anim, shots: [{ ...arc, keys: bad }] } }));
}
const moved = moveCameraKey(arc, 10, 23);
assert.equal(at(23, moved).focal, 85);
for (const to of [0, 23, 30, 40, 1.5, 5e9]) assert.equal(moveCameraKey(moved, 23, to), moved);
assert.deepEqual(
  retimeCameraShot(arc, 81).keys.map((p) => p.frame),
  [20, 60],
);
assert.deepEqual(
  cameraPoints(retimeCameraShot(arc, 2)).map((p) => p.frame),
  [0, 1, 2, 3],
);
assert.equal(deleteCameraKey(moved, 0), moved);
assert.equal(deleteCameraKey(deleteCameraKey(moved, 30), 23).keys, undefined);
assert.equal(arrangeShots(anim, 0, 'add').scene.shots[1].keys, undefined);
const duplicate = arrangeShots(anim, 0, 'duplicate').scene.shots[1];
assert.deepEqual(duplicate.keys, arc.keys);
assert.notEqual(duplicate.keys[0].key, arc.keys[0].key);
for (const mode of ['zoom', 'dolly', 'compensate'] as const) {
  const locked = setCameraMode(arc, mode);
  for (let i = 0; i <= 40; i++) {
    const view = at(i, locked);
    if (mode === 'zoom') close(view.d, start.d);
    if (mode === 'dolly') close(view.focal, start.mm);
    if (mode === 'compensate') close(view.frameWidth, at(0, locked).frameWidth);
    close(view.key.truck, 0);
    close(view.key.pedestal, 0);
  }
}
for (const move of Object.keys(moveNames) as (keyof typeof moveNames)[]) {
  const changed = applyCameraMove(arc, 5, at(5).key, move);
  validateCameraScene({ ...anim, shots: [changed] });
  assert.deepEqual(
    cameraPoints(changed).map((p) => p.frame),
    [0, 5, 10, 30, 40],
  );
  assert.deepEqual(changed.keys[2], arc.keys[1]);
  assert.deepEqual(changed.start, arc.start);
  assert.deepEqual(changed.end, arc.end);
  close(at(5, changed).focal, at(5).focal);
  assert.equal(applyCameraMove(arc, 40, at(40).key, move), arc);
}
const head = (move: keyof typeof moveNames) => at(10, applyCameraMove(arc, 0, start, move));
assert.ok(head('panLeft').forward[0] < 0 && head('panRight').forward[0] > 0);
assert.ok(head('tiltUp').forward[1] > 0 && head('tiltDown').forward[1] < 0);
assert.ok(head('left').at[0] < at(0).at[0] && head('right').at[0] > at(0).at[0]);
assert.ok(head('up').at[1] > at(0).at[1] && head('down').at[1] < at(0).at[1]);
close(head('dollyZoom').frameWidth, at(0).frameWidth);
const send = appendAnimatic(initial, [], anim, 'guide', mediaFor(anim), 'animated');
assert.match(send.studio.sequence.animatic.renders[0].guides[0].camera, /F10 85mm/);
assert.equal(send.studio.sequence.shooting.tracks.length,1);
console.log(
  'Camera animation passed · 21 move presets, six curves, boundaries, retime, per-frame bake & script handoff.',
);
