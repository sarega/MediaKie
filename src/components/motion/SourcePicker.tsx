import React,{useState} from 'react';
import {FolderOpen} from 'lucide-react';
import {ui} from '../../i18n';
import type {MotionRevision} from '../../models/motionDocument';

export function SourcePicker({versions,disabled,open}:{
  versions:MotionRevision[];disabled:boolean;open:(item:MotionRevision)=>void;
}){
  const [selected,select]=useState('');
  const options=versions.slice().reverse();
  const key=(item:MotionRevision)=>item.id+'@'+item.revision;
  const item=options.find(v=>key(v)===selected)??options[0];
  return <div className="ex-source-picker">
    <label>{ui('Saved Motion sources')}
      <select data-testid="ex-sources" disabled={disabled} value={key(item)} onChange={e=>select(e.target.value)}>
        {options.map(v=><option key={key(v)} value={key(v)}>
          {v.document.name} · v{v.revision} · {new Date(v.savedAt).toLocaleString()}
        </option>)}
      </select>
    </label>
    <button type="button" data-testid="ex-open-source" disabled={disabled} onClick={()=>open(item)}>
      <FolderOpen/>{ui('Open source')}
    </button>
  </div>;
}
