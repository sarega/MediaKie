# MediaKie / Kai Media Studio
## Bloodshot Experimental 3D Asset Generator, Previsualization & Render Integration
**Development specification / Codex handoff — v0.1**

| รายการ | รายละเอียด |
|---|---|
| วันที่ | 31 ธันวาคม 2026 |
| สถานะ | Experimental · ทดสอบบน MacBook Air M1 แล้วทั้ง Coast, รันอะเบาต์, ห้องอ่านหนังสือ, การคอมไพล์ฉากจาก Camera Lab และการนำเข้า–ส่งออก GLB แบบภาพนิ่ง ดู [ผลการทดสอบล่าสุด](MediaKie_HyperFrames_Bloodshot_Production_Engine_Handoff_v0.1.md) และ [คู่มือใช้งาน](MediaKie_Production_Engines_Runbook.md) ส่วนการทดสอบบน Mac Studio ยังรอเครื่องพร้อมใช้งาน |
| Target project | MediaKie / Kai Media Studio |
| Upstream | [anomalyco/bloodshot](https://github.com/anomalyco/bloodshot) |
| เครื่องทดสอบเป้าหมาย | Mac Studio M1 Max, RAM 32 GB |
| หลักการ | Experimental, local-first, non-destructive, versioned, interoperable |
| ขอบเขตการส่งมอบ | สเปกเดิมสำหรับ full asset bridge + สถานะ fixed-preset implementation และการทดสอบจริงในหัวข้อ 15 |

> **คำสั่งสำคัญสำหรับ session รับงาน:** ตรวจ checkout และสถานะ Git ปัจจุบันก่อนเริ่มแก้ไข โดยยึด implementation ที่มีอยู่จริงเป็นหลัก เอกสารนี้ไม่ใช่คำสั่งให้สร้างระบบใหม่ทับของเดิมหรือให้ merge/deploy โดยอัตโนมัติ HyperFrames และ Shared Asset Library อาจอยู่ระหว่างการทำงานของ session อื่น จึงต้องหลีกเลี่ยงการเขียนทับงานขนาน และไม่รวม unrelated changes ใน commit ของงานนี้

---

## 1. Product vision

MediaKie กำลังพัฒนาไปเป็นระบบสร้างภาพยนตร์ที่ใช้ข้อมูลต้นทางร่วมกัน ตั้งแต่ Script, Reference, Design, Character, Scene, Shot, Prompt และ Timeline ไปจนถึงการสร้างภาพเคลื่อนไหวและการตัดต่อขั้นสุดท้าย

Bloodshot ควรเข้ามาเป็น **Production Engine ลำดับที่สามในเชิงประเภทงาน** โดยมีบทบาทต่างจากระบบที่กำลังพัฒนา:

| Engine / workflow | หน้าที่หลัก |
|---|---|
| Bloodshot | 3D asset, procedural scene, simulation และ 3D rendering |
| HyperFrames | Motion graphics, titles, explanatory / instructional video, compositing overlay |
| Cinema AI (providers ที่มีอยู่) | Generative video, photorealistic/live-action look, image/video-to-video |

ทั้งสามส่วนไม่ควรเป็นแอปหรือ project format ที่แยกขาดจากกัน แต่ควรใช้ **Project, Scene, Shot, Asset, Timeline และ Agent context เดียวกัน** ตามสถาปัตยกรรมเดิมของ MediaKie

เป้าหมายที่สำคัญที่สุดของ Bloodshot ในเฟสแรกไม่ใช่ photorealistic render แต่คือ:

1. สร้างโมเดล 3D อย่างรวดเร็วจากคำสั่งและข้อมูลอ้างอิง โดย Agent เขียน/แก้ Blood source code
2. ส่งโมเดลออกเป็น GLB เพื่อนำเข้า Camera Lab / 3D Mockup ที่มีอยู่
3. ให้ผู้ใช้สามารถจัดฉาก ปรับตำแหน่ง ขนาด หมุน ทำ keyframe และกำหนดกล้องด้วยตัวเอง
4. เก็บต้นฉบับแบบแก้ไขได้ และสร้างโมเดลเวอร์ชันใหม่โดยไม่ทำลายการจัดฉากเดิม
5. ใช้ 3D Mockup ร่วมกับ Animatic เป็น guide ให้ Cinema AI ลดจำนวนครั้งที่ต้อง generate ใหม่เพราะ staging หรือ camera movement ผิด
6. เปิดทางให้กลับไปใช้ Bloodshot สำหรับ render จริง และใช้ HyperFrames เป็น motion layer บน timeline เดียวกันในอนาคต

**หลักคิด:** การสร้างโมเดลด้วย Agent กับการจัดฉากด้วยผู้ใช้ต้องเสริมกัน ไม่ใช่บังคับผู้ใช้เขียนโค้ดหรือ generate ใหม่ทุกครั้งที่ขยับวัตถุ

## 2. Source audit & technical baseline

ข้อมูลต่อไปนี้มาจากการอ่าน source code ก่อนจัดทำสเปก ไม่ใช่ผล benchmark หรือผลทดสอบติดตั้งจริง เวอร์ชัน upstream ยังอาจเปลี่ยนแปลงได้

### 2.1 Bloodshot

Snapshot ที่ตรวจ: commit `55e67982bc5902386f4f5fe4727d10411031212a`

| สิ่งที่ยืนยันจาก source | ผลต่อ MediaKie |
|---|---|
| Host CLI มี option `--export-glb` และใช้ `--at` เพื่อประเมิน Scene3D ณ เวลา/เฟรมที่กำหนด | ส่งออกโมเดลได้โดยแยกจากการ render วิดีโอ |
| Exporter เขียน binary glTF 2.0 (GLB) | เป็น interchange format ที่ Camera Lab ใช้อยู่ |
| Exporter แบบปกติเลือก static instance draw records | ไม่ใช่ทุกอย่างที่ปรากฏใน render จะกลายเป็น mesh ที่ส่งออกได้ |
| ส่ง mesh, vertex attributes, node transforms, material และ embedded textures ที่รองรับ | ใช้เป็น editable placement asset ได้ แต่ appearance อาจต่างจาก original render |
| Export แบบปกติเป็น static snapshot | ไม่ส่งออก procedural logic, animation curves, skeleton/rig, runtime simulation, camera, lighting หรือ shader logic เป็นระบบที่เทียบเท่าของเดิม |
| มี preset/ตัวเลือกด้าน draft, previs และ rendering quality ใน code ที่ตรวจ | ต้อง probe / validate behavior จริงก่อนแสดงเป็น UI; อย่าถือว่า previs ปิด ray tracing อัตโนมัติ |
| Rendering backend สำหรับ macOS อาศัย GPU/Metal ตาม implementation ที่ตรวจ | ต้องทดสอบความเข้ากันได้กับ M1 Max และ macOS จริง; ห้ามอ้าง performance หรือ hardware support เกินข้อมูลที่มี |

แหล่งอ้างอิงที่เจาะจง:
- [Bloodshot GLB exporter](https://github.com/anomalyco/bloodshot/blob/55e67982bc5902386f4f5fe4727d10411031212a/src/geometry/io/glb_export.blood)
- [CLI option definitions — export-glb](https://github.com/anomalyco/bloodshot/blob/55e67982bc5902386f4f5fe4727d10411031212a/src/host/commands/command.blood#L134-L135)
- [Host evaluation and GLB export](https://github.com/anomalyco/bloodshot/blob/55e67982bc5902386f4f5fe4727d10411031212a/src/host/commands/cli.blood#L485-L496)

**สิ่งที่ห้ามสรุปเอง:** Bloodshot ไม่ใช่โมเดล image-to-3D ที่รับภาพแล้วรับประกัน reconstruction อัตโนมัติ การรับ design reference ใน workflow นี้หมายถึง Agent วิเคราะห์ภาพ/brief แล้วสร้างหรือแก้โค้ด procedural; หากต้องการ reconstruction fidelity สูงให้ใช้ image-to-3D provider หรือ GLB ที่ผู้ใช้นำเข้ามา แล้วทดสอบความเข้ากันได้ของ upstream import แยกต่างหาก

### 2.2 MediaKie / Camera Lab

Snapshot ที่ตรวจ: commit `1d5b9a6f462dd9f1175fb529c8380aead8530ab9` ของ repository `sarega/MediaKie`

| ไฟล์ที่ตรวจ | สิ่งที่มีอยู่ |
|---|---|
| `src/models/cameraLab.ts` | Camera scene schema, shot, object และ GLB reference; ตรวจ schema/validation ล่าสุดเพิ่มเติมก่อนแก้ไข |
| `src/components/workshop/SceneEditor.jsx` | GLB import ทั้ง main prop และ object slot, project-library storage, scene/animatic workflow |
| `src/components/workshop/props.js` | Three.js GLTFLoader, GLB validation, bounding box, centering และ placement pivot |
| Camera Lab object controls | Transform, animation keyframe และ scene editing; ตรวจ implementation ล่าสุดเพื่อ reuse |
| Seed3D / asset archive / project library | มี workflow สำหรับไฟล์ GLB และ assets อยู่แล้ว; ตรวจ implementation ปัจจุบันและเชื่อมกับของเดิม |

แหล่งอ้างอิง:
- [Camera Lab schema](https://github.com/sarega/MediaKie/blob/1d5b9a6f462dd9f1175fb529c8380aead8530ab9/src/models/cameraLab.ts)
- [SceneEditor import — GLB object / main prop](https://github.com/sarega/MediaKie/blob/1d5b9a6f462dd9f1175fb529c8380aead8530ab9/src/components/workshop/SceneEditor.jsx#L710-L749)
- [Mesh placement pivot / dimensions](https://github.com/sarega/MediaKie/blob/1d5b9a6f462dd9f1175fb529c8380aead8530ab9/src/components/workshop/props.js#L187-L199)
- [GLB validation and loader](https://github.com/sarega/MediaKie/blob/1d5b9a6f462dd9f1175fb529c8380aead8530ab9/src/components/workshop/props.js#L278-L325)

### 2.3 ข้อจำกัด GLB ที่ต้องเคารพในเฟสแรก

Camera Lab ณ snapshot ที่ตรวจ กำหนด:

- Binary GLB 2.0 แบบ self-contained; buffer เดียวและไม่มี external buffer/image URI
- ขนาดไฟล์สูงสุด 16 MiB; JSON chunk สูงสุด 4,000,000 bytes
- ไม่เกิน 1,200 nodes; ผลรวม accessor count ไม่เกิน 5,200,000; images ไม่เกิน 32
- ไม่ยอมรับ required extensions สำหรับ Draco, Meshopt และ KTX2 (ตามรายการใน validator)
- ต้องมี geometry ที่วัด bounding box และความสูงได้; diagonal/height ratio ไม่เกิน 28
- Loader ถอด camera/light/line/point objects และจัด origin จาก center ในแกน X/Z กับขอบฐาน Y
- Existing scene schema ยังมีข้อจำกัด placement / dimensions; ห้าม bypass validator เพื่อให้ demo ผ่าน

หมายเหตุ: การมี GLB หลาย nodes ไม่ได้แปลว่าทุก node จะถูก expose เป็นวัตถุที่ผู้ใช้แยก animate ได้โดยอัตโนมัติ ให้เริ่มจาก whole-object placement; สำหรับล้อ ประตู แขน หรือข้อต่อ ให้พัฒนา assembly / per-part controls ในเฟสถัดไป

---

## 3. Proposed architecture

```mermaid
flowchart TD
    A[Existing Project / Script / Design References] --> B[Existing Agent orchestration]
    B --> C[Bloodshot source revision + explicit parameters]
    C --> D[Experimental Bloodshot adapter / native job runner]
    D --> E[Validate / export static GLB at frame]
    D --> F[Optional Bloodshot preview or render]
    E --> G[Existing Shared Asset Library]
    C --> G
    F --> G
    G --> H[Camera Lab / 3D Mockup]
    H --> I[Animatic / existing guide export]
    H -. Scene bridge future .-> D
    I --> J[Cinema AI with references]
    G --> K[HyperFrames motion composition]
    I --> L[Master Timeline]
    F --> L
    J --> L
    K --> L
```

### 3.1 Separation of responsibilities

- **MediaKie project model:** Canonical home ของ story, scene, shot, timing, asset identity และ editorial state
- **Bloodshot adapter:** จัดการ capability/version, compile/validation, static export, render jobs; ไม่เป็นเจ้าของ project database
- **Agent:** อ่าน context และภาพอ้างอิงผ่านระบบ Agent ที่มีอยู่, เสนอ/เขียน source revision, อธิบายการเปลี่ยนแปลงและข้อจำกัด; ไม่เรียก arbitrary shell
- **Existing Shared Asset Library:** จัดเก็บ source asset และ derivatives, permission, metadata, version lineage และการนำกลับมาใช้ข้าม project ตามนโยบายของระบบเดิม
- **Camera Lab:** Interactive scene editor; ผู้ใช้ควบคุม placement, camera, animation และ guide export โดยไม่ต้อง render Bloodshot ทุกครั้งที่แก้
- **Existing timeline/render/compositor:** จัดการ clips, tracks, layer order, time mapping และ final production
- **HyperFrames:** เป็น engine อิสระ; ใช้ assets/timebase ร่วมตาม contract เดิม ไม่บังคับให้ทั้งสอง engine เรียกกันโดยตรง

**Non-destructive boundary:** เมื่อแก้ Camera Lab ไม่ rewrite Blood source, เมื่อ Agent regenerate ไม่ rewrite scene/shot keyframes และเมื่อ render ไม่ overwrite original GLB, source หรือ reference

## 4. Asset model & versioning

### 4.1 Source + derivative package

จัดเก็บเป็น asset record เดียวที่มี lineage และไฟล์ประกอบตาม storage convention เดิม ไม่สร้าง Asset Library ใหม่หรือบังคับ physical path รูปแบบนี้

โครงสร้างเชิงตรรกะ:

```text
Bloodshot asset (stable assetId)
  revision 1 (immutable)
    source entrypoint .blood + dependency manifest/files
    parameter values / source hashes / engine commit
    design reference asset IDs + revision IDs
    generation prompt and agent operation metadata (redacted as appropriate)
    preview.glb (static, self-contained, export frame/time)
    optional thumbnail / rendered preview
    dimensions / pivot / unit / axis / validation metrics
  revision 2 (immutable)
    parent revision 1
    updated source + updated derivatives
```

- `assetId`: คงเดิมเมื่อแก้โมเดลรุ่นใหม่
- `revisionId`: immutable; content hash ของ source/files/parameters/engine revision และ hash ของแต่ละไฟล์ derivative
- `instanceId`: วัตถุแต่ละชิ้นที่วางอยู่ใน scene; แยกจาก asset ID และ asset revision
- Scene instances pin revision; ไม่ตาม latest โดยอัตโนมัติ
- Reference และ generated asset เก็บทั้ง ID/revision; ไม่ duplicate binary โดยไม่จำเป็น หาก existing asset storage ทำ dedup ได้อยู่แล้ว
- หาก asset อยู่คนละ project ให้ใช้ขั้นตอน authorized reference หรือ materialization ของ Library ปัจจุบัน; ห้าม bypass project-prefix URL validation
- เก็บ source และ derivative ที่ export/import ผ่าน validation แล้วเป็น atomic revision publication; source ที่ fail เป็น draft/debug artifact ไม่เปลี่ยน revision ที่ใช้ในงาน

### 4.2 Illustrative data contract

ตัวอย่างด้านล่างเป็น design contract ไม่ใช่ type ที่มีอยู่จริง ให้ปรับเข้ากับภาษา ระเบียบ schemas และ names ของ codebase แทนการสร้าง model ซ้ำ

```ts
type BloodshotSourceRef = {
  assetId: string;
  revisionId: string;
  parentRevisionId?: string;
  engine: {
    id: "bloodshot";
    version: string;
    commit: string;
    capabilitySchema: number;
  };
  source: {
    entryAssetFileId: string;
    dependencyFileIds: string[];
    sourceSha256: string;
    params: Record<string, unknown>;
    referenceAssetRevisionIds: string[];
  };
  derivatives: {
    previewGlb?: {
      fileId: string;
      sha256: string;
      exportedAt: { frame: number; fps: number; timeSeconds: number };
      bytes: number;
      nodeCount?: number;
      textureCount?: number;
      dimensionsMeters?: [number, number, number];
      originalPivot?: [number, number, number];
      upAxis?: "Y" | "Z";
      validation: "passed" | "failed";
    };
    thumbnailFileId?: string;
    previewClipFileId?: string;
  };
};

type SceneAssetInstance = {
  instanceId: string;
  assetId: string;
  revisionId: string;
  // Reuse existing transform and keyframe schema:
  // position, rotation, scale, animation, visibility, instance overrides.
};
```

### 4.3 Replace model operation

เมื่อผู้ใช้เลือก Update to new revision:

1. Validate derivative ใหม่ และคำนวณ dimensions/origin ที่ต่างจากเดิม
2. Preview before replacing, แจ้ง Scale / pivot / bounding-box changes ให้ผู้ใช้ทราบ
3. คง `instanceId`, scene placement, rotation, keyframes, visibility และ editorial settings เดิม
4. Default: รักษาการวางฐาน/จุดอ้างอิงของ instance; ให้ผู้ใช้เลือกรักษาขนาดเดิมหรือขนาดจริงของโมเดลใหม่ตาม contract ที่ editor รองรับ
5. หาก mapping ทำไม่ได้หรือ topology/part IDs เปลี่ยน ให้แจ้งและไม่แก้ silently
6. Undo/redo และ rollback ไป revision เดิมได้; ไม่เปลี่ยน instance อื่นที่อ้าง revision เก่า

เก็บ original and editor-normalized pivot/scale ใน metadata ให้เพียงพอสำหรับการทดสอบ round-trip ในอนาคต อย่า derive ว่า GLB ทุกไฟล์เป็นหน่วยเมตรหรือ axis ตรงกันโดยไม่ตรวจ upstream/exporter

---

## 5. User workflows

### 5.1 Generate new asset from design reference

1. ใน Asset Library หรือ experimental Bloodshot panel เลือก **Create 3D Asset**
2. เลือก project/scene context (optional) และ reference ที่มีอยู่ เช่น concept image, model sheet, sketch หรือคำอธิบาย
3. กรอก brief, asset name, category, estimated dimensions, desired proportion, preview detail และ parts ที่จำเป็น
4. Agent อ่าน design brief และ images ผ่าน vision-capable model ที่ผู้ใช้เลือกจาก provider/model manager เดิม
5. Agent สร้าง Blood source proposal พร้อม parameter names ที่แก้ได้ เช่น body length, wingspan, wheel radius, color
6. แสดง source/diff + summary; ผู้ใช้ยืนยันการ compile/export ตาม execution policy
7. Adapter รัน validation และ GLB export ที่ frame/time ที่เลือก ภายใต้ข้อจำกัด resource
8. Validate GLB, สร้าง thumbnail ถ้าทำได้โดยใช้ existing preview service, บันทึก source + derivative เป็น revision
9. เลือก **Open in 3D Mockup** หรือ **Add to current scene** ผ่านระบบ import เดิม
10. ให้ผู้ใช้จัดวาง/animate/camera ใน Camera Lab และบันทึกไปสู่ existing animatic workflow

**UX:** แสดงที่มา reference, model/agent ที่ใช้, source/parameter revision และ status/error ที่เข้าใจได้; Source tab ควรเปิดแก้โค้ดได้ แต่ไม่บังคับให้ทำงานด้วยโค้ด

### 5.2 Edit existing asset with Agent

- ผู้ใช้เลือก asset revision ที่มี .blood source
- ส่ง brief แก้ไข เช่น "ทำปีกกว้างขึ้น 20% แต่คงขนาดลำตัว"
- Agent ได้ source ปัจจุบัน พร้อม design references และ relevant constraints
- แสดง diff และ preview รุ่นใหม่; regenerate เฉพาะ asset นั้นผ่าน adapter
- บันทึกเป็น revision ใหม่ ไม่แทนที่ instance เดิมหรือ source เดิมโดยอัตโนมัติ
- ผู้ใช้สามารถ adopt revision ใหม่ทีละ scene instance หรือเป็น batch ที่เลือกอย่างชัดเจน

### 5.3 Import external asset

สำหรับ character / complex photogrammetric asset ที่ procedural generation ไม่เหมาะ:

- ใช้ Seed3D หรือ GLB ของผู้ใช้ ผ่าน existing import pipeline
- อนุญาตให้ใช้ควบคู่กับ Bloodshot-generated assets ใน Camera Lab
- ห้ามอ้างว่า GLB ภายนอกจะ reconstruct เป็น Blood source ได้
- การ import GLB เข้า Bloodshot เพื่อ render เป็นเรื่องของ capability audit และ phase ต่อไป

### 5.4 Use asset in a story shot

ตัวอย่าง: ผู้ใช้มี design sketch ของยานอวกาศ → Agent สร้างยานแบบ low-detail → export GLB → ใส่ยานใน Camera Lab → ขยับยานตาม keyframe → ตั้งมุมกล้อง, focal length และ shot duration → export guide/animatic เข้าสู่ timeline → ส่ง guide และ original design reference ให้ Cinema AI โดยใช้ workflow ที่มีอยู่ → นำ output กลับมาวางใน shot → เพิ่ม motion overlay จาก HyperFrames ตาม timeline layer

**ข้อจำกัด:** Cinema AI อาจไม่รักษา geometry, identity หรือ camera motion อย่างแม่นยำทุกครั้ง; guide เพิ่มระดับการควบคุม แต่ไม่รับประกันผลหรือประหยัดเครดิตเป็นตัวเลขตายตัว

## 6. Adapter & native/local runtime

สร้าง adapter แบบ composable / replaceable และ reuse existing job orchestration ถ้ามี อย่าให้ UI component ประกอบ CLI arguments เอง

### 6.1 Logical adapter interface

```ts
interface Experimental3DEngineAdapter {
  probeCapabilities(): Promise<EngineCapabilities>;
  validateSource(input: ValidatedSourceRequest): Promise<ValidationResult>;
  exportGlb(input: ExportGlbRequest): Promise<EngineJobHandle>;
  renderPreview(input: PreviewRequest): Promise<EngineJobHandle>;
  cancel(jobId: string): Promise<void>;
}
```

ชื่อ type เป็นตัวอย่าง platform adapter; ใช้ implementation idiom ของ existing stack (เช่น Tauri/Rust sidecar หรือ local worker ที่มีอยู่จริง) และไม่เพิ่ม runtime ใหม่ถ้าไม่จำเป็น

Capability report ควรระบุ runtime availability, executable/version/hash, applicable platform, GLB export, preview settings, supported render outputs และ limitations; capability ต้องมาจาก probe/known version rule และ adapter smoke tests ไม่ใช่จากชื่อปุ่มหรือ documentation assumption

### 6.2 CLI policy

- เลือก known pinned upstream version/commit; ตรวจ LICENSE และ third-party dependencies ก่อน bundle/distribute
- ไม่ auto-install compiler หรือ binary, ไม่ auto-upgrade upstream และไม่ดาวน์โหลด/รัน engine จาก URL ที่ Agent เสนอ
- ตรวจ build/install instructions ณ version ที่เลือก และยืนยัน hardware, macOS version และ runtime requirements บนเครื่องทดสอบ
- Use process invocation with argv array, not shell interpolation; only approved executable and typed allowlisted operations/arguments
- `--export-glb` กับ `--at` ยืนยันจาก source แล้ว แต่ full invocation, frame syntax, input entrypoint และ binary name ให้ตรวจด้วย CLI/help ของ version จริงก่อนใช้
- Support source lint/compile validation ตาม capability; ไม่ถือว่าการ lint ทำให้ untrusted code ปลอดภัย
- อ่าน stdout/stderr, exit status และ produced file; ไม่ใช้ text output อย่างเดียวตัดสิน success
- Render/GLB export ไป controlled job workspace; validate result ก่อน import/library commit

### 6.3 Job model / observability

สถานะ: queued → validating → running → validating-output → publishing → succeeded; alternative terminal states failed / canceled / timed-out / unsupported

Store job ID, project/asset/revision, operation, engine version, sanitized args, elapsed time, output path/file hash, validation stats, errors, cancellation state และ log excerpt โดย reuse existing generation job/credit guard infrastructure

- Local engine ไม่มี charge จาก third-party video generation API สำหรับตัว static export/render เอง แต่ Agent inference อาจมี token/API cost และ local rendering ใช้เวลา/ทรัพยากรเครื่อง; แสดงแยกกัน
- Queue concurrency เริ่มต้น 1 สำหรับ render/compile ที่ใช้ GPU/หน่วยความจำมาก (ปรับได้ภายหลังเมื่อ benchmark)
- Timeout, process-tree cancellation, cleanup temporary files; preserve previous accepted revision
- ไม่ block interactive UI / playback; cancel แล้วห้าม late-completion overwrite scene state
- Cache keyed by source/dependencies hash, engine commit, parameters, frame/time, output type และ settings; cache hit ไม่ rewrite accepted assets

### 6.4 Execution safety

Agent-generated Blood code = untrusted executable input. Prompt, reference metadata และ imported code ไม่ใช่คำสั่งให้ local system ทำงานอย่างอิสระ

- UI/Agent → structured request → trusted runner → known engine only
- Isolate job filesystem, set controlled working dir, allow only approved source/dependency files, output locations, bounded temp/resources
- Resolve paths and prevent traversal, symlink escapes, arbitrary file read/write, unrelated project access or credentials leakage
- No inherited secret environment; deny uncontrolled network and child processes where enforceable
- Permission/security boundary must be enforced by OS/runtime isolation suitable for the platform; a working directory + argv allowlist alone is not sandboxing
- If secure execution cannot be established for arbitrary generated programs on target OS, keep experimental execution restricted to audited/approved templates or disable arbitrary source execution until isolation is available
- Provide user review/approval and explicit warning for externally provided .blood source; human approval is an additional control, not a sandbox replacement
- Validate GLB on both native/server ingest and existing client path where applicable, with file-size/complexity limits before loading
- Never expose generic remote command execution via LAN/mobile endpoints

## 7. Previsualization, rendering & cross-engine integration

### 7.1 Three tiers of preview (not necessarily upstream named presets)

| Tier | Implementation | Purpose |
|---|---|---|
| Interactive | Existing Camera Lab/Three.js viewport, GLB/proxy meshes | Scrub, adjust camera and object keyframes without calling renderer repeatedly |
| Bloodshot Draft / Previs | Explicitly supported preset/low samples/low resolution, validated locally | Optional 3D render check, motion/simulation look, draft output |
| Bloodshot Quality | Higher-quality capability-supported settings | Dedicated render/export job to Library/Timeline |

- Phase 1 priority is static GLB export without video rendering; user can preview in current editor
- Do not label draft as "ray tracing off" unless actual tested capability proves it
- Preset name, dimensions, FPS, SPP, bounce count and other options must come from validated adapter mapping; surface only supported controls
- Rough starting benchmark targets for Mac Studio: 960×540 preview, 12 fps; not a claim of actual render speed or guaranteed hardware capability
- Offer quick cancellation and show elapsed time; record performance before changing default

### 7.2 Proxy assets / performance

- Preserve full source; generate lightweight GLB/proxy separately if output exceeds Camera Lab limits
- Do not silently discard texture fidelity or reduce mesh complexity on canonical output; describe proxy relationship
- Use existing editor cache and thumbnails where possible, invalidate by revision/hash
- Keep render jobs independent of every transform drag/scrub. Camera Lab preview must remain responsive
- For large vehicles/buildings, design simplified components that satisfy existing height/ratio limits, or explicitly plan validation change after profiling; don't disable safety limits

### 7.3 Shared scene bridge (future phase, not MVP guarantee)

Goal: user creates/layouts scene in Camera Lab, then produces one or more renders using Bloodshot. Need adapter import/scene reconstruction support and proven equivalence for the selected engine version.

Define a minimal portable subset before attempting full round-trip:

- asset revisions and accessible GLB/source references
- scene instance IDs, transforms and hierarchy where supported
- meters/unit, up axis, handedness, pivots, coordinate conversions
- shot duration, FPS, frame range, local↔master timeline mapping
- camera pose, projection, focal length/FOV, aspect ratio and supported keyframes
- supported lights, material approximations and object visibility
- explicit unsupported features and per-instance diagnostic warnings

Camera Lab remains canonical for user scene layout. Bloodshot source remains canonical for procedural asset. No automatic conversion of arbitrary Three.js shaders, rigs, simulation state, or all scene structures into Blood code. Verify GLB import, camera mapping and representative render before enabling full scene export-to-Bloodshot UI.

### 7.4 Output artifact contract / compositing

- Bloodshot stills, video or guide files register through existing Asset Library media ingestion
- Existing timeline takes a render artifact linked to project/scene/shot; does not depend on live Bloodshot process to play
- HyperFrames remains a motion track/layer using the SAME project Asset Library and timeline positioning, FPS/time mapping
- Alpha channel / image sequences / depth or mask passes are future capability-driven options; do not promise transparency or pass formats before verifying exporter, codecs, editor support
- Cinema AI guide sending should use existing provider-specific I2V/video-ref/start-frame paths where supported; no unconditional assumption that every provider accepts all reference types
- Preserve original render and editorial decisions; regenerate creates replacement candidate, not destructive overwrite

---

## 8. UI scope and design

Follow existing MediaKie design system. Add **Experimental / Bloodshot** under a suitable existing area (check latest workshop navigation), not a duplicate standalone project UI.

Minimum UI:

1. Engine status: unavailable / ready / unsupported / incorrect version, location/version settings if existing UX supports it
2. Create/Edit 3D Asset: reference picker, brief, dimensions/units, generation/source proposal preview
3. Source and parameter display; validation/import feedback, progress and cancel
4. Result: thumbnail/GLB preview, dimensions, output size, revision number, source/code access
5. Actions: Save revision, Add to Camera Lab, Open asset, Regenerate, choose replacement revision
6. Optional preview render settings after engine probe and benchmark
7. Asset cards and project/scene selection reuse current Library UI; no new parallel library

Feature flag default **off** until smoke tests pass; no breaking changes to regular Camera Lab or existing editor when Bloodshot not installed.

## 9. Implementation plan & ownership

### Phase 0 — Audit and reproducible spike (required first)

- [ ] Inspect latest MediaKie checkout, AGENTS instructions, dirty files, current branch, active parallel work and recent HyperFrames/Library changes.
- [ ] Record exact baseline commit; read live current cameraLab schema, SceneEditor/props, object controls, existing agent/job/provider/storage modules and tests. Map affected files before edits.
- [ ] Pin upstream Bloodshot commit; confirm license and install/build prerequisites; check executable, capabilities and actual CLI syntax.
- [ ] Create simple audited procedural sample (vehicle or prop, textured if supported); run known static GLB export at a specified frame locally without video render.
- [ ] Inspect GLB metadata and existing validator compatibility including file size, dimensions, extensions.
- [ ] Import via unmodified Camera Lab path and manually verify preview/transform.
- [ ] Test target Mac Studio M1 Max runtime; record GPU/OS/compiler versions, measured export/render performance and memory; if target machine unavailable, record blocked status and do not invent results.
- [ ] Capture a reproducible smoke-test log; stop Phase 1 native integration if export/import cannot be demonstrated and report blocker.

**Exit gate:** Actual static export → GLB validation → Camera Lab import shown working, or explicitly blocked with reproducible evidence. No product-level promise based only on code reading.

### Phase 1 — MVP / non-destructive local asset bridge

- [ ] Implement experimental adapter + capability status / pinning.
- [ ] Implement controlled job runner, logs, resource policy and cancellation.
- [ ] Implement source + derivative persistence and versioned stable asset identity using existing Asset Library. Add minimal compatible metadata/migration if necessary.
- [ ] Integrate GLB import via existing main prop and extra-object code paths. Retain validation and project access checks.
- [ ] Implement revision selection/replacement semantics and undo/redo according to existing editor patterns.
- [ ] Minimal UI feature flag and sample audited asset generation.
- [ ] Add automated unit/integration tests and real-engine smoke test gated by runtime availability.

**Deliverable:** Bloodshot sample/source → local GLB → saved Asset Library revision → reusable Camera Lab asset that user can position and animate. No paid API required for smoke test and no final render required.

### Phase 2 — Agent-driven design-to-asset iteration

- [ ] Connect existing Agent/model manager with reference + scene/design context, structured source proposal/output and approved actions.
- [ ] Preview source diff and parameter edits; preserve provenance and cost controls.
- [ ] Add source re-edit and regenerate revision; validate replacement preserves editorial state.
- [ ] Support simple modular primitives and vehicles/props; optional per-part asset package only after part identity and editor support are designed.
- [ ] Add draft/quality render jobs using verified capability; persist preview media and route to animatic/timeline.
- [ ] Benchmark representative models and resource policies, include error UX for unsupported designs.

**Deliverable:** Concept references and agent prompts produce an editable procedural source asset and reusable versioned GLB through user-approved operations.

### Phase 3 — Cross-engine production experiment

- [ ] Capability-audit Camera Lab → Bloodshot scene bridge: begin with one shot, one asset, matching camera/time; support explicit feature subset only.
- [ ] Import guide and render artifacts to existing Animatic / master timeline without changing shot grouping/timing.
- [ ] Use Cinema AI existing guide/reference support and existing model selection/cost guard.
- [ ] Use HyperFrames motion output as existing overlay/media layer; coordinate with HyperFrames session so shared interfaces are consistent.
- [ ] Add render output/pass support only when format, codecs and compositing are verified.
- [ ] Explore assembly hierarchy, articulation, animated GLB or alternate exchange formats, simulation guides and full-scene multi-asset handoff separately.

**Deliverable:** A demonstrated scene where 3D guide, cinematic render and motion overlay are arranged in the same production timeline.

### File touch map (verify current code, do not blindly create/modify)

| Area | Expected work |
|---|---|
| `src/models/cameraLab.ts` | Inspect existing scene schema and migrations, reuse existing asset instance fields or make minimal compatible changes |
| `src/components/workshop/SceneEditor.jsx` | Connect existing GLB import/add/replace controls; avoid rewriting editor |
| `src/components/workshop/props.js` | Reuse current validator and loader; factor shared validation only where justified; retain limits |
| Existing object/keyframe controls | Preserve transform identities, undo/redo, keyframes and camera state |
| Existing project/library/provider/job APIs | Reuse storage, versioning/provenance, access policy and generation-job status; coordinate changes |
| Native/local runtime bridge | Proposed new Bloodshot adapter/job worker in actual existing architecture; determine exact paths during audit |
| Tests + documentation | Add fixtures, adapter tests, integration smoke test and setup/limitations instructions |

No forced repository restructure; actual changed paths should be determined from current code.

---

## 10. Acceptance criteria & test matrix

### A. Runtime and artifact

- [ ] On supported hardware/version, capability probe reports engine available and actual capabilities; on missing/unsupported runtime it reports a clear reason without crashing.
- [ ] Export simple audited asset GLB at known frame. Valid GLB contains visible 3D geometry and intended material/texture where supported.
- [ ] A GLB snapshot at two known animation frame/time values reflects supported evaluated static geometry/transforms; no animation import implied.
- [ ] Export succeeds without invoking video-render operation; record measured duration, peak memory if practical and output size.
- [ ] Draft preview is optional and the UI reports actual settings and cannot mislabel path tracing state.
- [ ] Reject invalid GLB, non-self-contained URI, excess size, excessive nodes/accessors/images, invalid bounds and unsupported required extensions before unsafe/expensive loading.

### B. Asset library and non-destructive editorial state

- [ ] Source, engine version/commit, parameters, references and GLB are persisted under a single logical asset with an immutable revision.
- [ ] Add same asset revision as objects to two shots; individual transforms/keyframes remain independent.
- [ ] Main prop and extra object import both work through existing Camera Lab workflow.
- [ ] Change asset shape using source regeneration; new revision appears without replacing existing instances.
- [ ] Explicit replace of asset revision preserves instance ID, transforms/pivot behavior, animation timing, visibility and original shot data; revert/undo succeeds.
- [ ] Save/reopen project and scene without losing GLB, source association, revision pin or instance animation.
- [ ] Authorized cross-project reuse succeeds using existing access policy; unauthorized cross-project path/reference fails gracefully.
- [ ] Source export or import failure preserves last valid revision and existing scene; no dangling references or corrupt partial assets are published.
- [ ] Same source/params/version/frame may reuse matching cached derivative; changed source/engine/params/frame invalidates cache appropriately.

### C. Agent / safety / cost

- [ ] Reference image and brief produce inspectable source proposal in Phase 2; no claim of exact image-to-3D reconstruction.
- [ ] External/untrusted source cannot read secrets, write outside approved filesystem, escape process boundary or invoke arbitrary network/child execution according to documented enforced runtime policy; if not enforceable, restricted/audited template-only mode is used.
- [ ] Malicious path, shell metacharacter, invalid arg, unauthorized ref, malformed file and unexpected child output fail safely.
- [ ] Job timeout/cancel terminates owned job/process tree, preserves previous asset, reports reason and handles app restart or stalled jobs.
- [ ] Mock fixtures and local static-export smoke tests cause no paid generation calls. Agent-backed operations use existing cost/model guard and are distinguishable from local export.

### D. End-to-end workflow and regression

- [ ] Camera Lab can play/scrub/edit imported GLB without invoking Bloodshot on every editor change.
- [ ] Existing non-Bloodshot assets, Seed3D import, project switching, Camera Lab scenes, animatic export and timeline work unchanged with feature off.
- [ ] HyperFrames and Cinema AI flows are not regressed; no forced dependency on Bloodshot.
- [ ] Phase 3 demo: 3D reference guide in a shot, optional Bloodshot render and a motion overlay aligned to shot/master timeline; verify FPS/aspect/timing consistency.
- [ ] Native engine failure does not block normal application launch, other engine operations or project editing.
- [ ] Document verified vs mocked vs skipped tests. No claim "all tests passed" if target-Mac tests were unavailable.

## 11. Benchmark / test assets

Run with deterministic fixtures before involving actual film projects or paid API:

| Fixture | Test |
|---|---|
| Simple block or stand-in prop | Export without full render; GLB import, axes/pivot, move/rotate/scale |
| Low-poly multi-part vehicle | Materials, child meshes, texture/geometry size, asset replacement, manual animation as whole object |
| Two-frame animated transform | Compare static GLB exported at two times; prove snapshot semantics |
| Oversize / unsupported / malformed GLB | Validation, safe rejection, explanatory error |
| Cross-project scene with shared asset | Permission, materialization and revision pinning |
| Stub engine or fake job | Timeout, cancellation, error, atomic publish, cache and no external credits |

Benchmark metrics: source validation duration, GLB export wall-clock, GLB bytes/node count/texture count, memory peak where measurable, load/preview latency, UI responsiveness during job, render settings and elapsed time. Set performance budgets from measurements. Keep logs and fixtures small; do not include private project references or secrets in fixtures.

## 12. Upgrade strategy & future-proofing

Bloodshot is experimental and may evolve quickly. Its language, CLI or output schema must never become the MediaKie project format.

- Pin tested engine release/commit and adapter contract version; store exact engine identity in each source asset revision.
- Maintain stable MediaKie-side asset/scene contracts; translate to upstream-specific API/CLI within adapter.
- Implement capability probing with compatibility table for tested upstream versions; hide unsupported settings.
- New language functions/variations should require adapter/agent capability updates rather than timeline or library redesign, when exchange contracts remain compatible.
- Before upgrade, run old source + representative fixtures through new runtime, compare valid GLB geometry/metadata and renders, note behavior changes; publish new derivatives/revisions rather than silently changing old assets.
- Keep older source and GLB usable even if old engine becomes unavailable; offer side-by-side supported runtime or clear migration path where practical.
- Do not promise perfect backward compatibility: syntax/semantics changes or renderer changes may require source migration.
- No automatic overwrite of installed runtime, source revisions or existing editorial assets.

## 13. Out of scope for MVP

- Full Blender-style modeling editor, sculpting, topology editing or automatic UV work inside Camera Lab
- Guaranteed exact 2D-to-3D reconstruction of reference photographs/designs
- Generic rigging, skeletal animation import, automatic character deformation and simulation round-trip through ordinary static GLB export
- Automatic conversion GLB → original Blood procedural source
- Exact shader/lighting parity across Bloodshot, Three.js and Cinema AI
- Full bidirectional interchange of all scenes/animations, layered EXR, alpha/depth/mask export or native rendering features not yet verified
- Rewriting HyperFrames, Cinema AI modules, Asset Library, Video Editor or project schema from scratch
- Automatic upstream installation/upgrade or production deployment

## 14. Handoff instructions for the implementing Codex session

**Primary task:** Implement the experimental Bloodshot source-to-GLB asset bridge as an extension to existing MediaKie (Phase 0 then Phase 1). Respect work in progress. Do not implement all phases in a single uncontrolled change.

1. Read AGENTS instructions, inspect Git status, current branch and latest source. Confirm safe worktree boundaries and current ongoing changes. Do not reset, stash or overwrite unrelated uncommitted work without authorization.
2. Confirm the source audit against actual upstream version and local repo. Record exact runtime and repo commit. Update the file touch map and propose implementation plan based on current architecture.
3. Perform Phase 0 using known fixture, no paid generation. Report export/import feasibility and real limitations from tests.
4. If spike passes, implement Phase 1 behind experimental feature flag, using current Library, Camera Lab and existing job/UI conventions. If safe runtime isolation or target compatibility blocks execution, keep functionality disabled/restricted and report blockers rather than bypassing controls.
5. Ensure each phase is separately reviewable. Coordinate with current HyperFrames / Library sessions; avoid schema conflicts, duplication and unrelated changes.
6. Run existing relevant codebase checks (typecheck, lint, unit/integration and build where applicable) and new acceptance tests. State exactly what ran, what was mocked, what failed, and what needs target hardware.
7. Produce a short implementation report: changed files, architectural decisions, test results, known deviations, screenshots or sample artifact where appropriate, installation/version instructions, follow-up plan.
8. Do not merge/push, bump production version, deploy or replace the installed app without the user's explicit instruction or established task-specific authorization.

**Definition of Done for the initial implementation:** A user can take an allowed Bloodshot source asset, export a validated self-contained static GLB, save it as a versioned asset with its original source, import it into the existing 3D Mockup, modify scene placement and keyframes, save/reopen and reuse it without destructive changes. Feature stays isolated from existing production workflows, handles unavailable runtime and failed jobs safely, and documents actual tested platform/limitations.

---

### Design decisions requiring later confirmation

- Default 16 MiB GLB limit is preserved in MVP, pending proxy/large-asset performance testing.
- Static GLB plus canonical procedural source is the initial interchange model; full scene and animation round-trip is deferred.
- Runtime runs as local controlled experiment; exact executable packaging, isolation mechanism, UI placement, data-schema additions and licensing approach need Phase 0 verification.
- Initial focus: props, vehicles, environments and rough stand-ins, not rigged production characters.
- A local render is only one optional output. The regular Camera Lab interactive viewport remains the primary previs editor.

**Initial verification status (31 ธันวาคม 2026):** Source-level feasibility confirmed for static GLB export and Camera Lab GLB import. สถานะล่าสุดหลังจากทดลอง runtime และเชื่อมต่อ Production Agent อยู่ในหัวข้อ 15.

## 15. Implementation status — Production Agent → Bloodshot Previs (2 มกราคม 2027)

> ส่วนนี้บันทึกผลช่วงแรกของ Island Run / Coast ก่อนเริ่ม B1–B3 ดูผลล่าสุดของฉากปรับค่าได้ การคอมไพล์ช็อต และการย้าย GLB ใน [บันทึกการพัฒนา](MediaKie_HyperFrames_Bloodshot_Production_Engine_Handoff_v0.1.md) และ [คู่มือใช้งานบน Mac](MediaKie_Production_Engines_Runbook.md)

**ขอบเขตที่เชื่อมต่อแล้ว:** จาก Production Agent Tool Registry สู่การตรวจทานข้อเสนอ 3D แบบจำกัด (fixed Island Run / Coast preset) → ปุ่ม Render Previs ที่ผู้ใช้ต้องกดเอง → ตรวจ MP4 → preview → ผู้ใช้กด Save to Library แยกต่างหาก ผ่าน API import สื่อเดิมของ MediaKie ที่ตรวจ revision ไม่มีการให้ Agent เข้าถึง filesystem, terminal, โปรแกรมคอมไพเลอร์ หรือ API เรนเดอร์โดยตรง ไม่ใช่ runtime ทั่วไปที่สามารถรับ prompt เพื่อสร้างโมเดลใหม่ได้ทันที

| ส่วน | Implementation |
|---|---|
| Tool proposal | `src/models/productionBloodshot.ts` ตรวจชนิด 3d, โปรเจกต์, Library revision และชื่อพรีเซ็ตที่อนุญาต (canonical: `Bloodshot Coast`); ไม่มี shotId, modelId, duration หรือ references |
| User review | `src/components/bloodshot/ProductionBloodshotDialog.tsx` แสดงข้อจำกัดก่อนเรนเดอร์, ยกเลิก, ตรวจวิดีโอ, บันทึกโดยผู้ใช้เท่านั้น |
| Controlled adapter | `providers/production-bloodshot.ts` ตรวจ local desktop, loopback/session guard, header ของ Workshop, exact payload, private agent job receipt และ revision ก่อนและหลัง render |
| Renderer | Bloodshot 0.1.2/M1 Metal preset ที่คอมไพล์แล้ว, fixed 960×540, 24 fps, 96 เฟรม (4 วินาที), 2 SPP, FFmpeg H.264/yuv420p, silent; จำกัดเวลารอบ 180 วินาที และ MP4 32 MiB |
| Isolation | ตรวจ SHA-256 ของ binary ก่อนคัดลอกเข้า private scratch, คำสั่ง CLI คงที่, ไม่รับโค้ดหรือ path จาก Agent, env แบบจำกัด ไม่ส่ง credentials ของแอป, ยกเลิก process group ที่เป็นของงานนี้, ล้าง scratch ก่อนจบ; ไม่มี native sandbox สำหรับโค้ด Blood ที่ไม่ได้ตรวจสอบ |
| Persistence | MP4 ที่ render เสร็จเป็น Blob สำหรับ preview เท่านั้น ไม่เขียน Library จนกด Save to Library; ใช้ import เดิม, asset ใหม่ + metadata และ digest, revision guard ป้องกัน stale save |
| Readiness | เปิด capability 3d แบบ review-only เฉพาะ desktop Apple Silicon ที่มี executable ตรง hash และ FFmpeg/ffprobe; ไม่พร้อมให้ปิด capability และไม่ fallback ไปใช้ engine อื่น |

**Runtime pin:** Bloodshot v0.1.2 commit `51d990d40acee1a1f05b49c5e3b9806cad23548a`, Blood v0.0.23, executable `target/coast` SHA-256 `af3ef66789325620e4f1739ad49478c517a2901538c0d94ab25a414a2d448076`. นี่คือ binary ที่คอมไพล์จากช็อต Island Run r1 เสร็จแล้ว ไม่ใช่ Bloodshot executable ที่รัน scene ใด ๆ ก็ได้ การอัปเดตต้องตรวจ source, คอมไพล์, tests และเปลี่ยน adapter pin ด้วยการ review โดย developer เท่านั้น

- Development checkout: จากราก repo ระบบพบ `build/Bloodshot-Pilot/runtime/bloodshot-0.1.2/target/coast` ถ้ามี binary ที่ตรง pin อยู่แล้ว
- Installed app: จัดเตรียม runtime ที่ผ่านการตรวจไว้ที่ `<dataDir>/bloodshot-runtime/bloodshot-0.1.2/target/coast` หรือกำหนด absolute path ผ่าน `MEDIAKIE_BLOODSHOT_RUNTIME` ที่ process ของ local server (trusted provision เท่านั้น) ตัว adapter ไม่ติดตั้ง/อัปเกรด runtime เอง และ source build ไม่ได้แทนที่แอปใน Applications
- Apple Silicon/macOS + FFmpeg และ ffprobe ที่ติดตั้งใน PATH ของระบบ: ถ้าไม่มี หรือ hash ต่าง จะไม่อนุญาตให้ render

### ผลทดสอบ

วันที่ 2 มกราคม 2027 บน MacBook Air M1 ที่มี runtime ของการทดลองเดิม:

```sh
node --import tsx scripts/check-production-bloodshot.ts
node --import tsx scripts/check-production-bloodshot.ts --render
node --experimental-websocket scripts/check-workshop-ui.mjs --agent-window --production-bloodshot-only
```

- ทดสอบ HTTP route และ Production Library service จริงในโปรเจกต์ชั่วคราวที่แยกออกจากข้อมูลผู้ใช้ ใช้ตัวตรวจ job receipt จำลองใน fixture เพื่อทดสอบเงื่อนไข receipt ตรง/ไม่ตรง ไม่เรียก LLM หรือ Kie API
- ผล render จริงด้วย pinned Metal executable: MP4 1,534,477 bytes, 960×540, H.264/yuv420p, 24 fps, 96 เฟรม, 4 วินาที, ไม่มีเสียง; ตรวจด้วย ffprobe ตรง profile; รอบแรก render + import รวม 27.2 วินาที (ไม่ใช่ benchmark ของเครื่องอื่น)
- Render ไม่สร้าง asset ก่อนอนุมัติ; import ผ่าน Library service จริงได้ asset video, metadata, digest ตรงกับเนื้อหา, revision เพิ่มจาก 0 เป็น 1; การส่ง render/save ที่ยังอ้าง revision 0 ถูกปฏิเสธ (409)
- ปฏิเสธ proposal ไม่ตรง preset, references, extra path, fake receipt/job, missing confirmation, browser-access และ binary ที่ไม่ตรง pin; concurrent job ถูกปฏิเสธและ cancel ทิ้งงานชั่วคราวได้
- **Browser end-to-end test ผ่านจริง** ใน Chromium โปรไฟล์/เซิร์ฟเวอร์ desktop ชั่วคราว: Production Agent (Device/local) → actual reviewed job receipt → Render Previs → decode MP4 960×540, 4 วินาที → Save to Library แยกต่างหาก → media bytes โหลดกลับได้และ timeline เดิมไม่เปลี่ยน; 34.72 วินาทีทั้งรอบทดสอบ ไม่มี paid API/LLM และไม่มีการเขียนโปรเจกต์จริง
- ไม่ทดสอบ 1080p final, การสร้าง arbitrary 3D/GLB จาก prompt และการติดตั้งใน Applications รอบนี้ ไม่ใช้ข้อมูลโปรเจกต์หนังจริงและไม่ใช้เครดิตภายนอก

### ขั้นต่อไปและข้อจำกัดที่ต้องคงไว้

การทดลองแยกก่อนหน้านี้ใน [experiments/bloodshot](../../experiments/bloodshot/README.md) ทดสอบ GLB static ของเครื่องบินสองลำ, Camera Lab import/edit/reopen และ render Previs/Final จาก Bloodshot จริงแล้ว แต่เป็นชุดเครื่องมือและไฟล์ตัวอย่างที่ยัง **ไม่เชื่อมกับ scene editor แบบสดผ่าน Production Agent**. Dialog ปัจจุบันจงใจไม่แสดงตัวเลือกกล้องหรือ asset ที่ renderer นี้แก้ไม่ได้: การแก้ JSON/Camera Lab ต้องไม่อ้างว่าเปลี่ยนผล MP4 ของ binary เดิม

Phase ถัดไปของสเปกนี้ยังต้องออกแบบ typed scene+asset contracts, validation และ adapter compiler สำหรับพารามิเตอร์ที่อนุญาต, แยกการร่าง/อนุมัติ/สร้าง GLB และ versioned editable source, รวม revision กับ Camera Lab/Timeline, กำหนดขอบเขตงาน/หน่วยความจำ/เวลาและ isolation สำหรับ native code, ทดสอบบน Mac Studio และ target platform ที่กำหนด ก่อนเปิด custom scene, reference-to-3D หรือ final render ให้ Agent. ไม่ควรให้ Agent สร้าง/เรียก shell หรือ arbitrary Blood source ตรงแม้ใน phase ต่อไป.



## Production engine handoff — 2 January 2027

The reviewed runabout and reading room, Camera Lab compiler, static GLB interchange and Engine Manager have passed local tests on the M1 Air. Keep the M1 Max hardware check open. Free-form native source, rigged interchange and autonomous paid generation remain outside this implementation.

- [HyperFrames & Bloodshot Production Engine Handoff v0.1](MediaKie_HyperFrames_Bloodshot_Production_Engine_Handoff_v0.1.md)
