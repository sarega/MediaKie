# Directing a shot with Agent prompts

For two planes in pursuit, use **Draft scene** to move the camera and aircraft yourself, or open [Bloodshot · Island Run](bloodshot.md) to see a lit render. **Copy** puts just the text on your clipboard. You choose where to paste it and when to send it.

## Choose where to give the direction

| Goal | Where to paste | What to review |
|---|---|---|
| Try a cut or block the action | Camera Lab → Draft scene | An editable 3D scene |
| Make a car bigger in frame | Camera Lab → Reframe | A revised view of the same shot |
| Bank an aircraft on cue | Camera Lab → Object | Keys on the selected plane |
| See the planes over an island | Commands → Production Agent → Bloodshot | A proposal to render a four-second preset |
| Explore a different look in a still or video | Production Agent → [image and video examples](bloodshot.md) | An editable prompt in Create |
| Design lighting, surfaces or a new setting | Chat with a language model | A written brief or shot list |

Open **Workshop → Camera Lab** in a 16:9 test project at 24 fps. Show the [Agent window](agent.md) with **⌘⇧K** on Mac or **Ctrl+Shift+K** on Windows. Choose **MediaKie Agent → Local commands** for the camera and object exercises. No language model is needed.

## Draft a scene in one sentence

Give the **subject and action + shot count + total time**. Choose **Draft scene**, paste one example and select **Preview 3D**. Check the result before choosing **Add scene**. Local commands use a small set of built-in scenes.

### Watch a continuous move

```prompt-blockout
Two planes in pursuit, 1 shot, 4 seconds
```

Expect two planes in a single 96-frame shot. Change only `1 shot` to `3 shots` to try cuts over the same four seconds. Use the **one-shot** version for the bank exercise below.

### Tell a story with cuts

```prompt-blockout
A woman waits outside a cinema with a bag. A red car passes. 4 shots, 10 seconds.
```

Expect an establishing shot, a shot tracking the car, a reaction and a pull back over ten seconds. Select the second shot for the next exercise.

## Change the camera and keep the action

Choose **Reframe** on shot two as the camera follows the car. Preview one instruction at a time from the same original. Applying both in order would combine the changes. Each pair below shows Camera Lab at scene frame 48. Select an image to enlarge it.

**Emphasize the car** with the original lens.

```prompt-reframe
Push in 35 mm
```

**Show more of the street** with the same lens.

```prompt-reframe
Pull back 35 mm
```

![Push in · The car fills the frame](../images/agent-close-48.png) ![Pull back · The cinema comes into view](../images/agent-wide-48.png)

At the start of this shot the original view spans about 7.5 m at the car. The first version covers 5.4 m and the second about 10.1 m. Compare how much street appears at the edges. Asking for `35 mm` alone may leave the car the same size because the camera can adjust distance to preserve framing.

**Convey speed near the road.** Check that the whole car stays in view at both ends of the shot.

```prompt-reframe
Low angle, wheel height 24 mm
```

![Original · The roof is visible](../images/agent-initial-48.png) ![Wheel height · Road lines lead to the car](../images/agent-low-48.png)

**Leave space on the right.** A car moving to the right now has room to travel into.

```prompt-reframe
Place the car on the left 35 mm
```

**If the rear of the car is cut off**, start again from the original. Add “pull back” and keep the same placement and lens.

```prompt-reframe
Pull back, place the car on the left 35 mm
```

![Left · The rear is clipped](../images/agent-left-48.png) ![Pull back and place left · The whole car fits](../images/agent-space-48.png)

## Move an object on cue

Return to the single-shot plane draft. Go to frame 0, select the trailing plane and choose **Object**. Frame numbers start at zero for the whole scene.

```prompt-object
Frame 0 roll 0 degrees, frame 48 roll 20 degrees, frame 95 roll -20 degrees
```

![Before · The red plane is nearly edge on](../images/agent-planes-48.png) ![After · Both red wings are visible](../images/agent-bank-48.png)

Check the wings at two seconds and at the last frame. **Roll** adds to the previous key. The middle key adds 20 degrees to the starting bank at frame 0 and the last key returns to the starting pose. These three keys set the full orientation, so check the heading too if the plane was already turning. See [directing objects](objects.md) for target selection.

## Describe what makes a shot feel real

These are **briefs for a language model**. Choose **Commands**, switch Production Agent off and select a configured chat model. Review the provider, attachments and costs before sending, or keep the brief for later. Ask for a written plan here. Appending these directions to `3d: Bloodshot Coast` would change the preset name and prevent a match.

Specify **deliverable + action + camera + light and materials + what to keep**. Work from one composition and vary one thing at a time.

| Desired effect | Words to try | What to look for |
|---|---|---|
| Convincing metal | Satin aluminium, fine panel seams, a highlight travelling along the wing | Glass and metal reflect light differently |
| Distant islands | Thin sea haze, lower contrast on the far islands only | The planes stand out against the coast |
| Warm evening | Low warm backlight, cool shadows facing the camera | A bright wing edge with colour still visible on the fuselage |
| Flying alongside | Track parallel, hold the lead plane at the same size, let the coast slide by | The background conveys speed while the lead plane holds steady |
| A toy world | Rounded edges, smooth painted surfaces, soft shadows, sparse detail | Clear silhouettes and colours even at thumbnail size |

### Ask for two treatments

```prompt-brief
Write two three-line treatments, A and B. Text only. In both, a blue plane leads a red plane along a coast in one four-second shot. Track from the side. Keep the distance and lighting identical. A uses toy planes with rounded edges and smooth paint. B uses full-size planes with satin aluminium, panel seams and sky reflections on the canopy. Tell me where to compare the wing surfaces.
```

Expect two descriptions you can compare for material differences. If the reply changes the light and camera too, restate the fixed elements before the next revision.

### Revise just one thing

```prompt-brief
Use treatment B with the blue plane leading the red plane over the coast for four seconds. Keep the materials, camera angle and flight path. Change only the lighting to evening sun from back right. Light the wing edges and keep the red paint visible. Summarize the change and what stays fixed in writing first.
```

### Start with an existing performance or audio track

```prompt-brief
Write a three-shot plan for a 12-second performance from these cues. At 0–4 seconds show the full stage, at 4–8 move closer to the performer, at 8–12 show a hand reaching for the other person. Keep the lip timing, gestures and original audio. Change only the setting to a railway station at night. Return a table with times, camera angle and required references for each shot.
```

The result should be a planning table based on the timings you supplied. Before using real footage or audio in Shooting, check [the inputs your model accepts](models.md).

## If the result surprises you

- **Missing Reframe or Object tab** — Open Camera Lab and select the shot or object before opening Agent.
- **The angle looks unchanged** — Compare the original and draft at the same frame. Vary just the distance or camera height.
- **You want more detail than Previs shows** — Compare [540p and 1080p from one scene](bloodshot.md). Higher resolution can reveal existing detail. Panel seams, light and surface properties have to be designed into the scene.
