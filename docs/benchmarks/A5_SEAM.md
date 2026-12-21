# Two-clip seam check

The Mac app's default Live monitor used one WebView video element per clip. A 30 fps fixture with adjacent 1.5 s clips, each sourced from a different range of the same local MP4, was played five times in a disposable project. `requestVideoFrameCallback` measured the wall time from the last frame of clip 1 to the first presented frame of clip 2. The second element was already buffered (`readyState=4`) and playing when the cut occurred.

| Monitor | Samples | Median seam interval | Maximum |
| --- | ---: | ---: | ---: |
| WebView Live before change | 5 | 500 ms | 516 ms |
| WebView Live with native override off | 5 | 517 ms | 517 ms |
| AVFoundation, now default for supported multi-clip timelines | 5 | 5 ms | 7 ms |

**Correction, 21 Dec 2026.** The native loop overwrites the pre-cut wall timestamp on every poll, even when PTS is unchanged. The 5–7 ms values measure a polling interval and cannot rule out a stall. Record the first observation of each distinct PTS before comparing cadence. The native interval comes from WebView observations of the native monitor's frame PTS (`1.4667 → 1.5000 s`). It establishes that the reported PTS reached the cut; it is not a measurement of photons on the physical display or audio continuity. The WebView figures measure actual presented-frame callbacks and are therefore a different metric. Unsupported native recipes still use the WebView Live monitor; switch **Live timeline preview** off to render a preview for those edits.

## Corrected measurement on Apple M1, 8 GiB, Darwin 24.6.0

[Recorded samples](A5_MULTI_CUT.json) use the first observation of each distinct PTS. The editor changed from 1.4667 to 1.5000 s in all five trials across two different motion files. Observation intervals were 23–27 ms. A separate native probe alternated four 1080p30 sources across 20 cuts, reading the frame number embedded in each decoded pixel buffer. All 20 cuts crossed adjacent frames with the expected source labels. No mismatches, skips or reversals were observed. Median cut interval was 31.5 ms, maximum 53 ms. The longest interval away from a cut was 116 ms. These measurements include sampling overhead and do not certify display or speaker output.

Reproduce the current multi-file fixture after `npm run desktop:prepare` and `npx --no-install tauri build --bundles app`:

```sh
MK_REPORT=/private/tmp/mediakie-native-seam.json node scripts/desktop/baseline.mjs --seam --native
MK_REPORT=/private/tmp/mediakie-webview-seam.json node scripts/desktop/baseline.mjs --seam
```
