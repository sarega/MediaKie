# Kai Media Studio 2.13.4 • ส่งต่อ Desktop Migration และ AVFoundation
23 ธันวาคม 2026 • macOS • main • ฐานก่อนรวมงาน aeae025 • Preview protocol 12

## ข้อความเริ่มเซสชันถัดไป

> อ่านไฟล์นี้ก่อน แล้วตรวจ Git และเวอร์ชันจริงใน Applications ทำ A.5.8 ฝั่ง Mac กับ P4 ต่อจากระบบปัจจุบัน ใช้สำเนาโปรเจกต์ วัด fullscreen ด้วยภาพที่แสดงจริง ตรวจเสียงออกจริง แก้จุดที่ตกเกณฑ์แล้วเดินหน้าถึง P7 เก็บผลแยกตามเครื่องและชนิดสื่อ อย่าประกาศผ่านจาก PTS หรือ mock เพียงอย่างเดียว รักษา Phase A, การยกเลิก selection, Option‑ลาก, fade เสียง, Live Mixer และ Server Only ไว้ พัก Shooting B จนผู้กำกับตรวจรับ Mac ส่วน Windows แยกตรวจ

## ผลตรวจหลัง build จาก 116ea3ae9c0e49d509894554cba0f5bd14bee587

**ทำก่อนงาน P4** ปลดล็อกหน้าจอ Mac และให้หน้าต่างทดสอบอยู่ด้านหน้า รันคำสั่ง --audio-edits ท้ายไฟล์ซ้ำ วันที่ 23 ธ.ค. 2026 รอบหลัง build และรอบแยกอีกครั้งล้มเหลวที่ `Timeout first audio prepare picture once` ก่อนถึงการแก้เสียงทั้งหกครั้ง ขนาด native view 0 × 0 ทั้งสองรอบ ตรวจหลังรอบสองพบ `CGSSessionScreenIsLocked=Yes` ยังไม่ยืนยันสาเหตุ เก็บ log ชั่วคราวที่ /tmp/mk116audio.log และ /tmp/mk116audio-retry.log อย่านับผลจาก 2.13.2 แทนรอบนี้

- [ ] หากยังไม่ผ่าน ให้เก็บ document.hidden, dataset.rect, pts, peaks, สถานะ AVPlayer และ audio output ก่อนและหลัง Play ตรวจเงื่อนไข visible ใน src/components/MacMonitor.tsx และการกลับมาเล่นหลัง lock/unlock ทวนผลคาดหวัง updates=6, jobCount=1, videoOpens=1, tailPlayback, audioOnly และ crossTrackDrag ผ่าน จากนั้นทดสอบ fullscreen จริงอีกชุด เพราะ --audio-edits คืนค่าก่อนเข้าเส้นทาง fullscreen ปกติ
- [x] รอบส่งต่อผ่าน TypeScript, preview contract, mock audio, pairing บน loopback, Rust 4 tests, desktop:prepare, Tauri app build และ --smoke-test --server-only จาก bundle
- [x] ติดตั้ง /Applications/Kai Media Studio.app 2.13.4 ตรวจ codesign --verify --deep --strict และ diff -qr ตรงกับ bundle สำรองรุ่นก่อนบิวด์ซ้ำที่ /private/tmp/KaiMediaBackup.MXiME1NZ/Kai Media Studio.app บนเครื่องเดิมเท่านั้น ระบบอาจล้างได้
- SHA-256 mediakie `a3aa1130383319e947fcbe162a5e9090cc13c7d518e5e81aff522904fd92e014`
- SHA-256 runtime/server.cjs `2112d0aaf958113325e8dc9f2defc3014a83619272ccefb186a434897b90a6ec`

## สิ่งที่รวมในรุ่นนี้

- [x] P1 ตั้งเป้า 24/25/30 fps ใช้เวลา source เลือกเฟรม พร้อมแคช Preview ข้ามการเปิดงาน กรณี fractional FPS อยู่ P6
- [x] P2–P3 มี Live Mixer และ cache ช่วงภาพละ 1 วินาทีบนเส้นทางที่รองรับ ดู [เสียงจำลอง](benchmarks/P2_P3_AUDIO_MOCK_2026_12_22.json) และ [range cache](benchmarks/P3_PREVIEW_2026_12_22.json)
- [x] 2.13.2 แยก A1–A8 ออกจาก picture recipe สลับรายการเสียงระหว่างเล่น ใช้ PCM ช่วงเดิมเมื่อทำได้ รองรับเสียงล้วนและเสียงยาวเกินภาพ [ผล native](benchmarks/AUDIO_EDITS_2026_12_22.json) เปิดภาพหนึ่งครั้ง งานภาพครั้งแรกหนึ่งงาน แก้เสียงหกครั้งไม่มีงานภาพเพิ่ม ตัวเลข 24–47 ms วัดถึงเฟรมถัดไป ไม่ใช่ latency ถึงลำโพง
- [x] 2.13.3 มี Menu Bar, Server Only, login item และ LAN แบบเลือกเปิด พอร์ตภายใน 48361 ส่วน 48362 ใช้ private IPv4 พร้อมรหัสใหม่เมื่อเปิดแชร์ ใช้ workspace เดียวกัน ดู [วิธีใช้](../README.md) หลีกเลี่ยงแก้โปรเจกต์เดียวพร้อมกัน HTTP ไม่มีการเข้ารหัส
- [x] 2.13.4 Option‑ลากสำเนาคลิปตามประเภท V1 ใช้การแทรกและเลื่อนงานตามหลัง เฟดเฉพาะเสียงปรับได้ใน Details และบนคลื่นเสียง 0–5 วินาทีไม่เกินความยาวคลิป Chrome ทดสอบ pointer จำลอง A1→A2, V1→V2, ปฏิเสธภาพลงเสียง, Undo และเฟด ทดสอบ Native mixer กับ FFmpeg ด้วยสัญญาณคงที่ 0.25 เฟด 100 ms ได้ประมาณ 0.125 ที่กึ่งกลางเฟดออก

## ลำดับงานที่ยังเปิด

1. [ ] **A.5.8 Mac และ AVFoundation** เก็บ baseline จากสำเนางานผลิตจริงก่อนเปลี่ยนระบบ แยก direct, native composition, proxy และ WebView fallback บันทึกเหตุผลที่เปลี่ยนเส้นทางใน SequenceEditor.tsx และ src/models/macMonitor.ts ไล่ MacMonitor.tsx → src-tauri/src/monitor.rs → native/monitor.m กับ compositor.m ทดสอบ cold/warm, inline/fullscreen, เปิดซ้ำไม่แก้, seek, scrub และ Trim → Play วัดเวลาถึงเฟรมที่แสดงจริงเทียบ refresh ของจอ, dropped/repeated frames, p50/p95 และเสียง flash/click ที่อุปกรณ์ออก
   - ผลเดิม [A.5](A5_HANDOFF.md) Trim → Play ทันที p95 153 ms ยังเกินเป้า 150 ms ส่วน 141 ms มีเวลาหยุดลาก 200 ms ก่อนปล่อย ต้องแยกผล ทวน 25 fps ที่เคยขาดข้อมูล polling 25 เฟรม และ WebKit ขาวดำ 8.306/255 เทียบเกณฑ์ 8 เก็บ Metal GPU time และ RSS ก่อนตัดสินใจเปลี่ยน backend
2. [ ] **P2–P3 ตรวจรับเพิ่ม** ใช้เสียงออกจริงวัด p95 ≤50 ms ทดสอบสลับอุปกรณ์ ไม่มี output, sync ระยะยาว, lock/undo/reopen และไฟล์เสียขนาดเดิม ทวนตัด/ย้าย/เฟดพร้อม Title, EQ, duck โดยจับจำนวน POST preview และ AVPlayer open เตรียม PCM เฉพาะสื่อใหม่ แบ่งโหลดเมื่อเกิน 512 MiB ปัจจุบัน fallback อาจ render อีก Master Loudness ในโหมด live ใช้ตอน export เท่านั้น ตรวจการเล่นจากช่วงพร้อมใช้โดยไม่รอประกอบ MP4 ทั้งรายการ
3. [ ] **P4** เพิ่มความครอบคลุม native compositor ทีละชุด ตรวจลำดับ 8 ชั้น transform/keyframes, transition, Title ไทย, สีและ alpha เทียบเฟรม Export ที่รอยต่อ ตรวจไม่มีภาพเก่าหลัง seek ไม่มีเสียงซ้ำและไม่มี guide ติด export
4. [ ] **P5** Auto/Full/Half/Quarter, prefetch ตามทิศทาง, ยกเลิกงานเก่าเมื่อ scrub จำกัดหน่วยความจำและแยก cache ตามความละเอียด ทดสอบ 1080p/4K
5. [ ] **P6** rational FPS และ integer ticks ครบ schema, UI, CMTime, sample clock, cache และ FFmpeg ทดสอบ 23.976/29.97/59.94, drop-frame, VFR, 44.1/48 kHz และ migration โปรเจกต์เก่า
6. [ ] **P7** 5/30/120 นาที เพิ่มความจุจาก 8 เป็น 16 แทร็กเสียงก่อนทดสอบ 16 แทร็ก ตรวจ crash recovery, disk full, export MP4/ProRes, drift และการเทียบ NLE บนสื่อเดียวกัน ยังไม่มีผลเทียบ Final Cut, CapCut หรือ Avid
7. [ ] **การใช้งานจริง** ทวน Option‑ลากด้วยเมาส์ Mac รวม V1 ที่มี transition, fade คลิปสั้น, Cmd‑Q, login ใหม่, LAN จากเครื่องที่สองและการชนกันของ revision ทดสอบ upgrade/rollback ด้วยสำเนาข้อมูลและให้ผู้กำกับตรวจรับ Mac ก่อน [Shooting B1–B4](SHOOTING_PLAN.md) รุ่น local ใช้ ad hoc ยังไม่ notarize
8. [ ] **Windows** ใช้ [runbook](DESKTOP_RUNBOOK.md) และ npm run desktop:windows บน Windows จริง ตรวจ NSIS, WebView2, Direct3D/fallback, การย้ายข้อมูลและ rollback ห้ามนำผล Mac ไปนับแทน

## เริ่มตรวจซ้ำ

ดู [P0–P7](EDITOR_P0_P7_HANDOFF.md) สำหรับเกณฑ์ละเอียด และ [แผน Desktop](NATIVE_DESKTOP_A5.md) สำหรับขอบเขต A.5 เก็บรายงานรอบใหม่แยกจากหลักฐานเก่า ระบุ Git SHA ด้วย git rev-parse HEAD ห้ามเขียนทับข้อมูลจริงใน ~/Library/Application Support/studio.mediakie.desktop หรือ data/ ของเว็บ

```sh
git status -sb
git log -3 --oneline
npm run lint
npm run check:sequence
node --import tsx scripts/desktop/check-audio-mock.ts
node --import tsx scripts/desktop/check-sharing.ts
npm run desktop:prepare
cargo test --manifest-path src-tauri/Cargo.toml
node_modules/.bin/tauri build --bundles app
'src-tauri/target/release/bundle/macos/Kai Media Studio.app/Contents/MacOS/mediakie' --smoke-test --server-only
MK_REPORT=/private/tmp/mk-audio-next.json node scripts/desktop/baseline.mjs --editor --preview-fullscreen --expect-native-proxy --audio-edits
```

หาก Chrome เปิดพอร์ตทดสอบไม่ทัน ให้รัน fixture SEQUENCE_EDITOR แยกและเพิ่มเวลารอ startup จาก 6 เป็น 30 วินาทีตามที่ใช้ในรอบ 2.13.4 ตรวจผลจาก log และ exit code แยกจาก build
