// The Shattered Rift's and the Ember Abyss's bigger lands (realm3.js, rift_life.js, abyss_life.js):
// the arrival rings, the villages (folk, menus, trades, upkeep, wards), the lazy far sites, the scatter isles,
// chests rolled from loot tables that exist, the realm creatures (spawned by the rules, never in arenas or towns,
// each one's trick), ender currents, updrafts, drift fields, geysers and catapults, obsidian bridges, the ash
// storm with its heat, the lava's mercy, and the codex pages.
// Usage: node run_realms3.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { setup } from './harness.mjs';
import * as ui from '@minecraft/server-ui';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'out', 'Vorthanax_BP');
// our creatures' families, from their behaviour files (the mock only knows the bosses'); set before setup() so
// the very first spawn event already sees them
const FAM = {};
for (const f of fs.readdirSync(path.join(OUT, 'entities')).filter((n) => n.startsWith('vorthanax_rl_'))) {
  const E = JSON.parse(fs.readFileSync(path.join(OUT, 'entities', f), 'utf8'))['minecraft:entity'];
  FAM[E.description.identifier] = E.components['minecraft:type_family'].family;
}
const mc0 = await import('@minecraft/server');
Object.defineProperty(mc0.Entity.prototype, 'families', { configurable: true,
  set(v) { this._fam = FAM[this.typeId] ?? v; }, get() { return this._fam; } });

const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, rift, abyss } = await setup();
const { ItemStack } = mc;
const bp = (f) => import(path.join(here, 'bp', f));
const { SITES } = await bp('lib.js');
const { STRUCTS3, SITES3, META3, SCATTER3 } = await bp('realm3_data.js');
const R3 = await bp('realm3.js');
const RL = await bp('rift_life.js');
const AL = await bp('abyss_life.js');
const { evictedCount, inArena } = await bp('arena_guard.js');
const { inSafeZone, LIMITS } = await bp('realm_spawns.js');
const { codexChapters, pageText } = await bp('codex.js');
Object.assign(globalThis.__STRUCTS, STRUCTS3);
const plain = (s) => (s || '').replace(/§./g, '');
const msgs = (p) => (p._msgs || []).map(plain);
const has = (d, name) => d._structs.some((s) => s.id === `vorthanax:${name}`);
const at = (d, name) => d._structs.find((s) => s.id === `vorthanax:${name}`)?.loc;
const ents = (d) => [...d._ents.values()].filter((e) => e._valid);
const tagged = (d, t) => ents(d).filter((e) => e._tags.has(t));
const P3 = (a) => ({ x: a[0], y: a[1], z: a[2] });
const hd = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const S3 = Object.fromEntries(Object.values(SITES3).flat().map((s) => [s.id, s]));
const lootDir = path.join(OUT, 'loot_tables');

// ---- mock extras: test zones of open air / vents / lava
const DimProto = Object.getPrototypeOf(rift);
/** zones: [{ x0, x1, y0, y1, z0, z1, f: (x, y, z) -> type | undefined (undefined = air) }] checked after set blocks */
const zones = new Map([[rift, []], [abyss, []]]);
for (const d of [rift, abyss]) {
  const orig = d._solid.bind(d);
  d._solid = (loc) => {
    const k = `${Math.floor(loc.x)},${Math.floor(loc.y)},${Math.floor(loc.z)}`;
    if (d._blocks.has(k)) return d._blocks.get(k);
    for (const Z of zones.get(d)) {
      const x = Math.floor(loc.x), y = Math.floor(loc.y), z = Math.floor(loc.z);
      if (x >= Z.x0 && x <= Z.x1 && y >= Z.y0 && y <= Z.y1 && z >= Z.z0 && z <= Z.z1) return Z.f(x, y, z) ?? 'minecraft:air';
    }
    return orig(loc);
  };
}
/** an open-air shaft over a vent pad (stand level y) of `type`, up to y + h */
const pad = (d, c, type, h = 60) => zones.get(d).push({ x0: c.x - 4, x1: c.x + 4, y0: c.y - 1, y1: c.y + h, z0: c.z - 4, z1: c.z + 4,
  f: (x, y, z) => (y === c.y - 1 ? (Math.abs(x - c.x) <= 1 && Math.abs(z - c.z) <= 1 ? type : 'vorthanax:voidstone') : undefined) });
// scatter isles: a chest and (on the drift isle) drift crystals inside the box, where the hook will look for them
const place0 = world.structureManager.place.bind(world.structureManager);
world.structureManager.place = (id, dim, loc, o) => {
  place0(id, dim, loc, o);
  const n = id.split(':')[1];
  const realm = dim === rift ? 'rift' : dim === abyss ? 'abyss' : undefined;
  if (!realm || !SCATTER3[realm].isles.includes(n)) return;
  const s = STRUCTS3[n];
  const c = { x: loc.x + Math.floor(s[0] / 2), y: loc.y + Math.floor(s[1] / 2), z: loc.z + Math.floor(s[2] / 2) };
  if (SCATTER3[realm].chests[n]) dim._blocks.set(`${c.x},${c.y},${c.z}`, 'minecraft:chest');
  if (n === 'rift_isle_7') for (const dx of [0, 1, 2]) dim._blocks.set(`${c.x + dx},${c.y + 1},${c.z}`, 'vorthanax:drift_crystal');
};
const cmds = [];
const watchCmds = (p) => { const r = p.runCommand.bind(p); p.runCommand = (c) => { cmds.push(c); return r(c); }; };
await tickN(10);

// ============================================================ 1. the Rift: arrival ring, Veilhaven, lazy far sites
const p = addPlayer('Alex', { x: 0.5, y: 81, z: 3.5 }, rift);
watchCmds(p);
const ring = SITES3.rift.find((s) => s.id === 'rift_arrival').tiles;
await tickN(400, () => (ring.every(([n]) => has(rift, n)) && S3.veilhaven.tiles.every(([n]) => has(rift, n)) ? false : undefined));
check(has(rift, 'rift_arrival') && ring.every(([n, o]) => JSON.stringify(at(rift, n)) === JSON.stringify(P3(o))),
  `the arrival plaza and its ${ring.length}-tile ring are placed at their origins`);
const ringFirst = rift._structs.findIndex((s) => s.id === 'vorthanax:rift_throne_nw');
check(ringFirst < 0 || ring.every(([n]) => rift._structs.findIndex((s) => s.id === `vorthanax:${n}`) < ringFirst), 'the ring goes down before the Throne tiles');
check(S3.veilhaven.tiles.every(([n]) => has(rift, n)), 'Veilhaven (244 blocks out) is built while the player is at the arrival');
check(!has(rift, 'spirehold_nw') && !has(rift, 'rift_galleon_bow'), 'Spirehold and the Galleon wait until someone comes near');
check(Object.values(STRUCTS3).every((s) => s[0] <= 64 && s[2] <= 64), `every one of the ${Object.keys(STRUCTS3).length} new tiles is at most 64 wide`);
const rolls = () => STATS.lootRolls || [];
check(rolls().includes('vorthanax/chests/rift_village'), 'Veilhaven\'s chests rolled from rift_village');
const veil = S3.veilhaven, VC = P3(veil.centre);
const want = veil.tiles.flatMap(([n]) => META3[n]?.folk ?? []);
const folk = tagged(rift, 'vtx_home:veilhaven');
check(folk.length === want.length && want.length >= 8, `${folk.length} Riftkin live in Veilhaven (want ${want.length})`);
const elder = folk.find((e) => e._tags.has('vtx_folk:rift_elder'));
check(!!elder && plain(elder.nameTag) === 'Elder Ilvaen' && elder._lastEvent === 'vorthanax:variant_elder' && elder.typeId === 'vorthanax:riftkin',
  'Elder Ilvaen wears the elder\'s robes');
check(folk.every((e) => e._tags.has('vtx_resident') && e.families.includes('vtx_folk') && !e.families.includes('vtx_realm_hostile')), 'the folk are residents, not hostile');
check(inSafeZone(rift.id, VC) && inSafeZone(rift.id, SITES.riftArrival.spot) && !inSafeZone(rift.id, { x: 0, y: 80, z: 60 }),
  'Veilhaven and the arrival plaza are spawn-safe; the open isles are not');

// ============================================================ 2. talking and trading with the Riftkin
const inv = p.getComponent('minecraft:inventory').container;
const items = () => Object.values(inv._items);
const talk = async (npc, answers) => {
  ui.ANSWERS.push(...answers);
  const ev = { player: p, target: npc, cancel: false };
  world.beforeEvents.playerInteractWithEntity.fire(ev);
  await tickN(20);
  return ev;
};
p.teleport({ x: elder.location.x + 1, y: elder.location.y, z: elder.location.z }, { dimension: rift });
let n = ui.UI_LOG.length;
const ev = await talk(elder, ['Spirehold']);
check(ev.cancel === true && plain(ui.UI_LOG[n]?.title).includes('Elder Ilvaen') && ui.UI_LOG[n].title.startsWith('vtxui'), 'the Elder opens her own styled menu');
check(elder._props['vorthanax:act'] === 1 || STATS.sids?.has('vorthanax.riftkin'), 'she gestures and speaks (talk animation / voice)');
check(msgs(p).some((m) => m.includes('Spirehold') && m.includes(`${S3.spirehold.centre[0]}`)), `she points the way to Spirehold ("${msgs(p).at(-1)}")`);
await talk(elder, ['Ward Charm']);
check(msgs(p).at(-1).includes('still need') && msgs(p).at(-1).includes('Obelith Eye'), 'no Ward Charm without Obelith Eyes and Rift Shards');
inv.setItem(3, new ItemStack('vorthanax:obelith_eye', 3));
inv.setItem(4, new ItemStack('vorthanax:rift_shard', 40));
await talk(elder, ['Ward Charm']);
check(items().some((i) => i.typeId === 'minecraft:totem_of_undying') && items().find((i) => i.typeId === 'vorthanax:obelith_eye')?.amount === 1
  && items().find((i) => i.typeId === 'vorthanax:rift_shard')?.amount === 24, 'the Ward Charm costs exactly 2 eyes + 16 shards');
const keeper = folk.find((e) => e._tags.has('vtx_folk:rift_lanternkeeper'));
await talk(keeper, ['Updraft Vent']);
check(items().some((i) => i.typeId === 'vorthanax:updraft_vent'), 'the Lanternkeeper sells an Updraft Vent');
const weaver = folk.find((e) => e._tags.has('vtx_folk:rift_weaver'));
n = ui.UI_LOG.length;
await talk(weaver, ['Walking the Rift', 'Back', 'Farewell']);
check(ui.UI_LOG.slice(n).length === 3 && plain(ui.UI_LOG[n + 1]?.body).includes('current gate'), 'the Weaver shares advice; Back returns to her menu');

// ============================================================ 3. folk upkeep and the ward
const lost = folk.find((e) => e._tags.has('vtx_folk:rift_weaver'));
lost.remove();
const wanderer = folk.find((e) => e._tags.has('vtx_folk:riftkin') && e._valid);
wanderer.teleport({ x: VC.x + 90, y: VC.y - 30, z: VC.z }, {});
p.teleport({ x: VC.x + 2, y: VC.y, z: VC.z + 2 }, { dimension: rift });
await tickN(420);
check(hd(wanderer.location, VC) < 40, 'a Riftkin who wandered off (or fell) is sent home');
const weavers = tagged(rift, 'vtx_folk:rift_weaver');
check(weavers.length === 1 && plain(weavers[0].nameTag) === 'Weaver Oss', 'a lost Weaver is replaced once the town has been short three censuses');
const intruder = rift.spawnEntity('vorthanax:blinkhound', { x: VC.x + 3, y: VC.y, z: VC.z });
await tickN(60);
check(!intruder._valid, 'a Blinkhound that wanders deep into Veilhaven is unmade by the ward');

// ============================================================ 4. the realm creatures: spawning by the rules
const RIFT_T = RL.RIFT_MOBS, ABYSS_T = AL.ABYSS_MOBS;
check(RL.RIFT_SPAWNS.length === 4 && AL.ABYSS_SPAWNS.length === 4, 'four creatures registered for each realm');
check([...RIFT_T, ...ABYSS_T].every((t) => FAM[t]?.includes('vtx_realm_hostile') && FAM[t]?.includes('monster')), 'every creature carries vtx_realm_hostile');
// the spawner, with the player out on the open isles
const sp0 = { ...STATS.spawned };
const weights = [];
p.teleport({ x: 6, y: 81, z: 50 }, { dimension: rift });
await tickN(3000, (t) => { if (t % 80 === 3) weights.push(RL.RIFT_SPAWNS.map((m) => m.weight).join(',')); });
const spawned = RIFT_T.map((t) => (STATS.spawned[t] || 0) - (sp0[t] || 0));
console.log('   rift spawns in 150 s:', RIFT_T.map((t, i) => `${t.split(':')[1]} ${spawned[i]}`).join(', '));
const total = spawned.reduce((a, b) => a + b, 0);
check(total >= 1 && total <= 24, `creatures came, but not in floods (${total} in 150 s with one player)`);
check(weights.some((w) => w.startsWith('0')) && weights.some((w) => !w.startsWith('0')), 'the tempo leaves quiet spells between spawn tries');
const alive = ents(rift).filter((e) => RIFT_T.includes(e.typeId) && e._tags.has('vtx_realm_mob'));
check(alive.filter((e) => hd(e.location, p.location) <= 48).length <= LIMITS.perPlayer, `never more than ${LIMITS.perPlayer} around the player (${alive.length} alive)`);
check(alive.every((e) => !inSafeZone(rift.id, e.location) && !inArena(rift.id, e.location)), 'none spawned in a town, on the plaza or in an arena');
// arenas: a creature that strays into the Throne is cleared; the boss, the folk and parts stay
const TA = SITES.riftThrone.altar;
const stray = rift.spawnEntity('vorthanax:shardback', { x: TA.x + 4, y: TA.y + 1, z: TA.z });
const boss = rift.spawnEntity('vorthanax:ender_hydra', { x: TA.x, y: TA.y + 1, z: TA.z });
const kin = rift.spawnEntity('vorthanax:riftkin', { x: TA.x - 4, y: TA.y + 1, z: TA.z });
const ev0 = evictedCount();
p.teleport({ x: TA.x + 10, y: TA.y + 1, z: TA.z }, { dimension: rift });
await tickN(50);
check(!stray._valid && evictedCount() > ev0, 'a Shardback that strays into the Throne is cleared by the arena guard');
check(boss._valid && kin._valid, 'the Hydra and a Riftkin in the arena are left alone');
boss.remove(); kin.remove();

// ============================================================ 5. the creatures' tricks (high in open sky over a test floor)
// (the spawner is quiet from here on, so only the creatures a test puts down are around)
LIMITS.perPlayer = 0;
for (const e of ents(rift)) if (e._tags.has('vtx_realm_mob')) e.remove();
const SKY = { x: 600, y: 200, z: 600 };
zones.get(rift).push({ x0: 560, x1: 640, y0: 199, y1: 199, z0: 560, z1: 640, f: () => 'vorthanax:voidstone' });
zones.get(abyss).push({ x0: 560, x1: 640, y0: 199, y1: 199, z0: 560, z1: 640, f: () => 'vorthanax:basalt' });
const hits = (type) => STATS.dmg.filter((d) => d[0] === 'minecraft:player' && STATS.__ids?.[d[3]] === type).length;
STATS.__ids = {};
world.afterEvents.entitySpawn.subscribe(({ entity }) => { STATS.__ids[entity.id] = entity.typeId; });
const trial = async (d, type, off, ticks, extra) => {
  p.teleport({ ...SKY }, { dimension: d });
  p._hp = 20;
  const e = d.spawnEntity(type, { x: SKY.x + off.x, y: SKY.y + off.y, z: SKY.z + off.z });
  STATS.__ids[e.id] = type;
  if (extra) extra(e);
  await tickN(ticks);
  const r = { e, n: hits(type) };
  if (e._valid) e.remove();
  return r;
};
let r = await trial(rift, 'vorthanax:shardback', { x: 8, y: 0, z: 0 }, 200);
check(r.n > 0 && (STATS.pids?.has('vorthanax:rl_shard')), `the Shardback throws its back-shards (${r.n} hits)`);
const before = { x: SKY.x + 11, z: SKY.z };
r = await trial(rift, 'vorthanax:blinkhound', { x: 11, y: 0, z: 0 }, 200);
check(hd(r.e.location, before) > 4 && hd(r.e.location, p.location) < 4 && STATS.sids?.has('vorthanax.blink'), 'the Blinkhound blinks in behind its prey');
r = await trial(rift, 'vorthanax:obelith', { x: 12, y: 1, z: 0 }, 200);
check(r.n > 0 && p._effects.slowness > 0, `the Obelith's void bolt hits and slows (${r.n} hits)`);
r = await trial(rift, 'vorthanax:driftray', { x: 6, y: 3, z: 0 }, 120);
check(r.n === 0, 'a Driftray leaves you alone...');
r = await trial(rift, 'vorthanax:driftray', { x: 6, y: 3, z: 0 }, 200, (e) => e.applyDamage(1, { cause: 'entityAttack', damagingEntity: p }));
check(r.n > 0, '...until you strike it: then it dives at you');
r = await trial(abyss, 'vorthanax:slagback', { x: 2.5, y: 0, z: 0 }, 200);
check(r.n > 0 && STATS.sids?.has('vorthanax.slag_slam'), `the Slagback slams the ground (${r.n} hits)`);
r = await trial(abyss, 'vorthanax:scorch_skink', { x: 8, y: 0, z: 0 }, 200);
check(r.n > 0 && STATS.pids?.has('vorthanax:rl_spit'), `the Scorch Skink spits fire (${r.n} hits)`);
r = await trial(abyss, 'vorthanax:pyremoth', { x: 2, y: 4, z: 0 }, 260);
check(r.n > 0 && STATS.sids?.has('vorthanax.moth_bomb'), `the Pyremoth's dust bomb bursts on you (${r.n} hits)`);
const shade = abyss.spawnEntity('vorthanax:ash_shade', { x: SKY.x + 1, y: SKY.y, z: SKY.z });
AL.startStorm();
const h0 = AL.heatOf(p);
world.afterEvents.entityHurt.fire({ hurtEntity: p, damage: 2, damageSource: { cause: 'entityAttack', damagingEntity: shade } }, 'minecraft:player');
check(AL.heatOf(p) >= h0 + 20, 'an Ash Shade\'s touch heats you up');
AL.endStorm();
await tickN(20);
check(!shade._valid, 'when the storm passes, the Ash Shades crumble');
const dying = rift.spawnEntity('vorthanax:shardback', { x: SKY.x, y: SKY.y, z: SKY.z + 30 });
dying.kill();
check(STATS.sids?.has('vorthanax.shardback_death') && STATS.pids?.has('vorthanax:rl_rift_pixels'), 'a dying creature bursts into realm-coloured pixels with its own death cry');

// ============================================================ 6. loot tables resolve
const tables = new Set([...Object.values(META3).flatMap((m) => (m.chests ?? []).map((c) => c[3])),
  ...Object.values(SCATTER3).flatMap((x) => Object.values(x.chests))]);
const bpItems = new Set(fs.readdirSync(path.join(OUT, 'items')).map((f) => JSON.parse(fs.readFileSync(path.join(OUT, 'items', f), 'utf8'))['minecraft:item'].description.identifier));
const bpBlocks = new Set(fs.readdirSync(path.join(OUT, 'blocks')).map((f) => JSON.parse(fs.readFileSync(path.join(OUT, 'blocks', f), 'utf8'))['minecraft:block'].description.identifier));
const badRef = [];
const scan = (file) => {
  const T = JSON.parse(fs.readFileSync(file, 'utf8'));
  let n = 0;
  for (const pool of T.pools) for (const e of pool.entries) {
    if (e.type !== 'item') continue;
    n++;
    if (e.name.startsWith('vorthanax:') && !bpItems.has(e.name) && !bpBlocks.has(e.name)) badRef.push(e.name);
  }
  return n;
};
const missing = [...tables].filter((t) => !fs.existsSync(path.join(lootDir, 'vorthanax', 'chests', `${t}.json`)));
check(missing.length === 0 && tables.size >= 12, `all ${tables.size} chest tables exist (${[...tables].join(', ')})`);
const mobLoot = [...RIFT_T, ...ABYSS_T].map((t) => {
  const E = JSON.parse(fs.readFileSync(path.join(OUT, 'entities', `vorthanax_rl_${t.split(':')[1]}.json`), 'utf8'))['minecraft:entity'];
  return path.join(OUT, E.components['minecraft:loot'].table);
});
check(mobLoot.every((f) => fs.existsSync(f)), 'every creature\'s loot table exists');
const entries = [...[...tables].map((t) => path.join(lootDir, 'vorthanax', 'chests', `${t}.json`)), ...mobLoot].map(scan);
check(entries.every((k) => k > 0) && badRef.length === 0, `every table holds real items (${badRef.length ? 'bad: ' + badRef.join(',') : 'all add-on items exist'})`);
const vaultOnly = ['minecraft:elytra', 'minecraft:netherite_ingot', 'minecraft:enchanted_golden_apple', 'minecraft:totem_of_undying'];
const leaks = [...tables].filter((t) => !t.endsWith('_vault') && vaultOnly.some((id) => fs.readFileSync(path.join(lootDir, 'vorthanax', 'chests', `${t}.json`), 'utf8').includes(`"${id}"`)));
check(leaks.length === 0, 'elytra, netherite ingots, totems and notch apples only ever sit in the vaults');

// ============================================================ 7. the Rift's ways: updraft, drift, currents
p.teleport({ x: 0.5, y: 81, z: -43.5 }, { dimension: rift });
const LIFT = P3(S3.rift_arrival.vents[0]);
pad(rift, LIFT, 'vorthanax:updraft_vent', 50);
p._effects = {};
await tickN(6);
check(p._effects.levitation > 0, 'standing on an updraft vent lifts you');
p.isSneaking = true; p._effects = {};
await tickN(6);
check(!(p._effects.levitation > 0) && p._effects.slow_falling > 0, 'sneaking on it lets you sink slowly instead');
p.isSneaking = false;
p.teleport({ x: LIFT.x + 0.5, y: S3.rift_arrival.vents[0][4] + 1, z: LIFT.z + 0.5 }, { dimension: rift });
p._effects = {};
await tickN(6);
check(!(p._effects.levitation > 0), `above the vent's top (y ${S3.rift_arrival.vents[0][4]}) it stops pushing`);
// a fall out of the draft is never hurt
p._physics = true; p._fall = 0; p._ground = undefined; p._effects = {}; p._vel = { x: 0, y: 0, z: 0 };
const fd0 = STATS.fallDamage || 0, fc0 = STATS.fallCancelled || 0;
p.teleport({ x: 300.5, y: 90, z: 300.5 }, { dimension: rift });
R3.protectFall(p, 100);
for (let i = 0; i < 100 && p.location.y > 64.01; i++) await tickN(1);   // eased by slow falling, then caught
check(p.location.y <= 64.01 && (STATS.fallDamage || 0) === fd0 && (STATS.fallCancelled || 0) > fc0, 'a fall after an updraft does no damage');
p._physics = false;
// drift field
const DR = P3(S3.rift_arrival.drift);
p.teleport({ x: DR.x + 3, y: DR.y + 2, z: DR.z }, { dimension: rift });
p._effects = {};
await tickN(8);
check(p._effects.jump_boost > 0 && p._effects.slow_falling > 0, 'inside a drift field you jump high and fall slow');
// scatter isles were dressed by the hook: drift fields found and chests filled
await tickN(10, () => {});
const toured = rift._structs.length;
for (let i = 0; i < 30; i++) { p.teleport({ x: -200 + i * 40, y: 120, z: 400 + (i % 5) * 60 }, { dimension: rift }); await tickN(40); }
const newIsles = rift._structs.slice(toured).map((s) => s.id.split(':')[1]).filter((x) => SCATTER3.rift.isles.includes(x) || SCATTER3.rift.clouds.includes(x));
console.log('   new scatter pieces:', [...new Set(newIsles)].join(', '));
check(newIsles.length >= 3, `the new, bigger isles and cloud banks turn up in the scatter (${newIsles.length})`);
if (newIsles.some((x) => SCATTER3.rift.chests[x])) check(rolls().includes('vorthanax/chests/rift_cache'), 'a scatter isle\'s chest is found and filled');
if (newIsles.includes('rift_isle_7')) check(R3.fields().some((f) => f.k === 'drift'), 'a drift isle registers its drift field');
// the ender current: arrival east -> Veilhaven
const gates = RL.currentGates();
const E = gates.find((g) => g.id === 'arr_e'), Vg = gates.find((g) => g.id === 'veil');
p.teleport({ x: E.at.x + 0.5, y: E.at.y, z: E.at.z + 0.5 }, { dimension: rift });
p._physics = false; p._vel = { x: 0, y: 0, z: 0 };
let best = 1e9, rode = false;
// (the mock has no floor under the gates: the player stands still until the ride takes them, then moves by physics)
const ride = () => { if (R3.riding(p)) { rode = true; p._physics = true; } };
await tickN(800, () => { ride(); best = Math.min(best, Math.hypot(p.location.x - Vg.at.x, p.location.y - Vg.at.y, p.location.z - Vg.at.z)); if (rode && !R3.riding(p)) return false; });
check(rode, 'standing on a current gate\'s heart starts a ride');
check(best < 3, `the current carries you to Veilhaven's gate (closest ${best.toFixed(1)} blocks)`);
await tickN(60);
check(!R3.riding(p) && (STATS.fallDamage || 0) === fd0, 'it sets you down unhurt, and the gate there does not throw you straight back');
// arrival west -> Spirehold, which is not built yet: the ride waits for it
const Wg = gates.find((g) => g.id === 'arr_w'), Sg = gates.find((g) => g.id === 'spire');
check(!has(rift, 'spirehold_nw'), 'Spirehold is still unbuilt before the ride');
p.teleport({ x: Wg.at.x + 0.5, y: Wg.at.y, z: Wg.at.z + 0.5 }, { dimension: rift });
p._physics = false; p._vel = { x: 0, y: 0, z: 0 };
best = 1e9; rode = false;
await tickN(1200, () => { ride(); best = Math.min(best, Math.hypot(p.location.x - Sg.at.x, p.location.y - Sg.at.y, p.location.z - Sg.at.z)); if (rode && !R3.riding(p)) return false; });
check(S3.spirehold.tiles.every(([t]) => has(rift, t)), 'the ride had Spirehold built ahead of the rider');
check(best < 3, `and set the rider down at Spirehold's gate (closest ${best.toFixed(1)})`);
check(rolls().includes('vorthanax/chests/rift_spire') && rolls().includes('vorthanax/chests/rift_spire_vault'), 'Spirehold\'s halls and vault hold rift_spire loot');
await tickN(420);
const obeliths = tagged(rift, 'vtx_garrison:spirehold');
check(obeliths.length >= 3 && obeliths.every((e) => e.typeId === 'vorthanax:obelith'), `Obeliths stand guard at Spirehold's posts (${obeliths.length})`);
p._physics = false;

// ============================================================ 8. the Abyss: arrival ring, Kilnreach, its folk
const q = addPlayer('Sam', { x: 0.5, y: 81, z: 3.5 }, abyss);
watchCmds(q);
p.teleport({ x: 0.5, y: 81, z: 3.5 }, { dimension: abyss });
const aring = S3.abyss_arrival.tiles;
await tickN(600, () => (aring.every(([t]) => has(abyss, t)) && S3.kilnreach.tiles.every(([t]) => has(abyss, t)) ? false : undefined));
check(aring.every(([t, o]) => JSON.stringify(at(abyss, t)) === JSON.stringify(P3(o))), `the Abyss's arrival ring (${aring.length} tiles) is placed`);
check(S3.kilnreach.tiles.every(([t]) => has(abyss, t)) && rolls().includes('vorthanax/chests/abyss_village'), 'Kilnreach is built and its chests filled');
check(!has(abyss, 'dravkhar_nw') && !has(abyss, 'molten_sea_c'), 'Dravkhar and the Molten Sea wait for an explorer');
const KC = P3(S3.kilnreach.centre);
const cfolk = tagged(abyss, 'vtx_home:kilnreach');
const cwant = S3.kilnreach.tiles.flatMap(([t]) => META3[t]?.folk ?? []);
check(cfolk.length === cwant.length && cfolk.every((e) => e.typeId === 'vorthanax:cinderfolk'), `${cfolk.length} Cinderfolk live in Kilnreach`);
const smith = cfolk.find((e) => e._tags.has('vtx_folk:abyss_ashsmith'));
p.teleport({ x: smith.location.x + 1, y: smith.location.y, z: smith.location.z }, { dimension: abyss });
p._slots.Mainhand = new ItemStack('minecraft:iron_pickaxe', 1);
p._slots.Mainhand._dur.damage = 60;
inv.setItem(6, new ItemStack('vorthanax:slag_plate', 5));
inv.setItem(7, new ItemStack('vorthanax:ash_essence', 2));
await talk(smith, ['Mend held item']);
check(p._slots.Mainhand._dur.damage === 0 && items().find((i) => i.typeId === 'vorthanax:slag_plate')?.amount === 2, 'the Ashsmith mends the pickaxe for 3 slag + 1 ash');
const warden = cfolk.find((e) => e._tags.has('vtx_folk:abyss_quenchwarden'));
await talk(warden, ['A cup from the well']);
await talk(warden, ['A cup from the well']);
check(items().filter((i) => i.typeId === 'vorthanax:quench_tonic').reduce((a, i) => a + i.amount, 0) === 1 && msgs(p).at(-1).includes('tomorrow'),
  'the Quenchwarden gives one free tonic a day');
check(inSafeZone(abyss.id, KC), 'Kilnreach is spawn-safe');

// ============================================================ 9. geysers and catapults
const pads = AL.catapults();
const K = pads.find((g) => g.id === 'arr_kiln'), KH = pads.find((g) => g.id === 'kiln_home');
pad(abyss, K.at, 'vorthanax:geyser_vent', 4);
p.teleport({ x: K.at.x + 0.5, y: K.at.y, z: K.at.z + 0.5 }, { dimension: abyss });
p._physics = false; p._vel = { x: 0, y: 0, z: 0 }; p._effects = {};
best = 1e9; rode = false;
await tickN(900, () => { ride(); best = Math.min(best, Math.hypot(p.location.x - KH.at.x, p.location.y - KH.at.y, p.location.z - KH.at.z)); if (rode && !R3.riding(p)) return false; });
check(rode && STATS.sids?.has('vorthanax.geyser_rumble') && STATS.sids?.has('vorthanax.geyser_blast'), 'the catapult rumbles, then erupts');
check(best < 3, `it throws you in an arc to Kilnreach's catapult (closest ${best.toFixed(1)})`);
check((STATS.fallDamage || 0) === fd0, 'and you land unhurt');
p._physics = false;
// sneaking keeps you on the pad
p.teleport({ x: K.at.x + 0.5, y: K.at.y, z: K.at.z + 0.5 }, { dimension: abyss });
p.isSneaking = true;
await tickN(80);
check(!R3.riding(p) && hd(p.location, K.at) < 2, 'sneaking on a catapult keeps you where you are');
p.isSneaking = false;
// a straight-up geyser: Dravkhar's keep shaft
const keepVent = S3.dravkhar.vents.find((v) => Math.abs(v[0] - S3.dravkhar.keep[0]) < 8 && Math.abs(v[2] - S3.dravkhar.keep[2]) < 8);
const KV = P3(keepVent);
pad(abyss, KV, 'vorthanax:geyser_vent', 70);
p.teleport({ x: KV.x + 0.5, y: KV.y, z: KV.z + 0.5 }, { dimension: abyss });
p._physics = false; p._vel = { x: 0, y: 0, z: 0 };
let peak = 0, blew = false;
await tickN(200, () => { if (AL.erupting(p)) { blew = true; p._physics = true; } peak = Math.max(peak, p.location.y); });
check(blew, 'a geyser pad rumbles, then erupts straight up');
check(peak >= keepVent[4] - 2 && peak < keepVent[4] + 8, `the keep's geyser carries you up its shaft to the top landing (peak y ${peak.toFixed(0)}, top ${keepVent[4]})`);
p._physics = false;

// ============================================================ 10. Dravkhar and the Molten Sea: lazy sites, garrison, bridges
p.teleport({ x: S3.dravkhar.centre[0] + 0.5, y: 76, z: S3.dravkhar.centre[2] - 40 }, { dimension: abyss });
await tickN(500, () => (S3.dravkhar.tiles.every(([t]) => has(abyss, t)) ? false : undefined));
check(S3.dravkhar.tiles.every(([t]) => has(abyss, t)) && rolls().includes('vorthanax/chests/abyss_forge_vault'), 'Dravkhar rises as you approach, vaults and all');
await tickN(420);
const slags = tagged(abyss, 'vtx_garrison:dravkhar');
check(slags.length >= 3 && slags.every((e) => e.typeId === 'vorthanax:slagback'), `Slagbacks stand guard in Dravkhar (${slags.length})`);
const SC = P3(S3.molten_sea.centre);
p.teleport({ x: SC.x, y: 80, z: SC.z + 40 }, { dimension: abyss });
await tickN(700, () => (S3.molten_sea.tiles.every(([t]) => has(abyss, t)) ? false : undefined));
check(S3.molten_sea.tiles.every(([t]) => has(abyss, t)) && rolls().includes('vorthanax/chests/abyss_dreadnought_vault'), 'the Molten Sea and its dreadnought are built');
const Bd = AL.bridges()[0];
zones.get(abyss).push({ x0: Math.min(Bd.a.x, Bd.b.x) - 4, x1: Math.max(Bd.a.x, Bd.b.x) + 4, y0: Bd.a.y, y1: Bd.a.y + 6,
  z0: Math.min(Bd.a.z, Bd.b.z) - 4, z1: Math.max(Bd.a.z, Bd.b.z) + 4, f: () => undefined });
p.teleport({ x: Bd.a.x + 0.5, y: Bd.a.y + 1, z: Bd.a.z + 0.5 }, { dimension: abyss });
await tickN(80);
const obs = () => [...abyss._blocks.entries()].filter(([k, t]) => t === 'minecraft:obsidian' && +k.split(',')[1] === Bd.a.y).length;
const built = obs();
check(built >= Math.hypot(Bd.b.x - Bd.a.x, Bd.b.z - Bd.a.z) * 2 && STATS.sids?.has('vorthanax.bridge_form'), `stepping on the rune grows an obsidian bridge (${built} blocks)`);
// stand in the middle past its time: it waits for you
const mid = { x: (Bd.a.x + Bd.b.x) / 2 + 0.5, y: Bd.a.y + 1, z: (Bd.a.z + Bd.b.z) / 2 + 0.5 };
p.teleport(mid, { dimension: abyss });
await tickN(1400);
check(obs() === built, 'it never cools while someone is standing on it');
p.teleport({ x: SC.x, y: 80, z: SC.z + 70 }, { dimension: abyss });
await tickN(200);
const crying = [...abyss._blocks.values()].filter((t) => t === 'minecraft:crying_obsidian').length;
await tickN(200);
check(obs() === 0 && [...abyss._blocks.values()].filter((t) => t === 'minecraft:crying_obsidian').length === 0, `once you're off it glows (${crying} crying) and cools back into the lava`);

// ============================================================ 11. the ash storm, heat, the tonic, the well
p.teleport({ x: 700.5, y: 250, z: 700.5 }, { dimension: abyss });
q.teleport({ x: 705.5, y: 250, z: 700.5 }, { dimension: abyss });
p._hp = 20;
AL.startStorm();
check(cmds.some((c) => c.includes('fog @s push vorthanax:ash_storm')), 'the storm pushes its haze on everyone in the Abyss');
check(STATS.titles.some((t) => plain(t).includes('ASH STORM')), 'and announces itself');
const shadeOn = AL.ABYSS_SPAWNS.find((m) => m.typeId === 'vorthanax:ash_shade');
const shadeW = [];
await tickN(800, (t) => { if (t % 80 === 5) shadeW.push(shadeOn.weight); });
check(AL.heatOf(p) >= 99 && p._effects.slowness > 0 && p._effects.weakness > 0, 'out in the open, heat climbs; high heat slows and weakens');
p._hp = 9;
await tickN(400);
check(p._hp === 6, `full heat stings, but stops at 3 hearts: it never kills (hp ${p._hp})`);
world.afterEvents.itemCompleteUse.fire({ source: p, itemStack: new ItemStack('vorthanax:quench_tonic', 1) });
await tickN(200);
check(AL.heatOf(p) === 0 && AL.heatOf(q) > 50, 'a Quench Tonic keeps you cool through the storm (your friend without one still bakes)');
q.isInWater = true;
await tickN(80);
check(AL.heatOf(q) < 30, 'standing in water cools you fast');
q.isInWater = false;
check(shadeW.some((w) => w > 0), `Ash Shades join the spawn list during the storm (${shadeW.join(',')})`);
AL.endStorm();
check(cmds.some((c) => c.includes('fog @s remove vtx_ash')), 'the haze lifts when it ends');
await tickN(200);
check(AL.ABYSS_SPAWNS.find((m) => m.typeId === 'vorthanax:ash_shade').weight === 0, 'no shades outside a storm');
check(AL.storm.next > AL.storm.clock + 20 * 200, 'the next storm is minutes away');

// ============================================================ 12. the lava's mercy
const SAFE = { x: 720.5, y: 150, z: 720.5 };
zones.get(abyss).push({ x0: 715, x1: 735, y0: 149, y1: 149, z0: 715, z1: 735, f: () => 'vorthanax:basalt' });
zones.get(abyss).push({ x0: 715, x1: 735, y0: 150, y1: 150, z0: 728, z1: 735, f: () => 'minecraft:lava' });
p.teleport(SAFE, { dimension: abyss });
p.isOnGround = true;
await tickN(10);
p.isOnGround = false;
p.teleport({ x: 722.5, y: 150, z: 730.5 }, { dimension: abyss });
p._physics = false; p._vel = { x: 0, y: 0, z: 0 };
rode = false; best = 1e9;
await tickN(200, () => { ride(); if (rode) best = Math.min(best, Math.hypot(p.location.x - SAFE.x, p.location.z - SAFE.z)); if (rode && !R3.riding(p)) return false; });
check(rode && best < 2 && p._effects.fire_resistance > 0, `fall in lava and the Abyss heaves you back to where you stood (${best.toFixed(1)} away)`);
p._physics = false;
p.teleport({ x: 722.5, y: 150, z: 730.5 }, { dimension: abyss });
await tickN(40);
check(!R3.riding(p), 'but only once every 90 seconds');

// ============================================================ 13. the codex
const pages = codexChapters().flatMap((c) => c.pages);
const page = (id) => pages.find((x) => x.id === id);
check(['realms:rift', 'realms:rift_ways', 'realms:rift_beasts', 'realms:abyss', 'realms:abyss_ways', 'realms:abyss_beasts', 'folk:riftkin', 'folk:cinderfolk'].every((id) => page(id)),
  'the codex documents both realms\' lands, ways, creatures and folk');
check(plain(pageText(page('realms:rift'), p)).includes(`${S3.veilhaven.centre[0]}, ${S3.veilhaven.centre[1]}, ${S3.veilhaven.centre[2]}`)
  && plain(pageText(page('realms:abyss'), p)).includes('Dravkhar') && plain(pageText(page('realms:rift'), p)).includes('Rift Key'), 'with coordinates and the keys\' recipes');

report();
