import {randomBytes} from 'node:crypto';
import {createServer, type Server} from 'node:http';
import {networkInterfaces} from 'node:os';
import {createInterface} from 'node:readline';
import express from 'express';

function privateAddress(){
  return Object.values(networkInterfaces()).flat().find(a=>a&&!a.internal&&a.family==='IPv4'&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address))?.address;
}

export function sharing(app:express.Express,port:number,address=privateAddress){
  let lan:Server|undefined, host='', password='', browser='';
  const sessions=new Map<string,number>();
  const key=()=>randomBytes(32).toString('hex');
  const local='127.0.0.1:'+port;
  const stop=()=>{
    const previous=lan;
    lan=undefined;host=password='';for(const k of sessions.keys())if(k.startsWith('mk_lan='))sessions.delete(k);
    previous?.close();previous?.closeAllConnections();
  };
  const login=(res:express.Response,remote=false)=>{
    const token=(remote?'mk_lan=':'mk_browser=')+key();
    sessions.set(token,Date.now());
    res.set({'Cache-Control':'no-store','Set-Cookie':token+'; Path=/; HttpOnly; SameSite=Strict'});
    res.redirect(303,'/');
  };
  const parse=express.urlencoded({limit:'1kb',extended:false});
  app.use((req,res,next)=>{
    const remote=req.socket.localPort!==port;
    if(!req.headers.host||req.headers.host!==(remote?host:local))return res.sendStatus(403);
    res.set({'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});
    if(!remote&&browser&&req.method==='GET'&&req.path==='/browser/'+browser){
      browser='';return login(res);
    }
    const session=req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(remote?'mk_lan=':'mk_browser=')&&sessions.has(c));
    if(session&&Date.now()-sessions.get(session)!<12*3600000){
      sessions.set(session,Date.now());
      res.locals.browserAccess=true;
      return next();
    }
    if(!remote)return next();
    res.set('Cache-Control','no-store');
    if(req.method==='GET'&&req.path==='/')return res.type('html').send(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kai Media Studio</title><style>body{background:#16171b;color:white;font:16px system-ui;margin:12vh auto;padding:24px;max-width:380px}input,button{padding:12px;font:inherit;margin:12px 0;width:100%;box-sizing:border-box;border-radius:8px;border:none}button{background:#9ae9ce}</style><h2>Kai Media Studio</h2><form method="post" action="/pair"><label>Access code from the Mac menu bar<input type="password" required name="code" autocomplete="off"></label><button>Connect</button></form>`);
    if(req.method==='POST'&&req.path==='/pair'&&req.headers.origin==='http://'+host)
      return parse(req,res,err=>!err&&password&&req.body?.code===password?login(res,true):res.sendStatus(403));
    res.sendStatus(403);
  });
  async function control(cmd:string){
    if(cmd==='browser')browser=key();
    if(cmd==='off')stop();
    if(cmd==='on'&&!lan){
      const addr=address();
      if(!addr)throw Error('No private IPv4 network found');
      const server=createServer(app);
      await new Promise<void>((resolve,reject)=>server.once('error',reject).listen(48362,addr,resolve));
      lan=server;host=addr+':48362';password=randomBytes(8).toString('hex');
    }
    const now=Date.now();
    for(const [k,t] of sessions)if(now-t>=12*3600000)sessions.delete(k);
    return {host, password, browser:cmd==='browser'?browser:'',clients:[...sessions.values()].filter(t=>now-t<120000).length,renders:app.locals.renderCount?.()??0};
  }
  return {stop,control,listen(){
    createInterface({input:process.stdin}).on('line',async cmd=>{
      const result=await control(cmd).catch(e=>({error:String(e)}));
      process.stdout.write('MK_CONTROL '+JSON.stringify(result)+'\n');
    });
  }};
}
