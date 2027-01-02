import React,{useEffect,useRef,useState} from 'react';
import {Mic,Square,X} from 'lucide-react';
import {ui,useLanguage} from '../../i18n';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {MAX_MESSAGE} from '../../models/workshopAgent';
import {listen,speechMode,type SpeechLocale,type SpeechUpdate,type VoiceSession} from './voiceSession';

function problem(code:string){
  switch(code){
    case 'micDenied':return ui('Microphone access is off. Check microphone permissions in Privacy & Security.');
    case 'speechDenied':return ui('Speech recognition is off. Check Speech Recognition in Privacy & Security.');
    case 'input':return ui('No usable microphone. Check your system input and try again.');
    case 'language':return ui('This speech language is unavailable on this device.');
    case 'offline':return ui('On-device recognition is unavailable for this language. Use keyboard dictation or allow Apple network recognition.');
    case 'empty':return ui('No speech detected. Try again or enter your words below.');
    case 'cancelled':return ui('Listening stopped. Review your words before continuing.');
    default:return ui('Recognition unavailable. Try again or use keyboard dictation in the text box.');
  }
}

export function VoiceDirection({message,onInsert,inline,disabled,onActive}:{inline?:boolean;disabled?:boolean;onActive?:(value:boolean)=>void;message:string;onInsert:(text:string)=>void}){
  const [open,toggle]=useState(false);
  const lang=useLanguage();
  const [locale,pick]=useState<SpeechLocale>(lang==='th'?'th-TH':'en-US');
  const [network,allow]=useState(false);
  const [state,status]=useState<SpeechUpdate['state']>('ready');
  const [words,edit]=useState('');
  const [issue,warn]=useState('');
  const generation=useRef(0);
  const dialog=useRef<HTMLDialogElement>(null);
  const recorder=useRef<VoiceSession>();
  const active=state!=='ready';
  const mode=speechMode();
  const nextMessage=[message.trimEnd(),words.trim()].filter(Boolean).join('\n');
  const tooLong=nextMessage.length>MAX_MESSAGE;
  const cancel=()=>{
    generation.current++;
    recorder.current?.cancel();recorder.current=undefined;
  };
  const close=()=>{cancel();toggle(false);status('ready');edit('');warn('');allow(false);};
  useEffect(()=>{
    if(!open)return;
    const node=dialog.current;
    node.showModal();
    const hide=()=>{if(document.hidden)close();};
    document.addEventListener('visibilitychange',hide);
    window.addEventListener('pagehide',close);
    return ()=>{
      cancel();node.close();
      document.removeEventListener('visibilitychange',hide);
      window.removeEventListener('pagehide',close);
    };
  },[open]);
  function start(){
    if(active||mode==='manual'||mode==='browser'&&!network)return;
    cancel();warn('');status('permission');
    const mine=generation.current,base=words.trimEnd();
    try{
      recorder.current=listen(locale,network,result=>{
        if(mine!==generation.current)return;
        status(result.state);
        if(result.text)edit([base,result.text].filter(Boolean).join('\n'));
        if(result.issue)warn(result.issue);
        if(result.state==='ready')allow(false);
      });
    }catch{
      status('ready');warn('unavailable');allow(false);
    }
  }
  const direct=inline&&mode==='mac'&&!open;
  useEffect(()=>{
    if(!direct)return;
    const stop=()=>{cancel();status('ready');onActive?.(false);};
    const hide=()=>{if(document.hidden)stop();};
    document.addEventListener('visibilitychange',hide);
    window.addEventListener('pagehide',stop);
    return ()=>{stop();document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',stop);};
  },[direct]);
  function dictate(){
    if(active){recorder.current?.stop();return;}
    cancel();warn('');status('permission');onActive?.(true);
    const mine=generation.current;
    try{
      recorder.current=listen(locale,false,result=>{
        if(mine!==generation.current)return;
        status(result.state);
        const text=[message.trimEnd(),result.text].filter(Boolean).join('\n');
        if(result.text&&text.length<=MAX_MESSAGE)onInsert(text);
        if(result.state==='ready'){
          onActive?.(false);
          if(result.issue||text.length>MAX_MESSAGE){
            warn(result.issue||'');edit(result.text||'');onInsert(message);toggle(true);
          }
        }
      });
    }catch{status('ready');onActive?.(false);warn('unavailable');toggle(true);}
  }
  if(direct)return <button type="button" data-testid="voice-open" disabled={disabled||state==='finishing'}
    aria-pressed={active} onClick={dictate}>{active?<Square size={16}/>:<Mic size={16}/>}{ui(active?'Stop listening':'Dictate')}</button>;
  return <>
    <button type="button" data-testid="voice-open" disabled={disabled} onClick={()=>toggle(true)}><Mic size={14}/>{ui('Dictate')}</button>
    {open&&<dialog className="dw-dialog wa-voice" ref={dialog} data-testid="voice-dialog"
      aria-label={ui('Voice direction')} onCancel={e=>{e.preventDefault();close();}}>
      <div className="dw-heading"><h3><Mic size={18}/>{ui('Voice direction')}</h3>
        <button aria-label={ui('Close')} type="button" onClick={close}><X size={18}/></button></div>
      <p>{ui('Review the words before adding them. MediaKie saves no microphone audio and sends no message here.')}</p>
      {mode!=='manual'&&<>
        <div className="wa-allow">
          <label htmlFor="voice-language">{ui('Spoken language')}</label>
          <select id="voice-language" value={locale} disabled={active} onChange={e=>{pick(e.target.value as SpeechLocale);allow(false);warn('');}}>
            <option value="th-TH">{ui('Thai')}</option><option value="en-US">{ui('English')}</option>
          </select>
        </div>
        <div className="wa-allow">
          <span>{mode==='mac'?ui('Allow Apple network recognition once'):ui('Allow browser speech service once')}</span>
          <ToggleSwitch label={ui('Allow network recognition once')} checked={network} disabled={active} onChange={allow}/>
        </div>
        <small>{mode==='mac'&&!network?ui('On this Mac only. Audio comes from the system input for up to 40 seconds.'):
          mode==='mac'?ui('Apple may receive microphone audio for this direction.'):
          ui('Your browser may send microphone audio to its speech service. Enable only for this direction.')}</small>
        <div className="dw-row">
          {active?<button type="button" data-testid="voice-stop" disabled={state==='finishing'} onClick={()=>recorder.current?.stop()}>
            <Square size={14}/>{ui('Stop listening')}</button>:
            <button type="button" data-testid="voice-listen" disabled={mode==='browser'&&!network} onClick={start}>
              <Mic size={15}/>{words?ui('Dictate more'):ui('Listen')}</button>}
          <strong role="status" data-testid="voice-state" data-state={state}>{state==='permission'?ui('Waiting for permission…'):
            state==='listening'?ui('Listening…'):state==='finishing'?ui('Finishing transcript…'):ui('Microphone off')}</strong>
        </div>
      </>}
      {issue&&<p className="dw-warning" role="alert">{problem(issue)}</p>}
      <label>{ui('Review words')}
        <textarea rows={5} data-testid="voice-words" value={words} readOnly={active} onChange={e=>edit(e.target.value)}
          placeholder={ui('You can also type here or use keyboard dictation.')}/>
      </label>
      <small className={tooLong?'dw-warning':''}>{ui('Message with these words · {0} / {1}',nextMessage.length,MAX_MESSAGE)}</small>
      <div className="dw-row">
        <button type="button" data-testid="voice-cancel" onClick={close}>{ui('Cancel')}</button>
        <button type="button" className="dw-primary" data-testid="voice-insert" disabled={active||!words.trim()||tooLong}
          onClick={()=>{onInsert(nextMessage);close();}}>{ui('Add to message')}</button>
      </div>
    </dialog>}
  </>;
}
