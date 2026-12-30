import React from 'react';
import {
  ArrowUp,
  Box,
  Camera,
  Crosshair,
  Focus,
  Hand,
  LocateFixed,
  Orbit,
  Scan,
  Video,
  ZoomIn,
} from 'lucide-react';
import { ui } from '../../i18n';
import { displayShortcut } from '../../models/shortcutCatalog';
import { axesFor, directionInView, handleArrows, opposite } from './worldView';
import { ringPath } from './objectGizmo';
import './worldViewport.css';

const sideName = (side) =>
  ({
    front: ui('Front view'),
    back: ui('Back view'),
    right: ui('Right view'),
    left: ui('Left view'),
    top: ui('Top view'),
    bottom: ui('Bottom view'),
  })[side];
const pad = {
  front: 'Num 1',
  back: 'Mod+Num 1',
  right: 'Num 3',
  left: 'Mod+Num 3',
  top: 'Num 7',
  bottom: 'Mod+Num 7',
};
const pct = (n) => 50 + n * 34 + '%';
function Button({ icon: Icon, label, ...rest }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest}>
      <Icon size={16} />
    </button>
  );
}
function Axes({ nav }) {
  const directions = axesFor(nav.up)
    .flatMap(({ name, index, sign, side }) =>
      [1, -1].map((end) => {
        const d = directionInView(nav.rotation, index, sign * end);
        return { name, side: end > 0 ? side : opposite[side], end, x: d.x, y: -d.y, z: d.z };
      }),
    )
    .sort((a, b) => a.z - b.z);
  return (
    <div
      className="world-compass"
      role="group"
      aria-label={ui('Orbit view')}
      data-testid="view-gizmo"
      title={ui('Drag to orbit · Click an axis to align · Click again to reverse')}
      onPointerDown={(e) => nav.begin(e, 'orbit', { side: e.target.closest('[data-side]')?.dataset.side })}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {directions.map((d) => (
          <line
            key={d.side}
            x1="50"
            y1="50"
            x2={50 + d.x * 34}
            y2={50 + d.y * 34}
            data-axis={d.name}
            stroke="var(--axis)"
            strokeWidth={d.end === 1 ? 2.6 : 1.3}
            opacity={d.z < -0.25 ? 0.55 : 0.96}
          />
        ))}
      </svg>
      {directions.map((d) => {
        const selected = nav.visible && nav.pose?.side === d.side;
        const side = selected ? opposite[d.side] : d.side;
        const label = sideName(side) + ' · ' + displayShortcut(pad[side]);
        return (
          <button
            key={d.side}
            type="button"
            data-side={d.side}
            data-axis={d.name}
            data-sign={d.end}
            data-front={d.z > 0.96}
            aria-pressed={selected}
            aria-label={label}
            title={label}
            style={{ left: pct(d.x), top: pct(d.y) }}
            onClick={(e) => {
              if (!e.detail) nav.snap(d.side);
            }}
          >
            <span>
              {d.end < 0 ? '−' : ''}
              {d.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}
function Projection({ ortho }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      <path
        d={
          ortho
            ? 'M2 5h10v12H2zM2 5l5-3h10v11l-5 4M12 5l5-3'
            : 'M2 3l11 2v10L2 17zM2 3l6-2 10 4v10l-5 0M13 5h5M2 17l6 2 10-4'
        }
      />
    </svg>
  );
}

export function WorldTools({ nav, changeUp }) {
  const z = nav.up === 'Z';
  const upLabel = z
    ? ui('Z up · Use Y up for Stage coordinates')
    : ui('Y up · Use Z up for Blender coordinates');
  const alignLabel = nav.pose?.ortho
    ? ui('Switch to perspective to align the camera.')
    : ui('Align camera to view at this frame') + ' · ' + displayShortcut('Mod+Alt+Num 0');
  return (
    <>
      <Button
        className="ic"
        icon={Orbit}
        label={ui('Orbit view') + ' · MMB'}
        data-world="orbit"
        aria-pressed={nav.tool === 'orbit'}
        onClick={() => nav.setTool('orbit')}
      />
      <Button
        className="ic"
        icon={Hand}
        label={ui('Pan view') + ' · Shift + MMB'}
        data-world="pan-tool"
        aria-pressed={nav.tool === 'pan'}
        onClick={() => nav.setTool('pan')}
      />
      <button
        type="button"
        data-world="up"
        className="world-up"
        title={upLabel}
        aria-label={upLabel}
        onClick={() => changeUp(z ? 'Y' : 'Z')}
      >
        {nav.up}
        <ArrowUp size={13} />
      </button>
      <Button
        className="ic"
        icon={Focus}
        label={alignLabel}
        data-world="align"
        disabled={nav.pose?.ortho}
        onPointerEnter={() => nav.previewAlign(true)}
        onPointerLeave={() => nav.previewAlign(false)}
        onFocus={() => nav.previewAlign(true)}
        onBlur={() => nav.previewAlign(false)}
        onClick={nav.align}
      />
    </>
  );
}

export function ViewportNavigation({ nav }) {
  const world = nav.visible;
  const ortho = nav.pose?.ortho;
  const side = nav.pose?.side;
  const mode = ortho ? ui('Orthographic') : ui('Perspective');
  const viewLabel = world ? ui('Camera view') : ui('World view');
  return (
    <>
      {nav.crop && (
        <div
          className="world-crop"
          aria-hidden="true"
          style={{ width: nav.crop.width * 100 + '%', height: nav.crop.height * 100 + '%' }}
        />
      )}
      {world && (
        <div className="world-name">
          <span>{side ? sideName(side) : ui('World view')}</span>
          <span>{mode}</span>
        </div>
      )}
      {nav.reviewScale != null && (
        <button
          type="button"
          data-world="reset-review"
          className="world-name review-scale"
          onClick={nav.resetReview}
          title={ui('Fit camera preview') + ' · Home'}
          aria-label={ui('Fit camera preview')}
        >
          <Scan size={14} />
          {Math.round(nav.reviewScale * 100)}%
        </button>
      )}
      <div className="world-nav" data-grab={nav.grabbing}>
        <Axes nav={nav} />
        <div className="world-buttons">
          <Button
            icon={ZoomIn}
            label={world ? ui('Drag to zoom') : ui('Zoom preview') + ' · ' + displayShortcut('Mod+MMB')}
            data-world="zoom"
            onPointerDown={(e) => nav.begin(e, 'zoom', { button: true })}
            onClick={(e) => {
              if (!e.detail) nav.zoom(0.24);
            }}
          />
          <Button
            icon={Hand}
            label={(world ? ui('Pan view') : ui('Pan preview')) + ' · Shift + MMB'}
            data-world="pan"
            aria-pressed={world ? nav.tool === 'pan' : undefined}
            onPointerDown={(e) => nav.begin(e, 'pan', { button: true })}
            onKeyDown={nav.nudge}
            onClick={(e) => {
              if (!e.detail) nav.pan();
            }}
          />
          <Button
            icon={world ? Camera : Box}
            label={viewLabel + ' · 0'}
            data-world="toggle"
            onClick={nav.switchView}
          />
          {world && (
            <>
              <Button
                icon={() => <Projection ortho={ortho} />}
                label={(ortho ? ui('Perspective') : ui('Orthographic')) + ' · Num 5'}
                data-world="projection"
                aria-pressed={ortho}
                onClick={nav.projection}
              />
              <Button icon={Scan} label={ui('Frame all') + ' · Home'} data-world="fit" onClick={nav.fit} />
              <Button
                icon={LocateFixed}
                label={ui('Frame selection') + ' · Num .'}
                data-world="frame"
                onClick={() => nav.centre()}
              />
            </>
          )}
        </div>
      </div>
    </>
  );
}

function onScreen(nav, p) {
  return p && p.x >= 0 && p.y >= 0 && p.x <= nav.width && p.y <= nav.height;
}

function RotationRings({nav}) {
  const {handle,target}=nav;
  const radius=Math.min(76,Math.max(43,nav.height*.165));
  const labels=[];
  const rings=axesFor(nav.up).map(({index,name})=>{
    const {d,points}=ringPath(handle,index,radius);
    // Find separated handles even edge-on and near a viewport corner.
    const score=([x,y])=>Math.min(Math.hypot(x,y),...labels.map(([a,b])=>Math.hypot(x-a,y-b)),
      2*(handle.x+x),2*(nav.width-handle.x-x),2*(handle.y+y),2*(nav.height-handle.y-y));
    const point=points.reduce((best,p)=>score(p)>score(best)?p:best);
    labels.push(point);
    return {index,name,d,x:point[0],y:point[1]};
  });
  return <div className="world-move obj-turn" data-target={target} style={{left:handle.x,top:handle.y}}>
    <svg viewBox="-72 -72 144 144" aria-hidden="true">
      {rings.map(({name,index,d})=><g key={name} data-axis={name}
        opacity={nav.axisKey&&nav.axisKey.index!==index?.26:1}>
        <path d={d} fill="none" stroke="#122030" strokeWidth="4" opacity=".65"/>
        <path d={d} fill="none" stroke="var(--axis)" strokeWidth="2.3"/>
        <path data-ring={name} d={d} fill="none" stroke="transparent" strokeWidth="14" pointerEvents="stroke"
          cursor="grab" onPointerDown={e=>nav.transform(e,target,index)}/>
      </g>)}
    </svg>
    {rings.map(({index,name,x,y})=><button type="button" key={name} data-axis={name}
      data-rotate-axis={name} style={{left:x,top:y}} aria-label={ui('Rotate around {0}',name)}
      title={ui('Rotate around {0}',name)+' · R '+name}
      onPointerDown={e=>nav.transform(e,target,index)}
      onClick={e=>{if(!e.detail)nav.step(index,.01);}}
      onKeyDown={e=>{
        if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        nav.step(index,(e.shiftKey?.15:.01)*(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1));
      }}>{name}</button>)}
  </div>;
}
export function WorldHandles({ nav }) {
  const { handle, aim, eye, target } = nav;
  const visible = onScreen(nav, handle);
  if(nav.editing&&nav.mode==='rotation')return visible?<RotationRings nav={nav}/>:null;
  const scale=nav.editing&&nav.mode==='size';
  const locks=scale?[]:nav.locks;
  const points = visible ? handleArrows(handle, nav.up, nav.width, nav.height) : [];
  const marker = (which, at, Icon, label) =>
    !nav.editing && onScreen(nav, at) &&
    target !== which && (
      <Button
        className="world-point"
        icon={Icon}
        data-world-point={which}
        label={label}
        style={{ left: at.x, top: at.y }}
        onPointerDown={(e) => nav.transform(e, which)}
        onClick={(e) => {
          if (!e.detail) nav.select(which);
        }}
      />
    );
  return (
    <>
      {marker('aim', aim, Crosshair, ui('Aim point'))}
      {marker('camera', eye, Video, ui('Move camera'))}
      {visible && (
        <div className="world-move" data-target={target} style={{ left: handle.x, top: handle.y }}>
          <svg viewBox="-72 -72 144 144" aria-hidden="true">
            {points.map(({ name, index, x, y, length: size }) => (
              <g
                key={name}
                data-axis={name}
                opacity={locks[index] || (nav.axisKey&&nav.axisKey.index!==index) ? 0.25 : 1}
                transform={'rotate(' + (Math.atan2(y, x) * 180) / Math.PI + ')'}
              >
                {!locks[index] && (
                  <path
                    d={'M12 0 H' + size}
                    stroke="transparent"
                    strokeWidth="16"
                    pointerEvents="stroke"
                    cursor="move"
                    onPointerDown={(e) => nav.transform(e, target, index)}
                  />
                )}
                <path d={'M5 0 H' + (size - 3)} stroke="#102030" strokeOpacity=".76" strokeWidth="4" />
                <path d={'M5 0 H' + (size - 3)} stroke="var(--axis)" strokeWidth="2.6" />
                <path
                  d={scale?'M'+(size-5)+' -5h10v10h-10z':'M' + (size + 6) + ' 0 l-13 -5 v10z'}
                  fill="var(--axis)"
                  stroke="#112032"
                  strokeWidth=".8"
                />
              </g>
            ))}
          </svg>
          {points.map(({ index, name, x, y, reverse }) => {
            const label = scale?ui('Scale along {0}',name):locks[index] ? ui('{0} is locked in Plan', name) : ui('Move along {0}', name);
            return (
              <button
                type="button"
                key={name}
                data-world-axis={name}
                data-axis={name}
                disabled={locks[index]}
                style={{ left: x, top: y }}
                aria-label={label}
                title={label}
                onPointerDown={(e) => nav.transform(e, target, index)}
                onClick={(e) => {
                  if (!e.detail) nav.step(index, 0.01);
                }}
                onKeyDown={(e) => {
                  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  nav.step(
                    index,
                    (e.shiftKey ? 0.1 : 0.01) * (e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : -1),
                  );
                }}
              >
                <span>
                  {reverse ? '−' : ''}
                  {name}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            className="world-hub"
            data-world="move"
            title={scale?ui('Scale uniformly'):ui('Move in the view plane')}
            aria-label={scale?ui('Scale uniformly'):ui('Move in the view plane')}
            onPointerDown={(e) => nav.transform(e, target)}
            onClick={(e) => {
              if (!e.detail) scale?nav.step(undefined,.1):nav.centre();
            }}
          />
        </div>
      )}
    </>
  );
}
