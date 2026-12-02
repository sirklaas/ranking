# RankingNW — game flow, show sets and rehearsal plan

Assessment date: **10 November 2026 (Europe/Amsterdam)**. Local package: **9.4.53**. Git HEAD at assessment: `55738d7`; the working tree also contains substantial uncommitted and untracked work. A package version alone does not identify an exact tested release.

This is the current functional plan and readiness assessment. The previous 8 November upgrade proposal is preserved in [docs/archive/plan-2026-11-08.md](docs/archive/plan-2026-11-08.md). Its statements such as “0 ms”, “bulletproof” and “100% offline” were goals, not verified guarantees. Implementation and test status are tracked in [tasklist.md](tasklist.md).

## 1. What we are building

One Ranking engine runs multiple **show sets**. The show set determines the questions, pictures, video, audio, colours, logos, character traits and finale cards. The engine determines how players join, vote, see results and follow the presenter.

The initial sets are:

| ID | User-facing choice | Current branding | Content location |
|---|---|---|---|
| `standard` | RankingNW | Classic | `public/shows/standard/` |
| `halloween` | Halloween / Creepy Ranking | Creepy | `public/shows/halloween/` |
| `christmas` | Kerst / Merry Christmas Ranking | Classic with Christmas content | `public/shows/christmas/` |

A fourth set should reuse these rounds and screens. A fundamentally new round, voting rule or visual system is an engine change; adding a folder alone cannot implement new gameplay.

### Show set versus session

- **Show set:** reusable content, such as Halloween. Many events can use it.
- **Session:** one event with its own ID, show name, location, teams, roster, selected set, current phase and votes.
- **Player:** an identity inside a session, with a selected team and name.
- **Rehearsal:** a separate session containing Jefs, marked by `headings._jefRehearsal = true`.

Selecting Kerst changes the current session's content selection; it does not create a new event or reset its votes. Create a fresh session for a fresh event. Change sets before the show begins, not in the middle of a voting round.

## 2. User journey and screens

### Preparation

1. Open `/presenter` and create or select the intended session.
2. At the top of its setup screen, above **Show Naam**, choose **RankingNW**, **Halloween** or **Kerst**.
3. Wait for the saved confirmation. The selected card reflects the saved session selection.
4. Enter the event name, location, team count and player names. Save the roster.
5. Check that each player appears once, has a team and has a recognisable name.
6. Verify the show set's question/media preview. Review any event-specific question overrides.
7. Open the display on the projector and the presenter on the control screen. Confirm both are attached to this session.
8. Unlock audio with a deliberate click, check the sound output and play representative media.
9. Test the QR/join link on a real phone before admitting the audience.
10. Start the Ranking game when ready. Treat reset controls as destructive to current joins/votes.

The main setup selector exists. `/pre-presenter` also provides roster preparation and media preloading, but currently loads `id=latest` and opens general presenter/display links. It must be made session-specific before it becomes the authoritative preparation route. For now, use the main presenter's selected-session setup; do not assume the older page edits the session you last looked at.

### Screen responsibilities

| Screen | Purpose | Session handling |
|---|---|---|
| `/presenter` | Session list, preparation, live control | Select a record; explicit live link supports `?view=game&session=<id>` |
| `/display` | Projector/TV presentation and results | Explicit link supports `?session=<id>`; otherwise follows the active audience session |
| `/player` | Real phone experience | Use `?code=<session-id>` for a specific show |
| `/bots` | Create/run a Jef rehearsal | `?template=<id>` copies suitable content; `?session=<id>` reopens an existing rehearsal |
| `/pre-presenter` | Older preparation/preload screen | Currently resolves latest; session binding remains a task |
| `/test-phones` | Older six-phone manual test screen | Can accept a code, but its auto-join/reset shortcuts do not provide equivalent Jef coverage |
| `/test`, `/fakevotes` | Legacy test utilities | Not the acceptance path: some actions bypass real phone controls |

Masked Employee routes are separate functionality and are outside this Ranking acceptance plan.

## 3. Game flow

The currently defined remote sequence has **45 navigation phases**. Each pack contains **49 heading definitions**, including extra/legacy entries. Heading count is not the number of live steps. Presenter navigation, remote navigation and module registration should ultimately share one authoritative sequence.

```mermaid
flowchart TD
    A[Choose session and show set] --> B[Prepare teams, names and media]
    B --> C[01: Join, introduction and team leader]
    C --> D[07: Zitten en Staan]
    D --> E[10: Top 3]
    E --> F[13: Krakende Karakters]
    F --> G[17: Top 10]
    G --> H[20: Finale cards]
    H --> I[End card and photo link]
```

### 3.1 Introduction and onboarding — `01/*`

| Phase | Presenter / display | Player phone | Jef behaviour |
|---|---|---|---|
| `01/01` | Ask which team the player belongs to | Select a team; then wait | Select assigned team using the actual button |
| `01/02` | Ask the player's name | Choose an available name from that team | Choose the Jef's own name through the normal join handler |
| `01/04` | Team-name assignment | Follow the assignment | Observe; does not invent a submitted team name |
| `01/05` | Team-yell assignment | Follow the assignment | Observe; does not simulate shouting |
| `01/06` | Team selfie/video assignment | Use the photo flow if required | Observe; does not create/upload audience media |
| `01/07` | Choose/display team leaders | Vote for another member of the same team | Click another team member |

Expected rules:

- A phone must remain attached to its session. An invalid explicit code must not join another show.
- One phone chooses one roster identity. Joined-player indicators should reflect successful joins.
- A team-leader vote must refer to two different members of the same team.
- Repeated submission from the same voter counts once. Concurrent submissions must not overwrite each other.
- A team needs at least two members for a meaningful team-leader vote. The Jef setup enforces this.

The latest browser rehearsal previously exposed a lost team-leader vote. The local code now submits a vote action to the server rather than reading and replacing the entire tally in the phone. A server-side queue and voter ledger preserve concurrent votes and deduplicate retries. This queue is limited to a single Node process; it is not a database transaction across multiple servers.

There is a current onboarding detail to review: selecting a team can cause the phase effect to move straight to the waiting screen before the explicit confirmation button is used. Do not interpret a passing “team selected” test as proof of that separate confirmation gesture.

### 3.2 Zitten en Staan — `07/*`

- `07/01`: introduction/trailer.
- `07/05` through `07/15`: eleven statements.
- The presenter opens the statement. Display plays its video or configured motion title.
- The phone waits for its reveal timer, then shows red **Oneens** and blue **Eens** controls.
- The player chooses one response; the phone shows the selected colour.
- Votes are stored in `zitten_votes`, scoped by session, phase and player. Display counters read those records.
- Advancing to another statement starts a new response opportunity. Re-entering a slide may clear its existing votes; rehearse this explicitly.

Jefs wait for the actual controls to appear and choose a response. They do not stand up, sit down or validate physical participation.

Update 10 November: all three packs now use the existing JavaScript Gameshow/Night motion titles for all eleven statements, with particles and a separate audio soundtrack. The introduction remains a trailer. Phones use the resolved session/pack heading and the same calculated animation duration as the presenter/display; old text and video durations remain only as fallbacks. These are local timers, so real-device checks must still verify timing under network delay and late joins.

### 3.3 Top 3 — `10/*`

- `10/01`: trailer.
- `10/05` through `10/13`: nine questions.
- Display shows the set-specific question/image; the phone shows eligible names.
- A player selects someone other than themselves. The actual phone change handler submits to `/api/top3-vote`.
- First **Next** on a voting question reveals the results without changing the question phase ID.
- Next **Next** advances to the following question and clears that question's vote state.
- Results contain the leading names, vote counts/percentages and any supported “Overige spelers” aggregate.

Jefs click the same name controls, with varied deterministic reaction times. A status such as “kiest een speler” means a click occurred; the test must also verify the recorded vote total.

Acceptance includes zero votes, ties, all votes for one person, duplicate taps, a late vote at reveal, and correct reset on the next question. The browser rehearsal exercises representative questions, not every permutation.

### 3.4 Krakende Karakters — `13/*`

| Phase | Internal phase | Phone action |
|---|---|---|
| `13/01` | Trailer | Watch |
| `13/02` | `positive-voting` | Choose a positive trait and confirm it |
| `13/03` | `negative-voting` | Choose a negative trait and confirm it |
| `13/04` | `positive-results` | Reveal the chosen positive trait when enabled |
| `13/05` | `negative-results` | Reveal the chosen negative trait when enabled |

Each set currently provides **24 positive and 24 negative traits**. Phone choices are written to `krakende_votes` through the normal player path. Presenter/display reveal behaviour also uses the round's internal state and reveal index.

The phone waits before displaying the trait grid. A selection and its confirmation are separate actions. Jefs perform both, then click the real reveal control when available. Local choice storage now includes session and player identity to avoid one rehearsal inheriting another's choices.

Entering `13/02` can initialise/reset the round and clear old votes. Backtracking into it must be tested; it is not simply a harmless preview of the preceding slide.

### 3.5 Top 10 — `17/*`

- `17/01`: trailer.
- `17/05` through `17/14`: ten questions in the active remote order.
- `17/02` has compatibility handling but is not currently in that remote order.
- Players select another player; `/api/top10-vote` records votes while voting is open.
- First **Next** reveals results; the following **Next** advances and opens the next question.
- The display presents the Top 10 result visualisation. D3 is served locally from `/vendor/d3.v7.min.js`.
- Jefs use the real name-selection controls. They must stay still when stopped or when controls are not available.

Acceptance mirrors Top 3 and additionally checks the larger result visualisation, text collisions and readability on the projector.

### 3.6 Finale — `20/01`

The finale stays within one phase ID and has its own playback state:

1. `trailer`: play the introduction.
2. `grid`: show the available cards.
3. Presenter selects an unused card; state becomes `paused` and the selected card is held for suspense.
4. Reveal moves to `playing`, then the completed reveal can reach `finished`.
5. Return to `grid` for another card; verify used-card tracking and prevention of unintended reuse.
6. `endtitle`: show the closing card and photo/review links. The presenter has an end-card control (`E`) and a return path.

Each set currently defines **eight cards with eight distinct image paths**. The cards describe effects such as gaining, losing or transferring coins. The inspected Ranking flow does not establish a complete automatic team-score ledger that applies every printed card effect. Treat effect application and final winner announcement as presenter responsibilities until a separate scoring specification is confirmed and implemented.

Jefs follow the real phone display here; they do not choose the presenter's card or apply coin changes.

Important isolation issue: finale presenter/display code still uses the shared localStorage key `ranking_endgame_state`. Explicitly addressed player phones skip that legacy cache, but presenter/display windows are not fully isolated from each other. Until fixed, do not rehearse two finales in the same browser profile alongside a real show.

## 4. Show-pack architecture and adding more sets

The registry is `rankingengine/packs.ts`. Each registered set has:

```text
public/shows/<show-id>/
  show.json
  media/
```

`show.json` defines `id`, `name`, `emoji`, `branding`, colours, logo, trailer, optional end-card media, phase headings/media, legacy aliases, finale cards, character traits and optional motion-title settings.

Resolution rules:

- `headings._variant` selects the session's set.
- Session phase overrides take precedence where supported; remaining content comes from the set.
- `headingsForShow` preserves underscore-prefixed metadata. Changing to a different set discards previous phase overrides to prevent old questions/images leaking into the new set.
- Bare media names resolve into `/shows/<id>/media/`; aliases support legacy stored names.
- Absolute paths and HTTP URLs are currently allowed to pass through. This is convenient but is not proof that all event overrides stay inside their own set.
- Missing/unknown selection currently falls back to Halloween, with hostname hints in supported callers. A future deliberate “choose a set”/invalid-set error is preferable to silently running an unintended set.
- Branding currently supports `classic` and `creepy`. A new branding style requires component work.

### Add-set procedure

1. Choose a stable unique ID and create its folder.
2. Copy a compatible pack structure; replace questions, images, audio, trailers, traits and cards deliberately.
3. Include every phase required by the engine, eight cards, and 24 traits in each polarity under the current contract.
4. Register the JSON import in `rankingengine/packs.ts`. Discovery is not automatic.
5. Run the pack/media tests. They check paths/counts, not artistic suitability or successful playback.
6. Make the main setup choices derive from the registry. This is still required: that screen currently declares three options explicitly, although the registry and bots dropdown support a list.
7. Test set switching, reload, all three screens, template overrides and media preload.
8. Complete one full phone rehearsal and one real-device/projector rehearsal for the new set.

Current content inventory: all three packs have 49 heading entries, eight distinct card-image paths and 24+24 traits. Christmas now has its own Top 3 and Top 10 questions/images; the earlier statement that those rounds merely reused Standard is outdated. Visual/content approval remains separate from file existence.

## 5. Session boundaries, synchronisation and reliability

### Intended guarantees

- Explicit presenter, display and player links stay on the selected session.
- Rehearsals never claim active-audience priority or become the fallback “latest” audience session.
- Delayed reads never overwrite a newer local phase transition.
- Every accepted vote is retained once, in its correct session and question.
- A stopped Jef schedules no further clicks; an already submitted request may complete.

### What exists

- BroadcastChannel and localStorage carry session-labelled local display patches.
- Polling/realtime provide server state and votes. The player uses single-flight polling with a timeout and jitter.
- `/api/session-state` has a short server cache with session matching.
- Rehearsal exclusions exist in latest-session resolution, default player selection, display fallback and remote selection.
- Selected server mutations use `withSessionMutation` for serial execution in one Node process.
- The presenter has a focus indication and keyboard controls; media autoplay has muted fallbacks.

### Limits still requiring tests or fixes

- A local channel is fast communication, not a promise of zero latency or full offline operation.
- The session queue does not cover every direct browser-to-PocketBase write or multiple Node processes. Rehearse vote/reveal/reset races across all mutation paths.
- Legacy finale localStorage is shared, as described above.
- `/pre-presenter` still targets latest. The main setup selector does not make every old route session-safe automatically.
- The media preloader increments progress for attempted files, including failures. “100% Gecachet” can therefore overstate success. HTTP cache population also does not guarantee durable offline availability or video decoding.
- Runtime Google Font references and an external QR fallback remain. Full offline readiness is unproven.
- API rejection, slow requests and retries must be visible to the operator. A phone's optimistic “voted” display is not sufficient evidence of persisted results.

## 6. Jef rehearsal design

The `/bots` screen creates a separate record with 2–24 Jefs, 1–6 teams and at least two Jefs per team. Default: six Jefs across three teams. A template copies suitable slide content but not the real roster, votes or activation metadata. Selecting a different set avoids copying the other set's phase overrides.

Each card embeds the actual `/player` page with an explicit session ID and a distinct storage slot. `driveJefPhone` clicks available DOM controls; it does not inject votes or preselect a player through storage. Reaction delay is approximately 0.8–6 seconds per turn, with a minimum gap between gestures.

Expected operating procedure:

1. Open **Jef bots** from the session setup, or open `/bots`.
2. Choose the set/count/team count and create a rehearsal.
3. Open its explicit Presenter and Display links.
4. Press **JEFS SPELEN NU!** and keep the bot screen open.
5. Allow team selection, advance to name selection, then proceed through the actual game.
6. Observe persisted joins/votes as well as phone animations and action messages.
7. Use **Stop Jefs** to pause. Use a new rehearsal for a clean start; do not reset a real audience session.

These are deterministic UI bots, not AI that understands questions or impersonates human judgement. They do not validate microphone/camera permissions, physical assignments, mobile Safari behaviour, projector audio, Flic reliability or venue Wi-Fi. Twenty-four frames on one computer are not equivalent to twenty-four independent devices.

## 7. Test strategy and release gates

### Gate A — static checks

- `npm test`: pack completeness, media existence, variant resolution, cache/session boundaries, Jef driver and mutation helper behaviour.
- `npx tsc --noEmit --incremental false`: type checking independent of Next's build configuration.
- `git diff --check`: whitespace check.
- A production build is a separate check; `next.config.ts` currently skips build-time TypeScript errors, so a successful build cannot replace `tsc`.

### Gate B — isolated phone rehearsal

Use `tests/fixtures/jef-pocketbase.cjs`, which binds to `127.0.0.1:18191`, and a local app on port 3168. The fixture is disposable and does not model real PocketBase persistence, permissions or realtime behaviour fully.

Run the local app with all database URL variables set to that fixture and only dummy test credentials. Do not run a second dev server against the same `.next` directory: use a separate checkout/copy if another developer is using this workspace.

```sh
PATH="/opt/homebrew/bin:$PATH" node tests/fixtures/jef-pocketbase.cjs
```

In a separate terminal, from the isolated app copy:

```sh
PATH="/opt/homebrew/bin:$PATH" \
NEXT_PUBLIC_PB_URL=http://127.0.0.1:18191 \
NEXT_PUBLIC_POCKETBASE_URL=http://127.0.0.1:18191 \
POCKETBASE_URL=http://127.0.0.1:18191 \
PB_ADMIN_EMAIL=test@example.test PB_ADMIN_PASSWORD=local-test PB_ADMIN_TOKEN='' \
node node_modules/next/dist/bin/next dev --webpack -H 127.0.0.1 -p 3168
```

Run `node scripts/test-jef-phones.cjs` where Playwright is resolvable. Optional `PLAYWRIGHT_MODULE` specifies an installed module path; `PLAYWRIGHT_EXECUTABLE_PATH` selects an installed Chromium binary. `RANKING_TEST_URL` must remain localhost. The script exercises six real phone frames and checks a separate sentinel audience session remains unchanged. It currently targets Standard and representative phases, not exhaustive three-set coverage.

### Gate C — real backend, controlled rehearsal

After Gate B, use a dedicated staging PocketBase/session. Check real schema compatibility, duplicate submissions, simultaneous voting, refresh/reconnect, late joins, a temporarily unavailable backend, result reveal while votes arrive, stop/resume and reset. Do not use a paying audience as the test environment.

Run Standard, Halloween and Kerst independently. Capture selected set, session ID, browser version, tested build/source identity, phase, expected result, actual result and any media/network error.

### Gate D — venue/device rehearsal

Use the actual presenter MacBook, projector, sound routing, Flic button, at least one iPhone and one Android phone. Play every trailer/clip and finale reveal. Verify typography, readable names/results, audio unlock, full-screen behaviour, focus loss and Wi-Fi recovery. Test physical rounds with people.

### Release gate

All required tasks in `tasklist.md` must have evidence. Archive/commit the intended source and media together, build it, verify deployed source/image identity, smoke-test the served UI, and retain rollback. Do not assume an uncommitted change is undeployed or that a matching package version means every file matches.

## 8. Current readiness snapshot

See the dated evidence section in `tasklist.md` for the final browser-run outcome and deployment check from this assessment.

**We can start controlled testing now.** The engine, three content packs and Jef rehearsal path exist. That is permission to begin a staged rehearsal, not a statement that the system is certified for a live audience or that several simultaneous sessions are fully isolated. Start with a fresh Standard rehearsal and six Jefs, then repeat for Halloween and Kerst. Keep only one presenter/display finale active in a browser profile until the shared finale storage is fixed.
