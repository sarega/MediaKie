import {ui} from '../../i18n';
import { sourceStatus } from '../../models/scriptImport';
import { bounceChanged } from '../../models/soundPlan';
import { continuityChanges } from '../../models/continuity';
import { SoundStudio } from './SoundStudio';
import React, { useState } from 'react';
import type { SequenceClip } from '../../models/assets';
import { activeComp } from '../../models/takeStack';
import {
  linkRoles,
  pictureClips,
  pictureLocation,
  promptText,
  sample,
  type LinkRole,
  type PromptAsset,
} from '../../models/productionSession';
import { AddAudio, CueList, CueEditor } from './AudioCues';
import { ShotReference } from './ShotReference';
import {
  btn,
  card,
  ContextEditor,
  hint,
  input,
  MediaSelect,
  primary,
  row,
  Switch,
  Tabs,
  time,
  useSession,
} from './controls';

function RolePicker({
  value,
  change,
  local,
  label,
}: {
  value: LinkRole;
  change: (role: LinkRole) => void;
  local?: boolean;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      className={input + ' flex-1'}
      value={value}
      onChange={(e) => change(e.target.value as LinkRole)}
    >
      {linkRoles.map((r) => (
        <option key={r} value={r} disabled={local && r === 'Reference'}>
          {ui(r)}
        </option>
      ))}
    </select>
  );
}
function Media({ clip }: { clip: SequenceClip }) {
  const { assets, run, attach, notice, picture, store, sequence } = useSession();
  const [id, pick] = useState(''),
    [role, assign] = useState<LinkRole>('Reference'),
    [over, setOver] = useState(false);
  const clipId = clip.id;
  const visual = assets.find((a) => a.id === id)?.kind === 'video';
  const d = clip.bundle.draft;
  const generated =
    store?.snapshots
      .filter((s) => s.shotId === clip.bundle.shotId && s.target !== 'Storyboard')
      .flatMap((s) => store.jobs.find((j) => j.snapshotId === s.snapshotId)?.outputAssetIds ?? []) ?? [];
  const add = (assetId: string, extra?: typeof assets) => run({ op: 'media.add', clipId, assetId, role }, extra);
  async function drop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    const id = e.dataTransfer.getData('application/x-mediakie-asset');
    const shared = e.dataTransfer.getData('application/x-mediakie-shared-asset');
    if (id) add(id);
    else if (shared) {
      const item = await attach(shared);
      if (item) add(item.id, [item]);
      else notice('Unable to attach this shared asset.');
    } else notice('Drop media from the project or shared Library.');
  }
  return (
    <div className="space-y-2">
      <div className={card}>
        <div className={row}>
          <strong className="mr-auto">{ui('Picture')}</strong>
          {clip.takeStack && (
            <button className={btn} onClick={() => picture(clipId)}>
              {ui('Picture comp ·')} {clip.takeStack.active}
            </button>
          )}
        </div>
        {clip.takeStack && (
          <Switch
            label={ui('Original audio')}
            value={!d.muteOriginal}
            change={(on) => run({ op: 'bundle.original', clipId, muted: !on })}
          />
        )}
        {!clip.takeStack &&
          generated.map((assetId) => (
            <button key={assetId} className={btn} onClick={() => run({ op: 'picture.add', clipId, assetId })}>
              {ui('Use')} {assets.find((a) => a.id === assetId)?.name} {ui('as picture')}
            </button>
          ))}
      </div>
      <div
        data-testid="bundle-drop"
        className={card + ' border-dashed ' + (over ? 'border-teal-300 bg-teal-950' : 'border-neutral-600')}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <p className="text-xs font-medium text-teal-200">{ui('Drop media here or choose a Library asset')}</p>
        <MediaSelect label={ui('Bundle asset')} value={id} onChange={pick} />
        <div className={row}>
          <RolePicker value={role} label={ui('New media role')} change={assign} />
          <button
            className={primary}
            disabled={!id}
            onClick={() => {
              if (add(id)) pick('');
            }}
          >
            {ui('Link asset')}
          </button>
        </div>
        {visual && (
          <button
            className={btn}
            onClick={() => {
              if (run({ op: 'picture.add', clipId, assetId: id })) pick('');
            }}
          >
            {clip.takeStack ? ui('Add picture take') : ui('Use video as picture')}
          </button>
        )}
      </div>
      <p className={hint}>
        {ui('References enter Shooting. Guides stay in preview. Source, output and final links document the shot. Use Audio for the mix.')}
      </p>
      {d.media.map((m) => {
        const a = assets.find((x) => x.id === m.assetId);
        return (
          <div className={card} key={m.id}>
            <div className={row}>
              {a?.kind === 'image' && <img alt="" src={a.url} className="h-9 w-12 rounded object-cover" />}
              <span className="min-w-0 flex-1 truncate" title={a?.name}>
                {a?.name ?? ui('Missing')}
              </span>
              <span className={hint}>{a && ui(a.kind)}</span>
            </div>
            {m.range && (
              <p className={hint}>
                {time(m.range.from)} – {time(m.range.to)} · {m.range.cueIds.length} {ui('cues')}
                {m.range.localOnly ? ' ' + ui('· Local') : ''}
                {bounceChanged(sequence, m.range) && ' ' + ui('· Outdated · bounce again')}
              </p>
            )}
            {a?.kind === 'audio' && <audio controls className="h-8 w-full" preload="none" src={a.url} />}
            <div className={row}>
              <RolePicker
                value={m.role}
                label={ui('Role of') + ' ' + a?.name}
                local={m.range?.localOnly}
                change={(role) => run({ op: 'media.role', clipId, id: m.id, role })}
              />
              <button
                className={btn}
                aria-label={ui('Unlink') + ' ' + a?.name}
                onClick={() => run({ op: 'media.remove', clipId, id: m.id })}
              >
                {ui('Unlink')}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
function PromptCard({ clipId, p }: { key?: string; clipId: string; p: PromptAsset }) {
  const { run } = useSession();
  const [text, write] = useState(promptText(p));
  const id = p.id;
  return (
    <div className={card}>
      <div className={row}>
        <RolePicker
          value={p.role}
          label={ui('Prompt role')}
          change={(role) => run({ op: 'prompt.role', clipId, id, role })}
        />
        <select
          aria-label={ui('Prompt revision')}
          className={input + ' flex-1'}
          value={p.active}
          onChange={(e) => run({ op: 'prompt.select', clipId, id, revisionId: e.target.value })}
        >
          {p.revisions.map((v, i) => (
            <option value={v.id} key={v.id}>
              {ui('Rev')} {i + 1}
            </option>
          ))}
        </select>
      </div>
      <textarea
        value={text}
        aria-label={ui('Prompt text')}
        rows={4}
        maxLength={50000}
        onChange={(e) => write(e.target.value)}
        className={input}
      />
      <div className={row}>
        <button
          className={primary}
          disabled={!text.trim() || text === promptText(p)}
          onClick={() => run({ op: 'prompt.save', clipId, id, text })}
        >
          {ui('Save revision')}
        </button>
        <button className={btn} onClick={() => run({ op: 'prompt.remove', clipId, id })}>
          {ui('Unlink')}
        </button>
      </div>
    </div>
  );
}
function Prompts({ clip }: { clip: SequenceClip }) {
  const { run, sequence: q, studio } = useSession();
  const [text, write] = useState('');
  const clipId = clip.id,
    items = clip.bundle.draft.prompts;
  const reusable = pictureClips(q)
    .filter((c) => c.id !== clipId)
    .flatMap((c) =>
      (c.bundle?.draft.prompts ?? [])
        .filter((p) => !items.some((x) => x.id === p.id))
        .map((p) => ({ sourceClipId: c.id, p })),
    );
  return (
    <div className="space-y-2">
      <p className={hint}>
        {ui('Source, Reference and Final text go into Shot Direction. Guide and Output stay here for comparison.')}
      </p>
      {items.map((p) => (
        <PromptCard key={p.id + p.active} p={p} clipId={clipId} />
      ))}
      <div className={card}>
        <textarea
          className={input}
          aria-label={ui('New prompt')}
          rows={3}
          placeholder={ui('Add direction for this shot…')}
          value={text}
          maxLength={50000}
          onChange={(e) => write(e.target.value)}
        />
        <button
          className={primary}
          disabled={!text.trim()}
          onClick={() => {
            if (run({ op: 'prompt.save', clipId, text })) write('');
          }}
        >
          {ui('Add prompt')}
        </button>
        {!!studio?.promptAssets?.length&&<label className="block">{ui('Project prompts')}
          <select className={input} aria-label={ui('Project prompts')} value="" onChange={e=>{
            const asset=studio.promptAssets.find(p=>p.id===e.target.value);
            if(asset)write(promptText(asset));
          }}>
            <option value="">{ui('Load an extracted prompt…')}</option>
            {studio.promptAssets.map(p=><option key={p.id} value={p.id}>{promptText(p).slice(0,90)}</option>)}
          </select>
        </label>}
        {!!reusable.length && (
          <select
            className={input}
            aria-label={ui('Reuse prompt')}
            value=""
            onChange={(e) => {
              const x = reusable[Number(e.target.value)];
              if (x) run({ op: 'prompt.reuse', clipId, sourceClipId: x.sourceClipId, id: x.p.id });
            }}
          >
            <option value="">{ui('Reuse another shot’s prompt')}</option>
            {reusable.map(({ p }, i) => (
              <option key={i} value={i}>
                {promptText(p).slice(0, 60)}
              </option>
            ))}
          </select>
        )}
      </div>
      <ContextEditor key={JSON.stringify(clip.bundle.draft.context)} clipId={clipId} />
    </div>
  );
}

function Sound({ clip }: { clip: SequenceClip }) {
  const { run, sequence: q, playhead } = useSession();
  const [id, open] = useState('');
  const clipId = clip.id,
    audio = clip.bundle.draft.audio;
  const lane = audio.find((a) => a.id === id);
  const loc = pictureLocation(q, clipId);
  const at =
    playhead >= loc.offset && playhead < loc.offset + loc.duration
      ? clip.start + (playhead - loc.offset) * (clip.speed ?? 1)
      : clip.start;
  if (lane)
    return (
      <CueEditor
        key={[lane.id, lane.start, lane.end, lane.offset, lane.cue.text, lane.cue.performance].join('|')}
        clipId={clipId}
        a={lane}
        back={() => open('')}
      />
    );
  return (
    <div className="space-y-2">
      <SoundStudio clipId={clipId} />
      <CueList items={audio} open={open} />
      {audio.length > 0 && (
        <details>
          <summary className="cursor-pointer py-1 text-xs">{ui('Unpack to timeline')}</summary>
          <p className={hint}>
            {ui('Save this version, then move the visible sound to scene tracks. The picture, prompts and refs stay linked.')}
          </p>
          <button className={btn} onClick={() => run({ op: 'bundle.unpack', clipId })}>
            {ui('Unpack sound')}
          </button>
        </details>
      )}
      <AddAudio clipId={clipId} offset={sample(at)} after={open} />
      {q.audio.some((a) => a.cue) && <ShotReference clipId={clipId} />}
    </div>
  );
}
const tabs = ['Media', 'Audio', 'Prompts', 'Versions'] as const;
export function BundleInspector({ clip }: { key?: string; clip: SequenceClip }) {
  const { run, sequence: q, assets, shoot, store, switchPanel, selectedIds, playhead } = useSession();
  const [tab, set] = useState<(typeof tabs)[number]>('Media');
  const b = clip.bundle,
    clipId = clip.id;
  const audioIds = q.audio.filter((a) => selectedIds.includes(a.id)).map((a) => a.id);
  const source = assets.find((x) => x.id === clip.assetId);
  if (!b) {
    const start = pictureLocation(q, clipId).offset;
    const frame = clip.takeStack
      ? Math.round((clip.start + Math.max(0, playhead - start) * (clip.speed ?? 1)) * clip.takeStack.fps)
      : 0;
    const takes = clip.takeStack ? activeComp(clip.takeStack).segments : [];
    const current = takes.find((s) => s.endFrame > frame) ?? takes[0];
    const original = store?.snapshots.find((s) => s.snapshotId === current?.takeId && s.bundle);
    return (
      <div className={card}>
        <h3 className="break-words text-sm font-semibold">{source?.name}</h3>
        <p className={hint}>
          {ui('Keep the full picture, alternate sound, references and prompt revisions together through trims and cuts.')}
        </p>
        {original && <p className="text-teal-200">{ui('Includes this take’s saved direction and references.')}</p>}
        <button
          className={primary}
          onClick={() => run({ op: 'bundle.make', clipId, takeId: original?.snapshotId })}
        >
          {ui('Make Bundle')}
        </button>
        {audioIds.length > 0 && (
          <button
            className={btn}
            onClick={() => run({ op: 'bundle.make', clipId, audioIds, takeId: original?.snapshotId })}
          >
            {ui('Include')} {audioIds.length} {ui('selected audio clips')}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      <div className={row}>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold" title={source?.name}>
            {source?.name}
          </h3>
          <p className={hint}>
            {b.draft.audio.length} {ui('lanes ·')} {b.draft.prompts.length} {ui('prompts')}
          </p>
        </div>
        <button className={primary} onClick={() => shoot(clipId)}>
          {ui('To Shooting ↗')}
        </button>
      </div>
      {b.draft.script && (
        <button className={btn + ' w-full break-words'} onClick={() => switchPanel('script')}>
          {ui('Script ·')} {b.draft.script.shotId} · {sourceStatus(q.session?.script, b.draft.script)}
        </button>
      )}
      {q.clips.includes(clip) && (
        <button className={btn + ' w-full text-teal-200'} onClick={() => switchPanel('continuity')}>
          {ui('Continue Shot / Fit the Gap')}
        </button>
      )}
      {q.session?.continuity?.some(
        (r) => r.id === b.draft.continuationId && continuityChanges(q, r, store).length > 0,
      ) && <p className="text-amber-300">{ui('Outdated · source picture or performance changed')}</p>}
      <Tabs items={tabs} value={tab} onChange={set} />
      {tab === 'Audio' ? (
        <Sound clip={clip} />
      ) : tab === 'Media' ? (
        <Media clip={clip} />
      ) : tab === 'Prompts' ? (
        <Prompts clip={clip} />
      ) : (
        <>
          <div className={row}>
            <button className={primary} onClick={() => run({ op: 'bundle.version', clipId })}>
              {ui('Save Bundle version')}
            </button>
            <button className={btn} onClick={() => run({ op: 'bundle.fork', clipId, offset: sample(playhead) })}>
              {ui('New Bundle at playhead')}
            </button>
          </div>
          <p className={hint}>
            {ui('Choose a gap on V1 to start an independent shot using this media, sound and direction.')}
          </p>
          <p className={hint}>
            {ui('Restoring saves the current draft first. Scene tracks stay in place, including sound you already unpacked.')}
          </p>
          {b.versions
            .map((v, i) => (
              <div className={card} key={v.id}>
                <strong>{ui('Version')} {i + 1}</strong>
                <p className={hint}>
                  {v.content.audio.length} {ui('lanes ·')} {v.content.media.length} {ui('assets ·')} {v.content.prompts.length}{' '}
                  {ui('prompts')}
                </p>
                {v.content.prompts[0] && (
                  <p className="line-clamp-2 break-words">{promptText(v.content.prompts[0])}</p>
                )}
                <button className={btn} onClick={() => run({ op: 'bundle.restore', clipId, versionId: v.id })}>
                  {ui('Restore v')}{i + 1}
                </button>
              </div>
            ))
            .reverse()}
        </>
      )}
    </div>
  );
}
