# RankingNW — Bulletproof Show Upgrade & Multi-Variant Plan

> **Datum:** 8 november 2026  
> **Status:** Compleet uitvoeringsplan (opgesteld na de Crazy Bingo show-analyse van 7–8 november 2026 + code-audit van `RankingNW v9.4.51`).  
> **Doel:** RankingNW net zo onverwoestbaar, 0 ms responsief en internet-onafhankelijk maken op de MacBook als Crazy Bingo, inclusief een dedicated `/pre-presenter` scherm om vóór de show van variant (**Standaard**, **Halloween**, **Kerst**) te wisselen, teams/spelers klaar te zetten en alle lokale media te pre-cachen.

---

## Inhoudsopgave

1. [Fase 0: Grote Opschoning zonder Verlies (`_archive/` Structuur)](#fase-0-grote-opschoning-zonder-verlies-_archive-structuur)
2. [Fase 1: QDE Server Migratie (Weg van Vercel naar QDE Port 3000)](#fase-1-qde-server-migratie-weg-van-vercel-naar-qde-port-3000)
3. [Fase 2: MacBook is de Baas (BroadcastChannel + localStorage 0 ms Sync)](#2-stap-1-macbook-is-de-baas-broadcastchannel--localstorage-0-ms-sync)
4. [Fase 3: Geen Bevroren Kliks (→ / Flic 2 Wachtrij) + Focus Bewaker](#4-stap-3-geen-bevroren-kliks---flic-2-wachtrij--rode-focus-rand-op-presenter)
5. [Fase 4: Single-Flight Polling & Server RAM-Cache (Geen Polling Storms)](#5-stap-4-single-flight-polling-timeout-bescherming--server-ram-cache)
6. [Fase 5: Halloween NW & Multi-Variant Engine (Halloween, Standaard, Kerst)](#3-stap-2-pre-presenter-voorbereidingsscherm--multi-variant-show-engine)
7. [Fase 6: Pre-Presenter & 100% Lokale Media Preloader (0 CDN Requests)](#6-stap-5-media-dieet-lokale-fontsd3qr--cache-control-immutable)
8. [Fase 7: Universele Flic 2 Integratie](#7-stap-6-universele-bluetooth-flic-2-knop-keynote--crazy-bingo--rankingnw)

---

## Fase 0: Grote Opschoning zonder Verlies (`_archive/` Structuur)

Om het project overzichtelijk en professioneel te maken verplaatsen we alle losse scripts en oude testbestanden naar een veilige `_archive/` boomstructuur. **Er wordt niets weggegooid.**

- `_archive/legacy-plans/`: `PLANNING.md`, `PLANNING_LEGACY.md`, `PROGRESS_TOP3.md`, `krakende.plan.md`, `top3.plan`, `top3.task`, `verschil.md`
- `_archive/legacy-scripts/`: `fix-sessions.js`, `test-headings.js`, `test-pb.js`, `test-pb-toggle.js`, `test_concurrency.mjs`, `teams_script_new.js`, `teams_config.js`, `list_sessions.ts`, `FlicBridge.command`
- `_archive/legacy-code/`: `legacy_endgame/`
- `_archive/legacy-logs/`: `LOGFILE.md`, `output.txt`

Alleen de actieve code (`src/`, `Halloween/`, `Merry/`, `public/`, `tests/`, `package.json`, `next.config.ts`, `Dockerfile`, `docker-compose.yml`, `Plan.md`) blijft in de root staan.

---

## Fase 1: QDE Server Migratie (Weg van Vercel naar QDE Port 3000)

Exact zoals ingericht bij Crazy Bingo:
1. **Next.js Standalone Build:** `output: 'standalone'` toevoegen aan `next.config.ts`.
2. **Docker & Compose:** `Dockerfile` (multi-stage Alpine) en `docker-compose.yml` (port `127.0.0.1:3000:3000`, 1 GB RAM limiet, connectie direct naar lokaal PocketBase `http://127.0.0.1:8090`).
3. **Nginx Reverse Proxy:** `/etc/nginx/sites-available/ranking.pinkmilk.eu` en `halloween.pinkmilk.eu` met immutable cache-headers voor alle media en WebSocket-proxying.
4. **1-Klik Deploy Script:** `"deploy": "rsync -avz --exclude 'node_modules' --exclude '.next' --exclude '.git' ./ root@45.148.62.92:/opt/ranking/ && ssh root@45.148.62.92 'cd /opt/ranking && docker compose up -d --build'"` in `package.json`.
5. **DNS Omzetting:** A-records `ranking.pinkmilk.eu` en `halloween.pinkmilk.eu` wijzen rechtstreeks naar QDE (`45.148.62.92`).

---

---

## 1. Architectuur-Diagnose: Waarom RankingNW nu dezelfde kwetsbaarheden heeft als Crazy Bingo

Uit de code-analyse van `RankingNW` (`v9.4.51`) blijken exact dezelfde vijf knelpunten die tijdens de Crazy Bingo-show van 7 november 2026 voor vertraging zorgden:

1. **`/presenter` en `/display` op dezelfde MacBook praten via het internet (behalve in De Finale):**
   - Alleen **De Finale (`20/01`)** gebruikt nu `localStorage` (`ranking_endgame_state` in `src/modules/fases/De Finale/20-01/PresenterView.tsx` en `DisplayView.tsx`).
   - **Alle andere 5 rondes (`01/*` Intro, `07/*` Zitten & Staan, `10/*` De Top 3, `13/*` Krakende Karakters, `17/*` De Top 10)** sturen elke klik van `/presenter` (`writeFaseToPB` in `src/app/presenter/page.tsx:119-184`) eerst over het internet naar PocketBase + `/api/session-state`, waarna `/display` (`src/app/display/page.tsx:311`) elke `1500ms` via het internet pollt om te ontdekken dat er op `→` is gedrukt.
   - **Gevolg:** Als de zaal-Wi-Fi of 4G-hotspot 2 tot 5 seconden hapert, reageert het grote beamer-scherm (`/display`) op dezelfde MacBook pas seconden later op een volgende vraag, video of resultaat-onthulling.

2. **`onKey` (`→` / Flic) wacht synchroon op PocketBase vóórdat resultaten worden getoond:**
   - In `src/app/presenter/page.tsx:790-820` doet de `ArrowRight` handler bij De Top 3 (`10/*`) en De Top 10 (`17/*`) eerst `await top3Logic.showResults(...)` / `await top10Logic.showResults(...)` (die op hun beurt PocketBase over het netwerk aanroepen) **vóórdat** `setModuleStates` wordt bijgewerkt.
   - Bovendien mist `onKey` een `inFlight` wachtrij en mist `top10Logic.showResults` (`src/modules/top10/logic.ts:152`) een fresh-fetch van de laatste stemmen (waardoor de Presenter bij achterlopende state de verkeerde of lege stemmen naar `results` kan schrijven).
   - Als het `/presenter` venster per ongeluk zijn focus verliest (bijv. na een klik op `/display` of een ander venster), komen `→` / Flic-kliks niet meer binnen zonder visuele waarschuwing.

3. **Naïeve `setInterval` polling zonder Single-Flight guard of Timeout:**
   - `/display` (`1500ms`), `/player` (`1000ms`), `ZittenDisplayCounters` (`1000ms`), en `KrakendeDisplay` / `KrakendePresenter` (`4000ms`) vuren blind nieuwe `fetch()` calls af zonder te controleren of de vorige request al klaar is. Bij trage zaal-Wi-Fi (>1,5s) ontstaan opgestapelde requests en race-conditions.
   - Bij het openen van `/player` (`src/app/player/page.tsx:219`) en `/display` (`src/app/display/page.tsx:165`) roept elke browser nog rechtstreeks `rankingService.getAllSessions()` op PocketBase aan i.p.v. de gecachete `/api/session-state` route.

4. **Externe CDN-afhankelijkheden midden tijdens de live show:**
   - `src/components/top10/Top10Display.tsx:170` laadt `https://d3js.org/d3.v7.min.js` dynamisch van internet zodra De Top 10 start.
   - `src/app/display/page.tsx:354` laadt de join-QR-code live van `https://api.qrserver.com/v1/create-qr-code/...`.
   - `/presenter`, `/display` en `/player` laden Google Fonts (`Barlow Semi Condensed`) live van `fonts.googleapis.com`.
   - Als een van deze externe domeinen hapert op het zaalnetwerk, mist het scherm de QR-code, het lettertype of de hele Top 10 woordwolk!

5. **Show-varianten (Standaard / Halloween / Kerst) zitten hardcoded verspreid door de code + dubbele media in `public/`:**
   - `src/show/branding.ts`, `src/show/content.ts` en `src/lib/pocketbase.ts` importeren nu statisch uit `../../Halloween/Code/...`.
   - Daarnaast staan `TOP3_SLIDES`, `TOP3_HEADINGS` en `TOP10_HEADINGS` nog dubbel hardcoded in `src/modules/fases/Top 3/PresenterView.tsx:10`, `src/components/top3/Top3Display.tsx:18` en `src/components/top10/Top10Display.tsx:22`.
   - In `public/` staan tientallen megabytes aan dubbele video's (`/pics/*.m4v` vs `/Halloween/Video/*.m4v` vs `/trailers/Trailers/*.mp4`, plus een ongebruikte `31 MB` `top 3.m4v`, een `8,1 MB` PDF, een `5,3 MB` PNG en een `2,0 MB` `.afdesign` bestand), en `next.config.ts` mist `Cache-Control: immutable` headers.

---

## 2. Stap 1: MacBook is de Baas (`BroadcastChannel` + `localStorage` 0 ms Sync)

### Doel
`/presenter` en `/display` draaien altijd samen in Safari op dezelfde MacBook. Elke actie van de presentator (volgende fase, trailer starten, Top 3 / Top 10 resultaten tonen, Krakende Karakters wisselen, Finale-kaart kiezen/openbreken) moet in **0 milliseconden** op `/display` verschijnen — 100% los van PocketBase of de zaal-Wi-Fi.

### Exacte Implementatie

1. **Nieuw bestand `src/lib/localDisplaySync.ts`:**
   - Gebruikt `BroadcastChannel('ranking_local_sync')` én schrijft tegelijk naar `localStorage.setItem('ranking_local_session_sync', JSON.stringify(payload))` (zodat zowel `BroadcastChannel` als het `storage` event tussen Safari-vensters in <1 ms vuren).
   - Payload-structuur:
     ```ts
     export interface LocalSyncPayload {
       sessionId: string;
       ts: number;
       patch: Partial<RankingSession>; // bijv. { current_fase, top3_state, top10_state, krakende_state, endgame_state, headings, showname, playernames, nr_teams }
     }
     ```
   - Exporteert `broadcastSessionPatch(sessionId, patch)` en `subscribeToLocalSessionSync(onPatch)`.

2. **Koppelen in `/presenter` (`src/app/presenter/page.tsx`) en de fase-modules:**
   - In `writeFaseToPB(sessionId, fase)` (`src/app/presenter/page.tsx:119`):
     - Bouw eerst `updateData` op (`current_fase`, en bij `10/*`, `17/*`, `20/01` de bijbehorende module-reset).
     - Roep **als allereerste regel (synchroon, vóór `await`)** `broadcastSessionPatch(sessionId, updateData)` aan!
     - Daarna pas op de achtergrond de PocketBase write + `/api/session-state` PATCH uitvoeren.
   - In `src/modules/top3/logic.ts` (`persistState`), `src/modules/top10/logic.ts` (`persistState`), `src/modules/krakende-karakters/logic.ts` (`updateState` / `setPhase`), en `src/modules/fases/De Finale/20-01/PresenterView.tsx` (`syncState`):
     - Roep direct `broadcastSessionPatch(sessionId, { [stateField]: JSON.stringify(newState) })` aan vóórdat de netwerk-call naar PocketBase start.

3. **Koppelen in `/display` (`src/app/display/page.tsx`):**
   - Voeg een `useEffect` toe met `subscribeToLocalSessionSync((payload) => ...)`:
     - Bewaar een `lastLocalSyncTs = useRef<number>(0)`.
     - Zodra een lokale sync binnenkomt van `/presenter`, zet `lastLocalSyncTs.current = Date.now()` en merge `payload.patch` **direct** in `currentSession` en `moduleStates`.
     - In de 1500ms server-poll (`src/app/display/page.tsx:265`): als `Date.now() - lastLocalSyncTs.current < 4000`, negeer dan `current_fase` en module-states uit de server-poll zodat een vertraagde server-response nooit een zojuist lokaal doorgeschakelde slide terugzet! (Alleen `joined_players`, `teamleaders` en binnenkomende `votes` uit de server-poll worden dan gemerged).

---

## 3. Stap 2: `/pre-presenter` Voorbereidingsscherm & Multi-Variant Show Engine

### Doel
Scheid de voorbereiding vóór de show (`/pre-presenter`) volledig van het live bedieningsscherm tijdens de show (`/presenter`), en maak het wisselen tussen **RankingNW Standaard**, **Creepy Ranking (Halloween)** en **Merry Christmas Ranking (Kerst)** een kwestie van **één klik** in plaats van verschillende Git-branches of hardcoded imports.

### A. Dynamische Show Variant Registry (`src/show/variants.ts`)

1. **Verwijder verspreide hardcoded Halloween-kopieën:**
   - Haal de lokale `TOP3_SLIDES` weg uit `src/modules/fases/Top 3/PresenterView.tsx:10`.
   - Haal `TOP3_HEADINGS` weg uit `src/components/top3/Top3Display.tsx:18`.
   - Haal `TOP10_HEADINGS` weg uit `src/components/top10/Top10Display.tsx:22`.
   - Vervang de hardcoded `<img src="/assets/ranking_logo.webp" />` in `src/components/krakende-karakters/KrakendeDisplay.tsx:168` door `<ShowLogo />`.

2. **Centrale Variant Configuratie (`src/show/variants.ts`):**
   - Definieer `ShowVariantId = 'standard' | 'halloween' | 'christmas'`.
   - Elke variant in `SHOW_VARIANTS[variantId]` bevat:
     - `id`, `label`, `badgeEmoji`, `themeColors` (achtergrond-gradients, accentkleuren, glow RGB).
     - `branding`: `{ Logo, Introduction, TrailerTitle, FinaleCard }`.
     - `defaultHeadings`: de complete map van fases (`01/01` t/m `20/01`) met standaardvraag én media-bestandsnaam voor die variant:
       - **`standard`**: gebruikt `TrailerZitten.mp4`, `TrailerTop3.mp4`, `KrakendeKarakters.mp4`, `Top10.mp4`, `end.m4v`, standaard Top 3 illustraties (`/pics/Top3/verliefd.webp`, `schoonzoon.webp`, `andes.webp`, `kinderen.webp`, `crypto.webp`, `cry.webp`, `only.webp`, `geheim.webp`, `parenclub.webp`), standaard Top 10 illustraties (`/pics/Top10/pukkel.webp`, `right.webp`, `plaatje.webp`, `40dagen.webp`, `echt.webp`, `selfie.webp`, `socials.webp`, `verlies.webp`) en de 8 standaard Finale-kaarten (`ENDGAME_STANDARD_CARDS` in `endgameData.ts`).
       - **`halloween`**: gebruikt `trailercreepy.m4v` met `SpookyTrailerTitle`, Halloween Top 3 illustraties (`/Halloween/Images/Top3/dracula.webp` t/m `sinister-man.webp`), Halloween Top 10 illustraties (`/Halloween/Images/Top10/hannibal.webp` t/m `temptation.webp`) en de 8 Halloween Finale-kaarten (`ENDGAME_HALLOWEEN_CARDS`).
       - **`christmas`**: gebruikt de Kerst-trailer (`/Christmas/Video/merry-christmas-ranking-show-trailer.mp4`), Kerst-logo, Kerst-dilemma's en de 8 Kerst Finale-kaarten.
     - `resolveMedia(fileName)`: resolveert een bestandsnaam naar het juiste pad voor de actieve variant.
   - **Hoe de actieve variant wordt opgeslagen:**
     - In het `ranking` sessie-record binnen het JSON-veld `headings._variant` (bijv. `"standard" | "halloween" | "christmas"`), zodat er **geen PocketBase database-migratie nodig is** en elke sessie zijn eigen variant onthoudt!
     - Zodra de presentator op `/pre-presenter` een variant kiest, schrijft dit `_variant` én de bijbehorende standaard-headings/illustraties naar de sessie en broadcast dit direct naar `/display` en `/player`.

### B. Het `/pre-presenter` Scherm (`src/app/pre-presenter/page.tsx`)

Het `/pre-presenter` scherm is opgebouwd uit **4 overzichtelijke blokken**:

1. **Blok 1 — Show & Variant Kiezer (Bovenaan):**
   - Bestaande sessie kiezen uit PocketBase of `+ Nieuwe Show Aanmaken`.
   - Drie grote visuele kaarten voor de **Show Variant**:
     - 🌟 **RankingNW Standaard** (Paars/Goud/Blauw)
     - 🎃 **Creepy Ranking — Halloween Editie** (Spooky Oranje/Paars)
     - 🎄 **Merry Christmas Ranking — Kerst Editie** (Kerst Rood/Groen/Goud)
   - Knop **"Activeer deze Show (priority = 1)"** en **"🗑️ Reset Show naar 01/01 (0 spelers / 0 stemmen)"**.

2. **Blok 2 — Teams & Spelers Setup:**
   - **Show Naam** & **Stad** + **Aantal Teams (`nr_teams`)** + **PhotoCircle / Photo App Show-ID**.
   - **Snel-import:** Plak een lijst met namen (of sleep een `.xlsx`/`.csv` bestand zoals `assets/Halloween-spelers.xlsx` erin) en verdeel ze automatisch of handmatig over Team 1 t/m Team N (met de beproefde `001 Naam` prefix-indeling).
   - Overzichtelijke team-kolommen waar je spelers per team kunt toevoegen, hernoemen, van team wisselen of verwijderen.

3. **Blok 3 — Vragen & Media Controle per Ronde:**
   - Snelle inklapbare editor per ronde (`01 Intro`, `07 Zitten & Staan`, `10 De Top 3`, `13 Krakende Karakters`, `17 De Top 10`, `20 De Finale`) met een knop **"Herstel standaardvragen van gekozen variant"**.

4. **Blok 4 — MacBook Media Vault Check (Pre-Flight Preloader):**
   - Eén grote knop **"🚀 Controleer & Pre-Cache Alle Show Media op MacBook"** met een live voortgangsbalk (`0% → 100%`) en groene vinkjes per categorie:
     - **Intro & Zitten/Staan Video's (14x `.mp4`/`.m4v`)**: controleert HTTP 200 en laadt de volledige videobestanden in de lokale browser-cache.
     - **Ronde-Trailers (`.mp4`/`.m4v`)**: voor de gekozen variant (`trailercreepy.m4v` of de 5 standaard-trailers).
     - **Top 3 & Top 10 Illustraties (19x `.webp`)**: laadt en decodeert (`img.decode()`) alle vraag-afbeeldingen vooraf.
     - **Finale Kaarten & Audio (8x `.webp` + 6x audio `.mp3`/`.m4a`)**: `endcard_audio.mp3`, `Lawineboys.m4a`, `glass_shatter.mp3`, `star_buildup.mp3`, `sub_bass_impact.mp3`, `sparkle_chime.mp3`.
     - **Geluidseffecten (16x `.wav`/`.m4a`)**: `/sfx/tjing.wav` + alle 15 `/sfx/krakende/*.m4a` accenten + `Agile_Funk_Synth_Lead.m4a`.
   - Pas als de balk **100% GROEN** is ("Alle 62 mediabestanden staan 100% lokaal in het geheugen van deze MacBook"), klik je op **"▶️ Open Live Presenter (`/presenter?view=game`)"** en **"🖥️ Open Display (`/display`)"**.

---

## 4. Stap 3: Geen Bevroren Kliks (`→` / Flic 2 Wachtrij) + Rode Focus-Rand op `/presenter`

### Doel
Elke druk op `→` (of de Flic 2 knop) moet **onmiddellijk** reageren en mag nooit verloren gaan of dubbel vuren als het internet traag is. Daarnaast moet de presentator altijd in één oogopslag zien of het `/presenter` venster nog toetsenbord-focus heeft.

### Exacte Implementatie in `src/app/presenter/page.tsx`

1. **Synchrone State-Overgang + Asynchrone Write-Wachtrij:**
   - In `onKey` (`src/app/presenter/page.tsx:774-880`):
     - Wanneer op `ArrowRight` / `]` / `PageDown` / `1` wordt gedrukt tijdens **De Top 3 (`10/05..10/13`)** in `voting` fase:
       - Bereken **direct synchroon** `const results = top3Logic.computeResults(currentVotes)` op basis van de laatst ontvangen stemmen in `moduleStates['top3_state']`.
       - Zet `phase: 'results'` + `results` **direct synchroon (<1 ms)** in `moduleStates`, `localWriteTs.current = Date.now()`, en stuur hem via `broadcastSessionPatch` naar `/display`!
       - Start op de achtergrond `top3Logic.showResults(selectedSession.id, ...)` die ook nog eens verifieert met PocketBase en bij eventuele extra last-second stemmen het resultaat bijwerkt.
     - Doe exact hetzelfde voor **De Top 10 (`17/05..17/14`)** én voeg in `top10Logic.showResults` (`src/modules/top10/logic.ts:152`) de ontbrekende fresh-fetch uit PocketBase toe (zodat Top 10 net zo robuust is als Top 3).
     - Voeg een **Krakende Karakters `→` doorloop** toe aan `onKey`: als `currentFase` in `13/02..13/05` zit, laat `→` dan ook netjes door de 4 Krakende-fases (`positive-voting` → `negative-voting` → `positive-results` → `negative-results` → `17/01`) stappen zodat je zelfs tijdens Krakende Karakters je Flic 2 knop kunt gebruiken!
   - Gebruik een `pbWriteQueueRef` zodat opeenvolgende PocketBase writes netjes achter elkaar (in volgorde) worden afgerond zonder elkaar te overschrijven.

2. **Rode Focus-Bewaker (`windowFocused` state):**
   - Voeg op `/presenter` een `windowFocused` state toe (`window.addEventListener('focus', ...)` / `window.addEventListener('blur', ...)` + `document.hasFocus()`).
   - Wanneer `currentView === 'game'` en `!windowFocused`:
     - Toon een opvallende rode pulserende rand (`ring-8 ring-inset ring-red-600`) rond het hele `/presenter` scherm én een rode waarschuwingsbalk bovenaan: **`⚠️ VENSTER HEEFT GEEN FOCUS — KLIK HIER ZODAT DE FLIC KNOP (→) WERKT`**.
     - Zodra je ergens op `/presenter` klikt, verdwijnt de rode rand direct.

---

## 5. Stap 4: Single-Flight Polling, Timeout-Bescherming & Server RAM-Cache

### Doel
Voorkom dat trage antwoorden (>1,5s) worden weggegooid of opstapelen tot een request-storm op de server, en verlaag het aantal PocketBase queries met >95%.

### Exacte Implementatie

1. **Herbruikbare `useSingleFlightPoll` hook (`src/lib/useSingleFlightPoll.ts`):**
   - Vervangt de losse `setInterval` loops in:
     - `src/app/display/page.tsx:311` (`/api/session-state`)
     - `src/app/player/page.tsx:524` (`/api/session-state`)
     - `src/app/display/page.tsx:45` (`ZittenDisplayCounters` → `/api/zitten-vote`)
     - `src/components/krakende-karakters/KrakendeDisplay.tsx:89` & `KrakendePresenter.tsx:69` (`/api/krakende-vote`)
   - Werking van `useSingleFlightPoll(fn, intervalMs, timeoutMs = 8000)`:
     - Start nooit een nieuwe `fetch` zolang de vorige nog `inFlight` is.
     - Gebruikt een `AbortController` met een ruime timeout van **8000 ms** (zodat een request van 2 of 3 seconden op druk 4G/Wi-Fi **nooit** voortijdig wordt afgebroken, maar een bevroren socket na 8s wel netjes vrijkomt).
     - Voegt op `/player` een lichte random jitter (`1000ms + Math.random() * 300ms`) toe zodat 100 telefoons nooit op exact dezelfde milliseconde de server raken.

2. **Verwijder directe PocketBase-calls vanaf telefoons bij opstarten:**
   - In `src/app/player/page.tsx:219` roept elke telefoon bij het laden van de pagina nu nog rechtstreeks `rankingService.getAllSessions()` op `pb.pinkmilk.eu` aan.
   - Vervang dit door een call naar `/api/session-state?id=latest` (of `?code=${code}`), zodat telefoons **100% via de gecachete Next.js API-routes** lopen en nooit rechtstreeks op PocketBase inbeuken.

3. **Write-Through Server RAM-Cache in `/api/session-state/route.ts`:**
   - In `src/app/api/session-state/route.ts:181-190` doet elke `PATCH` nu twéé PocketBase calls (`update` gevolgd door een extra `getOne` verify) en zet daarna `cachedSession = null`.
   - PocketBase's `.update()` retourneert al het volledige geüpdatete record! Verwijder de overbodige `getOne` na `update`, en werk `cachedSession` direct in-memory bij (**write-through cache**) met de return-waarde van `update`.
   - Verhoog `CACHE_TTL` voor `GET /api/session-state` naar `1500ms` (omdat elke wijziging via `PATCH`, `top3-vote` en `top10-vote` de cache direct in-memory bijwerkt of invalideert).

---

## 6. Stap 5: Media Dieet, Lokale Fonts/D3/QR & `Cache-Control: immutable`

### A. Externe Runtime-Afhankelijkheden Lokaal Maken (0 Externe Requests tijdens de Show)

| Onderdeel | Huidig bestand & regel | Probleem bij slechte zaal-Wi-Fi | Oplossing |
| :--- | :--- | :--- | :--- |
| **D3.js Word Cloud** | `src/components/top10/Top10Display.tsx:170` | Laadt `https://d3js.org/d3.v7.min.js` pas wanneer Top 10 start | Plaats `d3.v7.min.js` lokaal in `public/vendor/d3.v7.min.js` (of als npm-package) |
| **Join QR-Code** | `src/app/display/page.tsx:354` | Laadt QR-code via `https://api.qrserver.com/...` | Genereer QR-code 100% lokaal als inline SVG/Canvas op `/display` |
| **Google Fonts** | `presenter/page.tsx:323`, `display/page.tsx:231`, `player/page.tsx:697`, `globals.css:1` | Haalt `Barlow Semi Condensed` & Halloween-fonts live van `fonts.googleapis.com` | Gebruik `next/font/google` (wordt tijdens `next build` lokaal meegebundeld) of plaats `.woff2` in `public/fonts/` |

### B. `Cache-Control: immutable` in `next.config.ts`

Voeg in `next.config.ts` een `headers()` configuratie toe zodat alle video's, afbeeldingen, geluiden en fonts na de `/pre-presenter` Media Check voor **1 jaar (`max-age=31536000, immutable`)** in de browser-cache van de MacBook én de telefoons blijven staan (0 MB netwerkverkeer tijdens de show):

```ts
async headers() {
  return [
    {
      source: '/(Halloween|Christmas|pics|trailers|endgame|sfx|titlecards|assets|fonts|vendor)/:path*',
      headers: [
        { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
      ],
    },
  ];
}
```

### C. Opschoning & Optimalisatie van `public/`

1. **Klein Telefoon-Logo & Banner voor `/player`:**
   - Maak `/public/assets/band-phone.webp` (`< 15 KB`, 800px breed) en `/public/assets/ranking_logo_phone.webp` (`< 15 KB`, 400px breed) voor de sticky header op `/player` (`src/app/player/page.tsx:718`).
2. **Finale Kaarten 100% `.webp`:**
   - In `Halloween/Code/finale.ts:8-64` en `Halloween/Code/media.mjs:64-71` verwijzen de 8 Halloween Finale-kaarten nu naar `.jpeg` (`betoverd.jpeg` t/m `muzikaal.jpeg`), terwijl de gecomprimeerde `.webp` versies (`betoverd.webp` t/m `muzikaal.webp`) al klaarstaan in `public/Halloween/Images/Finale/`! Verwijs direct naar `.webp`.
3. **Verwijder niet-web bronbestanden en consolideer duplicaten in `public/`:**
   - Verplaats `public/pics/Ranking_logoBG.afdesign` (`2,0 MB`), `public/pics/ranking briefing fase 01.pdf` (`8,1 MB`), `public/Creepy ranking 24.pdf` en `public/players-images-table.png` (`5,3 MB`) buiten `public/` (naar een lokale `archive/` of `assets/` map).
   - Verwijder de ongebruikte `public/pics/HaloweenTrailer/top 3.m4v` (`31 MB`) en `trailercreepy .m4v` (`14 MB` met spatie).
   - Laat `resolveMedia` naar één canonieke locatie per bestand wijzen zodat dezelfde video niet 2 of 3 keer hoeft te worden gecachet.

---

## 7. Stap 6: Universele Bluetooth Flic 2 Knop (Keynote + Crazy Bingo + RankingNW)

Met de bovenstaande aanpassingen werkt de **Flic 2 knop** op exact dezelfde manier voor **Keynote**, **Crazy Bingo** én **RankingNW**:

- **Op de MacBook M1 (Flic app v3.1.0):**
  - Stel de Flic 2 knop in op: **Click → Keyboard Command → `→` (Right Arrow)**.
- **Op de oude MacBook (Flic app v2.1.1):**
  - Wijs de Flic 2 knop toe aan hetzelfde universele **`NextSlide.scpt`** script (dat kijkt of Keynote open staat en anders `key code 124` (`→`) naar het actieve venster stuurt).
- **Wat `→` doet in RankingNW `/presenter` (100% lokaal, zonder `keynote-bridge.js` of `/api/remote` nodig te hebben):**
  - **In Intro (`01/*`) & Zitten en Staan (`07/*`)**: schakelt direct naar de volgende slide/video.
  - **In De Top 3 (`10/05..10/13`)**: 1e klik = **Toon Resultaten (Donut + Riser + Tjing)**, 2e klik = **Volgende Vraag**.
  - **In Krakende Karakters (`13/01..13/05`)**: stapt door Trailer → 24 Goede (Stemmen) → 24 Minder Goede (Stemmen) → Goede Resultaten → Minder Goede Resultaten → Top 10 Trailer.
  - **In De Top 10 (`17/05..17/14`)**: 1e klik = **Toon Resultaten (Woordwolk + Riser + Tjing)**, 2e klik = **Volgende Vraag**.
  - **In De Finale (`20/01`)**: 1e klik op trailer = **Toon 4x2 Kaarten-Grid**, klik op gekozen kaart (paused) + `→` = **Breek Glas & Onthul Uitkomst**, volgende `→` = **Terug naar Kaarten-Grid**.

---

## Samenvattend Stappenplan voor Implementatie (Volgorde)

| Stap | Actie | Bestanden | Geschatte Tijd |
| :---: | :--- | :--- | :---: |
| **1** | **0 ms Local Sync (`BroadcastChannel` + `localStorage`)** tussen `/presenter` en `/display` voor alle 6 de rondes | `src/lib/localDisplaySync.ts`, `src/app/presenter/page.tsx`, `src/app/display/page.tsx`, `src/modules/*/logic.ts` | 30 min |
| **2** | **Single-Flight Polling (`useSingleFlightPoll`) + Write-Through Server Cache** | `src/lib/useSingleFlightPoll.ts`, `src/app/display/page.tsx`, `src/app/player/page.tsx`, `src/app/api/session-state/route.ts` | 30 min |
| **3** | **Synchrone `→` / Flic Klik-Handler + Wachtrij + Rode Focus-Rand** op `/presenter` + Top 10 fresh-fetch fix | `src/app/presenter/page.tsx`, `src/modules/top10/logic.ts` | 25 min |
| **4** | **Multi-Variant Show Registry** (`standard`, `halloween`, `christmas`) + verwijderen dubbele hardcoded slides | `src/show/variants.ts`, `src/show/branding.ts`, `src/show/content.ts`, `src/lib/pocketbase.ts` | 45 min |
| **5** | **`/pre-presenter` Voorbereidingsscherm** met Variant Kiezer, Teams/Spelers Beheer & **MacBook Media Vault Preloader (0–100%)** | `src/app/pre-presenter/page.tsx` | 45 min |
| **6** | **Lokale D3 / QR / Fonts + `Cache-Control: immutable` + Media Opschoning** | `next.config.ts`, `src/components/top10/Top10Display.tsx`, `src/app/display/page.tsx`, `Halloween/Code/finale.ts` | 25 min |

---

## 8. Bijlage: Eerder QDE Migratie & Seizoens-Plan (30 oktober 2026)

*(Hieronder staat ter referentie het oorspronkelijke infrastructuur- en seizoensplan van 30 oktober 2026 bewaard.)*

### Pijler 1: Show Volledig op QDE Draaien (Infrastructuur)
1. **Next.js Frontend & API:** Standalone Docker container op QDE (`127.0.0.1:3000`), interne connectie naar PocketBase via `http://127.0.0.1:8090` (0 ms latency).
2. **Media & Photo App Hosting:** Bestanden gespiegeld naar `/var/www/ranking-media/`, geserveerd direct door Nginx met gzip/brotli en HTTP/2 caching.
3. **Directe Lokale Uploads:** `src/app/api/ftp-upload/route.ts` slaat bestanden lokaal op als de app op QDE draait, zonder trage netwerk-FTP.
4. **DNS Omzetting:** `halloween.pinkmilk.eu`, `ranking.pinkmilk.eu`, `christmas.pinkmilk.eu` $\rightarrow$ `45.148.62.92`.
5. **Geautomatiseerde Database Backups:** Dagelijkse SQLite snapshot cronjob van PocketBase naar `/var/backups/pocketbase/`.

### Pijler 2: Standaard Ranking (`main`) & Halloween Engine Samenvoegen
- **Karakters & Finale Kaarten (Standaard):** De 8 originele gouden/paarse kaarten (`creatief`, `doorzetter`, `wreed`, `dapper`, `bedrieglijk`, `beschermend`, `vreugdevol`, `sinister`).
- **Karakters & Finale Kaarten (Halloween):** De 8 Halloween kaarten (`betoverd`, `vrolijk`, `ondeugend`, `mystiek`, `gentle`, `elegant`, `wijs`, `muzikaal`).
- **Trailers & Video's (Standaard):** `TrailerTop3.mp4`, `Top10.mp4`, `TrailerZitten.mp4`, `KrakendeKarakters.mp4`, `end.m4v`.

### Pijler 3: Merry Christmas Ranking Editie
- **Aanwezige Assets (`Merry/`):** `Merry/merry-christmas-ranking-show-trailer.mp4`, `Merry/merry-christmas-ranking-show-logo-blue-gold.png`, `Merry/christmas-ranking-trailer/`.
- **De Finale Kerstkaarten (8 unieke feestdagen-rollen):** Bijv. *De Kerstman, De Grinch, Rudolph, De Kerstengel, De Sneeuwpop, De Scrooge, De Feestganger, De Chefkok*.
