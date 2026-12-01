# Feature Verification Matrix

Status key:
* **✅ Runtime** — exercised on Bedrock Dedicated Server 1.26.52.3 and asserted by an automated check (`[OTEST]` name given).
* **✅ Static** — verified by the official JSON schemas, cross-reference validator, type-checker, or offline FK renders.
* **🟡 Server-side ✅ / client ❔** — server logic verified at runtime; how it looks/sounds in a client is unverified.
* **⚪ Implemented, not asserted** — code reviewed and exercised indirectly, no dedicated assertion.

Test sources: `tests/bds/testkit_BP/scripts/suite.js` (integration suite), `proto.js` (capability probes),
`speed.js` (movement calibration), restart scenarios, `tools/validate.mjs`, `tools/integrate_supplied_assets.py`.

## Supplied model and animation integration
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Supplied geometry integrated unchanged | `RP/models/entity/the_observer.geo.json`, `tools/integrate_supplied_assets.py` | build | identical bones/cubes/UVs, namespaced id | integration script assertions; validator (geometry/bone cross-refs) | ✅ Static; client render ❔ |
| Supplied texture | `RP/textures/entity/observer/the_observer.png` | build | byte-identical | SHA-256 check | ✅ Static |
| 5 supplied clips mapped to states | `RP/animations/the_observer.animation.json`, `animation_controllers/…`, `entity/…` | `observer:state` | idle/staring/pose/running/attack play per state | validator (all bones exist, controller states/short names resolve) | 🟡 Static ✅ / client ❔ |
| 5 supplemental clips | `tools/make_supplemental_anims.py`, `the_observer_supplemental.animation.json` | states walk/peek/recoil, stoop, head tracking | grounded walk, 2.81-block stoop | FK renders `docs/media/animation_states.png`, `stalk_walk.gif`; FK height report | 🟡 Static ✅ / client ❔ |
| Rotation convention | `tools/render_model.py` | — | renders match supplied previews | visual comparison with `dweller_preview.png`, `dweller_turnaround.png` | ✅ Static |
| Entity loads cleanly | `BP/entities/the_observer.json` | world load | no content-log errors | `load.txt` scenario (0 errors) | ✅ Runtime |
| State/stoop/side properties sync | `observer/body.js` | script | property values next tick | `set_get_property` | ✅ Runtime |
| Auto-stoop under low ceilings | `body.maintain` | headroom < 5 | `observer:stoop` true in 3-high tunnel | `closed_path_*_stooped_in_tunnel` | ✅ Runtime (visual ❔) |
| Modes & calibrated speeds | entity component groups | `setMode` | creep ≈1.5, pursue ≈4.6–4.8 | `approach_mode_moves_closer`, `pursue_mode_speed`, speed calibration, `pursuit_runs` (4.6 b/s), `pursuit_watched_slow` (1.45–1.49 b/s) | ✅ Runtime |
| Walking away | `body.withdraw` (scripted, validated steps) | end of an encounter | walks away from watchers, removed once unseen | `withdraw_walks_away` (10.6 blocks while watched), `withdraw_removed`. The vanilla `avoid_mob_type` retreat goal **failed** its probe (`retreat_mode_moves_away`) and is no longer used | ✅ Runtime (walk visual ❔) |
| Still mode floats (no gravity) | `observer:still` | spawn | stays at placed height | `still_mode_no_gravity`, `water_stands_on_surface` | ✅ Runtime |
| Damage immunity; hit reaction | entity `damage_sensor`, `items.js` | player hits it | health unchanged; recoil/withdraw | `hit_event_immune` | ✅ Runtime |
| Telegraphed strike synced to clip | `body.strike` | contact | damage at 0.6 s, capped, never lethal from > 50 % health | `pursuit_struck`, `pursuit_damage_nonlethal`, `closed_path_struck_*` (damage measured from hurt events) | ✅ Runtime |
| Glowing eyes | `render_controllers` eyes layer (ignore_lighting), `observer:dark`, `eye_glow` at locators `eye_1`/`eye_2` | always (layer); night or light ≤ 7 (glow) | eyes full-bright; glow at night | `eyes_glow_at_night`, `eyes_dim_at_noon` (property); vanilla-shape check | 🟡 Server ✅ / visual ❔ |
| Wisp aura (user-supplied sprites) | `particles/wisp.json`, aura controller | while shown | glowing wisps head to toe | vanilla-shape check; atlas built pixel-for-pixel | ✅ Static; visual ❔ |
| Vanish burst (user-supplied sprites) | `particles/vanish.json`, `body.despawn` | every removal | crimson shreds + rip sound | `vanish_effect_on_removal`, `lunge_tore_apart`, `showcase_ends_in_vanish` | 🟡 Server ✅ / visual ❔ |
| Its own sounds | `sounds.json` ambient, `observer.voice/presence/notice/shriek/vanish` | near it / arrival / seen / lunge / removal | heard in game | validator (files resolve), spectrogram and level check of each new file | 🟡 Static ✅ / audio ❔ |
| Peeks from cover — only from cover | `body.maintain` auto-peek, `body.spawn` (a peek without cover becomes a stance), `space.coverSide`, `preferCover` spot scoring | cover on one side | leans out; never peeks with nothing beside it | `auto_peek_leans_out`, `auto_peek_stands_without_cover`, `test_peek_needs_cover`, `showcase_no_peek_without_cover` | ✅ Runtime (lean visual ❔) |
| Relentless attack | `common.relentless`, `body.strike` (cap only on Low) | it reaches the player (chase, Closed Path, Closer Each Time, The Strike, High-aggression lunge) | telegraphed strikes until death; Witness Lens / a blow drives it off; Low = one capped strike | `relentless_keeps_striking` (3 hits, 18 damage), `relentless_full_strength`, `relentless_lens_drives_it_off`; Low single strike: `*_struck_*`, `*_nonlethal` | ✅ Runtime |
| Faster chase | entity `pursue` 1.30, `approach` 0.85 | chase | ~6.4 b/s running, ~2.8 b/s while watched | `pursuit_runs` (6.35 b/s), `pursuit_watched_slow` (2.80 b/s) | ✅ Runtime |
| Too close | `director.nearCheck` / `reactNear` | a player within 4–8 blocks (varies) | tears apart after a short random moment; sometimes strikes once (stage 2+, ~30 %, ≤ every 75 s) | `near_vanish_quickly` (14 ticks), `near_vanish_effect`, `near_strike_struck`, `near_strike_then_gone` | ✅ Runtime |
| Taiga shadows | `observer/illusions.js`, `observer:shadow` | in taiga biomes | far-off staring shadow; gone the instant it is looked at, with `ambient.cave` | `illusion_shadow_placed`, `illusion_far_off`, `illusion_vanishes_when_seen` (4 ticks), `illusion_no_burst`, `illusion_in_taiga`, `illusion_none_outside_taiga` (frozen ocean) | 🟡 Server ✅ / visual and sound ❔ |
| Sounds on animation states | controller `sound_effects` | attack/recoil | wind-up / cloth | validator (effects resolve, string form) | 🟡 Static ✅ / audio ❔ |
| Client loads the entity files | `RP/entity`, `animation_controllers` | world load in a client | no content-log errors | `tools/check_vanilla_shapes.py` against Mojang's vanilla RP (0 mismatches). The first client load reported 3 errors (object `sound_effects`, empty `animations` list); both fixed | ✅ Static; client re-check ❔ |

## Presence and stalking
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Valid placement only | `world/space.js` | every placement | solid ground, headroom, not in rock | `distant_watch_valid_ground`, `elevated_valid_ground` | ✅ Runtime |
| Deferral instead of forcing | `director.run` / `prepare` | no valid spot | outcome `deferred`, nothing spawned | observed in natural run (`borrowed_sound` deferred) | ✅ Runtime |
| Edge-of-attention, partly concealed | `distant_watch` | encounter | 12–48 blocks, peripheral | `distant_watch_distance`, `distant_watch_state` | ✅ Runtime |
| Withdraws out of sight | `body.withdraw` | after noticed / timeout | body removed | `distant_watch_withdrew`, `unnoticed_body_removed`, `withdraw_removed` | ✅ Runtime |
| Standing on water; sinks | `distant_watch` (water), `common.sink`, `space.standAt` (explicit surface scan) | player in water | body on water surface; sinks when seen | `water_stands_on_surface`, `water_sank` | ✅ Runtime |
| Below an elevated player | `distant_watch` (below) | player >12 blocks up | body on ground ≥12 below | `elevated_below` | ✅ Runtime |
| Caves / tunnels | `findSpot` yMode near | underground | spawns at tunnel level | `closed_path_*_arrived_ahead` | ✅ Runtime |
| Nether | all | player in Nether | valid Nether placement | `dimension_nether_body` | ✅ Runtime |
| Arrives unseen | `common.arriveUnseen` | echo/closed path | appears only when spot unwatched | `echo_ahead_arrived`, `closed_path_*_arrived_ahead` | ✅ Runtime |
| Dimension change aborts & follows | `main.js`, `portal_follow` | dimension change | abort, body removed, follow-up later | `dimension_abort`, `dimension_body_removed`, `dimension_follow`, `dimension_elsewhere_too` | ✅ Runtime |
| Restart mid-encounter | `recoverInterrupted`, `body.registerEvents` | server restart | stray body removed; changes restored | `interrupt_*`, `recovery_no_stray_bodies`, `recovery_veil_restored` | ✅ Runtime |
| Disconnect / rejoin state | `core/state.js`, `main.js` | player leaves | state saved at the moment of leaving (and every 5 s); fog/tag cleared on rejoin | saves exercised every run; reconnect not simulated | ⚪ |

## Director and progression
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Grace period → stage 1, onboarding line | `director.ready` | play time | stage 1 after grace | trace "grace period over" in natural/TPS runs | ✅ Runtime |
| Natural scheduling & context selection | `director.tick` | timer | encounters start unforced | `natural_director_started_encounters`; TPS run started 2 | ✅ Runtime |
| Cooldowns, quiet periods, recovery, anti-repetition, tension, deferral back-off | `director.finish`, `eligibleWeight` | after encounters | spacing per DESIGN §9 | exercised in every run, rules not individually asserted | ⚪ |
| Multiplayer fairness / one body | `director.tick`, `start` | several players | longest-waiting eligible player first; ineligible players never block others; single body | `mp_fairness_survival_served` (two creative players who waited longer do not block a survival player); `second_witness` with 2 players | ✅ Runtime (ordering among several eligible players ⚪) |
| Stage gating | `eligibleWeight` | stage | tiers unlock by stage | forced triggers bypass; natural run at stage 3 | ⚪ |
| Exposure → stage advancement | `discoveries.expose` | encounter end | stage rises with exposure | `/observer:status` output | ⚪ |
| Death recovery | `director.onDeath` | player death | abort + 5 min recovery | — | ⚪ |
| Discoveries recorded | `discoveries.discover` | noticing/answering | page + Vestige | 20 of 22 asserted (not asserted: someone_was_home, the_window): the_figure, out_of_step, quiet_feet, put_back, small_likeness, something_facing, the_door, lights_out, light_it_doesnt_make, held_gaze, behind_left, borrowed_work, echo_ahead, wrong_way, breathing_room, second_witness, while_you_slept, elsewhere_too, close, through_the_lens | ✅ Runtime |
| First discovery gives Field Notes + Vestige | `discoveries.discover` | first page | items in inventory | `first_discovery_gives_notes_and_vestige` | ✅ Runtime |

## Encounters (19 + the lunge reaction)
| Encounter | File | Branches asserted | Status |
|---|---|---|---|
| The Figure at the Edge | `distant_watch.js` | noticed, unnoticed (+trace), water, elevated, Nether | ✅ Runtime |
| ★ Out of Step | `extra_step.js` | turn → glimpse; sneak → falters | ✅ Runtime (ignore/close-in branch ⚪) |
| ★ Someone Was Home | `home_visit.js` | staging (door, lights, turn, effigy), effigy → Vestige, put back → restores rest | ✅ Runtime |
| ★ The Closed Path | `closed_path.js` | escape through veil, held gaze, light, strike, aggression-0 contact | ✅ Runtime |
| Borrowed Work | `borrowed_sound.js` | source unoccupied, investigated | ✅ Runtime |
| Something Facing You | `turned_object.js` | turned, unnoticed + restored, noticed | ✅ Runtime |
| The Door | `door_ajar.js` | toggled, closed by player, player change kept | ✅ Runtime |
| Lights Out | `snuffed_lights.js` | snuffed, no drops, relit, restored | ✅ Runtime |
| Always the Same Place | `mirror_bearing.js` | behind-left/right placement, three catches | ✅ Runtime |
| Echo Ahead | `echo_ahead.js` | cue, unseen arrival ahead, noticed | ✅ Runtime (denied branch ⚪) |
| The Path Changed | `unfamiliar_route.js` | mimic behind, natural look, no dupes, cleared; carve at level 3 + restored | ✅ Runtime |
| Close | `close_breath.js` | placed behind, faced | ✅ Runtime (unaware branch ⚪) |
| Closer Each Time | `creeping.js` | frozen while watched, closer when unwatched, stared down, reaches and strikes (non-lethal) | ✅ Runtime |
| Lunge (on being seen, stage 2+, own 5/10-min cooldown) | `common.lunge` | charges from ~28 to ~3 blocks, tears apart, no damage below High (High: keeps attacking) | ✅ Runtime (chance/cooldown values not asserted) |
| Breathing Room (pursuit) | `pursuit.js` | in view, response window, runs, slows when watched, strike, water escape | ✅ Runtime |
| At the Window | `window_watch.js` | outside the house, noticed | ✅ Runtime |
| Second Witness | `second_witness.js` | witness sees, both see | ✅ Runtime |
| While You Slept | `night_visit.js` | staging, answered | ✅ Runtime (sleep trigger itself ⚪) |
| It Came Through | `portal_follow.js` | follow-up after dimension change | ✅ Runtime |
| The Vigil | `vigil.js` | three rounds found, Witnessed, Observer's Eye reward, changes restored | ✅ Runtime |

## Environmental manipulation and safety
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| M1 doors (linked halves) | `manipulate.toggleOpenable` | door/home/night | open_bit toggled, halves consistent | `door_ajar_toggled`, `door_ajar_upper_consistent` | ✅ Runtime |
| M2 lights | `snuffLight` | lights out etc. | removed/extinguished, restored | `snuffed_lights_*`, `home_visit_restored_lights` | ✅ Runtime |
| M3 turned objects | `turnToward` | turned object | cardinal direction faces player | `turned_object_*` | ✅ Runtime |
| M4 Veil | `placeVeil` | closed path, vigil | cross-section sealed, cleared | `closed_path_*_sealed`, `*_veil_cleared` | ✅ Runtime |
| M5 mimic route | `placeMimic` | path changed | natural-looking blocks behind | `unfamiliar_route_*` | ✅ Runtime |
| M6 effigy | `placeEffigy` | home/close/borrowed/night | effigy placed facing player | `home_visit_effigy_placed` | ✅ Runtime (model visual ❔) |
| M7 carve | `carve` | path changed at level 3 | opening in a wall face beside the path (not the floor), restored | `carve_opening_made`, `carve_restored` | ✅ Runtime |
| M8 animals sense it (1.1.1; replaces `animalsFace`) | `observer/animals.js` | any appearance of its body | animals near it face it and go still (see 1.1.1 below) | `animals_face_it`, `animals_go_still` | ✅ Runtime |
| Ledger: player change wins | `ledger.restore/scan` | player alters block | no later overwrite | `door_ajar_player_change_kept` | ✅ Runtime |
| Ledger: no drops / no duplication | `ledger` break handler | mining Observer blocks | cancelled, removed, no items | `break_cancel_no_drop`, `*_no_drops`, `unfamiliar_route_no_dupes`, `home_visit_no_item_drop` | ✅ Runtime |
| Ledger persists across restart | `ledger.save/load` | restart | restoration continues | `recovery_veil_restored` | ✅ Runtime |
| Never builds on anyone | `ledger.occupied` | veil/mimic/effigy placement, carve restore | occupied cells skipped / restore waits | `seal_occupied_friend_free` (a second player standing in the seal cross-section is left free) | ✅ Runtime |
| No gravity-block mimics | `MIMIC_AS` | path changed on sand/gravel | sandstone/andesite instead | code review | ⚪ |
| Ward Lantern protection | `space.isWarded`, `items` | ward placed | no changes within 12 blocks | `ward_placed`, `ward_protects_door`, `ward_no_ledger_change` | ✅ Runtime |
| Manipulation Off | `manip()` | setting 0 | no block changes | `manip_off_*` | ✅ Runtime |
| Allow-listed vanilla IDs | `core/constants.js` | — | all 141 exist in vanilla 1.26.52 | validator | ✅ Static |

## Tools, UI, settings, accessibility
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Config Wheel item | `items/config_wheel.json`, `ui/wheel.js` | first join (only player / operator), or crafting | wheel in inventory; menu opens on use | `wheel_given_to_first_player`; menu itself needs a client (simulated players have no UI) | ✅ Runtime (menu ❔) |
| See it now (preview) | `encounters/showcase.js` | Config Wheel | appears in front, shows all 8 states, harmless, works in Creative | `showcase_body`, `showcase_in_front`, `showcase_all_states`, `showcase_outcome`, `showcase_harmless` | ✅ Runtime (visual ❔) |
| Encounter toggles | `settings.off`, `director.eligibleWeight`, `tryManual` | Config Wheel | switched-off types never chosen | `toggles_only_enabled_type` | ✅ Runtime |
| Test-only behaviours | `encounters/tests.js` (strike, lunge, peek), `vigil.js` practice mode | Config Wheel → Test an encounter | each runs on demand, counts for nothing; practice vigil gives no Eye and records nothing | `test_strike_outcome`, `test_strike_nonlethal`, `test_lunge_outcome`, `test_peek_leans_out`, `test_peek_outcome`, `vigil_practice_outcome`, `vigil_practice_no_reward` | ✅ Runtime |
| Start it now | `wheel.startNow` | Config Wheel | grace skipped, encounter within ~1 min | — (same state change as the tested `skipgrace` dev command) | ⚪ |
| Witness Lens | `items.useLens` | use while looking at it | recoil, discovery, withdrawal; 20 s cooldown | `lens_recoil`, `lens_discovery` | ✅ Runtime |
| Tally Chalk smudge | `items.useChalk`, `smudgeNear` | change within 4 blocks of a mark | smudge + message | `chalk_smudged_by_change` | ✅ Runtime (mark particles ❔) |
| Items / blocks / recipes load | BP items, blocks, recipes | world load | no errors | `load.txt` (0 errors) | ✅ Runtime (crafting UI ❔) |
| Field Notes / settings forms | `ui/forms.js` | item use / command | forms open | — (simulated players have no UI) | ⚪ client ❔ |
| Presets & settings | `core/settings.js` | command/form | values applied | used throughout (`preset`, `set`) | ✅ Runtime |
| Aggression 0 = no damage | `strikeDamage`, closed path | contact | blackout, hp unchanged | `aggression_zero_contact_no_damage` | ✅ Runtime |
| Peaceful forces aggression 0 | `settings.aggression` | difficulty | no damage | — | ⚪ |
| Captions | `encounter.caption`, `captionsOn` | critical cues | action-bar text | — | ⚪ client ❔ |
| Camera fade / shake gating | `encounter.fade/shake` | contact moments | only with camera setting | `camera_fade_api`, `camerashake_command` (APIs accepted) | 🟡 |
| Personal fog | `encounter.fog` | closed path, pursuit, vigil | `/fog` push/remove | `fog_command` | 🟡 |
| Dev commands & event channel | `dev/commands.js`, `util.emit` | `/scriptevent observer:*` | responses, events | used by every test | ✅ Runtime |

## 1.0.5: the Flare, escape learning, the silence, its pages, signs, inside, borrowed eyes, returns
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Flare thrown and lit | `progression/flare.js`, `BP/items/flare.json`, `BP/entities/flare.json`, `RP/entity/flare.entity.json`, `RP/particles/flare.json` | use the item | flies (projectile), lights where it lands with a light block (level 15), one item used up | `flare_thrown`, `flare_flies`, `flare_lights_where_it_lands`, `flare_real_light`, `flare_used_up` | ✅ Runtime (sprite, glare particle and sounds ❔) |
| Flare drives it off | `flare.tick`, `main.js` `onFlared`, `director.cleanup` | burning flare within 16 blocks of the body | recoil, tears apart, outcome `flared` | `flare_drives_it_off`, `flare_tears_it_apart` | ✅ Runtime |
| Flare mid-attack | `body.strike` (`repelled`), `common.relentless` (`enc.check()`) | flare during the relentless attack | attack ends, a winding-up strike does no damage | `flare_mid_attack_ends_it`, `flare_mid_attack_no_damage_after` | ✅ Runtime |
| Flare burns out | `flare.burnOut`, ledger kind `flare` | 8 s after lighting | light block and entity removed | `flare_burns_out_light_goes`, `flare_entity_removed` | ✅ Runtime |
| Flare recipe | `BP/recipes/flare.json` | crafting table | glowstone dust + gunpowder + paper → 8 | loads without errors (`noexp.txt`, suite) | ✅ Runtime load (crafting UI ❔) |
| Escape learning | `observer/learn.js`, `director.finish` | a dangerous encounter ends by light/water/gaze/lens/hit/outrun/veil/flare | adapts after 3 uses, one way at a time, wears off; written in the notes | `learning_needs_three`, `learning_adapts_after_three`, `learning_written_in_notes`, `learning_one_at_a_time`, `learning_counts_real_escapes`, `learning_switch_off` | ✅ Runtime |
| Learned: flare / lens / hit | `learn.shrug`, `main.js` hooks | first repel of that kind in an encounter | only a flinch; the second works | `learning_flare_flinch_only`, `learning_second_flare_works` (lens/hit share the same code path) | ✅ Runtime (flare) / ⚪ (lens, hit) |
| Learned: light | `creeping.js`, `pursuit.js`, `closed_path.js` | adapted to light | lights near the player put out first; +2 light levels, 1.5× longer | `learning_light_snuffs_first` | ✅ Runtime (thresholds ⚪) |
| Learned: water / gaze / outrun / veil | `pursuit.js`, `creeping.js`, `closed_path.js`, `common.relentless` | adapted | waits at the shore / comes from behind / follows further / seals twice | — | ⚪ Implemented, not asserted |
| The world goes quiet | `observer/hush.js`, `director.tick`, `releaseHushes` | stage 4+, director picks pursuit / closed path / creeping | per-player music replaced by a near-silent track for 20–30 s, then the encounter; silence ends with it | `hush_before_attack`, `hush_music_call_ok`, `hush_then_it_comes`, `hush_ends_with_encounter` | ✅ Runtime (what the client hears ❔) |
| Silence: false alarms, switch | `hush.begin` | one in four / setting off | silence then nothing / no silence | `hush_false_alarm`, `hush_switch_off` | ✅ Runtime |
| Pages you didn't write | `observer/pages.js`, `memory.js` tallies, `ui/forms.js` | stage 2+, at most one per in-game day | a page quoting real tracked numbers; scrawl sound; Field Notes list | `pages_quote_real_numbers`, `pages_arrive_on_their_own`, `pages_not_more_than_daily`, `pages_switch_off` | ✅ Runtime (form ❔) |
| Signs | `encounters/sign.js` | stage 3+, near home | waxed standing sign by the door/bed, unseen; no drop when broken; gone after 20 min | `sign_placed`, `sign_block_and_text`, `sign_waxed`, `sign_by_door`, `sign_break_no_drop`, `sign_lasts_then_goes` | ✅ Runtime (rendered text ❔) |
| It's inside | `encounters/inside.js` | stage 4+, night, at home indoors | in the dark room, out of view; leaves when stared at 2 s or when the room is lit | `inside_body`, `inside_in_the_dark_room`, `inside_leaves_when_stared_at`, `inside_discovery`, `inside_leaves_when_lit` | ✅ Runtime |
| Borrowed eyes | `encounters/borrowed_eyes.js` | stage 2+, a creature ahead | it stands still and its head follows the player, then lets go | `borrowed_host`, `borrowed_follows_with_its_head`, `borrowed_stands_still`, `borrowed_lets_go` | ✅ Runtime (head pose ❔) |
| Returns what you threw away | `observer/returns.js` | stage 2+, item dropped far from home, player home | the same item entity moved outside the door, a knock; once per in-game day | `returns_sees_thrown_item`, `returns_to_doorstep`, `returns_same_item_no_copy`, `returns_once_a_day` | ✅ Runtime |
| New settings | `core/settings.js` `FEATURE_TOGGLES`, `ui/forms.js` | settings form | on by default, older worlds get them on | `learning_switch_off`, `hush_switch_off`, `pages_switch_off` | ✅ Runtime (form ❔) |
| No experiments | manifests (`@minecraft/server` 2.10.0, `@minecraft/server-ui` 2.2.0), all JSON | fresh world, every experiment off, no test kit | scripts run, entities/items/recipes load, 0 errors | `noexp.txt` with `--require-no-experiments` | ✅ Runtime |

## 1.0.6: the floating chase and climbing
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Two floating clips + climb clip | `tools/make_supplemental_anims.py` (`float_drift`, `float_surge`, `climb`), states `float` / `surge` / `climb` (`tools/make_client_entity.py`, entity enum) | chase / climbing | model lifted 1 block (less under low ceilings), limp drift; forward surge; hand-over-hand climb looking up | validator (bones, controllers), vanilla-shape check, `docs/media/1.0.6/*.gif` offline previews | 🟡 Static ✅ / client ❔ |
| The chase floats | `encounters/pursuit.js`, `body.setSilent` (`observer:steps_off`) | *Breathing Room* | surges unwatched (~6.2 b/s), drifts watched (~2.6 b/s); no footsteps; drift sound | `pursuit_floats_surging`, `pursuit_runs`, `pursuit_watched_drifts`, `pursuit_watched_slow` | ✅ Runtime (step silencing and sound ❔) |
| Hovers at the shore | `pursuit.hoverAtShore` | player gets into water | floats to the last dry ground and hovers; escape still counts | `pursuit_hovers_at_shore`, `pursuit_water_escaped` | ✅ Runtime |
| Climbs to a player on a pillar | `observer/climb.js` (`plan` cling), `common.relentless` | player 2.5+ above within 7 blocks | climbs the open face, hangs 1.5 below them | `climb_starts`, `climb_reaches_the_top`, `climb_animation_state`, `climb_test_outcome` | ✅ Runtime (look ❔) |
| Strikes from the wall | `relentless` + `climb.after` | pillaring up during the attack | climbs after them and lands the telegraphed strike | `climb_attack_climbs_after_you`, `climb_attack_strikes_from_the_wall` | ✅ Runtime |
| Over the top of a plateau | `climb.plan` (edge search), `climb.after` | player back from the edge (a roof) | climbs the nearest face, pulls itself over, comes across | `climb_over_the_top`, `climb_over_reaches_you` | ✅ Runtime |
| Closer Each Time clings | `encounters/creeping.js` | player up on something, unwatched | next time you look it hangs on the wall below you | — (shares `climb.plan`) | ⚪ Implemented, not asserted |
| Test entries | `encounters/tests.js` (`test_float`, `test_climb`) | Config Wheel → Test an encounter | harmless floating chase; climbs to you and lets go | `float_entry_surges_and_ends`, `climb_test_outcome` | ✅ Runtime |
| Crackly drift | `tools/make_supplemental_anims.py` (`float_drift`: calm base, six one-frame twitches), `observer.crack` (3 variants, `tools/synth_sounds.py`) | the chase while watched | nearly still, broken by sudden snaps of the head, a shoulder, the body, a limb, each with a crack | validator, vanilla-shape check, `docs/media/1.0.6/float_drift_crackle.mp4` | 🟡 Static ✅ / client ❔ |

## 1.0.7: the Weeping Mire, its home
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| The Mire generates, no experiments | merged by `tools/merge_weeping_mire.py`: BP `biomes/`, `features/`, `feature_rules/`, `worldgen/`, `structures/wmire/`, 12 `wmire:` blocks; RP biome client data, fog, atmospherics, lighting, colour grading, water, 5 particles, textures; RP capability `pbr` | new terrain | `locate biome wmire:weeping_mire` finds it; its blocks load | `mire_locate.txt` (`--require-no-experiments`), `mire_biome_generated` | ✅ Runtime (look ❔) |
| Its old watcher is gone | the Mire's `wmire:watcher` entity and spawn rule are not merged | — | no such entity | `mire_locate.txt` (summon is refused) | ✅ Runtime |
| In the Mire (its watcher) | `encounters/mire_watcher.js` | director in the Mire (weight 16) | stands 20–48 blocks off among the trees (12–24 if the trees allow nothing further); seen → holds the gaze, gone in black mist, *Its Home*; too close at 9 blocks; fades after 90–180 s | `mire_watcher_appears`, `mire_watcher_distance`, `mire_watcher_in_the_mire`, `mire_watcher_seen`, `mire_watcher_mist`, `mire_discovery_its_home`, `mire_watcher_too_close_at_9` | ✅ Runtime |
| Torn pages bring it | `mire/mire.js` (`afterRead`), `main.js` hook → `director.tryManual` | reading a new page (one in five) / the eighth (always, as soon as it is free) | behind you 16–24 / 12–14 blocks (from 8 in thick trees), *it knows your name* | `mire_page_brings_it`, `mire_page_behind`, `mire_page_seen`, `mire_all_pages_bring_it`, `mire_all_pages_behind`, `mire_all_pages_seen` | ✅ Runtime (form ❔) |
| More active at home | `director/context.js` (`mire`, `effectiveStage`, `moodFactor`), `director.js` (`ready`, `eligibleWeight`), `hush.wanted` | standing in the Mire | one stage further along; shorter gaps; grace ends after 30 s there | `mire_context`, `mire_watcher_eligible_there`, `mire_stage_bonus`, `mire_only_there`, `mire_grace_ends_early` | ✅ Runtime |
| Wind, falling leaves, pages | `mire/mire.js` (ported), custom components `wmire:falling_leaves`, `wmire:readable_page` | in the Mire | gusts with leaves and streaks; leaves drift down; a page opens its note | blocks load with their components (`mire_locate.txt`, 0 errors) | 🟡 Runtime load ✅ / look ❔ |

## 1.0.8: it never runs; the Mire near the player
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Every attack floats at you | `body.surge()` in `common.relentless`, `common.lunge`, `director.reactNear`, `tests.js`; `climb.after` default | the relentless attack (any encounter), the lunge, the too-close strike | `surge` (never `run`), silent steps, rush of air every 2 s | `relentless_floats_at_you`, `lunge_floats_at_you`, `showcase_all_states` | ✅ Runtime (look ❔) |
| Strikes and recoils in mid-air | `observer:afloat` (BP property, set by `body.setSilent`), `float_hang` overlay (`tools/make_supplemental_anims.py`), afloat controller (`tools/make_client_entity.py`) | any state while afloat that is not a floating clip | the supplied attack clip a block up with the legs hanging; recoil and stares likewise | `relentless_strikes_in_mid_air`, `near_strike_from_mid_air`, `showcase_strike_in_mid_air`; `docs/media/1.0.8/floating_attack.mp4` | ✅ Runtime (property) / client ❔ |
| The Mire near the player | `tools/merge_weeping_mire.py` `tune_biome` (amount 0.4, noise 2.0, more target biomes) | new terrain | nearest Mire to 0,0: 45–595 blocks over 8 seeds (was 290–2270) | `locate` sweep (TEST_REPORT §5.2), `mire_biome_generated` | ✅ Runtime |
| Never where you start | `mire/mire.js` `firstSpawn` | a new player's first spawn, at the world spawn, inside the Mire | moved to dry ground ≥ 6 blocks outside its edge, facing it; world spawn moved too; anyone arriving elsewhere is left alone | `mire_spawn_moved_out`, `mire_spawn_outside_now`, `mire_spawn_near_it`, `mire_spawn_faces_it`, `mire_spawn_world_spawn_moved`, `mire_spawn_elsewhere_left_alone` | ✅ Runtime |

## 1.0.9: stalking, the standoff, the attack; it vanishes
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Vanishes in place | `body.vanish()` (replaces the walk away) in `director.cleanup`, `home_visit`, `vigil` | any encounter ends | holds a breath, then torn apart where it stood | `vanish_did_not_walk_off`, `vanish_removed_in_place`, `vanish_tears_apart` | ✅ Runtime |
| Silent, still stalking; high ledges | `distant_watch` (silent spawn, `ledgeSpot`, `findSpot` `minRise`) | The Figure at the Edge | stands 4+ blocks above you, in sight | `stalk_ledge_body`, `stalk_ledge_high_above` | ✅ Runtime |
| Hangs from cave ceilings | `common.hangSpot`, state `hang` (new clip), no gravity in `still` | underground (35 %) | upside down, feet at the ceiling, perfectly still; drops when you look away | `stalk_hangs_from_the_ceiling`, `stalk_hang_stays_put`, `stalk_hang_lets_go_when_unwatched` | ✅ Runtime (look ❔) |
| The standoff | `common.standoff` in `distant_watch`, `mirror_bearing`, `mire_watcher` | seen or approached | tests you; creeps closer while unwatched; gone when left alone | `standoff_starts_when_seen`, `standoff_creeps_while_unwatched`, `standoff_gone_when_left_alone`, `standoff_gone_vanishes` | ✅ Runtime |
| Provoked by a stare or a shot | anger in `standoff`; `items.js` `projectileHitEntity`, `main.js` `onBodyShot` / `onBodyHit` | staring too long; an arrow; a blow | provoked → rage from stage 2 | `standoff_stare_provokes`, `standoff_shot_provokes` | ✅ Runtime |
| Rage | `common.provoke`, `relentless({rage})`, `observer:rage` (melee speed ×1.5) | provoked | ~8 b/s (a sprint is ~5.6), screeches and groans, strikes | `standoff_rage`, `standoff_rage_faster_than_a_sprint`, `standoff_rage_strikes` | ✅ Runtime (sound ❔) |
| Crawls through 1-block gaps | `observer/squeeze.js` (A* plan, `traverse`), state `crawl`, `observer:crawl` collision 0.6 × 0.9 | stuck short of you | crawls through, stands up inside, strikes | `squeeze_gap_planned`, `squeeze_gap_crawls`, `squeeze_gap_reaches_you` | ✅ Runtime (look ❔) |
| Breaks glass and leaves | `squeeze.traverse` → `ledger.change` (NODROP) | glass in the way, manipulation ≥ 2 | breaks in; restored afterwards, no drops | `squeeze_glass_breaks_in`, `squeeze_glass_reaches_you`, `squeeze_glass_put_back`, `squeeze_glass_no_drops` | ✅ Runtime |
| Opens doors | `squeeze.traverse` → `enc.toggle` | a closed door, manipulation ≥ 1 | opens it, crawls through the doorway; closed again afterwards | `squeeze_door_opens_it`, `squeeze_door_reaches_you`, `squeeze_door_closed_again` | ✅ Runtime |

## 1.1.0: it knows you; its presence, felt; it hides behind trees
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Music cut while it is around | `hush.presence`, `main.isAround` | an encounter for you, or its body within 64 blocks | music replaced by silence; fades back in once it is gone | `music_cut_while_around`, `music_back_when_gone` | ✅ Runtime (calls accepted; what the client plays ❔) |
| Heartbeat and tremor | `observer/dread.js`, `observer.heartbeat` (2 variants) | its presence | beats quicken to 120+ bpm when it is on you; tremor ≤ 0.05; settles when it is gone; off switch | `heartbeat_heard`, `heartbeat_quickens`, `heartbeat_tremor_light`, `heartbeat_settles_when_gone`, `heartbeat_switch_off` | ✅ Runtime (sound ❔) |
| Running at it | `director.nearCheck` → `reactCharge`, `observer/charge.js` | sprinting at it while it watches | attack (rage), or vanish and ambush | `charge_detected`, `charge_attacks`, `charge_strikes`, `charge_vanishes`, `charge_ambush_set` | ✅ Runtime |
| The ambush | `director.ready` / `eligibleWeight` / `start` | the moment favours it | it comes back at once, heavier encounters weighted up | `charge_ambush_armed_at_night`, `charge_ambush_sprung` | ✅ Runtime |
| It knows you | `observer/profile.js` (+ standoff, placements, charge, pursuit, director weights, Field Notes) | everything the player does | adapts more with each repetition | `charge_learned_stands_its_ground`, `profile_home_brings_it_home`, `profile_shot_at_keeps_its_distance` | ✅ Runtime (Field Notes text ❔) |
| Hides behind trees, looks round | `space.hideSpot`, `body.peekaboo`, rebuilt `peek` clip + `look_at_target`, gaze on the peek point | trees in reach | body hidden behind the trunk; ducks when looked at; looks round again; switches sides | `peek_tree_found`, `peek_tree_body_behind_the_trunk`, `peek_tree_looks_round`, `peek_tree_ducks_when_seen`, `peek_tree_looks_round_again`, `peek_tree_switches_sides` | ✅ Runtime (look ❔) |
| Mire wood as fuel; bone meal | `items/wmire_weeping_{log,wood,planks}.json`, `recipes/wmire_bone_meal_from_bone_root.json` | a furnace; a crafting table | burns like wood; logs → charcoal; bone root → 3 bone meal | `mire_planks_burn`, `mire_wood_burns`, `mire_log_burns_into_charcoal` (recipe: loads, 0 errors) | ✅ Runtime (icons, crafting UI ❔) |

## 1.1.1: at the foot of the bed; the animals know
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Sleep paralysis: it wakes you | `encounters/paralysis.js` (`watchSleep`, `tryManual`) | asleep 1.5 s; stage 3+, ~30 %, 90 min apart, camera effects on | woken by a teleport under a fade; the night is not skipped | `paralysis_lay_down`, `paralysis_wakes_you`, `paralysis_night_not_skipped`, `paralysis_never_with_camera_off` | ✅ Runtime (the fade ❔) |
| …unable to move | `inputPermissions` (camera, movement, jump, sneak), HUD hidden, `minecraft:free` camera at the pillow | while it lasts | locked; given back exactly as it was | `paralysis_holds_you_still`, `paralysis_lets_go`, `paralysis_cut_short_gives_it_back`, `paralysis_test_gives_it_back` | ✅ Runtime (simulated players ignore the locks; the view from the pillow ❔) |
| …and it stands at the foot of the bed | `paralysis.stage` | room at the foot (else beside the bed) | 2.6–3.8 blocks from the pillow, head in view, stooped under a low ceiling, looking at you | `paralysis_at_the_foot_of_the_bed`, `paralysis_bent_under_the_ceiling`, `paralysis_looks_at_you`, `paralysis_small_room_beside_the_bed` | ✅ Runtime (framing ❔) |
| …then gone in a blink | `despawn("blink")`, `besideBed` | ~13 s in | no vanish burst; standing beside the bed facing where it stood; no harm; discovery | `paralysis_gone_in_a_blink`, `paralysis_beside_the_bed`, `paralysis_no_harm`, `paralysis_discovery`, `paralysis_tries_to_turn`, `paralysis_heart_loud`, `paralysis_outcome` | ✅ Runtime |
| …from the Config Wheel | encounter *At the Foot of the Bed* | a bed within 8 blocks | plays out; with no bed near, it says what it needs | `paralysis_test_beside_a_bed`, `paralysis_needs_a_bed` | ✅ Runtime |
| Animals sense it | `observer/animals.js` | any appearance of its body, animals within 20 | the nearest first, each once; turn to it and go still | `animals_notice_it`, `animals_ripple_nearest_first`, `animals_once_each`, `animals_face_it`, `animals_go_still` | ✅ Runtime (how it reads ❔) |
| …edge away and look back | held-speed walking, `clearAhead` | grazing animals and cats | a few blocks, never off a ledge, then look back | `animals_edge_away_and_look_back`, `animals_stay_on_their_feet` | ✅ Runtime |
| …dogs growl, cats hiss, a tamed dog whines | vanilla sounds | dogs, cats | growl (up to 3), hiss; whine once it is gone | `animals_dog_growls`, `animals_cat_hisses`, `animals_dog_whines_when_it_is_gone` | ✅ Runtime (sounds ❔) |
| …and let go | `settle` | it is gone / switched off | slowness removed; off switch | `animals_let_go`, `animals_switch_off` | ✅ Runtime |

## 1.1.2: its voice and its music (the user's recordings)
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Its theme while it is around | `hush.presence` → `observer.theme.around` (music, loop) | an encounter for you or its body within 64 blocks | its theme in place of the game's music; back to the game's when it has gone | `music_cut_while_around`, `music_its_theme_while_around`, `music_back_when_gone` | ✅ Runtime (what the client plays ❔) |
| Lurking in the Mire | `observer.theme.lurking` (seamless loop) | around while you are in the Weeping Mire | the lurking theme instead | `mire_theme_lurking` | ✅ Runtime (sound ❔) |
| A sting when you spot it | `common.sighting` → `observer.spotted` | it is noticed | the sting for whoever saw it, over its clicks | `sound_spotted_sting` | ✅ Runtime |
| A whisper when close and unseen | `dread.whisper` → `observer.whisper` | within 12 blocks, out of view 1.5 s; 2 appearances in 5; 3 min apart; not while it comes for you | a whisper from where it stands | `sound_whisper_when_close_and_unseen` | ✅ Runtime (sound ❔) |
| Its scream | `observer.shriek` (replaced) | it snaps, lunges, rages (every 12 s), and the blow that kills | the scream | `sound_scream_when_it_kills` (+ the lunge and rage groups) | ✅ Runtime |
| Arrival, vanish | `observer.presence`, `observer.vanish` (replaced) | it appears / is gone | the user's grunt / vanish | (every appearance and vanish in the suite) | ✅ Runtime |
| Balanced mix | `tools/prepare_supplied_sounds.py`, `sound_definitions.json`, `synth_sounds.strike` | — | creature sounds −17 to −21 LUFS, scream −12, themes −21/−23; strike +5 dB; lens, vigil down | measured with `ebur128` | ✅ Measured (audition ❔) |

## 1.2.0: it rules them
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| They know it | `observer/dominion.js` (`standing`, `scan`) | its body appears; hostile creatures within 24 | the nearest first, once each; Minecraft's own and another add-on's (stand-in) | `dominion_they_know_it`, `dominion_another_addons_creature_too` | ✅ Runtime |
| …turn to it and go still | `turn`, `still` | — | facing it, 0 movement | `dominion_they_turn_to_it`, `dominion_they_go_still` | ✅ Runtime (look ❔) |
| …back away, harmless | `leaveYaw`, held velocity, `harmless` | — | away from it and from you; no hits | `dominion_they_back_away`, `dominion_no_harm_from_those_that_answer` | ✅ Runtime |
| …gone once unseen | `gone` | out of everyone's sight 0.5 s | removed, no drops | `dominion_sent_away_unseen` | ✅ Runtime |
| Its rivals | marks → `tearApart` | a kind marked its rival | torn apart in its crimson shreds | `dominion_rivals_torn_apart` | ✅ Runtime |
| Left alone | `standing` | tamed, name tag, bosses, 300+ health, "leave it alone", setting off | untouched | `dominion_great_and_named_left_alone`, `dominion_left_alone_when_marked`, `dominion_switch_off` | ✅ Runtime |
| Not Yours | `encounters/not_yours.js` (`onHurt`, `tryManual`) | a creature hurts you; stage 3+ | it stands behind it, tears it apart, looks at you; discovery | `not_yours_comes_when_hurt`, `not_yours_behind_it`, `not_yours_torn_apart`, `not_yours_outcome`, `not_yours_discovery`, `not_yours_not_before_stage_3` | ✅ Runtime |
| Other creatures (Config Wheel) | `wheel.creatures`, settings `marks` | look at a creature | mark its kind; forget all | dev `creature` command in the tests (the form itself ❔) | ✅ Runtime (form ❔) |

## 1.2.1: they are its
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Its watchers | `dominion.take` / `goTo` / `watch` | stage 3+ (3; 4 at stage 5) | they stand around you at ~10 blocks and stare at you, still, with its eyes; harmless | `servants_three_kept`, `servants_stand_around_you`, `servants_stare_at_you`, `servants_quite_still_at_stage_3`, `servants_never_hurt_you` | ✅ Runtime (eyes ❔) |
| …leave with it | `dominion.dismiss` | its body is gone | they stay, then are gone unseen | `servants_stay_when_it_goes`, `servants_gone_unseen` | ✅ Runtime |
| Closer only unwatched | `dominion.watch` (stage 4) | not looked at | they creep, stop dead when looked at, never nearer than 4 | `servants_creep_unwatched`, `servants_never_nearer_than_4`, `servants_freeze_when_looked_at`, `servants_never_hurt_you_creeping` | ✅ Runtime |
| Its rage | `dominion.unleash` from `relentless` | it snaps; stage 4+, aggression ≥ Standard | up to four let go, fully, its eyes in them | `servants_rage_with_it`, `servants_let_go_fully` | ✅ Runtime |
| Its Eyes | `encounters/its_eyes.js` | a creature ahead, in sight; stage 2+ | it stares; looked at, it is it (sighting, discovery); not looked at, let go; none, never chosen | `its_eyes_a_creature_stares`, `its_eyes_it_faces_you`, `its_eyes_look_and_it_is_it`, `its_eyes_outcome`, `its_eyes_discovery`, `its_eyes_stares_again`, `its_eyes_unnoticed_lets_it_go`, `its_eyes_needs_a_creature` | ✅ Runtime |
| Load order guarded | `tools/validate.mjs` | — | no module the director loads registers an encounter | validator | ✅ Static |

## 1.3.0: its puppets
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Possession core | `observer/puppets.js` | taken by its behaviours | faces you, still and harmless; its eyes, wisps, shreds, voice; lurk / hunt / given back as it was | `puppet_taken`, `puppet_faces_you`, `puppet_harmless_while_it_stands`, `puppet_speaks_with_its_voice`, `puppet_lurks_closer_unwatched`, `puppet_still_when_watched`, `puppet_hunts_stronger_and_faster`, `puppet_given_back_as_it_was` | ✅ Runtime (look ❔) |
| How you know | heartbeat, music, animals, keep-away, lens | a puppet near you | your heart, its theme, animals react, others step aside, it flares through the lens | `puppet_heartbeat_near_it`, `puppet_its_music_near_it`, `puppet_animals_know_it`, `puppet_others_keep_away`, `puppet_flares_through_the_lens` | ✅ Runtime |
| Shared senses | `puppets.senses` | a puppet sees you | its next encounter sooner | `puppet_shared_senses` | ✅ Runtime |
| Given back after a stop | `puppets.recover` (`entityLoad`, start-up scan) | the game stopped mid-possession | effects off, note cleared | `puppet_given_back_after_a_restart` | ✅ Runtime |
| Marked puppets (the cave creature) | `possession.marked` | a kind marked "Its puppet", stage 3+ | taken in its cave, brought up after you, lurks, turned loose, put back | `marked_taken_in_its_cave`, `marked_brought_up_after_you`, `marked_lurks`, `marked_faces_you_lurking`, `marked_turned_loose`, `marked_put_back_in_its_cave`, `marked_not_before_stage_3` | ✅ Runtime (with a stand-in; a real add-on's creature ❔) |
| The one cow | `possession.cow`, `onHurt` | at home, stage 2+ | follows at a distance facing you; hit, torn out, unharmed | `cow_one_is_its`, `cow_follows_at_a_distance`, `cow_always_faces_you`, `cow_hit_and_torn_out` | ✅ Runtime |
| Knocking | `encounters/knocking.js` | night, home, door, stage 3+ | knocks; opened: it is there and comes apart; shut: nothing | `knocking_it_is_outside`, `knocking_knocks`, `knocking_opened_it_is_there`, `knocking_comes_apart`, `knocking_discovery`, `knocking_left_shut_nothing_there` | ✅ Runtime |
| Bait | `encounters/bait.js` | night/dark, a villager | it cries out from the dark; it is behind it; villager home unharmed | `bait_put_in_the_dark`, `bait_it_cries_out`, `bait_it_is_standing_behind_it`, `bait_outcome`, `bait_villager_home_unharmed`, `bait_discovery` | ✅ Runtime |
| One of them | `encounters/among_them.js` | a group ahead | one is it; found out, it is there | `among_one_of_them_is_it`, `among_it_does_not_stand_out`, `among_found_out_it_is_there`, `among_outcome`, `among_discovery` | ✅ Runtime |
| What was left | `encounters/rival_hunt.js` | a rival out of sight | torn apart out of sight; footprints and shreds found | `rival_hunted_out_of_sight`, `rival_outcome`, `rival_what_was_left_found` | ✅ Runtime |
| Its herald | `observer/herald.js`, director | before a heavier encounter | one walks out and stares; then it comes | `herald_sent_ahead`, `herald_stands_and_stares`, `herald_then_it_comes`, `herald_let_go` | ✅ Runtime |
| The night they turn | `possession.nightTurn` | stage 5, midnight, home, once | all face your home until dawn | `night_they_turn`, `night_all_face_your_home`, `night_discovery`, `night_let_go_at_dawn` | ✅ Runtime |
| Guards in the Mire | `possession.guards` | in the Mire | posted among the trees inside the Mire; gone when you leave | `mire_guards_posted`, `mire_guards_go_when_you_leave` | ✅ Runtime |
| Tribute | `possession.tribute`, `returns.takeAway`, `dominion.hooks.sent` | a creature sent away | something you threw away left where it was | `tribute_left_where_it_went` | ✅ Runtime |
| Not Yours ignores harmless blows | `not_yours.onHurt` | a blow of 0 damage, or from its own | nothing | `not_yours_not_for_a_harmless_blow` | ✅ Runtime |

## 1.4.0: its hold; the chase; its pack, the mirror, the guide, the procession, mine first, cold eyes
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Held means harmless | `world.beforeEvents.entityHurt` in `puppets.registerEvents` | harm from a held puppet: its blow (12), brought to you by its own scripts; harm in its name; harm from no one beside it | cancelled before it lands | `hold_held_means_harmless` | ✅ Runtime |
| Pulled back | `puppets.hold`, the late look | teleported to you, far off (25 blocks), into the Nether, every tick | back where it stands | `hold_pulled_back_from_you`, `hold_pulled_back_from_far`, `hold_pulled_back_from_another_dimension`, `hold_tug_of_war_won` | ✅ Runtime |
| Its legs are its | Slowness VIII renewed (`refresh`) | its effects cleared every 2 ticks | still where it stands | `hold_effects_cleared_still_held`, `chase_its_own_legs_off` | ✅ Runtime |
| It cannot be hidden | `world.beforeEvents.effectAdd`, step | invisibility put on it | taken off | `hold_cannot_be_hidden` | ✅ Runtime |
| Untouchable but by you | `beforeEvents.entityHurt` | harm from its own add-on (30) | none | `hold_nothing_harms_its_own` | ✅ Runtime |
| Brought back | `beforeEvents.entityRemove`, `entityDie`, `bringBack` | deleted, killed by its own add-on | the same kind, where it was, its | `hold_brings_back_the_deleted`, `hold_brings_back_the_killed`, `hold_discovered_it_brings_them_back` | ✅ Runtime |
| It learns each kind | `W.kinds`, `strict`, `keepBelow`, Field Notes | it is fought, taken back, used to try to hurt you | held tighter; kept below; written down | `hold_learns_it_fights`, `hold_learned_the_kind` | ✅ Runtime (the Field Notes page ❔) |
| The hunt can hurt | chase strike, its own blow | turned loose | you are hurt | `hold_hunting_it_can_hurt`, `chase_reaches_and_hurts` | ✅ Runtime |
| Cold eyes, the charm | `puppets.killed`, `progression/charm.js` | one killed by you; the charm carried | an eye left, it stays dead; the charm hums, louder nearer, silent without it | `cold_eye_left_by_one_you_killed`, `cold_eyes_discovered`, `charm_hums_near_its_puppet`, `charm_silent_without_it` | ✅ Runtime (the hum, the icons ❔) |
| The chase | `observer/chase.js`, `world/path.js` | hunting | about a sprint, straight when open; round a wall eight high; up a pillar four high; through a closed door | `chase_about_a_sprint`, `chase_straight_at_you`, `chase_round_a_wall`, `chase_climbs_up_to_you`, `chase_opens_the_door` | ✅ Runtime |
| Its pack | `possession.packHunt`, `chase.packGoal`, `path.chokepoint` | its rage / three creatures | driver, cutter, blocker; the doorway ahead found and held; seen hunting as one | `pack_hunts_as_one`, `pack_finds_the_doorway_ahead`, `pack_one_waits_in_the_doorway`, `pack_seen_hunting_as_one`, `servants_rage_they_hunt_as_one` | ✅ Runtime |
| The Mirror | `encounters/mirrored.js`, mode `mirror` | a creature ahead | sideways with you, still with you, a jump for a jump, looks back, comes as you come, lets go when you meet | `mirror_begins`, `mirror_steps_aside_with_you`, `mirror_stops_when_you_stop`, `mirror_jumps_when_you_jump`, `mirror_looks_back`, `mirror_comes_toward_you`, `mirror_lets_go_when_you_meet` | ✅ Runtime |
| The Guide | `encounters/guide.js`, mode `lead` | a creature near you | leads; waits for you; gets there; something there | `guide_leads`, `guide_waits_for_you`, `guide_gets_there`, `guide_leads_you_to_something` | ✅ Runtime |
| The Procession | `possession.procession` | stage 4+, a night, villagers | out in a line at the edge, facing the Mire; seen; back by dawn | `procession_walks_out`, `procession_in_a_line_at_the_edge`, `procession_faces_the_mire`, `procession_seen`, `procession_back_by_dawn` | ✅ Runtime (villagers asleep in beds ❔) |
| Mine first | `possession.mineFirst` | another add-on's creature about to reach you | stopped, walked off; never reached you | `mine_first_stops_it`, `mine_first_walks_it_off`, `mine_first_it_never_reached_you`, `mine_first_discovered` | ✅ Runtime |

## 1.5.0: overwhelming; it talks; its glitch; the takeover; the corruption; ahead of you; its music; the Mire's ruins
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Overwhelming pacing, Nightmare | `PRESETS`, director gaps, stage thresholds | always | 4-min grace on Standard, faster stages, shorter gaps; Nightmare preset | (whole suite) | ✅ Runtime |
| It talks | `observer/talk.js` | every 1-5 min by stage; on what you do | lines about you, in chat / whisper / title, words breaking up | `talk_it_speaks_to_you`, `talk_it_knows_your_name`, `talk_silent_when_switched_off` | ✅ Runtime (the look of the text ❔) |
| It asks | `talk.ask`, `talk.hooks.act` | stage 3+, a fair moment | a question; the answer acts; no answer is an answer | `talk_it_asks`, `talk_no_answer_is_an_answer`, `talk_an_answer_angers_it` | ✅ Runtime (answering in a client ❔) |
| Fourth wall | `talk.fourth` | rare, stage 3+ | joined line, own-name line, static screen | `talk_fourth_wall` | ✅ Runtime (the look ❔) |
| Its glitch | `puppets.glitchStep`, `body.maintain`, `glitch_aura`/`glitch_burst` | always on what it holds | aura; jitter, freeze, snap, scrambled name, static; given back whole | `glitch_what_it_holds_glitches`, `glitch_its_name_scrambles`, `glitch_still_its`, `glitch_given_back_whole` | ✅ Runtime (the look ❔) |
| The takeover | `possession.takeover` | stage 4+ at night; rage at stage 5; an angry answer | every creature near you; one wears your name; the hostile ones hunt | `takeover_takes_them_all`, `takeover_one_wears_your_name`, `takeover_they_all_look_at_you`, `takeover_then_the_hostile_ones_hunt_you`, `takeover_names_given_back` | ✅ Runtime |
| The corruption | `observer/corrupt.js` | rage, anger, takeover, rare at stage 4+ | the ground breaks up, put back exactly | `corruption_the_ground_breaks_up`, `corruption_put_back_as_it_was` | ✅ Runtime |
| Ahead of you; where you hid | `common.outthink`, `cutAhead`, `noteHideout`, `glitchStep` | every chase | in front of you when you pull away; waiting at your hideout | `ahead_it_is_in_front_of_you`, `ahead_waits_where_you_hid` | ✅ Runtime |
| Its broken music | `hush.trackFor`, `tools/synth_music.py` | stage 4+, chases | stalk / mire / end; the chase theme | `music_broken_from_the_fourth_stage`, `music_the_chase_when_it_comes` | ✅ Runtime (the sound ❔) |
| The Mire's ruins | `tools/make_structures.py`, `worldgen/*`, `loot_tables/wmire/*` | world generation in the Mire | five ruins with chests, barrels, journals; decent loot | `ruins_*_loads_whole`, `ruins_loot_*`, `mire_locate.txt` (located 80 and 144 blocks from spawn) | ✅ Runtime |

## 1.5.1: real cover; its pace; a bigger Mire; the Mire Eyebloom; the Sound Test
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Peeks only from behind real cover | `space.hideSpot` (trees, house walls and corners, pillars, rock), `space.peekCheck`/`hiddenBehind`/`hideAt` (an exact voxel walk near the body), `body.spawn`/`maintain` | every peek | all of it hidden behind solid cover as tall as it is, only its head round the edge; never leaves, never nothing; stops hiding when exposed | `auto_peek_*`, `test_peek_*`, `peek_tree_*`, `peek_house_*`, `peek_not_bushes_*` | ✅ Runtime |
| Its pace follows yours | `body.pace` (movement value from 43.1·(v·m)² b/s) | approach, pursue, rage | stand: creeps ~1.5 b/s; walk: ~4.6; sprint: ~6.1 (its rage always faster than a sprint: 8.0-9.4) | `pace_creeps_when_you_stand_still`, `pace_drifts_at_a_walk`, `pace_fast_when_you_sprint` | ✅ Runtime |
| A bigger, unbroken Mire | `replace_biomes` amount 0.55, frequency 0.5, 33 targets | world generation | stretches of 130,000-300,000 square blocks, near spawn | `otest:miremap` over 4 seeds (TEST_REPORT §5.4), `mire_*` groups | ✅ Runtime |
| The Mire Eyebloom | `blocks/eyebloom*.json`, `mire/eyebloom.js`, flipbook eye, `eye_drip`/`eye_spore`, `feature_rules/weeping_mire_eyeblooms.json` | world generation in the Mire; you nearby | three blocks tall; turns to you only unwatched; shuts when stared at; weeps; falls as one | `eyebloom_*` | ✅ Runtime (the look ❔) |
| Sound Test | `ui/sounds.js`, Config Wheel | the wheel, anyone | every track (looping, music channel) and every sound | `sound_test_*` | ✅ Runtime (the sound ❔) |

## 1.6.0: its dwellers; the Rift
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| Three dwellers in one pack | `tools/merge_dwellers.py` (`--check`), `scripts/dwellers/*`, merged RP files | always | the Goatwalker, the Shaftbreaker, the Brinesleeper load with the Observer, no experiments, no errors; one namespace of commands | `noexp.txt` (0 errors), `dwellers_*` | ✅ Runtime |
| Each on or off; how often, how dangerous | `link/dwellers.js`, `ui/dwellers_page.js`, settings `dw*` | the Config Wheel | off: sees nobody, its creatures gone and kept gone; fixed choices only | `dwellers_off_sees_nobody`, `dwellers_off_creature_gone`, `dwellers_on_sees_you`, `dwellers_off_again_gone` | ✅ Runtime (the forms ❔) |
| One music channel | `link/shared.js`, `hush.js` | their music, its silence | one never cuts another off; the Observer first | `dwellers_one_music_channel` | ✅ Runtime |
| They answer to it | `dwellers.tick` | within 48 blocks of the Observer | stronger, faster, harder to hurt; sent after its target | `dwellers_strengthened_near_it`, `dwellers_sent_after_its_target` | ✅ Runtime |
| Their own wheels not handed out | `GIVE_OWN_WHEELS` | first join | no dweller wheel unasked | `dwellers_no_wheels_unasked` | ✅ Runtime |
| The biomes kept apart | `merge_weeping_mire.py` targets, `BIOME_TUNING` | world generation | Mire, Stellar Taiga and Hollows never share a vanilla target; all four biomes generate | `otest:miremap` (2 seeds), `noexp.txt` | ✅ Runtime |
| The rift dimension | `rift/dimension.js` | startup | `observer:rift` registered without experiments | `riftprobe`, `noexp.txt` | ✅ Runtime |
| The realm | `rift/realm.js`, `tools/rift_world.py`, `structures/rift/*` | each rift that opens with nobody inside | 25 pieces laid out, shuffled, every chest refilled; edges face out | `rift_realm_laid_out`, `otest:riftedge`, `otest:riftcheck` | ✅ Runtime (the look ❔) |
| The church, the castle, the dead | `tools/rift_world.py`, `tools/rift_assets.py` | — | chests, lecterns, the dead, no unknown blocks | `otest:riftcheck` (church 4 chests 2 lecterns; castle 5 chests 2 barrels 1 lectern; 0 unknown) | ✅ Runtime (the look ❔) |
| God-tier loot | `loot_tables/rift/*` | opening a chest | maxed netherite gear, elytra, maces, tridents, totems, golden apples, nether stars, beacons, books | `otest:riftloot` (all 8 tables) | ✅ Runtime |
| The rift itself | `rift/portal.js`, `tools/rift_portal.py`, `observer:rift_portal` | the schedule, the Config Wheel | opens near you (room for it), grows, glows, sparks, turns to you, light round it, shuts after 150 s and its light goes | `rift_opens_near_you`, `rift_stands_open`, `rift_portal_there`, `rift_light_round_it`, `rift_faces_you`, `rift_shuts` | ✅ Runtime (the look ❔) |
| Through it and back | `portal.enter`/`leave`, the way out | walking into it | at the stones, the way out beside you; back where you went in | `rift_walk_in`, `rift_land_at_the_stones`, `rift_way_out_beside_you`, `rift_walk_out`, `rift_way_out_gone_when_empty` | ✅ Runtime |
| Its weather and rules | `rift/atmosphere.js`, `fogs/rift.json`, `particles/rift_*` | in the Rift | mist, rain, embers, lightning; nothing lives there; the void puts you back | `rift_lightning`, `rift_nothing_lives_there`, `rift_what_you_drop_stays`, `rift_void_puts_you_back` | ✅ Runtime (the look ❔) |
| Its hunt there | `rift/hunt.js`, `body.setBoost`, `common.relentless` options | in the Rift | toys with you, then charges and strikes; ends when you leave | `rift_hunt_starts`, `rift_hunt_toys_with_you_first`, `rift_hunt_charges`, `rift_hunt_strikes`, `rift_hunt_its_pace`, `rift_hunt_ends_when_you_leave` | ✅ Runtime |
| Deadlier the more often | `HUNT` table by the Rift setting | the setting | level 1: 4.6 b/s, a blow of 4; level 5: 8.3 b/s, a blow of 13 | `rift_levels_faster`, `rift_levels_stronger` | ✅ Runtime |
| How often, on the Config Wheel | `ui/rift_page.js`, setting `rift` 0-5 | the wheel | never … constantly; open one now; close it | `rift_never_when_off` (the form itself ❔) | ✅ Runtime |

## 1.7.0: the Hollows underground; wary dwellers; a Rift twice the size; eyes that follow you
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| The Hollows, a cave biome | `merge_dwellers.py` `_hollows` (dripstone caves, `noise_gradient` walls), `_HOLLOWS_DENSER` | world generation | in the dripstone caves' place, walls of veinstone and flesh, its organic features 2-3× as often | `otest:cavemap`/`otest:cavewide` (2 seeds), `otest:hollows` | ✅ Runtime (the look ❔) |
| Its great chambers | `tools/hollows_world.py`, `structures/hollows/*`, `features/hollows/*`, `hl_great_chamber_rule` | world generation (tried in 1 Hollows chunk in 9, y −32…6) | flesh caverns, rib halls, a heart chamber, a collapsed mine, carved only into rock | `otest:chambers`, `otest:hollows` (seed 7777) | ✅ Runtime (the look ❔) |
| The Stillwater Caves a little rarer | `_stillwater` (75 % of the lush caves) | world generation | both cave biomes generate, never on the same ground | `otest:cavewide` | ✅ Runtime |
| The Shaftbreaker lives in the caves | director `s.night`/`eligibleAsleep` need `followUntil`; `learnFromHunt` | getting away from it | not on the surface until the third escape; then twelve minutes up there | `shaftbreaker_not_on_the_surface`, `shaftbreaker_two_escapes_not_yet`, `shaftbreaker_third_escape_it_follows`, `shaftbreaker_on_the_surface_while_it_follows` | ✅ Runtime |
| It reacts up close, and to a stare | `brain.js` `lurkTick` (patched) | within 4.2 blocks, or a 3.5 s stare within 12 | it rages (its hunt) or vanishes with a shriek | `shaftbreaker_reacts_up_close`, `shaftbreaker_snaps_when_stared_at` | ✅ Runtime |
| The Brinesleeper on high alert | `brain.js`, `main.js` patches | coming close | stands its ground, rises at you or comes for you; turns on you in its scenes | `brinesleeper_on_high_alert` | ✅ Runtime |
| Darker music and voices | `tools/synth_dark.py`, `SOUND_OVERRIDES` | their music and sounds | the Brinesleeper's and the Shaftbreaker's new tracks and voice play | `sound_test_*` | ✅ Runtime (the sound ❔) |
| 500 and 600 health; it can be hurt | `JSON_TUNING` `_health`, `the_observer.json` `damage_sensor`, `main.js` `entityHurt` | blows | dwellers 500; the Observer 600, hurt by players only, torn apart at 60 | `dwellers_500_health`, `observer_600_health`, `observer_hurt_only_by_players`, `observer_torn_down_at_its_last_tenth` | ✅ Runtime |
| A Rift twice the size, with more in it | `rift/realm.js` (7 × 7, `PLACES`), `tools/rift_world.py` | each rift with nobody inside | 49 pieces; church, castle, observatory, Garden of Eyes, barrow field, two hamlets, watchtower, camp, once each, somewhere new each time | `rift_realm_laid_out`, `rift_realm_every_place`, `otest:riftcheck` | ✅ Runtime (the look ❔) |
| Laid out within the ticking-area limit | `realm.column`, waves | building | a player's own ticking areas untouched; all 49 placed | `build17b` (six areas of a player's own: 2 waves); `rift` (2 waves beside the test kit's, 8.9-10.2 s, ≥ 16.5 TPS); `noexp.txt` (1 wave, 8.9 s) | ✅ Runtime |
| Spacier | `isle()`, stellar soil in `ground_kind`, stardust (`rift/atmosphere.js`) | in the Rift | rocks in the air with crystals, stardust drifting | — | ❔ in a client |
| The eyeblooms are the Rift's, and follow you | `mire/eyebloom.js` `tick`/`track`, `tools/eyebloom_aim.py` (48 geometries) | a player near | 16 headings, 3 tilts, watched or not; shuts when stared at; none new in the Mire | `eyebloom_follows_you_*`, `eyebloom_looks_up_at_you`, `eyebloom_shuts_when_stared_at`, `eyebloom_opens_when_you_look_away`, `eyebloom_not_in_the_mire` | ✅ Runtime (the turning ❔ in a client) |
| The Rift's textures redrawn | `tools/rift_assets.py` | — | vanilla-like palettes and clusters, tiling | previews | ❔ in a client |
| Sound Test by creature | `ui/sounds.js` `CREATURES`, `playAll` | the Config Wheel | a page each, a playlist each, 35 tracks and 64 sounds | `sound_test_observer_*`, `sound_test_goatwalker_*`, `sound_test_shaftbreaker_*`, `sound_test_brinesleeper_*` | ✅ Runtime (the forms ❔) |

## 1.7.1: the Rift's sky; the Brinesleeper up close; fewer halls, a way down, real loot; the Hollows a little more; a deeper Shaftbreaker
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| The Rift's sky dark grey | `realm.buildSky`, block `observer:rift_sky` (light passes) | once a world, before the first realm | a ceiling, floor and walls beyond the mist, all the mist's grey; full sky light under it | `rift_sky_built`, `rift_sky_overhead`, `rift_sky_lets_the_light_through` | ✅ Runtime (the look ❔) |
| Laid out even when ticking areas are scarce | `inWaves` (asks again for 5 s; stops if none) | building | no 40 s waits; a half-built realm keeps the old record | `rift` (sky 2-4 s, realm 12-16 s) | ✅ Runtime |
| The Brinesleeper never just stays there | `__brineClose` (its mind), `__sceneClose` (its scenes), faster slip-away and withdrawal | half a second within 6 blocks | it comes for you (out of the water onto the bank in one bound) or it is gone | `brine_close_on_land_reacts`, `brine_close_in_the_water_reacts`, `brine_close_leaps_out_at_you`, `brine_close_in_a_scene_reacts` | ✅ Runtime |
| Not stuck in the water in a chase | `__leapTo` in its chase | you on the bank within 9 | it leaps out at you | `brine_close_leaps_out_at_you` | ✅ Runtime |
| Fewer halls, never for spectators | `halls.js` patches (`SPACING` 300, its caves only, one more joined on) | moving through its caves | no hall raised in front of a spectator; one in 300 blocks | — | ✅ Static |
| Its caves rarer | `STILLWATER_TARGETS` (0.45 of the lush caves) | world generation | see TEST_REPORT | `otest:cavewide` | ✅ Runtime |
| A way down from the surface | `__entrances`, `__digEntrance` | walking over land with its caves under it | a lined shaft with a ladder into the caves, a rim, candles, a sign; one in 160 blocks; never on anything built | `brine_entrance_*` | ✅ Runtime |
| Real loot in its halls | `__goodLoot` (85 % of stacks), 9-14 stacks | a hall's chests | maxed gear, max-level books, riches | — | ✅ Static |
| The Hollows a little more | the twin `shaftbreaker:the_hollows_deep` (0.6 of the deep dark: about half of it), `inHollows` patched | world generation | see TEST_REPORT | `otest:cavewide` | ✅ Runtime |
| A deeper Shaftbreaker | `tools/deepen_shaftbreaker.py`, `SOUND_OVERRIDES` | its roar, screech, jumpscare, growl, scream | its own recordings pitched down | `sound_test_shaftbreaker_sounds` | ✅ Runtime (the sound ❔) |

## 1.8.0: its true form; the Rift a nightmare; a grey sky for real; six floors; the eyebloom you carry; four Mire ruins; big but rarer biomes; starter loot; the Shaftbreaker that stood there
| Feature | Implementation | Trigger | Expected result | Test | Status |
|---|---|---|---|---|---|
| A grey sky, no blocks | `atmosphere.domeTick`, entity `observer:rift_dome` (`tools/rift_dome.py`) | every tick, each player in the Rift | a dome 96 blocks out, past the mist: all of it the mist's grey; it goes with you; only your own is seen | `rift_sky_dome_round_you`, `rift_sky_dome_follows_you`, `rift_sky_no_box`, `rift_sky_dome_gone_when_you_leave` | ✅ Runtime (the look ❔) |
| The 1.7.1 box taken down | `realm.takeSkyDown` (`fill … air replace observer:rift_sky`) | once, in a world that had it | its blocks gone, nothing else touched | `rift_sky_down_*` | ✅ Runtime |
| Its true form in the Rift | `body.spawn` (`observer:true_form`, `observer:true_on`: scale 1.25, boss bar), overlay geometry and texture (`tools/true_form.py`) | its body in the Rift | taller; torn grin, bleeding eyes, spines, horns, claws, red eyes; its name on a bar | `rift_true_form_on` | ✅ Runtime (the look ❔) |
| Blink-steps, its shape left behind | `true_form.blinkSteps`, `blink`, `afterimage` | while it charges | 3-6 blocks nearer at once; a shadow where it stood for half a second | `rift_true_blinks_toward_you`, `rift_true_its_shape_goes` | ✅ Runtime |
| In your face | `true_form.jumpscare` (on its blow; at most once in 25 s) | struck in the Rift | it right in front of you, you turned to it, its scream, a red flash and a shake, a line | `rift_true_in_your_face` | ✅ Runtime (the feel ❔) |
| Its voice, the Rift's music | `tools/synth_true_form.py`; `hush.trackFor` | in the Rift; its chase there | its own laugh, breath, roar, whispers; *the Rift* always, *its chase* when it comes | `rift_true_its_own_music`, `sound_test_true_form_*` | ✅ Runtime (the sound ❔) |
| Figures in the mist | `nightmare.figuresFor`, `watchFigures` | every half minute or so | 1-3 shapes 30-50 blocks off; gone when looked at or walked toward | `rift_true_figures_in_the_mist`, `rift_true_figure_gone_when_looked_at` | ✅ Runtime |
| Blood rain, flickers, far-off screams | `nightmare.tick` | every few minutes | the rain red for 40-70 s; black for an instant with static and a whisper; a scream or a laugh far off | `rift_true_blood_rain`, `rift_true_flicker_and_far_off` | ✅ Runtime |
| A six-floor castle | `keep_build` (piece 72 tall), loot `castle_gallery`, `castle_chapel`, `castle_throne` | the castle | gallery of eyes, blood chapel, the Observer's throne, turrets | `rift` (49 pieces laid) | ✅ Runtime |
| The eyebloom you carry | `observer:eyebloom` (block placer), `eyebloom.grow`, `planted` | break one; put it down | an Eyebloom drops; planted on ground it stands whole and watches you there; not on stone | `eyebloom_leaves_an_eyebloom`, `eyebloom_planted_stands_again`, `eyebloom_not_on_stone`, `eyebloom_planted_watches_you` | ✅ Runtime |
| Four more Mire ruins | `tools/make_structures.py` (grove, hut, effigies, mourning) | world generation in the Mire | each loads whole with its chests and journal | `ruins_*_loads_whole`, `ruins_loot_*` | ✅ Runtime |
| Big, but not everywhere | `tune_biome`, `_drop_targets`, `HOLLOWS_TARGETS`, `HOLLOWS_DEEP_TARGETS`, `STILLWATER_TARGETS` | world generation | fewer, wider stretches | `otest:miremap`, `otest:cavewide` (TEST_REPORT) | ✅ Runtime |
| Starter loot from the Goatwalker | `_starter` | his chests | supplies in every chest, a golden apple in about one in seven | `goatwalker_chests_*` | ✅ Runtime |
| The Shaftbreaker never just stands there | `__sbOrphan`, `__sbExposedTick`, `__sbLash` | one left in a saved chunk; out where it may not stalk you | taken up again; stares back; comes at you up close, held in its stare or struck; otherwise slips away | `sb_orphan_taken_up_again`, `sb_exposed_*` | ✅ Runtime |

## Performance
| Measure | Result | Test |
|---|---|---|
| Server tick rate, 180 s walking player, director active (2 encounters ran) | 20.00 mean / 19.99 min TPS — identical to the add-on-free baseline (20.00 / 19.99) | `tps.txt` with and without `--no-addon` |
| No content-log or script errors during full suite | 0 errors (final 1.3.0 run: 513/513 assertions, 102 test groups, min 19.9 TPS between tests) | `run_bds.py` summary |
