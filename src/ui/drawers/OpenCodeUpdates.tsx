import React,{useEffect,useRef,useState} from 'react';
import {UpdateBadge} from '../UpdateBadge';
import {ui,uiDate} from '../../i18n';
import {newer} from '../../models/updateReview';
import {saveReview,useUpdates} from '../../models/updateStore';
import {OPENCODE_PIN,openCodePackages,type OpenCodeFeed,type OpenCodeLocal} from '../../models/openCodeUpdates';

const button='min-h-9 rounded-lg border border-neutral-600 px-3 py-2 text-xs hover:border-violet-400 disabled:opacity-50';
const cliLabels={
  'not-installed':'Not installed',
  'incomplete':'CLI or configuration missing',
  'invalid':'File or configuration check failed',
  'mismatch':'Configured version differs from app target',
  'matches':'File matches local configuration',
  'unsupported':'Private CLI requires macOS',
};
function requestText(feed:OpenCodeFeed|undefined,local:OpenCodeLocal|undefined,offline:boolean){
  return [
    'Kai Media Studio — OpenCode V2 compatibility review',
    'Current app target '+OPENCODE_PIN,
    ...openCodePackages.flatMap(id=>{
      const release=feed?.[id];
      return release?['@opencode/'+id+' '+(release.version??'unknown')+' | '+release.checkedAt+
        (release.version&&(release.failedAt||offline)?' (cached)':'')]:[];
    }),
    'Private CLI file check '+(local?.cli.state??'unknown')+' '+(local?.cli.version??''),
    '',
    'Review the official OpenCode release notes, npm package integrity, platform binary and SDK/plugin compatibility. Check the existing approval gates in providers/opencode-harness.ts and providers/opencode-trusted-sdk.ts.',
    'Use isolated fixtures for startup, model routing, streaming, permissions, budgets, cancellation and blocked tools. Run the OpenCode harness, update checks and desktop tests. Report the results and remaining blockers.',
    'Keep the current pin and permissions until separately approved. Do not run user models, send prompts, install packages, enable Trusted Local or change the user workspace.',
  ].join('\n');
}
export function OpenCodeUpdates(){
  const {state,openCode,openCodeError,loading}=useUpdates();
  const {openCode:feed,reviewed=[]}=state;
  const [local,show]=useState<OpenCodeLocal>(),[checking,wait]=useState(true),[tick,retry]=useState(0);
  const [report,expand]=useState(false),[copied,mark]=useState(false);
  const area=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    const ctl=new AbortController();
    wait(true);
    fetch('/api/providers/opencode-runtime',{headers:{'X-MediaKie-Workshop':'1'},signal:ctl.signal,cache:'no-store'})
      .then(async res=>{
        if(!res.ok)throw Error();
        const status:OpenCodeLocal=await res.json();
        if(!status?.cli||!Object.hasOwn(cliLabels,status.cli.state))throw Error();
        if(!ctl.signal.aborted)show(status);
      }).catch(()=>{if(!ctl.signal.aborted)show(undefined);})
      .finally(()=>{if(!ctl.signal.aborted)wait(false);});
    return ()=>ctl.abort();
  },[feed,tick]);
  const ids=openCodePackages.filter(id=>feed?.[id]);
  const versions=ids.map(id=>feed![id]!.version).filter(Boolean);
  const missing=openCodeError||!feed||ids.some(id=>!feed[id]?.version||feed[id]?.failedAt);
  const split=new Set(versions).size>1;
  const versionNew=openCode.keys.length>0;
  const text=requestText(feed,local,openCodeError);
  useEffect(()=>mark(false),[text]);
  function acknowledge(){
    const keys=openCode.keys;
    saveReview({reviewed:openCode.acknowledged?reviewed.filter(key=>!keys.includes(key)):[...new Set([...reviewed,...keys])]});
  }
  return <section className="space-y-3 text-xs" data-testid="opencode-updates" aria-label={ui('OpenCode')}>
    <section className="space-y-3 rounded-xl border border-neutral-700 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h4 className="text-sm font-semibold">{ui('OpenCode V2 · Latest on npm')}</h4>
          <p className="mt-1 text-neutral-400">{ui('App target')} · <strong>{OPENCODE_PIN}</strong></p></div>
        <div role="status" className={missing||split?'text-amber-300':'text-neutral-300'}>
          {versionNew?<UpdateBadge status="Cannot update yet · Compatibility check required"/>:
            ui(missing?loading?'Checking…':'Check unavailable':split?'Package versions differ or are missing':
            versions[0]===OPENCODE_PIN?'Matches the pinned version':'App target is newer')}
        </div>
      </div>
      {ids.map(id=>{
        const release=feed![id]!,v=release.version,update=!!v&&newer(v,OPENCODE_PIN);
        const stale=openCodeError||!!release.failedAt;
        return <div key={id} data-opencode-package={id} className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-800 pt-2">
          <code className="break-all">{'@opencode/'+id}</code>
          <div className="flex flex-wrap items-center gap-2">
            {stale&&v&&<span className="text-amber-300" title={uiDate(release.checkedAt)}>{ui('Last known')}</span>}
            {update&&<span className="text-sky-300">{ui('New release')}</span>}
            <strong className="tabular-nums">{v??ui('Check unavailable')}</strong>
          </div>
        </div>;
      })}
      {split&&<p className="text-amber-300">{ui('OpenCode packages are on different versions. Review them together.')}</p>}
      {missing&&!loading&&<p className="text-amber-300">{ui('Some npm checks failed. Last known versions are shown when available.')}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} data-testid="opencode-prepare" aria-expanded={report}
          onClick={()=>{expand(!report);mark(false);}}>{ui('Prepare compatibility review')}</button>
        {versionNew&&<button type="button" className={button} data-testid="opencode-ack" aria-pressed={openCode.acknowledged}
          onClick={acknowledge}>{ui(openCode.acknowledged?'Acknowledged · undo':'Acknowledge')}</button>}
      </div>
      {report&&<div className="space-y-2">
        <textarea ref={area} readOnly aria-label={ui('Compatibility review')} className="w-full rounded-lg border border-neutral-700 bg-neutral-950 p-2"
          rows={7} value={text} onFocus={e=>e.target.select()}/>
        <button type="button" className={button} onClick={async()=>{
          try{await navigator.clipboard.writeText(text);mark(true);}catch{area.current?.select();}
        }}>{ui(copied?'Copied':'Copy review')}</button>
      </div>}
    </section>
    <section className="space-y-2 rounded-xl border border-neutral-700 p-3" data-testid="opencode-local">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{ui('Agent runtime')}</h4>
        <button type="button" className={button} disabled={checking} data-testid="opencode-recheck"
          onClick={()=>retry(tick+1)}>{ui(checking?'Checking…':'Check local files')}</button>
      </div>
      {local?<dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
        <dt className="text-neutral-400">{ui('App-private CLI')}</dt><dd className="text-right">{ui(cliLabels[local.cli.state])}</dd>
        {local.cli.version&&<><dt className="text-neutral-400">{ui('Configured version')}</dt><dd className="text-right">{local.cli.version}</dd></>}
        <dt className="text-neutral-400">{ui('Trusted Local SDK')}</dt><dd className="text-right">{local.trusted==='invalid'?ui('Check unavailable'):local.trusted==='on'?'ON':'OFF'}</dd>
        <dt className="text-neutral-400">{ui('Live use')}</dt><dd className="text-right">{!local.cliCertified&&!local.sdkCertified?ui('Experimental · sending paused'):
          [local.cliCertified?'CLI':'',local.sdkCertified?'SDK':''].filter(Boolean).join(' · ')}</dd>
      </dl>:!checking&&<p role="status" className="text-amber-300">{ui('Local OpenCode status unavailable.')}</p>}
      <p className="text-neutral-400">{ui('Checks only read version and file information. They never install OpenCode, enable Trusted Local, or start a model.')}</p>
    </section>
  </section>;
}
