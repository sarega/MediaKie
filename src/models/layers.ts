import {createLocalId} from '../lib/localId';
export interface CanvasLayer {
  id: string;
  name: string;
  url: string;
  originalUrl: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  opacity: number;
  visible: boolean;
  revisions: LayerCandidate[];
}

export interface LayerDocument {
  id: string;
  width: number;
  height: number;
  original: string;
  originalWidth: number;
  originalHeight: number;
  layers: CanvasLayer[];
  decomposition?: {urls: string[]; unitCredits: number; chargedCredits?: number};
}

export interface LayerCandidate {
  documentId: string;
  targetId: string;
  baseLayer: CanvasLayer;
  url: string;
  width: number;
  height: number;
  x: number;
  y: number;
  scale: number;
  hasTransparency: boolean;
  jobId: string;
  prompt: string;
  estimatedCredits: number;
  chargedCredits?: number;
}

export interface LayerRequest {
  kind: 'split' | 'edit';
  documentId: string;
  historyId: string;
  jobId?: string;
  target?: CanvasLayer;
  prompt: string;
  unitCredits: number;
}

export interface LayerProject {
  doc: LayerDocument | null;
  undo: LayerDocument[];
  redo: LayerDocument[];
  pending: LayerRequest | null;
  candidate: LayerCandidate | null;
}

export function newLayer(url: string, index: number, width: number, height: number): CanvasLayer {
  return {id:createLocalId(), name:index === 0 ? 'Background' : 'Layer '+index,
    url,originalUrl:url,x:0,y:0,width,height,scale:1,opacity:1,visible:true,revisions:[]};
}

export function patchLayer(doc: LayerDocument, id: string, patch: Partial<Omit<CanvasLayer,'id'>>): LayerDocument {
  return {...doc,layers:doc.layers.map(layer => layer.id === id ? {...layer,...patch} : layer)};
}

export function moveLayer(doc: LayerDocument, id: string, delta: number): LayerDocument {
  const layers = [...doc.layers];
  const from = layers.findIndex(layer => layer.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= layers.length) return doc;
  [layers[from], layers[to]] = [layers[to], layers[from]];
  return {...doc,layers};
}

export function applyCandidate(doc: LayerDocument, candidate: LayerCandidate, confirm: boolean): LayerDocument | null {
  const target = doc.layers.find(layer => layer.id === candidate.targetId);
  if (doc.id !== candidate.documentId || !target ||
      JSON.stringify({...target,revisions:[]}) !== JSON.stringify(candidate.baseLayer)) return null;
  const {url,width,height,x,y,scale} = candidate;
  return patchLayer(doc,target.id,{url,width,height,x,y,scale,
    revisions:confirm ? [...target.revisions,candidate] : target.revisions});
}

export function drawLayers(ctx: CanvasRenderingContext2D, doc: LayerDocument, images: Map<string,CanvasImageSource>) {
  ctx.clearRect(0,0,doc.width,doc.height);
  for (const layer of doc.layers) {
    const image = images.get(layer.url);
    if (!layer.visible || !image) continue;
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    ctx.drawImage(image,layer.x,layer.y,layer.width*layer.scale,layer.height*layer.scale);
    ctx.restore();
  }
}

export function composeDecomposition(doc: LayerDocument, sources: {url:string;format:string;width:number;height:number;transparent:boolean}[],
    unitCredits: number, chargedCredits?: number): {doc:LayerDocument; warning?:string} {
  const decomposition = {urls:sources.map(source => source.url),unitCredits,chargedCredits};
  const backgrounds = sources.filter(source => source.format === 'jpeg' && !source.transparent);
  const background = backgrounds.length === 1 ? backgrounds[0] : null;
  if (!background || sources.some(source => source !== background && (source.format !== 'png' || !source.transparent ||
    source.width !== background.width || source.height !== background.height))) {
    return {doc:{...doc,decomposition},warning:'Kie returned images whose placement or background could not be verified. The outputs are available below and the composition is unchanged.'};
  }
  return {doc:{...doc,decomposition,width:background.width,height:background.height,
    layers:[background,...sources.filter(source => source !== background)]
      .map((source,index) => newLayer(source.url,index,source.width,source.height))}};
}
