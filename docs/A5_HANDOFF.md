# ส่งต่อ Kai Media Studio • 21 ธันวาคม 2026

> เริ่มที่ [ส่งต่อ 2.13.4 • Migration และ AVFoundation](MIGRATION_HANDOFF_2_13_4.md) สำหรับคิวงานปัจจุบัน หมายเลข build และ Git ด้านล่างเป็นประวัติตามวันที่

> **22 ธันวาคม 2026** งาน Timeline และ Preview ให้เริ่มที่ [บันทึกส่งต่อ P0–P7](EDITOR_P0_P7_HANDOFF.md) ซึ่งระบุ Build ที่ติดตั้ง ผลทดสอบ P2 และงานถัดไปตั้งแต่ P3

> **21 ธ.ค. 2026 • ชุดตรวจ cd39c1e บนแอป c978110** [แผนจำลอง 5 นาที](benchmarks/A5_GUIDES.md#five-minute-playback-and-export-isolation--cd39c1e) เล่นต่อเนื่องครบที่ 30 fps ตรวจภาพและเสียงส่งออก 2 วินาทีตรงกันทั้ง 24/25/30 fps ก่อนและหลังเพิ่ม 9 แทร็ก เปิดสำเนาแอปซ้ำแล้วสถานะอยู่ครบ [ภาพย่อ 4K](benchmarks/A5_FILMSTRIP_4K.json) ตรงทั้ง 840 ภาพ โหลดครบช่วงใหม่ p95 724 → 567 ms เมื่อมีแคช 40 ms หลังเพิ่ม decoder threads สูงสุด 4 แอปใน Applications ยังอยู่ที่ d58de66 ยังไม่ผ่าน A.5.8 และยังพัก B

> **checkpoint 817ee46 ต่อจาก cf93fbf (21 ธ.ค. รอบถัดมา)** [24 fps](benchmarks/A5_FULL_GUIDES_24.json) เล่นแผนจำลองครบ 5 นาที และ [ฉากจากสื่อที่ผู้กำกับให้](benchmarks/A5_FULL_GUIDES_SCENE.json) เล่นครบ 5 นาทีที่ 30 fps และ [25 fps](benchmarks/A5_FULL_GUIDES_SCENE_25.json) พร้อมสลับโหมด Reference เปลี่ยนตรงทั้งสี่จุด และ waveform บทพูดใน PCM ตรงเวลา ผล [Play/Pause](benchmarks/A5_TRANSPORT.json) หลังเก็บเฟรมที่หยุดอยู่ผ่าน warm p95 43/45 ms แบบ PTS และ [Library recovery](benchmarks/A5_LIBRARY_RECOVERY.json) ผ่านกรณีไฟล์ staging ค้าง WebView ที่มีวิดีโอไกด์ซ้อนกันยังมี motion/dialogue lag หลายร้อย ms 4K filmstrip [streaming](benchmarks/A5_FILMSTRIP_4K_STREAMING.json) 840 ภาพถูก cold first/all p95 305/381 ms [export เต็ม 300 s](benchmarks/A5_GUIDE_EXPORT_SCENE_LONG.json) ผ่าน 9,000 เฟรม [A/V pair 4×](benchmarks/A5_AUDIO_PAIR.json) เหลือ 28 ms [first-run Copy](benchmarks/A5_FIRST_RUN_COPY.json) และ [No](benchmarks/A5_FIRST_RUN_EMPTY.json) ผ่านร่วมกับผู้กำกับ เครื่อง Windows ยังรอและ Phase B ยังพัก

> **22 ธ.ค. 2026 • Native multi-video guide sync** ผู้กำกับให้เน้นปิดงาน Sync ของวิดีโอไกด์หลายตัวก่อน และพักความพยายามลด Trim → Play จนกว่าจะกลับมาตรวจอีกครั้ง Native AVFoundation ผสมไกด์เป็นช่องภาพบน clock เดียวกับ audio mix ทดสอบสองและสามไกด์พร้อมกันที่ [24 fps](benchmarks/A5_OVERLAP_GUIDES_NATIVE_24.json), [25 fps](benchmarks/A5_OVERLAP_GUIDES_NATIVE_25.json) และ [30 fps](benchmarks/A5_OVERLAP_GUIDES_NATIVE_30.json) PTS lag สูงสุด 27 ms ทุกชุด ตรวจ source frame labels รวม 1,292 ตัวอย่าง (อนุโลมไม่เกินหนึ่ง source sample เมื่อ fps ต้นทางต่างกับ timeline) ไม่พบผิดเกณฑ์ เสียงไกด์ทั้งสองและบทพูด offline คลาดสูงสุด 21 ms Pause/Seek, Solo/Mute รอบ 25 fps ผ่าน [export isolation](benchmarks/A5_OVERLAP_GUIDES_EXPORT.json) 24/25/30 fps ผ่าน decoded stream hash ก่อน/หลังเพิ่ม 10 tracks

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

ตัวเลขไม่รวม Phase B และ C หรือการจัดจำหน่ายสาธารณะ มติ 21 ธ.ค. 2026 ผู้กำกับอนุมัติแยกการตรวจรับ Mac กับ Windows และเริ่ม B หลังผ่านเกณฑ์ Mac ที่เหลือ Windows ยังมีเกณฑ์ตรวจรับของตัวเอง

## สิ่งที่ทำแล้ว ไม่ต้องทำใหม่

- [Phase A](SHOOTING_PLAN.md) ที่ 7d6b545 มี Shooting, วาง Reference Track, กำหนดช่วงและดูเรฟตาม playhead แล้ว ตรวจ npm run check:shooting รอบนี้ผ่าน เฉพาะ resolver p95 0.076 ms ไม่ใช่เวลาเล่นวิดีโอ
- [การกู้ draft และสลับ session](benchmarks/A5_REAL_UI.json) ผ่านบนสำเนาแอป Mac และข้อมูลจริง ดู [หลักฐาน A.5](NATIVE_DESKTOP_A5.md) สำหรับ seek, mix, export และ recovery
- [รอยต่อสองคลิป](benchmarks/A5_SEAM.md) เดิม WebView มีช่องว่างราว 500 ms ปัจจุบัน Mac เปิด native อัตโนมัติเมื่อมีคลิปหลักอย่างน้อยสองคลิปและรองรับสูตรนั้นแล้ว ผล native วัด PTS ผ่านการ polling จึงเปรียบเป็นเวลาภาพบนจอโดยตรงไม่ได้ แก้วิธีจับเวลาแล้ว ดู [ผลใหม่](benchmarks/A5_MULTI_CUT.json) ตรวจเลขเฟรมถูกทั้ง 20 รอยต่อจาก 4 ไฟล์ สูงสุด 53 ms ที่รอยต่อ
- แก้ภาพล้ำกรอบ 28 จุดด้วย contentLayoutRect และซ่อนพื้นผิวเมื่อเมนูทับ ตรวจ Main edit และ Output ในแอปจริงแล้ว
- Project Manager, Consolidate, Archive/Restore และชื่อจาก prompt อยู่ในบิลด์นี้ ตรวจ 8 โปรเจกต์ไม่พบลิงก์ยืมในรายการที่สแกน การลบต้นทางหลัง Consolidate ทดสอบเฉพาะข้อมูลจำลอง การเปิด Library อาจอัปเดตชื่ออัตโนมัติเดิม อย่าถือว่า metadata ยังเหมือนสำเนาเว็บทุกไบต์

## คิวตรวจรับ A.5 หลัง checkpoint 817ee46

1. ฉากร้านอาหารจากภาพที่ผู้กำกับให้ สร้าง motion กับเพลงและบทพูดในเครื่อง เล่นเต็ม 24/25/30 fps จากสื่อชุดเดียวกันผ่าน รวม [24 fps](benchmarks/A5_FULL_GUIDES_SCENE_24.json) Export 300 s ที่ 30 fps ผ่าน และ export ย่อ 24/25/30 fps ผ่าน คู่ภาพ/เสียงตรวจเทียบ decoded hash พร้อม mode/session recovery มีคำสั่งสร้าง review ZIP ใน DESKTOP_RUNBOOK.md ตรวจ import คืนแล้วโดย sequence และ Shooting ตรงกัน ยังต้องตรวจวิดีโอผลิตจริงและฟัง/ดูที่อุปกรณ์จริง 25 fps มีช่องว่าง polling สูงสุด 25 เฟรม
2. Native warm Play/Pause ผ่าน p95 43/45 ms, cold Play 361 ms จากหนึ่งตัวอย่าง, Trim → Play แบบเปลี่ยน in-point ทันที p95 153 ms รอบล่าสุด (baseline 168 ms) ยังเกิน 150 ms; ปรับ preview ระหว่างลากหัวคลิปแรกแบบ native straight cut แล้ว [ทดสอบ gesture](benchmarks/A5_TRIM_GESTURE_FINAL.json) p95 141 ms จาก baseline 201 ms เมื่อหยุดลากที่จุดใหม่ 200 ms ก่อนปล่อยเมาส์และกด Play ทันที ผลนี้ผ่านเฉพาะเส้นทาง gesture ดังกล่าว ทดลอง buffer 125 ms ได้ [170 ms](benchmarks/A5_PLAY_BUFFER125.json) จึงคืน 250 ms, A/V 4× คู่ flash/click ลดเหลือ 28 ms ผ่าน offline Native Mac ซ้อนไกด์สอง/สามตัวผ่านแล้วตามผล 22 ธ.ค. ส่วน WebView fallback สำหรับไฟล์หรือแพลตฟอร์มที่ไม่รองรับ native ยังต้องตรวจ/แก้แยก
3. 4K filmstrip 840 ภาพผ่าน first/all cold p95 305/381 ms, cache warm viewport 40 ms, mount-to-decode 0 ms ทดสอบ VFR และ cancellation แล้ว [Endurance 30 นาที](benchmarks/A5_ENDURANCE_30.json) ผ่าน 200 seek และ 144,609 PTS samples, RAM/GPU เก็บ 121 จุด สี native เทียบ export ผ่าน ส่วน [WebKit strict ขาวดำ](benchmarks/A5_MIX_STRICT_FINAL.json) คลาด 8.306/255 สูงกว่า 8; [Metal probe](benchmarks/A5_METAL_FINAL.json) hardware p95 78.71 ms และ software requested 139.21 ms (hardware flag ไม่ทราบ) การเปรียบเทียบ wgpu ยังต้องมี prototype ที่วัดบนเครื่องเดียวกัน
4. Mac first-run Yes/No ผ่านกับผู้กำกับ SHA-256 ของ projects และ Shared Library 796 ไฟล์ตรงต้นฉบับ [rollback รอบล่าสุด](benchmarks/A5_MAC_ROLLBACK_FINAL.json) ผ่านสลับบิลด์ 5 ครั้งพร้อมกู้ draft ที่เกิดจากการจำลอง save ล้มเหลว [package](benchmarks/A5_PACKAGE_FINAL.json) ผ่าน และ [desktop export/recovery](benchmarks/A5_EXPORT_FINAL_darwin.json) ผ่าน 5 profiles ทั้ง software/hardware และ ProRes LT [Chrome draft scan](benchmarks/A5_CHROME_DRAFT_SCAN.json) คัดลอกฐาน Session Storage ของ Default ที่มีร่องรอย key เดิม พบ live draft key 0 รายการ ยังไม่ได้เปิด Chrome session เก่าหรือกู้จากไฟล์ประวัติ ตรวจให้เจ้าของยืนยันก่อนติดตั้งทับแอปใน Applications
5. [Windows kit](DESKTOP_RUNBOOK.md#windows-test-kit--prepared-awaiting-windows) รอเครื่อง Windows จริง ใช้ npm run desktop:windows ตรวจแพ็กเกจ Direct3D และ fallback ตามเกณฑ์ A.5.8
6. ยังพัก Phase B จนผ่าน A.5.8 ฝั่ง Mac ตามมติผู้กำกับ 21 ธ.ค. 2026 Windows ตรวจรับแยก ตามแผน [Shooting](SHOOTING_PLAN.md)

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

- เพิ่ม Full screen preview ร่วมทุกเส้นทาง playback (F/Esc), Timeline zoom (⌘/Ctrl + ←/→) และ AVFoundation สำหรับ rendered preview บน Mac. [ผลตรวจของบิลด์](benchmarks/A5_FULLSCREEN_PREVIEW_NATIVE.json) 30 fps native PTS 210 ตัวอย่างเต็มจอห่าง 33.333 ms ต่อเนื่อง พร้อม WebView fallback.
- รุ่นต่อมาใช้ Native เป็นค่าตั้งต้นสำหรับทั้งคลิปเดี่ยวและ Timeline หลายคลิปบน Mac. เอฟเฟกต์ที่ live native ไม่รองรับใช้ rendered preview 720p ผ่าน AVFoundation, ใช้โปรเจกต์เดิมได้ทันที. [ผลตรวจ 720p](benchmarks/A5_FULLSCREEN_PREVIEW_UNIFIED_720P.json).
- เก็บ Live/AVFoundation/Background preview ใน Preview Settings และแก้ Full Screen จอดำจาก rect ของ Export disclosure ที่ปิดอยู่. [ตรวจ app shell จริง](benchmarks/A5_FULLSCREEN_REAL_SHELL_FIX.json) และ [regression](benchmarks/A5_FULLSCREEN_POPUP_REGRESSION.json) ผ่านบน Mac.
- Native Live สำหรับ straight cut; งานผสมหลายแทร็กและ Auto Match ใช้ background rendered preview 720p ที่ reuse ตาม recipe. เปิดไฟล์ที่ render แล้วโดยตรงและลดการอ่านเฟรมระหว่างเล่นเป็นการอ่าน clock ประมาณ 10 Hz. [ไฟล์ preview สำเนาโปรเจกต์จริง 21 คลิป/9 เสียง](benchmarks/A5_CACHED_PREVIEW_PLAYBACK.json) และ [regression 24 fps หลายแทร็ก](benchmarks/A5_COMPLEX_PREVIEW_NATIVE_24.json) ตรวจผ่านระดับ timestamps/transport; รอผู้กำกับตรวจความลื่นของภาพจริงในโปรเจกต์ของตน.
