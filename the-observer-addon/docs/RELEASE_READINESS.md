# Release Readiness and Known Limitations

## Verdict

**Functionally complete and runtime-verified on the server side; only partly checked in a game client.**

The first load in a Windows client (by the user) showed three resource-pack errors in the content log — an empty
`animations` list in one controller state and two client-entity `sound_effects` written as objects instead of strings
— which could stop the creature from rendering. Both are fixed in this build, and a new check
(`tools/check_vanilla_shapes.py`) now compares every resource-pack file with Mojang's own vanilla files so this kind of
client-only error is caught before release. The creature's look, animations, sounds and menus still have to be
confirmed in a client.

Everything that runs on the server — the director, all 32 encounters (including *In the Mire*, *At the Foot of the Bed*, *Not Yours*, *Its Eyes*, the four of its puppets, *The Mirror* and *The Guide*), its hold on its puppets against another add-on's scripts (with a stand-in), the chase, its pack, the procession, *Mine first*, cold eyes and the charm, the merged Weeping
Mire biome and its torn pages, the Flare, escape learning, the silence before
attacks, its pages, signs, returned items, the restoration ledger, persistence across a restart, multiplayer targeting,
dimension travel, items, wards, settings — was exercised on a real Bedrock Dedicated
Server 1.26.52.3 with GameTest simulated players (see [TEST_REPORT.md](TEST_REPORT.md)). What a dedicated server cannot
show — how the model, animations, particles, fog, sounds and forms *look and sound* on a client — has been checked
statically (official schemas, cross-references, offline forward-kinematics renders of every animation) but **has not
been seen in a running client**. One in-game pass with the procedure in TEST_REPORT.md §6 is required before
distributing it.

Recommended release path: **community release (e.g. MCPEDL/CurseForge) after the client pass**. Marketplace submission
is a separate project (see §3). Nothing has been published, submitted, or approved.

## 1. Known limitations

### Platform constraints (Bedrock cannot do these; the design works around them)
| Limitation | Consequence / workaround |
|---|---|
| Entities cannot be hidden from individual players | The body is visible to everyone present; personal cues (steps, breath, chimes, fog, captions) are used for one-player moments |
| Mob collision boxes cannot change height per pose for pathfinding | Collision is 0.8 × 2.9: it walks through 3-high spaces (stooping automatically) but not 2-high doorways or tunnels. Encounters in 2-high spaces use unseen arrival instead of walking; *The Closed Path* defers there. It opens doors to look in rather than entering |
| The supplied eyes are plain texture pixels on two tiny cubes | A second, full-brightness render layer holds only those pixels (the vanilla Creaking technique), plus a glow attached to locators on the eye cubes at night / in darkness |
| Footprints are particles, not decals | They last 40 s and are re-shown whenever a player returns within 25 minutes |
| Script dynamic-property saves cannot be forced at disconnect | State saves every 5 s and on shutdown; at most the last few seconds of memory updates can be lost |

### Design boundaries
* **It can kill.** On Standard and High aggression, once it reaches a player it keeps attacking until they die or drive
  it off (Witness Lens, a blow, or a Flare). Every strike is telegraphed. Low aggression = one capped strike; "Never
  attacks" and Peaceful = no damage.
* **Climbing** needs an open face: every cell its body passes through must be empty, so it cannot climb under a roof
  or an overhang, into a sealed tower, or through leaves; then it waits below. It does not climb after a player who
  is flying (Creative), and it gives up the climb if the player moves more than ~9 blocks away.
* **Floating is visual.** Its collision box stays on the ground (that is how it keeps pathfinding), so it cannot float
  over gaps or water, and hitting it works at the height of its body as before.
* **The silence uses the music channel.** `Player.playMusic` replaces that player's music with a near-silent track and
  `stopMusic` hands music back to the game, which resumes its own soundtrack on its usual schedule (so the music may
  not come back immediately). Other players are unaffected. Ambient sounds are not changed.
* **It learns one way out at a time.** An adaptation never removes an escape entirely: the first lens/blow/flare in an
  encounter only makes it flinch, the second works; light and stares still work, they just take more.
* **Returned items** are only tracked while they exist: an item that despawns (5 minutes), is picked up, or sits in an
  unloaded chunk is simply forgotten. Thrown items are recognised by where they appear (at chest height right at the
  player), so an item dropped by some other means very close to a player's chest could occasionally be counted.
* **Signs** are oak standing signs placed only in empty cells by the bed or a door of the home; on a waterlogged or
  unusual floor no spot may qualify and the encounter simply does not happen.
* Taiga shadows are tied to the biome reported by `Dimension.getBiome` at the player's position (any biome id containing
  "taiga").
* Stalking is logical: no body exists between encounters (performance and subtlety). Placement is recomputed from the
  player's position each time, so travel speed does not matter.
* Gliding players are excluded from most encounters (nothing can keep pace); encounters resume after landing.
* In the End it needs solid ground (islands); over the void it defers. In the Nether it never stands on lava.
* Weather during the vigil is world-wide (announced in chat, can be disabled in settings).
* Changes waiting to be restored in areas nobody revisits stay pending (unloaded chunks cannot be edited). At most 800
  open changes exist world-wide; when that many are waiting, the Observer makes no new block changes until some are
  restored.
* A piston can push a *mimic* stone out of its recorded cell. The ledger then treats the cell as player-changed and the
  pushed block stays where it is (one ordinary natural block).
* **The Rift (1.6.0)** is laid out afresh whenever a rift opens with nobody inside: anything built or left in there is
  lost then (by design: it is not the player's world). Laying it out costs the server about 3.5 s of work spread over
  ~2.5 s of ticks (25 pieces of ~100 ms each); a player may notice a brief stutter as a rift tears open. One rift is
  open at a time; one Observer hunts in the Rift, one player at a time (it takes turns), and while it is hunting in
  there, nothing that needs its body happens to anyone outside. Dying in the Rift wakes you at your own spawn; what you
  carried stays in the Rift until the next rift lays it out again. A rift needs open ground (three wide, seven high) near
  the player; with none, it tries again 30 s later. In the Rift it ignores the aggression setting's strength (the Rift
  setting decides) except *Never attacks*, which still never hurts you.
* **Its dwellers (1.6.0)** keep their own behaviour, settings and music; the merge changes only what is listed in
  ASSET_RECORDS.md. Their own wheels and slash commands still work (commands now under `observer:`).
* English text only (`en_US.lang`).
* Requires Bedrock 1.26.50+ (`@minecraft/server` 2.10.0).

### Unverified in a client (implemented and statically validated)
* Model rendering with the supplied texture; animation playback and blending per state; stoop overlay; head tracking
  (`query.target_x/y_rotation`); peek lean direction (`observer:side` sign); `hidden` part visibility.
* Particle appearance (the wisp aura and vanish burst built from the user-supplied sheets, the eye glow, footprint
  orientation via `variable.yaw`, motes, chalk marks); the full-brightness eye layer; fog look; block models (effigy,
  ward lantern) and their rotations; item icons.
* Audio: all 26 sound events resolve to files (validated; the five new creature sounds were also checked for level and
  shape by spectrogram) but mix levels, attenuation and the feel of each sound have
  not been auditioned in game. Vanilla sound IDs used for borrowed sounds were taken from a published Bedrock sound
  list and are not verifiable on a server.
* Forms (Field Notes — including "Pages I didn't write" and what it has learned — settings), action-bar captions, title
  cards, camera fades and shakes (the fade API and the `camerashake` command were accepted by the server).
* 1.6.0: **the rift in a client** — its oval, its eight-frame swirl and stars, the halo, the crimson eye opening,
  the sparks and motes, how it grows from a crack and shuts (it was drawn and previewed offline as composites of its
  textures; the server only shows that it opens, stands, turns to face you and shuts, and that its light is there);
  **the Rift's look** — the mist (fog `observer:rift`: whether the sky goes the fog's colour by day), the rain stopping at
  roofs, the lightning flash, the embers; the twelve pieces seen from inside (previewed offline as isometric renders and
  checked on the server for ground, chests, lecterns and unknown blocks); the hanged bodies, corpses, skeletons and
  gravestones (new block models); the dwellers' Config Wheel page and the Rift page as forms; their music sharing one
  channel at the player's music volume; the Goatwalker's fourth-wall scares alongside the Observer's own.
* 1.8.0: **the Rift's grey sky** — a dome round each player drawn past the mist, so in the mist's own grey; whether a
  client draws an entity 96 blocks out fully fogged (and does not cull it at a short render distance, e.g. on a
  Switch) must be seen once in a game (the server shows the dome there, following, and only one per player); **its true
  form** — the overlay (grin, bleeding eyes, horns, spines, claws: previewed offline with the supplied model), the red
  eyes, the scale and the boss bar with its name, the sky darkening; its blink-steps and the shadow left behind, the
  jump at you with the red flash and shake; its voice and the Rift's two tracks at the player's volume; the figures in
  the mist, the blood rain, the flicker; the six-floor castle, the four new Mire ruins and the planted Eyebloom as they
  look in a client.
* 1.7.0: **the eyeblooms' turning heads** — their 48 geometries and the states that pick them are tested on the server
  (16 headings and 3 tilts follow a test player round and up), but which way a turn in a geometry file goes on screen
  follows Blockbench's convention and must be seen once in a client (if the eyes look the mirror way round, the fix is
  one sign in `tools/eyebloom_aim.py`); **the Rift's grey sky** (1.7.1: shut in by a dark grey box beyond the mist —
  1.7.0's mist alone left the sky blue in the user's game); the Rift's seven new places, its floating rocks and its
  redrawn textures in a client; the Hollows' walls, organic features and great chambers as they look underground; the
  new Shaftbreaker and Brinesleeper music and the Brinesleeper's voice at the player's volume; the Sound Test's pages
  as forms.
* 1.5.1: the Mire Eyebloom in a client (its model and flipbook eye, the rotations, the shut lid, the drops and spores);
  the Sound Test's tracks at the player's music volume; a peek round the corner of a real house in a real village; the
  bigger Mire on the user's own world (only newly generated land changes).
* 1.5.0: how its talking reads in a real chat and on screen (the scrambled letters, the titles); answering its
  questions with a real player (the simulated players in the tests cannot answer a form, so only "no answer" is tested);
  the fourth-wall scares; the glitch aura and stutters on real creatures; the new music (rendered and checked as
  spectrograms and levels, not listened to here) and its balance against the game; the five ruins as they generate (they
  load whole and are located in a fresh world, but how they sit on uneven ground is untested).
* 1.4.0, its hold and the chase: a real creature from another add-on marked "Its puppet" in survival — that its own
  scripts no longer get it away (the stand-in in the tests teleports it, hides it, clears its effects, deletes it, kills
  it, and hurts players in its name; all of that is undone), how the pull back reads when it happens (a crack and a puff
  of shreds), and whether that add-on misbehaves when its creature is brought back after it deleted it (it is a fresh
  creature of the same kind, which its scripts see as new). The chase's look: creatures driven with their own movement
  switched off still animate their legs from their motion, but how each creature reads at sprint speed, climbing a wall
  and twitching forward has not been seen. Villagers asleep in beds when the procession starts. The charm's hum and the
  two new icons.
* 1.3.0, its puppets: every tell (its eyes, wisps and shreds on creatures of every shape; the twitch walking; its voice
  out of them; the lens flare), the knock and the villager's cries, and above all a real creature from another add-on
  marked "Its puppet" — the tests use stand-ins that live in the test kit. Another add-on's own scripts keep running on its
  creature: if they move it themselves (back underground, or away in daylight) the puppet may stutter between the two,
  and if they despawn it, the puppet simply ends.
* 1.2.1, they are its: the eyes it puts in them (`observer:servant_eyes`, two glints at an estimated eye height for
  any creature shape — a spider's or another add-on's creature's may sit off), how the watchers read standing around
  you, and the rage with them let go.
* 1.2.0, it rules them: how the turning, standing still, backing away and vanishing read on real creatures, the
  Config Wheel's *Other creatures* form, and — above all — real creatures from other add-ons: the tests use stand-ins
  that live in the test kit (a hostile creature of another namespace, and one with 400 health); a creature whose own
  add-on drives it hard (teleports, its own effects, scripted bosses below 300 health) may not hold still as well.
* 1.1.2, the user's recordings: how its two themes sound as music (they play on the music channel, so a player with
  music volume at zero hears neither them nor the game's music), the crossfades in and out, whether the lurking loop's
  seam is audible, the whisper's direction and distance, and the new mix as a whole. Levels were measured (LUFS), not
  auditioned.
* 1.1.1, sleep paralysis: the view from the pillow (a `minecraft:free` camera; framing, whether anything of the
  player's own body shows, the eased "trying to turn" movement), the hidden HUD, the two fades, and that a real
  client's movement and camera are locked (simulated players ignore input permissions, so the tests read the
  permission state instead). Also how a player who quits in the middle comes back (they are handed everything back on
  joining; not exercised with a real client).
* 1.1.1, the animals: how the turning, standing still and edging away read on real animals (the server measured
  0 movement while they stand and 1.5–2.2 b/s while they walk), and the vanilla growl, hiss, whine and call sounds.
* 1.1.0: the heartbeat's sound and mix, the tremor's feel, the game's music fading back in (`music.game*` event
  names; the server accepted every `playMusic` call), the rebuilt peek round a trunk (offline previews only), the Mire
  wood items drawn as their blocks (`block_placer` instead of an icon) and Bone Root's recipe in the crafting UI.
* 1.0.9: the hang and crawl clips (offline previews only; the crawling body is four blocks long and may clip
  corners), the standoff's sounds (neck cracks, clicks) and the rage's screeches, and how breaking glass and opening
  doors read to a player.
* 1.0.8: how the strike and recoil read in mid-air (the supplied attack clip with `float_hang` layered under it;
  offline preview only), and what a new world feels like with the Mire beside the spawn.
* 1.0.7, the Weeping Mire: how the biome looks with The Observer's resource pack (fog, lighting, colour grading,
  water and the `pbr` capability it needs, its block textures and texture sets), the wind and falling-leaf particles,
  the torn-page form and the *it knows your name* title. The server generates the biome and loads every Mire block
  with no experiments, and the merged files are byte-identical to the user's archive, but no client has rendered the
  merged packs yet. The crackly drift (1.0.6 rework): how the one-frame twitches read in game and the crack sounds' mix.
* 1.0.6: how the two floating clips and the climb look in motion (offline previews only), that the footsteps really
  stop while it floats (`minecraft:movement_sound_distance_offset` is raised to 1000 for that), the drift sound, and
  how the climb reads against a wall (it is placed at the centre of the column beside the face, so its hands may sit a
  little short of or into the wall).
* 1.0.5 visuals and audio: the thrown flare's sprite and glare particle, the hiss and burst, the silence track (the
  server accepted every `playMusic`/`stopMusic` call), the scrawl sound, the rendered sign text, and how a creature's
  head pose reads while it follows the player.

### Verified only partially
* Lunge chance and cooldown values, and the too-close strike chance, are random by design; tests force them on to check
  the behaviour, but the rates themselves are not asserted.
* Walking away is script-driven (small validated teleport steps with the walk animation state). The server shows it
  covering ~10 blocks in 6 s; whether it reads as natural walking in a client — rather than gliding — is unverified.
* Disconnect/rejoin: state saving is exercised by every test (player dynamic properties), but a real player leaving and
  rejoining was not simulated (simulated players cannot reconnect with the same identity).
* Pacing rules (quiet periods, recovery, global gap, anti-repetition) run in every test and the natural-director test
  started encounters on its own, but each timing rule was not asserted individually.
* Escape learning: counting, adapting, one-at-a-time, the written page, the flare flinch and the light snuffing are
  asserted; the water (shore wait), gaze (from behind), outrun, veil (double seal), lens and hit adaptations use the same
  code paths but are not driven individually by the suite.
* *Breathing Room* is verified via the water escape. The other two escape paths — outrunning it by sprinting (48+ blocks
  and out of sight) and outlasting its 35-second limit — are implemented but not driven by the suite (the arena is too
  small for a 48-block lead).

## 2. Risk register
| Risk | Likelihood | Mitigation in build |
|---|---|---|
| A sound feels too loud/quiet | medium | measured and balanced by integrated loudness (1.1.2); all levels in `sound_definitions.json`; the user's recordings re-prepared with `tools/prepare_supplied_sounds.py` (target LUFS per sound), the rest with `tools/synth_sounds.py` |
| Peek leans into cover instead of out | low–medium | single sign in `make_supplemental_anims.py` |
| Walking away looks like gliding in a client | low–medium | step length/rate are two constants in `body.withdraw`; the walk clip plays from the state property |
| Observer clips into foliage on hills | low | spot search rejects leaves as ground, needs ≥ 3 blocks headroom |
| A world also has the stand-alone Weeping Mire packs active | medium | both define the same `wmire:` biome, blocks and pages: the Player Guide says to deactivate the stand-alone packs; identifiers are kept so placed Mire blocks survive |
| The Mire is now common (1.0.8: 40 % of plains, forests, swamps, rivers, meadows, savannas and jungles) | medium | the user asked for it near the player; one function (`tune_biome` in `tools/merge_weeping_mire.py`) sets amount, patch size and targets; taigas are left alone |
| It breaks into houses (glass, leaves) and opens doors | medium | only while it is coming for someone and stuck; ledger changes, put back afterwards with nothing dropped; never inside a Ward Lantern's radius; manipulation "subtle" allows doors only, "off" neither |
| The rage is too hard to survive | medium | only when provoked (a long stare, a shot, a blow) and from stage 2; ~8 b/s; light, water, the lens, a flare and a blow still work; aggression settings and Peaceful apply |
| The heartbeat or tremor is too much | low–medium | tremor at most 0.05 (half on reduced camera effects, none on "none"), only when it is close and meaning harm; the heartbeat has its own off switch |
| It feels unfair once it has learned a player | medium | every adaptation is bounded (weights ×0.5–2.2, distances ±10 blocks, chances +0.35 at most), fades with time, and "It learns how you escape" off turns all of it off |
| A player is left unable to move after a sleep paralysis | low | the previous input permissions are written to the player before anything is locked; a `finally` hands everything back however it ends (abort, Undo, death, switched off), and joining or a script reload hands back anything left over |
| Sleep paralysis comes too often or feels like a cheap scare | low–medium | stage 3+, about one sleep in three, never within 90 minutes of play; quiet and recovery periods apply; no damage, no sting, the night is not skipped; its own encounter toggle; never with camera effects off |
| Animals being moved annoys players with farms | low | at most 8 at a time and 12 per appearance, a few blocks only, never off a ledge or into water; sitting, leashed and ridden animals are not moved; "Animals sense it" off switch |
| It removes another add-on's creature that that add-on needs (a quest creature, a boss under 300 health) | low–medium | only hostile creatures, never tamed or name-tagged ones, never bosses or anything with 300+ health; per-kind "Leave it alone" on the Config Wheel; one setting switches it all off |
| Its rage with the creatures it holds let go is too much | low–medium | only from stage 4, only on Standard or High aggression, at most four, only ones it was already holding within 24 blocks; Peaceful has no hostile creatures |
| Possessing another add-on's creature upsets that add-on | low–medium | only kinds a player marks "Its puppet"; only position, facing, speed and effects are changed, and every effect it added is removed and the creature put back where it was taken; nothing of the other add-on is read or triggered; one setting switches it all off |
| A villager or a farm animal is lost | low | villagers used as bait are put back where they were, unharmed; animals are never removed — the possession is torn out of them, they are unhurt |
| A new player is moved on arrival | low | only on their first spawn, only at the world spawn, only if it is inside the Mire; they land facing it, a few blocks outside its edge |
| The Mire's look depends on `pbr` | low–medium | the RP declares the `pbr` capability the Mire's texture sets and lighting use; to be confirmed in a client (§1) |
| Players dislike base intrusion | — | Ward Lantern, manipulation levels, `/observer:restore`, Atmosphere preset |
| The Rift is too hard (1.6.0) | medium | the Rift setting is the difficulty: *rarely* is slower than a sprint and hits for 2 hearts; the way out is never closed while anyone is inside; the lens, a flare and a blow still drive it off; *Never attacks* never hurts; and nobody has to go in |
| A rift opens somewhere awkward (1.6.0) | low | only on open ground 8-15 blocks from a player, room three wide and seven high; it places nothing but invisible light, taken away when it shuts; the Config Wheel can shut it or set *Never* |
| The god-tier loot unbalances a survival world (1.6.0) | medium | the user asked for it; it is behind the Rift's hunt, and the Rift setting decides how often it can be had (and how deadly it is to get) |
| The Rift's stutter as it is laid out (1.6.0) | low–medium | spread over ticks (one piece every other tick); only when a rift opens with nobody inside |
| A dweller misbehaves after the merge (1.6.0) | low–medium | each can be switched off on its own; `tools/merge_dwellers.py --check`; the noexp run loads all of them with no errors; the dwellers group in the suite |
| The Shaftbreaker or the Brinesleeper is now too aggressive (1.7.0) | medium | the user asked for it; each dweller's own "how dangerous" (and its own *harmless* preset) still applies — harmless, the Shaftbreaker only vanishes up close; each can be switched off; the Shaftbreaker comes up out of the caves only after three escapes, for twelve minutes |
| The Observer can be killed off too easily, or not at all (1.7.0) | low–medium | 600 health, players' blows and shots only; torn down at 60 it simply leaves (its encounter ends) and comes back whole later — nothing is lost and its story goes on |
| The bigger Rift is heavy to lay out on a weak device (1.7.0) | low–medium | 49 pieces in about 9-10 s on a dedicated server, three ticks apart (the server held 16.5+ ticks a second), only when a rift opens with nobody inside; within the game's ten ticking areas, in waves if a player holds some of their own |
| The Hollows' chambers wreck something underground (1.7.0) | low | each carves only where its whole volume is rock, ore, water, the caves' growths or the Hollows' own blocks — never lava, a mineshaft, a dungeon, a spawner, a chest, an ancient city or a trial chamber; only in the Hollows |
| Pack removed without restoring | low | documented; Veil/Effigy would remain as unknown blocks |

## 3. Marketplace readiness (evidence-based, not a certification)
| Area | Status | Evidence / gap |
|---|---|---|
| Original content | ✅ for everything generated here (the Rift entirely); ✅ the creature model, texture, animations, the two particle sheets, the Weeping Mire biome and the three dwellers (the Goatwalker, the Shaftbreaker, the Brinesleeper) were made by the user, who owns them. Third-party add-ons offered for reuse were not used | [ASSET_RECORDS.md](ASSET_RECORDS.md) |
| Stable APIs, no experiments | ✅ | manifests; `noexp.txt`: fresh world, every experiment off (checked in `level.dat` before and after), no test kit — scripts ran, all entities/items/recipes loaded, zero content-log errors |
| Namespacing / no vanilla overrides | ✅ | all identifiers `observer:` (the merged Weeping Mire keeps its own `wmire:`); no vanilla files replaced |
| Performance | ✅ server: 20.00 TPS with and without the add-on (see TEST_REPORT §4); ❔ client frame time on low-end devices untested |
| World safety / uninstall | ✅ ledger + restore command; documented removal steps |
| Accessibility options | ✅ captions, camera-effect and sudden-scare controls, Peaceful respected |
| Localization | ⚠ English only |
| Store assets | ❌ no key art, screenshots, panorama or trailer (must be captured in a client) |
| Device QA | ❌ no testing on phones/consoles |
| Content guidelines review | ❔ horror theme with mild, telegraphed violence and optional jump scares; needs Microsoft partner review |
| Name | ⚠ "The Observer" may be confused with the vanilla *Observer* block; consider a subtitle for store listing |
| Partner status | ❌ Marketplace publishing requires an approved Marketplace partner; nothing was submitted |

## 4. Marketing copy (accurate to what is implemented)

**The Observer** — *It follows you wherever you go. You rarely see it. You notice that something is wrong.*

A tall, silent figure studies one player at a time. It walks in step with you and takes one step too many. It borrows
the sounds of your own work and plays them from where you are not. It gets home before you do and arranges things for
you to find. It closes the tunnel behind you. It can be understood — and if you pay attention long enough, you can
finally meet its gaze.

* 32 encounter types, three signature encounters, five escalating stages
* A home of its own: the Weeping Mire, a swamp of weeping trees where it watches from between the trunks, and eight
  torn pages that bring it closer
* It learns how you escape, goes quiet before it attacks, and writes pages in your notes from what you did
* Some nights you wake unable to move, and it is standing at the foot of your bed; the animals always know where it is
* The other creatures of the dark answer to it — and what hurts you, it may take apart
* It takes creatures for its own: you will know them by their eyes
* It talks to you — by name — asks you questions and acts on your answers; what it holds glitches; ruins in its swamp
  hold its things
* Eyes grow in its swamp, three blocks tall, and turn to look at you the moment you look away
* Real, reversible world changes — your builds are protected and your own changes always win
* 44 discoveries, a Witness Lens, Tally Chalk, Ward Lanterns, Flares, and an ending you can reach
* Works across the Overworld, caves, water, the Nether and the End; multiplayer-aware; no experiments needed
* Atmosphere, Standard and Relentless presets; captions and full control over scares and camera effects
