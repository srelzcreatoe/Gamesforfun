// @ts-nocheck
import * as __dw from "../../../link/shared.js";
/**
 * The persistent stalker. Once a player has spent a little time underground the Shaftbreaker arrives
 * somewhere out of sight and stays: it shadows the player through the real cave, keeps to the dark,
 * makes itself heard, and is occasionally caught looking. The director's scripted beats (encounters)
 * borrow this same creature and hand it back afterwards.
 */
import { world } from '@minecraft/server';
import { now, sec, mins, rand, randi, chance, pick, dist, valid, safe, worldTicks, OVERWORLD, clamp } from '../core/util.js';
import { config, freqMul, prefs } from '../core/config.js';
import { WalkMap, findSpot, isUnderground, BlockCache } from '../world/space.js';
import { creature, spawnCreature, seenByAnyone, SPEED } from './creature.js';
import { noteSighting } from './memory.js';
import { ws } from './worldstate.js';
import { playAt, setDanger, startMusic, stopMusic, currentMusic, isPreviewing } from '../audio.js';
import { inAnyonesView } from './encounters/common.js';
import { log } from '../core/log.js';
import { whisper, startEyes, mindGame } from '../scare.js';

const B = {
  targetId: null, map: null, mapT: -1e9, mapJob: null, mapFor: null,
  nextMove: 0, nextCue: 0, withdrawSince: 0, nextArrival: 0, caughtUntil: 0, retreatAt: 0,
  lastSeenTick: -1e9, arrivedAt: 0, shyUntil: 0, lastSightNote: -1e9, nextReplan: 0, closeSince: 0, lastSpike: -1e9, mapOutside: false,
  /** @type {Record<string, {since:number}>} */
  music: {},
};
let api = null;

/** @param {{pstate:Function, running:Function, onArrive:Function, provoke:Function}} deps */
export function initBrain(deps) { api = deps; }
export const brainState = () => B;

function peaceful() {
  try { return String(world.getDifficulty()).toLowerCase() === 'peaceful'; } catch { return false; }
}

/** may the creature be around this player right now? */
export function presenceEligible(p, manual = false) {
  const cfg = config();
  if (!cfg.enabled || !valid(p) || p.dimension.id !== OVERWORLD) return false;
  let gm = 'survival';
  try { gm = String(p.getGameMode()).toLowerCase(); } catch { /* ignore */ }
  if (gm === 'spectator') return false;
  if (gm === 'creative' && !cfg.creativeEncounters && !manual) return false;
  if (manual) return true;
  if (!cfg.naturalEncounters || peaceful() || worldTicks() < ws().defeatedUntil) return false;
  const s = api.pstate(p);
  if (now() < s.graceUntil) return false;
  return s.underground || s.night || cfg.surfaceMode;
}

function target() {
  const id = B.targetId;
  if (!id) return null;
  const p = __dw.players("shaftbreaker").find((q) => q.id === id);
  return p && valid(p) ? p : null;
}
export const brainTarget = target;

/** a spot near the player that nobody can see, from the brain's current walk map */
export function hiddenSpot(p, minD, maxD, preferBehind = false) {
  const m = B.map;
  if (!m || B.mapFor !== p.id) return null;
  const dim = p.dimension;
  const dark = api && api.pstate(p).underground ? 8 : undefined;          // on the surface at night: out of sight is enough
  const base = { minDist: minD, maxDist: maxD, los: false, maxLight: dark, crawl: false, maxChecks: 90, test: (n, c) => !inAnyonesView(dim, c) };
  const s = (preferBehind && findSpot(m, p, { ...base, minAngle: 100 })) || findSpot(m, p, base);
  return s ? s.pos : null;
}

// ------------------------------------------------------------------ every 40 ticks
export function brainTick() {
  const c = creature();
  if (c && c.defeated) return;
  const players = __dw.players("shaftbreaker");
  const manual = !!(c && c.manual);
  let t = target();
  if (!t || !presenceEligible(t, manual)) {
    t = null;
    if (c) {
      let best = null; let bd = manual ? 96 : 120;
      for (const p of players) { if (!presenceEligible(p, manual)) continue; const d = dist(p.location, c.loc); if (d < bd) { bd = d; best = p; } }
      t = best;
    } else {
      // it chooses the weakest: hurt, alone, longest in its dark
      let best = null; let bt = -1e9;
      for (const p of players) {
        if (!presenceEligible(p)) continue;
        const s = api.pstate(p);
        let hp = 1; try { const h = p.getComponent('minecraft:health'); hp = h ? h.currentValue / h.effectiveMax : 1; } catch { /* ignore */ }
        const score = s.ugTicks / 1200 + (1 - hp) * 4 + (s.isolated ? 3 : 0) + (s.hollows ? 1 : 0);
        if (score > bt) { bt = score; best = p; }
      }
      t = best;
    }
  }
  B.targetId = t ? t.id : null;
  if (!c) {
    if (!t || api.running() || now() < B.nextArrival) return;
    const s = api.pstate(t);
    if (!s.arrivalDelay) s.arrivalDelay = sec(rand(50, 95) * freqMul());
    if (s.ugTicks < s.arrivalDelay) return;
    if (B.map && B.mapFor === t.id && now() - B.mapT < sec(8)) arrive(t);
    return;
  }
  if (!t) {
    if (!B.withdrawSince) B.withdrawSince = now();
    if (now() - B.withdrawSince > sec(30) && !seenByAnyone(c) && !api.running()) {
      log('basic', 'withdrew: nobody left to stalk');
      c.despawn();
      B.nextArrival = now() + mins(rand(1.5, 3));
    }
    return;
  }
  B.withdrawSince = 0;
  c.relocator = () => hiddenSpot(t, 20, 38, true);
  // in its home it heals
  if (api.pstate(t).hollows) safe('homeHeal', () => { const h = /** @type {any} */ (c.e.getComponent('minecraft:health')); if (h && h.currentValue < h.effectiveMax) h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + 9)); });
}

function arrive(p) {
  const pos = hiddenSpot(p, 18, 40, true) || hiddenSpot(p, 14, 44);
  if (!pos) { B.nextArrival = now() + sec(20); return; }
  const c = spawnCreature(p.dimension, pos, { phase: 'stalking', eyes: 0.7 });
  if (!c) { B.nextArrival = now() + sec(30); return; }
  c.relocator = () => hiddenSpot(p, 20, 38, true);
  B.arrivedAt = now(); B.nextMove = now() + sec(rand(3, 8)); B.nextCue = now() + sec(rand(6, 14));
  const s = api.pstate(p);
  s.firstContactAt = Math.max(s.firstContactAt, now() + mins(rand(1.5, 3.5) * freqMul()));
  s.nextMajor = Math.max(s.nextMajor, s.firstContactAt);
  if (chance(0.6)) playAt(p.dimension, pick(['shaftbreaker.knock', 'shaftbreaker.call', 'shaftbreaker.distant_impact']), pos, 0.8, rand(0.85, 1.0));
  log('basic', `arrived near ${p.name} (${Math.round(dist(pos, p.location))} blocks away, unseen)`);
  api.onArrive(p);
}

/** a standable surface cell outside around a player shut inside a building (night stalking) */
function outsideOrigin(p) {
  const dim = p.dimension;
  const c = new BlockCache(dim);
  for (let i = 0; i < 28; i++) {
    const a = rand(0, Math.PI * 2), r = rand(7, 20);
    const x = Math.floor(p.location.x + Math.cos(a) * r), z = Math.floor(p.location.z + Math.sin(a) * r);
    const top = safe('top', () => dim.getTopmostBlock({ x, z }), null);
    if (!top) continue;
    const id = top.typeId;
    if (id.endsWith('leaves') || id.endsWith('_log') || id.includes('glass') || id.includes('planks')) continue;
    const y = top.location.y + 1;
    if (Math.abs(y - p.location.y) > 8) continue;
    if (c.standable(x, y, z)) return { x: x + 0.5, y, z: z + 0.5 };
  }
  return null;
}

// ------------------------------------------------------------------ every tick: keep a fresh walk map around the target
export function brainFast() {
  const p = target();
  if (!p) return;
  if (!B.mapJob && now() - B.mapT > sec(5)) B.mapJob = { m: new WalkMap(p.dimension, p.location, { maxNodes: 1300, maxDist: 46 }), id: p.id, outside: false };
  if (B.mapJob) {
    B.mapJob.m.step(110);
    if (B.mapJob.m.done) {
      // shut in (a house at night): the creature works from the ground outside instead
      if (!B.mapJob.outside && B.mapJob.m.nodes.size < 90 && !api.pstate(p).underground) {
        const o = outsideOrigin(p);
        if (o) { B.mapJob = { m: new WalkMap(p.dimension, o, { maxNodes: 1300, maxDist: 40 }), id: p.id, outside: true }; return; }
      }
      B.map = B.mapJob.m; B.mapFor = B.mapJob.id; B.mapT = now(); B.mapOutside = B.mapJob.outside; B.mapJob = null;
    }
  }
}

// ------------------------------------------------------------------ every 5 ticks while no scripted beat runs
export function lurkTick() {
  const c = creature();
  const p = target();
  if (c && !p && !c.defeated && !api.running()) { __sbExposedTick(c); return; }   // (1.8.0)
  if (!c || !p || c.defeated || api.running()) return;
  const s = api.pstate(p);
  const d = dist(c.loc, p.location);
  const seen = seenByAnyone(c);
  if (seen && d < 12) { if (!B.staredAt) B.staredAt = now(); } else B.staredAt = 0;
  const stared = B.staredAt && now() - B.staredAt > sec(3.5);
  if ((d < 4.2 || stared) && now() >= (B.closeReactAt || 0)) {
    B.closeReactAt = now() + sec(6); B.staredAt = 0;
    const s0 = api.pstate(p);
    const attack = !config().harmless && api.rage && chance(Math.min(0.9, (stared ? 0.5 : 0.6) + (s0.provocation || 0) / 200 + (s0.state === 'provoked' ? 0.15 : 0)));
    c.halt(); c.face(p.getHeadLocation());
    __dw.note('shaftbreaker', { what: 'close', how: attack ? 'rage' : 'vanish', why: stared ? 'stare' : 'close', d: Math.round(d * 10) / 10, player: p.name });
    if (attack) { api.provoke(p, 20, stared ? 'held its stare' : 'right up against it'); playAt(c.dim, 'shaftbreaker.screech', { x: c.loc.x, y: c.loc.y + 2, z: c.loc.z }, 1, rand(0.8, 0.95)); api.rage(p, stared ? 'stare' : 'too close'); return; }
    playAt(c.dim, 'shaftbreaker.jumpscare', { x: c.loc.x, y: c.loc.y + 2, z: c.loc.z }, 1, rand(0.9, 1.05));
    setDanger(p, 0.9); c.vanish(false); B.shyUntil = now() + sec(40); return;
  }
  if (seen) {
    B.lastSeenTick = now();
    if (!c.act && now() > B.caughtUntil) {                  // caught lurking: it freezes, then slips away
      B.caughtUntil = now() + sec(rand(16, 28));
      B.shyUntil = now() + sec(60);                          // keeps a wider berth for a while
      if (now() - (B.lastSightNote || -1e9) > mins(2)) { B.lastSightNote = now(); noteSighting(p); api.provoke(p, 2, 'caught it lurking'); }
      c.halt(); c.face(p.getHeadLocation()); c.setPhase('watching');
      if (chance(0.35)) c.setAct(pick([1, 2, 40]));          // twitch / head tilt / stare
      B.retreatAt = now() + sec(rand(1.0, 2.6));
      if (d < 24 && now() - (B.lastSpike || -1e9) > sec(45)) { B.lastSpike = now(); setDanger(p, d < 14 ? 0.7 : 0.55); }
    }
    if (B.retreatAt && now() >= B.retreatAt) {
      B.retreatAt = 0;
      const spot = hiddenSpot(p, Math.max(18, d + 6), 42);
      if (spot) { c.clearAct(); c.setPhase('stalking'); c.moveTo(spot, SPEED.fast); }
    }
    return;
  }
  B.retreatAt = 0;
  const shy = now() < (B.shyUntil || 0) ? 10 : 0;
  const band = s.state === 'provoked' ? [12 + shy, 26 + shy] : s.state === 'observing' ? [16 + shy, 30 + shy] : [22 + shy, 38 + shy];
  const hidden = !inAnyonesView(c.dim, c.loc);                // stricter than 'seen': nobody even faces it
  if (c.moving && c.stuck && hidden) {                                  // never let it get wedged: unseen, it simply moves on
    const spot = hiddenSpot(p, band[0], band[1]);
    if (spot) safe('unstick', () => c.e.teleport(spot, { keepVelocity: false }));
    c.stop(); c.stuckTicks = 0;
  }
  if (d < 10) { if (!B.closeSince) B.closeSince = now(); } else B.closeSince = 0;
  if (B.closeSince && now() - B.closeSince > sec(2.5) && hidden) {         // cornered at close range, unseen: it is simply gone
    const spot = hiddenSpot(p, band[0], band[1], true);
    if (spot) {
      playAt(c.dim, 'shaftbreaker.scrape', { x: c.loc.x, y: c.loc.y + 1, z: c.loc.z }, 0.5, rand(0.9, 1.05));
      safe('slip', () => c.e.teleport(spot, { keepVelocity: false })); c.stop();
      B.nextMove = now() + sec(rand(6, 12));
    }
    B.closeSince = 0;
  } else if (d > 72 && hidden) {                                        // fell far behind: it catches up through the dark
    const spot = hiddenSpot(p, band[0] + 6, band[1] + 6, true);
    if (spot) { safe('catchup', () => c.e.teleport(spot, { keepVelocity: false })); c.stop(); }
  } else {
    // the player walked toward it: it gives ground at once (and abandons a goal that is now too near them)
    const tooClose = d < band[0] - 5;
    const goalBad = c.moving && c.goal && dist(c.goal, p.location) < band[0] - 4 && now() >= (B.nextReplan || 0);
    if ((!c.moving || goalBad) && (now() >= B.nextMove || d > band[1] + 8 || tooClose)) {
      const spot = hiddenSpot(p, band[0], band[1], !tooClose && chance(0.7));
      if (spot) {
        c.clearAct(); c.setPhase('stalking');
        c.moveTo(spot, tooClose ? (d < 10 ? SPEED.scramble : SPEED.fast) : d > band[1] + 12 ? SPEED.walk : SPEED.stalk);
      }
      B.nextMove = now() + sec(rand(9, 22));
      B.nextReplan = now() + sec(1.5);
    }
  }
  if (!c.moving && c.mode !== 'still') { c.setMode('still'); c.setPhase(chance(0.5) ? 'dormant' : 'watching'); }
  if (now() >= B.nextCue && d < 40) {                         // presence: it is heard where it really is
    const cue = d < 12 ? pick(['shaftbreaker.breath', 'shaftbreaker.growl', 'shaftbreaker.click'])
      : d < 24 ? pick(['shaftbreaker.click', 'shaftbreaker.scrape', 'shaftbreaker.breath', 'shaftbreaker.creak'])
        : chance(0.12) ? 'shaftbreaker.distant_scream' : pick(['shaftbreaker.knock', 'shaftbreaker.scrape', 'shaftbreaker.click', 'shaftbreaker.call']);
    playAt(c.dim, cue, { x: c.loc.x, y: c.loc.y + 1.5, z: c.loc.z }, d < 12 ? 0.6 : 0.85, rand(0.88, 1.05));
    B.nextCue = now() + sec(rand(12, 30) * clamp(1.3 - s.interest / 160, 0.6, 1.3));
    // between sightings it plays with you
    if (d > 14 && chance(0.22)) startEyes(p);
    else if (d < 26 && chance(0.18)) whisper(p);
    if ((s.tension || 0) > 20 && chance(0.12)) mindGame(p);
  }
}

// ------------------------------------------------------------------ every 20 ticks: music + heartbeat from real distance
export function presenceAudio() {
  const c = creature();
  for (const p of __dw.players("shaftbreaker")) {
    const st = (B.music[p.id] = B.music[p.id] || { since: 0 });
    if (p.dimension.id !== OVERWORLD) { if (currentMusic(p)) stopMusic(p); continue; }
    const cur = currentMusic(p);
    if (isPreviewing(p)) continue;                                       // the Wheel is playing something
    if (cur === 'music.shaftbreaker.chase' || cur === 'music.shaftbreaker.standoff') continue;   // owned by a scripted beat
    if (!c || c.defeated) { if (cur) stopMusic(p); continue; }
    const d = dist(c.loc, p.location);
    const recentlySeen = now() - B.lastSeenTick < sec(20);
    let want = null;
    if (d < 46 && (isUnderground(p) || c.manual || api.pstate(p).night)) {
      // hysteresis: become "close" under 14 blocks (or when just seen), fall back to "presence" only beyond 32
      const close = d < 14 || recentlySeen || (cur === 'music.shaftbreaker.close' && (d < 32 || now() - B.lastSeenTick < sec(45)));
      want = close ? 'music.shaftbreaker.close' : 'music.shaftbreaker.presence';
    } else if (cur && d < 56) want = cur;                       // do not drop the bed at the edge of range
    if (want && prefs(p).reducedAudio && want === 'music.shaftbreaker.close') want = 'music.shaftbreaker.presence';
    if (want !== cur && (now() - st.since > sec(want === 'music.shaftbreaker.close' ? 30 : 75) || !cur)) {
      st.since = now();
      if (want) startMusic(p, want); else stopMusic(p);
    }
    // heartbeat only when it is genuinely close (catching it looking gives its own short spike)
    if (d < 8 && !api.running()) setDanger(p, clamp(0.36 + (8 - d) / 8 * 0.34, 0, 0.7));
  }
}

export { randi, mins };

// ---------------------------------------------------------------- merged into The Observer (1.8.0)
import { system as __sys } from '@minecraft/server';
import { ACT as __ACT } from '../generated/acts.js';

/** the nearest player it could be seen by or reach (not a spectator), within 48 */
function __sbNearest(c) {
  let best = null; let bd = 48;
  for (const q of __dw.players("shaftbreaker")) {
    if (!valid(q) || q.dimension.id !== c.dim.id) continue;
    let gm = 'survival'; try { gm = String(q.getGameMode()).toLowerCase(); } catch { /* ignore */ }
    if (gm === 'spectator') continue;
    const d = dist(q.location, c.loc);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

/**
 * Every 5 ticks while it is somewhere it may not stalk anyone near (on the surface by day, say). It stares back; come
 * within 5 blocks, or hold its stare for two and a half seconds, and it comes at you or, with a shriek, it is gone; left
 * alone, it slips away in a few seconds.
 */
function __sbExposedTick(c) {
  const p = __sbNearest(c);
  if (!p) { B.exposed = null; return; }
  // (only where it may not stalk them: one it may stalk is its mind's own, once it has picked its target — a creature
  // just spawned or taken up has none for a moment)
  if (presenceEligible(p, !!c.manual)) return;
  let E = B.exposed;
  // (its own to this creature and this player: a new creature, or another player, starts afresh)
  if (!E || E.id !== p.id || E.cid !== c.e.id) E = B.exposed = { id: p.id, cid: c.e.id, since: now(), stare: 0, leaveAt: now() + sec(rand(8, 13)), lashAt: 0, noted: false };
  if (E.lashAt && now() - E.lashAt < sec(6)) return;                    // already coming at someone
  E.lashAt = 0;
  const d = dist(c.loc, p.location);
  const seen = seenByAnyone(c);
  E.stare = seen && d < 18 ? E.stare + 5 : Math.max(0, E.stare - 10);
  if (!E.noted) { E.noted = true; __dw.note('shaftbreaker', { what: 'exposed', player: p.name, d: Math.round(d) }); }
  if (seen && !c.moving) { c.halt(); c.face(p.getHeadLocation()); }
  if (d < 5 || E.stare > sec(2.5)) {
    let gm = 'survival'; try { gm = String(p.getGameMode()).toLowerCase(); } catch { /* ignore */ }
    if (!config().harmless && !peaceful() && (gm === 'survival' || gm === 'adventure') && chance(0.75)) { __sbLash(c, p, d < 5 ? 'too close' : 'stare'); return; }
    __dw.note('shaftbreaker', { what: 'close', how: 'vanish', why: d < 5 ? 'close' : 'stare', d: Math.round(d * 10) / 10, player: p.name, exposed: true });
    playAt(c.dim, 'shaftbreaker.jumpscare', { x: c.loc.x, y: c.loc.y + 2, z: c.loc.z }, 1, rand(0.9, 1.05));
    setDanger(p, 0.9);
    __sbGone(c);
    return;
  }
  if (now() >= E.leaveAt) {                                             // left alone, it does not stay
    if (seen) playAt(c.dim, 'shaftbreaker.scrape', { x: c.loc.x, y: c.loc.y + 1, z: c.loc.z }, 0.7, rand(0.85, 1.0));
    __dw.note('shaftbreaker', { what: 'exposed_left', player: p.name, seen });
    __sbGone(c, !seen);
  }
}

/** gone from here (it comes back where it belongs, later) */
function __sbGone(c, quiet = false) {
  B.exposed = null;
  c.relocator = null;
  if (quiet) c.despawn(); else { c.vanish(false); if (c.e && valid(c.e)) c.despawn(); }
  B.nextArrival = now() + mins(rand(1.5, 3));
}

/**
 * It comes at you, wherever it is (struck, or right up against it, where it may not hunt you): a shriek, it closes in
 * at a run, two claws — then it is gone.
 */
export function __sbLash(c, p, why = '') {
  if (!c || !c.valid || !valid(p)) return;
  const E = B.exposed && B.exposed.id === p.id && B.exposed.cid === c.e.id ? B.exposed
    : (B.exposed = { id: p.id, cid: c.e.id, since: now(), stare: 0, leaveAt: now() + sec(12), lashAt: 0, noted: true });
  if (E.lashAt && now() - E.lashAt < sec(4)) return;
  E.lashAt = now();
  const dmg = () => {
    try { const d = String(world.getDifficulty()).toLowerCase(); return d === 'easy' ? 5 : d === 'hard' ? 12 : d === 'peaceful' ? 0 : 8; } catch { return 8; }
  };
  __dw.note('shaftbreaker', { what: 'lash', why, d: Math.round(dist(c.loc, p.location) * 10) / 10, player: p.name });
  c.halt(); c.face(p.getHeadLocation()); c.setPhase('frenzy');
  playAt(c.dim, 'shaftbreaker.screech', { x: c.loc.x, y: c.loc.y + 2, z: c.loc.z }, 1, rand(0.8, 0.95));
  setDanger(p, 1);
  let t = 0; let claws = 0; let nextClaw = 8;
  const h = __sys.runInterval(() => {
    t += 2;
    const done = () => { __sys.clearRun(h); if (c.valid) { playAt(c.dim, 'shaftbreaker.vanish', c.loc, 0.8, rand(0.9, 1.1)); __sbGone(c); } else B.exposed = null; };
    if (!c.valid || !valid(p) || p.dimension.id !== c.dim.id) { done(); return; }
    const d = dist(c.loc, p.location);
    if (claws >= 2 || t > 90 || d > 40) { done(); return; }
    if (d > 2.6) {
      if (!c.chaseTarget) c.chase(p, SPEED.rage);
      if (t === 10 && d < 7) safe('lunge', () => { const v = { x: p.location.x - c.loc.x, z: p.location.z - c.loc.z }; const k = Math.hypot(v.x, v.z) || 1; c.setAct(__ACT.LUNGE); c.e.applyImpulse({ x: v.x / k * 1.1, y: 0.28, z: v.z / k * 1.1 }); });
      return;
    }
    if (t < nextClaw) return;
    c.stop(); c.face(p.getHeadLocation());
    c.setAct(claws % 2 ? __ACT.CLAW_LEFT : __ACT.CLAW_RIGHT);
    claws++; nextClaw = t + 16;
    __sys.runTimeout(() => {
      if (!c.valid || !valid(p)) return;
      const hit = (c.inFront(p, 3.2, 80) || dist(c.loc, p.location) < 2.2) && c.strike(p, dmg(), (q) => valid(q) && now() >= api.pstate(q).graceUntil);
      __dw.note('shaftbreaker', { what: 'lash_claw', hit: !!hit, player: p.name });
    }, 7);
  }, 2);
}
