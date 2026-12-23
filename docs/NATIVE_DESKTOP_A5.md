# Kai Media Studio • Phase A.5 — Standalone Desktop และ Native Video Engine

> เริ่มที่ [ส่งต่อ 2.13.4 • Migration และ AVFoundation](MIGRATION_HANDOFF_2_13_4.md) สำหรับคิวงานปัจจุบัน หมายเลข build และ Git ด้านล่างเป็นประวัติตามวันที่

> **22 ธันวาคม 2026** งาน Timeline และ Preview ให้เริ่มที่ [บันทึกส่งต่อ P0–P7](EDITOR_P0_P7_HANDOFF.md) ซึ่งระบุ Build ที่ติดตั้ง ผลทดสอบ P2 และงานถัดไปตั้งแต่ P3

> **21 ธ.ค. 2026 • ชุดตรวจ cd39c1e บนแอป c978110** [แผนจำลอง 5 นาที](benchmarks/A5_GUIDES.md#five-minute-playback-and-export-isolation--cd39c1e) เล่นต่อเนื่องครบที่ 30 fps ตรวจภาพและเสียงส่งออก 2 วินาทีตรงกันทั้ง 24/25/30 fps ก่อนและหลังเพิ่ม 9 แทร็ก เปิดสำเนาแอปซ้ำแล้วสถานะอยู่ครบ [ภาพย่อ 4K](benchmarks/A5_FILMSTRIP_4K.json) ตรงทั้ง 840 ภาพ โหลดครบช่วงใหม่ p95 724 ms เมื่อมีแคช 41 ms แอปใน Applications ยังอยู่ที่ d58de66 ยังไม่ผ่าน A.5.8 และยังพัก B

> **21 ธันวาคม 2026** เริ่มที่ [บันทึกส่งต่อ A.5](A5_HANDOFF.md) สำหรับสถานะล่าสุด จุดอ้างอิงโค้ด d58de66 งานค้าง และเงื่อนไขกลับไปทำ Reference Track ระยะ B

20 ธันวาคม 2026 • แผนที่ตกลงแล้ว • **กำลังทำ A.5 • มี Mac beta ในเครื่อง • พัก B** • A5 หมายถึง A.5 ในเอกสารนี้

## เริ่มเซสชันถัดไปตรงนี้

> อ่าน [คู่มือ build และย้ายข้อมูล](DESKTOP_RUNBOOK.md) และ [ผลวัดพร้อมข้อมูลดิบ](benchmarks/A5_BASELINE.md) ก่อน เริ่มจาก git status -sb และตรวจการเปลี่ยนแปลงหลัง d58de66 ผู้กำกับให้เตรียมชุด Windows ไว้ก่อน ติดตั้ง /Applications/Kai Media Studio.app แล้ว ใช้ identifier เดิม studio.mediakie.desktop และข้อมูลที่คัดลอกไว้ 8 โปรเจกต์ เก็บต้นฉบับไว้ครบ ห้ามนำผลวัดใน Chrome หรือเฉพาะ decoder มาแทนผลใน Mac app

| ระยะ | หลักฐานล่าสุด | ยังต้องทำ |
|---|---|---|
| A.5.0 | วัด Chrome กับข้อมูลสังเคราะห์ 30 วินาทีและซูม layout 5 และ 30 นาที มีชุดตรวจเวลาและเลขเฟรม 24/25/30, VFR และ 4K บน Mac | ฉากจริง ไฟล์จากโมเดลและกล้องหลายต้นทาง |
| A.5.1 | VideoToolbox → Metal แบบ offscreen, ตัวเลือก AVPlayerLayer ผ่าน Rust และ WebView | เทียบ wgpu, ตรวจการแสดงผลจริงและ copy ภายใน |
| A.5.2 | สร้าง Tauri app พร้อม Node/FFmpeg, lock, session เฉพาะแอป, มีตัวเลือกคัดลอกตอนเปิดครั้งแรกพร้อม checksum ชุดทดสอบยืนยันว่า Project Archives และสถานะ Default Project ถูกคัดลอกด้วย เปิดแอปที่ติดตั้งกับโปรเจกต์จริงและสลับ Editing/Shooting แล้ว ทดสอบ named Sequence ผ่าน packaged sidecar กับสำเนาโปรเจกต์จริง 2 และ 5 คลิป; [สำเนา Mac app](benchmarks/A5_REAL_UI.json) สร้างและสลับเซสชันผ่าน UI พร้อมเปิดใหม่ 4 ครั้งและกู้ draft หลังจำลองการบันทึกล้มเหลว | ตรวจ first-run folder picker และ browser draft จากเว็บเดิมด้วยผู้ใช้จริง, เครื่อง Windows |
| A.5.3–4 | จำกัด decoder ที่ใช้งาน, pre-roll, รวมคิวภาพย่อใกล้กันตาม viewport, ลง cache แยกภาพหยาบและภาพตรงเวลา ตรวจเลขเฟรมในภาพ 200 จุดผ่าน [ชุดสังเคราะห์](benchmarks/A5_CODECS.json) | [ภาพย่อ](benchmarks/A5_FILMSTRIP.json) ถูก 840 จุด โหลดครบ p95 230 ms ต้องเร่งภาพแรก, 4K และตรวจ RAM/GPU รวม |
| A.5.5–6 | Live เปิดเริ่มต้น, AVFoundation β เปิดอัตโนมัติบน Mac เมื่อรองรับและมีคลิปหลักอย่างน้อยสองคลิป ใช้ AVPlayerLayer สำหรับคลิปเรียงและ Metal สำหรับชั้นภาพที่รองรับพร้อมผสมเสียง มี WebView และ FFmpeg สำรอง ตรวจเทียบ export [7 กรณี 40 จุด](benchmarks/A5_MIX.json) | [เล่นครบ 5 นาทีและ seek 30 นาที](benchmarks/A5_ENDURANCE.json) แล้ว ตรวจเฉลี่ยสีครบเฟรม 2,304 บริเวณต่อเฟรมแล้ว ยังต้องตรวจสีขาวดำใน WebKit เสียงจริง drift และเร่ง Play จาก p95 166 ms ในรอบล่าสุดให้ถึง 150 ms |
| A.5.7 | [MP4 Standard/High, VideoToolbox และ ProRes LT](benchmarks/A5_EXPORT_darwin.json) ผ่านบน Mac ตรวจยกเลิก ปิดปกติ และหยุดโปรเซสระหว่างสร้างคลิป เปิดใหม่แล้วสั่งส่งออกซ้ำได้ 60 เฟรม | ตรวจกรณีไฟดับระหว่างบันทึก Library คุณภาพระดับโปรดักชัน และ Windows |
| A.5.8 | Mac arm64 ad hoc, [ชุด Windows](../scripts/desktop/windows.ps1) | Windows ยังไม่ build หรือทดสอบ, upgrade/rollback เครื่องจริง, ลงนามเผยแพร่และตรวจรับกับผู้กำกับ |

### เปิดครั้งแรกและย้ายงานบน Mac

- ชุดทดสอบ Rust เปิดพื้นที่ใหม่ด้วยตัวเลือก No และตรวจ Default Project ผ่าน API และไฟล์จริง ตัวเลือก Cancel ไม่เริ่มนำเข้า เมื่อมีข้อมูลแล้วจะข้ามคำถามและป้องกันการเขียนทับ
- ตัวเลือก Yes รับโฟลเดอร์ data, โฟลเดอร์ที่มี data หรือ projects แล้วแสดงต้นทางก่อนยืนยัน หากเลือกผิดกด OK เพื่อกลับไปเลือกใหม่ได้ CLI ยังคงรับเฉพาะตำแหน่ง data โดยตรง ยังต้องตรวจหน้าต่างเลือกโฟลเดอร์ด้วยผู้ใช้จริง ไม่ทราบแน่ชัดว่าครั้งก่อนเลือกผิดตำแหน่งหรือ macOS จำกัดการอ่าน
- [ผลคลิปจริงหนึ่งไฟล์ไม่มีเสียง](benchmarks/A5_MATERIAL.json) ในสำเนาแอปก่อนปรับตัวเลือกโฟลเดอร์ Play ถึงเวลาเฟรมเดินหน้า p95 92 ms จาก 20 ครั้ง ยังต้องตรวจฉากจริงหลายไฟล์พร้อมเสียง

### ผลรอบล่าสุด 20–21 ธันวาคม 2026

- ใช้ [Mac UI acceptance harness](../scripts/desktop/check-real-ui.mjs) กับสำเนา packaged app และโปรเจกต์เดิม 2 คลิปในพื้นที่ชั่วคราว ผล [A5_REAL_UI.json](benchmarks/A5_REAL_UI.json): host นำเข้าโปรเจกต์, UI สร้าง edit session ว่าง, autosave, เปิดใหม่เห็น session, สลับกลับ Main edit ที่ยังมี 2 คลิป, เปิดใหม่เห็นผลเดิม จากนั้นเปลี่ยนชื่อผ่าน UI โดยจำลอง PUT save ล้มเหลว เปิดใหม่ที่พอร์ตเดิมแล้วเห็น unsaved draft กลับมา ขณะที่ไฟล์โปรเจกต์ยังเป็นชื่อเดิม ปิดและเปิดแอปรวม 5 ครั้ง; SHA-256 ของ production metadata ต้นฉบับไม่เปลี่ยน ผลนี้ยังไม่แทนการตรวจเลือกโฟลเดอร์ครั้งแรกและการย้าย draft จาก Chrome profile เดิม
- ใช้ [ชุดตรวจสำเนาโปรเจกต์จริง](../scripts/desktop/check-real-workspace.mjs) กับโปรเจกต์เดิม 2 คลิปและ 5 คลิปในพื้นที่ชั่วคราว แต่ละชุดนำเข้าผ่านตัวตรวจย้ายข้อมูล เปิด packaged Node sidecar, สร้าง named session ว่าง, บันทึก, ปิด/เปิดบริการใหม่, สลับกลับ Main edit, บันทึกและเปิดบริการอีกครั้ง ผลผ่านทั้งสองชุดและ SHA-256 ของ `production.json` ต้นฉบับไม่เปลี่ยน เป็นหลักฐานฝั่ง service/storage แยกจากการตรวจ UI ด้านบน
- ชุด 2 คลิปพบภาพ Library หนึ่งรายการที่ metadata อ้างถึงแต่ไฟล์ขาดใน workspace desktop ไฟล์ต้นฉบับเว็บยังมีอยู่ จึงคัดลอกเฉพาะไฟล์ที่ปลายทางไม่มีด้วยไฟล์ชั่วคราวและตรวจ SHA-256 ตรงกัน ก่อนรันทดสอบซ้ำจนผ่าน ตรวจรายการ asset ของทั้ง 8 โปรเจกต์หลังซ่อมพบไฟล์ขาด 0 รายการ และ `production.json` ของ desktop ตรงกับต้นฉบับทั้ง 8 โปรเจกต์ ไม่มีการเปลี่ยน metadata หรือคลิปของผู้ใช้
- รัน `MK_REPORT=/private/tmp/mediakie-a5-play-current.json node scripts/desktop/baseline.mjs --editor --profile` กับ Mac bundle ปัจจุบันในสำเนาแยก ได้ [20 รอบ](benchmarks/A5_PLAY_RECHECK.json): Trim → Play ถึง PTS เดิน p95 166 ms, edit → frame p95 199 ms, native Play p95 157.227 ms ค่ามากสุด 1,177 ms ของรอบแรกไม่ถูกรวมใน p95 ของตัวอย่าง 20 ค่า การทดลองตั้ง `preferredForwardBufferDuration=0` และ build ใหม่ได้ [p95 169 ms](benchmarks/A5_PLAY_BUFFER_ZERO.json) จึงคืนค่า `.25` และ build bundle กลับให้ตรงกับ source แล้ว ตรวจ `codesign --verify --deep --strict` ผ่าน ผลนี้วัด PTS ใน WebView ไม่ใช่แสงบนจอหรือเสียงจริง และยังไม่ผ่านเป้า 150 ms การรันใน sandbox ครั้งแรกถูก AppKit หยุดก่อนเปิดหน้าต่าง; รันใหม่ในสิทธิ์ GUI แล้วได้ข้อมูลครบ
- เปิด `/Applications/Kai Media Studio.app` ผ่าน UI ของ macOS: bundle name `Kai Media Studio`, identifier `studio.mediakie.desktop`, ขนาดบนดิสก์ 167M หน้า Home เห็น 8 โปรเจกต์ที่ย้ายไว้ เปิด Video Editor ในโปรเจกต์เดิม พบ Main edit ที่มี 2 คลิปและ Session bin; สลับ Shooting แล้วเห็น Reference preview, Session duration 300 s และปุ่มสร้าง Reference track จากนั้นสลับกลับ Editing ยังเห็น 2 คลิป เมนูเซสชันมี `+ New edit`, `+ New shooting`, Rename session ตรวจแบบอ่านอย่างเดียว ไม่ได้สร้างหรือเปลี่ยน Sequence, ไม่ได้กด Generate, ไม่ได้ทดสอบ save/reopen หรือการเล่นภาพและเสียงจริง
- [ผลวัด 4K และเสียง](benchmarks/A5_BASELINE.md#repeated-source-timing-and-audio--m1) ผ่าน 200 จุดรวม 4K p95 76 ms กับคลิปจำลองที่ใช้ซ้ำ ตรวจเสียงผ่านการผสมแบบ offline แล้วทั้ง 11 กรณีรวม 300 จังหวะใน 5 นาที ภาพกับเสียงที่ 4× ยังมีบางคู่ห่าง 38 ms
- แอป Mac อยู่ที่ src-tauri/target/release/bundle/macos/Kai Media Studio.app ใช้ Live เป็นค่าเริ่มต้น AVFoundation β เปิดอัตโนมัติในไทม์ไลน์หลายคลิปที่รองรับ ยังรอตรวจฉากจริง การกด Play ให้ถึงเป้า จอและเสียงจริง และ Windows ตามแผนด้านล่าง

### ต่อจาก cf93fbf • ฉากจากสื่อจริงและ transport

- [24 fps](benchmarks/A5_FULL_GUIDES_24.json), แผนจำลอง 5 นาทีบน Mac M1: เล่นครบ 300 s, 7,200 การสังเกตหัวอ่าน, ไม่มีภาพนิ่งโหลดไม่ครบ, motion PTS p95 25 ms สูงสุด 27 ms, cue tone offline เริ่มช้า 3 ms และจบช้า 1 ms
- ผู้กำกับให้ภาพบุคคลสองภาพและภาพร้านหนึ่งภาพจากโฟลเดอร์ Media ต้นฉบับ JPEG ใช้นามสกุล PNG จึง normalize เฉพาะสำเนา ใช้ crop เป็นตัวแทนตัวละครที่สามและมุม B สร้างวิดีโอ pan/zoom คนละไฟล์ เพลงและบทพูด Thai TTS ในเครื่องเพื่อทดสอบ A.5 โดยไม่มีคำขอ API สร้างสื่อ [ผลฉาก 30 fps](benchmarks/A5_FULL_GUIDES_SCENE.json): 300.334 s, สลับ Editing/Shooting รักษาตำแหน่ง 01:54, จุดเปลี่ยน Reference ตรงเฟรม, 300 ตัวอย่างภาพไกด์ถูกสี marker ทั้งหมด, p95 26 ms สูงสุด 27 ms, waveform ของบทพูดเทียบ PCM mix offset 0 ms correlation 0.9589 และพบเสียง bed ตั้งแต่ต้นและปลายแผน มีช่วงการสังเกตหัวอ่านห่างสูงสุด 2 เฟรม (polling) ยังต้องให้ผู้กำกับตรวจฉากจากวิดีโอและเสียงผลิตจริงบนจอและลำโพง
- [25 fps จากสื่อชุดเดียวกัน](benchmarks/A5_FULL_GUIDES_SCENE_25.json): เล่นครบ 300.762 s, สลับโหมดและ reference ทั้งสี่จุดตรงเฟรม, motion 250 ตัวอย่างถูกทั้งหมด, p95 26 ms สูงสุด 27 ms, waveform offset 0 ms correlation 0.9589; ตัว poll สังเกต 7,369 ครั้งและข้ามสูงสุด 25 เฟรมหนึ่งช่วง จึงยังต้องแยกการสังเกตบนจอและ dropped frames
- [Export scene](benchmarks/A5_GUIDE_EXPORT_SCENE.json) จากไฟล์เคลื่อนไหวคนละต้นทางและเพลง bed ใน Edit: 2 s ที่ 24/25/30 fps มี 48/50/60 เฟรม ภาพและเสียง decoded SHA-256 ตรงกันก่อน/หลังเพิ่ม 9 แทร็ก reference และ preview job เดิมยังใช้ได้ packaged UI เปิดใหม่ 2 ครั้ง สลับโหมด 6 ครั้ง กู้สถานะ Mute และตรวจ plan กับคลิปเดิมตรงกัน
- WebView เมื่อ Native guides เปิดแต่มีวิดีโอซ้อนกัน [ผลเดิม](benchmarks/A5_OVERLAP_GUIDES_INITIAL.json): ทั้งสองวิดีโอเดินพร้อมกัน 120 ครั้ง แต่ motion p95 292 ms, dialogue 415 ms; การแก้ startup seek ครั้งเดียวและ [silent preroll](benchmarks/A5_OVERLAP_GUIDES_PREROLL.json) ไม่ลดความคลาดตามเกณฑ์ จึงคืนพฤติกรรมเดิมไว้ กรณีนี้ยังไม่ผ่าน
- กด Pause ใน Mac native monitor เดิม seek กลับไปเวลาที่ poll ล่าสุดและทำให้ทั้ง Pause กับ Play รอบถัดไปช้า ปรับให้หยุดบน native frame และอัปเดตตำแหน่งจริง คงการ seek ที่ผู้ใช้ร้องขอ พร้อมติดตามรุ่นคำสั่งเพื่อไม่ให้ผลเก่าทับคำขอใหม่ [ก่อน](benchmarks/A5_TRANSPORT_INITIAL.json) warm Play/Pause p95 144/127 ms [หลัง](benchmarks/A5_TRANSPORT.json) 43/45 ms จาก 20 รอบและตรวจ seek ระหว่างเล่นไป 12 s คงเฟรมได้ ผลนี้เป็น native PTS และ clock, ไม่ใช่การวัดแสง/เสียงภายนอก [Trim → Play รอบบิลด์ใหม่](benchmarks/A5_PLAY_PAUSE_HOLD.json) p95 167 ms จาก 20 ครั้ง ยังสูงกว่าเป้า 150 ms แม้ transport ปกติผ่าน
- [ทดสอบ A/V pair ใหม่](benchmarks/A5_AUDIO_PAIR.json) ตรวจระยะระหว่างภาพ flash กับเสียง click จริงทั้ง native PCM และ FFmpeg export เพิ่มจากการเทียบกับเวลาเป้าหมายแยกกัน ปรับหน้าต่างวิเคราะห์ของ atempo ที่ rate >2 ด้วย sample-clock retag และคืน 48 kHz ก่อน mix พร้อมแยก cache รุ่นสำหรับ rate นี้ ผล 4× คู่ภาพ/เสียงสูงสุด 28 ms (เดิม 38 ms), audio ตรง schedule สูงสุด 11 ms, native/export ต่างกัน 1 ms และโทน 440 Hz ยังวัดได้ 440 Hz ทุก 11 กรณีผ่านเกณฑ์หนึ่งเฟรม รวม offline 300 จังหวะ 5 นาที ยังต้องฟังคุณภาพสื่อผลิตจริงและวัด output device
- [4K filmstrip บิลด์ใหม่](benchmarks/A5_FILMSTRIP_4K_STREAMING.json) FFmpeg เขียน JPEG แต่ละเฟรมแบบ atomic แล้ว publish ทันทีเมื่อ PTS ถัดไปยืนยันเฟรมที่ต้องใช้ ชุด VFR hold ผ่าน cold first p95 554 → 305 ms, cold all 567 → 381 ms, warm all 40 ms ทั้งสองรอบ, mount-to-decode ของ warm p95 0 ms ตรวจ 840 ภาพถูกทั้งเลขเฟรมและไฟล์ต้นทาง ค่า p95 แต่ละชุดจาก 20 viewport บน M1; ยังรอการใช้งานหลาย codec และ RAM/GPU 30 นาที
- [First-run copy](benchmarks/A5_FIRST_RUN_COPY.json) ผู้กำกับยืนยันการเลือก Yes และเลือก data เดิมผ่านหน้าต่างจริงของ smoke-first-run เปิด service สำเร็จและได้สำเนา web workspace 8 โปรเจกต์ ตรวจ SHA-256 ทุกไฟล์ใน projects และ shared-library ตรงต้นฉบับครบ 796 ไฟล์ (333 + 463) รวมขนาดตามไฟล์ 3.58 GB เก็บสำเนาชั่วคราวไว้ [first-run No](benchmarks/A5_FIRST_RUN_EMPTY.json) ผู้กำกับช่วยกดปุ่มระบบใน smoke-home แยก เปิดแอปผ่านและมี Default Project หนึ่งรายการพร้อม Library ว่าง
- [Rollback รอบสุดท้าย](benchmarks/A5_MAC_ROLLBACK_FINAL.json) จากบิลด์ที่ติดตั้งเดิมไป candidate และกลับ สลับ 5 ครั้งบนสำเนา project เดิม 2 คลิป คง clip records ตรงทุก byte ใน JSON และกู้ draft จาก save failure สำเร็จ ต้นฉบับสำเนาไม่เปลี่ยน [package verification](benchmarks/A5_PACKAGE_FINAL.json) ตรวจ ad hoc codesign, PATH จำกัด, แยก workspace และปฏิเสธ schema ผิดผ่าน [desktop:test](benchmarks/A5_EXPORT_FINAL_darwin.json) ผ่าน Rust 2 เทสต์, migration fixture, export 5 รูปแบบ และ recovery หลัง sidecar ถูกหยุดระหว่าง ProRes render
- [Chrome draft scan](benchmarks/A5_CHROME_DRAFT_SCAN.json) ตรวจเฉพาะ key ในสำเนา Session Storage Chrome Default ที่พบข้อความ marker ในไฟล์เก่า 1 ไฟล์ แต่ไม่มี live draft key จาก 135 keys ที่ฐานข้อมูลเปิดได้ ไม่ลบหรือแก้ browser ต้นฉบับ ไม่ได้ตรวจ draft จาก session ที่ปิดไปแล้ว
- [Endurance 30 นาที](benchmarks/A5_ENDURANCE_30.json) บน candidate M1 8GB ทดสอบ 120 cut สลับ 4 ไฟล์และเสียง bed เล่นถึง 1,800 s หลัง 200 seek ตรวจผิด 0, p95 seek 87 ms, PTS 144,609 จุด clock lag p95 32 ms ไม่มีเกินหนึ่งเฟรม, 53,861 ครั้งที่สังเกตเฟรมเปลี่ยนจาก 54,000 คาดไว้ (poll มี gap สูงสุด 1,004 ms และ player ไม่รายงาน dropped frames) RAM host + ลูกโปรเซส 121 จุด median 10 จุดแรก 75.6 MiB ท้าย 43.2 MiB peak 91.1 MiB ไม่รวม WebKit helper ที่ไม่ใช่ลูกโปรเซสตรง GPU system-wide in-use 123–514 MiB โดย median ช่วงแรก/ท้าย 164/253 MiB, allocated peak 1.56 GiB ค่าสูงสุดและแนวโน้มรวมจากทุกแอปบนเครื่อง ไม่ใช่การวัด memory ราย process GPU
- [24 fps จากสื่อชุดเดียวกัน](benchmarks/A5_FULL_GUIDES_SCENE_24.json) เล่นครบ 300.377 s, Reference 4 จุดตรงเฟรม, ตัวอย่าง motion 240 ถูกทั้งหมด, PTS p95 25 ms สูงสุด 26 ms และ waveform offset 0 ms correlation 0.9589; 7,198 ครั้งที่สังเกตหัวอ่าน ช่องห่างสูงสุด 2 เฟรม ตัวบันทึก loopback ใน Computer Use แจ้งว่าโมเดลไม่รองรับ audio input จึงยังไม่มีการพิสูจน์เสียงจาก output จริงในรอบนี้
- [ทดลอง forward buffer 125 ms](benchmarks/A5_PLAY_BUFFER125.json) Trim → Play p95 170 ms เทียบ 167 ms ที่ 250 ms คืนค่า 250 ms และ rebuild แล้ว binary SHA-256 ตรงกับ candidate ที่ตรวจ rollback ก่อนหน้า
- [WebView prewarm ถึง first decoded frame](benchmarks/A5_OVERLAP_GUIDES_PREWARM_FRAME.json) ยังมี drift motion p95 282 ms/dialogue 235 ms เกินหนึ่งเฟรม จึงคืนโค้ดเดิม การแก้เต็มรูปแบบต้องเปลี่ยน transport ให้มี scheduling ที่ใช้ clock เดียวและรองรับหลาย motion guides
- [Strict color mix](benchmarks/A5_MIX_STRICT_FINAL.json) native เทียบ AVFoundation decode ของ export ทั้ง 40 จุดผ่าน ค่า mean สูงสุด 1.948/255, เวลาไม่ผิด, WebKit decode ของ export ขาวดำ mean 8.306/255 สูงกว่าเกณฑ์ strict 8/255 เล็กน้อย เก็บเป็นงาน color management; [Metal probe](benchmarks/A5_METAL_FINAL.json) hardware p95 78.71 ms และ software requested p95 139.21 ms โดยค่าบอกการใช้ hardware ในโหมดหลังยัง unknown และจำนวน copy ภายในยังไม่ได้วัด
- [Library recovery](benchmarks/A5_LIBRARY_RECOVERY.json) จำลองไฟล์ staging JSON ขาดและฉบับเต็มก่อน atomic rename ในพื้นที่ชั่วคราว ปิดเปิด service แล้วยังคง bytes ของ committed library และไฟล์สื่อ หลัง retry revision เพิ่มหนึ่งและเปิดซ้ำได้ ยังไม่ได้ทดสอบไฟดับจริง

### 22 ธ.ค. 2026 • Synchronize overlapping guides on Mac

ผู้กำกับให้ปิดงาน Sync ไกด์หลายตัวก่อน ส่วน Trim → Play พัก optimization ไว้ตรวจภายหลัง (คงผลวัด 167 ms ไว้)

- `guideRecipe` จัด slot ให้ motion regions ที่ทับเวลากันและนำ slot กลับมาใช้เมื่อ region ก่อนหน้าจบ ใช้ AVMutableComposition + AVAudioMix ชุดเดียวกับ GPU compositor เพื่อแสดงหลายช่อง แต่ละช่องคง aspect fit, region/source in และเวลาเข้าออก แสดงชื่อ guide ใต้ภาพ มี WebView fallback สำหรับไฟล์ unsupported หรือกรณีเกิน native lane budget (8 video / 8 audio lanes)
- [24 fps](benchmarks/A5_OVERLAP_GUIDES_NATIVE_24.json) สองไกด์ต่างไฟล์ 30/25 fps ให้ 239/120 ตัวอย่าง [25 fps](benchmarks/A5_OVERLAP_GUIDES_NATIVE_25.json) สามไกด์ รวม reuse source 25 fps ที่ source in 2 s ให้ 249/125/50 ตัวอย่าง [30 fps](benchmarks/A5_OVERLAP_GUIDES_NATIVE_30.json) 299/150/60 ตัวอย่าง ทั้งหมดไม่มี source-frame error เกินเกณฑ์ และ PTS lag สูงสุด 27 ms เสียง marker offline 660 Hz ของไกด์ที่สองและ 990 Hz ของไกด์ที่สามเข้า/ออกคลาดสูงสุด 21 ms และ 10 ms ตามลำดับ Dialogue คลาดสูงสุด 3 ms. ชุด 25 fps ตรวจ pause/seek ไปตำแหน่ง 119 s ของแต่ละ source, การ mute/unmute ทั้ง monitor และ track รวม Solo isolation ผ่าน
- [Recheck ไกด์เดี่ยว](benchmarks/A5_NATIVE_GUIDES_OVERLAP_REGRESSION.json) หลังจัด motion card ด้านบนเมื่อ native รองรับ ผ่าน 300 ตัวอย่างพร้อม surface visible 293 ครั้ง p95 24 ms max 26 ms และจบอัตโนมัติ 300 s; [recheck สองไกด์ที่ 30 fps](benchmarks/A5_OVERLAP_GUIDES_NATIVE_TWO_FINAL.json) บน final bundle ได้ 449 ตัวอย่าง ไม่มี frame error, p95 25 ms max 26 ms และผ่าน Pause/Seek, Mute/Solo
- [Export isolation](benchmarks/A5_OVERLAP_GUIDES_EXPORT.json) เพิ่มแผน 10 tracks รวม 2 motion regions ที่ซ้อนกันก่อน export 24/25/30 fps preview เดิมยังใช้ได้ บันทึกเปิดใหม่และ hash decoded picture/audio ตรงทั้งหมด
- ผลนี้ยืนยันเส้นทาง Native ที่เปิดอัตโนมัติบน Mac กับ fixture H.264/AAC, mixed fps และ 2/3 concurrent motion guides. ยังไม่ได้ยืนยันทุก codec/all 8 lanes, physical display/audio และ Windows/WebView fallback

### 22 ธ.ค. 2026 • Trim → Play (ทดลองอีกครั้ง)

- บนโค้ด `53409a2` เพิ่มการเตรียมเฟรมระหว่างลาก in-point ของคลิปแรก เมื่อ timeline หยุดที่ 0, native straight cuts และไม่มี Auto Match ที่ต้องคำนวณ แสดง preview หลังตำแหน่งลากนิ่ง 45 ms โดยไม่แก้ sequence/history จนกว่าจะปล่อยเมาส์ การยกเลิกคืน monitor ตามรายการเดิม
- ใช้ `MK_REPORT=... node scripts/desktop/baseline.mjs --editor --profile --trim-gesture` บนสำเนาแอป Mac แยก fixture H.264/AAC สองคลิป 30 fps ลากด้วย PointerEvent ที่ zoom หนึ่งเฟรม หยุดที่ตำแหน่งใหม่ 200 ms แล้วปล่อยและกด Play ในรอบ paint ถัดไป วัดจาก Play ถึง native PTS ที่ขยับเกิน 0.01 s จำนวน 20 รอบ [ก่อน](benchmarks/A5_TRIM_GESTURE_BASELINE.json) median/p95 178/201 ms [หลัง](benchmarks/A5_TRIM_GESTURE_FINAL.json) 119/141 ms; ปล่อยเมาส์ถึงเฟรม 125/150 ms หลังแก้ ผ่านเงื่อนไขไม่มี commit ระหว่างลากและยกเลิกแล้ว sequence เดิม
- การทดสอบเดิมแบบแก้ in-point ทันทีโดยไม่มีการลาก `--editor --profile` [ก่อน](benchmarks/A5_TRIM_IMMEDIATE_BASELINE.json) median/p95 145/168 ms [หลัง](benchmarks/A5_TRIM_IMMEDIATE_FINAL.json) 144/153 ms ยังเหนือเป้า p95 150 ms ความต่างรอบนี้มีความแปรปรวน และเส้นทางนี้ไม่มีการ predecode ระหว่างลาก การตรวจรับ Trim → Play ทั้งหมดจึงยังไม่ปิดจากผล gesture เพียงอย่างเดียว
- ผลวัดผ่านการ polling native PTS ใน fixture app สำเนา และทดสอบ overlay/direct/proxy fallback ต่อท้าย ยังไม่ได้วัดภาพบนจอจริงหรือการลากทุกประเภทในโปรเจกต์ผลิตจริง

### 22 ธ.ค. 2026 • Full screen timeline preview

- ปุ่ม Full screen ใน transport bar ใช้ได้ร่วมกันทั้ง Native straight cut, Live WebView และ rendered preview. F สลับเข้าออก, Esc ออกจาก Full screen, ⌘/Ctrl + ←/→ ย่อ/ขยาย Timeline ตามแนวนอนโดยยึด playhead. Mac ใช้ simple fullscreen เพื่อคง player เดิมขณะเข้าออก, พัก UI Library/Inspector/Timeline ระหว่างดูและคืนตำแหน่ง scroll หลังออก
- ไฟล์ background preview ใช้ขนาด 640×360 ที่ 16:9 และ FPS ของ sequence. เมื่อ render เสร็จ Mac เล่นไฟล์ local proxy ผ่าน AVFoundation surface เดิม และสลับ WebView ได้หาก native ไม่พร้อมหรือผู้ใช้ปิด Native Mac video monitor. Native อ่านเฉพาะ preview.mp4 ใน render scratch session ที่มี marker ถูกต้องและ path canonical ตรง ห้าม symlink
- `MK_REPORT=... node scripts/desktop/baseline.mjs --editor --preview-fullscreen --expect-native-proxy` ใช้ 20 คลิป 30 fps รวม 30 s พร้อม audio boost เพื่อบังคับ rendered preview. [WebView เดิม](benchmarks/A5_FULLSCREEN_PREVIEW_BASELINE.json) 7 s: callback interval p95 50 ms, WebView รายงาน droppedFrames 0; [หลัง](benchmarks/A5_FULLSCREEN_PREVIEW_NATIVE.json) native 209/210 ตัวอย่าง inline/fullscreen, PTS ต่อเนื่อง 33.333 ms ไม่มี PTS ข้ามที่สังเกตได้ ดูเต็มจอ 1440×900 โดยไม่เปลี่ยน player หรือหยุดเล่น. ทดสอบ seek/จบ playback, F/Esc, ปุ่ม fullscreen ใน straight-cut native, zoom shortcut, WebView fallback และ preview render เพียงครั้งเดียว. การวัดผ่าน native decoded PTS กับ WebView callbacks เป็นคนละสัญญาณ ยังไม่ได้วัดเฟรมบนจอด้วยอุปกรณ์ภายนอกหรือทุกโปรเจกต์จริง

### Native-first สำหรับ Timeline เดิมทั้งหมดบน Mac

- ผู้กำกับขอให้ใช้ระบบเล่นร่วมกันในโปรเจกต์เดิม Native เป็นค่าเริ่มต้นแม้ Timeline มีคลิปเดียว ถ้าสูตร live มีเอฟเฟกต์หรือสื่อที่ AVFoundation จัด composition ไม่ได้ ระบบสร้าง rendered preview แล้วเปิดผ่าน Native Monitor. เพิ่มความละเอียด preview desktop บน macOS เป็น 720p (1280×720 สำหรับ 16:9), cache key ผูกขนาด preview. WebView ยังใช้เมื่อผู้ใช้ปิด Native หรือเมื่อ Native ของ rendered preview เปิดไม่ได้. โปรเจกต์เดิมไม่ต้อง migrate schema หรือ import สื่อใหม่
- [ตรวจบิลด์ 720p](benchmarks/A5_FULLSCREEN_PREVIEW_UNIFIED_720P.json) 20 คลิป 30 fps ผ่านการเล่น inline/fullscreen, seek ใกล้จบ, จบ playback, F/Esc และ zoom. Fullscreen native สังเกต PTS ต่อเนื่อง 209 ช่วงที่ 33.333 ms, inline มีหนึ่งเฟรมที่ polling ไม่ได้สังเกต (max 66.667 ms). ตรวจ Native clip เดี่ยวและ temperature effect ที่ต้อง render แล้วเปิด Native ได้จริง. WebView fallback ยังเล่นไฟล์ 720p ได้ โดยมีความแปรปรวนของ callback. ค่าดังกล่าวไม่ได้วัดจากอุปกรณ์ถ่ายจอภายนอก

### Full screen ในหน้าต่าง Video Editor จริงและ Preview Settings

- ทำซ้ำอาการจอดำขณะ paused และ playback ในแอปที่ติดตั้ง โดย Timeline ยังเดิน. ตรวจสำเนาโปรเจกต์เดียวกันใน app shell พบ WebKit คืน bounding rectangle ของเนื้อหา Export ที่อยู่ใน `<details>` ปิดอยู่ พื้นที่นั้นซ้อนกับ native preview ตอน fullscreen จึงส่ง rect ขนาด 0×0 ให้ native. แก้ให้ตรวจเฉพาะ popup ที่ไม่ได้อยู่ใน disclosure ที่ปิด/hidden และอยู่เหนือภาพจริงจาก hit test ในพื้นที่ทับซ้อน
- ย้าย Live, AVFoundation, Background preview และสถานะ/สาเหตุไป Preview Settings แบบ popover; คงปุ่ม Full screen, Source แบบกะทัดรัด, Transform และ Play/Pause ไว้ใน transport. [ตรวจ app shell สำเนาโปรเจกต์จริง](benchmarks/A5_FULLSCREEN_REAL_SHELL_FIX.json) ก่อนแก้ fullscreen native host 0×0 หลังแก้ 1422×799.875 ใน viewport 1440×900 ทั้ง paused และเล่น. ความสูง monitor ใน editor จาก 311 เป็น 363 CSS px หลังรวม controls เป็นแถวเดียวใน fixture นั้น
- [Regression](benchmarks/A5_FULLSCREEN_POPUP_REGRESSION.json) `--editor --preview-fullscreen --expect-native-proxy` ตรวจ popup เปิดที่ทับซ่อน native และปิดแล้วคืน rect, ปิด Export แล้วเข้า fullscreen rect มีพื้นที่จริง, สลับ F/Esc, menu toggles, 720p Native PTS 210 ช่วงที่ 33.333 ms ทั้ง inline และ fullscreen, direct single clip, unsupported effect render และ WebView fallback ผ่าน

### Playback สำหรับ Timeline ที่มีหลายแทร็กและ Auto Match

- Native Live ใช้เส้นทาง straight cut ที่ decode ได้โดยตรง ส่วน Timeline ที่ต้องผสมภาพ เสียงแยก หรือ Auto Match จะใช้ background rendered preview ตาม recipe ของงานและเล่นไฟล์เดิมซ้ำจนมีการแก้ไข Timeline. Native เปิดไฟล์ที่ render เสร็จมาเป็น AVPlayerItem โดยตรง ให้ AVPlayer จัดการ buffer และการแสดงภาพเอง. เมื่อเริ่มเล่นแล้ว UI อ่าน playback clock ทุกประมาณ 100 ms และยังตรวจ PTS ตอน seek, pause และ diagnostic probe. WebView Live ยังคงวิเคราะห์ Auto Match ตาม playhead
- [ไฟล์ preview จากสำเนาโปรเจกต์จริง](benchmarks/A5_CACHED_PREVIEW_PLAYBACK.json) 21 คลิปภาพ 9 คลิปเสียง 720p, 24 fps, 176.04 s, 4,225 เฟรม มีระยะ PTS 41.666–41.667 ms ตลอดไฟล์. Probe Native ก่อนแก้และหลังเปลี่ยนเป็น direct file พบ 357 ช่วงต่อเนื่องที่ 41.667 ms ใน fullscreen 15 s. รอบ production clock-only เดิน 14.875 s และส่ง UI 146 ครั้ง. WebView ที่เล่นไฟล์เดียวกันรายงาน drop 0, 0 และ 47 ในสามรอบ จึงยังสรุปความแตกต่างของการแสดงผลจริงไม่ได้. งานทดสอบใช้ไฟล์ cache และจำลองผล job สำเร็จในพื้นที่แยก หลัง fresh render เกิน timeout 180 s; ไม่ได้แก้โปรเจกต์ต้นฉบับ
- [Regression หลายแทร็ก](benchmarks/A5_COMPLEX_PREVIEW_NATIVE_24.json) 20 คลิปหลัก, 2 overlay และ 2 audio ที่ 24 fps, 720p. Fullscreen ตรวจ 168 ช่วง PTS ต่อเนื่อง 41.667 ms; inline มีหนึ่งเฟรมที่ polling ไม่ได้สังเกต. ตรวจ clock-only, การกลับไปตรวจ PTS, reuse preview job เดิม, popup, fullscreen, seek, end, native single clip และ WebView fallback ผ่าน. ผลเหล่านี้ยังต้องประกอบกับการดูภาพและฟังเสียงจริงของผู้กำกับ

### จุดคืนงานในเครื่อง 20 ธันวาคม 2026

- ecd9247 เก็บตัวแอป Rust/Tauri, ระบบเล่น Live, ตัวเล่น Mac, ภาพย่อ, การส่งออกและชุดทดสอบ ใช้ผลวัดจาก [M1 8 GB, macOS 15.7.7](benchmarks/A5_BASELINE.md) ซึ่งรวมการทดลองระหว่างพัฒนา ตัวเลขจากรุ่นก่อนเก็บแยกไว้
- 4e33d70 เพิ่มตัวเลือกคัดลอกข้อมูลเมื่อเปิดครั้งแรก ตรวจแพ็กเกจด้วย `node scripts/desktop/verify-package.mjs` สำเนา Mac arm64 ขนาด 165.13 MiB ผ่านการตรวจลายเซ็น ad hoc เปิดหน้าแอปในพื้นที่ชั่วคราว คัดลอกข้อมูลจำลองจาก path มีช่องว่างและภาษาไทย และปฏิเสธ schema ผิด Rust ทดสอบเส้นทางยกเลิก เลือกผิด คัดลอก เปิดซ้ำและป้องกันการเขียนทับ ส่วนการกดหน้าต่างเลือกโฟลเดอร์จริงยังไม่ได้ทดสอบ
- ชุดทดสอบใช้ข้อมูลจำลองและไม่เรียก API สร้างสื่อ แยกจากการติดตั้งและนำเข้าจริงบน Mac ยังไม่ได้เผยแพร่ การเลือก No ในหน้าต่างแรกจะเริ่มพื้นที่ว่างและปิดการนำเข้าครั้งแรก โปรดอ่าน [วิธีเปิดและสำรองข้อมูล](DESKTOP_RUNBOOK.md) ก่อนทดสอบกับงานจริง
- งานต่อไปให้ตรวจเวลาตั้งแต่ Trim → Play และ 4K อีกครั้ง ตรวจจังหวะเสียงภายในระบบและที่เอาต์พุตจริง ตรวจภาพทั้งเฟรมและ cache ในงานหลายไฟล์ รวมถึงเปรียบเทียบ wgpu กับ native surface แยกการเตรียม Windows ออกจากผล build และทดสอบจริง คงสถานะ A.5 ระหว่างรอการตรวจรับ
- หลังชุดทดสอบ UI และ service/storage ของ A.5.2 ให้ตรวจ first-run folder picker จริง, สำรวจ draft ที่ยังอยู่ใน Chrome profile เดิม, แล้วใช้ฉากที่มีหลายคลิปและเสียงวัด Trim → Play, สีบนจอ, drift และ cache ตามเกณฑ์ A.5.0–6 ส่วน Windows ให้รันชุด `scripts/desktop/windows.ps1` เมื่อมีเครื่องจริงและบันทึกผลแยกจากชุดที่เตรียมไว้

### ฐานเดิมก่อน A.5

| สถานะ | หลักฐานและขอบเขต |
|---|---|
| ฐานก่อน Shooting | main ที่ 107dfec เวอร์ชันใน package.json คือ 2.12.3 |
| จุดคืนงาน Phase A | commit 7d6b545 เก็บ A0–A4 พร้อม [PRD](SHOOTING_PRD.md), [แผน Shooting](SHOOTING_PLAN.md), [ตารางโมเดล](SHOOTING_MODELS.md) ยังไม่ได้ออก release |
| ใช้งานได้ในต้นแบบ | Video Editor → Shooting, Reference Tracks, การเลือกสื่อตามเวลาและช่วง, Monitor ไกด์, Undo/Redo และการเก็บ shooting v1 แยกตาม Sequence สลับกลับ Editing ได้ |
| ผลทดสอบก่อนล็อกงาน | TypeScript, build, check:shooting, check:production, check:generation, check:dec17, ชุดตรวจ Sequence/FFmpeg และ Chrome check:layers ผ่านในเครื่อง ใช้ fixture และ mock การทดสอบลากใช้ pointer จำลอง Chrome เคย timeout และผ่านเมื่อรันแยก |
| สิ่งที่ยังต้องพิสูจน์ | การใช้งานจริงของผู้กำกับกับฉากห้านาที ความลื่นของ UI การซิงก์หลายไกด์ และเวลารอแต่ละส่วน ค่า p95 ประมาณ 0.073 ms ที่เคยวัดเป็นเฉพาะ resolver 40 แทร็ก 1,000 regions 200 seeks |
| ณ e94e92a ยังไม่ได้ทำ | Native prototype, standalone build, hardware benchmark, Windows acceptance และการส่ง Reference Track เข้าโมเดลจริง การ Generate แบบเดิมยังเป็นทางเดิม |

เริ่มด้วย git status -sb, git log -3 --oneline, git show --stat 7d6b545 และ npm run check:shooting ตรวจว่าสำเนา repo มี commit นี้ก่อนทำงาน หาก HEAD ใหม่กว่าให้รักษางานต่อจากจุดนั้น ข้อมูลสื่อจริงและโปรเจกต์ไม่ได้อยู่ใน Git

## เหตุผลที่แทรกงานนี้ก่อน B

แม้คลิปสั้น การแก้จุดตัดแล้วต้องรอฟังจังหวะใหม่ และการรอภาพย่อขณะซูมทำให้ผู้กำกับเสียจังหวะเล่าเรื่อง ยิ่งเพิ่ม Guide, Animatic และฉากซ้อน ความล่าช้าจะยิ่งกระทบการตัดสินใจ การตรวจรับจึงวัดเวลาตั้งแต่ผู้ใช้ลงมือจนเห็นภาพหรือได้ยินเสียงถูกตำแหน่ง การเปิดแอปในหน้าต่าง Desktop เป็นเพียงส่วนหนึ่งของงาน

**มติ** ย้ายไป standalone บน macOS และ Windows ทีละส่วน เริ่มพิสูจน์บน Mac รักษา React/TypeScript และรูปแบบโปรเจกต์เดิม วาง Rust เป็นแกนประมวลผลสื่อ ทดลอง Tauri 2 เป็นตัวแอป และคงบริการ Node เดิมไว้ระหว่างย้ายได้ การเลือกวิธีฝังจอภาพและ GPU backend ขั้นสุดท้ายขึ้นกับผล A.5.1

## แผนที่โค้ดสำหรับวัดระบบเดิม

| เส้นทาง | สิ่งที่ทราบจากการอ่านโค้ดที่ checkpoint | คำถามที่ต้องวัด |
|---|---|---|
| [SequenceEditor](../src/components/SequenceEditor.tsx), [previewRecipe](../src/models/sequencePreview.ts) | เปลี่ยน signature แล้วล้างความพร้อมของ Preview ถ้าเปิด Background Preview จะตั้งเวลาประมาณ 800 ms กด Play เมื่อยังไม่พร้อมขอ Preview ได้ทันที | เวลารอตั้งแต่กด Play ต่างจากเวลารอ background เท่าไร แยกการรอ job กับการโหลดไฟล์และเฟรมแรก |
| [Production export](../providers/production-export.ts), [clip cache](../providers/preview-cache.ts) | ใช้ FFmpeg, libx264 ในเส้นทาง Preview มีการใช้คลิปเดิมจาก cache และประกอบผลระดับ Sequence | นับ clip hit/miss ขั้นตอนประกอบ ผสมเสียง เอฟเฟกต์ และเวลาเขียนไฟล์ อย่าสรุปว่าทุกคลิปถูกเข้ารหัสใหม่ |
| [Filmstrip](../src/models/sequence.ts), [TimelineFrameImage](../src/components/TimelineFrameImage.tsx), [thumbnailer](../providers/thumbnails.ts), [fallback](../src/models/browserFrame.ts) | เลือก tile ตาม zoom และ viewport มี cache ตามเวลา งานที่ไม่พบใน cache เข้าคิวเรียก FFmpeg | แยกเวลา layout, queue, เปิด decoder, seek, decode, JPEG และแสดงผล นับงานเก่าที่หลุด viewport |
| [ShootingTracks](../src/components/ShootingTracks.tsx), [resolver](../src/models/shooting.ts) | Guide ใช้นาฬิกาหน้าเว็บและ media element แยกจาก Preview งานตัดต่อ | วัด drift และเวลา React render แยกจากเวลา resolver และ decoder |
| [Project](../providers/production-library.ts), [server](../server.ts), [adapter เดิม](../src/editor/clypra/adapters.ts) | ที่เก็บ data ผูกกับ working directory และมีสัญญา adapter บางส่วน | ตรวจเส้นทางสื่อ การสลับ Sequence และการกู้คืนก่อนเปลี่ยน host อย่าถือว่า adapter เดิมเป็น playback engine ที่พร้อมแล้ว |

## A.5.0 • งานแรกและวิธีวัด

1. บันทึก commit, OS, CPU/GPU, RAM, จอและ refresh rate, โหมดพลังงาน, ที่เก็บสื่อ, browser, Node, FFmpeg build, codec/profile, pixel format, fps, GOP และ resolution ให้ระบุสิ่งที่วัดไม่ได้
2. ใช้ production build ของระบบเดิมและ data root ชั่วคราวตาม [ตัวอย่างทดสอบ](../scripts/check-production-library.mjs) สร้างสื่อมีเลขเฟรม สีสลับที่จุดตัด และเสียงคลิกตรงเฟรมที่ระบุ ปิดการเรียก provider ไม่ต้องใช้เครดิต กรณีสื่อจริงใช้สำเนาที่อนุญาตและไม่แนบไฟล์ส่วนตัวเข้า Git
3. สร้างสามงานเทียบกัน 30 วินาทีที่ 1080p สำหรับ Trim เร็ว, ฉากร้านอาหาร 5 นาทีตาม PRD พร้อมตัวละครและเสียงไกด์ และงาน 30 นาทีหลายคลิปสำหรับ cache กับหน่วยความจำ เพิ่ม 4K และไฟล์จากโมเดลจริงเมื่อมี แยกไฟล์ fps แปรผันจาก 24/25/30 fps คงที่
4. เล่นก่อนแก้ → Trim หัว 12 เฟรม → กด Play ทันที → หยุด → Undo → เล่นซ้ำ ทำอีกชุดโดยรอ background พร้อม แยกกรณีย้ายคลิป เปลี่ยน Gain, Transform, Overlay และแก้เฉพาะ Reference เทียบจำนวนงาน Render และตำแหน่งเฟรมก่อนหลัง
5. Scrub ไปข้างหน้าและย้อนหลังผ่านจุดตัด 200 ตำแหน่ง ทดสอบ Fit → Zoom ถึงระดับเฟรม → เลื่อน viewport → Zoom กลับ วัดทั้งเวลาจนเห็นภาพแรกและจนภาพใน viewport ตรงครบ นับ dropped frames, long tasks, cache hit, decode ซ้ำ และคำขอถูกยกเลิก
6. แยก cold และ warm cache โดยสร้าง cache ทดสอบใหม่เท่านั้น เก็บตัวอย่างอย่างน้อย 20 ครั้งต่อการกระทำที่รายงาน p95 พร้อมจำนวนจริงและผลดิบ ใช้นาฬิกา monotonic และ request id ร่วมกันข้าม process เลี่ยงการลบเวลา timestamp ต่างฐาน แยกเวลาหน้าจอจากเวลาภายใน engine
7. ส่ง script รันซ้ำ, fixture manifest, ผลดิบที่ลบข้อมูลส่วนตัว และสรุปใน docs/benchmarks/A5_BASELINE.md พร้อมคำสั่งทำซ้ำ ตารางคอขวด และการทดลองถัดไป ระบุช่องที่ยังไม่ได้ทดสอบ ไฟล์ผลนี้จะเกิดใน A.5.0

### เป้าหมายทดลองเบื้องต้น

| การกระทำ | ตัวชี้วัดและเป้าหมาย |
|---|---|
| Trim แล้ว Play | warm p95 ≤150 ms จากกด Play ถึงแสดงเฟรมที่ถูกต้อง คลิปพื้นฐานต้องไม่รอสร้าง Preview ทั้งเรื่อง |
| Play และ Pause | warm p95 ≤100 ms ถึงภาพเคลื่อนหรือหยุดจริง แยกจากกรณี Trim |
| Scrub | p95 ≤100 ms เป้าหมาย 50 ms จากตำแหน่งล่าสุดจนถึงเฟรมถูกต้อง ห้ามภาพจากคำขอเก่ามาทับ |
| Zoom และ Filmstrip | ใกล้ 60 fps บนจอที่รองรับ วัด frame time และสัดส่วนเฟรมตก ภาพย่อจาก cache พร้อมแสดงเป้าหมาย ≤16 ms ต่อภาพ |
| Playback | 1080p งานพื้นฐานเล่นทัน fps ต้นฉบับ รายงานเฟรมตกและ drift เสียงกับภาพตลอดการเล่น เป้าหมายคลาดไม่เกินหนึ่งเฟรม 4K แยกตามเครื่องและ codec |
| ความถูกต้อง | ทดสอบรอยต่อ ±1 เฟรม, gap, speed, การซ้อน, สี และเสียงเทียบผล export อ้างอิง การแก้ Reference อย่างเดียวต้องไม่เพิ่มงาน render ภาพจริง |

ตัวเลขนี้เป็นเป้าหมายก่อนวัด หากพลาดเป้าให้บันทึกสาเหตุกับผลเปรียบเทียบก่อนตัดสินใจเปลี่ยนแนวทาง

## A.5.1–A.5.8 • ลำดับส่งมอบ

| ระยะและเจ้าของ | ผลส่งมอบ | หลักฐานก่อนเดินต่อ |
|---|---|---|
| A.5.1 • Rust / Graphics | ทดลอง decode → texture → จอ บน Mac ด้วยคลิปสองตัวและการ Trim ใช้ VideoToolbox + Metal เป็นตัวเลือก เทียบ wgpu กับ native surface และทาง software | ระบุ decoder ที่ใช้จริง จำนวนการ copy เฟรม CPU/GPU, p95 เทียบ A.5.0 และผลสลับไป software ถ้า hardware ใช้ไม่ได้ เลือกวิธีฝังจอก่อนผูกกับ UI |
| A.5.2 • Desktop / Storage | Tauri 2 shell ใช้ UI เดิม ต้นแบบ Node sidecar สำหรับบริการที่ยังจำเป็น วางโครง build ทั้งสอง OS มีทางเลือกกลับ web | เปิดแบบ standalone จากนอก repo เปิดสำเนาโปรเจกต์เก่าและ Phase A บันทึก เปิดใหม่ สลับ Sequence และปิดแล้วไม่มี process ค้าง |
| A.5.3 • Media | decoder pool, bounded RAM/GPU cache, prefetch ใกล้หัวอ่าน, ยกเลิก seek เก่า และ proxy fallback | ทดสอบ Long GOP, VFR, fps ต่างกัน และ seek สลับทิศ เฟรมถูกต้อง cache ไม่โตไม่จำกัด |
| A.5.4 • Timeline | ภาพย่อหลายระดับ poster, 5s, 1s, 0.25s และตรงเฟรมเฉพาะจุด อ่านเป็นชุด ใช้ภาพหยาบก่อนแล้วเติมละเอียด จัดคิวตาม viewport | วัดซูมซ้ำ จำนวนเปิด decoder และงานตกค้าง ห้ามสร้างภาพทุกเฟรมทั้งโปรเจกต์ล่วงหน้า |
| A.5.5 • Playback / Audio | เล่นจากคำสั่งตัดต่อโดยตรง ใช้ audio clock เมื่อมีเสียง รองรับ trim, split, gap, speed, seek และ guide mute | เทียบรอยต่อกับ FFmpeg และฟัง track จริง วัด drift และ Play หลังแก้บนทั้งสามงาน ไม่ต้องรอไฟล์รวมสำหรับการตัดพื้นฐาน |
| A.5.6 • Compositor | GPU transform, opacity, color, overlay และ transition ลง Monitor เดียว cache เฉพาะช่วงหนักที่ยังทำ real-time ไม่ได้ | ตรวจสีและตำแหน่งกับภาพอ้างอิง อัปเดตขณะลาก ไม่มี guide รั่วสู่ Final Export ฟีเจอร์ที่ยังไม่รองรับกลับไปใช้ Preview เดิมพร้อมแจ้งผู้ใช้ |
| A.5.7 • Export / Jobs | งานพื้นหลัง แยก priority จาก playback รักษาทาง FFmpeg เดิม เปรียบเทียบ hardware encode กับ software ใน profile ที่รองรับ | ตรวจความยาว เฟรมต้นท้าย เสียง คุณภาพ cancel/retry และเปิดใหม่ระหว่างงาน ทดสอบ MP4 และ ProRes ที่มีอยู่ |
| A.5.8 • Desktop QA | แพ็ก macOS และ Windows พร้อม runtime ที่จำเป็น ตรวจการติดตั้ง เปิด ย้ายข้อมูล อัปเกรด และย้อนกลับ | ตรวจรับ Mac บนเครื่องจริงและฉากจริงกับผู้กำกับก่อนกลับ B ตามมติ 21 ธ.ค. Windows ต้องตรวจบนเครื่องจริงพร้อม Direct3D และ fallback แยกจาก Mac |

### A.5.1 • เหตุผลเลือก surface บน Mac

AVPlayerLayer มี AVFoundation คุมภาพและเสียงบน clock เดียว ส่วนงานที่ต้องผสมชั้นใช้ `AVMutableVideoComposition` และ Metal-backed Core Image ที่มีอยู่แล้ว Rust ส่งคำสั่งและสถานะผ่าน bridge โดยไม่ส่งเฟรมเต็มไป JavaScript ผล probe เดิมรายงาน p95 72.42 ms บน VideoToolbox เทียบ 139.16 ms เมื่อขอ software และไม่ได้วัดการ copy ภายในระบบ [ผล probe](benchmarks/A5_METAL.json)

wgpu มีทางนำ texture native เข้ามาผ่าน HAL ซึ่งต้องรักษา device ownership, รูปแบบ texture และสถานะ resource ให้ตรงกับ backend การห่อ texture จาก AVFoundation ยังต้องจัดการวงจรชีวิตของ CVPixelBuffer/Metal และ audio clock เพิ่ม งาน Mac จึงคง native surface ที่ทดสอบแล้วและ WebView สำรองไว้ระหว่าง A.5 ต้องมี prototype wgpu ที่วัดกับ fixture และตรวจ hardware/software จริงจึงจะเปรียบเทียบ p95 และจำนวน copy ได้ครบ [wgpu Device](https://docs.rs/wgpu/latest/wgpu/struct.Device.html#method.create_texture_from_hal), [Apple AVFoundation and Metal](https://developer.apple.com/videos/play/wwdc2022/110565/)

## ข้อตกลงร่วมระหว่างทีม

- ProductionSequence และ shooting v1 เป็นข้อมูลต้นทางเดียว Rust รับ snapshot หรือส่วนที่เปลี่ยนพร้อม revision การแก้ไขและ Undo ยังคุมจาก editor เดิม ใช้ [inFrame,outFrame) และแปลงเวลาสื่อจาก PTS ทดสอบ fixture ร่วมกับ TypeScript
- แยกคำสั่งควบคุม เช่น open, update, seek, play, pause, thumbnail, cancel และ close จากข้อมูลภาพ ส่งสถานะ เวลา และข้อผิดพลาดผ่าน bridge ใช้ native surface หรือ shared texture สำหรับภาพเต็ม หลีกเลี่ยงการส่งพิกเซลทุกเฟรมผ่าน JSON
- งาน async ผูก projectId, sequenceId, revision และ requestId ทิ้งผลล้าสมัย ออกแบบ cache แยก source decode, thumbnail, composite และ output ล้างเฉพาะส่วนที่ขึ้นกับข้อมูลที่เปลี่ยน หัวอ่าน การซูม และการยุบแทร็กไม่ควรทำให้ export cache เสีย
- เปิด engine ใหม่แยกตามความสามารถและสลับกลับของเดิมได้ เมื่อ unsupported ให้บอกเหตุผล เก็บ UI, Library, provider routing, model preferences, history และงานค้างไว้ ไม่ย้าย provider ทั้งระบบพร้อม decoder
- ก่อนเปิด desktop ครั้งแรก ตรวจ path เดิมของ data/projects และ data/shared-library เลือกหรือคัดลอกทั้งชุดรวมสื่อจริง ตรวจจำนวนไฟล์และการเชื่อมโยง ใช้ที่เก็บที่อยู่ได้หลัง update ป้องกันสอง host เขียนโปรเจกต์เดียวกัน รักษา revision และ draft conflict
- ซ้อมย้อนกลับด้วยสำเนาแยก เก็บต้นฉบับเดิมและงานหลัง migration คนละชุด production.before-shooting.json มีเพียง metadata ใช้ Project Export และตรวจว่าไฟล์สื่อที่ต้องใช้เปิดได้จริง หยุดย้ายหากสื่อหาย เปิดไม่ได้ หรือตำแหน่งตัดเปลี่ยน
- จบแต่ละระยะให้บันทึก commit, OS, fixture, คำสั่ง, ค่าก่อนและหลัง, fallback, ปัญหาค้าง และขั้นถัดไปในเอกสารนี้ แยก build สำเร็จออกจากผลการเล่นจริงและการตรวจรับโดยผู้กำกับ

## กลับสู่แผน Shooting

เมื่อผ่าน A.5.8 ฝั่ง Mac ตามมติผู้กำกับ 21 ธ.ค. 2026 ให้กลับไป [B1–B4](SHOOTING_PLAN.md) สำหรับ Technical Tracks, Prompt Compiler, Inline Image/Video และ Retake โดยคงงานตรวจรับ Windows แยก จากนั้น C สำหรับ Fit to Gap และ Animatic/Hybrid Preview แล้ว D Assistant Director, E Scene Collection / Master Timeline, F 3D Previs และ G Hybrid / VFX ตามลำดับ
