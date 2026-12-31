# MediaKie development guidance

## Mac releases
- Build and verify the Mac app locally. Use GitHub only for the source commit and push. Keep the app and any ZIP on the Mac.
- Include `[skip actions]` in the Mac release commit pushed to `main` so the two GitHub Pages workflows stay idle. Run a GitHub build or Pages deployment only when the user explicitly requests it.

## UI controls
- User preference: do not introduce small square checkboxes. Use the shared ToggleSwitch for boolean on/off settings, with a visible ON/OFF label, and SelectionToggle or clearly highlighted buttons for multi-selection. Keep keyboard access, accessible names, disabled states, and sufficient hit area. Do not change the underlying values or submission behavior when restyling controls.
