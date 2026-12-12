import React, {useEffect,useState} from 'react';
import {jsonRequest} from '../../generation/client';
import {compareKieCatalog,type KieCatalogCheck} from '../../models/kieCatalog';

const snapshotKey = 'mediakie_kie_catalog_snapshot';

export function KieCatalogUpdates() {
  const [result,setResult] = useState<ReturnType<typeof compareKieCatalog>>();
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
  const messages = [
    result?.changed.length ? `${result.changed.length} added or changed` : '',
    result?.unmapped.length ? `${result.unmapped.length} not integrated` : '',
    result?.unlisted.length ? `${result.unlisted.length} no longer listed` : '',
  ].filter(Boolean);
  return <details className="mb-3 shrink-0 rounded-lg border border-neutral-800 px-3 py-2 text-xs">
    <summary className="cursor-pointer text-neutral-200">
      <span>Kie model updates</span>
      <span role="status" className={messages.length?'ml-2 text-amber-300':'ml-2 text-neutral-400'}>
        {loading?'Checking…':error?'Check unavailable':messages.join(' · ') || 'Catalog matches'}
      </span>
    </summary>
    <div className="mt-2 flex items-center justify-between gap-2">
      <span className="text-neutral-400">{checkedAt && 'Checked '+new Date(checkedAt).toLocaleString()}</span>
      <button type="button" className="rounded border border-neutral-700 px-2 py-1" disabled={loading}
        onClick={() => void check(true)}>Check now</button>
    </div>
    {error && <p role="alert" className="mt-2 text-red-300">{error}</p>}
    {result && <div className="mt-2 max-h-44 space-y-3 overflow-auto">
      {([
        ['Added or changed since the previous check',result.changed],
        ['Listed by Kie without a MediaKie mapping',result.unmapped],
        ['Previously listed MediaKie mappings',result.unlisted],
      ] as const).map(([title,models]) => models.length > 0 && <section key={title}>
        <h3 className="font-semibold text-neutral-200">{title}</h3>
        <ul className="mt-1 space-y-1 text-neutral-400">{models.map(model => <li key={model.id}>
          {model.title} <code className="text-neutral-500">{model.id}</code>
        </li>)}</ul>
      </section>)}
    </div>}
  </details>;
}
