# Bloodshot · Island Run

การทดลองของ MediaKie บน Mac วันที่ 1 มกราคม 2027 ใช้เช็กแนวคิดใน [สเปก Bloodshot](../../docs/development/MediaKie_Bloodshot_Integration_Development_Spec_v0.1.md) และ [สเปก Agent Harness](../../docs/development/MediaKie_Universal_Agent_Harness_and_Production_Director_Master_Spec_v0.1.md) ขอบเขตคือช็อต 3D แบบ stylized ช็อตเดียวที่ออกได้ทั้ง Previs และไฟล์สำหรับตัดต่อ

## ใช้ของที่มีอยู่ในแอป

เปิด [คู่มือไฟล์ตัวอย่าง](../../build/Bloodshot-Pilot/Island-Run-r1/README.md) หรือเลือก **Projects → Import Project** แล้วนำเข้า [Island-Run.kaiproject.zip](../../build/Bloodshot-Pilot/Island-Run-r1/Island-Run.kaiproject.zip) เป็นโปรเจกต์ใหม่ ไฟล์ตัวอย่างและเครื่องมืออยู่ใน `build/Bloodshot-Pilot/` เฉพาะเครื่องที่ทดลอง และไม่ได้เก็บใน Git

- **Workshop → Camera Lab → Draft scene** เลือก MediaKie Agent และ Local commands ใส่ “เครื่องบินสองลำบินไล่กัน 1 ช็อต 4 วินาที” กด Preview 3D แล้วตรวจข้อเสนอก่อนรับเข้าฉาก
- **Camera Lab** ตัวอย่างที่ส่งให้ปรับเลนส์เป็น 35 มม. และเพิ่มความกว้างกรอบภาพอีก 12% จากคำสั่ง “เข้าใกล้ 35 มม.” เพื่อให้ปีกและใบพัดอยู่ในเฟรมตลอดช็อต เลือกฉาก Camera เพื่อแก้ต้นทาง หรือ Aircraft GLB เพื่อจัดวางเครื่องบินที่เปลี่ยนโมเดลแล้ว
- **Editing** คลิป V1 เป็น Previs และ V2 เป็น Final ซ่อน V2 ด้วยรูปตาเพื่อเทียบเวลาเดียวกัน
- **Shooting** มี Motion Reference ตลอด 96 เฟรม การส่งไปโมเดลวิดีโอต้องผ่านกฎรองรับวิดีโออ้างอิงและการยืนยันค่าใช้จ่ายของแอปเช่นเดิม ไม่มีการส่งช็อตนี้ออกไป

รอบทดลองแรกบนฐาน 3.0.13 ใช้ GPU ในเครื่องเรนเดอร์นอกแอป ตั้งแต่ 3.0.14 ให้ดู[วิธีใช้ Island Run ผ่านผู้ช่วย](../../manual/th/bloodshot.md) และ[วิธีเรนเดอร์จาก Camera Lab](../../manual/th/previs.md) เมื่อแก้ใน Camera Lab แล้ว MP4 เดิมยังคงเดิม ฉากเกาะ น้ำ แสง และรูปทรงเครื่องบินเป็นส่วนที่สร้างไว้ในแม่แบบ Blood ส่วนอุปกรณ์ กล้อง และทางบินใน Camera Lab แก้ได้ตามปกติ การแสดง GLB ใช้จุดหมุนและขนาดกรอบตามกติกาของแอป จึงใช้จัดวางเบื้องต้น ภาพเปรียบเทียบที่ตรงกันมาจากสองรอบเรนเดอร์ของ Bloodshot

## ขอบเขตและหลักฐาน

ฐานตรวจสอบ `3711338ece8bdf1a22995699c69f66c387fb08c5` พร้อมงาน Harness ที่กำลังพัฒนาขนานกัน ทดสอบกับเซิร์ฟเวอร์สำเนาแยกและ Chromium โปรไฟล์ชั่วคราวบน MacBook Air M1, GPU 7 cores, RAM 8 GB, macOS 15.7.7 ใช้ Metal และ FFmpeg ปิด OIDN ไม่ได้ทดสอบบน Mac Studio, Windows หรือเปิดไฟล์ตัวอย่างในข้อมูลจริงของผู้ใช้

| รอบ | 16:9 · 24 fps · 96 เฟรม | ตัวอย่างต่อพิกเซล | CRF | เวลาจริง | RSS สูงสุดของโปรเซส |
| --- | --- | ---: | ---: | ---: | ---: |
| [Previs](../../build/Bloodshot-Pilot/Island-Run-r1/Island-Run-Previs-540p.mp4) | 960 × 540 | 2 | 19 | 18.44 s | 136.8 MiB |
| [Final](../../build/Bloodshot-Pilot/Island-Run-r1/Island-Run-Final-1080p.mp4) | 1920 × 1080 | 24 | 14 | 786.88 s | 274.9 MiB |

ทั้งคู่ใช้โปรแกรมช็อตตัวเดียวกัน H.264, YUV 4:2:0, BT.709, ไม่มีเสียง เวลานี้แยกจากการคอมไพล์และ lint รอบที่อนุมัติ 19.42 วินาที ค่า RSS มาจาก `/usr/bin/time -l` ไม่รวมหน่วยความจำทั้งหมดที่ระบบใช้ เวลาเป็นค่าที่วัดในงานหนึ่งครั้ง

- [Build.json](../../build/Bloodshot-Pilot/Island-Run-r1/Build.json) เก็บแผน ค่าที่อนุมัติ และการคำนวณขอบภาพเบื้องต้นจากโมเดลนิ่ง [Quality.json](../../build/Bloodshot-Pilot/Island-Run-r1/Quality.json) เก็บผลตรวจส่งมอบที่คำนวณจากทั้งสองโมเดลรวมการหมุนใบพัด ณ ตอนเปิดชัตเตอร์ เหลือขอบน้อยสุด 6.12% ที่ F7
- ตรวจเวลาและถอดรหัสได้ทุกเฟรม ไม่มีเฟรมดำหรือเฟรมซ้ำ ตรวจทั้งคู่ด้วย Bloodshot QA ผ่าน การวัดความเปลี่ยนแปลงรายพื้นที่พบ 26 และ 23 จุดตามลำดับ จุดเด่นที่ F20 เป็นเงาประภาคารบนผิวน้ำ ตรวจภาพก่อนและหลังที่ F20, F69, F88 และ F93 แล้ว ดู [เฟรมข้างเคียง](../../build/Bloodshot-Pilot/logs/motion-check.jpg) ความคล้าย SSIM หลังย่อ Final ให้ขนาดเท่ากับ Previs อยู่ที่ 0.97862
- ทดสอบ export, inspect และ import ZIP เป็นโปรเจกต์ใหม่ ตรวจค่าแฮชของสื่อครบ ทดสอบ [สลับ V1/V2](../../build/Bloodshot-Pilot/logs/ui/timeline-final.png), เปิดไฟล์ GLB แบบฝัง และ [แก้มุม X ที่ F48 แล้วเปิดใหม่](../../build/Bloodshot-Pilot/logs/ui/glb-reopen.png) ค่าถูกบันทึก กล้องและอีกลำอยู่ครบ
- Agent ที่สร้างช็อตส่งมอบใช้พรีเซ็ตบนเครื่อง OpenCode 2.7.0 ทดสอบการอ่าน event จำลองและการปฏิเสธ tool call เท่านั้น ไม่เปิดใช้งาน OpenCode จริง ไม่มีการเรียกโมเดลภาษาจากสคริปต์ในโฟลเดอร์นี้ ไม่มีค่าเครดิตของบริการสร้างวิดีโอ

## สร้างต้นฉบับเพื่อตรวจทาน

รันจากราก MediaKie ด้วย Node และ dependencies ของโปรเจกต์

```sh
node --import tsx experiments/bloodshot/check.ts
node --import tsx experiments/bloodshot/prepare.ts
node --import tsx experiments/bloodshot/prepare.ts --camera Island-Run-r1/Island-Run.previs.json
node --import tsx experiments/bloodshot/check.ts --sample
```

สองคำสั่ง prepare ข้างต้นสร้างสำเนาใหม่ใน `build/Bloodshot-Pilot/review-…` ต้องได้ SHA-256 ของไฟล์ Blood เท่ากัน คำสั่งที่ใช้ไฟล์ตัวอย่างต้องมีโฟลเดอร์ส่งมอบในเครื่อง และการตรวจ MP4 ต้องมี ffprobe กับ ffmpeg

- `--brief` ใช้พรีเซ็ตจากคำบรรยาย, `--plan` ใช้แผนที่ตรวจแล้ว, `--camera` ใช้ไฟล์ฉากจาก Camera Lab เลือกหนึ่งอย่าง และเพิ่ม `--reframe` สำหรับ JSON คำสั่งกล้องที่ตรวจแล้วได้ ถ้าไม่ระบุอินพุตจะใช้ช็อตตัวอย่างที่ปรับกล้องเสร็จแล้ว
- อ่านเฉพาะ JSON ขนาดไม่เกิน 1 MiB ในโฟลเดอร์ทดลอง ใช้ฉากที่มีวัตถุ plane สองลำบนเวทีกลางวันแบบ empty รอบนี้ทดสอบจริงที่ 4 วินาที ตัวแปลงจำกัดไว้ 1–6 วินาทีที่ 24 fps 16:9 ไม่รับโมเดลฝังหรือไฟล์ Blood จาก Agent
- [shot.ts](shot.ts) เรียก localBlockout, parseBlockout, prepareBlockout และ bake ของแอป ใช้ตำแหน่งเป็นเมตร, quaternion แบบ YXZ, มุมมองแนวตั้ง, ระยะโฟกัส และ f-stop รายเฟรม เฉพาะค่าตัวเลขที่ตรวจแล้วจะถูกเติมลง [coast.blood](coast.blood) ซึ่งตรวจ hash ก่อนทุกครั้ง [geometry.ts](geometry.ts) ใช้ parseProp ของ Camera Lab โดยตรง
- [project.ts](project.ts) ใช้สำเนาเซิร์ฟเวอร์ทดสอบที่เชื่อถือได้ เพื่อสร้างโปรเจกต์ตัวอย่างด้วย API ของแอปและตรวจ ZIP [media.ts](media.ts) ตรวจสตรีมและเวลา [check.ts](check.ts) มีการทดสอบทั้งข้อมูลถูกต้องและข้อมูลที่ต้องปฏิเสธ

## รันไทม์ที่ใช้ในรอบนี้

[Bloodshot v0.1.2](https://github.com/anomalyco/bloodshot/releases/tag/v0.1.2) ที่ commit `51d990d40acee1a1f05b49c5e3b9806cad23548a` และ [Blood v0.0.23](https://github.com/anomalyco/blood/releases/tag/v0.0.23) ที่ `f3fc22cb0beab5bef698feaf274a7d472deb61af` อยู่ใต้ `build/Bloodshot-Pilot/runtime/bloodshot-0.1.2/` โดยแยกจาก Applications และ PATH มี `scripts/bloodshot`, compiler ใน `.toolchain` และ `target/coast` ซึ่งเป็นโปรแกรมที่คอมไพล์เฉพาะช็อตนี้ ไม่มี daemon ที่ต้องเปิดค้าง

การติดตั้งรอบนี้ใช้ซอร์สจาก release ที่ระบุและ `./scripts/bloodshot setup --no-oidn` หลังอนุมัติเท่านั้น ไม่มีขั้นตอนติดตั้งอัตโนมัติในแอป ไฟล์ที่ผ่านการตรวจอยู่ที่ `src/examples/flagship/coast.blood` ในชุดทดลอง ใช้ `./scripts/bloodshot verify coast` และตรวจผล FINDINGS ก่อนเรนเดอร์ ใช้ HOME, TMPDIR และแคชแยก รวมถึง BLOOD_CACHE_DIR แบบ 0700 ภายนอก checkout เมื่อคอมไพล์

ชุดคำสั่งอ้างอิงสำหรับโปรแกรมที่สร้างไว้แล้ว ใช้ในโฟลเดอร์ runtime ที่ระบุข้างต้น รอบใหม่สร้างปลายทางใหม่เสมอ คำสั่งเหล่านี้ใช้ GPU จริง

```sh
out=$(mktemp -d ./target/island-run.XXXXXX)
./target/coast --lint --json
./target/coast --export-glb "$out/Lead.glb" --at f0 --set asset=2
./target/coast --export-glb "$out/Chaser.glb" --at f0 --set asset=3
BLOODSHOT_SPP=2 ./target/coast --render "$out/Previs.mp4" --size 960x540 --scale 1 --fps 24 --no-audio --backend ffmpeg --crf 19 --json
BLOODSHOT_SPP=24 ./target/coast --render "$out/Final.mp4" --size 1920x1080 --scale 1 --fps 24 --no-audio --backend ffmpeg --crf 14 --json
```

ไฟล์ที่ prepare สร้างขึ้นต้องได้รับการตรวจและคอมไพล์แยกก่อนใช้กับช็อตใหม่ โปรแกรมเดิมมีภาพเคลื่อนไหวของ r1 อยู่แล้ว การเปลี่ยนไฟล์ JSON เพียงอย่างเดียวไม่เปลี่ยนผลของโปรแกรมนั้น

สำหรับการพัฒนาต่อ ให้เริ่มจากตัวตรวจ runtime และคำสั่ง Render Previs กับ Render Final ที่อ้างถึง revision เดียวกัน ใช้คิวหนึ่งงานที่ยกเลิกได้ ตรวจสื่อก่อนเผยแพร่ และแยกการยอมรับการแก้ช็อตออกจากการเริ่มเรนเดอร์ การทดลองนี้ยังไม่ครอบคลุมระบบ versioning ใน Library, การติดตั้ง runtime ในแอป หรือสิทธิ์รันโค้ดใด ๆ ที่โมเดลเสนอ
