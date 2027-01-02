import {saveReview} from '../../models/updateStore';
import {engineAction,engineAvailability} from '../../models/updateAvailability';
import {UpdateBadge} from '../../ui/UpdateBadge';
import React,{useEffect,useRef,useState} from 'react';
import {ui} from '../../i18n';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {engineRequest} from './EngineRender';

type Release={
  id:string;title:string;version:string;folder:string;bytes:number;hash:string;
  license:string;dependencies:string;capabilities:string[];source:string;
};
type Runtime=Release&{
  online?:{downloadBytes:number;registry:string};
  test?:{version:string;passed:boolean;checked:string};
  review?:string;blocked?:boolean;selectedRelease?:Release;previousRelease?:Release;restoreRelease?:Release&{review:string};
  available:boolean;installed?:string;installedBytes:number;ownedBytes:number;previous?:string;previousBytes:number;enabled:boolean;verified:boolean;
  ready:boolean;reason?:string;checked?:string;passed?:boolean;
};
type Report={platform:string;inbox:string;home:string;installedBytes:number;cacheBytes:number;hostBytes?:number;items:Runtime[];
  availableEngineBytes?:number;minimumCompileBytes?:number;
  appBytes:number;bundle:boolean;toolchainBytes:number;offlineBytes:number;scratchBytes:number;mediaBytes:number;
  sources:number;sourceBytes:number;renderBytes:number;unreadable:number};
const actionNames={download:'Download & test',test:'Test compatibility',install:'Install',restore:'Restore earlier version',update:'Update',verify:'Verify & test',rollback:'Roll back',enable:'Enable',disable:'Disable',remove:'Remove','clear-cache':'Clear compiler cache'};
type Action=keyof typeof actionNames;
const endpoint='/api/desktop/production-engines';
const size=(n:number)=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(1)+' MiB';
const button='min-h-9 rounded-lg border border-neutral-600 px-3 text-xs disabled:opacity-50 hover:bg-neutral-800';
function Progress({action}:{action:Action}){
  const [seconds,show]=useState(0);
  useEffect(()=>{
    const start=Date.now(),timer=window.setInterval(()=>show(Math.floor((Date.now()-start)/1000)),1000);
    return ()=>clearInterval(timer);
  },[]);
  return <p className="text-violet-300" role="status">
    {ui(actionNames[action])}… <span aria-hidden="true" className="tabular-nums">{seconds}s</span>
  </p>;
}
type ManagerProps={
  expanded?:boolean;
  refreshToken?:object;
  overview?:(items:Runtime[]|undefined,busy:boolean,reviewPackage:(item:Runtime)=>void)=>React.ReactNode;
};
export function EngineManager({expanded=false,overview,refreshToken}:ManagerProps={}){
  const panel=useRef<HTMLDetailsElement>(null);
  const [opened,setOpened]=useState(expanded);
  const [data,show]=useState<Report>(),[busy,lock]=useState(false),[error,warn]=useState('');
  const [review,setReview]=useState<{id:string;action:Action}>();
  const [running,setRunning]=useState<{id:string;action:Action}>();
  // Open the existing review. Only the Confirm button changes the runtime.
  function reviewPackage(item:Runtime){
    const action=engineAction(engineAvailability(item));
    if(busy||!action)return;
    setOpened(true);
    setReview({id:item.id,action});
    requestAnimationFrame(()=>{
      const prompt=panel.current?.querySelector<HTMLElement>('[data-engine-review]');
      prompt?.focus({preventScroll:true});
      prompt?.scrollIntoView({block:'nearest'});
    });
  }
  async function load(item?:Runtime,action?:Action){
    if(busy)return;
    lock(true);warn('');setReview(undefined);
    if(item&&action)setRunning({id:item.id,action});
    try{
      if(item)await engineRequest(endpoint,{id:item.id,action,review:action==='restore'?item.restoreRelease?.review:item.review,confirm:true});
      const report:Report=await engineRequest(endpoint);
      show(report);
      const version=(id:string)=>report.items.find(i=>i.id===id)?.installed?.split('-')[0];
      saveReview({installed:{HyperFrames:version('hyperframes'),Bloodshot:version('bloodshot')}});
    }catch(e){
      warn(e.message);
      if(item)show(await engineRequest(endpoint).catch(()=>undefined));
      else show(undefined);
    }
    finally{lock(false);setRunning(undefined);}
  }
  // Recheck the offline inbox after Check now. Leave a confirmation in
  // progress untouched; the server verifies its review token on submission.
  const previousRefresh=useRef(refreshToken);
  useEffect(()=>{
    if(previousRefresh.current===refreshToken)return;
    previousRefresh.current=refreshToken;
    if(!busy&&!review&&(data||error))void load();
  },[refreshToken]);
  return <>{overview?.(data?.items,busy||(!data&&!error),reviewPackage)}
  <details ref={panel} open={opened} data-testid={expanded?"updates-engine-manager":"engine-manager"} className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-4 text-sm"
    onToggle={e=>{setOpened(e.currentTarget.open);if(e.currentTarget.open&&!data&&!busy)void load();}}>
    <summary className="cursor-pointer font-semibold">{ui('Engine Manager')}</summary>
    <div className="mt-3 space-y-3 text-xs text-neutral-300">
      <p>{ui('Template Motion and the SDK are built in. Optional engines run locally. Opening a project never installs a runtime.')}</p>
      {error&&<p role="alert" className="text-red-300">{ui(error)}</p>}
      {busy?<p role="status">{ui('Checking runtime…')}</p>:<button className={button} type="button" onClick={()=>void load()}>{ui('Refresh')}</button>}
      {data&&<>
        <p>{data.platform} · {ui('Installed engines')} {size(data.installedBytes)} · {ui('Compiler tools')} {size(data.toolchainBytes)}</p>
        <details className="space-y-2">
          <summary className="cursor-pointer">{ui('Storage and package folders')}</summary>
          <dl className="grid grid-cols-[1fr_auto] gap-2 tabular-nums">
            <dt>{ui(data.bundle?'Application':'Development build')}</dt><dd>{size(data.appBytes)}</dd>
            {!data.bundle&&<><dt>{ui('Host executable')}</dt><dd>{size(data.hostBytes)}</dd></>}
            <dt>{ui('Offline packages')}</dt><dd>{size(data.offlineBytes)}</dd>
            {data.availableEngineBytes!=null&&<><dt>{ui('Free space on the engine volume')}</dt><dd>{size(data.availableEngineBytes)}</dd></>}
            <dt>{ui('Temporary renders')}</dt><dd>{size(data.scratchBytes)}</dd>
            <dt>{ui('Compiler cache in memory')}</dt><dd>{size(data.cacheBytes)}</dd>
            <dt>{ui('Project libraries')}</dt><dd>{size(data.mediaBytes)}</dd>
            <dt className="pl-3">{ui('Includes saved engine output')}</dt><dd>{size(data.renderBytes)}</dd>
            <dt>{ui('Source revisions in project data')} · {data.sources}</dt><dd>{size(data.sourceBytes)}</dd>
          </dl>
          {!!data.unreadable&&<p>{ui('Some project metadata could not be counted.')}</p>}
          <p>{ui('Offline packages')} <code className="break-all">{data.inbox}</code></p>
          <p>{ui('Installed engines')} <code className="break-all">{data.home}</code></p>
        </details>
        {data.items.map(item=>{
          const act=(action:Action,disabled=false)=><button type="button" data-testid={item.id+'-'+action} className={button} disabled={busy||disabled}
            onClick={()=>setReview({id:item.id,action})}>{ui(actionNames[action])}{action==='restore'&&' · '+item.restoreRelease?.version}</button>;
          const action=review?.id===item.id?review.action:undefined;
          const status=engineAvailability(item),next=engineAction(status);
          const current=item.installed?item.selectedRelease:item;
          const target=action==='restore'?item.restoreRelease:action==='rollback'?item.previousRelease:
            ['update','install','download','test'].includes(action)?item:current;
          return <section key={item.id} tabIndex={-1} data-engine={item.id} className="space-y-2 border-t border-neutral-800 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{item.title} · {item.installed??item.version}</strong>
              {item.installed&&<ToggleSwitch label={item.title} disabled={busy||item.blocked&&!item.enabled} checked={item.enabled}
                onChange={v=>setReview({id:item.id,action:v?'enable':'disable'})}/>}
            </div>
            <p>{item.ready?ui('Ready'):item.installed?item.verified?ui('Disabled'):ui('Verification required'):ui('Not installed')}
              {current&&<> · {size(item.installedBytes)} · {current.source} · {current.capabilities.join(' / ')}</>}</p>
            {current&&<p>{current.dependencies}</p>}
            {item.reason&&<p className="text-amber-300">{ui(item.reason)}</p>}
            {item.checked&&<p>{ui('Last test')} · {new Date(item.checked).toLocaleString()} · {item.passed?ui('Passed'):ui('Failed')}</p>}
            {current&&<details><summary className="cursor-pointer">{ui('Package and licenses')}</summary>
              <p>{current.license}</p>
              <p className="break-all">{current.folder} · {size(current.bytes)} · {'SHA-256'} {current.hash}</p>
            </details>}
            {running?.id===item.id?<Progress action={running.action}/>:item.test&&<p role="status" className={item.test.passed?'text-emerald-400':'text-amber-300'}>
              {ui('Compatibility test')} · {item.test.version} · {ui(item.test.passed?'Passed':'Failed')} · {new Date(item.test.checked).toLocaleString()}
            </p>}
            {item.installed!==item.version&&!busy&&<UpdateBadge status={status} version={item.version}/>}
            {item.id==='blood'&&!!data.minimumCompileBytes&&<p data-testid="compiler-space">
              {ui('After installation, each cold build needs {0} free on the scratch volume.',size(data.minimumCompileBytes))}
            </p>}
            {!item.blocked&&<div className="flex flex-wrap gap-2">
              {item.online&&act('download')}
              {item.restoreRelease&&act('restore')}
              {item.available&&item.installed!==item.version&&act('test')}
              {!item.installed?act('install',next!=='install'):<>
                {act('verify')}{item.installed!==item.version&&act('update',next!=='update')}
                {item.previous&&act('rollback',!item.previousBytes)}{act('remove',item.enabled)}
                {item.id==='blood'&&data.cacheBytes>0&&act('clear-cache')}
              </>}
            </div>}
            {!item.blocked&&!item.online&&!item.available&&item.installed!==item.version&&<p>{ui('Place the verified package folder in Offline packages, then refresh.')} <code>{item.folder}</code></p>}
            {action&&<div data-engine-review={action} tabIndex={-1} className="rounded-lg bg-neutral-800 p-3 space-y-2">
              <strong>{ui(actionNames[action])} · {item.title} · {target?.version??item.installed} · {data.platform}</strong>
              {action==='download'&&item.online&&<p>{item.online.registry} · {size(item.online.downloadBytes)} · {ui('Download')}</p>}
              <p>{action==='download'?ui('Download only the approved files, verify hashes and run a local test. Installation is separate.'):
                action==='restore'?ui('Verify and select this earlier offline version for existing sources. Saved projects stay unchanged.'):
                action==='test'?ui('Test the offline package on this Mac without switching the installed version.'):
                action==='clear-cache'?ui('Discard compiled scenes from memory? The next render will compile them again.'):
                action==='remove'?ui('Remove the managed runtime versions? Project files and saved renders will remain.'):
                action==='disable'?ui('Saved media will still open.'):ui('Verify files and run a local test. No download or paid request.')}</p>
              <p>{size(['install','restore','update','download','test'].includes(action)?target.bytes:action==='remove'?item.ownedBytes:
                action==='rollback'?item.previousBytes:action==='clear-cache'?data.cacheBytes:item.installedBytes)} · {target?.license}</p>
              {target&&['install','restore','update','rollback','download','test'].includes(action)&&<p className="break-all">{target.dependencies} · {'SHA-256'} {target.hash}</p>}
              <div className="flex gap-2">
                <button type="button" className={button} onClick={()=>setReview(undefined)}>{ui('Cancel')}</button>
                <button type="button" className={button} data-testid="engine-confirm" onClick={()=>void load(item,action)}>{ui('Confirm')}</button>
              </div>
            </div>}
          </section>;
        })}
      </>}
    </div>
  </details></>;
}
