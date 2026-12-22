import { Dimension, Entity, EntityDamageCause, Player, system, Vector3 } from '@minecraft/server';
import { data } from './data';
import { CITY_DIM } from './dims';
import { markAlert, setVelocity, webbedLevel } from './powers';
import { actionbar, clamp, effect, healthOf, line, particle, rand, safe, sound, V, valid } from './util';

/**
 * Henchmen: one entity (spidey:thug) with 7 looks and 4 difficulty tiers. The same crew can be a pushover
 * one night and dangerous the next: higher tiers have more health, hit harder, move faster and unlock
 * extra moves. Every special attack is telegraphed (a flash over their head and your spider-sense), so
 * it can be dodged with a double-tap of sneak.
 */
export const HENCH = [
  { name: 'Street Crew Bruiser', short: 'Street Crew' },
  { name: 'Volt Gang Enforcer', short: 'Volt Gang' },
  { name: 'Jack Crew Gunner', short: 'Jack Crew' },
  { name: 'Redline Riot Guard', short: 'Redline' },
  { name: 'Redline Rifleman', short: 'Redline' },
  { name: 'Chrono Raider', short: 'Chrono Raiders' },
  { name: 'Chrono Brute', short: 'Chrono Raiders' },
];
export const TIERS = [
  { name: 'Rookie', col: '§7' },
  { name: 'Veteran', col: '§a' },
  { name: 'Elite', col: '§6' },
  { name: 'Enhanced', col: '§d' },
];
// keep in step with TIER_DMG in tools/build_packs.py
const TIER_DMG = [1.0, 1.35, 1.75, 2.3];

const V_STREET = 0, V_VOLT = 1, V_JACK = 2, V_RIOT = 3, V_RIFLE = 4, V_RAIDER = 5, V_BRUTE = 6;
const A_AIM = 3, A_STUN = 4, A_SMASH = 5, A_GUARD = 6, A_SLASH = 9, A_LUNGE = 11, A_THROW = 13;

export const POOL_STREET = [V_STREET, V_STREET, V_VOLT, V_VOLT, V_JACK, V_RIOT, V_RIFLE];
export const POOL_CITY = [V_RAIDER, V_RAIDER, V_BRUTE, V_STREET, V_VOLT, V_RIFLE];

interface Brain {
  next: Record<string, number>;
  animUntil: number;
  blocks: number;
  blockAt: number;
  guardDownUntil: number;
  rewound: boolean;
  hist: Vector3[];
  far: number;
}
const brains = new Map<string, Brain>();

function brain(e: Entity): Brain {
  let b = brains.get(e.id);
  if (!b) {
    const t = system.currentTick;
    b = {
      next: { special: t + 60 + rand(0, 60), blink: t + 80 + rand(0, 60), pulse: t + 160, bash: t + 40, laser: t + 120 },
      animUntil: 0, blocks: 0, blockAt: 0, guardDownUntil: 0, rewound: false, hist: [], far: 0,
    };
    brains.set(e.id, b);
  }
  return b;
}

export function henchDebug(e: Entity): string {
  return `loaded=${safe(() => e.dimension.isChunkLoaded(e.location))} tier=${tierOf(e)} v=${variantOf(e)} pending=${pending.has(e.id)} tags=${safe(() => e.getTags().join(','))} ` +
    `at=${Math.round(e.location.x)},${Math.round(e.location.y)},${Math.round(e.location.z)} hp=${healthOf(e)?.currentValue}`;
}

export function forgetHench(id: string) {
  brains.delete(id);
  pending.delete(id);
}

export function variantOf(e: Entity): number {
  return (safe(() => e.getProperty('spidey:variant')) as number | undefined) ?? 0;
}

export function tierOf(e: Entity): number {
  return (safe(() => e.getProperty('spidey:tier')) as number | undefined) ?? 0;
}

export function henchLabel(v: number, t: number): string {
  const tier = TIERS[clamp(t, 1, 4) - 1];
  return `${tier.col}${tier.name} §f${HENCH[clamp(v, 0, 6)].name}`;
}

/** A tier for a henchman near a player of this hero level (bonus pushes it up). */
export function rollTier(level: number, bonus = 0): number {
  const table = level < 4 ? [70, 30, 0, 0] : level < 9 ? [35, 45, 20, 0] : level < 16 ? [15, 40, 35, 10] : [5, 30, 45, 20];
  let r = Math.random() * 100;
  let t = 1;
  for (let i = 0; i < 4; i++) {
    if (r < table[i]) {
      t = i + 1;
      break;
    }
    r -= table[i];
  }
  return clamp(t + bonus, 1, 4);
}

function nearestPlayer(e: Entity, r: number): Player | undefined {
  const ps = safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: r,
    excludeGameModes: ['Spectator' as never, 'Creative' as never] }), []) ?? [];
  let best: Player | undefined;
  let bd = 1e9;
  for (const p of ps) {
    const d = V.dist(p.location, e.location);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

export interface HenchOpts {
  variant?: number;
  tier?: number;
  pool?: number[];
  bonus?: number;
  tag?: string;
}

// Setting properties on the tick an entity spawns does not stick (the game initialises it afterwards), so a
// set-up is queued and applied once the entity is live: on its spawn event, or a tick later at the latest.
const pending = new Map<string, HenchOpts>();

/** Give a henchman its look, tier, stats and name. Call it right after spawning one. */
export function setupHench(e: Entity | undefined, o: HenchOpts = {}) {
  if (!valid(e) || tierOf(e) > 0) return;
  if (pending.has(e.id)) {
    // the spawner's choice wins over the default queued by the spawn event
    if (Object.keys(o).length) pending.set(e.id, o);
    return;
  }
  pending.set(e.id, o);
  system.runTimeout(() => applyHench(e), 1);
}

/** The spawn event: apply a queued set-up, or give a henchman nobody set up a random one. */
export function onHenchSpawn(e: Entity) {
  if (!valid(e) || tierOf(e) > 0) return;
  if (!pending.has(e.id)) pending.set(e.id, {});
  applyHench(e);
}

function applyHench(e: Entity) {
  if (!valid(e)) return;
  const o = pending.get(e.id);
  if (!o) return;
  pending.delete(e.id);
  if (tierOf(e) > 0) return;
  // the choice is kept on the entity: far from players the game ignores property changes until the area
  // is active again, so the brain re-applies it from here until it sticks
  let code = safe(() => e.getDynamicProperty('spidey:hench')) as number | undefined;
  if (!code) {
    const city = safe(() => e.dimension.id) === CITY_DIM;
    const pool = o.pool ?? (city ? POOL_CITY : POOL_STREET);
    const v = clamp(o.variant ?? pool[Math.floor(Math.random() * pool.length)], 0, 6);
    const p = nearestPlayer(e, 96);
    const level = p ? data(p).hero.level : 1;
    const t = clamp(o.tier ?? rollTier(level, (o.bonus ?? 0) + (city ? 1 : 0)), 1, 4);
    code = v * 10 + t;
    safe(() => e.setDynamicProperty('spidey:hench', code));
    if (o.tag) safe(() => e.addTag(o.tag as string));
  }
  commitHench(e, code);
}

/** Apply a stored look + tier: properties, the stats event, the name. Repeating it is harmless. */
function commitHench(e: Entity, code: number) {
  const v = clamp(Math.floor(code / 10), 0, 6), t = clamp(code % 10, 1, 4);
  safe(() => e.setProperty('spidey:variant', v));
  safe(() => e.setProperty('spidey:tier', t));
  safe(() => e.triggerEvent(`spidey:setup_${v}_${t}`));
  safe(() => (e.nameTag = henchLabel(v, t)));
  // the new stats group sets the max; top the health up to it once it has applied
  system.runTimeout(() => {
    const hp = valid(e) && tierOf(e) > 0 ? healthOf(e) : undefined;
    if (hp) safe(() => hp.resetToMaxValue());
  }, 2);
}

function setAnim(e: Entity, b: Brain, n: number, ticks: number) {
  safe(() => e.setProperty('spidey:anim', n));
  b.animUntil = system.currentTick + ticks;
}

function hurtPlayer(p: Player, e: Entity, amount: number) {
  safe(() => p.applyDamage(amount, { cause: EntityDamageCause.entityAttack, damagingEntity: e }));
}

function head(e: Entity, up = 2.2): Vector3 {
  return V.add(e.location, { x: 0, y: up, z: 0 });
}

/** The tell before a special move: a flash over their head, and your spider-sense opens a dodge window. */
function telegraph(e: Entity, p: Player, big = false) {
  particle(e.dimension, 'spidey:sense_danger', head(e, big ? 3.0 : 2.4));
  markAlert(p);
  safe(() => p.playSound('spidey.sense', { volume: 0.5, pitch: big ? 0.7 : 1.1 }));
}

function flat(a: Vector3, b: Vector3): Vector3 {
  return V.norm({ x: b.x - a.x, y: 0, z: b.z - a.z });
}

function push(e: Entity, v: Vector3) {
  safe(() => e.clearVelocity());
  safe(() => e.applyImpulse(v));
}

function stunnedHench(e: Entity): boolean {
  const until = safe(() => e.getDynamicProperty('spidey:stun')) as number | undefined;
  return (!!until && until > system.currentTick) || webbedLevel(e) >= 3;
}

// ------------------------------------------------------------------ the brain
export function tickHench(e: Entity) {
  const b = brain(e);
  const now = system.currentTick;
  if (tierOf(e) === 0) {
    const code = safe(() => e.getDynamicProperty('spidey:hench')) as number | undefined;
    if (!code) setupHench(e);
    else if (now % 10 === 0) commitHench(e, code);
    return;
  }
  const v = variantOf(e);
  const t = Math.max(1, tierOf(e));
  if (b.animUntil && now > b.animUntil) {
    b.animUntil = 0;
    safe(() => e.setProperty('spidey:anim', 0));
  }
  if (t === 4 && now % 8 === 0) particle(e.dimension, 'spidey:glow', V.add(e.location, { x: rand(-0.4, 0.4), y: rand(0.4, 2.0), z: rand(-0.4, 0.4) }));
  if ((v === V_RAIDER || v === V_BRUTE) && now % 30 === 0) particle(e.dimension, 'spidey:glitch', head(e, 1.2));
  if (now % 10 === 0) {
    b.hist.push(e.location);
    if (b.hist.length > 6) b.hist.shift();
  }
  const p = nearestPlayer(e, 26);
  // street henchmen nobody is near wander off (a name tag would otherwise keep them forever)
  if (!p) {
    if (now % 100 === 0 && !safe(() => e.hasTag('spidey_crime'), false)) {
      // (story henchmen wait longer: the story brings new ones if you still need them)
      if (!nearestPlayer(e, 72) && ++b.far >= (safe(() => e.hasTag('spidey_story'), false) ? 18 : 6)) safe(() => e.remove());
    }
    return;
  }
  b.far = 0;
  if (stunnedHench(e)) return;
  const dist = V.dist(p.location, e.location);
  const cd = [1.0, 0.85, 0.7, 0.55][t - 1];
  const dmg = TIER_DMG[t - 1];

  // Enhanced henchmen get angry when hurt
  if (t === 4 && now % 40 === 0) {
    const hp = healthOf(e);
    if (hp && hp.currentValue < hp.effectiveMax * 0.5) effect(e, 'speed', 60, 0);
  }

  switch (v) {
    case V_STREET:
      if (t >= 2 && now > b.next.special && dist < 4.5) {
        // haymaker: a big wind-up, then a heavy swing
        b.next.special = now + Math.floor(rand(140, 200) * cd);
        telegraph(e, p);
        setAnim(e, b, A_SLASH, 16);
        system.runTimeout(() => {
          if (!valid(e) || !valid(p) || stunnedHench(e)) return;
          if (V.dist(p.location, e.location) < 3.4) {
            hurtPlayer(p, e, 5 * dmg);
            const d = flat(e.location, p.location);
            setVelocity(p, { x: d.x * 1.4, y: 0.45, z: d.z * 1.4 });
            sound(e.dimension, 'spidey.heavy_impact', p.location, 1, 1.1);
            particle(e.dimension, 'spidey:hit_spark', head(p, 1.2));
          }
        }, 10);
      }
      break;
    case V_VOLT:
      if (t >= 2 && now > b.next.special && dist > 3 && dist < 10) {
        // shock lunge: sparks, then a dash with the baton out
        b.next.special = now + Math.floor(rand(160, 220) * cd);
        telegraph(e, p);
        for (let i = 0; i < 4; i++) system.runTimeout(() => valid(e) && particle(e.dimension, 'spidey:rift_spark', head(e, 1.3)), i * 2);
        system.runTimeout(() => {
          if (!valid(e) || !valid(p) || stunnedHench(e)) return;
          setAnim(e, b, A_LUNGE, 12);
          const d = flat(e.location, p.location);
          push(e, { x: d.x * 1.6, y: 0.25, z: d.z * 1.6 });
          sound(e.dimension, 'spidey.zap', e.location, 1, 1.3);
          let landed = false;
          for (let k = 1; k <= 8; k++) {
            system.runTimeout(() => {
              if (landed || !valid(e) || !valid(p)) return;
              particle(e.dimension, 'spidey:rift_spark', head(e, 1.1));
              if (V.dist(p.location, e.location) < 1.9) {
                landed = true;
                hurtPlayer(p, e, 4 * dmg);
                effect(p, 'slowness', 60, 1);
                particle(e.dimension, 'spidey:rift_spark', head(p, 1.2));
              }
            }, k);
          }
        }, 9);
      }
      break;
    case V_JACK:
      if (dist < 22) setAnim(e, b, A_AIM, 12);
      if (dist < 3.2 && now > b.next.bash) {
        // too close for the launcher: a shove with the tube
        b.next.bash = now + 60;
        setAnim(e, b, A_THROW, 10);
        system.runTimeout(() => {
          if (!valid(e) || !valid(p) || V.dist(p.location, e.location) > 3.4) return;
          hurtPlayer(p, e, 3 * dmg);
          const d = flat(e.location, p.location);
          setVelocity(p, { x: d.x * 1.6, y: 0.35, z: d.z * 1.6 });
        }, 5);
      }
      break;
    case V_RIOT:
      if (dist < 2.8 && now > b.next.bash && now > b.guardDownUntil) {
        // shield bash
        b.next.bash = now + Math.floor(100 * cd);
        setAnim(e, b, A_GUARD, 10);
        system.runTimeout(() => {
          if (!valid(e) || !valid(p) || V.dist(p.location, e.location) > 3.2) return;
          hurtPlayer(p, e, 2.5 * dmg);
          const d = flat(e.location, p.location);
          setVelocity(p, { x: d.x * 1.9, y: 0.3, z: d.z * 1.9 });
          sound(e.dimension, 'spidey.heavy_impact', e.location, 0.8, 1.4);
        }, 4);
      } else if (t >= 3 && now > b.next.special && dist > 5 && dist < 12) {
        // shield charge
        b.next.special = now + Math.floor(rand(180, 240) * cd);
        telegraph(e, p);
        system.runTimeout(() => {
          if (!valid(e) || !valid(p)) return;
          const d = flat(e.location, p.location);
          setAnim(e, b, A_GUARD, 14);
          for (let k = 0; k < 6; k++) system.runTimeout(() => valid(e) && push(e, { x: d.x * 0.7, y: 0, z: d.z * 0.7 }), k * 2);
          system.runTimeout(() => {
            if (valid(e) && valid(p) && V.dist(p.location, e.location) < 2.4) {
              hurtPlayer(p, e, 4 * dmg);
              setVelocity(p, { x: d.x * 2.2, y: 0.4, z: d.z * 2.2 });
            }
          }, 12);
        }, 8);
      }
      break;
    case V_RIFLE:
      if (dist < 18) setAnim(e, b, A_AIM, 12);
      if (t >= 3 && now > b.next.laser && dist < 18) {
        // a laser sight settles on you, then a long burst
        b.next.laser = now + Math.floor(rand(200, 260) * cd);
        telegraph(e, p);
        for (let k = 0; k < 6; k++) {
          system.runTimeout(() => {
            if (valid(e) && valid(p)) line(e.dimension, 'spidey:sense_mark', head(e, 1.5), head(p, 1.1), 1.2, 20);
          }, k * 3);
        }
        for (let i = 0; i < 6; i++) system.runTimeout(() => valid(e) && valid(p) && fireBullet(e, p), 20 + i * 3);
      }
      break;
    case V_RAIDER:
      raider(e, b, p, dist, t, cd, dmg);
      break;
    case V_BRUTE:
      brute(e, b, p, dist, t, cd, dmg);
      break;
  }
}

function fireBullet(e: Entity, target: Entity) {
  fireAmmo(e, target, 'spidey:hench_bullet', 3);
}

// How far off a shot can go, by tier: rookies spray, enhanced crooks rarely miss.
const SPREAD = [7, 4.5, 3, 1.8];

/**
 * Fires a bullet or rocket from a henchman's gun at a target's chest, leading a moving target a little
 * and aiming rockets higher to make up for their drop.
 */
function fireAmmo(e: Entity, target: Entity, type: 'spidey:hench_bullet' | 'spidey:rocket', spread: number) {
  const rocket = type === 'spidey:rocket';
  const speed = rocket ? 1.05 : 2.6;
  const from = head(e, rocket ? 1.75 : 1.45);
  const chest = V.add(target.location, { x: 0, y: 1.1, z: 0 });
  const ticks = Math.min(V.dist(from, chest) / speed, 30);
  const v = safe(() => target.getVelocity()) ?? { x: 0, y: 0, z: 0 };
  // lead a running target a little (capped, so a knockback doesn't throw the aim off)
  const lead = V.clampLen({ x: v.x * ticks * 0.5, y: 0, z: v.z * ticks * 0.5 }, 1.5);
  if (rocket) lead.y = 0.006 * ticks * ticks;
  const aim = V.norm(V.sub(V.add(chest, lead), from));
  // hold fire while a crewmate is in the way
  const inWay = safe(() => e.dimension.getEntitiesFromRay(from, aim, { maxDistance: V.dist(from, chest), type: 'spidey:thug' }), []) ?? [];
  if (inWay.some((h) => h.entity.id !== e.id)) return;
  const shot = safe(() => e.dimension.spawnEntity(type, V.add(from, V.mul(aim, 0.9))));
  if (!shot) return;
  safe(() => shot.addTag('spidey_aimed'));
  const proj = safe(() => shot.getComponent('minecraft:projectile'));
  if (proj) {
    proj.owner = e;
    safe(() => proj.shoot(V.mul(aim, speed), { uncertainty: spread }));
  }
  if (rocket) {
    rockets.set(shot, system.currentTick);
    sound(e.dimension, 'spidey.whoosh', from, 1.2, 0.6);
  }
  particle(e.dimension, 'spidey:muzzle', V.add(from, V.mul(aim, 0.7)));
  if (!rocket) sound(e.dimension, 'spidey.gunshot', from, 1.2, rand(1.0, 1.3));
}

function raider(e: Entity, b: Brain, p: Player, dist: number, t: number, cd: number, dmg: number) {
  const now = system.currentTick;
  const hp = healthOf(e);
  // rewind: once, when badly hurt, they jump back a few seconds in time and heal
  if (t >= 3 && !b.rewound && hp && hp.currentValue > 0 && hp.currentValue < hp.effectiveMax * 0.35 && b.hist.length) {
    b.rewound = true;
    const back = b.hist[0];
    line(e.dimension, 'spidey:glitch', e.location, back, 0.6, 30);
    sound(e.dimension, 'spidey.rift', e.location, 0.8, 1.6);
    safe(() => e.teleport(back));
    safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + hp.effectiveMax * 0.35)));
    particle(e.dimension, 'spidey:portal_swirl', head(e, 1.0));
    actionbar(p, '§bThe Chrono Raider rewinds time!');
    return;
  }
  if (now > b.next.blink && dist > 3 && dist < 14) {
    // blink behind you, then a cutlass slash
    b.next.blink = now + Math.floor(rand(150, 210) * cd);
    telegraph(e, p);
    system.runTimeout(() => {
      if (!valid(e) || !valid(p) || stunnedHench(e)) return;
      const yaw = (safe(() => p.getRotation().y, 0) ?? 0) * Math.PI / 180;
      const behind = { x: p.location.x + Math.sin(yaw) * 1.8, y: p.location.y, z: p.location.z - Math.cos(yaw) * 1.8 };
      particle(e.dimension, 'spidey:portal_swirl', head(e, 1.0));
      safe(() => e.teleport(behind, { facingLocation: p.location }));
      particle(e.dimension, 'spidey:portal_swirl', head(e, 1.0));
      sound(e.dimension, 'spidey.teleport', behind, 1, 1.4);
      setAnim(e, b, A_SLASH, 10);
      system.runTimeout(() => {
        if (valid(e) && valid(p) && V.dist(p.location, e.location) < 2.8) {
          hurtPlayer(p, e, 4 * dmg);
          particle(e.dimension, 'spidey:katana_slash', head(p, 1.2));
          sound(e.dimension, 'spidey.slash', p.location, 1, 1.2);
        }
      }, 6);
    }, 8);
    return;
  }
  if (t >= 2 && now > b.next.pulse && dist < 5) {
    // time-slow pulse from the clock gauntlet
    b.next.pulse = now + Math.floor(rand(220, 280) * cd);
    telegraph(e, p);
    setAnim(e, b, A_THROW, 12);
    system.runTimeout(() => {
      if (!valid(e)) return;
      sound(e.dimension, 'spidey.surge', e.location, 1, 0.6);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        particle(e.dimension, 'spidey:glitch', V.add(e.location, { x: Math.cos(a) * 3, y: 0.6, z: Math.sin(a) * 3 }));
      }
      for (const q of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 5 }), []) ?? []) {
        effect(q, 'slowness', 70, 2);
        effect(q, 'mining_fatigue', 70, 1);
        actionbar(q, '§bTime slows around you...');
      }
    }, 8);
  }
}

function brute(e: Entity, b: Brain, p: Player, dist: number, t: number, cd: number, dmg: number) {
  const now = system.currentTick;
  if (now > b.next.special && dist < 4.5) {
    // overhead time-hammer smash (lands 12 ticks after the wind-up starts)
    b.next.special = now + Math.floor(rand(130, 180) * cd);
    telegraph(e, p, true);
    setAnim(e, b, A_SMASH, 22);
    system.runTimeout(() => {
      if (!valid(e) || stunnedHench(e)) return;
      const r = 3.5 + t * 0.3;
      sound(e.dimension, 'spidey.heavy_impact', e.location, 1.4, 0.7);
      particle(e.dimension, 'spidey:shockwave', V.add(e.location, { x: 0, y: 0.2, z: 0 }));
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        particle(e.dimension, 'spidey:rift_debris', V.add(e.location, { x: Math.cos(a) * r * 0.8, y: 0.3, z: Math.sin(a) * r * 0.8 }));
      }
      for (const q of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: r }), []) ?? []) {
        hurtPlayer(q, e, 6 * dmg);
        const d = flat(e.location, q.location);
        setVelocity(q, { x: d.x * 1.0, y: 0.75, z: d.z * 1.0 });
        effect(q, 'slowness', 60, 1);
      }
    }, 12);
    return;
  }
  if (t >= 2 && now > b.next.blink && dist > 6 && dist < 16) {
    // a charging rush
    b.next.blink = now + Math.floor(rand(200, 260) * cd);
    telegraph(e, p, true);
    system.runTimeout(() => {
      if (!valid(e) || !valid(p)) return;
      const d = flat(e.location, p.location);
      setAnim(e, b, A_LUNGE, 16);
      sound(e.dimension, 'spidey.roar', e.location, 0.8, 1.3);
      for (let k = 0; k < 8; k++) system.runTimeout(() => valid(e) && push(e, { x: d.x * 0.8, y: 0, z: d.z * 0.8 }), k * 2);
      let landed = false;
      for (let k = 2; k <= 16; k += 2) {
        system.runTimeout(() => {
          if (landed || !valid(e) || !valid(p) || V.dist(p.location, e.location) > 2.2) return;
          landed = true;
          hurtPlayer(p, e, 5 * dmg);
          setVelocity(p, { x: d.x * 2.4, y: 0.55, z: d.z * 2.4 });
        }, k);
      }
    }, 10);
  }
}

// ------------------------------------------------------------------ hits
/** A henchman was hurt. Riot guards block hits to the front of their shield. */
export function onHenchHurt(e: Entity, attacker: Entity | undefined, amount: number) {
  if (variantOf(e) !== V_RIOT || amount <= 0 || !attacker || attacker.typeId !== 'minecraft:player') return;
  const b = brain(e);
  const now = system.currentTick;
  if (now < b.guardDownUntil || stunnedHench(e) || webbedLevel(e) >= 1) return;
  // jump attacks come over the shield; hits from behind or the side get round it
  if (attacker.location.y > e.location.y + 1.0) return;
  const yaw = (safe(() => e.getRotation().y, 0) ?? 0) * Math.PI / 180;
  const facing = { x: -Math.sin(yaw), y: 0, z: Math.cos(yaw) };
  const to = flat(e.location, attacker.location);
  if (V.dot(facing, to) < 0.35) return;
  const hp = healthOf(e);
  if (!hp || hp.currentValue <= 0) return;
  safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount * 0.85)));
  sound(e.dimension, 'spidey.heavy_impact', e.location, 0.7, 1.8);
  particle(e.dimension, 'spidey:hit_spark', V.add(e.location, { x: to.x * 0.7, y: 1.2, z: to.z * 0.7 }));
  b.blocks = now - b.blockAt < 80 ? b.blocks + 1 : 1;
  b.blockAt = now;
  const p = attacker as Player;
  if (b.blocks >= 4) {
    // battered shield: the guard drops for a few seconds
    b.blocks = 0;
    b.guardDownUntil = now + 80;
    setAnim(e, b, A_STUN, 50);
    safe(() => e.setDynamicProperty('spidey:stun', now + 50));
    actionbar(p, '§a§lGUARD BROKEN! §r§7Hit him now.');
    sound(e.dimension, 'spidey.kick_hit', e.location, 1, 0.6);
  } else {
    actionbar(p, '§e§lBLOCKED! §r§7Web him, jump-attack, hit from behind, or keep hitting to break the shield.');
  }
}

/** A henchman hurt a player: Volt Gang batons shock. */
export function onHenchHit(p: Player, e: Entity) {
  const v = variantOf(e);
  if (v === V_VOLT) {
    effect(p, 'slowness', 30, 0);
    particle(p.dimension, 'spidey:rift_spark', V.add(p.location, { x: 0, y: 1.2, z: 0 }));
    safe(() => p.playSound('spidey.zap', { volume: 0.6, pitch: 1.5 }));
  } else if (v === V_BRUTE) {
    effect(p, 'slowness', 30, 1);
  }
}

// ------------------------------------------------------------------ ammo
// rockets in flight and the tick each was fired
const rockets = new Map<Entity, number>();

/**
 * A henchman's gun fired. The game aims its shots at your feet, so they hit the ground in front of
 * you: the shot is swapped for one aimed at the nearest player's chest.
 */
export function onAmmoSpawn(e: Entity) {
  system.run(() => {
    if (!valid(e) || safe(() => e.hasTag('spidey_aimed'))) return;
    const type = e.typeId as 'spidey:hench_bullet' | 'spidey:rocket';
    const owner = safe(() => e.getComponent('minecraft:projectile')?.owner);
    if (!owner || !valid(owner) || owner.typeId !== 'spidey:thug') return;
    const p = nearestPlayer(owner, 48);
    if (!p) return;
    safe(() => e.remove());
    fireAmmo(owner, p, type, SPREAD[Math.max(1, tierOf(owner)) - 1]);
  });
}

/**
 * Smoke trails behind rockets in flight. A rocket that passes within reach of a player goes off
 * (a proximity fuse), and one that flies on for 3 seconds blows up in the air.
 */
export function tickRockets() {
  const now = system.currentTick;
  for (const [r, born] of rockets) {
    if (!valid(r)) {
      rockets.delete(r);
      continue;
    }
    const at = r.location;
    particle(r.dimension, 'spidey:smoke', at);
    particle(r.dimension, 'spidey:ember', at);
    const near = now - born > 3 && (safe(() => r.dimension.getPlayers({ location: at, maxDistance: 1.4 }), []) ?? []).length > 0;
    if (near || now - born > 60) {
      rockets.delete(r);
      const owner = safe(() => r.getComponent('minecraft:projectile')?.owner);
      const dim = r.dimension;
      safe(() => r.remove());
      onHenchAmmo('spidey:rocket', owner, dim, undefined, at);
    }
  }
}

/** Henchmen ammo hit something: bullets hurt by the shooter's tier, rockets explode. */
export function onHenchAmmo(type: string, source: Entity | undefined, dim: Dimension, hit: Entity | undefined, at: Vector3) {
  const t = source && valid(source) ? Math.max(1, tierOf(source)) : 1;
  const dmg = TIER_DMG[t - 1];
  if (type === 'spidey:hench_bullet') {
    if (!hit || !valid(hit) || hit.typeId === 'spidey:thug') return;
    safe(() => hit.applyDamage(3 * dmg, source && valid(source)
      ? { cause: EntityDamageCause.entityAttack, damagingEntity: source }
      : { cause: EntityDamageCause.entityAttack }));
    return;
  }
  if (type === 'spidey:rocket') {
    // the blast's own damage: the game's explosions credited to a henchman don't hurt players, and
    // this way the blast scales with the gunner's tier and spares the rest of the crew
    const r = 2.6 + t * 0.3;
    sound(dim, 'spidey.web_bomb', at, 1.4, 0.6);
    safe(() => dim.playSound('random.explode', at, { volume: 2.5, pitch: rand(0.85, 1.05) }));
    particle(dim, 'minecraft:large_explosion', at);
    particle(dim, 'spidey:shockwave', at);
    particle(dim, 'spidey:smoke', at);
    particle(dim, 'spidey:ember', at);
    const near = safe(() => dim.getEntities({ location: at, maxDistance: r + 1,
      excludeTypes: ['spidey:thug'], excludeFamilies: ['inanimate', 'projectile', 'spidey_fx'] }), []) ?? [];
    for (const q of near) {
      if (!valid(q)) continue;
      const c = V.add(q.location, { x: 0, y: 0.9, z: 0 });
      const f = 1 - clamp(V.dist(at, c) / r, 0, 1);
      if (f <= 0) continue;
      safe(() => q.applyDamage((4 + 3 * t) * (0.35 + 0.65 * f), source && valid(source)
        ? { cause: EntityDamageCause.entityExplosion, damagingEntity: source }
        : { cause: EntityDamageCause.entityExplosion }));
      const out = V.norm({ x: c.x - at.x, y: 0, z: c.z - at.z });
      safe(() => q.applyKnockback({ x: out.x * 1.4 * f, z: out.z * 1.4 * f }, 0.25 + 0.35 * f));
    }
  }
}

