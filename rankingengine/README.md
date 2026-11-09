# RankingEngine

One engine, many shows. The engine (the Next.js app in `src/` plus this folder) runs the
game flow; a **show pack** supplies everything that differs between shows.

## Show packs

```
public/shows/<id>/
  show.json   name, emoji, colours, logo, trailer,
              headings (every question/heading + media file per fase),
              finaleCards, krakende (24 + 24 traits), aliases (old saved media names)
  media/      every image and video the show uses
```

Current shows: `halloween`, `standard` (the original RankingNW show), `christmas`.

Media names in `show.json` are plain file names inside that show's `media/` folder.

## How a session picks its show

The show is chosen in `/pre-presenter` or the presenter, and saved on the session as
`headings._variant`. Without a choice: hostname (`kerst…` → christmas, `halloween…`/`creepy…`
→ halloween), else Halloween.

Every screen (display, presenter, phones) reads the session's show and resolves headings,
media, finale cards and Krakende traits through `packs.ts`. Switching show drops the previous
show's per-fase edits.

## Adding a show (Easter, Shell, …)

1. Copy a folder: `public/shows/standard` → `public/shows/<id>`.
2. Edit `show.json` (id, name, questions, cards, traits) and replace the files in `media/`.
3. Add one import line for it in `rankingengine/packs.ts`.
4. Run `npm test`. The pack tests check that every fase exists and every media file is there.

## Files

- `packs.ts`: loads the packs and resolves media URLs, finale cards and preload lists.
- `branding/`: logo, introduction, trailer title, finale card and fonts. **This is still the
  Halloween (Creepy Ranking) look for every show.** Per-show branding is the next step.
