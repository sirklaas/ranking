# Handoff: Universal Printed QR Router (TeamX → Pub / Bingo / Ranking)

**Date:** 2026-12-01  
**Goal:** Keep **one universal printed QR code** across all Pink Milk live shows (PubQuiz, Crazy Bingo, Ranking) so printed cards/coasters work for every game without ever reprinting.

---

## How It Works (Already Live for PubQuiz)

The universal QR points to TeamX (`pinkmilk.eu/phone/` / `teamx.pinkmilk.eu/phone/`), which already reads the active show (`priority = 1`) from PocketBase (`pb.pinkmilk.eu`, collection `teamx`).

### 1. TeamX Admin (`teamx/teaminput/`)
- Right under the Show Name, there are toggle buttons: **`🎮 Ranking`**, **`🎉 Bingo`**, and **`🍺 Pub`**.
- **Pub (already implemented):** Clicking **`🍺 Pub`** immediately updates the PocketBase `teamx` record’s existing `url` field to `https://pub.pinkmilk.eu/phone` (clicking again clears it). No PocketBase schema change is required.
- Files updated in `/Users/mac/GitHubLocal/teamx`:
  - `teaminput/index.html` (`btn-pub-toggle`, cache-bust `v=2.7.2`)
  - `teaminput/css/style.css` (`.btn-pub-toggle`)
  - `teaminput/js/script.js` (`PUB_REDIRECT_URL`, `isPubRedirectUrl()`, `initBlankFormPub()`, toggle handler on show cards)

### 2. Universal QR Router (`teamx/phone/script-new.js`)
Inside `loadGameData()`, right after loading the active `priority = 1` record (`game`) and **before** setting `this.gameRecord = game`:

```js
const gameUrl = typeof game.url === 'string' ? game.url.trim() : '';
if (/^https?:\/\/pub\.pinkmilk\.eu(\/|$)/i.test(gameUrl)) {
    window.location.replace(gameUrl);
    return;
}
```

Because it returns before `this.gameRecord = game`, `initialize()` exits cleanly with zero flash of the old TeamX UI.

---

## What To Implement Next for **Bingo** & **Ranking**

Apply the exact same pattern so **Crazy Bingo** (`bingo.pinkmilk.eu`) and **Ranking** (`ranking.pinkmilk.eu`) work identically off the same universal printed QR:

1. **In `teamx/teaminput/js/script.js`**:
   - When **`🎉 Bingo`** is activated/linked on a show (or toggled active), persist the Bingo player URL (e.g. `https://bingo.pinkmilk.eu/phone` or the exact Bingo join URL) into `teamx.url` (and clear `url` when deactivated).
   - When **`🎮 Ranking`** is activated/linked on a show (or toggled active), persist the Ranking player URL (e.g. `https://ranking.pinkmilk.eu/phone` or the exact Ranking join URL) into `teamx.url` (and clear `url` when deactivated).
   - Keep the 3 toggles mutually exclusive so only one target app is active per show.
2. **In `teamx/phone/script-new.js`**:
   - Expand the allowlist regex in `loadGameData()` to allow all three Pink Milk game subdomains:
     ```js
     if (/^https?:\/\/(pub|bingo|ranking)\.pinkmilk\.eu(\/|$)/i.test(gameUrl)) {
         window.location.replace(gameUrl);
         return;
     }
     ```
   - Bump the `script-new.js?v=...` query string in `teamx/phone/index.html`.
3. **In each target app (Bingo & Ranking)**:
   - Confirm the landing URL is the single-step player join screen (name entry → automatic team/card assignment, no dead-end back-links to `pinkmilk.eu`).
   - Display should show the same universal QR (or link to it) during check-in.

---

## Deployment Checklist (Both Hosts!)
Whenever `teamx/` is updated, deploy to **both** places:
1. **Leaseweb (`teamx.pinkmilk.eu`)**:
   ```bash
   QDE_HOST=root@82.192.67.191 /Users/mac/GitHubLocal/teamx/deploy_qde.sh
   ```
2. **DirectAdmin (`pinkmilk.eu/phone/` & `pinkmilk.eu/teamx/phone/`)** — used by existing printed QRs:
   ```bash
   python3 /Users/mac/GitHubLocal/teamx/deploy_ftp.py
   ```
