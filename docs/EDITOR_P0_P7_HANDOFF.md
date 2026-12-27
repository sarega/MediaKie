# ส่งต่อ Kai Media Studio • งานตัดต่อและ Preview P0–P7

> **27 ธันวาคม 2026** ดู [การแก้ Preview ตอนลาก Playhead ย้อนกลับ](benchmarks/A5_REVERSE_SCRUB.md) สำหรับผลวัดก่อนและหลังแก้ การทดสอบ Snap และข้อจำกัดของ 4K บน Mac

> เริ่มที่ [ส่งต่อ 2.13.4 • Migration และ AVFoundation](MIGRATION_HANDOFF_2_13_4.md) สำหรับคิวงานปัจจุบัน หมายเลข build และ Git ด้านล่างเป็นประวัติตามวันที่

บันทึก 22 ธันวาคม 2026 เวลาไทย • MediaKie บน macOS • เวอร์ชัน 2.13.3 • Preview protocol 12

## รุ่น 2.13.3 • macOS Menu Bar

ติดตั้งใน Applications เทียบไฟล์และตรวจลายเซ็นผ่าน สำรองรุ่นก่อนชั่วคราวที่ /private/tmp/KaiMediaBackup.fowD8ckf

- ดู README หัวข้อ 2.13.3 สำหรับการเปิดแชร์และการปิดแอป ใช้พอร์ต 48361 บน loopback และ 48362 บน private IPv4 เมื่อเปิด LAN เท่านั้น
- ทดสอบ npm run lint, cargo test 4 รายการ, node --import tsx scripts/desktop/check-sharing.ts และแอปที่แพ็กแล้วด้วย --smoke-test --server-only ผ่าน
- ยังไม่ได้ทดสอบข้ามเครื่อง การกด Cmd-Q จริง หรือออกจากระบบแล้ว login ใหม่ ไม่เปิดแชร์และไม่สร้าง login item ให้ผู้ใช้โดยอัตโนมัติ

## รุ่น 2.13.2 • 22 ธันวาคม 2026

ติดตั้งใน /Applications ตรวจลายเซ็นและเทียบไฟล์กับ build ผ่าน สำรอง 2.13.1 ใน /private/tmp/KaiMediaBackup.WFEOmGzj

- Native Live Mixer แยกเสียง A1–A8 ออกจากงานภาพ รองรับเสียงยาวเกินภาพและงานเสียงล้วน ไฟล์ใหม่อาจต้องเตรียม PCM โหมด fallback ยังอาจ render และ Master Loudness ใช้ตอน export ในโหมด live
- ปิดการเลือกข้อความข้ามแทร็ก เอาสีพื้นกรอบเลือกออกและย้ายแถวเมื่อปล่อยเมาส์
- ทดสอบด้วย node scripts/desktop/baseline.mjs --editor --preview-fullscreen --expect-native-proxy --audio-edits ดู [ผลทดสอบ](benchmarks/AUDIO_EDITS_2026_12_22.json) แก้เสียงระหว่างเล่น 6 ครั้ง งานภาพครั้งแรก 1 ครั้ง เปิดภาพ 1 ครั้ง ทดสอบลากด้วย pointer จำลองและตรวจระดับเสียงจาก mixer ยังไม่ได้ฟังผ่านลำโพงจริง

## รุ่น 2.13.1 • 22 ธันวาคม 2026

ติดตั้ง `/Applications/Kai Media Studio.app` รุ่น 2.13.1 จากงาน P2–P3 แล้ว ตรวจเลขรุ่น, `codesign --verify --deep --strict` และ `diff -qr` เทียบทั้ง bundle ผ่าน เป็นการเซ็นแบบ ad-hoc ยังไม่มี notarization ไม่ได้บังคับปิดแอปเดิมที่เปิดอยู่ ต้องเปิดใหม่เพื่อใช้งานรุ่นนี้ สำรอง 2.13.0 ชั่วคราวที่ `/private/tmp/KaiMediaBackup.p4YNJWlL/Kai Media Studio.app` ซึ่งระบบอาจล้างได้

- SHA-256 ของ mediakie ในรุ่นติดตั้ง 2.13.1 คือ `d009e730a6d5c7bfe9076fb6b9f753169f1ed33806ae3c8e8bec477256ff25f0`
- SHA-256 ของ runtime/server.cjs คือ `7664468d13e45e700b2f449ba2947f1704a405539bb3b230b802e12065a96ea0`
- ผล Audio Mock และตัวเลข P3 ด้านล่างมาจาก build ก่อนปรับเลขรุ่น ตรวจ lint, check-audio-mock.ts และ check-preview-contract.ts ซ้ำใน 2.13.1 แล้ว ยังไม่ได้เปิดงานจริงในแอปรุ่นติดตั้ง

## ประวัติสำหรับ Git รุ่น 2.13.0

งาน P0–P2 รวมอยู่ใน commit รุ่น 2.13.0 บน main แล้ว ให้ตรวจด้วย `git log -1 --oneline` และ `git status -sb` ก่อนเริ่ม P3 ข้อมูล HEAD และสถานะไฟล์ด้านล่างบันทึกไว้ก่อนจัดรุ่น ค่า hash ของแอปและผลทดสอบ P2 อ้างถึงแอป 2.12.3 ที่ติดตั้งก่อนปรับเลขเวอร์ชัน การอัปเดต Git ครั้งนี้ไม่ได้แทนที่แอปใน Applications

## ข้อความสำหรับเริ่มเซสชันใหม่

> ทำงานต่อจาก [คิวตรวจรับ A.5.8 และ P4–P7](MIGRATION_HANDOFF_2_13_4.md) โดยรักษา P2–P3 ที่ผ่านชุดทดสอบจำลองแล้ว ตรวจรับด้วยอุปกรณ์จริงแยกต่างหาก

ผู้ใช้ต้องการตัดต่อคลิป AI และภาพจากกล้องหลายเฟรมเรตได้ลื่น เปิดโปรเจกต์เดิมแล้วใช้ Preview เดิม ปรับเสียงระหว่างเล่นได้ และตั้งเป้าเหนือ Final Cut Pro, CapCut และ Avid Media Composer ยังไม่มีผลเทียบโดยตรง ตัวเลขเป้าหมายในเอกสารนี้เป็นข้อเสนอทางวิศวกรรม ให้เก็บหลักฐานเปรียบเทียบก่อนกล่าวอ้าง

## ประวัติก่อน 2.13.0

- ที่ทำงานเดิม `/Users/kaiwankulavadhanothai/Documents/GitHub/MediaKie` บน `main` ณ เวลาบันทึก HEAD `398f2d95602d0b01a66705bdfc8023a958aefe6b` นำหน้า tracking ref ในเครื่อง `origin/main` ที่ `b58a729` อยู่ 4 commits ยังไม่ได้ตรวจ remote สด ลำดับงานคือ `c51d218` → `ec92ebe` → `842db1b` → `398f2d9`
- **สถานะก่อนจัดรุ่น 2.13.0** ตอนนั้น P2 และงานส่งต่อยังไม่ commit และไม่ push มีทั้งไฟล์แก้เดิมและไฟล์ใหม่ที่ Git ยังไม่ติดตาม ห้ามเริ่มด้วย reset, clean หรือ checkout ทับ การ clone จาก remote อย่างเดียวอาจขาดงาน ให้ใช้ working tree เดิม ตรวจ [รายการไฟล์และ SHA-256](benchmarks/P2_WORKTREE_2026_12_22.sha256) จากราก repo ก่อนแก้ รายการครอบคลุมไฟล์ที่เปลี่ยน ณ วันส่งต่อ ยกเว้นตัวรายการและบันทึกหลักนี้ ค่าไม่ตรงให้ดู diff ก่อนตัดสินใจ รายการนี้ใช้ตรวจสอบเท่านั้น
- แอปติดตั้ง `/Applications/Kai Media Studio.app` ตรงกับ `src-tauri/target/release/bundle/macos/Kai Media Studio.app` ตอนตรวจด้วย diff และ codesign เป็น local ad-hoc build ไม่มี notarization แอปเก่าที่เปิดค้างอาจยังทำงาน ให้บันทึกงานก่อนเปิดใหม่ ไม่บังคับปิด
- SHA-256 ของไฟล์ติดตั้ง `Contents/MacOS/mediakie` คือ `126131b6cd62de4bf3834f8e4a5b6ba5e369bf69ef7110d6b9215bde56dc1779` และ `Contents/Resources/runtime/server.cjs` คือ `19ab0a13d35bdf1e6dd35977c9c7d77a875807e38a5e5786c30f5f3c085891f5` เลขเวอร์ชันซ้ำกับรุ่นก่อน จึงควรตรวจไฟล์จริง
- สำเนาแอปก่อน P2 อยู่ที่ `/private/tmp/KaiMediaBackup.q6MJcykZ/Kai Media Studio.app` และก่อนแก้ Selection ที่ `/private/tmp/KaiMediaBackup.zT0p0lZO/Kai Media Studio.app` ทั้งคู่เป็นไฟล์ชั่วคราว อาจหายหลังระบบล้าง temp และไม่มีข้อมูลโปรเจกต์
- ข้อมูลจริงอยู่ที่ `~/Library/Application Support/studio.mediakie.desktop/data` แยกจาก repo ห้ามใช้เป็นปลายทางทดสอบ ห้ามเขียนทับ project, draft, media หรือ credentials ตรวจพื้นที่ก่อนรันงานยาว เหลือประมาณ 8.8 GiB ตอนส่งต่อ ใช้ scratch แยกและย้ายเฉพาะชุดทดสอบไปดิสก์ที่พอ
- อ่าน [AGENTS.md](../AGENTS.md) ก่อนแก้ UI ใช้ ToggleSwitch พร้อม ON/OFF และ SelectionToggle หรือปุ่มไฮไลต์สำหรับเลือกหลายรายการ รักษา keyboard, accessible name และ disabled state
- [A.5](A5_HANDOFF.md) และ [Native Desktop](NATIVE_DESKTOP_A5.md) เป็นประวัติของงานเดิม รวมถึง Shooting Guides, Windows และ Reference Phase B แยกจากหมายเลข P0–P7 ในไฟล์นี้ รักษา guide sync และ export isolation ที่เคยทดสอบไว้

## สิ่งที่เกิดขึ้นและสถานะจริง

| ส่วน | ทำแล้ว | ข้อจำกัดและงานที่ต้องรักษา |
|---|---|---|
| P0 Cache | เก็บคลิป ขั้นประกอบ และผลสำเร็จข้าม restart ตรวจ recipe และไฟล์ สิทธิ์ Export มาก่อน Preview | แคชคลิปและขั้นกลาง 512 MiB/200 รายการ ผลเต็ม 2 GiB/64 รายการ การย้ายต้นฉบับ เปลี่ยน fingerprint, protocol หรือ eviction อาจต้องสร้างใหม่ |
| P0 เสถียรภาพ | เคยพบ FFmpeg ค้างกว่า 12 นาทีตอนเปิด Auto-duck พบไม่สม่ำเสมอ แยกกราฟ duck ออกเป็น float PCM ก่อน final mix และมี watchdog 45 วินาทีใน Preview / 180 วินาทีใน Export เมื่อเวลาเสียงไม่เดิน | ทดสอบซ้ำกับเพลงและบทพูดที่จบคนละเวลา ตรวจ cancel และ cleanup ยังไม่มีหลักฐานว่าหายทุกกรณี |
| P1 เฟรมเรต | แนะนำ FPS จากเวลาคลิปเมื่อ metadata เพียงพอ ใช้ timestamp sampling ทั้ง V1 และ overlay เป้าหมาย 24/25/30 | ต้นทาง 30 ลง 24 ข้ามภาพ 6 ภาพต่อวินาทีได้แม้ PTS ครบ ห้ามเปลี่ยน FPS โครงการเดิมเอง ยังไม่มี optical flow, frame blending หรือ fractional timebase |
| P1 เล่นภาพ | AVPlayerLayer เล่นตรงหรือเล่น proxy 720p งานที่รองรับใช้ AVComposition และ Core Image/Metal เต็มจออ่านเวลา UI ประมาณ 100 ms หลังเริ่มเล่น | ความถี่ UI ไม่ใช่ FPS จอ งานที่มี Title, Auto Match, overlays และเอฟเฟกต์จำนวนมากยังใช้ภาพที่ render แล้ว |
| Selection | รายการ ID เดียวสำหรับ Inspector และคำสั่งแก้ไข เปิดใหม่ว่าง คลิกที่ว่างหรือ Esc ล้าง Cmd/Ctrl สลับได้ถึงศูนย์ Shift จำกัดช่วงตามแทร็ก Alt/Option เลือกสมาชิกเดี่ยวในกลุ่ม | ทดสอบ Delete ตอนว่าง, marquee, คลิปล็อก, ย้ายกลุ่ม, Undo/Redo, สลับโปรเจกต์ คลิกข้ามแทร็กต้องไม่กวาดทุกคลิปที่เวลาเหลื่อมกัน |
| P2 เสียงสด | Native Mac ใช้ AVAudioSourceNode 48 kHz แยกภาพกับเสียง Volume 0–200%, Pan แบบ stereo balance −100 ถึง 100, Mute/Solo ปรับขณะเล่นได้แม้มี Title, EQ และ Auto-duck | ใน Live Mixer รุ่น 2.13.2 ขึ้นไป Normalize Loudness ใช้ตอน Export, WebView ไม่มี native mixer, เปลี่ยน EQ อาจเตรียม PCM ใหม่ แคชเสียง 512 MiB ราว 46 นาทีรวมทุกคลิป เกินงบมีโอกาส fallback |
| P2 ส่งออก | ส่ง Sequence จริงให้ FFmpeg เก็บ audioPan ในข้อมูลและ cache key แก้พารามิเตอร์ pixel format เมื่อต่อ overlay กับ Title | ฟังเทียบกับ Preview เพราะ live ใช้ peak envelope และจำกัดระดับ ±0.95 ส่วน Export ใช้ sidechaincompress และ alimiter |

### หลักฐานที่เก็บไว้

- [ก่อน P2 • protocol 11](benchmarks/EDITOR_PLAYBACK_2026_12_22.json) ตัวอย่างจริง 21 คลิปภาพ 9 คลิปเสียง 1 Title เปิด Auto-duck ต้นฉบับ H.264 854×480 ที่ 30 fps ทดสอบผ่านบริการแยก 24/30 fps ตามลำดับ ใช้เวลา render 25.46/25.50 วินาที คืนแคช 11/15 ms แก้เสียงแบบเดิม 8.36/7.77 วินาที หนึ่งรอบต่อ FPS เวลาแคชไม่รวมเปิด UI หรือรอเฟรมแรก Native seek 200 ครั้ง median 44 ms, p95 82 ms เป็น baseline ก่อน P2
- [P2 สรุป](benchmarks/P2_NATIVE_MIX_2026_12_22.json) และ [รายงานเต็ม](benchmarks/P2_EDITOR_FULL_2026_12_22.json) ใช้ 20 คลิป 2 overlay, Title, เสียง 2 แทร็กพร้อม bass/voice EQ และ duck วัดสัญญาณก่อนลำโพงหลังเปลี่ยนค่า 240 ms ซ้ายสุด ขวา 25% ปิดเสียง และกลางเป็นไปตามคาด `renderJobsAfterMix=1` รวมการเตรียมครั้งแรก ภายหลังสลับ WebView และทดสอบเอฟเฟกต์จึงมีงานอื่นอีก
- เต็มจอ native 24 fps วัด 168 ช่วง PTS ใน 7 วินาที ไม่มีช่วงขาดในตัวอย่างนี้ ยังไม่ได้วัดภาพที่จอจริง ค่า callback สูงสุด 400 ms ในรายงานเป็นของ WebView ให้ตรวจเพิ่มเมื่อพัฒนา fallback
- P2 วงจรเสียงออฟไลน์ทดสอบเพลงลดเหลือ 0.0544 เมื่อเสียงพูดทำงานและคืน 0.25 หลัง Mute เสียงพูด ในโปรเจกต์จริงทดสอบเตรียมเสียง 30 รายการบนสำเนาในหน่วยความจำ ใช้ครั้งแรก 2,257 ms ตรวจซ้ำ 3 ms ตัวเลขนี้ไม่ใช่ latency จากการลาก slider ถึงลำโพง
- [ผล lint, FFmpeg และ production library](benchmarks/P2_CHECKS_2026_12_22.txt) ตรวจ MP4 standard/high, ProRes LT, restart, cancel, pan, EQ, duck, Title และ mixed FPS ผ่าน UI 12 ชุดผ่านก่อน P2 รอบสุดท้ายตรวจเฉพาะ SEQUENCE_EDITOR ซ้ำหลัง P2 เคยมี timeout ใน SHARED_UI และ SEED3D_UI เมื่อรันพร้อม build ให้ตรวจซ้ำแยกหากเกิดอีก

## แผนงานต่อจนถึง P7

### P2–P3 • ตรวจรับด้วยเสียงจำลอง 22 ธ.ค. 2026

[ผลตัวเลขและตัวอย่างรายครั้ง](benchmarks/P2_P3_AUDIO_MOCK_2026_12_22.json) ใช้สำเนา app และข้อมูลชั่วคราว เวอร์ชันยังเป็น 2.13.0 ตรวจ SHA ของไฟล์ใน build จากรายงานเพื่อแยกจากแอปที่ติดตั้ง

- [x] 20 คลิปภาพ 2 overlay, Title, EQ, duck และ 2 แทร็กเสียง ปรับ Pan, Gain, Mute และเปิดเสียงคืน อย่างละ 20 ครั้งทั้ง inline และ fullscreen งาน Render คงที่ 1 งานรวมครั้งแรกทั้งสองรอบ วัดด้วยสัญญาณทดสอบและสถานะของ AVAudioSourceNode ก่อนลำโพง
- [x] วัดจากการส่งค่าเข้า React จนอ่าน peak ใหม่ผ่าน bridge รอบอ่านทุก 24 ms ได้ p95 สูงสุด 52 ms เกินเป้า 50 ms เล็กน้อย รอบอ่านทุก 5 ms ได้ p95 สูงสุด 32 ms การเพิ่มความถี่มีผลต่อความละเอียดการวัดเท่านั้น ไม่มีการเปลี่ยนรอบอ่านค่าขณะใช้งานปกติ สังเกต 168 ช่วง PTS ใน 7 วินาทีที่ 24 fps ต่อโหมด ไม่ขาดในตัวอย่างนี้
- [x] ตรวจ V1/V2/A1/A2 Solo และ Mute ในโมเดล แปลง 44.1 เป็น 48 kHz, EQ, retime, วิดีโอไม่มีเสียง, source หาย, PCM ว่างหรือสั้น และใช้ PCM เดิม 800 ครั้ง ตรวจขนาดก่อนใช้ทั้ง server และ native รวมไฟล์ซ้ำในการคิดงบและ map ครั้งเดียว ทดสอบ seek ที่ตำแหน่ง 30 นาทีและ fade ใน sample loop
- [x] ทดสอบ API คืน 413 เมื่อเกิน 512 MiB แยกจากทดสอบ UI ที่จำลอง 413 ตอนเปิดและระหว่างเล่น มีข้อความแจ้งและเล่นด้วยเสียงที่ render แล้วอัตโนมัติเมื่อกำลังเล่น คำสั่ง unmute ไม่เปิดเสียง AVPlayer ซ้อนกับ Mixer อีก ตรวจซ้ำหลังสลับ Native → WebView → Native แล้วเปลี่ยน EQ ขณะเล่น เกิด 413 หนึ่งครั้ง สร้าง preview เสียงจริงเพิ่มหนึ่งงานและกลับมาเล่นต่อ ชุดตรวจการสลับเส้นทางใช้ timer รอ React เพราะเคยค้างที่ requestAnimationFrame ก่อนวาดครั้งแรก ส่วนชุดวัด PTS ยังใช้ display cadence เดิม
- [x] P3 ทดสอบ 30 นาที 720p 24 fps แก้ Title ที่วินาที 900 หลัง restart ใช้แคช 1,799 ช่วง encode ใหม่ 24 เฟรม ใช้เสียงเดิม ตรวจ PCM ครั้งละ 4 วินาทีที่ 0, 898 และ 1,796 วินาที ตรงทุก sample ก่อนและหลังแก้ Title จุดเริ่มเสียงด้านขวาเกินเกณฑ์ตรวจที่ +1 sample เท่ากันทั้งสามช่วง EQ และ duck ทำงาน ช่วงตรง playhead พร้อมใน 1,217 ms ดึงเฟรมจากไฟล์เสร็จใน 4,474 ms ในรอบนี้
- [x] ผ่าน lint, check:sequence รวม Chrome 12 ชุด, desktop/check.ts, build macOS และ codesign --verify --deep --strict เป็น local ad-hoc build ไม่มี notarization

รันทวนจาก repo หลัง build app ด้วยคำสั่งด้านล่าง ทดสอบ native ทีละรอบเพื่อหลีกเลี่ยงแย่งหน้าต่างและอุปกรณ์เสียง

```sh
node --import tsx scripts/desktop/check-audio-mock.ts
clang -fobjc-arc -fblocks -O2 scripts/desktop/check-mixer.m -framework Foundation -framework AVFoundation -framework CoreMedia -o /tmp/mkp23-mixer
/tmp/mkp23-mixer
MK_DESKTOP_PREVIEW=1 MK_LONG_PREVIEW=1 node --import tsx scripts/check-background-preview.ts
MK_REPORT=/tmp/mk-p23-native.json node scripts/desktop/baseline.mjs --editor --preview-fullscreen --expect-native-proxy --mock-audio
MK_REPORT=/tmp/mk-p23-fine.json node scripts/desktop/baseline.mjs --editor --preview-fullscreen --expect-native-proxy --mock-audio --fine-audio-probe
MK_REPORT=/tmp/mk-p23-round.json node scripts/desktop/baseline.mjs --editor --preview-fullscreen --expect-native-proxy --mock-audio-fallback
```

**ยังต้องตรวจรับบนเครื่องและงานจริง**

- [ ] วัด loopback จาก slider ถึงอุปกรณ์เสียงจริง p95 เป้าหมาย ≤50 ms ตรวจการเปลี่ยนอุปกรณ์ระหว่างเล่น เครื่องไม่มี output และ drift ตลอดงานจริง
- [ ] ตรวจทุกคำสั่ง UI ร่วมกับ lock, undo และ reopen บนสำเนางานจริง ทดสอบ PCM เสียที่ขนาดเท่าเดิม วางแผนแบ่งเสียงเกินงบ ใน Live Mixer รุ่น 2.13.2 ขึ้นไป Normalize Loudness ใช้ตอน Export
- [ ] P3 ยังประกอบ MP4 ให้เสร็จก่อนเปิดเล่น ทดสอบสื่อจริงหลาย codec และหลายชั้นพร้อมวัดเฟรมที่นำเสนอจริงใน P4–P7

### P3 • Render เฉพาะช่วงที่เปลี่ยน

- [ตัวคำนวณและตัว Render](../providers/preview-ranges.ts) แบ่งภาพเป็นช่วง [start,end) ทีละ 1 วินาทีตาม FPS เป้าหมาย จัดช่วงตรง playhead ก่อน รวมงานที่ติดกันสูงสุด 60 วินาทีต่อคำสั่ง FFmpeg ใช้ GOP ปิดและประกอบด้วย stream copy ตรวจจำนวนเฟรมและความยาวก่อนเก็บแคช กรณีเปลี่ยน Title คร่อมวินาทีจะคำนวณใหม่ทั้งสองช่วง
- คีย์แยกชั้น V1 transition กับภาพซ้อน ใช้ตำแหน่งในคลิปจริง ลำดับภาพซ้อน fingerprint ของไฟล์ geometry FPS รุ่น renderer ผล Auto Match และเอฟเฟกต์ การย้ายทำให้ทั้งตำแหน่งเก่าและใหม่เปลี่ยน การขยับทั้งวินาทีอาจใช้ภาพเดิมได้ การแก้ keyframe ทำให้ proxy ของคลิปนั้นและช่วงที่ครอบคลุมคลิปเปลี่ยน ยังไม่ได้แบ่ง proxy ตามคู่ keyframe
- เก็บ ranges แบบ LRU ไม่เกิน 1 GiB หรือ 4,096 รายการผ่าน preview-cache.ts คัดลอกไฟล์ที่ใช้เข้าพื้นที่งานก่อนประกอบ เก็บผลด้วย atomic link/rename ยกเลิกงานเก่าเมื่อได้คำขอใหม่รวมถึง Undo แคชอาจถูกไล่ออกเมื่อเกินงบ งานที่ใช้สื่อใหญ่กว่าแคชอาจต้องสร้าง proxy ใหม่ เมื่อเปลี่ยนจากคีย์ P2 อาจต้องสร้าง Preview รอบแรก
- เสียงใช้กราฟต่อเนื่องตลอด timeline เก็บ AAC แยกไว้ใช้เมื่อแก้ Title ทดสอบ PCM หลัง EQ, duck และ loudnorm แล้วตรงทุก sample ระหว่างก่อนและหลังแก้ Title เส้นทางสำรองเมื่อ range ล้มเหลวคือ full render ตั้ง `MEDIAKIE_FULL_PREVIEW=1` ก่อนเปิด server เพื่อเทียบเส้นทางเดิม แก้ฐานเวลาหลัง concat ก่อน xfade ในเส้นทางเดิมด้วย
- [ผล 30 นาที](benchmarks/P3_PREVIEW_2026_12_22.json) จาก [ชุดทดสอบ](../scripts/check-background-preview.ts) เริ่มด้วย assertion ที่ล้มเหลวก่อนเพิ่มตัวนับ แล้วรัน `MK_LONG_PREVIEW=1 node --import tsx scripts/check-background-preview.ts` บนสื่อสังเคราะห์ 180 คลิปสลับดำขาว Preview 360p ที่ 24 fps แก้ Title ที่วินาที 900 หลัง restart ใช้ 1,799 ช่วงเดิม สร้าง 1 ช่วง 24 เฟรม ไม่มี proxy miss ใช้เสียงเดิม Undo และเปิดใหม่ได้ HTTP 200 อีกชุดเปรียบเทียบ 5.75 วินาทีกับ full render รวม gap, overlay และ crossfade ข้ามขอบ GOP ระยะเวลาเท่ากัน ค่าเฉลี่ยความสว่างแต่ละเฟรมต่างไม่เกิน 5 จาก 255 และ PCM ตรงกัน
- `rangeHits`, `rangeMisses` และ `rangeEncodedFrames` นับเฉพาะ pass ที่แบ่งช่วง ดู `transitionRanges` เมื่อมีสอง pass และ `rangeFallback` เมื่อใช้ทางสำรอง ผลรอบนี้ `firstRangeMs` 1,649 ms จนช่วงที่เลือกพร้อม และ `firstDecodedMs` 4,543 ms จนดึงเฟรมผ่าน API ได้ รวมการรอ job และประกอบ MP4 เต็มไฟล์ ยังไม่ได้เล่นจากช่วงที่เสร็จก่อน ดูผลซ้ำด้วยเสียงสังเคราะห์ 720p ด้านบน ยังไม่ได้วัดภาพแรกบนจอ AVFoundation หรือทดสอบงานจริง 30 นาที

### P4 • GPU compositing หลายชั้น

- [ ] ขยาย [compositor.m](../src-tauri/native/compositor.m) จากทางที่มีอยู่ เพิ่ม layer ordering, opacity, transform/keyframe, transition, Title ภาษาไทยและสีทีละชนิด ให้ planner เลือก live หรือเฉพาะช่วงที่ต้อง bake โดยไม่เปิด player ใหม่ทุก cut
- [ ] ตรวจภาพอ้างอิงจาก Export ที่ขอบคลิปและกลาง transition รวมภาพหมุน แนวตั้ง อัตราส่วนต่างกัน สี alpha และฟอนต์ไทย กำหนด tolerance ก่อนวัด ทดสอบ 8 ชั้นภาพและ 16 แทร็กเสียง แยกจำนวนคลิปจากจำนวน lane ที่ซ้อนจริง ตรวจเพดานปัจจุบันใน TS, Rust และ Objective-C
- [ ] เกณฑ์ผ่านคือ z-order ถูก ไม่มีภาพดำหรือเฟรมเก่าหลัง seek ไม่มีเสียงซ้ำเมื่อสลับ live/cache และ guide ไม่หลุดเข้า Export

### P5 • Adaptive Preview และ Prefetch

- [ ] เพิ่ม Auto / Full / Half / Quarter เฉพาะ Preview ปรับตามเวลา decode, GPU, หน่วยความจำ และ frame deadline ใช้ช่วงหน่วงก่อนเปลี่ยนระดับเพื่อไม่ให้สลับไปมา รักษา playhead และเสียงเดิม
- [ ] เตรียมเฟรมล่วงหน้าตามทิศทางเล่นและ scrub จำกัดงานค้างและ memory ยกเลิกงานนอก viewport เมื่อ zoom หรือ seek แยก cache แต่ละ resolution ไม่กระทบ export
- [ ] วัด 1080p และ 4K ทั้ง cold/warm, inline/fullscreen, ตัดเร็ว, reverse scrub, proxy หาย รายงาน first frame, seek p50/p95, missed frames, peak RSS และ disk เทียบ baseline บนเครื่องเดียวกัน เป้าหมายเสนอ A/V drift ≤1 เฟรมตลอด 30 นาที

### P6 • Timebase และ Timecode ระดับงานโปร

- [ ] ออกแบบ rational FPS และ integer ticks พร้อม conversion ระหว่าง frame, sample, source PTS และ UI รองรับ 24000/1001, 30000/1001, 60000/1001 และ 24/25/30/50/60 ให้ drop-frame เป็นกฎแสดงเลขเวลาที่อัตราที่รองรับ
- [ ] ไล่ schema, validation, ruler, trim, cut, markers, captions/SRT, Shooting references, Rust validators, CMTime, FFmpeg และ cache protocol ทำ migration ที่อ่านของเก่าได้และทดสอบ rollback บนสำเนา
- [ ] ทดสอบนาทีแรก นาทีที่ 10 ชั่วโมงแรก และปลายงาน 2 ชั่วโมง รวม VFR, 44.1/48 kHz และ retime ตรวจ frame → timecode → frame ตรงเดิม ไม่มี drift สะสมหรือแก้จุดตัดเดิมโดยไม่แจ้ง

### P7 • งานยาว ความทนทาน และตรวจรับทั้งโครงการ

- [ ] สร้าง fixture ทำซ้ำได้ 5 นาที, 30 นาที และ 2 ชั่วโมง ครอบคลุม mixed FPS, 4K, 8 ชั้นภาพ, 16 แทร็กเสียง, Title, transitions, EQ, duck, proxy offline และ media relink ใช้สคริปต์เดิมเป็นฐาน เพิ่มกรณี 2 ชั่วโมงและเส้นทาง UI จริง
- [ ] ทดสอบตัดต่อระหว่าง background render, undo/redo, สลับโปรเจกต์, ปิดผิดปกติ, กู้ autosave, พื้นที่ใกล้เต็ม, cancel export, restart แล้วเล่นซ้ำ ตรวจไม่มีงานผู้ใช้หายและไม่มีไฟล์ค้างสะสม ห้ามจำลองความเสียหายบนข้อมูลจริง
- [ ] ตรวจภาพที่นำเสนอจริงและเสียงออกจริงร่วมกับ PTS ตรวจ export MP4/ProRes ทั้งความยาวและ sync รายงานเครื่อง OS จอ Hz พลังงาน สื่อ codec/GOP และสถานะ proxy แยก cold/warm ทำซ้ำอย่างน้อย 20 รอบสำหรับตัวชี้วัดสั้น รายงานจำนวนรอบงานยาวตามจริง
- [ ] เทียบ Final Cut Pro, CapCut และ Avid ด้วยสื่อและงานเดียวกันเมื่อเข้าถึงได้ หากไม่มีแอปหรือลิขสิทธิ์ให้ระบุว่าไม่ได้เทียบ แยกผล macOS จาก Windows ห้ามสรุปข้ามแพลตฟอร์ม
- [ ] รัน regression ทั้งหมด สร้าง release candidate ตรวจ signature และ hash สำรองรุ่นเดิมก่อนติดตั้งตามสิทธิ์ที่ได้รับ ทดสอบเปิดสำเนางานหลังติดตั้ง บันทึกข้อจำกัดและทางย้อนรุ่น เก็บผลแบบตัดข้อมูลส่วนตัวออก ไม่เผยแพร่หรือ push โดยไม่มีคำสั่ง

## แผนที่โค้ด

| ส่วน | ไฟล์หลัก |
|---|---|
| UI และ selection | [SequenceEditor.tsx](../src/components/SequenceEditor.tsx), [ClipValueSlider.tsx](../src/components/ClipValueSlider.tsx), [ทดสอบ UI](../scripts/check-sequence-editor.tsx) |
| Routing, frame sampling และ contract | [timelineClock.ts](../src/models/timelineClock.ts), [directPlayback.ts](../src/models/directPlayback.ts), [macMonitor.ts](../src/models/macMonitor.ts), [sequencePreview.ts](../src/models/sequencePreview.ts) |
| Cache และ Export | [server.ts](../server.ts), [preview-stages.ts](../providers/preview-stages.ts), [preview-cache.ts](../providers/preview-cache.ts), [rendered-preview-cache.ts](../providers/rendered-preview-cache.ts), [timeline-audio.ts](../providers/timeline-audio.ts) |
| เสียงสดและ Native bridge | [realtimeMix.ts](../src/models/realtimeMix.ts), [desktop-audio.ts](../providers/desktop-audio.ts), [MacMonitor.tsx](../src/components/MacMonitor.tsx), [monitor.rs](../src-tauri/src/monitor.rs), [monitor.m](../src-tauri/native/monitor.m), [timeline-mixer.m](../src-tauri/native/timeline-mixer.m) |
| โครงสร้างโปรเจกต์ | [assets.ts](../src/models/assets.ts), [production.ts](../src/models/production.ts), [sequence.ts](../src/models/sequence.ts), [สถาปัตยกรรม](EDITOR_PLAYBACK_ARCHITECTURE.md) |
| ทดสอบ Mac | [baseline.mjs](../scripts/desktop/baseline.mjs), [measure.tsx](../scripts/desktop/measure.tsx), [endurance.ts](../scripts/desktop/endurance.ts), [check-mixer.m](../scripts/desktop/check-mixer.m) |

## คำสั่งสำหรับเซสชันถัดไป

รันจากราก repo ตรวจ SHA ก่อนแก้เท่านั้น เก็บไฟล์ผลใหม่ในโฟลเดอร์แยกเพื่อไม่ทับหลักฐานเดิม

```sh
git status -sb
git log -5 --oneline
git diff --check
# P2_WORKTREE_2026_12_22.sha256 applies only to the historical P2 snapshot
df -h .
npm run lint
npm run check:sequence
node --import tsx scripts/desktop/check.ts
clang -fobjc-arc -fblocks -O2 scripts/desktop/check-mixer.m -framework Foundation -framework AVFoundation -framework CoreMedia -o /tmp/mk-mixer-test
/tmp/mk-mixer-test
npm run desktop:prepare
node scripts/check-production-library.mjs
CARGO_NET_OFFLINE=true CARGO_BUILD_JOBS=3 node_modules/.bin/tauri build --bundles app
codesign --verify --deep --strict 'src-tauri/target/release/bundle/macos/Kai Media Studio.app'
```

หาก Chrome เปิดใน sandbox ไม่ได้ ให้ใช้สิทธิ์ที่เหมาะสมและจัดรันแยกจาก Build สำหรับตรวจเฉพาะ Editor ใช้ `BROWSER_FIXTURE=SEQUENCE_EDITOR npm run check:layers` ถ้า Tauri แจ้ง FSEventStreamStart ให้ตรวจสิทธิ์ file watcher การใช้ Cargo offline ต้องมี dependency ในเครื่องครบ

```sh
reports=$(mktemp -d /private/tmp/kai-editor-reports.XXXXXXXX)
echo "$reports"
MK_REPORT="$reports/transport.json" node scripts/desktop/baseline.mjs --native
MK_REPORT="$reports/editor.json" node scripts/desktop/baseline.mjs --editor --preview-fullscreen --expect-native-proxy
MK_REPORT="$reports/filmstrip.json" node scripts/desktop/baseline.mjs --filmstrip-4k
MK_REPORT="$reports/endurance.json" node scripts/desktop/baseline.mjs --endurance
MK_REPORT="$reports/endurance30.json" node scripts/desktop/baseline.mjs --endurance-30
```

แยกคำสั่ง native transport ออกจาก Editor fullscreen เพราะเลือกคนละ harness สองคำสั่งท้ายใช้เวลานานและต้องตรวจพื้นที่ก่อน สคริปต์ endurance เดิมไม่ได้ครอบคลุม P7 ทั้งหมด หลังทดสอบให้เก็บ JSON ที่ตรวจข้อมูลส่วนตัวแล้วใน docs/benchmarks พร้อมบันทึกเวอร์ชัน วัน และเงื่อนไขทดสอบ

## สมุดบันทึกความคืบหน้า

แก้ตารางนี้และเพิ่มบันทึกผลตามลำดับเวลาเมื่อเปลี่ยนเฟส ระบุสิ่งที่ยังไม่ได้ทดสอบ การผ่าน unit test ไม่ได้ยืนยันว่าแอปใน Applications ถูกอัปเดตแล้ว

| วันที่ | เฟส | สถานะ | หลักฐานและจุดเริ่มครั้งถัดไป |
|---|---|---|---|
| 22 ธ.ค. 2026 | P0–P1 | ติดตั้งบน Mac | เก็บผล protocol 11 เป็นฐาน ตรวจซ้ำเมื่อเปลี่ยนเส้นทางเล่น |
| 22 ธ.ค. 2026 | Selection และ P2 | ติดตั้งและตรวจไฟล์ protocol 12 | ผล Stereo และ Fullscreen ด้านบน ยังไม่วัด latency ถึงลำโพง |
| 22 ธ.ค. 2026 | P3 | ผ่านชุดทดสอบ Render ใน repo | 1,799 hits / 1 miss ที่ 24 fps ดู [ผลทดสอบ](benchmarks/P3_PREVIEW_2026_12_22.json) ทดสอบแอปจริงและโหลดสื่อหนักต่อใน P4–P7 |
| 22 ธ.ค. 2026 | P2–P3 Audio mock | ผ่านชุดตรวจจำลองและ build ใน repo | [หลักฐาน](benchmarks/P2_P3_AUDIO_MOCK_2026_12_22.json) ตรวจลำโพงจริงแยกต่างหาก |
| 22 ธ.ค. 2026 | P2–P3 | ติดตั้ง 2.13.1 | ตรวจไฟล์และลายเซ็นแล้ว รอตรวจใช้งานจริงหลังเปิดแอปใหม่ |
| 24 ธ.ค. 2026 | P4 | ติดตั้ง 2.14.0 บน Mac | Zero-render Metal GPU compositor (8 ชั้น, alpha PNG, gap, rotated video, keyframes, สีครบชุด, Title ไทยเทียบ Export, flash-free swap, live `style` op), `jobCount=0`, 168/168 เฟรมตรง 41.667 ms ดู [AUDIO_EDITS](benchmarks/P4_LIVE_GPU_AUDIO_EDITS_2026_12_24.json) และ [FULLSCREEN](benchmarks/P4_LIVE_GPU_FULLSCREEN_2026_12_24.json) |
| 24 ธ.ค. 2026 | P5 | ติดตั้ง 2.14.0 บน Mac | Preview quality `Auto/Full/Half/Quarter`, hysteresis จาก `mk_gpu_frame_ms`, directional prefetch, 128 MiB GPU cache cap; 4K scaling 1280×720 → 640×360 → 320×180 ดู [P5_P7](benchmarks/P5_P7_VERIFICATION_2026_12_24.json) |
| 24 ธ.ค. 2026 | P6 | ติดตั้ง 2.14.0 บน Mac | Rational FPS ครบ 8 อัตรา (23.976/24/25/29.97/30/50/59.94/60), SMPTE DF/NDF 2 ชม. 0 drift, `CMTime(den,num)`, 44.1/48 kHz, FFmpeg rational export และ migration โปรเจกต์เก่า |
| 24 ธ.ค. 2026 | P7 | ติดตั้ง 2.14.0 บน Mac | ขยาย 16 แทร็กเสียง (A1–A16), ไทม์ไลน์ 4 ชม., ตรวจ 5/30/120 นาที, offline fallback, autosave round-trip, Export MP4/ProRes LT 23.976 (ยังไม่มีผลเทียบ Final Cut/CapCut/Avid บนเครื่องนี้) |

แบบบันทึกแต่ละรอบให้ระบุวันที่, HEAD และไฟล์นอก commit, เครื่องและ Build ที่รันจริง, สิ่งที่เปลี่ยน, คำสั่งและผลต่อกรณี, ลิงก์หลักฐาน, ปัญหาที่ทำซ้ำได้, สถานะติดตั้ง/สำรอง/เผยแพร่ และขั้นแรกของรอบถัดไป
