import { ZipFile } from 'yazl';
import { open } from 'yauzl';
import { createWriteStream } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';

export async function writeArchive(output: string, inputs: string[]) {
  const zip = new ZipFile();
  const names = new Set<string>();
  async function add(file: string, name: string) {
    if (names.has(name)) throw Error('Duplicate archive name');
    names.add(name);
    const stat = await lstat(file);
    if (stat.isDirectory()) {
      zip.addEmptyDirectory(name);
      for (const child of await readdir(file)) await add(path.join(file, child), name + '/' + child);
    } else if (stat.isFile()) zip.addFile(file, name, { compress: name.endsWith('.json') });
    else throw Error('Archive expects regular files');
  }
  const done = pipeline(zip.outputStream, createWriteStream(output, { flags: 'wx' }));
  zip.on('error', (e) => zip.outputStream.destroy(e));
  void done.catch(() => {});
  try {
    for (const file of inputs) await add(file, path.basename(file));
    zip.end();
    await done;
  } catch (e) {
    zip.outputStream.destroy();
    await done.catch(() => {});
    throw e;
  }
}

export function readModel(file: string, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    open(file, { lazyEntries: true, autoClose: false }, (error, zip) => {
      if (error) return reject(error);
      let model;
      function fail(e: Error) {
        zip.close();
        reject(e);
      }
      zip.on('error', fail);
      zip.on('entry', (entry) => {
        if (entry.fileName === 'model.glb') {
          if (model || entry.uncompressedSize > limit) return fail(Error('Invalid or oversized model.glb'));
          model = entry;
        }
        zip.readEntry();
      });
      zip.on('end', () => {
        if (!model)
          return fail(
            Error('GLB preview requires model.glb in the ZIP. Download the original archive for other formats.'),
          );
        zip.openReadStream(model, (err, stream) => {
          if (err) return fail(err);
          const chunks: Buffer[] = [];
          let bytes = 0;
          stream
            .on('error', fail)
            .on('data', (chunk) => {
              bytes += chunk.length;
              if (bytes > limit) stream.destroy(Error('GLB too large'));
              else chunks.push(chunk);
            })
            .on('end', () => {
              zip.close();
              resolve(Buffer.concat(chunks));
            });
        });
      });
      zip.readEntry();
    }),
  );
}
