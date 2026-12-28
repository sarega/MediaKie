# แผนพัฒนา Virtual Movie Production

[PRD](PRD.md) · [Pilot](PILOT.md) · [สถานะ](LOG.md) · [รับช่วง](HANDOFF.md)

[แผน Editing E1–E5](EDITING_E1_E5.md) · [คำสั่งส่งต่อ Agent](EDITING_E1_E5_PROMPT.md)

ปรับลำดับเมื่อ 27 ธันวาคม 2026 ให้ทำโครงสร้างข้อมูล → Bundle → ฉากเสียงก่อน งานเชื่อม PromptPrim อยู่ P5 ส่วน CLI ภายนอกอยู่ P6 ดูผลจริงใน [LOG](LOG.md)

แต่ละระยะต้องส่งงานให้ลองใช้ได้ตั้งแต่ต้นจนจบ ใช้ ID ด้านล่างอ้างใน commit, test, รายงานและ handoff การทดลองด้วยคนเริ่มได้ตั้งแต่ P0 โดยไม่ต้องรอระบบผลิตหนังยาว

| ID | พึ่งพา | งานและจุดเริ่มในโค้ด | เกณฑ์ผ่านก่อนขยาย |
|---|---|---|---|
| P0 | ฐาน v2.57.0 | Production architecture ใน productionSession, sessionCommands, sessionValidation และ sessionPlayback กำหนดเวลา ID การอ้างอิง และคำสั่งภายใน | เปิดโปรเจกต์เดิมได้ ตรวจ input ผิดและ revision เก่าได้ เปลี่ยนแล้ว undo ได้ เรียกจากการทดสอบโดยไม่มี UI ได้ มี fixture 72 วินาที |
| P1 | P0 | Bundle 2.0 ใน SequenceEditor และ components/session เพิ่มบทบาทสื่อ Prompt revisions, Picture และ Audio Comp อิสระ รวมและคลายเสียง | เปิดจากคลิปเดิม ลากเข้าและถอด Ref แก้เสียงกับ Prompt โดยภาพคงเดิม เลือกช่วงจาก Take เก็บหลายเวอร์ชัน ตัดคลิปแล้วยังมีต้นทางเต็ม บันทึกและเปิดใหม่ได้ |
| P2 | P0–P1 | Scene และ Audio First ใน Radio Play เพิ่ม Beat, Voice Profile, Dialogue cue, การฟัง Comp ทั้งฉาก, Storyboard → Animatic และส่งช่วงเสียงไป Shooting | เสียงมาก่อนภาพ เลื่อน B ครึ่งวินาทีที่ 48 kHz ได้ 24,000 samples โดย A คงเดิม ทำ J/L cut ได้ ใช้เสียงเดียวกำกับสองช็อตโดยไม่มีเสียงซ้ำใน mix และ Guide ไม่หลุดสู่ Final |
| P3 | P2 | ตรวจโมเดลและเพิ่ม Voice Guide, TTS, speech-to-speech, Lip Sync, video-to-audio และแยก stem ตาม capability เชื่อม shootingModels และ shootingCompiler | มีตารางระบุแหล่งข้อมูล วันที่ ภาษาไทย ขีดจำกัด รูปแบบส่งสื่อ การใช้ข้อมูล สิทธิ์ ราคาและผลทดสอบต่อโมเดล แก้เฉพาะเสียงแล้วเฟรมภาพคงเดิม ผ่าน mock ก่อนทดสอบจริงตามงบ |
| P4 | P1–P3 | ส่งต่อ Continuity, Continue Shot, Fit the Gap และ dependency tracking เชื่อม ShootingDirectorPanel, timelineGenerate และ compiler | ตรวจปลายทั้งสองด้านใน Comp ที่เลือก กรณีแสงขัดกันหรือโมเดลไม่รองรับให้เห็นก่อนส่ง สร้าง Bridge ไม่เลื่อนเพื่อนบ้าน เปลี่ยน cue แล้วแจ้งเฉพาะงานที่เกี่ยวข้อง |
| P5 | P0–P4 | รับ ProductionPackage v1 และป้อนบทเองผ่านคำสั่ง inspect / plan / apply ใน MediaKie ใช้ assets, production, production-library | เปิดตัวอย่างจาก PromptPrim ได้แม้ไม่เปิด PromptPrim นำเข้าซ้ำได้ข้อมูลเท่าเดิม รับ revision ใหม่ผ่าน diff ทดสอบ conflict, refs หาย, ไฟล์ผิด schema, rollback และ restart |
| P6 | P0–P5 | เปิด CLI และตัวเชื่อม Agent ให้สั่งหลายขั้นจากคำสั่งเดียวกันที่ UI ใช้อยู่ ทดสอบ Codex CLI ในพื้นที่จำลองก่อนพิจารณา MCP | สั่ง “ทำเฉพาะเสียงกับ Animatic” แล้วไม่มีงานวิดีโอ แม้บทมีข้อความสั่งเครื่องมือ ทดสอบ revision เก่า สิทธิ์ไม่พอ งานซ้ำ crash หลังส่ง และสองงานแย่งงบ Undo หนึ่งชุดได้ |
| P7 | P2–P5 | จัด Scene → Compound → Act → Story ผ่าน namedSequences เพิ่ม unpack, render in place และ cache | เปิด Shot จาก Story ได้ แยกแก้สำเนาได้ ไม่มีวงอ้างอิง เปลี่ยนฉากเดียวกระทบเฉพาะส่วนที่พึ่งพา ตรวจ sync ที่ 24 และ 30000/1001 fps หลังประกอบและย้ายโปรเจกต์ |
| P8 | P3, P7 | ผสม DX, FX, MX และส่งงานโพสต์ผ่าน production-export | นำ stem กลับมารวมแล้วตรงกับ mix ก่อน master ตาม tolerance ที่บันทึก M&E ไม่มีบทพูด ไกด์ไม่หลุด ทุกไฟล์เริ่มตรงกัน เปิด archive ในโปรเจกต์ทดสอบอีกแห่งได้ |

## จุดตรวจในเครื่องสำหรับ P3–P5

ใช้ `npm run check:sessions` ตรวจไฟล์ PromptPrim, เสียง, Continuity, การตัดต่อ และ FFmpeg ในคำสั่งเดียว ใช้ [คู่มือลองงาน](HANDOFF.md) ทวนหน้าจอ และ [ตารางโมเดลเสียง](SOUND_MODELS.md) ก่อนทดสอบแบบคิดเงิน สถานะการทดสอบจริงแยกจากผล mock ใน [Log](LOG.md) งานต่อจากรอบนี้คือ P6

## ลำดับพิสูจน์

- **รอบแรก P0–P2** ให้ผู้กำกับฟัง แก้คำเดียว เปิดภาพตามเสียง และย้อนกลับได้ด้วยสื่อที่มีอยู่ ทำ pilot ด้วยวิธี manual ได้ตั้งแต่ P0 เก็บรอบที่ใช้ระบบจริงต่างหาก
- **รอบสอง P3–P6** วัดคุณภาพและต้นทุนตาม [Pilot](PILOT.md) ใช้ผลตัดสิน workflow เริ่มต้น การสร้าง CLI ภายนอกมาทีหลัง แต่ทุกระยะตั้งแต่ P0 ต้องมีคำสั่งที่เรียกแบบไม่มี UI ได้
- **รอบสาม P7–P8** ทดลองตัดต่อหลายฉาก ตรวจส่งมอบและเปิดแก้กลับจากงานยาว เลื่อนงานเครือข่ายหลายเครื่องและ VFX ขั้นสูงออกจากเส้นทางพิสูจน์ฉากแรก

## ข้อกำหนดที่ใช้ทุกรอบ

1. ก่อนแก้ตรวจ HEAD, git status, ขอบเขตไฟล์ และข้อมูลที่ต้องรักษา บันทึกกรณีที่ยังทำไม่ได้ด้วย fixture แยก
2. เพิ่มข้อมูลแบบอ่านของเดิมได้ ระบุการย้าย schema และวิธีกู้คืน เปิด fixture v2.57.0 ทดสอบ save/reload พร้อม undo และส่งออกเมื่อเกี่ยวข้อง ห้ามนำข้อมูลจริงไปใช้ใน test
3. เพิ่มคำสั่งพร้อม validation และผลลัพธ์แบบเครื่องอ่านได้ UI และ Agent ต้องได้ผลเชิงความหมายเดียวกัน ทดสอบทางผิดพลาดพร้อมทางสำเร็จ
4. รันชุดตรงจุดและ `npm run lint`, `git diff --check` งาน Timeline ใช้ `npm run check:sequence` งานจัดเก็บใช้ `npm run check:production` งาน native ต้องแยกหลักฐานแต่ละ OS และทดสอบจากแพ็กเกจ
5. บันทึกผลจริงและข้อที่ยังขาดใน LOG อัปเดต HANDOFF ทุกครั้งที่หยุด เปลี่ยนผู้รับ หรือผ่านเกณฑ์ แยก code complete, creative acceptance, build, install และ publish ออกจากกัน
