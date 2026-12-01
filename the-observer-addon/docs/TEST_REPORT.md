# Test Report

Everything below was run in this project's build environment. Results are copied from the logs of those runs; nothing
here is projected or assumed. Where something could not be tested, it says so (§8).

## 1. Environment and method

| Item | Value |
|---|---|
| Server | Bedrock Dedicated Server **1.26.52.3** for Linux (official build), a fresh test world per run (seed 424242, normal world generation) |
| Script APIs | `@minecraft/server` 2.10.0, `@minecraft/server-ui` 2.2.0 (stable, no experiments) |
| Test players | GameTest simulated players (`@minecraft/server-gametest` 1.0.0-beta), used **only** by the separate test pack `tests/bds/testkit_BP` |
| Harness | `tests/bds/run_bds.py`: installs both packs into the world, drives a scenario over the server console, collects `[OTEST]` lines and every content-log/script error |
| Event channel | the add-on reports what it does (`start`, `end`, `ledger`, `body`, `discovery`, `strike` …) through `/scriptevent observer_evt:*`, only while dev tracing is on; tests assert on those events and on the world itself (blocks, entities, items, health) |

The harness patches **only the installed test copy** of the behaviour pack (one manifest dependency and one import of
the GameTest module) because simulated players are otherwise not visible to the add-on's `world.getAllPlayers()`. The
packs in `packs/` and `dist/` are not modified and do not depend on GameTest.

Test arena (`tests/bds/testkit_BP/scripts/arenas.js`): a 220 × 80 platform at y = 140 with an open field, trees, a
furnished house (door, torches, pumpkin, stonecutter), a 64 × 72 pool, a 20-block pillar, a 57-block 2 × 3 tunnel
inside solid stone at y = 125, a Nether platform, and (1.0.9) a dark cave room nine blocks high and a yard with three
sealed cages (a 1-block gap, glass walls, a closed door) and a six-block stone ridge.

### 1.1 First load in a game client (reported by the user)

The user imported the first build into a Windows client. The content log showed three errors, all in the resource pack
and therefore invisible to a dedicated server (which never loads resource packs) and accepted by the official schema
package:

| Error | Cause | Fix |
|---|---|---|
| `controller.animation.observer.state | states | hidden | animations | Required child not found` | the `hidden` state had `"animations": []` | the key is omitted when a state plays nothing (`tools/make_client_entity.py`) |
| `sound_effects | windup` and `| recoil`: `Allowed types: 'string'` | client-entity `sound_effects` were `{"effect": "…"}` objects | plain `"short name": "sound event"` strings, as in vanilla |

Both now also fail `tools/validate.mjs`. A new check, `tools/check_vanilla_shapes.py`, compares the JSON value type at
every position in our 15 entity / controller / render-controller / animation / particle / fog files with Mojang's
vanilla resource pack (`Mojang/bedrock-samples`, 839 files): run on the old files it flags both reported problems
(and nothing else of consequence), flagged one optional particle field (`plane_normal`, removed), and reports **0 mismatches** on this build.

## 2. Static verification

| Check | Tool | Result |
|---|---|---|
| Type check of all 37 script files against the official 2.10.0 / 2.2.0 typings | `tsc --checkJs` (`npm run typecheck`) | **0 errors** |
| JSON schema validation | `tools/validate.mjs` with the official `@minecraft/bedrock-schemas` 1.26.50 | **34 files valid**; 15 files hit known defects of the schema package itself and are listed in the validator with the reason (recipe catalog points at the brewing schema; loot typed as object; fog id; numeric geometry vectors; `part_visibility` arrays; `languages.json`) |
| Cross-references | `tools/validate.mjs` | OK: geometry ↔ bones in every animation, controller states ↔ animation short names, render controller ↔ textures/geometry, 26 sound events ↔ 39 `.ogg` files, particles, fogs, lang keys for every item/block/entity/UI string, recipes ↔ items, script IDs ↔ definitions, entity properties/events used by scripts |
| Resource-pack structure vs. vanilla | `tools/check_vanilla_shapes.py` against Mojang's `bedrock-samples` (839 vanilla files) | **17 files, 0 mismatches** (entity, controllers, render controllers incl. the eye layer, animations, all 9 particles, fogs) |
| New creature sounds | `ffmpeg` decode + level and spectrogram check | voice, presence, notice, shriek, vanish: no silence, no clipping (shriek peak lowered to 0.7 after the first render clipped at 1.0), reverb tails trimmed; spectrograms show the intended structure (creak pulses, swell-then-cut, accelerating clicks, rising harmonics, rip-then-thump) |
| Vanilla block IDs the add-on may touch | `tools/validate.mjs` against `@minecraft/vanilla-data` | **141 / 141** exist (found and fixed: `minecraft:terracotta` → `hardened_clay`; removed `end_gateway`) |
| Supplied assets preserved | `tools/integrate_supplied_assets.py`, `source_assets/supplied/SHA256SUMS.txt` | texture byte-identical; geometry bones/cubes/UVs identical; only the identifier was namespaced |
| Animation poses | `tools/render_model.py` (forward kinematics, matched against the supplied preview renders) | `docs/media/animation_states.png`, `docs/media/stalk_walk.gif`; stoop height 2.81 blocks |
| Packaging | `tools/build.py` | reproducible ZIPs (fixed timestamps/order), `dist/SHA256SUMS.txt` |

## 3. Runtime capability probes and calibration

Before building systems on an API, each assumption was probed on the server (`tests/bds/testkit_BP/scripts/proto.js`,
scenario `proto.txt`): **29 probes, 28 passed, 1 failed.**

Passed: chunk loading, simulated player spawn and visibility, Observer spawn, entity property write/read (readable the
*next* tick, not the same tick), still mode floats without gravity, teleport facing and `setRotation`, approach-mode
movement (≈ 1.49 b/s), pursue-mode speed (≈ 4.76 b/s), door placement/toggle permutations, raycast occlusion, large
world dynamic property, player dynamic property, personal sound, `/fog` push/remove, `/camerashake`, camera fade API,
particles, torch place/remove, effects, `applyDamage` from the Observer (20 → 16), biome query, absolute time, light
levels, cancelling a block break without drops, hit event with immunity (health stays 400), `getBlockAbove` semantics
(it **includes** the starting block — this changed the headroom code), despawn event.

**Failed: `retreat_mode_moves_away`** — the vanilla `avoid_mob_type` goal did not move the Observer away from a player
within 4 s. Walking away is therefore script-driven (`body.withdraw`, validated steps) and verified separately by
`withdraw_walks_away` (§5).

Movement calibration (`speed.js`, scenario `speed.txt`): steady speed ≈ **3.88 × multiplier²** blocks/s for this entity.

| `melee_box_attack` speed multiplier | 0.60 | 0.70 | 0.80 | 0.90 | 1.00 |
|---|---|---|---|---|---|
| measured b/s | 1.40 | 1.90 | 2.49 | 3.15 | 3.88 |

Shipped values: approach 0.62 (≈ 1.5 b/s, a creep), pursue 1.11 (≈ 4.6–4.8 b/s: faster than walking at 4.3, slower
than sprinting at 5.6). The engine's own melee hit is disabled (`damage 0`, reach 0); contact with a player at full
speed caused no native damage (`hurtEvents=0`), so all damage comes from the telegraphed scripted strike.

## 4. Performance

Scenario `tps.txt`: one simulated player walking for 180 s (36 five-second samples) with the director running on its
own. Measured twice: before and after the final fixes.

| Run | mean TPS | min TPS | median | natural encounters during the run |
|---|---|---|---|---|
| With The Observer (first build) | 20.00 | 19.99 | 20.00 | distant_watch, borrowed_sound |
| Baseline (`--no-addon`, test kit only) | 20.00 | 19.99 | 20.00 | — |
| With The Observer (final build) | 20.00 | 19.99 | 20.00 | distant_watch, snuffed_lights |
| Baseline (`--no-addon`), same session | 20.00 | 19.98 | 20.00 | — |

Every integration run also records the minimum TPS seen between tests; see §5. Client frame time was not measurable here.

## 5. Integration suite

`tests/bds/testkit_BP/scripts/suite.js` — 128 test groups (including setup and a status check) with 696 assertions, run in one session
(`scenarios/suite_full.txt`). Each group resets the target player's state, triggers or waits for an encounter, plays the
part of the player (looking, turning, sneaking, walking, breaking blocks, placing torches, using items) and asserts on
outcomes, discoveries, block states, entities, items, health and timing.

### 5.1 History

| Run | Pass | Fail | What the failures were |
|---|---|---|---|
| 1 | 93 | 28 | add-on bugs (door detection, relighting, pursuit result order, chalk not firing, tunnels never sealing because headroom probing was wrong) and test-design errors |
| 2 | 121 | 9 | borrowed-sound walk, home-visit torch count, closed-path strike reach, chalk, vigil |
| 3 | 136 | 3 | water placement, vigil home threshold |
| 4 | 140 | 6 | water surface (raycasts pass through water), carve candidates, escape timing, a strike miss at point-blank range |
| targeted re-runs after the fixes in §7 | 44 + 34 | 3 + 0 | the 3 were test-side (blocks broken faster than a hand can, health compared after regeneration) and were corrected |
| 5 (first release build) | 165 | 0 | all passed, including the new tests for walking away, occupied seals and multiplayer fairness. Its log then showed the carve opening facing away from the path; fixed and re-tested (13/13) |
| 6 (with the Config Wheel; stopped early) | — | 6 so far | door, home-visit and night-visit tests: the player's own door changes were no longer noticed. Cause: a loop timing bug (§7) that the new code's different load time exposed. The run was stopped and the bug fixed |
| 7 (1.0.1) | 173 | 0 | all passed: the earlier suite plus the Config Wheel tests (wheel on first join, See it now, encounter toggles) and the carve-direction check |
| targeted (1.0.2 creature update) | 41 | 0 | new tests for glowing eyes, vanish, auto-peek, lunge, *Closer Each Time* (held and reaching), the extended preview |
| 8 (1.0.2, first full run) | 190 | 3 | `animals_face_it` 2/4 (always borderline at 3/4: the cows' own AI turned them between updates — animals now stop and are re-aimed every 2 ticks: 4/4 three times in a row); both *Closer Each Time* tests: a second simulated player left over from an earlier test kept watching it, and any player's gaze freezes it (by design) — the tests now move other players out of range. Re-run of those tests after a witness test: 17 / 17 |
| 9 (1.0.2) | 193 | 0 | all passed, including the creature update (eyes, vanish, peeking, lunge, Closer Each Time) with the animal and test-isolation fixes |
| targeted (1.0.4: relentless attack, too close, taiga shadows, peek only from cover) | 55 + 42 + 18 | 4 + 4 + 0 | first passes: the encounter's long internal wait delayed the end of a too-close reaction (waits are now interruptible every 5 ticks); the test world's arena is itself a taiga, so "none outside taiga" was re-tested in a distant frozen-ocean area (this server has no `/fillbiome`); shadows were placed on the real terrain 63 blocks below the sky arena (they now prefer the player's height); a peek check ran where test trees stood ahead; a too-close test stopped short of the varying trigger distance |
| 10 (1.0.4, first full run) | 212 | 6 | *Borrowed Work* cut short by the too-close reaction, an *Echo Ahead* spot far below the platform, the *Closed Path* escape rule (see §7), and a peek test seen by a leftover second player — all fixed; re-runs 69 / 71 then 12 / 12 |
| final (1.0.4) | 218 | 0 | all passed, including the relentless attack, too-close reaction, taiga shadows and cover-only peeking |
| targeted (1.0.5: flare, learning, silence, pages, signs, inside, borrowed eyes, returns + regressions) | 57 + 65 | 4 + 1 | flare mid-attack did not end the attack, then its outcome was overwritten; the sign floor check used an API that does not exist; *It's Inside* had no room in a small house; one test lit its flare out of range (all in §7) |
| 11 (1.0.5, first full run) | 252 | 7 | the old *While You Slept* effigy draw (§7); the new tests run after all the old ones: a second player left parked in view of the test house (the add-on rightly refused to put up a sign or return an item where someone could watch), a torch left burning in the house by an earlier test (so the room was not dark — again correct), a flare still burning when the next test's creature arrived (it was driven off at once — correct), and a flinch that put it out of the next test flare's reach. The tests now clear the house and park other players far away |
| house sequence (1.0.5, the 15 house tests in suite order) | 60 + 59 | 2 + 4 | the leftover torch, then the escape-count fading bug (§7) |
| final (1.0.5) | 269 | 0 | all passed: the 1.0.4 suite plus the Flare, escape learning, the silence, its pages, signs, *It's Inside*, *Borrowed Eyes* and returned items |
| targeted (1.0.6: floating chase, climbing + chase/attack regressions) | 47 | 0 | all passed on the first run |
| 12 (1.0.6, first full run) | 277 | 3 | *The Closed Path* skipped once (deferred): its spot ahead is drawn from a wide random cone, and in the test's 2-wide tunnel most of that cone is rock — about 1 run in 30 found nothing (an old intermittent; in a real 1-wide tunnel it would skip far more often). It now searches along the corridor first; the Closed Path tests then ran 10 times in a row: 84 / 84 |
| 13 (1.0.6) | 277 | 1 | a taiga shadow was placed almost in the centre of the player's view and vanished the instant it appeared (an old intermittent: two of its eight search directions were only 25° off the view). Shadows now always appear 40°+ to the side and never within 35° of where the player looks; the shadow tests then ran 8 times in a row: 53 / 53 |
| 14 (1.0.6) | 277 | 2 | test ordering only: a flare from the previous test was still burning (they last 8 s) when the learning test began, and it used up the creature's one learned flinch, so the test's own flare drove it off (correct behaviour). The flare tests now wait for every flare to burn out; the three flare tests twice back to back: 47 / 47 |
| **final (1.0.6)** | **283** | **0** | all passed: the 1.0.5 suite plus the floating chase (surge, drift, the shoreline hover) and climbing (pillar, from the wall during the attack, over the top of a roof) |
| targeted (1.0.7: the Weeping Mire) | 19 + 22 + 20 + 21 | 5 + 4 + 1 + 1 | runs 1–2: looking at its watcher never counted — under the weeping trees its head reached into the canopy, where it could see out but nobody could see it (placement now checks the line of sight both ways, for every encounter); run 1 also: the last torn page found it still busy and gave up (it now waits up to a minute); run 3: a test retry after an aborted appearance hit its cooldown (test-side); run 4: a torn page found no visible spot 16–24 blocks behind the player in thick trees (it now tries from 8 blocks before falling back), and the test then read the removed entity (test-side) |
| targeted (1.0.7) | 26 | 0 | all passed |
| targeted (1.0.8: every attack floats; the Mire near spawn, never where you start) | 94 + 99 + 93 + 98 | 4 + 1 + 2 + 1 | run 1: the first biome tuning also took the taigas, and the test arena (a taiga) became Mire, which the new setup check caught (the field then counted as its home, so two Mire checks that compare "there" with "elsewhere" failed too) — the taigas were left out; the test could not write back a fresh world's unset spawn (test-side). Runs 2–4: the taiga-shadow test ran before any other shadow test, so the "first minute in the woods is quiet" clock had not started when it skipped time (test-side: it now waits for it); and the first-spawn guard's "no spawn point of their own" condition was wrong — every player has one — so it was dropped. Every float assertion (approach, lunge, strike and recoil in mid-air) passed in every run |
| **final (1.0.7)** | **306** | **0** | all passed on the first full run: the 1.0.6 suite (re-run because placement now checks the line of sight both ways) plus the Weeping Mire as its home (context, stage bonus, early grace, its watcher, too close at 9 blocks, the torn pages) |
| targeted (1.1.0: the music, the heartbeat, charging at it, the profile, hiding behind trees, Mire fuel + regressions) | 86 + 40 + 79 | 3 + 2 + 0 | run 1: the first auto-peek check failed once (a cover-side ambiguity in the test: the spot it chose already had cover on the other side), the tree peek never switched sides (the test encounter ended after 10 s, before it could) and the learned-charge check got no reading (the body stood beyond the 32-block charge range); run 2: two test-side problems (the learned habit set before the test's own player reset was wiped; a "stands without cover" check where a real tree remained) |
| full (1.1.0, first) | 370 | 5 | a real bug: hanging from a ceiling under 14 blocks away counted as "walked up to" at once, so it went straight into the standoff and was gone (now it has to be approached: closer than it first stood, less 4); and three test sensitivities in the busier full-suite state (a Witness Lens left in hand lowered the charge score to its floor — the "armed" rule working; a weight compared against an encounter not eligible while standing still; the open-ground placement at stage 3 sometimes the favoured bearing instead) — all re-run: 79 / 79 |
| full (1.1.0, second) | 374 | 1 | test-side: the "Peeking from cover" wheel test waited 15 s for its end, but behind a tree the peekaboo now runs up to 20 s; it waits 23 s now (re-run on its own: 18 / 18) |
| **final (1.1.0)** | **375** | **0** | all passed: the 1.0.9 suite plus the music cut while it is around and back after it has gone, the heartbeat and its tremor (none with camera effects off), charging at it (it attacks; it vanishes and sets an ambush that springs when the moment favours it; the decision weighs the light, health, company, what is held and what it has learned), the profile (habits learned with each repetition, where and when you play, light placed, encounters that get a reaction), hiding behind a real tree (body behind the trunk, looks round, ducks when seen, switches sides) and Mire wood burning in a furnace |
| targeted (1.1.1: sleep paralysis, the animals; then `suite_111.txt` with the house, sleep and presence regressions) | 36 + 37 + 38 + 39 + 66 | 2 + 1 + 0 + 0 + 0 | run 1: after the paralysis the player was left standing on the bed (the search for a floor cell beside it never reached the floor), and two animals drifted 0.2–0.5 blocks while meant to stand still; run 2: the drift fixed; then all passed, with the small-room fallback added (39) and the regressions (66) |
| full (1.1.1, first) | 405 | 4 | test-side: in the vigil it stood at the very edge of the test platform (x 1120), and the test, choosing a viewpoint 6 blocks from it as a searching player would, stood the simulated player in the air beyond the edge — it fell to its death; dead, it took no damage in two later groups (`relentless_full_strength`, `climb_attack_strikes_from_the_wall`: damage 0). The viewpoint now needs ground under it, and a test player who died is respawned before the next group (those groups re-run: 28 / 28) |
| **final (1.1.1)** | **409** | **0** | all passed: the 1.1.0 suite plus sleep paralysis (woken in the night under a fade, the night not skipped, held still, at the foot of the bed in view and stooped under the ceiling, looking at you, the head-turn that fails, gone in a blink, beside the bed, no harm, its discovery; cut short it gives everything back; never with camera effects off; from the Config Wheel; a small room, beside the bed) and the animals (the nearest first, each once, facing it, perfectly still, edging away and looking back, on their feet, the dog's growl and whine, the cat's hiss, let go, the off switch) |
| targeted (1.1.2: the user's recordings — its themes, the spotted sting, the whisper, the scream when it kills; with the music, Mire, paralysis, rage, lunge and vanish regressions) | 72 | 0 | all passed on the first run |
| **final (1.1.2)** | **414** | **0** | all passed on the first full run: the 1.1.1 suite plus its theme while it is around, the lurking theme in the Mire, the sting when it is spotted, the whisper when it is close and unseen, and the scream over the blow that kills |
| targeted (1.2.0: it rules them, Not Yours — three times over in runs 3–4) | 20 + 16 + 44 + 46 | 2 + 0 + 2 + 0 | run 1: one of the creatures was not sent away and the player was hurt; run 3: a creature standing between the player and it backed away from it — straight toward the player — and its weakness lapsed while it walked; it now backs away from both and stays harmless throughout. The remaining hits came from the named husk, which is left alone on purpose (test-side: only hits from those that answer to it count) |
| full (1.2.0) | 430 | 2 | a real bug: *In the Mire* stood behind a tree just outside the Mire (in a pale garden at its edge) — the tree search added in 1.1.0 never checked the biome; it now only takes a trunk inside the Mire. Test-side: another simulated player left standing elsewhere in the world could see two of the creatures it was sending away, so they rightly stayed; test players set aside now face away from everything. (The harness also reported a timeout: the scenario file was edited while that run read it.) |
| targeted (1.2.1: its watchers, closer while unwatched, its eyes, its rage; then twice over with the 1.2.0 groups) | 5 + 32 + 35 + 10 + 58 | 8 + 5 + 2 + 1 + 0 | run 1: the whole script failed to load on the server ("REGISTRY is not initialized"): the encounters' shared code now loads the creature module, which loaded the animals module, which loaded *Borrowed Eyes* — an encounter registering itself before the director existed (the Mire's leaf blocks failed with it, their custom component unregistered). Fixed by a dependency-free `world/walk.js`, and the validator now fails on any such chain. Run 2: a watcher's hold (one Slowness, 1.5 s) ran out and it walked on — to two blocks from the player at stage 4, and hit them; it is renewed every half second now, and closer than four blocks it steps back. Runs 3–4: test-side (the player turned to face two of the watchers it was meant not to see; a trigger read before the player looked away) |
| full (1.2.1, first) | 453 | 1 | test-side: `charge_ambush_sprung` — the director served another simulated player first (the one who had waited longest), and the global gap after it outlasted the test's wait; the other test players are kept in Creative while the director runs there |
| **final (1.2.1)** | **454** | **0** | all passed: the 1.1.2 suite plus it rules them (they know it, turn to it, go still, back away harmless, gone unseen; rivals torn apart; the great, the named and the marked left alone; the off switch), Not Yours, its watchers (kept, standing around you, staring, still; staying when it goes, then gone), closer only while unwatched (never nearer than 4, frozen when looked at, never hurting you), its rage (let go fully), and Its Eyes (it stares; look and it is it; unnoticed it lets it go; none, never chosen) |
| targeted (1.3.0: its puppets — the core, a marked kind from its cave, the one cow, knocking, bait, one of them, what was left, its herald, the night they turn, guards in the Mire, tribute; then with the 1.2.x regressions) | 28 + 57 + 6 + 7 + 134 + 26 + 21 + 45 | 2 + 1 + 1 + 0 + 1 + 1 + 2 + 0 | a real bug: a blow that did no damage (a creature too weak to hurt, as its own held creatures are) counted for *Not Yours* — and one of its own creatures could have set it off; both are ignored now (`not_yours_not_for_a_harmless_blow`). The rest test-side: the player was out of reach for the second take; the cave creature was brought up onto a structure 4 blocks up (fine; the check now asks for open sky near your level); the Mire guards' creatures were spawned at the platform's height above the Mire and fell; the cow trailed a fast-moving test player (it follows a little faster now, 2.4 b/s); the music from the group before had not yet ended |
| targeted (1.3.0, then with the watchers going round you and the creature groups in daylight) | 134 + 136 | 2 + 0 | first: the night's own skeleton hit the test player and *Not Yours* went for it, which left the test's own creature alive to hit later (test-side); then all passed |
| full (1.3.0, first) | 512 | 1 | `mire_watcher_in_the_mire`: it stood just outside the Mire, at its edge — fixed (above) |
| **final (1.3.0)** | **513** | **0** | all passed: the 1.2.1 suite plus its puppets — taken, facing you, still and harmless; your heart and its music near one; its voice out of it; what it sees, it knows; the animals and the other creatures; the lens flare; lurking unwatched; the hunt; given back as it was, and after a restart — a marked kind taken in its cave, brought up after you, turned loose and put back; the one cow; Knocking (opened and left shut); Bait (the villager home unharmed); One of Them; What Was Left; its herald; the night they turn; guards in the Mire; tribute; and *In the Mire* always in its home |
| targeted (1.4.0: its hold against a stand-in for another add-on's scripted creature, the cold eye and its charm, the chase, its pack, the mirror, the guide, the procession, mine first; with its puppets, its herald and its servants) | 95 + 95 + 95 | 12 + 4 + 1 | first run: 8 failures were test-side (the test kit read the Observer's own note on a creature — a pack's dynamic properties are its alone — and the herald ran straight after a group that used the encounter it announces); real: another pack's every-tick teleport won every frame (fixed with the end-of-tick look: 0 → 60 of 60), invisibility got through (the effect event names effects by display name: fixed), the hunt ran at 3.99 b/s (ground friction: fixed, 5.78), and a pack's blocker gave up its doorway for good (fixed). Third run: the blocker rightly turned on the player its partner's blows had knocked into its doorway (the test now holds the player in place) |
| full (1.4.0, first) | 547 (cut short) | 16 | the groups clear creatures away between them, as another add-on would — and its own were now brought back, and wandered into later groups; and *Mine first* stopped creatures the older groups need to reach the player. Both are switched off in the test set-up and on in their own groups (`bringback`, `mine`); a run of the suite in the background was also stopped by its time limit |
| **final (1.4.0)** | **563** | **1** | the 1.3.0 suite plus its hold — harmless while held (its blow, harm in its name and in no one's: 17 undone, 0 taken), pulled back from you, from far off, from the Nether, from a teleport every single tick (60 of 60), unhidden, untouchable but by you, brought back when deleted or killed, learning the kind, and dangerous when turned loose; cold eyes and the charm; the chase at 5.8 b/s, straight, round a wall, up a pillar, through a door; its pack and the doorway; the Mirror; the Guide; the Procession; Mine first; the rage hunting as one. The one failure, `standoff_shot_provokes`, is a timing race in a 1.0.9 test (the standoff ended — looked away from — a moment before the arrow could land; nothing of 1.4.0 is involved): the standoff group then passed twice in a row on its own, 28 of 28 |
| targeted (1.5.0: it talks and asks, its puppets glitch, the takeover, the corruption, it cuts ahead of you and waits where you hid, its broken music, the Mire's ruins and their loot; with its puppets, the hold, the chase, its pack, the relentless attack, the standoff and the music) | 97 + 49 + 10 | 4 + 1 + 0 | real: a question nobody answered waited forever (a player who walks away from the screen never closes the form) — it now gives up after a minute, closes the form and takes the silence as an answer (`talk_no_answer_is_an_answer`); cutting ahead of you lived only in the relentless attack, while the pursuit and the test strike ran chase loops of their own — all three now share one (`outthink`). Test-side: the test's flight was too slow to count as running away, and the hiding place was recorded after the test had already moved the player (script events arrive a moment late) |
| full (1.5.0, first) | 597 | 2 | `talk_it_asks`: a question it had asked on its own was still open when the test asked for one (the test now counts from the start of its group); `music_the_chase_when_it_comes` — real: the test strike (the Config Wheel's *Test an encounter*) chased without the chase music until the rage took over; it now plays it from the first step. The affected groups then passed, 29 of 29 |
| **final (1.5.0)** | **599** | **0** | all passed: the 1.4.0 suite plus it talks (your name, your coordinates; it asks, takes the silence as an answer, breaks the fourth wall, angers, falls silent when switched off), what it holds glitches (jolts, freezes, snaps, a scrambled name, static — still its, given back whole), the takeover (six of six looking at you, one in your name, the hostile ones then hunting you, names given back), the corruption (12 broken, 12 put back), it is ahead of you and waits where you hid, its broken music and the chase theme, and the five ruins (whole, with their chests, barrels, lecterns and loot). Then, after two small changes, `glitches` three times with `talks takeover puppets_core hold ahead`: 53 + 1 and 62 + 0 — the one a test window too short for the worst case (a scrambled name holds the next glitch back 30 ticks): the window is now 8 s and the test-only mode starts sooner |
| targeted (1.5.1: the peek — a column four high between it and you, one log, a house, a leaf bush; with the tree, the test entries, the showcase and the encounters that peek) | 48 + 54 + 77 + 36 | 4 + 1 + 2 + 1 | the user's screenshot: it "peeked" in the open beside a bush. Real: the cover test counted leaves and only wanted a block *beside* it — now its whole body must be hidden behind solid cover as tall as it is, with its head in sight round the edge. Found on the way: the engine's ray (`getBlockFromRay`) steps about a block at a time and slipped past the log or wall a diagonal line only clipped (traced: three rays to its body, "none", with the log right there) — the last blocks before the body are now walked cell by cell; leaning out exactly one block put its head's line on the very corner of the cover (its outer half now counts); a house corner needed spots two or three blocks along the walls. Test-side: the old test put the log beside it (the behaviour now refused); the tests' own checks used the same engine ray (now an exact walk) |
| targeted (1.5.1: its pace — calibrated at fixed movement values, then following a player who stands, walks and sprints, twice; the Sound Test) | 4 + 13 | 0 + 0 | calibration: 2.92, 4.56, 6.57, 8.94, 11.26 b/s at movement 0.2-0.4 under the pursuit's ×1.3 (the earlier calibration, 3.88 × multiplier² at value 0.3, i.e. speed = 43.1·(value·multiplier)², holds); then stand 1.60 / 1.47, walk 4.69 / 4.56, sprint 6.24 / 5.89 b/s |
| targeted (1.5.1: the bigger Mire — the Mire groups, the ruins, the taiga shadow) | 55 | 0 | the test arena is still a taiga, the test Mire still at 32,-32, every Mire group and the ruins as before |
| targeted (1.5.1: the Mire Eyebloom, twice) | 11 + 11 | 0 + 0 | three blocks tall; turns to you only while unwatched; shuts when stared at; opens and turns when you look away; falls as one; grows whole in the Mire (2 within 48 blocks of the test Mire at first, 11 after raising its density). A first probe loaded its template in mid-air, where (by design) it cannot stand |
| full (1.5.1, first) | 611 | 5 | real: the line-of-sight fix made a line *to* a block (the pumpkin it turns) count the block itself as in the way — *Something Facing You* found nothing it could turn (a line to a point inside a block is no longer blocked by that block); its rage followed a standing player's pace down to 4.1 b/s (its rage is now always faster than a sprint, 8.0-9.4 b/s; and within 6 blocks, pursuing or enraged, it closes at 6.5 b/s at least — it creeps up, then lunges). Test-side: `pursuit_runs` still expected the old rush at a player standing still (it creeps now, by design). The tick rate dipped to 17.9 while other tests ran on a second server beside it |
| targeted (1.5.1: those groups, the block-target encounters, the peeks, the corruption twice, the eyebloom, the takeover, talking; then the chases and the rage) | 73 + 56 + 32 + 38 | 0 + 0 + 1 + 1 | all passed but `relentless_lens_drives_it_off`, twice: test order only — the lens had been used by the group just before (standoff, or relentless itself) and was still in its 20-second cooldown. Also found: at point-blank (its body overlapping yours) the lens's narrow look could miss it; within 2.5 blocks a wide look is enough now. And the corruption (1.5.0) broke ground that grass, flowers, pages or an eyebloom stood on — they dropped off and were not put back; it now only takes bare ground (`corruption_leaves_what_stands_on_the_ground`: 10/10 flowers kept, twice) |
| **final (1.5.1)** | **617** | **2** | the 1.5.0 suite plus peeking only from behind real cover (a column between you, a trunk, a house corner — all of it hidden by planks and logs, its head in sight round the edge — and never from a bush), its pace (it creeps, drifts at a walk, comes fast at a sprint; its rage faster than a sprint), the Sound Test (6 tracks, 16 sounds), the Mire Eyebloom (three tall, turns unwatched, shuts when stared at, falls as one, 11 whole within 48 blocks of the test Mire), and the corruption leaving what stands on the ground. The two failures were the tests' own measurements: `pace_drifts_at_a_walk` started measuring before its wind-up was over (2.80 b/s — it now waits until it is coming: 4.56, 4.72, 4.65 in three runs after), and `mire_all_pages_behind` asked for 110 degrees off your view where the placement allows 105 (its fallbacks are 140 degrees either side, ±35; it came 110 off — now 117 and 115). Both groups then passed, 30 of 30 |
| targeted (1.6.0: the rift dimension) | 1 probe | 0 | `registerCustomDimension("observer:rift")` at startup with every experiment off: a void world (y −64…320, reads as `minecraft:ocean`); ticking areas, `fill`, structure placement, teleporting a simulated player in, fog — all work; nothing spawned in a minute on a stone floor in the dark |
| targeted (1.6.0: the three dwellers merged; the dwellers group) | 23 | 0 | off sees nobody and its creatures do not stay; on sees you but not in the Rift; one music channel (play, the Observer takes it, the next waits, let go, older resumes, silence); near the Observer a Goatwalker is strengthened and sent after its target; off again, gone. On the way: two packs' commands in two namespaces are refused (one per pack: all moved under `observer:`); the Goatwalker's fence had booleans in `bone_visibility` (refused by this version); a music channel resumed a dweller that was switched off |
| targeted (1.6.0: the biomes apart — `otest:miremap` on two seeds) | 2 maps | 0 | first cut, the Mire gave up every forest to the Taiga and shrank to 4 %: the birch and dark forests went back to it; then the Mire 20-22 % (biggest stretch 160,000-190,000 square blocks), the Taiga 4-25 %, no target shared |
| targeted (1.6.0: the realm — `otest:riftedge`, `rift build`, `otest:riftcheck`) | 4 + 1 + 26 | 0 | a quarter turn takes a piece's north edge east (None/90/180/270: the ground missing north/east/south/west); 25/25 pieces in 3.3 s (~100 ms each); every inner cell has its ground; the church 4 chests and 2 lecterns, the castle 5 chests, 2 barrels and a lectern, barrels by the dead in the woods; no unknown blocks; a chest holds nothing until opened (its loot table fills it then) |
| targeted (1.6.0: the loot — `otest:riftloot`, every table three times) | 8 | 0 | 14-48 stacks a table; netherite swords (Sharpness V, Looting III, Fire Aspect II, Mending), armour (Protection IV, Feather Falling IV, Swift Sneak III …), bows (Power V, Infinity), tridents (Loyalty III, Impaling V, Channeling), maces (Density V, Wind Burst III), crossbows, elytra, totems, enchanted golden apples, nether stars, beacons, books |
| targeted (1.6.0: the rift group, first) | 30 | 1 | test-side: walking out puts you back at the rift you walked into (a step out of it), and the test compared with where you had stood 14 blocks off before walking in |
| targeted (1.6.0: the rift and rift_levels groups) | 33 | 1 | test-side: the stick dropped to check that what you drop stays lay within the simulated player's reach, who picked it up (now out of reach). The levels: level 1 closes in at 4.6 b/s and its first blow is 4; level 5, 8.3 b/s and 13 |
| `noexp.txt` (1.6.0) | — | 0 | every experiment off, no test kit: the three dwellers, the rift's portal entity and the whole realm (25/25 pieces in 3.2 s) load and run with 0 content-log or script errors |
| **final (1.6.0)** | **657** | **2** | the 1.5.1 suite plus its dwellers (23), the Rift (31: a rift opens near you, the realm laid out, the portal there, lit, facing you; in at the stones with the way out beside you; nothing lives there, what you drop stays; lightning; the void puts you back; its hunt toys with you, charges at the Rift's pace and strikes; out where you went in, its hunt over; it shuts and its light goes) and the levels (5). Real, both failures one cause: on *rarely* its charge started on top of one of the landing's standing stones — the hunt asked for "surface" spots, the topmost block, and in the Rift that can be a stone, a boulder or a tree's crown — and it never got down to the player before the charge ran out. Its spots are now on the ground at the player's own height (within 2.5 blocks), and a charge from up high starts with a blink down. Re-run of the Rift, the levels twice and the dwellers: 47 of 47 (level 1: 4.6 b/s, a blow of 4; level 5: 8.3 and 8.6 b/s, a blow of 13) |
| targeted (1.7.0: the cave biomes — `otest:cavemap`, `otest:cavewide`) | 2 seeds | 0 | first, the Hollows and the Stillwater Caves both on the dripstone caves: neither appeared. Then the Hollows on the dripstone caves (1.0) and the Stillwater Caves on the lush caves: over 3 km squares, seed 424242 Hollows 2.4 %, Stillwater 2.3 %, lush left 2.1 %, deep dark 1.4 %; seed 7777 Hollows 5.1 %, Stillwater 1.5 % (at 0.55; then 0.75 of the lush caves) |
| targeted (1.7.0: the Hollows — `otest:hollows`, seed 7777) | 3 places | 0 | at −555, 10, −379 before the denser features: veinstone 93,225, fleshstone 24,317, ribstone 483, pulsing flesh 361, bloodmoss 22; after: ribstone 1,452, pulsing flesh 692, bloodmoss 165, watcher pods 20; at −640, −10, −581: veinstone 273,841, fleshstone 79,438, ribstone 6,319, pulsing flesh 1,727, organ cores 54 (one place read nothing: its chunks did not load in time) |
| targeted (1.7.0: the chambers — `otest:chambers`, seed 7777) | 15 placements | — | first: the server placed one chamber in twelve `place feature` tries — the allowlist lacked the Hollows' clawed stone, sculk, sculk veins and magma (some of each in almost every chamber-sized volume there), and listed `minecraft:cave_air`, which is not a Bedrock block; the rule also tried y −48…−30, the deep dark. Fixed: then three of the four probe spots already held a chamber of the world's own making (air 8,676 → 14,809, 7,960 → 37,797, 6,274 → 18,154; rails where a collapsed mine went down), and forced placements over them were refused, as they should be |
| targeted (1.7.0: the Hollows, final — `otest:hollows 5`, seed 7777) | 6 places | 0 | six Hollows found within ~1 km; every one has its walls (veinstone 43,000-352,000 in ±56 blocks), its organic features (pulsing flesh 621-3,352, ribstone 1,395-8,283, organ cores 21-198, bloodroot vines 16-848, watcher pods 20-117) and a chamber (the dead and blood only the chambers bring down: 2 to 156 of them; rails where a collapsed mine went down); 0 content-log errors. On the way: `minecraft:rooted_dirt` is `minecraft:dirt_with_roots` in Bedrock; the sampler re-used one ticking-area name straight after removing it and every other place loaded nothing |
| targeted (1.7.0: `eyebloom`) | 9 | 0 | it follows a player east (heading 4), south-east (6), south while watched (8) and up a pillar to the west (12, tilted up); shuts when stared at from 4 blocks and opens when looked away from; falls as one; none in the Mire's fresh ground. First: the 17-value heading state was refused (16 at most) and the whole block with it |
| targeted (1.7.0: `sound_test`) | 13 | 0 | every creature's tracks (6 + 10 + 5 + 4), its playlist and its 16 sounds play; stop |
| targeted (1.7.0: `rift`, `rift_levels`) | 31 | 0 | 49/49 pieces, every place once, none on the landing, all inside the five by five; then everything as in 1.6.0; level 1 4.6 b/s and a blow of 4, level 5 8.6 b/s and 13. On the way: the build took 96 s laying out a column at a time, then 44 s with seven areas at once (some refused: ten ticking areas a world, the test kit held some) — now in waves within the limit: 6.8 s, two waves, with six of a player's own areas held (`build17b`); `minecraft:spectral_arrow` is not a Bedrock item |
| targeted (1.7.0: `dweller_wits`, `dwellers`) | 26 | 0 | dwellers 500/500 each; the Observer 600, lava 30 → no harm, a player's blow 30 → 570, torn down at its last tenth; the Shaftbreaker not on the surface at midnight, not after two escapes, following for 720 s after the third, on the surface while it follows; up close: one rage, one vanish (both at 3 blocks); stared at from 9 blocks: it raged; the Brinesleeper stalked, then stood off. First run 23/26, all test-side: the second blow fell inside the half-second after the first (no harm); a creature summoned while one of its own scenes ran was turned away; the music channel test ran while the Observer still held the music |
| `noexp.txt` (1.7.0) | — | 0 | every experiment off, no test kit: everything loads and runs with 0 content-log or script errors; the 49-piece realm laid out in 8.9 s |
| **final (1.7.0)** | **683** | **1** | the 1.6.0 suite with `eyebloom`, `sound_test` and `rift` rewritten for 1.7.0 and `dweller_wits` added (26). The one failure test-side: the `dwellers` group checked the music channel while an earlier group's silence still held it (it now starts from a free channel). Minimum TPS 10.9 while the realm was laid out a piece a tick; now three ticks apart. Re-run of the seven groups concerned: 81 of 81, minimum 16.5 TPS |
| targeted (1.7.1: `brine_close`) | 4 (+19) | 0 | on land, three Brinesleepers right in front of the player: attack, attack, vanish (each within half a second, from *idle*); in the pool with the player on the bank: it reacted every time, and the time it attacked it came out of the water onto the bank 1.6 blocks from the player; a test scene in which it only stands still: three of three came for the player. First run: real scenes would not stage outside its own caves (a test scene now) |
| targeted (1.7.1: the Rift's sky) | 3 | 0 | first, the sky took 42 s: the ticking areas let go by one wave could not be taken again at once, and the next wave got none and waited out 40 s (now it asks again for up to 5 s, and stops if none is to be had); then 1.9-3.8 s, 52 fills, none failed; `observer:rift_sky` overhead at y 150; sky light 15 under it. Putting it up just as someone went in left their landing loading late (it goes up half a minute after the world loads now) |
| targeted (1.7.1: `brine_entrance`, seed 424242) | 5 | 0 | its caves found under land at −476, −63 (ground 71, cave 17); a way down opened: open all 42 blocks from 66 down to the cave at 23, a ladder the whole way, the mossy rim and the sign; no second one close by. First: a candidate column out in unloaded land threw out of the search (in play it would have stopped the halls' tick for that player) — each column is guarded now |
| targeted (1.7.1: the cave biomes, `otest:cavewide`, seed 424242, 3 km) | 5 surveys | — | with the Stillwater Caves on the lush caves at 0.3 they all but vanished (0.1 %, lush left 4.3 %); at 0.45, 1.0 % (lush left 3.4 %: about a quarter of the lush caves, where 0.55 had taken about half). A second replacement entry on the Hollows (on the lush caves, then on the deep dark) changed nothing: a biome uses its first entry only. Its twin on the deep dark: at 0.45 (noise 0.15) nothing; at 1.0 all of it (1.4 %); at 0.5 (noise 0.1) 0.1 %; at 0.6, 0.7 % — half the deep dark, the Hollows from 2.4 % to 3.1 % in all. 0 errors in every survey |
| **final (1.7.1)** | **695** | **1** | the 1.7.0 suite with `brine_close` and `brine_entrance` added and the sky checks in `rift`. The one: `pace_creeps_when_you_stand_still` took fewer than four readings while the Observer was still more than 6.5 blocks off (it came in close early); the group then passed twice (1.14 and 1.47 b/s standing still). 0 content-log or script errors; minimum 16.1 TPS (while the realm was laid out) |
| probe (1.8.0: is weather the Rift's own?) | — | — | setting a storm in the Rift raised one in the overworld (the weather event: `overworld: Clear -> Thunder`; clearing the Rift's cleared the overworld's): weather is the world's, not a dimension's — no grey sky that way. 0 errors |
| targeted (1.8.0: the Rift's sky, `rift rift_sky_down`) | 40 | 0 | a dome round the player as they came through (one, 40 blocks over their head), still over them 4 ticks after a step of 10 blocks, none left once they walked out; no block at y 150 and no box built; in a world with the 1.7.1 box (three of its blocks set, and stone beside one), 52 fills in 2.9 s took its blocks away and left the stone. 0 errors |
| targeted (1.8.0: `sb_exposed`, then `dweller_wits`) | 24 (+2) | 0 | on the surface at noon, where it may not stalk: one of its own left as after a restart was taken up again; held in a stare from 10 blocks it came at the player (*lash*, why *stare*), and was gone after; struck from behind, it came at them and its claws landed; 24 blocks behind them, left alone, it slipped away. First runs: its claws did no harm (the player had only just spawned: its own 90 s of grace, cleared in the test now); a once-in-forty race let the two-second sweep take up a creature fresh out of an egg before the egg's own handling did (the sweep only takes up its own now) |
| targeted (1.8.0: `eyebloom`, `ruins`) | 14 + 19 | 0 | broken, it left an Eyebloom (picked up at once by the test player, counted from their inventory); put down on grass with `useItemInSlotOnBlock` it stood whole (stalk, stalk, flower) and one was used up; on stone nothing; planted out of the Mire and the Rift its eye turned east to the player standing east of it. The Goatwalker's chests: 160 rolled, every one with supplies, 26 golden apples. First runs: planting on the *after* interact event never fired for an item with no use of its own, nor on the *before* event for a simulated player; it goes down as a block now (`block_placer`) and grows from the stalk |
| targeted (1.8.0: `rift_true`, `sound_test`) | 13 + 16 | 1 | its body in the Rift came in its true form; moved 17 blocks off, a blink took it to 12-13 with its shadow left where it stood, gone 14 ticks later; the jumpscare put it 2 blocks in front of the player; figures in the mist (1-3), a flicker, a far-off sound; looked at, a figure was gone; blood rain for 50 s; the Rift's music came on as the player came through; the Sound Test's true-form page played both tracks and all six sounds. The one (on the re-run): its distance read from the body after the jumpscare, which the round had already removed — it is reported in the jumpscare's own event now |
| targeted (1.8.0: the biomes, `locate`, `otest:miremap 960 24`, `otest:cavewide 1536 96`, seeds 424242 and 90210) | 9 surveys | — | before (1.7.1, seed 424242, within 960 blocks of spawn): the Mire 23.8 % of the land in 21 pieces (the biggest 575,000 square blocks), the Stellar Taiga 11.2 % in 39; in the caves (3 km) the Hollows 3.1 % (2.4 + its twin 0.7), the Stillwater Caves 1.0 %. Pushed far (the Mire 0.45 at 0.25, the caves at 0.05-0.06): the nearest Mire 1,397 and 1,888 blocks from spawn on the two seeds, the nearest Hollows 2,534 and Stillwater Caves 2,676 on one — too far; the Mire at 0.47 (0.3): 1,846. Final: the Mire 0.5 at 0.3 — 45 and 101 blocks from spawn, 25.8 % in **12** pieces (the biggest 691,000) and 18.4 % in 15; the Taiga 0.52 at 0.25 — 8.2 % in 34 pieces and 16.8 % in **8** (the biggest 367,000); the Hollows 0.85 at 0.1 and its twin 0.6 at 0.08 — 2.9 % of the cave samples (2.1 + 0.8), the nearest 668 blocks from spawn; the Stillwater Caves 0.45 at 0.08 — 0.7 %, the nearest 226 and 588 blocks. 0 errors |
| **final (1.8.0)** | **736** | **1** | the 1.7.1 suite with `sb_exposed`, `rift_sky_down` and `rift_true` added, the sky's checks in `rift` and the carried Eyebloom in `eyebloom`, the new ruins and the Goatwalker's chests in `ruins`; the Mire's ground for the tests moved to 32, −96 (where it lies now). The one: `rift_true_blinks_toward_you` waited only ten seconds for its body (the round shows it now and then, and briefly). The run's three script errors were all one thing: aborting a charge in the Rift (walking out; a test's abort) left the blink-steps' promise reported as an unhandled rejection — stopped in a try/finally now. Then `rift rift_sky_down rift_true rift_levels rift_true` 66 of 67 with **0 errors** (the one: the test's jumpscare refused within 25 s of the round's own — the test command forces it now) and `rift_true` twice, 28 of 28, 0 errors. An earlier full run (cut short by a restart) had `servants_stand_around_you` and `servants_gone_unseen` fail while three servers shared the machine (a husk stopping 4.6 blocks off for 5); `servants` alone twice: 32 of 32 at 20 TPS — and it passed in the final run. `sb_exposed` there did nothing on the stare: what the last creature's mind held (its target, its withdrawal clock) carried over to the one taken up — reset now; `dwellers dweller_wits sb_exposed` then 34 of 34. 2649 s, minimum 14.9 TPS (while the realm was laid out) |
| targeted (1.0.9: vanish in place, stalking from ledges and ceilings, the standoff, through gaps, glass and doors) | 81 + 84 | 2 + 0 | run 1: the ledge test found no ledge (the flat test field has none worth the name: a stone ridge was added) and the new cages broke the "peek needs cover" test (they stood on its open stretch; the cages and ridge moved to a yard of their own); also seen in passing: it struck from the gap or doorway still lying flat (it now stands up inside first) and the rage was too fast (11 b/s → ~8) |
| **final (1.0.9)** | **348** | **0** | all passed on the first full run: the 1.0.8 suite plus vanishing in place, the standoff (creeping, a stare or an arrow provoking the rage, gone when left alone), hanging from a cave ceiling, a high ledge, and the three cages |
| **final (1.0.8)** | **319** | **0** | all passed on the first full run: every attack floats (approach, lunge, too-close strike, the strike and recoil in mid-air), the arena checked to be outside the Mire, and the first-spawn guard; then, after the guard was limited to players new to the world, `setup illusion_taiga mire_spawn status` again: 13 / 13 |

Run 7 (1.0.1): 1080 s, minimum TPS 19.8, 0 errors; after the version bump to 1.0.1, `setup wheel_welcome showcase
toggles distant_watch status` was re-run: 19 / 19.

**1.0.3 (test-only behaviours in the Config Wheel):** `setup test_entries status` 10 / 10; then, because the real
vigil now shares its code with the practice vigil, `setup wheel_welcome vigil showcase toggles test_entries
distant_watch status` 30 / 30 (two assertions first failed only because the real vigil ran just before them — its
restorations were counted as "changes" and the player already held the Eye; the assertions now count new changes and
compare the Eye count before and after). The full suite was not repeated for 1.0.3.

Run 9 (1.0.2): 1105 s, minimum TPS 19.9, 0 errors.

Final run (1.0.4): 1060 s, minimum TPS between tests 19.2, 0 content-log or script errors.

Final run (1.0.5): 65 test groups, 1449 s, minimum TPS between tests 20.0, 0 content-log or script errors.

Final run (1.0.6): 69 test groups, 1274 s, minimum TPS between tests 19.9, **0 content-log or script errors**.

Final run (1.0.7): 72 test groups, 1547 s, minimum TPS between tests 19.8, **0 content-log or script errors**.

Final run (1.0.8): 73 test groups, 1572 s, minimum TPS between tests 19.6, **0 content-log or script errors**.

Final run (1.0.9): 79 test groups, 1526 s, minimum TPS between tests 19.5, **0 content-log or script errors**.

Final run (1.1.0): 85 test groups, 1496 s, minimum TPS between tests 19.8, **0 content-log or script errors**.

Final run (1.1.1): 86 test groups, 1484 s, minimum TPS between tests 19.7, **0 content-log or script errors**.

Final run (1.1.2): 87 test groups, 1666 s, minimum TPS between tests 19.8, **0 content-log or script errors**.

Final run (1.2.1): 91 test groups, 1771 s, minimum TPS between tests 19.7, **0 content-log or script errors**.

Final run (1.3.0): 102 test groups, 1844 s, minimum TPS between tests 19.9, **0 content-log or script errors**.

Final run (1.4.0): 110 test groups, 2068 s, minimum TPS between tests 19.6, **0 content-log or script errors**; 563 of
564 (the one, above, then passed on its own twice). On fresh worlds with every experiment off (no test kit), the add-on
loaded with 0 errors (`noexp.txt`) and the Weeping Mire generated (`mire_locate.txt`).

Final run (1.8.0): 131 test groups, 2649 s; 736 of 737 — the one a test waiting too short a time for the Rift's
body, then passed twice; three script errors from one cause (an aborted charge in the Rift: fixed, and the Rift's groups
then ran with 0 errors). Minimum TPS 14.9 (while the realm was laid out). `noexp.txt` on the final build: `level.dat`
experiments none, 0 errors; the sky's dome and the Observer in its true form summoned; the realm laid out (49/49 in
8.9 s, one wave).

Final run (1.7.1): 128 test groups, 2277 s, **0 content-log or script errors**; 695 of 696 — the one, a pace reading
that needs the Observer more than 6.5 blocks off and got too few readings, then passed twice. Minimum TPS 16.1 (while the
realm was laid out). `noexp.txt` on the final build: see §5.1.

Final run (1.7.0): 126 test groups, 2294 s, **0 content-log or script errors**; 683 of 684 — the one a test-side
leftover (the `dwellers` group checked the music channel while an earlier group's silence still held it; it now starts
from a free channel). Minimum TPS between tests 10.9, while the 49-piece realm was laid out one tick apart; the pieces
now go down three ticks apart, and a re-run of `its_music`, `sound_test`, `eyebloom`, `dwellers`, `dweller_wits`,
`rift` and `rift_levels` passed 81 of 81 with a minimum of 16.5 TPS (the realm in 8.9-10.2 s, in two waves beside the
test kit's own ticking areas), 0 errors. `noexp.txt` on the final build: `level.dat` experiments none, 0 errors, the
realm laid out (49/49 in 8.9 s, one wave).

Final run (1.6.0): 125 test groups, 2181 s, minimum TPS between tests 17.7 (while the Rift's realm was laid out: 25
pieces, ~130-180 ms a step for about 4 s; elsewhere 19.8+), **0 content-log or script errors**; 657 of 659 (the two,
one cause, above, fixed; re-run 47 of 47). `noexp.txt` on the final build: `level.dat` experiments none, 0 errors, the
realm laid out (25/25 in 3.4 s).

Final run (1.5.1): 122 test groups, 2226 s, minimum TPS between tests 19.8, **0 content-log or script errors**; 617 of
619 (the two, test measurements, above, then passed: 30 of 30). `noexp.txt` on the final build: `level.dat` experiments
none, 0 errors; `mire_locate.txt`: the Mire 101 blocks from 0,0 (-32, 64, -96 — the bigger Mire's nearest edge), a
surveyors' camp 101 and a drowned chapel 80 blocks away. Restart recovery re-run on 1.5.1: 6/6 and 2/2, 0 errors.

Final run (1.5.0): 117 test groups, 2047 s, minimum TPS between tests 18.8 (during *Bait* — like the procession, a dip
straight after the test spawns its villagers; see §7), **0 content-log or script errors**; 599 of 599. `noexp.txt` on
the final build: `level.dat` experiments none, 0 errors; `mire_locate.txt` (1.5.0): the Mire at 45 blocks, a surveyors'
camp 144 blocks and a drowned chapel 80 blocks from spawn.

`noexp.txt` and `mire_locate.txt` re-run on 1.3.0: `level.dat` experiments none, 0 errors.
`noexp.txt` re-run on 1.2.0 and 1.2.1: `level.dat` experiments none, 0 errors.
`noexp.txt` re-run on 1.1.2: `level.dat` experiments none, 0 errors.
`noexp.txt` and `mire_locate.txt` re-run on 1.1.1: `level.dat` experiments none, 0 errors.
`noexp.txt` and `mire_locate.txt` re-run on 1.1.0: `level.dat` experiments none, 0 errors.
`noexp.txt` and `mire_locate.txt` re-run on 1.0.9: `level.dat` experiments none, 0 errors.
`noexp.txt` and `mire_locate.txt` re-run on 1.0.8: `level.dat` experiments none, 0 errors; the nearest Weeping Mire
to 0,0 on seed 424242 is now at 32, 95, -32 ("45 blocks", the first square `locate` samples).

**The Weeping Mire with no experiments (1.0.7):** `mire_locate.txt` without the test kit on a fresh world (seed
424242), `--require-no-experiments`: `level.dat` experiments **none** before and after; `locate biome
wmire:weeping_mire` found the Mire at -1760, 63, 928 (1989 blocks from spawn); Mire blocks placed and read back
(`testforblock` found the torn page); `summon wmire:watcher` is refused (the old watcher no longer exists — the one
expected console error, which the harness ignores by name); **0 content-log or script errors**. `noexp.txt` re-run on
1.0.7: 0 errors, `level.dat` experiments none. `python3 tools/merge_weeping_mire.py --check`: 132 Weeping Mire files
checked, 0 differ from the user's archive.

**No experiments (1.0.5):** `noexp.txt` without the test kit on a fresh world, `--require-no-experiments`:
`level.dat` experiments **none** before and after the run; the add-on's scripts ran on the stable APIs (status, trace,
debug and preset commands answered); `observer:the_observer`, `observer:shadow` and `observer:flare` were summoned
and removed; every item, block and recipe loaded; **0 content-log or script errors** (26 s). By contrast, the test kit
cannot load without the *Beta APIs* experiment (the server says so on the first boot of every `--testkit` world) —
which is why only test worlds get it.

### 5.2 Final run by area

| Test group | Assertions passed | Failed |
|---|---|---|
| `setup` | 4 | — |
| `wheel_welcome` | 1 | — |
| `distant_watch` | 9 | — |
| `unnoticed_trace` | 3 | — |
| `mirror_bearing` | 3 | — |
| `extra_step_turn` | 5 | — |
| `extra_step_sneak` | 2 | — |
| `door_ajar` | 6 | — |
| `turned_object` | 3 | — |
| `turned_object_noticed` | 3 | — |
| `snuffed_lights` | 5 | — |
| `window_watch` | 3 | — |
| `close_breath` | 4 | — |
| `borrowed_sound` | 4 | — |
| `echo_ahead` | 4 | — |
| `home_visit` | 9 | — |
| `closed_path_escape` | 9 | — |
| `closed_path_held` | 8 | — |
| `closed_path_struck` | 7 | — |
| `aggression_zero` | 6 | — |
| `unfamiliar_route` | 7 | — |
| `pursuit` | 7 | — |
| `pursuit_watched_walks` | 3 | — |
| `lens` | 3 | — |
| `second_witness` | 3 | — |
| `night_visit` | 3 | — |
| `dimension` | 5 | — |
| `water` | 4 | — |
| `elevated` | 4 | — |
| `ward` | 4 | — |
| `chalk` | 1 | — |
| `manip_off` | 2 | — |
| `carve` | 3 | — |
| `animals` | 13 | — |
| `vigil` | 3 | — |
| `vanish_in_place` | 4 | — |
| `seal_occupied` | 2 | — |
| `mp_fairness` | 1 | — |
| `pursuit_water_escape` | 4 | — |
| `closed_path_light` | 7 | — |
| `bearing_three` | 2 | — |
| `showcase` | 8 | — |
| `toggles` | 1 | — |
| `presence_fx` | 4 | — |
| `auto_peek` | 3 | — |
| `lunge` | 5 | — |
| `creeping_held` | 5 | — |
| `creeping_reaches` | 3 | — |
| `test_entries` | 8 | — |
| `relentless` | 5 | — |
| `near_vanish` | 3 | — |
| `near_strike` | 3 | — |
| `illusion` | 6 | — |
| `illusion_taiga` | 2 | — |
| `flare` | 10 | — |
| `flare_mid_attack` | 3 | — |
| `learning` | 9 | — |
| `hush` | 6 | — |
| `pages` | 4 | — |
| `sign` | 6 | — |
| `inside` | 5 | — |
| `borrowed_eyes` | 4 | — |
| `returns` | 4 | — |
| `climb_pillar` | 4 | — |
| `climb_attack` | 3 | — |
| `climb_over` | 2 | — |
| `float_test_entry` | 2 | — |
| `standoff` | 12 | — |
| `stalk_hang` | 4 | — |
| `stalk_ledge` | 2 | — |
| `squeeze_gap` | 3 | — |
| `squeeze_glass` | 4 | — |
| `squeeze_door` | 3 | — |
| `mire_home` | 6 | — |
| `mire_watcher` | 11 | — |
| `mire_pages` | 7 | — |
| `mire_spawn` | 7 | — |
| `presence_music` | 3 | — |
| `heartbeat` | 5 | — |
| `charge` | 9 | — |
| `profile` | 2 | — |
| `peek_tree` | 6 | — |
| `mire_fuel` | 3 | — |
| `paralysis` | 22 | — |
| `sounds` | 3 | — |
| `dominion` | 12 | — |
| `not_yours` | 7 | — |
| `servants` | 14 | — |
| `its_eyes` | 8 | — |
| `puppets_core` | 15 | — |
| `puppets_marked` | 7 | — |
| `puppets_cow` | 4 | — |
| `knocking` | 6 | — |
| `bait` | 6 | — |
| `among_them` | 5 | — |
| `rival_hunt` | 3 | — |
| `herald` | 4 | — |
| `night_turn` | 4 | — |
| `mire_guards` | 3 | — |
| `tribute` | 1 | — |
| `hold` | 15 | — |
| `cold_eyes` | 4 | — |
| `chase` | 8 | — |
| `pack` | 4 | — |
| `mirror` | 7 | — |
| `guide` | 4 | — |
| `procession` | 5 | — |
| `mine_first` | 4 | — |
| `talks` | 7 | — |
| `glitches` | 4 | — |
| `takeover` | 6 | — |
| `corruption` | 2 | — |
| `ahead` | 3 | — |
| `its_music` | 2 | — |
| `ruins` | 11 | — |
| `peek_house` | 4 | — |
| `peek_not_bushes` | 2 | — |
| `pace` | 3 | — |
| `sound_test` | 3 | — |
| `eyebloom` | 7 | — |
| `natural` | 1 | — |
| `status` | 0 | — |

### 5.3 Restart and persistence

Scenarios `restart_a.txt` then `restart_b.txt` on the same world (re-run after the persistence fixes):
a *Closed Path* is started, the Veil seal placed and the Observer present and watched — then the server is stopped
mid-encounter (A: 5/5 pass). After restart (B: 2/2 pass): **0 stray Observer bodies** once the chunk loaded, and the
interrupted encounter's Veil cells were **restored** (0 Veil blocks left) within 30 s.
Re-run on 1.5.0: A 6/6, B 2/2 (0 stray bodies, 0 Veil blocks left), 0 errors.
Re-run on 1.5.1: A 6/6, B 2/2, 0 errors.

### 5.4 Where the Weeping Mire generates (1.0.8)

`locate biome wmire:weeping_mire` from the server console (origin 0,0) on fresh worlds, no experiments, one world per
seed. "45" is the first square `locate` samples (±32, ±32): the Mire is right there. Seeds 1 and 8080 have deep ocean
at 0,0, so the game's land spawn is elsewhere and these two distances overstate it.

| Setting (`replace_biomes`) | 424242 | 1 | 31337 | 90210 | 2026 | 5150 | 777 | 8080 |
|---|---|---|---|---|---|---|---|---|
| as merged in 1.0.7 (amount 0.25, noise 0.4) | 1989 | 1696 | 1586 | 2266 | 1221 | 1496 | 289 | 595 |
| amount 0.25, noise 1.0 | 996 | 647 | 559 | 2266 | 1810 | — | — | — |
| amount 0.4, noise 1.0 | 950 | 635 | 497 | 481 | 417 | — | — | — |
| amount 0.4, noise 2.0 | 417 | 595 | 481 | 45 | 45 | — | — | — |
| amount 0.3 or 0.35, noise 2.0, more targets (with taigas) | 417 | 559 | 364 | 289 | 226 | 684–725 | 101 | 595 |
| amount 0.4, noise 2.0, more targets (with taigas) | 45 | 595 | 243 | 45 | 45 | 45 | 101 | 544 |
| amount 0.4, noise 3.0, more targets (with taigas) | 45 | 635 | 243 | 45 | 135 | 45 | 101 | 544 |
| **shipped: amount 0.4, noise 2.0, more targets (no taigas)** | **45** | **595** | **243** | **45** | **45** | **45** | **101** | **544** |

Taking the taigas as well made no difference to these distances but put the test arena (a taiga) inside the Mire,
so the taigas are left alone (they keep the taiga shadows). With the shipped setting, `setup_arena_not_in_the_mire`
and `illusion_in_taiga` confirm the arena is still a taiga, and the test Mire is at 32, 95, -32 (seed 424242).

**1.5.1: bigger.** The user found the Mire small and broken up. Measured with the test kit's `otest:miremap 480 16`
(ticking areas over a 960-block square round 0,0, loaded in four windows; the biome sampled every 16 blocks at y 64;
pieces 4-connected; one sample = 256 square blocks), fresh worlds, no other change:

| Setting (`replace_biomes`) | seed | share | pieces | biggest piece (square blocks) | `locate` from 0,0 |
|---|---|---|---|---|---|
| 1.0.8-1.5.0: amount 0.4, frequency 2.0, 20 targets | 424242 | 16.7 % | 11 | 60,160 | 45 |
| ″ | 90210 | 25.1 % | 8 | 102,144 | 45 |
| amount 0.5, frequency 0.75, 33 targets | 424242 | 26.1 % | 4 | 237,824 | 101 |
| ″ | 90210 | 27.7 % | 6 | 231,424 | 45 |
| ″ | 2026 | 29.4 % | 17 | 236,544 | 101 |
| ″ | 5150 | 13.6 % | 9 | 105,472 | 45 |
| **shipped: amount 0.55, frequency 0.5, 33 targets** | **424242** | **31.2 %** | **5** | **281,344** | **101** |
| ″ | **90210** | **30.3 %** | **6** | **255,488** | **45** |
| ″ | **2026** | **34.4 %** | **14** | **297,472** | **45** |
| ″ | **5150** | **15.7 %** | **5** | **130,816** | **45** |

Most of the remaining "pieces" are single samples where a target biome meets one that is not. The 13 new targets: the
other jungles, the hilly forests, the savanna plateaus and the deserts (still not the taigas: the test arena stays a
taiga and the taiga shadows keep their home).

## 6. Manual in-game test procedure (client)

A dedicated server cannot render, play audio, or show forms. Before distribution, one pass in a Bedrock client
(1.26.50+) is required. Create a flat creative test world, activate both packs, then switch to survival:

1. **Model & animation** — on joining, a chat message should confirm the add-on is running and you should receive the
   Observer Config Wheel. Use it → **See it now**: the Observer appears a few blocks ahead and plays each state, named
   on the action bar (watching, staring, head tilt, peeking, stalking walk, running, strike wind-up, recoil), then
   walks away. Check: supplied model and texture correct, each clip plays, head follows you, the content log is empty. `/observer:stage 5` then `/observer:trigger pursuit`, look away: run clip,
   attack wind-up ~0.6 s before the hit, recoil on hit with the lens.
2. **Stoop** — dig a 3-high tunnel; `/observer:trigger closed_path` while walking. It must crouch (no head through the
   ceiling) and the walk must look like walking (not gliding) when it leaves.
3. **Peek lean** — `/observer:trigger distant_watch` near a tree: when it peeks from cover, it must lean *out* from the
   cover. If it leans into the wall, flip the sign in `tools/make_supplemental_anims.py` and rebuild.
4. **Presence** — at night: the eyes glow (two bright points that follow the head), wisps drift around the body from
   feet to head and glow, its voice is audible within ~20 blocks; when it leaves it bursts into crimson shreds.
   **Particles & fog** — footprints oriented along the walk direction, chalk marks, effigy dust;
   the dread fog during a closed path clears afterwards.
5. **Blocks & items** — Veil, Effigy (all four facings), Ward Lantern models and light; all item icons; crafting recipes
   appear in the recipe book after picking up an ingredient.
6. **Audio** — listen for every sound in `RP/sounds/sound_definitions.json` (each is used by at least one encounter):
   steps, extra step, hum, seal, snuff, chime, breath, strike, whiff, vigil drone. Adjust levels if any is too loud.
7. **UI** — every Config Wheel button (status text, presets, all settings, encounter toggles, Test an encounter in
   Survival, Undo its changes, captions), Field Notes form (pages, lessons, vigil button), settings form (operator only), captions toggle, action-bar
   captions, title card after the vigil, camera fade/shake only when the camera setting allows them.
8. **Natural play** — `/observer:preset standard`, play 40–60 minutes normally (building, a cave, a night). Expect nothing
   during the 12-minute grace period, then an encounter every few minutes (2.5–5 min apart at stage 1, shorter at night
   and underground), with a longer quiet stretch every 3–5 encounters. Then `/observer:restore` and confirm no Veil/Effigy blocks remain.
9. **1.0.5 additions** (Config Wheel → Test an encounter, Survival): **The Flare** — throw it near the staring figure:
   the flare flies like a snowball, burns with a white hissing glare and lights the area, and the figure recoils and
   tears apart; craft one (glowstone dust + gunpowder + paper → 8). **The world goes quiet** — with music playing, the
   music stops and a faint high ringing rises; after 20 s your music comes back on the game's schedule. **A page you
   didn't write** — a scratching sound, a message, then Field Notes → *Pages I didn't write* shows it. Stand still 4–5
   minutes in a house with a door to make it your home, then test **Signs** (a sign by the door with readable text,
   facing the door), **It returns what you threw away** (drop an item, walk 10 blocks: a knock, the item outside the
   door), **It's Inside** at night with the torches out (it is in a dark corner behind you; a torch or a 2 s stare
   sends it away), and **Borrowed Eyes** facing a cow or villager (it stops and its head follows you). Finally
   `/scriptevent observer:learn light 3` and check Field Notes → *What I have learned*.
10. **1.0.6** — Test an encounter → **The floating chase**: it rises a block off the ground; look away and it surges
   at you leaning forward with its arms and legs streaming behind; look at it and it drifts upright and limp; no
   footsteps, a rush of air instead. **Climbing after you**: pillar up 5+ blocks first; it climbs the side of your
   pillar hand over hand, staring up at you, and hangs just below you. Check the hands meet the wall and the body
   does not sink into it. In a 3-high tunnel, the floating figure should stay inside the ceiling. While it drifts and
   you hold its gaze, it should be nearly still and then jerk: its head snapping to a wrong angle and holding there, a
   shoulder hitching, the whole body dropping and catching, each with a crack.
11. **1.0.7, the Weeping Mire** — make sure the stand-alone Weeping Mire packs are not active, then on a new world
   `/locate biome wmire:weeping_mire` and go there. Check the Mire looks as it did in the stand-alone add-on: black
   fog, its lighting and colour grading, dark water, weeping trees and giant weeping trees, bone roots and grass,
   silt ponds, cabins; wind gusts with leaves and streaks; leaves falling from the canopy; music silent. The content
   log must be empty. Read a torn page (use it): the note opens as a form, *Torn Page n/8*. Then
   `/scriptevent observer:trigger mire_watcher`: the Observer stands among the trees, not inside the canopy; look at it
   and it holds your gaze, then is gone in black mist with a cave sound. `/scriptevent observer:mirepage all`: the
   title *it knows your name*, and it is behind you.
12. **1.0.8** — Test an encounter → **The Strike**: it comes at you a block off the ground (no footsteps, a rush of
   air), and the wind-up and the strike happen in mid-air with its legs hanging, never touching down; drive it off with
   the lens: the recoil is in mid-air too. **See it now** shows the same. On a few new worlds, check you never start
   inside the Mire and that it is in sight or a short walk away.
13. **1.0.9** — `/scriptevent observer:standoff auto` (it is on by default in play), `/observer:stage 3`, then
   `/observer:trigger distant_watch`: look at it for a second, then away; each time you look back it is closer. Stare
   at it and keep staring: its neck cracks, it rattles, and after a few seconds it shrieks and comes at you, fast,
   floating. Shoot an arrow at it in another standoff: the same. In a cave with a high ceiling,
   `/scriptevent observer:stalk hang` then trigger it again: it hangs upside down from the ceiling (check the feet
   meet the ceiling and the arms dangle); look away and it is standing below. Build a stone box around yourself
   with one 1-block hole, `Test an encounter → The Strike`: it crawls in flat and stands up inside; with glass walls
   it breaks in (the glass comes back); with a door it opens it. When any encounter ends it simply vanishes where it
   stood.
14. **1.1.0** — With music playing, trigger any encounter: the music stops, and fades back a few seconds after it is
   gone. Stand near it, then let it come for you (Test an encounter → The Strike): a heartbeat, quickening, and a light
   tremor when it is on you (none with camera effects off). Stand in a field with trees, Test an encounter → Peeking
   from cover: it is behind a trunk, only its head, a shoulder and a hand showing, its head following you; look at it
   and it ducks, look away and it looks round again — after two catches on the other side. Sprint at a distant figure
   (`/scriptevent observer:charge auto`, stage 3): it either comes for you or is gone; if gone, at night it comes back
   soon. Put Mire planks in a furnace as fuel, and craft Bone Root into bone meal. Field Notes → Lessons → "It knows me"
   after staring it down a few times.
15. **1.1.1** — At night, stand by a bed in a room with space at its foot, Config Wheel → Test an encounter → At the
   Foot of the Bed (or `/scriptevent observer:paralysis always`, `/observer:stage 3`, then sleep): the screen goes
   black, then the room comes up from the pillow — check that nothing of your own body is in view, that the HUD is
   gone, that you cannot move or turn, that its head is in frame (near the top) with the foot of the bed at the bottom,
   that the "trying to turn" drift is subtle, and that the blink hands everything back with you standing beside the
   bed. Quit in the middle and rejoin: you can move and look around. Then put a few cows, sheep, a tamed dog and a cat
   in a pen and Test an encounter → Getting too close beside it: they turn to it one after another and go still, some
   edge away and look back, the dog growls and whines when it has gone, the cat hisses. Settings → "Animals sense it"
   off: they ignore it.
16. **1.1.2** — Music volume up. Test an encounter → anything with its body: the game's music gives way to its theme,
   and comes back a few seconds after it has gone; do the same in the Weeping Mire for the lurking theme (listen for
   the loop's seam after ~50 s). Spot it (The Figure at the Edge): a sting. Stand with your back to it within a dozen
   blocks (`/scriptevent observer:whisper always`): a whisper from where it stands. The lunge and the rage: the scream.
   Judge the mix as a whole: nothing should jump out except the scream.
17. **1.2.0** — Night, Survival, stage 3 (`/observer:stage 3`): stand among zombies, skeletons, spiders and creepers and
   Test an encounter → Getting too close: they stop and turn to it, back away, and are gone when you look away. Let a
   zombie hit you (`/scriptevent observer:notyours always`): it stands behind the zombie, which turns and is torn
   apart. Config Wheel → Other creatures while looking at a zombie: mark it "Its rival", test again — torn apart. Name
   one with a name tag: it is left alone. With another add-on's hostile creature in the world, check the same.
18. **1.2.1** — Stage 3: Test an encounter → Getting too close with four or five hostile creatures around it: three
   walk out to stand around you and stare, with two small cold glints for eyes; look away and back. Stage 4: they come
   closer only while you are not looking, and stop dead when you do. Stage 2+: stand facing a zombie 15 blocks off,
   Test an encounter → Its Eyes: it stops and stares; look at it. Provoke a rage (stage 4, stare it down) with
   creatures around: they are let go and come with it.
19. **1.3.0** — Config Wheel → Other creatures, looking at a creature from another add-on (or a zombie): mark it *Its
   puppet*. Stage 3+ (`/scriptevent observer:possess always` for no waiting): it is taken (its eyes), brought up to the
   surface if you are up there, lurks at the edge of your sight, is turned loose (stage 4+), and is put back where it
   was. Look at the tells: eyes, wisps, shreds, the twitch, its voice; the Witness Lens on it. At home at night with a
   zombie nearby: Test an encounter → Knocking (open the door). Near a villager at night: Bait. Near a few zombies:
   One of Them. Mark a kind its rival and stand away from one: What Was Left. Stage 5, midnight, at home:
   `/scriptevent observer:night`.
20. **1.4.0** — With another add-on whose creature its own scripts move about (a cave dweller, say), mark it *Its
   puppet* and play it in Survival at stage 3+ (`/scriptevent observer:possess always`): whatever that add-on does to
   it — teleporting it, hiding it, despawning it — it stays where the Observer puts it, it cannot hurt you while it is
   only held, and if that add-on removes it, it is back in the same place a moment later. Watch for the pull back (a
   crack, a puff of shreds) and for anything odd that add-on does with a creature brought back. Stage 4, Standard
   aggression: let it be turned loose and run — it should keep up with a sprint, come round walls, climb a low wall,
   open a wooden door. Kill one (`/scriptevent observer:puppet take` near a zombie, then hit it): a Cold Eye; craft four
   with string into the Charm and walk near a puppet holding it — the hum, louder facing it. Test an encounter → The
   Mirror (a cow 15 blocks ahead) and The Guide (a cow 10 blocks off); `/scriptevent observer:procession` at night near
   three or more villagers (and in bed); `/scriptevent observer:mine always` with a zombie walking at you. Provoke a rage
   with creatures around (stage 4) from inside a house: one should wait in the doorway.
21. **1.5.0** — Stage 3+ (`/scriptevent observer:stage 4`): it should speak now and then — in chat under a name that
   keeps changing, as a whisper over the hotbar, and from stage 4 sometimes as a title — and use your name, your
   coordinates, your bed, your deaths. `/scriptevent observer:talk ask` opens one of its questions: answer each way
   once (it shows itself, gets angry — the ground breaks up — comes inside, knocks, or leaves you alone for a while),
   then once press Escape and once leave it for a minute ("Answer me."). Mark a creature its puppet and watch it glitch:
   a jitter, a freeze, a snap round, its name scrambling, a crackle of static, the shreds around it — and it is still
   its own. Near several animals and a zombie: `/scriptevent observer:takeover` — all of them turn to you at once, one
   follows you wearing your name, then the hostile ones hunt you. `/scriptevent observer:corrupt`: the ground around you
   breaks up into black, red and crying obsidian for a few seconds, then is exactly as it was. Run from a chase
   (Test an encounter → The Closed Path or a rage) — it should appear in front of you, and the second time you run to the
   same hiding place it should already be there. The music: from stage 4 its stalking theme, the chase theme in a chase,
   its theme in the Mire, and at stage 5 the end theme — check they are loud enough but not painful. Find a ruin in
   the Mire (`/locate structure wmire:drowned_chapel`; likewise `wmire:watchers_spire`, `wmire:bone_altar`,
   `wmire:sunken_archive`, `wmire:surveyors_camp`): it should sit on the ground (the archive sunk into it), with its chest, barrels and lectern book.

22. **1.5.1** — In a village or near a house, with no trees close: Test an encounter → Peeking from cover; it should
   be hidden behind a wall or round a corner with only its head showing, and duck back when you look straight at it.
   Next to a bush with nothing solid nearby, it should say it needs cover instead. Stand still while it floats at you
   (Test an encounter → The floating chase), then walk, then sprint: its speed should follow yours. Config Wheel → Sound
   Test: play each track (Music volume up) and each sound; stop. Walk into new land of the Weeping Mire: long unbroken
   stretches; find an Eyebloom: watch its eye move and blink, look away and back (it has turned to you), stare at it
   from close (it shuts), break the stalk (the whole plant falls).
23. **1.6.0 — its dwellers.** Config Wheel → *Its dwellers*: switch the Goatwalker off (its music stops, it is gone),
   set the Brinesleeper "Twice as often" and the Shaftbreaker's danger to its highest, open each one's own settings from
   there. Find the Stellar Taiga (`/locate biome goatwalker:stellar_taiga`) at night: when the Observer comes near the
   Goatwalker, the Goatwalker should glow with its glitch and come for you. Its music and the Observer's should never
   play over each other.
24. **1.6.0 — the Rift.** Config Wheel → *The Rift* → *Open one near me now* on open ground: a crack in the air should
   grow over six seconds into a tall violet oval (five by seven blocks) of swirling stars with a glowing rim, sparks
   and motes round it, now and then a crimson eye opening in it; it should turn to face you as you walk round it and
   light the ground round it. Walk into it: a violet flash and you are at a ring of standing stones in dead pines, mist
   and rain (the rain should not fall under a roof), lightning now and then (a flash, thunder). Check the sky is the
   mist's colour and not bright blue by day. The way out stands in the middle of the stones. Find the church (its
   crimson lamp on the spire) and the castle (the lamp on its tower): pews, the body on the altar, the eye window, the
   crypt, the graveyard; the gatehouse, the gallows, the throne under the crimson eye, the treasury behind bars, the
   library, the dungeon. Open a chest. Meanwhile it should be glimpsed in the trees, laugh off in the rain, stand behind
   you, bleed the trees, and charge — on *Rarely* you can outrun it, on *Constantly* you cannot. Throw a flare at it.
   Walk off the edge into the void: you are back at the stones. Walk into the way out: you are back where you went in.
   Set *Never*: no rift opens.

## 7. Bugs found and fixed

**Found by runtime testing**
* Supplied geometry renders mirrored unless X is mirrored in JSON space — renderer convention fixed and verified against
  the supplied previews; stoop pose deepened (3.23 → 2.81 blocks) to fit 3-high tunnels.
* `getBlockAbove` includes its start block → every headroom check failed; probes now start inside the open feet block.
* Placement could start inside rock in tunnels → placement requires an open start block and searches several heights.
* Oak doors are `minecraft:wooden_door`; door interactions were missed and the upper half's `open_bit` is stale →
  periodic ledger scan plus linked door halves.
* Relighting with a new torch was not seen → placed blocks are routed to running encounters.
* Pursuit result overwritten by the sighting → order fixed; pursuit/closed path froze in torchlight → lights along the
  approach are snuffed and light is tested one step toward the player.
* Custom items without a use component never fire `itemUse` → `use_modifiers` added (chalk, notes, eye).
* The vigil aborted itself as "body lost" when it removed its own body between rounds → intentional removals tracked.
* Content errors on load: `minecraft:movable` needs block format 1.21.100; recipe `unlock` context invalid; blocks with
  material instances need geometry — all fixed (0 errors since).
* Water: raycasts pass through water, so the surface was never found → explicit surface scan.
* Carving only considered the closest blocks (the tunnel walls right next to the player) → new candidate search on wall
  faces beside the path, 4–10 blocks away.
* The vanilla retreat goal did not move the body → scripted walk-away.
* Carving could open a wall face toward space behind the wall instead of toward the path → the open side must face the
  player (found in run 5's log).
* Periodic work inside fixed-rate loops was gated on `system.currentTick % n`, which only ever matches if the loop
  happens to start on a multiple of n. After the Config Wheel changed load timing, the block-change scan never ran, so
  a player closing a door the Observer had opened went unnoticed (run 6). Eye glints, chalk-mark display and footprint
  trails used the same pattern. All loops now count their own runs.

* *Peeking* only happened when a placement happened to be partly visible; nothing reacted to actual cover. It now
  follows the blocks beside it every second (`auto_peek_*`, found from the user's report).
* Animals meant to stand and stare at it kept drifting back to their own movement between rotation updates
  (`animals_face_it` was 3/4 in every run, 2/4 once) → they are now slowed to a standstill and re-aimed every 2 ticks.
* The new "notice" sound generator never terminated (its click gaps shrink geometrically and never reach the end
  time) — a tool bug caught while rendering, fixed before anything shipped.

* An encounter waiting in one long `wait()` noticed an abort only when the wait ended (up to 30 s later); waits now
  check every 5 ticks.
* With the faster creature, *The Closed Path*'s escape rule ("10 blocks further than at the start") stopped working;
  the new rule (broke the Veil and is on the far side of the seal from it) first never fired because a normalised
  vector was compared with a distance — caught by `closed_path_escape`, fixed, re-tested 12 / 12.
* The new too-close reaction cut *Borrowed Work* short (walking up to the source is that encounter's answer) — it now
  handles the approach itself; spots far below the player's level are penalised (an *Echo Ahead* spot landed 64
  blocks below the test platform).

**Found in 1.5.1** (the user's screenshot of it "peeking from cover" in the open, and the tests written for it)
* **It peeked from beside a bush, or from nothing**: a peek only asked for a block beside it, and leaves counted. Now
  its whole body must be hidden from you behind solid cover as tall as it is (leaves, glass, bars, fences and plants
  are not cover), with its head in sight round the edge; otherwise it stands (`peek_not_bushes_*`, `auto_peek_*`).
* **The engine's ray slips past blocks**: `getBlockFromRay` steps about a block at a time, so a diagonal line that only
  clips a log or a wall corner can pass straight through it ("none", with the log right there). The last few blocks
  before its body are now walked exactly, cell by cell; rays are cast past their end and only earlier hits counted.
* **Its head on the corner**: leaning out exactly one block put the line to its head on the very corner of the cover;
  its outer half now counts as its head being seen.
* **A house hid nothing**: only spots right next to a column were tried; round a house corner the spot is two or three
  blocks along the side wall (`peek_house_*`).
* Test-side: the old auto-peek test put the log beside it (what is now refused); the tests' own checks used the same
  engine ray (now an exact walk).
* **A line to a block was blocked by that block**: once rays reached their end reliably, a line to the centre of a
  pumpkin hit the pumpkin; *Something Facing You* then found nothing to turn. A line to a point inside a block is not
  blocked by that block.
* **Its rage crept**: following a standing player's pace, its rage fell to 4.1 b/s. Its rage is always faster than a
  sprint now, and pursuing or enraged it closes the last 6 blocks at full speed.
* **The corruption took away what stood on the ground** (since 1.5.0): grass, flowers, torn pages dropped off the
  ground it changed and were not put back with it. It only takes bare ground now.
* **The lens at point-blank**: with its body overlapping yours the lens's narrow look could miss it; within 2.5 blocks a
  wide look is enough.

**Found by the 1.5.0 tests**
* **A question nobody answered waited forever**: a form the player never closes (they walked away from the screen, or
  a simulated player) never answers, and the question was never asked again. It now gives up after a minute, closes
  the form, says "Answer me." and knocks (`talk_no_answer_is_an_answer`).
* **Cutting ahead only worked in one of its chases**: the relentless attack had it, but the pursuit (*Breathing Room*)
  and the test strike run chase loops of their own. One shared step now runs in all three (`ahead_it_is_in_front_of_you`).
* **The test strike had no chase music** until the rage took over; it now plays from its first step
  (`music_the_chase_when_it_comes`).
* Test-side: the glitch test watched for 6 s, too short when a scrambled name (30 ticks) held the next glitch back
  (8 s now); the test's flight was too slow to count as running away; the hiding place was recorded only after the
  test had moved the player on (script events arrive a moment late — the test now waits); a question it had asked on
  its own was still open when the test asked for one (the test counts from the start of its group).
* A dip in the tick rate during the procession (18.4 at worst, once in three) was traced with a developer-only step
  timer and pause detector: no step of the add-on took 25 ms or more; the pause (about 0.4 s) comes straight after the
  test builds its lot and spawns four villagers, and 1.4.0 shows the same dip on the same test (18.4, 20.0, 17.7). Not
  the add-on.

**Found by the 1.4.0 tests** (the hold was tested against a stand-in for another add-on's creature, driven by its own
scripts in the test kit's separate script context: teleporting it to the player, 25 blocks away, into the Nether and
every single tick; making it invisible; clearing its effects; deleting it; killing it; harming itself; and harming
players in its own name and in no one's)
* **Another pack's every-tick teleport won every frame**: script packs are ticked one after another, so a pack running
  after the Observer moved the creature after it had been pulled back — 0 of 60 ticks ended with the creature where it
  should be. Fixed with a second look at the end of the tick (its own script event, delivered after every pack's
  scripts have run): 60 of 60 (`hold_tug_of_war_won`).
* **Invisibility got through**: the effect-add before-event names the effect by its display name ("Invisibility",
  "Weakness V"), not its id, and the match was case-sensitive. Fixed (case-insensitive), and invisibility is also
  stripped every tick and at the end of the tick: visible on 40 of 40 looks (`hold_cannot_be_hidden`).
* **The hunt was slower than intended**: ground friction takes about a third of the speed set each tick — 3.99 blocks a
  second measured against 5.8 meant. The speed set now allows for it: 5.78 measured (`chase_about_a_sprint`).
* **A pack's blocker gave up its doorway for good** once the creature driving at the player reached them (the guess at
  which way the player is running flipped, no doorway was found, and it became a cutter for the rest of the hunt). It
  now keeps its doorway until it finds a better one or the player is well past it (`pack_one_waits_in_the_doorway`).
* Test-side: a pack's own dynamic properties are its alone, so the test kit could never read the Observer's note on a
  creature — the checks now ask the Observer which creatures are its. The stand-in stood exactly 5 blocks from the
  player, where its scripts' harm (within 5) never fired — moved to 4, so 9 blows in its name and 8 in no one's were
  actually undone. The herald group ran straight after the servants group in a targeted run, so the encounter it
  announces was still on cooldown (not so in the full suite). The pack's player is held in place, as the blows of the
  one rushing them knocked them toward the doorway — where the waiting one rightly turned on them.

**Found by the 1.3.0 tests**
* *In the Mire* could still stand just outside the Mire at its edge (a pale garden): 1.2.1 kept only the tree spot inside,
  but its other spots were not checked. Every spot is checked now (each search sampled a few times); an ordinary
  appearance is put off rather than stand outside its home, and a torn page's takes the nearest in the Mire it can find,
  else the nearest it can (`mire_watcher_in_the_mire`: the Mire groups three times over, 64 / 64).
* *Not Yours* came for a creature whose blow did no damage (a creature too weak to hurt — and every creature it holds is
  made that weak), so it could have torn apart one of its own; blows of no damage and blows from its own are ignored.
* Test-side: see the targeted 1.3.0 row (reach for the second take, the surfaced creature on a structure, the Mire
  creatures spawned at the platform's height, a cow trailing a fast test player, music still ending from the group before).
* A watcher walking to its place behind the player could pass right by them, within reach — too weak to hurt, but it
  swung at them; it now goes round them. Test-side: creatures may back away out of sight and be gone before they stop
  (the "sent" event now says how far they had got), and a watcher whose way is blocked watches from where it got to.
* Test-side: groups run after the night-time ones met the night's own creatures (a skeleton that spawned on the test
  field hit the player, and *Not Yours* — rightly — went for it); the creature groups now begin in daylight with no stray
  monsters about, and the night-time groups give the day back. A probe confirmed that Weakness V (what every creature it
  holds is given) leaves a blow at 0 damage — for Minecraft's creatures and the stand-in alike.

**Found by the 1.2.1 tests**
* *In the Mire* could stand behind a tree just outside the Mire, at its edge (a pale garden): the trunk search
  (1.1.0) never looked at the biome. A trunk outside its home is passed over now (`mire_watcher_in_the_mire`).
* A load-order crash on the server: a module the director loads (through `encounters/common.js` → the creature
  module → the animals module) led to *Borrowed Eyes*, which registers itself at load — before the director's registry
  existed. The script stopped; nothing ran. `tools/validate.mjs` now walks the director's imports and fails on any
  module in them that registers an encounter (proved by putting the bug back: it is caught).
* Its watchers were held by a single 1.5 s Slowness: after that they walked on, to two blocks from the player, and
  hit them; the hold is renewed every half second and they step back if nearer than four blocks
  (`servants_quite_still_at_stage_3`, `servants_never_nearer_than_4`, `servants_never_hurt_you_creeping`).

**Found by the 1.2.0 tests**
* A creature between the player and it backed away from it — toward the player — and could hit them once its
  weakness had run out on the way; it now walks away from it and from the nearest player both, and stays harmless
  (Weakness V, a creeper's fuse put out) for as long as it answers to it (`dominion_no_harm_from_those_that_answer`).
* Test-side: the named husk (left alone on purpose) hunted the test player as any husk would; only hits from
  creatures that answer to it count against it.
* Test-side: on its way to the player the named husk brushed past a creature being held and nudged it 0.43 blocks;
  the two creatures it leaves alone are now kept in place by the test itself (all held creatures: 0.00 blocks, three
  runs).
* Test-side: while the charge test let the director run to see the ambush spring, it served another simulated
  player who had waited longer (fair, as designed), and the global gap after that plus the silence before the ambush
  outlasted the test's wait; the other test players are in Creative while it runs (`charge_ambush_sprung`).

**Found by the 1.1.1 tests**
* After the paralysis the player was left standing on the bed: the floor cell beside it was searched from 1.5 blocks
  up with a search depth of 2, which does not reach the floor; it searches 3 deep now, as the spot at the foot of the
  bed already did (`paralysis_beside_the_bed`).
* Animals held still with heavy slowness still drifted up to half a block (a dog, a horse); their horizontal velocity
  is now cancelled each tick while they stand (`animals_go_still`: 0.00 for all eight).
* Capability probes before the build: a sleeping player is woken by a teleport without the night being skipped (the
  skip comes at 100 ticks asleep, so it decides at 30); the camera, fade and input-permission calls are accepted for a
  simulated player but its movement is not locked (simulated players ignore input permissions — the tests read the
  permission state instead); walking animals by plain impulses ran away (one cow at 10 b/s) while others barely moved,
  so the walk holds a set velocity instead (1.1–2.3 b/s, straight).
* Test-side: the old `animals` group (M8, through the removed dev hook) is replaced by the new group of that name.
* Test-side: the vigil test could stand the player in the air beyond the platform's edge (a viewpoint 6 blocks from
  where it stood, chosen without checking for ground), and a test player who died stayed dead for the groups after
  it; the viewpoint needs ground now and `freshTarget` respawns a dead test player (`vigil_completed`).

**Found by the 1.1.0 tests**
* Hanging from a ceiling closer than 14 blocks, it was "approached" the instant it appeared and went straight into
  the standoff: approaching now means coming closer than it first stood, less 4 blocks (`stalk_hang_stays_put`).
* The tree peekaboo ran only once a second (it sat after the maintenance loop's every-fourth-run return), so it was
  slow to duck; it runs every 5 ticks now.
* The first peek lean put a hand in front of its face and left its chest out past the trunk; the clip was refitted
  with the offline renderer (head about a block out, the body behind the trunk, the hand on the bark).
* Test-side: the "Peeking from cover" wheel test still waited 15 s for its end, but behind a tree it now plays
  peekaboo for up to 20 s; it waits 23 s now (`test_peek_outcome`).

**Found by the 1.0.9 tests**
* Through a gap or a doorway it struck from the opening, still lying flat, and missed: it now comes all the way in
  and stands up before it strikes (`squeeze_gap_reaches_you`, `squeeze_door_reaches_you`).
* The first rage speed (melee speed ×1.75) measured 11 b/s, twice a sprint: it is ×1.5 now, ~8 b/s.
* Test-side: the new cages sat on the open stretch the "peek needs cover" test relies on, and the flat field has no
  real ledges; the cages and a stone ridge now stand in a yard of their own.

**Found by the 1.0.8 tests**
* The first biome tuning made the Mire take taigas too, and the test arena — a taiga — became Mire; the new
  `setup_arena_not_in_the_mire` check caught it. Taking the taigas made no difference to how close the Mire is to
  spawn (§5.4), so they are left alone.
* A new world's spawn is unset (y 32767): the game picks the spot itself, which may be away from 0,0 when 0,0 is
  ocean. The first-spawn guard now treats any first spawn as "at the world spawn" while it is unset, instead of
  requiring it to be within 48 blocks of 0,0.

**Found by the 1.0.7 tests**
* In the Weeping Mire the watcher could be placed where the player could not see it, although placement had
  checked the line of sight: under the weeping trees its head reached into the leaves, and a ray that starts inside a
  block does not see that block — so it could see out while nobody could see it, and looking at it never counted.
  Placement now checks the line both ways for every encounter (`mire_watcher_seen`).
* A torn page could find no visible spot behind the player in thick trees and fell back to one deep among them; it
  now tries 8 blocks behind before that (`mire_page_behind`).
* The last torn page found the Observer still busy with the previous appearance and gave up; it now waits for it to
  be free, for up to a minute.

**Found by the 1.0.6 tests**
* *The Closed Path* sometimes found no spot ahead in a narrow tunnel (above, run 12): the search now looks along the
  corridor in a 5° cone with 40 samples before falling back to the old 22° cone.
* A taiga shadow could appear in the middle of the view and vanish at once (run 13): shadows now always appear 40°+
  to the side, never within 35° of where the player is looking.

**Found by the 1.0.5 tests**
* A Flare thrown mid-attack stopped the damage but not the attack: strikes delivered back to back never passed through
  `enc.wait()`, so an abort was never noticed and the creature kept winding up (no damage, because of the new
  `repelled` flag) until the attack timed out. The same loop could keep a stopped encounter alive in other ways (a dead
  or departed target). The attack loop now checks for an abort before every strike (`flare_mid_attack_ends_it`).
* After that fix the flare ended the attack but the outcome read "struck": the attack loop recorded its last strike as
  it unwound, overwriting *flared*, so it would have learned the wrong lesson. An aborted encounter's outcome can no
  longer be overwritten.
* *Signs* never found a spot: the floor check used `Block.isSolid`, which does not exist in `@minecraft/server` 2.10.0
  (the call failed silently inside `safe()`). It now uses the same floor rules as effigies (`sign_placed`).
* Escape learning could miss its third use: every count faded a little each minute, so three escapes a few minutes
  apart added up to 2.99 and it never adapted (seen when the learning test ran late in a long sequence). Counts now
  stay whole while a way out is in use and only fade after 20 minutes unused.
* *While You Slept* sometimes staged no effigy: the effigy spot is drawn at random within 2 blocks of the bed and was
  given up when the draw landed on the player's own cell (an old bug; it had passed by chance in every earlier full
  run). Occupied cells are now skipped and another spot is drawn (`night_visit_staged`).
* *It's Inside* could not appear in a small room once the player faced the far corner (spots had to be 4.5+ blocks
  away). Spots may now be 3+ blocks away, and the room-sized too-close distance is always shorter than where it stands,
  so it never vanishes the moment it arrives (`inside_leaves_when_lit`).

**Found by loading the pack in a game client (reported by the user)**
* An empty `animations` list in a controller state and object-valued client-entity `sound_effects` (see §1.1).
* A strike at point-blank range could "miss" because direction is meaningless at 0.4 blocks → in-front test skipped
  under 1.2 blocks.

**Found by an independent code review of all scripts (then fixed and, where possible, tested)**
* Two creative/sleeping players who had waited longest could block every other player forever → ineligible players are
  skipped before choosing (`mp_fairness`).
* A player whose encounters kept deferring held the director → deferrals release the global gap and back off per
  player and per type.
* A new home could never replace an old one once six areas were remembered → the current area is never evicted.
* Veil/mimic/effigy could be placed into a cell another player stood in; carving could dig a floor pit → occupancy check
  and wall-only carving (`seal_occupied`, `carve_*`).
* The body could be left standing when a body-free encounter that borrowed it was aborted, or a running walk-away could
  remove the next encounter's body → cleanup by ownership, walk-away stops when the body changes.
* Player state could be lost if they left within 5 s of a change → saved at the moment of leaving; shutdown saves are
  independent of each other.
* Fog and the chase tag persisted on a player who disconnected mid-encounter; one encounter's fog cleanup could remove
  another's → per-encounter fog ids, cleared on rejoin.
* Mimic sand/gravel could fall and duplicate → gravity blocks mapped to non-falling look-alikes.
* The add-on clock was only saved when the world state changed → saved every 5 s on its own.
* *Something Facing You* rewarded any release (a ward, an explosion) → only a player putting it back counts.
* The vigil could be started from a stale form (day, already running, someone else's encounter) → re-validated.
* Witness Lens cooldown was 2 s in script but 20 s in the item and docs → 20 s.

**Found in 1.6.0** (merging the dwellers, building the Rift, and the tests written for them)
* **One namespace for a pack's commands**: the Brinesleeper's `brine:*` commands were refused next to the Observer's
  `observer:*` ones (a pack may register custom commands under one namespace) — moved under `observer:` by the merge.
* **`bone_visibility` booleans**: the Goatwalker's void fence used `true`/`false`, which this game version refuses —
  Molang strings now.
* **The texture lists' headers**: merging whole `terrain_texture.json` files clashed on their header keys — only the
  texture lists are merged.
* **A switched-off dweller's music came back**: when the music playing stopped, the channel resumed the newest track
  any dweller wanted, including one switched off since — it skips them now.
* **The Mire shrank to 4 %** when the Stellar Taiga kept every forest: the birch and dark forests went back to the Mire.
* **Block names**: `minecraft:dead_bush` is `minecraft:deadbush` here, and `minecraft:chain` resolves to
  `minecraft:iron_chain` — the pieces are written with the ids the server itself reports (`otest:states` now prints
  each name's type).
* **Its peeks in the Rift**: the Rift's dead pines and the Goatwalker's void trees were not trunks to it — they are now.

**Found in 1.7.0** (making the Hollows a cave biome, growing the Rift, and the tests written for them)
* **Two biomes on one vanilla biome**: the Hollows and the Stillwater Caves both claimed the dripstone caves, and
  *neither* appeared — the Stillwater Caves take the lush caves now.
* **A subsurface builder needs biome format 1.26.30**: at 1.21.110 the biome registry refused the Hollows' walls (the
  "format_version must be 1.21.110" lines that followed were only a cascade of that refusal).
* **A `structure_template_feature` needs `constraints`**: the chambers' features were refused until they carried a
  `block_intersection` allowlist.
* **`/locate biome` refused the Hollows' id** with a syntax error: the cave biomes are found by sampling instead
  (`otest:cavemap`, `otest:cavewide`, `otest:hollows`).
* **A block state holds at most 16 values**: the eyebloom's 17-value heading was refused, and with it the whole block —
  16 headings and an `aimed` flag now.
* **The realm's shuffle was thrown away**: `shuffle()` returns a shuffled copy, and the layout shuffled and then used
  the unshuffled list — the church and the castle had always stood in the same two cells (1.6.0).
* **Ten ticking areas in a world**: with the test kit's own areas held, some of the realm's seven columns were refused
  and the build waited 40 s for chunks that never came (44 s for 49 pieces) — it now lays out as many columns as the
  game will hold, then the rest, and never touches anyone else's areas (6.8 s with six of a player's own areas held).
  Loading one column at a time instead took 96 s: each area takes seconds to come in.
* **`minecraft:spectral_arrow` is not a Bedrock item**: the watchtower's loot gives a crossbow instead.
* **The Brinesleeper's new sound entries** were written as bare strings, which the schema refuses — full entries now,
  keeping each old entry's settings (stream, volume).
* **The Hollows sampler read empty ground**: it waited for one corner of its sample to load — it waits for all of them.

## 8. Not verified

* Anything a client shows or plays: model, animations, the glowing eyes, wisp aura and vanish burst, other particles,
  fog, block models, icons, sounds (including the new voice and shriek), forms, captions, camera effects (§6).
* A real player disconnecting and reconnecting (simulated players cannot reconnect with the same identity).
* Each pacing rule individually (quiet periods, recovery, anti-repetition, deferral back-off): they run in every test,
  and the natural-director tests start encounters on their own, but timings were not asserted one by one.
* Escapes from the pursuit by out-running it 48+ blocks or by outlasting its 35-second limit (the arena is too small);
  the water escape is tested.
* The sleep trigger of *While You Slept* (simulated players cannot sleep; the encounter itself is tested).
* 1.0.5: what the silence sounds like (the server accepted every `playMusic` / `stopMusic` call; whether the game's own
  music resumes promptly afterwards is up to the client), the flare's sprite, glare and sounds, the rendered sign text,
  the "Pages I didn't write" and "What I have learned" forms, and the shore-wait, from-behind, outrun, double-seal,
  lens and blow adaptations individually (they share the asserted code paths: counting, adapting, `shrug`, thresholds).
* Crafting a Flare in the crafting UI (the recipe loads without errors; the recipe book needs a client).
* 1.0.8: how the strike and recoil look in mid-air (the server shows the `observer:afloat` property set on every
  strike in the tests; the look is an offline preview), and a real client's first spawn in a new world whose spawn is
  inside the Mire (the move is tested with simulated players; a real join goes through the same `playerSpawn` event).
* 1.6.0: anything the rift and the Rift show or play in a client (§6, 24), a real player disconnecting inside the
  Rift and coming back after it was laid out again (the code path is the same `playerSpawn` one; simulated players
  cannot reconnect), two real players in the Rift at once, a rift opening in the Nether or the End on its own schedule
  (opening is tested in the overworld; the placement code is the same), and how the dwellers' own encounters play
  alongside the Observer over hours of play.
* 1.7.0: how the eyeblooms' turned heads look (the states and permutations are tested; which way a geometry turn goes
  on screen follows Blockbench's convention and needs a look in a client), the grey sky (the mist is fixed-distance;
  whether the whole sky takes its colour on every device), the Rift's new textures and places in a client, the new
  music and voices as heard, the Shaftbreaker following someone up out of the caves after a real hunt (the rule is
  tested by counting escapes; real hunts in a cave were not run to their end three times), and a real player walking
  up to a Shaftbreaker in the middle of one of its scripted scenes (those have their own reactions, unchanged but for
  reaching a little further).
* Phones, consoles, low-end devices, and Realms.
