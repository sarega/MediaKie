# MediaKie — HyperFrames & Bloodshot Production Engines: Codex Handoff v0.1

**Date** · 2 January 2027 (Bangkok)

**Status** · E0, H1–H2, B1–B3 and E1 implemented and tested on MacBook Air M1. Mac Studio performance and compatibility remain open.

**Repository** · `~/Documents/GitHub/MediaKie` (3.0.14 · implementation started from `3711338` on 3.0.13)

**Intended reader** · the next development session. Read the implementation log and §15 before changing either engine.

## Implementation log · 2 January 2027

Start with the [macOS runbook](MediaKie_Production_Engines_Runbook.md) for the workflow, package inventory, dependency pins, storage, recovery and test commands. This log and §15 take precedence over the historical plan and earlier snapshots below. The development tests used local media and a simulated Cinema take. Version 3.0.14 includes the editor, reviewed render controls, the update checks and the [offline guide](../../manual/README.md). Optional renderers require separate installation. For the release checks see the [packaged Mac workflow](MediaKie_Production_Engines_Runbook.md#verify-a-mac-release).

### E0 and current compatibility

- The original SDK spike and H1 acceptance used 0.10.82 before H2 started. The current checkout pins SDK, core, player, parsers, lint, Engine and Producer to 0.10.87. The H1 native test also passed on this set. Both worker releases have separate exact lockfiles and tree hashes. Use `engines/hyperframes` and `engines/hyperframes-0.10.82`. The Studio studies and compiler use Bloodshot 0.1.2 with Blood 0.0.23-f3fc22cb0. Current version gates and storage are in `src/models/productionEngines.ts`, `providers/{engine-packs,bloodshot-packs,engine-storage}.ts`.
- Project-owned contracts are MotionDocument v1, SceneSpec v1, source revision references and linked asset metadata in the existing production.json. Jobs bind project identity, revision, immutable reviewed input, engine selection and profile. Jobs and unapproved bytes are transient. Saved outputs carry stable hashes, source references and job IDs. Review remains separate from save and application. The seven reviewed Agent kinds remain unchanged. General execution and arbitrary source stay disabled.

### H1 accepted on this Mac

- Use Video Editor → Explainer → Choose source (when a timeline is open) → Create layers from brief. Thai/English quotes, script blocks, supplied chart/diagram rows, layout, entrance, palette and closing copy feed the existing cue system. Device templates are deterministic. A model may additionally supply a strictly typed motionPlan on media.propose, subject to the same review, receipt, ID and capability checks. No raw HTML, CSS, code, installer or renderer controls are available to the model.
- Save source writes a new immutable project Library motionSources revision without saving the open Timeline, creating a sequence or rendering. Source picker opens any revision. Historical edits save a copy. The active Explainer can explicitly create a timeline and resume rendering. The prior combined create-and-render path remains. Audio bindings, camera tracking and procedural plates remain in their original Explainer projects. Independent Motion sources support typed visual cues on matte, photo and video plates.
- src/models/{motionBriefPlan,motionBrief,motionKeys,motionDocument,motionComposition}.ts, providers/motion-sources.ts, src/components/motion/{SourcePicker,ExplainerDialog,CueEditor}.tsx. The API validates media, active format, revision, selected proposal and job. Asset usage and project archive validation cover source history. App-owned keyframes and alpha are resolved per integer frame before the sealed player. Layer history is local undo/redo plus durable immutable snapshots.
- npm run check:motion-source-webkit passed with two fresh native WKWebView processes at 29.97 fps, Thai brief, three layers, editable video reference, keyframe edits, source-only save, reopen and version 2 render. Verified a 30-frame 1280×720 alpha ProRes file with transparent/visible pixels, repeat decode and differing intro/outro. Chromium check:production-agent-browser verified a genuine job-bound save and changed overlay only. check:production-agent includes a local HTTP fixture, simultaneous writes, stale, invalid, foreign references and 8 timebases. Lint, language, build, harness and standalone production library tests passed. No paid inference or app installation.

### H2 accepted for reviewed typed layers on this Mac

- After the H1 WKWebView gate, added the app-owned capture page and worker under `engines/hyperframes`, `providers/{hyperframes-render,engine-jobs,engine-worker,engine-media}.ts`, `src/components/engines/EngineRender.tsx` and MotionRenderSheet. The first pass used Engine, Producer and SDK 0.10.82. The current pass uses the 0.10.87 family. Producer config drives Engine frame capture. The app controls encoding, duration, layer data, verified local media, output and the only allowed page. The canvas only accepts resolved drawing data. Arbitrary model HTML/JS stays disabled. There is no claim of general native or browser isolation.
- Open a saved Source, select one included shot and choose Render this shot. Preview MP4 at 15 or 24 fps, full-rate silent MP4, MOV with ProRes 4444 alpha and VP9 WebM with verified alpha have separate approvals for render and Library import. Each output links the exact source ID, revision, selected row, input hashes, engine stamp and job. Only a saved ProRes overlay offers direct Apply, to an explicit compatible V1 shot. Other formats remain Library assets. Layer edits and audio stay separate. One active worker, cancellable child groups, bounded scratch and 10-minute ephemeral review storage. A restart reopens durable outputs and editable revisions, never resumes an unapproved save.
- The first `npm run stage:hyperframes` reproduced the 0.10.82 offline package from its own lock with lifecycle scripts disabled. It contained 6,938 files and 92,662,141 bytes. The current 0.10.87 package has 6,943 files and 92,741,763 bytes. Both exclude the existing browser, Node and media binaries. `npm run check:engine-hyperframes` measured about 1.6/2.0 s for 640×360 preview, 2.7 s MP4, 3.0 s VP9 and 3.6 s alpha MOV for a 30-frame 1280×720 Air fixture at 30000/1001, excluding approval and pack verification. Output timing, transparent and visible pixels, no-write review, cancellation and tamper rejection verified. `npm run check:engine-desktop` used a disposable desktop session, real Engine Manager install, smoke, enable, Chromium shot preview/save/apply, actual H.264 timeline export over V1 at 60 frames, then a fresh desktop server and native WKWebView restored the saved source, overlay and playable 15 fps preview with no mutation. No user installation.

- On the current 0.10.87 set, `npm run check:engine-hyperframes -- --rates --versions` passed all 24 outputs. Portrait charts and square diagrams each used H.264, VP9 alpha and ProRes 4444 across the set of 23.976, 24, 25, 29.97, 30, 50, 59.94 and 60 fps. Each project clock retained all three derivatives and the same source. Tests decoded the approved thumbnail, checked a still plate and verified previous assets and Timeline data. FFprobe can approximate WebM's integer-nanosecond duration at 59.94. `providers/engine-media.ts` checks every decoded presentation time against the rational clock. A 2 ms shift of one WebM frame and a mistaken 60 fps both fail.

- A long capture test exposed a browser startup stall before the first frame. `providers/engine-capture.ts` allows one restart only for a still-empty capture after the previous worker closes and the approved inputs and runtime pass verification again. `npm run check:engine-manager` includes real stalled-child, cancellation, partial output, changed input, timing and shutdown cases.

### B1 accepted on this Mac

- The optional Studio studies pack contains unchanged Island Run and a separately compiled pair of presets in `engines/bloodshot/previs.blood`. The runabout and reading room use the actual 12 exposed CLI parameters. See `src/models/productionScene.ts` for ranges and units. Artist controls cover position, yaw, width, sRGB colour, camera height, travel, vertical FOV and key light position. Scene, export isolation, linear RGB and renderer arguments are resolved by the app. The approved Agent proposal, immutable source and renderer digests are checked again at save. Camera Lab can open the studies independently. All use path tracing.
- `npm run check:engine-bloodshot` exercised the disposable project API, CLI parameter inventory, both Metal stills, changed pixels, invalid and stale approvals, explicit Library save, re-open, cancellation and shutdown. On the M1 Air a 48-frame 24 fps room shot took 11,278 ms (960×540 2 SPP), 67,268 ms (1280×720 8 SPP) and 419,115 ms (1920×1080 24 SPP). The 1080p H.264 result was 2,901,189 bytes. These are local samples. Changing exposed values does not invoke the compiler.
- A later laptop sleep exposed a wall-clock timeout in the fixture. Active job timing, progress and test deadlines now use a monotonic clock. The simulated 30-minute clock jump passed. A separate lid closure interrupted a scene benchmark. Reports now reject a gap in sampling of a minute or more. A fresh Metal run with per-frame timestamp checks passed at 540p, 720p and 1080p in 11.247, 67.332 and 418.002 seconds respectively.

### B2 accepted on this Mac

- Camera Lab → Export files → Bloodshot Previs uses the current shot. Reopen a saved source to re-render a pinned sample or explicitly refresh from that shot. The dialog can be minimized during compilation. The Studio studies pack and the separate compiler pack can be enabled independently. The original Camera Lab remains the interactive preview. A reviewed Camera Lab blockout from the existing director follows the same path as a manual scene.
- `src/components/workshop/stageSpec.ts` samples the existing camera path and object transforms at each integer frame. Right-handed metres, Y up, quaternion xyzw, vertical FOV = 2 atan(sensor width / (2 × 16:9 × focal length)). 16:9 only, 2–180 frames, 16 groups including the set, 180 primitive parts, 4 static GLB instances. One body pose per shot. Unsupported meshes and unapproved assets are rejected. Integer clock inside the paired Blood release, MP4 timestamps remapped without re-encoding at 24000/1001, 30000/1001 and 60000/1001.
- `providers/{scene-compiler,blood-source,scene-sources}.ts` verify the pack and Apple CLT hashes, compile only generated numeric/enum literals against a verified private copy, check arm64 Mach-O, hash, lint and render. There is no submitted Blood, source path or executable field. This is native user-level execution. Private scratch, process groups and sampled limits do not establish an OS sandbox. Free-form code stays off. Time limit 360 s for the compiler, scratch limit 1,400 MiB and sampled group RSS guard at 3,584 MiB. Cache holds at most four previously successful binaries in memory. Rebuilding uses canonical project inputs and the pinned tuple. No cached executable is loaded from a project.
- `npm run check:engine-scenes` passed real Metal on M1 Air. Cold install with smoke 94.6 s. Two 12-frame shots compiled in 90.2 and 100.9 s, then reused their binaries in 8 and 7 ms, with 540p 2 SPP H.264 render and verification in 1.93 and 2.76 s. Sampled peak RSS 1,679,622,144 bytes, scratch 645,097,239 bytes, CPU 391.4% across cores. These are sampled worker group totals, not GPU utilization. Verified 24 and 30000/1001 fps, 0.5000 and 0.4004 s. A revised pan and animated object changed pixels. Rendered silhouette bounds vs the editor camera's projected corners were within 0.81 px at 480×270. Compilation and Metal render cancellation, retained source revisions, cache invalidation and scratch cleanup passed.

- On the subsequent compiler pass, reversing object field order in both reopened SceneSpecs left the source and matched binary unchanged. User edits to the pan, movement or input model still forced a new build. The verified source digest is retained independently of the order-insensitive build key.

### B3 accepted on this Mac

- `providers/{scene-glb,scene-sources,scene-reference,project-archive}.ts`, `src/models/{sceneModel,sceneCinema}.ts`, Camera Lab object controls, the 3D viewer and `CinemaReference.tsx` handle the static bridge. Source, GLB snapshot and rendered movie remain independent. The strict self-contained, opaque, indexed GLB subset excludes rigging, animation, texture maps, external references and compressed geometry. See the runbook for limits.
- Real studies produced a 9,436-triangle vehicle and 7,432-triangle seat. Two Camera Lab snapshots at frames 0 and 11 confirmed movement. A separately constructed GLB entered through the project Media Pool and rendered in Metal. The desktop shot with placed models exported 51,736 triangles across 15 materials, was imported again, then reopened in a fresh native WKWebView for object and camera edits. Static validation includes a malformed file suite and archive integrity checks.
- The Camera Lab renderer uses one verified GLB per project reference across Blockout, Look, storyboard pictures and the main or extra object placements. `check:engine-static` covers distinct transforms, hidden objects, a changed file, scoped URLs and an angled model whose support height differs from a box by up to 0.565 m. Pitch and roll use the actual mesh when sampling the scene. A missing mesh stops sample preparation in the editor. Wire, Depth and IDs retain their proxies. The final Metal pass exported the rotated vehicle at frames 0, 6 and 11. The largest absolute difference across all six bounds from the editor mesh was below 0.000001 m. See the runbook for the measured values and the local report name.
- Both the saved reference video and extracted start/end frames opened editable Cinema drafts. The offline Cinema substitute was a local colour pass. The final hybrid fixture decoded every one of 180 frames at 30000/1001 and checked alpha at frames 14 and 134, a real Bloodshot clip, the local colour pass, an original V1 shot and non-silent AAC. Mixed input colour tags previously reset the FFmpeg filter graph and lost a frame. The conforming pass now preserves the continuous frame clock. No paid provider was invoked.

### E1 accepted on this Mac

- `providers/{engine-manager,engine-download,engine-packs,engine-files,engine-worker,engine-jobs}.ts`, `src/components/engines` and Settings provide desktop-only maintenance. Explicit verification checks the host, dependencies, complete package and smoke result. Installation defaults to OFF. The current HyperFrames download uses a locked npm recipe. Offline packages work without a registry. Source, timeline and media can reopen after removal.
- Storage details include free space on the engine volume. The compiler checks for 1,578 MiB free on its scratch volume immediately before each cold build, including installation smoke. A low-space trial stopped before the compiler ran. Test input staging on macOS uses APFS clones where available to reduce duplicate copies. The actual package checks, installation and compile limits remain active.
- The two real HyperFrames versions passed upgrade, stale preview rejection, explicit SDK migration, identical frame digests for the fixture and rollback. A version label from an upstream update check cannot authorize an install. Tests also cover a failed candidate, dependency or package changes, unknown versions, concurrent saves, shutdown and cleanup. Compiler smoke and real rendering use private app-owned inputs under normal user privileges. No general OS sandbox is claimed.
- `npm run check:engine-desktop -- --compiler --bundled-tools --report` passed on the Air with the current development server and the hash-checked Node, FFmpeg and FFprobe from the existing Mac bundle. It covers three optional installs in a disposable workspace, Chromium review, Library import, applying and replacing one selected overlay, two native WKWebView restarts, asset reuse, removal and project ZIP transfer. Both Blockout screenshots passed direct camera-buffer checks for the painted body and dark vehicle details. The normal user workspace and installed app were unchanged. The Studio M1 Max was offline. Repeat the runbook on that host before adopting any Studio performance target.

- A real desktop restart after forced termination during an unsaved review rejected the stale Save request and removed only marked scratch data. An archive with a modified Motion plate and a recomputed file manifest was rejected. A matching legacy input with no catalog digest restored using its render record. The full report writes the local example ZIP, hybrid MP4, transparent MOV, static GLB and screenshots to `build/ProductionEngines/inspections/desktop`.
- A clean desktop can explicitly restore the approved 0.10.82 pack from the offline inbox for a portable older source, without first installing 0.10.87. The earlier package has its own confirmation digest. Switching OFF and ON again invalidates a pending review. The user can recheck the runtime and request a fresh render in the same dialog. A failed candidate cannot replace an active version.

### Air regression checks · 2 January 2027

- Both `check:motion-source-webkit` and `check:motion-webkit` passed on 0.10.87. The independent save and reopen test decoded 30 ProRes alpha frames at 30000/1001. The original Motion test covered Thai text, charts, Camera Lab, prompt cues and a named timeline.
- `check:workshop` passed end to end, including GLB scene transfer, storyboard, the detached Agent, camera selection, Plan, World and Objects. An earlier Chromium session disconnected during an empty selection. The focused `check:viewport` and the complete suite both passed on rerun without changing the selection code.
- The reviewed browser routes, Director and the existing Island Run render and browser checks passed. The original preset decoded as four seconds at 540p on Metal. Director used local Kanya and a simulated provider for the separate charge approval. No live paid service was called.
- Mac Studio M1 Max was offline at the 18:57 Bangkok check. The Air measurements cover this workstation only.

## Historical local implementation update · 2 January 2027

This first pass predates the implementation log above. It records the initial SDK decision and test order on main at 3711338 with pre-existing changes.

- **E0**. Darwin arm64, Node 24.22.1, Homebrew ffmpeg and ffprobe in /opt/homebrew/bin. Disposable npm spike verified SDK setText, undo, redo and custom in-memory write/flush before changing the project lock. Pinned @hyperframes/sdk 0.10.82 alongside matching core, player, parsers and lint. Only one package added. See package-lock.json for npm source and SHA-512 integrity, package LICENSE files for Apache 2.0. SDK occupies 464 KiB locally. Lazy composition chunk measured 532.48 kB (160.99 kB gzip). Producer 0.10.82 exists in npm but was neither installed nor certified. Keep using the sealed player.
- **Inventory**. src/models/productionEngines.ts holds the versioned inventory and offline capability descriptions. providers/production-bloodshot.ts consumes the pinned Coast version and SHA-256. The existing seven-kind registry and readiness checks remain authoritative. No new Agent tool enabled. Install manifests, full dependency/NOTICE audit and dedicated render-job contracts remain open.
- **H1**. In an approved Motion handoff select Motion → Compose layers on a single eligible cue. Try “Night sky | Chiang Mai”, a bars command with numeric rows or a diagram command with step rows. Without a subtitle the lower third uses the section number. The SDK batches text/timing over generated placeholders. Only typed cues persist via ExplainerPlan v1. No HTML playback, model code or new endpoint. See src/models/motionComposition.ts, motion.ts, motionTrack.ts, motionAgent.ts and src/components/motion/{ExplainerDialog,CueEditor}.tsx. Title motion supports start/end position and linear or ease-out interpolation. Undo/Redo is per focused row and resets on navigation/resize. Create timeline without rendering explicitly creates a new timeline version with narration off. Resume renders separately. The existing combined action remains.
- **Evidence**. npm run lint, check:language, check:harness (including check:production-agent, check:director and check:motion), check:production-bloodshot and build passed. check:director-ui passed at baseline. Chromium required an outside-sandbox retry after SIGABRT. check:production-agent-browser passed with SDK compose/undo/redo, no pre-save mutation, source-only timeline, ProRes retrieval, reopen, title edit, new overlay and retained original asset/base clip. See scripts/check-production-motion-handoff{.ts,-ui.mjs}. Three typed fixtures cover photo, chart and video diagram. A separate timing smoke checked 24 cases across eight rates. check:production-bloodshot-render and check:production-bloodshot-browser passed on local Metal.
- **Follow-up**. The implementation log above records the subsequent Source, brief, keyframe, native WebKit and export work. Permanent history consists of immutable typed snapshots. Fine-grained undo and redo are editor-local.

## 0. Objective / คำสั่งงาน

ขยาย Production Agent จากเครื่องมือที่ส่งข้อเสนอเข้าแบบฟอร์มเดิม ให้สามารถสร้าง **editable generative Motion และ editable procedural 3D** ผ่าน API/Tool Registry ของ MediaKie โดยยังคงหลักการ non-destructive, Library-first, user-approved generation และไม่มีสิทธิ์แก้ไฟล์ระบบของ Agent

Production Agent is a **film-production assistant**, not a development agent. It must never receive shell, arbitrary filesystem access, process execution, arbitrary URL fetching, credentials, installation tools or generic code execution. The app owns the renderer, asset access, compiler, sandbox, job queue and final Library writes. Keep the existing Image / Video / Voice / Music / Sound flows intact, and integrate the three production modalities (Cinema, Motion, 3D) through the existing project, shots, Library, Camera Lab, Explainer and timeline rather than separate incompatible projects.

**Priority:** Phase E0 audit → H1/H2 HyperFrames SDK authoring → B1/B2 Bloodshot parameterized / typed scenes → B3 asset bridge → E1 runtime management and hybrid workflow. E1 runtime manifest and safety interfaces can be started in parallel with H1/B1, but do not enable new engines before their acceptance gates. H and B work can be assigned to separate sessions with explicit file ownership.

## 1. Read first and protect existing work

- [Universal Agent Harness and Production Director Master Spec](MediaKie_Universal_Agent_Harness_and_Production_Director_Master_Spec_v0.1.md)
- [Implementation Status — current verified baseline](MediaKie_Universal_Agent_Harness_Implementation_Status_v0.1.md), especially Engine follow-up.
- [Bloodshot Integration Development Spec](MediaKie_Bloodshot_Integration_Development_Spec_v0.1.md), especially §15 and existing static GLB interchange contract.
- [Bloodshot Island Run experiment](../../experiments/bloodshot/README.md)
- Root [AGENTS.md](../../AGENTS.md): Mac releases locally, no CI/deploy unless requested, accessible ToggleSwitch preference.

Run `git status --short`, `git rev-parse HEAD`, check AGENTS and package scripts, inspect current implementation and any other session's changes. The previous session left substantial uncommitted tracked/untracked work (Harness, Production Agent, Director and the engine adapters); **do not reset, clean, stash, overwrite or assume that main/GitHub alone contains all of it**. Get a fresh status before edits. Work in scoped files; coordinate concurrent changes to App, ProductionStudio, registry, Library, package lock and Settings. Do not commit/push/version-bump/build to Applications unless requested. Do not copy experimental `build/` binaries, model assets, private projects or auth/config to Git. Repo Markdown is the authoritative handoff, not ChatGPT Library.

## 2. Verified baseline and honest limitations

| Capability | Already working (real tests unless marked) | Outstanding |
|---|---|---|
| Production Agent | Typed `media.propose` + bounded scoped reads, review/send receipt, project/revision checks, genuine job ID with immutable intent, no shell or direct filesystem. Device/local/Kie routes; model fixtures, not paid inference. 7 media kinds; 3D conditional. | Approved multi-task/batch orchestration; real OpenCode SDK provider discovery still not certified; do not unblock shell as a workaround. |
| Image / Video / Voice / Music | Actual User Review opens normal editable Create forms. | No automatic paid dispatch; uses existing estimate / confirmation / queue / save. |
| Sound/SFX | Actual UI opens editable Sound Studio; independent approval; mock ElevenLabs API + Library refresh, no paid call. | Richer audio workflow if later requested; no expansion needed for this task. |
| HyperFrames (Motion / Explainer) | Actual @hyperframes/core + player 0.10.82 in sealed iframe, typed cues / existing restricted animation pipeline. Real Chromium render creates tagged ProRes QuickTime MOV in Library; editable source/cues survive; external revision guard; real end-to-end browser passed. | General authoring from free-form brief/reference; SDK composition edit/persist/patch APIs not integrated. Current unrecognized prose becomes an editable title, not an arbitrary generated animation. Do not misrepresent it. |
| Bloodshot | Actual local Metal 960×540/24fps/96f/4s H.264 silent Coast/Island Run preset, preview then separate Save to Library. Real Chromium end-to-end succeeded (~34.7 s total). Actual server cancellation, concurrency, stale guard and media decode/import tested. | Fixed audited executable only (two planes/island), no new scene, camera/editable GLB connection through Agent yet. Separate prior experiment proved static GLB export + Camera Lab import/edit/reopen, not live round-trip. |
| Runtime packaging | Existing HyperFrames npm packages bundled in source/build; Bloodshot runtime provisioned on Air in build/ only; fixed SHA-256 gate; FFmpeg available. | Installed MediaKie app not updated; Mac Studio not reachable/benchmarked; optional installer / runtime manager / upgrade certification not built. |

### Pinned versions / physical measurements

These data were measured on MacBook Air M1 (8 GB), 2 Jan 2027, in the actual development checkout and previous pilot. Values from du are approximate MiB, not compressed download size or incremental app bundle cost. No new runtime was installed for this handoff.

| Installed code/runtime | Approx. size (MiB) | Notes |
|---|---:|---|
| HyperFrames core 0.10.82 + player 0.10.82 | 19.4 | core 17.6 + player 1.8; npm tree, not bundled output. |
| All `node_modules/@hyperframes` packages | 23.6 | core/player/lint/parsers/share/studio-server. SDK/engine/producer/CLI authoring dependencies not installed as an independently verified full toolchain. |
| Existing player ESM JS / global JS | 137 KiB / 230 KiB | MotionLayer compiled chunk 166 KiB; other dependencies/chunks not attributed. Do not double-count. |
| Fixed `target/coast` executable | 6.52 | Exactly 6,834,210 bytes. Native compiled scene, not a reusable generic scene compiler. |
| Blood toolchain (compiler + pkg) | 234.0 | `.toolchain/blood-0.0.23-f3fc22cb0`. |
| Bloodshot release/source tree including compiler + target | ~323 | In build/Bloodshot-Pilot/runtime/bloodshot-0.1.2. |
| Entire Bloodshot pilot runtime root | 342.5 | 350,716 KiB, includes scratch/cache/home. Optional installer size not yet measured; do not assume all this must ship. |
| Existing FFmpeg Homebrew 9.0.2 directory | ~52 | Excludes external dependency footprint; may reuse trusted existing binary or ship known distribution. |
| Existing Google Chrome.app | ~1.5 GiB | Already installed, not an extra cost of current embedded HyperFrames. Headless Chrome/Chromium distribution and dependency sizes for full Producer must be measured. |
| Current installed Kai Media Studio.app | ~316 | Not the new uncommitted working-tree build. |

Bloodshot v0.1.2 commit `51d990d40acee1a1f05b49c5e3b9806cad23548a`; Blood v0.0.23 commit `f3fc22cb0beab5bef698feaf274a7d472deb61af`; pinned Coast binary SHA-256 `af3ef66789325620e4f1739ad49478c517a2901538c0d94ab25a414a2d448076`.

Actual prior isolated render of the same 4 s clip:

| Profile | Dimensions | FPS / SPP | Measured render wall time |
|---|---|---|---|
| Previs | 960×540 | 24 / 2 | 18.44 s |
| Final | 1920×1080 | 24 / 24 | 786.88 s (~13.1 min) |

Prior compile/lint ~19.42 s (separate). One run, not a promise, CPU process RSS is not total unified/GPU memory. Current guarded preview HTTP route also rendered ~24–27 s including service/import; real Browser 34.72 s. Profile on Mac Studio M1 Max 32 GB before setting target FPS/throughput, do not extrapolate from Air. Retain existing 540p preset until replacement passes.

Current dev local runtime: `build/Bloodshot-Pilot/runtime/bloodshot-0.1.2/target/coast`; packaged-app provision location: `<dataDir>/bloodshot-runtime/bloodshot-0.1.2/target/coast` or trusted server process environment `MEDIAKIE_BLOODSHOT_RUNTIME`. Never let HTTP/Agent supply that path. Source/build folders and binary may not exist on another machine, especially after clone/pull.

## 3. Target architecture — common production data contracts

```text
Production Agent / Universal Production Director
    (brief, shot, consented refs, project memory, duration, intent)
                       |
        Existing MediaKie Tool Registry (validate)
                       |
         Typed Plan / MotionSpec or SceneSpec (review)
                 /                         \
     HyperFrames Authoring Adapter      Bloodshot Scene Adapter
     SDK composition + patches          Camera Lab + approved templates
       |                   |                 |                   |
     editable source    render worker      source + GLB      compiler / Metal worker
       |                   |                 |                   |
       +-------------------+-----------------+-------------------+
                           |
          Project-scoped Library + versioned source + render metadata
                           |
              Animatic / Camera Lab / Explainer / Timeline
        3D previs → existing Cinema model reference → Motion overlay
```

Do not introduce a parallel project/asset database. Source and render are separate linked assets/revisions. Model produces declarative content only. The **app** selects runtime, safe renderer settings, verified input assets, output paths and allowed command, never the model. Keep portable project data engine-neutral at its root; an adapter translates to a pinned engine version; preserve any engine-specific editable composition/source separately. Do not flatten everything to MP4 or hardcode a second timeline format.

Suggested new contracts (names provisional, implement after auditing existing schemas):
- `MotionSpecV1`: version, project/sequence/shot identity, base revision, frame rate rational, duration frames, size/ratio, layers and z-order, validated cues, asset IDs, text/editable variables, approved transforms/keyframes, named transition/easing/templates, optional alpha output; no URL/path/script/HTML executable payload from the default Agent.
- `SceneSpecV1`: version, project/sequence/shot identity, base revision, object IDs, primitives or vetted model asset IDs, validated transforms in meters, materials/light parameters, camera sensor/lens/framing and keyframes, duration frames, fps, deterministic seed, named profile. Use existing Camera Lab/blockout/animation structures where possible; avoid duplicate coordinate/clock systems.
- `RenderJobSpecV1`: references an approved immutable source revision + engine manifest + output profile; app-assigned ID/idempotency key, no untrusted renderer options. Persist progress, cancelability, output validation, receipt and provenance; separate Preview from user-approved Publish.
- `EngineManifestV1`: provider/engine adapter ID & version, exact engine/compiler build/hash, platform/arch, availability, capabilities, byte sizes, dependency inventory, installed path **only internally**, license/NOTICE, supported source schema, compatibility/migration. Keep old versions side by side when practical.

Use numeric ranges, finite values, safe bounded arrays, exact FPS and frame counts; reject invalid or stale state, unknown fields, cross-project assets, unauthorized Library IDs, path/URI injections and unverified model inputs. Asset access remains existing MediaKie API or app-private copies of reviewed project IDs. Do not serialize secrets, raw filesystem routes, shell, arbitrary HTTP, provider request bodies, or hidden context to the model. All tools must be capability-gated.

## 4. Phase E0 — audit, contracts, baseline (first session)

1. Identify current branches and source statuses. Run baseline lint/tests/build below before changing dependencies. Record actual versions and exact runtime discovery on target Mac. Read local package docs before using an upstream API that may be newer than installed v0.10.82.
2. Define versioned capabilities/contract and minimal EngineManifest inventory. Add flags `motion.template` and experimental `motion.composition`, `3d.preset`, experimental `3d.parameterized`, later `3d.custom` and `3d.assetBridge`. Exact names can follow existing types. Default unavailable if not verified, expose meaningful reasons. Keep existing seven media kinds stable; broaden within named capabilities rather than uncontrolled "execute".
3. Decide compatible SDK/core/player/producer version set in a disposable fixture. Pin exact dependency versions, lockfile, hashes/official distribution, license/NOTICE. Do not blindly upgrade because upstream current dev API may differ. Bloodshot upstream README currently references Blood 0.0.30 and warns no backward compatibility before 1.0; pinned pilot targets 0.0.23. Don't mix toolchain/source releases.
4. Establish immutable source revisions, local-only guarded endpoints and tests for review and save. No new code execution from user/model yet.

Exit: compatibility decision recorded, current template/preset unaffected, baseline fixtures pass, unavailable capabilities fail closed; no feature flag on by default.

## 5. Phase H1 — HyperFrames SDK Authoring (priority 1)

### Goal
Replace title-only fallback for suitable Motion requests with structured editable multi-layer composition generation, without turning Production Agent into a coding agent.

- Audit actual API of @hyperframes/sdk, core/compiler, parser and lint for the pinned compatible release. Official SDK describes programmatic composition/HTML editing, patches, undo/redo, and custom persistence; a custom adapter can store composition through MediaKie API instead of filesystem. Use SDK/Producer features where compatible. The current embed in `hyperframes.ts` is deliberately sealed and receives typed cues through MessageChannel; **preserve the safe existing path** (no regression).
- Extend current `MotionHandoffDraft` / Explainer rows with versioned declarative MotionSpec (or existing animationScene model). Support title + lower third + data charts + diagrams + intro/outro + image/video layers + keyframes, layout/colors/timing, type-safe easing and alpha. User's brief, script and consented Library references become source data. Let planning LLM propose typed JSON only; Device uses deterministic local templates.
- Trusted app generator derives HTML/composition from this data using whitelisted templates/components, validated dimensions and local assets. SDK patches operate over allowlisted properties. No direct raw HTML/CSS/JS from Agent in default mode. Generic creative briefs should produce meaningful multi-layer structured plan when LLM available; honest fallback and editable draft for unsupported content.
- Reuse Explainer/Motion UI. Display editable layers and timing, preview, explicit edit/apply, Undo/Redo, original brief and asset refs. Model can propose a patch for one selected layer; user approval, no unrelated edits. Save composition revision separately from rendered derivatives; ability to reopen and re-render after minor edit. No narration/music auto-submit; use existing separate sound workflow.
- Avoid arbitrary external network, remote fonts/scripts/styles, unapproved media or iframe navigation. Use app-owned asset resolution/copy, CSP and isolation. Validate composition contract/lint before preview; structured communication only. Preview on existing player when compatible.
- SDK is authoring; the Producer/Engine/CLI handle export. First use existing local typed renderer; evaluate pinned Producer in optional private worker for fuller compositions when needed. Rendering must not imply installing a second browser automatically.

Exit H1: 2–3 concrete editable multi-layer compositions from approved inputs; user edits text/layout/keyframes, undo/redo and reopen; changes are non-destructive and deterministic at chosen frames; no API writes before review; old typed Motion/Explainer projects still render. No paid call necessary; local deterministic or mock planning fixture.

## 6. Phase H2 — Generative Motion and render pipeline

- Introduce **Template Motion** vs **Generative Motion** (experimental). Generative mode expands typed composition skills/catalog and references; application may expose narrower domain actions such as `motion.plan`, `motion.patch`, `motion.preview`, `motion.render.propose` after approval. Keep current generic proposal mechanism if sufficient; no model-facing render/write execution until explicit backed review.
- Integrate pinned HyperFrames Engine/Producer behind app-owned worker when H1 preview+export passes. Chrome/headless Chromium and FFmpeg discovery by trusted configuration, no model-selected executable or URL. Pin tested environment/fonts/codecs; exact pixel determinism may differ across GPU/host. Provide low-resolution 15/24fps preview and full frame-rate final, transparent ProRes 4444 MOV/WebM when validated, MP4 for playback.
- For future arbitrary generated HTML/JS, make it an **independent opt-in experimental capability** and require a separate audited browser worker with OS-enforced isolation, no credentials, no unrestricted files, no internet, strict CSP/asset manifest and bounded execution/time/memory/output. A sandboxed iframe or HTML lint alone is not sufficient for arbitrary code. If environment cannot prove isolation, keep arbitrary code disabled; don't make raw model JS a default.
- Preview/render progress, cancel, timeout, per-job bounds, recovery, cache by source/module/settings hash. Preview never changes timeline. Separate Save to Library / Apply to shot after render; replace only derivative when explicitly selected, keep original source revision. Use read-only app-scoped assets and editor preview proxies.

Exit H2: Actual local rendering from edited SDK composition and alpha/normal outputs with metadata and recoverable playback; validated dimensions/fps/duration; composited over existing video timeline; previous asset/source not overwritten; malicious refs/code/network denied; reject review → zero render/create writes; restart working project opens prior revisions. Benchmark disk/CPU/GPU and runtime installation costs. Report if full Producer/SDK version incompatibility blocks the gate.

## 7. Phase B1 — parameterized Bloodshot (priority 2, low-risk bridge)

### Goal
Move beyond fixed Island Run with vetted parameterized scenes before adding dynamic compilation.

- Inspect `coast.blood`, actual source and CLI flags. Bloodshot supports typed exposed parameters (`--set`) without recompile; only expose parameters actually compiled/validated for this specific scene. Do not label arbitrary camera edits as affecting old fixed binary. Define trusted preset manifests documenting fields, units, permitted ranges, types, profiles and supported asset exports. Add two distinct audited/parameterized scenes (e.g. a rough vehicle camera pass and room/object layout); user edits camera, transforms, color, geometry where preset explicitly supports it.
- Existing `prepareBloodshotDraft` / `installProductionBloodshot` / dialog enforce scope/receipt/hash, explicit render, cancellation and save. Extend with a trusted preset selector, validated typed parameters and verified engine profiles. No arbitrary flags, binary path or raw text source. Derive fixed argument list exclusively from app-owned manifest. Current preset must still work unchanged.
- Preserve scene revision and source in Library metadata; allow Preview still / low quality render and compare two changed parameter variants; no auto-start. Add preview/quality controls; 540p/2 SPP current tested, 1080p/24 SPP previous separate pilot. FPS/duration/resolution changes only if actual renderer supports them; validate output and metadata, bound frame count and compute resources, show estimated cost/time as estimates, not promises.

Exit B1: Actual GPU previews on Air using at least 2 parameter variants and preferably distinct audited scenes; visible expected differences, verified output, settings/source provenance; no compile on parameter-only edits where supported; stale/rejected requests cannot render or save; cancel/shutdown stops process tree.

## 8. Phase B2 — trusted SceneSpec → Blood source compiler

### Goal
Build a new procedural scene from typed input; no arbitrary Agent-generated native programs.

- Reuse `src/models/cameraLab.ts`, `blockout.ts`, `cameraMotion.ts`, model/scene structures; translate Camera Lab objects, camera/lens/path/keyframes, lights and materials into a versioned SceneSpec. Decide canonical coordinate system, units, timebase, transforms/orientation, focal length/vertical FOV conversion, and verify matching frames.
- Generalize `experiments/bloodshot/prepare.ts`, `shot.ts`, `geometry.ts`, `coast.blood` as a trusted template/generator (do not copy large build artifacts). Start with primitives, transforms, basic lights, simple camera movement and validated procedural materials. Use app-owned code generation from numeric/enum/escaped string fields, no source injection. Allow bounded references by vetted asset IDs; if unsupported, clearly reject.
- Source changes require trusted worker compilation against matched Bloodshot/Blood toolchain, pinned by exact version/hash. Worker owns private scratch, clean environment without credentials, explicit allowlisted executable/args, process tree cancellation, time/output/disk/concurrency limits and validated artifacts. Compile/lint scene, record source digest; never execute arbitrary source returned from Agent. Cache successful compiled scene binary by canonical SceneSpec + compiler/source/template hash; invalidate on source/engine change; no recompilation for parameters genuinely supported by existing binary. Keep preview fast; fast raster Camera Lab preview remains available while path-tracing runs.
- Upstream explicitly states that compiling/running .blood films is native code execution under normal user permissions, **not sandboxed**. Working in a private temp folder, fixed args and cleaned env alone do not provide OS isolation. If arbitrary source editing is considered later, require proven OS-level sandbox or isolated VM/worker denying unrelated filesystem/network/credentials, with hard resource and process tree limits. Previous OpenCode strict macOS sandbox startup issue is unresolved; do not grant general Agent execution or claim a scratch folder is a sandbox. Keep free-form Blood feature off until isolation certified.
- Render profiles: interactive Camera Lab blockout (cheap), Bloodshot low SPP Previs (user-selected 360/540/720 only after tests), Final high SPP and resolution optional. Investigate whether specific renderer offers non-path-traced mode; do not promise "ray tracing off" simply because SPP low. Never force a final render before user approval.
- On new scene compile successfully, render actual GPU preview, inspect/validate, user approves Save to Library, verify re-open/re-render. Support one-job concurrency initially, then benchmark on Mac Studio. No automatic paid API; optional high-quality cinema pass is separate existing generation approval.

Exit B2: Two distinct procedurally generated scenes from different valid SceneSpecs on real hardware. Modify camera/object/keyframe and verify visible/pixel change, duration/time/fps, correct matching Camera Lab camera framing, rejected arbitrary code/paths/unsupported asset, compile and render cancellation, no mutation until save. Measure compile/cache/render latency, memory and disk limits. Source/parameter revision/re-render provenance retained.

## 9. Phase B3 — 3D asset interchange / reference workflow

- Implement previous Bloodshot spec MVP static GLB export/import bridge before rich scene round-trip. Export self-contained validated static GLB + source/manifest as versioned Library assets. Confirm GLB units/axes, origin/pivot, material/texture, node and animation capabilities; limits per existing spec. Use existing Camera Lab import and library 3D Mockup for placement, scale, transforms/keyframes and reopen/edit. Preserve original asset and procedural source; GLB changes do not automatically reconstruct Blood code.
- Further integration: import approved existing 3D model asset (e.g. user-provided GLB or Seed3D output) to supported Bloodshot scene. Validate payload (no external URIs, texture/mesh bounds, supported materials/format), only approved project asset IDs. Reference image is not automatically a high-fidelity 3D model; use Agent visual planning for stylized/procedural primitives, or existing image-to-3D provider (e.g. Seed3D if compatible, user-approved credits) then GLB. Never describe inferred likeness, rig or texture quality as guaranteed.
- Export metadata (asset role, source/proposal/job/scene/version, engine hash, dimensions/frame rate, bounds, codec, render profile). If a feature isn't preserved, document (rig/skeletal animations, constraints, shader graphs, SDF/procedural structure, textures, animation round-trip). Keep original source for regeneration and allow new derivative.
- Hybrid pipeline: 3D Camera Lab/Bloodshot previs → existing Cinema video generator uses checked eligible reference video/start/end frames/shot prompt → Motion/HyperFrames overlay + narration/SFX/music on existing timeline. User decides which shots/layers to regenerate. No forced re-render of all shots and no hidden paid submit.

Exit B3: Actual GLB export/import/reopen/edit from a supported custom scene with original source retained, one approved user-provided/fixture GLB to scene render where supported, asset manifest validates, existing static asset compatibility, hybrid timeline shows 3D previs + Cinema reference + Motion overlay. Use mocks for paid cinema; do not claim paid generation tested. Record unsupported round-trip cases.

## 10. Phase E1 — optional Runtime / Engine Manager and update safety

- Add optional Engine Manager section in existing Settings/Model Manager style, using visible accessible ToggleSwitch (per AGENTS), clear readiness/version/platform/arch, installed disk size (and actual download estimate if available), dependencies, path only in admin UI (not model context), install/update/verify/disable/remove and last check/test result. Avoid new crowded production UI; links to appropriate module.
- HyperFrames basic player already in app; advanced SDK/Producer + Chrome/FFmpeg only if needed. Measure actual installed dependencies; prefer shared app-owned verified FFmpeg and compatible installed Chrome when license/version permits, avoid unnecessary duplicate browser downloads. Full tooling bundle/download size remains unknown until measured. Bloodshot prebuilt preview runtime small, compiler/toolchain separately optional for dynamic authoring (~234 MiB measured; full pilot ~342.5 MiB, not final packaged size). For user machines provision approved release(s) rather than embedding experimental build/bin in repository or pulling arbitrary latest at runtime.
- Trusted downloader/install workflow is application Settings/admin action ONLY, never a Production Agent tool. Explicit consent including size/platform/version; official signed release and/or pinned SHA256/checksum, stage in private temp then atomic verify/install, license notices, no download/execute arbitrary location, no auto install on launch; avoid shell install scripts unless audited and explicitly approved. Pin exact adapter/runtime/toolchain tuple. Verify official distribution and any FFmpeg/Chrome packaging license. No secrets or creds to worker. Uninstall only named owned runtime files, not project/library, no broad deletion.
- Side-by-side versions where practical; preserve older sources and render outputs and ability to reopen without runtime, show compatible fallback, explicit migrate/create new version with regression comparisons, no silently upgrading old project. Cache cleanup should distinguish install, shader/compiler cache, renders, project source and derived assets; do not delete saved assets automatically.
- Capability discovery actual readiness (binary/hash/version/deps/platform + smoke), not merely path existence. Fail closed: missing tool installs disabled; unknown runtime no dispatch; runtime changed after review invalidates approval. Document restore/uninstall/rollback and offline behavior.
- For broader platform gates, only tested Apple Silicon; no claim Windows/Linux parity. Mac Studio M1 Max test needed. Keep Core MediaKie usable without experimental engines (launch offline, old projects, timeline).

Exit E1: Clean install with optional explicit runtime provisioning, verify/enable/disable/unavailable state, local smoke, update rollback, existing project compatibility, separate storage report (app/engine/toolchain/cache/project media), one machine may use older engine and reopen correct sources, no external install without consent. Release packaging and Mac Studio update require user instruction.

## 11. Source map (paths verified in current checkout)

| Scope | Existing code to inspect/reuse |
|---|---|
| Production Agent protocol, proposal validation, approval | `src/models/productionTools.ts`, `src/models/productionToolDispatch.ts`, `providers/production-tool-registry.ts`, `providers/production-agent.ts`, `providers/workshop-agents.ts`, `src/components/workshop/ProductionTools.tsx`, `src/components/agent/agentBridge.tsx`, `src/components/agent/WorkspaceChat.tsx`, `src/App.tsx` |
| Motion draft + source | `src/models/productionMotionHandoff.ts`, `src/models/motion.ts`, `src/models/animationScene.ts`, `src/models/explainer.ts`, `src/models/productionDirector.ts`, `src/components/motion/hyperframes.ts`, `motion-frame.js`, `animationRunner.ts`, `animation.worker.ts`, `CueEditor.tsx`, `ExplainerDialog.tsx`, `MotionDialog.tsx`, `renderMotion.ts`, `renderExplainer.ts` (latter component filenames in src/components/motion). |
| Bloodshot current pilot | `src/models/productionBloodshot.ts`, `providers/production-bloodshot.ts`, `src/components/bloodshot/ProductionBloodshotDialog.tsx`, `server.ts`, `providers/desktop.ts`; `experiments/bloodshot/{prepare,shot,geometry,media,project,check}.ts`, `experiments/bloodshot/coast.blood` |
| Camera Lab / timeline | `src/models/cameraLab.ts`, `src/models/blockout.ts`, `src/models/cameraMotion.ts`, `src/components/workshop/CameraLab.tsx`, `src/components/workshop/CameraTimeline.tsx`, `src/components/ProductionStudio.tsx`, `src/components/SequenceEditor.tsx` |
| Asset metadata / Library / export | `src/models/assets.ts`, `providers/production-library.ts`, `providers/production-export.ts`, `src/lib/libraryEvents.ts`; use existing import endpoint and revision locks. |
| Optional Engine Manager | `src/components/SettingsModal.tsx`, `src/components/StorageSettingsPanel.tsx`, `src/components/ModelManager.tsx`, existing local settings and storage; new manifest module as appropriate. Keep i18n Thai labels in `src/i18n/th.json`, keyboard/accessible controls. |

## 12. Verification — mandatory acceptance and test commands

Baseline previous tests passed; run again on selected machine/branch:

```sh
npm run lint
npm run check:language
npm run check:harness
npm run check:production-agent
npm run check:production-agent-browser
npm run check:motion
npm run check:director-ui
npm run check:production-bloodshot
npm run build
# real GPU fixtures only on provisioned Apple Silicon Mac (no paid calls)
npm run check:production-bloodshot-render
npm run check:production-bloodshot-browser
# actual existing local Library integration
node scripts/check-production-library.mjs
git diff --check
```

Add targeted new fixture suites per phase, using disposable project + compiled/test resources, not user's project. If dist/server.cjs is prerequisite, build before the browser fixtures. Existing script names verified in package.json; use actual package scripts and local Mac build. Check UI in both Chromium fixture and native app host when possible, report what ran and what didn't.

| Acceptance category | Required evidence |
|---|---|
| Compatibility | Existing 7 connector regressions, existing project/asset revisions open intact; new optional capability unavailable until tested; missing/changed runtime denied. |
| Security | Reviewed project/revision/genuine job binding and asset IDs; reject malicious paths, URLs, extra fields, cross-project references, unsupported scene/cue commands; Agent has no shell, general filesystem or direct network; arbitrary native/JS execution remains disabled unless certified. |
| Editable authoring | H: multi-layer with edits, Undo/Redo, reopen and render only changed source revision. B: verified two distinct typed scenes + camera/objects update, actual pixel differences; GLB static bridge/reimport only what is proven. |
| User control | Review only makes draft. No generation on cancel/reject. Render user approval separate from Save/Apply; paid model approval separate from local render. Never spend credits on fixtures. |
| Media integrity | Verify frame count, fps, duration, dimensions, codec, transparency where promised, actual retrievable bytes and playback; on save metadata/provenance revision increment; no partial asset on failure; timeline unchanged until explicit apply. |
| Operations | Phase-specific tests: cancel/shutdown abort process tree and cleanup, job concurrency, bounded time/disk/output/memory (where supported), crash/load behavior, no accidental outside-host requests; benchmark disk sizes and render/compile time on Air + Studio. |
| Runtime lifecycle | Version/hash/arch/deps/license verified, separate optional installer, no automatic download/overwrite, old source/readiness fallback and rollback tests. |

**Definition of done:** do not mark full generative Motion or dynamic Bloodshot as done until actual on-device end-to-end authoring/render/reopen plus scope/security fixtures pass. Distinguish mock API results vs actual local GPU/render, and source-only feasibility vs actual installation. Stop and report actual blocker if compatibility or isolation fails; maintain previous working typed template/fixed preset path.

## 13. Upstream references (reviewed 2 Jan 2027)

- HyperFrames repo: https://github.com/heygen-com/hyperframes
- HyperFrames SDK (custom editor, patches, undo/redo, custom persistence): https://hyperframes.heygen.com/packages/sdk
- HyperFrames Engine (frame capture, Chrome and encoding): https://hyperframes.heygen.com/packages/engine
- HyperFrames render formats (including alpha MOV/WebM): https://hyperframes.heygen.com/guides/rendering
- Pinned HyperFrames local core docs: `node_modules/@hyperframes/core/README.md` (0.10.82). Re-verify compatibility of official current SDK and installed pins before dependency changes.
- Bloodshot repo: https://github.com/anomalyco/bloodshot
- Pinned pilot: https://github.com/anomalyco/bloodshot/releases/tag/v0.1.2 and https://github.com/anomalyco/blood/releases/tag/v0.0.23
- Upstream setup: https://github.com/anomalyco/bloodshot/blob/dev/docs/setup.md
- **Security / trust boundary**: https://github.com/anomalyco/bloodshot/blob/dev/.github/SECURITY.md (native programs, not sandboxed).
- These references describe upstream capability, not proof that MediaKie already integrates every feature. Current upstream dev version differs from pilot. Treat Alpha/experimental APIs as unstable.

## 14. Original kickoff prompt (historical)

> Read root AGENTS.md, this handoff and linked implementation status/specs. Check uncommitted working tree and protect concurrent edits. Implement Phase E0 + H1 first (HyperFrames SDK authoring), preserving existing typed Explainer/Motion path, Production Agent review/receipt/API boundary and Library source versioning. Audit pinned versions and test SDK/custom persistence in a disposable fixture before upgrading dependency locks. Add meaningful editable multi-layer typed composition from brief/references and patch/undo/reopen without arbitrary Agent HTML/JS or system access. Explicit render and save; run regression and actual local fixture; report test evidence and unsupported capabilities. Do not spend credits or enable uncertified OpenCode, arbitrary native/JS, silently install runtime, commit/push, or package app. If scoped parallel sessions are available, assign B1 (parameterized Bloodshot validated presets) and E1 manifest/readiness design separately without shared-file conflicts; merge only after tests. Update this handoff's status and artifact/source paths after each phase, marking implemented vs future, and then proceed H2/B2/B3/E1 as the gates allow.

## 15. Handoff checklist

- [x] Existing seven reviewed media routes connected; local Motion and Bloodshot render verified.
- [x] Runtime size/provenance, design constraints, source map and next phases recorded.
- [x] E0 compatible SDK/engine version spike, shared source/manifest contracts.
- [x] H1 editable SDK compositions and scoped Source/patch storage.
- [x] H2 full authoring/render approval, alpha, private worker (unsafe arbitrary code stays disabled).
- [x] B1 vetted parameterized Bloodshot scenes and runtime profiles.
- [x] B2 trusted SceneSpec → compile/cache/render with explicit safety gates.
- [x] B3 validated GLB/Camera Lab bridge and hybrid production reference workflow with a local Cinema substitute.
- [x] E1 Engine Manager optional install/version/readiness/update/rollback on Apple Silicon Air.
- [ ] Benchmark/configuration on Mac Studio M1 Max. Remote host offline during Air acceptance. The requested local 3.0.14 release covers the Air.

Use the [runbook](MediaKie_Production_Engines_Runbook.md) for the next hardware pass. Preserve all uncommitted work. Recheck host and engine pins before comparing machines.
