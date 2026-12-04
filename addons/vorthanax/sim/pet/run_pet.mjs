// Pet hydra: egg hatching, bonding, growth, feeding, riding + flight, lasers, Rift Waypoints
// fast travel, dismount, re-summon, death + revive, strangers, stay/follow, wild taming.
// Uses its own API mock (./node_modules) that models taming, riding and the pet's component groups.
// Usage: node run_pet.mjs
import { world, system, Player, Entity, ItemStack, STATS, LOG, __dims } from '@minecraft/server';
import { ANSWERS, UI_LOG } from '@minecraft/server-ui';
const errs = [];
const origWarn = console.warn; console.warn = (...a) => { errs.push(a.join(' ')); };
// copy the built scripts next to this mock (build the pack first: cd ../../build && python3 gen_pack.py)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '..', '..', 'out', 'Vorthanax_BP', 'scripts');
fs.mkdirSync(path.join(here, 'bp'), { recursive: true });
for (const f of ['pet.js', 'lib.js', 'pet_data.js']) fs.copyFileSync(path.join(SRC, f), path.join(here, 'bp', f));
await import('./bp/pet.js');
const ow = __dims['minecraft:overworld'], rift = __dims['vorthanax:shattered_rift'];
let comp;
system.beforeEvents.startup.fire({ blockComponentRegistry: { registerCustomComponent: (n, c) => { comp = [n, c]; } } });
world.afterEvents.worldLoad.fire({});
const step = async (n) => { for (let i = 0; i < n; i++) { system._step(); await new Promise((r) => setImmediate(r)); } };
const check = (label, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + label); if (!cond) process.exitCode = 1; };
check('egg component registered as vorthanax:hydra_egg', comp && comp[0] === 'vorthanax:hydra_egg');
// --- egg block mock
const p = new Player('Alex', { x: 3, y: 64, z: 0 }, ow); ow._ents.set(p.id, p);
let state = 0, removed = false;
const block = { typeId: 'vorthanax:hydra_egg', location: { x: 0, y: 64, z: 0 }, dimension: ow,
  permutation: { getState: () => state, withState: (k, v) => ({ _v: v }) }, setPermutation: (perm) => { state = perm._v; }, setType: (t) => { removed = t === 'minecraft:air'; } };
const tick = () => comp[1].onTick({ block, dimension: ow });
comp[1].onPlayerInteract({ block, player: p });
for (let i = 0; i < 3; i++) tick();
check('egg cracks 3 times near a player (state=3)', state === 3);
tick(); await step(12);
const pet = ow.getEntities({ type: 'vorthanax:pet_hydra' })[0];
check('egg hatched into a pet and the block was removed', !!pet && removed);
check('pet tamed + bonded to the nearest player', pet._owner === p && !!pet.getDynamicProperty('vtxp:uid') && pet.hasTag('vtxpet'));
check('owner got a Bond Horn', p._inv.some((i) => i.typeId === 'vorthanax:bond_horn'));
check('hatch roar action set', pet.getProperty('vorthanax:action') === 1);
// --- growth
await step(200);
const g1 = pet.getProperty('vorthanax:growth');
check(`pet grows over time (growth ${g1.toFixed(4)} > 0)`, g1 > 0);
p._slots.Mainhand = new ItemStack('vorthanax:hydra_scale', 5);
world.afterEvents.playerInteractWithEntity.fire({ player: p, target: pet, beforeItemStack: new ItemStack('vorthanax:hydra_scale', 5) });
await step(2);
check('feeding a scale grows it (+0.08) and consumes one', pet.getProperty('vorthanax:growth') > g1 + 0.07 && p._slots.Mainhand.amount === 4);
pet.setProperty('vorthanax:growth', 0.5); await step(22);
check('juvenile stage event at growth 0.5', pet._events.includes('vorthanax:to_juvenile') && pet._groups.has('juvenile'));
pet.setProperty('vorthanax:growth', 0.9995); await step(22);
check('adult stage event + rideable at growth 1', pet._groups.has('adult') && !!pet.getComponent('minecraft:rideable'));
check('grew-up title shown', p._titles.some((t) => t[0].includes('FULLY GROWN')));
// --- bond menu (status + ride)
ANSWERS.push('Ride');
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:bond_horn') });
await step(4);
const menu = UI_LOG.find((u) => u.title.includes('Hydra Bond'));
check('bond menu uses the styled marker title + icons', !!menu && menu.title.startsWith('vtxui') && menu.icons.every((i) => i.startsWith('textures/ui/vorthanax/icon_')));
check('menu body shows growth + health', menu && /Growth/.test(menu.body) && /Health/.test(menu.body));
await step(4);
check('player mounted the adult via the menu, ride started (flight group)', pet._riders[0] === p && pet._groups.has('flight') && !pet._groups.has('ai'));
// --- flight
const y0 = pet.location.y;
p._jump = true; await step(20); p._jump = false;
check(`jump = take off and climb (dy=${(pet.location.y - y0).toFixed(1)})`, pet.location.y > y0 + 4);
p._rot = { x: 0, y: 0 }; p._move = { x: 0, y: 1 };
const z0 = pet.location.z; await step(40);
check(`forward = fly where the rider looks (dz=${(pet.location.z - z0).toFixed(1)})`, pet.location.z > z0 + 15);
check('animation mode is a flight mode', [0, 5].includes(pet.getProperty('vorthanax:mode')));
await step(60);
check('long straight flight switches to glide (mode 5)', pet.getProperty('vorthanax:mode') === 5);
p._move = { x: 0, y: 0 }; await step(40);
check('no input = hover (mode 1)', pet.getProperty('vorthanax:mode') === 1);
// --- lasers
const eyeY = p.getHeadLocation().y; const zombie = ow.spawnEntity('minecraft:zombie', { x: p.location.x, y: eyeY - 0.9, z: p.location.z + 20 }); zombie.families = ['monster', 'mob', 'zombie']; zombie._hp = 200; zombie._max = 200;
const villager = ow.spawnEntity('minecraft:villager_v2', { x: pet.location.x + 30, y: 64, z: pet.location.z }); villager.families = ['villager', 'mob']; villager._hp = 20;
p._rot = { x: 0, y: 0 };
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:bond_horn') });
await step(30);
check(`horn while riding fires maw lasers (zombie hp ${zombie._hp.toFixed(0)}/200)`, zombie._hp < 200 && (STATS.particles['vorthanax:beam_void'] || 0) > 10);
check('laser damage is credited to the rider', LOG.some((l) => l[0] === 'dmg' && l[1] === 'minecraft:zombie' && l[3] === 'minecraft:player'));
check('villager untouched', villager._hp === 20);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:bond_horn') }); await step(2);
check('laser cooldown respected', p._bars.some((b) => b.includes('recharging')));
// --- waypoints: save one in the rift realm, travel there
const wpsBefore = p.getDynamicProperty('vtxp:wps');
p.teleport({ x: 100, y: 90, z: 260 }, { dimension: rift });
ANSWERS.push('Save this place', ['Rift Throne']);
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:rift_compass') }); await step(6);
p.teleport({ x: pet.location.x + 2, y: pet.location.y, z: pet.location.z }, { dimension: ow }); await step(4);
check('teleporting the rider off ends the ride cleanly', !pet._groups.has('flight') && pet._groups.has('ai'));
const wps = JSON.parse(p.getDynamicProperty('vtxp:wps') || '[]');
check('waypoint saved with name + dimension', wps.length === 1 && wps[0].n === 'Rift Throne' && wps[0].d === 'vorthanax:shattered_rift');
ANSWERS.push('Rift Throne');
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:rift_compass') });
await step(40);
check('compass while standing next to the adult auto-mounts it for the trip', LOG.some((l) => l[0] === 'fade'));
check('rift opens + screen fades during the climb', LOG.some((l) => l[0] === 'fade') && (STATS.sounds['vorthanax.gateway_open'] || 0) > 0);
await step(30);
const petNow = rift.getEntities({ type: 'vorthanax:pet_hydra' })[0];
check('pet + rider arrived in the Shattered Rift', !!petNow && p.dimension === rift && Math.abs(petNow.location.x - 100) < 3);
check('rider is back in the saddle after the jump', !!petNow && petNow._riders[0] === p);
check('arrival title shows the waypoint name', p._titles.some((t) => t[0].includes('Rift Throne')));
// --- dismount mid-air: slow falling + pet regains AI/gravity
const pp = rift.getEntities({ type: 'vorthanax:pet_hydra' })[0];
pp._riders = []; p._riding = undefined; await step(3);
check('dismount ends the ride, pet gets grounded+ai back, rider gets slow falling', pp._groups.has('grounded') && pp._groups.has('ai') && !!(p._fx && p._fx.slow_falling));
// --- unloaded pet: call re-summons a new body, old body dissolves when it loads
const uid = pp.getDynamicProperty('vtxp:uid');
rift._ents.delete(pp.id); // chunk unloaded
p.teleport({ x: 0, y: 64, z: 0 }, { dimension: ow });
ANSWERS.push('Call your Hydra');
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:bond_horn') }); await step(5);
const fresh = ow.getEntities({ type: 'vorthanax:pet_hydra' }).find((e) => e.getDynamicProperty('vtxp:uid') === uid);
check('call while unloaded: hydra re-summoned at the player with its growth', !!fresh && fresh.getProperty('vorthanax:growth') > 0.99 && fresh._owner === p);
rift._ents.set(pp.id, pp); await step(22);
check('old body dissolves when its chunk loads again (no duplicates)', !pp.isValid && !!fresh.isValid);
// --- death: retreat into the rift, call blocked, then revive
fresh.applyDamage(9999, { cause: 'entityAttack' }); await step(2);
check('death message to owner', p._msgs.some((m) => m.includes('retreats into the rift')));
ANSWERS.push('Call your Hydra');
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:bond_horn') }); await step(4);
check('call blocked while healing', p._bars.some((b) => b.includes('still healing')));
const realNow = Date.now; Date.now = () => realNow() + 130000;
ANSWERS.push('Call your Hydra');
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:bond_horn') }); await step(6);
const revived = ow.getEntities({ type: 'vorthanax:pet_hydra' }).find((e) => e.getDynamicProperty('vtxp:uid') === uid && e.isValid);
check('after 2 minutes it can be called back (half health)', !!revived && revived._hp <= 110);
Date.now = realNow;
// --- non-owner cannot ride
const q = new Player('Bob', { x: 1, y: 64, z: 1 }, ow); ow._ents.set(q.id, q);
revived.getComponent('minecraft:rideable').addRider(q); await step(4);
check('stranger gets thrown off', revived._riders.length === 0 && q._bars.some((b) => b.includes('only lets its bonded rider')));
// --- stay / follow
ANSWERS.push('Stay here');
world.afterEvents.itemUse.fire({ source: p, itemStack: new ItemStack('vorthanax:bond_horn') }); await step(4);
check('stay removes the follow AI', !revived._groups.has('ai') && revived.getDynamicProperty('vtxp:stay') === true);
// --- wild spawn-egg pet tamed with a scale bonds itself
const wild = ow.spawnEntity('vorthanax:pet_hydra', { x: 5, y: 64, z: 5 });
wild.getComponent('minecraft:tameable').tame(q); await step(22);
check('wild hatchling tamed by another player becomes their bonded hydra', !!wild.getDynamicProperty('vtxp:uid') && JSON.parse(q.getDynamicProperty('vtxp:pets')) [wild.getDynamicProperty('vtxp:uid')]);
console.log('forms shown:', UI_LOG.map((u) => u.kind + ':' + u.title.replace(/§./g, '')).join(' | '));
console.log('sounds:', Object.keys(STATS.sounds).join(', '));
console.log('script warnings:', errs.length, errs.slice(0, 3));
