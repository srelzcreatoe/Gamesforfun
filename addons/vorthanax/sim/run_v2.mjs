// Headless run of the built behavior-pack scripts against the API mock.
// Scenarios: Vorthanax fight + death in the Overworld, realm travel (Rift Key, gateway back,
// falling out of the sky), Pyrathrax summoned at the Caldera in the Ember Abyss.
// Usage: node run_v2.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import { setup } from './harness.mjs';

const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, rift, abyss } = await setup();
const { ItemStack } = mc;

/** fight whatever boss of `type` exists in `dim` until it dies */
async function fight(dim, type, p, maxTicks = 12000, floorY = 64, partType = 'vorthanax:hitbox') {
  const names = new Set(); let maxParts = 0; let deadAt = -1; const t0 = system.currentTick; let phaseLog = []; let last = -1;
  await tickN(maxTicks, (t) => {
    const h = dim.getEntities({ type })[0];
    if (h) {
      names.add(h.nameTag);
      const ph = h.getProperty('vorthanax:phase');
      if (ph !== last) { phaseLog.push(`t=${t - t0} phase=${ph} hp=${h._hp.toFixed(0)}`); last = ph; }
      const parts = dim.getEntities({ type: partType });
      maxParts = Math.max(maxParts, parts.length);
      if (t % 4 === 0 && parts.length) parts[Math.floor(Math.random() * parts.length)].applyDamage(12, { cause: 'entityAttack', damagingEntity: p });
      const cr = dim.getEntities({ type: 'vorthanax:void_crystal' });
      if (t % 100 === 0 && cr.length) cr[0].applyDamage(10, { cause: 'projectile', damagingEntity: p });
      // the fighter stays on the arena floor and circles the boss
      if (t % 40 === 0) p.teleport({ x: h.location.x + 10 * Math.cos(t / 90), y: floorY, z: h.location.z + 10 * Math.sin(t / 90) }, { dimension: dim });
    } else if (deadAt < 0 && t - t0 > 400) deadAt = t - t0;
    if (deadAt > 0 && t - t0 > deadAt + 260) return false;
  });
  return { names: [...names], maxParts, deadAt, phaseLog };
}

// ------------------------------------------------------------ 1. Vorthanax in the Overworld
const p = addPlayer('Steve', { x: 0, y: 64, z: 24 }, ow);
p._slots.Mainhand = new ItemStack('vorthanax:abyssal_egg', 1);
await tickN(10);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:abyssal_egg', 1) });
await tickN(5);
check(p._slots.Mainhand === undefined, 'abyssal egg consumed on use');
check(p._perm && p._perm[2] === false, 'player locked into the summoning cinematic');
const xp0 = STATS.xp || 0;
const r1 = await fight(ow, 'vorthanax:ender_hydra', p);
console.log('   phases:', r1.phaseLog.join(' | '));
console.log('   boss bar names:', r1.names);
check(r1.deadAt > 0, `Vorthanax was defeated (after ${r1.deadAt} ticks)`);
check(r1.names.length >= 3 && r1.names.every((n) => n.includes('Vorthanax')), 'boss bar name is set and always contains "Vorthanax"');
check(r1.names.some((n) => n.includes('Stage III')), 'boss bar shows Stage III');
check(r1.maxParts === 22, `22 hitbox parts followed the body (max alive ${r1.maxParts})`);
check((STATS.xp || 0) - xp0 === 60000, `60,000 XP dropped as orbs (got ${(STATS.xp || 0) - xp0})`);
check((STATS.blocksSet || []).some((b) => b.startsWith('vorthanax:hydra_egg@minecraft:overworld')), 'Hydra Egg block placed where it fell');
check((STATS.items || []).some((i) => i.startsWith('vorthanax:void_heart')), 'Void Heart dropped');
check(ow.getEntities({ type: 'vorthanax:corpse' }).length === 0 && ow.getEntities({ type: 'vorthanax:hitbox' }).length === 0, 'corpse and hitboxes cleaned up');
check(p._perm && p._perm[2] === true && p._cam === undefined, 'player released from the death cinematic');

// ------------------------------------------------------------ 2. Rift Key travel
p.teleport({ x: 40, y: 64, z: 40 }, { dimension: ow });
p._slots.Mainhand = new ItemStack('vorthanax:rift_key', 1);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:rift_key', 1) });
await tickN(120);
check(p.dimension === rift, `Rift Key took the player to the Shattered Rift (now in ${p.dimension.id})`);
check(rift._structs.some((s) => s.id === 'vorthanax:rift_arrival'), 'arrival isle built');
check(Math.abs(p.location.y - 81) < 2, `player stands on the arrival isle (y=${p.location.y.toFixed(1)})`);
await tickN(400, (t) => { if (t % 20 === 0) p.teleport({ x: p.location.x + 6, y: 81, z: p.location.z + 3 }, { dimension: rift }); });
check(rift._structs.some((s) => s.id === 'vorthanax:rift_throne'), 'Throne of Vorthanax built');
const isles = rift._structs.filter((s) => /isle|cloud/.test(s.id)).length;
check(isles >= 3, `floating isles / clouds scattered around the explorer (${isles})`);
const ret = p.getDynamicProperty('vtx:return');
check(typeof ret === 'string' && ret.includes('minecraft:overworld'), 'return point remembered');
// walk into the gateway
p.teleport({ x: 0.5, y: 81, z: 0.5 }, { dimension: rift });
rift._blocks.set('0,81,0', 'vorthanax:rift_portal');
await tickN(40);
check(p.dimension === ow && Math.abs(p.location.x - 40) < 1, 'gateway brought the player home');
// fall out of the Rift
p._slots.Mainhand = new ItemStack('vorthanax:rift_key', 1);
await tickN(100);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:rift_key', 1) });
await tickN(90);
check(p.dimension === rift, 'back in the Rift');
p.teleport({ x: 300, y: 1, z: 300 }, { dimension: rift });
await tickN(10);
check(p.dimension === ow && p.location.y > 250 && p._effects.slow_falling > 0, 'falling out of the Rift drops you into the Overworld sky with slow falling');

// ------------------------------------------------------------ 3. Pyrathrax at the Caldera
p._slots.Mainhand = new ItemStack('vorthanax:rift_key', 1);
await tickN(100);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:rift_key', 1) });
await tickN(90);
p._slots.Mainhand = new ItemStack('vorthanax:cinder_key', 1);
await tickN(90);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:cinder_key', 1) });
await tickN(120);
check(p.dimension === abyss, `Cinder Key opened the way to the Ember Abyss (now in ${p.dimension.id})`);
await tickN(200);
check(['nw', 'ne', 'sw', 'se'].every((k) => abyss._structs.some((s) => s.id === `vorthanax:abyss_caldera_${k}`)) && abyss._structs.some((s) => s.id === 'vorthanax:abyss_colossus_pit'),
  'Caldera (four tiles) and Colossus Pit built');
p._slots.Mainhand = new ItemStack('vorthanax:abyssal_egg', 1);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:abyssal_egg', 1) });
await tickN(5);
check(p._slots.Mainhand !== undefined && (p._msgs || []).some((m) => m.includes('Caldera')), 'egg refuses away from the Caldera and tells you where to go');
p.teleport({ x: 0.5, y: 90, z: -203.5 }, { dimension: abyss });   // the altar (the void-realm mock floor is y 90)
await tickN(45);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:abyssal_egg', 1) });
await tickN(80);
const pyr = abyss.getEntities({ type: 'vorthanax:pyrathrax' })[0];
check(!!pyr, 'Pyrathrax answered the egg at the Caldera');
const xp1 = STATS.xp || 0;
const r2 = await fight(abyss, 'vorthanax:pyrathrax', p, 16000, 90, 'vorthanax:pyrathrax_part');
console.log('   phases:', r2.phaseLog.join(' | '));
console.log('   boss bar names:', r2.names);
check(r2.deadAt > 0, `Pyrathrax was defeated (after ${r2.deadAt} ticks)`);
check(r2.names.every((n) => n.includes('Pyrathrax')), 'Pyrathrax boss bar name');
check((STATS.xp || 0) - xp1 === 90000, `90,000 XP dropped (got ${(STATS.xp || 0) - xp1})`);
check((STATS.blocksSet || []).some((b) => b.startsWith('vorthanax:cinder_egg@vorthanax:ember_abyss'))
  || (STATS.items || []).some((i) => i.startsWith('vorthanax:cinder_egg')), 'Cinder Egg placed (or handed to the fighter when only void is below)');
check((STATS.items || []).some((i) => i.startsWith('vorthanax:ember_heart')), 'Ember Heart dropped (summons the titan)');
check(STATS.explosions > 0, 'attacks exploded (no block breaking is checked by the explode() flag)');

// ------------------------------------------------------------ report
report();
