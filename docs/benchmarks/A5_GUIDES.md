# Shooting guide playback on Mac • 21 December 2026

Run `node scripts/desktop/baseline.mjs --guides` after building the Mac app. An isolated copy of the release host loads the current editor source bundled by esbuild. The installed application and user projects are not used. The synthetic project imports five labelled stills, one 1080p video with clicks and two low-level AAC tones. The guide for dialogue uses a tone in place of speech.

The fixture PUTs a five-minute, 30 fps plan and reloads production metadata. It checks stills for Anna, David and A at 119 s, Anna, Mary and B at 120 s and Anna and A at 240 s. It plays only 114–130.2 s across the motion guide at 115–125 s and the dialogue cue at 125–130 s. The audio bed runs from 0 to 300 s. No provider calls, physical output measurement, complete five-minute viewing or director sign-off are covered.

[Before](A5_GUIDES_BEFORE.json) had 453 sampled changes of the playhead during which the bed was absent, paused, seeking or not ready. Only 21 bed samples were eligible for timing. Frequent WebKit seeks can prevent completion of the previous seek. [WebView fallback](A5_GUIDES.json) uses the first active audio element as the timeline clock at Play, otherwise the first video or wall time. A stopped or unavailable master falls back to elapsed time. Upcoming elements are preloaded. Only large discontinuities trigger a recovery seek during playback. Scrubbing and pause still request the target time.

Read missing counts alongside timing. Signed samples in ms are HTMLMediaElement.currentTime minus source time at each observed change of the editor slider. They are not decoded frame labels or speaker measurements. A ready element can have a stationary clock. The bed is the clock source, so its error measures UI tracking only. Independent later cues still lag well beyond one frame. Avoid retuning playbackRate on every update or seeking every frame. Both caused further stalls in the Mac WebView. Keep guides out of export.

## Mac native guide transport • 5602849

Run `MK_REPORT=/private/tmp/kai-next-native.json node scripts/desktop/baseline.mjs --guides --native` on Mac. Omit `--native` for the WebView comparison. The test uses a disposable copy of the release host and bundles the current editor. [Measured run](A5_NATIVE_GUIDES.json) used Apple M1, 8 GiB, Darwin 24.6.0. The 16.2 s interval took 16.622 s including startup and polling. This run does not establish the Play latency target.

- One AVFoundation composition schedules music, motion and dialogue. Stills follow the frame under the playhead. The motion tile requested a nonzero rect on 293 slider observations inside 115.1–124.9 s. A previous zero-height tile was fixed before recording this run.
- At 300 distinct sampled presentation timestamps, decoded center color matched 150 red and 150 blue samples. Signed values are decoded PTS minus AVPlayer time in ms. Absolute p95 was 25 ms and maximum 26 ms at 30 fps. Color does not identify individual frames. The WebView measurement uses element time and a slider, so the two metrics are different.
- The offline AVAssetReader probe rebuilds the recipe with the same fixture files. It measures 440 Hz tone edges with 20 ms windows at 1 ms steps on the 48 kHz mono mix. Start was +3 ms and end +1 ms. No speaker or physical display latency was measured.
- Native guides β defaults on in Shooting on Mac. Paused scrubbing, monitor mute, overlapping video guides, audio-only plans, plans extending beyond timed media, unsupported media and native failure use WebView. Track mute and solo filter the recipe. Verify toggles during real playback, long playback, scrolling, pause/resume, mode changes and reopening the packaged app. Check source framing on different aspect ratios and live audio before acceptance.
- TypeScript, check:shooting including mute, solo, overlap and tail cases, and the SHOOTING browser fixture passed. No real workspace was changed.

## Transport and restart checks • c978110

[Transport report](A5_GUIDE_TRANSPORT.json) from a fresh Mac arm64 release build with the current editor injected into an isolated copy. The same benchmark command now exercises controls after the original interval. This run overlapped a separate packaged UI test, so avoid using it as a clean latency comparison.

- Observed 298 distinct decoded timestamps with 149 red and 149 blue, all matching the expected color. Two of the 300 possible timestamps were unobserved. Polling cannot establish whether display frames were dropped. Absolute p95 was 26 ms and max 30 ms. Offline tone edges were +3 and +1 ms.
- Verified pause holds, resume advances, and both monitor mute states are read back from AVPlayer while the same monitor remains mounted. Muting the motion track removes its tile and leaves native audio running. Unmuting restores the tile. Solo motion removes stills and the playhead advances beyond 125 s to 125.5 s. A separate seek to 299.5 s reaches 300 and stops automatically. This does not test continuous five-minute playback.
- Monitor mute and audio-only no longer require WebView. The AVFoundation composition ends at the last timed sample. Inserting empty time at the end of either the composition or its track left the measured duration at 125 s. Hand off to the editor clock at that boundary for the silent tail. Overlapping video guides still require WebView.
- [Rollback report](A5_MAC_ROLLBACK.json) covers two consecutive identical passes with distinct ad hoc Mac builds on one copied 21-clip project. The first attempt on an earlier candidate exceeded 12 s waiting for Main edit autosave in stage 2. No root cause confirmed. The check now reports a visible save error immediately. Both subsequent runs preserved exact clip records and the source production.json hash. They used a shared isolated home and port within each run. Only copies received test code and fresh signatures.
- Also passed npm run lint, npm run check:shooting, cargo test (2), and node scripts/desktop/verify-package.mjs with isolated launch, Unicode import, invalid schema rejection and ad hoc signature verification. No notarization or Windows results. No replacement of the installed application.
- [WebView recheck](A5_WEBVIEW_GUIDES_RECHECK.json) with Native guides switched off on the new host still exceeded the target. Bed p95 30 ms, motion 285 ms and voice 409 ms. This is a Mac WebKit fallback result. Windows WebView2 is unmeasured. Future work should schedule incoming cues ahead of time and measure simultaneous motion guides as well as audio.

## Five-minute playback and export isolation • cd39c1e

Run separately after building the Mac app. The measurements used c978110 application code and a temporary copy of the ad hoc release bundle on Apple M1, Darwin 24.6.0 arm64, 8 GiB, Node 24.22.1 and FFmpeg 9.0.2.

```sh
MK_REPORT=/private/tmp/kai-full.json node scripts/desktop/baseline.mjs --full-guides --native
MK_REPORT=/private/tmp/kai-export.json node scripts/desktop/accept.mjs --guide-export --guide-ui
```

[Continuous playback](A5_FULL_GUIDES.json) used the 30 fps plan described above. After the seek checks, the editor rewound to zero and ran without manual transport commands. It stopped automatically at 300 s, 300439 ms after Play. The harness observed 8999 distinct positions before the end, with a maximum gap of two frames. It checked reference image names at each observation and saw no incomplete image loads. The first observed changes were at exactly 30 s, 120 s and 240 s. All 300 motion PTS samples matched expected red or blue. Absolute PTS error relative to the player clock reached 26 ms p95 and 27 ms maximum. Offline voice tone edges measured +3 and +1 ms. The native tile requested visible bounds in 293 observations between 115.1 and 124.9 s. The host process peaked at 76608 KiB over 61 RSS samples. This excludes WebKit children, the sidecar and GPU memory.

[Export and restart](A5_GUIDE_EXPORT_darwin.json) used a different synthetic project. For each of 24, 25 and 30 fps, two different one-second sources were exported as standard software 720p MP4 before and after adding a five-minute plan with nine tracks. Each pair reused the same completed preview job before restarting the bundled server. The studio was identical after restart and after export. All decoded video and PCM stream hashes matched within each pair. Outputs contained 48, 50 and 60 frames. The test confirms that long guides do not extend the edit or enter the mix. It does not export five minutes of edited footage.

The packaged UI check then imported a copy of the 30 fps project, switched between Editing and Shooting six times across three launches, changed David's track mute, verified the change after restart, restored it and verified again. It checked loaded images at 119, 120 and 240 s, retained both clips and verified the source metadata checksum. Earlier harness issues were an undefined image property absent from JSON and clicking before the inspector showed David. The test now waits for selection and checks the toggle state.

The fixtures use labels, colors and tones. Physical output sync, director review, actual footage and full 24/25 fps playback remain separate checks. Windows now includes the server export test in its runner. The Mac UI test and its results are Mac-only.
