# Bloodshot · Island Run

A blue aircraft leads a red one over the islands in a single four-second shot. Play the examples to compare Previs and Final. Import the sample project to move the planes yourself. To try a new render, use the command below in a build with Bloodshot support.

## Ask Agent for this shot

1. Open a test project and show [Agent](agent.md). Choose **MediaKie Agent → Local commands**. Select **Commands** if you see multiple tabs.
2. Turn on **Production Agent** and check the **3D** row. If it says **Proposal only**, try this command. If the switch is missing or 3D is unavailable, skip to the clips or sample project below.

```prompt-bloodshot
3d: Bloodshot Coast
```

3. Choose **Review request**, check the project and the data being shared, then choose **Run locally**. On the proposal, choose **Review in Bloodshot** to inspect the shot in the main window. Stop here to review the plan without rendering.
4. Choose **Render Previs** when ready to use the computer for rendering. Check the silent 960 × 540 video at 24 fps, 96 frames in total.
5. Choose **Save to Library** to keep `Bloodshot - Island Run - Previs.mp4` in the Project Library. Your timeline stays as it was.

**Why such a short command?** The `3d:` prefix selects the media type. `Bloodshot Coast` selects a preset with fixed camera, materials and flight paths. Use that exact name without attachments or additions like “photorealistic”, “sunset” or “1080p”. Changes made in Camera Lab do not affect this preset.

Local rendering requires an Apple Silicon Mac with the verified Bloodshot pilot and FFmpeg detected. Playing the existing examples requires neither the renderer nor generation credits.

## Try a live-action look

With **Local commands** and **Production Agent** selected, use the prefix to choose the output. Try one command at a time if the image or video row accepts proposals. Both open a new draft in Create and leave the Bloodshot scene intact.

**Use `image:` to explore the look.** Specify materials, light direction and what should stand out from the background.

```prompt-image
image: An aerial photograph of two full-size propeller planes over a coast. Blue leads, red follows. Keep both sets of wings in frame. Satin aluminium with fine panel seams, sky reflected in the canopy, low evening sun from back right and thin sea haze on the distant islands only.
```

**Use `video:` to direct the movement.** Describe the order of events and what the camera should hold steady.

```prompt-video
video: One continuous shot over the coast. Fly alongside a blue propeller plane, keeping it the same size in frame. A red plane follows and banks as it passes the lighthouse. Both stay in view until the end. Natural evening backlight from the right, live-action photography.
```

Choose **Review request → Run locally → Review in Create**. Stop when the draft shows the intended media type. These commands pass text only. To use a particular still or clip, select it in Create or Shooting. Check the model, duration and cost before generating. The final appearance depends on the selected model.

## Compare a draft with a detailed render

If examples are included, choose **Import as new project**. Alternatively, use **Projects → Import Project** with `Island-Run-Library.kaiproject.zip`. Open **Island Run · 3D Library** from Projects.

Open **Video Editor → Editing** and go to the **Bank** marker at two seconds, frame 48. Leave V1 visible and toggle the eye on V2 to compare the exact same moment.

| Clip | What to inspect |
|---|---|
| V1 · Previs 540p | Separation between the planes, timing of the bank and framing |
| V2 · Final 1080p | Propeller edges, wing stripes and reflections on the water |

![V2 and V1 are aligned. Toggle the eye on V2 to compare frames.](../images/bloodshot-timeline.png)

Both clips share the same 3D source. The Final clip was rendered separately in advance. The chat command above produces Previs only. Both versions retain the toy-like aircraft design. For realistic aircraft surfaces, try [writing a material comparison brief](agent-prompts.md).

## Reuse the aircraft

- **Separate models** — Look for `Island Run · Lead Blue.glb` and `Island Run · Chaser Red.glb` under 3D in the Project Library. The sample project supplies these models. Saving a Bloodshot clip adds only a video.
- **Edit the shot** — Open **Workshop → Camera Lab**. Choose **Island Run · Camera** to adjust the draft camera or **Island Run · Aircraft GLB** to select each plane. Check frames 0, 48 and 95. You can direct the aircraft here. The ocean and lighting in the clips belong to the rendered picture.
- **Start another scene** — In the Objects panel, open **Preset library → Saved presets** and choose **Lead · Blue** or **Chaser · Red** in the sample project.
- **Reference the motion** — In **Shooting**, review the Motion Reference from 0–4 seconds. Check [model input support](models.md) before submitting a video reference.

![Trailing aircraft selected at frame 48 in the Aircraft GLB scene](../images/bloodshot-camera.png)

For three shots with separate start and end frames, try [Air Pursuit](air.md) or [ask Agent for another scene draft](agent-prompts.md).
