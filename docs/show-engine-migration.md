# Ranking show engine migration: initial inventory

The `halloween` branch at commit `28a73e1` is the current tracked baseline. Keep the existing working tree, including untracked Christmas trailer files and assets, intact while migrating. Git alone does not preserve untracked or ignored files, environment settings, or PocketBase data.

## Target

One Next.js engine with show-specific configuration, data, images, video and other assets. Halloween is the behavioral reference. New and Christmas must use their own content and must not inadvertently control Halloween sessions. Christmas content is incomplete. Further show variants should be addable without duplicating the engine.

## Findings

- The application is rooted at `src`, with publicly served assets in `public`. The existing directory layout is part of the Next.js runtime and should not be moved without updating paths and verifying the application.
- Halloween-specific titles, styles, finale cards and trailer paths are embedded in multiple views, notably `src/app/display/page.tsx`, `src/components/common`, and `src/modules/fases`. `src/lib/pocketbase.ts` also maps legacy media names to Halloween assets.
- PocketBase motherfile content can contain media names and phase data that cannot be fully inventoried by searching local files. `src/app/api/pb-motherfile/route.ts` uses a configurable record ID but also tries shared fallbacks and can create a record.
- `src/app/api/remote/route.ts` can choose a priority or most recently updated session when no explicit ID is given. Session and motherfile isolation are necessary before multiple variants can safely share a backend.
- The legacy Halloween media paths include tracked symlinks with corrected spelling. These links and indirect references need verification before moving media.
- `Merry/` contains Christmas trailer work, including untracked files. Its presence does not establish that it is ready as in-show content.
- `public` also contains unrelated applications and assets, including votes and weekplanner. They should not be classified as unused solely because the ranking engine does not reference them.

## Migration order

1. Create and verify an independent restore point covering tracked and untracked files, necessary environment configuration, and the relevant PocketBase data. Keep credentials out of version control.
2. Establish a baseline by exercising presenter, display, player, remote, phase transitions, media playback and finale with a non-production session, plus automated tests and build.
3. Inventory the live motherfile and session-dependent media as well as static paths. Distinguish confirmed in-use files from uncertain files; retain uncertain material in place until its dependencies are known.
4. Define show selection and enforce isolated data boundaries throughout client, API, realtime and remote flows. Unknown or missing show configuration must not silently select another show's live session.
5. Extract Halloween content and appearance into configuration without changing its behavior. Verify the full show against the baseline before adding New or Christmas.
6. Add separate New and Christmas configurations and media only where content is known. Clearly identify incomplete Christmas content. Verify that each variant reads and changes only its own data.
7. Move confirmed media into show-specific image and video folders, preserving URLs or updating every reference, including database content and indirect lookups. Archive only files proven unused; do not discard anything.

## Initial verification

The existing `npm test` suite passed all five tests before changes. These tests cover video playback behavior and PocketBase admin authentication; they do not establish that a complete show or multiple isolated shows work.
