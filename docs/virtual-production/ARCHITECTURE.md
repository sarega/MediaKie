# สัญญาข้อมูลของ Shot Bundle และ Scene

[รับช่วงงาน](HANDOFF.md) · [PRD](PRD.md) · [แผนพัฒนา](ROADMAP.md) · [ทดสอบซ้ำ](PILOT.md)

## เจ้าของเวลาและข้อมูล

| ตำแหน่งในโปรเจกต์ | หน้าที่ |
|---|---|
| `ProductionLibrary.assets` | เก็บสื่อจริงในโปรเจกต์ ใช้ ID ของไฟล์ที่แนบเข้าโปรเจกต์แล้ว รวมถึงสื่อที่มาจาก Shared Library |
| `ProductionSequence.session` | ค่าตั้งต้นของฉาก รายชื่อผู้พูด เลขแทร็ก สิทธิ์สำหรับเสียงอ้างอิง และ Beat เรียงตามเวลา แต่ละ Named Sequence เปิดทำงานแยกกันได้ |
| `sequence.audio[].cue` | การแสดงที่อยู่บนเวลาฉาก มีข้อความ คำกำกับ ผู้พูด Beat บทบาทเสียง รายการ Take และ Comp ที่เลือก ผู้ตัดต่อยังขยับเสียงเองบนแทร็ก A ได้ |
| `clip.bundle.draft` | ชุดทำงานของช็อตบน V1 หรือ overlay มี media links, Prompt assets, ค่ากำกับเฉพาะช็อต และเสียงในเวลาต้นฉบับของช็อต |
| `clip.bundle.versions[]` | สำเนาที่ผู้กำกับบันทึกไว้ รวม ID ของ picture และ Picture Comp ตอนบันทึก การ Restore เก็บฉบับก่อนคืนค่าอีกครั้ง แยกจาก Undo ชั่วคราวของหน้าจอ |
| `clip.takeStack` | เลือกเฟรมภาพจาก Take ที่เจนหรือวิดีโอใน Library ใช้ shotId เดิมเมื่อถ่ายซ้ำ การแตก Bundle ในช่องว่างให้ shotId ใหม่ |
| `studio.shootingTakes` | เก็บแผนที่ตรึงไว้ตอนส่งเจน ผลการทำงาน และฉบับแก้ไขแบบเดิมของ Shooting ถ้าเริ่มจาก Shot Bundle จะเก็บสำเนา draft ณ เวลานั้นใน `snapshot.bundle.session` ด้วย |

ดู [ชนิดข้อมูล](../../src/models/productionSession.ts), [โครงเดิม](../../src/models/assets.ts) และ [การตรวจรูปแบบ](../../src/models/sessionValidation.ts) ใช้ schema 1 ในฟิลด์เสริม โดยคง schema หลักของ production.json คลิปเดิมที่ไม่มีฟิลด์เหล่านี้ทำงานได้ทันที ไม่ต้องแปลงทั้งโปรเจกต์

- Picture ใช้ frame rate ของช็อต ช่วงเสียงใหม่ใช้จำนวนเต็มที่ 48,000 samples ต่อวินาที เวลาแบบช่วงรวมต้น ปลายเปิด `[from, to)` โครงคลิปของ Editor เดิมยังใช้วินาที แปลงเมื่อเข้าออกคำสั่งด้วย `sample` และ `seconds` ส่วนรอยต่อระหว่างเฟรมกับ sample ใช้ [timebase](../../src/models/timebase.ts)
- ใช้ clipId ระบุตำแหน่งใช้งานเมื่อ Split หรือ Duplicate อาจมีหลายตำแหน่งอ้าง shotId เดียวกัน เมื่อแก้ draft ให้แทนที่เฉพาะตำแหน่งที่เลือก รักษาแหล่งและ Comp เต็มไว้ก่อน trim
- Prompt มี ID และรายการ revision ที่ชี้กลับไปฉบับแม่ การเลือก revision เปลี่ยน active เท่านั้น การใช้ Prompt เดิมในอีกช็อตคัดลอกประวัติ ณ จุดนั้น แก้ต่อแยกกันได้
- Context ของ Scene ถูกนำมาใช้ก่อน ค่าเฉพาะช็อตทับเป็นรายช่อง ล้างช่องแล้วบันทึกเพื่อกลับไปใช้ค่าของ Scene ส่วนการอนุมานความต่อเนื่องและการจัดการข้อขัดแย้งข้ามช็อตอยู่ P4
- การย้ายรอยตัดภาพ Gap, Ripple และ Speed รักษา Scene cue ไว้ เสียงที่เก็บใน Bundle เคลื่อนตามภาพ ถ้าต้องการให้คำพูดข้ามรอยตัด ให้วางเป็น Scene cue ตั้งแต่แรกหรือ Unpack เสียงออกมาก่อน

## คำสั่งภายใน

ใช้ [SessionCommand](../../src/models/sessionCommands.ts) กับ sequence ปัจจุบันและรายการสื่อในโปรเจกต์ กระบวนการ inspect → plan → apply ใช้ได้จาก UI หรือการทดสอบ Node โดยไม่เรียกโมเดล คำสั่งเปลี่ยนข้อมูลในหน่วยความจำ แยกการบันทึกและการเรนเดอร์สื่อออกจากขั้นนี้

```ts
const before = inspectSession(sequence);
const change = planSession(sequence, assets, {
  op: 'audio.edit',
  audioId: actorClip.id,
  offset: sample(actorClip.offset) + 24000,
}, studio.shootingTakes);
const after = applySession(sequence, change);
const undo = applySession(after, change, true);
```

- Plan มี schema, requestId, คำสั่ง, ข้อมูลก่อนและหลัง, ผลต่าง ID สื่อ, ค่าใช้จ่ายและจำนวนคำสั่งภายนอกเป็นศูนย์ ID ที่สร้างถูกตรึงตอนวางแผน เปรียบเทียบ sequence ก่อน apply และ undo ป้องกันการทับการแก้ไขอื่น การบันทึกยังใช้ revision ของ Library
- UI เรียกผ่าน `runSession` และ commit เดิมใน [SequenceEditor](../../src/components/SequenceEditor.tsx) ตรวจ lock และ transition ก่อนรวมเข้า Undo/Redo ให้ใช้ plan ที่สร้างในโปรเซสเดียวกันเท่านั้น การรับคำสั่งจาก CLI ภายนอก การตรวจตัวตน การกันงบ และการทำงานซ้ำข้ามโปรเซสอยู่ P6
- กลุ่มคำสั่งจัดการ Scene ได้แก่ scene.context, voice.save, beat.save, beat.remove และ shot.add กลุ่ม Bundle ได้แก่ bundle.make, fork, version, restore, context, original, unpack รวมถึง media, prompt และ picture ดูรายการชนิดข้อมูลจริงก่อนเพิ่มคำสั่ง
- กลุ่ม audio, take และ comp ใช้ได้ทั้งสองบริบท เมื่อส่ง clipId จะทำงานภายใน Bundle เมื่อไม่มี clipId จะทำกับ Scene การใช้ไฟล์แก้คำสั้น ๆ กำหนด `sourceIn: 0` สำหรับการเริ่มจากต้นไฟล์และกำหนด range เป็นตำแหน่งใน Comp ปฏิเสธช่วงเกินต้นฉบับ ไม่ยืดคำหรือเลื่อนเพื่อนบ้าน

## เสียงที่ได้ยินและไฟล์ส่งออก

[sessionPlayback](../../src/models/sessionPlayback.ts) เลือกเสียงจากแต่ละ Comp และตัดช่วงตามขอบคลิปก่อน [compSequence](../../src/models/takeStack.ts) ขยายภาพ จึงไม่ทำซ้ำเสียงเมื่อภาพมีหลาย cut ข้อมูลที่คำนวณเป็นสำเนาสำหรับ Preview, Native mixer และ Export ไม่บันทึกทับต้นฉบับ เสียง Music เข้า bus ดนตรี Dialogue และ Voice เข้า bus เสียงพูด Foley, SFX และ Ambience แยกจากตัวกระตุ้น ducking

| เส้นทาง | พฤติกรรม |
|---|---|
| Radio Play | ฟังเสียงบน Scene และใน Bundle เปิดหรือปิด Guide ได้ ไม่มีเสียงฝังในกล้อง ไม่มี limiter หรือ loudness master ของ export |
| Bounce to Bundle | เลือก Dialogue กับ Voice บน Scene ที่ไม่ mute รวมไกด์เสียงพูดที่เปิดอยู่ เลือกช่วงและ handles แล้วตัดจาก mix เดียว บันทึกไฟล์ WAV ใหม่พร้อมที่มาของ cue และ source IDs |
| Shooting | Guide เข้าแบบ preview ตัว Reference จะถูกตรวจอีกครั้งตาม capability ของโมเดล การเปิดสำเนาไม่ส่งคำขอเจน แผนกลางของฉากคงเดิม |
| Final | ใช้ Comp ที่เลือก ยกเว้น Guide เสียงกล้องตาม Original audio และ Mute ของคลิป ลิงก์ Ref ไม่มีผลต่อ mix |

[ปลายทาง Radio Play](../../providers/production-export.ts) ใช้ POST /api/projects/:projectId/sequence/radio-play พร้อม revision, sequence, monitor, from และ to ส่งคืน WAV stereo PCM 16-bit ช่วงละไม่เกิน 20 นาที ใช้ FFmpeg ในเครื่อง อ่านเฉพาะไฟล์ที่ผ่านการตรวจในโปรเจกต์ และลบ scratch หลังจบ ส่วนการเก็บ WAV เข้า Library ต้องส่ง X-Library-Revision

เสียงที่ไม่มีผู้พูดหรือยังไม่ยืนยันการใช้กับ provider จะได้สถานะ local guide ในการ bounce ทั้งไฟล์ ถ้ามีหลายตัวละครต้องยืนยันครบก่อนสร้าง Reference ใหม่ สถานะนี้กำกับเส้นทาง Bundle → Shooting ผู้ใช้ต้องตรวจสิทธิ์ของไฟล์ที่นำเข้าแยกหรือแนบผ่านช่องทางอื่นเอง

## การเปิดคืนและกู้ข้อมูล

เก็บ snapshot ของ production.json ก่อนบันทึก Session ครั้งแรกใน `production.before-sessions.json` ภายในโฟลเดอร์โปรเจกต์ โดยคงไฟล์ก่อน Shooting ของระบบเดิม การเปิดคืนให้ปิดแอป สำรองทั้งโฟลเดอร์ แล้วทดสอบเปลี่ยนชื่อไฟล์สำรองเป็น production.json ในสำเนา การคืน metadata ต้องใช้ไฟล์สื่อเดิมประกอบด้วย

การถอด media link มีผลต่อ draft ที่เลือก การลบไฟล์จริงต้องตรวจทุก sequence, เวอร์ชัน, source ของเสียงที่ bounce, Take ที่ยังไม่ใช้ และ snapshot เดิม ผู้ดูแล Cloud ใช้ Git เพื่อย้ายโค้ดและเอกสาร หากย้ายหนังที่ตัดไว้ให้ใช้ระบบ export โปรเจกต์พร้อมสื่อแยกต่างหาก
