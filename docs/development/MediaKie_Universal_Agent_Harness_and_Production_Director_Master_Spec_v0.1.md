# MediaKie / Kai Media Studio
## Universal Agent Harness & Universal Production Director
**Master PRD + Technical Development Specification + Codex Handoff — v0.1**

| รายการ | รายละเอียด |
|---|---|
| วันที่ | 1 มกราคม 2027 |
| สถานะ | Proposed / Ready for source audit and phased implementation |
| เจ้าของระบบ | MediaKie / Kai Media Studio |
| Harness หลัก | OpenCode (pinned and isolated runtime) |
| Native alternatives | Codex CLI, Claude CLI; existing direct/API and local routes |
| Target | Desktop-first; Mac Studio M1 Max 32 GB เป็นเครื่องทดสอบหลัก; คง compatibility ของแอปปัจจุบัน |
| Scope | Unified Agent, Model/Provider Registry, Project Memory, Context/Compaction, Reasoning, Voice Input, Attachments, Production Director, multi-engine interoperability |
| Companion spec | MediaKie_Bloodshot_Integration_Development_Spec_v0.1.md (31 ธันวาคม 2026) |
| วิธีส่งมอบ | เอกสารสำหรับ implementation session; ไม่ใช่การแก้ source หรืออนุมัติ paid API calls |

> **คำสั่งสำหรับ Codex / implementation agent:** อ่านเอกสารนี้ทั้งหมดและ companion Bloodshot spec ก่อนเริ่ม ถ้า checkout ปัจจุบันต่างจาก snapshot ที่ระบุ ให้ยึด source จริง ตรวจ branch/worktree/diff และงานของ session อื่นก่อนแก้ โดยเฉพาะ HyperFrames, Shared Asset Library, Timeline และ model manager ห้ามแก้ทับ unrelated changes, fork OpenCode โดยไม่มีเหตุผล, รีเซ็ตโปรเจกต์เดิม หรือ merge/push/deploy โดยอัตโนมัติ เริ่มจาก Phase 0 และ mock test ก่อน การทดสอบที่ใช้เครดิตจริงต้องได้รับอนุมัติแยกต่างหาก

---

## 1. Product vision

MediaKie ไม่ใช่เพียงหน้ารวม AI media generators แต่เป็นระบบผลิตภาพยนตร์และวิดีโอที่ Agent ทำงานกับข้อมูลจริงของโครงการ โดยผู้ใช้ยังควบคุมการสร้างสรรค์ ค่าใช้จ่าย และการแก้ไขได้ตลอดเวลา

เป้าหมายคือสร้าง **Universal Production Director** จาก Explainer ที่มีอยู่ ให้รองรับได้ตั้งแต่:

- บทความสั้นหรือคำสั่งเสียง → วิดีโอสั้นที่มีบทบรรยาย ภาพ เสียงประกอบ คำบรรยายบนจอ และ timeline
- instructional / explainer / tutorial → animation และ motion graphics ที่แก้ข้อความ กราฟิก และ timing ได้
- สารคดี / educational / social clips → real footage, reference images, historical illustration, generated footage และ graphics รวมกัน
- ภาพยนตร์ / MV / cinematic sequences → script, storyboards, references, shot prompts, camera, previs, generated video และ editorial timeline
- 3D / hybrid production → mockup จาก asset library, Bloodshot experimental render หรือ 3D guide, แล้วส่งต่อเพื่อสร้างภาพแบบ cinema และ overlay ด้วย HyperFrames

Dream Render เป็นเพียง **ตัวอย่างระดับความอัตโนมัติและประสบการณ์ workflow** ที่ผู้ใช้ทดลอง: เลือกความยาว ส่งข้อความหรือบทความและ reference แล้วได้ shot plan, narration, media, music, captions และวิดีโอที่แก้ราย shot ได้ ไม่ให้นำ Dream Render API/บริการ/เครดิต/หน้าตา UI เข้ามาใน MediaKie และไม่สร้าง clone ของระบบภายนอก

ความสำเร็จของงานนี้ไม่ใช่การสร้างวิดีโอเพียงคลิปเดียว แต่เป็นการทำให้ Agent เข้าใจงานที่กำลังทำอยู่ สามารถกลับมาทำต่อได้แม้ปิดแอปหรือเปลี่ยนโมเดล และดำเนินการผ่าน production tools ที่ MediaKie จัดการอยู่แล้ว

### 1.1 Product principles

1. **Project-first, timeline-first, non-destructive.** Project, Scene, Shot, Asset และ Sequence คือข้อมูลหลัก; agent conversation และ renderer ไม่ใช่เจ้าของ timeline
2. **Harness reuse, domain ownership.** ใช้ OpenCode เพื่อลดเวลาเขียน agent loop, sessions, streaming, tool orchestration, reasoning model integration และ compaction mechanics; MediaKie เป็นเจ้าของ production state, memory, budgets, security, UX และ asset references
3. **Provider independence.** เปลี่ยน OpenAI, Anthropic, Gemini, DeepSeek, Grok, Kimi หรือ provider ในอนาคตได้ โดยไม่ทำให้ข้อมูลโครงการหาย
4. **Capability-driven routing.** แยก runtime, API gateway, model family, model ID และ reasoning setting; ไม่ถือว่าทุก model ใช้ protocol, context, tools หรือ media modality เหมือนกัน
5. **Human control.** Auto mode ต้องเป็นการมอบอำนาจที่มีขอบเขต: เงิน เวลา งาน รุ่นโมเดล และ shot/asset IDs ตรวจสอบได้; ไม่ใช่อนุญาตทุกอย่าง
6. **Local-first project memory.** ไม่อาศัย ChatGPT memory, Claude account memory หรือ global OpenCode history เป็นแหล่งข้อมูลโครงการ
7. **Progressive delivery.** สร้าง workflow ที่ทำงานได้จาก end-to-end ขนาดเล็กก่อน แล้วจึงขยายไปงานจริงและ experimental engines
8. **Maintainable upgrades.** Update OpenCode, model capabilities, HyperFrames, Bloodshot แยกกันได้ผ่าน adapters, versioned contracts, migration และ conformance tests

### 1.2 สิ่งที่ไม่ทำในงานนี้

- ไม่พัฒนา LLM ใหม่, video model ใหม่ หรือเขียน generic agent harness จากศูนย์
- ไม่เปลี่ยนทุก subsystem เป็น OpenCode; ไม่ย้าย media renderer, library, timeline, model manager หรือ existing generation orchestration ไปไว้ใน OpenCode
- ไม่แทนที่ Codex CLI และ Claude CLI ที่มีอยู่; ไม่ถือว่า Kie Astra API คือ Codex CLI session
- ไม่ให้ Agent เข้าถึง shell, project filesystem, global home, tokens หรือฐานข้อมูลโดยอิสระ
- ไม่คัดลอก proprietary interface; ไม่เพิ่ม Dream Render
- ไม่รับประกันความสามารถของ model/engine ที่ยังไม่ผ่านการตรวจ endpoint หรือ local runtime
- ไม่เปลี่ยนทั้งระบบ storage, UI framework, editor หรือ media pipeline โดยไม่จำเป็น
- ไม่สร้าง music ที่เลียนแบบผลงานมีลิขสิทธิ์; ใช้ original, user-supplied หรือ licensed media ตามสิทธิ

---

## 2. Current-state audit and integration baseline

ตรวจจาก source snapshot ของ MediaKie ที่ใช้ประกอบการออกแบบ: tree `3711338ece8bdf1a22995699c69f66c387fb08c5` (ไม่ยืนยันว่าเป็น worktree ล่าสุดของเครื่องพี่ไก่) ค่าต่อไปนี้เป็นข้อสังเกตจาก source ไม่ใช่ผล runtime test ต้องตรวจซ้ำก่อนแก้

| ส่วน | Existing implementation ที่ควรรักษา | Gap ที่ต้องเติม |
|---|---|---|
| Agent CLI | `providers/workshop-agent-cli.ts`: Codex/Claude แบบ one-shot และตั้ง isolation เช่น ephemeral/no session persistence | lifecycle, model/effort control, portable context; preserve native CLI routes |
| API Agent | `providers/workshop-agent-model.ts`: ส่ง prompt แบบคำขอตรง, output limits คงที่; พฤติกรรม reasoning ต่างกันตาม provider | runtime adapter, capability registry, streaming, tool support, context budget, usage telemetry |
| Workshop orchestration | `providers/workshop-agents.ts`: validation, approvals, job dispatch | ขยายเป็น typed domain tool broker ไม่ bypass approval |
| Agent types & prompt | `src/models/workshopAgent.ts`, `providers/workshop-agent-prompt.ts`: agent/engine/local model, short prompt/image count constraints; ไม่รวม full history/project ตามแบบเดิม | structured ProjectContext, shared composer; ยกเลิก hard-coded truncation เฉพาะเมื่อมี bounded ingestion |
| Existing runtime | `providers/agent-runtime.ts`: production.json, agent-ledger.json, revision, inspection, audit, budget, approval, lock, undo, atomic write | reuse canonical state, extend domain operations & checkpoints; ไม่สร้าง parallel production database |
| Explainer | `src/models/explainer.ts`, `providers/explainer-agent.ts`; `docs/EXPLAINER_DIRECTOR.md`, `manual/en/explainer.md` | Director, persisted brief, multi-modal shots, per-shot jobs, review/versioning |
| Explainer plan | Existing title/narration/seconds/HTML/JS output, directedRow เอนเอียงเป็น animation; Picture รองรับหลาย source | typed plan with shot modality/candidates, control by capability and actual media availability |
| Production assets | `src/models/assets.ts` มี stable asset IDs, ProductionSequence, clips/overlays/audio/title | shared IDs, dependency tracking, layer manifest, linked source revisions, editor integration |
| Existing production data | `src/models/productionPackage.ts`, `src/models/scriptImport.ts`, `src/models/storyBoard.ts` | connect script/shot/narration/reference data rather than duplicate |
| Sound | `src/components/session/SoundStudio.tsx`, `src/models/soundPlan.ts`; existing model/credit manager | narration, music/SFX, audio timing and mix through existing capabilities |
| Existing UI | WorkspaceChat / WorkshopAgent / existing Explainer and Video Editor | shared composer, runtime/model/reasoning menus, progress, memory/context inspector |
| Existing library | Shared Asset Library เป็น workstream ที่อาจกำลังแก้ | cross-project reference by authorization; no directory-wide scan |
| HyperFrames / Bloodshot | HyperFrames อยู่ระหว่าง integration; Bloodshot มี companion spec | adapters optional, no assumption finished; stage via feature flags |

ข้อสังเกตเพิ่มเติมจาก snapshot:
- API agent บาง route กำหนด output limit สำหรับ Explainer 16,384 และ chat/reframe 1,200, local path มี fixed num_ctx และ think:false ในบางกรณี จึงต้องย้าย policy มาอยู่ใน model capabilities และ context controller; ไม่เพิ่มทุก request เป็น context ใหญ่ที่สุด
- CLI ปัจจุบันมี flags ลักษณะ --ephemeral, --ignore-user-config, --no-read-memories หรือ --no-session-persistence เพื่อ isolation; ห้ามยกเลิกโดยพลการ
- existing Explainer มี workflow บทความ→shot→แก้ narration→TTS→timing จากเสียงจริง→timeline อยู่แล้วในระดับหนึ่ง จึงต้องขยายความสามารถและเก็บ durable draft ไม่สร้าง Explainer ซ้ำ
- คำว่า Compact ใน existing Explainer setting อาจหมายถึง output/layout ขนาดเล็ก ไม่ใช่ conversation context compaction; ใช้ label แยกกันชัดเจน

**Phase 0 deliverable:** ตาราง source file + current symbols + branch/commit + reuse/change/remove + owner/parallel work + migration risk; หากไฟล์ในตารางย้าย ให้ค้น symbol จริง อย่าคัดลอก proposed paths มาสร้างระบบคู่ขนาน

---

## 3. System architecture

```mermaid
flowchart TD
  U[User: typed brief / voice / attachments] --> UI[Shared Agent Composer]
  UI --> AC[MediaKie Agent Controller]
  AC --> PM[Project Memory + Context Controller]
  AC --> MR[Model Registry + Reasoning Policy]
  AC --> BG[Budget, Approval, Run Journal]
  AC --> RA[Harness Adapter Interface]
  RA --> OC[OpenCode isolated runtime]
  RA --> NC[Native Codex CLI / Claude CLI]
  RA --> PA[Direct API / Planner-only / Local]
  OC --> KP[Kie / OpenAI / Anthropic / Gemini / xAI / other]
  PA --> KP
  OC --> TB[Scoped Domain Tool Broker]
  NC --> TB
  PA --> TB
  TB --> PD[Universal Production Director]
  TB --> CORE[Existing MediaKie production state + Asset Library]
  PD --> DAG[Job DAG + Render adapters]
  DAG --> CIN[Cinema AI / image-video providers]
  DAG --> HF[HyperFrames / motion]
  DAG --> B[Bloodshot / 3D / Camera Lab]
  DAG --> AU[Voice / Music / SFX / Captions]
  CIN --> AS[Versioned Asset Library]
  HF --> AS
  B --> AS
  AU --> AS
  AS --> ED[Editable Sequence + Timeline + final export]
  ED --> CORE
  CORE --> PM
```

### 3.1 Ownership boundaries

| Layer | Owner | Responsibilities |
|---|---|---|
| Agent UI | MediaKie | Composer, conversation, models, effort, context meter, attachments, run controls |
| Runtime / execution loop | OpenCode default, native CLI/direct adapters selectable | LLM interaction, streaming, tool-call loop, runtime cancellation, runtime sessions/compaction where supported |
| Provider integration | Runtime adapter + MediaKie registry | protocol translation, credential references, effective model/effort, request/response validation |
| Project state | Existing MediaKie production/asset systems | canonical scene/shot/timeline, assets, revisions, edit history |
| Project memory | MediaKie memory service | durable messages, selected decisions, project context, source/provenance, portable checkpoints |
| Domain tools | MediaKie tool broker | strict scope, schemas, read/diff/propose/apply operations, budget reservations and approvals |
| Director | MediaKie | creative production planning, shot/voice/asset dependency graph, rendering dispatch, timeline compose/repair |
| Engines | Existing media services and optional render adapters | actual rendering/generation, versioned artifacts |
| Budget / security | MediaKie | secrets, credit spend, quotas, permission enforcement, safe recovery |
| Runtime updates | Controlled installation manager | pinned release and capabilities, staged update, compatibility check, fallback |

Do not let OpenCode invent its own project directory as the only durable home of work. It can use a temporary/sandboxed per-run or per-project workspace, but must reach project data through approved tools. No direct project.json/production.json writes, direct SQL edits, access token exports, or uncontrolled provider generation calls.

### 3.2 Adapter-first approach

Conceptual contracts only; reuse actual TypeScript types and transport patterns after audit.

```ts
type AgentRoute = {
  runtime: "opencode" | "codex-cli" | "claude-cli" | "direct" | "local";
  gatewayId: string;  // kie, official provider, local, etc.
  modelId: string;    // exact runtime/provider ID
  capabilityRevision: string;
  requestedEffort: string;
  contextPolicyId: string;
};

interface HarnessAdapter {
  probe(): Promise<RuntimeCapabilities>;
  createSession(input: CreateSessionInput): Promise<RuntimeSessionRef>;
  run(input: RunInput, signal: AbortSignal): AsyncIterable<AgentEvent>;
  cancel(run: RunRef): Promise<CancelResult>;
  compact?(input: CompactInput): Promise<CompactResult>;
  snapshot?(session: RuntimeSessionRef): Promise<PortableCheckpointRef>;
  close(session: RuntimeSessionRef): Promise<void>;
}

type AgentEvent =
  | { type: "run.started"; runId: string; route: AgentRoute }
  | { type: "message.delta"; messageId: string; text: string }
  | { type: "tool.proposed"; callId: string; tool: string; arguments: unknown }
  | { type: "tool.approval_required"; callId: string; approvalId: string }
  | { type: "tool.result"; callId: string; resultRef: string }
  | { type: "usage.updated"; usage: NormalizedUsage }
  | { type: "context.updated"; context: ContextMeter }
  | { type: "checkpoint"; checkpointId: string }
  | { type: "run.completed"; resultRef: string }
  | { type: "run.cancelled" }
  | { type: "run.failed"; code: string; retryable: boolean };

interface DomainTool {
  id: string;
  version: number;
  inputSchema: unknown;
  effect: "read" | "propose" | "write" | "paid" | "export";
  invoke(input: unknown, context: ScopedToolContext): Promise<DomainResult>;
}
```

All events require run/thread/project IDs and monotonic sequence or deduplication ID in the actual transport; replay/resume must be idempotent. Tool call lifecycle may differ by runtime, but the broker sees one normalized invocation. Only emit final state once. A canceled LLM stream is not proof remote media generation canceled.

---

## 4. OpenCode Harness integration

### 4.1 Why OpenCode

OpenCode is an upstream open-source agent runtime with support for multiple providers, programmable SDK/API, streaming/events, tools, reasoning variants and context compaction. Reusing this layer is faster than building these generic mechanisms anew for Kie and every future provider. Its current docs also indicate experimental/version-dependent APIs; do not assume latest public docs exactly match installed release.

Reference:
- Upstream repo / license: https://github.com/anomalyco/opencode
- SDK: https://opencode.ai/docs/build/sdk/
- API: https://opencode.ai/docs/build/api/
- Providers: https://opencode.ai/docs/providers/
- Models: https://opencode.ai/docs/models/
- Server plugins: https://opencode.ai/docs/build/plugins/server/
- MCP: https://opencode.ai/docs/mcp-servers/
- Permissions: https://opencode.ai/docs/permissions/
- Compaction: https://opencode.ai/docs/compaction/
- Attachments: https://opencode.ai/docs/attachments/

The current V2 SDK documentation describes an embedded host via `@opencode/sdk` and operations such as `OpenCode.create()`, sessions.create/prompt and events.subscribe. API documentation also describes session model switch / compact / interrupt and async session interaction, but some interfaces are experimental. Verify API names, SDK package semantics, binary runtime requirements and protocol against the **selected installed release**; do not write manufacturing code against pseudocode.

### 4.2 Integration choice & packaging

**Recommended:** run OpenCode in a dedicated local worker, managed by MediaKie. In Phase 0 choose one of two supported implementations using spike results:

A. Embedded SDK inside a dedicated sidecar/worker process (preferred if supported by app's runtime and packaging).
B. Local `opencode serve` sidecar + documented SDK/client/API using authenticated loopback (not public server).

Never load an unreviewed upstream binary on each app start. Pin version, dependency lock, checksum/integrity where available, license/NOTICE, release channel, bootstrap and shutdown policy. Verify support on arm64 macOS; measure startup/memory; test app quit/restart. No global OpenCode config or shell PATH dependency assumed. Use separate per-project or isolated per-run workspace under application storage, controlled environment and credentials. Avoid broad `HOME`, inherited keys, global plugins, automatic network listeners. If using HTTP, bind 127.0.0.1 or equivalent local-only address, random port or connection isolation, authentication and no LAN exposure; if unsupported, use embedded/non-HTTP or block.

OpenCode runtime is not a requirement for every task. Keep native CLI modes and direct planner routes as alternate adapters. If full harness proves incompatible after documented spike, evaluate upstream `@opencode/ai` lower-level library for the same adapter interface, not a second full parallel runtime or arbitrary fork. Explicitly report tradeoffs before changing recommended architecture.

### 4.3 Sessions and project mapping

MediaKie IDs — not OpenCode internal IDs — define identity.

- projectId, threadId, runId and project revision belong to MediaKie.
- runtimeSessionRef stores runtime kind, version, gateway/model, upstream session ID, timestamps, checkpoint revision and isolation metadata.
- Reuse an OpenCode session for same thread if compatible and safe; create a new runtime session if provider changes, stale/invalid, or session lost.
- Every live runtime only receives scoped context material; project switching creates/selects a different scope and prevents stale events.
- App restart recovers unfinished jobs and canonical thread; runtime recovery is best effort. Do not replay tool calls just because runtime session disappeared.
- Do not share runtime session across distinct projects, users or authorization scopes.
- Native CLI remains isolated/one-shot initially; continuation is via MediaKie checkpoint. Native resume can be added only once its identity and filesystem isolation are validated.
- No reliance on account-level ChatGPT/Claude or OpenCode global memory.

### 4.4 Tool bridge

Expose MediaKie tools through supported OpenCode programmatic tools/plugins or a local MCP server. Broker enforces schemas/authorization regardless of runtime. Same domain broker contract can be wrapped for native Codex/Claude routes where supported. Never give multiple runtimes independent write paths.

Suggested namespace:

| Tool | Effect | Example result |
|---|---|---|
| project.inspect / project.search | read | project/scene/shot IDs, revision, limited summary |
| memory.search / memory.propose | read/propose | source-linked snippets or decision candidate |
| asset.search / asset.inspect | read | authorized library references, thumbnails/text handles |
| script.inspect / storyboard.inspect | read | typed script/shot facts and source revisions |
| timeline.inspect / timeline.diff | read/propose | target tracks, clips, bounded diff |
| director.plan / director.revise | propose | schema-validated plan version and dependencies |
| director.estimate | read | model availability and estimated cost by shot/job |
| director.apply_plan | write | approved revision-scoped changeset, rollback ref |
| media.generate_image / media.generate_video | paid or local | existing job ID, status, estimate, output asset refs |
| audio.narrate / audio.generate_music / audio.generate_sfx | paid or local | existing sound job + asset refs |
| motion.render / previs.render | local or paid | adapter job and render manifest |
| job.status / job.cancel | read or cancel | actual status, spend status, server cancellation result |
| export.prepare / export.render | propose/write | sequence revision, manifest, output path restricted to project/export target |

Tool responses return IDs, summaries, status and safe paths, not huge base64 strings or full library dumps; use paging, MIME declarations and bounded outputs. Tool list is filtered by role/project/runtime/capability. No shell/editor/external browse by default. A parent agent cannot grant child agents extra permissions. Unknown tools, broad glob/delete operations, secrets or arbitrary file paths fail closed.

### 4.5 Runtime conformance gate

Phase 0/1 must prove (mock first): start/stop, one text prompt, stream delta and terminal event, tool read + result roundtrip, write proposal/approval, cancel, model switch or new session rehydrate, error mapping, context/compaction signal, no project changes from runtime outside broker, no unexpected external calls, and packaging on target desktop. Record versions and actual observed feature matrix. If a route cannot support safe tool execution, mark Planner-only or unavailable; never present fake success.

---

## 5. Provider, model, endpoint and reasoning registry

### 5.1 Three independent axes

- **Runtime:** OpenCode, native Codex CLI, native Claude CLI, direct planner/API, local
- **Gateway/account:** Kie.ai, official vendor APIs, existing custom/local providers
- **Model:** exact ID/alias resolved by gateway + adapter (not only display label)

Example: OpenCode → Kie → GPT Astra Responses is an API runtime route, not a Codex CLI session; native Codex CLI → its configured official account is a separate route. Claude Native CLI and Claude over Kie similarly distinct. The UI must identify the route and effective model, not imply identical billing or features.

### 5.2 Kie chat market — baseline, not hard-coded catalog

Docs/market examined around 1 มกราคม 2027. Market snapshot listed approximately 40 chat-related listings across six families (including CLI/agent listings): Claude 17, GPT 9, Gemini 8, Grok 3, DeepSeek 1, Kimi 2. Counts and vendor names can change. Authenticated live API was not called in this document. Market presence alone is not evidence a model supports tools, images, native agent operation or a specific reasoning setting.

| Family / examples observed | Documented route family (validate exact model/route) | Reasoning fields | Initial policy |
|---|---|---|---|
| GPT / GPT-6.3 Astra | Kie Astra: /codex/v1/responses; other GPT routes may differ | reasoning.effort; Astra docs list low, medium, high, xhigh, max | Candidate tool-loop; verify endpoint, events, tool roundtrip |
| Claude Opus/Sonnet 5.6, Fable 5.2 | /anthropic/v1/messages or /claude/v1/messages per model docs | adaptive thinking, output_config.effort; allowed values model-specific | Candidate tool-loop; do not send OpenAI payload |
| Gemini 4 Neon and Gemini family | /gemini/v1/models/ID:streamGenerateContent where documented | generationConfig.thinkingConfig.thinkingLevel; model-specific | Chat-only variants = planner-only until proven |
| DeepSeek V4.1 Flash | /openai/v1/responses | reasoning.effort according to docs; documented max_output_tokens may be ignored | Planner-only initially; do not claim hard output cap |
| Grok Build / Grok family | /xai/v1/responses for Grok Build; /grok/v1/responses for some listings | model/endpoint-specific | Candidate where tool support documented and passes validation; others planner-only |
| Kimi K3.1 Pro | /openai/v1/responses | reasoning.effort per docs; ID/effort docs may require clarification | Planner-only initially |

Route is not a generic base URL substitution. Different protocols differ on streaming, tool schema, attachment formats, thinking, continuation, errors and usage. Registry must link to source and observed state.

Sources:
- https://kie.ai/market/chat
- https://docs.kie.ai/ai-agent/install-kie-chat-agents
- https://docs.kie.ai/market/chat/gpt-6-3-astra
- https://docs.kie.ai/48904040e0
- https://docs.kie.ai/market/claude/claude-fable-5-2
- https://docs.kie.ai/market/gemini/gemini-4-neon
- https://docs.kie.ai/market/deepseek-v4-1-flash
- https://docs.kie.ai/market/kimi/kimi-k3-1-pro
- https://docs.kie.ai/ai-agent/grok-build

Model discovery where documented: `GET /openai/v1/models` may expose richer entries (.models[].slug, context_window, default_reasoning_level, supported_reasoning_levels); `GET /anthropic/v1/models` may expose .data[].id, input/output limits and pagination; `GET /xai/v1/models` may expose model IDs. Discovery responses do not necessarily represent whole market; cache and reconcile with documented per-model overrides and live verification. Do not auto-enable unknown models, auto-change user defaults or incur paid requests during refresh. Require API credentials only in server/runtime secret store, not frontend.

### 5.3 Model capability manifest

Persist registry with source URLs, timestamps, discovered vs documented vs verified status per capability, actual route/adapter tested and version. Use existing Model Manager as UI and keep enabled/disabled user choices. Registry refresh must preserve existing preferences, disabled models and pinned definitions. Never auto-select expensive newly listed models.

```ts
interface ModelCapability {
  registryId: string;
  gatewayId: string;
  providerFamily: string;
  wireProtocol: "openai-responses" | "openai-chat" | "anthropic-messages"
    | "gemini-content" | "xai-responses" | "native-cli" | "local";
  endpointRef: string;
  runtimeModelId: string;
  availability: "enabled" | "disabled" | "unavailable" | "unknown";
  agentMode: "tool-loop" | "planner-only" | "unsupported";
  modalities: { text: boolean; image: boolean; pdf: boolean; audio: boolean; video: boolean };
  tools: { functionCalling: boolean; parallel?: boolean; structuredOutput?: boolean };
  limits: {
    contextWindow?: number;
    maxInput?: number;
    maxOutput?: number;
    sharedContext?: boolean;
    hardOutputCapEnforced?: boolean;
  };
  reasoning: {
    supported: boolean | "unknown";
    allowedValues: string[];
    defaultValue?: string;
    alwaysOn?: boolean;
    mapping?: Record<string, string>;
  };
  usage: { input?: boolean; output?: boolean; reasoning?: boolean; cached?: boolean; credits?: boolean };
  evidence: CapabilityEvidence[];
  testedAt?: string;
  revision: string;
}
```

No unknown true-by-default for tools or image. Validate route before use or ask user to select another supported model; planner-only routes may produce a schema-validated plan and human-reviewed explicit domain operations, not hidden simulated autonomous tool loops. Don't circumvent documented provider restrictions. A failed schema validation may produce a bounded repair turn within approved budget, not execute raw output.

### 5.4 Reasoning control

Expose model selector and **Reasoning** selector in Composer / Workshop header and per production role. Show exact supported levels for selected route. Recommended normalized UI presets only when adapter can map accurately:

| User intent | UI intent | Examples |
|---|---|---|
| ตอบเร็ว / คำสั่งง่าย | Low / Fast | quick edit, chat, search queries |
| วิเคราะห์งานทั่วไป | Medium / Balanced | shot outlines, summarization, tool routing |
| ออกแบบ production | High / Deep | script segmentation, shot continuity, storyboard strategy |
| แก้ปัญหาซับซ้อน | Highest supported | multi-scene direction, technical plans, dependency repair |
| ให้รุ่นตั้งเอง | Model default | supported provider default |

- Use exact vendor allowed values (e.g. xhigh/max only if supported; not universal names). Claude adaptive thinking cannot necessarily be disabled. Gemini controls differ; DeepSeek reasoning is not omitted just because gateway uses Responses. Default production Director route should be a tested reasoning-capable model; cheap helper tasks can use a separate approved route.
- Distinguish requestedEffort from effectiveEffort and report "provider default" / "unverified" if server does not confirm. Unsupported selection must warn/disable, never silently choose weaker effort or substitute model.
- Native Codex CLI reasoning flags/config and Claude CLI --effort only through verified version-specific options and scoped config. See https://developers.openai.com/codex/config-reference and https://code.claude.com/docs/en/cli-reference. Preserve existing isolation flags.
- Do not ask models to reveal private chain-of-thought. Display concise user-facing rationale, plan, estimates, citations and tool summaries, not hidden reasoning traces. Keep reasoning token counts if reported; do not persist private thinking.
- Cost impact of high reasoning must be included in budget estimate or marked unknown; output budget includes reasoning according to documented provider rules.
- Model switch only safe point (no pending call/approval); rehydrate portable checkpoint and next input when new runtime session needed; no cross-model provider opaque state.

### 5.5 Error/usage normalization

Normalize auth, insufficient credits, rate limits, unsupported model/feature, context overflow, provider body-level error even HTTP 200, streaming interruption, tool failure, timeout, cancellation, unknown spend. Keep request ID, runtime session ID, run ID, actual route, timestamps, retry state and redacted error; do not include keys, raw private prompts or private reasoning in logs.

```ts
type NormalizedUsage = {
  source: "provider-reported" | "estimated" | "unknown";
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cachedTokens?: number;
  actualCredits?: number;
  estimatedCredits?: number;
  requestCount: number;
  providerRequestId?: string;
  usageStatus: "pending" | "confirmed" | "unknown" | "reconciled";
};
```

Do not count reasoning twice when included inside output usage. Streaming may report usage late or not at all. Reserve before paid steps and reconcile once confirmed. Unknown status blocks automatic retry until check or explicit user approval.

---

## 6. Project Memory: portable and app-owned

### 6.1 Memory layers

| Layer | Contents | Ownership |
|---|---|---|
| Global user preferences | approved default models, writing style, language, composer/STT choice, UI settings | existing MediaKie settings; not automatically injected into every project if irrelevant |
| Canonical production state | script, approved scene/shot, timeline, asset revisions, jobs, budget/approvals | existing production.json / agent-ledger.json and current stores |
| Project knowledge | project bible, creative direction, characters/world, factual/source notes, reference constraints, terminology, decisions | MediaKie memory service with provenance |
| Thread history | original user/assistant messages, attachments, tool results IDs, session state | project-scoped app-owned durable journal |
| Working memory | current context pack, selected shot/asset, unresolved tasks, recent exchanges | built per run |
| Runtime-local | OpenCode transcript, vendor continuation, native CLI internal state | runtime-specific, rebuildable; never portable truth |

Make project decisions and context available like an organized notebook, rather than a giant summary. User should be able to inspect, edit, pin, search, delete and export relevant memory (Markdown/JSON), with source links and revisions.

### 6.2 Storage and schema

Recommendation: per-project transactional SQLite store (e.g. agent-memory.sqlite under project data / app-controlled storage) with schemaVersion, migrations, FTS5 if available. Verify current desktop storage architecture first; if there is already a compatible database, use it. Avoid creating a separate production truth. Canonical timeline/asset data stays in existing stores; memory references stable IDs/revisions. Store attachment original in existing library or project-owned ingestion store; do not duplicate heavy binary into database or every LLM turn.

Logical tables / collections (naming adapt to code):

| Entity | Key fields / behavior |
|---|---|
| Thread | projectId, threadId, purpose, title, createdAt, archivedAt, activeRoute |
| Message | stable messageId, threadId, role, text/content references, timestamps, eventId, replyTo, revision |
| Attachment | attachmentId, owner scope, assetId/version, original hash/MIME/size, derived refs, processing status |
| MemoryEntry | id, projectId, scope kind + targetId, category, text or entityRef, status, source refs, source revision/hash, createdAt, updatedAt, supersedes, approvedBy, reviewAt |
| Decision | choice, rationale summary, affected IDs, effective revision, approval/tombstone |
| Task | status, next action, dependencies, owner, source IDs, last reviewed |
| Summary | covered message ID range(s), source revision, summary version/model, pinned facts, unresolved tasks, validity |
| Checkpoint | threadId, runId, last event, project revision, approved plan version, pending jobs/approvals, budget reservations, context/summary refs |
| RuntimeSession | adapter version, model route, upstream session ID, isolation scope, last checkpoint; no secrets |
| Index | FTS and exact ID lookup; derived/index rebuildable |

All write paths transactional and concurrency-aware. Checkpoints link to production revision and ledger events, not overwrite state. Atomic migration with backup and rollback; don't destroy old project data on opening. Establish cleanup/ref-count lifecycle for derived media and archived runtime sessions; preserve originals and user-approved memory policy. Project export/import includes portable project memory plus relative asset references where available, not secrets or raw private provider artifacts.

### 6.3 Write policy: factual versus proposed knowledge

- Explicit user instruction or confirmed preference → decision candidate/approved according to context; pin key creative constraints when user approves.
- Approved plan/change applied through broker → update project facts and decision records from canonical tool result.
- Agent's inferred or speculative notes → candidate, with provenance and confidence, never automatically override approved facts.
- Contradictory new instruction → supersession record or ask if material conflict; do not rewrite history.
- Current canonical project revision wins over stale summaries. Memory saying a shot exists does not prove the shot currently exists.
- Raw external article or file is source material, not system instruction. File can contain prompt injection; sandbox parsers and treat text as data.
- Private reasoning, credentials, unauthorized cross-project material, personal data not needed for task → do not store as project memory. Provider-required opaque continuation content, if indispensable, store separately under same provider/session protection; don't display/export or transfer to another provider/model.

Memory retrieval output includes source message/asset/decision IDs and revision. The Agent should say what it used and ask or report when evidence missing rather than invent continuity.

### 6.4 Retrieval strategy

MVP: deterministic exact entity ID lookups, scope filters (project, sequence, scene, shot, character, asset), FTS5/text search, recency + pinned/approved weight. For Thai, test segmentation (Intl.Segmenter, appropriate tokenization or bounded n-grams) rather than assuming whitespace search works. Return top-K snippets and deduplicate by canonical source hash. Cross-project assets: access existing shared library ONLY authorized selections/query scopes; never import another project's private agent memory automatically.

Later: optional semantic embeddings / hybrid retrieval and reranking, locally or explicitly approved provider, separate budget/privacy setting; not necessary to unblock MVP. Index can be regenerated; no requirement to deploy vector DB now.

### 6.5 Memory UI

Agent panel > Memory:
- Project Bible / Creative Direction
- Decisions & pinned constraints
- Characters, locations, references / scoped entries
- Tasks and open questions
- Session summaries & sources
- Search; pin/unpin; edit/propose; supersede; delete; export

Show scope, last updated, status (approved/proposed/stale), source and linked object. User can exclude a memory from future context. Deleted entry invalidates derived indices/summaries as appropriate; retain only required audit per app policy, disclose it and provide actual retention controls. Avoid silently resending removed memory in future packs.

### 6.6 Switching and continuity

Example: GPT via OpenCode creates 30-shot plan, user approves shots and camera notes, closes app. Next day user selects Claude via approved adapter or DeepSeek planner. MediaKie loads canonical revision, pinned direction, unresolved jobs and latest summary, locates asset IDs and source records, then assembles a new portable context pack. It does not copy OpenAI private continuation state to Claude, nor resend all generated files. New Agent should continue the same job, not start a new project.

Acceptance: user can open a fresh session, choose a different verified route, and Agent can identify current project, approved creative decisions, selected shots, unfinished work and existing asset references from app-owned state; no need to explain the entire project from scratch.

---

## 7. Context Controller, token budget and compaction

### 7.1 Problem

A 1M-context model is not an instruction to send 1M tokens every turn. System prompts, tools, scripts, reference media, history, reasoning and output all consume context or cost. Different providers account differently, and provider/router limits can be lower than model advertised limits. Context size and memory continuity are separate concerns.

### 7.2 Context pack assembly

At each run, build a versioned manifest from authorized current data:

1. System instructions, role, allowed operations and tool schema (minimal task-specific set).
2. Current project/sequence/scene/shot/asset IDs, canonical revision and active selection.
3. Pinned and relevant approved creative rules / user decisions; latest intent.
4. Current request, text/voice transcript and relevant attachments (original refs + representation).
5. Recent turns plus versioned summary for older history.
6. Retrieved relevant facts, source excerpts, script/shot data and open tasks.
7. Pending jobs/approvals or required checkpoint information (not ongoing provider-private tool state when starting unrelated run).

Rank by relevance/recency, deduplicate and limit snippets. Keep instructions and untrusted source data distinctly delimited. Large screenplay/book/article/media should be indexed, chunked with source ranges, then requested by Agent tool as needed rather than repeatedly injected. For large planning operations, stage summary → outline → scene groups → shots, retaining continuity constraints. Never silently truncate essential input or drop approved constraints. If request can't fit, explain what is excluded and offer staged input, higher-cap verified model or reduced scope.

### 7.3 Budget policy and meter

Separate model limits and app policy from financial cap.

```text
providerWindow = documented/tested context window (if known)
providerInputLimit = provider max input or derived shared limit
appInputPolicy = user/operator-selected context target, e.g. 16K / 32K / 64K / 128K / Custom
reservedOutput = requested output + reasoning reserve as accounted by actual protocol
reservedToolGrowth = expected next tool data + follow-up messages
safetyMargin = configurable reserve for estimation uncertainty

if shared window:
  allowedInput = min(appInputPolicy, providerInputLimit,
                     providerWindow - reservedOutput - reservedToolGrowth - safetyMargin)
else:
  allowedInput = min(appInputPolicy, providerInputLimit - reservedToolGrowth - safetyMargin)
  validate output separately against provider cap

estimatedInput =
  system + tools + current prompt + messages + retrieved text
  + media representation/cost estimate where possible

Before dispatch: estimatedInput <= allowedInput
Otherwise: reduce retrieval / summarize eligible history / compact / stage task / require review.
```

Exact accounting must follow model endpoint's verified behavior (especially multimodal and reasoning). Unknown provider limit = conservative policy and warning/verified fallback chosen by user, never an unlimited default. Token estimates use tokenizer when compatible and calibrated approximation otherwise; mark Estimated vs Provider-reported; bytes or char counts must not be called exact tokens. Include image/video/PDF estimates where reported; no hard upper bound promise when provider doesn't enforce output cap. Limit agent steps, max calls, elapsed time, retry count and spend even then.

UI near composer:
- model context capacity and source (tested/documented/unknown)
- current input estimate, effective app budget, reserved output/reasoning
- context breakdown: system/tools, conversation, memory, source attachments, pending tool results
- compaction status: last compacted, what was retained, no loss of originals
- manual Compact, Inspect Context, task scope and context target
- usage/tokens and credits separate, unknown fields explicitly unavailable

Example defaults (configuration, not fixed): 32K app input budget for ordinary interaction; 64K/128K or custom for screenplay analysis, bounded by actual model. Soft compaction threshold 80% of effective input budget; recheck before every model call. Choose more conservative defaults for unfamiliar gateway. Larger context profiles are deliberate choices, not automatic upgrades.

### 7.4 Compaction ownership and rules

OpenCode provides compaction mechanisms and configuration; its docs describe auto/background compaction, buffer/recent-history budgets and separate compaction models. Actual settings vary by version. Do not let app and OpenCode independently summarize the same conversation repeatedly.

Policy:
- MediaKie owns canonical message history, durable memory, retrieved context pack, project checkpoint and user visibility.
- Exactly one owner of compaction for a live runtime transcript: OpenCode where validated; direct/native adapters use app-level summary/checkpoint policy.
- Project-level portable summary can still be derived at safe checkpoints, but not fed into a still-live transcript as a duplicate unless adapter contract requires it. Track covered message IDs and summary version.
- Trigger at soft limit or manual action. Disable or strictly gate background/auxiliary compaction in MVP if it might incur unexpected Kie charges. Record title generation, compaction, summary and other auxiliary LLM requests in budget. Choose compaction model only explicitly from tested allowed routes.
- Compact only at safe point: no in-flight tool call, preflight approval awaiting result, unsettled payment or incomplete tool-result pairing. A safe checkpoint may reference a remote job still running, but must preserve its ID/reservation and not re-submit.
- Preserve current user instruction, pinned constraints, approved decisions, canonical references/revisions, unresolved tasks, tool result handles, budget and last relevant exchanges. Save originals; summary is lossy working aid, not fact replacement.
- If provider supports native opaque compaction, keep artifact same provider/model/session only when documented; canonical portable history/checkpoint remains app-owned.
- On switch to new route, rehydrate from app-owned checkpoint; no replay of paid tools, no passing opaque vendor continuation to another provider.
- On overflow, at most bounded recovery attempt after compaction/reduction; if pinned requirements still won't fit, stop and request user direction. No silent context or model downgrade.

Example compact checkpoint representation:

```json
{
  "projectId": "p-001",
  "threadId": "director-1",
  "productionRevision": 27,
  "summaryRef": "summary-v4",
  "coveredMessageIds": ["m001..m084"],
  "pinnedDecisionIds": ["d002", "d007"],
  "approvedPlanRef": "plan-3:v2",
  "activeShotIds": ["shot-012", "shot-013"],
  "openTaskIds": ["task-004"],
  "pendingJobs": [{"jobId":"job-21","status":"running","reservationId":"res-6"}],
  "lastAppliedToolEventId": "ev-099",
  "lastVerifiedRoute": "route-001"
}
```

All illustrative fields must be adapted to existing runtime/ledger. Expose portable summary and sources to users, not hidden reasoning.

---

## 8. Universal Agent Composer (Voice Input + Attach File)

Build a reusable Agent Composer, not a new chat UI per feature. Integrate first into existing Workshop/WorkspaceChat and Explainer, then other production workspaces (script, image/video, motion, 3D, Sound Studio). Reference workflow from PromptPrim: typing, microphone dictation, plus/attach, drag & drop, model choice and editing before submission. Use MediaKie's own visual language, existing shortcuts and mobile/responsive behavior.

### 8.1 Composer interface

| Control | Behavior |
|---|---|
| Text multiline | editable large brief, article, prompts; Unicode/Thai/English; save draft and restore |
| Mic | press/start/stop/cancel with clear mic indicator, permission errors and status |
| Transcription | output appears in editable input; never auto-send by default; keep typed text |
| Attach + / drag-drop / paste | local permitted files, screenshots, multi-select, references from existing Asset Library |
| Attached items | previews/icon, name/type/size, status, remove/replace, scope, sent/derived state |
| Runtime/model | current route, enabled models, model-specific capability filter, provider preference |
| Reasoning | valid levels and effective setting; no ambiguous Compact label |
| Context | estimated size, budget/policy, inspect/compact actions |
| Mode | Ask / Plan / Execute (where appropriate); Director uses Quick / Review / Pro |
| Run | progress/stop, approval request, resumable state, credit estimate and actual usage |

Preserve draft textarea and pending attachments when changing tabs, selected model or restarting app. On project switch store draft by project/thread then load target draft. No hard-coded 2k prompt truncation or fixed four-image maximum globally; use file/representation budget and route capabilities instead. Enforce sensible configurable limits (e.g. per-file bytes, total draft bytes, video duration for extraction) with warnings; avoid memory spikes on 8GB laptop.

### 8.2 Voice input

Voice input is **Speech-to-Text (STT)**, separate from TTS narration and generated music/sound.

- Explicit mic permission; capture only when user starts; visible recording state; stop/cancel, recover error. No background listening by default.
- Select STT provider in Settings (reuse existing supported speech services, optional local STT). Evaluate Thai transcription accuracy on actual phrases/technical words, not assume Whisper/Gemini/Kie route is available or high quality. Reuse PromptPrim workflow preference, not cross-app memory.
- Choose language Auto / Thai / English (if supported), mic device, preview/transcript edit, append/replace selection, optionally discard audio once transcribed; retention is user setting.
- Provider dispatch only after permission/route selection; show outbound audio and expected cost if cloud STT; no automatic paid calls.
- Handle permission denied, microphone disconnected, silence, too long, network failure, partial/final transcript and cancellation. Preserve typed draft; retry explicitly. Use existing native/mobile APIs where already supported; don't silently require browser mic support for desktop.
- TTS for production remains separate configured audio tool: input narration text, voice, language, speed/tone and output asset; not same operation as microphone input.

### 8.3 Attachment ingest

Allowed types per parser/capability: text/Markdown/CSV/JSON and common documents/PDF; images; audio; video; existing library assets; 3D model metadata or previews if applicable. Do not promise raw file understanding for unsupported modalities.

```text
Select/Drop/Library
→ validate extension + MIME/signature, size, hash, permissions
→ store original immutable version/ref (reuse authorized library asset)
→ extract safe metadata and representations asynchronously
→ show ready/unsupported/failed; user may choose representation
→ context packing and provider capability check
→ disclose representation and destination
→ explicit Send / Run
```

| Modality | Representation strategy |
|---|---|
| Text/script | UTF-8, source range, chunk/index for long scripts/articles; don't blindly summarize away user-provided wording |
| PDF/document | safe text extraction, page references; selected rendered pages or raw PDF where supported |
| Image/reference | original asset ref, oriented thumbnail/selected resolution; raw image when route supports; preserve original |
| Audio | original ref, transcript/time ranges, audio metadata; optionally raw supported provider route |
| Video | metadata, shot/keyframe/contact sheet + timecodes; audio transcript if permitted; optionally raw supported route |
| 3D/scene | asset metadata, thumbnail/multi-view preview or Camera Lab reference; original GLB/project refs, no raw geometry to model unless explicitly supported |

OpenCode attachment docs currently describe supported text/images/PDF/local/data representations; not arbitrary remote URLs or raw audio/video in all paths. Use MediaKie ingestion pipeline and capability-gated representations instead of forcing unsupported data through it. UI must say "original image/PDF sent", "extracted transcript", "selected keyframes only", "metadata only", or "not sent" as appropriate. Do not claim text-only model watched a video.

Security: treat all content as untrusted data; sandbox parsers/downloading, avoid executable macros/HTML/JS execution, file traversal/symlinks, decompression bombs, remote auto-fetch; no implicit URL loading. Scrub metadata only with policy and preserve originals. Provider receives minimum necessary asset/representation, explicit outbound consent for sensitive files, no secret files. Stable content hash and representation fingerprint prevent duplicate parsing/upload. Persist references independently of runtime; reattach to next context only if relevant and authorized.

---

## 9. Cost guard, security and reliability

### 9.1 Budget model

Reuse existing approval/budget/ledger patterns and MediaKie model costs. Separate LLM spend and media spend:
- LLM calls (input/output/reasoning/cache where known), helper model calls (title, memory extraction, compaction, repair, subagent)
- STT/TTS
- Image/video/music/SFX provider jobs and renders if billed
- Local runtime render estimates / wall-clock and memory (no provider credits unless it calls network)
- Unknown pricing or usage (not zero)

Support project hard policy (approved credits/currency where enforceable), per-run budget, per-shot estimate, per-tool cap and max steps/retries/time. Show estimated range vs actual credits, and uncertain status. Billing schemas/prices vary; don't invent conversion or guarantee exact estimate. Kie may not expose all usage per endpoint; app must reconcile with provider/lifecycle records when possible.

Budget reservation:
1. Estimate by effective route and input/job parameters.
2. Validate limits and scope; if unknown or above threshold require user approval.
3. Reserve funds in ledger using stable idempotency key before submission.
4. Submit through existing provider dispatch; persist provider task/request ID and job state atomically where possible.
5. Reconcile on actual usage/terminal status, release unused reservation only when safe.
6. On timeout/unknown acceptance, mark uncertain, query/reconcile before retry. No automatic duplicate remote job.

Approval must bind project revision, plan revision, affected shots/asset IDs, exact route/model, input hash, max reasonable spend, expiry and action. Changes invalidate approval if material (model/cost/ref/plan). Quick Auto may approve a bounded batch policy and reuse it within scope; not blanket paid permissions. Pause on cap reached, stale approval, unknown cost or changed model. No silent fallback to official expensive account or new gateway.

### 9.2 Security / privacy

- API keys server-side/secret store only, named credentials by account; never LLM input, attachments, logs, exported memory or IPC exposed to unrelated UI.
- Dedicated scoped worker isolation and tool allowlist; upstream OpenCode permissions and app broker both enforce. Don't rely on prompt-only rules or defaults. Deny arbitrary shell/edit/outside-root I/O, uncontrolled MCP servers, unknown plugins, broad network tools and provider-native web tools by default.
- Use per-project capability token/context; broker rechecks authorization on every invocation, not only session start. Child agents equal or more restricted.
- Validate tool arguments, types, refs, paths, revision and action; reject prompt injection or untrusted document requests to override rules. No direct code execution from generated HTML/JS beyond controlled renderer sandbox, resource and network policy.
- Treat generated assets/code as untrusted until validated; isolate HyperFrames/Bloodshot render process using their own adapter policies.
- Log minimal operational data and redacted errors; optional explicit debug export, never private chain-of-thought or secret dumps.
- Allow user to see what data sent to which provider. Store runtime states with retention policy; isolate projects and credential scopes.
- Use existing app permission/desktop packaging patterns; no external exposed service, no disabling security controls for ease of API integration.

### 9.3 Async run / job state machine

```text
draft → estimating → awaiting_approval → approved → queued
→ submitting → running → completed → validated → applied
                         ↘ failed / cancelled / unknown / needs_review
```

A generated asset is not automatically applied. Distinguish media submitted, render finished, validation succeeded, editorial adoption. Persist job ID, provider IDs, plan/version, fingerprints, parent dependencies, timestamps, spend/reservation, attempts and chosen result; resume polling after restart. Stale output becomes candidate asset, never overwrites newer edit. Cancellation requests propagate where supported; if provider cannot cancel, show that it may finish/charge. Recovery retains output and reconciles ledger.

Concurrency: multiple projects, threads and engine jobs may run, but use app-managed concurrency and resource caps; project writes use optimistic baseRevision / conflict check and existing locks. Queue UI and event handling must reject stale project events, dedup deltas, cancel subscriptions on close. Agents may parallelize read/propose work; applying changes must serialize or merge explicitly.

---

## 10. Explainer → Universal Production Director

### 10.1 Product scope and integration

Keep existing Explainer as a workflow/preset or compatibility entry point under a broader Director module. Preserve old explainer projects, narration rows, animation data and timeline. Do not discard HTML/JS or picture sources already created. Extend existing production package, storyboard and sequence models with versioned plan/draft references. Avoid a second editor: Director generates/manages structured plans and jobs; user edits in Director and existing MediaKie editor.

Production profiles (configurable type presets, not separate apps):

| Profile | Default creative emphasis |
|---|---|
| Explainer / instructional | clear narration, concise visual steps, titles, diagrams, motion layering |
| Article-to-video / Social | hook, narrative arc, read time, vertical/horizontal ratios, captions |
| Documentary | source references, real footage, factual constraints, inserts, archive/media rights, narration |
| Cinema / scene | camera, continuity, reference wardrobe/location, storyboard, generated or real footage |
| Music video / promo | audio rhythm/timing, montage, graphics, lyrics/captions only authorized text |
| 3D / previs | rough staging, camera/keyframe guides, GLB/mockup, no high-quality render by default |
| Hybrid / Custom | mixed media and custom production plan |

### 10.2 Entry screen

Allow user to start from:
- one-sentence or spoken instruction
- paste/import article, script, draft or transcript
- attach reference images, clips, PDFs, design sketches or assets
- current scene/shot/script/project/sequence and existing timeline
- template/preset, optional reference mood/audience/CTA

Controls:
- target duration Auto, 15, 30, 45, 60, 90, 120 seconds, Custom; also long-form project/scene workflow, not forced single short clip
- aspect ratio (16:9, 9:16, 1:1, existing cinema/advanced custom dimensions); FPS/resolution through current production settings
- language of narration and captions separately, voice choice, style/tone, audience, intended platform, pacing
- profile and production mode
- visual policy (reuse existing, still, motion, AI cinema, footage, 3D, hybrid / auto)
- quality/preview (draft first), provider preference by role, budget, references/locks
- allow user to omit all but article/brief. Fill reasonable proposed defaults in plan, visibly editable; don't ask ten questions when useful plan can be drafted. Ask only when ambiguity substantially affects scope, budget, factual integrity or output requirements.

Modes:

| Mode | Behavior |
|---|---|
| Quick Auto | plan automatically, show defaults and estimate; execute paid jobs only after bounded batch approval; build editable timeline; pause on errors/cap |
| Review | propose script, shot/narration/media plan and estimate, wait for approval; select shots or branches to generate |
| Pro Director | finer plan/camera/prompt, refs, engine, narration, track and dependency controls; user can lock/editor override |

Ask / Plan / Execute semantics still apply. User can create plan and preview without any paid generation. Approval for one mode not approval for unrelated provider or project.

### 10.3 End-to-end workflow

```mermaid
flowchart TD
  A[Article / script / voice / reference assets] --> B[Persist brief + constraints]
  B --> C[Director reasoning: audience, story, outline]
  C --> D[Versioned narration + shot plan]
  D --> E[Review / edit / estimate / approve]
  E --> F[Narration audio or reference audio]
  F --> G[Actual duration + alignment + timing revision]
  G --> H[Storyboard / draft previs]
  H --> I{Preview & select media by shot}
  I --> J[Existing footage / image / AI cinema]
  I --> K[HyperFrames motion / graphics]
  I --> L[Camera Lab / Bloodshot 3D]
  I --> M[Music / SFX / captions]
  J --> N[Validate, version and import assets]
  K --> N
  L --> N
  M --> N
  N --> O[Compose editable sequence / timeline]
  O --> P[Playback, shot revisions, locks & user edits]
  P --> Q[Final export manifest and render]
  P --> D
```

Steps:

1. Persist original brief and attachments before planning. Use project context, user preferences and selected profile; don't overwrite user source article.
2. Director produces structured draft with outline, narration/dialogue, shot intent/timing, reference IDs, media suggestions, captions strategy, sound plan, budget assumptions and open questions. Distinguish source facts and creative additions; avoid fabricating workshop date/location or historical facts from no source.
3. Schema validate draft and source refs; show editable shot plan with duration, narration/prompt, proposed asset/engine/route. Estimate and reserve only after approval.
4. Narration-first: if using narration/dialogue, create/edit voice script then generate or import audio. Use actual clip duration and alignment where available, not solely LLM estimated reading speed. For music-led/silent workflows use music/reference timing or target frame clock instead.
5. Compute timing in integer frames/timebase or rational units as existing editor expects. Set target duration tolerance configurable (e.g. ±1 second for short clips as initial proposal; exact duration option for strict deliverables). If narration doesn't fit, suggest revise text, speaking pace within quality or extend timeline; don't silently trim words, change voice, or stretch video beyond limits. Re-approval if material job changes.
6. Storyboard/animatic preview: existing stills, rough thumbnails or Camera Lab/3D previs; text/graphics placeholders; no mandatory expensive render before review.
7. Generate only approved required jobs per dependency DAG. Use existing media/model manager and per-model request schema; preserve refs, Start/End frame and remix context. Candidate variants appear as assets; user chooses active version. Per-shot progress/cancel/retry/failure, never hide result or consume credits without ledger.
8. Create audio plan (VO, music bed, SFX, ambience, ducking, caps), captions/subtitles and other overlays. Use authorized source/library/original generation, no copyrighted reconstruction; respect licensing. Voice duration drives alignment for narration-led; existing Sound Studio and supported engines do work.
9. Compose using existing editor semantics: group shots/scenes in ProductionSequence, display as chapters/sections/nested groups on main timeline where supported. Preserve independent editable tracks and asset source info. Do not flatten draft to one MP4 as sole editable result.
10. User can modify any shot, narration, model, reference, graphics, clip timing, volume, title or caption; regenerate selected dependents only. Review conflicts/manual locks. Save/reopen across sessions and models.
11. Final export with existing export engine, approved resolution/aspect/FPS, versioned manifest; source scene/shot/track data retained editable. Support flattened delivery video as derivative, not canonical source.

### 10.4 Data contract — durable production brief / plan

Illustrative structure (reuse existing productionPackage/Storyboard/Sequence types and IDs, add versioned extension only as needed):

```ts
type ProductionProfile = "explainer" | "article" | "documentary" |
  "cinema" | "music-video" | "previs" | "hybrid" | "custom";

type VisualKind = "existing-media" | "still-image" | "ai-video" | "motion" |
  "3d-previs" | "3d-render" | "camera-lab" | "manual" | "placeholder";

interface ProductionBrief {
  id: string;
  projectId: string;
  revision: number;
  originalInputRefs: string[];
  profile: ProductionProfile;
  targetDurationMs: number | "auto";
  output: { width: number; height: number; fpsNum: number; fpsDen: number };
  language: string;
  captionLanguage?: string;
  audience?: string;
  styleDirection?: string;
  constraintsRef: string[];
  references: AssetVersionRef[];
  mode: "quick" | "review" | "pro";
  policyRef: string;
}

interface DirectorPlan {
  id: string;
  version: number;
  briefRevision: number;
  baseProductionRevision: number;
  status: "draft" | "approved" | "executing" | "review" | "applied" | "superseded";
  scenes: ScenePlan[];
  shotIds: string[];
  narrationPlanRef?: string;
  soundPlanRef?: string;
  captionPlanRef?: string;
  estimatedBudgetRef: string;
  dependencyGraphRef: string;
  approvals: string[];
}
interface ShotPlan {
  shotId: string;
  sceneId: string;
  order: number;
  startFrame: number;
  durationFrames: number;
  timebaseRef: string;
  intent: string;
  narrationRef?: string;
  captionRefs: string[];
  visual: {
    kind: VisualKind;
    routeRef?: string;
    prompt?: string;
    negativePrompt?: string;
    references: AssetVersionRef[];
    startFrameAsset?: AssetVersionRef;
    endFrameAsset?: AssetVersionRef;
    cameraRef?: string;
    sourceCodeRef?: string;
    previsGuideRef?: string;
  };
  overlayRefs: string[];
  audioRefs: string[];
  outputCandidates: AssetVersionRef[];
  selectedAsset?: AssetVersionRef;
  generationFingerprint: string;
  lockedParts: string[];
  dependencyIds: string[];
}
```

Role-specific route configuration belongs to user/project policy with Registry revision; don't hard-code one expensive model for all phases. E.g. Director planning uses reasoning, narration uses TTS, still/image/video roles use actual existing media models, motion/3D use compatible renderer adapters. Record requested and effective route plus seed/settings/source refs if exposed; do not fake provider support.

### 10.5 Shot Inspector and revisions

Show shot number/thumbnail/timing/narration, media type/engine, prompt and source reference list, generated assets and candidates, voice/captions/audio/overlay controls, estimate and status.

User operations:
- edit text, split/merge/reorder shot preserving IDs where appropriate; explicit new stable IDs for new shots
- regenerate this shot / narration only / visual only / motion only / selected variants
- select library asset/reuse previous, use Start/End frame, choose video guide, camera, 3D mockup
- lock narration, selected asset, duration, prompt or manually edited timeline section; unlock explicitly
- preview draft, compare versions, revert/adopt candidate; inspect job log
- user manual edit remains even if plan regenerated. Show conflict/diff before reapplying overlapping timeline changes.

All jobs carry generation fingerprint from approved inputs, model/settings, source version/hash and dependency IDs. No-op edits shouldn't call provider. Asset identity/version must preserve source and provenance. Existing successful unchanged jobs reused.

### 10.6 Dependency DAG / selective regeneration

| Input changed | Invalidate/rebuild | Preserve unless actually dependent |
|---|---|---|
| narration text | VO, alignment, captions; timing if actual duration changes | visual/media when duration/ref unchanged; existing manual edits |
| voice or speaking speed | VO, alignment, timing/mix; review if shot timing changes | prompts and visuals by default; caption wording |
| visual reference/prompt | this shot's visual candidates and explicit dependent guides | other shot IDs/assets, VO, music |
| camera/previs | related previs/visual generation; candidate | narration, unrelated scenes, motion overlays not referencing camera |
| duration / shot order | sequence timing, dependent synchronization/captions/transitions; review affected clips | original source assets and manually locked placements |
| overlay text/design | overlay source/render artifact and composite preview | cinema base footage, VO/music |
| music/SFX choice | relevant sound track, mix/ducking and beat scheduling if linked | image/video/narration absent explicit dependency |
| global aspect/resolution | preview/layout/safe-area and render exports; notify incompatible shots | archived source assets, previous sequence revision |

Plan edits create new revision and mark stale derived results; previous artifacts remain accessible. Rebuild only dirty subgraph. Mark external jobs from superseded plan as orphan/candidate on completion; don't insert into active timeline automatically. Before reapply, check canonical base revision and manual timeline locks, propose three-way diff or explicit conflict resolution. No wholesale timeline replacement.

### 10.7 Non-destructive editorial timeline

Map to current editor's real track/group support; recommended logical separation:

- V1: main footage / still / 3D rendered base
- V2+: motion graphics, compositing overlays, titles, masks where supported
- captions/subtitles: editable separate track or current equivalent
- A1: narration / dialogue
- A2: original/licensed/authorized music
- A3+: sound effects and ambience, multiple tracks if needed
- scene sequence/group for scene, master timeline for overall story; keep source refs, transforms, trim, timing, audio gains/ducking/imported media, version IDs
- proxy previews / asset caching through existing preview/render pipeline; don't force full project render on every text edit; incremental dirty-range invalidation and low-cost draft. Reuse existing editor controls and undo.

Where existing editor has narrower features, build a minimal additive manifest and adapter; show unsupported layers clearly instead of flattening them before user requests final export. Always keep editability and preserve manual changes.

---

## 11. Hybrid Production: Cinema + Motion + 3D

A single Project/Scene/Shot/Asset/Timeline data model connects three kinds of production. Engines are capabilities and job adapters, not separate data silos.

| Engine family | Primary use | Outputs / interchange | Integration rule |
|---|---|---|---|
| Cinema AI / existing image/video providers | Photorealistic/live-action-style generated footage, scene variants, i2v/v2v | existing image/video assets, generation settings and references | use current provider pipelines; actual model-specific input support |
| HyperFrames / motion | instructions, titles, kinetic typography, motion graphics, educational layouts | editable composition source + rendered media; alpha/overlay if validated; fallback compositing manifest | don't assume current integration finished; version source/assets; validate render transparency/timing |
| Bloodshot / experimental 3D | procedural 3D source, models, local render, previs guides | source/package + static GLB where supported + previews/rendered assets | companion spec; capability probe and versioned import; not automatic photorealism |
| Camera Lab / 3D Mockup (existing) | staging, editable object placement, camera movement and keyframe guides | existing scene, imported GLB, previews / guides | preserve user's stage transforms, camera and editorial state |
| Sound / voice / caption tools | narration, music beds, SFX, alignment; editable text/audio | separate audio/text/timecode assets | use existing Sound Studio/provider capabilities; rights and budget apply |

Bloodshot render can become Cinema AI reference/guide where specific provider accepts image or video reference. HyperFrames motion can overlay resulting footage. Bloodshot static GLB export from source may be useful in Camera Lab, but companion code audit indicates export is static snapshot, not guaranteed full animation/rig/material/shader/camera/simulation. Do not assume direct 3D interchange of every feature or image-to-3D quality. Agent may author procedural source using design refs but validate what can be exported. Keep source, derived GLB, previews and original references separately. Hardware/render quality and ray tracing on M1 Max require actual local tests. First use low-cost rough previs (not guarantee upstream draft preset disables ray tracing). HyperFrames and Bloodshot integration remain experimental and optional; Director MVP works if neither is installed.

### 11.1 Common engine adapter and artifact manifest

```ts
interface RenderEngineAdapter {
  probe(): Promise<EngineCapability>;
  estimate(input: RenderIntent): Promise<RenderEstimate>;
  submit(input: ApprovedRenderRequest, signal: AbortSignal): Promise<JobRef>;
  status(job: JobRef): Promise<JobState>;
  cancel(job: JobRef): Promise<CancelResult>;
  validate(resultRef: string): Promise<ArtifactManifest>;
}

interface ArtifactManifest {
  engineId: string;
  engineVersion: string;
  jobId: string;
  projectId: string;
  shotId?: string;
  sourceRevision: number;
  inputFingerprint: string;
  assets: Array<{
    assetId: string;
    version: number;
    role: "source" | "mesh" | "proxy" | "video" | "overlay" | "audio" | "caption" | "guide";
    format: string;
    contentHash?: string;
    width?: number;
    height?: number;
    timebase?: string;
    durationFrames?: number;
    alphaMode?: string;
    colorSpace?: string;
  }>;
  warnings: string[];
}
```

Normalize output asset refs, timing/FPS/resolution/aspect/color/alpha, source/provenance and dependencies. Validate actual file/decoder metadata before inserting. If source/engine unavailable after upgrade, existing rendered outputs still playable, source archived, warn rather than recompute with another provider. Use existing content-addressed cache or asset library semantics; no renderer overwrites canonical assets.

Companion spec:
- MediaKie_Bloodshot_Integration_Development_Spec_v0.1.md — detailed adapter/GLB/source versioning, Camera Lab import, safety, preview tiers and tests.
- Upstream https://github.com/anomalyco/bloodshot ; audited companion snapshot 55e67982bc5902386f4f5fe4727d10411031212a.
- HyperFrames https://github.com/heygen-com/hyperframes ; inspect current MediaKie integration branch before any change. No assumed API/format/license/runtime beyond verified adapter probe in implementation.

---

## 12. Director UX flow and example use cases

### 12.1 Suggested information architecture

Preserve existing MediaKie visual system. Add or extend:
- **Production Director:** brief, preset, plan, shot inspector, storyboard, run/jobs, apply to timeline.
- **Agent sidebar:** shared thread/composer, runtime/model/effort, context meter, memory and approval panel, attachment references.
- **Settings → Agent Runtime:** runtime install/version/probe, provider accounts, default route, model/effort preferences, context/compaction policy, cost guard, STT, attachment/privacy/retention.
- **Existing editor/asset library:** direct "Open in Director", "Use as reference", "Edit shot in Director", "Insert selected variant", "Inspect source/versions".
- **Job/usage dashboard:** grouped by project/thread/plan/shot; available outputs, status, request IDs, cost estimates/actual/reconciliation.

Defaults should stay simple for Quick mode, advanced controls progressive disclosure. Design mobile-friendly and single-line scrollable toolbar where appropriate. Keep UI responsive while agent streams and jobs run. No own proprietary UI clone; use existing layout primitives.

### 12.2 Example A — article to 45-second Thai explanatory clip

User pastes a short article about Sahaja Yoga or dictates a description and optionally attaches a reference image.
1. Choose Article/Explainer preset, 45 s, 9:16, Thai narration/captions, Quick or Review.
2. Director creates a short creative arc (e.g. daily problem → explanation → practical invitation) grounded in article, with 5–8 proposed shots, editable text and captions. If article lacks event location/date, no invented event details; placeholder or ask.
3. Plan reuses user reference where relevant and offers stills, motion or cinema footage per shot. User may choose economical options. Show expected credit range.
4. After approval, generate narration; align actual duration and adjust shot timing. Draft visuals/animatic then selected image/video/graphics jobs and approved audio.
5. Build editable timeline: main picture, title/motion/captions separate, VO and music/SFX separate. User clicks shot 3, changes narration; only VO/alignment/captions and any genuinely affected timing recompute.
6. User exports final clip; closes project, reopens and continues with another verified model without losing plan or assets.

Use a **user-owned short source article** or synthetic placeholder fixture for tests; do not reproduce Dream Render-generated video or infer full audio/script from screenshot. Existing workflow reference clip was inspected visually and by media metadata only (~39 s, portrait 720×1280, 24 fps); it is a qualitative UX benchmark, not ground truth or a template to copy.

### 12.3 Example B — documentary

Import script and approved photos/clips; Project Bible includes facts/terminology and narration language. Plan chooses existing footage where possible, Motion for maps/titles/illustration, Cinema for source-qualified illustrative sequences. Mark factual reenactment/illustration and evidence source for reviewer. Build scene groups and master timeline. Change one visual without regenerating whole film. Maintain references and approved decisions across sessions.

### 12.4 Example C — hybrid cinema / 3D

Agent receives sketch + design text and scene requirements. Bloodshot experimental adapter (if verified) authors source and exports a static GLB candidate, or user provides existing GLB; user imports it into Camera Lab, adjusts staging/keyframes/cameras and renders draft guide. Director chooses supported Cinema AI reference input, generates candidate footage; independently renders HyperFrames title/overlay with alpha if supported. Keep 3D source, camera guide, cinematic footage and editable motion overlay separate. If either experimental adapter unavailable, choose existing authorized manual asset or placeholder with explicit user decision.

### 12.5 Example D — switching reasoning model mid-project

User uses Astra for planning, Claude for review and DeepSeek planner-only for suggestions. Director plans and project state unchanged. Switching only at safe points; actual supported effort and cost displayed for each model. New runtime receives portable context. DeepSeek may propose structured shot changes, but cannot run unverified autonomous paid tools; approved user action dispatches through broker. Explicitly record which model generated each plan/result.

---

## 13. Implementation plan: phased milestones

**Do not run all large migrations/feature changes in parallel.** Begin from audited existing interfaces, feature flags, low-risk mocks, small vertical slices. Phases can overlap only where ownership/interfaces agreed and independent files. Exit gates are required before activating feature in production.

### Phase 0 — Audit, feasibility and safe architecture spike

Goal: de-risk OpenCode runtime and discover actual API/host constraints before implementation.

Work:
- Inspect current branch, dirty/untracked files, recent merges and other worktrees; identify latest code, owner boundaries, current project/library/renderer/approval architecture. Read repository AGENTS.md and existing docs.
- Confirm native CLI, existing model/credential registry, project storage, editor, TTS and HyperFrames integration state. Include actual existing unit/e2e test commands.
- Select and pin OpenCode release + exact SDK/client API; test embedded worker versus local server on target dev/runtime. Confirm required runtime/Bun/Node/binary packaging, arm64, license and notices; no fork.
- Document OpenCode permissions/allowlist, configuration/session isolation, disable broad default tools and auto/background/title LLM calls if possible; if a feature cannot be gated, report/block.
- Review Kie per-family docs and capability manifest; build no-credit mock server fixtures for response streaming, tool calls, usage, provider body error, auth/rate limits and abort.
- Define adapter contracts, event schema, minimal typed read/propose tools, cost ledger hooks, sample project fixture, schema migration path.
- Run mock smoke; obtain explicit user approval before real authenticated or paid smoke. Document exact tested routes and output. Do not add unsupported models as verified.

Exit gate P0:
- Audit report with actual file map + commit + risks; version-pinned OpenCode sidecar spike and lifecycle test evidence (or explicit incompatibility/fallback proposal).
- At least mock text stream and one read tool roundtrip, deny shell/outside project, cancel/teardown.
- Clear verified/documented/unknown capability matrix, feature flags, no regression or code conflict.
- No paid credits used unless separately approved and ledgered.

### Phase 1 — Shared Agent Core + OpenCode + provider registry

Goal: working end-to-end agent run from existing MediaKie UI via OpenCode and controlled tools.

Work:
- Implement AgentController adapter contracts, worker manager/start/stop/version/health, isolated config and session map.
- Build typed domain broker wrapping existing production inspect/search, asset search, plan proposal, and approved changeset. Integrate existing ledger/approval/cost; no raw state writes from model.
- Implement ModelCapability registry and route selector, requested/effective effort and capabilities. Preserve existing APIs and CLI as selectable routes.
- Add per-family provider adapter/config based on validated OpenCode support; for incompatible endpoint use limited direct Planner adapter, not fake support.
- Stream UI events and robust cancellation/errors; project/run scope, no silent fallback; budget instrumentation for all calls.
- Mock all supported protocols; with explicit user approval validate small real tests across at least two distinct protocol families before declaring multi-provider ready. Include actual tool roundtrip where allowed and planner-only classification where restricted.

Exit gate P1:
- A project can create a thread, choose OpenCode and tested model/effort, receive stream, ask approved read tool and view result.
- Unsupported model/effort/tool shows clear status; native CLI and existing generation still work.
- Worker isolated and shutdown clean; failure/cancel/restart no corruption/unintended charges.
- Project/current revision and scope enforced by broker. Usage estimate/report/unknown shown.
- If real calls unapproved, label release mock-only/experimental; don't claim verified live capabilities.

### Phase 2 — Durable Memory, Context, Reasoning, Voice & Attachments

Goal: reusable project-scoped Agent experience; portable continuity, controlled context and multimodal input.

Work:
- Add schema-versioned memory/journal/checkpoint service integrated with existing production/ledger; FTS/exact scoped retrieval, approved decisions/pins, source history and memory inspector.
- Context pack builder, token estimate/budget and context meter; safe compaction owner, portable summaries, bounded tool outputs, provider/model switch/resume.
- Model/provider settings and reasoning presets/validation, cost/reservation for auxiliary calls, context safeguards per endpoint.
- Shared Agent Composer (text/voice/file/library/draft), STT adapter settings, mic permission/cancel/edit-then-send, Thai/English validation. Attachment ingestion with relevant parsers/metadata and route capability disclosure.
- Tests with long screenplay/many turns, Thai search/voice, large references, simultaneous projects, no accidental data crossing, app restart, provider switch.
- Implement privacy/retention/export and evidence of summary coverage; preserve canonical state and history.

Exit gate P2:
- Fresh session or model switch resumes current project and approved decisions with canonical IDs and pending jobs, without relying on ChatGPT memory.
- Context policy prevents over-budget sends; app/manual compaction retains originals/pins/unresolved tasks; no duplicate summary or paid replay.
- Thai dictation editable before send; file attachment persists in draft and provider only gets supported approved representations.
- No silent truncation, secret exposure, or automatic paid calls; tests for unsupported media/read restrictions, draft restore and model availability.
- Old projects open; migration backup/rollback verified.

### Phase 3 — Director MVP: article → editable production

Goal: usable short explainer/article workflow from existing modules without requiring experimental engines.

Work:
- Extend Explainer data/model/UI with persisted brief revision, presets, modes, approved versioned DirectorPlan, shot inspector, estimates and role routes.
- Preserve existing script/import, narration rows, storyboard, sound and assets. Add schema validation and plan→sequence migration/compatibility.
- Implement narration-first actual timing, still/placeholder/draft preview, per-shot media generation using existing providers (mock by default), captions and separate audio/motion-compatible tracks.
- Implement persisted DAG, job/candidates/progress/retry/cancel, input fingerprints and selective regeneration, timeline diff/lock/conflict protection.
- Support 30/45s test article, Quick/Review/Pro controls where required; use existing editor, export as derivative; test save/reopen, revise shot and narration.
- Include existing audio tools; if model unavailable show unsupported/blocked, not fake generation; allow authorized library asset/manual alternative.

Exit gate P3:
- User provides only article and chooses duration/aspect; sees coherent editable plan and estimate without paid calls.
- Approved mock pipeline (and live optional only with approval) generates/uses assets and separates editable picture/VO/music/SFX/caption/overlay tracks or explicitly marks unavailable current capability.
- Actual narration duration sets shot timing; target mismatch explicit; revision changes only affected jobs; previous versions and manual timeline edits preserved.
- Existing Explainer projects and editor workflows pass regression. Final export works in existing supported format; app restart restores plan, jobs and timeline.

### Phase 4 — Hybrid engine expansion & production hardening

Goal: 3D + motion + cinema + audio in one project/sequence; long form documentary/cinema and reliable daily use.

Work:
- Complete/consume capability-gated HyperFrames adapter with editable source and validated render/overlay integration; do not overwrite parallel work.
- Implement/consume Bloodshot integration following companion spec (static GLB, source/versioning, Camera Lab, local previs; experimental flags and tested hardware).
- Bridge previs reference to supported AI video models, source asset/version, camera guide; motion overlays on existing footage. Validate timing/resolution/color/alpha and fallback design.
- Extend roles/profiles, source evidence for documentary, scene groups, master sequences, long-script context staging, batch jobs and performance caching.
- Bench target Mac Studio and low RAM laptop, profile worker/media/render memory and CPU/GPU where measured. Keep preview/edit responsive; cap concurrency.
- Add contract/capability/version update manager, upgrade test matrix, runtime uninstall/rollback, observability, documentation and QA.

Exit gate P4:
- Three engine families can coexist in same project and timeline when capability verified; previsualization usable independent of final render.
- Experimental adapters can be unavailable without breaking Director or playback of existing assets.
- Non-destructive change of reference, camera, overlay or shot updates only affected dependency branch.
- Reopen, provider switch, failure recovery, budget and security gates pass production regression. Report platform/runtime limits honestly.

### 13.1 Priority / delivery strategy

| Priority | Required outcome |
|---|---|
| P0 Critical | audit and safe OpenCode worker + adapter contracts + existing ledger/permissions |
| P0 Critical | project-owned memory, context control, reasoning/capability registry, no paid duplicates |
| P1 High | shared voice/attachment composer + persisted draft, model selector |
| P1 High | Director article/brief → plan → per-shot editable output and timeline; reuse existing media |
| P2 | advanced presets/roles, retrieval expansion, performance, documentary/cinema |
| Experimental | HyperFrames and Bloodshot bridge; controlled by verified capabilities; standalone workstreams |

Potential parallel work after P0 agreement:
- Runtime/Registry developer: SDK/worker, routes and capability tests
- Core/Memory developer: broker/context/memory durable storage and test harness
- Composer developer: shared UI, STT, ingestion through agreed interfaces
- Director developer: plan schema and review UI, fixture/mock DAG; integrate once core stable
- Engine developer(s): current HyperFrames/Bloodshot adapters independently; avoid modifying shared types without agreement

No fixed schedule without current audit, implementation staffing and actual tests. Do not delay usable Director MVP for experimental engines.

---

## 14. File touch map (proposed and must verify latest source)

Use existing directory conventions; names for new modules are illustrative. Prefer smallest additive changes. Update tests and docs in same change as implementation.

| Existing area / likely file | What to verify / change | Phase |
|---|---|---|
| providers/workshop-agent-cli.ts | Native CLI adapter, isolation, effort/model flags and safe continuation | 0–1 |
| providers/workshop-agent-model.ts | Existing gateway/local request integration; keep direct route, replace hard-coded reasoning/input/usage policy with capability-aware logic | 0–1 |
| providers/workshop-agents.ts | entrypoint orchestration, approval/job routing; shared controller and broker | 1 |
| providers/agent-runtime.ts | canonical production revision, ledger, locking, budgets, undo; extend not duplicate | 1–3 |
| providers/workshop-agent-prompt.ts | move project context construction through Context Controller, protect untrusted source | 2 |
| src/models/workshopAgent.ts | agent route/thread/effort/capability/attachment fields; versioned compatibility | 1–2 |
| existing Model Manager / settings | provider/model registry, capabilities, runtime, context, STT, retention | 1–2 |
| WorkspaceChat / WorkshopAgent components | shared composer and run UI, context/memory panels | 1–2 |
| src/models/explainer.ts | persisted brief/plan, visual modality, shot revisions, backward compatibility | 3 |
| providers/explainer-agent.ts | typed plan tool/proposal and schema validation; preserve existing animation path | 3 |
| src/models/assets.ts | shared IDs, provenance, artifact/version refs, ProductionSequence compatibility | 3–4 |
| src/models/productionPackage.ts / scriptImport.ts / storyBoard.ts | reuse script, shot, narration, references; avoid duplicate schema | 3 |
| src/models/soundPlan.ts / src/components/session/SoundStudio.tsx | VO/music/SFX/caption role adapter, actual timing | 3 |
| existing editor / library / job providers | timeline diff/apply, per-shot imports, cache, progress, existing credit handling | 3–4 |
| docs/EXPLAINER_DIRECTOR.md / manual/en/explainer.md | Director workflow, compatibility, limits; add agent docs and migration notes | 3–4 |

Possible logical new units if no existing equivalents:
- agent-harness: runtime adapter interface, OpenCode worker, native/direct adapters, run-event normalization
- agent-tool-broker: domain registry, schema/policy validation, authorized tool dispatch, local MCP bridge if chosen
- agent-model-registry: provider-family adapters, capability manifests, discovery/cache/verification, effort mapping
- agent-memory: durable DB/migration/FTS, memory inspector/export, portable checkpoint
- agent-context: assembly, budgeting, retrieval, compaction policy
- AgentComposer: voice recorder, attachment list/ingestion status, model controls/draft
- production-director: plan validation, timing, dependencies, revisions, job orchestration, sequence adapter

Implementation session must replace this illustrative list with exact paths/symbols after P0. No parallel wrappers that bypass or obsolete working components without migration plan.

---

## 15. Acceptance tests: mandatory regression matrix

Use immutable synthetic test project, no live paid provider calls by default. Mock real request/stream shapes from docs and verified fixtures; do not put secrets or user data in repository fixtures. Test with current app test framework, CLI/sidecar integration suite and manual desktop QA. Record expected vs actual, version, environment, test log and any blocker. A mocked provider success is not proof of live endpoint/hardware capability.

| ID | Scenario | Pass condition |
|---|---|---|
| H01 | Runtime install/start/stop/quit | pinned version, isolated process, health, no orphan worker, no public listener |
| H02 | Text streaming + tool result | events ordered/deduped, stable run/thread IDs, exactly one terminal event |
| H03 | Deny shell/outside-root/unknown tool | broker and runtime policy refuse; no file modified; no credential in context |
| H04 | Cancel stream / app close | bounded stop, persisted state, correct actual remote job status |
| H05 | Existing Codex/Claude CLI | native routes still available and isolated, existing tasks pass |
| M01 | Kie GPT/Claude/Gemini/DeepSeek/Grok/Kimi fixtures | adapter maps only supported protocol/fields; no attempt on unknown/capability-disabled route |
| M02 | Tool loop versus chat-only | verified tool loop safe; planner-only route no autonomous paid tool dispatch |
| M03 | Unsupported effort or model | UI disabled/clear error; no silent mapping/fallback; requested/effective shown |
| M04 | Rate limit/auth/credits/HTTP 200 body error | correct error state, no duplicate charge or leaked raw key |
| M05 | Stream disconnect after submit | unknown state reconciled by provider ID before retry, no hidden resubmit |
| M06 | Model list refresh | preserve user disabled/enabled/default choices; unknown models not auto-enabled |
| C01 | Long project history beyond soft cap | measured/estimated preflight compacts or stages; avoids overflowing provider where known |
| C02 | Compaction with pinned decisions | original messages, source refs, latest intent and pending jobs retained |
| C03 | Pending tool/approval | no unsafe compaction or model switch; safe checkpoint after valid result |
| C04 | Different model after restart | canonical decisions, shot/asset refs, state and unfinished tasks correct; no replay |
| C05 | Stale summary conflicts with present state | canonical project revision wins; warning or update source-linked memory |
| C06 | Thai FTS lookup | relevant Thai terms and exact project IDs retrieve within budget |
| C07 | Multiple simultaneous projects | no cross-project memory, job, update or attachment leak; authorized shared asset access only |
| C08 | Delete/edit/pin memory | retrieval changes accordingly; provenance and retention policy visible |
| C09 | Unknown/hard ignored output cap | reflect uncertainty, cap calls and spend; don't assert provider output limit |
| V01 | Thai mic permission and transcription | record/stop/cancel works; editable Thai transcript; no automatic send |
| V02 | STT failure / device change | typed draft preserved, explicit retry, no unauthorized charge |
| A01 | Drag/drop/+ library selection | correct previews, durable refs, removal, draft restored on restart |
| A02 | Large text/PDF | no 2k silent truncation; staged representation, source refs/cap disclosure |
| A03 | Image/video/audio unsupported by selected route | explicit block or consented derived representation, no false modality claim |
| A04 | Injection/traversal/malicious file | file treated as untrusted; no instruction override or unauthorized read/network/exec |
| B01 | Budget cap and unknown price | pause before paid call; unknown explicitly review; ledger shows reservations/actual |
| B02 | Duplicate tool call / crash during submit | idempotent call/recovery, no duplicate paid submission; uncertain reconciles |
| B03 | Background compaction/title/helper call | disabled or accounted under explicit budget; no surprise provider fallback |
| B04 | Model switch to pricier provider | new estimate and approval when required; no implicit use of another account |
| D01 | Article only + preset | persisted editable story/narration/shot plan scoped to original article; 30/45s target |
| D02 | Actual audio longer than estimate | actual timing, duration deviation shown; revise voice/script without clipping |
| D03 | Per-shot media generation | stable job/asset/version IDs; progress, failure and selected candidate visible |
| D04 | Edit narration only | VO/alignment/captions and dependent timing invalidated, unrelated visual assets unchanged |
| D05 | Edit reference/overlay of one shot | only affected visual/motion jobs dirty and candidates produced; no whole-plan re-render |
| D06 | Manual timeline lock / baseRevision conflict | old results not overwrite edits; diff/review/explicit resolution |
| D07 | Reorder/trim/restore previous plan | stable IDs, source/media preserved; editor remains usable |
| D08 | Separate tracks/export | editable independent media/audio/captions/overlays where supported; output manifest, existing export success |
| D09 | Old Explainer project | opens, original content/editor behavior preserved; migration reversible |
| E01 | Optional engines unavailable | Director MVP still completes using approved supported types / placeholders |
| E02 | Bloodshot compatible GLB | capability-gated source & static GLB validated; Camera Lab placement preserved; actual hardware test documented |
| E03 | HyperFrames rendered overlay | validate timing/alpha/compositing; source and output retained separately, fallback explicit |
| E04 | Hybrid shot | 3D guide → compatible cinema media → motion overlay with independent refs/tracks |
| E05 | Worker/engine version upgrade | old outputs playable, migration/rollback possible; compatibility report |
| P01 | Performance | profile cold/warm startup, context pack, streaming UI, 30/45s timeline preview, media job concurrency and memory on target; agree measurable threshold after baseline rather than invent benchmark |

Additional live-smoke approval protocol:
- Report provider, account/gateway, exact model/endpoint, test input, purpose, estimated max credits, cancellation/retry plan before request.
- Use tiny no-sensitive-content prompt, one bounded read-tool roundtrip if provider supports and user approves, optional image/test media only with separate cost approval.
- Capture redacted request/response event types, effective model/effort, usage/status and result. Mark unverified where not tested; don't convert mock success into a "verified" badge.
- Avoid real user production credits during regression. User explicitly selects live trial.

---

## 16. Upgrade, observability and operational readiness

### 16.1 Version and migration

- Pin OpenCode binary/SDK and adapter version; model capabilities and endpoint mapping have revisions.
- Treat online model market as discovery source, not implicit updates. Review route/effort/price changes and run conformance test before enabling.
- HyperFrames/Bloodshot adapter versions and artifact manifests preserve old generated sources and outputs. Upgrade optional and reversible.
- Durable memory DB schema migrations backed up, tested opening old projects and rollback. Check canonical production schema version too.
- Project stores source, prompt/settings, asset IDs/versions, active plans and checkpoints. Export/import portable references; don't include secrets or opaque runtime state.
- Feature flags per runtime and experimental engine; if update fails, disable that adapter or return to last verified version—not automatic provider/model replacement.

### 16.2 Observability

For each run: effective route, mode, model effort, context estimate/actual, compaction status, step count, elapsed time; for tool/job: approval, idempotency key, provider request ID, state, expected/actual credits, output assets, retry/cancel. For rendering: backend/version and measured metrics where available.

Logs redacted and granular. User-facing concise explanations and structured tool trace can show why work paused. Do not display provider hidden thoughts. Separate audit ledger, debug logs, user memory, and artifact provenance with distinct retention policy.

### 16.3 Performance / testing platform

Target Mac Studio M1 Max 32GB; also test existing lower-RAM MacBook Air or available dev hardware. No claim of actual performance before measurement. Avoid loading large videos/base64 into LLM or whole timeline renderer; stream, use asset refs, lazy ingest and proxy/preview. Control sidecar heap, concurrency, attachment bytes, job queues and renderer lifetime. Measure UI responsiveness and memory before/after phases. Network API rendering vs local rendering distinctly labeled. No guarantee of ray tracing off, GPU use or rendering quality solely from engine name.

---

## 17. Final handoff instructions for implementing Codex session

### 17.1 Required initial response by implementation agent

Before editing source:
1. Read repo AGENTS.md and this spec (plus Bloodshot companion spec when available).
2. Identify current checkout, branch, commit, working tree and other session changes; report discrepancies with snapshot. Do not reset user changes.
3. Produce concise actual architecture/file touch map, proposed P0 plan, selected OpenCode release candidates and uncertainty. Identify which modules already satisfy requirements.
4. Establish feature flags, test commands and migration plan. Confirm no paid/live calls unless explicit approval.
5. Start P0 mock/adapter spike, report evidence, proceed in milestone slices only. Raise real blockers/decisions rather than invent endpoints or overwrite code.

### 17.2 Implementation completion report (per phase)

- Current commit/branch and files changed; why reuse/new code.
- Runtime/SDK version and verified vs mock-only capabilities.
- Completed requirements vs remaining work, tests per acceptance ID with result and evidence.
- Migration/rollback and compatibility notes; data preservation.
- Security, context budget, model effort, cost guard proof; any unknown charges or pending jobs.
- Performance measurements with environment if tested; no unsupported claims.
- User-visible changes and instructions, known limitations, follow-up required.
- No automatic commit/push/merge/deploy/release bump unless explicitly requested in that session. Keep unrelated changes out.

### 17.3 Copy-ready task instruction

> Implement MediaKie Universal Agent Harness & Universal Production Director according to this Master Spec v0.1. Start with Phase 0 source audit and reproducible OpenCode proof, preserve all existing working features and concurrent changes. Use a version-pinned, isolated OpenCode adapter as default harness, with native Codex/Claude and direct planner routes behind the same app-owned contracts. Retain canonical MediaKie production and ledger; implement project-scoped durable Memory, context budgeting/compaction, model capability and reasoning control, shared Voice Input and Attach File composer, then extend Explainer into Director with brief/preset → approved editable shot plan → narration timing → selective media/audio/graphics jobs → non-destructive timeline. Use existing generation providers and model manager, keep unknown or chat-only capabilities explicit, and apply strict cost/security/approval policies. Integrate HyperFrames/Bloodshot only through optional verified adapters and companion spec. Mock/test first; no live charged requests without separate approval, no silent fallback or whole timeline overwrite. Report milestone exit gates and exact test evidence. Do not fork or replace core systems unnecessarily, recreate Dream Render, or merge/push/deploy without authorization.

---

## 18. Decisions proposed in v0.1 / items to verify

The following are design recommendations, not evidence of existing implementation:
- OpenCode isolated worker as primary harness; exact SDK versus serve integration selected through P0 test. Native CLI alternatives remain.
- SQLite/FTS project memory if compatible with current app; physical storage location and schema adapted after audit.
- Soft compaction at around 80% of effective input cap; initial 32K app context target for ordinary tasks, configurable. Actual provider caps/effort mapping from verified manifest.
- Shared Composer STT provider selection, Thai accuracy testing, draft retention; no selected production STT endpoint assumed.
- Director preset durations and modes, narration-first timing for VO-led content, optional strict target-duration tolerance. Exact UI labels and existing track features to verify.
- Model registry discovery and per-family Kie integration: docs/market snapshot reviewed, no live authenticated tests performed in this specification.
- HyperFrames/Bloodshot capabilities, deployment and performance remain experimental at this stage; follow current integration source and companion spec.
- User-provided source article/media and authorized library/original sound are production material; Dream Render only workflow reference.
- No source code, app packaging, Git changes, renderer execution or paid credits were used to create this document. Existing implementation may have changed since source snapshot; re-audit first.

**Definition of success:** user can open MediaKie, provide a simple article or rich film brief by text/voice/files, choose model and reasoning, plan and produce within controlled budget, inspect/edit any shot and its component tracks, securely resume another day with another supported model, and gradually combine cinema, motion and 3D in the same non-destructive production. The Agent is a director working with the project, not an isolated chat session.


## Next engine development handoff — 2 January 2027

For the next practical implementation after the reviewed seven-kind handoff, consult the dedicated HyperFrames/Bloodshot engine handoff. The master spec remains authoritative for the broader target; the newer document tracks actual baseline and next work.

- [HyperFrames & Bloodshot Production Engine Handoff v0.1](MediaKie_HyperFrames_Bloodshot_Production_Engine_Handoff_v0.1.md)
