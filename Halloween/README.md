# Halloween show

This is the first stage of separating the Creepy Ranking Show from the shared Next.js application.

- `Code/slides.ts`: Halloween Top 3 and Top 10 slide text and image names.
- `Code/finale.ts`: Halloween finale card content.
- `Code/headings.mjs`: default text and media for the show’s phases.
- `Code/media.mjs`: the show’s media-name mappings and compatibility aliases.
- `Code/branding`: the Halloween logo, introduction, trailer title, finale card and font styles.
- `../src/show/branding.ts`: selects these branding components for the current show.
- `../public/Halloween/Images`: Halloween images currently used by those rounds.
- `../public/Halloween/Video`: the Halloween trailer and introduction and question videos used by the show.
- `../src`: the existing ranking application and shared game logic.

Next.js serves media from `public`, so the media folders are there. Existing assets and paths have been retained during the migration because other screens and PocketBase records may still refer to them.

This is not yet a fully configurable show engine: other Halloween branding, round data, media, and database connections remain in the application. Do not use this setup to run different shows against the same database until their sessions and show data have been isolated and tested.
