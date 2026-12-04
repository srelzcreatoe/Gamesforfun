// Kaiju Rivalry: the Clash Horn (and /scriptevent vorthanax:rivalry) sets every boss against the others.
// A creative-mode kaiju battle in the Overworld: Gorgauth, Cinderwake and Vorthanax are woken by spawn eggs
// (allowed side by side only while Rivalry is on), ignore the creative player, find each other and fight
// with their real attacks until only one stands. Then the horn again: peace, and the one-boss rule is back.
// Usage: node run_clash.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import { setup } from './harness.mjs';

const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, tide } = await setup();
const { ItemStack, GameMode } = mc;
const plain = (s) => (s || '').replace(/§./g, '');
await tickN(10);

// ------------------------------------------------------------ 1. the horn and the script event
const p = addPlayer('Alex', { x: 0, y: 64, z: -70 }, ow);
p._gm = GameMode.Creative;
const horn = new ItemStack('vorthanax:clash_horn', 1);
p._slots.Mainhand = horn;
check(world.getDynamicProperty('vtx:rivalry') !== true, 'Kaiju Rivalry starts off');
world.afterEvents.itemUse.fire({ source: p, itemStack: horn });
await tickN(3);
check(world.getDynamicProperty('vtx:rivalry') === true, 'blowing the Clash Horn turns Kaiju Rivalry on');
check(STATS.titles.some((t) => plain(t) === 'KAIJU RIVALRY') && (p._msgs || []).some((m) => plain(m).includes('Clash Horn')), 'everyone is told');
check(STATS.sids.has('raid.horn'), 'the horn sounds');
system.afterEvents.scriptEventReceive.fire({ id: 'vorthanax:rivalry', message: 'off', sourceEntity: p });
await tickN(2);
check(world.getDynamicProperty('vtx:rivalry') === false, '/scriptevent vorthanax:rivalry off turns it off');
system.afterEvents.scriptEventReceive.fire({ id: 'vorthanax:rivalry', message: 'on', sourceEntity: p });
await tickN(2);
check(world.getDynamicProperty('vtx:rivalry') === true, '/scriptevent vorthanax:rivalry on turns it back on');

// ------------------------------------------------------------ 2. three titans side by side
const ti = ow.spawnEntity('vorthanax:titan', { x: -30, y: 64, z: 0 });
const cw = ow.spawnEntity('vorthanax:cinderwake', { x: 30, y: 64, z: 0 });
const hy = ow.spawnEntity('vorthanax:ender_hydra', { x: 0, y: 64, z: 34 });
await tickN(700);
const alive = () => [ti, cw, hy].filter((e) => e.isValid);
check(alive().length === 3 && [ti, cw, hy].every((e) => !e._invuln), 'all three rose and finished their entrances');

// ------------------------------------------------------------ 3. the battle
const hp = (e) => (e.isValid ? e._hp : 0);
const start = { ti: hp(ti), cw: hp(cw), hy: hp(hy) };
const rival = { ti: 0, cw: 0, hy: 0 };
const d0 = STATS.dmg.length;
let firstDeath, ticks = 0;
STATS.damageToPlayers = 0;
await tickN(24000, () => {
  ticks++;
  if (!firstDeath) { const dead = [['Gorgauth', ti], ['Cinderwake', cw], ['Vorthanax', hy]].find(([, e]) => !e.isValid || e._hp <= 0); if (dead) firstDeath = dead[0]; }
  if (alive().length <= 1) return false;
});
for (const d of STATS.dmg.slice(d0)) {
  if (d[3] !== undefined) continue;        // rival hits carry no damaging entity
  if (d[0] === 'vorthanax:titan') rival.ti += d[1];
  if (d[0] === 'vorthanax:cinderwake') rival.cw += d[1];
  if (d[0] === 'vorthanax:ender_hydra') rival.hy += d[1];
}
console.log(`   rival damage taken: Gorgauth ${rival.ti.toFixed(0)}, Cinderwake ${rival.cw.toFixed(0)}, Vorthanax ${rival.hy.toFixed(0)} over ${ticks} ticks; first to fall: ${firstDeath}`);
console.log('   survivors:', alive().map((e) => e.typeId).join(', ') || 'none');
check(Object.values(rival).filter((v) => v > 0).length === 3, 'every titan landed blows on the others');
check(firstDeath !== undefined, `the clash claims a titan (${firstDeath} falls first)`);
check(alive().length <= 1, `the battle runs to the end (${alive().length} left standing after ${ticks} ticks)`);
check(STATS.damageToPlayers === 0, 'the creative watcher is never targeted');

// ------------------------------------------------------------ 4. peace: rivalry off, the one-boss rule is back
world.afterEvents.itemUse.fire({ source: p, itemStack: horn });
await tickN(3);
check(world.getDynamicProperty('vtx:rivalry') === false && STATS.titles.some((t) => plain(t) === 'RIVALRY ENDS'), 'blowing the horn again ends the rivalry');
await tickN(400);
for (const e of [ti, cw, hy]) if (e.isValid) e.remove();
for (const t of ['vorthanax:titan_part', 'vorthanax:cinderwake_part', 'vorthanax:hitbox']) for (const e of ow.getEntities({ type: t })) e.remove();
await tickN(300);
// survival: a Cinderwake fights at the reef; a second Sunken Bell is refused again
const s = addPlayer('Sam', { x: 9.5, y: 66, z: 365.5 }, tide);
s._hp = s._max = 1e9;
await tickN(600);
const reefBoss = tide.spawnEntity('vorthanax:cinderwake', { x: 0, y: 57, z: 330 });
await tickN(450);
s.teleport({ x: 9.5, y: 66, z: 365.5 }, { dimension: tide });   // (back to the altar: the leviathan's blows carry far)
s._slots.Mainhand = new ItemStack('vorthanax:sunken_bell', 1);
world.afterEvents.itemUse.fire({ source: s, itemStack: s._slots.Mainhand });
await tickN(3);
check(reefBoss.isValid && /(already stirs|titan fights nearby)/.test(plain((s._msgs || []).at(-1))) && s._slots.Mainhand?.amount === 1,
  `a second leviathan is refused while one fights ("${plain((s._msgs || []).at(-1))}")`);
report();
