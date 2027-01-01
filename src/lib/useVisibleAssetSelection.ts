import {useMemo,useState} from 'react';

// Prune during render so a bulk action can never see the previous filter's IDs.
export function useVisibleAssetSelection(matches: readonly {id:string}[]) {
  const [ids,setIds] = useState<string[]>([]);
  const visible = useMemo(()=>new Set(matches.map(asset=>asset.id)),[matches]);
  const remaining = ids.filter(id=>visible.has(id));
  const selected = remaining.length === ids.length ? ids : remaining;
  if (selected !== ids) setIds(selected);
  const idsSet=useMemo(()=>new Set(selected),[selected]);
  return [selected,setIds,idsSet] as const;
}
