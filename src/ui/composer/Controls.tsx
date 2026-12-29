import {ui} from '../../i18n';
import {ToggleSwitch} from '../ToggleSwitch';
import React from 'react';
import { compactParams, resolveModel, type RoutingPolicy } from '../../models/registry';
import {QuickModelPicker} from './QuickModelPicker';
import type {Workflow} from '../../models/workflows';
import type { AIModel } from '../../types';
export function ComposerControls({ part = 'all', showQuickParameters = true, visible = true, model, workflow, values, onChange, onModels, onSelectModel, onMore, policy, onPolicy, provider, onProvider }: {
    part?: 'all'|'model'|'parameters';
    showQuickParameters?: boolean;
    visible?: boolean;
    model: AIModel;
    workflow: Workflow;
    onSelectModel: (model:AIModel,workflow:Workflow)=>boolean;
    values: Record<string, any>;
    onChange: (key: string, value: any) => void;
    onModels: () => void;
    onMore: () => void;
    policy: RoutingPolicy;
    onPolicy: (p: RoutingPolicy) => void;
    provider: string;
    onProvider: (p: string) => void;
}) {
    const registered = resolveModel(model);
    return <div className="flex min-w-0 flex-wrap gap-2 items-center text-xs">
 {part!=='parameters'&&visible&&<QuickModelPicker model={model} workflow={workflow} onSelect={onSelectModel} onBrowse={onModels}/>}
 {part!=='parameters'&&<select aria-label={ui('Provider routing')} value={policy} onChange={e => onPolicy(e.target.value as RoutingPolicy)} className="bg-neutral-950 rounded-lg p-2 border border-neutral-700"><option value="auto">{ui('Provider: Auto')}</option><option value="manual">{ui('Manual provider')}</option><option value="lowest-cost">{ui('Lowest cost')}</option><option value="preferred">{ui('Preferred')}</option><option value="fastest">{ui('Fastest / preferred')}</option></select>}
 {part!=='parameters'&&policy === 'manual' && <select aria-label={ui('Generation provider')} value={provider} onChange={e => onProvider(e.target.value)} className="bg-neutral-950 rounded-lg p-2">{registered.mappings.map(p => <option key={p.provider} value={p.provider}>{p.provider === 'kie' ? 'Kie.ai' : 'Higgsfield'}</option>)}</select>}
 {part!=='model'&&showQuickParameters && compactParams(model).map(p => <label key={p.key} className="flex min-w-0 grow items-center justify-between gap-2 px-2 py-1.5 rounded-lg border border-neutral-700 text-neutral-400">{ui(p.name)}{p.options ? <select aria-label={ui(p.name)} value={values[p.key] ?? p.defaultValue} onChange={e => onChange(p.key, p.options!.find(o => String(o.value) === e.target.value)!.value)} className="bg-neutral-900 text-neutral-100 max-w-28 py-1">{p.options.map(o => <option key={o.value} value={o.value}>{ui(o.label)}</option>)}</select> : p.type === 'boolean' ? <ToggleSwitch label={ui(p.name)} checked={Boolean(values[p.key] ?? p.defaultValue)} onChange={next=>onChange(p.key,next)}/> : <input aria-label={ui(p.name)} type="number" min={p.min} max={p.max} step={p.step} className="w-12 bg-neutral-900 text-neutral-100" value={values[p.key] ?? p.defaultValue} onChange={e => onChange(p.key, e.target.value===''?'':Number(e.target.value))}/>}</label>)}
 {part!=='model'&&model.params?.length ? <button type="button" onClick={onMore} className="p-2 rounded-lg border border-neutral-700">{ui('Advanced parameters')}</button> : null}
 </div>;
}
