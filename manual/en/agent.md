# Agent window and shortcuts

Select the robot button or **Actions → Agent window**. The assistant follows the active workspace. On desktop, you can move the window to a second display.

Press **⌘⇧K** on Mac or **Ctrl+Shift+K** on Windows to show or hide Agent from the Studio or Agent window. Hiding keeps your unsent draft. The shortcuts for a specific assistant bring it to the front.

![Agent next to the active workspace](../images/agent-thai.png)

Try [Agent prompts and their effects](agent-prompts.md) or compare two renders of the [Bloodshot aircraft shot](bloodshot.md).

## Decide what to share

- Choose a model and, where supported, **Reasoning effort**. **Input context target** estimates how much material the app can include. Review the actual request before sending.
- Use **Attach text files** for a script or shot list in TXT, Markdown, CSV or JSON. Remove private material before adding it. Pin a continuity note such as “Keep the car orange” in **Project Memory**. Turn memory on for requests where it is relevant and check the included notes.
- In **Commands**, enable **Production Agent** to review the available picture, video, audio, 3D and Motion tools. With **Local commands**, try `3d: Bloodshot Runabout` or `3d: Bloodshot Reading Room`. Review the proposal, then open [Bloodshot Previs](previs.md) to choose the shot settings. Render, save and timeline placement have separate controls.

## Choose Kie language models

1. Open **Updates → Agent · Kie LLM**. The tab shows the number saved in Agent and the number of Chat endpoint IDs returned by Kie. The amber badge counts pending changes.
2. Select the models you want, then choose **Save selection**. Each selected API ID counts once. Saving updates the Agent list on this workspace and leaves Prompt Enhancer settings intact.
3. In Agent, choose the built-in assistant and a saved Kie model. Check the destination, attached material and estimated credits before sending. Saving a model sends no prompt.

A newly listed model needs a reviewed API route and price before it can be selected. If a previously selected model is removed, choose another model before sending.

## Try directing a camera

1. In [Camera Lab](camera.md), select the subject of the current shot.
2. Try a local instruction such as **High angle** or **50 mm lens**.
3. Check framing and the target before applying. If you change shots or frames, preview the proposal again.

![Check framing and the target in the current shot](../images/agent-camera-main-th.png)

## Set shortcuts

Choose **Help → Keyboard shortcuts** or **Settings → Shortcuts**. Select Agent, Camera Lab or Video Editor. Record a combination, resolve conflicts and save.

![Agent command bindings](../images/shortcuts-agent-default-th.png)

Local commands have a limited vocabulary. Review the prompt, attachments and provider before using an external agent or a CLI connected to an account.
