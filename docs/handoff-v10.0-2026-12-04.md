# Handoff — RankingNW & TeamX **v10.0** (2026-12-04)

## Versioning Rule (Going Forward)
- **Current version:** **`v10.0`** (`package.json`: `10.0.0`)
- **Rule:** Increment `x` by `+1` on every release (`v10.0` → `v10.1` → `v10.2` → `v10.3` …).
- **Files holding the version in RankingNW:**
  - `package.json` (`"version": "10.0.0"` — also read by `scripts/local-media-server.mjs`)
  - `src/app/presenter/page.tsx` (`APP_VERSION = "v10.0"`)
  - `src/app/display/page.tsx` (`APP_VERSION = "v10.0"`)
  - `src/app/player/page.tsx` (`APP_VERSION = 'v10.0'`)
  - `src/app/test-phones/page.tsx` (`APP_VERSION = "v10.0"`)

---

## 1. RankingNW (`/Users/mac/GitHubLocal/RankingNW`)
- **Active Git Branch:** **`standard`** (renamed from `halloween`; pushed to `origin/standard`).
  - *Do not work on `main` (`v9.4.20` legacy snapshot).*
- **Live Hosting:** Leaseweb VPS (`82.192.67.191`) → `https://ranking.pinkmilk.eu` (deploy via `npm run deploy`).
  - Old Vercel Git integration (`sirklaas/ranking`) has been **disconnected** via `vercel git disconnect`.
- **Single Engine, 3 Show Packs:**
  - `rankingengine/packs.ts`: **`DEFAULT_SHOW_ID = 'standard'`**, `PACK_LIST = [standard, halloween, christmas]`.
  - All 3 shows (`standard`, `halloween`, `christmas`) share the exact same game engine and only swap JSON questions, media files (`public/shows/<id>/media/`), and theme colors.
  - Includes Pub-style DIY player self-registration (no Excel), balanced teams, orange happy-show phone UI, and compact Top 3/Top 10 voting.
- **MacBook Local Media Helper (`http://127.0.0.1:4322`):**
  - Installed as a permanent macOS LaunchAgent: `~/Library/LaunchAgents/eu.pinkmilk.ranking-media.plist` (`RunAtLoad: true`, `KeepAlive: true`) — starts automatically on MacBook reboot and auto-restarts on crash.
  - Installed macOS URL handler app `~/Applications/RankingMediaStarter.app` (`ranking-media://start`).
  - Clicking **Start Ranking game** in Presenter calls `ensureLocalMediaHelper()` (`src/lib/displayMedia.ts`): checks `127.0.0.1:4322/health`, triggers `ranking-media://start` if stopped, and notifies if still unreachable.
  - Reusable installer for any other MacBook: `scripts/install-media-helper-autostart.sh`.
- **Verification:** `npm test` **64 / 64 passing**, `npm run typecheck` **0 errors**.

---

## 2. TeamX (`/Users/mac/GitHubLocal/teamx`)
- **Live Hosting:** Leaseweb VPS (`82.192.67.191`, `/var/www/teamx/`) → `https://teamx.pinkmilk.eu`.
- **Editable Short TeamFun Links:**
  - `teaminput/index.html` & `teaminput/js/script.js`: `TeamFun link` is now an editable fill-in field (`https://teamx.pinkmilk.eu/ [ slug ]`) on both new and existing show cards (with an `Open ↗` link).
  - `teamfun/teamfun.js` & Nginx: root-level slugs (`2–40` chars, case-insensitive) like `https://teamx.pinkmilk.eu/hoorn` or `https://teamx.pinkmilk.eu/XA` open that exact show's TeamFun gallery **independent of `priority`**. Legacy `/teamfun/<code>` URLs still work.
- **Universal Photo App URL & Matching Universal QRs:**
  - `https://teamx.pinkmilk.eu/photo` → redirects to `/phone/media.html`, which now automatically resolves the active **`priority = 1`** show in PocketBase `teamx` when no `showId` query param is provided.
  - Both universal QRs share the exact same look & feel (circular purple dots `#7D0E7B`, deep navy blue `#061656` inner circles & badge, 1.6-module white quiet zone, EC-H, Apple Vision scan-verified):
    - **Universal Game QR (QMK):** `teams/join-qr.png` → `https://teamx.pinkmilk.eu/teams/join-qr.png` (decodes to `https://teamx.pinkmilk.eu/phone/`)
    - **Universal Photo App QR (Camera):** `teams/photo-qr.png` → `https://teamx.pinkmilk.eu/teams/photo-qr.png` (decodes to `https://teamx.pinkmilk.eu/photo`)

---

## 3. PocketBase Live Cleanup
- Removed test players **Koos** and **Klaas** from `playerData` on `teamx` record `bybd0r05bfcwgik` (`Moord op het Topmodel - Hoorn`, `priority = 1`).
