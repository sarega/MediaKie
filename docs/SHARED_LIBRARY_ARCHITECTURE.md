# Shared Library and editable production (2.12.0)

## Boundaries

- Workspace = navigation and generation composer (Image, Video, Audio, 3D); project = creative work/container, generation history, working bin and Studio brief/board. New project starts with empty history/bin.
- Shared Library = durable master asset catalog, independent of source-project history. Every source project asset is indexed with a stable master identity (origin project + asset ID); source-project ID/name enable search. Catalog labels may be edited independently of local project aliases. Attachments have locally resolvable URLs and a globalAssetId; they don't create new master entries. Same-volume hard links share immutable media bytes.
- Edit = named visual/audio sequence within a project. Existing sequence is Main edit; the current sequence retains the legacy export shape and other named sequences persist alongside it. Editor inputs/undo/preview are isolated on switch. Export uses the selected edit only. Asset deletion guards include all edits and reference sheets.
- Reference sheet = named group of image assets plus continuity notes, typed character/location/object/style. Project defaults and shot-specific references resolve to deduplicated asset IDs before existing model input-limit validation. No automatic paid generation.
- No agent required for cataloging, import, attachment, draft edits, persistence, preview or export. Future Agent Bridge should use the same validated commands and revision checks as manual UI, not direct JSON modifications.

## Migration and storage safety

Existing files and manifests remain in place, with no destructive migration. Old journals/catalog entries are indexed when opened or when All projects is first requested. Master metadata and media are stored under data/shared-library/index and data/shared-library/media. Master images can be reused even after removing their source project's generation log. A project ZIP contains its own working-bin media; backup the whole data directory to include the pool. Remote-only unavailable entries are listed but cannot be attached. No global permanent-delete UI in this phase. Don't edit media files in place outside the app, as a hard link refers to the same underlying bytes.

## Next phases

- Independent generation sessions and collection taxonomy, versioned reference sheets with front/back/side/pose/view labels and cross-project sheet catalog, bulk metadata editing, master trash with dependency check, global backup/import and missing-file relinking.
- PromptPrim interop via explicit import/export or typed bridge; avoid two independent sources of truth for the same asset identity.
- Agent commands for project/asset/sheet/timeline operations with approval and budget policies; later reference-video analysis, beat/downbeat and shot structure, original creative direction, batch creation, review and manual edit. No requirement to keep a conversational model waiting on provider jobs.
- Verify browser interactions on actual Mac visual workflow with existing projects. Storage and rendering regression tests are isolated and do not make paid requests.
