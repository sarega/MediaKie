import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';
import { ui } from '../../i18n';
import { clamp, round } from '../../models/cameraLab';
import { ACTOR, MAIN_PROP } from '../../models/stageMotion';
import { presetType } from './SetLibrary';
import { moveInPlan, planPoint } from './planMotion';
import {
  alignCamera,
  axesFor,
  candidateFrame,
  frameScene,
  frameTarget,
  monitorCorner,
  observerCamera,
  opposite,
  orbitBy,
  orbitFromCamera,
  panBy,
  projectView,
  reverseView,
  viewSide,
  worldHandle,
  zoomBy,
} from './worldView';
import { worldRenderer } from './worldRenderer';
import { setCamera } from './camera';
import { adjustObject, alongAxis, ringAngle } from './objectGizmo';

// About 16 degrees for an 80-point horizontal drag in Blender's turntable.
const orbitRate = Math.PI / 900;
const fullFrame = { x: 0, y: 0, scale: 1 };
const sides = { 1: 'front', 3: 'right', 7: 'top' };
const ndc = (e, canvas) => {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) * 2) / r.width - 1, 1 - ((e.clientY - r.top) * 2) / r.height];
};
export function useWorldNavigation({
  gl,
  s,
  v,
  local,
  frame,
  view,
  ready,
  world,
  setWorld,
  clean,
  playing,
  selection,
  choose,
  planMode,
  setPlanMode,
  locks,
  up,
  commit,
  replaceShot,
  stop,
  say,
  revert,
  addPreset,
  closePanel,
  objectMode, objectTool, setObjectTool, linked,
}) {
  const root = useRef(null),
    canvas = useRef(null),
    renderer = useRef(null),
    drag = useRef(null);
  const [size, resize] = useState([800, 450]);
  const [light, setLight] = useState(false);
  const [pose, move] = useState(null);
  const [tool, setTool] = useState('orbit');
  const [preview, previewAlign] = useState(false);
  const [review, setReview] = useState(fullFrame);
  const [inset, positionInset] = useState({ x: 0, y: 1, scale: 1 });
  const [grabbing, grab] = useState('');
  const [axisKey,constrain]=useState(null);
  const [digits,typeNumber]=useState('');
  const mode=objectMode && objectTool!=='pose'?objectTool:'position';
  const editing=objectMode && selection!=null && !clean && view!=='clean';
  const clearAxis=()=>{constrain(null);typeNumber('');};
  useLayoutEffect(clearAxis,[selection,frame,up,objectMode,objectTool]);
  const [width, height] = size;
  const aspect = width / height;
  const visible = world && !clean;
  const target = selection ?? planMode;
  const insetWidth = Math.min(
    Math.min(0.26 * width, 0.36 * height * v.aspect, 260) * inset.scale,
    0.62 * height * v.aspect,
    0.55 * width,
  );
  const roomX = Math.max(1, width - insetWidth - 24 - Math.min(108, 0.2 * width));
  const roomY = Math.max(1, height - insetWidth / v.aspect - 24);
  // Pan and magnify the camera monitor for inspection. The render surface,
  // pick coordinates, lens, keyframes and output dimensions are unchanged.
  const inspecting = !world && !clean && (review.scale !== 1 || review.x !== 0 || review.y !== 0);
  const gateStyle = visible
    ? { width: insetWidth, left: 12 + inset.x * roomX, top: 12 + inset.y * roomY }
    : inspecting
      ? { transform: `scale(${review.scale}) translate(${100 * review.x}%,${100 * review.y}%)` }
      : {};
  const resetReview = () => setReview(fullFrame);
  const panReview = (from, dx, dy) => {
    const w = Math.min(width, height * v.aspect) * from.scale;
    setReview({
      ...from,
      x: clamp(from.x + dx / w, -0.45, 0.45),
      y: clamp(from.y + (dy * v.aspect) / w, -0.45, 0.45),
    });
  };
  const zoomReview = (from, amount) =>
    setReview({ ...from, scale: clamp(from.scale * Math.exp(amount), 0.35, 6) });
  const resizeInset = (amount) =>
    positionInset((p) => ({ ...p, scale: clamp(p.scale * Math.exp(amount), 0.65, 2.1) }));
  const crop = useMemo(
    () => (visible && preview && !playing ? candidateFrame(pose, aspect, v) : null),
    [pose, aspect, v.focal, v.gate, v.aspect, visible, preview, playing],
  );
  const camera = useMemo(() => pose && (crop?.camera ?? observerCamera(pose, aspect)), [pose, aspect, crop]);
  const position = visible || editing ? planPoint(s, target, frame) : null;
  const gateCamera = useMemo(()=>{
    if(visible||!objectMode)return null;
    const result=new PerspectiveCamera(45,v.aspect,.035,120);
    setCamera(result,v);
    return result;
  },[visible,objectMode,v]);
  const projectionCamera=visible?camera:gateCamera;
  function projectHandle(point) {
    if(!projectionCamera||!point)return null;
    if(visible)return worldHandle(projectionCamera,point,width,height);
    const w=Math.min(width,height*v.aspect)*review.scale,h=w/v.aspect;
    const p=worldHandle(projectionCamera,point,w,h);
    if(p){p.x+=(width-w)/2+review.x*w;p.y+=(height-h)/2+review.y*h;}
    return p;
  }
  const handle = projectHandle(position);
  const aim = visible && camera ? worldHandle(camera, planPoint(s, 'aim', frame), width, height) : null;
  const eye = visible && camera ? worldHandle(camera, v.at, width, height) : null;
  const base = () => pose ?? frameScene(s, frame, aspect);
  const activate = (next) => {
    closePanel();
    if (next) move(next);
    if (!world) setWorld(true);
  };
  const zoom = (amount) => (visible ? activate(zoomBy(base(), amount)) : zoomReview(review, amount));
  const pan = () => {
    if (visible) setTool(tool === 'pan' ? 'orbit' : 'pan');
    else resetReview();
  };
  function nudge(e) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.stopPropagation();
    e.preventDefault();
    const step = e.shiftKey ? 50 : 10;
    const x = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const y = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    if (visible) activate(panBy(base(), x, y, height));
    else panReview(review, x, y);
  }
  const select = (which) => {
    if (typeof which === 'number') choose(which);
    else {
      choose(null);
      setPlanMode(which);
    }
  };
  const switchView = () => {
    closePanel();
    if (world) setWorld(false);
    else activate(base());
  };
  const snap = (side, toggle = true) => {
    const next = viewSide(base(), side, toggle && visible);
    activate(next.fitted ? frameScene(s, frame, aspect, next) : next);
  };
  const fit = () => activate(frameScene(s, frame, aspect, pose ?? undefined));
  const centre = (which = target) => activate(frameTarget(base(), s, frame, which));
  const projection = () => activate(projectView(base()));
  const align = () => {
    if (!visible) return;
    previewAlign(false);
    if (pose.ortho) {
      say(ui('Switch to perspective to align the camera.'));
      return;
    }
    const shot = alignCamera(s, frame, pose);
    if (!shot) {
      say(ui('Move closer to the set before aligning the camera.'));
      return;
    }
    stop();
    replaceShot(shot, local, null, null);
    setPlanMode('camera');
    setWorld(false);
  };
  useLayoutEffect(() => {
    const area = root.current;
    const onResize = () => {
      const w = area.clientWidth,
        h = area.clientHeight;
      if (w && h) resize((prev) => (prev[0] === w && prev[1] === h ? prev : [w, h]));
    };
    const theme = () => setLight(document.documentElement.dataset.theme === 'light');
    const observer = new ResizeObserver(onResize);
    observer.observe(area);
    const changes = new MutationObserver(theme);
    changes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    onResize();
    theme();
    return () => {
      observer.disconnect();
      changes.disconnect();
    };
  }, []);
  useLayoutEffect(() => {
    if (!visible) previewAlign(false);
    else resetReview();
  }, [visible]);
  useLayoutEffect(() => {
    if (pose?.fitted) move(frameScene(s, frame, aspect, pose));
  }, [aspect]);
  // Reconsider placement on a new viewpoint only. Keyframe motion never
  // makes the monitor chase a moving subject. A manual move wins thereafter.
  const navigating = ['orbit', 'pan', 'zoom'].includes(grabbing);
  useLayoutEffect(() => {
    if (!visible || !camera || navigating || inset.pinned || playing || crop) return;
    const subject = (id) => worldHandle(camera, planPoint(s, id, frame), width, height);
    const corner = monitorCorner(
      [handle, eye, aim, subject(ACTOR), subject(MAIN_PROP)],
      insetWidth,
      insetWidth / v.aspect,
      roomX,
      roomY,
    );
    if (inset.x !== corner.x || inset.y !== corner.y) positionInset({ ...inset, ...corner });
  }, [visible, pose, navigating, width, height, v.aspect]);
  // SceneEditor paints the camera in a parent layout effect. Read its final
  // posed meshes after that paint, never from a thumbnail/export render.
  useEffect(() => {
    if (!visible || !camera || !gl.current) return;
    try {
      renderer.current ??= worldRenderer(canvas.current);
      renderer.current.render(gl.current.worldItems(), camera, v, width, height, up === 'Z', light, !!crop);
    } catch (e) {
      setWorld(false);
      say(ui('World view unavailable') + ' · ' + e.message);
    }
  }, [visible, camera, width, height, light, ready, up, s, frame, view]);
  useEffect(
    () => () => {
      renderer.current?.dispose();
      renderer.current = null;
    },
    [],
  );
  useLayoutEffect(() => {
    if (clean) {
      drag.current = null;
      grab('');
    }
  }, [clean]);
  useEffect(() => {
    const el = root.current;
    const wheel = (e) => {
      if (!visible || !e.deltaY || drag.current || el.closest('fieldset:disabled')) return;
      const monitor = e.target.closest('.world-inset');
      if (!monitor && e.target !== canvas.current) return;
      e.preventDefault();
      const factor = e.deltaMode === 1 ? 0.044 : e.deltaMode === 2 ? 0.33 : e.ctrlKey ? 0.008 : 0.002;
      const amount = clamp(-e.deltaY * factor, -0.6, 0.6);
      if (monitor) resizeInset(amount);
      else move((o) => zoomBy(o, amount));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [visible]);

  function step(index, n) {
    if (editing&&mode!=='position'){
      const sign=axesFor(up).find(a=>a.index===index)?.sign??1;
      const next=adjustObject(s,selection,frame,v.at,mode,mode==='size'&&linked?undefined:index,mode==='size'?1+n:n*100*sign);
      if(next!==s) commit(next,frame,selection,null);
      return;
    }
    if (locks[index]) return;
    const point = [...position];
    point[index] += axesFor(up).find((a) => a.index === index).sign * n;
    const next = moveInPlan(s, target, frame, point);
    if (next !== s) commit(next, frame, selection, null);
  }
  function begin(e, kind, detail = {}) {
    if (clean || drag.current || !e.isPrimary || e.button > 1 || root.current.closest('fieldset:disabled'))
      return;
    e.preventDefault();
    e.stopPropagation();
    closePanel();
    if (e.isTrusted) root.current.setPointerCapture(e.pointerId);
    root.current.focus({ preventScroll: true });
    const start = !world && kind === 'orbit' ? orbitFromCamera(s, frame, aspect, v) : base();
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      kind,
      start,
      previous: pose,
      wasWorld: world,
      review,
      inspecting: !world && (kind === 'pan' || kind === 'zoom'),
      data: s,
      at: frame,
      group: {},
      ...detail,
    };
  }
  function middle(e) {
    if (e.button === 1 || (e.button === 0 && e.altKey && e.target.tagName === 'CANVAS')) {
      begin(e, e.shiftKey ? 'pan' : e.ctrlKey || e.metaKey ? 'zoom' : 'orbit');
    }
  }
  function transform(e, which, axis) {
    if (e.button !== 0 || !e.isPrimary || drag.current) return;
    const point = planPoint(s, which, frame);
    const projected = projectHandle(point);
    const object=typeof which==='number'&&objectMode;
    if (object && axis==null && axisKey)axis=axisKey.index;
    if (!projected || (axis != null && locks[axis] && (!object||mode==='position'))) return;
    stop();
    select(which);
    if(object && (mode==='rotation'||mode==='size')) {
      const r=root.current.getBoundingClientRect(), cx=r.left+projected.x, cy=r.top+projected.y;
      const angle=mode==='rotation'&&axis!=null?ringAngle(projected,axis,e.clientX-cx,e.clientY-cy):null;
      const sign=axesFor(up).find(a=>a.index===axis)?.sign??1;
      begin(e,mode,{which,point,axis,projected,cx,cy,angle,sign,turn:0,eye:v.at});
    } else begin(e, 'translate', { which, point, axis, projected, rotation: projectionCamera.quaternion.clone() });
  }
  function pickObject(e,hit) {
    if(!objectMode||e.button!==0||!e.isPrimary)return false;
    if(axisKey && selection!=null)hit=selection;
    if(typeof hit==='number'){
      transform(e,hit);
      return true;
    }
    if(!visible) {
      stop();choose(null);return true;
    }
    return false;
  }
  function down(e) {
    if (e.button !== 0 || !e.isPrimary) return;
    if (tool === 'pan' || e.shiftKey) return begin(e, 'pan');
    const hit = renderer.current?.hit(...ndc(e, canvas.current));
    if(pickObject(e,hit))return;
    if(objectMode)return begin(e,'orbit',{pick:true,hit:null});
    if (hit === 'camera') return transform(e, 'camera');
    begin(e, 'orbit', { hit, pick: true });
  }
  function update(e) {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 3) return;
    if (!g.moved) {
      g.moved = true;
      grab(g.kind);
    }
    if (g.inspecting) {
      if (g.kind === 'pan') panReview(g.review, dx, dy);
      else zoomReview(g.review, (dx - dy) * 0.009);
    } else if (g.kind === 'inset') {
      positionInset({
        ...g.inset,
        pinned: true,
        x: clamp(g.inset.x + dx / roomX, 0, 1),
        y: clamp(g.inset.y + dy / roomY, 0, 1),
      });
    } else if(g.kind==='rotation'||g.kind==='size'){
      if(frame!==g.at)return;
      let amount;
      if(g.kind==='rotation'){
        const a=g.angle===null?null:ringAngle(g.projected,g.axis,e.clientX-g.cx,e.clientY-g.cy);
        if(a!==null){
          g.turn+=Math.atan2(Math.sin(a-g.angle),Math.cos(a-g.angle))*180/Math.PI;
          g.angle=a;
        }else if(g.angle===null)g.turn=(dx-dy)*g.sign*.65;
        amount=e.ctrlKey||e.metaKey?Math.round(g.turn/15)*15:g.turn*(e.shiftKey?.1:1);
      }else {
        const dir=g.projected.axes[g.axis];
        const dist=dir&&Math.hypot(dir.x,dir.y)>1e-4?g.sign*(dx*dir.x+dy*dir.y)/Math.hypot(dir.x,dir.y):dx-dy;
        amount=Math.exp(dist*(e.shiftKey?.001:.008));
      }
      const next=adjustObject(g.data,g.which,g.at,g.eye,g.kind,g.kind==='size'&&linked?undefined:g.axis,amount);
      if(next!==g.data||g.changed){
        g.changed=next!==g.data;
        commit(next,g.at,g.which,g.group);
      }
    } else if (g.kind === 'translate') {
      if (frame !== g.at) return;
      let to;
      if (g.axis != null) to = alongAxis(g.point, g.axis, g.projected, dx, dy);
      else {
        const d = new Vector3(dx, -dy, 0).divideScalar(g.projected.unit).applyQuaternion(g.rotation);
        // At exact top/front/side views a 90-degree rotation can still leave
        // floating point residue on the normal. Never key it as movement.
        to = g.point.map((p, i) =>
          locks[i] || Math.abs(d.getComponent(i)) < 1e-10 ? p : p + d.getComponent(i),
        );
      }
      const next = moveInPlan(g.data, g.which, g.at, to);
      if (next !== g.data || g.changed) {
        g.changed = next !== g.data;
        commit(next, g.at, typeof g.which === 'number' ? g.which : null, g.group);
      }
    } else if (g.kind === 'pan') activate(panBy(g.start, dx, dy, height));
    else if (g.kind === 'zoom') activate(zoomBy(g.start, (dx - dy) * 0.009));
    else activate(orbitBy(g.start, -dx * orbitRate, dy * orbitRate));
  }
  function cancel() {
    const g = drag.current;
    drag.current = null;
    grab('');
    if (!g) return;
    if (g.inspecting) setReview(g.review);
    else if (g.kind === 'inset') positionInset(g.inset);
    else if (['translate','rotation','size'].includes(g.kind)) {
      if (g.changed) revert();
    } else if (g.moved) {
      move(g.previous);
      setWorld(g.wasWorld);
    }
    if (root.current.hasPointerCapture(g.id)) root.current.releasePointerCapture(g.id);
  }
  function finish(e) {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    if (e.type !== 'pointerup') return cancel();
    update(e);
    drag.current = null;
    grab('');
    if(g.changed)clearAxis();
    if (g.moved) return;
    if (g.kind === 'inset') switchView();
    else if (g.side) snap(g.side);
    else if (g.pick) select(g.hit ?? 'camera');
    else if (g.kind === 'zoom' && g.button) zoom(0.24);
    else if (g.kind === 'pan' && g.button) pan();
  }
  function shortcut(e) {
    if (drag.current) {
      if (e.key === 'Escape') {
        cancel();
        return true;
      }
      return false;
    }
    if(!clean&&!playing&&selection!=null&&!e.ctrlKey&&!e.metaKey&&!e.altKey) {
      const key=({KeyG:'position',KeyR:'rotation',KeyS:'size'})[e.code];
      if(key&&!e.shiftKey){clearAxis();setObjectTool(key);return true;}
      if(editing) {
        const a=axesFor(up).find(a=>e.code==='Key'+a.name);
        if(a&&!e.shiftKey) {
          if(mode==='position'&&locks[a.index])say(ui('{0} is locked in Plan',a.name));
          else {constrain(axisKey?.index===a.index?null:a);typeNumber('');}
          return true;
        }
        if(axisKey){
          if(e.key==='Escape'){clearAxis();return true;}
          if(e.key==='Backspace'){typeNumber(digits.slice(0,-1));return true;}
          if(e.key==='Delete'){typeNumber('');return true;}
          if(/^[0-9.-]$/.test(e.key)){
            if(digits.length<9&&/^-?\d*\.?\d*$/.test(digits+e.key))typeNumber(digits+e.key);
            return true;
          }
          if(e.key==='Enter'){
            const n=Number(digits);
            if(digits&&Number.isFinite(n)){
              const next=adjustObject(s,selection,frame,v.at,mode,mode==='size'&&linked?undefined:axisKey.index,mode==='size'?n:n*axisKey.sign);
              if(next!==s)commit(next,frame,selection,null);
            }
            clearAxis();return true;
          }
        }
      }
    }
    if (e.key === 'Escape' && visible) {
      setWorld(false);
      return true;
    }
    if (e.key === 'Escape' && inspecting) {
      resetReview();
      return true;
    }
    if (clean || e.shiftKey || (e.ctrlKey && e.metaKey)) return false;
    const mod = e.ctrlKey || e.metaKey;
    const key = (e.code ?? '').replace(/^Numpad/, '');
    if (e.code === 'Digit0' && !mod && !e.altKey) {
      switchView();
      return true;
    }
    if (
      e.code === 'Home' &&
      (visible || inspecting) &&
      !mod &&
      !e.altKey &&
      !e.target.closest?.('input,.lab-time,.floor,.plan-key-track,[role=separator]')
    ) {
      if (visible) fit();
      else resetReview();
      return true;
    }
    if (!e.code?.startsWith('Numpad')) return false;
    if (e.code === 'NumpadDecimal' && !e.altKey && !mod && e.key !== 'Delete') {
      centre();
      return true;
    }
    if (['Add', 'Subtract'].includes(key) && !mod && !e.altKey) {
      zoom(key === 'Add' ? 0.23 : -0.23);
      return true;
    }
    if (key === '0' && mod && e.altKey && visible && e.key !== 'Insert') {
      align();
      return true;
    }
    if (e.altKey || !/^\d$/.test(e.key)) return false;
    if (sides[key]) snap(mod ? opposite[sides[key]] : sides[key], false);
    else if (mod) return false;
    else if (key === '0') switchView();
    else if (key === '5') projection();
    else if (key === '9') activate(reverseView(base()));
    else if (['2', '4', '6', '8'].includes(key)) {
      const step = Math.PI / 12;
      activate(
        orbitBy(
          base(),
          key === '4' ? -step : key === '6' ? step : 0,
          key === '2' ? -step : key === '8' ? step : 0,
        ),
      );
    } else return false;
    return true;
  }
  function drop(e) {
    const id = e.dataTransfer.getData(presetType);
    if (!id) return;
    e.preventDefault();
    const point = renderer.current?.floorPoint(...ndc(e, canvas.current));
    if (point && Math.abs(point.x) <= 10 && point.z >= -5 && point.z <= 14)
      addPreset(id, { x: round(point.x), z: round(point.z) });
    else say(ui('Drop on the stage floor or use Plan.'));
  }
  return {
    root,
    canvas,
    mode,editing,axisKey,digits,pickObject,objectMode,
    visible,
    tool,
    setTool,
    grabbing,
    pose,
    up,
    locks,
    target,
    camera,
    width,
    height,
    handle,
    aim,
    eye,
    crop,
    previewAlign,
    rotation: visible && camera ? camera.quaternion.toArray() : v.rot,
    align,
    select,
    step,
    switchView,
    snap,
    fit,
    centre,
    projection,
    begin,
    transform,
    shortcut,
    gateStyle,
    pan,
    nudge,
    zoom,
    resetReview,
    reviewScale: inspecting ? review.scale : null,
    insetEvents: {
      onPointerDown: (e) => begin(e, 'inset', { inset }),
      onClick: (e) => {
        if (!e.detail) switchView();
      },
      onKeyDown: (e) => {
        if (['+', '=', '-'].includes(e.key)) {
          e.preventDefault();
          resizeInset(e.key === '-' ? -0.16 : 0.16);
        }
      },
    },
    events: {
      onPointerDownCapture: middle,
      onPointerMove: update,
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
      onAuxClick: (e) => {
        if (e.button === 1) e.preventDefault();
      },
    },
    stageEvents: {
      onPointerDown: down,
      onDoubleClick: () => centre(),
      onDrop: drop,
      onDragOver: (e) => {
        if (e.dataTransfer.types.includes(presetType)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      },
    },
  };
}
