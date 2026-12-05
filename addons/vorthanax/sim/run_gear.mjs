// Hydra Armor v2 + the twelve weapons (hydra, leviathan and tyrant arms): set bonus, lore, each weapon's ability (hits mobs and the
// boss's hitboxes, never a tamed pet or a player, respects its cooldown), and the wing glide.
// Usage: node run_gear.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import { setup } from './harness.mjs';

const { mc, world, STATS, check, tickN, addPlayer, report, ow } = await setup();
const { Entity, ItemStack } = mc;
await tickN(10);

const p = addPlayer('Alex', { x: 0, y: 64, z: 0 }, ow);
for (const [s, id] of [['Head', 'hydra_helmet'], ['Chest', 'hydra_chestplate'], ['Legs', 'hydra_leggings'], ['Feet', 'hydra_boots']])
  p._slots[s] = new ItemStack('vorthanax:' + id);
// a boss already in its fight (loaded from a save, so no entrance) a few blocks ahead
const boss = new Entity('vorthanax:ender_hydra', { x: 0, y: 64, z: 9 }, ow); ow._ents.set(boss.id, boss);
boss.setDynamicProperty('vtx:init', true); boss.setProperty('vorthanax:phase', 1);
await tickN(25);
check(p._effects.fire_resistance > 0 && p._effects.resistance > 0, 'full Hydra Armor set gives Fire Resistance + Resistance II');
check(p._slots.Chest.getLore().length > 0, 'armor pieces get their lore lines');

const weapons = ['fang_greatsword', 'abyssal_maul', 'trimaw_staff', 'riftspear', 'voidreaver_scythe', 'molten_greataxe',
  'cinder_lance', 'reefsplitter', 'tidecaller', 'tyrant_cleaver', 'fission_blaster', 'meltdown_maul'];
for (const w of weapons) {
  for (const e of ow.getEntities({ type: 'minecraft:zombie' })) e.remove();
  // tough targets: the boss's own area attacks used to kill them all before a slow ability (a charged beam) fired
  for (let i = 0; i < 6; i++) { const z = ow.spawnEntity('minecraft:zombie', { x: Math.cos(i) * 3, y: 64, z: 3 + Math.sin(i) * 2 }); z._hp = z._max = 1000; }
  const wolf = ow.spawnEntity('minecraft:wolf', { x: 1, y: 64, z: 2 }); wolf._tame = { isTamed: true };
  const friend = addPlayer('Friend', { x: -1, y: 64, z: 2 }, ow);
  const villager = ow.spawnEntity('minecraft:villager_v2', { x: -1.5, y: 64, z: 3.5 });
  const it = new ItemStack('vorthanax:' + w);
  p._slots.Mainhand = it; STATS.dmg.length = 0;
  const bossHp = boss._hp;
  world.afterEvents.itemUse.fire({ source: p, itemStack: it });
  // the wielder stands next to a fighting boss for the whole loop, and the mock knows no Resistance: keep them alive,
  // or a death (respawn at 0, 64, 30) fires the ability from the wrong spot
  await tickN(60, () => { p._hp = p._max; });
  const byWielder = () => STATS.dmg.filter((d) => d[3] === p.id);   // the boss is fighting too: count only the wielder's hits
  const hits = byWielder().length;
  world.afterEvents.itemUse.fire({ source: p, itemStack: it });
  await tickN(2, () => { p._hp = p._max; });
  const mine = byWielder();
  const mobHits = mine.filter((d) => d[0] === 'minecraft:zombie').length;
  const partHits = mine.filter((d) => d[0] === 'vorthanax:hitbox').length;
  check(mobHits + partHits > 0, `${w}: ability hits foes (${mobHits} mob hits, ${partHits} boss-part hits)`);
  check(!mine.some((d) => ['minecraft:wolf', 'minecraft:player', 'minecraft:villager_v2'].includes(d[0])), `${w}: spares tamed pets, villagers and players`);
  check(partHits === 0 || boss._hp < bossHp, `${w}: boss hitbox hits reach the boss (${partHits} part hits)`);
  check(mine.length === hits, `${w}: second use refused while on cooldown`);
  for (const e of [wolf, friend, villager]) if (e.isValid) e.remove();
  p.teleport({ x: 0, y: 64, z: 0 }, { dimension: ow });
  boss._hp = boss._max;
}
check(STATS.cd >= weapons.length, 'item cooldown bar shown for every ability');

// wing glide: jump in mid-air spreads the wings, a second jump beats them, sneaking lands
for (const e of ow.getEntities({ type: 'vorthanax:ender_hydra' })) e.remove();
p.teleport({ x: 0, y: 90, z: 0 }, { dimension: ow }); p._view = { x: 0, y: -0.2, z: 0.98 };
await tickN(5);
const a0 = STATS.anims.length; const k0 = STATS.knock;
world.afterEvents.playerButtonInput.fire({ player: p, button: 'Jump', newButtonState: 'Pressed' });
await tickN(40);
check(STATS.anims.slice(a0).some((a) => a.endsWith('gear_glide')), 'mid-air jump starts the wing glide');
check(STATS.knock - k0 > 10, `glide steers the player every tick (${STATS.knock - k0} pushes in 2 s)`);
check(p._effects.slow_falling > 0, 'glide keeps fall damage away');
world.afterEvents.playerButtonInput.fire({ player: p, button: 'Jump', newButtonState: 'Pressed' });
await tickN(5);
check(STATS.sids.has('vorthanax.wing_boost'), 'second jump beats the wings (boost)');
p.isSneaking = true; await tickN(3); p.isSneaking = false;
check(STATS.anims.at(-1).endsWith('gear_glide_end'), 'sneaking folds the wings');
// no chestplate, no wings
p._slots.Chest = undefined; await tickN(5);
const a1 = STATS.anims.length;
world.afterEvents.playerButtonInput.fire({ player: p, button: 'Jump', newButtonState: 'Pressed' });
await tickN(3);
check(STATS.anims.length === a1, 'no glide without the full set');
report(false);
