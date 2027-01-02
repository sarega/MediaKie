import assert from 'node:assert/strict';
import {observe,classify,newer,type Review} from '../src/models/updateReview';
import {agentAvailability,engineAction,engineAvailability,mediaAvailability} from '../src/models/updateAvailability';

const model=(id:string)=>({id,title:id,tasks:['Video'],pricing:''});
const media={...model('test/video'),badge:'new' as const};
assert.equal(mediaAvailability(media,false,false),'Not available · Needs integration');
assert.equal(mediaAvailability(media,true,false),'Integrated');
assert.equal(mediaAvailability(media,true,true),'Not in live catalog');
assert.equal(mediaAvailability({...media,badge:'soon'},false,false),'Coming soon');
const agent=model('claude-opus-5-6');
assert.equal(agentAvailability(agent,true,true,false,false),'Ready to add');
assert.equal(agentAvailability(agent,true,true,false,true),'Save to add');
assert.equal(agentAvailability(agent,true,true,true,true),'In Agent');
assert.equal(agentAvailability(agent,true,true,true,false),'Save to remove');
assert.equal(agentAvailability(agent,false,true,false,false),'Not in live catalog');
assert.equal(agentAvailability(agent,true,false,false,false),'Agent library unavailable');
assert.equal(agentAvailability({...agent,badge:'soon'},true,true,false,false),'Coming soon');
assert.equal(agentAvailability(model('unapproved'),true,true,false,false),'Cannot add yet · API and pricing unverified');
const pack={installed:'0.10.82',version:'0.10.87',available:true};
assert.equal(engineAvailability(pack),'Ready to update');
assert.equal(engineAvailability({...pack,installed:undefined}),'Ready to install');
assert.equal(engineAvailability({...pack,blocked:true}),'Unavailable on this Mac');
assert.equal(engineAvailability({...pack,available:false}),'Offline package required');
assert.equal(engineAvailability({...pack,available:false,online:{}}),'Download and test first');
assert.equal(engineAvailability({...pack,installed:pack.version}),'App version installed');
assert.equal(engineAvailability({...pack,test:{version:pack.version,passed:false}}),'Compatibility test failed');
assert.equal(engineAction(engineAvailability(pack)),'update');
assert.equal(engineAction(engineAvailability({...pack,installed:undefined})),'install');
assert.equal(engineAction(engineAvailability({...pack,available:false,online:{}})),'download');
for(const item of [{...pack,blocked:true},{...pack,available:false},{...pack,installed:pack.version},
  {...pack,test:{version:pack.version,passed:false}},{...pack,installed:undefined,test:{version:pack.version,passed:false}}]){
  assert.equal(engineAction(engineAvailability(item)),undefined);
}
console.log('PASS readiness distinguishes provider labels, integration, saved Agent selection, missing package, blocked host and update.');
const baseline={checkedAt:'1',models:[model('baseline')],chatModels:[model('chat')],supportedIds:['wan/2-7-video','kling/v3-pro']};
const initial:Review={added:[],changed:[],skipped:[]};
const first=observe(initial,baseline);
assert.equal(classify(first).count,0);
const next=observe(first,{...baseline,checkedAt:'2',models:[{...model('baseline'),pricing:'1'},model('wan/2-6-video'),model('kling/v2-pro'),model('kling/v2-flash')],chatModels:[model('chat'),model('chat2')]});
assert.deepEqual([...classify(next).older.values()],baseline.supportedIds);
assert.deepEqual(next.newChat,['chat2']);
assert.equal(classify(next).count,3);
const skipped={...next,skipped:['kling/v2-flash'],newChat:[],changed:[]};
assert.equal(classify(skipped).count,0);
assert.equal(classify({...skipped,skipped:[]}).count,1);
assert.equal(observe(skipped,baseline),skipped);
assert(newer('0.10.10','0.10.9'));
const releases={HyperFrames:{version:'99.0.0',checkedAt:'3'},Bloodshot:{checkedAt:'3'}};
assert.equal(classify({...skipped,releases}).count,1);
assert.equal(classify({...skipped,releases,reviewed:['HyperFrames99.0.0']}).count,0);
console.log('Update review checks passed');

const {extractHighlights,applyHighlights}=await import('../providers/kie-highlights');
const muse=[model('muse/video-2-0'),model('muse/image-2-0')];
applyHighlights(muse,extractHighlights('<a href="/muse-video-2?model=muse%2Fvideo-2-0">Muse Video 2 <span>New</span></a>'));
assert.deepEqual(muse.map(m=>(m as {badge?:string}).badge),['new',undefined]);
const badges=extractHighlights('<a href="/qwen-image-3-5">Qwen<span>New</span></a><a href="https://kie.ai/magi-2-5">MAGI (Coming Soon) New</a><a href="https://example.org/evil">New</a>');
assert.deepEqual([...badges],[['qwen-image-3-5','new'],['magi-2-5','soon']]);
const models=[model('qwen3-5/image-to-image'),model('magi-2-5/text-to-video')];
applyHighlights(models,badges);
const highlighted=observe(initial,{...baseline,models,badgesAvailable:true});
assert.deepEqual(highlighted.added,[models[0].id]);
assert.equal(highlighted.seen?.['media:'+models[0].id],undefined,'A provider label on initial import is not first discovery by a comparison.');
const refreshed=observe({...highlighted,added:[]},{...baseline,checkedAt:'2',models:models.map(m=>model(m.id)),badgesAvailable:false});
assert.deepEqual(refreshed.catalog?.models.map(m=>m.badge),['new','soon']);
assert.equal(classify(refreshed).count,0);
const available=observe(refreshed,{...baseline,models:models.map(m=>model(m.id)),badgesAvailable:true,checkedAt:'3'});
assert.deepEqual(available.added,[models[1].id]);
const reviewed=observe({...available,added:[]},{...baseline,models:[models[0],{...model(models[1].id),pricing:'updated'}],badgesAvailable:true,checkedAt:'4'});
assert.deepEqual(reviewed.added,[],'A restored New badge must not re-alert');
assert.deepEqual(reviewed.changed,[models[1].id]);
const removed=observe(reviewed,{...baseline,checkedAt:'5',models:[]});
const returned=observe(removed,{...baseline,checkedAt:'6',models});
assert.deepEqual(returned.added,[],'A transient removal must not announce the same models again');
const {engineAlerts,pins}=await import('../src/models/updateReview');
const split={...initial,installed:{HyperFrames:'0.10.82'},releases:{...releases,
  HyperFrames:{version:pins.HyperFrames,components:{sdk:pins.HyperFrames,player:'99.0.1'},checkedAt:'7',partial:true}}};
const alert=engineAlerts(split,'HyperFrames');
assert.equal(alert.latest,'99.0.1');assert.equal(alert.approved,true);
assert.equal(classify(split).count,1);
assert.equal(classify({...split,reviewed:[alert.keys[0]]}).count,1);
assert.equal(classify({...split,reviewed:alert.keys}).count,0);
const {engineUpdates}=await import('../providers/engineUpdates');
const net=global.fetch;
let count=0;
try{
  global.fetch=async(url,opts)=>{
    count++;assert.equal(opts?.credentials,'omit');assert.equal(opts?.redirect,'error');
    if(String(url).includes('github.com'))return Response.json({tag_name:'v0.1.12'});
    if(String(url).includes('sdk'))return Response.json({version:'0.10.87-beta.2'});
    if(String(url).includes('lint'))throw new Error('offline');
    return Response.json({version:'0.10.87'});
  };
  const [a,b]=await Promise.all([engineUpdates(true,'/unused-test-folder'),engineUpdates(true,'/unused-test-folder')]);
  assert.equal(a.HyperFrames.version,undefined);assert(a.HyperFrames.partial);
  assert.equal(b.Bloodshot.version,'0.1.12');assert.equal(count,9);
  assert.deepEqual(await engineUpdates(false,'/unused-test-folder'),a);
  assert.equal(count,9,'cache reads must not initiate more network requests');
}finally{global.fetch=net;}
console.log('PASS first discovery, offline fallback, acknowledged and returning badges, partial registry and separate update approvals');

const {validReleases,mergeRelease}=await import('../src/models/updateStore');
const checkedAt='2027-01-02T06:40:00.000Z';
const last={checkedAt,version:'0.10.87',components:{sdk:'0.10.87',core:'0.10.87'}};
const splitReport={checkedAt:'2027-01-02T07:45:00.000Z',components:{sdk:'',core:'0.10.88'},partial:true};
const merged=mergeRelease(splitReport,last);
assert.deepEqual(merged.components,{sdk:'0.10.87',core:'0.10.88'});
assert.equal(merged.checkedAt,last.checkedAt);
assert.equal(merged.failedAt,splitReport.checkedAt);
assert(validReleases({HyperFrames:merged,Bloodshot:{checkedAt}}));
for(const malformed of [{version:[]},{checkedAt:'yesterday'},{components:{sdk:{}}},{components:[1]},{components:{a:'v1.2.3<script>'}}])
  assert(!validReleases({HyperFrames:{...last,...malformed},Bloodshot:{checkedAt}}));
console.log('PASS cached engine reports and invalid storage recovery');
