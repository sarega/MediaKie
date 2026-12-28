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
| `asset.generationPrompt` | เก็บข้อความต้นฉบับและฉบับส่งเมื่อมีข้อมูลจาก generation log ตาม ID และ URL ของผลลัพธ์ ติดไปกับสื่อที่นำมาจาก Shared Library |
| `studio.promptAssets` | เก็บ Prompt ที่ผู้ใช้แยกออกมาในโปรเจกต์ เลือกเป็นต้นฉบับของ Prompt ใหม่ใน Bundle ได้ |
| `clip.bundle.draft.shootingDraft` | แผน Shooting ของช็อตที่แก้ได้ เก็บแทร็ก, anchorFrame และข้อความตั้งต้นเพื่อแยกการแก้ Direction ใน Shooting จากการแก้ Prompt ใน Bundle ข้อมูลนี้ติดไปกับเวอร์ชันและสำเนาแยกช็อต |
| `studio.shootingTakes` | เก็บแผนที่ตรึงไว้ตอนส่งเจน ผลการทำงาน และฉบับแก้ไขแบบเดิมของ Shooting ถ้าเริ่มจาก Shot Bundle จะเก็บสำเนา draft ณ เวลานั้นใน `snapshot.bundle.session` ด้วย |

ดู [ชนิดข้อมูล](../../src/models/productionSession.ts), [โครงเดิม](../../src/models/assets.ts) และ [การตรวจรูปแบบ](../../src/models/sessionValidation.ts) ใช้ schema 1 ในฟิลด์เสริม โดยคง schema หลักของ production.json คลิปเดิมที่ไม่มีฟิลด์เหล่านี้ทำงานได้ทันที ไม่ต้องแปลงทั้งโปรเจกต์

- Picture ใช้ frame rate ของช็อต ช่วงเสียงใหม่ใช้จำนวนเต็มที่ 48,000 samples ต่อวินาที เวลาแบบช่วงรวมต้น ปลายเปิด `[from, to)` โครงคลิปของ Editor เดิมยังใช้วินาที แปลงเมื่อเข้าออกคำสั่งด้วย `sample` และ `seconds` ส่วนรอยต่อระหว่างเฟรมกับ sample ใช้ [timebase](../../src/models/timebase.ts)
- ใช้ clipId ระบุตำแหน่งใช้งานเมื่อ Split หรือ Duplicate อาจมีหลายตำแหน่งอ้าง shotId เดียวกัน เมื่อแก้ draft ให้แทนที่เฉพาะตำแหน่งที่เลือก รักษาแหล่งและ Comp เต็มไว้ก่อน trim
- Prompt มี ID และรายการ revision ที่ชี้กลับไปฉบับแม่ การเลือก revision เปลี่ยน active เท่านั้น การใช้ Prompt เดิมในอีกช็อตคัดลอกประวัติ ณ จุดนั้น แก้ต่อแยกกันได้
- ค่าเริ่มต้นเรียงจาก Story → Act → Scene → Beat → Shot ช่องที่ไม่มีค่าใช้ค่าระดับก่อนหน้า Exclude กันค่านั้นออกจาก Prompt ส่วน Lock ตรึงค่าช็อตจนกว่าจะปลดล็อก เมื่อเลือก Comp ใน P4 ระบบอ่านข้อมูลของ Take ที่อยู่บนเฟรมขอบเพิ่มด้วย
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

## P3–P5 · คำขอ บริบท และบทต้นทาง

ข้อมูลใหม่ทั้งหมดเป็นฟิลด์ทางเลือกของ schema 1 โปรเจกต์ที่ไม่มี Session ยังใช้ได้ เก็บ `soundRequests`, `continuity` และ `script` กับ Sequence ที่กำลังทำงาน คำสั่งวางแผนด้านล่างไม่มีผลภายนอก การส่งที่ผู้ใช้ยืนยันเป็นขั้นตอนแยกหลังบันทึก

| งาน | คำสั่งและขอบเขต | การย้อนกลับและตรวจผล |
|---|---|---|
| เสียง | [planSound](../../src/models/soundPlan.ts) ตรวจอายุอินพุต สิทธิ์ ประเภทไฟล์ ความยาว และต้นทุน `sound.request` เก็บ ID, รุ่น, Prompt, เสียงต้นฉบับ, Comp และผู้พูดที่ใช้ตามชนิดงาน | `sound.place` เพิ่ม lane, Take เสียง หรือ Take ภาพสำหรับ Lip sync ตามผลลัพธ์ `sound.discard` เอารายการคำขอออก การตัดต่อไม่ลบไฟล์ออกจาก Library |
| ความต่อเนื่อง | `direction.set` แก้ Story, Act, Beat ส่วน `scene.context` และ `bundle.context` แก้ระดับฉากกับช็อต [compileContinuation](../../src/models/continuity.ts) ตรวจเฟรม เวลา สิทธิ์ล็อก ค่าเทคนิคและข้อขัดแย้ง | `continuity.request` เก็บ PNG ที่ตรวจแล้วในรูป ID และเก็บคำสั่งก่อนส่ง `continuity.place` ตรวจต้นทางและช่องว่างซ้ำก่อนแทรกบน V1 `continuity.discard` ใช้กับแผนที่ยังไม่ได้วาง |
| รับบท | [inspectProductionPackage](../../src/models/productionPackage.ts) ตรวจ schema และความสอดคล้องระหว่างตาราง [planProductionImport](../../src/models/scriptImport.ts) แสดงความต่าง การผูกเดิม และสื่อที่ขาด | `script.import` แก้ครั้งเดียวผ่าน `planSession` และ `applySession` ใช้ `applySession(current, plan, true)` ได้เมื่อยังตรงกับผลของแผน ไฟล์เดิมไม่เพิ่ม revision |
| จัดบทเข้าฉาก | `script.relink` จับคู่ ID สื่อกับ Library ตามชนิด `script.beat`, `script.cue`, `script.bind`, `script.storyboard` ใช้เวลาหรือเป้าหมายที่ผู้กำกับเลือก | การรับบทใหม่ไม่แตะคลิปหรือ Take การอัปเดต Bundle เพิ่ม revision ของ Prompt และรักษาค่าที่แก้เองกับ Lock ถ้าสื่อต้นทางเปลี่ยนให้ Relink แล้วตรวจ Guide ใหม่ก่อนเปลี่ยนเป็น Reference |

[sessionSubmit](../../src/models/sessionSubmit.ts) เทียบแผนกับฉากที่บันทึกสำเร็จก่อนส่งงาน ใช้ request ID เดียวกันตลอดคำขอ Kie กับประวัติผลลัพธ์ ใบรับคำขอ ElevenLabs ที่ server กันการส่งซ้ำแม้ Undo แล้ว แยกการเกิดค่าใช้จ่ายออกจากการแก้ timeline การลองด้วย CLI ภายนอก การจำกัดงบหลายงาน และการตรวจสถานะข้ามการเปิดโปรแกรมเต็มรูปแบบเป็นขอบเขต P6

[shot-source](../../providers/production-export.ts) ใช้ Comp และกริดเวลาเดียวกับ export ตัดเฉพาะภาพช็อตเดียวเป็น MP4 ไร้เสียง หรือเสียงต้นฉบับของช็อตเป็น WAV หรือภาพแรก/สุดท้ายเป็น PNG 720p ไม่พ่วงเสียง Scene, Title, Overlay และ Transition ของช็อตข้างเคียง เก็บ PNG เป็นไฟล์ Library เมื่อยืนยันเท่านั้น ถ้าหยุดกลางทางอาจเหลือ PNG ให้ตรวจใน Library การเปิด Bridge กลับเข้า Shooting ใช้กรอบเวลาเจนและ Reference ที่ตรึงไว้ ส่วนความเร็วตอนวางคำนวณจากความยาวผลจริงเทียบจำนวนเฟรมว่าง

ข้อมูลบทใช้ [schema v1](production-package.schema.json) และ [fixture สองภาษา](production-package.example.json) ที่คัดจาก PromptPrim ใน `docs/` (ไฟล์ต้นทางที่ commit `fcfbb33d`) ทำงานได้โดยไม่เปิดแอปต้นทาง รับต้นฉบับหนึ่งบทต่อ Sequence อ้างด้วย projectId, chapterId และ documentId แยก ID ภายในจาก shotId ภายนอก เก็บ sourceTextRange เป็นตำแหน่งตัวอักษรเท่านั้น สื่อที่ไม่มีไฟล์เป็น Missing ส่วนการอ้าง ID ที่ไม่ได้ประกาศหรือชนิดไม่ตรงจะไม่ผ่านการตรวจ ข้อความทุกช่องเป็นข้อมูลสำหรับผู้กำกับ ไม่มีการเรียกเครื่องมือ การเปิด URL หรือการเขียนกลับ PromptPrim จากเนื้อหาในไฟล์

<a id="sound-cues"></a>

## Sound Studio · 2.63.0

- `session.soundSheets[]` เป็นฟิลด์ทางเลือกของ schema 1 เก็บ ID, engine, คำกำกับ, สถานะส่งเสียงต้นฉบับ, ขอบเวลาแบบ [In, Out) หน่วย sample 48 kHz และข้อมูลตรวจรุ่นภาพ V1 ที่ใช้จริง `cues` ไม่มีค่าเมื่อยังรอคำตอบ แต่ละคิวนับเวลาสัมพัทธ์กับ In การเปิด WAV อย่างเดียวไม่ปิดรับคิวที่ตามมาทีหลัง
- `sound.prepare` จองคำขอ `sound.cues` รับร่างหรือแก้รายการ `sound.forget` ลบรายการเมื่อไม่มีคำขออ้างถึง `sound.request` เก็บช่วงและรหัสงานตามที่ใช้ `sound.place` กับ `sound.attach` วางเสียงจากงานเจนหรือ Library หลังตรวจภาพซ้ำ การหรี่ V1 แก้เฉพาะคีย์ Volume ในช่วง มี fade ภายในขอบไม่เกิน 5 ms ป้องกันแทร็กล็อกและ J/L ที่ซ้อนกับการแก้ดังกล่าว
- `POST /api/projects/:projectId/sequence/sound-cues` ตรวจเครื่องต้นทางและ revision ก่อนเรนเดอร์ ใช้ [ตัวสร้างช่วงภาพ](../../src/models/soundCues.ts) กับ [ตัวรับส่ง Astra](../../providers/sound-cues.ts) เก็บบันทึกการส่งและผลสำเร็จไว้ใน `sound-receipts` ในพื้นที่ข้อมูลของเครื่องแยกจากโปรเจกต์ ใช้ ID เดิมดึงผลกลับโดยไม่เรียกโมเดลซ้ำ การส่งงานต่อ [Codex](../../providers/sound-handoff.ts) ใช้โฟลเดอร์แยกต่อคำขอในเครื่อง รับแค่ชื่อไฟล์ที่กำหนด ไม่ให้ agent รันคำสั่งผ่านเนื้อหา JSON เมื่อใช้ `reviewed: true` ต้องมีคิวที่บันทึกแล้วและคำสั่งเกี่ยวกับโฟลเดอร์ในเครื่องเท่านั้น ระบบผูกโฟลเดอร์กับเนื้อหาคิวล่าสุด ส่งออกเพียง `reviewed-cues.txt` และรับ WAV ได้โดยไม่เรนเดอร์ภาพหรือเรียก API วิเคราะห์ซ้ำ
- `VoiceProfile.soundVoice` เลือกเสียงเดิมเมื่อเรียกผู้แสดงบน Timeline เมื่อเลือกใช้เสียงอ้างอิงกับ Seed Video to Audio ต้องตรวจ `sourceId` ให้ตรง `referenceId` ของผู้แสดง พร้อมสิทธิ์ใช้งานและขนาด แยก `reference_audio_urls` ออกจาก `video_url` และใช้ความยาววิดีโอในการคิดราคา การดึงเสียงกล้องสำหรับ Voice Changer และ Separate stems ใช้ช่วง sample ของ Comp ก่อนลง WAV การอ่านเสียงจากแทร็ก Guide และการฟัง Monitor ไม่มีผลต่อสิ่งที่แนบไปกับ Astra

### นำเข้าร่างจากเครื่องอื่นด้วย MediaKie CLI

เมื่อมีคำขอรออยู่ใน Sequence ให้ใช้รหัสจาก `instructions.txt` และส่งคืน JSON ตาม `cues.schema.json` ขนาดไม่เกิน 128 KiB ตัวอย่างนี้ใช้กับช่วงที่ยาวอย่างน้อย 2 วินาที

```json
{"jobId":"REPLACE_WITH_SAVED_ID","cues":[{"start":0.25,"end":0.8,"department":"Foley","text":"ก้าวเท้าบนพื้นไม้"},{"start":1,"end":2,"department":"Dialogue","text":"รอก่อน"}]}
```

```sh
npm run cli -- plan --project-dir "/path/to/project" --intent sound-cues --cues "/path/to/cues.json" --save
```

เพิ่ม `--sequence <id>` เมื่อทำงานกับ Named Sequence แผนนี้ตรวจ jobId, ฟิลด์, ขอบเวลา และภาพปัจจุบันก่อนบันทึกแผนลง ledger โดยยังไม่เปลี่ยน Timeline เมื่อตรวจร่างและอนุมัติแล้วจึงใช้ `apply` พร้อม `--plan`, `--approve`, `--base-revision`, `--idempotency-key` และ `--permissions read,plan,draft.edit` การรับคิวไม่ส่งงานเจน ไม่วางเสียง และไม่ต้องให้สิทธิ์ใช้เครดิต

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

## P6–P8 · CLI/Agent, Story Hierarchy และ Post Delivery

| ระยะ | โมดูลและสัญญาข้อมูล | การตรวจและกู้คืน |
|---|---|---|
| P6 · CLI & Agent | [sessionAgent.ts](../../src/models/sessionAgent.ts), [agent-runtime.ts](../../providers/agent-runtime.ts), [mediakie-cli.ts](../../scripts/mediakie-cli.ts) ใช้ `schemaVersion: 1` ผ่าน `planSession`/`applySession` เดียวกับ UI แยกสิทธิ์ `read`, `plan`, `draft.edit`, `media.send`, `credits.spend`, `approved.edit`, `publish` | บันทึกประวัติ, idempotency, งานค้าง และงบใน `agent-ledger.json` นอก `production.json` พร้อม lock แบบ atomic กันงานแย่งงบ ปฏิเสธเมื่อไม่ทราบต้นทุนหรือ revision เปลี่ยน และห้าม retry งานสถานะ `dispatched`/`unknown` จนกว่าจะ reconcile |
| P7 · Story & Compound | [storyHierarchy.ts](../../src/models/storyHierarchy.ts) และ [StoryAssembly.tsx](../../src/components/session/StoryAssembly.tsx) เก็บ `studio.story` (`StoryGraph` schema 1) ต่อยอด `savedSequences` รองรับระดับ `scene`, `compound`, `act`, `story`, `CompoundPlacement`, `renderInPlace` cache และ `breadcrumb` | ตรวจวงอ้างอิงใน `validateStoryGraph` แยกการแก้ต้นฉบับร่วมจาก `forkCompoundCopy` รองรับ nested trim, `unpackCompound`, `drillDownToShot`/`navigateUp` และ flatten บน rational fps (24 และ 30000/1001 fps) ที่ 48 kHz โดยไม่สะสมความคลาดเคลื่อน |
| P8 · Mixing & Post Delivery | [postDelivery.ts](../../src/models/postDelivery.ts), [post-delivery.ts](../../providers/post-delivery.ts), [PostDeliveryPanel.tsx](../../src/components/session/PostDeliveryPanel.tsx) และปลายทาง `POST /api/projects/:projectId/sequence/post-delivery` | จัดเส้นทาง DX, FX, MX, M&E, `full-mix-pre-master` และ `full-mix-master` ที่ 48 kHz stereo จำนวน sample เท่ากันทุกไฟล์ ปิด Guide จาก Final แจ้งเตือนและกันเสียงกล้องที่ยังไม่แยกออกจาก M&E ส่งออก ZIP พกพาพร้อม `delivery-manifest.json` และ SHA-256 เปิดคืนในโปรเจกต์แยกโดยไม่พึ่ง path เดิม |

## การเปิดคืนและกู้ข้อมูล

เก็บ snapshot ของ production.json ก่อนบันทึก Session ครั้งแรกใน `production.before-sessions.json` ภายในโฟลเดอร์โปรเจกต์ โดยคงไฟล์ก่อน Shooting ของระบบเดิม การเปิดคืนให้ปิดแอป สำรองทั้งโฟลเดอร์ แล้วทดสอบเปลี่ยนชื่อไฟล์สำรองเป็น production.json ในสำเนา การคืน metadata ต้องใช้ไฟล์สื่อเดิมประกอบด้วย

การถอด media link มีผลต่อ draft ที่เลือก การลบไฟล์จริงต้องตรวจทุก sequence, เวอร์ชัน, source ของเสียงที่ bounce, Take ที่ยังไม่ใช้ และ snapshot เดิม ผู้ดูแล Cloud ใช้ Git เพื่อย้ายโค้ดและเอกสาร หากย้ายหนังที่ตัดไว้ให้ใช้ระบบ export โปรเจกต์พร้อมสื่อแยกต่างหาก


### P7–P8 · การเล่นและส่งออก Story ซ้อน

- เก็บโครงสร้างจริงใน `studio.story` และ Sequence ต้นทางใน `savedSequences` ตัวเล่นใช้ `storyPlayback(studio, assets)` เพื่ออ่านแคชของ placement ที่ยังตรงกับต้นทาง ส่วนการส่งออกใช้ `storyPlayback(studio)` เพื่ออ่าน Take และ Comp จากต้นทางเสมอ แผนส่งเสียงใช้ข้อมูล Guide เดิมสำหรับรายงานการตัดออก
- Render in place ย้ายจุดเริ่มของ placement เป้าหมายมาเป็นศูนย์ในสำเนาชั่วคราว รักษาช่วง trim ตาม fps ลูก สร้าง MP4 เมื่อมีภาพหรือ WAV เมื่อมีเฉพาะเสียง ตรวจ revision ก่อนบันทึกและระบุ `playbackFps` ใน cache ถ้าไม่มีฟิลด์นี้ตัวเล่นจะข้ามแคชเดิม
- ZIP เก็บโครงสร้างที่แก้ต่อได้ ส่วนภาพและเสียงที่รวมทุก Scene แล้วใช้เฉพาะตอนเรนเดอร์ การเปลี่ยน Sequence เพื่อเปิด Shot ส่ง ID ที่ต้องเลือกให้ Editor ตัวใหม่หลัง mount

## Editing E1–E5 · ขอบเขตข้อมูล

| งาน | สถานะที่เก็บกับโปรเจกต์ | ค่าที่ใช้ชั่วคราว |
|---|---|---|
| [Replace และ Precision Trim](../../src/models/editing.ts) | ช่วงสื่อและตำแหน่งแยกกัน เก็บแหล่งเสียงกล้องใน `cameraAudio` และการอ้างช่วง Cue ด้วย `bundleClock` เมื่อเปลี่ยนภาพ | ผลก่อน Apply รวมเฟรมที่เพิ่มหรือลด การชนแทร็กล็อกยกเลิกทั้งคำสั่ง |
| [Automation](../../src/models/automation.ts) | คีย์ตั้ง Curve สำหรับช่วงออกของแต่ละค่า ค่าเก่าที่ไม่มี Curve เป็น Linear ใช้ `visualKeys` สำหรับ Rotation, Crop, Anchor, Opacity | กราฟและจุดที่เลือก แบ่ง Bézier ตามตำแหน่งเวลาเมื่อ Split หรือ Trim |
| [Cut review](../../src/models/cutReview.ts) | บันทึกเฉพาะค่าที่รับด้วย Accept match | ภาพเปรียบเทียบ ตำแหน่งเดิมของ Viewer และ Loop ชั่วคราว |
| [Audition](../../src/models/audition.ts) | เก็บ Comp กับ Take เดิม พร้อม ratings, takeDrafts และ stackOrigin ตามงานที่ยืนยัน | A และ B เป็นการทดลองจนกด Apply B |
| [Sound](../../src/models/audioEdit.ts) | `audioEdges` นับเฟรมมีเครื่องหมายอ้างขอบภาพ `audioJoin` บนคลิปขวาอ้าง id เพื่อนบ้าน ระดับคลิปเป็น dB คีย์ Volume/Pan แยกจาก Fader และ Pan ของแทร็ก | `soundSlots` แปลงเป็นตำแหน่ง sample 48 kHz และ `mixRamps` สำหรับประมวลผล เลิกใช้ Join เมื่อคลิปแยกจากกัน |

- [compSequence](../../src/models/takeStack.ts) รักษาเวลาภาพและแยกเสียงออกตามหน้าต่างของกล้องและ Bundle ก่อนขยาย Comp เปิดเสียงจากแหล่งที่เลือกครั้งเดียว เสียงกล้องที่ยังรวมหลายอย่างไว้ด้วยกันจัดเข้า DX เพื่อกันเสียงพูดเข้า M&E โดยไม่ได้ตั้งใจ
- [realtimeMix](../../src/models/realtimeMix.ts) ส่งข้อมูลเสียงกับค่าควบคุมแยกจาก [ภาพ Preview](../../src/models/sequencePreview.ts) protocol 15 ปรับ gain และ balance ระหว่างเล่นได้ Track routing ของ A1–A16 มีผลกับ bus, Duck และ Stem เนื้อหาเดิมใช้ Auto ข้อมูลที่เพิ่มเป็น optional
- [Mac mixer](../../src-tauri/native/timeline-mixer.m) และ [FFmpeg](../../providers/timeline-audio.ts) ใช้การเตรียม PCM ร่วมกัน อ่านค่า Peak จากบัฟเฟอร์สำเร็จรูปใน Mac ส่วน [การวัด LUFS-I](../../providers/post-delivery.ts) อ่านไฟล์ของโปรเจกต์ ณ revision ที่ตรงกัน เฉพาะช่วงที่เลือกได้ ช่วงสั้นกว่า 400 ms แสดงค่า LUFS ว่าง
- ค่าที่ใช้ตอนลากและค่ามิเตอร์อยู่นอกประวัติ Undo เมื่อปล่อยเมาส์จึงบันทึกหนึ่งคำสั่ง เก็บต้นฉบับไว้เมื่อต้องเปิดงานในโปรแกรมรุ่นเก่ากว่า
