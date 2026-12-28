# คำสั่งรับช่วง Editing E1–E5

## ตรวจฐานก่อนส่งต่อ

เริ่มพัฒนาจาก e903b51 หลัง v2.60.0 ฟังก์ชันทั้งห้าระยะทำแล้วถึง 270fa59 และเพิ่มยอดไฟล์ต้นทาง Take ใน /api/project-archives/inspect ที่ 96021e1 รุ่น 2.61.0 รวม Fit the Gap จาก c5faf7d และงาน Shooting กับ Voice ด้วย ตรวจ `git status -sb`, `git log -7 --oneline` และรายการท้าย [LOG.md](LOG.md) เทียบกับ [HANDOFF.md](HANDOFF.md) ก่อนทำงาน ถ้าเครื่องปลายทางยังมีเพียง v2.60.0 ให้ตรวจว่ามี commit E5 หรือยัง เลขรุ่นเพียงอย่างเดียวระบุการมีโค้ด E1–E5 ไม่ได้

สำหรับการย้ายเครื่อง ตรวจว่า branch ต้นทางมี commit ตามที่ต้องการก่อนใช้ `git pull --ff-only origin main` บน main ที่สะอาด หากงานยังอยู่ในเครื่องให้ใช้ชุด commit จากผู้ส่งแทน เก็บการแก้ในเครื่องปลายทางไว้เสมอ ZIP กับ editing-local.patch ที่ทำจาก 4b5277a เป็นชุดเก่าก่อน 2.60.0 ข้อมูลโปรเจกต์ย้ายด้วย Export Package และ Import as New แยกจากซอร์ส

## คัดลอกข้อความด้านล่างให้ Agent

> ทำงานใน MediaKie อ่าน AGENTS.md, docs/virtual-production/EDITING_E1_E5.md, HANDOFF.md และรายการท้าย LOG.md ก่อน ตรวจ git status -sb และ git rev-parse HEAD เก็บงานค้างรวมไฟล์ที่ Git ยังไม่ติดตาม
>
> รับช่วงตรวจ Editing ที่ทำครบ E1–E5 แล้ว ตรวจว่ามี src/models/audioEdit.ts, src/components/TrackMixer.tsx และ scripts/check-audio-edit.ts ถ้ายังขาด ให้ตรวจฐานและ commit ก่อนลงมือ หลีกเลี่ยงการเขียนฟีเจอร์ซ้ำหรือใช้ patch เก่าทับงาน
>
> ใช้ชุด 24 fps ยาว 10 วินาทีจาก HANDOFF ในพื้นที่ทดสอบแยก ตรวจ Replace และ Precision Trim, Curve และ Split, Compare สองรอยต่อ, การสลับภาพ Take 3 กับเสียง Take 5 และ J/L Cut พร้อม Mixer หลัง Import as New ตรวจ Bundle, Prompt, Reference และ Comp หลังเปิดซ้ำ ใช้สื่อจำลอง งดเรียก AI แบบเสียเงิน และรักษาโปรเจกต์จริงไว้
>
> รัน npm run lint, npm run build, npm run check:sequence, node scripts/check-project-transfer.mjs และ npm run check:production ถ้าแก้ Native ให้เพิ่ม npm run desktop:prepare, npm run desktop:test, สร้างแพ็กเกจ Mac จากชุดโค้ดเดียวกัน แล้วตรวจ verify-package.mjs, baseline.mjs --mix และ --editor --preview-fullscreen --expect-native-proxy --audio-edits ตาม LOG เก็บคำเตือนสี WebKit แยกจาก AVFoundation
>
> บันทึกผลการตรวจจริงและสิ่งที่ยังค้างใน LOG และ HANDOFF เน้นการฟังผ่านอุปกรณ์ของผู้ตัดต่อ ความต่อเนื่องในการแพน และการทดสอบ Windows เมื่อต้องส่งต่อถึงระบบนั้น ให้ระบุ commit หรือ patch ล่าสุดพร้อมจุดย้อนกลับ การออกเวอร์ชัน ติดตั้งทับ และ push ให้ทำตามคำสั่งของผู้ใช้ในรอบนั้น
