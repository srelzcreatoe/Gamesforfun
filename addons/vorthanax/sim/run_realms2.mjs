// The Tidewake Sea and the Glowscar Wastes: key travel and arrival, the script-laid seabed / wasteland
// (ground one ring ahead of the water, chunk markers), the arena + vault sites, scattered towns and ruins,
// chests rolled from our loot tables, villagers / guards / named folk, the Harbor Master's and Warden's
// menus and trades, glow sludge, the monster filter, falling out of the world and the way home.
// Usage: node run_realms2.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import path from 'path';
import { fileURLToPath } from 'url';
import { setup } from './harness.mjs';
import * as ui from '@minecraft/server-ui';

const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, tide, scar } = await setup();
const { ItemStack } = mc;
const here = path.dirname(fileURLToPath(import.meta.url));
const { SITES } = await import(path.join(here, 'bp', 'lib.js'));
const { META2 } = await import(path.join(here, 'bp', 'realm2_data.js'));
const plain = (s) => (s || '').replace(/§./g, '');
const msgs = (p) => (p._msgs || []).map(plain);
const has = (d, name) => d._structs.some((s) => s.id === `vorthanax:${name}`);
const fills = (d) => [...(d._fillIdx?.values() ?? [])].flat();
const blockAt = (d, x, y, z) => d.getBlock({ x, y, z })?.typeId;
await tickN(10);

// ------------------------------------------------------------ 1. the Tide Key raises a gateway to the sea
const p = addPlayer('Alex', { x: 30, y: 64, z: 30 }, ow);
p._slots.Mainhand = new ItemStack('vorthanax:tide_key', 1);
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(60);
check(ow.getBlock({ x: 29, y: 67, z: 33 }).typeId === 'vorthanax:tide_portal' && ow.getBlock({ x: 27, y: 66, z: 33 }).typeId === 'vorthanax:reef_bricks',
  'the Tide Key raised a reef-brick gateway full of tide portal');
p.teleport({ x: 29.5, y: 65, z: 33.5 }, { dimension: ow });   // walk in
await tickN(140);
check(p.dimension === tide, `the Tide Gateway took the player to the Tidewake Sea (now in ${p.dimension.id})`);
check(STATS.titles.some((t) => plain(t).includes('TIDEWAKE SEA')), 'arrival title: THE TIDEWAKE SEA');
check(has(tide, 'tide_arrival'), 'the arrival harbor is built');
const A = SITES.tideArrival.spot;
check(Math.hypot(p.location.x - A.x, p.location.z - A.z) < 3 && Math.abs(p.location.y - A.y) < 2, `player lands on the harbor quay (y=${p.location.y.toFixed(1)})`);
const ret = p.getDynamicProperty('vtx:return');
check(typeof ret === 'string' && ret.includes('minecraft:overworld'), 'return point remembered');

// ------------------------------------------------------------ 2. the sea is laid around the explorer
await tickN(600, () => (['reef_arena_nw', 'reef_arena_ne', 'reef_arena_sw', 'reef_arena_se', 'sunken_citadel'].every((n) => has(tide, n)) ? false : undefined));
check(['reef_arena_nw', 'reef_arena_ne', 'reef_arena_sw', 'reef_arena_se'].every((n) => has(tide, n)), 'the four Leviathan Reef tiles are placed');
check(has(tide, 'sunken_citadel'), 'the Sunken Citadel is placed');
const cz = (s) => tide._structs.find((x) => x.id === `vorthanax:${s}`)?.loc;
check(JSON.stringify(cz('reef_arena_se')) === JSON.stringify(SITES.reefArena.origin), 'reef arena tile sits at its site origin');
// chunk markers: bedrock at y 0 (ground laid), the next one over (sea filled); seabed, then water to y 61
const mk = (x0, z0) => [blockAt(tide, x0, 0, z0), blockAt(tide, x0 + 1, 0, z0)];
const [g0, w0] = mk(0, 0);
check(g0 === 'minecraft:bedrock' && w0 === 'minecraft:bedrock', 'the chunk under the player carries both markers (ground laid, sea filled)');
const F = fills(tide);
check(F.some((f) => f[6] === 'minecraft:sand') && F.some((f) => f[6] === 'minecraft:water'), `the script laid sand and filled water (${F.length} fill volumes)`);
check(F.every((f) => (f[3] - f[0] + 1) * (f[4] - f[1] + 1) * (f[5] - f[2] + 1) <= 32768), 'every fill stays within the 32768-block limit');
// the ring rule: every watered chunk has ground under all 8 neighbours (the sea never spills into the void)
const watered = new Set(), grounded = new Set();
for (const f of F) { const k = `${f[0] >> 4},${f[2] >> 4}`; if (f[6] === 'minecraft:water') watered.add(k); if (f[6] === 'minecraft:sand' || f[6] === 'minecraft:bedrock') grounded.add(k); }
let spill = 0;
for (const k of watered) { const [x, z] = k.split(',').map(Number); for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (!grounded.has(`${x + dx},${z + dz}`)) spill++; }
check(watered.size > 20 && spill === 0, `ground runs a ring ahead of the water (${watered.size} sea chunks, ${spill} open edges)`);
// sail out: towns, ruins and reefs appear around the explorer
const n0 = tide._structs.length;
await tickN(900, (t) => { if (t % 20 === 0) p.teleport({ x: p.location.x - 9, y: 63, z: p.location.z + 5 }, { dimension: tide }); });
const scattered = tide._structs.slice(n0).map((s) => s.id.split(':')[1]).filter((n) => !n.startsWith('reef_arena') && n !== 'sunken_citadel');
console.log('   scattered:', scattered.join(', '));
check(scattered.length >= 3, `towns, wrecks and ruins scattered along the voyage (${scattered.length})`);
check(scattered.every((n) => META2[n] !== undefined || /coral|stack/.test(n)), 'every scattered piece is a known sea structure');

// ------------------------------------------------------------ 3. the harbor is alive: chests, villagers, guards, the Harbor Master
const rolls = STATS.lootRolls || [];
check(rolls.some((r) => r === 'vorthanax/chests/sea_common') && rolls.some((r) => r === 'vorthanax/chests/sea_vault'),
  `chests rolled from our sea loot tables (${[...new Set(rolls)].join(', ')})`);
const vill = tide.getEntities({ type: 'minecraft:villager_v2' });
check(vill.length >= META2.tide_arrival.villagers.length, `${vill.length} villagers live in the harbors`);
check(vill.every((v) => v._persist && /^minecraft:spawn_[a-z]+$/.test(v._spawnEvent || '')) && vill.every((v) => v.hasTag('vtx_resident')),
  'every villager is persistent, has a profession and is tagged as a resident');
check(new Set(vill.map((v) => v._spawnEvent)).size >= 4, `the harbor folk have different trades (${new Set(vill.map((v) => v._spawnEvent.slice(16))).size})`);
const maren = vill.find((v) => v.hasTag('vtx_npc:harbor_master'));
check(!!maren && plain(maren.nameTag) === 'Harbor Master Maren', 'Harbor Master Maren stands in the harbor office');
const guards = Object.values(tide._ents ? Object.fromEntries(tide._ents) : {}).filter((e) => e.isValid && e.hasTag && e.hasTag('vtx_guard'));
check(guards.length >= META2.tide_arrival.guards.length + META2.sunken_citadel.guards.length, `${guards.length} guards posted (iron golems in town, drowned in the citadel)`);

// ------------------------------------------------------------ 4. talking to the Harbor Master
const talk = async (npc, answers) => {
  ui.ANSWERS.push(...answers);
  const ev = { player: p, target: npc, cancel: false };
  world.beforeEvents.playerInteractWithEntity.fire(ev);
  await tickN(20);
  return ev;
};
p.teleport({ x: maren.location.x + 1, y: maren.location.y, z: maren.location.z }, { dimension: tide });
let n = ui.UI_LOG.length;
const ev = await talk(maren, ['Leviathan Reef']);
check(ev.cancel === true, 'talking to her opens her menu instead of the trade screen');
const menu = ui.UI_LOG[n];
check(menu && plain(menu.title).includes('Harbor Master Maren') && plain(menu.body).includes('Cinderwake') && menu.buttons.length >= 5,
  `her menu tells of Cinderwake and offers ${menu?.buttons.length} choices`);
check(menu && menu.title.startsWith('vtxui'), 'the menu uses the styled realm UI');
const reef = SITES.reefArena.spot;
check(msgs(p).some((m) => m.includes('Leviathan Reef') && m.includes(`${Math.floor(reef.x)}`) && /(north|south|east|west)/.test(m)),
  `she gives directions to the Leviathan Reef ("${msgs(p).at(-1)}")`);
// forging a bell: refused without the goods, then paid for
const inv = p.getComponent('minecraft:inventory').container;
await talk(maren, ['Forge a Sunken Bell']);
check(msgs(p).at(-1).includes('still need') && msgs(p).at(-1).includes('Heart of the Sea'), 'no bell without a Heart of the Sea, 16 prismarine shards and gold');
inv.setItem(3, new ItemStack('minecraft:heart_of_the_sea', 1));
inv.setItem(4, new ItemStack('minecraft:prismarine_shard', 20));
inv.setItem(5, new ItemStack('minecraft:gold_ingot', 4));
await talk(maren, ['Forge a Sunken Bell']);
const items = Object.values(inv._items);
check(items.some((i) => i.typeId === 'vorthanax:sunken_bell'), 'she forges a Sunken Bell');
check(!items.some((i) => i.typeId === 'minecraft:heart_of_the_sea') && items.find((i) => i.typeId === 'minecraft:prismarine_shard')?.amount === 4
  && !items.some((i) => i.typeId === 'minecraft:gold_ingot'), 'the trade takes exactly its price');
n = ui.UI_LOG.length;
await talk(maren, ['Fighting the Leviathan', 'Back', 'Farewell']);
check(ui.UI_LOG.slice(n).some((f) => plain(f.body).includes('throat')), 'she shares advice for the fight (the throat sac weak spot)');
check(ui.UI_LOG.slice(n).length === 3, 'Back returns to her menu');
world.setDynamicProperty('vtx:slain:cinderwake', 2);
n = ui.UI_LOG.length;
await talk(maren, []);
check(plain(ui.UI_LOG[n]?.body).includes('brought down') && plain(ui.UI_LOG[n]?.body).includes('2'), 'after the Leviathan falls she remembers it');

// ------------------------------------------------------------ 5. weapon abilities never hurt the harbor folk; monsters are kept out
const d0 = STATS.dmg.length;
p._slots.Mainhand = new ItemStack('vorthanax:reefsplitter');
p.teleport({ x: maren.location.x - 2, y: maren.location.y, z: maren.location.z }, { dimension: tide }); p._view = { x: 1, y: 0, z: 0 };
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(30);
check(!STATS.dmg.slice(d0).some((d) => d[0] === 'minecraft:villager_v2' || d[0] === 'minecraft:iron_golem'), 'a Tide Slam next to the Harbor Master leaves the townsfolk unharmed');
const zombie = tide.spawnEntity('minecraft:zombie', { x: p.location.x + 4, y: p.location.y, z: p.location.z });
const golem = guards.find((g) => g.typeId === 'minecraft:iron_golem');
await tickN(5);
check(!zombie.isValid, 'a stray zombie is kept out of the sea');
check(golem && golem.isValid, 'the harbor guards stay');

// ------------------------------------------------------------ 6. the Tide Key home, then the Scar Key to the wastes
p._slots.Mainhand = new ItemStack('vorthanax:tide_key', 1);
await tickN(90);
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(140);
check(p.dimension === ow && Math.hypot(p.location.x - 30, p.location.z - 31.5) < 1, 'the Tide Key used at sea brings the player back out in front of their gateway');
p._slots.Mainhand = new ItemStack('vorthanax:scar_key', 1);
await tickN(90);
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });   // facing away from the tide gateway
await tickN(60);
check(ow.getBlock({ x: 29, y: 67, z: 28 }).typeId === 'vorthanax:glowscar_portal', 'the Scar Key raised its own gateway');
p.teleport({ x: 29.5, y: 65, z: 28.5 }, { dimension: ow });
await tickN(140);
check(p.dimension === scar, `the Glowscar Gateway took the player to the Glowscar Wastes (now in ${p.dimension.id})`);
check(STATS.titles.some((t) => plain(t).includes('GLOWSCAR WASTES')), 'arrival title: THE GLOWSCAR WASTES');
check(has(scar, 'scar_arrival'), 'the survivor outpost is built');
await tickN(600, () => (['ground_zero_nw', 'ground_zero_ne', 'ground_zero_sw', 'ground_zero_se', 'reactor_vault'].every((x) => has(scar, x)) ? false : undefined));
check(['ground_zero_nw', 'ground_zero_ne', 'ground_zero_sw', 'ground_zero_se'].every((x) => has(scar, x)), 'the four Ground Zero crater tiles are placed');
const rv = scar._structs.find((s) => s.id === 'vorthanax:reactor_vault');
check(rv && rv.loc.y === 10 && rv.loc.x === SITES.reactorVault.origin.x, `the Reactor Vault is sunk to y ${rv?.loc.y} (its own offset)`);
const SF = fills(scar);
check(SF.some((f) => f[6] === 'vorthanax:scarstone') && SF.some((f) => f[6] === 'vorthanax:ashen_soil') && !SF.some((f) => f[6] === 'minecraft:water'),
  'the wastes are laid as scarstone and ashen soil, with no sea');
const kv = scar.getEntities({ type: 'minecraft:villager_v2' }).find((v) => v.hasTag('vtx_npc:outpost_warden'));
check(!!kv && plain(kv.nameTag) === 'Warden Kessa Vane', 'Warden Kessa Vane keeps the outpost');
const rolls2 = STATS.lootRolls || [];
check(rolls2.includes('vorthanax/chests/scar_common') && rolls2.includes('vorthanax/chests/scar_vault'), 'outpost and vault chests rolled from the wastes tables');
p.teleport({ x: kv.location.x + 1, y: kv.location.y, z: kv.location.z }, { dimension: scar });
n = ui.UI_LOG.length;
await talk(kv, ['Ground Zero']);
check(plain(ui.UI_LOG[n]?.body).includes('Skarnox'), 'the Warden tells of Skarnox');
check(msgs(p).at(-1).includes('Ground Zero') && /(north|south|east|west)/.test(msgs(p).at(-1)), `she points the way to Ground Zero ("${msgs(p).at(-1)}")`);
await talk(kv, ['Rig a Tyrant Lure']);
check(msgs(p).at(-1).includes('Fission Crystal'), 'a lure costs fission crystals, echo shards and iron');

// ------------------------------------------------------------ 7. hazards: glow sludge burns, the void returns you
const hp0 = p._hp;
const fx = Math.floor(p.location.x), fy = Math.floor(p.location.y), fz = Math.floor(p.location.z);
scar._blocks.set(`${fx},${fy - 1},${fz}`, 'vorthanax:glow_sludge');
await tickN(30);
check(p._hp < hp0 && p._effects.poison > 0, `standing in glow sludge burns and poisons (${(hp0 - p._hp).toFixed(0)} damage)`);
scar._blocks.delete(`${fx},${fy - 1},${fz}`);
p.teleport({ x: 500, y: 1, z: 500 }, { dimension: scar });
await tickN(20);
check(p.dimension === scar && Math.hypot(p.location.x - SITES.scarArrival.spot.x, p.location.z - SITES.scarArrival.spot.z) < 4 && p._effects.slow_falling > 0,
  'falling out of the wastes drops you back over the outpost with slow falling');
// home through the outpost gateway
p.teleport({ x: 0.5, y: 47, z: 0.5 }, { dimension: scar });
scar._blocks.set('0,47,0', 'vorthanax:glowscar_portal');
await tickN(80);
check(p.dimension === ow && Math.hypot(p.location.x - 30, p.location.z - 30.5) < 1, 'the outpost gateway leads home, out in front of the Glowscar Gateway');

report();
