import assert from 'node:assert/strict';

export async function checkWorldUI({
  read,
  get,
  all,
  run,
  click,
  press,
  set,
  until,
  wait,
  box,
  size,
  snap,
  back,
  openCamera,
  mouse,
  canvas,
  picture,
  lang,
  fit,
  cmd,
}) {
  const panel = '.camera-lab .viewport',
    world = '.world-canvas';
  const control = (id) => '[data-world="' + id + '"]';
  const value = (key) => run(get(world) + '.dataset.' + key);
  const visible = async (yes) => until(get(world) + '.hidden===' + !yes);
  const xyz = () => run(all('[data-plan-value]') + '.map(el=>el.valueAsNumber)');
  const undo = () => click('.camera-lab .lab-head [aria-label=Undo]');
  const keyframes = () => run(all('.camera-lab [data-point]') + '.map(el=>Number(el.dataset.point))');
  const centre = async (selector, u = 0.5, v = 0.5) => {
    const { x, y, w, h } = await box(selector);
    return { x: x + w * u, y: y + h * v };
  };
  const grab = async (at, dx, dy, button = 'left', modifiers = 0) => {
    const m = button === 'middle' ? 4 : 1;
    await mouse('mousePressed', at, { button, buttons: m, clickCount: 1, modifiers });
    for (const t of [0.25, 0.55, 1]) {
      await mouse('mouseMoved', { x: at.x + dx * t, y: at.y + dy * t }, { button, buttons: m, modifiers });
      await wait(42);
    }
    await mouse(
      'mouseReleased',
      { x: at.x + dx, y: at.y + dy },
      { button, buttons: 0, clickCount: 1, modifiers },
    );
    await wait(210);
  };
  const tap = async (selector) => grab(await centre(selector), 0, 0);
  const side = (name) => '[data-side="' + name + '"][data-axis]';
  const orbitShot = () => run(get(world) + '.toDataURL("image/png").slice(-15000)');
  try {
    const original = await picture();
    await snap('camera-compass');
    const gateBox = await box(canvas);
    const cameraToggle = await centre(control('toggle'));
    await grab(await centre(control('zoom')), 0, -28);
    const magnified = await box(canvas);
    assert.ok(magnified.w > gateBox.w * 1.15);
    await grab(await centre(control('pan')), 24, -12);
    const movedReview = await box(canvas);
    assert.ok(
      Math.abs(movedReview.x - magnified.x - 24) < 1 && Math.abs(movedReview.y - magnified.y + 12) < 1,
    );
    await tap(control('reset-review'));
    assert.deepEqual(await box(canvas), gateBox);
    await grab(await centre(canvas), 0, -33, 'middle', 2);
    assert.ok((await box(canvas)).w > gateBox.w * 1.15);
    await grab(await centre(canvas), 10, 24, 'middle', 8);
    await press('Home', 'Home');
    await visible(false);
    assert.deepEqual(await box(canvas), gateBox);
    assert.equal(await picture(), original, 'Camera review tools should not edit the lens');
    await press('Digit0', '0');
    await visible(true);
    await wait(470);
    await snap('world-base');
    assert.deepEqual(await centre(control('toggle')), cameraToggle, 'Camera toggle moved between modes');
    await fit('.vp-strip');
    assert.equal(await value('ortho'), 'false');
    assert.equal(await picture(), original, 'Entering World changed shot pixels');
    const monitor = control('monitor');
    const initialInset = await box(monitor);
    await grab(await centre(monitor), 68, -29);
    const movedInset = await box(monitor);
    assert.ok(
      Math.abs(movedInset.x - initialInset.x - 68) < 1 && Math.abs(movedInset.y - initialInset.y + 29) < 1,
    );
    await mouse('mouseWheel', await centre(monitor), { deltaX: 0, deltaY: -91 });
    await wait(180);
    assert.ok((await box(monitor)).w > initialInset.w + 5, 'Inset did not resize');
    await mouse('mouseWheel', await centre(monitor), { deltaX: 0, deltaY: 91 });
    await wait(180);
    await grab(await centre(monitor), -105, 64);
    const placed = await box(monitor);
    await press('Numpad3', '3');
    assert.deepEqual(await box(monitor), placed, 'Explicit monitor placement should stay put');
    assert.equal(await picture(), original, 'Resizing the inset changed camera pixels');
    await tap(side('top'));
    assert.equal(await value('side'), 'top');
    await snap('world-top');
    const topBox = await box(world),
      camTop = await centre(control('move'));
    assert.ok(
      camTop.y >= topBox.y + 10 && camTop.y <= topBox.y + topBox.h - 10,
      'Top view cropped the camera',
    );
    await tap(side('top'));
    assert.equal(await value('side'), 'bottom');
    for (const [key, expected] of [
      [1, 'front'],
      [3, 'right'],
      [7, 'top'],
    ]) {
      await press('Numpad' + key, '' + key);
      assert.equal(await value('side'), expected);
      await press('Numpad' + key, '' + key, 2);
      assert.equal(await value('side'), { 1: 'back', 3: 'left', 7: 'bottom' }[key]);
    }
    await press('Numpad7', '7', 4);
    assert.equal(await value('side'), 'bottom');
    await press('Numpad9', '9');
    assert.equal(await value('side'), 'top');
    await press('Numpad5', '5');
    assert.equal(await value('ortho'), 'false');
    await grab(await centre('.world-compass'), 92, 110);
    await snap('world-orbit');
    const before = await orbitShot();
    await grab(await centre(world, 0.49, 0.5), 56, -28, 'middle');
    assert.notEqual(await orbitShot(), before);
    await grab(await centre(world, 0.49, 0.5), -44, 18, 'middle', 8);
    const pan = await orbitShot();
    await mouse('mouseWheel', await centre(world), { deltaX: 0, deltaY: -91 });
    await wait(160);
    assert.notEqual(await orbitShot(), pan);
    assert.equal(await picture(), original);
    await press('Numpad0', '0');
    await visible(false);
    await grab(await centre('.world-compass'), -55, -20);
    await visible(true);
    await tap(control('monitor'));
    await visible(false);
    assert.equal(await picture(), original);
    assert.ok(!(await read()).studio?.workshop, 'Navigation created project data');
    console.log('Passed six views, opposite, projection, orbit, MMB pan, zoom and clean camera pixels.');
    const plan = '.camera-lab aside .tabs button:nth-child(3)';
    const map = (who) => click('[data-plan-select="' + who + '"]');
    const seek = (f) => set('.camera-lab .scrub', f);
    const arrow = (name) => '[data-world-axis="' + name + '"]';
    const pull = async (selector, dx, dy) => {
      const p = await centre(selector);
      const hit = await run(
        'document.elementFromPoint(' + p.x + ',' + p.y + ')?.closest("button")?.outerHTML.slice(0,180)',
      );
      assert.ok(
        await run(
          '!!document.elementFromPoint(' + p.x + ',' + p.y + ')?.closest(' + JSON.stringify(selector) + ')',
        ),
        'Cannot grab ' + selector + ' · ' + hit,
      );
      await grab(p, dx, dy);
    };
    await press('Numpad1', '1');
    await click(plan);
    await seek(35);
    await map('camera');
    await click(control('fit'));
    await snap('world-front');
    const beforeCam = await xyz();
    const cancelAt = await centre(arrow('X'));
    await mouse('mousePressed', cancelAt, { button: 'left', buttons: 1, clickCount: 1 });
    await mouse('mouseMoved', { x: cancelAt.x + 28, y: cancelAt.y }, { button: 'left', buttons: 1 });
    await wait(95);
    assert.notDeepEqual(await xyz(), beforeCam);
    await press('Escape', 'Escape');
    await mouse('mouseReleased', cancelAt, { button: 'left', buttons: 0, clickCount: 1 });
    assert.deepEqual(await xyz(), beforeCam, 'Escape should revert an in-flight move');
    const framePixels = await picture();
    assert.deepEqual(await keyframes(), [0, 71]);
    await pull(arrow('X'), 30, -10);
    const moved = await xyz();
    assert.ok(moved[0] > beforeCam[0] + 0.04);
    assert.deepEqual(moved.slice(1), beforeCam.slice(1));
    assert.deepEqual(await keyframes(), [0, 35, 71]);
    assert.notEqual(await picture(), framePixels);
    await undo();
    assert.deepEqual(await keyframes(), [0, 71]);
    assert.deepEqual(await xyz(), beforeCam);
    const hub = await centre(control('move')),
      xTip = await centre(arrow('X'));
    const shaft = { x: (hub.x + xTip.x) / 2, y: (hub.y + xTip.y) / 2 };
    await grab(shaft, 16, 0);
    assert.ok((await xyz())[0] > beforeCam[0] + 0.02, 'Dragging the shaft should move the camera');
    await undo();
    assert.deepEqual(await xyz(), beforeCam);
    await map('aim');
    const beforeAim = await xyz();
    await pull(arrow('Z'), 9, -12);
    const newAim = await xyz();
    assert.ok(newAim[2] > beforeAim[2] + 0.03);
    assert.deepEqual(newAim.slice(0, 2), beforeAim.slice(0, 2));
    await map('camera');
    assert.deepEqual(await xyz(), beforeCam);
    await undo();
    await set('.plan-select select', -2);
    await press('Numpad7', '7');
    await snap('world-actor');
    const m = await xyz();
    await tap(control('monitor'));
    await visible(false);
    assert.equal(
      await run(get('.plan-select select') + '.value'),
      '-2',
      'Returning via the inset lost the selected actor',
    );
    await press('Digit0', '0');
    await visible(true);
    await click('[data-axis-lock=Y]');
    assert.equal(await run(get(arrow('Y')) + '.disabled'), true);
    await pull(control('move'), 26, -19);
    const n = await xyz();
    assert.ok(n[0] > m[0] + 0.02);
    assert.deepEqual(n.slice(1), m.slice(1));
    assert.deepEqual(await keyframes(), [0, 71]);
    assert.deepEqual(await run(all('[data-plan-frame]') + '.map(el=>+el.dataset.planFrame)'), [0, 35]);
    await click('[data-axis-lock=Y]');
    await pull(arrow('Y'), 0.4, -16);
    const p = await xyz();
    assert.ok(p[1] > m[1] + 0.03);
    assert.equal(p[2], n[2]);
    await click(control('up'));
    const native = await xyz();
    assert.equal(native[0], p[0]);
    assert.equal(native[1], p[2]);
    assert.ok(Math.abs(native[2] + p[1]) < 0.011);
    await click(control('up'));
    assert.deepEqual(await xyz(), p);
    await undo();
    await undo();
    assert.deepEqual(await xyz(), m);
    assert.equal(await picture(), framePixels);
    console.log(
      'Passed camera, aim, actor and exact one-axis drags, shared Plan locks, both bases and undo.',
    );
    await press('Numpad1', '1');
    assert.ok(await run(get(control('align')) + '.disabled'));
    await press('Numpad5', '5');
    await grab(await centre(world), -37, 16, 'middle');
    await mouse('mouseMoved', await centre(control('align')));
    await until(get('.world-crop'));
    await snap('world-crop');
    const gate = await box('.world-crop');
    assert.ok(Math.abs(gate.w / gate.h - 16 / 9) < 0.003);
    assert.equal(await picture(), framePixels);
    await mouse('mouseMoved', await centre(world));
    await until('!' + get('.world-crop'));
    await press('Numpad0', '0', 3);
    await visible(false);
    assert.deepEqual(await keyframes(), [0, 35, 71]);
    assert.notEqual(await picture(), framePixels);
    await undo();
    assert.deepEqual(await keyframes(), [0, 71]);
    assert.equal(await picture(), framePixels);
    await click('.camera-lab .lab-head > button:not(.ic):not(.primary)');
    await click('[data-template=camera]');
    await until(get('.vp-shot select'));
    await click('.camera-lab nav button:nth-child(6)');
    await wait(430);
    await click(control('toggle'));
    await wait(370);
    await snap('world-cinema');
    await click(plan);
    await click(control('fit'));
    await snap('world-cinema-plan');
    await fit('.world-buttons,.vp-strip,.plan-axes,.plan-caption');
    for (const [w, h] of [
      [920, 730],
      [1080, 810],
      [1440, 900],
    ]) {
      await size(w, h);
      await snap('world-size-' + w);
      await fit('.vp-strip,.world-buttons,.plan-axes');
      const a = await box(panel),
        b = await box(control('fit'));
      assert.ok(b.y + b.h <= a.y + a.h + 1, 'Clipped navigation buttons');
    }
    console.log('Passed alignment on a middle frame, undo, Look, Plan, inset framing and compact widths.');
    await click('[data-vp=expand]');
    await click(control('fit'));
    await snap('world-expanded');
    const still = await picture();
    await click('[data-vp=clean]');
    await visible(false);
    assert.equal(await picture(), still);
    assert.equal(await run(get('.world-compass') + '===null'), true);
    await click('[data-vp=restore]');
    await visible(true);
    await click('[data-vp=expand]');
    await press('Digit0', '0');
    await visible(false);
    await grab(await centre(canvas), 18, 18, 'middle');
    await visible(true);
    assert.equal(await picture(), still);
    await press('Escape', 'Escape');
    await visible(false);
    await press('Numpad0', '0');
    await visible(true);
    await seek(0);
    await click('.camera-lab .transport button:nth-child(2)');
    await wait(480);
    const frame = await run('+' + get('.camera-lab .scrub') + '.value');
    assert.ok(frame > 1, 'No playback in world view');
    await click('.camera-lab .transport button:nth-child(2)');
    assert.notEqual(await picture(), still);
    await seek(0);
    assert.equal(await picture(), still);
    await run('localStorage.setItem("kie_theme","light")');
    await lang('th');
    await openCamera();
    await click('.camera-lab nav button:nth-child(6)');
    await click(control('toggle'));
    await click(plan);
    await wait(220);
    await snap('world-thai-light');
    assert.equal(await run('document.documentElement.dataset.theme'), 'light');
    assert.ok((await run(get('.world-name') + '.innerText')).includes('3D'));
    await fit('.world-buttons,.vp-strip,.plan-caption');
    await press('Numpad3', '3');
    const eye = await centre(control('move'));
    const screen = await box(monitor);
    assert.ok(
      eye.x < screen.x || eye.x > screen.x + screen.w || eye.y < screen.y || eye.y > screen.y + screen.h,
      'Automatic placement covered the camera control',
    );
    await snap('world-right-monitor');
    console.log(
      'Passed expanded and clean modes, MMB from the camera, playing in World and the Thai light theme.',
    );
  } catch (e) {
    await snap('world-failed');
    throw e;
  }
}
