import assert from 'node:assert/strict';

// Use actual pointer capture and a real WebGL canvas. A drag must move what the
// user sees, persist one change, and leave untouched axes and keyframes alone.
export async function checkPlanUI({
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
  drag,
  canvas,
  marker,
  picture,
  lang,
  fit,
}) {
  const map = '.camera-lab aside .tabs button:nth-child(3)';
  const seek = (f) => set('.camera-lab .scrub', f);
  const undo = () => click('.camera-lab .lab-head [aria-label=Undo]');
  const obj = (n = -2) => set('.plan-select select', n);
  const select = (which) => click('[data-plan-select=' + which + ']');
  const lock = (axis) => click('[data-axis-lock=' + axis + ']');
  const xyz = () => run(all('[data-plan-value]') + '.map(el=>el.valueAsNumber)');
  const frame = () => run('+' + get('.camera-lab .scrub') + '.value');
  const keys = () => run(all('[data-plan-frame]') + '.map(el=>+el.dataset.planFrame)');
  const cameraKeys = () => run(all('[data-point]') + '.map(el=>+el.dataset.point)');
  const scene = async () => {
    const work = (await read()).studio.workshop;
    return work.scenes.find((s) => s.id === work.activeId);
  };
  const centre = async (sel) => {
    const { x, y, w, h } = await box(sel);
    return { x: x + w / 2, y: y + h / 2 };
  };
  async function pull(sel, dx, dy) {
    const p = await centre(sel);
    const hit = await run(
      'document.elementFromPoint(' + p.x + ',' + p.y + ')?.closest("g.handle,button")?.outerHTML.slice(0,200)',
    );
    if (
      !(await run(
        'document.elementFromPoint(' + p.x + ',' + p.y + ')?.closest(' + JSON.stringify(sel) + ') !== null',
      ))
    ) {
      await snap('plan-hit');
      throw Error('Cannot grab ' + sel + ' at ' + JSON.stringify(p) + ' · ' + hit);
    }
    await mouse('mousePressed', p, { button: 'left', buttons: 1, clickCount: 1 });
    for (const t of [0.4, 0.75, 1]) {
      await mouse('mouseMoved', { x: p.x + dx * t, y: p.y + dy * t }, { button: 'left', buttons: 1 });
      await wait(45);
    }
    await mouse('mouseReleased', { x: p.x + dx, y: p.y + dy }, { button: 'left', buttons: 0, clickCount: 1 });
    await wait(140);
  }
  const actor = (plane) => '[data-plane=' + plane + '] [data-plan-index="-2"] rect';
  const stop = (plane, f) => '[data-plane=' + plane + '] [data-plan-stop="' + f + '"] rect';
  const near = (a, b, t = 0.016) => assert.ok(Math.abs(a - b) < t, a + ' differs from ' + b);
  const changed = (a, b) => assert.ok(Math.abs(a - b) > 0.08, a + ' did not move from ' + b);
  const imageChanged = async (before) => assert.ok((await picture()) !== before, 'Stage did not refresh');
  try {
    // Keep the original Y-up scene contract covered in addition to the
    // Z-up navigation tests.
    await click('[data-world=toggle]');
    if(await run(get('[data-world=up]')+'.textContent.includes("Z")'))await click('[data-world=up]');
    await click('[data-world=toggle]');
    await click(map);
    await until(get('[data-plane=side]') + '?.clientWidth>80');
    await snap('plan-initial');
    assert.equal(await frame(), 0);
    assert.deepEqual(await cameraKeys(), [0, 71]);
    await fit('.plan-desk,.plan-select,.plan-axes,.vp-strip');
    await obj();
    await click('.camera-lab aside .tabs button:nth-child(2)');
    await fit('.object-plan-picker');
    await click('[data-testid=object-motion]');
    assert.equal(await run(get('.plan-select select') + '.value'), '-2');
    const original = await xyz(),
      image = await picture();
    await lock('Z');
    await pull(actor('top'), -32, 13);
    const a = await xyz();
    changed(a[0], original[0]);
    near(a[1], original[1]);
    near(a[2], original[2]);
    assert.deepEqual(await keys(), [0]);
    await imageChanged(image);
    await seek(71);
    await pull(actor('top'), 60, -7);
    const b = await xyz();
    changed(a[0], b[0]);
    near(a[1], b[1]);
    near(a[2], b[2]);
    assert.deepEqual(await keys(), [0, 71]);
    await seek(0);
    assert.deepEqual(await xyz(), a);
    await seek(35);
    const m = await xyz();
    near(m[0], a[0] + ((b[0] - a[0]) * 35) / 71);
    await snap('plan-motion');
    await lock('Z');
    await lock('X');
    await pull(actor('front'), 12, -14);
    const raised = await xyz();
    near(m[0], raised[0]);
    changed(m[1], raised[1]);
    near(m[2], raised[2]);
    assert.deepEqual(await keys(), [0, 35, 71]);
    await undo();
    assert.deepEqual(await keys(), [0, 71], 'One drag must be one undo');
    assert.deepEqual(await xyz(), m);
    await lock('X');
    await lock('Y');
    await pull(actor('side'), -16, 9);
    const stepped = await xyz();
    near(m[0], stepped[0]);
    near(m[1], stepped[1]);
    changed(m[2], stepped[2]);
    await lock('Y');
    const rail = await box('.plan-key-track');
    await pull('[data-plan-frame="35"]', (rail.w * 8) / 71, 0);
    assert.deepEqual(await keys(), [0, 43, 71]);
    assert.equal(await frame(), 43);
    assert.deepEqual(await xyz(), stepped);
    await click('[data-plan-key=remove]');
    assert.deepEqual(await keys(), [0, 71]);
    await press('KeyK', 'k');
    assert.deepEqual(await keys(), [0, 43, 71]);
    await press('Delete', 'Delete');
    assert.deepEqual(await keys(), [0, 71]);
    await pull(stop('top', 0), -14, 0);
    assert.equal(await frame(), 0);
    changed((await xyz())[0], a[0]);
    await seek(71);
    assert.deepEqual(await xyz(), b);
    assert.deepEqual(await cameraKeys(), [0, 71]);
    console.log(
      'Passed three planes, XYZ locks, live Stage, interpolation, position keys, retime, shortcuts and undo.',
    );
    await seek(35);
    await select('camera');
    const cam = await xyz();
    await pull('[data-testid=plan-camera] circle', 17, -14);
    const translated = await xyz();
    changed(cam[0], translated[0]);
    near(cam[1], translated[1]);
    changed(cam[2], translated[2]);
    assert.deepEqual(await cameraKeys(), [0, 35, 71]);
    await select('aim');
    const aim = await xyz();
    const beforeAim = await picture();
    await pull('[data-testid=plan-aim-front] circle', 8, -9);
    const aimed = await xyz();
    changed(aim[0], aimed[0]);
    changed(aim[1], aimed[1]);
    near(aim[2], aimed[2]);
    await imageChanged(beforeAim);
    await select('camera');
    assert.deepEqual(await xyz(), translated, 'Moving aim changed the camera position');
    await set('[data-plan-lens]', 49);
    assert.deepEqual(await xyz(), translated);
    near(await run('+' + get('[data-plan-lens]') + '.value'), 49);
    await undo();
    near(await run('+' + get('[data-plan-lens]') + '.value'), 35);
    await snap('plan-camera-dark');
    await seek(0);
    await pull(stop('top', 35), -14, 12);
    assert.equal(await frame(), 35, 'Dragging a camera diamond should seek its frame');
    changed((await xyz())[0], translated[0]);
    near((await xyz())[1], translated[1]);
    await undo();
    await seek(35);
    assert.deepEqual(await xyz(), translated);
    await click('[data-expand=side]');
    const full = await box('[data-plane=side]');
    const grid = () => run('+' + get('[data-plane=side] pattern') + '.getAttribute("width")');
    const scale = await grid(),
      preview = await picture();
    await mouse('mouseWheel', { x: full.x + full.w / 2, y: full.y + full.h / 2 }, { deltaX: 0, deltaY: -150 });
    await wait(220);
    assert.ok((await grid()) > scale);
    await click('[data-plan-action=centre]');
    await snap('plan-side-large');
    await click('[data-plan-action=fit]');
    await click('[data-expand=side]');
    assert.ok((await box('[data-plane=side]')).w * 1.8 < full.w);
    assert.ok((await picture()) === preview, 'Plan navigation changed the lens or framing');
    await obj(-1);
    const p = await xyz();
    await lock('Y');
    await lock('X');
    await pull('[data-plane=top] [data-plan-index="-1"] rect', 12, 24);
    const q = await xyz();
    near(p[0], q[0]);
    near(p[1], q[1]);
    changed(p[2], q[2]);
    await lock('Y');
    await lock('X');
    assert.deepEqual(await keys(), [0, 35]);
    await wait(1100);
    const saved = await scene();
    assert.equal(saved.actorMotion.length, 2);
    assert.equal(saved.propMotion.length, 2);
    assert.equal(saved.shots[0].keys.length, 1);
    await back();
    await openCamera();
    await click(map);
    await obj(-1);
    await seek(35);
    assert.deepEqual(await xyz(), q);
    await obj();
    await seek(71);
    assert.deepEqual(await xyz(), b);
    await seek(35);
    await select('aim');
    assert.deepEqual(await xyz(), aimed);
    await press('Delete', 'Delete');
    assert.deepEqual(await cameraKeys(), [0, 71]);
    await undo();
    assert.deepEqual(await cameraKeys(), [0, 35, 71]);
    await seek(35);
    console.log('Passed camera, centre, prop, zoom, fit, persistence and reload.');
    await obj();
    await press('KeyL', 'l');
    const locked = () => run(get('[data-vp=aim]') + '.dataset.pinned==="true"');
    assert.ok(await locked());
    await click('[data-vp=plane]');
    assert.ok(await locked(), 'Hand tool alone should not release a lock');
    await drag(0.48, 0.48, 0.06, -0.05);
    assert.ok(!(await locked()), 'Free slide still locked');
    await undo();
    assert.ok(await locked());
    await press('Digit3', '3');
    await drag(0.48, 0.48, 0.05, 0);
    assert.ok(!(await locked()));
    await wait(1100);
    await run('localStorage.setItem("kie_theme","light")');
    await lang('th');
    await openCamera();
    await click(map);
    await obj();
    await seek(35);
    await until('document.documentElement.dataset.theme==="light"');
    assert.match(await run(get('.plan-caption') + '.innerText'), /ด้านบน/);
    await size(1440, 960);
    await snap('plan-th-light');
    for (const [w, h] of [
      [1280, 800],
      [1080, 740],
      [920, 720],
    ]) {
      await size(w, h);
      await snap('plan-th-' + w);
      await fit('.plan-desk,.plan-select,.plan-axes,.vp-strip,.plan-keys,.plan-caption');
      assert.ok((await box(canvas)).w > 180);
      assert.ok((await box('[data-plane=front]')).h > 70);
    }
    console.log('Passed free Hand and 3, lock undo, Thai light theme and compact widths.');
  } catch (err) {
    await snap('plan-failure');
    throw err;
  }
}
