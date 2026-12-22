# สถาปัตยกรรมตัดต่อและ Preview

> **22 ธันวาคม 2026** งาน Timeline และ Preview ให้เริ่มที่ [บันทึกส่งต่อ P0–P7](EDITOR_P0_P7_HANDOFF.md) ซึ่งระบุ Build ที่ติดตั้ง ผลทดสอบ P2 และงานถัดไปตั้งแต่ P3

ข้อมูลพื้นฐานของ protocol 11 อยู่ด้านล่าง ส่วน P2 ท้ายไฟล์ ใช้ protocol 12

## การเลือกเส้นทางเล่น

1. Timeline กำหนด FPS และช่วงเวลาของงาน การเปลี่ยน FPS เป็นการตัดสินใจของผู้ตัดต่อ หน้า Settings แสดงเฟรมเรตที่ทราบและแนะนำตามระยะเวลาของคลิป ถ้าไม่มีข้อมูลครบหรือคะแนนเสมอกันจะงดแนะนำ เฟรมเรตเฉลี่ยของ VFR เป็นเพียงข้อมูลประกอบ
2. [ตัวเลือกเส้นทาง](../src/models/macMonitor.ts) ส่งงานตัดตรงปกติไป AVComposition ถ้าทราบว่า FPS ต่างกันหรือมีเสียงแยกที่รองรับ จะใช้ AVMutableVideoComposition กำหนด frameDuration ตาม Timeline และ AVAudioMix บนนาฬิกาเดียวกัน เสียงต้องจบภายในภาพ มี gain ไม่เกิน 1 และไม่มี EQ หรือ master processing การแก้ recipe ระหว่างทำงานยังอาจเปิด composition ใหม่
3. Auto Match, Title, overlay, เอฟเฟกต์ซับซ้อน, Auto-duck, loudness และกรณีที่ native เล่นไม่ได้ใช้ rendered preview กรณีเล่นสดผ่าน WebView ยังใช้เวลาและกฎของ DirectMonitor
4. AVPlayerLayer แสดงภาพเอง เมื่อเริ่มเล่นเต็มจอแล้ว UI อ่านนาฬิกาทุกประมาณ 100 ms ขณะหยุด เลื่อนเฟรม หรือทดสอบ PTS จึงอ่านข้อมูลเฟรม การวัดเวลา UI แยกจากการวัดเฟรม
5. [Frame sampling](../src/models/timelineClock.ts) ของ FFmpeg ใช้ timestamp และความเร็วคลิปกับภาพหลักและ overlay สำหรับทั้ง Preview และ Export การแปลง 30 เป็น 24 ยังมีการข้ามภาพ การเปลี่ยน FPS อาจทำให้จุดตัดที่ปัดตามเฟรมเคลื่อนเล็กน้อย ยังไม่มี optical flow

## ขอบเขตแคชและการรักษาข้อมูล

| งานที่เปลี่ยน | ส่วนที่นำกลับมาใช้ได้เมื่อยังอยู่ในแคช |
|---|---|
| เปิดใหม่ ล็อกคลิป หรือเพิ่ม marker | ไฟล์ Preview สำเร็จและไฟล์คลิปรายตัว |
| แก้เสียง A1/A2 ภายในความยาวเดิม | V1 พร้อมเสียงในคลิป และภาพที่ซ้อน Title/overlay เสร็จแล้ว |
| แก้ Title ภายในความยาวเดิม | V1 และคลิปย่อย |
| เปลี่ยนความยาวรวม | ตรวจ cache คลิปย่อยใหม่ ประกอบช่วงท้ายใหม่ |
| เปลี่ยน FPS หรือสื่อ | เปลี่ยน key ตาม FPS และข้อมูลไฟล์ที่เกี่ยวข้อง |

[Stage keys](../providers/preview-stages.ts) รวม geometry เวลา ลำดับคลิป และผล Auto Match ส่วนภาพรวมไม่รวม gain [แคชไฟล์สมบูรณ์](../providers/rendered-preview-cache.ts) จำกัด 2 GiB และ 64 รายการ แคชคลิปและขั้นกลางแชร์ 512 MiB และ 200 รายการ ไฟล์ชั่วคราวและไฟล์ที่กำลังเล่นอาจใช้พื้นที่เพิ่ม คีย์ตรวจ path ขนาด mtime และ ctime ของต้นฉบับ การย้ายไฟล์หรือ cache eviction อาจทำให้ต้อง render ใหม่ เก็บไฟล์ต้นฉบับแยกจาก cache เสมอ Export อ่าน snapshot ต้นฉบับโดยไม่ใช้ Preview

[เสียง](../providers/timeline-audio.ts) ใช้ 48 kHz และวาง offset ในระดับ sample แยกกราฟ ducked music ลงไฟล์ชั่วคราว float PCM ก่อนผสมเสียงพูดและเสียงภาพ ป้องกันการรอซึ่งกันและกันของสองแขนงเดิม ถ้าเวลา FFmpeg ในขั้นเสียงไม่เดิน 45 วินาทีสำหรับ Preview หรือ 180 วินาทีสำหรับ Export จะหยุดงานและแจ้งขั้นที่ล้มเหลว งานที่หยุดยังไม่เผยแพร่ไฟล์ปลายทาง

## ผลทดสอบและเกณฑ์สำหรับงานถัดไป

[ผลวัด](benchmarks/EDITOR_PLAYBACK_2026_12_22.json) ใช้โปรเจกต์จริงในพื้นที่แยกผ่าน render service โดยจำลองการอ่านคลังและปิดการเขียนกลับ ใช้ค่า FPS 30 และ 24 ในหน่วยความจำ ลบ scratch แล้วสร้างบริการใหม่ก่อนเรียกซ้ำ จากนั้นเปลี่ยน gain ของเสียงแรก ตรวจระยะ PTS คลาดเคลื่อนไม่เกิน 1 ms ตัวเลข restore เป็นเวลาบริการ ไม่รวมเปิด UI หรือรอเฟรมแรก มีหนึ่งรอบต่อ FPS และภาระเครื่องต่างกัน ทดสอบ restart ของ server จริงด้วยสื่อจำลองแยกอีกชุด

การวัด native transport ใช้สื่อสังเคราะห์ การตรวจเต็มจอ 7 วินาทีใช้ proxy ที่ประกอบจาก 20 คลิป 2 overlay 2 คลิปเสียง การตรวจ live audio ใช้ 2 คลิปภาพกับ 2 คลิปเสียงและตรวจว่าไม่มี job ใหม่ ผลนี้ยังไม่ยืนยันความถูกต้องของเสียงที่ออกลำโพงหรือเฟรมที่แผงจอแสดงจริง

### ลำดับพัฒนาที่เสนอ

| ลำดับ | งาน | เกณฑ์ก่อนขยายการใช้งาน |
|---|---|---|
| 1 | แยก live gain, pan และ mute ออกจากการสร้าง composition รวมถึงงานที่มี Title | เปลี่ยน gain แล้วเสียงตอบสนอง p95 ภายใน 50 ms โดยไม่เปิด player ใหม่ วัดจากสัญญาณเสียงจริง |
| 2 | แบ่งภาพเป็นช่วงเวลา เก็บช่วงก่อนและหลังรอยต่อสำหรับ transition และจำกัดคิวประมวลผล | แก้ 1 วินาทีในงาน 30 นาทีแล้วช่วงที่ไม่เกี่ยวข้องไม่ถูกเข้ารหัสซ้ำ ตรวจเฟรมและเสียงที่รอยต่อเทียบ export |
| 3 | ปรับความละเอียดตามเวลา decode และภาระ GPU พร้อม prefetch รอบ playhead | ทดสอบ 1080p และ 4K พร้อม 8 ชั้นภาพและ 16 แทร็กเสียง ตรวจ drift ไม่เกิน 1 เฟรมใน 30 นาทีและวัดเฟรมที่จอจริง |
| 4 | ขยาย timebase เป็นจำนวนเต็มและอัตราส่วน รองรับ 24000/1001, 30000/1001, 60000/1001 และ drop-frame timecode | ทดสอบ round-trip จุดตัด ซับ marker และเสียงในงาน 2 ชั่วโมงก่อนย้าย project schema |
| 5 | เปรียบเทียบกับ Final Cut Pro, CapCut และ Avid Media Composer | เครื่อง จอ ไดรฟ์ สื่อ เอฟเฟกต์ และ proxy เท่ากัน แยก cold/warm อย่างน้อย 20 รอบ รายงาน p50/p95, frame drops, A/V sync, disk, memory และเวลาฟื้นหลังปิดผิดปกติ |

### คำสั่งทดสอบ

```sh
npm run lint
npm run check:sequence
npm run desktop:prepare
node scripts/check-production-library.mjs
node --import tsx scripts/desktop/check.ts
node_modules/.bin/tauri build --bundles app
MK_REPORT=/tmp/transport.json node scripts/desktop/baseline.mjs --native
MK_REPORT=/tmp/fullscreen.json node scripts/desktop/baseline.mjs --editor --preview-fullscreen --expect-native-proxy
```

## อัปเดตการเลือกและมิกซ์ระหว่างเล่น • 22 ธันวาคม 2026

- Timeline ใช้รายการ ID เดียวสำหรับ Inspector, highlight และคำสั่งแก้ไข เมื่อรายการว่างจะไม่มีคลิปสำรองให้ Delete เลือกเอง
- คลิกพื้นที่ว่างหรือ Escape เพื่อล้าง คลิก Cmd/Ctrl เพื่อเพิ่มหรือลบรวมถึงรายการสุดท้าย Shift เลือกช่วงบนแทร็กเดียวกัน ต่างแทร็กจะเพิ่มเฉพาะปลายทาง ปกติกลุ่มที่ลิงก์จะถูกเลือกพร้อมกัน ใช้ Option/Alt คลิกเพื่อเลือกสมาชิกเดี่ยว หรือร่วมกับ Cmd/Ctrl เพื่อสลับสมาชิกโดยยังคงลิงก์การเคลื่อนที่ไว้
- Native Live ที่ใช้ AVAudioMix คงแทร็กที่ปิดเสียงไว้และส่งค่า gain ตามลำดับ segment ผ่านคำสั่ง gains แยกจากการเปิด recipe ใหม่ ตาราง track อยู่กับ AVPlayerItem เดิมและสร้าง volume ramp ใหม่ตามตำแหน่งคลิป รองรับ gain 0–1 สำหรับเส้นทางนี้
- ชุดทดสอบ Editor ตรวจเปลี่ยน mute และ gain ระหว่างเล่นเสียงสองคลิปบนภาพสองคลิปที่ 24 fps โดยตรวจ surface เดิม ปุ่ม Pause นาฬิกาที่เดินต่อ และจำนวน render job การตรวจนี้ยังไม่วัดสัญญาณที่ลำโพงหรือ latency ของ gain
- Title, Auto-duck, EQ, boost และงานที่ยังต้อง Render ใช้แคชตามตารางด้านบน การปรับ pan และมิกซ์สดบนภาพที่ render ไว้ยังเป็นงานถัดไป

## P2 • Native stereo mixer • Preview protocol 12

บน Mac ที่เปิด AVFoundation ใช้ [pictureSequence](../src/models/realtimeMix.ts) เพื่อให้การเปลี่ยน gain, stereo balance, mute และ solo ใช้ภาพและงาน Preview เดิม การส่งออกยังอ่าน Sequence จริงเสมอ เมื่อใช้ภาพจาก Preview จะปิดเสียงรวมของ AVPlayer เพื่อไม่ให้ได้ยินซ้ำ

- [desktop-audio](../providers/desktop-audio.ts) เตรียมเสียงสเตอริโอ PCM 48 kHz ตาม trim, speed และ EQ เมื่อเปิดชุดคลิปครั้งแรก การปรับปุ่มมิกซ์ไม่เปลี่ยนคีย์เสียง การเปลี่ยน EQ อาจเตรียมเสียงใหม่
- [Native mixer](../src-tauri/native/timeline-mixer.m) ใช้ AVAudioSourceNode แปลงเวลา host ไปยัง AVPlayerItem timebase ชดเชย trim handle แล้วผสม sample ตาม offset, fade และ crossfade ปรับ gain แบบค่อยเป็นค่อยไปเพื่อลดคลิก ปิดเสียงพูดแล้ว sidechain ปล่อยระดับเพลงคืน
- Pan เป็น stereo balance ช่วง −100 ถึง 100 ตรงกลางรักษาซ้ายขวาเดิม สุดซ้ายปิดช่องขวาและกลับกัน ดับเบิลคลิกเพื่อกลับกึ่งกลาง สอดคล้องกับ FFmpeg pan ตอนส่งออก
- Preview ใช้ envelope แบบ peak และจำกัดระดับที่ ±0.95 ส่วน Export ใช้ FFmpeg sidechaincompress และ alimiter จึงอาจตอบสนองต่างกันบ้าง
- การเปิด Normalize Loudness ยังใช้เสียงที่ประมวลผลทั้งเรื่อง เช่นเดียวกับการกลับไปใช้ rendered audio เมื่อระบบเสียงไม่พร้อม งบแคช PCM อยู่ที่ 512 MiB ประมาณ 46 นาทีของเสียงสเตอริโอรวมทุกคลิปก่อนหัก overhead

ทดสอบวงจร duck, mute และ pan แบบออฟไลน์ด้วยคำสั่งนี้

```sh
clang -fobjc-arc -fblocks -O2 scripts/desktop/check-mixer.m -framework Foundation -framework AVFoundation -framework CoreMedia -o /tmp/mk-mixer-test
/tmp/mk-mixer-test
```
