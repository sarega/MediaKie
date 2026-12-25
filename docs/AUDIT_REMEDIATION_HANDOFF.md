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
| **Wave 2** | **P1 (High / Parity & Stability)** | แบ่งเป็น 3 Sub-waves: **2A** Export Reliability (✅ v2.52.0) · **2B** Effects & Native Metal Parity (⬜) · **2C** Editing & Shooting Stability (⬜) | 🔄 **กำลังดำเนินการ (2A เสร็จแล้ว)** | 2026-12-25 |
| **Wave 3** | **P2 (Hardening & CI Coverage)** | ผูกเทสต์ทั้งหมดเข้า `npm test`, เพิ่ม E2E Parity Tests, ล้าง Dead Code (`clypra`), ปรับปรุง 4K Keyframe `zoompan` | ⬜ **รอดำเนินการ** | — |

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

### Wave 2B — Effects & Native Metal Preview Parity
- [ ] **Adjustment Layers Time-Ranged & Cache Invalidation**:
  - เพิ่ม `adjustments` ใน `previewRecipe()` (`src/models/sequencePreview.ts`, bump `sequencePreviewProtocol`)
  - เปลี่ยนจาก midpoint sampling เป็น time-ranged pass (`offset..offset+duration`) ทั้งใน `compositor.m` และ `production-export.ts`
- [ ] **Real `.cube` 3D/1D LUT & Identity LUT Math Fix**:
  - แก้บั๊ก 1D per-channel lookup + 3D trilinear interpolation + `DOMAIN_MIN`/`DOMAIN_MAX` ใน `src/models/cubeLut.ts`
  - เก็บไฟล์ `.cube` ใน project library และประยุกต์ใช้จริงผ่าน `CIColorCube` (Metal) + `lut3d` (FFmpeg) พร้อม `lutIntensity`
- [ ] **Native macOS Preview (`MacMonitor.tsx`, `monitor.m`, `compositor.m`, `timeline-mixer.m`)**:
  - เพิ่ม `props.titles, props.quality, props.fps, props.pictureDuration, props.duration` ใน `MacMonitor.tsx` `useLayoutEffect` deps
  - แก้ `monitor.m`: อัปเดต `target` ตอน `pause` (กันเด้งกลับ `00:00` เมื่อปรับ slider ตอน pause), เพิ่ม `BOOL loading` flag กัน `reuseSurface` race, wrap `seekToTime` completion handler บน main queue
  - แก้ `compositor.m`: crop `imageByApplyingGaussianBlurWithSigma:` กลับเข้า finite extent ก่อน `CIVignette` (แก้ *Dreamy Glow* + ขอบ overlay เลอะ), ย้าย `NSStringDrawing` ขึ้น main thread, สเกล `fadeIn+fadeOut > span` แทนการคืน `NO`, แยก `titleCacheBytes` จาก `imageCacheBytes`
  - แก้ `timeline-mixer.m`: เลี่ยง `[item timebase]` บน CoreAudio real-time thread
- [ ] **Browser & Match Seam Parity**:
  - แก้ `clipMotionTransformAt()` (`src/models/sequence.ts`) ให้ตรงกับ Native & Export (`pan-left` `-8%→+8%`, zoom `1.18×`, pan `1.16×`)
  - ต่อ `Compare original` (`bypassColorPreview`) ให้ทำงานบน `MacMonitor` / `DirectMonitor`
  - แก้ Match Seam double-zoom หลัง Manual Match และเชื่อม `useLiveMatches` chain จาก clip 0

### Wave 2C — Editing & Shooting Stability
- [ ] **Track-Level Lock**: แก้ off-by-one `A0` → `A1` ใน `applyClipSpeedWithRipple` (`sequence.ts`) และ `insertExtendedClipAfter` (`clipExtend.ts`) + เพิ่มปุ่ม `🔒` บนหัวแทร็กใน `SequenceEditor.tsx`
- [ ] **Audio Speed Consistency**: แก้ `ClipValueSlider` ป้าย `"Audio speed"` (เดิมแสดง `"Volume"`), แก้ `AudioFades.tsx` และ split/trim/snap/ripple/beats ให้ใช้ `clipSpeed` / `clipDuration`
- [ ] **Editing UX & State Safety**:
  - แยก auto-save ออกจาก `<fieldset disabled={busy}>` ใน `ProductionStudio.tsx` และใช้ functional `setStudio(prev => ...)`
  - Coalesce range sliders ไม่ให้ flood ประวัติ Undo 50 ขั้น
  - แก้ `Q` head ripple trim (`rippleTrimClipAtPlayhead`) ให้ shift overlays/audio/titles ภายในคลิปได้ถูกต้อง
  - ส่ง `sequence.dropFrame` เข้า `timelineTimecode()`, แก้ `libraryWidth` typo (`L3652`), แก้ Title textarea ลบตัวสุดท้ายได้, เคารพ `Snap OFF`
- [ ] **Shooting Stability**:
  - ส่ง `sequenceId={activeSequence.id}` จาก `ProductionStudio` → `SequenceEditor` แยก Takes ข้าม Named Sequences
  - แก้ `reconcileTakeJobs` submitting race (ใส่ grace window)
  - แก้ `Last Frame → Ref Track` เมื่อ playhead เลยจบคลิป V1 สุดท้าย
  - แก้ `onAddRegion` ใน `ShootingTracks.tsx` ให้ตรวจ `role` + `isTrackCompatibleWithRegion`
  - แก้ `Retake` ให้กู้ playhead/`spanSec`/`modality`/`excludedIds`/`resolution`, และแยก Batch Upscale state ออกจาก unmount ของ `SequenceEditor`

---

## Wave 3 — P2: Hardening, Test Wiring & Cleanup ⬜ PENDING

- [ ] ผูก `npm run check:sequence`, `scripts/check-clip-upscale.ts`, `scripts/check-shooting-b.ts`, `scripts/check-wave1-p0.ts` เข้า `npm test` ใน `package.json`
- [ ] เพิ่ม Regression Tests สำหรับ Wave 2 (Stall watchdog, Clear cache recovery, ProRes LT `yuv422p10le`, Thai `/api/download`, Identity LUT 1D/3D, Adjustment Layer partial-clip + cache invalidation, `MacMonitor` pause→style, Track Lock `A1`, `sceneRules.ts`)
- [ ] ล้าง Dead Code (`src/components/ClypraEditorHost.tsx`, `src/editor/clypra/*`, `VITE_USE_CLYPRA_EDITOR`)
- [ ] ปรับ `keyframeTransformFilter` ให้ไม่ต้อง `pad=6*iw` ที่ 4K (แก้ปัญหา `zoompan` clamp `z <= 10` และ RAM spike)
- [ ] ปรับ Payload JSON Inspector ให้แสดง wire JSON ใกล้เคียงจริงและซ่อน `__*` internal keys
