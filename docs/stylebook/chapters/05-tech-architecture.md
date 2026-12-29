# Nyan Noodle — Technical Architecture (graduation to 1.0)

Written 2026-12-11 by the game lead. The delegated tech-architect run produced no file (it
looped on web searches for two hours), so this chapter was written directly against the repo
at `main` = `aebeb3c` and the installed Phaser 4.2.1 source. It takes the other four role
chapters (`01`–`04`) as input and overrules them where noted.

## 0. What was checked, and what was not

Checked in `node_modules/phaser` (version 4.2.1) by reading the source:

| Area | Finding | Where |
|---|---|---|
| Scale modes | `NONE, WIDTH_CONTROLS_HEIGHT, HEIGHT_CONTROLS_WIDTH, FIT, ENVELOP, RESIZE, EXPAND` | `src/scale/const/SCALE_MODE_CONST.js:37-101` |
| Canvas sizing | `resize(w, h)` sets the canvas backing store to `w x h` and its CSS size to `w*zoom x h*zoom`; `setZoom(v)` takes any number | `src/scale/ScaleManager.js:831-901` |
| Device pixels | The Scale Manager never reads `devicePixelRatio` or `visualViewport` (no match in the file) | `src/scale/ScaleManager.js` |
| Cameras | `setViewport, setZoom, setScroll, centerOn, setBounds, ignore, setRoundPixels, pan, zoomTo, startFollow`; a camera owns a `filters` object | `src/cameras/2d/BaseCamera.js`, `Camera.js:87` |
| Filters | `Blend, Blur, ColorMatrix, Glow, Mask, Quantize, Shadow, Vignette, ...` (24 entries); objects opt in with `enableFilters()` | `src/filters/index.js`, `src/gameobjects/components/Filters.js:237` |
| Lighting | `setLighting(enable)`, `setSelfShadow(...)`; `lights/` and `pointlight/` exist | `src/gameobjects/components/Lighting.js:74,97` |
| Game objects | `nineslice, bitmaptext, rendertexture, particles, tilesprite, layer, container, text, domelement` | `src/gameobjects/` |
| Dynamic textures | `fill, clear, stamp, erase, draw, repeat, render, preserve, snapshot` | `src/textures/DynamicTexture.js:299-1208` |
| Loader | `AtlasJSONFile, MultiAtlasFile, BitmapFontFile, FontFile, AudioFile, AudioSpriteFile, PackFile` | `src/loader/filetypes/` |
| Text | `TextStyle.resolution` exists (0 = use game config) | `src/gameobjects/text/TextStyle.js:32,247` |
| Render config | `pixelArt` forces `antialias=false, roundPixels=true` | `src/core/Config.js:397-403` |

Checked in the game repo: `apps/game/src/config.ts`, `main.ts`, `index.html`; the sim's
exports (`planService`, `settleDay` call sites at `ShopScene.ts:227,236,250` and
`service/tickets.ts:94`); `rng.ts` (closure-held state); `meta/storage.ts`
(`SAVE_KEY = 'nyan-noodle/save'`); `scripts/art/core.mjs` (own PNG encode and decode on
`node:zlib`, no image dependency); `shop/sound.ts:55-58`; `main.ts:35`.

Not checked, to be proven by the ticket named:

| Assumption | Proven by |
|---|---|
| A multiply-blended render texture and additive sprites run without crashing on CI's software GL (`WorldView.ts:69-70` records an earlier software-GL crash with gradients) | NN-A1.5 smoke test |
| `ResizeObserver` reports `devicePixelContentBoxSize` on current Safari (needed for exact device pixels at fractional DPR) | NN-G1.1, with a `round(css * dpr)` fallback |
| iPhone Safari offers no element fullscreen; iOS treats manifest `display: fullscreen` as standalone | NN-G9.2 device checklist |
| How the Cat Herding Games hub page opens this game on phones (direct or inside the cabinet iframe) | NN-G6.3 |
| Licences of the candidate pixel fonts | NN-G1.4 (licence file committed with the font) |

## 1. What stays and what blocks the new direction

Stays:
- `packages/sim` pure and deterministic; every action `(state, ...args) => ActionResult`.
- Versioned saves with a migration chain (`SIM_VERSION` 6 today), `NYAN1` export strings.
- Debug APIs on `window` that drive end-to-end tests.
- The 400-line cap per source file (`scripts/architecture.test.mjs`).
- Static hosting under `/nyan-noodle/`, no backend.
- The procedural synth, as the zero-download fallback layer.

Blocks:

| Blocker | Evidence | Replacement |
|---|---|---|
| Fixed 480x270 frame, zoom is an integer in CSS pixels | `config.ts`, `main.ts` (`Phaser.Scale.NONE`, `computeViewportFit`) | Canvas backing store in device pixels, full-bleed, integer zoom in device pixels (§2) |
| Nine full-screen scenes | `main.ts` scene list | Two scenes (world, UI) and plain phase controllers (§5) |
| Service is planned ahead and replayed | `planService()` returns a whole-day `ServicePlan`; the scene replays it | Fixed-tick `step()` with a command log (§4) |
| Cooking is a separate scene before service | `ServiceScene.ts` | Commands inside live service |
| One code-drawn 512x168 atlas, shelf-packed | `scripts/art/index.mjs` | Layered sources, multi-atlas packer (§7) |
| `ShopScene.ts` and `ServiceScene.ts` sit at exactly 400 lines | `wc -l` | New code in `apps/game/src/v2/`, small modules |
| RNG state is hidden in a closure | `rng.ts:13-17` | RNG state stored in the day state, so a day can be saved and replayed |

## 2. Viewport and rendering

### 2.1 Shell

Keep `Phaser.Scale.NONE` and own the sizing. `RESIZE` mode would size the canvas in CSS
pixels; on a DPR 3 phone that is a third of the available resolution and gives no fine
zoom steps.

On boot and on every viewport change:

```ts
game.scale.setZoom(1 / vp.dpr);          // CSS size = backing size / dpr
game.scale.resize(vp.devW, vp.devH);     // backing store in device pixels
canvas.style.width = `${vp.cssW}px`;     // pin the CSS box exactly
canvas.style.height = `${vp.cssH}px`;
game.scale.updateBounds();
```

- Size source: `window.visualViewport` (falls back to `innerWidth/innerHeight`), debounced
  60 ms. `#game` is `position: fixed; inset: 0`. `viewport-fit=cover` is already set.
- Device pixels: `ResizeObserver` `devicePixelContentBoxSize` when the browser has it,
  else `round(css * dpr)`.
- Safe areas: a hidden element with `padding: env(safe-area-inset-*)`, read with
  `getComputedStyle` on each resize.
- Pixel budget: if `devW * devH > 8.3 million` (4K), or the quality setting is Low and
  `dpr >= 2`, render at half the device resolution and let CSS scale it 2x with
  `image-rendering: pixelated`. Zooms stay integers.
- Orientation change re-runs layout in place. Nothing restarts.

### 2.2 The viewport model

```ts
export interface ViewportModel {
  cssW: number; cssH: number;            // CSS px
  dpr: number;                           // effective device pixel ratio
  devW: number; devH: number;            // backing store, device px
  safe: { top: number; right: number; bottom: number; left: number }; // CSS px
  family: 'stacked' | 'side';            // portrait: shop above counter; landscape: shop left, counter right
  size: 'phone' | 'tablet' | 'desktop';
  uiZoom: number;                        // device px per UI px, integer
  stage: { x: number; y: number; w: number; h: number }; // device px; where the room must fit
}
export function computeViewport(cssW: number, cssH: number, dpr: number, safe: Insets): ViewportModel;
```

Pure function in `v2/boot/viewport.ts`, unit-tested with the reference table in §2.5.

Two layout families only. `stacked` when height > width, `side` otherwise. The UX chapter
drew a bottom dock for desktop; this chapter overrules it. Rooms are close to square
(Cart 224x256, Grand Hall 576x448 texels) and desktop screens are wide, so putting the
counter beside the room leaves a stage that matches the room. On 1920x1080 the Grand Hall
then fits at zoom 2 with the door queue visible; with a bottom dock it drops to zoom 1 or
hides the queue.

### 2.3 World camera

One camera covers the whole canvas. The world is drawn full-bleed; the stage rectangle is
only the framing target.

```ts
const fit = Math.min(Math.floor(stage.w / room.w), Math.floor(stage.h / room.h)); // device px per texel
const minZ = Math.ceil((20 * dpr) / 32);        // a tile is never smaller than 20 CSS px
const Z = Math.max(1, fit, minZ);
cam.setZoom(Z);
// put the room centre at the stage centre, snapped so texels land on device pixels
cam.setScroll(Math.round(sx * Z) / Z, Math.round(sy * Z) / Z);
```

When `Z > fit` (small phones in the largest shops) the camera follows activity and clamps
to the room. There is no manual zoom or pan. `CameraRig.ts` is retired.

### 2.4 UI camera

`UiScene` runs above `WorldScene` with its own camera at `uiZoom`. UI is laid out in UI
pixels; `uiW = devW / uiZoom`.

```ts
const k = size === 'phone' ? 1.5 : cssH >= 1300 ? 3 : 2;   // target CSS px per UI px
const uiZoom = Math.max(1, Math.round(dpr * k));
```

| Device | dpr | uiZoom | CSS px per UI px | UI width |
|---|---|---|---|---|
| iPhone 390x844 | 3 | 5 | 1.67 | 234 |
| Android 412x915 | 2.625 | 4 | 1.52 | 270 |
| Android 360x640 | 3 | 5 | 1.67 | 216 |
| iPad 820x1180 | 2 | 4 | 2.0 | 410 |
| Laptop 1366x768 | 1 | 2 | 2.0 | 683 |
| Desktop 1920x1080 | 1 | 2 | 2.0 | 960 |
| Desktop 2560x1440 | 1 | 3 | 3.0 | 853 |

Rules that follow: a touch target is at least 30 UI px on a side (45.6 CSS px at the
smallest factor in the table, 1.52); body text has a cap height of at least 7 UI px
(10.7 CSS px on the densest Android phones, 11.7 on iPhone, 14 on desktop). "Large UI" in settings is `uiZoom + 1` and a re-layout, which keeps text
on whole pixels; a 1.2x text scale would not.

### 2.5 Reference table (32 px tiles)

Computed from the rules above, not yet measured in a build. Stage = screen minus HUD and
counter. Cart room 224x256 texels, Grand Hall 576x448.

| Viewport | Family | Stage (device px) | Cart zoom | Cart tile (CSS px) | Hall zoom | Hall tile (CSS px) |
|---|---|---|---|---|---|---|
| 390x844 @3 | stacked | 1170x1176 | 4 | 42.7 | 2 | 21.3 |
| 360x640 @3 | stacked | 1080x924 | 3 | 32 | 2 (follows; room is 7% wider than the stage) | 21.3 |
| 844x390 @3 | side | 1269x1107 | 4 | 42.7 | 2 | 21.3 |
| 820x1180 @2 | stacked | 1640x1440 | 5 | 80 | 2 | 32 |
| 1366x768 @1 | side | 886x712 | 2 | 64 | 1 | 32 |
| 1920x1080 @1 | side | 1440x1024 | 4 | 128 | 2 | 64 |
| 2560x1440 @1 | side | 1840x1356 | 5 | 160 | 3 | 96 |
| 3440x1440 @1 | side | as 2560, centred | 5 | 160 | 3 | 96 |

Today a cat on a portrait phone is 13x19.5 CSS px. At Cart zoom 4 it is 42.7x64.

Because the world is full-bleed, the backdrop must cover far more than the room: about
9x20 tiles on a portrait phone and 54x23 tiles on an ultrawide monitor. Backdrop layers are
`TileSprite`s that repeat horizontally; sky extends upward as a flat colour and street
extends downward as repeating cobble.

### 2.6 First small win for the current game (NN-G0.2)

`computeViewportFit` gains a `dpr` argument and picks the largest integer `k` in device
pixels, with CSS zoom `k / dpr`.

| Viewport | Today | After |
|---|---|---|
| Phone landscape 844x390 @3 | zoom 1, 39% of screen | zoom 1.33, 70% |
| Tablet 820x1180 @2 | zoom 1, 13% | zoom 1.5, 30% |
| Windows laptop 1536x864 @1.25 | zoom 3, 88% | zoom 3.2, 100% |
| Desktop 1366x768 @1 | zoom 2, 49% | unchanged |
| Phone portrait 390x844 @3 | zoom 0.81, 26% | unchanged |

Portrait phones and 1x desktops only improve with the new layout. No zoom of a 16:9 frame
can fill a portrait screen.

## 3. UI layer

Canvas-drawn UI in `UiScene`, not DOM. Reasons: one palette and one pixel grid, one canvas
to screenshot, no pointer conflicts between DOM and canvas. The single DOM exception is a
`<textarea>` for save export and import, since the clipboard API is blocked in some iframes.

- Text: Phaser `BitmapText` from baked font atlases, drawn at whole multiples. Canvas
  `Text` antialiases and differs per platform; baked glyphs are identical everywhere, which
  also makes screenshots stable. This overrules the UX chapter's web font at 13–18 CSS px.
  English only at 1.0.
- Layout: `v2/ui/layout/` holds a declarative table of slots per family and size.
  A slot is `{ anchor, offset, size, safe: boolean }` in UI px; `layout(vp)` returns
  rectangles. Unit tests assert no overlap and that nothing interactive crosses a safe area.
- Kit: `v2/ui/kit/` — Button, IconPill, Card, BottomSheet, Tray, Toast, Bubble,
  ProgressArc, Stamp, Tabs, Modal. Nine-slice sprites, motion tokens, a reduced-motion path.
- Input: one pointer model for touch and mouse. Gestures `tap`, `hold` (with progress),
  `drag`, `swipe` in `v2/ui/gesture.ts`. Every interactive object registers through
  `hit.ts`, which enforces the 30 UI px minimum in development builds. Keyboard is an
  optional mapping layer and is never shown on a touch device.
- Audit hook: `window.__nyanUi.snapshot()` returns canvas coverage, every registered
  target (id, CSS rect, zone, word count), every text (string, cap height in CSS px,
  box, parent box) and the seat the counter was drawn for. Playwright lints read this
  instead of guessing from pixels. The running day is mostly a step ahead of the screen,
  so a test that compares both has to take both from the drawing.

## 4. Live service simulation

### 4.1 Model

Lives in `packages/sim/src/live/`. One tick is 100 ms (`TICKS_PER_SECOND = 10`). The
design chapter proposed 250 ms; 100 ms keeps the delay between a tap and its sim effect
under one animation beat and still costs nothing headless.

```ts
export interface LiveDay {                    // JSON-safe; can be saved mid-day
  readonly tick: number;
  readonly phase: 'lull' | 'rush' | 'lastCall' | 'closed';
  readonly rng: { arrivals: number; persona: number; events: number; staff: number };
  readonly special: SpecialId;                // the morning choice
  readonly weather: WeatherId;
  readonly cats: Readonly<Record<number, CatVisit>>; // queued | walkingIn | ordering | waiting | eating | leaving
  readonly seats: readonly (number | null)[];
  readonly counter: CounterState;             // the bowl on the player's counter
  readonly stations: readonly StationState[]; // staff automation
  readonly flow: number;                      // 0..100
  readonly feverTicks: number;
  readonly combo: number;
  readonly events: readonly ActiveEvent[];
  readonly tally: DayTally;                   // served, coins, tips, hearts, perfects, missed
}

export type Command =
  | { t: 'focus'; cat: number }
  | { t: 'ladle'; broth: BrothId; hold: number }   // 0..1000, measured by the view
  | { t: 'noodles'; stop: number }                 // 0..1000
  | { t: 'topping'; id: ToppingId }
  | { t: 'serve' }                                 // only when manual serve is on
  | { t: 'pet'; cat: number }
  | { t: 'collect'; cat: number }
  | { t: 'event'; id: EventId; action: string }
  | { t: 'pep'; staff: StaffId }
  | { t: 'sweep' };

export interface Stamped { readonly tick: number; readonly cmd: Command }

export function startDay(state: SimState, choice: MorningChoice): LiveDay;
export function step(state: SimState, day: LiveDay, cmds: readonly Command[]):
  { day: LiveDay; events: readonly LiveEvent[] };
export function settle(state: SimState, day: LiveDay): { state: SimState; report: DayReport };
export function replay(state: SimState, choice: MorningChoice, log: readonly Stamped[]):
  { state: SimState; report: DayReport; hash: string };
export function availableActions(day: LiveDay): number;   // for the dead-air metric
```

- `LiveEvent`s (`arrive, seat, order, step, served, tip, heart, yawn, leave, flow, fever,
  event, phase`) go to the world view, the UI and the audio cue map. They never feed back.
- `SimState` does not change during the day. The HUD shows `coins + day.tally.coins`;
  `settle` commits. Quitting mid-day cannot half-commit.
- All sim arithmetic is integer: ticks, coins, measures as 0..1000. No floats in state.
- Each RNG stream is a `number` in `LiveDay`, advanced by a pure
  `next(state) => [value, state]`. Player commands cannot disturb arrival draws.
- The view measures timing (hold length, ring position) in real milliseconds and sends
  the measure; the sim scores it. Pace 1.5x speeds the world clock, not the skill windows.

### 4.2 Loop in the view

`v2/runtime/liveLoop.ts`: an accumulator steps the sim in 100 ms slices, at most 5 per
frame. Commands queued since the last tick are stamped and appended to the log. Settings
and a hidden tab pause the loop; there is no catch-up afterwards.

### 4.3 Policies, balance, replay

- `type Policy = (state, day) => Command[]`. Three ship: `chill` (late inputs, misses
  events), `reference` (typical player), `master`. The old autopilot becomes
  `reference` plus an evening policy that spends coins.
- `balance.live.test.ts` pins tier-up windows under `reference`, and the cozy invariants
  under `chill` (reputation never falls, never out of stock with no way forward).
- Replay test: `seed + choice + command log` gives the same hash on every run and Node
  version in CI.
- Budget: 30 days x 8 seeds x 3 policies in under 10 s on the build machine.
- Mid-day resume (NN-G6.2): save `{ morning state, choice, log }` and replay to the
  saved tick on load.

### 4.4 Keeping the game shippable

New sim code is added beside the old. `planService`, `settleDay` and the prep actions stay
until the classic shell is deleted (NN-G6.4). `SimState` changes are additive with a
migration each; dead fields (`priceAdjust`, `menu`, `stockSpent`) are removed in one final
migration at NN-G6.1.

## 5. Scenes, folders and the flag

```text
apps/game/src/
  main.ts                 classic or v2, chosen by v2/boot/flag.ts
  (classic folders unchanged until NN-G6.4)
  v2/
    boot/      flag.ts  viewport.ts  shell.ts  preload.ts
    world/     WorldScene.ts  room.ts  backdrop.ts  camera.ts  lighting.ts  weather.ts  bubbles.ts
               actors/CatActor.ts  actors/pool.ts
    ui/        UiScene.ts  hit.ts  gesture.ts  text.ts  audit.ts
               layout/  kit/  hud/  counter/  sheets/
    phases/    machine.ts  title.ts  morning.ts  service.ts  closing.ts  evening.ts  decorate.ts
    runtime/   liveLoop.ts  session.ts  storage.ts  debugApi.ts
packages/sim/src/
  live/        types.ts  rng.ts  step.ts  cats.ts  counter.ts  stations.ts  flow.ts  settle.ts  policy.ts  metrics.ts
  content/     recipes.ts  toppings.ts  cats.ts  regulars.ts  events.ts  decor.ts  calendar.ts  specials.ts
```

- Two Phaser scenes run for the whole session. Phases (`title, morning, service, closing,
  evening, decorate`) are plain classes with `enter / update / exit`; `machine.ts` owns
  transitions. The shop never leaves the screen.
- Flag: `?v2=1` in the URL, or `localStorage['nyan-noodle/v2'] = '1'`. Until the flip the
  live site serves the classic game by default and the new game at `?v2=1`.
- Saves: the new game uses its own slot (`nyan-noodle/save-v2`) until the flip. At the
  flip the classic save is migrated into it once.
- The classic shell is frozen after NN-G0. It is not refactored; it is deleted at NN-G6.4.
- End-to-end tests: classic specs keep running until the flip; new specs live in `e2e/v2/`.

## 6. Content as data

`packages/sim/src/content/*.ts` are typed constant tables checked with `satisfies`. No
schema library. `content.test.ts` asserts unique ids, resolved references, word budgets for
text, and that unlock conditions are reachable. `scripts/content-assets.test.mjs` asserts
every id has its atlas frames and an audio cue. Adding a recipe, cat, event or decor piece
is a row plus art, not new code.

## 7. Asset pipeline

- Sources: layered PNGs under `art-src/` (see the art chapter §9.3). The existing
  `scripts/art/core.mjs` already reads and writes PNG with `node:zlib`, so no image
  dependency is added.
- Build: `scripts/art-v2/` — `build-rigs.mjs` (composite the cat layers), `quantize.mjs`
  (snap to the palette), `pack-atlas.mjs` (deterministic MaxRects, pages at most
  1024x1024, 2 px extrusion on tiles and backdrop, trimmed cat frames with the pivot kept).
  Running it twice gives byte-identical files; CI checks that.
- Pages: `world-0`, `cats-0`, `ui-0`, at most 4 MB of texture memory each, 16 MB in total.
- Loading: one `load.atlas` per page. Atlas URLs are imported with `?url` so Vite
  fingerprints them and applies the `/nyan-noodle/` base. Nothing uses a root-relative URL.
- The classic `nyan-atlas` is untouched until NN-G6.4.

## 8. Lighting and effects

| Effect | Approach | Low quality or reduced motion |
|---|---|---|
| Time-of-day tint with lantern pools | One half-resolution render texture, multiply blend. `fill` with the tint, `erase` a soft punch sprite at each light. Redrawn only when lights or the phase change | One flat tint rectangle |
| Lantern and stove glow | Pre-drawn radial sprites, additive blend, slow alpha breathing; at most 16 on screen | Static alpha |
| Contact shadows | One pooled dithered oval per cat and prop | Same, no scaling |
| Steam, rain, petals, snow, fireflies | `ParticleEmitter`s with hard caps (steam 24, rain 45, petals 20, fireflies 12) | 75% fewer; no rain streaks |
| Colour grading (option B) | `ColorMatrix` filter on the world camera | Off |

Option B is tried in the NN-A1.5 spike and only adopted if it survives software GL and
costs less than 2 ms on the phone. Per-sprite normal-mapped lighting is not used.

## 9. Audio integration

The sim's `LiveEvent` stream is the only source of gameplay cues. `v2/audio/cues.ts` maps
event to cue id; a test fails if any event kind has no cue. The scheduler reads
`day.flow` for stem layering. Details are in the audio chapter.

## 10. Saves

- Additive fields with migrations while both shells exist; one final migration at
  NN-G6.1 that drops dead fields. Fixtures for every version from 1 to 6 are migrated in
  tests.
- Carried forward: tier, coins, reputation, recipes, mastery, equipment, staff, regulars,
  furniture, goals. A returning player also gets a Founder lantern.
- Export and import keep the `NYAN1` prefix; old strings import through the same chain.
- Storage stays IndexedDB with a localStorage fallback (`meta/storage.ts`).

## 11. Budgets

| Budget | Limit | Measured by |
|---|---|---|
| Download before first tap (JS, atlases, fonts, first audio pack) | 1.5 MB transferred | Size test on `dist/` in CI |
| Total download at 1.0 | 9 MB, of which audio at most 6 MB | Same |
| Texture memory | 16 MB | Sum of atlas page areas x 4 bytes, in CI |
| Objects on the display list in service | 400 | Debug counter asserted in e2e |
| Active particles | 60 | Same |
| Script time per frame under 4x CPU throttle | 4 ms at the 95th percentile | Playwright with CDP throttling |
| Frame rate on the owner's phone | 60 fps, no hitch over 50 ms in a day | `?perf=1` overlay at each gate |
| Headless balance run | 10 s for 720 days | Vitest timing |

CI runs on software GL, so its frame rate is not evidence. Real-device numbers come from
the gates.

## 12. Tests and gates

| Gate | Runs where | What it proves |
|---|---|---|
| `npm run check` (typecheck, lint, format, unit, asset validators, build) | GitHub CI and `skrun` | Baseline |
| Replay determinism | Unit | Same inputs, same hash |
| Balance windows and cozy invariants | Unit, 8 seeds x 3 policies | Pacing; no dead ends |
| Fun metrics (actions per minute, dead air, time to first reward, new-thing cadence) | Unit on logs, plus one e2e timer | The loop is busy and rewarding by measure |
| UX lints (coverage, target size and gap, cap height, element count, word count, no keyboard hints on touch, safe areas, thumb zone) | Playwright on `__nyanUi`, 7 viewports | The owner's first two complaints cannot regress |
| Viewport capture pack | Playwright (headless) | Named screenshots for review |
| Vision review of the capture pack | Reviewer agent | Art criteria from the style book |
| Art lints, audio validator | Node scripts in `check` | Palette, outline, sizes, loudness, loop seams |
| Size and texture budgets | Node script in `check` | §11 |
| Owner play test | Phone and desktop | Feel, at Gates 1 to 3 |

End-to-end tests drive the sim with commands through the debug API, so they do not depend
on frame timing. A small set uses real pointer events to prove hit targets.

## 13. Risks

| Risk | Mitigation |
|---|---|
| Phaser 4 effects misbehave on software GL or weak phones | Every effect has a flat fallback and sits behind the quality setting; proven in NN-A1.5 before art depends on it |
| iPhone Safari cannot hide its toolbars | Fill the visual viewport; offer "Add to Home Screen" for true full screen; say so in settings |
| Determinism drift | Integer-only state, RNG in state, replay hash test in CI |
| Two shells in one bundle | Temporary; the classic shell is frozen and deleted at NN-G6.4 |
| File-size cap pressure | New code starts in small modules; no file is created above 250 lines |
| The new loop is not fun | Gate 1 is a real play test on the Cart tier before any breadth is built |
