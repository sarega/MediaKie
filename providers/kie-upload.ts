import {wan30Media} from '../src/models/wan30';
import {dec28UploadRule} from '../src/models/dec28';
import {pixverse7Media,pixverse7FileType} from '../src/models/pixverse7';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import type {Request,Response} from 'express';
import {happyWanFileType,happyWanMedia,type HappyWanMediaKind} from '../src/models/happywan';

export function happyWanUpload(key:()=>string, profile:'happywan'|'wan3'|'pixverse7'|'seed3d'|'kling45'|'sound'|'dec28'='happywan') {
  return async (req:Request,res:Response) => {
    const kind = req.params.kind as HappyWanMediaKind;
    if(profile==='sound'&&kind!=='video'&&kind!=='audio')return res.status(400).json({error:'Expected video or audio.'});
    const dec28=profile==='dec28'?dec28UploadRule(String(req.query.model||''),String(req.query.field||''),kind):undefined;
    if(profile==='dec28'&&!dec28)return res.status(400).json({error:'Unsupported model upload role.'});
    const additional=profile==='seed3d'||profile==='kling45';
    if (!Object.hasOwn(happyWanMedia,kind)&&!(profile==='seed3d'&&req.params.kind==='mesh')) return res.status(400).json({error:'Unsupported reference type.'});
    if(additional&&kind!=='image'&&!(profile==='seed3d'&&req.params.kind==='mesh'))return res.status(400).json({error:'Unsupported reference type.'});
    const rule = profile==='wan3'?wan30Media[kind]:profile==='pixverse7'?pixverse7Media[kind]:happyWanMedia[kind];
    const mimes:Record<string,string>=dec28?dec28.mimes:additional?(req.params.kind==='mesh'?{glb:'model/gltf-binary'}:profile==='kling45'?{jpg:'image/jpeg',png:'image/png'}:{jpg:'image/jpeg',png:'image/png',webp:'image/webp'}):rule.mimes;
    const maxMB=dec28?dec28.maxMB:profile==='sound'?(kind==='audio'?90:200):additional?(profile==='kling45'?30:250):rule.maxMB;
    const provided=req.get('content-type')||'';
    const type=additional||dec28||profile==='wan3'?(Object.values(mimes).includes(provided)?provided:undefined):profile==='pixverse7'?pixverse7FileType(kind,provided):happyWanFileType(kind,provided);
    if (!type) return res.status(415).json({error:`Unsupported ${kind} file format.`});
    const length = Number(req.get('content-length'));
    if (!Number.isSafeInteger(length) || length < 1) return res.status(411).json({error:'Reference file size is required.'});
    if (length > maxMB*(profile==='sound'||profile==='dec28'||profile==='wan3'?1_000_000:1024*1024)) return res.status(413).json({error:`Reference ${kind} files must be at most ${maxMB} MB.`});
    const credentials = key();
    if (!credentials) return res.status(401).json({error:'Configure Kie credentials before uploading.'});

    const ext = Object.entries(mimes).find(([,mime]) => mime === type)?.[0];
    const boundary = 'mediakie-'+randomUUID();
    const filename = randomUUID()+'.'+ext;
    const start = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="uploadPath"\r\n\r\nkai-media-studio\r\n`+
      `--${boundary}\r\nContent-Disposition: form-data; name="fileName"\r\n\r\n${filename}\r\n`+
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`);
    const end = Buffer.from(`\r\n--${boundary}--\r\n`);
    const abort = new AbortController();
    const onClose = () => abort.abort();
    res.once('close',onClose);
    async function* multipart() {
      yield start;
      let read = 0;
      for await (const chunk of req) {
        read += chunk.length;
        if (read > length) throw new Error('Reference exceeded its declared size.');
        yield chunk;
      }
      if (read !== length) throw new Error('Reference upload was incomplete.');
      yield end;
    }
    try {
      const init:RequestInit & {duplex:'half'} = {
        method:'POST',duplex:'half',redirect:'error',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(300000)]),
        headers:{Authorization:`Bearer ${credentials}`,'Content-Type':`multipart/form-data; boundary=${boundary}`,
          'Content-Length':String(start.length+length+end.length)},
        body:Readable.toWeb(Readable.from(multipart())) as unknown as ReadableStream,
      };
      const response = await fetch('https://kieai.redpandaai.co/api/file-stream-upload',init);
      const payload = await response.json();
      const url = payload.data?.downloadUrl;
      if (!response.ok || payload.code !== 200 || typeof url !== 'string' || !url.startsWith('https://'))
        throw new Error('Upload rejected by Kie.');
      return res.json({url});
    } catch {
      if (!res.destroyed) return res.status(502).json({error:'Kie could not accept this reference file. Check the format, connection, or provider limits.'});
    } finally {
      res.off('close',onClose);
    }
  };
}
