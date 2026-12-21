# A.5.0 • Web playback measurements

20 December 2026 • main at e94e92a before desktop changes • [raw samples](A5_WEB.json)

Run `npm run build` and `node scripts/desktop/baseline.mjs` with Node 24, FFmpeg and Chrome. To preserve the original report set MK_REPORT to a new path. The harness uses a temporary data store, production server, isolated Chrome profile, bundled SequenceEditor and production CSS. No generation jobs. Timing uses the browser performance clock. Each render job is observed through the editor’s own request and polling loop.

Apple M1, 8 GiB, macOS 15.7.7 arm64. Headless Chrome, 1440 × 900 window. Physical refresh rate and power mode unmeasured. FFmpeg 9.0.2, libx264 veryfast H.264 1080p YUV420p 30 fps GOP 60, AAC 48 kHz. Generated 31-second source, red/blue alternating every five seconds, ten binary frame digits, click each second. Reused 15-second source segments for 30 s, 5 min and 30 min timeline layouts. The long layouts stress the UI only. They do not model unique assets, sustained playback or the director's actual scene.

| Action | n | Median ms | p95 ms |
|---|---:|---:|---:|
| First preview, 30 s timeline | 1 | 2717.9 | — |
| Play immediately after new head trim | 20 | 905.4 | 1171.9 |
| Resume ready preview | 20 | 92.3 | 130.0 |
| Restore original edit and play | 20 | 44.1 | 78.5 |
| Seek mixed preview to next paint after settling | 200 | 49.2 | 67.0 |
| Pause to next paint | 66 | 13.2 | 16.0 |
| Preview request through observed completion, cached and new combined | 45 | 613.1 | 934.3 |

Each trial changes the first clip from the original by 12–31 frames, plays, pauses, resumes, then restores the original. Background rendering disabled. Play ends at the first observed advancing video frame callback. Pause and seek are browser timing proxies without external audio/display verification. Clip cache hit and miss counters describe the returned job, including repeat lookups. They cannot be summed to count newly encoded clips.

Zoom samples (six per layout, mixing first use and reuse) include two paint callbacks. Median time until all requested tiles decoded was 96.3 / 34.3 / 33.2 ms respectively. Reuse favors later layouts. Single edits for gain, scale, move and overlay took 1188 / 1188 / 617 / 1171 ms. Adding empty Shooting metadata issued zero new preview jobs.

**Priority** Remove whole-sequence preview readiness from basic edits. Measure thumbnails separately with unique sources and isolate backend processing from the 300 ms polling interval. These results do not establish hardware acceleration, frame accuracy, audio drift, background-on performance, 4K, VFR, unique long media or Windows behavior. Repeat with real material and the same timing boundaries before accepting a new engine.

## Desktop iterations • M1

These tests use generated media and a separate project. Timing boundaries differ by row. The editor tests include React, the monitor and a frame callback. The AVFoundation probe uses an instrumented copy of the actual application and calls the Rust commands directly. It measures readiness of an advancing AVPlayerItemVideoOutput buffer with the layer ready for display. None of these methods measures photons, sound at the speakers or lip sync.

| Path | Trim → Play p95 ms | Resume p95 ms | Seek p95 ms | Correct seeks |
|---|---:|---:|---:|---|
| [Web proxy](A5_WEB.json) | 1171.9 | 130 | 67 | Timing only |
| [Chrome direct prototype](A5_DIRECT.json) | 119 | 98.5 | 116.6 | Timing only |
| [Mac WebView, first run](A5_WEBVIEW_INITIAL.json) | 462 | 328 | 122 | Previous-frame error and timeline snapping |
| [Mac WebView, adjusted](A5_WEBVIEW.json) | 292 | 461 | 96 | 200/200 pixel labels |
| [AVFoundation cold composition per edit](A5_AV_INITIAL.json) | 217 | 57 | 85 | 184/200 output timestamps |
| [AVFoundation reusing head handles](A5_AV_HANDLES.json) | 186 | 59 | 84 | 200/200 output timestamps |

All reported time percentiles use 20 trim/resume trials and 200 seeks. Compare the Mac WebView trials cautiously. A timeout also occurred during development. The later test disabled background throttling in smoke mode, disabled timeline snap for precision tests, retained two recently used paused decoders, deferred positioning until metadata was available and targeted a point inside a frame. The AV test reuses trimmed source handles to avoid rebuilding a composition for every head adjustment. It samples a different sequence of seek targets, checks presentation timestamps rather than pixel content, and excludes the application UI. Check the open-to-frame measurement alongside the play-only duration.

[Offscreen decoder test](A5_METAL.json) uses a 1080p testsrc2 source, a persistent VideoToolbox session, AVAssetReader, a Core Image render into a private Metal texture at 640 × 360 and command buffer completion. At 20 seeks to frames 12 through 31 the hardware path reported hardware=true and p95 72.42 ms. Software requested gave p95 139.16 ms and an unknown hardware property. The probe makes no explicit CPU pixel copy. Internal copies remain unmeasured. This evidence applies to the probe alone. GPU use by the UI, wgpu comparison and actual software-only playback still need measurement.

[Bundled runtime export](A5_EXPORT_darwin.json) saves two trimmed source segments and a Shooting plan, copies the entire synthetic workspace, reopens the copy, fetches six distinct filmstrip tiles and exports a two-second 720p sequence with sound. All five outputs have 60 frames and the expected video and audio codecs. Downsampled luma at frames 0, 29, 30 and 59 is compared with source frames 15, 44, 60 and 89. Standard MP4 used 533 ms in software and 1254 ms on VideoToolbox. High MP4 used 628 ms and 1050 ms respectively. ProRes LT used 1170 ms. VideoToolbox was run with software encoding prohibited. In the restricted sandbox the same hardware request fell back to libx264. These single observations include startup and polling.

The same test cancels a job, stops the server gracefully during another job and kills the disposable Node sidecar after a ProRes clip file appears. On restart the completed job resolves and the interrupted job returns an explicit retry message. The saved production object matches the pre-crash copy including the Shooting plan, named sequences and revision. Startup removes the marked scratch session and preserves a similarly named unmarked test folder. An explicit retry followed by a second restart added exactly one asset and one revision. ffprobe decoded 60 frames. This exercise does not simulate a power failure during the final library metadata write or prove Windows file-lock behavior.

[30-second 1080p encoding](A5_ENCODE_darwin.json) used two runs per encoder. The software veryfast CRF 20 preset took 3.18–3.52 s, hardware at 12 Mbps took 4.50–4.53 s. File sizes differ. This is an end-to-end synthetic source and preset comparison, with no claim of equivalent quality. Keep hardware MP4 opt-in.

## Native editor and image checks • M1

The [AVPlayerLayer run](A5_AV.json) measured 196 ms Play, 59 ms resume and 83 ms seek at p95 through Rust, with 200 correct timestamps. The [initial editor run](A5_EDITOR_INITIAL.json) measured 188 ms Play after trim. [Varispeed on straight cuts](A5_EDITOR_PITCH.json) reached 152 ms and [coalescing stale seeks](A5_EDITOR_COALESCED.json) measured 159 ms. These observations are separate trials. Repeat with audio, real camera media and longer edits before attributing a change to any single optimization. The Play measure starts at the button click after an edit and one paint callback. Edit-to-frame includes the preceding UI work. Both end when React observes an advancing output timestamp. The target is 150 ms for Play.

[Early seek checks](A5_CODECS_INITIAL.json) found 6 stale timestamps in 40 seeks at 1080p30 and another 6 at 4K30. Reacquiring a stale output fixed the [timestamp observations](A5_CODECS_PTS.json). The [pixel-label check](A5_CODECS_LABELS.json) compares a ten-bit frame number inside the source with the expected frame derived from ffprobe. The VFR source drops every fifth frame starting at frame 2. All cases include a cut and 40 seeks, with smoke-only BGRA inspection.

| H.264 test | Labels and times correct | Seek p95 ms |
|---|---:|---:|
| 1080p24 | 40/40 | 30 |
| 1080p25 | 40/40 | 33 |
| 1080p30 | 40/40 | 67 |
| 1080p variable | 40/40 | 32 |
| 2160p30 | 40/40 | 223 |

[Metal composition checks](A5_MIX.json) compare Metal preview against the same FFmpeg export in a disposable project, decoded separately with AVFoundation and WebKit. Cases cover opacity, transform, speed and gap, crossfade, left wipe, fade through black and desaturation. All 40 timestamps matched and the largest channel difference was 12/255 at the sample points. Earlier tests found [stale adjacent frames](A5_MIX_INITIAL.json) and [fade differences](A5_MIX_FADE.json). The expanded test adds asymmetric color patches and computes mean RGB for every 20 × 20 tile of the 1280 × 720 frame. Each timestamp contributes 2,304 tiles, covering 92,160 tiles per decoder. Tile averages can conceal small defects. Exact pixel matching, physical display, color management, non-square pixels, orientation and sound still need separate checks.

Run `node scripts/desktop/baseline.mjs --mix` with the current Mac release. The comparison uses the AVFoundation straight-cut decoder on the export, independently of the Metal effects path. The smoke host alone can request grid data. The test requires all 40 samples, timestamps within 0.1 frame, mean absolute tile-channel error at most 8/255 on AVFoundation and at most 23 tiles per frame over 16/255 in any channel on either decoder. WebKit center deviations must stay within 16/255. These are local regression thresholds. The cross-decoder mean is also reported. Use `--mix --strict-webkit` to require it to stay within 8/255.

The previous 1 ms seek bias advanced the wipe by about 3.2 pixels during a 400 ms transition. Evaluating effects at the frame boundary reduced the worst WebKit wipe tile error from 46 to 19 and tiles over 16 from 36 to 1. The largest AVFoundation frame mean was 1.948/255. **WebKit strict check remains open.** Desaturated footage measured up to 8.306/255. A center-region spot check using FFmpeg gave RGB (74,77,74), native preview (76,76,76), and WebKit canvas (84,87,83). Keep this difference visible pending display color validation.

## Long timelines • M1

[Endurance results](A5_ENDURANCE.json) use four 16-second 1080p30 H.264 motion sources with different hues, GOP 60, embedded frame labels and AAC clicks. The media repeat. The test uses the Mac bridge in a disposable copy of the app with a 640 × 360 monitor. It bypasses the editor UI.

- **30-minute seek test** with 120 cuts of 15 seconds each, alternating source in-points of 0 and 1 second. All 200 presentation timestamps and pixel labels matched, p95 87 ms including first open. Each row in seeks contains timeline frame requested, observed frame, expected source label, observed label and elapsed milliseconds. This test does not play the full 30 minutes.
- **5-minute continuous play** with 20 cuts of 15 seconds, embedded audio plus a separate five-minute AAC tone, 720p Metal mix. The observer saw 8,996 distinct frame changes out of 9,000 expected and no time reversal. The local asset supplied no dropped-frame count. Polling can miss buffers. The 194 ms maximum interval includes startup. Across 23,137 valid samples, player clock minus video PTS had p95 32 ms and no sample exceeded one frame. The test does not measure audio output timing or the physical display.
- The host's resident set peaked at 78,576 KiB in five-second sampling. This excludes WebKit content, Node, media services and GPU allocations. No conclusion about total memory or a leak can be drawn from this alone. The JSON retains the seek observations, 15-second playback aggregates and host memory samples.

## Editor, source and filmstrip reruns • ecd9247

The [editor rerun](A5_EDITOR.json) checked the native overlay and routing to Live for temperature and the rendered player for boosted audio. All 20 Play trials ran without requesting a rendered preview. Play median was 142 ms and p95 169 ms, edit-to-frame p95 200 ms. This still misses 150 ms. The [source rerun](A5_CODECS_BEFORE_REMAP.json) passed all 200 labels and timestamps at p95 31 / 32 / 83 / 33 / 241 ms in the order of the source table above. 4K remains above target.

The filmstrip test uses the same four motion files as the long timeline test. Each 30-minute layout contains 120 clips, 21 mounted thumbnails per sampled viewport including overscan. The test checks the ten-bit labels of all mounted JPEGs at frame zoom. The cold visits target new ranges, then the warm visits repeat those ranges. Both runs read all 840 labels correctly. Time starts at a scroll assignment and includes two animation callbacks. Warm timings therefore have a floor and do not establish 16 ms per individual tile. The browser reused all warm requests without additional server work.

| Viewport observation | [Initial](A5_FILMSTRIP_INITIAL.json) | [Grouped](A5_FILMSTRIP.json) |
|---|---:|---:|
| Decoder starts for 20 new ranges | 98 | 20 |
| First detailed image, cold p95 | 176 ms | 217 ms |
| Complete viewport, cold p95 | 683 ms | 230 ms |
| Complete viewport, warm p95 | 32 ms | 33 ms |
| Rapid scroll callback interval p95, 60 intervals | 18 ms | 17 ms |
| Zoom between extremes to all tiles, 20 changes p95 | 101 ms | 117 ms |

Grouping reduced time to the complete viewport but delayed the first detailed image. Grouped requests wait 24 ms for the viewport to settle. A blurred image from a nearby time on the same source can appear while waiting. The test only counts the final JPEG. The latest harness waits for all expected image elements to mount. Decoder counts are differences between cold and initial snapshots. Requested counts include both prefetch and image requests, joined counts represent shared in-flight work. Stale counts only include work discarded from the backend queue. Jobs suppressed in the UI are excluded. Callback intervals do not measure physical display refresh. Repeat on unrelated camera sources and a sustained zoom gesture.

## Package verification • 4e33d70

On the M1 host, TypeScript and preparation passed. Production library, export and shared asset fixtures passed during development. The final desktop test and sequence suite passed, including the Rust workspace-copy test, held VFR thumbnail checks, FFmpeg fixtures and all 11 browser groups. The 165.13 MiB ad hoc Mac bundle passed the isolated package verifier with a restricted PATH, a copied Unicode workspace, rejection of an unsupported schema and a separate UI smoke launch. The verifier skips the native first-run dialogs. The interactive dialog path and production media remain unverified. No Windows results are claimed.

## Repeated source timing and audio • M1

Run `node scripts/desktop/baseline.mjs --codecs --profile` on a rebuilt Mac bundle. [Before](A5_SEEK_PROFILE_INITIAL.json) the default output reached 238 ms p95 on 40 4K seeks. In six cases a source sample was presented with the timestamp of a different occurrence. NV12 and BGRA both confirmed the original frame labels. The straight-cut path now maps the observed timestamp between same-file edits only for an exact source position match. [After](A5_SEEK_PROFILE.json) default / NV12 / BGRA p95 were 69 / 68 / 72 ms. Profile arrays contain native seek completion interval, time since completion, time since Play, refresh flag, rejected raw PTS and raw label. Negative diagnostic time or label means unavailable. [Full rerun](A5_CODECS.json) passed 200 timestamp and label checks including 4K at 76 ms p95. This covers repeated synthetic media only. The earlier 241 ms result is [archived](A5_CODECS_BEFORE_REMAP.json).

`node scripts/desktop/baseline.mjs --editor --profile` measured [156 ms p95](A5_PLAY_PROFILE_INITIAL.json) from click to advancing frame. A [head preroll experiment](A5_PLAY_PROFILE_PREROLL.json) measured 178 ms, so preroll was removed. The 150 ms target remains open.

Run `node --import tsx scripts/desktop/accept.mjs --sync` on macOS after desktop preparation. The [initial click and flash checks](A5_AUDIO_INITIAL.json) found 45–79 ms accumulated audio delay on cuts and gaps. Use lossless audio through concat and encode AAC once. The [intermediate run](A5_AUDIO_ALAC.json) still had slow-motion offsets. [Spectral](A5_AUDIO_SPECTRAL.json) and [time-domain](A5_AUDIO_BEFORE_CACHE.json) stretching lost events at 4×. FFmpeg now rounds frame times up and uses shorter analysis windows for slow motion. Audible changed-rate clips use cached 48 kHz stereo PCM for Mac playback with a 512 MiB working limit, separate from project files.

[Final audio run](A5_AUDIO.json) compares offline AVAssetReader mix output with standard MP4 export. The five normal-speed cases matched expected events to millisecond precision. At 0.25×, 0.5×, 0.75×, 2× and 4×, native vs exported clicks differed by at most 3 ms. Each stream was within one frame of the intended schedule. This gate compares each to the schedule separately. At 4× a flash rounded to the next frame can still follow an early click by 38 ms. The five-minute offline mix matched 300 scheduled events. Physical device sync, pitch quality with music and long-form real playback remain open. Verify a real project before delivery.

## Kai Media Studio installed package • single production source

[20 trim and play trials](A5_MATERIAL.json) on the M1 using a disposable copy of /Applications/Kai Media Studio.app 2.12.3 with the benchmark editor injected and re-signed. Run `MK_MATERIAL="/path/to/local.mp4" node scripts/desktop/baseline.mjs --material` after building with the matching checkout. Use an MP4-compatible video stream of at least 10 s. The harness remuxes the opening 10 s without audio and imports that copy into a temporary workspace. Only timings and test environment details go into the report.

One local H.264 1920×1080 24 fps source repeated as two 9 s clips on a 30 fps timeline. In AVFoundation β, p95 from Play to advancing PTS was 92 ms and p95 from trim to advancing PTS was 118 ms. The overlay and Live/proxy routing checks passed. Median fields use the upper middle observation. This measures monitor timestamps. Display latency, scene continuity, distinct camera sources, audio and director acceptance remain open.

## Continuous guides and four UHD files • cd39c1e

See [five-minute guide playback, export and restart](A5_GUIDES.md#five-minute-playback-and-export-isolation--cd39c1e) for the project and app checks. Run `MK_REPORT=/private/tmp/kai-tiles.json node scripts/desktop/baseline.mjs --filmstrip-4k` after building the Mac app. [Raw filmstrip measurements](A5_FILMSTRIP_4K.json) used the same M1 host, Node and FFmpeg as the guide checks. The fixture scales synthetic 1080p patterns and markers to UHD before encoding four distinct 3840×2160 H.264 files, 30 fps, GOP 60, 480 frames each. The 30-minute timeline repeats 15 s from each file. This tests UHD decoding with synthetic detail, not camera-original content.

| Metric | Samples | Median ms | p95 ms |
|---|---:|---:|---:|
| New range, first decoded tile | 20 | 453 | 577 |
| New range, all mounted tiles | 20 | 462 | 724 |
| Revisited range, all mounted tiles | 20 | 36 | 41 |
| Mounted to decoded, cached tile | 420 | 0 | 1 |
| Rapid scroll interval | 60 | 17 | 19 |
| Zoom to settled tiles | 20 | 88 | 114 |

All 840 tiles matched both the source marker and frame number. First and all timings include two animation frames before checking the viewport, including overscan. Mount-to-decode measures from a DOM observer to image decode completion. Zero reflects timer resolution. The revisits added no server requests or decodes. New ranges added 20 decode batches for 420 tiles and about 8508 ms aggregate decode time. No render request was made. Measure cold decoder improvements in providers/desktop-tiles.ts against the marker checks and image quality. The 16 ms cached image target does not imply a 16 ms viewport update. A 30-minute layout is distinct from 30 minutes of sustained playback.

### Frame decoder thread count

On M1, four isolated UHD decoding windows produced identical JPEG byte streams across two and four FFmpeg decoder threads. The observed two-thread timings were 324, 529, 406 and 246 ms. Four-thread timings were 255, 331, 331 and 192 ms. VideoToolbox via FFmpeg did not consistently improve these windows. The precise tile path now uses up to four decoder threads, capped by OS available parallelism. The approximate tiles retain the existing two-thread configuration.

The [repeat UHD timeline test](A5_FILMSTRIP_4K_T4.json) after rebuilding the package matched all 840 source markers and frame labels. Cold viewport p95 fell from 724 to 567 ms and median from 462 to 394 ms. Warm viewport p95 was 40 ms, cached image decode p95 was 0 ms at timer resolution. Aggregate queue and decoder times increased in this run despite faster viewport latency. This is one repeat, so sustained load and competing playback need more measurements before accepting the higher thread count across hardware.

### Immediate status poll on Play

The Mac monitor now wakes its pending status poll when Play is queued. It still avoids concurrent polls and preserves the ordered command queue. [Twenty Trim → Play observations](A5_PLAY_WAKE.json) returned median 139 ms and p95 164 ms. The prior recheck was 145/166 ms. The p95 target of 150 ms remains unmet. The added pause/resume experiment was inconclusive. The first harness read a changing PTS before Pause settled, and two subsequent isolated WebView runs ceased reporting after the first trial and were terminated. The cause of the stalled runs is unverified. The experimental harness changes were removed; retain the existing guide transport tests and investigate pause/seek timing with explicit native acknowledgment before measuring this gate again.

### Native transport and early UHD filmstrip publication • 21 December 2026

[Initial transport](A5_TRANSPORT_INITIAL.json) measured warm Play/Pause p95 144/127 ms. Holding the native paused frame, acknowledging its clock and retaining explicit seek intent avoids a redundant seek on ordinary Pause. [Rebuilt candidate](A5_TRANSPORT.json) measured warm Play/Pause p95 43/45 ms (20 each), cold Play 361 ms (one sample), and held an explicit seek to 12 s while playing. These are advancing/stopped PTS and clock observations. [Trim → Play rerun](A5_PLAY_PAUSE_HOLD.json) measured 167 ms p95, above the 150 ms target.

[New 4K filmstrip run](A5_FILMSTRIP_4K_STREAMING.json) publishes each atomic JPEG once the next decoded PTS establishes ownership of the requested frame. Cold first tile p95 fell from 554 to 305 ms and all tiles from 567 to 381 ms compared with [the four-thread baseline](A5_FILMSTRIP_4K_T4.json). All 840 labels and source identities were correct. Warm viewport p95 remained 40 ms; the image mount-to-decode p95 was 0 ms. This is a local Apple M1 run over 20 disjoint viewports; VFR and cancellation also passed `scripts/check-timeline-frames.ts`.

[Direct A/V pair recheck](A5_AUDIO_PAIR.json) extends the click/flash gate to the actual event pairs. For rate >2, retag the sample clock inside the atempo chain so its analysis window is shorter, then restore 48 kHz. Changed-rate audio and preview clip caches use new keys only for these speeds. At 4×, native/export audio target error was 11 ms, audio native/export difference 1 ms, flash-to-audio difference 28 ms in both paths and the sustained 440 Hz tone remained 440 Hz. All eleven cases passed. The report is offline evidence, including the 300 scheduled clicks in a five-minute mix.

### Continuous thirty-minute playback

[Endurance 30](A5_ENDURANCE_30.json) on the Mac candidate used 120 cuts of four independent H.264 fixtures and a 30-minute music bed. All 200 seeks matched the timestamp and label, p95 87 ms. It reached 1,800 s with no reversal; 144,609 PTS observations were within one frame of the player clock, p95 32 ms. The observer saw 53,861 distinct frame changes; the source did not expose the player drop count. The 121 resource samples spanned 1,800 s. App and descendant RSS peaked at 91.1 MiB and fell from the first-ten median of 75.6 MiB to 43.2 MiB. This excludes independently hosted WebKit helpers. System-wide GPU in-use memory ranged 123–514 MiB, allocated memory peaked at 1.56 GiB, and device utilization ranged 0–33%. GPU values include other apps.
