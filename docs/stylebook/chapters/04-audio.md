# Nyan Noodle — Audio Direction Proposal (Graduation to 1.0)

- **Role:** Audio Director (music, SFX, cat voices, mix, audio runtime)
- **Repo audited:** `ianlintner/nyan-noodle` (`main` = `aebeb3c`, Phaser 4.2.1 + TypeScript + Vite, MIT license)
- **Shared brief:** the lead's brief (kept outside the repo)
- **Direction:** Keep the cozy lantern-lit dusk izakaya mood (`D3`/`D5`), move from thin procedural loops to a hybrid acoustic/lo-fi audio system with `synth.ts` retained as zero-byte fallback and test mock.

---

## 1. Audit of Current Procedural Audio

All runtime audio currently resides in `apps/game/src/audio/` (`synth.ts`, `manager.ts`, `controller.ts`, `settings.ts`, `settingsPanel.ts`, `pause.ts`, `volume.ts`), wired into `apps/game/src/main.ts` and `apps/game/src/shop/sound.ts`.

### 1.1 Existing Cue & Music Call Sites (Complete Repo Audit)

| Type | Cue / Mode | Trigger in Current Code | Source Location |
|---|---|---|---|
| Music mode | `'prep'` | Entered `TitleScene`, `PrepScene`, `ReportScene`, `UpgradeScene`, `MilestoneScene`, or `ShopScene` (`build`) | `TitleScene.ts:47`, `PrepScene.ts:61`, `ReportScene.ts:38`, `UpgradeScene.ts:72`, `MilestoneScene.ts:31`, `shop/sound.ts:45` |
| Music mode | `'service'` | Entered `ServiceScene` (kitchen) or `ShopScene` (`service`) | `ServiceScene.ts:111`, `shop/sound.ts:45` |
| Music gap | *(none called)* | `RegularsScene` inherits whatever music mode was active before | `RegularsScene.ts` |
| SFX | `'click'` | Every `window` `pointerdown` anywhere on the page | `main.ts:35` |
| SFX | `'ticket'` | `ShopDirector` `'spawn'` event (customer spawns off-screen) | `shop/sound.ts:55` |
| SFX | `'sizzle'` | Kitchen broth finished; **bug:** also cat `'enter'` doorway event | `ServiceScene.ts:311`, `shop/sound.ts:56` |
| SFX | `'boil'` | Kitchen noodle timer stopped | `ServiceScene.ts:303` |
| SFX | `'topping'` | Each topping key/tap (`1..6`) | `ServiceScene.ts:291` |
| SFX | `'servePerfect'` | Hand-cooked bowl `quality >= 90` | `ServiceScene.ts:343` |
| SFX | `'serveOk'` | Hand-cooked bowl accepted with `quality < 90` | `ServiceScene.ts:343` |
| SFX | `'serveFail'` | Hand-cooked bowl below `acceptBar` (`< 40` or picky bar) | `ServiceScene.ts:334` |
| SFX | `'coins'` | `bonusCoins > 0` on serve; **bug:** also `'leave'` even when cat `'lost'` | `ServiceScene.ts:344`, `shop/sound.ts:58` |
| SFX | `'meow'` | Cat sits down (`'sit'`) in `ShopDirector`; never on greet or pet | `shop/sound.ts:57` |

### 1.2 What the Current Synth Sounds Like by Construction (`synth.ts`)

Every sound in `apps/game/src/audio/synth.ts` is synthesized at runtime with bare WebAudio nodes:

1. **Hard-click step envelopes (music & SFX):** Both `MusicSynth.pluck()` (`synth.ts:166-167`) and `playSfx()` (`synth.ts:263-264`) call `gain.gain.setValueAtTime(level, at)` followed by `gain.gain.setValueAtTime(0.0001, at + duration)`. Because `setValueAtTime` is an instantaneous step rather than `linearRampToValueAtTime` or `exponentialRampToValueAtTime`, every note turns on at `0 ms` and chops off at `0 ms`, generating audible clicks on onset and release.
2. **Six-second music loops:** `STEP_SECONDS = 0.75` and `LOOP_STEPS = 8` yield `LOOP_SECONDS = 6.0` s (`synth.ts:76-78`, ~80 BPM quarter-chord pulse). `PREP_CHORDS` (Am–F–G–Em) and `SERVICE_CHORDS` (C–Am–G/B–G) repeat twice per loop using dry `sine` triads, an even-step `sine` `2x` octave shimmer (`t + 0.02`), and `triangle` root/fifth bass on steps `0, 4, 5`. Over a 2–3 minute service day, a 6-second loop repeats 20–30 times verbatim.
3. **Unfiltered noise crackle:** `scheduleCrackle()` (`synth.ts:177-202`) fills a mono `AudioBuffer` via a 32-bit LCG (`0x9e3779b9`) with uniform white noise `(r - 0.5) * 0.08` plus sharp full-scale impulse pops (`r > 0.9995 ? (r - 0.5) * 1.4 : 0`) played at `gain = 0.35` with zero low-pass or band-pass filtering.
4. **Exact existing SFX synthesis profiles (`SFX` map, `synth.ts:214-248`):**

| `SfxName` | Waveform(s) & Pitch Contour | Duration | Subjective Result |
|---|---|---|---|
| `ticket` | 2 `sine` steps (`880 Hz` -> `1174 Hz`) | 170 ms | Thin digital two-tone pager beep |
| `sizzle` | 1 `sawtooth` sweep (`2600 -> 900 Hz`) | 350 ms | Harsh retro laser zap, not hot oil/broth |
| `boil` | 2 `triangle` sweeps (`420->720`, `540->360 Hz`) | 410 ms | Toy arcade bloops, not boiling water |
| `topping` | 1 `sine` sweep (`1300 -> 700 Hz`) | 60 ms | Soft water-drop blip (best of current set) |
| `servePerfect` | 3 `sine` steps (`659 -> 880 -> 1174 Hz`) | 380 ms | Clean 8-bit triad arpeggio |
| `serveOk` | 2 `sine` steps (`523 -> 659 Hz`) | 260 ms | Simple two-note chime |
| `serveFail` | 1 `triangle` slide (`330 -> 220 Hz`) | 300 ms | Flat descending buzzer-beep |
| `coins` | 2 `sine` steps (`1046 -> 1568 Hz`) | 190 ms | Classic coin ping; harsh when stacked |
| `meow` | 1 `triangle` glide (`620 -> 940 Hz`) | 160 ms | Identical upward whistle every time |
| `click` | 1 `sine` pulse (`980 Hz`) | 35 ms | High-pitched beep on every tap anywhere |

5. **Abrupt mode cuts:** `MusicSynth.setMode()` (`synth.ts:103-109`) calls `this.stop(); this.start();` immediately mid-bar, hard-killing every active oscillator and buffer source at `ctx.currentTime` with no crossfade or bar alignment.

### 1.3 Gameplay, UX, and Architecture Gaps

- **Global tap click:** `window.addEventListener('pointerdown', () => audio.play('click'))` (`main.ts:35`) fires on empty floor clicks, camera drags, multi-touch pinches, and cooking holds.
- **Wrong event mappings in `shop/sound.ts`:** `'enter'` triggers `'sizzle'` (doorway chime mistaken for pan noise); `'leave'` triggers `'coins'` even when `visit.outcome === 'lost'` (paying a coin chime when an unserved cat walks out!).
- **Speed-scaling pileup:** `ShopScene.ts` (`speed` `1..16`) multiplies beat advance rate, so `ShopSound.tick()` schedules bursts of dozens of identical `SFX` at the exact same millisecond at `x8`/`x16`.
- **No mobile pause / audio access:** `pause.ts` binds only `ESC` (`pause.ts:31`). During `PrepScene`, `ServiceScene`, `ShopScene`, `ReportScene`, `UpgradeScene`, `RegularsScene`, and `MilestoneScene`, touch devices have zero UI button to mute or adjust audio. `settingsPanel.ts` buttons are `24x14` and `14 px` tall in native space (~11 CSS px on portrait phone prior to D1).
- **Broken iOS background/interruption lifecycle:** `main.ts:32-33` attaches `unlockAudio` with `{ once: true }`. If iOS Safari moves the context to `'interrupted'` or `'suspended'` after a lock screen or tab switch, audio stays dead for the rest of the session. `pause.ts` pauses `scene.scene`, leaving `MusicSynth` (`setInterval` + `AudioContext`) playing at full volume.
- **Missing layers:** No `ambience` bus, no `voice` bus, no dynamics limiter, no ducking, no voice limiting, no cat personality differentiation, no haptics, and zero distinct cues for live counter cooking (`ladle`, `drain`, `bowl_set`), dining (`slurp`, `purr`, `heart`), `BuildController` (`place`, `rotate`, `sell`, `invalid`), `Morning` cards, `Rain`, `Festival`, or progression unlocks.

---

## 2. Audio Identity — Lantern-Lit Ramen Alley at Dusk

### 2.1 Aesthetic & Musical Palette

- **Sonic thesis:** Warm wood, simmering broth, ceramic bowls, paper lanterns, and sleepy purring inside the shop; cool night air, soft rain, and distant wooden sandals outside the noren.
- **Core instrumentation:**
  - **Harmonic anchor:** Warm Rhodes or Wurlitzer electric piano (rolled 7th/9th chords, low-pass cutoff ~3.2 kHz, subtle tape flutter) paired with fingerpicked upright or muted electric bass.
  - **Rhythm:** Brushed snare, wooden rim click, soft shaker, muted cabasa — never punchy sub kicks or sizzling metallic hi-hats.
  - **Color & lead:** Pentatonic koto/kalimba plucks, warm marimba/celesta for bowl and coin chimes, breathy melodica or bamboo flute reserved for peak flow.
- **Tempo, keys, swing:**
  - **Tempo range:** **72–96 BPM** (`title`/`evening` 72–76 BPM, `morning` 78 BPM, `service` 88 BPM, `festival` 96 BPM). Never exceed 100 BPM.
  - **Keys:** Warm, mutually compatible keys (**F major / D minor**, **C major / A minor**, **Bb major / G minor**) built on maj7, m9, and pentatonic voicings so reward chimes and cat cues never clash harmonically with active music.
  - **Swing:** **56–60% 16th-note swing** for cozy lo-fi beds; gentle 52% bounce for Festival.
- **Reference principles (never copy assets or melodies):** *Coffee Talk* (rain + mellow electric piano), *Dave the Diver* (crisp tactile food prep), *Animal Restaurant* / *Cats & Soup* (non-fatiguing cute cat reactions), *Good Pizza Great Pizza* (satisfying counter placement foley), *Stardew Valley* (seasonal tonal shift).

### 2.2 Cozy Mix Rules, Loudness Targets & Phone Headroom

1. **Never harsh:** Attenuate frequencies above `6 kHz` with a gentle `-3 dB` shelf on music; enforce minimum `5 ms` attack and `25 ms` release on all audio slices; ban raw unfiltered `sawtooth`/`square` waves.
2. **Zero alarm sounds:** No red-clock ticks, klaxons, or harsh buzzers. Low customer patience emits a soft sleepy yawn (`ev_cat_yawn`); scorched broth emits a dry steam hiss (`cook_oops`); a failed bowl plays a quiet two-note downward marimba sigh (`-6 dB` relative to `cook_ok`), never a game-show buzzer.
3. **Loudness targets (EBU R128 / ITU-R BS.1770-4):**

| Audio Layer | Mastered Asset Target | Runtime Bus Trim | True Peak Limit |
|---|---|---|---|
| Combined active mix | `-16.0 LUFS` integrated | Master safety limiter `-1.0 dBFS` | `<= -1.0 dBTP` |
| Music stems (summed active state) | `-18.0 LUFS` per mix | `0 dB` (ducks `-4.7 dB` on stingers) | `<= -1.5 dBTP` |
| Ambience beds | `-20.0 LUFS` | `-6 dB` (`-26 LUFS` effective) | `<= -2.0 dBTP` |
| Primary SFX & cat voices | `-14.0 LUFS` | `0 dB` (`±1.5 dB` jitter) | `<= -1.5 dBTP` |

4. **Phone-speaker frequency headroom:** Small mobile speakers roll off everything below `150–200 Hz` and compress harshly when overloaded with sub-bass. High-pass all music and ambience beds at **85 Hz (`12 dB/oct`)**, keep bass body in the **160–420 Hz** 2nd/3rd harmonics (per the lab's music notes §11), carve a `-2 dB` presence pocket around **2.0–2.5 kHz** on music beds so cooking clicks and cat meows cut through at 40% phone volume, and enforce stereo correlation `> +0.5` for clean mono fold-down.

---

## 3. Adaptive Music Design (Tied to Graduation Loop)

Aligned to `BRIEF.md` (`D2`/`D5`): ~10 s morning card pick, ~2.5–3 min live service day (`flow` / `rush` rhythm), closing tally, evening shop decorate/upgrade, 7-day festival cycle, rain weather, and 4 seasons.

### 3.1 Music States & Bar-Quantized Transitions

| State ID | Gameplay Trigger | Tempo / Key | Loop Bars | Transition Rule |
|---|---|---|---|
| `title` | Title screen & save load | 74 BPM / F maj | 16 bars (~52 s) | 400 ms fade-in after first user gesture |
| `morning` | 10 s morning special / prep overlay | 78 BPM / F maj | 8 bars (~25 s) | Shares F maj palette; quantized bar-boundary swap |
| `service_lull` | Service open / `flow < 25` | 88 BPM / C maj | 16 bars (~44 s) | Bar-1 crossfade (250 ms overlap) from `morning` |
| `service_rush` | Service `flow >= 25` | 88 BPM / C maj | 16 bars (~44 s) | **Vertical stems** on the same clock (zero tempo cut) |
| `last_call` | Final 20% of service clock / last 3 cats | 88 BPM / C maj | 8 bars (~22 s) | Next-bar pickup into warm turnaround vamp |
| `closing_tally` | End-of-day report sheet | 74 BPM / C->F maj | 8 bars (~26 s) | Soft cymbal swell on last beat -> resolving EP loop |
| `evening_decorate` | Build tray, Upgrades, Regulars album | 76 BPM / D min9 | 16 bars (~50 s) | Bar-boundary crossfade (800 ms) |
| `festival` | Day 7 Lantern Festival service | 96 BPM / G maj | 16 bars (~40 s) | Replaces `service_*` on festival days |
| `rain` | Rain weather condition | Synced overlay | 16 bars (44 s) | Replaces `svc_arp` with `svc_rain` + enables `amb_rain` |
| `season_*` | Spring, Summer, Autumn, Winter | Color overlay | 8 bars (~22 s) | Swaps seasonal accent stem on `morning` & `evening` |

### 3.2 Vertical Layering by `flow` Meter (0–100)

`flow` reflects live shop busyness (seated occupancy + active combo streak + incoming queue). Apply **5-point hysteresis** so stem gains never flutter around a threshold.

- **Tier 0 (`0–24`, Lull):** Warm Rhodes + upright bass only — spacious, quiet, breathing room.
- **Tier 1 (`25–54`, Steady Groove):** + Brushed snare, wood rim, soft shaker (enters on `>= 25`, exits on `<= 20`).
- **Tier 2 (`55–79`, Busy Counter):** + Syncopated koto/kalimba arpeggio (enters on `>= 55`, exits on `<= 50`; swapped for `svc_rain` felt celesta on rainy days).
- **Tier 3 (`80–100`, Peak Flow):** + Muted melodica / bamboo flute lead melody (enters on `>= 80`, exits on `<= 74`).

### 3.3 Stem Table per Track

| Track | Stem ID | Instrument / Role | Entry Rule | Bars (Sec) | Target LUFS |
|---|---|---|---|---|---|
| `title` | `title_core` | Warm Rhodes + upright bass + subtle chime | Always in `title` | 16 (52 s) | -18 |
| `title` | `title_air` | Soft analog pad + sparse kalimba harmonics | Enters loop 2 / idle > 15 s | 16 (52 s) | -22 |
| `morning` | `morn_core` | Light Wurlitzer + pizzicato bass + wood pulse | Always in `morning` | 8 (25 s) | -18 |
| `service_main` | `svc_base` | Rhodes chords + warm fingered/upright bass | Always in `service` (`flow >= 0`) | 16 (44 s) | -19 |
| `service_main` | `svc_perc` | Brushed snare, wooden rim, soft shaker | `flow >= 25` (`<= 20` out) | 16 (44 s) | -21 |
| `service_main` | `svc_arp` | Syncopated koto / kalimba counter-arp | `flow >= 55` (`<= 50` out), dry weather | 16 (44 s) | -21 |
| `service_main` | `svc_lead` | Muted melodica / bamboo flute hook | `flow >= 80` (`<= 74` out) | 16 (44 s) | -20 |
| `service_main` | `svc_rain` | Dampened felt Rhodes + rainy celesta notes | `weather === 'rain'` (`flow >= 40`) | 16 (44 s) | -21 |
| `last_call` | `last_core` | Warm resolving Rhodes turnaround + brush ride | Final service window | 8 (22 s) | -18 |
| `closing_tally` | `close_core` | Sparse Rhodes + nylon acoustic harmonics | Report / end-of-day sheet | 8 (26 s) | -19 |
| `evening_decorate` | `eve_base` | Acoustic nylon guitar + warm bass + soft Rhodes | Build / Upgrades / Regulars | 16 (50 s) | -19 |
| `evening_decorate` | `eve_chime` | Gentle marimba / wind-chime fills | Active decorating or upgrade | 16 (50 s) | -23 |
| `festival` | `fest_base` | Soft frame drum + shamisen bass + warm chords | Day 7 Festival (`flow >= 0`) | 16 (40 s) | -19 |
| `festival` | `fest_perc` | Hyoshigi wood clappers + festival shaker | Festival `flow >= 30` | 16 (40 s) | -21 |
| `festival` | `fest_lead` | Shinobue bamboo flute + koto festival melody | Festival `flow >= 65` | 16 (40 s) | -19 |
| `season_overlays` | `ssn_spring` | Sakura koto + delicate wind bells | Spring (`morning`/`evening`) | 8 (22 s) | -22 |
| `season_overlays` | `ssn_summer` | Marimba pulse + airy warm pad | Summer (`morning`/`evening`) | 8 (22 s) | -22 |
| `season_overlays` | `ssn_autumn` | Warm muted shamisen + mellow Rhodes counter | Autumn (`morning`/`evening`) | 8 (22 s) | -22 |
| `season_overlays` | `ssn_winter` | Music-box celesta + soft sleigh-jingle brush | Winter (`morning`/`evening`) | 8 (22 s) | -22 |

**1.0 Music Runtime Math:** Sum of unique composed stem files = `52*2 + 25 + 44*5 + 22 + 26 + 50*2 + 40*3 + 22*4` = **~705 s (~11.75 minutes)** of unique audio assets (~4.5 minutes of base music beds), yielding **35+ minutes** of non-repetitive adaptive playback across seasons, weather, and flow tiers.

### 3.4 Reward Stingers (Beat-Aligned + Ducking)

- **Small (`stinger_perfect`):** 3-note ascending Cmaj9 celesta/marimba ripple (`450 ms`), triggers immediately, ducks music `-3 dB`.
- **Medium (`stinger_goal` / `stinger_combo`):** 4-note pentatonic koto + bell flourish (`700 ms`), ducks music `-4.7 dB`.
- **Large (`stinger_tier` / `stinger_opening`):** 2.5–3.6 s celebratory koto + Rhodes cadence, quantized to next quarter-note beat, ducks music `-8 dB`.

---

## 4. Complete SFX & Ambience List

Priorities: `P0` = never drop (player touch/cook/outcome), `P1` = primary feedback, `P2` = character/event color, `P3` = ambience.

| Cue ID | Trigger / Gameplay Verb | Category | Duration | Variations | Priority | Cooldown / Cap | Haptics |
|---|---|---|---|---|---|---|---|
| `cook_ladle` | Ladle hot broth into bowl | Bowl verb | 260 ms | 3 | P0 | 80 ms / max 2 | 10 ms |
| `cook_simmer_loop` | Hold broth heat active | Bowl verb | Loop 1.8 s | 1 | P1 | Max 1 active | Pulse @ green |
| `cook_broth_ready` | Broth reaches sweet spot | Bowl verb | 220 ms | 2 | P0 | 120 ms / 1 | 12 ms |
| `cook_noodle_drop` | Drop noodle basket into water | Bowl verb | 240 ms | 3 | P0 | 80 ms / max 2 | 12 ms |
| `cook_drain` | Lift and shake noodle basket | Bowl verb | 320 ms | 3 | P0 | 100 ms / max 2 | [10,20,10] |
| `cook_topping_plop` | Add topping (`chashu..corn`) | Bowl verb | 140 ms | 4 | P0 | 45 ms / max 3 | 8 ms |
| `cook_bowl_set` | Ceramic bowl placed on counter | Bowl verb | 180 ms | 3 | P0 | 80 ms / max 2 | 14 ms |
| `cat_slurp` | Cat eats noodles at stool | Bowl verb | 480 ms | 4 | P2 | 2500 ms / max 1 | None |
| `cat_purr` | Happy cat purr while eating/pet | Bowl verb | Loop 1.6 s | 2 | P2 | 1500 ms / max 1 | Soft 20 ms |
| `coin_pop` | Tip coin pops or collected | Bowl verb | 170 ms | 4 | P1 | 50 ms / max 3 | 8 ms |
| `tip_chime` | Combo / generous tip bonus | Bowl verb | 300 ms | 3 | P1 | 150 ms / max 2 | 12 ms |
| `heart_bloom` | Regular affection up / greet | Bowl verb | 340 ms | 2 | P1 | 250 ms / max 2 | 10 ms |
| `cook_perfect` | Bowl served at quality >= 90 | Outcome | 450 ms | 2 | P0 | 200 ms / 1 | [10,30,15] |
| `cook_ok` | Bowl served and accepted | Outcome | 280 ms | 2 | P0 | 200 ms / 1 | 10 ms |
| `cook_oops` | Scorched / failed bowl (gentle) | Outcome | 360 ms | 2 | P0 | 250 ms / 1 | None |
| `ticket_clip` | New order bubble / ticket arrives | Kitchen | 130 ms | 3 | P1 | 200 ms / max 2 | None |
| `ui_tap` | Valid button/tab hit ONLY | UI | 55 ms | 2 | P0 | 35 ms / max 2 | 6 ms |
| `ui_back` | Cancel / close panel | UI | 75 ms | 1 | P1 | 50 ms / 1 | None |
| `ui_card_flip` | Morning special / upgrade card | UI | 190 ms | 3 | P1 | 80 ms / max 2 | 8 ms |
| `ui_sheet_slide` | Drawer / album / report slide | UI | 220 ms | 2 | P1 | 120 ms / 1 | None |
| `ui_stamp` | Goal checked / day saved stamp | UI | 210 ms | 2 | P1 | 150 ms / 1 | 15 ms |
| `ui_build_place` | Place furniture on grid | Build | 190 ms | 3 | P0 | 60 ms / max 2 | 14 ms |
| `ui_build_rotate` | Rotate stool or decor | Build | 90 ms | 2 | P1 | 60 ms / 1 | 6 ms |
| `ui_build_sell` | Sell furniture piece | Build | 210 ms | 2 | P1 | 100 ms / 1 | 8 ms |
| `ui_build_nudge` | Invalid placement (soft wood knock) | Build | 110 ms | 1 | P1 | 150 ms / 1 | None |
| `amb_alley_dusk` | Night breeze, crickets, lantern sway | Ambience | Loop 24 s | 1 | P3 | 1 continuous | None |
| `amb_rain` | Awning rain patter + street puddle | Ambience | Loop 24 s | 1 | P3 | 1 continuous | None |
| `amb_festival` | Warm crowd murmur + distant bells | Ambience | Loop 28 s | 1 | P3 | 1 continuous | None |
| `amb_kitchen_sizzle` | Soft broth simmer + rising steam | Ambience | Loop 18 s | 1 | P3 | 1 continuous | None |
| `ev_door_noren` | Cat walks through noren curtain | Event | 220 ms | 3 | P2 | 300 ms / max 2 | None |
| `ev_rain_onset` | Soft distant thunder + rain swell | Event | 1400 ms | 1 | P2 | Once per event | None |
| `ev_critic_arrive` | Crisp notebook snap + low koto note | Event | 600 ms | 1 | P1 | Once per event | 15 ms |
| `ev_kitten_trip` | Rapid tiny paw patter + soft chirp | Event | 420 ms | 2 | P2 | 1000 ms / 1 | 8 ms |
| `ev_stray_peek` | Tentative soft bell + quiet meow | Event | 500 ms | 2 | P2 | 1000 ms / 1 | None |
| `ev_rush_bell` | Warm shopkeeper bell at rush peak | Event | 480 ms | 1 | P1 | 8000 ms / 1 | 12 ms |
| `ev_cat_yawn` | Sleepy cat wanders off (lost patience) | Event | 380 ms | 2 | P2 | 1500 ms / 1 | None |
| `prog_goal_done` | Tier objective completed | Fanfare | 700 ms | 1 | P0 | 500 ms / 1 | [10,25,10] |
| `prog_recipe_unlock` | New broth / recipe unlocked | Fanfare | 950 ms | 1 | P0 | 500 ms / 1 | [12,25,15] |
| `prog_staff_hire` | New staff cat joins shop | Fanfare | 850 ms | 1 | P0 | 500 ms / 1 | 14 ms |
| `prog_regular_bond` | Regular cat perk / gift unlocked | Fanfare | 900 ms | 1 | P1 | 500 ms / 1 | [10,30,15] |
| `prog_tier_expand` | Shop expands to next tier | Fanfare | 2200 ms | 1 | P0 | 1000 ms / 1 | [15,30,15,30,20] |
| `prog_grand_opening` | 5-star Grand Opening milestone | Fanfare | 3600 ms | 1 | P0 | 2000 ms / 1 | [20,40,20,40,30] |

*Total SFX inventory:* **42 cues (~95 individual audio slices)** packed into 3 sprites plus 4 looping ambience files. Note: `ui_tap` fires **only inside real button/card handlers**, deleting `main.ts:35`.

---

## 5. Cat Voice Design

`packages/sim/src/breeds.ts` defines 5 named breeds/traits (`calico`/`picky`, `siamese`/`impatient`, `ginger`/`generous`, `tuxedo`/`night-owl`, `ragdoll`/`spice-lover`) plus `neutral` walk-ins. Grand Hall (`shop.ts:85`) seats up to 18 cats simultaneously, so voice restraint is critical.

### 5.1 Personality Voice Mapping

| Breed / Trait (`breeds.ts`) | Pitch Offset | Signature Gestures | Vocal Character |
|---|---|---|---|
| `siamese` (`impatient`) | `+15%` (~680 Hz) | Quick double-chirp on order; soft sleepy sigh on walk-off | Bright, nasal-cute, crisp (`140–220 ms`) |
| `ginger` (`generous`) | `-8%` (~440 Hz) | Warm open *mrow* on sit; rich purr when tipping | Round, affectionate, relaxed (`240–320 ms`) |
| `calico` (`picky`) | `+5%` (~560 Hz) | Rising inquisitive *mrrp?* on order; proud purr on >= 90 | Expressive rising inflection (`180–260 ms`) |
| `tuxedo` (`night-owl`) | `-15%` (~390 Hz) | Short calm *mhm* chirp; low steady purr | Suave, understated, velvety (`160–240 ms`) |
| `ragdoll` (`spice-lover`) | `-4%` (~480 Hz) | Breathy soft trill on greet; happy enthusiastic slurp | Airy, soft vibrato (`220–300 ms`) |
| `neutral` / `kitten` / `critic` | `0%` / `+28%` / `-18%` | Single warm meow / tiny high squeak / stern *hmph-mrr* | Clear event readability without screech |

### 5.2 Anti-Annoyance & Repetition Controls

1. **Offline formant-preserved pool:** Author 5 distinct takes per gesture (`meow`, `chirp`, `slurp`, `purr`, `yawn` = 25 clips) and generate breed registers offline using `ffmpeg rubberband=pitch=<ratio>:formant=preserved:pitchq=quality` so low/high breeds sound natural rather than chipmunked.
2. **Non-repeating runtime shuffle:** Use a shuffle-bag per gesture that blocks repeating the last 2 indices, plus subtle runtime `playbackRate` jitter (`0.95..1.05`, ~±0.85 semitones) and random gain trim (`-2.0..0 dB`).
3. **Strict polyphony & rate limits:**
   - **Voice bus cap:** Maximum **2 concurrent** one-shot vocals (`meow` / `chirp` / `slurp`); `purr` capped at **1 active loop** (only on player hover/pet or hero serve).
   - **Global vocal cooldown:** Minimum **1,200 ms** between any two cat meows/chirps across the entire room (**1,800 ms** when > 8 seats are occupied or speed >= `x2`).
   - **Per-cat cooldown:** A single `customerId` cannot vocalize again within **4,500 ms**, except on explicit player greet/pet.
   - **Slurp budget:** Play `cat_slurp` on ~35% of serves (always on player-cooked hero bowls and named regulars), capped at **1 slurp per 2,500 ms**.

---

## 6. Production Pipeline Decision

### 6.1 Pure Procedural vs. Sampled/Generated vs. Hybrid

| Dimension | A. Pure Procedural (Today) | B. Pure Sampled/Generated | C. Hybrid (Recommended) |
|---|---|---|---|
| **Bundle size** | 0 KB | ~5–8 MB | **~4.3 MB** 1.0 total (**~0.75 MB** initial) |
| **Cozy warmth** | Thin; bare oscillators cannot render acoustic Rhodes, broth, ceramic, or cats | Rich organic atmosphere | Rich acoustic music/foley/cats + crisp instant UI clicks |
| **Resilience** | Never fails to load | Silent if CDN/decode fails | **Zero-failure:** upgraded `synth.ts` fills any missing/unloaded cue |
| **Test & code reuse** | Preserves `synth.ts` & `manager.test.ts` | Replaces existing synth | Reuses `AudioContextLike` & `manager.test.ts` untouched |

**Decision: Option C — Hybrid.** Keep `synth.ts` (fixed with smooth gain ramps) as the zero-latency boot/UI/fallback layer; produce real multi-stem music, ambience loops, foley SFX sprites, and cat voice sprites.

### 6.2 Lab Audio Tool Options, Licensing & Provenance

Audited from the lab's own tool notes:

| Lab Tool / Source | Capability | Cost / Execution | Licensing & Provenance Verdict (`MIT` Public Free Game) |
|---|---|---|---|
| **Google `lyria-3.5`** | Original music loops & stems | Google API (verify live pricing) | Avoid game/franchise prompt words (`RECITATION` filter). **Gate:** verify current Gemini/Lyria API public-distribution & SynthID terms before shipping. |
| **fal `elevenlabs/sound-effects/v3`** | Foley SFX & 30s seamless ambience beds | ~$0.02/hit, ~$0.06/30s loop (verify live page before spend) | **Must use paid fal/ElevenLabs API** (free ElevenLabs tier bans commercial use & requires attribution). Record request IDs in provenance manifest. |
| **Local Python (`numpy`/`scipy`) + `ffmpeg` (`rubberband`, `loudnorm`) + `songsee`** | Loop folding, formant pitch shifts, UI ticks, brown-noise/rain beds, LUFS/spectrogram QA | **$0** (`media-run` / the build host or CPU) | **Cleanest license:** 100% original/ownable, zero third-party restrictions. |
| **Owner / CC0 Acoustic Foley** (ceramic bowl, water ladle, wooden clack, mic/CC0 cats) | Hero cooking verbs & organic cat voices | **$0** | **CC0 1.0** or owner-recorded -> fully compatible with free public hosting & MIT repo. |
| **Local AudioCraft (`MusicGen`/`AudioGen`)** | Local GPU generation | $0 compute | **REJECT for shipped assets:** AudioCraft code is MIT, but **model weights are CC-BY-NC 4.0** (non-commercial + attribution). Conflicts with `package.json` `MIT` license and restricts future donations/merch. |
| **Local `HeartMuLa`** | Vocal song generator (8–16 GB VRAM) | $0 compute | **Skip:** designed for vocal songs, ill-suited to clean instrumental lo-fi stems. |
| **Suno AI** | Mixed full tracks | Paid sub | **REJECT:** free tier non-commercial; Pro outputs full mixes requiring lossy stem splitting + unclear dataset provenance. |

**Recommended Production Stack:**
1. **SFX & Cat Voices:** Owner-recorded kitchen/cat foley + verified **CC0** samples, shaped and formant-tuned locally via Python + `ffmpeg rubberband`; fill any gaps (e.g., crowd murmur, rain awning) via paid **fal `elevenlabs/sound-effects/v3`** (~$2–$5 total).
2. **Music Stems:** Prototype with **`lyria-3.5`** (or compose clean MIDI/VST/DAW stems locally if Lyria API terms conflict with MIT bundling), then loop-fold locally (`target_len + crossfade` circular fold from the lab's music notes) and QA every stem with `songsee` + `ffmpeg loudnorm`.
3. **Provenance:** Keep raw 48 kHz `.wav` masters out of `apps/game/public/`. Commit compressed `.webm`/`.m4a` assets alongside `apps/game/audio-provenance.json` (recording source type, prompt/mic origin, fal/Gemini request ID, license, SHA-256, measured LUFS) and `ASSETS_LICENSE.md`.

### 6.3 Browser Formats, Safari/iOS Compatibility, Sprites, Lazy Loading & Budget

- **Dual-container codec strategy:**
  - **Primary (Chrome, Firefox, Edge, Android):** **Opus in WebM (`.webm`)** — `64 kbps` stereo for music stems (`48 kbps` mono for bass/perc stems), `48 kbps` mono for SFX/voice sprites.
  - **Fallback (Safari / iOS WebKit):** **AAC-LC in MP4/M4A (`.m4a`)** — `96 kbps` stereo / `64 kbps` mono. Safari/iOS WebKit hardware-decodes `.m4a` reliably across iOS versions via `AudioContext.decodeAudioData`, whereas `.ogg` Opus and WebM Opus containers have historic/version-dependent WebKit decode failures.
  - **Boot feature probe:** At unlock, test `decodeAudioData` on an embedded 120-byte WebM/Opus header probe (not just `canPlayType`); fall back to `.m4a` if decode rejects.
- **Loop-point engineering (eliminates AAC gap clicks):** AAC encoders prepend `1024–2112` priming samples and trailing frame padding, causing an audible click if looped via `AudioBufferSourceNode.loop = true`. **Rule:** Never use `loop = true` on compressed music stems. Render every stem as `(bars * barSeconds) + 0.120s` overhang, strip known priming offset on decode if needed, and schedule each bar-cycle on the WebAudio clock with a **30 ms equal-power overlap** at exact `bars * barSeconds`. Ambience loops (18–28 s) alternate two sources with **500 ms crossfade overlaps**.
- **Audio sprites:** Bundle short cues into 3 sprites (`sfx-core`, `sfx-voices`, `sfx-events`) with JSON `{ start, duration }` maps and **40 ms zero-padded silence** between slices to prevent codec frame bleed.
- **Lazy loading & `/nyan-noodle/` subpath (`e2e:subpath`):** Resolve every asset path via `${import.meta.env.BASE_URL}assets/audio/...` (never root-relative `/assets/...`).
  - **Phase 0 (eager on first gesture, ~0.75 MB):** `sfx-core`, `title` stems, `amb_alley_dusk`.
  - **Phase 1 (idle background fetch after Title ready, ~2.1 MB):** `service_main` stems, `sfx-voices`, `amb_kitchen_sizzle`, `last_call`, `closing_tally`, `evening_decorate`.
  - **Phase 2 (on-demand before Festival/Rain/Season change, ~1.45 MB):** `festival` stems, `svc_rain`, `amb_rain`, `amb_festival`, `season_*`, `sfx-events`.
- **Total 1.0 download budget (hard ceiling `6.0 MB`):**

| Asset Pack | Opus (`.webm`) Size | AAC (`.m4a`) Fallback Size | Load Phase |
|---|---|---|---|
| `sfx-core` (24 cues, ~55 slices) | ~180 KB | ~240 KB | Phase 0 (eager) |
| `sfx-voices` (25 cat vocal slices) | ~160 KB | ~210 KB | Phase 1 (lazy) |
| `sfx-events` (fanfares + event cues) | ~190 KB | ~250 KB | Phase 2 (lazy) |
| `ambience` (4 loops, mono) | ~750 KB | ~980 KB | Phase 0/2 (lazy) |
| `music` (~11.75 min stems @ 48–64 kbps) | ~3.00 MB | ~3.90 MB | Phase 0/1/2 (lazy) |
| **Total per client (single format)** | **~4.28 MB** | **~5.58 MB** | **Under 6.0 MB ceiling** |

---

## 7. Runtime Architecture (Engineer Spec)

Preserve `scripts/architecture.test.mjs` (`MAX_LINES = 400`) by modularizing `apps/game/src/audio/` into clean single-responsibility files (`~80–220` lines each):

| Module | Responsibility | Est. LOC |
|---|---|---|
| `cues.ts` | Typed `CueId`, `MusicStateId`, `AmbienceId`, priorities, cooldowns, sprite map | ~160 |
| `buses.ts` | 5-bus WebAudio graph, dynamics compressor, ducking envelopes | ~130 |
| `scheduler.ts` | WebAudio bar-clock music scheduler, vertical hysteresis, twin ambience fader | ~220 |
| `voices.ts` | Voice cap (12), priority stealing, shuffle-bag, `x1..x16` wall-clock throttle | ~160 |
| `sprites.ts` | `.webm`/`.m4a` probe, `BASE_URL` lazy loader, decode cache | ~150 |
| `haptics.ts` | Safe `navigator.vibrate` adapter gated on settings & speed | ~60 |
| `manager.ts` | Public facade (`unlock`, `play`, `setMusicState`, `setFlow`, `snapshot`) | ~200 |
| `synth.ts` | Upgraded ramp-smoothed fallback synth + `AudioContextLike` interfaces | ~270 |

### 7.1 Bus Graph & Ducking

```text
Music stems ──► [musicBus] ──► [musicDuck] ──┐
Ambience    ──► [ambBus]   ──► [ambDuck]   ──┼──► [masterLimiter] ──► [masterGain] ──► destination
SFX sprites ──► [sfxBus]   ──────────────────┤     (DynamicsCompressor:
Cat voices  ──► [voiceBus] ──────────────────┘      thresh -3 dB, knee 6, ratio 4:1, attack 3 ms)
```

- **Ducking curves:**
  - *Stingers/Fanfares (`prog_*`, `cook_perfect`):* `musicDuck` ramps to `0.58` (`-4.7 dB`) in `35 ms`, holds for stinger duration, releases over `450 ms`.
  - *Pause overlay (`pause.ts`):* `musicDuck` -> `0.38` (`-8.4 dB`), `ambDuck` -> `0.25`, pause active `cook_simmer_loop` and `cat_purr` loops immediately.
  - *Cat voice (`meow`/`chirp`):* `ambDuck` dips `0.82` (`-1.7 dB`) for `300 ms` so meows stay legible over rain.

### 7.2 Voice Limiting, Priorities & `1x..16x` Speed Protection

- Maintain an active-voice list capped at **`MAX_VOICES = 12`** (`sfx` + `voice` combined). Category caps: `voice <= 2`, `coin_pop <= 3`, `cook_topping_plop <= 3`.
- If full, reject incoming `P2`/`P3`; if `P0`/`P1` arrives, stop the oldest active voice with strictly lower priority.
- **Speed-up guard (`ShopScene.ts` `speed` `1..16`):** Cooldowns in `voices.ts` use real wall time (`performance.now()`), NOT sim `beat`. At `speed >= 4`, clamp `coin_pop` cooldown to `120 ms`, `meow` cooldown to `2,000 ms`, and mute `cat_slurp` so fast-forward sounds crisp instead of buzzing.

### 7.3 WebAudio Music Scheduler, Mobile Lifecycle & Haptics

- **Lookahead clock:** A `100 ms` timer schedules upcoming bar cycles and stem loops `0.35 s` ahead onto `ctx.currentTime`. Vertical stem fades (`svc_perc`, `svc_arp`, `svc_lead`) use `gain.setTargetAtTime(target, ctx.currentTime, 0.35)` — smooth 1-second sweeps with zero clicks.
- **iOS/mobile lifecycle:** Keep a permanent passive listener on `pointerdown` / `touchend` / `keydown` that checks `ctx.state !== 'running'` (handles Safari `'interrupted'` after calls/lock screen) and calls `ctx.resume()`. Attach `document.addEventListener('visibilitychange', ...)` and `pagehide` to ramp `masterGain` to `0` in `40 ms` and call `ctx.suspend()` when hidden.
- **Touch pause & panel sizing:** Add a dedicated top-right Pause/Sound button (`>= 24x24` native px) visible in all service/meta scenes so phone players can adjust or mute audio without `ESC`. Enlarge `settingsPanel.ts` stepper targets to `>= 28x18` native px.
- **Haptics (`haptics.ts`):** Trigger `navigator.vibrate(pattern)` on `P0` cook/serve/upgrade cues when `settings.haptics && !settings.muted && speed <= 2` (silently no-ops on unsupported iOS Safari). Zero vibration on failed bowls.
- **Settings & fallback compatibility:** Keep `AUDIO_SETTINGS_KEY = 'nyan-noodle/settings'` and `{ master, music, sfx, muted }` schema (`settings.ts`) so `settings.test.ts` and `e2e/audio.spec.ts` keep passing unchanged; add optional `haptics: boolean` (`default true`), `ambienceScale: number` (`default 0.85`), and `voiceScale: number` (`default 0.9`) with safe `parseAudioSettings()` fallbacks. Keep `synth.ts` (`AudioContextLike` + `manager.test.ts`) intact and fix its `setValueAtTime` zero-ms cutoffs to `6 ms` attack / `40 ms` release `linearRampToValueAtTime` ramps so fallback/unloaded cues never click.

---

## 8. Acceptance Tests & Human Listening Checklist

### 8.1 Automated CI Gates

1. **Cue map & fallback coverage (`apps/game/src/audio/cues.test.ts`):** Imports all sim events, cooking steps/verdicts, shop/build events, and music states; fails if any gameplay trigger lacks a `CueId`, sprite offset entry, or `synth.ts` fallback.
2. **Asset loudness, clipping & loop-seam validator (`scripts/validate-audio.mjs`):** Uses `ffmpeg -af ebur128=peak=true,astats` on every file in `apps/game/public/assets/audio/` — fails if true peak `> -1.0 dBTP`, integrated LUFS drifts `> ±1.5 LU` from category target (`-18` music / `-20` ambience / `-14` SFX), DC offset `> 0.005`, total active download exceeds `6.0 MB`, or stitched loop seam RMS delta exceeds `3 dB`. Generate `songsee` multi-panel spectrograms for PR review.
3. **Scheduler & voice-limiter unit tests (`scheduler.test.ts`, `voices.test.ts`):** Runs against fake `AudioContextLike` virtual clock to verify bar-boundary swaps, `flow` hysteresis (`25`/`20`, `55`/`50`, `80`/`74`), stinger ducking envelopes, `P0` > `P2` stealing, and `x16` wall-clock throttling.
4. **Multi-engine WebKit + Chromium subpath e2e (`e2e/audio.spec.ts` + `e2e/hosting.spec.ts`):** Add a Playwright `webkit` project target verifying `decodeAudioData` succeeds on all `.m4a` assets (and Chromium on `.webm`) under `VITE_BASE=/nyan-noodle/`, zero failed HTTP requests, settings persist across reload, and `visibilitychange` suspends audio.

### 8.2 Owner Human Listening Checklist (Phone Speaker & Headphones)

- [ ] **Phone speaker @ 50% volume:** Rhodes chords and bass body stay audible without speaker buzz; bowl verbs (`ladle`, `drain`, `topping`, `bowl_set`) punch cleanly over music; cat meows sound endearing, never piercing.
- [ ] **Headphones @ normal level:** Listen through 3 full loops of `title`, `service_main`, `evening_decorate`, and `amb_alley_dusk` — zero seam clicks, pops, or DC thumps.
- [ ] **Dynamic flow ramp:** Play one complete ~3-minute service day from slow open -> rush -> last call -> report -> evening; verify vertical stems enter musically on bars and stingers never pump.
- [ ] **Fatigue & speed stress test:** Play 3 consecutive days (and toggle `x4`/`x16`); confirm empty floor taps are silent, `coins` don't harsh-stack, lost cats yawn gently instead of chiming coins, and repeated meows stay pleasant.
- [ ] **Mobile interruption drill:** Background browser tab, lock phone for 10 s, return and tap screen — audio pauses cleanly when hidden and resumes cleanly on return.

---

## 9. Scope Tiers

| Area | Vertical Slice (Milestone 1) | Full 1.0 | Post-1.0 |
|---|---|---|---|
| **Music** | 1 adaptive track (`service_main`, 4 stems) + fallback `title`/`evening` | All 8 states, 4 seasonal colorings, `svc_rain`, 3 stinger sizes | Acoustic tier reverb profiles, endless generative chord voicings |
| **SFX** | ~25 cues (full bowl verb chain, core UI, 2 stingers) | Full 42 cues (~95 slices in 3 sprites) | Personalized chimes for max-affection regulars, delivery scooter cues |
| **Ambience** | 1 bed (`amb_alley_dusk`) | 4 beds (`alley`, `rain`, `festival`, `kitchen_sizzle`) | Tier-reactive outdoor/indoor street balance |
| **Cat Voices** | 3 base meows + 1 purr + 1 slurp | All 5 breed profiles + kitten/critic/yawn (25 clips) | Expressive hero vocalizations on regular story beats |
| **Runtime** | 5-bus graph, voice cap, bar scheduler, WebM+M4A loader, mobile Pause UI | Ducking, `x16` throttle, lazy phase cache, haptics, WebKit/LUFS CI gates | Camera-X stereo pan during Grand Hall service |

---

## 10. Work Breakdown, Risks & Open Owner Questions

### Epic A1 — Audio Engine & Mobile Foundation (5 tickets)

1. **A1.1 — 5-bus WebAudio graph, safety limiter & `synth.ts` ramp fix** (deps: none)  
   - Extract `buses.ts`, wire `music`/`amb`/`sfx`/`voice` -> compressor -> `masterGain`; replace `setValueAtTime` cuts in `synth.ts` with `linearRampToValueAtTime` ramps.  
   - *Accept:* `skrun -- npm run check` green; all files <= 400 LOC; `manager.test.ts` + `buses.test.ts` pass.
2. **A1.2 — Voice limiter, priorities, `ShopSound` bugfixes & `x16` throttle** (deps: A1.1)  
   - Implement `voices.ts` (12-voice cap, `P0..P3` stealing, wall-clock cooldowns); remove `main.ts:35` global `click`; fix `shop/sound.ts` (`enter` != `sizzle`, lost `'leave'` != `coins`).  
   - *Accept:* `voices.test.ts` proves `x16` burst caps at <= 1 coin/120 ms and empty floor taps emit no `ui_tap`.
3. **A1.3 — WebAudio bar-clock adaptive scheduler & ducking** (deps: A1.1)  
   - Implement `scheduler.ts` (lookahead bar swaps, `flow` hysteresis, twin-source ambience overlap, stinger ducking envelopes).  
   - *Accept:* `scheduler.test.ts` verifies bar quantization, hysteresis, and overlap crossfades on virtual clock.
4. **A1.4 — Dual-format (`.webm`/`.m4a`) lazy sprite loader & subpath routing** (deps: A1.1)  
   - Implement `sprites.ts` (WebM Opus decode probe -> M4A fallback, `import.meta.env.BASE_URL` fetch, Phase 0/1/2 lazy load, automatic `synth.ts` fallback on load failure).  
   - *Accept:* `skrun -- npm run e2e:subpath` passes with zero failed requests; unit test verifies synth fallback on 404.
5. **A1.5 — Mobile Pause/Audio HUD button, iOS resume & haptics** (deps: A1.1)  
   - Add mobile-accessible Pause/Sound button across scenes, enlarge `settingsPanel.ts` touch targets, add `visibilitychange` + persistent iOS resume + `haptics.ts`.  
   - *Accept:* `e2e/audio.spec.ts` passes (`title-audio-settings.png` & mobile pause screenshot verified; reload persists settings).

### Epic A2 — Content Pipeline, Vertical Slice & QA Gates (5 tickets)

1. **A2.1 — Provenance manifest, `cues.test.ts`, LUFS validator & WebKit decode gate** (deps: A1.4)  
   - Build `scripts/validate-audio.mjs` (`ffmpeg ebur128`, clipping, loop seam, 6.0 MB budget), `cues.test.ts`, `audio-provenance.json`, and Playwright WebKit decode spec.  
   - *Accept:* `skrun -- npm run check` + WebKit audio e2e green on slice placeholder assets.
2. **A2.2 — Vertical slice SFX sprite (~25 cues) & `amb_alley_dusk`** (deps: A1.2, A2.1)  
   - Record/generate and `ffmpeg`-master bowl verb chain, core UI, and dusk alley bed; verify spectrograms with `songsee`.  
   - *Accept:* `validate-audio.mjs` green (`-14`/`-20 LUFS`, `<= -1.0 dBTP`); owner phone+headphone sign-off.
3. **A2.3 — Vertical slice adaptive `service_main` (4 stems)** (deps: A1.3, A2.1)  
   - Produce and loop-fold `svc_base`, `svc_perc`, `svc_arp`, `svc_lead` (88 BPM C maj) in `.webm` + `.m4a`; wire `flow` meter.  
   - *Accept:* 3-loop headphone seam check + `validate-audio.mjs` green.
4. **A2.4 — Full 1.0 music states, festival, rain, seasons & fanfares** (deps: A2.3)  
   - Produce `title`, `morning`, `last_call`, `closing_tally`, `evening_decorate`, `festival`, `svc_rain`, 4 `season_*` stems, and 6 fanfares inside `6.0 MB` budget.  
   - *Accept:* Total Opus bundle `<= 6.0 MB`; `validate-audio.mjs` + `e2e:subpath` green.
5. **A2.5 — Full 5-breed cat voice pack (25 clips) & final mix pass** (deps: A1.2, A2.2)  
   - Produce `rubberband`-tuned cat vocals per breed/trait, wire all 42 cues across scenes/events, complete owner listening sign-off.  
   - *Accept:* `cues.test.ts` 100% covered; owner checklist signed off on phone and headphones.

### Top Risks & Mitigations

- **AI music license / `RECITATION` terms (`lyria-3.5`):** Confirm Gemini/Lyria commercial & MIT-compatible bundling terms before generation; fallback is $0 CC0 samples + local DAW/Python synthesis with zero license encumbrance.
- **Safari/iOS loop stutters or audio lockups:** Mitigated by `.m4a` fallback, scheduled bar-clock overlaps (never raw compressed `loop = true`), and persistent resume + `visibilitychange` handling.
- **Asset bloat slowing initial mobile load:** Enforced by Phase 0 (`~0.75 MB`) eager load and `6.0 MB` hard cap in `validate-audio.mjs`.

### Open Owner Questions (with Recommendations)

1. **Hybrid sampled/generated audio vs. pure procedural synth?**  
   *Recommendation:* **Hybrid.** Pure synth cannot deliver cozy acoustic warmth at 1.0 quality; retaining `synth.ts` as fallback protects offline play and existing tests.
2. **Approve a small one-time audio generation trial cap vs. $0 pure local/CC0?**  
   *Recommendation:* **Approve up to $10 total one-time** (within the $15/day media cap) for `fal elevenlabs/sound-effects/v3` ambient/foley gaps and `lyria-3.5` trials *only after* verifying live terms/pricing; otherwise build 100% from owner/CC0 foley + local `ffmpeg` DSP ($0).
3. **Ship dual `.webm` + `.m4a` assets (~4.3 MB / ~5.6 MB) vs. Opus-only?**  
   *Recommendation:* **Dual `.webm` + `.m4a`.** Ensures identical playback on iPhone Safari and Android/Desktop while each client downloads only one format.
4. **Keep 3 primary volume sliders (`Master`/`Music`/`SFX`) or expose `Ambience` & `Voices` sliders?**  
   *Recommendation:* **Keep 3 primary sliders + Mute** (and a simple `Haptics` toggle) so mobile settings stay compact and `e2e/audio.spec.ts` stays clean; scale `Ambience` from Music and `Voices` from SFX internally.
5. **Default mobile haptics ON or OFF?**  
   *Recommendation:* **ON by default** on touch devices (crisp 6–15 ms pulses on positive cooking/serve/upgrade actions only; suppressed when muted or fast-forwarding).
