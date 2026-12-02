# RankingNW Wednesday — reliability report

**25 November 2026** · Review of the current local working tree in `rankingnw`, compared with the relevant implementation in `pub`.

## Verdict

RankingNW has useful foundations, but I would not yet rely on it for a glitch-free show at a venue with poor Wi-Fi. The biggest issues are that display media is not guaranteed to come from the MacBook, the pre-show check can report success despite failures, and some phones can report a vote as submitted before it has actually been saved. A short internet outage can also leave Presenter, Display and phones on different phases.

The desired setup is sensible: keep the heavy show media and immediate Presenter → Display control on the MacBook; keep the Leaseweb application and PocketBase responsible for small phone traffic and durable results. Local media alone does **not** make the phone part work without a connection to the server. A venue network and internet failure need separate contingency plans.

This is a code review, not a venue or live-server audit. The working tree contains existing uncommitted changes, so these findings describe the files currently on this Mac and may differ from the deployed version. No application code or deployment was changed.

## Highest-priority findings

### 1. Heavy media is not reliably local to the MacBook

**Evidence:** `rankingengine/packs.ts` builds show media URLs under `/shows/...`; `src/app/display/page.tsx` resolves them through `motherfileService.fileUrl`. These are relative to the website's origin. When Display is opened on the Leaseweb-hosted website, the browser fetches them from that origin unless an ordinary browser cache happens to satisfy the request. There is no RankingNW equivalent of Pub's `src/lib/displayMedia.ts` local helper resolution. The RankingNW Dockerfile also copies the entire `public` folder into the server image; locally that folder is roughly 450 MB, including 167 MB of show packs, 188 MB of `pics`, and 32 MB of trailers. Sizes include assets that may not be used by the selected show.

**Impact:** First playback, cache eviction, a changed URL, or a reload can require a large download over venue Wi-Fi. Browser cache is an optimization, not a guaranteed local media vault. The current deployment also puts the files on the server, contrary to the intended architecture.

**Recommendation:** Package the selected show's actual display media on the MacBook and serve it from a local media helper, with explicit health, version and manifest checks. Route every display-only video, image, soundtrack, finale asset and sound effect to that helper. Audit hard-coded URLs as well as pack-generated ones. Keep only genuinely phone-required small assets on Leaseweb. Decide deliberately whether missing local media should block show readiness or use a visibly warned fallback; do not silently claim the show is local. Pub's helper is a useful starting point, but it probes once and can fall back to the remote origin, so copy the idea with stronger readiness checks, not an assumption that it guarantees offline playback.

### 2. Preload can say “100% cached” when media failed

**Evidence:** `src/app/pre-presenter/page.tsx` increments `loadedCount` after both success and failure; the button labels 100% as “Media 100% Gecachet”. Images call `decode().catch(() => resolve())`, which can mark a failed decode as success. Audio or video fetches check the response but do not explicitly consume and validate the full body. The list comes from the show manifest plus selected engine sounds, and needs checking against every actual playback path. Its media classification treats anything other than a recognized video extension as an image, so audio returned by the manifest requires particular attention.

**Impact:** A green readiness indicator is not proof that all required media is fully available, decodable, retained, and playable on the actual Display browser.

**Recommendation:** Show separate attempted, verified and failed counts; never show ready with errors. Validate all show assets and the local helper version before doors open, test the actual playback URLs, and clearly list missing files. A durable on-disk media package is preferable to relying on HTTP cache. Check the complete manifest against runtime media references and include audio and fonts correctly.

### 3. Phone votes can look successful before they are saved

**Evidence:** `src/components/top3/Top3Player.tsx` and `src/components/top10/Top10Player.tsx` invoke the async vote callback without awaiting it and immediately set `submitted`. `src/components/krakende-karakters/KrakendePlayer.tsx` similarly records the choice locally and displays confirmation immediately; its wrapper awaits a service which returns a boolean, but does not check that result. See the corresponding `src/modules/fases/.../PlayerView.tsx` wrappers.

**Impact:** With a dropped request, a player can see a success screen even though no vote was stored. The Krakende local choice can also survive on the phone without proving server receipt. This is particularly risky when dozens of phones submit together.

**Recommendation:** Explicitly distinguish sending, saved, and failed. Confirm only after a server acknowledgement; retain the selected answer on failure and offer retry. Give each vote a stable idempotency key scoped to show, round and player, so an ambiguous timeout can be retried without counting twice. Check server responses, including false return values, and show the presenter received versus expected counts before moving on. Test each voting round independently.

### 4. A brief outage can cause phase disagreement

**Evidence:** Presenter broadcasts the new phase locally before attempting PocketBase writes (`src/app/presenter/page.tsx`); it retries three times then reports failure. Display protects some local fields against polling for only four seconds (`src/app/display/page.tsx`). After that, an old server response can overwrite the local phase. The session endpoint can return a cached record with `stale: true` on a backend failure (`src/app/api/session-state/route.ts`), while the display and phone polling paths do not visibly act on that flag. The local synchronization requires the same browser origin and browser storage context; it cannot be assumed across different browsers, profiles or origins.

**Impact:** Display may advance while phones remain behind, then potentially revert when the older server state is read. Local control does not mean phones can vote through an internet outage, and opening Display for the first time still requires an initial session.

**Recommendation:** Assign each cue a show/session ID and monotonically increasing revision. Apply it locally immediately, queue unsent cues durably on the Mac, retry in order, and do not let an older server revision roll back Display. Surface pending/failed synchronization and stale state on Presenter and phones. Define what happens if the presenter continues during an outage and ensure late retries cannot reopen an old vote or overwrite a newer phase. Reconcile after recovery and rehearse with actual disconnections. Pub's `src/lib/cueQueue.ts` is a useful pattern, but its in-memory queue alone is not durable across a reload.

### 5. Phone bandwidth and server pressure need measurement

**Evidence:** `src/app/player/page.tsx` polls the full session endpoint every 1 second plus up to 300 ms jitter, with a single-flight timeout. The endpoint returns the full session record, not a phone-specific compact view. At 120 connected phones that is roughly 104 polls/second before network delays and other requests; actual payload and traffic depend on session content. The 1.5-second RAM cache reduces database reads, but not phone-to-server responses. Polling errors are silently caught in that path. Display also polls, and some rounds run additional polling. `src/app/player/page.tsx` and the finale phone view link to a separate external photo/video application; its upload limits and behavior were not audited here. Finale cards can also load images on phones.

**Impact:** Many repeated responses and simultaneous writes can congest weak Wi-Fi or the server even if individual assets are small. Unrestricted or poorly timed photo/video use could compete with votes. This is a risk to measure, not a claim that the current server cannot handle the load.

**Recommendation:** Measure transferred bytes and request rates per phone for each round, including fresh load, reconnect and simultaneous voting. Send a compact phase-specific phone payload, avoid repeatedly sending full vote arrays and metadata, and consider conditional responses or a lightweight event stream with a polling fallback. Set a practical per-phone and aggregate bandwidth target based on venue tests. Audit the separate photo app, enforce small file limits/compression where it actually uploads, and disable or schedule uploads away from voting when connectivity is poor. Verify card sizes on phones. Do not assume a 120-phone simulation in one browser reproduces 120 real devices on venue Wi-Fi.

## Other findings

- **Fonts and QR:** Display and player reference Google Fonts; Display has an external QR service fallback (`src/app/display/page.tsx`, `src/app/player/page.tsx`). Bundle the needed fonts locally, generate QR locally, and print a backup short join URL/code. Test cold startup with external services blocked.
- **Session selection:** Pre-presenter reads `id=latest` (`src/app/pre-presenter/page.tsx`). Explicitly bind pre-presenter, presenter, display, phone join code and preload manifest to the same show/session; verify their IDs before starting. Avoid using a merely latest session as proof it is the intended show.
- **Playback:** `src/components/common/DisplayVideo.tsx` has recovery attempts after a user gesture and a frame-hold fallback. Rehearse each actual video and audio output on the Mac and connected display, including autoplay permission, audio routing, sleep prevention and an unplug/reconnect. A media load error should be visible to the operator, with a defined fallback.
- **Build reliability:** `next.config.ts` sets `typescript.ignoreBuildErrors: true`, so a successful build does not establish type correctness. Run a separate type check and fix regressions before release; do not disable the flag without checking existing errors first.
- **Operations:** The deployment command rebuilds the service, while Compose specifies `restart: always` and CPU/memory limits. Do not deploy during a show; test a server restart, database interruption, and recovery under realistic load. Monitor server resource use and database latency before deciding whether limits need adjustment.
- **Configuration:** The Compose file contains a database administrator credential. Security is not the focus of this report, but accidental changes or credential rotation could interrupt shows; move secrets to the established secret store and rotate the exposed credential through a planned maintenance process.

## Recommended order of work

1. Make vote acknowledgement truthful, retryable and idempotent; show received counts and test simultaneous submissions.
2. Establish a MacBook media package and local helper, route all display media to it, and replace the current preload indicator with a real readiness check.
3. Add ordered, durable cue synchronization and revision-based reconciliation; make connection and stale-state status visible.
4. Reduce and measure phone payloads; audit the external photo app and restrict uploads during critical moments.
5. Bind all screens to the intended show, remove nonessential external dependencies, and run the rehearsal below.

## Rehearsal and acceptance checklist

- Before leaving: verify the exact deployed build and local media pack match; validate every selected-show asset and test audio/video on the actual MacBook and display. Print the join code and keep a manual running order and backup media available.
- At the venue: use the same browser, profile and origin for Presenter and Display; verify local synchronization, audio and full-screen output. Connect representative real phones to the intended network. Keep the Mac on power and prevent sleep.
- Simulate weak Wi-Fi and packet loss, then disconnect and restore internet separately from local Wi-Fi. Check what Presenter and Display can still do, what phones see, whether votes remain pending, and whether all screens converge without a phase rollback.
- Run every round with the expected maximum audience, including simultaneous joins, votes, retries, a phone refresh, screen lock/unlock and reconnect. Compare server counts with known submitted answers and ensure retries do not duplicate votes.
- Confirm a missing media file, failed playback, failed vote, stale server state and a stopped helper each produce an obvious operator warning. Record recovery times and decide beforehand when to pause the show or use the manual fallback.
- Repeat a cold-start test: close the browser, restart the Mac/helper, start the selected show and verify assets without relying on a previously warm browser cache.

## Verification performed

Read the current RankingNW show, display, presenter, phone, session, polling, media, deployment and voting code, and compared relevant Pub media and cue mechanisms. `npm test` passed: **38 tests, 0 failures**. These tests do not establish venue Wi-Fi resilience, real-device load capacity, live deployment configuration, end-to-end voting reliability, or offline media playback; those remain to be tested. No live server was accessed and no network failure/load test was performed for this report.
