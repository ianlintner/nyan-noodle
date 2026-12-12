# Nyan Noodle — Graduation Plan (prototype to 1.0)

2026-12-11. Approved by Ian on 2026-12-11 as written, with decisions D1–D5 taken at the
recommended option. The program file now holds the 16 epics; NN-G0 and NN-A0 are the first
two. Where an epic page in the program differs from a ticket row here, the epic page wins:
it was checked against the code more closely (see §11).

Read with: `docs/stylebook/STYLEBOOK.md` (the rules), `docs/stylebook/AUDIT-2026-12-11.md` (the evidence) and the
five chapters in `roles/` (the detail).

## 1. The plan in short

- Rebuild the game's shell and service loop beside the current game, behind a `?v2=1`
  flag, so the live site keeps working until the new game is ready to replace it.
- The new game is one room that fills the screen. You cook at a counter in front of the
  cats. Menus are cards over the shop.
- Art stays pixel art at twice the density, with faces, lighting and a real alley.
- Three points where you play it and decide: after one night at the Cart, before the new
  game becomes the default, and before 1.0.
- 16 epics, 79 tickets, in two parallel streams. Each ticket is one pull request sized for
  about a day.

## 2. Your feedback, mapped

| You said | What the audit measured | What fixes it | Epics |
|---|---|---|---|
| Full screen on mobile | The game uses 26% of a portrait phone and 39% in landscape. The frame is a fixed 16:9 and zoom steps are whole CSS pixels. | First, a one-ticket fix to the current game: landscape phones go from 39% to 70%, tablets from 13% to 30%. Then the new shell: the canvas covers the whole screen in both orientations, with a portrait layout of its own. | NN-G0, NN-G1 |
| Bigger on desktop | 49% of a 1366x768 screen is used. At 1920x1080 the frame fills but a tile is 64 px. | The canvas always fills the window. Shop on the left, counter on the right. A Cart tile is 64 px at 1366x768 (32 today) and 128 px at 1920x1080 (64 today). The Grand Hall stays at 64 px per tile at 1080p but with four times the pixels of detail. | NN-G1 |
| Feels like an application, too complex | Five full-screen menu changes per day. Prep has 10–17 buttons, Build 20, Upgrades 11–15. The service HUD is a debug readout. Keyboard hints show on phones. Save import uses a browser prompt. | One room with overlays. Morning is one choice from three cards. Build becomes drag and drop from an icon tray. Upgrades become a card catalogue. Automated checks stop it creeping back. | NN-G1, NN-G3, NN-G4, NN-G5 |
| Theme and vibes are on | — | Kept and written down: cats, ramen, lantern dusk, the 24 colours, the five shops, regulars. | Style book §1, §7 |
| The loop is dull | Service is a recording you watch; your two actions are greet and tap a tip. Cooking happens off-stage before the doors open. Stars cap on day 12. Days 14–20 are the same day. A third of all coins are never spent. | Cooking moves into service as 4-second bowls. A heat meter and Golden Fever give the day a rhythm. Eighteen small events, weather, a 7-day week with a festival, four seasons, a recipe book, a cat album, regulars with stories, staff who take over stations. | NN-G2, NN-G3, NN-G4, NN-G7, NN-G8 |
| Graphics are very simple | All art is one 512x168 sheet drawn in code. Cats are 16x24 with no sitting, eating or faces. No light, no shadows, flat colour bands behind the shop. | 32 px tiles, 32x48 cats built from layers with six expressions, lantern light and shadows, a four-layer alley, food close-ups on the counter. | NN-A0, NN-A1, NN-A2 |
| Graduate it; write a style book | — | `docs/stylebook/STYLEBOOK.md`, and this plan. | all |

One limit to know now: on iPhone, Safari does not let a web page hide the browser's own
bars. The game will fill all the space Safari gives it. Adding it to the home screen
removes the bars completely. Android and desktop get a fullscreen button.

## 3. Decisions

### 3.1 Needed from you before work starts

Answered 2026-12-11: yes to all five, as recommended. On D3: the repo was already on the
games merge lane you granted on 2026-11-26, so nothing changed in the merge sweep; only the
stale line in `program.md` was replaced.

| # | Decision | My recommendation | If you say no |
|---|---|---|---|
| D1 | Cooking moves into the shop and the Prep, Kitchen, Report and Upgrades screens go away. Portrait-first, full-bleed. | Yes. It is the one change that answers "dull", "application" and "full screen" together. | Keep the five screens and restyle them: smaller job, but service stays a recording. |
| D2 | Stay pixel art at 32 px tiles, made by a layered cat rig plus image generation for still art, after a free bake-off you look at. | Yes. | Stay at 16 px: cats cannot have faces. Leave pixel art: several times the art cost and a different game. |
| D3 | Game pull requests merge on green checks plus an independent review while the new game is behind the flag. You approve by hand: this plan landing in the repo, the art look, the three gates, the audio pick, and anything that spends money. | Yes. `program.md` currently says you approve every pull request at its exact head; that would be 79 approvals. | Keep exact-head approval on all 79; expect your review queue to set the pace. |
| D4 | Remove per-recipe prices, manual stock buying, menu on/off toggles, Skip day, speeds above 1.5x and the greet budget. | Yes, all of them, including all pricing. | Keep one shop-wide price setting on the register. |
| D5 | Existing saves migrate forward (shop, coins, stars, recipes, staff, regulars, furniture) with a small Founder gift. | Yes. | Fresh start for everyone; one ticket less. |

### 3.2 Defaults I will use unless you object

| # | Topic | Default |
|---|---|---|
| D6 | Serving a bowl | It slides to the cat after the last topping. A manual serve is a setting. You judge it at Gate 1. |
| D7 | Audio spend | Free tools first. Up to $10 once for gaps, only after the licence terms are checked. Decided at the audio bake-off (NN-S2.2). |
| D8 | After 1.0, not in it | A second currency with a cosmetics shop, opening a sister branch, languages other than English, a full screen-reader mirror. |
| D9 | Phone orientation | Both work. Portrait is the designed-for layout. |
| D10 | Time per day | About 2 minutes 40 seconds, with 1x and 1.5x pace. |

### 3.3 Where I overruled a role lead

Listed in the style book §14 (prices, serving, fonts, desktop layout, sim tick, text size
option, second currency, screen reader, manifest).

## 4. Architecture in brief

Full version: `docs/stylebook/chapters/05-tech-architecture.md`.

| Part | Today | 1.0 |
|---|---|---|
| Canvas | 480x270, integer zoom in CSS pixels, letterboxed | Backing store in device pixels, covers the viewport, integer zoom in device pixels |
| Layout | One landscape frame | Two families: stacked (portrait) and side (landscape, desktop) |
| Scenes | Nine full-screen scenes | Two for the whole session (world, interface) plus phase controllers |
| Service | Whole day planned ahead, then replayed | 100 ms ticks, player commands, an event stream; seed + command log replays a day exactly |
| Cooking | Separate scene, three minigames per bowl | Commands on the counter during service |
| Interface | Rectangles and a system font | Nine-slice kit, baked pixel font, layout table, audit hook for lints |
| Art | One 512x168 atlas drawn in code | Layered sources, palette snap, three atlas pages of at most 1024x1024 |
| Light | None | One multiply layer for time of day, additive glows, contact shadows, capped particles |
| Audio | Procedural synth, 10 cues, 6-second loops | Five buses, layered stems that follow the heat meter, sampled cues, synth as fallback |
| Content | Constants in code | Typed tables with a validator |
| Saves | Version 6 | Additive migrations; one final migration at the flip |

How `main` stays deployable: the new game is built in `apps/game/src/v2/` and
`packages/sim/src/live/`. The current game is frozen after NN-G0 and still served by
default. At Gate 2 the default flips; one release later the old code is deleted.

## 5. Gates

| Gate | After | You do | You decide |
|---|---|---|---|
| Look | NN-A0.1 | Look at two images: the new cat, bowl and cart corner at phone and desktop size | Whether this is the look |
| 1. One night at the cart | NN-G3 | Play days 1–3 at `…/nyan-noodle/?v2=1` on your phone and your desktop | Whether the loop is fun and reads as a game. Go on, adjust, or stop |
| 2. Five shops | NN-G6.3 | Play a save from Cart to Grand Hall; load your old save | Whether the new game replaces the old one on the live site |
| 3. Release | NN-G9.6 | Play a 28-day run with sound on a phone speaker and headphones; install to home screen | 1.0 |

Each gate comes with a capture pack (named screenshots at seven viewports), the measured
loop numbers and a list of known issues.

## 6. Streams and order

Two streams, because the program allows two pull requests in flight per repo.

```text
main    NN-G0 ─ NN-G1 ─────────── NN-G3 ═G1═ NN-G4 ─ NN-G5 ─ NN-G6 ═G2═ NN-G7 ──── NN-G9 ═G3═
         3       6                  6          5       4       4          6          6
studio  NN-A0 ─ NN-G2 ─ NN-A1 ──────────═══ NN-A2 ─ NN-S1 ─ NN-G8 ──── NN-S2 ─ NN-A3
         4       6       5                    5       5       6          5       3
        └──────── 30 tickets ────────┘ └──── 23 tickets ────┘ └──── 26 tickets ────┘
```

- `main`: shell, interface, game flow. `studio`: sim rules, art, audio.
- NN-G3 needs NN-G1 and NN-G2. NN-A1 runs beside NN-G3; its lighting ticket needs
  NN-G3.1.
- Nothing after Gate 1 starts until you pass Gate 1.

Estimate, from ticket count and not from measured throughput: if every ticket takes its
target day and both streams stay busy, Gate 1 is 15 working days away and 1.0 is 40. With
rework and gate reviews, plan on 3–4 weeks to Gate 1 and 8–12 weeks to 1.0.

## 7. Epics and tickets

Acceptance is a command or a named screenshot. `check` means `skrun -- npm run check`.
`e2e` means `skrun -- npx playwright test`. Screenshots are named
`<viewport>--v2-<phase>.png`. The seven reference viewports are 390x844@3, 360x640@3,
844x390@3, 820x1180@2, 1366x768, 1920x1080, 2560x1440.

### Stream `main`

#### NN-G0 — Scope lock and quick wins (S, 3)

| ID | Deliverable | Acceptance |
|---|---|---|
| G0.1 | Style book, five chapters and this plan land in `docs/stylebook/`; `PLAN.md` gains a Phase 4 pointer. Docs only. **Your approval of this pull request locks the scope.** | `check` green; links resolve |
| G0.2 | Current game: zoom steps in device pixels (`computeViewportFit` takes `dpr`) | Unit table: 844x390@3 → zoom 1.333; 820x1180@2 → 1.5; 1536x864@1.25 → 3.2; 1366x768@1 → 2; 390x844@3 → 0.8125. `e2e mobile.spec` green. `phone-landscape--09` covers 65% or more |
| G0.3 | Audio fixes that carry over: no click on every tap (`main.ts:35`); cat entering no longer plays the sizzle and a cat leaving unfed no longer plays coins (`shop/sound.ts:56,58`); synth notes fade in and out instead of clicking | Unit tests for the mapping and the gain ramps; `e2e audio.spec` green |

#### NN-G1 — Full-bleed shell, cameras, interface kit (M, 6) · after NN-G0

| ID | Deliverable | Acceptance |
|---|---|---|
| G1.1 | `?v2=1` flag; `ViewportModel`; device-pixel shell with visual viewport, orientation and safe areas; a test room that fills the screen | Unit tests for the 8 viewports in tech §2.5. `e2e v2/shell.spec`: canvas covers the viewport within 1 px on 7 profiles; backing size equals CSS size times dpr; rotating keeps the scene |
| G1.2 | World camera (integer device-pixel zoom, 20 CSS px tile floor, follow and clamp) and interface scene with its own zoom | Unit tests reproduce the zoom table; camera scroll times zoom is always a whole number; `<viewport>--v2-shell.png` x7 |
| G1.3 | Layout table for the two families; `window.__nyanUi.snapshot()`; the interface lints as a Playwright spec | Slot tests: no overlap, nothing interactive in a safe area. `e2e v2/ux-lint.spec` runs and passes on the test room |
| G1.4 | Baked pixel font and text helper. Three candidate fonts on one sheet; the licence file ships with the chosen one | Sample text is sharp at dpr 1, 2 and 3 (vision review); cap height in the snapshot is 10.7 CSS px or more on phone profiles |
| G1.5 | Kit A: buttons, icon pill, card, toast, bubble, progress arc; motion tokens; reduced motion | Kit gallery at `?v2=1&scene=kit`; lints pass on it; `phone-portrait--v2-kit.png`, `desktop-1920--v2-kit.png` |
| G1.6 | Kit B: bottom sheet, tray, modal, tabs, stamp; gesture helpers (tap, hold, drag, swipe) | Gallery updated; gesture unit tests; lints pass at all 7 viewports |

#### NN-G3 — One night at the cart (M, 6) · after NN-G1, NN-G2 · ends in Gate 1

| ID | Deliverable | Acceptance |
|---|---|---|
| G3.1 | World scene for the Cart, driven by the live sim's events: cats walk in, queue without stacking, sit, eat, leave; backdrop repeats to any width | `e2e v2/world.spec` plays a scripted day; `<viewport>--v2-service.png` x7 with no empty band |
| G3.2 | HUD (coins, stars, day arc, heat meter, gear) and in-world bubbles: orders, sleepy patience ring, tips, hearts | Lints pass in service; no text row of sim fields; `phone-portrait--v2-service.png` |
| G3.3 | Counter: hold the pot, tap the basket, tap toppings, bowl slides to the cat. Both layouts. Every verb has motion, a sound and a haptic | A real-touch test cooks a bowl in under 6 s on iPhone and Pixel profiles; `phone-portrait--v2-counter.png`, `phone-landscape--v2-counter.png` |
| G3.4 | Phases: title over the live cart, morning tray with three cards, service, closing tally with stamps, next day. Settings (sound, pace, fullscreen where it exists, save export and import). Autosave to the new slot | `e2e v2/dayloop.spec` runs 3 days on 3 profiles; no browser prompt; `phone-portrait--v2-title.png`, `--v2-morning.png`, `--v2-closing.png` |
| G3.5 | First-time play: a ghost paw shows each gesture on bowls 1–3, the first tip and the first pet, then never again | `e2e v2/ftue.spec`: first reward within 35 s; no text box longer than 12 words |
| G3.6 | Gate 1 pack: fun measures, lints for every phase at 7 viewports, captures, a short clip, known-issues list. **You play it.** | Measures inside the style book §4 targets; your go, adjust or stop |

#### NN-G4 — Five shops: tiers, staff, catalogue, balance (M, 5) · after NN-G3, NN-A1

| ID | Deliverable | Acceptance |
|---|---|---|
| G4.1 | All five shops in the world scene; camera rules for big rooms on small phones; a moment of celebration on moving up | `<viewport>--v2-grand-hall.png` x7: whole room or clean follow, no HUD over the kitchen |
| G4.2 | Sim: staff stations (broth, noodles, toppings, floor, all-round), quality by level, 10-second boost; policies updated | Unit tests: manual steps per bowl fall with each hire; replay hash stable |
| G4.3 | Staff in the room at their stations; gold-rim orders are left for the player; the counter adapts | `e2e v2/staff.spec`; `desktop-1920--v2-ramen-bar.png` |
| G4.4 | Catalogue sheet: Recipes, Kitchen, Staff, Expand as cards with pip meters | Lints pass; at most 12 controls per tab; `phone-portrait--v2-catalog.png` |
| G4.5 | Balance for five shops under three play styles | Reference style: Stall day 2–4, Small Shop 6–8, Ramen Bar 12–15, Grand Hall 20–25, five stars not before day 20. Relaxed style: never blocked. 8 seeds |

#### NN-G5 — The evening: decorate, album, goals (M, 4) · after NN-G4

| ID | Deliverable | Acceptance |
|---|---|---|
| G5.1 | Decorate: the room frames itself; icon tray with tabs; drag or tap-then-tap; a ring on a placed piece for rotate, move, store | `e2e v2/decorate.spec` places, moves and stores with touch; 10 controls or fewer; `phone-portrait--v2-decorate.png` |
| G5.2 | Cat album, first version: a card per regular with portrait, favourite and hearts; silhouettes for cats not met | `phone-portrait--v2-album.png`; lints pass |
| G5.3 | Goals on the chalkboard; unlocks on the closing tally; Grand Opening as an overlay on the live hall | `e2e v2/goals.spec`; old milestone scene unused |
| G5.4 | Evening dock and shop objects that open each sheet (register, blueprint, album stand, noren); save on every purchase | `e2e v2/evening.spec` reaches every sheet both ways |

#### NN-G6 — Save migration and the flip (M, 4) · after NN-G5, NN-A2 · contains Gate 2

| ID | Deliverable | Acceptance |
|---|---|---|
| G6.1 | Final save version; migration from every old version; Founder lantern | Fixtures for versions 1–6 migrate; export and import round trip |
| G6.2 | Resume mid-day by replaying the command log | Reload at a random tick gives the same state hash |
| G6.3 | **Gate 2: the new game becomes the default.** `?classic=1` stays for one release. Old save imported once. Hub listing: thumbnail, control text, opens directly on phones | `e2e hosting.spec` under `/nyan-noodle/`; `verify-deployment` passes; your go |
| G6.4 | Delete the old scenes, old sim paths and old atlas; rewrite `ARCHITECTURE.md` and `README.md` | `check` green; no import of a deleted module; bundle smaller than before |

#### NN-G7 — Events, weather and the week (M, 6) · after NN-G6

| ID | Deliverable | Acceptance |
|---|---|---|
| G7.1 | Event engine (trigger, window, action, reward, limits per shop, own random stream) and the first 6 events | Seeded unit tests; `phone-portrait--v2-event-kitten.png` |
| G7.2 | 12 more events and 5 special visitors (critic, captain, idol, mayor, master) | Content test: all 18 reachable; e2e serves the critic |
| G7.3 | Weather: clear, drizzle, breeze, frost. Sim effects, a forecast chip in the morning, hooks for visuals and sound | Unit tests; `desktop-1920--v2-rain-night.png` |
| G7.4 | The week: stamp card, peddler on day 6, festival on day 7 | Calendar unit tests; `desktop-1920--v2-matsuri.png` |
| G7.5 | Seasons: 28-day year, seasonal specials, street dressing | Day 28 rolls to day 29 cleanly; four season captures |
| G7.6 | Three small chalkboard orders a day; the new-thing-every-day test | Reference style: 14 of days 1–14 unlock or introduce something |

#### NN-G9 — Polish and 1.0 (M, 6) · after NN-G7, NN-G8 · ends in Gate 3

| ID | Deliverable | Acceptance |
|---|---|---|
| G9.1 | Comfort options: large interface, reduced motion, shape cues beside colour, left-handed mirror, haptics on or off | Lints pass with each option on; `phone-landscape--v2-left-handed.png` |
| G9.2 | Install and fullscreen: manifest review, fullscreen button where the browser allows, home-screen tip on iPhone, rotation mid-bowl keeps state | Device checklist filled in on a real iPhone and Android phone |
| G9.3 | Screen reader basics: phase, new orders and unlocks announced; primary buttons focusable | Playwright accessibility snapshot contains them |
| G9.4 | Performance: budgets enforced in CI; quality drops itself on slow frames; later shops and later audio load on demand | Budget script green; `?perf=1` on your phone shows no hitch over 50 ms in a day |
| G9.5 | Full regression: 8 seeds x 3 play styles; every loop measure; lints on every phase and viewport; art and audio validators; capture pack | All green; pack attached |
| G9.6 | **Gate 3: release 1.0.** Version, changelog, final docs, tag | Your go |

### Stream `studio`

#### NN-A0 — Art pipeline and bake-off (M, 4)

| ID | Deliverable | Acceptance |
|---|---|---|
| A0.1 | Bake-off at no cost: one tabby on the layered rig (idle, walk, slurp, scarf, happy face), one tonkotsu bowl at counter and table size, one cart corner with a bracketed lantern, shadow and light pool. **You look at two images.** | `docs/art/spike/spike-cart-390.png` and `spike-cart-1920.png`; provenance rows; your yes |
| A0.2 | Palette grows from 24 to 48 named colours; contrast tests; `chiliRed` text on cream replaced | Unit tests: 48 unique, no pure black or white, listed pairs at 4.5:1 or better |
| A0.3 | Atlas pipeline: layered sources in `art-src/`, rig compositor, palette snap, deterministic packer (pages up to 1024x1024, tile extrusion, trimmed cats), provenance ledger. Old atlas untouched | Building twice gives identical files; packer unit tests |
| A0.4 | Art lints (palette, outline, size and anchor, frame counts, frame-to-frame motion) and 4x contact sheets on light and dark | Lints fail on four planted bad files and pass on the bake-off art |

#### NN-G2 — Live service sim (M, 6) · after NN-A0

| ID | Deliverable | Acceptance |
|---|---|---|
| G2.1 | Random streams stored in state; the day as a state machine (arrive, queue, sit, order, eat, leave) stepped in 100 ms ticks; event stream | Replay test: same seed and commands, same hash, 100 runs |
| G2.2 | Counter commands and scoring: ladle, noodles, toppings, serve; quality 60–100 in three bands; fresh-bowl bonus; combo that steps down; cozy rules C1–C6 | Unit tests per band and per cozy rule |
| G2.3 | Day wrapper: pantry refills, neighbour's basket, three Morning Specials dealt, settle into a day report; regulars and goals updated | Starting broke with no stock still opens the day; migration test |
| G2.4 | Lantern Heat 0–100, Golden Fever for 15 s, tips, petting | Unit tests for gain, decay and fever |
| G2.5 | Three scripted play styles (relaxed, reference, expert); headless runner; first balance windows for Cart and Stall | 30 days x 8 seeds x 3 styles in under 10 s; windows hold |
| G2.6 | Loop measures from the logs: inputs per minute, longest idle stretch, time to first reward | Tests assert the style book §4 targets under the reference style |

#### NN-A1 — Art for the slice (M, 5) · after NN-G2

| ID | Deliverable | Acceptance |
|---|---|---|
| A1.1 | Cat rig, first set: 4 coats x idle, walk, sit, eat, happy, sleepy; 4 expressions; 3 accessories; staff apron; bubble heads | `docs/art/sheets/cats-sheet.png` passes lints; black cat face readable at zoom 2 (vision review) |
| A1.2 | Cart and alley: floor and wall sets with 4 variants, eave, awning, 12 props with brackets or stands, 4 backdrop layers that repeat sideways | `phone-portrait--v2-service.png`, `desktop-1366--v2-service.png`: nothing floats, no empty band |
| A1.3 | Food and counter: pot with flame, noodle basket, 3 bowl bases, 6 topping layers, table bowls, ingredient icons | `phone-portrait--v2-counter.png`: bowl reads as food at arm's length (vision review) |
| A1.4 | Interface skin: 10 nine-slice pieces, 18 icons, 3 stamps, first logo crest; kit gallery re-skinned | Gallery captures; no placeholder rectangles left |
| A1.5 | Light and effects in code: time-of-day layer, lantern and stove glows, contact shadows, steam, coin and heart particles; High and Low quality; reduced motion | Headless smoke test does not crash on CI's software GL; `desktop-1920--v2-service.png` shows light pools and shadows |

#### NN-A2 — Art for five shops (M, 5) · after NN-A1, NN-G3

Detail: art chapter §13, tickets A2.1–A2.5.

| ID | Deliverable | Acceptance |
|---|---|---|
| A2.1 | Floors, walls and roofs for Stall, Small Shop, Ramen Bar, Grand Hall; four remodel colourways | `desktop-1920--v2-grand-hall.png`: no visible tile stripes |
| A2.2 | Furniture and decor to 36 pieces in 5 sets; animated koi tank, lucky cat, radio, wind chime | Decorate tray shows 36 distinct icons |
| A2.3 | All 12 coat types; wave, cook, carry, pet, nap; 12 accessories; staff uniforms | Frame-count and motion lints pass; every sim breed has its own look |
| A2.4 | 24 bubble heads, 24 album portraits, 12 keepsakes, remaining food and icons, 6 stamps | `phone-portrait--v2-album.png` |
| A2.5 | Five times of day, rain, petals, leaves, snow, fireflies | `desktop-1920--v2-rain-night.png`; particle caps hold |

#### NN-S1 — Audio engine (M, 5) · after NN-A2

Detail: audio chapter §7 and §10 (its epic A1, minus what NN-G0.3 already fixed).

| ID | Deliverable | Acceptance |
|---|---|---|
| S1.1 | Five buses with a limiter | Unit tests on a fake audio context |
| S1.2 | Voice limiter: 12 voices, priorities, real-time cooldowns | Burst test: no more than one coin sound per 120 ms |
| S1.3 | Bar-clock scheduler: stems follow the heat meter with hysteresis; stingers duck the music | Scheduler unit tests on a virtual clock |
| S1.4 | Loader for two formats with a decode probe, subpath-safe URLs, staged loading, synth fallback on failure | `e2e:subpath` with zero failed requests; fallback test on a 404 |
| S1.5 | Phone lifecycle (resume after lock screen, pause when hidden), haptics, and the cue map from sim events with a coverage test | Every sim event kind has a cue; `e2e audio.spec` |

#### NN-G8 — Content breadth and economy (M, 6) · after NN-S1, NN-G5

Tables: design chapter §6 and §7.

| ID | Deliverable | Acceptance |
|---|---|---|
| G8.1 | Recipes from 3 to 18 as data, 8 toppings, recipe book sheet, discovery rewards | Content test: all 18 reachable; menu never empty |
| G8.2 | 12 story regulars with fixed profiles, heart levels 1–5, two or three lines per beat, keepsakes on the shelf | No duplicate names in the first 12; keepsake appears at 4 hearts |
| G8.3 | Album to 24 cats; decor attracts specific cats (three times the chance, guaranteed within 5 days) | Unit test: placing the koi tank raises its cat's rate |
| G8.4 | Five decor sets with 2-piece and full-set bonuses; four remodel themes | Bonuses recomputed on place and store |
| G8.5 | Economy: pantry upgrades, staff cost curve, new sinks | Reference style, 8 seeds: coins unspent on day 30 under 25% of lifetime; windows from G4.5 still hold |
| G8.6 | After five stars: five master ranks with rewards | Stars keep meaning past day 25 in a 40-day run |

#### NN-S2 — Audio content (M, 5) · after NN-G8

Detail: audio chapter §3–§6 and §10 (its epic A2).

| ID | Deliverable | Acceptance |
|---|---|---|
| S2.1 | Validator (loudness, peaks, loop seams, size budget), provenance file, WebKit decode test | Validator fails on planted bad files |
| S2.2 | Audio bake-off: the four service stems made two ways (scored and rendered locally; generated, if the licence allows). **You pick by ear.** | Two candidates within loudness targets; your pick |
| S2.3 | Core effects (about 25 cues) and the alley ambience | Validator green; every counter verb has a sampled cue |
| S2.4 | Remaining music states, festival, rain, seasons, stingers | Total audio 6 MB or less |
| S2.5 | Cat voices, event cues, final mix | Listening checklist done on a phone speaker and headphones |

#### NN-A3 — Key art and store presence (S, 3) · after NN-S2

| ID | Deliverable | Acceptance |
|---|---|---|
| A3.1 | Final logo crest and title composition | `phone-portrait--v2-title.png`, `desktop-1920--v2-title.png` |
| A3.2 | Home-screen icons with safe margins; hub thumbnail | Maskable preview; thumbnail readable at 300 px wide |
| A3.3 | A 10-second showcase loop; final seven-viewport art audit | Under 4 MB; audit pack attached |

## 8. Mapping to the program and the board

Done on 2026-12-11 (steps 1–4). Step 5 is the planner's.

1. Back up the program's `program.yaml`. Merge in
   `program-proposal/epics.yaml`: a new `studio` lane and 16 epics. NN-G0 and NN-A0
   enter as `groomed`, the rest as `proposed`.
2. Copy `program-proposal/epics/NN-G0.md` and `NN-A0.md` into the program's `epics/`.
   Both lanes use the `app` repo, so one active epic in each uses the whole
   `max_active_epics_per_repo: 2`. The `ops` lane has to stay idle, or one stream waits.
3. Record your answers to D1–D5 in `program.md`, with the date. If D3 is yes, replace
   the line about approving every pull request there and the
   `owner_gates: [pr_exact_head_approval]` key in `program.yaml`; how the sweep reads
   that key has not been checked.
4. `program_flow.py --report --program nyan-noodle` to validate, then `--apply` to
   activate. That creates the two ticket-cutting cards.
5. The planner cuts tickets from §7 with keys `nyan-noodle:<EPIC>:<n>` and grooms NN-G1
   and NN-G2 from this plan while the first epics run.

Tickets are cut one epic at a time, so later tables in §7 are intent, to be re-checked
against the code when their epic is groomed.

## 9. Risks

| Risk | What we do about it |
|---|---|
| The new loop is not more fun | Gate 1 tests it on the smallest shop before any breadth is built. The loop measures are tests, not opinions |
| Art made by agents falls short | A free bake-off first; animation only from the rig; lints; your look approval |
| Phaser 4 lighting misbehaves on CI or weak phones | Every effect has a flat fallback and a quality setting; proven in NN-A1.5 |
| iPhone Safari keeps its bars | Fill the visible viewport; home-screen install for true full screen |
| Scope: 79 tickets | Three gates where the plan can be cut. Everything after Gate 2 is additive content |
| Review load | D3 |
| Music licensing for generated audio | Bake-off with a locally rendered option that has no licence question |

## 10. What is not verified

- The epic list passes `program_flow.py --report`; the tickets in §7 beyond NN-G0 and
  NN-A0 have not been checked against the code line by line.
- The zoom table is computed from the layout rules, not measured in a build.
- Font licences, the hub's embedding of the game, iPhone fullscreen behaviour and
  lighting on software GL are assumptions with a named ticket each (tech chapter §0).
- Day counts are sizing targets.
- The tech chapter was written by the lead; the delegated tech-architect run failed and
  produced nothing. The other four chapters are subagent work. The lead read all four in
  full and checked the figures reused here where that was cheap (file lines, constants,
  two contrast ratios, the Phaser API). Their content tables, asset counts and tool
  claims (image and audio generators, font licences) were not re-derived.

## 11. Changes after the pre-code check (2026-12-11)

The first two epics were reviewed against the code before any ticket was cut. Their epic
pages (`NN-G0.md` and `NN-A0.md` in the program folder) differ from §7 here:

- **G0.3:** the tap click stays where it is in the classic game; the new interface kit owns
  clicks from NN-G1. The coin cue needs a new `outcome` field on the shop event, and a cat
  entering plays no cue.
- **G0.2:** acceptance is a coverage assertion in the unit test (65% at 844x390@3, 28% at
  820x1180@2) instead of a re-run of the audit capture.
- **A0:** ticket order is palette, bake-off, pipeline, lints. The 24 new colours go in a new
  `paletteV2.ts` beside the classic 24, because three classic checks and the classic atlas
  pin 24 tokens. The classic game's `chiliRed` text is not changed. The bake-off's code-drawn
  version is required; the image-generation comparison is added when the worker can reach
  the local node, and otherwise moves to the first ticket of NN-A1.
