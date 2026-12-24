import assert from 'node:assert/strict';
import express from 'express';
import {sharing} from '../../providers/desktop-sharing';
import {generateQrCode} from '../../src/lib/qrcode';

const app=express();
const service=sharing(app,48361,()=> '127.0.0.1');
app.get('/api/mock',(_req,res)=>res.send('fixture'));
try {
  assert.equal((await service.control('status')).host,'');
  const {host,password,pin,pairUrl}=await service.control('on');
  const origin='http://'+host;
  assert.equal(pairUrl, `${origin}/pair/${password}`);
  assert.match(pin, /^\d{6}$/, 'Expected 6-digit PIN');
  const qr = generateQrCode(pairUrl);
  assert.ok(qr.size >= 29 && qr.svgPath.length > 100);
  const pair=(code:string)=>fetch(origin+'/pair',{method:'POST',headers:{origin},body:new URLSearchParams({code}),redirect:'manual'});
  assert.equal((await fetch(origin+'/api/mock')).status,403);
  assert.equal((await fetch(origin+'/some-page',{headers:{accept:'text/html'},redirect:'manual'})).status,303);
  assert.equal((await fetch(origin+'/pair/wrong',{redirect:'manual'})).status,403);
  assert.equal((await pair('incorrect')).status,403);
  // One-scan QR auto-pairing
  const qrResp=await fetch(pairUrl,{redirect:'manual'});
  assert.equal(qrResp.status,303);
  const qrCookie=qrResp.headers.get('set-cookie')!.split(';')[0];
  assert.equal(await (await fetch(origin+'/api/mock',{headers:{cookie:qrCookie}})).text(),'fixture');
  // Manual code pairing
  const response=await pair(password);
  assert.equal(response.status,303);
  const cookie=response.headers.get('set-cookie')!.split(';')[0];
  const get=()=>fetch(origin+'/api/mock',{headers:{cookie}});
  assert.equal(await (await get()).text(),'fixture');
  // 6-digit PIN pairing (including space formatting like "123 456")
  const pinResp=await pair(`${pin.slice(0,3)} ${pin.slice(3)}`);
  assert.equal(pinResp.status,303);
  const pinCookie=pinResp.headers.get('set-cookie')!.split(';')[0];
  assert.equal(await (await fetch(origin+'/api/mock',{headers:{cookie:pinCookie}})).text(),'fixture');
  // One-click Request Access -> Host Mac Allow flow
  const reqRes=await fetch(origin+'/pair-request',{method:'POST',headers:{origin,'user-agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'}});
  assert.equal(reqRes.status,200);
  const reqBody=await reqRes.json();
  assert.equal(reqBody.status,'pending');
  assert.equal((await service.control('status')).pendingRequests.length,1);
  assert.equal(service.approve(reqBody.id,true).ok,true);
  const pollRes=await (await fetch(origin+'/pair-request/'+reqBody.id)).json();
  assert.equal(pollRes.status,'approved');
  assert.ok(pollRes.claimUrl?.startsWith('/pair-claim/'));
  const claimRes=await fetch(origin+pollRes.claimUrl,{redirect:'manual'});
  assert.equal(claimRes.status,303);
  const claimCookie=claimRes.headers.get('set-cookie')!.split(';')[0];
  assert.equal(await (await fetch(origin+'/api/mock',{headers:{cookie:claimCookie}})).text(),'fixture');
  assert.equal((await service.control('status')).clients,4);
  await service.control('off');
  await assert.rejects(get);
  assert.notEqual((await service.control('on')).password,password);
  assert.equal((await get()).status,403);
  console.log('QR auto-pairing, 6-digit PIN, One-Click Host Approval, session count, stop and revocation passed on loopback');
} finally {service.stop();}
