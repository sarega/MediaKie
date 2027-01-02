import {isPerformanceSource,isWanAnimate,validatePerformanceSource} from '../src/models/performanceVideo';
import {prepareDec28} from '../src/models/dec28';
import {prepareDec17} from './kie-dec17';
import {decemberModels, veoTierIsRetired} from '../src/models/december';
import {validateDec24Input} from '../src/models/dec24';
import {museVideoId,prepareMuseVideo} from '../src/models/museVideo';
import {normalizeHappyWanInput} from '../src/models/happywan';
import type { AIModel } from '../src/types';
const assignModelImageInput = (inputPayload: Record<string, any>, model: AIModel, imageUrl: string) => {
    if (!model.imageInputKey)
        return false;
    if (model.imageInputMode === 'single') {
        inputPayload[model.imageInputKey] = imageUrl;
    }
    else {
        const existing = inputPayload[model.imageInputKey];
        const existingUrls = Array.isArray(existing) ? existing : existing ? [existing] : [];
        const primaryFirst = /^(nano-banana-(3|2-1)$|minimax-h3\/image-edit$)/.test(model.id);
        inputPayload[model.imageInputKey] = primaryFirst ? [imageUrl, ...existingUrls] : [...existingUrls, imageUrl];
    }
    return true;
};
const assignModelVideoInput = (inputPayload: Record<string, any>, model: AIModel, videoUrl: string) => {
    if (!model.videoInputKey)
        return false;
    if (model.videoInputMode === 'array') {
        const existing = inputPayload[model.videoInputKey];
        const existingUrls = Array.isArray(existing) ? existing : existing ? [existing] : [];
        inputPayload[model.videoInputKey] = [...existingUrls, videoUrl];
    }
    else {
        inputPayload[model.videoInputKey] = videoUrl;
    }
    return true;
};
const isGeminiOmniVideoModel = (model: AIModel) => model.id === 'gemini-omni-video' || ['google-gemini-omni-flash-1-1','google-gemini-omni-flash-1-2'].includes(model.familyId || '');
const normalizeVeoPayload = (input: Record<string, any>, category: AIModel['category']) => {
    input.model = input.model || 'veo3_lite';
    if (input.model !== 'veo3_lite') throw new Error('Select the supported Veo Lite tier.');
    input.generation_type = input.generation_type || input.generationType || 'TEXT_2_VIDEO';
    const images = (input.generation_type === 'REFERENCE_2_VIDEO' ? [input.veo_reference_image_urls] : [input.veo_start_frame_url, input.veo_end_frame_url]).flatMap(v => Array.isArray(v) ? v : [v]).filter(Boolean);
    input.image_urls = images.length ? images : input.image_urls || input.imageUrls || [];
    if (!Array.isArray(input.image_urls) || input.image_urls.some((url: unknown) => typeof url !== 'string' || !url.trim())) throw new Error('Veo image URLs must be a list of non-empty URLs');
    if (category === 'image-to-video' && input.image_urls.length && input.generation_type === 'TEXT_2_VIDEO') input.generation_type = 'FIRST_AND_LAST_FRAMES_2_VIDEO';
    input.aspect_ratio = input.aspect_ratio || input.aspectRatio || '16:9';
    if (input.aspect_ratio === 'auto') input.aspect_ratio = 'Auto';
    input.enable_fallback = input.enable_fallback ?? input.enableFallback ?? false;
    input.enable_translation = input.enable_translation ?? input.enableTranslation ?? true;
    input.duration = Number(input.duration ?? 8);
    if (![4,6,8].includes(input.duration)) throw new Error('Veo duration must be 4, 6 or 8 seconds');
    if (input.generation_type === 'REFERENCE_2_VIDEO') {
        if (input.duration !== 8) throw new Error('Veo reference mode requires 8 seconds');
        if (!input.image_urls.length || input.image_urls.length > 3) throw new Error('Veo reference mode requires 1–3 images');
    } else if (input.generation_type === 'FIRST_AND_LAST_FRAMES_2_VIDEO' && (!input.image_urls.length || input.image_urls.length > 2)) {
        throw new Error('Veo first/last frame mode requires 1–2 images');
    }
    if (input.generation_type === 'TEXT_2_VIDEO') delete input.image_urls;
    for (const key of ['imageUrls','generationType','aspectRatio','enableFallback','enableTranslation','seeds','veo_start_frame_url','veo_end_frame_url','veo_reference_image_urls']) delete input[key];
};
export function prepareKieInput(selectedModel: AIModel, settings: Record<string, any>) {
    if(selectedModel.id===museVideoId)return prepareMuseVideo(settings);
    if (veoTierIsRetired(selectedModel.id, settings.model)) throw new Error('This Veo tier was retired. Select Lite explicitly before submitting.');
    const dec28=prepareDec28(selectedModel,settings);
    if(dec28)return dec28;
    const reviewed=prepareDec17(selectedModel,settings);
    if(reviewed)return reviewed;
    const inputPayload = structuredClone(settings);
    delete inputPayload.__sourceDuration;
    delete inputPayload.__sourceAudioDuration;
    delete inputPayload.__sourceVideoMetadata;
    delete inputPayload.__inheritedResolution;
    delete inputPayload.__draftPricing;
    const sourceAudioDuration = Number(settings.__sourceAudioDuration);
    const isDecemberModel = decemberModels.some(model => model.id === selectedModel.id && model.category === selectedModel.category);
    if (isDecemberModel) {
        const allowed = new Set(['prompt','callBackUrl','__sourceImage','__sourceVideo','__sourceWidth','__sourceHeight',
            ...(selectedModel.params || []).map(param => param.key),
            ...(selectedModel.imageInputKey ? [selectedModel.imageInputKey] : [])]);
        const unsupported = Object.keys(inputPayload).find(key => !allowed.has(key));
        if (unsupported) throw new Error(`Unsupported parameter: ${unsupported}`);
    }
    const finalImageStr = inputPayload.__sourceImage || '';
    const finalVideoStr = inputPayload.__sourceVideo || '';
    delete inputPayload.__sourceImage;
    delete inputPayload.__sourceVideo;
    delete inputPayload.__sourceWidth;
    delete inputPayload.__sourceHeight;
    if (selectedModel.id === 'google/gemini-3-8-flash-tts') {
        const text = String(inputPayload.prompt || '').trim();
        if (!text)
            throw new Error('Enter the text you want the voice to speak.');
        inputPayload.speakers = [{ speaker_id: 'Speaker 1', voice_name: inputPayload.voice_name || 'Fola' }];
        inputPayload.dialogue_turns = [{ speaker_id: 'Speaker 1', style: inputPayload.style || 'Warm, natural and clear.', text }];
        delete inputPayload.prompt;
        delete inputPayload.voice_name;
        delete inputPayload.style;
        return inputPayload;
    }
    if (selectedModel.id === 'elevenlabs/text-to-speech-turbo-2-5') {
        inputPayload.text = String(inputPayload.prompt || '').trim();
        if (!inputPayload.text)
            throw new Error('Enter the text you want the voice to speak.');
        inputPayload.timestamps = false;
        delete inputPayload.prompt;
        return inputPayload;
    }
    if (finalVideoStr) {
        if (assignModelVideoInput(inputPayload, selectedModel, finalVideoStr)) {
            // Model-specific video source key is defined in the catalog.
        }
        else if (selectedModel.id === 'bytedance/seedance-2') {
            inputPayload.reference_video_urls = [finalVideoStr];
        }
        else if (selectedModel.id === 'google/gemini-omni-flash-1-2') {
            inputPayload.video_list = [finalVideoStr];
        }
        else if (isGeminiOmniVideoModel(selectedModel)) {
            inputPayload.video_list = [{
                    url: finalVideoStr,
                    start: Number(inputPayload.video_start || 0),
                    ends: Number(inputPayload.video_end || 10),
                }];
        }
        else if (selectedModel.id === 'wan/2-6-video-to-video') {
            inputPayload.video_urls = [finalVideoStr];
        }
        else if (selectedModel.id.includes('wan') && selectedModel.category === 'image-to-video') {
            inputPayload.first_clip_url = finalVideoStr;
        }
        else if (selectedModel.id === 'kling-3.0/video') {
            inputPayload.video_urls = [finalVideoStr];
        }
        else if (selectedModel.id === 'veo-3.1') {
            inputPayload.imageUrls = [finalVideoStr];
        }
        else {
            inputPayload.video_url = finalVideoStr;
        }
    }
    if (finalImageStr && selectedModel.supportsImageUpload) {
        if (assignModelImageInput(inputPayload, selectedModel, finalImageStr)) {
            // Model-specific image source key is defined in the catalog.
        }
        else if (selectedModel.id.includes('grok-imagine')) {
            inputPayload.image_urls = [finalImageStr];
        }
        else if (selectedModel.id.includes('nano-banana')) {
            inputPayload.image_input = [finalImageStr];
        }
        else if (selectedModel.id === 'wan/2-7-image') {
            inputPayload.input_urls = [finalImageStr];
        }
        else if (selectedModel.id === 'happyhorse/image-to-video') {
            inputPayload.image_urls = [finalImageStr];
        }
        else if (selectedModel.id === 'gemini-omni-video') {
            inputPayload.image_urls = [finalImageStr];
        }
        else if (selectedModel.id === 'veo-3.1') {
            inputPayload.image_urls = [finalImageStr];
        }
        else if (selectedModel.id === 'wan/2-5-image-to-video') {
            inputPayload.image_url = finalImageStr;
        }
        else if (selectedModel.id === 'wan/2-6-image-to-video') {
            inputPayload.image_urls = [finalImageStr];
        }
        else if (selectedModel.id.includes('wan') && selectedModel.category === 'image-to-video') {
            inputPayload.first_frame_url = finalImageStr;
        }
        else if (selectedModel.id === 'bytedance/seedance-2') {
            inputPayload.first_frame_url = finalImageStr;
        }
        else if (selectedModel.id === 'bytedance/seedance-1.5-pro') {
            inputPayload.input_urls = [finalImageStr];
        }
        else if (selectedModel.id.includes('bytedance') && selectedModel.category === 'image-to-video') {
            inputPayload.image_url = finalImageStr;
        }
        else if (selectedModel.id === 'kling-3.0/video') {
            inputPayload.image_urls = [finalImageStr];
        }
        else {
            inputPayload.image_url = finalImageStr;
        }
    }
    if (selectedModel.id.startsWith('ltx/2-5-') && !selectedModel.id.endsWith('audio-to-video')) {
        const duration = Number(inputPayload.duration), fps = Number(inputPayload.fps);
        if ((inputPayload.resolution === '1440p' || fps >= 48 || selectedModel.id.includes('-pro-')) && duration > 10) throw new Error('LTX: maximum 10 seconds for this resolution/frame rate');
        inputPayload.duration = duration;
        inputPayload.fps = fps;
    }
    if (selectedModel.id === 'ltx/2-5-fast-audio-to-video') {
        if (!inputPayload.audio_url) throw new Error('LTX audio input is required');
        delete inputPayload.duration;
        inputPayload.fps=Number(inputPayload.fps);
    }
    if (selectedModel.id.startsWith('magi-2/')) {
        const input = inputPayload;
        const frames = selectedModel.id.endsWith('/image-to-video');
        const references = selectedModel.id.endsWith('/reference-to-video');
        const allowed = new Set(['prompt','callBackUrl',...(selectedModel.params || []).map(p=>p.key)]);
        if (frames && settings.first_frame_url && finalImageStr && settings.first_frame_url !== finalImageStr)
            throw Error('Choose only one MAGI-2 first frame.');
        if (Object.keys(input).some(key=>!allowed.has(key)) || (finalImageStr && !frames && !references))
            throw Error('Unsupported MAGI-2 input role.');
        if (typeof input.prompt !== 'string' || !input.prompt.trim() || [...input.prompt].length > 15000)
            throw Error('MAGI-2 requires a prompt of 1–15000 characters.');
        const integer = (value:unknown,min:number,max:number) => {
            if (!['string','number'].includes(typeof value) || !String(value).trim() ||
                !Number.isInteger(Number(value)) || Number(value)<min || Number(value)>max)
                throw Error('MAGI-2 expects an integer between '+min+' and '+max);
            return Number(value);
        };
        input.duration = integer(input.duration ?? 5,4,30);
        if (input.seed === '' || input.seed == null) delete input.seed;
        else input.seed = integer(input.seed,0,2147483647);
        if ((input.resolution ?? '1080p') !== '1080p' || typeof (input.generate_audio ?? true) !== 'boolean')
            throw Error('Invalid MAGI-2 resolution or audio setting.');
        if (!frames && !['21:9','16:9','4:3','1:1','3:4','9:16'].includes(input.aspect_ratio ?? '16:9'))
            throw Error('Invalid MAGI-2 aspect ratio.');
        const publicUrl = (value:unknown) => typeof value==='string' && /^https?:\/\//i.test(value) && URL.canParse(value);
        if (frames) {
            if (!publicUrl(input.first_frame_url)) throw Error('MAGI-2 requires a public first frame URL.');
            if (input.last_frame_url === '') delete input.last_frame_url;
            if (input.last_frame_url !== undefined && !publicUrl(input.last_frame_url)) throw Error('Invalid MAGI-2 last frame.');
        }
        if (references) {
            let count = 0;
            for (const kind of ['image','video','audio']) {
                const key = 'reference_'+kind+'_urls';
                const urls = input[key] ?? [];
                if (!Array.isArray(urls) || urls.length > (kind==='image'?10:5) || !urls.every(publicUrl))
                    throw Error('Invalid MAGI-2 '+kind+' references.');
                if (!urls.length) delete input[key];
                count += urls.length;
            }
            if (!count) throw Error('MAGI-2 requires at least one reference.');
        }
        return input;
    }
    if (['kie/image-upscale','video/upscale'].includes(selectedModel.id)) {
        delete inputPayload.prompt;
        if (!(selectedModel.id === 'kie/image-upscale' ? inputPayload.image_url : inputPayload.video_url)) throw new Error('Upscaler requires source media');
    }
    if (['recraft/remove-background','recraft/crisp-upscale','topaz/image-upscale'].includes(selectedModel.id)) {
        delete inputPayload.prompt;
    }
    if (selectedModel.id.startsWith('kling-4.0/')) {
        const input = inputPayload;
        input.duration = Number(input.duration ?? 5);
        input.resolution = input.resolution ?? '720p';
        if (!Number.isInteger(input.duration) || input.duration < 3 || input.duration > (selectedModel.id.includes('/flash-') ? 20 : 30)) throw new Error(selectedModel.id.includes('/flash-') ? 'Kling 4.0 Flash duration must be 3–20 seconds' : 'Kling 4.0 duration must be 3–30 seconds');
        if (!['720p', '1080p','4k'].includes(input.resolution)) throw new Error('Kling 4.0 resolution must be 720p, 1080p or 4k');
        if (input.hdr && (input.resolution === '720p' || selectedModel.id.includes('/flash-'))) throw new Error('HDR requires Kling 4.0 1080p or 4k');
        if (typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 8000) throw new Error('Kling 4.0 prompt must contain 1–8000 characters');
        if (input.aspect_ratio && !['auto', '16:9', '9:16', '1:1', '21:9'].includes(input.aspect_ratio)) throw new Error('Invalid Kling 4.0 aspect ratio');
        const urls = (key: string, max: number) => {
            const values = input[key] ?? [];
            if (!Array.isArray(values) || values.length > max || values.some((v: unknown) => typeof v !== 'string' || !/^https?:\/\//.test(v))) throw new Error(`Kling 4.0 ${key} requires up to ${max} public HTTP URLs`);
            return values as string[];
        };
        if (selectedModel.id.includes('/flash-') && input.resolution !== '720p') throw new Error('Kling Flash supports 720p only');
        if (selectedModel.id.includes('/flash-keyframe') && (input.last_frame_url || input.keyframe_urls?.length)) throw new Error('Kling Flash supports first frame only');
        const names = new Set<string>();
        if (selectedModel.id.endsWith('keyframe-to-video')) {
            const middle = urls('keyframe_urls', 8);
            for (const key of ['first_frame_url', 'last_frame_url']) {
                if (!input[key]) delete input[key];
                else if (typeof input[key] !== 'string' || !/^https?:\/\//.test(input[key])) throw new Error(`Invalid Kling 4.0 ${key}`);
            }
            const count = Number(Boolean(input.first_frame_url)) + middle.length + Number(Boolean(input.last_frame_url));
            if (count && !input.first_frame_url) throw new Error('Kling 4.0 keyframes require a first frame');
            if (count > Math.min(10, input.duration + 1)) throw new Error('Kling 4.0 frame count exceeds duration + 1 (maximum 10)');
            if (input.first_frame_url) names.add('first_frame');
            if (input.last_frame_url) names.add('last_frame');
            middle.forEach((_, i) => names.add(`keyframe_${i + 1}`));
        } else {
            const images = urls('image_urls', 10), videos = urls('video_urls', 5);
            if (images.length + videos.length > 15) throw new Error('Kling 4.0 supports at most 15 references');
            if (input.elements?.length || input.voices?.length) throw new Error('Kling 4.0 named elements and voices are not supported in this workspace yet');
            if (typeof input.keep_original_sound !== 'undefined' && typeof input.keep_original_sound !== 'boolean') throw new Error('Kling 4.0 keep_original_sound must be boolean');
            images.forEach((_, i) => names.add(`image_${i + 1}`));
            videos.forEach((_, i) => names.add(`video_${i + 1}`));
        }
        for (const mention of input.prompt.matchAll(/@([\p{L}\p{N}_]+)/gu)) {
            if (!names.has(mention[1])) throw new Error(`Kling 4.0 undeclared reference @${mention[1]}`);
        }
        const allowed = new Set(['prompt', 'duration', 'resolution', 'aspect_ratio', 'hdr', 'callBackUrl', ...(selectedModel.id.endsWith('keyframe-to-video') ? ['first_frame_url', 'keyframe_urls', 'last_frame_url'] : ['image_urls', 'video_urls', 'keep_original_sound'])]);
        for (const key of Object.keys(input)) if (!allowed.has(key)) delete input[key];
        return input;
    }
    if (/^kling\/2-(?:1|5)-/.test(selectedModel.id)) delete inputPayload.mode;
    if (/^kling\/2-(?:1|5)-/.test(selectedModel.id) && selectedModel.category === 'image-to-video') {
        delete inputPayload.aspect_ratio;
        inputPayload.image_url = inputPayload.image_url || inputPayload.image_urls?.[0] || finalImageStr;
        delete inputPayload.image_urls;
    }
    if (/^kling\/2-6-/.test(selectedModel.id)) {
        if (selectedModel.category === 'image-to-video' && !inputPayload.image_urls?.length) inputPayload.image_urls = inputPayload.image_url ? [inputPayload.image_url] : finalImageStr ? [finalImageStr] : [];
        delete inputPayload.image_url;
        inputPayload.sound = inputPayload.sound ?? true;
        for (const k of ['mode','negative_prompt','seed']) delete inputPayload[k];
        if (selectedModel.category === 'image-to-video') delete inputPayload.aspect_ratio;
    }
    if (/^hailuo\/2-3-/.test(selectedModel.id)) {
        inputPayload.image_url = inputPayload.image_url || finalImageStr;
        delete inputPayload.image_urls;
    }
    if (['bytedance/seedance-2-5', 'bytedance/seedance-2-5-flash'].includes(selectedModel.id)) {
        const hasReferences = ['reference_image_urls','reference_video_urls','reference_audio_urls'].some(k => inputPayload[k]?.length);
        if (hasReferences && (inputPayload.first_frame_url || inputPayload.last_frame_url)) throw new Error('Seedance 2.5: first/last frames cannot be combined with multimodal references');
        if (inputPayload.last_frame_url && !inputPayload.first_frame_url) throw new Error('Seedance 2.5 last frame requires a first frame');
        const duration = Number(inputPayload.duration ?? 5);
        if (!Number.isInteger(duration) || duration !== -1 && (duration < 4 || duration > 30)) throw new Error('Seedance 2.5 duration must be 4–30 seconds or -1 (auto)');
        inputPayload.duration = duration;
        if (inputPayload.draft && inputPayload.resolution !== '480p') throw new Error('Seedance 2.5 draft mode requires 480p');
    }
    if (selectedModel.id === 'grok-imagine/video-upscale' || selectedModel.id === 'grok-imagine/video-extend') {
        inputPayload.task_id = inputPayload.task_id || inputPayload.taskId;
        if (!inputPayload.task_id) throw new Error('Grok upscale/extend requires a completed Kie task ID; a video upload cannot replace it');
        delete inputPayload.taskId;
        delete inputPayload.video_url;
        if (selectedModel.id.endsWith('video-extend')) {
            inputPayload.extend_times = String(inputPayload.extend_times || inputPayload.duration || '6');
            inputPayload.extend_at = Number(inputPayload.extend_at ?? 2);
            if (!['6','10'].includes(inputPayload.extend_times) || !Number.isFinite(inputPayload.extend_at) || inputPayload.extend_at < 2) throw new Error('Grok extend requires 6 or 10 seconds and a start time of at least 2 seconds');
            delete inputPayload.duration;
            delete inputPayload.aspect_ratio;
            delete inputPayload.resolution; // Used only for estimating the source-task price.
        }
        for (const k of ['upscale_factor','mode','nsfw_checker']) delete inputPayload[k];
        if (selectedModel.id.endsWith('video-upscale')) delete inputPayload.prompt;
    }
    if (selectedModel.id === 'grok-imagine/image-to-video' && inputPayload.task_id && inputPayload.image_urls?.length) throw new Error('Grok image-to-video accepts image URLs or a task ID, not both');
    if (/^hailuo\/(?:2-3|02)-/.test(selectedModel.id) && inputPayload.resolution === '1080P' && String(inputPayload.duration) === '10') throw new Error('Hailuo 1080P supports 6-second clips only');
    if (selectedModel.id === 'grok-imagine-video-1-5-preview') {
        if (inputPayload.image_urls?.length > 1) throw new Error('Grok 1.5 supports one uploaded image in the current API schema');
        if (inputPayload.loop_url && [inputPayload.first_frame_url,inputPayload.last_frame_url].some(url=>url && url !== inputPayload.loop_url)) throw new Error('Grok loop frame cannot be combined with a different first or last frame');
    }
    if (selectedModel.id.startsWith('gpt-image-2-') && inputPayload.background && inputPayload.background !== 'auto' && (inputPayload.resolution || '1K') !== '1K') throw new Error('GPT Image 2 background control requires 1K resolution');
    if(selectedModel.id.startsWith('pixverse-v7/')){
        const mode=selectedModel.id.split('/')[1];
        const duration=Number(inputPayload.duration ?? 10),quality=String(inputPayload.quality??'1080p').toLowerCase();
        if(!Number.isInteger(duration)||duration<3||duration>60)throw new Error('PixVerse V7 duration must be a whole number from 3 to 60.');
        if(!['480p','720p','1080p','2k'].includes(quality))throw new Error('Invalid PixVerse V7 quality.');
        if(inputPayload.generate_audio_switch!==undefined&&typeof inputPayload.generate_audio_switch!=='boolean')throw new Error('Invalid PixVerse V7 audio setting.');
        inputPayload.duration=duration;inputPayload.quality=quality;inputPayload.generate_audio_switch=inputPayload.generate_audio_switch??true;
        const prompt=String(inputPayload.prompt??'').trim();
        if(prompt.length>20000||(!prompt&&mode!=='image-to-video'))throw new Error('PixVerse V7 requires a prompt of at most 20,000 characters.');
        if(prompt)inputPayload.prompt=prompt;else delete inputPayload.prompt;
        const urlOk=(v:unknown)=>typeof v==='string'&&/^https?:\/\//i.test(v);
        if(mode==='image-to-video'){
            if(!Array.isArray(inputPayload.image_urls)||inputPayload.image_urls.length!==1||!urlOk(inputPayload.image_urls[0]))throw new Error('PixVerse V7 I2V requires exactly one uploaded image URL.');
            delete inputPayload.aspect_ratio;
        }else{
            const ratios=['16:9','4:3','3:2','21:9','1:1','9:16','3:4','2:3',...(mode==='reference-to-video'?['auto']:[])];
            inputPayload.aspect_ratio=inputPayload.aspect_ratio||'16:9';
            if(!ratios.includes(inputPayload.aspect_ratio))throw new Error('Invalid PixVerse V7 aspect ratio.');
        }
        if(mode==='reference-to-video'){
            for(const [kind,max,prefix] of [['image',30,'Image'],['video',5,'Video'],['audio',5,'Audio']] as const){
                const key='reference_'+kind+'_urls',values=inputPayload[key]??[];
                if(!Array.isArray(values)||values.length>max||values.some(v=>!urlOk(v)))throw new Error('Invalid PixVerse V7 '+kind+' reference list.');
                if(values.length){if(inputPayload[kind+'_references']?.length)throw new Error('Choose one reference representation.');inputPayload[kind+'_references']=values.map((v,i)=>({[kind+'_url']:v,ref_name:prefix+(i+1)}));}
                delete inputPayload[key];
            }
            if(!inputPayload.image_references?.length&&!inputPayload.video_references?.length)throw new Error('PixVerse V7 Fusion needs at least one image or video reference.');
            const names=new Set<string>();
            for(const [kind,max] of [['image',30],['video',5],['audio',5]] as const){
                const refs=inputPayload[kind+'_references']||[];
                if(!Array.isArray(refs)||refs.length>max||refs.some(r=>!r||!urlOk(r[kind+'_url'])||Object.keys(r).some(k=>![kind+'_url','ref_name'].includes(k))))throw new Error('Invalid PixVerse V7 '+kind+' references.');
                for(const r of refs){if(r.ref_name!==undefined){if(typeof r.ref_name!=='string'||!r.ref_name.trim()||names.has(r.ref_name))throw new Error('PixVerse V7 reference names must be unique.');names.add(r.ref_name);}}
            }
            const videos=inputPayload.video_references||[];
            if(videos.length){
                const metadata=settings.__sourceVideoMetadata;
                if(!Array.isArray(metadata)||metadata.length!==videos.length||metadata.some(v=>!Number.isFinite(v?.duration)||v.duration<3||v.duration>30)||metadata.reduce((n,v)=>n+v.duration,0)>30.001)
                    throw new Error('PixVerse V7 reference videos must be 3–30 seconds each and total at most 30 seconds. Readable duration metadata is required.');
            }
        }
        const allowed=new Set(['prompt','duration','quality','generate_audio_switch','callBackUrl',...(mode==='image-to-video'?['image_urls']:['aspect_ratio']),...(mode==='reference-to-video'?['image_references','video_references','audio_references']:[])]);
        for(const key of Object.keys(inputPayload))if(!allowed.has(key))throw new Error('Unsupported PixVerse V7 parameter: '+key);
    }
    const isPixverseExtend = selectedModel.id === 'pixverse-v6/extend';
    if (selectedModel.id === 'pixverse-v6/image-to-video' && inputPayload.template_id) {
        delete inputPayload.duration;
    }
    if (selectedModel.id === 'pixverse-v6/transition') {
        if (!inputPayload.first_frame_image_url || !inputPayload.last_frame_image_url) {
            throw new Error('PixVerse V6 Transition requires a start and end frame.');
        }
    }
    if (selectedModel.id === 'pixverse-v6/image-to-video' && !inputPayload.image_urls?.length) {
        throw new Error('PixVerse V6 Image to Video requires at least one source image.');
    }
    if (selectedModel.id === 'pixverse-v6/reference-to-video') {
        if (!inputPayload.image_references?.length) {
            throw new Error('PixVerse V6 Reference to Video requires at least one reference image.');
        }
        inputPayload.image_references = inputPayload.image_references.map((value: any, index: number) => (typeof value === 'string'
            ? { image_url: value, type: 'subject', ref_name: `ref_${index + 1}` }
            : value));
    }
    if (isPixverseExtend) {
        if (finalVideoStr) {
            delete inputPayload.taskId;
        }
        else if (inputPayload.taskId) {
            delete inputPayload.video_url;
        }
        if (!inputPayload.taskId && !inputPayload.video_url) {
            throw new Error('PixVerse V6 Extend requires a parent task ID or source video.');
        }
    }
    if (selectedModel.id === 'minimax-h3/image-to-video' && !inputPayload.first_frame_url && !inputPayload.last_frame_url) {
        throw new Error('MiniMax H3 Image to Video requires a first or last frame.');
    }
    if (selectedModel.id === 'minimax-h3/reference-to-video' && !inputPayload.reference_image_urls?.length && !inputPayload.reference_video_urls?.length) {
        throw new Error('MiniMax H3 Reference to Video requires an image or video reference.');
    }
    if (['qwen2-1/image-to-image','gpt-image-2-6/flare-image-to-image','gpt-image-2-6/sunburst-image-to-image'].includes(selectedModel.id) && (inputPayload.mask_url||inputPayload.markup) && !inputPayload[selectedModel.imageInputKey!]?.length) throw new Error('A source image is required for local editing.');
    if (['wan/2-7-image','wan/2-7-image-pro'].includes(selectedModel.id) && inputPayload.bbox_list !== undefined) {
        const boxes = inputPayload.bbox_list;
        if (!Array.isArray(inputPayload.input_urls) || !Array.isArray(boxes) || boxes.length!==inputPayload.input_urls.length ||
          boxes.some((group:any)=>!Array.isArray(group)||group.length>2||group.some((b:any)=>!Array.isArray(b)||b.length!==4||b.some((n:any)=>!Number.isInteger(n)||n<0)||b[2]<=b[0]||b[3]<=b[1])))
          throw new Error('Wan: provide at most two valid pixel boxes per source image.');
    }
    if (['ideogram/v3-edit','ideogram/character-edit'].includes(selectedModel.id) && (typeof inputPayload.mask_url!=='string'||!inputPayload.mask_url)) throw new Error('Ideogram requires a mask image.');
    if (selectedModel.id==='ideogram/character-edit' && (!Array.isArray(inputPayload.reference_image_urls)||inputPayload.reference_image_urls.length!==1)) throw new Error('Ideogram Character Edit requires one character reference.');
    if (selectedModel.id==='qwen2-1/image-to-image' && inputPayload.mask_url &&
        (typeof inputPayload.mask_url!=='string'||inputPayload.image_urls?.length!==1||inputPayload.background==='transparent'))
        throw new Error('Qwen 2.1 local editing requires one source image, a scalar mask URL and opaque background.');
    if (/^gpt-image-2-6\/(flare|sunburst)-image-to-image$/.test(selectedModel.id) &&
        (inputPayload.mask_url && inputPayload.markup || inputPayload.mask_url && ['gif','svg'].includes(inputPayload.output_format)))
        throw new Error('Choose mask or markup, not both. Mask does not support GIF or SVG.');
    const hasParamImageInput = (selectedModel.params || []).some(p => p.type === 'file' && p.accept?.includes('image') && (Array.isArray(inputPayload[p.key]) ? inputPayload[p.key].length > 0 : Boolean(inputPayload[p.key]))) || Boolean(selectedModel.imageInputKey && inputPayload[selectedModel.imageInputKey])
        || Boolean(inputPayload.image_urls?.length)
        || Boolean(inputPayload.image_url)
        || Boolean(inputPayload.input_urls?.length)
        || Boolean(inputPayload.input_url);
    if ((selectedModel.category === 'image-to-image' || selectedModel.category === 'image-edit') && !finalImageStr && !hasParamImageInput) {
        throw new Error(`${selectedModel.name} requires a source image.`);
    }
    if (selectedModel.requiresImageInput && !finalImageStr && !hasParamImageInput) {
        throw new Error(`${selectedModel.name} requires a source image.`);
    }
    const hasParamVideoInput = Boolean(selectedModel.videoInputKey && (Array.isArray(inputPayload[selectedModel.videoInputKey]) ? inputPayload[selectedModel.videoInputKey].some(Boolean) : inputPayload[selectedModel.videoInputKey]))
        || (selectedModel.params || []).some(p => p.type === 'file' && p.accept?.includes('video') && (Array.isArray(inputPayload[p.key]) ? inputPayload[p.key].some(Boolean) : Boolean(inputPayload[p.key])))
        || Boolean(inputPayload.video_url || inputPayload.video_urls?.some(Boolean) || inputPayload.video_list?.some((v: any) => typeof v === 'string' ? v.trim() : v?.url));
    if (selectedModel.category === 'video-to-video' && selectedModel.supportsVideoUpload && !finalVideoStr && !hasParamVideoInput && !isPixverseExtend && !selectedModel.id.startsWith('grok-imagine/video-')) {
        throw new Error(`${selectedModel.name} requires a source video.`);
    }
    if (selectedModel.requiresVideoInput && !finalVideoStr && !hasParamVideoInput) {
        throw new Error(`${selectedModel.name} requires a source video.`);
    }
    if (isPerformanceSource(selectedModel.id)) {
        const metadata=settings.__sourceVideoMetadata;
        validatePerformanceSource(selectedModel.id,inputPayload,metadata?.[0]?.duration??settings.__sourceDuration);
        if(isWanAnimate(selectedModel.id))delete inputPayload.prompt;
        const allowed=new Set(['callBackUrl',selectedModel.videoInputKey,...selectedModel.params.map(p=>p.key)]);
        if(!isWanAnimate(selectedModel.id))allowed.add('prompt');
        if(selectedModel.id==='happyhorse/video-edit'){
            // Compatibility with older composer drafts.
            for(const key of ['duration','aspect_ratio','nsfw_checker'])delete inputPayload[key];
        }
        if(Object.keys(inputPayload).some(k=>!allowed.has(k)))throw Error('Unsupported performance input.');
    }
    if (selectedModel.id === 'grok-imagine/text-to-video' && inputPayload.duration !== undefined) inputPayload.duration = Number(inputPayload.duration);
    if (['wan/3-0-video','wan/3-0-video-prime'].includes(selectedModel.id)) {
        // Internal UI/credit estimator retains lowercase resolution; Kie wire enum requires uppercase P.
        const resolution=String(inputPayload.resolution ?? '1080P').trim().toUpperCase();
        if(!['480P','720P','1080P'].includes(resolution))throw new Error('Wan 3.0 requires 480P, 720P or 1080P.');
        inputPayload.resolution=resolution;
        inputPayload.aspect_ratio=inputPayload.aspect_ratio || 'adaptive';
        if(!['adaptive','16:9','4:3','1:1','3:4','9:16'].includes(inputPayload.aspect_ratio))throw new Error('Invalid Wan 3.0 aspect ratio.');
        const duration=Number(inputPayload.duration ?? 5);
        if(!Number.isInteger(duration)||(duration!==-1&&(duration<2||duration>30)))throw new Error('Wan 3.0 duration must be 2–30 seconds or -1 (auto).');
        inputPayload.duration=duration;
        inputPayload.audio=inputPayload.audio ?? true;
        if(typeof inputPayload.audio!=='boolean')throw new Error('Wan 3.0 audio must be a boolean.');
        const isUrl=(v:unknown)=>typeof v==='string'&&(/^(https?:\/\/)/i.test(v)||/^\/(?:library\/|projects\/[a-zA-Z0-9_-]+\/library\/)/.test(v));
        for(const key of ['first_frame_url','last_frame_url']){
            if(!inputPayload[key])delete inputPayload[key];
            else if(!isUrl(inputPayload[key]))throw new Error('Wan 3.0 '+key+' requires one public image URL.');
        }
        const limits:Record<string,number>={reference_image_urls:10,reference_video_urls:5,reference_audio_urls:5,reference_file_urls:1,reference_link_urls:1};
        for(const [key,limit] of Object.entries(limits)){
            const urls=inputPayload[key];
            if(urls==null||urls===''||(Array.isArray(urls)&&!urls.length)){delete inputPayload[key];continue;}
            if(!Array.isArray(urls)||urls.length>limit||urls.some(v=>!isUrl(v)))throw new Error('Wan 3.0 '+key+' requires up to '+limit+' public URLs.');
        }
        if(inputPayload.last_frame_url&&!inputPayload.first_frame_url)throw new Error('Wan 3.0 requires a first frame when a last frame is supplied.');
        if(inputPayload.first_frame_url&&Object.keys(limits).some(k=>inputPayload[k]?.length))throw new Error('Wan 3.0 first/last frames cannot be combined with reference media. Choose one input mode.');
        if(inputPayload.reference_file_urls&&inputPayload.reference_link_urls)throw new Error('Wan 3.0 cannot combine file and link inputs.');
        if(inputPayload.reference_video_urls&&duration!==-1){
            const sourceSeconds=Number(settings.__sourceDuration);
            if(Number.isFinite(sourceSeconds)&&sourceSeconds>0&&(sourceSeconds>15||sourceSeconds+duration>30))throw new Error('Wan 3.0 reference video duration must be at most 15 seconds and combined input/output at most 30 seconds.');
        }
        if(inputPayload.first_frame_url){
            const w=Number(settings.__sourceWidth),h=Number(settings.__sourceHeight);
            if(w>0&&h>0&&(Math.min(w,h)<240||Math.max(w,h)>8000||Math.max(w/h,h/w)>8))throw new Error('Wan 3.0 image must be 240–8000 px per side with aspect ratio no wider than 8:1.');
        }
        if(inputPayload.seed!==undefined&&inputPayload.seed!==''){
            const seed=Number(inputPayload.seed);
            if(!Number.isInteger(seed)||seed<0||seed>2147483647)throw new Error('Invalid Wan 3.0 seed.');
            inputPayload.seed=seed;
        }else delete inputPayload.seed;
    }
    if (selectedModel.id === 'wan/2-7-video-edit') {
        if (inputPayload.duration !== undefined) inputPayload.duration = Number(inputPayload.duration);
        inputPayload.video_url = inputPayload.video_url || inputPayload.video_urls?.[0] || finalVideoStr;
        delete inputPayload.video_urls;
    }
    if (selectedModel.id === 'wan/2-7-text-to-video') {
        inputPayload.ratio = inputPayload.aspect_ratio;
        delete inputPayload.aspect_ratio;
        delete inputPayload.enable_prompt_expansion;
        delete inputPayload.nsfw_checker;
    }
    if (selectedModel.id === 'wan/2-6-text-to-video') {
        delete inputPayload.aspect_ratio;
        delete inputPayload.negative_prompt;
        delete inputPayload.enable_prompt_expansion;
        delete inputPayload.prompt_extend;
        delete inputPayload.watermark;
        delete inputPayload.seed;
    }
    if (selectedModel.id === 'wan/2-5-text-to-video') {
        delete inputPayload.prompt_extend;
        delete inputPayload.watermark;
    }
    if (selectedModel.id === 'wan/2-6-image-to-video') {
        delete inputPayload.negative_prompt;
        delete inputPayload.last_frame_url;
        delete inputPayload.audio_url;
        delete inputPayload.enable_prompt_expansion;
        delete inputPayload.prompt_extend;
        delete inputPayload.watermark;
        delete inputPayload.seed;
    }
    if (selectedModel.id === 'wan/2-6-video-to-video') {
        if (!inputPayload.video_urls?.length) {
            throw new Error('Wan 2.6 video-to-video requires an uploaded video.');
        }
    }
    if (selectedModel.id === 'wan/2-5-image-to-video') {
        delete inputPayload.last_frame_url;
        delete inputPayload.audio_url;
        delete inputPayload.prompt_extend;
        delete inputPayload.watermark;
    }
    if (selectedModel.id === 'wan/2-7-image-to-video') {
        delete inputPayload.enable_prompt_expansion;
        delete inputPayload.nsfw_checker;
    }
    if (selectedModel.id === 'grok-imagine/text-to-image') {
        delete inputPayload.image_urls;
    }
    if (selectedModel.id === 'kling-3.0/video') {
        inputPayload.multi_shots = false;
        inputPayload.mode = inputPayload.mode || 'pro';
        inputPayload.sound = inputPayload.sound ?? true;
        delete inputPayload.negative_prompt;
        delete inputPayload.seed;
    }
    if (selectedModel.id === 'kling/v3-turbo-image-to-video' && !inputPayload.image_urls?.length) {
        throw new Error('Kling 3.0 Turbo Image to Video requires one source image.');
    }
    if (selectedModel.id === 'hailuo/02-text-to-video-pro') {
        inputPayload.prompt_optimizer = inputPayload.prompt_optimizer ?? true;
        delete inputPayload.aspect_ratio;
        delete inputPayload.negative_prompt;
        delete inputPayload.seed;
    }
    if (selectedModel.id === 'google/imagen4-fast') {
        delete inputPayload.seed;
    }
    if (selectedModel.id === 'qwen/image-edit') delete inputPayload.sync_mode;
    if (isGeminiOmniVideoModel(selectedModel)) {
        if (typeof inputPayload.audio_ids === 'string') {
            inputPayload.audio_ids = inputPayload.audio_ids.split(',').map((item: string) => item.trim()).filter(Boolean);
        }
        if (typeof inputPayload.character_ids === 'string') {
            inputPayload.character_ids = inputPayload.character_ids.split(',').map((item: string) => item.trim()).filter(Boolean);
        }
        delete inputPayload.video_start;
        delete inputPayload.video_end;
    }
    if (selectedModel.id === 'google/gemini-omni-flash-1-2') {
        const {first_frame_url:first,last_frame_url:last,image_urls:images,video_list:videos,character_ids:characters} = inputPayload;
        if (last && !first) throw new Error('Gemini Omni requires a first frame when using a last frame.');
        if (first && (images?.length || videos?.length || characters?.length))
            throw new Error('Gemini Omni frames cannot be combined with reference media or character IDs.');
        if (images?.length > (videos?.length ? 5 : 6) || characters?.length > 2) throw new Error('Too many Gemini Omni references.');
        if (videos?.length) {
            if (!Array.isArray(videos) || videos.length !== 1 || typeof videos[0] !== 'string')
                throw new Error('Gemini Omni 1.2 video edit requires one video URL.');
            if (Number(settings.__sourceDuration) > 15) throw new Error('Gemini Omni 1.2 video edit accepts clips up to 15 seconds.');
            delete inputPayload.duration;
        } else {
            const duration = Number(inputPayload.duration ?? 8);
            if (!Number.isInteger(duration) || duration < 3 || duration > (last ? 10 : 15))
                throw new Error('Invalid Gemini Omni duration.');
            inputPayload.duration = duration;
        }
        if (!first) delete inputPayload.first_frame_url;
        if (!last) delete inputPayload.last_frame_url;
    }
    if (selectedModel.id === 'gemini-omni-character') {
        if (typeof inputPayload.audio_ids === 'string') {
            inputPayload.audio_ids = inputPayload.audio_ids.split(',').map((item: string) => item.trim()).filter(Boolean);
        }
        if (!inputPayload.image_urls?.length) {
            throw new Error('Gemini Omni Character requires one character image.');
        }
        if (!inputPayload.descriptions) {
            throw new Error('Gemini Omni Character requires a description.');
        }
        delete inputPayload.prompt;
    }
    if (selectedModel.id === 'gemini-omni-audio') {
        if (!inputPayload.audio_id) {
            throw new Error('Gemini Omni Audio requires an audio ID.');
        }
        if (!inputPayload.name) {
            throw new Error('Gemini Omni Audio requires a name.');
        }
        delete inputPayload.prompt;
    }
    if (selectedModel.id === 'omnihuman-1-5' && !inputPayload.audio_url) {
        throw new Error('OmniHuman 1.5 requires an audio file.');
    }
    if (selectedModel.id === 'volcengine-video-to-video-lip-sync' && !inputPayload.audio_url) {
        throw new Error('Volcengine Video-to-Video Lip Sync requires an audio file.');
    }
    validateDec24Input(selectedModel, inputPayload, settings);
    if (isDecemberModel) {
        const id = selectedModel.id;
        const limits: Record<string, number> = {'nano-banana-3':14,'nano-banana-2-1':10,'minimax-h3/image-edit':16,
            'omnihuman-2-0':1,'pixverse-v6-max/image-to-video':1};
        const images = selectedModel.imageInputKey && inputPayload[selectedModel.imageInputKey];
        if (images && selectedModel.imageInputMode === 'array' &&
            (!Array.isArray(images) || images.some(url => typeof url !== 'string' || !url.trim()) || images.length > (limits[id] ?? Infinity)))
            throw new Error('Invalid number or format of source images.');
        if (images && selectedModel.imageInputMode === 'single' && typeof images !== 'string') throw new Error('Provide one source image.');
        if (id === 'nano-banana-3-upscale') delete inputPayload.prompt;
        if (id === 'nano-banana-3') {
            if (inputPayload.mask_url &&
                (typeof inputPayload.mask_url !== 'string' || !inputPayload.image_input?.length ||
                    inputPayload.image_input.length > 13 || inputPayload.video_url ||
                    (inputPayload.aspect_ratio && inputPayload.aspect_ratio !== 'auto') ||
                    (inputPayload.background && inputPayload.background !== 'auto')))
                throw new Error('Nano Banana 3 masks require a primary image, at most 13 input images, Auto ratio/background, and no reference video.');
            if (inputPayload.background === 'transparent' && ['jpeg','jpg'].includes(inputPayload.output_format))
                throw new Error('Choose PNG, WebP or Auto for a transparent background.');
        }
        if (id.startsWith('minimax-h3/')) {
            if (Boolean(inputPayload.width) !== Boolean(inputPayload.height)) throw new Error('Enter both custom dimensions.');
            if (inputPayload.width && inputPayload.height) {
                const width = Number(inputPayload.width), height = Number(inputPayload.height);
                if (!Number.isInteger(width) || !Number.isInteger(height) || width > 8192 || height > 8192 ||
                    width*height < 655360 || width*height > 20000000 || width/height < 1/3 || width/height > 3)
                    throw new Error('Custom image dimensions are outside the supported range.');

                delete inputPayload.aspect_ratio;
                delete inputPayload.resolution;
            }
        }
        if (['omnihuman-2-0','longcat/avatar-1-6'].includes(id)) {
            if (!inputPayload.audio_url) throw new Error('An audio clip is required.');
            const [min,max] = id === 'omnihuman-2-0' ? [4,300] : [1,180];
            if (Number.isFinite(sourceAudioDuration) && (sourceAudioDuration < min || sourceAudioDuration > max))
                throw new Error(`Audio duration must be ${min}–${max} seconds.`);
        }
        if (id.startsWith('happywan/')) {
            Object.assign(inputPayload,normalizeHappyWanInput(inputPayload));
            // MP4 is the documented provider default. Avoid sending an unnecessary override.
            if (!inputPayload.output_format || inputPayload.output_format === 'mp4') delete inputPayload.output_format;
            const hasFrames = inputPayload.first_frame_url || inputPayload.last_frame_url;
            const hasVideos = !!inputPayload.reference_video_urls?.length;
            if(typeof inputPayload.prompt==='string'&&inputPayload.prompt.length>20000)throw new Error('HappyWan prompt exceeds 20,000 characters.');
            if(id==='happywan/video-prime'){
                const res=inputPayload.resolution??'1080P',range=inputPayload.dynamic_range??'sdr',ratio=inputPayload.aspect_ratio??'adaptive';
                if(!['480P','720P','1080P','4K'].includes(res)||!['sdr','hdr'].includes(range))throw new Error('Invalid HappyWan Prime resolution or dynamic range.');
                if(range==='hdr'&&res!=='4K')throw new Error('HappyWan HDR requires 4K.');
                if(res==='4K'&&inputPayload.output_format==='mov')throw new Error('HappyWan 4K requires MP4.');
                if(!['adaptive','21:9','16:9','4:3','1:1','3:4','9:16','UHD','DCI'].includes(ratio)||['UHD','DCI'].includes(ratio)&&(res!=='4K'||hasFrames))throw new Error('UHD/DCI require 4K and no start/end frame.');
                // Keep documented defaults omitted unless the caller supplied them.
                if(inputPayload.dynamic_range!==undefined)inputPayload.dynamic_range=range;
            }
            const hasReferences = hasVideos || inputPayload.reference_image_urls?.length || inputPayload.reference_audio_urls?.length;
            for (const [key,limit] of [['reference_image_urls',50],['reference_video_urls',10],['reference_audio_urls',10]] as const) {
                const values = inputPayload[key];
                if (values && (!Array.isArray(values) || values.length > limit || values.some(url => typeof url !== 'string' || !url.trim())))
                    throw new Error(`Invalid ${key}`);
            }
            if (hasFrames && hasReferences) throw new Error('Use frames or reference media in one task.');
            if(hasVideos&&Array.isArray(settings.__sourceVideoMetadata)){const list=settings.__sourceVideoMetadata;if(list.length!==inputPayload.reference_video_urls.length||list.some(v=>!Number.isFinite(v?.duration)||v.duration<2||v.duration>45)||list.reduce((n,v)=>n+v.duration,0)>45||Number(inputPayload.duration)>0&&list.reduce((n,v)=>n+v.duration,0)+Number(inputPayload.duration)>90)throw new Error('Invalid HappyWan reference video durations.');}
            if (!hasFrames && !hasReferences && !inputPayload.prompt?.trim()) throw new Error('Enter a prompt or add source media.');
            if (['edit','extend'].includes(inputPayload.reference_task_type) && (inputPayload.reference_video_urls?.length!==1 || inputPayload.aspect_ratio !== 'adaptive'))
                throw new Error('Editing and extending require one reference video and adaptive ratio.');
            if (inputPayload.reference_task_type === 'edit' && Number(inputPayload.duration) !== -1)
                throw new Error('Video editing requires auto duration.');
            if (inputPayload.duration != null && Number(inputPayload.duration) !== -1 &&
                (!Number.isInteger(Number(inputPayload.duration)) || Number(inputPayload.duration) < 2 || Number(inputPayload.duration) > 45))
                throw new Error('Use auto duration or a whole number from 2 to 45 seconds.');
        }
        if (id.endsWith('/segment-map')) {
            if (Boolean(inputPayload.task_id) === Boolean(inputPayload.image_url)) throw new Error('Choose one source image or source task ID.');
            delete inputPayload.prompt;
        }
        if (id.endsWith('/segment-edit')) {
            const raw=inputPayload.mask_indexs;
            const indexes=Array.isArray(raw)?raw:raw==null||raw===''?[]:[Number(raw)];
            if (!inputPayload.task_id || !indexes.length || indexes.some(index=>!Number.isInteger(index)||index<0||index>65535))
                throw new Error('Choose a source task and at least one segment.');
            inputPayload.mask_indexs = [...new Set(indexes)];
        }
        if (id === 'bytedance/seedance-2-5-draft') {
            if (!inputPayload.draft_task_id) throw new Error('Choose a completed draft task.');
            delete inputPayload.prompt;
        }
        if (id === 'google/gemini-omni-flash-1-2-extend' && !inputPayload.task_id)
            throw new Error('Choose a completed Gemini Omni 1.2 task.');
    }
    if (selectedModel.id === 'veo-3.1') {
        normalizeVeoPayload(inputPayload, selectedModel.category);
        if (selectedModel.category === 'image-to-video' && !inputPayload.image_urls?.length) {
            throw new Error('Veo 3.1 image-to-video requires an uploaded image.');
        }
    }
    if (selectedModel.id === 'veo/extend') {
        inputPayload.task_id = inputPayload.task_id || inputPayload.taskId;
        inputPayload.model = inputPayload.model === 'veo3_lite' ? 'lite' : inputPayload.model || 'lite';
        if (inputPayload.model !== 'lite') throw new Error('Select the supported Veo Lite extension tier.');
        delete inputPayload.taskId;
        if (!inputPayload.task_id) {
            throw new Error('Veo 3.1 Extend requires a source task ID.');
        }
        if (!inputPayload.prompt) {
            throw new Error('Veo 3.1 Extend requires a prompt.');
        }
    }
    if (selectedModel.id === 'veo/get-4k-video' || selectedModel.id === 'veo/get-1080p-video') {
        if (!inputPayload.taskId) {
            throw new Error(`${selectedModel.name} requires a completed source task ID.`);
        }
        if (selectedModel.id === 'veo/get-4k-video') {inputPayload.task_id = inputPayload.taskId; delete inputPayload.taskId;}
        inputPayload.index = Number(inputPayload.index ?? 0);
        if (!Number.isInteger(inputPayload.index) || inputPayload.index < 0) throw new Error('Invalid video index');
        delete inputPayload.prompt;
    }
    // Validate the final ordered reference list, including legacy primary image inputs.
    for (const param of selectedModel.params || []) {
        if (param.type !== 'file' || !param.multiple || !param.accept?.includes('image') || param.maxFiles == null) continue;
        const values = inputPayload[param.key];
        if (Array.isArray(values) && values.length > param.maxFiles)
            throw new Error(param.name + ' accepts at most ' + param.maxFiles + ' images.');
    }
    return inputPayload;
}
