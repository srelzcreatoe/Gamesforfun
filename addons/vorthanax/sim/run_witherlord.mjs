// The Soulspire Expanse and the Wither Lord: the Soul Key (its recipe from the five kaiju drops) raising a Soul
// Gateway and the trip through it, the realm laid out (arrival isle, causeway, galleon, village, Citadel, Throne
// Hall) with its fixed night, folk, guards and chests, the guardian ALREADY seated on its throne before anyone
// comes near, the Soul Wells' ward and the wither mist, the realm's own creatures (spawner rules, safe zone,
// arena), the Ashbound's bows, the wake-up cinematic (not for Creative players), the body-part hitboxes, every
// attack one by one in its stage (skull barrage, reaping sweep, grave slam, soulfire beam, legion, wither mist,
// chains, eclipse), the three stages, the return to the throne after a wipe, a full fight to the death scene and
// its loot, the Hollow Crown (the archivist's forge, its refusals, the re-summon), the armor's set bonus, the
// codex pages and the locator-bar icon.
// Usage: node run_witherlord.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// fixed random rolls: the spawner, the mist and the attack choices are the same every run
let seed = Number(process.env.SIM_SEED ?? 0x5011f1e);   // SIM_SEED=n tries other rolls
Math.random = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const { setup } = await import('./harness.mjs');
const { mc, world, system, STATS, check, tickN, addPlayer, report, ow } = await setup();
const ui = await import('@minecraft/server-ui');
const { ItemStack, Difficulty, GameMode } = mc;
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'out');
const bp = (f) => path.join(here, 'bp', f);
const { SITES, SOUL, slainCount, liveBosses } = await import(bp('lib.js'));
const { kaijus } = await import(bp('kaiju_core.js'));
const { WITHERLORD_DATA: DATA } = await import(bp('witherlord_pose_data.js'));
const WLM = await import(bp('witherlord.js'));
const SS = await import(bp('soulspire.js'));
const GEAR = await import(bp('wl_gear.js'));
const portals = await import(bp('portals.js'));
const codex = await import(bp('codex.js'));
const wps = await import(bp('waypoints.js'));
const guard = await import(bp('arena_guard.js'));
const spawns = await import(bp('realm_spawns.js'));
const rtime = await import(bp('realm_time.js'));
const soul = mc.__dims[SOUL];
const { CENTER, THRONE, ALTAR, WAKE_R, DORMANT, GUARDIAN, MINION, PIECES, MAX_HP } = WLM;
const A = DATA.actions;
const FXK = { skull: 1, ring: 2, pillar: 3, flare: 4, eclipse: 5, sigil: 6 };
const WL = 'vorthanax:witherlord';

const plain = (s) => String(s ?? '').replace(/§./g, '');
const msgs = (p) => (p._msgs || []).map(plain);
const lastMsg = (p) => msgs(p).at(-1) || '';
const blk = (d, x, y, z) => d.getBlock({ x, y, z }).typeId;
const near = (p, x, z, r = 1) => Math.hypot(p.location.x - x, p.location.z - z) <= r;
const hd = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const use = (p, id, n = 1) => { const it = id ? new ItemStack(id, n) : p._slots.Mainhand; p._slots.Mainhand = it; world.afterEvents.itemUse.fire({ source: p, itemStack: it }); };
const useHeld = (p) => world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
const walk = (p, d, x, y, z) => { p.teleport({ x, y, z }, { dimension: d }); p._vel = { x: 0, y: 0, z: 0 }; };
const walkJson = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walkJson(path.join(d, e.name)) : e.name.endsWith('.json') ? [path.join(d, e.name)] : []);
const rpHas = (tex) => fs.existsSync(path.join(OUT, 'Vorthanax_RP', `${tex}.png`));
const recipesFor = (id) => walkJson(path.join(OUT, 'Vorthanax_BP', 'recipes')).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')))
  .map((j) => j['minecraft:recipe_shaped'] ?? j['minecraft:recipe_shapeless']).filter((r) => r && [].concat(r.result).some((x) => (x.item ?? x) === id));
const ITEMS = new Map(walkJson(path.join(OUT, 'Vorthanax_BP', 'items')).map((f) => JSON.parse(fs.readFileSync(f, 'utf8'))['minecraft:item'])
  .filter(Boolean).map((it) => [it.description.identifier, it]));
const ENTS = new Map(walkJson(path.join(OUT, 'Vorthanax_BP', 'entities')).map((f) => JSON.parse(fs.readFileSync(f, 'utf8'))['minecraft:entity'])
  .filter(Boolean).map((e) => [e.description.identifier, e]));
const floorAt = (x, z, from = 170) => { const h = soul.getBlockFromRay({ x, y: from, z }, { x: 0, y: -1, z: 0 }, { maxDistance: 220 }); return h ? h.block.location.y + 1 : undefined; };
const lords = () => soul.getEntities({ type: WL });
const lord = () => lords()[0];
const KJ = () => [...kaijus.values()].find((k) => k.D.id === WL && k.e.isValid);
const parts = () => soul.getEntities({ type: 'vorthanax:witherlord_part' });
const minionsNow = () => soul.getEntities({ tags: [MINION] });
const fxKinds = new Set();
const watchFx = () => { for (const e of soul.getEntities({ type: 'vorthanax:wl_fx' })) { const k = e.getProperty('vorthanax:fx'); if (k) fxKinds.add(k); } };
const pid = (id) => (STATS.pids || new Set()).has(`vorthanax:${id}`);
const sid = (id) => (STATS.sids || new Set()).has(id);
const loot = () => STATS.items || [];   // (spawnItem replaces the array: read it fresh)
const counts = (id, from = 0) => loot().slice(from).filter((i) => i.startsWith(id + ' x')).map((i) => +i.split(' x')[1]);
const invCount = (p, id) => Object.values(p.getComponent('minecraft:inventory').container._items).filter((i) => i?.typeId === id).reduce((s, i) => s + i.amount, 0);
const give = (p, id, n) => p.getComponent('minecraft:inventory').container.addItem(new ItemStack(id, n));
// every hit a player takes, with the attack (and its tick) that was playing
const hits = new Map();
const logHits = (p) => { hits.set(p.id, []); const o = p.applyDamage.bind(p); p.applyDamage = (a, opt) => { const k = KJ(); hits.get(p.id).push({ kind: k?.attack?.kind, t: k?.attack?.t, a, cause: opt?.cause }); return o(a, opt); }; };
const hitsOf = (p) => hits.get(p.id) || [];

// every landmark tile of the realm
const TILES = [];
for (const s of SS.SOUL_SITES) for (const [struct, o] of s.tiles ?? [[s.struct, s.origin]]) TILES.push([`vorthanax:${struct}`, o]);
const placed = (id) => soul._structs.some((x) => x.id === id);
const allPlaced = () => TILES.every(([id]) => placed(id));
await tickN(10);

// ------------------------------------------------------------ 1. the Soul Key and its gateway
const rk = recipesFor('vorthanax:soul_key')[0];
const rkItems = Object.values(rk?.key ?? {}).map((k) => k.item ?? k);
const DROPS = ['void_heart', 'ember_heart', 'titan_core', 'leviathan_pearl', 'fission_core'].map((x) => `vorthanax:${x}`);
check(DROPS.every((i) => rkItems.includes(i)) && rkItems.length === 5 && DROPS.every((i) => ITEMS.has(i)) && ITEMS.has('vorthanax:soul_key'),
  `the Soul Key is forged from a drop of each of the five kaiju (${rkItems.map(codex.nameOf).join(', ')})`);
const def = portals.portalDefs().find((d) => d.key === 'vorthanax:soul_key');
check(def && def.realm === SOUL && def.gate === 'vorthanax:soul_portal' && def.site === SITES.soulArrival && def.name === 'Soul Gateway',
  'registerRealmPortal(): the Soul Key opens a Soul Gateway onto the Soulspire arrival isle');
const p = addPlayer('Ari', { x: 400.5, y: 64, z: 400.5 }, ow);
p._ground = true;
p._hp = p._max = 1e9;
logHits(p);
walk(p, ow, 400.5, 64, 400.5); p.setRotation({ x: 0, y: 0 });
use(p, 'vorthanax:soul_key');
await tickN(70);
const P = portals.allPortals().find((x) => x.k === 'vorthanax:soul_key');
let gate = 0, frameOk = true; const bad = [];
for (let i = 0; i < 6 && P; i++) for (let j = 0; j < 7; j++) {
  const t = blk(ow, P.x + i, P.y + j, P.z);
  if (i >= 1 && i <= 4 && j >= 1 && j <= 5) { gate += t === 'vorthanax:soul_portal' ? 1 : 0; continue; }
  const corner = (i === 0 || i === 5) && (j === 0 || j === 6);
  const want = corner ? ['vorthanax:chiseled_soulspire'] : j === 0 ? ['vorthanax:soulspire_tiles'] : j === 6 && (i === 2 || i === 3) ? ['vorthanax:soul_well']
    : ['vorthanax:soulspire_bricks', 'vorthanax:soulspire_stone'];
  if (!want.includes(t)) { frameOk = false; bad.push(`${i},${j}:${t}`); }
}
check(P && P.d === 'minecraft:overworld' && frameOk && gate === 20, `a soulspire-brick frame (chiseled corners, tiled base, Soul Well crown) round a 4 x 5 Soul Gateway sheet (${gate}/20 ${bad.join(' ')})`);
check(sid('vorthanax.soul_portal') && pid('soul_rift_small') && pid('soul_vortex') && msgs(p).some((m) => m.includes('Soul Gateway')), 'raised with its own sound and soul-fire particles');
check(p._slots.Mainhand?.typeId === 'vorthanax:soul_key', 'the key is never used up');
await tickN(40);
walk(p, ow, P.x + 2.5, P.y + 1, P.z + 0.5);           // step into the sheet
await tickN(90);
check(p.dimension === soul && near(p, SITES.soulArrival.spot.x, SITES.soulArrival.spot.z, 2), `walking in leads to the Soulspire arrival isle (${p.dimension.id} ${p.location.x.toFixed(1)}, ${p.location.y.toFixed(1)}, ${p.location.z.toFixed(1)})`);
check(STATS.titles.map(plain).includes('THE SOULSPIRE EXPANSE'), 'title card "THE SOULSPIRE EXPANSE"');
check(world.getTimeOfDay() === SS.SOUL_TIME && rtime.realmTime(SOUL) === 13800 && world.gameRules.doDayLightCycle === false, `the realm holds its own cold night (time ${world.getTimeOfDay()})`);

// ------------------------------------------------------------ 2. the realm, and the guardian already on his throne
await tickN(3000, () => (allPlaced() ? false : undefined));
check(allPlaced(), `every landmark is laid out: arrival, causeway, galleon, village, Citadel, the four Throne Hall tiles (${TILES.filter(([id]) => placed(id)).length}/${TILES.length})`);
await tickN(5);
const spotY = floorAt(SITES.soulArrival.spot.x, SITES.soulArrival.spot.z);
check(spotY === Math.floor(SITES.soulArrival.spot.y), `the arrival spot stands on the isle (floor y ${spotY})`);
check(floorAt(CENTER.x, CENTER.z) === 100 && floorAt(CENTER.x + 30, CENTER.z - 20) === 100 && floorAt(THRONE.x, THRONE.z) >= 102,
  `the Throne Hall floor is level at y 100 out to radius 30+, the throne dais above it (${floorAt(THRONE.x, THRONE.z)})`);
const G0 = lords();
check(G0.length === 1, `the Wither Lord is already in the Throne Hall before anyone goes near (${G0.length})`);
const G = G0[0];
const KG = KJ();
check(G && hd(G.location, THRONE) < 1.2 && Math.abs(G.location.y - THRONE.y) < 1.2 && Math.abs(((G.getRotation().y % 360) + 360) % 360 - 180) < 1,
  `seated on the throne, facing down the hall (${G && `${G.location.x.toFixed(1)}, ${G.location.y.toFixed(1)}, ${G.location.z.toFixed(1)} yaw ${G.getRotation().y}`})`);
check(G?.hasTag(DORMANT) && G?.hasTag(GUARDIAN) && G?._invuln === true && KG?.state === 'intro' && KG?.intro?.dormant === true,
  'cold and asleep: dormant, the guardian, invulnerable');
check(G?.getProperty('vorthanax:mode') === DATA.modes.dormant && G?.getProperty('vorthanax:phase') === 0, 'the dormant pose and the soul-dead skin (phase 0)');
check(hd(p.location, CENTER) > 300 && !liveBosses().some((b) => b.e.id === G?.id), 'a dormant guardian is not a live boss (Kaiju Rivalry leaves it alone)');
const folk = soul.getEntities({ type: 'minecraft:villager_v2' });
const veyla = folk.find((e) => e.hasTag('vtx_npc:soul_keeper')), corvin = folk.find((e) => e.hasTag('vtx_npc:soul_archivist'));
check(veyla && corvin && plain(veyla.nameTag) === 'Lamp-Warden Veyla' && plain(corvin.nameTag) === 'Archivist Corvin Hale'
  && spawns.inSafeZone(SOUL, veyla.location) && spawns.inSafeZone(SOUL, corvin.location),
  'the lamp-wardens\' village has its two named folk, inside the safe zone');
const res = folk.filter((e) => e.hasTag('vtx_resident') && !e.getTags().some((t) => t.startsWith('vtx_npc:')));
check(res.length === 8 && res.every((e) => e._spawnEvent?.startsWith('minecraft:spawn_')), `eight villagers live in the village with their trades (${res.length})`);
const guards = soul.getEntities({ tags: ['vtx_guard'] });
check(guards.filter((e) => e.typeId === 'vorthanax:ashbound').length >= 3 && guards.filter((e) => e.typeId === 'vorthanax:soul_sentinel').length >= 2 && guards.every((e) => e._persist),
  `the galleon and the Citadel are held by Ashbound and Sentinels (${guards.map((e) => e.typeId.slice(10)).join(', ')})`);
const chests = [...(soul._chests || new Map()).values()];
check(chests.length >= 13, `chests in the galleon, the village and the Citadel (${chests.length})`);
await tickN(200);
check(lord()?.hasTag(DORMANT) && KJ()?.intro?.dormant, 'he stays asleep while nobody is in his hall');

// ------------------------------------------------------------ 3. the folk
ui.ANSWERS.push('Wells and the mist', 'Back', 'Farewell');
const n0 = ui.UI_LOG.length;
const ev = { player: p, target: veyla, cancel: false };
world.beforeEvents.playerInteractWithEntity.fire(ev);
await tickN(10);
const vf = ui.UI_LOG.slice(n0);
check(ev.cancel && plain(vf[0]?.title).includes('Lamp-Warden Veyla') && vf[0]?.buttons.some((b) => b.includes('Rekindle my ward')) && plain(vf[1]?.body).includes('Soul Well'),
  'Lamp-Warden Veyla talks (her own menu, not the villager trade screen): directions, the ward, bottled soul-light, how to live with the mist');
ui.ANSWERS.push('Forge a Hollow Crown');
const n1 = ui.UI_LOG.length;
world.beforeEvents.playerInteractWithEntity.fire({ player: p, target: corvin, cancel: false });
await tickN(10);
check(plain(ui.UI_LOG[n1]?.body).includes('He sits on his throne') && /Break him first/.test(lastMsg(p)) && invCount(p, 'vorthanax:hollow_crown') === 0,
  'Archivist Corvin tells the story; no Hollow Crown while the Lord still lives');
give(p, 'vorthanax:soul_ember', 6);
SS.soulFolk().soul_keeper.options[3][2](p);
check(invCount(p, 'minecraft:experience_bottle') === 8 && invCount(p, 'vorthanax:soul_ember') === 0, 'Veyla trades 6 Soul Embers for 8 Bottles o\' Enchanting');

// ------------------------------------------------------------ 4. Soul Wells and the wither mist
const vwell = SS.WELLS.find((w) => w.r > 2);
check(SS.WELLS.length === 10 && !!vwell && spawns.inSafeZone(SOUL, vwell), `ten Soul Wells across the isles, the village's great well among them (${SS.WELLS.length})`);
p._effects.wither = 200;
walk(p, soul, vwell.x + 1, vwell.y, vwell.z);
await tickN(10);
check(SS.warded(p) && !('wither' in p._effects) && p._effects.strength > 0 && pid('soul_well_burst'),
  `standing on a Soul Well wraps you in the Soulflame Ward: the Wither is cleared, Strength I (${SS.wardLeft(p)} ticks left)`);
const left0 = SS.wardLeft(p);
walk(p, soul, vwell.x + 6, vwell.y, vwell.z); await tickN(20);
walk(p, soul, vwell.x, vwell.y, vwell.z); await tickN(10);
check(SS.wardLeft(p) < left0, 'a well answers each traveller once a minute (stepping back on does not refill it)');
// a second explorer, unwarded, walks into a bank of mist out on the causeway
const q = addPlayer('Bo', { x: 0.5, y: 82, z: 40.5 }, soul);
q._ground = true; q._hp = q._max = 1e9; logHits(q);
const cz = SITES.soulCauseway.tiles[1][1];
const mx = cz.x + 32.5, mz = cz.z + 32.5, my = floorAt(mx, mz);
walk(q, soul, mx, my, mz);
const bank = SS.spawnMist(soul, { x: mx, y: my, z: mz });
await tickN(12);
check(q._effects.wither > 0 && q._effects.slowness > 0 && pid('soul_mist') && SS.mists.includes(bank), `unwarded, the wither mist withers and slows you (wither ${q._effects.wither}, y ${my})`);
const xp0 = STATS.xp || 0, it0 = loot().length;
walk(p, soul, mx + 1, my, mz);
await tickN(12);
check(!SS.mists.includes(bank) && pid('soul_cleanse') && counts('vorthanax:soul_ember', it0).length === 1 && (STATS.xp || 0) - xp0 === 12,
  `walking in warded burns the mist away and leaves Soul Embers behind (${counts('vorthanax:soul_ember', it0)}, +${(STATS.xp || 0) - xp0} XP)`);
// left alone, banks of mist drift in near explorers now and then (never in the village or the Throne Hall)
walk(q, soul, SITES.soulVillage.spot.x, SITES.soulVillage.spot.y, SITES.soulVillage.spot.z);
const town = SITES.soulTown.tiles[0][1];
walk(p, soul, town.x + 40.5, floorAt(town.x + 40.5, town.z + 30.5), town.z + 30.5);
const m0 = STATS.sids.size;
const drift = [];
await tickN(2600, () => { for (const m of SS.mists) if (!drift.includes(m)) drift.push(m); });
check(drift.length >= 1 && drift.every((m) => { const d = hd(m.at, p.location); return d >= 9 && d <= 23 && !spawns.inSafeZone(SOUL, m.at) && !guard.inArena(SOUL, m.at); }),
  `wither mist drifted in near the explorer in the Citadel (${drift.map((m) => hd(m.at, p.location).toFixed(0)).join(', ')} blocks away), none in the village`);
check(!drift.some((m) => hd(m.at, q.location) < 40), 'none near the one who stayed in the village');

// ------------------------------------------------------------ 5. the realm's creatures
const mobs = spawns.realmMobs().filter((m) => m.dim === SOUL);
const MOBS = ['ashbound', 'gloom_hound', 'soul_sentinel', 'soul_wisp'].map((x) => `vorthanax:${x}`);
check(mobs.length === 4 && MOBS.every((t) => mobs.some((m) => m.typeId === t)) && mobs.every((m) => m.cap <= 4 && m.weight <= 10)
  && mobs.find((m) => m.typeId === 'vorthanax:soul_wisp').night === true && mobs.find((m) => m.typeId === 'vorthanax:soul_wisp').surface === false,
  `four creatures registered with registerRealmMob(), kept rare by low caps; the wisps fly and come only by night (${mobs.map((m) => `${m.typeId.slice(10)}x${m.cap}`).join(', ')})`);
const fam = (t) => ENTS.get(t)?.components?.['minecraft:type_family']?.family ?? [];
check(MOBS.every((t) => fam(t).includes('vtx_realm_hostile') && fam(t).includes('monster')), 'all four carry the vtx_realm_hostile family (the arena guard keeps them out of arenas)');
check(MOBS.every((t) => ENTS.get(t)?.components?.['minecraft:health']?.max <= 40) && ENTS.get('vorthanax:soul_sentinel').components['minecraft:health'].max === 36,
  'vanilla-scale health (Sentinel 36, the rest 20 or less)');
const spawned = soul.getEntities({ tags: [spawns.TAG] });
const byType = Object.fromEntries(MOBS.map((t) => [t.slice(10), spawned.filter((e) => e.typeId === t).length]));
console.log('   realm mobs around the Citadel:', JSON.stringify(byType));
check(spawned.length >= 2 && spawned.every((e) => MOBS.includes(e.typeId)), `the Soulspire's own creatures spawn round an explorer (${spawned.length})`);
const nearP = (q_) => spawned.filter((e) => hd(e.location, q_.location) <= spawns.LIMITS.playerRadius).length;
check(mobs.every((m) => spawned.filter((e) => e.typeId === m.typeId).length <= m.cap) && nearP(p) <= spawns.LIMITS.perPlayer && nearP(q) <= spawns.LIMITS.perPlayer,
  `each within its cap, and no more than ${spawns.LIMITS.perPlayer} round each explorer (${nearP(p)} / ${nearP(q)})`);
check(spawned.every((e) => !spawns.inSafeZone(SOUL, e.location) && !guard.inArena(SOUL, e.location)), 'never in the village or the Throne Hall');
// the Ashbound's bows: an arrow at a survivor in plain sight
for (const e of soul.getEntities({ tags: [spawns.TAG] })) e.remove();
// (on the arrival isle's open plaza: the archer 10 blocks off, nothing in between)
const AS = SITES.soulArrival.spot;
walk(p, soul, AS.x, floorAt(AS.x, AS.z), AS.z);
const clear = ([dx, dz]) => { const y = floorAt(AS.x + dx, AS.z + dz); if (y !== p.location.y) return false;
  const f = { x: AS.x + dx, y: y + 1.5, z: AS.z + dz }, d = Math.hypot(dx, dz);
  return !soul.getBlockFromRay(f, { x: -dx / d, y: -0.4 / d, z: -dz / d }, { maxDistance: d }); };
const spot = [[0, 10], [10, 0], [-10, 0], [7, 7], [-7, 7], [0, -10]].find(clear);
const ar0 = STATS.spawned['minecraft:arrow'] || 0;
const archer = soul.spawnEntity('vorthanax:ashbound', { x: AS.x + spot[0], y: p.location.y, z: AS.z + spot[1] });
await tickN(90);
check((STATS.spawned['minecraft:arrow'] || 0) > ar0 && sid('random.bow'), `an Ashbound looses arrows at a survivor 10 blocks off (${(STATS.spawned['minecraft:arrow'] || 0) - ar0})`);
p._gm = GameMode.Creative;
const ar1 = STATS.spawned['minecraft:arrow'] || 0;
await tickN(90);
check((STATS.spawned['minecraft:arrow'] || 0) === ar1, 'but never at a Creative player');
p._gm = GameMode.Survival;
archer.remove();
for (const e of soul.getEntities({ tags: [spawns.TAG] })) e.remove();

// ------------------------------------------------------------ 6. the arena guard keeps the Throne Hall clear
const ar = guard.arenaAt(SOUL, CENTER);
check(ar?.name === 'Throne Hall' && ar.boss.includes(WL) && ar.x1 - ar.x0 + 1 === 128 && ar.z1 - ar.z0 + 1 === 128 && guard.inArena(SOUL, THRONE) && guard.inArena(SOUL, SITES.soulThrone.spot),
  `the arena covers the whole 128 x 128 Throne Hall (${ar && `${ar.x0}..${ar.x1}, ${ar.z0}..${ar.z1}`})`);
const zom = soul.spawnEntity('minecraft:zombie', { x: CENTER.x + 6, y: 100, z: CENTER.z - 12 });
const ash = soul.spawnEntity('vorthanax:ashbound', { x: CENTER.x - 8, y: 100, z: CENTER.z - 20 });
const ws = soul.spawnEntity('minecraft:wither_skeleton', { x: CENTER.x - 4, y: 100, z: CENTER.z - 6 }); guard.tagSummon(ws, WL);
await tickN(4);
check(!zom.isValid && !ash.isValid, 'a zombie and an Ashbound wandering into the hall are cleared out');
check(ws.isValid && ws.hasTag(MINION) && lord()?.isValid, 'his own risen dead (tagSummon) and the guardian stay');
ws.remove();

// ------------------------------------------------------------ 7. a Creative visitor does not wake him; the Hollow Crown refuses
walk(p, soul, SITES.soulVillage.spot.x + 2, SITES.soulVillage.spot.y, SITES.soulVillage.spot.z);
q._gm = GameMode.Creative;
walk(q, soul, ALTAR.x, 100, ALTAR.z - 4);
await tickN(60);
check(lord()?.hasTag(DORMANT) && KJ()?.intro?.dormant && q._perm?.[2] !== false, 'a Creative player can walk right up to the throne: he does not wake');
q._slots.Mainhand = new ItemStack(WLM.CROWN, 1);
useHeld(q);
await tickN(3);
check(/still sits on his throne/.test(lastMsg(q)) && lords().length === 1, `the Hollow Crown is refused while the guardian sits there ("${lastMsg(q).slice(0, 60)}")`);
walk(q, soul, ALTAR.x, 100, ALTAR.z - 34);
await tickN(45);
useHeld(q);
await tickN(3);
check(/Set the crown on the altar/.test(lastMsg(q)) && /\d+ blocks away/.test(lastMsg(q)), `away from the altar it points the way ("${lastMsg(q).slice(0, 70)}...")`);
q._gm = GameMode.Survival;
walk(q, soul, SITES.soulVillage.spot.x - 2, SITES.soulVillage.spot.y, SITES.soulVillage.spot.z);
q._slots.Mainhand = undefined;
await tickN(10);

// ------------------------------------------------------------ 8. a survivor walks into the hall: he wakes
const wp = () => p.locatorBar.getAllWaypoints().find((w) => w.entity?.typeId === WL);
walk(p, soul, SITES.soulThrone.spot.x, SITES.soulThrone.spot.y, SITES.soulThrone.spot.z);
await tickN(30);
check(hd(p.location, CENTER) > WAKE_R && lord()?.hasTag(DORMANT), `at the hall's entrance (${hd(p.location, CENTER).toFixed(0)} blocks from its middle) he still sleeps`);
check(wp()?.textureSelector.textureBoundsList[0].texture.path === 'textures/ui/vorthanax/wp_witherlord', 'his skull icon is on the locator bar already');
const t0 = STATS.titles.length;
walk(p, soul, CENTER.x, 100, CENTER.z - 30);
const wake = { locked: false, acts: [], phases: [], wells: 0, mode: [] };
const pw0 = STATS.particles;
await tickN(160, () => {
  const e = lord(); if (!e) return;
  const a = e.getProperty('vorthanax:action'), ph = e.getProperty('vorthanax:phase'), md = e.getProperty('vorthanax:mode');
  if (a !== wake.acts.at(-1)) wake.acts.push(a);
  if (ph !== wake.phases.at(-1)) wake.phases.push(ph);
  if (md !== wake.mode.at(-1)) wake.mode.push(md);
  if (p._perm?.[2] === false) wake.locked = true;
  if (KJ()?.state === 'fight') return false;
});
const L1 = lord(), K1 = KJ();
const ttl = STATS.titles.slice(t0).map(plain);
check(wake.locked && wake.acts.includes(A.awaken) && wake.mode.join(',').startsWith('2,0'), `he wakes: the player is held for the cinematic, he rises from the throne (actions ${wake.acts.join(',')}, modes ${wake.mode.join(',')})`);
check(wake.phases.join(',') === '0,1' && sid('vorthanax.wl.awaken') && sid('vorthanax.wl.roar') && pid('soul_well_burst') && pid('wl_wail_ring'),
  'the soul fire kindles in his eyes (phase 0 -> 1), the hall\'s wells flare, all three skulls cry out');
check(ttl.includes('THE WITHER LORD'), `title card "THE WITHER LORD" (${ttl.join(' | ')})`);
await tickN(8);
check(K1?.state === 'fight' && L1?._invuln === false && !L1?.hasTag(DORMANT) && L1?.getDynamicProperty('vtx:init') === true && hd(K1.home, CENTER) < 1,
  'then the fight: vulnerable, his home the middle of the hall');
check(p._perm[2] === true && p._cam === undefined, 'the player is released when the cinematic ends');
check(plain(L1?.nameTag).includes('Wither Lord') && plain(L1?.nameTag).includes('Guardian of the Soulspire'), `boss bar name ("${plain(L1?.nameTag)}")`);
check(liveBosses().some((b) => b.e.id === L1?.id), 'awake, he is a live boss (Kaiju Rivalry can pit him against the others)');

// ------------------------------------------------------------ 9. hitboxes
await tickN(10);
const ps = parts();
check(ps.length === DATA.parts.length && ps.every((x) => x.hasTag(`vtxo:${K1.id}`)), `${ps.length} body-part hitboxes, tagged to their lord`);
const loc = (n) => ps.find((x) => x.hasTag(`vtxn:${n}`))?.location;
const sideL = (n) => { const r = K1.yaw * Math.PI / 180; const l = { x: Math.cos(r), z: Math.sin(r) }; const v = loc(n); return (v.x - K1.pos.x) * l.x + (v.z - K1.pos.z) * l.z; };
check(loc('head').y - K1.pos.y > 8 && loc('head').y > loc('heart').y + 2 && loc('heart').y > loc('robe').y + 2, `a towering monarch: crowned skull ${(loc('head').y - K1.pos.y).toFixed(1)} blocks up, heart over the mantle`);
check(sideL('shead_l') > 1.5 && sideL('shead_r') < -1.5 && sideL('pauldron_l') > 1.5 && sideL('arm_r') < -1.5, 'side skulls, pauldrons and arms on their own sides');
p._slots.Mainhand = new ItemStack('minecraft:netherite_sword');
const hitPart = (n, d = 10) => { const h0 = K1.e._hp; parts().find((x) => x.hasTag(`vtxn:${n}`)).applyDamage(d, { cause: 'entityAttack', damagingEntity: p }); return h0 - K1.e._hp; };
const dHeart = hitPart('heart'), dSkull = hitPart('shead_l'), dChest = hitPart('chest'), dPauldron = hitPart('pauldron_r');
check(dHeart === 20 && dSkull === 12 && dChest === 6 && dPauldron === 4, `the soul-fire heart takes double, the side skulls a little extra, the plate and pauldrons less (${dHeart} / ${dSkull} / ${dChest} / ${dPauldron})`);
check(parts().every((x) => x._hp === x._max), 'hitboxes never die themselves');
K1.e._hp = MAX_HP;

// ------------------------------------------------------------ 10. stage I on his own: he picks his attacks
{
  const acts = {}; let last = 0; let far = 0; let maxLift = -9, minLift = 9;
  const tt = system.currentTick;
  await tickN(1400, (t) => {
    const k = KJ(); if (!k) return false;
    k.e._hp = MAX_HP;
    p._hp = p._max = 1e9;
    const a = k.e.getProperty('vorthanax:action');
    if (a !== last) { if (a) acts[a] = (acts[a] || 0) + 1; last = a; }
    far = Math.max(far, hd(k.pos, CENTER));
    const lift = k.pos.y - floorAt(k.pos.x, k.pos.z, k.pos.y + 6);
    maxLift = Math.max(maxLift, lift); minLift = Math.min(minLift, lift);
    const ang = (t - tt) * 0.012, r = 8 + 20 * (0.5 + 0.5 * Math.sin((t - tt) / 150));
    if (t % 10 === 0) walk(p, soul, CENTER.x + Math.sin(ang) * r, 100, CENTER.z + Math.cos(ang) * r);
  });
  const actName = Object.fromEntries(Object.entries(A).map(([k, v]) => [v, k]));
  const used = Object.keys(acts).map((k) => actName[k]);
  console.log('   stage I on its own:', JSON.stringify(Object.fromEntries(Object.entries(acts).map(([k, v]) => [actName[k], v]))), `furthest ${far.toFixed(1)}, lift ${minLift.toFixed(1)}..${maxLift.toFixed(1)}`);
  check(used.filter((n) => ['skulls', 'reap', 'slam', 'beam', 'legion', 'roar'].includes(n)).length >= 4 && !used.some((n) => ['mist', 'grip', 'eclipse'].includes(n)),
    `in stage I he picks from the stage I moveset by himself (${used.join(', ')})`);
  check(far < 40 && minLift > -1 && maxLift < 1.5, `he keeps to his hall (furthest ${far.toFixed(1)} from the middle; its floor reaches 46) and to its floor`);
  check(STATS.damageToPlayers > 0, 'and his attacks land');
  for (const e of minionsNow()) e.kill();
}

// ------------------------------------------------------------ 11. every attack, one by one
async function forced(kind, ahead, opts = {}) {
  let k = KJ();
  k.nextAttack = 99999;
  await tickN(400, () => { const kk = KJ(); if (!kk) return false; kk.nextAttack = 99999; if (!kk.attack && kk.state === 'fight') return false; });
  k = KJ();
  k.e.teleport({ x: CENTER.x, y: 100, z: CENTER.z + 4 }, { rotation: { x: 0, y: 180 } });
  k.yaw = 180; k.e.setRotation({ x: 0, y: 180 });
  await tickN(3);
  const px = k.pos.x + (opts.side ?? 0), pz = k.pos.z - ahead;
  walk(p, soul, px, 100, pz);
  p._hp = p._max = 1e9; p._ground = opts.ground ?? true; p._effects = {};
  if (opts.prep) opts.prep(k);
  k.target = p;
  const R = { kind, t: 0, beamMax: 0, beamTicks: 0, widthMax: 0, chargeMax: 0, fxSpawn: STATS.spawned['vorthanax:wl_fx'] || 0, acts: [] };
  const d0 = STATS.damageToPlayers, h0 = hitsOf(p).length;
  fxKinds.clear();
  k.startAttack(kind);
  let after = 0;
  await tickN(600, () => {
    const kk = KJ(); if (!kk) return false;
    watchFx();
    if (!opts.free) p._vel = { x: 0, y: 0, z: 0 };
    if (opts.each) opts.each(kk, R);
    const a = kk.e.getProperty('vorthanax:action');
    if (a !== R.acts.at(-1)) R.acts.push(a);
    for (const b of soul.getEntities({ type: 'vorthanax:wl_beam' })) {
      const L = b.getProperty('vorthanax:len') ?? 0;
      R.beamMax = Math.max(R.beamMax, L); if (L > 1) R.beamTicks++;
      R.widthMax = Math.max(R.widthMax, b.getProperty('vorthanax:width') ?? 0); R.chargeMax = Math.max(R.chargeMax, b.getProperty('vorthanax:charge') ?? 0);
    }
    if (kk.attack?.kind === kind) { R.t++; return; }
    kk.nextAttack = 99999;
    if (++after > (opts.after ?? 40)) return false;
  });
  R.dmg = STATS.damageToPlayers - d0;
  R.hits = hitsOf(p).slice(h0);
  R.fx = (STATS.spawned['vorthanax:wl_fx'] || 0) - R.fxSpawn;
  KJ().nextAttack = 99999;
  return R;
}
const toStage = async (n) => {
  const k = KJ();
  const t1 = STATS.titles.length;
  k.e._hp = MAX_HP * (n === 2 ? 0.6 : 0.3);
  const seen = { trans: false, after: undefined };
  await tickN(120, () => { const kk = KJ(); if (!kk) return false; if (kk.state === 'transition') seen.trans = true;
    if (seen.trans && kk.state === 'fight') { seen.after = kk.attack?.kind; return false; } });
  return { ...seen, titles: STATS.titles.slice(t1).map(plain), phase: KJ()?.phase };
};
{
  const r = await forced('roar', 10);
  check(r.dmg > 0 && p._effects.slowness > 0 && pid('wl_wail') && pid('wl_wail_ring') && fxKinds.has(FXK.ring), `ROAR: all three skulls cry out - a shockwave ring, the player staggered (${r.dmg.toFixed(0)} dmg)`);
}
{
  const r = await forced('skulls', 20, { after: 50 });
  check(r.fx === 3 && fxKinds.has(FXK.skull) && pid('wl_trail') && pid('wl_flame_burst'), `SKULL BARRAGE (I): left skull, right skull, crowned skull - three wither-skull models with burning trails (${r.fx})`);
  check(r.hits.some((h) => h.kind === 'skulls' && h.cause === 'magic') && p._effects.wither > 0, `they land and wither the player (${r.hits.length} hits)`);
}
{
  const r = await forced('reap', 7);
  check(r.hits.some((h) => h.t === 18 && h.a >= 15) && p._vel.x === 0, `REAPING SWEEP: the scepter sweeps the arc in front of him (${r.hits.map((h) => h.a.toFixed(0)).join(',')})`);
  const s = await forced('reap', -7);
  check(s.hits.length === 0, 'behind him it misses');
}
{
  const r = await forced('slam', 12, { after: 40 });
  check(r.hits.length === 1 && r.dmg > 0 && fxKinds.has(FXK.ring) && pid('wl_crack') && pid('wl_debris') && pid('wl_dust'),
    `GRAVE SLAM: the claw hits the floor and a shockwave rolls out over a grounded player (${r.dmg.toFixed(0)} dmg)`);
  const j = await forced('slam', 12, { after: 40, ground: false });
  check(j.hits.length === 0, 'jumping it dodges the wave');
}
{
  const r = await forced('beam', 18, { after: 30 });
  check(r.chargeMax >= 2.5 && r.beamMax >= 12 && r.beamTicks >= 50 && r.widthMax >= 1, `SOULFIRE BEAM: the light gathers at the crowned skull, then a beam model ${r.beamMax.toFixed(1)} blocks long rakes the floor for ${r.beamTicks} ticks`);
  check(r.hits.some((h) => h.kind === 'beam') && pid('wl_beam_spark') && pid('wl_charge_in') && sid('vorthanax.wl.beam') && sid('vorthanax.wl.beam_charge'),
    `the sweep burns the player in its path (${r.hits.filter((h) => h.kind === 'beam').length} hits)`);
  check(soul.getEntities({ type: 'vorthanax:wl_beam' }).length === 0, 'the beam model is gone when it ends');
}
{
  const r = await forced('legion', 14, { after: 30 });
  const ms = minionsNow();
  check(fxKinds.has(FXK.sigil) && pid('wl_warn_big') && ms.length === 2 && ms.every((e) => e.typeId === 'minecraft:wither_skeleton' && e.hasTag('vtx_summon') && e.hasTag(MINION)),
    `LEGION: sigils open round the player and ${ms.length} wither skeletons climb out (tagSummon'd to the arena)`);
  check(ms.every((e) => hd(e.location, p.location) < 9 && hd(e.location, CENTER) < 40), 'they rise round his prey, inside the hall');
}
for (const e of minionsNow()) e.kill();
// ---- stage II
{
  const s = await toStage(2);
  check(s.phase === 2 && s.titles.includes('STAGE II') && s.after === 'legion', `STAGE II: title card, then he calls the legion (${s.titles.join(' | ')}, ${s.after})`);
  await tickN(70);
  check(minionsNow().length === 3, `three wither skeletons this time (${minionsNow().length})`);
  for (const e of minionsNow()) e.kill();
}
{
  const r = await forced('skulls', 20, { after: 50 });
  check(r.fx === 6, `SKULL BARRAGE (II): two skulls from each head (${r.fx})`);
}
{
  const r = await forced('grip', 16, { after: 20, free: true });
  const caught = r.hits.find((h) => h.kind === 'grip');
  check(caught && pid('wl_chain') && p._effects.slowness > 0 && p._vel.z > 0.5, `CHAINS: still on the soul mark, the player is chained and hauled in (${caught?.a.toFixed(0)} dmg, pulled ${p._vel.z.toFixed(2)})`);
  const s = await forced('grip', 16, { after: 20, each: (k) => { if (k.attack?.t === 8) walk(p, soul, p.location.x + 5, 100, p.location.z); } });
  check(!s.hits.some((h) => h.kind === 'grip') && pid('wl_chain_spark'), 'stepping off the mark in time: the chain snaps on empty floor');
}
{
  const r = await forced('mist', 10, { after: 30 });
  check(r.hits.some((h) => h.kind === 'mist' || h.kind === undefined) && p._effects.wither > 0 && p._effects.slowness > 0 && pid('wl_pool'),
    'WITHER MIST: fields of mist settle round the player - withered, slowed and hurt');
  await tickN(260);
  SS.grantWard(p);
  const c0 = hitsOf(p).length;
  const w = await forced('mist', 10, { after: 40, prep: () => SS.grantWard(p) });
  check(SS.warded(p) && !('wither' in p._effects) && w.hits.length === 0 && hitsOf(p).length === c0 && pid('soul_cleanse'), 'a warded player burns the mist away untouched');
  await tickN(260);
}
// ---- stage III
{
  const t3 = system.currentTick;
  const wl = [...SS.WELLS].filter((w) => hd(w, CENTER) < 40).sort((a, b) => hd(a, p.location) - hd(b, p.location))[0];
  walk(p, soul, wl.x, wl.y, wl.z);
  walk(q, soul, CENTER.x + 9, 100, CENTER.z - 14);
  p._effects = {}; q._effects = {};
  const hq0 = hitsOf(q).length, hp0 = hitsOf(p).length;
  const s = await toStage(3);
  check(s.phase === 3 && s.titles.includes('STAGE III') && s.after === 'eclipse', `STAGE III: title card, then the eclipse (${s.titles.join(' | ')})`);
  let darkP = 0, maxRise = 0;
  const t2 = STATS.titles.length;
  await tickN(140, () => {
    const k = KJ(); if (!k) return false;
    watchFx();
    p._vel = { x: 0, y: 0, z: 0 }; q._vel = { x: 0, y: 0, z: 0 };
    if (p.location.x !== wl.x || p.location.z !== wl.z) walk(p, soul, wl.x, wl.y, wl.z);
    darkP = Math.max(darkP, p._effects.darkness ?? 0);
    if (k.attack?.kind !== 'eclipse') return false;
  });
  const fall = (x) => x.kind === 'eclipse' && x.t === 92;
  const qh = hitsOf(q).slice(hq0), ph = hitsOf(p).slice(hp0);
  check(STATS.titles.slice(t2).map(plain).includes('ECLIPSE') && fxKinds.has(FXK.eclipse) && pid('wl_corona') && darkP > 0, 'ECLIPSE: a black sun over the hall, darkness falls');
  check(fxKinds.has(FXK.pillar) && pid('wl_column') && pid('wl_warn'), 'soul pillars rain on marked spots');
  check(WLM.sheltered(soul, p) && !WLM.sheltered(soul, q), 'a Soul Well\'s light shelters; the open floor does not');
  check(qh.some(fall) && q._effects.wither > 0 && !ph.some(fall) && pid('soul_cleanse'),
    `when it breaks, the one in the open is struck and withered; the one in the well's light is spared (open: ${qh.filter(fall).map((x) => x.a.toFixed(0))}, well: ${ph.filter(fall).length})`);
  console.log(`   stage III eclipse took ${system.currentTick - t3} ticks`);
}
{
  const r = await forced('skulls', 20, { after: 60 });
  check(r.fx === 9 && r.hits.some((h) => h.kind === 'skulls'), `SKULL BARRAGE (III): three skulls from each head, the middle ones homing (${r.fx})`);
}
{
  const r = await forced('slam', 12, { after: 50 });
  check(r.hits.length >= 1 && fxKinds.has(FXK.pillar), 'GRAVE SLAM (III): two shockwaves and a ring of soul pillars');
}
{
  const r = await forced('beam', 18, { after: 30 });
  check(r.widthMax >= 1.3 && r.beamTicks >= 50, `SOULFIRE BEAM (III): wider (${r.widthMax.toFixed(1)}), out and back`);
}
for (const e of minionsNow()) e.kill();
const fxLeft = soul.getEntities({ type: 'vorthanax:wl_fx' });
await tickN(40);
check(soul.getEntities({ type: 'vorthanax:wl_fx' }).length === 0, `every effect model is cleaned up (${fxLeft.length} in flight a moment ago)`);

// ------------------------------------------------------------ 12. everyone leaves: he returns to his throne, wounds closed
{
  KJ().nextAttack = 30;
  KJ().e._hp = MAX_HP * 0.2;
  for (let i = 0; i < 3; i++) soul.spawnEntity('minecraft:wither_skeleton', { x: CENTER.x + i, y: 100, z: CENTER.z - 8 }).addTag(MINION);
  walk(p, soul, SITES.soulVillage.spot.x, SITES.soulVillage.spot.y, SITES.soulVillage.spot.z);
  walk(q, soul, SITES.soulVillage.spot.x + 3, SITES.soulVillage.spot.y, SITES.soulVillage.spot.z);
  let back = 0;
  await tickN(700, (t) => { const k = KJ(); if (k?.state === 'intro' && k.intro?.dormant) { back = t; return false; } });
  const e = lord(), k = KJ();
  check(back > 0 && e.hasTag(DORMANT) && hd(e.location, THRONE) < 1.2 && e._hp === MAX_HP && e._invuln === true,
    `with nobody left in the hall he goes back to his throne, asleep again, his wounds closed (hp ${e._hp})`);
  check(minionsNow().length === 0 && k.phase === 0 && e.getProperty('vorthanax:mode') === DATA.modes.dormant, 'his risen dead crumble; the soul fire goes out of him');
}

// ------------------------------------------------------------ 13. the real fight: three stages, to the end
walk(q, soul, SITES.soulVillage.spot.x + 3, SITES.soulVillage.spot.y, SITES.soulVillage.spot.z);
walk(p, soul, CENTER.x, 100, CENTER.z - 30);
await tickN(200, () => (KJ()?.state === 'fight' ? false : undefined));
check(KJ()?.state === 'fight' && KJ().phase === 1, 'walking back in wakes him again (stage I)');
p._hp = p._max = 1e9;
{
  const names = new Set(); const phases = new Set(); const acts = {}; let last = 0; let ticks = 0; let far = 0;
  const tt = system.currentTick;
  const titlesF = STATS.titles.length;
  STATS.damageToPlayers = 0;
  await tickN(20000, (t) => {
    const b = lord(); if (!b) return false;
    ticks++; watchFx();
    names.add(plain(b.nameTag));
    phases.add(b.getProperty('vorthanax:phase'));
    const a = b.getProperty('vorthanax:action');
    if (a !== last) { if (a) acts[a] = (acts[a] || 0) + 1; last = a; }
    far = Math.max(far, hd(b.location, CENTER));
    const ang = (t - tt) * 0.011, r = 9 + 22 * (0.5 + 0.5 * Math.sin((t - tt) / 230));
    if (t % 10 === 0) walk(p, soul, CENTER.x + Math.sin(ang) * r, 100, CENTER.z + Math.cos(ang) * r);
    if (t % 4 === 0) { const l = parts(); if (l.length) l[(t / 4) % l.length | 0].applyDamage(10, { cause: 'entityAttack', damagingEntity: p }); }
    if (t % 200 === 0) for (const e of minionsNow()) e.kill();
  });
  const actName = Object.fromEntries(Object.entries(A).map(([k, v]) => [v, k]));
  const ttlF = STATS.titles.slice(titlesF).map(plain);
  console.log('   stages seen:', [...phases].join(','), '| names:', [...names].join(' / '));
  console.log('   actions:', JSON.stringify(Object.fromEntries(Object.entries(acts).map(([k, v]) => [actName[k], v]))), `| furthest from the middle ${far.toFixed(1)}`);
  console.log('   titles:', ttlF.join(' | '));
  check(!lord(), `the Wither Lord was defeated (after ${ticks} ticks)`);
  check([1, 2, 3].every((s) => phases.has(s)) && ttlF.includes('STAGE II') && ttlF.includes('STAGE III'), 'went through stages I, II and III with their title cards');
  check([...names].every((n) => n.includes('Wither Lord')) && [...names].some((n) => n.includes('Stage III')), 'the boss bar always reads Wither Lord and shows Stage III');
  const used = Object.keys(acts).map((k) => actName[k]).filter((n) => n !== 'awaken');
  check(used.length >= 7 && acts[A.legion] > 0 && acts[A.eclipse] > 0, `he chose at least seven different attacks (${used.join(', ')})`);
  check(far < 40, `and never left his hall (furthest ${far.toFixed(1)})`);
}

// ------------------------------------------------------------ 14. the death scene + loot
{
  const xp1 = STATS.xp || 0, i1 = loot().length;
  let corpse = false, locked = false; const cc = [];
  await tickN(260, () => {
    const c = soul.getEntities({ type: 'vorthanax:witherlord_corpse' })[0];
    if (c) { corpse = true; const v = c.getProperty('vorthanax:charge'); if (v !== undefined && v !== cc.at(-1)) cc.push(v); }
    if (p._perm?.[2] === false) locked = true;
  });
  check(corpse && locked, 'the death plays on the corpse model, the player held for the cinematic');
  check(cc.includes(8) && cc.includes(0) && cc.length >= 4 && cc.at(-1) === 0, `the soul fire in him gutters and goes out (${cc.join('')})`);
  check(pid('wl_wail') && sid('vorthanax.wl.death') && STATS.titles.map(plain).includes('THE WITHER LORD HAS FALLEN'), 'the skulls wail one by one; title "THE WITHER LORD HAS FALLEN"');
  check(soul.getEntities({ type: 'vorthanax:witherlord_corpse' }).length === 0 && parts().length === 0 && minionsNow().length === 0, 'corpse, hitboxes and his risen dead cleaned up');
  check(p._perm[2] === true && p._cam === undefined, 'player released after the death scene');
  const c = (id) => counts(id, i1);
  check(c('vorthanax:dread_plate').some((n) => n >= 8 && n <= 12) && c('vorthanax:soul_ember').some((n) => n >= 16 && n <= 24),
    `8-12 Dread Plate and 16-24 Soul Embers (${c('vorthanax:dread_plate')}, ${c('vorthanax:soul_ember')})`);
  check(c('vorthanax:witherlord_helmet').length === 1 && PIECES.slice(1).every((x) => c(x).length === 0), 'the first time, the Crown-Helm of his armor');
  check(c('minecraft:nether_star').length === 1 && c('minecraft:netherite_ingot').some((n) => n >= 2 && n <= 3) && c('minecraft:enchanted_golden_apple').length === 1,
    'a Nether Star, 2-3 Netherite Ingots and an Enchanted Golden Apple');
  check((STATS.xp || 0) - xp1 === 150000, `150,000 XP, the richest hoard of the five realms (+${(STATS.xp || 0) - xp1})`);
  check(slainCount('witherlord') === 1, 'the realm remembers he fell (slain count 1)');
  await tickN(300);
  check(lords().length === 0, 'the throne stays empty: the guardian is not seated again once he has fallen');
}

// ------------------------------------------------------------ 15. the Hollow Crown: forged, refused, and calling him back
{
  give(p, 'vorthanax:soul_ember', 12); give(p, 'minecraft:gold_ingot', 4);
  SS.soulFolk().soul_archivist.options[1][2](p);
  check(invCount(p, 'vorthanax:hollow_crown') === 1 && invCount(p, 'vorthanax:soul_ember') === 2 && invCount(p, 'minecraft:gold_ingot') === 0,
    'with him fallen, Archivist Corvin forges a Hollow Crown for 10 Soul Embers and 4 gold');
  const cr = recipesFor('vorthanax:hollow_crown')[0];
  check(cr && Object.values(cr.key).map((k) => k.item ?? k).sort().join() === 'minecraft:gold_ingot,vorthanax:chiseled_soulspire,vorthanax:soul_ember', 'it can also be crafted from the realm\'s own materials');
  p._slots.Mainhand = new ItemStack(WLM.CROWN, 2);
  walk(p, ow, 400.5, 64, 380.5);
  await tickN(45);
  useHeld(p);
  await tickN(3);
  check(/Throne Hall/.test(lastMsg(p)) && p._slots.Mainhand.amount === 2, 'outside the Soulspire Expanse it only points to the Throne Hall');
  walk(p, soul, ALTAR.x, 100, ALTAR.z - 4);
  walk(q, soul, CENTER.x - 6, 100, CENTER.z - 20);
  await tickN(45);
  const diff = world.getDifficulty;
  world.getDifficulty = () => Difficulty.Peaceful;
  useHeld(p);
  await tickN(3);
  world.getDifficulty = diff;
  check(/Peaceful/.test(lastMsg(p)) && p._slots.Mainhand.amount === 2 && lords().length === 0, 'on Peaceful the crown stays cold');
  await tickN(45);
  const t1 = STATS.titles.length, sp0 = STATS.spawned[WL] || 0;
  useHeld(p);
  await tickN(3);
  check(p._slots.Mainhand?.amount === 1 && p._perm[2] === false && q._perm[2] === false, 'at the altar one crown is set down; everyone in the hall is held for the summoning');
  let rise = false, acts = [];
  await tickN(260, () => {
    const e = lord(); watchFx();
    if (e) { const a = e.getProperty('vorthanax:action'); if (a !== acts.at(-1)) acts.push(a); }
    if (fxKinds.has(FXK.pillar)) rise = true;
    if (KJ()?.state === 'fight') return false;
  });
  const e = lord(), k = KJ();
  check((STATS.spawned[WL] || 0) === sp0 + 1 && e && hd(e.location, THRONE) < 1.5 && rise && acts.includes(A.awaken),
    `the Wither Lord rises on his throne out of a pillar of soul fire (actions ${acts.join(',')})`);
  check(STATS.titles.slice(t1).map(plain).includes('THE WITHER LORD') && k?.state === 'fight' && !e.hasTag(GUARDIAN) && !e.hasTag(DORMANT) && e._invuln === false,
    'the title card, then the fight (no guardian, no sleep this time)');
  await tickN(10);
  check(p._perm[2] === true && q._perm[2] === true, 'both players are released');
  await tickN(45);
  useHeld(p);
  await tickN(3);
  check(/already holds his hall/.test(lastMsg(p)) && p._slots.Mainhand?.amount === 1 && lords().length === 1, 'a second crown is refused while he lives');
  const i2 = loot().length;
  e.applyDamage(MAX_HP * 2, { cause: 'entityAttack', damagingEntity: p });
  await tickN(260);
  const piece = PIECES.filter((x) => counts(x, i2).length);
  check(lords().length === 0 && piece.length === 1 && slainCount('witherlord') === 2 && counts('vorthanax:dread_plate', i2).length === 1,
    `he falls again and drops his hoard with a random piece of the armor (${piece.join(', ')}); slain count 2`);
}

// ------------------------------------------------------------ 16. the Wither Lord armor: its set bonus
{
  const wear = (ids) => { const S = ['Head', 'Chest', 'Legs', 'Feet']; S.forEach((s, i) => { p._slots[s] = ids[i] ? new ItemStack(ids[i], 1) : undefined; }); };
  const W = GEAR.WL_ARMOR;
  const it = (id) => ITEMS.get(id)?.components ?? {};
  const prot = W.map((id) => it(id)['minecraft:wearable']?.protection);
  const dur = W.map((id) => it(id)['minecraft:durability']?.max_durability);
  const hy = ['helmet', 'chestplate', 'leggings', 'boots'].map((x) => `vorthanax:hydra_${x}`);
  check(W.every((id) => ITEMS.has(id) && recipesFor(id).length === 1) && prot.join() === hy.map((id) => it(id)['minecraft:wearable']?.protection).join()
    && dur.every((d, i) => d > it(hy[i])['minecraft:durability'].max_durability) && W.every((id) => it(id)['minecraft:repairable']),
    `four pieces, each forged from Dread Plate: as protective as the Hydra armor (${prot.join('/')}), sturdier (${dur.join('/')}), repairable`);
  walk(p, soul, SITES.soulArrival.spot.x, SITES.soulArrival.spot.y, SITES.soulArrival.spot.z);
  p._hp = p._max = 20;
  const hurtEv = (cause) => { const e = { hurtEntity: p, damage: 1, damageSource: { cause }, cancel: false }; world.beforeEvents.entityHurt.fire(e, 'minecraft:player'); return e.cancel; };
  wear([W[0]]);
  p._effects.wither = 100;
  await tickN(10);
  check(GEAR.wlPieces(p) === 1 && !hurtEv('wither') && p._effects.wither > 0, 'one piece: no bonus yet');
  wear([W[0], W[1]]);
  await tickN(10);
  check(GEAR.wlPieces(p) === 2 && hurtEv('wither') && !hurtEv('entityAttack') && !('wither' in p._effects) && !p._effects.resistance, 'two pieces: Witherproof - wither damage is cancelled, the effect cleared (other damage still lands)');
  wear(['vorthanax:hydra_helmet', W[1], W[2], W[3]]);
  await tickN(10);
  check(GEAR.wlPieces(p) === 3 && hurtEv('wither'), 'they mix with the Hydra armor (Hydra helmet + three pieces: still Witherproof)');
  wear(W);
  const mob = soul.spawnEntity('vorthanax:ashbound', { x: p.location.x + 2, y: p.location.y, z: p.location.z });
  const vil = soul.spawnEntity('minecraft:villager_v2', { x: p.location.x - 2, y: p.location.y, z: p.location.z }); vil.addTag('vtx_resident');
  const far = soul.spawnEntity('vorthanax:gloom_hound', { x: p.location.x + 9, y: p.location.y, z: p.location.z });
  mob._hp = mob._max = 1000;
  await tickN(42);
  check(GEAR.wlPieces(p) === 4 && p._effects.resistance > 0 && mob._hp <= 1000 - 2 * GEAR.AURA.dmg && vil._hp === vil._max && far._hp === far._max && pid('soul_ward'),
    `all four: Resistance I and the Soulfire Aura - a monster close by burns (${1000 - mob._hp} dmg), villagers and monsters further off are untouched`);
  const m0 = mob._hp;
  p._hp = 5;
  await tickN(6);
  check(p._effects.absorption > 0 && p._effects.regeneration > 0 && m0 - mob._hp >= GEAR.RITE.dmg && (mob._vel.x !== 0 || mob._vel.z !== 0) && GEAR.riteCooldown(p) > 2000,
    'LAST RITE: under 3 hearts a soul nova hurls back and burns what is close, Absorption II and Regeneration II');
  delete p._effects.absorption; p._hp = 5;
  await tickN(10);
  check(!p._effects.absorption, 'once every two minutes');
  for (const x of [mob, vil, far]) if (x.isValid) x.remove();
  wear([]);
  p._hp = p._max = 1e9;
}

// ------------------------------------------------------------ 17. the codex and the locator bar
{
  const pages = codex.codexChapters().flatMap((c) => c.pages.map((pg) => [c.id, pg]));
  const pg = (id) => pages.find(([, x]) => x.id === id)?.[1];
  const txt = (id) => (pg(id) ? plain(codex.pageText(pg(id), p)) : '');
  const bosses = codex.codexChapters().find((c) => c.id === 'bosses').pages.map((x) => x.id);
  check(bosses.at(-1) === 'boss:witherlord', `the Wither Lord's page closes the kaiju chapter (${bosses.map((x) => x.slice(5)).join(', ')})`);
  const bt = txt('boss:witherlord');
  check(['4,500 health', 'Skull Barrage', 'Reaping Sweep', 'Grave Slam', 'Soulfire Beam', 'Legion', 'Wither Mist', 'Chains', 'Eclipse', 'Soul Wells', 'Hollow Crown',
    'Dread Plate', '150,000 XP', `${Math.floor(CENTER.x)}, ${Math.floor(CENTER.y)}, ${Math.floor(CENTER.z)}`].every((w) => bt.includes(w)), 'it describes him: health, every attack, the wells, the crown, the drops, where');
  const rt = txt('realms:soul');
  check(rkItems.every((i) => rt.includes(codex.nameOf(i))) && rt.includes(`${Math.floor(SITES.soulArrival.spot.x)}, ${Math.floor(SITES.soulArrival.spot.y)}`),
    'the realm page lists the landmarks and writes the Soul Key recipe out from the recipe file');
  const ids = ['start:soul', 'realms:soul', 'portals:soul', 'folk:veyla', 'folk:corvin', 'boss:witherlord', 'gear:witherlord'];
  check(ids.every((id) => txt(id).length > 120 && !/undefined|NaN|\[object/.test(txt(id))), `seven pages: ${ids.join(', ')}`);
  check(txt('gear:witherlord').includes('Witherproof') && txt('gear:witherlord').includes('Last Rite') && W_ICONS(), 'the armor page explains the set bonus, every page icon is in the resource pack');
  const d = wps.bossWaypointDefs().get(WL);
  check(d?.icon === 'textures/ui/vorthanax/wp_witherlord' && rpHas(d.icon), 'the locator bar knows him by his own skull icon');
}
function W_ICONS() {
  return ['textures/ui/vorthanax/wp_witherlord', 'textures/items/vorthanax_soul_key', 'textures/items/vorthanax_hollow_crown', 'textures/items/vorthanax_soul_ember',
    'textures/items/vorthanax_dread_plate', 'textures/items/vorthanax_witherlord_chestplate'].every(rpHas);
}

report();
