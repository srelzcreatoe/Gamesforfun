// Field actions: fishing with the Lure Rod, and riding control (land jump, flying, swimming mounts).
import { Player, EntityRidingComponent, world, Vector3 } from '@minecraft/server';
import { SPECIES_BY_KEY } from '../core/data';
import { makeMon } from '../core/mon';
import { getData, badgeCount } from './store';
import { candidates, habitatOf, wildLevel } from './spawn';
import { spawnWild, monOf, isDbMon, ownerIdOf } from './mons';
import { startBattle, inBattle } from './battle';
import { actionbar, particle, sound, sleep, dist, errorLog, add } from './util';
import { floatText } from './fx';

const fishing = new Set<string>();
const isNight = () => { const t = world.getTimeOfDay(); return t >= 13000 && t < 23000; };

export async function castLure(p: Player) {
  if (fishing.has(p.id) || inBattle(p)) return;
  const d = getData(p);
  if (!d.party.some((m) => m.hp > 0)) { actionbar(p, '§cYour DB Mons need healing before you can fish.'); return; }
  let hit;
  try { hit = p.getBlockFromViewDirection({ includeLiquidBlocks: true, includePassableBlocks: false, maxDistance: 16 }); } catch { hit = undefined; }
  if (!hit || !hit.block.typeId.includes('water')) { actionbar(p, '§7Aim the Lure Rod at water to fish.'); return; }
  fishing.add(p.id);
  const dim = p.dimension;
  const b = hit.block.location;
  const at: Vector3 = { x: b.x + 0.5, y: b.y + 0.9, z: b.z + 0.5 };
  const start = { ...p.location };
  try {
    sound(dim, 'random.splash', at, 0.6);
    particle(dim, 'dbmon:rise_aqua', at);
    actionbar(p, '§bYou cast your line...');
    const wait = 50 + Math.floor(Math.random() * 110);
    for (let t = 0; t < wait; t += 10) {
      await sleep(10);
      if (dist(p.location, start) > 3 || inBattle(p)) { actionbar(p, '§7The line went slack.'); return; }
      if (Math.random() < 0.3) particle(dim, 'dbmon:rise_aqua', at);
    }
    floatText(dim, add(at, { x: 0, y: 0.6, z: 0 }), '§e§l!', 16);
    sound(dim, 'dbmon.sfx.exclaim', at);
    actionbar(p, '§e§lSomething is biting!');
    await sleep(8);
    let biome = 'minecraft:river';
    try { biome = dim.getBiome(at).id; } catch { /* */ }
    let hab = habitatOf(biome, at.y, false);
    if (!['ocean', 'river', 'swamp', 'beach'].includes(hab)) hab = 'river';
    const cands = candidates(hab, isNight(), badgeCount(d), d.champion > 0, true)
      .map((c) => ({ s: c.s, w: c.w * (c.s.types.includes('aqua') ? 3 : 1) * (c.s.rarity === 'rare' ? 1.6 : 1) }));
    const tot = cands.reduce((s, c) => s + c.w, 0);
    let r = Math.random() * tot;
    const c = cands.find((x) => (r -= x.w) <= 0) ?? cands[0];
    if (!c) { actionbar(p, '§7Nothing is biting here...'); return; }
    const lv = wildLevel(c.s, at, badgeCount(d)) + 2;
    const mon = makeMon(c.s.key, Math.min(100, lv), { shiny: Math.random() < 1 / 700, ot: '' });
    const e = spawnWild(dim, { x: at.x, y: b.y + 0.1, z: at.z }, mon);
    if (!e) return;
    particle(dim, 'dbmon:burst_aqua', at);
    sound(dim, 'random.splash', at, 1);
    actionbar(p, `§bYou hooked a wild ${SPECIES_BY_KEY[mon.sp].name}!`);
    await sleep(6);
    await startBattle(p, { wild: e });
  } catch (err) { errorLog('fishing', err); }
  finally { fishing.delete(p.id); }
}

// ---------------------------------------------------------------------------------------------- riding
/** Called every 2 ticks: gives flying mounts lift, swimming mounts thrust and land mounts a jump. */
export function rideTick() {
  for (const p of world.getAllPlayers()) {
    try {
      const rc = p.getComponent('minecraft:riding') as EntityRidingComponent | undefined;
      const mount = rc?.entityRidingOn;
      if (!mount || !isDbMon(mount) || ownerIdOf(mount) !== p.id) continue;
      const m = monOf(mount);
      const s = m && SPECIES_BY_KEY[m.sp];
      if (!s) continue;
      const mv = p.inputInfo.getMovementVector();
      const vd = p.getViewDirection();
      const vel = mount.getVelocity();
      const fwd = mv.y > 0.2;
      try { mount.setRotation({ x: 0, y: p.getRotation().y }); } catch { /* */ }
      if (s.ride === 'fly') {
        // jump = climb, look up/down while moving forward to steer, otherwise glide gently
        let up = vel.y < 0 ? Math.min(0.09, -vel.y * 0.7) : 0;
        if (p.isJumping) up += 0.1;
        const k = fwd ? 0.09 : 0;
        mount.applyImpulse({ x: vd.x * k, y: up + (fwd ? vd.y * 0.05 : 0), z: vd.z * k });
        if (!mount.isOnGround && Math.random() < 0.2) particle(mount.dimension, `dbmon:trail_${s.types[0]}`, mount.location);
        try { mount.addEffect('slow_falling', 30, { showParticles: false }); p.addEffect('slow_falling', 30, { showParticles: false }); } catch { /* */ }
      } else if (s.ride === 'swim') {
        if (mount.isInWater) {
          const k = fwd ? 0.07 : 0;
          mount.applyImpulse({ x: vd.x * k, y: (p.isJumping ? 0.06 : 0) + (fwd ? vd.y * 0.04 : 0.012), z: vd.z * k });
          try { p.addEffect('water_breathing', 40, { showParticles: false }); } catch { /* */ }
        }
      } else if (p.isJumping && mount.isOnGround) {
        mount.applyImpulse({ x: vd.x * 0.2, y: 0.55, z: vd.z * 0.2 });
      }
    } catch { /* rider left mid-tick */ }
  }
}
