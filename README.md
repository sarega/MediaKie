# Kai Media Studio

Editing · [จัดแทร็ก ปรับเสียงบนคลิป และซูมไทม์ไลน์](docs/TIMELINE_EDITING.md)

Camera Lab → Shooting · [ใช้ Animatic ภาพ และเสียงเป็น Reference หรือเลือก Start + End](docs/SHOOTING_BUNDLE_SPEC.md#shooting--final-video)

HyperFrames · Motion + Explainer · [แผน 5 เฟสและโครงสร้าง](docs/MOTION_PLAN.md) · [สถานะล่าสุดและวิธีส่งต่องาน](docs/MOTION_HANDOFF.md)

[Migration handoff 2.13.4](docs/MIGRATION_HANDOFF_2_13_4.md) · [Editor P0–P7 handoff](docs/EDITOR_P0_P7_HANDOFF.md) · [Phase A.5 — Native desktop and video engine](docs/NATIVE_DESKTOP_A5.md) follows the [Shooting Mode prototype](docs/SHOOTING_PLAN.md). Begin with baseline measurements. Phase B is on hold.

Kai Media Studio is a local creative studio for generating images, videos, speech and 3D models through Kie.ai and Higgsfield, with provider routing and a shared model registry.

## 2.12.0 — Shared Asset Library & multi-edit production

- Library → All projects browses a durable shared catalog of imported and generated media across projects. Search by origin project, media kind, role, name and tag. Preview, label and organize originals; attach them to the active project without regeneration. Finder imports and drag-and-drop are supported.
- Shared originals are archived under `data/shared-library/` without moving existing project media. Same-volume links preserve bytes without duplicate full-size files; a copy is used only when linking is unavailable. Clearing project history or removing media from a project does not remove the shared original. Missing local media can't be attached until saved locally.
- Video Editor → New edit creates an independent empty timeline in the current project. Switch and rename edits; existing timelines remain saved and their referenced assets cannot be removed. Export targets the active timeline.
- Studio → References groups images into character, location, object and style sheets with continuity notes. Use sheets as project defaults or per-shot references; the existing model input validation and manual generation approval still apply. Overview adds editable style starting points.
- No changes to provider selection or existing generation model preferences. Back up the entire `data/` directory (including the shared pool), rather than relying on a single project ZIP as a global-library backup.

See [Shared Library architecture](docs/SHARED_LIBRARY_ARCHITECTURE.md) for boundaries and follow-up work.

## Creative studio update

Navigation includes Home, Image, Image Editor, Video, Video Editor, Audio, 3D, Layers, Studio, Library, Projects and Settings. Create in a compact side-by-side workspace: model search, prompt, inputs and contextual parameters on the left, output preview on the right. Resize or hide the input panel, and open Activity from any page. The layout stacks on narrow screens. The result inspector supports download, remix and compatible image-to-video/reference/edit/frame workflows.

To animate a saved image: open **Library → Images → Animate → I2V**, choose a model from the filtered browser, describe the movement and Generate. **Use as reference** selects reference-to-video instead. You can also select the workflow in the composer and upload a starting image or first/last frames directly.

Library now stores imported images, videos and audio alongside individual generated outputs. Import media, rename assets, assign character/location/style/storyboard/video/voice/music roles, add tags and filter by type, role or source. Open asset details to reuse media as a compatible generation input. Select assets for ZIP export or deletion; files still used as recorded generation inputs are protected. Recent generations and running jobs remain in Home/Activity.

**Image Editor** opens an image from Finder, drag and drop, the project Library, or a generation result via **Edit selected area**. Paint with Brush/Eraser or use rectangle/lasso selection, undo/redo, and zoom. Choose a compatible model and generate an edit; export a mask or compare the result with the original. Preserve Outside Selection composites the candidate locally when its aspect ratio matches the source. Selection tools are restricted to each model’s capabilities. Seedream 5.5 / 5 Pro use rectangular selections and normalized coordinate tags in the prompt with one source image; this is not native mask editing and still requires live verification through Kie. Wan uses native rectangular bounding boxes. Native mask models retain brush and lasso tools. Qwen3 and Seedream Lite remain available in the regular image composer, not the local edit workspace. Source aspect ratio is matched automatically; unsupported ratios block submission and mismatched provider outputs block compositing. Editor state is retained when switching workspaces within the current project. Prompt text is backed up in browser session storage; export masks or results before reloading or closing the browser.

**Layers** imports images from a file, Library or generation history. Compose and export transparent PNGs locally, or explicitly confirm a Nano Banana 3 decomposition or single-layer edit. The editor saves revisions and previews AI replacements before you apply them.

Project backups include `production.json`, the layer document when present, and local media. Clearing generation history retains imported assets. Library metadata uses revision checks; if another tab changes it, reload the library before retrying an edit. Video posters use an existing `ffmpeg` installation (`FFMPEG_PATH` may override its location); optional technical metadata uses `ffprobe` (`FFPROBE_PATH` may override its location). No new dependency is required.

**Studio → Overview / Board / Edit** adds saved scenes and shots, named references, direction fields, model parameters with request JSON, cost-confirmed batch generation, take notes and explicit approvals. Save project edits; unsaved drafts survive navigation in the same browser session. New takes never replace approvals or existing sequence clips. Assets referenced by the Board, take notes or sequence cannot be deleted through Library or Activity.

In Edit, append approved takes or choose Library clips, reorder/trim/split them and place voice/music with offsets, volume and mute. Export a local MP4 with audio using installed FFmpeg + ffprobe, or download a delivery ZIP containing original selected media and a JSON edit manifest. Completed MP4s and sequence provenance are saved to Library. Render tracking is local and transient: after a server restart, export again; provider generation jobs remain durable. Delivery ZIPs are not native Premiere/Resolve projects.

Configure Kie.ai and Higgsfield under **Settings → Providers**, or set server environment variables. Higgsfield uses `HF_API_KEY_ID` plus `HF_API_KEY_SECRET` (or `HF_CREDENTIALS=key-id:key-secret`). Secrets are never returned by the settings API. Legacy browser Kie keys migrate to server storage on first successful load.

See [Architecture and migration notes](docs/ARCHITECTURE.md) for adapters, registry, schemas, routing, queue recovery, cost semantics, verified API sources and how to add providers/models. Soul 2, Soul Standard and a shared Kling 2.5 Pro I2V route are enabled; Soul Cinema remains disabled pending verified API schema.

```bash
npm run lint
npm test
npm run build
npm run check:improvements
npm run check:library
npm run check:production
```

The tests mock provider calls and do not generate paid media. The Layer Editor tests use Chrome or Chromium. Set `CHROME_BIN` if the browser is installed at a custom path. Existing history and media remain in place. Back up `data/` before upgrading. New durable jobs/settings use additional JSON files in that directory; no SQL migration is necessary.

## Version

Production workflow roadmap and phase handoff: [Production Workflow Handoff](docs/PRODUCTION_WORKFLOW_HANDOFF.md).

Current version `3.0.14` · [Production Engine Handoff](docs/development/MediaKie_HyperFrames_Bloodshot_Production_Engine_Handoff_v0.1.md) · [Development guides](docs/development/README.md) · [Studio guide](manual/en/start.md) · [คู่มือภาษาไทย](manual/th/start.md) · [Media Pool](docs/MEDIA_POOL_QUICKSTART.md) · [Hybrid Production](docs/virtual-production/v3/HYBRID_PRODUCTION_PRD.md) · [Explainer Director](docs/EXPLAINER_DIRECTOR.md) · [HyperFrames](docs/MOTION_HANDOFF.md) · [Timeline](docs/TIMELINE_EDITING.md) · [Shooting inputs](docs/SHOOTING_BUNDLE_SPEC.md#shooting--final-video) · [Hands-on checks](docs/virtual-production/v3/TEST-MORNING.md)

## What is included

- [Creative brief → Motion source](manual/en/motion-source.md) to edit title layers, render one shot and replace a single overlay
- [Camera Lab → Bloodshot Previs](manual/en/previs.md) to try a camera move, reuse a GLB and prepare a reference for Cinema
- [Updates and engine checks](docs/development/UPDATES.md) for Kie, OpenCode and local renderers. See the [macOS runbook](docs/development/MediaKie_Production_Engines_Runbook.md) for approved offline packages and recovery.
- [Help → Kai Media Studio Guide](manual/README.md) to search in English or Thai, enlarge screenshots and follow project exercises from the app
- [Library → Media Pool](docs/MEDIA_POOL_QUICKSTART.md) to import folders, organize bins, find media and prompts across projects, review usage and exchange selections
- [Video Editor → Shooting](docs/virtual-production/v3/HYBRID_PHASE_2.md) to record a performance or import a take, direct a character and a set, and cut against an optional audio guide
- [Workshop → Draft & Sketch](docs/virtual-production/v3/PHASE-01.md) for reference boards, editable sketches, approved crops and per-shot links
- [Agent window](docs/virtual-production/v3/AGENT-WINDOW.md) to use local commands, dictation, MediaKie Agent, Codex CLI or Claude Code CLI across workspaces
- [Camera Lab → Objects](docs/virtual-production/OBJECT_CONTROL.md) to move, rotate, scale and pose actors and props across shots
- [Editing → Motion](docs/MOTION_HANDOFF.md) for editable graphics, plus **Explainer** for a complete narrated sequence
- [Camera Lab → Draft scene](docs/virtual-production/v3/BLOCKOUT.md) to turn a brief into editable 3D shots and compare a new camera move at the current frame
- [Workshop → Draft & Sketch → Sketch A/B](docs/virtual-production/v3/PHASE-02.md) to review attachments and compare proposed drafts
- [Story Board](docs/virtual-production/v3/PHASE-03.md) for alternate cuts, continuity and dialogue cues
- [Camera Lab](docs/virtual-production/v3/PHASE-04.md) for reusable 3D sets, camera moves, editable animatics and updates to an individual shot
- [Production](docs/virtual-production/v3/PHASE-05.md) for comparing guides and takes, handing off to Shooting and restoring a previous picture
- [Workshop inputs](docs/virtual-production/v3/PHASE-06.md) for paired iPad sketches, reviewed dictation, clip and audio ranges and source notes
- English and Thai interface labels with live preview in Settings → General & Providers → Interface language
- Text-to-image, image-to-image, text-to-video, image-to-video, video-to-video and text-to-speech workspaces
- Kie API key setup from `.env.local` or the in-app settings panel
- Project-specific last-used models and workflows for Image, Video, and Audio
- Favorite models with star controls and a Favorites filter in the model browser
- Optional video autoplay setting
- Credit counter refresh after reloads and completed generations
- Project-based activity history
- Project management with rename, ZIP backup export, and confirmed clearing of project history and local media
- Searchable model/workflow browser with vendor and API-provider metadata
- Google Omni, Seedance, Kling, Veo, and Nano Banana model grouping labels
- Simple video editor for assembling, trimming, splitting, previewing, and exporting generated clips
- Reveal saved generated files in Finder directly from the result and Activity Log

## How to use

1. Install Node.js.
2. Install dependencies:

   ```bash
   npm ci
   ```

3. Add your Kie API key in `.env.local`:

   ```bash
   KIE_API_KEY=your_api_key_here
   ```

   You can also enter the key inside the app settings.

   The server listens on `127.0.0.1` by default. Set `HOST=0.0.0.0` only when you intentionally want to expose the app on your local network and have added appropriate access control.

4. Start the app:

   ```bash
   npm run dev
   ```

   Development mode watches backend source changes as well as the frontend. If an older server is already running, stop it with Ctrl+C and start it again once.

5. Open the local app:

   ```text
   http://127.0.0.1:3000
   ```

6. Choose a mode, select a model, add your prompt or media input, then generate.

### MiniMax H3 Prompt Director (optional)

MiniMax H3 models show **Original**, **H3 Enhanced**, and **A/B Compare** prompt modes. Enhancement uses the [open-h3-ir](https://github.com/ruashots/open-h3-ir) compiler through its local HTTP API; other models never use it.

```bash
python3 -m venv .venv-h3ir
.venv-h3ir/bin/pip install open-h3-ir
# Configure H3IR_LLM_URL and H3IR_LLM_MODEL for an OpenAI-compatible chat-completions model.
.venv-h3ir/bin/h3ir serve --host 127.0.0.1 --port 8420
```

Set `H3_IR_URL` only when the service runs elsewhere. The app uploads references to the compiler, previews its shot plan, and stores the original and compiled prompts with each generation. A/B submits two paid MiniMax generations, so the composer shows the doubled credit estimate before submission. If the compiler is unavailable, switch back to **Original**.

## Build for production

```bash
npm run build
npm run start
```

Run the isolated improvement checks after a build:

```bash
npm run check:improvements
```

## Update log

### 3.0.14 — 2027-01-02

- **Motion** · Turn a creative brief into editable text and graphic layers. Save independent revisions, reopen earlier work and render one shot as MP4, ProRes 4444 MOV or VP9 WebM. Place a transparent title or replace just the selected overlay.
- **Camera Lab** · Render Bloodshot studies or compile a custom shot on a supported Mac. Save stills, movies and static GLB models to the Library. Reuse models in the set and review a video or endpoint frames in Cinema.
- **Agent** · Review production proposals for seven media types, choose Kie language models, attach text and control project memory, input size and reasoning. OpenCode compatibility checks are available. Live OpenCode requests remain paused. Agent windows can now poll the same job while cancellation saves its final status.
- **Updates** · Review Kie media and Agent model changes, OpenCode components and engine releases from the bell. HyperFrames SDK, Core and Player move to 0.10.87. [Engine Manager](manual/en/engines.md) tests approved packages, verifies installations and retains a rollback path for 0.10.82. Rendering engines are optional.
- **Help** · Follow [Agent prompts](manual/en/agent-prompts.md), compare [Island Run](manual/en/bloodshot.md) renders and edit [Electric Runabout](manual/en/runabout.md). The [คู่มือภาษาไทย](manual/th/start.md) includes the same exercises. The Mac build includes 38 chapters per language, 55 figures and 28 offline example files.

### 3.0.13 — 2027-01-01

- Open the floating Main Menu or toggle the desktop Agent window from Actions. Hiding Agent keeps its unsent draft.
- Use Shift+G for AI Gen, Shift+E to switch Shooting and Editing, or Shift+B for Project Library. Actions shows the current bindings and enables editor tools in their workspace.
- Updated the [English guide](manual/en/timeline.md) and [คู่มือภาษาไทย](manual/th/timeline.md) with shortcuts for the editor and Agent.

### 3.0.12 — 2027-01-01

- **Desktop menus** · Use File for project commands, Create for media, Workspace for tools and View for the sidebar and theme. Settings lives under Kai Media Studio on Mac and File on Windows. The browser keeps its toolbar buttons.
- **[Help](manual/en/start.md)** · Read the guide in English or Thai, search both languages, follow links between chapters and return to your last reading position. On a phone, choose More → Help.
- **[Project Guides](manual/en/projects.md)** · Try HyperFrames, Camera Lab, Hybrid Studio, Library and other exercises. On a desktop build with the local examples installed, preview a video or import a sample as a separate project. Your current project stays open.

### 3.0.11 — 2027-01-01

- **[Library and Asset Manager](docs/MEDIA_POOL_QUICKSTART.md)** · Import media from Finder, search across bins, select filtered results and copy or move media between projects. Review duplicates, missing files and usage before confirming an exchange or removal.
- **[Camera and timing](docs/virtual-production/v3/HYBRID_PHASE_3.md)** · Choose Connect Camera in Shooting to record on the Mac, pair a phone or import a video. Rehearse to an optional guide, mark In and Out, and verify a phone original before replacing a preview.
- **[Character Studio and Moodboard](docs/virtual-production/v3/HYBRID_PHASE_4.md)** · Start with one full-body image. Review a proposed 360° turnaround and reference sheets, keep wardrobe and sets separately, and reuse approved art direction across shots.
- **[Hybrid production](docs/virtual-production/v3/HYBRID_PHASE_5.md)** · Keep the actor, change the character, or create a new shot. Review active references and model limits before submitting. Compare takes, [replace a picture while keeping audio cues in place](docs/virtual-production/v3/HYBRID_PHASE_6.md), and keep a local record of the sources used in the export.

### 3.0.10 — 2026-12-31

- **[Explainer Director](docs/EXPLAINER_DIRECTOR.md)** · In Editing → Explainer → Direct article, give a configured agent an article and a brief. Choose Auto or 1–24 shots and review the outgoing request. Codex CLI, Claude Code CLI, Kie DeepSeek and Kie Gemini are supported.
- **Shot editing** · Preview each shot, edit its narration or HTML and JavaScript, or direct a single revision. Drawing code runs in an isolated QuickJS worker with a limited drawing API. Existing Motion templates remain available.
- **Narration** · Choose a Mac voice, an enabled TTS model and speaker, an agent recommendation, or silence. Set defaults under Settings → General & Providers → Explainer narration and override them for a project. Review paid speech before sending.
- **Projects** · Create a new timeline version and reuse unchanged shots and speech. Use 3.0.10 or later to reopen plans containing animation code. The Thai day and night example is available locally as an editable project and MP4.

### 3.0.9 — 2026-12-31

- **Editing → Motion** adds steps, diagrams, bar charts, reference images, narration timing and pointers that follow a Camera Lab object or 2D keys.
- **Editing → Explainer** builds a separate sequence from selected shots. Review the cut, pause a render and resume from the project. A new version reuses unchanged renders.
- **HyperFrames on Mac** · Fixed a packaged WebView issue that prevented the isolated graphic preview from opening. Motion and Explainer sit next to T in the Editing toolbar, including at the smallest supported Mac window size.
- **Projects** · Existing Motion clips remain editable. Use 3.0.9 or later for saved Explainer plans, synced cues, tracking and chart data.
- [Workflow and acceptance checks](docs/MOTION_HANDOFF.md) include an editable Thai example. On a Mac with Chrome, FFmpeg and the Kanya voice, run `npm run build` followed by `npm run sample:explainer`. The movie and Project ZIP stay in `build/HyperFrames/`.

### 3.0.8 — 2026-12-31

- **Shooting** · Final takes return to the original scene and frame. When the requested range is occupied, the new clip goes above the existing picture. Pick **New video track** to always add a top track or **Takes only** to place it later. Click **In Timeline** to locate a clip or use the checkmark beside Takes to jump to the latest result. [Shooting workflow](docs/SHOOTING_BUNDLE_SPEC.md#shooting--final-video)
- **Scene Bin** · Completed videos appear in the originating scene. If an MP4 is still being written, the app retries the local import and waits for its duration before adding it to the shared library. Undoing the edit keeps the file available.
- **Editing** · Use the eye for track visibility and the speaker for audio. Both controls apply to preview and export. Video tracks now extend through V32. [Timeline guide](docs/TIMELINE_EDITING.md)

### 3.0.7 — 2026-12-31

- **Editing** · Right-click a track header or use **…** to rename, move, clear or delete a track, or remove unused tracks. V1 stays available. Removing a populated track asks for confirmation and preserves the source files. Undo and redo work across track changes.
- **Audio** · Use **Extract Audio** or select an audio clip. Drag the yellow line to adjust volume, Option-click to add or remove a key, and drag a key to set its time and level. Fade handles remain independent.
- **Timeline zoom** · Use **⌘↑ / ⌘↓** for track height, **⌘← / ⌘→** for time and **↕ → Fit tracks** to see more rows. Editing and Shooting remember their heights separately. See the [Timeline guide](docs/TIMELINE_EDITING.md).
- **Shooting** · Camera Lab places the Animatic on a video reference track in Shooting. **Reference** combines enabled images, video and audio for the shot. **Start + End** uses explicitly selected frames. Review the inputs and model limits in **To AI** before generating. Pausing at the end holds the last guide picture, even after switching to Editing and back.
- **Final Video** · With Auto-insert enabled, the first take goes to the requested time and track when still available. Retakes and results that would overwrite other edits stay in **Takes**. [Shooting workflow and Wan 3.0 limits](docs/SHOOTING_BUNDLE_SPEC.md#shooting--final-video).

### 3.0.6 — 2026-12-30

- In **Workshop → Camera Lab → Objects**, use **G** to move, **R** to rotate and **S** to resize. Drag an axis in Camera or World view, or type **R → X → 25 → Enter**. Move the playhead to key position, rotation or a held pose across cuts. Dimensions in metres apply to the whole scene.
- Snap an object to the floor, set a jump or fall, match the height of two people, or have a character face the camera once or follow its heading. The preset library folds away after placement.
- Try **New scene → Air pursuit**, **Car chase** or **On the run**. Select an object and use **Agent** to preview changes across several frames before applying them. [Object Control and test results](docs/virtual-production/OBJECT_CONTROL.md) include Thai prompts and project limits.
- Camera Lab still uses Three.js. Short multi-shot MP4 downloads now use one encode. Shooting and Editing keep separate clips. Camera files with the new object data require **3.0.6 or later**. The importer reads `.previs.json` versions 1–5. Keep a separate project copy for older versions.
- **Editing → Motion** includes the first phase of [editable shot graphics](docs/MOTION_HANDOFF.md). Preview a template or an Agent draft, apply it as a transparent overlay and reopen it to edit the cues.

### 3.0.5 — 2026-12-30

- **Camera Lab** now has two views. Press **0** to switch between the shot and a 3D view of the set with the camera, aim point and live monitor. Drag the axis gizmo to orbit or click an axis to snap. Moving around the set keeps the shot intact.
- **Frame the shot** with **3** on the number row and drag to move the camera parallel to the image. To use the current perspective view as the shot, press **Ctrl + Alt + Numpad 0** or **⌘ + Option + Numpad 0** on Mac. This writes a camera key at the playhead and releases target lock.
- **Plan** lets you move the camera, aim point, actors and props in top, front and side views. Drag at different frames to animate positions. Select a key to adjust the path or drag it on the timeline to change its timing.
- Try [Orbit.previs.json](docs/virtual-production/v3/Orbit.previs.json) with the [camera controls](docs/virtual-production/v3/PHASE-04.md). Files using the new motion data need Studio 3.0.5 or later. Keep a separate copy for older builds.

### 3.0.4 — 2026-12-30

- **Workshop → Camera Lab → Draft scene** opens the Agent. Choose **Example → Preview 3D** for a local 10-second scene with four shots. Play, scrub or choose a thumbnail before adding a new scene.
- Choose a configured model, Codex CLI or Claude Code CLI to interpret a custom brief. Review what will be sent and approve one request. Studio validates the returned shot plan, places objects and builds camera paths locally.
- **Reframe** compares Before and After at the same frame. **Use camera** replaces the selected shot's camera keys, preserves the cut and surrounding shots, and supports Undo.
- [3D direction and release checks](docs/virtual-production/v3/BLOCKOUT.md) cover Thai and English, light and dark themes, offline presets, simulated provider replies and the packaged Mac app.

### 3.0.3 — 2026-12-30

- **Draft & Sketch** opens one step at a time. Switch between Idea, Sketch and Review or open **All tools** to work with the panels together.
- Collapse the sidebar to icons, hover or use Tab for tooltips, and switch between light and dark with the sun or moon. Settings previews the theme before you save it.
- **Image → 3D** sends an approved design to the front view. Add up to five other views if needed. Generation starts only when you choose Generate. In **Camera Lab → Objects**, place a compatible local ZIP containing a self-contained GLB up to 16 MB.
- Run `npm run build` followed by `npm run check:appearance` to exercise the interface in a temporary project without starting a paid generation.

### 3.0.2 — 2026-12-30

- Press **⌘ Shift K** on Mac or **Ctrl Shift K** on Windows to open the [Agent window](docs/virtual-production/v3/AGENT-WINDOW.md). Resize it, pin it or move it to another display. Its command list follows the active workspace and selection. Review model requests before sending and confirm proposed changes before applying them.
- In **Camera Lab**, double-click a subject in Plan or press **C** to aim at it. Press **L** to lock or release it, pick a framing anchor and adjust the camera height. Resize or fold the side panel, keyframes and Animatic to fit your screen.
- **Settings → Shortcuts** now has separate Video Editor, Camera Lab and Agent categories. Assign direct shortcuts to MediaKie Agent, Codex CLI or Claude Code CLI. Existing editor bindings are preserved.

### 3.0.1 — 2026-12-30

- **Story** uses the available window height for Visual Direction and Project Details. Reference images keep their full aspect ratio. Open a thumbnail for a larger preview, or scroll the group to browse more media.
- In **Camera Lab**, click a subject to see its name and selection frame. Double-click a surface to set focus while keeping the same framing. Drag to pan or tilt, scroll to zoom, and adjust shot duration beside the preview. Press **F** to expand the view and **H** to hide the controls. [Camera controls and shortcuts](docs/virtual-production/v3/PHASE-04.md)

### 3.0.0 — 2026-12-30

- Choose **Workshop → Story Board → Add cinema rehearsal** in a test project to try three shots at 24 fps. Compare cuts A and B while keeping one continuous dialogue track. Pin artwork to specific shots and check sight lines before changing a prop.
- In Camera Lab, drop a person or prop into the set and give it a name, size, color and tags. Save a preset or substitute a GNM character or a self-contained GLB. **Update this shot** compares an existing cut with the new camera before replacing a guide.
- In Production, review the guide, choose which frames reach Shooting and compare a take against the original dialogue. An accepted picture goes on an upper track. You can switch back after reopening the project. Guide exports are labeled.
- Open a marked range from the editor in Workshop. Attach only the desired frames, timing and text. Dictation stays editable before sending. Pair an iPad for a temporary drawing session only on trusted networks because the local drawing link uses unencrypted HTTP.
- See [test coverage and device checks](docs/virtual-production/v3/PROGRESS.md) for the boundaries of this director preview.

### 2.70.0 — 2026-12-29

- Library and the media picker open on **This project**. Use **All projects** to browse other work. Switching back keeps local stills and captured video frames in selection order.
- Open [Manage assets](docs/PROJECT_ASSET_MANAGER.md) in Library or on a project card. Select several items or Shift-click a range. **Copy** adds media to the destination and skips existing entries. **Move** transfers membership. **Remove from project** keeps the shared media and generation history.
- If the app cannot check where media is used, it blocks moves and deletions until the records can be read. You can still preview and copy available media. **Restore shared link** can rebuild a missing index entry when the original file is intact.

### 2.69.0 — 2026-12-29

- Open **Workshop → Draft & Sketch** and try the cinema poster example or start from a Library image. Draw over references, compare versions and approve a crop. Link that version to one or more shots. A new draft keeps the existing approval and shot links intact.
- Open **Agent** in the same workspace. Use the built-in drawing tools offline or select a configured model. The desktop app also supports locally installed, signed-in Codex CLI and Claude Code CLI. Review the text, images and cost information before sending. You can switch assistants while a request runs, then compare A/B and add the drafts as editable versions with one Undo.
- These are the first two stages of the [MediaKie 3.0 roadmap](docs/virtual-production/v3/IMPLEMENTATION.md#slices). The [Workshop guide](docs/virtual-production/v3/PHASE-02.md) covers setup, account checks and the limits of local tests. The desktop app includes the interface fonts for offline use.

### 2.68.1 — 2026-12-29

- This release combines the Workshop and Camera Lab changes from 2.67.0 and 2.68.0 with Thai and English interface languages. Existing scenes and timelines stay editable. Back up a project before opening it in an older build that only supports start and end camera keys.
- The desktop app saves the interface language alongside the window preferences so it can restore the choice even if the web view loses its last write.
- The Mac package check now compares both app version fields with the version used by the interface and server. The browser test also checks that switching languages in Shooting keeps the selected Start + End destination track.

### 2.68.0 — 2026-12-29

- In Workshop, choose **New scene → Camera moves** for a five-second shot with four keys. The upper scrubber spans the scene. The ruler beneath it edits frames within the current shot. Press **K** on an empty frame or adjust the camera to create a key. Drag a diamond to change its time. Use **Alt/Option + ←/→** for a one-frame nudge and **Delete** to remove an interior key.
- Drag the monitor to pan and tilt, combine 21 move presets, and choose easing for each interval. Open **Curves** to inspect ten camera channels. Drag a dot vertically to edit only that value. The preview, exported camera samples and Animatic use the same interpolation.
- Camera, Objects and Plan scroll independently of the desktop preview. On narrow layouts the whole Workshop scrolls. Camera files now write version 3 and still accept versions 1 and 2.
- Pick **English** or **ไทย** under **Settings → General & Providers → Interface language**. Save to keep the language on this device. Cancel restores the previous language. Project content, model identifiers and generation parameters retain their original values.
- Run `npm run check:language` for translation coverage, `npm run check:camera` for camera math and file compatibility, and `npm run check:workshop` for interactive and media tests. See [Camera Lab notes](docs/virtual-production/WORKSHOP_PREVIS.md#camera-keys) for the workflow.

### 2.67.0 — 2026-12-29

- Open Workshop from the sidebar or Studio. Camera Lab starts with a scale figure and a box. The lens and trolley examples are editable scenes. Create, duplicate, reorder and delete shots, then set start and end keys, lens, duration, focus, roll and a tracking target per shot. The floor plan and viewfinder share scene coordinates.
- Send an animatic to Shooting or Editing. Both create a new named timeline with individual V1 clips. Shooting also shows the preview, start and end frames, camera, object and action notes in one reference bundle per shot. Each new send keeps earlier timelines and their audio intact.
- The WebGL 2 view and local FFmpeg render silent guides with the project's frame rate, aspect ratio and a maximum long edge of 1280 pixels. No model call is required. Projects retain editable cameras. Standalone exports include single-shot or scene MP4, JPEG, GLB proxy and portable camera JSON.
- `npm run check:workshop` runs camera, transfer, FFmpeg and Chrome tests. After packaging on macOS, `npm run desktop:workshop` exercises an isolated app copy and a restart.

### 2.66.0 — 2026-12-29

- Project Format keeps 16:9 as default and includes 4:3, 9:16 and 1:1. Advanced adds cinema, portrait, event panorama and DCI raster presets, plus custom ratios and exact pixel sizes.
- Exact even-pixel rasters up to 16,384 pixels per side / 33.55 MP are saved with each sequence and used for exports and captured edited frames; native and rendered previews preserve the shape while limiting preview size. DCI presets are raster dimensions, not certified DCP delivery.
- Project and AI generation ratios remain independent: supported model choices, reference-adaptive modes and valid defaults are selected from the registry, with a generation-specific override in Timeline Generation. No paid generation tests.
- Added project-format, timeline toolbar, exact FFmpeg render and frame-capture regressions.

### 2.65.1 — 2026-12-29

- Keep the Video Editor timeline’s first toolbar row at one height. Editing / Shooting stays pinned; other tools scroll horizontally with arrow controls when space is limited. Selection actions and zoom stay on their own row. Insert Gap opens above or below its button outside the clipped scroll area.
- Browser regression covers 1120, 920 and 760 px workspaces, overflow navigation, stable ruler, popup access and mode switching.

### 2.65.0 — 2026-12-29

- Added the 26 reviewed Kie December 28 endpoints (28 model/workflow variants): ACE Music, Flux, Gemini TTS, GPT Image, HappyHorse, Ideogram, Infinitalk, Kling, Muse, Nemotron, Qwen, Vidu and Wan. Existing saved model IDs, preferences, provider routing and disabled models are preserved.
- Music Studio is separate from Audio Studio, with independent model preferences and Text → Music / Audio → Score workflows. Full and melody MIDI files are validated, archived in project history and inspected/downloaded independently; ABC notation, estimated BPM/key, and structured analysis are available. Speech → Text and Lip Sync retain their separate workflows. No paid calls were made.
- Audio Studio and Shooting Voice expose all nine speech models, including the three new Gemini TTS endpoints; switching speech models preserves the script and existing preferences.
- Fix Radio Play regression fixture: compare moved dialogue bit-for-bit without the stationary guide; verify guide separately. Scoped reference MP4s now normalize frame timestamps and encoder time base to preserve all frames and full duration on FFmpeg 7 and 9.
- See [API verification, limits and tests](docs/KIE_2026_12_28.md).

### 2.64.0 — 2026-12-28

- **Shooting → Reference bundles**. Shift-click reference clips or track names, or drag a box across lanes, then choose **Bundle**. Fold a shot to one block. Drag it to move all members with their timing intact. Drop another reference onto the bar or duplicate the bundle to start the next shot. **Use for shot** keeps shared guides and filters out other bundles.
- **Bundle In/Out only** cuts just the marked portions of selected loose guides. Delete or Backspace removes the selected clips or track headers. Populated tracks ask for confirmation. Library files and existing takes stay intact.
- **Final Video → Start + End** accepts two images from selected references, the Library or captured timeline frames. Choose V1 through V5, an anchor and a duration independently of gaps. A locked or occupied target leaves the result ready for manual placement. [Walkthrough](docs/virtual-production/HANDOFF.md#shooting-reference-bundles) · [Specification](docs/SHOOTING_BUNDLE_SPEC.md#reference-bundles)

### 2.63.0 — 2026-12-28

- **Sound Studio** opens from Editing and Shooting. Mark In/Out or use a V1 clip. Review timed dialogue, Foley, SFX and ambience cues from OpenAI video analysis, Kie stills or a local Codex handoff. Sending media, generating sound and placing a take are separate choices.
- **Dialogue repair** keeps the picture edit. Choose a character voice, separate stems or change a recorded voice. Compare the old and new mix in a loop, fit the take to the selected duration or trim it, then add a lane or fade the original camera sound inside the range. One Undo restores the previous mix.
- Start with your own cues or WAV. The Codex Sound draft can use just the reviewed cues to request a full mix or individual files. Seed Video to Audio can use a cleared voice sample for the first speaker when you turn it on.
- [Sound Studio walkthrough](docs/virtual-production/SOUND_MODELS.md) covers local files and optional API keys. [CLI cue import](docs/virtual-production/ARCHITECTURE.md#sound-cues) uses the same project and range checks.

### 2.62.0 — 2026-12-28

- The desktop app restores its window size on the next launch and fits it to the available display. AI Gen remembers the last video resolution you picked independently of the edit resolution. A temporary model fallback leaves that choice intact.
- The timeline ruler and tracks use one playhead. Marker, cut, track and mixer tools use icons with tooltips and accessible names.
- **Image to Prompt / Frame to Prompt** opens a single-frame preview in the Library or clip Details. Review or exclude nearby story, direction, prompts and dialogue before analysis. Type notes in Thai or English, edit the draft and copy it. In the editor you can also save a project prompt or use it in AI Gen. Analyze uses the chosen DeepSeek, Gemini or local vision model and may spend credits.
- **AI Gen → Before** uses a Library still or generates an earlier image from the first edited frame of the chosen V1 shot. Review the opening image, select **Use as first frame**, describe the motion and generate forward into the existing shot. **After** continues from its last edited frame.
- Both directions leave results in the Library. **Insert Before / Insert After** uses free time first, then shifts downstream picture and sound together. Undo restores the previous cut. If the anchor changes or a lock prevents synchronized placement, review the result in the Library. [Testing guide](docs/virtual-production/HANDOFF.md).

### 2.61.2 — 2026-12-28

- **Newest first** uses the time each generation finished. Project, Shared, the editor bin and the frame pickers compare times across time zones. Older jobs use their recorded duration or start time when completion time is unavailable.
- **Video Editor → Project Library** opens a larger browser for adding media to the timeline. Search by filename, prompt, model, tag or project and filter by media type. The bin view button cycles through grid, large thumbnails and list.
- **Fill Gap → Start Frame / End Frame → Library** merges the project and Shared results before sorting. Open a preview to compare images at the same zoom and position. Choose an image or pick a frame from a video. Previewing does not attach a shared file.
- **Delete asset** defaults to this project and Shared Library. The confirmation also offers the current location alone. A saved timeline, Shooting bundle or generation input blocks deletion of the selection. Independent copies in other projects stay intact. The minus button removes only session bin membership.
- **Mac Delete** stays in Video Editor while a source or its saved prompt is open. Normal text deletion, timeline removal and Undo remain available.

### 2.61.1 — 2026-12-28

- **Settings** keeps one centered frame when switching sections. The left menu and compact version indicator stay visible while the right pane scrolls. Narrow screens use a row of four sections.
- **Video Editor** reserves space for credits, job counts and save status. Refreshing the balance keeps the last known value visible. Hover over a compact amount to see the exact balance.
- **Keyboard shortcuts** are editable in **Settings → Shortcuts** or **Video Editor → … → Customize shortcuts…**. Search by action or key, select a binding and press the new combination. Use **+** for a second binding, **×** to clear one and **Esc** to cancel recording. Resolve any conflict before saving.
- **Save shortcuts** applies changes to all projects in the current app or browser profile on this device. **Modified** lists overrides. Restore one command or use **Reset all**, then save. **Cancel** discards the draft. Shortcuts stay outside project archives. Saving shortcuts alone leaves provider settings untouched.

### 2.61.0 — 2026-12-28

- **Editing E1–E5** adds frame-accurate Replace and trim tools, independent easing curves, cut comparison and loops, picture and sound Take selection, J/L cuts, crossfades and track mixing. [Try an edit and check the cut](docs/virtual-production/HANDOFF.md).
- **Fit the Gap** checks the first and last references before submission and remembers the V1 destination across a project reload. If the gap has moved, its neighbors have been replaced or V1 is locked, review the result in the Library. Drop a project asset into an empty V1 gap to fit its length. Drop it on a clip to open Replace.
- **Shooting** groups Image / Board, Video Ref and Voice under Draft. Use Final Video for a Video Take or Fit Gap / Continue. Save reusable project prompts and send them to the Prompt Track.
- **Voice** supports per-line dialogue voices and still-based guides. Place a returned take at the original cue and choose whether to use it as an audio reference.
- **Project transfer** reports the source assets, Comps and Bundle prompts used in imported Takes. The ZIP includes both first-save backups for Shooting and Sessions. Use 2.61.0 or later when moving these projects between Macs.

### 2.60.0 — 2026-12-28

- **Keyframes** let you animate Scale, Position X/Y, Volume and Audio Pan independently. Set a diamond, move the playhead, then change the value to add a linear key. Audio automation is applied in the Mac mixer and FFmpeg exports.
- **Editing** adds + Video, vertical clip dragging and the Keep Gap switch. Select clips and press V to disable picture and sound together. Press V again to restore them.
- **Lift & Fit Gap** parks the original clip disabled on a free lower track and opens both V1 boundary frames for review before generation.
- [Editing roadmap E1–E5](docs/virtual-production/EDITING_E1_E5.md) and [handoff](docs/virtual-production/EDITING_E1_E5_PROMPT.md) describe upcoming work. Open projects edited with these controls on version 2.60.0 or later.

### 2.59.0 — 2026-12-28

- **Editing** keeps the preview and timeline stable when deselecting. Selecting a gap opens Fill Gap and selecting a clip restores Details. Type a Scale percentage or drag to preview it live.
- **Fit the Gap** shows the edited V1 boundary frames and uses those PNGs for generation. Fitted videos can match both cuts with editable scale and position keyframes. Compare all four frames and review low-confidence matches manually.
- **Prompts and transfer** let editors inspect, copy and extract saved generation prompts. Project packages preserve available Shooting references, takes, bundles and prompt assets. Older projects can only restore information they saved.

### 2.58.0 — 2026-12-28

- **Virtual production** adds audio-first shot sessions, sound planning, continuity controls, production package import and local agent commands. Live provider acceptance remains pending.
- **Story editing** plays nested Scenes and Acts, opens the selected Shot Bundle and restores the parent playhead on return. Render in place now caches just the selected duration as MP4 or WAV. Re-render older caches once to enable cached playback.
- **Delivery** exports the full Story from source media and keeps editable nested sequences in the portable archive alongside six aligned audio stems.
- **Mac timeline** improves backward scrubbing and playhead drag handling. UHD playback can still take time to settle after release.

### 2.57.0 — 2026-12-27

- **Shooting take stacks** keep retakes at the same shot without pushing later clips or replacing the current edit. The first video can auto-insert into a free range. Still images stay in Takes until you choose how to use them.
- **Open in Shooting** restores the original prompt, model settings, image, audio and video references from a selected clip or comp segment, even after a trim or split. **New Bundle** saves an editable version in the same shot. **New shot at playhead** starts an independent shot.
- **Takes · Comp** lets you audition a take, click to use its available portion, drag a range, or adjust cuts by frame. Duplicate the comp to try another edit. Preview and export use the same hard cuts and matching take audio.
- **Project recovery** saves each bundle before submission, checks late results by request ID, imports available legacy history, and protects saved references and unused takes from cleanup. Missing inputs can be relinked in a new version.
- See the [Shooting audit and test results](docs/AUDIT_REMEDIATION_HANDOFF.md#shooting-v2570) and [Shooting workflow](docs/SHOOTING_BUNDLE_SPEC.md).

### 2.56.0 — 2026-12-25
- **Shared Asset Library Cleanup (Scan & Purge Unused Shared Media)**:
  - **Backend Scan & Cleanup APIs** (`providers/shared-library.ts`, `providers/production-library.ts`):
    - Added `GET /api/shared-library/unused` to scan all Shared Asset Library entries (and stray unindexed files in `shared-library/media/`) strictly against currently available projects in `projects/` (archived projects are excluded). Protects every shared asset owned by, attached to (`globalAssetId`), or referenced by any active project's catalog, generation history, or `layers.json`. Aborts safely with HTTP `409` if any active project cannot be read.
    - Added `POST /api/shared-library/cleanup` with server-side re-verification right before deletion (TOCTOU-safe) and clean `purge()` removal (removes index JSON + media file without leaving `.removed` tombstones so restoring an archived project later can re-index cleanly).
  - **Cleanup UI in Shared Asset Library** (`src/components/SharedLibraryPicker.tsx`):
    - Added a **Cleanup Unused** button in the Shared Asset Library header (`Library → All projects` and Studio Shared Library) that opens the interactive cleanup panel showing active project count, protected in-use count, unused count & total reclaimable size, per-item preview / `Reveal in Finder` / `SelectionToggle`, stray-file `ToggleSwitch`, and confirmed bulk deletion with live freed-space summary.
  - Added automated regression suite `scripts/check-shared-cleanup.ts` wired into `npm run check:audit`.

### 2.55.0 — 2026-12-25
- **Top Toolbar Credits in Studio & Video Editor + Reveal in Finder Everywhere**:
  - **Studio & Video Editor Top Bar Credits** (`src/App.tsx`, `src/components/ProductionStudio.tsx`): forwarded `credits`, `isLoadingCredits`, `creditError`, and `onRefreshCredits` into `ProductionStudio`'s `appBar` bridge so the clickable Kie credit balance (`Wallet` + balance) is always visible on the top toolbar in both Studio and Video Editor modes, matching all other pages.
  - **Reveal in Finder in Home, Asset Library, Shared Library & Preview Modal** (`src/components/RevealInFinder.tsx`, `src/components/LibraryGallery.tsx`, `src/App.tsx`, `src/components/ProductionLibrary.tsx`, `src/components/SharedLibraryPicker.tsx`, `src/components/AssetPreviewModal.tsx`, `src/components/SequenceEditor.tsx`, `server.ts`):
    - Added a `FolderOpen` icon to `RevealInFinder`, normalized same-origin/query-string local library URLs via `normalizeLocalLibraryUrl()`, stopped click propagation on cards, and safely `decodeURIComponent`-decoded filenames in `server.ts` `resolveLibraryFile()`.
    - Added both quick-access thumbnail icon buttons and labeled **Reveal in Finder** buttons to **Home** (`LibraryGallery`) cards and the Home **Result Inspector** dialog.
    - Added quick-access thumbnail icon buttons on **Asset Library** (`ProductionLibrary`) and **Shared Asset Library** (`SharedLibraryPicker`) cards, added a **Reveal in Finder** button directly in the `AssetPreviewModal` top bar, and added compact **Reveal in Finder** buttons to the Video Editor's **Shared Library** bin.

### 2.54.0 — 2026-12-25
- **Audit Remediation Wave 3 (Hardening, Test Wiring & Dead-Code Cleanup — Full Audit Complete)**:
  - **4K Keyframe `zoompan` Optimization** (`providers/production-export.ts`): eliminated unnecessary `4×`/`6×` padding when keyframes never zoom out below `1.0×` (1× memory footprint at 4K and full `1.0×–3.0×` zoom range without hitting FFmpeg `zoompan`'s `z <= 10` clamp), and capped padded working buffers to `<= 7680px` width when zooming out (`scale < 1.0`).
  - **Payload JSON Inspector & Single-Pass `@TrackName` Mentions** (`TimelineGeneratePanel.tsx`, `ShootingDirectorPanel.tsx`, `src/models/sceneRules.ts`): stripped internal `__*` keys from Fit Gap Payload JSON Inspector and summed multi-video durations for credit estimation; displayed resolved Kie wire `mapping.modelId` in Shoot Refs Payload Inspector; converted `resolveTrackMentions` to single-pass regex alternation so colliding track names never double-replace.
  - **Dead-Code Removal & CI Test Wiring** (`package.json`, `src/vite-env.d.ts`): removed unused `ClypraEditorHost.tsx` and `src/editor/clypra/*` (~414 lines); wired `check-shooting-b.ts`, `check-clip-upscale.ts`, and `npm run check:audit` (`check-wave1-p0`, `check-wave2a-export`, `check-wave2b-2c`, `check-wave3-hardening`) into `npm run check:shooting`, `npm run check:sequence`, and `npm test`.
  - Updated `docs/AUDIT_REMEDIATION_HANDOFF.md` marking all 3 Waves complete.

### 2.53.0 — 2026-12-25
- **Audit Remediation Wave 2B & 2C (Effects & Native Metal Preview Parity + Editing & Shooting Stability)**:
  - **Effects, LUT Math & Preview Parity**: fixed 1D per-channel linear interpolation, 3D trilinear interpolation, and `DOMAIN_MIN`/`DOMAIN_MAX` normalization in `src/models/cubeLut.ts` (zero-bias identity LUTs across all sizes); added `sequence.adjustments` to `previewRecipe()` (`sequencePreviewProtocol` v13) for proper preview cache invalidation; aligned browser `clipMotionTransformAt()` (`src/models/sequence.ts`) with Native Metal & Export (`zoom 1.18×`, `pan 1.16×`, `pan-left -8% → +8%`); wired `Compare original` (`bypassColorPreview`) into `MacMonitor` / `DirectMonitor` and prevented Auto-Match double-zooming after Manual Seam Match (`SequenceEditor.tsx`).
  - **Native macOS Metal Compositor & Monitor** (`MacMonitor.tsx`, `monitor.m`, `compositor.m`, `timeline-mixer.m`): added missing `titles`, `quality`, `fps`, `pictureDuration`, `duration` dependencies in `MacMonitor.tsx` and passed `pitch` to non-mixer retime; updated `monitor.m` to preserve paused playhead `target` on live style edits (no jump to `00:00`) and marshal `seekToTime` completion handlers onto the main queue; fixed `compositor.m` Gaussian blur infinite extent before `CIVignette` (fixes *Dreamy Glow* and overlay edges), proportional fade scaling when `fadeIn + fadeOut > span`, and unified cache eviction accounting; cleaned up Objective-C compiler warnings.
  - **Editing Stability**: fixed off-by-one `A0 → A1` track lock keys in `applyClipSpeedWithRipple` (`sequence.ts`) and `insertExtendedClipAfter` (`clipExtend.ts`) and added `🔒` Track-Level Lock buttons on all track headers (`V1`, `V2–V5`, `B1–B2`, `A1–A16`); fixed `ClipValueSlider` `"Audio speed"` heading/testId and speed-aware `AudioFades.tsx`; separated background auto-save from blocking `busy` state (`ProductionStudio.tsx`) so auto-save never disables the editor or kills shortcuts; coalesced rapid range slider commits into 1 Undo step; fixed `Q` head ripple trim sync for overlays/audio inside the retained clip, drop-frame timecode display, and `libraryWidth` divider typo.
  - **Shooting Stability**: passed `sequenceId={activeSequence.id}` from `ProductionStudio` to `SequenceEditor` to isolate Takes across Named Sequences; added a 15s grace window in `reconcileTakeJobs` (`shootingTakes.ts`, `ShootingDirectorPanel.tsx`) to prevent immediate `'submitting' → 'unknown'` flips; fixed `Last Frame → Ref Track` when playhead is at/past V1 end; fixed `onAddRegion` in `ShootingTracks.tsx` to match track `role` and compatibility; restored full `modality`/`spanSec`/`excludedIds`/playhead state on `Retake`.
  - Added regression suite `scripts/check-wave2b-2c.ts` and updated `docs/AUDIT_REMEDIATION_HANDOFF.md`.

### 2.52.0 — 2026-12-25
- **Audit Remediation Wave 2A (Export Reliability & Storage Hardening)**:
  - **Monotonic Stall Watchdog & Fast Parallel Abort** (`providers/production-export.ts`): fixed `frame=` watchdog check to require strictly increasing `frameNum > lastFrame` so frozen FFmpeg processes trigger the stall watchdog instead of resetting it every 500ms; linked `runPool` with a pool-scoped `AbortController` + immediate child termination on first error so sibling 4K encodes stop immediately instead of running to completion.
  - **ProRes LT 10-bit 4:2:2 Preservation & Scoped Hardware Fallback** (`providers/production-export.ts`): kept `yuv422p10le` / `yuva444p10le` across transition, overlay, and title filtergraphs when exporting `prores-lt` (no longer downgraded to 8-bit `yuv420p`); scoped hardware-to-CPU fallback strictly to video encode/composite stages (never re-encoding video on audio mix / `ENOENT` / `ENOSPC` failures) and preserved the `(fallback)` encoder label.
  - **Safe Clear Cache Reset** (`providers/preview-cache.ts`, `providers/storage-info.ts`, `server.ts`): added `reset()` and directory re-creation on `createPreviewClipCache` so preview caching recovers cleanly after clicking Clear Cache; guarded `/api/storage/clear-cache` with HTTP `409` while a local render is active.
  - **Audio Limiter, Thai Downloads, Delivery ZIP Overlays & Poll Retries** (`providers/timeline-audio.ts`, `providers/production-export.ts`, `server.ts`, `src/components/ProductionStudio.tsx`): enabled `alimiter=limit=0.95` on V1-only exports to prevent clipping when clip volume > 1.0; fixed `/api/download` `Content-Disposition` with RFC 5987 UTF-8 encoding for Thai/Unicode filenames; included `sequence.overlays` in Delivery ZIP and clarified UI label; added up to 8 transient network error retries during export status polling.
  - Added regression suite `scripts/check-wave2a-export.ts` and updated `docs/AUDIT_REMEDIATION_HANDOFF.md`.

### 2.51.0 — 2026-12-25
- **Audit Remediation Wave 1 (P0 Critical Fixes — Editing, Shooting, Export & Upscale)**:
  - **AI Upscale & Extend Clip Import Endpoint**: implemented `POST /api/projects/:projectId/assets/import-url` (`providers/production-library.ts`, `server.ts`) supporting local project/shared files and SSRF-checked remote URLs with automatic role sanitization and lock-safe concurrent imports; updated `studioAssetIds()` (`src/models/assets.ts`) to protect both `upscale.originalAssetId` and `upscale.upscaledAssetId` from deletion; eliminated stale `commit` closure in async upscale handlers (`SequenceEditor.tsx`).
  - **Export Fades, Overlay PiP/PNG Alpha & NTSC FPS**: fixed `fade=t=in/out` ordering before `setpts=+offset/TB` for overlays and titles so offset fades render visibly instead of disappearing (`providers/production-export.ts`); added RGBA alpha-preserving intermediate (`utvideo -pix_fmt rgba` + transparent padding + `alphaextract`/`alphamerge`) for V2–V5 PiP/transparent overlays while preserving VideoToolbox GPU speed for full-screen opaque B-roll; fixed NTSC fractional FPS (`23.976` / `29.97` / `59.94`) integer GOP windowing and `zoomblur → zoomin` xfade mapping (`providers/preview-ranges.ts`, `providers/production-export.ts`).
  - **Shooting Mode Submit, Pricing & Fit Gap Model Parameters**: fixed `Nano Banana 2.1` to resolve the `image-to-image` registry entry (`image_input`) when reference images are active (`src/models/shootingModels.ts`); added `MISSING_FIRST_FRAME` (`Kling 4.5 Preview`) and `MISSING_MEDIA_REF` (`PixVerse V7 Fusion`) blockers and aligned `Seedance 2.5` / `PixVerse V7` capability limits (`src/models/shootingCompiler.ts`, `src/models/shootingModels.ts`); added Seedance 2.6 / 2.6 Flash / 2.0 Fast / Wan 3.0 to `pricingMediaMetadata` (`src/models/mediaMetadata.ts`) and passed `__sourceVideoMetadata` with duration fallback for `HappyWan Video Prime` cost estimation; fixed blank Model Parameters labels (`p.label → p.name`) and short-gap duration clamping against `min: -1` (`TimelineGeneratePanel.tsx`, `src/models/timelineGenerate.ts`).
  - **Editing Core & FPS Cadence**: fixed Adjustment Layer Inspector visibility, selection isolation, and `Delete`/`Backspace` removal; kept dragged overlays mounted in their original lane during cross-track vertical drag so WebKit/Tauri preserves pointer capture; stored explicit lane kind (`v1`/`overlay`/`audio`) in clipboard so Copy/Paste of post-gap V1 clips never lands on wrong tracks (`SequenceEditor.tsx`); fixed `inspectCadence` closest-rate matching (`src/models/timelineClock.ts`) so 30fps/24fps are not mis-suggested as 29.97/23.976.
  - Added end-to-end regression suite `scripts/check-wave1-p0.ts` and handoff log `docs/AUDIT_REMEDIATION_HANDOFF.md`.

### 2.48.0 — 2026-12-24
- **Background Batch AI Upscale, Pre-Flight Credit & Time Estimator, Model Picker & Live Progress Bar**:
  - Added `planBatchUpscale`, `estimateSingleUpscaleCost`, `stageAssetUpscaleReview`, `approveAllPendingUpscales`, and `countPendingUpscales` (`src/models/clipUpscale.ts`): automatically deduplicates split clips sharing the same source asset so you never pay twice, skips locked or already-high-res clips, sums exact unique video duration, and calculates exact credit + USD cost via `MODEL_REGISTRY` plus a realistic background processing time range before submission.
  - Added a **Video Upscale Model selector** (`Kie Video Upscaler` 1.5–6 cr/s vs `Topaz Video Upscale` 8–14 cr/s) inside the Clip Inspector (`SequenceEditor.tsx`), with pre-flight cost confirmation for multi-clip batches (e.g. double-click `V1` → Batch Upscale all low-res clips in 1 click).
  - Added a concurrency-controlled background queue (2 parallel jobs) and a **Persistent Background Batch Upscale Progress Bar** above the timeline showing live `%` progress, `upscaling / queued / ready / failed` counts, active filenames, elapsed timer, **`Approve All Ready`**, **`Retry Failed`**, and **`Cancel Queued`**.

### 2.47.0 — 2026-12-24
- **Batch Multi-Clip Editing, Double-Click Track Select-All, Highlight Fix & Audio Speed + Pitch Shift**:
  - **Batch-Edit All Selected Clips** (`SequenceEditor.tsx`): when multiple clips are selected (`Shift+Click` range, `⌘+Click` toggle, or track select-all), editing Look Presets, Film LUTs / `.cube`, Tone & Color sliders, Visual FX, Volume, Pan, Mute, Speed, Pitch Shift, Audio EQ, Fades, and Transform in the Clip Inspector now applies to **all unlocked selected clips together** (with a `Batch editing N selected clips` banner at the top of the Inspector).
  - **Double-Click Track Header to Select All Clips**: double-clicking any track header (`V1`, `V2..V5`, `B1..B2`, `A1..A16`) immediately selects all unlocked clips on that track.
  - **Eliminated Accidental Text Highlighting**: added `select-none` on the Clip Inspector panel and cleared browser text selection on `Shift+Click` / `⌘+Click` so multi-selecting clips never highlights Inspector text in blue.
  - **Audio Speed (`0.25×`–`4×`) & Pitch Shift (`-12` to `+12` semitones)** (`assets.ts`, `production.ts`, `sequence.ts`, `providers/tempo.ts`, `providers/desktop-audio.ts`, `providers/timeline-audio.ts`, `providers/production-export.ts`, `realtimeMix.ts`, `sequencePreview.ts`, `directPlayback.ts`, `SequenceEditor.tsx`): added independent Pitch Shift (using FFmpeg `asetrate` + `aresample` + `atempo` duration compensation) and Audio Speed across live 48 kHz desktop playback, timeline clip bar sizing, and MP4 export.

### 2.46.0 — 2026-12-24
- **Non-Destructive Scene & Timeline Versioning (`Duplicate` in Project Scenes & Timelines)**:
  - Added `duplicateSequence` and `suggestDuplicateName` (`src/models/namedSequences.ts`) to deep-clone any Scene, `Main edit`, `Master Cut`, or standalone edit — preserving all V1 clips/gaps, overlays, audio tracks, titles, adjustments, markers, session bin, shooting reference tracks, and `Scene Rules` with zero shared references to the original version.
  - Added **Duplicate** controls across `ProductionStudio.tsx`: a per-item Copy icon on every row of **`Project Scenes & Timelines`**, a **`Duplicate current`** action button right next to `Rename current`, and a **`Duplicate`** button on every Scene card in **Studio → Board** — each prompting for a version name (auto-suggesting `(v2)`, `(v3)`, …) and switching straight to the new copy while keeping the original intact.

### 2.45.3 — 2026-12-24
- **Optional End Frame in `Fit Gap / Continue` (Open-Ended Last-Frame Continuation Without End Frame)**:
  - Removed the hard End Frame requirement in `Fit Gap` mode (`TimelineGeneratePanel.tsx`, `ShootingDirectorPanel.tsx`): when there is no following clip (or when the user clicks **`Skip`** on the End Frame preview), `Fit Gap / Continue` seamlessly generates directly from the Start Frame (exact last frame of the previous clip) using all 49 Start-Frame I2V models, with clear `Continue from Last Frame` vs `Fill Gap (Start → End)` submit labels and live JSON payload reflection.

### 2.45.2 — 2026-12-24
- **Unified Two-Way Shoot Duration & Draggable Timeline `Shoot · Xs` Bracket Handle**:
  - Made the purple `Shoot · Xs` duration bracket on the Shooting Mode timeline (`ShootingTracks.tsx`) directly resizable by dragging its right-edge handle (`⋮`, snapping to whole seconds by default or `0.1s` with `⌘`/`⌥`).
  - Synchronized Shooting Duration **two-way** as a single source of truth across the timeline bracket, `Shoot Refs` (`Duration (s)`), `Fit Gap` (`Duration (s)`), and the top `Next Xs` summary (`ShootingTracks.tsx`, `ShootingDirectorPanel.tsx`, `TimelineGeneratePanel.tsx`).
  - Sanitized `cinemaOverride` inside `updateDirectorState` so `validPlan()` never silently drops `spanSec` updates when an optional cinema field is `undefined`.

### 2.45.1 — 2026-12-24
- **Fix Black Start Frame Preview in `Fit Gap` & Whole-Second Gap Drag Snapping (`⌘` for Fine)**:
  - Fixed `TimelineGeneratePanel.tsx` (`Fit Gap` Start/End Frame previews & `Start Frame` preview) to pass server-side FFmpeg `endpoint` (`/api/media/frame?url=...&full=1&last=1` on untrimmed clip tails) to `TimelineFrameImage`, eliminating black tail frames caused by WKWebView `<video>` end-of-file seeking.
  - Made dragging V1 clips or multi-selected/linked clip groups (`SequenceEditor.tsx`) snap opened gap widths to exact whole seconds (`1s, 2s, 3s, 4s, 5s…`) by default for clean AI video generation, while holding **`⌘ Command`** (or **`⌥ Option`**) switches smoothly to frame-accurate fine dragging (and aligned Shooting Mode reference track snapping to support `⌘ Command` / `⌥ Option` as well).

### 2.45.0 — 2026-12-24
- **Shooting Mode `Fit Gap` Tab, Persistent `Scene Rules` (System Prompt), Global `No Music` Switch & `@TrackName` References**:
  - Added a dedicated **`Shoot Refs` | `Fit Gap`** tab switcher inside Shooting Mode (`ShootingDirectorPanel.tsx`, `ShootingTracks.tsx`, `SequenceEditor.tsx`): `Shoot Refs` handles vertical Reference Tracks + Prompt Track, while `Fit Gap` embeds the full horizontal First/Last Frame & Gap Fill generator (with live V1 gap badge count, exact final-frame capture, 49 start-frame models, real `MODEL_REGISTRY` pricing, and `applyFitToGap` insertion).
  - Created a shared 3-layer **`Scene Rules` (System Prompt) + `No Music`** engine (`src/models/sceneRules.ts`, `src/components/SceneRulesCard.tsx`):
    - Persistent per-scene **`Scene Rules`** saved inside `sequence.shooting.directorState.sceneRules` (never wiped on playhead movement) with 1-click **`One-Shot (No Cut)`**, **`1st-Person POV`**, **`Strict Continuity`** toggles and a constant scene directives box — automatically shared across Shooting Mode (`Shoot Refs` + `Fit Gap`) and Editing Mode (`AI Gen`).
    - Global **`No Music (Foley & Dialogue Only)`** `ToggleSwitch` across Shooting Mode, Editing Mode (`TimelineGeneratePanel`), Extend Clip (`ExtendClipPanel`), and standalone Video Gen (`MediaWorkspace`): appends a protected trailing audio guard after any LLM enhancement AND auto-injects anti-music terms into `negative_prompt` on models that support it (`Wan 2.5 / 2.6 / 2.7`).
  - Added **Inline Reference Track Rename** directly in the Shooting Mode track headers (`ShootingTracks.tsx`: double-click track name or click `✎`) plus **`@TrackName` Mention Resolution** (`resolveTrackMentions` in `sceneRules.ts` & `shootingCompiler.ts`) and 1-click `@TrackName → Image1` chips under the Prompt & Scene Rules boxes — citing `@Pam` automatically binds to whichever reference clip is active on track `Pam` at the playhead (`Image1 (Pam)` or `@Image1 (Pam)`).

### 2.44.3 — 2026-12-24
- **Fix Shooting Mode Credit Estimator Parity With Video Gen (`MODEL_REGISTRY` Single Source of Truth)**:
  - Replaced stale hardcoded prototype credit rates in `compileShootingPlan` (`src/models/shootingCompiler.ts`) with `estimateCost()` from `MODEL_REGISTRY` using the exact `buildShootingSubmitParams` payload (including resolution tier, duration, and reference video duration billing).
  - Shooting Mode now matches Video Gen / Image Gen credit estimates 100% identically across all 9 models (e.g. `Wan 3.0 Video` 480p 20s = **160 cr** instead of the stale 60 cr; 720p 20s = 320 cr; 1080p 20s = 640 cr; `HappyWan`, `Seedance 2.5 / 2.6 / 2.6 Flash / 2.0 Fast`, `PixVerse V7`, `Kling 4.5`, and `Nano Banana 2.1` all reflect exact Kie resolution & input-video rates).
  - Also stripped default `seed: 0` and silent prompt rewriting in `buildShootingSubmitParams` (`src/models/shootingModels.ts`) and fixed the Shooting Mode `Inspect Exact API Payload (JSON)` box (`ShootingDirectorPanel.tsx`) to display the exact `buildShootingSubmitParams` wire payload and `registryModelId`.

### 2.44.2 — 2026-12-24
- **Transparent Exact API Payload Inspector, Fixed-Seed Removal & Seedance 2.6 Start-Frame Unlock**:
  - Added expandable **`Inspect Exact API Payload (JSON)`** directly above the Generate button in both Editing Mode (`TimelineGeneratePanel.tsx`) and Shooting Mode (`ShootingDirectorPanel.tsx`), displaying the exact `POST /api/v1/jobs/createTask` `model` and `input` (including exact `prompt`, start/end frame key, duration, resolution, and extra params) before spending credits, plus rendered the submitted prompt on every job card in the Editing Mode queue.
  - Stripped default `seed: 0` / `-1` from `buildTimelineGenInput` (`timelineGenerate.ts`), `TimelineGeneratePanel.tsx`, and `ExtendClipPanel.tsx` so models like `Wan 3.0 Video` and `PixVerse V6` generate with random seeds instead of locking to fixed `seed: 0`.
  - Unlocked `Seedance 2.6`, `Seedance 2.6 Flash`, and `Seedance 2.0 Fast` in Editing Mode **Start Frame** and **Fill Gap** workflows (`timelineGenerate.ts`).
  - Upgraded `ExtendClipPanel.tsx` to use exact server-side `captureFullResFrame` (reverse-EOF final frame PNG) and disable silent provider prompt rewriting (`enable_prompt_expansion` / `prompt_extend` / `prompt_optimizer`).

### 2.44.1 — 2026-12-24
- **Exact Final-Frame Extraction (Zero Missing Frames) & Safe Seam-Match Guard**:
  - Fixed `extractFullResFramePng` (`providers/thumbnails.ts`) where `-sseof -0.3 / -1.0` fallback extracted a frame 0.25–1.0 seconds (6–30 frames) *before* the end of the video, causing visible jump cuts when generating a continuation from the last frame. Replaced with `-sseof -1.5 -vf reverse -frames:v 1` and wired `lastFrame: true` for untrimmed clip tails across `server.ts`, `timelineGenerate.ts`, and `SequenceEditor.tsx` so the exact literal final decoded frame is always extracted.
  - Tightened `matchSeamDetailed` (`providers/sequence-match.ts`) to `0.88×–1.14×` with a strict confidence threshold (`improvementPct >= 8%`, `bestError < 0.65`) and added a `data.confident` guard in `SequenceEditor.tsx` so `Match Seam Now` never over-zooms unrelated frames.

### 2.44.0 — 2026-12-24
- **Editing Mode `TimelineGeneratePanel` Full Model Parameters & Exact Prompt Fidelity**:
  - Disabled provider-side silent prompt rewriting (`enable_prompt_expansion`, `prompt_extend`, `prompt_optimizer`) by default in `buildTimelineGenInput` (`timelineGenerate.ts`) so Wan 2.5/2.6/2.7 and Hailuo follow your exact written prompt instead of secretly rewriting it.
  - Added a collapsible **`Model Parameters (Same as Video Gen)`** section inside `TimelineGeneratePanel.tsx` exposing each model's full parameter schema (`mode`, `negative_prompt`, `camera_fixed`, `fixed_lens`, `prompt_extend`, `seed`, `hdr`, etc.) using `ToggleSwitch` and selects.
  - Fixed `Seedance 2.5` / `2.5 Flash` / `2.6` / `2.6 Flash` / `2.0 Fast` Start Frame (`first_frame_url`) mapping, clamped `Kling 4.5` resolution to valid options, excluded lip-sync/transition-only models from Start Frame mode, and auto-reset `promptOverride` on model/mode change or enhancer refusal.

### 2.43.1 — 2026-12-24
- **Eliminate 1-Frame Black Flash When Scrubbing Across Cuts**:
  - Held the final source frame across tiny `< 0.25s` container/track duration deficits at clip tails in `compositor.m` and added an adjacent-clip cut-boundary frame fallback in `startVideoCompositionRequest`, so stepping `←` / `→` across clip seams never flashes a black frame.

### 2.43.0 — 2026-12-24
- **1-Click Bidirectional `Match Seam Now (Auto-Zoom)` in Clip Inspector**:
  - Added wide-range (`0.80×–1.25×`) zero-mean normalized seam matching (`matchSeamDetailed` in `providers/sequence-match.ts`, `matchSeamManual` in `providers/live-match.ts`, and `POST /api/projects/:id/sequence/match-seam` in `providers/production-export.ts`) that handles lighting/exposure drift and automatically detects which side of the cut is wider.
  - When Clip 2 is already more zoomed-in than Clip 1, automatically **zooms Clip 1 IN** instead of shrinking Clip 2 (preventing black borders); when Clip 2 is wider, **zooms Clip 2 IN** — committing exact 0.1%-precision scale with full Undo support via the new **`Match Seam Now (Auto-Zoom)`** button in `SequenceEditor.tsx`.

### 2.42.1 — 2026-12-24
- **Fix Clip 2 Freeze When Scrubbing Across Cuts in Native Metal Player**:
  - Updated `compositor.m` (`lane()`) to alternate A/B `AVMutableCompositionTrack` lanes for consecutive video clips so AVFoundation maintains a separate, pre-warmed hardware decoder across cuts instead of freezing on Clip 1's last frame when scrubbing into Clip 2.
  - Restricted `scaleTimeRange:` to `rate != 1` clips only so normal-speed clips preserve exact 1:1 frame timestamp mapping during `←` / `→` frame stepping.

### 2.42.0 — 2026-12-24
- **Crash-Free Rapid Arrow-Key Frame Stepping & Live `Auto Match Previous Clip` in macOS Metal Preview**:
  - Eliminated the `dispatch_sync(queue, ^{})` deadlock inside `cancelAllPendingVideoCompositionRequests` (`compositor.m`), stopped missing cut-boundary frames from fatally failing `AVPlayerItem`, and added `[player.currentItem cancelPendingSeeks]` (`monitor.m`) so holding or rapidly tapping `←` / `→` to step frame-by-frame across cuts never crashes or freezes the macOS app.
  - Enabled **`Auto Match Previous Clip`** (`useLiveMatches` → `nativeLiveSegments`) in macOS Native Metal live preview (previously disabled when `useNative` was true), so micro-zoom/crop seams between consecutive AI-generated clips are automatically aligned live during editing as well as on export, with live matched scale percentage (`e.g. 101.3%`) shown in the Clip Inspector.

### 2.41.0 — 2026-12-24
- **Video Editor Free Clip Reorder / Swap on V1 & Cross-Track `V1 ↔ V2 / V3 / V-1` Drag**:
  - Unlocked V1 horizontal dragging (`reorderV1Clip` in `sequence.ts` & `SequenceEditor.tsx`): dragging any V1 clip left or right past another clip's midpoint now displays a glowing teal insertion seam and cleanly swaps/reorders clips instead of pushing downstream clips forward.
  - Enabled seamless vertical cross-track dragging between `V1` and all overlay/underlay video tracks (`V2`, `V3`, `V-1`) via `moveV1ClipToOverlay` and `moveOverlayClipToV1` with live target-track highlighting and V1 insertion seam preview.

### 2.40.0 — 2026-12-24
- **First-Class Timeline `Prompt` Track in Shooting Mode**:
  - Typing a shot prompt in `ShootingDirectorPanel.tsx` now automatically creates and live-updates a time-bounded `✎ Prompt` clip on a dedicated **`Prompt` Track** (`ShootingTracks.tsx`) spanning the current Shoot Span alongside your Reference Set.
  - Scrubbing or moving the Playhead automatically switches the Shot Direction box to whichever Prompt clip is active under the playhead (and clears to empty on gaps so Set 1, Set 2, and Set 3 prompts never bleed into each other).
  - Prompt clips can be dragged, trimmed, split, copied/pasted (`⌘C`/`⌘V`), and aligned with references via `Align refs to Xs span`, while `shootingCompiler.ts` cleanly compiles the active Prompt clip without duplicate text or redundant prefixes.

### 2.39.0 — 2026-12-24
- **Shooting Mode Timeline-Scoped Prompt Reset & Direct + Technical Refusal Fallback**:
  - Fixed stale enhanced prompts (`promptOverride`) carrying over across shots in `ShootingDirectorPanel.tsx`: any playhead move, direction edit, reference change, or cinema preset change now automatically resets `promptOverride` so previous takes never bleed into new shots, and **Enhance** always enhances the fresh `compiledPrompt` at the current playhead.
  - Added automatic post-take prompt reset: after submitting a take for `[startFrame, endFrame]`, moving the playhead past that span clears the already-used direction text automatically (with a 1-click **Restore** button) and added **`Pin to timeline`** to store per-shot prompts directly on a `Direction` track bounded to that shot's time span.
  - When LLM enhancement is refused/blocked, immediately clears any old override and switches to **Direct + Technical (No LLM)** (your direction + camera/lens settings + active reference tags) ready to Generate directly.

### 2.38.1 — 2026-12-24
- **Strict Keyboard Shortcut Scoping (Prevent Accidental Browser Back on `Delete` / `Backspace`)**:
  - Added a global non-text-input keyboard navigation guard in `App.tsx` that blocks `Backspace`, `⌘[`, `⌘]`, `Alt+←/→`, and `⌘←/→` (in Video Editor / Studio) from triggering macOS WKWebView / browser history Back/Forward navigation when focus is on `<select>`, `<button>`, sliders, or timeline elements.
  - Tightened `SequenceEditor.tsx` shortcut containment in both Editing and Shooting Modes so `Delete` / `Backspace` and timeline editing keys stay strictly inside the active workspace without leaking to page navigation.

### 2.38.0 — 2026-12-24
- **Shooting Mode Cross-Track Reference Drag, Drag-to-Reorder Tracks & Copy/Paste (`⌘C` / `⌘V`)**:
  - Enabled dragging Reference regions vertically across compatible Reference tracks (with live teal drop-target lane highlighting and `Option/Alt`-drag to duplicate across tracks) in `ShootingTracks.tsx`.
  - Added drag-and-drop track reordering (`⋮⋮` grip handle + top/bottom insertion indicator) directly on the Reference track header column so tracks can be grouped and reordered effortlessly.
  - Added Reference region **Copy (`⌘C`)**, **Paste (`⌘V`)** across compatible tracks at playhead (with auto-shift if overlapping), and **Duplicate (`⌘D`)**, plus inline **`Copy (⌘C)`** and **`Paste ref (⌘V)`** buttons in the Shooting inspector.

### 2.37.1 — 2026-12-24
- **Unobstructed Shooting Mode Reference Monitor & Click-to-Zoom Lightbox**:
  - Moved Reference card captions out from on top of the thumbnails into a slim bottom bar below each image (`ShootingTracks.tsx`) and added a 1-click **`Hide labels` / `Show labels`** toggle for pure full-bleed reference viewing.
  - Separated non-media tracks (camera/lens/settings/text) into a compact color-coded chip strip at the top so reference images fill the grid side-by-side at full height without wasted space.
  - Added **Click-to-Inspect Lightbox** on every reference image card (full-size modal preview) and constrained the Program monitor label width (`SequenceEditor.tsx`) so long prompt names never obstruct the video.

### 2.37.0 — 2026-12-24
- **Shooting Mode 1-Click `Capture → Ref Track` & Full-Res Last-Frame Extraction**:
  - Fixed `/api/media/frame?full=1` (`server.ts`, `providers/thumbnails.ts`) to call `extractFullResFramePng` with multi-step `-sseof` fallbacks (`-0.05s`, `-0.3s`, `-1.0s`), returning genuine lossless full-resolution PNG bytes so capturing the exact last frame of a generated video never fails or triggers `Unsupported or invalid media`.
  - Added smart playhead resolution in Shooting Mode (`SequenceEditor.tsx`): when the playhead is parked at the end of a V1 clip (or on the gap right after it), the toolbar automatically targets that clip's last frame and offers **`Last Frame → Ref Track`** (or **`Capture → Ref Track`** inside a clip), which captures the full-res PNG, saves it to Library + Scene Bin, and drops it straight onto an empty/free Reference Track at the playhead (auto-creating a new Reference Track if needed) for the active Shoot Span.

### 2.36.2 — 2026-12-24
- **Shooting Mode Program Preview Audio**:
  - Removed the hardcoded `muted` attribute on the Shooting Mode Program `<video>` monitor (`SequenceEditor.tsx`) so newly generated takes play with full audio immediately in Shooting Mode, respecting clip `volume`, clip `muted`, and V1 track mute state.
  - Added an inline **`Audio` / `Muted`** toggle badge on the Shooting Mode Program monitor pane for quick muting when auditioning reference audio guides.

### 2.36.1 — 2026-12-24
- **Hardened macOS Native AVFoundation / Metal Playback & Diagnostics**:
  - Auto-upgraded straight-cut compositions with non-identity `preferredTransform` (rotated/scaled videos) to the Metal GPU compositor instead of failing (`monitor.m`).
  - Clamped track `insertTimeRange` intersections against actual `AVAssetTrack.timeRange` in both `monitor.m` and `compositor.m` so slight container/metadata duration mismatches on AI-generated clips no longer fail composition load.
  - Stopped treating interrupted/cancelled seeks as fatal playback errors, auto-restarted `AVAudioEngine` after macOS audio route changes (Bluetooth/AirPods/sleep-wake) in `timeline-mixer.m`, skipped redundant non-mixer WAV retime calls when the live PCM mixer is active, widened `desktop-audio.ts` retime rate bounds to `0.1–8×`, and raised `monitor.rs` style/gain validation to `0.0–2.0`.
  - Exposed exact native errors via `mk_last_error()` (instead of hiding them behind `"AVFoundation unavailable."`), ignored harmless `Superseded monitor` races when switching between Shooting and Editing, auto-recovered Native Metal on timeline edits, and added a 1-click **`Retry Native`** button on the fallback banner.

### 2.36.0 — 2026-12-24
- **Exact Shooting Mode Duration (`2–30s` Wan 3.0, `2–45s` HappyWan), Visual Shoot Span Band & 1-Click Track Alignment**:
  - Updated `shootingModels.ts` and `shootingCompiler.ts` with continuous `durationRange` (`2–30s` for Wan 3.0, `2–45s` for HappyWan, `4–15s` for Seedance 2.6 / 2.0 Fast, `3–45s` for Kling 4.5) so setting `Span = 20s` genuinely generates `20s` on Wan 3.0 instead of silently capping at `15s`, and warns explicitly whenever a model's max duration clamps the span.
  - Displayed exact output duration (`Generate Take · 20s · 480p`) directly on the Generate button and added a translucent **`Shoot · Xs`** band across Shooting reference lanes, whole-second edge snapping when dragging reference regions, and a 1-click **`Align refs to Xs span`** button to prevent accidental mid-range lens/reference mismatches.

### 2.35.0 — 2026-12-24
- **Shooting Mode Auto-Insert, Live Progress Spinner, Duplicate-Submit Guard & Truly Smooth Video Playback**:
  - Updated `reconcileTakeJobs()` in `src/models/shootingTakes.ts` to resolve and attach `outputAssetIds` from project assets on completion, and added an **Auto-insert into timeline when done** toggle (ON by default) in `ShootingDirectorPanel.tsx` so finished Shooting takes automatically land at their planned timeline anchor (`V1`/`V2`).
  - Added live spinning progress + elapsed timer (`Generating · Xs`) on active take cards, `In Timeline` completion badge, and a smart **duplicate-submit guard** that blocks accidental double-clicks on the exact same shot while immediately letting you queue additional different takes concurrently.
  - Eliminated Shooting Mode `<video>` seek-stall stutter in `SequenceEditor.tsx` by seeking only once on play start / clip switch (and respecting `el.seeking` / `readyState >= 3` with a 1.2s drift threshold so hardware video decoding runs completely uninterrupted).

### 2.34.0 — 2026-12-24
- **Fix Kie 422 Error (Remove Leaked `requestId`) & Strip DeepSeek Reasoning Thoughts**:
  - Removed bare `requestId` from `buildShootingSubmitParams`, `ExtendClipPanel`, and `SequenceEditor` upscale (keeping only `__layerRequestId`, which `App.tsx` strips before sending to Kie) so Kie API endpoints like Wan 3.0 no longer reject requests with HTTP 422 due to an unknown `requestId` field.
  - Updated `extractLlmText()` in `providers/prompt-enhancer.ts` to skip `type: 'reasoning'` / `'thinking'` blocks in DeepSeek Responses API output and strip `<think>...</think>` tags so internal LLM chain-of-thought never leaks into the enhanced prompt.

### 2.33.1 — 2026-12-24
- **Fix Home Page & Activity Trash Delete Button on macOS Desktop**: Replaced `window.confirm(...)` in `handleDeleteLogs` (`src/App.tsx`) with `workspaceDialog(...)` so clicking the Trash icon or `Delete selected` on the Home page opens a real confirmation modal instead of silently returning `false` in macOS WKWebView.

### 2.33.0 — 2026-12-24
- **Seamless 1-Click Save Project (Eliminate "Library changed in another tab" 409 Loop)**: Updated `ProductionStudio.tsx` so whenever Library assets change in the background (new generations, imports, exports, or Shared Library attachments), `data.revision` stays automatically synced and `save()` transparently fetches the latest revision and retries on HTTP 409 — eliminating the dead-end `"Library changed in another tab. Reload the library and try again"` error while preserving all unsaved edits.

### 2.32.0 — 2026-12-24
- **Fix Shooting Mode Model Routing & Per-Model Parameter Validation**: Added `registryModelId` and `buildShootingSubmitParams()` in `src/models/shootingModels.ts` and wired it into `ShootingDirectorPanel.tsx` (plus fixed `__studioModel` routing in `ExtendClipPanel.tsx` and `SequenceEditor.tsx` upscale). Shooting Mode now passes the exact `__studioModel` logicalId (never falling back to an unrelated Video tab model like LTX), populates `defaultsFor(model)`, maps exact resolution/quality casing (`480p` vs `480P` vs `quality` for PixVerse V7), sets `reference_task_type: 'reference'` on HappyWan, and filters file keys to each model's exact schema. Added `scripts/check-shooting-submit.ts` validating every Shooting model against `MODEL_REGISTRY`'s `validateParameters`.

### 2.31.0 — 2026-12-24
- **Persist All Shooting Mode Settings with Project (`directorState`)**: Saved every Shooting Director parameter (`modality`, `modelId`, `resolution`, `spanSec`, `fineSpan`, `target`, `directionText`, `promptOverride`, `cinemaOverride`, `excludedIds`, `enhanceEngine`, `enhanceStyle`) directly into `sequence.shooting.directorState` (`src/models/shooting.ts`, `ShootingTracks.tsx`, `ShootingDirectorPanel.tsx`). All Shooting prompts, Cinema Presets, model/resolution selections, and exclusions now persist per scene when saving the project, survive restarts and scene switches, and travel inside `.kaiproject.zip` transfers.

### 2.30.0 — 2026-12-24
- **Shooting Mode: Seedance 2.6 / 2.6 Flash / 2.0 Fast, Resolution Picker, Explicit REF Badges & Concise Enhancer**:
  - Added `bytedance/seedance-2-6-flash`, `bytedance/seedance-2-6`, and `bytedance/seedance-2-fast` (with verified `@Image/@Video/@Audio` multi-reference support and resolutions `480P/720P/1080P/4K`) to `src/models/shootingModels.ts`, and clarified `Kling 4.5 Preview (First/Last Frame)`.
  - Added per-take **Resolution selector** (`480P`, `720P`, `1080P`, `4K` per model) in `ShootingDirectorPanel.tsx` and displayed the active resolution on the Generate button so drafts can be generated at `480P` even in a `720p`+ project.
  - Added explicit color-coded slot badges (`REF IMG`, `REF VID`, `REF AUD`, `1ST FRAME`, `LAST FRAME`) on the Shooting Media Manifest so users can verify whether timeline images are sent as reference images vs first/last frames.
  - Tightened `providers/prompt-enhancer.ts` lengths (`Tight` 1–2 sentences, `Cinematic` 2–4 focused sentences) and added a `Tight / Cinematic / Vivid` style picker in `ShootingDirectorPanel.tsx`.

### 2.29.0 — 2026-12-24
- **Effortless Mac-to-Mac LAN Access (6-Digit PIN, One-Click Host Approval & `403 Forbidden` Fix)**: Upgraded `providers/desktop-sharing.ts`, `providers/desktop.ts`, and `MobileAccessModal.tsx` so connecting from another Mac's browser no longer hits `403 Forbidden` (now accepts dynamic private IPv4 and macOS Bonjour `scutil --get LocalHostName` `.local` hosts on port `48362`). Added **One-Click Request Access** (`POST /pair-request` → floating **Allow / Deny** toast on Host Mac via `POST /api/desktop/sharing/approve` → auto-login with zero typing), a human-friendly **6-digit PIN** (`123 456`) with brute-force rate limiting, and **7-day persistent LAN sessions**.

### 2.28.0 — 2026-12-24
- **Project → Studio → Scenes → Edit / Shooting Hierarchy & Master Cut Assembly**: Linked Studio Board Scenes directly to per-scene timelines (`openSceneSequence`, `renameSceneWithSequence`, `createSceneAndSequence` in `namedSequences.ts`). Added **`Shoot Scene`** and **`Edit Scene`** buttons + clip/duration badges on every Scene card in Studio → Scenes, upgraded the Video Editor top-bar switcher into a clear **`Master / Scene / Edit`** switcher with **`+ New Scene`**, and added non-destructive **`Assemble Master Cut`** modal to stitch selected scenes in story order with violet scene boundary markers.

### 2.27.0 — 2026-12-24
- **Cinema Presets, Prompt Enhancer & Final Prompt in Editing Mode (`Fill Gap / AI Gen`)**: Added the visual `CinemaPresetPicker` (lens, framing, camera movement, aperture, lighting), multi-engine `Enhance` button (`DeepSeek`, `Gemini Flash`, `Local LLM` with Refusal Guard & `@Image/@Video` tag preservation), and collapsible editable `Final Prompt` preview directly inside `TimelineGeneratePanel.tsx`, and wired `ExtendClipPanel.tsx` `AI Bridge Prompt` to `/api/prompt-enhancer/enhance`.

### 2.26.0 — 2026-12-24
- **Metal GPU Real-Time Speed (`0.1×–8×`) & Auto-Ripple Speed**: Removed unnecessary FFmpeg fallback guards in `macMonitor.ts`, `directPlayback.ts`, and `monitor.rs` so multi-clip timelines (`layer.match`), extended video speed (`0.1×–8×`), and audio speed run natively on macOS Metal GPU (`scaleTimeRange`) with zero FFmpeg proxy re-renders. Added live 60fps visual clip stretch while dragging the Speed slider, quick speed presets (`0.5×–2×`), and an optional **Ripple downstream on speed** toggle (`applyClipSpeedWithRipple`) to keep overlays, audio, titles, and adjustments in sync.
- **Context-Aware `Extend Clip →` (Native & Bridge Continuity)**: Added `src/models/clipExtend.ts` and `ExtendClipPanel.tsx` in the Video Editor Inspector to seamlessly extend any timeline clip by pulling its original `prompt`, `modelId`, `providerTaskId`, and next-clip context. Supports **Native Extend** (`grok-imagine/video-extend`, `veo/extend`, `google/gemini-omni-flash-1-2-extend`) and **Continue / Bridge** (auto-capturing the tail frame as `first_frame_url` and optional next-clip head frame as `last_frame_url` for Seedance 2.6, Kling 4.5, Wan 3.0, HappyWan, PixVerse V7), **AI Bridge Prompt** synthesis via `/api/prompt-enhance`, and one-click **Auto-Ripple** insertion after the source clip.

### 2.25.0 — 2026-12-24
- **Unified Portable Project Transfer (`.kaiproject.zip`) & Smart Import**: Replaced the legacy raw project backup ZIP with a self-contained, auto-consolidated, SHA-256 verified portable package (`GET /api/projects/:id/export`) that automatically bundles linked Shared Library / cross-project media and sanitizes stale `generating` entries so projects transfer cleanly across computers. Added `POST /api/project-archives/inspect` and smart `POST /api/project-archives/import` supporting both `Import as New Project` and atomic `Update Existing Project` (matched by `originProjectId` or name), plus `.cube` LUT file support and legacy backup compatibility.
- **Clearer Projects & Video Editor Separation**: Consolidated all Project Transfer (`Export Package`, top-bar `Import Project…`) and Cold Storage (`Local Archives · Cold Storage`, collapsible) actions in `Projects`, while separating `Save project` and renaming the Video Editor export menu to `Export Video` strictly for rendered movies (`MP4`, `ProRes LT`, and `Delivery ZIP`).

### 2.24.1 — 2026-12-24
- **Fix Smooth Playback in Shooting Mode Director Monitor**: Replaced per-frame `currentTime` seeking during Shooting Mode playback with continuous hardware-decoded `video.play()` + `preload="auto"` and drift-only resync (>0.28s), eliminating stutter and frame skipping while preserving frame-accurate scrubbing when paused.

### 2.24.0 — 2026-12-24
- **Director's Shooting Room Upgrade** (`src/models/sceneBin.ts`, `SequenceEditor.tsx`, `scripts/check-scene-bin.ts`):
  - **Categorized Scene Bin**: Filter and import scene-specific assets by **`All · Cast · Location · Props · Ref V/A`** (with 1-click **Isolate Scene** to separate the current scene's bin from the full Project Library).
  - **In-Place `Capture Frame → Bin`**: Capture a full-resolution PNG frame directly from either the **Timeline Program Monitor** or any **Source Video Reference** straight into the Scene Bin + Project Library without leaving Shooting Mode.
  - **Director's Monitor Canvas (`Program + Refs` / `Split Compare` / `Refs Board`)**: View the **current V1 Timeline shot at playhead** live alongside the **Active Continuity Reference Strip** (or side-by-side Split Compare) so directors always see shot continuity while directing.

### 2.23.0 — 2026-12-24
- **Shooting Mode Phase C2 Complete (`Editing / Hybrid / Animatic` Preview Switcher + Guide Audio Mute)** (`SequenceEditor.tsx`):
  - Added a live **`Editing | Hybrid | Animatic`** preview mode switcher and **`Guide 🔊 / 🔇`** bus mute toggle whenever Shooting tracks exist.
  - In **Hybrid** mode, Shooting Board/Guide media previews directly inside V1 gaps with an explicit `(excluded from export)` badge; in **Animatic** mode, full Shooting Board/Guides play across the timeline while Final Export remains strictly isolated from guides.

### 2.22.0 — 2026-12-24
- **Pro-NLE Group 3: Agentic Timeline Co-Pilot** (`src/models/timelineAgent.ts`, `providers/timeline-agent.ts`, `src/components/TimelineAgentPanel.tsx`, `SequenceEditor.tsx`):
  - Added **`Co-Pilot`** button in the timeline toolbar opening an interactive Thai/English AI Timeline Co-Pilot with **mandatory Preview Plan / Diff** and **1-Undo atomic apply** (never mutates silently and never triggers paid generations automatically).
  - Supports **Instant 0-credit local parsing** for common editorial commands (e.g. Zoom Blur on all cuts, Kodak 2383 LUT across timeline, +5s ripple gap, titles, ripple close all gaps, read-only 4K/2K low-res clip audit) AND **Multi-Engine LLM planning** (`/api/timeline-agent/plan`) reusing **Kie · DeepSeek**, **Kie · Gemini Flash**, or **Local Ollama / Gemma** with strict JSON action sanitization (`scripts/check-timeline-agent.ts`).

### 2.21.0 — 2026-12-24
- **Pro-NLE Group 2: Adjustment Layers, `.cube` 3D LUT Import & Real-Time GPU Transitions** (`src/models/cubeLut.ts`, `colorPresets.ts`, `compositor.m`, `monitor.rs`, `production-export.ts`, `SequenceEditor.tsx`):
  - **Real-Time Metal GPU & FFmpeg Transitions**: Added **Dip to White (`fadewhite`)**, **Slide / Whip Left (`slideleft`)**, **Slide / Whip Right (`slideright`)**, and **Zoom Blur (`zoomblur`)** across Live Metal GPU playback (`compositor.m`), Rust validator (`monitor.rs`), Web preview, and FFmpeg `xfade` export.
  - **`.cube` 3D/1D LUT Import & Built-in Film LUTs**: Parse standard Adobe/DaVinci `.cube` files (`parseCubeLut`) + 4 built-in Film LUTs (*Kodak 2383 Print*, *Teal & Orange*, *Fuji Eterna Soft*, *Bleach Bypass*) directly inside both Clip Color Inspector and Adjustment Layer Inspector.
  - **Adjustment Layers (`+ Adj`)**: Dedicated `ADJ` timeline lane that grades/applies LUTs across all clips underneath in real time (Metal GPU, Web Preview, and FFmpeg Export), with Intensity slider, Lock, Duplicate, and full Ripple Insert/Close Gap support (`scripts/check-lut-and-adj.ts`).

### 2.20.0 — 2026-12-24
- **Pro-NLE Long-Take Editing Feel (Group 1)** (`src/models/editorShortcuts.ts`, `src/models/sequence.ts`, `SequenceEditor.tsx`):
  - **`J / K / L` Shuttle Playback** (1×/2×/4× forward & reverse with live shuttle badge `◀◀2× / ▶▶4×`) + **`Shift + ←/→`** (±10 frame jump), with full Thai keyboard layout fallback.
  - **`Q / W` Ripple Trim Head / Tail** (`rippleTrimClipAtPlayhead`): trims the V1 clip under the playhead and ripples all unlocked downstream tracks left in 1 atomic Undo while keeping 🔒 Locked tracks (e.g. continuous BGM / room tone) untouched.
  - **`I / O` In & Out Loop Range (`Option+X` to clear)**: highlights the marked splice inspection range on the Time Ruler and loops playback continuously across `[In, Out]` with a toggleable `I–O` pill in the toolbar.
  - **Cursor-Anchored Pinch / `Option + Scroll` Timeline Zoom** & **`Shift + Scroll` Horizontal Pan**: zooms directly under the mouse cursor without jumping away from the cut point.

### 2.19.0 — 2026-12-24
- **Pro-NLE Ripple Insert Gap, Ripple Close Gap & Track-Lock Aware Select Forward** (`src/models/sequence.ts`, `SequenceEditor.tsx`, `scripts/check-ripple-gap.ts`):
  - Added **`+ Gap`** (`Insert Gap at Playhead`) popover in the timeline toolbar with 1-click whole-second presets (`+3s / +5s / +8s / +10s` or custom seconds), **Split clips at playhead** toggle, and **`+Ns & AI Fill`** action. Atomically splits crossing unlocked clips and shifts all unlocked V1 clips, Overlays, Titles, Audio (A1–A16), Markers, and Shooting Reference Tracks right together in 1 Undo with zero sync drift — while **🔒 Locked tracks (e.g. BGM) stay untouched**.
  - Added **`Close Gap (Ripple)`** on both the Gap Canvas and timeline gap pills to pull all unlocked downstream tracks back together in 1 Undo without breaking sync.
  - Updated **`Select →` (`selectClipsFromTime`)** to automatically skip 🔒 Locked tracks and clips.

### 2.18.1 — 2026-12-24
- **Whole-Second Gap Snapping & Rhythm-Preserving Fill-Gap (Editing + Shooting)**:
  - Dragging a V1 clip to open or resize a gap now snaps gap length to **whole seconds** (`1s, 2s, 3s, 5s…`) by default so AI video clips drop in at `1.0×` speed with zero awkward retiming; hold **`Option (Alt)`** while dragging for sub-second frame-accurate gap sizing.
  - Wired `applyFitToGap` directly into `SequenceEditor` Fill-Gap insertion so filled gaps preserve downstream clip rhythm automatically.
  - Added a **`1s Snap` / `Fine 0.1s` (Option)** precision toggle to Shooting Mode's Span control (`ShootingDirectorPanel.tsx`) and `snapGapDurationForGeneration` in `shootingPhaseC.ts`.

### 2.18.0 — 2026-12-24
- **Multi-Engine Prompt Enhancer with Refusal Guard** (`providers/prompt-enhancer.ts`, `SettingsModal.tsx`, `ShootingDirectorPanel.tsx`):
  - Added opt-in **Enhance Prompt** in Shooting Mode with 3 switchable engines: **Kie · DeepSeek** (`deepseek-v4-1-flash` via `/openai/v1/responses`), **Kie · Gemini Flash** (`gemini-3-8-flash` via `/gemini-3-8-flash-openai/v1/chat/completions`, both reusing existing `KIE_API_KEY`), and **Local (Ollama / LM Studio)** (default `gemma3`, configurable URL/model, offline & uncensored).
  - Added **Refusal Guard**: if a cloud LLM refuses a mature/action/horror prompt or returns a policy block, the original compiled prompt is never overwritten, a warning is shown, and a 1-click **Retry with Local (Gemma / Ollama)** shortcut is offered.
  - Added **Manual Compiled Prompt Override + Reset** per take (`S09`) while preserving required reference tags (`@Image1/@Video1/@Audio1`) and model character limits.
- **Shooting Mode Phase C1 & C2 Core** (`src/models/shootingPhaseC.ts`, `scripts/check-prompt-and-phase-c.ts`):
  - **C1 (`S13`) Rhythm-Preserving Fit to Gap**: `planFitToGapDuration` and `applyFitToGap` (`fit` with exact `speed = D × fps / N`, `trim` with tail warning, and `adjust-gap` with locked-clip protection) guaranteeing zero downstream drift.
  - **C2 (`S14`) Animatic & Hybrid Playback + Export Isolation**: `resolveHybridPlaybackFrame`, `resolveHybridGuideAudioBus` (separate mutable guide bus), and `stripShootingGuidesForExport` so Shooting guides never leak into Final Export.
- **Handoff Documentation**: Added `docs/HANDOFF_2_18_0.md` summarizing completed work from `2.14.0`–`2.18.0` and remaining real-world QA / Windows / Phase D items.

### 2.17.1 — 2026-12-24
- **Fix Timeline Video Thumbnail Flicker on Playhead Scrub**: Kept video track filmstrip tiles anchored to their own tile timestamps instead of re-fetching and remounting the tile under the playhead (`SequenceEditor.tsx`), and retained the previous loaded image underneath during transitions in `TimelineFrameImage.tsx` so thumbnails stay completely steady while scrubbing.

### 2.17.0 — 2026-12-24
- **Visual Cinema Camera, Lens & Lighting Presets for Shooting Mode** (`src/models/cinemaPresets.ts`, `src/components/CinemaPresetPicker.tsx`):
  - Added an interactive **Cinema Camera & Lens** bar and spacious visual preset picker modal inside `ShootingDirectorPanel` with custom SVG optical illustrations across 5 categories: **Lens & Optics** (14/24/35/50/85/135mm, 40mm Anamorphic, 100mm Macro FOV cones), **Shot Framing** (ECU/CU/MCU/MS/WS/EWS), **Camera Move** (Static, Dolly In/Out, Orbit, Lateral Track, Handheld, Crane Up, Low Angle), **Aperture / DOF** (f/1.4–f/11 iris diagrams), and **Lighting & Film Look** (Golden Hour, Rembrandt, Neon, Soft Overcast, Backlit Haze, 35mm Kodak Film), plus 1-click **Quick Cinema Looks** bundles.
  - Upgraded `compileShootingPlan` to translate technical settings into natural cinematography prose (`Cinematography:` and `Look & Lighting:`) while preserving custom `key: value` settings, `LENS_CHANGE` warnings, and 100% deterministic zero-LLM compilation.
  - Supports both **Apply to Current Take** (instant override) and **Add to Timeline Track** (persists as a `settings` region on the `Camera` track).

### 2.16.1 — 2026-12-24
- **Cleaner Top Bar**: Removed the in-app **QR** buttons from the top bars; Mobile / LAN QR Code access remains available directly from the macOS Menu Bar (**Show Mobile QR Code & URL**).

### 2.16.0 — 2026-12-24
- **23 Verified Kie API Endpoints** (`src/models/dec24.ts`, `scripts/check-dec24.ts`), preserving all existing user model preferences:
  - **ByteDance Seed Audio 1.5 Suite**: `bytedance/seed-audio-1-5-audio-separation`, `bytedance/seed-audio-1-5-text-to-audio`, `bytedance/seed-audio-1-5-video-dubbing` (1.8 cr/s), and `bytedance/seed-audio-1-5-video-to-audio` (2.7 cr/s).
  - **ByteDance Seedance**: `bytedance/seedance-2-6` (720p/1080p/4K), `bytedance/seedance-2-6-flash` (720p/1080p), `bytedance/seedance-2-fast` (480p/720p) with exact with-video vs no-video billing, and `bytedance/v1-pro-fast-image-to-video` (720p/1080p, 5s/10s).
  - **ElevenLabs TTS / Dialogue**: `elevenlabs/text-to-dialogue-v3` (14 cr/1k chars, multi-turn `dialogue` JSON or prompt), `elevenlabs/text-to-speech-multilingual-v2` (12 cr/1k chars, 1,000-char minimum rounded up), `elevenlabs/text-to-speech-v4` (11.2 cr/1k chars), and `elevenlabs/text-to-speech-v4-turbo` (5.6 cr/1k chars).
  - **Kling 4.5 & AI Avatar**: `kling-4.5-preview/draft-to-video` (44.2 cr/s 1080p, strict `draft_task_id`-only payload), `kling/ai-avatar-pro` (20.2 cr/s 1080p), and `kling/ai-avatar-standard` (10.1 cr/s 720p, up to 300s).
  - **Muse Video 2.0**: `muse/video-2-0` (6 cr/s at 720p, 4–30s, `@Image1/@Video1/@Audio1` references).
  - **Nano Banana 3 Segment & OmniHuman 1.5 Tools**: `nano-banana-3-segment` (4/6/9/18 cr per object at 1K/2K/4K/8K, `objects` array + optional `marked_image_url`), `omnihuman-1-5/human-identification`, and `omnihuman-1-5/subject-detection` (unlisted catalog pricing kept as unknown/`null`).
  - **Seedream 5 Flash & 5 Pro Layers**: `seedream/5-flash-text-to-image` (3.24 cr), `seedream/5-flash-image-to-image` (3.24 cr), `seedream/5-flash-layer-decomposition` (3.24 cr/layer), and `seedream/5-pro-layer-decomposition` (7 cr/layer at 1K/1.5K, 14 cr/layer at 2K).
  - Fixed `isKling45` in `src/models/dec17.ts` so `kling-4.5-preview/draft-to-video` is routed cleanly without being intercepted by T2V/I2V rules.
  - Added mocked submit/poll, input validation, and pricing regression coverage in `npm run check:dec24` (zero paid generations).

### 2.15.2 — 2026-12-24
- **Menu Bar QR Code Integration**: Updated the macOS Menu Bar item to **Show Mobile QR Code & URL** so enabling Local Network Access or clicking it immediately pops open the scannable QR Code modal and copies the direct auto-pair link; also added the **QR** button to the global top bar across all views.

### 2.15.1 — 2026-12-24
- **Mobile / LAN QR Code Auto-Pairing & 403 Fix**: Added a **QR** button in the desktop top bar (`MobileAccessModal`) to toggle Local Network Access and display an ISO QR code (`http://<lan-ip>:48362/pair/<code>`) for 1-scan instant login on iPhone, iPad, or other LAN devices without typing the code. Fixed false 403 Forbidden errors by binding all private IPv4 interfaces (Wi-Fi/Ethernet/Tailscale), using `SameSite=Lax` for QR redirects, and redirecting unauthenticated browser pages cleanly to the pairing screen.

### 2.15.0 — 2026-12-24
- **Shooting Mode Phase B (B1–B4)**:
  - **B1 Provider Capability Matrix** (`src/models/shootingModels.ts`): Explicit capability limits and golden payload slot verification for HappyWan Video Prime, Wan 3.0 Video, Nano Banana 2.1, Seedance 2.5, PixVerse V7 Fusion, and Kling 4.5 Preview I2V (zero silent truncation or reordering).
  - **B2 Deterministic Plan Compiler** (`src/models/shootingCompiler.ts`): Compiles `ResolvedContext` into `GenerationPlan` (`ready / review / blocked`) with deduplicated Media Manifest (`Image1 / Video1 / Audio1` or `@Image1`), Preview-only exclusion, mid-range change warnings (`SUBJECT_CHANGE`, `LOCATION_CHANGE`, `LENS_CHANGE`), deterministic prompt assembly, and credit estimation.
  - **B3 TakeSnapshot & Recovery** (`src/models/shootingTakes.ts`): Immutable URL-free `TakeSnapshot` separated from mutable job lifecycle (`prepared → submitting → pending → ready → inserted / failed / unknown`), reload recovery by `requestId`, duplicate-insert guard, and 1-click Retake diffs.
  - **B4 Shooting Director Panel** (`src/components/ShootingDirectorPanel.tsx`): Author `text / settings / state` regions at the playhead, preview compiled prompts and media manifests with per-take exclusion, submit takes, retake with new direction only, and insert ready takes directly onto the timeline.

### 2.14.1 — 2026-12-24
- **2K (`1440p`) & 4K (`2160p`) Sequence & Export**: Added `1440p (2K)` and `2160p (4K)` resolutions across Sequence settings, validation, and FFmpeg Export (`16:9`, `9:16`, `1:1`).
- **Per-Clip AI Upscale, Split-Screen Wipe Compare, Approve & Rollback**: Upscale selected video/image clips via Topaz (`video/upscale` / `topaz/image-upscale`), compare Original vs Upscaled directly on the Preview Canvas with a draggable split-screen wipe divider, approve & replace non-destructively (preserving trims, fades, keyframes, color, audio, and transitions), display distinct `4K ✨` / `2K ✨` / `Review` badges on the timeline, and roll back or re-apply cached upscales anytime.
- **Smart Low-Resolution Export Warning**: Before exporting, warns when timeline clips are lower resolution than the target export resolution, letting you select & upscale them first or export keeping the originals.

### 2.14.0 — 2026-12-24
- **P4 Zero-Render Metal GPU Compositor**: Multi-layer playback (up to 8 video lanes + alpha PNG/still images, timeline gaps, portrait/rotated `preferredTransform` video, piecewise-linear keyframes, camera motion, full color grading `temperature/tint/hue/sharpen/vignette/grain`, and native AppKit/CoreGraphics Thai Titles matching Export) plays live on Metal GPU with zero FFmpeg renders (`jobCount: 0`). Keeps `AVPlayerLayer` alive for flash-free cuts/trims/moves and adds instant `<16 ms` in-place `style` updates.
- **P5 Adaptive Preview & Prefetch**: Added `Auto / Full / Half / Quarter` preview quality controls in Preview Settings (export unaffected), hysteresis-based `AdaptiveQualityController` driven by real Metal GPU frame times (`mk_gpu_frame_ms`), dynamic scrub/play forward prefetch buffer, and 128 MiB GPU image/title cache cap.
- **P6 Rational FPS & SMPTE Timecode**: Expanded timeline framerates to `23.976` (`24000/1001`), `24`, `25`, `29.97` (`30000/1001`), `30`, `50`, `59.94` (`60000/1001`), and `60` across schema, UI, `CMTime`, 44.1/48 kHz sample clocks, and FFmpeg export, with Drop-Frame (`;`) timecode toggle for `29.97` / `59.94` and backward-compatible legacy 24/25/30 migration.
- **P7 Long-Form & 16 Audio Tracks**: Expanded audio track capacity from 8 to 16 tracks (`A1–A16`) and sequence validation up to 4 hours, verified across 5/30/120-minute timelines, offline fallback, crash/autosave round-trips, and 23.976 MP4/ProRes LT exports.

### 2.13.4 — Timeline editing

Hold Option before dragging a clip to copy it within the same media type. Dropping into occupied V1 inserts at the cut and ripples following material. Select an audio clip and drag the mint handles at the top corners to fade. Zoom in for narrow clips. Double-click a handle to reset it, or enter seconds in Details. Fades are limited to five seconds or the clip length, whichever is shorter.

### 2.13.3 — macOS server controls

Use the menu bar icon to open Studio or a browser, stop or restart the server, or quit everything. Keep Server Running After Quit hides Studio on close or Cmd-Q. Start Server at Login runs the app with `--server-only` at the next login. Both settings default to off.

Local Network Access is opt-in for each server run. Copy Network URL & Show Code displays a separate access code. Use only on trusted private networks. HTTP is unencrypted and paired editors get full workspace access. Avoid simultaneous edits to the same project. The count shows browser sessions active within two minutes, not unique devices. Stopping the server disconnects browsers and cancels renders.

### 2.13.2 — 2026-12-22
- Edit standalone audio on the Mac live mixer without rebuilding the video preview. Cuts and shorter trims can reference previously prepared PCM. Playback can continue after the last video frame or on an audio-only timeline.
- Keep the audio clip under the pointer when dragging between tracks. Remove timeline text selection and the filled marquee.
- Apply master loudness normalization during export when previewing on the live mixer. Rendered fallback audio retains normalization.

### 2.13.1 — 2026-12-22
- Reuse one-second preview ranges for titles, layers and transitions. Process the playhead range first and reuse the continuous audio mix when editing titles. Playback starts after the preview file is assembled.
- On macOS, share repeated audio stems, rebuild truncated PCM files and switch to rendered audio with a warning when the live mixer exceeds its cache budget.
- Keep the video player's own soundtrack muted while the live mixer is active. Fix the frame rate of cuts and gaps feeding a crossfade.

### 2.13.0 — 2026-12-22
- Reopen unchanged timelines using a persistent preview cache. Reuse the base edit and composited picture separately when only audio changes.
- On macOS, adjust clip volume, stereo pan, mute and solo during AVFoundation playback, including timelines with titles, EQ and auto-ducking. The 48 kHz mixer reuses prepared audio. Loudness normalization still uses rendered audio.
- Keep playback running through fullscreen transitions, show source frame rates and suggest a timeline rate for mixed footage. Preview and export sample frames by timestamp at 24, 25 or 30 fps.
- Clear timeline selection with Escape or a click on empty space. Cmd/Ctrl-click can deselect the last item. Shift ranges stay on the same track.
- Fix video encoding when titles and overlays are combined. Separate music ducking from final audio mixing and stop stalled audio jobs.
- Include [P2 measurements](docs/benchmarks/P2_NATIVE_MIX_2026_12_22.json) and the [P3–P7 roadmap](docs/EDITOR_P0_P7_HANDOFF.md). Restart the local service and reload the editor together for preview protocol 12.

### 2.12.3 — 2026-12-18
- Shared Library: access reusable assets across projects, retain project-specific attachments and preserve asset references when other projects change or remove them. Add reference sheets and named Studio sequences.
- Include the macOS iPhone LAN launcher for trusted private networks.
- Seed3D: record preparation, upload, submission, provider Task ID and explicit errors in Activity. Upload from archived inputs (including shared assets), preserve the previous recipe, and recover interrupted attempts without submitting twice.
- The backend persists provider completion and saves the original ZIP independently of the browser, retries failed local saves and restores project history on restart. Archive download remains available when preview is unsupported.
- Interactive local GLB preview (orbit, zoom, pan, reset) and direct GLB/ZIP downloads; other formats remain downloadable as ZIP. No rigging or VRM conversion. Local archive/preview limit: 250 MB.
- Mocked queue, restart, archive extraction, upload-to-result and WebGL preview regressions; no paid generation.

### 2.12.2 — 2026-12-18

- Phone browser workspace: safe-area header and bottom navigation, all workspaces under More, full-height Create/Results tabs for image, video, 3D and audio, accessible model chooser and activity. Desktop split panes remain unchanged.
- Larger touch controls and readable inputs on phones. Local identifiers also work over plain HTTP on the LAN without the secure-origin-only randomUUID API.

### 2.12.1 — 2026-12-18

- Split Remix from Regenerate throughout generation results, Home, Library and Inspector. Remix attaches the selected result to a compatible image-to-image model or captures the current video frame as a start/reference image, without reimporting assets. Regenerate restores the original recipe for review. No automatic submission.

### 2.11.2 — 2026-12-17

- Add a dedicated 3D workspace with Image to 3D and Mesh to Texture, separate model filtering, saved preferences and archive-result restoration.
- Display the actual frontend version in the sidebar and Settings, with the responding server version and mismatch warning.
- Keep both Seed3D endpoints and all other 2.11.0 integrations; 3D results remain downloadable archives rather than a rigged avatar or live viewer.

### 2.11.1 — 2026-12-17

- Merge all pending Video Editor and Studio Edit changes (local development revisions 2.10.2–2.10.10) with the verified Kie API integrations from 2.11.0; retain the full development history below.
- Add zoom-aware filmstrips, frame stepping and scene-cut suggestions, background previews and reusable clip proxies, isolated clip thumbnails, keyboard shortcuts, resizable panels, clip speed/volume and flip controls.
- Keep retimed timeline playback in sync with the renderer; verify backend preview protocol, media duration and effect settings before playback. Development backend now watches source changes.
- Preserve existing Kie endpoints, model preferences, history and project data. Extend the sequence and browser regression coverage.

### 2.11.0 — 2026-12-17

- Verified nine Kie endpoints against their published schemas and pricing; added Speech, Seed3D 3.0 (image-to-3D and mesh-to-texture), and Kling 4.5 Preview I2V/T2V.
- Updated HappyWan Prime 4K/HDR and PixVerse V7 reference validation and cost estimates while preserving existing model identities.
- Added 3D ZIP output and direct GLB mesh input, Speech script/scene controls, and mocked API regression coverage. Paid generation was not performed.
- API details and billing limitations: [Kie December 17 integration](docs/KIE_2026_12_17.md).

### 2.10.10 — 2026-12-16

- Prevent an outdated local backend from playing a normal-speed preview against a retimed timeline. Check renderer protocol before rendering; verify the exact speed/effects recipe, FFmpeg video duration and browser media duration before accepting playback. Ignore stale player events and keep rendered timeline playback at 1× (the file itself is retimed).
- Distinguish original-source playback from timeline playback, and return to timeline preview after clip effect edits. Keep mismatch/restart errors visible instead of silently playing outdated media.
- Run the development server in watch mode so backend source changes restart Node as well as Vite frontend updates. Existing dev server processes need a one-time manual restart. Add stale renderer contract and FFmpeg duration regressions.

### 2.10.9 — 2026-12-16

- Center the Speed slider at 1×. Slow (0.10×–1×) and Fast (1×–8×) each get half the drag distance, with a separate linear mapping in each half and a marked normal-speed midpoint. Retain the actual numeric playback rate and 0.01× precision, exact entry, and keyboard stepping. Volume remains linear.
- Verify the midpoint and every 0.01× speed across the whole range round-trips through the new slider position.

### 2.10.8 — 2026-12-16

- Replace clip speed presets with a continuous linear slider (0.10×–8×, 0.01 steps) and exact numeric entry. Show a live duration estimate while dragging; update timeline and background preview on release as one undoable edit.
- Replace the volume stepper with a continuous linear slider (0–200%, 1% steps) and numeric entry for video and audio clips. Normal-speed/volume reset buttons and locked-clip protection are retained. Stored speed and linear gain remain numeric parameters suitable for future automation; keyframe automation is not implemented yet.
- Expand renderer validation for the new speed range and test fractional speeds, extreme rates, exact timeline frame counts and rendered audio gain/mute.

### 2.10.7 — 2026-12-16

- Make Video Editor and Studio Edit panels resizable: drag the Library and Clip Inspector dividers horizontally, and the divider above Timeline vertically to transfer height between the preview area and timeline tracks. Preview media fills available space without fixed viewport-height caps.
- Keep useful minimum panel sizes, responsive stacking on narrow displays, independently scrollable Library/Inspector and synchronized timeline tracks. Persist panel preferences locally; double-click a divider or use Reset layout to restore defaults. Arrow keys, Home and End also resize focused dividers.
- Panel resizing is independent of sequence history and preview render identity. Add layout sizing and persistence validation and editor interaction regression checks.

### 2.10.6 — 2026-12-16

- Add per-clip Speed (0.25× to 4×), horizontal/vertical flip and reset in Clip Inspector. Keep edits non-destructive, saved with the project and undoable; show speed/orientation in the timeline. Both flips together rotate 180 degrees.
- Make clip duration, frame ruler/scrub mapping, trimming, splitting, scene markers, ripple edits and cached preview frames account for clip speed. Align video clip durations to project FPS; apply flips and retiming in FFmpeg previews and exports, using pitch-preserving audio tempo filters for embedded audio. Separate audio tracks remain unchanged.
- Add regression coverage for speed-aware timeline mapping, exact output frame counts, asymmetric image flips, source trim, audio duration and cache invalidation. Slow motion uses repeated/sampled source frames, not optical-flow interpolation.

### 2.10.5 — 2026-12-16

- Enable Video Editor and Studio Edit keyboard shortcuts across the active workspace, including focused toolbar controls, preview and sliders. Keep text editing, select menus, trim/splitter arrow keys and modal dialogs independent; disable shortcuts when navigating to another workspace.
- Space toggles timeline playback, Cmd/Ctrl+Z undoes, Cmd/Ctrl+Shift+Z or Ctrl+Y redoes, S or Cmd/Ctrl+B splits, Cmd/Ctrl+X/C/V cuts/copies/pastes, Delete/Backspace removes, and arrow keys step one frame. Prevent held keys from repeating destructive operations.
- Add a compact shortcut reference and tooltip labels, with Mac/Windows bindings and non-Latin keyboard fallback.

### 2.10.4 — 2026-12-16

- Prevent timeline thumbnails from crossing clip boundaries. Extract frames from the individual rendered clip proxy, including fit and match transforms; fall back to that clip's original source, never the mixed timeline.
- Normalize concatenated video timestamps independently of AAC audio encoder priming, preventing a half-frame shift at hard cuts in the preview and export.
- Add a real FFmpeg regression at a fractional 24-fps cut (241 frames per clip), verifying the first frame of the next clip and isolated proxy frame requests.

### 2.10.3 — 2026-12-16

- Prepare timeline playback in the background by default after edits settle; show readiness/progress, queue Play during rendering, and offer a visible ON/OFF switch. Reject stale previews, cancel superseded renders, and prioritize final exports.
- Reuse low-resolution clip proxies based on source file identity, trim, volume, matching scale and preview parameters. Cache completed timeline previews across saves, lock changes and undo without mutating the project. Bound the proxy cache and completed-preview cache; limit preview encoding threads.
- Fix repeated timeline posters on older running servers by using a dedicated timestamped frame route, with a sequential browser-decoder fallback. When mixed playback is ready, use frames from the actual rendered preview at timeline time; when paused, refresh the thumbnail under the playhead to its current frame.
- Real FFmpeg regression covers clip-cache hits, save/undo reuse, source invalidation, export priority, frame extraction from the mixed preview and timestamped source frames. Browser integration tests added; headless Chrome startup is blocked in the development environment. No paid API calls.

### 2.10.2 — 2026-12-16

- Replace repeated video posters in Video Editor / Studio Edit with timestamped source filmstrips. Sample density follows zoom, trimmed source time, and the visible viewport. Cache local FFmpeg frames independently of Library posters.
- Add logarithmic zoom and a dedicated 1-frame zoom, frame-based ruler ticks at deep zoom, click-to-seek frame thumbnails, and left/right frame stepping. Preserve existing trim, split, undo and clip locking.
- Add local FFmpeg scene-cut analysis with suggested cut markers, previous/next cut navigation and click-to-seek. Markers follow trimmed/spliced clips and do not automatically modify the timeline. Hard-cut detection is heuristic.
- Add timeline frame mapping, adjacent-frame extraction, scene detection, cache and editor interaction regressions. No paid API calls.

### 2.10.1 — 2026-12-16

- Archive submitted generation recipes before creating a paid task, including prompt, model, workflow, provider, parameter values and original media in their respective input slots. Save temporary/local-upload and remote references in project storage, deduplicated by content; retain existing project-library links.
- Add Remix / Regenerate to Home, Project Library and the result inspector. Restore the previous result in the composer alongside the original inputs; do not submit a new task until Generate is clicked. Rehydrate the last submitted recipe on workspace reload. Older history is recoverable only to the extent its inputs were retained.
- Sort Home and Project Library by creation date (newest by default), oldest first, model or media type, with newest first inside groups. Show creation dates and keep Activity in newest-first order.
- Add recipe/slot restoration, deduplication, date sorting and reference archive route regression checks.

### 2.10.0 — 2026-12-16

- Rework Image, Video and Audio creation into a compact side-by-side layout for laptop screens, with a narrower navigation rail, independent input scrolling, inline advanced settings and a dedicated output preview. Keep Generate and cost estimates visible below the Image/Video input scroll area; add a resizable input panel, a hide-inputs action and visible result download controls.
- Preserve separate Image, Video, Audio and editor workspaces during navigation. Browser Back/Forward returns to the previous workspace rather than resetting its composer. New creation explicitly clears the relevant draft; Activity can reopen active workspaces or inspect other results without discarding the current draft.
- Retain prompt text and the active creation job ID in browser session storage, isolated by project and workspace. Keep unsaved media selections and editor canvas state while switching views; those are not guaranteed to survive a full reload. Background generation and status polling continue while other workspaces are open.
- Add navigation/draft isolation and composer split-layout regression coverage. Strengthen mocked Wan 3.0 / Prime wire-payload checks for exact multiline prompts and first-frame URLs together.
- TypeScript, production build, workspace-state and Kie API checks passed; no paid generation performed. Browser UI regression execution remains unverified because headless Chrome failed to start in the development environment.

### 2.9.2 — 2026-12-15

- Restore compact yellow, single-line catalog update lists in Model Manager and the catalog browser. Keep integration selection buttons and existing model availability switches.
- Integrate PixVerse V7 Text-to-Video, Image-to-Video and Fusion endpoints with 3–60 second duration, 480p/720p/1080p/2k quality, optional native audio, endpoint-specific aspect ratio handling, and current Kie rates of 7.2/14.2/28.4/53.4 credits per second.
- Route captured frames into the single I2V source slot and replace old frames when transferring a new one. Fusion accepts named image, video and audio references (30/5/5); validate media formats, known reference durations and limits, use streaming file uploads, and bill reference video time rounded up once. Add API contract, pricing and browser regression coverage. No paid live generation performed.

### 2.9.1 — 2026-12-15

- Replace small native checkboxes across the MediaKie interface with shared, larger ON/OFF toggle switches for boolean settings and clearly labeled Select/Selected buttons for multi-selection. Includes Model Manager, Settings, quick and advanced generation controls, Image and Layer Editors, Video Editor, Studio, Library and catalog integration selection.
- Preserve existing values, disabled states, keyboard accessibility and generation behavior. Add explicit UI control guidance for future development in AGENTS.md and update browser regression tests.

### 2.9.0 — 2026-12-15

- Add Settings → Model Manager with grouped installed models, individual workflow toggles, search, company/type/status filters and bulk enable/disable controls. All existing model mappings are enabled by default. Preferences persist per local server in `data/model-manager.json` and do not delete model definitions, projects, history, favorites or existing jobs.
- Apply model availability to creation model pickers, frame transfers, workflow defaults, Image Editor, Studio and Layer Editor AI actions. Block new estimates and submissions for disabled logical model IDs in the generation backend. Existing drafts retain their disabled model label until an enabled model is selected; existing queued/running jobs continue.
- Keep the live Kie catalog inside Model Manager → Catalog & updates, show the missing endpoint count on Settings, refresh discovery periodically while the app is open, and retain added/changed catalog entries until reviewed.
- Select missing or changed endpoints and prepare a copyable integration request for ChatGPT/Codex. No LLM API key, paid agent call or automatic code execution is added. Actual model integration still requires implementation, documentation review and tests.
- Add regression coverage for persisted preferences across restart, disabled submission rejection, browser picker filtering, re-enable, and integration request generation.

### 2.8.4 — 2026-12-15

- Move Kie catalog reporting from the model chooser into a dedicated Settings → Model Updates tab, with a clear pointer in the model chooser.
- Show searchable integrated, not-integrated, added/changed, unlisted and full live catalog views, endpoint counts, pricing descriptions, last check time, manual refresh and copyable filtered reports. Integrated endpoints remain visible even if the live catalog is unavailable.
- Add browser regression coverage for the Settings tab, catalog filters, search, refresh and provider settings navigation. Catalog discovery is read-only; discovered endpoints still require implementation and validation before use.

### 2.8.3 — 2026-12-15

- Add the missing named First frame input to Wan 3.0 and Prime. Captured video frames, Finder uploads and compatible Library transfers now populate `first_frame_url` in the composer rather than the generic source slot.
- Separate frame, reference and text workflows; exclude hidden media from estimates and generation, and require the appropriate media before submission. A new captured first-frame transfer clears stale inputs and the previously displayed result.
- Add regression tests for explicit and implicit captured-frame transfers, both Wan variants, visible first-frame previews and submitted settings. Provider generation remains mocked.

### 2.8.2 — 2026-12-15

- Fix Wan 3.0 / Prime video requests: retain lowercase resolution internally for pricing and legacy settings, but send the documented uppercase `480P`, `720P`, `1080P` enum to Kie. Preserve first-frame URL routing.
- Add audio control, adaptive aspect ratio by default, supported ratio choices, and duration and media compatibility validation. Reject incompatible frame/reference combinations before submission; check uploaded media URL shape and known frame dimensions.
- Improve classified Wan 3.0 submission errors without recording raw provider messages. Add mocked I2V wire-payload tests; no paid generation verified yet.

### 2.8.1 — 2026-12-14

- Fix Image Editor requests inheriting the model’s default square aspect ratio instead of the source image. Show the selected output ratio before submission and warn when the provider returns a different ratio.
- Restrict selection tools by model capability. Wan uses up to two exact rectangular bounding boxes; Seedream 5.5 / 5 Pro use normalized coordinate tags in the prompt and a single original image instead of a duplicated marked reference. Coordinate-based editing remains experimental through Kie and requires explicit acknowledgement.
- Remove unverified Qwen3 and Seedream Lite local-edit routes from Image Editor without removing them from ordinary image generation. Clear incompatible selections when switching models.
- Expose supported output size/resolution controls and add portrait/landscape aspect, coordinate and browser regression tests. No paid provider generation has been performed to verify visual edit accuracy.

### 2.8.0 — 2026-12-14

- Add the Image Editor workspace with Finder/Library import, brush, eraser, rectangle, lasso, undo/redo, zoom, mask export, result comparison and local selection compositing. Open it from the navigation, Library, or generated images.
- Add model-specific local edit adapters for Wan 2.7 / Pro bounding boxes, Qwen Image 2.1 and Nano Banana 3 masks, GPT Image 2.6 Flare/Sunburst masks and markup, Ideogram masks and character reference, and Grok multi-segment editing. Seedream and Qwen3 visual guidance are explicitly experimental.
- Register Qwen Image 2.1 and Wan edit variants; validate local edit payloads and preserve scalar mask URLs where required.
- Add ordered multi-reference inputs with incremental Finder and Library selection, drag and drop, removal, reordering, and model-specific reference limits.
- Isolate new creation drafts from previous parameters and Remix state; restore compatible settings only when explicitly remixing. Filter the quick model picker by workflow, with an explicit All models option.
- Normalize HappyWan / Prime output format and duration, omit the default MP4 override, and use 720P / 10 seconds as the new initial settings. Improve provider error reporting and isolate frame/reference inputs.
- Add regression coverage for image editor raster and wire payloads, multi-reference inputs, fresh drafts, model filtering, and HappyWan format recovery. Tests use mocked provider requests, not paid generations.
- Known limitations: image editor sessions are not persisted; feather/invert selection and Layer Editor integration are pending. Live provider output accuracy has not been verified by paid generation.

### 2.7.1 — 2026-12-12

- Video Editor autosaves to the project after 1.5 seconds without edits. The status distinguishes a saved project from a retained browser draft.
- Project Library defaults to newest first, with oldest and filename sort options, searchable filenames, and creation dates.

### 2.7.0 — 2026-12-12

- Timeline play/pause controls with Space, and clipboard insertion at the playhead.
- Resizable Project Library, selection highlighting, compact actions, Finder reveal, and source resolution, FPS, format, and duration. Output FPS is displayed separately.
- Auto Match Previous Clip defaults on with a per-clip override; matched scale is applied in rendered preview and export.
- Export adds High Quality H.264 MP4 and ProRes LT MOV. Completed exports show Reveal in Finder; downloading a copy is optional. Local rendering requires FFmpeg and ffprobe.

### 2.6.0 — 2026-12-12

- Dedicated Video Editor with Library source preview and drag-and-drop, clip inspector, and a full-width timeline with thumbnails and a draggable master playhead.
- Clip-edge trim, split, copy/cut/paste, removal without deleting Library originals, position locks, and undo/redo.
- Continuous mixed-audio proxy playback and timeline scrubbing across clip boundaries.
- Kie catalog and quick model selection updates, balance display, and HappyWan source/frame handoff fixes.

### 2.5.0 — 2026-12-11

- Added the project-backed Layer Editor with Nano Banana 3 decomposition, candidate previews for AI layer edits, undo/redo, and local alpha PNG export.
- Added or expanded HappyWan/Prime, Nano Banana 3 and Upscale, Nano Banana 2.1, MiniMax H3 Image, Qwen3 Pro, Grok segment tools, Seedance 2.5 Finish Draft, LongCat Avatar 1.6, OmniHuman 2.0, PixVerse V6 Max and Gemini Omni 1.2 Extend.
- Updated per-image, source-duration and output-duration estimates. Veo uses Lite for new requests while keeping legacy history and result retrieval.
- Verified provider contracts with mocks and Layer Editor rendering, persistence and PNG export in Chrome. Live Kie generation and billing remain unverified. [Model verification and pricing details](docs/mediakie-model-update-and-layer-editor.md)

### 2.4.0 — 2026-11-28

- Expanded the Kie model registry for LTX 2.5 Fast/Pro, Kling 4.0 Flash, Kling Image 4.0 and Long Image, MAGI-2, Seedance 2.5 Flash, Seedream 5.5, GPT Image 2.6 variants, Gemini Omni Flash 1.2, and Kie image/video upscaling.
- Updated duration, resolution, reference-input and HDR pricing estimates; added image-dimension-based upscaler estimates and reference-image charges.
- Added 17 November pricing regression cases and updated Kling request validation tests. Stabilized the generation persistence test.
- Online evaluation release: offline regression tests and production build pass. New provider endpoints, payloads and actual charges still require live account testing; some variable or unverified prices remain unknown. NSFW Moderation is intentionally excluded.

### 2.3.0 — 2026-11-03

- Added Production Studio with scenes, shots, reusable references, generation takes, explicit approvals and saved project drafts.
- Added sequence editing, trimming/splitting, voice/music placement, local FFmpeg MP4 export and delivery ZIPs with edit manifests.
- Expanded Library to imported and generated image/video/audio assets, roles, tags, rename, reuse, protected deletion and project backups.
- Added Library image selection and video-frame capture for first/last/reference inputs, plus collapsible controls for larger previews on small screens.
- Updated existing Kie model wire IDs, Veo market requests with legacy job recovery, input validation, fractional credit estimates and public-price fixtures.
- Added Kling 4.0 text, first/middle/last keyframe and image/video reference workflows, 3–30 second duration, 720p/1080p and current Kie pricing with source-video billing rules.
- Added offline API/pricing regressions and isolated production/library workflow checks. Named Kling 4.0 elements/voices remain unsupported; paid provider generation has not been tested.

### 2.2.0 — 2026-10-02

- Remembered the last model and workflow independently for each project and each Image, Video, and Audio workspace.
- Added starred favorite models, a Favorites-only filter, and favorite-first model sorting.

### 2.1.0 — 2026-10-01

- Added an Audio workspace for Gemini and ElevenLabs text-to-speech with voice lists, speaking direction and provider-ready inputs.
- Restored the live Kie credit balance in the persistent sidebar.
- Added an optional open-h3-ir Prompt Director for MiniMax H3 with original, enhanced and paid A/B generation modes, shot-plan preview, reference upload and comparison labels.

### 2.0.0 — 2026-09-22

- Added a shared provider adapter layer for Kie.ai and Higgsfield with normalized submission, polling, results, errors, health, cancellation and costs.
- Added a provider-independent model registry, capability schemas and schema-driven controls for image, video, reference, frame and editing workflows.
- Added provider routing policies for Auto, Manual, Lowest cost, Preferred and Fastest/preferred, with durable provider-neutral generation jobs and restart recovery.
- Redesigned the app around Home, Image, Video, Library, Projects and Settings with a bottom generation composer and on-demand model, parameter and activity panels.
- Separated new-creation pages from saved work: Image and Video now open in a clean Ready state, while prior generations stay in Library and Activity until explicitly inspected.
- Added searchable workflow-aware model browsing and direct Image → Animate, Use as reference, first-frame and last-frame paths.
- Added reliable local thumbnails and cached video posters, plus media, workflow, status and text filters.
- Added per-item deletion, multi-select, filtered select-all, bulk deletion and selected-media ZIP export with a metadata manifest.
- Added project rename, full backup export and confirmed project clearing while preserving media still referenced by remaining history.
- Added stalled-job recovery, status rechecks and local stop-tracking controls so abandoned tasks no longer block the workspace.
- Added secure multi-provider credential settings, provider connection state, priority, concurrency and spend-cap controls.
- Added a Reveal in Finder action for generated media saved in the local project library.
- Added provider, routing, cost, polling, media workflow, thumbnail and generation recovery checks.

### 1.4.0 — 2026-09-02

- Updated the Kie model catalog and credit estimates, including current image and video models.
- Added parallel generation workflow: submit another job while earlier Kie tasks are processing.
- Made Activity Log items selectable so completed or running jobs can be viewed in the main workspace.
- Refresh credits automatically while jobs are running and as soon as each job completes.

### 1.3.0 — 2026-08-03

- Added Light and Dark theme selection in Settings with saved preferences.
- Added PixVerse V6 and MiniMax H3 modes with live generation cost estimates.
- Kept model Parameters open by default.

### 1.2.0 — 2026-06-19

- Added collapsible, resizable model and activity panes with saved layout preferences.
- Added an experimental Clypra editor host behind the `VITE_USE_CLYPRA_EDITOR=true` feature flag while retaining the existing editor by default.
- Added typed asset, project, native media, and export adapter contracts for the Clypra integration boundary.
- Added an isolated vendor-style Clypra module area without introducing new runtime dependencies.
- Kept Clypra export intentionally stubbed until the native export pipeline is connected.
- Reduced the clip controls inspector width and spacing in both editor implementations.

### 1.1.0 — 2026-06-19

- Added a Provider browsing tab alongside the existing Use Case categories.
- Added model search across model names, providers, modes, categories, and IDs.
- Added grouped labels for multi-mode model families such as Google Omni, Seedance, Kling, Veo, and Nano Banana Pro.
- Added Gemini Omni Audio voice selection while keeping name, voice description, and example dialogue inputs.
- Added Kling 3.0 Turbo text-to-video and image-to-video modes.
- Added a simple video editing mode with drag-and-drop clips from Activity Log, timeline ordering, trimming, splitting, preview, and WebM export.
- Fixed provider metadata for Nanobanana 2 and normalized Bytedance provider naming.

### 1.0.0 — 2026-06-19

- Renamed the app to Kai Media Studio.
- Removed old setup and branding references.
- Saved the last selected model and model settings after reload.
- Added a setting to turn video autoplay on or off.
- Stopped videos from autoplaying by default.
- Refreshed credits after app reloads and completed generations.

### Kie API / pricing snapshot (2026-10-24)

Existing models use the current Kie wire IDs and Veo market API for new jobs. Persisted legacy Veo jobs retain their original polling route. Credit estimates preserve fractional credits and include verified source-duration/HD costs; unknown input dimensions, auto durations and unpublished rates remain unknown. Audio shows published unit rates; final charges are recorded only when Kie reports `creditsConsumed`.

`npm run check:kie-api` verifies request migration with mocks. `npm run check:credits` also checks 86 public-price fixtures dated 2026-10-24. No paid provider calls are needed. See [the catalog review and implementation notes](docs/KIE_CATALOG_REVIEW_2026-10-24.md).

### Preview on smaller screens

In the Image/Video workspace, **Hide controls** collapses the prompt, uploads and generation settings so the preview can use the available height. **Show controls** restores the same draft. **New creation** opens the controls again. Single results fit the preview area; multiple results keep their scrolling grid.

Layout regression check (use an isolated completed-video fixture): at 1280×720, hide controls and confirm the video grows within the viewport; restore controls and confirm prompt, duration and resolution are unchanged. Check Enter on the toggle, New creation reopening the controls, and no horizontal overflow at 640×720. Verified in Chrome with a local MP4 and no paid generation.

### Reusing images and video frames

- Each image input offers **Library / Video frame** alongside **Upload**. Choose a project image or open a project video, seek to a still (or use **Start of clip / End of clip**), and press **Use this frame** to fill that input.
- **Use video frame…** on a result or Library video starts at the current preview position. After capturing, choose **First frame**, **End frame** or **Reference image**, then a compatible destination model. **Send image to model…** does the same for Library images. Sending fills the input without starting generation.
- Reference inputs append images up to the model's limit; single-frame inputs replace their own image. Switching workflows within the same model keeps attached files. Cross-model transfers preserve the requested role rather than silently converting an end frame to a first frame.

The picker uses the current project's Library. Remote videos must allow browser frame extraction; otherwise import the downloaded clip into Library first. Captured stills remain in the current draft until used for generation.

`npm run check:media` covers role mapping, reference-only models, file limits and end-of-clip time boundaries. Chrome fixture checks cover independent first/end inputs, cross-model end-frame routing, captured plus Library reference arrays in JSON, current-playhead preservation, Escape, and 1280×720 / 640×720 layouts. No paid provider generation is included.

### Kling update — 2026-11-03

Kling 4.0 is available under Video: Text to Video, Keyframes (first/middle/last), and Reference (up to 10 images and 5 videos, 15 combined). Duration: 3–30 seconds; resolutions: 720p / 1080p. Mention supplied inputs as `@first_frame`, `@keyframe_1`, `@last_frame`, `@image_1` or `@video_1`. Keyframes require a first frame when any frames are supplied, with at most min(duration + 1, 10) total frames. Named elements/voice references are not exposed in this workspace yet. Reference video clips must each be 2–30 seconds; check source clips before submitting.

Verified against https://kie.ai/pricing and https://docs.kie.ai/market/kling/v4-keyframe-to-video and https://docs.kie.ai/market/kling/v4-reference-to-video:

| Kling 4.0 | 720p credits/second | 1080p credits/second |
| --- | ---: | ---: |
| Text, keyframes, references without video | 28.5 | 42.5 |
| References with video | 17 | 25.5 |

With video, billed seconds = max(total input video seconds, output seconds) + output seconds. Unknown source duration yields an unknown estimate. These are Kie credits, not Kling subscription credits. Existing Kling 2.6, 3.0, O3 text/image and Turbo rates match their current Kie model pages; their values remain unchanged. Offline request/pricing regressions run in `check:kie-api`; no paid generation was used for verification.
