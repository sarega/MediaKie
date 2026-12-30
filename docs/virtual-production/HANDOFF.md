# รับช่วง MediaKie · Virtual Movie Production

อัปเดต 30 ธันวาคม 2026 · 3.0.3 · [การตรวจรอบ 01–06](v3/PROGRESS.md) · [ลองสองธีมและตัวอย่าง 10 วินาที](v3/TEST-MORNING.md)

[เป้าหมาย](PRD.md) · [ลำดับงาน](ROADMAP.md) · [ข้อมูลและคำสั่ง](ARCHITECTURE.md) · [วิธีทดลอง](PILOT.md) · [หลักฐานและข้อจำกัด](LOG.md) · [โมเดลเสียงและสิทธิ์](SOUND_MODELS.md)

## ร่างและสเก็ตช์ · 3.0.3 · 30 ธันวาคม 2026

เลือก **ไอเดีย → ร่างภาพ → ดูแบบ** หรือกด **เครื่องมือทั้งหมด** เพื่อเปิดแผงพร้อมกัน สลับธีมจากไอคอนดวงอาทิตย์หรือพระจันทร์ ลองส่งแบบที่อนุมัติไป **ภาพ → 3 มิติ** แล้วตรวจภาพด้านหน้าก่อนสั่งสร้าง [วิธีลองบน Mac](v3/TEST-MORNING.md)

## หน้าต่างผู้ช่วยและ Camera Lab · 3.0.2 · 30 ธันวาคม 2026

กด **⌘ ⇧ K** เพื่อเปิด [หน้าต่างผู้ช่วย](v3/AGENT-WINDOW.md) แยกจาก Studio เลือกวัตถุในแปลน Camera Lab แล้วสั่ง “ล็อกด้านซ้าย” หรือ “เลนส์ 50 มม.” ดูชื่อช็อตและเฟรมก่อนกดใช้ สลับไป Shooting หรือ Editing เพื่อดูรายการคำสั่งของหน้านั้น ปรับคีย์ลัดใน **ตั้งค่า → คีย์ลัด → Camera Lab / ผู้ช่วย**

## Story และ Camera Lab · 3.0.1 · 30 ธันวาคม 2026

ลองย่อและขยายหน้าต่าง Story ดูขอบล่างของ Visual Direction และ Project Details แล้วเปิดภาพแนวตั้งใน References จากนั้นลองเลือกวัตถุ ดับเบิลคลิกตั้งโฟกัส และปรับความยาวช็อตใน [พรีวิวกล้อง](v3/PHASE-04.md)

## Workshop · 3.0.0 · 30 ธันวาคม 2026

เปิด **Workshop → Story Board** เพื่อสร้างฉากซ้อมและตัด A/B บนเสียงเดียวกัน ส่งไป Camera Lab เพื่อกำกับคีย์และจัดฉากด้วยพรีเซ็ต แล้วส่ง Animatic ไป Production เพื่อเทียบไกด์และเตรียมชุด Shooting ทีละช็อต เลือก V2 ที่ว่าง เก็บ V1 และเสียงเดิมได้ เมื่อย้อนจาก Shooting หรือ Editing ผ่าน **ตัวเลือกตัดต่อ → เปิดในเวิร์กช็อป** จะเปิดเฉพาะช่วงสำหรับทำร่างก่อนกลับไทม์ไลน์

- [ความต่อเนื่องและการเลือกฉบับ](v3/PHASE-03.md) · [โมเดล 3D และแก้ไกด์เฉพาะภาพ](v3/PHASE-04.md) · [เทียบเทคและส่งออก](v3/PHASE-05.md)
- [วาดจาก iPad พูดคำสั่ง และอ้างอิงจากสื่อ](v3/PHASE-06.md) ใช้เฉพาะเครือข่ายที่ไว้ใจได้ การวาดส่งผ่าน HTTP การถอดเสียงในเครื่องขึ้นกับภาษาที่ macOS รองรับ ตรวจคำและสิ่งที่จะแชร์ก่อนส่ง
- ใช้โปรเจกต์ซ้อมแยกเมื่อลองกับบัญชีจริง การสร้างสื่อที่คิดเงินและการประเมินภาพปากต้องให้ผู้กำกับทดสอบเอง

## Library Manager · 2.70.0 · 29 ธันวาคม 2026

เปิด [จัดการสื่อ](../PROJECT_ASSET_MANAGER.md) จาก Library หรือการ์ดโปรเจกต์ เลือกต้นทางและปลายทางก่อนคัดลอกหรือย้าย สื่อที่ใช้ในร่างหรือการอนุมัติของ Workshop ยังถูกป้องกันแม้ไม่ได้เปิดช็อตนั้นอยู่ การคัดลอกไฟล์ไปอีกโปรเจกต์จะสร้าง ID ใหม่ในปลายทาง คงการอนุมัติและการผูกช็อตไว้ในต้นทาง

## MediaKie 3.0 · รอบ 02 สลับผู้ช่วย · 29 ธันวาคม 2026

เปิด [คู่มือผู้ช่วยใน Workshop](v3/PHASE-02.md) เพื่อใช้ **MediaKie Agent / Codex CLI / Claude Code CLI** ในแผงขวาหรือแผงลอย เริ่มด้วยเครื่องมือวาดในเครื่องได้ทันที กดตรวจก่อนส่งและให้สิทธิ์แยกต่อคำขอ คำตอบที่มาช้าเข้าในประวัติของชิ้นงานเดิม การรับ A/B สร้างรุ่นลูกโดยไม่แก้ภาพอนุมัติหรือการเลือกใช้ในช็อต

ตรวจผลการทดสอบตัวเชื่อมกับ [ทะเบียนงาน](LOG.md) ก่อนอ้างว่าใช้โมเดลออนไลน์จริง แยกการพบโปรแกรม การยืนยันบัญชี การทดสอบกับเซิร์ฟเวอร์จำลอง และการตอบจากผู้ให้บริการจริง

## MediaKie 3.0 · รอบ 01 บนฐาน 2.68.1 · 29 ธันวาคม 2026

เริ่มจาก [วิธีลองโปสเตอร์ในแอป](v3/PHASE-01.md) เปิด Workshop → ร่างและสเก็ตช์ กด **ลองตัวอย่างโปสเตอร์** ในโปรเจกต์ว่าง หรือเลือกภาพจาก Library → โปรเจกต์นี้ → ร่างในเวิร์กช็อป ผล A/B มาจากตัวจำลองในเครื่อง การอนุมัติสร้าง PNG ของรุ่นที่เลือก การผูกช็อตและการอนุญาตส่งภาพทำแยกกัน

ดู [PRD 3.0](v3/PRD.md) และ [แผนรอบถัดไป](v3/IMPLEMENTATION.md#slices) สำหรับ Story และ [พรีเซ็ต 3D](v3/PRD.md#camera) การลอง [ฉากโรงหนังสามช็อต](v3/mali-cinema.previs.json) ใน Camera Lab ใช้ [วิธีเปิดไฟล์ฉาก](v3/IMPLEMENTATION.md#pilot) ตัวอย่างกล้องนี้แยกจากชิ้นงานบนกระดาน

## Camera Lab และภาษา · 2.68.1 · 29 ธันวาคม 2026

รุ่นนี้รวม Workshop 2.67.0 และการควบคุมกล้องกับภาษาจาก 2.68.0 ตรวจใน Settings ว่าแอปและเซิร์ฟเวอร์ขึ้น 2.68.1 ตรงกัน หลังบิลด์ Mac ใช้ `node scripts/desktop/verify-package.mjs` ตรวจเลขรุ่นของแอปทั้งสองช่องกับ `package.json` หากต้องกลับไปเปิดในรุ่นเก่าที่รู้จักเฉพาะคีย์หัวท้าย ให้สำรองโปรเจกต์ก่อน

- เลือก **Settings → General & Providers → Interface language → ไทย** ลองกดยกเลิกก่อน จากนั้นเลือกอีกครั้งแล้วบันทึก ตรวจว่าชื่อช็อต บท ค่าของโมเดล และปุ่มลัดเหมือนเดิม เปิดแอปใหม่เพื่อตรวจภาษา
- เปิด **เวิร์กช็อป → ฉากใหม่ → ตัวอย่างการเคลื่อนกล้อง** ดู [วิธีใช้คีย์เฟรม](WORKSHOP_PREVIS.md#camera-keys) เลื่อนหัวอ่านภายในช็อต กด K ลากบนภาพเพื่อแพนและก้มเงย ลองเลื่อนเวลาโดยลากข้าวหลามตัด เปิดกราฟแล้วลากจุดเพื่อแก้ค่าเดียว ตรวจ Undo และคีย์ข้างเคียง
- ลองปรับเวลาช็อต ใช้ท่าเคลื่อนกล้องที่คีย์ต้นทาง และตรวจผลเมื่อเลื่อนแผงกล้อง วัตถุ และผังฉากลงสุด ส่งไปทั้งถ่ายทำและตัดต่อ ตรวจเวลาเปิดเล่นและทิศทางที่เปลี่ยนตรงคีย์
- ใช้ `npm run check:language` และ `npm run check:camera` ก่อนรัน `npm run check:workshop` ตรวจการเปิดซ้ำบน Mac ด้วย `npm run desktop:workshop` หลังบิลด์ ข้อมูลการเพิ่มภาษาอยู่ใน [คู่มือระบบภาษา](../../src/i18n/README.md)

## ทดลอง Camera Lab ใน Workshop · 2.67.0 · 29 ธันวาคม 2026

เปิด **Workshop → รถเข็น 3 ช็อต** เลือกการ์ดช็อตที่สอง กด **เพิ่มช็อต** ตั้งชื่อ เลือกเลนส์คีย์แรกและท้าย ปรับเวลา แล้วลากการ์ดไปจุดใหม่ ตรวจผังฉากและกด **ส่งไปทำ Animatic → Shooting** ดู Bundle สี่ก้อนกับภาพหัวท้าย ลองเล่นและสลับเป็น Editing บนไทม์ไลน์เดียวกัน กลับไปแก้กล้องใน Workshop แล้วส่งอีกครั้งไป Editing เพื่อเปิดไทม์ไลน์รุ่นถัดไป

ดู [ขอบเขตที่ใช้ได้และรูปแบบไฟล์](WORKSHOP_PREVIS.md#camera-lab-in-app) ทดสอบผ่าน `npm run check:workshop` และหลังบิลด์แอป Mac ใช้ `npm run desktop:workshop` กับสำเนาทดสอบ

## ทดลอง Workshop ก่อนมีบท · ต้นแบบแยก · 29 ธันวาคม 2026

อ่าน [สเปกและผลทดลอง Workshop](WORKSHOP_PREVIS.md) ประกอบ VP-D ตัวอย่างแยกจากแอปใช้ชื่อ **รอบสุดท้าย** เปิด `MediaKie-Workshop.html` ในเบราว์เซอร์ที่มี WebGL 2 หรือใช้ **Projects → Import Project → Import as New Project** กับ `Rop-Sut-Thai.kaiproject.zip` ที่ส่งแยก เปิด Video Editor สลับ **01 · Animatic** และ **02 · Storyboard** แล้วดูสามกลุ่มใน Shooting ใน HTML เลือก **ส่งออก → MediaKie · Animatic + Storyboard** เพื่อสร้างโปรเจกต์จากงานที่แก้เอง หรือเลือก **Animatic · MP4** เพื่อดูติดต่อกันทั้งฉาก เครื่องที่เข้ารหัส H.264 ไม่ได้ยังส่งออก Storyboard ภาพนิ่งได้ เก็บไฟล์ Workshop แยกถ้าต้องการปรับเส้นวาดหรือกล้องต่อ ไม่มีการจับคู่ iPad หรือเรียกโมเดลออนไลน์ในไฟล์นี้

<a id="shooting-reference-bundles"></a>

## ทดลอง Reference Bundle และ Start + End ใน 2.64.0

เปิด **Projects → Import Project…** เลือก `Shooting-River-2.64.0.kaiproject.zip` ที่ส่งแยกจากแอป หากมีสำเนาเดิมให้เลือก **Import as New Project** แล้วเข้า **Video Editor → Shooting** จะเห็น 2 ช็อต ช็อตละ 5 วินาที มีภาพหัวท้าย คำกำกับการเคลื่อนไหว และไกด์กล้องร่วม ลองได้ถึงขั้นตรวจภาพก่อนกด Generate โดยไม่ใช้เครดิต

| สิ่งที่อยากลอง | วิธีทำ |
|---|---|
| ลบแทร็ก | คลิกชื่อ **Unused** แล้วกด Delete หรือ Backspace หรือกดถังขยะที่หัวแทร็ก ถ้ามีเนื้อหาให้ยืนยันก่อน ลอง Undo เพื่อคืนแทร็ก ถ้าคลิกที่ชิ้นงานแทนหัวแทร็กจะลบเฉพาะชิ้นที่เลือก |
| จัดหลายช็อต | คลิกลูกศรหน้า **01 ออกเรือ** เพื่อพับช็อตเดียว หรือคลิก **Bundles · 2** เพื่อพับทั้งหมด ลากแถบ **02 ข้ามอ่าว** ไปด้านขวา ชิ้นใน Start, End และ Action เลื่อนพร้อมกัน ส่วน Shared อยู่ที่เดิม กด Esc ระหว่างลากเพื่อยกเลิก |
| สร้างกลุ่มเอง | เลือกแถบช็อต กด **Ungroup** แล้วกด **Deselect** จากนั้น Shift หรือ ⌘/Ctrl คลิกแต่ละชิ้น คลิกซ้ำพร้อมปุ่มเดิมเพื่อนำออกจากที่เลือก หรือกวาดกรอบจากพื้นที่ว่าง กด **Bundle** หรือ ⌘/Ctrl+G เลือกหัวแทร็กหลายอันเมื่อต้องการรวมทุกชิ้นบนแทร็กเหล่านั้น |
| เพิ่มหรือนำออก | ลากชิ้นอิสระหรือไฟล์จาก Bin ลงแถบชื่อ Bundle เลือกสมาชิกเฉพาะชิ้นด้วย ⌘/Ctrl คลิกหลัง **Deselect** แล้วกด **Detach** เมื่อต้องการเอาออกแต่เก็บชิ้นไว้ ใช้ **Duplicate** (⌘/Ctrl+D) เพื่อทำช็อตถัดไปในพื้นที่ว่าง |
| รวมเฉพาะช่วง | เลือกไกด์อิสระอย่างน้อยสองชิ้นที่ยาวเกินช่วงกำหนด กด I และ O ที่ขอบช่วง แล้วกด **Bundle In/Out only** ใช้ **Select In/Out** ถ้าต้องการเลือกทุกชิ้นในช่วงก่อน และ **Alt+X** เพื่อล้างขอบช่วง |
| ส่งช็อตเดียว | คลิกชื่อ Bundle แล้วกด **Use for shot** เพื่อกำหนดช่วงสีม่วงตามช็อต ระหว่างอยู่ในช่วงนั้นการสร้าง Video Take ใช้กลุ่มนี้กับไกด์กลาง กด × ที่ชื่อกลุ่มในแถบเครื่องมือเพื่อกลับมาใช้ทุกกลุ่ม |
| ใช้ภาพหัวท้ายบน V3 | เลือก **01 ออกเรือ → Use for shot → Final Video → Start + End** เลือก **01 Departure** และ **02 Crossing** จาก **From refs…** จากนั้นเลือก **V3** และตรวจ Duration ช็อตถัดไปใช้ **02 Crossing** กับ **03 Dusk** ได้ ภาพ V1 มีอยู่เต็มสิบวินาทีตลอดการทดลอง |

แต่ละช่องรับภาพจาก **Library** หรือจับเฟรมด้วย **Capture** จากเลเยอร์ที่เลือกตรง playhead ได้ กด **Use for shot** เพื่อปัก **Anchor** ที่ต้นช็อตและเปลี่ยนไปใช้คู่ภาพของช็อตนั้น แผงจำคู่ภาพแยกตาม Bundle ระหว่างเปิดใช้งาน การเลื่อนออกนอกช่วงเพื่อหาเฟรมยังคงภาพและจุดวางไว้ กด **Sync** เพื่อย้ายจุดวางมาตาม playhead ปัจจุบัน กด **Swap** เพื่อสลับภาพได้ ตรวจคู่ภาพ พรอมต์ ระยะเวลา และแทร็กก่อนส่ง

**Generate** ส่งคำขอจริงและอาจใช้เครดิต ผลของ **Start + End** ลง Timeline ตามความยาวไฟล์ที่ได้ เมื่อพื้นที่ไม่ว่างหรือถูกล็อก ผลจะอยู่ที่ **Ready** ให้เลือกแทร็กอื่น งานที่ต้องการเพิ่มเป็น Take ในกองเดิมให้ใช้ **Video Take** และงานที่ต้องปรับให้พอดีช่องว่างให้ใช้ **Fit Gap / Continue**

ตรวจซ้ำด้วย `node --import tsx scripts/check-reference-bundles.ts` และหลัง build ใช้ `BROWSER_FIXTURE=REFERENCE_UI npm run check:layers` กับ `node scripts/check-project-transfer.mjs` บน Mac หลัง `npm run desktop:prepare` ใช้ `npm run desktop:keys` เพื่อตรวจ Delete และ Forward Delete ผ่าน AppKit หลังแพ็กแอปใช้ `npm run desktop:references` เพื่อลองบันทึก เปิดซ้ำ จับ PNG และวางผลจำลองที่ V3 โดยไม่ส่งงานจริง [สเปก](../SHOOTING_BUNDLE_SPEC.md#reference-bundles)

## ทดลอง Sound Studio ใน 2.63.0

1. เปิดสำเนาโปรเจกต์ เลือกช่วง 4–10 วินาทีบน V1 ด้วย **I / O** หรือเลือกช็อตแล้วกด **Sound Studio → Use clip** ทำต่อได้จากทั้ง Editing และ Shooting
2. ลองในเครื่องก่อนที่ **Generate → Voice guide** พิมพ์บทไทย กด **Review sound request → Make guide** แล้วเลือก **Takes → B · Preview** เทียบจังหวะกับภาพ
3. ลองรับคิวผ่านบัญชีที่ใช้อยู่ที่ **Astra cues → Codex** ตรวจเสียงต้นฉบับที่จะส่ง เปิด **Request a mixed WAV** ถ้าต้องการเสียงรวม กด **Open Codex draft** ตรวจร่างแล้วกดส่งใน Codex เอง กลับมากด **Read from Codex** ใช้ **Keep WAV in Library** สำหรับเสียงที่ต้องการเก็บ ถ้าเปิดร่างไม่ได้ให้ใช้ **Export for Codex** และนำเข้าไฟล์ตอบกลับ
4. เขียนคิวเองได้ด้วย **Start with my own cues or WAV → Add cue** หากต้องการให้ Codex ทำเสียงตามคิวที่แก้เสร็จแล้ว เปิด **Use reviewed cues · Codex Sound** เลือกสร้างไฟล์รวมหรือแยก แล้วกด **Read reviewed WAVs** สำหรับผู้ให้บริการอื่นให้ตรวจเวลาแต่ละคิวและแก้คำก่อนกด **Use cue** ถ้าต้องการเปลี่ยนเสียงอย่างเดียวลอง **Speech to speech** ถ้าต้องการเปลี่ยนคำใช้ **Dialogue** การใช้บริการภายนอกอาจมีค่าใช้จ่ายและต้องตรวจสิทธิ์เสียงก่อน
5. ฟัง **A · Original / B · Preview** เทียบช่วงรอยต่อ ตรวจว่า Timeline ยังไม่เปลี่ยนจนกว่าจะกดวาง เปิด **Fit full take to range** เมื่อต้องการปรับความยาว ใช้ **Add lane** เพื่อรักษาเสียงเดิม หรือเลือก **Replace V1 sound** เมื่อยอมรับการหรี่เสียงกล้องทุกอย่างในช่วงนั้นได้ ทดสอบ Undo, Redo และเปิดงานใหม่ในอีกโหมด

[วิธีเลือกช่องทาง Astra และข้อจำกัด](SOUND_MODELS.md) · [นำเข้าคิวด้วย CLI](ARCHITECTURE.md#sound-cues) · [สเปกเดิมที่เพิ่มขอบเขต](../SHOOTING_BUNDLE_SPEC.md#sound-studio)

## ทดลอง Frame to Prompt และช็อตก่อนหน้าใน 2.62.0

1. เปิดแอปบน Mac แล้วปรับขนาดหน้าต่าง กด ⌘Q แล้วเปิดใหม่ ขนาดควรเท่าเดิมภายในขอบเขตของจอ การเปิดพรีวิวเต็มจอชั่วคราวไม่ควรเปลี่ยนค่านี้
2. เปิดไทม์ไลน์ 1080p แล้วตั้ง AI Gen ของ Wan 3.0 ที่ 480p ลองปิดเปิดแผง สลับ Start, Fill Gap, Ref Img, Mixed และเปิดแอปใหม่ รุ่นที่ไม่มี 480p จะใช้ค่าที่รองรับชั่วคราว กลับมา Wan แล้วควรได้ 480p ขนาดไทม์ไลน์และค่าที่เก็บไว้กับช็อตเดิมต้องไม่เปลี่ยน
3. กด 1 frame แล้วเลื่อนแทร็กแนวนอนและแนวตั้ง ลากที่หัวและเส้น Playhead ไปกลับ ตรวจให้หัวกับเส้นตรงกันที่ต้น กลาง และท้ายเนื้อหา ชี้ปุ่มธงและลูกศรสองข้างเพื่อดูชื่อคำสั่ง Marker
4. ใน Library เปิดภาพหรือหยุดวิดีโอที่เฟรมที่จะใช้ กด **Image to Prompt / Frame to Prompt** ใน Editing ให้เลือกคลิปที่ต้องการแล้วกดใน Details เพื่อใช้เฟรมของคลิปที่ผ่านการตัด ปรับสีและจัดกรอบ ตรวจ Preview และ **Review context** ก่อนส่ง ปิด **Include story & timeline** เมื่อต้องการส่งเฉพาะภาพกับคำกำกับ เลือกโมเดลที่อ่านภาพได้ใน Settings หรือเปลี่ยนชั่วคราวในหน้าต่างนี้
5. **Analyze frame** อาจใช้เครดิต ผลคือพรอมต์ร่างใหม่จากภาพ พิมพ์แก้ได้ ใน Editing มี **Save prompt** และ **Use in AI Gen** การวิเคราะห์ไม่เขียนทับพรอมต์ต้นฉบับ ไม่ส่งไฟล์เสียงหรือวิดีโอทั้งชิ้น และไม่สั่งสร้างสื่อเอง
6. เลือกคลิป V1 ในห้องนั่งเล่น เปิด **AI Gen → Before** ตรวจชื่อช็อตและเฟรมแรกที่ล็อกไว้เป็นปลายทาง ใส่คำกำกับ เช่น “ผู้ชายคนเดิมกำลังเปิดประตูบ้าน ก่อนเดินเข้าห้องนั่งเล่น เก็บแสงเย็นและเสื้อสีเดิม” จะพิมพ์พรอมต์เองหรือใช้ **Frame to Prompt → Before → Use for earlier image** ก็ได้
7. เลือกภาพเริ่มจาก **Library** ได้โดยตรง หรือกด **Generate earlier image** ตรวจภาพใน **Preview** แล้วกด **Use as first frame** จากนั้นเขียนการเคลื่อนไหวเองหรือใช้ **Draft motion from still** แล้วกด **Generate Before video** ระบบจะสร้างภาพเคลื่อนไปข้างหน้าจากประตูเข้าหาเฟรมแรกของคลิปห้องนั่งเล่น หากต้องการทำช็อตถัดไปให้เลือก **After** ซึ่งล็อกเฟรมท้ายที่ผ่านการตัดต่อไว้เป็นจุดเริ่ม
8. ตรวจงานใน Library ก่อนกด **Insert Before** หรือ **Insert After** ตัวอย่างเช่น คลิปใหม่ 5 วินาทีและมีช่องว่าง 2 วินาทีจะขยับภาพกับเสียงด้านหลัง 3 วินาที หากมีพื้นที่พอจะไม่เลื่อนคลิปอื่น Undo ย้อนการแทรกทั้งชุด และไฟล์ที่เจนยังอยู่ใน Library ภาพนิ่งที่สั่งแทรกจะยาว 4 วินาทีตามค่าเริ่มต้นของ Editing
9. ถ้าต้นทางเปลี่ยน แทร็กที่ต้องเลื่อนถูกล็อก มี Transition ที่รอยต่อ หรือมี Cue เสียงหรือ Take ที่ต้องถูกผ่ากลาง ระบบจะหยุดให้ตรวจจุดแทรกก่อน หลังเปิดโปรเจกต์ใหม่ให้เลือกช็อต V1 แล้วพรีวิวผลจาก Project Library ใน Editing และกด Insert ใน Source details ตรวจชื่อคลิปและเวลาที่แสดงไว้ก่อนกด

### ตรวจซ้ำโดยไม่ใช้เครดิต

- `node --import tsx scripts/check-frame-prompt.ts` ตรวจการประกอบบริบท การส่งข้อมูลจำลองและการแทรก 1,152 กรณีที่เฟรมเรต 23.976 ถึง 60 fps
- บน Mac หลัง `npm run build` รัน `MK_REPORT=/private/tmp/mk-fullscreen.json node scripts/desktop/baseline.mjs --editor --preview-fullscreen --expect-native-proxy` เพื่อตรวจการคืนหน้าต่างจากเต็มจอ การเล่นสด 0.2× และการเรนเดอร์เมื่อซ้อนวิดีโอ 9 ชั้น
- หลัง `npm run build` รัน `BROWSER_FIXTURE=FRAME_UI npm run check:layers` เพื่อตรวจการใช้งานใน Chrome ด้วยสื่อจำลอง
- บน Mac หลังสร้างแอปแล้ว รัน `node scripts/desktop/verify-package.mjs` และ `npm run desktop:frames` ครั้งหลังใช้สำเนาแอป โปรเจกต์ชั่วคราว โมเดลจำลองที่ localhost และผลลัพธ์จำลอง ตรวจการส่ง PNG ก่อนอัปโหลด เฟรมต้นและท้าย การแทรกและ Undo แล้วเปิดแอปอีกครั้งเพื่อตรวจค่าที่บันทึก
- รูปแบบคำขออ้างอิง [DeepSeek V4.1 Flash](https://docs.kie.ai/market/deepseek-v4-1-flash), [Gemini 3.8 Flash](https://docs.kie.ai/market/gemini/gemini-3-8-flash) และ [Wan 3.0 Video](https://docs.kie.ai/market/wan/3-0-video) ของ Kie จุดที่ต้องประเมินกับงานจริงคือคุณภาพการตีความภาพ ความต่อเนื่องของกล้องและการเคลื่อนไหวที่โมเดลสร้าง

## ทดลอง Library และ Delete ใน 2.61.2

1. ใช้โปรเจกต์ทดสอบที่มีภาพกับวิดีโอ เปิด Library ทั้ง All projects และ This project เลือก Newest first วิดีโอที่เริ่มก่อนแต่เจนเสร็จทีหลังต้องขึ้นก่อนภาพ ตรวจเวลาเดียวกันที่ Video Editor และ Fill Gap
2. คลิกหัว **Project Library** ใน Video Editor ค้นด้วยคำในพรอมต์ภาษาไทยหรือชื่อไฟล์ สลับ Images, Videos และ Audio กด Preview เพื่อตรวจภาพ แล้วใช้ Add to timeline เมื่อต้องการใส่คลิปจริง
3. เปิด AI Gen → Fill Gap → Library ที่ Start Frame และ End Frame ลองเทียบภาพสองเวอร์ชันที่ 200% ด้วยลูกศร ซูมและตำแหน่งที่เลื่อนต้องคงอยู่เมื่อสลับภาพ จากนั้นลองเลือก Videos → Pick a video frame → End of clip → Use this frame โดยไม่ต้องส่งเจน
4. เลือกคลิปในไทม์ไลน์ แล้วพรีวิวไฟล์ล่าสุดจาก Bin กด Delete บนพรีวิวและในช่อง Original prompt หน้า Video Editor ต้องอยู่ที่เดิมและคลิปในไทม์ไลน์ยังอยู่ ตรวจว่าพิมพ์แล้วลบในช่องค้นหาได้ กลับไทม์ไลน์แล้วลอง Delete และ Undo
5. ลองลบไฟล์ทดสอบที่ยังไม่ใช้จาก Project หรือ Shared ตรวจตัวเลือก **This project and Shared Library** เปิดแอปใหม่แล้วค้นทั้งสองฝั่ง สำเนาในโปรเจกต์อื่นต้องยังใช้ได้ ส่วนปุ่มลบออกจาก Session Bin เอาออกเฉพาะรายการใน Bin
6. ลองเลือกรวมไฟล์ที่ถูกใช้อยู่กับไฟล์ว่างทั้งชุด ระบบต้องเก็บทุกไฟล์ไว้ถ้ายังใช้ในไทม์ไลน์, Shooting Bundle หรือเป็นอินพุตของงานเจน การลบไฟล์จริงย้อนกลับด้วย Undo ไม่ได้
7. รัน `npm run check:production` สำหรับกรณีลบแล้วเปิดใหม่ และ `BROWSER_FIXTURE=LIBRARY_UI npm run check:layers` หลังบิลด์ ทดสอบ `SEQUENCE_EDITOR`, `WORKSPACE_NAV` และ `SESSION_UI` เพิ่มเมื่อแก้ทางลัดหรือการรีเฟรชรายการระหว่าง Fit the Gap
8. บน Mac รัน `npm run desktop:prepare` แล้ว `npm run desktop:keys` เพื่อตรวจปุ่ม Delete และ Forward Delete ด้วย AppKit ใน WebKit ที่แยกข้อมูลไว้ชั่วคราว การทดสอบต้องเข้า Studio ก่อน Video Editor เพื่อให้มีหน้าที่ WebKit จะย้อนกลับไปได้จริง ตรวจทั้งการอยู่หน้าเดิมและการลบตัวอักษรในช่องค้นหา

## ทดลอง Settings และคีย์ลัดใน 2.61.1

1. เปิด Settings แล้วสลับ General, Storage, Model Manager และ Shortcuts กรอบกับปุ่มปิดควรอยู่ที่เดิม เลื่อนเฉพาะเนื้อหาของแต่ละหมวดได้ รุ่นแอปและเซิร์ฟเวอร์อยู่บนแถบหัว
2. ใน Video Editor กด `…` → **Customize shortcuts…** ค้นหา `marker` กด `M` แล้วลองกด `S` ระบบต้องแจ้งว่าชนกับ Split กด `Shift + R` แล้ว **Save shortcuts** จากนั้นลองกดที่ไทม์ไลน์ การกด `M` ต้องไม่เพิ่ม Marker แล้ว
3. ใช้ **Modified** เพื่อดูเฉพาะคำสั่งที่แก้ กดปุ่มลูกศรย้อนที่แถว Marker แล้วบันทึกเพื่อคืนค่าเดิมของคำสั่งนั้น ปุ่ม `+` เพิ่มคีย์ที่สอง ปุ่ม `×` ลบคีย์ กด Esc ขณะรอรับปุ่มเพื่อยกเลิกการเปลี่ยน
4. คีย์ลัดใช้ร่วมกันทุกโปรเจกต์ในโปรไฟล์แอปหรือเบราว์เซอร์นี้ เก็บเฉพาะส่วนที่แก้ใน `mediakie-editor-shortcuts-v1` และไม่ติดไปกับ ZIP ของโปรเจกต์ การคัดลอกและวางใน Shooting ใช้ปุ่มเดียวกับ Editing
5. ตรวจการเลื่อนของแถบเครื่องมือโดยรัน `npm run build` ตามด้วย `BROWSER_FIXTURE=SETTINGS_UI npm run check:layers` และ `BROWSER_FIXTURE=SEQUENCE_EDITOR npm run check:layers` ชุดทดสอบใช้ยอดเครดิตและงานเจนจำลอง

## รับช่วง Editing E1–E5

[แผน Editing E1–E5](EDITING_E1_E5.md) · [คำสั่งส่งต่อ Agent](EDITING_E1_E5_PROMPT.md)

**รุ่น 2.61.0 รวม Editing E1–E5, Fit the Gap และ Shooting พร้อม Voice** ฐาน e903b51 รุ่น 2.60.0 จุดจบแต่ละระยะตามลำดับคือ ce0355f, 396686b, 2e0d3df, 1bd8ae1 และ 270fa59 ตามด้วยงานตรวจการนำเข้า Take ใน 96021e1 และการรวม Fit the Gap จาก c5faf7d กับงาน Shooting ในเครื่อง ดูผลทดสอบ และข้อจำกัดใน [บันทึกรอบล่าสุด](LOG.md) เก็บสำเนาโปรเจกต์ก่อนแก้ในรุ่นใหม่

### ตรวจการทำงานร่วมกันในรุ่น 2.61.0

ไฟล์ตัวอย่าง `Editing-FitGap-Shooting-2.61.0.zip` ส่งพร้อมบิลด์ Mac แยกจาก Git นำเข้าผ่าน Projects → Import Project… เก็บโปรเจกต์เดิมด้วย Import as New Project เมื่อพบชื่อซ้ำ เริ่มที่ **Start · Fit Gap + Shooting** ในตัวอย่างมีสัญญาณทดสอบเสียง ควรลดระดับเสียงก่อนเปิด

- ที่ 24 fps คลิป A จบที่เฟรม 71 ช่องว่างกินเฟรม 72–119 และ C เริ่มที่เฟรม 120 ลองลาก B2 ยาว 3 วินาทีลงช่องว่างจะได้ 2 วินาทีที่ 1.5× โดย C ยังเริ่มวินาทีที่ 5 ถ้าลากทับคลิปจะเปิด Replace
- สลับไป Shooting แล้วดู Tracks จะพบ Animatic สองภาพจากขอบ A และ C, Voice guide ที่ใช้โทนทดสอบ, Prompt และ Motion reference เปิด Prompts เพื่อดูข้อความที่นำกลับมาใช้ได้ การทดลองวางสื่อในเครื่องไม่ต้องกด Generate
- มีอีกหก Sequence ของ E1–E5 ให้เลือกตามรายการถัดไป ถ้าต้องการสร้างช่องว่างเองให้เลือก E1 แล้วเริ่มที่ข้อ 1

1. ใช้โปรเจกต์ทดสอบที่มีคลิปติดกันสามชิ้นใน Editing เปิด Keep Gap แล้วเลือกคลิปกลาง ลองลากคลิปจาก Library ทับเพื่อเปิด Replace กด Cancel เพื่อเก็บคลิปเดิม
2. ใช้ Lift & Fit Gap ที่คลิปกลาง ตรวจภาพท้ายคลิปซ้ายและภาพต้นคลิปขวา ลากคลิปจาก Library ลงในช่องว่าง V1 ตรวจว่าเวลาเริ่มคลิปขวาเท่าเดิม วิธีนี้ทดลองได้โดยไม่ส่งคำสั่งเจน
3. เปิด Shooting → Draft → Voice ลองวางภาพนิ่งสองช็อต พิมพ์บทพูดแยกบรรทัดแล้วเลือกเสียงในโมเดล Dialogue สลับภาพเพื่อตรวจว่าบทของแต่ละช็อตยังอยู่ เปิด Prompts เพื่อบันทึกข้อความและส่งไปที่ Prompt Track
4. เมื่อจะเจนจริง เปิด Final Video → Fit Gap / Continue ทบทวนภาพทั้งสองและค่าใช้จ่ายก่อนส่ง หากเลือกวางอัตโนมัติที่ V1 ระบบเก็บตำแหน่งไว้ในโปรเจกต์ เมื่อผลกลับมาแล้วช่องว่างเปลี่ยนหรือแทร็กถูกล็อก ให้เปิดผลที่ Library แล้วเลือกตำแหน่งใหม่

### ลองตัดฉาก 10 วินาที

เปิด Projects → Import Project… เลือกไฟล์ Editing-E1-E5-Demo.zip ในบิลด์ที่มี E5 ระบบนำเข้าเป็นโปรเจกต์ใหม่โดยอัตโนมัติเมื่อไม่พบรายการเดิมหรือคำเตือน ถ้ามีรายการซ้ำ ให้เลือก Import as New Project (keep existing) แล้วกด Confirm Import

ในชุดตัวอย่างมี 5 ไฟล์ต้นทางของ Take, 4 Comp, 1 Take draft, 4 Prompt ใน Bundle และ 1 Bundle version นับข้อมูลจาก Timeline ที่ใช้อยู่และชุดที่บันทึกไว้ การนำเข้า Take จาก Library ไม่ต้องมีประวัติการเจน เครื่องหมายบนภาพบอกเฟรมของสื่อต้นทาง ใช้สัญญาณโทนและคลิกสั้นสำหรับวัดเวลา เริ่มฟังที่ระดับเบา เลือก Sequence ตามงานที่อยากลอง

- **E1 · A B C original** ลาก B2 มาทับ B แล้วลอง From End หรือ Fit ดูว่า C ยังเริ่มที่เฟรม Timeline 120 เปิดเมนูคลิกขวาที่ B เพื่อลอง Slip, Roll หรือ Slide ใช้ Undo คืนค่าเดิม
- **E2 · Easing and volume** เลือก B แล้วคลิกขวาที่เพชรของ Scale ทดลองเปลี่ยน Curve เป็น Hold หรือดึงจุดบนกราฟ Bézier เปรียบเทียบกับ Volume ที่มีคีย์ของตัวเอง
- **E3 · Compare cuts on B2** เลือก B2 แล้วดูคู่เฟรม 71/72 และ 119/120 ใน Timeline ภาพใหม่ใช้เสียงกล้อง B กับ Dialogue เดิม
- **E4 · Picture 3 + Sound 5** เปิดมาที่ชุดนี้ เลื่อนไปวินาทีที่ 4 เลือก B แล้วเปิด Audition… ลองภาพใหม่ กดยกเลิกแล้วตรวจว่าเสียงยังเป็น Take 5 ใน Sound edit ส่วน **E4 · Unstack tracks** เก็บตัวอย่างแยกคลิปกลับไปแทร็กเดิม
- **E5 · J and L cuts with crossfade** ใน B ลอง Sound edit และ Mixer ตามขั้นตอนด้านล่าง

สร้าง ZIP อีกครั้งจากราก repo ด้วย `MK_EDITING_SAMPLE=/private/tmp/Editing-E1-E5-Demo.zip node --import tsx scripts/check-editing-render.ts` ใช้ชื่อไฟล์ใหม่เมื่อมีไฟล์เดิมอยู่ คำสั่งตรวจนำเข้าและเรนเดอร์ก่อนเขียน ZIP ต้องมี FFmpeg และ FFprobe ในเครื่อง

### ตรวจรอยต่อและทางเลือก

เลือก B บน V1 แล้วคลิก A/B ที่รอยตัดหรือ Compare cuts… ใน Details สลับ Incoming และ Outgoing ดูภาพ V1 ผ่าน Transform หรือสร้าง Preview รวมทุกแทร็ก ลอง Play Around Cut แล้วปิดเพื่อคืนตำแหน่งเดิม Match both cuts ให้วัดก่อน สลับ A/B แล้วกด Accept match เมื่อพอใจ ตรวจแพนและความต่อเนื่องด้วยสายตาบนสื่อจริงอีกครั้ง

ใน Editing ลากวิดีโอจาก Library มาบนคลิปแล้วเลือก Add as Take หรือเลือกคลิปซ้อนหลายแทร็กแล้วกด Stack as Takes… เลือก Overlap หรือ Align starts จากนั้นเปิด Audition… เลือก Both, Picture only หรือ Audio only ลอง A · Current และ B · Try ที่เวลาเดียวกัน กด Apply B เพื่อเก็บเป็น Comp หรือ Cancel เพื่อทิ้งการทดลอง ปุ่มดาวและ Reject กดซ้ำเพื่อเอาออก ลูกศรลงแสดง Prompt และช่วงเฟรม ปุ่มรูปสเลตเปิด Shooting ของตัวเลือกนั้น การเปิด Shooting ปิดการทดลองที่ยังไม่ได้รับค่า

Unstack… คืนตำแหน่งและสถานะเดิม หรือคืนเฉพาะแทร็กที่พักไว้แล้วเก็บ Comp ปัจจุบัน ตรวจ 5 Take ด้วย scripts/check-audition.ts และ scripts/check-editing-render.ts หลัง Import as New ในที่เก็บแยก

### ตัดเสียงและมิกซ์

เลือกคลิปวิดีโอหรือเสียงแล้วกด **Sound edit** บน Timeline ลากขอบล่างหรือพิมพ์ Start −6f และ End +6f เปิด Roll adjacent audio เมื่อต้องการเลื่อนขอบเสียงข้างเคียงพร้อมกัน เลือก In หรือ Out แล้วลากปุ่มด้านบนหรือใส่จำนวนเฟรมใน Crossfade เลือก Linear สำหรับแหล่งเดียวกันที่เฟสตรงกัน ทดลอง Equal Power สำหรับคนละแหล่งและสังเกต Peak ใช้ Resync เพื่อคืนขอบและลบ Crossfade ที่เกี่ยวข้อง

ดับเบิลคลิกบน Waveform เพื่อสร้างคีย์ Volume กด Shift เลือกหลายจุดแล้วลากหรือขยับด้วยลูกศร Clip gain คุมระดับตั้งต้น คีย์ของคลิปภาพคุมเสียงกล้อง ปรับเสียง Cue ใน Bundle แยกกัน ขอบเสียงและ Crossfade ครอบคลุมทั้งสองชั้น

เปิด **Mixer** เพื่อปรับ Fader, Pan, Mute, Solo และเลือก Dialogue, SFX, Ambience, Music ในช่อง A ค่า Auto อิง Cue และข้อมูลเดิม ดู Peak ขณะเล่นด้วยตัวเล่น Mac หรือกด Measure LUFS ทั้งงาน เลือก I–O เมื่อมีจุด In และ Out ดูค่า LUFS-I และ dBTP ก่อน Limiter และ Normalize รายแทร็กวัดหลัง Fader ก่อน Duck ส่วน Master รวม Duck แล้ว

### งานตรวจรับที่ต้องใช้สภาพจริง

ให้ผู้ตัดต่อตรวจการแพนใน Play Around Cut และลองฟัง J/L, Crossfade, การลดระดับดนตรีและ M&E ผ่านอุปกรณ์ที่ใช้ทำงานจริง ตรวจความต่างสีบนจอจริงด้วย ภาพขาวดำใน WebKit ยังเกินเกณฑ์เสริม 8/255 เล็กน้อย ผลผ่าน Mac แยกจากการรับรอง Windows และการทดสอบผู้ให้บริการ AI

## ตรวจรอยต่อใน Editing · v2.59.0

เลือกช่องว่างบน V1 แล้วขยาย Start Frame และ End Frame เพื่อตรวจภาพก่อนเจน เลือกคลิปกลางเพื่อกลับไปที่ Detail ใช้ Match both cuts เพื่อตรวจซ้ำ สลับ Prev tail / Start / End / Next head เพื่อตรวจขนาดและตำแหน่งที่รอยต่อ แล้วเล่นผ่านทั้งสองจุดเพื่อเช็กการเคลื่อนกล้อง หากระบบยืนยันความตรงกันไม่ได้ ให้ปรับ Scale/Pan ด้วยมือ

## ตรวจ Prompt และนำ Shooting ไปอีกเครื่อง

1. ใน Editing หรือ Shooting เปิด Project Library แล้ว Preview ภาพหรือวิดีโอ ดู Original prompt และ Submitted prompt เมื่อมีข้อความที่ต่างกัน กด Copy เพื่อคัดลอก หรือ Extract prompt เพื่อเก็บแยกในโปรเจกต์
2. เลือกคลิป → Bundle → Prompts → Project prompts โหลดข้อความ แก้ได้ก่อนกด Add prompt ฉบับที่แยกไว้ยังคงเดิม ถ้าเป็นคลิปเก่าให้เริ่มด้วย Make Bundle ระบบใช้ Prompt ที่มีหลักฐานจากคลิป แต่จะไม่เดาแทร็กหรือเวลาอ้างอิงที่ไม่ได้บันทึก
3. ใช้ To Shooting เพื่อแก้ Reference ของช็อต บันทึกโปรเจกต์ รอให้บันทึกเสร็จ แล้วเลือก Projects → Export Package เก็บไฟล์ .kaiproject.zip ให้ครบ การ export MP4 หรือเลือกดาวน์โหลดบาง Asset ไม่รวมโปรเจกต์ที่แก้ได้
4. ใช้ Import Project ตรวจจำนวน Scene tracks, Shot Bundles, Shooting drafts, Take setups, Versions และ Extracted prompts ก่อนนำเข้า เลือก Import as New เพื่อทดสอบ เปิด Sequence ที่ต้องการ ใน Shooting ใช้ตัวเลือก Scene tracks เพื่อสลับไปยังช็อตที่มี Bundle หรือเลือกคลิปใน Editing แล้วเปิด Bundle → To Shooting สำหรับ Take ที่แก้จากต้นฉบับให้ตรวจ Bundle versions ด้วย
5. เปิดโปรเจกต์เก่าที่มีแต่ Editing แล้วเห็นคำเตือนว่าไม่มี Reference ให้เก็บต้นฉบับและตรวจบนเครื่องต้นทาง ข้อความใน History ไม่ระบุจังหวะ Trim, Mute หรือ Solo และใช้แทนแทร็กที่หายไม่ได้

## ทดลอง Story และส่งออกหลังแก้ 28 ธันวาคม 2026

1. ทำ Scene สองฉากยาวฉากละ 4 วินาที ใส่ภาพและเสียงที่แยกออกจากกันได้ สร้าง Act เปล่าแล้วเพิ่มทั้งสองฉากใน Story → Add compound จากนั้นวาง Act ลงใน Story เปล่า
2. กด Play ผ่านรอยต่อ ลากย้อนแล้วเปิด Story → Open Shot Bundle ตรวจชื่อคลิปและกด Story → Back up กลับทีละระดับ ตำแหน่ง Playhead ของ Sequence ที่เคยเปิดจะจำไว้ระหว่างใช้งาน Editor รอบนั้น
3. ที่ Act กด Render in place ของฉากที่สอง ตรวจว่าไฟล์ยาว 4 วินาที จากนั้นเปลี่ยนช็อตต้นทาง กลับมาตรวจ Cache Outdated และกด Re-render cache แคชเก่าที่สร้างก่อนการแก้นี้ต้องเรนเดอร์ใหม่จึงจะใช้เล่นได้
4. ใช้ Export MP4 สำหรับภาพยนตร์ และ Delivery สำหรับ ZIP พร้อม stems ตรวจว่าทั้งคู่ยาว 8 วินาที เปิด archive แยกจากต้นทางแล้วตรวจว่าแต่ละฉากปรากฏครั้งเดียว

## เริ่มใน checkout ใหม่

ใช้ repo `sarega/MediaKie` สาขา `main` เปิด [AGENTS.md](../../AGENTS.md) และเช็ก HEAD ล่าสุด ไม่จำเป็นต้องเปิด PromptPrim หรือตั้ง API key สำหรับชุดทดสอบ P0–P5 การตรวจเสียงต้องใช้ FFmpeg และ FFprobe ส่วนการตรวจหน้าจอต้องใช้ Chrome หรือ Chromium ซึ่งกำหนดผ่าน CHROME_BIN ได้

```sh
git status --short --branch
git log -3 --oneline
node --version
npm ci
npm run lint
npm run check:sessions
npm run build
```

ผลของ check:sessions ควรรวม `Script passed`, `Continuity passed`, `Sound plans passed`, `Production sessions passed`, `Boundary PNGs passed` และ `Radio Play and export passed` บน macOS ที่มีเสียงระบบจะได้ตรวจไฟล์ไกด์จริงเพิ่มด้วย ใช้ Node 24 ในเครื่องที่ทดสอบ ถ้าจะเปิดใช้งานให้เริ่มด้วย `npm run dev` หรือ `npm start` หลัง build เพราะการฟัง Radio Play และการส่งออกต้องใช้ server ของ MediaKie

| งานที่แก้ | ชุดตรวจเพิ่ม |
|---|---|
| Inspector / มือจับ / การเลือก | `BROWSER_FIXTURE=SESSION_UI npm run check:layers` หลัง build บน shell แบบ POSIX |
| เวลา, Shooting, Preview, Mixer | `npm run check:sequence` รวม FFmpeg และหน้าจอ |
| Schema, ป้องกันการลบ, backup, การอ่านหลัง restart | `npm run check:production` |
| ชุดทั่วไปก่อนรวมงาน | `npm test` และ `git diff --check` |
| ตัวโปรแกรม Desktop บนเครื่องที่มี Rust และทรัพยากรของ OS | `npm run desktop:prepare` แล้ว `npm run desktop:test` |

Git ส่งต่อ source, วิธีสร้างสื่อทดสอบ และเอกสาร ถ้าจะใช้หนังที่กำลังตัด ต้องย้าย Project พร้อมไฟล์สื่อผ่านระบบสำรองของแอป ข้อมูลผู้ใช้ โฟลเดอร์ data, dependencies, dist และแอปที่ติดตั้งไม่ได้มากับ checkout

## ลองใช้งาน P0–P2

1. เปิด Video Editor เลือก Scene ที่ต้องการหรือสร้าง Scene ใหม่ นำเข้า WAV และภาพนิ่งผ่าน Library ที่แถบซ้าย
2. เปิด **Radio Play → Voices** สร้างผู้พูดแต่ละคน ใส่ภาษาและการออกเสียง ตั้งต้นเป็นเสียงใช้ในเครื่อง ใช้ **Cues** เลือกผู้พูดและเสียง วางที่ playhead หรือเปลี่ยนคลิปเสียงที่เลือกอยู่เป็น cue
3. เลือก cue แล้วใช้ **Add audio take** และ **Duplicate comp** ลากบน Take หรือกรอก Comp in / out ถ้าไฟล์แก้มีแค่คำเดียว เลือก **From zero** แล้ว **Use audio range** กด **Play scene** หรือ **Play range** เพื่อฟัง ใช้ **Guides** เพื่อเทียบกับการฟังที่ไม่มีไกด์
4. เปิด **Beats** กำหนดช่วงบนเวลา Scene ใส่เหตุการณ์และเจตนา เลือกภาพแล้ว **Place shot** เพื่อทำ Animatic บน V1 กดแถบ Beat บนไม้บรรทัดเพื่อไปยังจังหวะนั้น
5. เลือกภาพบน Timeline → **Bundle** คลิปเก่าใช้ **Make Bundle** เพื่อสร้างชุดที่แก้ได้ คลิปที่วางจาก Beat มี Bundle แล้ว สามารถรวมเสียงในช่วงภาพที่เลือกไว้พร้อมกันได้ เสียงข้ามช็อตควรอยู่ใน Scene
6. ใน **Media** ลากจาก Library หรือเลือกไฟล์และบทบาท เพิ่มวิดีโอเป็น Picture Take แล้วเลือก Comp ภาพ ใน **Audio** เพิ่ม Dialogue, Voice, Foley, SFX, Ambience หรือ Music เมื่อต้องการแทนเสียงกล้องให้ปิด **Original audio** ใน Media
7. ใน **Prompts** บันทึก revision หรือใช้ข้อความจากช็อตอื่น ตั้งค่ากำกับเฉพาะช็อตได้ ใน **Versions** สั่งเก็บหรือคืนฉบับ และใช้ **New Bundle at playhead** ในช่องว่างบน V1 เพื่อเริ่มกอง Take ใหม่
8. เลือก **Audio → Scene dialogue → shot** หรือ **Radio Play → Send dialogue to a shot** ระบุช่วงและ handles แล้ว **Bounce to Bundle** ตรวจว่า WAV เป็น Guide หรือ Reference ตามสิทธิ์และเปิด **To Shooting** เพื่อปรับสำเนาก่อนเจน การเปิดหน้าจอไม่เสียเครดิต
9. เมื่อกลับ Editing ให้ลอง Split, Trim, Speed และ **Unpack sound** แล้ว Undo/Redo บันทึกและเปิดใหม่ ทดสอบด้วยสำเนาก่อนใช้งานโปรเจกต์จริง การ Restore เวอร์ชันที่มีเสียงหลัง Unpack จะยังเก็บแทร็ก Scene ที่คลายออกมาแล้ว ให้ตรวจการเปิดเสียงทั้งสองทางก่อนมิกซ์

## ลองงาน P3–P5 ในเครื่อง

เริ่มใน Video Editor ของโปรเจกต์ทดสอบใหม่ บน Mac เปิด `src-tauri/target/release/bundle/macos/Kai Media Studio.app` จาก checkout ที่ build แล้ว หรือใช้ `npm run dev` ตัวที่ติดตั้งใน Applications ยังเป็นรุ่นเดิม

### จากบทไปหาเสียงและภาพ

1. เปิด **Script → Manual** แล้วป้อนหนึ่งช็อตต่อบรรทัด เช่น `มายา | ฝนหยุดหรือยัง | เธอหันมองหน้าต่าง` หรือเริ่มจาก **Script → PromptPrim → Choose package…** เลือก [ตัวอย่างสองภาษา](production-package.example.json) ไฟล์นี้มีข้อมูลอ้างอิงแต่ไม่มีไฟล์เสียงจริง
2. เปิด **Inspect script** สำหรับบทที่พิมพ์เอง หรือดู preview หลังเลือก JSON ตรวจ Shot ที่เปลี่ยน รายการที่หาย และลิงก์ไป Bundle เดิม กรณีแตกหรือรวม Shot ให้เลือกคู่ที่ต้องการสืบ ID หรือเก็บแยกแล้วผูกเองทีละ Bundle ระบบเสนอคู่ตามย่อหน้าต้นทางและรับการโยก ID แบบหนึ่งต่อหนึ่งเท่านั้น กด **Accept script revision** เพื่อนำเข้าครั้งเดียว
3. ใน **References** จับคู่ไฟล์ Missing กับ Asset ชนิดเดียวกันใน Library หลังตรวจ ID และเนื้อหาแล้ว ไฟล์ที่จับคู่จะเข้าช็อตเป็น Guide จนเปลี่ยน Role เอง ถ้าลองนำเข้าซ้ำ ระบบควรแจ้ง **Already imported** การแก้บทภายนอกยังไม่เปลี่ยนคลิปในฉาก
4. เลือกช็อตที่มี Dialogue หรือ Narration แล้วเปิด **Generate sound** หรือเข้า **Radio Play → Cues → Generate sound** เลือก **Voice guide** และเสียงไทยที่ติดตั้งใน macOS ตรวจข้อความใน **Review sound request → Make guide** ฟังแล้วเลือก **Add as guide** หากใช้ไฟล์ที่มีอยู่ให้สร้างผู้พูดใน Radio Play → Voices แล้วระบุเวลาและผู้พูดเองที่ **Use a Library recording**
5. ตรวจเวลาแล้วกด **Create Beat at range** เลือกภาพนิ่งหรือวิดีโอแล้วกด **Place new Bundle** หรือเลือกคลิปที่มี Bundle แล้วกด **Link selected Bundle** เปิด **Use script direction** เมื่อต้องการเติมบริบทจากบท หลังรับบทใหม่ใช้ **Update selected Bundle** เพื่อดึง revision เพิ่มเข้ามา ดูประวัติใน Prompts ก่อนส่งต่อไป Shooting
6. เปิด **Bundle → Audio → Generate sound** เพื่อทำเสียงเฉพาะช็อต เลือกเพิ่มเป็น lane หรือเป็น Take ทางเลือกของเสียงที่มีอยู่ แยกผลลัพธ์หลายไฟล์ไป Dialogue, SFX, Music แล้วฟังเทียบกับเสียงต้นฉบับ ปิด Original audio ถ้าไม่ต้องการให้ดังซ้อน อ่าน [ข้อจำกัดรายโมเดล](SOUND_MODELS.md) ก่อนยืนยันส่งออกไปภายนอก

### ต่อช็อตและปิดช่องว่าง

1. ใส่ค่าเริ่มต้น Story, Act และ Scene ใน Radio Play → Context ใส่ค่าของ Beat และเลือก Override, Lock หรือ Exclude ที่ Bundle ตรวจว่าค่าที่ต้องคงที่ข้าม Take ถูกล็อกไว้
2. เลือกคลิปบน V1 แล้วเปิด **Bundle → Continue Shot / Fit the Gap** เลือก Continue สำหรับต่อท้าย หรือ Fit the Gap เมื่อมีที่ว่างระหว่างคลิปจริง หยุดแก้ก่อนหากการวางจะดันคลิปถัดไป
3. ตรวจภาพปลายซ้ายและต้นขวา เลือกค่าที่ขัดกัน เช่น แสงอุ่นกับแสงเย็น ฟังเสียงรอบรอยตัดด้วย **Listen across cut** เมื่อมี cue การฟังนี้ไม่แนบเสียงไปกับโมเดลภาพ
4. กรอกคำกำกับ เลือกโมเดลที่รองรับภาพขอบ กด **Review frames & prompt** แล้วตรวจภาพ คำสั่ง ระยะเวลาและราคา หยุดตรงนี้ได้โดยไม่ส่งงานภายนอก หากอนุมัติแล้วจึงยืนยันการส่ง รอผลและตรวจความเร็วที่ใช้ปรับให้พอดี กด **Place muted Bundle** ช็อตเชื่อมอยู่แยกบน V1 คงเสียงเดิมของ Scene และเปิดถ่ายซ้ำใน Shooting ได้
5. ถ้าเห็น Outdated ให้ตรวจ revision ของบท เสียง ประวัติคำขอ Comp และตำแหน่งขอบเดิมก่อน เริ่มแผนใหม่เมื่อพร้อม ระบบไม่สร้างผลซ้ำเอง หากคำขอขาดการตอบกลับ ให้ดู Activity, Library และประวัติผู้ให้บริการก่อนส่งอีกครั้ง

## ขอบเขตที่ยังต้องตรวจ

- P2–P4 ยังต้องตรวจคุณภาพการแสดงจริง ภาษาไทย เสียงรั่ว ความเป็นธรรมชาติของรอยเชื่อม และค่าใช้จ่ายด้วยสื่อที่ได้รับสิทธิ์ตาม [Pilot](PILOT.md) การสร้าง WAV จริงในเครื่องและ mock เป็นหลักฐานด้านเวลาและการทำงานของระบบ
- P5 รับไฟล์ทางเดียว หนึ่งแหล่งบทต่อ Sequence ไม่เขียนกลับไปยัง PromptPrim เริ่ม Sequence ใหม่เมื่อเปลี่ยนเอกสารหรือเปลี่ยนจาก Manual เป็น PromptPrim หากแก้ฉากเดียวกันคนละหน้าต่าง ระบบเก็บ draft และหยุดการบันทึกทับ ให้ตรวจความต่างก่อนกด Reload
- งานถัดไปตาม [Roadmap](ROADMAP.md) คือให้ผู้กำกับทดลองใช้งานจริงครบเส้นทาง P3–P8 ด้วยสำเนาโปรเจกต์ และประเมินคุณภาพเสียงไทย/Lip Sync/Bridge/Stems บนผู้ให้บริการจริงตามงบใน [PILOT.md](PILOT.md) และ [SOUND_MODELS.md](SOUND_MODELS.md) รวมถึงทดสอบเชื่อม `codex` CLI เมื่อติดตั้งในเครื่อง

## ตัวอย่างคำสั่ง CLI (P6) ที่ทดสอบแล้ว

**29 ธันวาคม 2026 · ฐาน 2.65.1** อ่าน [ข้อเสนอ MediaKie Agent และผลทดสอบ Codex CLI](AGENT_WORKSPACE.md) ก่อนเชื่อมงานสด เริ่มจากหน้าต่างลอยใน Editing ที่อ่านคิวปัจจุบันและเสนอแผนเลื่อนเสียงได้ แยกสิทธิ์ยืนยันไว้ที่ผู้กำกับ คำสั่งที่รับโฟลเดอร์ด้านล่างใช้ทดสอบกับสำเนางานที่ปิดอยู่ เพื่อหลีกเลี่ยงการเขียนชนกับ autosave

```sh
# 1) อ่านสถานะโปรเจกต์และ Sequence (read-only)
npm run cli -- inspect --project-dir /path/to/project

# 2) ตรวจสอบความถูกต้องของ production.json และไฟล์ PromptPrim v1
npm run cli -- validate --project-dir /path/to/project --package docs/virtual-production/production-package.example.json

# 3) วางแผนแบบ dry-run "ทำเฉพาะเสียงไกด์และ Animatic" (ไม่เขียนไฟล์ ไม่เรียก provider)
npm run cli -- plan --project-dir /path/to/project --intent guide-and-animatic --package docs/virtual-production/production-package.example.json --still still --guide-audio guide --actor director-cli --save

# 4) วางแผนเลื่อน Speaker B เพิ่ม 0.5 วินาที (+24,000 samples ที่ 48 kHz) โดยคง A และภาพ
npm run cli -- plan --project-dir /path/to/project --intent pause-speaker --speaker B --delta-samples 24000 --cue-index 0 --actor director-cli --save

# 5) ยืนยันใช้แผน (ต้องระบุ planId, planHash, baseRevision, idempotencyKey และสิทธิ์)
npm run cli -- apply --project-dir /path/to/project --plan <planId> --approve <planHash> --base-revision <rev> --idempotency-key <unique-key> --actor director-cli --permissions read,plan,draft.edit

# 6) ย้อนกลับชุดคำสั่งที่เพิ่ง apply และตรวจสถานะงานค้าง/กู้คืน
npm run cli -- undo --project-dir /path/to/project --apply <applyId> --actor director-cli --permissions read,plan,draft.edit
npm run cli -- status --project-dir /path/to/project
npm run cli -- recover --project-dir /path/to/project --reconcile <jobId> --outcome failed
```

## Prompt สำหรับรับช่วงรอบถัดไป (Pilot & Release Prep)

```text
ทำงานใน MediaKie จากรุ่น v2.58.0 ซึ่งรวม P3–P8 แล้ว
ตรวจ git status, git diff --stat และอ่าน docs/virtual-production/LOG.md และ HANDOFF.md
รัน npm run lint, npm run check:sessions และ node --import tsx scripts/check-vp-e2e.ts เพื่อยืนยันสถานะ
หากผู้กำกับพร้อมทดสอบจริง ให้ใช้สำเนาโปรเจกต์ตาม PILOT.md และ SOUND_MODELS.md
```
