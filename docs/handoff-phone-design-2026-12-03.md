# Handoff: phone design (player screens), 2026-12-03

Live: **v9.4.56** (branch `halloween`, commits `857bc27` + `4b1a39b`, deployed to 82.192.67.191).
Show in focus: **regular / standard**. Halloween is parked for next year.

## Goal

One consistent, "happy funny show" look and flow on every phone stage, from the wifi welcome to De Finale.

## Look (decided with Klaas)

| Element | Decision |
|---|---|
| Background | **Mango** gradient: `linear-gradient(170deg, #fff07a 0%, #ffd23f 28%, #ffa62e 62%, #e8650f 100%)`. Yellow at the top, darker orange at the bottom. |
| Logo banner | `band.webp` + ShowLogo, inset (`pt-3`, so a strip of orange shows above it), shadow `0 6px 16px rgba(90,30,0,0.4)` |
| Top line | Under the banner, left aligned, 15px semibold navy: **`player name - game title`** |
| Headings | Weight **400** (`font-normal`), white, 30px, soft text shadow |
| Step label | 15px, uppercase, wide tracking, navy, extrabold (e.g. `Intro · Aanmelden`, `Ronde 2 · De Top 3`) |
| Heading position | Every stage starts its label + heading at the same height (`pt-8` below the top line) |
| Name / choice buttons | `#16296a` navy, **2px white outline**, drop shadow `0 8px 18px rgba(90,30,0,0.5)`, 20px uppercase |
| Cards | Same as the name buttons (navy `#16296a`, white outline, same shadow) |
| Selected | Pink gradient `#ff2d86 → #c81e6a` |
| Main button | Pink gradient, white outline, 20px; centred, max 280px wide on the welcome screen |
| Accents | Gold `#ffc857` (numbers, names), cyan `#36e4e8` (done tick). **Never green.** |
| Type scale | **15 / 20 / 30 px** only (team circles are the one exception) |
| Copy | No "Kijk op het grote scherm" anywhere; waiting cards say **"Even geduld…"** |

## Per stage

- **Welkom (01/01, wifi):** label "Welkom", "Super dat je meedoet!", one line about turning wifi off (navy "Wi-Fi uit" pill), button **"Ja, ik heb wifi uitgezet"**, vertically centred in the free space.
- **Team kiezen (01/01):** "In welk team zit je?", four navy circles with gold numbers 1–4 (2×2), small hint "Tik op jouw teamnummer".
- **Aanmelden (01/02):** "Hoe heet je?" with name buttons in 2 columns, **max 60px high**, gap 12px. The link "← Kies een ander team (nu in Team N)" sits directly under the names.
- **Aanmelden 2 (01/03):** "Welkom {naam}! Je zit in:" with a card holding the pink team circle, team number, gold name and "Je bent ingelogd!".
- **Teamnaam / Teamyell / Selfie (01/04–01/06):** card "Team N · {naam}" with "Overleg nu met je teamgenoten!" (Selfie: Photo App button).
- **Teamleider (01/07):** same name grid as Aanmelden.
- **Rounds** (Zitten en Staan, Top 3, Krakende, Top 10, De Finale) share `PhoneShell`, `PhoneWait`, `ph.*`.
- **Top 3 / Top 10 voting:**
  - The round label appears only on the question (first) page.
  - The voting page uses `PhoneShell tight`, so the question sits right under the banner.
  - Name buttons are `py-2.5`, and the "Tik op een naam" hint is removed.

## Code map

- `src/components/phone/phoneTheme.tsx` is the single source of truth:
  - `PHONE_BG` and `PHONE_BGS` (A–D candidates, default B)
  - the `ph` class tokens
  - `PhoneHeader`, `PhoneShell` (props `label`, `bottom`, `footer`, `scroll`, `tight`)
  - `PhoneWait`
  - `setPhoneIdentity` (top line)
- `src/app/player/page.tsx` holds the intro stages (01/01–01/07) and the preview-mode plumbing.
- Round screens:
  - `src/components/{top3,top10,krakende-karakters}/*Player.tsx`
  - `src/modules/fases/*/PlayerView.tsx`
  - `src/components/common/TrailerTitleCard.tsx`

## Preview tool: `/phone-stages` (local, read-only)

- `http://localhost:3005/phone-stages` has tabs Intro / Achtergrond / Rondes. Each phone in a tab is an iframe of `/player?previewFase=…`.
- Single phone: `?only=<label|fase>`, e.g. `?only=Welkom`, `?only=Aanmelden 2`, `?only=10/05`.
- Preview params:
  - `previewFase`: pins the stage
  - `previewShow=standard`: pins the branding
  - `previewAck`: skips the wifi screen
  - `previewBg=A–D`: picks a background candidate
  - `slot`: separate storage per phone
  - `testName` / `testTeam`: a player who has already signed up
- In preview mode the phone **never writes** to the live session: join, DIY join, teamleader vote and reconcile are all skipped. (Before this guard, one test tap added "Emmy" to the live `joined_players`. Klaas chose to leave it.)

## Fixes made along the way

- A player who reloads during 01/01–01/03 now sees the "Je zit in" card instead of an empty screen. The phase follows from the fase, and the restore no longer forces `complete`.
- Test players (`testName`) on 01/04–01/06 get the team card again.
- Krakende shows a phase from the faseKey when its module state is missing.

## Open / next

1. Continue the page-by-page review in `/phone-stages`: **Teamyell → Selfie video → Teamleider**, then the rounds (Zitten en Staan, Krakende goed/minder/result, Top 10, De Finale).
2. Top 3 / Top 10 results and waiting pages have not been reviewed since the voting-page change.
3. Offered, not decided yet:
   - phone width variants (360 / 390 / 430) in `/phone-stages`
   - a smaller or hidden version stamp (it touches the teamleader tiles)
4. Halloween show: same components, check its branding next year.

## Rules to keep

- Bump the version before each deploy:
  - `APP_VERSION` in `src/app/{presenter,display,player,test-phones}/page.tsx`
  - `package.json` and its lock file
  - then `npm run deploy`
- No green. Fit to the viewport (only long name lists scroll inside their area). No unnecessary confirmation dialogs.
- Never write to the live session from previews.
