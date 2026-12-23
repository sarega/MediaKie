import assert from 'node:assert/strict';
import express from 'express';
import {sharing} from '../../providers/desktop-sharing';

const app=express();
const service=sharing(app,48361,()=> '127.0.0.1');
app.get('/api/mock',(_req,res)=>res.send('fixture'));
try {
  assert.equal((await service.control('status')).host,'');
  const {host,password}=await service.control('on');
  const origin='http://'+host;
  const pair=(code:string)=>fetch(origin+'/pair',{method:'POST',headers:{origin},body:new URLSearchParams({code}),redirect:'manual'});
  assert.equal((await fetch(origin+'/api/mock')).status,403);
  assert.equal((await pair('incorrect')).status,403);
  const response=await pair(password);
  assert.equal(response.status,303);
  const cookie=response.headers.get('set-cookie')!.split(';')[0];
  const get=()=>fetch(origin+'/api/mock',{headers:{cookie}});
  assert.equal(await (await get()).text(),'fixture');
  assert.equal((await service.control('status')).clients,1);
  await service.control('off');
  await assert.rejects(get);
  assert.notEqual((await service.control('on')).password,password);
  assert.equal((await get()).status,403);
  console.log('Pairing, session count, stop and session revocation passed on loopback');
} finally {service.stop();}
