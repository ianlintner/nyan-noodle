# Nyan Noodle — Game Style Book

Version 0.9, 2026-12-11. Draft for the owner's review. Written by the game lead from five
role chapters and the audit of `main` = `aebeb3c`.

**How to use it.** This book is the rule set for everyone who changes the game: designers,
artists, musicians, engineers, reviewers. Each rule is written so a reviewer can check it.
Where this book and a role chapter disagree, this book wins (§14 lists the rulings). The
chapters hold the detail and the data tables:

| Chapter | File |
|---|---|
| Game design: loop, events, content tables, economy | `docs/stylebook/chapters/01-game-design.md` |
| UX and UI: wireframes, HUD, component kit, lints | `docs/stylebook/chapters/02-ux-ui.md` |
| Art: palette, cat bible, environments, asset list, pipeline | `docs/stylebook/chapters/03-art-direction.md` |
| Audio: music states, cue list, voices, pipeline | `docs/stylebook/chapters/04-audio.md` |
| Tech: viewport, live sim, folders, budgets, tests | `docs/stylebook/chapters/05-tech-architecture.md` |

---

## 1. The game on one page

**Nyan Noodle is a cozy one-room ramen shop where you cook for cats with one thumb, and
the alley slowly falls in love with your cooking.**

| | |
|---|---|
| Fantasy | I run the warm little shop everyone in the alley comes back to. |
| Feeling | Unhurried, tactile, generous. Lantern light at dusk, steam, purring. |
| A session | Three in-game days, about 8 minutes. One day is about 2 minutes 40 seconds. |
| Platforms | Phone browser first (portrait, one hand). Tablet and desktop get the same game with more alley around it. |
| Business | Free, no ads, no purchases, no account, works offline once loaded. |
| What it is not | A time-management stress game, an idle clicker, a spreadsheet tycoon. |

What we keep from the prototype, because the owner said the theme and vibes are right: the
cats, the ramen, the lantern-lit dusk alley, the warm wood-and-indigo palette, pixel art,
the five shops from Cart to Grand Ramen Hall, regulars with names.

What changes: the screen is always full, the shop is always on screen, cooking happens in
front of the cats, menus become cards over the shop, and there is always one more small
thing about to happen.

## 2. Pillars

Every feature is tested against these. If it fails one, change it or cut it.

| # | Pillar | Test question |
|---|---|---|
| P1 | **The shop is the game.** One living room is on screen from launch to quit. | Does this ever hide the shop behind a full-screen menu? |
| P2 | **Cozy, never punishing.** No fail state, no angry cats, no red timers. | Can the player lose something they already had? |
| P3 | **Hands always have something delightful to do.** Short, tactile, one thumb. | Is there a moment over 6 seconds with nothing to touch? |
| P4 | **Every cat is someone.** Names, faces, favourites, small stories. | Would the player recognise this cat tomorrow? |
| P5 | **Always one more little thing.** Rewards at every scale, collections with visible gaps. | What is new today, and what can the player already see coming? |

## 3. Cozy rules

| # | Rule | Replaces in the prototype |
|---|---|---|
| C1 | A bowl never fails. Quality runs 60 to 100: **Warm** (60–74), **Tasty** (75–89), **Purr-fect** (90–100). Every bowl pays full price; skill only adds tips, hearts and stars. | `FAILED. Combo reset.` on a low-quality bowl (`ServiceScene.ts:337`) |
| C2 | Reputation never goes down. | Complaints lower reputation (`COMPLAINT_REP_PENALTY`, `day.ts:37`) |
| C3 | A cat that waits too long yawns, waves and comes back tomorrow. Nobody storms out. The word "Lost" never appears. | Red patience bar, `Lost` counter |
| C4 | Soothing a waiting cat is unlimited, with a 12-second rest per cat. | Greet budget of 3 to 8 per day |
| C5 | The pantry refills itself each morning. If the player is broke, the neighbour (Obaa-nyan) leaves a basket. The player is never blocked. | `Buy 5 / Buy 10 / Fill`, "Buy some stock first" |
| C6 | A combo steps down one notch on a weak bowl. It never snaps to zero. | Combo reset |
| C7 | Pressure is shown with warmth: sleepy lavender, a yawn, a slower purr. Never red, never an alarm, never a countdown number. | Red bars, buzzer sound |
| C8 | The day cannot be skipped and cannot be sped past 1.5x, because the day is the game. After last call the player may "Sweep up" to end early. | `Skip day`, speed up to x16 |

## 4. The loop

| Scale | Length | The player does | The player gets |
|---|---|---|---|
| A bowl | 3.5–5.5 s alone; 1.5–2.5 s once staff help | Hold the ladle, tap the noodle basket on the beat, tap one or two toppings; the bowl slides to the cat | Coins, a tip sized by quality, a heart, Lantern Heat |
| A day | about 2 min 40 s | Pick 1 of 3 Morning Specials, serve through a lull, a rush and last call, read the closing tally, spend in the evening | Profit, stars, a stamp, one unlock or story beat |
| A week | 7 days | Fill a stamp card; a peddler visits on day 6; day 7 is a festival | A purse, a rare visitor, a seasonal recipe |
| The long game | 4 weeks = 4 seasons, then round again | Grow through five shops, fill the recipe book and the cat album, befriend regulars, finish decor sets | Bigger rooms, staff who take over stations, keepsakes on the shelf |

**A day, beat by beat.** Morning choice (0:00–0:12) → early lull, 2–4 cats (to 0:45) →
dinner rush, one or two events, Golden Fever when Lantern Heat fills (to 1:40) → last call,
the door lantern dims (to 2:05) → closing tally and evening spend (to 2:40).

**The conductor arc.** At the Cart the player does every step. Each staff cat takes over
one station (Momo broth, Taro noodles, Mochi toppings, Kiki the floor, Pudding anywhere).
By the Grand Hall the staff cook the ordinary bowls and the player hand-finishes the
gold-rim orders (regulars, critics, festival bowls), taps staff for a 10-second boost and
handles events. The player never becomes a spectator.

**Measures the loop must hit** (checked by scripted play, see §13):

| Measure | Target |
|---|---|
| Time from first tap to first reward on a new save | 35 s or less |
| Meaningful inputs per minute during service | 12–24 at Cart and Stall, 15–28 later |
| Longest stretch in service with nothing to do | 6 s or less |
| Days 1–14 that introduce something new | 14 of 14 |
| Stars reach 5.0 | not before day 20 (today: day 12) |
| Coins unspent on day 30 | under 25% of lifetime earnings (today: 34%) |

## 5. Hands: verbs and feel

Four verbs cover the whole game. Touch and mouse are identical. Keyboard is optional and
never shown on a touch device.

| Verb | Used for |
|---|---|
| **Tap** | Choose an order, drop noodles, add a topping, pet a cat, collect a tip, press any button |
| **Hold** | Ladle broth; skim the pot in an event |
| **Drag** | Place and move furniture |
| **Swipe** | Close a sheet, page the album |

Rules:

- F1. Every verb answers within one frame with motion, sound and (on phones that support
  it) a 6–15 ms haptic tick. No silent taps, and no sound on a tap that hit nothing.
- F2. The world moves slowly (2–8 frames per second loops: steam, noren, lantern breath).
  The player's hands are snappy (70–260 ms). Do not mix the two.
- F3. Squash and stretch on anything the player touches: button press 70 ms down, 160 ms
  back with overshoot; topping drop 110 ms then an 80 ms squash; bowl slide 260 ms.
- F4. Timing windows are generous and drawn on the object itself (a ring that tightens on
  the bowl, a bob on the basket). No separate meter bars.
- F5. The next order is chosen for the player (oldest first). Tapping a cat's bubble
  overrides it. The player never has to manage a queue to keep playing.
- F6. Reduced motion replaces slides and bounces with 120 ms fades, stops camera glides
  and cuts particles by 75%.

Full timing table: art chapter §8. Verb-to-input table: UX chapter §3.1.

## 6. Screens and controls

| # | Rule | Check |
|---|---|---|
| U1 | The canvas covers 100% of the visible viewport on every device and orientation. The alley fills whatever the room does not. | Coverage lint, 7 viewports |
| U2 | Two layouts: **stacked** in portrait (shop above, counter in the bottom 40%), **side** in landscape and desktop (shop left, counter right; mirrored for left-handed). | Layout unit tests |
| U3 | Every touch target is at least 30 UI px (45 CSS px or more) with 8 CSS px between neighbours. Counter controls are at least 32 UI px. | Target lint |
| U4 | Body text has a cap height of at least 7 UI px (10.7 CSS px or more on phones, 14 on desktop). | Glyph lint |
| U5 | Controls on screen at once: Title 2; Morning 5; Service 2 in the HUD and 8 live on the counter; Closing 3; Decorate 10; any sheet 12. | Count lint |
| U6 | One primary action per screen, in lantern gold. | Review |
| U7 | Icons first. Buttons carry at most 3 words, cards and toasts at most 12. | Word lint |
| U8 | Numbers the player does not act on are shown as meters, pips or icons. No `48/120`, no `q78`, no `L0`. | Review |
| U9 | No panel with a title bar, no stepper, no checkbox, no ASCII art, no browser `prompt()` or `alert()`. | Code grep and review |
| U10 | No keyboard or mouse wording when the device has touch. | Copy lint |
| U11 | Nothing interactive sits under a notch, a home bar or the browser's toolbars. | Safe-area lint |
| U12 | Menus are things in the shop (register, chalkboard, album stand, noren) and also icons in the evening dock. Never hidden behind a mystery tap. | E2E navigation |
| U13 | No manual camera. The game frames the room. | Review |
| U14 | Settings are reachable from every phase through one gear icon. | E2E |

The flow is one room with overlays:

```text
Title (live shop + Play) → Morning (3 cards) → Service (counter + shop) → Closing tally
      ↑                                                                        │
      └──────────── Evening (dock: Catalog · Decorate · Album · Next day) ←─────┘
```

Wireframes for each breakpoint: UX chapter §5 (use the phone and tablet ones; desktop uses
the side layout from the tech chapter §2.2).

## 7. Look

### 7.1 Pixels

- A1. Pixel art at double the prototype's density: 32 px tiles, 32x48 cats, 64x64 hero
  bowls on the counter.
- A2. A world texel is always a whole number of device pixels. World sprites are drawn at
  scale 1. No `setScale` other than a flip, no fractional positions.
- A3. UI has its own whole-number pixel grid, independent of the world's. Nothing else may
  introduce a third pixel size.
- A4. One-pixel outline in `ink` (`#2b1d2e`); `outline` (`#3d2b3f`) on lit edges of pale
  shapes. Light comes from the upper left. Three to five tones per material.
- A5. Black cats use `charcoalFur` for inner edges so a face is always readable.

### 7.2 Colour and light

- A6. 48 named colours: the prototype's 24 unchanged plus 24 ramp colours. No pure black,
  no pure white. Every pixel of every sprite is one of the 48, except soft glow masks.
  Table: art chapter §4.1.
- A7. The signature image is **a warm pool in indigo dusk**: amber lantern light pushing
  out of the shop into blue-violet evening. Warmth means life and progress.
- A8. Five times of day grade the scene (morning, midday, golden dusk, evening rush,
  closing night); weather and four seasons shift it further. Tables: art chapter §4.3.
- A9. Every cat and prop has a contact shadow. Every lantern and stove casts a glow.
- A10. Text on cream uses `ink`, `shadowSlate`, `woodDark` or `crimsonDeep` only
  (contrast 7.7:1 or better). `chiliRed` on cream is banned for text (3.99:1).

### 7.3 Cats

- A11. Chibi proportions: head to body about 1 to 1.15. Round cheeks, big readable eyes
  with a catchlight.
- A12. A cat is built from layers (body, tail, ears, head, pattern, expression,
  accessory), so every breed shares every animation. Animated frames are never
  AI-generated.
- A13. Every cat can idle, walk, sit, eat, be happy, be sleepy. Staff can also cook, carry
  and wave. Six expressions: neutral, blink, happy, slurp, sleepy, love.
- A14. Twelve coat types and twelve accessories at 1.0 make 24 album cats.

### 7.4 Places, food, interface

- A15. Nothing floats. A lantern hangs from an eave or a bracket; a sign has a post; a cat
  stands on something.
- A16. Floors have four variants per material, chosen by position, plus edge and corner
  trims. No visible grid stripes.
- A17. The alley is four layers with parallax and repeats sideways, so any screen width
  is filled with street, roofs and sky.
- A18. Food must look good enough to want: a rim highlight, broth gloss, noodles you can
  count, toppings stacked in layers, steam.
- A19. Interface pieces are wood, paper, cloth and ceramic: an oak sheet, a parchment
  card, a lantern toast, a wax stamp. Never a window with a title bar.
- A20. Text is a baked pixel font drawn at whole multiples. No system fonts.

### 7.5 How art is made

Hybrid, proven by a free bake-off before any batch work. Cats come from the layered rig.
Still images (props, food, backdrops, portraits, key art) may start from local image
generation, then are snapped to the 48 colours and cleaned by hand at pixel level. Every
generated source gets a provenance row (tool, model, seed, cost, hash). Free tools first;
never more than $15 in a day.

## 8. Sound

- S1. The palette is warm electric piano, soft upright bass, brushes and wood, koto or
  kalimba for colour, a muted melodica at peak. 72–96 beats per minute, major-seventh and
  pentatonic harmony in F, C and B-flat families, light swing.
- S2. Music is layered and follows Lantern Heat: piano and bass always; brushes from 25;
  a plucked counter-line from 55; a lead from 80. Layers enter on the bar.
- S3. No alarms, no buzzers, no ticking clocks. A weak bowl gets a small marimba sigh.
- S4. Every verb in §5 has a sound made of real materials: ladle, simmer, basket shake,
  topping plop, bowl on wood, slurp, purr, coin.
- S5. Cats talk a little, never a lot: at most two voices at once, 1.2 seconds between any
  two meows in the room, 4.5 seconds for the same cat, and varied takes with small pitch
  changes.
- S6. Mix targets: about -16 LUFS overall, music -18, ambience -20, effects and voices
  -14; true peak below -1 dB. Music and ambience are high-passed at 85 Hz so phone
  speakers do not buzz.
- S7. All audio fits in 6 MB, with under 0.8 MB needed before the first tap. The
  procedural synth remains as the fallback when a file has not loaded.

Cue list and stem tables: audio chapter §3–§4.

## 9. Words

- W1. Voice: a warm neighbour. Plain words, short lines, a light touch of cat. At most one
  pun on a screen.
- W2. Never blame or count losses. "Ume waved: see you tomorrow" instead of "Lost: 1".
- W3. Cats speak in the first person, 12 words or fewer per line. A story beat is two or
  three lines.
- W4. Japanese food words are used correctly and unstyled: shoyu, miso, tonkotsu, shio,
  noren, yatai, matsuri. No invented Japanese.
- W5. Exclamation marks belong on stamps (`Purr-fect!`), not in sentences.
- W6. No tutorial paragraphs. Teaching is a ghost paw showing the gesture on the real
  object, three times, then gone.
- W7. English only at 1.0. Leave 35% spare width in every label for later languages.

## 10. Names

| Term | Meaning |
|---|---|
| Fish Coins | The only currency at 1.0 |
| Stars | Reputation, 0 to 5; never decreases |
| Lantern Heat | The 0–100 flow meter that fills as you serve well |
| Golden Fever | 15 seconds of bonus tips when Lantern Heat is full |
| Warm / Tasty / Purr-fect | The three bowl quality bands |
| Morning Special | The one-of-three card picked each morning |
| Closing tally | The end-of-day slip with stamps |
| Stamp card | The 7-day card; day 7 is the Matsuri festival |
| Obaa-nyan | The neighbour who leaves a basket when you are broke |
| Counter | The player's cooking workbench |
| Regular | A named returning cat with hearts from 1 to 5 |
| Keepsake | A gift a regular leaves on your shelf at 4 hearts |
| UI px, texel | One pixel of interface art; one pixel of world art |

## 11. Adding content

Content is data. Adding a recipe, cat, event, decor piece or special means:

1. One row in the matching table in `packages/sim/src/content/`.
2. Its art frames, named after its id, passing the art lints.
3. Its sound cue, or a mapped existing one.
4. Its text, inside the word budgets of §6 and §9.
5. `npm run check` green: the content test confirms ids are unique, references resolve,
   frames and cues exist, and every unlock can be reached.

Target content at 1.0 (tables in the design chapter §4 and §6): 18 recipes, 8 toppings,
18 events, 5 special visitors, 4 weathers, 4 seasons, 24 album cats, 12 story regulars,
5 staff, 36 furniture and decor pieces in 5 sets, 20 milestones.

## 12. Engineering guardrails

- E1. `packages/sim` stays pure: no Phaser, no DOM, no clock, no floats in state. All game
  numbers live there.
- E2. A day is reproducible: the same seed, morning choice and command log give the same
  result, proven by a hash test.
- E3. No source file over 400 lines; new files start under 250.
- E4. Two Phaser scenes (world, interface). Phases are plain controllers.
- E5. The sim's event stream is the only trigger for gameplay sound and animation.
- E6. Budgets: 1.5 MB before first tap, 9 MB total, 16 MB of textures, 400 objects and 60
  particles on screen. Checked in CI.
- E7. No new runtime dependency without a one-line reason in the PR.
- E8. Every asset URL goes through the bundler so the `/nyan-noodle/` path keeps working.

## 13. Done means

**Every pull request**

- `skrun -- npm run check` is green, and the end-to-end specs for the touched phase.
- If it touches anything visible: the interface lints pass on the 7 reference viewports,
  and named screenshots at phone portrait and desktop are attached and have had a vision
  review against §6 and §7.
- If it adds assets: art lints or the audio validator pass; provenance rows are present.
- If it changes game numbers: the balance and fun tests pass on 8 seeds.

**The three owner gates** (played by the owner on his own phone and desktop)

| Gate | When | The owner checks |
|---|---|---|
| 1. One night at the cart | After the vertical slice | The game fills the phone. A bowl can be cooked one-handed with no instructions. It looks like the approved bake-off. Nothing reads as a form. He wants to play day 2. |
| 2. Five shops | Before the new game becomes the default | A save can go from Cart to Grand Hall. Old saves carry over. Evenings (catalog, decorate, album) feel like part of the shop. |
| 3. Release | Before 1.0 | Events and seasons keep days fresh for 28 days. Sound is right on a phone speaker and on headphones. Install to home screen works. |

## 14. Rulings where the chapters disagreed

| Topic | Ruling | Overrules |
|---|---|---|
| Prices | All pricing controls are removed. Prices grow with tier, mastery and specials. | UX chapter's three-level price setting |
| Serving | The bowl slides to the cat after the last topping. A manual serve is a setting. Decide for good at Gate 1. | UX chapter's swipe to serve |
| Text | Baked pixel font at whole multiples; English only at 1.0. | UX chapter's web font at 13–18 px |
| Desktop layout | Side layout (shop left, counter right), same as phone landscape. | UX chapter's bottom dock; art chapter's request to cover the street |
| Sim tick | 100 ms. | Design chapter's 250 ms |
| Text size option | "Large UI" raises the whole interface one pixel step. | UX chapter's 1.2x text scale |
| Second currency | Golden Whiskers and the cosmetics shop wait until after 1.0. | Design chapter |
| Screen reader | Announcements and primary buttons at 1.0; full mirror later. | UX chapter |
| Manifest | Keep `display: fullscreen` (Android hides its bars; iOS falls back to standalone). Verify on devices. | UX chapter's switch to standalone |
