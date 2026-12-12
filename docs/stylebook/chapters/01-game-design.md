# Nyan Noodle — Game Design Proposal (Role Lead: Game Design)

**Scope:** Mechanics, reward loops, content catalog, cozy rules, economy/balance, FTUE, fun acceptance tests, scope tiers, and kanban-ready epics for graduating Nyan Noodle from MVP (`main` @ `aebeb3c`) to 1.0.
**Baseline audited:** `packages/sim/src/*`, `apps/game/src/*`, `PLAN.md`, `docs/playtest/README.md`, `BRIEF.md`, and `audit-2026-12-11/` (`metrics.json` + screenshots).
**Design thesis:** Keep the warm lantern-lit dusk izakaya mood, 24-colour pixel palette, and pure deterministic `packages/sim` architecture. Replace the five-scene form pipeline and pre-computed service replay with one persistent living shop where one-thumb counter cooking, daily surprises, and cat relationships carry every second of play.

---

## 1. Diagnosis: Why the Current Loop Feels Dull

Code inspection, the 30-day headless curve, and the 2026-12-11 viewport audit point to five structural loop flaws—not missing polish:

| Symptom | Exact Code & Balance Evidence | Player Impact |
|---|---|---|
| **1. Service is a passive screensaver** | `planService()` (`packages/sim/src/service.ts:101`) pre-computes every `arriveBeat`, `seatBeat`, `dwell` (`16..26`), and `leaveBeat` over `SERVICE_BEATS = 120` (`30s` at `BEAT_MS = 250` in `ShopScene.ts:40`). `ShopInteraction` (`apps/game/src/shop/interact.ts:52`) permits only `GREET_BUDGET_BY_TIER` (`3/4/5/6/8` greets/day, `MAX_GREETS_PER_CAT = 1` in `packages/sim/src/interact.ts:6`) and tapping tip pops within `POP_BEATS = 16`. | During the liveliest 30 seconds of the day, the player mostly watches cats walk on rails. Shipping `x1..x8` speed buttons (`hudView.ts:56`) and a `Skip day` button (`ShopScene.ts:241`) is a built-in admission that service lacks agency. |
| **2. Cooking happens in a vacuum before doors open** | `ServiceScene.ts` runs *before* `ShopScene` on `chefTickets` (`CHEF_TICKETS_BY_TIER`: `3/3/4/4/5` in `chef.ts:17`). Every bowl forces the exact same 3 sequential minigames: hold `BROTH_SAMPLES = 60` (`0.30` weight), stop a `2.4s` sweep on `NOODLE_TARGETS` (`0.55/0.62/0.70`, `0.45` weight), tap `2..6` numbered pads (`0.25` weight), then press `SERVE`. Skipped bowls still get `cookQuality` (`PLAYER_BASE_QUALITY = 78` +/-8 jitter in `day.ts:30,186`). | You never see a cat react when you slide a bowl over. Hand-cooking takes 6–10 disconnected inputs per bowl with zero variety, while skipping every ticket still pays full revenue—training players to click `Open doors!` immediately. |
| **3. Five full-screen forms crowd out the shop** | `Title -> PrepScene -> ServiceScene -> ShopScene -> ReportScene -> UpgradeScene / RegularsScene`. `PrepScene.ts` packs recipe `On/Off` toggles, `-`/`+` price steppers (`adjustPrice`), `Buy 5/10/Fill`, and `[ ]` goal lines. `BuildPanel.ts:53-59` stacks `16` identical text buttons; `UpgradeScene.ts` leaves ~75% of the Staff column blank (`desktop-1920--11-upgrades.png`). | The game reads like a back-office utility. On `phone-portrait` (`390x844 @3x`), `metrics.json` records `zoom: 0.8125` (`390x219.375` = **26%** of screen), shrinking `-`/`+` buttons to ~12 CSS px (`phone-portrait--03-prep.png`), showing `Skip day` + `+/- zoom arrows pan` on phones (`phone-portrait--09-shop-cart-service.png`), and overlapping coach banners onto headers (`desktop-1920--02-prep-firstrun-coach.png`). |
| **4. Progression hits a ceiling on Day 12** | `REPUTATION_SCALE = 2.5` (`day.ts:36`) multiplies `reputationDeltaForQuality` (`0.05` at quality >= `90` -> **+0.125 stars per bowl**). In 30-day seed-42 runs (`BRIEF.md`), stars hit `MAX_REPUTATION = 5` on **Day 12**, all 3 recipes (`shoyu`, `miso` 1★/60c, `tonkotsu` 2★/150c) unlock by ~Day 10, Days 14–20 repeat identical 39–40 bowl days saving for `grand-hall` (`5500c`), and **10,252c pile up unspent** by Day 30. | Roughly 60% of a 30-day run has zero star progress (`docs/playtest/README.md` F2, F3). Total MVP non-tier upgrade sinks are only **5,460c** (`210c` recipes + `1,350c` mastery + `1,600c` equipment + `300c` staff hires + `2,000c` staff training) plus ~`980c` capacity furniture (`~6,440c` total)—under 4 days of Grand Hall takings (`1,831.6c/day` mean). |
| **5. Regulars and traits feel like clones** | `breeds.ts` defines 5 breeds (`calico`, `siamese`, `ginger`, `tuxedo`, `ragdoll`), and `regulars.ts` caps `MAX_AFFECTION = 10` with 3 silent coin perks (`+1c` at 3, `+2c` at 6, `+3c` at 9; `MAX_WORD_OF_MOUTH = 6`). In `desktop-1920--12-regulars.png`, all 5 regulars read `1 visits ♥1 perk +0c`, all love `shoyu`, and `generateName` spawned two separate cats named `Ume Chop` on Day 1. | Customers have no dialogue, story arcs, shelf gifts, or decor-driven sightings to reward memory or interior decorating. |

### Viewport Audit Evidence (`audit-2026-12-11/metrics.json`)

| Viewport Profile | Inner Screen | Canvas Size | Integer Zoom | Screen Share | Audit Defect Observed |
|---|---|---|---|---|---|
| **Phone Portrait** | `390x844 @3x` | `390x219.375` (`top: 312`) | `0.8125` (`false`) | **26%** | `74%` empty navy; `Skip day` + `+/- zoom` on touch (`phone-portrait--09-shop-cart-service.png`) |
| **Phone Landscape** | `844x390 @3x` | `480x270` (`left: 182`) | `1` (`true`) | **39%** | Desktop keys `SPACE advance V heat 1-6 toppings` shown (`phone-landscape--07-kitchen-toppings.png`) |
| **Tablet Portrait** | `820x1180 @2x` | `480x270` (`top: 455`) | `1` (`true`) | **13%** | Tiny centered stamp surrounded by `87%` dark void |
| **Desktop 1366** | `1366x768 @1x` | `960x540` | `2` (`true`) | **49%** | Windowboxed `50.6%` dead border; HUD edge touches Cart (`desktop-1366--09-shop-cart-service.png`) |
| **Desktop 1920** | `1920x1080 @1x` | `1920x1080` | `4` (`true`) | **100%** | Coach banner overlaps panel headers (`desktop-1920--02-prep-firstrun-coach.png`) |
| **Desktop 2560** | `2560x1440 @1x` | `2400x1350` | `5` (`true`) | **88%** | `12%` static border; sparse Grand Hall floor (`desktop-1920--14-shop-grand-hall.png`) |

**Design mandate:** Keep one persistent shop diorama on screen from boot to bed. Move cooking into live service and turn Prep, Upgrades, Build, Album, and Regulars into lightweight slide-over drawers anchored to physical objects in the room.

---

## 2. The New Core Loop Across Four Time Scales

We replace the five-scene pipeline with **Counter View** (`D1`/`D2`): the dining room, street, and seated cats occupy the upper/center stage, while the player's **Ramen Counter** (simmering broth pots, bobbing noodle basket, 6-bin garnish tray, active order bubbles) anchors the bottom thumb zone in portrait or the lower dock in landscape/desktop.

### Sim Architecture Rule (Deterministic Step Model)
Replace the pre-baked `planService()` timeline with a deterministic tick reducer:
`stepService(serviceState, dtBeats, playerCmds, rng) -> ServiceStepResult`
advancing at `4 beats/sec` (`250ms` sim tick). Arrivals, cooking results, event triggers, and tip pops still depend strictly on `(seed, day, playerCmds)` so replays, bug repros, and headless balance runs stay byte-identical.
- **Chosen option:** Live Counter View + step-based deterministic sim (`stepService`).
- **Rejected alternatives:** (1) Keeping `ServiceScene` separate and adding more clickable coins/greets to `ShopScene`—still forces pre-cooking in a vacuum; (2) Full idle automation from Day 1—removes tactile cooking agency completely.

### Reference Principles Applied (No Copied Assets)
- *Dave the Diver* (sushi bar): 3–6 second micro-actions inside the dining room so food prep and customer reactions share one frame.
- *Good Pizza, Great Pizza*: flavor-driven customer requests and counter assembly rhythm.
- *Animal Restaurant* & *Cats & Soup*: warm single-room bustle, floating tip collection, and cozy staff choreography.
- *Neko Atsume*: specific furniture pieces pulling rare cats into the shop and filling an illustrated Album.
- *Hungry Hearts Diner* & *Coffee Talk*: small, recurring regulars whose stories unfold over late-evening bowls.
- *Stardew Valley*: 28-day seasonal calendar, weather flavor, weekly festival cadence, and non-punishing cozy pacing.

### Four Time-Scale Loop Specification

| Time Scale | Target Length | Player Verbs | Key Decisions | Immediate Feedback | Reward & Schedule |
|---|---|---|---|---|---|
| **Seconds** *(Per-Bowl)* | **3.5–5.5s** solo; **1.5–2.5s** w/ staff | Hold broth ladle, tap/flick noodle basket, tap 1–2 custom toppings, pet cat, tap coin pop | Which order bubble to prioritize (VIP, impatient regular, matching broth); whether to trigger Pep Boost or skim broth | Broth shimmer + steam curl, noodle splash chime, cat ear-perk + `♥`, bowl slide tween, floating `+12c (+4c tip)` | Instant Fish Coins, Flow Meter charge (`+10..+16`), Service Combo step (`1.0x..1.5x`), `+1..2` regular heart sparks |
| **Single Day** *(Session Atom)* | **2.5–3.0 min** *(3 days = ~8–9 min session)* | Pick 1 Morning Special -> flip noren OPEN -> live cook/events/pet -> inspect Evening Ledger -> spend/build in drawer | Morning Special trade-off (high-tip niche vs fast crowd dish); timing Golden Fever; evening spend (decor vs fridge vs staff) | Dawn -> warm dusk -> bright rush lanterns -> Last Call bell -> resting cats under dusk ledger | Daily net profit, Reputation Star gain (`+0.12..+0.28★/day`), `1` Weekly Stamp, Recipe/Album/Regular heart unlocks |
| **7-Day Week** *(Rhythm Arc)* | **7 days** (~18–21 min) | Days 1–5 steady growth -> Day 6 Peddler deal -> Day 7 Matsuri Festival & Stamp cash-out | Save coins for Day 6 Peddler rare garnish/decor? Which Festival Special to feature on Day 7? | Day 6 merchant cart outside door; Day 7 lantern garland, confetti particles, festive synth arrangement | Weekly Stamp Card cash-out: Fish Coin purse (`150–600c`), **+2–5 Golden Whiskers**, guaranteed Rare Visitor sighting |
| **Long Term** *(Meta Arc)* | **28-day seasons** + Post-5★ | Expand 5 tiers, fill 18-recipe Book & 24-cat Album, finish 5 Decor Sets, max 12 Regulars, climb Master Crowns | Match decor sets to target unseen Album cats; balance Cold Fridge/Staff vs Venue Themes; tackle Master trials | Venue grows `5x4` Cart -> `16x10` Grand Hall; seasons shift street palettes & particles; keepsakes fill counter shelf | 5 Shop Tiers, 18 Recipes, 24 Album Cats, 5 Decor Sets, 12 Story Regulars, Master Crowns I–V, `v1.1` Sister Branch prep |

### Single-Day Beat Sheet (Target: 160 Seconds / 2m 40s)

| Beat Window | Clock Time | What Happens on Screen | Target Cadence |
|---|---|---|---|
| **1. Morning Choice** | `0:00 – 0:12` | Pantry auto-restocks silently (`Obaa-nyan` lends 6 free bowls if broke). Chalkboard presents **3 Morning Special cards** + today's weather tag; player picks 1 and taps **Open**. | **1 choice, 2 taps, ~10s** |
| **2. Early Dusk (Lull)** | `0:12 – 0:45` | `2–4` early cats wander in (biased toward returning regulars). Player cooks warm-up bowls, pets regulars, reads morning weather/event cue. | Gentle entry; ~1 bowl every 7–9s |
| **3. Dinner Rush (Peak)** | `0:45 – 1:40` | Arrival rate doubles; Lantern Heat climbs to `100` triggering **Golden Fever (15s)**; `1–2` deck events fire (Critic, Kitten Trio, Commuter Rush). Staff bustle between stoves. | Flow state; ~1 bowl every 3–5s |
| **4. Last Call (Exhale)** | `1:40 – 2:05` | Door lantern dims to *Last Orders*; queue closes cleanly; player finishes seated cats, hears Closing-Time regular story beats, sweeps lingering coin pops. | Warm exhale; optional **Sweep Up** early finish |
| **5. Tally & Evening Spend** | `2:05 – 2:40` | Slide-up Ledger Card displays Profit, Stars, Weekly Stamp, New Unlocks; quick bottom tabs open **Build / Staff / Book / Album** right over the cozy shop. | 15–30s spend, then **Next Morning** |

### Sample Morning Special Cards (Chalkboard Choice)
Each morning deals 3 distinct cards from a tier-aware pool so every day has a mild strategic twist:

| Card Name | Buff | Trade-off / Condition | Best Paired With |
|---|---|---|---| 
| **Umami Broth Day** | `+3c` tip on featured broth bowls | Requires hitting `Tasty+` (`75+`) | Solo Cart / Stall skill days |
| **Hearty Rush Menu** | `+25%` arrival rate all day | Slight bias toward `Impatient` traits | Ramen Bar / Staffed kitchens |
| **Regulars' Reunion** | `+40%` regular return weight; double ♥ sparks | Standard walk-in tips unchanged | Unlocking ♥4 Shelf Keepsakes |
| **Chef's Tasting Flight** | `+15c` bonus after serving `3` different broths | Requires unlocked multi-broth menu | Small Shop+ variety runs |
| **Cozy Slow Night** | `-20%` arrival speed; `100%` Story Beat chance at Last Call | Fewer total bowls served | Days chasing narrative / rare cats |

---

## 3. Cooking Micro-Actions & The Conductor Arc

### 3.1 One-Thumb Counter Cooking (3.5–5.5 Seconds per Bowl)

In Counter View, the oldest active seated order is **auto-targeted** (tapping any cat's order bubble switches priority immediately to a VIP or impatient regular). All cooking controls sit cleanly inside the bottom **38% thumb zone**:

| Step | Touch & Mouse Gesture | Keyboard Mirror | Timing & Target Window | Tactile Feel & Audio/VFX |
|---|---|---|---|---| 
| **1. Ladle Broth** | **Press & hold** the requested broth pot (`Shoyu` / `Miso` / `Tonkotsu` / `Yuzu-Shio`) | Hold `1/2/3/4` or `Space` | Hold **0.8–1.2s**; golden halo tightens around the bowl. Release inside `0.70–1.10s` for `Purr-fect` (`1.0`). Early/late release gives `Good` (`0.75`)—never scorches to zero. | Ladle tips amber/rich broth into the bowl, steam curls rise, simmer pitch climbs to a warm *ding*. |
| **2. Noodle Swish** | **Single tap or flick-up** on the Noodle Basket | Tap `Space` | Basket bobs on a `1.3s` pulse: `Soft` (`0.45–0.65`), `Regular` (`0.60–0.80`), `Firm` (`0.75–0.95`). | Radial steam ring tightens right on the basket sprite (replaces linear `ServiceScene` bar). Crisp *whoosh-drip* + noodle nest plop. |
| **3. Garnish & Slide** | **Tap 1–2 highlighted custom toppings** in the 6-bin tray (recipe defaults auto-cascade into bowl) | Tap `1..6` (or `Q..Y`) | ~`1.0–1.5s`. On the **final required topping**, the bowl auto-slides across the counter to the ordering cat! *(Eliminates redundant `SERVE` tap).* | Each tap *plops* pixel toppings (`chashu`, `egg`, `nori`, `scallion`, `menma`, `corn`, `chili`, `yuzu`). Final tap pops steam + ear-perk! |

- **Chosen option:** Auto-target oldest seated cat + auto-slide bowl on final required topping (`-2` taps per bowl across 500+ bowls), with an optional `Manual Serve Pass` toggle in Settings.
- **Rejected alternatives:** (1) Drag-and-drop every individual ingredient—fiddly on 390px screens and doubles cook time; (2) Keep `SERVE` button mandatory—pure friction once toppings are already checked off.

### 3.2 Skill Expression, Quality Bands & Payout Formula

Step weights keep `cooking.ts` proportions (`broth 0.30`, `noodles 0.45`, `toppings 0.25`), remapped onto a **cozy `60..100` floor**: `quality = Math.round(60 + 40 * weightedScore)`.

| Verdict Band | Quality Score | Base Price Paid | Tip Rate | Renown (`★`) Pre-Scale | Flow Meter | Regular Progress |
|---|---|---|---|---|---|---| 
| **Warm** | `60 – 74` | `100%` | `+5%` (`min 1c`) | `+0.01★` | `+4` | `+1` visit |
| **Tasty** | `75 – 89` | `100%` | `+18%` | `+0.025★` | `+10` | `+1` visit + `+1` heart spark |
| **Purr-fect!** | `90 – 100` | `100%` | `+35%` | `+0.05★` | `+16` | `+2` heart sparks + **Hot Bowl `+2c`** |

**Speed & Combo:** Serving within `6.0s` of a cat sitting grants **Hot & Fresh (+1..3c)** and steps the tip **Service Flow Combo** (`1.0x -> 1.5x` in `+0.05x` steps). A `Warm` bowl steps the combo down by 1 notch (`-0.05x`) rather than snapping back to `1.0x`.

### 3.3 The Conductor Arc: How Staff Automate Stations Over Time

As the shop grows from `2` seats (`Cart`) to `18` seats (`Grand Ramen Hall`), staff cats take over base prep so the player transitions smoothly from doing every step to **conducting, finishing signature VIPs, and triggering Pep Boosts**:

| Tier | Active Staff | What Staff Automate | What the Player Focuses On | Manual Time / Bowl |
|---|---|---|---|---| 
| **Cart** *(2 seats, 1 stove)* | `0` *(solo)* | None | All 3 micro-actions + petting cats + events | `4.0 – 5.5s` |
| **Stall** *(4 seats, 2 stoves)* | `1` *(Momo — Broth)* | Auto-ladles standard orders (`72..92` quality by level) | Noodle Swish + Garnish + VIP orders + events | `2.5 – 3.5s` |
| **Small Shop** *(8 seats, 3 stoves)* | `2` *(+Taro — Noodles)* | Broth + Noodles auto-run on walk-ins | **1-tap Signature Garnish**, VIP custom bowls, Fever timing, petting | `1.5 – 2.2s` |
| **Ramen Bar** *(12 seats, 4 stoves)* | `3–4` *(+Mochi Garnish, +Kiki Host)* | Standard walk-ins complete end-to-end (`78–92` quality); Kiki soothes queue | Conduct! Hand-craft **Gold-Rim VIP & Regular Tickets** for double tips, tap staff for **10s Pep Boosts**, resolve events | `1.0 – 2.0s` *(VIP/Special)* |
| **Grand Ramen Hall** *(18 seats, 6 stoves)* | `5` *(+Pudding Sous)* | Full 6-stove kitchen orchestra runs smoothly | Curate Daily Specials, hand-cook Master/Critic/Festival bowls anytime, conduct Fever, collect keepsakes | Conduct + VIPs |

- **Chosen option:** Staff handle standard walk-ins while **Gold-Rim VIP/Regular tickets** wait for or invite manual owner finishing for bonus tips & story sparks.
- **Rejected alternative:** Locking cooking UI once 3 staff are hired—turns late game back into the passive MVP spectator mode.

---

## 4. In-Day Event Deck, Flow Meter, Weather & VIP Visitors

### 4.1 Flow / Rush Meter ("Lantern Heat")
- **Scale:** `0..100`. Gains `+10` per `Tasty` bowl, `+16` per `Purr-fect` bowl, `+6` per petted cat, `+15` per active event clear. Passive decay `-1.5/s` after `8s` of zero counter activity.
- **Golden Fever (`100` reached):** Runs **15 seconds**. Exterior lanterns flare bright `lanternYellow` (`#ffd86b`), cat dining speed rises `+25%`, all tips pay **`+50%`**, steam puffs double, and staff cats sprout gold headbands. Fires `1–2x` naturally during Dinner Rush.

### 4.2 In-Day Event Deck (18 Seeded Events — `packages/sim/src/events.ts`)

Pacing caps: max **1 event/day in Cart**, **1–2 in Stall–Small Shop**, **2 in Ramen Bar–Grand Hall**, never spawning two high-tempo rush events simultaneously. Deterministic by `(seed, day)`.

| # | Event ID | Name | Trigger Condition | Player Action | Reward / Effect | Frequency | Min Tier |
|---|---|---|---|---|---|---|---| 
| 1 | `warm-drizzle` | **Warm Drizzle** | Dusk rain weather shift | Tap awning once to unfurl or serve hot bowls | `+25%` Miso/Tonkotsu demand, `+2c` cozy broth tip | ~18% days | Cart |
| 2 | `stray-kitten` | **Lost Street Kitten** | Early lull; peeks under noren | Tap kitten & ladle 1 free mini-broth (`0` stock cost) | `+0.10★` renown, Album photo, becomes Regular *Pochi* | ~25% early, 10% later | Cart |
| 3 | `shamisen-busker` | **Alley Musician** | Outside street pavement | Tap cat to toss `5c` tip | Queue cats stay cheerful `40%` longer for `25s` + `+15` Flow | ~12% days | Cart |
| 4 | `granny-basket` | **Obaa-nyan's Harvest** | Neighbour elder sets basket on counter | Tap woven basket once | `+4` free stock + `+10` quality on next `3` bowls | ~14% days | Cart |
| 5 | `super-simmer` | **Golden Broth Simmer** | Pot shimmers when `Flow >= 45` | Hold pot `1.2s` to skim foam | Next `5` bowls gain `+12` quality & double steam | ~16% days | Cart |
| 6 | `lantern-breeze` | **Lantern Breeze** | `2` exterior lanterns flicker dim | Tap dim lanterns to re-light | `+15` Flow + `2` extra passing cats enter | ~14% days | Cart |
| 7 | `midnight-story` | **Closing-Time Confession** | Last Call if any regular `>= 2♥` | Cook `1` unhurried closing bowl | 3-line story vignette + `+1` full heart progress | ~25% when eligible | Cart |
| 8 | `fish-surplus` | **Bonito Market Surplus** | Captain Saba parks crate outside | Tap: buy `10` stock for `15c` (`50%` off) OR take `3` free | Instant savings + `+5` umami quality today | ~12% days | Cart |
| 9 | `sleepy-nap` | **Counter Napper** | Served regular curls up on stool | Tap gently to pat (or let rest `8s`) | `+6..12c` lucky tip + nearby cats gain `+2` mood | ~20% w/ `>=3` regulars | Cart |
| 10 | `gourmet-critic` | **Cat Gazette Critic** | *Sir Pounce-a-Lot* sits w/ notebook | Hand-cook exact order (`>=80` good, `>=92` rave) | `+0.25★` (or `+50c` post-5★) + `+25%` footfall tomorrow | ~18% days (never Day 1) | Stall |
| 11 | `kitten-trio` | **Three Little Kittens** | Siblings order `3` mini Shoyu bowls | Serve all `3` within `25s` | `+18c` triple tip burst + Album snapshot | ~12% days | Stall |
| 12 | `commuter-rush` | **Last-Train Commuters** | Train bell rings; `5–6` cats arrive | Serve `4` bowls before rush clears | `+20c` Rush Purse + `+20` Flow | ~16% days | Stall |
| 13 | `spice-dare` | **Red Chili Dare** | Spice-lover cat asks for extra fire | Double-tap chili oil bin during garnish | `+10c` dare tip + clue toward *Spicy Red Miso* | ~12% days | Small Shop |
| 14 | `lost-collar` | **Forgotten Bell Collar** | Departing regular drops collar by door | Tap collar to hold safely behind counter | Guaranteed visit tomorrow + `+15c` thanks + `+2` heart | ~10% days | Small Shop |
| 15 | `barley-tea-swap` | **Teahouse Pitcher** | Neighbour lends roasted barley tea | Tap pitcher to pour cups for queue | Refreshes waiting cats' mood + `+2c` per seated cat | ~12% days | Small Shop |
| 16 | `maneki-wink` | **Lucky Maneki Wink** | Maneki-Neko (or mascot) glints gold | Tap within `8s` | `+20..40c` coin shower + next walk-in is Rare/Seasonal | ~12% (`2x` w/ statue) | Small Shop |
| 17 | `lantern-parade` | **Matsuri Drum Parade** | Festival float passes (guaranteed Day 7) | Serve `6` bowls during `25s` parade | `+40c` Festival Purse + **+1 Golden Whisker** | Weekly Day 7 + 8% days | Ramen Bar (Day 7 all) |
| 18 | `mayor-inspection` | **Mayor Whiskerton Visit** | Top-hat Tuxedo + `2` aides arrive | Serve signature bowl at `>=85` quality | **District Seal** (`+0.3★` or `+80c` + Mayor portrait) | ~8% days | Ramen Bar |

### 4.3 Weather States & VIP Visitors

| Weather State | Season Bias | Demand Mod | Mechanical Effect | Visual & Audio Cue |
|---|---|---|---|---| 
| **Clear Dusk** | All (`45%`) | `1.0x` | Baseline balanced footfall | Warm lantern pools, soft dust motes |
| **Warm Drizzle** | Spring / Autumn (`25%`) | `0.9x` walk-in | `+30%` regular return rate; `+20%` tips on Miso/Tonkotsu | Diagonal rain streaks, cozy lo-fi rain loop |
| **Petal / Leaf Breeze** | Spring / Autumn (`20%`) | `1.15x` | Faster arrival pulse; `+10%` Flow gain | Drifting sakura petals or amber maple leaves |
| **Starry Frost** | Winter (`40%`), Late Autumn (`15%`) | `1.10x` | `+3c` Hearth Bonus on Miso & Tonkotsu bowls | Soft snow flurries, thick rising steam |

| VIP Visitor | Visual Identity | Preferred Dish | Success Criterion | Reward |
|---|---|---|---|---| 
| **Sir Pounce-a-Lot** | Ragdoll + Monocle + Notebook | Any unlocked + 1 extra | `>=80` good (`+0.15★`), `>=92` rave (`+0.25★`) | Rave Gazette clipping + next-day `+25%` footfall |
| **Captain Saba** | Mackerel Tabby + Rain Hat | Shoyu or Clam & Seaweed Shio | Arrives via *Bonito Surplus* | `50%` off stock crate + `+5` broth quality today |
| **Idol Kitty Mikan** | Ginger + Star Pin + Scarf | Sakura Ebi / Matcha Zaru | Served `Tasty+` (`>=75`) | Summons `2` fan cats immediately + `+12c` autograph tip |
| **Mayor Whiskerton** | Tuxedo + Top Hat | Tonkotsu or Golden Curry | `>=85` quality at Ramen Bar+ | District Seal (`+0.3★` / `+80c`) + Mayor Album card |
| **Master Kuro-sensei** | Black + White Chef Coat | Imperial Nine-Jewel / Special | `>=92` quality at Grand Hall / Post-5★ | `+1` Master Crown progress + `+2` Golden Whiskers |

---

## 5. Cozy Rules: Replacing Fail States and Punishments

| MVP Rule in `packages/sim/src` | 1.0 Cozy Replacement | Why It Works Better |
|---|---|---| 
| `MIN_ACCEPT_QUALITY = 40` -> `"FAILED. Combo reset."` (`cooking.ts:160`, `ServiceScene.ts:337`) | **Floor quality at `60` (`Warm`).** Every bowl pays `100%` `basePrice`; timing only scales bonus tips (`+5%` -> `+35%`). | Removes harsh red failure buzzers while keeping `90+` Purr-fect tips deeply rewarding. |
| `COMPLAINT_REP_PENALTY = 0.04` (`day.ts:37`) lowers stars on `queue`, `sold-out`, `too-slow`, `pricey` | **Reputation never drops (`delta >= 0`).** Full-house overflow prints gently as `"Missed Seats (Full house!)"`—a clear build cue, not a penalty. | Eliminates loss-aversion dread; stars strictly measure upward progress. |
| Red patience bar (`0xe5533d` in `apps/game/src/shop/interact.ts:248`) + `"Lost"` HUD count + `GREET_BUDGET_BY_TIER` | **Yawn / Teacup Bubble.** After `25s` waiting, a cat yawns; tap to pour tea/pet (unlimited uses, `12s` cooldown/cat). If seats stay full, cat waves `"See you tomorrow!"`. | Delivers Pillar 2 (*"gets sleepy and wanders off"*) and deletes arbitrary `No greets left` locks. |
| Modal broke deadlock (`pantryOffer` / `'Buy some stock first'` in `PrepScene.ts:166`) | **Silent Obaa-nyan Auto-Pantry.** Morning auto-restocks up to cap; if broke, neighbour spots `6` free bowls automatically with a warm note. | Zero blocked clicks or frustrating `'can-afford'` error toasts. |
| `Skip day` & `x1..x16` speed (`ShopScene.ts:60,241`, `hudView.ts:56`) | **Cut `Skip day` and `x4..x16`.** Provide `1x` (default) + `1.5x` brisk mode + post-Last-Call **Sweep Up** button. | Keeps service as active 2-minute play; `16x` breaks live touch micro-actions. |

---

## 6. Meta Systems & Concrete Data Tables

### 6.1 Recipe Book, Broth × Noodle Matrix & Toppings (18 Recipes + 8 Toppings at 1.0)
Expand `recipes.ts` from `3` recipes / `6` toppings to **18 recipes** (`4 Broths × 3 Noodle Styles = 12 Core Bowls` + `6 Signature/Seasonal Specials`) and **8 toppings** (`chashu`, `egg`, `nori`, `scallion`, `menma`, `corn` + `chili` and `yuzu`). Discovering a recipe via a cat's request or seasonal event awards its illustrated Recipe Book page + a **`+15c` First-Discovery Stamp**.

| # | Recipe Name | Broth | Noodle Style | Base Price | Base Cost | Unlock / Discovery Trigger | Tier / Season |
|---|---|---|---:|---:|---:|---|---| 
| 1 | **Shoyu Classic** | Shoyu | Classic | `8c` | `3c` | Starting recipe (Day 1) | Cart / All |
| 2 | **Negi Shoyu** *(Scallion Burst)* | Shoyu | Thin Firm | `9c` | `3c` | Serve `5` Shoyu bowls (`Warm+`) | Cart / All |
| 3 | **Tamago Shoyu** | Shoyu | Classic | `10c` | `4c` | Day 2 Customer Request (Extra Egg) | Cart / All |
| 4 | **Miso Comfort** | Miso | Thick Wave | `11c` | `4c` | `0.5★` + `50c` (Stall unlock, Day 3) | Stall / All |
| 5 | **Hokkaido Butter-Corn Miso** | Miso | Thick Wave | `12c` | `4c` | Corn request during Warm Drizzle | Stall / All |
| 6 | **Spicy Red Miso** | Miso | Classic | `13c` | `5c` | Complete *Red Chili Dare* event (#13) | Small Shop / All |
| 7 | **Yuzu Shio Clear** | Yuzu-Shio | Thin Firm | `12c` | `4c` | `1.5★` + `110c` (or Spring Day 6) | Stall / Spring+ |
| 8 | **Clam & Seaweed Shio** | Yuzu-Shio | Thin Firm | `13c` | `5c` | Captain Saba *Bonito Surplus* (#8) | Small Shop / All |
| 9 | **Tonkotsu Rich** | Tonkotsu | Thin Firm | `14c` | `5c` | `2.0★` + `160c` | Small Shop / All |
| 10 | **Chashu Deluxe Tonkotsu** | Tonkotsu | Classic | `16c` | `6c` | Reach `Tonkotsu Mastery L2` | Small Shop / All |
| 11 | **Black Garlic Tonkotsu** | Tonkotsu | Thick Wave | `17c` | `6c` | Serve a Night-Owl after Last Call | Ramen Bar / All |
| 12 | **Thick-Cut Tsukemen** | Shoyu | Thick Wave | `15c` | `5c` | `3.0★` + `260c` (Dipping style) | Ramen Bar / All |
| 13 | **Sakura Ebi Pink Ramen** *(Special)* | Yuzu-Shio | Thin Firm | `15c` | `5c` | Spring Matsuri (Day 7) or Sakura Bonsai | Spring / All tiers |
| 14 | **Chilled Matcha Zaru** *(Special)* | Yuzu-Shio | Thin Firm | `16c` | `5c` | Summer Week 2 / Peddler deal | Summer / All tiers |
| 15 | **Tsukimi Moon-Egg Bowl** *(Special)* | Shoyu | Classic | `17c` | `5c` | Autumn Week 3 / Harvest event | Autumn / All tiers |
| 16 | **Snow-Night Yuzu Tonkotsu** *(Special)* | Tonkotsu | Thick Wave | `19c` | `6c` | Winter Week 4 / Frosty Night | Winter / All tiers |
| 17 | **Midnight Golden Curry** *(Special)* | Miso | Thick Wave | `18c` | `6c` | `4.0★` + `420c` (Mayor Whiskerton hint) | Ramen Bar / All |
| 18 | **Imperial Nine-Jewel Bowl** *(Special)* | Tonkotsu | Thick Wave | `24c` | `7c` | `4.8★` + `850c` (Master Kuro-sensei trial) | Grand Hall / All |

**8 Garnish Toppings (6-bin smart counter tray prioritizes today's menu + requests):**
`nori` (`+1c`), `scallion` (`+1c`), `corn` (`+1c`), `egg` (`+2c`), `menma` (`+2c`), `chashu` (`+3c`), `chili` (`+2c`, unlocked Small Shop), `yuzu` (`+2c`, unlocked Stall/Spring).

### 6.2 Cat Album & Decor-Attracted Visitors (24 Collectible Cats at 1.0)
Unseen entries appear as cozy silhouettes with 1-line decor clues (*Neko Atsume* pull mechanic). Each placed matching decor item adds a **`3x` spawn weight** (non-stacking) plus a **5-day pity guard** so collectors never suffer RNG droughts:

| # | Cat Entry | Category | Attraction Rule / Trigger | Favorite Bowl |
|---|---|---|---|---| 
| 1–5 | *Tabby, Calico, Siamese, Ginger, Tuxedo* | Everyday (Starter) | Walk-in pool from Cart Day 1 | Shoyu / Miso |
| 6–12 | *Ragdoll, Tortoiseshell, Scottish Fold, Russian Blue, Cow-Cat, Cream Bobtail, Black Velvet* | Everyday (Expanded) | Unlock across Stall -> Ramen Bar demand tiers | Miso / Tonkotsu / Shio |
| 13 | **Koi-Spot Calico** | Decor-Attracted | **Koi Tank** placed on shop floor | Clam & Seaweed Shio |
| 14 | **Lucky Gold Bobtail** | Decor-Attracted | **Maneki-Neko** placed | Tamago Shoyu |
| 15 | **Blossom Munchkin** | Decor-Attracted | **Sakura Bonsai** placed | Sakura Ebi Pink Ramen |
| 16 | **Lo-Fi Maine Coon** | Decor-Attracted | **Lo-Fi Radio** placed | Black Garlic Tonkotsu |
| 17 | **Warm Hearth Persian** | Decor-Attracted | **Kotatsu Booth** placed | Snow-Night Yuzu Tonkotsu |
| 18 | **Lantern Flame Lynx** | Decor-Attracted | **3+ Paper Lanterns** placed | Spicy Red Miso |
| 19–24 | *Sir Pounce-a-Lot, Capt. Saba, Idol Mikan, Mayor Whiskerton, Kitsune-Cat, Master Kuro-sensei* | VIP & Seasonal | Events #8, #10, #17, #18 & Seasonal Festivals | Signature VIP Orders |

### 6.3 Story Regulars & 5-Heart Friendship Arcs (12 Curated Regulars)
Fix the duplicate-name defect seen in `desktop-1920--12-regulars.png` (`Ume Chop` twice) by pinning the first **12 regulars** to handcrafted profiles before procedural `generateName` activates for customer #13+:

| Heart Rank | Visits Required | Story & Mechanical Reward |
|---|---|---| 
| **♥1 Acquaintance** | `1` | Name, breed & favorite broth logged in Album |
| **♥2 Familiar Face** | `3` | **Story Beat 1** (2-line counter vignette) + `+1c` flat tip perk |
| **♥3 Counter Friend** | `6` | Reveals favorite custom topping + `+2c` tip + `+1` Word-of-Mouth |
| **♥4 Best Regular** | `10` | **Story Beat 2** + gifts a visible **Counter Shelf Keepsake** behind bar! |
| **♥5 Soulmate Patron** | `15` | **Story Climax** + Gold Album Frame + `+3c` tip + **+1 Golden Whisker** + weekly gift crate |

| # | Regular Name | Breed / Coat | Fav Recipe | ♥2 Story Hook | ♥4 Counter Shelf Keepsake |
|---|---|---|---|---|---| 
| 1 | **Miso Paw** | Ginger / Tabby | Shoyu | Apprentice fish-post courier learning district alleys | Brass Delivery Bell |
| 2 | **Ume Noodle** | Siamese / White | Shoyu | Night-shift baker trading warm loaves for broth | Tiny Flour Scoop |
| 3 | **Tama Whisker** | Tuxedo / Black | Miso | Last-train conductor unwinding after final whistle | Copper Train Whistle |
| 4 | **Sakura Purr** | White + Bow | Yuzu-Shio | Corner florist trimming evening cherry sprigs | Pressed Petal Jar |
| 5 | **Wasabi Tail** | Ragdoll / Grey | Spicy Red Miso | Local food zine illustrator sketching steaming bowls | Charcoal Sketchbook |
| 6 | **Bento** | Tabby / Orange | Tonkotsu | Retired carpenter who framed your starter Cart | Carved Chopstick Rest |
| 7 | **Kiki Steam** | Black / Velvet | Shoyu | Paper-lantern craftsman admiring your eaves | Mini Origami Lantern |
| 8 | **Yuzu Fur** | Cream / Bobtail | Yuzu-Shio | Teahouse apprentice studying citrus & umami | Celadon Tea Whisk |
| 9 | **Ponzu Bean** | Calico | Miso | Quiet bookshop clerk hunting late-night comfort | Stamped Paper Bookmark |
| 10 | **Sora** | Grey / Russian | Tonkotsu | Night-shift clinic nurse needing quiet warmth | Knit Mug Coaster |
| 11 | **Hana** | Sakura / White | Sakura Ebi | Shrine caretaker sweeping dawn blossoms | Vermilion Omamori Charm |
| 12 | **Pochi** | Kitten / Tabby | Negi Shoyu | Stray kitten rescued in Event #2, now grown! | Tiny Red Yarn Ball |

### 6.4 Staff Cats & Personalities (5 Staff — `L1..L5` Curve)
Keep `STAFF_NAMES = ['Momo', 'Taro', 'Mochi', 'Kiki', 'Pudding']` (`progression.ts:80`). Every hire gains `2` stations at `L3+` (`staff.ts:24`), upgrades cost `40 * level` (`40/80/120/160c`), base automated quality scales **`72 / 77 / 82 / 87 / 92`**, and daily wages scale **`15 / 22 / 30 / 38 / 46c`**:

| Name | Visual Look | Primary Station | Passive Trait | Active 1-Tap Pep Boost (10s) |
|---|---|---|---|---| 
| **Momo** | Grey + Scarf | **Broth Pot** | *Steady Flame*: `+5` broth quality on Drizzle/Frost | **Rolling Boil**: Auto-ladles at `92` quality |
| **Taro** | Tabby + Apron | **Noodle Boiler** | *Quick Paws*: `-20%` noodle boil cycle | **Lightning Shake**: Instant drain on next `4` bowls |
| **Mochi** | Calico + Ribbon | **Garnish Pass** | *Neat Whiskers*: Auto-nails defaults + 1 custom topping | **Chef's Flair**: `+3c` plating tip per bowl |
| **Kiki** | Tuxedo + Bowtie | **Dining Floor** | *Warm Host*: Auto-pours tea for sleepy queue | **Purr Chorus**: `+20` Flow + calms whole queue |
| **Pudding** | Cream + Chef Hat | **All-Rounder Sous** | *Double Whisk*: Covers `2` busy stations at `L3+` | **Full Harmony**: All stations `+20%` speed |

### 6.5 Decor Sets (18 Furniture Pieces, 5 Sets) & 4 Venue Themes
Keep all 12 `catalog.ts` items (`stool`, `table`, `counter`, `stove`, `lantern`, `plant`, `bar-counter`, `booth`, `big-pot`, `menu-board`, `koi-tank`, `maneki-neko`), adding 6 pieces (`noren-banner`, `sakura-bonsai`, `kotatsu-booth`, `lofi-radio`, `lantern-garland`, `chalkboard-easel`). `APPEAL_COUNT_CAP = 3` (`catalog.ts:116`) stays enforced so duplicate stool spam never beats curated sets.

| Decor Set | Pieces (Cost) | 2-Piece Bonus | Full Set Bonus |
|---|---|---|---|
| **Lantern Izakaya** | Lantern (`30c`), Bar Counter (`30c`), Menu Board (`25c`), Noren Banner (`45c`) | `+10%` evening tips | `+25%` Golden Fever duration |
| **Zen Garden** | Plant (`15c`), Koi Tank (`90c`), Sakura Bonsai (`75c`), Stone Basin (`55c`) | `+20%` queue mood | `2x` Rare Decor Cat spawn weight |
| **Comfort Hearth** | Booth (`55c`), Big Pot (`70c`), Kotatsu Booth (`110c`), Lantern Garland (`65c`) | `+2` appeal demand | `+2c` tip on Drizzle/Frost nights |
| **Lucky Corner** | Maneki-Neko (`60c`), Chalkboard Easel (`40c`), Gold Bell (`85c`) | `+15%` tip pop value | `2x` *Lucky Maneki Wink* frequency |
| **Lo-Fi Lounge** | Lo-Fi Radio (`95c`), Stool (`20c`), Table (`35c`) | `+15%` regular return rate | Vinyl crackle layer + Night-Owl `+2c` |

**4 Venue Remodel Themes (late-game coin sinks):** *Warm Cedar* (`250c`, Stall+), *Sakura Teahouse* (`650c`, Small Shop+), *Midnight Izakaya* (`1,500c`, Ramen Bar+), *Golden Lantern Hall* (`3,500c`, Grand Hall).

### 6.6 Goals, Weekly Stamp Card & 28-Day 4-Season Calendar
- **Daily Chalkboard Orders (`3/day`):** Quick micro-goals (`15–35c`, e.g., *"Serve 3 Miso bowls"*, *"Pet 2 regulars"*, *"Trigger Golden Fever"*).
- **20 Tier Milestones (`4/tier`):** Replace the 15 static `GOALS` in `goals.ts`—guiding decor sets, recipe discovery, regular hearts, and tier expansion:

| Tier | Milestone 1 | Milestone 2 | Milestone 3 | Milestone 4 |
|---|---|---|---|---| 
| **Cart** | Serve `5` bowls in a day (`+15c`) | Discover `Tamago Shoyu` (`+20c`) | Place `1` decor piece (`+15c`) | Reach `0.5★` (`+25c`) |
| **Stall** | Hire Momo (`+25c`) | Serve *Sir Pounce-a-Lot* (`+35c`) | Trigger `Golden Fever` (`+30c`) | Reach `1.8★` (`+40c`, `+1w`) |
| **Small Shop** | Complete any `2pc` Decor Set (`+50c`) | Meet `10` Album cats (`+60c`) | Unlock a ♥4 Shelf Keepsake (`+75c`) | Reach `3.3★` (`+90c`, `+1w`) |
| **Ramen Bar** | Hire `3` staff cats (`+100c`) | Serve `10` Purr-fect bowls in a day (`+120c`) | Earn Mayor's District Seal (`+150c`) | Reach `4.5★` (`+200c`, `+2w`) |
| **Grand Hall** | Unlock `15+` recipes (`+250c`) | Complete a `4pc` Decor Set (`+300c`) | Reach `♥5` with `3` regulars (`+350c`) | Reach `5.0★` Grand Opening (`+500c`, `+3w`) |

- **7-Day Weekly Stamp Card (`Days 1..7`):** Opening each service stamps the card; **Day 6** introduces the **Night Peddler Cart**, and **Day 7** hosts the **Matsuri Festival** (`+35%` footfall, Drum Parade event #17):

| Card Slot | Day Beat | Guaranteed Bonus / Payout |
|---|---|---| 
| **Stamps 1–2** | Mon–Tue | Warm-up days (`+15c` bonus on Stamp 2) |
| **Stamp 3** | Wed | Mid-week ingredient bundle (`+5` free stock bowls) |
| **Stamps 4–5** | Thu–Fri | `+10%` Regular return boost + `+30c` Stamp 5 purse |
| **Stamp 6** | **Peddler Eve** | Night Peddler parks outside selling `1` discounted rare garnish/decor piece |
| **Stamp 7** | **Matsuri Day** | Festival service + Stamp Cash-out: **`150–600c`** (scales by tier) + **`2–5` Golden Whiskers** + Rare Visitor |

- **28-Day 4-Season Calendar:**

| Week | Season | Ambient VFX & Street | Featured Seasonal Special | Day-7 Festival |
|---|---|---|---|---| 
| **Days 1–7** | **Spring** *(Sakura)* | Falling cherry petals | *Sakura Ebi Pink Ramen* | Blossom Matsuri |
| **Days 8–14** | **Summer** *(Firefly)* | Golden fireflies, warm mist | *Chilled Matcha Zaru* | Summer Night Market |
| **Days 15–21** | **Autumn** *(Tsukimi)* | Amber maple leaves | *Tsukimi Moon-Egg Bowl* | Harvest Moon Festival |
| **Days 22–28** | **Winter** *(Frost)* | Soft snow flurries, thick steam | *Snow-Night Yuzu Tonkotsu* | New Year Grand Matsuri |

*Year 2 (`Day 29+`) wraps seamlessly back to Spring while keeping all Album, Recipe, Regular, and Crown progress.*

### 6.7 Post-5-Star Endgame (Fixing the Day-12 F3 Ceiling)
Reaching `5.0★` in `Grand Ramen Hall` triggers **Grand Opening** (~Day 24–26), then converts excess star renown into **Master Crown Ranks (`I -> V`)** (`400` Renown points per rank). Optional prestige (**Open a Sister Branch** in *Harbor Pier* or *Mountain Onsen*) is scoped cleanly to `v1.1`.

| Master Rank | Renown Needed | Coin Sink / Renovation Unlocked | Reward |
|---|---|---|---|
| **Crown I** | `400` | *Midnight Izakaya* / *Golden Hall* theme prep | Gold Noren border + `+1w` |
| **Crown II** | `800` | Master Kuro-sensei Trial #1 (*Imperial Bowl*) | Counter Trophy + `+1w` |
| **Crown III** | `1,200` | VIP Tasting Counter (`850c` decor upgrade) | Guaranteed VIP every 2nd day + `+2w` |
| **Crown IV** | `1,600` | Seasonal Chef Jacket (`3w` or `1,800c`) | `+10%` Festival & Fever tips + `+2w` |
| **Crown V** | `2,000` | **Grand Master Ramen Plaque** (`3,500c`) | Crown V Banner + `v1.1` Branch Priority badge + `+3w` |

---

## 7. Economy & Balance Plan (Days 1–30 Curve)

### 7.1 Currencies & Closing the 10,252c Surplus
- **Fish Coins (`c`):** Primary currency earned from bowls, tips, events, and goals. Raising 30-day coin sinks from **`~6,440c`** (MVP upgrades + capacity) to **`~42,500c`** eliminates the unspent coin mountain:
  - Tier expansions (`balance.ts` -> 1.0): `90c + 260c + 1,100c + 5,500c = 6,950c`
  - 18 Recipe unlocks & research: `~2,800c`
  - Cold-Fridge Pantry upgrades (`40 -> 60 -> 80 -> 110 -> 150` capacity): `120c + 350c + 850c + 2,000c = 3,320c`
  - Kitchen equipment (`knives`, `burner`, `signboard`, L1–L4): `~3,600c`
  - Staff hires (`60/120/200/320/500c` = `1,200c`) + `L1..L5` training (`5 × 400c` = `2,000c`) + Pep unlocks (`~1,200c`): `~4,400c`
  - 5 Decor Sets (`18` pieces) + 4 Venue Remodel Themes (`250/650/1,500/3,500c`): `~9,500c`
  - Weekly Peddler rare deals, Festival Sponsorships & Master Crown renovations: `~12,000c`
- **Reputation Stars (`★`):** Reduce `REPUTATION_SCALE` from `2.5` (`day.ts:36`) to **`0.85`** (with `0.6x` soft diminishing scale above `3.0★`), paired with Critic/Festival milestones—landing `5.0★` squarely on **Days 24–26**.
- **Golden Whiskers (`w`):** Earned strictly through Weekly Festivals (`2–5w`), Regular ♥5 gifts (`1w`), and Tier Milestones (`2w`). Buys **Cosmetics Only** (chef hats, noren fabrics, street lamps—zero stats).

### 7.2 MVP vs 1.0 Balance Knobs Delta

| Knob (`balance.ts` / `day.ts` / `progression.ts`) | Current MVP Value | Proposed 1.0 Value | Why Changed |
|---|---|---|---| 
| `TIER_UNLOCK` coins (`cart..hall`) | `0 / 80 / 180 / 900 / 5500` | `0 / 90 / 260 / 1100 / 5500` | Gives Stall & Small Shop room to earn Decor Sets before leaping tiers |
| `TIER_UNLOCK` stars (`cart..hall`) | `0 / 0.5 / 2 / 3.5 / 5` | `0 / 0.5 / 1.8 / 3.3 / 4.5` | Unlocks Grand Hall slightly ahead of `5.0★` Grand Opening (~Day 25) |
| `REPUTATION_SCALE` (`day.ts:36`) | `2.5` (hits 5★ on Day 12) | `0.85` (soft `0.6x` >3★) | Stretches star progression cleanly across Days 1–25 |
| `STOCK_CAP_BY_TIER` | `40 / 40 / 40 / 60 / 90` | `40 / 60 / 80 / 110 / 150` *(via Cold Fridge)* | Auto-restock + purchasable capacity removes manual `Buy 5/10/Fill` |
| `STAFF_HIRE_COST` | `60c` flat (`300c` total) | `60 / 120 / 200 / 320 / 500c` | Aligns automation milestones with mid/late-game income |

### 7.3 Per-Tier Unit Economics & Unlock Cadence (Days 1–30)

| Tier | Target Days | Grid | Seats / Stoves | Pantry *(Fridge)* | Staff | Mean Served | Mean Bowl | Est. Takings / Day |
|---|---|---|---|---|---|---|---|---| 
| **Cart** | `1–2` | `5x4` | `2 / 1` | `40` | `0` | `6–8` | `8–10c` | `60–85c` |
| **Stall** | `3–6` | `7x5` | `4 / 2` | `40–60` | `1` | `11–14` | `11–14c` | `145–245c` |
| **Small Shop** | `7–12` | `10x7` | `8 / 3` | `60–80` | `2–3` | `22–26` | `15–19c` | `400–650c` |
| **Ramen Bar** | `13–21` | `13x8` | `12 / 4` | `80–110` | `4` | `36–42` | `19–24c` | `800–1,200c` |
| **Grand Hall** | `22–30+` | `16x10` | `18 / 6` | `110–150` | `5` | `52–60` | `25–32c` | `1,650–2,500c` |

**Something New Every Day (Days 1–14) & Full 30-Day Schedule:**

| Day | Tier (Target) | Season | New Unlock / Event / Story Beat | Stars | Est. Takings |
|---|---|---|---|---|---|
| **1** | **Cart** | Spring | Counter FTUE, **Shoyu Classic**, first `3` Regulars, **Lost Street Kitten** event (#2), First Goal (`+15c`) | `0.2★` | `55–70c` |
| **2** | Cart | Spring | **Tamago Shoyu** (Extra Egg request), **Lantern/Plant** drag-build, **Miso Paw ♥2** story vignette | `0.45★` | `65–85c` |
| **3** | **Stall** *(90c, 0.5★)* | Spring | **Stall Expansion** (`4` seats), **Miso Comfort**, **Hire Momo** (Broth cat, `60c`) | `0.8★` | `140–185c` |
| **4** | Stall | Spring | **Cat Gazette Critic** (*Sir Pounce-a-Lot*), **Hokkaido Butter-Corn Miso**, **Cold Fridge L1** | `1.1★` | `170–215c` |
| **5** | Stall | Spring | **Three Little Kittens** event (#11), **Sharp Knives L1**, first **2pc Lantern Izakaya** bonus | `1.4★` | `195–240c` |
| **6** | Stall | Spring | **Night Peddler Cart**, **Yuzu Shio Clear** unlocked, **Last-Train Commuters** rush | `1.75★` | `220–270c` |
| **7** | **Small Shop** *(260c, 1.8★)* | **Spring Matsuri** | **Small Shop** (`8` seats), **Weekly Stamp Cash-out**, **Sakura Ebi Pink Ramen** | `2.1★` | `390–470c` |
| **8** | Small Shop | Summer | **Summer Season Shift** (fireflies), **Hire Taro** (`120c`, auto-noodles!), **Tonkotsu Rich** | `2.35★` | `430–520c` |
| **9** | Small Shop | Summer | **Red Chili Dare** -> **Spicy Red Miso**, **Regular ♥3** custom toppings & WoM | `2.6★` | `460–560c` |
| **10** | Small Shop | Summer | **Chilled Matcha Zaru**, **Decor Cat #1 (Koi Tank -> Koi-Spot Calico)** | `2.85★` | `490–600c` |
| **11** | Small Shop | Summer | **Chashu Deluxe Tonkotsu**, **Forgotten Collar** & **Barley Tea**, **Hire Kiki** (`200c`) | `3.1★` | `530–640c` |
| **12** | Small Shop | Summer | **Lucky Maneki Wink** event, **Venue Theme #1 (Warm Cedar)**, first **Regular ♥4 Shelf Keepsake** | `3.3★` | `570–680c` |
| **13** | **Ramen Bar** *(1100c, 3.3★)* | Summer | **Ramen Bar** (`12` seats), **Hire Mochi** (`320c`, auto-garnish!), **Thick-Cut Tsukemen** | `3.55★` | `790–940c` |
| **14** | Ramen Bar | **Summer Matsuri** | **Day-14 Night Market Festival**, **Black Garlic Tonkotsu**, **Whisker Cosmetic Pack #2** | `3.75★` | `980–1,150c` |
| **15–21** | Ramen Bar | **Autumn** *(Tsukimi)* | Maple breeze weather, **Mayor Whiskerton**, **Midnight Curry**, **Tsukimi Moon-Egg**, **Regulars ♥5**, **4pc Zen/Hearth Sets**, **Autumn Festival (Day 21)** | `3.8->4.6★` | `880–1,250c` |
| **22–25** | **Grand Hall** *(5500c, 4.5★)* | **Winter** *(Snow)* | **Grand Ramen Hall** (`18` seats), **Hire Pudding** (`500c`), **Imperial Nine-Jewel**, **5.0★ Grand Opening (~Day 25)** | `4.6->5.0★` | `1,650–2,200c` |
| **26–30** | Grand Hall | **Winter Matsuri** | **Master Crown Ranks I–II**, **Master Kuro-sensei Trials**, **Day-28 Winter Matsuri**, **Branch Fund prep** | `5.0★+CI–II` | `2,000–2,600c` |

### 7.4 Pinning the Curve with Interactive Policies (`autopilotPolicy.ts` & `balance.test.ts`)
Because `stepService` is deterministic on `(seed, day, playerCmds)`, `autopilotRun` feeds simulated inputs across all 8 canonical seeds (`[1, 2, 3, 42, 99, 1337, 2024, 7777]` in `balance.test.ts:11`) under three policies:
- `chillPolicy`: late inputs (`quality ~68`), clears 60% of events -> proves **0 broke lockouts, 0 negative star deltas**.
- `autopilotPolicy`: reference player (`quality ~84`, clears 75% of events, upgrades Cold Fridge + Furnishings before tier saving) -> pins `Stall 2–4`, `Small Shop 6–8`, `Ramen Bar 12–15`, `Grand Hall 20–25`, **`5.0★` >= Day 20**, Day-30 unspent coins **`< 25%` of `lifetimeEarned`**, and `>= 1.3x` takings jump per tier.
- `masterPolicy`: `quality ~96`, clears 100% of events -> reaches Grand Hall 2–3 days ahead without breaking sinks.

---

## 8. What to Cut or Simplify from the MVP

| MVP Feature / UI | Current File / Symbol | Action | Why |
|---|---|---|---|
| **Pre-service `ServiceScene` kitchen** | `apps/game/src/service/ServiceScene.ts` | **Cut** as separate scene; move into live `CounterView` | Couples cooking to live cat reactions and kills passive 30s service playback. |
| **Per-recipe `-`/`+` price steppers** | `prep.ts` (`adjustPrice`), `PrepScene.ts:209` | **Cut** completely | ~12 CSS px mobile buttons (`phone-portrait--03-prep.png`), dull tuning, and `pricey` complaints conflict with Cozy rules. |
| **Manual `Buy 5 / 10 / Fill` stock** | `prep.ts` (`buyStock`), `PrepScene.ts:119` | **Replace** with automatic restock + Cold Fridge upgrades | Eliminates Grand Hall sell-out traps (`F1`) and tedious daily refill clicking. |
| **Per-recipe `On/Off` menu toggles** | `prep.ts` (`toggleMenu`), `PrepScene.ts:193` | **Cut**; replace with 1 **Morning Special** pick | Toggling dishes off was strictly suboptimal (`autopilotPrep` always switches all on). |
| **Daily greet caps (`MAX_GREETS_PER_CAT = 1`)** | `packages/sim/src/interact.ts:6,14` | **Cut** budget limit; keep `12s` per-cat cooldown | Never tell a player `"No greets left"` in a cozy cat game. |
| **`Skip day` & `x4/x8/x16` speeds** | `ShopScene.ts:60,241`, `hudView.ts:56` | **Cut** `Skip day` & `>1.5x` speed; keep `1x / 1.5x` + `Sweep Up` | Service is active 2m gameplay; `8x/16x` breaks live touch micro-actions. |
| **Full-screen `Prep`, `Upgrades`, `Regulars`** | `apps/game/src/meta/*` | **Convert** to slide-over drawers over the live Shop | Keeps the shop room visible 100% of the time (Pillar 1). |
| **Early procedural name clones** | `packages/sim/src/regulars.ts:79` | **Defer** `generateName` until after `12` curated cats | Prevents duplicate `Ume Chop` clones on Day 1–2 (`desktop-1920--12-regulars.png`). |
| **Overlapping coach banners & key hints** | `coach.ts:264`, `hudView.ts:71`, `ServiceScene.ts` | **Replace** with world-object pulses & touch-pure prompts | Fixes banner clipping (`desktop-1920--02-prep-firstrun-coach.png`) and `SPACE/arrows` on phones. |

---

## 9. First-Time User Experience (First 5 Minutes, Beat by Beat)

| Time | What the Player Sees & Does | Design Outcome |
|---|---|---| 
| **0:00 – 0:25** | Title floats transparently over the live, lantern-lit Cart in dusk (steam rising, chef tabby blinking). Tap **"Open Cart"** -> camera glides smoothly into Counter View with zero screen cut. | Immediate place-sense; under 3s from load to warm living room. |
| **0:25 – 0:55** | **Miso Paw** sits on Stool 1 with a `[Shoyu]` bubble. Soft glow pulses on Shoyu ladle (**"Hold -> Release"**), Noodle Basket (**"Flick/Tap"**), and Scallion bin (**"Tap"**). Bowl slides automatically! Miso Paw purrs (`♥`), `+8c` + glowing `+3c` tip coin pops on wood. | First reward in **<= 35s**, taught purely by glowing world affordances (zero modal boxes). |
| **0:55 – 2:15** | `4` more walk-ins arrive gently. Cat #3 asks for extra **Soft Egg** (teaches 2-tap custom garnish). At `1:35`, **Lost Street Kitten** (*Pochi*) peeks under the noren -> tap to feed free broth -> `+0.10★` & first Album snapshot! | Introduces custom orders + first surprise event cleanly in Day 1. |
| **2:15 – 3:00** | Last Call bell chimes. Slide-up Evening Ledger shows **5 served, +46c profit, 3 Regulars, First Goal (`+15c`)**. Pulsing badge on **Build** opens 3-card tray -> drag a **Plant (`15c`)** onto the Cart floor; Appeal sparkles immediately. | Player customizes their physical shop within 3 minutes. |
| **3:00 – 5:00** | Day 2 Morning Chalkboard pops 3 simple **Special** cards (*Tamago Shoyu +2c* vs *Cozy Broth +10 Flow*). Flip **OPEN**; **Miso Paw** returns with `♥2` dialogue (*"Warm broth hits the spot, chef!"*). | Full loop clicks inside 5 minutes without a single text tutorial wall. |

---

## 10. Fun Acceptance Tests (Scripted & Human QA Gates)

| Gate ID | Metric / Rule | Pass Criterion | Verification Method |
|---|---|---|---|
| **FUN-1** | **Actions Per Minute (APM)** during live service | `12–24` meaningful inputs/min in Cart/Stall; `15–28` in Small Shop–Grand Hall | Playwright counter logger across Days 1, 5, 14 |
| **FUN-2** | **Max Idle Dead-Air** during active service | `<= 6.0s` max gap with zero active order, coin pop, pettable cat, or event | Playwright frame poll asserting affordance count `>= 1` |
| **FUN-3** | **Time to First Reward** on fresh save | `<= 35s` from clicking *Open Cart* to first coin pop + `♥` reaction | Scripted FTUE Playwright timer (`e2e/ftue.spec.ts`) |
| **FUN-4** | **New-Thing Cadence (Days 1–14)** | `14/14` days unlock a recipe, cat entry, regular beat, event, milestone, or tier | Headless sim assertion on `DayReport.unlocks` + discovery log |
| **FUN-5** | **Cozy Floor & Zero Soft-Lock** | `0` failed bowls, `0` negative reputation deltas, `0` broke lockouts under `chillPolicy` (`30d × 8` seeds) | `skrun -- npm test` (`balance.test.ts`) |
| **FUN-6** | **30-Day Economy & Star Curve** | Tiers hit `Stall 2–4`, `Small Shop 6–8`, `Ramen Bar 12–15`, `Grand Hall 20–25`; `5.0★` >= Day 20; Day-30 unspent coins `< 25%` of `lifetimeEarned` | `skrun -- npm run sim:headless` & `balance.test.ts` |
| **FUN-7** | **Full-Bleed & Touch Purity** | Canvas fills `100%` viewport (`0` navy letterbox on phones); `0` keyboard strings (`SPACE`, `arrows`, `V`) on touch profiles; counter targets `>= 44x44` CSS px | `audit-capture.mjs` across all 6 viewports |

---

## 11. Scope Tiers: Vertical Slice -> 1.0 -> Post-1.0

| Feature Area | Vertical Slice *(Cart Only, Days 1–3)* | 1.0 Graduation *(All 5 Tiers, 28-Day Loop)* | Post-1.0 *(`v1.1+`)* |
|---|---|---|---|
| **Shop & Tiers** | Cart only (`5x4`) + Counter View | All 5 tiers (`Cart` -> `Grand Ramen Hall`) + 4 Venue Themes | Sister Branch Districts (*Harbor Pier*, *Onsen*) |
| **Cooking & Staff** | 3-beat manual counter cooking; 0 staff | Full Conductor Arc w/ 5 named Staff Cats + Pep Boosts | Custom Broth Blending Lab |
| **Recipes & Toppings** | 2 recipes (`Shoyu`, `Tamago Shoyu`) + 4 toppings | All 18 recipes (`4` broths × `3` noodles + `6` specials) + 8 toppings | Seasonal Community Recipes |
| **Events & Calendar** | 6 core events + Dusk/Drizzle + Flow Meter | 18 events + 4 weathers + 5 VIPs + 4 Seasons + Day-7 Matsuri | Rotating Food-Truck Collabs |
| **Cats & Collections** | 6 curated regulars (`♥1–2`) + 4-slot Mini Album | 24-cat Album + 12 Regulars (`♥1–5` + Keepsakes) + 5 Decor Sets | Visiting Friend Shop Codes |
| **Economy & Goals** | Auto-pantry, Morning Specials, 3 Cart goals | `Fish Coins` + `Golden Whiskers`, 20 milestones, Daily Chalkboard, Master Crowns I–V | Courier Cat (`PLAN.md` 3.4), Cloud Sync (`PLAN.md` 3.5) |

---

## 12. Work Breakdown (Kanban Epics) & Open Owner Questions

*Repo rule:* every file `<= 400` lines (`scripts/architecture.test.mjs`) and `packages/sim` strictly Phaser/DOM-free (`serviceStep.ts`, `events.ts`, `seasons.ts`, `recipeBook.ts`, `album.ts`, `autopilotPolicy.ts`).

### Epic GD-1: Step-Based Live Service Sim & Cozy Rules (5 Tickets)
*Cross-role handoff:* Exports typed step commands & state snapshots for UX/UI (`CounterView`) and event cues for Audio.

| Ticket | ~1-Day Deliverable | Depends | Acceptance (Command / Screenshot) | Risks |
|---|---|---|---|---| 
| **GD-1.1** | Replace pre-baked `planService` with deterministic `stepService(state, dtBeats, cmds, rng)` + command log | — | `skrun -- npm test` verifies identical `seed + cmds` yields identical `DayReport` | RNG drift if player re-orders queued targets |
| **GD-1.2** | Cozy rules: floor quality `60`, `COMPLAINT_REP_PENALTY = 0`, infinite soothing w/ `12s` cooldown, yawn wander-off | GD-1.1 | `day.test.ts` confirms `reputationDelta >= 0` & `failed === false` over 1k steps | Excess tips accelerating Day-3 Stall |
| **GD-1.3** | Auto-pantry restock, silent Obaa-nyan emergency stock, 3-card Morning Special picker; remove `adjustPrice` & `toggleMenu` | GD-1.1 | `prep.test.ts` green; broke state (`coins=0, stock=0`) opens Day cleanly | Dropping legacy `priceAdjust` safely |
| **GD-1.4** | 1-thumb cooking scorings (`LadleHold`, `NoodleShake`, `GarnishSlide`) mapped to `60..100` + Hot-Bowl bonus | GD-1.2 | `cooking.test.ts` passes all 3 verdict bands & step-down combo decay | Timing jitter on 30fps mobile devices |
| **GD-1.5** | Multi-policy autopilot (`chill`, `autopilot`, `master`) + `balance.test.ts` harness | GD-1.2..4 | `skrun -- npm run sim:headless` prints clean 30-day curves across 3 policies | Policy diverging from human APM |

### Epic GD-2: One-Thumb Counter View & Vertical Slice Play (5 Tickets)
*Cross-role handoff:* Locks 38% bottom thumb-zone bounds with UX/UI and 32px vessel/topping sprites with Art.

| Ticket | ~1-Day Deliverable | Depends | Acceptance (Command / Screenshot) | Risks |
|---|---|---|---|---| 
| **GD-2.1** | Split `ShopScene` / `ServiceScene` into modular `CounterView`, `OrderBubbleLayer`, `MorningDrawer`, `LedgerDrawer` (each `<= 400` LOC) | GD-1.1 | `skrun -- npm test` (`architecture.test.mjs` <= 400 LOC); `phone-portrait--counter-view.png` fills 100% viewport | Portrait/landscape coordinate drift |
| **GD-2.2** | Tactile Ladle hold, radial Basket swish, 6-bin Toppings tray, auto-slide bowl & coin/cat tap reactions | GD-1.4, GD-2.1 | `e2e` touch hold/tap cooks bowl in `<= 5s`; `phone-portrait--cooking-active.png` | Touch drag vs scroll conflicts on iOS Safari |
| **GD-2.3** | Inline 5-min FTUE (live-cart title overlay, glowing bowl #1 prompts, touch-only hints on mobile) | GD-2.2 | `e2e/ftue.spec.ts` finishes bowl #1 in `<= 35s`; `phone-portrait--ftue-bowl1.png` has 0 modal banners | Friction for repeat players (allow immediate skip) |
| **GD-2.4** | Slide-over Build Tray & Quick Book/Regulars sheets (replacing `PrepScene`, `UpgradeScene`, `BuildPanel` stacks) | GD-2.1 | `e2e` drags Plant onto Cart floor; `desktop-1920--build-drawer.png` has 0 text overflow | Tight vertical height on 390px phone landscape |
| **GD-2.5** | Vertical Slice Fun Acceptance Suite (`FUN-1..3`, `FUN-7`) gating Cart tier Days 1–3 | GD-2.2..4 | `skrun -- npm run e2e` verifies APM `12–24`, dead-air `<= 6s`, 100% fill across 6 viewports | CI timer flake (drive via deterministic tick) |

### Epic GD-3: Events, Flow Meter, Weather & Staff Automation (6 Tickets)
*Cross-role handoff:* Passes event SFX/music mood hooks to Audio and VIP/weather particles to Art.

| Ticket | ~1-Day Deliverable | Depends | Acceptance (Command / Screenshot) | Risks |
|---|---|---|---|---| 
| **GD-3.1** | `FlowMeter` (`0..100`) & `15s` **Golden Fever** rules + lantern glow/steam hooks | GD-1.1 | `events.test.ts` confirms Fever trigger at `100` & `+50%` tips | Fever particles obscuring order bubbles |
| **GD-3.2** | Event Deck v1 (`events.ts`: 9 Cart/Stall events) + 4 Weather states & Morning forecast | GD-3.1 | `events.test.ts` seeded match; screenshot `phone-portrait--rain-kitten.png` | Events overlapping heavy rush peaks |
| **GD-3.3** | Event Deck v2 (9 Small Shop+ events + 5 VIP visitors w/ distinct evaluations) | GD-3.2 | `events.test.ts` + `e2e` serves *Sir Pounce-a-Lot* & triggers Rave Review | Back-to-back VIP pacing fatigue |
| **GD-3.4** | Staff Cat Station Automation (Broth -> Noodles -> Garnish -> Floor -> Sous) + 10s Pep Boosts | GD-1.4, GD-2.2 | `staff.test.ts` proves manual steps shrink per tier; `desktop-1920--ramen-bar-conductor.png` | Owner feeling idle once staff handle standard bowls |
| **GD-3.5** | 7-Day Weekly Stamp Card, Day-6 Peddler Cart, & Day-7 Matsuri Festival mode | GD-3.2 | `calendar.test.ts` pays Day-7 purse + Golden Whiskers; `desktop-1920--matsuri.png` | Day-7 rush overwhelming under-furnished Carts |
| **GD-3.6** | Deterministic Service Clock / E2E Step Hook (`pauseServiceTick()`) fixing F5 timing flake | GD-2.5 | `skrun -- npm run e2e` passes 100% serially & at 8 workers | Test clock diverging from live frame `dt` |

### Epic GD-4: Content Breadth — Recipes, Album, Regulars & Seasons (5 Tickets)
*Cross-role handoff:* Locks exact asset manifest (`18` bowls, `24` cats, `12` keepsakes, `18` decor pieces, `4` street themes) for Art.

| Ticket | ~1-Day Deliverable | Depends | Acceptance (Command / Screenshot) | Risks |
|---|---|---|---|---| 
| **GD-4.1** | `recipeBook.ts`: expand `3 -> 18` recipes (`4` broths × `3` noodles + `6` specials) + Discovery bonus | GD-1.3 | `recipes.test.ts` verifies all 18 unlock/discovery triggers & non-empty menus | Tray crowding at `8` toppings (smart-tray priority) |
| **GD-4.2** | 12 Curated Story Regulars (`regulars.ts` clone fix) + `♥1..5` dialogues & shelf keepsakes | GD-1.2 | `regulars.test.ts` asserts 0 duplicate names in first 12 & keepsake at `♥4` | Speech-bubble wrapping on narrow phones |
| **GD-4.3** | 24-Entry Cat Album (`album.ts`) + Neko Atsume decor attraction weights + 5-day pity guard | GD-4.2 | `album.test.ts` verifies *Koi Tank* lifts *Koi-Spot Calico* rate; `phone-portrait--album.png` | Rare cat droughts without pity guard |
| **GD-4.4** | 5 Decor Sets (`18` pieces) + 2pc/4pc bonuses + 4 Venue Remodel Themes | GD-2.4, GD-4.3 | `build.test.ts` evaluates set bonuses dynamically on place/sell | Duplicate-stool spam (`APPEAL_COUNT_CAP` protects variety) |
| **GD-4.5** | 4-Season 28-Day Calendar (`seasons.ts`: Spring/Summer/Autumn/Winter + Year 2 wrap) | GD-3.5, GD-4.1 | `seasons.test.ts` wraps Day 28 -> Day 29 Spring cleanly | Seasonal recipes feeling locked out (Peddler carries clues) |

### Epic GD-5: Economy Rebalance, Endgame & Save Migration (5 Tickets)

| Ticket | ~1-Day Deliverable | Depends | Acceptance (Command / Screenshot) | Risks |
|---|---|---|---|---| 
| **GD-5.1** | Re-tune `balance.ts` (`REPUTATION_SCALE=0.85`, Cold Fridge tracks, staff wages, tier gates) | GD-1.5, GD-3.4 | `skrun -- npm run sim:headless` & `balance.test.ts` hit tier windows & `5.0★` Day 24–26 | Day 11–13 coin pinch before Ramen Bar |
| **GD-5.2** | Dual currency (`Golden Whiskers` cosmetic shop) + 20 Tier Milestones + Daily Chalkboard Orders (`goals.ts`) | GD-3.5, GD-4.4 | `goals.test.ts` verifies all 20 milestones & daily chalkboard rollover | Ledger toast clutter at close (cap to top 2 highlights) |
| **GD-5.3** | Post-5-Star Master Crown Ranks (`I..V`) + Grand Hall remodel sinks + Master Kuro-sensei trials | GD-5.1, GD-5.2 | 30-day curve keeps Day-30 unspent coins `< 25%` of `lifetimeEarned` | Endgame inflation trivializing new cosmetics |
| **GD-5.4** | Save Migration `v6 -> v7` (`migrations.ts`, `save.ts`, `NYAN1` export compatibility) | GD-1..5 | `save.test.ts` upgrades all `v1..v6` fixtures into valid `v7` state | Cleanly dropping deleted `priceAdjust` / `menu` fields |
| **GD-5.5** | Full 1.0 Regression & Fun Audit across 8 seeds × 6 viewports (`FUN-1..FUN-7`) | All | `skrun -- npm run check && skrun -- npm run e2e` green; full PNG audit | Source files creeping over 400 LOC in late polish |

---

### Open Owner Questions (Decisions Needed from Ian)

| # | Question | Options Considered | Game Design Lead Recommendation |
|---|---|---|---|
| **Q1** | **How should existing MVP (`v6`) browser saves transition to `v7`?** | (A) Migrate `tierId`, `fishCoins`, `regulars`, and `unlockedRecipes` into `v7` Spring Day 1 + grant a Founder gift.<br>(B) Clean wipe with legacy stats badge.<br>(C) Keep an MVP legacy mode toggle. | **Recommend (A):** Migrate progress forward and award a **"Founder Cart Lantern"** decor keepsake. Respects existing players without dragging along dead `priceAdjust` state. |
| **Q2** | **Should live Counter bowls auto-slide on the final required garnish or require a final Serve tap?** | (A) Auto-slide immediately on last required topping.<br>(B) Explicit tap on bowl/bell to serve. | **Recommend (A)** as default (cuts ~500 redundant taps across a run and keeps 1-thumb flow crisp), with an optional **"Manual Serve Bell"** toggle in Settings. |
| **Q3** | **Should *Open a Sister Branch* (Prestige reset) ship in 1.0 or `v1.1`?** | (A) Ship Master Crown Ranks I–V + 4 Seasons in 1.0; move Sister Branch districts to `v1.1`.<br>(B) Squeeze Sister Branch into 1.0. | **Recommend (A):** 28 days across 4 seasons + 24 cats + 12 ♥5 regulars + Master Crowns deliver 4–5 hours of fresh progression; district art deserves dedicated `v1.1` polish. |
| **Q4** | **Should any shop-wide pricing control remain after cutting per-recipe `+/-` steppers?** | (A) Cut all pricing UI; Tier Premium + Mastery + Specials grow prices automatically.<br>(B) Keep 1 shop-wide 3-way switch (`Cozy / Fair / Gourmet`). | **Recommend (A):** Zero pricing switches keeps the Morning Chalkboard strictly about fun food choices and kills dull optimization math. |
| **Q5** | **What speed controls belong in live service once `Skip day` is cut?** | (A) `1x` default + `1.5x` brisk toggle + post-Last-Call `Sweep Up`.<br>(B) Keep `1x / 2x / 4x`. | **Recommend (A):** Above `1.5x`, hold-and-release cooking becomes stressful rather than cozy; `1.5x` lets quick players breeze safely without breaking timing windows. |
