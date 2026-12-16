import {
  Entity, EntityDamageCause, GameMode, InputButton, ButtonState, ItemStack, Player, system, Vector3,
} from '@minecraft/server';
import { progress } from './bus';
import { data, PData, save, wdata, wsave } from './data';
import { SUIT_BY_ID, worn } from './suits';
import {
  actionbar, clamp, effect, isSolid, line, particle, psound, rand, safe, sound, V, valid, yawDir,
} from './util';

export const WEB_TOOLS = ['spidey:web_shooter', 'spidey:organic_webs'];

interface Swing {
  lastCmd?: Vector3;
  prevMeasured: Vector3;
  calib: { set: number; add: number; n: number };
  anchor: Vector3;
  len: number;
  vel: Vector3;
  last: Vector3;
  ticks: number;
  sky: boolean;
  organic: boolean;
  traveled: number;
}

interface Zip {
  target: Vector3;
  ticks: number;
  organic: boolean;
}

interface State {
  swing?: Swing;
  zip?: Zip;
  crawl: boolean;
  lastUse: number;
  senseCooldown: number;
  lastAlert: number;
  fallSpeed: number;
  airborne: number;
  lastVel: Vector3;
}

const states = new Map<string, State>();

export function state(p: Player): State {
  let s = states.get(p.id);
  if (!s) {
    s = { crawl: false, lastUse: -10, senseCooldown: 0, lastAlert: -100, fallSpeed: 0, airborne: 0, lastVel: V.zero() };
    states.set(p.id, s);
  }
  return s;
}

export function dropState(id: string) {
  states.delete(id);
}

export function isSwinging(p: Player) {
  return !!state(p).swing;
}

export function markAlert(p: Player) {
  state(p).lastAlert = system.currentTick;
}

// ------------------------------------------------------------------ velocity control
/**
 * Set a player's velocity. Bedrock exposes this through knockback; whether the engine
 * replaces or adds to the current velocity was measured on a dedicated server and is stored
 * in world data (default: replace).
 */
export function setVelocity(p: Player, v: Vector3) {
  try {
    if (wdata().kbMode === 'add') {
      const cur = p.getVelocity();
      p.applyKnockback({ x: v.x - cur.x, z: v.z - cur.z }, v.y - cur.y);
    } else {
      p.applyKnockback({ x: v.x, z: v.z }, v.y);
    }
  } catch {
    /* ignore */
  }
}

function hand(p: Player): Vector3 {
  const yaw = p.getRotation().y;
  const r = yaw * Math.PI / 180;
  const right = { x: -Math.cos(r), y: 0, z: -Math.sin(r) };
  return V.add(V.add(p.location, { x: 0, y: 1.35, z: 0 }), V.mul(right, 0.38));
}

function webParticle(p: Player) {
  const w = worn(p);
  return w.full === 'black' || data(p).bonded ? 'spidey:web_dot_dark' : 'spidey:web_dot';
}

function canUseWebs(p: Player, d: PData): boolean {
  if (d.powers) return true;
  actionbar(p, '§cYour arms can\'t take the strain! §7Get your powers first (Spider-Phone > Sagas).');
  return false;
}

function spendWeb(p: Player, organic: boolean, d: PData) {
  d.stats.webs++;
  progress(p, 'web');
  if (organic) {
    progress(p, 'organic_web');
    d.instability = clamp(d.instability + 0.4, 0, 100);
    return;
  }
  if (safe(() => p.getGameMode()) === GameMode.Creative) return;
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  const slot = p.selectedSlotIndex;
  const it = inv?.getItem(slot);
  if (!inv || it?.typeId !== 'spidey:web_shooter') return;
  const dur = it.getComponent('minecraft:durability');
  if (!dur) return;
  if (dur.damage + 1 >= dur.maxDurability) {
    inv.setItem(slot, undefined);
    psound(p, 'random.break');
    actionbar(p, '§cYour web shooters are out of fluid! §7Craft new ones or repair with Web Fluid.');
    return;
  }
  dur.damage = dur.damage + 1;
  inv.setItem(slot, it);
}

// ------------------------------------------------------------------ web actions
export function useWebTool(p: Player, item: ItemStack) {
  const s = state(p);
  const now = system.currentTick;
  if (now - s.lastUse < 3) return;
  s.lastUse = now;
  const d = data(p);
  if (!canUseWebs(p, d)) return;
  const organic = item.typeId === 'spidey:organic_webs';
  if (s.swing) {
    release(p, true);
    return;
  }
  if (p.isSneaking) {
    zip(p, organic, d);
    return;
  }
  // web-shot whatever enemy we're looking at
  const hits = safe(() => p.getEntitiesFromViewDirection({ maxDistance: 26 }), []) ?? [];
  const target = hits.map((h) => h.entity).find((e) => valid(e) && isShootable(e));
  if (target) {
    webShot(p, target, organic, d);
    return;
  }
  attach(p, organic, d);
}

function isShootable(e: Entity): boolean {
  if (e.typeId === 'minecraft:item' || e.typeId === 'minecraft:xp_orb') return false;
  if (safe(() => e.matches({ families: ['inanimate'] }), false)) return false;
  if (e.typeId === 'minecraft:player') return false;
  return !!safe(() => e.getComponent('minecraft:health'));
}

function webShot(p: Player, target: Entity, organic: boolean, d: PData) {
  const from = hand(p);
  const aim = V.norm(V.sub(V.add(target.location, { x: 0, y: 0.9, z: 0 }), from));
  const ball = safe(() => p.dimension.spawnEntity('spidey:web_ball', V.add(from, V.mul(aim, 0.8))));
  if (!ball) return;
  const proj = safe(() => ball.getComponent('minecraft:projectile'));
  if (proj) {
    proj.owner = p;
    proj.shoot(V.mul(aim, 2.4), { uncertainty: 0 });
  }
  sound(p.dimension, 'spidey.thwip', from, 0.9, rand(1.1, 1.3));
  safe(() => p.playAnimation('animation.spidey.player.thwip', { blendOutTime: 0.15 }));
  spendWeb(p, organic, d);
  save(p);
}

export function onWebBallHit(ball: Entity, hit: Entity | undefined, at: Vector3) {
  const dim = ball.dimension;
  particle(dim, 'spidey:web_splat', at);
  if (!hit || !valid(hit)) return;
  const boss = safe(() => hit.matches({ families: ['spidey_boss'] }), false);
  effect(hit, 'slowness', boss ? 50 : 120, boss ? 1 : 4, true);
  effect(hit, 'weakness', boss ? 40 : 120, 0, false);
  if (!boss && hit.typeId !== 'minecraft:player') {
    const feet = V.floor(hit.location);
    const b = safe(() => dim.getBlock(feet));
    if (b && b.isAir) {
      safe(() => b.setType('minecraft:web'));
      system.runTimeout(() => {
        const bb = safe(() => dim.getBlock(feet));
        if (bb?.typeId === 'minecraft:web') safe(() => bb.setType('minecraft:air'));
      }, 70);
    }
  }
}

function findAnchor(p: Player, d: PData): { pos: Vector3; sky: boolean } | undefined {
  const head = p.getHeadLocation();
  const dir = p.getViewDirection();
  const up = { x: 0, y: 1, z: 0 };
  const tries = [
    dir,
    V.norm(V.add(dir, V.mul(up, 0.45))),
    V.rotY(V.norm(V.add(dir, V.mul(up, 0.55))), 28),
    V.rotY(V.norm(V.add(dir, V.mul(up, 0.55))), -28),
    V.norm(V.add(dir, V.mul(up, 1.1))),
  ];
  for (const t of tries) {
    const hit = safe(() => p.dimension.getBlockFromRay(head, t, {
      maxDistance: 52, includeLiquidBlocks: false, includePassableBlocks: false,
    }));
    if (!hit) continue;
    const pos = V.add(hit.block.location, hit.faceLocation);
    if (pos.y < head.y + 2.5) continue;
    if (V.dist(pos, head) < 5) continue;
    return { pos, sky: false };
  }
  if (!d.settings.skyAnchor) return undefined;
  const f = yawDir(p.getRotation().y);
  return { pos: V.add(head, { x: f.x * 15, y: 21, z: f.z * 15 }), sky: true };
}

function attach(p: Player, organic: boolean, d: PData) {
  const a = findAnchor(p, d);
  if (!a) {
    actionbar(p, '§7Nothing to swing from... look at a building.');
    return;
  }
  const s = state(p);
  const from = V.add(p.location, { x: 0, y: 1, z: 0 });
  const cur = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  const vel = { ...cur };
  if (p.isOnGround) vel.y = Math.max(vel.y, 0.55);
  s.swing = {
    anchor: a.pos, len: Math.max(4, V.dist(from, a.pos) * 0.9), vel, last: from, ticks: 0, sky: a.sky, organic,
    traveled: 0, prevMeasured: V.zero(), calib: { set: 0, add: 0, n: 0 },
  };
  s.zip = undefined;
  s.crawl = false;
  line(p.dimension, webParticle(p), hand(p), a.pos, 0.5, 100);
  if (!a.sky) particle(p.dimension, 'spidey:web_splat', a.pos);
  sound(p.dimension, 'spidey.thwip', p.location, 1, rand(0.9, 1.1));
  sound(p.dimension, 'spidey.swing', p.location, 0.6, rand(0.9, 1.1));
  safe(() => p.playAnimation('animation.spidey.player.swing', {
    blendOutTime: 0.2, stopExpression: 'q.is_on_ground || q.is_in_water',
  }));
  spendWeb(p, organic, d);
  save(p);
}

export function release(p: Player, fling: boolean) {
  const s = state(p);
  const sw = s.swing;
  if (!sw) return;
  s.swing = undefined;
  if (fling && sw.ticks > 4) {
    const v = sw.vel;
    const h = V.norm({ x: v.x, y: 0, z: v.z });
    setVelocity(p, { x: v.x + h.x * 0.25, y: Math.max(v.y, 0) + 0.42, z: v.z + h.z * 0.25 });
    sound(p.dimension, 'spidey.swing', p.location, 0.5, 1.3);
  }
  safe(() => p.playAnimation('animation.spidey.player.dive', {
    blendOutTime: 0.25, stopExpression: 'q.is_on_ground || q.is_in_water',
  }));
  const d = data(p);
  const meters = Math.round(sw.traveled);
  if (meters > 0) {
    d.stats.swing += meters;
    progress(p, 'swing', meters);
    save(p);
  }
}

function zip(p: Player, organic: boolean, d: PData) {
  const head = p.getHeadLocation();
  const hit = safe(() => p.dimension.getBlockFromRay(head, p.getViewDirection(), {
    maxDistance: 44, includeLiquidBlocks: false, includePassableBlocks: false,
  }));
  if (!hit) {
    actionbar(p, '§7Web-zip needs a surface to stick to.');
    return;
  }
  const s = state(p);
  const target = V.add(hit.block.location, hit.faceLocation);
  s.zip = { target, ticks: 0, organic };
  s.swing = undefined;
  line(p.dimension, webParticle(p), hand(p), target, 0.5, 100);
  particle(p.dimension, 'spidey:web_splat', target);
  sound(p.dimension, 'spidey.zip', p.location, 1, rand(0.95, 1.1));
  safe(() => p.playAnimation('animation.spidey.player.zip', { blendOutTime: 0.2, stopExpression: 'q.is_on_ground' }));
  d.stats.zips++;
  progress(p, 'zip');
  spendWeb(p, organic, d);
  save(p);
}

// ------------------------------------------------------------------ per-tick simulation
const GRAVITY = 0.072;
const MAX_SPEED = 1.45;

function tickSwing(p: Player, s: State, d: PData) {
  const sw = s.swing!;
  sw.ticks++;
  const pos = V.add(p.location, { x: 0, y: 1, z: 0 });
  const measured = V.sub(pos, sw.last);
  sw.last = pos;
  if (sw.ticks > 2) {
    // collisions: if the world stopped us, trust where we really are
    const err = V.len(V.sub(measured, sw.vel));
    if (err > 0.35) sw.vel = V.lerp(sw.vel, measured, 0.6);
  }
  sw.traveled += Math.hypot(measured.x, measured.z);
  calibrate(sw, measured);
  const suit = SUIT_BY_ID[worn(p).full ?? ''];
  const boost = (suit?.swing ?? 1) * (d.hormone >= 3 ? 1.05 : 1);

  // gravity + steering from movement input
  let v = { ...sw.vel };
  v.y -= GRAVITY;
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const yaw = p.getRotation().y;
  const f = yawDir(yaw);
  const left = { x: f.z, y: 0, z: -f.x };
  const steer = V.add(V.mul(f, mv.y), V.mul(left, mv.x));
  v = V.add(v, V.mul(steer, 0.03 * boost));
  // reel in while holding jump
  const jump = safe(() => p.inputInfo.getButtonState(InputButton.Jump)) === ButtonState.Pressed;
  if (jump) sw.len = Math.max(3.5, sw.len - 0.28);

  // rope constraint (position based)
  let next = V.add(pos, v);
  const off = V.sub(next, sw.anchor);
  const dist = V.len(off);
  if (dist > sw.len) {
    next = V.add(sw.anchor, V.mul(off, sw.len / dist));
    v = V.sub(next, pos);
    // keep energy: tangential speed bonus at the bottom of the arc
    if (pos.y < sw.anchor.y) v = V.mul(v, 1.0 + 0.012 * boost);
  }
  v = V.clampLen(V.mul(v, 0.995), MAX_SPEED * boost);
  sw.vel = v;
  sw.lastCmd = v;
  setVelocity(p, v);

  // web line
  if (sw.ticks % 2 === 0) line(p.dimension, webParticle(p), hand(p), sw.anchor, 0.55, 80);

  // auto release
  const tooFar = V.dist(pos, sw.anchor) > 64;
  const landed = p.isOnGround && sw.ticks > 6;
  if (tooFar || landed || p.isInWater || sw.ticks > 260 || (sw.ticks > 4 && p.isSneaking)) {
    release(p, !landed && !p.isSneaking);
    return;
  }
  // passing above the anchor flips the rope slack: let go automatically for a clean fling
  if (pos.y > sw.anchor.y - 0.5 && sw.ticks > 10) release(p, true);
}

/**
 * Knockback either replaces or adds to a player's velocity depending on engine version. Watch the
 * first swings: whichever model predicts the measured motion far better wins, and is remembered.
 */
function calibrate(sw: Swing, measured: Vector3) {
  const w = wdata();
  if (w.kbMode || !sw.lastCmd || sw.ticks < 4) {
    sw.prevMeasured = measured;
    return;
  }
  if (V.len(measured) > MAX_SPEED * 1.8) {
    // runaway speed can only mean commands are being added up
    w.kbMode = 'add';
    wsave();
    console.warn('[spidey] knockback model calibrated: add (runaway)');
    return;
  }
  sw.calib.set += V.len(V.sub(measured, sw.lastCmd));
  sw.calib.add += V.len(V.sub(measured, V.add(sw.prevMeasured, sw.lastCmd)));
  sw.calib.n++;
  sw.prevMeasured = measured;
  if (sw.calib.n < 8) return;
  const { set, add } = sw.calib;
  if (add < set * 0.4) w.kbMode = 'add';
  else if (set < add * 0.6) w.kbMode = 'set';
  else {
    sw.calib = { set: 0, add: 0, n: 0 };
    return;
  }
  wsave();
  console.warn(`[spidey] knockback model calibrated: ${w.kbMode} (set err ${set.toFixed(2)}, add err ${add.toFixed(2)})`);
}

function tickZip(p: Player, s: State) {
  const z = s.zip!;
  z.ticks++;
  const pos = V.add(p.location, { x: 0, y: 0.9, z: 0 });
  const to = V.sub(z.target, pos);
  const dist = V.len(to);
  if (z.ticks % 2 === 0) line(p.dimension, webParticle(p), hand(p), z.target, 0.55, 80);
  if (dist < 1.8 || z.ticks > 40 || p.isInWater) {
    s.zip = undefined;
    setVelocity(p, { x: 0, y: 0.5, z: 0 });
    effect(p, 'slow_falling', 30, 0);
    return;
  }
  const v = V.mul(V.norm(to), Math.min(1.5, 0.6 + z.ticks * 0.12));
  setVelocity(p, v);
}

const DIRS: Vector3[] = [{ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }];

function wallDir(p: Player, prefer: Vector3): Vector3 | undefined {
  const loc = p.location;
  let best: Vector3 | undefined;
  let bestDot = -2;
  for (const d of DIRS) {
    let touch = false;
    for (const h of [0.4, 1.4]) {
      if (isSolid(p.dimension, V.floor({ x: loc.x + d.x * 0.56, y: loc.y + h, z: loc.z + d.z * 0.56 }))) {
        touch = true;
        break;
      }
    }
    if (!touch) continue;
    const dot = V.dot(d, prefer);
    if (dot > bestDot) {
      bestDot = dot;
      best = d;
    }
  }
  return best;
}

function tickCrawl(p: Player, s: State, d: PData) {
  if (p.isSneaking || p.isFlying || p.isSwimming || p.isGliding || p.isInWater || safe(() => p.isClimbing)) {
    if (s.crawl) stopCrawl(p, s);
    return;
  }
  const yaw = p.getRotation().y;
  const f = yawDir(yaw);
  const wall = wallDir(p, f);
  if (!wall) {
    if (s.crawl) {
      // reached the top of the wall: mantle over the edge
      stopCrawl(p, s);
      setVelocity(p, { x: f.x * 0.3, y: 0.42, z: f.z * 0.3 });
    }
    return;
  }
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const facing = V.dot(f, wall) > 0.45;
  if (!s.crawl) {
    const start = (facing && mv.y > 0.5) || (!p.isOnGround && d.settings.cling && s.airborne > 3);
    if (!start) return;
    s.crawl = true;
    safe(() => p.playAnimation('animation.spidey.player.crawl', { blendOutTime: 0.2, stopExpression: 'q.is_on_ground' }));
  }
  const climb = 0.24 + (d.hormone >= 3 ? 0.08 : 0);
  const jump = safe(() => p.inputInfo.getButtonState(InputButton.Jump)) === ButtonState.Pressed;
  let vy = 0.0;
  if (facing && mv.y > 0.3) vy = climb;
  else if (!facing && mv.y > 0.3) vy = climb * 0.8;
  else if (mv.y < -0.3) vy = -0.22;
  if (jump && facing) {
    // wall jump: kick off the wall backwards and up
    stopCrawl(p, s);
    setVelocity(p, { x: -wall.x * 0.6, y: 0.6, z: -wall.z * 0.6 });
    return;
  }
  const left = { x: f.z, y: 0, z: -f.x };
  const lat = V.mul(left, mv.x * 0.16);
  setVelocity(p, { x: wall.x * 0.05 + lat.x, y: vy, z: wall.z * 0.05 + lat.z });
  if (vy <= 0) effect(p, 'slow_falling', 4, 0);
}

function stopCrawl(p: Player, s: State) {
  s.crawl = false;
  safe(() => p.playAnimation('animation.spidey.player.reset', { blendOutTime: 0.2 }));
}

const THREAT_PROJECTILES = new Set([
  'minecraft:arrow', 'minecraft:small_fireball', 'minecraft:fireball', 'minecraft:thrown_trident',
  'minecraft:wither_skull', 'minecraft:wither_skull_dangerous', 'minecraft:shulker_bullet', 'minecraft:llama_spit',
  'minecraft:breeze_wind_charge_projectile', 'spidey:bullet', 'minecraft:splash_potion',
]);

function tickSense(p: Player, s: State, d: PData) {
  if (!d.settings.sense || s.senseCooldown > system.currentTick) return;
  const radius = d.hormone >= 2 ? 14 : 10;
  const near = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: radius }), []) ?? [];
  let threat: Entity | undefined;
  for (const e of near) {
    if (e.id === p.id) continue;
    if (THREAT_PROJECTILES.has(e.typeId)) {
      const v = safe(() => e.getVelocity(), V.zero()) ?? V.zero();
      const to = V.norm(V.sub(p.location, e.location));
      if (V.len(v) > 0.2 && V.dot(V.norm(v), to) > 0.7) {
        threat = e;
        break;
      }
      continue;
    }
    if (safe(() => e.matches({ families: ['monster'] }), false) && V.dist(e.location, p.location) < radius * 0.6) {
      threat = threat ?? e;
    }
  }
  if (!threat) return;
  s.senseCooldown = system.currentTick + (THREAT_PROJECTILES.has(threat.typeId) ? 40 : 100);
  const head = p.getHeadLocation();
  particle(p.dimension, 'spidey:sense', V.add(head, { x: 0, y: 0.25, z: 0 }));
  psound(p, 'spidey.sense', 0.7, rand(0.95, 1.1));
  // direction arrow relative to view
  const to = V.sub(threat.location, p.location);
  const ang = (Math.atan2(-to.x, to.z) * 180 / Math.PI - p.getRotation().y + 540) % 360 - 180;
  const arrow = Math.abs(ang) < 35 ? '▲ ahead' : Math.abs(ang) > 145 ? '▼ behind' : ang > 0 ? '▶ right' : '◀ left';
  actionbar(p, `§e§l⚠ SPIDER-SENSE §r§6${arrow}`);
  s.lastAlert = system.currentTick;
}

/** Called when a powered player is hurt; may cancel the damage (spider-sense dodge, no fall damage). */
export function onPlayerHurt(p: Player, cause: string, amount: number, attacker?: Entity) {
  const d = data(p);
  if (!d.powers) return;
  const hp = safe(() => p.getComponent('minecraft:health'));
  if (!hp || hp.currentValue <= 0) return;
  if (cause === 'fall') {
    safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount)));
    return;
  }
  if (cause === 'projectile') {
    const suit = SUIT_BY_ID[worn(p).full ?? ''];
    const chance = (suit?.dodge ?? 0.3) + (d.hormone >= 3 ? 0.1 : 0);
    if (Math.random() < chance) {
      safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount)));
      const side = V.rotY(yawDir(p.getRotation().y), Math.random() < 0.5 ? 90 : -90);
      setVelocity(p, { x: side.x * 0.7, y: 0.25, z: side.z * 0.7 });
      actionbar(p, '§b§lDODGED! §r§7Spider-sense saved you.');
      s_alert(p);
      d.stats.dodges++;
      save(p);
    }
  }
  void attacker;
}

function s_alert(p: Player) {
  state(p).lastAlert = system.currentTick;
}

function tickLanding(p: Player, s: State) {
  const v = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  if (!p.isOnGround) {
    s.airborne++;
    s.fallSpeed = Math.min(s.fallSpeed, v.y);
    if (v.y < -0.75 && !s.swing && !s.zip) {
      // soften the landing when the ground is close
      const below = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
        maxDistance: 4, includePassableBlocks: false,
      }));
      if (below) effect(p, 'slow_falling', 6, 0);
    }
  } else {
    if (s.airborne > 12 && s.fallSpeed < -0.9) {
      // superhero landing
      particle(p.dimension, 'spidey:shockwave', p.location);
      sound(p.dimension, 'spidey.rumble', p.location, 0.35, 1.6);
      for (const e of safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 3.5, families: ['monster'] }), []) ?? []) {
        safe(() => e.applyDamage(4, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
      }
    }
    s.airborne = 0;
    s.fallSpeed = 0;
  }
  s.lastVel = v;
}

export function tickPowers(p: Player) {
  const d = data(p);
  const s = state(p);
  if (s.swing) tickSwing(p, s, d);
  else if (s.zip) tickZip(p, s);
  if (!d.powers) return;
  if (!s.swing && !s.zip) tickCrawl(p, s, d);
  tickLanding(p, s);
  if (system.currentTick % 4 === 0) tickSense(p, s, d);
}
