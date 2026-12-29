import assert from 'node:assert/strict';
import {createTabletSession} from '../providers/workshop-tablet';
import {addTabletBatch,normalizeBatch} from '../src/models/tabletSketch';
import {randomBytes} from 'node:crypto';
const key=()=>randomBytes(16).toString('hex');
const batch={id:key(),strokes:[{color:'#040506',size:8,points:[1,1,200,800]}]};
assert.throws(()=>normalizeBatch({...batch,strokes:[{...batch.strokes[0],points:[200,801]}]}));
assert.throws(()=>normalizeBatch({...batch,strokes:Array(51).fill(batch.strokes[0])}));
const strokes=addTabletBatch([],batch);
assert.equal(strokes.length,1);
assert.equal(addTabletBatch(strokes,batch),strokes);
assert.throws(()=>addTabletBatch(Array(250).fill(batch.strokes[0]),batch));
await assert.rejects(createTabletSession({address:'0.0.0.0',live:async()=>true,capacity:5,language:'th'}));
let now=Date.now(),live=true;
async function start(){
  return createTabletSession({language:'th',address:'127.0.0.1',capacity:2,live:async()=>live,now:()=>now});
}
const s=await start();
try{
  const u=new URL(s.info().url);
  const call=(path:string,data:unknown,access='',origin=u.origin)=>fetch(u.origin+path,{method:'POST',
    headers:{origin,'content-type':'application/json',authorization:'Bearer '+access},body:JSON.stringify(data)});
  const page=await fetch(u.origin);
  assert.equal(page.status,200);
  const html=await page.text();
  assert(html.includes('ส่งเส้นวาด')&&!html.includes(u.hash.slice(1)));
  assert(page.headers.get('content-security-policy').includes("default-src 'none'"));
  for(const p of ['/api/projects','/api/generate','/state','/ink','/projects/default/library/file.png']){
    assert.equal((await fetch(u.origin+p)).status,404);
  }
  const login={link:u.hash.slice(1),device:key()};
  assert.equal((await call('/join',{...login,link:key()})).status,403);
  assert.equal((await call('/join',login,'','http://localhost:9000')).status,403);
  const {match,access}=await(await call('/join',login)).json();
  assert.equal(s.info().match,match);
  assert.equal((await call('/join',{...login,device:key()})).status,409);
  assert.equal((await call('/ink',batch,access)).status,403);
  assert.equal((await call('/board',{},access)).status,403);
  await assert.rejects(s.update('allow',{match:'wrong'}));
  await s.update('allow',{match});
  assert.equal((await call('/board',{},access).then(r=>r.json())).preview,'');
  assert.equal((await call('/ink',{id:batch.id,strokes:[]},access)).status,400);
  const posts=await Promise.all(Array.from({length:5},()=>call('/ink',batch,access)));
  assert(posts.every(r=>r.ok));
  assert.equal(s.info().pending.length,1);
  assert.equal(s.info().remaining,1);
  await s.update('accept',{batch:batch.id});
  assert.equal((await call('/ink',batch,access)).status,200);
  assert.equal(s.info().pending.length,0);
  assert.equal((await call('/ink',{id:key(),strokes:[...batch.strokes,...batch.strokes]},access)).status,422);
  live=false;
  const result=await call('/ink',{...batch,id:key()},access).catch(()=>null);
  assert.ok(!result||result.status===410);
  assert.equal(s.info().pending.length,0);
  await assert.rejects(fetch(u.origin));
}finally{s.close();}
live=true;
const expires=await start();
try{
  now+=36000;
  await assert.rejects(expires.update('pulse',{}));
}finally{expires.close();}
console.log('Tablet relay passed · loopback only, pairing, restricted routes, 5 retries, invalid ink, heartbeat expiry and revocation.');
