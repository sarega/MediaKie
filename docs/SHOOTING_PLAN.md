# แผนพัฒนา Shooting Mode และข้อตกลงระหว่างทีม

> **21 ธันวาคม 2026** เริ่มที่ [บันทึกส่งต่อ A.5](A5_HANDOFF.md) สำหรับสถานะล่าสุด จุดอ้างอิงโค้ด d58de66 งานค้าง และเงื่อนไขกลับไปทำ Reference Track ระยะ B

20 ธันวาคม 2026 • Phase A ล็อกที่ 7d6b545 รอตรวจฉากจริง • กำลังทำ [A.5.0–A.5.8](NATIVE_DESKTOP_A5.md) มี Mac beta ในเครื่อง • พัก B และ C • [PRD และฉากตรวจรับ](SHOOTING_PRD.md) • [ตาราง API](SHOOTING_MODELS.md)

## ส่งต่องาน Phase A

เปิด Video Editor → Shooting บน Sequence ว่าง เลือก Fit เพื่อมองทั้งห้านาที ลากสื่อจาก Project หรือ Shared Library ลงแถบ Drop เพื่อสร้างแทร็กใหม่ หรือลากลงแทร็กเดิมเพื่อเพิ่มช่วง ปุ่ม + ใน Library สร้างแทร็กที่หัวอ่าน ส่วน Add at playhead ใน Inspector เพิ่มลงแทร็กที่เลือก ภาพเริ่มต้น 5 วินาที ใช้ To session end เพื่อยืดถึงท้ายแผน วิดีโอและเสียงเริ่มตามความยาวสื่อจริง เสียงเริ่มเป็น Preview only

เลือกชื่อแทร็กเพื่อตั้งชื่อ สี Role, Mute, Solo และ Lock เลือกช่วงเพื่อแก้เวลา Split, Duplicate, Trim หรือ Remove กด Enter บนช่วงเพื่อเลื่อนไปต้นช่วง เปิด Next 5s เพื่อดูว่าตัวละครหรือไกด์เปลี่ยนตอนไหน เปลี่ยนจำนวนวินาทีเพื่อดูช่วงอื่นได้ สลับ Editing ก่อนใช้การตัดต่อและ Generate เดิม

- A0–A1 ใช้โหมด Editing เป็นค่าเริ่มต้น เก็บ shooting v1 ใน ProductionSequence และใช้ revision เดิม ก่อนเขียนแผนครั้งแรกสร้าง production.before-shooting.json ในโฟลเดอร์โปรเจกต์ สำรองเฉพาะ metadata ไม่รวมไฟล์สื่อ ควรใช้ Project Export เพื่อย้ายงานทั้งชุด
- A2–A3 ใช้ src/models/shooting.ts กับ src/components/ShootingTracks.tsx แทร็กสื่อเก็บ assetIds ตามลำดับ กรณี Sheet ตรึงรายชื่อรูปไว้จนกด Refresh การจัดกลุ่มใช้ Role ลำดับใช้ index ภายใน tracks ข้อมูล text, settings และ state มี resolver สำหรับทดสอบ การป้อนค่าจากหน้าจอและการส่ง API อยู่ใน B
- A4 ตรวจด้วย npm run check:shooting, npm run check:layers และ npm run check:production ทดสอบเฉพาะ fixture ในเครื่อง เวลา p95 ที่รายงานใน check:shooting วัด resolver อย่างเดียว การลากใน browser fixture ใช้ pointer events จำลอง ต้องตรวจความลื่นไหล การฟังเสียงหลายแทร็กและการลากจริงกับงานผู้กำกับอีกครั้ง
- ก่อนเริ่ม B ให้ตรวจฉากใน PRD บันทึกเวลาเตรียมงาน ความสะดวกในการเปลี่ยนมุม และการซิงก์ของไกด์ ไม่มีการส่งแผนไปโมเดลในระยะนี้

## สิ่งที่มีอยู่และผลต่อการออกแบบ

ตรวจจาก 107dfec บน main เป็นการอ่านโค้ด ยังไม่ได้ยืนยันพฤติกรรมในโปรเจกต์จริง

| จุดเชื่อมใน repo | แนวทาง |
|---|---|
| src/models/assets.ts, namedSequences.ts | ProductionStudio มี scenes, shots, referenceSheets และ sequence ปัจจุบัน สลับกับ savedSequences โดยใช้ sequenceIdentity ซึ่งใช้ main เมื่อยังไม่มีชื่อ เก็บแผนแยกต่อ ProductionSequence ห้ามผูกกับลำดับ array |
| src/models/production.ts, providers/production-library.ts | validateStudio ตรวจทั้งอ่านและเขียน production.json ต้องปรับพร้อม studioAssetIds สำหรับสื่อในแผนและ Snapshot รวม Sequence ที่ไม่ได้เปิด |
| src/components/ProductionStudio.tsx | ใช้ change/save, revision, session draft และ conflict เดิม ทดสอบ sessionStorage เต็มและปิดหน้าก่อน autosave เสร็จ |
| src/components/SequenceEditor.tsx, src/models/sequence.ts | ใช้ ruler, zoom, การแปลงพิกัด, commit และ Undo เดิม แยกความยาวพื้นที่วางแผนออกจากความยาว render ปัจจุบัน aiGenJobs อยู่ใน component state จึงต้องเพิ่มการกู้คืนงาน |
| src/components/TimelineGeneratePanel.tsx, src/models/timelineGenerate.ts | มี start-frame, fill-gap, ref-images, ref-videos, mixed และการจับเฟรมจากคลิปอยู่แล้ว แยกการเลือกเฟรม V1 อัตโนมัติจากแทร็กที่ผู้ใช้ตั้งใจวาง |
| src/models/generationRecipe.ts, providers/service.ts, providers/routing.ts | ขยาย recipe และทางส่งงานเดิม เก็บสื่อในเครื่อง ใช้ registry และ provider ที่เลือกจริง |
| providers/preview-cache.ts, production-export.ts, server.ts | แยก cache ของ Animatic จาก output ตรวจการแพ็กโปรเจกต์พร้อมไฟล์ที่อ้างอิง ห้ามให้ข้อมูลไกด์เปลี่ยน Final Export |

## สัญญาข้อมูล v1 ที่เสนอให้ยึดร่วมกัน

ชื่อด้านล่างเป็นข้อเสนอสำหรับโค้ดใหม่ ให้ทีม Core เป็นเจ้าของ type และ fixture กลาง ถ้าเปลี่ยนให้แก้ผู้ใช้สัญญาและตัวอย่างในชุดงานเดียวกัน

| ข้อมูล | ฟิลด์และกฎ |
|---|---|
| ProductionSequence.shooting? | version 1, fps ฐานตรงกับ sequence, durationFrames, defaults, tracks แผนว่างเมื่อไม่มีฟิลด์ ไม่เขียนทับไฟล์เก่าเพียงเพราะเปิดดู |
| ReferenceTrack | id, group, role, subjectId เมื่อกำกับรายคนหรือวัตถุ, label, order, mute, solo, locked, regions แยก UI collapsed ออกจากข้อมูลที่จะ compile |
| Region | id, inFrame, outFrame, kind, payload, usage รูปแบบ media / text / settings / state แยกด้วย kind บังคับช่วงจำนวนเต็ม 0 ≤ in < out สถานะเป็น event มี atFrame กับ set หรือ clear แล้วค่อยขยายเป็นช่วงตอน resolve |
| MediaBinding | project assetId และ revision หรือ immutable copy, sheetId เมื่อมี, sourceIn/Out เป็นเวลาในสื่อต้นทาง, usage เป็น preview / reference / first / last เก็บหลายภาพตามลำดับที่เลือกจาก Sheet สื่อจาก Shared Library ผูกเข้าโปรเจกต์ก่อน |
| Settings | owner, field, value, unit และแหล่งที่มา ค่าที่ไม่ระบุให้สืบทอด ค่าที่ตั้งเป็น 0 หรือ false มีความหมาย กราฟ automation เป็นเวอร์ชันถัดไป |
| ResolvedContext | sequenceId, fps, requestRange, segments เรียงเวลา, bindings, effectiveSettings, text, sourceIds, conflicts, warnings ไม่มี URL ชั่วคราว |
| GenerationPlan | context, override, provider, logicalId, endpoint, workflow, capabilityRevision, mediaManifest, compiledPrompt, params, omissions พร้อมเหตุผล, costEstimate, target, planId มีสถานะ blocked / review / ready |
| TakeSnapshot | requestId, parentTakeId, projectId, sequenceId, anchorFrame, target, input revision, frozen plan, compilerVersion, source versions, actualCost เมื่อมี, outputAssetIds, status, errorCode เก็บส่วน immutable แยกจาก lifecycle การทำงาน |
| Job record | จัดเก็บระดับโปรเจกต์อ้าง snapshotId, requestId และ task handle ฝั่ง server ผูกกับ log เดิม ไม่บันทึกการเปลี่ยนสถานะ poll เป็นประวัติ Undo ไม่คัดลอก snapshot ทั้งก้อนลงทุกคลิป |

การอ้าง Take ไปยังคลิปเป็นหนึ่งต่อหลาย Split เก็บที่มาและ source offset เดิม Duplicate Sequence ให้รหัส Sequence ใหม่ ไม่แก้ Snapshot ย้อนหลัง เมื่อเปลี่ยน fps ให้ preview การแปลงขอบทุกขอบจากเวลาเดิมครั้งเดียวและเตือนช่วงที่สั้นจนหาย ยกเลิกได้ทั้งรายการ ห้ามตีความเลขเฟรมเดิมด้วย fps ใหม่

### ตัวอย่างบังคับสำหรับ fixture กลาง

ที่ 30 fps เลือก [3540,3690) โดยใช้ฉากใน PRD เส้นแบ่งคือเฟรม 3600 ตัวอย่างนี้แสดงผลบางฟิลด์ของ resolver ก่อนเลือกโมเดล

~~~json
{
  "fps": 30,
  "requestRange": [3540, 3690],
  "segments": [
    {"frames":[3540,3600],"people":["anna","david"],"location":"A","lensMm":50,"guideSourceSeconds":[3,5]},
    {"frames":[3600,3690],"people":["anna","mary"],"location":"B","lensMm":85,"guideSourceSeconds":[5,8]}
  ],
  "warnings":["SUBJECT_CHANGE","LOCATION_CHANGE","LENS_CHANGE"]
}
~~~

### ลำดับประมวลผล

1. resolveAt และ resolveRange เป็น pure functions กรอง Mute/Solo ก่อน หาจุดเริ่ม จบ จุดเปลี่ยนสถานะ และขอบคำขอ เรียงและตัดเป็นช่วงติดกัน สืบทอดค่าตาม S06 รวมช่วงติดกันที่ข้อมูลเท่ากันและ source ต่อเนื่อง รักษาลำดับด้วย track order, เวลาเริ่ม, id
2. ประมวลผลเฉพาะ metadata ระหว่าง scrub ใช้ดัชนีขอบเวลาเมื่อแผนเปลี่ยน ไม่ถอดรหัสวิดีโอทั้งหมด ล้างผล async เก่าด้วย revision และตำแหน่ง Cache ภาพย่อตาม source version และ source time
3. compilePlan ตาม [ตาราง API](SHOOTING_MODELS.md) ผูกสื่อกับข้อความหลังเลือก workflow แล้ว Preview และ Submit ต้องใช้แผนเดียวกัน หากแก้เวลา แผน โมเดล หรือราคาให้ตรวจใหม่ แผนที่ยัง blocked ห้ามกดส่ง
4. ก่อนส่งให้ตรึง Snapshot และ requestId แล้วจึงเตรียมและ upload เฉพาะสื่อที่ตกลงไว้ บันทึกสถานะ prepared → submitting → pending → ready → inserted หรือ failed / unknown ส่งซ้ำได้เมื่อผู้ใช้เลือก Retry เป็นคำขอใหม่เท่านั้น ถ้าขาดการตอบรับหลัง submit ให้ reconcile ก่อน ห้ามส่งใหม่อัตโนมัติ
5. เมื่อ reload ให้กู้จาก job กับ history ใช้ requestId เป็นหลัก ไม่ผูกผลด้วย URL อย่างเดียว ตรวจ project, sequence, range, target, lock, gap และ revision ก่อนวาง ถ้าคลาดเคลื่อนให้ ready พร้อมเหตุผล งานหลายรายการกลับสลับลำดับหรือ poll ซ้ำต้องไม่วางซ้ำ Undo การวางไม่ลบ Take และไม่ trigger ส่งใหม่
6. Preview และ Export อ่านคลิปที่เลือกใช้จริงเท่านั้นสำหรับงานตัดต่อ ส่วน Hybrid อ่าน Board เฉพาะช่องว่าง Cache ของไกด์ invalidated เฉพาะช่วงที่เปลี่ยน เสียงไกด์มี bus แยก ทดสอบ mute และ seek ตรงขอบทุกครั้ง

## Fit to Gap ที่รักษาจังหวะ

ปัจจุบัน insertClipIntoGap ใช้ความยาว Asset แล้วสามารถดันคลิปหลังออกไป ให้เพิ่มนโยบายรักษาเวลาในทาง Fill Gap โดยไม่เปลี่ยนคำสั่ง Insert ทั่วไป

- หา A และ B จากขอบคลิปใน sequenceLayout ใช้ round(B × fps) − round(A × fps) เป็นจำนวนเฟรม N ต้องมากกว่า 0 เก็บ id คลิปขนาบและ source time ทั้งสอง ใช้ resolveGapFrames ร่วมกับการตรวจ trim, speed, flip, crop และภาพที่ผู้ใช้เห็น กรณี overlay หรือเอฟเฟกต์ที่จับไม่ครบให้ระบุแหล่งเฟรมและให้ตรวจภาพ
- เลือกระยะที่รองรับเท่ากับเป้าหมายก่อน จากนั้นใช้ค่าที่รองรับสั้นที่สุดซึ่งยาวพอ หากมีแต่ค่าที่สั้นกว่าให้เสนอการยืดหรือแบ่งพร้อมต้นทุน ห้ามเลือก option แรกเอง งด Auto duration สำหรับงานที่ต้องล็อกจังหวะ
- ใช้ความยาวจริง D จากผลลัพธ์ที่อ่าน metadata แล้ว ตั้ง speed = D × fps / N โดยไม่ปัดทศนิยมในข้อมูล ตรวจ clipDuration และผล render ว่าตรง N ถ้า metadata ขาด อัตราเกินขอบเขต editor หรือเกิดการชน ให้เก็บ Take รอแก้แทนการขยับเวลาเอง
- 30 fps ที่ 4.8 วินาทีได้ 144 เฟรม คลิปจริง 5 วินาทีใช้ speed 25/24 ที่ 24 fps ต้องใช้ขอบจริง เช่น เริ่มเฟรม 0 จบเฟรม 115 ใช้ 120/115 ที่ 25 fps ใช้ 125/120 ตรวจเฟรมแรกและท้าย การซ้ำของเฟรมรอยต่อ เสียง และ drift หลังเติมสิบช่อง
- Trim ตัดส่วนเกินและแจ้งว่าภาพปลายอาจหาย Adjust Gap แสดงคลิป เสียง ไกด์ และ marker ที่จะเลื่อนก่อนยืนยัน ห้ามแก้รายการล็อก ยกเลิกแล้วต้องเหมือนเดิม สำหรับ Fit ห้ามเปลี่ยนตำแหน่งรายการอื่นหรือแก้ไฟล์ต้นฉบับ

## ลำดับส่งมอบและเจ้าของงาน

แต่ละแถวเป็นชุดงานส่งต่อได้ รหัส S อ้าง PRD ทุกชุดต้องส่งรายการไฟล์ที่แตะ fixture ผลทดสอบ ข้อจำกัด และภาพหน้าจอหรือ payload ที่ตัดข้อมูลลับแล้วตามประเภทงาน ผู้รวมงานเป็นผู้แก้จุดเชื่อมใน SequenceEditor, ProductionStudio และ App เพียงรายเดียว ส่วนอื่นส่ง component หรือ pure function พร้อม tests

| งาน / ผู้รับผิดชอบ | ต้องมีก่อน | ผลส่งมอบและประตูตรวจรับ |
|---|---|---|
| A0 • Integration + QA | เริ่มได้ | ตรึงโปรเจกต์เก่าแบบสำเนาและ fixture ห้านาที ทำ baseline การเปิด บันทึก สลับ Sequence, Generate เดิม, gap, export เตรียมสวิตช์เปิด Shooting และ mock แบบไม่ออกเครือข่าย |
| A1 • Core / Storage | A0 | schema, validate, asset traversal, round trip, revision, backup, import/export ผ่านทั้ง main และ savedSequences ไฟล์ผิดไม่ถูกเขียนทับ |
| A2 • Context | A1 | S05–08 pure resolver ผ่าน fixture, boundary, การซ้อน, state clear, mute/solo, sheet, missing source และ fps ทั้งสาม |
| A3 • Timeline UI | A1 | S01–04 เพิ่มแทร็กภาพและวิดีโอบน V1 ว่าง ลากด้วยเมาส์และเพิ่มผ่านแป้นพิมพ์ แบ่ง ย้าย ยืด Lock และ Undo ได้ที่ทุกระดับ zoom |
| A4 • Integration | A2 + A3 | Active References ตามหัวอ่านและช่วง แสดงภาพย่อ ไกด์เล่นตาม source ได้ เปิดใหม่ครบ ทดสอบฉากห้านาทีกับผู้กำกับก่อนขยายงาน |
| A.5 • Desktop / Media | A4 ต้นแบบ | [วัดระบบเดิม → พิสูจน์ Native Engine → ส่งมอบ macOS และ Windows](NATIVE_DESKTOP_A5.md) เก็บฉากจริงของ Phase A เป็นกรณีตรวจรับ |
| B1 • Provider | A.5.8 Mac | สร้าง capability matrix และ contract tests ทุก route ที่เลือกได้ เริ่ม HappyWan Prime, Wan 3.0 และภาพนิ่ง ตรวจ Seedance ควบคู่ ส่งผลแบบ mock เท่านั้น |
| B2 • Compiler | A4 + B1 | S08–09 เพิ่มข้อความและค่าเทคนิค แผนการส่งจริง การแจ้งข้อจำกัด ราคา และ preset ทดสอบ prompt สั้นเปลี่ยนเฉพาะ action |
| B3 • Jobs / Storage | A1 + B1 | S11–12 เก็บ Snapshot และกู้คืนงาน ยืนยัน delayed, duplicate, failed, unknown, reload, switch Sequence และ Undo โดยไม่มีการส่งซ้ำ |
| B4 • Integration | B2 + B3 | S10–12 Image → Board → Video → Retake → Use Take → Editing → Open in Shooting ได้ครบในแอปจริงกับ provider จำลอง |
| C1 • Editing | B4 | S13 Fit / Trim / Adjust ทดสอบทั้ง preview และไฟล์ export ที่ตรวจจำนวนเฟรมจริง |
| C2 • Playback | A4 + B4 | S14 Animatic และ Hybrid เล่นห้านาทีพร้อมเพลงและบทพูด ไม่มีไกด์รั่วเข้า export |
| C3 • QA + ผู้กำกับ | C1 + C2 | เปรียบเทียบงานเดิมกับ Shooting ตาม PRD บันทึกจุดสะดุดและต้นทุน เริ่มทดสอบ provider จริงเฉพาะเมื่อกำหนดโมเดล สื่อ และงบแล้ว |

**มติ 21 ธ.ค. 2026** ผู้กำกับอนุมัติแยกการตรวจรับ Mac และ Windows เริ่ม B1 ได้เมื่อครบเกณฑ์ A.5 ฝั่ง Mac และผ่านฉากจริงกับผู้กำกับ งาน Windows ยังต้องตรวจรับบนเครื่องจริงแยกต่างหาก

**ลำดับล่าสุด** A4 → A.5.0–A.5.8 (Mac) → B1–B4 → C1–C3 เริ่มด้วยการวัดระบบเดิมก่อนเปลี่ยน engine ใช้แผน A.5 สำหรับการส่งต่องาน desktop และกลับมายังเอกสารนี้เมื่อเริ่ม B

## การทดสอบและการย้อนกลับ

- ตรวจทุกชุดด้วย npm run lint และชุดเฉพาะงาน เพิ่ม scripts สำหรับ shooting-context, shooting-models, shooting-jobs และ shooting-ui ลงใน CI เมื่อเริ่มพัฒนา คำสั่งเหล่านี้ยังเป็นแผน
- ก่อนรวมใช้ npm run check:sequence, npm run check:production, npm run check:generation, npm run check:dec17, npm test และ npm run build ตรวจว่า mock ตัดการส่งแบบเสียเงินจริง ใช้ data root ชั่วคราวและสำเนาเท่านั้น
- UI ทดสอบลากขณะ scroll, resize จากสองด้าน, snap, split ที่ขอบ, keyboard focus, แทร็กยุบ, จอเล็ก, เสียงระหว่าง seek และงานเข้าเมื่อ panel ปิด วัด p95 จาก 200 จุด scrub บนเครื่องทดสอบระบุสเปก เป้าหมายเบื้องต้น ≤100 ms สำหรับ context metadata ที่ 40 แทร็ก 1,000 regions แยกเวลาภาพย่อ
- Storage ทดสอบ server restart, draft conflict, ชื่อ Sequence ซ้ำต่าง id, unlink สื่อที่ใช้เฉพาะใน Snapshot, ย้าย archive ไปที่เก็บใหม่ และ provider URL หมดอายุ สำรองก่อนเขียน schema ใหม่ เก็บเวอร์ชันที่อ่านไม่ได้เป็น read-only พร้อมให้ export ต้นฉบับ
- ปิด Shooting แล้ว Editing เดิมต้องทำงานและ save โดยรักษาข้อมูลใหม่ หากต้องย้อน binary ให้ใช้สำเนาก่อน migration เท่านั้น เก็บไฟล์ใหม่แยกไว้เพื่อไม่เสียงาน หยุด rollout เมื่อพบสื่อสูญหาย จ่ายซ้ำ วางผิด Sequence หรือเวลา export คลาด
- รายงานต่อชุดใช้หัวข้อ รหัสงาน / commit ฐาน / สิ่งที่เปลี่ยน / สัญญาที่เปลี่ยน / คำสั่งและผล / หลักฐาน / สิ่งที่ยังไม่ยืนยัน / งานถัดไป หากพบข้อกำหนดขัดกันแก้เอกสารกับ fixture ก่อนให้ทีมอื่นเปลี่ยนตาม

## งานหลังผ่านฉากจริง

1. Assistant Director รับบท → แตกตัวละคร เหตุการณ์ เวลา และกล้องที่เสนอ → จับคู่ Library พร้อมรายการขาด → preview diff → Apply เป็นรายการ Undo เดียว แยกข้อเท็จจริงในบทจากข้อเสนอ ล็อกของเดิมไว้ เรียกซ้ำไม่สร้างแทร็กซ้ำ ไม่มีการ Generate อัตโนมัติ ประเมินค่า LLM แยก
2. Scene Collection และ Master Timeline ใช้ Sequence เป็นแหล่งอ้างอิง ใส่ซ้ำ ตัดข้ามฉาก และเปิดแก้ใน Shooting ได้ เก็บ source in/out และเวอร์ชัน ตรวจวงจรซ้อนและการแก้ต้นฉบับสั้นลงก่อน propagate ลำดับเล่าเรื่องอิสระจากลำดับเหตุการณ์
3. 3D Previs เพิ่ม keyframe และ interpolation สำหรับกล้อง แสง ตำแหน่ง ส่งภาพต้น/ปลายหรือไกด์ตาม capability ทดสอบทิศทางและหน่วยจริง
4. Hybrid Production ผูก plate จริงกับ timecode, fps, color space, camera metadata, mask และ tracking รักษาต้นฉบับ สร้าง pickup และ background เป็นชั้นแยก ทดสอบ round trip งาน VFX และเสียงก่อนอ้างว่าพร้อมสำหรับงานระดับอาชีพ
