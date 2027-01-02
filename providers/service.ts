import {publicHighlights,applyHighlights} from './kie-highlights';
import {installKieSelection} from "./kie-agent-library";
import {installOpenCodeUpdates} from './opencode-updates';
import {engineUpdates} from "./engineUpdates";
import {kieCatalogModels,type KieCatalogCheck} from '../src/models/kieCatalog';
import {availableNarrator,defaultNarrator,speechModels,validNarrator} from '../src/models/narration';
import {macVoices} from './session-sound';
import {isHappyWan,normalizeHappyWanInput} from '../src/models/happywan';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Express, Request } from 'express';
import { MODEL_REGISTRY, findModel, validateParameters, parametersFor, type ProviderId, type RoutingPolicy } from '../src/models/registry';
import { kieAdapter } from './kie';
import { higgsfieldAdapter } from './higgsfield';
import { routeProvider } from './routing';
import {isSeedJob} from './seed3d-archive';
import { ProviderError, responseJson, type Job } from './types';

export function isLocalProviderRequest(req: Request) {
    return !req.res?.locals?.remoteAccess && ['::1','127.0.0.1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress) &&
        /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers?.host || '');
}

export async function installProviders(app: Express, dataDir: string, assertPublicUrl: (url: string) => Promise<URL>, seedHooks?: {archive:(job:Job)=>Promise<string[]>;sync:(job:Job)=>Promise<void>}) {
    await fs.mkdir(dataDir, { recursive: true });
    const read = async (name: string, fallback: any) => { try {
        return JSON.parse(await fs.readFile(path.join(dataDir, name), 'utf8'));
    }
    catch (e: any) {
        if (e.code === 'ENOENT')
            return fallback;
        throw e;
    } };
    let writes = Promise.resolve();
    const write = (name: string, value: any) => {
        const snapshot = JSON.stringify(value, null, 2);
        const operation = writes.then(async () => { const filename = path.join(dataDir, name); await fs.writeFile(`${filename}.tmp`, snapshot, { mode: 0o600 }); await fs.rename(`${filename}.tmp`, filename); await fs.chmod(filename, 0o600); });
        writes = operation.catch(() => { });
        return operation;
    };
    let config = { ...{ keys: {} as Record<string, string>, policy: 'auto' as RoutingPolicy, priority: ['kie', 'higgsfield'] as ProviderId[], maxConcurrent: 3, limits: { kie: 3, higgsfield: 2 }, spendCap: null as number | null }, ...await read('providers.json', {}) };
    const kieKey = () => config.keys.kie || process.env.KIE_API_KEY || '';
    const openaiKey = () => config.keys.openai || process.env.MEDIAKIE_OPENAI_API_KEY || process.env.OPENAI_API_KEY || '';
    const elevenKey = () => config.keys.elevenlabs || process.env.MEDIAKIE_ELEVENLABS_API_KEY || '';
    const hfKey = () => config.keys.higgsfield || process.env.HF_CREDENTIALS || (process.env.HF_API_KEY_ID && process.env.HF_API_KEY_SECRET ? `${process.env.HF_API_KEY_ID}:${process.env.HF_API_KEY_SECRET}` : '');
    const adapters = { kie: kieAdapter(kieKey), higgsfield: higgsfieldAdapter(hfKey) };
    const enabled = (): ProviderId[] => (['kie', 'higgsfield'] as const).filter(id => id === 'kie' ? !!kieKey() : !!hfKey());
    const publicConfig = () => ({ policy: config.policy, priority: config.priority, maxConcurrent: config.maxConcurrent, limits: config.limits, spendCap: config.spendCap, providers: (['kie', 'higgsfield'] as const).map(id => ({ id, configured: enabled().includes(id), state: enabled().includes(id) ? 'configured' : 'not-configured' })) });
    const jobs: Job[] = await read('generation-jobs.json', []);
    for (const job of jobs)
        if (job.status === 'submitting') {
            job.status = 'unknown';
            job.error = 'Server stopped during submission. Check provider history before retrying; this job will not be submitted twice.';
        }
    for(const job of jobs)if(isSeedJob(job)&&job.archivePending){job.archiveRetryAt=undefined;}
    const saveJobs = () => write('generation-jobs.json', jobs);
    const syncSeed = async (job:Job) => {
        if(!seedHooks || !isSeedJob(job) || job.hidden)return;
        if(job.status==='completed'&&job.outputs.some(url=>/^https?:/i.test(url))&&(!job.archiveRetryAt||job.archiveRetryAt<=Date.now())){
            job.archivePending=true;await saveJobs();
            try{job.outputs=await seedHooks.archive(job);job.archiveError=undefined;job.archiveRetryAt=undefined;}
            catch{job.archiveError='Kie finished, but Kai Media Studio could not save the ZIP locally. The original link may expire; retry saving or download it now.';job.archiveRetryAt=Date.now()+60000;}
            job.archivePending=false;await saveJobs();
        }
        await seedHooks.sync(job).catch(error=>console.error('Seed3D history sync failed:',error.message));
    };
    const safe = (handler: any) => async (req: any, res: any) => { try {
        await handler(req, res);
    }
    catch (e: any) {
        res.status(e instanceof ProviderError ? e.status : 400).json({ error: e.message || 'Generation service error', retryable: e.retryable || false });
    } };
    app.get('/api/providers', (req, res) => res.json({
        ...publicConfig(),
        ...(isLocalProviderRequest(req) ? {
            soundKeys:{openai:!!openaiKey(),elevenlabs:!!elevenKey()},
            savedSoundKeys:{openai:!!config.keys.openai,elevenlabs:!!config.keys.elevenlabs},
        } : {}),
    }));
    app.put('/api/providers', safe(async (req: any, res: any) => {
        const body = req.body;
        const next = { ...config, keys: { ...config.keys } };
        if (body.keys)
            for (const id of ['kie', 'higgsfield', 'openai', 'elevenlabs'])
                if ((id === 'openai' || id === 'elevenlabs') && body.keys[id] === null) {
                    if (!isLocalProviderRequest(req)) throw new Error('Remove Sound Studio keys on the host computer.');
                    delete next.keys[id];
                } else if (typeof body.keys[id] === 'string' && body.keys[id].trim()) {
                    if ((id === 'openai' || id === 'elevenlabs') && !isLocalProviderRequest(req))
                        throw new Error('Configure Sound Studio keys on the host computer.');
                    if (body.keys[id].length > 4096 || /[\r\n]/.test(body.keys[id]))
                        throw new Error('Invalid credentials');
                    if (id === 'higgsfield' && !/^[^:]+:[^:]+$/.test(body.keys[id].trim()))
                        throw new Error('Higgsfield requires key ID and secret');
                    next.keys[id] = body.keys[id].trim();
                }
        if (body.policy !== undefined) {
            if (!['auto', 'manual', 'lowest-cost', 'preferred', 'fastest'].includes(body.policy))
                throw new Error('Invalid policy');
            next.policy = body.policy;
        }
        if (body.priority !== undefined) {
            if (!Array.isArray(body.priority) || body.priority.length !== 2 || new Set(body.priority).size !== 2 || body.priority.some((id: string) => !['kie', 'higgsfield'].includes(id)))
                throw new Error('Invalid provider priority');
            next.priority = body.priority;
        }
        if (body.maxConcurrent !== undefined) {
            if (!Number.isInteger(body.maxConcurrent) || body.maxConcurrent < 1 || body.maxConcurrent > 20)
                throw new Error('Concurrency must be 1–20');
            next.maxConcurrent = body.maxConcurrent;
        }
        if (body.limits !== undefined) {
            for (const id of ['kie', 'higgsfield'])
                if (!Number.isInteger(body.limits[id]) || body.limits[id] < 1 || body.limits[id] > 20)
                    throw new Error('Provider concurrency must be 1–20');
            next.limits = body.limits;
        }
        if (body.spendCap !== undefined) {
            if (body.spendCap !== null && (typeof body.spendCap !== 'number' || !Number.isFinite(body.spendCap) || body.spendCap <= 0))
                throw new Error('Spend cap must be positive');
            next.spendCap = body.spendCap;
        }
        await write('providers.json', next);
        config = next;
        res.json(publicConfig());
    }));
    app.post('/api/providers/:provider/check', safe(async (req: any, res: any) => { if (!enabled().includes(req.params.provider))
        throw new Error('Configure this provider first'); res.json(await adapters[req.params.provider as ProviderId].health()); }));
    const knownModelIds = new Set(MODEL_REGISTRY.filter(m=>!m.unavailableReason&&m.mappings.length).map(m=>m.logicalId));
    const savedModelManager = await read('model-manager.json', {disabledIds:[]});
    let disabledModelIds = new Set<string>(Array.isArray(savedModelManager.disabledIds) ? savedModelManager.disabledIds.filter((id:unknown)=>typeof id==='string') : []);
    let managerWrites = Promise.resolve();
    app.get('/api/model-manager', (_req,res)=>res.json({disabledIds:[...disabledModelIds]}));
    app.post('/api/model-manager', safe(async (req:any,res:any)=>{
        const changes=req.body?.changes;
        if(!Array.isArray(changes)||!changes.length||changes.length>1000||changes.some((c:any)=>!c||!knownModelIds.has(c.logicalId)||typeof c.enabled!=='boolean'))
            throw new Error('Invalid model preference change');
        const operation=managerWrites.then(async()=>{
            const next=new Set(disabledModelIds);
            for(const change of changes)change.enabled?next.delete(change.logicalId):next.add(change.logicalId);
            await write('model-manager.json',{disabledIds:[...next]});
            disabledModelIds=next;
        });
        managerWrites=operation.catch(()=>{});
        await operation;
        res.json({disabledIds:[...disabledModelIds]});
    }));
    app.get('/api/models', (_req, res) => res.json({ models: MODEL_REGISTRY,disabledIds:[...disabledModelIds] }));
    const narrationModels=async()=>speechModels(
        kieKey()?MODEL_REGISTRY.filter(m=>!m.unavailableReason&&!disabledModelIds.has(m.logicalId)&&m.mappings.some(p=>p.provider==='kie')):[],
        await macVoices().catch(()=>[]));
    const localNarration=(req:Request)=>{
        if(!isLocalProviderRequest(req)||req.res?.locals?.browserAccess||req.get('X-MediaKie-Workshop')!=='1')
            throw new ProviderError('Use narration settings in the local app.',403);
    };
    app.get('/api/narration',safe(async(req:Request,res:any)=>{
        localNarration(req);
        const saved=await read('narration.json',defaultNarrator);
        res.set('Cache-Control','no-store').json({profile:validNarrator(saved)?saved:defaultNarrator,models:await narrationModels()});
    }));
    app.put('/api/narration',safe(async(req:Request,res:any)=>{
        localNarration(req);
        const models=await narrationModels();
        if(!availableNarrator(req.body,models))throw Error('Check the narration and selected voice.');
        await write('narration.json',req.body);
        res.json({profile:req.body,models});
    }));
    installKieSelection(app,dataDir);
    installOpenCodeUpdates(app,dataDir);
    app.get("/api/providers/engine-updates",safe(async(req:any,res:any)=>res.json(await engineUpdates(req.query.refresh==="1",dataDir))));
    let catalogAccount = '';
    let catalogCache: KieCatalogCheck | undefined;
    let catalogRequest: Promise<KieCatalogCheck> | undefined;
    app.get('/api/providers/kie/catalog-updates', safe(async (req: any, res: any) => {
        const account = kieKey();
        if (!account) throw new ProviderError('Configure a Kie API key to check the live catalog.',401);
        if (catalogAccount !== account) {
            catalogAccount = account;
            catalogCache = undefined;
            catalogRequest = undefined;
        }
        if (catalogCache && req.query.refresh !== '1' && Date.now()-Date.parse(catalogCache.checkedAt) < 300000)
            return res.json(catalogCache);
        catalogRequest ??= Promise.all([adapters.kie.liveCatalog(),publicHighlights(req.query.refresh==='1')]).then(([rows,badges]) => {
            const models = kieCatalogModels(rows);
            if (!models.length) throw new ProviderError('Kie returned no recognized media models.',502);
            const supportedIds = [...new Set(MODEL_REGISTRY.filter(model => !model.unavailableReason)
                .flatMap(model => model.mappings.filter(mapping => mapping.provider === 'kie').map(mapping => mapping.modelId)))];
            const chatModels=kieCatalogModels(rows,'chat');
            applyHighlights([...models,...chatModels],badges);
            const result = {checkedAt:new Date().toISOString(),models,chatModels,supportedIds,badgesAvailable:!!badges};
            if (account === catalogAccount) catalogCache = result;
            return result;
        }).finally(() => {if (account === catalogAccount) catalogRequest = undefined;});
        return res.json(await catalogRequest);
    }));
    function choose(body: any) {
        const model = findModel(body.logicalModel);
        if (!model)
            throw new Error('Unknown logical model');
        if (model.unavailableReason) throw new Error(model.unavailableReason);
        if (disabledModelIds.has(model.logicalId)) throw new Error('This model is disabled in Settings → Model Manager. Enable it before generating.');
        if (!body.input || typeof body.input !== 'object' || Array.isArray(body.input))
            throw new Error('Settings must be an object');
        if (body.sourceDuration !== undefined && (typeof body.sourceDuration !== 'number' || !Number.isFinite(body.sourceDuration) || body.sourceDuration < 0))
            throw new Error('Invalid source duration');
        if (isHappyWan(model.id)) body.input=normalizeHappyWanInput(body.input);
        if (['wan/3-0-video','wan/3-0-video-prime'].includes(model.id) && typeof body.input.resolution==='string') body.input={...body.input,resolution:body.input.resolution.trim().toLowerCase()};
        const requestedPolicy = body.policy || config.policy;
        if (!['auto', 'manual', 'lowest-cost', 'preferred', 'fastest'].includes(requestedPolicy))
            throw new Error('Invalid routing policy');
        const mapping = routeProvider(model, body.input, requestedPolicy, body.provider || config.priority[0], enabled(), config.priority);
        validateParameters({ ...model, params: parametersFor(model, mapping.provider) }, body.input);
        if (mapping.provider === 'higgsfield' && mapping.modelId.startsWith('kling-video/') && (body.input.image_urls?.length > 1 || body.input.tail_image_url || body.input.aspect_ratio))
            throw new Error('Higgsfield Kling uses one input image and its aspect ratio; explicit ratio and last frame are unsupported');
        let sourceDuration=body.sourceDuration;
        if(model.id==='pixverse-v7/reference-to-video'&&body.input.reference_video_urls?.length){
            const clips=body.input.__sourceVideoMetadata;
            if(Array.isArray(clips)&&clips.length===body.input.reference_video_urls.length&&clips.every(c=>Number.isFinite(c?.duration)&&c.duration>=3&&c.duration<=30)){
                sourceDuration=clips.reduce((sum,c)=>sum+c.duration,0);
                if(sourceDuration>30.001)throw new Error('PixVerse V7 reference videos total at most 30 seconds.');
            }else sourceDuration=undefined;
        }
        const estimate = adapters[mapping.provider].estimate(model, body.input, body.sourceType, sourceDuration);
        return { model, mapping, estimate };
    }
    app.post('/api/generation/estimate', safe(async (req: any, res: any) => { const { mapping, estimate } = choose(req.body); res.json({ provider: mapping.provider, cost: estimate, policy: req.body.policy || config.policy }); }));
    app.post('/api/generation/jobs', safe(async (req: any, res: any) => {
        if (req.body.historyId) {
            const existing = jobs.find(j => j.historyId === req.body.historyId && j.projectId === req.body.projectId);
            if (existing)
                return res.json(existing);
        }
        const { model, mapping, estimate } = choose(req.body);
        const input = req.body.input;
        if (!model.allowsPromptlessGeneration && !String(input.prompt || (model.id==='ai-music-api/speech'?input.script:'') || '').trim() && !model.id.startsWith('veo/get-'))
            throw new Error('Prompt is required');
        if (!/^[a-zA-Z0-9_-]+$/.test(req.body.projectId || ''))
            throw new Error('Project is required');
        const sourceMediaUrls = req.body.sourceMediaUrls || [];
        if (!Array.isArray(sourceMediaUrls) || sourceMediaUrls.length > 100 || sourceMediaUrls.some((url: unknown) => typeof url !== 'string' || url.length > 500 || !/^\/(?:library\/[^/?#]+|projects\/[a-zA-Z0-9_-]+\/library\/[^/?#]+)$/.test(url)))
            throw new Error('Invalid local source media');
        const preparedInput = adapters[mapping.provider].prepare(model, input);
        if (config.spendCap !== null) {
            const reserved = jobs.reduce((sum, j) => sum + (j.finalCost?.usd ?? j.estimatedCost.usd ?? 0), 0);
            if (estimate.usd === null)
                throw new Error('Cannot enforce a spend cap with unknown pricing. Choose a model with verified pricing.');
            if (reserved + estimate.usd > config.spendCap)
                throw new Error('Local estimated spend cap reached');
        }
        const job: Job = { id: crypto.randomUUID(), historyId: typeof req.body.historyId === 'string' ? req.body.historyId : undefined, logicalModel: model.logicalId, provider: mapping.provider, mapping, prompt: input.prompt || '', settings: preparedInput, estimatedCost: estimate, taskId: '', status: 'queued', outputs: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), projectId: req.body.projectId };
        job.sourceMediaUrls = [...new Set<string>(sourceMediaUrls)];
        if (req.body.productionShotId !== undefined) {
            if (typeof req.body.productionShotId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(req.body.productionShotId)) throw new Error('Invalid production shot');
            job.productionShotId = req.body.productionShotId;
        }
        jobs.push(job);
        await saveJobs();
        await syncSeed(job);
        res.status(202).json(job);
        void tick();
    }));
    app.get('/api/generation/jobs', (_req, res) => res.json({ jobs }));
    app.get('/api/generation/jobs/:id', safe(async (req: any, res: any) => { const job = jobs.find(j => j.id === req.params.id); if (!job)
        return res.status(404).json({ error: 'Job not found' }); res.json(job); }));
    app.post('/api/generation/jobs/:id/hide', safe(async (req: any, res: any) => { const job = jobs.find(j => j.id === req.params.id); if (!job)
        return res.status(404).json({ error: 'Job not found' }); job.hidden = true; await saveJobs(); res.json({ ok: true }); }));
    app.post('/api/generation/jobs/:id/stop', safe(async (req: any, res: any) => {
        const job = jobs.find(j => j.id === req.params.id);
        if (!job)
            return res.status(404).json({ error: 'Job not found' });
        let remoteCanceled = false;
        if (job.taskId && ['queued', 'submitting', 'running', 'unknown'].includes(job.status) && adapters[job.provider].cancel) {
            try {
                await adapters[job.provider].cancel!(job);
                remoteCanceled = true;
            }
            catch {}
        }
        job.hidden = true;
        job.status = 'canceled';
        job.error = remoteCanceled ? 'Canceled by provider' : 'Stopped tracking locally';
        job.updatedAt = new Date().toISOString();
        await saveJobs();
        res.json({ ...job, remoteCanceled });
    }));
    app.post('/api/generation/jobs/:id/cancel', safe(async (req: any, res: any) => {
        const job = jobs.find(j => j.id === req.params.id);
        if (!job)
            return res.status(404).json({ error: 'Job not found' });
        if (job.status !== 'queued')
            throw new Error('Only queued jobs can be canceled');
        if (job.taskId) {
            const adapter = adapters[job.provider];
            if (!adapter.cancel)
                throw new Error('Provider cancellation is not supported');
            await adapter.cancel(job);
        }
        job.status = 'canceled';
        job.updatedAt = new Date().toISOString();
        await saveJobs();
        res.json(job);
    }));
    // Serial scheduler decisions prevent oversubscribing local/provider concurrency limits.
    let ticking = false;
    async function tick() {
        if (ticking)
            return;
        ticking = true;
        try {
            for (const job of jobs.filter(j => j.taskId && ['queued', 'running'].includes(j.status))) {
                try {
                    const result = await adapters[job.provider].poll(job, job.mapping);
                    if (job.status === 'canceled')
                        continue;
                    Object.assign(job, result, { taskId: job.taskId, updatedAt: new Date().toISOString() });
                    if(seedHooks&&isSeedJob(job)&&job.status==='completed'&&job.outputs.some(url=>/^https?:/i.test(url)))job.archivePending=true;
                    await saveJobs();
                    await syncSeed(job);
                }
                catch (e: any) {
                    job.error = e.message;
                    job.updatedAt = new Date().toISOString();
                    await saveJobs();
                }
            }
            for (const job of jobs.filter(j => !j.taskId && j.status === 'queued')) {
                if (job.status !== 'queued')
                    continue;
                const active = jobs.filter(j => ['submitting', 'unknown'].includes(j.status) || (j.taskId && ['queued', 'running'].includes(j.status)));
                if (active.length >= config.maxConcurrent || active.filter(j => j.provider === job.provider).length >= config.limits[job.provider])
                    continue;
                job.status = 'submitting';
                await saveJobs();
                try {
                    const result=await adapters[job.provider].submit(job.mapping, job.settings);
                    Object.assign(job,result);
                    if(seedHooks&&isSeedJob(job)&&result.status==='completed'&&job.outputs.some(url=>/^https?:/i.test(url)))job.archivePending=true;
                }
                catch (e: any) {
                    job.status = e instanceof ProviderError && e.status >= 400 && e.status < 500 ? 'failed' : 'unknown';
                    job.error = e.message;
                }
                job.updatedAt = new Date().toISOString();
                await saveJobs();
                await syncSeed(job);
            }
            for(const job of jobs.filter(j=>isSeedJob(j)&&j.status==='completed'&&!j.hidden&&j.outputs.some(url=>/^https?:/i.test(url))&&(!j.archiveRetryAt||j.archiveRetryAt<=Date.now())))await syncSeed(job);
        }
        catch (e) {
            console.error('Unable to persist generation queue', e instanceof Error ? e.message : 'Storage failure');
        }
        finally {
            ticking = false;
        }
    }
    const timer = setInterval(() => void tick(), 4000);
    timer.unref();
    void tick();
    if(seedHooks)for(const job of jobs.filter(j=>isSeedJob(j)&&!j.hidden))void seedHooks.sync(job).catch(error=>console.error('Seed3D history recovery failed:',error.message));
    app.post('/api/providers/higgsfield/upload', safe(async (req: any, res: any) => {
        const match = typeof req.body.dataUrl === 'string' && req.body.dataUrl.match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/);
        if (!match || !['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'audio/wav', 'audio/x-wav', 'video/mp4'].includes(match[1]))
            throw new Error('Unsupported Higgsfield input file');
        if (!hfKey())
            throw new ProviderError('Configure Higgsfield credentials', 401);
        const data = await responseJson(await fetch('https://api.higgsfield.ai/files/generate-upload-url', { method: 'POST', headers: { Authorization: `Key ${hfKey()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ content_type: match[1] }), redirect: 'error', signal: AbortSignal.timeout(30000) }));
        const target = await assertPublicUrl(data.upload_url);
        if (target.protocol !== 'https:')
            throw new Error('Upload URL must use HTTPS');
        const response = await fetch(target, { method: 'PUT', headers: data.upload_headers, body: Buffer.from(match[2], 'base64'), redirect: 'error', signal: AbortSignal.timeout(60000) });
        if (!response.ok)
            throw new ProviderError('Higgsfield media upload failed');
        await assertPublicUrl(data.public_url);
        res.json({ url: data.public_url });
    }));
    return {
        kieKey,
        narrationModels,
        openaiKey,
        elevenKey,
        hasSpendCap: () => config.spendCap !== null,
        seedJobForHistory: (projectId:string,historyId:string) => jobs.find(j=>isSeedJob(j)&&!j.hidden&&j.projectId===projectId&&(j.historyId||j.id)===historyId),
        hasActiveJobs: (projectId:string) => jobs.some(j=>j.projectId===projectId&&!j.hidden&&(['submitting','running','queued'].includes(j.status)||j.archivePending)),
        inputReferences: () => jobs.filter(j => !j.hidden).map(j => ({id:j.historyId || j.id, projectId:j.projectId, modelName:j.logicalModel, sourceMediaUrls:j.sourceMediaUrls})),
        hideProjectJobs: async (projectId: string, historyIds?: string[]) => {
            const selected = historyIds ? new Set(historyIds) : null;
            let changed = false;
            for (const job of jobs) {
                if (job.projectId !== projectId || job.hidden || (selected && !selected.has(job.historyId || job.id)))
                    continue;
                job.hidden = true;
                if (job.status === 'queued')
                    job.status = 'canceled';
                job.updatedAt = new Date().toISOString();
                changed = true;
            }
            if (changed)
                await saveJobs();
        },
        close: () => clearInterval(timer),
    };
}
