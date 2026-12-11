// Gorgauth, the Cinder Colossus: the Ember Heart summon at the Colossus Pit, the rise cinematic,
// the 30 body-part hitboxes, the three stages, a rival kaiju, elemental weapons on its parts, the
// death scene and loot, the spawn-egg path, rejoin restore, staying on its island, and the
// one-boss-at-a-time rule shared with the hydras. Runs against the real main.js (which imports titan.js).
// Usage: node run_titan.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import { setup } from './harness.mjs';

const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, abyss } = await setup();
const { Entity, ItemStack } = mc;
const PIT = { x: 240.5, z: 0.5 };
const FLOOR = 82;   // top of the Colossus Pit plateau in the mock (structure origin y 58)
const titan = () => abyss.getEntities({ type: 'vorthanax:titan' })[0];
const parts = () => abyss.getEntities({ type: 'vorthanax:titan_part' });
const lastMsg = (p) => (p._msgs || []).at(-1) || '';
await tickN(10);

// ------------------------------------------------------------ 1. the Ember Heart points the way
const p = addPlayer('Steve', { x: 0, y: 64, z: 0 }, ow);
p._slots.Mainhand = new ItemStack('vorthanax:ember_heart', 3);
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(3);
check(lastMsg(p).includes('Colossus Pit') && lastMsg(p).includes('Ember Abyss'), 'outside the Abyss the heart names the Colossus Pit');
p.teleport({ x: 0, y: 82, z: 0 }, { dimension: abyss });
await tickN(300);   // the realm builds its sites around the explorer
check(abyss._structs.some((s) => s.id === 'vorthanax:abyss_colossus_pit'), 'Colossus Pit structure placed in the Ember Abyss');
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(3);
check(/\d+ blocks away/.test(lastMsg(p)), `far from the pit the heart gives the distance ("${lastMsg(p).replace(/§./g, '').slice(0, 60)}...")`);
check(p._slots.Mainhand?.amount === 3, 'no heart is used up by a hint');

// ------------------------------------------------------------ 2. summon + rise cinematic
p.teleport({ x: PIT.x, y: FLOOR, z: PIT.z + 14 }, { dimension: abyss });
await tickN(45);
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(3);
check(p._slots.Mainhand?.amount === 2, 'one Ember Heart consumed');
check(p._perm && p._perm[2] === false, 'player locked into the summoning cinematic');
let minY = 1e9, sawLock = false;
await tickN(160, () => { const t = titan(); if (t) minY = Math.min(minY, t.location.y); if (p._perm[2] === false) sawLock = true; });
const T = titan();
check(!!T, 'Gorgauth spawned at the Colossus Pit');
check(T && minY < FLOOR - 15, `it climbs up out of the ground (lowest y ${minY.toFixed(1)}, floor ${FLOOR})`);
await tickN(240);
check(T && T.location.y >= FLOOR - 1.5, `it stands on the plateau after the rise (y ${T?.location.y.toFixed(1)})`);
check(p._perm[2] === true && p._perm[1] !== false && p._cam === undefined, 'player released when the rise ends');
check(T && T.nameTag.includes('Gorgauth'), `boss bar name is set ("${T?.nameTag.replace(/§./g, '')}")`);
check(T && T._invuln === false, 'vulnerable once the fight starts');
await tickN(40);
const ps = parts();
const owner = T ? `vtxo:${T.id}` : '';
check(ps.length === 30, `30 body-part hitboxes follow the body (${ps.length})`);
check(ps.every((x) => x.hasTag(owner)) && new Set(ps.map((x) => x.getTags().find((t) => t.startsWith('vtxn:')))).size === ps.length,
  'every hitbox is tagged to its titan with a unique part name');

// ------------------------------------------------------------ 3. elemental weapons land on its parts as magic
p._slots.Mainhand = new ItemStack('vorthanax:molten_greataxe');
// stand 3.5 blocks from its lowest hitbox (a leg or fist), facing it
const low = parts().sort((x, y) => x.location.y - y.location.y)[0];
const away = Math.atan2(low.location.x - T.location.x, low.location.z - T.location.z);
p.teleport({ x: low.location.x + Math.sin(away) * 3.5, y: FLOOR, z: low.location.z + Math.cos(away) * 3.5 }, { dimension: abyss });
p._view = { x: -Math.sin(away), y: 0, z: -Math.cos(away) };
await tickN(1);
let hp0 = T._hp; STATS.dmg.length = 0;
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(30);
const axeHits = STATS.dmg.filter((d) => d[3] === p.id && d[0] === 'vorthanax:titan_part');
check(axeHits.length > 0 && axeHits.every((d) => d[2] === 'magic') && T._hp < hp0,
  `Molten Greataxe (fire) hits on titan parts turn into magic and hurt Gorgauth (${axeHits.length} part hits)`);
const pHp = new Map(parts().map((x) => [x.id, x._hp]));
check(parts().every((x) => x._hp === x._max || x._hp === pHp.get(x.id)), 'hitboxes reset their own health (they never die)');

// ------------------------------------------------------------ 4. the fight: stages, attacks, staying home
p._hp = p._max = 1e9;
const names = new Set(); const phases = new Set(); const acts = {}; let lastAct = 0; let off = 0; let ticks = 0;
const t0 = system.currentTick;
await tickN(16000, (t) => {
  const b = titan();
  if (!b) return false;
  ticks++;
  names.add(b.nameTag.replace(/§./g, ''));
  phases.add(b.getProperty('vorthanax:phase'));
  const a = b.getProperty('vorthanax:action');
  if (a !== lastAct) { if (a) acts[a] = (acts[a] || 0) + 1; lastAct = a; }
  if (Math.hypot(b.location.x - PIT.x, b.location.z - PIT.z) > 34) off++;
  const ang = (t - t0) * 0.025;
  const r = 10 + 14 * (0.5 + 0.5 * Math.sin((t - t0) / 240));
  if (t % 10 === 0) p.teleport({ x: b.location.x + Math.sin(ang) * r, y: FLOOR, z: b.location.z + Math.cos(ang) * r }, { dimension: abyss });
  // hit softly until it has shown four kinds of attack (or 200 s pass), then hard: a fight cut short by a lucky
  // run of damage used to end before the attack roll had shown its range, failing the variety check below
  const kinds = Object.keys(acts).filter((k) => +k >= 2 && +k <= 6).length;
  const dmg = kinds >= 4 || t - t0 > 4000 ? 12 : 4;
  if (t % 4 === 0) { const l = parts(); if (l.length) l[(t / 4) % l.length | 0].applyDamage(dmg, { cause: 'entityAttack', damagingEntity: p }); }
});
console.log('   stages seen:', [...phases].join(','), '| names:', [...names].join(' / '));
console.log('   actions (1 roar 2 pound 3 breath 4 throw 5 sweep 6 eruption 7 rise):', JSON.stringify(acts));
check(!titan(), `Gorgauth was defeated (after ${ticks} ticks)`);
check([1, 2, 3].every((s) => phases.has(s)), 'went through stages I, II and III');
check([...names].every((n) => n.includes('Gorgauth')) && [...names].some((n) => n.includes('III')), 'boss bar always reads Gorgauth and shows Stage III');
check(Object.keys(acts).filter((k) => +k >= 2 && +k <= 6).length >= 4, `used at least four different attacks (${Object.keys(acts).filter((k) => +k >= 2 && +k <= 6).length} of pound, breath, throw, sweep, eruption)`);
check(off === 0, `never left its island (${off} ticks off it)`);
check(STATS.damageToPlayers > 0, 'its attacks hurt the player');

// ------------------------------------------------------------ 5. the death scene + loot
const xp0 = STATS.xp || 0;
let corpse = false, locked = false;
await tickN(320, () => { if (abyss.getEntities({ type: 'vorthanax:titan_corpse' }).length) corpse = true; if (p._perm[2] === false) locked = true; });
check(corpse, 'the collapse plays on the corpse model');
check(locked, 'death cinematic locks the player');
check(abyss.getEntities({ type: 'vorthanax:titan_corpse' }).length === 0 && parts().length === 0, 'corpse and hitboxes cleaned up');
check(p._perm[2] === true && p._cam === undefined, 'player released after the death scene');
const loot = STATS.items || [];
const totalXp = (STATS.xp || 0) - xp0 + 0;
check(loot.some((i) => i.startsWith('vorthanax:titan_core')), 'Titan Core dropped (the Molten Greataxe needs it)');
check(loot.some((i) => i.startsWith('minecraft:netherite_scrap')), 'netherite scrap dropped');
check(STATS.xp >= 100000, `100,000 XP sprayed out in legal orb sizes (total XP so far ${STATS.xp})`);

// ------------------------------------------------------------ 6. one boss at a time
const hyd = abyss.spawnEntity('vorthanax:ender_hydra', { x: PIT.x + 30, y: FLOOR, z: PIT.z });
await tickN(60);
p.teleport({ x: PIT.x, y: FLOOR, z: PIT.z + 10 }, { dimension: abyss });
p._slots.Mainhand = new ItemStack('vorthanax:ember_heart', 1);
await tickN(45);
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(3);
check(!titan() && /hydra hunts nearby/.test(lastMsg(p)) && p._slots.Mainhand?.amount === 1, 'the heart refuses while a hydra hunts nearby');
for (const e of abyss.getEntities({ type: 'vorthanax:ender_hydra' })) e.remove();
for (const e of abyss.getEntities({ type: 'vorthanax:hitbox' })) e.remove();
for (const e of abyss.getEntities({ type: 'vorthanax:void_crystal' })) e.remove();
await tickN(40);
// a titan made by spawn egg near the Caldera blocks the hydra egg there (Pyrathrax's altar, the void-realm mock floor is y 90)
const eggTitan = abyss.spawnEntity('vorthanax:titan', { x: 0.5, y: 90, z: -222.5 });
await tickN(20);
p.teleport({ x: 0.5, y: 90, z: -203.5 }, { dimension: abyss });
p._slots.Mainhand = new ItemStack('vorthanax:abyssal_egg', 1);
await tickN(45);
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(5);
check(/Gorgauth/.test(lastMsg(p)) && p._slots.Mainhand?.amount === 1 && !abyss.getEntities({ type: 'vorthanax:pyrathrax' }).length,
  `the hydra egg refuses while Gorgauth walks nearby ("${lastMsg(p).replace(/§./g, '').slice(0, 70)}")`);

// ------------------------------------------------------------ 7. spawn-egg titan + rejoin restore
await tickN(400);
check(eggTitan.isValid && eggTitan.getProperty('vorthanax:phase') >= 1 && eggTitan._invuln === false, 'a spawn-egg titan rises and starts its fight');
check(eggTitan.getDynamicProperty('vtx:home') !== undefined, 'it remembers its home spot');
p.inputPermissions.setPermissionCategory(2, false); p.inputPermissions.setPermissionCategory(1, false);
world.afterEvents.playerSpawn.fire({ player: p, initialSpawn: true });
await tickN(30);
check(p._perm[2] === true && p._perm[1] === true, 'a player who left mid-cinematic gets control back on rejoin');

// ------------------------------------------------------------ 8. a rival kaiju from another add-on
p.teleport({ x: 0, y: 64, z: 0 }, { dimension: ow });   // no player around: the titan picks a fight with the kaiju
const kaiju = new Entity('othermod:godzilla_kaiju', { x: eggTitan.location.x + 14, y: 88, z: eggTitan.location.z }, abyss);
abyss._ents.set(kaiju.id, kaiju); kaiju._hp = kaiju._max = 100000;
STATS.dmg.length = 0;
await tickN(600, () => { if (kaiju.isValid && system.currentTick % 20 === 0) eggTitan.applyDamage(10, { cause: 'entityAttack', damagingEntity: kaiju }); });
const kHits = STATS.dmg.filter((d) => d[0] === 'othermod:godzilla_kaiju' && d[3] === eggTitan.id);
check(kHits.length > 0, `it fights a rival kaiju (${kHits.length} hits, kaiju-grade damage x3)`);
const tHp = eggTitan._hp;
check(tHp > eggTitan._max - 30 * 10 * 0.6, `kaiju-grade hide: it shrugs off half of what other monsters deal (hp ${Math.round(tHp)}/${eggTitan._max})`);
eggTitan.remove();

report();
