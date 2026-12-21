# ส่งต่อ Kai Media Studio • 21 ธันวาคม 2026

> **21 ธ.ค. 2026 • ชุดตรวจ cd39c1e บนแอป c978110** [แผนจำลอง 5 นาที](benchmarks/A5_GUIDES.md#five-minute-playback-and-export-isolation--cd39c1e) เล่นต่อเนื่องครบที่ 30 fps ตรวจภาพและเสียงส่งออก 2 วินาทีตรงกันทั้ง 24/25/30 fps ก่อนและหลังเพิ่ม 9 แทร็ก เปิดสำเนาแอปซ้ำแล้วสถานะอยู่ครบ [ภาพย่อ 4K](benchmarks/A5_FILMSTRIP_4K.json) ตรงทั้ง 840 ภาพ โหลดครบช่วงใหม่ p95 724 → 567 ms เมื่อมีแคช 40 ms หลังเพิ่ม decoder threads สูงสุด 4 แอปใน Applications ยังอยู่ที่ d58de66 ยังไม่ผ่าน A.5.8 และยังพัก B

> **ต่อจาก HEAD cf93fbf (21 ธ.ค. รอบถัดมา)** [24 fps](benchmarks/A5_FULL_GUIDES_24.json) เล่นแผนจำลองครบ 5 นาที และ [ฉากจากสื่อที่ผู้กำกับให้](benchmarks/A5_FULL_GUIDES_SCENE.json) เล่นครบ 5 นาทีที่ 30 fps พร้อมสลับโหมด Reference เปลี่ยนตรงทั้งสี่จุด และ waveform บทพูดใน PCM ตรงเวลา ผล [Play/Pause](benchmarks/A5_TRANSPORT.json) หลังเก็บเฟรมที่หยุดอยู่ผ่าน warm p95 43/45 ms แบบ PTS และ [Library recovery](benchmarks/A5_LIBRARY_RECOVERY.json) ผ่านกรณีไฟล์ staging ค้าง WebView ที่มีวิดีโอไกด์ซ้อนกันยังมี motion/dialogue lag หลายร้อย ms 4K filmstrip [streaming](benchmarks/A5_FILMSTRIP_4K_STREAMING.json) 840 ภาพถูก cold first/all p95 305/381 ms เครื่อง Windows ยังรอและ Phase B ยังพัก

## เริ่มที่นี่

จุดอ้างอิงโค้ดของ Mac beta 2.12.3 คือ `d58de66` บน main ในเครื่อง ต่อจาก `f59a14e` เปิดจาก `/Applications/Kai Media Studio.app` ได้จริง ไม่ต้องเริ่มย้ายใหม่ ใช้ Tauri/Rust + React + Node sidecar/FFmpeg และ AVFoundation/Metal บน Mac รักษาทาง WebView และ rendered preview ไว้ ข้อมูลอยู่ที่ `~/Library/Application Support/studio.mediakie.desktop/data` แยกจากเว็บและ Git

ถ้าเปลี่ยนเครื่อง ให้ตรวจว่ามี commit นี้และเอกสารนี้ก่อนเริ่ม งานบันทึกในเครื่องยังไม่ได้ push ใช้ HEAD ล่าสุดที่มีงานนี้ ห้าม reset ย้อนกลับไปจุดอ้างอิง ให้ทดสอบกับสำเนา ไม่ย้ายหรือลบโปรเจกต์จริง

## ประเมินงานที่เหลือ

เป็นการประมาณปริมาณงานเพื่อวางแผน ไม่ใช่จำนวนเทสต์ที่ผ่านหรือเวลาส่งมอบ น้ำหนักสมมติให้ระบบร่วมและงาน Mac 75% เพราะใช้ร่วมกันทั้งสองแพลตฟอร์ม อีก 25% เป็นงานเฉพาะ Windows

| ขอบเขต | เสร็จโดยประมาณ | เหลือ | หลักฐาน |
|---|---:|---:|---|
| ระบบร่วม + Mac สำหรับใช้งานในเครื่อง | 80% | 20% | เปิดแอป ย้ายและกู้ข้อมูล เล่น ตัดต่อ ส่งออกแล้ว เหลือตรวจฉากจริง ประสิทธิภาพ และการติดตั้ง |
| งานเฉพาะ Windows | 20% | 80% | มีชุดทดสอบและแนวทาง build เท่านั้น ยังไม่มีผลจาก Windows จริง |
| A.5 รวม | 65% | 35% | 0.75 × 80 + 0.25 × 20 |

ตัวเลขไม่รวม Phase B และ C หรือการจัดจำหน่ายสาธารณะ ผู้กำกับให้เตรียม Windows ไว้ก่อน ยังไม่ได้ยกเลิกเงื่อนไขตรวจรับทั้งสอง OS ของ A.5.8

## สิ่งที่ทำแล้ว ไม่ต้องทำใหม่

- [Phase A](SHOOTING_PLAN.md) ที่ 7d6b545 มี Shooting, วาง Reference Track, กำหนดช่วงและดูเรฟตาม playhead แล้ว ตรวจ npm run check:shooting รอบนี้ผ่าน เฉพาะ resolver p95 0.076 ms ไม่ใช่เวลาเล่นวิดีโอ
- [การกู้ draft และสลับ session](benchmarks/A5_REAL_UI.json) ผ่านบนสำเนาแอป Mac และข้อมูลจริง ดู [หลักฐาน A.5](NATIVE_DESKTOP_A5.md) สำหรับ seek, mix, export และ recovery
- [รอยต่อสองคลิป](benchmarks/A5_SEAM.md) เดิม WebView มีช่องว่างราว 500 ms ปัจจุบัน Mac เปิด native อัตโนมัติเมื่อมีคลิปหลักอย่างน้อยสองคลิปและรองรับสูตรนั้นแล้ว ผล native วัด PTS ผ่านการ polling จึงเปรียบเป็นเวลาภาพบนจอโดยตรงไม่ได้ แก้วิธีจับเวลาแล้ว ดู [ผลใหม่](benchmarks/A5_MULTI_CUT.json) ตรวจเลขเฟรมถูกทั้ง 20 รอยต่อจาก 4 ไฟล์ สูงสุด 53 ms ที่รอยต่อ
- แก้ภาพล้ำกรอบ 28 จุดด้วย contentLayoutRect และซ่อนพื้นผิวเมื่อเมนูทับ ตรวจ Main edit และ Output ในแอปจริงแล้ว
- Project Manager, Consolidate, Archive/Restore และชื่อจาก prompt อยู่ในบิลด์นี้ ตรวจ 8 โปรเจกต์ไม่พบลิงก์ยืมในรายการที่สแกน การลบต้นทางหลัง Consolidate ทดสอบเฉพาะข้อมูลจำลอง การเปิด Library อาจอัปเดตชื่ออัตโนมัติเดิม อย่าถือว่า metadata ยังเหมือนสำเนาเว็บทุกไบต์

## จุดเริ่มทำต่อจาก cd39c1e

ตรวจว่า HEAD มี cd39c1e ถ้าจะย้ายเครื่องให้ส่งต่อทั้งประวัติ Git ในเครื่องพร้อมเอกสาร เพราะ origin ยังไม่มีงานชุดนี้ ใช้ scripts/desktop/guides.tsx และ scripts/desktop/baseline.mjs วัดซ้ำ โค้ดสร้างรายการไกด์อยู่ใน src/models/macMonitor.ts ส่วนการเล่นอยู่ใน SequenceEditor, ShootingTracks และ MacMonitor

เริ่มข้อ 1 ด้วยฉากครบ 5 นาที ตรวจภาพและเสียงที่ออกจริง รวมถึงภาพในกรอบเมื่อเลื่อนหรือเปิดเมนู ผ่านการเล่นเต็มด้วยสื่อจำลองที่ 30 fps แล้ว เหลือฉากจริงและทดสอบเต็มที่ 24/25 fps ทดสอบย้อนบิลด์ซ้ำได้ด้วย --rollback ตาม DESKTOP_RUNBOOK.md ก่อนติดตั้งบิลด์ใหม่ ตรวจ warning ตอนสลับเซสชันหากพบ timeout ซ้ำ ห้ามลบ draft ผู้ใช้ ทาง WebView ยังต้องตรวจกรณีไกด์วิดีโอซ้อนกัน อย่า seek ทุกเฟรมหรือปรับ playbackRate ซ้ำเพราะเคยทำให้ค้าง

## คิวตรวจรับ A.5

1. ตรวจ git status -sb และ git log -3 --oneline แล้วทำ [ฉากร้านอาหาร 5 นาที](SHOOTING_PRD.md#2-ฉากมาตรฐานสำหรับออกแบบและตรวจรับ) 30 fps บนสำเนา Mac ใช้คลิปคนละไฟล์ ภาพนิ่ง เพลงและบทพูดที่ 02:05 สลับ Editing/Shooting บันทึก เปิดใหม่ ตรวจเฟรมและตำแหน่งไกด์ก่อนและหลัง export บันทึกสิ่งที่ผู้กำกับเห็นและได้ยิน ไม่ยิง API จริง
2. ตรวจภาพและเสียงจริงแยกจาก clock เก็บ cold และ warm แยกกัน [รอบที่มีข้อมูลดิบ](benchmarks/A5_PLAY_RECHECK.json) Trim → Play p95 ล่าสุด 164 ms หลังปลุก status poll เมื่อกด Play ([ผล](benchmarks/A5_PLAY_WAKE.json)) รอบก่อน 166 ms รอบตรวจเมนู 154 ms จาก 20 ครั้ง ยังเกินเป้า 150 ms อย่าลองลด buffer เป็นศูนย์ซ้ำ ผลเดิม 169 ms จึงคง .25 ไว้ ตรวจ Play/Pause ≤100 ms, drift ≤1 เฟรม และกรณี 4× ที่เคยคลาด 38 ms
3. ลดเวลารอภาพย่อช่วงใหม่ใน providers/desktop-tiles.ts ใช้ [ผล 4K เดิม](benchmarks/A5_FILMSTRIP_4K.json) กับ [ผลหลังเพิ่ม threads](benchmarks/A5_FILMSTRIP_4K_T4.json) เป็นฐาน แยกเวลาเห็นภาพแรกกับโหลดครบ viewport ตรวจ RAM/GPU ระหว่าง 30 นาที สี และ fallback เมื่อใช้ native ไม่ได้ ตรวจเหตุผลเลือก native เทียบ wgpu ตาม A.5.1
4. ปิดงาน Mac ด้วย first-run เลือกโฟลเดอร์เก่าและสร้าง workspace ว่าง ตรวจ draft เดิมใน Chrome, upgrade/rollback, กู้การเขียน Library ที่สะดุด และคุณภาพไฟล์ส่งออก บันทึกผลพร้อม commit เครื่อง และไฟล์ทดสอบใน NATIVE_DESKTOP_A5.md
5. [Windows kit](DESKTOP_RUNBOOK.md#windows-test-kit--prepared-awaiting-windows) พร้อมเมื่อมีเครื่อง ใช้ npm run desktop:windows ตรวจแพ็กเกจจริง Direct3D และ fallback แยกผลจาก Mac ห้ามนับว่า Windows ผ่านจากผล Mac
6. ตามแผนปัจจุบันต้องผ่าน A.5.8 ก่อน B1 หากต้องการเร่ง ให้เสนอผู้กำกับตัดสินใจแยกการตรวจรับ Mac ออกจาก Windows หลังฉากจริงผ่าน ยังไม่มีมติเปลี่ยนแผน เมื่อปลดล็อกเริ่ม [B1](SHOOTING_PLAN.md) ตรวจ [model capabilities](SHOOTING_MODELS.md) ด้วย mock ต่อ B2 technical tracks/compiler, B3 snapshot/jobs, B4 inline generation/retake

## คำสั่งตั้งต้นบน Mac

ใช้ [คู่มือ](DESKTOP_RUNBOOK.md) เมื่อจำเป็นต้อง build ใหม่ รันทีละชุดเพื่อเลี่ยงการแย่งทรัพยากร ตั้ง MK_REPORT เพื่อเก็บผลแยกจาก baseline และย้ายผลที่ตรวจแล้วเข้า docs/benchmarks ก่อนส่งต่อ

```sh
git merge-base --is-ancestor cd39c1e HEAD
MK_REPORT=/private/tmp/kai-next-full.json node scripts/desktop/baseline.mjs --full-guides --native
MK_REPORT=/private/tmp/kai-next-export.json node scripts/desktop/accept.mjs --guide-export --guide-ui
MK_REPORT=/private/tmp/kai-next-tiles.json node scripts/desktop/baseline.mjs --filmstrip-4k
MK_REPORT=/private/tmp/kai-next-native.json node scripts/desktop/baseline.mjs --guides --native
MK_REPORT=/private/tmp/kai-next-webview.json node scripts/desktop/baseline.mjs --guides
npm run check:shooting
MK_REPORT=/private/tmp/kai-next-play.json node scripts/desktop/baseline.mjs --editor --profile
MK_REPORT=/private/tmp/kai-next-cut.json node scripts/desktop/baseline.mjs --seam --native
MK_REPORT=/private/tmp/kai-next-ui.json node scripts/desktop/check-real-ui.mjs "/path/to/copied/data/projects/project-id"
```

## ข้อความสำหรับเปิดเซสชันใหม่

> อ่าน docs/A5_HANDOFF.md กับ docs/NATIVE_DESKTOP_A5.md ตรวจ HEAD แล้วเดิน A.5 ต่อจากรายการแรกที่ยังไม่ผ่าน เน้น Mac และฉากจริง 5 นาที เก็บ Windows เป็นชุดทดสอบตามที่ตกลง บันทึกผลและงานค้างก่อนจบ ห้ามเริ่ม Phase B จนผ่านเกณฑ์หรือผู้กำกับปรับลำดับ
