import {createServer as httpServer,type IncomingMessage,type ServerResponse} from 'node:http';
import {createServer as httpsServer} from 'node:https';
import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {stat} from 'node:fs/promises';
import {join} from 'node:path';
import type {Express} from 'express';
import {tabletHosts} from './workshop-tablet';
import {localCameraRequest} from './camera-takes';
import {issueCameraTLS,revealCameraCertificate,type CameraTLS} from './camera-tls';
import {cameraPage} from './camera-page';
import type {CameraSession} from '../src/models/cameraTake';
import {cameraPorts,type CameraInbox} from './camera-originals';

const token=()=>randomBytes(32).toString('base64url');
const fail=(message:string,status=400):never=>{throw Object.assign(Error(message),{status});};
const ended='Camera link ended. Pair again.';
const loopback='127.0.0.1';
const privateHost=(ip:string)=>ip===loopback||/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const validSdp=(s:unknown)=>typeof s==='string'&&s.length<=48*1024&&s.startsWith('v=0')&&s.includes('m=video');
async function body(req:IncomingMessage){
  const chunks:Buffer[]=[];
  let size=0;
  for await(const bytes of req){
    size+=bytes.length;
    if(size>64000)fail('Too large',413);
    chunks.push(bytes);
  }
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))??{};}catch{fail('Invalid message');}
}

type Options={
  address:string;tls?:CameraTLS;language:'th'|'en';live:()=>Promise<boolean>;
  now?:()=>number;onClose?:()=>void;inbox?:CameraInbox;port?:number;
};
// The phone receives just a static sender and the host's WebRTC answer.
// This listener never mounts the project server, files, proxy or API keys.
export async function createCameraSession(o:Options){
  if(!tabletHosts().some(h=>h.address===o.address)||(!o.tls&&o.address!==loopback))fail('Select an available local network.');
  const now=o.now??Date.now;
  const id=randomUUID(),link=token(),access=token(),match=String(randomInt(100000,1000000));
  const pairUntil=now()+180000,deadline=Math.min(now()+60*60000,o.tls?.expires??Infinity);
  let host='',origin='',closed=false,approved=false,device='',lastHost=now(),seen=0,lastCheck=0;
  let state:CameraSession['status']='waiting',offer:CameraSession['offer'],answer:string;
  let transfer:CameraSession['transfer'];
  let transferOnly=false;
  let timer:ReturnType<typeof setInterval>;
  function close(){
    if(closed)return;
    closed=true;clearInterval(timer);
    server.close();server.closeAllConnections();o.onClose?.();
  }
  function expired(){
    const recovering=transfer&&!['received','cancelled'].includes(transfer.phase);
    return closed||now()>=deadline||(!approved&&now()>=pairUntil)||now()-lastHost>35000||!!device&&now()-seen>(recovering?600000:20000);
  }
  async function verify(){
    if(expired()){close();fail(ended,410);}
    if(now()-lastCheck>3500){
      if(!await o.live().catch(()=>false)||expired()){close();fail(ended,410);}
      lastCheck=now();
    }
  }
  function info():CameraSession{
    return {id,expires:approved?deadline:pairUntil,approved,seen,status:state,transfer,
      ...(!device?{url:origin+'/#'+link}:{device,match}),...(offer&&!answer?{offer}:{})};
  }
  const status=()=>({approved,match,expires:approved?deadline:pairUntil,...(answer?{answer,id:offer.id}:{}),
    ...(approved&&o.inbox?{receiver:o.inbox.receiver,transferOnly}:{})});
  async function handle(req:IncomingMessage,res:ServerResponse){
    const nonce=token();
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Permissions-Policy','camera=(self), microphone=(self), geolocation=()');
    res.setHeader('Content-Security-Policy',"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; media-src blob: 'self'; connect-src 'self'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'");
    const send=(v:unknown)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));};
    if(req.headers.host!==host||!privateHost(req.socket.remoteAddress||''))fail('Forbidden',403);
    if(req.method==='GET'&&req.url==='/'){
      if(expired())fail(ended,410);
      res.setHeader('Content-Type','text/html; charset=utf-8');
      res.end(cameraPage(o.language,nonce));return;
    }
    const route=req.url;
    const upload=o.inbox&&/^\/original\/(status|chunk|finish|retry)$/.exec(route)?.[1];
    if(req.method!=='POST'||!upload&&!['/join','/state','/offer','/leave'].includes(route))fail('Not found',404);
    const type=upload==='chunk'?'application/octet-stream':'application/json';
    if(req.headers.origin!==origin||req.headers['content-type']!==type)fail('Forbidden',403);
    if(route!=='/join'&&(!device||req.headers.authorization!=='Bearer '+access))fail('Forbidden',403);
    if(upload){
      if(!approved)fail('Approve on the Mac first',403);
      await verify();
      seen=now();
      const payload=upload==='chunk'?{id:req.headers['x-take-id'],ticket:req.headers['x-take-ticket'],
        digest:req.headers['x-take-digest'],total:Number(req.headers['x-take-size']),offset:Number(req.headers['x-take-offset'])}
        :await body(req);
      send(await o.inbox.transfer(upload,payload,req,value=>{transfer=value;}));return;
    }
    const packet=await body(req);
    await verify();
    if(route==='/join'){
      if(packet.link!==link)fail('Forbidden',403);
      if(device)fail('This link has been used.',409);
      const ua=req.headers['user-agent']||'';
      device=/iPhone/.test(ua)?'iPhone':/iPad/.test(ua)?'iPad':/Android/.test(ua)?'Android':'Browser';
      seen=now();send({...status(),access});return;
    }
    seen=now();
    if(route==='/leave'){send({closed:true});setImmediate(close);return;}
    if(route==='/state'){
      if(approved&&['requesting','denied','live','error','waiting'].includes(packet.status))state=packet.status;
      if(approved&&transfer?.phase==='armed'&&packet.recording===transfer.id)transfer={...transfer,phase:'recording'};
      send(status());return;
    }
    if(!approved||transferOnly)fail('Approve on the Mac first',403);
    if(!validSdp(packet.sdp)||!/^[-a-zA-Z0-9]{8,64}$/.test(packet.id))fail('Invalid camera offer');
    if(offer?.id!==packet.id){offer={id:packet.id,sdp:packet.sdp};answer=undefined;}
    send(status());
  }
  const listener=(req:IncomingMessage,res:ServerResponse)=>void handle(req,res).catch(e=>{
    if(res.destroyed||res.writableEnded)return;
    res.statusCode=e.status||400;res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({error:e.status?e.message:'Camera connection failed.'}));
  });
  const options={requestTimeout:10000,headersTimeout:6000,maxHeaderSize:4096};
  const server=o.tls?httpsServer({...options,key:o.tls.key,cert:o.tls.cert,minVersion:'TLSv1.2'},listener):httpServer(options,listener);
  server.maxConnections=16;
  await new Promise<void>((resolve,reject)=>{
    server.once('error',reject);
    server.listen(o.port??0,o.address,()=>{server.off('error',reject);resolve();});
  });
  server.on('error',close);
  const bound=server.address();
  if(!bound||typeof bound==='string'){close();fail('Camera connection failed.');}
  host=o.address+':'+(bound as {port:number}).port;
  origin=(o.tls?'https':'http')+'://'+host;
  timer=setInterval(()=>{if(expired())close();},1000);
  timer.unref();
  async function update(action:string,p:any){
    if(action==='close'){close();return {closed:true};}
    await verify();
    lastHost=now();
    if(action==='approve'){
      if(!device||p.match!==match)fail('Compare the six digits on both screens.',403);
      approved=true;
    }else if(action==='arm'){
      if(!approved||!o.inbox||!answer||transferOnly)fail('Approve on the Mac first',403);
      const arm=await o.inbox.arm(p.slate,o.port?{local:o.address===loopback,port:o.port}:undefined);
      transfer={id:arm.id,received:0,total:0,phase:'armed'};
      return arm;
    }else if(action==='finish-transfer'&&approved){
      transferOnly=true;answer=undefined;offer=undefined;
    }else if(action==='answer'){
      if(!approved||!offer||offer.id!==p.offerId||!validSdp(p.sdp))fail('Camera offer changed. Reconnect the camera.',409);
      answer=p.sdp;
    }else if(action!=='pulse')fail('Invalid camera command.');
    return info();
  }
  return {id,info,update,close,isFinishing:()=>transferOnly};
}

export function installCameraLink(app:Express,d:{projectDir:(id:string)=>string;projectId:(id:unknown)=>string},
  openInbox?:(project:string)=>Promise<CameraInbox>){
  let current:{project:string;room:Awaited<ReturnType<typeof createCameraSession>>};
  // The phone can leave immediately after verification, between two host
  // pulses. Keep only the last completion for the same local project/room.
  // The phone listener and all of its credentials are closed immediately.
  let receipt:{id:string;project:string;until:number;transfer:CameraSession['transfer']};
  let identity:{address:string;tls:CameraTLS};
  let starting=false;
  app.locals.stopCamera=()=>current?.room.close();
  app.post('/api/projects/:projectId/camera',async(req,res)=>{
    res.set('Cache-Control','no-store');
    try{
      const project=d.projectId(req.params.projectId);
      if(!localCameraRequest(req,res)||!project||!req.is('application/json'))fail('Open this feature on the host computer.',403);
      const {action,address,id,language}=req.body??{};
      if(action==='networks'){res.json(tabletHosts());return;}
      if(action==='prepare'||action==='start'){
        if(current?.project===project&&current.room.isFinishing())current.room.close();
        if(starting||current)fail('Disconnect the existing camera before pairing.',409);
        if(!tabletHosts().some(v=>v.address===address))fail('Select an available local network.');
        starting=true;
        try{
          const key=async()=>{const s=await stat(join(d.projectDir(project),'project.json'));return s.ino+'-'+s.birthtimeMs;};
          const initial=await key();
          if(address!==loopback && (identity?.address!==address||identity.tls.expires<Date.now()+300000)){
            identity={address,tls:await issueCameraTLS(address)};
          }
          const tls=address===loopback?undefined:identity.tls;
          if(action==='prepare'){
            const root=tls?.publicRoot;
            res.json({certificate:root?{fingerprint:root.fingerprint,expires:root.expires}:null});return;
          }
          // IndexedDB belongs to the origin. Keep the same port across a
          // new approval, including after the application has restarted.
          const inbox=await openInbox?.(project);
          const saved=await inbox?.savedPort(address===loopback);
          let room:Awaited<ReturnType<typeof createCameraSession>>;
          const start=(port:number)=>createCameraSession({address,tls,language:language==='th'?'th':'en',inbox,port,
            live:async()=>await key()===initial,onClose:()=>{
              if(current?.room!==room)return;
              const {transfer}=room.info();
              if(transfer?.phase==='received')receipt={project,id:room.id,transfer,until:Date.now()+35000};
              current=undefined;
            }});
          // Never fall back to a fresh origin once a Hybrid take has been
          // armed. The browser at that origin cannot see the pending files.
          for(const port of saved?[saved]:cameraPorts){
            try{room=await start(port);break;}
            catch(e){if(e.code!=='EADDRINUSE')throw e;}
          }
          if(!room)fail('Camera port busy. Disconnect the other camera link and pair again to resume transfers.',409);
          current={project,room};res.json(room.info());return;
        }finally{starting=false;}
      }
      if(action==='certificate'){
        if(!identity?.tls.publicRoot||address!==identity.address||req.body.fingerprint!==identity.tls.publicRoot.fingerprint)fail('Check the camera certificate and IP address.');
        await revealCameraCertificate(identity.tls.publicRoot);res.json({ok:true});return;
      }
      if(action==='pulse'&&receipt&&id===receipt.id&&project===receipt.project&&Date.now()<receipt.until){
        res.json({id,closed:true,transfer:receipt.transfer});return;
      }
      if(!current||id!==current.room.id||project!==current.project)fail(ended,410);
      res.json(await current.room.update(action,req.body));
    }catch(e){
      res.status(e.status||500).json({error:e.status?e.message:'Could not open the camera link. Check the local network and certificate.'});
    }
  });
}
