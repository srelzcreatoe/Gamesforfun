// The shared systems: permanent key portals (build, blocked space, travel both ways, the Cinder Key only in the
// Rift, mending, collapse, persistence), the Vorthanax Codex (first-spawn gift, the menus, every page), the
// creative test kit (/vorthanax:kit, scriptevent, enchantments, shulker box delivery and its fallbacks), boss
// waypoints on the locator bar (range, limits, errors, death / removal), the fixed realm time (lock, restore,
// split players, reload), the arena guard and the realm mob spawner (one test registration, here only).
// Usage: node run_systems.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// fixed random rolls: every run sees the same spawn spots and the same ambience
let seed = Number(process.env.SIM_SEED ?? 0x5eed1234);   // SIM_SEED=n tries other rolls
Math.random = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const { setup } = await import('./harness.mjs');
const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, rift, abyss, tide, scar } = await setup();
const ui = await import('@minecraft/server-ui');
const { ItemStack } = mc;
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'out');
const bp = (f) => path.join(here, 'bp', f);
const { SITES } = await import(bp('lib.js'));
const portals = await import(bp('portals.js'));
const codex = await import(bp('codex.js'));
const kit = await import(bp('kit.js'));
const wps = await import(bp('waypoints.js'));
const rtime = await import(bp('realm_time.js'));
const guard = await import(bp('arena_guard.js'));
const spawns = await import(bp('realm_spawns.js'));
const plain = (s) => String(s ?? '').replace(/§./g, '');
const msgs = (p) => (p._msgs || []).map(plain);
const blk = (d, x, y, z) => d.getBlock({ x, y, z }).typeId;
const near = (p, x, z, r = 1) => Math.hypot(p.location.x - x, p.location.z - z) <= r;
const trail = (p) => JSON.parse(p.getDynamicProperty('vtx:trail') ?? '[]');
const use = (p, id) => { const it = new ItemStack(id, 1); p._slots.Mainhand = it; world.afterEvents.itemUse.fire({ source: p, itemStack: it }); };
const walk = (p, d, x, y, z) => p.teleport({ x, y, z }, { dimension: d });
const leave = (p) => { p._valid = false; p.dimension._ents.delete(p.id); world.afterEvents.playerLeave.fire({ playerId: p.id, playerName: p.name }); };
const join = (p, d) => { p._valid = true; d._ents.set(p.id, p); p.dimension = d; world.afterEvents.playerSpawn.fire({ player: p, initialSpawn: false }); };
const walkJson = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walkJson(path.join(d, e.name)) : e.name.endsWith('.json') ? [path.join(d, e.name)] : []);
const rpHas = (tex) => fs.existsSync(path.join(OUT, 'Vorthanax_RP', `${tex}.png`));

// the add-on's enchantable items, as the game would see them (minecraft:enchantable slot)
globalThis.__ITEM_SLOTS = {};
for (const f of walkJson(path.join(OUT, 'Vorthanax_BP', 'items'))) {
  const it = JSON.parse(fs.readFileSync(f, 'utf8'))['minecraft:item'];
  const en = it?.components?.['minecraft:enchantable'];
  if (en) globalThis.__ITEM_SLOTS[it.description.identifier] = en.slot;
}
const recipesFor = (id) => walkJson(path.join(OUT, 'Vorthanax_BP', 'recipes')).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')))
  .map((j) => j['minecraft:recipe_shaped'] ?? j['minecraft:recipe_shapeless']).filter((r) => r && [].concat(r.result).some((x) => (x.item ?? x) === id));

// ------------------------------------------------------------ 0. startup: the custom command
const commands = [];
system.beforeEvents.startup.fire({
  customCommandRegistry: { registerCommand: (def, cb) => commands.push({ def, cb }), registerEnum: () => {} },
  blockComponentRegistry: { registerCustomComponent: () => {} },
  itemComponentRegistry: { registerCustomComponent: () => {} },
});
const kitCmd = commands.find((c) => c.def.name === 'vorthanax:kit');
check(!!kitCmd, '/vorthanax:kit is registered at startup');
check(kitCmd?.def.permissionLevel === mc.CommandPermissionLevel.GameDirectors && kitCmd?.def.cheatsRequired === true
  && kitCmd?.def.optionalParameters?.[0]?.type === mc.CustomCommandParamType.PlayerSelector, 'operators only, cheats on, an optional player target');
const fn = path.join(OUT, 'Vorthanax_BP', 'functions', 'vorthanax', 'kit.mcfunction');
check(fs.existsSync(fn) && /^scriptevent vorthanax:kit$/m.test(fs.readFileSync(fn, 'utf8')), '/function vorthanax/kit runs scriptevent vorthanax:kit');
// the pack's own realm creatures (rift_life.js, abyss_life.js, realm4.js, ...) are add-on entities in the add-on's
// realms only, and every one carries the vtx_realm_hostile family (the arena guard clears that family)
const ownMobs = spawns.realmMobs();
check(ownMobs.every((m) => m.typeId.startsWith('vorthanax:') && String(m.dim).startsWith('vorthanax:')),
  `the pack registers realm mobs only in its own realms (${ownMobs.length})`);
check(ownMobs.every((m) => (globalThis.__FAMILIES?.[m.typeId] ?? []).includes('vtx_realm_hostile')),
  'every registered realm creature is of the vtx_realm_hostile family');
for (const [dim, n] of [['vorthanax:tidewake_sea', 4], ['vorthanax:glowscar_wastes', 4]])
  check(ownMobs.filter((m) => m.dim === dim).length >= n, `${dim.split(':')[1]} registers its own ${n}+ creatures`);
await tickN(10);

// ------------------------------------------------------------ 1. the Vorthanax Codex
const p = addPlayer('Ari', { x: 0.5, y: 64, z: 0.5 }, ow);
const books = (q) => Object.values(q.getComponent('minecraft:inventory').container._items).filter((i) => i.typeId === 'vorthanax:realm_codex').length;
world.afterEvents.playerSpawn.fire({ player: p, initialSpawn: true });
await tickN(45);
check(books(p) === 1 && msgs(p).some((m) => m.includes('Vorthanax Codex')), 'a new player is handed the Vorthanax Codex on first spawn');
world.afterEvents.playerSpawn.fire({ player: p, initialSpawn: true });
world.afterEvents.playerSpawn.fire({ player: p, initialSpawn: false });
await tickN(45);
check(books(p) === 1, 'only once (the gift is remembered on the player)');
const cr = recipesFor('vorthanax:realm_codex');
check(cr.length === 1 && cr[0].ingredients?.map((i) => i.item ?? i).sort().join() === 'minecraft:book,minecraft:ender_pearl', 'crafted (shapeless) from a book and an ender pearl');
let n0 = ui.UI_LOG.length;
ui.ANSWERS.push('Realms & Keys', 'The Shattered Rift');
use(p, 'vorthanax:realm_codex');
await tickN(10);
const [menu, chap, page] = ui.UI_LOG.slice(n0);
check(menu?.title === 'vtxui§lVorthanax Codex', `using it opens the styled codex menu ("${menu?.title}")`);
const titles = codex.codexChapters().map((c) => c.title);
const CHAPTERS = ['Getting Started', 'Realms & Keys', 'Portals', 'The Kaiju', 'Realm Creatures', 'Realm Hazards', 'Folk & Trades',
  'Kaiju Rivalry', 'Gear & Weapons', 'Hatchlings', 'Test Kit'];
let inOrder = 0;   // the chapters in this order (other realms may add chapters of their own in between)
for (const t of titles) if (t === CHAPTERS[inOrder]) inOrder++;
check(inOrder === CHAPTERS.length && menu?.buttons.length === titles.length + 1, `the chapters in order, plus Close (${titles.join(' / ')})`);
check(chap?.title.startsWith('vtxui') && chap?.buttons.some((b) => b.includes('The Tidewake Sea')), 'a chapter lists its pages');
const rk = recipesFor('vorthanax:rift_key')[0];
const rkItems = Object.values(rk?.key ?? {}).map((k) => k.item ?? k);
check(page?.title.startsWith('vtxui') && rkItems.length > 0 && rkItems.every((i) => plain(page.body).includes(codex.nameOf(i))),
  `the Rift page writes the Rift Key recipe out from the recipe file (${rkItems.map(codex.nameOf).join(', ')})`);
check(plain(page?.body).includes(`${Math.floor(SITES.riftThrone.altar.x)}, ${Math.floor(SITES.riftThrone.altar.y)}, ${Math.floor(SITES.riftThrone.altar.z)}`), 'coordinates come from the sites table');
let bad = [], icons = [];
for (const c of codex.codexChapters()) {
  icons.push(c.icon);
  for (const pg of c.pages) {
    const t = codex.pageText(pg, p);
    icons.push(pg.icon ?? c.icon);
    if (t.length < 80 || /undefined|NaN|\[object|\?\s*health/.test(t)) bad.push(pg.id);
  }
}
check(bad.length === 0, `every page has real text (${bad.join(', ') || 'all fine'})`);
const missingIcons = icons.filter((i) => i && /vorthanax/.test(i) && !rpHas(i));
check(missingIcons.length === 0, `every chapter / page icon is in the resource pack (${missingIcons.join(', ') || 'all there'})`);
const ents = JSON.parse(fs.readFileSync(path.join(OUT, 'Vorthanax_BP', 'entities', 'vorthanax_skarnox.json'), 'utf8'))['minecraft:entity'];
const skHp = ents.components['minecraft:health'].max.toLocaleString('en-US');
const skPage = codex.codexChapters().find((c) => c.id === 'bosses').pages.find((x) => x.id === 'boss:skarnox');
check(plain(codex.pageText(skPage, p)).includes(`${skHp} health`), `boss pages read health from the entity files (Skarnox ${skHp})`);
codex.registerCodexPage('kit', { id: 'kit:extra', title: 'Extra', body: 'added later by another module' });
check(codex.codexChapters().find((c) => c.id === 'kit').pages.length === 2, 'registerCodexPage() adds pages from other modules');

// ------------------------------------------------------------ 2. permanent key portals
const R = (pred) => portals.allPortals().filter(pred);
rift._blocks.set('0,80,3', 'vorthanax:polished_voidstone');      // the arrival platforms (the mock's isles stop a block short)
abyss._blocks.set('0,80,3', 'vorthanax:cinder_stone');
walk(p, ow, 200.5, 64, 200.5); p.setRotation({ x: 0, y: 0 });     // looking +z
ow._blocks.set('199,65,203', 'minecraft:poppy');                 // flowers and grass do not stop it
ow._blocks.set('201,64,203', 'minecraft:short_grass');
use(p, 'vorthanax:rift_key');
await tickN(14);
check(blk(ow, 197, 64, 203) === 'vorthanax:chiseled_voidstone' && blk(ow, 199, 66, 203) !== 'vorthanax:rift_portal', 'the frame rises course by course before the sheet fills');
await tickN(50);
const P1 = R((P) => P.k === 'vorthanax:rift_key' && P.d === 'minecraft:overworld')[0];
check(P1 && P1.x === 197 && P1.y === 64 && P1.z === 203 && P1.ax === 'x' && P1.f === -1, `a Rift Gateway is recorded three blocks ahead (${JSON.stringify(P1)})`);
let gate = 0, frameOk = true;
for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) {
  const t = blk(ow, 197 + i, 64 + j, 203);
  const inner = i >= 1 && i <= 4 && j >= 1 && j <= 5;
  if (inner) gate += t === 'vorthanax:rift_portal' ? 1 : 0;
  else {
    const corner = (i === 0 || i === 5) && (j === 0 || j === 6);
    const want = corner ? 'vorthanax:chiseled_voidstone' : j === 0 ? 'vorthanax:polished_voidstone' : j === 6 && (i === 2 || i === 3) ? 'vorthanax:rift_crystal_block' : 'vorthanax:voidstone_bricks';
    if (t !== want) frameOk = false;
  }
}
check(frameOk && gate === 20, `voidstone frame (chiseled corners, polished base, rift crystal crown) around a 4 x 5 sheet of rift portal (${gate}/20)`);
check(['block.end_portal_frame.fill', 'block.end_portal.spawn', 'vorthanax.portal', 'vorthanax.gateway_open'].every((s) => STATS.sids.has(s))
  && ['vorthanax:dust', 'vorthanax:rift_small', 'vorthanax:vortex'].every((s) => STATS.pids.has(s)), 'built with sound and particles');
check(msgs(p).some((m) => m.includes('Rift Gateway stands')), 'the builder is told it stands for good');
check(p._slots.Mainhand?.typeId === 'vorthanax:rift_key', 'the key is never used up');
const stored = world.getDynamicProperty(`vtx:portal:${P1?.id}`);
check(typeof stored === 'string' && JSON.parse(stored).x === 197, 'the portal is saved in a world dynamic property');
await tickN(45);
use(p, 'vorthanax:rift_key');
await tickN(5);
check(msgs(p).at(-1).includes('already stands here') && R(() => true).length === 1, 'using the key next to it again builds nothing new');

// blocked: underground, and a log in the way
walk(p, ow, 200.5, 30, 260.5);
const setsB = (STATS.blocksSet || []).length;
await tickN(45);
use(p, 'vorthanax:rift_key');
await tickN(30);
check(msgs(p).at(-1).includes('no room for a gateway') && msgs(p).at(-1).includes('Find an open spot'), 'with no room the player is told to find an open spot');
check(R(() => true).length === 1 && (STATS.blocksSet || []).length === setsB, 'nothing is built or replaced');
walk(p, ow, 260.5, 64, 200.5); p.setRotation({ x: 0, y: 0 });
ow._blocks.set('260,66,203', 'minecraft:oak_log');
await tickN(20);
use(p, 'vorthanax:rift_key');
await tickN(60);
const P2 = R((P) => P.x !== 197)[0];
check(P2 && P2.z === 204 && blk(ow, 260, 66, 203) === 'minecraft:oak_log', `a log in the way moves the gateway a block further on (z ${P2?.z}), the log is untouched`);

// travel: in through the gateway, out through the realm's gateway
walk(p, ow, 200.5, 64, 200.5);
await tickN(45);
walk(p, ow, 199.5, 65, 203.5);                                  // step into the sheet
await tickN(80);
check(p.dimension === rift && near(p, SITES.riftArrival.spot.x, SITES.riftArrival.spot.z, 2), `walking in leads to the Rift arrival isle (${p.dimension.id})`);
const t1 = trail(p);
check(t1.length === 1 && t1[0].d === 'minecraft:overworld' && t1[0].x === 200 && t1[0].z === 201.5 && t1[0].ry === 180, `the way back is remembered: in front of the portal (${JSON.stringify(t1[0])})`);
rift._blocks.set('0,81,0', 'vorthanax:rift_portal');
walk(p, rift, 0.5, 81, 0.5);
await tickN(60);
check(p.dimension === ow && near(p, 200, 201.5, 0.1) && p.location.y === 64 && p.getRotation().y === 180, 'the arrival gateway brings you out in front of your portal, facing away from it');
check(trail(p).length === 0, 'the trail is used up');
// the key inside its realm leads back out as well
await tickN(60);
walk(p, ow, 200.5, 66, 203.5);
await tickN(80);
check(p.dimension === rift, 'the portal works again (no key needed)');
use(p, 'vorthanax:rift_key');
await tickN(90);
check(p.dimension === ow && near(p, 200, 201.5, 0.1), 'the Rift Key used inside the Rift also returns you to your portal');

// the Cinder Key: only inside the Rift; the Abyss gateway returns to that Rift portal
await tickN(45);
use(p, 'vorthanax:cinder_key');
await tickN(5);
check(msgs(p).at(-1).includes('only burns inside the Shattered Rift') && !R((P) => P.k === 'vorthanax:cinder_key').length, 'the Cinder Key refuses to build in the Overworld');
await tickN(60);
walk(p, ow, 200.5, 65, 203.5);
await tickN(80);
p.setRotation({ x: 0, y: 0 });
await tickN(45);
use(p, 'vorthanax:cinder_key');
await tickN(60);
const P3 = R((P) => P.k === 'vorthanax:cinder_key')[0];
check(P3 && P3.d === 'vorthanax:shattered_rift' && blk(rift, P3.x + 2, P3.y + 3, P3.z) === 'vorthanax:cinder_portal' && blk(rift, P3.x, P3.y + 2, P3.z) === 'vorthanax:cinder_bricks'
  && blk(rift, P3.x + 1, P3.y, P3.z) === 'vorthanax:cinder_stone' && blk(rift, P3.x + 2, P3.y + 6, P3.z) === 'vorthanax:ember_crystal_block', 'inside the Rift it raises a cinder-brick Cinder Gateway');
walk(p, rift, P3.x + 2.5, P3.y + 1, P3.z + 0.5);
await tickN(80);
check(p.dimension === abyss && near(p, SITES.abyssArrival.spot.x, SITES.abyssArrival.spot.z, 2), 'the Cinder Gateway leads to the Ember Abyss');
check(trail(p).length === 2 && trail(p)[1].d === 'vorthanax:shattered_rift', 'the trail now holds both portals');
abyss._blocks.set('0,81,0', 'vorthanax:cinder_portal');
walk(p, abyss, 0.5, 81, 0.5);
await tickN(60);
check(p.dimension === rift && near(p, P3.x + 3, P3.z + 0.5 - 2, 0.1), 'the Abyss gateway returns to the Rift portal');
await tickN(60);
walk(p, rift, 0.5, 81, 0.5);
await tickN(60);
check(p.dimension === ow && near(p, 200, 201.5, 0.1), '...and the Rift gateway from there to the Overworld portal');
await tickN(20);
p.setDynamicProperty('vtx:trail', undefined);
walk(p, abyss, 0.5, 81, 0.5);
await tickN(60);
check(p.dimension === rift && near(p, SITES.riftArrival.spot.x, SITES.riftArrival.spot.z, 2), 'with no trail the Abyss gateway falls back to the Rift arrival isle');
walk(p, ow, 200.5, 64, 200.5);

// mending and collapse
ow._blocks.set('199,67,203', 'minecraft:air');
await tickN(45);
use(p, 'vorthanax:rift_key');
await tickN(60);
check(blk(ow, 199, 67, 203) === 'vorthanax:rift_portal' && msgs(p).at(-1).includes('whole again'), 'a gap in the sheet is mended by using the key next to it');
ow._blocks.set('197,66,203', 'minecraft:air');                  // a frame block mined out
await tickN(25);
check(blk(ow, 199, 66, 203) === 'minecraft:air' && !R((P) => P.id === P1.id).length && world.getDynamicProperty(`vtx:portal:${P1.id}`) === undefined,
  'breaking the frame collapses the sheet and forgets the portal');
// a reload reads the portals back from the world
const fresh = await import(bp('portals.js') + '?reload');
check(fresh.allPortals().length === portals.allPortals().length && fresh.allPortals().some((P) => P.k === 'vorthanax:cinder_key' && P.d === 'vorthanax:shattered_rift'),
  `after a reload the portals are read back (${fresh.allPortals().length})`);
check(portals.portalDefs().map((d) => d.key.split(':')[1]).sort().join() === 'cinder_key,rift_key,scar_key,soul_key,tide_key', 'five keys registered through registerRealmPortal()');

// ------------------------------------------------------------ 3. the creative test kit
const inv = p.getComponent('minecraft:inventory').container;
inv._items = {};
walk(p, ow, 300.5, 64, 300.5);
const nb = (STATS.droppedBoxes || []).length;
const res = kitCmd.cb({ sourceEntity: p, sourceType: 'Entity' });
check(res.status === mc.CustomCommandStatus.Success, `the command answers "${res.message}"`);
await tickN(5);
const boxes = (STATS.droppedBoxes || []).slice(nb);
const NB = kit.kitLoads().length;   // the Armory, then as many Relics boxes as the add-on's gear needs
check(NB >= 2 && boxes.length === NB && boxes.every((b, i) => b.typeId === `minecraft:${kit.BOX_COLORS[i]}_shulker_box`), `${NB} shulker boxes dropped (${boxes.map((b) => b.typeId).join(', ')})`);
check(ow.getEntities({ type: 'minecraft:item', location: p.location, maxDistance: 3 }).length >= 2, 'the boxes lie at the player\'s feet as items');
check(msgs(p).at(-1).includes(`${NB} shulker boxes`), 'the player is told where they are');
const A = boxes[0]?._contents ?? [], Rl = boxes.slice(1).flatMap((b) => b._contents ?? []);
const E = (it) => Object.fromEntries((it?.getComponent('minecraft:enchantable')?.getEnchantments() ?? []).map((e) => [e.type.id.slice(10), e.level]));
const find = (list, id) => list.find((i) => i.typeId === id);
const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
check(same(E(find(A, 'minecraft:netherite_helmet')), { protection: 4, unbreaking: 3, mending: 1, thorns: 3, respiration: 3, aqua_affinity: 1 }), 'helmet: Protection IV, Unbreaking III, Mending, Thorns III, Respiration III, Aqua Affinity');
check(same(E(find(A, 'minecraft:netherite_leggings')), { protection: 4, unbreaking: 3, mending: 1, thorns: 3, swift_sneak: 3 }), 'leggings add Swift Sneak III');
check(same(E(find(A, 'minecraft:netherite_boots')), { protection: 4, unbreaking: 3, mending: 1, thorns: 3, feather_falling: 4, depth_strider: 3, soul_speed: 3 }), 'boots add Feather Falling IV, Depth Strider III, Soul Speed III');
check(same(E(find(A, 'minecraft:netherite_sword')), { sharpness: 5, looting: 3, fire_aspect: 2, knockback: 2, unbreaking: 3, mending: 1 }), 'sword: Sharpness V, Looting III, Fire Aspect II, Knockback II, Unbreaking III, Mending');
check(same(E(find(A, 'minecraft:netherite_pickaxe')), { efficiency: 5, fortune: 3, unbreaking: 3, mending: 1 }), 'pickaxe: Efficiency V, Fortune III');
check(same(E(find(A, 'minecraft:bow')), { power: 5, punch: 2, flame: 1, infinity: 1, unbreaking: 3 }), 'bow: Power V, Punch II, Flame, Infinity, Unbreaking III');
check(same(E(find(A, 'minecraft:trident')), { loyalty: 3, impaling: 5, channeling: 1, unbreaking: 3, mending: 1 }), 'trident: Loyalty III, Impaling V, Channeling');
check(['axe', 'shovel', 'hoe', 'crossbow', 'mace', 'shield', 'elytra'].every((n) => find(A, `minecraft:${n === 'axe' || n === 'shovel' || n === 'hoe' ? 'netherite_' + n : n}`))
  && find(A, 'minecraft:arrow')?.amount === 64 && A.filter((i) => i.typeId === 'minecraft:totem_of_undying').length === 2 && find(A, 'minecraft:enchanted_golden_apple')?.amount === 16,
  `the Armory holds the rest (${A.length} stacks)`);
const gearIds = Object.keys(globalThis.__ITEM_SLOTS);
const relicGear = Rl.filter((i) => i.typeId.startsWith('vorthanax:'));
check(relicGear.length >= 16 && relicGear.some((i) => i.typeId === 'vorthanax:hydra_chestplate') && relicGear.some((i) => i.typeId === 'vorthanax:fang_greatsword'), `the Relics box holds the Hydra armor and every boss weapon (${relicGear.length})`);
check(relicGear.filter((i) => gearIds.includes(i.typeId)).every((i) => Object.keys(E(i)).length >= 2), 'the add-on gear is enchanted where the item is enchantable');
check(Rl.filter((i) => /potion/.test(i.typeId)).length === 9 && Rl.some((i) => i.typeId === 'minecraft:splash_potion' && i._potion === 'strong_healing'), 'strong potions (splash healing, strength, swiftness, ...)');
const all = [...A, ...Rl];
let invalid = 0;
for (const it of all) for (const e of it.getComponent('minecraft:enchantable')?.getEnchantments() ?? []) if (e.level > e.type.maxLevel) invalid++;
check(invalid === 0 && all.length <= 27 * NB && boxes.every((b) => (b._contents ?? []).length <= 27), `nothing over its maximum level, everything fits in the ${NB} boxes`);
check(blk(ow, 301, 64, 300) === 'minecraft:air', 'no shulker box is left standing');
// the scriptevent route (what /function vorthanax/kit runs)
const nb2 = STATS.droppedBoxes.length;
system.afterEvents.scriptEventReceive.fire({ id: 'vorthanax:kit', sourceEntity: p, message: '' });
await tickN(5);
check(STATS.droppedBoxes.length === nb2 + NB, '/function vorthanax/kit (scriptevent vorthanax:kit) delivers it too');
// from a command block: the nearest player gets it
system.afterEvents.scriptEventReceive.fire({ id: 'vorthanax:kit', sourceBlock: ow.getBlock({ x: 305, y: 64, z: 300 }), message: '' });
await tickN(5);
check(STATS.droppedBoxes.length === nb2 + 2 * NB, 'run from a command block it goes to the nearest player');
// fallbacks: the break fails, tile drops are off, no free block
inv._items = {};
globalThis.__SETBLOCK_FAILS = true;
kitCmd.cb({ sourceEntity: p, sourceType: 'Entity' });
await tickN(5);
globalThis.__SETBLOCK_FAILS = false;
const loose = Object.values(inv._items);
check(loose.length === 36 && loose.some((i) => i.typeId === 'minecraft:netherite_sword') && blk(ow, 301, 64, 300) === 'minecraft:air',
  'if the box will not break it is cleared away and the items go into the inventory');
check(msgs(p).at(-1).includes('came loose') || msgs(p).at(-1).includes('inventory'), 'the player is told');
inv._items = {};
world.gameRules.doTileDrops = false;
const nb3 = STATS.droppedBoxes.length;
kitCmd.cb({ sourceEntity: p, sourceType: 'Entity' });
await tickN(5);
world.gameRules.doTileDrops = true;
check(STATS.droppedBoxes.length === nb3 && Object.keys(inv._items).length === 36, 'with doTileDrops off the items go straight to the inventory (extras at the feet)');
inv._items = {};
walk(p, ow, 300.5, 20, 300.5);
kitCmd.cb({ sourceEntity: p, sourceType: 'Entity' });
await tickN(5);
check(Object.keys(inv._items).length === 36 && msgs(p).at(-1).includes('no room for the boxes'), 'with no free block (inside stone) too');
check(kitCmd.cb({ sourceType: 'Server' }).status === mc.CustomCommandStatus.Failure, 'from the server console without a target it explains itself');
const other = addPlayer('Bo', { x: 320.5, y: 64, z: 300.5 }, ow);
const nb4 = STATS.droppedBoxes.length;
kitCmd.cb({ sourceType: 'Server' }, [other]);
await tickN(5);
check(STATS.droppedBoxes.length === nb4 + NB, '/vorthanax:kit <player> gives it to that player');
globalThis.__MISSING_ITEMS = ['minecraft:mace', 'minecraft:netherite_spear'];
check(!kit.kitLoads()[0].items.some((i) => i.typeId === 'minecraft:mace'), 'the mace (and spear) are left out on a game without them');
globalThis.__MISSING_ITEMS = [];
inv._items = {};
walk(p, ow, 200.5, 64, 230.5);

// ------------------------------------------------------------ 4. boss icons on the locator bar
const defs = wps.bossWaypointDefs();
check(['ender_hydra', 'pyrathrax', 'titan', 'cinderwake', 'skarnox', 'witherlord'].every((b) => defs.has(`vorthanax:${b}`) && rpHas(defs.get(`vorthanax:${b}`).icon)),
  'all six bosses have a head icon in the resource pack');
wps.registerBossWaypoint('minecraft:warden', { icon: 'textures/ui/vorthanax/wp_skarnox', color: { red: 0.1, green: 0.4, blue: 0.5 } });
other.teleport({ x: 700, y: 64, z: 700 }, { dimension: ow });
const r = addPlayer('Cy', { x: 0.5, y: 81, z: 3.5 }, rift);
const warden = ow.spawnEntity('minecraft:warden', { x: 230, y: 64, z: 260 });
await tickN(25);
const wpOf = (q) => q.locatorBar.getAllWaypoints();
check(wpOf(p).length === 1 && wpOf(p)[0].entity === warden, 'a boss gets a waypoint on the bar of a player close by');
const tsel = wpOf(p)[0]?.textureSelector.textureBoundsList;
check(tsel?.[0].texture.path === 'textures/ui/vorthanax/wp_skarnox' && tsel?.length === 3 && tsel[2].texture.iconWidth < tsel[0].texture.iconWidth, 'with its head icon, smaller further away');
check(wpOf(other).length === 0 && wpOf(r).length === 0, 'not for players beyond 256 blocks or in another dimension');
other.teleport({ x: 240, y: 64, z: 240 }, { dimension: ow });
await tickN(25);
check(wpOf(other).length === 1, 'a player walking into range gets it');
other.teleport({ x: 0.5, y: 81, z: 3.5 }, { dimension: rift });
await tickN(25);
check(wpOf(other).length === 0, 'and loses it when changing dimension');
// a full locator bar
const dummies = [];
for (let i = 0; i < 16; i++) { const d = ow.spawnEntity('minecraft:armor_stand', { x: 1000 + i, y: 64, z: 1000 }); const w = new mc.EntityWaypoint(d, { textureBoundsList: [{ lowerBound: 0, texture: mc.WaypointTexture.Square }] }, {}, { red: 1, green: 1, blue: 1 }); r.locatorBar.addWaypoint(w); dummies.push(w); }
r.teleport({ x: 225, y: 64, z: 255 }, { dimension: ow });
await tickN(45);
check(r.locatorBar.count === 16 && msgs(r).filter((m) => m.includes('locator bar is full')).length === 1, 'a full bar is left alone and the player is told once');
r.locatorBar.removeWaypoint(dummies[0]);
await tickN(25);
check(wpOf(r).includes(wps.trackedBosses().get(warden.id)?.wp), 'once there is room the boss marker is added');
const ravTex = 'textures/ui/vorthanax/wp_gorgauth_missing';
globalThis.__BAD_TEXTURES = [ravTex];
wps.registerBossWaypoint('minecraft:ravager', { icon: ravTex, color: { red: 0.9, green: 0.3, blue: 0.1 } });
const rav = ow.spawnEntity('minecraft:ravager', { x: 215, y: 64, z: 250 });
await tickN(25);
const rw = wps.trackedBosses().get(rav.id)?.wp;
check(rw && rw.textureSelector.textureBoundsList[0].texture === mc.WaypointTexture.Circle && rw.color.red === 0.9, 'a texture the client refuses falls back to a circle in the boss colour');
wps.trackedBosses().get(rav.id)?.shown.delete(p.id);              // forgotten who has it: shown again, never twice
await tickN(25);
check(wpOf(p).filter((w) => w === rw).length === 1, 'a marker a player already has is not added twice');
// death and removal
const before = STATS.waypointsRemoved || 0;
warden.kill();
await tickN(2);
check(wpOf(p).every((w) => w.entity !== warden) && wpOf(r).every((w) => w.entity !== warden) && !wps.trackedBosses().has(warden.id) && STATS.waypointsRemoved === before + 1,
  'when the boss dies its marker leaves every bar');
rav.remove();
await tickN(2);
check(wpOf(p).length === 0 && !wps.trackedBosses().has(rav.id), 'when it is removed (or unloads) too');
// a real boss
const hy = new mc.Entity('vorthanax:ender_hydra', { x: 210, y: 70, z: 280 }, ow);
hy.setDynamicProperty('vtx:init', true);
ow._ents.set(hy.id, hy);
await tickN(25);
check(wpOf(p).some((w) => w.entity === hy && w.textureSelector.textureBoundsList[0].texture.path === 'textures/ui/vorthanax/wp_vorthanax'), 'Vorthanax shows its own head');
hy.remove();
await tickN(60);
check(wpOf(p).length === 0, 'and it goes when Vorthanax does');
for (const w of dummies.slice(1)) r.locatorBar.removeWaypoint(w);

// ------------------------------------------------------------ 5. the fixed realm time
const everyone = [p, other, r];
walk(p, ow, 200.5, 64, 230.5); walk(other, ow, 205.5, 64, 230.5); walk(r, ow, 210.5, 64, 230.5);
await tickN(25);
world.gameRules.doDayLightCycle = true;
world.setAbsoluteTime(30000);
await tickN(1);
check(rtime.timeLock() === undefined && world.gameRules.doDayLightCycle, 'nothing is held in the Overworld');
walk(p, rift, 0.5, 81, 3.5);
walk(other, rift, 2.5, 81, 3.5);
await tickN(25);
check(rtime.timeLock() === undefined && world.gameRules.doDayLightCycle, 'players split between the Rift and the Overworld: time runs on');
const t0 = world.getAbsoluteTime();
walk(r, rift, 4.5, 81, 3.5);
await tickN(3);
const L = rtime.timeLock();
check(L && L.r === 'vorthanax:shattered_rift' && L.c === true && Math.abs(L.t - t0) <= 3, `everyone in the Rift: the clock is saved (${JSON.stringify(L)})`);
check(world.gameRules.doDayLightCycle === false && world.getTimeOfDay() === 18000, 'the daylight cycle stops at a starry midnight (18000)');
await tickN(200);
check(world.getTimeOfDay() === 18000, 'and stays there');
for (const q of everyone) walk(q, abyss, 0.5 + everyone.indexOf(q), 81, 3.5);
await tickN(3);
check(world.getTimeOfDay() === 12300 && rtime.timeLock()?.t === L.t && rtime.timeLock()?.r === 'vorthanax:ember_abyss', 'realm to realm: the Abyss holds its red dusk (12300), the saved clock is kept');
walk(p, ow, 200.5, 64, 230.5);
await tickN(3);
check(world.getAbsoluteTime() - L.t <= 3 && world.gameRules.doDayLightCycle === true && rtime.timeLock() === undefined, `one player steps out: the clock goes back exactly (${world.getAbsoluteTime()} vs ${L.t}) and the cycle runs again`);
for (const q of [other, r]) walk(q, ow, 205.5 + everyone.indexOf(q), 64, 230.5);
await tickN(25);
// a world whose cycle was already off stays off
world.gameRules.doDayLightCycle = false;
world.setAbsoluteTime(50000);
for (const q of everyone) walk(q, tide, 0.5 + everyone.indexOf(q), 65, -4.5);
await tickN(3);
check(world.getTimeOfDay() === 6000 && rtime.timeLock()?.c === false, 'the Tidewake Sea holds bright noon (6000)');
for (const q of everyone) walk(q, ow, 200.5 + everyone.indexOf(q), 64, 230.5);
await tickN(3);
check(world.getAbsoluteTime() === 50000 && world.gameRules.doDayLightCycle === false, 'a cycle that was off before stays off afterwards');
world.gameRules.doDayLightCycle = true;
// logging off / joining
for (const q of everyone) walk(q, scar, 0.5 + everyone.indexOf(q), 72, 0.5);
await tickN(3);
check(world.getTimeOfDay() === 10500, 'the Glowscar Wastes hold a hazy late afternoon (10500)');
const L2 = rtime.timeLock();
leave(other); leave(r);
await tickN(25);
check(world.getTimeOfDay() === 10500, 'players logging off from inside the realm keep the hold');
leave(p);
await tickN(25);
check(rtime.timeLock() !== undefined, 'with nobody online nothing changes');
p.dimension._ents.delete(p.id); p.location = { x: 200.5, y: 64, z: 230.5 };
join(p, ow);
await tickN(3);
check(rtime.timeLock() === undefined && Math.abs(world.getAbsoluteTime() - L2.t) <= 3 && world.gameRules.doDayLightCycle, 'someone joining outside the realm releases it');
// a reload in the middle of a hold: the saved lock is honoured
world.setDynamicProperty('vtx:timelock', JSON.stringify({ t: 77777, c: true, r: 'vorthanax:glowscar_wastes' }));
world.gameRules.doDayLightCycle = false;
await tickN(25);
check(world.getAbsoluteTime() >= 77777 && world.getAbsoluteTime() < 77777 + 25 && world.gameRules.doDayLightCycle === true && rtime.timeLock() === undefined,
  'after a reload mid-hold the Overworld clock is put back (never left frozen)');
join(other, ow); join(r, ow);
for (const q of [other, r]) q.teleport({ x: 210.5 + everyone.indexOf(q), y: 64, z: 230.5 }, { dimension: ow });
await tickN(5);

// ------------------------------------------------------------ 6. the arena guard
const throne = guard.arenaAt('vorthanax:shattered_rift', SITES.riftThrone.spot);
check(guard.arenas().length === 6 && throne?.name === 'Throne of Vorthanax', `six arenas (${guard.arenas().map((a) => a.name).join(', ')})`);
walk(r, rift, SITES.riftThrone.spot.x, SITES.riftThrone.spot.y, SITES.riftThrone.spot.z);
await tickN(10);
const T = SITES.riftThrone.spot;
const at = (dx, dz) => ({ x: T.x + dx, y: T.y, z: T.z + dz });
const ev0 = guard.evictedCount();
const ender = rift.spawnEntity('minecraft:enderman', at(4, 2));
const cow = rift.spawnEntity('minecraft:cow', at(-6, 3));
const outside = rift.spawnEntity('minecraft:cow', { x: T.x, y: T.y, z: throne.z0 - 20 });
const summon = rift.spawnEntity('minecraft:zombie', at(3, -3)); guard.tagSummon(summon, 'vorthanax:ender_hydra');
const folk = rift.spawnEntity('minecraft:villager_v2', at(-2, -2)); folk.addTag('vtx_npc:test');
const wolf = rift.spawnEntity('minecraft:wolf', at(5, 5)); wolf._tame = { isTamed: true };
const item = rift.spawnItem(new ItemStack('minecraft:diamond', 1), at(1, 1)); rift._ents.set(item.id, item);
const boss = rift.spawnEntity('vorthanax:ender_hydra', at(0, 8)); boss.setDynamicProperty('vtx:init', true);
await tickN(3);
check(!ender.isValid && !cow.isValid && guard.evictedCount() === ev0 + 2, 'mobs spawning in the Throne are cleared at once (an enderman, a cow)');
check(outside.isValid, 'outside the arena they are left alone');
check(summon.isValid && folk.isValid && wolf.isValid && item.isValid && boss.isValid && r.isValid, 'the boss, its tagged summons, folk, tamed pets, items and players stay');
boss.remove();
const sneak = new mc.Entity('minecraft:spider', at(-8, -8), rift); rift._ents.set(sneak.id, sneak);   // loaded with a chunk, no spawn event
await tickN(45);
check(!sneak.isValid, 'the sweep clears mobs that walked or loaded in');
const B = (typeId, tags = [], extra = {}) => { const e = new mc.Entity(typeId, at(0, 0), rift); for (const t of tags) e.addTag(t); Object.assign(e, extra); return guard.belongs(e, throne); };
check(['minecraft:player', 'minecraft:item', 'minecraft:xp_orb', 'minecraft:arrow', 'minecraft:armor_stand', 'vorthanax:pet_hydra', 'vorthanax:hitbox', 'vorthanax:titan_part', 'vorthanax:ender_hydra'].every((t) => B(t))
  && B('minecraft:iron_golem', ['vtx_guard']) && B('minecraft:villager_v2', ['vtx_resident']) && B('minecraft:villager_v2', ['vtx_npc:outpost_warden']) && B('minecraft:cat', [], { _tame: { isTamed: true } }),
  'never touched: players, items, xp, projectiles, Vorthanax entities (pets, boss parts), guards, residents and folk, tamed animals');
check(!B('minecraft:zombie') && !B('minecraft:creeper') && !B('minecraft:villager_v2') && !B('minecraft:sheep'), 'everything else has to go');
walk(r, abyss, SITES.abyssCaldera.spot.x, SITES.abyssCaldera.spot.y, SITES.abyssCaldera.spot.z);
const blaze = abyss.spawnEntity('minecraft:blaze', { x: SITES.abyssCaldera.spot.x + 5, y: SITES.abyssCaldera.spot.y, z: SITES.abyssCaldera.spot.z });
await tickN(3);
check(!blaze.isValid, 'the Caldera keeps blazes out too');

// ------------------------------------------------------------ 7. the realm mob spawner (a test registration)
walk(r, ow, 210.5, 64, 230.5);
const s = p;
walk(s, scar, 0.5, 72, 300.5);
spawns.clearRealmMobs('vorthanax:glowscar_wastes');      // the wastes' own creatures (realm4.js) make way for the test mobs
spawns.setRealmSpawnLimits({ perPlayer: spawns.LIMITS.perPlayer, perDim: spawns.LIMITS.perDim, chance: 1 }, 'vorthanax:glowscar_wastes');
spawns.registerRealmMob({ dim: 'vorthanax:glowscar_wastes', typeId: 'minecraft:husk', weight: 10, group: [2, 3], cap: 6, minDist: 16, maxDist: 40 });
spawns.registerRealmMob({ dim: 'vorthanax:glowscar_wastes', typeId: 'minecraft:stray', weight: 10, group: [1, 2], cap: 3, minDist: 16, maxDist: 40, night: true });
spawns.registerSafeZone('vorthanax:glowscar_wastes', { x: 0, y: 70, z: 262 }, 24);
world.setTimeOfDay(1000);
await tickN(1200);
const mobs = scar.getEntities({ tags: [spawns.TAG] });
const husks = mobs.filter((e) => e.typeId === 'minecraft:husk');
console.log('   spawned:', mobs.map((e) => `${e.typeId.slice(10)}@${e.location.x.toFixed(0)},${e.location.y},${e.location.z.toFixed(0)}`).join(' '));
check(husks.length >= 3 && husks.length <= 6, `husks spawn around the player up to their cap (${husks.length}/6, ${spawns.spawnedCount()} spawned)`);
check(!mobs.some((e) => e.typeId === 'minecraft:stray'), 'night-only mobs wait for the night');
check(mobs.every((e) => !guard.inArena('vorthanax:glowscar_wastes', e.location)), 'never inside Ground Zero (the arena is next door)');
check(mobs.every((e) => !spawns.inSafeZone('vorthanax:glowscar_wastes', e.location)), 'never inside a safe zone');
check(mobs.every((e) => { const d = Math.hypot(e.location.x - s.location.x, e.location.z - s.location.z); return d >= 14 && d <= 43; }), 'between minDist and maxDist from the player');
check(mobs.every((e) => e.isValid) && mobs.length <= spawns.LIMITS.perPlayer, 'the realm monster filter keeps them (tagged), the per-player cap holds');
world.setTimeOfDay(15000);
await tickN(800);
const strays = scar.getEntities({ tags: [spawns.TAG] }).filter((e) => e.typeId === 'minecraft:stray');
check(strays.length >= 1 && strays.length <= 3, `at night the strays come (${strays.length}/3)`);
check(scar.getEntities({ tags: [spawns.TAG] }).length <= spawns.LIMITS.perPlayer, `still no more than ${spawns.LIMITS.perPlayer} around one player`);
walk(s, scar, 2000.5, 72, 2000.5);
await tickN(100);
check(scar.getEntities({ tags: [spawns.TAG] }).every((e) => Math.hypot(e.location.x - 2000, e.location.z - 2000) < 128), 'mobs left far behind are cleared away');
walk(s, ow, 200.5, 64, 230.5);
world.setTimeOfDay(6000);
await tickN(100);
check(spawns.spawnedCount() > 0 && ow.getEntities({ tags: [spawns.TAG] }).length === 0, 'nothing spawns in dimensions without registered mobs');

report(false);
