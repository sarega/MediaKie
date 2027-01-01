import {randomUUID} from 'node:crypto';
import type {Response} from 'express';
import fs from 'node:fs/promises';

// The renderer receives only a short-lived opaque key. Downloads stay on disk,
// use the authenticated project route and release the private staging directory
// after transfer, cancellation or expiry.
export function downloadTickets(){
  const pending=new Map<string,{id:string;serve:(res:Response)=>void}>();
  function prepare(id:string,temp:string,archive:string,filename:string){
    const ticket=randomUUID();
    const cleanup=()=>{
      pending.delete(ticket);
      void fs.rm(temp,{recursive:true,force:true}).catch(()=>{});
    };
    const timer=setTimeout(cleanup,5*60*1000);
    timer.unref();
    pending.set(ticket,{id,serve(res){
      pending.delete(ticket);
      clearTimeout(timer);
      res.set('Cache-Control','no-store');
      res.download(archive,filename,error=>{
        cleanup();
        if(error&&!res.headersSent&&!res.destroyed)res.sendStatus(410);
      });
    }});
    return ticket;
  }
  function serve(id:string,ticket:string,res:Response){
    const download=pending.get(ticket);
    if(!download||download.id!==id){res.status(404).json({error:'Export expired.'});return;}
    download.serve(res);
  }
  return {prepare,serve};
}
