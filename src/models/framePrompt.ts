import type { ProductionAsset, ProductionSequence, ProductionStudio, SequenceClip } from './assets';
import { audioDuration, clipSpeed, sequenceLayout } from './sequence';
import { contextKeys, pictureLocation, promptText, resolvedDirection, sample } from './productionSession';
import { compFrame } from './timelineGenerate';
import { activeComp } from './takeStack';
import { indexPlan } from './shooting';
import { composeSceneRuleLines, type SceneRules } from './sceneRules';
import { maxFrameContext } from './framePromptTypes';

interface FrameContext {
  studio?: ProductionStudio;
  sequence?: ProductionSequence;
  assets?: ProductionAsset[];
  source?: ProductionAsset;
  clipId?: string;
  time?: number;
  rules?: SceneRules;
}

function draftAt(clip: SequenceClip, time: number) {
  const stack = clip.takeStack;
  if (stack && clip.takeDrafts?.length) {
    const frame = Math.floor((clip.start + time * clipSpeed(clip)) * stack.fps + 1e-6);
    const take = activeComp(stack).segments.find((s) => frame >= s.startFrame && frame < s.endFrame)?.takeId;
    const draft = clip.takeDrafts.find((t) => t.takeId === take);
    if (draft) return draft.content;
  }
  return clip.bundle?.draft;
}

// Only short, reviewable excerpts. Project files, URLs, unused takes and raw settings stay local.
export function frameContext({
  studio,
  sequence = studio?.sequence,
  assets = [],
  source,
  clipId,
  time = 0,
  rules,
}: FrameContext) {
  const lines: string[] = [];
  const clean = (s: string, max = 240) =>
    s
      ?.replace(/(?:data:\S+|(?:file|https?):\/\/\S+|\/(?:Users|private|Volumes|api)\/\S+)/gi, '[link]')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  const add = (label: string, value?: string, max?: number) => {
    const text = clean(value, max);
    if (text) lines.push(label + ' — ' + text);
  };
  const generated = (a?: ProductionAsset) => a?.generationPrompt?.original || a?.generationPrompt?.submitted;
  add('Story', studio?.brief, 420);
  add('Look', studio?.look);
  add('Sequence', studio?.activeSequence?.name);
  add('Source image or video prompt', generated(source), 420);
  if (sequence) {
    const q = sequence;
    const layout = sequenceLayout(q.clips, q.fps).filter((i) => !i.clip.disabled);
    const selected = clipId && pictureLocation(q, clipId);
    const at = selected
      ? Math.max(selected.offset, Math.min(time, selected.offset + selected.duration - 1 / q.fps))
      : time;
    const current = selected || layout.filter((i) => at >= i.offset && at < i.offset + i.duration).at(-1);
    const preceding = layout
      .filter((i) => i.offset < (current?.offset ?? at) && i.clip.id !== current?.clip.id)
      .at(-1);
    const following = layout.find((i) => i.offset > (current?.offset ?? at) && i.clip.id !== current?.clip.id);
    add('Timeline', `${q.ratio} · ${q.fps} fps · ${at.toFixed(2)}s`);
    const scene = studio?.scenes.find(
      (s) =>
        s.id === studio.shots.find((x) => x.id === current?.clip.shotId)?.sceneId ||
        'scene_' + s.id === studio?.activeSequence?.id,
    );
    if (scene) add('Scene', [scene.title, scene.notes].filter(Boolean).join(' · '));
    const beat = q.session?.beats.find((b) => sample(at) >= b.from && sample(at) < b.to);
    if (beat) add('Beat', [beat.label, beat.intent].filter(Boolean).join(' · '));
    const bundle = current && draftAt(current.clip, at - current.offset);
    const direction = resolvedDirection(q, { ...bundle, beatId: bundle?.beatId ?? beat?.id });
    for (const k of contextKeys) add(k, direction[k], 130);
    const describe = (label: string, clip: SequenceClip, relative: number) => {
      const shot = studio?.shots.find((s) => s.id === clip.shotId);
      const draft = draftAt(clip, relative);
      const active = compFrame(q, clip, relative) ?? clip;
      const asset = assets.find((a) => a.id === active.assetId);
      const text = draft?.prompts.map(promptText).filter(Boolean).slice(0, 2).join(' · ') || generated(asset);
      const detail = [
        shot?.title,
        shot?.action,
        shot?.camera,
        shot?.lighting,
        shot?.dialogue,
        text || (!shot ? asset?.name : ''),
      ]
        .filter(Boolean)
        .join(' · ');
      add(label, detail, label === 'Current shot' ? 720 : 480);
    };
    if (preceding) describe('Previous shot', preceding.clip, Math.max(0, preceding.duration - 1 / q.fps));
    if (current) describe('Current shot', current.clip, at - current.offset);
    if (following) describe('Next shot', following.clip, 0);
    const script = q.session?.script;
    const link = bundle?.script ?? beat?.script;
    if (
      script &&
      link &&
      link.document === script.id &&
      script.slots.some((s) => s.id === link.slot && s.version === link.version)
    ) {
      const scene = script.source.scenes.find((s) => s.shots.some((x) => x.shotId === link.shotId));
      const shot = scene?.shots.find((x) => x.shotId === link.shotId);
      if (shot) {
        add('Script scene', [scene.title, scene.summary, scene.narrativePurpose].filter(Boolean).join(' · '), 280);
        add(
          'Script shot',
          [shot.description, shot.subject, shot.action, shot.environment, shot.cameraMovement, shot.dialogue]
            .filter(Boolean)
            .join(' · '),
          380,
        );
      }
    }
    const plan = bundle?.shootingDraft?.plan ?? q.shooting;
    if (plan) {
      const frame = bundle?.shootingDraft
        ? bundle.shootingDraft.anchorFrame + Math.floor((at - current.offset) * plan.fps)
        : Math.floor(at * plan.fps);
      const active = indexPlan(plan).resolveAt(frame);
      let count = 0;
      for (const { track, region } of active.bindings) {
        if (count >= 4) break;
        if (region.kind === 'text') {
          add('Shooting · ' + track.role, region.text, 130);
          count++;
        }
        if (region.kind === 'state' && region.value) {
          add('Shooting · ' + track.role, region.value, 130);
          count++;
        }
      }
    }
    const near = (a: { offset: number }, b: { offset: number }) =>
      Math.abs(a.offset - at) - Math.abs(b.offset - at);
    const shotCues = (bundle?.audio ?? []).map((a) => ({ ...a, offset: current.offset + a.offset }));
    const cues = [...q.audio, ...shotCues]
      .filter(
        (a) =>
          a.cue?.text &&
          !a.disabled &&
          !a.muted &&
          !q.session?.voices.some((v) => v.id === a.cue.speakerId && v.permission === 'local') &&
          a.offset < at + 6 &&
          a.offset + audioDuration(a) >= at - 6,
      )
      .sort(near)
      .slice(0, 3)
      .sort((a, b) => a.offset - b.offset);
    for (const a of cues) add(a.cue.department + ' at ' + a.offset.toFixed(2) + 's', a.cue.text, 180);
    for (const m of (q.markers ?? []).filter((m) => Math.abs(m.time - at) <= 6).slice(0, 3))
      add('Marker at ' + m.time.toFixed(2) + 's', m.label, 100);
  }
  const sceneRules = composeSceneRuleLines(rules);
  add('Scene rules', [...sceneRules.prefixLines, sceneRules.audioLine].filter(Boolean).join(' '));
  return lines.join('\n').slice(0, maxFrameContext);
}
