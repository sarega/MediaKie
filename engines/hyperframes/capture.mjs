// Private child process. No user/Agent project entry point, commands, file
// names or URLs. Only generated numeric timing, pixels and drawing data.
import {createRenderJob} from '@hyperframes/producer';
import {createCaptureSession,initializeSession,closeCaptureSession,captureFrameToBuffer,closeBrowserPool} from '@hyperframes/engine';
import {createServer} from 'node:http';
import {readFile,open} from 'node:fs/promises';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';

const {width,height,frames,rate,sourceRate=rate,indices,images,profile}=JSON.parse(await readFile('input.json','utf8'));
const {config}=createRenderJob({fps:rate,quality:profile==='preview'?'draft':'standard',workers:1,
  format:profile==='webm'?'webm':profile==='alpha'?'mov':'mp4'});
const duration=frames.length*rate.den/rate.num;
const script=await readFile(new URL('./motion-frame.js',import.meta.url),'utf8');
const nonce=randomBytes(20).toString('hex');
const html='<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}</style>'+
  '<canvas id="motion-layer" data-capture="offline" data-rate="'+sourceRate.num/sourceRate.den+'" width="'+width+'" height="'+height+'"></canvas>'+
  '<script nonce="'+nonce+'">window.__hf={duration:'+duration+',seek:function(t){window.__time=t}};'+script+'</script>';
const server=createServer((req,res)=>{
  if(req.method!=='GET'||req.url!=='/index.html'||req.headers.host!==host){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});
  res.end(html);
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const host='127.0.0.1:'+server.address().port;
const url='http://'+host;
const abort=new AbortController();
process.once('SIGTERM',()=>abort.abort());
let session,bytes=0,frame=0,denied=false;
const file=await open('frames.pngs','wx',0o600);
try{
  const inject=async(page,t)=>{
    const n=Math.round(t*rate.num/rate.den);
    if(n!==frame||!frames[n])throw Error('Unexpected clock');
    const sourceFrame=indices?.[n]??n;
    const drawn=await page.evaluate((n,items,pixels)=>window.__mkPaint(n,items,pixels),sourceFrame,frames[n],n===0?images:[]);
    if(drawn!==sourceFrame)throw Error('Unexpected frame');
  };
  session=await createCaptureSession(url,'frames',{width,height,fps:config.fps,format:'png',transparent:true,
    requiresWebGpu:false,compositionDurationSeconds:duration},inject,
    {signal:abort.signal,chromePath:process.env.PRODUCER_HEADLESS_SHELL_PATH,forceScreenshot:true,
      browserGpuMode:'software',concurrency:1,browserTimeout:20000});
  const child=session.browser.process();
  if(!child||child.spawnargs.includes('--no-sandbox'))throw Error('Unsupported browser isolation');
  process.stdout.write('BROWSER '+child.pid+'\n');
  await session.page.setRequestInterception(true);
  session.page.on('request',request=>{
    if(request.url()===url+'/index.html'&&request.method()==='GET'&&request.isNavigationRequest()){
      void request.continue().catch(()=>{});return;
    }
    if(request.url()!==url+'/favicon.ico')denied=true;
    void request.abort().catch(()=>{});
  });
  await initializeSession(session);
  for(;frame<frames.length;frame++){
    abort.signal.throwIfAborted();
    const {buffer}=await captureFrameToBuffer(session,frame,frame*rate.den/rate.num);
    if(denied||buffer.length>12*1024*1024||(bytes+=buffer.length)>250*1024*1024||
       buffer.readUInt32BE(0)!==0x89504e47||buffer.readUInt32BE(16)!==width||buffer.readUInt32BE(20)!==height)
      throw Error('Invalid frame');
    await file.writeFile(buffer);
    process.stdout.write('FRAME '+(frame+1)+'\n');
  }
}finally{
  await file.close();
  if(session)await closeCaptureSession(session);
  await closeBrowserPool();
  server.closeAllConnections();
  server.close();
}
