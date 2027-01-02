import {kiePlanner} from './kieAgentModels';
// Model capability metadata is intentionally conservative. Model names alone do not
// establish a provider's reasoning flags, price, output limit or tool support.
export type AgentReasoningEffort = 'default'|'none'|'minimal'|'low'|'medium'|'high'|'xhigh'|'max';
export type AgentCapabilityRecord = {
  engine:string;
  model:string;
  transport:'device'|'cli'|'openai-compatible'|'kie-responses'|'kie-gemini'|'kie-messages'|'kie-completions'|'opencode-v2';
  reasoning:'none'|'provider-default'|'unverified';
  efforts:readonly AgentReasoningEffort[];
  contextMin?:number;
  contextMax?:number;
  toolCalling:boolean;
  images:boolean;
  status:'available'|'experimental'|'unverified';
};
const defaultEfforts=['default'] as const;
export const OPENCODE_CONTEXT_LIMITS={min:4096,default:16384,max:32768} as const;
export const OPENCODE_EFFORTS=defaultEfforts;
export function agentCapabilities(engine:string,model=''):AgentCapabilityRecord {
  const base={engine,model,efforts:defaultEfforts,toolCalling:false,images:false,reasoning:'unverified' as const,status:'unverified' as const};
  if(engine==='device')return {...base,transport:'device',reasoning:'none',status:'available'};
  if(engine==='codex'||engine==='claude')return {...base,transport:'cli',reasoning:'provider-default',images:true};
  if(engine==='kie-library'){
    const planner=kiePlanner(model);
    if(planner){
      const transports={responses:'kie-responses',messages:'kie-messages',gemini:'kie-gemini',completions:'kie-completions'} as const;
      const record=KIE_CAPABILITY_CATALOG.find(c=>c.exampleModel===model);
      return {...base,transport:transports[planner.protocol],images:planner.images,reasoning:'provider-default',
        efforts:record?.implementation==='direct-planner-only'?record.documentedEfforts:defaultEfforts,status:'experimental'};
    }
  }
  if(engine==='kie-deepseek')return {...base,transport:'kie-responses',images:true,reasoning:'provider-default'};
  if(engine==='kie-gemini')return {...base,transport:'kie-gemini',images:true,reasoning:'provider-default'};
  if(engine==='opencode')return {...base,transport:'opencode-v2',reasoning:'provider-default',
    status:'experimental',contextMin:OPENCODE_CONTEXT_LIMITS.min,contextMax:OPENCODE_CONTEXT_LIMITS.max};
  return {...base,transport:'openai-compatible'};
}


// Documentary catalog only. These entries never enable new endpoints, models,
// tool execution, billing, or routing. Only kieAgentModels.ts and the saved
// selection authorize a market route. Live acceptance is a separate step.
// Source: official Kie model and agent protocol docs, not model-name inference.
export type KieFamilyCapability={
  family:'deepseek'|'gemini'|'gpt-astra'|'claude'|'grok'|'kimi';
  exampleModel?:string;
  endpoint:string;
  modelList?:string;
  protocol:'responses'|'gemini-stream'|'anthropic-messages';
  documentedEfforts:readonly AgentReasoningEffort[];
  reasoningField?:string;
  providerChatOnly?:boolean;
  outputLimit:'unsupported'|'documented'|'unverified';
  implementation:'direct-planner-only'|'agent-library'|'candidate';
  validation:'mock-only'|'unverified';
  autonomousTools:false;
  liveVerified:false;
  source:string;
  note?:string;
};
export const KIE_CAPABILITY_CATALOG:readonly KieFamilyCapability[]=[
  {family:'deepseek',exampleModel:'deepseek-v4-1-flash',endpoint:'/openai/v1/responses',
    protocol:'responses',documentedEfforts:['default','none','minimal','low','medium','high','xhigh','max'],
    reasoningField:'reasoning.effort',providerChatOnly:true,outputLimit:'unsupported',
    implementation:'direct-planner-only',validation:'mock-only',autonomousTools:false,liveVerified:false,
    source:'https://docs.kie.ai/market/deepseek-v4-1-flash',
    note:'Kie marks V4.1 Flash Chat-only; max_output_tokens has no effect. Estimates are not a hard spend/output cap.'},
  {family:'gemini',exampleModel:'gemini-3-8-flash',endpoint:'/gemini/v1/models/gemini-3-8-flash:streamGenerateContent',
    protocol:'gemini-stream',documentedEfforts:['default','low','high'],
    reasoningField:'generationConfig.thinkingConfig.thinkingLevel',providerChatOnly:true,outputLimit:'unverified',
    implementation:'direct-planner-only',validation:'mock-only',autonomousTools:false,liveVerified:false,
    source:'https://docs.kie.ai/market/gemini/gemini-3-8-flash',
    note:'Kie marks Gemini 3.8 Flash Chat-only. Streaming response includes usageMetadata and credits_consumed.'},
  {family:'gpt-astra',exampleModel:'gpt-6-3-astra',endpoint:'/codex/v1/responses',
    protocol:'responses',documentedEfforts:['default','low','medium','high','xhigh','max'],
    reasoningField:'reasoning.effort',outputLimit:'documented',
    implementation:'agent-library',validation:'mock-only',autonomousTools:false,liveVerified:false,
    source:'https://docs.kie.ai/market/chat/gpt-6-3-astra',
    note:'Direct market and agent protocol paths are distinct. Discover exact supported levels per model before enabling.'},
  {family:'claude',exampleModel:'claude-opus-5-6',endpoint:'/claude/v1/messages',
    protocol:'anthropic-messages',documentedEfforts:['default'],outputLimit:'unverified',
    implementation:'agent-library',validation:'mock-only',autonomousTools:false,liveVerified:false,
    source:'https://docs.kie.ai/market/claude/claude-opus-5-6',
    note:'Uses the Kie market Messages route with default reasoning.'},
  {family:'grok',exampleModel:'grok-4-7',endpoint:'/grok/v1/responses',
    protocol:'responses',documentedEfforts:['default'],outputLimit:'unverified',
    implementation:'agent-library',validation:'mock-only',autonomousTools:false,liveVerified:false,
    source:'https://docs.kie.ai/market/grok/grok-4-7',
    note:'The market Responses route has a separate list of supported IDs.'},
  {family:'kimi',exampleModel:'kimi-k3-1-pro',endpoint:'/openai/v1/responses',
    protocol:'responses',documentedEfforts:['default','low','high','max'],
    reasoningField:'reasoning.effort',providerChatOnly:true,outputLimit:'unverified',
    implementation:'agent-library',validation:'mock-only',autonomousTools:false,liveVerified:false,
    source:'https://docs.kie.ai/market/kimi/kimi-k3-1-pro',
    note:'K3.1 Pro is documented Chat-only. Uses default reasoning and no web search.'},
];
