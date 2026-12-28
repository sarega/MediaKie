import React,{useState} from 'react';
import {assetPrompts} from '../models/assetPrompt';
import type {ProductionAsset} from '../models/assets';
import type {GenerationLog} from '../types';
import type {ShootingTakeStore} from '../models/shootingTakes';

type Props={
  key?:string;
  asset:ProductionAsset;
  logs:GenerationLog[];
  takes?:ShootingTakeStore;
  saved:Set<string>;
  extract?:(text:string)=>void;
};

export function AssetPromptDetails({asset,logs,takes,saved,extract}:Props){
  const [notice,setNotice]=useState('');
  const rows=assetPrompts(asset,logs,takes);
  if(!rows.length)return asset.source==='generated'
    ?<p className="text-xs text-neutral-400">No saved prompt for this asset.</p>:null;
  return <section aria-label="Generation prompts" className="space-y-2 border-t border-neutral-800 pt-2 text-xs">
    {rows.map(({label,text})=><div key={label} className="space-y-1.5">
      <h4 className="font-semibold text-violet-200">{label}</h4>
      <textarea readOnly aria-label={label} value={text} rows={5}
        className="studio-scroll block w-full resize-y select-text rounded-lg border border-neutral-700 bg-neutral-950 p-2 leading-relaxed text-neutral-200"/>
      <div className="flex flex-wrap gap-1">
        <button type="button" className="min-h-8 rounded-md bg-neutral-800 px-2 hover:bg-neutral-700"
          onClick={async()=>{try{await navigator.clipboard.writeText(text);setNotice('Copied.')}
          catch{setNotice('Select the text above and copy it manually.')}}}>Copy</button>
        {extract&&<button type="button" className="min-h-8 rounded-md bg-violet-800 px-2 text-white hover:bg-violet-700 disabled:bg-neutral-800 disabled:text-neutral-400"
          disabled={saved.has(text)||text.length>50000}
          onClick={()=>extract(text)}>{saved.has(text)?'In project prompts':'Extract prompt'}</button>}
      </div>
    </div>)}
    {notice&&<p role="status">{notice}</p>}
    {rows.some(r=>saved.has(r.text))&&<p className="text-neutral-400">Reuse in Bundle → Prompts → Project prompts.</p>}
  </section>;
}
