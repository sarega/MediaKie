import React from 'react';
import {Check} from 'lucide-react';
import {ui} from '../../i18n';
import {MAX_SHARED_PARTS,type DesignReference,type SentSource,type SharePart,type SourceGrant} from '../../models/workshopSources';

const partTitle=(part:SharePart)=>part==='time'?ui('Timing only'):part==='excerpt'?ui('Words'):ui('Origin & credit');
const kindName=(kind:DesignReference['kind'])=>({audio:ui('Audio'),video:ui('Video'),document:ui('Document'),link:ui('Link')})[kind];
const roleName=(role:DesignReference['role'])=>({timing:ui('Timing'),composition:ui('Composition'),performance:ui('Performance'),
  dialogue:ui('Dialogue'),research:ui('Research')})[role];

export function AgentReferences({sources,selected,pick}:{
  sources?:DesignReference[];selected:SourceGrant[];pick:(next:SourceGrant[])=>void;
}){
  if(!sources?.length)return null;
  function choice(id:string,part:SharePart){
    const match=selected.find(g=>g.id===id&&g.part===part);
    return <button type="button" data-agent-source={part} aria-pressed={!!match}
      disabled={!match&&selected.length>=MAX_SHARED_PARTS}
      onClick={()=>pick(match?selected.filter(g=>g!==match):[...selected,{id,part}])}>
      {match&&<Check size={14}/>}{partTitle(part)}
    </button>;
  }
  return <>
    <strong>{ui('Reference details')} · {selected.length} / {MAX_SHARED_PARTS}</strong>
    <small>{ui('Share only the selected details and their roles. Video and sound files stay local. Attach frame pictures separately.')}</small>
    {sources.map(r=><div key={r.id} className="wr-choice" data-source-option={r.id}>
      <strong>{r.label}</strong><small>{kindName(r.kind)} · {roleName(r.role)}</small>
      <div>
        {r.span&&choice(r.id,'time')}
        {r.excerpt&&choice(r.id,'excerpt')}
        {(r.url||r.credit||r.locator)&&choice(r.id,'origin')}
      </div>
    </div>)}
  </>;
}
export function ReviewedSources({references}:{references?:SentSource[]}){
  if(!references?.length)return null;
  return <div data-testid="shared-parts">
    <h4>{ui('Reference details')}</h4>
    {references.map(r=><div key={r.id+'/'+r.part} className="wr-choice">
      <small>{kindName(r.kind)} · {roleName(r.role)} · {partTitle(r.part)}</small>
      <p className="wa-copy">{r.content}</p>
    </div>)}
  </div>;
}
