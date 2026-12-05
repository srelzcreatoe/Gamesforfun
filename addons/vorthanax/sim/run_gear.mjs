// Hydra Armor v2 + the twelve weapons (hydra, leviathan and tyrant arms): set bonus, lore, each weapon's ability (hits mobs and the
// boss's hitboxes, never a tamed pet or a player, respects its cooldown), and the creative-style wing flight (with the mock's
// opt-in player physics: knockback replaces the motion, gravity, slow falling, fall damage through beforeEvents.entityHurt).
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
// the boss fights back during the weapon tests (the old "ability hits foes (0 hits)" flake): a killed wielder would
// respawn 30 blocks away, and its acid / barrage could kill all six zombies before a slow ability lands (the blaster's
// beam starts 0.8 s after use), so the wielder is kept alive and the zombies are tough enough to outlast the boss
p._invuln = true;
for (const w of weapons) {
  for (const e of ow.getEntities({ type: 'minecraft:zombie' })) e.remove();
  for (let i = 0; i < 6; i++) {
    const z = ow.spawnEntity('minecraft:zombie', { x: Math.cos(i) * 3, y: 64, z: 3 + Math.sin(i) * 2 });
    z._hp = z._max = 2000;
  }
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
p._invuln = false;

// ---------------------------------------------------------------- wing flight (creative style)
for (const e of ow.getEntities({ type: 'vorthanax:ender_hydra' })) e.remove();
for (const e of ow.getEntities({ type: 'minecraft:zombie' })) e.remove();
p._physics = true; p._vel = { x: 0, y: 0, z: 0 }; p._fall = 0;
p.teleport({ x: 0, y: 64, z: 0 }, { dimension: ow });
await tickN(5);
const press = (button, down) => {
  p._buttons[button] = down;
  world.afterEvents.playerButtonInput.fire({ player: p, button, newButtonState: down ? 'Pressed' : 'Released' });
};
const doubleTap = async (gap = 4) => {   // two quick Jump presses
  press('Jump', true); await tickN(1); press('Jump', false); await tickN(gap);
  press('Jump', true); await tickN(1); press('Jump', false);
};
const flying = () => (STATS.anims.at(-1) ?? '').endsWith('gear_fly');
const landedAnim = () => (STATS.anims.at(-1) ?? '').endsWith('gear_fly_end');
const track = async (n, f) => { const ys = []; const xs = []; const zs = []; await tickN(n, () => { ys.push(p.location.y); xs.push(p.location.x); zs.push(p.location.z); f?.(); }); return { ys, xs, zs }; };
const span = (a) => Math.max(...a) - Math.min(...a);
const steps = (a) => a.slice(1).map((v, i) => v - a[i]);
const fmt = (v) => v.toFixed(2);

// 1. take off from the ground with a double tap - looking down at the ground, which used to send the glide straight down
p._view = { x: 0, y: -0.6, z: 0.8 };
const y0 = p.location.y; const fall0 = STATS.fallDamage ?? 0;
await doubleTap();
let tr = await track(30);
check(flying(), 'double-tapping Jump on the ground takes off (wings spread)');
check(Math.min(...tr.ys) >= y0 - 0.01 && tr.ys.at(-1) > y0 + 1.5,
  `take-off climbs and never drops, even looking down (lowest ${fmt(Math.min(...tr.ys) - y0)}, after 1.5 s +${fmt(tr.ys.at(-1) - y0)})`);
check(Math.max(...steps(tr.ys)) <= 0.7, `take-off beat is a lift, not a launch (max ${fmt(Math.max(...steps(tr.ys)))} blocks/tick)`);

// 2. hold Jump: rise for as long as it is held
p._view = { x: 0, y: 0, z: 1 };
press('Jump', true);
tr = await track(60);
press('Jump', false);
const marks = [0, 10, 20, 30, 40, 50, 59].map((i) => tr.ys[i]);
check(marks.every((v, i) => i === 0 || v > marks[i - 1] + 2), `holding Jump keeps rising (${marks.map(fmt).join(' > ')})`);
check(tr.ys.at(-1) - tr.ys[0] > 20, `3 s of Jump climbs ${fmt(tr.ys.at(-1) - tr.ys[0])} blocks`);

// 3. let go: hover steadily, no slow sink (and still steady when a third of the pushes arrive late)
await tickN(30);
tr = await track(100);
check(span(tr.ys) < 0.5 && span(tr.xs) + span(tr.zs) < 0.5, `hovers in place for 5 s (height drifts ${fmt(span(tr.ys))}, sideways ${fmt(span(tr.xs) + span(tr.zs))})`);
check(flying() && !p.isOnGround, 'still flying after hovering');
p._knockDrop = 0.33;
tr = await track(100);
p._knockDrop = 0;
check(span(tr.ys) < 0.5, `hover holds with a third of the pushes late (drifts ${fmt(span(tr.ys))} in 5 s)`);
// looking straight up or down while hovering changes nothing (the old glide stalled into a drop)
p._view = { x: 0, y: 0.95, z: 0.31 }; tr = await track(40);
const upSpan = span(tr.ys);
p._view = { x: 0, y: -0.95, z: 0.31 }; tr = await track(40);
check(upSpan < 0.5 && span(tr.ys) < 0.5, `looking straight up or down keeps the hover (drift ${fmt(upSpan)} / ${fmt(span(tr.ys))})`);

// 4. fly where you face: forward, sprint, strafe, stop; smooth
p._view = { x: 0, y: 0, z: 1 };
const hy = p.location.y;
p._move = { x: 0, y: 1 };
tr = await track(40);
const vz = steps(tr.zs);
const cruise = vz.slice(-10).reduce((a, b) => a + b, 0) / 10;
check(Math.abs(cruise - 0.55) < 0.06, `forward flight cruises at ${fmt(cruise)} blocks/tick (11 m/s)`);
check(Math.max(...steps(vz).map(Math.abs)) < 0.16, `speeds up smoothly (largest change ${fmt(Math.max(...steps(vz).map(Math.abs)))} blocks/tick per tick)`);
check(Math.abs(p.location.y - hy) < 0.5, `level while flying forward (height change ${fmt(p.location.y - hy)})`);
p.isSprinting = true;
tr = await track(30);
p.isSprinting = false;   // the game may drop the sprint flag in the air: flight stays fast while moving forward
tr = await track(10);
const fast = steps(tr.zs).reduce((a, b) => a + b, 0) / 9;
check(fast > 0.95, `sprinting flies faster (${fmt(fast)} blocks/tick)`);
p._move = { x: 0, y: 0 };
tr = await track(30);
const vstop = steps(tr.zs);
check(Math.abs(vstop.at(-1)) < 0.03, `releasing the keys glides to a stop (${fmt(vstop.at(-1))} blocks/tick after 1.5 s)`);
check(Math.max(...steps(vstop).map(Math.abs)) < 0.3, `slows down smoothly (largest change ${fmt(Math.max(...steps(vstop).map(Math.abs)))})`);
p._move = { x: 1, y: 0 };   // strafe left: facing south (+z), left is east (+x)
tr = await track(30);
p._move = { x: 0, y: 0 };
check(tr.xs.at(-1) - tr.xs[0] > 8 && Math.abs(tr.zs.at(-1) - tr.zs[0]) < 1, `strafes to the left (+x ${fmt(tr.xs.at(-1) - tr.xs[0])})`);
await tickN(30);

// 5. hold Sneak: descend
const sy = p.location.y;
press('Sneak', true);
tr = await track(20);
press('Sneak', false);
check(tr.ys.at(-1) < sy - 5 && steps(tr.ys).slice(5).every((d) => d < 0), `holding Sneak descends (${fmt(tr.ys.at(-1) - sy)} in 1 s)`);
check(flying(), 'sinking keeps flying');
await tickN(20);

// 6. double-tap again in mid-air: stop flying, drop with a short slow fall, no fall damage
const stopY = p.location.y;
await doubleTap();
check(landedAnim(), `double-tapping again stops the flight ${fmt(stopY - 64)} blocks up`);
check((p._effects.slow_falling ?? 0) > 15, 'a short slow fall after stopping');
let t = 0;
await tickN(400, () => { t++; return !p.isOnGround; });
check(p.isOnGround && t < 300, `drops to the ground in ${(t / 20).toFixed(1)} s`);
check((STATS.fallDamage ?? 0) === fall0, `no fall damage after stopping (${STATS.fallCancelled ?? 0} fall hits cancelled)`);
await tickN(10);

// control: a plain fall from the same height still hurts (the guard covers flight only)
p.teleport({ x: 0, y: 64 + Math.max(20, stopY - 64), z: 0 }, { dimension: ow }); p._vel = { x: 0, y: 0, z: 0 }; p._fall = 0;
p._effects.slow_falling = 0;
await tickN(200, () => !p.isOnGround);
check((STATS.fallDamage ?? 0) > fall0, `a plain fall without flying still deals fall damage (${(STATS.fallDamage ?? 0) - fall0})`);
p._hp = 20;
await tickN(10);

// 7. touching the ground ends the flight
await doubleTap(); await tickN(20);
check(flying(), 'takes off again');
press('Sneak', true);
await tickN(80, () => !landedAnim());
press('Sneak', false);
check(landedAnim() && p.isOnGround, 'sinking onto the ground lands and folds the wings');
const fd = STATS.fallDamage ?? 0;
await tickN(10);
check((STATS.fallDamage ?? 0) === fd, 'no fall damage on landing');

// 8. rapid toggles: no cooldown anywhere
const s0 = STATS.anims.filter((a) => a.endsWith('gear_fly')).length;
const e0 = STATS.anims.filter((a) => a.endsWith('gear_fly_end')).length;
for (let i = 0; i < 3; i++) {
  await doubleTap(3); await tickN(4);   // on
  await doubleTap(3); await tickN(4);   // off
}
const s1 = STATS.anims.filter((a) => a.endsWith('gear_fly')).length - s0;
const e1 = STATS.anims.filter((a) => a.endsWith('gear_fly_end')).length - e0;
check(s1 === 3 && e1 === 3, `six double taps in 1.3 s toggle six times (${s1} take-offs, ${e1} stops)`);
await tickN(200, () => !p.isOnGround);
check((STATS.fallDamage ?? 0) === fd, 'no fall damage from the toggling');
// a single press only jumps (no flight); three quick presses are one double tap plus a fresh first press
const s2 = STATS.anims.length;
press('Jump', true); await tickN(1); press('Jump', false); await tickN(12);
press('Jump', true); await tickN(1); press('Jump', false); await tickN(5);
check(STATS.anims.length === s2, 'two presses further apart than 0.4 s do not take off');

// 9. who can fly
p._gm = 'Creative'; await doubleTap(); await tickN(3);
check(STATS.anims.length === s2, 'creative players keep their own flight');
p._gm = 'Survival';
p._slots.Chest = undefined; await tickN(25);
await doubleTap(); await tickN(3);
check(STATS.anims.length === s2, 'no flight without the full set');
p._slots.Chest = new ItemStack('vorthanax:hydra_chestplate');
await doubleTap(); await tickN(10);
check(flying(), 'full set again: flight works');
p._slots.Chest = undefined;
await tickN(15);
check(landedAnim(), 'taking the chestplate off mid-flight stops the flight');
await tickN(200, () => !p.isOnGround);
check((STATS.fallDamage ?? 0) === fd, 'and still no fall damage');
p._physics = false;
report(false);
