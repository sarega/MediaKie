# ทะเบียนงานและการตัดสินใจ

[รับช่วง](HANDOFF.md) · [เกณฑ์รับงาน](ROADMAP.md) · [PRD](PRD.md)

[แผน Editing E1–E5](EDITING_E1_E5.md) · [คำสั่งส่งต่อ Agent](EDITING_E1_E5_PROMPT.md)

ตารางนี้บอกสถานะล่าสุด ส่วนบันทึกด้านล่างเพิ่มตามเวลา ห้ามแก้ผลเก่าทับเมื่อผลใหม่ต่างออกไป ใช้วันที่ เขตเวลา รหัสงาน และ commit ฐานทุกครั้ง

| งาน | สถานะ | เจ้าของ / หลักฐาน | งานถัดไป |
|---|---|---|---|
| Shooting · SH2 | บิลด์ 3.0.8 ในเครื่อง · macOS arm64 · 31 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `a2fabe6` · [เทกและตำแหน่งวาง](../SHOOTING_BUNDLE_SPEC.md#shooting--final-video) | ทดสอบกับงานจริงเมื่อพร้อมใช้เครดิต |
| Editing · TL2 | บิลด์ 3.0.8 ในเครื่อง · macOS arm64 · 31 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `a2fabe6` · [ซ่อนภาพและปิดเสียงทั้งแทร็ก](../TIMELINE_EDITING.md) | ตรวจงานที่มีหลายแทร็กบนสำเนาโปรเจกต์ |
| Editing · TL1 | ติดตั้ง 3.0.7 · macOS arm64 · 31 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `1d5b9a6` · [แทร็ก ระดับเสียงและซูม](../TIMELINE_EDITING.md) | ลองกับสำเนาโปรเจกต์จริงหลายแทร็ก |
| Shooting · SH1 | 3.0.7 · ไกด์และเทก · 31 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `1d5b9a6` · [Reference และ Start + End](../SHOOTING_BUNDLE_SPEC.md#shooting--final-video) | ตรวจผลจากผู้ให้บริการจริงเมื่ออนุมัติใช้เครดิต |
| Camera Lab · OC1 | ติดตั้ง 3.0.6 บน Mac Apple Silicon · 30 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `b658960` · [ควบคุมวัตถุและวัดเวลา](OBJECT_CONTROL.md) | ทดสอบกับโมเดลและฉากของผู้กำกับ ตรวจ Windows และลองใช้โมเดลผู้ช่วยจริงเมื่อพร้อม |
| HyperFrames · M1–M5 | รุ่น 3.0.9 · macOS arm64 · 31 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `f646f53` · [วิธีใช้และหลักฐาน](../MOTION_HANDOFF.md) | ตรวจข้ามเครื่อง ฟอนต์ไทยบน Windows และข้อเสนอจากโมเดลจริง |
| Explainer · Agent และเสียง | รุ่น 3.0.10 · macOS arm64 · 31 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `6b4b90f` · [วิธีใช้และขอบเขต](../EXPLAINER_DIRECTOR.md) | เปิดโปรเจกต์กลางวันและกลางคืน 4 ช็อต แก้ภาพและตรวจเสียงรายช็อต |
| V3 · มุมกล้อง 3D และคีย์ตำแหน่ง | บิลด์ 3.0.5 สำหรับ Mac Apple Silicon · 30 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `e8b8872` · [การลากและคีย์ลัด](v3/PHASE-04.md) | [ลองฉาก 4 วินาทีบนเครื่องที่สอง](v3/TEST-MORNING.md) |
| V3 · ร่างฉาก 3D และแก้กล้องด้วยผู้ช่วย | ติดตั้ง 3.0.4 บน Mac · 30 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `aa48c5b` · [วิธีใช้และภาพทดสอบ](v3/BLOCKOUT.md) | ลองบรีฟอิสระกับโมเดลจริง ตรวจจังหวะและความต่อเนื่องของช็อตก่อนส่งไป Animatic |
| V3 · หน้าต่างผู้ช่วยและคีย์ลัด | ติดตั้ง 3.0.2 บน Mac · 30 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `59ef2d5` · [วิธีใช้](v3/AGENT-WINDOW.md) | [ลองกับจอที่สอง ไมค์ และผู้ช่วยที่ใช้งานจริง](v3/TEST-MORNING.md) |
| V3 · จัดกรอบและล็อกกล้อง | ติดตั้ง 3.0.2 บน Mac · 30 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `59ef2d5` · [วิธีใช้](v3/PHASE-04.md) | [ลองติดตามตัวละครและจัดแผง](v3/TEST-MORNING.md) |
| V3 · Story, References และพรีวิวกล้อง | ติดตั้ง 3.0.1 บน Mac · 30 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `a3fe2ce` · [วิธีคุมกล้อง](v3/PHASE-04.md) | ลองลากกล้อง จังหวะซูม และการอ่านภาพอ้างอิงบนจอใช้งานจริง |
| V3 · 03–06 จากสตอรีบอร์ดไป Shooting | มีใน 3.0.0 บน Mac · 30 ธันวาคม 2026 เวลาไทย | Codex · ฐาน `9362bbb` · [ผลแยกรอบ](v3/PROGRESS.md) | [กำกับฉากซ้อม ตรวจอุปกรณ์และบัญชีจริง](v3/TEST-MORNING.md) |
| Library Manager · 2.70.0 | รวมและติดตั้งบน Mac · 29 ธันวาคม 2026 เวลาไทย | Codex · ฐาน 88db299 · [จัดการสื่อข้ามโปรเจกต์](../PROJECT_ASSET_MANAGER.md) | ทดลองกับสำเนาโปรเจกต์ของผู้กำกับ |
| V3 · 02 สลับผู้ช่วย | ติดตั้งบน Mac ใน 2.69.0 · 29 ธันวาคม 2026 เวลาไทย | Codex · ฐาน a0c2fef ต่อจากงานรอบ 01 · [คู่มือและผลแยกตามตัวเชื่อม](v3/PHASE-02.md) | ลงชื่อเข้าใช้ Claude และทดลองคำตอบจริงตามสิทธิ์ของแต่ละบัญชี |
| V3 · 01 ร่างและอนุมัติ | ติดตั้งบน Mac ใน 2.69.0 · 29 ธันวาคม 2026 เวลาไทย | Codex · ฐาน a0c2fef · [วิธีลองบน Mac](v3/PHASE-01.md) | ผู้กำกับลองวาด เทียบสองรุ่น อนุมัติ และแก้ต่อโดยคงไกด์ของช็อตเดิม |
| V3 · จากร่างสู่การถ่ายทำ | ครบ 01–06 ในรุ่นทดลอง 3.0.0 · 30 ธันวาคม 2026 เวลาไทย | Codex · [PRD 3.0](v3/PRD.md) และ [เกณฑ์ตรวจรับ](v3/IMPLEMENTATION.md#tests) | ให้ผู้กำกับลองฉากโรงหนังและทำเครื่องหมายผลที่ยังต้องตรวจจริง |
| Reference Bundle และ Start + End 2.64.0 | เลือกหลายชิ้นข้ามแทร็ก พับและย้ายเป็นช็อต กำหนดภาพหัวท้ายบน V1–V5 | ฐาน 2ed0150 · [วิธีลองและตัวอย่าง](HANDOFF.md#shooting-reference-bundles) | ตรวจจังหวะและการรักษาเฟรมหัวท้ายเมื่อเจนจริง |
| Sound Studio 2.63.0 | รุ่นทดสอบในเครื่องสำหรับ Mac arm64 · ใช้เสียงตาม In/Out ใน Editing และ Shooting | ฐาน 2ed0150 · [วิธีลองและช่องทาง Astra](SOUND_MODELS.md) | ลองงานที่ได้รับสิทธิ์ ตรวจคำไทย รอยต่อและยอดจริงของผู้ให้บริการ |
| Frame to Prompt 2.62.0 | จำขนาดหน้าต่างและความละเอียด AI Gen ปรับ Playhead และสร้างช็อตก่อนหรือหลัง | ef128e5 · [วิธีทดสอบ](HANDOFF.md) | ทดลองความต่อเนื่องกับช็อตจริงเมื่อพร้อมใช้เครดิต |
| Library 2.61.2 | เรียงตามเวลาที่เจนเสร็จ พรีวิวใหญ่ ลบสองตำแหน่ง และแก้ Mac Delete | fdaabc6 · [วิธีทดสอบ](HANDOFF.md) | ทดลองกับคลังจริงโดยใช้ไฟล์ที่ทิ้งได้เท่านั้น |
| UI 2.61.1 | Settings, แถบเครื่องมือและคีย์ลัด 36 คำสั่ง | [วิธีทดสอบ](HANDOFF.md) | ทดลองคีย์ลัดด้วยคีย์บอร์ดที่ใช้ตัดต่อจริง |
| E1–E5 | รวมใน 2.61.0 แล้ว | 61a59c8 · [ขั้นพัฒนาและเกณฑ์ตรวจ](EDITING_E1_E5.md) | ลองตัดต่อกับช็อตของผู้กำกับ |
| BASE | ส่งมอบแล้ว | MediaKie 5d4401c · [Audit](../AUDIT_REMEDIATION_HANDOFF.md#shooting-v2570) | รักษาเวลาคลิป การเปิดต้นทาง และ Comp เดิม |
| DOC | ปรับตามงานจริง | [PRD 0.2](PRD.md), [สัญญาข้อมูล](ARCHITECTURE.md) | รับช่วง P6 ตาม [HANDOFF](HANDOFF.md) |
| P0 | ผ่านชุดเทคนิค | Codex · 9fa8d6a | ใช้ command เดิมในงานต่อไป |
| P1 | ผ่านชุดเทคนิค | Codex · 9fa8d6a | ลองกับช็อตของผู้กำกับ |
| P2 | ผ่านชุดเทคนิค รอประเมินการแสดง | Codex · 9fa8d6a · [Pilot](PILOT.md) | ทดสอบการฟังจริงเมื่อกำหนดเสียงและงบ |
| P3 | ผ่านเครื่องและ mock | Codex · [ตารางโมเดล](SOUND_MODELS.md) และ Kanya บน macOS | ลองบริการจริงหลังยืนยันสิทธิ์และงบ |
| P4 | ผ่านชุดเทคนิค | Codex · PNG จาก Comp, Bridge และ Continue Shot | ให้ผู้กำกับประเมินภาพและเสียงข้ามรอยต่อ |
| P5 | ผ่านชุดเทคนิค | Codex · [ตัวอย่าง PromptPrim](production-package.example.json), Manual, HTTP restart | ทดลองกับสำเนาบทจริง |
| P6 | CLI ผ่านชุดทดสอบเดิม และ Codex CLI เรียก MCP ในฉากจำลองได้ | Gemini · `mediakie-cli`, `sessionAgent`, `agent-runtime` · Codex · [ผลทดลอง Agent](AGENT_WORKSPACE.md) | ทดสอบการแก้ผ่านหน้าจอจริงกับสำเนาโปรเจกต์ แล้วประเมินคำสั่งจากโมเดลและไมค์จริง |
| P7 | ผ่านชุดเทคนิค | Gemini · `storyHierarchy`, `StoryAssembly`, 24 & 30000/1001 fps | ทดลองตัดต่อหลายฉากกับสื่อจริง |
| P8 | ผ่านชุดเทคนิคและ FFmpeg | Gemini · `postDelivery`, `post-delivery`, Null test & Archive | ให้ฝ่ายโพสต์/ผู้กำกับตรวจฟัง stems และ M&E จริง |

สถานะงานใช้ พร้อมเริ่ม → กำลังทำ → รอตรวจ → ผ่าน หรือ ติดขัดพร้อมเหตุผล หากเงื่อนไขเปลี่ยนให้เปิดรายการใหม่อ้างงานเดิม ระบุชื่อผู้ทำและขอบเขตไฟล์ก่อนเริ่มเพื่อกันแก้ชนกัน

## การตัดสินใจ

| ID | สถานะ | ทางเลือกและเหตุผล | ทบทวนเมื่อ |
|---|---|---|---|
| D01 | ทิศทางจากผู้กำกับ | ตั้งเป้า Virtual Movie Production เชื่อม PromptPrim และให้ Agent ทำงานได้ตั้งแต่เริ่มออกแบบ | เมื่อวิธีทำงานจริงขัดกับการควบคุมของผู้กำกับ |
| D02 | สมมติฐาน | บทสนทนาเริ่มจากเสียงทั้งฉาก เทียบกับเจนวิดีโอทีละช็อตและ Hybrid | ได้คะแนนปิดชื่อและต้นทุนจริง |
| D03 | ข้อเสนอ | ใช้ไฟล์ ProductionPackage v1 ก่อนเชื่อมสด ลดการผูกสองแอปและทดสอบซ้ำได้ | การแลกไฟล์ทำให้แก้ไขร่วมกันติดขัด |
| D04 | ใช้แล้วใน P2 | Scene ถือ Dialogue ช็อตอ้างช่วง การใช้เสียงในภาพแยกจากการส่งไป mix เพื่อป้องกันเสียงซ้ำ | P2 ทดสอบ J/L Cut และ P7 ทดสอบ unpack |
| D05 | คำสั่งภายในพร้อมใช้ | คำสั่งชุดเดียวสำหรับ UI และ Agent ใช้ตัวเชื่อม Codex ภายหลัง | P0 ส่งคำสั่งแรกและ P6 ทดสอบสิทธิ์ |
| D06 | ตามคำสั่งผู้กำกับ | เรียง P0 ข้อมูล → P1 Bundle → P2 Scene ก่อนเชื่อมแอปภายนอก | เมื่อจบ P3.1 |
| D07 | ใช้แล้วใน P1–P2 | ใช้สื่อที่มีอยู่และ WAV ที่ bounce จาก Comp ตรึง snapshot ก่อน Generate ไม่เพิ่ม provider ในรอบนี้ | เมื่อมีผลตรวจเรื่องโมเดลและสิทธิ์ |
| D08 | ใช้ใน P3 | Guide ใช้เสียงระบบได้ โมเดลตามชนิดงาน ชี้แจงการส่งไฟล์และค่าใช้จ่ายก่อนเรียก แยก Kie กับ ElevenLabs direct | ทบทวนเมื่อมีผลทดสอบคิดเงินจริง |
| D09 | ใช้ใน P4 | สกัดภาพ PNG จาก Comp ที่เลือกและให้ตัดสินค่าที่ขัดกันก่อนส่ง วาง Bridge ปิดเสียงต้นฉบับและคงตำแหน่งช็อตเดิม | ทบทวนหลัง Pilot |
| D10 | ใช้ใน P5 | หนึ่งต้นฉบับต่อ Sequence รับ revision กับการใช้บทในแต่ละช็อตคนละขั้น เก็บไฟล์ใน Library และไม่เรียกเครื่องมือจากบท | ทบทวนเมื่อเชื่อมสองทาง |

## 2026-12-27 +07 · DOC-01 · เริ่มแผน

- อ่านฐาน MediaKie 5d4401c และ PromptPrim d8e136a8 ตรวจ exporter, schema และตัวอย่าง v1 พบตัวอย่าง 2 Scene และ dialogue เป็นข้อความ ยังต้องออกแบบ cue และเวลาจริง
- จัดทำ PRD, pilot, roadmap, log และ handoff เฉพาะเอกสาร ยังไม่มีผลทดลองด้านคุณภาพ ต้นทุน หรือการเรียกโมเดล ไม่มีการส่งข้อมูลข้ามแอป
- ความเสี่ยงสำคัญคือการเจนเสียงใหม่ทำให้เวลาภาพไม่ตรง การนำเข้ารอบใหม่ทับงานกำกับ และเสียงซ้ำจาก Scene กับ Shot เริ่มตรวจด้วยข้อมูลจำลองตาม P0.1

## 2026-12-27 14:33 +07 · P0–P2 · Codex

ฐาน MediaKie 5d4401c และ PromptPrim d8e136a8 อ่านอย่างเดียว เก็บร่างเดิมของ Studio ใน 71f8e1c และโค้ดพร้อมชุดทดสอบใน 9fa8d6a สาขา main ดูจุดรับช่วงและวิธีเปิดใช้งานใน [HANDOFF](HANDOFF.md)

| งาน | ผลที่ตรวจแล้ว |
|---|---|
| P0.1 โครงข้อมูล | ฟิลด์เสริม schema 1 ใช้กับ v2.57.0 ได้ ตรวจช่วง แทร็กล็อก ความขัดแย้งและการย้อนกลับ สำรอง production.before-sessions.json ตอนบันทึกครั้งแรก |
| P0.2 คำสั่งและ fixture | inspectSession, planSession, applySession และ undo ในโปรเซสเดียวกัน [กุญแจสำรอง](PILOT.md) มี 5 Beat ที่ 24 fps และ 48 kHz |
| P1.1 Bundle | ใส่และถอด Media, กำหนดบทบาท, บันทึกและเลือก Prompt revision, คัดลอกไปช็อตอื่น, เปลี่ยน Picture Take และ Sound Comp แยกกัน เก็บเวอร์ชัน คืนฉบับ และแตกช็อตในช่องว่าง |
| P1.2 Editing และ Shooting | Cut, Split, Trim, Speed, Unpack และ Undo/Redo เปิดแก้สำเนาจาก Bundle ยิงคำขอจำลองหนึ่งครั้ง ตรวจว่าตรึง prompt และเสียงก่อน callback แล้ว Take เข้าช็อตเดิม |
| P2.1 Scene | ตั้งผู้พูด กลุ่มเสียงและ Beat แสดงแทร็กจริง เลือกช่วงจาก Take สำรองโดยระบุ source in วางภาพ V1 ตาม beat และคงเวลาเสียงเมื่อ ripple ภาพ |
| P2.2 Radio Play | ฟังฉากหรือช่วงที่เลือก เก็บ WAV เป็น Ref พร้อม handles และที่มา เปิดเป็น Guide เมื่อยังไม่มีสิทธิ์ provider เสียงออกจาก Scene เพียงครั้งเดียว เวอร์ชันที่อ้างสื่อไว้ยังป้องกันการลบได้ |

### หลักฐานรอบส่งต่อ

- ทดสอบจาก `git archive 9fa8d6a` ในโฟลเดอร์ว่างบน Mac ด้วย Node 24.22.1 และ npm 11.19.1 ใช้ cache ชั่วคราว `npm ci` ติดตั้ง 233 แพ็กเกจ แล้ว `npm run lint`, `npm run check:sessions` และ `npm run build` ผ่าน ยังไม่ได้เปิดบน Cloud จริง
- `npm run lint`, `npm run build` และ `git diff --check` ผ่าน Vite แจ้งเตือนขนาด chunk
- `npm run check:sessions` ผ่านการทดสอบข้อมูลเวลา 72 วินาทีและ FFmpeg ตรวจเสียงพูดจำลองก่อนและหลังย้าย cut ตรงกันทุก sample ขยับผู้พูด B ได้ 24,000 samples เมื่อแก้ 0.5 วินาที Preview และ Export ส่วน 4 วินาทีผ่านการตรวจเสียงกล้อง Guide, FX และคำที่แทนที่
- `npm run check:production` ผ่านการ import WAV ผ่าน HTTP การปิดเปิด server ใหม่ การป้องกันสื่อที่เก็บเฉพาะในเวอร์ชันเก่า การกู้ metadata และ ZIP ของระบบเดิม
- `npm test` และ `npm run check:sequence` ผ่านทั้งหมด รวม 14 ชุดหน้าจอ Chrome แยกงาน mock ออกจาก provider จริง รอบแรกพบการใช้ชื่อช่องซ้ำระหว่าง Scene กับ Comp จึงแยกป้ายและเพิ่มการตรวจหลังเปิดใหม่ พบ Shooting timeout ในชุดรวมหนึ่งรอบ รันแยกผ่าน ปรับตัวรอผลให้อ่านจาก Node โดยคง timeout เดิม แล้วรันสองชุดรวมผ่าน
- `npm run desktop:prepare` และ `npm run desktop:test` ผ่านบน macOS รวม Rust 7 กรณีและการกู้ backend ที่ถูกหยุดระหว่าง render ยังไม่ได้ตรวจ Windows, อุปกรณ์เสียงจริง หรือลงแอปทับเครื่อง
- ตรวจโครงสร้างตัวอย่าง ProductionPackage v1 สองฉากเทียบข้อกำหนดใน schema ของ PromptPrim มี dialogue, sound, audioIntent และ source IDs ยังไม่มีช่วงตัวอย่างเสียงรายการแสดงที่พร้อมใช้ใน Editor ไม่มีการเปลี่ยนแปลง PromptPrim
- ค่าใช้บริการจริง 0 ไม่มีงาน provider ค้าง ส่งต่อโค้ดผ่าน Git แยกจากการย้ายโปรเจกต์หนังและข้อมูลส่วนตัว รุ่นแอปยังคง 2.57.0 การรับรองคุณภาพการแสดงและสิทธิ์ใช้เสียงจริงรอรอบผู้กำกับ

## 2026-12-27 19:55 +07 · P3–P5 · Codex · Local

ฐาน `main` ที่ `f39d966` งานรอบนี้อยู่ใน checkout ในเครื่อง ยังไม่ได้ commit หรือ push ไม่มีการแก้ PromptPrim ต้นทาง ข้อมูลโปรเจกต์ผู้กำกับ หรือการติดตั้งทับใน Applications

- P3 · D08 เพิ่ม [แผนงานเสียง](../../src/models/soundPlan.ts), [Sound Studio](../../src/components/session/SoundStudio.tsx), [server งานเสียง](../../providers/session-sound.ts) และการสกัดสื่อจากช็อตก่อนส่ง ใช้ไกด์ในเครื่องได้ และทดสอบสัญญา Kie 4 เส้นทางกับ ElevenLabs direct 2 เส้นทางด้วย mock ผลลัพธ์ที่เป็นเสียงไม่เปลี่ยน Comp ภาพ ส่วน Lip sync เป็นภาพอีก Take
- P4 · D09 เพิ่ม [ระบบต่อช็อต](../../src/models/continuity.ts) และ [หน้าเปรียบเทียบ](../../src/components/session/Continuity.tsx) อ่านภาพและค่าเทคนิคจาก Take ที่เฟรมขอบ รับมือค่าที่ขัดกัน ตรึงคำสั่งและ PNG และระบุ Outdated ตามช็อตและ cue ที่เกี่ยวข้อง
- P5 · D10 เพิ่ม [ตัวตรวจไฟล์](../../src/models/productionPackage.ts), [การจับคู่และรับ revision](../../src/models/scriptImport.ts), [หน้า Script](../../src/components/session/ProductionScript.tsx) และป้องกันการเขียนทับ Session เมื่ออีกหน้าต่างแก้ฉากระหว่างบันทึก เก็บ override, Prompt เก่าและ Take เดิมไว้

### ผลตรวจ

| คำสั่งหรือ fixture | ผลที่พบ |
|---|---|
| `npm run lint`, `git diff --check` | ผ่าน |
| `npm run check:sessions` | ผ่านทั้ง P0–P5 รวมคำขอผิดสิทธิ์ การเปลี่ยน cue การเปลี่ยนเฉพาะภาพ และทดสอบบทซ้ำ ขัดแย้ง Relink, mapping และ Undo |
| [check-radio-play.ts](../../scripts/check-radio-play.ts) | Kanya สร้างไกด์ภาษาไทย 1.146229 วินาทีจริง ตรวจวิดีโอไม่มีเสียง สกัดเสียงเดิมโดยไม่มีบท Scene และอ่าน PNG สีแดงที่ต้นช็อตกับสีน้ำเงินที่กรอบสุดท้ายจาก Take ที่เลือกไว้เฟรมเดียว |
| [check-continuity.ts](../../scripts/check-continuity.ts) | ช่องว่างวินาที 4–7 รับผลยาว 4.75 วินาทีด้วยความเร็ว 4.75/3 เท่า รักษาตำแหน่ง 0, 4, 7 และเสียงเดิม ตรวจแสงขัดกัน สถานะเสื้อผ้าตรงขอบ Take และการเปิด Reference กลับเข้า Shooting |
| [check-production-library.mjs](../../scripts/check-production-library.mjs) | ทดสอบ HTTP จริงในโปรเจกต์ชั่วคราว เปิด server ใหม่แล้วบทและสื่ออยู่ครบ ป้องกันลบไฟล์ที่ใช้เฉพาะในบท เพิ่มรอบตรวจ Kanya ได้ WAV 168,882 ไบต์หลัง restart ปฏิเสธ revision เก่าและคำขอซ้ำ |
| `npm run check:sequence` และ `npm test` | ผ่านรวมหน้าจอ 14 ชุด ชุดรวมรอบแรก Seed3D หมดเวลารอ แยกทดสอบผ่าน แล้วรันทั้งสองคำสั่งซ้ำผ่านโดยไม่แก้เงื่อนไขเวลา |
| `npm run desktop:prepare`, `npm run desktop:test` | macOS arm64, Node 24.22.1 ผ่าน Rust 7 รายการและการตรวจ runtime กับการกู้คืนหลังขัดจังหวะ ProRes |
| `node_modules/.bin/tauri build --bundles app`, `node scripts/desktop/verify-package.mjs` | สร้าง `src-tauri/target/release/bundle/macos/Kai Media Studio.app` 2.57.0 ตรวจลายเซ็นแบบ ad hoc และเปิดสำเนาในพื้นที่ทดสอบแยกผ่าน ไม่ได้ notarize ไม่ได้ติดตั้ง ไม่ได้ตรวจ Windows |

ไม่มีการเรียกผู้ให้บริการจริง ใช้เครดิต 0 ไม่มี job ภายนอกค้าง ยังไม่รับรองคุณภาพการแสดง การลิปซิงก์ภาษาไทย เสียงรั่วระหว่าง stem หรือราคาเก็บจริง รายละเอียดข้อจำกัดอยู่ใน [SOUND_MODELS](SOUND_MODELS.md)

ใช้ Undo สำหรับแผนที่เพิ่งรับ ถ้าต้องย้อนระดับโปรเจกต์ ให้เก็บสำเนาโฟลเดอร์โปรเจกต์ก่อนแล้วดูหัวข้อการกู้ข้อมูลใน [ARCHITECTURE](ARCHITECTURE.md) สำเนา `production.before-sessions.json` เป็นจุดก่อนมี Session ครั้งแรก งานที่ทำภายหลังอาจไม่อยู่ในสำเนานั้น

งานถัดไป P6 ตรวจ CLI ใน fixture โดยให้แผนและผลจาก Agent ตรงกับ UI ผ่านเกณฑ์งบ การป้องกันคำขอซ้ำ และการกู้สถานะหลัง restart ดู [HANDOFF](HANDOFF.md)

## 2026-12-27 22:49 +07 · P6–P8 · Gemini · Local

ฐาน `main` ที่ `f39d966` (v2.57.0) รักษางาน P3–P5 และงานแก้ Reverse Scrub ทั้งหมดใน working tree ไว้ครบ ไม่มีการ commit, push, bump version หรือติดตั้งทับ Applications ไม่มีการเรียกผู้ให้บริการจริง ใช้เครดิต 0 ไม่มีงานภายนอกค้าง

- **P3–P5 (ยืนยันฐาน)**: ตรวจเทียบ PRD และ Roadmap พร้อมรัน `npm run lint`, `npm run check:sessions` (รวม Kanya macOS voice guide 1.146229s) และ `git diff --check` ผ่านครบ
- **P6 · CLI & Agent**: เพิ่ม [sessionAgent.ts](../../src/models/sessionAgent.ts), [agent-runtime.ts](../../providers/agent-runtime.ts), [mediakie-cli.ts](../../scripts/mediakie-cli.ts) และ [check-agent-cli.ts](../../scripts/check-agent-cli.ts) ใช้คำสั่ง `planSession`/`applySession` ชุดเดียวกับ UI รองรับ `inspect`, `validate`, `plan`, `apply`, `undo`, `status`, `recover` พร้อม schema v1, JSON output, exit codes 0/1/2/3/4, แยกสิทธิ์ 7 ระดับ, `agent-ledger.json` + atomic file lock กันงานแย่งงบ, idempotency, unknown/variable cost guard และ crash recovery ที่ห้าม retry งานสถานะ `dispatched`/`unknown` (หมายเหตุ: เครื่องนี้ไม่ได้ติดตั้ง `codex` CLI จึงทดสอบผ่าน subprocess CLI `mediakie-cli` โดยตรง)
- **P7 · Scene → Compound → Act → Story**: เพิ่ม [storyHierarchy.ts](../../src/models/storyHierarchy.ts), [StoryAssembly.tsx](../../src/components/session/StoryAssembly.tsx), [check-story-hierarchy.ts](../../scripts/check-story-hierarchy.ts) และเชื่อม `studio.story` เข้ากับ [assets.ts](../../src/models/assets.ts) และ [production.ts](../../src/models/production.ts) รองรับการใช้ Scene ซ้ำในหลาย Act, แยก Shared vs Copy fork, ป้องกันวงอ้างอิง, nested trim, unpack, render-in-place cache + invalidation เฉพาะส่วนที่พึ่งพา, drill-down Story → Shot Bundle และย้อนกลับ, และการ flatten แบบ zero-drift ที่ 24 fps และ 30000/1001 fps (29.97) บนนาฬิกา 48 kHz
- **P8 · Mixing & Post Delivery**: เพิ่ม [postDelivery.ts](../../src/models/postDelivery.ts), [post-delivery.ts](../../providers/post-delivery.ts), [PostDeliveryPanel.tsx](../../src/components/session/PostDeliveryPanel.tsx), ปลายทาง `POST /api/projects/:projectId/sequence/post-delivery` ใน [production-export.ts](../../providers/production-export.ts), [check-post-delivery.ts](../../scripts/check-post-delivery.ts) และ [check-vp-e2e.ts](../../scripts/check-vp-e2e.ts)

### ผลตรวจ P6–P8 และ Mac Build

| คำสั่งหรือ fixture | ผลที่พบ |
|---|---|
| `npm run check:agent` | ผ่าน: ทดสอบ "ทำเฉพาะเสียงไกด์และ Animatic" พร้อมข้อความ Prompt Injection แฝงในบท → 0 งานวิดีโอ / 0 เครดิต, เลื่อน Speaker B +24,000 samples ที่ 48 kHz ตรงกับ UI ทุกบิต, Undo คืนสภาพเดิม, ตรวจสิทธิ์/stale revision/idempotency/unknown cost/concurrent budget race/crash recovery |
| `npm run check:story` | ผ่าน: หลาย Scene ใช้ซ้ำในหลาย Act, cycle guard, targeted cache invalidation, shared vs copy fork, nested trim, drill-down/up, unpack, save/reopen, 24 fps และ 30000/1001 fps ข้าม 20 รอยตัดความคลาดเคลื่อน 0 samples |
| `npm run check:post` | ผ่านด้วย FFmpeg จริง: 6 WAV (`stem-DX`, `stem-FX`, `stem-MX`, `stem-ME`, `full-mix-pre-master`, `full-mix-master`) 48 kHz stereo 192,000 samples ตรงกันทุกไฟล์; Null test รวม stems เทียบ `full-mix-pre-master` ได้ `maxErr = 2.79e-9`, `rmsErr = 6.18e-10` (tolerance `1e-4`); M&E มี FX `-37.0 dB` และ MX `-40.7 dB`, DX `-200.0 dB`, Guide `-137.1 dB`; เตือนและกันเสียงกล้องที่ยังไม่แยกออกจาก M&E; ลบโฟลเดอร์ต้นทางแล้วเปิด Portable Archive ในโปรเจกต์ใหม่ผ่านครบ |
| `node --import tsx scripts/check-vp-e2e.ts` | ผ่านครบเส้นทาง บท PromptPrim v1 → ไกด์+Animatic (CLI) → Bundle → Bridge ปิดเสียงต้นฉบับ → Scene → Act → Story (360f) → 6 stems 48 kHz → เปิด Archive ในโปรเจกต์แยก |
| `npm run lint`, `npm run build`, `git diff --check` | ผ่านทั้งหมด |
| `npm test` | ผ่าน 100% (1m35s) รวม P0–P8, Shooting, Audit, Production HTTP, Chrome UI 14 ชุด, Mobile และ Seed3D |
| `npm run desktop:prepare`, `npm run desktop:test`, `tauri build --bundles app`, `verify-package.mjs` | ผ่านบน macOS arm64 (Node 24.22.1): สร้าง `src-tauri/target/release/bundle/macos/Kai Media Studio.app` (168.20 MiB, v2.57.0, ad-hoc signed) และตรวจการเปิดในพื้นที่แยกผ่าน ไม่ได้ notarize ไม่ได้ติดตั้งทับ Applications ไม่ได้ตรวจ Windows |

จุดกู้คืน: งานทั้งหมดอยู่ใน working tree ยังไม่ commit สามารถตรวจด้วย `git status` และย้อนเฉพาะไฟล์ได้ งานถัดไปคือให้ผู้กำกับทดลองใช้งานจริงและประเมินคุณภาพเสียง/ภาพ/ต้นทุนกับผู้ให้บริการจริงตาม [PILOT.md](PILOT.md) และ [SOUND_MODELS.md](SOUND_MODELS.md)

## 2026-12-28 00:05 +07 · P7–P8 Integration Audit · Gemini · Local

ปิดช่องว่างการเชื่อมต่อเข้ากับแอปหลักตามผล Integration Audit ครบทั้ง 4 จุด:
1. เชื่อม **P7 (`StoryAssembly`)** และ **P8 (`PostDeliveryPanel`)** เข้ากับ [SequenceEditor.tsx](../../src/components/SequenceEditor.tsx), [ProductionStudio.tsx](../../src/components/ProductionStudio.tsx) และ [ProductionSessionPanel.tsx](../../src/components/session/ProductionSessionPanel.tsx) ผ่านปุ่ม `Story` (`open-story`) และ `Delivery` (`open-delivery`) บนแถบ Timeline
2. เพิ่มปลายทางจริง `POST /api/projects/:projectId/sequence/compound-render` ใน [production-export.ts](../../providers/production-export.ts) พร้อมปุ่ม **Render in place / Re-render cache** ใน [StoryAssembly.tsx](../../src/components/session/StoryAssembly.tsx) เพื่อเรนเดอร์แคช WAV จริงเข้า Library และผูก revision/hash ต้นทาง
3. อัปเกรด `POST /api/projects/:projectId/sequence/post-delivery` และ [PostDeliveryPanel.tsx](../../src/components/session/PostDeliveryPanel.tsx) ให้ทำ `flattenHierarchy(studio, active.id)` อัตโนมัติเมื่อ Sequence ปัจจุบันมี Compound/Act/Story ซ้อนอยู่ พร้อมรวม `studioAssetIds` ทั้งหมดเข้าใน Portable Archive
4. เพิ่มชุดตรวจ [check-p7-p8-integration.ts](../../scripts/check-p7-p8-integration.ts) (ผ่าน HTTP จริง: `compound-render` + `post-delivery` บน Story ที่มี `studio.sequence` ว่างแต่มี Act/Scenes ซ้อนอยู่ 8s = 384,000 samples) และเพิ่มการตรวจหน้าจอ Chrome จริงใน [check-session-ui.tsx](../../scripts/check-session-ui.tsx) (`BROWSER_FIXTURE=SESSION_UI npm run check:layers` ผ่าน)

## 2026-12-28 01:09 +07 · P7–P8 · Codex · แก้หลังตรวจการใช้งานจริงในเครื่อง

- Render in place นับจากต้นฉากที่เลือก ตัดเวลานำของฉากก่อนออก ฉากเสียงใช้ WAV ฉากภาพใช้ MP4 พร้อมเสียง Timeline อ่านแคชเมื่อเนื้อหาและ FPS ตรงกัน แคชเดิมต้องกด Re-render cache หนึ่งครั้ง ระหว่างนั้นใช้ต้นฉบับ
- Story ที่มีแต่ Act และ Scene ซ้อนกันเล่นและส่งออกได้ Open Shot Bundle เลือกคลิปปลายทาง Back up คืนตำแหน่งระหว่างอยู่ใน Editor เก็บโครงสร้างที่แก้ต่อได้แยกจากภาพและเสียงที่ใช้ส่งออก เพื่อป้องกันคลิปซ้ำเมื่อเปิด archive
- ทดสอบ HTTP และ FFmpeg กับสองฉาก ฉากที่สองเริ่มวินาที 4 ได้ WAV ยาว 192,000 samples ที่ 48 kHz และเมื่อเพิ่มภาพได้ MP4 ยาว 4 วินาที ตรวจสีเฟรมและเสียงของหนัง 8 วินาที ไม่มีเสียงไกด์ปน เปิด ZIP หลังลบต้นทางจำลองได้ครบ 6 stems ยาว 384,000 samples ต่อไฟล์ จำลองการแก้โปรเจกต์ระหว่างเรนเดอร์ได้ HTTP 409 และไม่บันทึกแคชทับ
- ผ่าน npm run check:sequence, npm test, npm run check:post และ npm run lint รวมการทดสอบ Chrome เปิด Bundle ย้อนกลับและโหลดข้อมูลที่บันทึกไว้ใหม่ Mac transport ผ่านการเล่นฉากซ้ำข้ามรอยต่อและย้อนมาหยุดที่วินาที 1 (nestedStoryPlayback) ตรวจ verify-package และ codesign ผ่าน
- desktop:scrub ผ่าน 5 กรณี เล่นต่อได้ ไม่เปลี่ยนงานและไม่สร้าง preview job เพิ่ม UHD ลากย้อนต่อเนื่อง 60 Hz ได้ 118/120 เฟรมจากแคช ช่องว่างสูงสุด 34 ms หลังปล่อยใช้ 492 ms จึงยังมีความหน่วงบางกรณี
- Build v2.57.0 ใน src-tauri/target/release/bundle/macos เท่านั้น ยังไม่ได้แทนที่แอปใน Applications หรือเผยแพร่ ยังต้องลองกับฟุตเทจจริง ไม่เรียกบริการเสียเงิน

## 2026-12-28 · v2.58.0 · Mac release

- รวม P3–P8, Story playback, Render in place, Delivery และการปรับ reverse scrub อัปเดต README และเวอร์ชัน npm กับ Cargo จาก 2.57.0
- ผ่าน npm run lint, npm run check:sessions และ scripts/check-vp-e2e.ts ตั้งแต่ Script ถึงการเปิด archive ในโปรเจกต์แยก พร้อม 6 stems ที่ 48 kHz
- Build และติดตั้งทับ /Applications/Kai Media Studio.app ตรวจเวอร์ชัน 2.58.0 และเปรียบเทียบไฟล์กับ build แล้ว ผ่าน verify-package, codesign --deep --strict และ --smoke-test จาก Applications เปิดแอปใหม่แล้ว ใช้ลายเซ็น ad hoc สำหรับเครื่องนี้
- ไม่ได้ทดสอบผู้ให้บริการเสียเงินจริงหรือฟุตเทจของผู้ใช้ โปรเจกต์เดิมที่มี compound cache ให้กด Re-render cache เมื่อต้องการใช้แคชใหม่

## 2026-12-28 · Prompt และ Shooting ใน Project Package · local

- เพิ่มการอ่าน Prompt จากประวัติและ Take บน Source details ใน Editing และ Shooting คัดลอกหรือแยกเป็น Prompt ในโปรเจกต์ได้ นำไปแก้ใน Bundle ได้โดยไม่แก้ต้นฉบับ
- เก็บแผนที่แก้ใน Shot Bundle เลือกช็อตใน Shooting ได้ แยกฉบับแก้ของ Take ออกจากต้นฉบับ ตรวจจำนวนแทร็กและ Bundle ก่อน Import และแก้ projectId ของ Take เมื่อย้ายเครื่อง
- ผ่าน lint, check:library, check:layers, check:sessions, check:shooting และทดสอบ .kaiproject.zip จำลองผ่าน HTTP ทั้งโปรเจกต์มีแต่ Editing และโปรเจกต์หลาย Sequence ที่มีแผนและประวัติ Bundle ตรวจการเปิดใหม่และส่งกลับแทนที่ต้นทางในพื้นที่จำลอง
- ยังไม่ทดสอบ ZIP ที่ผู้ใช้พบปัญหา ไม่ได้แก้ข้อมูลโปรเจกต์จริงหรือส่งงานให้โมเดลภายนอก

## แม่แบบเพิ่มท้ายเมื่อจบช่วงงาน

### YYYY-MM-DD HH:mm เขตเวลา · Pn.x · ผู้รับผิดชอบ

- เป้าหมายและเกณฑ์ที่รับจาก ROADMAP
- ฐานก่อนทำ / commit ผลงานหรือระบุ uncommitted / ไฟล์ที่เปลี่ยน
- สิ่งที่ทำและเหตุผล / Decision ID หรือรายการที่เปลี่ยนจากแผน
- ตรวจอะไร ด้วยคำสั่งหรือขั้นตอนใด / fixture และ revision / ค่าคาดหวังเทียบผลจริง / ลิงก์หลักฐาน
- ผ่าน / ไม่ผ่าน / ยังไม่ตรวจ แยก mock, provider จริง, ผู้กำกับ, OS, build และ install
- เครดิตอนุมัติ / กันไว้ / ใช้จริง / งานค้างและวิธีตรวจซ้ำโดยไม่ส่งใหม่
- จุดกู้คืนและวิธีย้อน / ความเสี่ยง / สิ่งที่ต้องตัดสินใจ
- งานถัดไปหนึ่งรายการพร้อมเกณฑ์จบ / ปรับตารางด้านบนและ HANDOFF แล้วหรือยัง

### 2026-12-28 +07 · Editing / Fit the Gap · ฐาน 1fb772c · uncommitted

- เลือกช่องว่างเปิด Fill Gap เลือกคลิปกลับ Detail พร้อม prompt ที่มีในโปรเจกต์ Scale พิมพ์เปอร์เซ็นต์และดูภาพระหว่างลากได้
- Gap ใช้ PNG จาก V1 ตามเวลาใน comp ที่ตัดและปรับภาพแล้ว เปิดตรวจและเก็บ PNG เดียวกันเป็น reference ก่อนส่ง ไม่รวม title/overlay
- คลิปวิดีโอที่ Fit คั่น V1 วัดสองรอยต่อด้วย normalized cross-correlation และปรับ Scale/Pan ด้วย keyframe บนคลิปกลางเมื่อมั่นใจและมีขอบภาพพอ Undo แยกจาก insert ได้ ตรวจซ้ำด้วย Match both cuts และสลับ Prev tail / Start / End / Next head
- npm run check:sequence ผ่าน รวม FFmpeg และ Chrome 14 ชุด ทดสอบ SESSION_UI ซ้ำหลังเพิ่มปุ่มเทียบเฟรมด้วย mock ตรวจ 4 เวลาและบันทึก keyframe ทดสอบ scripts/check-gap-frames.ts แยกเฟรม 28/29 ที่ 30 fps วัด 120% และ 110% ได้ตรงทั้งสองด้าน ชุดภาพทดสอบ FFmpeg ที่เลื่อนศูนย์และซูม 120% ให้ mean absolute luma error ลดจาก 25.15 เป็น 0 ที่ขนาดวิเคราะห์
- ยังไม่ได้ทดสอบการเจนเสียเครดิต การเคลื่อนกล้องจริง หรือแอปติดตั้ง ตรวจต่อกับคลิปจริงโดยเทียบทั้งสี่เฟรมและความเร็ว pan ระหว่างเล่น

### 2026-12-28 +07 · Release 2.59.0 · ฐาน 1fb772c

- รวม Editing, Fit the Gap, Prompt Assets และการย้าย Shooting Bundle ผ่าน Project Package ในรุ่นเดียวกัน
- ผ่านการทดสอบ ZIP export/inspect/import/replace, desktop:prepare, Tauri macOS app build และ verify-package ทั้งเปิดแอปในพื้นที่ทดสอบและตรวจ schema ของข้อมูลนำเข้า
- ติดตั้งทับ v2.58.0 ที่ /Applications/Kai Media Studio.app ตรวจเวอร์ชัน 2.59.0 ลายเซ็น ad hoc และเทียบ executable กับไฟล์ build ผ่าน ยังไม่ได้ notarize หรือทดลองเจนผ่านผู้ให้บริการจริง

### 2026-12-28 +07 · Editing / Detail keyframes · ฐาน 4b5277a · ใน working tree

- ปุ่ม ◇ ของ Scale, Position X/Y, Volume และ Audio Pan สร้างคีย์ที่ Playhead แยกค่ากัน สีเหลืองทึบแสดงคีย์ตรงเฟรม สีเหลืองโปร่งแสดงว่ามีคีย์ที่เวลาอื่น เลื่อน Playhead แล้วปรับค่าเพื่อสร้างคีย์ถัดไปโดยอัตโนมัติ กด ◆ เพื่อลบจุดนั้น ใช้ลูกศรเลื่อนไปคีย์ข้างเคียง
- ใช้เวลาเทียบกับต้นคลิปและเชื่อมค่าแบบเส้นตรง คงค่าก่อนจุดแรกและหลังจุดสุดท้าย คีย์ Transform เดิมและ Match both cuts ถือว่ากำหนดครบสามแกน เก็บช่องที่ผู้ใช้ตั้งไว้เพื่อคำนวณค่าแกนอื่นใหม่เมื่อแก้คีย์ จำกัด Transform รวม 100 เวลา เสียง 100 จุดต่อค่า
- ทดสอบ npm run check:sequence, npm run lint, npm run build, cargo test และ check-mixer.m ผ่าน ตรวจ FFmpeg กับสัญญาณสเตอริโอ 48 kHz และตรวจภาพกลางทางหลังเพิ่มคีย์คนละแกนแล้ว ยังไม่ได้ทดสอบกับอุปกรณ์เสียงจริงหรืออัปเดตแอปใน Applications

### 2026-12-28 +07 · Keep Gap และ Lift & Fit Gap · ฐาน 4b5277a · ใน working tree

- Keep Gap ข้าง Snap เริ่มที่ OFF เพื่อคงวิธีตัดเดิม เมื่อเปิดแล้วลากคลิปเดียวจาก V1 ข้ามแทร็กหรือใช้ Move to V2 / Move Below ระบบตรึงเวลาเริ่มของคลิปถัดไปตามเฟรมเดิม โดยแยกจากการดูดตำแหน่งของ Snap
- Lift & Fit Gap ใช้กับคลิปกลางที่ต่อกับเพื่อนบ้านทั้งสองด้านแบบตรง เก็บคลิปเดิมพร้อมคีย์ไว้ใต้ภาพบน B1 หรือ B2 ที่ว่าง ปิดเสียงคลิปนั้น เปิดภาพขอบ V1 ให้ตรวจก่อน Generate ย้อนการยกได้ด้วย Undo ถ้าแทร็กไม่ว่างหรือมีรอยต่อซ้อนให้ตรวจ Timeline ก่อน
- check-ripple-gap และ SESSION_UI ผ่าน รวมลาก V1 ไป V2, Undo, ยกคลิปเดิมจากวินาที 3–5 ไป B1, ตรวจคีย์และเฟรมอ้างอิงทั้งสองด้าน ใช้ข้อมูลจำลอง ไม่มีการเรียกโมเดลจริง

### 2026-12-28 +07 · Editing / Video tracks และปุ่ม V · ฐาน 4b5277a · ใน working tree

- เพิ่ม + Video ที่แถบเครื่องมือสำหรับ V3 ถึง V5 นอกเหนือจาก + Above / + Below เหนือหัวแทร็ก วางคลิปซ้อนโดยเปิด Keep Gap แล้วลากข้ามแทร็ก ปรับให้ภาพคลิปตามเมาส์แนวตั้งและจำตำแหน่งสุดท้ายเมื่อปล่อย ปิด Snap เพื่อเลื่อนระดับเฟรม
- V หรือ Clip enabled ปิด/เปิดคลิปที่เลือกทั้งภาพและเสียงโดยคงตำแหน่งและค่าดั้งเดิม มีผลทั้ง Preview และ Export ปุ่ม Mute clip ยังคุมเฉพาะเสียง การยกคลิปด้วย Lift & Fit Gap เปลี่ยนจาก Mute มาใช้ Disable เพื่อพักคลิปเก่าและเสียง Bundle ด้วยกัน
- ทดสอบเพิ่ม V3, ลากไป V2, กด V สองครั้ง, Undo, Lift & Fit Gap ด้วย browser fixture ตรวจภาพ FFmpeg เมื่อปิด V3 และ V1 แล้วเห็น B1 และเมื่อปิด V1 อย่างเดียวได้ภาพดำที่ตำแหน่งเดิม ต้องตรวจความลื่นขณะลากใน WebView เมื่อมีคลิปจำนวนมากอีกครั้ง


### 2026-12-28 +07 · แผน Editing E1–E5 · ฐาน 4b5277a

- เพิ่มแผน 5 ระยะและคำสั่งรับช่วง แยกงานที่มีบน Git ออกจากงาน Keyframe, Keep Gap, Disable และ Video Track ใน working tree
- ขั้นถัดไปตรวจฐานแล้วเริ่ม E1.1 ใช้ฉาก A/B/C ยืนยันว่าตำแหน่ง C อยู่เฟรม 120 เมื่อแทน B แบบรักษาเวลา รอบนี้เปลี่ยนเฉพาะเอกสารและจัดชุดส่งต่อ

### 2026-12-28 +07 · Release 2.60.0 · ฐาน 4b5277a

- รวมงานก่อน E1 ทั้ง Keyframe แยกค่า เสียง Mac และ FFmpeg, Keep Gap, Lift & Fit Gap, + Video, V และการลากข้ามแทร็ก พร้อมแผน E1–E5 และคำสั่งรับงานจาก Git เครื่องอื่นไม่ต้องลง patch เดิมซ้ำ
- ผ่าน npm run lint, npm run check:sequence รวม Chrome 14 ชุด, node scripts/check-project-transfer.mjs, desktop:prepare, Tauri build และ verify-package ทดสอบเปิดด้วย workspace แยก
- ติดตั้ง /Applications/Kai Media Studio.app บน Mac arm64 ตรวจเลขรุ่น 2.60.0, codesign --verify --deep --strict และเทียบกับ bundle ที่ build แล้วตรงกัน ZIP แอปผ่าน unzip -tq ใช้ลายเซ็น ad hoc ยังไม่ได้ notarize หรือทดสอบเครื่องที่สอง
- ขั้นถัดไป E1.1 Replace ตามแผน EDITING_E1_E5.md

### 2026-12-28 +07 · Editing E1 · ฐาน e903b51 · Codex

- ก่อนแก้ main สะอาด รุ่น 2.60.0 ผ่าน lint, build, check:sequence รวม Chrome 14 ชุด และ check-project-transfer บน Mac ฉาก A/B/C ใช้คลิปมีเลขเฟรม จุดอ้างอิง เสียงทดสอบที่ 48 kHz และจังหวะเฟรม 120 ตรง sample 240000 ทั้งหมดสร้างในโฟลเดอร์ชั่วคราว
- E1.1 ลากวิดีโอหรือภาพทับ V1, V2–V5 หรือ B1–B2 หรือคลิกขวา Replace… ตรวจช่วงต้นทาง เวลาที่เปลี่ยนและจำนวนคลิปที่เลื่อนก่อน Apply จาก B2 ใช้ [0,48), [24,72), Fit 1.5× และ Original Duration พร้อม Ripple ให้ C เริ่ม 120, 120, 120 และ 144 ตามลำดับ B3 สั้นเกินปฏิเสธ From Start/End
- E1.2 Keep แยกสี่หมวด Picture only รักษา cameraAudio กับเวลาเสียง Bundle แยกจากภาพ เก็บเวอร์ชันเดิมพร้อม Prompt ก่อนเปลี่ยนแหล่ง Add as Take เก็บ Comp เดิม คลิป/แทร็กล็อกหรือ Ripple ผ่ากลุ่มยกเลิกทั้งรายการ
- E1.3 ทดสอบ Slip +6, Roll Out +4, Roll In +4 และ Slide +4 ที่ 24, 30 และ 30000/1001 fps ใน scripts/check-editing.ts ทุกกรณีจบเฟรม 240 แสดง media handles ล่วงหน้า เมื่อติดกลุ่มให้ Unlink ก่อนเปลี่ยน sync
- E1.4 ↑/↓ ข้ามรอยตัด ,/. ขยับคลิปหรือ Playhead เมื่อไม่เลือกคลิป Shift ร่วมขยับ 10 เฟรม Shift+Z Fit ทั้งเรื่อง Shift+F Match Frame ตรง Take และ Speed ปรับความสูงแทร็กกับหัวแทร็กพร้อมกัน
- E1.5 คลิกขวา Copy Attributes และ Paste Attributes… เลือกหมวดและยืดเวลาคีย์ได้ Chrome ผ่านการลากทับ บันทึก Undo, Roll, เปลี่ยนความสูง, Match Frame ด้วยแป้นไทย, Add as Take, วางสองปลายทางแล้ว Undo หนเดียว ตัวจับเวลาส่ง input ถึง task ถัดไป 18 ครั้ง p50/p95 จาก 6.3/7.4 เป็น 6.8/8.8 ms เป็นเวลา UI ใน Chrome ไม่รวมถอดรหัสภาพ
- scripts/check-editing-render.ts ตรวจ Preview กับ Export จริง 240 เฟรม ตำแหน่ง 71/72 และ 119/120 ผ่าน ตรวจความถี่พบเสียง B กับ Dialogue และไม่มีเสียง B2 ในช่วงวัด ใช้ FFmpeg สร้างสื่อสังเคราะห์ ไม่ใช้โปรเจกต์ลูกค้าหรือเครดิต AI
- ย้อนแต่ละคำสั่งด้วย Undo ได้ ถ้าต้องย้อนซอร์สใช้ฐานข้างต้นกับสำเนาโปรเจกต์ก่อนแก้ รุ่นเก่าไม่รู้จัก clock แยกของภาพกับเสียง ขั้นต่อไป E2.1 ตรวจ Curve แยกแต่ละค่าและ Split

ตรวจรวม E1 ผ่าน npm run lint, npm run build, npm run check:sequence (Chrome 15 ชุด) และ node scripts/check-project-transfer.mjs รอทดสอบย้ายชุด E1–E5 ข้ามพื้นที่โดยเฉพาะใน E4

### 2026-12-28 +07 · Editing E2 · ฐาน ce0355f · Codex

- E2.1 src/models/automation.ts เก็บ curve ในคีย์ฝั่งต้นของช่วง เฉพาะค่าที่สร้างคีย์ไว้ คีย์เดิมรวมทั้งจาก Match ใช้ Linear โดยปริยาย Ease In/Out ใช้กำลังสอง Ease In-Out ใช้ smoothstep Hold ค้างจนถึงคีย์หน้า Custom Bézier มีจุดควบคุมเรียงในช่วง 0–1 แบ่งเส้นด้วย de Casteljau เมื่อ Split, Trim, ตัดช่วง Comp และซ้อน Scene
- E2.2 คลิกขวาที่เพชรใน Details หรือบน Timeline เปิดกราฟ ปรับจุดด้วยเมาส์หรือพิมพ์เลข คัดลอกและวางในค่าชนิดเดียวกัน ย้ายทับคีย์แล้วแทนคีย์ปลายทางเฉพาะค่าที่เลือก กรณีไม่มี lane ที่ใช้งานให้ย้ายกลุ่มคีย์ที่เวลานั้นพร้อมกัน ลากแล้ว Undo หนเดียว Chrome ผ่านการย้าย 24 → 30 → Undo, เปลี่ยน Curve และตรวจค่า Rotation 20° กลาง Ease In จาก 0 → 80°
- E2.3 หลัง Fit ลง Canvas ให้ Crop จากขอบเป็นเปอร์เซ็นต์ จากนั้น Flip, Scale และหมุนตามเข็มนาฬิการอบ Anchor แล้วเลื่อน X/Y บวกขวาและลง จุด 0,0 เป็นกลาง Canvas เปลี่ยน Anchor ชดเชยตำแหน่งเฟรมปัจจุบัน รูปภาพและเสียงมีคีย์คนละชุด ทดสอบภาพ V3 โปร่งใสและ V1 ที่ 50% ทับ B1 ในช็อตตัดตรง เส้นกรอบและกราฟไม่อยู่ใน Export
- E2.4 scripts/check-curves.ts ตรวจ 5 presets กับ Bézier ไม่สมมาตรสองแบบ FFmpeg stereo 48 kHz เทียบค่าที่ต้น 25%, 50%, 75%, ท้ายและจุดระหว่างทาง ส่ง MK_CURVE_FIXTURE ไปตรวจ native/automation.h กับ timeline-mixer.m ผ่าน 35 จุดและ cargo test 7 ชุด scripts/check-editing-render.ts เทียบพิกเซลจริงของ Preview, PNG รอยต่อ และ Export หลัง Split 9 จุด คลาดเฉลี่ยต่ำกว่า 2.8 จาก 255 ในทุกเฟรมที่ตรวจ
- ปรับ preview protocol เป็น 14 เพื่อแยก cache ของ renderer เดิม เก็บฟิลด์ใหม่แบบ optional ย้อนซอร์สด้วย ce0355f และสำเนางานก่อนเพิ่มคีย์ใหม่ เครื่องรุ่นเก่าจะไม่อ่าน easing หรือคีย์ส่วนเพิ่ม
- ข้อจำกัดที่ต้องแยกทดสอบเพิ่มเติมคือรอยต่อที่ซ้อน B1 กับ V1 โปร่งใสในช่วง Transition และการดูภาพจริงบนจอผู้ตัดต่อ ขั้นต่อไป E3.1 เลือกรอยตัดหัวและท้ายแล้วตรวจคู่ 71/72 กับ 119/120
- ผลรวม E2 ผ่าน lint, build, check:sequence รวม Chrome 15 ชุดและ check-project-transfer บนเครื่องนี้

## 28 ธันวาคม 2026 · E3 ตรวจรอยต่อ

- E3.1–2 เปิดจาก A/B ที่รอยตัดเมื่อเลือกคลิป หรือ Compare cuts… ใน Details และเมนูคลิกขวา ใช้ Two-up พร้อม Timecode/เฟรม ดู V1 ผ่าน Transform ระหว่าง Trim, Roll, Slip และดูภาพรวมทุกแทร็กผ่าน PNG จาก Preview เมื่อพร้อม ตรวจ 71/72 และ 119/120 กับภาพ FFmpeg ที่ใส่เลขต้นทางไว้ อ่านซ้ำได้จาก cache แยกจาก Timeline thumbnail
- E3.3 ตรวจ Difference สีดำกับภาพเดียวกัน ภาพเลื่อนแสดงบริเวณที่ต่าง ตรวจ Wipe, Onion Skin, Blink, Play Around Cut ช่วงก่อน/หลัง 0.5 วินาทีวนสองรอบประมาณ 2 วินาที กลับไปโหมดเทียบภาพที่เลือกและคืน Playhead, Zoom, จุดเลื่อนและ In/Out เดิมเมื่อปิด Chrome ทดสอบคำสั่งเล่นอัตโนมัติในสภาพแวดล้อมจำลอง
- E3.4 Compare gap และ Match both cuts ใช้ A ดูต้นฉบับ B ทดลองค่าที่คำนวณ รับค่าด้วย Accept match เป็นหนึ่ง Undo เท่านั้น ฝั่งที่คะแนนต่ำกว่า 50 ให้ตรวจเอง ไม่มีการเรียกเจน ไม่มีเครื่องมือเปรียบเทียบติดไปใน Export
- แก้ Undo เมื่อใส่ Reference แล้ว Split ใน 350 ms โดยแยกรายการแก้โครงสร้างแทร็ก Shooting ออกจากการลากค่า ตรวจ Undo, Redo และเปิดใหม่ใน SHOOTING
- ย้อนซอร์สที่ 396686b ได้ ระยะนี้ไม่เพิ่มข้อมูลถาวร ทดสอบความต่อเนื่องของแพนและจังหวะรอยต่อบนจอผู้ตัดต่อแยกต่างหาก ขั้นถัดไป E4 เลือกภาพและเสียงคนละ Take
- ผลรวม E3 ผ่าน lint, build, check:sequence รวม Chrome 15 ชุดและ check-project-transfer ใน worktree แยก การส่ง scrub ไปยังงานถัดไป p50 6.7 ms และ p95 8.2 ms เทียบฐาน 6.3 / 7.4 ms การเล่นวน 2 รอบใช้ 2000 ms

## 28 ธันวาคม 2026 · E4 ทดลองและเก็บทางเลือกของช็อต

- E4.1 แยกการลอง A/B กับการยืนยัน ใช้ Take Stack เดิม เล่นวนเฉพาะคลิป สลับที่ Playhead เดิม กด Apply B หนเดียวรวม Favorite และ Reject ย้อนด้วย Undo เดียวได้ Reject ไม่ลบไฟล์ กด Cancel คืนค่าเดิมทั้งหมด Comp เดิมอยู่ใน Try Comp… การกด Shooting ออกจากการทดลอง
- E4.2 เก็บตำแหน่งจริงและช่วงสื่อของคลิปซ้อนบน V/B ไว้ใน stackOrigin เลือก Overlap หรือ Align starts อย่างชัดเจน คืนลำดับแทร็กเดิมและค่า Disable, Transform, Color, Mix ด้วย Unstack ถ้าแทร็กถูกล็อกหรือมีงานใหม่ทับจะเตือน ยอมรับทีละหนึ่งคลิปต่อแทร็กที่ความเร็วเท่ากัน ต้องปลดกลุ่มก่อนพัก และเลือก Comp แหล่งเดียวในตัวเลือกเสริมก่อนนำมารวม ไม่ซ้อน Stack ที่พักแทร็กอีกชั้น
- E4.3 ภาพกับเสียงเลือกคนละ Take ได้ กล้องที่เลือกแยกคง source clock และ Comp ของตัวเอง เสียงแยกใน Bundle ยังอยู่ ใช้ Draft แยกตาม Take นำเข้าเมื่อเปิด Shooting และ Prompt ของ Asset ต้นทางเท่านั้น กรณีไม่มีจะแสดง Prompt unavailable ทดสอบแก้ Prompt แล้วบันทึก Reference ต่อจากโปรเจกต์เก่าโดยไม่แก้ต้นฉบับ
- E4.4 ชุดตรวจ 24/30/29.97 ผ่าน แก้หนึ่งเฟรมเกินใน Comp ที่ 30000/1001 และคงการอ่านข้อมูลเก่า ทดสอบ Take สั้น 24 เฟรมครึ่งแรกของ B ตามด้วย Comp เดิม 24 เฟรม Chrome สลับ 5 Take ที่ 96f, Loop, Cancel, Apply, Undo/Redo, รวมและแตกคลิป Disable มีตำแหน่งไม่ตรงกัน
- ทดสอบ ZIP จริงในพื้นที่ชั่วคราวสองชุด ย้ายต้นทางออกจากตำแหน่งแล้ว Import as New ตรวจสื่อ 11 ไฟล์ Draft Prompt และการแตก Stack ที่เก็บไว้ ตรวจพิกเซลของภาพ Take 3 เสียง 1560 Hz ของ Take 5 พร้อม Dialogue 1860 Hz โดยไม่มีเสียงกล้องที่ไม่ได้เลือก ทั้ง Preview และ Export ของข้อมูลที่นำเข้า C ยังเริ่มที่ 120f ทดสอบบน Mac เครื่องเดียว การฟังบนอุปกรณ์ปลายทางต้องตรวจแยก
- จุดย้อนซอร์ส 2e0d3df ใช้สำเนาโปรเจกต์ก่อนเริ่มสำหรับการย้อนข้ามรุ่น ขั้นถัดไป E5.1 จัดขอบเสียงแบบ J/L และทำ Crossfade
- ผ่าน lint, build, check:sequence และ check-project-transfer รอบรวม Chrome รายงานเวลาเลือก Take ถึงงานถัดไป p50 6.9 ms และ scrub p50 6.8 / p95 8.9 ms วัดการตอบสนอง UI แยกจากเวลาถอดรหัสภาพ

## 28 ธันวาคม 2026 · Editing E5 · ตัดเสียงและมิกซ์ · ฐาน 1bd8ae1

- **E5.1** เพิ่ม Sound edit กับ Waveform ของแหล่งที่ใช้จริงใน Comp และ Cue แยกชั้น ลากขอบหรือพิมพ์เฟรม เปิดและปิด Roll adjacent audio และคืนซิงก์ได้ รองรับ Lock, Split, Undo, การย้ายข้ามแทร็ก, การซ้อน Scene และภาพนิ่งที่ใช้เสียงกล้องเดิม ทดสอบ J และ L ที่ 24, 29.97, 30, 59.94 fps ที่ 24 fps ระยะ 6 เฟรมได้ 12000 samples เสียง B และ Dialogue เริ่มที่ 132000 ภาพเริ่มที่ 144000
- **E5.2** เก็บ Crossfade ฝั่ง In ของคลิปขวา ลากปรับความกว้างได้ทั้งสองฝั่งของคลิปที่เลือก ตรวจสื่อเผื่อกับแทร็กล็อก รองรับจำนวนเฟรมคี่ ทดสอบคู่สัญญาณระดับ 0.25 เฟสเดียวกัน จุดกลาง Linear ได้ 0.25 และ Equal Power ได้ 0.3535534 คู่กลับเฟสได้ 0 ทั้งสองแบบ การแยกคลิปออกจากกันลบ Join ที่ขาดคู่
- **E5.3** จุดบน Waveform และ Details ใช้ Volume keys เดียวกัน เพิ่มด้วยดับเบิลคลิก Shift เลือกหลายจุด ลาก ใช้ลูกศร หรือลบเป็นกลุ่ม รองรับ Curve เดิม ลากแล้ว Undo หนเดียว Clip gain แยกจาก Fade, Volume และ Fader ทดสอบเสียงที่เลือกใน Audition ให้ใช้ค่า Volume ขณะลากบนคลิปที่มี J/L และคีย์อยู่แล้ว
- **E5.4** Mixer มี Fader, Pan, Mute, Solo และ routing แบบ Auto หรือระบุแผนก แสดง Peak ระหว่างเล่นบน Mac สแกน dBTP กับ LUFS-I ได้ทั้งงานและช่วง I–O แต่ละแทร็กวัดหลัง Fader ก่อน Duck ส่วน Master รวม Duck ก่อน Limiter และ Normalize ทดสอบว่า DX + FX + MX รวมตรงกับ Full Mix ก่อนมาสเตอร์ ส่วน M&E มี FX + MX และตัด Guide, Mute, Disable ตามสถานะ ทดสอบช่วงที่สั้นกว่า 400 ms ให้คงค่า Peak และเว้น LUFS-I
- **E5.5** บน Mac arm64 เทียบ stereo PCM ที่ได้จากลูปมิกซ์ Native กับ FFmpeg ก่อนมาสเตอร์ ความต่างสัมบูรณ์สูงสุดเมื่อสเกลเต็มเป็น 1 เท่ากับ 0.00001720 ใน J พร้อม Equal Power และ 0.00001359 ใน L พร้อม Linear การทดสอบ Speed/Pitch/EQ/Fade ได้ 0.00003051, Duck ได้ 0.00003195 และเสียงพูดแพนขวาสุดตามด้วย Release ได้ 0.00003592 แก้ปลายเสียง 0.6 วินาทีที่ 24 fps หายไป 800 samples และการตัดปลายของ sidechain เมื่อสตรีมสิ้นสุดไม่พร้อมกัน
- **ตรวจภาพเพิ่มจาก E2** แก้ภาพทึบสีดำทับ B1 เมื่อ V1 โปร่งใสและมี Dissolve ทำ RGBA ต่อเนื่องทั้งกลุ่ม แยกเสียงออกจากสำเนาภาพ ตรวจภาพก่อน ระหว่าง และหลังรอยต่อ ค่าเฉลี่ยความต่าง RGB สูงสุดของเฟรมในกรณีนี้จาก 51.122 เป็น 1.394 จาก 255 ใน AVFoundation กรณี Crop ร่วมกับ Dissolve ได้ 0.677 ผลการตรวจความโปร่งใสนี้ครอบคลุมคัตและ Crossfade รอยต่อเอฟเฟกต์อื่นยังใช้เส้นทางเดิม
- เปลี่ยน preview protocol เป็น 15 แยกการเปลี่ยนเสียงออกจากคีย์ภาพ ทดสอบเล่นจริงใน Mac app ด้วยสื่อจำลอง แก้ 8 ครั้งขณะเล่น รวมย้าย A1, Crossfade และ Meter เปิดภาพ 1 ครั้ง งาน Preview ภาพเพิ่ม 0 ครั้ง เวลาจากแก้ถึงเฟรมถัดไป 21–54 ms แยกจากความหน่วงอุปกรณ์เสียง
- ตรวจภาพ Native กับ Export 67 เวลาจาก 11 กรณี รวม Anchor, Rotation, Flip, Crop, Hold, Bézier, Opacity และภาพซ้อน ทุกเวลาถูกต้อง ความต่างเฉลี่ยรายเฟรมสูงสุด AVFoundation 1.95/255 ผ่านเกณฑ์เดิม คำเตือนใน WebKit ภาพลด Saturation เต็มที่ยังอยู่ที่ 8.297/255 เกินเกณฑ์เสริม 8/255 ใกล้ค่าฐาน 8.306 ใน [A5](../benchmarks/A5_BASELINE.md) คงเกณฑ์เดิมไว้
- ผ่าน `npm run lint`, `npm run build`, `npm run check:sequence` รวม Chrome 15 ชุด, `node scripts/check-project-transfer.mjs` และ `npm run check:production` พร้อมตรวจซ้ำชื่อ Take และเสียงเดิมใต้ภาพนิ่ง Chrome รอบแยกวัด scrub จากการส่ง event ถึงงานถัดไป p50 7.1 ms และ p95 7.5 ms เทียบฐาน 6.3 และ 7.4 ms วนสองรอบ รอบละ 1 วินาทีใช้ 1998 ms สลับ 5 Take ที่ 96f ได้ p50 5.2 ms ตัวเลขนี้วัดการตอบสนอง UI การถอดภาพต้องดูการเล่นจริงแยก
- ผ่าน `npm run desktop:prepare`, `node_modules/.bin/tauri build --bundles app`, `node scripts/desktop/verify-package.mjs` และ `npm run desktop:test` รวม Rust 7 ชุด ตรวจ H.264 CPU และ VideoToolbox สองระดับ, ProRes LT CPU และหยุดระหว่าง Export แล้วกู้คืน ตรวจภาพด้วย `node scripts/desktop/baseline.mjs --mix` และตรวจเสียงด้วย `node scripts/desktop/baseline.mjs --editor --preview-fullscreen --expect-native-proxy --audio-edits` ใช้ `MK_REPORT` ชี้ไปไฟล์แยกเมื่อเก็บผลแต่ละคำสั่ง
- ตรวจ ZIP 11 สื่อ 6 Sequence ในที่เก็บแยก ตรวจ checksum และนำเข้าใหม่หลังย้ายต้นทางออก เทียบโครงสร้างทุก Sequence และ Prompt ใน Draft จากนั้นทดสอบนำเข้าโดย runtime ที่แพ็กในแอป Mac ปิดแล้วเปิดซ้ำ เรนเดอร์ Preview ครบ 6 ชุด ชุดละ 240 เฟรม อ่าน Waveform และสแกน I–O ได้
- จุดย้อนซอร์สก่อน E5 คือ 1bd8ae1 ก่อน E1 คือ e903b51 ใช้สำเนาโปรเจกต์ที่ทำก่อนเปิดด้วยรุ่นใหม่เมื่อต้องย้อนเวอร์ชัน การตรวจใช้สื่อจำลองทั้งหมด ยังต้องให้ผู้ตัดต่อประเมินการแพน ฟังผ่านอุปกรณ์จริง และทดสอบ Windows แยก ไม่มีการใช้เครดิต AI หรือเปิดแก้โปรเจกต์งานจริง บิลด์นี้เป็นชุดทดสอบในเครื่อง ยังไม่อัปเวอร์ชัน ติดตั้งทับ หรือ push

## 28 ธันวาคม 2026 · ตรวจการส่งต่อ E1–E5 · ฐาน 270fa59

- เมื่อนำเข้า ZIP ที่ไม่มีการเจนใหม่ ตัวนับเดิมมีเพียงจำนวนการตั้งค่าใน Shooting และ Prompt ที่แยกเข้าคลัง จึงไม่เห็นจำนวน Take ที่เพิ่มจาก Library และ Prompt ภายใน Bundle เพิ่มยอดแยกจากข้อมูลเดิมทั้งในหน้าตรวจสอบและผลนำเข้า เปิดการนำเข้าอัตโนมัติแบบเดิมเมื่อไม่มีชื่อซ้ำหรือคำเตือน
- ตรวจไฟล์ต้นทางจาก Comp ภาพและเสียง รวม Stack ที่พักไว้และเวอร์ชันเดิม นับเฉพาะไฟล์ต้นทางที่ไม่ซ้ำ แยกหมายเลข Comp ของภาพกับเสียงที่เลือกคนละช่วง ทดสอบ ZIP ตัวอย่างใน runtime Mac อีกครั้ง แสดง 5 แหล่ง, 4 Comp, 1 Take draft, 4 Bundle prompt, 1 Bundle version แม้มี 0 งานเจน
- ผ่าน ASSET_WORKSPACE ทั้งการนำเข้าอัตโนมัติและการยืนยันเมื่อพบรายการเดิม ตรวจข้อความเตือนเมื่อไฟล์เก่ามีเฉพาะ Timeline และตรวจยอดของโปรเจกต์ที่มีทั้ง Shooting กับ Bundle ใน check-project-transfer ผ่านการเปิดซ้ำในแอปที่แพ็กแล้ว ตรวจ Preview ครบ 6 Sequence, Mixer และ Waveform ผ่าน desktop:test รวม Rust 7 ชุด
- รอบตรวจรวมก่อนหน้านี้ SESSION_UI หมดเวลาที่ 25 วินาทีและผ่านเมื่อแยกรัน หลังปรับเครื่องมือวัด รอบแยกใช้ 22.505 วินาที ให้ชุดตรวจระบุขั้นที่ค้าง เฝ้าระยะ 25 วินาทีต่อขั้นและจำกัดเวลารวม 60 วินาที คง assertion และเวลารอของแต่ละพฤติกรรมไว้
- จุดย้อนเฉพาะการแสดงยอดและการตรวจคือ 270fa59 ข้อมูลโปรเจกต์เดิมใช้ได้ ไม่เปลี่ยนรูปแบบ ZIP หรือเขียนเพิ่มลงไฟล์ต้นฉบับ

## 28 ธันวาคม 2026 · Release 2.61.0 · Editing, Fit the Gap และ Shooting

- รวมฐาน Editing E1–E5 ถึง 96021e1 กับ `codex/fit-gap-placement` ที่ c5faf7d และงาน Shooting, Voice, Prompt ในเครื่อง เก็บประวัติทั้งสองฝั่ง เลื่อนรุ่น npm และ Tauri เป็น 2.61.0 มีคำแนะนำทดลองใน [HANDOFF](HANDOFF.md)
- จุดที่ชนใน SequenceEditor คือ imports และการลากสื่อ ลากทับคลิปเปิด Replace ลากลงช่องว่าง V1 ใช้เวลาตามตำแหน่งเมาส์และปรับความเร็วให้พอดี ลากลงเลเยอร์ใช้แทร็กที่เลือก ชุดทดสอบตรวจการเปิดโปรเจกต์ใหม่ก่อนผล Fit the Gap กลับมาและตรวจการป้องกันการวางซ้ำ
- Shooting มี Draft สำหรับ Image / Board, Video Ref และ Voice, Final Video สำหรับ Video Take และ Fit Gap / Continue พร้อม Prompts และ Tracks ทดสอบการเลือกเสียงรายบรรทัดและวางผลกลับที่ภาพเดิมด้วยงานจำลอง ตรวจการประกอบคำขอภาพ 85 เส้นทางในชุดทดสอบ
- เจอข้อผิดพลาดตอนทดลอง Export ซ้ำหลังบันทึก Session ตัวทำ ZIP ไม่รู้จัก `production.before-sessions.json` ที่แอปสร้างเอง จึงเพิ่มไฟล์นี้ในรายการที่อนุญาต ตรวจการย้าย URL, รหัสโปรเจกต์ของ Take และการเอารหัส Shared Library ของเครื่องเก่าออกจากข้อมูลสำรองทั้งสองชุด คง revision ของข้อมูลสำรอง ตรวจ Import as New, ส่งกลับแบบ Replace, ZIP เก่า และการปฏิเสธไฟล์อื่นที่ไม่ทราบที่มา
- ผ่าน lint, build, check:sequence รวม Chrome 15 ชุด, check:production, check:improvements และส่วนที่เหลือใน npm test ใช้ผู้ให้บริการจำลอง แก้กรณีโปรเซสผู้ช่วยของ Chrome ถือ stderr หลังตรวจเสร็จ รัน check:sequence ซ้ำจนออกด้วยสถานะ 0
- ผ่าน desktop:test รวม Rust 7 รายการ, H.264 CPU และ VideoToolbox ทั้ง Standard กับ High, ProRes LT และการกู้คืนงานที่หยุดกลางคัน ตัวเล่น Mac ปรับเสียง 8 ครั้งโดยไม่มีงานเรนเดอร์ภาพใหม่ ตรวจภาพ 67 จุดไม่พบเวลาคลาดเคลื่อน ค่าเฉลี่ยความต่างสีสูงสุดของ Native 1.95/255 ของ WebKit 8.297/255 ยังเกินเกณฑ์เสริม 8/255
- ติดตั้ง Kai Media Studio.app รุ่น 2.61.0 บน Mac arm64 หลังสำรองตัวเดิม 2.60.0 ตรวจ ZIP ทั้งสองด้วยการแตกกลับ เทียบไฟล์ ตรวจลายเซ็น ad hoc และผ่านการเปิดแอปในพื้นที่ชั่วคราว เปิด ZIP ตัวอย่างรวม 7 Sequence ใน runtime ที่ติดตั้งแล้ว ตรวจภาพ PNG ท้าย A และต้น C ตรงกับไฟล์ที่บันทึก ทดสอบเติม B2 ลงช่องว่าง 48 เฟรมแล้วส่งออกและนำเข้าอีกครั้ง ยังมี 4 แทร็ก Shooting, 5 แหล่ง Take, 4 Comp และ 4 Prompt ใน Bundle
- จุดย้อนกลับของแอปคือ ZIP ตัวเดิม เก็บโปรเจกต์สำรองก่อนแก้ด้วยรุ่นใหม่ ไม่มีการทดลองเจนแบบเสียเครดิต การตรวจเสียงผ่านอุปกรณ์จริง การรับรองโดย Apple หรือการทดสอบ Windows ในรอบนี้

## 28 ธันวาคม 2026 · 2.61.1 · Settings และคีย์ลัด Video Editor

- ต่อจาก 61a59c8 รุ่น 2.61.0 ปรับเมนู Settings เป็นแนวตั้ง ย่อสถานะรุ่นแอปกับเซิร์ฟเวอร์ไว้ที่หัวหน้าต่าง และเก็บตำแหน่งเลื่อนแยกตามหมวด ฟอร์มรหัสผ่านแสดงเฉพาะใน General
- บน Chrome ที่ 1920 × 1200 เดิมสลับ General ไป Storage แล้วขอบบนขยับ 100 พิกเซล ตอนนี้ทั้งสี่หมวดอยู่ที่ (460, 196) ขนาด 1000 × 808 พิกเซล บน WebKit ในสำเนาแอป Mac พื้นที่ 1440 × 847 วัดกรอบได้ (220, 20) ขนาด 1000 × 807 พิกเซลเท่ากันทุกหมวด
- แถบเครดิตคงค่าก่อนหน้าระหว่างโหลดใหม่ กำหนดพื้นที่ยอดเครดิต งานที่รอ สถานะ และ Export แยกกัน ตรวจยอดและจำนวนงานจำลองบนจอ 1920 และ 1280 พิกเซลแล้วปุ่ม AI Gen ขยับ 0 พิกเซล จากเดิม 79 และ 37 พิกเซลตามลำดับ ตรวจป้ายงานตอนเจนและหลังใส่คลิปอัตโนมัติด้วย บนมือถือที่แคบกว่า 410 พิกเซล แยกปุ่มเครื่องมือไว้แถวถัดไปเพื่อให้เห็น Export
- Settings → Shortcuts และเมนู `…` ใช้ชุดคำสั่งเดียวกัน มี 36 คำสั่ง รองรับปุ่มหลักกับปุ่มสำรอง เตือนปุ่มที่ซ้ำหรือสงวนไว้ ค้นหา คืนค่า และยกเลิกร่างได้ เก็บเฉพาะส่วนต่างในโปรไฟล์เครื่อง ค่าลัดแยกจากข้อมูลโปรเจกต์และการตั้งค่าผู้ให้บริการ
- ผ่าน `npm run lint`, `npm test`, `npm run check:sequence` รวม 16 ชุดทดสอบบน Chrome และ `npm run desktop:test` รวม Rust 7 ข้อ ตรวจบิลด์สุดท้ายซ้ำด้วย SETTINGS_UI, SEQUENCE_EDITOR, SHOOTING, ชุดตรวจมือถือ, verify-package, WebKit และการเล่นภาพเต็มจอกับการแก้เสียงบน Mac ใช้ข้อมูลทดสอบ ไม่ส่งงานเจนเสียเครดิตและไม่ได้ทดสอบ Windows
- สำรองแอป 2.61.0 เป็น ZIP ก่อนติดตั้ง 2.61.1 ที่ `/Applications/Kai Media Studio.app` บน Mac arm64 ตรวจลายเซ็น ad hoc และเทียบไฟล์หลังแตก ZIP ทั้งสองรุ่นกับต้นฉบับ ผ่านการเปิดแอปที่ติดตั้งด้วย `--smoke-test` ในพื้นที่ชั่วคราว รุ่นนี้ยังไม่ได้รับการรับรองจาก Apple หน้าต่างเดิมที่เปิดอยู่ยังใช้ 2.61.0 จนกว่าจะออกจากแอปแล้วเปิดใหม่

## 28 ธันวาคม 2026 · UTC+7 · Library 2.61.2 · Newest และ Mac Delete

- ต่อจาก fdaabc6 รุ่น 2.61.1 รวมผลจาก Project และ Shared ก่อนเรียงตามเวลาที่เจนเสร็จ เปรียบเทียบเวลาข้ามเขตเวลาได้ งานเก่าใช้เวลาเริ่มบวกเวลาที่ใช้ แล้วจึงใช้เวลาเริ่มถ้าไม่มีข้อมูลอื่น รีเฟรชเมื่อเซิร์ฟเวอร์บันทึกผลสำเร็จ โดยรักษางานที่กำลังแก้ใน Shooting
- กดหัว Project Library ใน Video Editor เพื่อเปิดตัวเลือกขนาดใหญ่สำหรับไทม์ไลน์ ค้นชื่อไฟล์ แท็ก โมเดล และพรอมต์ไทยได้ ตัวเลือก Start Frame และ End Frame แยกภาพกับวิดีโอ เทียบภาพติดกันด้วยลูกศรโดยคงตำแหน่งและซูม เก็บจุดเล่นวิดีโอเมื่อเข้าสู่ตัวเลือกเฟรม
- ถังขยะใช้ `/api/projects/:projectId/assets/trash` ค่าเริ่มต้นลบจากโปรเจกต์ปัจจุบันและ Shared หลังผู้ใช้ยืนยัน เลือกเฉพาะฝั่งที่เปิดได้ ตรวจทั้งชุดก่อนเริ่มลบ ป้องกันการลบสื่อที่ใช้งานในไทม์ไลน์ Bundle หรือเป็นอินพุตของงานเจน เก็บสำเนาในโปรเจกต์อื่นไว้ ปุ่มเครื่องหมายลบใน Session Bin ยังเอาออกจาก Bin เท่านั้น
- ทดสอบกับโปรเจกต์ชั่วคราวสองตัว ลบจากทั้งสองฝั่ง ตรวจว่าไฟล์ที่ลบคืน HTTP 404 หลังเปิดใหม่ ทดสอบส่งข้อมูลเก่าทั้งงานและเฉพาะรายการที่ลบ ผลลัพธ์อื่นของงานเดียวกันและประวัติยังอยู่ ทดสอบเลือกขอบเขตเดียวและกรณีมีไฟล์ถูกใช้งานปนอยู่ในชุดด้วย
- ทำซ้ำปัญหาด้วยหน้าจอ 2.61.1 ใน WebKit บน Mac เมื่อโฟกัสช่อง Original prompt แบบอ่านอย่างเดียว ปุ่ม Delete ส่ง Backspace แล้วเกิดการย้อนกลับไป `#workspace=Studio` ใน 2.61.2 ทดสอบด้วยเหตุการณ์ AppKit ในหน้าต่างทดสอบแยกแล้ว พรอมต์ วิดีโอ และรายการที่เลือกยังอยู่ใน Video Editor ช่องค้นหาลบได้ทั้งสองทิศทาง ชุดทดสอบ Chrome ตรวจการลบคลิปจริงและ Undo ด้วย
- ผ่าน `npm run lint`, `npm test`, `npm run check:sequence` รวม 17 ชุดบน Chrome, `npm run desktop:keys`, `npm run desktop:test` รวม Rust 7 ข้อ และการตรวจแพ็กเกจ ตรวจการเล่นเต็มจอและการแก้เสียงบน Mac ด้วย สำเนาแอปที่ใช้ทดสอบผ่านการเลือก Start Frame จากภาพและ End Frame จากคลิป 320 × 180 การลบสองตำแหน่ง เปิดแอปใหม่ และเปิดสื่อจากอีกโปรเจกต์
- สำรอง 2.61.1 เป็น ZIP จาก Applications ตรวจลายเซ็น ad hoc และเทียบไฟล์หลังแตก ZIP ทั้งสองรุ่นก่อนสลับแอป ติดตั้ง 2.61.2 สำหรับ Mac arm64 ที่ `/Applications/Kai Media Studio.app` เวลา 19:10 แล้วเปิดด้วย `--smoke-test` ในพื้นที่ชั่วคราวผ่านทั้งหมด ไม่แก้ไขโปรเจกต์จริง ไม่เสียเครดิตเจน ยังไม่ได้ลองแป้นพิมพ์จริงหรือ Windows และไม่มีการรับรองโดย Apple

## 28 ธันวาคม 2026 · UTC+7 · Frame to Prompt 2.62.0 · ฐาน ef128e5

- บันทึกขนาดหน้าต่างแบบ logical pixels และสถานะขยายหน้าต่างใน `window-size.json` ของเครื่อง ข้ามหน้าต่างย่อและพรีวิวเต็มจอ จำความละเอียดที่เลือกไว้ล่าสุดใน `mediakie:ai-gen-resolution` และใช้ค่าที่โมเดลนั้นรองรับโดยไม่เขียนทับค่าที่จำไว้
- Playhead ใช้ตำแหน่งเดียวกันทั้งหัวและเส้น อ่าน scrollLeft จากแทร็ก ปุ่ม Marker และเครื่องมือใช้ไอคอน ชื่อกำกับ และคำอธิบายเมื่อชี้
- `POST /api/prompt-enhancer/frame` รับ JPEG หนึ่งภาพและคำกำกับพร้อมบริบทแบบเลือกได้ เตรียมภาพสำหรับ LLM ที่ด้านยาวสูงสุด 1280 พิกเซล แยกจาก PNG อ้างอิงที่ความละเอียดไทม์ไลน์ เก็บพรอมต์ที่ดัดแปลงลงชั้นพรอมต์ของโปรเจกต์ตามคำสั่งผู้ใช้
- AI Gen Before ใช้ภาพจาก Library หรือสร้างภาพก่อนหน้าแบบ Image to Image แล้วจึงสร้างวิดีโอเข้าหาเฟรมแรกของคลิป V1 ส่วน After ใช้เฟรมท้าย ผลทั้งหมดรอใน Library และใช้ Insert ขยับเฉพาะเวลาที่ขาดพร้อมกันทั้งภาพและเสียง ตรวจความเปลี่ยนแปลงของเฟรมต้นทางและการล็อกก่อนแก้ไทม์ไลน์

### ตรวจและติดตั้ง 28 ธันวาคม 2026 · 20:03 UTC+7 · ฐาน ef128e5

- ผ่าน `npm run lint`, `npm run build`, `npm run check:sequence`, `npm test`, `npm run desktop:test` รวม Rust 9 รายการและชุดทดสอบ UI บน Chrome 18 ชุด ตรวจการส่งออกด้วย FFmpeg และการกู้คืนหลังหยุดเรนเดอร์
- เพิ่มการตรวจ Insert Before และ After 1,152 กรณี ครบ 8 เฟรมเรต ทั้งช่องว่างบางส่วน วางได้พอดีและช่องว่างเกิน ตรวจ V1 ภาพซ้อนและตำแหน่งเสียงที่อยู่ระหว่างเฟรม คลาดเคลื่อนไม่เกินหนึ่งตัวอย่างเสียงที่ 48 kHz
- ผ่าน `npm run desktop:frames`, `npm run desktop:keys` และ `node scripts/desktop/verify-package.mjs` บน Mac M1 ยืนยันขนาด 1076 × 681 เมื่อเปิดใหม่และ AI Gen 480p กับไทม์ไลน์ 1080p ตรวจ Playhead 12 จุดใน WebKit ที่ซูมสูงสุด พรีวิวต้นทาง ผลใน Library การกด Insert เองและ Undo
- ชุดทดสอบเต็มจอเดิมรอเรนเดอร์คลิป 0.2× จนหมดเวลา ปรับให้ตรวจการเล่นสดบน Metal ที่ความเร็วนั้น และใช้ภาพซ้อนวิดีโอ 9 ชั้นทดสอบการเรนเดอร์สำรองแทน ผ่านทั้งสองเส้นทาง รวมถึงการสลับเต็มจอและการแก้เสียงข้ามแทร็ก
- ตรวจ PNG อ้างอิงที่ขนาดไทม์ไลน์ทั้งสองด้านในสำเนาแอป 2.62.0 โดยจำลอง LLM การอัปโหลดและงานเจน 3 งาน ไม่มีการส่งสื่อไปบริการจริงหรือใช้เครดิต ความเหมือนของตัวละครและการเคลื่อนกล้องหลังเจนยังต้องประเมินจากช็อตจริง
- สำรองแอป 2.61.2 เดิมเป็น ZIP แยกจาก ZIP รุ่น 2.62.0 ตรวจการแตกไฟล์เทียบต้นฉบับทั้งคู่และทำ SHA-256 ติดตั้ง 2.62.0 ที่ `/Applications/Kai Media Studio.app` แบบสลับไฟล์ ตรวจลายเซ็น ad hoc แบบ strict สำหรับ arm64 และเปิดแอปที่ติดตั้งด้วยโปรไฟล์ทดสอบชั่วคราวสำเร็จ

## 28 ธันวาคม 2026 · UTC+7 · Sound Studio 2.63.0 · ฐาน 2ed0150

- บันทึก [งานเสียงตามช่วง Timeline](../SHOOTING_BUNDLE_SPEC.md#sound-studio) ต่อจากสเปก Shooting เดิม เลือกใช้แอปเป็นเจ้าของเวลาและการตัดสินใจวางเสียง เปิด Sound Studio ได้ใน Shooting และ Editing โดยคง Timeline เดียวกัน [คู่มือทดลอง](SOUND_MODELS.md)
- รองรับรายการคิวจาก OpenAI Video understanding, ภาพตัวอย่างผ่าน Kie และงาน Codex แบบโฟลเดอร์หรือ ZIP ส่งภาพ V1 เฉพาะช่วงได้สูงสุด 60 วินาที เสียงกล้องเริ่มปิด การแก้คิวและส่งข้อความที่ตรวจแล้วไปขอ WAV รวม/แยกจาก Codex ใช้โฟลเดอร์ใหม่ตามฉบับ ไม่มีการส่งข้อความในบัญชีอัตโนมัติ เช็กว่าตัวแอป ChatGPT ในเครื่องประกาศรับลิงก์ `codex://` แล้ว
- รับ `cues.json` ผ่านหน้าจอหรือ CLI โดยตรวจ job ID, ช่วงเวลาและข้อมูลภาพ ตรวจว่ารุ่นเดิมของคิวไม่ทับการแก้ในเครื่องเมื่ออ่าน WAV เพิ่ม บันทึกสถานะนอกโปรเจกต์สำหรับกู้คำตอบจากการวิเคราะห์ที่มีค่าใช้จ่าย ตรวจการปฏิเสธเมื่อไม่ยืนยัน งบไม่รองรับ ต้นทางเปลี่ยน หรือส่งรหัสเดิมซ้ำ
- แยกเสียงเพื่อซ่อมคำกับเปลี่ยนเสียง ใช้ Voice profile เลือกเสียงบทพูดข้ามช็อต และเลือกแนบไฟล์เสียงที่ได้รับอนุญาตของผู้พูดคนแรกกับ Seed Video to Audio ได้ทีละไฟล์ คำนวณราคาจากความยาววิดีโอ เก็บคีย์ OpenAI และ ElevenLabs ใน Settings สำหรับเครื่องต้นทาง แสดงเฉพาะสถานะเมื่ออ่านการตั้งค่ากลับ
- FFmpeg ตรวจ MP4 48 เฟรมที่ 24 fps ข้ามรอยตัดจริง รวมเฟรมสุดท้ายของ Take ตรวจไฟล์ที่ไม่มีเสียงและแบบแนบเฉพาะเสียงกล้อง การดึง WAV ระหว่างเฟรมตรงระดับ sample ที่ 48 kHz การปรับเวลาเสียงทดสอบจาก 1 เป็น 0.75 วินาทีคงความถี่ ทดสอบ Preview และ Export ว่าเสียงกล้องเดิมยังอยู่ก่อนและหลังช่วงแก้และหายไปกลางช่วง สร้าง Voice guide ด้วย Kanya บน Mac ในเครื่องจริง
- `npm run desktop:sound` ใช้สำเนาแอปทดสอบ WebKit กับเซิร์ฟเวอร์และ FFmpeg ในแพ็กเกจ ตรวจ ZIP, นำเข้าคิวภาษาไทย, ฟังเทียบ A/B, ปรับ WAV 1.5 วินาทีให้พอดีช่วง 1 วินาที, Undo/Redo และเปิดซ้ำใน Shooting การส่ง Seed จำลองผ่านหน้าแอปยืนยันว่าได้ WAV อ้างอิง 3 วินาทีตรงทุกไบต์ วิดีโอตามช่วง 5 วินาที และไม่มีโน้ตส่วนตัวของ Voice profile ในคำขอ
- ผ่าน `npm run lint`, `npm run build`, `npm test`, `npm run check:sequence`, `npm run desktop:test` รวม Rust 9 รายการ, `npm run desktop:sound` และ `node scripts/desktop/verify-package.mjs` ตรวจ Chrome 19 ชุด ทดสอบผู้ให้บริการโดยจำลองการรับส่งเท่านั้น
- แพ็ก Mac Apple Silicon ด้วยลายเซ็น ad hoc ไฟล์ `Kai-Media-Studio-2.63.0-macOS-arm64.zip` SHA-256 `d1e1b6387cda4acc2c4307f6cfa5c99ef0506417fc63dc01e4c01880041b4daf` ตรวจลายเซ็นและเทียบไฟล์หลังแตก ZIP แล้วเปิดในพื้นที่ทดสอบผ่าน แอปไม่ได้ผ่านการรับรองโดย Apple ยังไม่ได้ติดตั้งทับแอปเดิมหรือเผยแพร่
- ยังไม่ได้ใช้บัญชี Codex สั่งงานจริง เรียกเก็บเครดิต ส่งสื่อของผู้ใช้ หรือทดสอบบน Windows การรับรองเวลาอ่านภาพ ความเป็นธรรมชาติและความสม่ำเสมอของเสียงคนจริง การตรงรูปปากภาษาไทย และราคาเรียกเก็บจริงให้ตรวจด้วยโปรเจกต์ทดลองที่ได้รับอนุญาตแยกต่างหาก

## 28 ธันวาคม 2026 · UTC+7 · Shooting 2.64.0 · ฐาน 2ed0150

- เพิ่ม [ข้อกำหนด Reference Bundle และ Start + End](../SHOOTING_BUNDLE_SPEC.md#reference-bundles) ลงในสเปกเดิมก่อนเริ่มพัฒนา กลุ่มอยู่ที่ช่วงของ Reference Track จึงสร้างหลายช็อตบนแทร็กเดียวกันและคงไกด์กลางตลอดฉากได้ การเลือก **Use for shot** จำกัดชุดส่ง Video Take และข้อมูลที่ตรึงไว้กับ Take ให้ตรงกับกลุ่มและไกด์กลาง
- กด Shift หรือ ⌘/Ctrl แล้วคลิกเพื่อเพิ่มหรือลดสมาชิกที่เลือก กวาดกรอบ เลือกด้วย In/Out หรือใช้หัวแทร็กได้ ลากกลุ่มหรือสมาชิกด้วยระยะเท่ากัน พับและทำสำเนาเป็นก้อนอิสระ ย้อนการลบและการรวมกลุ่มได้ทั้งในงานปัจจุบันและเมื่อเปิดแก้จาก Take
- แยก **Final Video → Start + End** ออกจากการปรับความยาวตาม Gap รองรับ Library, From refs และ Capture การสั่ง Use for shot เปลี่ยนคู่ภาพและปัก Anchor ตามช็อตระหว่างเปิดแผง ทดสอบว่าคำขอหลังการแปลงข้อมูลยังมีภาพครบทั้งสองด้านใน 22 รายการของแค็ตตาล็อกภายใน จำนวนนี้เป็นผลทดสอบการจัดพารามิเตอร์ ไม่ได้รับรองบริการจริง
- ทดสอบ WebKit และ FFmpeg ในสำเนาแอป Mac ด้วยข้อมูลชั่วคราว สร้างสองช็อต ปิดและเปิดโปรเจกต์ใหม่ ตรวจภาพ PNG ที่ 0.25 และ 1.5 วินาที ส่งคำขอจำลองความยาว 4 วินาที ได้สื่อจำลอง 2 วินาที วางตรงความยาวจริงที่ 0.25 วินาทีบน V3 โดย V1 ยังคงเดิม ตรวจการลบแทร็กเปล่า แทร็กมีเนื้อหา กลุ่มที่พับ และ Undo
- ไฟล์ `Shooting-River-2.64.0.kaiproject.zip` SHA-256 `6ea71df391953e3594352c3ff99b9b441b3a8b959eafded90d018b575f998df1` เป็นโปรเจกต์ตัวอย่างแนบแยกจาก Git ใช้ภาพวาดทดสอบ 3 ภาพ รวม 5 แทร็กและ 2 กลุ่ม นำเข้าแบบสร้างใหม่ ตรวจข้อมูล Timeline และเทียบไฟล์สื่อแล้ว ลองลากช็อตที่สอง Undo และสลับคู่ภาพที่ 0 กับ 5 วินาทีใน Chrome สำเร็จ
- ผ่าน `npm run lint`, `npm test`, `npm run check:sequence` และ `npm run desktop:test` รวมหน้าจอ Chrome 20 ชุดและ Rust 9 รายการ ตรวจการสร้างและเปิด ZIP โปรเจกต์ด้วย `node scripts/check-project-transfer.mjs` แยกจำนวน Reference Bundle และ Shot Bundle แล้ว ตรวจซ้ำกรณีผลลัพธ์สั้นกว่าเวลาครึ่งเฟรมให้เก็บไว้ตรวจโดยไม่วางคลิป
- ผ่าน `npm run desktop:references`, `npm run desktop:frames`, `npm run desktop:sound` และ `node scripts/desktop/verify-package.mjs` การทดสอบ `npm run desktop:keys` รอบแรกหมดเวลาขณะรอ WebKit ในหน้าต่างทดสอบที่ซ่อนอยู่ เมื่อเปิดการทำงานขณะหน้าต่างทดสอบไม่มีโฟกัส ก็ตรวจการลบแทร็กและ Undo ด้วยปุ่ม Delete และ Forward Delete ของ AppKit ผ่าน โดยการพิมพ์ลบในช่องค้นหายังทำงานตามปกติ
- แพ็ก Mac Apple Silicon ไฟล์ `Kai-Media-Studio-2.64.0-macOS-arm64.zip` SHA-256 `9c6d58aebed22d78a791e9ec0f71d594ee26cafd773f02ca58c136d857d9ee87` เทียบไฟล์หลังแตก ZIP ตรวจลายเซ็นแบบ ad hoc และเปิดโหมดทดสอบผ่าน แอปยังไม่ผ่านการรับรองจาก Apple และไม่ได้ติดตั้งทับรุ่นเดิม ไม่มีการเผยแพร่หรือใช้เครดิต ยังไม่ได้ทดสอบกับงานจริงของผู้ใช้ ผู้ให้บริการวิดีโอจริง หรือ Windows

## 2026-12-29 08:02 +07 · P6 / VP-D · Codex · ต้นแบบแยกจากแอป

ฐาน `6ed4192` · เพิ่ม [ข้อเสนอผู้ช่วยลอยและการเชื่อม Codex](AGENT_WORKSPACE.md) ใน VP-D ตรวจ `npm run check:agent`, `node --import tsx scripts/check-timeline-agent.ts` และ `npm run lint` ผ่าน ทดสอบ Codex CLI จริงผ่าน App Server และ MCP กับคิวจำลองใน Chrome รวมถึงการเปลี่ยนคิวก่อนตอบ การยืนยันที่หน้าจอ และอ่านผลหลัง Undo ใช้โปรไฟล์ทดสอบชั่วคราว ไม่ได้เรียกโมเดลหรือไมค์จริง ยังไม่เปิดให้เข้าถึงโปรเจกต์ในแอป

## 2026-12-29 08:59 +07 · Workshop / VP-D · Codex · ต้นแบบแยกจากแอป

ฐานทดสอบการนำเข้า `4143456` · เชื่อม [ข้อเสนอ Workshop, Story และ Previs ระยะ W1–W5](WORKSHOP_PREVIS.md) ใน PRD และสเปก Agent ลองฉาก “รอบสุดท้าย” ด้วยเรขาคณิตบางส่วนของ Google GNM Body v4 และ Three.js ผ่าน Chrome สี่ขนาดหน้าจอ ไฟล์ต้นแบบ บอร์ดภาพนิ่ง และ Animatic ที่แก้เองผ่านการนำเข้า ตรวจสื่อ และส่งออกซ้ำด้วยเซิร์ฟเวอร์ทดสอบ ตรวจกับ FFmpeg ทั้ง 240 และ 288 เฟรม รวมเทียบภาพไกด์หัวท้ายทุกช็อต ผ่าน `npm run lint` และ `node --import tsx scripts/check-package.ts` ชุดทดลองและซอร์สอยู่ใน `build/MediaKie-Workshop-Pilot.zip` ส่งแยกจาก Git ยังไม่ได้ประกอบเข้ากับแอป ใช้ iPad จริง หรือต่อโมเดลสร้างภาพและผู้ช่วยออนไลน์

## 2026-12-29 09:41 +07 · W4 / Camera Lab · Codex · ต้นแบบแยกจากแอป

เพิ่ม [แนวทางซ้อมกล้องด้วยรูปทรงพื้นฐาน](WORKSHOP_PREVIS.md) ใช้ Three.js จัดฉากและตัวเชื่อมข้อมูลกับ C++ Motion Guide รุ่น `59217c6` (MIT) บน Mac ทดสอบ Chrome สี่ขนาดหน้าจอ การจัดกลุ่ม การคืนไฟล์ฉากรถเข็น 9 ชิ้นและ GLB การยกเลิกและส่งออกช็อตเดียว เปรียบเทียบตำแหน่งกล้อง 1,944 ตัวอย่าง และเทียบหมวดวัตถุของเว็บกับ Metal ที่เก้าเฟรมรวมสองฝั่งรอยตัด ตรวจวิดีโอ 216 เฟรมต่อฉากและภาพต้นท้ายช็อต การนำเข้าใหม่และส่งออกซ้ำด้วยเซิร์ฟเวอร์ทดสอบผ่านทั้งสี่โปรเจกต์ รวมบอร์ดและคลิปจากเว็บ

ชุดทดลอง `build/MediaKie-Camera-Lab.zip` SHA-256 `2ebb355492d2aeb702033d6371183547ce2d4aacec05d9a026a6063090472ffe` ส่งแยกจาก Git ตรวจข้อมูลสื่อในโปรเจกต์ทั้งสองชุดแล้ว สร้างตัวเรนเดอร์ CPU จาก ZIP และเรนเดอร์ช็อต B จากเฟรมฉาก 72 จำนวน 60 เฟรมได้ไฟล์ตรงกับการทดสอบต้นฉบับทุกไบต์ ผ่าน `npm run lint` และ `node --import tsx scripts/check-package.ts` ยังไม่ได้ผนวกเข้าแอปที่ติดตั้ง ทดลองบน Windows หรือเชื่อมผู้ให้บริการแบบเสียเครดิต

## 29 ธันวาคม 2026 · Workshop → Camera Lab ใน 2.67.0 · ฐาน 4143456

- รวม [Camera Lab](WORKSHOP_PREVIS.md#camera-lab-in-app) เข้ากับแถบข้าง Studio และเมนูมือถือ เก็บหลายฉากในโปรเจกต์ ใช้ทรงพื้นฐานกับหุ่นเทียบขนาดได้ทันที เพิ่มและจัดลำดับช็อต เลือกวัตถุที่ต้องการตาม คีย์กล้องเริ่มและจบ เลนส์ โฟกัส แสง และเนื้อหาของฉาก
- สร้างไทม์ไลน์อิสระพร้อมคลิป V1, Script, Beat และไกด์ 6 แทร็กที่รวมเป็นหนึ่ง Bundle ต่อช็อต ตรวจ revision และภาพก่อนเขียน Library รักษาไทม์ไลน์เก่าทุกครั้งที่ส่ง ดูวิดีโอไกด์ในโหมด Animatic ตามหัวอ่านได้ทั้งเล่นและเลื่อนเฟรม
- ผ่าน npm test, npm run lint, npm run check:sequence และ npm run check:workshop ตรวจ 19 ช็อตที่ 8 เฟรมเรต การส่ง 4 ช็อตไปทั้งสองหน้า เลนส์และการเรียงหลังเปิดใหม่ การยกเลิกและการชนกับการแก้ไขอื่น นำเข้า GLB และฉากจากต้นแบบ ย้ายสำเนาโปรเจกต์แล้วตรวจว่าสื่อ GLB ตรงทีละไบต์ ทดสอบจอ Chrome 320–1380 px
- ทดสอบส่งออกไทม์ไลน์ที่นำเข้ากลับมาเป็นแนวตั้ง 29.97 fps อ่านพิกเซลครบ 18 เฟรม เจอภาพเริ่มที่ 0, 3, 7, 12 พอดี ทดสอบตัวอย่างรถเข็นจากหน้า Workshop พร้อมภาพ Blockout และ Look ชุดละ 216 เฟรม 1280×720 24 fps ไฟล์ตัวอย่างใน build/Workshop-2.67.0 มี Trolley.kaiproject.zip และ Trolley.previs.json ตัวโปรเจกต์นำเข้าเป็นสำเนาใหม่แล้วมีสามคลิปและหกภาพครบ
- บน macOS arm64 ทดสอบผ่าน npm run desktop:workshop และ node scripts/desktop/verify-package.mjs บนสำเนาแยกสองรอบ เปิดผ่าน Sidebar และ Studio ทดสอบเลนส์ 35 → 50 → 85 มม. รวม 38 เฟรม ผ่านการปิดเปิดแอปใหม่ พบว่า WebKit พักการวาดเมื่อหน้าต่างถูกบัง จึงใช้ตัวจับเวลาเสริมใน Shooting เฉพาะตอนเล่นไกด์ที่หน้าต่างถูกซ่อน ตรวจซ้ำได้ทั้งสองปลายทาง และจำลองช่วงซ่อนแล้วคืนหน้าต่างใน Chrome
- สำเนา Mac เซ็นในเครื่อง ตรวจ ZIP หลังแตกไฟล์ด้วย codesign และเทียบกับบิลด์ต้นทางแล้ว SHA-256 ของ Kai-Media-Studio-2.67.0-macOS-arm64.zip คือ `cdd7464bf0fb79f70c4167ea0f12f59911f38c25b782ca8080e00bd081ff7c21` ยังไม่ได้ notarize หรือทดสอบ Windows กับ iPad จริง ไม่มีการใช้บริการเจนภายนอก

### 2026-12-29 · Asia/Bangkok · ฐาน 4143456 · Camera Lab และภาษาหน้าจอ

- Codex ทำต่อจากชุด Workshop 2.67.0 ใน working tree เดิม ขอบเขตคือกล้อง เส้นเวลาคีย์เฟรมและการส่ง Animatic, คำบนหน้าจอและตัวเลือกภาษาใน Settings, ชุดตรวจและคู่มือ
- พบกฎ CSS ของการ์ดครอบ overflow ของแผงขวา ทดลองหมุนล้อที่ 1280×666 ก่อนแก้ scrollTop อยู่ที่ 0 หลังแก้เลื่อนถึง 629 px และเห็นช่องสุดท้ายได้
- เก็บหัวท้ายของช็อตเดิม เพิ่มคีย์ระหว่างช็อตโดยใช้เฟรมของช็อตนั้น ให้ภาพจากจอ ภาพส่งออก และข้อมูลสัมพัทธ์ต่อช็อตใช้การคำนวณเดียวกัน เปลี่ยนภาษาเฉพาะหน้าจอโดยคงข้อความและชื่อที่ผู้ใช้ใส่ในงาน

#### ผลรอบ 2.68.0 · 29 ธันวาคม 2026

- ไม้บรรทัดแสดงเฟรมและคีย์ของช็อตปัจจุบันใต้แถบเล่นทั้งฉาก ใช้ K หรือแก้กล้องเพื่อเพิ่มคีย์ ลากเปลี่ยนเวลาและกด Option/Alt กับลูกศรเพื่อขยับทีละเฟรม เลือกคีย์ติดกันตามระยะถึงจุดที่คลิก ป้องกันการลากทับและการย่อช็อตจนคีย์หาย
- กำกับ Pan, Tilt, Roll ผ่านภาพและตัวเลข เพิ่ม Truck และ Pedestal ใช้ท่ากล้อง 21 แบบ จังหวะ 6 แบบ และกราฟปรับค่าได้ 10 ช่อง ใช้การคำนวณเดียวกันที่มอนิเตอร์ ตอนเรนเดอร์ และตอนบันทึกข้อมูลกล้องรายเฟรม ไฟล์ฉากเขียนรุ่น 3 อ่านรุ่น 1 และ 2 ได้ ชุดอ้างอิงใน Shooting สรุปคีย์ย่อยสูงสุด 36 จุดต่อช็อต ข้อมูลเต็มอยู่ที่ฉากและไฟล์กล้อง
- ทดสอบการเลื่อนจริงทั้งแท็บ Camera, Objects และ Plan ขนาด 1380×874 และ 1024×664 เห็นตัวเลือกสุดท้ายโดยมอนิเตอร์ไม่เลื่อนตาม ที่ 1024×640 เปิดกราฟแล้วย่อแถวช็อตจากสองบรรทัดเป็นแถวเดียว ได้ความสูงพรีวิว 173 พิกเซล เทียบกับ 99 พิกเซลในการทดลองแรก ลองหน้าจอแคบ 320 และ 390 พิกเซลโดยเลื่อน Workshop ทั้งหน้า
- Settings แสดงภาษาไทยและอังกฤษ บันทึกต่ออุปกรณ์ ยกเลิกกลับภาษาเดิมได้ ตรวจคำแปล 4,477 รายการและจุดเรียกข้อความคงที่ 4,146 จุดด้วย `npm run check:language` ตรวจซ้ำผ่าน Chrome 32 หน้าและสถานะรวมเมนูย่อยของ Shooting ชื่อที่ตรงกับคำแปล เช่น “Save” และข้อความ “Hello {0} · ไม่เปลี่ยน” ยังคงเหมือนเดิม ไม่มีการเขียนการตั้งค่าผู้ให้บริการจากการเปลี่ยนภาษาอย่างเดียว ชื่อเฉพาะ คีย์ลัด หน่วย ข้อความโปรเจกต์และข้อมูลที่มาจากภายนอกยังคงเป็นต้นฉบับได้
- ตัวอย่าง **Camera moves** ที่ 24 fps มีคีย์ F0, F36, F72, F119 ตรวจตำแหน่งหัวนักแสดงและพร็อพทุกเฟรมด้วยกล้อง Three.js ที่เฟรมเรตโครงการทั้ง 8 แบบ แก้ขอบภาพทางซ้ายช่วง F72 แล้ว ตรวจ MP4 แบบ Look, ไกด์จาก ZIP และผลส่งออกไทม์ไลน์ ได้ภาพต่างกันครบ 120 เฟรมต่อไฟล์ ขนาด 1280×720 ยาว 5 วินาที ความต่างค่าแสงเฉลี่ยระหว่างไกด์กับผลส่งออกที่ย่อเป็น 160×90 เท่ากับ 0.108 ระดับจาก 255 ไฟล์กล้องและโปรเจกต์ที่นำกลับมาคำนวณค่ากล้องตรงกันครบ 120 เฟรม
- ผ่าน `npm run lint`, `npm run check:workshop`, `npm run check:sequence`, `npm test` และ `git diff --check` การตรวจ Workshop ใช้ไฟล์ต้นแบบรุ่น 1 เพิ่มจากชุดปกติ ตรวจ GLB ยกเลิกการส่ง ตรวจชนกับการบันทึกใหม่ นำเข้าโปรเจกต์สำรอง ส่งออกแนวตั้งที่ 29.97 fps เล่นข้ามรอยตัดใน Shooting และ Editing และตรวจการลากกราฟกับ Undo รวมกรณีคีย์ F36 และ F37 ติดกัน
- บิลด์ macOS arm64 แยกที่ `build/Workshop-2.68.0/` ตรวจ `npm run desktop:workshop` ในสำเนาชั่วคราว เปิด 2 ครั้งด้วย WebKit จริง ส่ง 3 ช็อต 38 เฟรม ลองแก้กราฟและ Undo ตรวจ Pan และ Tilt เมื่อเปิดใหม่ เปลี่ยน EN → TH → EN และเล่นข้ามช็อตทั้งสองปลายทาง ตรวจ `node scripts/desktop/verify-package.mjs` ผ่านการเปิดซ้ำที่ 1076×681 และรับข้อมูลทดสอบในพาธ Unicode
- ZIP รวมแอป คู่มือไทย วิดีโอสอน ภาพหน้าจอ และไฟล์ตัวอย่าง แตกกลับมาเทียบทุกไฟล์กับต้นทาง ตรวจเวอร์ชัน 2.68.0 และลายเซ็นในเครื่องแบบ ad hoc ด้วย `codesign --verify --deep --strict` ผ่าน SHA-256 ของ `Kai-Media-Studio-2.68.0-macOS-arm64.zip` คือ `de3dd8d88546b48a7cfc7306508ebafe2d6e8820604ccb5c72a05466b037215b` ยังไม่ผ่าน Apple notarization ไม่มีการเปลี่ยนแอปใน Applications ไม่มีการเรียกโมเดลแบบเสียเงิน ยังไม่ได้ลองบน iPad หรือ Windows จริง
- เพิ่มการทดสอบข้ามหน้าจอใน `scripts/check-workshop-ui.mjs` จาก Workshop ภาษาไทยเข้า ถ่ายทำ → วิดีโอจริง → หัว + ท้าย ตรวจปุ่มเลือกเฟรมแรกและเก็บเฟรมท้าย เลือกแทร็ก V2 แล้วเปลี่ยนกลับเป็นอังกฤษ ตรวจว่า Start + End ยังอยู่ที่ V2 และสลับไป Fit Gap ได้ ผ่านบน Chrome
- บันทึกการใช้ Camera Lab บน Chrome ด้วยโปรเจกต์ตัวอย่างเป็น `Camera-Lab-Keyframes-TH.mp4` พร้อมคำแนะนำไทยใต้ภาพและจุดแบ่ง 8 ตอน กด K ที่ F54 ขยับ Pan และ Tilt ลากคีย์ไป F60 ปรับ Pan โดยคงเฟรมเดิม เลื่อนดูครบ 120 เฟรมและเปิดหน้าต่างส่งไปทำ Animatic ตรวจอ่านวิดีโอ 932 เฟรมที่ 24 fps ครบและตรวจข้อมูลบทหลังแตก ZIP

## 29 ธันวาคม 2026 · 2.68.1 · Workshop และภาษาหน้าจอ · ฐาน 4143456

- รวม Camera Lab จาก 2.67.0 คีย์เฟรมและภาษาจาก 2.68.0 ปรับเวอร์ชัน npm, Cargo, lockfile และเอกสารรุ่น ตรวจทั้ง CFBundleShortVersionString และ CFBundleVersion ของแอป Mac เทียบกับ package.json และตรวจเลขรุ่นหน้า Settings กับเซิร์ฟเวอร์ในเครื่อง
- เคยพบภาษาไทยหายไปหนึ่งครั้งเมื่อเปิด WebKit รอบสอง ทดสอบแยกอีกหกรอบแล้วไม่พบอาการเดิม จึงเพิ่มการบันทึกภาษากับค่าหน้าต่างของเครื่องในไฟล์ `interface-language.txt` แยกจากโปรเจกต์ อ่านก่อนวาดหน้าแรกและรอให้เขียนสำเร็จก่อนปิด Settings เว็บยังใช้ localStorage เดิม
- หลังแก้ ทดสอบการเปิดแอปใหม่สามกรณี เมื่อไม่มีค่าใน WebKit มีค่าภาษาอังกฤษค้างอยู่ และมีค่าภาษาไทยถูกต้อง แอปกลับมาใช้ภาษาไทยครบทุกกรณี ตรวจสองรอบด้วย `npm run desktop:workshop` โดยอนุญาตการเรียกคำสั่ง Tauri ผ่าน `ipc://localhost` ภายในเท่านั้น ทดสอบลบค่าจาก WebKit ระหว่างรอบ ส่ง 3 ช็อต 38 เฟรมไป Shooting แล้วเปิดใหม่ส่ง Editing ได้ 18 ไฟล์ สลับไทยกลับอังกฤษและเล่นข้ามช็อตได้
- ผ่าน `npm test` รวม 21 กรณีใน Chrome, `npm run lint`, `npm run check:language`, `npm run check:workshop`, `cargo test --locked` 11 กรณี และ `node scripts/desktop/verify-package.mjs` ใช้ซอร์สจาก Git index กับแพ็กเกจจาก `npm ci` บิลด์ซ้ำได้ไฟล์หน้าเว็บตรงกับชุดติดตั้ง
- สำรองแอปเดิม 2.66.0 ก่อนติดตั้ง 2.68.1 ทดสอบแตก ZIP ตรวจลายเซ็น ad hoc เทียบเนื้อหาและเปิดแอปจาก Applications ด้วยข้อมูลชั่วคราว รุ่น macOS arm64 ยังไม่ได้ notarize ไม่ได้ทดสอบบน Windows หรือ iPad จริง และไม่ได้เรียกโมเดลแบบเสียเงิน
- ชุดส่งมอบในเครื่อง `build/Workshop-2.68.1/Kai-Media-Studio-2.68.1-macOS-arm64.zip` รวมตัวแอป ฉากและไทม์ไลน์ตัวอย่าง คู่มือและคลิปสอนภาษาไทย SHA-256 `a3115fb53fe7c35e815132f872073554045215e6b43413c144d3a687fdc56af7`

## V3 · Workshop และการอนุมัติแบบ · 29 ธันวาคม 2026 เวลา 14.14 น. ICT

Codex · ฐาน `a0c2fef` (2.68.1) · เอกสารใน `docs/virtual-production` และสื่อทดลองแยกจากตัวแอป

- เพิ่ม [ร่าง 3.0](v3/PRD.md) กับ [แผนลงมือ](v3/IMPLEMENTATION.md) แยกแหล่งอ้างอิง รุ่นที่อนุมัติตามหน้าที่ การเลือกใช้ต่อช็อต การอนุมัติไกด์ และการส่งงานที่มีค่าใช้จ่าย
- [ฉากโรงหนัง](v3/mali-cinema.previs.json) ผ่านตัวอ่าน บันทึกค่ากล้องและเปิดกลับด้วยโค้ด 2.68.1 ตรวจตำแหน่งตัวแบบและโปสเตอร์ทุกเฟรม ตรวจการสร้าง 3 คลิปและ 3 Reference Bundle ในหน่วยความจำโดยใช้รายการสื่อจำลอง ไกด์นี้ไม่มีเสียง
- เรนเดอร์จาก Three.js ของ Camera Lab ด้วย Chrome แบบแยกโปรไฟล์ ตรวจภาพช็อต A, B, C และแก้มุมเพื่อให้เห็นชื่อโรงหนังตอนเปิด และไม่เห็นลายโปสเตอร์ใน B ตรวจไฟล์ H.264 ด้วย FFprobe ที่ 1280 × 720, 24 fps, 240 เฟรม, 10 วินาที ไฟล์ในเครื่อง `build/MediaKie-3.0-PRD/Mali-Cinema-Animatic.mp4` แยกจากไฟล์ฉากใน Git
- ต้นแบบในบทสนทนาใช้ตัวเลือกผู้ช่วยจำลองกับภาพจากฉากข้างต้น ตรวจการเลือกแหล่ง สลับผู้ช่วย วาดและ Undo เทียบสองรุ่น อนุมัติ เลือกใช้เฉพาะ C และดูไกด์ตามตำแหน่งกล้อง ผ่าน Chrome ด้วยขนาดหน้าต่าง 320, 390, 736 และ 1024 พิกเซล เก็บภาพตัวอย่างใน PRD
- ผ่าน `npm run lint`, `npm run check:camera`, `git diff --check` และตรวจลิงก์ในร่าง ยังไม่ได้ติดตั้งฟีเจอร์ลงแอป เชื่อม CLI จริง ทดสอบ iPad/ไมค์ เรียกโมเดลภายนอก หรือแก้โปรเจกต์ของผู้ใช้

## V3 · รอบ 01 ร่างและอนุมัติ · 29 ธันวาคม 2026 เวลา 15.18 น. ICT

Codex · ฐาน `a0c2fef` (2.68.1) · [วิธีลองและภาพจากแอป](v3/PHASE-01.md) · [เกณฑ์ตรวจรับ](v3/IMPLEMENTATION.md#slices)

- ใน Workshop เลือก **ร่างและสเก็ตช์** หรือเริ่มจากภาพใน Library ได้ วาดเส้น เก็บบันทึก เลือกแหล่งอ้างอิง ลอง A/B ด้วยผู้ช่วยจำลองในเครื่อง และอนุมัติทั้งภาพหรือเฉพาะกรอบ การอนุมัติบันทึก PNG พร้อมรุ่นต้นทางในครั้งเดียว ผูกกับช็อตได้หลายช็อตโดยเริ่มปิดการส่งภาพทุกช็อต เปิดส่งแยกกันได้ ตัวเลือกนี้คงลำดับภาพอ้างอิงเดิม
- `npm run check:workshop` ผ่านทั้งโมเดลข้อมูล เซิร์ฟเวอร์ และเบราว์เซอร์ รวมการอ่านพิกเซลของรูปที่อนุมัติ ยกเลิกการเลือกทั้งหมด แผงเลื่อนแยกกัน คีย์ลัดและ Undo หลังเปิดใหม่ ตรวจกรณีสองหน้าต่างเขียนชนกัน การลบรูปที่ยังใช้อยู่ และส่งออกแล้วนำเข้าอีกโปรเจกต์ เก็บฟอนต์ในแอปพร้อมสัญญาอนุญาต ตรวจจากหน้าโหลดครั้งแรกและโหลดใหม่ว่าการลองกระดานไม่มีคำขอ HTTP ออกนอกเครื่อง
- `npm run desktop:workshop` ผ่านใน WebKit บน Mac arm64 ด้วยข้อมูลชั่วคราว ปิดเปิดใหม่ได้ 4 รุ่นและ 2 ลิงก์ สลับภาษาอังกฤษ → ไทย → อังกฤษ และส่งฉาก Camera Lab 3 ช็อต รวม 38 เฟรมไป Shooting และ Editing ผ่าน `node scripts/desktop/verify-package.mjs` กับการตรวจลายเซ็นในเครื่อง
- บิลด์แยกที่ `build/MediaKie-3.0-Phase01/Kai Media Studio.app` และ `Workshop-Cinema-Poster.kaiproject.zip` ในโฟลเดอร์เดียวกัน ทดสอบนำเข้า ZIP ด้วยเซิร์ฟเวอร์ที่แพ็กในแอปแล้ว เปิดภาพได้ครบ 3 รูป โปสเตอร์รุ่น 3 B มีกรอบ 960 × 670 พิกเซล เชื่อม Shot 1 และ Shot 2 โดยทั้งคู่ตั้งส่งภาพไว้ที่ OFF
- ผ่าน `npm run lint`, `check:language`, `check:project-format`, `check:production`, `check:media`, `check:h3-ir` และ `check:providers` ใช้แบบจำลองและไฟล์ทดสอบ แยก `build/` ที่เก็บแอปออกจากรายการตรวจซอร์สของ TypeScript ตรวจ Settings ซ้ำ 3 รอบและหน้าจอเล็กด้วยฟอนต์เดียวกับแอป
- เลขรุ่นยังเป็น 2.68.1 ใช้ลายเซ็น ad hoc สำหรับทดสอบในเครื่อง ไม่ได้ติดตั้งทับแอปหรือเปิดโปรเจกต์จริง ยังรอผู้กำกับลองบนเครื่อง ยังไม่ได้ทดสอบ Windows, iPad, ไมค์ หรือเรียกบริการที่คิดค่าใช้จ่าย ตัวเชื่อมผู้ช่วยจริงอยู่รอบ 02 และบันทึก [การลากคนและของจากคลังพรีเซ็ต](v3/PRD.md#camera) ไว้รอบ 04

## V3 · รอบ 01 ตรวจการส่งมอบ · 29 ธันวาคม 2026 เวลา 15.22 น. ICT

Codex · ฐาน `a0c2fef` (2.68.1)

- `npm run build && npm run check:sequence` ผ่านครบในรอบเดียว ทั้ง FFmpeg, Shooting, Editing, เสียง และการทดสอบเบราว์เซอร์ 21 ส่วน ลดหน่วยความจำสูงสุดโดยบันเดิลหน้าทดสอบทีละหน้า ใช้ฟอนต์ที่บิลด์จริงและให้เบราว์เซอร์โหลดฟอนต์ก่อนวัดพิกัดปุ่มที่ต้องคงที่
- ตรวจไฟล์หน้าแอปในบิลด์ Mac ตรงกับผลบิลด์ล่าสุด นำเข้าไฟล์ตัวอย่างผ่านหน้า Projects ของบิลด์นี้ใน Chrome แยกโปรไฟล์ สลับไทยและเริ่มร่างรุ่น 4 บันทึกแล้วตรวจรุ่น 3 B กับข้อมูลช็อตทั้งสองว่าคงเดิม [ภาพก่อน](v3/images/phase-01-approved.png) · [ภาพหลัง](v3/images/phase-01-draft.png)

## V3 · รอบ 02 ผู้ช่วยใน Workshop · 29 ธันวาคม 2026 เวลา 16.52 น. ICT

Codex · ฐาน `a0c2fef` (2.68.1) ต่อยอดจากรอบ 01 ในเครื่อง

- เปิด **Workshop → Draft & Sketch → Agent** เลือก MediaKie Agent, Codex CLI หรือ Claude Code CLI ใช้ภาษาไทยและอังกฤษได้ทั้งแผงชิดขวาและแผงลอย ดู [วิธีลองและภาพหน้าจอ](v3/PHASE-02.md) และ [แผนรอบถัดไป](v3/IMPLEMENTATION.md#slices)
- [หน้าผู้ช่วย](../../src/components/workshop/WorkshopAgent.tsx) แยกข้อความที่ยังไม่ส่งตามผู้ช่วยและรุ่น เลือกสรุป บันทึก และภาพเอง [ตัวรับคำขอ](../../providers/workshop-agents.ts) ตรึงรุ่นผู้ใช้ ตรวจสิทธิ์และงบซ้ำ บันทึกใบงานก่อนเรียกตัวเชื่อม ยกเลิกได้ และกันการส่งซ้ำ ประวัติส่วนตัวยังอยู่ในเครื่องเมื่อส่งออก ZIP
- [โมเดลภาพร่าง](../../src/models/workshopAgent.ts) จำกัดผลที่ยอมรับเป็นคำตอบกับคำสั่งร่างแบบ A/B เลือกเทียบและรับเป็นรุ่นลูกในหนึ่งขั้น Undo ไม่ย้ายช็อตหรืออนุมัติเอง ทดสอบประวัติงานเดิมหลังสร้างคำขอใหม่จากอีกชิ้น 53 รายการแล้ว
- `npm run lint`, `npm run check:language`, `npm run check:workshop`, `npm run check:sequence` และ `npm run check:production` ผ่าน รวมถึงการสลับทันทีหลังกดส่ง ผลที่กลับมาหลังแก้งาน การเปิดใหม่ การตรวจงบข้ามโปรเจกต์ การส่งเฉพาะภาพที่ครอป 600 × 400 และการส่ง Animatic ไป Shooting กับ Editing ตรวจ Frame to Prompt, Prompt Enhancer, `check:providers` และ `check:kie-api` ด้วยข้อมูลจำลองแล้ว
- `npm run check:workshop:cli` ผ่านโหมดคุยและร่างพร้อมภาพทั้งสองโปรแกรมด้วยโฮมแยกและเซิร์ฟเวอร์ตอบจำลอง ตรวจตัวเลือกเครื่องมือและกรณี Codex มี AGENTS.md ส่วนกลาง [ตัวเชื่อม CLI](../../providers/workshop-agent-cli.ts) จะถามสิทธิ์ส่วนนี้เพิ่มเมื่อพบไฟล์ที่มีเนื้อหา
- ในสำเนาแอป Mac ที่ใช้พื้นที่ทดสอบ `desktop:workshop` ผ่านการเปิดสองรอบ รับ A/B, Undo, เก็บประวัติข้ามการเปิดแอป, EN ↔ TH และเปิดโปรเจกต์ไกด์ทั้งสองหน้า ตรวจพบ Codex CLI 0.180.0-alpha.5.1 ที่เข้าสู่ระบบ ChatGPT แล้ว เตรียม JPEG จาก WebKit ถึงหน้าตรวจแล้วกดย้อนกลับ พบ Claude Code CLI 2.1.358 ที่ติดตั้งแยกไว้ใน `~/.local/bin/claude` ยังไม่ได้เข้าสู่ระบบ ไม่มีการส่งโจทย์ขึ้นบัญชีออนไลน์
- [ตัวเชื่อม MediaKie](../../providers/workshop-agent-model.ts) อ่านชื่อโมเดลใน Ollama จากแอปได้โดยไม่โหลดตัวโมเดล การลองเครื่องนี้ด้วย `qwen3.5:4b-mlx` ผ่าน OpenAI-compatible กับโจทย์ตัวอย่างหมดเวลา 130 วินาทีทั้งคุยและร่าง บน Mac RAM 8 GB จึงหยุดโมเดลและตรวจว่าไม่มีโมเดลค้างอยู่ เพิ่มคำเตือนหน่วยความจำและเส้นทาง Ollama Chat ที่ทดสอบกับข้อมูลจำลองไว้แล้ว ยังไม่ยืนยันการสร้างคำตอบจริงจากโมเดลดังกล่าว
- บิลด์ใน `build/MediaKie-3.0-Phase02/Kai Media Studio.app` แยกจาก Applications ใช้เลขรุ่นเดิม 2.68.1 ลายเซ็น ad hoc ยังไม่ผ่าน notarization `node scripts/desktop/verify-package.mjs` ผ่าน ใช้เว็บและเซิร์ฟเวอร์ที่แพ็กกับแอปทดสอบโปรเจกต์ว่างและนำเข้า `Workshop-Cinema-Poster.kaiproject.zip` เปิดโปสเตอร์รุ่น 3 B ทำฉบับร่าง 4 รับ A/B เป็น 5 และ 6 แล้วเปิดและบันทึกรุ่น 6 ตรวจว่ารุ่นอนุมัติและช็อตทั้งสองยังเหมือนเดิม
- `MediaKie-3.0-Phase02-macOS-arm64.zip` ขนาด 62,978,391 ไบต์ มีแอป ตัวอย่าง และวิธีเริ่มต้น ตรวจลายเซ็นและเปรียบเทียบไฟล์หลังแตก ZIP แล้ว SHA-256 `060a1ffddc1843841d9c0760a6a28b09d39d9585a3e786590e9a023342454ff4` ตัวแอปใน ZIP ไม่มีโปรแกรม CLI ประจำเครื่องหรือข้อมูลบัญชีของผู้ใช้

## V3 · รอบ 01–02 ในแอป 2.69.0 · 29 ธันวาคม 2026 เวลา 17.09 น. ICT

Codex · ฐาน `a0c2fef` (2.68.1) · macOS arm64

- รวม [กระดานร่าง](v3/PHASE-01.md) และ [ผู้ช่วยใน Workshop](v3/PHASE-02.md) ไว้ใน 2.69.0 ใช้เลขรุ่นเดียวกันในแพ็กเกจเว็บ เซิร์ฟเวอร์ Cargo และทั้งสองช่องใน Info.plist
- สำรองแอปเดิมใน `build/Backups/Kai-Media-Studio-2.68.1-before-2.69.0-macOS-arm64.zip` ตรวจไฟล์และลายเซ็นหลังแตกแล้ว ติดตั้งทับ `/Applications/Kai Media Studio.app` ตรวจเทียบทั้งชุดกับผลบิลด์และเปิดจาก Applications ด้วย `--smoke-test --smoke-window` ผ่าน ใช้ข้อมูลชั่วคราวแยกจากโปรเจกต์ของผู้ใช้
- `npm run lint`, `npm run check:language`, `node scripts/desktop/verify-package.mjs` และ `npm run desktop:workshop` ผ่านในรุ่น 2.69.0 รวมการเปิดใหม่ สลับภาษา รับแบบ A/B ย้อนกลับ ผูกสองช็อต และส่งไกด์สามช็อตเข้า Shooting และ Editing
- `npm test` ผ่านครบ รวมการทดสอบหน้าจอ 21 กลุ่มและขนาดจอมือถือ ทดสอบเซิร์ฟเวอร์ Workshop แยกเพิ่มเติมทั้งการยกเลิก การป้องกันการเขียนทับเมื่อแก้พร้อมกัน ไกด์แนวตั้ง ภาพต้นและท้าย และการส่งออกที่ 29.97 fps
- `cargo test --locked` ผ่าน 11 กรณี ในการทดสอบ Workshop บน Chrome ต่อจากชุดใหญ่ พรีวิว Shooting เกินเวลารอ 9 วินาทีหนึ่งครั้ง เมื่อทดสอบแยกพร้อมเก็บภาพและใช้เกณฑ์เวลาเดิม เล่นข้ามรอยตัดได้ทั้งสองหน้า ผ่านการวาด อนุมัติ สลับผู้ช่วย แยกบริบท ยกเลิก และเปิดประวัติซ้ำ
- `npm run check:workshop:cli` ผ่านกับโปรแกรม CLI ทั้งสองและคำตอบจำลอง ตรวจบัญชีบนเครื่องแล้ว Codex เข้าสู่ระบบอยู่ ส่วน Claude ยังต้องลงชื่อเข้าใช้ ไม่ได้ส่งงานทดสอบไปยังบริการออนไลน์
- ชุดทดสอบอีกเครื่อง `build/Workshop-2.69.0/Kai-Media-Studio-2.69.0-macOS-arm64.zip` ขนาด 62,972,306 ไบต์ SHA-256 `88ab23ebb7921faaaff15b07e724ad7fa387208d7cfd7d403c6fa02f6c2f69b7` มีแอป โปสเตอร์ตัวอย่าง และคำแนะนำภาษาไทย ตรวจหลังแตกแล้ว ลงนามแบบ ad hoc ยังไม่ผ่าน Apple notarization

## Library Manager · 2.70.0 · 29 ธันวาคม 2026 เวลา 22.22 น. ICT

Codex · ฐาน `88db299` รวม Workshop `8c44a75` กับ Library Manager `cb6c785` · macOS arm64

- เปิด [จัดการสื่อ](../PROJECT_ASSET_MANAGER.md) จาก Library หรือการ์ดโปรเจกต์ ลองเลือกหลายรายการ คัดลอก ย้าย หรือนำออกจากโปรเจกต์ การใช้ไฟล์ในร่าง Workshop และภาพอนุมัติยังได้รับการป้องกัน เลือกภาพนิ่งกับเฟรมจากวิดีโอในโปรเจกต์แล้วสลับขอบเขตคลังได้โดยคงลำดับเดิม
- ผ่าน `npm run lint`, `npm run desktop:prepare`, Tauri app build, `npm test` รวม 21 กลุ่มหน้าจอ Chrome, `scripts/desktop/check.ts`, Rust 11 ข้อ, `verify-package.mjs`, `desktop:keys` และ `desktop:workshop` รวมการส่ง Animatic ไป Shooting และ Editing ใช้ข้อมูลจำลองและเครื่องมือวาดในเครื่อง ไม่ได้สั่งผู้ให้บริการออนไลน์สร้างสื่อ
- ตรวจเพิ่มด้วยเซิร์ฟเวอร์และ Node ในแพ็กเกจ ผ่านการตรวจข้อมูลไม่ครบและคืนลิงก์ 11 ข้อ ป้องกันไฟล์เลเยอร์ 18 ข้อ และลบได้อีก 18 ข้อหลังปลดการอ้างอิง โปรเจกต์โปสเตอร์คงรูป 3 รูปและลิงก์ 2 ช็อตหลังส่งออกและนำเข้า ตรวจปุ่ม Copy, Move และ Remove ในสำเนาแอป WebKit แล้วเปิดซ้ำ ตรวจทั้งสองโปรเจกต์และไฟล์จริง
- สำรอง 2.69.0 ไว้ที่ `build/Backups/Kai-Media-Studio-2.69.0-before-2.70.0-macOS-arm64.zip` ตรวจสำเนาหลังแตก ติดตั้ง `/Applications/Kai Media Studio.app` ตรวจลายเซ็นและเลขรุ่นทั้งสองช่อง เทียบเนื้อหากับผลบิลด์ และเปิดผ่านโหมดทดสอบแยกข้อมูลแล้ว
- ชุดทดสอบอีกเครื่อง `build/Library-2.70.0/Kai-Media-Studio-2.70.0-macOS-arm64.zip` ขนาด 62,983,225 ไบต์ SHA-256 `f28c626f19f637a1560eed5d6700c15cc1e261b048f047ea0ac21c1d57ad396a` มีแอป โปสเตอร์ตัวอย่าง และคู่มือภาษาไทย ลงลายเซ็นแบบ ad hoc ยังไม่ผ่าน Apple notarization

## V3 · 03–06 ในแอป 3.0.0 · 30 ธันวาคม 2026 เวลา 01.00 น. ICT

ฐาน `9362bbb` ต่อจาก Library Manager 2.70.0 · แพ็กเกจทดสอบบน Mac Apple Silicon `397f810` · [ตารางความก้าวหน้า](v3/PROGRESS.md) · [รายการทดสอบของผู้กำกับ](v3/TEST-MORNING.md)

- [03](v3/PHASE-03.md) · ทำฉบับ A/B บนเสียงเดิม เชื่อมคิว ตรวจการใช้แบบข้ามช็อตและทิศสายตา เห็นภาพย่อจากมุมกล้องและเลือกผูกแบบได้เฉพาะช็อต
- [04](v3/PHASE-04.md) · พรีเซ็ตในเครื่อง ตัวละคร GNM โมเดล GLB การติดตามเป้าหมาย การปรับเฉพาะไกด์ในไทม์ไลน์เดิม และสำเนากล้องตามจังหวะใหม่ ผ่านการเทียบเสียงสเตอริโอ 480,000 เฟรมที่ 48 kHz เมื่อเลื่อนจุดตัด B/C จาก 168 เป็น 156
- [05](v3/PHASE-05.md) · เตรียม Start + End เฉพาะ C ตรวจสิทธิ์และงบ เปิดชุดใน Shooting เทียบไกด์กับเทค รับภาพ V2 แบบปิดเสียงแล้วสลับกลับได้หลังเปิดใหม่ ตรวจการส่งออกเสียงซ้อมแยกจาก Final ด้วยการถอด MP4 กลับมาวัด
- [06](v3/PHASE-06.md) · จับคู่กระดานชั่วคราว คำสั่งเสียงที่ตรวจแก้ได้ เลือกช่วงภาพ เสียง ข้อความ และเครดิตก่อนแนบ เลือกการแชร์ทีละคำขอ กลับหัวอ่านและช่วงเดิมจาก Workshop ได้
- ชุดข้อมูลทดลองและ Chrome ผ่านการทดสอบเรื่อง กล้อง การตัด การจับคู่สองไคลเอนต์ การส่งซ้ำ การถอดเสียงจำลองและการสลับผู้ช่วย ทดสอบ Codex CLI และ Claude Code CLI กับปลายทางจำลองเท่านั้น ตรวจการติดตั้ง CLI ทั้งสองบน Mac การตอบจริงและโควตายังไม่ได้ทดสอบ
- ในแอป WebKit ผ่านการเปิดใหม่ภาษาไทย/อังกฤษ การส่งเข้า Shooting และ Editing การเลือกจากไทม์ไลน์ การดู Production และการตรวจสถานะเสียงโดยไม่ขอใช้ไมค์ ผ่านการลบแทร็กด้วยแป้นพิมพ์ การย้ายสื่อใน Library Manager และขั้นตอนทดสอบ References กับ Sound Studio สองรอบ ใช้ข้อมูลชั่วคราวทั้งหมด
- ผ่าน `npm run lint`, `npm run check:language`, `npm test`, `npm run check:workshop`, `npm run check:workshop:cli`, `npm run check:sequence` และ `npm run desktop:test` รวมการตรวจคำแปล 5,270 รายการ หน้าจอ 21 กลุ่ม และโฮสต์ Rust 12 ข้อ ทดสอบกู้โปรเจกต์และลองเรนเดอร์ซ้ำหลังขัดจังหวะ
- แตกซอร์สจาก `git archive 397f810` ในโฟลเดอร์ชั่วคราว ติดตั้งด้วย `npm ci` ตาม lockfile แล้วตรวจ TypeScript และบิลด์เว็บใหม่ ได้ไฟล์ `dist` ตรงกันทั้ง 33 ไฟล์ ผ่านแบบทดสอบของสตอรีบอร์ด ฉาก และช่องทางรับสื่ออีกครั้ง ทำตามขั้นตอนใน `PROGRESS.md` ได้โปรเจกต์ใหม่ 3 ฉบับ ตรวจข้อมูล 77 รายการและคลิป 240 เฟรมจากสัญญาณจับเวลา
- เทียบข้อมูล `studio` กับต้นฉบับหลังนำเข้าและเปิดดูโปรเจกต์จาก 2.70.0 และ 3.0.0 ได้ค่าเดิมทั้งสองรุ่น ตรวจหน้าจอภาษาไทยที่ 1280 × 720 และ 1076 × 681 ทั้งสตอรีบอร์ด กล้อง การถ่ายทำ และเทค แผงรายละเอียดเลื่อนถึงรายการสุดท้ายโดยไม่ล้นด้านข้าง
- ชุด `build/Workshop-3.0.0` มี Start-Here.html คู่มือในเครื่อง 12 จุด คลิป 10 วินาทีและไฟล์โปรเจกต์ 3 ฉบับ ตรวจผลรวมไฟล์ที่ประกาศไว้ 77 รายการ นำเข้าเป็น 3 โปรเจกต์ใหม่ในสำเนาแอปและเริ่ม WebKit ใหม่ ตรวจภาพย่อ 3D เฟรมท้าย 71/71/83 คิวเสียง 3 ฉบับ และชุดส่งไป Shooting สำเร็จ
- สลับ `/Applications/Kai Media Studio.app` หลังสำรองรุ่นเดิมและตรวจว่าแอปปิดอยู่ ตรวจรหัสและรุ่น 3.0.0 ลายเซ็นในเครื่อง ความตรงของไฟล์กับรุ่นที่แตกจาก ZIP และเปิดแบบแยกข้อมูลได้ แอปเดิมมี ZIP ใน `build/Library-2.70.0` ตามบันทึกก่อนหน้า
- `Kai-Media-Studio-3.0.0-macOS-arm64.zip` ขนาด 62,536,650 ไบต์ SHA-256 `c0c899cc7099d31385739eb8cfc22e97a9719bb057585d628e68bb1930a7c5b3` และ `Mali-Director-Kit-3.0.0.zip` SHA-256 `1f7a455ec924089782f6b1bdcbc3d64858fd39967812209094c3273ebc4c66f6` เป็นผลลัพธ์บิลด์ในเครื่อง
- ยังต้องทดลองการใช้งานจริงกับ iPad และ Apple Pencil บน Wi‑Fi ที่ไว้ใจได้ ไมค์และสำเนียง คำตอบผู้ช่วยจริง การสร้างสื่อจริง การตัดสินใจด้านภาพและเสียง รวมถึงการรับรองบน Mac เครื่องอื่นและ Windows การวาดใช้ HTTP ที่ไม่มีการเข้ารหัส แอปลงลายเซ็น ad hoc ยังไม่ผ่าน Apple notarization

## V3 · หน้าจอ Story และพรีวิวกล้อง · 30 ธันวาคม 2026 เวลา 10.42 น. ICT

ฐาน `a3fe2ce` · [วิธีลองกล้อง](v3/PHASE-04.md) · แยกชุดทดสอบจากแพ็กเกจ 3.0.0 ที่ติดตั้งก่อนหน้า

- Story ใช้ขนาดพื้นที่จริงใต้แถบเครื่องมือ สองช่องเขียนขยายตามความสูง แยกการเลื่อนของกลุ่มและภาพอ้างอิง จอแคบเรียงแผงลงมา คลิกภาพเพื่อดูเต็มกรอบ กดเลือกใต้ภาพเพื่อเปลี่ยนค่าเริ่มต้น
- References เปิดกลุ่มแรกให้ดูเมื่อยังไม่ได้เลือก เลื่อนตามกลุ่มใหม่ และเก็บการเลือกแยกจากการเปิดภาพ ตรวจด้วยภาพหลายสัดส่วน 13 ภาพ วิดีโอแนวตั้ง และ 11 กลุ่ม ในหน้าต่างกว้าง 320 ถึง 1,920 พิกเซล
- Camera Lab เลือกวัตถุที่มองเห็นจากกล้องปัจจุบัน วัดระยะชัดจากผิวที่คลิก ควบคุมการเคลื่อนกล้องและเวลาในพรีวิวได้ กรอบแสดงชื่ออยู่คนละชั้นกับภาพเรนเดอร์ เทียบ JPEG ก่อนและหลังเลือกแล้วตรงกันทุกไบต์
- ตรวจซ้ำได้ด้วย `npm run build && npm run check:viewport` สำหรับ Chrome และ `npm run desktop:workshop` หลังบิวด์แอปสำหรับ WebKit ใช้โปรเจกต์ชั่วคราวและสื่อในเครื่อง
- ชุดทดลอง Mac arm64 อยู่ที่ `build/Camera-Viewport/Kai Media Studio.app` พร้อมหน้า `Start-Here.html` สำหรับสลับดูภาพก่อนและหลัง คงเลข 3.0.0 และแยกจากตัวติดตั้งใน Applications ตรวจลายเซ็น ad hoc ในเครื่องแล้ว ยังไม่ผ่าน Apple notarization
- ตรวจ TypeScript, ภาษาไทย, ชุดทดสอบรวม, Workshop, ภาพบนจอสัมผัสจำลอง และ WebKit ในโปรไฟล์ทดสอบ ส่ง 3 ช็อต 38 เฟรมไป Shooting และ Editing แล้วเปิดใหม่ได้ ตำแหน่งขอบล่างของแผง Story ตรงกันทั้งสองภาษา
- สิ่งที่ให้ลองด้วยตัวเองคือความเร็วการลากและซูมกับเมาส์หรือแทร็กแพดที่ใช้จริง และขนาดภาพอ้างอิงบนหน้าจอประจำ ยังไม่นำข้อมูลจากกล้องจริงมาขยับกล้องสามมิติ

## V3 · ติดตั้ง 3.0.1 · 30 ธันวาคม 2026 เวลา 11.09 น. ICT

ฐาน `a3fe2ce` ต่อจากชุดทดลอง 3.0.0 รวมการจัดหน้า Story และ References กับ [การคุมกล้องจากพรีวิว](v3/PHASE-04.md)

- สำรองแอปเดิมเป็น `build/Backups/Kai-Media-Studio-3.0.0-before-3.0.1-macOS-arm64.zip` แล้วแตกตรวจลายเซ็นและเทียบไฟล์กับ 3.0.0 ก่อนเปลี่ยนแอป
- ติดตั้ง `/Applications/Kai Media Studio.app` เวอร์ชันและเลขบิลด์ 3.0.1 บน Mac arm64 ตรวจไฟล์เทียบกับตัวที่บิลด์และเปิดจาก Applications สองครั้งด้วยโปรไฟล์ชั่วคราว เปิดซ้ำที่ 1076 × 681 ได้ตามที่บันทึก
- ไฟล์สำหรับ Mac Apple Silicon อยู่ที่ `build/Release-3.0.1/Kai-Media-Studio-3.0.1-macOS-arm64.zip` พร้อมไฟล์ SHA-256 ข้างกัน แตกกลับแล้วตรวจลายเซ็นและเทียบไฟล์ผ่าน ใช้ลายเซ็น ad hoc ยังไม่ได้ผ่าน Apple notarization
- ผ่าน TypeScript ภาษาไทย คณิตศาสตร์กล้อง การทดสอบหน้าจอใน Chrome และการตรวจแพ็กเกจ บน WebKit ส่ง 3 ช็อต 38 เฟรมไป Shooting แล้วเปิดซ้ำและส่งไป Editing ได้ สลับอังกฤษและไทยครบทั้งสองทาง ใช้ข้อมูลทดลองแยกจากโปรเจกต์จริง
- [รายการลองด้วยตัวเอง](v3/TEST-MORNING.md) เน้นจังหวะการควบคุมกล้องด้วยอุปกรณ์ที่ใช้จริงและการอ่านภาพบนจอประจำ รอบนี้ไม่ได้ทดสอบการสร้างสื่อด้วยบัญชีผู้ให้บริการจริง
- `npm test` รุ่น 3.0.1 ผ่าน รวมหน้าจอ 21 รายการ การย่อขยายหน้าจอ Library การเปิดงานซ้ำ การส่งออก และการตรวจเส้นทางผู้ให้บริการด้วยข้อมูลจำลอง

## V3 · Camera Lab เล็งจากแปลนและล็อกเป้า · 30 ธันวาคม 2026 เวลา 11.53 น. ICT

ฐาน `59ef2d5` บิลด์ทดลอง 3.0.1 ที่ `build/Camera-Panels/Kai Media Studio.app` ตัวที่ติดตั้งใน Applications ยังเป็นรุ่นก่อนการปรับนี้

- ดับเบิลคลิกในแปลนหรือกด C เพื่อเล็งคีย์ปัจจุบัน กด L หรือเลือกซ้าย กลาง ขวาเพื่อล็อกตลอดช็อต คำนวณการหันกล้องแยกจากจุดหมุนเดิมทุกเฟรม กด L ปลดล็อกโดยเก็บมุมเฟรมนี้ กำหนดความสูงหรือย้ายกล้องในแปลนได้ คงการดับเบิลคลิกในพรีวิวไว้ตั้งระยะชัด
- พับและปรับแผงคีย์เฟรม แอนิเมติก และแผงขวาแยกกัน จดจำขนาดในเครื่อง ปุ่ม 1–7 เปลี่ยนเครื่องมือ F ขยายเพื่อทำงาน H ดูภาพเปล่า มีคำแนะนำไทยและอังกฤษ
- ผ่าน TypeScript ภาษา ทางลัดและการจัดแผงของ Editor การตรวจตำแหน่งในภาพ 544 กรณี รวมถึงการปลดล็อก การเคลื่อนที่ การลบและการส่งออกไฟล์กล้อง
- `npm run check:workshop` ผ่านทั้งชุด รวมการทดสอบใน Chrome ด้วยการดับเบิลคลิกเป้านอกเฟรม ลากกล้องที่มุมสูง สลับระหว่างสองช็อตที่ล็อกคนละเป้า และย้อนการหมุนที่เปลี่ยนรางเป็น Free มีคู่มือภาพตัวอย่าง `build/Camera-Panels/Camera-Lab.html` เฉพาะเครื่องที่บิลด์ทดลอง
- บิลด์ Tauri บน Mac arm64 ลงลายเซ็น ad hoc ตรวจแพ็กเกจ เปิด WebKit สองครั้งด้วยข้อมูลชั่วคราว สลับภาษาไทยและอังกฤษ ล็อกช็อตที่สาม ส่ง 3 ช็อต 38 เฟรมไป Shooting เปิดใหม่และส่งไป Editing ได้ การตรวจนี้ไม่ได้ใช้โปรเจกต์จริง
- [รายการลองด้วยตัวเอง](v3/TEST-MORNING.md) เน้นความไวของกล้องและตำแหน่งแผงบนจอที่ใช้ประจำ การล็อกคุมจุดเล็ง ผู้กำกับยังต้องตรวจสิ่งบังหน้าและระยะเลนส์

## V3 · หน้าต่างผู้ช่วยและคีย์ลัด · 30 ธันวาคม 2026 เวลา 13.05 น. ICT

ฐาน `59ef2d5` บิลด์ทดลอง 3.0.1 สำหรับ Mac arm64 ที่ `build/Agent-Window/Kai Media Studio.app` และคู่มือภาพออฟไลน์ `Agent-Window.html` บิลด์นี้รวมการปรับ Camera Lab รอบก่อน เก็บตัวติดตั้งใน Applications ไว้ตามเดิม

- [หน้าต่างผู้ช่วย](v3/AGENT-WINDOW.md) เปิดจากแถบเครื่องมือหรือ ⌘ ⇧ K ร่วมกับ Studio ได้ มีสวิตช์อยู่ด้านบนเสมอ ปิดแยกและเปิดคืนตำแหน่ง ขนาด และการปักหมุดระหว่างเปิดแอปครั้งนั้น ตัวเว็บเปิดเป็นป๊อปอัป
- แต่ละหน้าส่งรายการคำสั่งที่ใช้ได้จากตัวควบคุมจริง ทบทวนแล้วจึงใช้กับงานที่เลือก กั้นคำสั่งซ้ำ คำสั่งเก่า การเปลี่ยนโปรเจกต์และหน้าต่างยืนยัน ขณะข้ามหน้าให้รายการคำสั่งที่เปิดอยู่เปลี่ยนเนื้อหาตามหน้าใหม่
- คำสั่งในเครื่องใช้วลีไทยหรืออังกฤษ พูดแล้วตรวจข้อความได้ แยกการยืนยันส่งข้อความไปยังโมเดลออกจากการยืนยันเปลี่ยนงาน ข้อมูลสรุปแนบได้เมื่อเลือกเอง ประวัติในแอปแยกตามโปรเจกต์และหน้า แผงร่าง A/B กับ Timeline Co-Pilot คงขั้นตอนเดิม
- ตั้งค่า → คีย์ลัด มีตัดต่อวิดีโอ Camera Lab และผู้ช่วย เก็บคีย์ลัดที่ปรับไว้เดิม ตรวจการชนกับปุ่มส่วนกลาง และตั้งปุ่มตรงเข้า MediaKie Agent, Codex CLI หรือ Claude Code CLI ได้
- ผ่าน TypeScript การตรวจภาษา Rust 14 รายการ `npm test` รวมหน้าจอ 21 ชุด และ `npm run check:workshop` ใน Chrome เปิดหน้าต่างเดียวตามครบ 19 พื้นที่ เพิ่มและย้อนช็อต ล็อกเป้า ตรวจข้อความจากช่องเสียง ทดสอบผลล่าช้าและคีย์ลัดสองหน้าต่าง ตัวทดสอบ Shooting ตรวจรวมและแยก Reference จริงกับการป้องกันแทร็กล็อก
- เทียบไฟล์บิลด์กับแอปที่ให้ทดลอง ตรวจลายเซ็น ตรวจคู่มือภาพทั้ง 5 ขั้นบนหน้าต่าง 3 ขนาด และตรวจลิงก์ในเอกสาร 6 ไฟล์แล้ว `git diff --check` ผ่าน ส่วน `rustfmt --check` ใน `main.rs` และ `tray.rs` ยังรายงานจุดเดิมตามฐานก่อนงานรอบนี้
- แพ็กเกจ Mac ลงลายเซ็น ad hoc ผ่าน `desktop:agent-window`, `desktop:workshop` และ `scripts/desktop/verify-package.mjs` ใช้สำเนาและข้อมูลชั่วคราว เปิดหน้าต่าง WebKit แยกจริง ปรับขนาด ปักหมุด ปิดและเปิดใหม่ สั่งเลนส์และ Story สลับ Shooting กับ Editing ตรวจการเปิดซ้ำและส่ง Animatic 3 ช็อต 38 เฟรมทั้งสองโหมด
- `npm run check:workshop:cli` ใช้โปรแกรมจริงทั้งสองตัวกับเซิร์ฟเวอร์จำลองในเครื่อง ผ่านทั้งแชตและร่างภาพ ตรวจสถานะบัญชีจาก Mac และหน้าก่อนส่งโดยไม่ใช้โควตาโมเดล อุปกรณ์จอที่สองจริง การฟังจากไมค์ การตอบจากบัญชีจริง และ Windows อยู่ใน [รายการตรวจแยก](v3/TEST-MORNING.md)

## V3 · ติดตั้ง 3.0.2 · 30 ธันวาคม 2026 เวลา 13.20 น. ICT

ฐาน `59ef2d5` รวมหน้าต่างผู้ช่วย 19 พื้นที่ ชุดคีย์ลัดแยกหมวด แผงที่ปรับขนาดได้ และการล็อกกล้องเข้าหาวัตถุหรือคนในช็อต [วิธีเปิดและลองสั่งงาน](v3/AGENT-WINDOW.md)

- สำรอง 3.0.1 ที่ `build/Backups/Kai-Media-Studio-3.0.1-before-3.0.2-macOS-arm64.zip` ก่อนสลับแอปใน Applications ตรวจผลรวม SHA-256 แตกไฟล์ ตรวจลายเซ็นและเทียบกับตัวเดิมแล้ว
- ติดตั้ง `/Applications/Kai Media Studio.app` รุ่นและเลขบิลด์ 3.0.2 บน Mac Apple Silicon ตรวจไฟล์ตรงกับบิลด์ เปิดจาก Applications สองครั้งด้วยโปรไฟล์ทดสอบ พบว่าจำขนาด 1076 × 681 และเปิดผู้ช่วยแยกได้จากสำเนาของตัวติดตั้ง
- `npm test` ผ่าน รวม 21 ชุดหน้าจอและการตรวจคำสั่ง Bundle กับแทร็กที่ล็อก Rust ผ่าน 14 รายการ ทดสอบแพ็กเกจและส่ง Animatic 3 ช็อต 38 เฟรมไป Shooting และ Editing ด้วย WebKit แล้ว
- รอบแรกของการดึงภาพหัวท้าย V1 จาก Editor ใน Chrome ชนพรีวิวเบื้องหลังที่ยังเรนเดอร์อยู่ ทดสอบซ้ำหลังพรีวิวเสร็จผ่านทั้งรอบเดี่ยวและในชุด Workshop ได้ภาพคู่ครบและกลับตำแหน่งเดิม หากเห็นข้อความรอเรนเดอร์ให้รอภาพพร้อมแล้วกดพรีวิวอีกครั้ง
- สร้างจากไฟล์ที่จะส่งขึ้น Git ในโฟลเดอร์แยกด้วย `npm ci` และ lockfile ผ่าน TypeScript ไฟล์หน้าจอและเซิร์ฟเวอร์ที่ได้ตรงกับแพ็กเกจที่ติดตั้ง
- ZIP สำหรับอีกเครื่องอยู่ที่ `build/Release-3.0.2/Kai-Media-Studio-3.0.2-macOS-arm64.zip` พร้อม SHA-256 และคู่มือภาพ `Start-Here.html` ตรวจลายเซ็น ad hoc และเทียบไฟล์หลังแตกแล้ว ยังไม่ผ่าน Apple notarization ควรลองการย้ายหน้าต่างจอจริง เสียงไมค์ และคำตอบของบัญชีผู้ช่วยจริงตาม [รายการตรวจ](v3/TEST-MORNING.md) รุ่น Windows ยังไม่ผ่านการทดสอบรอบนี้

## V3 · ติดตั้ง 3.0.3 · 30 ธันวาคม 2026 เวลา 15.16 น. ICT

- เวิร์กช็อปแยกไอเดีย ร่างภาพ และดูแบบ มีปุ่มเปิดเครื่องมือทั้งหมด ตรวจสลับธีม คำใบ้ด้วยเมาส์และ Tab การยกเลิกและบันทึกธีม รวมถึงหน้าจอมือถือ ดูวิธีลองใน [รายการสำหรับผู้กำกับ](v3/TEST-MORNING.md)
- `npm run check:appearance` ใช้โปรเจกต์ชั่วคราว ทดสอบส่งแบบอนุมัติไปช่องภาพด้านหน้า เปิดมุมเสริม 5 มุม และใช้ ZIP ที่มี GLB ทดสอบการวางวัตถุ ย้อนกลับ บันทึกและเปิดฉากใหม่ ไม่ได้สั่งสร้างโมเดลกับผู้ให้บริการ
- แพ็กเกจ Mac arm64 ผ่าน `verify-package.mjs` ตรวจการนำเข้าข้อมูลตัวอย่างและปฏิเสธโครงสร้างข้อมูลที่ไม่รองรับ ปรับชุดตรวจหน้าอ้างอิงให้ตรวจตัวเลือกและปุ่มเพิ่มในหน้าเริ่มต้น ผ่าน `desktop:workshop` ทั้ง Shooting และ Editing ด้วย Animatic 3 ช็อต 38 เฟรม
- ติดตั้งทับ `/Applications/Kai Media Studio.app` หลังตรวจ ZIP สำรอง 3.0.2 ใน `build/Backups` ยืนยันเลขรุ่น 3.0.3 ทั้งตัวแอป เว็บ และเซิร์ฟเวอร์ เปรียบเทียบไฟล์กับบิลด์และตรวจลายเซ็นแล้ว เปิดแอปจาก Applications สองรอบในโปรไฟล์ทดสอบและจำขนาด 1076 × 681 ได้ ผ่าน `desktop:agent-window` จากสำเนาของแอปที่ติดตั้ง
- เก็บ ZIP และ SHA-256 ไว้ใน `build/Release-3.0.3` ตรวจลายเซ็น ad hoc และเนื้อหาหลังแตก ZIP แล้ว ยังไม่ได้ทำ Apple notarization หรือทดสอบบน Windows

## V3 · ติดตั้ง 3.0.4 · 30 ธันวาคม 2026 เวลา 16.36 น. ICT

- ฐาน `aa48c5b` บน `main` งาน Camera Lab เชื่อม Agent กับเครื่องมือจัดฉาก เพิ่ม **ร่างฉาก** และ **แก้กล้อง** ข้างคำสั่งเดิม [ดูวิธีใช้และภาพจริงจากโปรเจกต์ทดสอบ](v3/BLOCKOUT.md)
- ร่างใหม่ใช้บรีฟ สัดส่วนภาพ และเฟรมเรต ส่วนโน้ตแก้กล้องใช้ข้อมูลกล้องและเวลาของช็อตที่เลือก ตัวแอปตรวจแผน สร้างวัตถุและคีย์ ป้องกันการใช้ผลเก่าข้ามบริบท แล้วเปิดพรีวิวให้ตัดสินใจก่อนเขียนโปรเจกต์
- ลองตัวอย่างโรงหนัง 4 ช็อต 240 เฟรมที่ 24 fps แก้เฉพาะช็อตที่ 2 ช่วง F48–113 จากคำสั่งที่ F84 เทียบก่อนและหลัง ยืนยันและ Undo ตรวจ 174 เฟรมนอกช็อตที่แก้แล้วเหมือนเดิม ตรวจการปัดเฟรมครบ 8 อัตราและภาพแนวตั้ง 9:16
- ผ่าน TypeScript คำแปล 5,493 รายการ `check:camera` `check:workshop-inputs` และเซิร์ฟเวอร์ Workshop รวมการยกเลิก ผลมาช้า การจำกัดข้อมูล การอนุมัติก่อนส่ง การตรวจแผนผิดรูป และการส่งออกไทม์ไลน์
- ผ่าน `check:blockout-ui` ใน Chrome กับ WebGL สองธีม ตรวจชื่อภาษาไทย ปุ่มตัวอย่าง Space แถบเฟรม ภาพย่อ กดกลับโดยไม่เขียนฉาก และบันทึกหลัง Undo ใช้คำตอบจำลองของ Codex CLI และ Claude Code CLI เชื่อมกับเซิร์ฟเวอร์และตัวแก้ไขจริง
- ผ่าน `check:agent-window` ครบ 19 พื้นที่และ `check:appearance` รวมการส่งภาพอ้างอิงไป 3D การวาง GLB จาก ZIP และการเปิดฉากซ้ำ
- ผ่าน `check:viewport` และชุดทดสอบ Workshop ใน Chrome รวมการจัดแปลน ติดตามเป้า คีย์กล้อง Story Board และ Animatic ตรวจเสียง 48 kHz จำนวน 480,000 เฟรมตัวอย่างหลังแก้รอยตัด เปิดโปรเจกต์ซ้ำ และยืนยันการส่งคำขอทีละครั้ง
- บิลด์ macOS arm64 ด้วย `npm run desktop:prepare` และ `tauri build --bundles app` ตรวจแพ็กเกจโดยไม่พึ่ง Node หรือ FFmpeg ภายนอก ผ่าน `desktop:agent-window` และ `desktop:workshop` รวมการส่ง Animatic ทดสอบ 3 ช็อต 38 เฟรมไป Shooting และ Editing
- สำรอง 3.0.3 เป็น `build/Backups/Kai-Media-Studio-3.0.3-before-3.0.4-macOS-arm64.zip` ตรวจสำเนาที่แตกไฟล์กับแอปเดิมก่อนสลับบันเดิล ติดตั้งทับ `/Applications/Kai Media Studio.app` ตรวจไฟล์ทั้งหมด ลายเซ็น และเลข 3.0.4 ใน Info.plist เว็บ และเซิร์ฟเวอร์
- ผ่านหน้าต่าง Agent จากสำเนาแอปที่ติดตั้ง พบ Codex CLI ลงชื่อเข้าใช้และเปิดหน้าตรวจคำขอได้โดยไม่ส่ง ทดสอบเปิดแอปใน Applications สองรอบด้วยโปรไฟล์แยก จำขนาด 1076 × 681 แล้วเปิดใช้งานตามปกติเวลา 16.37 น. ICT
- ZIP สำหรับ Mac อยู่ที่ `build/Release-3.0.4/Kai-Media-Studio-3.0.4-macOS-arm64.zip` ขนาด 62,624,416 ไบต์ SHA-256 `06967d922283651967b8a761d81649e39b9734124d67f5bd1ed613a9bd772467` ตรวจแตกไฟล์ เทียบกับบิลด์ และตรวจลายเซ็นแล้ว
- ขอบเขตการตรวจใช้โปรเจกต์ทดสอบและแบบสำเร็จในเครื่อง ยังไม่ได้ส่งบรีฟไปยังโมเดลจริง สั่งสร้างภาพหรือโมเดล 3D ที่มีค่าใช้จ่าย หรือทดสอบ Windows แพ็กเกจ Mac ลงลายเซ็น ad hoc ยังไม่ได้ทำ Apple notarization

## V3 · Camera Lab 3.0.5 สำหรับทดสอบต่างเครื่อง · 30 ธันวาคม 2026 เวลา 20.17 น. ICT

- ฐาน `e8b8872` บน `main` เพิ่ม [มุมมองฉาก 3D และผังสามมุม](v3/PHASE-04.md) กด **0** สลับภาพกล้องกับมุมสำรวจ มีแกนหมุน จอภาพกล้องสด และคำสั่งจัดกล้องตามมุมมองที่เฟรมปัจจุบัน กด **3** แถวบนแล้วลากเพื่อเลื่อนกล้องขนานกับภาพ
- ลากกล้อง จุดเล็ง ตัวละครและวัตถุที่เฟรมต่าง ๆ จากฉาก 3D หรือผังบน หน้า ข้าง ล็อกแกนร่วมกันได้ แก้ตำแหน่งและเวลาแยกกันได้ พิกัดแสดงผลเลือก Z ขึ้นหรือ Y ขึ้น ส่วนไฟล์ฉากเก็บ Y ขึ้นตามเดิม การขยับตัวละครย้ายทั้งตัว
- [ฉากทดลองหน้าโรงหนัง](v3/Orbit.previs.json) มีคีย์ที่เฟรม 0, 47 และ 95 นำเข้าและส่งออกอีกครั้งแล้วข้อมูลกล้องตรงกันทั้ง 96 เฟรมที่ 24 fps เปิดฉากเดิมรุ่น 3 ได้ด้วย ข้อมูลการเคลื่อนที่และกล้องใหม่ใช้ไฟล์รุ่น 4 ซึ่งต้องใช้แอปตั้งแต่ 3.0.5
- ผ่าน `npm run lint`, `npm run check:language` และ `npm run check:workshop` รวมการทดสอบลากจริงในเบราว์เซอร์ สองภาษา สองธีม ผังสามมุม ล็อกแกน คีย์ตำแหน่ง Undo และเปิดซ้ำ ตรวจการฉายตำแหน่ง 720 กรณีและกรอบกล้อง 64 กรณี
- ติดตั้ง dependencies ตาม lockfile ด้วย `npm ci` จากไฟล์ Git ในโฟลเดอร์ใหม่ ผ่าน TypeScript, Plan, World และบิลด์เว็บกับเซิร์ฟเวอร์ เทียบผลใน `dist` ตรงกันเมื่อเว้น source map
- บิลด์ Mac Apple Silicon ด้วย `npm run desktop:build -- --bundles app` ผ่าน `verify-package.mjs` และ `npm run desktop:test` รวม Rust 14 รายการ การส่งออก H.264 กับ ProRes LT และการกู้หลังเรนเดอร์หยุดกลางคัน ลงนาม ad hoc ยังไม่ผ่าน Apple notarization
- ตรวจ ZIP ขนาด 62,649,649 ไบต์ SHA-256 `9346bb07268b02f8c473733c46019f843ed2eb343f61b58685f135f8070d8b54` เทียบไฟล์หลังแตกและตรวจลายเซ็น ผ่าน `desktop:workshop` และ `desktop:agent-window` จากชุดที่แตกในโปรไฟล์ทดสอบ
- เก็บ ZIP และ `Start-Here.html` ใน `build/Release-3.0.5/` บนเครื่องที่บิลด์เท่านั้น คู่มือมีคลิป 27 วินาทีและปุ่มบันทึกฉากในตัว ตรวจการเล่นและไฟล์ที่ได้ในโฟลเดอร์แยกแบบออฟไลน์แล้ว [วิธีลอง](v3/TEST-MORNING.md) ยังไม่ได้ติดตั้งทับแอปใน Applications หรือตรวจบนเครื่องที่สองและ Windows

## M1 · กราฟิกประกอบช็อตด้วย HyperFrames · 30 ธันวาคม 2026 เวลา 21.48 น. ICT

- ฐาน `b658960` บน `main` เปิด [แผน Motion 5 เฟส](../MOTION_PLAN.md) และ [บันทึกส่งต่อ M1](../MOTION_HANDOFF.md) แยกจากงานกล้อง V3 และ Editing E1–E5 งานนี้อยู่ในรุ่นพัฒนาหลัง 3.0.5
- ใช้ปุ่ม Motion ใน Editing และ Agent เดิม ผู้กำกับแก้ร่างก่อน Apply ได้ 5 แบบ เก็บข้อมูลคิวและประวัติไว้ในคลิป ใช้ HyperFrames Player และ Core 0.10.82 เล่นแม่แบบในเครื่องแล้วสร้าง MOV 4444 ใสด้วย FFmpeg เก็บ MOV และไทม์ไลน์ใน revision เดียว
- ผ่าน `npm run lint`, `npm run build`, `npm run check:motion`, `npm run check:workshop-agents`, `npm run check:agent-window`, `npm run check:blockout-ui`, `npm run check:motion-ui` และ `npm run check:motion-webkit` ทดสอบแก้คิวที่สองผ่านผู้ช่วย ลากปลายเส้นบนคลิปที่กลับด้าน ตัดหัวท้ายและเปลี่ยนความเร็ว ทดสอบ Undo/Redo, ZIP, alpha และเสียงหลังส่งออก
- ตรวจสำเนาใหม่ในโฟลเดอร์แยกโดยใช้ไฟล์ซอร์สกับ lockfile ไม่มีข้อมูลโปรเจกต์หรือการตั้งค่าส่วนตัว ติดตั้งด้วย `npm ci --ignore-scripts` ผ่าน TypeScript, แบบทดสอบ Motion และบิลด์อีกครั้ง เปรียบเทียบ `server.cjs`, `index.html` และไฟล์ประกาศ HyperFrames ตรงกับบิลด์ในพื้นที่ทำงาน
- `npm run sample:motion` สร้างตัวอย่างเครื่องฉายภาพยนตร์ด้วย [Orbit](v3/Orbit.previs.json) และช็อตใกล้คงที่ เปิด Project ZIP เป็นสำเนาใหม่ ตรวจฉาก 3D สองฉากและกราฟิกสามคิว ส่งออกจากสำเนาได้ 216 เฟรม 24 fps เก็บ MP4, ZIP และภาพหน้าจอไว้เฉพาะ `build/Motion-Phase-1/` บนเครื่อง
- คำตอบ Codex และ Claude ใช้ตัวจำลองครั้งนี้ ยังต้องตรวจโมเดลจริง แพ็กเกจเดสก์ท็อปและ Windows การตามวัตถุเคลื่อนที่อยู่ใน M4 ไม่มีการเปลี่ยนเวอร์ชัน ติดตั้งทับ หรือเผยแพร่ไฟล์

## M1 · ผลตรวจซ้ำก่อนส่งต่อ · 30 ธันวาคม 2026 เวลา 21.55 น. ICT

- ฐาน `b658960` แก้ชุดทดสอบเว็บและมือถือให้ใช้ CSS จากบิลด์และโหลดสคริปต์แม่แบบตามวิธีของ Vite ผ่าน `npm test` ครบ รวมหน้าจอ 22 ชุดและการตรวจมือถือ ผ่านสคริปต์ตัดต่อเพิ่มเติม 14 รายการใน `check:sequence` ด้วย
- หลังจากนั้นแยก Canvas สำหรับจับเฟรมออกจากภาพที่ผู้กำกับกำลังดู เพื่อลดการเลื่อนวิดีโอต้นฉบับระหว่างเรนเดอร์ ตรวจซ้ำด้วย TypeScript, บิลด์, ภาษา, Motion, Chrome, WKWebView, Motion raster ทั้ง 8 อัตราเฟรม และตัวอย่างจาก ZIP ผ่านทั้งหมด บิลด์จากสำเนาใหม่ด้วย lockfile และแคชออฟไลน์ผ่านด้วย
- เปรียบเทียบ MP4 ก่อนและหลังแยก Canvas ตรงกันทุกไบต์ ตรวจ MOV ใน ZIP ได้ ProRes ที่มี alpha จำนวน 96 และ 120 เฟรม เก็บภาพหน้าจอมืดภาษาอังกฤษก่อนใช้และสว่างภาษาไทยหลังเปิดซ้ำไว้ด้วยกัน [วิธีสร้างตัวอย่างอีกครั้ง](../MOTION_HANDOFF.md#เริ่มจากตัวอย่าง-orbit)

## OC1 · คุมวัตถุและฉากไล่ล่าใน Camera Lab · 30 ธันวาคม 2026 เวลา 23.31 น. ICT

- ฐาน `b658960` บน `main` งานต่อจาก 3.0.5 พัก HyperFrames M2–M5 เก็บ M1 เดิมไว้ [วิธีลอง ขอบเขต และผลวัดเวลาส่งออก](OBJECT_CONTROL.md)
- แยกแท็บวัตถุจากกล้อง มีแกนและวงหมุนใน Camera / World, G R S, คีย์ตำแหน่ง หมุน และท่าค้างข้ามคัต ปรับขนาดเป็นเมตร เทียบส่วนสูง หันหากล้องหรือหันตาม กำหนดระดับ กระโดด ตก และลงพื้น คลังพรีเซ็ตพับหลังเลือก ส่งออกฉาก v5 และอ่านฉากเดิมได้
- ผู้ช่วยเสนอร่างวัตถุที่เลือกหรือร่างจัดฉากหลายชิ้น ตรวจภาพก่อนรับและ Undo ได้ เพิ่มฉากเครื่องบิน รถ และคนวิ่ง มีคีย์ตำแหน่ง 17, 13 และ 5 จุดต่อตัวในตัวอย่าง 6 วินาที เมื่อประกอบฉาก รักษาทิศการไล่ข้ามคัต ตรวจกรอบของทั้งสองตัวรวม 19,278 เฟรม
- คง Three.js ไว้ ลดการเข้ารหัสซ้ำของหนังสั้นและจับภาพเป็นชุด เวลามัธยฐานฉากเดิม 216 เฟรมใน Chrome บน M1 ลดจาก 5.385 เป็น 3.322 วินาที ตรวจภาพที่ถอดรหัสหลังเปลี่ยนคิวจับภาพตรงกัน 216 เฟรม ต้นแบบ C++ CPU 4.71 และ Metal 1.19 วินาทีใช้รูปแบบข้อมูลและวิธีป้อนภาพต่างกัน จึงยังไม่มีการเพิ่มเครื่องเรนเดอร์ที่สองในแอป
- ผ่าน `npm run lint`, `npm run check:language`, `npm run check:motion`, `npm test` รวม 22 ชุดหน้าจอ, `npm run check:workshop`, `npm run check:objects-webkit` และ Rust 14 รายการ ทดสอบแอปที่บิลด์ในสำเนาชั่วคราวทั้งการเปิดซ้ำ การย้ายข้อมูลตัวอย่าง การหมุน การกระโดด การย้อนคืน การส่งเข้า Shooting และ Editing ตรวจ CLI ด้วยตัวจำลอง ยังไม่ได้ใช้โมเดลจริงหรือตรวจเครื่อง Windows
- เก็บ `Kai Object Preview.app` สำหรับ Mac arm64 พร้อมวิดีโอและไฟล์ฉาก 3 คู่ไว้ใน `build/Object-Control/` เลือก Use Default เพื่อใช้พื้นที่แยก แพ็กเกจลงนามแบบ ad hoc แอปเดิมใน Applications ระบุ 3.0.4 ไม่มีการเปลี่ยนรุ่น ติดตั้งทับ หรืออัปโหลดชุดทดลอง

## 3.0.6 · ติดตั้ง Object Control ในแอปหลัก · 30 ธันวาคม 2026 เวลา 23.47 น. ICT

- ฐาน `b658960` บน `main` ต่อจากซอร์ส 3.0.5 ปรับเลขรุ่นใน npm และ Cargo รวมถึง lockfile ทั้งสอง บิลด์ Tauri ตัวหลัก `studio.mediakie.desktop` บน macOS arm64 และติดตั้งทับ 3.0.4 ที่อยู่ใน Applications ตรวจไฟล์ทั้งชุดตรงกับบิลด์ ตรวจลายเซ็นและเปิดแอป 3.0.6 พร้อมตัวบริการในเครื่องแล้ว
- คง Three.js ตามผลวัด OC1 ใช้ [แท็บวัตถุ](OBJECT_CONTROL.md) ใน Camera Lab สำหรับแกน XYZ การหันตามกล้อง การยกและวางพื้น ท่าค้าง และคีย์ข้ามคัต มีตัวอย่างเครื่องบิน รถ และคนวิ่ง ผู้ช่วยเสนอร่างให้ตรวจก่อนใช้ ไฟล์ฉากใหม่ v5 ใช้ 3.0.6 ขึ้นไป ตัวนำเข้าอ่าน v1–v5 เก็บสำเนาโปรเจกต์เดิมไว้เมื่อต้องกลับไปใช้แอปรุ่นเก่า
- รวม [Motion M1](../MOTION_HANDOFF.md) ที่ทำไว้แล้วสำหรับทดลองกราฟิกแก้ไขได้ใน Editing คงสถานะพัก M2–M5 และรอตรวจรับกับช็อตจริง
- ตรวจ TypeScript ภาษาหน้าจอ กล้อง วัตถุและ Motion ผ่าน รวมถึง Chrome ทั้งสองธีม WebKit บน Mac และ Rust 14 รายการ ตรวจแพ็กเกจแยกจากโฟลเดอร์ซอร์ส เปิดแอปทดสอบด้วยพื้นที่ชั่วคราวสองรอบ เปลี่ยนมุมและท่าวัตถุ กระโดด ย้อนกลับ ส่งสามช็อตไป Shooting และ Editing แล้วเปิดซ้ำได้
- [คู่มือทดลอง](v3/TEST-MORNING.md) และไฟล์ในเครื่อง `build/Release-3.0.6/Start-Here.html` มีคลิป 720p ที่ 24 fps สามฉากพร้อมไฟล์ .previs.json แต่ละคลิปยาว 6 วินาที ถอดรหัสได้ 144 เฟรมต่างกัน ตรวจ SHA-256 ของทั้งหกไฟล์ที่ฝังในคู่มือตรงกับต้นฉบับ และทดสอบตัวอย่างคำสั่งไทยในเครื่องแล้ว
- เก็บ `Kai-Media-Studio-3.0.6-macOS-arm64.zip` และผลตรวจใน `build/Release-3.0.6/` และสำรองแอป 3.0.4 ไว้ที่ `build/Backups/` ตรวจ ZIP และ SHA-256 ทั้งสองชุด ไฟล์แจกจ่ายอยู่บนเครื่องที่บิลด์เท่านั้น แอปลงนาม ad hoc ยังไม่ผ่าน Apple notarization ยังไม่ตรวจ Windows เครื่องที่สอง การสั่งโมเดลจริง หรือโปรเจกต์ถ่ายทำจริง
- รอบยืนยันก่อนส่งซอร์ส 23.49 น. ICT ผ่าน `npm test` รวม 22 ชุดบนเบราว์เซอร์ ติดตั้ง `npm ci` จากไฟล์ที่เตรียม commit ในโฟลเดอร์ว่าง ทดสอบ TypeScript กล้อง ผู้ช่วยและภาษาอีกครั้ง ผ่านครบ ผลบิลด์ส่วนแสดงผล 36 ไฟล์ตรงกับในแอปที่ติดตั้ง และลองแตก ZIP สำรอง 3.0.4 ตรวจเทียบไฟล์กับตัวเดิมและตรวจลายเซ็นผ่าน

## 31 ธันวาคม 2026 เวลาไทย (UTC+7) · TL1 และ SH1 · Kai Media Studio 3.0.7

ฐาน `1d5b9a6` บน `main` · Codex · เป้าหมาย macOS Apple Silicon

- **TL1 · จัดแทร็ก** เปิดเมนูด้วยปุ่ม **…** หรือคลิกขวาที่หัวแถว เปลี่ยนชื่อ เลื่อน ล้างคลิป หรือลบแทร็ก V2–V5, B1–B2 และ A1–A16 ได้ V1 เป็นแถวหลัก ระบบถามก่อนลบคลิป ปกป้องแทร็กล็อกและเทกที่รออยู่ และคงไฟล์ในคลัง การลบแถวว่างข้ามแถวที่มีชื่อหรือค่ามิกซ์เฉพาะ
- **TL1 · ปรับเสียง** เมื่อแยกเสียงจากคลิป ระบบหาแถวว่างในช่วงเดียวกัน ลากเส้นบนคลื่นเสียงเพื่อปรับระดับ กด ⌥ พร้อมคลิกเพื่อเพิ่มหรือลบคีย์ ใช้ลูกศรปรับค่าละเอียด มีหูจับเฟดแยกต่างหาก ลองย้อนและทำซ้ำก่อนปิดโปรเจกต์
- **TL1 · ซูม** ใช้ ⌘↑ และ ⌘↓ ปรับความสูง หรือกด ⌥ แล้วหมุนล้อที่หัวแทร็ก มีตัวเลือกภาพรวมและพอดีแนวตั้ง Editing และ Shooting เก็บความสูงแยกกัน คีย์ลัดซูมเวลายังเป็น ⌘← และ ⌘→
- **SH1 · จาก Camera Lab ถึง Editing** ส่ง Animatic เป็นวิดีโออ้างอิงใน Shooting แยก Reference ออกจาก Start + End รวมช่วงภาพ วิดีโอ และเสียงที่เปิดใช้ให้ตรวจใน **ส่งให้ AI** ก่อนส่ง ตรวจข้อจำกัดโมเดลและตัดสื่อตามช่วงที่เลือก เมื่อเปิด Auto-insert ระบบวางเทกแรกตามตำแหน่งที่สั่งหากยังว่างและแก้ไขได้ เก็บทางเลือกไว้ใน Takes หากชนงานเดิม
- **ตรวจพบระหว่างเตรียมรุ่น** เมื่อเพลย์เฮดอยู่ที่จุดสิ้นสุดของไทม์ไลน์ จออ้างอิงเคยแสดงว่าหาสื่อไม่พบ แก้ให้ค้างภาพสุดท้ายเฉพาะจอขณะหยุด จุดคัต ช่วงว่าง ตำแหน่งเพลย์เฮด และการรวบรวมอินพุตยังใช้ช่วงเวลาเดิม ทดสอบคลิป 5 วินาทีที่ 24 fps ค้างภาพเฟรม 119 ที่เวลา 5 วินาทีแม้สลับโหมดกลับมา
- **การตรวจในเครื่อง** ส่งออกโปรเจกต์ตัวอย่าง Dusk to Dawn ด้วยสำเนาแอปจาก ZIP ได้ MP4 1280 × 720, 24 fps, 144 เฟรม, 6 วินาที เสียง AAC 48 kHz ตรวจตัวอย่างเสียงที่ 2.25 และ 3.25 วินาที ได้ระดับ A1 ประมาณ 0.443 และ 1.290 ตามคีย์ 0.45 และ 1.30 ส่วน A2 คงที่ใกล้ 1.0
- การทดสอบ Wan 3.0 ในรอบนี้ใช้สื่อในเครื่องและจำลองปลายทาง ยังไม่ได้ประเมินความตรงของภาพจากโมเดลจริง การทดสอบบน Windows และเครื่องที่สองยังแยกไว้ พัก Motion M2–M5 ต่อ
- **08.24 น. ICT** ติดตั้งทับที่ `/Applications/Kai Media Studio.app` หลังตรวจ ZIP สำรองกับตัวเดิม ลายเซ็น ad hoc ผ่าน `codesign --verify --deep --strict` ทั้งก่อนและหลังติดตั้ง ยังไม่ได้ทำ Apple notarization เปิดแอปจริงด้วยข้อมูลชั่วคราว ตรวจการคืนขนาดหน้าต่างและการนำเข้าแบบคัดลอก รวมถึงการปฏิเสธรูปแบบที่ไม่รองรับ
- ทดสอบกับสำเนาแอปที่ติดตั้ง ลบ V2 และ V3 ย้อนกลับและทำซ้ำ แยกเสียงจากวิดีโอ ปรับระดับโดยจอภาพเดิมยังอยู่ เปิดใหม่ได้คีย์ 51% และ 92% แทร็กสูง 80 พิกเซล ไฟล์ต้นฉบับและเสียงอยู่ครบ ทดสอบ `npm run desktop:workshop` สองรอบ ไกด์ 3 ช็อต รวม 38 เฟรม สลับโหมดที่จุดสิ้นสุดแล้วยังคงไกด์ช็อตสุดท้ายและไม่มีคลิปใน V1 หรือแทร็กซ้อน
- ทดสอบ `cargo test --locked` ผ่าน 14 รายการ บิลด์ซ้ำด้วย `npm ci` จากซอร์ส Git ในโฟลเดอร์ว่าง ผ่าน TypeScript ภาษา การส่งช่วงสื่อ และการตรวจ Timeline อีก 15 ชุด รวมการเรนเดอร์ด้วย FFmpeg ผลส่วนแสดงผล 36 ไฟล์และเซิร์ฟเวอร์ในแอปตรงกับบิลด์ซ้ำทุกไบต์
- `npm test` ผ่านครบ รวม 25 ชุดบนเบราว์เซอร์ มี EDITOR_FOCUS, ANIMATIC_TAKE และ TIMELINE_TOOLS ตรวจคู่มือออฟไลน์ทั้งสองธีมแล้ว
- เก็บ ZIP แอปและโปรเจกต์ตัวอย่างในเครื่องเท่านั้น ดู [วิธีลองโปรเจกต์](../TIMELINE_EDITING.md) ชุดทดสอบอยู่ที่ `build/Release-3.0.7/` มี `Start-Here.html`, `Dusk-to-Dawn.kaiproject.zip` และตัวอย่างผลส่งออก
  - `build/Release-3.0.7/Kai-Media-Studio-3.0.7-macOS-arm64.zip` · SHA-256 `26227e47133c94d0f239ccc0b2896fd52acd9c650ed956233f87c306da10aaf0`
  - `build/Backups/Kai-Media-Studio-3.0.6-before-3.0.7-macOS-arm64.zip` · SHA-256 `ab92a412ce038fae9a4930e38a161f0e6ef7ea4aa8aba53b1da78d71971550d3`

## 31 ธันวาคม 2026 เวลาไทย (UTC+7) · SH2 และ TL2 · Kai Media Studio 3.0.8

ฐาน `a2fabe6` · บิลด์ macOS Apple Silicon ในเครื่อง · เก็บแพ็กเกจไว้ใน `build/Release-3.0.8/`

- **Final Video** จับคู่ผลกับรหัสงาน ตรวจเทกที่ใช้งานจริง แล้ววางที่เฟรมและซีนต้นทางแม้สลับซีนระหว่างรอ ถ้าช่วงนั้นมีภาพอยู่ให้วางเหนือภาพเดิม ข้ามแทร็กที่ล็อกหรือซ่อน รองรับถึง V32
- **New video track** สร้างแทร็กบนสุดเสมอ **Takes only** เก็บไว้เลือกวางทีหลัง กดเครื่องหมายถูกเพื่อไปที่คลิปใน Editing หรือวางเทกที่ตกหล่นจากเวอร์ชันเก่าได้โดยไม่สั่งเจนซ้ำ
- **Scene Bin** รับผลพร้อมโปรเจกต์เดิม ตรวจความยาว MP4 ซ้ำเมื่อการเขียนไฟล์ล่าช้า รอไฟล์พร้อมก่อนเชื่อมเข้า Shared Library และคงสื่อใน Scene เมื่อ Undo การวางคลิป
- **Editing** รูปตาปิดภาพ รูปลำโพงปิดเสียง แยกกันทั้งพรีวิวและส่งออก ปุ่ม V คงการทำงานรายคลิป

### การตรวจรุ่น 3.0.8 บน Mac

- ผ่าน TypeScript, คำแปล, Shooting และการเรนเดอร์ไฟล์จริงด้วย FFmpeg ตรวจภาพและเสียงบน B1, V1 และ V32
- ตรวจลายเซ็นแบบ ad hoc แตก ZIP ตรวจว่าตรงกับต้นฉบับ และเปิดแอปด้วยพื้นที่ทดสอบแยก ตรวจเลขรุ่นของเครื่องและเซิร์ฟเวอร์
- จำลองผลวิดีโอพร้อมไฟล์จริงในแอปจาก ZIP ตรวจ V4 ที่เฟรม 12 เมื่อ V1–V3 มีคลิป เปลี่ยนการล็อก V3 ระหว่างรอ เปิดซ้ำแล้ว Scene และคลิปยังอยู่โดยไม่ซ้ำ สถานะภาพและเสียงยังแยกกัน
- ทดสอบ Start + End ใน WebKit โดยจำลองการส่งภาพแบบไบนารี ตรวจตำแหน่งเทกบน V3 และเปิดซ้ำเพื่อทดสอบการแก้แทร็กอ้างอิง
- ไม่ได้ทดสอบการสั่งงานแบบเสียเครดิตหรือ Windows รุ่นนี้ยังไม่ได้ติดตั้งทับแอปเดิม
- ZIP `Kai-Media-Studio-3.0.8-macOS-arm64.zip` · SHA-256 `95180703544da85d61f2a4eb2814afad0928b5dd7e4266bfb559cbf15e47764f`

## 31 ธันวาคม 2026 เวลาไทย (UTC+7) · HF2–HF5 · Codex

- กลับมาทำ HyperFrames หลัง Object Control ฐาน `main` ที่ `a2fabe6` รวมการแก้ Timeline 3.0.8 ที่อยู่ในเครื่องก่อนเริ่มงาน อ่าน [เกณฑ์ M1–M5](../MOTION_PLAN.md) และ [บันทึกส่งต่อ](../MOTION_HANDOFF.md)
- **M2** ตาราง ขั้นตอน กราฟแท่ง แผนภาพและรูปจาก Library ตรวจที่มาของตัวเลขก่อนใช้ ต้นฉบับรุ่น 1 เปิดแก้ได้ ใช้รุ่น 2 กับข้อมูลและการผูกต้นทางชุดใหม่
- **M3** ผูกช่วงบทและคำกับเสียง 48 kHz ดูจุดตัด ฟังและล็อกเวลาเป็นรายคิว ใช้ SRT, WebVTT, JSON, beat หรือ playhead อ้างอิง revision และตรวจเมื่อเปลี่ยนเสียง
- **M4** ผูกป้ายกับวัตถุใน Camera Lab วางคีย์ 2D และเลือกวิธีแสดงเมื่อจุดชี้ถูกบัง ตรวจดุมม้วนฟิล์มกับชั้น alpha ครบ 96 เฟรม รวมเฟรม 48 ที่เคลื่อนเร็วที่สุดในตัวอย่าง
- **M5** เปิด Editing → Explainer เลือกช็อต ดูพรีวิวและจำนวนงานก่อนสร้างไทม์ไลน์ใหม่ สร้างภาพ 3D จาก Look เก็บไกด์ไว้ใน Shooting ใช้เสียงบรรยายต่อเนื่องข้ามช็อตที่เลือก บันทึกสถานะงานย่อยกับคลิปทุกครั้งที่เสร็จ
- ตรวจ `npm test`, `check:sequence`, `check:workshop-agents`, `check:motion`, `check:motion-ui`, `check:explainer-ui` และ `check:motion-webkit` บน Mac งานที่พักไว้เปิด ZIP ในโปรเจกต์อีกสำเนาแล้วทำต่อได้ เปลี่ยนค่ากลางสร้างกราฟใหม่ชิ้นเดียว `sample:explainer` ส่งออกจากสำเนาที่นำเข้ากลับเป็น H.264 720p 24 fps 348 เฟรม พร้อมเสียง AAC ภาษาไทย 48 kHz
- เก็บตัวอย่าง MP4 และ Project ZIP ใน `build/HyperFrames/` เฉพาะเครื่องนี้ แยกผลทดสอบ Codex และ Claude ด้วยคำตอบจำลองออกจากการใช้โมเดลจริง ยังไม่ได้ทดสอบบน Windows หรือเครื่องปลายทาง
- แอป Mac arm64 ที่แพ็กจริงเคยปฏิเสธ `about:srcdoc` ของ HyperFrames แม้การทดสอบ WebKit แยกผ่านแล้ว แก้เฉพาะเอกสารภายในที่ใช้วาดพรีวิว ตรวจ Rust ผ่าน 17 รายการ ตรวจลายเซ็นและการเปิดแอปด้วย `verify-package.mjs` แล้วทดสอบนำเข้า ZIP แก้กราฟ ปิด เปิดใหม่ และส่งออก MP4 ผ่าน `desktop:explainer` ด้วยโปรไฟล์ชั่วคราว
- ย้ายปุ่ม T, Motion และ Explainer มาอยู่ช่วงต้นแถบเครื่องมือ Editing ทั้ง 960 × 640 และ 1,370 × 875 เห็นปุ่มได้ทันที ยืนยันบนโปรเจกต์ว่างว่าพิมพ์บทไทยสองบรรทัดแล้วได้ร่างสองช็อตและยกเลิกได้โดยไม่ทิ้งแผนไว้ บิลด์ทดสอบยังใช้เลข 3.0.8 ลงลายเซ็นแบบ ad hoc เก็บแอปและ ZIP ใน `build/HyperFrames/` แยกจากแอปที่ติดตั้งไว้

## 31 ธันวาคม 2026 เวลาไทย (UTC+7) · Kai Media Studio 3.0.9 · HyperFrames

- ฐาน `f646f53` เก็บงาน Timeline และ Shooting 3.0.8 ไว้ในประวัติแยก เพิ่มเลขรุ่นเป็น 3.0.9 ทั้ง npm และ Tauri รวมไฟล์ล็อกของทั้งสองส่วน
- ปุ่ม Motion ใช้เพิ่มกราฟิกทีละช็อต ปุ่ม Explainer ประกอบไทม์ไลน์ใหม่จากบท ภาพ เสียง และ Camera Lab บันทึกสถานะงานย่อยและนำไฟล์ที่ยังใช้ได้กลับมาใช้เมื่อสร้างเวอร์ชันใหม่
- แก้การเปิดพรีวิว HyperFrames ในแอปที่แพ็กแล้ว คงการแยกเอกสารด้วย sandbox โปรเจกต์ที่มีข้อมูล Motion รุ่น 2 หรือแผน Explainer ให้เปิดด้วย 3.0.9 ขึ้นไป
- [วิธีเปิดลอง](v3/TEST-MORNING.md) · [เกณฑ์และวิธีตรวจรับ](../MOTION_HANDOFF.md) · แพ็กเกจ Mac และหลักฐานทดสอบเก็บใน `build/Release-3.0.9/` เฉพาะในเครื่อง
- ตรวจจากสำเนาซอร์สที่เตรียม commit ด้วย `npm ci`, `npm run lint`, `npm test` และ `npm run check:motion` ผ่านทั้งหมด ไฟล์หน้าแอปและ `server.cjs` ที่บิลด์ใหม่ตรงกับชุดที่ติดตั้งทุกไบต์
- ตรวจ `check:explainer-ui`, `check:motion-webkit`, `verify-package.mjs`, `desktop:explainer` และ Rust 17 รายการผ่าน ทดสอบแก้กราฟ เปิดงานเดิมหลังปิดแอปและส่งออก MP4 ด้วยโปรไฟล์แยก
- ติดตั้ง Mac arm64 3.0.9 ทับ 3.0.7 ใน Applications เปิดทดสอบสองครั้งและตรวจลายเซ็นแบบ ad hoc ผ่าน ยังไม่ได้ทำ Apple notarization หรือทดสอบรุ่น Windows
- ตรวจแตกไฟล์สำรอง 3.0.7 และเทียบกับแอปเดิมก่อนแทนที่ เก็บไว้ใน `build/Backups/` ตรวจ SHA-256 ของ `Kai-Media-Studio-3.0.9-macOS-arm64.zip` ได้ `8d69ba9687dd581acead3626e2619f7605e17abda6b6bbc924503e8a29362c78`

## 31 ธันวาคม 2026 เวลาไทย (UTC+7) · Kai Media Studio 3.0.10 · Explainer Director

- ฐาน `6b4b90f` เพิ่ม **Editing → Explainer → Direct article** เลือก Auto หรือ 1–24 ช็อต ตรวจข้อมูลก่อนส่งให้ Agent แล้วเลือก **Preview shots** ดู [วิธีใช้และข้อจำกัด](../EXPLAINER_DIRECTOR.md)
- เก็บบทและโค้ดรายช็อต ให้ **Direct shot** แก้งานเฉพาะจุด หรือแก้ **HTML + JS** เอง ภาพใช้ Canvas ผ่าน QuickJS ใน Worker แยกจากหน้าแอป ใช้ชุดคำสั่งวาดที่กำหนดไว้ ตรวจภาพนิ่งและข้อผิดพลาดก่อนสร้างไทม์ไลน์
- **Settings → General & Providers → Explainer narration** เลือกเสียงใน Mac โมเดล TTS ที่เปิดใช้ ให้ Agent เสนอ หรือปิดเสียง ตั้งค่ารายโปรเจกต์ได้ ตรวจการเปลี่ยนบทก่อนใช้เสียงเดิมซ้ำ และยืนยันค่าใช้จ่ายก่อนส่งไปยังบริการภายนอก
- ทดสอบ Codex CLI จริงผ่านแอปรอบก่อนแพ็ก โดยใช้บทความภาษาไทยเรื่องกลางวันและกลางคืน ให้ Agent คิดช็อตและเขียนโค้ดจากโปรเจกต์ว่าง กำหนดเสียง Kanya ของ Mac เอง ได้ 4 ช็อตพร้อมเสียง 4 คลิป ยาว 862 เฟรมที่ 29.97 fps เก็บตัวอย่างที่ `build/Release-3.0.10/` บน Mac ดู [วิธีนำเข้าและแก้ช็อต](v3/TEST-MORNING.md)
- `check:director-ui` ตรวจภาพและการแก้ช็อตเดียวโดยเสียงกับช็อตอื่นยังอยู่ครบ ใช้ Kanya จริงกับตัวอย่างจำลอง 3 ช็อต ใช้บริการจำลองเพื่อตรวจการเรียก TTS ที่คิดค่าบริการ การทดสอบรุ่นนี้ไม่ได้เรียก Ollama หรือส่งคำขอใหม่ไปยังโมเดลจริง
- จากสำเนาไฟล์ที่เตรียม commit ติดตั้งด้วย `npm ci --offline` แล้วตรวจ `npm run lint`, `npm run check:director`, `npm run check:motion` และ `npm test` ผ่าน รวมชุดทดสอบหน้าจอ 25 รายการ ไฟล์หน้าจอในแพ็กเกจตรงกับผลบิลด์จากสำเนา ตรวจ Rust รุ่น release ผ่านทั้ง 17 รายการ
- ตรวจ `verify-package.mjs` และ `desktop:explainer` ผ่านในแอปที่แพ็กแล้ว รวมการเปิดซ้ำและเรนเดอร์ใหม่เฉพาะช็อตที่แก้ นำเข้าตัวอย่างจาก Codex แยกอีกครั้ง ตรวจโค้ดที่แก้ไขได้ทั้ง 4 ช็อตและเสียงครบ ส่งออก MP4 ซ้ำได้ตรงกับต้นฉบับทุกไบต์
- บิลด์บน Mac arm64 และติดตั้งทับ 3.0.9 ใน `/Applications/Kai Media Studio.app` ตรวจลายเซ็นแบบ ad hoc และเปิดสองรอบด้วยข้อมูลชั่วคราว ตรวจการจำขนาดหน้าต่างแล้ว ยังไม่ได้ทำ Apple notarization หรือทดสอบบน Windows
- ตรวจแตกไฟล์สำรองและเทียบกับแอปเก่าก่อนสลับ เก็บ `build/Backups/Kai-Media-Studio-3.0.9-before-3.0.10-macOS-arm64.zip` และ ZIP รุ่นใหม่พร้อม SHA-256 ไว้บน Mac เท่านั้น ส่งเฉพาะซอร์สและเอกสารขึ้น main ด้วย `[skip actions]`
