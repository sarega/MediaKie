# Kai Media Studio 2.13.4 • ส่งต่อ Desktop Migration และ AVFoundation
23 ธันวาคม 2026 • macOS • main • ฐานก่อนรวมงาน aeae025 • Preview protocol 12

## ข้อความเริ่มเซสชันถัดไป

> อ่านไฟล์นี้ก่อน แล้วตรวจ Git และเวอร์ชันจริงใน Applications ทำ A.5.8 ฝั่ง Mac กับ P4 ต่อจากระบบปัจจุบัน ใช้สำเนาโปรเจกต์ วัด fullscreen ด้วยภาพที่แสดงจริง ตรวจเสียงออกจริง แก้จุดที่ตกเกณฑ์แล้วเดินหน้าถึง P7 เก็บผลแยกตามเครื่องและชนิดสื่อ อย่าประกาศผ่านจาก PTS หรือ mock เพียงอย่างเดียว รักษา Phase A, การยกเลิก selection, Option‑ลาก, fade เสียง, Live Mixer และ Server Only ไว้ พัก Shooting B จนผู้กำกับตรวจรับ Mac ส่วน Windows แยกตรวจ

## ผลตรวจหลัง build จาก 116ea3ae9c0e49d509894554cba0f5bd14bee587

**พร้อมเข้างาน P4** รันทวนบน Mac ขณะปลดล็อกหน้าจอที่ `b940251ae68e80e51f04a39e988911d237ebd527` (23 ธ.ค. 2026) ผ่านทั้ง `--audio-edits` และ fullscreen จริง ยืนยันว่ารอบก่อนหน้าที่ขนาด native view เป็น 0 × 0 เกิดจาก `document.hidden === true` ขณะ `CGSSessionScreenIsLocked=Yes` ใน `src/components/MacMonitor.tsx`

- [x] ทดสอบ `--audio-edits` ซ้ำขณะปลดล็อกหน้าจอ ผ่านครบ `updates=6`, `jobCount=1`, `videoOpens=1`, `tailPlayback=true`, `audioOnly=true`, `crossTrackDrag=true` (`editToNextFrameMs`: 24–53 ms) ดู [AUDIO_EDITS_2026_12_23.json](benchmarks/AUDIO_EDITS_2026_12_23.json)
- [x] ทดสอบ fullscreen จริง (`--editor --preview-fullscreen --expect-native-proxy`) ผ่านครบ `nativeInlinePtsDelta` และ `nativeFullscreenPtsDelta` median/p95 = 41.667 ms (24 fps), `droppedFrames=0`, `renderJobsAfterMix=1`, `nativePlaybackKeptThroughFullscreen=true`, `directNativeFullscreenButton=true`, `clockOnlyPlayback=true`, popup show/hide ผ่าน ดู [FULLSCREEN_2_13_4_2026_12_23.json](benchmarks/FULLSCREEN_2_13_4_2026_12_23.json)
- [x] รอบส่งต่อผ่าน TypeScript, preview contract, mock audio, pairing บน loopback, Rust 4 tests, desktop:prepare, Tauri app build และ --smoke-test --server-only จาก bundle
- [x] ติดตั้ง `/Applications/Kai Media Studio.app` **2.14.0** (P4–P7) ตรวจ `codesign --verify --deep --strict` และ `diff -qr` ตรงกับ bundle แล้ว สำรอง 2.13.4 ไว้ที่ `/private/tmp/KaiMediaBackup.5pvAk7G3/Kai Media Studio.app`
- SHA-256 `mediakie` (2.14.0): `a9165285683ec3b4489e41fbb9a8ef073704a1226aed5467acf073ead2c953f6`
- SHA-256 `runtime/server.cjs` (2.14.0): `2212db345d46ae849a25157dc614af4273498ef852d94891e2b7e77e5fd61e96`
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
3. [x] **P4** ขยาย native Metal/Core Image GPU compositor (`src-tauri/native/compositor.m`, `monitor.m`, `monitor.rs`, `macMonitor.ts`, `directPlayback.ts`, `MacMonitor.tsx`, `SequenceEditor.tsx`) รองรับ 8 ชั้น z-order, alpha PNG/รูปนิ่ง, ช่องว่าง (gap), วิดีโอหมุน/แนวตั้ง (`preferredTransform`), Keyframes/Motion, สีครบชุด (`temperature/tint/hue/vignette/sharpen/grain`), **Title ภาษาไทยด้วย AppKit/CoreGraphics เทียบ Export**, สลับคลิปไร้จอดำ (reuse `AVPlayerLayer`) และคำสั่ง `style` อัปเดตสดบน GPU โดยไม่สร้าง `AVComposition` ใหม่
   - ผลตรวจ P4 (24 ธ.ค. 2026): `scripts/desktop/check-p4-compositor.ts` ผ่านครบทุกกรณีบน Metal GPU; `--audio-edits` ผ่านโดย `jobCount=0` ([P4_LIVE_GPU_AUDIO_EDITS_2026_12_24.json](benchmarks/P4_LIVE_GPU_AUDIO_EDITS_2026_12_24.json)); `--preview-fullscreen` 20 คลิป + 2 overlays + Title + EQ + ducking เล่นสดบน GPU โดย `jobCount=0`, `nativeInlinePtsDelta` และ `nativeFullscreenPtsDelta` median/p95/max = `41.667 ms` ครบ 168 เฟรม, `droppedFrames=0` ([P4_LIVE_GPU_FULLSCREEN_2026_12_24.json](benchmarks/P4_LIVE_GPU_FULLSCREEN_2026_12_24.json))
4. [x] **P5** เพิ่มตัวเลือกความละเอียด Preview `Auto / Full / Half / Quarter` (`src/models/previewQuality.ts`, เมนู Preview Settings ใน `SequenceEditor.tsx`, `MacMonitor.tsx`, `compositor.m`, `monitor.m`), `AdaptiveQualityController` แบบ hysteresis จากเวลาเฟรม Metal GPU จริง (`mk_gpu_frame_ms`), directional prefetch + ปรับ `preferredForwardBufferDuration` ตอน scrub เร็ว, และจำกัดแคชภาพ/Title บน GPU 128 MiB โดยไม่กระทบ Export ผล 4K บน Metal GPU: `full 1280×720` (210.21 ms cold), `half 640×360` (42.03 ms), `quarter 320×180` (10.18 ms) ดู [P5_P7_VERIFICATION_2026_12_24.json](benchmarks/P5_P7_VERIFICATION_2026_12_24.json)
5. [x] **P6** เพิ่ม rational FPS และ integer ticks (`src/models/timebase.ts`) ครบ 8 อัตรา `23.976` (`24000/1001`), `24`, `25`, `29.97` (`30000/1001`), `30`, `50`, `59.94` (`60000/1001`), `60` ครบ schema (`assets.ts`, `production.ts`), UI (dropdown FPS + Drop-Frame TC toggle), `CMTime(fpsDen, fpsNum)` ใน `compositor.m`, sample clock 44.1/48 kHz, และ FFmpeg rational `-r`/`fps=` ใน `timelineClock.ts` และ `production-export.ts` ทดสอบ round-trip `frame → timecode → frame` ที่ 1 นาที, 10 นาที, 1 ชั่วโมง และ 2 ชั่วโมงครบทั้ง DF/NDF 0 drift และ migration โปรเจกต์เก่า 24/25/30
6. [x] **P7** ขยายความจุแทร็กเสียงจาก 8 เป็น **16 แทร็ก (A1–A16)** และขยาย validation ไทม์ไลน์เป็น 4 ชั่วโมง (`sequence.ts`, `production.ts`, `SequenceEditor.tsx`), ทดสอบงานยาว 5 / 30 / 120 นาที (8 ชั้นภาพ + 16 แทร็กเสียง + Title + EQ + ducking + 23.976/29.97 DF), offline media fallback, crash/autosave JSON round-trip และ Export จริง MP4 + ProRes LT ที่ `24000/1001` ผ่านครบ (`scripts/desktop/check-p5-p7.ts`); หมายเหตุ: ยังไม่มีการเทียบเครื่องคู่ขนานกับ Final Cut / CapCut / Avid บนเครื่องนี้ (ไม่มีแอป/ลิขสิทธิ์ในชุดทดสอบอัตโนมัติ)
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
