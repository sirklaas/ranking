# RankingNW — Live-Show Hardening Handoff (2026-12-01)

## Context
`RankingNW` already has substantial WiFi/live-show hardening in the local working tree (`halloween` branch):
- Single-flight phone polling (`useSingleFlightPoll`) with ETag/304 compact payloads (`phonePayload.mjs`)
- Durable Presenter cue queue (`cueSync.mjs`) + 0ms local Presenter→Display sync (`localDisplaySync.ts`)
- Local MacBook media helper on `http://127.0.0.1:4322` (`displayMedia.ts`, `scripts/local-media-server.mjs`)
- Server-side session RAM cache + stale-while-error fallback (`sessionCache.mjs`, `/api/session-state`)
- Serialized, idempotent vote mutations (`sessionMutation.mjs`)
- Self-hosted fonts (`rankingengine/branding/fonts.css`)

This handoff captures the **remaining failure points** that can still break during a live show (especially on slow/congested venue WiFi) and the exact plan to fix them tomorrow.

---

## Priority Fix List (for Tomorrow)

### 1. Commit, verify, and deploy the working tree (Operational — First/Last)
- **Current state**: Branch `halloween` is 3 commits ahead of `origin/halloween` with many uncommitted modifications and new files (including the WiFi hardening modules above).
- **Risk**: If the Leaseweb Docker container (`docker-compose.yml`) hasn't been rebuilt from this working tree, none of the new resilience is live.
- **Action**: After landing the fixes below, run the test suite (`tests/`), commit cleanly, push, and rebuild/deploy the Leaseweb container.

### 2. Presenter telemetry polling piles up on slow WiFi
- **Where**: `src/app/presenter/page.tsx` (lines ~394–444, `pollTelemetry`)
- **Problem**: Uses raw `setInterval(pollTelemetry, 2000)` with no single-flight guard, no `AbortController`, and no timeout for `/api/session-state`, `/api/zitten-vote`, and `/api/krakende-vote`. On slow WiFi, requests stack up and can saturate Safari's 6-connection-per-origin limit, stalling Presenter cues.
- **Fix**: Replace with `useSingleFlightPoll` (or add an in-flight ref + `AbortController` with ~5s timeout) and parallelize/cancel cleanly on slide change.

### 3. Display initial load hits PocketBase directly before `/api/session-state`
- **Where**: `src/app/display/page.tsx` (lines ~183–225, `loadSessionData`)
- **Problem**: Without `?session=...`, Display calls `rankingService.getAllSessions()` directly from the browser to `pb.pinkmilk.eu` before calling `/api/session-state?id=latest`. If PocketBase is slow or blocked on venue WiFi, startup fails instead of using the cached Next.js proxy.
- **Fix**: Call `/api/session-state?id=latest` first (with timeout + retry) and only fall back to direct PocketBase if the API route itself is unreachable.

### 4. Blocking sequential `zitten_votes` deletion inside `withSessionMutation`
- **Where**:
  - `src/app/api/session-state/route.ts` (lines ~188–195 in `reset_joined_players`, and lines ~245–258 on `07/*` slide changes)
  - `src/app/api/zitten-vote/route.ts` (lines ~158–160 in `DELETE`)
- **Problem**: Deletes old `zitten_votes` one-by-one in a sequential `for` loop while holding the session mutation lock, before updating `current_fase`. Jumping back/forth on a `07/*` slide with 60–100 votes blocks the slide change and queues all incoming mutations behind 60–100 sequential PocketBase `DELETE` calls.
- **Fix**: Update `current_fase` first (or batch deletes with `Promise.allSettled` in small chunks / run cleanup outside the critical path) so slide transitions are instant.

### 5. PocketBase admin auth has no 401 auto-recovery
- **Where**: `src/lib/pbServer.ts` (lines ~39–51)
- **Problem**: `getServerPocketBase()` only checks `serverPb.authStore.isValid` locally. If PocketBase restarts or invalidates the admin token mid-show, API routes keep returning 401/500 until the Node container restarts.
- **Fix**: Add a helper/wrapper (or clear `authStore` and re-authenticate once on 401/403 from PocketBase) so the server self-heals automatically mid-show.

### 6. Player `join_player` has no timeout, retry, or failure feedback
- **Where**: `src/app/player/page.tsx` (lines ~764–778, `handleNameSelection`)
- **Problem**: Single fire-and-forget `PATCH /api/session-state` (`action: 'join_player'`) with no timeout or retry. On flaky WiFi, the player thinks they joined, but Display never shows their blue dot and Presenter's expected-vote count is off.
- **Fix**: Add an 8s `AbortController` timeout + automatic retry (and/or reconcile on the next poll if `selectedPlayerName` is not yet in `joined_players`).

---

## Pre-Show / Safari Operational Checks (Verify Tomorrow)

### 7. Local Media Helper (`http://127.0.0.1:4322`) in Safari on HTTPS
- **Where**: `src/lib/displayMedia.ts`, `scripts/local-media-server.mjs`, `scripts/start-local-media.command`
- **Check**: Verify in **Safari** on macOS against `https://ranking.pinkmilk.eu` that Safari allows `fetch('http://127.0.0.1:4322/health')` and `<video src="http://127.0.0.1:4322/...">` without mixed-content blocking. If Safari blocks `127.0.0.1` from HTTPS, consider `http://localhost:4322` (Safari treats `localhost` as potentially trustworthy) or a local TLS proxy, and surface a loud red warning banner in Presenter if the local helper is unreachable on a non-localhost origin.

### 8. Local 0ms Presenter→Display Sync (`BroadcastChannel` + `localStorage`)
- **Where**: `src/lib/localDisplaySync.ts`
- **Rule**: Presenter and Display **must** run in the **same browser** (e.g., both regular Safari windows, not Private Browsing) and on the **same origin** (`https://ranking.pinkmilk.eu`), otherwise 0ms local sync will silently not fire.

### 9. External Photo App during Trailers
- **Where**: `src/components/common/TrailerTitleCard.tsx` (`https://www.pinkmilk.eu/phone/media.html`)
- **Rule**: On very weak venue WiFi, toggle `_disablePhotoApp` on so players aren't uploading/loading photos while polling/voting.

---

## Suggested Order of Execution Tomorrow
1. Fix **#2** (Presenter single-flight telemetry) + **#3** (Display startup via `/api/session-state`)
2. Fix **#4** (non-blocking/batched `zitten_votes` cleanup) + **#5** (PocketBase 401 auto-reauth)
3. Fix **#6** (Player `join_player` timeout + retry/reconcile)
4. Test **#7** (Safari mixed-content check for `127.0.0.1:4322` vs `localhost:4322` on HTTPS)
5. Run all tests (`node --test tests/*.test.mjs`), commit, push, and deploy to Leaseweb.
