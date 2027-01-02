import { createLocalId } from '../../lib/localId';
import { kit, placeItem, sceneArt, swapItem, targetIndex } from '../../models/setPresets';
import {SceneDialog} from '../bloodshot/SceneDialog';
import { GuideDialog } from './GuideDialog';
import { presetName, projectModels } from './SetLibrary';
import { AgentContext, useAgentTools } from '../agent/agentBridge';
import { BlockoutReview } from './BlockoutReview';
import { blockoutContext, prepareBlockout } from './blockoutCamera';
import { useCameraPanels } from './CameraPanels';
import { CameraViewport } from './CameraViewport';
import { ObjectControls } from './ObjectControls';
import { controlFrames, moveControlKey, personAt, poseAt, putControlKey, rotationAt } from '../../models/objectTransform';
import { axisPreference } from './worldView';
import { MAIN_PROP, POSTER, centerOn } from './cameraPicking';
import { CameraFraming } from './CameraFraming';
import { aimIndex, aimPoint, heightShot, lockFor, releaseAim } from './cameraAim';
import { fetchModelBytes, modelURLs, readModel } from './setRenderer';
import { clearLoaded, parseProp } from './props';
import { ui } from '../../i18n';
import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import {
  Aperture,
  Camera,
  Box,
  Map,
  Download,
  Undo2,
  Film,
  FolderOpen,
  FileJson,
  Play,
  Pause,
  Repeat2,
  StepForward,
  StepBack,
  Info,
  X,
  Layers,
  ChevronRight,
  Plus,
  Copy,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Settings2,
  Grid2x2,
  WandSparkles,
  ShoppingCart,
  Plane,Car,PersonStanding,
} from 'lucide-react';
import { cameraAt, bake, readSceneFile } from './camera';
import { useCameraShortcuts } from '../useEditorShortcuts';
import { shortcutHint,shortcutText } from '../../models/shortcutCatalog';
import { cameraCommand } from '../../models/workspaceShortcuts';
import { CameraTimeline } from './CameraTimeline';
import { applyCameraMove, channelLocked, editCameraChannel } from '../../models/cameraMotion';
import {
  startAt,
  timelineAt,
  frames,
  clamp,
  round,
  passes,
  modes,
  shotTitle,
  shotSeconds,
  arrangeShots,
  cameraPoints,
  putCameraKey,
  setCameraMode,
  moveCameraKey,
  deleteCameraKey,
  retimeCameraShot,
  removePrimitive,
  guideDimensions,
  MAX_CAMERA_SHOTS,
  MAX_WORKSHOP_SCENES,
  validateCameraScene,
} from '../../models/cameraLab';
import { timelineTimecode } from '../../models/sequence';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { fpsExact, frameToSeconds } from '../../models/timebase';
import { player } from './view';
import { Icon, CameraControls, Props, num, objectLabel } from './controls';
import { Plan, PlanKeys } from './Plan';
import { alignPositionKeys, centreAt, positionFrames, putPosition, removePosition } from '../../models/stageMotion';
import { addShape } from './blocks';
import { publishCamera, saveFile } from './publish';
import gnmLicense from './LICENSE-GNM.txt?raw';

function Dialog({ title, close, children, locked = false }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const node = ref.current;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="lab-modal"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) close();
      }}
    >
      <div className="bar">
        <h2>{title}</h2>
        <span className="grow" />
        <Icon Icon={X} label={ui('Close')} disabled={locked} onClick={close} />
      </div>
      {children}
    </dialog>
  );
}
const passHint = {
  guide: 'Basic shapes',
  wire: 'Wireframe',
  clean: 'Clean set',
  depth: 'Relative depth',
  ids: 'Colors by category',
  look: 'Local detail preview',
};
const toBytes = (data) => Uint8Array.from(atob(data.split(',').at(-1)), (c) => c.charCodeAt(0));
function dataUrl(bytes) {
  const r = new FileReader();
  return new Promise((ok, no) => {
    r.onerror = () => no(r.error);
    r.onload = () => ok(r.result);
    r.readAsDataURL(new Blob([bytes]));
  });
}

export function SceneEditor({
  initialShot,views, onOpenShortcuts, studio,assets,presets,setPresets,
  s,
  edit,
  scenes,
  insert,
  create,
  removeScene,
  selectScene,
  projectId,
  prepare,
  onSent,
  full,
  rendering,
  starter,
}) {
  const el = useRef(),
    gl = useRef(),
    tick = useRef(),
    timer = useRef(),
    abort = useRef(),
    undo = useRef([]),
    side = useRef(),
    marker = useRef(),
    gesture = useRef(),
    retiming = useRef();
  const fileInput = useRef(),
    modelInput = useRef(), objectInput=useRef(),
    dragShot = useRef(),
    strip = useRef();
  const [pass, setPass] = useState('guide'),
    [tab, setTab] = useState('camera');
  const [now, go] = useState(()=>startAt(s,Math.max(0,s.shots.findIndex(k=>k.id===initialShot)))),
    [playing, setPlay] = useState(false),
    [selection, choose] = useState(null),
    [expanded, expand] = useState(false),
    [clean, hide] = useState(false),
    [thumbs, setThumbs] = useState({});
  const keys = useCameraShortcuts();
  const timelineObject=tab==='props' && selection!=null;
  const panels = useCameraPanels(expanded, clean,timelineObject);
  const [toast, note] = useState(''),
    [popup, show] = useState(''),
    [job, report] = useState(null),
    [error, failure] = useState(''),
    [canUndo, enableUndo] = useState(false);
  const agentHost=React.useContext(AgentContext);
  const [draft,setDraft]=useState();
  const [bloodshot,openBloodshot]=useState(false);
  const [groupList, groupSel] = useState([]);
  const [planMode, setPlanMode] = useState('camera');
  const [locks,lock] = useState([false,false,false]);
  const [world,setWorld] = useState(false);
  const [objectTool,setObjectTool]=useState('position');
  const [linked,setLinked]=useState(true);
  const tool=objectTool==='pose'&&!personAt(s,selection)?'position':objectTool;
  function objectMode(next) {
    stop();
    setTab('props');
    setObjectTool(next);
    if(pass==='clean')setPass('guide');
    if(!expanded&&!panels.inspector.visible)panels.showInspector();
  }
  const [up, setUp] = useState(() => {
    try { return localStorage.getItem(axisPreference) === 'Y' ? 'Y' : 'Z'; }
    catch { return 'Z'; }
  });
  function changeUp(axis) {
    setUp(axis);
    try { localStorage.setItem(axisPreference,axis); }
    catch { /* Keep the current display basis for this window. */ }
  }
  const models = React.useMemo(() => projectModels(assets, projectId), [assets, projectId]);
  const [importing, setImporting] = useState(false);
  const total = startAt(s),
    frame = clamp(now, 0, total - 1),
    { i, k, t, first, last } = timelineAt(s, frame);
  const local = frame - first;
  const v = cameraAt(s, k, t),
    size = guideDimensions(s);
  const lockedIndex = k.aimLock && aimIndex(s, k.aimLock);
  // The pinned subject remains visible when a plan tool grabs the camera.
  const markerIndex = selection ?? (tab === 'map' ? lockedIndex : null);
  const live = useRef();
  live.current = { s, k, t, pass };
  const time = (n) => timelineTimecode(frameToSeconds(n, s.fps), s.fps, s.dropFrame);
  const say = (msg) => {
    note(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => note(''), 4400);
  };
  const stop = () => {
    cancelAnimationFrame(tick.current);
    setPlay(false);
  };
  const dialog = (p) => {
    stop();
    show(p);
  };
  const changePass = (p) => {
    stop();
    setPass(p);
  };
  function at(f) {
    stop();
    go(f);
  }
  function pick(idx, where = 'start') {
    const shot = s.shots[idx];
    if (idx !== i && shot?.aimLock && tab!=='props') choose(aimIndex(s, shot.aimLock));
    at(where === 'start' ? startAt(s, idx) : startAt(s, idx + 1) - 1);
  }
  function play(one = false) {
    if (!gl.current) return;
    if (playing) {
      stop();
      return;
    }
    const begin = one ? first : frame >= total - 1 ? 0 : frame,
      end = one ? last : total - 1,
      anchor = performance.now();
    stop();
    setPlay(true);
    go(begin);
    const advance = (now) => {
      const next = Math.min(end, begin + Math.max(0, Math.floor(((now - anchor) * fpsExact(s.fps)) / 1000)));
      go(next);
      if (next >= end) {
        setPlay(false);
        return;
      }
      tick.current = requestAnimationFrame(advance);
    };
    tick.current = requestAnimationFrame(advance);
  }
  useLayoutEffect(() => {
    try {
      gl.current = player(el.current);
    } catch (e) {
      failure(ui('Could not start WebGL 2') + ' · ' + e.message);
    }
    return () => {
      cancelAnimationFrame(tick.current);
      clearTimeout(timer.current);
      abort.current?.abort();
      gl.current?.dispose();
      gl.current = null;
    };
  }, []);
  const [setState,readySet]=useState({signature:'',error:''});
  const posterURLs=sceneArt(studio,s,assets);
  const signature=JSON.stringify([projectId,s.id,s.glbUrl,modelURLs(s),posterURLs]);
  const modelLoaded=!!s.glbUrl&&setState.signature===signature&&!setState.error;
  useEffect(()=>{
    if(!gl.current)return;
    const controller=new AbortController();
    gl.current.prepareSet(s,posterURLs,projectId,controller.signal).then(()=>{
      if(!controller.signal.aborted)readySet({signature,error:''});
    }).catch(e=>{
      if(!controller.signal.aborted){readySet({signature,error:e.message});say(ui(e.message));}
    });
    return ()=>controller.abort();
  },[signature,projectId]);
  const lookReady = s.set === 'cinema' && (s.prop.type !== 'glb' || modelLoaded);
  const view = pass === 'look' && !lookReady ? 'guide' : pass;
  live.current.pass = view;
  useLayoutEffect(() => {
    if (!gl.current || abort.current) return;
    try {
      gl.current.resize(size);
      gl.current.render(s, k, t, view);
    } catch (e) {
      if (view !== 'guide') {
        say(ui(e.message));
        setPass('guide');
      } else failure(e.message);
    }
  }, [s, view, frame,setState]);
  // The box lives on the DOM gate, never on the render or export canvas.
  useLayoutEffect(() => {
    const node = marker.current;
    if (!node) return;
    const box = !playing && !clean && !job && markerIndex != null && gl.current?.bounds(markerIndex);
    node.hidden = !box;
    if (!box) return;
    for (const [key, value] of Object.entries(box)) node.style[key] = value * 100 + '%';
    node.style.setProperty('--left', box.left * 100 + 'cqw');
    node.style.setProperty('--top', box.top * 100 + 'cqh');
  }, [s, view, frame, setState, markerIndex, playing, clean, !!job]);
  useLayoutEffect(() => {
    if (side.current) side.current.scrollTop = 0;
  }, [tab,tab==='props'?selection:null]);
  useEffect(() => {
    const container = strip.current,
      node = container?.children[i];
    if (!node) return;
    if (
      node.offsetLeft < container.scrollLeft ||
      node.offsetLeft + node.offsetWidth > container.scrollLeft + container.clientWidth
    )
      container.scrollLeft = node.offsetLeft - Math.max(0, (container.clientWidth - node.offsetWidth) / 2);
  }, [k.id, i, panels.animatic.visible, panels.animatic.value, panels.inspector.visible, panels.inspector.value]);
  // Work in small batches so a long board never blocks a scrub or camera drag.
  useEffect(() => {
    if (playing || job || !gl.current) return;
    let timer,
      step = 0;
    const list = [i, ...s.shots.map((_, j) => j).filter((j) => j !== i)];
    const work = () => {
      const g = gl.current;
      if (!g || abort.current) return;
      try {
        g.resize(guideDimensions(s, 300));
        const next = {};
        for (let count = 0; count < 4 && step < list.length; count++) {
          const shot = s.shots[list[step++]];
          g.render(s, shot, 0.5, view);
          next[shot.id] = g.frame();
        }
        setThumbs((old) => ({ ...old, ...next }));
        if (step < list.length) timer = setTimeout(work, 50);
      } finally {
        const current = live.current;
        g.resize(guideDimensions(current.s));
        g.render(current.s, current.k, current.t, current.pass);
      }
    };
    timer = setTimeout(work, Object.keys(thumbs).length ? 300 : 10);
    return () => clearTimeout(timer);
  }, [s, view, playing, !!job,setState]);
  const commit = (next, newFrame = frame, index = selection, group = gesture.current) => {
    stop();
    if (!group || undo.current.at(-1)?.group !== group) {
      undo.current.push({ s, frame, selection, pass, group });
      if (undo.current.length > 70) undo.current.shift();
    }
    enableUndo(true);
    go(clamp(newFrame, 0, startAt(next) - 1));
    choose(index === POSTER && next.set !== 'cinema' ? null : index);
    edit(next);

    if (next.set === 'empty' && pass === 'look') setPass('guide');
  };
  function revert() {
    stop();
    const h = undo.current.pop();
    if (!h) return;
    enableUndo(undo.current.length > 0);
    edit(h.s);
    go(h.frame);
    choose(h.selection);
    setPass(h.pass);
    groupSel([]);
  }
  function patch(p) {
    commit({ ...s, ...p });
  }
  function replaceShot(shot, target = local, group, index = selection) {
    if (shot === k) return;
    const source = shot.frameCount === k.frameCount ? s : retiming.current?.s ?? s;
    const next = { ...source, shots: source.shots.map((o, j) => (j === i ? shot : o)) };
    commit(shot.frameCount === k.frameCount ? next : alignPositionKeys(next),
      first + clamp(target, 0, shot.frameCount - 1), index, group);
  }
  function editShot(part) {
    if (part.frameCount !== undefined) {
      // Retime from the initial key spacing throughout a slider gesture.
      const source = retiming.current ?? { k, local };
      const shot = retimeCameraShot(source.k, part.frameCount);
      const idx = source.k.keys?.findIndex((p) => p.frame === source.local) ?? -1;
      const to =
        idx < 0
          ? Math.round((source.local * (shot.frameCount - 1)) / (source.k.frameCount - 1))
          : shot.keys[idx].frame;
      replaceShot(shot, to);
    } else replaceShot({ ...k, ...part });
  }
  function editCamera(part, source = k, group) {
    if (source === k && Object.entries(part).every(([field, value]) => v.key[field] === value)) return;
    replaceShot(putCameraKey(source, local, { ...v.key, ...part }), local, group);
  }
  // On a cut, framing controls belong to the incoming shot's saved target.
  // Selecting another object within that shot still leaves the lock intact.
  useLayoutEffect(() => {
    if (lockedIndex != null && tab === 'camera') choose(lockedIndex);
  }, [k.id]);
  const aimSelection = selection ?? lockedIndex ?? aimIndex(s, k);
  function lockAt(index, anchor) {
    const aimLock = lockFor(s, index, anchor);
    if (!aimLock) return;
    if (lockedIndex === index && k.aimLock?.anchor === anchor) return choose(index);
    replaceShot({ ...k, aimLock }, local, undefined, index);
    if (view === 'clean') setPass('guide');
  }
  function aimAt(index = aimSelection, anchor = k.aimLock?.anchor) {
    if (k.aimLock) return lockAt(index, anchor);
    const point = aimPoint(s, frame, index);
    if (!point) return;
    const next = putCameraKey(k, local, { ...v.key, ...centerOn(v, point) });
    replaceShot(next, local, undefined, index);
    if (view === 'clean') setPass('guide');
  }
  const release = () => replaceShot(releaseAim(s,k,local));
  const framing = {
    s, k, v, keys, index: aimSelection, lockedIndex, choose, aimAt, lockAt, release,
    height: (level) => {
      const point = v.lockPoint ?? aimPoint(s, frame, aimSelection);
      if (point) replaceShot(heightShot(s, k, local, point, level));
    },
  };
  function addKey(at = local) {
    if (cameraPoints(k).some((p) => p.frame === at)) return;
    const pose = cameraAt(s, k, at / (k.frameCount - 1)).key;
    replaceShot(putCameraKey(k, at, pose), at);
  }
  function setCurve(point, curve) {
    const p = cameraPoints(k).find((p) => p.frame === point);
    if (p) replaceShot(putCameraKey(k, point, { ...p.key, curve }));
  }
  const setMain = (part) => patch({ prop: { ...s.prop, ...part },
    ...(part.type && s.propControl?.size && {propControl:{...s.propControl,size:undefined}}) });
  function editExtra(index, patches) {
    if (!s.extras[index]) return;
    const old = s.extras[index],
      affected = s.extras.filter((x, j) => j === index || (old.group && x.group === old.group));
    const changes = {};
    for (const [field, lo, hi] of /** @type {[string, number, number][]} */ ([
      ['x', -10, 10],
      ['y', 0, 6],
      ['z', -5, 14],
      ['dx', -10, 10],
      ['dy', -6, 6],
      ['dz', -10, 10],
    ])) {
      if (!(field in patches)) continue;
      const min = Math.max(
        ...affected.map((o) => Math.max(lo - o[field], ['y', 'dy'].includes(field) ? -o.y - o.dy : -100)),
      );
      const max = Math.min(...affected.map((o) => hi - o[field]));
      changes[field] = clamp(patches[field] - old[field], min, max);
    }
    patch({
      extras: s.extras.map((x, j) => {
        if (!affected.includes(x)) return x;
        const item = j === index ? { ...x, ...patches } : { ...x };
        for (const [field, delta] of Object.entries(changes)) item[field] = round(x[field] + delta, 4);
        return item;
      }),
    });
  }
  function addPreset(id,point) {
    if(s.extras.length>=48)return say(ui('Each scene supports up to 48 objects.'));
    const archive=models.find(m=>m.id===id);
    if(archive)return void addProjectModel(archive,point);
    const preset=[...presets,...kit].find(p=>p.id===id);
    if(preset)placePreset(preset,presetName(preset),point);
  }
  function placePreset(preset,name,point) {
    let n=1, label=name;
    label=label.slice(0,80);
    while(s.extras.some(p=>p.name===label))label=name.slice(0,74)+' '+(++n);
    const p=placeItem(preset,label,s.extras.length,point);
    commit({...s,extras:[...s.extras,p]},frame,s.extras.length);
    groupSel([]);setPass('guide');
    setObjectTool('position');
  }
  function add(shape) {
    if (s.extras.length >= 48) return say(ui('Each scene supports up to 48 objects.'));
    commit({ ...s, extras: [...s.extras, {...addShape(shape, s.extras.length),id:createLocalId()}] }, frame, s.extras.length);
    setObjectTool('position');
    setPass('guide');
    groupSel([]);
  }
  function clone() {
    if (s.extras.length >= 48) return say(ui('Object limit reached.'));
    const p = s.extras[selection];
    if (!p) return;
    const extra = {
      ...p,
      id:createLocalId(),tags:p.tags?.slice(),name:p.name?(p.name.slice(0,72)+' '+(s.extras.length+1)):undefined,
      group: 0,
      x: round(clamp(p.x + (p.x > 8 ? -1 : 1) * Math.min(p.w + 0.16, 1.75), -10, 10)),
    };
    commit({ ...s, extras: [...s.extras, extra] }, frame, s.extras.length);
  }
  function remove() {
    if (selection == null || selection < 0) return;
    if (s.shots.some(sh => sh.aimLock?.subject === 'moving' && targetIndex(s,sh.aimLock) === selection))
      say(ui('Camera lock released because its subject was removed.'));
    else if (s.shots.some((sh) => sh.subject === 'moving' && targetIndex(s,sh) === selection))
      say(ui('The target was removed. The camera now follows the main prop.'));
    commit(removePrimitive(s, selection), frame, null);
    groupSel([]);
  }
  function groupSelected() {
    const used = s.extras.map((b) => b.group);
    let id = 1;
    while (used.includes(id)) id++;
    const root = s.extras[groupList[0]];
    patch({
      extras: s.extras.map((x, j) =>
        groupList.includes(j)
          ? {
              ...x,
              group: id,
              dx: root.dx,
              dy: Math.max(-Math.min(...groupList.map((z) => s.extras[z].y)), root.dy),
              dz: root.dz,
            }
          : x,
      ),
    });
    groupSel([]);
    say(ui('Grouped. Move any member to set the path.'));
  }
  useEffect(() => {
    const key = (e) => {
      if(['Backspace','Delete'].includes(e.key) && el.current?.closest('.camera-lab')?.querySelector('[data-object-axis]'))return;
      const command=cameraCommand(e,keys);
      if (
        !command || e.isComposing || e.keyCode===229 || (e.repeat&&!['previousFrame','nextFrame'].includes(command)) ||
        job ||
        popup ||
        importing ||
        e.defaultPrevented ||
        document.querySelector('dialog[open]') || el.current?.closest('fieldset:disabled') ||
        Array.from(document.querySelectorAll('[aria-modal=true]')).some(node=>node.getClientRects().length) ||
        e.target.isContentEditable ||
        e.target.closest?.('.vp-pop') ||
        (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) &&
          !(command === 'key' && e.target.type === 'range'))
      )
        return;
      if (command === 'undo') {
        e.preventDefault();
        revert();
        return;
      }
      if (command === 'play' && !(e.code === 'Space' && e.target.closest?.('button,.floor [role=button]'))) {
        e.preventDefault();
        play();
        return;
      }
      if(!clean && tab==='props' && selection!=null &&
         (command==='key'||command==='remove'&&e.target.closest?.('.plan-key-track'))) {
        e.preventDefault();
        const u=frame/(total-1),removeKey=command==='remove';
        if(tool==='pose'||tool==='rotation') {
          if(controlFrames(s,selection,tool).includes(frame)===removeKey) {
            const next=removeKey?moveControlKey(s,selection,tool,frame):putControlKey(s,selection,frame,tool,
              tool==='pose'?poseAt(s,selection,u):rotationAt(s,selection,u));
            if(next!==s)commit(next);
          }
        }else if((tool==='position'||tool==='size') && positionFrames(s,selection).includes(frame)===removeKey) {
          const next=removeKey?removePosition(s,selection,frame):putPosition(s,selection,frame,centreAt(s,selection,u),true);
          if(next!==s)commit(next);
        }
        return;
      }
      if (!clean && (tab === 'map' || (world && tab!=='props')) && selection != null && !e.target.closest?.('.lab-time') && (command === 'key' || command === 'remove')) {
        e.preventDefault();
        if (command === 'remove') {
          const next = removePosition(s, selection, frame);
          if (next !== s) commit(next);
        } else if (!positionFrames(s, selection).includes(frame)) {
          commit(putPosition(s, selection, frame, centreAt(s, selection, frame / (total - 1)), true));
        }
        return;
      }
      if (!clean && (tab === 'map' || world) && selection == null && command === 'remove' && !e.target.closest?.('.lab-time')) {
        e.preventDefault();
        replaceShot(deleteCameraKey(k, local));
        return;
      }
      if (!clean && command === 'key') {
        e.preventDefault();
        if (!e.repeat) addKey();
        return;
      }
      if (e.target.closest?.('.time-rail, .motion-graph, .plan-key-track, .floor .handle, .world-move, [role="separator"]')) return;
      if (command === 'previousFrame' || command === 'nextFrame') {
        e.preventDefault();
        at(clamp(frame + (command === 'nextFrame' ? 1 : -1), 0, total - 1));
      }
      if (!clean && tab === 'props' && selection != null && selection >= 0 && command === 'remove') {
        e.preventDefault();
        remove();
      }
    };
    const up = () => {
      retiming.current = null;
      gesture.current = null;
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  });
  function arrange(action, from = i) {
    const result = arrangeShots(s, from, action);
    commit(result.scene, result.frame);
    setTab('camera');
  }
  async function storeModel(bytes) {
    if(!gl.current)throw Error('Camera preview closed.');
    const shape=await parseProp(bytes);
    const dims=shape.sz.toArray();
    clearLoaded(shape);
    if(!gl.current)throw Error('Camera preview closed.');
    const response=await fetch('/api/projects/'+encodeURIComponent(projectId)+'/generation-reference',
      {method:'POST',headers:{'Content-Type':'model/gltf-binary'},body:bytes});
    if(!response.ok)throw Error('Could not save the GLB in this project.');
    return {dims,url:(await response.json()).url};
  }
  // Each placement keeps an immutable, content-addressed Camera Lab copy.
  // Replacing one instance leaves other copies and camera targets intact.
  async function addProjectModel(archive,point,replace) {
    if(importing||abort.current||!gl.current)return;
    stop();
    setImporting(true);
    try {
      const standalone=archive.url.endsWith('.glb');
      const bytes=await fetchModelBytes(standalone?archive.url:'/api/seed3d/preview?url='+encodeURIComponent(archive.url),
        standalone?archive.digest:undefined);
      if(!gl.current||live.current.s!==s)return;
      const {dims,url}=await storeModel(bytes);
      if(!gl.current||live.current.s!==s)return;
      if(replace===MAIN_PROP){
        const next={...s,prop:{...s.prop,type:'glb'},glbUrl:url,glbDims:dims};
        validateCameraScene(next);
        commit(next,frame,MAIN_PROP);setPass(s.set==='cinema'?'look':'guide');
        return;
      }
      if(replace>=0){
        const original=s.extras[replace];
        if(original)editExtra(replace,swapItem(original,'glb',url));
        return;
      }
      // Model authoring units vary. Start at a useful blocking scale without stretching the mesh.
      const scale=1.6/Math.max(...dims);
      const size=dims.map(value=>Math.max(.01,value*scale));
      placePreset({...archive,size,modelUrl:url},archive.name,point);
    } catch(e) {
      if(gl.current)say(ui('Cannot open ·')+' '+ui(e.message).slice(0,130));
    } finally {
      setImporting(false);
    }
  }
  /** @param {boolean | 'object'} [glb] */
  async function openFile(e, glb = false) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || importing || abort.current) return;
    stop();
    setImporting(true);
    try {
      if (file.size > (glb ? 16 : 128) * 1024 * 1024) throw Error('File too large.');
      const doc = glb ? null : JSON.parse(await file.text()),
        next = glb ? structuredClone(s) : readSceneFile(doc);
      if(glb==='object'){
        const original=s.extras[selection];
        if(!original)return;
        const {url}=await storeModel(new Uint8Array(await file.arrayBuffer()));
        if(!gl.current||live.current.s!==s)return;
        editExtra(selection,swapItem(original,'glb',url));
        setPass('guide');return;
      }
      if(!glb){
        const slots=next.extras.filter(p=>p.kit==='glb');
        if(slots.some(p=>!p.id||!Array.isArray(doc.objectsGLB)||!doc.objectsGLB.some(model=>model.ids?.includes(p.id))))
          throw Error('The scene is missing its embedded GLB model.');
        const ready=new Set();
        for(const entry of doc.objectsGLB??[]){
          if(!Array.isArray(entry.ids)||!entry.ids.length||entry.ids.length>slots.length||
              entry.ids.some(id=>ready.has(id)||!slots.some(p=>p.id===id))||
              typeof entry.data!=='string'||entry.data.length>22370000)throw Error('Choose a Camera Lab .previs.json file.');
          const {url}=await storeModel(toBytes(entry.data));
          for(const id of entry.ids){ready.add(id);slots.find(p=>p.id===id).modelUrl=url;}
        }
      }
      if (glb || doc?.sceneGLB) {
        const bytes = glb ? new Uint8Array(await file.arrayBuffer()) : toBytes(doc.sceneGLB);
        const {dims,url}=await storeModel(bytes);
        if (!gl.current) return;
        next.glbUrl=url;
        next.glbDims=dims;
        if (glb) {
          next.prop.type = 'glb';
          next.set = 'cinema';
        }
      }
      validateCameraScene(next);
      if (!gl.current) return;
      if (glb) {
        commit(next, frame, MAIN_PROP);
        setPass('look');
        say(ui('GLB saved. View the model in Blockout or Look.'));
      } else insert(next);
    } catch (e) {
      if (gl.current) say(ui('Cannot open ·') + ' ' + ui(e.message).slice(0, 130));
    } finally {
      setImporting(false);
    }
  }
  async function send(target,placement,includeSound) {
    if (abort.current) return;
    stop();
    show('');
    note('');
    const g = gl.current;
    if (!g) return;
    try {
      if (target === 'scene') {
        if (s.glbUrl && !modelLoaded) throw Error('Wait for the GLB to load.');
        /** @type {ReturnType<typeof bake> & {sceneGLB?: string, objectsGLB?: {ids: string[], data: string}[]}} */
        const doc = bake(s);
        if (s.glbUrl) doc.sceneGLB = await dataUrl(await readModel(s.glbUrl,projectId));
        for(const url of modelURLs(s)){
          const data=url===s.glbUrl?doc.sceneGLB:await dataUrl(await readModel(url,projectId));
          (doc.objectsGLB??=[]).push({ids:s.extras.filter(p=>p.modelUrl===url).map(p=>p.id),data});
        }
        if(JSON.stringify(doc).length>124*1024*1024)throw Error('File too large.');
        saveFile(JSON.stringify(doc), 'Camera-Lab.previs.json', 'application/json');
        return;
      }
      if(setState.signature!==signature) throw Error('Wait for the set to load.');
      if(setState.error)throw Error(setState.error);
      if (target === 'still') {
        saveFile(toBytes(g.frame()), 'Frame-' + frame + '.jpg', 'image/jpeg');
        return;
      }
      if (target === 'mesh') {
        saveFile(await g.saveProp(s), 'Proxy.glb', 'model/gltf-binary');
        return;
      }
      const signal = (abort.current = new AbortController()).signal;
      const next = await publishCamera({
        scene: s,
        selected: k,
        pass: view,
        target,placement,includeSound,
        projectId,
        canvas: el.current,
        render: (...args) => {
          if (g.lost()) throw Error('WebGL disconnected. Reload the saved scene to try again.');
          g.render(...args);
        },
        prepare,
        signal,
        report,
      });
      if (next) onSent(next, target, placement);
      else say(ui('Video saved.'));
    } catch (e) {
      if (gl.current)
        say(abort.current?.signal.aborted ? ui('Render canceled') : ui(String(e?.message || e)));
    } finally {
      abort.current = null;
      if (gl.current) {
        report(null);
        g.resize(size);
        g.render(s, k, t, view);
      }
    }
  }
  const subjectLabel=objectLabel(s,aimSelection);
  const shotLabel=shotTitle(k,i)+' · '+subjectLabel;
  const cameraBrief=React.useMemo(()=>playing?undefined:blockoutContext(s,frame,scenes.length,selection,up),
    [s,frame,scenes.length,playing,selection,up]);
  useAgentTools({
    director:cameraBrief&&{context:cameraBrief,preview:proposal=>{
      const preview=prepareBlockout(s,frame,proposal,selection);
      setDraft(preview);
      dialog('blockout');
    }},
    area:'Camera Lab',priority:3,label:playing?ui('Playing'):shotLabel+' · '+time(frame),
    summary:playing?'':[
      shotLabel, time(frame), Math.round(v.focal*100)/100+' mm',
      ui('Camera height')+' '+Math.round(v.at[1]*100)/100+' m',
      k.aimLock&&ui('Locked on {0}',objectLabel(s,lockedIndex))+' · '+k.aimLock.anchor,
    ].filter(Boolean).join(' · '),
    revision:[s,k.id,playing,playing?undefined:frame,selection,pass,expanded,clean,tab,up],
    blocked:!!(job||popup||importing||error||el.current?.closest('fieldset:disabled')),
    actions:playing?{play:stop}:{
      ...(lockFor(s,aimSelection,'center')&&{
        aim:()=>aimAt(aimSelection),lock:()=>lockAt(aimSelection,'center'),
        left:()=>lockAt(aimSelection,'left'),right:()=>lockAt(aimSelection,'right'),
      }),
      ...(k.aimLock&&{unlock:release}),
      ...(v.lockPoint||aimPoint(s,frame,aimSelection)?{
        ground:()=>framing.height('ground'),eye:()=>framing.height('eye'),
        high:()=>framing.height('high'),overhead:()=>framing.height('overhead'),
        height:value=>framing.height(Number(value)),
      }:{}),
      ...(!channelLocked(k,local,'mm')&&{lens:value=>editCamera({mm:Number(value)})}),
      duration:value=>{
        const frameCount=Math.round(Number(value)*fpsExact(s.fps));
        if(frameCount<(k.keys?.length??0)+2)throw Error('Too few frames');
        editShot({frameCount});
      },
      ...(!cameraPoints(k).some(p=>p.frame===local)&&{key:()=>addKey()}),
      ...(canUndo&&{undo:revert}),
      ...(s.shots.length<MAX_CAMERA_SHOTS&&{addShot:()=>arrange('add'),duplicateShot:()=>arrange('duplicate')}),
      ...(i>0&&{prevShot:()=>pick(i-1)}),...(i+1<s.shots.length&&{nextShot:()=>pick(i+1)}),
      ...(frame>0&&{previousFrame:()=>at(frame-1)}),...(frame+1<total&&{nextFrame:()=>at(frame+1)}),
      start:()=>at(0),end:()=>at(total-1),play:()=>play(),
      expand:()=>expand(!expanded),clean:()=>hide(!clean),resetPanels:panels.reset,
    },
  });
  const handler = {
    s,studio,presets,setPresets,models,addPreset,say,loadObject:()=>objectInput.current.click(),
    swapModel:id=>{
      const model=models.find(m=>m.id===id);
      if(model&&(selection===MAIN_PROP||s.extras[selection]))void addProjectModel(model,undefined,selection);
    },
    aimAt,
    framingControls: <CameraFraming {...framing}/>,
    follow: () => k.aimLock ? lockAt(selection, k.aimLock.anchor)
      : editShot({ subject: 'moving', fixedPivot: undefined, targetIndex: selection, targetId: s.extras[selection]?.id }),
    k,
    i,
    frame,
    patch,
    selection,
    choose,
    editShot,
    local,
    current: v.key,
    editCamera,
    changeMode: (mode) => replaceShot(setCameraMode(k, mode)),
    cue: (move) =>
      replaceShot(
        applyCameraMove(k, local, v.key, move),
        k.keys?.find((p) => p.frame > local)?.frame ?? k.frameCount - 1,
      ),
    pick,
    setMain,
    editExtra,
    commit, seek: at, stop, addKey, planMode, setPlanMode, locks, lock, up, showCameraKeys: !panels.keys.visible,
    openPlan: () => { stop(); setTab('map'); },
    openObjectAgent:agentHost?()=>{stop();void agentHost.open('toggle','object');}:undefined,
    objectPanel:selection!=null&&<ObjectControls {...{s,k,selection,frame,local,commit,seek:at,stop,say,choose,up,
      locks,eye:v.at,tool,setTool:setObjectTool,linked,setLinked,changeUp,showKeys:!panels.keys.visible}}/>,
    glbLoaded: modelLoaded,
    loadGlb: () => modelInput.current?.click(),
    add,
    remove,
    clone,
    split: () => editExtra(selection, { group: 0 }),
    focusStep: (t) => at(Math.round(first + t * (last - first))),
  };
  const atLimit = s.shots.length >= MAX_CAMERA_SHOTS;
  const addTemplate = (kind) => {
    show('');
    create(kind);
  };
  if (error)
    return (
      <div className="p-6 text-sm text-amber-200" role="alert">
        {ui(error)}
      </div>
    );
  return (
    <div
      className="camera-lab"
      data-testid="camera-lab"
      data-expanded={expanded}
      data-clean={clean}
      onPointerDownCapture={(e) => {
        if (!e.isPrimary) return;
        if (e.target.type === 'range' && e.target.closest('.lab-duration')) retiming.current = { s, k, local };
        gesture.current = e.target.type === 'range' || e.target.closest?.('.handle,canvas') ? {} : null;
      }}
    >
      <header className="lab-head">
        {views ?? <h2>
          <Aperture size={21} />
          Camera Lab
        </h2>}
        <select
          aria-label={ui('Choose scene')}
          value={s.id}
          onChange={(e) => {
            stop();
            selectScene(e.target.value);
          }}
        >
          {scenes.map((scene, index) => (
            <option key={scene.id} value={scene.id}>
              {scene.title.trim() || ui('Scene') + ' ' + num(index)}
            </option>
          ))}
        </select>
        <Icon Icon={Settings2} label={ui('Scene settings')} onClick={() => dialog('scene')} />
        <button type="button" data-tip="" aria-label={ui('New scene')} onClick={() => dialog('new')} disabled={scenes.length >= MAX_WORKSHOP_SCENES}>
          <Plus size={17} />
          <span className="sr-only">{ui('New scene')}</span>
        </button>
        {agentHost&&<button type="button" className="bo-direct" data-testid="open-blockout" data-tip={ui('Draft scene with Agent')}
          aria-label={ui('Draft scene with Agent')} onClick={()=>{stop();void agentHost.open('toggle',true);}}>
          <WandSparkles size={16}/><span>{ui('Draft scene')}</span>
        </button>}
        <span className="grow" />
        <span className="live">
          <i />
          {ui('Local · 0 credits')}
        </span>
        <input
          type="file"
          ref={fileInput}
          accept=".json"
          hidden
          aria-label={ui('Camera Lab scene file')}
          onChange={(e) => openFile(e)}
        />
        <input type="file" ref={objectInput} accept=".glb" hidden aria-label={ui('GLB object file')} onChange={e=>openFile(e,'object')}/>
        <input
          type="file"
          ref={modelInput}
          accept=".glb"
          hidden
          aria-label={ui('GLB prop file')}
          onChange={(e) => openFile(e, true)}
        />
        <Icon
          Icon={FolderOpen}
          label={ui('Open scene file')}
          disabled={scenes.length >= MAX_WORKSHOP_SCENES}
          onClick={() => {
            stop();
            fileInput.current?.click();
          }}
        />
        <Icon Icon={Undo2} label={ui('Undo')} {...shortcutHint(keys.undo,ui('Undo'))} disabled={!canUndo} onClick={revert} />
        <Icon Icon={Download} label={ui('Export files')} onClick={() => dialog('export')} />
        <button type="button" className="primary" onClick={() => dialog('send')}>
          <Film size={16} />
          {ui('Send to Animatic')}
          <ChevronRight size={15} />
        </button>
      </header>
      <nav aria-label={ui('Camera view')}>
        {Object.entries(passes).map(([p, name]) => (
          <button
            key={p}
            data-tip={ui(passHint[p])}
            aria-pressed={view === p}
            disabled={p === 'look' && !lookReady}
            onClick={() => changePass(p)}
          >
            {ui(name)}
          </button>
        ))}
        <span className="grow" />
        <small>
          {s.ratio} · {s.fps} fps
        </small>
        {panels.controls}
        <Icon Icon={Info} label={ui('About and examples')} onClick={() => dialog('about')} />
      </nav>
      <main ref={panels.ref} style={panels.style} data-side={panels.inspector.visible}
        data-board={panels.animatic.visible} data-keys={panels.keys.visible}>
        <div className="editor">
          <section className="player">
            <CameraViewport
              objectMode={tab==='props'} linked={linked} objectTool={tool} setObjectTool={objectMode} exitObjects={()=>setTab('camera')}
              {...{ el, gl, marker, markerIndex, s, k, v, size, i, local, frame, view, selection, choose, pick, addPreset, say,
                stop, playing, editCamera, editShot, framing, expanded, expand, clean, hide, canUndo, revert,
                planMode, setPlanMode, locks, up, changeUp, world, setWorld, commit, replaceShot }}
              addShot={atLimit ? undefined : () => arrange('add')}
              ready={setState.signature === signature && !setState.error}
              save={() => send('still')}
              changeMode={handler.changeMode}
            />
            <div className="transport">
              <Icon Icon={StepBack} label={ui('Previous frame')} {...shortcutHint(keys.previousFrame,ui('Previous frame'))} onClick={() => at(Math.max(0, frame - 1))} />
              <Icon
                Icon={playing ? Pause : Play}
                label={playing ? ui('Pause') : ui('Play scene')} {...shortcutHint(keys.play,ui('Play / Pause'))}
                onClick={() => play()}
              />
              <Icon
                Icon={StepForward}
                label={ui('Next frame')} {...shortcutHint(keys.nextFrame,ui('Next frame'))}
                onClick={() => at(Math.min(total - 1, frame + 1))}
              />
              <code>{time(frame)}</code>
              <input
                className="scrub"
                type="range"
                aria-label={ui('Scrub scene')}
                min={0}
                max={total - 1}
                value={frame}
                onChange={(e) => at(+e.target.value)}
                style={{ '--end': (frame / (total - 1)) * 100 + '%' }}
              />
              <code>{time(total)}</code>
              <Icon Icon={Repeat2} label={ui('Play shot from start')} onClick={() => play(true)} />
            </div>
            {panels.divider('keys')}
            {timelineObject ? (
              <section id="lab-keys" className="lab-time obj-timeline" aria-label={ui('Object keyframes')}>
                <PlanKeys {...{s,k,frame,local,target:selection,seek:at,commit,select:choose,stop}}
                  channel={tool==='size'?'position':tool} label={objectLabel(s,selection)+' · '+
                    (tool==='rotation'?ui('Rotation'):tool==='pose'?ui('Pose'):ui('Position'))}/>
              </section>
            ) : <CameraTimeline
              plan={tab !== 'camera' || world}
              addKeys={(tab !== 'camera' || world) && selection != null ? [] : keys.key}
              graph={panels.graph}
              setGraph={panels.setGraph}
              shot={k}
              frame={local}
              index={i}
              seek={(f) => at(first + f)}
              add={addKey}
              setValue={(f, field, n) => replaceShot(editCameraChannel(k, f, field, n), f)}
              remove={(f) => replaceShot(deleteCameraKey(k, f), f)}
              move={(from, to) => replaceShot(moveCameraKey(k, from, to), to)}
              setCurve={setCurve}
            />}
          </section>
          {panels.divider('animatic')}
          <section id="lab-animatic" className="board" data-compact={panels.animatic.value < 120} aria-label={ui('Camera shots')}>
            <div className="bar">
              <h2>{ui('Animatic')}</h2>
              <small>
                {s.shots.length} {s.shots.length === 1 ? ui('shot ·') : ui('shots ·')}{' '}
                {round(frameToSeconds(total, s.fps), 2)} {ui('s')}
              </small>
              <span className="grow" />
              <Icon
                Icon={ArrowLeft}
                label={ui('Move shot left')}
                disabled={i === 0}
                onClick={() => arrange(i - 1)}
              />
              <Icon
                Icon={ArrowRight}
                label={ui('Move shot right')}
                disabled={i === s.shots.length - 1}
                onClick={() => arrange(i + 1)}
              />
              <Icon
                Icon={Copy}
                label={ui('Duplicate shot')}
                disabled={atLimit}
                onClick={() => arrange('duplicate')}
              />
              <Icon
                Icon={Trash2}
                label={ui('Delete shot')}
                disabled={s.shots.length === 1}
                onClick={() => arrange('remove')}
              />
              <button
                type="button"
                className="add-shot"
                data-testid="camera-add-shot"
                disabled={atLimit}
                onClick={() => arrange('add')}
              >
                <Plus size={15} />
                {ui('Add shot')}
              </button>
            </div>
            <div className="cards" ref={strip}>
              {s.shots.map((shot, j) => (
                <button
                  type="button"
                  className="card"
                  data-shot-id={shot.id}
                  key={shot.id}
                  aria-pressed={j === i}
                  draggable
                  onDragStart={(e) => {
                    stop();
                    dragShot.current = j;
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', shot.id);
                  }}
                  onDragOver={(e) => {
                    if (dragShot.current != null) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = dragShot.current;
                    dragShot.current = null;
                    if (from != null && from !== j) arrange(j, from);
                  }}
                  onDragEnd={() => (dragShot.current = null)}
                  onClick={() => pick(j)}
                >
                  <div className="thumbnail">
                    {thumbs[shot.id] && <img draggable={false} alt="" src={thumbs[shot.id]} />}
                    <em>{num(j)}</em>
                  </div>
                  <span>
                    <b>{shotTitle(shot, j)}</b>
                    <small>
                      {round(shotSeconds(s, shot))}
                      {ui('s')}
                    </small>
                  </span>
                  <small className="camera-note">
                    {shot.subject === 'moving' ? ui('Tracking') : ui(modes[shot.mode])} · {shot.start.mm}
                    {shot.end.mm !== shot.start.mm && shot.mode !== 'dolly' ? ' → ' + shot.end.mm : ''} mm
                  </small>
                </button>
              ))}
              {!atLimit && i === s.shots.length - 1 && (
                <button type="button" className="next-shot" data-tip={ui('From last key')} onClick={() => arrange('add')}>
                  <Plus size={21} />
                  <b>{ui('Add next shot')}</b>
                </button>
              )}
              {starter && (
                <div className="lab-examples">
                  <small>{ui('Try a sample')}</small>
                  <button type="button" onClick={() => addTemplate('motion')}>
                    <Camera size={16} />
                    {ui('Camera moves')}
                  </button>
                  <button type="button" onClick={() => addTemplate('camera')}>
                    <Aperture size={16} />
                    {ui('Compare lenses')}
                  </button>
                  <button type="button" onClick={() => addTemplate('story')}>
                    <ShoppingCart size={16} />
                    {ui('Trolley · 3 shots')}
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
        {!panels.stacked && panels.divider('inspector')}
        <aside id="lab-inspector" ref={side} aria-label={ui('Shot inspector')} tabIndex={0}>
          <div className="buttons tabs">
            {[
              ['camera', 'Camera', Camera],
              ['props', 'Objects', Box],
              ['map', 'Plan', Map],
            ].map(([key, name, Sym]) => (
              <button
                key={key}
                aria-pressed={tab === key}
                onClick={() => {
                  stop();
                  setTab(key);
                  if(key==='props'&&pass==='clean')setPass('guide');
                }}
              >
                <Sym size={15} />
                {ui(name)}
              </button>
            ))}
          </div>
          {tab === 'camera' ? (
            <CameraControls {...handler} />
          ) : tab === 'props' ? (
            <>
              <Props {...handler} />
              {s.extras.length > 1 && (
                <details className="obj-options">
                  <summary><Layers size={15} style={{display:'inline'}}/> {ui('Group objects')}</summary>
                  <div className="multi">
                    {s.extras.map((q, j) => (
                      <button
                        key={j}
                        aria-pressed={groupList.includes(j)}
                        onClick={() =>
                          groupSel(
                            groupList.includes(j) ? groupList.filter((y) => y !== j) : [...groupList, j],
                          )
                        }
                      >
                        {q.name||num(j)}
                      </button>
                    ))}
                  </div>
                  <p className="hint">{ui("The group follows the first selected object's path.")}</p>
                  <button onClick={groupSelected} disabled={groupList.length < 2}>
                    {ui('Group')} {groupList.length} {ui('objects')}
                  </button>
                </details>
              )}
            </>
          ) : (
            <Plan {...handler} />
          )}
        </aside>
        {panels.stacked && panels.divider('inspector')}
      </main>
      {popup==='blockout'&&draft&&<BlockoutReview draft={draft} projectId={projectId} posters={posterURLs}
        stale={s!==draft.base||!!job||!!importing||(!draft.revision&&scenes.length>=MAX_WORKSHOP_SCENES)}
        dismiss={()=>{show('');setDraft(undefined);}}
        accept={()=>{
          if(s!==draft.base||job||importing)return;
          if(draft.revision){
            commit(draft.scene,draft.frame,selection,null);
            if(draft.object!=null)objectMode('position');
          }else insert(draft.scene);
          show('');setDraft(undefined);
        }}/>}
      {popup === 'new' && (
        <Dialog title={ui('New scene')} close={() => show('')}>
          <div className="buttons">
            {[[Plane,'air','Air pursuit'],[Car,'cars','Car chase'],[PersonStanding,'runners','On the run']].map(([Icon,id,title])=>
              <button key={id} type="button" data-template={id} onClick={()=>addTemplate(id)}>
                <Icon size={16}/>{ui(title)}
              </button>)}
          </div>
          {[
            ['empty', Grid2x2, 'Start with a grid', 'One shot · A scale figure and a box'],
            ['motion', Camera, 'Camera moves', 'Four keyframes · Pan, tilt, truck and dolly'],
            ['camera', Aperture, 'Compare lenses', 'Zoom · Dolly · Dolly Zoom'],
            ['story', ShoppingCart, 'Trolley · 3 shots', 'Nine objects moving continuously across cuts'],
            ['copy', Copy, 'Duplicate this scene', 'Keep all objects, cameras and shots'],
          ].map(([key, Sym, title, sub]) => (
            <button className="export" key={key} data-template={key} onClick={() => addTemplate(key)}>
              <Sym size={19} />
              <span>
                <b>{ui(title)}</b>
                <small>{ui(sub)}</small>
              </span>
              <ChevronRight size={15} />
            </button>
          ))}
        </Dialog>
      )}
      {popup === 'scene' && (
        <Dialog title={ui('Scene settings')} close={() => show('')}>
          <label className="lab-field">
            {ui('Scene name')}
            <input
              aria-label={ui('Scene name')}
              maxLength={100}
              value={s.title}
              placeholder={ui('Scene')}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <label className="lab-field">
            {ui('Location')}
            <input
              aria-label={ui('Location')}
              maxLength={100}
              value={s.place ?? ''}
              placeholder={s.set === 'cinema' ? ui('Saeng Dao Cinema') : ui('Studio')}
              onChange={(e) => patch({ place: e.target.value })}
            />
          </label>
          <label className="lab-field">
            {ui('Idea')}
            <input
              aria-label={ui('Scene idea')}
              maxLength={500}
              value={s.idea ?? ''}
              placeholder={ui('What happens in this scene?')}
              onChange={(e) => patch({ idea: e.target.value })}
            />
          </label>
          <div className="bar">
            <span>{ui('Night lighting')}</span>
            <span className="grow" />
            <ToggleSwitch
              label={ui('Night lighting')}
              checked={s.night}
              onChange={(night) => patch({ night })}
            />
          </div>
          <p>
            {s.shots.length} {s.shots.length === 1 ? ui('shot ·') : ui('shots ·')} {total} {ui('frames ·')}{' '}
            {s.fps} fps · {s.ratio}
          </p>
          <div className="buttons">
            <button
              disabled={scenes.length === 1}
              onClick={() => {
                show('');
                void removeScene();
              }}
            >
              <Trash2 size={15} />
              {ui('Delete scene')}
            </button>
            <button className="primary" onClick={() => show('')}>
              {ui('Done')}
            </button>
          </div>
        </Dialog>
      )}
      {popup === 'send' && (
        <Dialog title={ui('Send to Animatic')} close={() => show('')}>
          <p>
            <strong>{s.title || 'Camera Lab'}</strong> · {s.shots.length}{' '}
            {s.shots.length === 1 ? ui('shot ·') : ui('shots ·')} {time(total)} · {s.fps} fps
          </p>
          <GuideDialog {...{s,k,studio,assets,view,full,rendering,send}} thumb={thumbs[k.id]}/>
        </Dialog>
      )}
      {bloodshot && <SceneDialog projectId={projectId} camera={s} shotId={k.id} modelFor={gl.current?.modelFor}
        onClose={()=>openBloodshot(false)}/>}
      {popup === 'export' && (
        <Dialog title={ui('Export files')} close={() => show('')}>
          <p>
            {s.shots.length} {s.shots.length === 1 ? ui('shot ·') : ui('shots ·')} {ui(passes[view])} ·{' '}
            {size.width} × {size.height} · {s.fps} fps
          </p>
          {[
            ['movie', Film, 'Animatic · MP4', 'Guide video for the full scene'],
            ['shot', Camera, ui('Shot {0} only · MP4', num(i)), ui('{0} frames', frames(k))],
            ['scene', FileJson, 'Save scene and camera', '.previs.json file with per-frame camera data'],
            ['mesh', Box, 'Main prop · GLB', 'Primitive model at the chosen scale'],
          ].map(([key, Sym, title, sub]) => (
            <button className="export" key={key} data-export={key} onClick={() => send(key)}>
              <Sym size={19} />
              <span>
                <b>{ui(title)}</b>
                <small>{ui(sub)}</small>
              </span>
              <Download size={15} />
            </button>
          ))}
          <button type="button" className="export" data-testid="camera-bloodshot" disabled={bloodshot}
            onClick={()=>{show('');openBloodshot(true);}}>
            <Box size={19}/><span><b>{ui('Bloodshot Previs')}</b><small>{ui('Local scenes and saved sources')}</small></span>
          </button>
          {s.glbUrl && <p>{ui('The scene file includes a copy of the imported GLB.')}</p>}
        </Dialog>
      )}
      {popup === 'about' && (
        <Dialog title={ui('Workshop · Camera Lab')} close={() => show('')}>
          <h3>{ui('Camera preview')}</h3>
          <p>{ui('Click to select · Double-click to focus · Scroll to zoom')}</p>
          {onOpenShortcuts&&<button type="button" data-testid="camera-shortcuts" onClick={()=>{show('');onOpenShortcuts();}}>{ui('Camera Lab shortcuts')}</button>}
          <p>{ui('Expand viewport')} · {shortcutText(keys.expand)||'—'} · {ui('Hide controls')} · {shortcutText(keys.clean)||'—'}</p>
          <p>{ui('Double-click an object or press Enter to aim at this frame.')} {ui('Aim at selection')} · {shortcutText(keys.aim)||'—'} · {ui('Lock / unlock subject')} · {shortcutText(keys.lock)||'—'}</p>
          <p>{ui('Use the panel buttons to show or hide keyframes, Animatic and the shot inspector. Drag a divider to resize or double-click to reset it.')}</p>
          <h3>{ui('Animate a shot')}</h3>
          <p>
            {ui(
              'New scene → Camera moves opens a four-key example. Press Play to see how the camera and lens change between diamonds.',
            )}
          </p>
          <p>
            {ui(
              'Scrub the shot ruler and adjust the camera to add a keyframe. Drag a diamond to retime it. Use Alt + ← / → to move a focused key one frame. Delete removes an interior key. Drag the image to pan and tilt.',
            )}
          </p>
          <p>
            {ui(
              'Open Motion curves beside the easing menu. Choose a channel and drag a dot up or down to adjust that key. Use ↑ or ↓ for fine control.',
            )}
          </p>
          <p>
            {ui(
              'Easing applies to the highlighted interval. To combine moves, return to its first key and apply another preset. Lock off copies the camera pose to the next key.',
            )}
          </p>
          <p>
            {ui(
              'In Plan, drag a camera, aim point or object at two frames to create motion. Lock X, Y or Z, or hold Shift to move along one axis. Click a view, then scroll to zoom. The hand slides the camera parallel to the picture.',
            )}
          </p>
          <p>
            {ui(
              'Add a shot to continue from the last key. Duplicate a shot to keep all its keys. Drag cards or use the arrows on the Animatic bar to reorder shots. Press ⌘Z or Ctrl+Z to undo.',
            )}
          </p>
          <p>
            {ui(
              'Objects move across the entire scene. Check the timing at cuts after adding or retiming a shot. Each shot has its own camera keys.',
            )}
          </p>
          <p>
            {ui(
              'WebGL simulates a rectilinear lens and depth of field. Depth shows relative distance. IDs groups objects by color. Clean hides actors and props. Look adds detail to the cinema set.',
            )}
          </p>
          <p>
            Google GNM Body v4.0 preview · Copyright 2026 Google LLC. Modified vertex selection and skeletal
            approximation used in Look. https://huggingface.co/google/gnm-v4
          </p>
          <pre>{gnmLicense}</pre>
        </Dialog>
      )}
      {importing && (
        <Dialog title={ui('Opening file')} locked close={() => {}}>
          <p>{ui('Checking the model and scene locally…')}</p>
        </Dialog>
      )}
      {job && (
        <Dialog
          title={job.finishing ? ui('Saving') : ui('Rendering locally')}
          locked={job.finishing}
          close={() => abort.current?.abort()}
        >
          <p>
            {ui('Shot')} {num(job.index)} · {job.current} / {job.total} {ui('frames')}
          </p>
          <progress max={job.total} value={job.current} aria-label={ui('Frames rendered')} />
          <button className="long" disabled={job.finishing} onClick={() => abort.current?.abort()}>
            {ui('Cancel')}
          </button>
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
