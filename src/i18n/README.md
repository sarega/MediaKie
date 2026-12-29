# MediaKie interface languages

English source strings identify interface messages. Thai lives in [th.json](th.json). The catalog list in [index.ts](index.ts) supplies the Settings menu. The browser saves `kie_interface_language` for the current origin. The desktop app also writes the locale tag to `interface-language.txt` next to the window preferences and waits for the write before closing Settings. On startup it reads that file first, falling back to browser storage and then the system language. Closing without saving restores the previous language. Keep this preference separate from project data, spoken language, captions and provider configuration.

## Writing a label

- Use `ui('Shot name')` in the render path. Translate one complete sentence when word order can vary, for example `ui('Saved {0}', filename)`. Numbered slots are replaced once so a name that contains a dollar sign or braces stays intact.
- Keep button actions, routes, shortcut bindings, CSS selectors, file formats, model IDs and option values stable. Use a separate visible label and an explicit value for a translated option. Use stable data attributes for behavior that used to depend on a title or an accessible name.
- Translate strings used for assistive technology as well as visible text. Leave user-created titles, file names, roles written into saved plans, model brands, generated prompts and protocol data unchanged. Translate enum labels only when presenting them.
- The application and the settings dialog subscribe to `useLanguage()`. A separately mounted or memoized subtree that needs to rerender on a language change should subscribe too. Avoid translating at module initialization or storing translated option values.

## Adding a language

1. Add a UTF-8 JSON catalog next to `th.json` with the same English keys. Keep the same numbered slots in each message. Missing keys fall back to English.
2. Import the catalog in `index.ts` and register its BCP 47 language tag and native display name in `catalogs`. Review the first-run locale, date formatting and relative dates in ActivityLog for the new locale.
3. Extend the catalog coverage and placeholder tests in [check-language.ts](../../scripts/check-language.ts). Run `npm run check:language`, then `npm run check:workshop` to exercise live switching, cancel, save, reopen, untouched names and stable controls. Check long labels at small desktop and phone widths.
