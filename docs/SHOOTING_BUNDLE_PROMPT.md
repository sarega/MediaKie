# Prompt สั่งแก้ Shooting ใน MediaKie

คัดลอกข้อความด้านล่างไปใช้ใน Codex ที่เปิด repo MediaKie

```text
ลงมือแก้ MediaKie ตาม docs/SHOOTING_BUNDLE_SPEC.md ทุกระยะ A → B → C และบันทึกผลใน docs/AUDIT_REMEDIATION_HANDOFF.md หัวข้อ ST01–06 อ่าน AGENTS.md และ docs/SHOOTING_PRD.md ก่อนเริ่ม ใช้ข้อกำหนดใหม่เมื่อ S10/S11 ขัดกัน ตรวจ git status และ HEAD จริง รักษางานอื่นใน working tree

เป้าหมายคือเจนซ้ำซ้อนใน Shot เดิมโดยไม่ ripple ทุก Take มี Bundle ต้นทางครบ เปิดจากคลิปที่ตัดแล้วได้ แตก New Bundle เป็น Version อิสระได้ และเลือกช่วงจากหลาย Take แบบ DAW ให้เล่นและ Export เป็นคลิปเดียว

เริ่มจากเขียน regression tests ยืนยันปัญหาเดิม ตรวจ ShootingDirectorPanel, ShootingTracks, SequenceEditor, shootingTakes, shootingCompiler, sequence, project persistence, shared-library cleanup และเส้นทาง Preview/Export จริง แก้เฉพาะเส้นทางที่เกี่ยวข้อง รักษาพฤติกรรม Insert ปกติของ Editing

A. ทำ project persistence, migration, job reconciliation และ safe insert กันผลลัพธ์ทับกัน ป้องกัน cleanup ลบสื่อใน Bundle
B. ทำ Take Stack, Open in Shooting, New Bundle และ Version ผูกด้วย ID ถาวร เลือกทั้ง Take ด้วย Comp หนึ่งช่วง ป้องกันสำเนาและ Split แก้กันเอง
C. ทำ lanes แบบยุบได้ ลากเลือกช่วงและปรับขอบแบบ non-destructive รองรับ Take สั้น Undo/Redo และทดสอบ Preview/Export ด้วยสื่อจำลองที่แยกภาพและเสียงแต่ละ Take ได้

ใช้ค่าเริ่มต้นตาม Spec พร้อมรายงานสมมติฐาน ใช้ ToggleSwitch พร้อม ON/OFF และ SelectionToggle หรือปุ่มที่เห็นสถานะชัด รองรับคีย์บอร์ด ห้ามเพิ่ม checkbox สี่เหลี่ยมเล็ก

ทดสอบแต่ละระยะตามเกณฑ์ใน Spec แล้วทำระยะถัดไปต่อ ใช้ mock provider และโปรเจกต์ทดสอบ ห้ามใช้เครดิตจริงหรือ cleanup สื่อจริง รัน tsc --noEmit ผ่าน TypeScript ใน repo, npm run check:shooting, npm run check:audit, BROWSER_FIXTURE=SHOOTING npm run check:layers และ BROWSER_FIXTURE=SEQUENCE_EDITOR npm run check:layers รวม regression ใหม่เข้า test scripts ตรวจไฟล์ export จริงด้วย

บันทึกผลราย ST ใน Audit แยกผ่าน/ไม่ผ่าน/ยังไม่ได้ทดสอบ พร้อมไฟล์และคำสั่ง สรุปวิธีทดลองให้ผู้ใช้ อย่าปิดงานจาก unit test อย่างเดียว ขอบเขตคำสั่งนี้จบที่โค้ด เอกสาร และการทดสอบในเครื่อง ยังไม่ bump version, ติดตั้งทับแอป, commit, push หรือ release
```
