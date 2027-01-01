# Match a model to the tracks

Try these checks in Shooting before sending a shot. Inspecting the input list and selecting a model do not start generation.

## Test with one performance

1. Import a permitted recording. A short MP4 or MOV with a head turn or hand passing in front of the face works well.
2. Open **Video Editor → Shooting → Tracks**. Overlap the clip and an image on the reference tracks. Select five seconds, for example seconds one to six.
3. In **Final Video → Reference**, choose **Compare models**. Review duration, resolution, task and media count.
4. With a video still included, select **Veo 3.1 Lite**. This route identifies the unsupported clip and blocks submission. To try images alone, exclude the clip explicitly from the model inputs. It remains in the project.
5. Re-enable the clip before comparing video routes. Choose **Takes only** and check the inputs again. Stop before Generate if you only want to inspect the request.

![An unsupported video track blocks this Veo route](../images/blocked-veo.png)

## Choose by intent

| Goal | Route in the app | Inspect |
| --- | --- | --- |
| Replace the actor within the shot | Wan Animate Replace | Position, shadows, hands and occlusion |
| Transfer motion to a character | Wan Animate Move or Kling Motion Control | Timing, eyes and body proportions |
| Change costume or set | HappyHorse Edit or HappyWan Edit | Face and timing after each change |
| Continue an action | Extend | Last source frame against first new frame |
| Create a new shot | Reference | Composition, mood and framing |
| Direct with still images | Veo image or frame inputs | Input role and supported duration |

Use the active comparison panel for the current limits and price. An unknown estimate is not a zero charge. External prompt services can have a separate cost.

## Evaluate a take

Use **Audition** to compare and mark Favorite or Reject. Check the first and last frames, eye line, occlusion and sync. Record the actual cost where available and whether the take is usable. Continue with [review and editing](review.md).
