# RankingNW — task list and readiness evidence

Updated: **10 November 2026, Europe/Amsterdam**. Functional specification: [plan.md](plan.md).

`[x]` means the stated scope is implemented/verified as described. `[ ]` means unfinished or not yet evidenced. Source presence, unit-test success, browser rehearsal and live-device validation are separate milestones.

## Current evidence

| Check | Result | Scope / limit |
|---|---|---|
| Local version | 9.4.53; HEAD `55738d7` plus working-tree changes | Version does not identify the whole release |
| `npm test` | **38 passed, 0 failed** on 10 November | Includes all three pack file checks and Jef/mutation helper tests |
| `npx tsc --noEmit --incremental false` | **Passed** on 10 November | Full local TypeScript check |
| Jef browser rehearsal | **Passed**, exit 0 on 10 November | Six Standard phones in Chromium; local Next app and disposable PocketBase fixture; representative phases |
| Production source version | **9.4.53** | Read from `/opt/ranking/package.json`; no deploy performed in this assessment |
| Production container | Running; observed uptime approximately 23 hours | Health observation only |
| Production routes | `/presenter` and `/bots` returned **HTTP 200** | Does not establish successful voting against production |
| Production source comparison | Presenter, player and `rankingengine/packs.ts` SHA-256 matched local files | Other files and compiled bundle not exhaustively compared |
| Production build for this assessment | Not run | Last build/deployment elsewhere is not substituted for a fresh check |
| Real phones / projector / Flic | Not validated in this assessment | Requires hands-on rehearsal |

## P0 — finish the baseline rehearsal

- [x] Add a set selector above Show Naam in the selected session's setup.
- [x] Save the selected set to that session's `headings._variant`.
- [x] Preserve metadata while changing sets and clear old-set question overrides.
- [x] Provide a separate `/bots` session with its own Jef roster and explicit phone links.
- [x] Jefs operate real player DOM controls rather than inserting simulated votes directly.
- [x] Provide start/stop, individual phone views and last-action messages.
- [x] Exclude marked Jef rehearsals from default latest-audience selection and automatic presenter priority claiming.
- [x] Fix the reproduced team-leader lost-update path: server mutation, deduplication ledger and same-session queue.
- [x] Unit-test simultaneous leader votes, duplicate retries, self-vote rejection and queue release after failure.
- [x] Type-check the current local changes.
- [x] Complete the post-fix six-phone browser run: team/name selection, six leader votes, six Zitten votes, six Top 3 votes, stop/resume with zero then six Top 10 votes, six submissions for each trait selection, trait reveal actions, arrival at finale phase and presenter binding. The audience sentinel remained selected as latest, retained priority 1 and had no joined players; rehearsal priority remained 0. Script exited successfully. This does not assert every audience field or every browser console/network message.
- [ ] Run an independent production build of the intended release after the browser run. Acceptance: build completes and `tsc` remains clean; archive the source identity used.
- [ ] Repeat the browser rehearsal with Halloween and Kerst. Acceptance: correct set on every phone/display and correct state transitions; the current script only selects Standard.
- [ ] Rehearse one complete show against a dedicated real PocketBase backend. Acceptance: schema, authentication, votes and recovery work outside the mock fixture.

## P0 — before concurrent sessions or real audiences

- [ ] Namespace finale localStorage by session in presenter, display and related reset code. Evidence: `ranking_endgame_state` is still shared in finale presenter/display. Acceptance: two different finales in the same browser cannot change each other's card, playback state or used cards.
- [ ] Make `/pre-presenter` require/preserve the selected session ID and use explicit Presenter/Display links. Acceptance: preparing A while B is active cannot modify B.
- [ ] Audit all mutation paths for vote/reveal/reset races. The new queue covers selected server routes, not direct PocketBase client writes or multi-process deployment. Acceptance: no lost/late/cross-question votes in repeated concurrent tests.
- [ ] Verify deployed Jef/voting files and compiled runtime, not only package version and three source hashes. Acceptance: known build identity plus a dedicated live-backend rehearsal; no production audience changes during verification.
- [ ] Test QR links for exact session identity and unknown/ambiguous codes. Acceptance: real phones enter only the intended session and invalid codes fail visibly.
- [ ] Confirm all reset/re-entry behaviour with the presenter. Acceptance: joining, team-leader votes, question votes and used cards are cleared only when intended; no unrelated session is touched.

## P1 — complete support for three or more show sets

- [x] Centralise content in `public/shows/<id>/show.json` and `media/`.
- [x] Register Standard, Halloween and Christmas in `rankingengine/packs.ts`.
- [x] Validate 49 heading entries, eight cards and 24+24 traits for the current sets through the existing pack contract/tests.
- [x] Validate that configured media/alias paths exist for all three packs.
- [x] Provide distinct current Christmas Top 3 and Top 10 content; do not retain the earlier “shared Standard questions” assumption in documentation.
- [ ] Generate the main setup selector from `listShowPacks()` instead of its three hardcoded choices. Acceptance: a fourth registered pack appears without editing the presenter component.
- [ ] Define an explicit engine phase manifest and derive presenter navigation, remote navigation and required-pack tests from it. Acceptance: the 45-step live order and compatibility entries cannot drift independently.
- [x] Enable existing Gameshow/Night JavaScript titles for all eleven Zitten statements in all three sets, including each set's audio file. Phones now prefer the resolved heading and use the shared animation duration; legacy video/text fallbacks remain.
- [ ] Verify Zitten animation, phone unlock and audio timing on actual devices for every set, including late joins and heading overrides. Local timers do not guarantee synchronised playback across devices.
- [ ] Handle unknown/deleted set IDs explicitly. Acceptance: operator sees a configuration error/choice rather than silently running Halloween.
- [ ] Validate pack data at runtime/build time beyond a TypeScript cast: ID uniqueness, required fields, supported branding, valid URLs, trait/card IDs and phase keys.
- [ ] Add a temporary fourth-pack acceptance fixture. Acceptance: registry, selector, branding, media, trait choices and finale work without duplicating the engine.
- [ ] Review every newly generated image/question with the show owner. Acceptance: approved semantics, spelling, crop, legibility and no unwanted duplicates; file-existence tests alone are insufficient.

## P1 — media, control and operational reliability

- [x] Serve D3 locally for the Top 10 visualisation.
- [x] Provide local display broadcasts and single-flight player polling.
- [ ] Correct preload success reporting. Attempted files currently advance the percentage even on failure. Acceptance: errors cannot produce a “100% cached” success message.
- [ ] Verify complete media bodies, range playback and decoding after preload; test cache eviction/offline behaviour separately.
- [ ] Inventory and remove or deliberately retain external font/QR dependencies. Acceptance: the agreed offline scope works with network disabled; no “fully offline” claim until demonstrated.
- [ ] Test rapid Next/Back/Flic inputs and focus loss. Acceptance: no skipped question, double reveal, stale rollback or permanently ignored input.
- [ ] Test vote acknowledgement and failed-request recovery on real phones. Acceptance: the UI distinguishes a recorded vote from a failed/unfinished request and permits safe retry.
- [ ] Review team-selection versus confirmation behaviour. Acceptance: intentional single-step or two-step flow, documented and tested consistently.
- [ ] Confirm scoring ownership. Acceptance: either document presenter-managed physical coins/winner calculation or specify and test a real score ledger; do not imply card text automatically updates scores.
- [ ] Test media/audio on the actual MacBook/projector, including autoplay restrictions and returning from other applications.

## P2 — strengthen bot coverage and handover

- [ ] Parameterise `scripts/test-jef-phones.cjs` by show set and player count.
- [ ] Add reconnect, page reload, late join, wrong-session, API failure and rapid double-tap browser cases.
- [ ] Verify that network failures do not leave a Jef permanently believing a vote succeeded. The driver currently records actions, not server acknowledgements.
- [ ] Add result-reveal assertions for Top 3/Top 10, including ties, empty votes and votes arriving at reveal.
- [ ] Assert visible finale card identity/reveal and used-card state, not just arrival at phase `20/01`.
- [ ] Verify display session binding in the browser test; current script principally asserts player and presenter binding.
- [ ] Test 24 Jefs for resource usage without calling that a 24-device venue load test.
- [ ] Add controlled profile variation (slow, absent, reconnecting) if needed; current Jefs vary timing/choices but do not model human comprehension.
- [ ] Document how to remove obsolete rehearsal records through existing session management without deleting real sessions.
- [ ] Save reproducible source/media revisions and a deployment manifest. Current untracked assets must be included deliberately in backups and releases.

## Manual acceptance sheet — repeat for each set

Record show set, session ID, source/build identity, date, tester, browser/device and failures.

- [ ] Setup selection persists after reload; player roster remains correct.
- [ ] Presenter, projector, QR and two real phones show the same session/set.
- [ ] Team selection, own-name selection and blue joined indicators work.
- [ ] Team-name/yell/selfie instructions are correct; external photo flow works if used.
- [ ] Team-leader votes are correct, cannot be self-votes, and survive simultaneous submissions.
- [ ] Every Zitten statement, media clip/motion title, timing and colour tally is correct.
- [ ] All nine Top 3 questions: image/text, eligible names, recorded votes, reveal, next question.
- [ ] Both character selections, confirmation and both reveal stages work with the correct traits.
- [ ] All ten Top 10 questions and result graphics are correct and readable.
- [ ] All eight finale cards: selection, suspense, reveal, return, used-card tracking and end card.
- [ ] Sound, full screen, Flic, focus-loss indication and recovery work on venue equipment.
- [ ] Refresh/reconnect/brief network loss preserve the right identity and session.
- [ ] Final reset/new-session behaviour matches the operator's expectations.

## Suggested next working session

1. Run and record a fresh production build for the intended source revision; the six-Jef Standard baseline now passes.
2. Parameterise and repeat the browser rehearsal for Halloween and Kerst.
3. Address shared finale state and legacy preparation/session binding before parallel-session rehearsals.
4. Run a fresh real-backend rehearsal for each set, starting with six players.
5. Complete the device/projector/Flic checklist and approve the exact release.

**Decision:** controlled testing can start now. Production-show readiness and simultaneous-show readiness remain unproven until their respective gates pass.

## Browser evidence — 10 November 2026

`scripts/test-jef-phones.cjs` completed with exit code **0** against an isolated local Next server on port 3168 and the disposable fixture on port 18191. All ten logged stages passed. Screenshot from this run: `/tmp/ranking-jef-phones.png` (temporary local artifact).

The six embedded phones ran the actual player page and Jefs clicked its controls. The script advanced phases through the session API; it did not operate the full presenter/Flic sequence. It tested Standard only, representative questions, trait reveal actions and arrival at the finale. Full result graphics, all finale cards, display binding, real PocketBase authentication/realtime and physical devices remain separate checks above. No production gameplay records were changed by this run.
