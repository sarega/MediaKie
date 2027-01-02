import {validateSceneSources} from './scene-sources';
import {validateMotionSources} from './motion-sources';
import {savedMotionAssets} from '../src/models/motionDocument';
import {stageAssets} from '../src/models/stageSpec';
import {poolFormats} from '../src/models/poolFormats';
import {downloadTickets} from './pool-download';
import {createRecoveryStore,installPoolRecovery,type PurgeExceptions} from './pool-recovery';
import {describePng,promptFromTags} from './media-prompt';
import {installPoolLinks} from './pool-links';
import {installPoolExport} from './pool-folders';
import {installPoolImport} from './media-pool';
import {binIndex,editPool,validateBins} from '../src/models/mediaBins';
import {getShootingCapability} from '../src/models/shootingModels';
import type {RemovedOutput} from './history-removals';
import {generationDate} from '../src/models/librarySort';
import {generationPrompt} from '../src/models/assetPrompt';
import {writeArchive} from './portable-zip';
import type {Express, Request, Response} from 'express';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash, randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ASSET_ROLES, localMediaUrls, bundleAssetIds, studioAssetIds, type ProductionAsset, type ProductionLibrary, type MediaLocation, type SharedAsset} from '../src/models/assets';
import {createSharedLibrary,sharedId} from './shared-library';
import {linkMedia, projectAssets, readLayers, UsageCheckIncomplete, withoutMembers} from './project-assets';
import {extractAudioFromVideo, findMediaBinary} from './media-audio';
import {assertGuideHistory} from '../src/models/guideData';
import {installWorkshopAnimatics} from './workshop-animatic';
import {installMotion} from './motion-render';
import {validateStudio} from '../src/models/production';
import {
  activeDesign, approveDesign, assertApprovalsUnchanged, designAssetIds, designRoles, designVersion,
  DESIGN_WIDTH, DESIGN_HEIGHT, type DesignRole,
} from '../src/models/workshopDesign';

const run = promisify(execFile);
export const MAX_IMPORT_BYTES = 250 * 1024 * 1024;
const formats: Record<string, {kind: ProductionAsset['kind']; ext: string}> = {
  'image/png': {kind: 'image', ext: 'png'}, 'image/jpeg': {kind: 'image', ext: 'jpg'},
  'image/webp': {kind: 'image', ext: 'webp'}, 'image/gif': {kind: 'image', ext: 'gif'},
  'video/mp4': {kind: 'video', ext: 'mp4'}, 'video/quicktime': {kind: 'video', ext: 'mov'},
  'video/webm': {kind: 'video', ext: 'webm'}, 'audio/mpeg': {kind: 'audio', ext: 'mp3'},
  'audio/wav': {kind: 'audio', ext: 'wav'}, 'audio/x-wav': {kind: 'audio', ext: 'wav'},
  'audio/ogg': {kind: 'audio', ext: 'ogg'}, 'audio/flac': {kind: 'audio', ext: 'flac'},
  'audio/mp4': {kind: 'audio', ext: 'm4a'},
};

class LibraryError extends Error {
  constructor(message: string, public status = 400) {super(message);}
}

// Inspect only the bounded header captured by the streaming upload or link
// scanner. GLB uses its declared size and its first JSON chunk.
function validPoolMedia(head:Buffer,mime:string,bytes:number){
  if(bytes<4)return false;
  const four=(offset:number)=>head.toString('latin1',offset,offset+4);
  switch(mime){
    case 'model/gltf-binary':return bytes>=24&&four(0)==='glTF'&&head.readUInt32LE(4)===2&&
      head.readUInt32LE(8)===bytes&&four(16)==='JSON'&&head.readUInt32LE(12)>=4&&head.readUInt32LE(12)+20<=bytes;
    case 'image/heic':case 'image/heif':case 'image/avif':
      return bytes>=16&&four(4)==='ftyp'&&(mime==='image/avif'?['avif','avis']:['heic','heix','heim','heis','hevc','hevx','mif1','msf1']).includes(four(8));
    case 'image/bmp':return bytes>=26&&head.toString('latin1',0,2)==='BM';
    case 'image/tiff':return bytes>=8&&['49492a00','4d4d002a','49492b00','4d4d002b'].includes(head.subarray(0,4).toString('hex'));
    case 'audio/aac':return bytes>=7&&head[0]===255&&(head[1]&0xf6)===0xf0;
    case 'audio/opus':return four(0)==='OggS';
    case 'audio/aiff':return four(0)==='FORM'&&['AIFF','AIFC'].includes(four(8));
    case 'video/x-msvideo':return four(0)==='RIFF'&&four(8)==='AVI ';
    case 'video/x-m4v':return validMedia(head,'video/mp4');
    case 'video/x-matroska':return validMedia(head,'video/webm');
    default:return validMedia(head,mime);
  }
}

function validMedia(buffer: Buffer, mime: string) {
  const head = buffer.subarray(0, 16);
  if (mime === 'image/png') return head.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (mime === 'image/jpeg') return head[0] === 255 && head[1] === 216 && head[2] === 255;
  if (mime === 'image/gif') return /^GIF8[79]a/.test(head.toString('ascii'));
  if (mime === 'image/webp') return head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP';
  if (mime === 'video/webm') return head.subarray(0, 4).equals(Buffer.from([26,69,223,163]));
  if (['video/mp4', 'video/quicktime', 'audio/mp4'].includes(mime)) return head.toString('ascii', 4, 8) === 'ftyp';
  if (mime === 'audio/ogg') return head.toString('ascii', 0, 4) === 'OggS';
  if (mime === 'audio/flac') return head.toString('ascii', 0, 4) === 'fLaC';
  if (mime === 'audio/wav' || mime === 'audio/x-wav') return head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WAVE';
  if (mime === 'audio/mpeg') return head.toString('ascii', 0, 3) === 'ID3' || head[0] === 255 && (head[1] & 224) === 224;
  return false;
}

const urlsFromLog = (log: any): string[] => [...new Set<string>([log?.mediaUrl, ...(Array.isArray(log?.mediaUrls) ? log.mediaUrls : [])].filter(url => typeof url === 'string' && url))];
const generatedId = (logId: string, index: number) => `g_${createHash('sha256').update(`${logId}:${index}`).digest('hex').slice(0, 32)}`;

type Project = {id:string; name:string};
type Dependencies = {
  scratch?: () => string|undefined;
  projectDir: (id: string) => string;
  sharedDir: string;
  listProjects: (strict?:boolean) => Promise<Project[]>;
  libraryDir: (id: string) => string;
  libraryUrl: (id: string, filename: string) => string;
  projectId: (raw: unknown) => string | null;
  readHistory: (id: string) => Promise<any[]>;
  writeHistoryFile: (id: string, logs: any[], removed?:RemovedOutput[]) => Promise<void>;
  lock: <T>(id: string, task: () => Promise<T>) => Promise<T>;
  resolveFile: (url: string, id: string) => string | null;
  hideJobs: (id: string, logIds: string[]) => Promise<void>;
  inputReferences: () => Promise<any[]>;
  fetchRemote?: (url: string) => Promise<{buffer: Buffer; contentType?: string}>;
};

function generationName(log:any, index:number, count:number) {
  const suffix=count>1?' · '+(index+1):'';
  const legacy=(log.modelName||'Generation')+suffix;
  const prompt=[log.prompt,log.settingsSnapshot?.prompt,log.enhancedPrompt]
    .find(value=>typeof value==='string'&&value.trim())?.trim() || '';
  const text=prompt.replace(/https?:\/\/\S+|data:\S+/gi,' ').replace(/\s+/g,' ').trim()
    .replace(/^(?:please\s+)?(?:generate|create|make|draw)\s+(?:an?\s+)?(?:image|video|photo|picture|clip)\s+of\s+/i,'')
    .replace(/^(?:สร้าง|วาด)(?:ภาพ|รูป|วิดีโอ|คลิป)(?:ของ)?\s*/u,'');
  const title=Array.from(text.split(/[。!?\n]|[.,;]\s/u)[0].trim()).slice(0,60).join('').trim();
  return {legacy,name:title?title+suffix:legacy};
}

export function installProductionLibrary(app: Express, d: Dependencies) {
  const shared = createSharedLibrary(d.sharedDir,d.resolveFile);
  app.use('/shared-library',express.static(shared.mediaDir,{dotfiles:'deny',index:false}));
  const fileFor = (id: string) => path.join(d.projectDir(id), 'production.json');
  const read = async (id: string): Promise<ProductionLibrary> => {
    let raw: string;
    try {raw = await fs.readFile(fileFor(id), 'utf8');}
    catch (error: any) {if (error.code === 'ENOENT') return {schemaVersion: 1, revision: 0, assets: []}; throw error;}
    let data: ProductionLibrary;
    try {data = JSON.parse(raw);} catch {throw new LibraryError('Production library is unreadable. Original file retained; restore a backup before editing.', 500);}
    if (data.schemaVersion !== 1 || !Number.isSafeInteger(data.revision) || data.revision < 0 || !Array.isArray(data.assets) ||
      data.assets.some(a => !a || typeof a.id !== 'string' || typeof a.name !== 'string' || typeof a.url !== 'string' || !['image','video','audio','archive'].includes(a.kind) || !['imported','generated'].includes(a.source) || !ASSET_ROLES.includes(a.role) || !Array.isArray(a.tags) || a.tags.some(t => typeof t !== 'string') || !a.metadata || typeof a.metadata !== 'object') ||
      new Set(data.assets.map(a => a.id)).size !== data.assets.length) {
      throw new LibraryError('Unsupported or invalid production library. Original file retained.', 500);
    }
    try{validateSceneSources(data);}catch{throw new LibraryError('Invalid 3D source. Original file retained.',500);}
    try{validateMotionSources(data);}catch{throw new LibraryError('Invalid Motion source. Original file retained.',500);}
    try{validateBins(data);}catch{throw new LibraryError('Invalid media folders. Original file retained.',500);}
    if (data.detachedOutputs !== undefined && (!Array.isArray(data.detachedOutputs) ||
      data.detachedOutputs.some(entry => typeof entry?.logId !== 'string' || typeof entry?.url !== 'string')))
      throw new LibraryError('Invalid detached output records. Original file retained.',500);
    if (data.studio) {try {validateStudio(data.studio, data.assets);} catch {throw new LibraryError('Invalid studio metadata. Original file retained.',500);}}
    return data;
  };
  const takePrompts=(current:ProductionLibrary,byId:Map<string,ProductionAsset>)=>{
    // Preserve the text needed by the Library after transfer. Never copy provider settings.
    const takes=current.studio?.shootingTakes;
    if(takes){
      const snapshots=new Map(takes.snapshots.map(s=>[s.snapshotId,s]));
      const seenOutputs=new Set<string>();
      for(const job of takes.jobs){
        const shot=snapshots.get(job.snapshotId);
        if(!shot)continue;
        for(const key of job.outputAssetIds){
          const item=byId.get(key);
          if(!item||seenOutputs.has(key))continue;
          seenOutputs.add(key);
          const saved=item.generationPrompt;
          const direction=shot.directionText||saved?.direction;
          const submitted=shot.compiledPrompt||saved?.submitted;
          if((direction||submitted)&&(direction!==saved?.direction||submitted!==saved?.submitted)){
            byId.set(key,{...item,generationPrompt:{original:saved?.original||'',direction,submitted}});
          }
        }
      }
    }
  };
  const writeCatalog = async (id: string, data: ProductionLibrary) => {
    // Every path (including Pool moves and history removal) must leave the
    // next catalog readable before the atomic replacement.
    if(data.motionSources?.length||data.sceneSources?.length){
      try{validateMotionSources(data);validateSceneSources(data);}
      catch{throw new LibraryError('This edit would invalidate a saved Motion or 3D source.',409);}
    }
    if(data.studio?.shootingTakes?.jobs.length){
      const byId=new Map(data.assets.map(a=>[a.id,a]));
      takePrompts(data,byId);
      data={...data,assets:[...byId.values()]};
    }
    const temporary = `${fileFor(id)}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify(data, null, 2), {mode: 0o600});
      await fs.rename(temporary, fileFor(id));
    } finally {await fs.unlink(temporary).catch(() => {});}
  };
  const pendingTakeMedia=(data:ProductionLibrary)=>new Set(data.studio?.shootingTakes?.jobs
    .filter(j=>j.status!=='inserted'&&j.status!=='failed')
    .flatMap(j=>[j.requestId,...j.outputAssetIds]));
  // A partial MP4 can be replaced atomically when its download completes.
  // Keep its Project identity, but do not link the partial file as an
  // immutable Shared master. Existing masters still receive full checks.
  const syncMedia=(id:string,data:ProductionLibrary,pending=pendingTakeMedia(data))=>
    shared.sync(id,pending.size ? data.assets.filter(a=>
      a.kind!=='video' || a.source!=='generated' || a.metadata.duration>0 ||
      !(pending.has(a.id)||pending.has(a.generationLogId))) : data.assets);
  const write = async (id: string, data: ProductionLibrary, pending?:Set<string>) => {
    await syncMedia(id,data,pending);
    await writeCatalog(id,data);
  };
  const localFile = (url: string, id: string) => {
    const file = d.resolveFile(url, id);
    if (!file || path.dirname(file) !== d.libraryDir(id)) return null;
    return file;
  };
  const metadata = async (file: string, mimeType?: string,capture?:(value:ProductionAsset['generationPrompt'])=>void): Promise<ProductionAsset['metadata']> => {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new LibraryError('A regular local media file is required');
    const result: ProductionAsset['metadata'] = {bytes: stat.size, ...(mimeType ? {mimeType} : {})};
    if(mimeType==='model/gltf-binary')return result;
    try {
      const binary = process.env.FFPROBE_PATH || (await fs.access('/opt/homebrew/bin/ffprobe').then(() => '/opt/homebrew/bin/ffprobe').catch(() => 'ffprobe'));
      const fields='prompt,original_prompt,submitted_prompt,generation_prompt,positive_prompt,shot_direction';
      const tags=capture&&mimeType!=='image/png'?':format_tags='+fields+':stream_tags='+fields:'';
      const {stdout} = await run(binary, ['-v','error','-protocol_whitelist','file,pipe','-show_entries','stream=codec_type,codec_name,width,height,avg_frame_rate:format=duration'+tags,'-of','json',file], {timeout: 10000, maxBuffer: 128 * 1024});
      const info = JSON.parse(stdout);
      const video = info.streams?.find((s: any) => s.codec_type === 'video');
      if(tags&&capture)capture(promptFromTags(info.format?.tags)??promptFromTags(video?.tags));
      if (Number.isFinite(video?.width)) result.width = video.width;
      if (Number.isFinite(video?.height)) result.height = video.height;
      const [frames,seconds]=String(video?.avg_frame_rate||'').split('/').map(Number);
      const fps=frames/seconds;
      if(Number.isFinite(fps)&&fps>0)result.fps=fps;
      const codec=video?.codec_name||info.streams?.find((s:any)=>s.codec_type==='audio')?.codec_name;
      if(typeof codec==='string')result.codec=codec;
      if (Number.isFinite(Number(info.format?.duration))) result.duration = Number(info.format.duration);
    } catch {} // Metadata is optional; original media remains usable without ffprobe.
    return result;
  };
  const describe=async(file:string,mime:string)=>{
    if(mime==='image/png')return describePng(file).catch(()=>{throw new LibraryError('Unsupported or invalid media.',422);});
    let generationPrompt:ProductionAsset['generationPrompt'];
    const properties=await metadata(file,mime,p=>{generationPrompt=p;});
    return {metadata:properties,...(generationPrompt&&{generationPrompt})};
  };
  // Called inside the shared project lock; generated assets reference existing files, never copy them.
  const reconcile = async (id: string) => {
    const current = await read(id);
    const byId = new Map(current.assets.map(a => [a.id, a]));
    const byLog=new Map<string,Map<string,ProductionAsset>>();
    for(const asset of current.assets){
      if(!asset.generationLogId)continue;
      const outputs=byLog.get(asset.generationLogId)??new Map<string,ProductionAsset>();
      outputs.set(asset.url,asset);
      byLog.set(asset.generationLogId,outputs);
    }
    let changed = false;
    const waitingForVideo=pendingTakeMedia(current);
    const detached=new Set(current.detachedOutputs?.map(item=>JSON.stringify([item.logId,item.url])));
    for (const log of await d.readHistory(id)) {
      if (log.status !== 'success' || !['image','video','audio','archive'].includes(log.type) || typeof log.id !== 'string') continue;
      if(log.type==='video' && waitingForVideo.has(log.settingsSnapshot?.requestId))waitingForVideo.add(log.id);
      const outputs=urlsFromLog(log);
      const createdAt=generationDate(log);
      for (const [index, url] of outputs.entries()) {
        if(detached.has(JSON.stringify([log.id,url])))continue;
        const matching = byLog.get(log.id)?.get(url);
        let outputIndex = index;
        while (!matching && byId.has(generatedId(log.id, outputIndex))) outputIndex++;
        const assetId = matching?.id || generatedId(log.id, outputIndex);
        const existing = byId.get(assetId);
        const {legacy,name}=generationName(log,index,outputs.length);
        const prompt=existing?.generationPrompt??generationPrompt(log);
        if (existing?.url === url) {
          const nextName=!existing.customName && existing.name===legacy ? name : existing.name;
          if(existing.source==='generated'){
            // A first probe can race the local download. Re-probe only an
            // unfinished take with no usable duration, keeping its asset ID.
            const file=existing.kind==='video' && !existing.metadata.duration &&
              (waitingForVideo.has(log.id)||waitingForVideo.has(assetId))
              ? localFile(url,id) : null;
            const probed=file?await metadata(file).catch(()=>undefined):undefined;
            const details=probed?.duration?{...existing.metadata,...probed}:existing.metadata;
            const metadataChanged=details!==existing.metadata || nextName!==existing.name || existing.modelName!==log.modelName || prompt!==existing.generationPrompt;
            if(metadataChanged||createdAt&&existing.createdAt!==createdAt){
              byId.set(assetId,{...existing,metadata:details,createdAt:createdAt||existing.createdAt,name:nextName,modelName:log.modelName,generationPrompt:prompt});
            }
            // Browsing Shared must not invalidate a saved edit in another
            // project just to correct the display time of an older output.
            if(metadataChanged)changed=true;
          }
          continue;
        }
        const file = localFile(url, id);
        const info = file ? await metadata(file).catch(() => ({})) : {};
        byId.set(assetId, {...existing, id: assetId, generationPrompt:prompt, name: existing?.name || name, modelName:log.modelName, kind: log.type, role: existing?.role || (log.type === 'video' ? 'video' : log.modelId==='ace-music-v1-flash/song-generate'?'music':'other'), tags: existing?.tags || [], url, source: 'generated', createdAt, generationLogId: log.id, outputIndex: existing?.outputIndex ?? outputIndex, metadata: info});
        changed = true;
      }
    }
    // A read can derive prompt text but must not make an unrelated Studio save stale.
    takePrompts(current,byId);
    const next = {...current, revision: current.revision + Number(changed), assets: [...byId.values()]};
    if (!changed) {
      try {await fs.access(fileFor(id)); await syncMedia(id,next,waitingForVideo);} catch (e:any) {if(e.code!=='ENOENT')throw e;await write(id,next,waitingForVideo);}
      return next;
    }
    await write(id, next,waitingForVideo);
    return next;
  };
  const assertRevision = (data: ProductionLibrary, revision: unknown) => {
    if (revision !== data.revision) throw new LibraryError('Library changed in another tab. Reload the library and try again; your edit has not been saved.', 409);
  };
  // Existing Activity/clear routes remove their generated catalog entries, but retain independently imported files.
  const removeHistoryAssets = async (id: string, removed: any[], remaining: any[], projects: Project[]) => {
    const data = await reconcile(id);
    const ids = new Set(removed.map(log => log.id));
    const assets = data.assets.filter(a => a.generationLogId && ids.has(a.generationLogId));
    assertStudioUnused(data, assets);
    const candidates = [...assets, ...removed.flatMap(log => urlsFromLog(log).map(url => ({url} as ProductionAsset)))];
    const references=(await d.inputReferences()).filter(log => log.projectId !== id || !ids.has(log.id));
    await manager.assertRemovable(id,data,projects,candidates.filter(item=>localFile(item.url,id)),[...remaining,...references]);
    const next = {...data, revision: data.revision + 1, assets: data.assets.filter(a => !a.generationLogId || !ids.has(a.generationLogId))};
    if(data.detachedOutputs)next.detachedOutputs=data.detachedOutputs.filter(o=>!ids.has(o.logId));
    if (assets.length || next.detachedOutputs?.length!==data.detachedOutputs?.length) await write(id, next);
    return next.assets.map(a => a.url);
  };
  const protectedUrls = async (id: string) => (await read(id)).assets.map(a => a.url);
  const assertStudioUnused = (data: ProductionLibrary, assets: ProductionAsset[]) => {
    const drafts = new Set(designAssetIds(data.studio?.development));
    if (assets.some(a => drafts.has(a.id))) throw new LibraryError('This image is used in Workshop. Remove the design references first.', 409);
    const used = new Set([...studioAssetIds(data.studio),...bundleAssetIds(data.studio),...savedMotionAssets(data),
      ...data.sceneSources?.flatMap(s=>s.spec.preset==='camera'?stageAssets(s.spec):[])??[]]);
    const pendingOutputs=new Set(data.studio?.shootingTakes?.jobs.map(j=>j.requestId));
    if (assets.some(a => used.has(a.id)||a.generationLogId&&pendingOutputs.has(a.generationLogId))) throw new LibraryError('Media is used by the Board or saved sequence, including Shooting bundles. Remove its references there first.', 409);
  };

  const route = (handler: (req: Request, res: Response, id: string) => Promise<unknown>) => async (req: Request, res: Response) => {
    try {
      const id = d.projectId(req.params.projectId);
      if (!id) throw new LibraryError('Invalid project id');
      await fs.access(path.join(d.projectDir(id), 'project.json')).catch(() => {throw new LibraryError('Project not found', 404);});
      await handler(req, res, id);
    } catch (error: any) {
      res.status(error.status || 500).json({
        error: error.status ? error.message : 'Unable to update production library. Original metadata retained.',
        ...(error.status===410&&{missingAssetIds:error.missingAssetIds}),
      });
    }
  };
  const poolStore={...d,route,read,reconcile,write,assertRevision,metadata,describe,validMedia:validPoolMedia,formats:poolFormats};
  installPoolImport(app,poolStore);
  installPoolExport(app,poolStore);
  const poolLinks=installPoolLinks(app,{...poolStore,writeCatalog});
  const recovery=createRecoveryStore(d.sharedDir);
  const manager=projectAssets({...d,shared,read,reconcile,writeCatalog,recovery});
  app.get('/api/projects/:projectId/assets/manager',route(async(_req,res,id)=>{
    res.set('Cache-Control','no-store').json(await manager.manager(id));
  }));
  app.post('/api/projects/:projectId/assets/restore-link',route(async(req,res,id)=>{
    res.json(await manager.restore(id,req.body));
  }));
  app.post('/api/projects/:projectId/assets/transfer',route(async(req,res,id)=>{
    res.json(await manager.transfer(id,req.body));
  }));

  app.post('/api/projects/:projectId/pool/edit',route(async(req,res,id)=>{
    res.json(await d.lock(id,async()=>{
      const data=await reconcile(id);
      assertRevision(data,req.body?.revision);
      let next:ProductionLibrary;
      try{next=editPool(data,req.body,randomUUID);}catch(e:any){throw new LibraryError(e.message);}
      await writeCatalog(id,next);
      return next;
    }));
  }));

  const scanUnusedShared = async (lockedProjects?:Project[]) => {
    const projects = lockedProjects ?? await d.listProjects(true);
    const references = await d.inputReferences();
    const names = new Map(projects.map(project => [project.id, project.name]));
    const activeSharedIds = await recovery.held();
    const historyIds=new Map<string,Set<string>>();
    const candidates:string[]=[];
    const signature=(key:string,stat:import('node:fs').Stats)=>JSON.stringify([key,stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs,stat.nlink]);
    const activeSharedUrls = new Set<string>();
    const sharedUrlRe = /\/shared-library\/(shared_[a-f0-9]{64})\.[a-z0-9]{1,10}/g;
    const collectSharedUrlsFromText = (text: string) => {
      sharedUrlRe.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = sharedUrlRe.exec(text))) {
        activeSharedUrls.add(match[0]);
        activeSharedIds.add(match[1]);
      }
    };

    for (const project of projects) {
      let catalog: ProductionLibrary;
      try {
        catalog = lockedProjects ? await reconcile(project.id) : await d.lock(project.id, () => reconcile(project.id));
      } catch (error: any) {
        throw new LibraryError(
          `Cannot safely scan shared library because active project "${project.name}" could not be read: ${error?.message || 'Library unavailable'}`,
          409,
        );
      }
      for (const item of catalog.assets) {
        activeSharedIds.add(sharedId(project.id, item));
        if (item.globalAssetId) activeSharedIds.add(item.globalAssetId);
        if (typeof item.url === 'string' && item.url.startsWith('/shared-library/')) {
          activeSharedUrls.add(item.url);
        }
      }
      const history=await d.readHistory(project.id);
      historyIds.set(project.id,new Set(history.map(log=>log.id)));
      collectSharedUrlsFromText(JSON.stringify(history));
      // Keep an attached master while a historical bundle is waiting for a
      // local relink. Both dry-run and the pre-delete rescan use this set.
      for(const s of catalog.studio?.shootingTakes?.snapshots??[]){
        for(const id of s.bundle?.sharedAssetIds??[])activeSharedIds.add(id);
      }
      collectSharedUrlsFromText(JSON.stringify(catalog));
      collectSharedUrlsFromText(JSON.stringify(await readLayers(d.projectDir(project.id))));
    }

    if (references.length) collectSharedUrlsFromText(JSON.stringify(references));

    const allShared = await shared.list();
    const indexedMediaNames = new Set<string>();
    const unused: Array<SharedAsset & { sizeBytes: number; fileExists: boolean }> = [];
    let inUseCount = 0;
    let totalUnusedBytes = 0,missingCount=0;

    for (const asset of allShared) {
      const file = shared.localPath(asset);
      if (file) indexedMediaNames.add(path.basename(file));
      const inUse = !!(asset.generationLogId&&historyIds.get(asset.originProjectId)?.has(asset.generationLogId)) ||
        activeSharedIds.has(asset.id) || (typeof asset.url === 'string' && activeSharedUrls.has(asset.url));
      if (inUse) {
        inUseCount++;
        continue;
      }
      const stat = file ? await fs.lstat(file).catch(() => null) : null;
      const fileExists = Boolean(stat?.isFile() && !stat.isSymbolicLink());
      if(!fileExists||!asset.available||!stat){missingCount++;continue;}
      candidates.push(signature(asset.id+'|'+asset.name,stat));
      const sizeBytes = stat.nlink===1 ? stat.size : 0;
      totalUnusedBytes += sizeBytes;
      unused.push({
        ...asset,
        originProjectName: names.get(asset.originProjectId) || asset.originProjectName,
        sizeBytes,
        fileExists,
      });
    }

    const mediaFiles = await shared.listMediaFiles();
    const orphanFiles: Array<{ filename: string; sizeBytes: number }> = [];
    let orphanFilesBytes = 0;
    for (const filename of mediaFiles) {
      if (indexedMediaNames.has(filename)) continue;
      const url = '/shared-library/' + filename;
      if (activeSharedUrls.has(url) || activeSharedIds.has(filename.split('.')[0])) continue;
      const stat = await fs.lstat(path.join(shared.mediaDir, filename)).catch(() => null);
      if (!stat?.isFile() || stat.isSymbolicLink()) continue;
      candidates.push(signature(filename,stat));
      const sizeBytes=stat.nlink===1?stat.size:0;
      orphanFilesBytes += sizeBytes;
      orphanFiles.push({ filename, sizeBytes });
    }

    return {
      scannedAt: new Date().toISOString(),
      scanVersion:createHash('sha256').update(JSON.stringify(candidates.sort())).digest('hex'),missingCount,
      activeProjectCount: projects.length,
      activeProjects: projects.map(p => ({ id: p.id, name: p.name })),
      totalSharedCount: allShared.length,
      inUseCount,
      unusedCount: unused.length,
      totalUnusedBytes,
      orphanFilesCount: orphanFiles.length,
      orphanFilesBytes,
      orphanFiles,
      unused,
    };
  };

  app.get('/api/shared-library',async(_req,res)=>{
    try {
      const {projects,incomplete}=await manager.browseProjects();
      let usageIncomplete=incomplete;
      const warnings:string[]=[];
      const memberships:Record<string,string[]>=Object.create(null);
      const locations:Record<string,MediaLocation[]>=Object.create(null);
      for(const project of projects) {
        try{
          const {data:catalog,incomplete}=await d.lock(project.id,()=>manager.browseCatalog(project.id));
          if(incomplete)usageIncomplete=true;
          const tree=binIndex(catalog.bins);
          for(const a of catalog.assets){
            (locations[sharedId(project.id,a)]??=[]).push({projectId:project.id,assetId:a.id,name:a.name,filename:a.originalFilename,
              path:tree.label(a.binId??''),folderDate:tree.byId.get(a.binId??'')?.createdAt,addedAt:a.addedAt,
              modifiedAt:a.modifiedAt,keep:a.keep,poolOrder:a.poolOrder});
          }
          for(const key of new Set(catalog.assets.map(a=>sharedId(project.id,a))))
            (memberships[key]??=[]).push(project.id);
          await readLayers(d.projectDir(project.id));
        }
        catch(error:any){
          usageIncomplete=true;
          if(!(error instanceof UsageCheckIncomplete))warnings.push(project.name+': '+(error.message||'Library unavailable'));
        }
      }
      const names=new Map(projects.map(project=>[project.id,project.name]));
      const hidden=await recovery.held(undefined,true);
      const assets=(await shared.list()).filter(a=>!hidden.has(a.id)||memberships[a.id]?.length);
      res.json({assets:assets.map(asset=>({...asset,originProjectName:names.get(asset.originProjectId)||asset.originProjectName})),warnings,usageIncomplete,memberships,locations,projects:projects.map(({id,name})=>({id,name}))});
    }catch(error:any){res.status(500).json({error:error.message||'Unable to load shared library'});}
  });
  app.get('/api/shared-library/unused', async (_req, res) => {
    try {
      const report = await scanUnusedShared();
      res.json(report);
    } catch (error: any) {
      res.status(error?.status || 500).json({ error: error?.message || 'Unable to scan unused shared assets' });
    }
  });
  app.post('/api/shared-library/cleanup', async (req, res) => {
    try {
      const rawIds: unknown = req.body?.assetIds;
      const includeOrphanFiles = req.body?.includeOrphanFiles===true;
      const requestedIds = Array.isArray(rawIds)
        ? [...new Set(rawIds.filter((v): v is string => typeof v === 'string' && /^shared_[a-f0-9]{64}$/.test(v)))]
        : [];
      if (!requestedIds.length && !includeOrphanFiles) {
        return res.status(400).json({ error: 'Select at least one unused shared asset to remove.' });
      }
      await manager.allLocked(async projects=>{
        // Re-scan active projects server-side before deleting to prevent any TOCTOU deletion of an in-use asset.
        const report = await scanUnusedShared(projects);
        const unusedIdSet = new Set(report.unused.map(a => a.id));
        const reviewed=new Set<string>(Array.isArray(req.body?.orphanNames)?req.body.orphanNames:[]);
        if(requestedIds.some(key=>unusedIdSet.has(key))||includeOrphanFiles){
          if(req.body?.scanVersion!==report.scanVersion||includeOrphanFiles&&!reviewed.size)
            throw new LibraryError('Selection has changed. Refresh the library.',409);
        }
        const removedIds: string[] = [];
        const skippedInUseIds: string[] = [];
        let freedBytes = 0;

        for (const id of requestedIds) {
          if (!unusedIdSet.has(id)) {
            skippedInUseIds.push(id);
            continue;
          }
          const result = await shared.purge(id);
          if (result.removed) {
            removedIds.push(id);
            freedBytes += result.freedBytes;
          }
        }

        let removedOrphanFilesCount = 0;
        if (includeOrphanFiles) {
          for (const orphan of report.orphanFiles) {
            if(!reviewed.has(orphan.filename))continue;
            const bytes = await shared.purgeOrphanFile(orphan.filename);
            if (bytes >= 0) {
              removedOrphanFilesCount++;
              freedBytes += bytes;
            }
          }
        }

        res.json({
          removedCount: removedIds.length,
          removedIds,
          skippedInUseIds,
          removedOrphanFilesCount,
          freedBytes,
        });
      });
    } catch (error: any) {
      res.status(error?.status || 500).json({ error: error?.message || 'Unable to clean up unused shared assets' });
    }
  });
  // Permanent removal is separate from detaching a member, including the last one.
  const assertSharedUnused = async (ids:Set<string>, references:any[], projects:Project[],except:PurgeExceptions={}) => {
    if(!ids.size)return;
    const held=await recovery.held(except.receipts);
    for(const id of ids)if(held.has(id))throw new LibraryError('Other recoverable entries still use this media.',409);
    const usesMaster=(value:string)=>{
      for(const match of value.matchAll(/\/shared-library\/(shared_[a-f0-9]{64})\./g))if(ids.has(match[1]))return true;
      return false;
    };
    if(references.some(log=>usesMaster(JSON.stringify(log))))
      throw new LibraryError('This shared file is still a generation input. Remove that reference first.',409);
    for(const project of projects){
      const catalog=await read(project.id).catch(()=>{throw new UsageCheckIncomplete();});
      if(catalog.assets.some(item=>ids.has(sharedId(project.id,item))&&!(except.projectId===project.id&&except.members?.has(item.id))))
        throw new LibraryError('Media is still in a project. Remove it from all projects first.',409);
      const layers=JSON.stringify(await readLayers(d.projectDir(project.id)));
      if(catalog.studio?.shootingTakes?.snapshots.some(s=>s.bundle?.sharedAssetIds?.some(key=>ids.has(key))) ||
        usesMaster(JSON.stringify(catalog)) || usesMaster(layers))
        throw new LibraryError('This shared file is used directly in “'+project.name+'”. Remove its references first.',409);
    }
  };
  installPoolRecovery(app,{...poolStore,shared,recovery,manager,writeCatalog,assertSharedUnused});
  app.delete('/api/shared-library/:assetId',async(req,res)=>{
    try {
      await manager.allLocked(async projects=>{
        const asset=await shared.read(req.params.assetId);
        if(!asset)return res.status(404).json({error:'Shared asset not found'});
        await assertSharedUnused(new Set([asset.id]),await d.inputReferences(),projects);
        if(!await shared.remove(asset.id))return res.status(404).json({error:'Shared asset not found'});
        res.json({removed:true});
      });
    }catch(error:any){res.status(error.status||500).json({error:error.status?error.message:'Unable to delete the shared asset'});}
  });
  app.patch('/api/shared-library/:assetId',async(req,res)=>{
    try {
      const {name,role,tags}=req.body||{};
      if(typeof name!=='string'||!name.trim()||name.length>200||!ASSET_ROLES.includes(role)||!Array.isArray(tags)||tags.length>30||tags.some(t=>typeof t!=='string'||!t.trim()||t.length>60))throw new LibraryError('Enter a name, valid role and up to 30 tags');
      const next=await shared.update(req.params.assetId,{name:name.trim(),role,tags:[...new Set<string>(tags.map(t=>t.trim()))]});
      if(!next)throw new LibraryError('Shared asset not found',404);
      res.json(next);
    }catch(error:any){res.status(error.status||500).json({error:error.message||'Unable to update shared asset'});}
  });
  app.post('/api/projects/:projectId/assets/attach-shared',route(async(req,res,id)=>{
    const ids:unknown=req.body?.assetIds;
    if(!Array.isArray(ids)||!ids.length||ids.length>500||ids.some(v=>typeof v!=='string'))throw new LibraryError('Select 1–500 shared assets');
    res.json(await d.lock(id,async()=>{
      const data=await reconcile(id);
      const binId=req.body?.binId??'';
      if(binId!==''&&!binIndex(data.bins).byId.has(binId))throw new LibraryError('Folder not found. Refresh the library.',409);
      if(req.body?.revision!==undefined)assertRevision(data,req.body.revision);
      const additions:ProductionAsset[]=[];
      const attached:Record<string,string>={};
      const created:string[]=[];
      try {
        const byShared=new Map(data.assets.map(asset=>[sharedId(id,asset),asset]));
        for(const globalId of new Set<string>(ids)) {
          const present=byShared.get(globalId);
          if(present){attached[globalId]=present.id;continue;}
          const master=await shared.read(globalId);
          const source=master&&shared.localPath(master);
          if(!master||!source)throw new LibraryError('Shared asset is missing local media',404);
          const filename='shared-'+randomUUID()+path.extname(source);
          const target=path.join(d.libraryDir(id),filename);
          if(!(await fs.lstat(source)).isFile())throw new LibraryError('Shared media is not a regular file');
          await linkMedia(source,target);created.push(target);
          const {originProjectId,originProjectName,originAssetId,available,catalogOverride,generationLogId,outputIndex,cameraTake,...fields}=master;
          const asset:ProductionAsset={...fields,binId,addedAt:new Date().toISOString(),id:'a_'+randomUUID(),globalAssetId:globalId,url:d.libraryUrl(id,filename),source:'imported'};
          attached[globalId]=asset.id;additions.push(asset);
        }
        const next=additions.length?{...data,revision:data.revision+1,assets:[...additions,...data.assets]}:data;
        if(additions.length)await write(id,next);
        return {...next,attached};
      }catch(error){for(const file of created)await fs.unlink(file).catch(()=>{});throw error;}
    }));
  }));
  app.get('/api/projects/:projectId/production/assets/:assetId/metadata',route(async(req,res,id)=>{
    const asset=(await read(id)).assets.find(a=>a.id===req.params.assetId);
    const file=asset&&localFile(asset.url,id);
    if(!asset||!file)throw new LibraryError('Local asset not found',404);
    res.json(await metadata(file,asset.metadata.mimeType));
  }));
  app.get('/api/projects/:projectId/production', route(async (_req, res, id) => {
    const {data}=await d.lock(id, () => manager.browseCatalog(id));
    res.json(data);
  }));
  // Both interactive edits and the first Workshop publish can introduce
  // session/shooting metadata. Preserve each pre-migration backup only once.
  const backupStudio=async(id:string,data:ProductionLibrary,sessions=true,shooting=true)=>{
    for(const name of [sessions&&'sessions',shooting&&'shooting'].filter(Boolean)){
      try{
        await fs.writeFile(path.join(d.projectDir(id),'production.before-'+name+'.json'),JSON.stringify(data),{flag:'wx',mode:0o600});
      }catch(error:any){if(error.code!=='EEXIST')throw error;}
    }
  };
  installWorkshopAnimatics(app,{route,lock:d.lock,reconcile,write,backup:backupStudio,scratch:d.scratch??(()=>undefined),libraryDir:d.libraryDir,libraryUrl:d.libraryUrl});
  installMotion(app,{resolveFile:d.resolveFile,route,lock:d.lock,reconcile,write,scratch:d.scratch,libraryDir:d.libraryDir,libraryUrl:d.libraryUrl});
  app.put('/api/projects/:projectId/studio', route(async (req, res, id) => {
    res.json(await d.lock(id, async () => {
      const data = await reconcile(id); assertRevision(data, req.body?.revision);
      try {
        validateStudio(req.body?.studio, data.assets);
        assertApprovalsUnchanged(data.studio?.development, req.body.studio.development);
        assertGuideHistory(data.studio,req.body.studio);
      } catch (error: any) {throw new LibraryError(error.message);}
      const incoming:ProductionLibrary['studio']=req.body.studio;
      await backupStudio(id,data,!!(incoming.sequence.session||incoming.savedSequences?.some(s=>s.sequence.session)),
        !!(incoming.shootingTakes||incoming.sequence.shooting||incoming.savedSequences?.some(s=>s.sequence.shooting)));
      const next = {...data, revision:data.revision + 1, studio:req.body.studio};
      await write(id,next); return next;
    }));
  }));
  app.patch('/api/projects/:projectId/assets/:assetId', route(async (req, res, id) => {
    res.json(await d.lock(id, async () => {
      const data = await reconcile(id); assertRevision(data, req.body?.revision);
      const asset = data.assets.find(a => a.id === req.params.assetId);
      if (!asset) throw new LibraryError('Asset not found', 404);
      const {name, role, tags} = req.body || {};
      if (typeof name !== 'string' || !name.trim() || name.length > 200 || !ASSET_ROLES.includes(role) || !Array.isArray(tags) || tags.length > 30 || tags.some(t => typeof t !== 'string' || !t.trim() || t.length > 60)) throw new LibraryError('Enter a name (1–200 characters), valid role and up to 30 tags (60 characters each)');
      const next = {...data, revision: data.revision + 1, assets: data.assets.map(a => a.id === asset.id ? {...a, name: name.trim(), modifiedAt:new Date().toISOString(), customName:a.customName||name.trim()!==a.name, role, tags: [...new Set<string>(tags.map(t => t.trim()))]} : a)};
      await write(id, next); return next;
    }));
  }));
  // Store composer sources without duplicating them in the visible asset catalog.
  const archiveFormats = {...formats,
    'image/bmp':{kind:'image',ext:'bmp'}, 'image/tiff':{kind:'image',ext:'tiff'},
    'image/heic':{kind:'image',ext:'heic'}, 'image/heif':{kind:'image',ext:'heif'},
    'audio/aac':{kind:'audio',ext:'aac'},
    'model/gltf-binary':{kind:'archive',ext:'glb'},
  };
  const archiveReference = async (id:string, buffer:Buffer, mime:string) => {
    mime=({'image/jpg':'image/jpeg','image/x-ms-bmp':'image/bmp','image/heic-sequence':'image/heic','image/heif-sequence':'image/heif','audio/x-m4a':'audio/mp4','audio/wave':'audio/wav','audio/vnd.wave':'audio/wav'} as Record<string,string>)[mime]||mime;
    const format=archiveFormats[mime];
    const valid=Buffer.isBuffer(buffer)&&(
      mime==='model/gltf-binary'?buffer.length>=12&&buffer.toString('ascii',0,4)==='glTF'&&buffer.readUInt32LE(4)===2&&buffer.readUInt32LE(8)===buffer.length:
      mime==='image/bmp'?buffer.toString('ascii',0,2)==='BM':
      mime==='image/tiff'?['49492a00','4d4d002a'].includes(buffer.subarray(0,4).toString('hex')):
      mime==='image/heic'||mime==='image/heif'?buffer.toString('ascii',4,8)==='ftyp':
      mime==='audio/aac'?buffer[0]===255&&(buffer[1]&0xf6)===0xf0:
      validMedia(buffer,mime));
    if(!format||!valid||!buffer.length||buffer.length>MAX_IMPORT_BYTES)
      throw new LibraryError('Unable to archive reference: unsupported or invalid media.');
    const filename='reference-'+createHash('sha256').update(buffer).digest('hex')+'.'+format.ext;
    await fs.writeFile(path.join(d.libraryDir(id),filename),buffer,{flag:'wx'}).catch(error=>{if(error.code!=='EEXIST')throw error;});
    return d.libraryUrl(id,filename);
  };
  // Read the exact approved source window, never a client-provided path.
  // Only the content-addressed archive copy survives. It is not a new bin item.
  app.post('/api/projects/:projectId/take-media-reference', route(async (req, res, id) => {
    const data = await read(id);
    const take = data.studio?.shootingTakes?.snapshots.find(s => s.snapshotId === req.body?.snapshotId);
    const cap = take && getShootingCapability(take.modelId);
    const slot = take?.manifest.find(m => m.slotId === req.body?.slotId && m.status === 'included' &&
      (m.kind === 'video' || m.kind === 'audio') && m.roleSlot === 'reference');
    const source = data.assets.find(a => a.id === slot?.assetId && a.kind === slot?.kind);
    if (!take || take.projectId !== id || !source || !slot || cap?.modality!=='video' ||
        !(slot.kind==='audio'?cap.maxAudio:cap.maxVideos)) throw new LibraryError('Selected reference not found.',404);
    const {sourceIn,sourceOut,clipDurationSec} = slot;
    const min=cap.minClipSec??0, max=cap.maxClipSec??45;
    if (![sourceIn,sourceOut,clipDurationSec].every(Number.isFinite) || sourceIn < 0 ||
        !(clipDurationSec>0) || clipDurationSec < min || clipDurationSec > max ||
        Math.abs(sourceOut-sourceIn-clipDurationSec) > 0.0011 ||
        (source.metadata.duration && sourceOut > source.metadata.duration + 0.001))
      throw new LibraryError('Invalid reference range.');
    const file = localFile(source.url,id);
    if (!file || !(await fs.lstat(file).catch(()=>null))?.isFile()) throw new LibraryError('Source media is unavailable.',404);
    const audio = slot.kind==='audio';
    const mime = audio?'audio/wav':'video/mp4';
    const maxBytes=(audio?cap.maxAudioBytes:cap.maxVideoBytes)??MAX_IMPORT_BYTES;
    const root = await fs.mkdtemp(path.join(os.tmpdir(),'kai-take-ref-'));
    const output = path.join(root,audio?'clip.wav':'clip.mp4');
    try {
      // Older snapshots stored millisecond boundaries. Prevent a rounded-up
      // seek from dropping the first frame. New cuts use exact timeline time.
      const seek = audio ? sourceIn : Math.max(0,sourceIn-(sourceIn===+sourceIn.toFixed(3)?0.0005:0.000001));
      const ffmpeg=await findMediaBinary('ffmpeg');
      const encode=async(rate?:number)=>{
        await run(ffmpeg, [
          '-nostdin','-v','error','-protocol_whitelist','file,pipe','-ss',String(seek),
          '-i',file,'-t',String(sourceOut-sourceIn),'-map_metadata','-1','-map_chapters','-1',
          ...(audio?['-map','0:a:0','-ac','2','-ar','48000','-c:a','pcm_s16le']:
            ['-map','0:v:0',...(take.hybrid?.kind==='clip'?['-an']:['-map','0:a:0?']),'-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2',
             '-c:v','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart']),
          ...(rate?['-maxrate',String(rate),'-bufsize',String(Math.floor(rate/2)),'-b:a','128k']:[]),
          '-y',output,
        ], {timeout:120000,maxBuffer:1024*1024});
        return metadata(output,mime);
      };
      let result=await encode();
      if(!audio&&cap.maxVideoBytes&&result.bytes>maxBytes){
        // Re-read the original at the same edit points. Reserve space for the
        // container, audio and a half-second VBV buffer. Never truncate to fit.
        const rate=Math.floor(0.9*maxBytes*8/(clipDurationSec+0.5))-128000;
        if(rate>=256000)result=await encode(rate);
      }
      const tolerance = audio?0.001:1/(result.fps||1)+0.001;
      if (!result.duration || (!audio&&!result.fps) || result.duration > max+0.001 || result.duration < min-0.001 ||
          Math.abs(result.duration-clipDurationSec)>tolerance || result.bytes>maxBytes)
        throw new LibraryError('Reference exceeds the duration or file size limit.',422);
      res.json({url:await archiveReference(id,await fs.readFile(output),mime)});
    } catch (error) {
      if (error instanceof LibraryError) throw error;
      throw new LibraryError('Could not prepare the selected '+slot.kind+' range.',422);
    } finally {
      await fs.rm(root,{recursive:true,force:true});
    }
  }));
  app.post('/api/projects/:projectId/generation-reference', express.raw({type:['image/*','video/*','audio/*','model/gltf-binary'],limit:MAX_IMPORT_BYTES}), route(async(req,res,id)=>{
    res.json({url:await archiveReference(id,req.body,req.headers['content-type']?.split(';')[0].trim().toLowerCase()||'')});
  }));
  app.use('/api/projects/:projectId/generation-reference', (error: any, _req: Request, res: Response, next: (error?: unknown) => void) => {
    if (error?.type === 'entity.too.large') return res.status(413).json({error:'Reference exceeds the 250 MB archive limit'});
    next(error);
  });
  app.post('/api/projects/:projectId/assets/import', (req, res, next) => {
    if (Number(req.headers['content-length']) > MAX_IMPORT_BYTES) return res.status(413).json({error:'Media exceeds the 250 MB import limit'});
    next();
  }, express.raw({type: Object.keys(formats), limit: MAX_IMPORT_BYTES}), route(async (req, res, id) => {
    const mime = req.headers['content-type']?.split(';')[0].trim().toLowerCase() || '';
    const format = formats[mime];
    if (!format || !Buffer.isBuffer(req.body) || !req.body.length || req.body.length > MAX_IMPORT_BYTES || !validMedia(req.body, mime)) throw new LibraryError('Unsupported or invalid media. Use PNG/JPEG/WebP/GIF, MP4/MOV/WebM or MP3/WAV/OGG/FLAC/M4A (up to 250 MB).');
    let name: string;
    try {name = decodeURIComponent(String(req.headers['x-file-name'] || 'Imported media'));}
    catch {throw new LibraryError('Invalid file name encoding');}
    if (!name.trim() || name.length > 200) throw new LibraryError('File name must contain 1–200 characters');
    const rawTagsHeader = req.headers['x-asset-tags'];
    let parsedTags: string[] = [];
    if (typeof rawTagsHeader === 'string' && rawTagsHeader.trim()) {
      try {
        const decoded = decodeURIComponent(rawTagsHeader.trim());
        const list = decoded.startsWith('[') ? JSON.parse(decoded) : decoded.split(',');
        if (Array.isArray(list)) {
          parsedTags = [...new Set(list.filter((t): t is string => typeof t === 'string').map(t => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 8);
        }
      } catch { /* ignore malformed optional tag header */ }
    }
    res.json(await d.lock(id, async () => {
      const data = await reconcile(id); assertRevision(data, Number(req.headers['x-library-revision']));
      // Store the approved bitmap and its frozen design in one catalog revision.
      // A late upload must never attach to a different draft or a changed crop.
      const versionId = req.get('x-workshop-version');
      const role = req.get('x-workshop-role') as DesignRole | undefined;
      if (versionId !== undefined || role !== undefined) {
        const version = designVersion(activeDesign(data.studio?.development));
        if (!version || !versionId || version.id !== versionId || version.approval)
          throw new LibraryError('The draft changed. Review it before approving.', 409);
        // Only a completed, bounded canvas export is valid here. A PNG
        // signature and a plausible size alone also match a truncated upload.
        if (!designRoles.includes(role) || mime !== 'image/png' || req.body.length < 57 ||
          req.body.length > 8 * 1024 * 1024 ||
          req.body.readUInt32BE(8) !== 13 || req.body.toString('ascii',12,16) !== 'IHDR' ||
          !req.body.includes(Buffer.from('IDAT')) || req.body.subarray(-8,-4).toString('ascii') !== 'IEND' ||
          req.body.readUInt32BE(16) !== (version.crop?.width ?? DESIGN_WIDTH) ||
          req.body.readUInt32BE(20) !== (version.crop?.height ?? DESIGN_HEIGHT))
          throw new LibraryError('Check the approval area and its role.');
      }
      const binId=req.get('x-media-bin')??'';
      if(binId!==''&&!binIndex(data.bins).byId.has(binId))throw new LibraryError('Folder not found. Refresh the library.',409);
      const filename = `${randomUUID()}.${format.ext}`;
      const file = path.join(d.libraryDir(id), filename);
      try {
        await fs.writeFile(file, req.body, {flag: 'wx'});
        const defaultRole = format.kind === 'video' ? 'video' : format.kind === 'audio' ? 'music' : 'other';
        const asset: ProductionAsset = {id: `a_${randomUUID()}`, name, binId, addedAt:new Date().toISOString(), originalFilename:name, contentDigest:createHash('sha256').update(req.body).digest('hex'), kind: format.kind, role: defaultRole, tags: parsedTags, url: d.libraryUrl(id, filename), source: 'imported', createdAt: new Date().toISOString(), ...await describe(file,mime)};
        const next = {...data, revision: data.revision + 1, assets: [asset, ...data.assets]};
        if (versionId) {
          try {
            const development = approveDesign(data.studio.development, versionId, {
              id: randomUUID(), assetId: asset.id, role, approvedAt: asset.createdAt,
            });
            next.studio = { ...data.studio, development };
            validateStudio(next.studio, next.assets);
          } catch (error: any) { throw new LibraryError(error.message); }
        }
        await write(id, next); return next;
      } catch (error) {await fs.unlink(file).catch(() => {}); throw error;}
    }));
  }));
  app.use('/api/projects/:projectId/assets/import', (error: any, _req: Request, res: Response, next: (error?: unknown) => void) => {
    if (error?.type === 'entity.too.large') return res.status(413).json({error:'Media exceeds the 250 MB import limit'});
    next(error);
  });
  const detectImportMime = (buffer: Buffer, hintedMime?: string, extHint?: string): string | null => {
    const cleanHint = hintedMime?.split(';')[0].trim().toLowerCase() || '';
    const mappedHint = ({'image/jpg':'image/jpeg','audio/x-m4a':'audio/mp4','audio/wave':'audio/wav','audio/vnd.wave':'audio/wav'} as Record<string,string>)[cleanHint] || cleanHint;
    if (mappedHint && formats[mappedHint] && validMedia(buffer, mappedHint)) return mappedHint;
    const ext = (extHint || '').replace(/^\./, '').toLowerCase();
    const byExt: Record<string, string> = {
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
      mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
      mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4',
    };
    if (byExt[ext] && validMedia(buffer, byExt[ext])) return byExt[ext];
    for (const candidate of Object.keys(formats)) {
      if (validMedia(buffer, candidate)) return candidate;
    }
    return null;
  };
  app.post('/api/projects/:projectId/assets/import-url', route(async (req, res, id) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) throw new LibraryError('Media URL is required');
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const safeName = (rawName || 'Imported media').slice(0, 200);
    const rawRole = typeof req.body?.role === 'string' ? req.body.role.trim() : '';
    const rawSource = req.body?.source === 'generated' ? 'generated' : 'imported';
    const rawTags = Array.isArray(req.body?.tags)
      ? [...new Set<string>(req.body.tags.filter((t: unknown): t is string => typeof t === 'string').map((t: string) => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 12)
      : [];

    const existingProjectFile = localFile(rawUrl, id);
    if (existingProjectFile) {
      const stat = await fs.lstat(existingProjectFile).catch(() => null);
      if (!stat?.isFile() || stat.isSymbolicLink()) throw new LibraryError('Local media file not found', 404);
      res.json(await d.lock(id, async () => {
        const data = await reconcile(id);
        const existing = data.assets.find(a => a.url === rawUrl);
        if (existing) {
          const needsMeta = !existing.metadata?.width || (existing.kind === 'video' && !existing.metadata?.duration);
          const refreshedMeta = needsMeta ? await metadata(existingProjectFile, existing.metadata?.mimeType).catch(() => existing.metadata) : existing.metadata;
          const nextName = rawName ? safeName : existing.name;
          const nextTags = rawTags.length ? [...new Set([...existing.tags, ...rawTags])].slice(0, 30) : existing.tags;
          const changed = nextName !== existing.name || refreshedMeta !== existing.metadata || nextTags.length !== existing.tags.length;
          if (!changed) return {...data, asset: existing};
          const updated: ProductionAsset = {
            ...existing,
            name: nextName,
            customName: existing.customName || Boolean(rawName && nextName !== existing.name),
            tags: nextTags,
            metadata: refreshedMeta,
          };
          const next = {...data, revision: data.revision + 1, assets: data.assets.map(a => a.id === existing.id ? updated : a)};
          await write(id, next);
          return {...next, asset: updated};
        }
        const head = Buffer.alloc(Math.min(64, stat.size));
        const fh = await fs.open(existingProjectFile, 'r');
        try { await fh.read(head, 0, head.length, 0); } finally { await fh.close(); }
        const mime = detectImportMime(head, undefined, path.extname(existingProjectFile));
        if (!mime || !formats[mime]) throw new LibraryError('Unsupported or invalid local media file');
        const format = formats[mime];
        const defaultRole = format.kind === 'video' ? 'video' : format.kind === 'audio' ? 'music' : 'other';
        const role = (ASSET_ROLES as readonly string[]).includes(rawRole) ? (rawRole as ProductionAsset['role']) : defaultRole;
        const asset: ProductionAsset = {
          id: `a_${randomUUID()}`,
          name: safeName,
          kind: format.kind,
          role,
          tags: rawTags,
          url: rawUrl,
          source: rawSource,
          createdAt: new Date().toISOString(),
          metadata: await metadata(existingProjectFile, mime),
        };
        const next = {...data, revision: data.revision + 1, assets: [asset, ...data.assets]};
        await write(id, next);
        return {...next, asset};
      }));
      return;
    }

    let buffer: Buffer;
    let hintedMime: string | undefined;
    let extHint = '';
    const otherLocal = d.resolveFile(rawUrl, id);
    if (otherLocal) {
      const stat = await fs.lstat(otherLocal).catch(() => null);
      if (!stat?.isFile() || stat.isSymbolicLink()) throw new LibraryError('Local media file not found', 404);
      if (stat.size > MAX_IMPORT_BYTES) throw new LibraryError('Media exceeds the 250 MB import limit', 413);
      buffer = await fs.readFile(otherLocal);
      extHint = path.extname(otherLocal);
    } else if (/^https?:\/\//i.test(rawUrl)) {
      if (!d.fetchRemote) throw new LibraryError('Remote media import is not configured', 501);
      const fetched = await d.fetchRemote(rawUrl);
      buffer = fetched.buffer;
      hintedMime = fetched.contentType;
      try { extHint = path.extname(new URL(rawUrl).pathname); } catch {}
    } else {
      throw new LibraryError('A valid local library or HTTP(S) media URL is required');
    }

    if (!buffer.length || buffer.length > MAX_IMPORT_BYTES) {
      throw new LibraryError('Media exceeds the 250 MB import limit', 413);
    }
    const mime = detectImportMime(buffer, hintedMime, extHint);
    if (!mime || !formats[mime]) {
      throw new LibraryError('Unsupported or invalid media. Use PNG/JPEG/WebP/GIF, MP4/MOV/WebM or MP3/WAV/OGG/FLAC/M4A.');
    }
    const format = formats[mime];
    const defaultRole = format.kind === 'video' ? 'video' : format.kind === 'audio' ? 'music' : 'other';
    const role = (ASSET_ROLES as readonly string[]).includes(rawRole) ? (rawRole as ProductionAsset['role']) : defaultRole;

    res.json(await d.lock(id, async () => {
      const data = await reconcile(id);
      const filename = `${randomUUID()}.${format.ext}`;
      const file = path.join(d.libraryDir(id), filename);
      try {
        await fs.writeFile(file, buffer, {flag: 'wx'});
        const asset: ProductionAsset = {
          id: `a_${randomUUID()}`,
          name: safeName,
          kind: format.kind,
          role,
          tags: rawTags,
          url: d.libraryUrl(id, filename),
          source: rawSource,
          createdAt: new Date().toISOString(),
          metadata: await metadata(file, mime),
        };
        const next = {...data, revision: data.revision + 1, assets: [asset, ...data.assets]};
        await write(id, next);
        return {...next, asset};
      } catch (error) {
        await fs.unlink(file).catch(() => {});
        throw error;
      }
    }));
  }));
  app.post('/api/projects/:projectId/assets/:assetId/extract-audio', route(async (req, res, id) => {
    const assetId = String(req.params.assetId || '').trim();
    if (!assetId) throw new LibraryError('Asset ID required');
    res.json(await d.lock(id, async () => {
      const data = await reconcile(id); assertRevision(data, req.body?.revision);
      const asset = data.assets.find(a => a.id === assetId);
      if (!asset) throw new LibraryError('Asset not found', 404);
      if (asset.kind !== 'video') throw new LibraryError('Audio extraction requires a video asset');
      const sourceFile = localFile(asset.url, id);
      if (!sourceFile || !(await fs.lstat(sourceFile).catch(() => null))?.isFile()) throw new LibraryError('Source video file is not available locally');
      const outName = `${randomUUID()}.m4a`;
      const outFile = path.join(d.libraryDir(id), outName);
      try {
        await extractAudioFromVideo(sourceFile, outFile);
        const extracted: ProductionAsset = {
          id: `a_${randomUUID()}`,
          name: `${asset.name} (Audio)`.slice(0, 200),
          kind: 'audio',
          role: 'voice',
          tags: ['extracted-audio'],
          url: d.libraryUrl(id, outName),
          source: 'imported',
          createdAt: new Date().toISOString(),
          metadata: await metadata(outFile, 'audio/mp4'),
        };
        const next = {...data, revision: data.revision + 1, assets: [extracted, ...data.assets]};
        await write(id, next);
        return {...next, extractedAssetId: extracted.id};
      } catch (error: any) {
        await fs.unlink(outFile).catch(() => {});
        throw new LibraryError(error?.message || 'Unable to extract audio', /no audio|does not have an audio/i.test(error?.message || '') ? 422 : 400);
      }
    }));
  }));
  const deleteAssets = route(async (req, res, id) => {
    // Old callers can still remove just the project copy. The Library UI
    // explicitly confirms both locations, starting from either set of IDs.
    const scope=req.body?.scope??'project';
    const fromShared = req.body?.sharedAssetIds !== undefined;
    const ids = fromShared ? req.body.sharedAssetIds : req.body?.assetIds;
    if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some(a => typeof a !== 'string') ||
      (fromShared && req.body.assetIds!==undefined) || (scope!=='both'&&scope!==(fromShared?'shared':'project')))
      throw new LibraryError('Select 1–500 assets and a valid deletion scope');
    const selected = new Set<string>(ids);
    res.json(await manager.allLocked(async projects => {
      const data = await reconcile(id); assertRevision(data, req.body?.revision);
      const removed = scope==='shared' ? [] : data.assets.filter(a => selected.has(fromShared ? sharedId(id,a) : a.id));
      const masterIds = fromShared ? selected : new Set(scope==='both' ? removed.map(a=>sharedId(id,a)) : []);
      if(fromShared){
        for(const key of masterIds)if(!await shared.read(key))throw new LibraryError('Shared asset not found. Refresh the Library.',404);
      }else if(removed.length!==selected.size)throw new LibraryError('One or more assets were not found',404);
      assertStudioUnused(data, removed);
      const logs = await d.readHistory(id);
      const removedOutputs = removed.filter(a=>a.source==='generated'&&a.generationLogId)
        .map(a=>({id:a.generationLogId!,url:a.url}));
      const deletedLogIds:string[]=[];
      const nextLogs = logs.flatMap(log => {
        const outputs=removedOutputs.filter(o=>o.id===log.id);
        if(!outputs.length)return [log];
        const urls=urlsFromLog(log).filter(url=>!outputs.some(o=>o.url===url));
        if(urls.length)return [{...log,mediaUrl:urls[0],mediaUrls:urls}];
        deletedLogIds.push(log.id);
        return [];
      });
      const references=(await d.inputReferences()).filter(log=>log.projectId!==id||!deletedLogIds.includes(log.id));
      await manager.assertRemovable(id,data,projects,removed.filter(item=>localFile(item.url,id)),[...nextLogs,...references]);
      await assertSharedUnused(masterIds,references,projects);
      const next = removed.length ? withoutMembers(data,removed) : data;
      const protectedFiles = new Set([...next.assets.map(a => a.url), ...nextLogs.flatMap(urlsFromLog), ...nextLogs.flatMap(log => localMediaUrls([log.sourceMediaUrls, log.settingsSnapshot]))].map(url => localFile(url, id)).filter(Boolean));
      const files=removed.map(a=>localFile(a.url,id)).filter((file):file is string=>!!file&&!protectedFiles.has(file));
      const result=await shared.removeWithProject([...masterIds],files,async()=>{
        if(!removed.length)return;
        await writeCatalog(id,next);
        try {
          if(deletedLogIds.length)await d.hideJobs(id,deletedLogIds);
          if(removedOutputs.length)await d.writeHistoryFile(id,nextLogs,[...removedOutputs,...deletedLogIds.map(id=>({id}))]);
        }catch(error){
          await writeCatalog(id,data);
          throw error;
        }
      });
      return {...next,logs:nextLogs,changedLogIds:[...new Set(removedOutputs.map(o=>o.id))],
        removedCount:removed.length,sharedRemovedCount:result.removed,cleanupPending:result.cleanupPending};
    }));
  });
  app.post('/api/projects/:projectId/assets/delete-many',deleteAssets);
  // A 2.61.1 runtime ignores new fields on delete-many. Use a new path in the
  // UI so an outdated server cannot silently perform only half the request.
  app.post('/api/projects/:projectId/assets/trash',deleteAssets);
  // Let the browser stream a prepared ZIP to disk without retaining it in a WebView Blob.
  const downloads=downloadTickets();
  app.get('/api/projects/:projectId/pool/download/:ticket',route(async(req,res,id)=>{
    downloads.serve(id,String(req.params.ticket),res);
  }));
  app.post('/api/projects/:projectId/assets/export', route(async (req, res, id) => {
    let ids = req.body?.assetIds;
    if (typeof ids === 'string') {try {ids = JSON.parse(ids);} catch {ids = null;}}
    if (!Array.isArray(ids) || !ids.length || ids.some(a => typeof a !== 'string')) throw new LibraryError('Select media first.');
    const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-assets-'));
    const archive = path.join(temporary, 'assets.zip');
    try {
      await d.lock(id, async () => {
        const data = await reconcile(id);
        if(req.body?.revision!==undefined)assertRevision(data,req.body.revision);
        const requested=new Set(ids);
        const assets = data.assets.filter(a => requested.has(a.id));
        if (assets.length !== new Set(ids).size) throw new LibraryError('Some selected assets were not found', 404);
        const files: string[] = [];
        for (const asset of assets) {
          const file = localFile(asset.url, id);
          if (!file || !(await fs.lstat(file).catch(() => null))?.isFile()) throw new LibraryError(`Save ${asset.name} locally before exporting`);
          files.push(file);
        }
        const folders=binIndex(data.bins);
        await fs.writeFile(path.join(temporary, 'assets.json'), JSON.stringify({schemaVersion: 1, assets, bins:[...new Set(assets.flatMap(a=>folders.path(a.binId??'')))]}, null, 2));
        await writeArchive(archive,[path.join(temporary,'assets.json'),...new Set(files)]);
      });
      if(req.body?.prepare===true){
        const ticket=downloads.prepare(id,temporary,archive,'selected-assets.zip');
        res.set('Cache-Control','no-store').json({ticket});
        return;
      }
      res.download(archive, 'selected-assets.zip', () => {void fs.rm(temporary, {recursive: true, force: true});});
    } catch (error) {await fs.rm(temporary, {recursive: true, force: true}); throw error;}
  }));
  return {read, write, reconcile, removeHistoryAssets, protectedUrls, archiveReference, poolLinks,
    checkPoolReplacement:recovery.checkReplacement,withUsageLocks:manager.allLocked};
}
