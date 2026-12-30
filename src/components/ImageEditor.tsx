import {useAgentTools,appendText} from './agent/agentBridge';
import {ui} from '../i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpCircle, Brush, Columns2, Contrast, Crop, Eraser, FlipHorizontal2, FlipVertical2,
  Hand, History, ImagePlus, Lasso, Maximize2, Redo2, RotateCw, Save, Scan,
  Images, MoveHorizontal, SlidersHorizontal, Sparkles, Square, SquareDashed, Trash2, Undo2, Wand2, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { createLocalId } from '../lib/localId';
import { useWorkspaceText } from '../models/workspaceDraft';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { MediaSourcePicker } from './MediaSourcePicker';
import { useModelManager, modelIsEnabled } from '../models/modelManager';
import { MODEL_REGISTRY, estimateCost } from '../models/registry';
import type { GenerationLog } from '../types';
import {
  aspectCropBox, compositeSelection, coordinateEditPrompt, coordinateTags, cropCanvasImage,
  editAspect, editInput, editMethods, exactBoxes, flipRotateCanvasImage, makeCanvas,
  maskPng, methodLabel, paintSelection, quickToolInput, rect, sameImageAspect,
  selectionBounds, selectionTools, supportsReferenceImages, supportsTransparentBackground,
  supportsWholeImageEdit, upscaleModelIds, wholeImageAspect, wholeImageInput,
  type BackgroundMode, type Box, type EditMethod, type EditorMode, type Point, type Stroke,
} from '../models/localImageEdit';

const btn = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-neutral-700/80 bg-neutral-900/70 px-2.5 py-1.5 text-xs font-medium text-neutral-200 transition hover:bg-neutral-800 hover:border-neutral-600 disabled:opacity-40 disabled:pointer-events-none';
const btnActive = 'border-violet-400 bg-violet-500/20 text-violet-100';
const inputCls = 'rounded-lg border border-neutral-700/80 bg-neutral-950 px-2.5 py-1.5 text-xs text-neutral-100 focus:border-violet-500 focus:outline-none';
const checkerBg: React.CSSProperties = { background: 'repeating-conic-gradient(#242429 0% 25%, #17171b 0% 50%) 50% / 16px 16px' };

const inpaintModels = MODEL_REGISTRY.filter(m => !m.unavailableReason && editMethods(m).length);
const wholeModels = MODEL_REGISTRY.filter(m => supportsWholeImageEdit(m));
const upscaleModels = upscaleModelIds.map(id => MODEL_REGISTRY.find(m => m.id === id)).filter((m): m is NonNullable<typeof m> => Boolean(m && !m.unavailableReason));
const removeBgModel = MODEL_REGISTRY.find(m => m.id === 'recraft/remove-background');

const loadImg = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const i = new Image();
  i.crossOrigin = 'anonymous';
  i.onload = () => resolve(i);
  i.onerror = () => reject(new Error('Cannot read image. Import it into Library or choose a local file.'));
  i.src = url;
});

const fileUrl = (f: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(f);
});

function download(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}

type Segment = { index: number; maskUrl: string; name?: string };
function parseSegments(raw: string): Segment[] {
  try {
    let v = JSON.parse(raw);
    if (typeof v === 'string') v = JSON.parse(v);
    const a = v.resultObject?.segments || v.segments || v.data?.resultObject?.segments || [];
    return a.filter((x: any) => Number.isInteger(x.index) && typeof x.maskUrl === 'string' && /^https?:\/\//.test(x.maskUrl));
  } catch { return []; }
}

const WHOLE_PRESETS = [
  { label: 'Remove background', text: 'Isolate the main subject cleanly on a transparent background with crisp natural edges.', bg: 'transparent' as BackgroundMode },
  { label: 'Studio rim light', text: 'Relight with dramatic soft studio key light and subtle rim light while preserving exact subject identity.', bg: undefined },
  { label: 'Clean & enhance', text: 'Remove distracting clutter and compression artifacts while preserving crisp details and composition.', bg: undefined },
  { label: 'Golden hour grade', text: 'Apply warm golden-hour sunlight and cinematic film color grading while keeping subjects unchanged.', bg: undefined },
];

const CROP_RATIOS: { label: string; value: number | null }[] = [
  { label: 'Free', value: null },
  { label: '16:9', value: 16 / 9 },
  { label: '9:16', value: 9 / 16 },
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '3:4', value: 3 / 4 },
];

type FitMode = 'screen' | 'width' | 'actual';
type Props = {
  preserveDraft?: boolean;
  projectId: string;
  logs: GenerationLog[];
  onGenerate: (p: string, i?: string, v?: string, params?: Record<string, any>) => Promise<void>;
  isSubmitting: boolean;
  initialSource?: string | null;
};

export function ImageEditor({ projectId, logs, onGenerate, isSubmitting, initialSource, preserveDraft = false }: Props) {
  const { disabledIds } = useModelManager();
  const pickEnabled = useCallback((list: typeof MODEL_REGISTRY, preferred: string[]) => {
    for (const id of preferred) {
      const m = list.find(x => x.id === id && modelIsEnabled(x, disabledIds));
      if (m) return m;
    }
    return list.find(x => modelIsEnabled(x, disabledIds)) || list[0];
  }, [disabledIds]);

  const [mode, setMode] = useState<EditorMode>('inpaint');
  const [source, setSource] = useState<string | null>(null);
  const [setup, setSetup] = useState(false);
  const [sourceHistory, setSourceHistory] = useState<{ url: string; label: string }[]>([]);
  const [dims, setDims] = useState({ w: 0, h: 0 });

  // Inpaint model & method state
  const [modelId, setModelId] = useState(() => pickEnabled(inpaintModels, ['qwen2-1/image-to-image', 'nano-banana-3']).logicalId);
  const model = inpaintModels.find(m => m.logicalId === modelId) || inpaintModels[0];
  const methods = editMethods(model);
  const modelEnabled = modelIsEnabled(model, disabledIds);
  const segmentMapEnabled = MODEL_REGISTRY.some(m => m.id === 'grok-imagine-image-2-0/segment-map' && modelIsEnabled(m, disabledIds));
  const [method, setMethod] = useState<EditMethod>(methods[0]);
  const [resolution, setResolution] = useState(String(model.params?.find(p => p.key === 'resolution' || p.key === 'size')?.defaultValue || '1K'));

  // Whole-image edit model state
  const [wholeModelId, setWholeModelId] = useState(() => pickEnabled(wholeModels, ['nano-banana-3', 'qwen2-1/image-to-image']).logicalId);
  const wholeModel = wholeModels.find(m => m.logicalId === wholeModelId) || wholeModels[0];
  const wholeEnabled = modelIsEnabled(wholeModel, disabledIds);
  const [wholeRes, setWholeRes] = useState(String(wholeModel.params?.find(p => p.key === 'resolution' || p.key === 'size')?.defaultValue || '1K'));
  const [wholeBg, setWholeBg] = useState<BackgroundMode>('auto');
  const [wholeRefs, setWholeRefs] = useState<string[]>([]);

  // Upscale quick tool state
  const [upscaleModelId, setUpscaleModelId] = useState(() => pickEnabled(upscaleModels, ['recraft/crisp-upscale', 'topaz/image-upscale', 'nano-banana-3-upscale']).logicalId);
  const upscaleModel = upscaleModels.find(m => m.logicalId === upscaleModelId) || upscaleModels[0];
  const [upscaleRes, setUpscaleRes] = useState('2K');
  const [upscaleFactor, setUpscaleFactor] = useState('2');

  // Character / source references & prompt
  const [characterRef, setCharacterRef] = useState<string | null>(null);
  const [prompt, setPrompt] = useWorkspaceText(preserveDraft ? projectId : null, 'image-editor');

  // Tools, viewport zoom/pan, cursor, crop & compare
  const [tool, setTool] = useState<Stroke['tool']>(selectionTools(method)[0] || 'brush');
  const [handMode, setHandMode] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const [size, setSize] = useState(64);
  const [fitMode, setFitMode] = useState<FitMode>('screen');
  const [zoom, setZoom] = useState(1);
  const [viewSize, setViewSize] = useState({ w: 720, h: 480 });
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [feather, setFeather] = useState(0);
  const [splitCompare, setSplitCompare] = useState(false);
  const [splitPos, setSplitPos] = useState(50);

  // Crop overlay state
  const [cropBox, setCropBox] = useState<Box | null>(null);
  const [cropRatio, setCropRatio] = useState<number | null>(null);
  const cropDrag = useRef<{ mode: 'move' | 'nw' | 'ne' | 'sw' | 'se'; startX: number; startY: number; box: Box } | null>(null);

  // Selection strokes & execution state
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [redo, setRedo] = useState<Stroke[]>([]);
  const [draft, setDraft] = useState<Stroke | null>(null);
  const [library, setLibrary] = useState<'source' | 'character' | 'whole-ref' | false>(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [savingLib, setSavingLib] = useState(false);
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState('');
  const [mapId, setMapId] = useState('');
  const [selectedSegments, setSelectedSegments] = useState<number[]>([]);
  const [compare, setCompare] = useState(false);
  const [composite, setComposite] = useState<string | null>(null);
  const [resultDims, setResultDims] = useState<{ w: number; h: number } | null>(null);
  const [allowCoordinates, setAllowCoordinates] = useState(false);
  const [selectionNotice, setSelectionNotice] = useState('');

  const canvas = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const baseImage = useRef<HTMLImageElement | null>(null);
  const active = useRef<Stroke | null>(null);
  const panDrag = useRef<{ clientX: number; clientY: number; scrollLeft: number; scrollTop: number } | null>(null);
  const loadToken = useRef(0);
  const submitted = useRef<Stroke[]>([]);
  const submittedMethod = useRef<EditMethod>('white-mask');
  const submittedMode = useRef<EditorMode>('inpaint');

  const job = logs.find(l => l.id === requestId);
  const mapJob = logs.find(l => l.id === mapId);
  const pending = busy || job?.status === 'generating' || mapJob?.status === 'generating';
  const start = !source && !setup && !pending;
  const result = job?.status === 'success' ? job.mediaUrl : undefined;
  const segments = mapJob?.status === 'success' ? parseSegments(mapJob.textResult || '') : [];
  const preview = composite || result;

  const resolutionOptions = model.params?.find(p => p.key === 'resolution' || p.key === 'size')?.options || [];
  const wholeResOptions = wholeModel.params?.find(p => p.key === 'resolution' || p.key === 'size')?.options || [];
  const aspect = editAspect(model, method, dims);
  const wholeAspect = wholeImageAspect(wholeModel, dims);
  const tools = selectionTools(method);
  const boxMode = method === 'box' || method === 'coordinates';
  let tags = '';
  if (method === 'coordinates' && strokes.length && dims.w) {
    try { tags = coordinateTags(exactBoxes(strokes, dims), dims); } catch { /* Invalid selections cannot submit. */ }
  }
  const aspectMismatch = !!resultDims && !sameImageAspect(dims, resultDims);

  // Compute display dimensions for current fit mode + zoom
  const { displayW, displayH, displayScale } = useMemo(() => {
    if (!dims.w || !dims.h) return { displayW: 1, displayH: 1, displayScale: 1 };
    const availW = Math.max(120, viewSize.w - 32);
    const availH = Math.max(120, viewSize.h - 32);
    const baseScale = fitMode === 'screen'
      ? Math.min(availW / dims.w, availH / dims.h)
      : fitMode === 'width'
        ? Math.min(dims.w, availW) / dims.w
        : 1;
    const effective = Math.max(0.05, baseScale * zoom);
    return {
      displayW: Math.max(1, Math.round(dims.w * effective)),
      displayH: Math.max(1, Math.round(dims.h * effective)),
      displayScale: effective,
    };
  }, [dims.w, dims.h, viewSize.w, viewSize.h, fitMode, zoom]);

  const zoomPct = Math.round(displayScale * 100);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  useEffect(() => {
    setResultDims(null);
    if (!result) return;
    let live = true;
    void loadImg(result).then(i => { if (live) setResultDims({ w: i.naturalWidth, h: i.naturalHeight }); }).catch(() => { });
    return () => { live = false; };
  }, [result]);

  useEffect(() => {
    const e = viewport.current;
    if (!e) return;
    const update = () => setViewSize({ w: e.clientWidth || 720, h: e.clientHeight || 480 });
    update();
    const obs = new ResizeObserver(update);
    obs.observe(e);
    return () => obs.disconnect();
  }, []);

  // Non-passive wheel / trackpad pinch zoom centered on pointer
  useEffect(() => {
    const el = viewport.current;
    if (!el || !source) return;
    const onWheel = (e: WheelEvent) => {
      if (!el.contains(e.target as Node)) return;
      e.preventDefault();
      const prevZoom = zoomRef.current;
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025));
      const nextZoom = Math.min(8, Math.max(0.25, Number((prevZoom * factor).toFixed(3))));
      if (Math.abs(nextZoom - prevZoom) < 0.001) return;
      const rectEl = el.getBoundingClientRect();
      const cx = e.clientX - rectEl.left;
      const cy = e.clientY - rectEl.top;
      const ratio = nextZoom / prevZoom;
      const nextLeft = (el.scrollLeft + cx) * ratio - cx;
      const nextTop = (el.scrollTop + cy) * ratio - cy;
      setZoom(nextZoom);
      requestAnimationFrame(() => el.scrollTo(Math.max(0, nextLeft), Math.max(0, nextTop)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [source]);

  useEffect(() => { if (initialSource) void open(initialSource, false); }, [initialSource]);

  useEffect(() => {
    if (canvas.current && dims.w && mode === 'inpaint') {
      paintSelection(canvas.current, draft ? [...strokes, draft] : strokes);
    }
  }, [dims, strokes, draft, mode]);

  const undo = useCallback(() => {
    setStrokes(curr => {
      if (!curr.length) return curr;
      setRedo(r => [...r, curr.at(-1)!]);
      return curr.slice(0, -1);
    });
  }, []);

  const redoOne = useCallback(() => {
    setRedo(curr => {
      if (!curr.length) return curr;
      setStrokes(s => [...s, curr.at(-1)!]);
      return curr.slice(0, -1);
    });
  }, []);

  // Keyboard shortcuts when focus is outside form inputs
  useEffect(() => {
    const isInput = (el: EventTarget | null) => el instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
    const onKeyDown = (e: KeyboardEvent) => {
      if (isInput(e.target)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redoOne();
        else undo();
        return;
      }
      if (e.code === 'Space') { e.preventDefault(); setSpaceDown(true); return; }
      const k = e.key.toLowerCase();
      if (k === 'h') setHandMode(v => !v);
      else if (k === 'b' && mode === 'inpaint' && tools.includes('brush')) { setHandMode(false); setTool('brush'); }
      else if (k === 'e' && mode === 'inpaint' && tools.includes('eraser')) { setHandMode(false); setTool('eraser'); }
      else if (k === 'm' && mode === 'inpaint' && tools.includes('rectangle')) { setHandMode(false); setTool('rectangle'); }
      else if (k === 'l' && mode === 'inpaint' && tools.includes('lasso')) { setHandMode(false); setTool('lasso'); }
      else if (k === '[') setSize(s => Math.max(4, Math.round(s * 0.8)));
      else if (k === ']') setSize(s => Math.min(400, Math.round(s * 1.25)));
      else if (k === '0') { setFitMode('screen'); setZoom(1); }
      else if (k === '1') { setFitMode('actual'); setZoom(1); }
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === 'Space') setSpaceDown(false); };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); };
  }, [mode, tools, undo, redoOne]);

  function chooseMethod(next: EditMethod) {
    setMethod(next); setAllowCoordinates(false); setError(''); setSelectionNotice('');
    const allowed = selectionTools(next);
    if (allowed.length && !allowed.includes(tool)) setTool(allowed[0]);
    if (strokes.some(s => !allowed.includes(s.tool) && !(s.tool === 'invert' && allowed.includes('brush'))) || (next === 'box' && strokes.length > 2)) {
      setStrokes([]); setRedo([]); setDraft(null); active.current = null;
      setSelectionNotice('Previous selection is incompatible with this model. Draw a new selection.');
    } else setRedo([]);
  }

  function chooseModel(id: string) {
    const m = inpaintModels.find(x => x.logicalId === id)!;
    setModelId(id);
    chooseMethod(editMethods(m)[0]);
    const p = m.params?.find(x => x.key === 'resolution' || x.key === 'size');
    setResolution(String(p?.defaultValue || '1K'));
  }

  function chooseWholeModel(id: string) {
    const m = wholeModels.find(x => x.logicalId === id)!;
    setWholeModelId(id);
    const p = m.params?.find(x => x.key === 'resolution' || x.key === 'size');
    setWholeRes(String(p?.defaultValue || '1K'));
    if (!supportsTransparentBackground(m) && wholeBg === 'transparent') setWholeBg('auto');
    if (!supportsReferenceImages(m)) setWholeRefs([]);
  }

  async function open(url: string, keepHistory = false) {
    const token = ++loadToken.current;
    setError('');
    try {
      const image = await loadImg(url);
      if (token !== loadToken.current) return;
      if (image.naturalWidth * image.naturalHeight > 34000000) throw new Error('Image exceeds 34 megapixels. Resize before editing.');
      baseImage.current = image;
      if (!keepHistory) setSourceHistory([]);
      setAllowCoordinates(false); setSelectionNotice(''); setCropBox(null);
      setSource(url); setCharacterRef(null);
      setDims({ w: image.naturalWidth, h: image.naturalHeight });
      setStrokes([]); setRedo([]); setDraft(null); active.current = null;
      setRequestId(''); setMapId(''); setSelectedSegments([]);
      setComposite(null); setCompare(false); setSplitCompare(false);
      setFitMode('screen'); setZoom(1);
    } catch (e: any) { setError(e.message); }
  }

  function applyDerivedSource(nextUrl: string, label: string) {
    if (source) setSourceHistory(prev => [...prev.slice(-19), { url: source, label }]);
    void open(nextUrl, true);
  }

  function revertSource() {
    if (!sourceHistory.length) return;
    const prev = sourceHistory.at(-1)!;
    setSourceHistory(h => h.slice(0, -1));
    void open(prev.url, true);
  }

  async function read(f?: File) {
    if (!f) return;
    try {
      if (!f.type.startsWith('image/')) throw new Error('Choose an image file.');
      await open(await fileUrl(f), false);
    } catch (e: any) { setError(e.message); }
  }

  const point = (e: React.PointerEvent<HTMLElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(dims.w, (e.clientX - r.left) * dims.w / r.width)),
      y: Math.max(0, Math.min(dims.h, (e.clientY - r.top) * dims.h / r.height)),
    };
  };

  const isPanning = handMode || spaceDown;

  function onViewportPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.button === 1 || (e.button === 0 && isPanning)) && viewport.current) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      panDrag.current = { clientX: e.clientX, clientY: e.clientY, scrollLeft: viewport.current.scrollLeft, scrollTop: viewport.current.scrollTop };
    }
  }
  function onViewportPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!panDrag.current || !viewport.current) return;
    viewport.current.scrollTo(
      panDrag.current.scrollLeft - (e.clientX - panDrag.current.clientX),
      panDrag.current.scrollTop - (e.clientY - panDrag.current.clientY),
    );
  }
  function onViewportPointerUp() { panDrag.current = null; }

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (isPanning || e.button === 1) return;
    if (pending || compare || splitCompare || !tools.includes(tool) || e.button !== 0) return;
    if (method === 'box' && strokes.length >= 2) { setError(ui('Wan supports up to two boxes. Undo or clear a box first.')); return; }
    setError(''); setSelectionNotice('');
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    const s: Stroke = { tool, points: [point(e)], size };
    active.current = s; setDraft(s);
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.currentTarget && dims.w) {
      const r = e.currentTarget.getBoundingClientRect();
      setCursorPos({ x: e.clientX - r.left, y: e.clientY - r.top });
    }
    const s = active.current; if (!s) return;
    const p = point(e);
    const next = { ...s, points: s.tool === 'rectangle' ? [s.points[0], p] : [...s.points, p] };
    active.current = next; setDraft(next);
  }
  function up(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!active.current) return;
    move(e);
    const s = active.current; active.current = null; setDraft(null);
    if (s) {
      if (s.tool === 'rectangle' && (Math.abs(s.points[0].x - s.points.at(-1)!.x) < 1 || Math.abs(s.points[0].y - s.points.at(-1)!.y) < 1)) return;
      setStrokes(old => [...old, s]); setRedo([]);
    }
  }

  function selectAll() {
    if (!dims.w || !dims.h) return;
    setStrokes([{ tool: 'rectangle', points: [{ x: 0, y: 0 }, { x: dims.w, y: dims.h }], size: 4 }]);
    setRedo([]);
  }
  function invertSelection() {
    if (!dims.w || !dims.h) return;
    setStrokes(old => [...old, { tool: 'invert', points: [], size: 0 }]);
    setRedo([]);
  }

  async function segmentMap() {
    if (!segmentMapEnabled || !source || pending || isSubmitting) return;
    setBusy(true); setError('');
    const id = createLocalId(); setMapId(id); setSelectedSegments([]);
    try {
      const m = MODEL_REGISTRY.find(m => m.id === 'grok-imagine-image-2-0/segment-map')!;
      await onGenerate('', undefined, undefined, { __studioModel: m.logicalId, __layerRequestId: id, __policy: 'manual', __provider: 'kie', image_url: source });
    } catch (e: any) { setMapId(''); setError(e.message); }
    finally { setBusy(false); }
  }

  async function generateInpaint() {
    if (!modelEnabled || !source || !prompt.trim() || pending || isSubmitting || aspect.unsupported || (method === 'coordinates' && (!allowCoordinates || !tags))) return;
    setBusy(true); setError(''); setComposite(null); setCompare(false); setSplitCompare(false);
    try {
      let params: Record<string, any>, instruction = prompt.trim();
      if (method === 'segments') {
        if (!mapJob?.providerTaskId || !selectedSegments.length) throw new Error('Analyze objects and select one or more segments first.');
        params = { task_id: mapJob.providerTaskId, mask_indexs: selectedSegments };
      } else {
        let encoded: string | Box[];
        if (boxMode) {
          encoded = exactBoxes(strokes, dims, method === 'box' ? 2 : Infinity);
          if (method === 'coordinates') instruction = coordinateEditPrompt(instruction, encoded, dims);
        } else {
          const selected = paintSelection(makeCanvas(dims.w, dims.h), strokes);
          if (!selectionBounds(selected)) throw new Error('Paint or select a region before generating.');
          if (method === 'white-mask' || method === 'black-mask') encoded = maskPng(selected, method === 'white-mask');
          else { encoded = selected.toDataURL('image/png'); instruction += ' Edit the marked region only; do not render the marking.'; }
        }
        if (method === 'box' && (dims.w < 240 || dims.h < 240)) throw new Error('Wan requires both source dimensions to be at least 240 px.');
        params = editInput(model, method, source, encoded, resolution, dims);
        if (model.id === 'ideogram/character-edit') params.reference_image_urls = [characterRef || source];
      }
      const id = createLocalId();
      submitted.current = strokes; submittedMethod.current = method; submittedMode.current = 'inpaint';
      setRequestId(id);
      await onGenerate(instruction, undefined, undefined, { ...params, __studioModel: model.logicalId, __layerRequestId: id, __policy: 'manual', __provider: 'kie', __workflow: 'image-edit' });
    } catch (e: any) { setError(e.message); setRequestId(''); }
    finally { setBusy(false); }
  }

  async function generateWholeImage() {
    if (!wholeEnabled || !source || !prompt.trim() || pending || isSubmitting || wholeAspect.unsupported) return;
    setBusy(true); setError(''); setComposite(null); setCompare(false); setSplitCompare(false);
    try {
      const params = wholeImageInput(wholeModel, source, wholeRes, dims, { background: wholeBg, referenceUrls: wholeRefs });
      const id = createLocalId();
      submitted.current = []; submittedMode.current = 'whole';
      setRequestId(id);
      await onGenerate(prompt.trim(), undefined, undefined, { ...params, __studioModel: wholeModel.logicalId, __layerRequestId: id, __policy: 'manual', __provider: 'kie', __workflow: 'image-edit' });
    } catch (e: any) { setError(e.message); setRequestId(''); }
    finally { setBusy(false); }
  }

  async function runQuickTool(targetModel: typeof removeBgModel, toolOptions?: { resolution?: string; upscaleFactor?: string }) {
    if (!targetModel || !modelIsEnabled(targetModel, disabledIds) || !source || pending || isSubmitting) return;
    setBusy(true); setError(''); setComposite(null); setCompare(false); setSplitCompare(false);
    try {
      const params = quickToolInput(targetModel, source, toolOptions);
      const id = createLocalId();
      submitted.current = []; submittedMode.current = 'quick';
      setRequestId(id);
      await onGenerate('', undefined, undefined, { ...params, __studioModel: targetModel.logicalId, __layerRequestId: id, __policy: 'manual', __provider: 'kie', __workflow: 'tools' });
    } catch (e: any) { setError(e.message); setRequestId(''); }
    finally { setBusy(false); }
  }

  async function preserve() {
    if (!result || !baseImage.current) return;
    try {
      const image = await loadImg(result);
      const c = paintSelection(makeCanvas(dims.w, dims.h), submitted.current);
      setComposite(compositeSelection(baseImage.current, image, c, feather));
      setCompare(true);
      setSplitCompare(false);
    } catch (e: any) { setError(e.message); }
  }

  async function saveToLibrary() {
    const targetUrl = preview || source;
    if (!targetUrl || savingLib) return;
    setSavingLib(true); setError(''); setSavedNotice('');
    try {
      let blob: Blob;
      if (targetUrl.startsWith('data:') || targetUrl.startsWith('/')) {
        blob = await (await fetch(targetUrl)).blob();
      } else {
        const res = await fetch('/api/download?url=' + encodeURIComponent(targetUrl) + '&filename=image-edit.png');
        if (!res.ok) throw new Error('Unable to read image bytes for Library.');
        blob = await res.blob();
      }
      if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(blob.type)) {
        const img = await loadImg(targetUrl);
        const c = makeCanvas(img.naturalWidth, img.naturalHeight);
        c.getContext('2d')!.drawImage(img, 0, 0);
        blob = await new Promise<Blob>((resolve, reject) => c.toBlob(b => b ? resolve(b) : reject(new Error('PNG encode failed')), 'image/png'));
      }
      const prodRes = await fetch(`/api/projects/${encodeURIComponent(projectId)}/production`);
      if (!prodRes.ok) throw new Error('Project library unavailable.');
      const { revision } = await prodRes.json();
      const name = `Image Edit ${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.png`;
      const imp = await fetch(`/api/projects/${encodeURIComponent(projectId)}/assets/import`, {
        method: 'POST',
        headers: {
          'Content-Type': blob.type || 'image/png',
          'x-library-revision': String(revision),
          'x-file-name': encodeURIComponent(name),
          'x-asset-tags': encodeURIComponent(JSON.stringify(['image-edit'])),
        },
        body: blob,
      });
      if (!imp.ok) {
        const msg = await imp.json().catch(() => ({}));
        throw new Error(msg.error || 'Failed to save to Library.');
      }
      setSavedNotice('Saved to Project Library');
      setTimeout(() => setSavedNotice(''), 3000);
    } catch (e: any) { setError(e.message || ui('Save failed.')); }
    finally { setSavingLib(false); }
  }

  function startCrop(nextRatio: number | null = cropRatio) {
    if (!dims.w || !dims.h) return;
    setCropRatio(nextRatio);
    setCropBox(aspectCropBox(dims.w, dims.h, nextRatio || dims.w / dims.h));
    setMode('quick');
  }
  function applyLocalCrop() {
    if (!baseImage.current || !cropBox) return;
    applyDerivedSource(cropCanvasImage(baseImage.current, cropBox), 'Crop');
    setCropBox(null);
  }
  function applyFlipRotate(op: 'flip-x' | 'flip-y' | 'rotate-cw') {
    if (!baseImage.current) return;
    applyDerivedSource(flipRotateCanvasImage(baseImage.current, op), op === 'rotate-cw' ? 'Rotate 90°' : op === 'flip-x' ? 'Flip H' : 'Flip V');
  }

  function onCropPointerDown(modeName: 'move' | 'nw' | 'ne' | 'sw' | 'se', e: React.PointerEvent) {
    if (!cropBox) return;
    e.stopPropagation(); e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    cropDrag.current = { mode: modeName, startX: e.clientX, startY: e.clientY, box: cropBox };
  }
  function onCropPointerMove(e: React.PointerEvent) {
    const st = cropDrag.current;
    if (!st || !dims.w || !dims.h) return;
    const dx = (e.clientX - st.startX) / displayScale;
    const dy = (e.clientY - st.startY) / displayScale;
    let [x0, y0, x1, y1] = st.box;
    const minSize = 24;
    if (st.mode === 'move') {
      const cw = x1 - x0, ch = y1 - y0;
      const nx0 = Math.max(0, Math.min(dims.w - cw, Math.round(x0 + dx)));
      const ny0 = Math.max(0, Math.min(dims.h - ch, Math.round(y0 + dy)));
      setCropBox([nx0, ny0, nx0 + cw, ny0 + ch]);
      return;
    }
    if (st.mode.includes('w')) x0 = Math.max(0, Math.min(x1 - minSize, Math.round(x0 + dx)));
    if (st.mode.includes('e')) x1 = Math.min(dims.w, Math.max(x0 + minSize, Math.round(x1 + dx)));
    if (st.mode.includes('n')) y0 = Math.max(0, Math.min(y1 - minSize, Math.round(y0 + dy)));
    if (st.mode.includes('s')) y1 = Math.min(dims.h, Math.max(y0 + minSize, Math.round(y1 + dy)));
    if (cropRatio) {
      let cw = x1 - x0, ch = Math.round(cw / cropRatio);
      if (st.mode.includes('n')) {
        y0 = Math.max(0, y1 - ch);
        ch = y1 - y0;
        cw = Math.round(ch * cropRatio);
        if (st.mode.includes('w')) x0 = Math.max(0, x1 - cw);
        else x1 = Math.min(dims.w, x0 + cw);
      } else {
        y1 = Math.min(dims.h, y0 + ch);
        ch = y1 - y0;
        cw = Math.round(ch * cropRatio);
        if (st.mode.includes('w')) x0 = Math.max(0, x1 - cw);
        else x1 = Math.min(dims.w, x0 + cw);
      }
    }
    setCropBox([x0, y0, x1, y1]);
  }
  function onCropPointerUp() { cropDrag.current = null; }

  const activeCostModel = mode === 'whole' ? wholeModel : mode === 'quick' ? upscaleModel : model;
  const activeCostParams = mode === 'whole'
    ? { ...Object.fromEntries((wholeModel.params || []).map(p => [p.key, p.defaultValue])), resolution: wholeRes, size: wholeRes, n: 1, [wholeModel.imageInputKey || 'image_urls']: [source, ...wholeRefs] }
    : mode === 'quick'
      ? { resolution: upscaleRes, upscale_factor: upscaleFactor, __sourceWidth: dims.w, __sourceHeight: dims.h }
      : { ...Object.fromEntries((model.params || []).map(p => [p.key, p.defaultValue])), resolution, size: resolution, n: 1, [model.imageInputKey || 'image_urls']: [source] };
  const cost = estimateCost(activeCostModel, 'kie', activeCostParams);
  const removeBgEnabled = Boolean(removeBgModel && modelIsEnabled(removeBgModel, disabledIds));
  const upscaleFactorOptions = upscaleModel?.params?.find(p => p.key === 'upscale_factor')?.options || [];
  const upscaleResOptions = upscaleModel?.params?.find(p => p.key === 'resolution')?.options || [];

  const toolIcon = (t: Stroke['tool']) =>
    t === 'brush' ? <Brush className="h-3.5 w-3.5" />
      : t === 'eraser' ? <Eraser className="h-3.5 w-3.5" />
        : t === 'rectangle' ? <Square className="h-3.5 w-3.5" />
          : <Lasso className="h-3.5 w-3.5" />;

  useAgentTools({
    revision:[source,strokes,mode,method,tool,prompt,zoom,fitMode],blocked:pending,
    label:source?dims.w+' × '+dims.h:'',summary:mode+' · '+method,
    actions:{
      ...(mode!=='quick'&&{appendPrompt:value=>setPrompt(appendText(prompt,value))}),
      ...(source&&{
        zoomFit:()=>{setFitMode('screen');setZoom(1);},
        zoomIn:()=>setZoom(z=>Math.min(8,Number((z*1.25).toFixed(2)))),
        zoomOut:()=>setZoom(z=>Math.max(.25,Number((z/1.25).toFixed(2)))),
        ...(mode==='inpaint'&&{
          ...(strokes.length>0&&{undo}),
          ...(tools.includes('brush')&&{brush:()=>{setHandMode(false);setTool('brush');setCompare(false);setSplitCompare(false);}}),
          ...(tools.includes('eraser')&&{eraser:()=>{setHandMode(false);setTool('eraser');setCompare(false);setSplitCompare(false);}}),
        }),
      }),
    },
  });
  return (
    <section
      className="flex h-full min-h-0 flex-col bg-neutral-950 text-neutral-100"
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
      onDrop={e => { e.preventDefault(); if (!pending) void read(e.dataTransfer.files[0]); }}
    >
      {/* Compact Studio Header */}
      {!start && <header className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800/90 bg-neutral-950 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          {!source && <button type="button" className={btn} data-tip="" aria-label={ui('Open an image')} onClick={()=>setSetup(false)}><X size={16}/></button>}
          <label className={btn + ' cursor-pointer'}>
            <ImagePlus className="h-3.5 w-3.5 text-neutral-400" />{ui('Open from Finder')}
            <input type="file" aria-label={ui('Open image from Finder')} accept="image/*" className="sr-only" disabled={!!pending} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void read(f); }} />
          </label>
          <button className={btn} disabled={!!pending} onClick={() => setLibrary('source')}>{ui('Browse Library')}</button>
          <span className="rounded-md bg-neutral-900 px-2 py-1 font-mono text-[12px] text-neutral-400">
            {dims.w ? `${dims.w} × ${dims.h} px` : ui('Open an image')}
          </span>
          {sourceHistory.length > 0 && (
            <button className={btn} disabled={!!pending} data-tip={ui('Back to before: {0}', sourceHistory.at(-1)!.label)} onClick={revertSource}>
              <History className="h-3.5 w-3.5 text-amber-300" />{ui('Revert source')}
            </button>
          )}
        </div>

        {/* Mode Switcher */}
        <div role="tablist" aria-label={ui('Editor mode')} className="inline-flex items-center rounded-lg border border-neutral-800 bg-neutral-900 p-0.5">
          {([['quick', 'Quick Tools', Wand2], ['inpaint', 'Inpaint', Brush], ['whole', 'Whole Image', Sparkles]] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              data-testid={`mode-${id}`}
              data-tip={id==='quick' ? ui('1-click AI utilities & lossless frame tools · Scroll to zoom, Space + drag to pan') :
                id==='whole' ? ui('Full-image AI editing · no mask selection required') : undefined}
              aria-selected={mode === id}
              onClick={() => { setMode(id); if (id !== 'quick') setCropBox(null); }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${mode === id ? 'bg-violet-600 text-white shadow-sm' : 'text-neutral-400 hover:text-neutral-200'}`}
            >
              <Icon className="h-3.5 w-3.5" />{ui(label)}
            </button>
          ))}
        </div>

        {/* Fast Global Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="quick-remove-bg"
            disabled={!removeBgEnabled || !source || !!pending || isSubmitting}
            onClick={() => void runQuickTool(removeBgModel)}
            data-tip={ui('1-click remove background (Recraft Remove BG · 1 credit)')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" />{ui('Remove BG')} <span className="font-mono text-[12px] text-emerald-300">{ui('1 cr')}</span>
          </button>
          <button
            type="button"
            data-testid="save-to-library"
            disabled={!source || !!pending || savingLib}
            onClick={() => void saveToLibrary()}
            className={btn}
          >
            <Save className="h-3.5 w-3.5 text-violet-300" />{savingLib ? ui('Saving…') : ui('Save to Library')}
          </button>
          {savedNotice && <span className="text-xs text-emerald-300">{ui(savedNotice)}</span>}
        </div>
      </header>}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left Canvas Workspace */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Canvas Toolbar */}
          {source && <div className="image-tools flex flex-wrap items-center justify-between gap-1.5 border-b border-neutral-800/80 bg-neutral-900/50 px-3 py-1.5">
            <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  aria-label={ui('Pan hand tool')}
                  aria-pressed={handMode}
                  data-tip={ui('Hand / Pan tool (H or hold Space)')}
                  className={`${btn} ${handMode ? btnActive : ''}`}
                  onClick={() => setHandMode(v => !v)}
                >
                  <Hand className="h-3.5 w-3.5" /><span className="sr-only">{ui('Pan')}</span>
                </button>

              {mode === 'inpaint' && (
                <>
                  {tools.map(t => (
                    <button
                      key={t}
                      data-tip={t === 'rectangle' ? ui('Box') : ui(t[0].toUpperCase() + t.slice(1))}
                      className={`${btn} ${!handMode && tool === t ? btnActive : ''}`}
                      aria-pressed={!handMode && tool === t}
                      disabled={!!pending || method === 'segments'}
                      onClick={() => { setHandMode(false); setTool(t); setCompare(false); setSplitCompare(false); }}
                    >
                      {toolIcon(t)}<span className="sr-only">{t === 'rectangle' ? ui('Box') : ui(t[0].toUpperCase() + t.slice(1))}</span>
                    </button>
                  ))}
                  {tools.includes('brush') && (
                    <label data-tip={ui('Brush size')} className="flex items-center gap-1.5 px-1 py-1 text-xs text-neutral-300">
                      <span className="tabular-nums">{size}px</span>
                      <input aria-label={ui('Brush size')} className="w-20 accent-violet-500" type="range" min="4" max="400" value={size} onChange={e => setSize(Number(e.target.value))} />
                    </label>
                  )}
                  {tools.includes('brush') && (
                    <>
                      <button className={btn} disabled={!!pending || method === 'segments'} onClick={selectAll} data-tip={ui('Select entire image')}><SquareDashed size={16}/><span className="sr-only">{ui('Select All')}</span></button>
                      <button className={btn} disabled={!!pending || method === 'segments'} onClick={invertSelection} data-tip={ui('Invert current selection')}><Contrast size={16}/><span className="sr-only">{ui('Invert')}</span></button>
                    </>
                  )}
                  <button className={btn} disabled={!strokes.length || !!pending} onClick={undo} data-tip={ui('Undo (Cmd/Ctrl+Z)')}><Undo2 className="h-3.5 w-3.5" /><span className="sr-only">{ui('Undo')}</span></button>
                  <button className={btn} disabled={!redo.length || !!pending} onClick={redoOne} data-tip={ui('Redo (Cmd/Ctrl+Shift+Z)')}><Redo2 className="h-3.5 w-3.5" /><span className="sr-only">{ui('Redo')}</span></button>
                  <button className={btn} disabled={!!pending || !strokes.length} onClick={() => { setStrokes([]); setRedo([]); }} data-tip={ui('Clear selection')}><Trash2 className="h-3.5 w-3.5" /><span className="sr-only">{ui('Clear selection')}</span></button>
                </>
              )}

              {mode === 'quick' && cropBox && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {CROP_RATIOS.map(r => (
                    <button key={r.label} className={`${btn} ${cropRatio === r.value ? btnActive : ''}`} onClick={() => startCrop(r.value)}>{ui(r.label)}</button>
                  ))}
                  <button className="rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-violet-500" onClick={applyLocalCrop}>{ui('Apply crop')}</button>
                  <button className={btn} onClick={() => setCropBox(null)}><X className="h-3.5 w-3.5" />{ui('Cancel')}</button>
                </div>
              )}

            </div>

            {/* Viewport Zoom & Fit Group */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button className={btn} onClick={() => setZoom(z => Math.max(0.25, Number((z / 1.25).toFixed(2))))} data-tip="" aria-label={ui('Zoom out')}><ZoomOut className="h-3.5 w-3.5" /></button>
              <label className="flex items-center gap-1.5 text-xs text-neutral-300">
                <input aria-label={ui('Zoom')} className="w-20 accent-violet-500" type="range" min="0.25" max="8" step="0.05" value={zoom} onChange={e => setZoom(Number(e.target.value))} />
                <span className="w-11 text-right font-mono text-[12px] tabular-nums text-neutral-300">{dims.w ? `${zoomPct}%` : '—'}</span>
              </label>
              <button className={btn} onClick={() => setZoom(z => Math.min(8, Number((z * 1.25).toFixed(2))))} data-tip="" aria-label={ui('Zoom in')}><ZoomIn className="h-3.5 w-3.5" /></button>
              <button className={btn} aria-pressed={fitMode === 'screen' && zoom === 1} onClick={() => { setFitMode('screen'); setZoom(1); }} data-tip={ui('Fit entire image on screen (0)')}><Maximize2 className="h-3.5 w-3.5" /><span className="sr-only">{ui('Fit')}</span></button>
              <button className={btn} aria-pressed={fitMode === 'width' && zoom === 1} onClick={() => { setFitMode('width'); setZoom(1); }} data-tip={ui('Fit width')}><MoveHorizontal size={16}/><span className="sr-only">{ui('Fit width')}</span></button>
              <button className={btn} aria-pressed={fitMode === 'actual' && zoom === 1} onClick={() => { setFitMode('actual'); setZoom(1); }} data-tip={ui('Actual 100% pixels (1)')}><Scan className="h-3.5 w-3.5" />100%</button>
            </div>
          </div>}

          {/* Interactive Viewport */}
          <div
            ref={viewport}
            className={`relative flex-1 overflow-auto bg-neutral-900 p-4 select-none ${isPanning ? 'cursor-grab active:cursor-grabbing' : ''}`}
            onPointerDown={onViewportPointerDown}
            onPointerMove={onViewportPointerMove}
            onPointerUp={onViewportPointerUp}
            onPointerCancel={onViewportPointerUp}
            onPointerLeave={() => { onViewportPointerUp(); setCursorPos(null); }}
          >
            {source ? (
              <div className="grid min-h-full min-w-full place-items-center">
                <div
                  className="relative shadow-2xl ring-1 ring-neutral-700/70"
                  style={{ ...checkerBg, width: displayW, height: displayH }}
                >
                  <img
                    src={splitCompare && preview ? source : compare && preview ? preview : source}
                    alt={compare ? ui('Edited result') : ui('Original source')}
                    draggable={false}
                    className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                  />

                  {/* Before/After Split Overlay */}
                  {splitCompare && preview && (
                    <div className="pointer-events-none absolute inset-0 overflow-hidden">
                      <img
                        src={preview}
                        alt={ui('Edited result')}
                        draggable={false}
                        className="h-full w-full object-contain"
                        style={{ clipPath: `inset(0 0 0 ${splitPos}%)` }}
                      />
                      <div className="absolute inset-y-0 w-0.5 bg-violet-400 shadow-[0_0_8px_rgba(139,92,246,0.9)]" style={{ left: `${splitPos}%` }}>
                        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-violet-300 bg-neutral-950/90 px-1.5 py-0.5 text-[10px] font-medium text-violet-200">
                          {ui('Split')}
                        </div>
                      </div>
                      <input
                        aria-label={ui('Compare split slider')}
                        type="range"
                        min="0"
                        max="100"
                        value={splitPos}
                        onChange={e => setSplitPos(Number(e.target.value))}
                        className="pointer-events-auto absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
                      />
                    </div>
                  )}

                  {/* Interactive Selection Canvas (Kept as sole <canvas> when inpaint active) */}
                  {mode === 'inpaint' && (
                    <canvas
                      data-ui-role="selection-canvas" aria-label={ui('Selection canvas')}
                      ref={canvas}
                      width={dims.w}
                      height={dims.h}
                      className={`absolute inset-0 h-full w-full touch-none ${isPanning ? 'cursor-grab' : 'cursor-crosshair'}`}
                      style={{ opacity: compare || splitCompare || method === 'segments' ? 0 : 0.48, pointerEvents: compare || splitCompare || method === 'segments' || isPanning ? 'none' : 'auto' }}
                      onPointerDown={down}
                      onPointerMove={move}
                      onPointerUp={up}
                      onPointerLeave={() => setCursorPos(null)}
                      onPointerCancel={() => { active.current = null; setDraft(null); }}
                    />
                  )}

                  {/* Brush / Eraser Cursor Preview Ring */}
                  {mode === 'inpaint' && !isPanning && !compare && !splitCompare && (tool === 'brush' || tool === 'eraser') && method !== 'segments' && cursorPos && (
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border ${tool === 'eraser' ? 'border-amber-300/90 bg-amber-400/10' : 'border-white/90 bg-violet-500/10'}`}
                      style={{ left: cursorPos.x, top: cursorPos.y, width: Math.max(6, size * displayScale), height: Math.max(6, size * displayScale) }}
                    />
                  )}

                  {/* Interactive On-Canvas Crop Overlay */}
                  {mode === 'quick' && cropBox && dims.w > 0 && (() => {
                    const left = `${(cropBox[0] / dims.w) * 100}%`;
                    const top = `${(cropBox[1] / dims.h) * 100}%`;
                    const width = `${((cropBox[2] - cropBox[0]) / dims.w) * 100}%`;
                    const height = `${((cropBox[3] - cropBox[1]) / dims.h) * 100}%`;
                    return (
                      <div className="absolute inset-0 bg-black/55" onPointerMove={onCropPointerMove} onPointerUp={onCropPointerUp}>
                        <div
                          className="absolute cursor-move border-2 border-violet-400 bg-transparent shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
                          style={{ left, top, width, height }}
                          onPointerDown={e => onCropPointerDown('move', e)}
                        >
                          {(['nw', 'ne', 'sw', 'se'] as const).map(corner => (
                            <div
                              key={corner}
                              onPointerDown={e => onCropPointerDown(corner, e)}
                              className={`absolute h-3 w-3 rounded-sm border border-violet-300 bg-white ${corner.includes('n') ? '-top-1.5' : '-bottom-1.5'} ${corner.includes('w') ? '-left-1.5 cursor-nwse-resize' : '-right-1.5 cursor-nesw-resize'} ${corner === 'ne' || corner === 'sw' ? 'cursor-nesw-resize' : 'cursor-nwse-resize'}`}
                            />
                          ))}
                          <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-neutral-950/85 px-1.5 py-0.5 font-mono text-[10px] text-violet-200">
                            {Math.round(cropBox[2] - cropBox[0])} × {Math.round(cropBox[3] - cropBox[1])}
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            ) : start ? (
              <div className="studio-import">
                <div>
                  <h1>{ui('Image Editor')}</h1>
                  <textarea rows={3} aria-label={ui('Edit prompt')} placeholder={ui('What should change?')}
                    value={prompt} onChange={e=>setPrompt(e.target.value)}/>
                  <div className="studio-import-actions">
                    <label data-tip={ui('Open image from Finder')}><ImagePlus size={17}/>{ui('File')}
                      <input type="file" className="sr-only" aria-label={ui('Open image from Finder')} accept="image/*"
                        onChange={e=>{void read(e.currentTarget.files?.[0]);e.currentTarget.value='';}}/>
                    </label>
                    <button type="button" data-tip={ui('Browse Library')} onClick={()=>setLibrary('source')}><Images size={17}/>{ui('Library')}</button>
                    <button type="button" className="ml-auto" data-tip="" aria-label={ui('All tools')} onClick={()=>setSetup(true)}><SlidersHorizontal size={17}/></button>
                  </div>
                  {error && <p role="alert">{ui(error)}</p>}
                </div>
              </div>
            ) : <div className="grid h-full min-h-48 place-items-center text-sm text-neutral-400">{ui('Open an image')}</div>}
          </div>
        </div>

        {/* Right Contextual Inspector */}
        {!start && <aside className="w-full shrink-0 space-y-3 overflow-y-auto border-t border-neutral-800 bg-neutral-950 p-3 lg:w-84 lg:border-l lg:border-t-0">
          {/* QUICK TOOLS PANEL */}
          {mode === 'quick' && (
            <div data-testid="quick-tools-panel" className="space-y-3">
              <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-3 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">{ui('Background Removal')}</p>
                <p className="text-xs text-neutral-400">{ui('1-click cutout to transparent PNG without painting a mask.')}</p>
                <button
                  type="button"
                  data-testid="quick-remove-bg-btn"
                  disabled={!removeBgEnabled || !source || !!pending || isSubmitting}
                  onClick={() => void runQuickTool(removeBgModel)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-40"
                >
                  <Sparkles className="h-4 w-4" />{pending ? ui('Processing…') : ui('Remove Background · 1 credit')}
                </button>
                <button
                  type="button"
                  disabled={!source || !!pending}
                  onClick={() => {
                    const bgModel = pickEnabled(wholeModels, ['nano-banana-3', 'qwen2-1/image-to-image']);
                    if (bgModel) setWholeModelId(bgModel.logicalId);
                    setWholeBg('transparent');
                    if (!prompt.trim()) setPrompt('Isolate the main subject on a clean transparent background with crisp edges.');
                    setMode('whole');
                  }}
                  className={`${btn} w-full`}
                >
                  <Wand2 className="h-3.5 w-3.5 text-violet-300" />{ui('AI Cutout with Custom Prompt…')}
                </button>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-3 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">{ui('AI Upscale')}</p>
                <select
                  aria-label={ui('Upscale model')}
                  className={`${inputCls} w-full`}
                  value={upscaleModel?.logicalId || ''}
                  disabled={!!pending}
                  onChange={e => setUpscaleModelId(e.target.value)}
                >
                  {upscaleModels.map(m => <option key={m.logicalId} value={m.logicalId}>{m.name}</option>)}
                </select>
                {upscaleResOptions.length > 0 && (
                  <label className="flex items-center justify-between gap-2 text-xs">
                    <span>{ui('Resolution')}</span>
                    <select className={inputCls} value={upscaleRes} onChange={e => setUpscaleRes(e.target.value)}>
                      {upscaleResOptions.map(o => <option key={String(o.value)} value={String(o.value)}>{ui(o.label)}</option>)}
                    </select>
                  </label>
                )}
                {upscaleFactorOptions.length > 0 && (
                  <label className="flex items-center justify-between gap-2 text-xs">
                    <span>{ui('Factor')}</span>
                    <select className={inputCls} value={upscaleFactor} onChange={e => setUpscaleFactor(e.target.value)}>
                      {upscaleFactorOptions.map(o => <option key={String(o.value)} value={String(o.value)}>{ui(o.label)}</option>)}
                    </select>
                  </label>
                )}
                <p className="text-[12px] text-neutral-400">{cost.credits == null ? ui('Price varies by output pixels.') : ui('Estimated {0} credits', cost.credits)}</p>
                <button
                  type="button"
                  disabled={!upscaleModel || !modelIsEnabled(upscaleModel, disabledIds) || !source || !!pending || isSubmitting}
                  onClick={() => void runQuickTool(upscaleModel, { resolution: upscaleRes, upscaleFactor })}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-40"
                >
                  <ArrowUpCircle className="h-4 w-4" />{pending ? ui('Processing…') : ui('Upscale Image')}
                </button>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-3 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-neutral-300">{ui('Crop & Transform (Free)')}</p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button className={`${btn} ${cropBox ? btnActive : ''}`} disabled={!source || !!pending} onClick={() => cropBox ? setCropBox(null) : startCrop(null)}>
                    <Crop className="h-3.5 w-3.5" />{ui('Crop / Frame')}
                  </button>
                  <button className={btn} disabled={!source || !!pending} onClick={() => applyFlipRotate('rotate-cw')}>
                    <RotateCw className="h-3.5 w-3.5" />{ui('Rotate 90°')}
                  </button>
                  <button className={btn} disabled={!source || !!pending} onClick={() => applyFlipRotate('flip-x')}>
                    <FlipHorizontal2 className="h-3.5 w-3.5" />{ui('Flip H')}
                  </button>
                  <button className={btn} disabled={!source || !!pending} onClick={() => applyFlipRotate('flip-y')}>
                    <FlipVertical2 className="h-3.5 w-3.5" />{ui('Flip V')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* INPAINT / SELECTION PANEL */}
          {mode === 'inpaint' && (
            <>
              <div className="space-y-2 rounded-xl border border-neutral-800 bg-neutral-900/50 p-2.5">
                <label className="block text-[12px] font-medium text-neutral-400">{ui('Model')}</label>
                <select aria-label={ui('Edit model')} className={`${inputCls} w-full`} value={modelId} disabled={!!pending} onChange={e => chooseModel(e.target.value)}>
                  {!modelEnabled && <option value={modelId} disabled>{model.name} {ui('(disabled)')}</option>}
                  {inpaintModels.filter(m => modelIsEnabled(m, disabledIds)).map(m => <option key={m.logicalId} value={m.logicalId}>{m.name} · {ui(methodLabel[editMethods(m)[0]])}</option>)}
                </select>
                {methods.length > 1 && (
                  <select aria-label={ui('Edit method')} value={method} className={`${inputCls} w-full`} disabled={!!pending} onChange={e => chooseMethod(e.target.value as EditMethod)}>
                    {methods.map(m => <option key={m} value={m}>{ui(methodLabel[m])}</option>)}
                  </select>
                )}
                <details className="text-xs text-neutral-400">
                  <summary className="cursor-pointer font-medium text-violet-200">{ui(methodLabel[method])}</summary>
                  {method === 'box'
                    ? ui('Wan receives up to two exact pixel rectangles. Draw a box, not a brush mask.')
                    : method === 'coordinates'
                      ? ui('Draw rectangular regions. Seedream receives the original image and normalized coordinate tags (0–999), not a mask.')
                      : method === 'segments'
                        ? ui('Analyze objects, then select the segment thumbnails.')
                        : ui('Paint the area to change (or use Select All / Invert). The adapter exports an original-size PNG mask.')}
                </details>
              </div>

              {method === 'segments' && (
                <div className="space-y-2">
                  <button className={btn} disabled={!segmentMapEnabled || !source || !!pending || isSubmitting} onClick={() => void segmentMap()}>{ui('Analyze objects')}</button>
                  {mapJob?.status === 'failed' && <p className="text-xs text-red-300">{mapJob.error}</p>}
                  {mapJob?.status === 'success' && !segments.length && <p className="text-xs text-amber-300">{ui('No readable segments returned. See Activity for the provider result.')}</p>}
                  <div className="grid grid-cols-3 gap-2">
                    {segments.map(s => (
                      <button key={s.index} aria-pressed={selectedSegments.includes(s.index)} className={`${btn} flex-col ${selectedSegments.includes(s.index) ? btnActive : ''}`} disabled={!!pending} onClick={() => setSelectedSegments(old => old.includes(s.index) ? old.filter(v => v !== s.index) : [...old, s.index])}>
                        <img src={s.maskUrl} className="aspect-square w-full object-contain" alt={ui('Segment') + ' ' + s.index} />{s.name || s.index}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {model.id === 'ideogram/character-edit' && (
                <div className="space-y-2 rounded-lg border border-neutral-800 p-2 text-xs">
                  <p>{ui('Character reference:')} {characterRef ? ui('custom') : ui('source image (default)')}</p>
                  {characterRef && <img src={characterRef} alt={ui('Character reference')} className="h-16 object-contain" />}
                  <div className="flex flex-wrap gap-2">
                    <button className={btn} disabled={!!pending} onClick={() => setLibrary('character')}>{ui('Choose reference')}</button>
                    <label className={btn + ' cursor-pointer'}>Finder<input aria-label={ui('Character reference file')} type="file" accept="image/*" className="sr-only" disabled={!!pending} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void fileUrl(f).then(setCharacterRef).catch(x => setError(String(x))); }} /></label>
                    {characterRef && <button className={btn} onClick={() => setCharacterRef(null)}>{ui('Use source')}</button>}
                  </div>
                </div>
              )}

              <label className="block text-xs">
                {ui('Edit prompt')}
                <textarea aria-label={ui('Edit prompt')} className={`${inputCls} mt-1 w-full`} rows={3} placeholder={ui('What should change in the selected region?')} value={prompt} onChange={e => setPrompt(e.target.value)} />
              </label>

              {!!resolutionOptions.length && (
                <label className="flex items-center justify-between gap-2 text-xs">
                  <span>{ui('Resolution')}</span>
                  <select aria-label={ui('Edit resolution')} className={inputCls} value={resolution} onChange={e => setResolution(e.target.value)}>
                    {resolutionOptions.map(o => <option key={o.value} value={o.value}>{ui(o.label)}</option>)}
                  </select>
                </label>
              )}

              {source && (
                <div className="space-y-1 rounded-lg border border-neutral-800 bg-neutral-900/40 p-2 text-xs" aria-label={ui('Output aspect ratio')}>
                  <p>{ui('Source:')} {dims.w} × {dims.h} px</p>
                  <p className={aspect.unsupported ? 'text-amber-300' : 'text-neutral-300'}>{ui('Output ratio:')} {ui(aspect.label)}</p>
                  {aspect.unsupported && <p className="text-amber-300">{ui('Generation blocked to avoid silently cropping or changing the source proportions.')}</p>}
                </div>
              )}

              {method === 'coordinates' && (
                <>
                  <p className="break-all text-xs text-neutral-400" aria-label={ui('Selection coordinates')}>{tags || ui('Draw a box to see the coordinates.')}</p>
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 p-2 text-xs text-amber-200">
                    <ToggleSwitch label={ui('Accept coordinate editing limitations')} checked={allowCoordinates} onChange={setAllowCoordinates} disabled={!!pending} />
                    <span className="min-w-32 flex-1">{ui('Coordinate editing is documented by ByteDance but not live-verified via Kie. Results may vary; charges apply.')}</span>
                  </div>
                </>
              )}

              <p className="text-xs text-neutral-400">{cost.credits == null ? ui('Price varies; check provider billing.') : ui('Estimated') + ' ' + cost.credits + ' ' + ui('credits')}</p>
              {!modelEnabled && <p className="text-xs text-amber-300">{ui('This model is disabled. Choose another model or enable it in Settings → Model Manager.')}</p>}
              {selectionNotice && <p className="text-xs text-amber-300">{ui(selectionNotice)}</p>}
              <button
                className="w-full rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-40"
                disabled={!modelEnabled || !source || !prompt.trim() || !!pending || isSubmitting || aspect.unsupported || (method === 'coordinates' && (!allowCoordinates || !tags)) || !(method === 'segments' ? selectedSegments.length : strokes.length)}
                onClick={() => void generateInpaint()}
              >
                {pending ? ui('Processing…') : ui('Generate selected edit')}
              </button>
              {source && strokes.length > 0 && !boxMode && method !== 'segments' && (
                <button className={`${btn} w-full`} disabled={!!pending} onClick={() => download(maskPng(paintSelection(makeCanvas(dims.w, dims.h), strokes), method !== 'black-mask'), 'selection-mask.png')}>
                  {ui('Export mask PNG')}
                </button>
              )}
            </>
          )}

          {/* WHOLE-IMAGE AI EDIT PANEL */}
          {mode === 'whole' && (
            <div data-testid="whole-image-panel" className="space-y-3">
              <div className="space-y-2 rounded-xl border border-neutral-800 bg-neutral-900/50 p-2.5">
                <label className="block text-[12px] font-medium text-neutral-400">{ui('Whole-Image Model')}</label>
                <select aria-label={ui('Whole image model')} className={`${inputCls} w-full`} value={wholeModel.logicalId} disabled={!!pending} onChange={e => chooseWholeModel(e.target.value)}>
                  {wholeModels.filter(m => modelIsEnabled(m, disabledIds)).map(m => <option key={m.logicalId} value={m.logicalId}>{m.name}</option>)}
                </select>
                {supportsTransparentBackground(wholeModel) && (
                  <div className="space-y-1">
                    <span className="text-[12px] text-neutral-400">{ui('Background')}</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(['auto', 'transparent', 'opaque'] as const).map(bg => (
                        <button
                          key={bg}
                          type="button"
                          aria-pressed={wholeBg === bg}
                          onClick={() => setWholeBg(bg)}
                          className={`rounded-md border px-2 py-1 text-xs capitalize transition ${wholeBg === bg ? btnActive : 'border-neutral-700 bg-neutral-950 text-neutral-300 hover:bg-neutral-800'}`}
                        >
                          {bg}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {supportsReferenceImages(wholeModel) && (
                <div className="space-y-2 rounded-xl border border-neutral-800 bg-neutral-900/40 p-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-300">{ui('Reference images (')}{wholeRefs.length})</span>
                    <div className="flex gap-1">
                      <button className={btn} disabled={!!pending} onClick={() => setLibrary('whole-ref')}>{ui('+ Library')}</button>
                      <label className={btn + ' cursor-pointer'}>+ Finder<input type="file" accept="image/*" className="sr-only" disabled={!!pending} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void fileUrl(f).then(u => setWholeRefs(r => [...r, u])).catch(x => setError(String(x))); }} /></label>
                    </div>
                  </div>
                  {wholeRefs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {wholeRefs.map((refUrl, idx) => (
                        <div key={idx} className="group relative h-12 w-12 overflow-hidden rounded border border-neutral-700">
                          <img src={refUrl} alt={ui('Reference {0}', idx + 1)} className="h-full w-full object-cover" />
                          <button type="button" aria-label={ui('Remove reference {0}', idx + 1)} onClick={() => setWholeRefs(r => r.filter((_, i) => i !== idx))} className="absolute right-0.5 top-0.5 rounded bg-black/75 p-0.5 text-neutral-200 hover:text-red-300"><X className="h-3 w-3" /></button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <span className="text-[12px] text-neutral-400">{ui('Quick prompts')}</span>
                <div className="flex flex-wrap gap-1">
                  {WHOLE_PRESETS.map(p => (
                    <button
                      key={p.label}
                      type="button"
                      className="rounded-md border border-neutral-700/80 bg-neutral-900 px-2 py-1 text-[12px] text-neutral-300 hover:border-violet-400 hover:text-violet-200"
                      onClick={() => { setPrompt(p.text); if (p.bg && supportsTransparentBackground(wholeModel)) setWholeBg(p.bg); }}
                    >
                      {ui(p.label)}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block text-xs">
                {ui('Whole-image instruction')}
                <textarea aria-label={ui('Whole image prompt')} className={`${inputCls} mt-1 w-full`} rows={3} placeholder={ui('Describe the edit across the entire image...')} value={prompt} onChange={e => setPrompt(e.target.value)} />
              </label>

              {!!wholeResOptions.length && (
                <label className="flex items-center justify-between gap-2 text-xs">
                  <span>{ui('Resolution')}</span>
                  <select aria-label={ui('Whole image resolution')} className={inputCls} value={wholeRes} onChange={e => setWholeRes(e.target.value)}>
                    {wholeResOptions.map(o => <option key={o.value} value={o.value}>{ui(o.label)}</option>)}
                  </select>
                </label>
              )}

              {source && (
                <div className="space-y-1 rounded-lg border border-neutral-800 bg-neutral-900/40 p-2 text-xs">
                  <p className={wholeAspect.unsupported ? 'text-amber-300' : 'text-neutral-300'}>{ui('Output ratio:')} {ui(wholeAspect.label)}</p>
                </div>
              )}

              <p className="text-xs text-neutral-400">{cost.credits == null ? ui('Price varies; check provider billing.') : ui('Estimated') + ' ' + cost.credits + ' ' + ui('credits')}</p>
              <button
                type="button"
                className="w-full rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-40"
                disabled={!wholeEnabled || !source || !prompt.trim() || !!pending || isSubmitting || wholeAspect.unsupported}
                onClick={() => void generateWholeImage()}
              >
                {pending ? ui('Processing…') : ui('Generate whole-image edit')}
              </button>
            </div>
          )}

          {error && <p role="alert" className="text-sm text-red-300">{ui(error)}</p>}
          {job?.status === 'failed' && <p role="alert" className="text-sm text-red-300">{job.error}</p>}

          {/* SHARED RESULT & COMPOSITE INSPECTOR */}
          {result && (
            <div className="space-y-2 border-t border-neutral-800 pt-3">
              <div className="overflow-hidden rounded-lg border border-neutral-800 p-1" style={checkerBg}>
                <img src={preview} alt={ui('Generated candidate')} className="max-h-48 w-full object-contain" />
              </div>
              {resultDims && <p className="text-xs text-neutral-400">{ui('Provider output:')} {resultDims.w} × {resultDims.h} px</p>}
              {aspectMismatch && (
                <p role="alert" className="text-xs text-amber-300">{ui('The provider returned a different aspect ratio. Local compositing is disabled; the raw result is available without stretching.')}</p>
              )}
              <div className="flex flex-wrap gap-1.5">
                <button className={btn} onClick={() => { setSplitCompare(false); setCompare(v => !v); }}>{compare ? ui('Show original') : ui('Show result')}</button>
                <button className={`${btn} ${splitCompare ? btnActive : ''}`} onClick={() => { setCompare(false); setSplitCompare(v => !v); }}><Columns2 className="h-3.5 w-3.5" />{ui('Split')}</button>
                {submittedMode.current === 'inpaint' && submittedMethod.current !== 'segments' && submitted.current.length > 0 && (
                  <div className="flex w-full items-center gap-2 pt-1">
                    <label className="flex flex-1 items-center gap-1.5 text-[12px] text-neutral-400">
                      {ui('Feather')} {feather}px
                      <input type="range" min="0" max="24" step="1" value={feather} onChange={e => setFeather(Number(e.target.value))} className="w-20 accent-violet-500" />
                    </label>
                    <button className={btn} disabled={aspectMismatch || !resultDims} onClick={() => void preserve()}>{ui('Preserve outside selection')}</button>
                  </div>
                )}
                <button className={btn} onClick={() => applyDerivedSource(preview!, 'AI edit')}>{ui('Use result as new source')}</button>
                {composite ? (
                  <button className={btn} onClick={() => download(composite, 'local-edit.png')}>{ui('Export composite PNG')}</button>
                ) : (
                  <a className={btn} href={'/api/download?url=' + encodeURIComponent(result) + '&filename=image-edit.png'}>{ui('Download result')}</a>
                )}
              </div>
            </div>
          )}
        </aside>}
      </div>

      {library && (
        <MediaSourcePicker
          projectId={projectId}
          title={library === 'character' ? ui('Choose character reference') : library === 'whole-ref' ? ui('Add reference image') : ui('Choose source image')}
          kind="image"
          onClose={() => setLibrary(false)}
          onChoose={url => {
            if (library === 'character') setCharacterRef(url);
            else if (library === 'whole-ref') setWholeRefs(r => [...r, url]);
            else void open(url, false);
            setLibrary(false);
          }}
        />
      )}
    </section>
  );
}
