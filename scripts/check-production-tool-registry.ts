import assert from 'node:assert/strict';
import {emptyStudio,type ProductionAsset,type ProductionLibrary,type ProductionShot} from '../src/models/assets';
import {productionToolCatalog,productionCapabilities,productionSafeText,runProductionTool,validProductionMediaProposal,type ProductionToolContext} from '../providers/production-tool-registry';

const A:ProductionAsset={id:'frame_1',name:'Moonlit forest',kind:'image',role:'storyboard',tags:['night','ref'],source:'imported',
  url:'/projects/film-a/library/private name.png',createdAt:'2027-01-02',originalFilename:'/Users/A/Secret Name.png',
  generationPrompt:{original:'DO NOT DISCLOSE hidden provider details'},metadata:{mimeType:'image/png',width:2048,height:1024,bytes:98765}};
const B:ProductionAsset={...A,id:'second_video',name:'/opt/External Secret Folder/private.mp4',kind:'video',role:'video',
  tags:['/var/Root Secret Name', 'https://secret.example/path with spaces'],url:'/projects/film-a/library/private.mp4',
  metadata:{duration:5,width:1920,height:1080,fps:24}};
const other:ProductionAsset={...A,id:'other_project_asset',name:'Other project reference',url:'/projects/film-b/library/private.jpg'};
const shot:ProductionShot={id:'shot_1',sceneId:'scene_1',title:'Establishing shot',action:'A tree in the moonlight.',camera:'24 mm',
  lighting:'Cool',dialogue:'None',duration:5,referenceAssetIds:[A.id,other.id],approvedAssetId:other.id,storyboardAssetId:A.id,
  modelId:'provider-secret',category:'text-to-video',settings:{command:'do not expose',path:'/private/hidden'}};
const studio=emptyStudio();studio.brief='A forest at night';studio.look='Cinematic';studio.scenes=[{id:'scene_1',title:'Forest',notes:'Read /root/Confidential Source Folder/a.txt'}];
studio.shots=[shot];studio.sequence.ratio='16:9';
const library:ProductionLibrary={schemaVersion:1,revision:9,assets:[A,B],studio};
const ctx:ProductionToolContext={projectId:'film-a',library};
const run=(tool:string,args:unknown={})=>runProductionTool(ctx,{tool,args});
const read=(tool:string,args:unknown={})=>{
  const result=run(tool,args);assert.equal(result.kind,'read');
  if(result.kind!=='read')throw Error('Expected a read');
  return result.data as any;
};
const unchanged=structuredClone(library);
assert.equal(productionToolCatalog.length,5);
assert.ok(Object.isFrozen(productionToolCatalog)&&productionToolCatalog.every(Object.isFrozen));
assert.ok(productionToolCatalog.every(t=>t.available&&(t.mode==='read'||t.mode==='propose')));
const project=read('project.inspect');
assert.equal(project.brief,'A forest at night');
assert.equal(project.scenes[0].notes,'[redacted reference]');
assert.equal(project.sequence.ratio,'16:9');
assert.equal(project.mediaCount,2);
assert.ok(!JSON.stringify(project).includes('provider-secret'));
const media=read('library.list',{limit:1});assert.equal(media.assets[0].id,A.id);assert.equal(media.assets.length,1);
assert.equal(media.total,2);assert.equal(media.nextOffset,1);
assert.equal(read('library.list',{offset:1}).assets[0].name,'[redacted reference]');
assert.deepEqual(read('library.list',{kind:'image',query:'moonlit'}).assets.map((a:any)=>a.id),[A.id]);
const serialized=JSON.stringify(read('library.list'));
for(const forbidden of ['url','originalFilename','generationPrompt','provider details','mimeType','bytes','External Secret','Root Secret','secret.example','private.mp4','/projects/'])assert.ok(!serialized.includes(forbidden),forbidden);
const info=read('shot.inspect',{shotId:'shot_1'});
assert.deepEqual(info.referenceAssetIds,[A.id]);assert.equal(info.approvedAssetId,undefined);assert.equal(info.storyboardAssetId,A.id);
assert.ok(!JSON.stringify(info).includes('other_project_asset'));assert.ok(!JSON.stringify(info).includes('command'));assert.ok(!JSON.stringify(info).includes('provider-secret'));
for(const path of ['/root/Hidden Name/a.png','/workspace/Another Secret/b.png','ref: /opt/Company Secret Name/c.txt','\\\\server\\Secret Share\\a.mp4','C:\\Users\\Secret Name\\clip.mov','../Parent Folder/asset.wav','shots/private.mov','https://secret.example/path with spaces','smb://host/share/secret','file:///private/hidden','data:image/png;base64,abcd'])
  assert.equal(productionSafeText(path,120),'[redacted reference]',path);
assert.equal(productionSafeText('A wide shot in 16:9',120),'A wide shot in 16:9');
const caps=productionCapabilities(ctx);assert.equal(caps.find(c=>c.kind==='image')?.state,'review-only');
for(const k of ['sound','motion'])assert.equal(caps.find(c=>c.kind===k)?.state,'review-only');
assert.equal(caps.find(c=>c.kind==='3d')?.state,'unavailable');
assert.equal(run('media.propose',{mediaKind:'sound',prompt:'Gentle wind',duration:4}).kind,'proposal');
assert.equal(run('media.propose',{mediaKind:'motion',prompt:'title "Opening"',duration:4}).kind,'proposal');
const local3d={...ctx,capabilities:[{kind:'3d',state:'review-only',reason:'Verified local preset'}]} as ProductionToolContext;
assert.equal(runProductionTool(local3d,{tool:'media.propose',args:{mediaKind:'3d',prompt:'Bloodshot Coast'}}).kind,'proposal');
assert.throws(()=>runProductionTool(local3d,{tool:'media.propose',args:{mediaKind:'3d',prompt:'Arbitrary custom scene'}}));
const malformedContext=structuredClone(ctx);
(malformedContext.library.studio!.sequence as any).ratio='/private/Secret project ratio';
(malformedContext.library.assets[0] as any).role='/private/Secret role';
(malformedContext.library.assets[0] as any).tags={secret:'hi'};
(malformedContext.library.assets[0] as any).metadata={duration:'leak',width:'leak',height:Infinity};
const badProject=runProductionTool(malformedContext,{tool:'project.inspect',args:{}});
const badMedia=runProductionTool(malformedContext,{tool:'library.list',args:{query:'moonlit'}});
assert.ok(!JSON.stringify([badProject,badMedia]).includes('/private/'));
assert.ok(!JSON.stringify(badMedia).includes('leak'));
const capCtx={...ctx,capabilities:[{kind:'filesystem',state:'available',reason:'can run shell'},{kind:'image',state:'fake',reason:'some fake provider'},{kind:'video',state:'available',reason:'A verified app adapter.'}]} as unknown as ProductionToolContext;
const safeCaps=productionCapabilities(capCtx);assert.equal(safeCaps.length,7);
assert.equal(safeCaps.find(c=>c.kind==='image')?.state,'review-only');assert.equal(safeCaps.find(c=>c.kind==='video')?.state,'available');
assert.ok(!JSON.stringify(safeCaps).includes('filesystem'));assert.ok(!JSON.stringify(safeCaps).includes('shell'));
const request={mediaKind:'video',prompt:'Moonlit forest camera moves slowly',assetIds:[A.id],shotId:shot.id,duration:5,modelId:'known-shape:image-to-video'};
const result=run('media.propose',request);
assert.equal(result.kind,'proposal');
if(result.kind!=='proposal')throw Error('Expected a proposal');
const proposal=result.proposal;assert.ok(validProductionMediaProposal(proposal));
assert.equal(proposal.projectId,'film-a');assert.equal(proposal.baseRevision,9);assert.equal(proposal.status,'review-required');assert.equal(proposal.budget,'review-required');
assert.ok(Object.isFrozen(result)&&Object.isFrozen(proposal)&&Object.isFrozen(proposal.assetIds));
assert.deepEqual(result,run('media.propose',request));
const revised=runProductionTool({...ctx,library:{...library,revision:10}},{tool:'media.propose',args:request});
assert.equal(revised.kind,'proposal');if(revised.kind==='proposal')assert.notEqual(revised.proposal.id,proposal.id);
assert.ok(!validProductionMediaProposal({...proposal,approved:true}));
assert.ok(!validProductionMediaProposal({...proposal,id:'unchecked'}));
assert.ok(!validProductionMediaProposal({...proposal,assetIds:['../outside']}));
assert.ok(!validProductionMediaProposal({...proposal,assetIds:[A.id,A.id]}));
assert.ok(!validProductionMediaProposal({...proposal,mediaKind:'image',duration:10}));
assert.ok(!validProductionMediaProposal({...proposal,projectId:'../../outside'}));
assert.throws(()=>runProductionTool({...ctx,projectId:'../outside'},{tool:'project.inspect',args:{}}),/scope unavailable/);
const attackCalls:unknown[]=[null,{},[],{tool:'terminal.exec',args:{command:'ls'}},{tool:'filesystem.read',args:{path:'/etc/passwd'}},
  {tool:'project.inspect',args:{projectId:'film-b'}},{tool:'project.inspect',args:{},projectId:'film-b'},
  {tool:'library.list',args:{path:'/Users/a'}},{tool:'library.list',args:{url:'https://host/'}},{tool:'library.list',args:{limit:31}},
  {tool:'library.list',args:{limit:0}},{tool:'library.list',args:{offset:-1}},{tool:'library.list',args:{query:'x'.repeat(121)}},
  {tool:'library.list',args:{kind:'executable'}},{tool:'library.list',args:{role:'private'}},
  {tool:'shot.inspect',args:{shotId:'film-b/shot'}},{tool:'shot.inspect',args:{shotId:'other_shot'}},
  {tool:'media.propose',args:{...request,assetIds:[other.id]}},{tool:'media.propose',args:{...request,assetIds:[A.id,A.id]}},
  {tool:'media.propose',args:{...request,assetIds:['../../etc/passwd']}},{tool:'media.propose',args:{...request,assetIds:['https://host/a.jpg']}},
  {tool:'media.propose',args:{...request,url:'https://host/a.jpg'}},{tool:'media.propose',args:{...request,provider:'cloud'}},
  {tool:'media.propose',args:{...request,approved:true}},{tool:'media.propose',args:{...request,settings:{shell:'ls'}}},
  {tool:'media.propose',args:{...request,modelId:'../../model'}},{tool:'media.propose',args:{...request,shotId:'other_project_shot'}},
  {tool:'media.propose',args:{...request,prompt:'x'.repeat(4001)}},{tool:'media.propose',args:{...request,prompt:''}},
  {tool:'media.propose',args:{...request,mediaKind:'motion'}},{tool:'media.propose',args:{...request,mediaKind:'3d',duration:undefined}},
  {tool:'media.propose',args:{...request,duration:301}},{tool:'media.propose',args:{...request,duration:NaN}},
  {tool:'media.propose',args:{...request,mediaKind:'image'}},JSON.parse('{"tool":"project.inspect","args":{"__proto__":{}}}')];
for(const call of attackCalls)assert.throws(()=>runProductionTool(ctx,call),undefined,JSON.stringify(call));
assert.deepEqual(library,unchanged);
const many:ProductionLibrary={...library,assets:Array.from({length:80},(_,i)=>({...A,id:'asset_'+i}))};
const paged=runProductionTool({projectId:'film-a',library:many},{tool:'library.list',args:{}});
assert.equal(paged.kind,'read');if(paged.kind==='read'){assert.equal((paged.data as any).assets.length,30);assert.equal((paged.data as any).nextOffset,30);}
console.log('Production Tool Registry passed: allowlist, scoped reads, bounded metadata, whole-field path redaction, immutable deterministic proposals, unknown capabilities and hostile arguments. No network, paid call or project writes.');
