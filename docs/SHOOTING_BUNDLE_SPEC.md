# Shooting · Take Stack และการเลือกช่วงแบบ DAW

สถานะข้อกำหนดสำหรับพัฒนา อ้างอิง [Audit ST01–06](AUDIT_REMEDIATION_HANDOFF.md) และ [PRD เดิม S10–11](SHOOTING_PRD.md)

## ประสบการณ์ที่ต้องได้

1. เลือกคลิปใน Editing แล้ว Open in Shooting เห็น Take และ Bundle ของคลิปนั้น แม้ playhead อยู่ที่อื่น หรือ Reference Tracks ถูกแก้ไปแล้ว
2. Generate New Take เพิ่มตัวเลือกในกองเดิมตาม shotId โดยไม่ขยับเวลา ไม่เพิ่มเลเยอร์ V2/V3 และไม่เปลี่ยนงานที่เลือกไว้ระหว่างรอ
3. เลือก Take ทั้งชิ้นได้ในคลิกเดียว ปกติ Timeline แสดงคลิปเดียวพร้อมจำนวน Take เปิด lanes เฉพาะเมื่อต้องการเลือกช่วง
4. New Bundle from Take คัดลอกชุดต้นทางเต็มจาก Take ที่ระบุ แม้คลิปเหลือเพียงบางช่วง แก้ชุดใหม่ได้อิสระ และย้อนกลับชุดเก่าได้
5. เมื่อเปิด Comp ให้เห็นแหล่งของทุกช่วง เลือกช่วงใดแล้วเปิด Bundle ของ Take นั้นได้โดยตรง

## แบบข้อมูลที่เสนอ

ชื่อฟิลด์ปรับให้เข้ากับ schema จริงได้ ข้อสำคัญคือแยกอายุข้อมูลออกจากการตัดต่อ

| ข้อมูล | สิ่งที่ต้องเก็บ |
|---|---|
| Shot | shotId ถาวร, timebase, รายการ Takes และ Comps อ้างอิงได้ข้าม Sequence ในโปรเจกต์เดียวกัน |
| Bundle revision | bundleId, parentBundleId, sourceTakeId, ช่วงต้นฉบับเต็ม, ข้อมูลอินพุตที่ตรึงตอนส่ง |
| Take | takeId, shotId, bundleId, requestId, outputAssetId, fps และจำนวนเฟรมจริง แยกจากสถานะ polling |
| Comp | compId และ segments เรียงเวลา แต่ละช่วงมี takeId, startFrame, endFrame, sourceInFrame |
| Timeline instance | clipId, shotId, compId, ขอบเขตการตัด, speed, effects, transform และตำแหน่งใน Sequence |

**ค่าเริ่มต้นที่เสนอสำหรับ Version** ทุก Generate มี Take ID และ snapshot revision ใหม่ แม้อินพุตเหมือนเดิม การกด New Bundle สร้าง Version ที่แก้ได้จาก snapshot ใดก็ได้ เก็บสายสัมพันธ์ไว้ในช็อตเดิม การนำไปสร้างช็อตอิสระให้ใช้คำสั่งแยกและออก shotId ใหม่ การสร้าง Version เองไม่เพิ่มคลิปบน Timeline

**ข้อมูลที่ตรึงตอนส่ง** เก็บ direction, prompt ที่ compile, override และ prompt ที่ส่งจริง, model/provider, ratio, resolution, duration, camera/lens, scene rules และพารามิเตอร์ที่ใช้จริงทุกตัว เก็บภาพ เสียง วิดีโอ First/Last Frame และ Reference ทั้งชุดพร้อม stable asset ID, ลำดับ slot, role, source trim, offset, สถานะ excluded/preview-only และสิทธิ์ส่งเสียง แยกส่วนที่ใช้ดูออกจากส่วนที่ส่งจริง ห้ามเก็บ token หรือ signed URL ให้สร้าง URL ใหม่เมื่อจำเป็น หากสื่อหายให้แสดงรายการและทาง relink ห้ามแทนด้วยสื่อจาก playhead อัตโนมัติ

## ระยะพัฒนาและเกณฑ์รับงาน

### A · ความปลอดภัยและการเก็บข้อมูล ST01–05

- เก็บ snapshot และงานลง project storage ก่อนส่ง ใช้ requestId จับคู่ผลและอัปเดตสถานะล่าสุดทีละงาน รวมผลหลายงานบน state ล่าสุด เขียน Timeline ครั้งเดียว ตรวจ callback ซ้ำและ reload ห้าม auto-resubmit ถ้าเกิน grace โดยไม่มี log ให้แสดง Unknown พร้อมตรวจสถานะใหม่
- ตรวจงานซ้ำจากค่าที่ตรึงจริงรวม resolution, refs, prompt และ shotId กัน double click แต่ยอมให้สั่ง Take ใหม่โดยตั้งใจ
- ช็อตใหม่ลงได้เฉพาะพื้นที่ว่างครบช่วงที่ตำแหน่งเดิมเมื่อเปิด Auto-insert และบริบทยังตรง หากชน ล็อก ย้ายช็อต ลบคลิป หรือเปลี่ยน Sequence ให้เก็บผลใน Takes โดยไม่เปลี่ยน Timeline ภาพเข้า Board candidate เท่านั้น
- อ่านโปรเจกต์เก่าได้ นำเข้าประวัติเดิมแบบทำซ้ำได้โดยไม่เพิ่มรายการซ้ำ เก็บต้นฉบับไว้ ระบุข้อมูลเก่าที่กู้ไม่ได้ ป้องกัน Cleanup ทั้งตอน scan และก่อนลบ รวมถึงสื่อของ Take ที่ไม่ได้เลือกและ Version เก่า
- ทดสอบ V1 10s เจน 5s ที่ 3s แล้วคลิปเดิมยังยาว 10s, V2 ล็อก, 2 งานสำเร็จพร้อมกัน อีกงานล้มเหลวช้า, callback ซ้ำ, logs ว่าง, เปิดใหม่เกิน 100 Takes และ cleanup dry-run

### B · Take Stack และ Version ST04, ST06

- ใช้ shotId ที่ตรึงตอนส่ง ห้ามเดาจากเวลาอย่างเดียว ช็อตแรกใช้ Comp หนึ่งช่วง Take เพิ่มเติมคง Comp เดิมจนผู้ใช้เลือกเอง
- Trim, Split, Move, Duplicate, Speed, Effects และย้าย Sequence ต้องรักษาลิงก์ต้นทาง แก้ Comp ของสำเนาหรือครึ่งหนึ่งหลัง Split โดยไม่เปลี่ยนอีกชิ้น ใช้ copy-on-write หรือเทียบเท่า
- ทดสอบเจน 4 Take ที่ 5–10s เหลือคลิปเดียว ช็อตถัดไปเริ่มเท่าเดิม ตัดต้นฉบับ 10s เหลือ 3s แล้วเปิดเห็นครบ 10s สร้าง Version เปลี่ยน ref แล้วของเดิมไม่เปลี่ยน ปิดเปิดใหม่และ Undo/Redo ได้

### C · Comping ST06

- ลากเลือกช่วงบน lane เพื่อแทนเฉพาะช่วงนั้น ตัดแบ่ง segment เดิมและรักษา source offset ด้านขวา ลากขอบปรับจุดตัด มี Preview เดี่ยว, New/Duplicate Comp, Undo/Redo และทางเลือกผ่านคีย์บอร์ด
- ใช้ช่วงเฟรม [start,end) บนเวลา Shot ก่อน Trim/Speed แปลง fps อย่างชัดเจน ห้ามอ่านเกินสื่อ Take สั้นให้เลือกได้เฉพาะส่วนที่มีจริง คง Comp เดิมนอกช่วงนั้น แสดงกรอบส่วนที่ใช้ใน Editing
- เริ่มด้วย Hard Cut และเสียงตาม Take ที่เลือก รักษาเสียงแทร็กภายนอก ใช้ตัวคำนวณช่วงเดียวกันใน Preview และ Export เก็บ Comp เป็นข้อมูลแก้ไขได้ ไม่ต้อง render ระหว่างเลือก
- ตัวอย่างรับงานที่ 24 fps ใช้ T1 [0,48), T3 [48,144), T5 [144,192), T2 [192,240) ได้คลิปเดียว 240 เฟรม ตรวจภาพและเสียงก่อนและหลังทุกจุดตัดทั้ง Preview และไฟล์ Export ทดสอบทับช่วงย่อยแล้ว Undo และเปิดโปรเจกต์ใหม่
- แยกงานต่อยอด Source slip, เลือกเสียงอิสระ และ Dissolve ออกไปหลังผ่านกรณีพื้นฐาน
