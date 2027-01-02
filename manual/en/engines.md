# Engine Manager on Mac

You can write a brief, save a Motion source, play saved clips and explore [Electric Runabout](runabout.md) before installing an engine. Choose the engine for the job you want to render locally on Apple Silicon.

| Job | Engine |
| --- | --- |
| Render a [Motion source](motion-source.md), including a transparent overlay | HyperFrames Engine + Producer |
| Change a vehicle or room study and render a still, movie or model | Bloodshot · Studio studies |
| Compile your own [Camera Lab shot](previs.md) | Blood · Scene compiler |

## Set up the engine

1. Open the **Updates** bell → **Engines → Manage runtime**. You can also open **Settings → Storage & Paths → Engine Manager**. The upstream release is what the publisher offers. The app target is the version this build supports. The installed version is what you have on this Mac.
2. Check the platform, dependencies, space, version and license. For HyperFrames, use **Download & test** when offered. Capture requires a compatible local Chrome. For an offline package, open **Storage and package folders**. Put the complete approved folder directly in the displayed inbox, refresh, then choose **Test compatibility**.
3. Choose **Install** after a successful check. A new installation starts **OFF**. Switch it **ON** and look for **Ready**. Allow extra time for the compiler's first test. Keep at least 1,578 MiB free for temporary files after installing the compiler.
4. Use **Verify & test** after a tool or browser changes. Wait for one job to finish before starting another. You can cancel a render. Save the result to the Library before closing the review.

## Working with an older project

- **Acknowledge** clears the release alert. **Update** changes the selected package after a separate check. Review any open render request again after changing engines.
- Use **Roll back** to return to a retained version. For an older Motion source with no retained version, put its approved package in the inbox and choose **Restore earlier version**. You can also save an edited copy with the current SDK.
- A project ZIP carries sources and saved media. Move approved engine packages separately. Switching an engine off or removing it leaves your saved media and timeline in place.

If a check fails, compare the required tool versions and make sure the folder is complete. Keep the original package and project backup. Avoid renaming files or mixing parts of different releases.
