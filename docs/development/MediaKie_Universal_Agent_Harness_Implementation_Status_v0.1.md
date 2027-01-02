# MediaKie Universal Agent Harness — implementation status
**Updated 2 January 2027 · 3.0.14 · development base 3711338 · MacBook Air M1**

This is the implementation handoff for the Master Development Spec v0.1 in this directory. It records an initial, tested vertical slice across the proposed phases, **not full completion of the Phase 0–4 exit gates**. Preserve the original master spec as the target.

**Kie library follow-up** — [Model and engine updates](UPDATES.md) documents the workspace selection, saved counts and direct market routes added after the initial DeepSeek and Gemini integration. The 47 approved Chat IDs have protocol fixtures. Paid inference and autonomous tool use remain outside this check.

## Phase gates

For **local production engines**, the [implementation log](MediaKie_HyperFrames_Bloodshot_Production_Engine_Handoff_v0.1.md) and [macOS runbook](MediaKie_Production_Engines_Runbook.md) supersede the initial snapshot below. Reviewed Motion sources, Bloodshot studies, the Camera Lab compiler, the static GLB bridge, manual Cinema reference handoff and Engine Manager have local Air coverage. Automatic paid orchestration, arbitrary model code and the separate OpenCode certification are outside these results.

| Phase | Implemented | Outstanding / gate |
|---|---|---|
| 0 — Audit | Audited current repo, AGENTS.md, Workshop review/send, CLI isolation, production models, UI, HyperFrames, tests; pinned V2 distribution; verified upstream package integrity | Actual OpenCode native CLI aborts inside strict macOS sandbox. Runtime certification is false. Do not enable production until a real isolated probe succeeds. |
| 1 — Harness and providers | Experimental OpenCode Connection adapter with strict temporary workspace/config, executable/version/digest checks, loopback-only local-model policy, bounded input, cancellation, event parsing, mock tests; identity-compatible native Codex/Claude, direct Kie/local routes preserved; capability catalog + reasoning flags | No actual OpenCode tool loop, persistent SDK session/streaming, remote provider integration or domain tool broker over MCP. Kie Astra/Claude/Grok/Kimi are documentary candidates, not enabled. Native CLI model-level effective effort not independently confirmed. |
| 2 — Memory/context/composer | Explicit project-scoped reviewed memory, pinned notes, bounded same-workspace history and canonical project snapshot, portable context across providers, deterministic truncation, input estimates, attachment review/private receipt, requested reasoning, voice input reused (including Explainer), consent for unverified output caps | Not full SQLite/FTS/semantic retrieval, automatic LLM compaction, global project bible/tasks, rich attachments/raw vision/video, thread-level multi-agent persistence or draft restore. Current attachments only UTF-8 text/Markdown/CSV/JSON; max 5 and 32,000 chars; existing direct message cap remains. |
| 3 — Production Director | Optional duration presets including Auto/15/30/45/60/90/120 s; estimated duration, original article and direction persisted in generated edition and ZIP, existing TTS actual-timing, shot editing and reuse retained, derived layer manifest | Draft before publish still transient. New plans are still HyperFrames-directed shots; no fully automatic per-shot AI image/video/music/SFX DAG, multi-profile production routing, budgeted batch dispatch or strict-duration guarantee. Existing source selector/editor still controls actual media. |
| 4 — Hybrid | Derived manifest classifies available motion/media/Camera Lab/matte and narration in existing editable rows. Existing editor/3D use unchanged. | Bloodshot runtime/GLB bridge and mixed automatic cinema/3D/motion planning not implemented; keep separate Bloodshot spec and capability gates. No claim of engine hardware performance/output compatibility. |

## Source map

- `providers/opencode-harness.ts` — OpenCode experimental adapter. `OPENCODE_RUNTIME_CERTIFIED=false`; fixture-only injected dependencies may exercise mock route; HTTP request cannot bypass.
- `src/models/agentCapabilities.ts` — conservative capability metadata; six Kie families documented separately from enabled/mock-tested routes.
- `providers/workshop-agents.ts` — existing local-only review/send/job/approval boundary, route options, project memory pin/delete, explicit context approval, immutable review, source revision check, private attachment receipts, budget and uncapped consent.
- `providers/agent-context.ts` — v1 atomic project memory note store, canonical snapshot, bounded history from existing job receipts, context estimate and packing; no copied provider hidden state.
- `providers/workshop-agent-model.ts` — existing concrete Kie/Local planner paths, model-specific requested reasoning; direct DeepSeek/Gemini explicitly require estimated-cost exception consent as no verified hard output cap.
- `providers/workshop-agent-cli.ts` — unchanged default isolation flags; optional low/medium/high effort only when native CLI help advertises --effort. No automatic model fallback.
- `src/components/workshop/AgentControls.tsx`, `AgentReview.tsx`, `WorkshopAgent.tsx` — bounded attachment chooser, memory/context/effort controls and separate risk confirmation.
- `src/components/agent/AgentWindow.tsx`, `WorkspaceChat.tsx`, `src/components/motion/ExplainerAgent.tsx` — shared controls and voice input; existing workflow approval retained.
- `src/models/productionDirector.ts`, `src/models/explainer.ts`, `src/components/motion/ExplainerDialog.tsx` — backward-compatible optional local brief metadata, duration intent and derived manifest.
- `src/models/workshopAgent.ts`, `src/i18n/th.json` — shared request/result types, Thai labels.
- New/checks: `scripts/check-opencode-harness.ts`, `scripts/check-agent-controls.ts`, extended `scripts/check-workshop-agents.ts`, `scripts/check-director.ts`, `scripts/check-director-ui.mjs`; run `npm run check:harness`.

## Storage, consent and compatibility

Production state still lives in the existing project library, sequence and ledger. Project memory is initially a private, atomic JSON adjunct under existing scoped workshop-agent data directory (project identity and folder instance hashed; portable across model routes in the same installation, not exported as general project memory). User pins are explicit, not inferred facts; recent completed same-workspace history and current bounded library snapshot are included only when user opts in and reviews them. The original private job records are retained. Memory deletion invalidates pending reviews containing pins; it cannot retract prior provider requests. Review context text is not copied into later job records; sent text attachments remain as private per-job detail, never automatically resent as history. No automatic external conversion or STT provider introduced; reuse existing voice workflow.

Context values are conservative UTF-8 byte-based estimates, not exact provider token counts. Opt-in request may require a larger allowed target or shortened attachment; no silent truncation of attached text or pins. A limited set of scene/shot summaries and recent exchanges may be reduced, visibly reported. Model-specific reasoning is **requested** and subject to provider success, not verified internal thinking. Private chain-of-thought is not displayed or stored. DeepSeek V4.1 ignores advertised max output parameter, and Kie Gemini cap has not been verified; users must separately accept potential cost above estimate. No paid calls by this implementation.

Persisted optional Director metadata reads old V1 plans unchanged in this version. Older strict-validation binaries may not accept newly saved plans with new metadata; do not downgrade until a migration/export compatibility path is designed.

## Actual OpenCode probe

- Official package: @opencode/cli-darwin-arm64@2.7.0 (V2; not legacy opencode-ai).
- Temporary package downloaded 115,116,388 bytes, registry SHA512 verified; inspected regular native Mach-O arm64 executable only.
- SHA256 of extracted binary: 78c50eaf4820dfbd04fb4124aef1102abc80e794a6534ee14fec4a29e1f0c830.
- Strict macOS sandbox profile initially rejected numeric host rule; corrected to localhost. Actual sandboxed --version and run --help each exited 134 without output. No certification, no account keys, no inference. Temporary package removed.
- Follow-up SDK prerequisite spike: sandboxed /usr/local/bin/node v24.22.1 --version using isolated temporary HOME/XDG, deny-default file and network policy, and explicit exact binary/system libraries permissions also exited 134 with no output. No SDK packages installed or downloaded, no prompts/inference; temp removed. The issue is not established as OpenCode-specific.
- Production gate remains disabled. Next investigation: official @opencode/sdk@2.7.0 embedded host on Node 24 in isolated child process; Node support is plausible from upstream conditional modules but not yet demonstrated in this app. Probe with loopback fake provider, explicit no-network/tool policy, typed broker, cancellation and no OS access outside scratch before allowing a real provider. If embedded SDK cannot safely fit, evaluate @opencode/ai lower-level loop as an adapter, not independent competing harness.

## Current test evidence

- `npm run lint` passed.
- `npm run check:harness` passed: OpenCode mock adapter, bounded UI controls, private review/attachment history, project memory isolation/deletion, cross-provider continuation, required uncapped consent, existing workshop requests, Director fixtures, motion/explainer timing and reuse.
- `npm run check:language` passed (6,833 translations during UI audit).
- `npm run build` passed (existing Vite large-chunk warning; no release packaging).
- Director browser UI fixture (`npm run check:director-ui`) passed: local isolated planner fixture, animation worker, editable source, three synchronized Kanya clips, MP4/ZIP, single-shot rerender, mock paid-TTS approval and WAV on A1.
- Agent Window browser fixture passed (local Thai action, stale rejection, context actions, shortcut/settings, mock CLI, all 19 workspaces and independent close).
- No production API or charge, no app release install, no commit/push/merge in this handoff.

## Trusted Local follow-up — MacBook Air

Pursuant to the explicit user request, add a **separate opt-in permission** for the experimental Embedded SDK. This is not a relaxation of the certified strict native CLI path, and is not operating-system isolation. The existing native strict `OPENCODE_RUNTIME_CERTIFIED=false` remains unchanged. No Full Disk Access, SIP change, macOS security configuration, provider account login, or real project data access was required.

### Implemented

- `providers/opencode-trusted-settings.ts`: app-private `opencode-trusted-local.json`, default disabled, policy version binding, explicit consent on enable, mode 0600, owner/size/link/type checks, atomic writes, serialized mutations; corrupt records fail closed and can be reset by a local user. No permission is stored in a project export.
- `providers/workshop-agents.ts`: desktop/loopback-only GET/POST `runtime/trusted`. Existing local header/Host/browser/remote guards remain required. Preference and runtime availability are distinct. Each toggle invalidates unused OpenCode approvals across projects; revocation aborts active Trusted Local work without stopping other engines; request review compares the selected trust mode.
- `src/components/workshop/TrustedLocalSettings.tsx` and shared Agent Controls: OpenCode-only opt-in with two-step warning, availability checked independently, revoke during active work, reset corrupt permission, local/Thai UI. Review disclosure explicitly says the process could access user resources if run without an OS sandbox. Other providers, context, memory, voice and attachments remain unchanged.
- `providers/opencode-trusted-sdk.ts`: separate fail-closed SDK connection and availability gate. **`TRUSTED_SDK_CERTIFIED=false`**; it cannot run an inference or silently fall back, even if the user enables the preference. This is intentional and is not a completed production transport.

### Actual experiment, not a production certification

- Previous strict `sandbox-exec` startup tests failed with dyld SIGABRT, even for Node. This indicates an OS sandbox startup incompatibility, not merely missing OpenCode permission. A permissive/no-network control allowed Node startup; do not confuse that with file isolation.
- Official `@opencode/sdk@2.7.0` + `@opencode/plugin@2.7.0` were temporarily installed with npm `--ignore-scripts` in isolated HOME/XDG/cache; Node v24.22.1 on MacBook Air M1, 323 packages / ~363 MB node_modules, ~93 s install. In an empty scratch workspace, `OpenCode.create({database:{path:':memory:'}})`, `host.server.info()`, `host.sessions.create(...)`, and `host.close()` succeeded. No HTTP listener required. Server reports version `unknown`, so package version/lock must be the pin, not server.info version.
- Config was accepted and visible through `host.config.get`, but both the custom provider fixture and built-in Ollama discovery fixture exposed zero active models. `sessions.prompt` admission followed by `sessions.wait`/`sessions.context` failed `provider.no-route`; no chat completion request was sent. Custom fetch denied non-test requests; the runtime used no network during startup/proof. **This does not prove the local model route, tool prohibition, end-to-end reply parsing or cancellation of actual SDK inference.**
- Local prerequisites observed: Node 24; local Ollama manifest `qwen3.5/4b-mlx` exists; no local model was invoked. Native CLI fallback offline package lookup failed ENOTCACHED; it was not downloaded or substituted.
- Reproduce the SDK investigation separately from production app dependencies under `experiments/opencode-sdk-v2/` (pinned package/lock and no-network fixtures). Do not install into the application's normal dependency tree or enable runtime from a fixture. Require meaningful upstream provider/credential/catalog route proof using deterministic mock output first, then implement dedicated child process with verified package/worker pin, cleaned env, short private scratch, fixed loopback-only local provider, disabled tools, cancellation/size limits and consent recheck. Only after explicit test coverage should production availability change; strict native certification remains separate.

### Checks for this follow-up

- `npm run lint`, `npm run check:harness`, and `npm run check:language` passed; tests used fixtures only and covered default-off, confirmation, local-only controls, cross-project shared preference, 0600, corrupt/symlink fail-closed + reset, stale-review invalidation and active-job cancellation for injected mock transport. Dedicated permission store test also exercised serialized competing changes. No real model or paid API call, no persistent SDK install or OS changes.
- `npm run build` passed (existing Vite chunk size warning), existing Director and Agent Window browser fixtures passed (mock inference, editable animation, TTS fixture, all 19 workspaces). Focused real Chromium test `npm run check:trusted-local-ui` passed against an isolated in-memory local HTTP fixture: default off; no request on toggle/cancel; explicit confirmation body; runtime unavailable shown separately; revoke during simulated work; re-enable blocked while busy; corrupt-record reset; no unexpected browser/API errors. Final Thai translation check passed with 6,853 translations.
- No app release install, version bump, commit, push or merge; this is work in the existing MacBook Air working tree, independent of the concurrent Bloodshot experiment.

## Production Agent — domain-first Harness (2 January 2027)

The user clarified that MediaKie is a **production agent**, not a coding/development agent. It needs to work with scripts, shots, reference images, narration, music, video, animation and Library, not system files, developer shell, terminal, general filesystem APIs, arbitrary HTTP or raw provider job bodies. The OpenCode SDK stays experimental; the domain boundary is independent of that runtime.

### Working vertical slice

1. In Agent Window, choose MediaKie Device/Local/Kie DeepSeek/Kie Gemini and switch on Production Agent. The local backend exposes the typed tool/capability catalog. The user opts in per current project; switching projects resets the toggle. Device commands are deterministic, not AI (`สร้างภาพ: …`, `วิดีโอ: …`, `เสียงบรรยาย: …`, `ดนตรี: …`, `คลัง`, `library: query`, `shot: ID`). Direct LLM routes can reason over the reviewed source snapshot and reply in the requested language. Codex/Claude developer CLIs and uncertified OpenCode are **not** part of this mode.
2. Existing review/send ledger invokes read-only registry functions in the app process: `project.inspect`, `library.list`, `media.capabilities`, and explicit user-selected `shot.inspect`. The exact bounded project/scene/shot/library summary and capability inventory are shown before sending. No URL, path, raw content, API credential or executable callback is serialized from library records. User-authorized text attachments/pins/recent context remain supported in direct LLM routes. No automatic additional tool reads after consent.
3. The model can answer or return one typed `media.propose` intent, not native general-purpose tool calls. Allowlisted types only, plain prompt text, optional approved Asset IDs, shot ID and duration; no model-supplied model ID, command, path, URL, arbitrary provider request or project ID. Registry checks project scope and reviewed IDs, converts to a deterministic immutable proposal tied to the current library revision. Invalid responses fail without production mutations. Explicit local-only Device route creates the same typed proposal without using an LLM. Kie reasoning still requires separate approved LLM budget and uncapped-output consent; production generation has its own separate approval and pricing.
4. A completed job displays the proposal and **Review in Create**. This explicit user action uses the existing local Agent Window bridge, re-reads current project library and Model Manager through existing API, verifies project/revision/approved reference ownership and compatible enabled model/workflow, and opens the existing editable creation draft. It warns before replacing only the editable draft. It never clicks Generate, modifies timeline, submits a billable job or saves arbitrary files.
5. In the ordinary Create form the user can change model, settings, prompt, reference, duration and cost, then explicitly Generate. Existing estimate/submit/receipt/queue and deliver-to-Library paths remain the source of truth. This is intentional separate consent, not a new shadow provider or filesystem writer.

| Workflow | Status through Production Agent |
|---|---|
| Project, scene/shot and current Library metadata | Bounded reviewed read tools, incl. explicit library search/shot inspect; no raw file access |
| Image / video / voice / music | Working reviewed proposal → editable existing Create form; actual generation requires normal user approval. Supported named model/input combinations only; no silent fallback outside the enabled inventory. |
| Sound/SFX / Motion/HyperFrames | Implemented reviewed handoff to existing Sound Studio and Explainer; see Engine follow-up below. |
| 3D/Bloodshot | Conditional local verified 4-second Coast previsualization preset with render and separate Library approval. Unsupported custom scenes remain unavailable; see Engine follow-up below. |
| Timeline mutation, destructive actions, shell, filesystem, arbitrary network | No Production Agent executor. Existing user-driven editor actions remain separate. |
| OpenCode SDK | Both strict CLI and Embedded SDK certification gates remain false (`provider.no-route`); no fallback into Trusted Local or a developer CLI. Production mode uses app-owned direct transport/Device instead. |

### Source map and test commands

- `src/models/productionTools.ts` / `providers/production-tool-registry.ts`: typed catalog, capabilities, strict domain arguments, sanitized projection, local scoped assets/shots, immutable proposed-intent ID (not an authorization token).
- `src/models/productionAgent.ts` / `providers/production-agent.ts`: bounded exact review snapshot, user-directed reads, model-safe structured prompt/reply, offline deterministic commands and approved proposal subset validation.
- `providers/workshop-agents.ts`, `workshop-agent-prompt.ts`, `workshop-agent-model.ts`: production-only request validation and actual review/send/job receipt, context and budget gates, project/pin revision rechecks, direct-model structured reply schema. No provider call made when merely reviewing or selecting an editable draft.
- `src/models/productionToolDispatch.ts`, `src/App.tsx`, `src/components/agent/{agentBridge.tsx,useAgentPeer.ts,AgentWindow.tsx,WorkspaceChat.tsx}`: existing API/bridge handoff, current model manager and library lookup, compatible fresh creation recipe, explicit click. No direct file read or URL from a proposal accepted.
- `src/components/workshop/{ProductionTools.tsx,AgentReview.tsx}`: tool/capability catalog, default-off toggle, exact preflight data, proposal UI and Thai disclosure; `ExplainerAgent.tsx` exposes catalog as separate informational workflow. Production mode is not yet a batch Director tool loop.
- `npm run check:production-agent` passed: strict registry, handoff fixtures, UI contracts, real Express + local HTTP model fixture, no inference in Device, private source snapshot, query/shot read, stale revision and pins, denied paths/shell/cross-project/unreviewed references, mock Kie pricing and approval.
- `npm run check:production-agent-browser` passed using actual Chromium and disposable MediaKie app server: device request → reviewed registry snapshot → persisted proposal → explicit Review in Create opens all four actual Image, Video, Audio and Music forms with exact prompts; rejects stale proposal after a controlled fixture revision mutation. No generation submit or actual project writes.
- `npm run check:generation` passed with mock provider jobs, queue, cancellation, spend caps and recovery. `node scripts/check-production-library.mjs` passed with actual local fixture media persistence, generated-history reconciliation, delayed MP4 delivery, real macOS Kanya WAV and MP4/ProRes export, imports and recovery. These are separate downstream workflow tests; no actual billable inference and no claim that the new broker itself autonomously generated media.
- `npm run lint`, `npm run check:harness` (now includes all Production Agent tests), `npm run check:language` (6,912 translations) and `git diff --check` passed. Final `npm run build` succeeded (existing large Vite chunk warning); full Agent Window browser regression across 19 workspaces, Director browser fixture (actual local Kanya speech, MP4, ZIP, editable animation), and focused Production Agent four-kind/stale browser check also passed in one final run. No release packaging.

### Remaining gates

This is a functioning review-to-Create slice, not autonomous all-media generation or an OpenCode Embedded SDK tool loop. Next: make structured multi-shot task/asset plans, per-task approved spend and idempotent generation broker over existing job APIs; extend the now-connected Sound and HyperFrames review handoffs into approved domain task plans; extend the fixed Bloodshot pilot only after custom scene and interchange tests. Keep generated outputs in normal Library and retain editable revisions. Never solve SDK provider routing by re-enabling generic shell tools or granting system filesystem permission. No actual live Kie inference, no app release installation/version bump, commit, push or merge in this handoff.

## Next implementation sequence

1. Resolve SDK V2 provider discovery / credentials / model catalog routing with the pinned no-network experiment; obtain actual deterministic mock completion before building a pinned isolated-home sidecar. Preserve both runtime certification gates false until independently verified; test typed proposals and safe cancellation. Trusted Local consent is not runtime certification or OS isolation.
2. Add provider-specific verified adapter configurations and usage reconciliation; confirm paid smoke tests explicitly before enabling Kie Astra, Claude, Grok, Kimi or expanded model choices.
3. Move context entries to transactional searchable durable storage if needed; add project-wide decision/task/source retrieval, portable checkpoint migration, safe compaction and persisted drafts.
4. Extend Director plan schema with validated visual modality and existing provider role references, staged voice/asset jobs, dependency fingerprints, selective invalidation and approved writes to existing timeline. Enable actual media types only when supported.
5. Continue separate HyperFrames/Bloodshot capability/interchange work; test actual GLB, proxies, guide inputs, alpha and render manifests, no dependency on experimental engines for MVP.


## Engine follow-up — completed reviewed handoffs (2 January 2027)

All seven media kinds now have a typed handoff route, with 3D explicitly conditional on the local verified runtime. No general-purpose tool execution, agent-controlled paths, shell or arbitrary network calls were added. The four existing Create forms are unchanged. All handoffs are preceded by a persisted completed Workshop job; App checks the genuine job ID and exact proposal and re-reads the current project revision. For Bloodshot the server independently verifies the same project-scoped ledger before and after rendering. A changed engine capability between review and send invalidates the review; changed project revision invalidates a proposal. A cached clean Editor is refreshed to the exact expected revision, while an unsaved draft is never replaced. Handoff does not automatically generate any media.

| Kind | Agent command example | Verified path / restrictions |
|---|---|---|
| Sound / SFX | sound: Quiet wind through trees | Editable Sound Studio effects draft, direct ElevenLabs existing engine, default 4s, duration 0.5–30s, max 450 chars, no reference or model override. Optional unique current-timeline shot checked and selected. Provider configuration, request review, charges consent and Submit are separate. |
| Motion / HyperFrames | motion: title "Opening" blue | Editable Explainer typed rows and locally rendered cues; optional scoped local image/video refs; known duration for videos; no arbitrary HTML/JS/code. Generic prompt becomes editable title/description, does not magically generate a custom animation. User can review/edit and explicitly Create; existing local matte/HyperFrames render, Library assets and timeline revisions retained. Narration off by default. |
| 3D / Bloodshot | bloodshot: Bloodshot Coast | Experimental fixed Coast/Island Run scene only (two aircraft over a coastal island), 960×540, 24 fps, 96 frames, 4s, silent H.264; no arbitrary scene, camera, refs, duration, custom shader or GLB/editable asset export. Capability is unavailable without a digest-verified local binary and tools. Explicit Render Previs, then preview, then separate Save to Library. Render alone never writes catalog. |

### Adapter implementation

- `src/models/productionSoundHandoff.ts`, `SoundStudio.tsx`, `ProductionSessionPanel.tsx`, `SequenceEditor.tsx`: pure scoped draft validation, editable Sound Studio inputs/consent reset, existing Sound plan/submit and Library refresh.
- `src/models/productionMotionHandoff.ts`, `ProductionStudio.tsx`, `ExplainerDialog.tsx`: safe typed cue planning, local scoped sources, explicit user confirmation and stale-project guard before writing a new edition; actual existing HyperFrames renderer and Library pipeline.
- `src/models/productionBloodshot.ts`, `providers/production-bloodshot.ts`, `src/components/bloodshot/ProductionBloodshotDialog.tsx`: server-owned fixed preset, digest-pinned locally provisioned Bloodshot 0.1.2 runtime, private temporary staging, bounded local render, checked output, cancellation/shutdown, desktop/loopback/header/ledger guards. No model can select paths, executable, arguments, or code. Packaged application does not yet include the external runtime; provisioning is required on every target Mac. See Bloodshot integration spec.
- `providers/production-tool-registry.ts`, `production-agent.ts`, `workshop-agents.ts`, floating Agent bridge and App: expanded review-only catalog, strict adapter validation, actual readiness gating and job provenance. Device route supports sound/sfx, motion/hyperframes and 3d/bloodshot prefixes.
- No new paid providers or API keys needed. The existing ElevenLabs key is required only for actual direct effects generation.

### Verification (isolated fixtures on MacBook Air)

- `npm run check:harness`, `npm run check:production-agent`, `npm run lint`, `npm run check:language`, `npm run build` passed. Dedicated typed SFX and Motion tests are included in production-agent; live local HTTP model fixture and mock Kie budget approvals, no actual paid request. Additional ledger/readiness tests cover tampered proposals, wrong job/project and withdrawn readiness.
- `npm run check:production-bloodshot-render` (equivalent `node --import tsx scripts/check-production-bloodshot.ts --render`): actual Metal GPU rendering and actual existing Library import into a disposable project. Verified H.264 960×540 24fps, 96 frames, 4s, silent, 1,534,477 bytes in the observed run; revision 0→1 only after save. Rejected stale, fake job, invalid confirmation, extra path, browser caller and bad binary.
- Chromium production handoff fixture exercises the real four Create forms, stale rejection, Sound Studio editable effects and separate cost confirmation (provider availability fixture only), and actual HyperFrames render plus persisted editable cues and motion movie. Combined browser suite passed (exit 0): actual editable Sound draft, simulated provider availability, independent consent and reset on edit, no sound/generation POST; actual local HyperFrames creation, 24-frame edited cue, persisted tagged ProRes QuickTime asset verified via authenticated media playback request.

- `npm run check:production-bloodshot-browser` passed (real Chromium, 34.72s): reviewed Device proposal → real Metal render click → decoded 960×540 four-second MP4 → explicit Save to Library → verified metadata and authenticated movie bytes; timeline unchanged. No paid LLM or media calls. Additional HTTP rerun verified concurrent render exclusion and cancellation cleanup.

### Remaining product work

Review-only connector completion does **not** certify arbitrary 3D generation, reference-to-3D/GLB interchange, full cinematic multi-shot autonomous orchestration, new model providers, or the OpenCode Embedded SDK. Both OpenCode gates remain false (provider discovery unresolved), so safe Production Agent uses the current MediaKie-owned model/Device transports. No real credits spent, no release build installed or version bump, no commit or push. Changes are in the existing MediaKie MacBook Air working tree.


## Production engine handoff — 2 January 2027

See the dedicated handoff for the Air results, supported Motion and 3D inputs, local installation and recovery, and the outstanding Studio check. The earlier snapshot describes how the original seven reviewed routes were established.

- [HyperFrames & Bloodshot Production Engine Handoff v0.1](MediaKie_HyperFrames_Bloodshot_Production_Engine_Handoff_v0.1.md)
