import {isDec28Transcription} from '../src/models/dec28';
import {isSeed3d} from '../src/models/dec17';
import {veoTierIsRetired} from '../src/models/december';
import { prepareKieInput } from './kie-input';
import { MODEL_REGISTRY, estimateCost, type Mapping } from '../src/models/registry';
import { mediaUrls, ProviderError, responseJson, type Job, type ProviderAdapter } from './types';
const legacyVeo = (mapping?: Mapping) => mapping?.apiVersion !== 'market' && (mapping?.modelId === 'veo-3.1' || mapping?.modelId.startsWith('veo/'));
export function kieAdapter(key: () => string) {
    const request = async (endpoint: string, body?: any) => {
        if (!key()) throw new ProviderError('Configure Kie credentials in Settings.', 401);
        const data = await responseJson(await fetch(`https://api.kie.ai/api/v1/${endpoint}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) }));
        // Kie documents 422 for an already-running or already-generated 4K retrieval.
        const existing4k = body?.model === 'veo/get-4k-video' && data.code === 422 && data.data?.taskId &&
            (/4k is processing/i.test(data.msg || '') || mediaUrls(data.data.resultUrls).length > 0);
        if (!existing4k && data.code !== undefined && data.code !== 200) {
            const detail=isSeed3d(String(body?.model||''))?('Kie rejected Seed3D (code '+(Number.isInteger(data.code)?data.code:'unknown')+'). '+String(data.msg||'Check front image, format, credentials and available credits.').replace(/https?:\/\/\S+/g,'[URL]').slice(0,220)):body?.model?.startsWith('happywan/') && /invalid output format/i.test(String(data.msg || ''))
                ? 'Kie rejected HappyWan output format. Try MP4 (provider default); MOV may be unavailable for this request.'
                : /^wan\/3-0-video(?:-prime)?$/.test(String(body?.model || ''))
                    ? 'Kie rejected Wan 3.0 (code '+(Number.isInteger(data.code)?data.code:'unknown')+'). '+(
                        /resolution/i.test(String(data.msg||''))?'Check output resolution (480P / 720P / 1080P).':
                        /(?:first.frame|last.frame|reference|image|url)/i.test(String(data.msg||''))?'Check frame/reference compatibility, public image URL and image format/size.':
                        /duration/i.test(String(data.msg||''))?'Check video duration.':
                        data.code===402?'Check available credits.':data.code===401?'Check API credentials.':'Check model access and provider history.')
                    : 'Kie rejected the request. Check model inputs, credits and account access.';
            throw new ProviderError(detail, 400);
        }
        return data;
    };
    const adapter: ProviderAdapter = {
        id: 'kie', catalog: () => MODEL_REGISTRY.filter(m => m.mappings.some(p => p.provider === 'kie')),
        estimate: (m, p, t, d) => estimateCost(m, 'kie', p, t, d),
        prepare: prepareKieInput,
        normalize: (payload, mapping) => {
            const data = payload.data || payload;
            const state = legacyVeo(mapping) ? data.successFlag : data.state;
            const status = ['success', 'completed', 'succeeded', 1].includes(state) ? 'completed' : ['fail', 'failed', 'error', 2, 3].includes(state) ? 'failed' : state === 'waiting' || state === 'queued' ? 'queued' : 'running';
            const result = data.resultJson || data.resultUrls || data.response;
            let outputs = mediaUrls(result);
            // ABC and transcript JSON are structured text results, not playable media.
            if(mapping&&isDec28Transcription(mapping.modelId))outputs=[];
            let lastFrameUrl:string|undefined;
            if(mapping?.modelId==='ai-music-api/speech'){
                const raw=data.response ?? result;let detail=raw;if(typeof raw==='string'){try{detail=JSON.parse(raw);}catch{detail=null;}}
                const tracks=detail?.data??detail?.response?.data;
                if(Array.isArray(tracks))outputs=[...new Set<string>(tracks.map(t=>t?.audio_url||t?.stream_audio_url).filter(v=>typeof v==='string'&&/^https?:\/\//i.test(v)))];
            }
            if(mapping?.modelId.startsWith('happywan/')){let detail=result;if(typeof detail==='string'){try{detail=JSON.parse(detail);}catch{detail=null;}}const value=detail?.lastFrameUrl;if(typeof value==='string'&&/^https?:\/\//i.test(value))lastFrameUrl=value;}
            if (mapping?.apiVersion === 'market' && mapping.modelId === 'veo/get-4k-video') {
                let detail = result;
                if (typeof detail === 'string') {try {detail = JSON.parse(detail);} catch {detail = null;}}
                outputs = mediaUrls(Array.isArray(detail) ? detail : detail?.data?.result_urls || detail?.resultUrls || detail?.result_urls);
            }
            if(mapping&&isDec28Transcription(mapping.modelId)&&status==='completed'){
                let parsed:any=result;try{if(typeof result==='string')parsed=JSON.parse(result);}catch{parsed=null;}
                const value=parsed?.resultObject?.[mapping.modelId.startsWith('ace-')?'abc':'text'];
                if(typeof value!=='string'||mapping.modelId.startsWith('ace-')&&!value.trim())return {taskId:data.taskId||'',status:'running',outputs:[],error:'Awaiting the structured transcription result.'};
            }
            const credits = data.creditsConsumed;
            let stemKinds:string[]|undefined;
            if(mapping?.modelId==='bytedance/seed-audio-1-5-audio-separation'){
                try {
                    const object=typeof result==='string'?JSON.parse(result):result;
                    const kinds=object?.resultObject?.layers_data;
                    if(Array.isArray(kinds)&&kinds.length===outputs.length&&kinds.every(k=>['speaker','sfx','bgm'].includes(k)))stemKinds=kinds;
                } catch { /* Unlabelled stems stay available for manual routing. */ }
            }
            return { taskId: data.taskId || '', status, outputs, ...(stemKinds?{stemKinds}:{}), ...(lastFrameUrl?{lastFrameUrl}:{}), text: typeof result === 'string' ? result : JSON.stringify(result), error: status === 'failed' ? (data.failMsg || 'Kie generation failed') : undefined,
                ...(status === 'completed' && typeof credits === 'number' && Number.isFinite(credits) && credits >= 0 ? {finalCost:{credits,usd:credits*0.005,kind:'final' as const,source:'Kie recordInfo creditsConsumed'}} : {}) };
        },
        submit: async (mapping, input) => {
            const localId = mapping.modelId === 'veo-3-1' ? 'veo-3.1' : mapping.modelId;
            if (veoTierIsRetired(localId,input.model))
                throw new ProviderError('This Veo tier was retired. Select Lite explicitly before submitting.',400);
            const legacy = legacyVeo(mapping);
            const {callBackUrl, ...settings} = input;
            if(/^wan\/3-0-video(?:-prime)?$/.test(mapping.modelId)){
                const mediaKeys=['first_frame_url','last_frame_url','reference_image_urls','reference_video_urls','reference_audio_urls','reference_file_urls','reference_link_urls'];
                for(const key of mediaKeys)if(settings[key]!==undefined){
                    const urls=Array.isArray(settings[key])?settings[key]:[settings[key]];
                    if(urls.some(v=>typeof v!=='string'||!/^https?:\/\//i.test(v)))throw new ProviderError('Wan 3.0 media must be uploaded before submitting.',400);
                }
            }
            const endpoint = legacy ? `veo/${mapping.modelId.startsWith('veo/') ? mapping.modelId.slice(4) : 'generate'}` : 'jobs/createTask';
            const data = await request(endpoint, legacy ? input : { model: mapping.modelId, input: settings, ...(callBackUrl ? {callBackUrl} : {}) });
            // Some upgrade calls return the completed URL immediately instead of another task.
            const outputs = mediaUrls(data.data?.resultUrl || data.data?.resultUrls);
            if (outputs.length && (!data.data?.taskId || mapping.modelId === 'veo/get-4k-video')) {
                const credits = data.data?.creditsConsumed;
                return {taskId:data.data?.taskId || input.taskId || input.task_id || '',status:'completed',outputs,
                    ...(typeof credits === 'number' && Number.isFinite(credits) && credits >= 0
                        ? {finalCost:{credits,usd:credits*0.005,kind:'final' as const,source:'Kie submit creditsConsumed'}} : {})};
            }
            if (!data.data?.taskId) throw new ProviderError('Kie returned no task ID. Check provider history before retrying.');
            return { taskId: data.data.taskId, status: 'queued', outputs: [] };
        },
        poll: async (job, mapping) => {
            const payload = await request(`${legacyVeo(mapping) ? 'veo/record-info' : 'jobs/recordInfo'}?taskId=${encodeURIComponent(job.taskId)}`);
            const result = adapter.normalize(payload, mapping);
            if(isSeed3d(mapping.modelId)&&result.status==='completed'&&!result.outputs.length){
                result.status='running';result.error='Kie reports success but has not returned a ZIP URL. Checking task details again.';
            }
            if (mapping.apiVersion === 'market' && mapping.modelId === 'veo-3-1' && result.status === 'completed') {
                let data = payload.data?.resultJson || payload.data?.response;
                if (typeof data === 'string') {try {data = JSON.parse(data);} catch {data = null;}}
                const resolution = (job as Job).settings?.resolution;
                if (data?.data && (resolution === '4k' || resolution === '1080p')) {
                    result.outputs = mediaUrls(data.data.result_urls);
                    if (!result.outputs.length) result.status = 'running'; // origin_urls is only the 720p preview.
                }
            }
            return result;
        },
        health: async () => { await request('chat/credit'); return { state: 'connected', message: 'Kie credentials verified' }; },
    };
    return { ...adapter, liveCatalog: async () => {
        const payload = await request('models');
        if (!Array.isArray(payload.data?.models) || !payload.data.models.length)
            throw new ProviderError('Kie did not return a usable model catalog.',502);
        return payload.data.models as unknown[];
    }};
}
