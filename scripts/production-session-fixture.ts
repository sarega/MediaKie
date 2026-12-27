import { emptyStudio, type ProductionAsset, type ProductionSequence } from '../src/models/assets';
import { planSession, applySession, type SessionCommand } from '../src/models/sessionCommands';
import { sample } from '../src/models/productionSession';

export const media = (id: string, kind: ProductionAsset['kind'], duration?: number): ProductionAsset => ({
  id,
  name: id,
  kind,
  role: 'other',
  tags: [],
  url: '/library/' + id + (kind === 'audio' ? '.wav' : kind === 'video' ? '.mp4' : '.png'),
  source: 'imported',
  createdAt: '2026-12-27',
  metadata: { duration },
});
export const tones = { A: 330, B: 440, word: 660, rain: 100, guide: 1200, fx: 880 };
export const pilotAssets = [
  media('A', 'audio', 8),
  media('B', 'audio', 6),
  media('word', 'audio', 0.5),
  media('rain', 'audio', 72),
  media('guide', 'audio', 72),
  media('fx', 'audio', 1),
  media('still', 'image'),
  media('camera', 'video', 4),
  media('angle', 'video', 4),
];
export const span = (from: number, to: number) => ({ from: sample(from), to: sample(to) });
export function pilot() {
  let q: ProductionSequence = emptyStudio().sequence;
  const run = (c: SessionCommand) => {
    q = applySession(q, planSession(q, pilotAssets, c));
  };
  run({ op: 'scene.context', value: { lighting: 'evening', location: 'ห้องเช่า', sound: 'ฝนเบา ๆ' } });
  for (const name of ['A', 'B'])
    run({ op: 'voice.save', voice: { name, language: 'th', notes: 'Synthetic fixture', permission: 'local' } });
  const beats = [0, 12, 26, 40, 56, 72];
  const lines = [
    'ดอกนี้ยังไขยากเหมือนเดิมเลยนะ',
    'เก็บไว้สิ เดี๋ยวพรุ่งนี้ก็ต้องมาอีก',
    'พรุ่งนี้เราไม่ได้มาแล้ว',
    'แล้วต้นไม้ล่ะ',
    'ฝากรดน้ำด้วยนะ',
  ];
  lines.forEach((line, i) =>
    run({ op: 'beat.save', beat: { label: line, intent: 'Beat ' + (i + 1), ...span(beats[i], beats[i + 1]) } }),
  );
  const line = (n: number, speaker: number, at: number, text = lines[n]) => {
    run({
      op: 'audio.add',
      assetId: speaker ? 'B' : 'A',
      department: 'Dialogue',
      speakerId: q.session.voices[speaker].id,
      offset: sample(at),
      text,
      beatId: q.session.beats[n].id,
    });
  };
  line(0, 0, 3);
  line(1, 1, 21);
  line(1, 0, 25, 'พรุ่งนี้…');
  run({ op: 'audio.trim', audioId: q.audio.at(-1).id, source: span(0, 1) });
  line(2, 0, 28);
  line(3, 1, 39);
  line(4, 0, 57);
  run({ op: 'audio.add', assetId: 'rain', department: 'Ambience', offset: 0, volume: 0.25 });
  run({ op: 'audio.add', assetId: 'guide', department: 'Voice', offset: 0, guide: true, volume: 0.5 });
  const audioOnly = q;
  for (const beat of q.session.beats)
    run({ op: 'shot.add', assetId: 'still', range: { from: beat.from, to: beat.to }, beatId: beat.id });
  return { audioOnly, animatic: q };
}
