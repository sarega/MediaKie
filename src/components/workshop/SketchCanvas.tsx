import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Crop, Eraser, Move, Pencil, ZoomIn, ZoomOut, Maximize, X } from 'lucide-react';
import { ui } from '../../i18n';
import {
  DESIGN_WIDTH as W, DESIGN_HEIGHT as H, MAX_POINTS, MAX_STROKES, hasArtwork,
  arrangements, treatments, type DesignCrop, type DesignMoon, type DesignStroke, type DesignVersion,
  type changeVersion,
} from '../../models/workshopDesign';
import { drawStroke, fullArtwork, paintArtwork, paintDesignBase, strokeAt, type ImageLoader } from './designRender';
import { layoutLabel, lookLabel, versionLabel } from './designLabels';

type Tool = 'draw' | 'erase' | 'crop' | 'moon';
type Props = {
  version: DesignVersion;
  other?: DesignVersion;
  load: ImageLoader;
  disabled: boolean;
  onEdit: (patch: Parameters<typeof changeVersion>[1], group?: string) => void;
  onError: (message: string) => void;
  endCompare: () => void;
};
type Gesture = {
  id: number;
  start: [number, number];
  tool: Tool;
  stroke: DesignStroke;
  moon?: DesignMoon;
  crop?: DesignCrop;
};
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const boundedMoon = ({ x,y,radius }: DesignMoon) => ({
  x: clamp(x,radius,W-radius), y: clamp(y,radius,H-radius), radius,
});

function usePaper(v: DesignVersion | undefined, load: ImageLoader) {
  const [base, setBase] = useState<HTMLCanvasElement>();
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    setBase(undefined);
    setFailed(false);
    if (!v) return;
    let cancelled = false;
    paintDesignBase(v,load).then(image => {
      if (!cancelled) setBase(image);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [v?.id,v?.sources,v?.look,v?.layout,load]);
  const image = useMemo(() => base && v && fullArtwork(base,v.strokes,v.moon), [base,v?.strokes,v?.moon]);
  return { base, image, failed };
}

function markCrop(ctx: CanvasRenderingContext2D, {x,y,width,height}: DesignCrop) {
  ctx.save();
  ctx.fillStyle = 'rgba(12,20,28,.51)';
  ctx.beginPath();
  ctx.rect(0,0,W,H);
  ctx.rect(x,y,width,height);
  ctx.fill('evenodd');
  ctx.strokeStyle = '#163646';
  ctx.lineWidth = 5;
  ctx.strokeRect(x,y,width,height);
  ctx.setLineDash([15,7]);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#94ffe4';
  ctx.strokeRect(x,y,width,height);
  ctx.restore();
}

// A numeric edit can be temporarily empty or below the minimum, for example
// when typing the first digit of a three-digit width. Commit only valid bounds.
function CropValue({value,min,max,onChange}:{
  value:number; min:number; max:number; onChange:(n:number)=>void;
}) {
  const [typing,setTyping] = useState<string>();
  return <input type="number" value={typing ?? value} min={min} max={max}
      onFocus={e=>e.currentTarget.select()}
      onKeyDown={e=>{ if (e.key==='Enter') e.currentTarget.blur(); }}
      onChange={e=>{
        setTyping(e.target.value);
        const n=e.currentTarget.valueAsNumber;
        if (Number.isInteger(n) && n>=min && n<=max && n!==value) onChange(n);
      }}
      onBlur={e=>{
        const n=clamp(Math.round(e.currentTarget.valueAsNumber),min,max);
        if (Number.isFinite(n) && n!==value) onChange(n);
        setTyping(undefined);
      }}/>;
}

export function SketchCanvas({version: v, load, onEdit, disabled, onError, other, endCompare}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<Gesture>();
  const [tool,setTool] = useState<Tool>('draw');
  const [color,setColor] = useState('#1d3347');
  const [size,setSize] = useState(6);
  const [split,setSplit] = useState(50);
  const [zoom,setZoom] = useState(1);
  const [started,setStarted] = useState(false);
  const {base,image,failed} = usePaper(v,load);
  const reference = usePaper(other,load);
  const current = v.moon || tool!=='moon' ? tool : 'draw';
  const locked = !!(v.approval || other || disabled);
  const controls: [Tool,typeof Pencil,string][] = [
    ['draw',Pencil,ui('Pencil')], ['erase',Eraser,ui('Erase stroke')], ['crop',Crop,ui('Approval area')],
  ];
  if (v.moon) controls.push(['moon',Move,ui('Move moon')]);

  function paint(g?: Gesture) {
    const layer = canvas.current;
    if (!layer) return;
    const ctx = layer.getContext('2d');
    ctx.clearRect(0,0,W,H);
    if (!image) return;
    if (g?.moon) paintArtwork(ctx,base,v.strokes,g.moon);
    else ctx.drawImage(image,0,0);
    if (g?.tool === 'draw') drawStroke(ctx,g.stroke);
    if (other && reference.image) {
      const x = Math.round(W*split/100);
      if (x>0) ctx.drawImage(reference.image,0,0,x,H,0,0,x,H);
      ctx.fillStyle = '#0d2427';
      ctx.fillRect(x-3,0,6,H);
      ctx.fillStyle = '#b6ffed';
      ctx.fillRect(x-1,0,2,H);
    } else if (g?.crop || v.crop) markCrop(ctx,g?.crop ?? v.crop);
  }
  useLayoutEffect(() => {
    gesture.current = undefined;
    setStarted(false);
    paint();
  }, [image, v.id, v.crop, v.approval, reference.image, other, split, locked, current]);
  useEffect(() => { setTool('draw'); setZoom(1); }, [v.id]);
  // A proposal may put all its changes on the right. Show the entire new
  // sketch first, then let the director wipe back to the current version.
  useLayoutEffect(() => {setSplit(other?.number===0?100:50);},[v.id,other?.id]);
  function coords(e: React.PointerEvent<HTMLCanvasElement>): [number,number] {
    const r = e.currentTarget.getBoundingClientRect();
    return [clamp(Math.round((e.clientX-r.left)*W/r.width),0,W),clamp(Math.round((e.clientY-r.top)*H/r.height),0,H)];
  }
  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!image || locked || e.button!==0 || gesture.current) return;
    const [x,y] = coords(e);
    if (current==='erase') {
      const i = strokeAt(v.strokes,x,y);
      if (i>=0) onEdit({strokes:v.strokes.filter((_,j)=>j!==i)});
      return;
    }
    if (current==='draw' && v.strokes.length>=MAX_STROKES) {
      onError(ui('Erase a stroke before adding more lines.'));
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = {id:e.pointerId, start:[x,y], tool:current, stroke:{color,size,points:[x,y]}};
    setStarted(true);
    move(e);
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    const g = gesture.current;
    if (!g || g.id!==e.pointerId || locked) return;
    const [x,y] = coords(e);
    if (g.tool==='crop') {
      g.crop = {x:Math.min(g.start[0],x), y:Math.min(g.start[1],y),
        width:Math.abs(x-g.start[0]), height:Math.abs(y-g.start[1])};
    } else if (g.tool==='moon') g.moon = boundedMoon({...v.moon,x,y});
    else {
      const points = g.stroke.points;
      if (points.length>=MAX_POINTS*2) points.splice(-2);
      if (points.at(-2)!==x || points.at(-1)!==y) points.push(x,y);
    }
    paint(g);
  }
  function cancel() {
    gesture.current = undefined;
    setStarted(false);
    paint();
  }
  function up(e: React.PointerEvent<HTMLCanvasElement>) {
    const g = gesture.current;
    if (!g || g.id!==e.pointerId || locked) return;
    move(e);
    cancel();
    if (g.tool==='draw') onEdit({strokes:[...v.strokes,g.stroke]});
    if (g.moon) onEdit({moon:g.moon});
    if (g.crop && g.crop.width>=8 && g.crop.height>=8) onEdit({crop:g.crop});
    else if (g.tool==='crop') onError(ui('Drag a larger area on the canvas.'));
  }

  return <>
    {!v.approval && !other && <div className="dw-tools">
      {controls.map(([id,Icon,label])=><button type="button" key={id} data-tool={id} aria-pressed={current===id}
        onClick={()=>setTool(id)} title={label} aria-label={label}><Icon size={16}/><span>{label}</span></button>)}
      {current==='draw' && <>
        <input type="color" value={color} onChange={e=>setColor(e.target.value)} aria-label={ui('Ink color')}/>
        <label className="dw-range" title={ui('Brush size')}>
          <input type="range" min={1} max={64} value={size} aria-label={ui('Brush size')}
            onChange={e=>setSize(+e.target.value)}/><output>{size}</output>
        </label>
      </>}
      <div className="dw-zoom">
        <button type="button" disabled={zoom<=1} aria-label={ui('Zoom out')} onClick={()=>setZoom(zoom-.5)}><ZoomOut size={15}/></button>
        <button type="button" aria-label={ui('Fit canvas')} onClick={()=>setZoom(1)}><Maximize size={15}/></button>
        <button type="button" disabled={zoom>=3} aria-label={ui('Zoom in')} onClick={()=>setZoom(zoom+.5)}><ZoomIn size={15}/></button>
      </div>
    </div>}
    {other && <div className="dw-row dw-compare">
      <span>{other.number===0 ? ui('Proposal {0}',other.proposal?.variant) : versionLabel(other)}</span>
      <input aria-label={ui('Compare versions')} type="range" value={split} min="0" max="100" onChange={e=>setSplit(+e.target.value)}/>
      <span>{versionLabel(v)}</span>
      <button type="button" onClick={endCompare} aria-label={ui('End comparison')}><X size={16}/></button>
    </div>}
    <div className="dw-viewport">
      <div className="dw-paper" style={{width: 'calc(min(100%, 150cqh) * '+zoom+')'}}>
        <canvas ref={canvas} width={W} height={H} aria-label={ui('Sketch layer')} data-testid="sketch-canvas" data-tool={current}
          data-ready={!!image} data-locked={locked} onPointerDown={down} onPointerMove={move} onPointerUp={up}
          onPointerCancel={cancel} onLostPointerCapture={()=>{if (gesture.current) cancel();}} />
        {failed || reference.failed ? <p className="dw-overlay" role="alert">{ui('An image could not be opened. Select another local image.')}</p>
          : !image ? <p className="dw-overlay">{ui('Loading…')}</p>
          : !hasArtwork(v) && !other && !started && !v.crop && <p className="dw-overlay"><Pencil size={22}/>
            <strong>{ui('Sketch here or drop images')}</strong>{ui('Your lines stay on a separate layer.')}</p>}
      </div>
    </div>
    {!other && !v.approval && <>
      <div className="dw-row dw-layout">
        <select value={v.layout} aria-label={ui('Picture layout')}
          onChange={e=>onEdit({layout:e.target.value as DesignVersion['layout']})}>
          {arrangements.map(a=><option key={a} value={a}>{layoutLabel(a)}</option>)}
        </select>
        <select value={v.look} aria-label={ui('Treatment')}
          onChange={e=>onEdit({look:e.target.value as DesignVersion['look']})}>
          {treatments.map(a=><option key={a} value={a}>{lookLabel(a)}</option>)}
        </select>
        <span>{ui('{0} strokes',v.strokes.length)}</span>
      </div>
      {current==='erase' && <p className="dw-help">{ui('Tap a line to remove the whole stroke.')}</p>}
      {current==='crop' && !v.crop && <div className="dw-row">
        <p className="dw-help">{ui('Drag to mark the area to approve.')}</p>
        <button type="button" data-testid="center-crop" onClick={()=>onEdit({crop:{x:300,y:200,width:600,height:400}})}>{ui('Center area')}</button>
      </div>}
      {v.crop && <div className="dw-row dw-crop">
        {(['x','y','width','height'] as const).map((field,i)=>{
          const min = i>1 ? 8 : 0;
          const max = [W-v.crop.width,H-v.crop.height,W-v.crop.x,H-v.crop.y][i];
          return <label key={v.id+field}>
            {[ui('Left'),ui('Top'),ui('Width'),ui('Height')][i]}
            <CropValue min={min} max={max} value={v.crop[field]} onChange={n=>onEdit({crop:{...v.crop,[field]:n}},field)}/>
          </label>;
        })}
        <button type="button" title={ui('Use full canvas')} onClick={()=>{onEdit({crop:undefined});setTool('draw');}}>
          <X size={14}/>{ui('Use full canvas')}</button>
      </div>}
      {v.moon && <div className="dw-row dw-moon">
        {(['x','y','radius'] as const).map((key,i)=><label key={key}>{[ui('Horizontal'),ui('Vertical'),ui('Radius')][i]}
          <input type="range" min={i===2?10:v.moon.radius} max={i===2?240:(i===0?W:H)-v.moon.radius}
            value={v.moon[key]} onChange={e=>onEdit({moon:boundedMoon({...v.moon,[key]:+e.target.value})},'moon-'+key)}/>
        </label>)}
        <button type="button" aria-label={ui('Remove moon')} onClick={()=>onEdit({moon:undefined})}><X size={15}/></button>
      </div>}
    </>}
  </>;
}
