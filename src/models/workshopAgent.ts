// Providers can return sketches, advice or a reviewed workspace suggestion.
// They never receive an executable callback or direct access to the Studio.
import type {DirectorInput,DirectorReview,DirectedFilm} from './explainerDirector';
import type {BlockoutRequest,BlockoutProposal} from './blockout';
import type {MotionRequest,MotionCue} from './motion';
import type {AgentAction, WorkspaceBrief} from './agentActions';
import type {ProductionReviewContext,ProductionMediaProposal} from './productionAgent';
import type {SourceGrant,SentSource} from './workshopSources';
import { createLocalId } from '../lib/localId';
import {
  arrangements, treatments, MAX_STROKES, MAX_VERSIONS, putDesign, hasArtwork,
  DESIGN_WIDTH as W, DESIGN_HEIGHT as H,
  type DesignStroke, type DesignSource, type DesignVersion, type DesignItem, type Development,
} from './workshopDesign';

export const assistants = ['mediakie','codex','claude'] as const;
export const agentEngines = ['device','local','kie-deepseek','kie-gemini','kie-library','opencode'] as const;
export type Assistant = typeof assistants[number];
export type AgentEngine = typeof agentEngines[number];
export type AgentMode = 'chat' | 'draft' | 'blockout' | 'reframe' | 'object' | 'motion' | 'explainer';
export const assistantNames = { mediakie: 'MediaKie Agent', codex: 'Codex CLI', claude: 'Claude Code CLI' };
export const MAX_AGENT_IMAGES = 4;
export const MAX_MESSAGE = 2000;
export const MAX_AGENT_FILES = 5;
export const MAX_AGENT_FILE_TEXT = 32000;
export type AgentAttachment = { name:string; mime:string; text:string };
export type AgentContext = {estimatedTokens:number;targetTokens:number;sourceCount:number;summary:string;truncated:boolean};
export type AgentRunOptions = {
  model?:string; effort?:string; contextTokens?:number; rememberContext?:boolean; attachments?:AgentAttachment[];
};
export type AgentBilling = 'free' | 'account' | 'kie' | 'unknown';
export type AgentStatus = {
  agent: Assistant;
  engine?: AgentEngine;
  model: string;
  version?: string;
  destination: string;
  installed: boolean;
  connected: boolean;
  compatible: boolean;
  images: boolean;
  billing: AgentBilling;
  issue?: string;
  login?: string;
  globalInstructions?: boolean;
  localModels?: string[];
  models?: string[];
  efforts?: string[];
  effort?: string;
  contextTokens?: number;
  // False means a provider output cap is not independently verified/enforced.
  outputCapEnforced?: boolean;
  memoryWarning?: {sizeGB:number;memoryGB:number};
  // Indicates a previously validated model response, not just a successful --help.
  verified?: boolean;
  // Opt-in runtime is not OS sandboxed. This never implies a security certification.
  trustedLocal?: boolean;
};
export type AgentImage = { source: 'canvas' | 'image'; assetId?: string; jpeg: string };
export type AgentBrief = AgentRunOptions & {
  production?:boolean;
  director?:DirectorInput;
  motion?:MotionRequest;
  blockout?:BlockoutRequest;
  workspace?:WorkspaceBrief;
  references?:SourceGrant[];
  target: { itemId: string; versionId: string; revision: number };
  agent: Assistant;
  engine?: AgentEngine;
  localModel?: string;
  mode: AgentMode;
  prompt: string;
  summary: string;
  note: boolean;
  images: AgentImage[];
  language: 'en' | 'th';
};
export type AgentReview = AgentRunOptions & {
  production?:boolean;
  productionContext?:ProductionReviewContext;
  context?: AgentContext;
  director?:DirectorReview;
  motion?:MotionRequest;
  blockout?:BlockoutRequest;
  workspace?:WorkspaceBrief;
  references?:SentSource[];
  id: string;
  projectId: string;
  itemId: string;
  versionId: string;
  number: number;
  revision: number;
  status: AgentStatus;
  mode: AgentMode;
  prompt: string;
  summary: string;
  note: string;
  sent: { source: 'canvas' | 'image'; assetId?: string; role?: DesignSource['role'] }[];
  expiresAt: number;
  credits?: number;
  reserved: number;
};
export type SketchOption = {
  label: string;
  layout: 'keep' | DesignVersion['layout'];
  look: 'keep' | DesignVersion['look'];
  moon: DesignVersion['moon'] | null;
  lines: DesignStroke[];
};
export type AgentReply = { scene?:import('./productionScene').PresetSpec; productionProposal?:ProductionMediaProposal; film?:DirectedFilm; motion?:MotionCue[]; blockout?:BlockoutProposal; action?:AgentAction; answer: string; drafts: SketchOption[]; partial?: boolean };
export type AgentJob = {
  production?:boolean;
  workspace?:WorkspaceBrief;
  references?:SentSource[];
  id: string;
  projectId: string;
  itemId: string;
  versionId: string;
  number: number;
  revision: number;
  agent: Assistant;
  engine?: AgentEngine;
  model: string;
  effort?: string;
  contextTokens?: number;
  rememberContext?: boolean;
  context?: Omit<AgentContext,'summary'>;
  attachments?: AgentAttachment[];
  mode: AgentMode;
  prompt: string;
  summary: string;
  note: string;
  sent: AgentReview['sent'];
  createdAt: string;
  state: 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted';
  issue?: string;
  reply?: AgentReply;
  // Local snapshot for delayed drafts only. Never part of the model input.
  source?: DesignVersion;
  credits?: number;
  usage?: { input?: number; output?: number; reasoning?: number; usd?: number; credits?: number };
};

const integer = (n: unknown, min: number, max: number) => Number.isSafeInteger(n) && Number(n) >= min && Number(n) <= max;
const only = (obj: any, keys: string[]) => !!obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).every(k=>keys.includes(k));
const short = (x: unknown, max: number): x is string => typeof x === 'string' && !!x.trim() &&
  x.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x);
function validOption(d: any): d is SketchOption {
  return only(d,['label','layout','look','moon','lines']) && short(d.label,100) &&
    ['keep',...arrangements].includes(d.layout) && ['keep',...treatments].includes(d.look) &&
    (d.moon === null || (only(d.moon,['x','y','radius']) && integer(d.moon.radius,10,240) &&
      integer(d.moon.x,d.moon.radius,W-d.moon.radius) && integer(d.moon.y,d.moon.radius,H-d.moon.radius))) &&
    Array.isArray(d.lines) && d.lines.length<=32 && d.lines.every((s: any)=>
      only(s,['color','size','points']) && typeof s.color==='string' && /^#[\da-f]{6}$/i.test(s.color) &&
      integer(s.size,1,40) && Array.isArray(s.points) && s.points.length>=4 && !(s.points.length%2) &&
      s.points.length<=128 && s.points.every((p: any,i: number)=>integer(p,0,i%2 ? H : W)));
}

function changed(base: DesignVersion, draft: SketchOption) {
  return draft.lines.length || (draft.moon && (base.moon?.x!==draft.moon.x ||
    base.moon?.y!==draft.moon.y || base.moon?.radius!==draft.moon.radius)) ||
    (draft.look!=='keep' && draft.look!==base.look && hasArtwork(base)) ||
    (draft.layout!=='keep' && draft.layout!==base.layout &&
      base.sources.filter(s=>s.enabled && s.role==='picture').length>1);
}

export function parseAgentReply(raw: string, mode: AgentMode, base: DesignVersion): AgentReply {
  const text=raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,'').trim();
  if (mode==='chat' && !text.startsWith('{') && short(text,6000)) return {answer:text,drafts:[]};
  const bad = 'The assistant returned an invalid proposal. Your drawing is unchanged.';
  let data: any;
  try { data=JSON.parse(text); } catch { throw Error(bad); }
  if (!only(data,['answer','drafts']) || !short(data.answer,6000) || !Array.isArray(data.drafts)
    || data.drafts.length>2 || (mode==='chat' && data.drafts.length)) throw Error(bad);
  const drafts: SketchOption[]=[];
  for (const draft of data.drafts) {
    if (!validOption(draft) || base.strokes.length+draft.lines.length>MAX_STROKES || !changed(base,draft)) continue;
    const same = (a: SketchOption)=>JSON.stringify([a.look,a.layout,a.moon,a.lines]);
    if (!drafts.some(d=>same(d)===same(draft))) drafts.push(draft);
  }
  if (!drafts.length && data.drafts.length) throw Error(bad);
  return {answer:data.answer.trim(), drafts, ...(mode==='draft' && drafts.length<2 ? {partial:true} : {})};
}

// Build the proposal from the version captured at review, even when the
// director kept drawing in place. No version is inserted by a network callback.
export function agentOptions(job: AgentJob): DesignVersion[] {
  if (job.state!=='done' || job.mode!=='draft' || !job.source || !job.reply ||
    job.source.id!==job.versionId || job.source.number!==job.number) return [];
  const base=job.source;
  return job.reply.drafts.map((draft,index)=>{
    if (!validOption(draft) || base.strokes.length+draft.lines.length>MAX_STROKES) throw Error('Invalid Workshop proposal.');
    const {approval,proposal,...drawing}=base;
    return {
      ...drawing, id:job.id+'-'+index, number:0, parentId:base.id,
      look:draft.look==='keep'?base.look:draft.look,
      layout:draft.layout==='keep'?base.layout:draft.layout,
      ...(draft.moon ? {moon:draft.moon} : {}),
      strokes:[...base.strokes,...draft.lines],
      proposal:{
        requestId:job.id, agent:job.agent, model:job.model, revision:job.revision,
        kind:'agent', variant:index===0?'A':'B',
        // Chat history is private to the local project. Only keep the chosen
        // result label and explicit source references in portable drawings.
        direction:draft.label, note:'',
        ...(job.references?.length?{grants:job.references.map(({id,part})=>({id,part}))}:{}),
        sources:base.sources.filter(s=>s.enabled && job.sent.some(i=>i.assetId===s.assetId)),
      },
    };
  });
}

export function receiveAgentDrafts(projectId: string, d: Development, job: AgentJob) {
  const item=d?.items.find(i=>i.id===job.itemId);
  if (!item || job.projectId!==projectId || !item.versions.some(v=>v.id===job.versionId))
    throw Error('Return to the original design to review this result.');
  if (d.items.some(i=>i.versions.some(v=>v.proposal?.requestId===job.id))) return d;
  const options=agentOptions(job);
  if (!options.length) throw Error('No editable drafts were returned.');
  if (item.versions.length+options.length>MAX_VERSIONS) throw Error('This design has reached its version limit.');
  const versions=options.map((v,i)=>({...v,id:createLocalId(),number:item.nextNumber+i}));
  const next: DesignItem={...item, versions:[...item.versions,...versions],nextNumber:item.nextNumber+versions.length};
  return {...putDesign(d,next),activeItemId:d.activeItemId};
}
