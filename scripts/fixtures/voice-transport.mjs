// Loaded by the disposable Director UI server only. Exercise the real queue,
// status polling, local download and project reconciliation with no provider I/O.
import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const local=globalThis.fetch;
let count=0;
globalThis.fetch=async(url,init)=>{
  const u=new URL(url);
  if(u.hostname==='127.0.0.1'&&u.port!=='11434')return local(url,init);
  if(u.hostname==='api.kie.ai'){
    if(u.pathname.endsWith('/chat/credit'))return Response.json({code:200,data:100});
    if(u.pathname.endsWith('/jobs/createTask')){
      assert.equal(init.headers.Authorization,'Bearer director-ui-fixture');
      const taskId='voice-'+(++count);
      appendFileSync('tts.jsonl',JSON.stringify({taskId,payload:JSON.parse(init.body)})+'\n');
      return Response.json({code:200,data:{taskId}});
    }
    if(u.pathname.endsWith('/jobs/recordInfo')){
      const id=u.searchParams.get('taskId');
      return Response.json({code:200,data:{state:'success',taskId:id,resultJson:JSON.stringify({resultUrls:['https://203.0.113.42/'+id+'.wav']})}});
    }
  }
  if(u.hostname==='203.0.113.42'&&/^\/voice-[0-9]+\.wav$/.test(u.pathname)){
    const buffer=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=530:sample_rate=48000','-t','1.42','-f','wav','-']);
    return new Response(buffer,{headers:{'Content-Type':'audio/wav','Content-Length':String(buffer.length)}});
  }
  throw Error('Unexpected request outside the fixture');
};
