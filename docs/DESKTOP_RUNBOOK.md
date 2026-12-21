# Kai Media Studio Desktop • local beta

The web entry points and project schema remain available. Phase B stays on hold until Mac acceptance passes. The director approved separate Windows acceptance on 21 December 2026. Use synthetic or copied data for desktop QA. Keep the original web installation, its browser profile and the complete web data folder. Neither Git nor a metadata backup contains the media.

## Mac build and smoke

Use Apple Silicon, Command Line Tools, recent stable Rust with Cargo, Node 24, npm and FFmpeg with ffprobe. Build on the target architecture. A fresh checkout needs `npm ci`.

```sh
npm run desktop:prepare
npm run desktop:test
npx --no-install tauri build --bundles app
APP="$PWD/src-tauri/target/release/bundle/macos/Kai Media Studio.app"
codesign --verify --deep --strict "$APP"
node scripts/desktop/verify-package.mjs
```

The package verifier checks an isolated copy with a restricted PATH, Unicode folder names and both accepted and rejected synthetic imports. Smoke mode uses a disposable database and loopback port. It checks the service and waits for the application UI. Release builds contain a local Node runtime, compiled API, frontend, ffmpeg, ffprobe and their copied dynamic libraries. The package has an ad hoc local signature. Developer ID, notarization, third-party license review and distribution are pending.

## Choosing playback

On desktop, Live starts enabled. On Mac, timelines with two or more clips use AVFoundation automatically when their recipe is supported. This keeps one playback clock across cuts; a two-clip seam test found about 0.5 s between presented WebView frames, while native output reported consecutive timestamps at the cut. The [native timing check](benchmarks/A5_SEAM.md) now records distinct PTS and embedded source labels. The AVFoundation β switch can override the automatic choice for the current editor session. Straight cuts reuse the source composition for eligible head trims. Layered content uses a Metal-backed Core Image preview at up to 1280 × 720 landscape or 720 × 1280 portrait with AVFoundation audio mixing. This path includes speed, gaps, transforms, opacity, basic color, blur, fades, crossfade, wipe left and fade through black. It takes local files and up to 300 segments with at most eight concurrent layers in the Live plan.

Check the editor's fallback message. For example, temperature correction routes to Live in the WebView. Audio boost above unity and titles use the existing FFmpeg preview. Turn Live off to compare an edit with the rendered preview. Hardware MP4 export is an independent opt-in and can fall back to software. Verify picture and sound against the exported file before delivery.

## Projects and linked media

Search covers workspace projects and local ZIP archives. List and Grid share the same sort order. The app remembers the view. Use the three dots on a project for Rename, Export backup or Clear generations.

Shared Library attachments already copy the media to the receiving project. For older links, open Projects and run Consolidate on the receiving project. The count covers distinct local media paths in project metadata, including saved timelines, generation history, layer documents and sequence manifests. This does not download remote URLs. Finish active jobs and save editor drafts first. The app checks copied files before changing references. If an archive cannot remove its original because another project still links to it, consolidate the named project and retry the archive operation.

When a library opens, generated items with the old automatic model label take a short title from the prompt if available. Names edited by the user are retained. Search the library by model to locate outputs from the same generator.

## First import and rollback

1. Stop the web and desktop applications. Finish active generation and exports. Save drafts to their intended project. The desktop WebView has its own local and session storage. Browser-only drafts and preferences and external environment files are not copied.
2. Back up the full web data folder and browser profile separately. Keep provider credentials on the local machine. The import copies provider and job files if present. Normal startup can resume existing server activity. Do not keep both copies polling the same jobs.
3. On first launch choose **Yes** to select the web data folder, then confirm the resolved source path. The picker also recognizes the parent of data and the projects folder itself. An invalid selection offers OK to return to setup. If the app reports a permissions error, check read access to the displayed location. **Cancel** exits before starting the server. **No** creates a fresh workspace with a Default Project and ends first-run import. An existing workspace opens directly. For unattended migration before first launch, run the executable with `--import-data` pointing at the source data directory. For example, from the project root on Mac after setting APP as above, run `"$APP/Contents/MacOS/mediakie" --import-data "$PWD/data"`. On Windows use `Start-Process -FilePath $exe -ArgumentList @('--import-data', '"C:\backup\data"') -Wait -PassThru` and verify exit code 0. An existing desktop data directory stops import. Keep any existing desktop workspace backed up separately. Do not delete it to make room.
4. The host holds the desktop workspace lock. It stages projects, shared-library, archives, model-manager.json, providers.json and generation-jobs.json, checks regular files, project IDs, production schema and Shooting metadata, probes local media streams and compares copied file hashes before renaming the staging folder. It also carries the Default Project archive marker when present. It omits derived caches. Source writes during copying are unsupported. Stream headers do not prove full decode. Missing files, linked paths or unsupported metadata need review.
5. The Mac workspace is under `~/Library/Application Support/studio.mediakie.desktop` and Windows uses `%APPDATA%\studio.mediakie.desktop`. Confirm counts, timeline cuts, guide placement, media availability and named sequence switching on the copy. Save, quit, reopen and check the same sequence. Keep an independent backup before each upgrade.
   For a storage check with a real project, run `node --import tsx scripts/desktop/check-real-workspace.mjs "/path/to/data/projects/project-id"` from the checkout after `desktop:prepare`. It creates and removes a separate temporary workspace, migrates the selected project, tests a named session across two sidecar restarts, and checks that the source production metadata is unchanged. A missing referenced media file stops the check. This tests the packaged service and disk persistence; use the app UI separately for visual session switching and browser draft checks.
   On Mac, run `MK_REPORT=docs/benchmarks/A5_REAL_UI.json node scripts/desktop/check-real-ui.mjs "/path/to/data/projects/project-id"` after building the app bundle. It copies the selected project, imports it through the packaged host, creates and switches an edit session in the WebView across app restarts, then simulates a failed save and verifies draft recovery on the same test port. It removes its temporary workspace and leaves the selected source project unchanged. This test does not inspect the first-run folder picker or drafts in the old Chrome profile.

   Append `--rollback` before replacing the installed Mac app and choose a separate MK_REPORT. This requires distinct signed binaries in Applications and the release bundle. The test uses temporary copies in the order installed → candidate → installed → candidate → installed. It checks an edit created by the installed build, a session switch saved by the candidate, reopening in the installed build and recovery of a candidate draft after simulated save failure. Select a project with Main edit active. Keep space for two copies of the project and both app bundles.
6. To roll back, close desktop, retain its complete workspace for any new edits, then start the original web version against the untouched source. Do not merge folders or overwrite revisions. Export new edits and media to a separate location for reconciliation. Project ZIP covers a project, not the full shared catalog.

## Interrupted desktop export

Reopen the same project and check the Library first. A completed export is recorded with its sequence manifest. If an interrupted job is reported, check the saved sequence and run Export again. Rendering restarts from the beginning. The app keeps disposable sessions under `.render-scratch` beside the data folder and clears previously marked sessions on launch. On volumes supporting hard links, the completed file is linked into the Library before the catalog update. Other supported volumes use an exclusive copy. Never clear the Library to recover scratch space.

## Windows test kit • prepared, awaiting Windows

Use Windows 10/11 x64 with WebView2, Visual Studio C++ build tools and Windows SDK, Rust MSVC, Node 24 x64, npm and self-contained static ffmpeg.exe and ffprobe.exe on PATH. FFMPEG_PATH and FFPROBE_PATH can point to the executables. Build with a local checkout without private data. Run `npm ci`, then `npm run desktop:windows`. The [PowerShell runner](../scripts/desktop/windows.ps1) builds NSIS, runs the production library, shared asset, archive and migration fixture checks, starts a disposable copy outside the repo and prints installer hashes and GPU driver information. It does not install the package. Keep the log, docs/benchmarks/A5_EXPORT_win32.json and docs/benchmarks/A5_GUIDE_EXPORT_win32.json. The last report compares decoded streams before and after reference edits at 24, 25 and 30 fps.

- Test the installer on a second clean machine without Node or FFmpeg on PATH. Record OS, GPU, driver, storage, RAM, power mode and display refresh rate. Test offline startup with WebView2 installed, quit, relaunch, duplicate launch and busy port 48361. Check for remaining Node and FFmpeg children after closing.
- Perform first import on disposable data. Save Shooting, switch sequences, test revision conflicts, undo, autosave, close, reopen, upgrade and roll back. Check project ZIP, selection ZIP, delivery, Seed3D preview, Explorer reveal and downloads.
- Play two clips with 24/25/30 fps, long GOP, VFR, muted guides, speed changes, gaps, transitions and overlays. Compare first/last frames, audio drift, cut points and thumbnails with exported reference. Record Direct3D/video decode activity separately from H.264 encoder choice. Recheck without acceleration and with Live off. Test 30 s, 5 min and 30 min sessions plus 4K.
- Verify cancellation and retry, unavailable GPU, sleep/wake and reopening during an export. Record unsupported behavior. Approval needs real playback evidence and director review.

## Repeat measurements

Run after preparation. The web harness uses Chrome and a temporary project. Mac WebView and AV tests use a temporary copy of the built app with a benchmark script. Neither test imports real data. Close competing tests when measuring.

```sh
node scripts/desktop/baseline.mjs
node scripts/desktop/baseline.mjs --direct
node scripts/desktop/baseline.mjs --webview
node scripts/desktop/baseline.mjs --native
node scripts/desktop/baseline.mjs --editor
node scripts/desktop/baseline.mjs --transport
node scripts/desktop/baseline.mjs --codecs
node scripts/desktop/baseline.mjs --mix
node scripts/desktop/baseline.mjs --endurance
node scripts/desktop/baseline.mjs --endurance-30
node scripts/desktop/baseline.mjs --filmstrip
bash scripts/desktop/probe-mac.sh
node scripts/desktop/accept.mjs --report
node scripts/desktop/accept.mjs --library-recovery
node --import tsx scripts/desktop/encode-long.mjs
```

The filmstrip run imports four motion files into an isolated project. It visits 20 different ranges and then repeats them on a 120-clip timeline at one frame per tile. It checks source digits in actual JPEGs, scrolls rapidly for 60 animation callbacks and alternates the zoom extremes 20 times. The harness enables MK_TILE_METRICS only for this test. The endpoint reports aggregate counts only. During editing, a blurred previous image from the same source can appear while the detailed frame loads.

Use MK_REPORT to redirect baseline runs. Save reruns separately from published evidence. The editor run includes UI timing and fallback checks. The codecs and mix runs inspect synthetic pixel labels or center color in a smoke-only output buffer. Endurance checks 200 seeks on a 30-minute timeline and plays a five-minute timeline in real time. The `--endurance-30` variant plays for 30 minutes, sampling host and descendant RSS and system-wide GPU counters. Those GPU counters include other running apps. Keep the machine awake. The poller measures the player clock and sampled video buffers. External display and audio latency require separate observation. See [measurement notes](benchmarks/A5_BASELINE.md) and [phase plan](NATIVE_DESKTOP_A5.md).

### Scene material and guide acceptance

For 24 or 25 fps set `MK_GUIDE_FPS=24` or `25` with `--full-guides --native`. It plays the entire 300-second plan at the selected timeline frame rate. The `--overlap-guides` run checks two video guides rendered in independent tiles by one native composition and verifies their source frame labels, PTS and offline audio cue alignment. Set `MK_GUIDE_VIDEOS=3` to add a third guide with a nonzero source in, or `--webview` to explicitly exercise the separate WebView fallback. `--transport` measures cold and warm native Play/Pause using reported video PTS, plus an explicit seek while playing.

For a local material test, prepare a fresh disposable folder with two portraits and one location image. Where only stills are available the preparer creates motion clips, a music bed, Thai TTS dialogue, and a diagnostic cue marker. The third actor and second angle are stand-ins cropped from the supplied images. It normalizes the image format and never writes to the originals.

```sh
node scripts/desktop/prepare-guide-scene.mjs /private/tmp/kai-scene-test /path/to/portrait1.png /path/to/portrait2.png /path/to/location.png
MK_SCENE_DIR=/private/tmp/kai-scene-test MK_REPORT=/private/tmp/kai-scene-play.json node scripts/desktop/baseline.mjs --full-guides --native
MK_SCENE_DIR=/private/tmp/kai-scene-test MK_REPORT=/private/tmp/kai-scene-export.json node scripts/desktop/accept.mjs --guide-export --guide-ui
MK_SCENE_DIR=/private/tmp/kai-scene-test MK_REPORT=/private/tmp/kai-scene-long-export.json node scripts/desktop/accept.mjs --guide-export --scene-long-export
```

To prepare a review ZIP for the director, use a fresh output filename and import it in Projects → Project archives → Import project ZIP. The preparer restores the same ZIP in the disposable workspace first and checks that the 300-second sequence and nine-track Shooting plan survive import.

```sh
MK_SCENE_DIR=/private/tmp/kai-scene-test MK_SCENE_REVIEW_ZIP=/private/tmp/kai-scene-review.zip node scripts/desktop/accept.mjs --guide-export
```

The long export variant compares two full 300-second exports at 30 fps, including decoded image and audio hashes and a reference-only preview reuse check. Generated motion and speech remain test material. Final director review requires the actual production scene. The Library recovery check simulates interrupted staging files before atomic rename and validates restart/retry against the bundled sidecar.

## Project sessions, library and archives

- In Video Editor, Session shows the current session's media bin. Its trash button removes an item from the bin while keeping timeline clips and project media available. Use Project to add it back. Existing sessions initially show the project library.
- New edit and New shooting create empty sessions with the current format and retain the previous timeline in the session list.
- Library has project and shared scopes. Reveal opens the local file location. Hide and Unhide are local visibility preferences. Delete in a project checks saved references. Delete in the shared catalog removes its master entry and keeps independent project copies.
- Archive project creates a verified ZIP in the workspace's data/archives directory. After verification, choose Keep original or Remove original. Shared Library masters remain available. Restore or Import project ZIP creates a new project with remapped local media URLs. Keep a separate copy using Download ZIP or Finder. Save drafts and finish active jobs before archiving.
- Clear generations removes generation history and eligible generated media. Imported media and the project remain.
