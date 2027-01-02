# Model and engine updates

Use the bell in the sidebar or the production toolbar. The same page is available from Settings → Model Manager → Catalog & updates. See [the quick guide](../../manual/en/start.md) and [คู่มือ](../../manual/th/start.md).

## What the labels mean

The bell counts notifications. The per-row label describes the available action independently of the notification. Only Kie supplies **Coming soon**. An unsupported media ID can be selected for an integration request. A listed, supported LLM can be added to the Agent library and is marked **In Agent** after a successful save.

The engine summary uses the same local report as Engine Manager. **Ready to update** requires an installed older version and the approved package on the device. **Ready to install** means the package is available for the first installation. A missing pack may offer **Download & test**. Each shortcut opens the matching confirmation. A failed compatibility test disables installation and update until a successful retest. Only confirmation starts the requested operation and its file and compatibility checks. A newer upstream version gets a separate notice even if a different version is ready locally.

## Kie

The app checks on startup, every ten minutes while visible, on return after a missed check, after reconnecting and after provider settings change. A manual check refreshes Kie, OpenCode and engine metadata. The authenticated [market catalog](https://docs.kie.ai/market/quickstart) supplies task, price and exact API ID. A separate bounded, anonymous request reads only the **New** and **Coming Soon** labels from the [public menu](https://kie.ai/). Keep aliases in `providers/kie-highlights.ts` narrow. Never use catalog text as an API URL or as executable instructions.

The first successful check establishes the baseline. An actual New label can be surfaced immediately. Subsequent checks detect additions, changes in title, tasks or pricing, and transitions out of Coming Soon. A missing menu retains last known badges and shows a warning. A failed catalog fetch retains the snapshot. The review state lives in browser storage on each device. The integrated list comes from registry mappings. A disabled model preference does not remove its integration. Counts use unique API IDs.

The bell counts pending media IDs, pending Agent IDs, OpenCode and engines with an unacknowledged change. Skipped, upcoming and superseded media do not light it. Older labels require a known successor in the integrated list or a higher version with matching family, task and variant. No automatic replacement occurs. Selecting media prepares a review request. It cannot add an unverified endpoint.

Search spans the media categories until a filter is chosen. Clearing the search restores the previous category. For example, **Meta Muse 2** finds the integrated [Muse Video 2.0](https://docs.kie.ai/market/muse/video-2-0) even when the notification list is empty. Keep one Kie ID, `muse/video-2-0`, across text, image, reference, video and continuation workflows. A saved project's local media fields are translated to `reference_images`, `reference_videos`, `reference_audios` and `previous_video` at submission. Existing project and model preference IDs stay valid.

## Agent model library

Use the Agent tab for Chat models. The shared workspace library in `data/kie-agent-models.json` contains a revision and unique approved IDs. Until the first save it reflects known Prompt Enhancer defaults. Saving even an empty list ends the fallback. Writes require local desktop access and the current revision. Prompt Enhancer settings and credentials remain separate. A stale Agent request must be reviewed again after the library changes.

Check the exact entry in the [official documentation index](https://docs.kie.ai/llms.txt) and the model’s own market page, for example [GPT-6 Astra](https://kie.ai/gpt-6-astra), before adding IDs to `src/models/kieAgentModels.ts`. Verify the protocol and path, model field, images, stream mode, token units, input and output rates, stop reasons and usage parsing. Temporary discounts are excluded. An estimate is not a hard cap. Sending requires the existing credit review and uncapped consent. No model-supplied tools are executed. A new ID without approved routing and pricing can be reviewed and skipped but cannot be enabled.

## OpenCode

The OpenCode tab tracks the Agent runtime independently of Kie credentials and LLM selection. `/api/providers/opencode-updates` polls npm's latest stable version for the fixed `@opencode/cli`, matching Mac CLI, `@opencode/sdk` and `@opencode/plugin` package names. The service caches successful checks for one hour and incomplete checks for a minute. Manual refresh has a 15-second minimum interval. Each missing result retains its own last good version and timestamp in the UI.

Compare with `OPENCODE_PIN` in `src/models/openCodeUpdates.ts`. A newer version adds one OpenCode item to the bell, including when several components change. Acknowledgement records the observed versions. A later version alerts again. A split release is flagged for review. The copied request contains package versions and a local CLI status summary.

`/api/providers/opencode-runtime` requires the local workshop guard. Opening the tab or checking the files reads the private configuration, validates the CLI file against it and reports the Trusted Local preference and certification gates. It never invokes OpenCode or a model. The app target and a matching file alone cannot certify an adapter. Review the [SDK](https://opencode.ai/docs/build/sdk/), CLI and plugin together, including the pinned experiment under `experiments/opencode-sdk-v2`. Keep installation, permission and live model certification separate from release acknowledgement.

## Engines

Read the [production handoff](MediaKie_HyperFrames_Bloodshot_Production_Engine_Handoff_v0.1.md) first. The service checks the [HyperFrames SDK](https://registry.npmjs.org/@hyperframes%2fsdk/latest) and its seven companion packages independently of [Bloodshot releases](https://github.com/anomalyco/bloodshot/releases). The SDK target, installed runtime and upstream version have different meanings. Acknowledging a release does not approve installation. An approved upgrade for an installed runtime is acknowledged separately. A mixed set of npm versions needs review.

- Apple Silicon package 0.10.87 uses the pinned HyperFrames lockfile and capture files. The local app can fetch the approved npm tarballs, check every SHA-512, extract without lifecycle scripts, verify the complete tree, and smoke-test in staging. Only then is the candidate published to the offline inbox. The installer repeats the checks. Retain 0.10.82 for existing source revisions and rollback.
- Bloodshot 0.1.2-v1 and the matched Blood compiler 0.0.23-f3fc22cb0 are offline packages. Keep the exact folder names, licenses, compiler commit and binary hashes. Place verified folders under the active workspace’s data/engine-inbox. Use the Engine Manager storage section to check paths. On a local Mac build, `node --import tsx scripts/desktop/stage-bloodshot-inbox.ts "/absolute/workspace"` validates both local build folders before copying missing candidates only. Existing mismatched packages stop staging. Neither a GitHub tag nor a downloaded release asset approves executable code.
- Install, enable, update and rollback require explicit review. A test does not change the selected runtime. Candidate results are session-local. Installation records, version history and verification stamps persist. Re-run verification after a tool, binary or browser changes.
- For another release, inspect changes and notices, regenerate and compare the lockfile, recipe digest, allowed files, compressed bytes, complete pack inventory, trusted tools and source compatibility. Preserve previous versions with real tests. Never derive the installer URL or executable from the release feed.

## Acceptance

- `npm run check:updates` exercises discovery, cache behavior, conflicts, stale choices, OpenCode package and file validation and all approved Agent routes with mocked inference.
- After building, run `npm run check:updates-ui -- --muse` for both I2V pickers, inline image input, Thai reload and cross-category search. The test attaches a PNG and checks the final Kie request through a local transport with external requests blocked. Set `MK_UPDATES_APP` to test a packaged Mac build. The WebKit check also selects Muse in the Thai I2V picker.
- After building, run `npm run check:updates-ui` for the isolated desktop UI, review counts, skipped IDs, Thai restart, Agent window, OpenCode offline recovery and engine approval. The release feed in this fixture is simulated. After packaging on Mac, use `npm run check:updates-ui -- --online` to check the Thai screen against the live OpenCode feed. Set `MK_UPDATES_APP` to select a specific app bundle.
- With both approved HyperFrames packs under `build/ProductionEngines`, run `npm run check:updates-ui -- --ready` on Apple Silicon. This restores 0.10.82 and confirms a real update to 0.10.87 in a temporary workspace while a simulated 0.10.88 is unavailable. If the Bloodshot 0.1.2-v1 folder is present, the test also checks first-install cancellation and a failed compatibility test using an incomplete copy. Set `MK_UPDATES_APP` to test the packaged app.
- Run `npm run check:engine-download` to reject corrupt content or append `-- --online` for real approved npm downloads, upgrade and rollback. Use `npm run check:engine-manager`, `npm run check:engine-hyperframes` and `node --import tsx scripts/check-engine-versions.ts` for the rendering checks.
- Build locally and run `node scripts/desktop/verify-package.mjs`. Run `npm run check:updates-webkit` for the packaged screens and an offline fixture in a nonpersistent WebKit view. Use `node scripts/check-packaged-updates.mjs --online --compiler` with local approved Bloodshot packs for the signed Mac app’s server, download, compatibility, activation and restart in a disposable workspace. Omit `--online` to use the local HyperFrames pack too. Neither check needs a Kie credential or user project.
