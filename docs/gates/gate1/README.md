# Gate 1 owner playtest pack (NN-G3.6)

One night at the Street Cart, packaged for Ian's Gate 1 playtest against
`STYLEBOOK.md` §13 ("One night at the cart": phone fills the screen, one-handed
bowl cooking without instructions, the approved bake-off look, and wanting to
play day 2). This pack is evidence, not approval: **Gate 1 stays closed until
Ian gives an explicit exact-head sign-off on the PR.** Do not start `NN-G4` or
`NN-A2` before that.

## How to play it

Open `?v2=1&seed=42`, tap **Play**, pick the first morning card, hold **POT**,
tap **NDL** (basket), tap the shown topping, then tap the waiting cat to collect
the tip. Settings → Save exports the JSON/`NYAN1` save with no browser prompt.

## Screenshots

`e2e/v2/gate1-pack.spec.ts` captured all 35 PNGs on this host (Chromium 1.65.1)
from a real browser service day; 7 `REFERENCE_VIEWPORTS` × 5 phases. Each is a
canvas screenshot at the profile's device scale factor. At every one of those
35 phase/viewport combinations the pack also asserts the binding U1 full-bleed,
U3 touch geometry/clearance, U4 typography, U5 control count, U7 copy word
limits, U10 touch purity and U11 safe-area lints (the same rules as the frozen
`e2e/v2/ux-lint.spec.ts`, checked at each phase rather than only at boot).

One deliberate exception: at `closing`, `CoasterModal` intentionally registers
`counter.primary` as the Next-day alias for the frozen `world.spec` tap, so it
shares the `closing.nextDay` hit box and the U3 pairwise clearance check skips
just that pair. Every other target pair is checked.

A short phone-portrait service clip is included at
[gate1-clip.webm](gate1-clip.webm) (title → morning → service → first bowl,
recorded by Playwright from the real browser).

| Viewport                   | title                                              | morning                                                | service                                                | counter                                                | closing                                                |
| -------------------------- | -------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------ |
| phone-portrait 390×844@3   | [title](screenshots/phone-portrait--v2-title.png)  | [morning](screenshots/phone-portrait--v2-morning.png)  | [service](screenshots/phone-portrait--v2-service.png)  | [counter](screenshots/phone-portrait--v2-counter.png)  | [closing](screenshots/phone-portrait--v2-closing.png)  |
| phone-android 360×640@3    | [title](screenshots/phone-android--v2-title.png)   | [morning](screenshots/phone-android--v2-morning.png)   | [service](screenshots/phone-android--v2-service.png)   | [counter](screenshots/phone-android--v2-counter.png)   | [closing](screenshots/phone-android--v2-closing.png)   |
| phone-landscape 844×390@3  | [title](screenshots/phone-landscape--v2-title.png) | [morning](screenshots/phone-landscape--v2-morning.png) | [service](screenshots/phone-landscape--v2-service.png) | [counter](screenshots/phone-landscape--v2-counter.png) | [closing](screenshots/phone-landscape--v2-closing.png) |
| tablet-portrait 820×1180@2 | [title](screenshots/tablet-portrait--v2-title.png) | [morning](screenshots/tablet-portrait--v2-morning.png) | [service](screenshots/tablet-portrait--v2-service.png) | [counter](screenshots/tablet-portrait--v2-counter.png) | [closing](screenshots/tablet-portrait--v2-closing.png) |
| desktop-1366 1366×768@1    | [title](screenshots/desktop-1366--v2-title.png)    | [morning](screenshots/desktop-1366--v2-morning.png)    | [service](screenshots/desktop-1366--v2-service.png)    | [counter](screenshots/desktop-1366--v2-counter.png)    | [closing](screenshots/desktop-1366--v2-closing.png)    |
| desktop-1920 1920×1080@1   | [title](screenshots/desktop-1920--v2-title.png)    | [morning](screenshots/desktop-1920--v2-morning.png)    | [service](screenshots/desktop-1920--v2-service.png)    | [counter](screenshots/desktop-1920--v2-counter.png)    | [closing](screenshots/desktop-1920--v2-closing.png)    |
| desktop-2560 2560×1440@1   | [title](screenshots/desktop-2560--v2-title.png)    | [morning](screenshots/desktop-2560--v2-morning.png)    | [service](screenshots/desktop-2560--v2-service.png)    | [counter](screenshots/desktop-2560--v2-counter.png)    | [closing](screenshots/desktop-2560--v2-closing.png)    |

## Live-day FUN metrics

Measured from a real 125 s (1250-tick) service day on phone-portrait, seed 42,
first morning card (`extra-chashu`, clear), with actual ladle/noodle/topping
commands from `bridge.getRunSnapshot().commandLog` replayed through
`live.measureLiveDay(preDayState, choice, commandLog)`. The pre-day `SimState`
is exported through the settings UI **at title, before `startDay()`**, and the
choice is read from the card text the browser actually displays (then
cross-checked against `live.dealMorningSpecials(seed, day)[0]`) instead of being
guessed by the test. Evidence: `test-results/gate1-pack/gate1-metrics.json`
(generated by the spec). The spec itself asserts all three stylebook §10 Cart
targets, so a regression in any metric fails the pack. APM and dead air are
stable across runs; the first-reward tick moves with real gesture timing.

| Metric             | Measured          | Stylebook §4 target  | Result |
| ------------------ | ----------------- | -------------------- | ------ |
| FUN-1 APM, Cart    | 16.2              | 12–24                | pass   |
| FUN-2 max dead air | 1 tick (0.1 s)    | ≤ 6.0 s (≤ 60 ticks) | pass   |
| FUN-3 first reward | tick 108 (10.8 s) | ≤ 35 s (≤ 350 ticks) | pass   |

`manualServe === false` was asserted from both the exported v2 save and the
live bridge state before measuring; `measureLiveDay` replays the default
`manualServe: false`, so the numbers and the played day agree. The settings
toggles were never pressed in this pack.

Bridge hook deviation (documented, not hidden): this checkout's boot hook
(`apps/game/src/v2/boot/shell.ts`) exposes only
`getRunSnapshot().commandLog`, not the whole snapshot object, to the browser.
The spec therefore reads `manualServe` from both the bridge debug state and the
exported save, and uses the title-time export as `preDayState`; the app code was
left untouched as this ticket's Modify list requires. `weather: 'clear'` is
read from `MorningTray`'s fixed card deal and asserted against the shown card's
special. Review follow-up on head 8003b3a: added per-phase lints and the clip,
asserted FUN-1..3 in-test, and moved the export to before `startDay()` so the
measured day is the one Ian actually plays.

## Commands run on lane-box (real output, exit code 0)

| Command                                                                                                                                                                                                                    | Result                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `npm ci --no-audit --no-fund`                                                                                                                                                                                              | 541 packages, exit 0                                     |
| `npx prettier --write e2e/v2/gate1-pack.spec.ts docs/gates/gate1/README.md`                                                                                                                                                | formatted, exit 0                                        |
| `npx tsc --noEmit`                                                                                                                                                                                                         | no diagnostics, exit 0                                   |
| `npm run check` (typecheck, lint, format:check, 660 vitest tests, validate-assets, build, art2:validate, docs:links)                                                                                                       | 67 files / 660 tests passed, exit 0                      |
| `npx playwright test e2e/v2/gate1-pack.spec.ts --project=chromium --workers=4 --reporter=list`                                                                                                                             | 9 passed (7 viewport packs + clip + FUN metrics), exit 0 |
| `npx playwright test e2e/v2/shell.spec.ts e2e/v2/ux-lint.spec.ts e2e/v2/kit.spec.ts e2e/v2/world.spec.ts e2e/v2/counter.spec.ts e2e/v2/ftue.spec.ts e2e/v2/dayloop.spec.ts --project=chromium --workers=4 --reporter=list` | 60 passed, exit 0                                        |
| `E2E_BASE_PATH=/nyan-noodle/ npx playwright test e2e/v2/shell.spec.ts e2e/v2/dayloop.spec.ts --project=chromium --workers=3 --reporter=list`                                                                               | 16 passed, exit 0                                        |
| `npx playwright test e2e/boot.spec.ts e2e/mobile.spec.ts --workers=4 --reporter=list`                                                                                                                                      | 8 passed, exit 0                                         |

`e2e/v2/gate1-pack.spec.ts` is 400 LOC, at the 400 LOC whole-file cap.

## $0 spend

No packages, services, infrastructure, hosting, workflows or publication
assets were added or changed. The pack uses the repository's existing
Playwright/Chromium toolchain and local `npm ci`; spend is `$0`.

## Known issues for Ian's playtest

1. The phone-portrait service/counter screenshots show a large empty brown
   dock area with only the small POT/NDL/EGG controls at its top-left, and a
   large empty slate area to the right of the shop. The canvas itself fills
   the viewport and binding UX lints pass, but the composition may not read
   as "the game fills the phone" in the §13 sense. Judge it on the phone.
2. The desktop title screenshot shows a solid dark-grey rectangle over the
   centre of the stall/street; it is present in the title phase only. The
   frozen shell pixel assertions still pass.
3. The closing coaster in the captured pack showed `customersServed: 0` and
   other all-zero tally lines with a `GOAL MET` badge, even though the live
   bridge counted served bowls during service. The coaster labels and the
   report's zero-value path need Ian's eye; this ticket does not change sim
   or closing UI code.
4. The DOM save overlay's `Apply` button sometimes leaves the textarea open
   when the unchanged export JSON is submitted; the pack reads the export and
   closes with `Close`. `dayloop.spec.ts` separately proves Apply with an
   edited save works. Out of scope here.
5. At `closing`, `counter.primary` and `closing.nextDay` intentionally share
   a hit box (the frozen `world.spec` Next-day tap alias); the per-phase lint
   skips only that one target pair.
6. The pack drives service with deterministic `bridgeAdvance` sweeps rather
   than 125 s of wall-clock waiting, so APM/dead-air measure the sim tick
   stream, not human reaction time. Ian's live phone playtest is the
   authoritative feel check.

## Sign-off

Ian: play `?v2=1` on your own phone and desktop, check the §13 Gate 1 list,
then give an explicit approval on the exact PR head. The PR must carry the
`owner-gate` label so the auto-merge sweep cannot land it before that
approval. This pack does not merge anything and does not start `NN-G4` /
`NN-A2`.
