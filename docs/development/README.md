# MediaKie development documents

Start here when continuing this project's Production Agent / film-production implementation.

| Document | Read for |
|---|---|
| [Model and engine updates](UPDATES.md) | Bell counts, Kie model review, the Agent LLM library, OpenCode, engine release checks and packaged Mac tests. |
| [Production engines on macOS](MediaKie_Production_Engines_Runbook.md) | Operator workflows, compatible packages, offline staging, recovery, version changes, validation commands and hardware limits. |
| [HyperFrames & Bloodshot Production Engine Handoff v0.1](MediaKie_HyperFrames_Bloodshot_Production_Engine_Handoff_v0.1.md) | Current implementation log and acceptance evidence for E0, H1–H2, B1–B3 and E1. The Mac Studio hardware check is outstanding. |
| [Universal Agent Harness — implementation status](MediaKie_Universal_Agent_Harness_Implementation_Status_v0.1.md) | Actual verified status of Harness/Memory/Context/Reasoning/Voice/Attachments and seven reviewed production media connections; outstanding OpenCode gate. |
| [Universal Agent Harness and Production Director — master spec](MediaKie_Universal_Agent_Harness_and_Production_Director_Master_Spec_v0.1.md) | Broader architectural goals and planned phases. |
| [Bloodshot integration development spec](MediaKie_Bloodshot_Integration_Development_Spec_v0.1.md) | Source-to-GLB asset bridge, pilot, runtime pin and compatibility. |
| [Bloodshot Island Run experiment](../../experiments/bloodshot/README.md) | Actual Air GPU pilot, render/compile measurements and sample fixture. |

Read root [AGENTS.md](../../AGENTS.md) first. Work in the current repository, check uncommitted changes and preserve concurrent work. The relevant engine binaries may be provisioned only on the development Mac; do not assume a new checkout or installed app includes them.
