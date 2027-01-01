// Only the disposable copy gets a benchmark script. Exercise the real WebKit
// canvas, sidecar, FFmpeg, restart and both project timeline workspaces.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

async function exercise(pass, version, checkCli, localModel) {
  const report = (msg) => {
    document.title = 'MK_TEST ' + msg;
  };
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const get = (selector) => document.querySelector(selector);
  const wait = async (predicate, name, timeout = 16000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const value = await predicate();
      if (value) return value;
      await pause(75);
    }
    throw Error(name + ' · ' + location.hash + ' · ' + document.body.innerText.slice(-265));
  };
  const click = async (selector) => {
    (
      await wait(() => {
        const el = get(selector);
        return el && !el.disabled ? el : null;
      }, selector)
    ).click();
    await pause(120);
  };
  const set = async (name, value) => {
    const el = await wait(() => get('[aria-label="' + name + '"]'), name);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, String(value));
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await pause(110);
  };
  const read = async () => await (await fetch('/api/projects/default/production')).json();
  const check = (value, label) => {
    if (!value) throw Error(label);
  };
  const cards = () => Array.from(document.querySelectorAll('.camera-lab .card'));
  const target = 'shooting';
  const tools=[];
  try {
    check(window.__MEDIAKIE_DESKTOP__ && window.__MK_AV__, 'Expected macOS desktop');
    check((await (await fetch('/api/app-version')).json()).version === version, 'Unexpected runtime version');
    // Probe verifies the compiled Mac command without requesting microphone
    // access, device enumeration, or permission to use the network.
    const voice=await window.__TAURI_INTERNALS__.invoke('workshop_voice',{
      op:'probe',token:'workshop-test-'+pass+'-session',locale:'th-TH',allowNetwork:false,
    });
    check(voice?.state==='idle'&&!voice.busy,'Native speech probe');
    const api = window.fetch.bind(window);
    window.fetch = (path, init) => {
      const url = new URL(path instanceof Request ? path.url : path, location.href);
      // WebKit sends Tauri commands through a local custom protocol.
      if (url.protocol === 'ipc:' && url.hostname === 'localhost') return api(path, init);
      // Project changes reload the local queue before remembering the selection.
      if (url.origin === location.origin && url.pathname === '/api/generation/jobs' &&
          (init?.method || (path instanceof Request ? path.method : 'GET')).toUpperCase() === 'GET')
        return api(path,init);
      if (
        url.protocol !== 'blob:' &&
        (url.origin !== location.origin ||
          /\/api\/(generation\/jobs|generate|upload-temp)/.test(url.pathname))
      ) {
        throw Error('Unexpected external operation');
      }
      if (url.pathname.endsWith('/workshop-agent/send')) {
        const agent=get('[data-agent-pick=mediakie][aria-pressed=true]');
        const local=get('[data-testid=agent-review] .wa-local');
        if (!agent || !local || !get('[data-testid=agent-review]')?.innerText.includes('Built-in drawing tools'))
          throw Error('Native checks only send a request to the built-in offline drawing tools');
      }
      return api(path, init);
    };
    const openPage = async (menu, name) => {
      const button = await wait(
        () =>
          [...document.querySelectorAll('[aria-label="' + menu + '"] button')].find(
            (b) => !b.disabled && b.getClientRects().length && b.textContent.trim() === name,
          ),
        menu + ' → ' + name,
      );
      button.click();
    };
    const language = async (id) => {
      const th = document.documentElement.lang === 'th';
      await click('.production-bar .production-project > button');
      await click('[data-workspace-page="Settings"]');
      await set(th ? 'ภาษาหน้าจอ' : 'Interface language', id);
      await click('.settings-save');
      await wait(() => document.documentElement.lang === id && !get('.settings-dialog'), 'settings ' + id);
      check(localStorage.getItem('kie_interface_language') === id, 'Language not saved');
    };
    if (pass === 1) {
      await click('[data-workspace-page="Workshop"]');
      if (document.documentElement.lang === 'th') await language('en');
    } else {
      check(localStorage.getItem('kie_interface_language') === 'th', 'Thai did not survive restart');
      await openPage('เมนูด้านข้าง', 'สตูดิโอ');
      await openPage('หน้าทำงานโปรเจกต์', 'เวิร์กช็อป');
    }
    await click('[data-workshop-view="draft"]');
    await wait(() => get('[data-testid="sketch-canvas"][data-ready=true]'), 'Draft canvas');
    if (pass === 1) {
      const visible = selector => !!get(selector)?.getClientRects().length;
      check(visible('[data-testid=sketch-note]') && !visible('.dw-right'), 'Idea view');
      await click('[data-step=sketch]');
      check(visible('[data-testid=sketch-canvas]') && !visible('.dw-left'), 'Sketch view');
      await click('[data-step=review]');
      check(visible('[data-testid=local-study]'), 'Review view');
    }
    await click('[data-testid=all-tools]');
    check(get('[data-testid=draft-workshop]').dataset.focus === 'all', 'All draft tools');
    if (pass === 1) {
      check(!(await read()).studio?.development, 'Opening Workshop changed the empty project');
      await click('[data-testid=sketch-example]');
      await wait(() => get('[data-testid=local-treatment]')?.value === 'moon', 'Local poster');
      await click('[data-testid=local-study]');
      await click('[data-version="3"]');
      await click('[data-tool=crop]');
      await click('[data-testid=center-crop]');
      await click('[data-testid=approve-design]');
      await wait(() => get('[data-testid=approved-sketch]')?.naturalWidth === 600, 'WebKit cropped approval');
      await click('[data-testid=new-board-shot]');
      await click('[data-testid=new-board-shot]');
      await click('[data-testid=pin-design]');
      await click('[data-testid=fork-approval]');
      await click('[aria-label="Save project"]');
      await wait(() => get('.production-status')?.textContent === 'Saved to project', 'Save sketch');
    } else {
      check(get('[data-version="4"][aria-pressed=true]'), 'Active draft lost on restart');
      await click('[data-version-tab=approved]');
      await wait(() => document.querySelectorAll('[data-linked=true]').length === 2, 'Persisted links');
      await wait(() => get('[data-testid=approved-sketch]')?.naturalHeight === 400, 'Persisted PNG');
      await click('[data-version-tab=draft]');
    }
    await click('[data-testid=agent-panel]');
    if (pass===1) {
      await click('[data-testid=voice-open]');
      await wait(()=>get('[data-testid=voice-dialog]')?.open,'Voice review');
      check(get('[data-testid=voice-listen]')&&!get('[data-testid=voice-listen]').disabled,'On-device speech default');
      check(get('[data-testid=voice-dialog] [role=switch]')?.getAttribute('aria-checked')==='false','Network recognition off');
      await click('[data-testid=voice-cancel]');
      check(!get('[data-testid=agent-input]').value,'Empty voice cancellation');
      if (checkCli) {
        for (const key of ['codex','claude']) {
          await click('[data-agent-pick='+key+']');
          const info=await wait(()=>get('.wa-info[data-tool='+key+']'),key+' status');
          tools.push(key+' '+(info.dataset.versionName||'missing')+' compatible='+info.dataset.compatible+
            ' signed='+info.dataset.connected+' verified='+info.dataset.verified);
          check(info.dataset.verified==='false','A CLI status check cannot verify live use');
          if(info.dataset.state!=='ready')check(get('[data-testid=agent-preview]').disabled,'Unavailable CLI enabled');
          else {
            await set('Message to assistant','Study this example composition');
            await click('[data-testid=agent-context]');
            const image=get('.wa-picker button:first-of-type');
            if(image)await click('.wa-picker button:first-of-type');
            await click('[data-testid=agent-preview]');
            await wait(()=>get('[data-testid=agent-review]'),key+' review');
            if(image)await wait(()=>get('.wa-pictures img')?.naturalWidth<=768&&get('.wa-pictures img')?.naturalWidth>0,'WebKit attachment');
            check(get('[data-testid=agent-send]').disabled,'CLI consent must be off by default');
            await click('[data-testid=agent-review-back]');
            tools.push(key+' review-only'+(image?' with JPEG':''));
          }
        }
      }
      await click('[data-agent-pick=mediakie]');
      await wait(()=>get('.wa-info[data-tool=mediakie][data-state=ready]'),'MediaKie device');
      if(localModel){
        await set('MediaKie model','local');
        await wait(()=>get('[data-testid=agent-local-model]'),'Ollama models');
        await set('Installed Ollama model',localModel);
        await wait(()=>get('.wa-info[data-state=ready]')?.innerText.includes(localModel),'Ollama choice');
        tools.push('Ollama list only');
        await set('MediaKie model','device');
        await wait(()=>get('.wa-info[data-state=ready]')?.innerText.includes('Local drawing rules'),'Device engine');
      }
      await click('[data-testid=agent-float]');
      await wait(()=>get('.wa-panel[data-floating=true]'),'Floating panel');
      await click('[data-testid=agent-float]');
      await click('[data-agent-mode=draft]');
      await set('Message to assistant','Sketch a house and a tree');
      await click('[data-testid=agent-preview]');
      await click('[data-testid=agent-send]');
      await wait(()=>get('[data-agent-preview=B]'),'MediaKie options');
      await click('[data-agent-preview=B]');
      await wait(()=>get('.dw-compare'),'Proposal comparison');
      await click('[data-testid=agent-receive]');
      await wait(()=>get('[data-version="6"]'),'Add agent drawings');
      check(get('[data-version="4"][aria-pressed=true]'),'Agent changed active version');
      await click('[data-testid=sketch-undo]');
      await wait(()=>!get('[data-version="6"]'),'Undo agent result');
      await click('[data-testid=agent-close]');
      await click('[aria-label="Save project"]');
      await wait(()=>get('.production-status')?.textContent==='Saved to project','Save after Undo');
    } else {
      await wait(()=>get('[data-agent-preview=B]'),'Local conversation did not survive restart');
      check(get('.wa-job [data-testid=agent-answer]')?.textContent,'Missing assistant answer');
      await click('[data-testid=agent-close]');
    }
    const design = (await read()).studio;
    const versions = design.development.items[0].versions;
    check(versions.length === 4 && versions[2].approval && !versions[3].approval, 'Fork changed approval');
    check(versions[1].moon.x !== versions[2].moon.x && versions[0].strokes.length > 0, 'Sketch data missing');
    check(design.shots.length === 2 && design.shots.every(s =>
      s.workshopUses[0].approvalId === versions[2].approval.id && !s.workshopUses[0].send), 'Shot approval');
    // Check actual WebKit layout against the project panel, including the
    // media created in this profile, before returning to the camera.
    await click('[data-tab=Overview]');
    const grid = await wait(() => get('.story-gallery .project-ref-grid'), 'Story reference gallery');
    await wait(() => grid.querySelector('img')?.naturalWidth > 0, 'Story working-bin image');
    const story = get('.story-layout').getBoundingClientRect();
    const text = get('.story-writing label:last-child textarea').getBoundingClientRect();
    const gallery = grid.getBoundingClientRect();
    if (story.width > 738) {
      check(Math.abs(text.bottom-gallery.bottom)<4 && story.bottom-text.bottom<40, 'Story panels not filling screen');
      check(gallery.height > story.height*.48, 'Reference panel clipped');
    }
    check(getComputedStyle(grid.querySelector('img')).objectFit==='contain', 'Cropped reference');
    await click('.story-gallery article button:first-child');
    await wait(() => get('dialog.reference-full[open] img')?.naturalWidth || get('dialog.reference-full[open] video')?.videoWidth, 'Native reference preview');
    await click('dialog.reference-full button');
    await click('[data-tab=References]');
    // An empty project starts with just the sheet picker. Check the usable
    // controls shared by the empty state and the populated two-column view.
    await wait(() => get('[data-testid=studio-sheets] .sheet-list select')?.getClientRects().length &&
      get('[data-testid=studio-sheets] .sheet-list button:not(:disabled)')?.getClientRects().length, 'Reference page');
    await click('[data-tab=Workshop]');
    await click('[data-workshop-view="camera"]');
    await wait(() => get('.camera-lab .thumbnail img'), 'Camera Lab thumbnails');
    report('WORKSHOP ' + pass + ' restart ' + cards().length);
    if (pass === 1) {
      check(cards().length === 1, 'Default shot missing');
      const monitor = get('[data-testid=camera-lab-monitor]');
      const r = monitor.getBoundingClientRect();
      check(r.width>140 && Math.abs(r.width/r.height-monitor.width/monitor.height)<.005, 'Bad camera gate');
      const pixels = monitor.toDataURL();
      const shortcut = async (code, key, target = monitor) => {
        target.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles:true, cancelable:true }));
        await pause(120);
      };
      const inspector = get('.camera-lab aside');
      const startWidth = inspector.offsetWidth;
      const timelineHeight = get('.lab-time').offsetHeight;
      await shortcut('ArrowLeft', 'ArrowLeft', get('[data-lab-resize=inspector]'));
      check(inspector.offsetWidth > startWidth && get('.camera-lab .scrub').value === '0', 'Resize inspector without scrubbing');
      await shortcut('ArrowUp', 'ArrowUp', get('[data-lab-resize=keys]'));
      check(get('.lab-time').offsetHeight > timelineHeight, 'Resize keyframe panel');
      for (const id of ['inspector','animatic','keys']) await click('[data-lab-toggle='+id+']');
      check(!inspector.offsetWidth && !get('.lab-time').offsetHeight && !get('.board').offsetHeight &&
        monitor.getBoundingClientRect().width > r.width, 'Folding did not release space');
      await click('[data-lab-reset]');
      check(inspector.offsetWidth === startWidth && get('.lab-time').offsetHeight === timelineHeight, 'Reset panel layout');
      await shortcut('Digit2', '/');
      check(get('[data-active-tool=zoom]'), 'Thai keyboard failed to select Zoom');
      await shortcut('Digit1', '1');
      check(get('[data-active-tool=head]') && monitor.toDataURL() === pixels, 'Tool switched pixels');
      await click('[data-vp=focus]');
      await set('Focus subject', '-2');
      await click('.vp-pop .ic');
      const marker = get('.vp-box'), bounds = marker.getBoundingClientRect();
      check(!marker.hidden && marker.dataset.index==='-2' && bounds.width>6 && bounds.height>20, 'Actor frame');
      check(monitor.toDataURL()===pixels, 'Selection changed the export canvas');
      const pan=get('.camera-lab aside [aria-label=Pan]').value;
      monitor.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:r.left+r.width*.367,clientY:r.top+r.height*.44}));
      await wait(() => get('.camera-lab aside [aria-label=Focus]').value==='manual','Focus surface');
      check(get('.camera-lab aside [aria-label=Pan]').value===pan,'Focus changed the composition');
      await click('.camera-lab [aria-label=Undo]');
      await click('[data-vp=increase]');
      check(get('.camera-lab aside [aria-label="Frame count"]').value==='96','Viewport retime');
      await click('.camera-lab [aria-label=Undo]');
      await click('[data-vp=expand]');
      await shortcut('Digit5', '5');
      check(get('[data-active-tool=dolly]'), 'Expanded camera shortcut');
      await click('[data-vp=clean]');
      await shortcut('Digit3', '3');
      check(get('[data-active-tool=dolly]'), 'Clean preview must ignore tool changes');
      check(marker.hidden && monitor.getBoundingClientRect().width>r.width,'Hide viewport controls');
      await click('[data-vp=restore]');
      await click('[data-vp=expand]');
      check(!marker.hidden && get('.camera-lab aside').clientWidth>0,'Restore camera layout');
      tools.push('Story / reference gallery / panel resize / camera shortcuts / viewport focus / retime / clean frame');
      await click('.camera-lab aside .tabs button:nth-child(3)');
      const world = get('[data-testid=world-monitor]');
      const toggleRect=()=>get('[data-world=toggle]').getBoundingClientRect();
      const cameraButton=toggleRect();
      await click('[data-world=zoom]');
      check(monitor.getBoundingClientRect().width>r.width*1.1,'Review magnification');
      await shortcut('Home','Home');
      check(Math.abs(monitor.getBoundingClientRect().width-r.width)<1&&monitor.toDataURL()===pixels,'Review reset');
      await click('[data-world=toggle]');
      await wait(()=>!world.hidden && world.width>310 && world.toDataURL().length>7000,'World render');
      const overview=world.toDataURL();
      const inset=monitor.getBoundingClientRect();
      check(Math.hypot(toggleRect().x-cameraButton.x,toggleRect().y-cameraButton.y)<1,'Stable camera toggle');
      check(inset.width<r.width*.55 && Math.abs(inset.width/inset.height-monitor.width/monitor.height)<.01,'Live camera inset');
      await shortcut('Numpad7','7',world);
      check(world.dataset.side==='top'&&world.dataset.ortho==='true'&&overview!==world.toDataURL(),'Top axis');
      await click('.world-compass [data-side="top"]');
      check(world.dataset.side==='bottom','Reverse top axis');
      await shortcut('Numpad3','3',world);
      check(world.dataset.side==='right','Right axis');
      world.dispatchEvent(new KeyboardEvent('keydown',{code:'Numpad1',key:'1',metaKey:true,bubbles:true,cancelable:true}));
      await wait(()=>world.dataset.side==='back','Command + Numpad 1');
      await shortcut('Numpad1','1',world);
      check(world.dataset.side==='front','Front axis');
      await shortcut('Numpad5','5',world);
      check(world.dataset.ortho==='false','Perspective');
      check(monitor.toDataURL()===pixels,'Viewing the set must not touch camera pixels');
      // Exercise the original stage-axis controls after verifying the Blender basis.
      if(get('[data-world=up]').textContent.includes('Z'))await click('[data-world=up]');
      await shortcut('Numpad0','0',world);
      check(world.hidden&&monitor.getBoundingClientRect().width>inset.width*2,'Exit world view');
      tools.push('World / live camera / six view directions / no camera edits');
      const actor = get('[data-plan-index="-2"]');
      check(['top','front','side'].every(p=>get('[data-plane='+p+']')?.clientHeight>60),'Three plan views');
      const coords=()=>Array.from(document.querySelectorAll('[data-plan-value]'),e=>e.valueAsNumber);
      const moveActor=async (plane,dx,dy)=>{
        const rect=get('[data-plane='+plane+'] [data-plan-index="-2"] rect');
        const b=rect.getBoundingClientRect();
        for (const [type,t] of [['pointerdown',0],['pointermove',.45],['pointermove',1],['pointerup',1]]) {
          rect.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,buttons:type==='pointerup'?0:1,
            pointerId:2,pointerType:'mouse',isPrimary:true,clientX:b.x+b.width/2+t*dx,clientY:b.y+b.height/2+t*dy}));
          await pause(55);
        }
      };
      const original=coords();
      await click('[data-axis-lock=Z]');
      await moveActor('top',-18,12);
      const firstPose=coords();
      check(firstPose[0]<original[0] && firstPose[1]===original[1] && firstPose[2]===original[2], 'Locked XZ movement');
      check(monitor.toDataURL()!==pixels,'Moving actor must redraw the Stage');
      await click('[data-axis-lock=Z]');
      await set('Scrub scene',71);
      await moveActor('side',-15,-9);
      const lastPose=coords();
      check(firstPose[0]===lastPose[0] && firstPose[1]<lastPose[1] && firstPose[2]>lastPose[2], 'Side view YZ');
      check(!!get('[data-plan-frame="0"]') && !!get('[data-plan-frame="71"]'), 'No actor endpoint keys');
      await set('Scrub scene',35);
      const middle=coords();
      check(middle[1]>firstPose[1] && middle[1]<lastPose[1] && middle[2]<firstPose[2] && middle[2]>lastPose[2],
        'Actor interpolation');
      for(let n=0;n<2;n++)await click('.camera-lab [aria-label=Undo]');
      check(!get('[data-plan-frame]') && monitor.toDataURL()===pixels, 'Position undo must restore the Stage');
      tools.push('three plans / XYZ / position keys / live Stage');
      await shortcut('Enter', 'Enter', actor);
      await shortcut('KeyL', 'l');
      check(get('[data-vp=aim]').dataset.lockIndex === '-2' && get('[data-testid=plan-lock-line]'), 'Plan target lock');
      await click('aside [data-aim-anchor=right]');
      await click('aside [data-camera-height=ground]');
      check(get('aside [data-aim-anchor=right]').getAttribute('aria-pressed') === 'true' &&
        +get('aside [aria-label="Camera height"]').value === .1, 'Ground and right third');
      await shortcut('KeyL', 'l');
      check(!get('[data-testid=plan-lock-line]'), 'Unlock target');
      for (let n=0; n<5; n++) await click('.camera-lab [aria-label=Undo]');
      await click('.camera-lab aside .tabs button:first-child');
      check(monitor.toDataURL()===pixels, 'Aim undo chain did not restore camera');
      tools.push('Plan / lock / right third / ground / release / undo');
      await click('.camera-lab aside .tabs button:nth-child(2)');
      await set('Scrub scene',0);
      const picker = get('.object-plan-picker select');
      await set(picker.getAttribute('aria-label'),-2);
      const actorImage=monitor.toDataURL();
      await click('.obj-controls [data-object-tool=rotation]');
      const pitch=get('[data-object-value=X]');
      pitch.focus();
      await set(pitch.getAttribute('aria-label'),28);
      pitch.blur();
      await wait(()=>get('[data-object-value=X]')?.valueAsNumber===28 &&
        get('[data-rotate-axis=X]') && monitor.toDataURL()!==actorImage,'Turn the actor');
      await click('.obj-controls [data-object-tool=pose]');
      await click('[data-pose=run]');
      check(get('[data-pose=run]').getAttribute('aria-pressed')==='true','Run pose');
      await click('.obj-controls [data-object-tool=position]');
      await click('[data-object-action=jump]');
      await set('Scrub scene',10);
      const up=get('[data-object-up]').dataset.objectUp;
      check(get('[data-object-value='+up+']').valueAsNumber===.9,'Jump apex');
      for(let n=0;n<3;n++)await click('.camera-lab .lab-head [aria-label=Undo]');
      await set('Scrub scene',0);
      check(monitor.toDataURL()===actorImage,'Object control undo did not restore Stage');
      await click('[data-vp=camera-control]');
      tools.push('Object / XYZ / run / jump / undo');
      await set('Shot name', 'Opening');
      await set('Frame count', 10);
      await click('[data-testid=camera-key-add]');
      await set('Pan', 15);
      await set('Tilt', -7);
      await set('Keyframe easing', 'smooth');
      check(get('[data-point="4"]'), 'No midpoint');
      await click('[data-testid=camera-graph-toggle]');
      const curve = get('[data-graph-key="4"]');
      check(curve && curve.getAttribute('aria-valuenow') === '15', 'No pan graph');
      curve.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowUp', code: 'ArrowUp', shiftKey: true }),
      );
      await pause(180);
      check(+get('[aria-label="Pan"]').value === 16, 'Graph not linked to camera');
      await click('[aria-label="Undo"]');
      check(+get('[aria-label="Pan"]').value === 15, 'Graph undo');
      await click('[data-testid=camera-graph-toggle]');
      const pane = get('.camera-lab aside');
      pane.scrollTop = pane.scrollHeight;
      await pause(170);
      check(pane.scrollHeight <= pane.clientHeight || pane.scrollTop > 0, 'Inspector did not scroll');
      pane.scrollTop = 0;
      await click('.camera-lab .keys button:nth-child(2)');
      await click('[aria-label="50 mm"]');
      await click('[data-testid=camera-add-shot]');
      await set('Frame count', 12);
      await set('Shot name', 'Close-up');
      await click('.camera-lab .keys button:nth-child(2)');
      await click('[aria-label="85 mm"]');
      await click('.camera-lab .next-shot');
      await set('Frame count', 16);
      await set('Shot name', 'Out');
      await set('Camera target', '-2');
      await click('.camera-lab aside [data-aim-anchor=left]');
    } else {
      check(get('[aria-label="ชื่อช็อต"]').value === 'Opening', 'Localized shot did not load');
      await click('[data-point="4"]');
      check(
        get('[aria-label="แพน"]').value === '15' && get('[aria-label="ก้มเงย"]').value === '-7',
        'Lost head controls',
      );
      await click('[data-testid=camera-graph-toggle]');
      await set('ค่าที่แสดงบนกราฟ', 'tilt');
      check(get('[data-graph-key="4"]').getAttribute('aria-valuenow') === '-7', 'No tilt graph in Thai');
      await language('en');
      check(get('[aria-label="Graph channel"]').value === 'tilt', 'Language reset the graph');
      await click('[data-testid=camera-graph-toggle]');
      check(get('[aria-label="Keyframe easing"]').value === 'smooth', 'Lost curve on language change');
      const old = await read();
      check(
        old.studio.sequence.clips.length === 0 && old.studio.sequence.shooting.tracks[0].regions.length===3 && old.assets.length === 9 + 3,
        'Prior animatic did not survive restart',
      );
    }
    check(cards().length === 3, 'Shot count');
    await click('.camera-lab button.primary');
    await click('[data-send=' + target + ']');
    await wait(() => !get('.camera-lab'), 'render ' + (get('.toast')?.innerText || ''), 40000);
    await wait(() => get('[aria-label="Playhead time"]'), 'timeline');
    check(!!get('[data-testid=director-monitor-canvas]'), 'Wrong editor ' + location.hash);
    const result = await read();
    const q = result.studio.sequence;
    const s = result.studio.workshop.scenes[0];
    check(s.shots.map((k) => k.start.mm).join(',') === '35,50,85', 'Key continuity');
    check(s.shots.map((k) => k.name).join(',') === 'Opening,Close-up,Out', 'Lost shot names');
    check(s.shots[0].keys[0].frame === 4 && s.shots[0].keys[0].key.pan === 15, 'Lost persisted camera key');
    check(s.shots[2].aimLock?.subject === 'actor' && s.shots[2].aimLock.anchor === 'left'
      && !s.shots[0].aimLock && !s.shots[1].aimLock, 'Lost per-shot lock after render or restart');
    check(q.clips.length === 0 && !q.overlays?.length && q.shooting.durationFrames === 38, 'Clip count or guide duration');
    check(
      q.shooting.tracks.length === 1 && q.shooting.tracks[0].regions.length===3 && q.shooting.tracks[0].regions.every(r=>r.kind==='media'&&r.usage==='reference'),
      'Missing references',
    );
    check(
      result.studio.savedSequences.length === pass && result.assets.length === 9 * pass + 3,
      'History missing',
    );
    check(JSON.stringify(result.studio.development) === JSON.stringify(design.development), 'Camera changed drafts');
    check(JSON.stringify(result.studio.shots) === JSON.stringify(design.shots), 'Camera changed Board links');
    report('WORKSHOP ' + target + ' clips ' + q.clips.length);
    if (pass === 1) {
      const program = get('[data-testid=director-program-pane]');
      const guide = get('[data-testid=director-refs-pane]');
      const player = await wait(()=>guide.querySelector('video'),'Missing guide video');
      const original = guide.clientWidth;
      check(original > 0 && !program.querySelector('video'), 'Guide leaked into Program');
      await click('button[data-layout=program]');
      check(program.clientWidth > 0 && !guide.clientWidth, 'Program view');
      await click('button[data-layout=refs]');
      check(!program.clientWidth && guide.clientWidth, 'Reference board');
      await click('button[data-layout=split]');
      check(Math.abs(guide.clientWidth - program.clientWidth) < 2, 'Compare layout');
      await click('button[data-layout=program-refs]');
      check(guide.querySelector('video') === player, 'Changing monitors reset the guide');
      await click('[data-testid=monitor-focus]');
      check(guide.clientWidth > original && !get('[data-testid=editor-inspector-panel]').clientWidth, 'Focus preview');
      await click('[data-testid=monitor-focus]');
      await wait(() => Math.abs(guide.clientWidth - original) < 2, 'Restore panel layout');
      await click('[data-testid=shooting-tab-timeline]');
      await click('[data-testid=shooting-inputs]');
      const review = await wait(() => get('dialog.ed-input-dialog[open]'), 'Model inputs');
      check(review.querySelectorAll('[data-status=included]').length===1 &&
        !review.querySelector('[data-status=preview-only]'), 'Expected only the animatic video');
      await click('dialog.ed-input-dialog[open] header button');
      check(!review.open, 'Input review did not close');
      tools.push('Shooting views / focus / input review');
    }
    await click('[aria-label="Play timeline"]');
    const current = () => get('[aria-label="Playhead time"]').textContent.trim().split(' ')[0];
    const frame = () =>
      current()
        .split(/[:;]/)
        .slice(-3)
        .reduce((n, x, i) => n * (i === 2 ? 24 : 60) + Number(x), 0);
    let lastLog = 0,
      high = 0;
    await wait(
      () => {
        high = Math.max(high, frame());
        if (performance.now() - lastLog > 2000) {
          const video = get('[data-testid=director-refs-pane] video');
          report(
            [
              'TRANSPORT',
              current(),
              'high',
              high,
              document.visibilityState,
              document.hasFocus(),
              get('[aria-label="Pause timeline"]') ? 'playing' : 'stopped',
              video?.readyState,
              video?.currentTime,
              get('[data-native-guide]') ? 'native' : 'web',
            ].join(' '),
          );
          lastLog = performance.now();
        }
        return high > 23;
      },
      'play across cuts',
      20000,
    );
    if (get('[aria-label="Pause timeline"]')) await click('[aria-label="Pause timeline"]');
    const lastPosition=current();
    if (pass === 1) {
      await language('th');
      // Simulate a WebKit storage write that never reached disk. The next launch
      // must restore Thai from the app preference in this isolated smoke home.
      localStorage.removeItem('kie_interface_language');
    } else {
      // Park on the exact out point, even on Macs that pause part-way through.
      const lastGuide = q.shooting.tracks[0].regions.at(-1);
      const atLastPicture = () => frame() === q.shooting.durationFrames &&
        get('[data-testid=director-refs-pane] [data-reference-region="' + lastGuide.id + '"] video')?.readyState >= 2;
      await set('Timeline playhead', q.shooting.durationFrames / q.shooting.fps);
      await wait(atLastPicture, 'Final guide at the timeline end');
      await click('.ed-mode button:first-child');
      await wait(()=>!get('[data-testid=director-monitor-canvas]'),'Open Editing');
      check(!get('[data-testid=reference-region]')&&!get('[data-testid=animatic-guide-overlay]'),'Editing contains guides');
      await click('.ed-mode button:last-child');
      await wait(atLastPicture, 'Restore final guide after mode change');
      report('WORKSHOP restored final guide ' + current());
      await click('[aria-label="Save project"]');
      await wait(()=>get('[aria-label="Save project"]')&&!get('[aria-label="Save project"]').disabled,'Save monitor preferences');
      const beforeWorkshop=(await read()).studio.sequence;
      check(!beforeWorkshop.clips.length && !beforeWorkshop.overlays?.length,'Guide entered Editing after mode change');
      check(JSON.stringify(beforeWorkshop.shooting.tracks)===JSON.stringify(q.shooting.tracks) &&
        JSON.stringify(beforeWorkshop.animatic)===JSON.stringify(q.animatic),'Guide timing changed with the monitor');
      location.hash='workspace=Workshop';
      await click('[data-workshop-view=production]');
      await wait(()=>get('[data-testid=compare-guide]')?.readyState>=2,'Guide playback');
      check(document.querySelectorAll('[data-review-camera]').length===3,'Three reviewable shots');
      await click('[data-testid=review-camera]');
      await wait(()=>get('[data-set-ready=true]'),'Reopen Camera Lab');
      await click('.camera-lab aside .tabs button:nth-child(2)');
      await click('[data-preset=kit-woman]');
      await set('Object name','Mali');
      await set('Object tags','lead, cinema');
      await click('[data-testid=save-preset]');
      await click('[data-workshop-view=story]');
      await click('[data-testid=story-example]');
      await wait(()=>get('[data-story-panel="2"]'),'Story Board');
      await wait(()=>document.querySelectorAll('[data-testid=panel-camera]').length===3&&
        [...document.querySelectorAll('.sb-contact img')].every(el=>el.naturalWidth>0),'Camera thumbnails in WebKit');
      await click('[data-story-cut=B]');
      await wait(()=>get('[data-story-cut=B]').getAttribute('aria-pressed')==='true','Alternative cut');
      await click('[aria-label="Save project"]');
      await wait(()=>get('.production-status')?.textContent==='Saved to project','Save v3 checks');
      const last=(await read()).studio;
      check(last.storyboard.scenes.some(b=>b.active==='B'&&b.cuts.A.length===3),'Saved story');
      check(last.workshop.scenes[0].extras.some(p=>p.name==='Mali'&&p.tags.includes('cinema')),'Independent blocking object');
      check(JSON.stringify(last.sequence)===JSON.stringify(beforeWorkshop),'Workshop changed the earlier timeline');
      tools.push('mode isolation / production / presets / board / speech probe');
    }
    report(
      'DONE NATIVE_WORKSHOP ' +
        target +
        ' ' +
        version +
        ' ' +
        q.shooting.tracks[0].regions.length +
        ' guides / ' +
        q.shooting.durationFrames +
        ' frames / ' +
        result.assets.length +
        ' assets · 4 sketch versions / 2 links · agent A/B / Undo / history · '+tools.join(' · ')+' · ' +
        (pass === 1 ? 'EN → TH' : 'TH → EN · ' + lastPosition),
    );
  } catch (e) {
    report(
      'FAIL NATIVE_WORKSHOP ' +
        target +
        ' ' +
        String(e).slice(0, 420) +
        ' ' +
        (get('.toast')?.innerText || '') +
        ' ' +
        (e.stack || '').slice(0, 130),
    );
  }
}

assert.equal(process.platform, 'darwin', 'Requires the macOS desktop app');
const exec = promisify(execFile);
const { version } = JSON.parse(await fs.readFile('package.json', 'utf8'));
const source = path.resolve(process.env.MK_WORKSHOP_APP||'src-tauri/target/release/bundle/macos/Kai Media Studio.app');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'mk-ui-workshop-'));
const app = path.join(temp, 'Kai Media Studio.app'),
  runtime = app + '/Contents/Resources/runtime';
try {
  const probe = createServer();
  await new Promise((done) => probe.listen(0, '127.0.0.1', done));
  const port = probe.address().port;
  await new Promise((done) => probe.close(done));
  await fs.cp(source, app, { recursive: true, verbatimSymlinks: true });
  await exec('codesign', ['--verify', '--deep', '--strict', app]);
  for (const pass of [1, 2]) {
    await fs.writeFile(
      runtime + '/dist/benchmark.js',
      '(' + exercise.toString() + ')(' + pass + ',' + JSON.stringify(version) + ','+(process.env.MK_WORKSHOP_CHECK_CLI==='1')+
        ','+JSON.stringify(process.env.MK_WORKSHOP_LOCAL_NAME||'')+');',
    );
    await exec('/usr/bin/codesign', ['--force', '--sign', '-', app]);
    const { stdout } = await exec(
      app + '/Contents/MacOS/mediakie',
      ['--smoke-test', '--smoke-home', temp, '--smoke-port', String(port)],
      {
        cwd: temp,
        // Background WebKit can coalesce 120 ms gesture delays into one-second
        // intervals. Keep per-step deadlines and leave room for both layouts.
        timeout: 240000,
        env: {
          ...process.env,
          PATH: '/usr/bin:/bin',
          KIE_API_KEY: '',
          HF_CREDENTIALS: '',
          HF_API_KEY_ID: '',
          HF_API_KEY_SECRET: '',
        },
      },
    );
    console.log(stdout.trim());
    assert.match(stdout, /DONE NATIVE_WORKSHOP/);
    assert.equal(
      await fs.readFile(path.join(temp, 'interface-language.txt'), 'utf8'),
      pass === 1 ? 'th' : 'en',
    );
  }
} catch (e) {
  if (e.killed) console.error('Native Workshop exceeded the time budget', e.signal);
  console.error(e.stdout?.slice(-1100) || e.message);
  if (e.stderr) console.error(e.stderr.slice(-400));
  process.exitCode = 1;
} finally {
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
}
