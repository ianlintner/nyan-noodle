# Nyan Noodle — Art Direction Proposal (Graduation to 1.0)

**Role:** Art Director (Visual Identity, Pixel Craft, Character & Environment Bibles, Lighting/VFX, Art Pipeline)  
**Date:** 2026-12-11 | **Baseline:** `main` (`aebeb3c`, Phaser 4.2.1 + TypeScript + Vite)  
**Shared Context:** the lead's brief (kept outside the repo) | **Audit Captures:** `audit-2026-12-11/`  
**Deliverable:** Game style-book art chapter + vertical-slice/1.0 asset manifest + kanban work breakdown

---

## 1. Art Audit (`main` Codebase & 2026-12-11 Screenshots)

Audited `apps/game/public/assets/nyan-atlas.png` (`512x168`, `193` frames), `docs/art/contact-sheet.png`, `scripts/art/*.mjs`, `apps/game/src/theme/palette.ts`, `shop/WorldView.ts`, `shop/CatActor.ts`, `shop/layout.ts`, `shop/steam.ts`, `service/stageView.ts`, and screenshots across all six viewports.

### 1.1 What Is Charming and Must Stay

- **Core dusk palette (`theme/palette.ts`):** Warm timber (`woodLight` `#c98f5a`, `woodMid` `#9a6340`, `woodDark` `#6b3f2e`), `cream` (`#fff3d6`), and amber lanterns (`lanternYellow` `#ffd86b`, `brothGold` `#f2b84b`) set against `nightBlue` (`#232a4d`) and `norenIndigo` (`#3b4a8c`) nail the cozy late-night yatai mood.
- **Chibi silhouettes & props (`scripts/art/cats.mjs`, `furniture.mjs`):** Square-eared cats with pale paws and bobbing tails read immediately as cozy mascots; `noren`, `lantern`, `koi_tank`, `maneki_neko`, `wall_menu`, and hearth embers establish authentic Japanese ramen-shop identity.
- **Readable bowl silhouettes (`scripts/art/food.mjs`):** Even at `16x16`, `bowl_shoyu`, `bowl_miso`, `bowl_tonkotsu`, and `bowl_spicy` read cleanly as distinct broths; rising stove steam (`shop/steam.ts`) gives the kitchen a welcome heartbeat.

### 1.2 What Reads as Prototype (Specific Code & Screenshot Defects)

| Area | Observed Prototype Defect | Exact Source / Screenshot Evidence |
|---|---|---|
| **Flat backdrop bands** | Sky behind the shop is 4 unshaded solid alpha rectangles (`norenIndigo` 0.85/0.5, `woodDark` 0.45, `brothGold` 0.18) with a razor-straight split into uniform `floor_stone` (`alpha 0.55`). Meta scenes use 32px vertical stripes + two solid `fillCircle` spots. | `WorldView.ts:72-102,135-140`; `meta/ui.ts:25-62`; `desktop-1920--09-shop-cart-service.png`; `desktop-1920--01-title.png` |
| **Zero shadows or lighting** | No ground contact shadows under cats, stools, tables, or bowls. Interior lighting is one flat `lanternYellow` `fillRect` (`alpha 0.12`). Paper lanterns and stove fireboxes cast zero radial glow on surrounding wood or stone. | `WorldView.ts:153-163`; `CatActor.ts:81`; `desktop-1920--14-shop-grand-hall.png` |
| **Tile repetition** | All 7 tiles (`16x16`, 1 variant each) repeat edge-to-edge without corner trim, baseboards, wear, or plank variation. In Grand Hall (`16x10` interior = 160 floor tiles), `floor_wood` creates harsh horizontal striping. | `scripts/art/tiles.mjs:10-114`; `shop/layout.ts:101-125`; `desktop-1920--14-shop-grand-hall.png` |
| **16x24 cats without expressions** | Only 4 coats (`tabby`, `grey`, `black`, `white`), 2 idle frames (`1px` bob), 4 walk frames (`1px` leg lift). Zero sit/eat/slurp/cook/happy/sleepy/pet frames; eyes are `1x2` `ink` ticks; `black` coat merges `#2d2a33` with `#2b1d2e` `ink` so faces vanish. `sakura` fakes `white + bow` or `tabby`. | `scripts/art/cats.mjs:6-88`; `shop/director.ts:32-34`; `meta/rowArt.ts:19-22`; `phone-portrait--09-shop-cart-service.png`; `contact-sheet.png` |
| **Floating lanterns & props** | Exterior `noren` and pairs of `lantern` sprites float over empty sky and brick (`[-3, -1, worldW+1, worldW+3]` tiles) with zero eaves, poles, or brackets. Title screen cats (`2x`) hover mid-air flanking the `Menu` box while the `2x` bowl at `(240, 170)` is hidden behind it. | `WorldView.ts:141-145`; `TitleScene.ts:67-80`; `desktop-1920--09-shop-cart-service.png`; `desktop-1920--01-title.png` |
| **Doorway & HUD overlap** | Single-tile bottleneck (`doorX, bottomWall`) collides `q1`/`q2` waiting cats with walking cats; `24px`-tall cats overhang `16px` cells by `10px`, causing vertical head/noren pile-ups. Top-left `128x66` HUD hides Grand Hall stoves/staff; seated name/trait labels crowd counter bowls and hats. | `shop/layout.ts:127-136,183-194`; `shop/hudView.ts:49`; `shop/director.ts:238-240`; `desktop-1920--14-shop-grand-hall.png`; `phone-portrait--09-shop-cart-service.png` |
| **Mixed pixel scales ('mixels')** | `Courier New` text (`8/16/24px`) mixes with `1.5x` exterior props, `2x` title/kitchen vessels (`big_pot` looks like a grey canister beside `8x8` flat grey topping squares), `0.85x` regulars crops, `0.75x`/`0.7x` ticket crops, and `0.8125x` portrait downscale (`74%` navy void). | `theme/hud.ts:28-55`; `service/hud.ts:46-53`; `service/stageView.ts:80-82,144-153`; `meta/RegularsScene.ts:85-89`; `config.ts:35-49`; `metrics.json`; `desktop-1920--05-kitchen-broth.png`; `desktop-1920--07-kitchen-toppings.png` |
| **Atlas waste & seam risk** | `nyan-atlas.png` (`512x168`) shelf-packs tallest-first across 7 rows: rows 4-6 spend 48 full `16x24` frames on `2-6px` accessory diffs, row 6 traps `16px` tiles/food in a `24px` row, row 7 stops at `x=255/512` (`50.2%` empty), and `PAD=1` lacks tile edge extrusion. | `scripts/art/index.mjs:11,29-46`; `nyan-atlas.png`; `nyan-atlas.json` |

### 1.3 Contact-Sheet & Kitchen Inspection Findings

- **Ambiguous kitchen & counter sprites (`contact-sheet.png`, `desktop-1920--05` / `--07`):** `furniture/big_pot` scaled `2x` inside `ServiceScene` reads as a tall metallic canister or chimney floating in a cream panel without a burner or flame underneath. The 3 topping slots (`stageView.ts:70-83`) render as bare `8x8` `slate`/`noriGreen` squares with no icons or borders.
- **Minimal accessory & FX coverage (`contact-sheet.png` Rows 7-8, 13):** Accessories (`bow`, `scarf`) are 2-6px pixel slivers with minimal bobbing variation; FX contains only **1** static white cloud sprite (`fx/steam`), which `shop/steam.ts:28-49` stretches and fades with per-stove timer loops.
- **Broken portrait scaling (`metrics.json`, `phone-portrait--03-prep.png`):** On `390x844 @3x`, `fit.zoom = 0.8125` shrinks the `480x270` frame to `390x219.375` CSS px (`26%` of viewport height), crushing `16x24` cats to `13x19.5` CSS px and 8px font glyphs to ~4-6px, while `Seats: 2 max` lacks an icon alongside icon-led rows.

---

## 2. Visual Identity Statement & Mood

> **Identity Statement:** *Nyan Noodle is a warm, lantern-lit cedar yatai tucked into a quiet twilight yokocho alley — crisp hi-bit pixel craft where glowing amber paper lanterns, curling tonkotsu steam, and expressive round-cheeked cats invite you to cook unhurriedly and watch the neighborhood gather.*

### Six Visual Pillars

1. **Warm Pool in Indigo Dusk:** Deep blue-violet twilight (`#171b36`–`#3b4a8c`) surrounds the alley; amber lantern light (`#ffd86b`, `#e8833a`) radiates outward from the player's shop so warmth signals life, safety, and progression.
2. **Hi-Bit Clarity at Arm's Length:** Double the MVP's pixel density (`32px` tiles, `32x48` cats) with disciplined 1px ink outlines and 3–5 value ramps so faces, toppings, and furniture read crisply on both a `390px` phone and a `27in` monitor.
3. **Tactile Wood, Ceramic & Broth Gloss:** Every material feels distinct — horizontal cedar grain, damp alley pavers, glazed porcelain rims, glistening chashu fat, and woven indigo noren fabric.
4. **Every Cat Has a Face & Mood:** Cats are individuals, never silent pawns. Expressive eyes, ear tilts, tail curls, breed markings, and accessories stay unmistakable in world view and in `2x` album portraits.
5. **Grounded Architectural Diorama:** Zero floating props and zero endless grid monotony. Lanterns hang from eaves brackets, walls sit on stone plinths, and layered yokocho roofs extend edge-to-edge on every screen.
6. **Calm Rhythm, Tactile Pop:** Ambient loops (steam, noren sway, lantern breath, rain) stay slow and soothing (`4-8 FPS`), reserving snappy squash-and-stretch (`70-180ms`) exclusively for direct player cooking, greeting, and tip grabs.

---

## 3. Resolution, Density & No-Mixels Decision

### 3.1 Density Options Evaluated

| Option | Grid / Cat Size | Assessment | Verdict |
|---|---|---|---|
| **A. Stay 16px Pixel Art** | `16x16` tile / `16x24` cat | Head is `10x7px` (`1x2px` eyes); impossible to express breeds, blinking, eating, or appetizing bowl toppings without muddiness. Still reads as rough prototype on desktop. | **Reject** |
| **B. 32px 'Hi-Bit' Pixel Art** | `32x32` tile / `32x48` cat | **4x pixel budget per tile.** Head grows to `~20x16px` (`2x3px` eyes with catchlights, blush, ear tufts, breed masks); bowls (`24x20` world / `64x64` counter) show real noodles and chashu; fits `<= 1024px` mobile atlases; honors owner's pixel-palette love. | **RECOMMEND** |
| **C. Leave Pixel Art (HD Vector / Painted 2D)** | `128x128+` painted | Discards the beloved 24-colour pixel charm, bloats mobile texture RAM `6x-10x`, and creates massive style-drift risk across AI-generated frames and 1-day coding-agent PRs. | **Reject** |

### 3.2 Viewport Fit & On-Screen Size Table (Full-Bleed Integer Device-Pixel Zoom)

Aligned with `BRIEF.md` (`D1`, `D3`) and UX/UI's Counter View split (`docs/stylebook/chapters/02-ux-ui.md` §5): retire fixed `480x270`. Backing canvas runs at physical device pixels (`width = round(vw * dpr)`, `height = round(vh * dpr)`). Camera computes `Z_world`, the largest **integer multiplier in device pixels** fitting the shop inside the Stage Rect.

- **Cart world (`7x8` tiles):** `224 x 256` world px (`gridWidth 5 + 2 walls`, `gridHeight 4 + 2 walls + 2 street`).
- **Grand Hall world (`18x14` tiles):** `576 x 448` world px (`gridWidth 16 + 2 walls`, `gridHeight 10 + 2 walls + 2 street`).

| Viewport (CSS / DPR / Dev px) | Stage Rect (CSS / Dev px) | Tier | `Z_world` (Dev px / CSSx) | `1` Tile (`32x32`) On-Screen | `1` Cat (`32x48`) On-Screen | Room Size On-Screen | Framing Note |
|---|---|---|---:|---|---|---|---|
| **Phone Portrait** `390x844` `@3x` (`1170x2532`) | `390x392` CSS (`1170x1176` dev) | **Cart** | **`4`** (`1.33x`) | `128x128` dev (`42.7x42.7` CSS) | `128x192` dev (`42.7x64.0` CSS) | `896x1024` dev (`299x341` CSS) | **3.3x larger** than MVP (`13x19.5` CSS); zero letterbox void. |
| **Phone Portrait** `390x844` `@3x` (`1170x2532`) | `390x392` CSS (`1170x1176` dev) | **Grand Hall** | **`2`** (`0.67x`) *(or `3` follow)* | `64x64` dev (`21.3x21.3` CSS) | `64x96` dev (`21.3x32.0` CSS) | `1152x896` dev (`384x299` CSS) | Fits whole hall; optional `Z=3` clamp uses smooth `lerp 0.06` camera follow. |
| **Compact Phone** `360x640` `@3x` (`1080x1920`) | `360x308` CSS (`1080x924` dev) | **Cart** | **`3`** (`1.00x`) | `96x96` dev (`32.0x32.0` CSS) | `96x144` dev (`32.0x48.0` CSS) | `672x768` dev (`224x256` CSS) | Leaves generous alley eaves margin around the cart. |
| **Phone Landscape** `844x390` `@3x` (`2532x1170`) | `416x317` CSS (`1248x951` dev) | **Cart** | **`3`** (`1.00x`) | `96x96` dev (`32.0x32.0` CSS) | `96x144` dev (`32.0x48.0` CSS) | `672x768` dev (`224x256` CSS) | Left 56% stage beside right-thumb Counter Workbench. |
| **Phone Landscape** `844x390` `@3x` (`2532x1170`) | `416x317` CSS (`1248x951` dev) | **Grand Hall** | **`2`** (`0.67x`) | `64x64` dev (`21.3x21.3` CSS) | `64x96` dev (`21.3x32.0` CSS) | `1152x896` dev (`384x299` CSS) | Crisp pixel edges; alley flanks extend into safe insets. |
| **Laptop** `1366x768` `@1x` (`1366x768`) | `1366x548` CSS (`1366x548` dev) | **Cart** | **`2`** (`2.00x`) | `64x64` dev (`64.0x64.0` CSS) | `64x96` dev (`64.0x96.0` CSS) | `448x512` dev (`448x512` CSS) | Parallax yokocho fills full `1366px` width edge-to-edge. |
| **Laptop** `1366x768` `@1x` (`1366x768`) | `1366x548` CSS (`1366x548` dev) | **Grand Hall** | **`1`** (`1.00x`) | `32x32` dev (`32.0x32.0` CSS) | `32x48` dev (`32.0x48.0` CSS) | `576x448` dev (`576x448` CSS) | Native hi-bit `1:1`; `@2x` Retina laptops fit `Z=2` dev (`1:1` CSS). |
| **Desktop** `1920x1080` `@1x` (`1920x1080`) | `1920x804` CSS (`1920x804` dev) | **Cart** | **`3`** (`3.00x`) | `96x96` dev (`96.0x96.0` CSS) | `96x144` dev (`96.0x144.0` CSS) | `672x768` dev (`672x768` CSS) | Bold hero storefront framed by lit alley stalls left/right. |
| **Desktop** `1920x1080` `@1x` (`1920x1080`) | `1920x860+` CSS *(dock over street)* | **Grand Hall** | **`2`** (`2.00x`) | `64x64` dev (`64.0x64.0` CSS) | `64x96` dev (`64.0x96.0` CSS) | `1152x896` dev (`1152x896` CSS) | **Art Rule:** Let Counter Dock overlap lower street row on `1080p` so Grand Hall hits `Z=2` (`64px` tiles) instead of `Z=1`. |
| **Desktop QHD** `2560x1440` `@1x` (`2560x1440`) | `2560x1140` CSS (`2560x1140` dev) | **Grand Hall** | **`2`** (`2.00x`) | `64x64` dev (`64.0x64.0` CSS) | `64x96` dev (`64.0x96.0` CSS) | `1152x896` dev (`1152x896` CSS) | Cart hits `Z=4` (`128px` tiles); `1440p` keeps `44%` alley flank room. |

### 3.3 Strict No-Mixels Policy (World vs UI)

1. **World Plane (`WorldScene`) — 1:1 Texel Lock:** Every tile, cat, furniture piece, bowl, coin pop, bubble portrait (`24x24`), shadow decal, and steam sprite is authored for `32px = 1 tile` and rendered at `scale = 1.0`. **Bans:** `setScale(0.7/0.75/0.85/1.5/2.0)`, sub-pixel positions (always `Math.round(x), Math.round(y)` in world space), and raw antialiased `Graphics` strokes.
2. **UI Plane (`UiOverlayScene`) — Independent Integer UI Grid:** UI (`HUD`, `Counter Workbench`, `Sheets`, `Album`) runs on its own integer device-pixel multiplier `Z_ui` (`Z_ui = 2` dev px on phones/1366/1920, `3` on 1440p/@3x hero icons), so UI buttons never shrink to unreadability when Grand Hall zooms out to `Z_world = 2`.
3. **Typography Integer-Grid Rule (Pushback / Refinement to `02-ux-ui.md`):** UX/UI specifies `Pixelify Sans` (`11px` design grid) at `13/14/15/16/18px` CSS sizes. On `@1x` desktop, rendering an `11px` pixel font at `14px` or `16px` (`1.27x` / `1.45x`) creates uneven 1px/2px glyph stems (text mixels). **Rule:** Either lock `Pixelify Sans` strictly to integer device-pixel multiples of `11px` (`11 / 22 / 33 / 44` dev px; e.g., `11 / 14.67 / 22` CSS px at `@3x`, `22 / 33 / 44` CSS px at `@1x`) OR pair **baked integer `BitmapFont` atlases** (`m5x7` or pre-rasterized `11px` sheets) with `DotGothic16` (`16px` grid, `16 / 32 / 48` dev px) for CJK/locale.

---

## 4. Colour Palette, Ramps & Grading

Keep all **24 original tokens** (`apps/game/src/theme/palette.ts`) unchanged and extend by **24 hue-shifted ramp colours = 48 total tokens**. Preserve `palette.test.ts` invariants: **48 unique `#rrggbb` values, zero `#000000`, zero `#ffffff`.**

### 4.1 Complete 48-Colour Palette & Tonal Ramps

| Ramp Group | Order (Dark -> Light) | Token | Hex | Status | Primary Usage |
|---|---|---|---|---|---|
| **1. Ink & Dusk Sky** | 1 | `nightDeep` | `#171b36` | `[new]` | Upper zenith sky, deepest interior eaves occlusion, puddle shadow |
| *(cool navy/plum)* | 2 | `nightBlue` | `#232a4d` | `[kept]` | Dusk sky base, deep window glass, night HUD backing |
| | 3 | `ink` | `#2b1d2e` | `[kept]` | Primary exterior sprite outline, body text on cream, cast shadows |
| | 4 | `outline` | `#3d2b3f` | `[kept]` | Secondary/soft outline (white fur, wood trim, panel frame) |
| | 5 | `norenIndigo` | `#3b4a8c` | `[kept]` | Noren cloth base, panel title bars, twilight mid-sky |
| | 6 | `duskPeriwinkle` | `#5c6db5` | `[new]` | Noren lit fold, distant rooftop rim, blue ceramic glaze |
| **2. Slate & Stone** | 1 | `shadowSlate` | `#3e4456` | `[new]` | Stone mortar, cast-iron pot shadow, high-contrast muted cream text |
| *(cool neutrals)* | 2 | `slate` | `#5b6475` | `[kept]` | Stove iron body, street curb shade, secondary subtle UI labels |
| | 3 | `stone` | `#8b93a1` | `[kept]` | Cobblestone midtone, steel pot midtone, disabled button border |
| | 4 | `catGrey` | `#9aa3b2` | `[kept]` | Grey cat coat base, cool stone highlight, steam shadow |
| | 5 | `pebbleLight` | `#c3cad4` | `[new]` | Wet cobblestone bevel highlight, pot rim specular, bowl glaze edge |
| | 6 | `steamWhite` | `#f4f7f8` | `[kept]` | Steam wisps, eye catchlights, porcelain inner glaze, rain glint |
| **3. Timber & Cream** | 1 | `woodUmber` | `#4a2821` | `[new]` | Deep wood plank seam, dark walnut base, roasted coffee/wood shadow |
| *(warm wood/paper)* | 2 | `woodDark` | `#6b3f2e` | `[kept]` | Dark timber trim, gold-tier text on cream (`PANEL_TEXT.gold`), stool legs |
| | 3 | `woodMid` | `#9a6340` | `[kept]` | Primary counter/wall cedar, tabby stripes, menu frame |
| | 4 | `woodLight` | `#c98f5a` | `[kept]` | Lit plank bevel, floor wood base, lacquer counter top |
| | 5 | `tatami` | `#d9c98a` | `[kept]` | Tatami weave base, tonkotsu rich sheen, disabled cream wash |
| | 6 | `parchment` | `#f2dfad` | `[new]` | Card inner bevel, folded noodle nest base, warm paper midtone |
| | 7 | `cream` | `#fff3d6` | `[kept]` | Panel fill, white counter top, bowl porcelain rim, HUD text on indigo |
| **4. Lantern & Flame** | 1 | `crimsonDeep` | `#8f242c` | `[new]` | Deep lacquer red, noren stamp seal, WCAG-safe alert text on cream |
| *(warm amber/red)* | 2 | `chiliRed` | `#d6453d` | `[kept]` | Lantern ribs, spicy broth, heart/wax seal fill, scarf, chashu rim |
| | 3 | `misoOrange` | `#e8833a` | `[kept]` | Miso broth, lantern mid-shade, pressed button face, koi body |
| | 4 | `tabbyOrange` | `#e39a4f` | `[kept]` | Ginger/tabby coat base, warm brick reflection |
| | 5 | `brothGold` | `#f2b84b` | `[kept]` | Default button face, coins, shoyu/gold sheen, egg yolk midtone |
| | 6 | `lanternYellow` | `#ffd86b` | `[kept]` | Lantern core, star/button highlight, title glow, noodle highlight |
| | 7 | `glowPale` | `#fff0a8` | `[new]` | Additive lantern hotspot center, broth specular gleam, coin sparkle |
| **5. Botanical & Nori** | 1 | `mossDeep` | `#244c3c` | `[new]` | Foliage shadow, pine eaves, deep bonsai leaves |
| *(greens)* | 2 | `noriGreen` | `#3f7a52` | `[kept]` | Nori sheets, plant foliage base, positive check/sweet-band fill |
| | 3 | `bambooMid` | `#64a15d` | `[new]` | Bamboo awning trim, leaf midtone, tea tin |
| | 4 | `scallion` | `#8fc66b` | `[kept]` | Sliced scallions, sunlit leaf edge, cozy flow bar base |
| | 5 | `sproutLight` | `#bfe394` | `[new]` | Fresh sprout highlight, sweet-band sparkle, spring lantern glow |
| **6. Sakura & Blush** | 1 | `plumRose` | `#9e4b6b` | `[new]` | Dusk cloud purple-rose, plum wood accent, berry stamp shadow |
| *(pinks/blush)* | 2 | `rosewood` | `#c46885` | `[new]` | Chashu meat mid-shade, booth cushion fold, dusk warm cloud |
| | 3 | `sakura` | `#ec8fa7` | `[kept]` | Sakura coat petals, naruto swirl, nose, rosy cheek blush |
| | 4 | `paperPink` | `#f4b6c2` | `[kept]` | Plaster wall base, inner cat ears, chashu fat marble, sakura petals |
| | 5 | `blossomPale` | `#fbe0e5` | `[new]` | Petal highlight, strawberry cream/mochi glint, plaster crown lit |
| **7. Coats, Ceramic & Dusk** | 1 | `shoyuDark` | `#522d24` | `[new]` | Deep shoyu tare broth, menma shadow, dark ceramic bowl base |
| *(specialty hues)* | 2 | `siameseSeal` | `#4f362f` | `[new]` | Siamese/Ragdoll ear/mask/paw points, roasted chestnut wood |
| | 3 | `charcoalFur` | `#45414f` | `[new]` | Black/Tuxedo coat highlight & limb separation *(never merges with `ink`)* |
| | 4 | `catBlack` | `#2d2a33` | `[kept]` | Black/Tuxedo coat base fill |
| | 5 | `caramelFur` | `#b86e37` | `[new]` | Calico/Ginger shadow fur, warm toast edge |
| | 6 | `chashuCrust` | `#a84b3a` | `[new]` | Braised pork belly sear, copper kettle lid, terracotta pot |
| | 7 | `warmIvory` | `#dfd8cb` | `[new]` | Warm shade for white/ragdoll/calico fur *(avoids cool grey muddiness)* |
| | 8 | `catWhite` | `#f2efe9` | `[kept]` | White/Calico/Tuxedo coat base fill |
| | 9 | `tealTile` | `#387c8a` | `[new]` | Koi pond deep water, glazed ceramic bowl outer, neon shop crest |
| | 10 | `seafoamGlaze` | `#6bb6b8` | `[new]` | Koi pond ripple highlight, ceramic rim reflection, glass bottle |
| | 11 | `lavenderSleep` | `#7d84b8` | `[new]` | Sleepy patience ring (`<20%`), rain puddle highlight, dusk mist |
| | 12 | `amberSky` | `#e8a26b` | `[new]` | Sunset horizon band (`16:00-17:30`), paper-screen warm back-glow |

### 4.2 Material Shading Triplets & Value Discipline

| Material | Deep Shadow / Crease | Midtone Base | Lit Bevel / Specular | Surface Rule |
|---|---|---|---|---|
| **Cedar Wood** | `woodUmber` -> `woodDark` | `woodMid` | `woodLight` -> `tatami` | Horizontal grain broken by 1-2px staggered plank joints; top edge lit `1px`. |
| **Porcelain Bowl** | `nightBlue` / `shadowSlate` | `warmIvory` / `tealTile` | `cream` -> `steamWhite` | `1px` specular crescent at upper-left rim; curved bottom foot in `outline`. |
| **Alley Stone** | `nightBlue` / `shadowSlate` | `slate` / `stone` | `catGrey` -> `pebbleLight` | Rounded corners (`1px` chamfer); subtle `tealTile`/`lavenderSleep` puddle sheen in rain. |
| **Noren Fabric** | `nightBlue` | `norenIndigo` | `duskPeriwinkle` + `cream` crest | Vertical soft-fold shading; `2px` drop shadow beneath wooden rod. |
| **Broths & Fat** | `shoyuDark` / `crimsonDeep` | `misoOrange` / `tatami` | `brothGold` / `glowPale` | `2-3px` bright specular oil droplets (`glowPale`/`steamWhite`) sitting on surface. |

### 4.3 Time-of-Day & Weather Grading Tables

| Day Phase (Day Clock Arc) | Ambient Multiply Tint | Alpha | Sky Bands (Top -> Horizon) | Lantern Additive Alpha | Shadow Opacity |
|---|---|---:|---|---|---:|
| **Morning Prep** (`06:30-10:30`) | `0xfcf2e3` | `0.06` | `duskPeriwinkle` -> `blossomPale` -> `cream` | `0.08` *(off/dim)* | `0.22` |
| **Midday Service** (`11:00-15:30`) | `0xfff8eb` | `0.00` | `seafoamGlaze` -> `pebbleLight` -> `parchment` | `0.06` | `0.26` |
| **Golden Dusk** (`16:00-18:30`, Hero) | `0xf2c8a2` | `0.16` | `nightBlue` -> `plumRose` -> `amberSky` | `0.26` *(warm bloom)* | `0.28` |
| **Evening Rush** (`18:30-21:00`) | `0x6b70a3` | `0.36` | `nightDeep` -> `nightBlue` -> `norenIndigo` | `0.34` *(full bloom)* | `0.24` |
| **Closing Night** (`21:00+`) | `0x454a78` | `0.48` | `nightDeep` -> `nightDeep` -> `nightBlue` | `0.38` *(cozy pools)* | `0.20` |

| Weather / Season Modifiers | Ambient Shift | Sky / Fog Overlay | Extra World VFX |
|---|---|---|---|
| **Clear** | Baseline | None | Crisp star twinkles at dusk/night |
| **Light Rain** | `-12%` brightness, cool shift `0x5b6fa6` | `slate` mist band (`alpha 0.14`) | Diagonal `45°` rain streaks (`alpha 0.45`), street puddle ripples, wet stone `pebbleLight` sheen |
| **Sakura / Spring Breeze** | `+6%` warm rose `0xf5d6e0` | `blossomPale` haze (`alpha 0.10`) | Slow tumbling `paperPink`/`sakura` petals (`<= 20` active) |
| **Summer / Lantern Festival** | `+10%` gold `0xffdf9e` | Warm lantern wash (`alpha 0.12`) | Extra eaves paper lanterns, rising festival fireflies (`<= 12` `ADD` dots) |
| **Autumn Tsukimi / Winter Frost** | Autumn `+5%` `0xf5d2aa` / Winter `-8%` `0xc4d4f0` | `amberSky` or `pebbleLight` haze (`0.10`) | Autumn maple leaves (`misoOrange`/`chiliRed`); Winter snow flurries (`steamWhite`, `<= 24`) |

### 4.4 Contrast Rules for Text on Panels (`palette.test.ts` Extended)

| Text Token | Surface Token | Contrast Ratio | WCAG Gate & Allowed Usage |
|---|---|---:|---|
| `ink` (`#2b1d2e`) | `cream` (`#fff3d6`) | **14.45 : 1** | Pass AA/AAA — primary body copy, prices, button labels |
| `shadowSlate` (`#3e4456`) | `cream` (`#fff3d6`) | **8.79 : 1** | Pass AA — muted secondary labels, stock counts, subtitles |
| `woodDark` (`#6b3f2e`) | `cream` (`#fff3d6`) | **8.02 : 1** | Pass AA — gold-tier emphasis (`PANEL_TEXT.gold`) |
| `crimsonDeep` (`#8f242c`) | `cream` (`#fff3d6`) | **7.75 : 1** | Pass AA — locked requirements & gentle warnings (**replaces `chiliRed` `3.99:1` fail in `PrepScene.ts:189`**) |
| `slate` (`#5b6475`) | `cream` (`#fff3d6`) | **5.40 : 1** | Pass AA — `>= 14px` UI only (never `< 11px`) |
| `cream` (`#fff3d6`) | `nightBlue` (`#232a4d`) | **12.61 : 1** | Pass AA — HUD pills, panel headers, night prompts |
| `lanternYellow` (`#ffd86b`) | `nightBlue` (`#232a4d`) | **10.12 : 1** | Pass AA — title highlights, HUD headers, gold pill values |
| `ink` (`#2b1d2e`) | `brothGold` (`8.90:1`) / `misoOrange` (`5.87:1`) / dimmed | **>= 4.5 : 1** | Verified across all `createButton` states (`palette.test.ts:34-46`); `charcoalFur` on `catBlack` (`1.42:1`) enforces dark-coat silhouette legibility |

---

## 5. Character Art Bible for Cats

### 5.1 Grid, Proportions & Construction

- **Sprite Cell:** `32x48` native world px; bottom-center pivot `(16, 44)` (`FEET_OFFSET = 4`, `SIT_DROP = 6` when tucked behind stools/counters).
- **Head-to-Body Ratio:** **1 : 1.15** chibi proportion. Standard standing cat occupies `20x38` active pixels inside the `32x48` box (`18px`-tall rounded head + `20px` torso/paws), leaving `6px` above the ears for hats, ribbons, and chef toques without clipping.
- **Silhouette & Outline Rules:**
  - **External perimeter:** Solid `1px` `ink` (`#2b1d2e`); use `outline` (`#3d2b3f`) along top-lit ears/head on pale coats (`white`, `ragdoll`, `sakura`).
  - **Dark-coat separation (`black`, `tuxedo`):** Base fill `catBlack` (`#2d2a33`), mid/rim `charcoalFur` (`#45414f`), internal ear/chin separation in `charcoalFur` so face and limbs never collapse into a black blob.
  - **Shading:** Fixed `45°` upper-left key light: `highlight` crescent on crown/shoulder, `base` across face/torso, `1-2px` `shade` under chin, belly, and far limbs (`far` legs 1 ramp darker than near legs for walking clarity). Internal facial lines use selective darkened fill, never heavy black boxes.

### 5.2 Complete Pose & Animation List

All directional sprites cover `down`, `up`, `left`; `right` mirrors `left` via `flipX` (except asymmetric `cook` / `carry` props, which swap hand-prop anchors at runtime).

| Animation | Dirs | Frames | FPS | Loop | Visual Motion Spec |
|---|---|---:|---:|---|---|
| `idle` | D, U, L | `4` | `4` | Loop | Gentle `1px` chest breathe + slow ear twitch (f2) + random blink trigger |
| `walk` | D, U, L | `6` | `10` | Loop | Clear 4-paw stride, `2px` squash/pass vertical arc, S-wave tail counter-swing |
| `sit` | D, U, L | `3` | `8` | Hold last | Tuck haunches down `6px`, tail wraps neatly around stool base |
| `eat` / `slurp` | D, U, L | `6` | `8` | Loop | Head dips toward bowl (f1-2), lifted noodle slurp puff (f3-4), happy cheek chew (f5-6) |
| `happy` | D, L | `4` | `8` | Loop | `2px` joyful hop, lifted paws, tail up in `?` hook, closed `^ ^` eyes |
| `sleepy` | D, L | `4` | `3` | Loop | Drooping head nod (`1px`), half-closed lids, slow ear droop |
| `wave` | D | `4` | `8` | 1x / Loop | Right paw raised beside cheek in classic *maneki-neko* beckon (staff greet / arrival) |
| `cook` | D, U, L | `6` | `10` | Loop | Staff ladle dip + pot stir arm motion + body lean + subtle steam puff cue |
| `carry` | D, U, L | `6` | `10` | Loop | Walk stride with paws lifted forward holding wooden serving tray + bowl slot |
| `pet` | D, L | `4` | `8` | 1x (3 cycles) | Head leans into tap, `1px` wide squash, happy ears-back purr wiggle |
| `nap` | D, L | `4` | `2` | Loop | Curled cat loaf (`28x20` footprint inside `32x48` box), tail tucked over nose, gentle breathing |

### 5.3 Expression Set (`12x8 px` Modular Face Stamps)

6 swap-in face overlays anchored to `(headX, headY + bobOffset)` on `down` and `left` heads:
1. `neutral` (`2x3` oval `ink` eyes + `1x1` `steamWhite` catchlight + `sakura` triangle nose).
2. `blink` (2-frame eyelid close `ink` horizontal curve, triggered deterministically every 3-5 s).
3. `happy` (`^ ^` curved crescent eyes, `:3` smile, `2x1` `paperPink` cheek blush).
4. `slurp` (squeezed `> <` joy eyes, open `o` mouth with single noodle pixel).
5. `sleepy` (half-lidded horizontal eyes, soft round yawn mouth).
6. `love` / `surprised` (`chiliRed` heart highlight OR wide `3x3` eyes + ear perk for Kitten Trip / VIP Critic).

### 5.4 Layered Paper-Doll Breed System (Target 1.0)

Unifies `packages/sim/src/breeds.ts` (`calico`, `siamese`, `ginger`, `tuxedo`, `ragdoll`) and `customers.ts` (`tabby`, `grey`, `black`, `white`, `sakura`) into **one 7-layer rig** composited offline into `cats-0.png` (and layered cleanly for runtime accessories/expressions):
`1. body` -> `2. tail` -> `3. ears` -> `4. head` -> `5. pattern` -> `6. expression` -> `7. accessory/uniform`.

| Breed / Coat ID | Sim Mapping | Base / Shade / Light | Pattern & Markings | Ears / Tail | Signature Trait Cue |
|---|---|---|---|---|---|
| `tabby` | Coat `tabby` / `ginger` | `tabbyOrange` / `caramelFur` / `brothGold` | Mackerel forehead M + back stripes + `cream` belly | Pointed / Standard | Friendly amber eyes |
| `grey` | Coat `grey` | `catGrey` / `slate` / `steamWhite` | Soft silver mackerel stripes + white paws | Pointed / Standard | Calm slate sheen |
| `black` | Coat `black` | `catBlack` / `ink` / `charcoalFur` | Solid obsidian fur w/ `charcoalFur` rim + bright `brothGold` eyes | Pointed / Standard | High-contrast golden eyes |
| `white` | Coat `white` | `catWhite` / `warmIvory` / `steamWhite` | Pure ivory coat + `paperPink` ear inner & nose | Pointed / Standard | Rosy cheeks |
| `sakura` | Coat `sakura` *(new art)* | `blossomPale` / `paperPink` / `steamWhite` | `sakura` ear tips, tail tip & tiny petal forehead dot | Pointed / Standard | Retires MVP `white+bow` hack |
| `calico` | Breed `calico` | `catWhite` / `warmIvory` / `steamWhite` | Asymmetric `tabbyOrange` & `catBlack` ear/back patches | Pointed / Standard | Picky monocle/whisker curl |
| `siamese` | Breed `siamese` | `cream` / `warmIvory` / `steamWhite` | `siameseSeal` face mask, ears, 4 paws & tail tip | Large Pointed / Slim | `seafoamGlaze` bright blue eyes |
| `tuxedo` | Breed `tuxedo` | `catBlack` / `ink` / `charcoalFur` | Crisp `catWhite` shirt-bib, muzzle & 4 white socks | Pointed / Standard | Dapper night-owl look |
| `ragdoll` | Breed `ragdoll` | `warmIvory` / `tatami` / `catWhite` | Fluffy neck ruff + soft `siameseSeal` ear/mask wash | Tufted / Plume | Extra-fluffy plume tail |
| `tortie` | Album / Decor Pool | `catBlack` / `tabbyOrange` / `caramelFur` | Mottled tortoiseshell marbling + `brothGold` chin | Pointed / Standard | Cozy Hearth / Night-Owl guest |
| `cream_bobtail` | Album / Staff `Pudding` | `cream` / `tatami` / `steamWhite` | Soft golden ear/tail tips + plush muzzle | Folded / Bobtail | Gentle `Pudding` sous-chef base |
| `maneki_vip` | Special / Critic Event | `catWhite` / `warmIvory` / `steamWhite` | `brothGold` & `chiliRed` festival patches + gold collar bell | Pointed / Bobtail | VIP Critic / Lucky Festival guest |

### 5.5 Accessories (`12`), Staff Cast (`5`), Portraits (`48`) & Shelf Keepsakes (`12`)

| Slot | 1.0 Items (`count`) | Anchor / Depth Rule | Purpose |
|---|---|---|---|
| **Customer Accessories** | `bow`, `scarf`, `bell`, `yuzu_leaf`, `kabuto`, `star_pin`, `glasses`, `hachimaki`, `leaf_hood`, `kitsune_mask`, `sakura_flower`, `knit_beanie` (**12**) | Anchored to `(headBobY)` or `(collarY)`; depth `cat + 0.05`; horizontally flipped cleanly | Builds all **24 Album Cats** cleanly from the 12 coat/pattern archetypes + unlocks |
| **Staff Uniforms & Named Cast** | **3 uniform tiers** (`tier1_apron`, `tier2_indigo_happi`, `tier3_master_chef`) mapped to the **5 staff cats** (`Momo` grey+scarf, `Taro` tabby+apron, `Mochi` calico+ribbon, `Kiki` tuxedo+bowtie, `Pudding` cream+chef hat) | Overlaid on `body` + `head` slots across `idle`, `walk`, `cook`, `carry`, `wave` | Instant visual separation between the 5 hired staff stations and guests |
| **Bubble Mini-Heads** | **24** (`24x24` world-native busts, 1 per Album entry) | `1:1` world texel inside `ui/bubble_cream`; never cropped `0.75x` walk sprites | Crisp order/ticket readability at all zooms |
| **Sticker Album Busts** | **24** (`48x48` UI master, drawn `2x` = `96x96`, 1 per Album entry) | Polaroid card poses (holding chopsticks/bowl); unseen cats use `nightBlue` + `ink` silhouette | Covers all 12 Everyday + 6 Decor-Attracted + 6 VIP/Seasonal cats (`01-game-design.md` §6.2) |
| **Counter Shelf Keepsakes** | **12** (`16x16` tiny desk tokens: brass bell, flour scoop, train whistle, petal jar, sketchbook, chopstick rest, origami lantern, tea whisk, bookmark, coaster, omamori, yarn ball) | Placed along the counter rear shelf (`depth = counter + 0.1`) on `♥4` friendship unlock | Visible long-term bond trophy (`01-game-design.md` §6.3) |

---

## 6. Environment, Furniture, Food & UI Icons

### 6.1 Tile & Wall Sets per Shop Tier (`32x32` Tiles)

Preserve `shop/layout.ts` grid coordinates (`cols = gw + 2`, `rows = gh + 4`) and mount a non-blocking **`32px` overhanging roof/eave row** visually above `ty = 0` so every shop has a real roof line.

| Tier (`sim/shop.ts`) | Grid (`W x H` int / world) | Floor Tiles (`4` variants/set) | Wall & Roof Trim Set | Signature Architectural Vibe |
|---|---|---|---|---|
| **1. Cart** | `5x4` (`7x8`) | Weathered alley curb stone + warm cedar deck | Timber corner posts, striped indigo awning, iron wheel & hitch | Humble street yatai pushcart under hanging lanterns |
| **2. Stall** | `7x5` (`9x9`) | Staggered pine planks + damp street apron | Slatted cedar walls, corrugated tin eave, rope-tied bamboo trim | Semi-permanent alley shelter with glowing signboard |
| **3. Small Shop** | `10x7` (`12x11`) | Warm cedar + entry stone *genkan* mat | Plaster walls (`paperPink`/`cream`), wood *shoji* windows, clay *kawara* eave | Intimate neighborhood storefront with warm window glow |
| **4. Ramen Bar** | `13x8` (`15x12`) | Dark walnut planks + kitchen slate slab | Indigo feature wainscot, timber rafters, transom grille (*ranma*) | Busy late-night counter bar with overhead lantern rack |
| **5. Grand Ramen Hall** | `16x10` (`18x14`) | Tatami dining islands + cedar border trim + slate kitchen | Ornate lacquered pillars, glowing *shoji* screens, double *kawara* roof | Flagship ramen hall anchored by lit koi alcove |

**Anti-Repetition & Venue Remodels:** Every floor material includes **4 seamless `32x32` variants** (clean, subtle knot/crack, warm shadow wear, edge accent) selected deterministically by `(tx * 7 + ty * 13) & 3`, plus **corner/baseboard wall trims** and **threshold stone aprons** at `doorX`. Late-game **4 Venue Remodel Themes** (*Warm Cedar*, *Sakura Teahouse*, *Midnight Izakaya*, *Golden Lantern Hall* per `01-game-design.md` §6.5) swap wall/noren/eave palettes cleanly without multiplying tile geometry.

### 6.2 Layered Street Backdrop with Parallax

Replaces `WorldView.ts`'s 4 flat bands so the alley extends 100% edge-to-edge on `390x844` portrait, `1920x1080` desktop, and `21:9` ultrawide:

1. **Layer 0 (`scrollFactor 0.1`):** Dithered dusk sky strips (`256x512` seamless) graded by Time-of-Day + subtle stars/crescent moon.
2. **Layer 1 (`scrollFactor 0.3`):** Distant *yokocho* tiled rooflines, wooden power poles with sagging catenary wires, lit upstairs windows, and blossom/pine canopies.
3. **Layer 2 (`scrollFactor 0.6`):** Flanking neighbor alley stalls & shuttered izakaya fronts with **eave-mounted** paper lanterns, stacked crates, potted ferns, and bicycles (`0` floating sprites).
4. **Layer 3 (`scrollFactor 1.0`):** Foreground cobblestone road, raised stone curb edge, rain grates, and puddle reflection decals.

### 6.3 Complete Furniture, Props & Decor List (`15` MVP -> `36` at 1.0)

| # | ID (`snake_case`) | Category | Size (`px`) | Frames | Set / Tier | Visual Upgrade Notes |
|---:|---|---|---|---:|---|---|
| 1 | `counter` | Kitchen | `32x48` | `3` | Core (T1+) | Auto-joining cedar/cream L/M/R edges + recessed slatted panels |
| 2 | `stove` | Kitchen | `32x48` | `4` | Core (T1+) | Cast-iron hearth, wide broth cauldron, 3f roaring firebox embers |
| 3 | `stool` | Seating | `32x32` | `1` | Core (T1+) | Turned cedar legs + curved cushion seat |
| 4 | `table` | Seating | `32x32` | `1` | Core (T1+) | Cedar 2-seat table w/ woven placemat & chopstick rest |
| 5 | `bar_counter` | Kitchen | `32x48` | `3` | Core (T4+) | Lacquered indigo front, brass foot rail, lit cedar bar lip |
| 6 | `booth` | Seating | `64x48` | `1` | Core (T3+) | Padded `rosewood`/`sakura` back bench + wood table overhang |
| 7 | `big_pot` | Kitchen | `32x48` | `2` | Core (T3+) | Wide copper broth vat on stone hearth plinth (never slender canister) |
| 8 | `sink` | Kitchen | `32x48` | `2` | Core (T3+) | Ceramic wash basin + brass faucet + stacked clean bowls |
| 9 | `steamer` | Kitchen | `32x48` | `3` | Core (T2+) | Stacked bamboo *seiro* steamers + gentle lid steam cue |
| 10 | `condiment` | Kitchen | `32x32` | `1` | Core (T1+) | Wooden caddy w/ chili oil jar, sesame grinder & vinegar bottle |
| 11 | `kotatsu_booth` | Comfort Hearth | `64x48` | `1` | Set 3 (T3+) | Heated timber table w/ quilted `crimsonDeep`/`cream` blanket overhang |
| 12 | `wait_bench` | Seating | `64x32` | `1` | Core (T2+) | Outdoor street waiting bench near entrance (boosts queue comfort) |
| 13 | `noren` | Structural | `32x48` | `3` | Core (T1+) | Swaying split indigo doorway curtain w/ white cat-bowl crest |
| 14 | `sign` | Signage | `32x32` | `3` | Core (T1+) | Bracketed wall signboard: L0 carved wood -> L1 lit paper -> L2 neon cat |
| 15 | `wall_menu` | Signage | `96x40` | `1` | Core (T1+) | Cedar hanging rail w/ 4 readable painted calligraphy ramen wooden slats |
| 16 | `register` | Diegetic | `32x48` | `2` | Evening (T1+) | Brass vintage cash register on counter (opens Catalog) |
| 17 | `chalkboard_easel` | Lucky Corner | `32x48` | `2` | Set 4 (T1+) | Blueprint / Chalkboard easel w/ pinned grid & specials (opens Decorate/Morning) |
| 18 | `album_stand` | Diegetic | `32x32` | `2` | Evening (T1+) | Open wooden Polaroid scrapbook stand (opens Cat Album) |
| 19 | `menu_board` | Lantern Izakaya | `32x48` | `2` | Set 1 (T1+) | Standing wooden A-frame chalkboard w/ Special of the Day sketch |
| 20 | `plant` | Zen Garden | `32x48` | `1` | Set 2 (T1+) | Glazed pot w/ rounded multi-tone green plant canopy |
| 21 | `lantern` | Lantern Izakaya | `32x48` | `2` | Set 1 (T1+) | Ribbed amber paper lantern w/ wall/eave timber bracket (never floating) |
| 22 | `noren_banner` | Lantern Izakaya | `64x32` | `2` | Set 1 (T2+) | Wide celebratory split storefront banner w/ ramen crest |
| 23 | `sake_barrel` | Props | `32x48` | `1` | Prop (T2+) | Rope-bound *komodaru* cedar barrel stack w/ shop crest |
| 24 | `lantern_stand` | Props | `32x48` | `2` | Prop (T1+) | Floor-standing timber *andon* paper floor lamp |
| 25 | `sakura_bonsai` | Zen Garden | `32x48` | `1` | Set 2 (T2+) | Dwarfed ceramic-potted cherry tree w/ `paperPink`/`sakura` blooms |
| 26 | `stone_basin` | Zen Garden | `32x32` | `2` | Set 2 (T3+) | Bamboo *shishi-odoshi* water spout over mossy stone bowl |
| 27 | `koi_tank` | Zen Garden | `32x48` | `4` | Set 2 (T3+) | Lit `tealTile`/`seafoamGlaze` aquarium w/ 3 swimming koi & bubbles |
| 28 | `lantern_garland` | Comfort Hearth | `64x32` | `2` | Set 3 (T2+) | Strung overhead amber & blush *chochin* bulb bunting between pillars |
| 29 | `cushion_table` | Comfort Hearth | `64x32` | `1` | Prop (T4+) | Low *chabudai* floor table flanked by two indigo *zabuton* cushions |
| 30 | `maneki_neko` | Lucky Corner | `32x48` | `2` | Set 4 (T2+) | Animated beckoning porcelain cat on cedar plinth w/ gold bell |
| 31 | `gold_bell` | Lucky Corner | `32x32` | `2` | Set 4 (T3+) | Braided red-white *suzu* temple rope & gleaming brass shrine bell |
| 32 | `furin_chime` | Props | `32x32` | `3` | Prop (T1+) | Hanging glass wind chime w/ fluttering `sakura` paper slip |
| 33 | `lofi_radio` | Lo-Fi Lounge | `32x32` | `3` | Set 5 (T2+) | Retro walnut turntable & warm `lanternYellow` VU dial radio |
| 34 | `umbrella_stand` | Props | `32x48` | `1` | Prop (T2+) | Blue porcelain jar holding folded oil-paper umbrellas |
| 35 | `shoji_screen` | Props | `64x48` | `1` | Prop (T4+) | Backlit wood-lattice folding room divider w/ pine silhouette |
| 36 | `cat_shrine` | Props | `32x48` | `2` | Prop (T3+) | Mini mossy stone *inari/neko* shrine w/ tiny torii & glowing candle |

### 6.4 Food, Vessels & Ingredients (Appetizing Upgrade)

- **World Table Bowls (`24x20`, 6 frames):** `bowl_empty`, `bowl_shoyu` (`norenIndigo` glaze + `shoyuDark` tare), `bowl_miso` (`woodLight` glaze + `misoOrange` broth), `bowl_yuzu_shio` (`tealTile` glaze + clear `lanternYellow`/`glowPale` broth), `bowl_tonkotsu` (`cream` glaze + creamy `tatami` broth), `bowl_spicy` (`crimsonDeep` glaze + chili oil pool). Each holds `2px` crisp noodle curves and distinct topping dots.
- **Counter Workbench Hero Vessels (`64x64`):**
  1. `vessel_pot` (wide hammered copper/iron stockpot sitting on cast-iron trivet over animated 3f blue-amber gas/charcoal flame).
  2. `vessel_basket` (woven wooden-handle noodle strainer basket dripping broth droplets).
  3. `vessel_bowl_base` (5 glazed `64x64` porcelain hero bowls rendered top-down at `45°` tilt — `shoyu`, `miso`, `yuzu_shio`, `tonkotsu`, `special/spicy` — + 2f animated shimmering broth surface + folded noodle mound).
- **Hero Topping Layers (`48x48` overlays composited inside `vessel_bowl_base`, matching all 8 sim toppings + naruto):**
  1. `top_chashu` (2 seared rolled pork slices w/ `paperPink` fat rings & `chashuCrust` sear).
  2. `top_egg` (halved soft-boiled *ajitama* w/ translucent white & glossy `brothGold`/`glowPale` jammy yolk).
  3. `top_nori` (2 crisp dark `noriGreen` sheets tucked diagonally against the upper rim).
  4. `top_scallion` (fresh crisp `scallion`/`sproutLight` rings scattered cleanly in the center).
  5. `top_menma` (ribbed golden-brown fermented bamboo shoots).
  6. `top_corn` (bright `lanternYellow` kernel cluster + melting square `cream` butter pat).
  7. `top_chili` (spiral red rayu oil & shredded chili threads for spicy/event bowls).
  8. `top_yuzu` (curled fragrant `lanternYellow` yuzu citrus peel twist).
  9. `top_naruto` (classic white steamed fishcake slice w/ `sakura` spiral accent for signature bowls).
- **Ingredient Icons (`32x32`, 14 frames):** `noodles`, `broth_shoyu`, `broth_miso`, `broth_yuzu`, `broth_tonkotsu`, `pork`, `egg`, `fish`, `chili`, `scallion`, `menma`, `corn`, `yuzu`, `butter` — each framed in a wooden crate/jar with `1px` `ink` outline.

### 6.5 UI Icon Set (`24x24` / `32x32`) & 9-Slice Kit

- **UI Icons (32 total, replacing 9 MVP `16x16` icons & `5x5` dots in `traits.ts`):**
  - *Core & Currencies (`24x24` + `32x32`):* `coin`, `star`, `heart`, `clock`, `flame`, `flow_ember`, `hammer`, `check`, `cross`, `plus`, `gear`, `fullscreen`, `sound_on`, `sound_off`, `padlock`, `gift_box`.
  - *Navigation & Weather (`24x24`):* `book_album`, `blueprint`, `register`, `door_noren`, `sun`, `rain`, `sakura_wind`, `lantern_fest`.
  - *Trait Badges (`24x24`, colorblind-safe shapes):* `trait_easygoing` (leaf), `trait_picky` (monocle/star), `trait_impatient` (hourglass), `trait_generous` (double-heart), `trait_nightowl` (crescent moon), `trait_spicelover` (red chili).
  - *Closing Wax Stamps (`72x36`, 6 total):* `Purr-fect!`, `Sold Out!`, `Goal Met!`, `New Regular!`, `5-Star Rush!`, `Festival!`.
- **Modular 9-Slice Kit (12 sprites, `24x24` or `32x32` w/ `8px`/`10px` non-stretching bevel corners):** `btn_hero`, `btn_cream`, `btn_wood`, `pill_hud`, `card_parchment`, `sheet_oak`, `tray_wood`, `toast_lantern`, `bubble_cream`, `modal_frame`, `tab_bookmark`, `slot_dish`.

---

## 7. Lighting & Effects (Phaser 4.2.1 Implementation Spec)

Verified against `node_modules/phaser/types/phaser.d.ts`: Phaser 4 replaces Phaser 3 `FX`/`BitmapMask` with **Filters** (`enableFilters()`, `Phaser.Filters.Blend`), preserves `LightsManager` (`WebGL` only), `RenderTexture`, `DynamicTexture`, `ParticleEmitter`, and `BlendModes` (`NORMAL`, `ADD`, `MULTIPLY`, `SCREEN`). Because `WorldView.ts:69-70` documents that `fillGradientStyle` / per-frame `ReadPixels` crashed headless software GL, **never** use per-frame `ReadPixels` or per-sprite normal-mapped `LightsPlugin` shaders.

### 7.1 Depth Stack & Compositing Order

| Depth Range | Layer | Contents & Sort Rule |
|---|---|---|
| `-2000..-1700` | Parallax Sky & Alley | L0 sky (`0.1`), L1 rooflines (`0.3`), L2 neighbor stalls (`0.6`), L3 street cobbles (`1.0`) |
| `-1000` | Shop Floor | `32x32` floor tile grid (4 variants) + curbstone apron |
| `0..7999` | Y-Sorted Shop World | Walls (`(ty+1)*32 + 0.1`), Cat Contact Shadows (`catDepth - 0.15`), Furniture (`+0.3`), `CatActor` (`+0.5`), Accessories (`+0.55`), Door `noren` (`rows*32 + 1`) |
| `8200` | Weather Emitters | Rain streaks (`45°`) + puddles / Sakura petals / Steam emitters (`<= 24` particles) |
| `8500` | Ambient Light Pass | Single half-res `RenderTexture` (`BlendModes.MULTIPLY`) w/ ToD tint & lantern punch-outs |
| `8600` | Additive Glows & Fireflies | Pre-baked amber lantern/stove halos (`BlendModes.ADD`, `alpha 0.22-0.34`) + fireflies |
| `9000..9800` | In-World Bubbles & Juice | `24x24` order bubbles (`depth`-sorted), sleepy patience arcs, coin pops, heart floaters |
| `UiOverlayScene` | Independent UI Camera | HUD pills, Counter Workbench, Bottom Sheets, Album, Modals (zero lighting tint distortion) |

### 7.2 Engineering Spec & Low-End Fallback

| Effect | Phaser 4 API & Mechanism | Performance Cap | Low-End / Reduced-Motion Fallback |
|---|---|---|---|
| **1. ToD Ambient & Lantern Punch-Out** | One half-res `Phaser.GameObjects.RenderTexture` (`worldW/2 x worldH/2`) pinned at `depth = 8500`, `BlendModes.MULTIPLY`. Redraw **only on ToD phase change or furniture edit** (or `4 Hz` gentle breath): `rt.fill(todColor, todAlpha)` then `rt.erase('fx/light_punch_96', lx/2, ly/2)` at every lantern, stove, window, and doorway. | `1` RT quad draw (`<= 512x512` texture); `0` per-frame `ReadPixels` | Skip `RenderTexture` on Canvas renderer or `< 35 FPS`: place 1 low-alpha full-screen ToD quad (`alpha 0.14`) and rely on `ADD` halos. |
| **2. Additive Lantern & Stove Glow** | Pre-baked radial multi-ring sprites (`fx/glow_lantern_96`, `fx/glow_stove_64`) set to `BlendModes.ADD` (`alpha 0.22-0.34`). Subtle `±0.03` alpha sine (`0.7 Hz`, desynchronized phase). | Max `16` visible glow sprites (camera-culled) | Static `alpha = 0.20`, zero flicker tween when `reducedMotion === true`. |
| **3. Soft Ground Contact Shadows** | Pre-baked `28x10` pixel-dithered `ink` oval sprite (`fx/shadow_cat`, `alpha 0.28`) following each `CatActor` (`depth = catDepth - 0.15`), shrinking to `0.88x` width on walk lift frames. | `1` pooled sprite per cat (`<= 26` sprites) | Static `1.0x` scale oval (no per-frame width tween). |
| **4. Steam, Rain, Petals & Fireflies** | Native `Phaser.GameObjects.Particles.ParticleEmitter` (replaces `shop/steam.ts` unbounded timer loops so scene rebuilds never leak orphan tweens). Pre-authored 2-4f FX sprites (`fx/steam_0..2`, `fx/rain_drop`, `fx/puddle_ring_0..2`, `fx/petal_0..3`, `fx/firefly`). | **Hard caps:** Steam `<= 24`, Rain `<= 45` (+ `10` puddles), Petals `<= 20`, Fireflies `<= 12` | Cut spawn rates **75%** (`<= 12` total active particles); freeze petal drift; omit rain streaks. |

---

## 8. Animation & Juice Principles (Exact Timings)

1. **Unhurried World, Snappy Hands:** Background loops stay relaxed (`2-8 FPS`) so the cozy mood holds; direct player interactions trigger within `< 16ms` and settle inside `70-260ms`.
2. **Whole-Texel Motion (`CatActor`):** Store movement in sub-pixel floats (`fx/fy`, `CatActor.ts:66-67,171`) and call `Math.round()` on render so crisp outlines never shimmer across fractional coordinates.

| Action / Beat | Timing (ms) | Easing | Scale / Motion | Reduced-Motion Override |
|---|---:|---|---|---|
| **Button Press / Release** | `70ms` down / `160ms` up | `Quad.Out` / `Back.Out` | `(1.04, 0.92)` -> `(1.0, 1.0)` | Fill tint swap only (`0ms` scale) |
| **Cat Sit Settle** | `150ms` | `Quad.Out` | Drop `6px` + `(1.10, 0.90)` -> `(1, 1)` | Instant `sit` frame swap |
| **Topping Plop (Counter)** | `110ms` drop + `80ms` squash | `Quad.In` -> `Back.Out` | `y: -14 -> 0`, `(1.16, 0.84)` -> `(1, 1)` | `100ms` alpha fade at `y=0` |
| **Bowl Serve Zip** | `260ms` | `Cubic.Out` | Slide up + `4`-particle steam burst | `140ms` fade to pass |
| **Greet / Pet Heart Burst** | `140ms` squish + `650ms` float | `Back.Out` / `Sine.Out` | Cat `(1.12, 0.88)` -> `(1, 1)`; `2` hearts | `120ms` heart fade above head |
| **Tip Coin Arc to HUD** | `420ms` travel + `140ms` pill pop | `Cubic.InOut` / `Back.Out` | Bezier arc + HUD coin pill `1.12x` | `180ms` float-up fade at seat |
| **Closing Wax Stamp** | `180ms` slam + `60ms` thud | `Quad.In` | `scale 1.6 -> 1.0`, `-8°` tilt, `2px` card jolt | `140ms` fade at `1.0x` |

---

## 9. Production Pipeline Decision & Quality Gates

### 9.1 Available Lab Tooling Assessment (Verified)

- **Local ComfyUI (local GPU, `$0` cash):** Runs on demand with **`Z-Image-Turbo int8`** (8 steps, `cfg=1`, about 8-11 s per `1024x1024` PNG) and **`BiRefNet`** cutout; a pixel-art LoRA can be tested in Spike `A0.1`.
- **Hosted Gemini image generation:** a path with no extra cash cost runs Nano Banana (about 20-50 s at `1K`); the direct Gemini API (`Nano Banana 3`, native RGBA alpha + `2K` output) bills per token and must be logged under the `$15/day` ceiling.
- **Worker Hygiene:** Run heavy image and build work on the build machine, and release GPU memory immediately after batches.

### 9.2 Pipeline Options Comparison

| Option | Strengths | Fatal Flaws / Risks | Verdict |
|---|---|---|---|
| **(a) Pure Code-Drawn Procedural (`scripts/art/*.mjs`)** | 100% deterministic, zero spend, auto-enforces `palette.ts`. | Hand-coding shaded `32x48` cats (`11` anims), appetizing noodles, and parallax alley roofs in JS `rect()`/`ellipse()` calls becomes unreadable spaghetti and yields boxy silhouettes. | **Reject as sole tool** |
| **(b) Pure AI Pixel Art + Quantise** | Fast static textures and lighting studies (`$0` on local ComfyUI). | Multi-frame cat sprites drift in ear shape, paw count, and outline thickness across frames; pixel grids misalign at edges. | **Reject for animation** |
| **(c) Hybrid: Modular Layered Rig (Cats) + AI-Assisted Palette-Locked Masters (Props/Food/Environments/Key Art)** | **Best of both worlds:** Node rig compositor (`build-rigs.mjs`) guarantees **pixel-identical silhouettes** across 11 animations x 12 breed/coat archetypes x 12 accessories; ComfyUI `Z-Image-Turbo` (+ the hosted generator key art) generates rich forms for bowls, parallax, furniture, and portraits, then `quantize.mjs` + hand pixel cleanup locks every pixel to our 48-colour grid. | Requires building `quantize.mjs` + `pack-atlas.mjs` + lints up front (contained in Epic A0). | **RECOMMEND** |
| **(d) Open-Licensed Asset Packs** | Quick temporary placeholders. | Mismatched perspectives, off-palette hues, missing Nyan Noodle's exact cat breeds, 5 shop tiers, and 6 ramen toppings. | **Reject** |

### 9.3 Source Art Folder Layout, Quantisation & Multi-Atlas Strategy

```text
art-src/
  palette.json                # 48-token ramps (synced with apps/game/src/theme/palette.ts)
  provenance.jsonl            # Append-only ledger (file, method, model, seed, prompt_hash, cost, sha256)
  rig/cats/                   # Layered PNG parts: body/, tail/, ears/, head/, pattern/, expr/, uniform/, acc/
  tiles/                      # 32x32 seamless PNGs (4 variants/floor + wall/trim/curb) per tier
  furniture/                  # 32xN / 64xN props & 5 decor sets (binary-alpha PNGs)
  food/                       # 24x20 world bowls, 64x64 workbench bowls/vessels, 32x32 ingredients/toppings
  portraits/                  # 24x24 bubble heads + 48x48 sticker album busts
  backdrop/                   # Parallax sky/roof/alley strips + light punch/glow masks
  ui/                         # 9-slices (24/32px), icons (24/32px), wax stamps (72x36)
  key-art/                    # Logo, title diorama props, hub thumbnail, 128px app icon master
scripts/art/
  build-rigs.mjs              # Composites 7-layer cat sprites -> intermediate sprite map
  quantize.mjs                # Grid-detect downsample + CIEDE2000 48-palette snap + alpha cleanup
  pack-atlas.mjs              # Deterministic MaxRects packer -> POT multi-atlas + 2px tile extrusion
  validate-assets.mjs         # Automated quality gates (see 9.4)
  contact-sheet.mjs           # 4x nearest-neighbor sheets on cream & nightBlue for vision_analyze
apps/game/public/assets/atlases/
  world-0.{png,json}          # Tiles (2px extruded), parallax, furniture, lighting masks (<=1024x1024)
  cats-0.{png,json}           # Trimmed rigged cat anims, accessories, uniforms (<=1024x1024)
  ui-food-0.{png,json}        # UI 9-slices, icons, stamps, hero bowls, portraits (<=1024x1024)
```

**Quantiser Pipeline (`quantize.mjs`):** When AI outputs a `1024x1024` plate (`Z-Image-Turbo` + `BiRefNet` cutout): (1) auto-crop tight opaque bounding box, (2) center inside target pixel aspect grid (`32x32` or `64x64`) using mode/median-cell downsampling (no bilinear smudge), (3) snap RGB values via CIEDE2000 to the 48-colour `PALETTE`, (4) binarize alpha (`a < 128 -> 0`, else `255`), and (5) paint deterministic `1px` `ink` outline pass before human/agent pixel polish.

**Atlas Strategy & Phone VRAM Budget (`pack-atlas.mjs`):** Replace `scripts/art/index.mjs` linear shelf-packer with a **deterministic MaxRects bin-packer** (~80 LOC Node/ESM in `pack-atlas.mjs`, zero new npm runtime deps): `maxWidth: 1024`, `maxHeight: 1024`, `pot: true`, `padding: 2`, `allowRotation: false`. Apply **`2px` edge extrusion** on all `tile/*` and `backdrop/*` frames to prevent sub-texel bleeding during camera glides.

| Atlas Page | Max Size | Uncompressed GPU RAM | Contents |
|---|---|---:|---|
| `world-0.png` (+ optional `world-1`) | `1024x1024` | `4.0 MB` | 5 tier tilesets, parallax strips, 36 furniture items, weather & glow masks |
| `cats-0.png` | `1024x1024` | `4.0 MB` | Trimmed cat frames (`spriteSourceSize` preserves `(16, 44)` pivot), uniforms, accessories |
| `ui-food-0.png` | `1024x1024` | `4.0 MB` | 9-slices, 32 icons, stamps, 64x64 hero vessels/bowls, 48 portraits, 12 keepsakes, title crest |
| **Active Budget Total** | **`3-4` pages** | **`<= 16 MB`** | Safe inside iOS Safari & entry-level Android `2048px` max texture limits. |

### 9.4 Automated Quality Gates, Provenance & Budget Rule

Extend `scripts/validate-assets.mjs` & `scripts/art.test.mjs` with **5 CI checks**:
1. **Palette Lint:** Every non-glow pixel matches the 48 `PALETTE` hexes; alpha strictly `0` or `255` (except `fx/glow_*` & `fx/light_*` masks).
2. **Outline & Contrast Lint:** `>= 95%` exterior perimeter pixels on `cats`, `furniture`, `food`, `icon` sprites use `ink`/`outline`/`charcoalFur`/ramp-darkest edge; furniture carries `>= 3` tones; `black`/`tuxedo` faces hold `>= 1.4:1` contrast against `catBlack`.
3. **Size, Extrusion & Anchor Lint:** Every atlas `<= 1024x1024` POT; `tile/*` strictly `32x32` with zero alpha holes and `2px` edge extrusion; `cat/*` bottom-center pivot `(16, 44)` verified.
4. **Animation & Motion-Diff Lint:** Every breed x anim has exact frame counts (`4/6/3/6...`) and non-zero pixel delta between sequential walk/cook/eat frames.
5. **Contact-Sheet Gate:** `npm run assets:generate` writes 4x nearest-neighbor sheets (`docs/art/sheets/*.png`) over `cream` AND `nightBlue` backgrounds for `vision_analyze` inspection.

**Provenance & Budget Rule:** Every generated asset appends a record to `art-src/provenance.jsonl` (`file`, `method`, `model`, `seed`, `prompt_hash`, `est_cost_usd`, `sha256`, `approved`). **Hard Daily Cap: `$15.00/day`, free tools first:** (1) Procedural Node rigs (`$0`) -> (2) Local ComfyUI (`Z-Image-Turbo int8` + optional pixel LoRA, `$0`) -> (3) hosted Nano Banana (`$0`) -> (4) Paid API fallback strictly logged and capped `<= $15/day`.

### 9.5 Mandatory Bake-Off Spike (`A0.1` — Before Full Production)

Before batch-producing 300+ assets, run a **1-day / `$0` bake-off spike** producing 3 benchmark artifacts reviewed via `vision_analyze` at `390x844 @3x` and `1920x1080`:
1. **Hero Cat:** `tabby` `32x48` rig (`idle` 4f, `walk` 6f, `slurp` 6f, `scarf` overlay, `happy` expression) — validates rig pivots, outline weight, and silhouette readability.
2. **Hero Bowl:** `64x64` `tonkotsu` Workbench bowl (ComfyUI + `quantize.mjs` + hand pixel cleanup) + `24x20` world bowl — proves appetizing food gloss within the 48-colour palette.
3. **Cart Corner Scene:** `32x32` cedar/curb tiles + bracketed lantern + `RenderTexture` dusk lighting pool — proves zero mixels, zero floating props, and mobile clarity.

---

## 10. Key Art & Marketing Assets

| Asset | Master Size | Export Targets | Composition & Requirements |
|---|---|---|---|
| **Title Logo Crest** | `256x84` pixel master | `ui-food-0` (`1x`/`2x`) | Hand-pixelled `NYAN NOODLE` woodcut-pixel lettering inside a warm cedar plaque with a steaming cat-ear ramen bowl badge above; `0` generic system fonts. |
| **Live Title Diorama** | Dynamic `WorldScene` | Full-bleed viewport | Live twilight street at `Title`: glowing Cart/Shop behind floating Logo Crest + single bottom `Play`/`Continue` pill (`0` dialog boxes). |
| **Games Hub Thumbnail** | `320x180` pixel master | `1280x720` (`4x` NN) + `960x720` crop | Cozy cart exterior under glowing lanterns, tabby & calico cats happily eating steaming bowls, bold crest top-left (`games.cat-herding.net` safe). |
| **PWA & App Icons** | `128x128` master (replaces `64x64` in `generate-icons.mjs`) | `192x192`, `512x512` PNG (`any maskable`), `32x32` favicon | Tabby cat peeking happily from a `brothGold` ramen bowl on `nightBlue` sky with glowing lantern dots; **20% safe-zone margin** for Android/iOS maskable circles. |
| **Social / Storefront GIF** | `320x180` capture | `960x540` (`3x` NN, `<= 4 MB`) | `10s` seamless loop: lanterns flicker -> ladle pours broth -> steam burst -> seated cat slurps + heart pop -> coin arcs to HUD. |

---

## 11. Complete Asset Manifest (Vertical Slice vs 1.0)

### 11.1 Vertical Slice Asset List (Cart Tier Only — Playable Loop)

| Domain | Asset Scope | Source Assets | Atlas Frames | Est. Ticket(s) |
|---|---|---:|---:|---|
| **Environment (Cart)** | 4 floor variants (`cedar`, `curb stone`), 4 wall/awning trims, 4 parallax alley layers, 2 weather overlays | `18` | `20` | `A1.2` |
| **Cart Props & Furniture** | Counter, Stove+Pot, Stool, Table, Noren, Sign, Wall Menu, Lantern, Plant, Register, Chalkboard Easel, Album | `12` | `18` | `A1.2` |
| **Cat Rig (Slice)** | 4 base coats (`tabby`, `grey`, `black`, `white`), 3 tails, 2 ears, 4 expressions, 3 accessories, 1 staff apron (`idle/walk/sit/eat/happy/sleepy`) | `36` rig parts | `~148` | `A1.1` |
| **Portraits (Slice)** | 4 mini bubble heads (`24x24`) + 4 album busts (`48x48`) | `8` | `8` | `A1.1` |
| **Food & Vessels** | Wide Stockpot+Flame (`64x64`), Noodle Basket (`64x64`), 3 broths, 6 toppings, 4 world bowls (`24x20`), 8 ingredients | `25` | `32` | `A1.3` |
| **UI & Lighting/FX** | 10 9-slices, 18 icons, 3 wax stamps, shadow oval, 2 light glows, steam (3f), coin (4f), hearts/splash | `44` | `54` | `A1.4`, `A1.5` |
| **Vertical Slice Total** | *Playable Cart loop across all viewports* | **`143`** | **`~280`** | **5 tickets (`A1.1-A1.5`)** |

### 11.2 Full 1.0 Release Asset List (All 5 Tiers + Decor + Events)

| Domain | Asset Scope | Source Assets | Atlas Frames | Est. Ticket(s) |
|---|---|---:|---:|---|
| **Environment (All Tiers)** | 5 tier tilesets x 4 floor variants + wall/roof/door bitmask trims + 4 remodel palette skins (`52`), 4 parallax layers + festival/rain/seasonal street dressings (`14`) | `66` | `76` | `A1.2`, `A2.1`, `A2.5` |
| **Furniture & 5 Decor Sets** | 12 core/kitchen/seating + 5 diegetic/signage + 19 set/atmosphere props across `Lantern Izakaya`, `Zen Garden`, `Comfort Hearth`, `Lucky Corner`, `Lo-Fi Lounge` | `36` | `56` | `A1.2`, `A2.2` |
| **Cat Rig (Full 1.0)** | 12 breed/coat archetypes (`tabby`..`maneki_vip`), 3 tails, 3 ear types, 6 expressions, 12 accessories, 3 staff uniforms across full `11`-animation spec | `~128` rig parts | `~580` | `A1.1`, `A2.3` |
| **Portraits & Keepsakes** | 24 bubble heads (`24x24`) + 24 sticker album busts (`48x48`) + 12 counter shelf keepsakes (`16x16`) | `60` | `60` | `A2.4` |
| **Food & Cooking** | 3 workbench vessels (`64x64`), 5 broths, 9 toppings (`8` sim + `naruto`), 6 world bowls (`24x20`), 14 ingredients (`32x32`) | `37` | `50` | `A1.3`, `A2.4` |
| **UI, Lighting & Seasonal FX** | 12 9-slices, 32 icons, 6 wax stamps, light masks, shadows, steam, rain+puddles, spring/autumn petals, snow, fireflies, coin/heart/splash FX | `75` | `102` | `A1.4`, `A1.5`, `A2.4`, `A2.5` |
| **Key Art & Marketing** | Title logo crest, title foreground diorama, Hub `1280x720` card, `128px` PWA icon master (`192/512/favicon`), social loop GIF | `6` | `8` | `A3.1`, `A3.2`, `A3.3` |
| **1.0 Total** | *Complete graduated game* | **`~408`** | **`~932`** | **17 tickets (`A0-A3`)** |

---

## 12. Visual Art Acceptance Criteria (Screenshot Gates)

A human or vision-agent reviewer checks these named Playwright captures at Phone Portrait (`390x844 @3x`), Phone Landscape (`844x390 @3x`), Laptop (`1366x768`), and Desktop (`1920x1080`):

| Screenshot Name | Pass Criteria (Must Be Visibly True) | Automatic Fail Condition |
|---|---|---|
| `phone-portrait--title` | Full-bleed twilight alley (`0px` navy void); hand-pixelled `NYAN NOODLE` crest + live walking/breathing cats standing on street tiles; `0` floating menu boxes. | Floating cats, solid vertical-plank wallpaper, or clipped letterbox bars. |
| `phone-portrait--service-cart` | Cart fits inside upper Stage Rect at `Z_world=4` (`42.7 CSS px` tiles); cats show readable eyes/blush & contact shadows; glowing lanterns hang from timber eaves; `0` door pile-ups; `0` HUD overlap over stoves. | Floating lanterns, blank cat faces, text mixels, or HUD covering kitchen. |
| `phone-portrait--counter-toppings` | Wide simmer pot with live burner flame, noodle basket, glossy layered ramen bowl, and crisp `32x32` ingredient/topping icons inside Counter Workbench; `0` blank grey squares. | Tall canister pot sprite, tiny `8x8` squares, or keyboard hint text (`SPACE`/`1-6`). |
| `phone-portrait--album` | Crisp `2x` (`96x96` UI) Polaroid portraits for all 24 Album slots showing distinct `Sakura`, `Calico`, `Siamese`, `Tuxedo`, `Ragdoll` traits; seen regulars in full colour, unseen in clean silhouette. | Cropped `0.85x` walk frames or `Sakura` reusing `Tabby`/`White` face. |
| `phone-landscape--service-cart` | Side-by-side layout clears notch insets cleanly; parallax neighbor stalls bleed smoothly into safe margins at `Z_world=3`. | Clipped lanterns or navy edge voids. |
| `desktop-1366--service-cart` | Cart renders at crisp `Z=2` (`64px` tiles) surrounded by layered parallax roofs, power poles, and cobblestone curbs filling `1366x768`. | Flat 4-band navy rectangle or abrupt horizontal brick cutoff. |
| `desktop-1920--service-grand-hall` | Grand Hall (`Z=2`, `64px` tiles) shows 4-variant non-repetitive wood/tatami floors, corner baseboard trim, glowing koi tank, warm lantern pools, and clean doorway spacing under `noren`. | Striped tile repetition, doorway stacking, or top-left HUD hiding stoves. |
| `desktop-1920--service-rain-night` | Noticeable cool dusk/rain multiply tint (`0x5b6fa6`), crisp diagonal rain + street ripples, and bright warm `ADD` lantern halos contrasting against the wet street. | Flat unlit daytime colors or unreadable dark cat outlines. |
| `docs/art/sheets/*-sheet.png` | All 4x sheets pass zero off-palette pixels (`48` tokens), crisp 1px outlines on both `cream` and `nightBlue` backgrounds, and clean walk/eat limb silhouette separation. | Blurred AI interpolation, `#000000`/`#ffffff` leaks, or fused black-cat facial features. |

---

## 13. Work Breakdown, Risks & Open Owner Questions

### 13.1 Work Breakdown (4 Epics, <= 5 Tickets Each, ~1 Day / 1 PR per Ticket)

#### Epic A0 — Bake-Off Spike & Art Pipeline Foundation (4 Tickets)

| Ticket | Scope | Acceptance Criteria | Deps | Risks |
|---|---|---|---|---|
| **A0.1** | **Pipeline Bake-Off Spike:** Build 1 hero `tabby` rig (`32x48`), 1 `64x64` `tonkotsu` bowl (`ComfyUI` + quantise + cleanup), and 1 Cart corner diorama (`32x32` tiles + light pool). | Owner & vision QA pass `spike-cart-390.png` and `spike-cart-1920.png` at `$0` spend before Epic A1 starts. | None | Quantiser muddies eyes/noodles; fix with manual pixel-mask override in `art-src/`. |
| **A0.2** | **48-Colour Palette & Contrast Contract:** Extend `palette.ts` (`24` -> `48`), sync `art-src/palette.json`, fix `crimsonDeep` AA rule in `palette.test.ts`. | `skrun -- npm test` passes unique-hex, no-black/white, and WCAG AA `>= 4.5:1` tests. | None | Breaking existing scene imports; keep all 24 existing token names untouched. |
| **A0.3** | **Multi-Atlas Packer & Quantiser:** Implement `quantize.mjs` + `pack-atlas.mjs` (deterministic MaxRects, `<= 1024x1024` POT pages, `2px` tile extrusion) + `provenance.jsonl` writer. | `node scripts/generate-art.mjs` builds deterministic `world-0`, `cats-0`, `ui-food-0` under `1024x1024`. | A0.2 | Exceeding `1024x1024` as 1.0 grows; enforce hard error in packer if page spills past limit. |
| **A0.4** | **Art Quality Gate Suite & Contact Sheets:** Upgrade `validate-assets.mjs`, `art.test.mjs`, and `contact-sheet.mjs` (4x on `cream` + `nightBlue`, outline/anchor/motion-diff lints). | `skrun -- npm run validate-assets` fails cleanly on injected off-palette/missing-outline/static-walk fixtures. | A0.3 | Over-strict outline check rejecting soft glow halos; exempt `fx/glow_*` & `fx/light_*` prefixes. |

#### Epic A1 — Vertical Slice Art: Cats, Cart & Food (5 Tickets)

| Ticket | Scope | Acceptance Criteria | Deps | Risks |
|---|---|---|---|---|
| **A1.1** | **Hi-Bit Cat Rig v1:** Author modular layers for 4 slice coats (`tabby`, `grey`, `black`, `white`), 4 expressions, 3 accessories, 1 staff apron (`idle`, `walk`, `sit`, `eat`, `happy`, `sleepy`), plus `24x24` & `48x48` slice portraits. | `docs/art/sheets/cats-sheet.png` passes `validate-assets`; `CatActor.ts` swaps cleanly to `32x48` with `0` door/stool drift. | A0.1, A0.4 | `black` coat losing eyes at `Z=2`; assert `>= 1.4:1` face-to-fur contrast in `A0.4`. |
| **A1.2** | **Cart Environment & Parallax Alley:** Author `32x32` cedar/curb tiles (4 floor variants + trims), roof eave overhang, 4 parallax alley layers, 12 Cart props (bracketed lanterns/noren), and 1-tile door clearance fix. | `phone-portrait--service-cart` & `desktop-1366--service-cart` show `0` floating props, `0` voids, `0` doorway overlaps. | A0.4 | Layout grid math shift breaking pathfinding; keep `layout.ts` walk cells intact, attach eaves visually above `ty=0`. |
| **A1.3** | **Hero Food, Cooking Vessels & Ingredients:** Author `64x64` wide stockpot+flame, noodle basket, 3 broths, 6 toppings, `24x20` world bowls, and 8 `32x32` ingredients (`ComfyUI` + quantise + pixel polish). | `phone-portrait--counter-toppings` shows layered appetizing bowl & clear distinct topping silhouettes. | A0.1, A0.4 | Toppings look flat when stacked in bowl; author shared 2.5D top-down perspective template (`45°` tilt). |
| **A1.4** | **UI 9-Slice Kit, Crisp Icons & Typography Contract:** Author 10 `9-slice` assets, 18 slice icons (`24/32px`), 3 wax stamps, and enforce integer UI grid (`11px` multiples / bitmap font). | UI component sheet + `phone-portrait--service-cart` pass zero-mixel & crisp-edge review. | A0.4 | `Pixelify Sans` fractional CSS scaling on `@1x` laptop; enforce integer dev-px font helper in `theme/hud.ts`. |
| **A1.5** | **Phaser 4 Lighting, Shadows & Juice FX:** Implement `RenderTexture` multiply ToD layer, `ADD` lantern glow sprites, `CatActor` shadow decals, `ParticleEmitter` steam/coins/hearts + low-end toggle. | `desktop-1920--service-cart` shows visible warm lantern pools & ground shadows; `reducedMotion` disables flicker/arcs cleanly. | A1.2, A1.4 | Headless CI software-GL crash (as seen with `fillGradientStyle`); run `skrun -- npm run e2e` smoke test on the build machine. |

#### Epic A2 — Full 1.0 Tiers, Decor Sets, Breeds & Weather (5 Tickets)

| Ticket | Scope | Acceptance Criteria | Deps | Risks |
|---|---|---|---|---|
| **A2.1** | **Tiers 2-5 Tilesets, Shells & 4 Remodel Themes:** Author `Stall`, `Small Shop`, `Ramen Bar`, and `Grand Ramen Hall` floor variants (`4x` each), shoji/plaster/kawara walls, bitmask trims, and 4 palette remodel skins. | `desktop-1920--service-grand-hall` renders non-repetitive wood/tatami hall with clean walls & roof trim at `Z=2`. | A1.2 | `world-0` exceeding `1024x1024`; pack Tier 4-5 shell strips cleanly or split into `world-1.png`. |
| **A2.2** | **36-Piece Furniture & 5 Decor Sets:** Author remaining kitchen/seating pieces (`sink`, `condiment`, `wait_bench`, `steamer`) + 5 themed Decor Sets (`Lantern Izakaya`, `Zen Garden`, `Comfort Hearth`, `Lucky Corner`, `Lo-Fi Lounge`) with animated `koi_tank`/`maneki`/`lofi_radio`/`furin`. | `phone-portrait--decorate` tray displays all 36 distinct crisp icons; placed props match world light & 3-tone shading. | A2.1 | Visual clutter in full Grand Hall; enforce consistent `1px` `ink` outline + dark floor value contrast. |
| **A2.3** | **Full Breed Roster, Staff Cast & 11 Animations:** Complete 12 breed/coat archetypes (`Sakura`, `Calico`, `Siamese`, `Tuxedo`, `Ragdoll`, `Tortie`, `Cream Bobtail`), `wave`/`cook`/`carry`/`pet`/`nap` anims, 12 accessories, 3 staff uniform tiers for the 5 named staff. | `cats-0` passes frame-count & motion-diff lint (`~580` frames); every sim breed/coat renders distinctly in-game. | A1.1 | `cats-0` atlas overflow (`580` frames); trim transparent whitespace per frame (`trimmed: true`) or add `cats-1.png`. |
| **A2.4** | **24-Cat Portraits, Keepsakes & 1.0 Food/Icons:** Author 24 `24x24` bubble heads + 24 `48x48` album busts, 12 `16x16` counter shelf keepsakes, `Yuzu-Shio` + `Spicy` + `Yuzu`/`Naruto` toppings, remaining ingredients (`14`), icons (`32`), stamps (`6`). | `phone-portrait--album` shows all 24 Polaroids (`2x` crisp) + silhouette cards for unseen cats; keepsakes sit cleanly on counter shelf. | A1.3, A2.3 | Facial proportion drift across 24 portraits; paint from 2 shared `48x48` base bust templates. |
| **A2.5** | **ToD Cycle, Seasonal & Weather VFX:** Wire Morning/Midday/Dusk/Evening/Night grading tints + sky shifts, plus Light Rain (`streaks` + `puddles`), Spring Sakura / Autumn Maple leaves, Winter snow, and Festival Fireflies. | `desktop-1920--service-rain-night` and `morning` captures confirm distinct ambient moods & capped particle counts. | A1.5, A2.1 | Rain obscuring pale cat speech bubbles; keep weather emitter depth strictly below world bubbles (`depth < 8000`). |

#### Epic A3 — Key Art, Marketing & Visual QA Polish (3 Tickets)

| Ticket | Scope | Acceptance Criteria | Deps | Risks |
|---|---|---|---|---|
| **A3.1** | **Hand-Pixelled Title Crest & Live Storefront Composition:** Replace `Courier New` title text with `256x84` logo crest plaque and curate live `Title` storefront foreground framing. | `phone-portrait--title` & `desktop-1920--title` pass visual review with `0` system-font mixels. | A1.2, A1.4 | Crest width overflowing `360px` phone; author responsive compact crest lockup (`256px` fits `360px`). |
| **A3.2** | **Adaptive PWA Icons & Hub Card:** Upgrade `generate-icons.mjs` to `128px` master (`192`/`512`/favicon, maskable safe zone) + produce `1280x720` Hub thumbnail. | `manifest.webmanifest` passes maskable-crop preview; Hub card reads cleanly at `300px` thumbnail width. | A3.1 | Adaptive circle clipping cat ears; test with `20%` circular mask overlay in `contact-sheet.mjs`. |
| **A3.3** | **Full 6-Viewport Art Audit, Social GIF & Cleanup:** Capture all 6-viewport acceptance screenshots via `skrun`, generate `960x540` `<= 4 MB` showcase GIF, remove retired legacy `16px` code. | Zero legacy `16px` paths remain; `skrun -- npm run check` + `art-audit` screenshots green across all 6 viewports. | A2.5, A3.2 | File-size creep past `400` LOC ceiling (`architecture.test.mjs`); split `rig-cats.mjs` into per-layer JSON + small loader. |

### 13.2 Key Risks & Mitigations

- **AI Animation Drift:** Never generate walk/cook frames via AI — restrict AI solely to static concept/food/backdrop plates, and keep all multi-frame cats inside the deterministic 7-layer rig (`build-rigs.mjs`).
- **Atlas VRAM on Budget Phones:** Capping atlases at `<= 1024x1024` POT + trimmed cat bounds (`spriteSourceSize`) keeps GPU texture memory `< 16 MB` total (`3-4` active sheets), preventing iOS Safari tab reloads.
- **Headless CI / Software-GL Failures:** Avoid Phaser 4 per-frame shader `ReadPixels` and normal-mapped `LightsPlugin`; use static-cached `RenderTexture` multiply masks + standard `ADD` sprite quads (proven fast even in SwiftShader).
- **Mixel Creep from Typography:** Enforce integer device-pixel scaling on UI fonts or pre-baked `BitmapFont` sheets rather than fractional CSS font sizes.

### 13.3 Open Owner Questions (with Art Director Recommendation)

| # | Question for Owner | Art Director Recommendation | Alternative Impact |
|---|---|---|---|
| **Q1** | Confirm moving from `16x16` tiles (`16x24` cats) to **`32x32` hi-bit tiles (`32x48` cats)** rather than leaving pixel art? | **Approve 32px Hi-Bit Pixel Art.** Doubles readable detail for faces/bowls while keeping the warm 24-colour heritage and tight phone VRAM. | Staying `16px` keeps cats expressionless; leaving pixel art multiplies art cost/VRAM `6x` and loses retro charm. |
| **Q2** | Lock UI fonts strictly to **integer device-pixel multiples** of their pixel grid (`11/22/33` dev px for `Pixelify Sans` or baked `BitmapFont`s), rather than arbitrary `13/14/16px` CSS sizes? | **Enforce strict integer dev-px multiples.** Eliminates uneven text stems ('text mixels') on `@1x` desktops while staying `>= 11 CSS px` on `@3x` phones. | Unsnapped `13-16px` CSS sizes on `1x` monitors noticeably distort pixel fonts against crisp `32px` world art. |
| **Q3** | Allow Desktop `1920x1080` Counter Dock to gently overlap the bottom street margin below the shop doorway so **Grand Hall renders at `Z=2` (`64px` tiles)** instead of dropping to `Z=1` (`32px`)? | **Approve `Z=2` with street-margin overlap.** Keeps Grand Hall big, legible, and lush on `1080p` monitors (`1152x896` footprint). | Strict non-overlap caps Stage Height at `804px`, forcing Grand Hall down to `Z=1` (`32px` tiles, half size). |
| **Q4** | Approve the **Hybrid Pipeline** (layered procedural cat rig + `$0` ComfyUI/hosted pixel-locked static masters) gated behind **Bake-Off Spike `A0.1`**? | **Approve Hybrid + Spike `A0.1`.** Proves quality on 1 cat, 1 bowl, and 1 cart corner in 1 day at `$0` before full production. | Continuing 100% code-drawn `rect()` sprites stalls visual polish; 100% AI sprites break animation consistency. |
| **Q5** | Confirm the **`$15/day` spend ceiling with `$0` tools first** (local ComfyUI `Z-Image-Turbo` + hosted Nano Banana), allowing paid API fallback only if local GPU is offline on key art? | **Approve `$0`-first with `$15/day` emergency cap.** All ~408 source assets fit comfortably inside local ComfyUI + Node rigs at `$0` cash. | Strictly `$0` (zero fallback) is also feasible; local ComfyUI + hand cleanup covers 100% of sprites if the hosted path is unavailable. |
