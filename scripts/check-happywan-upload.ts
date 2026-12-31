import assert from 'node:assert/strict';
import {request} from 'node:http';
import {once} from 'node:events';
import type {AddressInfo} from 'node:net';
import express from 'express';
import {happyWanUpload} from '../providers/kie-upload';
import {MODEL_REGISTRY} from '../src/models/registry';
import {prepareKieInput} from '../providers/kie-input';
import {happyWanWorkflowInput,validateHappyWanDurations,restoreHappyWanFormat,normalizeHappyWanInput} from '../src/models/happywan';

const clips = (name:string,count:number,ext:string) => Array.from({length:count},(_,i) => `https://example.com/${name}-${i}.${ext}`);
const references = {prompt:'Use Image1, Video1 and Audio1',reference_task_type:'reference',
  reference_image_urls:clips('image',50,'png'),reference_video_urls:clips('video',10,'mp4'),reference_audio_urls:clips('audio',10,'wav')};
for (const id of ['happywan/video','happywan/video-prime']) {
  const model = MODEL_REGISTRY.find(item => item.id === id)!;
  assert.deepEqual(prepareKieInput(model,references),references);
  assert.throws(() => prepareKieInput(model,{...references,reference_audio_urls:clips('audio',11,'wav')}),/Invalid reference_audio_urls/);
  assert.throws(() => prepareKieInput(model,{...references,last_frame_url:'https://example.com/end.png'}),/frames or reference/);
  assert.equal(prepareKieInput(model,{last_frame_url:'https://example.com/end.png'}).last_frame_url,'https://example.com/end.png');
}
const mixedDraft = {...references,first_frame_url:'https://example.com/captured-frame.jpg',reference_task_type:'edit'};
for (const workflow of ['image-to-video','frames'] as const) {
  const frameInput = happyWanWorkflowInput(mixedDraft,workflow);
  assert.deepEqual(frameInput,{prompt:references.prompt,first_frame_url:mixedDraft.first_frame_url,reference_task_type:'auto'});
  const happyWan = MODEL_REGISTRY.find(item => item.id === 'happywan/video')!;
  assert.doesNotThrow(() => prepareKieInput(happyWan,frameInput));
}
assert.equal(happyWanWorkflowInput(mixedDraft,'reference').first_frame_url,undefined);
assert.equal(mixedDraft.reference_image_urls.length,50,'Selecting a frame workflow must preserve the reference draft');
assert.throws(() => validateHappyWanDurations('audio',[20,26]),/total/);
assert.throws(() => validateHappyWanDurations('video',[1.5]),/2–45/);
assert.throws(() => validateHappyWanDurations('video',[10,35],46),/90 seconds/);
assert.doesNotThrow(() => validateHappyWanDurations('video',[10,35],45));

const large = 100*1024*1024;
const app = express();
app.use(express.json({limit:'50mb'}));
app.post('/upload/:kind',happyWanUpload(() => 'fake-key'));
app.post('/wan3/:kind',happyWanUpload(()=>'fake-key','wan3'));
const server = app.listen(0,'127.0.0.1');
await once(server,'listening');
const port = (server.address() as AddressInfo).port;
const savedFetch = globalThis.fetch;
let received = 0;
let uploadType='video/mp4';
globalThis.fetch = async (url,init) => {
  assert.equal(String(url),'https://kieai.redpandaai.co/api/file-stream-upload');
  const headers = new Headers(init?.headers);
  assert.match(headers.get('content-type') || '',/^multipart\/form-data; boundary=/);
  assert.equal(headers.get('authorization'),'Bearer fake-key');
  const reader = (init?.body as ReadableStream<Uint8Array>).getReader();
  const first = await reader.read();
  const form=Buffer.from(first.value!).toString();
  assert.match(form,/name="file"; filename=".+"/);
  assert.ok(form.includes('Content-Type: '+uploadType+'\r\n'));
  received = first.value!.length;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    received += chunk.value.length;
  }
  assert.equal(received,Number(headers.get('content-length')));
  return Response.json({code:200,data:{downloadUrl:'https://example.com/upload.mp4'}});
};
function send(type:string,length:number,write:boolean,path='/upload/video') {
  uploadType=type;
  return new Promise<{code:number;body:any}>((resolve,reject) => {
    const req = request({agent:false,host:'127.0.0.1',port,path,method:'POST',
      headers:{'Content-Type':type,'Content-Length':length}},res => {
      let body='';
      res.setEncoding('utf8');
      res.on('data',chunk => body += chunk);
      res.on('end',() => resolve({code:res.statusCode!,body:JSON.parse(body)}));
    });
    req.on('error',error => reject(new Error(type+' '+length+' '+write+': '+error.message)));
    if (!write) {req.end();return;}
    void (async () => {
      const buffer = Buffer.alloc(1024*1024,7);
      for (let offset=0; offset<length; offset+=buffer.length) {
        if (!req.write(buffer.subarray(0,Math.min(buffer.length,length-offset)))) await once(req,'drain');
      }
      req.end();
    })().catch(reject);
  });
}
try {
  assert.deepEqual(await send('video/mp4',large,true),{code:200,body:{url:'https://example.com/upload.mp4'}});
  assert.ok(received > large);
  assert.equal((await send('video/mp4',large+1,false)).code,413);
  assert.equal((await send('video/webm',1,true)).code,415);
  for(const [kind,mime,limit] of [['video','video/mp4',100],['image','image/png',20],['audio','audio/wav',15]] as const){
    const route='/wan3/'+kind;
    const bytes=limit*1_000_000;
    assert.equal((await send(mime,bytes,true,route)).code,200);
    assert.ok(received>bytes);
    assert.equal((await send(mime,bytes+1,false,route)).code,413);
  }
  assert.equal((await send('image/gif',1,true,'/wan3/image')).code,415);
  assert.equal((await send('video/mp4',1,true,'/wan3/audio')).code,415);
  console.log('Wan 3.0 binary upload verified for 100 MB video, 20 MB image and 15 MB audio.');
} finally {
  globalThis.fetch = savedFetch;
  await new Promise<void>(resolve => server.close(() => resolve()));
}
console.log('HappyWan upload and validation passed, including a 100 MB binary stream and 50/10/10 references.');

for (const id of ['happywan/video','happywan/video-prime']) {
 const model=MODEL_REGISTRY.find(m=>m.id===id)!;
 const base={prompt:'Animate',first_frame_url:'https://example.com/start.png',duration:'10'};
 assert.equal(restoreHappyWanFormat(' PNG '),'mp4');
 assert.equal(restoreHappyWanFormat(' MOV '),'mov');
 assert.equal(normalizeHappyWanInput({...base,output_format:' MP4 '}).output_format,'mp4');
 assert.equal(prepareKieInput(model,{...base,output_format:'mp4'}).output_format,undefined);
 assert.equal(prepareKieInput(model,{...base,output_format:' MOV '}).output_format,'mov');
 assert.equal(prepareKieInput(model,{...base,output_format:'mp4'}).duration,10);
 assert.throws(()=>prepareKieInput(model,{...base,output_format:'png'}),/MP4 or MOV/);
}
console.log('HappyWan saved format recovery, MP4 default wire payload, explicit MOV and integer duration passed.');
