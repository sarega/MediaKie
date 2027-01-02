# Generative Motion from a creative brief

Use **Video Editor → Explainer** to design a title before cutting it into a film. The source keeps the brief, shots, layers and keyframes. You can save and reopen it even if the timeline is empty.

## Make three layers

1. If another edition is open, save it and press **Choose source**. Paste the following line in **Creative brief or script**. Use a blank line between shots.

```text
The floodplain | The first rain | New growth
```

2. Press **Create layers from brief**. Check the headline, supporting text and ending. Select **Shot** to set the length and choose a matte or a local image or video. In **Motion**, choose a layer, edit its wording and move it into place.
3. Scrub to the middle, choose **Add keyframe**, then change the position and opacity. Play from the beginning. Use Undo to compare the move.
4. Press **Save source**. Reopen it from **Choose source → Saved Motion sources → Open source**. Each save keeps the previous revision. Use **Save as a copy** to branch from an older one.

![Choose a text layer and adjust its position and opacity at the playhead](../images/motion-layers.png)

## Put the result on a shot

Select a saved shot and choose **Render this shot**. [Enable HyperFrames](engines.md) if prompted. Choose MP4 for a picture with titles, or ProRes 4444 MOV for a transparent overlay. The review shows the layers over the picture in both cases. The transparent file carries only the graphics.

Choose **Render locally**, review playback and press **Save to Library**. With the saved MOV and an unlocked V1 clip selected, use **Add overlay to shot**. To change just one occurrence, select that unlocked overlay and use **Replace overlay** with an updated render from the same source and shot, with the same frame count.

If a source will not open, check the active project's dimensions, aspect ratio and frame rate. If a render requires an older engine, restore the matching version or save a new source revision. Keep sound on its own tracks. See [Explainer and narration](explainer.md) for synchronized voice and [Electric Runabout](runabout.md) to try a saved source.
