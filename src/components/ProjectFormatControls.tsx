import {ui} from '../i18n';
import {useState} from 'react';
import type {ProductionSequence} from '../models/assets';
import {ADVANCED_RATIOS,BASIC_RATIOS,DCI_RASTERS,frameSizeError,parseProjectRatio,projectDimensions,projectFormatError,projectRatioLabel,ratioFromDimensions,type ProjectRatio} from '../models/projectFormat';
import {SEQUENCE_RESOLUTIONS,resolutionOptionLabel} from '../models/clipUpscale';

const field='rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1.5 text-xs text-neutral-100';
export function ProjectFormatControls({sequence,onChange}:{sequence:ProductionSequence;onChange:(q:ProductionSequence)=>void}){
  const [advanced,setAdvanced]=useState(false);
  const [ratioText,setRatioText]=useState('');
  const [width,setWidth]=useState('');
  const [height,setHeight]=useState('');
  const [error,setError]=useState('');
  const size=projectDimensions(sequence);
  const isBasic=(BASIC_RATIOS as readonly string[]).includes(sequence.ratio);
  function apply(next:ProductionSequence){
    const problem=projectFormatError(next);
    setError(problem??'');
    if(!problem){onChange(next);setRatioText('');setWidth('');setHeight('');}
  }
  function applyRatio(ratio:ProjectRatio){apply({...sequence,ratio,frameSize:undefined});}
  function applySize(w:number,h:number){
    const frameSize={width:w,height:h};
    const problem=frameSizeError(frameSize);
    if(problem){setError(problem);return;}
    apply({...sequence,ratio:ratioFromDimensions(w,h),frameSize});
  }
  return <>
    <div className="flex items-end gap-2">
      <label className="min-w-0 flex-1 text-xs text-neutral-300">{ui('Aspect ratio')}
        <select className={field+' mt-1 w-full'} value={sequence.ratio} onChange={e=>applyRatio(e.target.value as ProjectRatio)}>
          {!isBasic&&<option value={sequence.ratio}>{projectRatioLabel(sequence.ratio)}</option>}
          {BASIC_RATIOS.map(value=><option key={value}>{value}</option>)}
        </select>
      </label>
      <button type="button" className={field+' shrink-0 '+(advanced?'border-violet-500 text-violet-200':'')} aria-expanded={advanced} onClick={()=>{setAdvanced(!advanced);setError('');}}>{ui('Advanced')} {advanced?'▴':'▾'}</button>
    </div>
    <label className="text-xs text-neutral-300">{ui('Resolution')}
      <select className={field+' mt-1 w-full'} value={sequence.frameSize?'custom':sequence.resolution} onChange={e=>{
        if(e.target.value==='custom'){setAdvanced(true);return;}
        apply({...sequence,resolution:e.target.value as ProductionSequence['resolution'],frameSize:undefined});
      }}>
        {SEQUENCE_RESOLUTIONS.map(value=><option key={value} value={value}>{resolutionOptionLabel(value)}</option>)}
        <option value="custom">{ui('Custom pixels')}</option>
      </select>
    </label>
    <div className="font-mono text-[11px] text-neutral-300">{size.width} × {size.height} px</div>
    {advanced&&<div className="grid gap-2.5 rounded-lg border border-neutral-700 p-2">
      <label className="text-xs text-neutral-300">{ui('Format presets')}
        <select className={field+' mt-1 w-full'} value="" onChange={e=>{
          if(e.target.value.startsWith('dci:')){const p=DCI_RASTERS[Number(e.target.value.slice(4))];if(p)applySize(p.width,p.height);}
          else if(e.target.value)applyRatio(e.target.value as ProjectRatio);
        }}>
          <option value="">{ui('Choose a format…')}</option>
          {['Cinema','Portrait / social','Event panorama'].map(group=><optgroup key={group} label={ui(group)}>
            {ADVANCED_RATIOS.filter(p=>p.group===group).map(p=><option key={p.ratio} value={p.ratio}>{ui(p.label)}</option>)}
          </optgroup>)}
          <optgroup label={ui('DCI raster (not DCP)')}>{DCI_RASTERS.map((p,i)=><option key={p.label} value={'dci:'+i}>{p.label} · {p.width} × {p.height}</option>)}</optgroup>
        </select>
      </label>
      <label className="text-xs text-neutral-300">{ui('Custom ratio')}
        <div className="mt-1 flex gap-1">
          <input aria-label={ui('Custom ratio')} className={field+' min-w-0 flex-1'} value={ratioText} placeholder={projectRatioLabel(sequence.ratio)} onChange={e=>setRatioText(e.target.value)}/>
          <button type="button" className={field} onClick={()=>{const ratio=parseProjectRatio(ratioText);if(!ratio)setError(ui('Enter a ratio such as 2.39:1 or 32:9.'));else applyRatio(ratio);}}>{ui('Apply')}</button>
        </div>
      </label>
      <div className="grid gap-1 text-xs text-neutral-300">
        <span>{ui('Exact frame size (pixels)')}</span>
        <div className="flex items-center gap-1">
          <input aria-label={ui('Frame width')} type="number" min={64} max={16384} step={2} className={field+' w-0 flex-1'} placeholder={String(size.width)} value={width} onChange={e=>setWidth(e.target.value)}/>
          <span>×</span>
          <input aria-label={ui('Frame height')} type="number" min={64} max={16384} step={2} className={field+' w-0 flex-1'} placeholder={String(size.height)} value={height} onChange={e=>setHeight(e.target.value)}/>
          <button type="button" className={field} onClick={()=>applySize(width===''?size.width:Number(width),height===''?size.height:Number(height))}>{ui('Apply')}</button>
        </div>
      </div>
      <p className="text-[10px] leading-4 text-neutral-400">{ui('Exact size sets the project ratio. Selecting another ratio or resolution uses a standard short-edge resolution. AI generation uses the model\'s supported sizes.')}</p>
    </div>}
    {error&&<p role="alert" className="text-xs text-amber-300">{ui(error)} {ui('Choose a smaller resolution or exact size if needed.')}</p>}
  </>;
}
