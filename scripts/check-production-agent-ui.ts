// Pure UI boundary tests, no inference or persistent project mutation.
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {productionMediaKinds,productionToolCatalog,type ProductionCapability,type ProductionMediaProposal} from '../src/models/productionTools';
import type {ProductionReviewContext as ReviewContext} from '../src/models/productionAgent';
import type {AgentReview,AgentStatus} from '../src/models/workshopAgent';
import {ProductionScope,ProductionTools,ProductionCapabilities,ProductionProposalCard,parseProductionCatalog,supportsProduction,loadProductionTools} from '../src/components/workshop/ProductionTools';
import {ReviewAgentSend} from '../src/components/workshop/AgentReview';

const capabilities:ProductionCapability[]=productionMediaKinds.map(kind=>({
  kind,state:kind==='3d'?'unavailable':'review-only',
  reason:'Fixture capability. No generation occurs.',
}));
const catalog={tools:[...productionToolCatalog],capabilities};
assert.deepEqual(parseProductionCatalog(catalog),catalog);
for(const malformed of [null,{}, {...catalog,tools:[]}, {...catalog,tools:[...catalog.tools,catalog.tools[0]]},
  {...catalog,tools:[{...catalog.tools[0],command:'rm -rf /'}]}, {...catalog,tools:[{...catalog.tools[0],mode:'execute'}]},
  {...catalog,capabilities:undefined}, {...catalog,capabilities:capabilities.slice(1)}, {...catalog,capabilities:[...capabilities.slice(1),capabilities[1]]},
  {...catalog,capabilities:capabilities.map(c=>({...c,state:'execute'}))}, {...catalog,capabilities:capabilities.map(c=>({...c,reason:'x'.repeat(601)}))}])
  assert.throws(()=>parseProductionCatalog(malformed),/Production tools are not available/);
for(const engine of ['device','local','kie-deepseek','kie-gemini'])assert.ok(supportsProduction('mediakie',engine,'chat'));
for(const engine of ['opencode','unknown',undefined])assert.equal(supportsProduction('mediakie',engine,'chat'),false);
assert.equal(supportsProduction('codex','local','chat'),false);
assert.equal(supportsProduction('claude','local','chat'),false);
assert.equal(supportsProduction('mediakie','local','motion'),false);

// Catalog retrieval is project-scoped and GET-only. No model call or mutation.
const oldFetch=globalThis.fetch;
try{
  const calls:{path:string;method?:string;header:string|null;body?:BodyInit|null}[]=[];
  globalThis.fetch=async(path,init)=>{
    calls.push({path:String(path),method:init?.method,header:new Headers(init?.headers).get('X-MediaKie-Workshop'),body:init?.body});
    return Response.json(catalog);
  };
  assert.deepEqual(await loadProductionTools('film A'),catalog);
  assert.deepEqual(calls,[{path:'/api/projects/film%20A/workshop-agent/production/tools',method:'GET',header:'1',body:undefined}]);
}finally{globalThis.fetch=oldFetch;}
const scope=(enabled:boolean)=>renderToStaticMarkup(React.createElement(ProductionScope,{enabled,device:true,disabled:false,change:()=>{}}));
assert.match(scope(false),/role="switch" aria-label="Production Agent" aria-checked="false"/);
assert.match(scope(true),/No LLM, no automatic generation/);
const catalogMarkup=renderToStaticMarkup(React.createElement(ProductionTools,{projectId:'film'}));
assert.match(catalogMarkup,/Checking production tools/);
assert.doesNotMatch(catalogMarkup,/data-testid="production-tools-list"/);
const capabilityMarkup=renderToStaticMarkup(React.createElement(ProductionCapabilities,{capabilities}));
assert.match(capabilityMarkup,/data-media-kind="image" data-capability-state="review-only"/);
assert.match(capabilityMarkup,/data-media-kind="motion" data-capability-state="review-only"/);

const context:ReviewContext={
  revision:17,project:{brief:'Only reviewed project data',look:'Moonlight',sceneCount:1,shotCount:1,mediaCount:1,
    scenes:[{id:'s1',title:'Opening',notes:'Sky'}],shots:[{id:'sh1',sceneId:'s1',title:'Night',action:'Moon rises',camera:'35 mm'}],
    sequence:{name:'Cut',clips:2,audio:1}},assets:[{id:'a1',name:'Moon plate',kind:'image',role:'reference'}],capabilities,truncated:false,
};
const status:AgentStatus={agent:'mediakie',engine:'device',model:'MediaKie',destination:'',installed:true,connected:true,compatible:true,images:false,billing:'free'};
const plan:AgentReview={id:'review',projectId:'film',itemId:'workspace',versionId:'workspace-v1',number:0,revision:0,status,mode:'chat',
  production:true,productionContext:context,prompt:'image: moonlight',summary:'',note:'',sent:[],expiresAt:Date.now()+10000,reserved:0};
const review=(p:AgentReview)=>renderToStaticMarkup(React.createElement(ReviewAgentSend,{plan:p,images:[],assets:[],name:'Film',sending:false,stale:false,onBack:()=>{},onSend:()=>{}}));
const approved=review(plan);
assert.match(approved,/data-testid="review-production-context"/);
assert.match(approved,/Only reviewed project data/);
assert.match(approved,/Moon plate/);
assert.match(approved,/No direct file, shell or executable access/);
assert.match(approved,/Creating media is a separate request/);
assert.match(approved,/data-testid="agent-send"/);
assert.doesNotMatch(approved,/<button[^>]*disabled=""[^>]*data-testid="agent-send"/);
assert.match(review({...plan,productionContext:undefined}),/Production context is unavailable/);
assert.match(review({...plan,productionContext:undefined}),/<button[^>]*disabled=""[^>]*data-testid="agent-send"/);
assert.doesNotMatch(review({...plan,production:false,productionContext:undefined}),/data-testid="review-production-context"/);

const proposal:ProductionMediaProposal={id:'proposal-'+ 'a'.repeat(64),projectId:'film',baseRevision:17,mediaKind:'image',
  prompt:'A moonlit scene <script>alert(1)</script>',assetIds:['a1'],status:'review-required',budget:'review-required'};
const proposalMarkup=(p:ProductionMediaProposal)=>renderToStaticMarkup(React.createElement(ProductionProposalCard,{proposal:p,disabled:false,handoff:()=>{}}));
const proposed=proposalMarkup(proposal);
assert.match(proposed,/data-testid="production-proposal"/);
assert.match(proposed,/&lt;script&gt;/);
assert.doesNotMatch(proposed,/<script>/);
assert.match(proposed,/No media generation was submitted/);
assert.match(proposed,/Opening the reviewed draft does not submit a generation/);
assert.match(proposed,/data-testid="production-review-create"/);
assert.match(proposalMarkup({...proposal,mediaKind:'motion'}),/Review in Explainer/);
assert.match(proposalMarkup({...proposal,mediaKind:'sound'}),/Review in Sound Studio/);
assert.match(proposalMarkup({...proposal,mediaKind:'3d',assetIds:[],prompt:'Bloodshot Coast'}),/Review in Bloodshot/);
assert.equal(proposalMarkup({...proposal,id:'invalid'}),'');
console.log('Production Agent UI: scoped GET catalog, invalid capabilities rejected, supported modes, explicit review snapshot, proposal-only Create handoff and no direct generation.');
