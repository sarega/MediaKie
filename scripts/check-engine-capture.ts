import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {captureFrames} from '../providers/engine-capture';
import {runEngine,type Work} from '../providers/engine-worker';

// A real, disposable child that produces no first frame, plus deterministic
// checks for every branch that must not launch another process.
export async function checkCaptureStartup(){
  for(const [scenario,error,attempts] of [
    ['recover',null,2],
    ['stuck',/did not respond/,2],
    ['partial',/did not respond/,1],
    ['changed',/Source media changed/,1],
    ['runtime',/runtime changed/,1],
    ['cancel',/abort|cancel/i,1],
    ['deny',/rejected/,1],
    ['dropped',/Incomplete frame capture/,1],
    ['late',/encoding failed/,1]
  ] as const){
    const dir=await fs.mkdtemp(path.join(tmpdir(),'mk-capture-start-'));
    const ctl=new AbortController(),output=path.join(dir,'frames.pngs');
    const work:Work={dir,signal:ctl.signal,progress:()=>{}};
    const budgets:number[]=[];
    let closed=false;
    try{
      const result=captureFrames(work,'{"test":true}',2,async(attempt,budget,line)=>{
        budgets.push(budget);
        if(budgets.length>1){
          assert.ok(closed);
          assert.ok(budget<budgets[0]);
        }
        await fs.writeFile(output,scenario==='partial'?'x':'',{flag:'wx'});
        if(scenario==='deny')throw Error('rejected');
        if(scenario==='late'){line('FRAME 1');throw Error('encoding failed');}
        if(scenario==='dropped'){line('FRAME 2');return;}
        if(scenario==='recover'&&budgets.length===2){
          line('FRAME 1');line('FRAME 2');return;
        }
        if(scenario==='cancel')ctl.abort();
        closed=false;
        try{
          await runEngine(process.execPath,['-e','setInterval(()=>{},1000)'],attempt,{timeout:3000});
        }finally{closed=true;}
      },async()=>{
        assert.ok(closed);
        if(scenario==='runtime')throw Error('runtime changed');
        if(scenario==='changed')await fs.writeFile(path.join(dir,'input.json'),'{}');
      },200);
      if(error)await assert.rejects(result,error);
      else await result;
      assert.equal(budgets.length,attempts,scenario);
    }finally{await fs.rm(dir,{recursive:true,force:true});}
  }
  console.log('PASS one bounded browser restart before frame 1, no retry on cancel, changed inputs, runtime, rejection or partial capture.');
}
