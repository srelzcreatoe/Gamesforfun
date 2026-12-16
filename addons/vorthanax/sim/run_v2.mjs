// Headless run of the built behavior-pack scripts against the API mock.
// Scenarios: Vorthanax fight + death in the Overworld, realm travel (the Rift Key raises a portal, the gateway
// back, falling out of the sky), Pyrathrax summoned at the Caldera in the Ember Abyss.
// (portals in detail: run_systems.mjs)
// Usage: node run_v2.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import { setup } from './harness.mjs';

const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, rift, abyss } = await setup();
const { ItemStack } = mc;

/** fight whatever boss of `type` exists in `dim` until it dies */
async function fight(dim, type, p, maxTicks = 12000, floorY = 64, spy = undefined, partType = 'vorthanax:hitbox') {
  const names = new Set(); let maxParts = 0; let deadAt = -1; const t0 = system.currentTick; let phaseLog = []; let last = -1;
  await tickN(maxTicks, (t) => {
    const h = dim.getEntities({ type })[0];
    if (spy) spy(t, h);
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

// ------------------------------------------------------------ 2. Rift Key: a permanent portal, then travel
p.teleport({ x: 40, y: 64, z: 40 }, { dimension: ow, rotation: { x: 0, y: 0 } });
p._slots.Mainhand = new ItemStack('vorthanax:rift_key', 1);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:rift_key', 1) });
await tickN(60);
check(p.dimension === ow && ow.getBlock({ x: 39, y: 66, z: 43 }).typeId === 'vorthanax:rift_portal', 'the Rift Key raised a gateway three blocks ahead');
check(p._slots.Mainhand?.typeId === 'vorthanax:rift_key', 'the key is not used up');
p.teleport({ x: 39.5, y: 65, z: 43.5 }, { dimension: ow });   // walk into the sheet
await tickN(120);
check(p.dimension === rift, `the gateway took the player to the Shattered Rift (now in ${p.dimension.id})`);
check(rift._structs.some((s) => s.id === 'vorthanax:rift_arrival'), 'arrival isle built');
check(Math.abs(p.location.y - 81) < 2, `player stands on the arrival isle (y=${p.location.y.toFixed(1)})`);
await tickN(400, (t) => { if (t % 20 === 0) p.teleport({ x: p.location.x + 6, y: 81, z: p.location.z + 3 }, { dimension: rift }); });
const tiles = ['nw', 'ne', 'sw', 'se'].filter((k) => rift._structs.some((s) => s.id === `vorthanax:rift_throne_${k}`));
check(tiles.length === 4, `Throne of Vorthanax built from its four 64-block tiles (${tiles.join(',')})`);
const isles = rift._structs.filter((s) => /isle|cloud/.test(s.id)).length;
check(isles >= 3, `floating isles / clouds scattered around the explorer (${isles})`);
const ret = p.getDynamicProperty('vtx:return');
check(typeof ret === 'string' && ret.includes('minecraft:overworld'), 'return point remembered');
// walk into the gateway
p.teleport({ x: 0.5, y: 81, z: 0.5 }, { dimension: rift });
rift._blocks.set('0,81,0', 'vorthanax:rift_portal');
await tickN(40);
check(p.dimension === ow && Math.abs(p.location.x - 40) < 1 && Math.abs(p.location.z - 41.5) < 1, 'gateway brought the player back out in front of their portal');
// fall out of the Rift (back in through the portal, no key needed)
await tickN(60);
p.teleport({ x: 39.5, y: 66, z: 43.5 }, { dimension: ow });
await tickN(90);
check(p.dimension === rift, 'back in the Rift');
p.teleport({ x: 300, y: 1, z: 300 }, { dimension: rift });
await tickN(10);
check(p.dimension === ow && p.location.y > 250 && p._effects.slow_falling > 0, 'falling out of the Rift drops you into the Overworld sky with slow falling');

// ------------------------------------------------------------ 3. Pyrathrax at the Caldera
await tickN(60);
p.teleport({ x: 39.5, y: 65, z: 43.5 }, { dimension: ow });
await tickN(90);
check(p.dimension === rift, 'through the portal into the Rift again');
p._slots.Mainhand = new ItemStack('vorthanax:cinder_key', 1);
p.setRotation({ x: 0, y: 0 });
await tickN(10);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:cinder_key', 1) });
await tickN(60);
check(rift.getBlock({ x: -1, y: 82, z: 6 }).typeId === 'vorthanax:cinder_portal', 'the Cinder Key raised its gateway in the Rift');
p.teleport({ x: -0.5, y: 82, z: 6.5 }, { dimension: rift });
await tickN(120);
check(p.dimension === abyss, `the Cinder Gateway opened the way to the Ember Abyss (now in ${p.dimension.id})`);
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
const r2 = await fight(abyss, 'vorthanax:pyrathrax', p, 16000, 90, undefined, 'vorthanax:pyrathrax_part');
console.log('   phases:', r2.phaseLog.join(' | '));
console.log('   boss bar names:', r2.names);
check(r2.deadAt > 0, `Pyrathrax was defeated (after ${r2.deadAt} ticks)`);
check(r2.names.every((n) => n.includes('Pyrathrax')), 'Pyrathrax boss bar name');
check((STATS.xp || 0) - xp1 === 90000, `90,000 XP dropped (got ${(STATS.xp || 0) - xp1})`);
check((STATS.blocksSet || []).some((b) => b.startsWith('vorthanax:cinder_egg@vorthanax:ember_abyss'))
  || (STATS.items || []).some((i) => i.startsWith('vorthanax:cinder_egg')), 'Cinder Egg placed (or handed to the fighter when only void is below)');
check((STATS.items || []).some((i) => i.startsWith('vorthanax:ember_heart')), 'Ember Heart dropped (summons the titan)');
// (explosions are checked with the forced kit below: whether a natural fight rolls an exploding attack is luck)

// ------------------------------------------------------------ 4. Vorthanax at its Throne (the Rift arena)
const { THRONE } = await import('./bp/vx_data.js');
p.teleport({ x: 0.5, y: 91, z: 276.5 }, { dimension: rift });
p._slots.Mainhand = undefined;
await tickN(200);   // the Throne tiles build around the fighter
p._slots.Mainhand = new ItemStack('vorthanax:abyssal_egg', 1);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:abyssal_egg', 1) });
await tickN(80);
const vt = rift.getEntities({ type: 'vorthanax:ender_hydra' })[0];
check(!!vt && Math.hypot(vt.location.x - THRONE.center[0], vt.location.z - THRONE.center[2]) < 30, 'Vorthanax answered the egg at its Throne');
const crowns = new Set(); let maxBeams = 0; let maxFromCenter = 0;
const pillarTop = (c) => THRONE.pillars.some((q) => Math.abs(c.location.x - q[0] - 0.5) < 0.6 && Math.abs(c.location.z - q[2] - 0.5) < 0.6 && Math.abs(c.location.y - q[1] - 1) < 0.6);
const xp2 = STATS.xp || 0;
const r3 = await fight(rift, 'vorthanax:ender_hydra', p, 12000, 91, (t, h) => {
  for (const c of rift.getEntities({ type: 'vorthanax:void_crystal' })) if (pillarTop(c)) crowns.add(c.id);
  maxBeams = Math.max(maxBeams, rift.getEntities({ type: 'vorthanax:void_beam' }).length);
  if (h) maxFromCenter = Math.max(maxFromCenter, Math.hypot(h.location.x - THRONE.center[0], h.location.z - THRONE.center[2]));
});
console.log('   phases:', r3.phaseLog.join(' | '), ' beams at once:', maxBeams, ' max range from centre:', maxFromCenter.toFixed(0));
check(r3.deadAt > 0, `Vorthanax fell at its Throne (after ${r3.deadAt} ticks)`);
check(maxFromCenter < 80, `the fight stays over the Throne (boss at most ${maxFromCenter.toFixed(0)} blocks from its centre)`);
check(crowns.size >= 4, `stage II void crystals rose on the Throne's pillar crowns (${crowns.size})`);
check((STATS.xp || 0) - xp2 === 60000, `60,000 XP at the Throne (got ${(STATS.xp || 0) - xp2})`);
check(rift.getEntities({ type: 'vorthanax:void_beam' }).length === 0 && rift.getEntities({ type: 'vorthanax:hitbox' }).length === 0, 'no beam entities or hitboxes left behind');

// ------------------------------------------------------------ 5. every Vorthanax attack, forced one by one (stage III)
const M = await import('./bp/main.js');
const q = addPlayer('Tester', { x: 300.5, y: 64, z: 312.5 }, ow);
q._hp = 1e9; q._max = 1e9;
const hv = ow.spawnEntity('vorthanax:ender_hydra', { x: 300.5, y: 78, z: 300.5 });
hv.setDynamicProperty('vtx:init', true); hv.setProperty('vorthanax:phase', 3); hv._hp = 400;
await tickN(80);
const kit = ['void_sweep', 'chain_lightning', 'dragons_breath', 'blink', 'wing_gust', 'rift_portals', 'gravity_well', 'void_storm', 'ender_ray',
  'void_barrage', 'roar'];
const seen = {};
/** force an attack; the AI can be between targets or states for a few ticks, so try again shortly */
async function force(name) {
  for (let k = 0; k < 12; k++) { if (M.forceAttack(hv, name)) return true; await tickN(5); }
  return false;
}
for (const name of kit) {
  // blink picks a random open spot on the target's flank (10 tries) and may find none: then it is tried again
  for (let attempt = 0; attempt < 3; attempt++) {
    // back over its home first: the kit carries it about, and blink refuses spots over 110 blocks from home
    hv.teleport({ x: 300.5, y: 78, z: 300.5 }, { dimension: ow });
    q.teleport({ x: hv.location.x + 1, y: 64, z: hv.location.z + 14 }, { dimension: ow });
    await force('roar');   // (a roar holds it in place, turned to face the tester)
    await tickN(50);
    const d0 = STATS.damageToPlayers, k0 = STATS.knock, x0 = STATS.explosions, cr0 = ow.getEntities({ type: 'vorthanax:void_crystal' }).length;
    STATS.pids = new Set(); q._effects = {};
    const ok = await force(name);
    let beams = 0, jump = 0, lev = false, prev = { ...hv.location };
    await tickN(230, () => {
      beams = Math.max(beams, ow.getEntities({ type: 'vorthanax:void_beam' }).length);
      jump = Math.max(jump, Math.hypot(hv.location.x - prev.x, hv.location.z - prev.z)); prev = { ...hv.location };
      lev = lev || !!q._effects.levitation;
    });
    seen[name] = { ok, dmg: +(STATS.damageToPlayers - d0).toFixed(0), knock: STATS.knock - k0, beams,
      moved: +jump.toFixed(0), lev, boom: STATS.explosions - x0, attempts: attempt + 1,
      crystals: ow.getEntities({ type: 'vorthanax:void_crystal' }).length - cr0, pids: [...STATS.pids].filter((x) => x.includes(':vx_')).length };
    hv._hp = 400;
    if (ok && (name !== 'blink' || seen[name].moved >= 8)) break;
  }
}
// the AI starts its own attacks between the forced ones: end whatever it is doing (each attack's end() cleans up)
await force('roar');
await tickN(5);
console.log('   forced kit:', JSON.stringify(seen));
const pids = (n) => seen[n].pids > 0;
check(kit.every((n) => seen[n].ok), 'every Vorthanax attack can start in stage III');
check(STATS.explosions > 0 && seen.void_sweep.boom > 0 && seen.ender_ray.boom > 0,
  `attacks exploded: the sweep and the ray blast where they land (${seen.void_sweep.boom}, ${seen.ender_ray.boom}; no block breaking is checked by the explode() flag)`);
check(seen.void_sweep.beams >= 1 && seen.void_sweep.dmg > 0, `void sweep: a beam entity carves through the target (dmg ${seen.void_sweep.dmg})`);
check(seen.ender_ray.beams === 4, `ender ray: three maw beams + the converged ray (${seen.ender_ray.beams})`);
check(seen.chain_lightning.dmg > 0 && pids('chain_lightning'), `chain lightning hits (dmg ${seen.chain_lightning.dmg})`);
check(seen.dragons_breath.dmg > 0, `dragon's breath burns (dmg ${seen.dragons_breath.dmg})`);
check(seen.blink.moved >= 8, `blink teleports to the flank (one-tick jump ${seen.blink.moved})`);
check(seen.wing_gust.knock > 0, `wing gust knocks back (${seen.wing_gust.knock})`);
check(seen.rift_portals.crystals >= 1 && pids('rift_portals'), `rift portals drop a void crystal (${seen.rift_portals.crystals})`);
check(seen.gravity_well.lev && seen.gravity_well.dmg > 0, `gravity well lifts and slams (levitation ${seen.gravity_well.lev}, dmg ${seen.gravity_well.dmg})`);
check(seen.void_storm.dmg > 0, `void storm strikes the target (dmg ${seen.void_storm.dmg})`);
check(kit.every((n) => n === 'roar' || seen[n].pids > 0), 'every void attack draws with the vx_* particles');
check(ow.getEntities({ type: 'vorthanax:void_beam' }).length === 0, 'no beam entity left once the attacks end');
hv.kill();
await tickN(300);
check(ow.getEntities({ type: 'vorthanax:void_crystal' }).length === 0, 'portal crystals die with the hydra');

// ------------------------------------------------------------ report
report();
