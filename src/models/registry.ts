import {performanceDocs} from './performanceVideo';
import {museVideoId} from './museVideo';
import {dec28Sources,isDec28Model,isDec28Tts} from './dec28';
import {dec17Sources,isKling45,isSeed3d} from './dec17';
import {decemberSources,veoTierIsRetired} from './december';
import { SUPPORTED_MODELS as KIE_MODELS, estimateModelCredits, type AIModel, type ModelParamConfig } from '../types';
export type ProviderId = 'kie' | 'higgsfield';
export type RoutingPolicy = 'auto' | 'manual' | 'lowest-cost' | 'preferred' | 'fastest';
export interface Cost {
    usd: number | null;
    credits?: number;
    unitCredits?: number;
    unknownReason?: 'output-count' | 'source-metadata' | 'variable' | 'unverified';
    kind: 'estimate' | 'final';
    source: string;
}
export interface Mapping {
    provider: ProviderId;
    modelId: string;
    apiVersion?: 'market';
    source?: string;
    verifiedAt?: string;
    parameters?: ModelParamConfig[];
}
export interface RegistryModel extends AIModel {
    logicalId: string;
    mappings: Mapping[];
    unavailableReason?: string;
}
const select = (key: string, name: string, values: (string | number)[], defaultValue = values[0]): ModelParamConfig => ({ key, name, type: 'select', options: values.map(value => ({ label: String(value), value })), defaultValue });
const soulParams: ModelParamConfig[] = [
    select('aspect_ratio', 'Ratio', ['9:16', '16:9', '4:3', '3:4', '1:1', '2:3', '3:2'], '4:3'),
    select('resolution', 'Resolution', ['720p', '1080p']), select('batch_size', 'Count', [1, 4]),
    { key: 'seed', name: 'Seed', type: 'number', min: 1, max: 1000000, step: 1, defaultValue: '' },
    { key: 'style_id', name: 'Style ID', type: 'text', defaultValue: '' },
    { key: 'enhance_prompt', name: 'Enhance prompt', type: 'boolean', defaultValue: true },
];
const hfSource = (id: string) => `https://open.higgsfield.ai/models/${id}/api-reference`;
// Keep local IDs stable for saved projects; only the provider's wire IDs change.
const kieIds: Record<string, string> = {
    'veo-3.1': 'veo-3-1',
    'kling/2-6-text-to-video': 'kling-2.6/text-to-video',
    'kling/2-6-image-to-video': 'kling-2.6/image-to-video',
    'kling/2-5-turbo-text-to-video-pro': 'kling/v2-5-turbo-text-to-video-pro',
    'kling/2-5-turbo-image-to-video-pro': 'kling/v2-5-turbo-image-to-video-pro',
    'kling/2-1-master-text-to-video': 'kling/v2-1-master-text-to-video',
    'kling/2-1-master-image-to-video': 'kling/v2-1-master-image-to-video',
    'kling/2-1-pro': 'kling/v2-1-pro',
    'kling/2-1-standard': 'kling/v2-1-standard',
    'grok-imagine/video-upscale': 'grok-imagine/upscale',
    'grok-imagine/video-extend': 'grok-imagine/extend',
    'hailuo/2-3-pro-image-to-video': 'hailuo/2-3-image-to-video-pro',
    'hailuo/2-3-standard-image-to-video': 'hailuo/2-3-image-to-video-standard',
    'wan/2-7-video-edit': 'wan/2-7-videoedit',
    'volcengine-video-to-video-lip-sync': 'volcengine/video-to-video-lip-sync',
};
export const MODEL_REGISTRY: RegistryModel[] = KIE_MODELS.map(model => {
    const logicalId = `${[model.name, model.modeName].filter(Boolean).join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-')}:${model.category}`;
    const apiId = model.id === 'grok-imagine-image-2-0' ? `grok-imagine-image-2-0/${model.category === 'text-to-image' ? 'text-to-image' : 'image-edit'}` : kieIds[model.id] || model.id;
    const reviewedPath = model.familyId === 'magi-2' || apiId === 'muse/image-2-0'
        ? 'market/'+apiId
        : model.familyId === 'kling-4.5-preview' ? 'market/kling/v4-5-preview-'+apiId.split('/')[1] : undefined;
    const document = reviewedPath || performanceDocs[apiId] || dec28Sources[apiId] || decemberSources[apiId];
    const mappings: Mapping[] = [{ provider: 'kie', modelId: apiId, apiVersion: 'market',
        ...(document ? {source:'https://docs.kie.ai/'+document,verifiedAt:reviewedPath||apiId===museVideoId?'2027-01-02':performanceDocs[apiId]?'2027-01-01':dec28Sources[apiId]?'2026-12-28':(apiId.startsWith('pixverse-v7/')||apiId==='happywan/video-prime'||dec17Sources[apiId])?'2026-12-17':'2026-12-11'} : {}) }];
    if (model.id === 'kling/2-5-turbo-image-to-video-pro')
        mappings.push({ provider: 'higgsfield', modelId: 'kling-video/v2.5-turbo/pro/image-to-video', source: hfSource('kling-video/v2.5-turbo/pro/image-to-video'), verifiedAt: '2026-09-21', parameters: [select('duration', 'Duration', [5, 10]), { key: 'cfg_scale', name: 'CFG', type: 'slider', min: 0, max: 1, step: 0.01, defaultValue: 0.5 }, { key: 'negative_prompt', name: 'Negative prompt', type: 'text', defaultValue: '' }] });
    const unavailableReason = ['kling/2-1-pro', 'kling/2-1-standard'].includes(model.id) && model.category === 'text-to-video'
        ? 'Kie documents this endpoint as image-to-video only. Choose Kling 2.1 Master for text-to-video.' : undefined;
    return { ...model, logicalId, mappings, unavailableReason };
});
MODEL_REGISTRY.push(...(['standard', 'v2/standard'] as const).map((variant): RegistryModel => {
    const id = `higgsfield-ai/soul/${variant}`;
    return { id, logicalId: variant === 'standard' ? 'soul-standard:text-to-image' : 'soul-2:text-to-image', name: variant === 'standard' ? 'Soul Standard' : 'Soul 2', provider: 'Higgsfield', familyId: 'soul', familyName: 'Soul', category: 'text-to-image', params: variant === 'standard' ? [...soulParams, { key: 'style_strength', name: 'Style strength', type: 'slider', min: 0, max: 1, step: 0.01, defaultValue: 1 }] : soulParams, mappings: [{ provider: 'higgsfield', modelId: id, source: hfSource(id), verifiedAt: '2026-09-21' }] };
}));
MODEL_REGISTRY.push({ id: 'soul-cinema-unverified', logicalId: 'soul-cinema:text-to-image', name: 'Soul Cinema', provider: 'Higgsfield', familyId: 'soul', familyName: 'Soul', category: 'text-to-image', mappings: [], unavailableReason: 'Awaiting verified model-specific API schema. No endpoint is assumed.' });
export const findModel = (logicalId: string) => MODEL_REGISTRY.find(m => m.logicalId === logicalId);
export const resolveModel = (model: AIModel) => MODEL_REGISTRY.find(m => m.id === model.id && m.category === model.category)!;
export const defaultsFor = (model: AIModel) => Object.fromEntries((model.params || []).map(p => [p.key, p.defaultValue]));
export const compactParams = (model: AIModel) => (model.params || []).filter(p => /^(aspect_ratio|resolution|quality|duration|sound|audio|generate_audio|enable_audio|num_images|num_outputs|batch_size)$/.test(p.key) || model.id.startsWith('happywan/') && ['output_format','dynamic_range'].includes(p.key) || isSeed3d(model.id) && ['geometry_quality','texture','texture_resolution','file_format','preserve_uv'].includes(p.key));
export function parametersFor(model: AIModel, provider?: ProviderId): ModelParamConfig[] {
    const registered = resolveModel(model);
    if (!registered)
        return model.params || [];
    if (provider)
        return registered.mappings.find(m => m.provider === provider)?.parameters || registered.params || [];
    return (registered.params || []).filter(p => registered.mappings.every(m => !m.parameters || m.parameters.some(other => other.key === p.key)));
}
export function capabilitiesFor(model: AIModel) {
    const parameters = model.params || [];
    const matching = (pattern: RegExp) => parameters.filter(p => pattern.test(p.key));
    return {
        modality: model.musicWorkflow?'music':model.category.includes('video') ? 'video' : model.category === 'text-to-audio' ? 'audio' : model.category === 'text-to-text' ? 'text' : model.category==='image-to-3d'?'3d':'image',
        workflow: model.category, inputs: ['text', ...(model.supportsImageUpload ? ['image'] : []), ...(model.supportsVideoUpload ? ['video'] : [])],
        parameters, imageInputKey: model.imageInputKey, videoInputKey: model.videoInputKey,
        referenceImages: matching(/reference.*image|image.*reference/), firstFrame: matching(/first_frame|start_frame/), lastFrame: matching(/last_frame|end_frame|tail_image/),
        aspectRatios: matching(/aspect_ratio|^ratio$/), resolutions: matching(/resolution|quality/), duration: matching(/duration|length/),
        audio: matching(/audio|sound/), seed: matching(/seed/), cfg: matching(/cfg|guidance/), negativePrompt: matching(/negative_prompt/),
        motion: matching(/motion/), camera: matching(/camera/), outputCount: matching(/num_images|num_outputs|batch_size/),
    };
}
export function estimateCost(model: RegistryModel, provider: ProviderId, params: Record<string, any>, sourceType?: 'image' | 'video', sourceDuration?: number): Cost {
    if (provider === 'kie') {
        const input = {...defaultsFor(model),...params};
        if(isKling45(model.id)&&params.duration===undefined)delete input.duration;
        if((isKling45(model.id)||model.id==='kling-4.5-preview/reference-to-video')&&params.draft===true&&!params.resolution)input.resolution='480p';
        if(model.id==='happywan/video-prime'){if(params.duration===undefined)input.duration=-1;if(params.resolution===undefined)input.resolution='1080P';}
        if(model.id.startsWith('pixverse-v7/')){if(params.duration===undefined)input.duration=10;if(params.quality===undefined)input.quality='1080p';}
        const estimator = model.creditEstimator;
        const credits = estimateModelCredits(model,input,sourceType,sourceDuration);
        const unitCredits = estimator?.outputImageUnitByResolution?.[input.resolution];
        const source = estimator?.label || 'Kie public pricing at $0.005 per credit';
        if (credits != null) return {usd:credits*0.005,credits,kind:'estimate',source};
        if (unitCredits != null) return {usd:null,unitCredits,unknownReason:'output-count',kind:'estimate',
            source:`${unitCredits} credits per output image. Total depends on the returned image count.`};
        if (isDec28Model(model.id)&&model.id.startsWith('flux-3/')&&(input.width||input.height))return {usd:null,unknownReason:'variable',kind:'estimate',source:'Custom dimensions override priced resolution; provider billing is not documented for custom sizes.'};
        if (isDec28Model(model.id)&&model.id==='ideogram/v4-6-dev-edit'&&input.image_size==='auto')return {usd:null,unknownReason:'source-metadata',kind:'estimate',source:'Auto edit requires source image dimensions.'};
        if (isDec28Tts(model.id)||model.id==='kling-4.5-preview/reference-to-video') return {usd:null,unknownReason:'variable',kind:'estimate',source};
        if (isKling45(model.id) && (input.duration==null||input.duration==='') || Number(input.duration) === -1 || /flare|sunburst|gemini-3-8-flash-tts/.test(model.id))
            return {usd:null,unknownReason:'variable',kind:'estimate',source:'Provider billing depends on generated duration or usage.'};
        if (estimator?.sourceAudioDurationOnly || estimator?.sourceVideoDurationOnly || estimator?.billsSourceVideoDuration ||
            model.id === 'kie/image-upscale' || model.id === 'google/gemini-omni-flash-1-2-extend' || model.id.includes('omni'))
            return {usd:null,unknownReason:'source-metadata',kind:'estimate',source:'Source duration, resolution, or dimensions are required to estimate the price.'};
        return {usd:null,unknownReason:'unverified',kind:'estimate',source:'Pricing for these settings is unverified.'};
    }
    if (model.logicalId === 'soul-2:text-to-image')
        return { usd: (params.resolution === '1080p' ? 0.0057 : 0.0032) * Number(params.batch_size || 1), kind: 'estimate', source: 'Higgsfield Soul 2 public pricing, 2026-09-21' };
    if (model.logicalId === 'soul-standard:text-to-image')
        return { usd: null, kind: 'estimate', source: 'Public Soul Standard pricing conflicts; verify in console' };
    return { usd: 0.07 * Number(params.duration || 5), kind: 'estimate', source: 'Higgsfield Kling 2.5 Pro public pricing, 2026-09-21' };
}
export function validateParameters(model: RegistryModel, input: Record<string, any>) {
    if (input && veoTierIsRetired(model.id, input.model))
        throw new Error('This Veo tier was retired. Select Lite explicitly before submitting.');
    if (!input || typeof input !== 'object' || Array.isArray(input))
        throw new Error('Settings must be an object');
    for (const p of model.params || []) {
        const value = input[p.key];
        if (value == null || value === '')
            continue;
        if (p.options) {
            const values = p.multiple ? value : [value];
            if (!Array.isArray(values) || p.maxItems != null && values.length > p.maxItems || values.some(v => !p.options!.some(o => String(o.value) === String(v))))
                throw new Error(`Invalid ${p.name}`);
        }
        if (model.id.endsWith('/segment-edit') && p.key==='mask_indexs' && Array.isArray(value)) {
            if (!value.length||value.some(v=>!Number.isInteger(v)||v<0||v>65535)) throw new Error('Invalid segment indexes');
            continue;
        }
        if (['number', 'slider'].includes(p.type) && (!Number.isFinite(Number(value)) || (p.min != null && Number(value) < p.min) || (p.max != null && Number(value) > p.max)))
            throw new Error(`Invalid ${p.name}`);
        if (p.type === 'boolean' && typeof value !== 'boolean')
            throw new Error(`Invalid ${p.name}`);
    }
}
