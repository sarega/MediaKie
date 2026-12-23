import assert from 'node:assert/strict';
import express from 'express';
import {sharing} from '../../providers/desktop-sharing';
import {generateQrCode} from '../../src/lib/qrcode';

const app=express();
const service=sharing(app,48361,()=> '127.0.0.1');
app.get('/api/mock',(_req,res)=>res.send('fixture'));
try {
  assert.equal((await service.control('status')).host,'');
  const {host,password,pairUrl}=await service.control('on');
  const origin='http://'+host;
  assert.equal(pairUrl, `${origin}/pair/${password}`);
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
  assert.equal((await service.control('status')).clients,2);
  await service.control('off');
  await assert.rejects(get);
  assert.notEqual((await service.control('on')).password,password);
  assert.equal((await get()).status,403);
  console.log('QR auto-pairing, manual pairing, session count, stop and session revocation passed on loopback');
} finally {service.stop();}
