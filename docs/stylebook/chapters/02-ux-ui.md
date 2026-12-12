# Nyan Noodle — UX/UI Lead Proposal

**Role:** UX/UI Lead (Controls, Layouts, Flow, HUD, Onboarding, Accessibility, Platform)  
**Date:** 2026-12-11 | **Codebase Baseline:** `main` (`aebeb3c`)  
**Deliverable:** Style-book chapter + kanban work breakdown for graduating Nyan Noodle from fixed-480×270 MVP to a full-bleed cozy cat ramen game.

---

## 1. UI Audit (`main` Codebase & 2026-12-11 Screenshots)

Measured from `apps/game/src/**` (`config.ts`, `main.ts`, `theme/hud.ts`, `theme/hitArea.ts`, `meta/*`, `service/*`, `shop/*`, `build/*`, `audio/*`) and `audit-2026-12-11/metrics.json`.

### 1.1 Per-Viewport Canvas Coverage, Glyph Sizes & Touch Targets

`config.ts` hardcodes `NATIVE_WIDTH = 480`, `NATIVE_HEIGHT = 270`, `Phaser.Scale.NONE`, and `computeViewportFit`. `theme/hud.ts` renders `"Courier New", Courier, monospace` at `FONT_BASE_PX = 8`. On touch devices (`isTouchDevice()`), `createButton` adds `desiredPad = 5` native px per side, clipped by `safeHorizontalPad` / `safeVerticalPad` (`theme/hitArea.ts`) whenever buttons sit close.

| Viewport (`metrics.json`) | Inner CSS px | DPR | Canvas Fit (CSS px) | Zoom | Screen Coverage | Void % | Base Font (`8px`) CSS px | `12px` Btn (CSS px) | `14px` Btn (CSS px) | `18px` Btn (CSS px) |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|
| **Phone Portrait** | `390×844` | 3 | `390×219.4` | `0.8125` | **26.0%** | 74.0% | **6.5 px** (~4.5 px cap) | **9.8 px** | **11.4 px** | **14.6 px** |
| **Phone Landscape** | `844×390` | 3 | `480×270` | `1` | **39.4%** | 60.6% | **8.0 px** (~5.5 px cap) | **12.0 px** | **14.0 px** | **18.0 px** |
| **Tablet Portrait** | `820×1180` | 2 | `480×270` | `1` | **13.4%** | 86.6% | **8.0 px** (~5.5 px cap) | **12.0 px** | **14.0 px** | **18.0 px** |
| **Desktop 1366** | `1366×768` | 1 | `960×540` | `2` | **49.4%** | 50.6% | **16.0 px** | **24.0 px** | **28.0 px** | **36.0 px** |
| **Desktop 1920** | `1920×1080` | 1 | `1920×1080` | `4` | **100.0%** | 0.0% | **32.0 px** | **48.0 px** | **56.0 px** | **72.0 px** |
| **Desktop 2560** | `2560×1440` | 1 | `2400×1350` | `5` | **87.9%** | 12.1% | **40.0 px** | **60.0 px** | **70.0 px** | **90.0 px** |

**Measured Pad Reality (`theme/hitArea.ts`):**
- In `BuildPanel.ts`, 16 buttons (`BTN_H = 14`, `BTN_STEP = 15`) have a **`1px` vertical gap**, so `safeVerticalPad` resolves to `Math.floor(1 / 2) = 0`. Touch target height on `phone-portrait` is **`11.4 CSS px`**, less than 26% of the `44 CSS px` minimum.
- On `UpgradeScene.ts`, row buttons are `108×12` native px (`9.75 CSS px` tall on phone portrait); even unclipped `5px` pad yields only `17.9 CSS px`.
- On `ServiceScene` (`service/touch.ts`), `ServiceTouchControls` proves large touch pads work: `HOLD/STOP/SERVE` is `150×90` native px (`122×73 CSS px` portrait) / `92×48 CSS px` landscape, and each of the 6 topping pads is `43×73 CSS px` portrait / `51.7×48 CSS px` landscape — yet the neighbouring ticket rail (`tickets.ts`) is only `22–24px` (`17.9–19.5 CSS px`) tall.

### 1.2 Per-Screen Inventory (Panels, Buttons, Text Rows & Keyboard Hints)

| Current Screen | Source Files | Panels | Buttons / Interactive | Text Rows / Items | Keyboard / Mouse-Only Hints | Screenshot & Code Findings |
|---|---|---:|---:|---:|---:|---|
| **BootScene** | `scenes/BootScene.ts` | 1 + 24 swatches | 2 (`Open shop`, `Menu`) | 27 | 0 | Dev colour-swatch harness still registered in production `sceneList` (`main.ts:65`). |
| **TitleScene** | `meta/TitleScene.ts`, `audio/settingsPanel.ts` | 1 (`Menu`) + 1 (`Audio`) | **5** (`Sound`, `Continue`, `New game`, `Import`, `Export`) + **7** Audio = **12** | 4–8 | 0 | `Menu` modal dialog; `window.prompt()` OS popups (`TitleScene.ts:148,179`); inline `Erase & start?` label swap (`:139`). |
| **PrepScene** | `meta/PrepScene.ts`, `meta/goalsPanel.ts`, `meta/coach.ts` | **3** (`Menu & prices`, `Stock & kitchen`, `Goals`) + Coach | **10** (Day 1) → **17** (3 recipes + pantry offer) | **20–24** | 0 (`coach` says `KEYS: no shortcuts`) | Steppers (`-`/`+` `16×14`), `On`/`Off` (`30×14`), `[ ]`/`[x]` ASCII checkboxes (`goalsPanel.ts:69`), `Buy 5 / 10 / Fill`; coach box clips panel headers (`phone-portrait--02`). |
| **ServiceScene (Kitchen)** | `service/ServiceScene.ts`, `hud.ts`, `layout.ts`, `touch.ts`, `tickets.ts`, `stageView.ts` | **3** (`rail`, `Cooking`, `Today`) + footer strip | **6–16** (`1..8` tickets, `HOLD/STOP/SERVE` or `<=6` pads, `Open doors!`, `?`) | **13–19** | **5:** `SPACE` in 3 stage prompts (`ServiceScene.ts:224,295,314`), `1..N` toppings (`:306`), landscape footer `click tickets SPACE advance W heat 1-6 toppings` (`hud.ts:87`) | `phone-landscape--07` shows `SPACE`/`W` keyboard prompt; `phone-portrait--05` shows `SPACE` in `Cooking`; `ServiceScene.ts:337` prints `FAILED` in `chiliRed`; `Today` is 5 lines of prose. |
| **ShopScene (Service)** | `shop/ShopScene.ts`, `hudView.ts`, `interact.ts`, `CameraRig.ts`, `sound.ts` | **1** (`Nyan Noodle` 128×66) | **2–3** HUD (`Skip day` + `x1..x8` + `?` in session; `Build` + `?` in sandbox) + cats + coins | **5** (4 HUD rows + hint) | **1:** `+/- zoom arrows pan` permanent (`hudView.ts:71`) | `Nyan Noodle` box covers upper-left kitchen (`desktop-1920--14`, `phone-portrait--09`); `ShopSound` (`sound.ts:35`) uses `ESC`-only `createPauseOverlay`, leaving **no touch Pause/Audio button**. |
| **ShopScene (Build)** | `shop/ShopScene.ts`, `build/BuildPanel.ts`, `shop/touch.ts` | **2** (`Nyan Noodle`, `Build` 104×264) | **20** (`16` stacked sidebar + `Done`/`Open shop` + `Rotate` + `Cancel` + `?`) | **21+** | **3:** `Rotate [R]`, `+/- zoom arrows pan`, `click to place (R turns)` | `Appeal 5 (+0%) Next: 900c 3.5*` overflows panel edge; `Pick furniture, click to place` crosses bottom border (`desktop-1920--15`, `phone-portrait--15`); **duplicate Rotate buttons**. |
| **ReportScene** | `meta/ReportScene.ts`, `meta/goalsPanel.ts` | **2** (`Takings`, `Reputation & feedback`) | **3** (`?`, `Upgrades`, `Start day N`) | **17–24** | 0 | Reads like an accounting spreadsheet (`-30c`, `+0.37 today`); zero celebratory game feedback. |
| **UpgradeScene** | `meta/UpgradeScene.ts` | **3** (`Recipes`, `Equipment`, `Staff cats`) | **11–15** (`3` recipes + `4` equip/build + `1–5` staff/pager + `2` footer + `?`) | **17–23** | 0 (`coach` says `KEYS:`) | Narrow `162px/162px/136px` columns pack cryptic abbreviations (`q78`, `L0 ★0.5`); `12px` buttons (`9.75 CSS px` on phone!). |
| **RegularsScene** | `meta/RegularsScene.ts` | **1** (`Familiar faces`) | **1–3** (`Back to prep`, `< Prev`, `Next >`) | **up to 23** | 0 | Missing `?` button; literal `♥♥♥♥4` string; tiny `0.85×` cropped faces (`13.6×10.2` native px). |
| **MilestoneScene** | `meta/MilestoneScene.ts` | **1** (`Grand Ramen Hall`) | **2** (`Keep playing`, `New shop`) | **6–7** | 0 | Inline `Sure? Erases` label mutation (`MilestoneScene.ts:76`). |
| **PauseOverlay** | `audio/pause.ts`, `audio/settingsPanel.ts` | **2** (`Paused`, `Audio`) | **8** (`Resume`, 3× `-/+`, `Mute: off`) | **5** | **2:** `ESC`-only trigger + `ESC to resume` label | **Completely unreachable on phones/tablets** without a hardware keyboard. |

### 1.3 Patterns Making the Game Read as a Desktop Application

1. **Window Chrome (`drawPanel`):** Cream rectangles capped with `#3b4a8c` indigo title bars (`Menu`, `Build`, `Takings`, `Audio`) mimic Windows/POS dialogs instead of cozy wooden props, ramen tickets, or chalkboards.
2. **Utility Form Inputs:** `-`/`+` price/audio steppers (`16×14` / `24×14`), `[ ]`/`[x]` ASCII checkboxes, `On`/`Off` toggles, and `Buy 5 / Buy 10 / Fill` stock rows feel like an inventory database.
3. **Debug Telemetry Strings:** `Day 1 service 25/120 / Queue 0 Seated 2/2 / Served 0 Lost 0 / Greets 3/3 Tips +0` exposes raw sim fields on top of the kitchen.
4. **Native Browser Prompts:** `window.prompt()` interrupts immersion for save import/export.
5. **Keyboard-Bound Controls:** `[R]`, `SPACE`, `W`, `1-6`, `+/- zoom arrows pan`, and `ESC` leak desktop tooling onto touch viewports.
6. **Nine Disconnected Scenes:** Hard-cut scene transitions hide the living cat shop whenever the player visits Prep, Kitchen, Report, Upgrades, or Regulars.

---

## 2. Checkable UX Principles

Every PR touching `apps/game/src` must obey these 12 checkable rules:

| ID | Principle | Checkable Rule / Threshold | Verification |
|---|---|---|---|
| **UX-01** | **Full-Bleed Viewport** | Canvas covers **100%** of `visualViewport` width & height (`0px` navy void) on all breakpoints. | Playwright coverage lint |
| **UX-02** | **Thumb-Safe Hit Targets** | Every interactive element is `>= 44×44 CSS px` (`>= 48×48` for Counter cooking controls) with `>= 8 CSS px` dead-zone gap to neighbours (no invisible overlap). | Playwright target-box lint |
| **UX-03** | **Readable Pixel Type** | Rendered glyph height `>= 11 CSS px` (`>= 12 CSS px` body, `>= 10 CSS px` absolute floor for badge numerals) on phones; `>= 14 CSS px` on tablet/desktop. | Playwright glyph-size lint |
| **UX-04** | **Strict Complexity Cap** | Max interactive chrome targets: `<= 3` on `TITLE` / `CLOSING`, `<= 5` in `MORNING` / `EVENING`, `<= 2` HUD + `<= 12` Counter (`<= 8` active per step) in `SERVICE`, `<= 10` in `DECORATE`, `<= 12` visible per open sheet. | Playwright element-count lint |
| **UX-05** | **One Primary Action** | Every screen/sheet has **one** dominant gold/lantern primary CTA (`Play`, `Open`, `Serve`, `Next Day`, `Done`). | Screenshot + role review |
| **UX-06** | **Icon-First & Word Budget** | Button labels `<= 3` words; cards/toasts `<= 12` words; sprite icons lead labels (never ASCII `[ ]` or `♥4`). | Playwright word-count lint |
| **UX-07** | **One-Handed Thumb Zone** | On Phone Portrait (`390×844` & `360×640`), 100% of frequent `SERVICE`, `MORNING`, and `DECORATE` controls sit in the bottom `40%` (`y >= 0.58 * H`, above `safe-area-inset-bottom`). | Playwright rect-region lint |
| **UX-08** | **Zero Keyboard-Only Hints** | Zero mentions of `SPACE`, `ESC`, `W`, `WASD`, `arrows`, `[R]`, `+/-`, `1-6`, or `click` when `hasTouch: true`. | Playwright copy-regex lint |
| **UX-09** | **Meters Over Telemetry** | Day time = curved clock arc; patience = warm bubble ring + sleepy icon; combo = steam Flow meter; mastery/affection = filled pips/hearts. No `25/120` or `q78` fractions. | Screenshot review |
| **UX-10** | **Cozy, Non-Punitive Feedback** | Zero flashing red timers or `FAILED` banners. Slow orders emit soft puff smoke + sleepy `z` yawn and smaller tip. | Palette & copy audit |
| **UX-11** | **No OS Browser Popups** | Zero `window.prompt`, `alert`, or `confirm` calls; all dialogs use in-game 9-slice modals. | Code grep + Playwright test |
| **UX-12** | **Diegetic + Dock Parity** | Every evening feature opens by tapping its shop prop (Door, Register, Blueprint, Album) OR the 4-icon Evening Dock — never hidden behind mystery clicks. | E2E navigation smoke test |

---

## 3. Control Scheme

### 3.1 Complete Verb Mapping (Touch, Mouse, Optional Keyboard/Gamepad)

Four core verbs (**Tap**, **Hold**, **Drag**, **Swipe**) cover the entire game. Touch and Mouse share identical interactions; Keyboard/Gamepad remain optional shortcuts.

| Game Action | Touch (Primary) | Mouse (Primary) | Optional Keyboard / Gamepad | Feedback (VFX / Audio / Haptic) |
|---|---|---|---|---|
| **Confirm Primary CTA** | **Tap** hero pill | **Left-click** hero pill | `Enter` / `Space` / Gamepad `A` | Wooden clack + squash `0.94` (`70ms`) |
| **Select Order to Cook** | **Tap** cat order bubble OR counter order clip | **Click** bubble or clip | `Tab` / `Q,E` / `LB,RB` cycle | Order snaps onto counter mat + chime |
| **Ladle & Simmer Broth** | **Hold** Broth Pot (`0.5–1.0s`) until gold arc enters bracket; release | **Hold** left button on pot | Hold `Space` / `RT` | Simmer pitch rises; sweet-band sparkle + `8ms` haptic |
| **Boil & Lift Noodles** | **Tap** (or **Swipe Up**) Noodle Basket when ring enters bracket | **Click** (or flick up) basket | `Space` / `A` | Splash puffs + basket bounce |
| **Add Toppings (`2–4`)** | **Tap** topping bowl icon (or **Drag** onto bowl) | **Click** (or drag) topping | `1-6` *(hidden unless keys used)* | Plop bounce + topping sprite lands in bowl |
| **Serve Finished Bowl** | **Swipe Up** on finished bowl OR **Tap** Serve glow | **Click** or drag-up bowl | `Space` / `Enter` / `A` | Bowl zips to pass; steam burst; `[10,30,15]ms` haptic |
| **Greet Waiting Cat** | **Tap** queued/arriving cat in diorama | **Click** cat | `G` / `X` on focused cat | Pink heart pop + ear wiggle + patience refresh |
| **Collect Tip Coin** | **Tap** (or **Swipe** across) bobbing tip coins | **Click** or sweep mouse | Auto-collects gently on close; `C` | Coin arcs into HUD pill + `coins` chime + `12ms` haptic |
| **Pet Regular / Event** | **Tap** regular cat (heart badge) or event toast | **Click** cat or toast | `E` / `Y` | Purr SFX + sparkles + affection pip |
| **Pick Morning Card** | **Tap** 1 of 3 Special cards | **Click** card | `1-3` or `A/D` + `Enter` | Card lifts + stamps `Today's Special` |
| **Decorate: Place Item** | **Drag** item from icon tray to grid (or **Tap** item → **Tap** tile) | **Drag** or click-to-place | `Arrows` + `A` | Snapped ghost (`-28px Y` touch offset) + check/cross hatch |
| **Decorate: Edit Piece** | **Tap** placed piece → opens 3-icon ring (**Rotate**, **Move**, **Store 50%**) | **Click** piece (`Right-click` quick-rotates) | `R` rotate, `Del` store | Bounce + directional arrow on stools/counters |
| **Scroll / Page Sheets** | **Swipe** up/down (sheet) or left/right (album) | **Wheel** / drag / edge chevrons | `Up/Down` / `Left/Right` | Momentum scroll with soft snap |
| **Open Pause / Settings** | **Tap** top-right Gear icon | **Click** Gear or `Esc` | `Esc` / `Start` | Scene dims softly; Settings modal opens |

*Double-tap convenience:* Double-tapping placed furniture quick-rotates 90°, **never required** because single tap opens the contextual `Rotate / Move / Store` ring.

### 3.2 Counter Micro-Action Pacing & Forgiveness

Instead of blocking the screen with a 3-stage minigame before service (`ServiceScene`), cooking happens **live on the Counter Workbench** in **3–5 seconds per bowl**:

| Micro-Step | Target Duration | Forgiveness Rule (Pillar 2) | Staff Hand-Off Behaviour |
|---|---|---|---|
| **1. Broth Ladle** | `0.6–0.9s` Hold | Releasing early/late never fails the bowl; hitting inside `[0.35..0.85]` bracket awards full gold quality (`+tip` chance). | Staff cats auto-ladle any unselected order on idle stoves. |
| **2. Noodle Lift** | `0.8–1.4s` Sweep | Wide `±18%` green-gold sweet band (`soft`/`firm` mark); missing simply drops bonus sparkles with zero failure state. | Staff drain noodles steadily at baseline quality (`q70–85`). |
| **3. Toppings** | `1.0–1.5s` (2–4 taps) | Counter highlights the `2–4` required topping bowls softly; wrong topping plays gentle "nope" wobble without deducting score. | Staff garnish remaining bowls so the player conducts peak rush orders. |
| **4. Serve** | `0.3s` Swipe/Tap | Instant feedback; bowl slides smoothly up into the shop pass and immediately walks out to the seated cat. | Player can step off counter anytime to greet queue & grab tips. |

### 3.3 Explicit Removals

- **Removed from player UI:** `+/-` zoom keys, `WASD`/Arrows camera pan, 2-finger pinch-zoom, `1-6` keycap labels on topping bowls, `SPACE`/`W` stage prompts, `ESC to resume` text, `Skip day` button, `x1/x2/x4/x8/x16` speed spam on service HUD, `Buy 5 / Buy 10 / Fill` stock buttons, per-recipe `-/+` price steppers, `window.prompt()` import/export.
- **Pace option (Settings only):** Single `Pace: Cozy 1× / Brisk 1.5×` toggle inside Settings for late-game comfort; Playwright/dev tests keep `window.__nyan` speed hooks.

### 3.4 Auto-Framing Camera Behaviour

Replaces `CameraRig.ts`:

1. **Integer Device-Pixel Fit:** Given hi-bit 32px tiles (`cols = gridWidth + 2`, `rows = gridHeight + 4` from `shop/layout.ts`), compute largest integer zoom `Z` in **device pixels** (`canvas.width = vw * dpr`, `canvas.height = vh * dpr`) that keeps all `cols × rows` inside the **World Stage Rect**. On `390×844 @3x` (`Stage Rect` = `1170×1176` device px): Cart (`7×8` tiles = `224×256px` world) renders at **`Z = 4` device px (`1.33× CSS`)** (`896×1024` device px with street margin); Grand Hall (`18×14` tiles = `576×448px` world) fits at **`Z = 2` device px (`0.67× CSS`)** (`1152×896` device px) — pixel-sharp at every DPR with zero fractional blur.
2. **Gentle Activity Bias (Grand Hall Portrait):** Only when a venue exceeds stage width on narrow portrait screens, camera smoothly glides horizontally (`lerp 0.06`, clamped within street boundaries) toward the newest order or waiting queue, showing an edge-peek bubble arrow if another cat waits off-edge. Snaps instantaneously if `reducedMotion` is enabled.
3. **Decorate Framing:** Entering `DECORATE` fits **100% of editable floor tiles** above the bottom tray at an integer DPR zoom with zero manual pan.

---

## 4. Screen Architecture (One World + Overlay Layer)

Retire the 9 separate scenes (`TitleScene`, `PrepScene`, `ServiceScene`, `ShopScene`, `ReportScene`, `UpgradeScene`, `RegularsScene`, `MilestoneScene`, `BootScene` from prod). Boot into **one persistent world + one overlay**:

- **`WorldScene` (Bottom Layer, 100% viewport):** Always-live dusk street, shop interior, dynamic lantern lighting, steam/rain/petals, cats, furniture, and in-world tip/heart/order bubbles.
- **`UiOverlayScene` (Top Layer, CSS-px coordinates rendered at DPR):** Top HUD strip, Counter Workbench, Bottom Sheets, Icon Trays, Stamps, Modals, and syncs a hidden semantic DOM `#sr-overlay` mirror for screen readers and Playwright.

*Why unified Phaser `UiOverlayScene` + `#sr-overlay` instead of pure-DOM sheets?* Keeping cards, 9-slices, counters, and stamps on the canvas guarantees exact 24-colour palette fidelity, zero DOM-canvas pointer occlusion bugs, and complete screenshot capture in one `<canvas>`, while `#sr-overlay` delivers full accessibility and DOM-speed Playwright geometry checks. (DOM `<textarea>` appears only inside the Settings Save Import/Export drawer as clipboard fallback.)

### 4.1 State & Flow Diagram

```text
 [BOOT] ─► [TITLE] (Live animated shop behind emblem + Play pill)
              │
        Tap Play / Continue
              ▼
         [MORNING] (~10s: 3 Special Choice Cards + auto-restock badge)
              │
        Tap 1 Card (or Open CTA)
              ▼
         [SERVICE] (2.5-3m live day: Counter Workbench + Diorama + Events)
              │
        Day Clock Arc finishes
              ▼
         [CLOSING] (Closing Tally slip + Wax Stamps + Unlock badge)
              │
        ┌─────┴──────────────────────────┐
        ▼                                ▼
  [Next Morning]                    [EVENING] (Quiet shop; prop glows + 4-icon Dock)
  (loops to MORNING)                     ├──► [CATALOG]  (Recipes / Kitchen / Staff / Expand)
                                         ├──► [DECORATE] (Full grid + Bottom Tray + Ring)
                                         ├──► [ALBUM]    (Cat Sticker Book)
                                         └──► [MORNING]  (Tap Door/Chalkboard or Next Day)

 Any active state ──(Gear icon / Esc)──► [SETTINGS] (Modal: Audio, A11y, Fullscreen, Save)
 Closing/Evening at 5★ Grand Hall ─────► [MILESTONE] (Celebration overlay over live Hall)
```

### 4.2 Sheet, Card, Tray & Prop Mapping

| Overlay / State | Form Factor | Trigger | Auto-Save / Recovery Behaviour |
|---|---|---|---|
| **Title Banner** | Floating crest + bottom-centre `Play` pill | App launch | Auto-peeks latest save; shows `Continue Day N` as primary CTA when save exists. |
| **Morning Tray** | Bottom sheet (`38%` H phone / centred card tray desk) | Enter `MORNING` | Auto-restocks pantry silently; if coins `== 0` & stock `== 0`, auto-applies Neighbour's Pantry gift card. |
| **Counter Workbench** | Docked bottom (`38%` H) or side (`44%` W) | Enter `SERVICE` | Mid-day reload resumes gracefully from current day start (until step-sim mid-day checkpoint lands). |
| **Event Toast** | Non-blocking top ribbon (`max 1` visible) | Random/scheduled day beat | Auto-dismisses in `2.5s` (or swipe up); never pauses cooking. |
| **Closing Tally** | Centred slip + animated wax stamps | `SERVICE` clock ends | Triggers autosave immediately on entry (`Saving` dot → check icon, no loud text). |
| **Evening Dock + Props** | 4-pill bottom bar + glowing shop props | Tap `Evening` in Closing | **Register** → Catalog, **Blueprint/Floor** → Decorate, **Book** → Album, **Noren Door** → Morning. |
| **Catalog Sheet** | Tabbed bottom sheet / desk modal | Evening Dock or Register | Saves immediately on every recipe/equipment/staff purchase. |
| **Decorate Tray** | Bottom horizontal icon tray + 3-btn ring | Evening Dock or Blueprint | Saves every confirmed placement/move/store (`Undo` 1-step pill optional or instant store). |
| **Cat Album Sheet** | 2×3 / 3×2 Polaroid grid + flip detail | Evening Dock or Book | Read-only collection; tapping a cat plays its purr/meow synth motif. |
| **Settings Modal** | Centred rounded modal | Top-right Gear / `Esc` | Pauses active `SERVICE` clock cleanly; saves audio/a11y toggles immediately. |

---

## 5. Responsive Layouts & Safe-Area Handling

Safe-area constants: `SAT = max(8px, env(safe-area-inset-top))`, `SAB = max(12px, env(safe-area-inset-bottom))`, `SAL = max(8px, env(safe-area-inset-left))`, `SAR = max(8px, env(safe-area-inset-right))`. `WorldScene` sky, night lanterns, and wood/stone trim extend `0..100%` behind all insets.

### 5.1 Phone Portrait (`390×844` Reference & `360×640` Compact Android)

Built on the **Counter View** split with explicit **One-Handed Thumb Reach Zones**:

```text
 390 x 844 Reference (SAT ~52px Dynamic Island, SAB ~34px Home Bar)
+---------------------------------------------------+  y = 0
| [SAFE TOP: night sky / eaves bleed edge-to-edge]  |  0..SAT (52px)
+---------------------------------------------------+  y = 52
| [Coin 120] [Star 2.4]  (Arc D12)  [Flow]    [Gear]|  HUD Strip (48px) ─ LOOK ZONE
+---------------------------------------------------+  y = 100
|                                                   |
|         LIVING SHOP DIORAMA (WorldScene)          |  y = 100..492 (392px / 46% H)
|    Stoves + Staff Cat + Counter + Seated Cats     |  STRETCH / TAP ZONE
|      (Bubble) Orders   [Coin] Tips   (Heart) Greet|  (Tap cats & tips)
|    ~~~~~~~~~~~~~ Noren Door & Queue ~~~~~~~~~~~   |
+===================================================+  y = 492 (58% H)
| COUNTER WORKBENCH (Natural One-Thumb Zone)        |  y = 492..810 (318px / 38% H)
|  Clips: [Cat Shoyu]  [Cat Miso]  [Cat Tonkotsu]   |  y = 500..552 (52px H)
|                                                   |
|  +-------------+   +--------------------------+   |  y = 562..724
|  | [Pot Ladle] |   |  TOP: [Cha] [Egg] [Nori] |   |  All targets >= 48x48
|  |  Hold Heat  |   |  BWL: [Scl] [Crn] [Mnma] |   |  Gaps >= 8px
|  +-------------+   +--------------------------+   |
|  | [Bskt Ndl]  |   |  [ SLIDE / TAP TO SERVE ]|   |  y = 734..794 (60px H)
|  +-------------+   +--------------------------+   |
+---------------------------------------------------+  y = 810..844 (SAB 34px)
| [SAFE BOTTOM: counter wood trim bleeds under bar] |
+---------------------------------------------------+
```

| Variant | HUD Strip | Shop Diorama | Counter Workbench | Safe-Area & Compact Rules |
|---|---|---|---|---|
| **`390×844` (iPhone)** | `y = 52..100` (`48px`) | `y = 100..492` (`392px`, 46%) | `y = 492..810` (`318px`, 38%) | Up to 3 clips (`114×52px`), Ladle/Basket (`112×76px` each), 6 Toppings (`68×54px`), Serve (`226×60px`). |
| **`360×640` (Small Android)** | `y = 8..52` (`44px`) | `y = 52..360` (`308px`, 48%) | `y = 360..628` (`268px`, 42%) | Max 2 visible clips + swipe dot (`158×46px`), Ladle/Basket (`96×64px`), 6 Toppings (`64×48px`, `6px` gap), Serve (`212×52px`). Zero targets `< 44px`! |

### 5.2 Phone Landscape (`844×390`)

Side-by-side split anchors the Counter in the **right thumb zone** (mirrored to left thumb in Left-Handed Mode), clearing left/right notch cutouts (`SAL/SAR ~44–59px`):

```text
 844 x 390 (SAL/SAR ~44px notch clearance, SAB ~21px home bar)
+----+-----------------------------------+---------------------------+----+
| S  | [120] [2.4]  (Arc D12) [Flow] [⚙] | Clips: [Shoyu] [Miso]     | S  |
| A  +-----------------------------------+---------------------------+ A  |
| F  |                                   |  COUNTER WORKBENCH        | F  |
| E  |     LIVING SHOP DIORAMA           |  [Pot Ladle] [Bskt Noodle]| E  |
|    |   (56% width inside safe zone)    |                           |    |
| L  |   Cats, Seats, Door, Bubbles      |  [Cha] [Egg] [Nori]       | R  |
| E  |   Tap cats to greet / grab tips   |  [Scl] [Crn] [Mnma]       | I  |
| F  |                                   |                           | G  |
| T  |                                   |  [     SERVE BOWL     ]   | H  |
|    +-----------------------------------+---------------------------+ T  |
+----+-------------------------- [SAFE BOTTOM] ----------------------+----+
```

- **Left Diorama:** `x = SAL..460` (`~416px` wide, `y = 52..369` below compact `44px` HUD).
- **Right Thumb Counter:** `x = 468..844-SAR` (`~332px` wide, `y = 8..369`). Toppings sit in a `3×2` grid of `96×48px` buttons with `8px` gaps; Ladle & Basket are `156×56px`; Serve is `316×54px`.

### 5.3 Tablet (`820×1180` Portrait / `1180×820` Landscape)

```text
 820 x 1180 Portrait (SAT ~24px, SAB ~20px)
+-----------------------------------------------------------------------+
| [Coin 120] [Star 2.4]     (Arc Day 12)      [Flow]        [Full] [Gear]| 64px HUD
+-----------------------------------------------------------------------+
|                                                                       |
|                 FULL SHOP DIORAMA + LANTERN STREET                    |
|                      (60% Height ~ 708px)                             |
|           Extra exterior charm, sakura trees, street cats             |
|                                                                       |
+===========+===============================================+===========+
|  Wood     |  CENTERED COUNTER WORKBENCH (max-width 640px) |  Wood     |
|  Side     |  Clips: [Cat 1] [Cat 2] [Cat 3]               |  Side     |
|  Trim     |  [Pot Broth] [Bskt Ndl] | [Cha][Egg][Nri][Scl]|  Trim     |
|           |                         | [   SERVE BOWL   ]  |           |
+-----------+-----------------------------------------------+-----------+
```

- **Tablet Portrait (`820×1180`):** Counter workbench caps at `640px` wide (`x = 90..730`, height `360px`) flanked by cozy wooden counter end-caps so two-handed or thumbs-at-edge play stays ergonomic.
- **Tablet Landscape (`1180×820`):** Uses the Desktop layout below (`56px` HUD, `196px` centred Counter Dock).

### 5.4 Desktop (`1366×768`, `1920×1080`, Ultrawide `2560×1080`+)

```text
 1366x768 / 1920x1080 / 3440x1440 (100% viewport filled, 0 navy voids)
+---------------------------------------------------------------------------+
| (Ultrawide Flank) | [120] [2.4]     (Arc D12)     [Flow] [Full] [Gear] | (Flank) |
|  Parallax Dusk    +---------------------------------------------------+  Lantern|
|  Alley & Sakura   |                                                   |  Stalls |
|  (Seamless world  |            SHOP INTERIOR + STREET QUEUE           |  & Sky  |
|   extension,      |        (Always centred in <=16:9 safe core)       |         |
|   no UI pinned    |     Interactive seats, staff cats, tip pops       |         |
|   at outer edges) |                                                   |         |
|                   +---------------------------------------------------+         |
|                   |   FLOATING WOOD COUNTER DOCK (max-width 760-920)  |         |
|                   | [Clips] | [Pot][Bskt] | [Cha][Egg][Nri][Scl]...[Serve]|
+-------------------+---------------------------------------------------+---------+
```

- **1366×768:** `52px` HUD, `548px` (`71%`) unobstructed shop diorama, `168px` (`22%`) centred `760px`-wide Counter Dock.
- **1920×1080:** `60px` HUD, `804px` (`74%`) diorama, `216px` (`20%`) centred `920px`-wide Counter Dock.
- **Ultrawide (21:9+):** Interactive HUD and Counter clamp inside a centred `1440px` core. Left/right flanks extend the lantern alley, steaming yatai stalls, and dusk sky edge-to-edge (zero dead navy void) without pushing HUD buttons to the monitor corners.

---

## 6. Persistent HUD Specification

Zero multi-line window overlays sit over the kitchen. All top HUD pieces are compact `outline`-bordered Icon Pills floating in `max(8px, safe-area)` margins.

| HUD Element | Visual Composition | Phone Port (`390`) | Phone Land (`844`) | Tablet (`820`) | Desktop (`1366+`) | States & Cozy Behaviour |
|---|---|---:|---:|---:|---:|---|
| **Coins Pill** | Gold coin sprite + tabular digits | `84×36` (hit `44` H) | `84×36` | `96×40` | `104×42` | **Gain:** `scale 1.12` pop + `+12` floater. **Insufficient:** gentle 3px horizontal shimmy on target button, no error alert. |
| **Stars Pill** | Gold star sprite + `2.4` | `72×36` | `72×36` | `84×40` | `92×42` | **Tap:** shows 5-pip tier threshold mini-tooltip for 2s. **Star up:** warm sparkle burst. |
| **Day Clock Arc** | 180° curved sunrise→noon→dusk→lantern arc + `D12` + weather icon | `108×40` | `100×36` | `124×44` | `136×46` | **Progress:** sun/moon bead glides along arc while ambient lighting tints sky. **Last 15s:** warm lantern glow + closing bell chime. |
| **Flow Meter** | 5-notch steam/ember pill (`SERVICE` only) | `72×36` | `68×36` | `84×40` | `96×42` | **Idle:** soft cream steam. **Combo 3+:** lantern-yellow flame pulse (`+tip` boost). **Reset:** cools smoothly without harsh flash. |
| **Order Bubble** (in-world) | Cream speech bubble above cat: `[BrothBowl + 1-2 toppings + Soft/Firm pip]` | `48×48` hit | `44×44` hit | `52×52` hit | `56×56` hit | **Waiting:** gentle bob. **Active:** gold rim. **Collision:** staggered Y-offsets (`±10px`) keep Grand Hall bubbles readable. |
| **Patience Ring** (cozy) | 3px arc hugging order bubble border | `52px` dia | `48px` dia | `56px` dia | `60px` dia | **100–50%:** cream/scallion. **50–20%:** warm amber (`brothGold`). **<20%:** drowsy lavender-blue (`slate`→`paperPink`) + `z` yawn — **never red**. |
| **Gear (Pause)** | Square icon pill top-right | `44×44` | `44×44` | `48×48` | `48×48` | Always visible in `TITLE`, `MORNING`, `SERVICE`, `EVENING`; opens unified Settings modal. |
| **Fullscreen (`⛶`)** | Square icon pill beside Gear *(hidden if unsupported)* | Hidden on iPhone; `44×44` Android | Hidden on iPhone; `44×44` Android | `48×48` | `48×48` | Requests fullscreen; swaps icon cleanly on exit. |

---

## 7. UI Component Kit & Motion Spec

All containers render via **integer-scaled 9-slice sprites** (`theme/nineSlice.ts`) using our 24-colour palette (`theme/palette.ts`) rather than raw `Graphics.fillRect` rectangles.

| Component | States | Min Size (Phone / Desk) | 9-Slice Asset & Slice Margins | Default Motion | Reduced-Motion Variant |
|---|---|---|---|---|---|
| **Primary Hero Button** | `default`, `hover`, `pressed`, `disabled` | `140×48` / `168×52` | `ui/btn_hero` (`24×24`, `8px` corners, gold wood bevel) | Hover `+2px` Y (`100ms`); Press squash `scale(1.04, 0.92)` (`70ms`) → bounce `Back.Out` (`180ms`) | 1px outline brighten + `0.85` face tint (`0ms` bounce) |
| **Secondary / Tool Button** | `default`, `hover`, `pressed`, `selected`, `disabled` | `48×48` / `48×48` | `ui/btn_cream` (`24×24`, `8px` corners, 2px ink rim) | Press depress `2px` Y + `0.95` scale (`80ms`) | Fill swap `cream` → `tatami` (`0ms` movement) |
| **Icon Pill** | `idle`, `pop`, `expanded` | `72×36` (hit `44` H) | `ui/pill_hud` (`24×16`, `8px` L/R caps, indigo/cream) | Pop `scale 1.12` (`140ms`, `Back.Out`) | Text update + `120ms` highlight fade |
| **Card** (Morning / Catalog / Album) | `idle`, `selected`, `locked`, `maxed` | `108×144` / `156×200` | `ui/card_parchment` (`32×32`, `10px` corners + `2px` shadow) | Deal stagger `50ms/card`, slide up `18px` (`220ms`, `Cubic.Out`); select lifts `6px` + gold border | Simultaneous `140ms` alpha fade (`0px` slide) |
| **Bottom Sheet** | `closed`, `peeking`, `open` | `100% W × 40–78% H` / `640px` Desk | `ui/sheet_oak` (`32×32`, `10px` top corners, warm wood lip) | Slide up (`260ms`, `Cubic.Out`) + `0.45` night dim; swipe-down rubber-band | Instant dim + `120ms` alpha fade |
| **Tray** (Decorate / Condiments) | `collapsed`, `open`, `dragging` | `100% W × 88px` / `760×96px` | `ui/tray_wood` (`24×24`, `8px` top corners, dark slate-wood) | Pop-up `180ms`, `Cubic.Out`; dragged tile scales `1.15` at `-28px Y` thumb offset | Fade `120ms`; dragged tile stays `1.0` |
| **Toast** | `enter`, `hold`, `exit` | `280×44` / `360×48` | `ui/toast_lantern` (`24×24`, `8px` caps, warm gold) | Slide down `16px` (`200ms`, `Back.Out`), hold `2500ms`, fade `200ms` | Fade in `120ms`, hold `2500ms`, fade out `120ms` |
| **Speech / Thought Bubble** | `waiting`, `sleepy`, `happy` | `48×48`+ | `ui/bubble_cream` (`24×24`, `8px` corners + tail sprite) | Pop `0.6→1.0` (`180ms`, `Back.Out`); gentle `1.5px` float (`2s` sine) | Pop `120ms` fade; static (`0px` bob) |
| **Progress Arc** | `0..100%`, `sweet-band`, `done` | `40–60px` dia | Shader/vector arc + `2px` `outline` border | Smooth sweep; sweet-band triggers `1.08` ring pulse | Smooth sweep; crisp colour/notch flip, no pulse |
| **Stamp** | `hidden`, `stamped` | `72×36` / `88×44` | Pre-drawn pixel seal sprites (`Purr-fect!`, `Goal!`, `Sold Out!`) | Drop `1.6→1.0` + `-8°` twist (`180ms`, `Quad.In`) + `2px` card micro-thud | `140ms` fade in at `1.0×` scale, zero thud |
| **Tabs** | `inactive`, `active` | `92×44` / `116×44` | `ui/tab_bookmark` (`24×24`, `8px` top corners) | Active tab rises `3px` (`120ms`, `Cubic.Out`) + ink underline glides | Instant highlight swap (`100ms` fade) |
| **Modal** | `closed`, `open` | `328×auto` / `480×auto` | `ui/modal_frame` (`32×32`, `10px` corners, oak frame) | Backdrop `160ms` + card scale `0.92→1.0` (`200ms`, `Back.Out`) | Backdrop + card fade `120ms` (`1.0×`) |

---

## 8. Typography

### 8.1 Open-Licensed Font Selection

| Role | Font Family | Licence | Pixel Grid & Script Coverage | Why Chosen / Alternatives Rejected |
|---|---|---|---|---|
| **Primary UI & Display** | **Pixelify Sans** *(Stefie Justprince, Google Fonts)* | **SIL OFL 1.1** | `11px` design grid; weights `400, 500, 600, 700`; true mixed case; **Extended Latin + Cyrillic**. | Soft, readable pixel shapes with genuine lowercase for cat/ramen names (`Shoyu`, `Miso`, `Mochi`). **Rejected:** `Courier New` (system app monospace), `Silkscreen` (OFL, all-caps only), `Press Start 2P` (OFL, wide & tiring on cards). |
| **CJK / Locale Fallback** | **DotGothic16** *(Fontworks Inc., Google Fonts)* | **SIL OFL 1.1** | `16×16` bitmap-derived outline; **Latin, Cyrillic, Japanese Hiragana/Katakana/Kanji (296 languages)**. | Enables authentic Japanese ramen localization without jarring smooth-sans fallback. |
| **Micro-Numeral Backup** | **m5x7** *(Daniel Linssen)* | **CC0 (Public Domain)** | `5×7` bitmap metrics (`16/32/48px` multiples), accented Latin. | Optional fallback only if tiny sprite counters are ever needed; prefer `Pixelify Sans` everywhere for unified hierarchy. |

*Offline PWA Bundle:* Ship local `Pixelify Sans` `.woff2` weights in `apps/game/public/assets/fonts/` (and `DotGothic16` on locale load) — **zero Google Fonts CDN calls** so offline play never breaks.

### 8.2 Sizes per Breakpoint, Numerals & DPR Crispness

| Token | Usage | Phone (`360–390`) CSS px | Tablet (`820`) CSS px | Desktop (`1366+`) CSS px | Crispness & Metric Rule |
|---|---|---:|---:|---:|---|
| `type.hero` | Title crest, Grand Opening | `33 px` | `44 px` | `55 px` | Exact integer multiples (`3×/4×/5×`) of `11px` pixel grid |
| `type.title` | Sheet headers, Closing Day | `22 px` | `22 px` | `28 px` | Bold (`700`), `<= 3` words |
| `type.body` | Card names, tally rows, Settings | `14 px` | `16 px` | `18 px` | SemiBold (`600`) for WCAG AA ink-on-cream contrast; `line-height: 1.3` |
| `type.pill` | HUD currency/stars, button text | `13 px` | `15 px` | `16 px` | **Tabular numerals** (`font-variant-numeric: tabular-nums`) |
| `type.micro` | Item cost tag, day badge `D12` | **`11 px` (floor)** | `13 px` | `14 px` | Exact `1×` `Pixelify Sans` `11px` grid on phones — never smaller |

- **Crisp at any DPR:** Render backing canvas at `vw * dpr × vh * dpr`, pass `resolution: Math.ceil(window.devicePixelRatio)` to Phaser `Text`, snap coordinates (`Math.round(x)`, `Math.round(y)`), and wait on `document.fonts.ready` before building `UiOverlayScene`.
- **Localisation Headroom:** Reserve `+35%` horizontal width in every button/card (`<= 3` words/button); keep title crest art editable or pure text + icon emblem.

---

## 9. Redesign of Every Current Screen (Before → After)

| Screen | Before (`main`) | After (Graduated Design) | Element Count (Before → After) |
|---|---|---|---|
| **Title** | Cream `Menu` dialog over wood plank backdrop; `Continue`, `New game`, `Import`, `Export` (`window.prompt`), `Sound`, `Audio` panel. | Full-bleed live dusk street with walking cats & steaming cart/shop; floating `NYAN NOODLE` crest + single hero **`Play` / `Continue`** pill + top-right **`Gear`** (Save/New Shop/Audio inside Settings). | **Buttons:** `5–12 → 2`  
**Panels:** `1–2 → 0`  
**OS Prompts:** `2 → 0` |
| **Prep** | 3 full-screen panels (`Menu & prices`, `Stock & kitchen`, `Goals`); `On/Off`, `-/+` steppers, `Buy 5/10/Fill`, `[ ]` ASCII boxes. | **~10s Morning Choice Tray** over sunlit morning shop: pantry auto-restocks cleanly (`Stock Full` chip or automatic Neighbour's Pantry gift if broke); pick **1 of 3 illustrated Today's Special cards** (*Extra Chashu*, *Cozy Rain Broth*, *Regulars' Night*) → shop opens automatically. Single 3-pip shop price tier (`$ / $$ / $$$`) sits on Evening Register. | **Buttons:** `10–17 → 4`  
**Panels:** `3 → 1 tray`  
**Text rows:** `20–24 → 6` |
| **Kitchen** | Separate pre-service `ServiceScene`; `Today` 5-line wall; `Open doors!`; `SPACE`/`W`/`1-6` prompts. | **Integrated Counter Workbench** in live `SERVICE`: tap order bubble/clip → hold **Pot Ladle** (`0.6s`) → tap/swipe **Noodle Basket** → tap **2–4 Topping Bowls** → swipe/tap **Serve Bowl**. Staff cats auto-cook idle stations. | **Panels:** `3 → 1 dock`  
**Text rows:** `13–19 → 0 prose`  
**Key Hints:** `5 → 0` |
| **Service HUD** | Opaque 128×66 `Nyan Noodle` panel covering kitchen (`25/120`, `Queue`, `Seated`, `Served`, `Lost`, `Greets`, `Tips`); `Skip day` + `x1` + `+/- zoom`. | Translucent top HUD pills (`Coins`, `Stars`, `Day Clock Arc`, `Flow Meter`, `Gear`) + in-world cat order bubbles with cozy patience rings + tap-to-greet hearts + tap-to-sweep tips. | **HUD Buttons:** `2–3 → 1` (+`Full`)  
**Debug Lines:** `5 → 0`  
**World Covered:** `~10% → <4%` |
| **Report** | 2 spreadsheet panels (`Takings`, `Reputation & feedback`); 17–24 text rows (`-30c`, `+0.37 today`). | **Closing Tally Sheet** over dusk shop: 5 icon-led tally rows (Bowls, Tips, Profit, Stars, Regulars), animated **Wax Stamps** (`Purr-fect!`, `Sold Out!`, `Goal Met!`), 1 unlock pill, and **`Evening`** / **`Next Day`** CTAs. | **Panels:** `2 → 1 slip`  
**Text rows:** `17–24 → 6–8` |
| **Upgrades** | 3 cramped `162/162/136px` panels; `11–15` tiny `12px` buttons (`9.75 CSS px` phone); `q78`, `L0 ★0.5`, staff paging. | **Tabbed Catalog Sheet** (`Recipes`, `Kitchen`, `Staff`, `Expand` banner): large visual cards with icon art, **5-pip meter** (`●●●○○`), 2-word perk (`+Quality`), and single price pill (`60🪙`). | **Panels:** `3 → 1 sheet`  
**Buttons:** `11–15 → 6–8`  
**Min H:** `9.8px → >=48px` |
| **Build** | 16 stacked 14px buttons (`Rotate [R]`, `Sell (50%)`); duplicate `Rotate` button; overflowing HUD text; `+/- zoom`. | **Decorate Mode:** auto-framed full shop grid + bottom **Icon Tray** (`Seating`, `Kitchen`, `Decor` tabs). Drag from tray onto floor (or tap-tap); tap placed item for floating 3-icon ring (`Rotate`, `Move`, `Store 50%`) + single `Done` pill. | **Visible Btns:** `20 → 7–9`  
**Key Hints:** `3 → 0`  
**Dup Rotate:** `Removed` |
| **Regulars** | 5-row dense text table (`breed · trait · loves...`, `♥♥♥♥4`), tiny `0.85×` heads, `Page 1/2`. | **Cat Sticker Album:** 2×3 / 3×2 illustrated **Polaroid Cards** at `2×` sprite scale, favourite dish icon, 5-heart icon row, and mystery silhouettes for unseen regulars. Tap card to flip 2-line bio + gift. | **Text rows:** `23 → 6 cards`  
**Portrait:** `0.85× → 2×` |
| **Settings / Save** | Split across `TitleScene` (`window.prompt()`) and `ESC`-only `PauseOverlay` (`-/+` faders). | **Unified Settings Modal** from Title or Service Gear: visual drag audio sliders, Mute, Accessibility (`Reduced Motion`, `Large Text`, `Haptics`, `Left-Handed`), `Fullscreen`, 3-panel visual Help, inline Copy/Paste Save + `New Shop` modal. | **OS Prompts:** `2 → 0`  
**Touch Reach:** `No → 100%` |

### 9.1 Quick Sketch: Morning Tray, Closing Stamps & Decorate Contextual Ring

```text
[MORNING TRAY (~10s)]             [CLOSING TALLY + STAMPS]        [DECORATE CONTEXT RING]
+-----------------------------+   +--------------------------+        [Rotate]  [Move]
| Today's Special (Auto-Stock)|   | Day 12 Closed   [PURR-   |            \      /
| +-------+ +-------+ +-----+ |   | [Cat] 18 Bowls   FECT!]  |         +------------+
| |Chashu | | Rainy | | VIP | |   | [Coin] +142c   (Stamp) |         | [Selected] |
| | +2c   | | Broth | | Night |   | [Star] 2.4 -> 2.7        |         |   Stool    |
| +-------+ +-------+ +-----+ |   | [Heart] Mochi ♥♥○        |         +------------+
|        [ Open Shop ]        |   | [Evening]    [Next Day]  |            [Store 50%]
+-----------------------------+   +--------------------------+
```

---

## 10. Onboarding & Help Without Text Walls

Retire `meta/coach.ts` modal callouts and `POINTER:` / `KEYS:` text dumps.

1. **Day 1 Guided Flow (Diegetic Ghost Paw):**
   - **Morning 1:** Only 1 glowing card (`Open Your Cart!`) with gentle bounce — zero explanation modal.
   - **Bowl 1–3 in Service:** A translucent **cat-paw ghost** animates the exact verb over the active station and **vanishes permanently once performed**:
     - *Step 1:* Ghost paw holds Pot Ladle (`Hold`) until sweet ring fills.
     - *Step 2:* Ghost paw taps/flicks Noodle Basket when ring enters mark.
     - *Step 3:* Soft pulse highlights the 2 needed topping bowls.
     - *Step 4:* Upward swipe arrow glides over the finished bowl (`Serve`).
   - **First Queue & Tip:** Pulsing `Greet ♥` pill on first waiting cat and sparkle ring on first tip coin; both disappear after 1 tap.
   - **First Evening:** Subtle warm lantern glow on `Catalog` and `Decorate` dock icons until opened once.
2. **Visual Help Strip (`?` inside Settings):** A **3-panel comic card** (`[1. Hold Broth]` → `[2. Lift Noodles]` → `[3. Top & Serve]`), **6 words total** — zero paragraphs, zero platform-wrong shortcuts.

---

## 11. Accessibility

| Capability | Implementation Spec | Concrete Game Behaviour |
|---|---|---|
| **Colour-Blind-Safe Cues** | Dual-encode every game signal with **shape, pattern, and motion** — never hue alone. | • **Patience:** Arc fill length + happy → neutral → sleepy `z` yawn icon.  
• **Broth/Noodles:** Crisp ink/white bracket ticks (`▲▼`) marking sweet band + fill pulse + chime/haptic.  
• **Decorate Grid:** Green solid border + `✓` badge vs red diagonal hatch + `✕` badge.  
• **Toppings:** Distinct silhouettes (nori sheet, egg half, chashu swirl, corn cluster, scallion rings, menma strips) + optional mini icon tag. |
| **Text Scale Option** | Settings pill: **`Text: Normal (1.0×) / Large (1.2×)`** | Scales `type.body`, `type.pill`, `type.micro` by `1.2×` (`11px → 13px`, `14px → 17px`); card layouts flex height so zero text clips. |
| **Reduced Motion** | Auto-reads `prefers-reduced-motion: reduce` + Settings override | Replaces slides/bounces/squash with `120ms` opacity fades; disables camera glide; reduces steam/petal particle rate by 75%. |
| **Haptics** | `navigator.vibrate(...)` wrapper (silent no-op on iOS/desktop) + Settings toggle | `8ms` tick on topping tap & sweet-spot entry; `12ms` on coin/greet; `[10, 30, 15]ms` celebratory pulse on Serve & Stamp. |
| **Screen-Reader Fallback** | Hidden `#sr-overlay` DOM tree synced to `UiOverlayScene` | `<div role="region">` + `aria-live="polite"` announces phase, new orders, unlocks, and coins; transparent `<button>` proxies track active controls at exact CSS coordinates for VoiceOver/NVDA & `Tab`. |
| **Left-Handed Mode** | Settings toggle (`Thumb Side: Right / Left`) | Mirrors **Phone Landscape** (Counter moves left, Diorama right) and swaps **Phone Portrait** Ladle/Serve sides so left-thumb reach matches right-thumb reach. |

---

## 12. Fullscreen, PWA Install & Hub Iframe Behaviour

### 12.1 Platform Behaviour Matrix

| Platform Context | Viewport & Safe-Area Rule | Fullscreen / Install Behaviour |
|---|---|---|
| **iPhone Safari (Browser Tab)** | `viewport-fit=cover` + `position: fixed; inset: 0` synced to `visualViewport` (`60ms` debounce on toolbar collapse) | `Element.requestFullscreen()` is **unsupported by Apple on iPhone** (`document.fullscreenEnabled === false`). **Hide `⛶` button**; show one-time dismissible **"Add to Home Screen for full screen"** tip in Settings. |
| **iPhone PWA (Home Screen)** | `fixed inset: 0` avoids the iOS standalone `100dvh` bottom-gap bug; `env(safe-area-inset-*)` pads HUD below Dynamic Island & above 34px Home Bar | Change `manifest.webmanifest` `"display": "fullscreen"` → **`"standalone"`** with `black-translucent` status bar so world background bleeds edge-to-edge cleanly. |
| **Android Chrome / PWA** | `visualViewport` sync + `touch-action: none` + `overscroll-behavior: none` prevents pull-to-refresh & back-gesture steals | Standard `requestFullscreen()` works; show `⛶` toggle in HUD/Settings; `"standalone"` install runs borderless. |
| **iPadOS & Desktop Browsers** | Full-bleed `visualViewport`; integer DPR zoom (`1..5`); ultrawide clamps UI inside `1440px` centre | `⛶` button active (`requestFullscreen` / `webkitRequestFullscreen`); `F11` / `Esc` behave normally. |
| **Cat Herding Hub Iframe** | Respect container size; never access `window.top` (avoids `SecurityError`); scoped storage under `VITE_BASE` (`/nyan-noodle/`) | Detect `window.self !== window.top`; honor `document.fullscreenEnabled` (only show `⛶` when parent iframe sets `allow="fullscreen"`). |

**Orientation Changes:** Crossing `width > height` invokes `UiOverlayScene.relayout()` cleanly in place — **never restarting the scene or discarding a partially cooked bowl, open Catalog tab, or held Decorate piece**. Keep `"orientation": "any"` in `manifest.webmanifest`.

---

## 13. Automated Playwright UX Acceptance Tests

Add `apps/game/e2e/ux-audit.spec.ts` gating PRs across all 6 viewports (`360×640`, `390×844 @3x`, `844×390 @3x`, `820×1180 @2x`, `1366×768`, `1920×1080`) and 8 game states (`title`, `morning`, `service`, `closing`, `catalog`, `decorate`, `album`, `settings`):

```ts
// Exposure contract on window.__nyanUi for automated Playwright checks
interface UiAuditSnapshot {
  canvasCoverage: number; // canvasArea / (innerWidth * innerHeight), must === 1.0
  targets: { id: string; rect: CssRect; words: number; zone: 'hud' | 'world' | 'counter' | 'sheet' }[];
  texts: { text: string; fontPx: number; box: CssRect; parentBox: CssRect; contrast: number }[];
}
```

| UX Test Gate | Automated Assertion | Fails Build When |
|---|---|---|
| **1. Viewport Coverage** | `canvasRect.width >= innerWidth - 1 && canvasRect.height >= innerHeight - 1` | Any navy void or letterbox margin `> 1px`. |
| **2. Touch-Target & Gap** | On `hasTouch: true`, all `targets`: `w >= 44 && h >= 44` CSS px (`>= 48×48` in `counter`), `minGap >= 8` CSS px | Any undersized button or overlapping/adjacent `< 8px` hit box. |
| **3. Glyph-Size & Overflow** | All `texts`: `fontPx >= 11` CSS px phone (`>= 14` tablet/desk), `box` inside `parentBox` by `>= 4px`, `0` sibling text overlaps | Tiny `< 11px` text, overflow past card border, or colliding strings. |
| **4. Complexity & Word Lint** | `title`/`closing <= 3`; `morning`/`evening <= 5`; `service` HUD `<= 2`, counter `<= 12` (`<= 8` enabled per stage); `decorate <= 10`; `sheet <= 12`; button `words <= 3`; card `words <= 12` | Overcrowded menus or verbose button copy. |
| **5. Zero Keyboard Hints** | On `hasTouch: true`, `/\b(SPACE|ESC|WASD|arrows?|click|key|\[R\]|\+\/- zoom)\b/i` matches `0` visible strings | Any desktop shortcut leaked onto phone/tablet UI. |
| **6. Safe-Area & Thumb Reach** | Inject `safe-area-inset-top: 59px; bottom: 34px`; `0` targets intersect safe rects; `390×844` `counter`/`morning`/`decorate` primary controls sit in `y >= 0.58 * H` | Controls clipped by Dynamic Island/Home Bar or placed in top stretch zone. |

---

## 14. Work Breakdown & Open Owner Questions

### 14.1 Work Breakdown (3 Epics, ≤ 6 Tickets Each, 1 PR / ~1 Day per Ticket)

#### Epic U1 — Full-Bleed Shell, Auto-Camera & UI Kit Foundation (5 Tickets)

| Ticket | Scope | Acceptance Criteria (Command / Named Screenshot) | Deps | Risks |
|---|---|---|---|---|
| **U1.1** | Full-bleed DPR canvas + `visualViewport` & `safe-area` shell (`config.ts`, `main.ts`, `index.html`) | `skrun -- npm run test:e2e` verifies `100%` screen coverage on all 6 viewports; `phone-portrait` & `tablet-portrait` shots have `0px` navy void. | None | iOS Safari address-bar resize jitter; use `60ms` debounce + `fixed inset: 0`. |
| **U1.2** | Auto-framing shop camera (integer DPR zoom + gentle Grand Hall follow; retire `CameraRig` pan/zoom) | All 5 tiers frame full interior & door queue inside Stage Rect at integer DPR zoom; `desktop-1366` & `phone-portrait--grand-hall` shots verified. | U1.1 | Grand Hall (`18` tiles) on `360px` width; use `lerp 0.06` horizontal follow + edge peek arrow. |
| **U1.3** | Bundle `Pixelify Sans` + `DotGothic16` (SIL OFL), tabular numerals, DPR text helper (`theme/hud.ts`) | Local `.woff2` loads offline; glyph lint passes `>= 11px` phone / `>= 14px` desk; crisp edges at `4×` desktop (`desktop-1920`). | U1.1 | First-frame Arial flash; await `document.fonts.ready` prior to scene mount. |
| **U1.4** | 9-slice UI Component Kit & motion tokens (11 components + `reduced-motion` variants) | Component preview shot renders all 11 widgets in default/pressed/disabled states with clean 9-slice corners and `>= 44px` hit boxes. | U1.3 | Art 9-slice sprites still pending; build clean pixel placeholder slices matching `24×24`/`32×32` contract. |
| **U1.5** | `#sr-overlay` ARIA mirror + Playwright UX Lint Suite (`e2e/ux-audit.spec.ts`) | `skrun -- npx playwright test e2e/ux-audit.spec.ts` passes all 6 lint gates across 6 viewports. | U1.1, U1.3 | Animated sheets moving proxies; sync DOM bounding rects at tween completion. |

#### Epic U2 — Persistent World Flow & Core Service Counter UI (6 Tickets)

| Ticket | Scope | Acceptance Criteria (Command / Named Screenshot) | Deps | Risks |
|---|---|---|---|---|
| **U2.1** | Replace 9 scenes with `WorldScene` + `UiOverlayScene` state machine (`TITLE..EVENING`) | All phases run seamlessly over one persistent shop world; legacy full-screen scene jumps retired. | U1.1, U1.4 | Requires Tech/Design step-command sim contract for live service (coordinate interface early). |
| **U2.2** | Live Storefront Title + Unified Settings/Save Modal (retires `TitleScene` menu, `window.prompt()`, `ESC`-only pause) | `phone-portrait--title` shows `<= 2` buttons over live shop; Settings reachable from Title & Service `Gear`; inline Copy/Paste works. | U2.1 | Clipboard write blocked in hub iframe; always keep selectable `<textarea>` fallback visible. |
| **U2.3** | Persistent Top HUD Strip & Cozy World Bubbles (Coins, Stars, Clock Arc, Flow Meter, Bubble Patience Rings, Greet/Tips) | `phone-portrait--service` & `desktop-1920--grand-hall` show unobstructed kitchen, `0` telemetry rows, sleepy lavender patience rings (no red bars). | U1.4, U2.1 | Bubble overlap in Grand Hall; stagger heights `±10px` and sort bubbles by screen Y. |
| **U2.4** | Counter Workbench (`SERVICE` micro-actions: Broth Hold, Noodle Tap/Swipe, Topping Bowls, Serve Swipe) | `phone-portrait--counter` & `phone-landscape--counter` place all targets `>= 48×48px` in thumb zone; full bowl cooked in `< 5s`. | U2.1, U2.3 | Serve swipe triggering browser back gesture; lock `touch-action: none` & vertical-only swipe threshold. |
| **U2.5** | ~10s Morning Choice Card Tray (retires `PrepScene` steppers, stock form & `Goals` table) | `phone-portrait--morning` displays 3 Special cards (`<= 5` interactive elements); tapping 1 card auto-restocks & opens shop. | U2.1 | Players missing manual price setting; surface optional 3-pip shop Vibe price on Evening Register. |
| **U2.6** | Closing Tally Sheet with Wax Stamps + Day-1 Ghost Paw Onboarding (retires `ReportScene` & `coach.ts`) | `phone-portrait--closing` shows icon tally + wax stamps; Day 1 shows animated ghost paw on bowl 1 & retires permanently after 1 use. | U2.1, U2.4 | Orientation flip during Day-1 tutorial; anchor ghost paw to logical counter slot ID, not XY pixels. |

#### Epic U3 — Evening Management Sheets, Accessibility & Platform Polish (5 Tickets)

| Ticket | Scope | Acceptance Criteria (Command / Named Screenshot) | Deps | Risks |
|---|---|---|---|---|
| **U3.1** | Tabbed Card Catalog Sheet (`Recipes`, `Kitchen`, `Staff`, `Expand`) replacing `UpgradeScene` | `phone-portrait--catalog` & `desktop-1920--catalog` render 1 sheet, 3 tabs, pip meters, `>= 48px` cards, `0` clipped labels. | U2.1 | Staff list scrolling inside sheet on 640px phone; add subtle scroll fade + momentum snap. |
| **U3.2** | Drag-and-Drop Decorate Icon Tray + Contextual Ring (`Rotate / Move / Store`) replacing `BuildPanel` | `phone-portrait--decorate` & `desktop-1920--decorate` fit full floor grid; drag offset `-28px Y`; `0` `[R]` text hints; `0` duplicate Rotate buttons. | U1.2, U2.1 | Thumb covering grid tile on `360px` phone; `-28px Y` drag lift + bold tile halo resolves this. |
| **U3.3** | Cat Sticker Album Sheet replacing `RegularsScene` ledger rows | `phone-portrait--album` displays 2×3 Polaroid cards (`2×` sprites) + silhouettes for unseen cats; card tap flips 2-line bio + gift. | U2.1 | Missing `sakura` portrait frame until Art ships; show tinted white cat + sakura bow badge cleanly. |
| **U3.4** | Accessibility Pass (Colour-blind hatches/ticks, `1.2×` Text Scale, Reduced Motion, Haptics, Left-Handed mirror) | Playwright passes `Large Text` overflow checks and captures `phone-landscape--left-handed` mirrored layout. | U1.5, U2.4 | `1.2×` text wrapping in `360×640` cards; cap card strings at 2 lines + gate in `ux-audit.spec.ts`. |
| **U3.5** | PWA Manifest (`standalone`), Conditional Fullscreen Toggle, iOS A2HS tip & Hub Iframe Integration | `manifest.webmanifest` uses `standalone`; `Fullscreen` hidden when `fullscreenEnabled === false`; mid-service rotation preserves bowl state. | U1.1, U2.2 | Hub iframe missing `allow="fullscreen"`; feature-detection hides button gracefully. |

### 14.2 Open Owner Questions (with UX/UI Lead Recommendation)

| # | Question for Owner | UX/UI Recommendation | Impact if Alternative Chosen |
|---|---|---|---|
| **Q1** | **UI Rendering Layer:** Keep `HUD`, `Sheets`, and `Settings` inside Phaser `UiOverlayScene` (+ `#sr-overlay` ARIA mirror), or build `Catalog/Album/Settings` as styled HTML/CSS DOM? | **Unified Phaser `UiOverlayScene` + `#sr-overlay` mirror** (DOM `<textarea>` only for clipboard fallback). Keeps palette, 9-slices, and screenshot tests 100% cohesive. | DOM sheets save Phaser layout boilerplate but risk looking app-like and splitting input focus. |
| **Q2** | **Service Speed & Skip Day:** Approve removing `Skip day` and `x1..x16` from the service HUD once counter cooking is live? | **Remove `Skip day` & `x4/x8/x16` completely**; keep at most a gentle `Pace: Cozy 1× / Brisk 1.5×` toggle inside Settings (and debug speed in `window.__nyan`). | Keeping speed pills on HUD invites players to skip the core tactile loop. |
| **Q3** | **Pricing Control:** Remove pricing controls altogether, or keep one shop-wide setting? | **Keep one 3-pip shop-wide Vibe setting (`Cozy $ / Fair $$ / Artisan $$$`)** on the Evening Register/Catalog, defaulting to `Fair $$`. | Removing pricing altogether is even simpler (`0` impact to morning flow). |
| **Q4** | **Phone Orientation:** Lock phones to portrait, or support both Portrait (Counter View) and Landscape (Side-Split)? | **Support both cleanly.** Portrait Counter View is the primary mobile experience; Landscape side-split ensures rotation never feels broken. | Portrait-only removes 1 breakpoint test surface but frustrates landscape/tablet grip players. |
| **Q5** | **Morning Stock Buying:** Auto-restock pantry each morning (with free Neighbour's Pantry rescue if broke) instead of `Buy 5 / 10 / Fill`? | **Approve auto-restock.** Eliminates manual stock math while keeping Pantry Capacity upgrades meaningful. | Keeping manual stock adds an extra button inside the Morning Tray. |
