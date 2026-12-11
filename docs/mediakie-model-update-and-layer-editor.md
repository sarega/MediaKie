# MediaKie model update and Layer Editor

Verified December 10–11, 2026 Bangkok time. Included in MediaKie 2.5.0.

## Repository preflight

- Local branch `main` and the freshly fetched remote `main` both resolve to `1f4e434b91f8cc681066f802ca98ead4d907aac6`. The active repository's Git metadata is read-only to the sandbox, so the fetch ran in a temporary bare repository.
- The index was empty. The starting working tree had a modified `src/App.tsx` and untracked `src/components/LayerEditor.tsx` and `src/models/layers.ts`. The Layers navigation and existing editing operations were carried forward.
- Development and release checks use offline fixtures. No paid provider calls or moderation integration are included.

## Model contracts and pricing

The endpoints below use Kie's Market job envelope and result polling, except historical Veo jobs retain their legacy route. Rates are credits unless stated otherwise. Official reference points are the [Kie documentation index](https://docs.kie.ai/llms.txt), the [public price table](https://kie.ai/pricing), and the model-specific pages.

| Model | Supported workflow and verified wire contract | Estimator and result handling |
| --- | --- | --- |
| `nano-banana-3` | [Generate and edit](https://docs.kie.ai/market/google/nano-banana-3). Prompt and optional `image_input` array, up to 14 references. Auto, opaque and transparent background. | 4/6/9/18 per image at 1K/2K/4K/8K. The public card lists one rate for generation and reference edits and no separate reference surcharge. Transparent mode requests PNG. [Pricing](https://kie.ai/nano-banana-3) |
| `nano-banana-3-layer-decomposition` | [Layers workspace](https://docs.kie.ai/market/google/nano-banana-3-layer-decomposition). One `image_url`, optional prompt, 1K–8K. Returns `resultUrls`. | Same resolution unit rates per returned image, including background. Total remains variable until completion. Report calculated and provider-reported spend separately. [Pricing](https://kie.ai/nano-banana-3) |
| `minimax-h3/text-to-image`, `minimax-h3/image-edit` | [Text to image](https://docs.kie.ai/market/minimax-h3/text-to-image), [edit](https://docs.kie.ai/market/minimax-h3/image-edit). Ordered `image_urls` with primary input first, up to 16 total. Select a tier/ratio or paired custom dimensions. Supports prompt expansion and PNG/JPEG. | 1.8 at 1K/2K or up to 4.5 MP, 5.5 at 4K or up to 20 MP. Edit adds 0.5 for each submitted reference, including the primary. [Pricing](https://kie.ai/minimax-h3-image) |
| `nano-banana-2-1` | [Generate and edit](https://docs.kie.ai/market/google/nanobanana-2-1). Optional `image_input`, up to 10 references for edits, PNG/JPG. Existing Nano Banana 2 and Lite IDs stay separate. | 4/6/9 at 1K/2K/4K. [Pricing](https://kie.ai/nano-banana-2-1) |
| `qwen3/pro-text-to-image` | [Text to image](https://docs.kie.ai/market/qwen3-pro/text-to-image). Separate from Qwen3 standard and Pro image edit. Uses `image_size` and `output_format`. | 6.4/12 at 1K/2K. [Pricing](https://kie.ai/qwen-image-3) |
| `grok-imagine-image-2-0/segment-map`, `grok-imagine-image-2-0/segment-edit` | [Map](https://docs.kie.ai/market/grok-imagine-image-2-0/segment-map) accepts exactly one image URL or task ID and returns `resultObject.segments`, including named mask URLs and indexes. [Edit](https://docs.kie.ai/market/grok-imagine-image-2-0/image-edit) sends the source task ID, prompt and selected index in `mask_indexs`. Existing general image edits retain their separate endpoint. | Segment map is free. Segment edit costs 4 per image. Provider mask URLs are shown as returned. [Pricing](https://kie.ai/grok-imagine-image-2) |
| `happywan/video`, `happywan/video-prime` | [Standard](https://docs.kie.ai/market/happywan/video), [Prime](https://docs.kie.ai/market/happywan/video-prime). Text, first/last frame, multimodal reference, edit and extend on each tier. Edit requires auto duration. Edit/extend require reference video and adaptive ratio. | Standard 10/20/40 per second for output plus all input video seconds at selected 480P/720P/1080P. Prime output 13.6/28/56 plus input 8.16/16.8/33.6 per second at each source tier. Auto duration or incomplete billable metadata stays unknown. [Pricing](https://kie.ai/pricing) |
| `bytedance/seedance-2-5-draft` | [Finish Draft](https://docs.kie.ai/market/bytedance/seedance-2-5-draft), 1080p or 4K, MP4/MOV. Pick a completed Seedance 2.5 draft from the previous seven days or enter an external task ID. | Inherits draft billing mode. Output only at 158/251 per second, or input plus output at 95/155 per second at 1080p/4K. External drafts and local drafts with unavailable duration data show unknown total. [Pricing](https://kie.ai/seedance-2-5?model=bytedance%2Fseedance-2-5-draft) |
| `longcat/avatar-1-6` | [Avatar](https://docs.kie.ai/market/longcat/avatar-1-6). One source image and one audio clip, with optional prompt. | 6/12 per second at 480p/720p, by measured audio length to 0.01 s. [Pricing](https://kie.ai/longcat-avatar-1-6) |
| `omnihuman-2-0` | [Avatar](https://docs.kie.ai/market/omnihuman-2-0). One source image inside `image_urls`, `audio_url`, optional prompt and watermark. | 14 per second of 720p output, which follows source audio length. Workspace reads audio metadata for local files or selected library assets. [Pricing](https://kie.ai/omnihuman-2-0) |
| `pixverse-v6-max/text-to-video`, `pixverse-v6-max/image-to-video` | [Text](https://docs.kie.ai/market/pixverse/v6-max-text-to-video), [image](https://docs.kie.ai/market/pixverse/v6-max-image-to-video). 1–15 seconds, `quality` and native audio toggle. Image mode sends `image_urls` and inherits the source ratio. | Silent/audio rates are 4.8/7.2, 7.2/8.8, 8.8/12 and 17.6/22.4 per second at 360p, 540p, 720p and 1080p. [Pricing](https://kie.ai/pixverse-v6-max) |
| `google/gemini-omni-flash-1-2-extend` | [Extend](https://docs.kie.ai/market/google/gemini-omni-flash-1-2-extend). Completed 1.2 generation or eligible extend task, prompt, 3–10 extra seconds and optional images. The chosen source must be 360p/720p and at most 15 seconds. | 4/9 per added second at inherited 360p/720p. External tasks without source metadata remain unquoted. [Pricing](https://kie.ai/gemini-omni-1-2-flash) |

### December 11 provider follow-up

The official index gained [Nano Banana 3 Upscale](https://docs.kie.ai/market/google/nano-banana-3-upscale) since the December 10 snapshot. It is available under image tools with one PNG/JPEG `image_url`, optional target resolution and output format, and no prompt. Rates are 6/9/18 credits per image at 2K/4K/8K. [Pricing](https://kie.ai/nano-banana-3?model=nano-banana-3-upscale)

The [Nano Banana 3 API documentation](https://docs.kie.ai/market/google/nano-banana-3) also added optional reference video, PNG mask editing and explicit output formats. Mask requests require a primary image and use Auto ratio/background, at most 13 image inputs, and no video reference. The Layer Editor requests PNG explicitly. Mock tests cover the new requests and incompatible parameters.

Both HappyWan endpoint documents matched the December 10 snapshot. The local registry and mock requests already cover both tiers and their separate billing rules. [HappyWan](https://kie.ai/happywan)

### Veo and Omni migration

- [Veo Generate](https://docs.kie.ai/veo3-api/generate-veo-3-video) uses Market `veo-3-1` with `model: veo3_lite` in input. [Extend](https://docs.kie.ai/veo3-api/extend-video) uses `veo/extend`, `task_id` and `model: lite`. [1080p](https://docs.kie.ai/veo3-api/get-veo-3-1080-p-video) uses `taskId`. [4K](https://docs.kie.ai/veo3-api/get-veo-3-4k-video) uses `task_id`. Each HD operation supports a result index. Tests cover queued, immediate, already-processing and legacy results.
- Lite generation rates are 30/35/150 per video at 720p/1080p/4K. Extend is 30, standalone 1080p is 5 and standalone 4K is 120. Existing Fast and Quality IDs/settings stay in history. A remix keeps the obsolete tier visible and blocks generation until Lite is explicitly chosen. Legacy polling retains `veo/record-info`. [Pricing](https://kie.ai/veo-3-1)
- Omni's old duration lookup and flat video-input estimates were replaced by 4/9/10/22 per second for 360p/720p/1080p/4K on 1.1 and 1.2. Legacy Omni uses its published 720p/1080p/4K rates and keeps its original ID. Generation and image-conditioned reference work use output seconds. Video edits use source-video seconds. Omni 1.2 sends one string URL inside `video_list` and omits `duration` for edits. [Legacy pricing](https://kie.ai/gemini-omni), [1.1 pricing](https://kie.ai/gemini-omni-1-1-flash), [1.2 pricing](https://kie.ai/gemini-omni-1-2-flash), [1.2 request schema](https://docs.kie.ai/market/google/gemini-omni-flash-1-2)
- Unknown total costs remain `null`. The estimator distinguishes per-image pricing with unknown output count, missing source metadata, provider-variable usage and unverified price. The existing spend cap rejects unknown totals. Actual spend uses Kie's `creditsConsumed` whenever reported, including a reported zero.
- English Kie pricing was used for USD estimates. A few translated older model cards display different rates. The October pricing fixture remains archived and the current Omni assertions use the verified December formulas.

## Layer Editor checklist

- [x] Dedicated Layers workspace, upload, project library and generated history import.
- [x] Immutable local original, independent working dimensions, project-backed assets, decomposition and same-origin compositing.
- [x] Background identified from the returned file bytes and transparency. Full-canvas layers retain their coordinates. Ambiguous size/placement leaves the composition intact and retains the outputs for inspection. Kie documents full-canvas positions and does not supply a separate offsets array.
- [x] Layer visibility, order, rename, X/Y, scale, opacity, drag, viewport zoom/pan, original comparison, undo and redo.
- [x] PNG export from the actual canvas with alpha, no checkerboard, and no generation call.
- [x] Single-layer AI edits with explicit confirmation, exact history/job IDs, candidate preview, edge zoom, alpha and dimension inspection, candidate adjustment, discard/revise/confirm, and stale-target rejection.
- [x] Local persistence, reopen, server restart and ZIP backup of the document and source image. References and revisions share asset files rather than embedding bitmap buffers in undo snapshots.
- [ ] Live provider acceptance. All submit/poll verification for these features is mocked under the no-credit requirement. Provider billing discrepancies or output variations on actual accounts remain unmeasured.

## Verification

- `npm run lint`, `npm run build`, `npm run check:improvements`, `npm test`, and `git diff --check`.
- HTTP fixtures verify exact model and field names, primary and multiple input mapping, disallowed fields, structured segment results, multiple URLs, retired Veo tiers, legacy recovery, HD outputs and actual reported costs.
- Chrome raster tests compare real pixel output for import/composition, placement, overlap, hidden and moved/scaled layers, alpha, opacity, undo and exported dimensions.
- Chrome UI tests verify paid-action confirmation through a mocked callback, wrong-job isolation, discard, confirm, revisions, undo/redo, reopening and locally generated PNG.
- Production server integration verifies the document and saved binary after restart and inside the ZIP backup. Existing Library, Production Studio, media, polling, catalog and generation recovery tests run in the same suite.
- On this macOS runner, launching Chrome needs the local sandbox exception. The production bundle builds with Vite's existing large-chunk warning. No provider credentials are required to run the checks.
