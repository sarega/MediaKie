# MediaKie development guidance

## Mac releases
- Build and verify the Mac app locally. Use GitHub only for the source commit and push. Keep the app and any ZIP on the Mac.
- Include `[skip actions]` in the Mac release commit pushed to `main` so the two GitHub Pages workflows stay idle. Run a GitHub build or Pages deployment only when the user explicitly requests it.

## UI controls
- User preference: do not introduce small square checkboxes. Use the shared ToggleSwitch for boolean on/off settings, with a visible ON/OFF label, and SelectionToggle or clearly highlighted buttons for multi-selection. Keep keyboard access, accessible names, disabled states, and sufficient hit area. Do not change the underlying values or submission behavior when restyling controls.

## Production engine development handoff
- For HyperFrames SDK, dynamic Bloodshot, 3D asset interchange, or optional Engine Manager work, read [the Production Engine Handoff](docs/development/MediaKie_HyperFrames_Bloodshot_Production_Engine_Handoff_v0.1.md) and its linked status/specs first. Use its implementation log and acceptance checklist for the current status. Check the working tree before edits and preserve concurrent work. The [macOS runbook](docs/development/MediaKie_Production_Engines_Runbook.md) covers optional packages and tests, and [Updates](docs/development/UPDATES.md) covers version review.
