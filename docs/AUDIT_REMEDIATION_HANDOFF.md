# MediaKie Audit Remediation Plan & Handoff Log

- **สร้างเมื่อ:** 2026-12-25
- **ฐานโค้ดเริ่มต้น:** `v2.50.0` (commit `92a9c88`)
- **ขอบเขต:** Editing · Shooting · Export (Render / Batch AI Upscale / Storage) · Effects & Preview–Export Parity · Tests
- **กฎการบันทึก Handoff & Release:** ทุกครั้งที่ทำเสร็จและตรวจผ่านในแต่ละ Wave (หรือ Sub-wave) ต้อง:
  1. รัน `tsc --noEmit` + ชุดเทสต์ที่เกี่ยวข้องให้ผ่านทั้งหมด
  2. Bump version (`package.json`, `src-tauri/Cargo.toml`, `README.md`) + เขียน Update log
  3. Build macOS desktop app (`npm run desktop:build`) และติดตั้งลง `/Applications/Kai Media Studio.app` เพื่อพร้อมเทสต์
  4. อัปเดตเอกสารนี้ (สถานะ, เวอร์ชัน, ไฟล์ที่แก้, ผลเทสต์) แล้ว commit & push ขึ้น `origin/main`

---

## ภาพรวมแผนงาน (แบ่งเป็น 3 Waves)

| Wave | ระดับความสำคัญ | โฟกัสหลัก | สถานะ | อัปเดตล่าสุด |
|---|---|---|---|---|
| **Wave 1** | **P0 (Critical / Blocker)** | แก้จุดพังทันทีและจุดเสียเครดิตฟรี (Upscale/Extend `/assets/import-url`, Export Fade/Alpha/NTSC, Shooting Submit/Pricing/Params, Editing Inspector/Drag/Copy-Paste/FPS Cadence) | ✅ **v2.51.0 — เสร็จสิ้น, Build `.app` & ตรวจผ่านแล้ว** | 2026-12-25 |
| **Wave 2** | **P1 (High / Parity & Stability)** | แบ่งเป็น 3 Sub-waves: **2A** Export Reliability (✅ v2.52.0) · **2B** Effects & Native Metal Parity (✅ v2.53.0) · **2C** Editing & Shooting Stability (✅ v2.53.0) | ✅ **v2.52.0–v2.53.0 — เสร็จสิ้นครบทั้ง Wave 2, Build `.app` & ตรวจผ่านแล้ว** | 2026-12-25 |
| **Wave 3** | **P2 (Hardening & CI Coverage)** | ผูกเทสต์ทั้งหมดเข้า `npm test`, เพิ่ม E2E Parity Tests, ล้าง Dead Code (`clypra`), ปรับปรุง 4K Keyframe `zoompan`, Payload Inspector & Single-Pass `@TrackName` | ✅ **v2.54.0 — เสร็จสิ้น, Build `.app` & ตรวจผ่านแล้ว** | 2026-12-25 |

---

## Wave 1 — P0: Critical Blockers & Paid-Credit Protection ✅ DONE & VERIFIED

**วันที่ทำเสร็จและตรวจผ่าน:** 2026-12-25

### รายการที่แก้ไขแล้ว

1. **AI Upscale / Extend Clip Import & Asset Deletion Guard**
   - เพิ่ม route `POST /api/projects/:projectId/assets/import-url` ใน `providers/production-library.ts` รองรับไฟล์ local ในโปรเจกต์/shared-library และ remote URL (ผ่าน `fetchRemote` + SSRF guard จาก `server.ts`), sanitize `role`, รันภายใต้ `d.lock` ไม่ชน 409 เมื่อ batch ทำพร้อมกัน
   - เพิ่ม `c.upscale?.originalAssetId` และ `c.upscale?.upscaledAssetId` ใน `studioAssetIds()` (`src/models/assets.ts`) เพื่อป้องกันการลบไฟล์ต้นฉบับ/ไฟล์อัปสเกลก่อน rollback/reapply
   - ใช้ `latestCommitRef` ใน async upscale reconciliation ของ `src/components/SequenceEditor.tsx` กัน stale `commit` closure
2. **Export Fades, Overlay PiP/PNG Alpha & NTSC Fractional FPS**
   - ย้าย `fade=t=in/out` ให้รันใน local time `[0, duration]` **ก่อน** `setpts=PTS+${offset}/TB` ทั้ง Overlay และ Title ใน `providers/production-export.ts`
   - เพิ่ม RGBA alpha-preserving intermediate (`utvideo -pix_fmt rgba` + `color=black@0` + `alphaextract`/`alphamerge` รอบ color filter) สำหรับ V2–V5 overlay ที่เป็นภาพพื้นใส / PiP / ต่าง aspect ratio โดยที่ full-screen opaque B-roll ยังใช้ VideoToolbox GPU ตามเดิม
   - แก้ NTSC (`23.976 / 29.97 / 59.94`) ใน `providers/preview-ranges.ts` และ `providers/production-export.ts` ให้ใช้ integer nominal GOP (`fpsRational(fps).nominal`) + `fpsFfmpegString(fps)` และ map `zoomblur → zoomin` ใน `preview-ranges.ts`
   - เพิ่ม `ov.pitchSemitones ?? 0` และสถานะ alpha ใน overlay proxy cache key (`ovKey`)
3. **Shooting Submit, Pricing & Fit Gap Model Parameters**
   - `Nano Banana 2.1`: แก้ `resolveShootingRegistryModel(capability, payload)` ใน `src/models/shootingModels.ts` ให้เลือก registry entry `image-to-image` เมื่อมี `image_input` (แก้ error `Unsupported parameter: image_urls`)
   - `Kling 4.5 Preview` & `PixVerse V7 Fusion` & `Seedance 2.5`: เพิ่ม blocker `MISSING_FIRST_FRAME` และ `MISSING_MEDIA_REF` ใน `src/models/shootingCompiler.ts`; ปรับ `Seedance 2.5` `firstLastMutuallyExclusiveWithRefs: true`; ปรับ `PixVerse V7` `minClipSec: 3`, `maxClipSec: 30`
   - `pricingMediaMetadata` (`src/models/mediaMetadata.ts`): เพิ่ม `bytedance/seedance-2-6`, `bytedance/seedance-2-6-flash`, `bytedance/seedance-2-fast`, `wan/3-0-video`
   - `HappyWan Video Prime`: ส่ง `__sourceVideoMetadata` เข้า `estimateCost` และ fallback `clipDurationSec` ไปใช้ `asset.metadata.duration` เมื่อ region ไม่ระบุ `sourceOut` (`src/models/shootingCompiler.ts`)
   - `TimelineGeneratePanel.tsx` & `timelineGenerate.ts`: แก้ `p.label` → `p.name` และ `p.placeholder` → `p.description` (คืนป้ายชื่อพารามิเตอร์และ accessible label ของ `ToggleSwitch`) และเพิ่ม `minPositiveDurationFor(model)` กัน short gap clamp ไปชน `min: -1`
4. **Editing Core Blockers & FPS Cadence**
   - Adjustment Layer Inspector (`src/components/SequenceEditor.tsx`): เพิ่ม `selectedAdjustment` ใน `showInspector`, ล้าง `selectedAdjId` ใน `clearSelection()`/`select()`, และรองรับ `Delete`/`Backspace`
   - Cross-track Overlay Drag (`src/components/SequenceEditor.tsx`): คงปุ่ม overlay ไว้ใน lane เดิมและใช้ `translateY` + ไฮไลต์แทร็กเป้าหมาย (กัน WebKit/Tauri หลุด pointer capture)
   - Copy/Paste V1 หลัง Gap (`src/components/SequenceEditor.tsx`): เก็บ `{ kind: 'v1' | 'overlay' | 'audio', clip }` ชัดเจนใน clipboard และล้าง `offset` เก่าตอนวางบน V1
   - `inspectCadence` (`src/models/timelineClock.ts`): เลือก rate ที่ใกล้ที่สุดใน `timelineRates` (แก้ `30 → 29.97`, `24 → 23.976`)

### ไฟล์ที่แก้ไข / เพิ่มใน Wave 1
- Modified: `providers/production-library.ts`, `server.ts`, `src/models/assets.ts`, `providers/production-export.ts`, `providers/preview-ranges.ts`, `src/models/shootingModels.ts`, `src/models/shootingCompiler.ts`, `src/models/mediaMetadata.ts`, `src/models/timelineGenerate.ts`, `src/components/TimelineGeneratePanel.tsx`, `src/components/SequenceEditor.tsx`, `src/models/timelineClock.ts`, `scripts/check-shooting-submit.ts`
- Added: `scripts/check-wave1-p0.ts`

### ผลการตรวจสอบ Wave 1 (Verified)
- `npm run lint` (`tsc --noEmit`): ✅ **0 errors**
- `npm run build` (`vite build && esbuild server.ts`): ✅ **ผ่าน** (`dist/server.cjs` + Vite bundle)
- `npm run check:shooting`: ✅ **ผ่านครบทั้ง 10 สคริปต์** (รวม `prepareKieInput` สำหรับ `nano-banana-2.1`, `kling/4-5-preview` blocker, `happywan/video-prime` video ref pricing, `pixverse/v7-fusion` ref blocker)
- `node --import tsx scripts/check-preview-contract.ts`: ✅ **ผ่าน** (เดิมพังที่ `29.97 !== 30`)
- `node --import tsx scripts/check-clip-upscale.ts`: ✅ **ผ่าน**
- `node --import tsx scripts/check-shooting-b.ts`: ✅ **ผ่าน**
- `node --import tsx scripts/check-sequence.ts`: ✅ **ผ่าน**
- `node --import tsx scripts/check-background-preview.ts`: ✅ **ผ่าน** (real FFmpeg)
- `node --import tsx scripts/check-wave1-p0.ts`: ✅ **ผ่าน** (ยืนยัน `/assets/import-url` local+remote, `studioAssetIds`, NTSC GOP, และพิกเซลจริงของ FFmpeg export: มุมหลัง PiP = `RGB(0,254,0)` สีเขียว V1, กลาง overlay ที่ `offset=2.0s` + `fadeOut=0.25s` = `RGB(252,0,0)` สีแดง)

---

## Wave 2 — P1: Export Reliability, Effects/Native Parity & Pro-NLE Stability ⬜ PENDING

เพื่อให้ง่ายต่อการทำและตรวจรับ แบ่ง Wave 2 เป็น 3 Sub-waves:

### Wave 2A — Export Reliability & Storage Hardening ✅ DONE & VERIFIED (`v2.52.0`, 2026-12-25)
- [x] **Stall Watchdog**: แก้ `frame=` check ใน `providers/production-export.ts` ให้เช็ก `frameNum > lastFrame` (ไม่รีเซ็ต watchdog เมื่อค้างเฟรมเดิม)
- [x] **Parallel `runPool` Abort**: สั่ง abort + kill worker พี่น้องทันทีเมื่อมีคลิปหนึ่งพัง/ค้าง (`poolController` + `killAllJobChildren(job)`)
- [x] **`Clear Cache` Safe Reset**: เพิ่ม `reset()` + `mkdir` ใน `providers/preview-cache.ts` และเรียกจาก `installStorageInfo` (`providers/storage-info.ts`, `server.ts`) + บล็อก HTTP `409` เมื่อมี render กำลังรันอยู่
- [x] **ProRes LT 10-bit 4:2:2**: ใช้ `yuv422p10le` / `yuva444p10le` ใน transition/overlay/title filtergraph เมื่อ `profile === 'prores-lt'`
- [x] **Thai/Unicode Download**: แก้ `Content-Disposition` ใน `server.ts` (`/api/download`) ให้ใช้ ASCII fallback + RFC 5987 `filename*=UTF-8''...`
- [x] **V1-only `alimiter`, Delivery ZIP Overlays, Poll Retry, Hardware Fallback Scope**:
  - ใส่ `alimiter=limit=0.95` ใน V1-only export (`providers/timeline-audio.ts`)
  - เพิ่ม `sequence.overlays` เข้า Delivery ZIP (`providers/production-export.ts`) และปรับป้ายเมนูเป็น `Delivery ZIP (assets + manifest)` (`ProductionStudio.tsx`)
  - ปรับ poll ใน `ProductionStudio.tsx` ให้ retry transient network errors สูงสุด 8 ครั้งก่อนขึ้น Failed
  - จำกัด Hardware-to-CPU fallback เฉพาะ video encode/composite stages (`!videoStageDone`) และคงป้าย `(fallback)` ไว้
- **ไฟล์ที่แก้/เพิ่ม (Wave 2A):** `providers/production-export.ts`, `providers/preview-cache.ts`, `providers/storage-info.ts`, `providers/timeline-audio.ts`, `server.ts`, `src/components/ProductionStudio.tsx`, `scripts/check-wave2a-export.ts`
- **ผลเทสต์ยืนยัน:** `npm run lint` (0 errors), `scripts/check-wave2a-export.ts` ✅ (`prores,yuv422p10le`, Clear Cache recovery, 409 guard, V1 `alimiter`, Thai RFC 5987), `scripts/check-storage-paths.ts` ✅, `scripts/check-wave1-p0.ts` ✅, `scripts/check-background-preview.ts` ✅

### Wave 2B — Effects & Native Metal Preview Parity ✅ DONE & VERIFIED (`v2.53.0`, 2026-12-25)
- [x] **Adjustment Layers Cache Invalidation**: เพิ่ม `adjustments` ใน `previewRecipe()` (`src/models/sequencePreview.ts`, bump `sequencePreviewProtocol` → `13`) *(หมายเหตุ: Full time-ranged per-frame adjustment pass + persistent `.cube` `CIColorCube`/`lut3d` อยู่ในแผนต่อยอด Wave 3)*
- [x] **`.cube` LUT Identity Math Fix**: แก้ 1D per-channel linear interpolation, 3D trilinear interpolation, `DOMAIN_MIN`/`DOMAIN_MAX`, และ normalize `-0` ใน `src/models/cubeLut.ts`
- [x] **Native macOS Preview (`MacMonitor.tsx`, `monitor.m`, `compositor.m`, `timeline-mixer.m`)**:
  - เพิ่ม `props.titles, props.quality, props.fps, props.pictureDuration, props.duration` ใน `MacMonitor.tsx` `useLayoutEffect` deps + ส่ง `pitch` ใน non-mixer retime
  - แก้ `monitor.m`: อัปเดต `target` ตอน `pause` (ไม่เด้งกลับ `00:00` เมื่อปรับ slider ตอน pause), wrap `seekToTime` completion handler บน main queue, เก็บ warning `event`
  - แก้ `compositor.m`: crop Gaussian blur กลับเข้า finite `preBlurExtent` ก่อน `CIVignette` (แก้ *Dreamy Glow* + ขอบ overlay เลอะ), สเกล `fadeIn+fadeOut > span` แทนการคืน `NO`, ล้าง `imageCache` คู่ `titleCache` เมื่อรีเซ็ต `cacheBytes`
  - แก้ `timeline-mixer.m`: แก้ `-Wsign-compare` warning
- [x] **Browser & Match Seam Parity**:
  - แก้ `clipMotionTransformAt()` (`src/models/sequence.ts`) ให้ตรงกับ Native & Export (`pan-left` `-8%→+8%`, zoom `1.18×`, pan `1.16×`)
  - ต่อ `Compare original` (`bypassColorPreview`) เข้า `MacMonitor` / `DirectMonitor`
  - แก้ Match Seam double-zoom โดยตั้ง `matchPrevious: false` หลัง Manual Seam Match และใช้ `latestSequenceRef`/`latestCommitRef`

### Wave 2C — Editing & Shooting Stability ✅ DONE & VERIFIED (`v2.53.0`, 2026-12-25)
- [x] **Track-Level Lock**: แก้ off-by-one `A0` → `A1` ใน `applyClipSpeedWithRipple` (`sequence.ts`) และ `insertExtendedClipAfter` (`clipExtend.ts`) + เพิ่มปุ่ม `🔒` บนหัวแทร็ก `V1`, `V2–V5`, `B1–B2`, `A1–A16` ใน `SequenceEditor.tsx`
- [x] **Audio Speed Consistency**: แก้ `ClipValueSlider` ป้าย `"Audio speed"` (`Speed` + `audio-speed-control`) และแก้ `AudioFades.tsx` ให้ใช้ speed-adjusted duration
- [x] **Editing UX & State Safety**:
  - แยก background auto-save ออกจาก `<fieldset disabled={busy}>` ใน `ProductionStudio.tsx` และใช้ functional `setStudio(prev => ...)`
  - Coalesce rapid slider commits ใน `commit()` ไม่ให้ flood ประวัติ Undo 50 ขั้น
  - แก้ `Q` head ripple trim (`rippleTrimClipAtPlayhead`) ให้ shift overlays/audio/titles ภายในคลิปได้ถูกต้อง
  - ส่ง `sequence.dropFrame` เข้า `timelineTimecode()` และแก้ `libraryWidth` typo
- [x] **Shooting Stability**:
  - ส่ง `sequenceId={activeSequence.id}` จาก `ProductionStudio` → `SequenceEditor` แยก Takes ข้าม Named Sequences
  - แก้ `reconcileTakeJobs` submitting race ด้วย grace window 15s (`shootingTakes.ts`, `ShootingDirectorPanel.tsx`)
  - แก้ `Last Frame → Ref Track` เมื่อ playhead อยู่ท้าย/เลยจบคลิป V1 สุดท้าย
  - แก้ `onAddRegion` ใน `ShootingTracks.tsx` ให้ตรวจ `role` + `isTrackCompatibleWithRegion`
  - แก้ `Retake` ให้กู้ `modality` / playhead / `spanSec` / `excludedIds` / `promptOverride`
- **ไฟล์ที่แก้/เพิ่ม (Wave 2B + 2C):** `src/models/sequencePreview.ts`, `src/models/cubeLut.ts`, `src/models/sequence.ts`, `src/models/clipExtend.ts`, `src/models/shootingTakes.ts`, `src/components/MacMonitor.tsx`, `src/components/ClipValueSlider.tsx`, `src/components/AudioFades.tsx`, `src/components/ProductionStudio.tsx`, `src/components/SequenceEditor.tsx`, `src/components/ShootingDirectorPanel.tsx`, `src/components/ShootingTracks.tsx`, `src-tauri/native/monitor.m`, `src-tauri/native/compositor.m`, `src-tauri/native/timeline-mixer.m`, `scripts/check-sequence.ts`, `scripts/check-wave2b-2c.ts`
- **ผลเทสต์ยืนยัน:** `npm run lint` (0 errors), `scripts/check-wave2b-2c.ts` ✅, `npm run check:shooting` ✅, `check-preview-contract.ts` ✅, `check-sequence.ts` ✅, `check-shooting-b.ts` ✅, `check-clip-upscale.ts` ✅, `check-wave1-p0.ts` ✅, `check-wave2a-export.ts` ✅, `npm run desktop:build` (รวม ObjC native compile) ✅

---

## Wave 3 — P2: Hardening, Test Wiring & Cleanup ✅ DONE & VERIFIED (`v2.54.0`, 2026-12-25)

- [x] ผูก `scripts/check-clip-upscale.ts`, `scripts/check-shooting-b.ts` เข้า `npm run check:shooting` และเพิ่ม `npm run check:audit` (`check-wave1-p0`, `check-wave2a-export`, `check-wave2b-2c`, `check-wave3-hardening`) เข้าทั้ง `npm run check:sequence` และ `npm test` ใน `package.json`
- [x] เพิ่ม Regression Tests สำหรับ Wave 3 (`scripts/check-wave3-hardening.ts`: `sceneRules.ts`, single-pass `resolveTrackMentions`, 3.0× keyframe export, dead-code removal check)
- [x] ล้าง Dead Code (`src/components/ClypraEditorHost.tsx`, `src/editor/clypra/*`, `VITE_USE_CLYPRA_EDITOR` ใน `src/vite-env.d.ts`)
- [x] ปรับ `keyframeTransformFilter` (`providers/production-export.ts`) ให้ใช้ `padMult = 1` เมื่อ `minS >= 1` (ไม่ชน clamp `z <= 10` และไม่ pad 23K×13K ที่ 4K) และจำกัด working width `<= 7680px` เมื่อซูมออก `< 1.0×`
- [x] ปรับ Payload JSON Inspector (`TimelineGeneratePanel.tsx`, `ShootingDirectorPanel.tsx`) ให้แสดง wire `mapping.modelId`, ซ่อน `__*` internal keys, รวม multi-video duration ใน credit estimate, และแก้ `resolveTrackMentions` (`src/models/sceneRules.ts`) เป็น single-pass alternation ไม่ซ้อนทับชื่อแทร็ก
- **ไฟล์ที่แก้/ลบ/เพิ่ม (Wave 3):** Modified: `package.json`, `src-tauri/Cargo.toml`, `README.md`, `providers/production-export.ts`, `src/models/sceneRules.ts`, `src/components/TimelineGeneratePanel.tsx`, `src/components/ShootingDirectorPanel.tsx`, `src/vite-env.d.ts`, `docs/AUDIT_REMEDIATION_HANDOFF.md` · Deleted: `src/components/ClypraEditorHost.tsx`, `src/editor/clypra/*` · Added: `scripts/check-wave3-hardening.ts`
- **ผลเทสต์ยืนยัน:** `npm run lint` (0 errors), `npm run check:shooting` ✅, `npm run check:audit` ✅, `npm run desktop:build` ✅

---

> **สถานะรวมทั้ง 3 Waves:** ✅ **Wave 1 (`v2.51.0`) · Wave 2A (`v2.52.0`) · Wave 2B+2C (`v2.53.0`) · Wave 3 (`v2.54.0`) เสร็จสิ้นครบทุกชุด ตรวจเทสต์ผ่านทั้งหมด Build ลง `/Applications/Kai Media Studio.app` และ Push ขึ้น `origin/main` เรียบร้อยแล้ว**

---

## Post-Audit Polish — Toolbar Credits & Reveal in Finder (`v2.55.0`, 2026-12-25) ✅ DONE & VERIFIED

- [x] **Top Toolbar Credits in Studio & Video Editor** (`src/App.tsx`, `src/components/ProductionStudio.tsx`): ส่ง `credits`, `isLoadingCredits`, `creditError`, `onRefreshCredits` เข้า `ProductionStudio` `appBar` bridge และแสดงปุ่มเครดิต Kie (`Wallet` + ยอดเครดิตที่คลิกรีเฟรชได้) บนทูลบาร์ด้านบนในโหมด Studio และ Video Editor เหมือนหน้าอื่นๆ
- [x] **Reveal in Finder ครบทั้ง Home, Asset Library, Shared Library, Preview Modal และ Video Editor Shared Bin** (`src/components/RevealInFinder.tsx`, `src/components/LibraryGallery.tsx`, `src/App.tsx`, `src/components/ProductionLibrary.tsx`, `src/components/SharedLibraryPicker.tsx`, `src/components/AssetPreviewModal.tsx`, `src/components/SequenceEditor.tsx`, `server.ts`):
  - ปรับปรุง `RevealInFinder.tsx` ให้รองรับ URL แบบ same-origin/query string, เพิ่มไอคอน `FolderOpen` ชัดเจน, `stopPropagation()`, และ decode ชื่อไฟล์ URL-encoded ใน `server.ts` (`resolveLibraryFile`)
  - เพิ่มปุ่ม Reveal in Finder ทั้งแบบไอคอนมุมการ์ดและปุ่มข้อความใน **Home** (`LibraryGallery.tsx`) และในหน้า **Result Inspector** (`App.tsx`)
  - เพิ่มปุ่มไอคอนมุมล่างซ้ายบนการ์ดใน **Asset Library** (`ProductionLibrary.tsx`) และ **Shared Asset Library** (`SharedLibraryPicker.tsx`), เพิ่มปุ่มบนแถบหัวของ `AssetPreviewModal.tsx`, และเพิ่มปุ่มใน Shared Library Bin ของ `SequenceEditor.tsx`
- **ผลเทสต์ยืนยัน:** `npm run lint` (0 errors), `npm run check:shooting` ✅, `npm run check:audit` ✅, `npm run desktop:build` ✅

---

## Shared Library Cleanup (`v2.56.0`, 2026-12-25) ✅ DONE & VERIFIED

- [x] **Scan & Cleanup Unused Shared Assets** (`providers/shared-library.ts`, `providers/production-library.ts`, `src/components/SharedLibraryPicker.tsx`):
  - เพิ่ม `GET /api/shared-library/unused` สแกน Shared Asset Library เทียบกับโปรเจกต์ที่เปิดใช้งานได้อยู่ปัจจุบันเท่านั้น (ไม่นับโปรเจกต์ที่ Archive ไปแล้ว) โดยปกป้องทุกแอสเซทที่ยังมีโปรเจกต์ใดโปรเจกต์หนึ่งใช้อยู่ (ทั้งของเดิมในโปรเจกต์, ที่ attach ข้ามโปรเจกต์ผ่าน `globalAssetId`, generation inputs, และ `layers.json`) รวมถึงตรวจจับไฟล์ตกค้างใน `shared-library/media/`
  - เพิ่ม `POST /api/shared-library/cleanup` ที่ re-scan ยืนยันฝั่งเซิร์ฟเวอร์อีกรอบก่อนลบจริง (กัน TOCTOU) และลบทั้ง index + ไฟล์จริงโดยไม่ทิ้ง `.removed` tombstone (เผื่ออนาคต restore โปรเจกต์จาก Archive กลับมาจะได้ sync ใหม่ได้ปกติ)
  - เพิ่มปุ่ม **Cleanup Unused** ใน Shared Asset Library (`Library → All projects`) แสดงจำนวนโปรเจกต์ที่สแกน, จำนวนไฟล์ที่ปกป้องไว้, รายการไฟล์ที่ไม่ได้ใช้พร้อมขนาดพื้นที่ที่จะคืนได้, ปุ่ม Preview / Reveal in Finder, `SelectionToggle` เลือก/ยกเลิกได้, และยืนยันก่อนลบจริง
- [x] **Regression Test**: เพิ่ม `scripts/check-shared-cleanup.ts` และผูกเข้า `npm run check:audit`
- **ผลเทสต์ยืนยัน:** `npm run lint` (0 errors), `npm run check:shooting` ✅, `npm run check:audit` ✅, `npm run desktop:build` ✅

## Shooting follow-up · Take Stack, Bundle, Version และ Comping

ฐานตรวจ v2.56.0 · `a32a187` · **พัฒนาระยะ A–C และติดตั้ง [v2.57.0](#shooting-v2570) บน Mac แล้ว**
[ข้อกำหนดและเกณฑ์รับงาน](SHOOTING_BUNDLE_SPEC.md) · [Prompt สั่งแก้](SHOOTING_BUNDLE_PROMPT.md)

ผู้ใช้ต้องการให้การเจนซ้ำซ้อนในช็อตเดิม ทุก Take เปิดดูชุดข้อมูลต้นทางได้หลังตัดต่อ และเลือกช่วงจากหลาย Take ให้แสดงเป็นคลิปเดียวได้ เปลี่ยนเกณฑ์ Auto-insert ของ SHOOTING_PRD S11 สำหรับช็อตที่มีตัวตนอยู่แล้ว ให้เพิ่ม Take ผ่าน shotId แม้พื้นที่นั้นมีคลิปของช็อตเอง ห้ามแทรกแบบ ripple

| ID | ระดับ | หลักฐานจากฐานตรวจ | งานที่ต้องปิด |
|---|---|---|---|
| ST01 | P0 | จำลอง validateTakeInsertion + insertClipAtPlayhead ที่วินาที 3 บน V1 ยาว 10s ได้ 3+5+7s | ป้องกันการแบ่งหรือเลื่อนคลิปเดิม ตรวจพื้นที่ทั้งช่วงสำหรับช็อตใหม่ |
| ST02 | P0 | จำลอง Storyboard ผ่าน validation เมื่อ V2 ล็อก และ SequenceEditor แปลงเป็น V2 | เก็บภาพเป็น Board candidate เลือกใช้เอง |
| ST03 | P0 | ตรวจโค้ด ShootingDirectorPanel และ SequenceEditor พบลูปใช้ sequence เดิม และ catch เขียน nextStore เก่า | ทดสอบงานพร้อมกัน ล้มเหลวช้า และ callback ซ้ำก่อนแก้ |
| ST04 | P1 | shootingTakes เก็บ localStorage 100 รายการ ข้อมูล Retake ไม่ครบ | เก็บ Bundle และสื่อในโปรเจกต์ รองรับ migration และ cleanup |
| ST05 | P1 | fingerprint ใช้ resolution ปัจจุบันทั้งคู่ และ effect ข้าม logs ว่าง ไม่มี timer ตรวจ grace โดยตรง | แยกงานซ้ำจาก Take ใหม่ กู้สถานะโดยไม่ส่งซ้ำ |
| ST06 | Feature | ข้อกำหนดใหม่จากผู้ใช้ | New Bundle, Version อิสระ, Comp หลายช่วง และผล Preview/Export ตรงกัน |

ผลเดิมบนฐานตรวจ — check:shooting และ Chrome fixture SHOOTING ผ่าน ชุดรวมหมดเวลาที่ ASSET_WORKSPACE ก่อนถึง Shooting ไม่ได้เรียก API จริง ST03–05 เป็นผลอ่านโค้ด ยังไม่ได้ยืนยันทุกกรณีด้วยการใช้งานจริง

### ผลดำเนินการ ST01–06 · 26 ธันวาคม 2026 UTC

ทำงานบน `main` ฐาน `a32a187` ด้วยโปรเจกต์ทดสอบ สื่อสังเคราะห์ และตัวจำลองการส่งงาน ตรวจทั้งข้อมูลที่เซฟและผลเรนเดอร์จริง

| ID | ระยะ | ผลในเครื่อง | สิ่งที่ตรวจยืนยัน |
|---|---|---|---|
| ST01 | A | ผ่าน | V1 ยาว 10 วินาที รับผล 5 วินาทีที่วินาที 3 แล้วยังคงคลิปเดิม 10 วินาที ตรวจช่วงว่างทั้งช่วง ล็อก V1/V2 ย้ายคลิปและเปลี่ยน Sequence ผลที่วางไม่ได้เก็บใน Takes และการแทรกปกติของ Editing ยังทำงาน |
| ST02 | A | ผ่าน | สร้าง Image / Board ขณะ V2 ล็อก ไม่มีคลิปใหม่ใน V1 หรือ V2 มีตัวเลือก Use as Board, Use as Reference และ Use as First Frame ทดสอบเลือก First Frame ใน Chrome |
| ST03 | A | ผ่าน | รับผลสำเร็จสองงานพร้อมกันโดยคำนวณบน Sequence ล่าสุด แล้วจำลองการปฏิเสธงานที่สามล่าช้าและ callback ซ้ำ งานที่สำเร็จยังอยู่ครบ ตรวจทั้งกรณีคนละช็อตและช็อตเดียวกัน |
| ST04 | A/B | ผ่าน | เซฟก่อนส่งทุกครั้ง จำลองดิสก์เต็มแล้วไม่เรียกผู้ให้บริการ ย้ายข้อมูลเดิมครั้งเดียวโดยคงต้นฉบับ ตรวจ 124 รายการหลัง restart เซิร์ฟเวอร์และใน production.json ภายใน ZIP ตรวจการป้องกันลบสื่อใน Library, History และ Shared Cleanup ทั้งตอนสแกนและก่อนลบ |
| ST05 | A | ผ่าน | ตรวจงานซ้ำจาก shotId, ช่วง, prompt, model, ratio, resolution, พารามิเตอร์และ refs ที่บันทึกจริง กดซ้ำทันทีเรียกตัวจำลองครั้งเดียว ทดสอบ logs ว่างก่อนและหลัง grace 15 วินาที มี Check status สำหรับงาน Unknown หรือรอ asset และไม่มีการส่งซ้ำอัตโนมัติ |
| ST06 | B/C | ผ่าน | สี่ Take ที่เวลา 5–10 วินาทีเหลือคลิปเดียว คลิปที่ Trim จาก 10 เหลือ 3 วินาทียังเปิดต้นทาง 240 เฟรมได้ แก้ New Bundle และ Relink แล้วต้นทางเดิมคงอยู่ ทดสอบ Split, Duplicate, Undo/Redo, ลากช่วง, ขยับขอบด้วยคีย์บอร์ด, เปิด Bundle จากช่วง T2, Take สั้น, FPS/Speed และภาพเสียงจากไฟล์จริง |

### หลักการทำงานและไฟล์

- **ระยะ A** `src/models/shootingTakes.ts`, `src/models/shootingBundles.ts`, `src/models/shooting.ts`, `src/models/assets.ts`, `src/models/production.ts`, `src/components/ProductionStudio.tsx`, `src/components/TakeProject.tsx`, `src/components/ProductionLibrary.tsx` และ `providers/production-library.ts` เก็บ snapshot และงานในโปรเจกต์ แยกสถานะงานออกจากประวัติ Undo อ้างสื่อด้วย ID และคุ้มครองต้นทางรวมถึง Take ที่ไม่ได้ใช้ใน Comp
- **ระยะ B** `src/models/takeStack.ts`, `src/components/ShootingDirectorPanel.tsx`, `src/components/ShootingTracks.tsx` และ `src/components/SequenceEditor.tsx` ผูกคลิปกับช็อตผ่าน ID ถาวร ตามลำดับที่กดเจน ไม่เปลี่ยนเลข Take ตามลำดับที่ผลกลับมา เก็บ snapshot ใหม่ทุกครั้ง แม้ใช้ prompt เดิม ส่วน New Bundle สร้างฉบับที่แก้และเปิดซ้ำได้ในช็อตเดิม
- **ระยะ C** `src/components/TakeLanes.tsx`, `src/models/takeStack.ts`, `src/models/sequence.ts`, `src/models/sequencePreview.ts`, `src/components/SequenceEditor.tsx` และ `providers/production-export.ts` เก็บ Comp ต่อคลิป ใช้ช่วงเฟรม [เริ่ม, สิ้นสุด) ก่อน Trim/Speed แปลงเฉพาะสำเนาสำหรับเล่นและส่งออก แทร็กเสียงภายนอกยังอยู่ตำแหน่งเดิม

### วิธีทดลอง

1. ใน Shooting เปิด Auto-insert แล้วเจนวิดีโอในพื้นที่ว่าง จากนั้นใช้ **Generate New Take** ตรงช็อตเดิมหลายครั้ง หรือตั้งต้นจาก **Retake** ในประวัติ คลิปแรกและ Comp ที่เลือกจะคงอยู่จนกว่าจะเปลี่ยนเอง
2. ใน Editing เลือกคลิปแล้วกด **Takes (N) · Comp** คลิก lane เพื่อใช้ทั้งช่วงที่มี หรือลากเลือกบางช่วง กด **Preview** เพื่อดู Take เดี่ยว ใช้ From / To และ **Use range** เพื่อระบุเฟรม ขยับขอบด้วยเมาส์หรือลูกศร ใช้ **Duplicate Comp** ก่อนลองแบบใหม่
3. กด **Open in Shooting** จากคลิป หรือกดช่วงในแถบ Comp เพื่อดู Take นั้นโดยตรง ดู **Original prompt & inputs** แล้วกด **New Bundle** เพื่อเก็บฉบับแก้ไข กด **New shot at playhead** เมื่อต้องการแยกช็อตจริง ๆ และ **Live tracks** เพื่อกลับไปแทร็กปัจจุบัน

### คำสั่งตรวจรับและหลักฐาน

- `npm run lint` ผ่านด้วย TypeScript ใน repo และ `git diff --check` ผ่าน
- `npm run check:production` ผ่าน รวม build, restart, ZIP, การป้องกันลบ และการเรนเดอร์ชุด Production เดิม มีคำเตือน Vite เรื่องขนาด JavaScript chunk
- `npm run check:shooting` และ `npm run check:audit` ผ่านในชุด `npm run check:sequence` เพิ่ม `scripts/check-shooting-stack.ts`, `scripts/check-take-export.ts`, `scripts/check-shared-cleanup.ts` และ `scripts/check-production-library.mjs` ลงในการตรวจรับผ่าน scripts ใน `package.json`
- `BROWSER_FIXTURE=SHOOTING npm run check:layers`, `BROWSER_FIXTURE=SEQUENCE_EDITOR npm run check:layers` และ `BROWSER_FIXTURE=TAKE_STACK npm run check:layers` ผ่าน รวมถึง Chrome ครบ 13 ชุดใน `npm run check:sequence` เพิ่ม `scripts/check-take-stack-ui.tsx` และลงทะเบียนใน `scripts/check-layers.mjs`
- ใน `scripts/check-take-export.ts` สร้างวิดีโอ 5 ไฟล์ที่แยกกันด้วยสีและความถี่เสียง ใช้ T1 [0,48), T3 [48,144), T5 [144,192), T2 [192,240) ที่ 24 fps ทั้ง Preview และ Export ได้ภาพตรงครบ 240 เฟรม ตรวจเสียงก่อนและหลังจุดตัด 47/48, 143/144 และ 191/192 พร้อมจุดในช่วงแรกและสุดท้าย โปรเจกต์ยังเก็บคลิปเดียว

**กรณีที่เคยไม่ผ่านและแก้แล้ว** การรวมช่วงติดกันเคยแก้ Comp ต้นฉบับตามสำเนา แก้การอัปเดตให้สร้างข้อมูลใหม่ แยก Undo ของแต่ละการเลือกและกันคีย์ลัด Timeline ดักปุ่มลูกศรของจุดตัด แก้การเขียน Prompt ล่าช้าทับฉบับแก้ไข และปรับ mock ใน `scripts/check-asset-workspace.tsx` ให้รองรับ URL เต็มของ Reveal in Finder โดยไม่เปลี่ยนพฤติกรรม Finder จริง

**ขอบเขต** ใช้ Hard Cut พร้อมเสียงของ Take ที่เลือก ถ้าจุดตัดอยู่ในทรานซิชันเดิมให้เลื่อนจุดตัดหรือย่อทรานซิชันก่อน เพื่อคงเวลาเดิมของช็อตถัดไป ยังไม่รวม Source slip, การเลือกเสียงแยก และ Dissolve ระหว่าง Take รายการเก่าแสดงข้อมูลเท่าที่เคยบันทึกไว้และระบุ Legacy เมื่อขาด setup ไม่ได้เรียกผู้ให้บริการที่คิดเครดิต ทดสอบ cleanup เฉพาะในพื้นที่จำลอง

### Shooting v2.57.0

27 ธันวาคม 2026 · อัปจาก v2.56.0 สำหรับ macOS Apple Silicon โดยใช้ bundle ID เดิม `studio.mediakie.desktop` และบันทึกการเปลี่ยนแปลงใน [README Update log](../README.md#update-log)

- **Build และติดตั้งแล้ว** `npm run desktop:build` สร้างแอป arm64 ตรวจลายเซ็นด้วย `codesign --verify --deep --strict` และทดสอบแพ็กเกจด้วย `node scripts/desktop/verify-package.mjs` ผ่าน สำรองแอปเดิมเป็น ZIP ตรวจไฟล์หลังแตกกลับ แล้วติดตั้งทับที่ `/Applications/Kai Media Studio.app` ตรวจไฟล์ตรงกับ build และเปิดด้วย `--smoke-test` สำเร็จ
- **ผลทดสอบเวอร์ชันนี้** `npm run lint`, `npm run check:sequence`, `npm run check:production` และ `npm run desktop:test` ผ่าน รวม Chrome 13 ชุด, Rust 7 รายการ และการกู้คืนหลังการเรนเดอร์หยุดกลางคัน
- **ทดสอบใน WKWebView** ใช้สำเนาแอปที่ติดตั้งกับข้อมูลชั่วคราวและวิดีโอสังเคราะห์สองไฟล์ ยืนยัน `/api/app-version` เป็น `2.57.0` สลับ Comp ไป T2 เปิดช่วงนั้นใน Shooting เห็นต้นทาง 120 เฟรม สร้าง New Bundle และอ่านไฟล์โปรเจกต์กลับได้ parent เป็น T2 โดยคลิปเดียวบนไทม์ไลน์ยังตัดไว้จากวินาที 1 ถึง 4
- **ขอบเขตการติดตั้ง** ใช้ลายเซ็น ad hoc สำหรับเครื่องนี้ ยังไม่ได้ทำ Apple notarization, ทดสอบ Windows หรือส่งงานเจนจริง การตรวจภาพเสียงรายเฟรมข้างต้นใช้ไฟล์ Preview และ Export จาก FFmpeg
