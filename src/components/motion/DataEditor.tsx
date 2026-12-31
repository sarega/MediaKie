import React,{useEffect,useState} from 'react';
import {ArrowUp,Image as Photo,Plus,Trash2} from 'lucide-react';
import {ui} from '../../i18n';
import type {ProductionAsset} from '../../models/assets';
import type {MotionCue} from '../../models/motion';
import {isData,MAX_ROWS,parseMotionRows,type MotionData,type MotionRow} from '../../models/motionData';
import {motionPhoto,swatches} from './chartLayout';

export function DataEditor({cue,photos,patch}:{
  key?:string;cue:MotionCue;photos:ProductionAsset[];patch:(value:Partial<MotionCue>)=>void;
}){
  const [error,setError]=useState('');
  const [colors,palette]=useState<string[]>([]);
  const asset=photos.find(a=>a.id===cue.image?.assetId);
  useEffect(()=>{
    let live=true;
    palette([]);
    if(asset)motionPhoto(asset).then(p=>{if(live)palette(swatches(p));},()=>{if(live)setError('Check Motion reference media.');});
    return ()=>{live=false;};
  },[asset?.url]);
  const {data,kind}=cue;
  if(!isData(kind)||!data)return null;
  const {rows}=data;
  const bars=kind==='bars';
  function change(part:Partial<MotionData>){
    setError('');patch({data:{...data,...part}});
  }
  function update(index:number,part:Partial<MotionRow>){
    change({rows:rows.map((r,i)=>i===index?{...r,...part}:r)});
  }
  function up(i:number){
    const order=[...rows];
    [order[i-1],order[i]]=[order[i],order[i-1]];
    change({rows:order});
  }
  return <div className="mt-stack mt-data" data-testid="motion-data">
    {rows.map((r,i)=><div key={i} className="mt-row">
      <input aria-label={ui('Row {0}',i+1)} data-row-label={i} value={r.label} maxLength={48}
        title={ui('Paste rows from a spreadsheet')} placeholder={ui('Label')}
        onPaste={e=>{
          const value=e.clipboardData.getData('text/plain');
          if(!/[\n\t]/.test(value))return;
          e.preventDefault();
          try{change(parseMotionRows(value,kind,data));}catch(err){setError(err.message);}
        }}
        onChange={e=>update(i,{label:e.target.value})}/>
      {bars&&<input type="number" step="any" className="mt-cell" aria-label={ui('Value {0}',i+1)} data-row-value={i}
        value={r.value??''} onChange={e=>update(i,{value:e.target.value===''?null:e.target.valueAsNumber})}/>}
      <button type="button" title={ui('Move up')} aria-label={ui('Move row {0} up',i+1)}
        disabled={!i} onClick={()=>up(i)}><ArrowUp/></button>
      <button type="button" title={ui('Remove row')} aria-label={ui('Remove row {0}',i+1)}
        disabled={rows.length<=2} onClick={()=>change({rows:rows.filter((_,j)=>j!==i)})}><Trash2/></button>
    </div>)}
    <div className="mt-row">
      <button type="button" disabled={rows.length>=MAX_ROWS} onClick={()=>change({rows:[...rows,{label:'',value:null}]})}>
        <Plus/>{ui('Row')}</button>
      {bars&&<input aria-label={ui('Unit')} maxLength={12} value={data.unit} placeholder={ui('Unit')}
        onChange={e=>change({unit:e.target.value})}/>}
    </div>
    <input aria-label={ui('Data source')} maxLength={80} value={data.source}
      placeholder={ui('Data source')} onChange={e=>change({source:e.target.value})}/>
    {(photos.length>0||cue.image)&&<div className="mt-row">
      {asset?<img className="mt-photo" alt="" src={asset.url}/>:<Photo/>}
      <select value={cue.image?.assetId??''} aria-label={ui('Chart image')} onChange={e=>{
        const image=photos.find(a=>a.id===e.target.value);
        setError('');
        patch({image:image?{assetId:image.id,name:image.name.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,200)||ui('Image')}:undefined});
      }}>
        <option value="">{ui('No image')}</option>
        {photos.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </div>}
    {colors.length>0&&<div className="mt-row mt-swatches">
      {colors.map(color=><button type="button" key={color} title={color} aria-label={ui('Use color {0}',color)}
        style={{backgroundColor:color}} aria-pressed={color===cue.color} onClick={()=>patch({color})}/>)}
    </div>}
    {error&&<span role="alert">{ui(error)}</span>}
  </div>;
}
