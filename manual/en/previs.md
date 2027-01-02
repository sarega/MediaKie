# Bloodshot Previs in Camera Lab

Open **Workshop → Camera Lab → Export files → Bloodshot Previs**. Start with a still to judge the camera angle before rendering the entire move. You can open the [Electric Runabout](runabout.md) project to try an existing shot.

## Render a study or your own camera move

1. Choose **Electric runabout** or **Reading room** to start with a study. Adjust the subject, camera and key light. For your own scene, select **Use current Camera Lab shot** to take the latest objects and camera keys from the active shot.
2. Select **Preview still**, scrub to a useful frame and choose **Render locally**. The [Engine Manager](engines.md) lists the Bloodshot package for studies and the Blood compiler for custom shots. The first compile can take several minutes.
3. Pick **Previs** for a quick movie. Review the motion and choose **Save to Library**. The Library keeps the editable scene with the result. Select it again under **Saved scene sources**. To include later Camera Lab changes, explicitly choose the current shot again.

![Review a still from the selected Camera Lab shot before saving](../images/stage-render.png)

## Reuse a model

Choose **Static model**, select a frame and press **Export static GLB**. Orbit the model to check its shape, then save. A study exports the subject at a neutral position. A custom shot exports the visible geometry without the studio floor. Use **Objects** to add the saved model to another shot. To swap an existing prop, choose **Replace model from Library** and keep its position and keys.

![Check the rendered subject and the GLB in the same window](../images/camera-glb-preview.png)

Keep the source for animation, cameras and lights. For another model, import a self-contained GLB into the project Library first. The native renderer accepts opaque indexed triangles, up to 16 MiB and 250,000 triangles. Use a static copy without external files, textures, rigs, compression or animation. Use a 16:9 custom shot of 2 to 180 frames and a single body pose per character.

## Prepare a Cinema request

On a saved video, select **Use this shot in Cinema**. Choose **Reference video** for the moving reference or **Start + End** for just the first and last views. Pick a compatible model, describe the shot and choose **Review in Video**. Check the files and cost before submitting. If the option disappears after editing, select the saved scene again or save a new video with the updated settings.

![Choose the two endpoint frames and review the prompt before opening Video](../images/cinema-frames.png)
