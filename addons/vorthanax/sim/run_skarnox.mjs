// Skarnox, the Glowscar Tyrant: the Tyrant Lure hints and summon at the Ground Zero altar, the rise out of
// the crater, the body-part hitboxes (throat weak spot, armoured crystals), the tail whip, walking the real
// crater (its height maps), the three stages with the fission-beam charge wave and the stage III pulse, the
// death scene and loot, the one-boss rule, the spawn-egg path and the rejoin restore.
// Runs against the real main.js (which imports skarnox.js and kaiju_core.js).
// Usage: node run_skarnox.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import path from 'path';
import { fileURLToPath } from 'url';
import { setup } from './harness.mjs';

const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, scar } = await setup();
const { ItemStack, Difficulty } = mc;
const here = path.dirname(fileURLToPath(import.meta.url));
const { SITES, slainCount } = await import(path.join(here, 'bp', 'lib.js'));
const { SKARNOX_DATA: DATA } = await import(path.join(here, 'bp', 'skarnox_pose_data.js'));
const S = SITES.groundZero;
const ALTAR = S.altar, EM = S.emerge, SPOT = S.spot;
const A = DATA.actions;

// The real crater: the four Ground Zero tiles stand on the wastes plain (y 47); once the realm script has
// placed a tile, its columns follow that tile's exported height map exactly (crater floor, spikes, rim, altar).
const GZ = S.tiles.map(([key, o]) => [`vorthanax:${key}`, key, o]);
const placed = (id) => scar._structs.some((x) => x.id === id);
const tilesPlaced = () => GZ.every(([id]) => placed(id));
scar._terrain = () => ({ ground: 47 });
scar._override = (loc) => {
  const fx = Math.floor(loc.x), fz = Math.floor(loc.z);
  for (const [id, key, o] of GZ) {
    const lx = fx - o.x, lz = fz - o.z;
    if (lx < 0 || lz < 0 || lx >= 64 || lz >= 64) continue;
    const H = (globalThis.__HEIGHTS || {})[key];
    if (!placed(id) || !H) return undefined;
    if (loc.y < o.y) return 'minecraft:stone';
    const h = H[lx][lz];
    if (h <= 0) return undefined;
    return loc.y < o.y + h ? 'vorthanax:scarstone' : 'minecraft:air';
  }
  return undefined;
};
const floorAt = (x, z) => { const h = scar.getBlockFromRay({ x, y: 120, z }, { x: 0, y: -1, z: 0 }, { maxDistance: 120 }); return h ? h.block.location.y + 1 : undefined; };

const sk = () => scar.getEntities({ type: 'vorthanax:skarnox' })[0];
const parts = () => scar.getEntities({ type: 'vorthanax:skarnox_part' });
const lastMsg = (p) => (p._msgs || []).at(-1) || '';
const plain = (s) => s.replace(/§./g, '');
const use = (p) => world.afterEvents.itemUse.fire({ source: p, itemStack: p._slots.Mainhand });
await tickN(10);

// ------------------------------------------------------------ 1. the Tyrant Lure points the way
const p = addPlayer('Alex', { x: 0, y: 64, z: 0 }, ow);
p._slots.Mainhand = new ItemStack('vorthanax:tyrant_lure', 2);
use(p);
await tickN(3);
check(plain(lastMsg(p)).includes('Ground Zero') && plain(lastMsg(p)).includes('Glowscar Wastes'), 'outside the wastes the lure names the Ground Zero crater');
p.teleport({ x: ALTAR.x + 150, y: 60, z: ALTAR.z }, { dimension: scar });
await tickN(1200, () => (tilesPlaced() ? false : undefined));
check(tilesPlaced(), `the realm lays out all four Ground Zero tiles (${scar._structs.length} structures placed)`);
await tickN(45);
use(p);
await tickN(3);
check(/\d+ blocks away/.test(lastMsg(p)), `far from the altar it gives the distance ("${plain(lastMsg(p)).slice(0, 70)}...")`);
check(p._slots.Mainhand?.amount === 2, 'no lure is used up by a hint');

// the crater as the boss will see it
const FLOOR = floorAt(EM.x + 0.5, EM.z + 0.5);
const floorRing = [];
for (let a = 0; a < 360; a += 30) floorRing.push(floorAt(EM.x + Math.sin(a * Math.PI / 180) * 14, EM.z + Math.cos(a * Math.PI / 180) * 14));
console.log(`   crater: centre y ${FLOOR}, floor ring y ${Math.min(...floorRing)}..${Math.max(...floorRing)}, altar spot y ${floorAt(SPOT.x, SPOT.z)}`);
check(FLOOR !== undefined && FLOOR < 47 && Math.max(...floorRing) <= 42, 'the crater floor sits below the wastes plain');
check(floorAt(SPOT.x, SPOT.z) === Math.floor(SPOT.y), `the altar spot stands on the altar (y ${SPOT.y})`);

// ------------------------------------------------------------ 2. Peaceful refuses, then the summon
p.teleport({ x: SPOT.x, y: SPOT.y, z: SPOT.z }, { dimension: scar });
await tickN(45);
const diff = world.getDifficulty;
world.getDifficulty = () => Difficulty.Peaceful;
use(p);
await tickN(3);
world.getDifficulty = diff;
check(/Peaceful/.test(lastMsg(p)) && p._slots.Mainhand?.amount === 2 && !sk(), 'on Peaceful the lure fizzles and nothing rises');
await tickN(45);
const titles0 = STATS.titles.length;
use(p);
await tickN(3);
check(p._slots.Mainhand?.amount === 1, 'one Tyrant Lure consumed');
check(p._perm && p._perm[2] === false, 'player locked into the summoning cinematic');
let minY = 1e9, maxCharge = 0, emergeSeen = false; const chargeSeq = [];
await tickN(150, () => {
  const t = sk();
  if (!t) return;
  minY = Math.min(minY, t.location.y);
  const c = t.getProperty('vorthanax:charge') ?? 0;
  if (c !== chargeSeq.at(-1)) chargeSeq.push(c);
  maxCharge = Math.max(maxCharge, c);
  if (t.getProperty('vorthanax:action') === A.emerge) emergeSeen = true;
});
const K = sk();
check(!!K, 'Skarnox spawned in the crater');
check(K && Math.hypot(K.location.x - EM.x, K.location.z - EM.z) < 4, 'it claws its way up at the crater centre');
check(emergeSeen, 'the emerge animation plays');
check(minY < FLOOR - 20, `it rises from deep under the crater floor (lowest y ${minY.toFixed(1)}, floor ${FLOOR})`);
check(K && K._invuln === true, 'invulnerable during its entrance');
await tickN(160, () => { const t = sk(); if (t) { const c = t.getProperty('vorthanax:charge') ?? 0; if (c !== chargeSeq.at(-1)) chargeSeq.push(c); maxCharge = Math.max(maxCharge, c); } });
check(maxCharge === 8 && chargeSeq.join(',').includes('1,2,3,4,5,6,7,8'), `its crystals light club to head and blaze as it roars (${chargeSeq.join('')})`);
const ttl = STATS.titles.slice(titles0).map(plain);
check(ttl.includes('SKARNOX'), `title card "SKARNOX" shown (${ttl.join(' | ')})`);
check(p._perm[2] === true && p._cam === undefined, 'player released when the entrance ends');
check(K && plain(K.nameTag).includes('Skarnox'), `boss bar name is set ("${K && plain(K.nameTag)}")`);
check(K && K._invuln === false && K.getProperty('vorthanax:phase') === 1, 'vulnerable and in stage I once the fight starts');
{ const fy = floorAt(K.location.x, K.location.z); check(Math.abs(K.location.y - fy) < 2, `it stands on the crater floor (y ${K.location.y.toFixed(1)}, ground ${fy})`); }
// a second lure while it lives
await tickN(45);
use(p);
await tickN(3);
check(/already stalks/.test(lastMsg(p)) && p._slots.Mainhand?.amount === 1 && scar.getEntities({ type: 'vorthanax:skarnox' }).length === 1,
  'a second lure is refused while Skarnox lives');

// ------------------------------------------------------------ 3. hitboxes
await tickN(20);
const ps = parts();
check(ps.length === DATA.parts.length && ps.length >= 30, `${ps.length} body-part hitboxes follow the body`);
check(ps.every((x) => x.hasTag(`vtxo:${K.id}`)) && new Set(ps.map((x) => x.getTags().find((t) => t.startsWith('vtxn:')))).size === ps.length,
  'every hitbox is tagged to its owner with a unique part name');
const need = ['head', 'jaw', 'brow', 'throat', 'neck', 'chest_l', 'chest_r', 'belly', 'hips', 'arm_l', 'arm_r', 'claw_l', 'claw_r', 'thigh_l',
  'thigh_r', 'shin_l', 'shin_r', 'foot_l', 'foot_r', 'tail0', 'tail2', 'tail4', 'club', 'cr_back0', 'cr_spine', 'cr_sh_l', 'cr_tail0'];
const have = new Set(ps.map((x) => x.getTags().find((t) => t.startsWith('vtxn:')).slice(5)));
check(need.every((n) => have.has(n)), `head, jaw, brow, throat, neck, chest, belly, arms, claws, legs, feet, tail, club and crystals all covered`);
const loc = (n) => ps.find((x) => x.hasTag(`vtxn:${n}`))?.location;
const span = Math.hypot(loc('snout').x - loc('club').x, loc('snout').z - loc('club').z);
check(span > 28, `hitboxes cover the full body length (snout to club ${span.toFixed(1)} blocks)`);
check(loc('head').y - loc('foot_l').y > 22, `it towers over the crater (feet to head ${(loc('head').y - loc('foot_l').y).toFixed(1)} blocks)`);
check(loc('foot_l').y < loc('belly').y - 8 && loc('cr_spine').y > loc('belly').y, 'feet hitboxes sit low, the dorsal crystals high');
const mults = Object.fromEntries(DATA.parts.map((q) => [q.name, q.mult]));
check(mults.throat === 2 && ['cr_back0', 'cr_back1', 'cr_spine', 'cr_hip', 'cr_sh_l', 'cr_sh_r', 'cr_tail0', 'cr_tail1'].every((n) => mults[n] === 0.6),
  'throat fissure x2, dorsal crystals armoured x0.6');
p._slots.Mainhand = new ItemStack('minecraft:netherite_sword');
const hitPart = (n, d = 10) => { const h0 = K._hp; parts().find((x) => x.hasTag(`vtxn:${n}`)).applyDamage(d, { cause: 'entityAttack', damagingEntity: p }); return h0 - K._hp; };
const dThroat = hitPart('throat'), dTail = hitPart('tail3'), dCry = hitPart('cr_back0');
check(dThroat > dTail && dTail > dCry && dCry > 0, `the throat fissure is the weak spot, the crystals are armour (${dThroat.toFixed(1)} / tail ${dTail.toFixed(1)} / crystal ${dCry.toFixed(1)})`);
check(parts().every((x) => x._hp === x._max), 'hitboxes reset their own health (they never die)');

// ------------------------------------------------------------ 4. sneak up behind it: the tail whip spins round
p._hp = p._max = 1e9;
let whipped = false, spun = 0; const dmg0 = STATS.damageToPlayers;
{
  let lastYaw;
  await tickN(500, () => {
    const b = sk(); if (!b) return false;
    const a = b.getProperty('vorthanax:action');
    const yaw = b.getRotation().y;
    if (a === A.tail_whip) { whipped = true; if (lastYaw !== undefined) spun += ((yaw - lastYaw + 540) % 360) - 180; }
    lastYaw = yaw;
    const r = yaw * Math.PI / 180, f = { x: -Math.sin(r), z: Math.cos(r) };
    if (!whipped && system.currentTick % 5 === 0) {
      const x = b.location.x - f.x * 18, z = b.location.z - f.z * 18;
      p.teleport({ x, y: floorAt(x, z), z }, { dimension: scar });
    }
    if (whipped && a !== A.tail_whip && STATS.damageToPlayers > dmg0) return false;
  });
}
check(whipped && STATS.damageToPlayers > dmg0, 'standing behind it draws a tail whip that connects');
check(Math.abs(spun) > 300, `the whip spins the whole body round (${spun.toFixed(0)} degrees)`);

// ------------------------------------------------------------ 5. walking the crater: no climbing the crystal spikes, no getting stuck
{
  const b = sk();
  const goals = [[0, 26], [90, 26], [200, 24], [300, 26], [30, 8]];
  let reached = 0, walkY = [], over = 0, worst = 0, walkTicks = 0;
  for (const [ang, r] of goals) {
    const gx = EM.x + Math.sin(ang * Math.PI / 180) * r, gz = EM.z + Math.cos(ang * Math.PI / 180) * r;
    p.teleport({ x: gx, y: floorAt(gx, gz), z: gz }, { dimension: scar });
    let ok = false;
    await tickN(700, () => {
      const k = sk(); if (!k) return false;
      if (k.getProperty('vorthanax:mode') === DATA.modes.walk) walkTicks++;
      // ground under the body = the middle of a 3x3 patch 3 blocks apart, so a one-column dip right under its centre
      // doesn't count as lift (the body is wider than that), while standing on a spike still does
      const pts = [];
      for (const dx of [-3, 0, 3]) for (const dz of [-3, 0, 3]) { const v = floorAt(k.location.x + dx, k.location.z + dz); if (v !== undefined) pts.push(v); }
      pts.sort((a, b) => a - b);
      const fy = pts.length ? pts[(pts.length - 1) >> 1] : k.location.y;
      walkY.push(k.location.y);
      const lift = k.location.y - fy;
      worst = Math.max(worst, lift);
      if (lift > 3) over++;
      if (Math.hypot(k.location.x - gx, k.location.z - gz) < 18) { ok = true; return false; }
    });
    if (ok) reached++;
  }
  const lo = Math.min(...walkY), hi = Math.max(...walkY);
  console.log(`   crater walk: reached ${reached}/${goals.length} goals, ${walkTicks} walk ticks, y ${lo.toFixed(1)}..${hi.toFixed(1)}, highest above the ground under it ${worst.toFixed(1)} (${over} ticks > 3)`);
  check(reached === goals.length, 'it walks to every corner of the crater floor without getting stuck');
  check(lo > FLOOR - 6 && hi < FLOOR + 8, `it stays on the crater floor (y ${lo.toFixed(1)}..${hi.toFixed(1)})`);
  check(over < 20, 'it never climbs up onto the crystal spikes');
}

// ------------------------------------------------------------ 6. the fight: three stages, the fission beam, the pulse
p._hp = p._max = 1e9;
const names = new Set(); const phases = new Set(); const acts = {}; let lastAct = 0; let ticks = 0;
let walkTicks = 0, beamTicks = 0, maxY = -1e9, minYf = 1e9, lastCharge = 0, pulse3 = 0, fallout = 0;
const seqs = []; let seq;
const t0 = system.currentTick;
STATS.damageToPlayers = 0;
const titlesF = STATS.titles.length;
await tickN(24000, (t) => {
  const b = sk();
  if (!b) return false;
  ticks++;
  names.add(plain(b.nameTag));
  const ph = b.getProperty('vorthanax:phase');
  phases.add(ph);
  const a = b.getProperty('vorthanax:action');
  if (a !== lastAct) {
    if (a) acts[a] = (acts[a] || 0) + 1;
    if (a === A.breath) { seq = []; seqs.push(seq); }
    if (a === A.pulse && ph === 3) pulse3++;
    lastAct = a;
  }
  const ch = b.getProperty('vorthanax:charge') ?? 0;
  if (ch !== lastCharge) { if (a === A.breath && ch > lastCharge && seq) seq.push(ch); lastCharge = ch; }
  if (a === A.breath && ch === 8) beamTicks++;
  if (b.getProperty('vorthanax:mode') === DATA.modes.walk) walkTicks++;
  maxY = Math.max(maxY, b.location.y); minYf = Math.min(minYf, b.location.y);
  // the player kites it round the crater floor
  const ang = (t - t0) * 0.012;
  const r = 12 + 12 * (0.5 + 0.5 * Math.sin((t - t0) / 230));
  if (t % 10 === 0) { const x = EM.x + Math.sin(ang) * r, z = EM.z + Math.cos(ang) * r; p.teleport({ x, y: floorAt(x, z), z }, { dimension: scar }); }
  if (t % 4 === 0) { const l = parts(); if (l.length) l[(t / 4) % l.length | 0].applyDamage(9, { cause: 'entityAttack', damagingEntity: p }); }
});
const actName = Object.fromEntries(Object.entries(A).map(([k, v]) => [v, k]));
const ttlF = STATS.titles.slice(titlesF).map(plain);
console.log('   stages seen:', [...phases].join(','), '| names:', [...names].join(' / '));
console.log('   actions:', JSON.stringify(Object.fromEntries(Object.entries(acts).map(([k, v]) => [actName[k], v]))));
console.log(`   walk ticks ${walkTicks}, y range ${minYf.toFixed(1)}..${maxY.toFixed(1)}, beam charge orders ${seqs.map((q) => q.join('')).join(' ')}`);
console.log('   titles:', ttlF.join(' | '));
check(!sk(), `Skarnox was defeated (after ${ticks} ticks)`);
check([1, 2, 3].every((s) => phases.has(s)), 'went through stages I, II and III');
check(ttlF.includes('STAGE II') && ttlF.includes('STAGE III'), 'stage II and III title cards');
check([...names].every((n) => n.includes('Skarnox')) && [...names].some((n) => n.includes('III')), 'boss bar always reads Skarnox and shows Stage III');
const used = Object.keys(acts).map((k) => actName[k]).filter((n) => n !== 'emerge');
check(used.length >= 5, `used at least five different attacks (${used.join(', ')})`);
check(acts[A.breath] > 0 && beamTicks > 20, `fired the fission beam (${acts[A.breath] || 0} times, ${beamTicks} beam ticks)`);
const fullSeqs = seqs.filter((q) => q[0] === 1);
check(fullSeqs.some((q) => q.join('') === '12345678') && fullSeqs.every((q) => '12345678'.startsWith(q.join(''))),
  'the beam charge wave climbs crystal by crystal, 1 to 8');
check(pulse3 > 0, `unleashed the fission pulse in stage III (${pulse3} times)`);
check(acts[A.eruption] > 0 && acts[A.stomp] > 0, 'crystal eruptions and stomp quakes');
check(walkTicks > 100, `it stalks across the crater (${walkTicks} walk ticks)`);
check(minYf > FLOOR - 6 && maxY < FLOOR + 8, `it never sinks into the crater or climbs out of it (y ${minYf.toFixed(1)}..${maxY.toFixed(1)})`);
check(STATS.damageToPlayers > 0, 'its attacks hurt the player');
check((STATS.pids || new Set()).has('vorthanax:sk_fallout'), 'stage III fallout drifts off it');

// ------------------------------------------------------------ 7. the death scene + loot
const xp0 = STATS.xp || 0;
let corpse = false, locked = false; const cc = [];
await tickN(260, () => {
  const c = scar.getEntities({ type: 'vorthanax:skarnox_corpse' })[0];
  if (c) { corpse = true; const v = c.getProperty('vorthanax:charge'); if (v !== undefined && v !== cc.at(-1)) cc.push(v); }
  if (p._perm[2] === false) locked = true;
});
check(corpse, 'the collapse plays on the corpse model');
check(locked, 'death cinematic locks the player');
check(cc.includes(8) && cc.includes(0) && cc.length >= 4 && cc.at(-1) === 0, `its crystals flicker out (${cc.join('')})`);
check(scar.getEntities({ type: 'vorthanax:skarnox_corpse' }).length === 0 && parts().length === 0, 'corpse and hitboxes cleaned up');
check(p._perm[2] === true && p._cam === undefined, 'player released after the death scene');
check(STATS.titles.map(plain).includes('SKARNOX HAS FALLEN'), 'title "SKARNOX HAS FALLEN"');
const loot = STATS.items || [];
const got = (id) => loot.some((i) => i.startsWith(id));
check(got('vorthanax:fission_core x1'), 'Fission Core dropped');
check(loot.some((i) => /vorthanax:tyrant_scale x(\d+)/.test(i) && +i.split(' x')[1] >= 8 && +i.split(' x')[1] <= 14), 'Tyrant Scales dropped (8-14)');
check(loot.some((i) => /vorthanax:(tyrant_cleaver|fission_blaster|meltdown_maul)/.test(i)), 'a tyrant weapon dropped');
check(['minecraft:netherite_ingot', 'minecraft:diamond', 'minecraft:emerald', 'minecraft:echo_shard', 'minecraft:totem_of_undying'].every(got),
  'netherite, diamonds, emeralds, echo shards and a totem dropped');
check((STATS.xp || 0) - xp0 >= 115000, `120,000 XP sprayed out in legal orb sizes (+${(STATS.xp || 0) - xp0})`);
check(slainCount('skarnox') === 1, 'the wastes remember it fell (slain count 1)');

// ------------------------------------------------------------ 8. one boss at a time (unless Kaiju Rivalry is on)
const ti = scar.spawnEntity('vorthanax:titan', { x: EM.x + 30, y: FLOOR, z: EM.z });
await tickN(460);   // its own entrance cinematic plays first
p.teleport({ x: SPOT.x, y: SPOT.y, z: SPOT.z }, { dimension: scar });
p._slots.Mainhand = new ItemStack('vorthanax:tyrant_lure', 1);
await tickN(45);
use(p);
await tickN(3);
check(!sk() && /titan fights nearby/.test(lastMsg(p)) && p._slots.Mainhand?.amount === 1, `the lure refuses while another titan fights nearby ("${plain(lastMsg(p)).slice(0, 60)}")`);
ti.remove();
for (const e of scar.getEntities({ type: 'vorthanax:titan_part' })) e.remove();
await tickN(400);

// ------------------------------------------------------------ 9. spawn-egg Skarnox + rejoin restore
const egg = scar.spawnEntity('vorthanax:skarnox', { x: EM.x + 6, y: FLOOR, z: EM.z + 6 });
await tickN(420);
check(egg.isValid && egg.getProperty('vorthanax:phase') >= 1 && egg._invuln === false, 'a spawn-egg Skarnox rises and starts its fight');
check(egg.getDynamicProperty('vtx:home') !== undefined, 'it remembers its home spot');
p.inputPermissions.setPermissionCategory(2, false); p.inputPermissions.setPermissionCategory(1, false);
world.afterEvents.playerSpawn.fire({ player: p, initialSpawn: true });
await tickN(30);
check(p._perm[2] === true && p._perm[1] === true, 'a player who left mid-cinematic gets control back on rejoin');
egg.remove();

report();
