// Pyrathrax, the Caldera Hydra: the Abyssal Hydra Egg at the Caldera altar (and its refusals), the rise out of
// the magma lake, the body-part hitboxes (throat weak spots, armoured shell), walking the real Caldera (its height
// maps) without sinking or floating, every attack one by one with its charge-up (roar, triple bite, magma volley,
// molten breath sweep, lava geysers, crown meteors, burrow, lava wave), the three stages, the death scene and
// loot (Ember Heart, scales, crystals, the Cinder Egg block, 90,000 XP), Gorgauth still summonable with the
// heart afterwards, the one-boss rule, the retired Cinder Hydra in old worlds, the spawn-egg path and rejoin.
// Runs against the real main.js (which imports pyrathrax.js and kaiju_core.js).
// Usage: node run_pyrathrax.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import path from 'path';
import { fileURLToPath } from 'url';
import { setup } from './harness.mjs';

const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, abyss } = await setup();
const { ItemStack, Difficulty } = mc;
const here = path.dirname(fileURLToPath(import.meta.url));
const { SITES, slainCount } = await import(path.join(here, 'bp', 'lib.js'));
const { kaijus } = await import(path.join(here, 'bp', 'kaiju_core.js'));
const { PYRATHRAX_DATA: DATA } = await import(path.join(here, 'bp', 'pyrathrax_pose_data.js'));
const S = SITES.abyssCaldera;
const ALTAR = S.altar, EM = S.emerge, SPOT = S.spot;
const A = DATA.actions;
const FXK = { bomb: 1, meteor: 2, pillar: 3, ring: 4, wave: 5, flare: 6 };
if (process.env.PY_DEBUG) {   // print where each kind of swallowed API error comes from
  const o = globalThis.__SAFE_ERR; const seen = new Set();
  globalThis.__SAFE_ERR = (e) => { const k = String(e && e.message); if (!seen.has(k)) { seen.add(k); console.log('SWALLOWED', e && e.stack); } o(e); };
}

// The Ember Abyss is a void realm: only placed structures are ground. Once the realm script has placed a
// Caldera tile its columns follow that tile's exported height map exactly (lake, floor, forges, terraces, rim,
// altar); every other structure is solid in the lower 60% of its box, as in the other runs.
const CT = S.tiles.map(([key, o]) => [`vorthanax:${key}`, key, o]);
const placed = (id) => abyss._structs.some((x) => x.id === id);
const tilesPlaced = () => CT.every(([id]) => placed(id));
abyss._terrain = () => ({ ground: -200 });
abyss._minY = -64;
abyss._override = (loc) => {
  const fx = Math.floor(loc.x), fz = Math.floor(loc.z);
  for (const [id, key, o] of CT) {
    const lx = fx - o.x, lz = fz - o.z;
    if (lx < 0 || lz < 0 || lx >= 64 || lz >= 64) continue;
    const H = (globalThis.__HEIGHTS || {})[key];
    if (!placed(id) || !H) return 'minecraft:air';
    const h = H[lx][lz];
    return h > 0 && loc.y >= o.y && loc.y < o.y + h ? 'vorthanax:cinder_stone' : 'minecraft:air';
  }
  for (const s of abyss._structs) {
    const z = (globalThis.__STRUCTS || {})[s.id.split(':')[1]] || [32, 32, 32];
    if (fx >= s.loc.x && fx < s.loc.x + z[0] && fz >= s.loc.z && fz < s.loc.z + z[2] && loc.y >= s.loc.y && loc.y < s.loc.y + z[1] * 0.6) return 'vorthanax:voidstone';
  }
  return undefined;
};
const floorAt = (x, z) => { const h = abyss.getBlockFromRay({ x, y: 140, z }, { x: 0, y: -1, z: 0 }, { maxDistance: 200 }); return h ? h.block.location.y + 1 : undefined; };

const py = () => abyss.getEntities({ type: 'vorthanax:pyrathrax' })[0];
const KJ = () => [...kaijus.values()].find((k) => k.D.id === 'vorthanax:pyrathrax' && k.e.isValid);
const parts = () => abyss.getEntities({ type: 'vorthanax:pyrathrax_part' });
const lastMsg = (p) => (p._msgs || []).at(-1) || '';
const plain = (s) => s.replace(/§./g, '');
const use = (p) => world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
const fxKinds = new Set();
const watchFx = () => { for (const e of abyss.getEntities({ type: 'vorthanax:py_fx' })) { const k = e.getProperty('vorthanax:fx'); if (k) fxKinds.add(k); } };
await tickN(10);

// ------------------------------------------------------------ 1. the Caldera, and the egg refusing away from its altar
const p = addPlayer('Alex', { x: 0.5, y: 90, z: 0.5 }, abyss);
p._ground = true;
p._slots.Mainhand = new ItemStack('vorthanax:abyssal_egg', 3);
p.teleport({ x: 60.5, y: 90, z: -180.5 }, { dimension: abyss });
await tickN(1500, () => (tilesPlaced() ? false : undefined));
check(tilesPlaced(), `the realm lays out all four Caldera tiles (${abyss._structs.length} structures placed)`);
await tickN(45);
p.teleport({ x: 0.5, y: 86, z: -228.5 }, { dimension: abyss });
use(p);
await tickN(3);
check(/Caldera/.test(lastMsg(p)) && /altar/.test(lastMsg(p)) && /\d+ blocks away/.test(lastMsg(p)) && p._slots.Mainhand?.amount === 3,
  `away from the altar the egg refuses and points the way ("${plain(lastMsg(p)).slice(0, 80)}...")`);
const FLOOR = floorAt(EM.x + 20.5, EM.z + 0.5);
const LAKE = floorAt(EM.x + 0.5, EM.z + 0.5);
const ring = (r) => { const out = []; for (let a = 0; a < 360; a += 20) out.push(floorAt(EM.x + 0.5 + Math.sin(a * Math.PI / 180) * r, EM.z + 0.5 + Math.cos(a * Math.PI / 180) * r)); return out; };
const r40 = ring(40), r52 = ring(52);
console.log(`   Caldera: lake y ${LAKE}, floor y ${FLOOR}, ring r40 ${Math.min(...r40)}..${Math.max(...r40)}, terraces r52 ${Math.min(...r52)}..${Math.max(...r52)}, altar ${floorAt(SPOT.x, SPOT.z)}`);
check(LAKE === 85 && FLOOR === 86, 'the magma lake sits one block below the Caldera floor (y 86)');
check(r40.filter((y) => y === 86).length >= 15, 'the fighting floor reaches out to radius 40+ (twice the old arena)');
check(Math.min(...r52) >= 89, 'stepped terraces rise round the floor');
check(floorAt(SPOT.x, SPOT.z) === Math.floor(SPOT.y), `the altar spot stands on the altar dais (y ${SPOT.y})`);

// ------------------------------------------------------------ 2. Peaceful refuses, then the summon and the rise
p.teleport({ x: SPOT.x, y: SPOT.y, z: SPOT.z }, { dimension: abyss });
await tickN(45);
const diff = world.getDifficulty;
world.getDifficulty = () => Difficulty.Peaceful;
use(p);
await tickN(3);
world.getDifficulty = diff;
check(/Peaceful/.test(lastMsg(p)) && p._slots.Mainhand?.amount === 3 && !py(), 'on Peaceful the egg stays silent and nothing rises');
await tickN(45);
const titles0 = STATS.titles.length;
const splash0 = STATS.particles;
use(p);
await tickN(3);
check(p._slots.Mainhand?.amount === 2, 'one Abyssal Hydra Egg consumed at the altar');
check(p._perm && p._perm[2] === false, 'player locked into the summoning cinematic');
await tickN(50);
check((STATS.pids || new Set()).has('vorthanax:py_splash') && STATS.particles > splash0 + 20 && !py(), 'the magma lake boils before anything rises');
let minY = 1e9, emergeSeen = false; const headSeq = []; let maxCharge = 0;
const rec = () => {
  const t = py();
  if (!t) return;
  minY = Math.min(minY, t.location.y);
  const h = t.getProperty('vorthanax:heads') ?? 0;
  if (h !== headSeq.at(-1)) headSeq.push(h);
  maxCharge = Math.max(maxCharge, t.getProperty('vorthanax:charge') ?? 0);
  if (t.getProperty('vorthanax:action') === A.emerge) emergeSeen = true;
};
await tickN(40, rec);
const P0 = py();
check(!!P0, 'Pyrathrax spawned in the Caldera');
check(P0 && Math.hypot(P0.location.x - EM.x - 0.5, P0.location.z - EM.z - 0.5) < 2, 'it rises in the middle of the magma lake');
check(P0 && P0._invuln === true, 'invulnerable during its entrance');
await tickN(200, rec);
check(emergeSeen, 'the emerge animation plays');
check(minY < LAKE - 8, `it rises from deep under the lava (lowest y ${minY.toFixed(1)}, lake ${LAKE})`);
check(headSeq.join(',').startsWith('0,2,6,7,15') && maxCharge === 8, `its necks burst up one by one - left, right, centre - and all three roar (heads ${headSeq.join(',')})`);
const ttl = STATS.titles.slice(titles0).map(plain);
check(ttl.includes('PYRATHRAX'), `title card "PYRATHRAX" shown (${ttl.join(' | ')})`);
check(p._perm[2] === true && p._cam === undefined, 'player released when the entrance ends');
check(P0 && plain(P0.nameTag).includes('Pyrathrax') && plain(P0.nameTag).includes('Caldera Hydra'), `boss bar name is set ("${P0 && plain(P0.nameTag)}")`);
check(P0 && P0._invuln === false && P0.getProperty('vorthanax:phase') === 1, 'vulnerable and in stage I once the fight starts');
check(P0 && Math.abs(P0.location.y - floorAt(P0.location.x, P0.location.z)) < 1.6, `it stands in the lake (y ${P0 && P0.location.y.toFixed(1)})`);
await tickN(45);
p.teleport({ x: SPOT.x, y: SPOT.y, z: SPOT.z }, { dimension: abyss });   // (its first attacks may have knocked the player off the dais)
use(p);
await tickN(3);
check(/already rages/.test(lastMsg(p)) && p._slots.Mainhand?.amount === 2 && abyss.getEntities({ type: 'vorthanax:pyrathrax' }).length === 1,
  `a second egg is refused while Pyrathrax lives ("${plain(lastMsg(p)).slice(0, 60)}")`);

// ------------------------------------------------------------ 3. hitboxes
await tickN(20);
const K0 = KJ();
const ps = parts();
check(ps.length === DATA.parts.length && ps.length >= 40, `${ps.length} body-part hitboxes follow the body`);
check(ps.every((x) => x.hasTag(`vtxo:${K0.id}`)) && new Set(ps.map((x) => x.getTags().find((t) => t.startsWith('vtxn:')))).size === ps.length,
  'every hitbox is tagged to its owner with a unique part name');
const have = new Set(ps.map((x) => x.getTags().find((t) => t.startsWith('vtxn:')).slice(5)));
const need = ['head0', 'head1', 'head2', 'jaw0', 'jaw1', 'jaw2', 'snout0', 'throat0', 'throat1', 'throat2', 'neck0_0', 'neck1_2', 'neck2_4',
  'crown', 'chimney_l', 'chimney_r', 'shell_f', 'shell_b', 'shell_l', 'shell_r', 'belly', 'chest', 'rump', 'flank_l', 'flank_r',
  'thigh_l0', 'thigh_r2', 'leg_l0', 'leg_l1', 'leg_l2', 'leg_r0', 'leg_r1', 'leg_r2', 'tail0', 'tail2'];
check(need.every((n) => have.has(n)), 'three heads, jaws, throats, necks, crown, chimneys, shell, belly, six legs and the tail all covered');
const loc = (n) => ps.find((x) => x.hasTag(`vtxn:${n}`))?.location;
const span = Math.hypot(loc('snout0').x - loc('tail2').x, loc('snout0').z - loc('tail2').z);
check(span > 25, `hitboxes cover the full body length (snout to tail ${span.toFixed(1)} blocks)`);
check(loc('head0').y - loc('leg_l0').y > 9 && loc('crown').y > loc('belly').y + 4, `heads tower over the legs (${(loc('head0').y - loc('leg_l0').y).toFixed(1)} blocks), the crown tops the shell`);
const sideL = (n) => { const k = K0; const r = k.yaw * Math.PI / 180; const l = { x: Math.cos(r), z: Math.sin(r) }; const q = loc(n); return (q.x - k.pos.x) * l.x + (q.z - k.pos.z) * l.z; };
check(sideL('head1') > 3 && sideL('head2') < -3 && sideL('leg_l1') > 3 && sideL('leg_r1') < -3, 'left neck and legs on its left, right ones on its right');
const mults = Object.fromEntries(DATA.parts.map((q) => [q.name, q.mult]));
check([0, 1, 2].every((h) => mults[`throat${h}`] === 2) && ['shell_f', 'shell_b', 'shell_l', 'shell_r'].every((n) => mults[n] === 0.5),
  'throats x2, the basalt shell armoured x0.5');
p._slots.Mainhand = new ItemStack('minecraft:netherite_sword');
const hitPart = (n, d = 10) => { const h0 = K0.e._hp; parts().find((x) => x.hasTag(`vtxn:${n}`)).applyDamage(d, { cause: 'entityAttack', damagingEntity: p }); return h0 - K0.e._hp; };
const dThroat = hitPart('throat1'), dNeck = hitPart('neck0_2'), dShell = hitPart('shell_b');
check(dThroat > dNeck && dNeck > dShell && dShell > 0, `the throats are the weak spots, the shell is armour (${dThroat.toFixed(1)} / neck ${dNeck.toFixed(1)} / shell ${dShell.toFixed(1)})`);
check(parts().every((x) => x._hp === x._max), 'hitboxes reset their own health (they never die)');
p._slots.Mainhand = new ItemStack('vorthanax:abyssal_egg', 2);

// ------------------------------------------------------------ 4. walking the Caldera: no sinking into the floor, no floating
p._hp = p._max = 1e9;
{
  const goals = [[90, 30], [200, 30], [300, 30], [20, 30], [150, 12]];
  let reached = 0, worstUp = 0, worstDown = 0, bad = 0, walkTicks = 0, ticks = 0; const ys = [];
  for (const [ang, r] of goals) {
    const gx = EM.x + 0.5 + Math.sin(ang * Math.PI / 180) * r, gz = EM.z + 0.5 + Math.cos(ang * Math.PI / 180) * r;
    p.teleport({ x: gx, y: floorAt(gx, gz), z: gz }, { dimension: abyss });
    p._vel = { x: 0, y: 0, z: 0 };
    let ok = false;
    await tickN(900, () => {
      const k = py(); if (!k) return false;
      const kk = KJ();
      if (kk?.attack?.hold) return;           // a burrow is meant to go under
      ticks++;
      if (k.getProperty('vorthanax:mode') === DATA.modes.walk) walkTicks++;
      const fy = floorAt(k.location.x, k.location.z);
      const lift = k.location.y - fy;
      ys.push(k.location.y);
      worstUp = Math.max(worstUp, lift); worstDown = Math.min(worstDown, lift);
      if (lift > 2.5 || lift < -2.5) bad++;
      if (Math.hypot(k.location.x - gx, k.location.z - gz) < 21) { ok = true; return false; }
    });
    if (ok) reached++;
  }
  console.log(`   Caldera walk: reached ${reached}/${goals.length} goals, ${walkTicks} walk ticks of ${ticks}, y ${Math.min(...ys).toFixed(1)}..${Math.max(...ys).toFixed(1)}, lift ${worstDown.toFixed(1)}..${worstUp.toFixed(1)} (${bad} ticks beyond 2.5)`);
  check(reached === goals.length, 'it walks after its prey all round the Caldera floor');
  check(walkTicks > 60, `it walks (${walkTicks} walk ticks)`);
  check(bad < 6 && worstUp < 3.5 && worstDown > -3.5, `it never sinks into the floor or floats over it (lift ${worstDown.toFixed(1)}..${worstUp.toFixed(1)})`);
}

// ------------------------------------------------------------ 5. every attack, one by one, with its charge-up
const yawDir = (k) => { const r = k.yaw * Math.PI / 180; return { x: -Math.sin(r), z: Math.cos(r) }; };
async function forced(kind, ahead, side = 0, opts = {}) {
  let k = KJ();
  k.nextAttack = 99999;
  await tickN(800, () => { const kk = KJ(); if (!kk) return false; kk.nextAttack = 99999; if (!kk.attack && kk.state === 'fight') return false; });
  k = KJ();
  // stand it in the middle of the Caldera facing east, the player `ahead` blocks in front of it
  const bx = EM.x + 0.5 - 6, bz = EM.z + 0.5;
  k.e.teleport({ x: bx, y: floorAt(bx, bz), z: bz }, { rotation: { x: 0, y: -90 } });
  k.yaw = -90; k.e.setRotation({ x: 0, y: -90 });
  await tickN(4);
  const f = yawDir(k), l = { x: f.z, z: -f.x };
  const px = k.pos.x + f.x * ahead + l.x * side, pz = k.pos.z + f.z * ahead + l.z * side;
  p.teleport({ x: px, y: floorAt(px, pz), z: pz }, { dimension: abyss });
  p._vel = { x: 0, y: 0, z: 0 }; p._hp = p._max = 1e9; p._ground = opts.ground ?? true;
  k.target = p;
  const R = { kind, heads: [], charge: [], hc: [], beamMax: 0, beamTicks: 0, minY: 1e9, maxY: -1e9, invuln: false, surfaced: undefined, dmg: 0, t: 0 };
  const d0 = STATS.damageToPlayers, l0 = STATS.dmg.length;
  const y0 = k.pos.y;
  k.startAttack(kind);
  let after = 0;
  await tickN(900, () => {
    const kk = KJ(); if (!kk) return false;
    watchFx();
    p._vel = { x: 0, y: 0, z: 0 };
    if (opts.each) opts.each(kk, R);
    const e = kk.e;
    const h = e.getProperty('vorthanax:heads') ?? 0, c = e.getProperty('vorthanax:charge') ?? 0, b = e.getProperty('vorthanax:beam') ?? 0;
    if (h !== R.heads.at(-1)) R.heads.push(h);
    if (c !== R.charge.at(-1)) { R.charge.push(c); R.hc.push(`${h}:${c}`); }
    R.beamMax = Math.max(R.beamMax, b); if (b > 0) R.beamTicks++;
    R.minY = Math.min(R.minY, e.location.y); R.maxY = Math.max(R.maxY, e.location.y);
    if (e._invuln) R.invuln = true;
    if (kk.attack) { R.t++; return; }
    kk.nextAttack = 99999;                  // nothing else starts while this one plays out
    if (R.surfaced === undefined) R.surfaced = { ...e.location };
    if (++after > (opts.after ?? 50)) return false;
  });
  R.dmg = STATS.damageToPlayers - d0;
  R.log = STATS.dmg.slice(l0).filter((x) => x[0] === 'minecraft:player').map((x) => `${x[1]} ${x[2]}`);
  R.y0 = y0;
  KJ().nextAttack = 99999;
  return R;
}
const pid = (id) => (STATS.pids || new Set()).has(`vorthanax:${id}`);
{
  const r = await forced('roar', 12);
  check(r.dmg > 0 && p._effects.slowness > 0 && r.heads.includes(15) && r.charge.includes(8), `ROAR: all three heads glow and the heat blast staggers and singes (${r.dmg.toFixed(0)} dmg)`);
  check(pid('py_heat_ring') && pid('py_heat') && fxKinds.has(FXK.ring), 'the roar throws a heat ring (particles) and a shockwave ring (model)');
}
{
  const r = await forced('bite', 21);
  check(r.dmg > 0 && r.t >= 30, `TRIPLE BITE: the heads lunge down at prey in front of it (${r.dmg.toFixed(0)} dmg)`);
}
{
  fxKinds.clear();
  const r = await forced('volley', 26, 0, { after: 50 });
  const order = r.heads.filter((h) => h > 0 && h < 8);
  check(order.join(',').startsWith('2,1,4'), `MAGMA VOLLEY: the glow climbs the left, centre, then right neck (${order.join(',')})`);
  check(r.charge.includes(7) && r.charge.includes(8), `each neck charges up to the jaws before it spits (${r.charge.join('')})`);
  check(fxKinds.has(FXK.bomb) && fxKinds.has(FXK.flare) && pid('py_trail') && pid('py_pool'), 'the bombs are models with burning trails, flaring on impact and leaving burning ground');
  check(r.dmg > 0, `the bombs land on the player (${r.dmg.toFixed(0)} dmg)`);
}
{
  const r = await forced('sweep', 27, 0, { after: 40 });
  const climb = r.hc.filter((s) => s.startsWith('1:')).map((s) => +s.split(':')[1]);
  check(climb.join('').startsWith('1234567'), `MOLTEN BREATH: the glow climbs the centre neck segment by segment (${climb.join('')})`);
  check(r.hc.includes('9:8'), 'then the whole shell lights up as it fires');
  check(r.beamMax >= 4 && r.beamTicks > 40, `the breath is a model beam drawn ${r.beamMax} segments long for ${r.beamTicks} ticks`);
  check(r.dmg > 0 && pid('py_beam_spark') && pid('py_pool_flame'), `the beam rakes the ground, burns the player and leaves fire behind (${r.dmg.toFixed(0)} dmg)`);
}
{
  fxKinds.clear();
  const r = await forced('geysers', 22, 0, { after: 60 });
  check(r.dmg > 0 && fxKinds.has(FXK.pillar) && fxKinds.has(FXK.ring) && pid('py_crack') && pid('py_warn') && pid('py_column'),
    `LAVA GEYSERS: cracks race out, warning circles glow, lava pillars erupt (${r.dmg.toFixed(0)} dmg)`);
  check(r.heads.includes(8) && r.charge.includes(4), 'the crown and chimneys glow as it rears');
}
{
  fxKinds.clear();
  const r = await forced('meteor', 20, 0, { after: 70 });
  check(r.heads.includes(8) && r.charge.includes(8), 'CROWN ERUPTION: the volcanic crown blazes');
  check(r.dmg > 0 && fxKinds.has(FXK.meteor) && pid('py_warn_big') && pid('py_ring_big'), `burning rocks fall on marked spots (${r.dmg.toFixed(0)} dmg)`);
}
{
  fxKinds.clear();
  let pz;
  const r = await forced('burrow', 26, 4, { after: 30, each: (k, R) => { if (pz === undefined) pz = { ...p.location }; } });
  const near = r.surfaced ? Math.hypot(r.surfaced.x - pz.x, r.surfaced.z - pz.z) : 99;
  check(r.minY < r.y0 - 8 && r.invuln, `BURROW: it digs deep into the floor (lowest y ${r.minY.toFixed(1)}) and can't be hurt down there`);
  check(near < 4, `it tunnels over and bursts up right under its prey (${near.toFixed(1)} blocks away)`);
  check(r.dmg > 0 && fxKinds.has(FXK.pillar), `the eruption hurls the player (${r.dmg.toFixed(0)} dmg)`);
  const k = py();
  check(k && k._invuln === false && Math.abs(k.location.y - floorAt(k.location.x, k.location.z)) < 2 && !k.getDynamicProperty('vtx:under'),
    'it ends back on the floor and vulnerable');
}
{
  fxKinds.clear();
  const r = await forced('wave', 16, 0, { after: 50 });
  check(r.dmg > 0 && fxKinds.has(FXK.wave) && r.charge.includes(8), `LAVA WAVE: the shell glows, slams, and a ring of lava rolls out over a grounded player (${r.dmg.toFixed(0)} dmg)`);
  const j = await forced('wave', 16, 0, { after: 50, ground: false });
  check(j.dmg === 0, `jumping it dodges the wave (${j.dmg.toFixed(0)} dmg${j.log.length ? ': ' + j.log.join(', ') : ''})`);
}
p._ground = true;
const fxLeft = abyss.getEntities({ type: 'vorthanax:py_fx' });
check(fxLeft.length === 0, `every effect model is cleaned up (${fxLeft.map((e) => e.getProperty('vorthanax:fx')).join(',') || 'none left'})`);

// ------------------------------------------------------------ 6. the fight: three stages
KJ().nextAttack = 30;
p._hp = p._max = 1e9;
const names = new Set(); const phases = new Set(); const acts = {}; let lastAct = 0; let ticks = 0;
let walkTicks = 0, maxLift = -1e9, minLift = 1e9;
const t0 = system.currentTick;
STATS.damageToPlayers = 0;
const titlesF = STATS.titles.length;
await tickN(30000, (t) => {
  const b = py();
  if (!b) return false;
  ticks++;
  watchFx();
  names.add(plain(b.nameTag));
  const ph = b.getProperty('vorthanax:phase');
  phases.add(ph);
  const a = b.getProperty('vorthanax:action');
  if (a !== lastAct) { if (a) acts[a] = (acts[a] || 0) + 1; lastAct = a; }
  if (b.getProperty('vorthanax:mode') === DATA.modes.walk) walkTicks++;
  if (!KJ()?.attack?.hold) {
    const lift = b.location.y - floorAt(b.location.x, b.location.z);
    maxLift = Math.max(maxLift, lift); minLift = Math.min(minLift, lift);
  }
  // the player kites it round the Caldera floor at changing range
  const ang = (t - t0) * 0.011;
  const r = 10 + 26 * (0.5 + 0.5 * Math.sin((t - t0) / 260));
  if (t % 10 === 0) { const x = EM.x + 0.5 + Math.sin(ang) * r, z = EM.z + 0.5 + Math.cos(ang) * r; p.teleport({ x, y: floorAt(x, z), z }, { dimension: abyss }); p._vel = { x: 0, y: 0, z: 0 }; }
  if (t % 4 === 0) { const l = parts(); if (l.length) l[(t / 4) % l.length | 0].applyDamage(8, { cause: 'entityAttack', damagingEntity: p }); }
});
const actName = Object.fromEntries(Object.entries(A).map(([k, v]) => [v, k]));
const ttlF = STATS.titles.slice(titlesF).map(plain);
console.log('   stages seen:', [...phases].join(','), '| names:', [...names].join(' / '));
console.log('   actions:', JSON.stringify(Object.fromEntries(Object.entries(acts).map(([k, v]) => [actName[k], v]))));
console.log(`   walk ticks ${walkTicks}, lift over the floor ${minLift.toFixed(1)}..${maxLift.toFixed(1)}`);
console.log('   titles:', ttlF.join(' | '));
check(!py(), `Pyrathrax was defeated (after ${ticks} ticks)`);
check([1, 2, 3].every((s) => phases.has(s)), 'went through stages I, II and III');
check(ttlF.includes('STAGE II') && ttlF.includes('STAGE III'), 'stage II and III title cards');
check([...names].every((n) => n.includes('Pyrathrax')) && [...names].some((n) => n.includes('Stage III')), 'boss bar always reads Pyrathrax and shows Stage III');
const used = Object.keys(acts).map((k) => actName[k]).filter((n) => n !== 'emerge' && n !== 'surface');
check(used.length >= 5, `chose at least five different attacks by itself (${used.join(', ')})`);
check(acts[A.meteor] > 0 && acts[A.wave] > 0, 'opened stage II with the crown eruption and stage III with the lava wave');
check(minLift > -3 && maxLift < 3, `never sank into the floor or floated over it during the fight (${minLift.toFixed(1)}..${maxLift.toFixed(1)})`);
check(STATS.damageToPlayers > 0, 'its attacks hurt the player');
check(pid('py_cinders'), 'stage III cinders pour off its crown');

// ------------------------------------------------------------ 7. the death scene + loot
const xp0 = STATS.xp || 0;
let corpse = false, locked = false; const cc = [];
await tickN(260, () => {
  const c = abyss.getEntities({ type: 'vorthanax:pyrathrax_corpse' })[0];
  if (c) { corpse = true; const v = c.getProperty('vorthanax:charge'); if (v !== undefined && v !== cc.at(-1)) cc.push(v); }
  if (p._perm[2] === false) locked = true;
});
check(corpse, 'the collapse plays on the corpse model');
check(locked, 'death cinematic locks the player');
check(cc.includes(8) && cc.includes(0) && cc.length >= 4 && cc.at(-1) === 0, `the magma in its cracks flickers and cools (${cc.join('')})`);
check(abyss.getEntities({ type: 'vorthanax:pyrathrax_corpse' }).length === 0 && parts().length === 0, 'corpse and hitboxes cleaned up');
check(p._perm[2] === true && p._cam === undefined, 'player released after the death scene');
check(STATS.titles.map(plain).includes('PYRATHRAX HAS FALLEN'), 'title "PYRATHRAX HAS FALLEN"');
const loot = () => STATS.items || [];   // (spawnItem replaces the array: read it fresh)
const count = (id) => loot().filter((i) => i.startsWith(id + ' x')).map((i) => +i.split(' x')[1]);
check(count('vorthanax:ember_heart').some((n) => n >= 1 && n <= 2), `Ember Heart dropped (${count('vorthanax:ember_heart')})`);
check(count('vorthanax:ember_scale').some((n) => n >= 28 && n <= 36), `Ember Scales dropped (${count('vorthanax:ember_scale')})`);
check(count('vorthanax:ember_crystal').some((n) => n >= 10 && n <= 16), `Ember Crystals dropped (${count('vorthanax:ember_crystal')})`);
const eggs = (STATS.blocksSet || []).filter((b) => b.startsWith('vorthanax:cinder_egg@vorthanax:ember_abyss'));
check(eggs.length === 1 || count('vorthanax:cinder_egg').length > 0, 'the Cinder Egg is placed on the ground where it fell (or dropped as an item)');
check((STATS.xp || 0) - xp0 === 90000, `90,000 XP sprayed out in legal orb sizes (+${(STATS.xp || 0) - xp0})`);
check(slainCount('pyrathrax') === 1, 'the Abyss remembers it fell (slain count 1)');

// ------------------------------------------------------------ 8. the Ember Heart still wakes Gorgauth at the Colossus Pit
{
  const pit = SITES.colossusPit.altar;
  p._slots.Mainhand = new ItemStack('vorthanax:ember_heart', 1);
  p.teleport({ x: pit.x + 0.5, y: floorAt(pit.x + 0.5, pit.z + 10.5) ?? 82, z: pit.z + 10.5 }, { dimension: abyss });
  await tickN(45);
  use(p);
  await tickN(120);
  const ti = abyss.getEntities({ type: 'vorthanax:titan' })[0];
  check(!!ti && p._slots.Mainhand === undefined, `the Ember Heart Pyrathrax dropped still wakes Gorgauth at the Colossus Pit ("${plain(lastMsg(p)).slice(0, 60)}")`);
  await tickN(300);
  for (const e of abyss.getEntities({ type: 'vorthanax:titan' })) e.remove();
  for (const e of abyss.getEntities({ type: 'vorthanax:titan_part' })) e.remove();
  await tickN(60);
}

// ------------------------------------------------------------ 9. one boss at a time
{
  const ti = abyss.spawnEntity('vorthanax:titan', { x: EM.x + 30.5, y: floorAt(EM.x + 30.5, EM.z + 0.5), z: EM.z + 0.5 });
  await tickN(40);
  p.teleport({ x: SPOT.x, y: SPOT.y, z: SPOT.z }, { dimension: abyss });
  p._slots.Mainhand = new ItemStack('vorthanax:abyssal_egg', 1);
  await tickN(45);
  use(p);
  await tickN(3);
  check(!py() && /Gorgauth/.test(lastMsg(p)) && p._slots.Mainhand?.amount === 1, `the egg refuses while Gorgauth walks the Caldera ("${plain(lastMsg(p)).slice(0, 60)}")`);
  ti.remove();
  for (const e of abyss.getEntities({ type: 'vorthanax:titan_part' })) e.remove();
  await tickN(60);
}

// ------------------------------------------------------------ 10. old worlds: the retired Cinder Hydra and its corpse
{
  const items0 = (STATS.items || []).length;
  const hearts0 = count('vorthanax:ember_heart').length;
  const old = abyss.spawnEntity('vorthanax:ember_hydra', { x: EM.x + 10.5, y: 110, z: EM.z + 0.5 });
  const oc = abyss.spawnEntity('vorthanax:corpse', { x: EM.x - 14.5, y: 86, z: EM.z + 0.5 });
  oc.addTag('vtxk:pyrathrax');
  oc.setProperty('vorthanax:variant', 1);
  if (process.env.PY_DEBUG) { const r0 = oc.remove.bind(oc); oc.remove = () => { console.log('OLD CORPSE REMOVED', new Error().stack); r0(); }; }
  await tickN(90);
  const newItems = (STATS.items || []).slice(items0);
  check(!old.isValid && /crumbles into ash/.test((p._msgs || []).join('|')), 'a Cinder Hydra left in an old world crumbles to ash with a message');
  check(newItems.some((i) => i.startsWith('vorthanax:abyssal_egg')), 'its Abyssal Hydra Egg is handed back');
  check(abyss.getEntities({ type: 'vorthanax:hitbox' }).length === 0, 'the old hydra code never picks it up (no old hitboxes)');
  check(!oc.isValid && count('vorthanax:ember_heart').length > hearts0 && p._perm[2] === true,
    `an old Cinder Hydra corpse pays out its spoils without replaying the old death scene (${oc.isValid ? 'still there' : 'gone'}, hearts ${hearts0} -> ${count('vorthanax:ember_heart').length}, ${p._perm[2] ? 'free' : 'locked'})`);
}

// ------------------------------------------------------------ 11. spawn-egg Pyrathrax + rejoin restore
const egg = abyss.spawnEntity('vorthanax:pyrathrax', { x: EM.x + 12.5, y: 86, z: EM.z + 6.5 });
await tickN(260);
check(egg.isValid && egg.getProperty('vorthanax:phase') >= 1 && egg._invuln === false, 'a spawn-egg Pyrathrax rises and starts its fight');
check(egg.getDynamicProperty('vtx:home') !== undefined, 'it remembers its home spot');
check(p.locatorBar.getAllWaypoints().some((w) => w.entity === egg && w.textureSelector.textureBoundsList[0].texture.path === 'textures/ui/vorthanax/wp_pyrathrax'),
  'its head icon shows on the locator bar of the player nearby');
p.inputPermissions.setPermissionCategory(2, false); p.inputPermissions.setPermissionCategory(1, false);
world.afterEvents.playerSpawn.fire({ player: p, initialSpawn: true });
await tickN(30);
check(p._perm[2] === true && p._perm[1] === true, 'a player who left mid-cinematic gets control back on rejoin');
egg.remove();
await tickN(60);
check(parts().length === 0, 'its hitboxes go with it');

// ------------------------------------------------------------ 12. the shared systems: codex page, locator bar icon, arena
{
  const codex = await import(path.join(here, 'bp', 'codex.js'));
  const wps = await import(path.join(here, 'bp', 'waypoints.js'));
  const guard = await import(path.join(here, 'bp', 'arena_guard.js'));
  const bosses = codex.codexChapters().find((c) => c.id === 'bosses').pages;
  const pg = bosses.find((x) => x.id === 'boss:pyrathrax');
  const txt = pg ? plain(codex.pageText(pg, p)) : '';
  check(!!pg && bosses.map((x) => x.id).join(',').startsWith('boss:vorthanax,boss:pyrathrax,boss:gorgauth'), `the codex's Pyrathrax page sits between Vorthanax and Gorgauth (${bosses.map((x) => x.id.slice(5)).join(', ')})`);
  check(['3,200 health', 'Triple Bite', 'Magma Volley', 'Molten Breath', 'Lava Geysers', 'Crown Eruption', 'Burrow', 'Lava Wave', 'Ember Heart', '90,000 XP',
    `${ALTAR.x}, ${ALTAR.y}, ${ALTAR.z}`].every((w) => txt.includes(w)) && !/undefined|NaN/.test(txt), 'it describes the new moveset, health, summon spot and drops');
  const def = wps.bossWaypointDefs().get('vorthanax:pyrathrax');
  const fs = await import('fs');
  check(def?.icon === 'textures/ui/vorthanax/wp_pyrathrax' && fs.existsSync(path.join(here, '..', 'out', 'Vorthanax_RP', def.icon + '.png')) && !wps.bossWaypointDefs().has('vorthanax:ember_hydra'),
    'the locator bar knows Pyrathrax by its own head icon (and no longer the retired hydra)');
  const ar = guard.arenaAt('vorthanax:ember_abyss', EM);
  check(ar?.name === 'Caldera' && ar.boss.includes('vorthanax:pyrathrax') && ar.x1 - ar.x0 + 1 === 128 && ar.z1 - ar.z0 + 1 === 128 && guard.inArena('vorthanax:ember_abyss', SPOT),
    `the arena guard keeps the whole 128 x 128 Caldera clear (${ar && `${ar.x0}..${ar.x1}, ${ar.z0}..${ar.z1}`})`);
}

report();
