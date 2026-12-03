// Hunt moves for both of them, taken from the games where they are at their worst
// (Outcome Memories, Pillar Chase 2, Abyssal Escape).
//
// Sonic.exe (2011X)
//   charge     three red flashes, then a straight flight that stops at walls. A hit is one
//              diagonal slash, or he keeps you: mash SNEAK or JUMP to tear free.
//   trickery   God's Trickery: the screen goes black and there are four of him. Then a colour:
//              orange = keep moving, blue = stand still, gray = jump. Or Peekaboo: which one
//              is real? Hit him. Hit the wrong one...
//   counter    a crouched stance, wrists crossed. Hit him and he is behind you.
//   invisible  only his eyes, and he is fast. "Found you."
//   thorns     a grave of thorns around your feet. Struggle.
//   smoke      he sinks into black smoke and rises behind you.
//   swap       he points, and you trade places. You arrive burning. (Nightmare Beginning)
// Xoniezer
//   charge     an upright glide that turns with you: a knife-hand thrust, or he lifts you by
//              the throat (struggle) and throws you.
//   trickery   four of him bow to you. "Which of us is real?"
//   counter    two fingers raised. "Predictable." A spinning backhand, then the strings.
//   invisible  he walks unseen with his hands behind his back. "Ah. There you are."
//   kneel      one finger at the ground, and you kneel.
//   smoke      he rises, stretches thin and is gone. Then he is behind you.
import { world, system } from "@minecraft/server";
import {
  EXE_ID, ILLUSION_ID, TENTACLE_ID, rand, randInt, pick, chance, now, safe, after, isValid, dist, flatDir,
  passable, findGround, spotAround, moveTo, sound, voice, title, actionBar, say, exeSays, effect, clearEffect, fade,
  redFlash, particle, playersIn, knock, shake, setCameraLock, setPinned, isCreative,
} from "./util.js";
import { config, pdata, markDirty } from "./store.js";
import { exeHooks, setAction, scenes as exeScenes, findExe, startHunt } from "./exe.js";
import { X_ID, X_ILLUSION, xHooks, setXAction, xScenes, xSays, strings, findX, xHunt } from "./xoniezer.js";

const brut = () => config().brutality;

const T = {
  exe: { act: (e, a, t) => setAction(e, a, t), clone: ILLUSION_ID, laugh: "sonicexe.laugh", giggle: "sonicexe.giggle", c: "§4", scenes: exeScenes,
    says: (p, t, v) => exeSays(p, t, v) },
  x: { act: (e, a, t) => setXAction(e, a, t), clone: X_ILLUSION, laugh: "sonicexe.xlaugh", giggle: "sonicexe.xlaugh", c: "§5", scenes: xScenes,
    says: (p, t, v) => xSays(p, t, v) },
};

const active = new Map(); // monster id -> move state
const struggles = new Map(); // player id -> struggle
const clones = new Map(); // clone id -> monster id
const holds = new Map(); // player id -> location they are pinned to
const lastMove = new Map(); // monster id -> last move kind
const cooldowns = new Map(); // "who:kind:playerId" -> tick last used

// ================================================================ helpers
function setMove(e, move) {
  safe(() => e.setProperty("sonicexe:action", "none"));
  safe(() => e.setProperty("sonicexe:move", move));
}

function setInvis(e, on) {
  safe(() => e.setProperty("sonicexe:invis", !!on));
}

const chest = (e) => ({ x: e.location.x, y: e.location.y + 1.3, z: e.location.z });
const eyeOf = (p) => safe(() => p.getHeadLocation(), p.location) ?? p.location;
const hp = (p) => safe(() => p.getComponent("minecraft:health").currentValue, 20) ?? 20;

function hold(e, loc, look) {
  safe(() => e.teleport(loc, { facingLocation: look }));
}

function sfx(e, id, pitch = 1, volume = 1) {
  for (const p of playersIn(e.dimension, e.location, 40)) sound(p, id, pitch, volume, e.location);
}

function hit(player, e, amount) {
  safe(() => player.applyDamage(amount, { cause: "entityAttack", damagingEntity: e }));
}

function smoke(dim, loc) {
  particle(dim, "sonicexe:black_smoke", loc);
}

/** Room for one of them (two blocks) at this spot. */
function room(dim, x, y, z) {
  const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
  return safe(() => passable(dim.getBlock({ x: bx, y: by, z: bz })) && passable(dim.getBlock({ x: bx, y: by + 1, z: bz })), false);
}

/** Next height while flying low over the ground: step up one block, sink one block, or nothing (a wall). */
function glide(dim, x, y, z, minY) {
  if (room(dim, x, y, z)) return y - 1 >= minY && room(dim, x, y - 1, z) ? y - 1 : y;
  if (room(dim, x, y + 1, z)) return y + 1;
  return undefined;
}

/** Closest distance between the player's body and the segment a -> b of a flying body. */
function segDist(p, a, b) {
  const P = { x: p.x, y: p.y + 0.9, z: p.z };
  const A = { x: a.x, y: a.y + 1.1, z: a.z };
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const l2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z || 1;
  const t = Math.max(0, Math.min(1, ((P.x - A.x) * ab.x + (P.y - A.y) * ab.y + (P.z - A.z) * ab.z) / l2));
  return Math.hypot(P.x - (A.x + ab.x * t), P.y - (A.y + ab.y * t), P.z - (A.z + ab.z * t));
}

function ringSpot(player, r, deg) {
  const a = (deg * Math.PI) / 180;
  const p = player.location;
  return findGround(player.dimension, p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r, 4, 6);
}

/** Pin a player in place (walking off, sneak and jump still work so they can struggle). */
function pin(player, on, anchor = true) {
  setPinned(player, on);
  if (on && anchor) holds.set(player.id, { ...player.location });
  else holds.delete(player.id);
}

/** Spin the player's view around: whatever was in front of you is behind you now. */
function spin(player) {
  const r = safe(() => player.getRotation());
  if (r) safe(() => player.teleport(player.location, { rotation: { x: r.x, y: r.y + 180 } }));
}

function hint(player, key, text) {
  const d = pdata(player);
  d.hints = d.hints ?? {};
  if (d.hints[key]) return;
  d.hints[key] = 1;
  markDirty(player);
  after(6, () => isValid(player) && say(player, text));
}

function ready(player, key, ticks) {
  return (cooldowns.get(`${key}:${player.id}`) ?? -1e9) + ticks <= now();
}
function used(player, key) {
  cooldowns.set(`${key}:${player.id}`, now());
}

function shortenHunt(m, ticks) {
  const sc = T[m.who].scenes.get(m.id);
  if (sc && sc.kind === "hunt") sc.until = Math.max(now() + 40, sc.until - ticks);
}

// ================================================================ struggle (mash SNEAK or JUMP)
function struggle(player, moveId, need, ticks, label, onFree, onFail) {
  const s = { moveId, need, got: 0, until: now() + ticks, label, onFree, onFail, done: false, evt: false,
    sneak: !!safe(() => player.isSneaking, false), jump: !!safe(() => player.isJumping, false) };
  struggles.set(player.id, s);
  showStruggle(player, s);
  return s;
}

/** A struggle for other modules (core.js). Returns undefined when the player is already struggling. */
export function struggleFor(player, need, ticks, label, onFree, onFail) {
  if (struggles.has(player.id)) return undefined;
  return struggle(player, undefined, need, ticks, label, onFree, onFail);
}

function showStruggle(player, s) {
  const n = Math.min(s.need, s.got);
  actionBar(player, `${s.label}  §c${"■".repeat(n)}§8${"■".repeat(s.need - n)}  §7mash SNEAK or JUMP`);
}

function press(player, s) {
  if (s.done) return;
  s.got++;
  sound(player, "mob.warden.heartbeat", 1 + s.got * 0.07, 0.7);
  showStruggle(player, s);
  if (s.got >= s.need) endStruggle(player, s, true);
}

function endStruggle(player, s, free) {
  if (s.done) return;
  s.done = true;
  struggles.delete(player.id);
  actionBar(player, free ? "§a§lYOU TORE FREE" : "§4§l. . .");
  const fn = free ? s.onFree : s.onFail;
  if (fn) safe(fn);
}

function pollStruggle(player, s) {
  if (s.evt) return; // the button event works on this version: no polling
  const sn = !!safe(() => player.isSneaking, false);
  const jp = !!safe(() => player.isJumping, false);
  if ((sn && !s.sneak) || (jp && !s.jump)) press(player, s);
  s.sneak = sn;
  s.jump = jp;
}

// ================================================================ move bookkeeping
function begin(e, player, who, kind, data = {}) {
  const m = { id: e.id, who, kind, playerId: player.id, t: 0, phase: "start", clones: [], ...data };
  active.set(e.id, m);
  lastMove.set(e.id, kind);
  return m;
}

function popClone(id, burst = true) {
  clones.delete(id);
  const c = world.getEntity(id);
  if (!isValid(c)) return;
  if (burst) particle(c.dimension, "sonicexe:glitch_burst", c.location);
  safe(() => c.remove());
}

function finish(m, e, player) {
  active.delete(m.id);
  if (isValid(e)) {
    setMove(e, "none");
    if (m.invis) setInvis(e, false);
    if (m.speed) clearEffect(e, "speed");
  }
  const s = struggles.get(m.playerId);
  if (s && s.moveId === m.id) {
    s.done = true;
    struggles.delete(m.playerId);
  }
  if (m.pinned) {
    holds.delete(m.playerId);
    if (isValid(player)) setPinned(player, false);
  }
  if (m.camLocked && isValid(player)) setCameraLock(player, false);
  for (const c of m.clones) popClone(c);
  m.clones = [];
  for (const id of m.thorns ?? []) {
    const t = world.getEntity(id);
    if (isValid(t)) safe(() => t.remove());
  }
}

// ================================================================ charge (2011X) / divine lunge (Xoniezer)
function startCharge(e, player, who) {
  begin(e, player, who, "charge", { phase: "windup", hold: { ...e.location }, windup: who === "exe" ? 22 : 14,
    maxFly: who === "exe" ? 44 : 36, minY: e.location.y - 5 });
  setMove(e, "charge");
  return true;
}

/** Xoniezer's glide turns with you, a little. */
function steer(m, player) {
  const want = flatDir(m.pos, player.location);
  const cur = Math.atan2(m.dir.z, m.dir.x);
  let diff = Math.atan2(want.z, want.x) - cur;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const step = Math.max(-0.2, Math.min(0.2, diff));
  m.dir = { x: Math.cos(cur + step), z: Math.sin(cur + step) };
}

function stepCharge(m, e, player) {
  if (m.phase === "windup") {
    hold(e, m.hold, eyeOf(player));
    if (m.t % 8 === 0 && m.t < m.windup) {
      particle(e.dimension, m.who === "exe" ? "sonicexe:red_pulse" : "sonicexe:soul_wisp", chest(e));
      sfx(e, "sonicexe.fx.charge", 0.8 + m.t * 0.02, 1);
    }
    if (m.t >= m.windup) {
      m.phase = "fly";
      m.dir = flatDir(e.location, player.location);
      m.pos = { ...e.location };
      m.ft = 0;
      sfx(e, m.who === "exe" ? "sonicexe.fx.glitch" : "sonicexe.fx.x_spasm", 0.6, 1);
    }
    return;
  }
  if (m.phase === "fly") {
    if (m.who === "x") steer(m, player);
    const speed = m.who === "exe" ? 1.15 : 1.0;
    const trail = { ...m.pos };
    for (let i = 0; i < 2; i++) {
      const a = m.pos;
      const nx = a.x + m.dir.x * speed, nz = a.z + m.dir.z * speed;
      const ny = glide(e.dimension, nx, a.y, nz, m.minY);
      if (ny === undefined) return crash(m, e, player);
      const b = { x: nx, y: ny, z: nz };
      m.pos = b;
      if (segDist(player.location, a, b) < 1.5) {
        hold(e, b, eyeOf(player));
        return impact(m, e, player);
      }
    }
    hold(e, m.pos, { x: m.pos.x + m.dir.x * 4, y: m.pos.y + 1.2, z: m.pos.z + m.dir.z * 4 });
    particle(e.dimension, "sonicexe:smoke_trail", { x: trail.x, y: trail.y + 1.1, z: trail.z });
    m.ft += 2;
    const ahead = (player.location.x - m.pos.x) * m.dir.x + (player.location.z - m.pos.z) * m.dir.z;
    if (m.ft >= m.maxFly || ahead < -7) {
      // missed: he skids to a stop and laughs at you
      m.phase = "recover";
      m.until = m.t + 12;
      setMove(e, "none");
      T[m.who].act(e, "laugh", 30);
      sfx(e, T[m.who].giggle, 1, 0.8);
    }
    return;
  }
  if (m.phase === "carry" || m.phase === "held") return stepGrab(m, e, player);
  if (m.phase === "stunned" || m.phase === "recover") {
    hold(e, m.pos ?? m.hold, eyeOf(player));
    if (m.t >= m.until) finish(m, e, player);
  }
}

/** Flew into a wall. He is open for a moment. */
function crash(m, e, player) {
  m.phase = "stunned";
  m.until = m.t + (m.who === "exe" ? 34 : 24);
  setMove(e, "none");
  if (m.who === "exe") setAction(e, "glitch", 30);
  particle(e.dimension, "sonicexe:glitch_burst", chest(e));
  sfx(e, "random.anvil_land", 0.5, 0.6);
}

function impact(m, e, player) {
  if (chance(0.38 + brut() * 0.04)) return startGrab(m, e, player);
  m.phase = "recover";
  m.until = m.t + 16;
  setMove(e, "charge_hit");
  hit(player, e, m.who === "exe" ? 5 + brut() * 1.3 : 5 + brut() * 1.4);
  knock(player, m.dir.x, m.dir.z, 2.2, 0.45);
  sfx(e, "sonicexe.fx.flesh", 1, 1);
  shake(player, 0.6, 0.4);
  if (m.who === "exe") {
    redFlash(player);
    exeSays(player, ...pick([["Gotcha.", "gotcha"], ["Too slow.", "too_slow"], ["Pathetic.", "pathetic"]]));
  } else {
    xSays(player, ...pick([["How fragile. How beautiful.", "x_weak"], ["Gods do not bleed. You do.", "x_gods"],
      ["Your blood is the only beautiful thing about you.", "x_beautiful"]]));
  }
}

function startGrab(m, e, player) {
  m.phase = "carry";
  m.until = m.t + (m.who === "exe" ? 14 : 6);
  m.pinned = true;
  m.nextChoke = m.t + 12;
  pin(player, true, false);
  setMove(e, "charge_grab");
  sfx(e, "sonicexe.fx.flesh", 0.8, 1);
  shake(player, 0.5, 0.5);
  if (m.who === "exe") {
    voice(player, "gotcha");
    title(player, "§4GOTCHA", "", 16);
  } else xSays(player, "Mortal.", "x_mortal");
  struggle(player, m.id, 5 + brut(), 70, m.who === "exe" ? "§4§lHE HAS YOU" : "§5§lBY THE THROAT",
    () => grabFreed(m.id), () => grabFailed(m.id));
}

function grabSpot(m, e) {
  const lift = m.who === "exe" ? 0.4 : 1.2;
  return { x: m.pos.x + m.dir.x * 1.1, y: m.pos.y + lift, z: m.pos.z + m.dir.z * 1.1 };
}

function stepGrab(m, e, player) {
  if (m.phase === "carry") {
    // 2011X keeps flying with you in his claws; Xoniezer stops dead and lifts you
    const nx = m.pos.x + m.dir.x * 1.1 * 2, nz = m.pos.z + m.dir.z * 1.1 * 2;
    const ny = m.who === "exe" ? glide(e.dimension, nx, m.pos.y, nz, m.minY) : undefined;
    if (ny !== undefined && room(e.dimension, nx + m.dir.x * 1.1, ny, nz + m.dir.z * 1.1)) m.pos = { x: nx, y: ny, z: nz };
    else m.until = m.t;
    if (m.t >= m.until) m.phase = "held";
  }
  hold(e, m.pos, eyeOf(player));
  const at = grabSpot(m, e);
  safe(() => player.teleport(at, { facingLocation: chest(e) }));
  if (m.t >= m.nextChoke) {
    m.nextChoke = m.t + 12;
    hit(player, e, m.who === "exe" ? 1 + brut() * 0.2 : 1);
    particle(player.dimension, "sonicexe:blood_drip", eyeOf(player));
  }
}

function grabFreed(id) {
  const m = active.get(id);
  if (!m) return;
  const e = world.getEntity(id), player = world.getEntity(m.playerId);
  if (!isValid(e) || !isValid(player)) return;
  m.pinned = false;
  pin(player, false);
  const away = flatDir(e.location, player.location);
  knock(player, away.x, away.z, 1.6, 0.35);
  setMove(e, "none");
  m.phase = "stunned";
  m.until = m.t + 40;
  title(player, "", "§aYou tore free", 20);
  sfx(e, "sonicexe.fx.counter", 0.7, 0.8);
  if (m.who === "exe") {
    setAction(e, "glitch", 30);
    exeSays(player, "...Lucky.");
  } else xSays(player, "Hmph. Spirited.");
}

function grabFailed(id) {
  const m = active.get(id);
  if (!m) return;
  const e = world.getEntity(id), player = world.getEntity(m.playerId);
  if (!isValid(e) || !isValid(player)) return;
  m.pinned = false;
  pin(player, false);
  m.phase = "recover";
  m.until = m.t + 16;
  setMove(e, "charge_hit");
  const dir = m.dir ?? flatDir(e.location, player.location);
  shake(player, 0.9, 0.6);
  sfx(e, "sonicexe.fx.flesh", 0.7, 1);
  if (m.who === "exe") {
    hit(player, e, 5 + brut() * 1.7);
    knock(player, dir.x, dir.z, 2.8, 0.7);
    redFlash(player);
    effect(player, "nausea", 100);
    exeSays(player, ...pick([["I'll wear your bones.", "your_bones"], ["So fragile.", "fragile"]]));
  } else {
    // thrown
    hit(player, e, 4 + brut() * 1.6);
    knock(player, dir.x, dir.z, 3.2, 1.0);
    xSays(player, "Silence. Your screaming is ugly.", "x_silence");
  }
}

// ================================================================ God's Trickery / Peekaboo / the bow
function startTrickery(e, player, who) {
  const variant = who === "exe" && chance(0.5) ? "rule" : "peek";
  begin(e, player, who, "trickery", { phase: "dark", variant, invis: true });
  used(player, `${who}:trickery`);
  setInvis(e, true);
  smoke(e.dimension, e.location);
  fade(player, 0, 0, 0, 0.2, 0.6, 0.5);
  effect(player, "darkness", 60);
  sound(player, "sonicexe.fx.invis", 1, 1);
  return true;
}

const RULES = {
  move: { bar: "§6§l>>  KEEP MOVING  <<", rgb: [1, 0.45, 0], fail: "I said move." },
  still: { bar: "§9§l[]  STAND STILL  []", rgb: [0, 0.2, 1], fail: "Stand. Still." },
  jump: { bar: "§7§l^^  JUMP  ^^", rgb: [0, 0, 0], fail: "Jump." },
};

function stepTrickery(m, e, player) {
  const W = T[m.who];
  if (m.phase === "dark") {
    if (m.t === 8) {
      const base = rand(0, 360);
      const spots = [0, 1, 2, 3].map((i) => ringSpot(player, 6.5, base + i * 90)).filter(Boolean);
      if (spots.length < 2) return finish(m, e, player);
      const real = randInt(0, spots.length - 1);
      m.spot = spots[real];
      moveTo(e, m.spot, player.dimension, eyeOf(player));
      setMove(e, "trickery");
      spots.forEach((s, i) => {
        if (i === real) return;
        const c = safe(() => player.dimension.spawnEntity(W.clone, s));
        if (!c) return;
        moveTo(c, s, player.dimension, eyeOf(player));
        safe(() => c.setProperty("sonicexe:move", "trickery"));
        clones.set(c.id, m.id);
        m.clones.push(c.id);
      });
    }
    if (m.t === 12) {
      setInvis(e, false);
      m.invis = false;
    }
    if (m.t >= 16) {
      if (m.variant === "rule") {
        m.phase = "cue";
        m.rule = pick(Object.keys(RULES));
        const r = RULES[m.rule];
        fade(player, r.rgb[0], r.rgb[1], r.rgb[2], 0.05, 0.15, 0.35);
        title(player, r.bar, "", 34);
        actionBar(player, r.bar);
        sound(player, "sonicexe.fx.counter", m.rule === "still" ? 0.6 : m.rule === "jump" ? 1.4 : 1, 1);
        m.from = m.t + 10;
        m.until = m.t + 40;
        m.prev = { ...player.location };
        m.startY = player.location.y;
        m.moved = 0;
        m.jumped = false;
      } else {
        m.phase = "game";
        m.until = m.t + 120;
        if (m.who === "exe") {
          title(player, "§4WHICH ONE'S REAL?", "§7hit him", 40);
          voice(player, "which_one");
        } else {
          title(player, "§5WHICH OF US IS REAL?", "§7choose", 40);
          voice(player, "x_which");
        }
      }
    }
    if (m.spot) hold(e, m.spot, eyeOf(player));
    return;
  }
  if (m.phase === "cue") {
    hold(e, m.spot, eyeOf(player));
    const l = player.location;
    if (m.t >= m.from) {
      m.moved += Math.hypot(l.x - m.prev.x, l.z - m.prev.z);
      if (safe(() => player.isJumping, false) || l.y > m.startY + 0.45) m.jumped = true;
    }
    m.prev = { ...l };
    if (m.t >= m.until) {
      const pass = m.rule === "move" ? m.moved >= 1.4 : m.rule === "still" ? m.moved <= 0.35 && !m.jumped : m.jumped;
      return resolveTrick(m, e, player, pass, "rule");
    }
    return;
  }
  if (m.phase === "game") {
    hold(e, m.spot, eyeOf(player));
    if (m.result === "real") return resolveTrick(m, e, player, true, "real");
    if (m.result === "clone") return wrongClone(m, e, player);
    if (m.t % 20 === 0) {
      const ids = [m.id, ...m.clones];
      const who = world.getEntity(pick(ids));
      if (isValid(who)) sound(player, W.giggle, rand(0.8, 1.2), 0.8, who.location);
    }
    if (m.t >= m.until) return resolveTrick(m, e, player, false, "timeout");
    return;
  }
  if (m.phase === "out") {
    if (m.t >= m.until) {
      const spot = spotAround(player, rand(10, 14), 180, 60);
      if (spot) moveTo(e, spot, player.dimension, eyeOf(player));
      smoke(e.dimension, e.location);
      finish(m, e, player);
    }
    return;
  }
  if (m.phase === "recover") {
    if (m.t >= m.until) finish(m, e, player);
  }
}

function resolveTrick(m, e, player, pass, how) {
  for (const c of m.clones) popClone(c);
  m.clones = [];
  if (pass) {
    m.phase = "out";
    m.until = m.t + 24;
    setMove(e, "smoke");
    smoke(e.dimension, e.location);
    sfx(e, "sonicexe.fx.smoke", 1, 1);
    if (m.who === "exe") exeSays(player, how === "real" ? "...Lucky." : "...Fine. Keep your eyes.");
    else xSays(player, "...Perceptive. I'll allow it.");
    if (how === "real") {
      shortenHunt(m, 200);
      actionBar(player, "§aHe let go of you... for now §7(-10s)");
    }
    return;
  }
  punish(m, e, player, how === "rule" ? RULES[m.rule].fail : m.who === "exe" ? "Too slow." : "Too slow, mortal.",
    how === "rule" ? "wrong" : m.who === "exe" ? "too_slow" : "x_weak");
}

function punish(m, e, player, line, key) {
  const spot = spotAround(player, 1.8, 0, 12);
  if (spot) moveTo(e, spot, player.dimension, eyeOf(player));
  setMove(e, m.who === "exe" ? "charge_hit" : "counter_hit");
  hit(player, e, 4 + brut());
  effect(player, "nausea", 100);
  shake(player, 0.7, 0.5);
  spin(player);
  T[m.who].says(player, line, key);
  m.phase = "recover";
  m.until = m.t + 18;
}

/** You hit a copy. It screams in your face, then the real one is behind you. */
function wrongClone(m, e, player) {
  const c = world.getEntity(m.wrong);
  if (isValid(c)) {
    const face = spotAround(player, 1.2, 0, 5);
    if (face) moveTo(c, face, player.dimension, eyeOf(player));
    safe(() => c.setProperty("sonicexe:move", "none"));
    safe(() => c.setProperty("sonicexe:action", "scream"));
    sound(player, "sonicexe.fx.jumpscare", 1, 0.9);
    shake(player, 0.8, 0.5);
  }
  after(10, () => popClone(m.wrong));
  m.clones = m.clones.filter((id) => id !== m.wrong);
  if (m.who === "x") {
    for (const id of m.clones) popClone(id);
    m.clones = [];
    const back = spotAround(player, 2.5, 180, 25);
    if (back) moveTo(e, back, player.dimension, eyeOf(player));
    xSays(player, "Wrong.");
    setMove(e, "none");
    after(12, () => isValid(e) && isValid(player) && strings(e, player));
    m.phase = "recover";
    m.until = m.t + 24;
    return;
  }
  for (const id of m.clones) popClone(id);
  m.clones = [];
  after(8, () => {
    if (!isValid(e) || !isValid(player) || active.get(m.id) !== m) return;
    const back = spotAround(player, 2.2, 180, 25);
    if (back) moveTo(e, back, player.dimension, eyeOf(player));
    setMove(e, "charge_hit");
    hit(player, e, 4 + brut());
    effect(player, "blindness", 40);
    exeSays(player, "Wrong answer.", "wrong");
  });
  m.phase = "recover";
  m.until = m.t + 26;
}

// ================================================================ counter stance
function startCounter(e, player, who) {
  begin(e, player, who, "counter", { phase: "stance", hold: { ...e.location }, until: who === "exe" ? 36 : 34 });
  setMove(e, "counter");
  sfx(e, "sonicexe.fx.counter", who === "exe" ? 0.8 : 1.1, 0.7);
  hint(player, `counter_${who}`, who === "exe" ? "§8(He's crouched with his wrists crossed. Hitting him now is a mistake.)"
    : "§8(Two fingers raised. He wants you to swing.)");
  return true;
}

function stepCounter(m, e, player) {
  if (m.phase === "stance") {
    hold(e, m.hold, eyeOf(player));
    if (m.hitBy) {
      const attacker = world.getEntity(m.hitBy);
      return counterHit(m, e, isValid(attacker) ? attacker : player);
    }
    if (m.t >= m.until) {
      finish(m, e, player);
      if (chance(0.6)) {
        T[m.who].act(e, "laugh", 30);
        sfx(e, T[m.who].giggle, 1, 0.8);
      }
    }
    return;
  }
  if (m.t >= m.until) finish(m, e, player);
}

function counterHit(m, e, attacker) {
  smoke(e.dimension, e.location);
  const back = spotAround(attacker, 1.7, 180, 25) ?? spotAround(attacker, 1.7, 90, 60);
  if (back) moveTo(e, back, attacker.dimension, eyeOf(attacker));
  setMove(e, "counter_hit");
  sfx(e, "sonicexe.fx.teleport", 1, 1);
  const dir = flatDir(e.location, attacker.location);
  m.phase = "recover";
  m.until = m.t + 18;
  if (m.who === "exe") {
    hit(attacker, e, 5 + brut());
    knock(attacker, dir.x, dir.z, 1.4, 0.35);
    effect(attacker, "blindness", 40);
    effect(attacker, "nausea", 60);
    title(attacker, "§4TOO SLOW.", "", 20);
    voice(attacker, "too_slow");
  } else {
    xSays(attacker, "Predictable.", "x_predictable");
    hit(attacker, e, 5 + brut());
    knock(attacker, dir.x, dir.z, 2.5, 0.5);
    after(16, () => isValid(e) && isValid(attacker) && dist(e.location, attacker.location) < 12 && strings(e, attacker));
  }
}

// ================================================================ invisible / unseen
function startInvisible(e, player, who) {
  const len = who === "exe" ? randInt(120, 200) : randInt(140, 200);
  begin(e, player, who, "invisible", { phase: "hunt", until: len, invis: true, speed: true });
  used(player, `${who}:invisible`);
  setInvis(e, true);
  effect(e, "speed", len + 20, who === "exe" ? 2 : 1);
  smoke(e.dimension, e.location);
  sound(player, "sonicexe.fx.invis", 1, 1);
  if (who === "exe") voice(player, "smell_you", e.location);
  return true;
}

function stepInvisible(m, e, player) {
  if (m.phase === "hunt") {
    const d = dist(e.location, player.location);
    if (m.t % 24 === 0) sound(player, "sonicexe.fx.footsteps", m.who === "exe" ? 1.25 : 0.85, 0.6, e.location);
    if (m.who === "exe" && m.t % 50 === 0) sound(player, "sonicexe.fx.breath", 1, 0.5, e.location);
    if (d > 30) {
      // he never loses you
      const spot = spotAround(player, rand(10, 14), 180, 50);
      if (spot) moveTo(e, spot, player.dimension, eyeOf(player));
    }
    if (m.t >= 30 && d < 2.6) return reveal(m, e, player, true);
    if (m.t >= m.until) return reveal(m, e, player, false);
    return;
  }
  hold(e, m.pos ?? e.location, eyeOf(player));
  if (m.t >= m.until) finish(m, e, player);
}

function reveal(m, e, player, found) {
  setInvis(e, false);
  clearEffect(e, "speed");
  m.invis = false;
  m.speed = false;
  if (!found) {
    smoke(e.dimension, e.location);
    sfx(e, T[m.who].giggle, 0.9, 0.8);
    return finish(m, e, player);
  }
  const spot = spotAround(player, 1.7, 0, 12);
  if (spot) moveTo(e, spot, player.dimension, eyeOf(player));
  m.pos = { ...e.location };
  m.phase = "recover";
  m.until = m.t + 20;
  T[m.who].act(e, "point", 24);
  if (m.who === "exe") {
    title(player, "§4FOUND YOU.", "", 20);
    voice(player, "found_you");
    sound(player, "sonicexe.fx.jumpscare", 1, 0.7);
    shake(player, 0.7, 0.5);
  } else {
    xSays(player, "Ah. There you are.", "x_found");
    effect(player, "darkness", 60);
  }
}

// ================================================================ thorny grave (Sonic.exe)
function startThorns(e, player) {
  begin(e, player, "exe", "thorns", { phase: "slam", hold: { ...e.location }, thorns: [] });
  used(player, "exe:thorns");
  setAction(e, "slam", 24);
  sfx(e, "sonicexe.fx.tentacle", 0.7, 1);
  return true;
}

function stepThorns(m, e, player) {
  hold(e, m.hold, eyeOf(player));
  if (m.phase === "slam") {
    if (m.t < 10) return;
    const p = player.location;
    if (config().tentacles) {
      for (let i = 0; i < 4; i++) {
        const a = (Math.PI / 2) * i + rand(-0.3, 0.3);
        const spot = findGround(player.dimension, p.x + Math.cos(a) * 1.15, p.y, p.z + Math.sin(a) * 1.15, 2, 3);
        const t = spot && safe(() => player.dimension.spawnEntity(TENTACLE_ID, spot));
        if (t) m.thorns.push(t.id);
      }
    }
    particle(player.dimension, "sonicexe:red_pulse", { x: p.x, y: p.y + 0.4, z: p.z });
    particle(player.dimension, "sonicexe:blood_drip", { x: p.x, y: p.y + 0.6, z: p.z });
    sound(player, "sonicexe.fx.flesh", 0.8, 1);
    title(player, "", "§4HOLD STILL.", 30);
    voice(player, "hold_still");
    m.pinned = true;
    pin(player, true);
    m.phase = "trap";
    m.nextDot = m.t + 16;
    struggle(player, m.id, 4 + brut(), 60, "§4§lTHORNS", () => thornsEnd(m.id, true), () => thornsEnd(m.id, false));
    return;
  }
  if (m.phase === "trap" && m.t >= m.nextDot) {
    m.nextDot = m.t + 16;
    hit(player, e, 0.5 + brut() * 0.3);
    if (brut() >= 4) effect(player, "wither", 40);
    particle(player.dimension, "sonicexe:blood_drip", { x: player.location.x, y: player.location.y + 0.8, z: player.location.z });
  }
  if (m.phase === "recover" && m.t >= m.until) finish(m, e, player);
}

function thornsEnd(id, free) {
  const m = active.get(id);
  if (!m) return;
  const e = world.getEntity(id), player = world.getEntity(m.playerId);
  m.pinned = false;
  if (isValid(player)) pin(player, false);
  for (const tid of m.thorns) {
    const t = world.getEntity(tid);
    if (isValid(t)) {
      particle(t.dimension, "sonicexe:blood_drip", t.location);
      safe(() => t.remove());
    }
  }
  m.thorns = [];
  m.phase = "recover";
  m.until = m.t + 10;
  if (!isValid(player) || !isValid(e)) return;
  if (free) {
    title(player, "", "§aYou tore free", 20);
    sfx(e, "sonicexe.giggle", 0.8, 0.8);
  } else {
    hit(player, e, 1 + brut());
    exeSays(player, "So fragile.", "fragile");
  }
}

// ================================================================ black smoke hop
function startSmoke(e, player, who) {
  begin(e, player, who, "smoke", { phase: "sink", hold: { ...e.location } });
  setMove(e, "smoke");
  smoke(e.dimension, e.location);
  sfx(e, "sonicexe.fx.smoke", 1, 1);
  return true;
}

function stepSmoke(m, e, player) {
  if (m.phase === "sink") {
    hold(e, m.hold, eyeOf(player));
    if (m.t === 12) smoke(e.dimension, e.location);
    if (m.t < 22) return;
    const spot = spotAround(player, 2.6, 180, 30) ?? spotAround(player, 3, 90, 90);
    setMove(e, "none");
    if (!spot) return finish(m, e, player);
    moveTo(e, spot, player.dimension, eyeOf(player));
    smoke(e.dimension, spot);
    sound(player, "sonicexe.fx.smoke", 1.1, 1, spot);
    if (m.who === "exe") {
      voice(player, "behind_you");
      actionBar(player, "§4BEHIND YOU");
    } else {
      voice(player, "x_behind");
      actionBar(player, "§5BEHIND YOU");
    }
    m.phase = "recover";
    m.until = m.t + 8;
    return;
  }
  if (m.t >= m.until) finish(m, e, player);
}

// ================================================================ kneel (Xoniezer)
function startKneel(e, player) {
  begin(e, player, "x", "kneel", { phase: "point", hold: { ...e.location } });
  used(player, "x:kneel");
  setMove(e, "dominate");
  xSays(player, "Kneel before a god.", "x_kneel");
  return true;
}

function stepKneel(m, e, player) {
  hold(e, m.hold, eyeOf(player));
  if (m.phase === "point" && m.t >= 8) {
    const p = player.location;
    const g = findGround(player.dimension, p.x, p.y, p.z, 1, 6) ?? p;
    const r = safe(() => player.getRotation(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
    safe(() => player.teleport(g, { rotation: { x: 65, y: r.y } }));
    m.pinned = true;
    m.camLocked = true;
    pin(player, true);
    setCameraLock(player, true);
    effect(player, "slowness", 90, 3);
    hit(player, e, 2 + brut());
    shake(player, 0.7, 0.5);
    title(player, "§5KNEEL", "", 30);
    sound(player, "random.anvil_land", 0.4, 0.6);
    particle(player.dimension, "sonicexe:x_motes", { x: g.x, y: g.y + 0.2, z: g.z });
    m.phase = "held";
    m.until = m.t + 40 + brut() * 4;
    return;
  }
  if (m.phase === "held" && m.t >= m.until) finish(m, e, player);
}

// ================================================================ burning swap (2011X, Nightmare Beginning)
function startSwap(e, player) {
  begin(e, player, "exe", "swap", { phase: "windup", hold: { ...e.location } });
  used(player, "exe:swap");
  setMove(e, "none");
  T.exe.act(e, "point", 14);
  sfx(e, "sonicexe.fx.heartbeat", 0.7, 1);
  actionBar(player, "§4§kxx§r §4SWAP §kxx");
  return true;
}

function stepSwap(m, e, player) {
  if (m.phase === "windup") {
    hold(e, m.hold, eyeOf(player));
    if (m.t % 4 === 0) {
      particle(e.dimension, "sonicexe:red_pulse", e.location);
      particle(player.dimension, "sonicexe:red_pulse", player.location);
    }
    if (m.t < 12) return;
    // you are where he was, and you are burning; he is where you were
    const mine = { ...player.location };
    const his = { ...e.location };
    smoke(e.dimension, his);
    smoke(player.dimension, mine);
    safe(() => player.teleport(his, { facingLocation: mine }));
    moveTo(e, mine, player.dimension, { x: his.x, y: his.y + 1.6, z: his.z });
    if (!isCreative(player)) safe(() => player.setOnFire(2 + Math.ceil(brut() / 2), true));
    for (let i = 0; i < 6; i++) {
      particle(player.dimension, "minecraft:basic_flame_particle", { x: his.x + rand(-0.4, 0.4), y: his.y + rand(0.2, 1.8), z: his.z + rand(-0.4, 0.4) });
    }
    sound(player, "sonicexe.fx.teleport", 0.8, 1);
    sound(player, "sonicexe.laugh_glitch", 1.1, 0.8, mine);
    fade(player, 0.6, 0.15, 0, 0.02, 0.1, 0.4);
    title(player, " ", "§4burn", 20);
    m.phase = "recover";
    m.until = m.t + 10;
    return;
  }
  hold(e, e.location, eyeOf(player));
  if (m.t >= m.until) finish(m, e, player);
}

// ================================================================ dispatch
const STEP = {
  charge: stepCharge, trickery: stepTrickery, counter: stepCounter, invisible: stepInvisible,
  thorns: stepThorns, smoke: stepSmoke, kneel: stepKneel, swap: stepSwap,
};

export const MOVE_KINDS = {
  exe: ["charge", "trickery", "counter", "invisible", "thorns", "smoke", "swap"],
  x: ["charge", "trickery", "counter", "invisible", "kneel", "smoke"],
};

function startMove(kind, e, player, who) {
  if (kind === "charge") return startCharge(e, player, who);
  if (kind === "trickery") return startTrickery(e, player, who);
  if (kind === "counter") return startCounter(e, player, who);
  if (kind === "invisible") return startInvisible(e, player, who);
  if (kind === "thorns" && who === "exe") return startThorns(e, player);
  if (kind === "kneel" && who === "x") return startKneel(e, player);
  if (kind === "smoke") return startSmoke(e, player, who);
  if (kind === "swap" && who === "exe") return startSwap(e, player);
  return false;
}

function choose(list, e) {
  const last = lastMove.get(e.id);
  const pool = list.filter((k) => k !== last);
  return pick(pool.length ? pool : list);
}

function useExeMove(e, player, d, rage) {
  if (active.has(e.id) || struggles.has(player.id)) return false;
  const o = [];
  if (d > 6 && d < 26) o.push("charge", "charge");
  if (d < 22 && ready(player, "exe:trickery", 600)) o.push("trickery");
  if (d < 11) o.push("counter", "counter");
  if (d > 5 && ready(player, "exe:invisible", 500)) o.push("invisible");
  if (d < 16 && safe(() => player.isOnGround, true) && ready(player, "exe:thorns", 400)) o.push("thorns");
  if (d > 4 && d < 20 && ready(player, "exe:swap", 500)) o.push("swap");
  o.push("smoke");
  if (rage) o.push("charge", "invisible");
  return startMove(choose(o, e), e, player, "exe");
}

function useXMove(e, player, d, rage, weak) {
  if (active.has(e.id) || struggles.has(player.id)) return false;
  const o = [];
  const kneel = d < 12 && ready(player, "x:kneel", 400);
  if (d > 5 && d < 24) o.push("charge", "charge");
  if (d < 20 && ready(player, "x:trickery", 600)) o.push("trickery");
  if (d < 10) o.push("counter", "counter");
  if (d > 6 && ready(player, "x:invisible", 500)) o.push("invisible");
  if (kneel) o.push("kneel");
  o.push("smoke");
  if (weak && kneel) o.push("kneel");
  if (rage) o.push("charge", "trickery");
  return startMove(choose(o, e), e, player, "x");
}

/** For testing (/scriptevent sonicexe:move): make him do one move now. */
export function forceMove(e, player, who, kind) {
  if (!isValid(e) || !isValid(player)) return false;
  const old = active.get(e.id);
  if (old) finish(old, e, world.getEntity(old.playerId));
  return startMove(kind, e, player, who);
}

/** /scriptevent sonicexe:move <exe|x> <move>: he comes (hunting) and does that move. */
export function testMove(player, who, kind) {
  if (!MOVE_KINDS[who]?.includes(kind)) {
    say(player, `§7Moves: exe ${MOVE_KINDS.exe.join(", ")} | x ${MOVE_KINDS.x.join(", ")}`);
    return false;
  }
  const find = () => (who === "exe" ? findExe(player, 48) : findX(player, 48));
  let e = find();
  const sc = e && (who === "exe" ? exeScenes : xScenes).get(e.id);
  if (!e || sc?.kind !== "hunt") {
    if (who === "exe") startHunt(player, 60, false, e);
    else xHunt(player, 60, false, e);
    e = find();
  }
  return !!e && forceMove(e, player, who, kind);
}

export function isMoveClone(id) {
  return clones.has(id);
}

export function isMoving(e) {
  return !!e && active.has(e.id);
}

/** Runs every 2 ticks. */
export function movesFastTick() {
  for (const [id, m] of [...active]) {
    const e = world.getEntity(id);
    const player = world.getEntity(m.playerId);
    if (!isValid(e) || !isValid(player) || hp(player) <= 0 || player.dimension.id !== e.dimension.id) {
      finish(m, isValid(e) ? e : undefined, isValid(player) ? player : undefined);
      continue;
    }
    try {
      STEP[m.kind](m, e, player);
    } catch (err) {
      console.warn(`[Sonic.exe] move ${m.kind}: ${err}`);
      finish(m, e, player);
    }
    m.t += 2;
  }
  for (const [pid, s] of [...struggles]) {
    const p = world.getEntity(pid);
    if (!isValid(p)) {
      struggles.delete(pid);
      continue;
    }
    pollStruggle(p, s);
    if (s.done) continue;
    if (now() >= s.until) endStruggle(p, s, false);
    else if (now() % 10 < 2) showStruggle(p, s);
  }
  for (const [pid, loc] of [...holds]) {
    const p = world.getEntity(pid);
    if (!isValid(p)) {
      holds.delete(pid);
      continue;
    }
    const l = p.location;
    if (Math.hypot(l.x - loc.x, l.z - loc.z) > 0.4) safe(() => p.teleport({ x: loc.x, y: l.y, z: loc.z }));
  }
}

/** A player respawned or left: let go of them. */
export function releaseMovesFor(player) {
  for (const [id, m] of [...active]) {
    if (m.playerId !== player.id) continue;
    finish(m, world.getEntity(id), player);
  }
  struggles.delete(player.id);
  holds.delete(player.id);
  setPinned(player, false);
}

export function clearMoves() {
  for (const [id, m] of [...active]) finish(m, world.getEntity(id), world.getEntity(m.playerId));
  for (const id of [...clones.keys()]) popClone(id, false);
  active.clear();
  struggles.clear();
  holds.clear();
}

// ================================================================ events
// Counters and "which one is real?": the hit never lands. (Before-events can't change the
// world, so they only mark the move; the fast tick acts on it.)
safe(() => world.beforeEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  if (!e || (e.typeId !== EXE_ID && e.typeId !== X_ID)) return;
  const m = active.get(e.id);
  if (!m) return;
  const by = ev.damageSource?.damagingEntity;
  if (by?.typeId !== "minecraft:player") return;
  if (m.kind === "counter" && m.phase === "stance") {
    ev.cancel = true;
    if (!m.hitBy) m.hitBy = by.id;
  } else if (m.kind === "trickery" && m.phase === "game") {
    ev.cancel = true;
    if (!m.result) m.result = "real";
  } else if (m.kind === "trickery" && (m.phase === "dark" || m.phase === "cue")) {
    ev.cancel = true;
  }
}));

// Hitting one of the copies.
safe(() => world.afterEvents.entityHitEntity.subscribe((ev) => {
  if (ev.damagingEntity?.typeId !== "minecraft:player") return;
  const id = safe(() => ev.hitEntity?.id);
  const mid = id && clones.get(id);
  if (!mid) return;
  const m = active.get(mid);
  if (m && m.phase === "game" && !m.result) {
    m.result = "clone";
    m.wrong = id;
  }
}));

// Struggling: every press of SNEAK or JUMP counts.
safe(() => world.afterEvents.playerButtonInput.subscribe((ev) => {
  if (String(ev.newButtonState) !== "Pressed") return;
  const p = ev.player;
  const s = p && struggles.get(p.id);
  if (!s || s.done) return;
  s.evt = true;
  press(p, s);
}));

function endMoveOf(e) {
  const m = e && active.get(e.id);
  if (m) finish(m, e, world.getEntity(m.playerId));
}

exeHooks.useMove = (e, player, d, rage) => chance(0.55) && useExeMove(e, player, d, rage);
exeHooks.moveBusy = (e) => active.has(e.id);
exeHooks.endMove = endMoveOf;
xHooks.useMove = (x, player, d, rage, weak) => chance(0.55) && useXMove(x, player, d, rage, weak);
xHooks.moveBusy = (x) => active.has(x.id);
xHooks.endMove = endMoveOf;
