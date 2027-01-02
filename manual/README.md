# Kai Media Studio guide

Open **Help → Kai Media Studio Guide** or **Help → Project Guides**. Use the sidebar in a browser, or **More → Help** on a phone. Start reading in [English](en/start.md) or [ไทย](th/start.md).

For 3.0.14 start with [Engine Manager](en/engines.md), [Motion sources](en/motion-source.md), [Camera Lab and GLB](en/previs.md) and the [Electric Runabout](en/runabout.md) project. The same topics are available in [Thai](th/start.md). The sample's three-shot edit combines a local test pattern and title, a Bloodshot study and a colour-adjusted reference with test noise. Its two Motion revisions and three saved scene entries let readers reopen sources without generating new media.

## Adding a chapter

1. Add the same short file name under `en/` and `th/`. Use one H1, a blank line, an introductory paragraph and a blank line before the next section.
2. Add its ID, without the extension, to [contents.json](contents.json). Section order also controls the previous and next buttons. Localize any new section names in `src/i18n/th.json`.
3. Link directly to another chapter such as `[Projects](projects.md)`. Put redacted demonstration screenshots under `images/` and use a descriptive caption such as `![Track a label](../images/tracking-th.png)`. Use lowercase letters, digits and hyphens for image names. The reader accepts local links and PNG images. Leave HTML, external URLs and private paths out of the text.
4. Run `npm run check:manual`, then `npm run check:mobile` for the production browser reader. Test an updated desktop build with `npm run desktop:manual`.

The first Help request loads the compiled Markdown. Vite includes the texts and screenshots in both browser and desktop builds. A reader needs no separate Markdown viewer. Contributor notes, internal test logs and release checklists stay outside the reader.

For a copyable example, use a fenced block tagged `prompt-blockout`, `prompt-reframe`, `prompt-object`, `prompt-bloodshot`, `prompt-image`, `prompt-video` or `prompt-brief`. Put only the text to paste inside it. Explain the required selection and expected result outside the block. Reserve `prompt-brief` for planning with a language model. Copying never sends a request. See [Agent prompts](en/agent-prompts.md) and [Island Run](en/bloodshot.md).

## Optional offline examples

The [example list](examples.json) names selected local project archives and MP4 previews relative to the ignored `build/` directory. It records their byte counts and SHA-256 digests. Keep the original releases and binary samples on the build machine.

1. Review each new example for portability and personal data. Use a unique filename and associate it with a chapter in Project Guides. A project may have multiple versions or just a video.
2. On a machine with the original releases, run `npm run manual:examples` to verify and stage the listed files in the ignored `manual/examples/` directory. Run `npm run check:manual -- --examples` to require a complete pack.
3. Run `npm run desktop:prepare` before building the desktop bundle. Only matching local samples are included. A missing pack leaves the guides and screenshots available. A mismatched local file stops the build.
4. On macOS use `npm run desktop:manual -- --examples` to import all samples into a disposable profile and check a restart. Add `--native` to use System Events to click the menus of the test copy by process ID. The native check needs Accessibility access.

Import in the guide asks for confirmation and always creates a new project through the existing archive validator. It keeps the current project open. Preview and import do not submit generation jobs.
