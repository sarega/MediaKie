import React,{useRef,useState} from 'react';
import {ui,uiDate} from '../../i18n';
import {engineAlerts,engineNames,pins,type EngineName,type Review} from '../../models/updateReview';
import {engineManifest} from '../../models/productionEngines';
import {useUpdates,saveReview} from '../../models/updateStore';
import {UpdateBadge} from '../UpdateBadge';
import {engineAction,engineAvailability} from '../../models/updateAvailability';
import {EngineManager} from '../../components/engines/EngineManager';

function compatibilityRequest(name:EngineName,state:Review){
  const release=state.releases?.[name];
  return [
    'Kai Media Studio — '+name+' compatibility review',
    'Checked '+(release?.checkedAt??'unknown')+(release?.failedAt?' (cached report)':''),
    'App target '+pins[name]+'  |  Installed '+(state.installed?.[name]??'not reported')+'  |  Upstream '+(release?.version??'unknown'),
    ...Object.entries(release?.components??{}).map(([id,v])=>'@hyperframes/'+id+' '+(v||'unavailable')),
    '',
    'Read AGENTS.md and the Production Engine Handoff. Review the upstream changes, platform support, licenses and notices. Verify against the exact release before changing pins.',
    ...(name==='HyperFrames'?[
      'Check https://registry.npmjs.org/@hyperframes%2fsdk/latest and all package versions. Require compatible SDK, player and producer versions. Audit lockfiles, download integrity, complete file tree and browser dependencies.',
      'Test existing source revisions, preview parity, MP4 and transparent output, frame rates, cancellation, failure, upgrade and rollback.',
    ]:[
      'Check https://github.com/anomalyco/bloodshot/releases and the matching Blood '+engineManifest.preset.blood+' toolchain. Verify the exact compiler commit and binary hashes.',
      'Test presets, compiled SceneSpec, Metal, GLB interchange, offline operation, old projects and rollback on Apple Silicon.',
    ]),
    'Use an isolated profile. Run the engine-specific and packaged desktop tests. Report blockers and evidence before approving any new package. Do not switch the user’s runtime, publish or send paid requests.',
  ].join('\n');
}
const button='rounded-lg border border-neutral-600 px-3 py-2 hover:border-violet-400';
export function EngineUpdates({visible}:{visible:boolean}){
  const {state,loading,engineError}=useUpdates();
  const {releases,reviewed=[],installed}=state;
  const [report,show]=useState<EngineName>(),[copied,mark]=useState(false);
  const manager=useRef<HTMLElement>(null);
  const request=report?compatibilityRequest(report,state):'';
  function jump(name:EngineName){
    if(!manager.current)return;
    const panel=manager.current.querySelector<HTMLDetailsElement>('[data-testid="updates-engine-manager"]');
    if(panel)panel.open=true;
    const item=manager.current.querySelector<HTMLElement>('[data-engine="'+name.toLowerCase()+'"]')??manager.current;
    item.focus({preventScroll:true});
    item.scrollIntoView({block:'start'});
  }
  if(!visible)return null;
  return <section ref={manager} tabIndex={-1} className="space-y-3 text-xs">
    <EngineManager expanded refreshToken={releases} overview={(items,busy,reviewPackage)=><>
    <div className="grid gap-2 sm:grid-cols-2">
      {engineNames.map(name=>{
        const release=releases?.[name],v=release?.version;
        const {latest,keys,acknowledged}=engineAlerts(state,name);
        const item=items?.find(i=>i.id===name.toLowerCase());
        const status=!busy&&item?engineAvailability(item):undefined;
        const next=status&&engineAction(status);
        const target=item?item.installed:installed?.[name];
        const stale=engineError||!!release?.failedAt;
        return <section key={name} className="rounded-xl border border-neutral-700 p-3" data-release={name}>
          <strong>{name==='HyperFrames'?'HyperFrames · npm':'Bloodshot · GitHub'}</strong>
          <dl className="my-2 grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 tabular-nums">
            <dt>{ui(name==='HyperFrames'?'Latest SDK':'Latest')}</dt><dd>{v??'—'}</dd>
            <dt>{ui('App target')}</dt><dd>{pins[name]}</dd>
            <dt>{ui('Installed runtime')}</dt><dd>{target??(installed?ui('Not installed'):'—')}</dd>
          </dl>
          <div className="flex flex-wrap items-center gap-2">
            <UpdateBadge status={status??(busy?'Checking…':'Check unavailable')} version={!busy?item?.version:undefined}/>
            {item&&next&&<button type="button" data-testid={'review-'+next+'-'+item.id}
              className={next==='download'?button:'min-h-9 rounded-lg bg-emerald-700 px-3 py-2 font-medium text-white hover:bg-emerald-600'}
              onClick={()=>reviewPackage(item)}>{ui(next==='update'?'Update':next==='install'?'Install':'Download & test')} · {item.version}</button>}
          </div>
          {latest?<div className="mt-2"><UpdateBadge status="Cannot update yet · Compatibility check required" version={latest}/></div>:
            <p className={'mt-2 '+(stale||release?.partial?'text-amber-300':'text-neutral-400')}>
              {ui(!v?loading?'Checking…':'Check unavailable':release?.partial?'Package versions differ or are missing':
                v===pins[name]?'Upstream matches app target':'App target is newer')}</p>}
          {stale&&v&&<p className="text-amber-300">{ui('Showing last successful report.')}</p>}
          {release&&<p className="mt-1 text-neutral-400">{uiDate(release.checkedAt)}</p>}
          {release?.components&&<details className="mt-2">
            <summary className="cursor-pointer">{ui(release.partial?'Package versions differ or are missing':'Package versions')}</summary>
            {Object.entries(release.components).map(([id,version])=><p key={id}>{id} · {version||'—'}</p>)}
          </details>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" className={button} onClick={()=>jump(name)}>{ui('Manage runtime')}</button>
            {(latest||release?.partial)&&<button type="button" className={button} aria-expanded={report===name}
              data-testid={'prepare-'+name} onClick={()=>{mark(false);show(report===name?undefined:name);}}>{ui('Prepare compatibility review')}</button>}
            {!!keys.length&&<button type="button" className={button} aria-pressed={acknowledged}
              onClick={()=>saveReview({reviewed:acknowledged?reviewed.filter(x=>!keys.includes(x)):[...new Set([...reviewed,...keys])]})}>
              {ui(acknowledged?'Acknowledged · undo':'Acknowledge')}</button>}
          </div>
        </section>;
      })}
    </div>
    {report&&<div className="space-y-2">
      <textarea readOnly aria-label={ui('Compatibility review')} className="w-full rounded-lg border border-neutral-700 bg-neutral-950 p-2" rows={7}
        value={request} onFocus={e=>e.target.select()}/>
      <button type="button" className={button} onClick={async()=>{
        try{await navigator.clipboard.writeText(request);mark(true);}
        catch{manager.current?.querySelector('textarea')?.select();}
      }}>{ui(copied?'Copied':'Copy review')}</button>
    </div>}
    <p className="text-neutral-400">{ui('Only approved packages can be installed. A version match alone does not verify compatibility on this Mac.')}</p>
    </>}/>
  </section>;
}
