// The dread: what makes both of them unbearable over time.
//   * Stalking that escalates like the Dweller. Every player has a hidden dread level that keeps rising:
//       stage 1  glimpses at the edge of your sight that are gone before you get close (Herobrine)
//       stage 2  peeking around corners, eyes in the dark, sounds that aren't real, waiting by your bed
//       stage 3  done hiding: crawling at you, lightning reveals, in your face
//   * Herobrine-style signs left in your world: stripped trees, 2x2 tunnels, pyramids, shrines,
//     a grave with your name on it, giant words. Natural blocks only; never your builds.
//   * Omnipotence: every animal turns to stare at you, the sky bleeds, storms on command.
// Everything here works for both of them: who = "exe" (Sonic.exe) or "x" (Xoniezer).
import { world, system, HudVisibility } from "@minecraft/server";
import {
  EXE_ID, TV_ID, rand, randInt, pick, chance, now, safe, after, isValid, dist, flatDir, facing, isWatching, lineOfSight,
  passable, findGround, spotAround, moveTo, sound, soundAt, voice, title, actionBar, say, exeSays, exeWhispers,
  effect, clearEffect, fade, redFlash, particle, perm, setBlock, allPlayers, prettyItem, isCreative,
} from "./util.js";
import { config, worldState, pdata, markDirty, isNight, absTime } from "./store.js";
import { scenes as exeScenes, summonExeAt, setAction, endScene, lock, jumpscare, registerSceneKind } from "./exe.js";
import { X_ID, summonX, xScenes, setXAction, dismissX, registerXSceneKind, xSays, xAwake } from "./xoniezer.js";
import { remember } from "./lines.js";

const brut = () => config().brutality;
let hooks = {};
/** main.js passes { tvTalk } (lives in director.js, which imports this module). */
export function setDreadHooks(h) {
  hooks = { ...hooks, ...h };
}

export const WHO = {
  exe: {
    summon: (p, spot) => summonExeAt(p, spot),
    scenes: exeScenes,
    act: (e, a, t) => setAction(e, a, t),
    gone: (e, laugh = false, silent = true) => endScene(e, laugh, silent),
    say: (p, t, v) => exeSays(p, t, v),
    whisper: (p, t) => exeWhispers(p, t),
    laugh: "sonicexe.laugh", giggle: "sonicexe.giggle", eyes: "sonicexe:eyes_red",
    voices: ["i_see_you", "behind_you", "hello", "watching", "too_late", "found_you"],
  },
  x: {
    summon: (p, spot) => summonX(p, spot),
    scenes: xScenes,
    act: (e, a, t) => setXAction(e, a, t),
    gone: (e, laugh = false, silent = true) => dismissX(e, laugh, silent),
    say: (p, t, v) => xSays(p, t, v),
    whisper: (p, t) => say(p, `§8§o<Xoniezer> whispers to you: ${t}`),
    laugh: "sonicexe.xlaugh", giggle: "sonicexe.xlaugh", eyes: "sonicexe:eyes_white",
    voices: ["x_see", "x_behind", "x_found", "x_watch", "x_closer", "x_cant_hide"],
  },
};

/** Who is haunting right now. */
export function activeWho() {
  const c = config();
  const ws = worldState();
  const out = [];
  if (!c.enabled) return out;
  if (ws.awakened && !((ws.banishTicks ?? 0) > 0)) out.push("exe");
  if (c.xEnabled && xAwake() && !((ws.xBanishTicks ?? 0) > 0)) out.push("x");
  return out;
}

// ================================================================ dread level
export function dreadOf(player) {
  return pdata(player).dread ?? 0;
}

export function stageOf(player) {
  const d = dreadOf(player);
  return d >= 70 ? 3 : d >= 30 ? 2 : 1;
}

export function addDread(player, amount) {
  const d = pdata(player);
  const before = stageOf(player);
  d.dread = Math.max(0, Math.min(100, (d.dread ?? 0) + amount));
  markDirty(player);
  const st = stageOf(player);
  if (st > before) announceStage(player, st);
}

export function setDread(player, value) {
  pdata(player).dread = Math.max(0, Math.min(100, value));
  markDirty(player);
}

function announceStage(player, st) {
  if (st === 2) {
    actionBar(player, "§8You feel like something is getting closer.");
    sound(player, "sonicexe.fx.breath", 0.8, 0.7);
  } else if (st === 3) {
    title(player, " ", "§4it's done hiding", 50);
    sound(player, "sonicexe.laugh_glitch", 0.7, 1);
  }
}

/** Runs every 20 ticks. */
export function dreadTick() {
  const act = activeWho();
  if (!act.length) return;
  const c = config();
  for (const p of allPlayers()) {
    let perMinute = 0.6 + c.brutality * 0.25;
    if (isNight()) perMinute *= 1.6;
    if (p.dimension.id === "minecraft:overworld" && p.location.y < 45) perMinute *= 1.3;
    if (act.length === 2) perMinute *= 1.25;
    if (pdata(p).inRift) perMinute *= 2;
    addDread(p, perMinute / 60);
    safe(() => sleepTick(p, act));
    safe(() => shrineTick(p));
  }
}

// ================================================================ helpers
export function hideHud(player, ticks) {
  safe(() => player.onScreenDisplay.setHudVisibility(HudVisibility.Hide));
  after(ticks, () => isValid(player) && safe(() => player.onScreenDisplay.setHudVisibility(HudVisibility.Reset)));
}

function headOf(e) {
  return { x: e.location.x, y: e.location.y + 1.9, z: e.location.z };
}

function sees(player, e, cos = 0.965) {
  const h = headOf(e);
  return isWatching(player, h, cos) && lineOfSight(player.dimension, player.getHeadLocation(), h);
}

/** He is suddenly in your face. */
export function scareFace(player, who, e) {
  if (!config().jumpscares) return;
  if (who === "exe") return jumpscare(player, e);
  title(player, "§5THERE YOU ARE", "§8no mercy", 25);
  sound(player, "sonicexe.fx.jumpscare", 1, 1);
  voice(player, "x_found");
  effect(player, "darkness", 80);
  effect(player, "slowness", 30, 2);
  redFlash(player);
  if (e) setXAction(e, "lunge", 14);
}

export function hurt(player, e, amount) {
  if (isCreative(player)) return;
  safe(() => player.applyDamage(amount, { cause: "entityAttack", damagingEntity: e }));
}

/** A ground spot partway between the player and a location. */
function between(player, loc, frac) {
  const p = player.location;
  return findGround(player.dimension, p.x + (loc.x - p.x) * frac, loc.y, p.z + (loc.z - p.z) * frac, 4, 8);
}

function startScene(player, who, e, sc, lockTicks) {
  safe(() => e.triggerEvent("sonicexe:stalk"));
  WHO[who].scenes.set(e.id, { who, playerId: player.id, ...sc });
  lock(player, lockTicks);
}

// ================================================================ scenes with him in them
/** Herobrine: far away, at the edge of what you can see. Gone before you ever get close. */
export function glimpse(player, who) {
  const spot = spotAround(player, rand(36, 54), rand(-45, 45), 15, 14) ?? spotAround(player, rand(26, 36), 0, 80);
  if (!spot) return false;
  const e = WHO[who].summon(player, spot);
  if (!e) return false;
  WHO[who].act(e, "none", 1);
  startScene(player, who, e, { kind: "glimpse", until: now() + 20 * 40, seen: 0, steps: 0, nextStep: now() + 20 * 10 }, 20 * 40);
  return true;
}

function glimpseTick(e, sc, player) {
  const W = WHO[sc.who];
  if (now() > sc.until || dist(e.location, player.location) < 20) return W.gone(e);
  if (sees(player, e, 0.975)) {
    sc.seen += 10;
    if (sc.seen >= 40) {
      if (chance(0.25)) W.whisper(player, pick(["You saw me.", "Did you see that?", "Look again."]));
      return W.gone(e);
    }
  } else if (stageOf(player) >= 2 && now() >= sc.nextStep && sc.steps < 2) {
    // every time you look away he is a little closer
    sc.nextStep = now() + 20 * 8;
    sc.steps++;
    const spot = between(player, e.location, 0.65);
    if (spot) moveTo(e, spot, e.dimension, player.getHeadLocation());
  }
}

/** A spot right behind something solid (a trunk, a wall), leaning out so half of him shows. */
function coverSpot(player, minD, maxD) {
  const dim = player.dimension;
  const p = player.location;
  const f = facing(player);
  const base = Math.atan2(f.z, f.x);
  for (let i = 0; i < 24; i++) {
    const a = base + rand(-1.2, 1.2), d = rand(minD, maxD);
    const s = findGround(dim, p.x + Math.cos(a) * d, p.y, p.z + Math.sin(a) * d, 4, 6);
    if (!s) continue;
    const to = flatDir(s, p);
    const cx = Math.floor(s.x + to.x), cz = Math.floor(s.z + to.z);
    const c1 = safe(() => dim.getBlock({ x: cx, y: s.y, z: cz }));
    const c2 = safe(() => dim.getBlock({ x: cx, y: s.y + 1, z: cz }));
    if (!c1 || !c2 || passable(c1) || passable(c2) || c1.isLiquid || /leaves/.test(c1.typeId)) continue;
    const r = { x: -to.z, z: to.x };
    for (const side of chance(0.5) ? [1, -1] : [-1, 1]) {
      const ox = s.x + r.x * side * 0.75, oz = s.z + r.z * side * 0.75;
      const fb = safe(() => dim.getBlock({ x: Math.floor(ox), y: s.y + 1, z: Math.floor(oz) }));
      if (fb && passable(fb)) {
        return { x: ox, y: s.y, z: oz, hide: { x: s.x - r.x * side * 0.3, y: s.y, z: s.z - r.z * side * 0.3 } };
      }
    }
  }
  return undefined;
}

/** He peeks at you from behind a corner, head tilted. Look at him and he slides back out of sight. */
export function peek(player, who) {
  const cs = coverSpot(player, 9, 18);
  if (!cs) return false;
  const e = WHO[who].summon(player, cs);
  if (!e) return false;
  WHO[who].act(e, "peek", 20 * 30);
  startScene(player, who, e, { kind: "peek", until: now() + 20 * 30, seen: 0, hide: cs.hide }, 20 * 30);
  soundAt(player.dimension, "sonicexe.fx.breath", e.location, 0.8, 0.5);
  return true;
}

function peekTick(e, sc, player) {
  const W = WHO[sc.who];
  if (sc.hiding) return;
  if (now() > sc.until) return W.gone(e);
  const d = dist(e.location, player.location);
  if (d < 6) {
    if (stageOf(player) >= 3) {
      scareFace(player, sc.who, e);
      hurt(player, e, 2 + brut());
      return W.gone(e, true, false);
    }
    runAway(player, e.location);
    return W.gone(e);
  }
  if (sees(player, e, 0.96)) {
    sc.seen += 10;
    if (sc.seen >= 20) {
      sc.hiding = true;
      moveTo(e, sc.hide, e.dimension, player.getHeadLocation());
      W.act(e, "none", 1);
      after(14, () => isValid(e) && W.gone(e));
      if (chance(0.3)) after(30, () => isValid(player) && sound(player, W.giggle, 1.2, 0.35, sc.hide));
    }
  }
}

function runAway(player, from) {
  const dim = player.dimension;
  const dir = flatDir(player.location, from);
  for (let i = 0; i < 7; i++) {
    after(i * 3, () => soundAt(dim, "step.grass", { x: from.x + dir.x * i * 1.6, y: from.y, z: from.z + dir.z * i * 1.6 }, 1.1, 0.9));
  }
}

/** He waits somewhere: by your bed, outside your door, right behind you. */
export function standAt(player, who, spot, opts = {}) {
  if (!spot) return false;
  const e = WHO[who].summon(player, spot);
  if (!e) return false;
  WHO[who].act(e, opts.action ?? "none", opts.ticks ?? 1);
  startScene(player, who, e, {
    kind: "stand", until: now() + (opts.ticks ?? 20 * 90), seen: 0, near: opts.near ?? 4, mode: opts.mode ?? "quiet", line: opts.line,
  }, opts.ticks ?? 20 * 90);
  return e;
}

function standTick(e, sc, player) {
  const W = WHO[sc.who];
  if (now() > sc.until) return W.gone(e);
  const d = dist(e.location, player.location);
  const seen = sees(player, e, 0.93);
  if (seen) sc.seen += 10;
  const scare = sc.mode === "scare" || stageOf(player) >= 3;
  if (d < sc.near || (sc.mode === "scare" && seen) || sc.seen >= 30) {
    if (sc.line && config().chat) W.say(player, sc.line);
    if (scare && (d < sc.near + 2 || sc.mode === "scare")) {
      scareFace(player, sc.who, e);
      return W.gone(e, true, false);
    }
    return W.gone(e);
  }
}

export function summonBehind(player, who) {
  const spot = spotAround(player, 1.8, 180, 15);
  if (!spot) return false;
  return !!standAt(player, who, spot, { mode: "scare", near: 1.1, ticks: 20 * 6 });
}

/** Night, and he is waiting by your bed. */
export function house(player, who) {
  const sp = safe(() => player.getSpawnPoint());
  if (!sp || sp.dimension?.id !== player.dimension.id) return false;
  const d = dist(sp, player.location);
  if (d < 10 || d > 64) return false;
  const spot = findGround(player.dimension, sp.x + rand(-1.5, 1.5), sp.y, sp.z + rand(-1.5, 1.5), 2, 3);
  return !!standAt(player, who, spot, {
    mode: "quiet", near: 4, ticks: 20 * 120,
    line: pick(["I was waiting for you.", "I like your bed.", "You took so long to come home.", "I've been standing here all day."]),
  });
}

/** Outside one of your doors, looking in. */
export function doorway(player, who) {
  const dim = player.dimension;
  const p = player.location;
  const doors = [];
  for (let dx = -14; dx <= 14 && doors.length < 6; dx++) {
    for (let dz = -14; dz <= 14 && doors.length < 6; dz++) {
      for (let dy = -3; dy <= 3; dy++) {
        const b = safe(() => dim.getBlock({ x: Math.floor(p.x) + dx, y: Math.floor(p.y) + dy, z: Math.floor(p.z) + dz }));
        if (b && /door/.test(b.typeId) && !/trap/.test(b.typeId) && safe(() => b.permutation.getState("upper_block_bit"), true) === false) doors.push(b);
      }
    }
  }
  if (!doors.length) return false;
  const door = pick(doors);
  const l = door.location;
  const cands = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([ox, oz]) => findGround(dim, l.x + ox + 0.5, l.y, l.z + oz + 0.5, 1, 1))
    .filter(Boolean)
    .sort((a, b) => dist(b, p) - dist(a, p));
  if (!cands.length) return false;
  return !!standAt(player, who, cands[0], { mode: "quiet", near: 2.5, ticks: 20 * 90, line: chance(0.5) ? "Knock knock." : undefined });
}

/** Lightning: in every flash he is closer. */
export function lightning(player, who) {
  if (player.dimension.id !== "minecraft:overworld") return false;
  const W = WHO[who];
  const st = stageOf(player);
  const dists = st >= 3 ? [24, 13, 4] : [26, 14];
  safe(() => player.dimension.setWeather("Thunder", 20 * 90));
  lock(player, dists.length * 55 + 40);
  hideHud(player, dists.length * 55 + 30);
  dists.forEach((d, i) => after(i * 55 + 10, () => {
    if (!isValid(player)) return;
    sound(player, "ambient.weather.thunder", rand(0.8, 1.0), 1);
    sound(player, "ambient.weather.lightning.impact", 1, 0.5);
    fade(player, 0.92, 0.92, 1.0, 0.03, 0.08, 0.6);
    const spot = spotAround(player, d, 0, 18);
    if (!spot) return;
    const e = W.summon(player, spot);
    if (!e) return;
    W.act(e, i === dists.length - 1 ? "point" : "none", 20);
    W.scenes.set(e.id, { kind: "flash", who, playerId: player.id, until: now() + 16 });
    after(16, () => isValid(e) && W.gone(e));
    if (i === dists.length - 1 && st >= 3) after(5, () => isValid(player) && scareFace(player, who, e));
  }));
  return true;
}

function flashTick(e, sc) {
  if (now() > sc.until) WHO[sc.who].gone(e);
}

// ---------------------------------------------------------------- crawling (moved every 2 ticks)
const crawlers = new Map(); // entity id -> who

/** From the dark, on all fours. He only moves when you're not looking. */
export function crawl(player, who) {
  const spot = spotAround(player, rand(18, 26), 0, 70, 14);
  if (!spot) return false;
  const e = WHO[who].summon(player, spot);
  if (!e) return false;
  WHO[who].act(e, "crawl", 20 * 30);
  startScene(player, who, e, { kind: "crawl", until: now() + 20 * 25, watched: 0, nextStep: 0 }, 20 * 26);
  crawlers.set(e.id, who);
  soundAt(player.dimension, "mob.spider.step", e.location, 0.5, 1);
  return true;
}

function crawlTick(e, sc) {
  if (now() > sc.until) {
    crawlers.delete(e.id);
    WHO[sc.who].gone(e);
  }
}

function crawlStep(e, who) {
  const W = WHO[who];
  const sc = W.scenes.get(e.id);
  if (!sc || sc.kind !== "crawl") return crawlers.delete(e.id);
  const player = world.getEntity(sc.playerId);
  if (!isValid(player) || player.dimension.id !== e.dimension.id) {
    crawlers.delete(e.id);
    return W.gone(e);
  }
  const d = dist(e.location, player.location);
  if (d < 1.7) {
    crawlers.delete(e.id);
    scareFace(player, who, e);
    hurt(player, e, 4 + brut());
    return W.gone(e, true, false);
  }
  const watched = isWatching(player, { x: e.location.x, y: e.location.y + 0.6, z: e.location.z }, 0.94);
  if (watched) {
    sc.watched += 2;
    // He stops when you look at him... until he doesn't.
    if (sc.watched < 50 || stageOf(player) < 3) return;
  }
  const speed = sc.watched >= 50 ? 0.95 : 0.6;
  const dir = flatDir(e.location, player.location);
  const nx = e.location.x + dir.x * speed, nz = e.location.z + dir.z * speed;
  const g = findGround(e.dimension, nx, e.location.y, nz, 2, 3);
  if (!g) {
    crawlers.delete(e.id);
    return W.gone(e);
  }
  safe(() => e.teleport({ x: nx, y: g.y, z: nz }, { facingLocation: player.getHeadLocation() }));
  if (now() % 6 === 0) soundAt(e.dimension, "mob.spider.step", e.location, rand(0.45, 0.6), 0.9);
}

// ================================================================ no body at all
// ---------------------------------------------------------------- eyes in the dark
const eyesAt = new Map(); // player id -> { who, loc, until, dimId, stare }

function isDark(dim, loc) {
  const light = safe(() => dim.getLightLevel({ x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) }), 15) ?? 15;
  if (light <= 5) return true;
  // outdoors the light level counts the sky even at night, so the night itself is dark enough
  return dim.id === "minecraft:overworld" && isNight();
}

export function eyes(player, who) {
  const dim = player.dimension;
  const p = player.location;
  const f = facing(player);
  const base = Math.atan2(f.z, f.x);
  for (let i = 0; i < 16; i++) {
    const a = base + rand(-1.6, 1.6), d = rand(8, 16);
    const g = findGround(dim, p.x + Math.cos(a) * d, p.y, p.z + Math.sin(a) * d, 4, 6);
    if (!g) continue;
    const loc = { x: g.x, y: g.y + 1.65, z: g.z };
    if (!isDark(dim, loc) || !lineOfSight(dim, player.getHeadLocation(), loc)) continue;
    eyesAt.set(player.id, { who, loc, until: now() + 20 * randInt(8, 14), dimId: dim.id, stare: 0 });
    lock(player, 20 * 12);
    if (chance(0.5)) after(30, () => isValid(player) && sound(player, "sonicexe.fx.breath", 0.7, 0.4, loc));
    return true;
  }
  return false;
}

function eyesStep(player, ey) {
  const W = WHO[ey.who];
  if (!isValid(player) || player.dimension.id !== ey.dimId || now() > ey.until) return eyesAt.delete(player.id);
  if (dist(player.location, ey.loc) < 5) {
    eyesAt.delete(player.id);
    runAway(player, ey.loc);
    if (chance(0.4)) W.whisper(player, pick(["Too close.", "Not yet.", "Almost."]));
    return;
  }
  if (isWatching(player, ey.loc, 0.97)) ey.stare += 10;
  // stage 3: stare back too long and they come at you
  if (ey.stare >= 30 && stageOf(player) >= 3 && chance(0.5) && config().jumpscares) {
    eyesAt.delete(player.id);
    const g = findGround(player.dimension, ey.loc.x, ey.loc.y - 1.6, ey.loc.z, 1, 3);
    const e = g && W.summon(player, g);
    if (e) {
      W.act(e, "crawl", 20 * 20);
      startScene(player, ey.who, e, { kind: "crawl", until: now() + 20 * 15, watched: 60, nextStep: 0 }, 20 * 16);
      crawlers.set(e.id, ey.who);
    }
    return;
  }
  if (!chance(0.12)) particle(player.dimension, W.eyes, ey.loc); // blink now and then
}

// ---------------------------------------------------------------- footsteps behind you
function stepSound(player) {
  const below = safe(() => player.dimension.getBlock({ x: Math.floor(player.location.x), y: Math.floor(player.location.y) - 1, z: Math.floor(player.location.z) })?.typeId, "") ?? "";
  if (/grass|dirt|podzol|mycelium|moss|mud/.test(below)) return "step.grass";
  if (/sand/.test(below)) return "step.sand";
  if (/gravel/.test(below)) return "step.gravel";
  if (/plank|log|wood|stem/.test(below)) return "step.wood";
  if (/snow/.test(below)) return "step.snow";
  return "step.stone";
}

export function footsteps(player, who) {
  const W = WHO[who];
  const dim = player.dimension;
  const snd = stepSound(player);
  const n = 9;
  for (let i = 0; i < n; i++) {
    after(i * 7, () => {
      if (!isValid(player)) return;
      const f = facing(player);
      const d = 13 - i * 1.35;
      const p = player.location;
      soundAt(dim, snd, { x: p.x - f.x * d, y: p.y, z: p.z - f.z * d }, rand(0.85, 1.0), 1);
    });
  }
  lock(player, n * 7 + 30);
  after(n * 7 + 8, () => {
    if (!isValid(player)) return;
    if (stageOf(player) >= 3 && chance(0.55)) summonBehind(player, who);
    else if (chance(0.45)) W.whisper(player, pick(["Don't turn around.", "Keep walking.", "I'm right behind you.", "Shh."]));
  });
  return true;
}

// ---------------------------------------------------------------- sounds that aren't real
const MIMIC = [
  { s: "random.door_open", p: 0.9, then: "random.door_close", gap: 30 },
  { s: "random.chestopen", p: 0.95, then: "random.chestclosed", gap: 25 },
  { s: "random.fuse", p: 1.0 },
  { s: "dig.stone", p: 1.0, n: 7, gap: 5, then: "random.break" },
  { s: "random.eat", p: 1.0, n: 5, gap: 4, then: "random.burp" },
  { s: "mob.cow.say", p: 0.4 },
  { s: "mob.villager.idle", p: 0.5 },
  { s: "game.player.hurt", p: 1.0 },
  { s: "random.bow", p: 0.95 },
  { s: "mob.zombie.say", p: 0.55 },
];

export function mimic(player, who) {
  const dim = player.dimension;
  const underground = player.location.y < 50 && (safe(() => dim.getSkyLightLevel(player.getHeadLocation()), 15) ?? 15) === 0;
  const m = underground && chance(0.5) ? MIMIC[3] : pick(MIMIC);
  const spot = spotAround(player, rand(5, 9), rand(110, 250), 20) ?? player.location;
  const n = m.n ?? 1;
  for (let i = 0; i < n; i++) after(i * (m.gap ?? 5), () => soundAt(dim, m.s, spot, m.p * rand(0.97, 1.03), 1));
  if (m.then) after(n * (m.gap ?? 5) + (m.n ? 4 : m.gap ?? 20), () => soundAt(dim, m.then, spot, m.p, 1));
  if (stageOf(player) >= 2 && chance(0.35)) after(n * 6 + 50, () => isValid(player) && sound(player, WHO[who].giggle, 1.1, 0.35, spot));
  return true;
}

// ---------------------------------------------------------------- every animal turns to look at you
const staring = new Map(); // player id -> { who, ids, until }
const NOT_MOBS = /item|xp_orb|arrow|boat|minecart|armor_stand|painting|leash|fishing|ender_crystal|lightning|tnt|falling_block|snowball|egg$|ender_pearl|potion|fireball|wind_charge|area_effect|shulker_bullet|thrown_trident|evocation_fang|firework|eye_of_ender|text_display|agent/;

function isMob(e) {
  return e.typeId !== "minecraft:player" && !e.typeId.startsWith("sonicexe:") && !NOT_MOBS.test(e.typeId) &&
    safe(() => !!e.getComponent("minecraft:health"), false);
}

export function stare(player, who) {
  const mobs = (safe(() => player.dimension.getEntities({ location: player.location, maxDistance: 28 }), []) ?? []).filter(isMob).slice(0, 30);
  if (mobs.length < 2) return false;
  for (const m of mobs) effect(m, "slowness", 200, 255);
  staring.set(player.id, { who, ids: mobs.map((m) => m.id), until: now() + 160 });
  sound(player, who === "x" ? "sonicexe.fx.x_strings" : "sonicexe.fx.breath", 0.7, 0.8);
  after(50, () => isValid(player) && actionBar(player, who === "x" ? "§5Every one of them is on my strings." : "§8Why are they all looking at you?"));
  lock(player, 170);
  return true;
}

function stareStep(player, s) {
  const mobs = s.ids.map((id) => world.getEntity(id)).filter((m) => isValid(m) && m.dimension.id === player.dimension.id);
  if (!isValid(player) || now() > s.until) {
    staring.delete(player.id);
    for (const m of mobs) {
      clearEffect(m, "slowness");
      // stage 3: and then they all take one step toward you
      if (isValid(player) && stageOf(player) >= 3) {
        const dir = flatDir(m.location, player.location);
        safe(() => m.teleport({ x: m.location.x + dir.x * 1.5, y: m.location.y, z: m.location.z + dir.z * 1.5 }, { facingLocation: player.getHeadLocation() }));
      }
    }
    if (isValid(player)) sound(player, WHO[s.who].giggle, 0.9, 0.5);
    return;
  }
  const head = player.getHeadLocation();
  for (const m of mobs) safe(() => m.teleport(m.location, { facingLocation: head }));
}

// ---------------------------------------------------------------- the sky is his
export function bleedSky(player, who) {
  if (player.dimension.id !== "minecraft:overworld") return false;
  const fog = who === "x" ? "sonicexe:x_fog" : "sonicexe:rift_fog";
  safe(() => player.runCommand(`fog @s push ${fog} sonicexe_bleed`));
  after(20 * 40, () => isValid(player) && safe(() => player.runCommand("fog @s remove sonicexe_bleed")));
  if (config().music) safe(() => player.playMusic(who === "x" ? "sonicexe.music.x_realm" : "sonicexe.music.haunt", { fade: 2, volume: 0.8 }));
  if (who === "x") {
    const l = player.location;
    const eye = safe(() => player.dimension.spawnEntity("sonicexe:sky_eye", { x: l.x + rand(-20, 20), y: Math.min(300, l.y + 45), z: l.z - 60 }));
    if (eye) after(20 * 40, () => isValid(eye) && safe(() => eye.remove()));
  }
  after(40, () => isValid(player) && WHO[who].say(player, who === "x" ? "Your sky was always gray. You just never noticed." : "My sky. My world. Our world now."));
  return true;
}

// ================================================================ Herobrine signs (natural blocks only)
const NATURAL = /^minecraft:(grass_block|grass|dirt|coarse_dirt|podzol|mycelium|rooted_dirt|dirt_with_roots|sand|red_sand|gravel|stone|granite|diorite|andesite|deepslate|tuff|calcite|clay|mud|moss_block|snow|terracotta|[a-z_]+_terracotta|sandstone|red_sandstone|netherrack|soul_sand|soul_soil|basalt|blackstone|end_stone|dripstone_block|packed_ice|grass_path|sculk)$/;
const PLANTS = /(short_grass|tallgrass|tall_grass|fern|dead_?bush|snow_layer|flower|poppy|dandelion|tulip|orchid|allium|bluet|daisy|cornflower|lily_of_the_valley|leaf_litter|pink_petals|wildflowers|bush$)/;
const STONEISH = /^minecraft:(stone|deepslate|granite|diorite|andesite|tuff|dirt|gravel|calcite|clay|dripstone_block)$/;

const airlike = (b) => !!b && !b.isLiquid && (b.isAir || PLANTS.test(b.typeId));

/** Top natural ground block near y in this column, with room above. */
function groundY(dim, x, z, nearY) {
  for (let y = Math.floor(nearY) + 6; y >= Math.floor(nearY) - 10; y--) {
    const b = safe(() => dim.getBlock({ x, y, z }));
    if (!b) return undefined;
    if (b.isAir || PLANTS.test(b.typeId)) continue;
    if (!NATURAL.test(b.typeId)) return undefined;
    return airlike(safe(() => dim.getBlock({ x, y: y + 1, z }))) ? y : undefined;
  }
  return undefined;
}

/**
 * A size x size patch of natural, nearly flat ground out of your sight, with `height` blocks of air above it.
 * Returns { x, z, g, cols } with cols[i][j] = ground height.
 */
function findSite(player, size, height, minD = 24, maxD = 44) {
  const dim = player.dimension;
  const half = Math.floor(size / 2);
  for (let t = 0; t < 12; t++) {
    const spot = spotAround(player, rand(minD, maxD), 180, 70, 3);
    if (!spot) continue;
    if (isWatching(player, spot, 0.4)) continue;
    const cx = Math.floor(spot.x), cz = Math.floor(spot.z);
    const g = groundY(dim, cx, cz, spot.y);
    if (g === undefined) continue;
    let ok = true;
    const cols = [];
    for (let i = -half; i <= half && ok; i++) {
      const row = [];
      for (let j = -half; j <= half && ok; j++) {
        const gy = groundY(dim, cx + i, cz + j, g);
        if (gy === undefined || Math.abs(gy - g) > 1) { ok = false; break; }
        for (let y = gy + 1; y <= g + height && ok; y++) if (!airlike(safe(() => dim.getBlock({ x: cx + i, y, z: cz + j })))) ok = false;
        row.push(gy);
      }
      cols.push(row);
    }
    if (ok) return { x: cx, z: cz, g, cols, half };
  }
  return undefined;
}

function laterLine(player, who, lines, p = 0.5) {
  if (!config().chat || !chance(p)) return;
  after(randInt(400, 1200), () => isValid(player) && WHO[who].say(player, pick(lines)));
}

function compass(from, to) {
  const dx = to.x - from.x, dz = to.z - from.z;
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? "east" : "west") : (dz > 0 ? "south" : "north");
}

/** Strips the leaves off trees, like he always did. */
export function stripTrees(player, who) {
  const dim = player.dimension;
  const c = spotAround(player, rand(18, 30), 180, 60, 4);
  if (!c) return false;
  const centers = [];
  for (let i = 0; i < 40 && centers.length < 3; i++) {
    const x = Math.floor(c.x + rand(-10, 10)), z = Math.floor(c.z + rand(-10, 10));
    const top = safe(() => dim.getTopmostBlock({ x, z }));
    if (!top || !/leaves/.test(top.typeId) || safe(() => top.permutation.getState("persistent_bit"), true) !== false) continue;
    if (centers.some((o) => Math.hypot(o.x - x, o.z - z) < 6)) continue;
    centers.push({ x, y: top.location.y, z });
  }
  if (!centers.length) return false;
  const job = function* () {
    let n = 0;
    for (const t of centers) {
      for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = -6; dy <= 2; dy++) {
        const b = safe(() => dim.getBlock({ x: t.x + dx, y: t.y + dy, z: t.z + dz }));
        if (b && /leaves/.test(b.typeId) && safe(() => b.permutation.getState("persistent_bit"), true) === false) safe(() => b.setType("minecraft:air"));
        if (++n % 120 === 0) yield;
      }
    }
  };
  safe(() => system.runJob(job()));
  laterLine(player, who, ["Your trees looked better like that.", "I took the leaves. I wanted to see you better.", "Look at the trees."], 0.4);
  return true;
}

/** A perfect 2x2 tunnel through the rock, with a torch at the end. */
export function tunnel(player, who) {
  const dim = player.dimension;
  const p = player.location;
  if (p.y > 50 || (safe(() => dim.getSkyLightLevel(player.getHeadLocation()), 15) ?? 15) > 0) return false;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const [ax, az] = pick(dirs);
  const [px, pz] = [az, ax]; // the second column of the 2-wide tunnel
  const sx = Math.floor(p.x) + ax * randInt(5, 8) + px * randInt(-4, 4), sz = Math.floor(p.z) + az * randInt(5, 8) + pz * randInt(-4, 4);
  const y = Math.floor(p.y);
  const len = randInt(18, 30);
  let carved = 0, i = 0;
  const air = perm("minecraft:air");
  for (; i < len; i++) {
    const cells = [];
    for (const w of [0, 1]) for (const h of [0, 1]) cells.push({ x: sx + ax * i + px * w, y: y + h, z: sz + az * i + pz * w });
    const blocks = cells.map((l) => safe(() => dim.getBlock(l)));
    if (blocks.some((b) => !b || b.isLiquid || (!b.isAir && !STONEISH.test(b.typeId)))) break;
    for (const b of blocks) if (!b.isAir) { setBlock(dim, b.location, air); carved++; }
  }
  if (carved < 8) return carved > 0;
  const end = { x: sx + ax * (i - 1), y, z: sz + az * (i - 1) };
  const floor = safe(() => dim.getBlock({ x: end.x, y: y - 1, z: end.z }));
  if (floor && !floor.isAir && !floor.isLiquid) setBlock(dim, end, perm(who === "x" ? "minecraft:soul_torch" : "minecraft:redstone_torch"));
  laterLine(player, who, ["I dug you a tunnel. Follow it.", "There's a new tunnel near you. I made it while you weren't looking.", "Do you hear digging?"], 0.5);
  return true;
}

/** A pyramid with a skull on top. */
export function pyramid(player, who) {
  const site = findSite(player, 7, 5);
  if (!site) return false;
  const dim = player.dimension;
  const m = who === "x" ? perm("minecraft:deepslate_tiles", "minecraft:deepslate_bricks", "minecraft:stone_bricks")
    : perm("minecraft:red_sandstone", "minecraft:sandstone");
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    for (let y = site.cols[i + 3][j + 3] + 1; y <= site.g; y++) setBlock(dim, { x: site.x + i, y, z: site.z + j }, m);
  }
  for (let k = 0; k < 4; k++) {
    const h = 3 - k;
    for (let i = -h; i <= h; i++) for (let j = -h; j <= h; j++) setBlock(dim, { x: site.x + i, y: site.g + 1 + k, z: site.z + j }, m);
  }
  setBlock(dim, { x: site.x, y: site.g + 5, z: site.z }, who === "x" ? perm("minecraft:skeleton_skull", "minecraft:skull")
    : perm("minecraft:wither_skeleton_skull", "minecraft:skull"));
  laterLine(player, who, [`I built something for you. ${compass(player.location, site)}.`, "Did you see the pyramid?", "Something new is standing out there."]);
  return true;
}

/** Sonic.exe: a shrine with a TV that shows his face. Xoniezer: crying obsidian, a skull and his eye-flowers. */
export function shrine(player, who) {
  const site = findSite(player, 5, 3);
  if (!site) return false;
  const dim = player.dimension;
  const g = site.g;
  const at = (i, j, dy) => ({ x: site.x + i, y: g + dy, z: site.z + j });
  if (who === "x") {
    const base = perm("minecraft:deepslate_tiles", "minecraft:deepslate_bricks");
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) setBlock(dim, at(i, j, 0), base);
    setBlock(dim, at(0, 0, 0), perm("minecraft:crying_obsidian", "minecraft:obsidian"));
    setBlock(dim, at(0, 0, 1), perm("minecraft:skeleton_skull", "minecraft:skull"));
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) setBlock(dim, at(i, j, 1), perm("minecraft:soul_lantern", "minecraft:lantern"));
    for (const [i, j] of [[-2, 0], [2, 0]]) {
      const f = safe(() => dim.spawnEntity("sonicexe:x_eye_flower", { x: site.x + i + 0.5, y: g + 1, z: site.z + j + 0.5 }));
      if (f) safe(() => f.addTag("sonicexe:shrine"));
    }
  } else {
    const base = perm("minecraft:polished_blackstone", "minecraft:blackstone");
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) setBlock(dim, at(i, j, 0), base);
    setBlock(dim, at(0, 0, 0), perm("minecraft:gold_block"));
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) setBlock(dim, at(i, j, 1), perm("minecraft:redstone_torch"));
    const tv = safe(() => dim.spawnEntity(TV_ID, { x: site.x + 0.5, y: g + 1, z: site.z + 0.5 }));
    if (tv) {
      safe(() => tv.addTag("sonicexe:shrine"));
      safe(() => tv.setProperty("sonicexe:screen", "face"));
      safe(() => tv.teleport(tv.location, { facingLocation: player.location }));
    }
  }
  const blood = perm("sonicexe:blood_puddle");
  for (let k = 0; k < 6; k++) {
    const i = pick([-2, -1, 0, 1, 2]), j = pick([-2, 2]);
    const [a, b] = chance(0.5) ? [i, j] : [j, i];
    const y = site.cols[a + 2]?.[b + 2];
    if (y !== undefined && airlike(safe(() => dim.getBlock({ x: site.x + a, y: y + 1, z: site.z + b })))) setBlock(dim, { x: site.x + a, y: y + 1, z: site.z + b }, blood);
  }
  laterLine(player, who, who === "x" ? ["I left an altar for you. Kneel at it.", `Go ${compass(player.location, site)}. My flowers are waiting.`]
    : ["I made a shrine for you. Come say hello.", `There's a TV ${compass(player.location, site)} of you. I'm on it.`], 0.6);
  return true;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A fresh grave, close behind you, with your name on it. The date is tomorrow. */
export function grave(player, who) {
  const site = findSite(player, 3, 2, 9, 16);
  if (!site) return false;
  const dim = player.dimension;
  const toP = flatDir(site, player.location);
  const [ax, az] = Math.abs(toP.x) > Math.abs(toP.z) ? [Math.sign(toP.x), 0] : [0, Math.sign(toP.z)];
  const g = site.g;
  const dirt = perm("minecraft:coarse_dirt", "minecraft:dirt");
  setBlock(dim, { x: site.x, y: g, z: site.z }, dirt);
  setBlock(dim, { x: site.x - ax, y: g, z: site.z - az }, dirt);
  if (airlike(safe(() => dim.getBlock({ x: site.x - ax * 2, y: g + 1, z: site.z - az * 2 })))) {
    setBlock(dim, { x: site.x - ax * 2, y: g + 1, z: site.z - az * 2 }, perm("minecraft:mossy_cobblestone_wall", ["minecraft:cobblestone_wall", { wall_block_type: "mossy_cobblestone" }], "minecraft:cobblestone_wall"));
  }
  const spot = { x: site.x - ax, y: g + 1, z: site.z - az };
  const yaw = (Math.atan2(-(player.location.x - spot.x), player.location.z - spot.z) * 180) / Math.PI;
  const dir = Math.floor(((yaw + 180) * 16) / 360 + 0.5) & 15;
  const sign = perm(["minecraft:standing_sign", { ground_sign_direction: dir }], "minecraft:standing_sign");
  if (setBlock(dim, spot, sign)) {
    const d = new Date(Date.now() + 86400000);
    const text = `R.I.P.\n${player.name}\n${MONTHS[d.getMonth()]} ${d.getDate()}\n${who === "x" ? "no mercy" : "see you soon"}`;
    after(2, () => safe(() => dim.getBlock(spot).getComponent("minecraft:sign").setText(text)));
  }
  setBlock(dim, { x: site.x, y: g + 1, z: site.z }, perm("minecraft:poppy", ["minecraft:red_flower", { flower_type: "poppy" }]));
  laterLine(player, who, ["I dug you a grave. It has your name on it.", "Did you read the date?", "Turn around. I made you something."], 0.6);
  return true;
}

// 3x5 block letters (M and N are wider)
const FONT = {
  R: ["##.", "#.#", "##.", "#.#", "#.#"], U: ["#.#", "#.#", "#.#", "#.#", "###"], N: ["#..#", "##.#", "#.##", "#..#", "#..#"],
  E: ["###", "#..", "##.", "#..", "###"], X: ["#.#", "#.#", ".#.", "#.#", "#.#"], H: ["#.#", "#.#", "###", "#.#", "#.#"],
  I: ["###", ".#.", ".#.", ".#.", "###"], L: ["#..", "#..", "#..", "#..", "###"], O: ["###", "#.#", "#.#", "#.#", "###"],
  K: ["#.#", "##.", "#..", "##.", "#.#"], M: ["#...#", "##.##", "#.#.#", "#...#", "#...#"],
};
const WORDS = { exe: ["RUN", "EXE", "HI", "HELLO"], x: ["KNEEL", "MINE", "X"] };

/** Giant words standing out there, facing you. */
export function words(player, who) {
  const word = pick(WORDS[who]);
  const glyphs = [...word].map((ch) => FONT[ch]);
  const width = glyphs.reduce((s, gl) => s + gl[0].length + 1, -1);
  const site = findSite(player, 3, 1, 26, 40);
  if (!site) return false;
  const dim = player.dimension;
  const d = flatDir(site, player.location);
  const [dx, dz] = Math.abs(d.x) > Math.abs(d.z) ? [Math.sign(d.x), 0] : [0, Math.sign(d.z)];
  const right = { x: dz, z: -dx }; // to the right of someone looking at the wall
  const cells = [];
  let col = 0;
  for (const gl of glyphs) {
    for (let c = 0; c < gl[0].length; c++, col++) {
      for (let r = 0; r < 5; r++) {
        if (gl[r][c] !== "#") continue;
        const off = col - Math.floor(width / 2);
        cells.push({ x: site.x + right.x * off, y: site.g + 1 + (4 - r), z: site.z + right.z * off });
      }
    }
    col++;
  }
  if (!cells.every((l) => airlike(safe(() => dim.getBlock(l))))) return false;
  const m = who === "x" ? perm("minecraft:crying_obsidian", "minecraft:obsidian") : perm("minecraft:red_concrete", ["minecraft:concrete", { color: "red" }], "minecraft:redstone_block");
  for (const l of cells) setBlock(dim, l, m);
  laterLine(player, who, [`Look ${compass(player.location, site)}. I wrote you something.`, "Can you read?", "Did you get my message?"], 0.6);
  return true;
}

// ================================================================ things that happen on their own
const sleeping = new Map(); // player id -> ticks asleep

function sleepTick(player, act) {
  if (!safe(() => player.isSleeping, false)) return sleeping.delete(player.id);
  const t = (sleeping.get(player.id) ?? 0) + 20;
  sleeping.set(player.id, t);
  if (t !== 40 || !config().jumpscares) return;
  const st = stageOf(player);
  if (st < 2) return;
  const night = Math.floor(absTime() / 24000);
  const d = pdata(player);
  if (d.sleepScare === night || !chance(st >= 3 ? 0.8 : 0.45)) return;
  d.sleepScare = night;
  markDirty(player);
  const who = act.includes("x") && (!act.includes("exe") || chance(0.5)) ? "x" : "exe";
  const W = WHO[who];
  const p = player.location;
  let spot;
  for (const [ox, oz] of [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) {
    spot = findGround(player.dimension, p.x + ox, p.y, p.z + oz, 1, 2);
    if (spot) break;
  }
  if (!spot) return;
  const e = standAt(player, who, spot, { mode: "quiet", near: 0.8, ticks: 20 * 6 });
  if (!e) return;
  sound(player, W.laugh, 0.9, 1, e.location);
  title(player, who === "x" ? "§5WAKE UP" : "§4WAKE UP", "", 30);
  hurt(player, e, 1); // getting hurt wakes you up
  after(10, () => isValid(player) && W.say(player, pick(["You sleep so peacefully.", "I watched you sleep.", "Don't close your eyes.", "Sweet dreams."])));
}

const shrineCd = new Map();

function shrineTick(player) {
  const tvs = safe(() => player.dimension.getEntities({ type: TV_ID, tags: ["sonicexe:shrine"], location: player.location, maxDistance: 7 }), []) ?? [];
  for (const tv of tvs) {
    if (now() - (shrineCd.get(tv.id) ?? -1e9) < 20 * 60) continue;
    shrineCd.set(tv.id, now());
    hooks.tvTalk?.(tv, player);
  }
}

// ---------------------------------------------------------------- chests and weapons
const closeScare = new Map(); // player id -> who

export function onContainerOpened(player, block) {
  if (!isValid(player) || player.typeId !== "minecraft:player") return;
  const c = safe(() => block.getComponent("minecraft:inventory")?.container);
  if (c) {
    const counts = {};
    for (let i = 0; i < (safe(() => c.size, 0) ?? 0); i++) {
      const it = safe(() => c.getItem(i));
      if (it && /diamond|emerald|netherite|gold_ingot|iron_ingot|totem|golden_apple/.test(it.typeId)) counts[prettyItem(it.typeId)] = (counts[prettyItem(it.typeId)] ?? 0) + it.amount;
    }
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const l = block.location;
    remember(player.id, "chest", { x: l.x, y: l.y, z: l.z, item: best?.[0], n: best?.[1] ?? 0, at: now() });
  }
  const dimId = player.dimension.id;
  // in their worlds every chest is theirs
  if (dimId === "sonicexe:exe_world" || dimId === "sonicexe:xoniezer_world") {
    const who = dimId === "sonicexe:xoniezer_world" ? "x" : "exe";
    if (chance(0.4)) {
      after(10, () => isValid(player) && WHO[who].say(player, pick(["That's mine.", "Put it back.", "Take it. You'll need it.", "Thief.", "Go on. Take everything. It won't save you."])));
      if (chance(0.5)) closeScare.set(player.id, who);
    }
    return;
  }
  const act = activeWho();
  if (act.length && stageOf(player) >= 2 && chance(0.04 + brut() * 0.02)) closeScare.set(player.id, pick(act));
}

/** You close the chest and he is standing right behind you. */
export function onContainerClosed(player) {
  const who = closeScare.get(player?.id);
  if (!who) return;
  closeScare.delete(player.id);
  after(4, () => isValid(player) && summonBehind(player, who));
}

const weaponLine = new Map();

export function onHotbarChange(player, item) {
  if (!item || !/sword|_axe$|^minecraft:bow$|crossbow|trident|mace/.test(item.typeId)) return;
  if (stageOf(player) < 2 || !config().chat) return;
  if (now() - (weaponLine.get(player.id) ?? -1e9) < 20 * 180) return;
  const act = activeWho();
  if (!act.length || !chance(0.2)) return;
  weaponLine.set(player.id, now());
  const name = prettyItem(item.typeId);
  after(randInt(10, 30), () => isValid(player) && WHO[pick(act)].say(player, pick([
    `Put the ${name} down.`, `A ${name}? Against me?`, "Why did you just reach for that?", "Scared?", `Your ${name} is shaking.`,
  ])));
}

// ================================================================ in their worlds
/** Extra scares while you are inside one of their worlds. */
export function realmScare(player, realm) {
  return pick([eyes, footsteps, mimic])(player, realm) !== false;
}

// ================================================================ ticking
let fastCounter = 0;

/** Runs every 2 ticks. */
export function dreadFastTick() {
  for (const [id, who] of [...crawlers]) {
    const e = world.getEntity(id);
    if (!isValid(e)) {
      crawlers.delete(id);
      continue;
    }
    safe(() => crawlStep(e, who));
  }
  if (++fastCounter % 5 !== 0) return;
  for (const [pid, ey] of [...eyesAt]) safe(() => eyesStep(world.getEntity(pid), ey));
  for (const [pid, s] of [...staring]) safe(() => stareStep(world.getEntity(pid), s));
}

for (const [kind, fn] of [["glimpse", glimpseTick], ["peek", peekTick], ["stand", standTick], ["crawl", crawlTick], ["flash", flashTick]]) {
  registerSceneKind(kind, fn);
  registerXSceneKind(kind, fn);
}

// ================================================================ event lists for both directors
const manip = (c) => c.manipulation;
const scares = (c) => c.jumpscares;

function list(who, p) {
  const id = (s) => p + s;
  return [
    { id: id("glimpse"), w: 10, st: [3, 1, 0.4], cd: 1200, run: (pl) => glimpse(pl, who) },
    { id: id("peek"), w: 8, st: [0, 2, 1.2], cd: 1500, run: (pl) => peek(pl, who) },
    { id: id("eyes"), w: 7, st: [0.6, 2, 1.5], cd: 1800, run: (pl) => eyes(pl, who) },
    { id: id("crawl"), w: 5, ok: scares, st: [0, 0.6, 2], cd: 3000, run: (pl) => crawl(pl, who) },
    { id: id("footsteps"), w: 7, st: [1.5, 1.5, 1], cd: 1200, run: (pl) => footsteps(pl, who) },
    { id: id("sounds"), w: 6, st: [1.2, 1.5, 1], cd: 900, run: (pl) => mimic(pl, who) },
    { id: id("house"), w: 5, st: [0, 1.5, 1.5], cd: 6000, run: (pl) => house(pl, who) },
    { id: id("doorway"), w: 4, st: [0, 1.5, 1.5], cd: 4000, run: (pl) => doorway(pl, who) },
    { id: id("stare"), w: 4, st: [0.6, 1.5, 1.5], cd: 4000, run: (pl) => stare(pl, who) },
    { id: id("lightning"), w: 4, ok: scares, st: [0, 1, 2], cd: 4000, run: (pl) => lightning(pl, who) },
    { id: id("sky"), w: 2, st: [0, 1, 1.5], cd: 9000, run: (pl) => bleedSky(pl, who) },
    { id: id("strip_trees"), w: 3, ok: manip, st: [1.5, 1, 1], cd: 6000, run: (pl) => stripTrees(pl, who) },
    { id: id("tunnel"), w: 3, ok: manip, st: [1, 1, 1], cd: 6000, run: (pl) => tunnel(pl, who) },
    { id: id("pyramid"), w: 2, ok: manip, st: [1, 1, 1], cd: 9000, run: (pl) => pyramid(pl, who) },
    { id: id("shrine"), w: 2, ok: manip, st: [0.5, 1.5, 1], cd: 9000, run: (pl) => shrine(pl, who) },
    { id: id("grave"), w: 2, ok: manip, st: [0, 1, 1.5], cd: 12000, run: (pl) => grave(pl, who) },
    { id: id("words"), w: 2, ok: manip, st: [0.3, 1, 1.5], cd: 12000, run: (pl) => words(pl, who) },
  ];
}

export const EXE_DREAD_EVENTS = list("exe", "");
export const X_DREAD_EVENTS = list("x", "x_");
