# Kai Media Studio (MediaKie) — Next-Stage Production Studio PRD & Roadmap

- **จัดทำเมื่อ:** 2026-12-24
- **ฐานโค้ดอ้างอิง:** `v2.31.0`
- **เอกสารที่เกี่ยวข้อง:**
  - [เสียงตามช่วง Timeline และ Astra](SHOOTING_BUNDLE_SPEC.md#sound-studio) — ขอบเขตเสียงตาม In/Out และการเชื่อม Astra, Codex และ MediaKie CLI
  - [SHOOTING_PLAN.md](SHOOTING_PLAN.md) — แผน Shooting Mode และ Reference Tracks
  - [SHARED_LIBRARY_ARCHITECTURE.md](SHARED_LIBRARY_ARCHITECTURE.md) — ขอบเขต Shared Library และข้อตกลง PromptPrim Interop
  - [PRODUCTION_WORKFLOW_HANDOFF.md](PRODUCTION_WORKFLOW_HANDOFF.md) — สถานะ Production Workflow เดิม
  - [AGENTS.md](../AGENTS.md) — กฎ UI Controls ของโปรเจกต์ (ห้ามใช้ checkbox สี่เหลี่ยมเล็ก ใช้ `ToggleSwitch` / `SelectionToggle`)

---

## 1. วิสัยทัศน์และสถาปัตยกรรมระดับสตูดิโอ (AI Production Studio)

เป้าหมายระยะยาวคือการสร้าง **ระบบ AI Production แบบแยกแผนก** ที่ทำงานได้ทั้งแบบ **Standalone บนเครื่องเดียว** และขยายไปเชื่อมต่อหลายเครื่องผ่าน **Local Network / Shared Server** (ต่อยอดจากระบบ LAN Pairing และ Revision Lock ที่ MediaKie มีอยู่แล้ว):

```text
┌─────────────────────────────────────────────┐       Typed Bridge / LAN Server       ┌──────────────────────────────────────────────────────┐
│           PromptPrim (Story Dept)           │ ◄───────────────────────────────────► │              MediaKie (Visual & Post Dept)             │
│  • World Bible (สถานที่, ยุค, กฎของโลก)      │   • externalRef (Single Source ID)    │  • Cast Studio (Character Sheets, Auto-Slice, @handle) │
│  • Character Lore / Chat / Wardrobe         │   • Script Handoff JSON               │  • Cinema Directing & Angles Explorer                  │
│  • Story / Composer → Structured Script     │   • Visual Sheet / Preview Sync-back  │  • Studio Story Room → Shooting Timeline Reference     │
└─────────────────────────────────────────────┘                                       │  • VFX Mode (Hybrid Live-Action + AI Department)     │
                                                                                      │  • Pro-NLE Editing (Metal GPU 60fps, 16A, 4K Export) │
                                                                                      └──────────────────────────────────────────────────────┘
```

### หลักการสำคัญ (Non-Negotiables)
1. **MediaKie Standalone First:** ทุก Milestone ต้องใช้งานได้สมบูรณ์ 100% ภายใน MediaKie โดยไม่ต้องรอ PromptPrim เสร็จ แต่ต้องเปิด **Schema Hooks (`externalRef`) และ Typed API Endpoints** ไว้ตั้งแต่ต้นเพื่อเสียบเชื่อมต่อได้ทันทีโดยไม่ต้องรื้อข้อมูลเดิม
2. **Single Source of Truth:** ตามข้อตกลงใน [SHARED_LIBRARY_ARCHITECTURE.md](SHARED_LIBRARY_ARCHITECTURE.md) ห้ามสร้างแหล่งข้อมูลซ้ำซ้อน 2 ฝั่งสำหรับตัวตนเดียวกัน ให้เชื่อมด้วย `externalRef` และ Revision Checks (`409 Conflict`)
3. **Zero Silent Paid Generation & 1-Undo:** ทุกคำสั่งจาก AI Agent หรือ Batch Workflow ต้องแสดง **Preview Diff + Cost Estimate** ก่อนยืนยัน และรองรับ **1-Undo Atomic Apply**
4. **Backward Compatibility & Portability:** ข้อมูลใหม่ทั้งหมดต้องไม่ทำให้โปรเจกต์เก่า (`production.json`) พัง และต้องเดินทางไปกับ `.kaiproject.zip` ได้ครบ
5. **UI Standard:** ใช้ `ToggleSwitch` (พร้อมป้าย ON/OFF) และ `SelectionToggle` ตาม [AGENTS.md](../AGENTS.md) ห้ามเพิ่ม checkbox สี่เหลี่ยมเล็ก

---

## 2. สรุปจุดยืนเทียบกับคู่แข่ง (Higgsfield Cinema Studio 2.0–4.0)

### จุดแข็งที่ MediaKie เหนือกว่าอยู่แล้ว (ต้องรักษาและต่อยอด)
- **Timeline Reference Tracks (`ShootingTracks`) + Pure Resolver:** รู้บริบทตัวละคร/ฉาก/เลนส์ตามเวลาจริง พร้อมแจ้งเตือน `SUBJECT_CHANGE / LOCATION_CHANGE / LENS_CHANGE` (Higgsfield ไม่มี — ต้องแนบ Reference ใหม่ทีละช็อต)
- **Standalone Pro-NLE Engine:** Metal GPU 60fps, `J/K/L`, `Q/W` Ripple Trim, `I/O` Loop, 16 Audio Tracks, Fit-to-Gap, Hybrid/Animatic Mode, `.cube` 3D LUT, Adjustment Layers, Topaz 2K/4K Wipe Compare
- **Multi-Provider & Refusal Guard:** เลือกโมเดลข้ามค่ายได้อิสระ (Kie / Higgsfield / Local Ollama Gemma) แสดงราคาชัดเจนก่อนยิง และไม่ติดปัญหา Censorship บล็อกมั่วหรือ Credit Burn แบบระบบปิด

### จุดเด่นของ Higgsfield Cinema Studio ที่คัดมาปรับใช้ให้เหนือกว่า
1. **Cast / Character Turnaround Sheet** → ทำดีกว่าด้วย **1-Gen 4K Grid + Local Auto-Slice** (ประหยัดเครดิต 4–6 เท่า) + **Cross-Project Cast Pack** + **Model-Agnostic**
2. **Camera Body, Genre, Era, Emotion Wheel, 30+ Camera Moves, 21:9** → อัปเกรด `CinemaPresetPicker` ที่มีอยู่แล้ว
3. **Angles 2.0 / Shots / Hero Frame Grid** → ทำ **Angles Explorer** ที่ดึงเฟรมจาก Cast, Library หรือ Timeline `Capture Frame` ได้ทันที
4. **Popcorn (Script-to-Storyboard)** → ทำดีกว่าด้วย **Studio Story Agent → Shooting Timeline Reference Tracks** + **Animatic Pre-Vis**
5. **Relight / Mixed Media / Hybrid VFX** → แยกเป็น **VFX Mode (แผนก VFX)** ที่ Round-Trip กับ Editing Timeline แบบ Non-Destructive

---

## 3. แผนพัฒนา 4 Milestones (PRD & Data Contracts)

---

### Milestone 1 — Cast Studio, Versioned Reference Sheets, Auto-Slice & `@handle`

**เป้าหมาย:** สร้างระบบ Asset ตัวละคร/สถานที่/พร็อพที่ปั้นจากภาพเดียวได้ นำกลับมาใช้ซ้ำได้ทั้งในโปรเจกต์และข้ามโปรเจกต์ เรียกใช้ด้วย `@handle` ได้แม่นยำ และพร้อมรับการผูก ID จาก PromptPrim ในอนาคต

#### 1.1 Schema Upgrade (`src/models/assets.ts`)
ขยาย `ReferenceSheet` แบบ Backward-Compatible (ฟิลด์ใหม่เป็น Optional ทั้งหมด):

```ts
export type ReferenceViewLabel =
  | 'hero'
  | 'front'
  | 'three-quarter'
  | 'side-left'
  | 'side-right'
  | 'back'
  | 'closeup'
  | 'expression'
  | 'wardrobe'
  | 'establishing'
  | 'detail'
  | 'other';

export interface ExternalEntityRef {
  source: 'promptprim' | string;
  entityType: 'character' | 'world' | 'location' | 'object' | 'style' | 'scene' | 'script';
  entityId: string;
  revision?: string;
  syncedAt?: string;
}

export interface ReferenceSheetSlot {
  assetId: string;
  viewLabel: ReferenceViewLabel;
  wardrobe?: string;      // เช่น 'casual', 'raincoat', 'armor'
  caption?: string;
  primary?: boolean;      // ภาพหลักสำหรับแสดงหน้าปก Cast และเลือกส่งก่อนเมื่อ model slot จำกัด
}

export interface ReferenceSheet {
  id: string;
  name: string;
  kind: SheetKind;        // 'character' | 'location' | 'object' | 'style'
  notes: string;
  assetIds: string[];     // คงไว้เพื่อ backward-compatibility
  // --- ใหม่ใน Milestone 1 ---
  handle?: string;        // normalized slug เช่น 'anna', 'cafe_night' (แสดงเป็น @anna)
  slots?: ReferenceSheetSlot[];
  version?: number;
  updatedAt?: string;
  externalRef?: ExternalEntityRef; // ช่องเชื่อม PromptPrim (Single Source of Truth)
}
```

#### 1.2 ฟีเจอร์หลักใน Milestone 1
1. **1-Photo → 4K Turnaround Grid → Local Auto-Slice:**
   - ผู้ใช้เลือกภาพต้นแบบ 1 ภาพ (หรือสร้างจาก Prompt) ใน `Studio → References` (Cast Studio)
   - เลือก Template:
     - `2×2 Character Turnaround` (*Front, 3/4, Side Profile, Back*)
     - `3×2 Full Cast + Expressions` (*Front, 3/4, Side, Back, Happy/Neutral CU, Intense/Sad CU*)
     - `2×2 Wardrobe / State Sheet` (คงหน้าเดิม เปลี่ยนชุด/สภาพตามที่ระบุ)
     - `2×2 Location Angles` (*Wide Establishing, Reverse Angle, Detail, Night/Mood Variant*)
   - ระบบสร้าง Prompt มาตรฐานส่งเข้าโมเดลภาพความละเอียดสูง (เช่น `nano-banana-2.1` 2K/4K หรือ `seedream/5-flash-image-to-image`) — **เสียเครดิตแค่ 1 ภาพ**
   - เมื่อได้ภาพ Grid กลับมา มีตัวเลือก **Auto-Slice into Sheet** (รันฝั่ง Local ด้วย FFmpeg/Canvas, 0 เครดิต) พร้อม **Preview Grid Cutlines** ที่ปรับ Margin/Crop ได้เล็กน้อยก่อนยืนยัน → บันทึกเป็น Asset ย่อยพร้อม `viewLabel` เข้า `ReferenceSheet` อัตโนมัติ (เก็บภาพ Grid ต้นฉบับไว้ด้วย)
2. **Cross-Project Cast Pack (Shared Library):**
   - ขยาย `data/shared-library/` ให้เก็บ **Shared Reference Sheets** (`sheets.json`) อ้างอิง `globalAssetId` ของแต่ละ Slot
   - กด **Publish to Shared Cast** / **Import Cast Pack** ข้ามโปรเจกต์ได้ใน 1 คลิก โดยพก `@handle`, `slots`, `notes`, และ `externalRef` ไปด้วย
3. **Smart `@handle` Autocomplete & Deterministic Mapping:**
   - ใน `ShootingDirectorPanel` (ช่อง Direction) และ `Studio → Board` (ช่อง Action): พิมพ์ `@` → เด้ง Autocomplete รายชื่อ `@handle` จาก Active Shooting Tracks และ Project Reference Sheets
   - ใน `shootingCompiler.ts`: แปลง `@anna` → `@Image1` หรือ `Image1` (ตาม `capability.tagPrefix` และตำแหน่งจริงใน `mediaManifest`) แบบ Deterministic 100% — ถ้าเปลี่ยนโมเดลหรือสลับลำดับแทร็ก Prompt จะไม่เพี้ยน และแจ้งเตือนชัดเจนถ้าอ้างถึง `@handle` ที่ไม่ได้อยู่บน Active Track

#### 1.3 เกณฑ์ตรวจรับ (Acceptance Criteria — Milestone 1)
- [ ] โปรเจกต์เก่าที่ไม่มี `handle/slots/externalRef` โหลดและเซฟได้โดยไม่เสียข้อมูล
- [ ] Auto-Slice จากภาพ Grid mock 2×2 และ 3×2 สร้าง Asset ย่อยครบทุกช่องพร้อม `viewLabel` ถูกต้องและผ่าน Deletion Guard
- [ ] Export/Import `.kaiproject.zip` เก็บ `slots`, `handle`, `externalRef` ครบถ้วน
- [ ] Publish Cast Pack ไป Shared Library แล้ว Import เข้าอีกโปรเจกต์ได้โดยไม่คัดลอกไฟล์ซ้ำ (hard link)
- [ ] พิมพ์ `@anna` ใน Direction แล้ว `compileShootingPlan` แปลงเป็น slot tag ตรงกับทั้ง Seedance (`@Image1`), HappyWan (`Image1`), และเตือนเมื่อ `@handle` ไม่อยู่ในช่วงเวลาที่เลือก
- [ ] เพิ่มสคริปต์ตรวจ `npm run check:cast` (mock 100%, 0 เครดิต)

---

### Milestone 2 — Cinema Directing v2, `21:9` Widescreen & Angles Explorer

**เป้าหมาย:** ยกระดับเครื่องมือกำกับภาพให้เทียบเท่าและเหนือกว่า Higgsfield Cinema Studio 4.0 ทั้งด้าน Optics/Acting และความเร็วในการแตกมุมกล้องจาก Hero Frame

#### 2.1 อัปเกรด `CinemaPresetPicker` (`src/models/cinemaPresets.ts`, `src/components/CinemaPresetPicker.tsx`)
เพิ่มหมวดและตัวเลือก (ยังคงความ Deterministic 0-LLM ใน `formatCinemaTechnicalPrompt`):
- **Camera Body / Film Stock (ใหม่):** Digital Cinema (ARRI/RED), 35mm Film, 16mm Indie Film, 8mm Vintage Home, DV/VHS Camcorder, IMAX 65mm
- **Camera Moves (ขยายจาก 8 → ~24 ท่า, จัดหมวดย่อย):**
  - *Classic:* Static, Dolly In, Dolly Out, Pan Left/Right, Tilt Up/Down, Pedestal
  - *Tracking:* Lateral Track, Steadicam Follow, Lead Tracking, Orbit/Arc
  - *Dynamic/Action:* Handheld, Crash Zoom, Whip Pan, Dolly Zoom (Vertigo), FPV Drone, Snorricam, Push-Through
  - *Aerial/Angle:* Crane Up, Crane Down, Overhead / Bird's-Eye, Low-Angle Hero, High-Angle Vulnerable, Dutch Tilt
  - *Focus:* Rack Focus (Foreground → Background)
- **Genre & Era (ใหม่):**
  - *Genre:* Drama, Action, Sci-Fi, Horror, Noir, Thriller, Comedy, Documentary, Fantasy
  - *Era:* 1960s, 1970s, 1980s, 1990s, 2000s, Modern
- **Emotion / Performance Wheel (ใหม่):** 8 อารมณ์ (*Calm, Joy, Anger, Fear, Sadness, Tension, Determination, Wonder*) + ระดับ Intensity (*Subtle / Moderate / Intense*)
- **Pacing / Tempo (ใหม่):** Single-Shot Continuous, Calm Contemplative, Dynamic Cut-Ready, Slow-Mo 120fps Hero Beat, Speed Ramp Action

#### 2.2 รองรับ `21:9` Cinema Widescreen
- เพิ่ม `'21:9'` ใน `ProductionSequence['ratio']` (`src/models/assets.ts`), `SequenceEditor`, Metal GPU Compositor (`monitor.rs` / `compositor.m`), และ FFmpeg Export (`production-export.ts`) พร้อมความละเอียดมาตรฐาน (เช่น `1680×720`, `2520×1080`, `3360×1440`, `5040×2160` หรือ 2.39:1 DCI-safe)

#### 2.3 Hero Frame "Angles Explorer"
- เรียกใช้งานได้จาก 3 จุด: **Library / Cast Sheet**, **Scene Bin**, และปุ่ม **`Capture Frame`** บน Timeline Monitor
- UI ควบคุมมุมกล้องแบบจับต้องได้:
  - **Orbit / Yaw** (`-90°` ซ้าย → `0°` ตรง → `+90°` ขวา, `180°` ด้านหลัง)
  - **Pitch / Elevation** (Worm's-eye / Low / Eye-level / High / Overhead)
  - **Shot Size** (ECU / CU / MCU / MS / WS / EWS)
  - หรือเลือก **1-Click Coverage Grid** (เช่น *Dialogue Pack: Wide + OTS Left + OTS Right + CU* → เจน 1 ภาพ 2×2 แล้ว Auto-Slice แบบ Milestone 1!)
- ผลลัพธ์กด **Drop to Scene Bin / Shooting Track / First Frame** ได้ทันที

#### 2.4 เกณฑ์ตรวจรับ (Acceptance Criteria — Milestone 2)
- [ ] `formatCinemaTechnicalPrompt` แปลงค่าใหม่ทั้งหมดเป็นภาษาภาพยนตร์ที่กระชับและผ่าน `LENS_CHANGE` / `directorState` persistence
- [ ] Sequence `21:9` พรีวิวบน Metal GPU / Web และ Export MP4/ProRes ได้สัดส่วนถูกต้องไม่ยืด/ไม่ตัดผิด
- [ ] Angles Explorer สร้าง Prompt และ Payload ถูกต้อง (mock) และนำภาพผลลัพธ์ลง Scene Bin / Shooting Track ได้ใน 1 คลิก

---

### Milestone 3 — Studio Story Agent Chat → Shooting Timeline & PromptPrim Bridge

**เป้าหมาย:** สร้างห้องคุยเรื่องราว/สคริปต์ใน `Studio` ที่แตกบทเป็น **Scenes + Shooting Reference Tracks** ได้อัตโนมัติ และเปิด **Typed Script Handoff API** ไว้รับสคริปต์จาก **PromptPrim** ข้ามเครื่องได้ทันทีในอนาคต

#### 3.1 Story Director Chat (ใน `Studio`)
- แผงแชทข้างใน `Studio` (ใช้ Multi-Engine LLM เดิม: `Kie · DeepSeek`, `Kie · Gemini Flash`, `Local Ollama / Gemma` + Refusal Guard)
- Context ที่ส่งให้ Agent อัตโนมัติ (Read-only summary): `brief`, `look`, รายชื่อ `Cast / Location / Object / Style` พร้อม `@handle`, และโครงสร้าง `Scenes / Shots` ปัจจุบัน
- คุยพัฒนาเรื่อง, ปรับจังหวะ, แบ่งฉาก, เขียน Dialogue และ Camera Direction จนพอใจ

#### 3.2 Typed Script Handoff Schema (ใช้ร่วมกันทั้ง Story Agent และ PromptPrim)
```ts
export interface ScriptHandoffPayload {
  schemaVersion: 1;
  source: 'story-agent' | 'promptprim' | 'manual-import';
  externalRef?: ExternalEntityRef;
  projectLook?: { genre?: string; era?: string; lookNotes?: string; ratio?: '16:9' | '9:16' | '1:1' | '21:9' };
  castBindings?: Array<{
    handle: string;
    name: string;
    kind: SheetKind;
    notes?: string;
    externalRef?: ExternalEntityRef;
  }>;
  scenes: Array<{
    externalSceneId?: string;
    title: string;
    notes?: string;
    locationHandle?: string;
    beats: Array<{
      id: string;
      durationSec: number;
      castHandles: string[];
      propHandles?: string[];
      direction: string;
      dialogue?: { speakerHandle?: string; line: string; emotion?: string };
      cinema?: Record<string, string | number>; // map ตรงเข้า CinemaSettings
    }>;
  }>;
}
```

#### 3.3 Script → Shooting Timeline Compiler (Preview Diff + 1-Undo)
- แปลง `ScriptHandoffPayload` เป็น **Plan Diff** ที่ผู้ใช้ตรวจก่อนกด Apply:
  - จับคู่ `handle` / `externalRef` กับ `ReferenceSheet` ที่มีในโปรเจกต์หรือ Shared Library อัตโนมัติ
  - แสดงรายการ **Missing Visuals** (ตัวละคร/ฉากที่ยังไม่มีภาพ) พร้อมปุ่มลัดไปสร้างใน Cast Studio
  - วาง **Reference Tracks (`Cast`, `Location`, `Camera`, `Direction`)** ลงบน Sequence ของแต่ละ Scene ตาม `durationSec` จริง
  - **Non-Destructive:** ห้ามลบ/ทับคลิป V1 ที่ถ่ายแล้ว หรือ Approved Takes และไม่สร้างแทร็กซ้ำเมื่อ re-import ฉากเดิม
- **Pre-Vis Animatic Workflow:** หลัง Apply แล้ว ผู้ใช้สามารถสั่ง **Batch Generate Hero Frames (ภาพนิ่ง)** และ/หรือ **Generate Guide Dialogue Audio** (ElevenLabs / Seed Audio 1.5) ลง Track ไกด์ เพื่อเปิด **Animatic Mode** ฟัง/ดูจังหวะทั้งเรื่องก่อนเสียเครดิตเจนวิดีโอจริง
- **Bridge API Endpoints (เตรียมไว้ให้ PromptPrim เชื่อมผ่าน LAN/Server):**
  - `POST /api/projects/:id/script-import` (รับ `ScriptHandoffPayload` → คืน Plan Diff หรือ Apply เมื่อส่ง `confirmRevision`)
  - `GET /api/shared-library/sheets` & `POST /api/shared-library/sheets/sync` (ให้ PromptPrim ดึงรายการ Cast Sheet / ส่ง `externalRef` metadata มาผูกได้)

#### 3.4 เกณฑ์ตรวจรับ (Acceptance Criteria — Milestone 3)
- [ ] สั่ง Story Agent (mock LLM) แตกเรื่อง 2 ฉาก 6 บีต → แสดง Preview Diff + Missing Visuals → Apply เป็น 1 Undo ได้
- [ ] Re-import บทที่แก้เฉพาะฉาก 2 ไม่ทับคลิปที่อนุมัติแล้วในฉาก 1 และไม่สร้าง Track ซ้ำ
- [ ] `POST /api/projects/:id/script-import` ตรวจ Schema, Revision Conflict (`409`), และไม่ยิง Paid Job อัตโนมัติ

---

### Milestone 4 — Dedicated VFX Mode (Hybrid Live-Action + AI Department)

**เป้าหมาย:** แยกพื้นที่ทำงาน **VFX Mode** ออกมาเป็นแผนกเฉพาะสำหรับงาน **Hybrid (Footage ถ่ายคนจริง + AI Special Effects)** เพื่อไม่ให้หน้า Editing รก แต่ยังคงเชื่อมกลับไปที่ Timeline ตัดต่อแบบ **Non-Destructive Round-Trip**

> **หมายเหตุเรื่องลำดับ:** ข้อ **4A (FFmpeg Auto-Slice Reference Video)** เป็นตัวปลดล็อกพื้นฐานที่เล็กและแยกทำได้อิสระ — สามารถดึงมาทำก่อน Milestone 4 ได้ทันทีที่ผู้ใช้พร้อมเริ่มทดลองเอา Footage ถ่ายจริงเข้า Reference Video (`@Video1`) ใน Shooting Mode

#### 4.1 โครงสร้างการทำงานของ VFX Mode (Round-Trip กับ Editing)
```text
Video Editor (Editing Mode)
  └─ คลิกขวา/กดปุ่ม "Open in VFX Mode" บนคลิป Footage จริง (V1 หรือ Overlay)
        │
        ▼
┌──────────────────────────────────────────────────────────┐
│                  VFX Mode (Shot Workspace)               │
│  • Source Plate (ต้นฉบับถูกล็อก Read-Only ห้ามแก้ทับ)      │
│  • VFX Stack / Passes:                                   │
│      1. Plate Prep (Trim, Stabilize/Crop, Color Space)   │
│      2. Mask / Segment Pass (Subject / Background / Area)│
│      3. AI VFX Pass (@Video1 Ref / Relight / Stylize /   │
│         Bridge / Inpaint)                                │
│      4. Composite Pass (Blend Mode, Keying, Color Match) │
│      5. Audio SFX Pass (Seed Audio 1.5 Video-to-Audio)   │
│  • Split-Screen / Wipe Compare (Original Plate vs VFX)   │
│  • Versioned VFX Takes (v1, v2, v3...)                   │
└──────────────────────────────────────────────────────────┘
        │  กด "Approve & Link to Timeline" (Non-Destructive)
        ▼
Video Editor (Editing Mode)
  └─ คลิปบน Timeline อัปเดตเป็น VFX Version พร้อมป้าย `VFX v2`
     (คง Trim, Speed, Keyframes, Audio, Transitions เดิม และ Rollback กลับเป็น Plate ต้นฉบับได้ทุกเมื่อ)
```

#### 4.2 ฟีเจอร์ย่อยใน Milestone 4 (แบ่งเป็น 4 ก้อน)

- **4A — FFmpeg Auto-Slice Reference Video (`sourceIn..sourceOut`) [ดึงมาทำก่อนได้]:**
  - ก่อนอัปโหลด `reference_video_urls` จาก Shooting Mode หรือ VFX Mode: ถ้าคลิปต้นฉบับยาวกว่าช่วง `[sourceIn, sourceOut]` ให้ Server ใช้ FFmpeg ตัดเฉพาะช่วงที่ใช้งานลง Cache ชั่วคราวก่อนอัปโหลด
  - ป้องกัน Error เกิน Limit ความยาวของโมเดล (เช่น Seedance 2.6 ≤ 15s) และลดต้นทุน `creditsPerInputVideoSec` ได้มหาศาล
- **4B — VFX Shot Container & Editing Round-Trip (`vfxShots` ใน `production.json`):**
  - เก็บข้อมูล `VfxShotDocument` (อ้างอิง `sourceAssetId`, `sourceIn/Out`, รายการ `passes`, `takes`, `approvedTakeId`) คล้ายแนวคิด `ClipUpscaleInfo` ที่มีอยู่แล้ว
  - กด **Open in VFX Mode** จากคลิปบน Timeline → ทำ VFX → กด **Approve & Replace** → แทนที่ภาพบน Timeline แบบ Non-Destructive พร้อมป้าย `VFX` และปุ่ม **Revert to Plate**
- **4C — Hybrid Plate-to-AI Toolset (ใช้โมเดลใน Registry ของเรา):**
  - **Plate-to-VFX (`@Video1` Reference):** ส่ง Plate ที่ Auto-Slice แล้ว + ภาพเอฟเฟกต์/Cast/ฉาก เข้า Seedance 2.6, HappyWan Prime, Wan 3.0, PixVerse V7, หรือ Muse 2.0 พร้อม Wipe Compare เทียบกับ Plate ต้นฉบับเฟรมต่อเฟรม
  - **AI Relight Widget:** หน้าปัด 2D/3D ลากทิศทาง Key/Rim Light + อุณหภูมิสี (3200K–7500K) เพื่อเกลี่ยแสงบน Plate/Hero Frame ก่อนทำ VFX
  - **Object / Subject Segmentation:** เชื่อม `nano-banana-3-segment` และ `omnihuman-1-5/subject-detection` สำหรับแยกตัวละคร/วัตถุออกจากฉากหลัง
  - **VFX Foley / SFX Pass:** ส่งช็อตที่เสร็จแล้วเข้า `bytedance/seed-audio-1-5-video-to-audio` สร้างแทร็กเสียงเอฟเฟกต์ (ระเบิด, พลังงาน, ฝน, ลม) ผูกกลับไปพร้อมช็อต
- **4D — Native Compositing Upgrades (Metal GPU + FFmpeg Export):**
  - เพิ่ม **Blend Modes** (`normal`, `screen`, `add`, `multiply`, `overlay`) บน `SequenceOverlay` ทั้งใน Metal GPU Compositor (`compositor.m`), Web Preview และ FFmpeg Export (`blend` filter) เพื่อซ้อนคลิปไฟ/ควัน/แฟลร์พื้นดำได้ทันที
  - เพิ่ม **Chroma Key (Green/Blue Screen)** พร้อม Spill Suppression และ Softness บน Overlay
  - เพิ่ม **Auto Color Match** (วิเคราะห์ Histogram/Mean-Std จาก Plate จริง → สร้างค่า `ClipColor` เบื้องต้นเกลี่ยให้คลิป AI กลืนกับกล้องจริง)

#### 4.3 เกณฑ์ตรวจรับ (Acceptance Criteria — Milestone 4)
- [ ] Auto-Slice ตัดคลิป Reference Video 60s เหลือเฉพาะช่วง 5s ตาม `sourceIn..sourceOut` ก่อนอัปโหลด (ตรวจระยะเวลาไฟล์จริงด้วย `ffprobe`)
- [ ] เปิดคลิปจาก Editing เข้า VFX Mode → Approve VFX Take → คลิปบน Timeline รักษา Trim/Audio/Keyframes เดิม และ Rollback กลับเป็น Plate ต้นฉบับได้ 100%
- [ ] Overlay Blend Mode (`screen`, `add`, `multiply`) และ Chroma Key แสดงผลตรงกันระหว่าง Metal GPU Preview และ FFmpeg Export
- [ ] ลบ Asset Guard ครอบคลุมทุก Plate และ VFX Take ใน `vfxShots`

---

## 4. ลำดับการดำเนินการและคู่มือ Handoff สำหรับเซสชันถัดไป

| ลำดับ | งาน | ขอบเขตหลัก | สิ่งที่ต้องตรวจก่อนปิดเฟส |
|---|---|---|---|
| **1** | **Milestone 1: Cast Studio** | `ReferenceSheet v2`, 4K Turnaround + Auto-Slice, Global Cast Pack, `@handle` Autocomplete | `npm run lint`, `npm test`, `npm run build`, `npm run check:cast` |
| **2** | **Milestone 2: Cinema v2 & Angles** | ขยาย `cinemaPresets.ts`, `21:9` Sequence/Export, Angles Explorer | `npm run lint`, `npm test`, `npm run build`, `npm run check:sequence` |
| **3** | **Milestone 3: Story Agent & Bridge** | Studio Story Chat, Script → Shooting Timeline Diff/Apply, `/script-import` API | `npm run lint`, `npm test`, `npm run build`, `npm run check:production` |
| **4** | **Milestone 4: VFX Mode (Hybrid)** | (4A Auto-Slice Ref Video), 4B VFX Round-Trip Workspace, 4C Hybrid AI Tools, 4D GPU Blend/Chroma/Color Match | `npm run lint`, `npm test`, `npm run build`, `npm run check:vfx` + Metal GPU visual check |

### ข้อควรระวังสำหรับ Agent / Developer ที่มารับช่วงต่อ
1. **ห้ามยิง Paid Generation ระหว่างทดสอบ:** ใช้ Fixture/Mock Provider และทดสอบบน Temporary Data Directory เท่านั้น
2. **รักษา `studioAssetIds()` ให้ครบทุกเส้นทาง:** ทุกครั้งที่เพิ่มฟิลด์อ้างอิง Asset ใหม่ (เช่น `slots`, `vfxShots`) ต้องอัปเดต `studioAssetIds` ใน `src/models/assets.ts` และ Project Export (`.kaiproject.zip`) เพื่อไม่ให้ระบบลบไฟล์ที่ยังใช้อยู่
3. **ยึด Revision Check (`409`) เสมอ:** เพราะเป้าหมายปลายทางคือ Multi-Machine LAN Production ที่อาจมีหลายเครื่อง/PromptPrim เชื่อมต่อเข้ามาพร้อมกัน
4. **ตรวจ UI Controls:** ใช้ `ToggleSwitch` และ `SelectionToggle` ตาม [AGENTS.md](../AGENTS.md) เสมอ
