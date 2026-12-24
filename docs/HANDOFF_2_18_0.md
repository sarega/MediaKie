# Kai Media Studio 2.18.0 • Handoff Summary

**Date**: 24 December 2026 · **Branch**: `main` · **Installed macOS App**: `/Applications/Kai Media Studio.app` (`2.18.0`)

---

## 1. Completed Milestones (2.14.0 → 2.18.0)

| Version | Area | Key Deliverables & Files |
|---|---|---|
| **2.14.0** | **Editor P4–P7** | Zero-Render Metal GPU Compositor (`compositor.m`, `monitor.m`), Adaptive Preview `Auto/Full/Half/Quarter` (`previewQuality.ts`), Rational FPS `23.976–60` + Drop-Frame TC (`timebase.ts`), 16 Audio Tracks (`A1–A16`) & 4h validation (`check-p4-compositor.ts`, `check-p5-p7.ts`). |
| **2.14.1** | **2K/4K & Clip Upscale** | `1440p (2K)` & `2160p (4K)` export, per-clip Topaz upscale, interactive split-screen wipe compare (`UpscaleCompareCanvas.tsx`), non-destructive approve/rollback, and pre-export low-resolution warning. |
| **2.15.0** | **Shooting Mode Phase B (B1–B4)** | Provider Capability Matrix (`shootingModels.ts`), Deterministic Plan Compiler (`shootingCompiler.ts`), immutable `TakeSnapshot` & reload recovery (`shootingTakes.ts`), and Director Panel (`ShootingDirectorPanel.tsx`). |
| **2.15.1–2.15.2 & 2.16.1** | **Mobile / LAN QR Auto-Pairing** | Menu Bar **Show Mobile QR Code & URL** (`tray.rs`, `MobileAccessModal.tsx`, `qrcode.ts`, `desktop-sharing.ts`) with instant `/pair/<code>` login and multi-interface IPv4 binding (in-app top bar QR buttons removed in `2.16.1`). |
| **2.16.0** | **23 Verified Kie API Endpoints** | Full registry, validation, billing estimator, and mocked submit/poll suite (`src/models/dec24.ts`, `scripts/check-dec24.ts`) covering Seed Audio 1.5 (4), Seedance 2.6/Flash/2-Fast/V1-Pro-Fast (4), ElevenLabs V3/Multilingual V2/V4/V4-Turbo (4), Kling 4.5 Draft & AI Avatar Pro/Std (3), Muse Video 2.0 (1), Nano Banana 3 Segment & OmniHuman 1.5 Tools (3), Seedream 5 Flash/Pro Layers (4). |
| **2.17.0** | **Visual Cinema Presets** | Interactive Camera/Lens/Framing/Move/Aperture/Lighting preset modal with inline SVG optical diagrams (`cinemaPresets.ts`, `CinemaPresetPicker.tsx`) and natural-language cinematography compilation. |
| **2.17.1** | **Timeline Filmstrip Stability** | Eliminated playhead-scrub video thumbnail flicker (`SequenceEditor.tsx`, `TimelineFrameImage.tsx`) while preserving `&tile=frame` frame accuracy at fine zoom levels. |
| **2.18.0** | **Multi-Engine Prompt Enhancer + Phase C1/C2** | Opt-in Prompt Enhancer (`providers/prompt-enhancer.ts`, `SettingsModal.tsx`, `ShootingDirectorPanel.tsx`) switching between **Kie · DeepSeek** (`deepseek-v4-1-flash`), **Kie · Gemini Flash** (`gemini-3-8-flash`), and **Local Ollama / LM Studio** (default `gemma3`) with **Refusal Guard** + Manual Prompt Override/Reset (`S09`). Phase C1 Fit-to-Gap (`planFitToGapDuration`, `applyFitToGap`) and C2 Animatic/Hybrid Playback + Export Isolation (`src/models/shootingPhaseC.ts`, `scripts/check-prompt-and-phase-c.ts`). |
| **2.18.1** | **Whole-Second Gap Snapping** | Default 1s snap for V1 gap dragging (hold `Option` for sub-second precision), Shooting Mode `1s Snap / Fine 0.1s` toggle, and wired `applyFitToGap` directly into `SequenceEditor` Fill-Gap. |
| **2.19.0** | **Pro-NLE Ripple Insert/Close Gap** | Added **`+ Gap`** (`insertGapAtPlayhead`) and **`Close Gap (Ripple)`** (`rippleCloseGap`) across V1, Overlays, Titles, Audio (A1–A16), Markers & Shooting Tracks in 1 Undo while skipping 🔒 Locked tracks (e.g. BGM), plus track-lock-aware `Select →` (`scripts/check-ripple-gap.ts`). |
| **2.20.0** | **Pro-NLE Long-Take Feel (Group 1)** | Added **`J/K/L` Shuttle (1×–4×)**, **`Q/W` Ripple Trim Head/Tail** (`rippleTrimClipAtPlayhead`), **`I/O` Loop Range (`Opt+X` clear)**, **`Shift+←/→` (±10f)** with Thai layout fallback, and **Cursor-Anchored Pinch / `Opt+Scroll` Zoom + `Shift+Scroll` Pan** (`editorShortcuts.ts`, `SequenceEditor.tsx`). |
| **2.21.0** | **Adjustment Layers, `.cube` LUT & GPU Transitions (Group 2)** | Added **`.cube` 3D/1D LUT parser + 4 Film LUTs** (`cubeLut.ts`), **Adjustment Layers (`+ Adj` / `ADJ` lane)** merged into Metal GPU (`directPlayback.ts`), Web Preview, and FFmpeg Export (`production-export.ts`), plus 4 new real-time Metal GPU + FFmpeg transitions (**Dip to White, Slide Left/Right, Zoom Blur**) in `compositor.m` & `monitor.rs` (`scripts/check-lut-and-adj.ts`). |
| **2.22.0** | **Agentic Timeline Co-Pilot (Group 3)** | Added **`Co-Pilot`** (`timelineAgent.ts`, `providers/timeline-agent.ts`, `TimelineAgentPanel.tsx`) with Thai/EN instant 0-credit planner + Multi-Engine LLM planner (Kie DeepSeek/Gemini + Local Gemma), strict action sanitization, mandatory Preview Plan / Diff, 1-Undo atomic apply, and read-only 4K/2K audit (`scripts/check-timeline-agent.ts`). |
| **2.23.0** | **Phase C2 Complete (`Editing / Hybrid / Animatic`)** | Wired `Editing | Hybrid | Animatic` preview mode switcher + `Guide 🔊 / 🔇` bus mute directly into `SequenceEditor.tsx` preview canvas, closing out all planned Shooting Mode Phase A–C code deliverables. |
| **2.24.0** | **Director's Shooting Room** | Added Categorized **Scene Bin** (`Cast / Location / Props / Ref V/A` + `Isolate Scene` in `sceneBin.ts`), **In-Place Capture Frame → Bin** from Timeline & Video Refs, and **Director's Monitor Canvas** (`Program + Refs` / `Split Compare` / `Refs Board` in `SequenceEditor.tsx`). |

---

## 2. Prompt Enhancer Architecture & Safety Notes

- **Backend**: `providers/prompt-enhancer.ts` mounted in `server.ts`:
  - `GET /api/prompt-enhancer/config` & `PUT /api/prompt-enhancer/config` (stored in `<dataDir>/prompt-llm.json`, mode `0600`).
  - `POST /api/prompt-enhancer/enhance`
- **Engines**:
  1. `kie-deepseek` → `https://api.kie.ai/openai/v1/responses` (`deepseek-v4-1-flash`, reuses `KIE_API_KEY`).
  2. `kie-gemini` → `https://api.kie.ai/gemini-3-8-flash-openai/v1/chat/completions` (`gemini-3-8-flash`, reuses `KIE_API_KEY`).
  3. `local` → `<localBaseUrl>/chat/completions` (default `http://127.0.0.1:11434/v1`, model `gemma3`, no cloud filter, works offline).
- **Refusal Guard**: Detects safety refusal text or HTTP 400/403 policy errors, returns `{ ok: false, blocked: true, enhancedPrompt: originalPrompt }`, never overwrites user prompt, and offers a 1-click retry with Local (`gemma3`).
- **Tag Protection**: Required reference tags (`@Image1`, `@Video1`, `@Audio1`, etc.) are checked and preserved; deterministic compiler remains the default with zero automatic LLM calls.

---

## 3. Remaining Open Items (Next Session Queue)

### A. UI Wiring Follow-Up for Phase C1 / C2 (Completed in 2.18.1 & 2.23.0!)
- [x] Wire `applyFitToGap` directly into `SequenceEditor` Fill-Gap + whole-second gap snapping (`2.18.1`) + Pro-NLE Ripple Insert/Close Gap (`2.19.0`).
- [x] Wire `PlaybackPreviewMode` (`Editing / Hybrid / Animatic`) toggle + Guide Audio Mute button into `SequenceEditor` (`2.23.0`).

### B. Real-World QA & Hardware Verification (from `MIGRATION_HANDOFF_2_13_4.md` & `SHOOTING_PLAN.md`)
- [ ] **A.5.8 Mac Real-Production Baseline**: Measure on a real production project copy (Trim → Play immediate p95 ≤ 150 ms, 25 fps re-check, Metal GPU frame time & RSS).
- [ ] **P2–P3 Hardware Audio Loopback**: Measure slider-to-speaker latency (target p95 ≤ 50 ms), audio device hot-swap, no-output machine, long-form drift, and >512 MiB PCM chunking.
- [ ] **C3 Director Scene Acceptance**: Test full 5-minute Shooting Mode workflow end-to-end with real media and approved live provider budget.
- [ ] **macOS Signing / Notarization**: Current bundle uses local ad-hoc signing (`-`). Add Apple Developer ID + notarization when ready for external distribution.
- [ ] **Windows Build & QA**: Run `npm run desktop:windows` on real Windows hardware (NSIS, WebView2, Direct3D/fallback, data migration & rollback).

### C. Future Phase D (Post-Acceptance)
- [ ] **Assistant Director**: Script → structured JSON breakdown (Characters, Locations, Timing, Camera/Lens presets) → Library matching → Preview Diff → single Undo apply (reuses `providers/prompt-enhancer.ts` engine config).
- [ ] **Scene Collection & Master Timeline** (nested sequences), **3D Previs**, and **Hybrid VFX Plates**.

---

## 4. Quick Verification Commands

```bash
npm run lint
npm run check:shooting
npm run check:dec24
npm test
npm run desktop:prepare
CARGO_NET_OFFLINE=true node_modules/.bin/tauri build --bundles app
```
