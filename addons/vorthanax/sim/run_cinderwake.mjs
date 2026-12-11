// Cinderwake, the Reef Leviathan: the Sunken Bell hints and summon at the Bell Altar, the rise from
// the deep, the body-part hitboxes, the Cinder Lance charge wave, swimming in deep water and walking
// on the reef, the three stages, the death scene and loot, the one-boss rule and the spawn-egg path.
// Runs against the real main.js (which imports cinderwake.js and kaiju_core.js).
// Usage: node run_cinderwake.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import path from 'path';
import { fileURLToPath } from 'url';
import { setup } from './harness.mjs';

const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, tide } = await setup();
const { ItemStack } = mc;
const here = path.dirname(fileURLToPath(import.meta.url));
const { SITES } = await import(path.join(here, 'bp', 'lib.js'));
const { CINDERWAKE_DATA } = await import(path.join(here, 'bp', 'cinderwake_pose_data.js'));
const S = SITES.reefArena;
const ALTAR = S.altar, EM = S.emerge;
// the real Leviathan Reef: four arena tiles the realm script lays out when someone is in the sea
const SPOT = S.spot, REEF = SPOT.y;
const tilesPlaced = () => ['nw', 'ne', 'sw', 'se'].every((k) => tide._structs.some((x) => x.id === `vorthanax:reef_arena_${k}`));
const cw = () => tide.getEntities({ type: 'vorthanax:cinderwake' })[0];
const parts = () => tide.getEntities({ type: 'vorthanax:cinderwake_part' });
const lastMsg = (p) => (p._msgs || []).at(-1) || '';
const plain = (s) => s.replace(/§./g, '');
await tickN(10);

// ------------------------------------------------------------ 1. the Sunken Bell points the way
const p = addPlayer('Alex', { x: 0, y: 64, z: 0 }, ow);
p._slots.Mainhand = new ItemStack('vorthanax:sunken_bell', 2);
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(3);
check(plain(lastMsg(p)).includes('Leviathan Reef') && plain(lastMsg(p)).includes('Tidewake Sea'), 'outside the sea the bell names the Leviathan Reef');
p.teleport({ x: ALTAR.x + 150, y: 62, z: ALTAR.z }, { dimension: tide });
await tickN(1200, () => (tilesPlaced() ? false : undefined));
check(tilesPlaced(), `the realm lays out all four Leviathan Reef tiles (${tide._structs.length} structures placed)`);
await tickN(45);
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(3);
check(/\d+ blocks away/.test(lastMsg(p)), `far from the altar it gives the distance ("${plain(lastMsg(p)).slice(0, 70)}...")`);
check(p._slots.Mainhand?.amount === 2, 'no bell is used up by a hint');

// ------------------------------------------------------------ 2. ring the bell: it rises from the deep
check(tide.getBlock({ x: SPOT.x, y: REEF - 1, z: SPOT.z })?.typeId !== 'minecraft:air' && tide.getBlock({ x: SPOT.x, y: REEF, z: SPOT.z })?.typeId === 'minecraft:air',
  `the altar spot stands on the reef dais (y ${REEF})`);
p.teleport({ x: SPOT.x, y: REEF, z: SPOT.z }, { dimension: tide });
await tickN(45);
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(3);
check(p._slots.Mainhand?.amount === 1, 'one Sunken Bell consumed');
check(p._perm && p._perm[2] === false, 'player locked into the summoning cinematic');
let minY = 1e9, maxCharge = 0, emergeSeen = false;
await tickN(150, () => {
  const t = cw();
  if (!t) return;
  minY = Math.min(minY, t.location.y);
  maxCharge = Math.max(maxCharge, t.getProperty('vorthanax:charge') ?? 0);
  if (t.getProperty('vorthanax:action') === CINDERWAKE_DATA.actions.emerge) emergeSeen = true;
});
const C = cw();
check(!!C, 'Cinderwake spawned at the reef');
check(C && Math.hypot(C.location.x - EM.x, C.location.z - EM.z) < 4, 'it surfaces at the emerge point');
check(emergeSeen, 'the emerge animation plays');
check(minY < 62 - 20, `it rises up out of the deep (lowest y ${minY.toFixed(1)})`);
check(C && C._invuln === true, 'invulnerable during its entrance');
await tickN(120, () => { const t = cw(); if (t) maxCharge = Math.max(maxCharge, t.getProperty('vorthanax:charge') ?? 0); });
check(maxCharge === 8, 'its vents and maw blaze during the entrance roar');
check(p._perm[2] === true && p._cam === undefined, 'player released when the entrance ends');
check(C && plain(C.nameTag).includes('Cinderwake'), `boss bar name is set ("${C && plain(C.nameTag)}")`);
check(C && C._invuln === false && C.getProperty('vorthanax:phase') === 1, 'vulnerable and in stage I once the fight starts');
await tickN(20);
const ps = parts();
check(ps.length === CINDERWAKE_DATA.parts.length && ps.length >= 30, `${ps.length} body-part hitboxes follow the body`);
check(ps.every((x) => x.hasTag(`vtxo:${C.id}`)) && new Set(ps.map((x) => x.getTags().find((t) => t.startsWith('vtxn:')))).size === ps.length,
  'every hitbox is tagged to its owner with a unique part name');
// hitboxes spread over the whole model: head out front, fluke out back, feet low, vents high
const loc = (n) => ps.find((x) => x.hasTag(`vtxn:${n}`))?.location;
const span = Math.hypot(loc('snout').x - loc('fluke').x, loc('snout').z - loc('fluke').z);
check(span > 30, `hitboxes cover the full body length (snout to fluke ${span.toFixed(1)} blocks)`);
check(loc('foot_fl').y < loc('back_m').y - 5, 'feet hitboxes sit low, back hitboxes high');

// ------------------------------------------------------------ 3. a hit on any part hurts the boss (throat sac x2)
p._slots.Mainhand = new ItemStack('minecraft:netherite_sword');
let hp0 = C._hp;
parts().find((x) => x.hasTag('vtxn:throat')).applyDamage(10, { cause: 'entityAttack', damagingEntity: p });
const dThroat = hp0 - C._hp;
hp0 = C._hp;
parts().find((x) => x.hasTag('vtxn:tail3')).applyDamage(10, { cause: 'entityAttack', damagingEntity: p });
const dTail = hp0 - C._hp;
check(dThroat > dTail && dTail > 0, `the glowing throat sac is a weak spot (${dThroat.toFixed(1)} vs tail ${dTail.toFixed(1)})`);
check(parts().every((x) => x._hp === x._max), 'hitboxes reset their own health (they never die)');
// a piercing Cinder Lance through the whole body counts the boss once, not once per hitbox
{
  await tickN(70);
  const chest = parts().find((x) => x.hasTag('vtxn:flank_fl')).location;
  p.teleport({ x: chest.x + 14, y: chest.y, z: chest.z }, { dimension: tide });
  const eye = p.getHeadLocation();
  const d = { x: chest.x - eye.x, y: chest.y + 2 - eye.y, z: chest.z - eye.z }; const L = Math.hypot(d.x, d.y, d.z);
  p._view = { x: d.x / L, y: d.y / L, z: d.z / L };
  const n0 = STATS.dmg.length;
  const lance = new ItemStack('vorthanax:cinder_lance'); p._slots.Mainhand = lance;
  world.afterEvents.itemUse.fire({ source: p, itemStack: lance });
  await tickN(12);
  const lanceHits = STATS.dmg.slice(n0).filter((x) => x[3] === p.id && x[0] === 'vorthanax:cinderwake_part');
  check(lanceHits.length === 1, `the Cinder Lance pierces the body but hits the boss once (${lanceHits.length} hit)`);
  p._view = { x: 0, y: 0, z: 1 };
}

// ------------------------------------------------------------ 3b. sneak up behind it: the tail sweeps around
p._hp = p._max = 1e9;
let swept = false; const dmg0 = STATS.damageToPlayers;
await tickN(400, () => {
  const b = cw(); if (!b) return false;
  if (b.getProperty('vorthanax:action') === CINDERWAKE_DATA.actions.tail_sweep) swept = true;
  const yaw = b.getRotation().y * Math.PI / 180, f = { x: -Math.sin(yaw), z: Math.cos(yaw) };
  if (!swept || system.currentTick % 5 === 0) p.teleport({ x: b.location.x - f.x * 22, y: b.location.y, z: b.location.z - f.z * 22 }, { dimension: tide });
  if (swept && STATS.damageToPlayers > dmg0) return false;
});
check(swept && STATS.damageToPlayers > dmg0, 'standing behind it draws a tail sweep that connects');

// ------------------------------------------------------------ 3c. knocked out to sea: it swims back and climbs onto the reef
{
  const b = cw();
  b.teleport({ x: ALTAR.x, y: 50, z: ALTAR.z + 55 });
  p.teleport({ x: SPOT.x, y: 57, z: SPOT.z - 30 }, { dimension: tide });   // wading in the lagoon behind the dais
  let swim = 0, swimY = [], ashore = false, ashoreD = 0;
  await tickN(1400, () => {
    const k = cw(); if (!k) return false;
    const mode = k.getProperty('vorthanax:mode');
    if (mode === CINDERWAKE_DATA.modes.swim) { swim++; swimY.push(k.location.y); }
    if (swim > 40 && mode === CINDERWAKE_DATA.modes.walk && k.location.z < SPOT.z + 4) {
      ashore = true; ashoreD = Math.hypot(k.location.x - SPOT.x, k.location.z - SPOT.z); return false; }
  });
  const sy = swimY.length ? swimY.reduce((a, v) => a + v, 0) / swimY.length : 0;
  console.log(`   swam ${swim} ticks at mean y ${sy.toFixed(1)}; climbed over the reef: ${ashore} (${ashoreD.toFixed(1)} blocks from the altar spot)`);
  check(swim > 40 && Math.abs(sy - (62 - 7.5)) < 1.5, 'in open water it swims with its back awash (body 7.5 blocks under the surface)');
  check(ashore, 'it swims back and hauls itself up over the reef to reach a player in the lagoon');
}

// ------------------------------------------------------------ 4. the fight: stages, attacks, swimming, the Cinder Lance
p._hp = p._max = 1e9;
const names = new Set(); const phases = new Set(); const acts = {}; let lastAct = 0; let ticks = 0;
let swimTicks = 0, landTicks = 0, beamTicks = 0, maxY = -1e9, minYf = 1e9, lastCharge = 0;
const seqs = []; let seq;
const t0 = system.currentTick;
const A = CINDERWAKE_DATA.actions;
STATS.damageToPlayers = 0;
await tickN(20000, (t) => {
  const b = cw();
  if (!b) return false;
  ticks++;
  names.add(plain(b.nameTag));
  phases.add(b.getProperty('vorthanax:phase'));
  const a = b.getProperty('vorthanax:action');
  if (a !== lastAct) { if (a) acts[a] = (acts[a] || 0) + 1; if (a === A.breath) { seq = []; seqs.push(seq); } lastAct = a; }
  const ch = b.getProperty('vorthanax:charge') ?? 0;
  if (ch !== lastCharge) { if (a === A.breath && ch > lastCharge && seq) seq.push(ch); lastCharge = ch; }
  if (a === A.breath && ch === 8) beamTicks++;
  const mode = b.getProperty('vorthanax:mode');
  if (mode === CINDERWAKE_DATA.modes.swim) swimTicks++;
  if (mode === CINDERWAKE_DATA.modes.walk) landTicks++;
  maxY = Math.max(maxY, b.location.y); minYf = Math.min(minYf, b.location.y);
  // the player kites it: out over the open sea just south of the dais, then back on the reef and lagoon
  const phaseLeg = Math.floor((t - t0) / 700) % 2;
  const centre = phaseLeg === 0 ? { x: ALTAR.x, z: ALTAR.z + 45 } : { x: ALTAR.x, z: ALTAR.z - 6 };
  const ang = (t - t0) * 0.02;
  const r = 14 + 14 * (0.5 + 0.5 * Math.sin((t - t0) / 200));
  if (t % 10 === 0) p.teleport({ x: centre.x + Math.sin(ang) * r, y: phaseLeg === 0 ? 62 : REEF, z: centre.z + Math.cos(ang) * r }, { dimension: tide });
  // (a hit every 6 ticks: the fight lasts long enough that the rarer picks - the bite needs the player 14-34 blocks
  //  straight ahead - come up every run, not on a lucky roll)
  //  and softer hits until it has walked the dais for a while (or 6000 ticks pass): it spends most reef legs swimming
  //  the lagoon, so a fight cut short could end with too few walk ticks to show it ever comes ashore)
  const dmg = landTicks > 150 || t - t0 > 6000 ? 9 : 4;
  if (t % 6 === 0) { const l = parts(); if (l.length) l[(t / 6) % l.length | 0].applyDamage(dmg, { cause: 'entityAttack', damagingEntity: p }); }
});
const actName = Object.fromEntries(Object.entries(A).map(([k, v]) => [v, k]));
console.log('   stages seen:', [...phases].join(','), '| names:', [...names].join(' / '));
console.log('   actions:', JSON.stringify(Object.fromEntries(Object.entries(acts).map(([k, v]) => [actName[k], v]))));
console.log(`   swim ticks ${swimTicks}, walk ticks ${landTicks}, y range ${minYf.toFixed(1)}..${maxY.toFixed(1)}, lance charge orders ${seqs.map((q) => q.join('')).join(' ')}`);
check(!cw(), `Cinderwake was defeated (after ${ticks} ticks)`);
check([1, 2, 3].every((s) => phases.has(s)), 'went through stages I, II and III');
check([...names].every((n) => n.includes('Cinderwake')) && [...names].some((n) => n.includes('III')), 'boss bar always reads Cinderwake and shows Stage III');
const used = Object.keys(acts).map((k) => actName[k]).filter((n) => n !== 'emerge');
check(used.length >= 5, `used at least five different attacks (${used.join(', ')})`);
check(acts[A.breath] > 0 && beamTicks > 20, `fired the Cinder Lance (${acts[A.breath] || 0} times, ${beamTicks} beam ticks)`);
const fullSeqs = seqs.filter((q) => q[0] === 1);   // (the first lance may already be charging when this loop starts)
// (a stage change may cut a charge short - it still has to climb in order)
check(fullSeqs.some((q) => q.join('') === '12345678') && fullSeqs.every((q) => '12345678'.startsWith(q.join(''))),
  'the lance charge wave climbs vent by vent, 1 to 8');
check(acts[A.tidal_crash] > 0, 'unleashed a tidal crash in stage II+');
check(landTicks > 100, `it stalks across the lagoon and the dais (${landTicks} walk ticks, ${swimTicks} swim ticks)`);
check(minYf > 62 - 7.5 - 26 && maxY < REEF + 6, 'it never sinks through the seabed or floats off into the sky');
check(STATS.damageToPlayers > 0, 'its attacks hurt the player');

// ------------------------------------------------------------ 5. the death scene + loot
const xp0 = STATS.xp || 0;
let corpse = false, locked = false;
await tickN(260, () => { if (tide.getEntities({ type: 'vorthanax:cinderwake_corpse' }).length) corpse = true; if (p._perm[2] === false) locked = true; });
check(corpse, 'the collapse plays on the corpse model');
check(locked, 'death cinematic locks the player');
check(tide.getEntities({ type: 'vorthanax:cinderwake_corpse' }).length === 0 && parts().length === 0, 'corpse and hitboxes cleaned up');
check(p._perm[2] === true && p._cam === undefined, 'player released after the death scene');
const loot = STATS.items || [];
check(loot.some((i) => i.startsWith('vorthanax:leviathan_pearl')), 'Leviathan Pearl dropped');
check(loot.some((i) => /vorthanax:(cinder_lance|reefsplitter|tidecaller)/.test(i)), 'a leviathan weapon dropped');
check(loot.some((i) => i.startsWith('vorthanax:tide_scale')) && loot.some((i) => i.startsWith('minecraft:heart_of_the_sea')), 'tide scales and a heart of the sea dropped');
check((STATS.xp || 0) - xp0 >= 100000, `110,000 XP sprayed out in legal orb sizes (+${(STATS.xp || 0) - xp0})`);

// ------------------------------------------------------------ 6. one boss at a time (unless Kaiju Rivalry is on)
const ti = tide.spawnEntity('vorthanax:titan', { x: ALTAR.x + 30, y: REEF, z: ALTAR.z });
await tickN(460);   // its own entrance cinematic plays first
p.teleport({ x: SPOT.x, y: REEF, z: SPOT.z }, { dimension: tide });
p._slots.Mainhand = new ItemStack('vorthanax:sunken_bell', 1);
await tickN(45);
const nMsg = (p._msgs || []).length;
world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(3);
if ((p._msgs || []).length === nMsg) console.log('   (no reply) perm', JSON.stringify(p._perm), 'at', JSON.stringify(p.location), 'titan', ti.isValid, JSON.stringify(ti.location));
check(!cw() && /titan fights nearby/.test(lastMsg(p)) && p._slots.Mainhand?.amount === 1, `the bell refuses while another titan fights nearby ("${plain(lastMsg(p)).slice(0, 60)}")`);
ti.remove();
for (const e of tide.getEntities({ type: 'vorthanax:titan_part' })) e.remove();
await tickN(400);

// ------------------------------------------------------------ 7. spawn-egg Cinderwake + rejoin restore
const egg = tide.spawnEntity('vorthanax:cinderwake', { x: ALTAR.x + 4, y: REEF, z: ALTAR.z + 4 });
await tickN(420);
check(egg.isValid && egg.getProperty('vorthanax:phase') >= 1 && egg._invuln === false, 'a spawn-egg Cinderwake rises and starts its fight');
check(egg.getDynamicProperty('vtx:home') !== undefined, 'it remembers its home spot');
p.inputPermissions.setPermissionCategory(2, false); p.inputPermissions.setPermissionCategory(1, false);
world.afterEvents.playerSpawn.fire({ player: p, initialSpawn: true });
await tickN(30);
check(p._perm[2] === true && p._perm[1] === true, 'a player who left mid-cinematic gets control back on rejoin');
egg.remove();

report();
