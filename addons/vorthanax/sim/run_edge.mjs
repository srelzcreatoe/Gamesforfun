// Edge cases around the bosses: creative spawn egg + sneak-to-skip, a rival kaiju from another
// add-on, a boss reloaded from a saved world, orphaned hitboxes, a death scene interrupted by
// a reload, and the "one boss at a time" rule for the summoning egg.
// Usage: node run_edge.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import { setup } from './harness.mjs';

const { mc, world, check, tickN, addPlayer, report, ow } = await setup();
const { Entity, ItemStack } = mc;
await tickN(10);

// 1) creative spawn egg still gets the cinematic entrance, and sneaking skips it
const p = addPlayer('Alex', { x: 5, y: 64, z: 30 }, ow);
const h1 = ow.spawnEntity('vorthanax:ender_hydra', { x: 0, y: 64, z: 0 });
await tickN(5);
check(p._perm && p._perm[2] === false, 'spawn egg: intro locks the nearby player into the cinematic');
await tickN(30); p.isSneaking = true; await tickN(15); p.isSneaking = false;
check(p._perm[2] === true && p._cam === undefined, 'sneaking skips the cinematic and gives control back');
await tickN(260);
check(h1.getProperty('vorthanax:phase') === 1 && h1.getDynamicProperty('vtx:init') === true, 'boss is in stage I after its entrance');
check(typeof h1.nameTag === 'string' && h1.nameTag.includes('Vorthanax'), `boss bar is named (${h1.nameTag})`);

// 2) the summoning egg refuses while a boss is already near
p._slots.Mainhand = new ItemStack('vorthanax:abyssal_egg', 1);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:abyssal_egg', 1) });
await tickN(5);
check(p._slots.Mainhand !== undefined && ow.getEntities({ type: 'vorthanax:ender_hydra' }).length === 1, 'egg is not used up while a boss is already nearby');

// 3) a rival kaiju from another add-on
const zilla = ow.spawnEntity('kaishin:godzilla', { x: 30, y: 64, z: 10 });
zilla._hp = 3000; zilla._max = 3000; zilla.families = ['kaiju', 'mob'];
p.teleport({ x: 200, y: 64, z: 200 }, { dimension: ow });
await tickN(1200);
check(zilla._hp < 3000, `boss fights a rival kaiju when no player is near (rival took ${(3000 - zilla._hp).toFixed(0)} damage)`);
const before = h1._hp;
h1.applyDamage(80, { cause: 'entityAttack', damagingEntity: zilla });
await tickN(1);
check(before - h1._hp <= 41, `kaiju-grade hide halves damage from other monsters (lost ${(before - h1._hp).toFixed(0)} of 80)`);
zilla.remove();

// 4) a boss loaded from a saved world (script state gone) is adopted without a new intro
const h2 = new Entity('vorthanax:ender_hydra', { x: 100, y: 80, z: 100 }, ow); ow._ents.set(h2.id, h2);
h2.setDynamicProperty('vtx:init', true); h2.setProperty('vorthanax:phase', 2); h2._hp = 700;
await tickN(60);
check(h2.getProperty('vorthanax:phase') === 2, 'reloaded boss keeps its stage');
check(ow.getEntities({ type: 'vorthanax:hitbox', tags: ['vtxo:' + h2.id] }).length === 22, 'reloaded boss gets its 22 hitboxes back');
check(h2.nameTag && h2.nameTag.includes('Stage II'), `reloaded boss bar shows its stage (${h2.nameTag})`);

// 5) orphaned hitboxes are cleaned up
const orphan = ow.spawnEntity('vorthanax:hitbox', { x: 0, y: 70, z: 0 });
orphan.addTag('vtxo:99999'); orphan.addTag('vtxn:head_l');
await tickN(45);
check(!orphan.isValid, 'orphaned hitbox removed');
// ...and so is a void-beam entity left over from before a reload (no live attack steers it)
const strayBeam = ow.spawnEntity('vorthanax:void_beam', { x: 0, y: 80, z: 0 });
strayBeam.addTag('vtxo:' + h2.id);
await tickN(25);
check(!strayBeam.isValid, 'stray void-beam entity removed');

// 6) a corpse left by a death scene that was cut off by a reload finishes its scene
const corpse = ow.spawnEntity('vorthanax:corpse', { x: -50, y: 64, z: -50 });
corpse.setProperty('vorthanax:variant', 0); corpse.addTag('vtxk:vorthanax');
await tickN(200);
check(!corpse.isValid, 'interrupted death scene completes and removes the corpse');

report(false);
