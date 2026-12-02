# Ranking to do — comparison with Pub

**Assessment:** 2 December 2026  
**Scope:** local `RankingNW` working tree compared with local `pub`, including current changes. This is a prioritized work list, not a certification of production readiness. Pub is the reference for useful operational features, not proof that Pub itself is flawless. Ranking has different game mechanics and already contains substantial resilience work.

## What the checks show

- Ranking is on `halloween`, commit `55738d7`, three commits ahead of its recorded remote, with extensive modified, deleted and untracked code and media. These local changes are part of this assessment; whether they are deployed is unknown.
- `npm run typecheck` passed. `npm test` produced **55 passes and one failure**: the local-media server test could not bind to `127.0.0.1` because this assessment environment returned `EPERM`. This does not establish a defect in the helper; rerun where local ports are permitted. `npm run lint` fails because it invokes `next lint`, which is not a valid command in the installed Next version.
- No fresh production build, real backend rehearsal, production inspection, physical phone, Safari, projector, audio or Flic test was completed here. Older task lists and handoffs are useful but some refer to earlier implementations. Treat their open items as leads to recheck, not current facts.

## P0 — address before relying on a live show

### 1. Remove exposed upload credentials and secure privileged endpoints
- **Evidence:** `src/app/api/ftp-upload/route.ts` contains a hard-coded fallback FTP password, accepts an unauthenticated upload, joins a caller-supplied filename to a temporary path, and connects with `secure: false`. `src/app/api/pb-auth-test/route.ts` exposes privileged authentication diagnostics. Whether these endpoints are publicly reachable or the credential still works has not been tested.
- **Do:** Treat the credential as compromised and rotate it; remove hard-coded credentials and historical exposure as appropriate. Disable unused endpoints or require proper operator authorization; validate filenames, types and size, prevent traversal, and use an encrypted transfer mechanism. Review all state-changing routes and PocketBase rules for equivalent access problems. Do not copy secrets into reports.
- **Done when:** anonymous and malicious requests are rejected, uploads cannot escape their intended directory, old credentials no longer work, and legitimate operator workflows pass.

### 2. Capture and release the actual intended version
- **Evidence:** numerous uncommitted changes and untracked source/media files; the package version alone cannot identify what is running. `docs/handoff-live-show-hardening-2026-12-01.md` warns the local hardening may not be deployed.
- **Do:** inventory the working tree with its owner, preserve desired code and assets, produce a reproducible revision and media manifest, build it, back it up, and deploy only the verified release. Record source revision, build identity and deployment time; retain a tested rollback.
- **Done when:** the operator can identify exactly what is running and restore the prior working release. Do not discard existing changes while preparing the release.

### 3. Prevent a Display reload from clearing people already joined
- **Evidence:** `src/app/display/page.tsx` calls `reset_joined_players` when loading the latest session on phase `01/01` if people have joined. That action also clears other game data in `src/app/api/session-state/route.ts`.
- **Do:** remove automatic destructive resets from Display startup; make reset an explicit, confirmed presenter action scoped to the intended session. Preserve state on refresh and reconnect.
- **Done when:** reloading Display during check-in preserves joins, votes and other session state; a deliberate reset affects only the selected show.

### 4. Make cue changes responsive under load
- **Evidence:** `src/app/presenter/page.tsx` starts telemetry on a two-second interval without a single-flight guard; `src/app/api/session-state/route.ts` deletes Zitten votes sequentially before completing a `07/*` phase update.
- **Do:** make polling single-flight with cancellation/timeouts. Redesign vote cleanup so it does not block cue delivery, while preserving isolation between questions and avoiding deletion of new votes; use a question/round identity and bounded cleanup where appropriate.
- **Done when:** slow PocketBase and 60–100 existing votes do not cause an accumulating request backlog, lost votes or delayed/incorrect phase transitions. Measure the result with a realistic load.

### 5. Confirm player registration and votes instead of assuming success
- **Evidence:** `src/app/player/page.tsx` stores the selected name before `join_player` completes and does not check the HTTP response, provide a timeout, or retry. Ranking already has vote idempotency and reliability tests; the remaining issue needs end-to-end verification across every round.
- **Do:** show joining/pending/failed states, check server acknowledgement, reconcile after reconnect, and retry safely. Apply the same visible acknowledgement and safe retry contract to all voting and choice flows.
- **Done when:** a phone cannot claim success for an unsaved join or vote, retries do not duplicate results, and the presenter can see missing participants.

### 6. Recover from backend interruptions and authentication expiry
- **Evidence:** Display without an explicit session calls PocketBase directly before its cached session API (`src/app/display/page.tsx`); `src/lib/pbServer.ts` checks local token validity but has no demonstrated retry after a backend rejects an otherwise locally valid token.
- **Do:** prefer the session API and explicit session ID with bounded retry and a visible stale/offline state. Add controlled reauthentication on rejected server credentials, retrying only safe/idempotent operations; verify actual PocketBase behavior after restart and token invalidation.
- **Done when:** a brief backend/network interruption and token rejection recover without a container restart, misleading success, wrong session, or duplicated action.

### 7. Make finale state durable and recoverable
- **Evidence:** `src/lib/endgameSession.ts` persists to PocketBase best-effort and silently catches failures; RAM and a temporary file are used locally. Container replacement can lose temporary state. Pub has snapshot/restore infrastructure in `src/lib/snapshots.ts` and `src/app/api/snapshots/route.ts`; an equivalent Ranking restore workflow was not found in this review.
- **Do:** expose persistence failures and retry safely, provide session-scoped durable snapshots before destructive changes, and implement an operator-friendly restore with an audit trail. Verify that recovery covers scores, cards, used cards and all relevant round state.
- **Done when:** a simulated backend failure and container replacement do not silently lose acknowledged state, and a tested restore returns the correct session without affecting another.

## P1 — match the operational standard for a show

### 8. Prove session isolation and reset behavior
- **Evidence:** Ranking has session-scoped finale storage and explicit session links in current code, and unit tests cover some isolation; the older `tasklist.md` contains warnings that may predate these changes. Not all direct PocketBase writes or multi-process paths are covered by the in-process queue (`src/lib/sessionMutation.mjs`).
- **Do:** audit all presenter, pre-presenter, display, phone, remote, finale and reset paths. Run two shows concurrently in one browser and against a real backend, including reload, stale links, retries and restart. Either enforce a single app process or use concurrency controls shared across processes.
- **Done when:** actions on show A cannot mutate show B, no vote or reveal is lost, and wrong or ambiguous join codes fail visibly.

### 9. Verify local media and honest pre-show readiness
- **Evidence:** Ranking includes a local media helper and pack manifest tests; the helper HTTP test was blocked here by sandbox permissions. The handoff identifies an unverified Safari HTTPS-to-loopback scenario; the older task list reports potentially misleading preload completion, which needs rechecking against current code.
- **Do:** verify the helper and all three pack manifests on the actual show Mac, test media bodies/range requests and decoding in Safari from the production HTTPS origin, and make missing files, failed caching and blocked access clearly visible. Provide a practical fallback and test autoplay/audio.
- **Done when:** the operator sees an accurate readiness result and can run the agreed local-media scenario with external network disabled, without assuming the whole game works offline.

### 10. Verify Presenter–Display synchronization and control
- **Evidence:** `src/lib/localDisplaySync.ts` and `src/lib/cueSync.mjs` implement local synchronization and a durable cue queue. The handoff notes that local synchronization depends on same browser/origin; actual venue behavior is unverified.
- **Do:** display connection/queue status and clear instructions, and test rapid next/back, Flic, focus loss, browser reload, outage/reconnect and cross-browser failure. Define which cues may be coalesced and which must never be skipped.
- **Done when:** Display never rolls back, operator knows when changes are queued, and recovery preserves the intended sequence.

### 11. Complete universal QR and player entry integration
- **Evidence:** `docs/handoff-universal-qr-router-2026-12-01.md` describes Pub integration and lists Ranking/TeamX work as next steps; it is a handoff, not proof of present deployment state.
- **Do:** inspect current TeamX and Ranking routes, implement any missing Ranking target and mutually exclusive selection, preserve exact show/session identity, and verify both destinations serving printed QR codes. Include the photo app return journey and mobile-data instructions where appropriate.
- **Done when:** an existing printed QR leads a real iPhone and Android phone to the correct Ranking show and back from the photo app, with an understandable fallback if unavailable.

### 12. Exercise all three show packs and the entire game
- **Evidence:** pack tests verify registered files and structural content for Standard, Halloween and Christmas; prior documented browser rehearsal covered six simulated phones and representative Standard phases, not all questions, results, finale cards or physical devices.
- **Do:** run complete, isolated real-backend rehearsals for each pack; verify every question, image crop, Dutch wording, animation, audio, reveal, tie/empty result, all eight finale cards and score handling. Obtain owner approval of show content.
- **Done when:** a dated acceptance record includes pack, build, session, devices, results and unresolved issues for each complete show.

### 13. Test venue conditions, not just helper functions
- **Do:** run representative audience counts with actual phones plus simulated clients; measure latency, request backlog, bandwidth and server resources. Include weak Wi-Fi, mobile data, temporary loss, slow PocketBase, reconnect, late join, duplicate taps and a simultaneous vote burst. Rehearse on the real Mac, projector, sound system and Flic.
- **Done when:** agreed performance thresholds are met, failures are visible and recoverable, and a practical fallback is documented. Simulated clients do not substitute for physical device testing.

### 14. Finish health monitoring and operator recovery
- **Evidence:** Ranking already implements `/api/health`, phone network classification and server metrics. Pub also has health and snapshot tools; presence alone does not establish that Ranking's operator can act on all warnings.
- **Do:** verify the health display against actual failures; report backend, presenter, display, cue queue, local media and phone connection state with actionable instructions. Write a short show-day runbook for startup, test, backup, interruption, restore and rollback.
- **Done when:** an operator can detect each injected failure and recover without developer intervention or silent data loss.

## P2 — development quality and maintainability

### 15. Restore quality gates
- **Evidence:** Ranking's `package.json` uses `next lint` and has `eslint-config-next` 15 while Next is 16; Pub uses `eslint` with a matching Next/ESLint configuration. Ranking does have an extensive test suite and a typecheck command.
- **Do:** configure a compatible lint setup and fix actionable findings, then run lint, typecheck, tests and a clean production build in repeatable CI. Run the loopback integration test in an environment that allows local ports. Review dependency updates with compatibility and security testing.
- **Done when:** all gates pass on a clean checkout and results are attached to the release. A passing test suite does not replace a real show rehearsal.

### 16. Make show packs safely extensible
- **Evidence:** `tasklist.md` identifies hardcoded selector choices and incomplete runtime pack validation; current pack tests establish file presence, not semantic or visual correctness.
- **Do:** recheck the current selector and derive it from the registry if still hardcoded. Validate schema, IDs, phase keys, media and branding; reject unknown packs visibly. Test a fourth fixture without engine edits.
- **Done when:** a new pack can be added predictably and invalid packs fail before a show starts.

### 17. Clean up handover and old assumptions
- **Do:** reconcile `tasklist.md`, `rankingnwwednesday.md`, and the December handoffs against the final implementation; mark each item verified, outstanding or superseded with date and evidence. Consolidate a short current setup guide, environment configuration and recovery instructions.
- **Done when:** the next person can set up, rehearse and recover the exact release without relying on contradictory old notes.

## Suggested order

1. Contain the exposed credential and verify access controls; preserve the working tree.
2. Fix destructive Display startup, joining acknowledgements, cue blocking and backend recovery.
3. Implement and test durable recovery, session isolation and local-media readiness.
4. Restore lint/build/test gates and run isolated backend/browser rehearsals for all packs.
5. Perform the physical venue rehearsal, resolve failures, record the release identity and deploy the verified version.

**Readiness decision:** useful hardening is present, but a flawless live show cannot be promised from source inspection or unit tests. Do not mark the release show-ready until the above P0 items and the relevant P1 acceptance tests have passed on the intended release and equipment.
