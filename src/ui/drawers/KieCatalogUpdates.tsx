import React, {useEffect,useState} from 'react';
import {jsonRequest} from '../../generation/client';
import {compareKieCatalog,type KieCatalogCheck,type KieCatalogModel} from '../../models/kieCatalog';
import {MODEL_REGISTRY} from '../../models/registry';

const snapshotKey = 'mediakie_kie_catalog_snapshot';

export function KieCatalogUpdates() {
  const [result,setResult] = useState<ReturnType<typeof compareKieCatalog>>();
  const [catalog,setCatalog] = useState<KieCatalogCheck>();
  const [filter,setFilter] = useState<'unmapped'|'integrated'|'changed'|'unlisted'|'all'>('unmapped');
  const [query,setQuery] = useState('');
  const [checkedAt,setCheckedAt] = useState('');
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  async function check(refresh = false) {
    setLoading(true);
    setError('');
    try {
      const current = await jsonRequest('/api/providers/kie/catalog-updates'+(refresh?'?refresh=1':'')) as KieCatalogCheck;
      let previous:KieCatalogCheck|undefined;
      try {
        const cached = JSON.parse(localStorage.getItem(snapshotKey) || 'null');
        if (Array.isArray(cached?.models)) previous = cached;
      } catch { /* Catalog comparison still works when browser storage is unavailable. */ }
      setCatalog(current);
      setResult(compareKieCatalog(current,previous));
      setCheckedAt(current.checkedAt);
      if (!previous || previous.checkedAt !== current.checkedAt) {
        try {localStorage.setItem(snapshotKey,JSON.stringify(current));} catch { /* Optional comparison across visits. */ }
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to check the Kie catalog.');
    } finally {setLoading(false);}
  }
  useEffect(() => {void check();},[]);
  const integratedIds = new Set(catalog?.supportedIds ?? MODEL_REGISTRY.filter(m=>!m.unavailableReason).flatMap(m=>m.mappings.filter(p=>p.provider==='kie').map(p=>p.modelId)));
  const listed = catalog?.models ?? [];
  const integrated = [...integratedIds].sort().map(id=>{
    const live=listed.find(m=>m.id===id);
    if(live)return live;
    const local=MODEL_REGISTRY.filter(m=>!m.unavailableReason&&m.mappings.some(p=>p.provider==='kie'&&p.modelId===id));
    return {id,title:local[0]?.familyName||local[0]?.name||id,tasks:[...new Set(local.map(m=>m.category))],pricing:''};
  });
  const unlisted = catalog?integrated.filter(m=>!listed.some(l=>l.id===m.id)):[];
  const filters = [
    {id:'unmapped',label:'Not integrated',rows:result?.unmapped??[]},
    {id:'integrated',label:'Integrated',rows:integrated},
    {id:'changed',label:'Added / changed',rows:result?.changed??[]},
    {id:'unlisted',label:'Not in live catalog',rows:unlisted},
    {id:'all',label:'Live catalog',rows:listed},
  ] as const;
  const active=filters.find(f=>f.id===filter)!;
  const rows:KieCatalogModel[]=active.rows.filter(m=>[m.id,m.title,...m.tasks,m.pricing].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const report=()=>[
    'MediaKie — Kie Model Updates',
    'Checked: '+(checkedAt||'Live catalog unavailable'),
    'Filter: '+active.label+' ('+rows.length+')',
    ...rows.map(m=>[m.title,m.id,m.tasks.join(', '),integratedIds.has(m.id)?'Integrated':'Not integrated',m.pricing].filter(Boolean).join(' | ')),
  ].join('\n');
  const [copyStatus,setCopyStatus]=useState('');
  return <section aria-label="Kie model updates" className="space-y-4 text-sm">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="font-semibold text-lg">Kie model updates</h3><p className="mt-1 text-xs text-neutral-400">Compare the live Kie media catalog with enabled MediaKie endpoints. A catalog entry does not mean its API has been implemented or tested.</p></div>
      <button type="button" className="rounded-lg bg-violet-600 px-3 py-2 text-sm disabled:opacity-50" disabled={loading} onClick={()=>void check(true)}>{loading?'Checking…':'Check now'}</button>
    </div>
    <p role="status" className="text-xs text-neutral-400">{checkedAt?'Last successful check: '+new Date(checkedAt).toLocaleString():'No live check completed yet.'}</p>
    {error&&<p role="alert" className="rounded-lg border border-red-500/40 p-3 text-red-300">{error} {catalog?'Showing last successful report.':'The local integrated list is still available.'}</p>}
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="group" aria-label="Model update filters">
      {filters.map(f=><button type="button" key={f.id} aria-pressed={filter===f.id} onClick={()=>{setFilter(f.id);setCopyStatus('');}} className={'rounded-lg border p-3 text-left '+(filter===f.id?'border-violet-400 bg-violet-500/10':'border-neutral-700 hover:border-neutral-500')}><span className="block text-xs text-neutral-300">{f.label}</span><span className="text-xl font-semibold tabular-nums">{!catalog&&f.id!=='integrated'?'—':f.rows.length}</span></button>)}
    </div>
    <div className="flex flex-wrap gap-2">
      <input className="min-w-40 flex-1 rounded-lg border border-neutral-700 bg-neutral-950 p-2" aria-label="Search catalog updates" placeholder="Search model name, endpoint, task…" value={query} onChange={e=>{setQuery(e.target.value);setCopyStatus('');}}/>
      <button type="button" disabled={!rows.length} className="rounded-lg border border-neutral-700 px-3 py-2 disabled:opacity-50" onClick={()=>{if(!navigator.clipboard){setCopyStatus('Clipboard unavailable; select the report text instead.');return;}navigator.clipboard.writeText(report()).then(()=>setCopyStatus('Copied')).catch(()=>setCopyStatus('Could not copy; select the report text instead.'));}}>Copy report</button>
    </div>
    {copyStatus&&<p role="status" className="text-xs text-neutral-400">{copyStatus}</p>}
    <div className="flex items-center justify-between"><h4 className="font-semibold">{active.label}</h4><span className="text-xs text-neutral-400">{rows.length} endpoints</span></div>
    <div className="divide-y divide-neutral-800 rounded-lg border border-neutral-800">
      {rows.map(m=><article key={m.id} className="p-3 space-y-1">
        <div className="flex flex-wrap items-start justify-between gap-2"><h5 className="font-medium">{m.title}</h5><span className={'text-xs '+(integratedIds.has(m.id)?'text-green-400':'text-amber-300')}>{integratedIds.has(m.id)?'Integrated':'Not integrated'}</span></div>
        <code className="block break-all text-xs text-neutral-400">{m.id}</code>
        <p className="text-xs text-neutral-400">{m.tasks.join(' · ')}</p>
        {m.pricing&&<p className="text-xs text-neutral-300 break-words">{m.pricing}</p>}
      </article>)}
      {!rows.length&&<p className="p-4 text-neutral-400">{loading?'Checking catalog…':!catalog&&filter!=='integrated'?'Check the live catalog to view this list.':query?'No matching endpoints.':'No endpoints in this category.'}</p>}
    </div>
    <p className="text-xs text-neutral-500">Counts refer to unique Kie API endpoint IDs, not model families or workflow variants. Integrated means an enabled local mapping exists; it does not guarantee live availability or successful generation.</p>
  </section>;
}
