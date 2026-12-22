import {
  ButtonState, Dimension, Direction, Entity, EntityDamageCause, GameMode, InputButton, ItemStack, Player, system, Vector3,
} from '@minecraft/server';
import { progress } from './bus';
import { hasMod, hasSkill } from './perks';
import { aimLine, flashPlayerLine, FROM_LHAND_UP, FROM_RHAND, FROM_RHAND_UP, killLine, LINE_DARK, LINE_WEB, playerLine } from './lines';
import { data, PData, save, wdata, wsave } from './data';
import { act, clearPose, isMove, landed, pose, poseAge, poseName, repose } from './pose';
import {
  addXp, autoDodge, damageReduction, knockScale, meleeBonus, rank, senseRange, swingBoost, webDamage, webRange,
} from './stats';
import { SUIT_BY_ID, symActive, worn } from './suits';
import {
  actionbar, clamp, cmd, effect, isSolid, line, particle, particleVars, pick, psound, rand, safe, sound, V, valid, yawDir,
} from './util';


type Hand = 'r' | 'l';

interface Swing {
  lastCmd?: Vector3;
  before?: Vector3; // the speed asked for one tick earlier
  prevMeasured: Vector3;
  calib: { set: number; add: number; half: number; n: number };
  anchor: Vector3; // the physics pivot
  hit: Vector3;    // where the web visibly sticks
  len: number;
  vel: Vector3;
  last: Vector3;
  ticks: number;
  hand: Hand;
  sky: boolean;
  organic: boolean;
  traveled: number;
  held: boolean;
  engaged: boolean; // false while still leaping up into the swing
  maxLen: number;   // rope never longer than this: the swing clears the ground
  stuck: number;    // ticks spent pinned against a wall
  dropped: boolean; // has swung down into the arc
  rising: boolean;  // past the bottom, climbing the far side
  swooped: boolean; // the whoosh at the bottom of the arc has played
  slung: boolean;   // the slingshot boost at the bottom of the arc has been given
  glance: number;   // last tick the swing slid along a wall
  turn: number;     // steering, eased so a flick of the camera becomes a smooth curve
  taut: boolean;    // the web has gone tight
  pay: number;      // blocks a tick the web still gives (or, below 0, takes in): the catch is eased, never a jolt
}

/** Test switch: logs every tick of a swing. */
export const swingLog = { on: false };

/** Swinging or flying straight into a wall: the speed carries you up it and over the top. */
interface Surge {
  dir: Vector3;   // the way you were going
  speed: number;  // how fast (you get it back at the top)
  up: number;     // speed up the wall
  ticks: number;
  blocked: number;
  now: number;     // vertical speed right now: a fast fall turns into the climb over a few ticks
}

/** Between two webs: the momentum of the swing carries you, instead of the air stopping you. */
interface Flight {
  vel: Vector3;
  cmd: Vector3;
  before?: Vector3;
  last: Vector3;
  ticks: number;
  stuck: number;
  turn: number;
  dive: boolean;
  kick?: Vector3;   // what is left of the launch at the release: it builds up over a few ticks
}

interface Zip {
  target: Vector3;
  ticks: number;
  organic: boolean;
  strike?: string; // entity id for a web strike
}

interface State {
  swing?: Swing;
  flight?: Flight;
  zip?: Zip;
  crawl: boolean;
  wallRun: boolean;
  surge?: Surge;
  kicks: number;     // times you kicked off a wall in this chain
  glide: boolean;
  slam: boolean;
  stance: boolean;
  lastUse: number;
  pressTick: number;
  holdMode: boolean;
  nextHand: Hand;
  senseCooldown: number;
  lastAlert: number;
  dodgeUntil: number;
  dodgeFrom?: Vector3;
  invulnUntil: number;
  fallSpeed: number;
  airborne: number;
  lastVel: Vector3;
  focus: number;
  bombReady: number;
  blossomReady: number;
  glideSound: number;
  glideVel: Vector3;
  holding: boolean;  // USE is held down with a web tool
  chainAt: number;   // tick to fire the next web of a held swing chain
  chainOrganic: boolean;
  markTick: number;
  sneakSince: number;
  pulseReady: number;
  lastSneakTap: number;
  dashReady: number;
  counterUntil: number; // a hit before this tick is a counter (after a perfect dodge)
  chain: number;      // webs swung in a row without touching the ground
  windAt: number;     // next tick the wind sound may play
  gait: number;       // > 0 running, < 0 walking: counts ticks, so a one-tick change never flips the animation
  lead: Hand;         // the leg that leads the next jump (they take turns)
  /** Enemies the last spider-sense pulse or alert found: the sidebar lists them for a few seconds. */
  threats: { name: string; dist: number; dir: string }[];
  threatUntil: number;
}

const states = new Map<string, State>();

export function state(p: Player): State {
  let s = states.get(p.id);
  if (!s) {
    s = {
      crawl: false, wallRun: false, kicks: 0, glide: false, slam: false, stance: false, lastUse: -10, pressTick: -10, holdMode: false,
      nextHand: 'r', senseCooldown: 0, lastAlert: -100, dodgeUntil: -1, invulnUntil: -1, fallSpeed: 0, airborne: 0,
      lastVel: V.zero(), focus: 0, bombReady: 0, blossomReady: 0, glideSound: 0, glideVel: V.zero(), holding: false, chainAt: 0, chainOrganic: false, markTick: 0, sneakSince: -1, pulseReady: 0,
      lastSneakTap: -100, dashReady: 0, counterUntil: 0, chain: 0, windAt: 0, gait: -5, lead: 'r', threats: [], threatUntil: 0,
    };
    states.set(p.id, s);
  }
  return s;
}

export function dropState(id: string) {
  states.delete(id);
  clearRope(id);
}

export function isSwinging(p: Player) {
  return !!state(p).swing;
}

export function markAlert(p: Player) {
  state(p).lastAlert = system.currentTick;
}

export function addFocus(p: Player, n: number) {
  const s = state(p);
  if (n > 0 && hasMod(data(p), 'focus')) n *= 1.5;
  const before = s.focus;
  s.focus = clamp(s.focus + n, 0, 100);
  if (before < 100 && s.focus >= 100) {
    psound(p, 'spidey.combo', 0.8, 1.2);
    particle(p.dimension, 'spidey:focus', p.location);
    actionbar(p, '§6§lFOCUS FULL §r§7- sneak + hit a weakened enemy for a Takedown');
    s.lastAlert = system.currentTick;
  }
}

function symbiote(p: Player, d: PData) {
  return symActive(p, d);
}

// ------------------------------------------------------------------ the 3D web rope
// One rope per player (the swing or zip web). It rides on the player and starts in the raised
// hand, so that end never lags; the far end is the web's anchor on the building. Between server
// ticks the player keeps moving while the rope's vector waits for the next update, so the vector
// is aimed half a tick ahead.
const ropes = new Map<string, Entity>();
const LEAD = 0.5;

function ropeKind(p: Player) {
  return symbiote(p, data(p)) ? LINE_DARK : LINE_WEB;
}

function setRope(p: Player, anchor: Vector3, h: Hand = 'r', from?: number) {
  clearRope(p);
  const e = playerLine(p, anchor, ropeKind(p), from ?? (h === 'r' ? FROM_RHAND_UP : FROM_LHAND_UP));
  if (e) ropes.set(p.id, e);
}

function aimRope(p: Player, anchor: Vector3, hand: Vector3, vel: Vector3) {
  const e = ropes.get(p.id);
  if (e) aimLine(e, hand, V.sub(anchor, V.mul(vel, LEAD)));
}

export function clearRope(p: Player | string) {
  const id = typeof p === 'string' ? p : p.id;
  killLine(ropes.get(id));
  ropes.delete(id);
}

/** A short-lived web between the hand and a moving target. */
function webTether(p: Player, target: Entity, ticks: number) {
  flashPlayerLine(p, ticks, ropeKind(p), () => (valid(target) ? V.add(target.location, { x: 0, y: 1, z: 0 }) : undefined),
    3, FROM_RHAND);
}

// ------------------------------------------------------------------ velocity control
/**
 * Set a player's velocity. Bedrock exposes this through knockback, and engines differ in what it
 * does: replace the velocity ("set"), add to it ("add"), or halve the vertical speed and add, capped
 * at the requested lift ("half", the classic mob knockback). The first swings measure which one
 * this world runs on, and it is stored in world data. Every mode is inverted here so callers just
 * ask for the velocity they want.
 */
export function setVelocity(p: Player, v: Vector3) {
  // a dodge, a launch or a hit in mid-air: the flight carries on from the new speed
  const fl = states.get(p.id)?.flight;
  if (fl) fl.vel = { ...v };
  try {
    const mode = wdata().kbMode;
    if (mode === 'add') {
      const cur = p.getVelocity();
      p.applyKnockback({ x: v.x - cur.x, z: v.z - cur.z }, v.y - cur.y);
    } else if (mode === 'half') {
      const cur = p.getVelocity();
      const y = v.y > 0 ? v.y - Math.min(0, cur.y) * 0.5 : v.y - cur.y * 0.5;
      p.applyKnockback({ x: v.x, z: v.z }, y);
    } else {
      p.applyKnockback({ x: v.x, z: v.z }, v.y);
    }
  } catch {
    /* ignore */
  }
}

/**
 * Real movement, the same on every device. Some lose part of a sideways push to friction before it
 * becomes movement, so the first swings measure how much arrives and the push makes up for it.
 */
function drive(p: Player, v: Vector3) {
  const k = wdata().push || 1;
  setVelocity(p, { x: v.x / k, y: v.y, z: v.z / k });
}

/** Something got in the way: believe what really happened. A bumped head doesn't cost forward speed, and the other way round. */
function trust(v: Vector3, measured: Vector3): Vector3 {
  const side = Math.hypot(measured.x - v.x, measured.z - v.z) > 0.35 ? 0.6 : 0;
  const up = Math.abs(measured.y - v.y) > 0.3 ? 0.7 : 0;
  return { x: v.x + (measured.x - v.x) * side, y: v.y + (measured.y - v.y) * up, z: v.z + (measured.z - v.z) * side };
}

let pushSaved = 0;
/** Learns `push` from a steady stretch of flight: `v` is what was asked for, `measured` what happened. */
function learnPush(v: Vector3, before: Vector3 | undefined, measured: Vector3) {
  const w = wdata();
  if (w.kbMode === 'add') return;
  const h = Math.hypot(v.x, v.z), m = Math.hypot(measured.x, measured.z);
  if (!before || h < 0.45 || m < 0.25 || Math.hypot(v.x - before.x, v.z - before.z) > 0.1) return;
  if ((v.x * measured.x + v.z * measured.z) / (h * m) < 0.985) return;
  const seen = (m / h) * (w.push || 1);
  if (seen < 0.55 || seen > 1.12) return;
  w.push = clamp((w.push || 1) + (seen - (w.push || 1)) * 0.07, 0.62, 1.06);
  if (Math.abs(w.push - pushSaved) > 0.03) {
    pushSaved = w.push;
    wsave();
  }
}

/** What each knockback model predicts the player's velocity becomes. */
function predictHalfY(prev: number, cmd: number) {
  return cmd > 0 ? Math.min(prev * 0.5 + cmd, cmd) : prev * 0.5 + cmd;
}

function rightOf(yaw: number): Vector3 {
  const r = yaw * Math.PI / 180;
  return { x: -Math.cos(r), y: 0, z: -Math.sin(r) };
}

/** World position of a hand (approximate, good enough for the web line). */
export function handPos(p: Player, h: Hand = 'r'): Vector3 {
  const yaw = p.getRotation().y;
  const side = V.mul(rightOf(yaw), h === 'r' ? 0.38 : -0.38);
  return V.add(V.add(p.location, { x: 0, y: 1.42, z: 0 }), V.add(side, V.mul(yawDir(yaw), 0.12)));
}

function webParticle(p: Player) {
  return symbiote(p, data(p)) ? 'spidey:web_dot_dark' : 'spidey:web_dot';
}

function canUseWebs(p: Player, d: PData): boolean {
  if (d.powers) return true;
  actionbar(p, '§cYour arms can\'t take the strain! §7Get your powers first (Spider Wheel > Sagas, or Quick Start).');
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
  // web mastery: chance to save fluid
  if (Math.random() < rank(d, 'webs') * 0.025) return;
  if (dur.damage + 1 >= dur.maxDurability) {
    inv.setItem(slot, undefined);
    psound(p, 'random.break');
    actionbar(p, '§cYour web shooters are out of fluid! §7Craft new ones or repair with Web Fluid.');
    return;
  }
  dur.damage = dur.damage + 1;
  inv.setItem(slot, it);
}

// ------------------------------------------------------------------ web tool input
export const SWING_TOOLS = ['spidey:ab_swing', 'spidey:ab_swing_organic', 'spidey:web_shooter'];
export const SHOT_TOOLS = ['spidey:ab_webs', 'spidey:ab_webs_organic'];
/** Items that can be held down (USE held = web attached). */
export const WEB_TOOLS = [...SWING_TOOLS];

const isOrganic = (item: ItemStack) => item.typeId.endsWith('_organic');

/**
 * A press of USE with Web Swing (or the crafted Web Shooters). Holding keeps the web attached and
 * letting go releases (like a swing trigger); a quick tap gives one swing. Sneak + use: point launch.
 * `source` is the event that reported the press; the same press can arrive as several events.
 */
export function webPress(p: Player, item: ItemStack, source: 'use' | 'start' | 'block') {
  const s = state(p);
  const now = system.currentTick;
  if (source === 'start') {
    s.holdMode = true;
    s.holding = true;
    // the same press may already have attached a web through another event: it is a held swing
    if (s.swing && s.swing.ticks <= 3) s.swing.held = true;
  }
  if (now - s.pressTick <= 3) return;
  s.pressTick = now;
  const d = data(p);
  if (!canUseWebs(p, d)) return;
  const organic = isOrganic(item);
  if (s.swing) {
    release(p, true);
    return;
  }
  if (p.isSneaking) {
    zip(p, organic, d);
    return;
  }
  attach(p, organic, d, source === 'start' || s.holdMode);
}

/** Nearest enemy roughly where the player looks (aim assist for touch screens). */
export function aimTarget(p: Player, range: number, cone = 0.82): Entity | undefined {
  const direct = lookTarget(p, range);
  if (direct) return direct;
  const head = p.getHeadLocation();
  const look = p.getViewDirection();
  let best: Entity | undefined;
  let bestScore = -1;
  // the mob closest to where you aim wins; hostiles get a small edge over animals
  for (const e of mobsNear(p, p.location, range)) {
    const to = V.sub(bodyCenter(e), head);
    const dist = V.len(to);
    const dot = V.dot(V.mul(to, 1 / (dist || 1)), look);
    if (dot < cone) continue;
    const hostile = safe(() => e.matches({ families: ['monster'] }), false) || isBoss(e) || e.typeId.startsWith('spidey:');
    const score = dot * 2 - dist / range + (hostile ? 0.15 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

/** Every mob near a spot that can be webbed or hit: hostile or not, but no players or tamed pets. */
export function mobsNear(p: Player, at: Vector3, r: number): Entity[] {
  const list = safe(() => p.dimension.getEntities({ location: at, maxDistance: r }), []) ?? [];
  return list.filter((e) => e.id !== p.id && valid(e) && !NOT_TARGETS.has(e.typeId) && isShootable(e) &&
    !safe(() => e.getComponent('minecraft:is_tamed'), undefined));
}

/** Web Shot ability: web shot / yank, sneak = web strike. True if a web was fired. */
export function shotPress(p: Player, item: ItemStack): boolean {
  const s = state(p);
  const now = system.currentTick;
  if (now - s.pressTick <= 3) return false;
  s.pressTick = now;
  const d = data(p);
  if (!canUseWebs(p, d)) return false;
  const organic = isOrganic(item);
  const target = aimTarget(p, webRange(d));
  if (!target) {
    actionbar(p, '§7No target in sight');
    return false;
  }
  if (p.isSneaking) webStrike(p, target, organic, d);
  else if (webbedLevel(target) >= 3) yank(p, target, organic, d);
  else webShot(p, target, organic, d);
  return true;
}

/** USE was let go. */
export function webRelease(p: Player) {
  const s = state(p);
  s.holding = false;
  s.chainAt = 0;
  const sw = s.swing;
  // a long hold releases; a quick tap leaves the web attached (tap again to let go)
  if (sw && sw.held && sw.ticks >= 7) release(p, true);
}

/** Old entry point used by the debug commands. */
export function useWebTool(p: Player, item: ItemStack) {
  state(p).pressTick = -10;
  webPress(p, item, 'use');
}

function lookTarget(p: Player, range: number): Entity | undefined {
  const hits = safe(() => p.getEntitiesFromViewDirection({ maxDistance: range }), []) ?? [];
  return hits.map((h) => h.entity).find((e) => valid(e) && !NOT_TARGETS.has(e.typeId) && isShootable(e));
}

/** The middle of a mob's body: 0.9 up on a zombie, lower on a chicken, higher on a boss. */
export function bodyCenter(e: Entity): Vector3 {
  const head = safe(() => e.getHeadLocation());
  const h = head ? Math.max(0.3, head.y - e.location.y) : 1.6;
  return V.add(e.location, { x: 0, y: Math.max(0.2, h * 0.58), z: 0 });
}

export function isShootable(e: Entity): boolean {
  if (e.typeId === 'minecraft:item' || e.typeId === 'minecraft:xp_orb') return false;
  if (safe(() => e.matches({ families: ['inanimate'] }), false)) return false;
  if (e.typeId === 'minecraft:player') return false;
  return !!safe(() => e.getComponent('minecraft:health'));
}

function isBoss(e: Entity) {
  return safe(() => e.matches({ families: ['spidey_boss'] }), false) === true;
}

// ------------------------------------------------------------------ web shots, webbing, yank
const webbed = new Map<string, { n: number; until: number }>();

export function webbedLevel(e: Entity): number {
  const w = webbed.get(e.id);
  return w && w.until > system.currentTick ? w.n : 0;
}

export function webEntity(e: Entity, levels: number, by?: Player) {
  const now = system.currentTick;
  const cur = webbedLevel(e);
  const n = Math.min(3, cur + levels);
  webbed.set(e.id, { n, until: now + 140 });
  const boss = isBoss(e);
  if (boss) {
    effect(e, 'slowness', 50, n >= 3 ? 2 : 1, true);
    return n;
  }
  effect(e, 'slowness', 80 + n * 20, [1, 2, 4, 7][n], true);
  if (n >= 2) effect(e, 'weakness', 120, 0, true);
  if (n >= 3) {
    particle(e.dimension, 'spidey:wrap', e.location);
    sound(e.dimension, 'spidey.wrap', e.location, 0.9, rand(0.9, 1.1));
    const feet = V.floor(e.location);
    const dim = e.dimension;
    const b = safe(() => dim.getBlock(feet));
    if (b && b.isAir && e.typeId !== 'minecraft:player') {
      safe(() => b.setType('minecraft:web'));
      // the mob may be long gone by then: clean up by place, and wait if the chunk is unloaded
      const clean = (tries: number) => {
        const bb = safe(() => dim.getBlock(feet));
        if (bb?.typeId === 'minecraft:web') safe(() => bb.setType('minecraft:air'));
        else if (!bb && tries > 0) system.runTimeout(() => clean(tries - 1), 200);
      };
      system.runTimeout(() => clean(30), 80);
    }
    if (by) {
      actionbar(by, '§fWEBBED UP! §7Use your webs on them again to §eyank§7 them.');
      addFocus(by, 8);
    }
  }
  return n;
}

function webShot(p: Player, target: Entity, organic: boolean, d: PData) {
  const s = state(p);
  const h = s.nextHand;
  s.nextHand = h === 'r' ? 'l' : 'r';
  const from = handPos(p, h);
  const speed = 2.6 + rank(d, 'webs') * 0.04;
  const at = bodyCenter(target);
  // aim a touch high to make up for the web's slight drop (gravity 0.02 a tick)
  const ticks = V.dist(from, at) / speed;
  const aim = V.norm(V.sub(V.add(at, { x: 0, y: 0.01 * ticks * ticks, z: 0 }), from));
  const ball = safe(() => p.dimension.spawnEntity('spidey:web_ball', V.add(from, V.mul(aim, 0.8))));
  if (!ball) return;
  const proj = safe(() => ball.getComponent('minecraft:projectile'));
  if (proj) {
    proj.owner = p;
    proj.shoot(V.mul(aim, speed), { uncertainty: 0 });
  }
  sound(p.dimension, 'spidey.thwip', from, 0.9, rand(1.1, 1.3));
  act(p, h === 'r' ? 'thwip_r' : 'thwip_l');
  spendWeb(p, organic, d);
  save(p);
  guideWeb(p, ball, target);
}

/**
 * A web travels several blocks a tick, fast enough to fly through a small mob between two physics
 * checks. Each tick the path since the last tick is tested against the target's body: if it passed
 * within a block, it's a hit.
 */
function guideWeb(p: Player, ball: Entity, target: Entity) {
  const id = ball.id;
  const dim = ball.dimension;
  const g = { target, last: { ...ball.location } };
  guided.set(id, g);
  let ticks = 0;
  const h = system.runInterval(() => {
    if (++ticks > 30 || !valid(ball) || !valid(target) || handledBalls.has(id)) {
      system.clearRun(h);
      system.runTimeout(() => guided.delete(id), 2);
      return;
    }
    const now = { ...ball.location };
    // a web strand trails behind the shot
    line(dim, webParticle(p), g.last, now, 0.3, 12);
    const near = passedNear(g.last, now, target);
    g.last = now;
    if (!near) return;
    system.clearRun(h);
    guided.delete(id);
    safe(() => ball.remove());
    onWebBallHit(id, p, dim, target, near);
  }, 1);
}

/** The point where the path a->b passes within a block of the target's body, if it does. */
function passedNear(a: Vector3, b: Vector3, target: Entity): Vector3 | undefined {
  if (!valid(target)) return undefined;
  const c = bodyCenter(target);
  const seg = V.sub(b, a);
  const len2 = V.dot(seg, seg);
  const t = len2 > 0 ? Math.max(0, Math.min(1, V.dot(V.sub(c, a), seg) / len2)) : 0;
  const closest = V.add(a, V.mul(seg, t));
  return V.dist(closest, c) <= 0.95 ? closest : undefined;
}

const guided = new Map<string, { target: Entity; last: Vector3 }>();
const handledBalls = new Set<string>();
const bombs = new Set<string>();

export function onWebBallHit(ballId: string, owner: Entity | undefined, dim: Dimension, hit: Entity | undefined, at: Vector3) {
  if (handledBalls.has(ballId)) return;
  handledBalls.add(ballId);
  system.runTimeout(() => handledBalls.delete(ballId), 40);
  // a fast web can hit the wall behind a small mob in the same tick it flies through it
  const g = guided.get(ballId);
  guided.delete(ballId);
  if (!hit && g) {
    const near = passedNear(g.last, at, g.target);
    if (near) {
      hit = g.target;
      at = near;
    }
  }
  const p = owner && safe(() => owner.typeId) === 'minecraft:player' ? owner as Player : undefined;
  if (bombs.delete(ballId)) {
    bombBurst(dim, at, p);
    return;
  }
  particle(dim, 'spidey:web_splat', at);
  if (!hit || !valid(hit)) return;
  webEntity(hit, 1, p);
  // the Web Power stat: every point adds web damage
  if (p && valid(p) && isShootable(hit)) {
    const d = data(p);
    const dmg = webDamage(d, symActive(p, d));
    // 'projectile' needs a projectile entity, and this web is already gone: count it as the player's hit
    safe(() => hit.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
  }
}

function yank(p: Player, target: Entity, organic: boolean, d: PData) {
  webTether(p, target, 9);
  act(p, 'yank');
  sound(p.dimension, 'spidey.zip', p.location, 1, 1.3);
  const to = V.norm(V.sub(p.location, target.location));
  safe(() => target.applyKnockback({ x: to.x * 1.6, z: to.z * 1.6 }, 0.55));
  webbed.delete(target.id);
  spendWeb(p, organic, d);
  system.runTimeout(() => {
    if (!valid(target) || !valid(p)) return;
    const dmg = 4 + meleeBonus(d, symbiote(p, d));
    safe(() => target.applyKnockback({ x: 0, z: 0 }, -1.4));
    safe(() => target.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
    particle(target.dimension, 'spidey:shockwave', target.location);
    particle(target.dimension, 'spidey:hit_spark', V.add(target.location, { x: 0, y: 0.8, z: 0 }));
    sound(target.dimension, 'spidey.heavy_impact', target.location, 0.8, 1.2);
    addFocus(p, 12);
    addXp(p, 4);
  }, 9);
}

function webStrike(p: Player, target: Entity, organic: boolean, d: PData) {
  const s = state(p);
  s.zip = { target: V.add(target.location, { x: 0, y: 1, z: 0 }), ticks: 0, organic, strike: target.id };
  s.swing = undefined;
  s.glide = false;
  s.crawl = false;
  setRope(p, s.zip.target, 'r', FROM_RHAND);
  particle(p.dimension, 'spidey:web_splat', s.zip.target);
  sound(p.dimension, 'spidey.zip', p.location, 1, rand(1.1, 1.25));
  act(p, 'thwip_both');
  repose(p, 'zip', 'q.is_in_water');
  spendWeb(p, organic, d);
  save(p);
}

// ------------------------------------------------------------------ swinging
function findAnchor(p: Player, d: PData, h: Hand): { pos: Vector3; pivot: Vector3; sky: boolean } | undefined {
  const head = p.getHeadLocation();
  const view = p.getViewDirection();
  const yaw = p.getRotation().y;
  const vel = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  const hv = { x: vel.x, y: 0, z: vel.z };
  const look = yawDir(yaw);
  // the faster you go, the more the next web follows your momentum down the street (and the
  // further ahead and higher it reaches, for a bigger arc)
  const speed = V.len(hv);
  const fast = clamp((speed - 0.4) / 1.0, 0, 1);
  const fwd = speed > 0.25 ? V.norm(V.add(V.mul(look, 0.65 - fast * 0.2), V.mul(V.norm(hv), 0.35 + fast * 0.2))) : look;
  const wantHeight = 14 + fast * 5;
  const wantAhead = 10 + fast * 8;
  const floor = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
    maxDistance: 48, includePassableBlocks: false, includeLiquidBlocks: true,
  }));
  const floorY = floor ? floor.block.location.y + 1 : undefined;
  const side = V.mul(rightOf(yaw), h === 'r' ? 1 : -1);
  const range = 16 + webRange(d);
  const ray = (dir: Vector3) => safe(() => p.dimension.getBlockFromRay(head, dir, {
    maxDistance: range, includeLiquidBlocks: false, includePassableBlocks: false,
  }));
  const ok = (pos: Vector3) => pos.y >= head.y + 3 && V.dist(pos, head) >= 6;

  // aiming straight at something high always wins: the player chose it
  if (view.y > 0.15) {
    const hit = ray(view);
    if (hit) {
      const pos = V.add(hit.block.location, hit.faceLocation);
      if (ok(pos)) return { pos, pivot: pos, sky: false };
    }
  }
  // otherwise look for the best anchor ahead and above, on the side of the swinging hand
  let best: Vector3 | undefined;
  let bestScore = -1e9;
  for (const pitch of [55, 45, 65, 35, 75]) {
    const pr = pitch * Math.PI / 180;
    for (const yo of [8, 26, -10, 44, -28]) {
      const base = V.add(V.mul(fwd, Math.cos(pr)), { x: 0, y: Math.sin(pr), z: 0 });
      const dir = V.norm(V.add(base, V.mul(side, Math.tan(yo * Math.PI / 180) * Math.cos(pr))));
      const hit = ray(dir);
      if (!hit) continue;
      const pos = V.add(hit.block.location, hit.faceLocation);
      if (!ok(pos)) continue;
      const rel = V.sub(pos, head);
      const ahead = V.dot(rel, fwd);
      if (ahead < 1) continue;
      const height = rel.y;
      // an arc whose lowest point would scrape the street gets cut short: prefer one that clears it
      const bottom = pos.y - V.dist(pos, head);
      const scrape = floorY === undefined ? 0 : Math.max(0, floorY + 2.5 - bottom) * 0.5;
      const score = -Math.abs(height - wantHeight) * 0.6 - Math.abs(ahead - wantAhead) * 0.45 +
        (V.dot(rel, side) > 0 ? 2 : 0) - scrape;
      if (score > bestScore) {
        bestScore = score;
        best = pos;
      }
    }
  }
  if (best) {
    // the web sticks to the building at an angle, but the swing carries on down the street: the
    // pivot keeps the anchor's height and distance ahead and loses most of its sideways offset
    const rel = V.sub(best, head);
    const ahead = V.dot(rel, fwd);
    const lat = V.sub({ x: rel.x, y: 0, z: rel.z }, V.mul(fwd, ahead));
    return { pos: best, pivot: V.sub(best, V.mul(lat, 0.7)), sky: false };
  }
  if (!d.settings.skyAnchor) return undefined;
  const sky = V.add(head, V.add(V.mul(fwd, 13), V.add({ x: 0, y: 17, z: 0 }, V.mul(side, 3))));
  return { pos: sky, pivot: sky, sky: true };
}

/** For the HUD: the swing point a press would use right now, and how far the web can reach. */
export function swingPreview(p: Player): { dist: number; sky: boolean } | undefined {
  const a = findAnchor(p, data(p), state(p).nextHand);
  return a ? { dist: Math.round(V.dist(p.getHeadLocation(), a.pos)), sky: a.sky } : undefined;
}

export function swingRange(p: Player): number {
  return Math.round(16 + webRange(data(p)));
}

/** For the HUD: distance to the web point while swinging or zipping. */
export function webLength(p: Player): number | undefined {
  const s = state(p);
  const to = s.swing?.hit ?? s.zip?.target;
  return to ? Math.round(V.dist(p.location, to)) : undefined;
}

function attach(p: Player, organic: boolean, d: PData, held: boolean) {
  const s = state(p);
  const h = s.nextHand;
  const a = findAnchor(p, d, h);
  if (!a) {
    actionbar(p, '§7Nothing to swing from... look at a building.');
    return;
  }
  s.nextHand = h === 'r' ? 'l' : 'r';
  const from = V.add(p.location, { x: 0, y: 1, z: 0 });
  // in flight the momentum is known exactly: the next web picks it up without losing any
  const cur = s.flight?.vel ?? safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  s.flight = undefined;
  let vel = { ...cur };
  const look = yawDir(p.getRotation().y);
  // the lowest point of the swing must clear the ground below
  let groundY: number | undefined = p.isOnGround ? p.location.y : undefined;
  if (groundY === undefined) {
    const below = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
      maxDistance: 64, includePassableBlocks: false, includeLiquidBlocks: true,
    }));
    if (below) groundY = below.block.location.y + 1;
  }
  const maxLen = groundY === undefined ? 999 : Math.max(5, a.pivot.y - groundY - 3.6);
  const ground = p.isOnGround;
  if (ground) {
    // leap up toward the web first; the rope catches you at the top of the jump and you swing
    const toA = { x: a.pivot.x - p.location.x, y: 0, z: a.pivot.z - p.location.z };
    const dir = V.norm(V.add(V.mul(V.norm(toA), 0.6), V.mul(look, 0.4)));
    vel = { x: cur.x * 0.5 + dir.x * 0.42, y: 0.95, z: cur.z * 0.5 + dir.z * 0.42 };
    drive(p, vel);
  } else if (Math.hypot(cur.x, cur.z) < 0.3) {
    vel = { x: cur.x + look.x * 0.25, y: cur.y, z: cur.z + look.z * 0.25 };
  }
  s.swing = {
    anchor: a.pivot, hit: a.pos, len: Math.max(4, V.dist(from, a.pivot)), vel, last: from, ticks: 0, hand: h,
    sky: a.sky, organic, traveled: 0, prevMeasured: V.zero(), calib: { set: 0, add: 0, half: 0, n: 0 }, held,
    engaged: !ground, maxLen, stuck: 0, dropped: false, rising: false, swooped: false, slung: false, glance: -99, turn: 0, taut: false, pay: 0,
  };
  if (!ground) s.chain++;
  else s.chain = 1;
  s.zip = undefined;
  s.crawl = false;
  s.glide = false;
  s.slam = false;
  line(p.dimension, webParticle(p), handPos(p, h), a.pos, 0.9, 40);
  setRope(p, a.pos, h);
  if (!a.sky) particle(p.dimension, 'spidey:web_splat', a.pos);
  sound(p.dimension, 'spidey.thwip', p.location, 1, rand(0.9, 1.1));
  sound(p.dimension, 'spidey.swing', p.location, 0.6, rand(0.9, 1.1));
  repose(p, h === 'r' ? 'swing_r' : 'swing_l', 'q.is_in_water');
  act(p, h === 'r' ? 'thwip_r' : 'thwip_l');
  spendWeb(p, organic, d);
  save(p);
}

/**
 * How far above a good swinging height you are (0 = fine, 1 = far too high). Up there the arcs get
 * deeper and the launches flatter, so a chain settles between the buildings instead of climbing out
 * over the roofs. Looking up switches it off: that is how you climb.
 */
function tooHigh(p: Player, sw: Swing): number {
  const ground = sw.anchor.y - sw.maxLen - 3.6;
  const up = Math.max(0, safe(() => p.getViewDirection().y, 0) ?? 0);
  return clamp((p.location.y - ground - 16) / 20, 0, 1) * clamp(1 - up * 2.5, 0, 1);
}

const RELEASES = ['release_front', 'release_back', 'release_spin', 'release_side'];

export function release(p: Player, fling: boolean, chain = false, boost: 'none' | 'boost' | 'perfect' = 'none') {
  const s = state(p);
  const sw = s.swing;
  if (!sw) return;
  s.swing = undefined;
  if (!valid(p)) return; // left the world in the middle of a swing
  clearRope(p);
  // still holding USE at the end of an arc: the next web fires on its own, like a real swing chain
  if (chain && s.holding) {
    // a beat of hang time between two webs, a little longer the faster you fly
    s.chainAt = system.currentTick + (boost === 'none' ? 6 : 9) + (Math.hypot(sw.vel.x, sw.vel.z) > 1.3 ? 2 : 0);
    s.chainOrganic = sw.organic;
  }
  const d = data(p);
  if (fling && sw.ticks > 4) {
    const v = sw.vel;
    const hs = Math.hypot(v.x, v.z);
    const h = hs > 0.01 ? { x: v.x / hs, y: 0, z: v.z / hs } : yawDir(p.getRotation().y);
    // a jump at the release adds a launch; timed at the top of the arc it's a perfect release
    const extra = boost === 'perfect' ? 1 : boost === 'boost' ? 0.5 : 0;
    const up = (0.36 + rank(d, 'speed') * 0.0075) * (extra ? 1 : 1 - tooHigh(p, sw) * 0.6) + extra * 0.3;
    const fwd = 0.17 + extra * 0.25;
    // the launch builds up over three ticks: strong, but never a jerk
    const nv = V.clampLen({ x: v.x + h.x * fwd, y: Math.max(v.y, -0.1) + up, z: v.z + h.z * fwd }, 1.75 + extra * 0.35);
    if (!extra) {
      // more speed than height: what would throw you sky-high goes into the flight forward instead
      const most = 0.92 - tooHigh(p, sw) * 0.5;
      const flat = Math.hypot(nv.x, nv.z);
      if (nv.y > most && flat > 0.05) {
        const f = Math.min(1.3, Math.sqrt(V.dot(nv, nv) - most * most) / flat);
        nv.x *= f;
        nv.y = most;
        nv.z *= f;
      }
    }
    const add = V.sub(nv, v);
    const first = V.add(v, V.mul(add, 0.5));
    if (p.isOnGround) drive(p, nv);
    else {
      drive(p, first);
      startFlight(p, s, first);
      s.flight!.kick = V.mul(add, 0.5);
    }
    sound(p.dimension, 'spidey.whoosh', p.location, 0.7 + extra * 0.4, rand(0.9, 1.2) + extra * 0.2);
    if (boost === 'perfect') {
      particle(p.dimension, 'spidey:shockwave', V.add(p.location, { x: 0, y: 0.6, z: 0 }));
      particle(p.dimension, 'spidey:sense', p.location);
      sound(p.dimension, 'spidey.swing', p.location, 0.8, 1.6);
      actionbar(p, `§b§lPERFECT RELEASE${s.chain >= 3 ? `  §6Chain x${s.chain}` : ''}`);
      addXp(p, 2 + Math.min(s.chain, 10) * 0.5);
      addFocus(p, 4);
    }
    // holding for the next web: reach for it with the other hand (a trick only on a timed release)
    if (s.chainAt && !extra) repose(p, s.nextHand === 'r' ? 'reach_r' : 'reach_l');
    else if (d.settings.tricks && (hs > 0.55 || extra > 0)) repose(p, extra > 0 ? pick(['release_spin', 'release_back', 'release_side']) : pick(RELEASES));
    else repose(p, 'release_front');
  } else if (!p.isOnGround) {
    repose(p, 'fall');
  } else {
    clearPose(p);
  }
  const meters = Math.round(sw.traveled);
  if (meters > 0) {
    d.stats.swing += meters;
    progress(p, 'swing', meters);
    addXp(p, meters / 12);
    save(p);
  }
}

const GRAVITY = 0.08;

function tickSwing(p: Player, s: State, d: PData) {
  const sw = s.swing!;
  sw.ticks++;
  const pos = V.add(p.location, { x: 0, y: 1, z: 0 });
  const measured = V.sub(pos, sw.last);
  sw.last = pos;
  if (sw.ticks > (s.chain > 1 ? 0 : 2) && startSurge(p, s, sw.vel, measured)) return;
  if (sw.ticks > 2) {
    // collisions: if the world stopped us, trust where we really are
    sw.vel = trust(sw.vel, measured);
  }
  sw.traveled += Math.hypot(measured.x, measured.z);
  learnPush(sw.vel, sw.before, measured);
  sw.before = sw.vel;
  calibrate(sw, measured);
  const suit = SUIT_BY_ID[worn(p).full ?? ''];
  const boost = (suit?.swing ?? 1) * swingBoost(d, symbiote(p, d)) * (d.hormone >= 3 ? 1.05 : 1) *
    (hasSkill(d, 'swing_boost') ? 1.1 : 1);
  // momentum: every web chained without touching the ground lets you go a little faster (up to +30%)
  const flow = 1 + Math.min(Math.max(0, s.chain - 1), 6) * 0.05;

  let v = { ...sw.vel };
  // a heavier drop into the arc and a lighter climb out of it: a fast swoop and a moment of hang time
  v.y -= v.y < 0 ? GRAVITY * 1.1 : GRAVITY * 0.92;
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const yaw = p.getRotation().y;
  const look = yawDir(yaw);
  const left = { x: look.z, y: 0, z: -look.x };
  // camera steering: turn the horizontal velocity toward where you look
  const hs = Math.hypot(v.x, v.z);
  if (hs > 0.05) {
    const curA = Math.atan2(v.z, v.x);
    const want = Math.atan2(look.z, look.x);
    let diff = want - curA;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const maxTurn = (mv.y > 0.2 ? 6.5 : 3.5) * Math.PI / 180;
    // strafing turns the swing too, for tight corners; the turn eases in and out
    sw.turn += (clamp(diff * 0.5, -maxTurn, maxTurn) - mv.x * 2.6 * Math.PI / 180 - sw.turn) * 0.32;
    const a = curA + sw.turn;
    v.x = Math.cos(a) * hs;
    v.z = Math.sin(a) * hs;
    // the pivot drifts into line with where you're heading, so the web never drags you sideways
    if (sw.engaged) {
      const ux = Math.cos(a), uz = Math.sin(a);
      const rx = sw.anchor.x - pos.x, rz = sw.anchor.z - pos.z;
      const along = rx * ux + rz * uz;
      sw.anchor.x -= (rx - ux * along) * 0.045;
      sw.anchor.z -= (rz - uz * along) * 0.045;
    }
  }
  // pumping: pushing forward through the bottom of the arc adds speed; strafing leans the swing
  const toAnchor = V.sub(sw.anchor, pos);
  const below = toAnchor.y > sw.len * 0.55;
  v = V.add(v, V.mul(look, (below ? 0.034 : 0.012) * boost * flow * (mv.y > 0.2 ? 1 : 0.35)));
  v = V.add(v, V.mul(left, mv.x * 0.022));
  // keep the bottom of the arc clear of the ground: the web shortens itself over low ground
  if (sw.ticks % 4 === 0) {
    const below = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
      maxDistance: sw.len + 4, includePassableBlocks: false, includeLiquidBlocks: true,
    }));
    if (below) sw.maxLen = Math.max(4, Math.min(sw.maxLen, sw.anchor.y - (below.block.location.y + 1) - 3.4));
  }

  // the web: takes away speed that would stretch it, and turns it into speed along the arc
  const off = V.sub(pos, sw.anchor);
  const dist = V.len(off);
  const r = V.mul(off, 1 / (dist || 1));
  if (!sw.engaged && (v.y <= 0.05 || sw.ticks > 18)) {
    // top of the leap: the web takes over here
    sw.engaged = true;
    sound(p.dimension, 'spidey.swing', p.location, 0.5, 1.2);
  }
  const high = sw.engaged ? tooHigh(p, sw) : 0;
  if (sw.engaged) {
    const vr = V.dot(v, r);
    if (!sw.taut && (v.y <= 0.05 || V.dist(V.add(pos, v), sw.anchor) > sw.len)) {
      // it goes tight as you stop rising, giving exactly as fast as you pull: you never feel it catch
      sw.taut = true;
      sw.pay = Math.max(0, vr);
    }
    if (sw.taut) {
      // on the way down it gives a little, for a deeper swoop; near the ground it pulls you in,
      // and climbing the far side while pushing forward you pull yourself up along it
      const room = sw.maxLen - dist;
      let want = v.y < -0.05 && !sw.rising ? Math.min(0.14 + high * 0.2, Math.max(0, room) * 0.25) : 0;
      if (room < 0) want = Math.max(-0.42, room * 0.16);
      else if (sw.rising && mv.y > 0.2 && dist > 6) want = -0.05;
      const ease = want < sw.pay ? (room < sw.pay * 5 ? 0.42 : 0.24) : 0.3;
      sw.pay += (want - sw.pay) * ease;
      // the step along the arc is a straight line, which would creep outwards: take that part back
      const along = Math.sqrt(Math.max(0, V.dot(v, v) - vr * vr));
      const most = sw.pay - Math.min(0.12, (along * along) / (2 * Math.max(4, dist)));
      if (vr > most) {
        const speed = V.len(v);
        v = V.sub(v, V.mul(r, vr - most));
        const t = V.len(v);
        if (t > 0.05) v = V.mul(v, (t + Math.max(0, speed - t) * 0.75) / t);
      }
      sw.len = Math.max(4, dist);
    }
  }
  // slingshot: sweeping up out of the bottom of the arc while pushing forward throws you onward
  if (sw.engaged && sw.dropped && !sw.slung && v.y >= 0) {
    sw.slung = true;
    if (mv.y > 0.2 && V.len(v) > 0.6) {
      v = V.mul(v, 1.05 + Math.min(s.chain, 6) * 0.008);
      sound(p.dimension, 'spidey.swing', p.location, 0.55, 1.35 + Math.min(s.chain, 6) * 0.04);
      if (V.len(v) > 1.1) cmd(p, 'camerashake add @s 0.05 0.25 rotational');
    }
  }
  v = glanceOffWalls(p, sw, v);
  v = V.clampLen(V.mul(v, 0.997), Math.min(2.1 * flow, 1.34 * boost * flow));
  if (swingLog.on) {
    const d3 = (a: Vector3) => `${a.x.toFixed(2)}/${a.y.toFixed(2)}/${a.z.toFixed(2)}`;
    console.warn(`[spidey] sw ${sw.ticks} eng=${sw.engaged ? 1 : 0} was=${d3(sw.vel)} moved=${d3(measured)} v=${d3(v)} dist=${dist.toFixed(1)} pay=${sw.pay.toFixed(2)} k=${(wdata().push || 1).toFixed(2)} max=${sw.maxLen.toFixed(1)} to=${d3(toAnchor)} hit=${d3(sw.hit)} hand=${sw.hand}`);
  }
  sw.vel = v;
  sw.lastCmd = v;
  drive(p, v);

  // the bottom of the arc: a whoosh as you sweep through it at speed
  if (sw.engaged && !sw.swooped && sw.dropped && v.y >= 0 && V.len(v) > 0.8) {
    sw.swooped = true;
    sound(p.dimension, 'spidey.whoosh', p.location, 0.45 + V.len(v) * 0.25, 0.75 + V.len(v) * 0.15);
  }
  // the 3D web rope follows the swinging hand
  aimRope(p, sw.hit, handPos(p, sw.hand), v);
  if (sw.ticks % 3 === 0 && V.len(v) > 1.0) particle(p.dimension, 'spidey:trail', handPos(p, sw.hand === 'r' ? 'l' : 'r'));

  // pinned against a wall: let go and cling to it instead of bobbing on the rope
  if (sw.engaged && sw.ticks > 12 && Math.hypot(measured.x, measured.z) < 0.14 && wallDir(p, look)) sw.stuck++;
  else sw.stuck = 0;
  if (sw.stuck >= 6) {
    release(p, false);
    return;
  }
  // auto release
  const tooFar = dist > 72;
  const landedNow = p.isOnGround && sw.ticks > 6;
  if (tooFar || landedNow || p.isInWater || sw.ticks > 220) {
    release(p, !landedNow && !p.isInWater);
    return;
  }
  // end of the forward arc: let go at the top for a clean launch (and chain the next web if held)
  if (sw.engaged) {
    if (v.y < -0.15) sw.dropped = true;
    if (sw.dropped && v.y > 0.1) sw.rising = true;
    // past ~42 degrees in front of the pivot and still climbing: the best launch point (flatter when high up)
    const cosA = (sw.anchor.y - pos.y) / (dist || 1);
    const farSide = off.x * v.x + off.z * v.z > 0;
    // (a web that caught you without a drop first never counts as rising: there the angle alone decides)
    const best = cosA < 0.74 + high * 0.12;
    if (farSide && (sw.rising ? best || v.y <= 0.04 : sw.ticks > 8 && best)) {
      release(p, true, true);
      return;
    }
    // past the pivot and out of speed: on to the next web, never back the way you came (unless you pull back)
    const ahead = off.x * look.x + off.z * look.z;
    if (sw.ticks > 10 && ahead > 3 && v.x * look.x + v.z * look.z < 0.12 && mv.y > -0.3) {
      release(p, true, true);
      return;
    }
  }
  if (sw.engaged && pos.y > sw.anchor.y - 1.0 && v.y > 0 && sw.ticks > 10) release(p, true, true);
}

// ------------------------------------------------------------------ flight between webs
function startFlight(p: Player, s: State, vel: Vector3) {
  s.flight = { vel: { ...vel }, cmd: { ...vel }, last: { ...p.location }, ticks: 0, stuck: 0, turn: 0, dive: false };
}

/**
 * After a web lets go: vanilla air would eat almost a tenth of your speed every tick, which is what
 * makes a swing feel like it stops at the end of each arc. Here the momentum carries on: you hang
 * for a moment at the top, steer with the camera, and look down while pushing forward to dive
 * (the next web turns the dive into speed).
 */
function tickFlight(p: Player, s: State) {
  const f = s.flight!;
  f.ticks++;
  if ((p.isOnGround && f.ticks > 2) || p.isInWater || s.crawl || s.glide || s.slam || s.swing || s.zip || p.isFlying ||
    p.isGliding || p.isSneaking || f.ticks > 160) {
    s.flight = undefined;
    return;
  }
  const pos = p.location;
  const measured = V.sub(pos, f.last);
  f.last = { ...pos };
  if (f.ticks > 2 && startSurge(p, s, f.cmd, measured)) return;
  if (f.ticks > 2 && V.len(V.sub(measured, f.cmd)) > 0.35) {
    // something is in the way (or hit you): trust where you really are
    f.vel = trust(f.vel, measured);
    f.stuck = Math.hypot(measured.x, measured.z) < 0.08 ? f.stuck + 1 : 0;
    if (f.stuck >= 3) {
      s.flight = undefined;
      return;
    }
  }
  learnPush(f.vel, f.before, measured);
  f.before = f.vel;
  const v = { ...f.vel };
  if (f.kick) {
    const part = V.mul(f.kick, f.ticks < 2 ? 0.62 : 1);
    v.x += part.x;
    v.y += part.y;
    v.z += part.z;
    f.kick = f.ticks < 2 ? V.sub(f.kick, part) : undefined;
  }
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const view = p.getViewDirection();
  const look = yawDir(p.getRotation().y);
  f.dive = view.y < -0.55 && mv.y > 0.2 && v.y < 0.25 && f.ticks > 6;
  // hang time near the top of the arc, then a fall that builds up
  v.y -= f.dive ? 0.11 : Math.abs(v.y) < 0.25 ? 0.055 : 0.074;
  v.y = Math.max(v.y, f.dive ? -2.0 : -1.35);
  const hs = Math.hypot(v.x, v.z);
  if (hs > 0.05) {
    let diff = Math.atan2(look.z, look.x) - Math.atan2(v.z, v.x);
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const maxTurn = (mv.y > 0.2 ? 5.0 : 2.0) * Math.PI / 180;
    f.turn += (clamp(diff * 0.5, -maxTurn, maxTurn) - mv.x * 2.4 * Math.PI / 180 - f.turn) * 0.3;
    const a = Math.atan2(v.z, v.x) + f.turn;
    // letting go of the stick keeps gliding; pulling back brakes
    const keep = mv.y < -0.3 ? 0.95 : 0.993;
    const h = Math.min(2.2, hs * keep + (mv.y > 0.2 ? (f.dive ? 0.016 : hs < 0.7 ? 0.012 : 0.004) : 0));
    v.x = Math.cos(a) * h;
    v.z = Math.sin(a) * h;
  } else if (mv.y > 0.2) {
    v.x += look.x * 0.02;
    v.z += look.z * 0.02;
  }
  // a soft landing: ease off just above the ground
  if (v.y < -0.8) {
    const below = safe(() => p.dimension.getBlockFromRay(pos, { x: 0, y: -1, z: 0 }, {
      maxDistance: 4 - v.y * 2, includePassableBlocks: false, includeLiquidBlocks: true,
    }));
    if (below) v.y = Math.max(v.y * 0.7, -0.95);
  }
  drive(p, v);
  f.vel = v;
  f.cmd = v;
  if (f.dive && f.ticks % 3 === 0) particle(p.dimension, 'spidey:trail', V.add(pos, { x: 0, y: 0.4, z: 0 }));
}

/** Fast enough that the view should widen a little (used by the effects tick). */
export function rushing(p: Player): boolean {
  const s = state(p);
  return !!(s.swing || s.flight || s.zip) && V.len(s.lastVel) > 1.0;
}

const FACE_NORMAL: Partial<Record<Direction, Vector3>> = {
  [Direction.North]: { x: 0, y: 0, z: -1 }, [Direction.South]: { x: 0, y: 0, z: 1 },
  [Direction.East]: { x: 1, y: 0, z: 0 }, [Direction.West]: { x: -1, y: 0, z: 0 },
};

/**
 * Clipping the corner of a building mid-swing slides you along its face instead of stopping you
 * dead. A head-on hit is left alone: that's how you land on a wall to crawl it.
 */
function glanceOffWalls(p: Player, sw: Swing, v: Vector3): Vector3 {
  const hv = Math.hypot(v.x, v.z);
  if (!sw.engaged || hv < 0.35) return v;
  const dir = { x: v.x / hv, y: 0, z: v.z / hv };
  let n: Vector3 | undefined;
  for (const y of [0.3, 1.4]) {
    const hit = safe(() => p.dimension.getBlockFromRay(V.add(p.location, { x: 0, y, z: 0 }), dir, {
      maxDistance: 0.9 + hv * 2.2, includePassableBlocks: false, includeLiquidBlocks: false,
    }));
    n = hit ? FACE_NORMAL[hit.face] : undefined;
    if (n) break;
  }
  if (!n) return v;
  const into = v.x * n.x + v.z * n.z; // < 0: heading into the wall
  if (into >= 0 || -into / hv > 0.82) return v;
  // remove the part going into the wall and give it back along the wall, so no speed is lost
  const out = { x: v.x - n.x * into * 1.1, y: v.y, z: v.z - n.z * into * 1.1 };
  const oh = Math.hypot(out.x, out.z);
  if (oh < 0.05) return v;
  const k = Math.min(1.5, (hv * 0.95) / oh);
  if (system.currentTick - sw.glance > 10) {
    sound(p.dimension, 'spidey.whoosh', p.location, 0.35, 1.5);
    particle(p.dimension, 'spidey:hit_spark', V.add(p.location, { x: -n.x * 0.4, y: 1, z: -n.z * 0.4 }));
  }
  sw.glance = system.currentTick;
  return { x: out.x * k, y: out.y, z: out.z * k };
}

/**
 * Engines differ in what knockback does to a player's velocity (see setVelocity). Watch the first
 * swings: whichever model predicts the measured motion far better than the others wins, and is
 * remembered for the world. Commands are sent as plain "set" until then.
 */
let runaway = 0;

/** Settings > Reset swing: measure this world's physics again on the next swings. */
export function resetCalibration() {
  runaway = 0;
  wdata().kbMode = '';
  wsave();
}

function calibrate(sw: Swing, measured: Vector3) {
  const w = wdata();
  if (w.kbMode || !sw.lastCmd || sw.ticks < 4) {
    sw.prevMeasured = measured;
    return;
  }
  // one lag spike looks like a runaway too: only a few in a row count
  if (V.len(measured) > 3.2) {
    if (++runaway < 4) return;
    w.kbMode = 'add';
    wsave();
    console.warn('[spidey] knockback model calibrated: add (runaway)');
    return;
  }
  runaway = 0;
  const c = sw.lastCmd;
  const u = sw.prevMeasured;
  sw.calib.set += V.len(V.sub(measured, c));
  sw.calib.add += V.len(V.sub(measured, V.add(u, c)));
  sw.calib.half += V.len(V.sub(measured, { x: c.x, y: predictHalfY(u.y, c.y), z: c.z }));
  sw.calib.n++;
  sw.prevMeasured = measured;
  if (sw.calib.n < 8) return;
  const errs: [string, number][] = [['set', sw.calib.set], ['add', sw.calib.add], ['half', sw.calib.half]];
  errs.sort((a, b) => a[1] - b[1]);
  if (errs[0][1] > errs[1][1] * 0.6) {
    // too close to call (e.g. a swing with little vertical motion): measure again
    sw.calib = { set: 0, add: 0, half: 0, n: 0 };
    return;
  }
  w.kbMode = errs[0][0];
  wsave();
  console.warn(`[spidey] knockback model calibrated: ${w.kbMode} (${errs.map(([k, e]) => `${k} err ${e.toFixed(2)}`).join(', ')})`);
}

// ------------------------------------------------------------------ web zip / point launch / web strike
function zip(p: Player, organic: boolean, d: PData) {
  const head = p.getHeadLocation();
  const hit = safe(() => p.dimension.getBlockFromRay(head, p.getViewDirection(), {
    maxDistance: 16 + webRange(d), includeLiquidBlocks: false, includePassableBlocks: false,
  }));
  if (!hit) {
    actionbar(p, '§7Web-zip needs a surface to stick to.');
    return;
  }
  const s = state(p);
  const target = V.add(hit.block.location, hit.faceLocation);
  s.zip = { target, ticks: 0, organic };
  s.swing = undefined;
  s.glide = false;
  s.crawl = false;
  setRope(p, target, 'r', FROM_RHAND);
  particle(p.dimension, 'spidey:web_splat', target);
  sound(p.dimension, 'spidey.zip', p.location, 1, rand(0.95, 1.1));
  act(p, 'thwip_both');
  repose(p, 'zip', 'q.is_in_water');
  d.stats.zips++;
  progress(p, 'zip');
  spendWeb(p, organic, d);
  save(p);
}

function tickZip(p: Player, s: State, d: PData) {
  const z = s.zip!;
  z.ticks++;
  let strikeTarget: Entity | undefined;
  if (z.strike) {
    strikeTarget = safe(() => p.dimension.getEntities({ location: z.target, maxDistance: 12 }).find((e) => e.id === z.strike));
    if (!valid(strikeTarget)) {
      s.zip = undefined;
      return;
    }
    z.target = V.add(strikeTarget.location, { x: 0, y: 1, z: 0 });
  }
  const pos = V.add(p.location, { x: 0, y: 0.9, z: 0 });
  const to = V.sub(z.target, pos);
  const dist = V.len(to);
  aimRope(p, z.target, handPos(p, 'r'), safe(() => p.getVelocity(), V.zero()) ?? V.zero());
  const look = yawDir(p.getRotation().y);
  if (strikeTarget && dist < 2.4) {
    s.zip = undefined;
    strikeHit(p, strikeTarget, d, V.norm(to));
    return;
  }
  if (dist < 1.8 || z.ticks > 40 || p.isInWater) {
    s.zip = undefined;
    if (z.strike || p.isInWater) return;
    // point launch: spring off the web point, high and forward
    const plus = hasSkill(d, 'launch_plus') ? 1.2 : 1;
    const lv = { x: look.x * 0.42 * plus, y: (0.95 + rank(d, 'speed') * 0.01) * plus, z: look.z * 0.42 * plus };
    setVelocity(p, lv);
    if (!p.isOnGround) startFlight(p, s, lv);
    sound(p.dimension, 'spidey.whoosh', p.location, 0.8, 1.1);
    repose(p, d.settings.tricks ? pick(['release_front', 'release_spin']) : 'release_front');
    return;
  }
  const v = V.mul(V.norm(to), Math.min(z.strike ? 1.9 : 1.6, 0.6 + z.ticks * 0.14));
  setVelocity(p, v);
}

function strikeHit(p: Player, target: Entity, d: PData, dir: Vector3) {
  const sym = symbiote(p, d);
  const dmg = 3 + meleeBonus(d, sym);
  const kb = 1.2 * knockScale(d, sym);
  act(p, 'web_strike');
  safe(() => target.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
  safe(() => target.applyKnockback({ x: dir.x * kb, z: dir.z * kb }, 0.45));
  particle(p.dimension, sym ? 'spidey:hit_spark_dark' : 'spidey:hit_spark', V.add(target.location, { x: 0, y: 1, z: 0 }));
  sound(p.dimension, 'spidey.kick_hit', target.location, 1, rand(0.9, 1.1));
  setVelocity(p, { x: -dir.x * 0.3, y: 0.5, z: -dir.z * 0.3 });
  addFocus(p, 10);
  addXp(p, 3);
}

// ------------------------------------------------------------------ web gadgets (used by kit.ts)
/** Throw a Web Bomb along the view. False if it could not be thrown. */
export function throwWebBomb(p: Player): boolean {
  const d = data(p);
  if (!canUseWebs(p, d)) return false;
  const from = handPos(p, 'r');
  const aim = p.getViewDirection();
  const ball = safe(() => p.dimension.spawnEntity('spidey:web_ball', V.add(from, V.mul(aim, 0.8))));
  if (!ball) return false;
  bombs.add(ball.id);
  if (bombs.size > 64) bombs.delete(bombs.values().next().value as string);
  const proj = safe(() => ball.getComponent('minecraft:projectile'));
  if (proj) {
    proj.owner = p;
    proj.shoot(V.mul(V.norm(V.add(aim, { x: 0, y: 0.03, z: 0 })), 1.7), { uncertainty: 0 });
  }
  act(p, 'throw');
  sound(p.dimension, 'spidey.thwip', from, 1, 0.7);
  return true;
}

/** Web Burst: hop up and web every enemy around you. */
export function webBurst(p: Player): boolean {
  const d = data(p);
  if (!canUseWebs(p, d)) return false;
  blossom(p, d);
  return true;
}

/** Never targets: story props and the add-on's own effect entities (damage numbers, web lines, drones, shield). */
export const NOT_TARGETS = new Set([
  'spidey:altered_spider', 'spidey:incursion_rift', 'spidey:incursion_planet', 'spidey:echo_fragment', 'spidey:meteor',
  'spidey:web_ball', 'spidey:bullet', 'spidey:symbiote', 'spidey:popup', 'spidey:web_line', 'spidey:web_shield',
  'spidey:spider_drone', 'spidey:hench_bullet', 'spidey:rocket', 'spidey:sym_aura', 'spidey:aura',
  'spidey:echo_spider', 'spidey:world_heart', 'spidey:loom', 'spidey:source',
]);

export function hostilesNear(p: Player, at: Vector3, r: number): Entity[] {
  const list = safe(() => p.dimension.getEntities({ location: at, maxDistance: r }), []) ?? [];
  return list.filter((e) => e.id !== p.id && valid(e) && !NOT_TARGETS.has(e.typeId) && isShootable(e) &&
    (safe(() => e.matches({ families: ['monster'] }), false) || isBoss(e) || e.typeId.startsWith('spidey:')));
}

function bombBurst(dim: Dimension, at: Vector3, p?: Player) {
  particle(dim, 'spidey:web_burst', at);
  particle(dim, 'spidey:wrap', at);
  sound(dim, 'spidey.web_bomb', at, 1.2, rand(0.9, 1.1));
  if (!p) return;
  for (const e of hostilesNear(p, at, 4.5)) {
    webEntity(e, 3, p);
    safe(() => e.applyDamage(3, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
  }
  addXp(p, 2);
}

function blossom(p: Player, d: PData) {
  setVelocity(p, { x: 0, y: 0.6, z: 0 });
  act(p, 'blossom');
  sound(p.dimension, 'spidey.blossom', p.location, 1, 1);
  system.runTimeout(() => {
    if (!valid(p)) return;
    const c = V.add(p.location, { x: 0, y: 1, z: 0 });
    particle(p.dimension, 'spidey:web_burst', c);
    for (const e of hostilesNear(p, c, 8 + rank(d, 'webs') * 0.2)) {
      flashPlayerLine(p, 8, ropeKind(p), () => (valid(e) ? V.add(e.location, { x: 0, y: 1, z: 0 }) : undefined));
      webEntity(e, 3, p);
      safe(() => e.applyDamage(4, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
    }
    addFocus(p, 10);
    addXp(p, 3);
  }, 7);
}

// ------------------------------------------------------------------ wall crawl & wall run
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

/** The world just stopped a swing or a flight dead: if that was a wall ahead, run up it. */
function startSurge(p: Player, s: State, going: Vector3, measured: Vector3): boolean {
  const hv = Math.hypot(going.x, going.z);
  if (hv < 0.4 || p.isSneaking || !data(p).settings.cling) return false;
  const dir = { x: going.x / hv, y: 0, z: going.z / hv };
  if (measured.x * dir.x + measured.z * dir.z > hv * 0.45) return false;
  const wall = wallDir(p, dir);
  if (!wall || V.dot(wall, dir) < 0.55) return false;
  if (s.swing) {
    s.chainOrganic = s.swing.organic;
    release(p, false);
  }
  s.flight = undefined;
  s.crawl = true;
  s.wallRun = true;
  s.surge = { dir, speed: hv, up: clamp(hv * 0.8 + Math.max(0, going.y) * 0.35, 0.55, 1.15), ticks: 0, blocked: 0, now: clamp(going.y, -1.5, 0.6) };
  pose(p, 'wall_run', 'q.is_in_water');
  s.surge.now += Math.min(0.4, s.surge.up - s.surge.now);
  setVelocity(p, { x: wall.x * 0.1, y: s.surge.now, z: wall.z * 0.1 });
  sound(p.dimension, 'spidey.whoosh', p.location, 0.6, 1.3);
  particle(p.dimension, 'spidey:hit_spark', V.add(p.location, { x: wall.x * 0.5, y: 0.4, z: wall.z * 0.5 }));
  return true;
}

/** One tick of running up a wall on momentum. False: the momentum is spent, the normal wall crawl takes over. */
function tickSurge(p: Player, s: State): boolean {
  const g = s.surge!;
  g.ticks++;
  const wall = wallDir(p, g.dir);
  if (!wall || V.dot(wall, g.dir) < 0.4) {
    // over the top: the speed you came in with is yours again
    s.surge = undefined;
    s.kicks = 0;
    stopCrawl(p, s);
    const sp = clamp(g.speed * 0.9, 0.5, 1.4);
    const v = { x: g.dir.x * sp, y: 0.46, z: g.dir.z * sp };
    drive(p, v);
    startFlight(p, s, v);
    repose(p, data(p).settings.tricks ? 'release_front' : 'fall');
    sound(p.dimension, 'spidey.whoosh', p.location, 0.6, 1);
    if (s.holding) s.chainAt = system.currentTick + 9;
    return true;
  }
  g.blocked = g.ticks > 3 && g.now > 0.3 && s.lastVel.y < 0.08 ? g.blocked + 1 : 0;
  g.up -= 0.02;
  if (g.up < 0.34 || g.blocked > 2) {
    s.surge = undefined;
    if (s.holding && s.kicks < 3) {
      // still holding the swing: kick off the wall and catch the next web instead of hanging there
      s.kicks++;
      stopCrawl(p, s);
      const v = { x: -wall.x * 0.6, y: 0.55, z: -wall.z * 0.6 };
      drive(p, v);
      startFlight(p, s, v);
      repose(p, data(p).settings.tricks ? 'release_back' : 'fall');
      sound(p.dimension, 'spidey.whoosh', p.location, 0.7, 1.2);
      s.chainAt = system.currentTick + 7;
      return true;
    }
    return false;
  }
  g.now += clamp(g.up - g.now, -0.4, 0.4);
  setVelocity(p, { x: wall.x * 0.1, y: g.now, z: wall.z * 0.1 });
  if (g.ticks % 3 === 0) sound(p.dimension, 'step.stone', p.location, 0.6, 1.2 + g.up * 0.4);
  return true;
}

function tickCrawl(p: Player, s: State, d: PData) {
  if (s.surge) {
    if (!s.crawl || p.isSneaking || p.isFlying || p.isInWater || p.isGliding) s.surge = undefined;
    else if (tickSurge(p, s)) return;
  }
  if (p.isSneaking || p.isFlying || p.isSwimming || p.isGliding || p.isInWater || safe(() => p.isClimbing)) {
    if (s.crawl) stopCrawl(p, s);
    return;
  }
  const yaw = p.getRotation().y;
  const f = yawDir(yaw);
  const wall = wallDir(p, f);
  if (!wall) {
    if (s.crawl) {
      // reached the top of the wall: vault over the edge
      stopCrawl(p, s);
      setVelocity(p, { x: f.x * 0.32, y: 0.48, z: f.z * 0.32 });
      if (d.settings.tricks) repose(p, 'release_front');
    }
    return;
  }
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const facing = V.dot(f, wall) > 0.45;
  if (!s.crawl) {
    const start = (facing && mv.y > 0.5) || (!p.isOnGround && d.settings.cling && s.airborne > 3 && !s.slam);
    if (!start) return;
    s.crawl = true;
    s.glide = false;
    // running into a wall turns into a wall-run
    const hv = Math.hypot(s.lastVel.x, s.lastVel.z);
    s.wallRun = facing && (hv > 0.2 || p.isSprinting);
  }
  const agi = rank(d, 'speed', symbiote(p, d)) / 2;
  const climb = ((s.wallRun ? 0.42 : 0.24) + (d.hormone >= 3 ? 0.06 : 0) + agi * 0.012) *
    (hasSkill(d, 'wall_sprint') ? 1.3 : 1);
  const jump = safe(() => p.inputInfo.getButtonState(InputButton.Jump)) === ButtonState.Pressed;
  let vy = 0.0;
  if (facing && mv.y > 0.3) vy = climb;
  else if (!facing && mv.y > 0.3) vy = climb * 0.8;
  else if (mv.y < -0.3) vy = -0.22;
  if (vy <= 0) s.wallRun = false;
  if (jump && facing) {
    // wall jump: kick off the wall backwards and up, with a back flip
    stopCrawl(p, s);
    setVelocity(p, { x: -wall.x * 0.65, y: 0.65, z: -wall.z * 0.65 });
    if (d.settings.tricks) repose(p, 'release_back');
    return;
  }
  const left = { x: f.z, y: 0, z: -f.x };
  const lat = V.mul(left, mv.x * 0.16);
  setVelocity(p, { x: wall.x * 0.05 + lat.x, y: vy, z: wall.z * 0.05 + lat.z });
  if (vy <= 0) effect(p, 'slow_falling', 4, 0);
  if (s.wallRun && system.currentTick % 6 === 0) sound(p.dimension, 'step.stone', p.location, 0.4, 1.4);
}

function stopCrawl(p: Player, s: State) {
  s.crawl = false;
  s.wallRun = false;
  clearPose(p);
}

// ------------------------------------------------------------------ web wings (glide) & dive slam
function startGlide(p: Player, s: State) {
  s.glide = true;
  s.crawl = false;
  const cur = s.flight?.vel ?? safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  s.flight = undefined;
  s.glideVel = { x: cur.x, y: clamp(cur.y, -0.6, 0.2), z: cur.z };
  repose(p, 'glide');
  sound(p.dimension, 'spidey.thwip', p.location, 0.6, 0.8);
  actionbar(p, '§fWEB WINGS §7(look down to dive, jump/sneak to fold)');
  s.lastAlert = system.currentTick;
}

function stopGlide(p: Player, s: State) {
  if (!s.glide) return;
  s.glide = false;
  if (!p.isOnGround) repose(p, 'fall');
}

function tickGlide(p: Player, s: State, d: PData) {
  if (p.isOnGround || p.isInWater || s.swing || s.zip || s.crawl) {
    s.glide = false;
    return;
  }
  const measured = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  if (Math.abs(measured.y) > 2.5) {
    // the engine is not following the glide (should never happen): fold the wings, never fling
    stopGlide(p, s);
    return;
  }
  const view = p.getViewDirection();
  const f = yawDir(p.getRotation().y);
  const dive = clamp(-view.y, -0.5, 0.85);
  const speed = 0.6 + rank(d, 'speed', symbiote(p, d)) * 0.01 + Math.max(0, dive) * 0.55;
  // the glide keeps its own velocity (no feedback from the measured one), so it can never run away;
  // walls still stop it because the horizontal part follows what really happened
  const g = s.glideVel;
  const hx = measured.x + (f.x * speed - measured.x) * 0.12;
  const hz = measured.z + (f.z * speed - measured.z) * 0.12;
  const wantY = -0.09 - Math.max(0, dive) * 0.5 + Math.max(0, -dive) * 0.1;
  const vy = clamp(g.y + (wantY - g.y) * 0.2, -0.6, 0.2);
  s.glideVel = { x: hx, y: vy, z: hz };
  setVelocity(p, s.glideVel);
  if (system.currentTick % 2 === 0) {
    particle(p.dimension, 'spidey:trail', handPos(p, 'r'));
    particle(p.dimension, 'spidey:trail', handPos(p, 'l'));
  }
  if (system.currentTick >= s.glideSound) {
    s.glideSound = system.currentTick + 28;
    psound(p, 'spidey.glide', 0.6, 1);
  }
}

/** Spider Strike in the air: crash down (needs some height). */
export function diveSlam(p: Player): boolean {
  const s = state(p);
  if (p.isOnGround || s.crawl || s.zip || s.slam) return false;
  const below = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
    maxDistance: 2.5, includePassableBlocks: false,
  }));
  if (below) return false;
  if (s.swing) release(p, false);
  startSlam(p, s);
  return true;
}

function startSlam(p: Player, s: State) {
  s.slam = true;
  s.glide = false;
  s.flight = undefined;
  const cur = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  setVelocity(p, { x: cur.x * 0.2, y: -2.2, z: cur.z * 0.2 });
  act(p, 'slam');
  sound(p.dimension, 'spidey.whoosh', p.location, 1, 0.7);
}

function slamImpact(p: Player, d: PData) {
  const sym = symbiote(p, d);
  const dive = hasSkill(d, 'dive_master');
  const r = (4.5 + (sym ? 1.5 : 0)) * (dive ? 1.5 : 1);
  particle(p.dimension, sym ? 'spidey:shockwave_dark' : 'spidey:shockwave', p.location);
  sound(p.dimension, 'spidey.heavy_impact', p.location, 1.2, 0.9);
  cmd(p, 'camerashake add @s 0.35 0.35 positional');
  const dmg = 4 + meleeBonus(d, sym) * 1.2 + (dive ? 4 : 0);
  for (const e of hostilesNear(p, p.location, r)) {
    const out = V.norm(V.sub(e.location, p.location));
    safe(() => e.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
    safe(() => e.applyKnockback({ x: out.x * 1.1, z: out.z * 1.1 }, 0.55));
  }
  addFocus(p, 10);
}

// ------------------------------------------------------------------ buttons (jump / sneak presses)
export function onButton(p: Player, button: InputButton, st: ButtonState) {
  const s = state(p);
  const now = system.currentTick;
  if (button === InputButton.Sneak) s.sneakSince = st === ButtonState.Pressed ? now : -1;
  if (st !== ButtonState.Pressed) return;
  const d = data(p);
  if (!d.powers) return;
  if (button === InputButton.Jump) {
    if (s.swing) {
      jumpRelease(p, s);
      return;
    }
    if (now <= s.dodgeUntil && !s.swing) {
      perfectDodge(p, s, d);
      return;
    }
    // crouch for a moment, then jump: a super-powered leap
    if (p.isOnGround && s.sneakSince >= 0 && now - s.sneakSince >= 12 && !s.crawl) {
      superLeap(p, s, d);
      return;
    }
    if (s.swing || s.zip || s.crawl || p.isOnGround || p.isInWater) return;
    if (s.glide) stopGlide(p, s);
    else if (s.airborne >= 5) startGlide(p, s);
    return;
  }
  if (button === InputButton.Sneak) {
    // double-tap sneak on the ground: a quick dodge (the way you move, or backwards)
    const tap = s.lastSneakTap;
    s.lastSneakTap = now;
    if (now - tap <= 7 && p.isOnGround && !s.swing && !s.crawl && !s.zip && now >= s.dashReady) {
      s.lastSneakTap = -100;
      manualDodge(p, s, d);
      return;
    }
    if (s.swing) {
      release(p, false);
      return;
    }
    if (s.glide) {
      stopGlide(p, s);
      return;
    }
    if (!p.isOnGround && !s.crawl && !s.zip && !s.slam && s.airborne >= 6) {
      const below = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
        maxDistance: 3, includePassableBlocks: false,
      }));
      if (!below) startSlam(p, s);
    }
  }
}

/**
 * Jump while swinging: let go with a launch. Timed as you climb the far side of the arc (the top of
 * the swing) it's a Perfect Release: the biggest boost, a trick and a little XP. Still holding USE,
 * the next web fires on its own.
 */
function jumpRelease(p: Player, s: State) {
  const sw = s.swing!;
  if (!sw.engaged || sw.ticks < 6) return;
  const pos = V.add(p.location, { x: 0, y: 1, z: 0 });
  const off = V.sub(pos, sw.anchor);
  const dist = V.len(off) || 1;
  const cosA = (sw.anchor.y - pos.y) / dist;
  const farSide = off.x * sw.vel.x + off.z * sw.vel.z > 0;
  const perfect = sw.rising && farSide && cosA < 0.93 && cosA > 0.2;
  release(p, true, true, perfect ? 'perfect' : 'boost');
}

function superLeap(p: Player, s: State, d: PData) {
  s.sneakSince = -1;
  const sym = symbiote(p, d);
  const f = yawDir(p.getRotation().y);
  const power = 1.15 + rank(d, 'strength', sym) * 0.0125 + rank(d, 'speed', sym) * 0.01;
  system.runTimeout(() => {
    if (!valid(p)) return;
    setVelocity(p, { x: f.x * 0.55, y: power, z: f.z * 0.55 });
    particle(p.dimension, sym ? 'spidey:shockwave_dark' : 'spidey:shockwave', p.location);
    sound(p.dimension, 'spidey.whoosh', p.location, 0.9, 0.8);
    repose(p, d.settings.tricks ? 'release_spin' : 'release_front');
  }, 1);
}

/**
 * A real dodge: a fast, low dash of about 4-5 blocks (re-pushed for a few ticks so ground friction
 * can't eat it), safe from hits while it lasts, with an afterimage trail. `dir` is flat.
 * The flip matches the direction: backflip, cartwheel to either side, or a forward roll.
 */
export function dodgeDash(p: Player, dir: Vector3, power = 1.0, iframes = 12) {
  const s = state(p);
  const d = data(p);
  const flat = V.norm({ x: dir.x, y: 0, z: dir.z });
  const sym = symbiote(p, d);
  const speed = (1.05 + rank(d, 'speed', sym) * 0.008) * power;
  const yaw = p.getRotation().y;
  const f = yawDir(yaw);
  const right = rightOf(yaw);
  const fwd = V.dot(flat, f);
  const side = V.dot(flat, right);
  const anim = Math.abs(fwd) >= Math.abs(side) ? (fwd < 0 ? 'dodge_back' : 'dodge_roll') : (side > 0 ? 'dodge_r' : 'dodge_l');
  s.invulnUntil = Math.max(s.invulnUntil, system.currentTick + iframes);
  s.dashReady = system.currentTick + 10;
  act(p, anim);
  sound(p.dimension, 'spidey.dodge', p.location, 1, rand(0.95, 1.1));
  sound(p.dimension, 'spidey.whoosh', p.location, 0.7, rand(1.2, 1.4));
  const trail = sym ? 'spidey:hit_spark_dark' : 'spidey:trail';
  const curve = [1, 1, 0.9, 0.72, 0.5];
  for (let i = 0; i < curve.length; i++) {
    system.runTimeout(() => {
      if (!valid(p)) return;
      const k = curve[i];
      const cur = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
      // a small hop first: in the air friction is far lower, so the dash carries
      setVelocity(p, { x: flat.x * speed * k, y: i === 0 ? 0.22 : Math.max(-0.3, Math.min(cur.y, 0.1)), z: flat.z * speed * k });
      particle(p.dimension, trail, V.add(p.location, { x: 0, y: 1.0, z: 0 }));
      particle(p.dimension, 'spidey:smoke', V.add(p.location, { x: 0, y: 0.1, z: 0 }));
    }, i);
  }
}

/** A perfect dodge makes the attackers stumble, like a moment of slow motion. */
function slowNear(p: Player, at: Vector3) {
  for (const e of hostilesNear(p, at, 5)) {
    effect(e, 'slowness', 30, 3, false);
    particle(e.dimension, 'spidey:sense', V.add(e.location, { x: 0, y: 1.8, z: 0 }));
  }
}

function manualDodge(p: Player, s: State, d: PData) {
  const yaw = p.getRotation().y;
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const f = yawDir(yaw);
  const r = rightOf(yaw);
  // input x is +left on Bedrock's movement vector; no input = hop backwards out of trouble
  let dir = V.add(V.mul(f, mv.y), V.mul(r, -mv.x));
  if (V.len(dir) < 0.2) dir = V.mul(f, -1);
  // inside a spider-sense window this is a perfect dodge
  if (system.currentTick <= s.dodgeUntil) {
    perfectDodge(p, s, d, dir);
    return;
  }
  dodgeDash(p, dir, 1.0, 10);
  d.stats.dodges++;
  save(p);
}

function perfectDodge(p: Player, s: State, d: PData, want?: Vector3) {
  s.dodgeUntil = -1;
  const from = s.dodgeFrom ?? V.add(p.location, V.mul(yawDir(p.getRotation().y), 3));
  const away = V.norm({ x: p.location.x - from.x, y: 0, z: p.location.z - from.z });
  const side = Math.random() < 0.5 ? 1 : -1;
  const perp = { x: -away.z * side, y: 0, z: away.x * side };
  const dir = want ?? V.norm(V.add(V.mul(perp, 0.8), V.mul(away, 0.5)));
  dodgeDash(p, dir, 1.15, 16);
  slowNear(p, from);
  actionbar(p, '§b§lPERFECT DODGE §r§7- hit back now to §6COUNTER');
  s.counterUntil = system.currentTick + 40;
  s.lastAlert = system.currentTick;
  d.stats.dodges++;
  addFocus(p, 20);
  addXp(p, 5);
  save(p);
}

// ------------------------------------------------------------------ spider-sense
const THREAT_PROJECTILES = new Set([
  'minecraft:arrow', 'minecraft:small_fireball', 'minecraft:fireball', 'minecraft:thrown_trident',
  'minecraft:wither_skull', 'minecraft:wither_skull_dangerous', 'minecraft:shulker_bullet', 'minecraft:llama_spit',
  'minecraft:breeze_wind_charge_projectile', 'spidey:bullet', 'spidey:hench_bullet', 'spidey:rocket', 'minecraft:splash_potion',
]);

/** A short name for an enemy in the sidebar: its name tag, else its type id turned into words. */
export function foeName(e: Entity): string {
  const tag = safe(() => e.nameTag, '') ?? '';
  const clean = tag.replace(/§./g, '').split('\n')[0].trim();
  if (clean) return clean.length > 14 ? clean.slice(0, 13) + '.' : clean;
  const id = e.typeId.split(':')[1] ?? e.typeId;
  const name = id.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return name.length > 14 ? name.slice(0, 13) + '.' : name;
}

export function direction(p: Player, at: Vector3): string {
  const to = V.sub(at, p.location);
  const ang = (Math.atan2(-to.x, to.z) * 180 / Math.PI - p.getRotation().y + 540) % 360 - 180;
  return Math.abs(ang) < 35 ? '▲ AHEAD' : Math.abs(ang) > 145 ? '▼ BEHIND' : ang > 0 ? '▶ RIGHT' : '◀ LEFT';
}

function tickSense(p: Player, s: State, d: PData) {
  if (!d.settings.sense) return;
  const now = system.currentTick;
  const sym = symbiote(p, d);
  const sr = rank(d, 'sense', sym) / 2;
  const radius = senseRange(d, sym) + (d.hormone >= 2 ? 4 : 0);
  const near = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: radius }), []) ?? [];
  let danger: Entity | undefined;
  let projectile = false;
  const hostiles: Entity[] = [];
  for (const e of near) {
    if (e.id === p.id || !valid(e)) continue;
    if (THREAT_PROJECTILES.has(e.typeId)) {
      const v = safe(() => e.getVelocity(), V.zero()) ?? V.zero();
      const to = V.norm(V.sub(p.location, e.location));
      if (V.len(v) > 0.2 && V.dot(V.norm(v), to) > 0.75) {
        danger = e;
        projectile = true;
      }
      continue;
    }
    const hostile = safe(() => e.matches({ families: ['monster'] }), false) || isBoss(e);
    if (!hostile || safe(() => e.matches({ families: ['inanimate'] }), false)) continue;
    hostiles.push(e);
    if (!danger && V.dist(e.location, p.location) < 3.6) {
      const look = safe(() => e.getViewDirection(), V.zero()) ?? V.zero();
      const to = V.norm(V.sub(p.location, e.location));
      if (V.dot(look, to) > 0.6) danger = e;
    }
  }
  // enemy markers (visible to you only)
  if ((sr >= 3 || sym) && now >= s.markTick) {
    s.markTick = now + 8;
    for (const e of hostiles) safe(() => p.spawnParticle('spidey:sense_mark', V.add(e.location, { x: 0, y: 2.4, z: 0 })));
  }
  if (!danger || s.senseCooldown > now) return;
  s.senseCooldown = now + (projectile ? 16 : 26);
  s.dodgeUntil = now + 10 + (sr >= 5 ? 6 : 0) + (sym ? 2 : 0);
  s.dodgeFrom = danger.location;
  particle(p.dimension, 'spidey:sense_danger', V.add(p.getHeadLocation(), { x: 0, y: 0.25, z: 0 }));
  psound(p, 'spidey.sense', 0.8, rand(0.95, 1.1));
  // a quick red flash for the big threats (shots, bosses): the tingle you can't miss
  if (projectile || isBoss(danger)) {
    safe(() => p.camera.fade({ fadeColor: { red: 0.55, green: 0.02, blue: 0.02 }, fadeTime: { fadeInTime: 0.04, holdTime: 0, fadeOutTime: 0.22 } }));
  }
  const dist = Math.round(V.dist(danger.location, p.location));
  actionbar(p, `§c§l⚠ ${direction(p, danger.location)} §r§f- JUMP!`);
  s.threats = [{ name: foeName(danger), dist, dir: direction(p, danger.location) }];
  s.threatUntil = now + 100;
  s.lastAlert = now;
}

/**
 * Spider-Sense ability: a pulse that shows every enemy around you (markers, direction, distance) and
 * slows them for a moment, like the world going into slow motion. Opens a dodge window too.
 */
export function sensePulse(p: Player) {
  const d = data(p);
  if (!d.powers) return;
  const s = state(p);
  const now = system.currentTick;
  if (now < s.pulseReady) {
    actionbar(p, `§6Spider-sense recharging: §f${Math.ceil((s.pulseReady - now) / 20)}s`);
    return;
  }
  const sym = symbiote(p, d);
  const sr = rank(d, 'sense', sym);
  s.pulseReady = now + Math.max(80, 200 - sr * 6);
  const radius = senseRange(d, sym) * 1.8 + 6;
  const foes = hostilesNear(p, p.location, radius).sort((a, b) => V.dist(a.location, p.location) - V.dist(b.location, p.location));
  safe(() => p.camera.fade({ fadeColor: { red: 0.6, green: 0.05, blue: 0.02 }, fadeTime: { fadeInTime: 0.06, holdTime: 0.04, fadeOutTime: 0.5 } }));
  psound(p, 'spidey.sense', 1, 0.75);
  psound(p, 'spidey.heartbeat', 0.8, 1);
  particle(p.dimension, 'spidey:sense_danger', V.add(p.getHeadLocation(), { x: 0, y: 0.25, z: 0 }));
  act(p, 'thwip_both');
  const slowTicks = 50 + sr * 4;
  for (const e of foes) {
    const top = V.add(e.location, { x: 0, y: 2.4, z: 0 });
    safe(() => p.spawnParticle('spidey:sense_mark', top));
    safe(() => e.addEffect('slowness', slowTicks, { amplifier: sr >= 10 ? 4 : 3, showParticles: false }));
    safe(() => e.addEffect('weakness', slowTicks, { amplifier: 0, showParticles: false }));
  }
  // keep the markers up for a few seconds
  for (let k = 1; k <= 6; k++) {
    system.runTimeout(() => {
      if (!valid(p)) return;
      for (const e of foes) if (valid(e)) safe(() => p.spawnParticle('spidey:sense_mark', V.add(e.location, { x: 0, y: 2.4, z: 0 })));
    }, k * 10);
  }
  s.dodgeUntil = now + 30;
  s.lastAlert = now;
  addFocus(p, 5);
  if (!foes.length) {
    s.threats = [];
    s.threatUntil = now + 100;
    actionbar(p, '§6§lSPIDER-SENSE §r§7All quiet');
    return;
  }
  s.threats = foes.slice(0, 4).map((e) => ({
    name: foeName(e), dist: Math.round(V.dist(e.location, p.location)), dir: direction(p, e.location),
  }));
  s.threatUntil = now + 200;
  actionbar(p, `§c§l⚠ ${foes.length} ENEM${foes.length === 1 ? 'Y' : 'IES'} §r§7slowed`);
  addXp(p, 1);
}

/**
 * A powered player is about to be hurt. Decided before the damage lands, so a hit that would have
 * killed you can still be dodged or softened: returns the damage that gets through (0 = none).
 * This runs in a read-only moment: everything it shows or moves waits for the next tick.
 */
export function filterHurt(p: Player, cause: string, amount: number, attacker?: Entity): number {
  const d = data(p);
  if (!d.powers) return amount;
  const s = state(p);
  if (cause === 'fall') return 0;
  if (system.currentTick <= s.invulnUntil) return 0;
  // the bites that start the story always land
  if (attacker?.typeId === 'spidey:altered_spider' || attacker?.typeId === 'spidey:symbiote') return amount;
  const sym = symbiote(p, d);
  const melee = cause === 'entityAttack' && !!attacker;
  if (cause === 'projectile' || melee) {
    const suit = SUIT_BY_ID[worn(p).full ?? ''];
    const reflex = hasMod(d, 'reflex') ? 0.15 : 0;
    const chance = (cause === 'projectile'
      ? Math.min(0.9, (suit?.dodge ?? 0.3) + rank(d, 'sense', sym) * 0.02 + (d.hormone >= 3 ? 0.1 : 0))
      : autoDodge(d, sym)) + reflex;
    if (Math.random() < chance) {
      // dash out sideways from whatever hit you (or from where you face)
      const src = (attacker && safe(() => attacker.location)) || V.add(p.location, yawDir(p.getRotation().y));
      const away = V.norm({ x: p.location.x - src.x, y: 0, z: p.location.z - src.z });
      const sgn = Math.random() < 0.5 ? 1 : -1;
      const dir = V.norm(V.add({ x: -away.z * sgn, y: 0, z: away.x * sgn }, V.mul(away, 0.6)));
      s.invulnUntil = system.currentTick + 4;
      system.run(() => {
        if (!valid(p)) return;
        dodgeDash(p, dir, 0.9, 10);
        actionbar(p, '§b§lDODGED! §r§7Spider-sense saved you.');
      });
      s.lastAlert = system.currentTick;
      d.stats.dodges++;
      save(p);
      return 0;
    }
  }
  // Durability (and the symbiote hardening on impact) take part of every hit
  let cut = damageReduction(d, sym);
  if (hasMod(d, 'shock') && (cause === 'projectile' || cause.includes('xplosion'))) cut = Math.min(0.85, cut + 0.4);
  if (cause.includes('xplosion') && worn(p).full === 'doombreaker') cut = Math.min(0.9, cut + (1 - cut) * 0.5);
  return amount * (1 - cut);
}

// ------------------------------------------------------------------ landing
function tickLanding(p: Player, s: State, d: PData) {
  const v = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  if (!p.isOnGround) {
    s.airborne++;
    s.fallSpeed = Math.min(s.fallSpeed, v.y);
    if (v.y < -0.75 && !s.swing && !s.zip && !s.slam && !s.flight) {
      // soften the landing when the ground is close
      const below = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
        maxDistance: 4, includePassableBlocks: false,
      }));
      if (below) effect(p, 'slow_falling', 6, 0);
    }
  } else {
    if (s.slam) {
      s.slam = false;
      slamImpact(p, d);
      repose(p, 'land_hero', '!q.is_on_ground');
    } else if (s.airborne > 12 && s.fallSpeed < -0.9) {
      const hs = Math.hypot(s.lastVel.x, s.lastVel.z);
      if (hs > 0.42) {
        repose(p, 'land_roll', '!q.is_on_ground');
        sound(p.dimension, 'spidey.whoosh', p.location, 0.5, 1.4);
      } else {
        repose(p, 'land_hero', '!q.is_on_ground');
        particle(p.dimension, 'spidey:shockwave', p.location);
        sound(p.dimension, 'spidey.rumble', p.location, 0.35, 1.6);
        for (const e of hostilesNear(p, p.location, 3.5)) {
          safe(() => e.applyDamage(4, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
        }
      }
    }
    s.airborne = 0;
    s.fallSpeed = 0;
    if (!s.swing) s.chain = 0;
    s.kicks = 0;
  }
  s.lastVel = v;
}

/**
 * Moving fast through the air: wind streaks rush past the camera and the wind picks up, both
 * stronger the faster you go.
 */
function tickSpeedFx(p: Player, s: State) {
  const v = s.lastVel;
  const speed = V.len(v);
  if (p.isOnGround || speed < 0.85 || !(s.swing || s.zip || s.airborne > 4)) return;
  const dir = V.mul(v, 1 / speed);
  const head = p.getHeadLocation();
  const up = Math.abs(dir.y) > 0.95 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const right = V.norm(V.cross(dir, up));
  const upv = V.cross(right, dir);
  const n = speed > 1.45 ? 3 : speed > 1.1 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const ang = rand(0, Math.PI * 2);
    const r = rand(1.0, 2.0);
    const off = V.add(V.mul(right, Math.cos(ang) * r), V.mul(upv, Math.sin(ang) * r * 0.75));
    const a = V.add(head, V.add(off, V.mul(dir, rand(1.5, 3.5))));
    particleVars(p.dimension, 'spidey:wind', a, { d: V.mul(dir, -1), speed: 6 + speed * 8 });
  }
  const now = system.currentTick;
  if (now >= s.windAt) {
    s.windAt = now + 16;
    sound(p.dimension, 'spidey.glide', p.location, clamp((speed - 0.7) * 0.5, 0.15, 0.7), 0.8 + speed * 0.2);
  }
}

/** For the HUD: how fast you're moving (blocks a second) and how many webs in a row. */
export function moveInfo(p: Player): { speed: number; chain: number } {
  const s = state(p);
  return { speed: Math.round(V.len(s.lastVel) * 20), chain: s.chain };
}

// where the game has its own way of moving: swimming, riding, elytra, sleeping
const MOVE_STOP = 'q.is_in_water || q.is_riding || q.is_gliding || q.is_sleeping';

/** Can the spider's own walk, run and jump play right now? */
function canMove(p: Player, d: PData): boolean {
  return d.settings.moves && !p.isInWater && !p.isSwimming && !p.isGliding && !p.isSleeping && !p.isFlying && !p.isClimbing &&
    !safe(() => p.getComponent('minecraft:riding')?.entityRidingOn);
}

/** On the ground: walk or run. The step cycle lives in the animation, so this only has to pick one. */
function updateGait(p: Player, s: State, d: PData) {
  const name = poseName(p);
  if (!canMove(p, d)) {
    if (name) clearPose(p);
    return;
  }
  s.gait = p.isSprinting ? Math.min(5, Math.max(0, s.gait) + 1) : Math.max(-5, Math.min(0, s.gait) - 1);
  let want = isMove(name) && (name === 'run' || name === 'walk') ? name : p.isSprinting ? 'run' : 'walk';
  if (s.gait >= 2) want = 'run';
  else if (s.gait <= -4) want = 'walk';
  if (name !== want) pose(p, want, MOVE_STOP, 0.2);
  // now and then, while standing still, send it again: players who just came near see it too
  else if (poseAge(p) > 300 && Math.hypot(s.lastVel.x, s.lastVel.z) < 0.01) repose(p, want, MOVE_STOP, 0.2);
}

/** Leaving the ground with a jump: a leap when running, a hop with one knee up otherwise. */
function updateJump(p: Player, s: State, d: PData) {
  const name = poseName(p);
  const landing = name?.startsWith('land_') && poseAge(p) > 8;
  if (name && name !== 'walk' && name !== 'run' && name !== 'stance' && !landing) return;
  if (s.airborne > 6 || s.lastVel.y < 0.2 || !canMove(p, d)) return;
  const fast = p.isSprinting && Math.hypot(s.lastVel.x, s.lastVel.z) > 0.18;
  if (s.lead === 'r') pose(p, fast ? 'leap_r' : 'jump_r', AIR_ONLY, 0.2);
  else pose(p, fast ? 'leap_l' : 'jump_l', AIR_ONLY, 0.2);
  s.lead = s.lead === 'r' ? 'l' : 'r';
}

const AIR_ONLY = 'q.is_on_ground || q.is_in_water || q.is_riding || q.is_gliding';

function updatePose(p: Player, s: State, d: PData) {
  if (s.swing || s.zip) return;
  if (s.glide) {
    pose(p, 'glide');
    return;
  }
  if (s.crawl) {
    pose(p, s.wallRun ? 'wall_run' : 'crawl', 'q.is_in_water');
    return;
  }
  const name = poseName(p);
  if (!p.isOnGround) {
    if (name?.startsWith('release_') && poseAge(p) < 18) return;
    if (name?.startsWith('reach_') && poseAge(p) < 12) return;
    if (s.flight?.dive) {
      pose(p, 'dive');
      return;
    }
    const vy = s.lastVel.y;
    if (s.airborne > 8 && vy < -0.45 && name !== 'fall' && !p.isFlying && !p.isGliding) pose(p, 'fall');
    else updateJump(p, s, d);
    return;
  }
  if (name?.startsWith('land_')) {
    landed(p);
    return;
  }
  if (wantsStance(p, s)) {
    if (name !== 'stance') pose(p, 'stance', '!q.is_on_ground || q.is_in_water', 0.3);
    return;
  }
  updateGait(p, s, d);
}

/** Fighting stance: holding Spider Strike with an enemy close by (checked twice a second). */
function wantsStance(p: Player, s: State): boolean {
  if (system.currentTick % 10 !== 0) return poseName(p) === 'stance';
  const held = safe(() => p.getComponent('minecraft:inventory')?.container?.getItem(p.selectedSlotIndex)?.typeId);
  s.stance = held === 'spidey:ab_strike' && hostilesNear(p, p.location, 10).length > 0;
  return s.stance;
}

export function tickPowers(p: Player) {
  const d = data(p);
  const s = state(p);
  if (s.swing) tickSwing(p, s, d);
  else if (s.zip) tickZip(p, s, d);
  else if (s.flight) tickFlight(p, s);
  if (!s.swing && !s.zip && ropes.has(p.id)) clearRope(p);
  if (!d.powers) {
    if (isMove(poseName(p))) clearPose(p);
    return;
  }
  if (s.chainAt && system.currentTick >= s.chainAt) {
    s.chainAt = 0;
    const held = safe(() => p.getComponent('minecraft:inventory')?.container?.getItem(p.selectedSlotIndex)?.typeId);
    if (!held || !WEB_TOOLS.includes(held)) s.holding = false;
    if (s.holding && !s.swing && !s.zip && !p.isOnGround && !p.isInWater) attach(p, s.chainOrganic, d, true);
  }
  if (!s.swing && !s.zip && !s.glide) tickCrawl(p, s, d);
  if (s.glide) tickGlide(p, s, d);
  tickLanding(p, s, d);
  tickSpeedFx(p, s);
  updatePose(p, s, d);
  if (system.currentTick % 4 === 0) tickSense(p, s, d);
  if (s.focus > 0 && system.currentTick % 40 === 0) s.focus = Math.max(0, s.focus - 1);
}
