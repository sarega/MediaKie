# Reference Timeline • ความสามารถ API และข้อกำหนดการส่งงาน

ประกอบ [PRD](SHOOTING_PRD.md) และ [แผน B1–B4](SHOOTING_PLAN.md) • ตรวจเอกสาร 20 ธันวาคม 2026 • ไม่มีการส่งงานเสียเครดิต

สำหรับบิลด์ประเมิน 1 มกราคม 2027 ดู [วิธีเลือกโมเดลและผลทดสอบ Hybrid Production เฟส 1](virtual-production/v3/HYBRID_PHASE_1.md) และ [ตารางสำรวจโมเดลวิดีโอ](virtual-production/v3/HYBRID_PHASE_1_MODELS.csv) ตารางด้านล่างเก็บไว้เป็นแผนการทดสอบเริ่มต้น

## ตารางเริ่มต้น

ตัวเลขเป็นขอบเขตสำหรับออกแบบชุดทดสอบ ให้ตรวจ schema ที่ใช้จริงอีกครั้งก่อนเปิด route และบันทึกวันที่กับหลักฐานต่อ workflow ห้ามนำเพดานของรุ่นหนึ่งไปใช้ทั้งตระกูล การอ่าน schema ไม่ยืนยันสิทธิ์บัญชี การยอมรับไฟล์จริง ราคา หรือคุณภาพภาพ

| Route | ข้อมูลที่ใช้วางแผน | สิ่งที่ต้องพิสูจน์ |
|---|---|---|
| [HappyWan Video Prime](https://docs.kie.ai/market/happywan/video-prime.md) | Reference สูงสุด 50 ภาพ 10 วิดีโอ 10 เสียง เรียง Image1, Video1, Audio1 ตาม array สื่อเวลาแต่ละไฟล์ 2–45 วินาที รวมวิดีโอ ≤45 รวมเสียง ≤45 วิดีโอเข้าและออก ≤90 วินาที แยก first/last จาก references | ทำเป็น route แรกสำหรับฉากหลายตัว ตรวจ 50/51 ภาพ, 10/11 คลิป, เวลารวม, prompt ยาว, native frames แยกกัน ทดสอบ edit และ extend ด้วยวิดีโอและ adaptive โดย edit ต้อง auto duration |
| [Wan 3.0 Video](https://docs.kie.ai/market/wan/3-0-video.md) | 10 ภาพ 5 วิดีโอ 5 เสียง คลิปละ 1–15 วินาที รวม ≤15 ต่อประเภท วิดีโอเข้าบวกออก ≤30 วินาที แยก first/last ออกจาก reference | ทดสอบ 10/11 ภาพ รวม 15/16 วินาที วิดีโอ 1 วินาทีต้องไม่ถูกคิดเป็น 2 ทดสอบ audio-only ตาม schema แยกจาก file/link workflow |
| [Nano Banana 2.1](https://docs.kie.ai/market/google/nanobanana-2-1.md) | image_input สูงสุด 10 ภาพ JPEG, PNG, WebP ไม่เกิน 30 MB ต่อรูป | ภาพหลักรวมภาพเพิ่มต้องไม่เกิน 10 ตรวจเส้นทาง text-to-image เมื่อไม่มีภาพและ image-to-image เมื่อมีภาพ ถ้ามีไกด์วิดีโอเสนอจับเฟรมที่เห็นก่อนส่ง |
| [Seedance 2.5 และ Flash ใน repo](../src/types.ts) | seedance25Params ระบุ 30 ภาพ 10 วิดีโอ 10 เสียง มีตัวเลือก first/last ผ่านทาง I2V ต้องตรวจแต่ละ workflow แยกกัน รอบนี้ไม่พบ Seedance ใน [ดัชนี Kie](https://docs.kie.ai/llms.txt) | ยังไม่ยืนยัน API ปัจจุบัน ห้ามรับรองตัวเลขหรืออนุมานว่ารุ่นเลิกให้บริการ ทดสอบ mapping เดิมด้วย mock ตรวจ schema ของ route ที่บัญชีใช้ได้ก่อนเปิดความสามารถใหม่ |
| [PixVerse V7 Fusion](KIE_2026_12_17.md) | บันทึกใน repo ระบุ 30 ภาพ 5 วิดีโอ 5 เสียง ใช้ชื่ออ้างอิงใน prompt มีค่าใช้วิดีโอเข้าเพิ่ม | ตรวจ [schema](https://docs.kie.ai/market/pixverse/v7-reference-to-video.md) ซ้ำก่อนเปิด ตรวจชื่อ @Image1 และช่องว่างหลังชื่อ เมื่อเปลี่ยนลำดับต้องไม่ชี้ผิดตัว |
| [Kling 4.5 Preview I2V](KIE_2026_12_17.md) | ตามบันทึกเดิมใช้ภาพแรกและภาพท้ายทางเลือก | ตรวจ [schema](https://docs.kie.ai/market/kling/v4-5-preview-image-to-video.md) ซ้ำก่อนใช้ Fill Gap ห้ามแปลง draft เป็น final แบบคิดเงินเอง |
| [รายการอื่นใน registry](../src/models/registry.ts) | รวม HappyWan รุ่นฐาน, Wan Prime, Veo, Magi, Kling Flash และ mappings ของ Higgsfield ที่เปิดจริงในแอป | ทำ inventory โดยโปรแกรมจาก registry ทุกครั้งที่เพิ่มรุ่น ระบุ supported / pending / excluded พร้อมเหตุผล แยก provider แม้ใช้ชื่อการตลาดคล้ายกัน รักษาทางเดิมเมื่อ Shooting ยังไม่มี adapter |

### จุดต้องแก้จากโค้ดปัจจุบัน

- [timelineGenerate.ts](../src/models/timelineGenerate.ts) ใช้ timelineGenModels คัดรุ่นและ buildTimelineGenInput ประกอบข้อมูลแยกกัน เส้นทาง Seedance 2.5 ใน builder เดินเข้ากิ่ง reference แล้ว return ก่อน generic frame mapping จึงต้องตรวจ payload สุดท้ายว่าภาพแรกและท้ายถึง provider ครบ
- กิ่ง HappyWan และ Wan จำกัด metadata วิดีโอระหว่าง 2–15 วินาที กิ่งอื่นบางจุดเติม 5 เมื่อไม่ทราบ ทำให้ระยะและต้นทุนคลาดได้ ใช้ metadata ที่อ่านได้จริงจากสื่อที่เตรียมส่ง ค่าไม่ทราบต้องแสดง Unknown
- กิ่ง Veo ใช้ slice(0,3) และบางทางเลือกภาพแรกอัตโนมัติ แสดง media manifest และรายการเกินก่อนตัดสินใจ อย่านำพฤติกรรมนี้มาใช้เงียบ ๆ กับแผนผู้กำกับ
- ระยะเวลาแบบ options อาจ fallback ไปตัวเลือกแรก ให้ planner เลือกตามกฎ Fit และตรวจค่าหลัง normalization ป้องกันการปัดซ้ำ โหมด ref-videos กับสวิตช์สร้างเสียงประกอบต้องแยกจาก reference_audio_urls
- ใช้ [wan30.ts](../src/models/wan30.ts), [happywan.ts](../src/models/happywan.ts), [kie-input.ts](../providers/kie-input.ts) และตัวกรอง provider เดิมเป็นจุดตรวจกลาง เพิ่ม tests ตั้งแต่การเลือกโมเดลจนถึง body ที่ mock transport ได้รับ

## สัญญา capability ต่อรุ่น

หนึ่งรายการต่อ provider + logicalId + endpoint + workflow + schema revision ต้องมีเจ้าของ วันที่ตรวจ แหล่งอ้างอิง และ fixture ที่ผ่าน ระบุอย่างน้อย

1. ประเภท input, field จริง, scalar/array, min/max, ต้องมีอะไรคู่กัน, ห้ามใช้ร่วมกัน, ลำดับ tag, ภาษาและเพดาน prompt, ความสามารถกำกับเวลา และ first/last
2. MIME, codec, bytes, dimensions, ratio, ความยาวรายไฟล์และรวม, เงื่อนไขตาม resolution, fps, HDR, audio, duration แบบค่าเดี่ยว / ชุด / ช่วง / auto และค่าใช้จ่ายของ input กับ output
3. พารามิเตอร์ native ที่ส่งจริง ข้อกำกับที่ทำได้เพียง prompt ค่าที่ใช้ preview เท่านั้น และรายการที่รองรับไม่ได้ เช่น การระบุ 85 mm ด้วยข้อความเป็น Prompt จนกว่าจะมี field ที่ควบคุมโดยตรง
4. ทาง submit/poll, รูปแบบหลายผลลัพธ์, การเรียกเก็บ draft/final, วิธีจัดเก็บผล และ error ที่ลองใหม่ได้ การเปลี่ยน route ต้อง preflight ใหม่ ห้ามสลับ provider ข้ามบัญชีเอง

### จากบทสู่ payload

- รับ ResolvedContext แยกโครงเรื่องและคำพูดตรงจากคำอธิบายลักษณะภาพ คงภาษาบทพูดและชื่อผู้พูด ประกอบข้อความโดยกฎตามลำดับ ลักษณะคงที่ → ตัวตนและป้ายสื่อ → การกระทำตามเวลา → กล้องและแสง → ข้อกำกับเสียง ไม่เรียก LLM โดยปริยาย
- เลือก binding ตามบทบาทและช่วง ตัดสื่อซ้ำเฉพาะ asset version, source range, transform และ slot ที่เทียบเท่ากัน เก็บทุกบทบาทที่อ้างถึง slot นั้น ภาพเดียวกันใน first และ last เป็นคนละ slot ให้เลือก manual pin และ exclude เฉพาะ Take ได้
- ทำ manifest แสดง track, role, thumbnail, source in/out, tag, field, สถานะและเหตุผล คู่กับ preview ข้อความจริง สร้าง tag หลังจัดลำดับสุดท้าย ใช้รหัสตัวละครคงที่ภายใน ถ้าแก้ข้อความเองแล้ว tag ไม่ตรงให้แก้ก่อนส่ง
- ภาพนิ่งใช้ source เพียงครั้งเดียวแม้ยาวทั้งเรื่อง วิดีโอไกด์เลือกช่วงที่ทับกัน แสดงความยาวและต้นทุนของไฟล์ที่จะส่ง ตัดช่วงเป็นสื่ออนุพันธ์เมื่อ endpoint รับแต่ URL เต็ม ห้ามส่งทั้งไฟล์แทนช่วงเลือกเอง ถ้าต่ำกว่าขั้นต่ำเสนอขยาย source พร้อม preview หรือเปลี่ยนวิธี
- ข้อมูลเกินขีดจำกัดให้เสนอเลือกสื่อ ลดจำนวนด้วยการเลือกภาพหลัก เปลี่ยนรุ่น หรือแบ่งช่วง ห้ามทำ contact sheet, แปลงวิดีโอเป็นภาพ หรือเปลี่ยนเป็นคำบรรยายโดยพลการ ถ้า first/last ขัดกับ references ให้เลือกระหว่างรักษาขอบภาพหรือรักษาชุดอ้างอิง พร้อมแสดงผลที่เสียไป
- Preflight ก่อน upload ตรวจชนิด/ขนาด/เวลาจริงกับ metadata ที่อ่านได้ ตรวจซ้ำบน server ค่าไม่ทราบที่จำเป็นต่อข้อจำกัดให้ตรวจไฟล์ก่อน ถ้าไม่ทราบเฉพาะราคาให้แสดง Unknown และยืนยันก่อนจ่าย แสดงยอดประมาณต่อ Take รวม input, จำนวนงาน และยอดจริงแยกเมื่อได้ข้อมูล
- เฉพาะ Generate ที่ผู้ใช้สั่งจึงส่งข้อมูลออกนอกเครื่อง ใช้สื่อที่อนุญาตและเปิดส่งเท่านั้น reuse upload ที่ยังใช้ได้ภายในขอบเขตบัญชี/โปรเจกต์เดียวกัน ตรวจ expiry และสร้าง URL ใหม่จากต้นฉบับเมื่อจำเป็น ไม่เก็บ secret, token, signed URL หรือ binary ใน Snapshot, fixture, logs หรือรายงาน
- ตรวจ body สุดท้ายกับ manifest โดยแทน URL ด้วย slot id ก่อนเปรียบเทียบ สื่อหาย สลับลำดับ หรือ parameter ถูกเปลี่ยนโดย adapter ให้ยกเลิกก่อน submit และแสดงความต่างกับผู้ใช้

## ตัวอย่างตัดสินใจจากฉากเดียวกัน

| คำขอ | ผลที่ต้องเห็นก่อนส่ง |
|---|---|
| ภาพนิ่ง 02:01 | Anna, Mary, มุม B, 85 mm, ไฟเดิม แยกวิดีโอไกด์ที่ endpoint ภาพรับไม่ได้ |
| วิดีโอ 01:58–02:03 | ภาพคนสามคนและสองมุมตลอดคำขอ แต่มีสองช่วงเหตุการณ์ ไกด์ 5 วินาที แสดงจุดเปลี่ยน +2 วินาทีและข้อจำกัดด้านเวลา |
| Fill Gap 4.8 วินาทีด้วย HappyWan Prime | เลือก first/last แล้วแสดงรายการ reference ที่ใช้ร่วมไม่ได้ ไม่ทิ้งข้อมูลต้นทาง แสดงความยาวขอจริงกับ Fit ก่อนวาง |
| Retake เปลี่ยนอารมณ์อย่างเดียว | diff มีแค่คำกำกับและค่าที่เกี่ยวข้อง tag, ไฟล์, technical settings และช่วงเท่าเดิม |
| เปลี่ยนจาก HappyWan Prime ที่มี 12 ภาพไป Wan 3.0 | เก็บ 12 ภาพบนแผน แจ้งเกิน 2 ให้เลือกเอง เปลี่ยนกลับได้โดยไม่ต้องเลือกไฟล์ซ้ำ |

B1 ผ่านเมื่อทุกรุ่นที่เปิดใน Shooting มี golden request ทั้งกรณีปกติและปฏิเสธที่ขอบจำกัด ทดสอบ model disabled, URL หมดอายุ, missing source, เปลี่ยน provider, unknown cost และยกเลิกก่อนส่งแล้วมีศูนย์คำขอที่คิดเงิน แยกผล mock ออกจากการยืนยันด้วยบัญชีจริงเสมอ
