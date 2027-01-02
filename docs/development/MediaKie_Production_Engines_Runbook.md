# Production engines on macOS

2 January 2027 · Kai Media Studio 3.0.14 · Apple Silicon

This is the operating and verification guide for the [Production Engine Handoff](MediaKie_HyperFrames_Bloodshot_Production_Engine_Handoff_v0.1.md). The development benchmarks below used disposable workspaces on a MacBook Air M1. Verify each signed bundle separately using the [release checks](#verify-a-mac-release). Coverage is limited to the machine and tools tested. The Mac Studio M1 Max was offline during this work.

## เริ่มใช้งานบน Mac

เปิด **Help → Kai Media Studio Guide** เพื่ออ่าน[คู่มือในแอป](../../manual/th/start.md) หรือเลือก **Project Guides → Electric Runabout** เพื่อลอง[โปรเจกต์ตัวอย่าง](../../manual/th/runabout.md) การทำงานกับต้นฉบับ Motion ใช้ได้ตั้งแต่เปิดโปรเจกต์ ส่วนการเรนเดอร์ด้วยเอนจินเสริมต้องเปิดใช้เอนจินของงานนั้นก่อน

1. ที่ **ตัดต่อวิดีโอ → วิดีโออธิบาย** กด **เลือกต้นทาง** หากเปิดงานอื่นอยู่ ลองใส่บรีฟ `เปิดตัว “รุ่งอรุณ” แถบชื่อ “เชียงใหม่” ปิดท้าย “พบกันใหม่” โทนสีทอง` แล้วกด **สร้างเลเยอร์จากบรีฟ** แก้ข้อความ ตำแหน่ง เวลา หรือความโปร่งใส แล้วกด **บันทึกต้นฉบับ** เปิดเวอร์ชันที่บันทึกไว้ได้จากหน้าต้นทาง โดย Timeline ยังคงเดิม
2. เปิด **อัปเดต → เอนจิน → จัดการรันไทม์** ตรวจเวอร์ชัน ขนาด และความเข้ากันได้ก่อนยืนยันติดตั้ง เปิดสวิตช์แล้วดูสถานะ **พร้อม** เลือก HyperFrames สำหรับ Motion เลือก Bloodshot สำหรับฉากตัวอย่าง หรือ Blood สำหรับคอมไพล์ช็อตที่สร้างเองใน Camera Lab ดูวิธีเตรียมแพ็กเกจใน [Engine Manager](#engine-manager)
3. เลือกช็อตจากต้นฉบับที่บันทึกไว้ กด **เรนเดอร์ช็อตนี้ → เรนเดอร์บนเครื่อง** ตรวจภาพก่อนกด **บันทึกลงคลัง** หากต้องการซ้อนภาพบน V1 ให้เลือก MOV แบบ ProRes 4444 แล้วกด **วางเลเยอร์ซ้อนบนช็อต** เมื่อต้องการเปลี่ยนเฉพาะชิ้น ให้เลือกชิ้นเดิมที่ปลดล็อกไว้แล้วกด **แทนที่เลเยอร์ซ้อน**
4. ที่ **เวิร์กช็อป → Camera Lab → ส่งออกไฟล์ → Bloodshot Previs** ลอง **รถไฟฟ้าขนาดเล็ก** หรือ **ห้องอ่านหนังสือ** เริ่มจาก **ตัวอย่างภาพนิ่ง** เพื่อตรวจมุมกล้องก่อนเรนเดอร์วิดีโอ เลือก **โมเดลนิ่ง** เพื่อเก็บไฟล์ GLB แล้วนำกลับมาวางในเมนู **วัตถุ** ไฟล์นี้เก็บรูปทรง ณ เฟรมที่เลือก ให้เก็บต้นฉบับฉากไว้แก้การเคลื่อนไหว
5. จากวิดีโอที่บันทึกแล้ว เลือก **ใช้ช็อตนี้ใน Cinema** เลือก **วิดีโออ้างอิง** หรือ **หัว + ท้าย** แล้วกด **ตรวจในหน้าวิดีโอ** เพื่อแก้พรอมต์และตรวจค่าใช้จ่าย ยังไม่มีการส่งงานให้ผู้ให้บริการในขั้นนี้

ไฟล์ตัวอย่างหลังทดสอบเต็มอยู่ใน `build/ProductionEngines/inspections/desktop` เปิด `hybrid.mp4` เพื่อดูภาพรวม หรือนำเข้า `fixture-project.zip` **เป็นโปรเจกต์ใหม่** เพื่อลองแก้ต้นฉบับ ตัวอย่างใช้การปรับสีในเครื่องแทนการเรียกบริการ Cinema

**พื้นที่ว่างสำหรับ Blood** ก่อนคอมไพล์ฉากใหม่หรือทดสอบคอมไพเลอร์ ต้องมีพื้นที่ว่างบนดิสก์ที่เก็บไฟล์ชั่วคราวอย่างน้อย 1,578 MiB หลังติดตั้งแพ็กเกจแล้ว ตรวจพื้นที่ดิสก์ที่เก็บเอนจินใน **พื้นที่จัดเก็บและโฟลเดอร์แพ็กเกจ** หากตั้งค่าไฟล์ชั่วคราวไว้คนละดิสก์ให้ตรวจทั้งสองแห่ง

## Create and edit a shot

### Motion from a brief

1. Open **Video Editor → Explainer**. Use **Choose source** if an edition is already open. Enter a brief or separate shots with blank lines. For example, try `เปิดตัว “รุ่งอรุณ” แถบชื่อ “เชียงใหม่” ปิดท้าย “พบกันใหม่” โทนสีทอง`. For an English example try `The floodplain | The first rain | New growth`. Select **Create layers from brief**.
2. Review the shots and layers. Edit text, colours, timing, position and opacity. Add a key at an interior frame, scrub and use Undo or Redo. The Device planner uses supplied text and local layouts. It can use a generic chapter label for a lone phrase. A reviewed Production Agent plan can supply a headline, supporting line, closing line, layout, entrance and accent. It cannot supply code. For charts supply the actual values in the existing Motion row format. An eligible single cue also offers **Compose layers**.
3. Use **Save source**. The document is a separate immutable revision in the project Library. Saving changes the Library revision and leaves the current Timeline and media intact. Open any saved revision from the source picker. Editing an older revision offers **Save as a copy**. Confirm an SDK change by saving a new revision before using a different engine. An unchanged old revision can still render with its matching verified runtime. The active project dimensions, aspect and timebase must match the source.
4. Select an included shot and **Render this shot**. This path requires the optional HyperFrames engine. Choose a 15 or 24 fps H.264 preview, full-rate MP4, ProRes 4444 MOV with alpha, or VP9 WebM with alpha. **Render locally** starts the job. Play the preview, then **Save to Library** to import it. Dismissing the review discards unsaved output. Selecting a saved MOV and an unlocked V1 shot offers **Add overlay to shot**. **Replace overlay** targets one unlocked instance from the same source and row with the same frame count. Its clip identity, placement, old asset and source history survive.
5. The existing Explainer workflow can also create an edition without rendering and resume rendering later. Narration, music and SFX have separate controls. Independent Motion sources cover visual cues with a matte or local image/video plate. Continue using the existing Explainer project for procedural plates, tracker bindings and synced narration.

The player, authoring SDK and typed Explainer path are bundled in the development build. The optional capture worker runs behind the desktop API. It paints app-owned drawing data on a sealed local page. Source text never becomes page markup. Timing uses integer frames and rational rates. A shot is at most 12 seconds. The Motion canvas fits within a 1,920-pixel long side and 1,920 × 1,080 pixels of area. Preview long side is at most 640 pixels. MP4 includes the picture. Transparent output contains the layers and has a separate composited review proxy. The default FFmpeg VP9 decoder can omit alpha. Use the libvpx VP9 decoder to check it.

### Bloodshot studies and Camera Lab

1. Open **Workshop → Camera Lab → Export files → Bloodshot Previs**. Choose Electric runabout or Reading room for the prebuilt studies. A configured Production Agent can propose these from `3d: Bloodshot Runabout` or `3d: Bloodshot Reading Room`. Review the proposal before opening controls. The separate Island Run preset is unchanged.
2. Change the subject position, yaw, width, surface colour, camera height, travel, vertical FOV or key light X. The study binary exposes 12 verified parameter slots. The app chooses the scene, isolation mode and linear colour components. No compile is needed for these edits.
3. For a custom shot, choose the current Camera Lab shot. Adjust lighting, roughness, metallic response and seed. Render a still before committing time to a movie. The interactive Camera Lab view remains available when this dialog is minimized. Bloodshot uses Metal path tracing at every image quality level.
4. Review before saving. A save links the derivative to the source, engine, profile, job and input hashes. Reopen the saved sample from **Saved scene sources**. To include live edits from the same Camera Lab shot explicitly select **Use current Camera Lab shot**. Changing an older source saves a copy. A change of runtime is shown before starting and requires a new reviewed save.
5. **Static model** exports a GLB snapshot of the selected frame. Studies isolate the main prop in neutral placement. Custom shots exclude the studio floor. Save and use **Objects** in Camera Lab to add or replace a prop. Set scale and movement there. Existing transforms, instance identity and original media are independently editable.

| Profile | Result | Samples per pixel |
|---|---|---:|
| Preview still | 960 × 540 PNG | 2 |
| Previs | 960 × 540 H.264 | 2 |
| High quality | 1280 × 720 H.264 | 8 |
| Final | 1920 × 1080 H.264 | 24 |
| Static model | GLB, one sampled frame | — |

The two studies use 48 frames at 24 fps. The compiler samples the selected 16:9 shot at 2–180 frames, 16 groups including the set, 180 primitive parts and up to four static model instances. It uses right-handed metres, Y up, quaternion xyzw, focal length and sensor width. Vertical FOV is twice the arctangent of sensor width divided by twice focal length times aspect ratio. Body articulation stays in one pose per shot. Unsupported geometry and poses require changes in Camera Lab. Fractional H.264 timing is remapped without a second encode. Long or complex final renders can hit the 20-minute deadline.

### Static model input and Cinema

- Import a self-contained GLB through the project Media Pool. Select that Library model in Camera Lab before compiling. A model placed only as an external Camera Lab reference needs its identical bytes in the project Library. A ZIP or image is not a supported native model input.
- Blockout and Look display the imported mesh for the main prop and extras. If two placements refer to the same project GLB, the renderer shares the loaded model and gives each placement its own transform and motion. Wire, Depth and IDs use proxies. An empty set has Blockout. Look is available on the cinema set. Loading and portable scene export check the content digest of project GLB references. A pitched or rolled object uses the mesh’s lowest vertex as its support point when preparing the native shot.
- For this bridge, models must use indexed, opaque triangles with finite positions, supported materials and one embedded buffer. Limits are 16 MiB per GLB, 1,200 nodes, 250,000 triangles including instances, 512 materials and bounded geometry. Placement uses the bottom centre of the evaluated world bounds. The strict native subset excludes external resources, texture maps, rigs, morphs, animation and compressed geometry. A static snapshot does not recreate a procedural scene, shader graph, animation, camera, lights or constraints. Retain the source for changes.
- Open a saved eligible video and choose **Use this shot in Cinema**. Review either the reference video or the local start and end frames. The latter transfer framing at the endpoints. Choose a compatible enabled model, enter a shot prompt and open the editable Video form. Provider cost review and submission remain separate. A changed source hides the older Cinema shortcut until the corresponding saved shot is selected.
- Assemble the approved take, guide and Motion overlay in the existing Video Editor. Keep sound on its own tracks. The automated Cinema fixture uses a local colour transform and noise for foley. It never submits a request for paid media.

## Engine Manager

Select the **Updates** bell → **Engines** → **Manage runtime** in the local desktop session. The same manager is available in **Settings → Storage & Paths** and **Model Manager → Catalog & updates → Engines**. See [Model and engine updates](UPDATES.md) for release checks and acknowledgements. An upstream version notice is informational. Only an audited entry in the local catalog is installable. Neither project import nor an Agent request can install or enable a runtime.

1. Save any open changes and export a project ZIP before moving between machines. Keep a separate copy of the approved offline packages for disaster recovery. The ZIP contains source revisions and saved media. It excludes the worker installations and compiled cache. Import checks locally attached Motion pictures and thumbnails against available asset and render digests. A re-created ZIP checksum cannot clear a source mismatch. If **Changed Motion input** appears, recover the matching media from the original project or a verified backup.
2. Expand **Storage and package folders**. The two roots shown are the active workspace's `data/engine-inbox` and `data/production-engines`. Use the actual location in this panel. Put each offline package folder directly under the first root. Preserve filenames and permissions. Refresh. Alternatively **Download & test** is available for HyperFrames 0.10.87 on a compatible Mac without a local candidate. It retrieves exactly 26,656,231 bytes across 88 pinned npm archives from registry.npmjs.org. It rejects redirects and unexpected data, verifies each SHA-512 before extraction, checks the complete tree, then smoke tests it before publishing to the inbox. No npm lifecycle scripts run.
3. Review version, platform, disk size, dependencies, license and SHA-256. **Test compatibility** runs an isolated staging copy through the same file and local smoke checks without switching the installed version. **Install** makes a private copy, verifies the tree on both sides of the copy, runs the smoke check and writes the selection atomically. A new installation starts OFF. After confirming, switch it ON and verify **Ready**. The switch reuses a passing test for up to five minutes only when the exact package and dependencies still match.
4. Use **Verify & test** to re-run the smoke check. HyperFrames captures and decodes a tiny H.264. Bloodshot uses real Metal. The separate compiler builds a small scene, so its initial test can take minutes. An unsuccessful check of the selected version turns it off. Other app functions and existing Library media continue to work.
5. **Update** verifies a separately staged release before changing the selection. A failed candidate leaves the prior selection in place. **Roll back** tests and reselects the retained previous folder. The tested pair is HyperFrames 0.10.82 and 0.10.87. Only one release of each Blood pack is approved. Do not mix a newer upstream Blood toolchain with Bloodshot 0.1.2. Reopen or migrate each source explicitly. Disabling and re-enabling, updating and rolling back invalidate open render approvals even if the original executable returns. Use **Check runtime again**, review the new runtime, then render and review again.
6. To reclaim space, switch OFF and confirm **Remove**. It removes the managed versions of the named engine after checking every owned folder. It leaves the inbox, unrelated manual Island Run installation, source history, library media and timeline intact. **Clear compiler cache** releases up to four in-memory scene binaries. They are also lost on server restart. They are never read from project data.
7. To restore a matching version on another Mac, place its verified package in the inbox and refresh. For a 0.10.82 project choose **Restore earlier version** when only the older package is available or the current 0.10.87 installation has no retained older version. Confirm the exact older version and digest. A clean installation starts OFF. If 0.10.87 was installed it remains available for rollback. Otherwise use the normal **Install** action for a fresh current version. Verify and enable the chosen release. If a dependency has changed, restore the approved dependency or use an app with a compatible audited catalog. For an unknown version use the corresponding compatible app and verify before migration. If an installed tree has extra or altered files, removal is refused. Close the app, preserve the suspect folder separately for inspection, restore an intact copy from the matching trusted backup, then recheck. Do not edit the state JSON, replace hashes to make a check pass, or delete project data.

**Storage readings.** The installed total counts all retained approved engine folders. Compiler tools, inbox copies, temporary files, development server and build output or the running app bundle, and in-memory cache have separate rows. Saved renders are included in project libraries. Source bytes measure the compact JSON arrays within project data. Do not add those subsets again. Filesystem allocation and shared copies can differ from the displayed logical bytes. The free-space row refers to the engine volume. A cold build checks for 1,578 MiB free on the scratch volume after installation, including the 128 MiB headroom. This also applies to the installation smoke test. Allow additional room for the staged package and media. With separate volumes, the capacity of the engine volume alone cannot confirm available scratch space.

### Approved local packages

| Folder under Offline packages | Files | Bytes | Tree SHA-256 |
|---|---:|---:|---|
| `hyperframes-0.10.87` | 6,943 | 92,741,763 | `4b91d71b3b65f3ce37d967dd723ae3da47432522a149e93908ac361ee605b682` |
| `hyperframes-0.10.82` | 6,938 | 92,662,141 | `c33c7663e323d5d7bc45ed0b2400909d9536fdd7a1e1491d92b32aacbf237691` |
| `bloodshot-0.1.2-v1` | 5 | 13,642,656 | `04e1ee7ed32a9a1f6ef2b344b0010ab37d66f7d691bd2299935a3de8334762cc` |
| `blood-compiler-0.0.23-f3fc22cb0` | 2,532 | 278,903,421 | `8c4c69a5e75eb39f95df4af3e968df89e34e9ad6494014f1160dba9fb28163e4` |

`providers/engine-files.ts` defines the tree digest over the sorted relative names, lengths and content hashes of regular files. Symlinks are rejected. See `providers/{engine-packs,bloodshot-packs,engine-download}.ts` for the catalog and download recipe. `providers/{hyperframes-render,engine-worker,scene-compiler}.ts` pin the host executables and framework. The original Coast preset retains its own readiness check in `providers/production-bloodshot.ts`.

### Host requirements and limits

- Verified here on MacBookAir10,1 with Apple M1, 8 GiB, macOS 15.7.7, Node 24.22.1, npm 11.19.1, Google Chrome 159.0.8154.113 in Applications, FFmpeg and FFprobe 9.0.2 and Apple clang 17.0.0 (clang-1700.0.13.5) in Command Line Tools. Only darwin-arm64 is enabled. A matching version string alone is insufficient. Chrome and Node are needed for the optional capture worker. No browser is auto-installed. The prebuilt studies do not need a compiler. The compiler package includes its matching Bloodshot sources and needs the verified Apple tools.
- The capture worker requests software browser rendering. The audited drawing script uses the local system font stack `-apple-system, BlinkMacSystemFont, "Segoe UI", "Thonburi", "Leelawadee UI", sans-serif`. There are no downloaded fonts. On this Mac the available SFNS.ttf, ThonburiUI.ttc and Supplemental/Thonburi.ttc files under /System/Library/Fonts had SHA-256 prefixes `1c81ead87ca36eee`, `810e5ec99d51fc04` and `005370c5ec29075f`. Actual font fallback and rasterization can vary by OS and language. Compare decoded samples when changing hosts.
- The app-owned capture page resolves local drawing commands on loopback. The native compiler receives app-generated constants and approved private GLBs. Processes run as the local user. Private directories, a clean environment, fixed arguments, browser restrictions and resource monitoring do not establish a general OS sandbox. Raw model HTML, JavaScript, Blood, arbitrary executables, shell, file paths and URL inputs remain disabled.
- One managed job runs at a time. Wait for other renders or package maintenance to finish. Use **Cancel** during a render. Review is temporary, expires after ten minutes of inactivity and can be evicted by subsequent jobs. If the app stops, reopen the last saved source and render again. On the next desktop launch, MediaKie removes sessions with its own scratch marker. The previous session’s preview cannot be saved. A changed project or missing media requires reviewing the current source and inputs. Closing a preview never publishes it. Library save checks the revision, project identity, source, runtime, inputs and output digest again.
- HyperFrames capture has a four-minute limit. If the browser opens an empty output and has not delivered its first frame after 25 seconds, the worker stops the process group. It verifies the pack, dependencies and drawing data again before a single restart within the original deadline. Cancel, a rejected request, changed data or any partial frame blocks the restart. A second stall requires a new explicit render.
- Compilation has a 360-second timeout, a 1,400 MiB scratch guard and sampled process-group memory guard of 3,584 MiB. Resource samples can miss transient peaks. Keep several GiB free. For slow scenes reduce the shot length or geometry, try a still and retain the interactive Camera Lab view. Use a matching existing saved derivative for delivery on a machine without a runtime.

### Licensing and staging

The HyperFrames packages include Apache-2.0 license texts. The audited family license file SHA-256 is `4259155fb06f127687ee7b0a8a3682d45132db0f2da26cbc0b7a2d1e796436b8`. Keep dependency notices inside each pack. Bloodshot and Blood include MIT licenses and THIRD-PARTY-NOTICES.md. The compiler directory also includes UNICODE-LICENSE.txt. The tested external Homebrew FFmpeg reports GPLv3 or later. The local Chrome installation is external. This workflow grants no distribution approval. Check the exact binaries, linked libraries, notices and redistribution requirements separately for any requested release.

Developer staging writes only into the ignored `build/ProductionEngines` directory. Use the matching lockfiles in `engines/hyperframes` and `engines/hyperframes-0.10.82`. For Bloodshot, provision the audited pilot in `build/Bloodshot-Pilot/runtime/bloodshot-0.1.2` with its paired .toolchain and built target/coast. The staging script verifies this input. It does not fetch it. Run from the repository root on the verified host.

```sh
npm run stage:hyperframes
npm run stage:hyperframes -- --previous
npm run stage:bloodshot
# Optional reproducibility check against the pinned prebuilt study
npm run stage:bloodshot -- --rebuild
```

Both HyperFrames recipes include the app-owned capture and drawing scripts. Re-audit a changed script, dependency set, compiler or template as a separate candidate, including its download recipe and migration fixtures. The staging scripts refuse to overwrite changed packages. Keep old versions available until compatibility tests and project migration are complete.

## Acceptance and measurements

Run from the working tree with its locked dependencies installed. Use a signed-in graphical macOS session with access to local loopback, Chrome, WebKit and Metal. Keep test scratch outside another checkout. Each suite creates disposable projects. The scripts do not update the installed user app. Run the build before UI tests and avoid rebuilding the shared dist folder during them. Complete the H1 native check before the H2 worker pass.

```sh
npm run lint
npm run check:language
npm run check:harness
npm run check:production-bloodshot
npm run build
npm run check:motion-source-webkit
npm run check:motion-webkit
npm run check:production-agent-browser
npm run check:director-ui
npm run check:production-bloodshot-render
npm run check:production-bloodshot-browser
node scripts/check-production-library.mjs
npm run check:engine-manager
npm run check:engine-static
npm run check:engine-download
git diff --check
```

The harness includes the Production Agent, Director and Motion suites. For broader compatibility run `npm run check:sequence` and `npm run check:production` separately. The latter rebuilds dist. Camera and interchange checks include `npm run check:camera`, `npm run check:project-format`, `npm run check:media`, `npm run check:h3-ir` and `npm run check:seed3d`. For an explicit live npm download check, use `npm run check:engine-download -- --online` on the supported host. It uses a temporary root. The default download test verifies rejection before execution without connecting to npm.

With all four packs staged, run these one at a time. On macOS the desktop and engine fixtures use independent copy-on-write copies of the test inputs where APFS supports them. Runtime installation and compilation still use the production space checks. The full desktop suite launches fresh desktop servers and uses a compiled WKWebView harness as well as Chromium. It includes a local Cinema substitute, two overlay instances, an audio track, GLB reimport, no-engine recovery and portable ZIP restore. The script also ends its own temporary server abruptly while a finished preview is awaiting a decision. The next launch checks that the stale Save request fails, the Library is unchanged and unrelated files survive scratch cleanup.

```sh
npm run check:engine-hyperframes -- --report --rates --versions
npm run check:engine-bloodshot -- --report
npm run check:engine-scenes -- --report
npm run check:engine-desktop -- --compiler --report
```

The `--rates` pass uses all eight project clocks. For each, it renders MP4, VP9 alpha WebM and ProRes 4444 MOV from one saved Source. The 24 outputs alternate between portrait charts and square diagrams and include a synthetic thumbnail. Square MP4s include a still plate. It verifies actual decoded pixels and timestamps. WebM uses integer nanoseconds for its default duration and millisecond timestamps. FFprobe can report 19001/317 for 60000/1001. The validator requires every frame to land on the nearest container tick of the rational project clock. It permits a one-nanosecond period difference only for this WebM timebase. A deliberate 2 ms shift of one frame and a 60 fps substitution are both rejected.

To check the bundled executables when a local Mac build is already present, append `--bundled-tools` to the desktop command. The fixture verifies Node, FFmpeg and FFprobe under `src-tauri/target/release/bundle/macos/Kai Media Studio.app/Contents/Resources/runtime` against `providers/engine-tool-pins.ts` before each server launch. The desktop server uses the current development build and dependencies, with `/usr/bin:/bin` for its PATH. The harness still uses the local test utilities to create and inspect sample files. This check does not build, launch, install or modify the app bundle.

The full desktop report saves screenshots and the verified synthetic sample files under `build/ProductionEngines/inspections/desktop`. Open `hybrid.mp4` for a playback check or `motion.mov` for the transparent overlay. The sample includes a test pattern, Thai type, local 3D footage, a simulated Cinema transform and synthetic foley. The round-tripped `fixture-project.zip` is for import as a new project. Use `--compiler` to include the cold compiler check, background Camera Lab render, `camera.glb` and second native camera restart. Without this switch, the same script checks the missing compiler fallback and keeps any report in `inspections/desktop-basic`.

On this Air the full project contained two Motion revisions, three scene revisions and 13 Library entries. The 1,280 × 720 video decoded to 180 frames at 30000/1001 with 48 kHz AAC, lasting 6.006 seconds. The ProRes 4444 overlay decoded to 30 frames with alpha. The full run with bundled tools passed both native restarts. The MP4, ProRes MOV and GLB matched their counterparts in the ZIP byte for byte. `stage-blockout.png` and `stage-render.png` show the same Camera Lab framing before and after the Metal pass. The video, portable project and compiled GLB stay local to the development Mac.

## Verify a Mac release

Use the root lockfile and build locally on the target Mac. Run the desktop checks against the signed app before replacing an installed version. The example pack is optional for contributors. The local 3.0.14 release includes it, so both manual checks require all examples.

```sh
npm run check:manual -- --examples
npm run desktop:build -- --bundles app
node scripts/desktop/verify-package.mjs
npm run desktop:manual -- --examples
npm run check:updates-webkit
npm run check:updates-package -- --online --compiler
npm run check:engine-desktop -- --packaged --compiler
```

For an offline test with all required packs staged, omit `--online`. The online test reads public release feeds and downloads only the approved HyperFrames recipe. Neither test requires paid generation. The desktop suite's `--packaged` option verifies the signature, app version and tool hashes. It starts the bundled server, frontend, Node and media tools with a disposable home for each test session. Set `MK_ENGINE_APP` to test a different bundle. Use `--bundled-tools` instead when developing the server against those executables.

In **Help → Project Guides → Electric Runabout** import the example as a new project. Its preview comes from the 180-frame hybrid export described above. The local release example has the project title Electric Runabout and a matching updated archive manifest. Saved media, engine outputs and source revisions are unchanged. The manual test checks the restored cut, audio, title instances and both source histories across app restart. Keep release archives and render packages on the build Mac.

## Air measurements · 2 January 2027

These are observed ranges from two local reports per pack. Other processes were active during the slower run. Full-rate Motion uses 30 frames at 30000/1001. The Bloodshot room uses 48 frames at 24 fps. The samples include media checks and an additional playback proxy for transparent formats. They exclude the separate Library save. Treat them as examples for choosing a profile.

| Engine and output | Elapsed seconds | Output bytes | Highest sampled RSS, bytes | Peak CPU | Peak scratch, bytes | Mean host GPU |
|---|---:|---:|---:|---:|---:|---:|
| HyperFrames 0.10.87 · 360p 15 fps | 2.03–2.22 | 86,538 | 738,852,864 | 220.5% | 2,638,974 | 25.6–26.3% |
| HyperFrames · 360p 24 fps | 2.17–2.61 | 104,174 | 751,714,304 | 222.3% | 2,978,922 | 26.2–35.2% |
| HyperFrames · 720p H.264 | 2.77–5.21 | 550,470 | 780,009,472 | 125.9% | 3,424,679 | 23.3–24.2% |
| HyperFrames · 720p VP9 alpha | 3.18–4.85 | 146,413 | 775,143,424 | 117.5% | 3,646,440 | 25.6–27.4% |
| HyperFrames · 720p ProRes 4444 | 3.58–7.45 | 2,698,437 | 773,210,112 | 260.0% | 3,357,949 | 23.5–25.5% |
| Bloodshot room · 540p 2 SPP | 11.15–11.45 | 1,226,720 | 57,016,320 | 21.9% | 13,414,679 | 91.1–92.0% |
| Bloodshot room · 720p 8 SPP | 66.23–67.47 | 964,827 | 59,424,768 | 23.9% | 12,366,103 | 97.7–98.5% |
| Bloodshot room · 1080p 24 SPP | 425.52–488.41 | 2,900,168–2,900,720 | 68,829,184 | 25.1% | 14,717,643 | 98.8–99.5% |

Offline install and smoke took 6.42–28.14 seconds for HyperFrames and 1.67–2.00 seconds for the studies. Enabling the freshly checked packs took 1.67–6.14 seconds and 22–30 ms respectively. The 0.10.82 and 0.10.87 workers produced identical decoded frames on the separate 15-frame migration fixture. The versions have distinct binary stamps and can coexist. The SDK tag on the portable old project in this migration test was simulated.

Local report file suffixes were `1798874325081` and `1798876363696` for HyperFrames, and `1798873566902` and `1798875591672` for Bloodshot. The earlier labels in the implementation log refer to distinct runs.

The Camera Lab report ending `1798876958704` recorded a 108.83 s compiler installation with smoke and 0.98 s enable. Two different 12-frame scenes compiled in 92.68 s and 101.95 s. Reopening with reordered JSON fields reused the exact binary and source. Warm preparation took 11 ms and 9 ms, followed by 1.89 s and 2.82 s rendering and validation. A third scene containing a verified GLB compiled in 94.85 s. Across these tests, sampled peak RSS reached 1,723,875,328 bytes, peak scratch reached 653,688,392 bytes and peak CPU reached 394.3%. Both projected object bounds agreed with the editor within 0.81 pixel on the 480 × 270 inspection raster.

On the later uninterrupted run `scenes-Apple-M1-1798886953125.json`, installation including test setup took 97.72 s, of which the actual install and smoke took 94.67 s. Enabling took 1.52 s. The first two cold builds took 89.35 s and 90.99 s. Preparation from the cache took 12 ms and 7 ms. The shot with a GLB took 93.89 s to compile. Maximum projected edge errors were 0.802 px at 24 fps and 0.586 px at 30000/1001. GLBs from frames 0 and 11 retained the expected 0.75 m horizontal and 0.15 m vertical movement. These timings exclude the interrupted runs.

The final camera pass `scenes-Apple-M1-1798889846790.json` included the angled vehicle. Compiler install and smoke took 94.31 s and enabling took 0.85 s. The two basic builds took 89.09 and 91.03 s with 11 and 7 ms warm preparation. The vehicle took 94.12 s to compile and 2.52 s to render and verify the still. The test exported the vehicle at frames 0, 6 and 11 during a change of pitch, yaw and roll. The maximum differences across all six world bounds against the Camera Lab mesh were 1.443 × 10⁻⁷, 1.528 × 10⁻⁷ and 1.494 × 10⁻⁷ metres. The absolute floor offset stayed below 2.3 × 10⁻⁸ m. These are measurements of the static geometry at three sample times. Inspect `camera-import.png` for the corresponding Metal preview at frame 6. A separate run that stopped before finishing the smoke test during a low-space period was discarded.

### Second Mac

On an authorized Mac Studio M1 Max, run the same checkout, dependency and package set in a separate disposable workspace. Do not update its installed app or replace a project. Confirm the host model, compiler, Chrome, FFmpeg and Node tuple first. A pin mismatch is a blocked result. Do not relax the runtime checks. Keep other renders idle when comparing machines. Retain the three timestamped JSON reports in `build/ProductionEngines/benchmarks` and the stills in `build/ProductionEngines/inspections` locally. Include the desktop and native test outcomes with the report. Do not infer Studio throughput from Air measurements.

Each report records the hardware, operating system, runtime versions, verified package hashes, install and enable times, per-job elapsed time, media metadata and sampled peaks when available. Job time begins after request approval and input checks. Worker progress, elapsed time, install duration and fixture deadlines use a monotonic clock in the current build. Report dates and verification freshness use calendar time. Keep laptops powered and awake throughout a benchmark. A suspended Mac can still advance a monotonic clock. The report harness rejects a sampling gap of a minute or more, including clock discontinuities. Discard any benchmark interrupted by sleep. The process group RSS can double-count shared pages. CPU is aggregated across cores and can exceed 100%. Disk samples cover job scratch. The IORegistry GPU percentage is system-wide and includes unrelated work. Absence of a sample means unavailable. Do not report it as zero. Metal renderer output is checked by decoding and measuring visible results. Bitwise identity across GPUs is not assumed.
