export type SpeechLocale='th-TH'|'en-US';
export type SpeechUpdate={state:'permission'|'listening'|'finishing'|'ready';text?:string;issue?:string};
export type VoiceSession={stop:()=>void;cancel:()=>void};
type BrowserRecognizer={
  lang:string;continuous:boolean;interimResults:boolean;
  start:()=>void;stop:()=>void;abort:()=>void;
  onstart:()=>void;onend:()=>void;onerror:(e:{error:string})=>void;
  onresult:(e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void;
};
type Shell=Window&{
  __MEDIAKIE_DESKTOP__?:boolean;__MK_AV__?:boolean;
  __TAURI_INTERNALS__?:{invoke:(op:string,args:object)=>Promise<SpeechUpdate>};
  SpeechRecognition?:new()=>BrowserRecognizer;webkitSpeechRecognition?:new()=>BrowserRecognizer;
};
const shell=()=>window as Shell;
const native=()=>shell().__MEDIAKIE_DESKTOP__&&shell().__MK_AV__&&shell().__TAURI_INTERNALS__?.invoke;
const browser=()=>shell().SpeechRecognition??shell().webkitSpeechRecognition;
export const speechMode=()=>native()?'mac':browser()?'browser':'manual';

// Only the Listen button calls this. No project, provider, media, file path or
// draft content reaches the recognizer. Only reviewed words can leave the dialog.
export function listen(locale:SpeechLocale,allowNetwork:boolean,report:(update:SpeechUpdate)=>void):VoiceSession {
  const invoke=native();
  let alive=true,stopped=false,words='',poll:number,timeout:number;
  let abort=()=>{};
  function cancel(){
    if(!alive)return;
    alive=false;
    window.clearTimeout(poll);window.clearTimeout(timeout);
    try{abort();}catch{}
  }
  function finish(issue?:string){
    if(!alive)return;
    cancel();
    report({state:'ready',text:words,issue:issue||(!words?'empty':'')});
  }
  function ending(){
    if(stopped||!alive)return false;
    stopped=true;
    window.clearTimeout(timeout);window.clearTimeout(poll);
    timeout=window.setTimeout(()=>finish(),5400);
    report({state:'finishing'});
    return true;
  }
  if(invoke){
    const token=crypto.randomUUID();
    const call=(op:string)=>invoke('workshop_voice',{op,token,locale,allowNetwork});
    abort=()=>{void call('cancel').catch(()=>{});};
    async function request(op:string){
      const atStop=stopped;
      try{
        const result=await call(op);
        if(!alive||stopped!==atStop)return;
        if(result.text)words=result.text;
        if(result.state==='ready'){finish(result.issue);return;}
        report({...result,text:words});
        poll=window.setTimeout(()=>request('read'),270);
      }catch{finish('unavailable');}
    }
    timeout=window.setTimeout(()=>finish('cancelled'),108000);
    void request('start');
    return {cancel,stop(){if(ending())void request('stop');}};
  }
  const Recognizer=browser();
  if(!allowNetwork||!Recognizer)throw Error('offline');
  const session=new Recognizer();
  session.lang=locale;
  session.interimResults=true;
  session.continuous=true;
  abort=()=>session.abort();
  session.onstart=()=>{if(alive&&!stopped)report({state:'listening'});};
  session.onresult=e=>{
    if(!alive)return;
    words=Array.from(e.results,r=>r[0]?.transcript||'').join(' ').trim();
    report({state:stopped?'finishing':'listening',text:words});
  };
  session.onerror=e=>finish(e.error==='not-allowed'?'micDenied':e.error==='audio-capture'?'input':
    e.error==='no-speech'?'empty':e.error==='language-not-supported'?'language':'unavailable');
  session.onend=()=>finish();
  const stop=()=>{if(ending())try{session.stop();}catch{finish();}};
  timeout=window.setTimeout(stop,40000);
  try{session.start();}catch{cancel();throw Error('unavailable');}
  return {cancel,stop};
}
