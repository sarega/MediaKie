import assert from 'node:assert/strict';

// Start a separate three-shot set. Shot one initially points away from the actor.
// Exercise real pointer capture on the SVG, rather than dispatching a dblclick.
export async function checkCameraAimUI({
  read, get, all, run, click, press, set, until, wait, box, size, snap, back, openCamera,
  mouse, drag, canvas, marker, control, value,
}) {
  const side = '.camera-lab aside ';
  const toggle = get('[data-vp=aim],[data-vp=camera-control]');
  const lockLine = '[data-testid=plan-lock-line]';
  const handle = index => '.floor [data-plan-index="' + index + '"]';
  const tab = index => click(side + '.tabs button:nth-child(' + index + ')');
  const anchor = id => click(side + '[data-aim-anchor=' + id + ']');
  const undo = () => click('.camera-lab .lab-head [aria-label=Undo]');
  const seek = frame => set('.camera-lab .scrub', frame);
  const keys = () => run(all('.camera-lab [data-point]') + '.map(b=>+b.dataset.point)');
  const lock = async index => {
    assert.equal(await run(toggle + '.dataset.pinned'), String(index != null));
    if (index != null) assert.equal(await run(toggle + '.dataset.lockIndex'), String(index));
    if (await run('!!' + get('.camera-lab .floor'))) {
      assert.equal(!!await run('!!' + get(lockLine)), index != null);
      if (index != null) assert.equal(await run(get(handle(index)) + '.dataset.planLocked'), 'true');
    }
  };
  const select = async (index, clicks = 1) => {
    const rect = handle(index) + ' rect';
    await until(get(rect));
    const { x, y, w, h } = await box(rect);
    const at = { x: x + w / 2, y: y + h / 2 };
    assert.ok(await run('document.elementFromPoint(' + at.x + ',' + at.y + ')?.closest(' +
      JSON.stringify(handle(index)) + ') != null'), 'Plan hit target obstructed for ' + index);
    for (let clickCount = 1; clickCount <= clicks; clickCount++) {
      await mouse('mousePressed', at, { button:'left', buttons:1, clickCount });
      // Hand jitter must not move the object or insert a camera key.
      await mouse('mouseMoved', { x:at.x + 1, y:at.y + 1 }, { button:'left', buttons:1 });
      await mouse('mouseReleased', at, { button:'left', buttons:0, clickCount });
    }
    await wait(150);
    assert.equal(await run(get(handle(index)) + '.ariaPressed'), 'true');
  };
  const actorAt = async fraction => {
    await until('!' + get(marker) + '.hidden && ' + get(marker) + '.dataset.index==="-2"');
    const subject = await box(marker), image = await box(canvas);
    // The lock targets the actor's face. The surrounding body extends below it.
    const x = image.x + fraction * image.w, y = image.y + image.h / 2;
    assert.ok(subject.x <= x && x <= subject.x + subject.w && subject.y <= y && y <= subject.y + subject.h,
      'Actor outside camera anchor ' + JSON.stringify({ fraction, subject, image }));
    assert.ok(Math.abs(subject.x + subject.w / 2 - x) < .06 * image.w, 'Actor drifted from the chosen third');
    return subject;
  };

  await size(1440, 960);
  await click('.camera-lab .lab-head > button:not(.ic):not(.primary)');
  await click('[data-template=camera]');
  await until(get(canvas) + '?.dataset.setReady==="true" && ' + get(control('Pan')));
  await set(control('Camera rig'), 'manual');
  await set(control('Pan'), 170);
  await seek(24);
  await set(control('Camera target'), -2);
  await run(get(control('Shot name')) + '.focus()');
  await press('KeyC','c');
  await press('KeyL','l');
  await run('document.activeElement.blur()');
  await lock(null);
  assert.deepEqual(await keys(), [0,71], 'Typing in a field changed the shot');

  await tab(3);
  await select(-2);
  assert.ok(await run(get(marker) + '.hidden'), 'A single click must leave this actor offscreen');
  await snap('aim-offscreen');
  await press('KeyC','c');
  await actorAt(.5);
  assert.deepEqual(await keys(), [0,24,71]);
  await undo();
  assert.deepEqual(await keys(), [0,71]);
  await select(-2,2);
  await actorAt(.5);
  await lock(null);
  assert.deepEqual(await keys(), [0,24,71]);
  await snap('aim-plan');

  await press('KeyL','l');
  await lock(-2);
  await anchor('left');
  await actorAt(1/3);
  const cameraX = () => run('+' + get(lockLine) + '.getAttribute("x1")');
  const beforeDrag = await cameraX();
  await drag(.45,.58,.13,-.12);
  assert.ok(Math.abs(await cameraX() - beforeDrag) > 1, 'Dragging did not move the camera around its lock');
  await actorAt(1/3);
  await snap('aim-pinned');
  await seek(48);
  await actorAt(1/3);
  await seek(24);
  await anchor('center');
  await actorAt(.5);
  await anchor('right');
  const beforeUnlock = await actorAt(2/3);
  await press('KeyL','l');
  await lock(null);
  const afterUnlock = await actorAt(2/3);
  for (const p of ['x','y','w','h'])
    assert.ok(Math.abs(beforeUnlock[p] - afterUnlock[p]) < 2, 'Unlock jumped at ' + p);
  await undo();
  await lock(-2);
  await actorAt(2/3);

  for (const level of ['ground','high','overhead']) {
    await click(side + '[data-camera-height=' + level + ']');
    const height = Number(await value('Camera height'));
    assert.ok(level === 'ground' ? Math.abs(height - .1) < .02 : height >= (level === 'high' ? 4.4 : 6.5),
      level + ' height was ' + height);
    await actorAt(2/3);
    await snap('aim-' + level);
    if (level === 'high') {
      const b = await box('[data-testid=plan-camera] circle');
      const origin = {x:b.x+b.w/2,y:b.y+b.h/2};
      const to = {x:origin.x+23,y:origin.y-19};
      const before = await cameraX();
      await mouse('mousePressed', origin, { button:'left', buttons:1, clickCount:1 });
      await mouse('mouseMoved', to, { button:'left', buttons:1 });
      await mouse('mouseReleased', to, { button:'left', buttons:0, clickCount:1 });
      await wait(180);
      assert.ok(Math.abs(await cameraX() - before) > 1, 'Moving the green camera changed nothing');
      assert.equal(Number(await value('Camera height')), height, 'Top view drag should preserve height');
      await actorAt(2/3);
      await undo();
    }
    await undo();
  }

  await run(get(handle(-1)) + '.focus({preventScroll:true})');
  await press('Enter','Enter');
  await lock(-1);
  await select(-3,2);
  await lock(-3);
  await tab(2);
  await set(control('Set'),'empty');
  await lock(null);
  await undo();
  await lock(-3);
  await click('[data-testid=object-library]');
  await click(side + '.shape-set button');
  await click('[data-object-details] + details > summary');
  await set(control('Axis X'), -2.25);
  await click('[data-object-details] > summary');
  await click('[data-testid=track-object]');
  await lock(0);
  await undo();
  await lock(-3);
  await tab(3);
  await select(0,2);
  await lock(0);
  await select(-2,2);
  await lock(-2);
  await actorAt(2/3);
  await tab(1);
  assert.equal(await run(get(control('Pan')) + ' || ' + get(control('Tilt'))), null);
  await press('KeyF','f');
  await click('[data-vp=aim]');
  await click('.vp-pop [data-aim-anchor=left]');
  await press('Escape','Escape');
  await actorAt(1/3);
  await snap('aim-expanded');
  await press('KeyF','f');

  const save = '[aria-label="Save project"]';
  await click(save);
  await until('!' + get(save) + '.disabled && !' + get(save) + '.classList.contains("bg-violet-600")');
  const work = (await read()).studio.workshop;
  const scene = work.scenes.find(s => s.id === work.activeId);
  const [first,second] = scene.shots;
  assert.equal(first.subject, 'prop', 'Pointing the camera must preserve the orbit pivot');
  assert.equal(first.start.pan, 170);
  assert.equal(first.end.pan, 0);
  assert.deepEqual(first.keys.map(k => k.frame), [24]);
  assert.equal(first.aimLock.subject, 'actor');
  assert.equal(first.aimLock.anchor, 'left');
  assert.equal(second.aimLock, undefined);
  assert.equal(scene.ax, -1.04);
  assert.equal(scene.az, 1.94);
  assert.equal(scene.px, .97);
  assert.equal(scene.extras[0].x, -2.25);
  await back();
  await openCamera();
  await lock(-2);
  await tab(3);
  await select(-2);
  await actorAt(1/3);
  await set('.vp-shot select', '1');
  await lock(null);
  await select(-1);
  await anchor('right');
  await lock(-1);
  await set('.vp-shot select', '0');
  await lock(-2);
  assert.equal(await value('Camera target'), '-2', 'Cut should restore the pinned actor instead of the last prop');
  await anchor('center');
  await lock(-2);
  await set('.vp-shot select', '1');
  await lock(-1);
  assert.equal(await value('Camera target'), '-1', 'Shot two keeps its prop');
  // A locked orbit at a later key on a Dolly must free the position only
  // on an actual drag. A single Undo recovers the rig and the subject.
  await tab(1);
  await seek(98);
  await press('Digit1','1');
  assert.equal(await value('Camera rig'),'dolly');
  await drag(.42,.53,.08,-.07);
  assert.equal(await value('Camera rig'),'manual');
  await lock(-1);
  await undo();
  assert.equal(await value('Camera rig'),'dolly');
  await lock(-1);
  console.log('Plan aim passed · C, L, pointer capture, three anchors, locked movement, heights, unlock, undo and restart.');
}
