# รับช่วง MediaKie บน Cloud

อัปเดต 27 ธันวาคม 2026 · ฐาน v2.57.0 ที่ 5d4401c · P0–P2 อยู่ใน 9fa8d6a · งานถัดไป **P3.1 ตรวจความสามารถของโมเดลเสียง** ควบคู่กับการให้ผู้กำกับลองฉากจริง

[เป้าหมาย](PRD.md) · [ลำดับงาน](ROADMAP.md) · [ข้อมูลและคำสั่ง](ARCHITECTURE.md) · [วิธีทดลอง](PILOT.md) · [หลักฐานและข้อจำกัด](LOG.md)

## เริ่มใน checkout ใหม่

ใช้ repo `sarega/MediaKie` สาขา `main` เปิด [AGENTS.md](../../AGENTS.md) และเช็ก HEAD ล่าสุด Cloud ไม่จำเป็นต้องมี PromptPrim, Tauri, API key หรือไฟล์ของเครื่องผู้กำกับเพื่อรันทดสอบ P0–P2 การตรวจเสียงต้องใช้ FFmpeg และ FFprobe ส่วนการตรวจหน้าจอต้องใช้ Chrome หรือ Chromium ซึ่งกำหนดผ่าน CHROME_BIN ได้

```sh
git status --short --branch
git log -3 --oneline
node --version
npm ci
npm run lint
npm run check:sessions
npm run build
```

ผลแรกที่ควรเห็นคือ `Production sessions passed` และ `Radio Play and export passed` ใช้ Node 24 ในเครื่องที่ทดสอบ ถ้าจะเปิดใช้งานให้เริ่มด้วย `npm run dev` หรือ `npm start` หลัง build เพราะการฟัง Radio Play และการส่งออกต้องใช้ server ของ MediaKie

| งานที่แก้ | ชุดตรวจเพิ่ม |
|---|---|
| Inspector / มือจับ / การเลือก | `BROWSER_FIXTURE=SESSION_UI npm run check:layers` หลัง build บน shell แบบ POSIX |
| เวลา, Shooting, Preview, Mixer | `npm run check:sequence` รวม FFmpeg และหน้าจอ |
| Schema, ป้องกันการลบ, backup, การอ่านหลัง restart | `npm run check:production` |
| ชุดทั่วไปก่อนรวมงาน | `npm test` และ `git diff --check` |
| ตัวโปรแกรม Desktop บนเครื่องที่มี Rust และทรัพยากรของ OS | `npm run desktop:prepare` แล้ว `npm run desktop:test` |

Git ส่งต่อ source, วิธีสร้างสื่อทดสอบ และเอกสาร ถ้าจะใช้หนังที่กำลังตัด ต้องย้าย Project พร้อมไฟล์สื่อผ่านระบบสำรองของแอป ข้อมูลผู้ใช้ โฟลเดอร์ data, dependencies, dist และแอปที่ติดตั้งไม่ได้มากับ checkout

## ลองใช้งาน P0–P2

1. เปิด Video Editor เลือก Scene ที่ต้องการหรือสร้าง Scene ใหม่ นำเข้า WAV และภาพนิ่งผ่าน Library ที่แถบซ้าย
2. เปิด **Radio Play → Voices** สร้างผู้พูดแต่ละคน ใส่ภาษาและการออกเสียง ตั้งต้นเป็นเสียงใช้ในเครื่อง ใช้ **Cues** เลือกผู้พูดและเสียง วางที่ playhead หรือเปลี่ยนคลิปเสียงที่เลือกอยู่เป็น cue
3. เลือก cue แล้วใช้ **Add audio take** และ **Duplicate comp** ลากบน Take หรือกรอก Comp in / out ถ้าไฟล์แก้มีแค่คำเดียว เลือก **From zero** แล้ว **Use audio range** กด **Play scene** หรือ **Play range** เพื่อฟัง ใช้ **Guides** เพื่อเทียบกับการฟังที่ไม่มีไกด์
4. เปิด **Beats** กำหนดช่วงบนเวลา Scene ใส่เหตุการณ์และเจตนา เลือกภาพแล้ว **Place shot** เพื่อทำ Animatic บน V1 กดแถบ Beat บนไม้บรรทัดเพื่อไปยังจังหวะนั้น
5. เลือกภาพบน Timeline → **Bundle** คลิปเก่าใช้ **Make Bundle** เพื่อสร้างชุดที่แก้ได้ คลิปที่วางจาก Beat มี Bundle แล้ว สามารถรวมเสียงในช่วงภาพที่เลือกไว้พร้อมกันได้ เสียงข้ามช็อตควรอยู่ใน Scene
6. ใน **Media** ลากจาก Library หรือเลือกไฟล์และบทบาท เพิ่มวิดีโอเป็น Picture Take แล้วเลือก Comp ภาพ ใน **Audio** เพิ่ม Dialogue, Voice, Foley, SFX, Ambience หรือ Music เมื่อต้องการแทนเสียงกล้องให้ปิด **Original audio** ใน Media
7. ใน **Prompts** บันทึก revision หรือใช้ข้อความจากช็อตอื่น ตั้งค่ากำกับเฉพาะช็อตได้ ใน **Versions** สั่งเก็บหรือคืนฉบับ และใช้ **New Bundle at playhead** ในช่องว่างบน V1 เพื่อเริ่มกอง Take ใหม่
8. เลือก **Audio → Scene dialogue → shot** หรือ **Radio Play → Send dialogue to a shot** ระบุช่วงและ handles แล้ว **Bounce to Bundle** ตรวจว่า WAV เป็น Guide หรือ Reference ตามสิทธิ์และเปิด **To Shooting** เพื่อปรับสำเนาก่อนเจน การเปิดหน้าจอไม่เสียเครดิต
9. เมื่อกลับ Editing ให้ลอง Split, Trim, Speed และ **Unpack sound** แล้ว Undo/Redo บันทึกและเปิดใหม่ ทดสอบด้วยสำเนาก่อนใช้งานโปรเจกต์จริง การ Restore เวอร์ชันที่มีเสียงหลัง Unpack จะยังเก็บแทร็ก Scene ที่คลายออกมาแล้ว ให้ตรวจการเปิดเสียงทั้งสองทางก่อนมิกซ์

## งานค้างและเกณฑ์ส่งต่อ

- P2 การรับรองเชิงสร้างสรรค์ต้องใช้เสียงคนจริงที่ได้รับอนุญาตและการฟังแบบปิดชื่อวิธีผลิตตาม [Pilot](PILOT.md) การทดสอบโทนเสียงยืนยันเวลา การเลือกช่วงและการแยกเสียงเท่านั้น
- P3.1 สำรวจ Voice Guide, TTS ภาษาไทย, speech-to-speech, lip sync, video-to-audio และ stem separation จากเอกสารผู้ให้บริการ ระบุวัน รุ่น อินพุต ความยาว การรับไฟล์ ราคา ข้อจำกัดและสิทธิ์ แยกโมเดลทำเสียงประกอบวิดีโอออกจากโมเดลสร้าง dialogue และรุ่นที่แยก stem จริง
- P4 ต่อบริบทข้ามช็อตและ Fit the Gap, P5 แลก ProductionPackage กับ PromptPrim, P6 เปิด CLI/Agent ผ่านคำสั่งภายใน, P7–P8 ประกอบงานยาวและส่งแยก stem ดูรายละเอียดใน [ROADMAP](ROADMAP.md) ใช้ลำดับนี้แทนแผนก่อนวันที่ปรับ PRD 0.2

## Prompt สำหรับ Codex Cloud

```text
ทำงานใน repo MediaKie บน main ล่าสุด ตรวจ git status และ git log ก่อน
อ่าน AGENTS.md และ docs/virtual-production/HANDOFF.md, LOG.md, ARCHITECTURE.md และ ROADMAP.md
เริ่มจาก npm ci และ npm run check:sessions ถ้าขาด FFmpeg ให้ตรวจ environment ก่อนสรุปว่าเป็นบั๊ก
รักษา P0–P2 และการอ่านงาน v2.57.0 โดยเฉพาะเสียง Scene ข้าม cut, การป้องกันสื่อทุก version และ Guide ที่ห้ามหลุดเข้า Final
งานต่อไป P3.1 ตรวจโมเดลเสียงจากเอกสารจริง ทำตาราง capability และเสนอการทดสอบแบบ mock
ถ้าไม่มีเครือข่ายให้แยกรายการที่ยังยืนยันไม่ได้ ระบุแหล่งและวันที่สำหรับสิ่งที่ยืนยันได้
ยังไม่มีการอนุมัติค่าใช้จ่ายหรือให้ส่งไฟล์ผู้กำกับไปบริการภายนอกในงานสำรวจนี้
รักษางานผู้อื่น บันทึกการตัดสินใจ คำสั่ง ผลจริง สิ่งที่ยังไม่ได้พิสูจน์ และจุดรับช่วงใหม่ใน LOG และ HANDOFF
```
