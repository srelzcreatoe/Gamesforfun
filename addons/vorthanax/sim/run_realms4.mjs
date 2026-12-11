// The Tidewake Sea and the Glowscar Wastes, v4: the towns, spire cities and wrecks are placed (towns first) and
// populated (new folk, creature guards, mechanics spots), the realm creatures spawn a few at a time and never in a
// town or an arena (the arena guard removes them there), every creature's move lands with its tell, and the realm
// mechanics work: currents (flood out / ebb home), whirlpools, air vents and air bladders in the sea; the rad meter,
// tonic, milk, shelters, acid storms and glow geysers in the wastes; and the new folk's menus and trades.
// Usage: node run_realms4.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import path from 'path';
import { fileURLToPath } from 'url';
import { setup } from './harness.mjs';
import * as ui from '@minecraft/server-ui';

const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, tide, scar } = await setup();
const { ItemStack } = mc;
const here = path.dirname(fileURLToPath(import.meta.url));
const bp = (f) => import(path.join(here, 'bp', f));
const { SITES } = await bp('lib.js');
const { META2 } = await bp('realm2_data.js');
const { SITES4, TOWNS } = await bp('realm4_sites.js');
const { zoneCount, addZone, zonesNear } = await bp('realm4_zones.js');
const { tideState, setTideClock, currentAt, openWhirlpool, whirlpools, TIDE_TICKS, CURRENTS } = await bp('tide_life.js');
const { radsOf, setRads, addRads, stormState, setStormIn, geyserState } = await bp('scar_life.js');
const { r4State } = await bp('realm4_mobs.js');
const { inArena, arenas } = await bp('arena_guard.js');
const { inSafeZone, realmMobs, setRealmSpawnLimits } = await bp('realm_spawns.js');
const plain = (s) => (s || '').replace(/§./g, '');
const has = (d, name) => d._structs.some((s) => s.id === `vorthanax:${name}`);
const order = (d, name) => d._structs.findIndex((s) => s.id === `vorthanax:${name}`);
const ents = (d, type) => d.getEntities({ type });
const TIDE = 'vorthanax:tidewake_sea', SCAR = 'vorthanax:glowscar_wastes';
const MOBS = ['reef_clacker', 'lantern_eel', 'tide_sentinel', 'gale_ray', 'glowmaw_stalker', 'sludge_bloater', 'scrap_walker', 'fission_mite'];
const hostile = (d) => d._all().filter((e) => e.families.includes('vtx_realm_hostile'));
const clearMobs = (d) => { for (const e of hostile(d)) if (e.isValid && !e.hasTag('vtx_guard')) e.remove(); };
const dmgTo = (from, id, cause) => STATS.dmg.slice(from).filter((d) => d[0] === 'minecraft:player' && (!cause || d[2] === cause)).reduce((a, d) => a + d[1], 0);
const act = (e) => e.getProperty('vorthanax:act') ?? 0;
await tickN(10);

// ------------------------------------------------------------ 1. the families: every creature is a hostile realm mob
for (const n of MOBS) {
  const f = globalThis.__FAMILIES[`vorthanax:${n}`] || [];
  if (!f.includes('vtx_realm_hostile') || !f.includes('monster')) { check(false, `${n} families ${f}`); }
}
check(MOBS.every((n) => (globalThis.__FAMILIES[`vorthanax:${n}`] || []).includes('vtx_realm_hostile')), 'all eight creatures carry the vtx_realm_hostile family');
const reg = realmMobs();
check(MOBS.every((n) => reg.some((m) => m.typeId === `vorthanax:${n}`)), `all eight are registered with the realm spawner (${reg.length} entries)`);
check(reg.find((m) => m.typeId === 'vorthanax:lantern_eel')?.water && !reg.find((m) => m.typeId === 'vorthanax:gale_ray')?.surface, 'eels swim, rays fly');

// ------------------------------------------------------------ 2. Brinewatch, the Coralspire and the Drowned Armada
const p = addPlayer('Alex', { x: 0.5, y: 65, z: -4.5 }, ow);
p.teleport({ x: 0.5, y: 65, z: -4.5 }, { dimension: tide });
const want = ['brinewatch_east', 'brinewatch_west', 'brinewatch_north', 'coralspire_nw', 'coralspire_ne', 'coralspire_sw', 'coralspire_se', 'galleon_flagship', 'galleon_escort'];
await tickN(900, () => (want.every((n) => has(tide, n)) ? false : undefined));
check(want.every((n) => has(tide, n)), `the town wards, the four Coralspire tiles and both galleons are placed (${want.filter((n) => has(tide, n)).length}/${want.length})`);
check(order(tide, 'brinewatch_north') >= 0 && order(tide, 'brinewatch_north') < order(tide, 'reef_arena_nw'), 'the town wards go down first, right after the harbor');
const loc = (d, n) => d._structs.find((s) => s.id === `vorthanax:${n}`)?.loc;
check(JSON.stringify(loc(tide, 'coralspire_se')) === JSON.stringify({ x: -320, y: 40, z: -96 }) && JSON.stringify(loc(tide, 'galleon_flagship')) === JSON.stringify(SITES4.flagship.origin),
  'the spire tiles and the flagship sit at their site corners');
const vill = ents(tide, 'minecraft:villager_v2');
for (const [role, name] of [['shipwright', 'Shipwright Odo Hask'], ['coral_singer', 'Coral-Singer Ysolde'], ['lookout', 'Lookout Teo Marrin']]) {
  const v = vill.find((x) => x.hasTag(`vtx_npc:${role}`));
  check(!!v && plain(v.nameTag) === name, `${name} lives in Brinewatch`);
}
const tguards = hostile(tide).filter((e) => e.hasTag('vtx_guard'));
check(tguards.some((e) => e.typeId === 'vorthanax:tide_sentinel') && tguards.some((e) => e.typeId === 'vorthanax:reef_clacker'),
  `the spire and the flagship post creature guards (${tguards.length}: ${[...new Set(tguards.map((e) => e.typeId.slice(10)))].join(', ')})`);
check(tguards.every((e) => e._persist), 'posted guards are persistent');
check(zoneCount(TIDE, 'vent') >= 3, `the spire's air vents are known (${zoneCount(TIDE, 'vent')})`);
const rolls = STATS.lootRolls || [];
check(rolls.includes('vorthanax/chests/sea_spire') && rolls.includes('vorthanax/chests/sea_galleon'), 'spire and galleon chests roll from their own loot tables');
check(inSafeZone(TIDE, { x: 60, y: 63, z: 0 }) && inSafeZone(TIDE, { x: -80, y: 63, z: -80 }) && !inSafeZone(TIDE, { x: -200, y: 63, z: 0 }), 'Brinewatch is a safe zone');

// ------------------------------------------------------------ 3. the spawner: a few at a time, never in town, never in the arena
clearMobs(tide);
globalThis.__seaIslands.push([-170, 170, 22, 66]);         // an island near the explorer for the clackers and sentinels
p.teleport({ x: -160.5, y: 62, z: 160.5 }, { dimension: tide });
p.isInWater = true;
p._gm = 'Creative';                                        // the creatures leave a creative explorer alone (spawns only)
let maxNear = 0;
const types = new Set();
const s0 = Object.values(STATS.spawned).reduce((a, b) => a + b, 0);
await tickN(4800, (t) => {
  if (t % 800 === 0) for (const e of hostile(tide)) if (e.hasTag('vtx_realm_mob') && types.has(e.typeId.slice(10))) e.remove();   // hunted down: room for more
  if (t % 40 !== 0) return;
  const near = hostile(tide).filter((e) => e.hasTag('vtx_realm_mob') && Math.hypot(e.location.x - p.location.x, e.location.z - p.location.z) <= 48);
  maxNear = Math.max(maxNear, near.length);
  for (const e of near) types.add(e.typeId.slice(10));
});
const spawned = hostile(tide).filter((e) => e.hasTag('vtx_realm_mob'));
console.log('   tide spawns:', [...types].join(', '), '| max near the explorer:', maxNear);
check(types.size >= 2, `several kinds of sea creature turn up (${[...types].join(', ')})`);
check(maxNear >= 1 && maxNear <= 4, `never more than 4 near one explorer (max ${maxNear})`);
check(spawned.every((e) => !inSafeZone(TIDE, e.location) && !inArena(TIDE, e.location)), 'none inside Brinewatch or the Leviathan Reef');
check(spawned.filter((e) => e.typeId === 'vorthanax:lantern_eel').every((e) => e.location.y < 62), 'eels spawn under the surface');
check(spawned.filter((e) => e.typeId === 'vorthanax:gale_ray').every((e) => e.location.y >= 62), 'rays spawn in the air, not in the water');
// a creature that wanders (or is posted) into the arena is removed; a boss summon is not
const arenaSpot = { ...SITES.reefArena.emerge };
check(inArena(TIDE, arenaSpot), `the Leviathan Reef is a guarded arena (${arenas().length} arenas)`);
const intruder = tide.spawnEntity('vorthanax:reef_clacker', arenaSpot);
intruder.addTag('vtx_guard');
const summoned = tide.spawnEntity('vorthanax:lantern_eel', { x: arenaSpot.x + 3, y: arenaSpot.y, z: arenaSpot.z });
summoned.addTag('vtx_summon');
await tickN(4);
check(!intruder.isValid, 'a clacker in the arena is removed (even a posted guard)');
check(summoned.isValid, 'a creature a boss summoned may stay');
summoned.remove();

// ------------------------------------------------------------ 4. the sea creatures' moves
p._gm = 'Survival';
setRealmSpawnLimits({ perDim: 0 }, TIDE);                  // no wandering spawns while the moves are tested one by one
clearMobs(tide);
p._hp = 20;
p.teleport({ x: -160.5, y: 58, z: 120.5 }, { dimension: tide });
p.isInWater = true;
// the eel: its lure charges, then the jolt hits swimmers only
const eel = tide.spawnEntity('vorthanax:lantern_eel', { x: -158.5, y: 57, z: 121.5 });
let d0 = STATS.dmg.length, sawZap = false;
await tickN(200, () => { if (act(eel) === 2) sawZap = true; if (sawZap && dmgTo(d0, 0, 'lightning') > 0) return false; });
check(sawZap && dmgTo(d0, 0, 'lightning') > 0, `the eel charges and jolts a swimmer (${dmgTo(d0, 0, 'lightning')} damage)`);
check((p._effects.slowness ?? 0) > 0 && STATS.pids.has('vorthanax:tw_zap_ring'), 'the jolt slows and rings out');
await tickN(40);
check(act(eel) === 0, 'the eel drops back to idle after the move');
eel.remove();
p.isInWater = false;
const eel2 = tide.spawnEntity('vorthanax:lantern_eel', { x: -158.5, y: 57, z: 121.5 });
d0 = STATS.dmg.length;
await tickN(200);
check(dmgTo(d0, 0, 'lightning') === 0, 'out of the water, the jolt never reaches you');
eel2.remove();
// the sentinel: fists up, then a ring of surf (jumping clears it)
p.teleport({ x: -170.5, y: 66, z: 170.5 }, { dimension: tide });
p._hp = 20;
const sen = tide.spawnEntity('vorthanax:tide_sentinel', { x: -168.5, y: 66, z: 170.5 });
let k0 = STATS.knock; d0 = STATS.dmg.length;
let sawSlam = false;
await tickN(240, () => { if (act(sen) === 2) sawSlam = true; if (sawSlam && dmgTo(d0) > 0) return false; });
check(sawSlam && dmgTo(d0) >= 4 && STATS.knock > k0, `the sentinel slams: ${dmgTo(d0)} damage and a knockback`);
check(STATS.pids.has('vorthanax:tw_slam_ring') && STATS.pids.has('vorthanax:tw_foam'), 'the slam throws a ring of surf and foam');
sen.remove();
// the ray: climbs, then dives in a line at you
const ray = tide.spawnEntity('vorthanax:gale_ray', { x: -170.5, y: 74, z: 178.5 });
let sawDive = false;
await tickN(200, () => { if (act(ray) === 2) sawDive = true; if (sawDive && r4State(ray)?.dive) return false; });
check(sawDive && !!r4State(ray)?.dive, 'the gale ray tucks in and dives');
await tickN(16);
check(STATS.pids.has('vorthanax:tw_ray_trail'), 'the dive leaves a trail');
ray.remove();
// the clacker: struck, it may pull into its shell (hardened)
const cl = tide.spawnEntity('vorthanax:reef_clacker', { x: -167.5, y: 66, z: 170.5 });
let guarded = false;
for (let i = 0; i < 30 && !guarded; i++) {
  cl._hp = 24;
  cl.applyDamage(1, { cause: 'entityAttack', damagingEntity: p });
  await tickN(2);
  if (act(cl) === 2 && (cl._effects.resistance ?? 0) > 0) guarded = true;
  await tickN(32);
}
check(guarded, 'a struck clacker pulls into its shell (Resistance) now and then');
check(STATS.sids.has('vorthanax.r4.reef_clacker.hurt'), 'creatures cry out when hurt (script sounds)');
cl.applyDamage(100, { cause: 'entityAttack', damagingEntity: p });
await tickN(2);
check(STATS.sids.has('vorthanax.r4.reef_clacker.death') && STATS.pids.has('vorthanax:tw_shell'), 'and on death: a death sound and a burst of shell');
// a melee hit plays the attack animation
const cl2 = tide.spawnEntity('vorthanax:reef_clacker', { x: -167.5, y: 66, z: 170.5 });
world.afterEvents.entityHitEntity.fire({ damagingEntity: cl2, hitEntity: p });
check(act(cl2) === 1, 'a creature that lands a bite plays its attack');
cl2.remove();

// ------------------------------------------------------------ 5. currents, whirlpools, vents and air bladders
setTideClock(100);                                          // flood
const w = CURRENTS[0];
const mid = w.pts[1];
p.teleport({ x: mid[0] + 0.5, y: 60, z: mid[1] + 0.5 }, { dimension: tide });
p.isInWater = true; p._vel = { x: 0, y: 0, z: 0 };
const c1 = currentAt(p.location.x, p.location.z);
check(!!c1 && c1.lane === w && c1.dir.x < -0.9, `${w.name} runs west, out from town, on the flood`);
await tickN(40);
check(p._vel.x < -0.05, `swimming in it carries you along (vx ${p._vel.x.toFixed(2)})`);
check(STATS.pids.has('vorthanax:tw_current'), 'streaks of foam show the current');
setTideClock(TIDE_TICKS + 100);                             // ebb
p._vel = { x: 0, y: 0, z: 0 };
await tickN(10);
check(p._vel.x > 0.05 && !tideState().flood, `on the ebb it carries you home (vx ${p._vel.x.toFixed(2)})`);
check(STATS.pids.has('vorthanax:tw_tide_turn'), 'the tide turning is shown (a ring on the water)');
// a boat in the current is carried too
const boat = tide.spawnEntity('minecraft:boat', { x: p.location.x, y: 62, z: p.location.z });
const getC = p.getComponent.bind(p);
p.getComponent = (c) => (c === 'minecraft:riding' ? { entityRidingOn: boat } : getC(c));
await tickN(6);
check(boat._vel.x > 0, 'a boat in the current is carried along');
p.getComponent = getC; boat.remove();
// whirlpool: pulls in, spins, throws you clear with something from the deep (never harms)
const cmds = [];
p.runCommand = (c) => { cmds.push(c); return { successCount: 1 }; };
const wp = { x: mid[0] + 0.5, z: mid[1] + 30.5 };
openWhirlpool(tide, wp);
p.teleport({ x: wp.x + 6, y: 61, z: wp.z }, { dimension: tide });
p._vel = { x: 0, y: 0, z: 0 };
d0 = STATS.dmg.length;
await tickN(6);
check(p._vel.x < -0.02 && Math.abs(p._vel.z) > 0.01, `a whirlpool pulls you in and round (v ${p._vel.x.toFixed(2)}, ${p._vel.z.toFixed(2)})`);
check(cmds.some((c) => c.includes('fog @s push vorthanax:tide_mist')), 'sea mist closes in round a whirlpool');
const it0 = (STATS.items || []).length;
p.teleport({ x: wp.x + 1, y: 61, z: wp.z }, { dimension: tide });
await tickN(4);
check((p._effects.slow_falling ?? 0) > 0 && p._vel.y > 1, 'at the eye it throws you up out of the sea, with slow falling');
check((STATS.items || []).length > it0, `and coughs up something from the deep (${(STATS.items || []).slice(it0).join(', ')})`);
check(dmgTo(d0) === 0, 'the whirlpool never hurts');
p.teleport({ x: wp.x + 60, y: 61, z: wp.z }, { dimension: tide });
await tickN(4);
check(cmds.some((c) => c.includes('fog @s remove vtx_whirl')), 'the mist lifts once you are clear');
whirlpools().length = 0;
// whirlpools open by themselves on the ebb (forced luck)
const rnd = Math.random;
p.teleport({ x: -160.5, y: 61, z: 120.5 }, { dimension: tide });
Math.random = () => 0.01;
await tickN(42);
Math.random = rnd;
check(whirlpools().length >= 1, 'on the ebb a whirlpool opens in deep water near a swimmer');
whirlpools().length = 0;
setTideClock(100);
Math.random = () => 0.01;
await tickN(42);
Math.random = rnd;
check(whirlpools().length === 0, 'never on the flood');
// a vent: a lungful of air
const v = zonesNear(TIDE, 'vent', { x: -320, y: 50, z: -96 }, 200)[0];
check(!!v, 'a vent under the spire');
p.teleport({ x: v.x + 0.5, y: v.y + 4, z: v.z + 0.5 }, { dimension: tide });
p.isInWater = true; delete p._effects.water_breathing;
await tickN(22);
check((p._effects.water_breathing ?? 0) >= 300 && STATS.pids.has('vorthanax:tw_vent') && STATS.pids.has('vorthanax:tw_breath'), 'swimming through a vent column gives Water Breathing');
// an air bladder
delete p._effects.conduit_power;
world.afterEvents.itemCompleteUse.fire({ source: p, itemStack: new ItemStack('vorthanax:air_bladder', 1), useDuration: 0 });
check((p._effects.conduit_power ?? 0) >= 1200, 'an Air Bladder gives Conduit Power');
p.isInWater = false;

// ------------------------------------------------------------ 6. the new folk of Brinewatch
const talk = async (npc, answers) => {
  ui.ANSWERS.push(...answers);
  const ev = { player: p, target: npc, cancel: false };
  world.beforeEvents.playerInteractWithEntity.fire(ev);
  await tickN(20);
  return ev;
};
const msgs = () => (p._msgs || []).map(plain);
const inv = p.getComponent('minecraft:inventory').container;
const odo = vill.find((x) => x.hasTag('vtx_npc:shipwright'));
p.teleport({ x: odo.location.x + 1, y: odo.location.y, z: odo.location.z }, { dimension: tide });
let n = ui.UI_LOG.length;
await talk(odo, ['Drowned Armada']);
check(plain(ui.UI_LOG[n]?.title).includes('Shipwright Odo Hask') && ui.UI_LOG[n].buttons.length >= 4, 'the Shipwright has his own menu');
check(msgs().at(-1).includes('Drowned Armada') && msgs().at(-1).includes(String(Math.floor(SITES4.flagship.centre.x))), `he points the way to the Armada ("${msgs().at(-1)}")`);
inv.setItem(6, new ItemStack('vorthanax:tide_scale', 6)); inv.setItem(7, new ItemStack('minecraft:nautilus_shell', 2)); inv.setItem(8, new ItemStack('minecraft:emerald', 8));
await talk(odo, ['Salvage a Heart']);
check(Object.values(inv._items).some((i) => i && i.typeId === 'minecraft:heart_of_the_sea'), 'he salvages a Heart of the Sea for Tide Scales, shells and emeralds');
const ysolde = vill.find((x) => x.hasTag('vtx_npc:coral_singer'));
n = ui.UI_LOG.length;
await talk(ysolde, ['Whirlpools and vents', 'Back', 'Farewell']);
check(plain(ui.UI_LOG[n]?.body).includes('ebb') || plain(ui.UI_LOG[n]?.body).includes('flood'), 'the Coral-Singer reads the tide');
check(ui.UI_LOG.slice(n).some((f) => plain(f.body).includes('vent')), 'and explains whirlpools and vents');
const teo = vill.find((x) => x.hasTag('vtx_npc:lookout'));
await talk(teo, ['Coralspire']);
check(msgs().at(-1).includes('Coralspire'), 'the Lookout points to the Coralspire');

// ------------------------------------------------------------ 7. Last Light, the Reactor Spire and the Iron Behemoth
p.teleport({ x: 0.5, y: 71, z: -0.5 }, { dimension: scar });
const wantS = ['lastlight_east', 'lastlight_west', 'lastlight_north', 'reactor_spire_nw', 'reactor_spire_ne', 'reactor_spire_sw', 'reactor_spire_se', 'crawler_wreck'];
await tickN(900, () => (wantS.every((x) => has(scar, x)) ? false : undefined));
check(wantS.every((x) => has(scar, x)), `the three wards, the four Reactor Spire tiles and the crawler wreck are placed (${wantS.filter((x) => has(scar, x)).length}/${wantS.length})`);
check(order(scar, 'lastlight_north') < order(scar, 'ground_zero_nw'), 'the wards go down before the crater');
const svill = ents(scar, 'minecraft:villager_v2');
for (const [role, name] of [['medic', 'Medic Ilsa Brann'], ['scrapwright', 'Scrapwright Dov Kettle'], ['stormwatch', 'Stormwatcher Ama Reyes']]) {
  check(svill.some((x) => x.hasTag(`vtx_npc:${role}`) && plain(x.nameTag) === name), `${name} lives in Last Light`);
}
check(zoneCount(SCAR, 'hot') >= 3 && zoneCount(SCAR, 'geyser') >= 2 && zoneCount(SCAR, 'shelter') >= 1,
  `hot spots, geysers and the shower tent are known (${zoneCount(SCAR, 'hot')}/${zoneCount(SCAR, 'geyser')}/${zoneCount(SCAR, 'shelter')})`);
const sguards = hostile(scar).filter((e) => e.hasTag('vtx_guard'));
check(new Set(sguards.map((e) => e.typeId)).size >= 3, `the spire and the wreck post creature guards (${[...new Set(sguards.map((e) => e.typeId.slice(10)))].join(', ')})`);

// ------------------------------------------------------------ 8. the rad meter
setRealmSpawnLimits({ perDim: 0 }, SCAR);
clearMobs(scar);
for (const e of sguards) if (e.isValid) e.remove();
const bars = [];
p.onScreenDisplay.setActionBar = (t) => bars.push(plain(t));
const HX = 600.5, HZ = 600.5;
p.teleport({ x: HX, y: 71, z: HZ }, { dimension: scar });
setRads(p, 0);
addZone(SCAR, 'hot', 600, 71, 600, 10);
await tickN(200);
const r1 = radsOf(p);
check(r1 >= 25 && r1 <= 60, `standing in a hot spot the meter climbs steadily (${r1.toFixed(1)} after 10 s)`);
check(bars.some((b) => b.startsWith('RADS') && b.includes('hot zone')), `the meter shows on the action bar ("${bars.at(-1)}")`);
check(STATS.sids.has('vorthanax.r4.geiger'), 'the geiger counter ticks');
await tickN(400);
check(radsOf(p) >= 85 && (p._effects.weakness ?? 0) > 0 && (p._effects.hunger ?? 0) > 0, `40+ weakens, 65+ starves (${radsOf(p).toFixed(0)})`);
check((p._effects.poison ?? 0) > 0 && p._hp > 0, '85+ pulses poison, and it never kills');
// the tonic: cleared, and half of what follows
world.afterEvents.itemCompleteUse.fire({ source: p, itemStack: new ItemStack('vorthanax:antirad_tonic', 1), useDuration: 32 });
check(radsOf(p) === 0 && STATS.pids.has('vorthanax:sc_tonic'), 'an Antirad Tonic clears the meter');
check(Math.abs(addRads(p, 10) - 5) < 0.01, 'and halves what you take for a while');
setRads(p, 60);
world.afterEvents.itemCompleteUse.fire({ source: p, itemStack: new ItemStack('minecraft:milk_bucket', 1), useDuration: 32 });
check(radsOf(p) === 30, 'milk halves it');
// out of the hot spot it drains: slowly in the open, fast in a shelter, faster in town than outside
p.teleport({ x: 700.5, y: 71, z: 700.5 }, { dimension: scar });
setRads(p, 50);
await tickN(200);
const open = 50 - radsOf(p);
addZone(SCAR, 'shelter', 700, 71, 700, 5);
setRads(p, 50);
await tickN(200);
const shel = 50 - radsOf(p);
check(open > 2 && open < 10 && shel > 40, `rads drain slowly in the open (${open.toFixed(1)} in 10 s), fast in a shelter (${shel.toFixed(1)})`);
check(STATS.pids.has('vorthanax:sc_decon'), 'the shower tent steams');
p.teleport({ x: 0.5, y: 71, z: -40.5 }, { dimension: scar });
setRads(p, 50);
await tickN(200);
check(50 - radsOf(p) > open * 2, `faster inside Last Light (${(50 - radsOf(p)).toFixed(1)})`);
setRads(p, 70);
world.afterEvents.entityDie.fire({ deadEntity: p, damageSource: { cause: 'none' } }, 'minecraft:player');
check(radsOf(p) === 0, 'dying clears the meter');

// ------------------------------------------------------------ 9. acid storms
p.teleport({ x: 700.5, y: 71, z: 700.5 }, { dimension: scar });
const q = addPlayer('Sam', { x: 720.5, y: 71, z: 700.5 }, scar);
q.runCommand = (c) => { cmds.push(c); return { successCount: 1 }; };
scar._blocks.set('720,76,700', 'minecraft:stone');           // Sam stands under a roof
setRads(p, 0); setRads(q, 0);
const titles0 = STATS.titles.length;
setStormIn(500);
await tickN(140);
check(stormState().phase === 'warning' && STATS.titles.length > titles0, 'a storm gives a warning first');
await tickN(400);
check(stormState().phase === 'storm', 'then the acid storm breaks');
check(cmds.some((c) => c.includes('fog @s push vorthanax:acid_storm')), 'the sky turns sickly green (storm fog)');
await tickN(300);
check(radsOf(p) > 10 && radsOf(q) === 0, `out in the open the rads climb (${radsOf(p).toFixed(1)}); under a roof they don't (${radsOf(q).toFixed(1)})`);
check(STATS.pids.has('vorthanax:sc_acid_rain') && STATS.sids.has('vorthanax.r4.acid_rain'), 'acid rain falls and hisses');
// the arena is spared
const gz = SITES.groundZero.emerge;
p.teleport({ x: gz.x + 0.5, y: 71, z: gz.z + 0.5 }, { dimension: scar });
setRads(p, 0);
await tickN(100);
check(inArena(SCAR, p.location) && radsOf(p) === 0, 'no acid rain counts inside the Ground Zero arena');
await tickN(1900, () => (stormState().phase === 'storm' ? undefined : false));
await tickN(30);
check(stormState().phase === 'calm' && cmds.some((c) => c.includes('fog @s remove vtx_storm')), 'the storm passes and the sky clears');
q.remove();

// ------------------------------------------------------------ 10. glow geysers
const G = { x: 800, y: 69, z: 800 };
addZone(SCAR, 'geyser', G.x, G.y, G.z);
p.teleport({ x: G.x + 0.5, y: 70, z: G.z + 0.5 }, { dimension: scar });
setRads(p, 0); delete p._effects.slow_falling;
await tickN(4);
const gs = geyserState(G);
check(!!gs && gs.phase === 'idle', 'a geyser near the player starts quiet');
gs.until = 0;
let warned = false, launched = false;
k0 = STATS.knock;
await tickN(160, () => { if (gs.phase === 'warn') warned = true; if ((p._effects.slow_falling ?? 0) > 0) { launched = true; return false; } });
check(warned && STATS.pids.has('vorthanax:sc_geyser_warn'), 'it rumbles and sparks before it blows');
check(launched && STATS.knock > k0 && p._vel.y > 1.5 && radsOf(p) > 0, `the eruption throws you skyward with slow falling (vy ${p._vel.y.toFixed(1)})`);
check(STATS.pids.has('vorthanax:sc_geyser') && STATS.pids.has('vorthanax:sc_geyser_ring'), 'a column of glowing steam and a shock ring');

// ------------------------------------------------------------ 11. the wasteland creatures' moves
p.teleport({ x: 900.5, y: 71, z: 900.5 }, { dimension: scar });
p._vel = { x: 0, y: 0, z: 0 };
p._hp = 20;
setRads(p, 0);
// stalker: growl, pounce, radioactive bite
const st = scar.spawnEntity('vorthanax:glowmaw_stalker', { x: 906.5, y: 71, z: 900.5 });
d0 = STATS.dmg.length;
let pounced = false;
// (the mock has no gravity for mobs: the leap is kept level so it can land)
await tickN(240, () => { if (st._vel.y > 0) st._vel.y = 0; if (act(st) === 2) pounced = true; if (pounced && dmgTo(d0) > 0) return false; });
check(pounced && dmgTo(d0) >= 5 && radsOf(p) >= 8, `the stalker growls and pounces (${dmgTo(d0)} damage, ${radsOf(p).toFixed(0)} rads)`);
check(STATS.sids.has('vorthanax.r4.glowmaw_stalker.growl') && STATS.pids.has('vorthanax:sc_pounce_trail'), 'with a growl and a glowing trail');
st.remove();
world.afterEvents.entityHitEntity.fire({ damagingEntity: scar.spawnEntity('vorthanax:fission_mite', { x: 901, y: 71, z: 901 }), hitEntity: p });
// bloater: swells (a long, loud tell), bursts in gas that lingers
setRads(p, 0); delete p._effects.poison;
const bl = scar.spawnEntity('vorthanax:sludge_bloater', { x: 903.5, y: 71, z: 900.5 });
let swelled = 0, burst = false;
await tickN(240, () => { if (act(bl) === 2) swelled++; if (act(bl) === 3) { burst = true; return false; } });
check(swelled >= 25, `the bloater swells for a long tell first (${swelled} ticks)`);
check(burst && (p._effects.poison ?? 0) > 0 && radsOf(p) >= 10 && STATS.pids.has('vorthanax:sc_gas_puff'), `then bursts in toxic gas (${radsOf(p).toFixed(0)} rads)`);
const rAfter = radsOf(p);
await tickN(60);
check(radsOf(p) > rAfter, 'the gas lingers');
bl.applyDamage(100, { cause: 'entityAttack', damagingEntity: p });
await tickN(2);
check(STATS.pids.has('vorthanax:sc_acid_pool'), 'a dead bloater leaves an acid pool');
// walker: lamp locks, three rivets go where you stood
await tickN(130);
p._hp = 20;
const wk = scar.spawnEntity('vorthanax:scrap_walker', { x: 900.5, y: 71, z: 912.5 });
wk.setRotation({ x: 0, y: 180 });
d0 = STATS.dmg.length;
let volley = false;
await tickN(260, () => { if (act(wk) === 2) volley = true; if (volley && act(wk) === 0) return false; });
const hits = STATS.dmg.slice(d0).filter((d) => d[0] === 'minecraft:player' && d[2] === 'projectile').length;
check(volley && hits === 3, `standing still, all three rivets hit (${hits})`);
check(STATS.sids.has('vorthanax.r4.scrap_walker.lock') && STATS.pids.has('vorthanax:sc_rivet') && STATS.pids.has('vorthanax:sc_muzzle'), 'the lamp locks on, then muzzle flashes and rivets');
// keep moving: lock on, then step aside before the rivets fly
d0 = STATS.dmg.length;
const st0 = r4State(wk);
st0.cd = 0;
let moved = false;
await tickN(200, () => {
  if (!moved && act(wk) === 2) { moved = true; system.runTimeout(() => p.teleport({ x: p.location.x + 4, y: 71, z: p.location.z }, { dimension: scar }), 13); }
  if (moved && act(wk) === 0) return false;
});
const hits2 = STATS.dmg.slice(d0).filter((d) => d[0] === 'minecraft:player' && d[2] === 'projectile').length;
check(moved && hits2 === 0, `stepping aside after the lock dodges the volley (${hits2} hits)`);
wk.remove();
// mites: they pop when they die
setRads(p, 0);
const mite = scar.spawnEntity('vorthanax:fission_mite', { x: 902.5, y: 71, z: 900.5 });
mite.applyDamage(100, { cause: 'entityAttack', damagingEntity: p });
await tickN(2);
check(radsOf(p) >= 5 && STATS.pids.has('vorthanax:sc_mite_pop'), 'a dying mite pops in a flash of radiation');
// none in the Ground Zero arena
const gzMob = scar.spawnEntity('vorthanax:glowmaw_stalker', { x: gz.x, y: 71, z: gz.z });
gzMob.addTag('vtx_guard');
await tickN(4);
check(!gzMob.isValid, 'a stalker in the Ground Zero arena is removed');
clearMobs(scar);

// ------------------------------------------------------------ 12. spawns in the wastes stay out of Last Light
p.teleport({ x: 0.5, y: 71, z: 150.5 }, { dimension: scar });
setRealmSpawnLimits({ perDim: 16 }, SCAR);
p._gm = 'Creative';
const types2 = new Set();
await tickN(4800, (t) => {
  if (t % 800 === 0) for (const e of hostile(scar)) if (e.hasTag('vtx_realm_mob')) e.remove();                            // hunted down: room for more
  if (t % 40 === 0) for (const e of hostile(scar)) if (e.hasTag('vtx_realm_mob')) types2.add(e.typeId.slice(10));
});
const sp2 = hostile(scar).filter((e) => e.hasTag('vtx_realm_mob'));
console.log('   scar spawns:', [...types2].join(', '));
check(types2.size >= 2, `the wastes' creatures turn up (${[...types2].join(', ')})`);
check(sp2.every((e) => !inSafeZone(SCAR, e.location) && !inArena(SCAR, e.location)), 'none inside Last Light or Ground Zero');
check(sp2.length <= 16, `a realm never holds more than its cap (${sp2.length})`);
p._gm = 'Survival';
clearMobs(scar);

// ------------------------------------------------------------ 13. the folk of Last Light
const ilsa = svill.find((x) => x.hasTag('vtx_npc:medic'));
p.teleport({ x: ilsa.location.x + 1, y: ilsa.location.y, z: ilsa.location.z }, { dimension: scar });
setRads(p, 47);
n = ui.UI_LOG.length;
await talk(ilsa, []);
check(/carrying \d+ rads/.test(plain(ui.UI_LOG[n]?.body)) && plain(ui.UI_LOG[n]?.body).includes('Raised'), `the Medic reads your rads ("${plain(ui.UI_LOG[n]?.body).split('\n')[2]}")`);
inv.setItem(9, new ItemStack('minecraft:emerald', 1));
await talk(ilsa, ['Decontaminate']);
check(radsOf(p) === 0, 'and decontaminates you for an emerald');
inv.setItem(10, new ItemStack('minecraft:emerald', 3)); inv.setItem(11, new ItemStack('vorthanax:glow_gland', 1));
await talk(ilsa, ['Antirad Tonic']);
check(Object.values(inv._items).some((i) => i && i.typeId === 'vorthanax:antirad_tonic'), 'she sells Antirad Tonics');
const dov = svill.find((x) => x.hasTag('vtx_npc:scrapwright'));
await talk(dov, ['Iron Behemoth']);
check(msgs().at(-1).includes('Iron Behemoth'), 'the Scrapwright points to the wreck');
inv.setItem(12, new ItemStack('minecraft:netherite_scrap', 2)); inv.setItem(13, new ItemStack('minecraft:gold_ingot', 4)); inv.setItem(14, new ItemStack('minecraft:copper_ingot', 8));
await talk(dov, ['Netherite']);
check(Object.values(inv._items).some((i) => i && i.typeId === 'minecraft:netherite_ingot'), 'and fuses netherite scrap into an ingot');
const ama = svill.find((x) => x.hasTag('vtx_npc:stormwatch'));
n = ui.UI_LOG.length;
await talk(ama, []);
check(/storm/i.test(plain(ui.UI_LOG[n]?.body)), 'the Stormwatcher gives the storm report');

// ------------------------------------------------------------ 14. the codex knows it all
const { codexChapters, pageText } = await bp('codex.js');
const ch = codexChapters();
const page = (id) => ch.flatMap((c) => c.pages).find((x) => x.id === id);
check(['creatures', 'hazards'].every((id) => ch.some((c) => c.id === id && c.pages.length >= 2)), 'the codex has Realm Creatures and Realm Hazards chapters');
check(plain(pageText(page('realms:tide'), p)).includes('Coralspire') && plain(pageText(page('realms:tide'), p)).includes('Drowned Armada'), 'the Tidewake page lists the Coralspire and the Armada');
check(plain(pageText(page('realms:scar'), p)).includes('Reactor Spire') && plain(pageText(page('realms:scar'), p)).includes('Iron Behemoth'), 'the Glowscar page lists the Reactor Spire and the Iron Behemoth');
check(['hazards:tides', 'hazards:whirl', 'hazards:rads', 'hazards:storms', 'creatures:tide', 'creatures:scar', 'folk:odo', 'folk:ilsa'].every((id) => pageText(page(id), p).length > 100),
  'every new page has its text');
report();
