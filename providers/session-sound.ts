import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { SoundRequest } from '../src/models/soundPlan';
import { soundModels } from '../src/models/shootingModels';
const run = promisify(execFile);

export async function macVoices() {
  if (process.platform !== 'darwin') return [];
  const { stdout } = await run('/usr/bin/say', ['-v', '?'], { timeout: 10000 });
  return stdout.split('\n').flatMap((line) => {
    const m = line.match(/^(.+?)\s+([a-z]{2,3}_[A-Z]{2})\s+#/);
    return m ? [{ name: m[1].trim(), locale: m[2] }] : [];
  });
}
export async function elevenSound(r: SoundRequest, key: string, recording?: Buffer, send = fetch) {
  if (!key) throw Error('ElevenLabs direct is not configured on this server.');
  const headers: Record<string, string> = { 'xi-api-key': key, Accept: 'audio/mpeg' };
  let url: string, body: FormData | string;
  if (r.mode === 'voice') {
    if (!recording?.length || recording.length >= 50000000 || !/^[\w-]{1,80}$/.test(r.voice))
      throw Error('Check voice and recording.');
    url = 'https://api.elevenlabs.io/v1/voice-changer/' + r.voice;
    const form = new FormData();
    form.append('model_id', soundModels.voice.model);
    form.append('audio', new Blob([new Uint8Array(recording)], { type: 'audio/wav' }), 'source.wav');
    body = form;
  } else if (r.mode === 'effects') {
    headers['Content-Type'] = 'application/json';
    url = 'https://api.elevenlabs.io/v1/sound-generation';
    body = JSON.stringify({ text: r.text, duration_seconds: r.duration, model_id: soundModels.effects.model });
  } else throw Error('Unsupported direct sound operation.');
  const response = await send(url, {
    method: 'POST',
    body,
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/'))
    throw Error(
      'ElevenLabs did not return audio (HTTP ' + response.status + '). Check provider history before retrying.',
    );
  const parts: Buffer[] = [];
  let bytes = 0;
  for await (const block of response.body as any) {
    bytes += block.byteLength;
    if (bytes > 60_000_000) throw Error('Audio response exceeds 60 MB.');
    parts.push(Buffer.from(block));
  }
  return Buffer.concat(parts);
}
export async function renderSound(r: SoundRequest | {mode:'guide';voice:string;text:string}, scratch: string, ffmpeg: string, source?: string, key = process.env.MEDIAKIE_ELEVENLABS_API_KEY) {
  const raw = path.join(scratch, r.mode === 'guide' ? 'voice.aiff' : 'voice.mp3'),
    wav = path.join(scratch, 'result.wav');
  const convert = async (input: string, output: string, mono = false) => {
    await run(
      ffmpeg,
      [
        '-loglevel',
        'error',
        '-nostdin',
        '-protocol_whitelist',
        'file,pipe',
        '-i',
        input,
        '-map',
        '0:a:0',
        '-t',
        '301',
        '-ac',
        mono ? '1' : '2',
        '-ar',
        '48000',
        '-c:a',
        'pcm_s16le',
        output,
      ],
      { timeout: 90000 },
    );
  };
  if (r.mode === 'guide') {
    if (!(await macVoices()).some((v) => v.name === r.voice))
      throw Error('Install the selected macOS voice first.');
    const txt = path.join(scratch, 'guide.txt');
    await fs.writeFile(txt, r.text, 'utf8');
    await run('/usr/bin/say', ['-v', r.voice, '-f', txt, '-o', raw], { timeout: 60000 });
  } else {
    let audio: Buffer | undefined;
    if (r.mode === 'voice') {
      const recording = path.join(scratch, 'source.wav');
      await convert(source, recording, true);
      audio = await fs.readFile(recording);
    }
    const mp3 = await elevenSound(r, key, audio);
    await fs.writeFile(raw, mp3);
  }
  await convert(raw, wav);
  return wav;
}
