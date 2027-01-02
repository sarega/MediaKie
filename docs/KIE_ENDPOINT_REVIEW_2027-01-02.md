# Kie endpoint review · 2027-01-02

All eight routes use the existing Kie jobs adapter. Submit the exact model ID and input to `/api/v1/jobs/createTask`. Save `data.taskId`, poll `/api/v1/jobs/recordInfo` and parse successful `data.resultJson` for `resultUrls`. Never treat the submitted task ID as a finished output.

| Official schema | Inputs and restrictions | Credits |
|---|---|---|
| [kling-4.5-preview/text-to-video](https://docs.kie.ai/market/kling/v4-5-preview-text-to-video) | Prompt, auto or six fixed ratios | 11.8/s at 480p, 44.2/s at 1080p |
| [kling-4.5-preview/image-to-video](https://docs.kie.ai/market/kling/v4-5-preview-image-to-video) | First frame, optional last frame and prompt. Ratio follows the source | Same rates |
| [kling-4.5-preview/reference-to-video](https://docs.kie.ai/market/kling/v4-5-preview-reference-to-video) | Prompt and 1–9 images. Drafts require every @image_N. Six fixed ratios | Same rates |
| [kling-4.5-preview/draft-to-video](https://docs.kie.ai/market/kling/v4-5-preview-draft-to-video) | Only draft_task_id from a successful draft within 14 days | 44.2/s of draft duration on every conversion |
| [magi-2/text-to-video](https://docs.kie.ai/market/magi-2/text-to-video) | Prompt, six ratios | 17.6/s |
| [magi-2/image-to-video](https://docs.kie.ai/market/magi-2/image-to-video) | Prompt, first frame, optional last frame | 17.6/s |
| [magi-2/reference-to-video](https://docs.kie.ai/market/magi-2/reference-to-video) | Prompt, six ratios, at least one reference. Up to 10 images, 5 videos and 5 audio files | 17.6/s |
| [muse/image-2-0](https://docs.kie.ai/market/muse/image-2-0) | Prompt alone or 1–10 images for editing. Exact WxH overrides ratio and resolution. Auto ratio ignores resolution. WebP, PNG or JPEG output | 1 per image |

[Kling pricing](https://kie.ai/kling-4-5) covers 3–45 whole seconds. A regular 480p job cannot be converted. Enable draft explicitly. With no duration, text and frame jobs follow prompt length or 30 seconds. Reference jobs follow prompt length or 10 seconds, with 10 seconds for an unspecified draft. Keep estimates unknown for provider-selected lengths. Use JPEG/PNG up to 30 MB, each side at least 300 pixels, ratio 2:5 through 5:2.

[MAGI-2 pricing](https://kie.ai/magi-2) includes audio and references. Output is 1080p, 4–30 whole seconds, default 5. Seed range is 0–2147483647. Supply JPEG/PNG/WebP images, MP4/MOV videos and MP3/WAV audio. Clips must be 2–30 seconds each with separate 30-second totals for video and audio. Local upload ceilings are application limits.

[Muse pricing](https://kie.ai/muse-image-2) covers 1K and 2K. Reference images use JPEG/PNG/WebP. Exact dimensions must yield 262144–4608000 pixels after rounding each side up to a multiple of 16, with aspect ratio 1:4 through 4:1.

Tests use simulated jobs and media metadata. Remote file availability, provider-side draft eligibility, output quality, latency and actual account charges require live verification.
