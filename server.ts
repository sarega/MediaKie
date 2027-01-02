import {inspectMidi} from './src/models/music';
import {historyAfterRemovals, type RemovedOutput} from './providers/history-removals';
import {installRetime} from './providers/desktop-audio';
import {appVersion} from './src/models/appVersion';
import {MODEL_REGISTRY} from './src/models/registry';
import {happyWanUpload} from './providers/kie-upload';
import {createHash} from 'node:crypto';
import express from 'express';
import path from 'path';
import fs from 'fs/promises';
import { execFile } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { promisify } from 'node:util';
import os from 'node:os';
import {installArchives} from './providers/project-archive';
import {importWorkspace} from './providers/desktop-import';
import {writeArchive} from './providers/portable-zip';
import {installDesktopSession} from './providers/desktop';
import {installCameraLink} from './providers/camera-link';
import {installCameraTakes} from './providers/camera-takes';
import {createCameraInbox} from './providers/camera-originals';
import dotenv from 'dotenv';
import {renderGapFrame} from './providers/gap-frames';
import {alignBridge} from './providers/sequence-match';
import {ffmpeg as frameBinary,createThumbnailer,createSceneAnalyzer,extractFullResFramePng} from './providers/thumbnails';
import {tileMetrics} from './providers/desktop-tiles';
import {detectAudioBeats,syncAudioOffset} from './providers/media-audio';
import {saveSeedArchive,seedJobLog,readSeedGlb} from './providers/seed3d-archive';
import { installProviders } from './providers/service';
import {installH3Enhancer} from './providers/h3-ir';
import {installPromptEnhancer} from './providers/prompt-enhancer';
import {installTimelineAgent} from './providers/timeline-agent';
import {installWorkshopTablet} from './providers/workshop-tablet';
import {installWorkshopAgents} from './providers/workshop-agents';
import {installProductionBloodshot,bloodshotReadiness} from './providers/production-bloodshot';
import {installStudies,studyAdapter} from './providers/bloodshot-render';
import {installSceneReference} from './providers/scene-reference';
import {compilerAdapter,installSceneCompiler} from './providers/scene-compiler';
import {engineRoutes} from './providers/engine-jobs';
import {installEngineManager} from './providers/engine-manager';
import {installHyperframes,motionAdapter} from './providers/hyperframes-render';
import {installMotionSources} from './providers/motion-sources';
import {installProductionLibrary} from './providers/production-library';
import {UsageCheckIncomplete} from './providers/project-assets';
import {renderScratch} from './providers/desktop-render-scratch';
import {installStorageInfo, resolveStoragePaths} from './providers/storage-info';
import {soundDesktop} from './providers/sound-handoff';
import {installProductionExport} from './providers/production-export';

const desktop=process.env.MEDIAKIE_DESKTOP==='1';
if(!desktop)dotenv.config({ path: ['.env.local', '.env'] });

const MAX_REMOTE_MEDIA_BYTES = 250 * 1024 * 1024;
const MAX_REMOTE_REDIRECTS = 3;
const REMOTE_FETCH_TIMEOUT_MS = 30_000;
const execFileAsync = promisify(execFile);

const isPrivateIpv4 = (address: string) => {
  const octets = address.split('.').map(Number);
  if (octets.length !== 4 || octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return true;
  const [first, second] = octets;
  return first === 0
    || first === 10
    || first === 127
    || (first === 100 && second >= 64 && second <= 127)
    || (first === 169 && second === 254)
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && (second === 0 || second === 168))
    || (first === 198 && (second === 18 || second === 19))
    || first >= 224;
};

const isPrivateIpv6 = (address: string) => {
  const normalized = address.toLowerCase().split('%')[0];
  const mappedIpv4 = normalized.match(/(?:^|:)ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mappedIpv4) return isPrivateIpv4(mappedIpv4[1]);
  if (normalized === '::' || normalized === '::1') return true;

  const firstBlock = parseInt(normalized.split(':').find(Boolean) || '0', 16);
  return normalized.startsWith('fc')
    || normalized.startsWith('fd')
    || (firstBlock >= 0xfe80 && firstBlock <= 0xfebf)
    || firstBlock === 0;
};

const isPrivateAddress = (address: string) => isIP(address) === 4
  ? isPrivateIpv4(address)
  : isIP(address) === 6 && isPrivateIpv6(address);

const assertPublicRemoteUrl = async (rawUrl: string) => {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid media URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS media URLs are supported');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')) {
    throw new Error('Local media URLs are not allowed');
  }

  const addresses = isIP(hostname)
    ? [hostname]
    : (await lookup(hostname, { all: true })).map(({ address }) => address);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new Error('Private network media URLs are not allowed');
  }

  return parsed;
};

const fetchRemoteUrl = async (rawUrl: string, timeoutMs=REMOTE_FETCH_TIMEOUT_MS) => {
  let nextUrl = rawUrl;
  for (let redirect = 0; redirect <= MAX_REMOTE_REDIRECTS; redirect += 1) {
    const safeUrl = await assertPublicRemoteUrl(nextUrl);
    const response = await fetch(safeUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'kai-media-studio/1.0', Accept: '*/*' },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Remote media redirect has no destination');
      if (redirect === MAX_REMOTE_REDIRECTS) throw new Error('Too many remote media redirects');
      nextUrl = new URL(location, safeUrl).toString();
      continue;
    }

    return response;
  }

  throw new Error('Unable to fetch remote media');
};

const assertResponseSize = (response: Response) => {
  const contentLength = Number(response.headers.get('content-length') || '');
  if (Number.isFinite(contentLength) && contentLength > MAX_REMOTE_MEDIA_BYTES) {
    throw new Error('Remote media is too large');
  }
};

const readResponseBuffer = async (response: Response, limit = MAX_REMOTE_MEDIA_BYTES) => {
  assertResponseSize(response);
  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > limit) throw new Error('Remote media is too large');
    return buffer;
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of response.body as any) {
    const buffer = Buffer.from(chunk);
    total += buffer.length;
    if (total > limit) throw new Error('Remote media is too large');
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
};

const getRemoteMediaError = (error: unknown, fallback: string) => {
  const message = error instanceof Error ? error.message : '';
  if (message === 'Remote media is too large') return { status: 413, message };
  if (message.includes('media URL') || message.includes('redirect') || message.includes('data URL')) return { status: 400, message };
  return { status: 500, message: fallback };
};

const decodeBase64DataUrl = (rawUrl: string) => {
  const matches = rawUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!matches || !/^[A-Za-z0-9+/]*={0,2}$/.test(matches[2]) || matches[2].length % 4 === 1) {
    throw new Error('Invalid data URL format');
  }

  const buffer = Buffer.from(matches[2], 'base64');
  if (buffer.length > MAX_REMOTE_MEDIA_BYTES) throw new Error('Remote media is too large');
  return { contentType: matches[1], buffer };
};

const getExtensionFromContentType = (contentType: string | null, fallbackType?: string) => {
  if (contentType?.includes('image/png')) return 'png';
  if (contentType?.includes('image/jpeg')) return 'jpg';
  if (contentType?.includes('image/webp')) return 'webp';
  if (contentType?.includes('image/gif')) return 'gif';
  if (contentType?.includes('video/webm')) return 'webm';
  if (contentType?.includes('video/quicktime')) return 'mov';
  if (contentType?.includes('video/mp4')) return 'mp4';
  if (contentType?.includes('audio/flac') || contentType?.includes('audio/x-flac')) return 'flac';
  if (contentType?.includes('audio/mpeg')) return 'mp3';
  if (contentType?.includes('audio/wav') || contentType?.includes('audio/x-wav')) return 'wav';
  if (contentType?.includes('audio/aac')) return 'aac';
  if (contentType?.includes('audio/ogg')) return 'ogg';
  if (contentType?.includes('audio/mp4')) return 'm4a';
  if (fallbackType === 'archive') return 'zip';
  if (fallbackType === 'audio') return 'mp3';
  return fallbackType === 'video' ? 'mp4' : 'png';
};

const getExtensionFromUrl = (url: string, fallbackType?: string) => {
  try {
    const pathname = new URL(url, 'http://local').pathname;
    const ext = path.extname(pathname).replace('.', '').toLowerCase();
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm', 'mov', 'mp3', 'wav', 'aac', 'ogg', 'm4a', 'flac'].includes(ext)) {
      return ext === 'jpeg' ? 'jpg' : ext;
    }
  } catch {}
  if (fallbackType === 'archive') return 'zip';
  if (fallbackType === 'audio') return 'mp3';
  return fallbackType === 'video' ? 'mp4' : fallbackType ? 'png' : undefined;
};

const safeDownloadFilename = (filename: unknown) => {
  const raw = typeof filename === 'string' && filename.trim() ? filename : 'download';
  return raw.replace(/[\r\n"]/g, '').replace(/[\\/]/g, '-').slice(0, 180) || 'download';
};

const safeProjectName = (name: unknown) => {
  const raw = typeof name === 'string' ? name.trim() : '';
  return raw.replace(/[\r\n"]/g, ' ').slice(0, 80) || 'Untitled Project';
};

const safeProjectId = (id: unknown) => {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id) ? id : '';
};

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  const desktopReady=desktop?installDesktopSession(app,PORT):undefined;
  const storagePaths = resolveStoragePaths(process.cwd(), process.env.MEDIAKIE_CACHE_DIR);
  const dataDir = storagePaths.dataDir;
  const legacyLibraryDir = path.join(dataDir, 'library');
  const legacyHistoryPath = path.join(dataDir, 'history.json');
  const projectsDir = storagePaths.projectsDir;
  const defaultProjectId = 'default';

  const getProjectDir = (projectId: string) => path.join(projectsDir, projectId);
  const getProjectLibraryDir = (projectId: string) => path.join(getProjectDir(projectId), 'library');
  const getProjectHistoryPath = (projectId: string) => path.join(getProjectDir(projectId), 'history.json');
  const getProjectMetaPath = (projectId: string) => path.join(getProjectDir(projectId), 'project.json');

  const readJson = async (filePath: string, fallback: any) => {
    try {
      return JSON.parse(await fs.readFile(filePath, 'utf8'));
    } catch {
      return fallback;
    }
  };

  const projectMetadata = async (id: string) => {
    const meta = await readJson(getProjectMetaPath(id), null);
    return meta?.id === id && typeof meta.name === 'string' ? meta : null;
  };
  const validLogs = (logs: unknown): logs is any[] => Array.isArray(logs) &&
    logs.every(log => log && typeof log === 'object' && !Array.isArray(log));
  const historyDocument = async (id: string) => {
    const history = await readJson(getProjectHistoryPath(id), null);
    if (!validLogs(history?.logs)) throw new UsageCheckIncomplete();
    return history;
  };
  const readHistory = async (id: string): Promise<any[]> => (await historyDocument(id)).logs;

  const ensureProject = async (projectId: string, name = 'Untitled Project', bootstrap = false) => {
    // Never replace an existing project's metadata or history. A download
    // can create default/library before the first server start (e.g. Seed3D).
    try {
      await fs.mkdir(getProjectDir(projectId));
    } catch (error: any) {
      if (error.code !== 'EEXIST') throw error;
      const existing = await projectMetadata(projectId);
      if (existing) {
        await fs.mkdir(getProjectLibraryDir(projectId), {recursive:true});
        return existing;
      }
      if (!bootstrap || projectId !== defaultProjectId) throw new UsageCheckIncomplete();
      const entries = await fs.readdir(getProjectDir(projectId), {withFileTypes:true});
      if (entries.some(entry => entry.name !== 'library' || !entry.isDirectory())) throw new UsageCheckIncomplete();
    }

    const now = new Date().toISOString();
    const project = { id: projectId, name: safeProjectName(name), createdAt: now, updatedAt: now };
    await fs.mkdir(getProjectLibraryDir(projectId), {recursive:true});
    await fs.writeFile(getProjectHistoryPath(projectId), JSON.stringify({ logs: [] }, null, 2), {flag:'wx'});
    await fs.writeFile(getProjectMetaPath(projectId), JSON.stringify(project, null, 2), {flag:'wx'});
    return project;
  };

  const migrateLegacyProject = async () => {
    await fs.mkdir(projectsDir, { recursive: true });
    try {
      await ensureProject(defaultProjectId, 'Default Project', true);
    } catch (error: any) {
      if (error instanceof UsageCheckIncomplete) return; // Healthy projects remain accessible.
      throw error;
    }

    if(await fs.stat(path.join(dataDir,'.default-archived')).catch(()=>null))return;
    const defaultHistoryPath = getProjectHistoryPath(defaultProjectId);
    const legacy = await readJson(legacyHistoryPath, { logs: [] });
    const currentDefault = await readJson(defaultHistoryPath, null);
    if (!validLogs(currentDefault?.logs)) return;
    if (validLogs(legacy?.logs) && legacy.logs.length > 0 && !currentDefault.logs.length && !currentDefault.removedOutputs) {
      await fs.writeFile(defaultHistoryPath, JSON.stringify({ ...currentDefault, logs: legacy.logs }, null, 2));
    }

    try {
      const files = await fs.readdir(legacyLibraryDir);
      const defaultLibraryDir = getProjectLibraryDir(defaultProjectId);
      await fs.mkdir(defaultLibraryDir, { recursive: true });
      await Promise.all(files.map(async (filename) => {
        const from = path.join(legacyLibraryDir, filename);
        const to = path.join(defaultLibraryDir, filename);
        try {
          await fs.access(to);
        } catch {
          await fs.copyFile(from, to).catch(() => {});
        }
      }));
    } catch {}
  };

  await migrateLegacyProject();

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`) return res.status(403).json({error:'Cross-origin requests are not allowed'});
    if (req.headers['sec-fetch-site'] === 'cross-site') return res.status(403).json({error:'Cross-site requests are not allowed'});
    next();
  });
  app.get('/api/app-version', (_req, res) => {
    const kieEndpointIds = [...new Set(MODEL_REGISTRY.filter(m=>!m.unavailableReason).flatMap(m=>m.mappings.filter(p=>p.provider==='kie').map(p=>p.modelId)))].sort();
    res.set('Cache-Control', 'no-store').json({version:appVersion,kieEndpointIds});
  });
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '1mb', extended: false }));
  installH3Enhancer(app);
  await installPromptEnhancer(app, dataDir);
  await installTimelineAgent(app, dataDir);
  app.use('/library', express.static(getProjectLibraryDir(defaultProjectId)));
  app.use('/projects/:projectId/library', (req, res, next) => {
    const projectId = safeProjectId(req.params.projectId);
    if (!projectId) return res.status(404).send('Project not found');
    express.static(getProjectLibraryDir(projectId))(req, res, next);
  });

  const selectedLogIds = (value: unknown): string[] => {
    let ids = value;
    if (typeof ids === 'string') {
      try { ids = JSON.parse(ids); } catch { ids = []; }
    }
    if (!Array.isArray(ids)) return [];
    return [...new Set<string>(ids.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 200))].slice(0, 500);
  };

  const historyWriteQueues = new Map<string, Promise<unknown>>();

  const withHistoryWrite = async <T>(projectId: string, task: () => Promise<T>) => {
    const previous = historyWriteQueues.get(projectId) || Promise.resolve();
    const current = previous.catch(() => {}).then(task);
    historyWriteQueues.set(projectId, current);
    try {
      return await current;
    } finally {
      if (historyWriteQueues.get(projectId) === current) historyWriteQueues.delete(projectId);
    }
  };

  const writeHistoryFile = async (projectId: string, logs: unknown[], removed?:RemovedOutput[]) => {
    await ensureProject(projectId);
    const historyPath = getProjectHistoryPath(projectId);
    const tempPath = `${historyPath}.${crypto.randomUUID()}.tmp`;
    try {
      const previous = await historyDocument(projectId);
      const next = historyAfterRemovals(logs, previous, removed);
      await fs.writeFile(tempPath, JSON.stringify(next, null, 2));
      await fs.rename(tempPath, historyPath);
    } finally {
      await fs.unlink(tempPath).catch(() => {});
    }
    const meta = await readJson(getProjectMetaPath(projectId), null);
    if (meta?.id) {
      await fs.writeFile(getProjectMetaPath(projectId), JSON.stringify({ ...meta, updatedAt: new Date().toISOString() }, null, 2));
    }
  };

  const writeHistory = (projectId: string, logs: unknown[]) => {
    return withHistoryWrite(projectId, () => writeHistoryFile(projectId, logs));
  };

  // Browsing may skip damaged entries. Usage checks must account for every
  // project directory, including one with lost or mismatched metadata.
  const listProjects = async (strict = false) => {
    const entries = await fs.readdir(projectsDir, {withFileTypes:true}).catch(() => {throw new UsageCheckIncomplete();});
    const folders = entries.filter(entry => entry.isDirectory() || entry.isSymbolicLink());
    const projects = await Promise.all(folders.map(entry =>
      entry.isDirectory() && safeProjectId(entry.name) ? projectMetadata(entry.name) : null));
    if (strict && projects.includes(null)) throw new UsageCheckIncomplete();
    return projects.filter(Boolean)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  };

  const resolveLibraryFile = (mediaUrl: string, projectId = defaultProjectId) => {
    const decodeBasename = (raw: string) => {
      try {
        return path.basename(decodeURIComponent(raw));
      } catch {
        return path.basename(raw);
      }
    };
    if (mediaUrl.startsWith('/shared-library/')) {
      const name=mediaUrl.slice('/shared-library/'.length);
      if(!/^shared_[a-f0-9]{64}\.[a-z0-9]{1,10}$/.test(name))return null;
      return path.join(dataDir,'shared-library','media',name);
    }
    if (mediaUrl.startsWith('/projects/')) {
      const match = mediaUrl.match(/^\/projects\/([^/]+)\/library\/([^/?#]+)/);
      if (!match) return null;
      const matchedProjectId = safeProjectId(match[1]);
      if (!matchedProjectId) return null;
      return path.join(getProjectLibraryDir(matchedProjectId), decodeBasename(match[2]));
    }
    if (mediaUrl.startsWith('/library/')) {
      return path.join(getProjectLibraryDir(projectId), decodeBasename(mediaUrl));
    }
    return null;
  };

  const resolveLocalLibraryFile = (rawUrl: unknown, projectId = defaultProjectId) => {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;

    let parsed: URL;
    try {
      parsed = new URL(rawUrl, 'http://local');
    } catch {
      return null;
    }

    if (parsed.origin !== 'http://local') return null;
    return resolveLibraryFile(parsed.pathname, projectId);
  };

  const libraryUrlFor = (projectId: string, filename: string) => {
    return projectId === defaultProjectId ? `/library/${filename}` : `/projects/${projectId}/library/${filename}`;
  };

  const providerService = await installProviders(app,dataDir,assertPublicRemoteUrl,{
    archive:async job=>saveSeedArchive(job,getProjectLibraryDir(job.projectId),name=>libraryUrlFor(job.projectId,name),async url=>{
      const response=await fetchRemoteUrl(url,180000);if(!response.ok)throw Error('Unable to fetch Seed3D archive');return readResponseBuffer(response);
    }),
    sync:async job=>{
      if(!safeProjectId(job.projectId)||!(await readJson(getProjectMetaPath(job.projectId),null)))return;
      await withHistoryWrite(job.projectId,async()=>{
        if(job.hidden)return;
        const logs=await readHistory(job.projectId);const id=job.historyId||job.id;
        const previous=logs.find((log:any)=>log.id===id);const next=seedJobLog(job,previous);
        if(JSON.stringify(previous)===JSON.stringify(next))return;
        await writeHistoryFile(job.projectId,[next,...logs.filter((log:any)=>log.id!==id)]);
      });
    },
  });
  app.get('/api/seed3d/preview',async(req,res)=>{
    const url=req.query.url;
    if(typeof url!=='string'||!/^\/(?:library\/[^/?#]+|projects\/[a-zA-Z0-9_-]+\/library\/[^/?#]+|shared-library\/shared_[a-f0-9]{64}\.zip)$/.test(url)||!url.endsWith('.zip'))return res.status(400).json({error:'Select a locally saved Seed3D ZIP.'});
    const file=resolveLocalLibraryFile(url);
    if(!file)return res.status(404).json({error:'Archive not found.'});
    try{
      const data=await readSeedGlb(file);
      res.set('Content-Type','model/gltf-binary');res.set('Cache-Control','no-store');
      if(req.query.download==='1')res.attachment('model.glb');
      res.send(data);
    }catch(error:any){res.status(422).json({error:error.message?.includes('GLB')?error.message:'Unable to read model.glb. Download the original ZIP.'});}
  });

  const mediaUrlsFromLog = (log: any) => {
    const urls = Array.isArray(log?.mediaUrls) ? log.mediaUrls : [log?.mediaUrl].filter(Boolean);
    return urls.filter((url: unknown): url is string => typeof url === 'string');
  };

  const removeUnreferencedMedia = async (projectId: string, removedLogs: any[], remainingLogs: any[], projects: {id:string; name:string}[]) => {
    const retained = await productionLibrary.removeHistoryAssets(projectId, removedLogs, remainingLogs, projects);
    const remainingUrls = new Set([...remainingLogs.flatMap(mediaUrlsFromLog), ...retained]);
    const remainingFiles = new Set([...remainingUrls].map(url => resolveLibraryFile(url, projectId)).filter(Boolean));
    for (const log of removedLogs) {
      for (const mediaUrl of mediaUrlsFromLog(log)) {
        if (remainingUrls.has(mediaUrl)) continue;
        const filePath = resolveLibraryFile(mediaUrl, projectId);
        if (!filePath) continue;
        if (remainingFiles.has(filePath)) continue;
        const relativePath = path.relative(getProjectLibraryDir(projectId), filePath);
        if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) continue;
        await fs.unlink(filePath).catch(() => {});
      }
    }
  };

  const productionLibrary = installProductionLibrary(app, {
    scratch:()=>storagePaths.activeScratchSession,
    projectDir: getProjectDir, sharedDir: path.join(dataDir,'shared-library'), listProjects, libraryDir: getProjectLibraryDir, libraryUrl: libraryUrlFor,
    projectId: safeProjectId, readHistory, writeHistoryFile, lock: withHistoryWrite,
    resolveFile: resolveLocalLibraryFile, hideJobs: (id, ids) => ids.length ? providerService.hideProjectJobs(id, ids) : Promise.resolve(),
    inputReferences: async () => {
      const projects = await listProjects(true);
      const histories = await Promise.all(projects.map(async ({id:projectId}) =>
        (await readHistory(projectId)).map(log => ({...log, projectId}))));
      return [...providerService.inputReferences(), ...histories.flat()];
    },
    fetchRemote: async (url: string) => {
      const response = await fetchRemoteUrl(url);
      if (!response.ok) throw Object.assign(new Error(`Failed to fetch media (${response.status})`), { status: 422 });
      const buffer = await readResponseBuffer(response);
      return { buffer, contentType: response.headers.get('content-type') || undefined };
    },
  });
  installWorkshopTablet(app,{projectId:safeProjectId,projectDir:getProjectDir,read:productionLibrary.read});
  const camera={projectId:safeProjectId,projectDir:getProjectDir};
  const cameraStorage={...camera,libraryDir:getProjectLibraryDir,libraryUrl:libraryUrlFor,
    lock:withHistoryWrite,reconcile:productionLibrary.reconcile,write:productionLibrary.write};
  installCameraLink(app,camera,createCameraInbox(cameraStorage));
  installCameraTakes(app,cameraStorage);
  const workshopAgents=installWorkshopAgents(app,{desktop,dataDir,narrationModels:providerService.narrationModels,projectId:safeProjectId,projectDir:getProjectDir,read:productionLibrary.read,lock:withHistoryWrite,bloodshotReadiness:()=>bloodshotReadiness({desktop,dataDir})});
  installMotionSources(app,{...cameraStorage,read:productionLibrary.read,verifyProposal:workshopAgents.verifyProductionProposal});
  installProductionBloodshot(app,{desktop,dataDir,projectId:safeProjectId,projectDir:getProjectDir,read:productionLibrary.read,lock:withHistoryWrite,verifyProposal:workshopAgents.verifyProductionProposal});
  const libraryErrors = (handler: (req: any, res: any) => Promise<any>) => (req: any, res: any) => {
    handler(req, res).catch((error: any) => res.status(error.status || 500).json({error: error.message || 'Unable to update project library'}));
  };
  const scratchSession = desktop
    ? await renderScratch(storagePaths.customCacheDir || process.cwd())
    : undefined;
  storagePaths.activeScratchSession = scratchSession;
  const engines={...cameraStorage,desktop,dataDir,read:productionLibrary.read,resolveFile:resolveLocalLibraryFile,scratch:()=>scratchSession};
  const registerEngine=engineRoutes(app,engines);
  installHyperframes(app,engines,registerEngine);
  installStudies(engines,registerEngine,workshopAgents.verifyProductionProposal);
  installSceneCompiler(app,engines,registerEngine);
  installSceneReference(app,engines,productionLibrary.archiveReference);
  installEngineManager(app,engines,[motionAdapter,studyAdapter,compilerAdapter]);
  installStorageInfo(app, storagePaths, {
    isBusy: () => (app.locals.renderCount?.() ?? 0) > 0||!!app.locals.productionEngineBusy?.()||!!app.locals.engineMaintenance,
    onClearCache: () => app.locals.resetPreviewCaches?.(),
  });
  installProductionExport(app, {providers:providerService,soundDesktop:soundDesktop(),soundStateDir:path.join(dataDir,'sound-receipts'),scratch:scratchSession,cacheDir:storagePaths.previewCacheDir,sharedLibraryDir:path.join(storagePaths.sharedLibraryDir,'media'),projectId:safeProjectId,libraryDir:getProjectLibraryDir,libraryUrl:libraryUrlFor,resolveFile:resolveLocalLibraryFile,lock:withHistoryWrite,reconcile:productionLibrary.reconcile,write:productionLibrary.write});

  installArchives(app,{
    checkPoolReplacement:productionLibrary.checkPoolReplacement,
    poolLinks:productionLibrary.poolLinks,dataDir,lock:withHistoryWrite,reconcile:productionLibrary.reconcile,
    busy:id=>providerService.hasActiveJobs(id)||app.locals.renderingProject(id)||!!app.locals.bloodshotRenderingProject?.(id)||!!app.locals.productionEngineBusy?.(id),
    resolve:resolveLocalLibraryFile,hide:id=>providerService.hideProjectJobs(id),
    resetDefault:async()=>{
      await fs.writeFile(path.join(dataDir,'.default-archived'),'1');
      await ensureProject(defaultProjectId,'Default Project');
    },
    reveal:async file=>{
      if(process.platform==='darwin')return execFileAsync('open',['-R',file]);
      if(process.platform==='win32')return execFileAsync('explorer.exe',['/select,',file]);
      throw Error('Download the ZIP on this platform');
    },
  });
  const layerFile = (id: string) => path.join(getProjectDir(id), 'layers.json');
  for (const method of ['get', 'post'] as const) {
    app[method]('/api/projects/:projectId/layers', libraryErrors(async (req, res) => {
      const id = safeProjectId(req.params.projectId);
      if (!id || !(await readJson(getProjectMetaPath(id), null))) return res.status(404).json({error:'Project not found'});
      if (method === 'get') return res.json(await readJson(layerFile(id), null));
      const state = req.body;
      if (!state || !Array.isArray(state.undo) || !Array.isArray(state.redo) ||
          state.undo.length > 40 || state.redo.length > 40 || !('doc' in state))
        return res.status(400).json({error:'Invalid layer project'});
      await withHistoryWrite(id, async () => {
        const temporary = layerFile(id) + '.tmp';
        await fs.writeFile(temporary, JSON.stringify(state));
        await fs.rename(temporary, layerFile(id));
      });
      res.json({ok:true});
    }));
  }

  app.post('/api/projects/:projectId/layers/image', libraryErrors(async (req, res) => {
    const id = safeProjectId(req.params.projectId);
    if (!id || !(await readJson(getProjectMetaPath(id), null))) return res.status(404).json({error:'Project not found'});
    const {url} = req.body || {};
    if (typeof url !== 'string') return res.status(400).json({error:'Image URL is required'});
    const local = resolveLocalLibraryFile(url, id);
    let buffer: Buffer;
    if (local) buffer = await fs.readFile(local);
    else if (url.startsWith('data:')) buffer = decodeBase64DataUrl(url).buffer;
    else {
      const response = await fetchRemoteUrl(url);
      if (!response.ok) return res.status(422).json({error:'Unable to download image'});
      buffer = await readResponseBuffer(response);
    }
    const ext = buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'png'
      : buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255 ? 'jpg'
      : buffer.toString('ascii',0,4) === 'RIFF' && buffer.toString('ascii',8,12) === 'WEBP' ? 'webp' : null;
    if (!ext) return res.status(422).json({error:'Use a PNG, JPEG, or WebP image'});
    const filename = 'layers-' + createHash('sha256').update(buffer).digest('hex') + '.' + ext;
    await fs.writeFile(path.join(getProjectLibraryDir(id), filename), buffer);
    res.json({url:libraryUrlFor(id, filename),format:ext === 'jpg' ? 'jpeg' : ext});
  }));

  const metrics=desktop&&process.env.MK_TILE_METRICS==='1'?tileMetrics():undefined;
  if(metrics)app.get('/api/desktop/filmstrip-metrics',(_req,res)=>{res.setHeader('Cache-Control','no-store');res.json(metrics);});
  if(desktop)installRetime(app,storagePaths.customCacheDir || dataDir,resolveLocalLibraryFile);
  const thumbnailFor = createThumbnailer(storagePaths.thumbnailsDir,metrics);
  if(desktop)app.post('/api/desktop/filmstrip',async(req,res)=>{
    const {url,times}=req.body??{};
    if(typeof url!=='string'||!Array.isArray(times)||!times.length||times.length>48||
      !times.every(t=>Number.isFinite(t)&&t>=0&&t<=3600)||Math.max(...times)-Math.min(...times)>4)return res.sendStatus(400);
    const source=resolveLocalLibraryFile(url,url.match(/^\/projects\/([^/]+)\/library\//)?.[1]||defaultProjectId);
    if(!source)return res.sendStatus(400);
    await Promise.allSettled(times.map(time=>thumbnailFor(source,time,'frame',()=>!res.destroyed)));
    res.sendStatus(204);
  });
  const analyzeScenes = createSceneAnalyzer(storagePaths.sceneAnalysisDir);
  app.get('/api/media/thumbnail', async (req, res) => {
    const url = typeof req.query.url === 'string' ? req.query.url : '';
    const projectId = url.match(/^\/projects\/([^/]+)\/library\//)?.[1] || defaultProjectId;
    const source = resolveLocalLibraryFile(url, projectId);
    if (!source) return res.status(400).json({error:'A local library video is required'});
    const time=req.query.time===undefined?undefined:typeof req.query.time==='string'&&req.query.time.trim()?Number(req.query.time):NaN;
    if(time!==undefined&&(!Number.isFinite(time)||time<0||time>3600))return res.status(400).json({error:'Invalid frame timestamp'});
    const width=time===undefined&&req.query.pool==='192'?192:time===undefined&&req.query.pool==='480'?480:undefined;
    try { const thumbnail=await thumbnailFor(source,time,false,()=>!res.destroyed,false,width);if(time===undefined)res.setHeader('Cache-Control','private, max-age=86400');else res.setHeader('Cache-Control','private, no-cache');res.sendFile(thumbnail); }
    catch {res.status(404).json({error:'Preview unavailable; open the original video'});}
  });

  // A distinct endpoint prevents older poster-only servers/browser caches from
  // silently serving the first frame as every timestamped timeline image.
  app.get('/api/media/frame',async(req,res)=>{
    const url=typeof req.query.url==='string'?req.query.url:'';
    const projectId=url.match(/^\/projects\/([^/]+)\/library\//)?.[1]||defaultProjectId;
    const source=resolveLocalLibraryFile(url,projectId);
    const time=typeof req.query.time==='string'&&req.query.time.trim()?Number(req.query.time):NaN;
    if(!source||!Number.isFinite(time)||time<0||time>3600)return res.status(400).json({error:'A local video and valid frame time are required'});
    if(req.query.full==='1'){
      try{
        const {buffer}=await extractFullResFramePng(source,time,{lastFrame:req.query.last==='1'});
        res.setHeader('Cache-Control','private, no-cache');
        res.setHeader('Content-Type','image/png');
        return res.send(buffer);
      }catch{
        return res.status(404).json({error:'Frame preview unavailable'});
      }
    }
    const tile=desktop&&req.query.tile==='frame'?'frame':desktop&&req.query.tile==='1';
    try{res.setHeader('Cache-Control','private, no-cache');res.sendFile(await thumbnailFor(source,time,tile,()=>!res.destroyed));}
    catch{res.status(404).json({error:'Frame preview unavailable'});}
  });

  app.post('/api/projects/:projectId/gap-frame',libraryErrors(async(req,res)=>{
    const id=safeProjectId(req.params.projectId);
    if(!id||!(await readJson(getProjectMetaPath(id),null)))return res.status(404).json({error:'Project not found'});
    const binary=await frameBinary(),control=new AbortController();
    res.once('close',()=>control.abort());
    const read=async(frame:any,gray:boolean)=>{
      const path=resolveLocalLibraryFile(frame?.url,id);
      if(!path||frame.url.startsWith('/projects/')&&!frame.url.startsWith('/projects/'+id+'/library/'))throw Error('Use local project media to match a gap.');
      return (await renderGapFrame(binary,path,frame,gray,control.signal)).buffer;
    };
    if(Array.isArray(req.body?.edges)){
      const edges=req.body.edges;
      if(edges.length!==4)throw Error('Two pairs of cut frames are required.');
      const pair=async(i:number)=>alignBridge(await read(edges[i],true),await read(edges[i+1],true));
      res.json({start:await pair(0),end:await pair(2)});
    }else{
      res.type('image/png').send(await read(req.body,false));
    }
  }));

  app.post('/api/projects/:projectId/capture-frame', libraryErrors(async (req, res) => {
    const id = safeProjectId(req.params.projectId);
    if (!id || !(await readJson(getProjectMetaPath(id), null))) return res.status(404).json({ error: 'Project not found' });
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const source = resolveLocalLibraryFile(rawUrl, id);
    const time = Number(req.body?.time);
    if (!source || !Number.isFinite(time) || time < 0 || time > 3600) {
      return res.status(400).json({ error: 'A local library video and valid timestamp (0–3600s) are required' });
    }
    const { buffer, width, height } = await extractFullResFramePng(source, time, {
      flipX: Boolean(req.body?.flipX),
      flipY: Boolean(req.body?.flipY),
      lastFrame: Boolean(req.body?.lastFrame),
    });
    const archivedUrl = await productionLibrary.archiveReference(id, buffer, 'image/png');
    res.json({ url: archivedUrl, width, height });
  }));

  app.get('/api/media/scenes', async (req,res)=>{
    const url=typeof req.query.url==='string'?req.query.url:'';
    const projectId=url.match(/^\/projects\/([^/]+)\/library\//)?.[1]||defaultProjectId;
    const source=resolveLocalLibraryFile(url,projectId);
    if(!source)return res.status(400).json({error:'A local library video is required'});
    try{res.json({cuts:await analyzeScenes(source)});}
    catch{res.status(422).json({error:'Scene analysis unavailable. Check the local video and FFmpeg.'});}
  });

  app.post('/api/media/sync-audio', async (req, res) => {
    const referenceUrl = typeof req.body?.referenceUrl === 'string' ? req.body.referenceUrl : '';
    const clipUrl = typeof req.body?.clipUrl === 'string' ? req.body.clipUrl : '';
    const refProjectId = referenceUrl.match(/^\/projects\/([^/]+)\/library\//)?.[1] || defaultProjectId;
    const clipProjectId = clipUrl.match(/^\/projects\/([^/]+)\/library\//)?.[1] || defaultProjectId;
    const refFile = resolveLocalLibraryFile(referenceUrl, refProjectId);
    const clipFile = resolveLocalLibraryFile(clipUrl, clipProjectId);
    if (!refFile || !clipFile) return res.status(400).json({ error: 'Local library audio/video files are required for sync.' });
    try {
      const result = await syncAudioOffset(refFile, clipFile, {
        refStart: Number.isFinite(Number(req.body?.refStart)) ? Number(req.body.refStart) : undefined,
        refDuration: Number.isFinite(Number(req.body?.refDuration)) ? Number(req.body.refDuration) : undefined,
        clipStart: Number.isFinite(Number(req.body?.clipStart)) ? Number(req.body.clipStart) : undefined,
        clipDuration: Number.isFinite(Number(req.body?.clipDuration)) ? Number(req.body.clipDuration) : undefined,
      });
      res.json(result);
    } catch (error: any) {
      res.status(422).json({ error: error?.message || 'Unable to sync audio tracks.' });
    }
  });

  app.get('/api/media/beats', async (req, res) => {
    const url = typeof req.query.url === 'string' ? req.query.url : '';
    const projectId = url.match(/^\/projects\/([^/]+)\/library\//)?.[1] || defaultProjectId;
    const source = resolveLocalLibraryFile(url, projectId);
    if (!source) return res.status(400).json({ error: 'A local library audio/video file is required' });
    const minGap = typeof req.query.minGap === 'string' && req.query.minGap.trim() ? Number(req.query.minGap) : undefined;
    try {
      res.json(await detectAudioBeats(source, { minGapSeconds: Number.isFinite(minGap) ? minGap : undefined }));
    } catch (error: any) {
      res.status(422).json({ error: error?.message || 'Beat detection unavailable. Check the audio file and FFmpeg.' });
    }
  });

  app.post('/api/reveal-file', async (req, res) => {
    const projectId = safeProjectId(req.body?.projectId) || defaultProjectId;
    const filePath = resolveLocalLibraryFile(req.body?.url, projectId);
    if (!filePath) {
      return res.status(400).json({ error: 'Only saved local library files can be revealed in Finder.' });
    }
    if (process.platform !== 'darwin'&&process.platform!=='win32') {
      return res.status(501).json({ error: 'Reveal in Finder is only available on macOS.' });
    }

    try {
      const fileStats = await fs.lstat(filePath).catch(error=>{
        if(error.code==='ENOENT')return null;
        throw error;
      });
      if (!fileStats) {
        // A cached thumbnail can remain after a file has moved. Open only
        // the original managed folder, never a caller-supplied directory.
        const folder=path.dirname(filePath);
        if ((folder!==getProjectLibraryDir(projectId)&&folder!==path.join(dataDir,'shared-library','media'))||
            !(await fs.lstat(folder)).isDirectory()) {
          return res.status(404).json({error:'Saved local media file was not found.'});
        }
        await execFileAsync(process.platform==='win32'?'explorer.exe':'open',[folder]);
        return res.json({ok:true,folder:true});
      }
      if (!fileStats.isFile()) {
        return res.status(400).json({ error: 'Only saved local media files can be revealed in Finder.' });
      }
      if(process.platform==='win32')await execFileAsync('explorer.exe',['/select,',filePath]);
      else await execFileAsync('open', ['-R', filePath]);
      return res.json({ ok: true });
    } catch (error: any) {
      if (error?.code === 'ENOENT') {
        return res.status(404).json({ error: 'Saved local media file was not found.' });
      }
      console.error('Reveal file error:', error);
      return res.status(500).json({ error: 'Unable to reveal file in Finder.' });
    }
  });

  app.get('/api/projects', libraryErrors(async (_req, res) => {
    res.json({ projects: await listProjects(), defaultProjectId });
  }));

  app.post('/api/projects', libraryErrors(async (req, res) => {
    const id = `p_${Date.now()}_${crypto.randomUUID().replace(/-/g, '')}`;
    const project = await ensureProject(id, req.body?.name || 'Untitled Project');
    res.json({ project });
  }));

  app.patch('/api/projects/:projectId', async (req, res) => {
    const projectId = safeProjectId(req.params.projectId);
    if (!projectId) return res.status(400).json({ error: 'Invalid project id' });

    const meta = await readJson(getProjectMetaPath(projectId), null);
    if (!meta?.id) return res.status(404).json({ error: 'Project not found' });

    const next = { ...meta, name: safeProjectName(req.body?.name), updatedAt: new Date().toISOString() };
    await withHistoryWrite(projectId,()=>fs.writeFile(getProjectMetaPath(projectId), JSON.stringify(next, null, 2)));
    res.json({ project: next });
  });

  // Portable project export (GET /api/projects/:projectId/export) is handled by installArchives in providers/project-archive.ts.

  app.post('/api/projects/:projectId/export-selection', async (req, res) => {
    const projectId = safeProjectId(req.params.projectId);
    const logIds = selectedLogIds(req.body?.logIds);
    if (!projectId) return res.status(400).json({ error: 'Invalid project id' });
    if (logIds.length === 0) return res.status(400).json({ error: 'Select at least one library item' });

    const project = await readJson(getProjectMetaPath(projectId), null);
    if (!project?.id) return res.status(404).json({ error: 'Project not found' });

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kai-media-studio-selection-'));
    const archivePath = path.join(tempDir, 'selection.zip');
    try {
      await withHistoryWrite(projectId, async () => {
        const selected = (await readHistory(projectId)).filter((log: any) => logIds.includes(log.id));
        const mediaFiles: string[] = [...new Set<string>(selected.flatMap(mediaUrlsFromLog)
          .map((url: string) => resolveLibraryFile(url, projectId))
          .filter((filePath: string | null): filePath is string => Boolean(filePath)))];
        const existingFiles: string[] = [];
        for (const filePath of mediaFiles) {
          const relativePath = path.relative(getProjectLibraryDir(projectId), filePath);
          if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) continue;
          if ((await fs.stat(filePath).catch(() => null))?.isFile()) existingFiles.push(filePath);
        }
        if (existingFiles.length === 0) throw new Error('The selected items do not have saved local media to export');
        await fs.writeFile(path.join(tempDir, 'selection.json'), JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), project, logs: selected }, null, 2));
        await writeArchive(archivePath,[path.join(tempDir,'selection.json'),...existingFiles]);
      });
      const filename = `${safeDownloadFilename(project.name)}-selected-${logIds.length}.zip`;
      res.download(archivePath, filename, async () => {
        await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
      });
    } catch (error: any) {
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
      console.error('Selection export error:', error);
      if (!res.headersSent) res.status(400).json({ error: error.message || 'Unable to export selected media.' });
    }
  });

  app.get('/api/projects/:projectId/history', libraryErrors(async (req, res) => {
    const projectId = safeProjectId(req.params.projectId);
    if (!projectId) return res.status(400).json({ error: 'Invalid project id' });
    await ensureProject(projectId);
    res.json({ logs: await readHistory(projectId) });
  }));

  app.put('/api/projects/:projectId/history', libraryErrors(async (req, res) => {
    const projectId = safeProjectId(req.params.projectId);
    if (!projectId) return res.status(400).json({ error: 'Invalid project id' });
    const logs = req.body?.logs;
    if (!validLogs(logs)) return res.status(400).json({error:'Invalid history logs'});
    await writeHistory(projectId, logs);
    res.json({ ok: true });
  }));

  app.put('/api/projects/:projectId/history/:id', libraryErrors(async (req, res) => {
    const projectId = safeProjectId(req.params.projectId);
    const logId = typeof req.params.id === 'string' ? req.params.id : '';
    const log = req.body?.log;
    if (!projectId) return res.status(400).json({ error: 'Invalid project id' });
    if (!logId || logId.length > 200) return res.status(400).json({ error: 'Invalid history id' });
    if (!log || typeof log !== 'object' || Array.isArray(log) || log.id !== logId) {
      return res.status(400).json({ error: 'A matching history log is required' });
    }

    await withHistoryWrite(projectId, async () => {
      const logs = await readHistory(projectId);
      const index = logs.findIndex((item: any) => item?.id === logId);
      const seedJob=providerService.seedJobForHistory(projectId,logId);
      const authoritative=seedJob?seedJobLog(seedJob,log):log;
      const nextLogs = index === -1
        ? [authoritative, ...logs]
        : logs.map((item: any, itemIndex: number) => itemIndex === index ? authoritative : item);
      await writeHistoryFile(projectId, nextLogs);
    });

    res.json({ ok: true });
  }));

  app.delete('/api/projects/:projectId/history', libraryErrors(async (req, res) => {
    const projectId = safeProjectId(req.params.projectId);
    if (!projectId) return res.status(400).json({ error: 'Invalid project id' });

    await productionLibrary.withUsageLocks(async projects => {
      const currentLogs = await readHistory(projectId);
      await removeUnreferencedMedia(projectId, currentLogs, [], projects);
      await providerService.hideProjectJobs(projectId);
      await writeHistoryFile(projectId, []);
    });
    res.json({ logs: [] });
  }));

  app.post('/api/projects/:projectId/history/delete-many', libraryErrors(async (req, res) => {
    const projectId = safeProjectId(req.params.projectId);
    const logIds = selectedLogIds(req.body?.logIds);
    if (!projectId) return res.status(400).json({ error: 'Invalid project id' });
    if (logIds.length === 0) return res.status(400).json({ error: 'Select at least one library item' });

    const nextLogs = await productionLibrary.withUsageLocks(async projects => {
      const logs = await readHistory(projectId);
      const selected = new Set(logIds);
      const removed = logs.filter((log: any) => selected.has(log.id));
      const remaining = logs.filter((log: any) => !selected.has(log.id));
      await removeUnreferencedMedia(projectId, removed, remaining, projects);
      await providerService.hideProjectJobs(projectId, logIds);
      await writeHistoryFile(projectId, remaining);
      return remaining;
    });
    res.json({ logs: nextLogs, deleted: logIds.length });
  }));

  app.delete('/api/projects/:projectId/history/:id', libraryErrors(async (req, res) => {
    const projectId = safeProjectId(req.params.projectId);
    if (!projectId) return res.status(400).json({ error: 'Invalid project id' });

    const nextLogs = await productionLibrary.withUsageLocks(async projects => {
      const logs = await readHistory(projectId);
      const removed = logs.filter((log: any) => log.id === req.params.id);
      const nextLogs = logs.filter((log: any) => log.id !== req.params.id);
      await removeUnreferencedMedia(projectId, removed, nextLogs, projects);
      await providerService.hideProjectJobs(projectId, [req.params.id]);
      await writeHistoryFile(projectId, nextLogs);
      return nextLogs;
    });
    res.json({ logs: nextLogs });
  }));

  app.post('/api/projects/:projectId/generation-reference-url', libraryErrors(async (req,res)=>{
    const id=safeProjectId(req.params.projectId);
    if(!id||!(await readJson(getProjectMetaPath(id),null)))return res.status(404).json({error:'Project not found'});
    const {url,type}=req.body||{};
    if(typeof url!=='string')return res.status(400).json({error:'Reference URL is required'});
    const response=await fetchRemoteUrl(url);
    if(!response.ok)return res.status(422).json({error:'Unable to archive remote reference'});
    const mime=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()||'';
    const extension=new URL(url).pathname.split('.').pop()?.toLowerCase()||getExtensionFromUrl(url,type);
    const fallback:Record<string,string>={glb:'model/gltf-binary',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',bmp:'image/bmp',tif:'image/tiff',tiff:'image/tiff',heic:'image/heic',heif:'image/heif',mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',flac:'audio/flac',aac:'audio/aac',m4a:'audio/mp4'};
    const buffer=await readResponseBuffer(response);
    res.json({url:await productionLibrary.archiveReference(id,buffer,type==='mesh'?'model/gltf-binary':/^(image|video|audio)\//.test(mime)?mime:fallback[extension]||'')});
  }));

  app.post('/api/projects/:projectId/library/save-url', async (req, res) => {
    try {
      const projectId = safeProjectId(req.params.projectId);
      if (!projectId) return res.status(400).json({ error: 'Invalid project id' });
      await ensureProject(projectId);

      const { url, type } = req.body || {};
      if (!url || typeof url !== 'string') {
        return res.status(400).json({ error: 'url is required' });
      }
      if (url.startsWith('/library/') || url.startsWith('/projects/')) {
        return res.json({ url });
      }

      const response = await fetchRemoteUrl(url);
      if (!response.ok) {
        return res.status(response.status).json({ error: `Failed to fetch media: ${response.statusText}` });
      }

      const contentType = response.headers.get('content-type');
      const urlExt = getExtensionFromUrl(url);
      const ext = type==='midi'?'mid':type==='archive'?'zip':urlExt || getExtensionFromContentType(contentType, type);
      const filename = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
      const buffer = await readResponseBuffer(response,type==='midi'?16*1024*1024:MAX_REMOTE_MEDIA_BYTES);
      if(type==='midi'){try{inspectMidi(buffer);}catch{return res.status(422).json({error:'Provider did not return a valid Standard MIDI File.'});}}
      if(type==='archive'&&(buffer.length<4||buffer.subarray(0,4).toString('hex')!=='504b0304'))return res.status(422).json({error:'Seed3D did not return a valid ZIP archive.'});
      await fs.writeFile(path.join(getProjectLibraryDir(projectId), filename), buffer);

      res.json({ url: libraryUrlFor(projectId, filename) });
    } catch (error) {
      console.error('Project library save error:', error);
      const response = getRemoteMediaError(error, 'Failed to save media locally');
      res.status(response.status).json({ error: response.message });
    }
  });

  app.get('/api/history', libraryErrors(async (_req, res) => {
    res.json({ logs: await readHistory(defaultProjectId) });
  }));

  app.put('/api/history', libraryErrors(async (req, res) => {
    const logs = req.body?.logs;
    if (!validLogs(logs)) return res.status(400).json({error:'Invalid history logs'});
    await writeHistory(defaultProjectId, logs);
    res.json({ ok: true });
  }));

  app.delete('/api/history/:id', libraryErrors(async (req, res) => {
    const nextLogs = await productionLibrary.withUsageLocks(async projects => {
      const logs = await readHistory(defaultProjectId);
      const removed = logs.filter((log: any) => log.id === req.params.id);
      const nextLogs = logs.filter((log: any) => log.id !== req.params.id);
      await removeUnreferencedMedia(defaultProjectId, removed, nextLogs, projects);
      await writeHistoryFile(defaultProjectId, nextLogs);
      return nextLogs;
    });
    res.json({ logs: nextLogs });
  }));

  app.post('/api/library/save-url', async (req, res) => {
    try {
      const { url, type } = req.body || {};
      if (!url || typeof url !== 'string') {
        return res.status(400).json({ error: 'url is required' });
      }
      if (url.startsWith('/library/') || url.startsWith('/projects/')) {
        return res.json({ url });
      }

      const response = await fetchRemoteUrl(url);
      if (!response.ok) {
        return res.status(response.status).json({ error: `Failed to fetch media: ${response.statusText}` });
      }

      const contentType = response.headers.get('content-type');
      const urlExt = getExtensionFromUrl(url);
      const ext = type==='midi'?'mid':type==='archive'?'zip':urlExt || getExtensionFromContentType(contentType, type);
      const filename = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
      const buffer = await readResponseBuffer(response,type==='midi'?16*1024*1024:MAX_REMOTE_MEDIA_BYTES);
      if(type==='midi'){try{inspectMidi(buffer);}catch{return res.status(422).json({error:'Provider did not return a valid Standard MIDI File.'});}}
      if(type==='archive'&&(buffer.length<4||buffer.subarray(0,4).toString('hex')!=='504b0304'))return res.status(422).json({error:'Seed3D did not return a valid ZIP archive.'});
      await fs.writeFile(path.join(getProjectLibraryDir(defaultProjectId), filename), buffer);

      res.json({ url: `/library/${filename}` });
    } catch (error) {
      console.error('Library save error:', error);
      const response = getRemoteMediaError(error, 'Failed to save media locally');
      res.status(response.status).json({ error: response.message });
    }
  });

  // Proxy route for downloading files to bypass CORS
  app.get('/api/download', async (req, res) => {
    try {
      const targetUrl = req.query.url as string;
      if (!targetUrl) {
        return res.status(400).send('URL is required');
      }

      const filename = safeDownloadFilename(req.query.filename);
      const asciiFallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'download';
      res.setHeader('Content-Disposition', `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`);

      if (targetUrl.startsWith('/library/') || targetUrl.startsWith('/projects/') || targetUrl.startsWith('/shared-library/')) {
        const filePath = resolveLibraryFile(targetUrl, defaultProjectId);
        if (!filePath) return res.status(404).send('File not found');
        const ext = path.extname(filePath).replace('.', '').toLowerCase();
        const contentType = ext === 'mid' || ext === 'midi' ? 'audio/midi' : ext==='mp3'?'audio/mpeg':ext==='wav'?'audio/wav':ext==='flac'?'audio/flac':ext==='m4a'?'audio/mp4':ext==='ogg'?'audio/ogg':ext==='aac'?'audio/aac':ext === 'zip' ? 'application/zip' : ext === 'glb' ? 'model/gltf-binary' : ext === 'mp4'
          ? 'video/mp4'
          : ext === 'webm'
            ? 'video/webm'
            : ext === 'mov'
              ? 'video/quicktime'
              : ext === 'jpg' || ext === 'jpeg'
                ? 'image/jpeg'
                : ext === 'webp'
                  ? 'image/webp'
                  : 'image/png';
        res.setHeader('Content-Type', contentType);
        const buffer = await fs.readFile(filePath);
        return res.send(buffer);
      }

      if (targetUrl.startsWith('data:')) {
        const { contentType, buffer } = decodeBase64DataUrl(targetUrl);
        res.setHeader('Content-Type', contentType);
        return res.send(buffer);
      }

      const absoluteTargetUrl = targetUrl.startsWith('/')
        ? new URL(targetUrl, `${req.protocol}://${req.get('host')}`).toString()
        : targetUrl;

      const response = await fetchRemoteUrl(absoluteTargetUrl);
      if (!response.ok) {
        return res.status(response.status).send(`Failed to fetch file: ${response.statusText}`);
      }

      assertResponseSize(response);
      const contentType = response.headers.get('content-type');
      if (contentType) {
        res.setHeader('Content-Type', contentType);
      }

      // Stream the response to the client
      if (response.body) {
        let bytesSent = 0;
        (async () => {
          try {
             // using web streams properly in node 18+
             for await (const chunk of response.body as any) {
               const buffer = Buffer.from(chunk);
               bytesSent += buffer.length;
               if (bytesSent > MAX_REMOTE_MEDIA_BYTES) {
                 res.destroy(new Error('Remote media is too large'));
                 return;
               }
               res.write(buffer);
             }
             res.end();
          } catch(e) {
             if (!res.destroyed) res.destroy(e as Error);
          }
        })();
      } else {
        const buffer = await readResponseBuffer(response);
        res.send(buffer);
      }
    } catch (error) {
      console.error('Download error:', error);
      const response = getRemoteMediaError(error, 'Failed to download file');
      if (!res.headersSent) res.status(response.status).send(response.message);
    }
  });

  app.post('/api/uploads/dec28/:kind',happyWanUpload(providerService.kieKey,'dec28'));
  app.post('/api/uploads/sound/:kind',happyWanUpload(providerService.kieKey,'sound'));
  app.post('/api/uploads/wan3/:kind',happyWanUpload(providerService.kieKey,'wan3'));
  app.post('/api/uploads/happywan/:kind',happyWanUpload(providerService.kieKey));
  app.post('/api/uploads/pixverse7/:kind',happyWanUpload(providerService.kieKey,'pixverse7'));
  app.post('/api/uploads/seed3d/:kind',happyWanUpload(providerService.kieKey,'seed3d'));
  app.post('/api/uploads/kling45/:kind',happyWanUpload(providerService.kieKey,'kling45'));

  // Upload temp file for APIs that require public URLs
  app.post('/api/upload-temp', async (req, res) => {
    try {
      const { dataUrl } = req.body;
      if (!dataUrl || !dataUrl.startsWith('data:')) {
        return res.status(400).json({ error: 'Valid dataUrl is required' });
      }

      const matches = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!matches) {
        return res.status(400).json({ error: 'Invalid data URL format' });
      }

      const mimeType = matches[1];
      const ext = mimeType.split('/')[1] || 'bin';
      const filename = `kie-media-${Date.now()}.${ext}`;

      const apiKey = providerService.kieKey();
      if (!apiKey) {
        return res.status(401).json({ error: 'KIE_API_KEY is required for Kie file uploads.' });
      }

      const response = await fetch('https://kieai.redpandaai.co/api/file-base64-upload', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          base64Data: dataUrl,
          uploadPath: 'kai-media-studio',
          fileName: filename,
        }),
      });

      if (!response.ok) {
        throw new Error(`Kie file upload returned ${response.status}`);
      }

      const result = await response.json();
      const uploadedUrl = result.data?.downloadUrl || result.data?.fileUrl;
      if (result.code === 200 && uploadedUrl) {
        return res.json({ url: uploadedUrl });
      } else {
        throw new Error(result.msg || 'Failed to parse Kie file upload response');
      }
    } catch (error) {
       console.error('Temp upload error:', error);
       res.status(500).json({ error: 'Failed to upload file to Kie' });
    }
  });

  // Kie AI Proxy route
  app.all('/api/kie/:endpoint(*)', async (req, res) => {
    try {
      const apiKey = providerService.kieKey();
      if (!apiKey) {
        return res.status(401).json({ error: 'KIE_API_KEY is not set. Please provide it in the API settings or environment variables.' });
      }

      const { endpoint } = req.params;
      if (req.method !== 'GET' || !['api/v1/chat/credit','api/v1/jobs/recordInfo','api/v1/veo/record-info'].includes(endpoint)) return res.status(400).json({error:'Use the provider-neutral generation API for new jobs.'});
      const queryStr = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
      const kieUrl = `https://api.kie.ai/${endpoint}${queryStr}`;

      const fetchOptions: RequestInit = {
        method: req.method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        }
      };

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        fetchOptions.body = JSON.stringify(req.body);
      }

      console.log(`Proxying ${req.method} request to ${kieUrl}...`);

      const response = await fetch(kieUrl, fetchOptions);

      // Parse JSON safely
      const responseText = await response.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (e) {
        console.error('Failed to parse JSON response from Kie.ai:', responseText);
        return res.status(response.status).send(responseText);
      }

      res.status(response.status).json(data);
    } catch (error) {
      console.error('Error proxying to Kie.ai:', error);
      res.status(500).json({ error: 'Internal server error while calling Kie.ai' });
    }
  });

  // A removed or missing media URL must not fall back to the SPA with HTTP 200.
  app.use(['/library','/projects/:projectId/library','/shared-library'], (_req,res)=>{
    res.status(404).set('Cache-Control','no-store').send('Media not found');
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const {createServer:createViteServer}=await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        watch: {
          ignored: ['**/data/**'],
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = desktop?path.join(__dirname,'dist'):path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const HOST = desktop?'127.0.0.1':process.env.HOST || '127.0.0.1';
  if (!['127.0.0.1', 'localhost', '::1'].includes(HOST)) {
    console.warn(`Server is listening on ${HOST}; this exposes local project and proxy routes beyond this machine.`);
  }
  const server=app.listen(PORT, HOST, () => {
    if(desktopReady){desktopReady(server);return;}
    console.log(`Server running on http://${HOST}:${PORT}`);
  });
}

if(desktop&&process.argv[2]==='--import-data'){
  importWorkspace(process.argv[3],path.join(process.cwd(),'data')).then(report=>console.log(report)).catch(error=>{
    console.error('Import stopped',error.message); process.exitCode=1;
  });
}else startServer();
