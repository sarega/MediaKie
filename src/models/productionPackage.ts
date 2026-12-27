import schema from '../../docs/virtual-production/production-package.schema.json' with { type: 'json' };

// The exporter is deliberately independent of the MediaKie project model. A
// reference describes media, never a path, remote URL, command or API payload.
export type SourceTrace = {
  sourceChapterId: string;
  sourceDocumentId: string;
  sourceRevision: string;
  sourceParagraphIds: string[];
  sourceParagraphChecksums: string[];
  sourceTextFingerprint: string | null;
  sourceTextRange: { from: number; to: number };
};
export type SourcePrompt = {
  visualPrompt: string;
  motionPrompt: string;
  videoPrompt: string;
  negativePrompt: string;
};
export type SourceIntent = {
  cameraIntent: string;
  audioIntent: string;
  generationIntent: string;
  duration: number | null;
};
export type ScriptShot = SourceTrace &
  SourcePrompt &
  SourceIntent & {
    shotId: string;
    sceneId: string;
    description: string;
    subject: string;
    action: string;
    environment: string;
    dialogue: string;
    narration: string;
    sound: string;
    music: string;
    cameraShot: string;
    cameraAngle: string;
    cameraMovement: string;
    composition: string;
    lighting: string;
    mood: string;
    characterRefs: string[];
    locationRefs: string[];
    propRefs: string[];
    referenceAssets: { assetId: string; role: string }[];
    shotOverrides: {
      costume: string;
      appearance: string;
      props: string;
      location: string;
      lighting: string;
      mood: string;
    };
    generationMetadata: Record<string, never>;
  };
export type ScriptScene = SourceTrace & {
  sceneId: string;
  chapterId: string;
  title: string;
  summary: string;
  location: string;
  time: string;
  mood: string;
  narrativePurpose: string;
  dialogue: string;
  participatingCharacters: string[];
  locationRefs: string[];
  shots: ScriptShot[];
};
export type ScriptRef = {
  id: string;
  name: string;
  type: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
};
type IndexEntry<T> = T & { shotId: string };
export type ProductionPackage = {
  kind: 'PromptPrimProductionPackage';
  schemaVersion: 1;
  packageId: string;
  projectId: string;
  chapterId: string;
  documentId: string;
  sourceRevision: string;
  project: { id: string; title: string; bookId: string };
  chapter: { id: string; title: string; documentId: string };
  scenes: ScriptScene[];
  entities: { id: string; worldId: string; type: string; subtype: string; title: string }[];
  assets: ScriptRef[];
  prompts: IndexEntry<SourcePrompt>[];
  generationIntent: IndexEntry<SourceIntent>[];
  sourceTraceability: IndexEntry<SourceTrace>[];
};
export const packageLimit = 2 * 1024 * 1024;
export const sameData = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function ensure(ok: unknown, why: string): asserts ok {
  if (!ok) throw Error('Production Script · ' + why);
}
export function validKey(k: unknown): k is string {
  return typeof k === 'string' && !!k.trim() && k.length <= 200 && !/[\u0000-\u001f\u007f]/.test(k);
}
type Field = {
  type?: string | string[];
  $ref?: string;
  const?: unknown;
  required?: string[];
  properties?: Record<string, Field>;
  items?: Field;
  minimum?: number;
  exclusiveMinimum?: number;
};
// Read only the fixed v1 schema shipped with the app. Its two local definitions
// are acyclic. Rebuild objects in schema order so JSON key order is immaterial.
function checked(input: unknown, spec: Field, at: string): unknown {
  if (spec.$ref) spec = schema.$defs[spec.$ref.split('/').pop()];
  if ('const' in spec) {
    ensure(input === spec.const, 'Expected ' + String(spec.const) + ' at ' + at);
    return input;
  }
  const types = Array.isArray(spec.type) ? spec.type : [spec.type];
  if (input === null && types.includes('null')) return null;
  if (types.includes('array')) {
    ensure(Array.isArray(input) && input.length <= 10000, 'Expected a bounded list at ' + at);
    return input.map((x, i) => checked(x, spec.items, at + '[' + i + ']'));
  }
  if (types.includes('object')) {
    ensure(input && typeof input === 'object' && !Array.isArray(input), 'Expected an object at ' + at);
    for (const k of Object.keys(input)) ensure(Object.hasOwn(spec.properties, k), 'Unknown field ' + at + '.' + k);
    for (const k of spec.required) ensure(Object.hasOwn(input, k), 'Missing ' + at + '.' + k);
    return Object.fromEntries(
      Object.entries(spec.properties).map(([k, v]) => [k, checked(input[k], v, at + '.' + k)]),
    );
  }
  if (types.includes('string'))
    ensure(typeof input === 'string' && input.length <= 50000, 'Expected text at ' + at);
  else
    ensure(
      (types.includes('number') || types.includes('integer')) &&
        typeof input === 'number' &&
        Number.isFinite(input) &&
        (!types.includes('integer') || Number.isSafeInteger(input)) &&
        (spec.minimum === undefined || input >= spec.minimum) &&
        (spec.exclusiveMinimum === undefined || input > spec.exclusiveMinimum),
      'Invalid number at ' + at,
    );
  return input;
}
export function indexed<T>(items: T[], key: (i: T) => string, what: string) {
  const out = new Map<string, T>();
  for (const v of items) {
    const id = key(v);
    ensure(validKey(id) && !out.has(id), 'Missing or duplicate ' + what + ' ID · ' + String(id).slice(0, 100));
    out.set(id, v);
  }
  return out;
}
export function refKind(ref: ScriptRef) {
  const type = ref.type.toLowerCase(),
    mime = ref.mimeType.split('/')[0].toLowerCase();
  const kind = ['image', 'video', 'audio'].find((k) => type === k || type.startsWith(k + '/') || mime === k);
  if (
    kind &&
    (!['image', 'video', 'audio'].includes(type) || type === kind) &&
    (!['image', 'video', 'audio'].includes(mime) || mime === kind)
  )
    return kind as 'image' | 'video' | 'audio';
}
export function inspectProductionPackage(data: unknown): ProductionPackage {
  let raw = data;
  if (typeof raw === 'string') {
    ensure(new TextEncoder().encode(raw).length <= packageLimit, 'Files must fit within 2 MiB.');
    try {
      raw = JSON.parse(raw.replace(/^\uFEFF/, ''));
    } catch {
      throw Error('Invalid Production Script JSON. Choose UTF-8 JSON.');
    }
  }
  const pack = checked(raw, schema, 'package') as ProductionPackage;
  ensure(new TextEncoder().encode(JSON.stringify(pack)).length <= packageLimit, 'Package exceeds 2 MiB.');
  ensure(
    [pack.packageId, pack.projectId, pack.chapterId, pack.documentId, pack.sourceRevision].every(validKey) &&
      pack.projectId === pack.project.id &&
      pack.chapterId === pack.chapter.id &&
      pack.documentId === pack.chapter.documentId,
    'Inconsistent document identity.',
  );
  const scenes = indexed(pack.scenes, (s) => s.sceneId, 'scene');
  ensure(scenes.size > 0, 'No scenes.');
  const shots = indexed(
    pack.scenes.flatMap((s) => s.shots),
    (s) => s.shotId,
    'shot',
  );
  ensure(shots.size <= 2000, 'Split the chapter into smaller packages.');
  const entities = indexed(pack.entities, (e) => e.id, 'entity'),
    assets = indexed(pack.assets, (a) => a.id, 'asset');
  const entity = (id: string, kind: 'character' | 'location' | 'prop') => {
    const e = entities.get(id);
    ensure(
      e &&
        (kind === 'location'
          ? e.type === 'place'
          : e.type === 'entity' && (e.subtype === 'character') === (kind === 'character')),
      'Missing or mismatched ' + kind + ' · ' + id,
    );
  };
  const trace = (s: SourceTrace) => {
    ensure(
      s.sourceChapterId === pack.chapterId &&
        s.sourceDocumentId === pack.documentId &&
        validKey(s.sourceRevision) &&
        s.sourceParagraphIds.length === s.sourceParagraphChecksums.length &&
        s.sourceParagraphIds.every(validKey) &&
        s.sourceTextRange.from <= s.sourceTextRange.to,
      'Inconsistent paragraph trace.',
    );
  };
  for (const a of pack.assets) ensure(refKind(a), 'Unsupported or conflicting media kind · ' + a.id);
  for (const scene of pack.scenes) {
    ensure(scene.chapterId === pack.chapterId, 'Wrong chapter for ' + scene.sceneId);
    trace(scene);
    scene.participatingCharacters.forEach((id) => entity(id, 'character'));
    scene.locationRefs.forEach((id) => entity(id, 'location'));
    for (const shot of scene.shots) {
      ensure(shot.sceneId === scene.sceneId, 'Wrong scene for ' + shot.shotId);
      trace(shot);
      shot.characterRefs.forEach((id) => entity(id, 'character'));
      shot.locationRefs.forEach((id) => entity(id, 'location'));
      shot.propRefs.forEach((id) => entity(id, 'prop'));
      for (const ref of shot.referenceAssets)
        ensure(assets.has(ref.assetId), 'Undeclared reference · ' + ref.assetId);
    }
  }
  for (const key of ['prompts', 'generationIntent', 'sourceTraceability'] as const) {
    const table = indexed<{ shotId: string }>(pack[key], (row) => row.shotId, key);
    ensure(table.size === shots.size, 'Incomplete ' + key + ' index.');
    for (const [id, row] of table) {
      const shot = shots.get(id);
      ensure(
        shot && Object.entries(row).every(([k, v]) => sameData(shot[k], v)),
        'Inconsistent ' + key + ' · ' + id,
      );
    }
  }
  return pack;
}

// Manual scripts use the same validated protocol, in their own local namespace.
// A line is a proposed shot. No speaker identity or time is inferred.
export function manualPackage(input: string, previous?: ProductionPackage) {
  const lines = input
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
  ensure(lines.length && lines.length <= 500, 'Enter one line per shot, up to 500 lines.');
  const text = lines.join('\n'),
    prior = previous?.scenes[0];
  if (prior && text === prior.summary) return previous;
  const sourceRevision = String((Number(previous?.sourceRevision) || 0) + 1);
  const projectId = 'mediakie:manual',
    chapterId = 'chapter',
    documentId = 'manual:script',
    sceneId = 'scene';
  const old = prior?.summary.split('\n') ?? [];
  const used = new Set<number>();
  // Preserve exact unchanged lines first. Only retain a changed line's ID if
  // it is still in place and there was no insertion or deletion.
  const reuse = lines.map((line) => {
    const i = old.findIndex((v, j) => v === line && !used.has(j));
    if (i >= 0) used.add(i);
    return i;
  });
  let from = 0;
  const shots = lines.map((line, i): ScriptShot => {
    const parts = line.split('|').map((v) => v.trim());
    const [subject, dialogue, description] =
      parts.length > 1 ? [parts[0], parts[1], parts.slice(2).join(' | ')] : ['', '', line];
    ensure(dialogue || description, 'Empty shot at line ' + (i + 1));
    const match = reuse[i] >= 0 ? reuse[i] : old.length === lines.length && !used.has(i) ? i : -1;
    const shotId = prior?.shots[match]?.shotId || 'manual-' + sourceRevision + '-' + (i + 1);
    const range = { from, to: from + line.length };
    from = range.to + 1;
    return {
      shotId,
      sceneId,
      description,
      subject,
      action: '',
      environment: '',
      dialogue,
      narration: '',
      sound: '',
      music: '',
      cameraShot: '',
      cameraAngle: '',
      cameraMovement: '',
      composition: '',
      lighting: '',
      mood: '',
      duration: null,
      visualPrompt: description,
      motionPrompt: '',
      videoPrompt: '',
      negativePrompt: '',
      cameraIntent: '',
      audioIntent: '',
      generationIntent: '',
      characterRefs: [],
      locationRefs: [],
      propRefs: [],
      referenceAssets: [],
      sourceChapterId: chapterId,
      sourceDocumentId: documentId,
      sourceRevision,
      sourceParagraphIds: [shotId],
      sourceParagraphChecksums: [''],
      sourceTextFingerprint: null,
      sourceTextRange: range,
      shotOverrides: { costume: '', appearance: '', props: '', location: '', lighting: '', mood: '' },
      generationMetadata: {},
    };
  });
  return inspectProductionPackage({
    kind: 'PromptPrimProductionPackage',
    schemaVersion: 1,
    packageId: 'manual:' + sourceRevision,
    projectId,
    chapterId,
    documentId,
    sourceRevision,
    project: { id: projectId, title: 'MediaKie', bookId: '' },
    chapter: { id: chapterId, title: 'Manual script', documentId },
    scenes: [
      {
        sceneId,
        chapterId,
        title: 'Manual scene',
        summary: text,
        location: '',
        time: '',
        mood: '',
        narrativePurpose: '',
        dialogue: '',
        participatingCharacters: [],
        locationRefs: [],
        sourceChapterId: chapterId,
        sourceDocumentId: documentId,
        sourceRevision,
        sourceParagraphIds: shots.map((s) => s.shotId),
        sourceParagraphChecksums: shots.map(() => ''),
        sourceTextFingerprint: null,
        sourceTextRange: { from: 0, to: text.length },
        shots,
      },
    ],
    entities: [],
    assets: [],
    prompts: shots.map(({ shotId, visualPrompt, motionPrompt, videoPrompt, negativePrompt }) => ({
      shotId,
      visualPrompt,
      motionPrompt,
      videoPrompt,
      negativePrompt,
    })),
    generationIntent: shots.map(({ shotId, generationIntent, cameraIntent, audioIntent, duration }) => ({
      shotId,
      generationIntent,
      cameraIntent,
      audioIntent,
      duration,
    })),
    sourceTraceability: shots.map(
      ({
        shotId,
        sourceChapterId,
        sourceDocumentId,
        sourceRevision,
        sourceParagraphIds,
        sourceParagraphChecksums,
        sourceTextFingerprint,
        sourceTextRange,
      }) => ({
        shotId,
        sourceChapterId,
        sourceDocumentId,
        sourceRevision,
        sourceParagraphIds,
        sourceParagraphChecksums,
        sourceTextFingerprint,
        sourceTextRange,
      }),
    ),
  });
}
