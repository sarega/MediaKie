import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {createServer,type IncomingMessage,type ServerResponse} from 'node:http';
import {networkInterfaces} from 'node:os';
import {stat} from 'node:fs/promises';
import type {Express,Request,Response} from 'express';
import {activeDesign,designVersion,MAX_STROKES} from '../src/models/workshopDesign';
import {normalizeBatch,type SketchBatch,type TabletSession} from '../src/models/tabletSketch';
import type {ProductionLibrary} from '../src/models/assets';
import {tabletPage} from './workshop-tablet-page';

type Dependencies={projectId:(id:unknown)=>string;projectDir:(id:string)=>string;read:(id:string)=>Promise<ProductionLibrary>};
const token=()=>randomBytes(32).toString('base64url');
const privateV4=(s:string)=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(s);
const loopback='127.0.0.1';
const local=(s:string)=>['::1','::ffff:127.0.0.1',loopback].includes(s);
const unavailable='The drawing connection ended. Pair this board again.';
const fail=(message:string,status=400)=>{throw Object.assign(Error(message),{status});};
export const tabletHosts=()=>[
  ...Object.entries(networkInterfaces()).flatMap(([name,list])=>(list??[]).filter(row=>!row.internal&&
    row.family==='IPv4'&&privateV4(row.address)&&!/^utun|^bridge|^vbox|^vmnet/.test(name))
    .map(row=>({name,address:row.address}))),
  {name:'localhost',address:loopback},
];

async function body(req:IncomingMessage){
  let size=0;
  const parts:Buffer[]=[];
  for await (const part of req){
    size+=part.length;
    if(size>900000)fail('Too large',413);
    parts.push(part);
  }
  try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{fail('Invalid JSON');}
}
type Options={
  address:string;language:'th'|'en';preview?:string;live:()=>Promise<boolean>;capacity:number;
  now?:()=>number;onClose?:()=>void;
};
// This listener is deliberately independent of Express. It has no filesystem,
// proxy, generation or project routes. Only a reviewed, bounded JPEG can be
// returned to the paired tablet, and only normalized ink can come back.
export async function createTabletSession(o:Options){
  if(!tabletHosts().some(v=>v.address===o.address))fail('Select an available local network.');
  if(o.preview&&(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(o.preview)||o.preview.length>650000))
    fail('The board preview is too large.');
  const now=o.now??Date.now;
  const id=randomUUID(),link=token(),secret=token(),match=String(randomInt(100000,1000000));
  const expiry=now()+30*60*1000,pairUntil=now()+180000;
  let host='',origin='',lastHost=now(),lastSeen=0,attempt='',approved=false,closed=false;
  let timer:ReturnType<typeof setInterval>;
  let lastCheck=0,serial=0,activeChecks:Promise<boolean>|undefined;
  let remaining=o.capacity;
  let board=o.preview;
  const accepted=new Map<string,string>();
  const pending=new Map<string,SketchBatch>();
  function close(){
    if(closed)return;
    closed=true;
    clearInterval(timer);
    pending.clear();accepted.clear();board=undefined;
    server.close();server.closeAllConnections();
    o.onClose?.();
  }
  const expired=()=>closed||now()>=expiry||now()-lastHost>35000||!approved&&now()>=pairUntil;
  async function verify(force=false){
    if(expired()){close();fail(unavailable,410);}
    if(force||now()-lastCheck>4000){
      if(!activeChecks)activeChecks=Promise.resolve().then(o.live).catch(()=>false).finally(()=>{activeChecks=undefined;});
      if(!await activeChecks||expired()){close();fail(unavailable,410);}
      lastCheck=now();
    }
  }
  const status=()=>({approved,match,remaining,expires:expiry,revision:serial,received:[...pending.keys()],handled:[...accepted.keys()]});
  function info():TabletSession {
    return {id,host,url:origin+'/#'+link,expires:approved?expiry:pairUntil,match:attempt?match:undefined,
      approved,pending:[...pending.values()],lastSeen,remaining};
  }
  async function handle(req:IncomingMessage,res:ServerResponse){
    const nonce=token();
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; img-src data:; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'");
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    const send=(data:unknown)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};
    if(req.headers.host!==host||!req.socket.remoteAddress||
      !(local(req.socket.remoteAddress)||privateV4(req.socket.remoteAddress)))fail('Forbidden',403);
    if(req.method==='GET'&&req.url==='/'){
      if(expired())fail(unavailable,410);
      res.setHeader('Content-Type','text/html; charset=utf-8');
      res.end(tabletPage(o.language,nonce));return;
    }
    if(req.method!=='POST'||!['/join','/state','/ink','/board'].includes(req.url))fail('Not found',404);
    if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')fail('Forbidden',403);
    if(req.url==='/join'){
      const p=await body(req);
      if(p?.link!==link||typeof p.device!=='string'||!/^[a-f0-9]{32}$/.test(p.device))fail('Not paired',403);
      await verify(true);
      if(attempt&&attempt!==p.device)fail('Already paired',409);
      attempt=p.device;lastSeen=now();
      send({...status(),access:secret});return;
    }
    if(!attempt||req.headers.authorization!=='Bearer '+secret)fail('Forbidden',403);
    await verify();
    lastSeen=now();
    if(req.url==='/state'){send(status());return;}
    if(!approved)fail('Approve on the Mac first',403);
    if(req.url==='/board'){send({revision:serial,preview:board??''});return;}
    const data=await body(req);
    let batch:SketchBatch;
    try{batch=normalizeBatch(data);}catch{fail('Invalid strokes');}
    await verify(true);
    if(accepted.has(batch.id)||pending.has(batch.id)){send(status());return;}
    if(batch.strokes.length>remaining||pending.size>=10||accepted.size>=500)fail('Full',422);
    pending.set(batch.id,batch);remaining-=batch.strokes.length;
    send(status());
  }
  const server=createServer({requestTimeout:8000,headersTimeout:6000,maxHeaderSize:4096},(req,res)=>{
    handle(req,res).catch(e=>{if(!res.headersSent&&!res.destroyed){res.statusCode=e.status||400;res.end();}});
  });
  server.maxConnections=12;server.keepAliveTimeout=1500;server.setTimeout(10000);
  await new Promise<void>((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,o.address,()=>{server.removeListener('error',reject);resolve();});
  });
  server.on('error',close);
  const addr=server.address();
  if(!addr||typeof addr==='string'){close();fail('Select an available local network.');}
  host=o.address+':'+(addr as {port:number}).port;origin='http://'+host;
  timer=setInterval(()=>{if(expired())close();},2500);
  timer.unref();server.unref();
  return {id,info,close,async update(action:string,data:any){
    if(action==='close'){close();return {closed:true};}
    await verify(action!=='pulse');
    if(action==='allow'){
      if(!attempt||data.match!==match)fail('Check the code on both devices.',409);
      approved=true;
    }else if(action==='accept'||action==='discard'){
      if(!approved)fail('Check the code on both devices.',409);
      const batch=pending.get(data.batch);
      if(batch){
        pending.delete(batch.id);
        if(action==='discard')remaining+=batch.strokes.length;
        accepted.set(batch.id,action);
      }
    }else if(action==='preview'){
      if(!approved||typeof data.preview!=='string'||data.preview.length>650000||
        data.preview&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data.preview))fail('Check the board preview.');
      board=data.preview;serial++;
    }else if(action!=='pulse')fail('Unknown drawing action.');
    lastHost=now();
    return info();
  }};
}
export function installWorkshopTablet(app:Express,d:Dependencies){
  let running:{project:string;session:Awaited<ReturnType<typeof createTabletSession>>}|undefined;
  let starting=false;
  const route=async(req:Request,res:Response)=>{
    res.set('Cache-Control','no-store');
    try{
      const project=d.projectId(req.params.projectId);
      if(!project||res.locals.remoteAccess||res.locals.browserAccess||!local(req.socket.remoteAddress)||
        !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host||'')||
        req.get('X-MediaKie-Workshop')!=='1'||!req.is('application/json'))fail('Open this feature on the host computer.',403);
      const {action,id,itemId,versionId,address,preview,language}=req.body??{};
      if(action==='networks'){res.json(tabletHosts());return;}
      if(action==='start'){
        if(starting||running)fail('Close the current pairing before starting another.',409);
        starting=true;
        try{
          const dir=d.projectDir(project);
          const identity=async()=>{const a=await stat(dir);return [a.ino,a.birthtimeMs].join('-');};
          const initial=await identity();
          const current=async()=>{
            const library=await d.read(project);
            const item=activeDesign(library.studio?.development),v=designVersion(item);
            return v&&v.id===versionId&&item.id===itemId&&!v.approval&&await identity()===initial?{v,library}:null;
          };
          const value=await current();
          if(!value||value.library.revision!==req.body.revision)fail('Select and save an editable draft first.',409);
          if(value.v.strokes.length>=MAX_STROKES)fail('Not enough room for this batch. Remove some strokes or start a new draft.');
          const session=await createTabletSession({address,language:language==='th'?'th':'en',preview,
            capacity:MAX_STROKES-value.v.strokes.length,live:async()=>!!await current(),
            onClose:()=>{if(running?.session===session)running=undefined;}});
          running={project,session};
          res.json(session.info());return;
        }finally{starting=false;}
      }
      if(!running||id!==running.session.id||running.project!==project)fail(unavailable,410);
      res.json(await running.session.update(action,req.body));
    }catch(e){res.status(e.status||500).json({error:e.status?e.message:'Unable to start drawing. Check the network and try again.'});}
  };
  app.post('/api/projects/:projectId/workshop-tablet',route);
  app.locals.stopWorkshopTablet=()=>running?.session.close();
}
