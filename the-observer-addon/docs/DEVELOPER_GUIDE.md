# Developer Guide

## 1. Layout

```
the-observer-addon/
├── packs/
│   ├── TheObserver_BP/            behaviour pack (shipped)
│   │   ├── entities/the_observer.json     body: properties, modes, physics
│   │   ├── entities/shadow.json  flare.json  taiga shadow; the thrown flare (projectile)
│   │   ├── blocks/                        veil, effigy, ward_lantern; the Weeping Mire's 12 wmire: blocks
│   │   ├── items/  recipes/  loot_tables/
│   │   ├── biomes/  features/  feature_rules/  worldgen/  structures/wmire/   the Weeping Mire (merged, 1.0.7)
│   │   ├── structures/rift/  blocks/rift/  loot_tables/rift/  entities/rift_portal.json   the Rift (1.6.0)
│   │   ├── scripts/dwellers/{goatwalker,brinesleeper,shaftbreaker}/   its dwellers' own code (merged, 1.6.0)
│   │   └── scripts/                       all game logic (ES modules, @minecraft/server 2.10.0)
│   └── TheObserver_RP/            resource pack (shipped)
│       ├── models/entity/the_observer.geo.json         supplied geometry (namespaced copy)
│       ├── animations/the_observer.animation.json      supplied clips (namespaced copy)
│       ├── animations/the_observer_supplemental.animation.json   stalk_walk, peek, recoil, stoop, look_at_target
│       ├── animation_controllers/  entity/  render_controllers/
│       ├── sounds/ (47 original .ogg + definitions)  particles/  fogs/  textures/  texts/
│       └── biomes/  atmospherics/  color_grading/  lighting/  water/   the Weeping Mire's look (merged, 1.0.7)
├── source_assets/supplied/        the ZIP's contents, untouched, with SHA256SUMS.txt
├── source_assets/supplied_weeping_mire/   the user's Weeping_Mire_v1.2.6.mcaddon, untouched, with SHA256SUMS.txt
├── source_assets/supplied_dwellers/       the user's Goatwalker, Shaftbreaker and Brinesleeper .mcaddons (1.6.0), untouched
├── tools/                         asset pipeline, validator, packager, offline renderer
├── tests/bds/                     dedicated-server harness + GameTest test kit (dev only)
├── docs/                          this documentation
└── dist/                          built .mcaddon / .mcpack + checksums
```

### Script modules (`packs/TheObserver_BP/scripts/`)
| Module | Responsibility |
|---|---|
| `main.js` | wiring: startup, events, loops (5/20/100/1200-tick), evidence traces |
| `core/constants.js` | identifiers and block/sound tables (block IDs verified against vanilla data) |
| `core/util.js` | vectors, RNG, dimension helpers, `allPlayers()`, debug/trace/emit |
| `core/state.js` | world + per-player state, chunked JSON dynamic properties, the add-on clock |
| `core/settings.js` | settings, presets, aggression/damage, captions |
| `world/sight.js` | gaze, line of sight (sees through glass/bars/fences), visibility of body points, `GazeTracker` |
| `world/space.js` | valid standing positions, cover, wards, `findSpot`, corridor detection |
| `world/ledger.js` | recorded, reversible block changes; break/interact/scan handling; persistence |
| `world/manipulate.js` | the block manipulation mechanics M1–M7 (M8, the animals, is `observer/animals.js` since 1.1.1) |
| `observer/body.js` | the single physical Observer: spawn, state/mode, facing, stoop, eye-glow flag, auto-peek, strike, withdraw, vanish, strays |
| `observer/memory.js` | breadcrumbs, haunts, route familiarity, habits, attentiveness, lifetime tallies |
| `observer/illusions.js` | taiga shadows (`observer:shadow`), vanish on look |
| `observer/learn.js` | escape learning: counts ways out, adapts to one, `shrug` / `lightBonus` / `holdFactor` / `outrunBonus` |
| `observer/hush.js` | the silence before dangerous encounters (per-player music) |
| `observer/climb.js` | climbing after a player who is above it: `needed`, `plan` (cling at an edge / over the top), `after`, `letGo` |
| `observer/profile.js` | what it knows about each player: habits (1 − e^(−n/3)), places, nights, lights, per-encounter effectiveness; `weightFactor`, `known` |
| `observer/charge.js` | running at it: `decide` (attack or not, with reasons), `setAmbush`, `favours` |
| `observer/dread.js` | its presence, felt: per-player dread, the heartbeat and the tremor |
| `observer/dominion.js` | it rules them (1.2.0): `standing` (kin / rival / left alone), the yield → leave → sent-away phases, `tearApart`, `status` |
| `observer/puppets.js` | its puppets (1.3.0): `take` / `release` / `setMode` / `place`, the tick (modes, tells, voice, shared senses), `lensOn`, `nearest`, `recover` / `recoverLoaded` / `registerEvents`; its hold (1.4.0): `hold` and the late look, the damage / effect / removal before-events, `bringBack`, what it learns of each kind (`note`, `strict`, `keepBelow`, `kinds`), the `mirror` and `lead` modes |
| `observer/possession.js` | what it does with them outside encounters (1.3.0): marked puppets, the one cow, guards in the Mire, the night they turn, tribute, keep-away; `tick`, `onHurt`, `nightNow`; 1.4.0: its pack (`packHunt`), the procession (`processionNow`), mine first (`fast`), kept below |
| `observer/herald.js` | its herald (1.3.0): `wanted`, `begin`, `due`, `end` (the director waits for it as for a silence) |
| `observer/chase.js` | driving its puppets (1.4.0): `drive` (straight, or along a route; doors, climbs, hops, the twitch when stuck), `hunt` (speed, lunge, the strike through it), `packGoal` (driver / cutter / blocker), `face` |
| `world/path.js` | finding the way for a driven creature (1.4.0): `straight`, `search` / `plan` (A* as a `system.runJob`), `chokepoint`, `bodyCells` — it depends only on the world |
| `progression/charm.js` | the charm of cold eyes (1.4.0): the hum near its puppets |
| `observer/talk.js` | it talks (1.5.0): `say`, `react`, `ask` (and `hooks.act`, filled in by main.js), `fourth`, `glitch`, `tick` |
| `observer/corrupt.js` | the corruption (1.5.0): the ground breaks up for a few seconds, through the ledger |
| `tools/synth_music.py` | its broken music and its glitch / static stings (1.5.0), original, rendered from oscillators |
| `tools/make_structures.py`, `tools/nbt_le.py` | the Weeping Mire's ruins (1.5.0): .mcstructure files, loot tables, lore and world generation; a little-endian NBT reader/writer |
| `mire/eyebloom.js` | the Mire Eyebloom (1.5.1): its custom component (break one part, the plant falls) and `tick` (heads turn to you unwatched, shut when stared at, weep); 1.8.0: `grow` (the Eyebloom you carry, put down as a stalk, stands whole), `planted` (watched wherever it was planted) |
| `ui/sounds.js` | the Sound Test (1.5.1): every track and sound, `playTrack`, `playEffect`, `stop` |
| `tools/make_eyebloom.py` | the Eyebloom's textures (the eye's flipbook strip included) and its 1×3×1 .mcstructure (1.5.1) |
| `encounters/mirrored.js`, `encounters/guide.js` | The Mirror and The Guide (1.4.0) |
| `encounters/knocking.js`, `bait.js`, `among_them.js`, `rival_hunt.js` | Knocking, Bait, One of Them, What Was Left (1.3.0) |
| `encounters/its_eyes.js` | its eyes (1.2.1): `eyesFor` (a creature that answers to it, ahead and in sight), the encounter |
| `world/walk.js` | is the way ahead walkable (shared by the animals and the creatures that answer to it; loads nothing else) |
| `encounters/not_yours.js` | it does not share (1.2.0): `onHurt` (from `entityHurt`), the encounter |
| `observer/animals.js` | the animals know (1.1.1): near its body they turn to it and go still, edge away and look back, growl, hiss, whine; `tick` (every tick), `status` |
| `encounters/paralysis.js` | at the foot of the bed (1.1.1): `watchSleep` (decides once per sleep), the encounter (`findBed`, `stage`, lock / `release`), `recover` (on join and reload) |
| `observer/squeeze.js` | through tight spaces: `plan` (A* over blocks: gaps a block high, doors, breakable glass/leaves), `traverse` (opens, breaks, crawls), `unstick` (call from any approach loop) |
| `observer/pages.js` | pages in another hand, built from tracked numbers |
| `observer/returns.js` | items thrown away, returned to the doorstep |
| `mire/mire.js` | the Weeping Mire (ported from its own script): `inMire`, time spent there, wind and leaves, the torn pages (`afterRead` calls the Observer), and a first spawn inside it moved just outside (`firstSpawn`) |
| `progression/flare.js` | the Flare: throw, light block, glare, burn-out |
| `director/context.js` | per-player situation snapshot (`mire`: in its home), `effectiveStage`, `moodFactor` |
| `director/encounter.js` | the runtime object passed to encounter scripts |
| `director/director.js` | scheduling, selection, multiplayer fairness, bookkeeping, recovery |
| `encounters/*.js` | one file per encounter; each calls `register()` |
| `progression/discoveries.js` | discoveries, Vestiges, stage advancement |
| `progression/items.js` | Field Notes, Chalk, Lens, Ward Lantern, effigy rewards, blows |
| `ui/forms.js` | Field Notes UI, settings form, after-vigil choice |
| `ui/wheel.js` | the Config Wheel menu: status, preview, start now, presets, settings, encounter toggles, test, undo |
| `encounters/showcase.js` | the *See it now* preview (`preview: true`: any game mode, no progress, no block changes) |
| `dev/commands.js` | `/observer:*` commands and `/scriptevent observer:*` equivalents |
| `link/shared.js` | its dwellers (1.6.0): who each sees (`players`), the one music channel (`musicPlay`, `musicStop`, `observerTake`, `observerRelease`, `silence`) |
| `link/dwellers.js` | its dwellers (1.6.0): `DWELLERS` (each one's creatures, fixed choices, open, shutdown, command), `sync`, `setOn`, `tick` (they answer to it), `sendNow` |
| `ui/dwellers_page.js` | the Config Wheel's *Its dwellers* page (1.6.0) |
| `scripts/dwellers/*` | the Goatwalker, the Brinesleeper and the Shaftbreaker, as merged by `tools/merge_dwellers.py` (do not edit by hand: change the tool) |
| `rift/dimension.js` | the Rift (1.6.0): registers `observer:rift` at startup; `rift()`, `inRift()` |
| `rift/realm.js` | the Rift's realm: `layout` (a shuffle), `build` (ticking areas, the 49 pieces), `holdLanding`, `EXIT`, `ARRIVE`, `within`, `occupied`; 1.8.0: `takeSkyDown` (the 1.7.1 box, once) |
| `rift/portal.js` | the rift: `openNear`, `close`, `enter`, `leave`, the way out, `fastTick` (through it; facing you), `tick` (the schedule, shutting), `sweep`, `status`, `reschedule` |
| `rift/atmosphere.js` | the Rift's weather and rules: fog, rain, embers, `lightning`, nothing living, the void; 1.8.0: `domeTick` (its grey sky, a dome round each player) |
| `rift/nightmare.js` | the Rift made worse (1.8.0): figures in the mist, blood rain, flickers, far-off screams (`tick`, `hurry`, `hurryBlood`) |
| `rift/true_form.js` | its true form's moves (1.8.0): `blinkSteps`, `blink`, `afterimage`, `jumpscare` (on its blow in the Rift) |
| `rift/hunt.js` | its hunt in the Rift: `HUNT` (by level), the `rift_hunt` encounter (glimpse, behind, sounds, bleed, flash, charge), `tick` (whose round), `arrived`, `hurry` |
| `ui/rift_page.js` | the Config Wheel's *The Rift* page (how often; open one now; close it) |

## 2. Tooling

```bash
npm install                      # dev dependencies only (typings, schemas, ajv, typescript)
npm run typecheck                # tsc --checkJs against @minecraft/server 2.10.0 typings
npm run validate                 # official JSON schemas + cross-reference checks
python3 tools/check_vanilla_shapes.py --samples <bedrock-samples>/resource_pack
                                 # compare RP JSON value types with Mojang's vanilla files (catches
                                 # client-only load errors the schema package accepts; see its docstring)
python3 tools/build.py           # validate + typecheck + package into dist/
python3 tools/preview_anims.py docs/media/1.0.6 float_drift float_surge climb
                                 # animated GIF previews (front / three-quarter / side) of any clips
python3 tools/preview_anims.py docs/media/1.0.8 float_surge "supplied:attack+float_hang" --video floating_attack.mp4
                                 # "+" layers clips as the client does (the strike in mid-air); --video writes an MP4
python3 tools/preview_anims.py OUT hang --raise 1.3   # --raise: draw it higher (the hang's arms dangle below its origin)
python3 tools/integrate_supplied_assets.py    # re-derive the namespaced supplied assets (asserts identity)
python3 tools/make_supplemental_anims.py      # regenerate supplemental clips (FK-grounded)
python3 tools/make_client_entity.py           # client entity, render & animation controllers
python3 tools/synth_sounds.py                 # regenerate all .ogg (needs ffmpeg + libvorbis)
python3 tools/make_textures.py                # textures, block models, pack icons
python3 tools/integrate_particle_sheets.py     # user-supplied vanish/wisp sheets -> particle atlases (pixels unchanged)
python3 tools/synth_sounds.py --only voice,notice,strike   # regenerate selected sounds
python3 -I tools/prepare_supplied_sounds.py <wav dir> packs/TheObserver_RP/sounds/observer   # the user's recordings (1.1.2)
python3 tools/merge_weeping_mire.py           # merge the archived Weeping Mire into the packs (re-runnable)
python3 tools/merge_weeping_mire.py --check   # every merged Mire file matches the archive (byte for byte; the
                                              # biome as tuned by tune_biome, so it generates near the player)
python3 tools/merge_dwellers.py               # merge the three archived dwellers into the packs (1.6.0, re-runnable)
python3 tools/merge_dwellers.py --check       # every merged dweller file is what the tool writes (the patches and
                                              # renames listed in the tool; DESIGN.md §26)
python3 tools/rift_assets.py                  # the Rift's blocks: textures, models, definitions, names (1.6.0)
python3 tools/rift_world.py                   # the Rift's 21 pieces (.mcstructure) and its 14 loot tables (1.6.0; the
                                              # observatory, Garden of Eyes, barrow field, hamlets, watchtower, camp 1.7.0)
python3 tools/rift_world.py camp watchtower   # only the pieces named
python3 tools/rift_world.py --names           # every block name the pieces use (ask the server for their states:
                                              # scriptevent otest:states <names>, batches of ten; then tools/rift_states.json)
python3 tools/rift_portal.py                  # the rift: its textures, model, entity, animations, particles, fog (1.6.0)
python3 tools/hollows_world.py                # the Hollows' great chambers and their feature and rule (1.7.0; states:
                                              # tools/hollows_states.json, asked of the server like the Rift's)
python3 tools/eyebloom_aim.py                 # the eyebloom's 48 turned geometries and the states and permutations that
                                              # pick them (1.7.0; re-run after changing its model)
python3 tools/make_eyebloom.py                # the eyebloom's textures and its 1 x 3 x 1 structure
python3 tools/synth_dark.py [observer|brine|voice|shaft]
                                              # the dark music and voices (1.7.0: the Observer's four tracks, the
                                              # Brinesleeper's soundtrack and voice, the Shaftbreaker's music); then
                                              # python3 tools/merge_dwellers.py to point the dwellers' sound ids at them
python3 tools/synth_music.py [--old-tracks]   # its glitch and static (the old chiptune tracks only with --old-tracks)
python3 tools/deepen_shaftbreaker.py          # the Shaftbreaker's roar, screech, jumpscare, growl and distant scream,
                                              # pitched down from its own recordings (1.7.1); then merge_dwellers.py
python3 tools/rift_dome.py                    # the Rift's sky dome: entity, model, texture, render controller (1.8.0)
python3 tools/true_form.py                    # its true form: the overlay geometry and texture, red eyes, the property,
                                              # scale and boss bar, its sound ids and Sound Test names, blood rain (1.8.0)
python3 tools/synth_true_form.py              # its true form's voice and the Rift's two tracks (1.8.0); then true_form.py
python3 tools/eyebloom_item.py                # the Eyebloom you carry: item, icon, loot, where a stalk stands (1.8.0)
python3 tools/make_structures.py              # the Mire's nine ruins, their loot and lore, their world generation
python3 tools/preview_structure.py FILE.mcstructure OUT.png [--cut-y N] [--rot 0-3]
                                              # a quick isometric picture of a piece (cut away to see inside)
python3 tools/render_model.py GEO TEX out.png --anim FILE NAME TIME --view side --debug-colors
                                              # (1.8.0: cubes turned on their own pivots are drawn turned)
```

## 3. Runtime testing on Bedrock Dedicated Server

`tests/bds/run_bds.py` installs both packs plus the dev-only test kit into a BDS directory, creates a test world,
enables the *Beta APIs* experiment **only for that world** (the test kit uses `@minecraft/server-gametest` to spawn
simulated players; the shipped add-on needs no experiments), runs a scenario, and summarises `[OTEST] PASS/FAIL` lines
and any content-log/script errors.

```bash
python3 tests/bds/run_bds.py --bds /path/to/bedrock-server --testkit --fresh \
        --world suite --scenario tests/bds/scenarios/suite_full.txt --log suite.log
```

Scenarios: `load.txt` (packs load cleanly), `proto.txt` (capability probes), `speed.txt` (movement calibration),
`suite_smoke.txt`, `suite_full.txt` (all test groups), `suite_extra.txt` (a short subset), `suite_105.txt` (the
1.0.5 additions), `suite_106.txt` (the floating chase and climbing, with the chase/attack regressions), `suite_107.txt` (the
Weeping Mire: its context, the stage bonus, early grace, its watcher, the torn pages), `suite_108.txt` (every attack
floats; the Mire never where you start; with the chase/attack/climb and Mire regressions), `suite_110.txt` (the music, the heartbeat, charging at it, the profile, hiding behind trees, Mire fuel; with
regressions), `suite_111.txt` (sleep paralysis; the animals; with the house, sleep and presence regressions), `suite_112.txt`
(the user's recordings in play: its themes, the spotted sting, the whisper, the scream when it kills), `suite_120.txt`
(it rules them; Not Yours — and `suite_121.txt`: its watchers, closer while unwatched, its eyes, its rage; `suite_130.txt`:
its puppets and everything done with them, with the creature, animal and music regressions — with stand-in creatures `otest:dweller` / `otest:great_dweller` defined only in the test kit), `suite_109.txt` (it
vanishes in place; stalking from ledges and ceilings; the standoff; through gaps, glass and doors; with regressions), `mire_locate.txt` (the Mire
generates and its old watcher is gone; run without `--testkit`, with `--require-no-experiments`),
`tunnel_repeat.txt` (the Closed Path tests ten times over), `illusion_repeat.txt` (the shadow tests eight times over), `flare_seq.txt` (the flare tests twice back to back), `house_seq.txt` (every test that uses the arena house, in suite order — they share it), `noexp.txt` (no experiments; run **without** `--testkit` and with `--require-no-experiments`, which
fails the run if the world's `level.dat` has any experiment on), `restart_a.txt` +
`restart_b.txt` (interrupted encounter across a server restart), `tps.txt` (tick rate; run once more with `--no-addon`
for the baseline). 1.6.0 adds the `dwellers`, `rift` and `rift_levels` groups to `suite_full.txt` (and the rift's
portal entity and a full realm laid out to `noexp.txt`), and four dev probes in the test kit: `otest:riftprobe` (the
dimension), `otest:riftedge` (which way a quarter turn takes a piece's edge), `otest:riftcheck` (every cell of the
realm: ground, chests, barrels, lecterns, unknown blocks) and `otest:riftloot <tables>` (each loot table spawned three
times: items and enchantments); and `otest:states <names>` (each block's default states and current id). 1.7.0 adds
the `dweller_wits` group (their health, the Observer's, the Shaftbreaker on the surface and up close, the Brinesleeper
on alert — with the dev commands `dwellers sb_wits | sb_escaped <n> | sb_stop` and the dwellers' decisions reported as
`dweller` events through `link/shared.note`), rewrites `eyebloom` (its eye following you) and `sound_test` (every
creature's page), grows `rift` to the 49-piece realm (`rift_realm_every_place`), makes `otest:riftcheck` read the 7 × 7
realm a column at a time (and count eyeblooms), and adds three probes for the cave biomes: `otest:cavemap [half step
ys]` (the cave biomes' shares round 0,0), `otest:cavewide [half step]` (sparse, over kilometres) and `otest:hollows
[n]` (finds n Hollows, loads ±56 blocks round each, counts its walls, its organic features and its chambers' blocks).
1.7.1 adds `brine_close` (the Brinesleeper up close on land, in the water and in a test scene that only holds it still —
dev command `dwellers brine_scene test_hold|<scene>`) and `brine_entrance` (finds the Stillwater Caves under open land
within 1.5 km and asks for a way down: `dwellers brine_entrance`), and the sky checks in `rift`.
Results and the manual client procedure are in [TEST_REPORT.md](TEST_REPORT.md).

The harness patches the **installed test copy** of the BP to import
`@minecraft/server-gametest` so simulated players are visible to the add-on's script context; the shipped manifest is
untouched.

With tracing on, the add-on publishes structured events as script events
`observer_evt:start|end|discovery|body|ledger|strike|smudge|fx|lunge|creep|relentless|near|illusion|flare|learn|hush|page|sign|borrowed|returns|returned|grace|mire|weights|mire_spawn|standoff|stalk|squeeze|rage|hide|peek|charge|ambush|heartbeat|profile|paralysis|animals|whisper|dominion|eyes|puppet|herald|knock|bait|among|rival`
that the test kit asserts on. In normal play nothing is emitted.

Test-only dev commands (`/scriptevent observer:<name>`): `flare [dist] [player]` (light a flare ahead),
`learn <method> [times] [player]`, `unlearn [player]`, `page [key|any] [player]`, `tally <key> <n> [player]`,
`hush [seconds] [player]` (a false-alarm silence), `hushmode real|false|auto`, `returnnow [player]`,
`mirepage <0-7|all|clear> [player]` (read a Weeping Mire torn page without the form; a new one always brings it),
`weights [player]` (what the director would choose from here: context, effective stage, mood, weights),
`standoff off|short|auto` (off: a moment's stare and it is gone — the suite's default for tests of other things),
`stalk hang|ledge|tree|ground|auto` (where *The Figure at the Edge* stands), `charge attack|vanish|auto` (what it does
when charged), `profile <habit> <count>|clear [player]` (what it has seen a player do), `paralysis always|never|auto` (whether a
sleeping player wakes unable to move), `whisper always|never|auto` (whether it whispers when close and unseen), `notyours always|never|auto` (whether it
comes for a creature that hurt you), `possess always|never|auto` (its puppets' chances; "always" also shortens their waits),
`herald always|never|auto|<encounter> [player]`, `puppet take|release|lurk|follow|hunt|orphan|recover|status`, `night [player]`, `creature [<type id> kin|rival|ignore|default]` (what a kind of creature is to it), `animals` (which animals are reacting now; it no longer turns them itself), plus the earlier
`lunge`, `nearstrike`, `illusion`, `timewarp`, `sethaunt`, `set <key> <value>` and `set off a,b,c`.

## 4. Adding an encounter

Create `encounters/my_event.js` and import it in `main.js`:

```js
// @ts-check
import { register } from "../director/director.js";
import * as body from "../observer/body.js";
import { findSpot } from "../world/space.js";
import { observe, sighting, acknowledge } from "./common.js";

register({
  id: "my_event",          // also the /observer:trigger name
  tier: 2,                 // 1 subtle .. 4 peak (exposure points, tension, recovery)
  minStage: 2,
  needsBody: true,         // only one body encounter runs at a time
  cooldown: 600,           // seconds per player (scaled by frequency)
  minManip: 0,             // minimum manipulation setting, if it changes blocks
  benign: true,            // allowed in post-vigil "attendant" mode
  weight(c, s) {           // context -> weight (0 = not here)
    if (c.water || c.gliding) return 0;
    return c.night ? 10 : 6;
  },
  prepare(enc) {           // find everything you need; return false to defer
    enc.data.spot = findSpot(enc.p, { minDist: 20, maxDist: 30, concealment: "partial", needLOS: true, hideFrom: enc.witnesses() });
    return !!enc.data.spot;
  },
  async run(enc) {
    const spot = enc.data.spot;
    enc.spawnBody(spot.loc, { state: "watch", stoop: spot.stoop, side: spot.side });
    enc.sound("observer.tell", spot.loc, 0.8, 1, "caption.chime");   // personal, with caption key
    const r = await observe(enc, { maxTicks: 600, noticeTicks: 18, approachDist: 12 });
    if (r.noticed) {
      sighting(enc, r.by ?? enc.p);   // records The Figure / Second Witness
      await acknowledge(enc);
    } else enc.result("unnoticed");
    // withdrawal, fog cleanup and ledger restoration are handled by the director
  },
});
```

Encounter API highlights (`director/encounter.js`): `wait(ticks)` and `until(pred, maxTicks)` (both abort-checked:
target left/died/changed dimension/game mode, add-on disabled, body lost), `sound/worldSound/particle/footprints/leaveTrace`,
`fog/clearFog/shake/fade` (respect the camera setting), `canScare/usedScare`, `toggle/snuff/turn/veil/mimic/effigy/carve`
(ledger-tagged with the encounter), `released` (player answers to its changes), `inputs` (blocks placed by involved
players), `updateGaze`, `witnesses()`, `discover(id)`, `result(outcome, noticed)`, `restoreDelay`, `emit(kind, data)`.

Add caption and discovery strings to `packs/TheObserver_RP/texts/en_US.lang`; `npm run validate` fails on missing IDs.

## 5. Adding a manipulation

1. Add the block types to an allow-list in `core/constants.js` (the validator checks them against vanilla data).
2. Write the mechanic in `world/manipulate.js`; call `ledger.change(dim, loc, permutation, { enc, kind, restoreIn, flags })`
   — never `setPermutation` directly. Use `F.NODROP` for anything the Observer *places*.
3. Gate it with `manip() >= level` and document purpose / activation / scope / cleanup in DESIGN.md §7.

## 6. Tuning knobs

| What | Where |
|---|---|
| Presets and setting ranges | `core/settings.js` (`PRESETS`, `updateSettings`) |
| Encounter gaps, quiet periods, recovery, global gap | `director/director.js` (`finish`, `GLOBAL_GAP`) |
| Stage thresholds | `progression/discoveries.js` (`STAGE_EXPOSURE`, `STAGE_MIN_ENCOUNTERS`) |
| Strike damage per aggression | `core/settings.js` (`strikeDamage`) |
| Movement speeds | `entities/the_observer.json` (`melee_box_attack.speed_multiplier`; speed ≈ 3.88·m² b/s) |
| Ward radius, headroom rules | `world/space.js` |
| Ledger cap | `world/ledger.js` (`MAX_ENTRIES`) |
| Evidence trail lifetime | `main.js` (`tickTraces`) |
| Floating speed, climbing | `entities/the_observer.json` (pursue/approach speed), `observer/climb.js` (`RISE`, `NEAR`, `SPEED`) |
| Flare radius / burn time | `progression/flare.js` (`RADIUS`, `BURN_TICKS`) |
| Escape learning threshold and adaptations | `observer/learn.js` (`NEED`, `lightBonus`, `holdFactor`, `outrunBonus`) |
| Silence length, false-alarm chance, which encounters | `observer/hush.js` (`DANGEROUS`, `FALSE_ALARM`), `begin` |
| Page spacing and templates | `observer/pages.js` (`GAP`, `TEMPLATES`) |
| Returned items: age, distance, frequency | `observer/returns.js` (`MIN_AGE`, `MIN_AWAY`), `returnItem` |

## 7. Persistence formats

* World: `observer:world` (chunked JSON) — `{v, clock, settings, active, globalCooldownUntil, wards[[d,x,y,z]], traces[], nextEnc, stats}`.
* Ledger: `observer:ledger` — array of `{k, d, x, y, z, o:[type, states], n:[type, states], enc, kind, at, ra, f, l?}`.
* Player: `observer:player` on each player — see the `PlayerState` typedef in `core/state.js`.
* Entities: the body carries `observer:enc` (owning encounter) so strays can be recognised after reloads.

Strings are split into 30 000-character chunks (`key`, `key#1`, …). `v` is the schema version for future migrations.

## 8. Performance budget

* No per-tick world scans. Loops: 5 ticks (body upkeep: one ceiling probe; every 4th run a light check and the cover check), 10 ticks (ledger scan of the running
  encounters' few entries), 20 ticks (memory sampling, director, ≤ 12 restorations), 40 ticks (marks, traces),
  100 ticks (saves), 1200 ticks (decay, stray sweep, ward validation).
* Spot searches sample ≤ 40 candidates once per encounter start, with 2–5 raycasts each.
* Block searches use the native `dimension.getBlocks(volume, {includeTypes})` within ≤ 16 blocks.
* Hard caps: one body, ≤ 800 ledger entries, ≤ 16 traces, ≤ 8 chalk marks per player, ≤ 64 wards.
* Measured on BDS with the full suite running: see TEST_REPORT.md (tick-rate monitor).
* 1.5.1 dev commands: `sounds track <i>|sound <i>|stop` (the Sound Test without its page), `pace auto|off|<value>`
  (its pace follows its target; off: the old fixed speeds; a number: that movement value, for calibration),
  `eyes always|never|auto` (the eyeblooms watch players anywhere / not at all / in the Mire). Test kit:
  `/scriptevent otest:miremap [half] [step]` maps the Weeping Mire round 0,0 (ticking areas in 480-block windows, the
  biome every `step` blocks) and logs its share, pieces, biggest piece and a small map.
* Rays: `getBlockFromRay` steps about a block at a time and can slip past a block a line only clips. Where it matters
  (is it hidden behind this trunk? is its head in sight round it?) use `space.solidBlocked` / `nearBlocked` (an exact
  cell-by-cell walk over the last few blocks) as `peekCheck` does, and cast past the end, counting only hits before it.
* Finding a slow step (1.5.0): with tracing on (`/scriptevent observer:trace on`, or `debug on`), the main steps of the
  loops in `main.js` are wrapped in `timed(name, fn)`, which logs `slow <step>: N ms` when one takes 25 ms or more, every dev
  command logs `slow command <name>` likewise, and a pause of 120 ms or more between two ticks logs `hitch N ms (last step
  ...)`. With tracing off, `timed` is a plain `safe(fn)` and the pause check does nothing but read the clock.

## 9. Compatibility

* Target: Minecraft Bedrock 1.26.50+ (`min_engine_version` 1.26.50), tested on Bedrock Dedicated Server 1.26.52.3.
* Script modules: `@minecraft/server` 2.10.0, `@minecraft/server-ui` 2.2.0 (stable). No experiments required:
  `noexp.txt` loads the add-on on a fresh world with every experiment off and no test kit, and fails on any
  content-log error or any experiment found in `level.dat`.
* Namespaces: everything is under `observer:`; the entity is `observer:the_observer`.
