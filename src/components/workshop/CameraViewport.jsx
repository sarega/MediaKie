import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Aperture, ArrowUpDown, Box, Camera, Check, ChevronDown, CircleDot, Clock3, Crosshair, Eye, EyeOff,
  Focus, Hand, Image, LockKeyhole, Maximize2, Minimize2, Minus, Move,
  MoveHorizontal, Orbit, Plus, RotateCw, Undo2, X, ZoomIn,
} from 'lucide-react';
import { ui } from '../../i18n';
import { shortcutHint, shortcutText } from '../../models/shortcutCatalog';
import { cameraCommand } from '../../models/workspaceShortcuts';
import { clamp, modes, round, setCameraMode, shotSeconds, shotTitle, startAt } from '../../models/cameraLab';
import { cameraChannels } from '../../models/cameraMotion';
import { fpsExact, secondsToFrame } from '../../models/timebase';
import { cameraAt, focusPoint } from './camera';
import { freeRig, planeSlide } from './planMotion';
import { CameraFraming, anchorLabel } from './CameraFraming';
import { ACTOR, MAIN_PROP, POSTER, focusAt } from './cameraPicking';
import { dragCamera, shortcutTool, toolLocked, viewportTools, zoomLens } from './viewportMotion';
import { Icon, ObjectPicker, Range, ShotLength, fmt, num, objectLabel } from './controls';
import { presetType } from './SetLibrary';
import { ViewportNavigation, WorldHandles, WorldTools } from './ViewportNavigation';
import { useWorldNavigation } from './useWorldNavigation';
import { ObjectTools } from './ObjectControls';

const tools = {
  head: [Move, 'Pan / Tilt', 'Drag sideways to pan or vertically to tilt.'],
  zoom: [ZoomIn, 'Zoom', 'Drag up to zoom in or down to zoom out.'],
  slide: [MoveHorizontal, 'Truck / Pedestal', 'Drag parallel to the picture. Releases the camera lock.'],
  orbit: [Orbit, 'Orbit', 'Drag around the subject to change angle and height.'],
  dolly: [ArrowUpDown, 'Dolly', 'Drag up to push in or down to pull back.'],
  roll: [RotateCw, 'Roll', 'Drag sideways to roll the camera.'],
  focus: [Focus, 'Focus', 'Drag up to focus farther away or down to focus closer.'],
};
function readout(v, tool) {
  if (v.lockPoint && ['slide','orbit','head','dolly'].includes(tool)) {
    const distance = Math.hypot(...v.at.map((n,i) => n - v.lockPoint[i]));
    return ui('Camera height') + ' ' + fmt(v.at[1]) + ' m   ' + ui('Distance to aim') + ' ' + fmt(distance) + ' m';
  }
  switch (tool) {
    case 'head': return ui('Pan') + ' ' + fmt(v.pan,1) + '°   ' + ui('Tilt') + ' ' + fmt(v.tilt,1) + '°';
    case 'slide': return ui('Truck') + ' ' + fmt(v.key.truck) + ' m   ' + ui('Pedestal') + ' ' + fmt(v.key.pedestal) + ' m';
    case 'orbit': return ui('Orbit') + ' ' + fmt(v.orbit,1) + '°   ' + ui('Elevation') + ' ' + fmt(v.elevation,1) + '°';
    case 'roll': return ui('Roll') + ' ' + fmt(v.roll,1) + '°';
    case 'zoom': return fmt(v.focal,1) + ' mm';
    case 'dolly': return ui('Dolly') + ' ' + fmt(v.d) + ' m';
    case 'focus': return ui('Focus') + ' ' + fmt(v.focus) + ' m';
  }
}

const pinnedHint='Drag around the locked subject. Unlock to adjust Pan and Tilt.';
function CameraTools({ panel, tool, setTool, close, s, k, v, local, editCamera, editShot, changeMode,
  selected, focusSelected, centerSelected, selection, choose, view, framing }) {
  const {keys}=framing;
  const locked = toolLocked(k, local, 'zoom');
  const preset = (name) => {
    const {label, min, max, step, unit} = cameraChannels[name];
    const fixed = name === 'mm' && locked;
    return <Range label={ui(label)} value={v.key[name]} min={min} max={max} step={name === 'mm' ? 0.1 : step} unit={unit}
      locked={fixed} onChange={value => editCamera({ [name]: value })}/>;
  };
  const unlock = <button type="button" data-vp="free" onClick={() => changeMode('manual')}>
    <LockKeyhole size={14}/>{ui('Switch to Free')}
  </button>;
  return (
    <div className={'vp-pop vp-' + panel} data-testid={'vp-' + panel} role="group">
      <div className="bar">
        <b>{panel === 'lens' ? ui('Lens') : panel === 'duration' ? ui('Shot duration')
          : panel === 'focus' ? ui('Focus') : panel === 'aim' ? ui('Camera framing') : ui('Drag the picture')}</b>
        <span className="grow"/>
        <small>{panel === 'duration' ? s.fps + ' fps' : 'F' + local}</small>
        <Icon Icon={X} label={ui('Close')} onClick={close}/>
      </div>
      {panel === 'aim' && <>
        <CameraFraming {...framing} />
        <small>{k.aimLock ? ui(pinnedHint) :
          ui('Aim affects this key. Lock follows the subject for the whole shot.')}</small>
      </>}
      {panel === 'tool' && <>
        <div className="vp-choices">
          {viewportTools.map(id => {
            const [Symbol, name, hint] = id === 'head' && k.aimLock
              ? [Orbit, 'Orbit target', pinnedHint]
              : tools[id];
            const fixed = id!=='slide'&&toolLocked(k, local, id);
            const digit = shortcutText(keys[id]);
            return <button type="button" key={id} data-tool={id} disabled={fixed} aria-pressed={tool===id}
              {...shortcutHint(keys[id], fixed ? ui('Linked to the first key by the camera rig') : ui(hint))}
              onClick={() => { setTool(id); close(); }}>
              {fixed ? <LockKeyhole size={16}/> : <Symbol size={16}/>}{ui(name)}{digit&&<kbd aria-hidden="true">{digit}</kbd>}
            </button>;
          })}
        </div>
        {k.mode !== 'manual' && <div className="bar"><small>{ui('Camera rig')} · {ui(modes[k.mode])}</small>
          <span className="grow"/>{unlock}</div>}
        <small>{ui('Click to select · Double-click to focus · Scroll to zoom')}</small>
      </>}
      {panel === 'duration' && <>
        <ShotLength s={s} k={k} editShot={editShot} compact/>
        <small>{ui('Retimes this shot and its keys together.')}</small>
      </>}
      {panel === 'lens' && <>
        <div className="lens-pills">
          {[18,24,35,50,70,85].map(mm => (
            <button type="button" key={mm} aria-label={mm+' mm'} disabled={locked} aria-pressed={v.focal===mm}
              onClick={() => editCamera({mm})}>{mm}</button>
          ))}
        </div>
        {preset('mm')}
        {locked && <div className="bar"><small>{ui('Dolly holds the first lens.')}</small>{unlock}</div>}
        {preset('fstop')}
        <small>{ui('Distance to aim')} {fmt(v.d)} m · {'HFOV'} {fmt(v.hfov,1)}° · {ui(modes[k.mode])}</small>
      </>}
      {panel === 'focus' && <>
        {view !== 'clean' && <ObjectPicker {...{s, selection, choose}} label={ui('Focus subject')}/>}
        {selected && <div className="vp-focus-actions">
          <button type="button" onClick={() => { focusSelected(); close(); }} data-vp="focus-selected">
            <Focus size={15}/>{ui('Focus on selection')}</button>
          <button type="button" onClick={() => { centerSelected(); close(); }} data-vp="center">
            <Crosshair size={15}/>{ui('Center in frame')}</button>
        </div>}
        <Range label={ui('Manual distance')} min={0.2} max={30} step={0.01} unit="m" value={clamp(v.focus,0.2,30)}
          onChange={depth => editCamera(focusAt(depth))}/>
        <button type="button" aria-pressed={v.key.focus==='target'} onClick={() => editCamera({focus:'target'})}>
          <CircleDot size={14}/>{ui('Follow aim')}{v.key.focus==='target' && <Check size={14}/>}
        </button>
        <small>{ui('Double-click a surface to focus without reframing.')}</small>
      </>}
    </div>
  );
}

// The black surround is outside the camera gate. Only the image accepts a pick.
function gatePoint(e, canvas) {
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) * 2 / r.width - 1;
  const y = 1 - (e.clientY - r.top) * 2 / r.height;
  return Math.abs(x) <= 1 && Math.abs(y) <= 1 ? { x, y } : null;
}

export function CameraViewport({
  objectMode,objectTool,setObjectTool,exitObjects,linked,
  el, gl, marker, markerIndex, s, k, v, size, i, local, frame, view, ready, selection, choose, pick, addPreset, say,
  planMode, setPlanMode, locks, up, changeUp, world, setWorld, commit, replaceShot,
  stop, playing, save, editCamera, editShot, changeMode, framing, expanded, expand, clean, hide, canUndo, revert, addShot,
}) {
  const [panel, open] = useState('');
  const [active, setTool] = useState(/** @type {import('./viewportMotion').ViewportTool} */ ('head'));
  const [moving, setMoving] = useState(false);
  const [feedback, show] = useState('');
  const [focusSpot, mark] = useState(null);
  const drag = useRef(), scroll = useRef(), touch = useRef(), timer = useRef(), strip = useRef();
  const opener = useRef();
  const nav=useWorldNavigation({
    objectMode,objectTool,setObjectTool,linked,
    gl,s,v,local,frame,view,ready,world,setWorld,clean,playing,selection,choose,planMode,setPlanMode,locks,up,
    commit,replaceShot,stop,say,revert,addPreset,closePanel:()=>{open('');clearFeedback();},
  });
  const dragLocked = active!=='slide'&&toolLocked(k, local, active);
  const [Glyph, baseTitle, baseHint] = tools[active];
  const pinnedDrag = k.aimLock && active === 'head';
  const title = pinnedDrag ? 'Orbit target' : baseTitle;
  const hint = pinnedDrag ? pinnedHint : baseHint;
  const pinName = k.aimLock && objectLabel(s, framing.lockedIndex);
  const activeDigit = shortcutText(framing.keys[active].slice(0,1));
  const selected = view !== 'clean' && selection != null && objectLabel(s, selection);
  const {keys}=framing;
  const locked = toolLocked(k, local, 'zoom');
  const min = (k.keys?.length ?? 0) + 2, max = Math.round(60 * fpsExact(s.fps));
  function duration(delta) {
    const change = secondsToFrame(Math.abs(delta), s.fps) * Math.sign(delta);
    editShot({ frameCount: clamp(k.frameCount + change, min, max) });
  }
  function flash(tool, spot) {
    clearTimeout(timer.current);
    mark(spot); show(tool);
    timer.current = setTimeout(() => {show('');mark(null);}, 1000);
  }
  function clearFeedback() {
    clearTimeout(timer.current);
    show(''); mark(null);
  }
  useEffect(() => () => clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    if (!playing && !clean) return;
    open(''); clearFeedback();
  }, [playing, clean]);
  useLayoutEffect(() => {
    open(''); clearFeedback(); drag.current = null; scroll.current = null; touch.current = null; setMoving(false);
  }, [k.id, view]);
  useLayoutEffect(() => {
    if (!panel || !opener.current) return;
    const popup = strip.current.querySelector('.vp-pop');
    const first = popup.querySelector('[data-tool][aria-pressed=true]:enabled, select, input[type=range]:enabled')
      ?? popup.querySelector('[data-tool]:enabled, button:enabled');
    first?.focus({preventScroll:true});
  }, [panel]);
  function toggle(id, event) {
    opener.current = event.detail === 0 ? event.currentTarget : null;
    stop();
    clearFeedback();
    open(panel === id ? '' : id);
  }
  function close() {
    open('');
    (opener.current ?? el.current)?.focus({preventScroll:true});
    opener.current = null;
  }
  useEffect(() => {
    function outside(e) {
      if (panel && !strip.current?.contains(e.target)) open('');
    }
    function shortcut(e) {
      // The workspace intercepts Backspace/Delete in capture to prevent
      // browser history navigation. Inside a numeric transform they edit it.
      const erase = nav.editing && nav.axisKey && ['Backspace','Delete'].includes(e.key);
      if ((!erase && e.defaultPrevented) || e.repeat || drag.current ||
          e.isComposing || e.keyCode === 229 || e.key === 'Process' || e.key === 'Dead') return;
      const command = cameraCommand(e,keys);
      const tool = shortcutTool(e,keys);
      const aiming = ['aim','lock','left','center','right','ground','eye','high','overhead'].includes(command);
      const objectKey=selection!=null&&(!command&&['KeyG','KeyR','KeyS','KeyX','KeyY','KeyZ'].includes(e.code)||nav.axisKey);
      const navigation=objectKey||e.code?.startsWith('Numpad')||e.code==='Home'||e.key==='Escape'||(!command&&e.code==='Digit0');
      if (!aiming && !tool && !navigation && command !== 'clean' && command !== 'expand') return;
      const target = e.target === document ? document.activeElement : e.target;
      const editing = target?.isContentEditable || target?.closest?.(
        'input:not([type=range]), textarea, select, [role=textbox], [role=searchbox], [role=spinbutton], [role=combobox]');
      if (editing && !(panel && e.key === 'Escape')) return;
      if (strip.current?.closest('fieldset:disabled') ||
          Array.from(document.querySelectorAll('dialog[open], [aria-modal=true]')).some(node => node.getClientRects().length)) return;
      if (!panel && navigation && nav.shortcut(e)) {
        e.preventDefault();
        return;
      }
      if (e.code?.startsWith('Numpad')) return;
      if (e.key === 'Escape') {
        if (panel) close();
        else if (clean) hide(false);
        else if (expanded) expand(false);
        else { choose(null); clearFeedback(); }
      } else if (command === 'clean') hide(!clean);
      else if (command === 'expand') {
        if (clean) hide(false);
        expand(clean || !expanded);
      } else if (aiming && !clean && (!panel || panel === 'aim')) {
        if (command === 'aim') framing.aimAt();
        else if (['left','center','right'].includes(command)) framing.lockAt(framing.index,command);
        else if (command !== 'lock') framing.height(command);
        else if (k.aimLock) framing.release();
        else framing.lockAt(framing.index, 'center');
        if (panel) close();
      } else if (tool && !clean && (!panel || panel === 'tool')) {
        if(objectMode)exitObjects();
        if (tool!=='slide'&&toolLocked(k, local, tool)) {
          say(ui(tools[tool][1])+' · '+ui('Linked to the first key by the camera rig'));
        } else {
          setTool(tool);
          if (world) setWorld(false);
          if (panel) close();
          flash('tool');
        }
      } else return;
      e.preventDefault();
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', shortcut);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', shortcut);
    };
  });

  // A wheel burst is one undo step. Keep wheel events inside the picture so
  // scrolling the inspector or the letterbox never changes the lens.
  useLayoutEffect(() => {
    const canvas = el.current;
    function wheel(e) {
      if (world || clean || playing || drag.current || !e.deltaY || e.defaultPrevented) return;
      e.preventDefault();
      if(objectMode){nav.zoom(clamp(-e.deltaY*.002,-.45,.45));return;}
      if (locked) { open('lens'); return; }
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
      const scale = e.ctrlKey ? 0.01 : e.shiftKey ? 0.0006 : 0.002;
      const last = scroll.current, now = performance.now();
      const same = last && last.frame === frame && now - last.time < 400 && last.mm === v.focal;
      const amount = clamp(-e.deltaY * unit * scale, -0.45, 0.45);
      const mm = zoomLens(v.focal, amount);
      if (mm === v.focal) return;
      const group = same ? last.group : {};
      scroll.current = {group, time:now, frame, mm};
      editCamera({mm}, k, group);
      flash('zoom');
    }
    canvas.addEventListener('wheel', wheel, {passive:false});
    return () => canvas.removeEventListener('wheel', wheel);
  });

  function subjectPoint() {
    const who = selection === ACTOR ? 'actor' : selection === MAIN_PROP ? 'prop' : selection === POSTER ? 'sign' : 'moving';
    return focusPoint(s, who, frame / (startAt(s)-1), selection);
  }
  function focusSelected() {
    const depth = subjectPoint().reduce((z, n, j) => z + (n - v.at[j]) * v.forward[j], 0);
    if (depth <= 0) return say(ui('Center the object in frame first.'));
    editCamera(focusAt(depth));
    flash('focus');
  }
  function centerSelected() {
    framing.aimAt(selection, 'center');
    flash('focus', {x:0, y:0});
  }
  function startDrag(e) {
    if (e.button !== 0 || !e.isPrimary || clean) return;
    if(objectMode){
      const point=gatePoint(e,el.current);
      nav.pickObject(e,point&&gl.current?.select(point.x,point.y)?.index);
      return;
    }
    stop();
    clearFeedback();
    scroll.current = null;
    const canvas = e.currentTarget;
    canvas.dataset.pointer = '';
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(e.pointerId);
    const {width, height} = canvas.getBoundingClientRect();
    drag.current = {id:e.pointerId, x:e.clientX, y:e.clientY, width, height, v, active, moved:false};
  }
  function move(e) {
    const g = drag.current;
    if (!g || g.id !== e.pointerId || clean) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx,dy) < 4) return;
    if (!g.moved) {
      g.moved = true;
      touch.current = null;
      if (dragLocked) { open('tool'); return; }
      setMoving(true);
    }
    if (dragLocked) return;
    if(g.active==='slide'){
      // Defer detachment until the drag threshold so a click still just picks.
      if(!g.freeShot){
        g.freeShot=freeRig(s,k,local);
        g.startView=cameraAt(s,g.freeShot,local/(k.frameCount-1));
      }
      const x=dx/g.width,y=dy/g.height;
      const straight=e.shiftKey;
      editCamera({...g.startView.key,...planeSlide(g.startView,straight&&Math.abs(dx)<Math.abs(dy)?0:x,
        straight&&Math.abs(dx)>=Math.abs(dy)?0:y)},g.freeShot);
      return;
    }
    // Just selecting a subject or pressing 1 must never change the rig.
    // Convert only on an actual drag at a key where the rail blocks orbit.
    const freeHead = g.active === 'head' && k.aimLock && toolLocked(k, local, 'orbit');
    if (freeHead) say(ui('Switched to Free to orbit the locked subject.'));
    const shot = freeHead ? setCameraMode(k, 'manual') : k;
    editCamera(dragCamera(g.active, g.v, dx / g.width, dy / g.height, shot.mode === 'manual'), shot);
  }
  function endDrag(e) {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    drag.current = null;
    setMoving(false);
    if (e.type !== 'pointerup' || g.moved || clean || Math.hypot(e.clientX-g.x,e.clientY-g.y)>=4) return;
    const point = gatePoint(e, el.current);
    const hit = point && gl.current?.select(point.x,point.y);
    choose(hit?.index ?? null);
    if (e.pointerType !== 'touch' || !hit) { touch.current = null; return; }
    const previous = touch.current;
    const now = performance.now();
    if (previous && previous.index === hit.index && now - previous.time < 350 &&
        Math.hypot(previous.x-e.clientX, previous.y-e.clientY) < 18) {
      touch.current = null;
      focusSurface(hit, point);
    } else touch.current = {time:now, index:hit.index, x:e.clientX, y:e.clientY};
  }
  function focusSurface(hit, point) {
    editCamera(focusAt(hit.depth));
    choose(hit.index);
    flash('focus',point);
  }
  function doubleClick(e) {
    if (clean || objectMode || e.button !== 0 || e.nativeEvent.sourceCapabilities?.firesTouchEvents) return;
    const point = gatePoint(e,el.current);
    const hit = point && gl.current?.select(point.x,point.y);
    if (hit) focusSurface(hit, point);
  }
  function drop(e) {
    if (clean) return;
    const id = e.dataTransfer.getData(presetType);
    const point = gatePoint(e, el.current);
    if (!id || !point) return;
    e.preventDefault();
    const floor = gl.current?.floorPoint(point.x,point.y);
    if (floor) addPreset(id,{x:round(floor.x),z:round(floor.z)});
    else {
      addPreset(id,{x:round(v.target[0]+point.x*v.d*0.5),z:round(v.target[2])});
      say(ui('Placed near the aim point. Use Plan to adjust depth.'));
    }
  }

  const trigger = (id, label) => ({
    type:'button', 'data-vp':id, 'aria-label':label, title:label, 'aria-expanded':panel===id,
    onClick:event => toggle(id, event),
  });
  const instructions = ui('Click to select · Double-click to focus · Scroll to zoom');
  const display = moving ? active : feedback;
  return <>
    <div className="strip vp-strip" ref={strip}>
      <label className="vp-shot" title={shotTitle(k,i)}>
        <span>CAM </span>{num(i)}
        <ChevronDown size={12}/>
        <select value={i} aria-label={ui('Choose shot')} onChange={e => {
          open('');
          if (e.target.value === 'add') addShot?.();
          else pick(+e.target.value);
        }}>
          {s.shots.map((o,j) => <option key={o.id} value={j}>{num(j)} · {shotTitle(o,j)}</option>)}
          <option value="add" disabled={!addShot}>＋ {ui('Add next shot')}</option>
        </select>
      </label>
      {objectMode ? <>
        <Icon Icon={Camera} data-vp="camera-control" data-pinned={!!k.aimLock} data-lock-index={framing.lockedIndex}
          title={pinName?ui('Camera controls')+' · '+ui('Locked on {0}',pinName):ui('Camera controls')}
          label={ui('Camera controls')} onClick={exitObjects}/>
        {selection!=null&&<ObjectTools tool={objectTool} change={setObjectTool} compact/>}
        <span className="obj-vp-name" title={selected||ui('Select object')}>{selected||ui('Select object')}</span>
      </> : <>
      {selection!=null&&<Icon Icon={Box} data-vp="object-control" label={ui('Object controls')} onClick={()=>{open('');setObjectTool('position');}}/>}
      {nav.visible?<WorldTools nav={nav} changeUp={changeUp}/>:<>
      <button {...trigger('tool',shortcutHint(keys[active],ui('Drag the picture')+' · '+ui(title)).title)} className="vp-motion"
        data-active-tool={active}>
        {dragLocked ? <LockKeyhole size={16}/> : <Glyph size={16}/>}<span>{ui(title)}</span>
        {activeDigit&&<kbd aria-hidden="true">{activeDigit}</kbd>}<ChevronDown size={12}/>
      </button>
      <button type="button" className="ic vp-hand" data-vp="plane" aria-pressed={active==='slide'}
        aria-label={ui('Move in the image plane')} {...shortcutHint(keys.slide,ui('Drag parallel to the picture. Releases the camera lock.'))}
        onClick={()=>{stop();open('');setTool('slide');flash('tool');el.current?.focus({preventScroll:true});}}>
        <Hand size={16}/>
      </button>
      </>}
      <button {...trigger('aim',shortcutHint([...keys.aim,...keys.lock],pinName ? ui('Locked on {0}', pinName) + ' · ' + anchorLabel(k.aimLock.anchor) : ui('Camera framing')).title)}
        className="vp-aim-button" data-pinned={!!k.aimLock} data-lock-index={framing.lockedIndex}>
        {k.aimLock ? <LockKeyhole size={15}/> : <Crosshair size={16}/>}
        <span>{pinName || ui('Aim')}</span>
      </button>
      </>}
      {expanded && <Icon Icon={Undo2} data-vp="undo" label={ui('Undo')} disabled={!canUndo} onClick={revert}/>}
      <span className="grow"/>
      {!objectMode&&<><button {...trigger('lens',ui('Lens')+' · '+round(v.focal,1)+' mm · '+ui('Aperture'))} className="vp-value">
        <Aperture size={16}/><b>{round(v.focal,1)} mm</b>
        <span className="vp-fstop">ƒ/{fmt(v.fstop,1)}</span>
      </button>
      <button {...trigger('focus',ui('Focus')+' · '+fmt(v.focus)+' m')} className="vp-value">
        <Focus size={16}/><span>{fmt(v.focus)} m</span>
      </button>
      <div className="vp-length">
        <Icon Icon={Minus} data-vp="decrease" label={ui('Shorten shot by one second')} disabled={k.frameCount<=min}
          onClick={() => duration(-1)}/>
        <button {...trigger('duration',ui('Shot duration'))}><Clock3 size={15}/><b>{round(shotSeconds(s,k))} s</b></button>
        <Icon Icon={Plus} data-vp="increase" label={ui('Extend shot by one second')} disabled={k.frameCount>=max}
          onClick={() => duration(1)}/>
      </div>
      </>}
      <Icon Icon={Image} data-vp="save" label={ui('Save this frame')} onClick={() => { open(''); save(); }}/>
      <Icon Icon={EyeOff} data-vp="clean" label={ui('Hide controls')} {...shortcutHint(keys.clean,ui('Hide controls'))}
        onClick={() => hide(true)}/>
      <Icon Icon={expanded ? Minimize2 : Maximize2} data-vp="expand" {...shortcutHint(keys.expand,expanded ? ui('Restore layout') : ui('Expand viewport'))}
        label={expanded ? ui('Restore layout') : ui('Expand viewport')} onClick={() => expand(!expanded)}/>
      {panel && <CameraTools {...{panel, tool:active, setTool, close, s, k, v, local, framing, editCamera, editShot,
        changeMode, selected, focusSelected, centerSelected, selection, choose, view}}/>}
    </div>
    <div className="viewport" ref={nav.root} tabIndex={-1} data-world-view={nav.visible} {...nav.events}
      onPointerDown={e=>{
        // Captured gizmo drags end with a click on this container. Only a
        // press that started in the empty margins should clear selection.
        if (!clean&&!nav.visible&&e.target===e.currentTarget&&e.button===0) { choose(null); clearFeedback(); }
      }}
      onClick={()=>{if(clean)hide(false);}}>
      <canvas ref={nav.canvas} className="world-canvas" data-testid="world-monitor" hidden={!nav.visible}
        aria-label={ui('World view')} tabIndex={nav.visible?0:-1} data-tool={nav.tool} data-grab={nav.grabbing}
        data-side={nav.pose?.side||''} data-ortho={nav.pose?.ortho}
        {...nav.stageEvents}/>
      {(nav.editing||nav.visible&&!objectMode)&&!playing&&!nav.crop&&<WorldHandles nav={nav}/>}
      {nav.axisKey&&nav.editing&&!playing&&<output className="vp-readout" data-object-axis={nav.axisKey.name}>
        {nav.mode==='size'?ui('Size'):nav.mode==='rotation'?ui('Rotation'):ui('Move')} · {nav.axisKey.name} {nav.digits}
        {nav.mode==='size'?'×':nav.mode==='rotation'?'°':' m'}
      </output>}
      <div className="vp-gate" style={{'--ratio':size.width/size.height,...nav.gateStyle}}>
        <canvas ref={el} aria-label={ui('Camera preview')} data-testid="camera-lab-monitor" data-set-ready={ready}
          tabIndex={nav.visible?-1:0} title={clean || nav.visible ? undefined : objectMode ? ui('Select object')+' · G / R / S' : ui(hint)+' '+instructions}
          onDragOver={e => {
            if (!clean && e.dataTransfer.types.includes(presetType)) {
              e.preventDefault();
              e.dataTransfer.dropEffect='copy';
            }
          }} onDrop={drop}
          onBlur={e => { delete e.currentTarget.dataset.pointer; }}
          onPointerDown={startDrag} onPointerMove={move} onPointerUp={endDrag}
          onLostPointerCapture={endDrag} onPointerCancel={endDrag} onDoubleClick={doubleClick}/>
        {nav.visible&&<button type="button" className="world-inset" data-world="monitor"
          aria-label={ui('Camera view')} title={ui('Click for camera · Drag to move · Scroll to resize')} {...nav.insetEvents}>
          <span>CAM {num(i)}</span></button>}
        <div className="vp-box" ref={marker} data-index={markerIndex} aria-hidden="true">
          <span>{selected || pinName}</span>
        </div>
        {!clean && !playing && focusSpot && <i className="vp-focus-spot"
          style={{left:(1+focusSpot.x)*50+'%',top:(1-focusSpot.y)*50+'%'}}/>}
      </div>
      {!clean && (!playing||nav.visible) && <ViewportNavigation nav={nav}/>}
      {!clean && !nav.visible && !playing && (display ? <output className="vp-readout">
        {display === 'tool' ? ui(title) : readout(v,display)}</output>
        : v.warnings.length > 0 && <span className="warn">{v.warnings.map(w => ui(w)).join(' · ')}</span>)}
      {clean && <button type="button" className="vp-restore" data-vp="restore" {...shortcutHint([...keys.clean,'Escape'],ui('Show controls'))}
        aria-label={ui('Show controls')} onClick={() => hide(false)}><Eye size={16}/>{shortcutHint(keys.clean,ui('Show controls')).title}</button>}
    </div>
  </>;
}
