// Sonic.exe himself: spawning, scenes (watch / hunt / search / tag), powers,
// illusions and tentacles.
import { world, system, HudVisibility } from "@minecraft/server";
import {
  EXE_ID, ILLUSION_ID, TENTACLE_ID, rand, randInt, pick, chance, now, safe, after, isValid, dist, flatDir,
  isWatching, lineOfSight, spotAround, findGround, moveTo, sound, soundAt, voice, title, actionBar, exeSays,
  effect, clearEffect, redFlash, fade, glitchBurst, particle, setMovement, setCameraLock, setPinned, playersIn, giveItem, allPlayers, knock, shake,
} from "./util.js";
import { config, pdata, markDirty } from "./store.js";

const TAUNTS = ["§4TOO SLOW.", "§4RUN. YOUR LEGS GIVE OUT FIRST.", "§4I CAN SMELL YOU.", "§4I AM GOD.", "§4WELL. HELLO.",
  "§4NO WAY OUT. ONLY THROUGH ME.", "§4WHY RUN? YOU'LL JUST DIE TIRED.", "§4I'M IN EVERY SHADOW.", "§4I'LL WEAR YOUR BONES.",
  "§4FUN, ISN'T IT?", "§4SO FRAGILE.", "§4LOOK. AT. ME."];

/** exe entity id -> scene */
export const scenes = new Map();
/** Set by other modules: onHuntSurvived(player, "exe"), useMove / moveBusy / endMove (moves.js). */
export const exeHooks = {};
/** player id -> tick until which a scene owns that player */
const locks = new Map();
const actions = new Map(); // exe id -> tick to reset action
const dashes = new Map(); // exe id -> { playerId, ticks }
const lashes = new Map(); // exe id -> { until, next }
const tentacles = new Map(); // tentacle id -> { playerId, until, nextHit }
const illusions = new Map(); // illusion id -> { playerId, watch }
const fogged = new Set();
let lastHitMessage = 0;

export function lock(player, ticks) {
  locks.set(player.id, Math.max(locks.get(player.id) ?? 0, now() + ticks));
}
export function unlock(player) {
  locks.delete(player.id);
}
export function isBusy(player) {
  return (locks.get(player.id) ?? 0) > now();
}

const brut = () => config().brutality;

// ---------------------------------------------------------------- basics
export function setAction(exe, action, ticks = 40) {
  safe(() => exe.setProperty("sonicexe:action", action));
  if (action !== "none") actions.set(exe.id, now() + ticks);
  else actions.delete(exe.id);
}

function stateOf(e) {
  return safe(() => e.getProperty("sonicexe:state"), "stalk") ?? "stalk";
}

export function findExe(player, radius = 128) {
  const list = safe(() => player.dimension.getEntities({ type: EXE_ID, location: player.location, maxDistance: radius }), []);
  return list && list.length ? list[0] : undefined;
}

/** Spawn (or reuse) EXE near the player. */
export function summonExe(player, distance = 24, angle = 180, spread = 60) {
  const spot = spotAround(player, distance, angle, spread) ?? spotAround(player, distance * 0.6, angle, 120);
  if (!spot) return undefined;
  let exe = findExe(player, 160);
  if (exe && scenes.has(exe.id)) exe = undefined; // busy with someone else
  if (!exe) exe = safe(() => player.dimension.spawnEntity(EXE_ID, spot));
  if (!exe) return undefined;
  moveTo(exe, spot, player.dimension, player.getHeadLocation());
  return exe;
}

export function vanish(exe, laugh = true, silent = false) {
  if (!isValid(exe)) return;
  if (!silent) {
    glitchBurst(exe);
    safe(() => exe.dimension.spawnParticle("sonicexe:black_smoke", exe.location));
  }
  if (laugh) for (const p of playersIn(exe.dimension, exe.location, 40)) sound(p, "sonicexe.laugh_glitch", 1, 0.8, exe.location);
  scenes.delete(exe.id);
  actions.delete(exe.id);
  dashes.delete(exe.id);
  lashes.delete(exe.id);
  safe(() => exe.remove());
}

export function endScene(exe, laugh = true, silent = false) {
  const sc = scenes.get(exe?.id);
  if (sc) {
    const p = world.getEntity(sc.playerId);
    if (p && sc.music) safe(() => p.stopMusic());
    if (p) unlock(p);
  }
  vanish(exe, laugh, silent);
}

/** Scene kinds handled by other modules (dread.js): kind -> fn(exe, scene, player). */
const extKinds = new Map();
export function registerSceneKind(kind, fn) {
  extKinds.set(kind, fn);
}

/** Put him exactly at a spot (reusing him if he is free). */
export function summonExeAt(player, spot) {
  if (!spot) return undefined;
  let exe = findExe(player, 160);
  if (exe && scenes.has(exe.id)) exe = undefined;
  if (!exe) exe = safe(() => player.dimension.spawnEntity(EXE_ID, spot));
  if (!exe) return undefined;
  moveTo(exe, spot, player.dimension, player.getHeadLocation());
  return exe;
}

export function sceneFor(player) {
  for (const [id, sc] of scenes) if (sc.playerId === player.id) return { id, sc };
  return undefined;
}

export function endScenesFor(player, laugh = false) {
  for (const [id, sc] of [...scenes]) {
    if (sc.playerId !== player.id) continue;
    const e = world.getEntity(id);
    if (e) endScene(e, laugh);
    else scenes.delete(id);
  }
}

// ---------------------------------------------------------------- scares
export function jumpscare(player, exe) {
  if (!config().jumpscares) return;
  title(player, "§4FOUND YOU", "§7run.", 30);
  sound(player, "sonicexe.fx.jumpscare", 1, 1);
  shake(player, 0.9, 0.7);
  voice(player, "found_you");
  effect(player, "darkness", 80);
  effect(player, "slowness", 30, 2);
  redFlash(player);
  if (exe) setAction(exe, "glitch", 12);
}

// ---------------------------------------------------------------- scenes
/** Watch: he stands at a distance and stares; look too long and he glitches away. */
export function startWatch(player, escalate = 0.25) {
  const exe = summonExe(player, rand(20, 32), 180, 70);
  if (!exe) return false;
  safe(() => exe.triggerEvent("sonicexe:stalk"));
  scenes.set(exe.id, { kind: "watch", playerId: player.id, until: now() + 20 * 45, watch: 0, moves: 0, nextMove: now() + randInt(60, 120), escalate });
  lock(player, 20 * 45);
  sound(player, "sonicexe.fx.breath", 0.9, 0.8, exe.location);
  return true;
}

/** Hunt: full chase with all of his powers. */
export function startHunt(player, seconds, scare = true, existing) {
  const exe = existing && isValid(existing) ? existing : summonExe(player, rand(12, 20), 180, 70);
  if (!exe) return false;
  const t = now();
  const len = seconds ?? (30 + brut() * 12 + randInt(0, 20));
  const sc = { kind: "hunt", playerId: player.id, until: t + 20 * len, nextBlink: t + randInt(160, 260), nextTaunt: t + 100,
    nextPulse: t, nextBeat: t, nextAbility: t + 80, music: config().music };
  scenes.set(exe.id, sc);
  lock(player, 20 * len + 40);
  if (scare) {
    const spot = spotAround(player, 2.2, 0, 15);
    if (spot) moveTo(exe, spot, player.dimension, player.getHeadLocation());
    jumpscare(player, exe);
    after(14, () => setAction(exe, "point", 30));
  }
  safe(() => exe.triggerEvent(brut() >= 5 ? "sonicexe:enrage" : "sonicexe:start_chase"));
  if (sc.music) safe(() => player.playMusic("sonicexe.music.chase", { loop: true, fade: 1, volume: 0.9 }));
  return true;
}

/** Hide and seek: he hops around looking for you; stay out of sight for a minute. */
export function startSearch(player) {
  const exe = summonExe(player, 26, 180, 90);
  if (!exe) return false;
  safe(() => exe.triggerEvent("sonicexe:stalk"));
  scenes.set(exe.id, { kind: "search", playerId: player.id, until: now() + 20 * 60, nextHop: now() + 60, radius: 24 });
  lock(player, 20 * 62);
  return true;
}

/** Tag: hit him before time runs out. */
export function startTag(player) {
  const exe = summonExe(player, 12, 0, 50);
  if (!exe) return false;
  safe(() => exe.triggerEvent("sonicexe:stalk"));
  setAction(exe, "point", 60);
  scenes.set(exe.id, { kind: "tag", playerId: player.id, until: now() + 20 * 25, nextHop: now() + 60 });
  lock(player, 20 * 26);
  return true;
}

function relocate(exe, player, distance, angle, spread) {
  const spot = spotAround(player, distance, angle, spread);
  return spot ? moveTo(exe, spot, player.dimension, player.getHeadLocation()) : false;
}

function watchTick(exe, sc, player) {
  const t = now();
  const d = dist(exe.location, player.location);
  const head = { x: exe.location.x, y: exe.location.y + 1.8, z: exe.location.z };
  if (t > sc.until) return endScene(exe, false);
  if (isWatching(player, head, 0.93) && d < 64) {
    sc.watch += 10;
    if (sc.watch === 10) sound(player, "sonicexe.giggle", 0.8, 0.6, exe.location);
    if (sc.watch >= 30) {
      sound(player, "sonicexe.fx.teleport", 0.8, 0.8, exe.location);
      effect(player, "darkness", 40);
      if (chance(sc.escalate) && sc.moves >= 2) {
        relocate(exe, player, 2.5, 180, 20);
        return startHunt(player, undefined, true, exe);
      }
      glitchBurst(exe);
      if (!relocate(exe, player, Math.max(8, Math.min(28, d * 0.6)), 180, 80)) return endScene(exe, false);
      sc.moves++;
      sc.watch = 0;
    }
  } else {
    sc.watch = Math.max(0, sc.watch - 10);
    if (t >= sc.nextMove) {
      relocate(exe, player, Math.max(6, Math.min(30, d * 0.7)), 180, 70);
      sc.moves++;
      sc.nextMove = t + randInt(80, 160);
      if (chance(0.4)) sound(player, "sonicexe.fx.footsteps", 1, 0.7, exe.location);
    }
    if (sc.moves >= 5 && chance(sc.escalate)) return startHunt(player, undefined, true, exe);
  }
}

function huntTick(exe, sc, player) {
  const t = now();
  const d = dist(exe.location, player.location);
  const rage = stateOf(exe) === "rage";
  if (t > sc.until) {
    for (const p of playersIn(exe.dimension, exe.location, 48)) exeSays(p, pick(["Next time.", "This was fun.", "I'll be back.", "Run while you can."]));
    safe(() => exeHooks.onHuntSurvived?.(player, "exe"));
    return endScene(exe, true);
  }
  if (t >= sc.nextPulse) {
    sc.nextPulse = t + 40;
    for (const p of playersIn(exe.dimension, exe.location, 24)) effect(p, "darkness", 70);
  }
  if (t >= sc.nextBeat && d < 28) {
    sc.nextBeat = t + (d < 10 ? 14 : 24);
    sound(player, "mob.warden.heartbeat", d < 10 ? 1.3 : 0.9, 1);
  }
  if (exeHooks.moveBusy?.(exe)) return; // in the middle of a move (moves.js)
  if (d > 40) {
    relocate(exe, player, 14, 180, 40);
    actionBar(player, "§4YOU CAN'T RUN");
    return;
  }
  if (t >= sc.nextBlink && d > 7) {
    sc.nextBlink = t + (rage ? randInt(100, 180) : randInt(160, 280));
    glitchBurst(exe);
    if (relocate(exe, player, 2.6, 180, 25)) {
      glitchBurst(exe);
      sound(player, "sonicexe.fx.teleport", 1, 1);
      voice(player, "behind_you");
      actionBar(player, "§4BEHIND YOU");
      redFlash(player);
    }
  }
  if (t >= sc.nextAbility && !actions.has(exe.id)) {
    sc.nextAbility = t + Math.max(60, 220 - brut() * 30) + randInt(0, 60);
    useAbility(exe, player, d, rage);
  }
  if (t >= sc.nextTaunt) {
    sc.nextTaunt = t + randInt(180, 320);
    actionBar(player, pick(TAUNTS));
    if (chance(0.5)) voice(player, pick(["cant_run", "too_slow", "fun", "why_run", "no_escape", "everywhere"]), exe.location);
  }
}

function useAbility(exe, player, d, rage) {
  if (exeHooks.useMove?.(exe, player, d, rage)) return; // Outcome Memories / PC2 moves
  const cfg = config();
  const options = [];
  if (d > 5 && d < 18) options.push("spindash", "spindash");
  if (d < 9 && cfg.tentacles) options.push("lash");
  if (d < 2.8) options.push("grab", "grab");
  if (player.location.y - exe.location.y > 3.5) options.push("float", "float", "float");
  if (cfg.tentacles && d < 14) options.push("ground");
  options.push("laugh");
  if (rage) options.push("lash", "spindash");
  const ab = pick(options);
  if (ab === "spindash") startDash(exe, player);
  else if (ab === "lash") startLash(exe);
  else if (ab === "grab") grab(exe, player);
  else if (ab === "float") levitate(exe, player);
  else if (ab === "ground") spawnTentacles(player, randInt(2, 2 + brut()), 3.5);
  else {
    setAction(exe, "laugh", 40);
    for (const p of playersIn(exe.dimension, exe.location, 40)) sound(p, "sonicexe.laugh", 1, 1, exe.location);
  }
}

// ---------------------------------------------------------------- powers
function startDash(exe, player) {
  setAction(exe, "spindash", 34);
  dashes.set(exe.id, { playerId: player.id, ticks: 34 });
  sound(player, "sonicexe.fx.glitch", 0.6, 1, exe.location);
}

/** Runs every 2 ticks. */
export function dashTick() {
  for (const [id, ds] of [...dashes]) {
    const exe = world.getEntity(id);
    const player = world.getEntity(ds.playerId);
    if (!isValid(exe) || !isValid(player) || ds.ticks <= 0) {
      dashes.delete(id);
      continue;
    }
    ds.ticks -= 2;
    const dir = flatDir(exe.location, player.location);
    safe(() => {
      exe.clearVelocity();
      exe.applyImpulse({ x: dir.x * 0.75, y: 0.02, z: dir.z * 0.75 });
    });
    if (dist(exe.location, player.location) < 1.9) {
      dashes.delete(id);
      setAction(exe, "none");
      safe(() => player.applyDamage(4 + brut() * 1.5, { cause: "entityAttack", damagingEntity: exe }));
      safe(() => knock(player, dir.x, dir.z, 1.8, 0.5));
      sound(player, "sonicexe.laugh", 1, 1, exe.location);
      after(4, () => setAction(exe, "laugh", 30));
    }
  }
  for (const [id, until] of [...actions]) {
    if (now() >= until) {
      const exe = world.getEntity(id);
      actions.delete(id);
      if (isValid(exe)) safe(() => exe.setProperty("sonicexe:action", "none"));
    }
  }
}

function startLash(exe) {
  setAction(exe, "tentacles", 70);
  lashes.set(exe.id, { until: now() + 70, next: now() + 10 });
  for (const p of playersIn(exe.dimension, exe.location, 24)) sound(p, "sonicexe.fx.tentacle", 0.8, 1, exe.location);
}

function lashTick() {
  for (const [id, ls] of [...lashes]) {
    const exe = world.getEntity(id);
    if (!isValid(exe) || now() > ls.until) {
      lashes.delete(id);
      continue;
    }
    if (now() < ls.next) continue;
    ls.next = now() + 15;
    for (const p of playersIn(exe.dimension, exe.location, 5.5)) {
      const dir = flatDir(p.location, exe.location);
      safe(() => p.applyDamage(2 + brut() * 0.6, { cause: "entityAttack", damagingEntity: exe }));
      safe(() => knock(p, dir.x, dir.z, 0.5, 0.15));
      effect(p, "slowness", 30, 2);
    }
  }
}

function grab(exe, player) {
  setAction(exe, "grab", 40);
  setMovement(player, false);
  effect(player, "levitation", 18, 1);
  voice(player, "too_slow");
  after(30, () => {
    setMovement(player, true);
    if (!isValid(exe) || !isValid(player)) return;
    const dir = flatDir(exe.location, player.location);
    safe(() => knock(player, dir.x, dir.z, 2.6, 0.7));
    safe(() => player.applyDamage(3 + brut(), { cause: "entityAttack", damagingEntity: exe }));
    sound(player, "sonicexe.laugh", 1, 1, exe.location);
  });
  after(45, () => setMovement(player, true));
}

/** Lord X style: he floats up to meet you when you try to climb away. */
function levitate(exe, player) {
  safe(() => exe.triggerEvent("sonicexe:float_on"));
  setAction(exe, "float", 110);
  const p = player.location;
  const dir = flatDir(player.location, exe.location);
  moveTo(exe, { x: p.x + dir.x * 5, y: p.y + 0.5, z: p.z + dir.z * 5 }, player.dimension, player.getHeadLocation());
  voice(player, pick(["cant_hide", "i_am_god"]));
  after(110, () => {
    if (isValid(exe)) safe(() => exe.triggerEvent("sonicexe:float_off"));
  });
}

// ---------------------------------------------------------------- search & tag
function searchTick(exe, sc, player) {
  const t = now();
  if (t > sc.until) {
    exeSays(player, "You hide well... take this. You'll need it.");
    giveItem(player, "minecraft:gold_nugget", randInt(5, 15));
    return endScene(exe, true);
  }
  const eyeE = { x: exe.location.x, y: exe.location.y + 2.0, z: exe.location.z };
  const eyeP = safe(() => player.getHeadLocation(), player.location);
  const d = dist(exe.location, player.location);
  if (d < 18 && lineOfSight(player.dimension, eyeE, eyeP)) {
    voice(player, "found_you");
    return startHunt(player, 30 + brut() * 6, true, exe);
  }
  if (t >= sc.nextHop) {
    sc.nextHop = t + randInt(70, 110);
    sc.radius = Math.max(9, sc.radius - 3);
    glitchBurst(exe);
    relocate(exe, player, sc.radius, rand(0, 360), 180);
    if (chance(0.5)) sound(player, "sonicexe.giggle", 1, 0.7, exe.location);
  }
}

function tagTick(exe, sc, player) {
  const t = now();
  if (t > sc.until) {
    exeSays(player, "Too slow. My turn.", "too_slow");
    return startHunt(player, undefined, true, exe);
  }
  actionBar(player, `§4TAG. YOU'RE IT. §7${Math.ceil((sc.until - t) / 20)}s`);
  if (t >= sc.nextHop) {
    sc.nextHop = t + randInt(50, 70);
    glitchBurst(exe);
    relocate(exe, player, rand(7, 13), rand(-70, 70), 30);
    setAction(exe, chance(0.5) ? "point" : "laugh", 40);
    sound(player, "sonicexe.giggle", 1, 0.8, exe.location);
  }
}

export function onExeHitByPlayer(exe, player) {
  const sc = scenes.get(exe.id);
  if (sc && sc.kind === "tag" && sc.playerId === player.id) {
    exeSays(player, "Good. ...Lucky. Keep these.", "good");
    giveItem(player, "minecraft:gold_nugget", randInt(8, 20));
    endScene(exe, true);
    return true;
  }
  if (sc && (sc.kind === "watch" || sc.kind === "search")) {
    voice(player, "found_you");
    startHunt(player, undefined, false, exe);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- illusions
export function spawnIllusions(player, count, radius = 10) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const spot = spotAround(player, radius * rand(0.8, 1.2), (360 / count) * i, 15, 4);
    if (!spot) continue;
    const e = safe(() => player.dimension.spawnEntity(ILLUSION_ID, spot));
    if (!e) continue;
    moveTo(e, spot, player.dimension, player.getHeadLocation());
    if (chance(0.5)) safe(() => e.setProperty("sonicexe:action", pick(["point", "laugh", "glitch"])));
    illusions.set(e.id, { playerId: player.id, watch: 0, until: now() + 20 * 20 });
    out.push(e);
  }
  return out;
}

export function popIllusion(e) {
  if (!isValid(e)) return;
  glitchBurst(e);
  for (const p of playersIn(e.dimension, e.location, 24)) sound(p, "sonicexe.giggle", 1.2, 0.6, e.location);
  illusions.delete(e.id);
  safe(() => e.remove());
}

function illusionTick() {
  for (const [id, il] of [...illusions]) {
    const e = world.getEntity(id);
    const p = world.getEntity(il.playerId);
    if (!isValid(e)) {
      illusions.delete(id);
      continue;
    }
    if (!isValid(p) || now() > il.until) {
      popIllusion(e);
      continue;
    }
    const head = { x: e.location.x, y: e.location.y + 1.8, z: e.location.z };
    if (isWatching(p, head, 0.95)) {
      il.watch += 10;
      if (il.watch >= 20) popIllusion(e);
    }
    if (dist(e.location, p.location) < 2.5) popIllusion(e);
  }
}

// ---------------------------------------------------------------- tentacles
export function spawnTentacles(player, count = 4, radius = 3) {
  if (!config().tentacles) return 0;
  let n = 0;
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + rand(-0.3, 0.3);
    const p = player.location;
    const r = radius * rand(0.7, 1.2);
    const spot = findGround(player.dimension, p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r, 3, 4);
    if (!spot) continue;
    const t = safe(() => player.dimension.spawnEntity(TENTACLE_ID, spot));
    if (!t) continue;
    tentacles.set(t.id, { playerId: player.id, until: now() + randInt(140, 180), nextHit: now() + 20 });
    particle(player.dimension, "sonicexe:blood_drip", { x: spot.x, y: spot.y + 0.3, z: spot.z });
    n++;
  }
  if (n) {
    sound(player, "sonicexe.fx.tentacle", 1, 1);
    effect(player, "slowness", 60, 1);
  }
  return n;
}

function tentacleTick() {
  for (const [id, td] of [...tentacles]) {
    const tt = world.getEntity(id);
    if (!isValid(tt)) {
      tentacles.delete(id);
      continue;
    }
    if (now() > td.until) {
      particle(tt.dimension, "sonicexe:blood_drip", tt.location);
      tentacles.delete(id);
      safe(() => tt.remove());
      continue;
    }
    if (now() < td.nextHit) continue;
    for (const p of playersIn(tt.dimension, tt.location, 2.4)) {
      td.nextHit = now() + 16;
      const dir = flatDir(p.location, tt.location);
      safe(() => p.applyDamage(1.5 + brut() * 0.5, { cause: "entityAttack", damagingEntity: tt }));
      safe(() => knock(p, dir.x, dir.z, 0.35, 0.1));
      effect(p, "slowness", 40, 2);
    }
  }
}

// ---------------------------------------------------------------- loop
function exes() {
  const out = [];
  for (const d of ["overworld", "nether", "the_end"]) {
    const dim = safe(() => world.getDimension(d));
    const list = dim && safe(() => dim.getEntities({ type: EXE_ID }), []);
    if (list) out.push(...list);
  }
  return out;
}

function nearestPlayer(e, r) {
  const l = safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: r, closest: 1 }), []);
  return l && l.length ? l[0] : undefined;
}

/** Runs every 10 ticks. */
export function exeTick(extraChasers = []) {
  const chasers = [...extraChasers];
  for (const exe of exes()) {
    if (!isValid(exe)) continue;
    let sc = scenes.get(exe.id);
    if (!sc) {
      // Spawned by an egg or command: give him someone to watch.
      const p = nearestPlayer(exe, 96);
      if (!p) continue;
      sc = { kind: "watch", playerId: p.id, until: now() + 20 * 60, watch: 0, moves: 0, nextMove: now() + 80, escalate: 0.6 };
      scenes.set(exe.id, sc);
    }
    if (sc.kind === "ceremony") {
      if (now() > sc.until) endScene(exe, true);
      continue;
    }
    const player = world.getEntity(sc.playerId);
    if (!isValid(player) || player.dimension.id !== exe.dimension.id) {
      endScene(exe, false);
      continue;
    }
    if (sc.kind === "hunt") chasers.push(exe);
    try {
      if (sc.kind === "watch") watchTick(exe, sc, player);
      else if (sc.kind === "hunt") huntTick(exe, sc, player);
      else if (sc.kind === "search") searchTick(exe, sc, player);
      else if (sc.kind === "tag") tagTick(exe, sc, player);
      else if (extKinds.has(sc.kind)) extKinds.get(sc.kind)(exe, sc, player);
    } catch (e) {
      console.warn(`[Sonic.exe] scene error: ${e}`);
    }
  }
  updateFog(chasers);
  illusionTick();
}

/** Runs every 4 ticks. */
export function fastTick() {
  tentacleTick();
  lashTick();
}

function updateFog(chasers) {
  const want = new Set();
  for (const e of chasers) for (const p of playersIn(e.dimension, e.location, 48)) want.add(p.id);
  for (const p of allPlayers()) {
    const has = fogged.has(p.id);
    if (want.has(p.id) && !has) {
      safe(() => p.runCommand("fog @s push sonicexe:chase_fog sonicexe_chase"));
      fogged.add(p.id);
    } else if (!want.has(p.id) && has) {
      safe(() => p.runCommand("fog @s remove sonicexe_chase"));
      fogged.delete(p.id);
    }
  }
}

// ---------------------------------------------------------------- combat events
export function onExeHurt(exe, attacker) {
  const sc = scenes.get(exe.id);
  const player = attacker?.typeId === "minecraft:player" ? attacker : nearestPlayer(exe, 32);
  if (!player) return;
  if (!sc || sc.kind !== "hunt") {
    if (onExeHitByPlayer(exe, player)) return;
    startHunt(player, undefined, false, exe);
    return;
  }
  const hp = safe(() => exe.getComponent("minecraft:health"));
  if (hp && stateOf(exe) === "chase" && hp.currentValue <= hp.effectiveMax * 0.5) {
    safe(() => exe.triggerEvent("sonicexe:enrage"));
    glitchBurst(exe);
    for (const p of playersIn(exe.dimension, exe.location, 48)) {
      title(p, "§4I AM GOD", "§8you shouldn't have done that");
      voice(p, "i_am_god");
      sound(p, "ambient.weather.thunder", 0.7, 1);
      redFlash(p);
      effect(p, "darkness", 100);
    }
    sc.until = Math.max(sc.until, now() + 20 * 60);
    return;
  }
  if (!exeHooks.moveBusy?.(exe) && Math.random() < 0.2 + brut() * 0.03) {
    after(4, () => {
      if (!isValid(exe) || !isValid(player) || exeHooks.moveBusy?.(exe)) return;
      glitchBurst(exe);
      if (relocate(exe, player, 2.6, 180, 25)) {
        sound(player, "sonicexe.fx.teleport", 1, 1);
        actionBar(player, "§4TOO SLOW");
      }
    });
  }
}

export function onPlayerHurtByExe(player, exe) {
  const b = brut();
  if (b >= 3) effect(player, "slowness", 20 + b * 10, 1);
  if (b >= 4) effect(player, "nausea", 80);
  if (now() - lastHitMessage > 60 && chance(0.35)) {
    lastHitMessage = now();
    if (isValid(exe)) setAction(exe, "laugh", 30);
    sound(player, "sonicexe.laugh", 1, 1, exe?.location);
  }
}

export function onPlayerKilledByExe(player) {
  const d = pdata(player);
  d.exeDeaths = (d.exeDeaths ?? 0) + 1;
  markDirty(player);
  sound(player, "sonicexe.music.gameover", 1, 1);
  voice(player, "too_slow");
  after(50, () => voice(player, chance(0.5) ? "try_again" : "again"));
  for (const [id, sc] of [...scenes]) {
    if (sc.playerId === player.id) {
      const e = world.getEntity(id);
      if (e) {
        setAction(e, "laugh", 60);
        after(60, () => endScene(e, true));
      } else scenes.delete(id);
    }
  }
}

export function onExeKilled(exe, killer) {
  scenes.delete(exe.id);
  dashes.delete(exe.id);
  lashes.delete(exe.id);
  actions.delete(exe.id);
}

export function resetPlayerControls(player) {
  setMovement(player, true);
  setPinned(player, false);
  setCameraLock(player, false);
  safe(() => player.camera.clear());
  safe(() => player.onScreenDisplay.setHudVisibility(HudVisibility.Reset));
  if (fogged.has(player.id)) fogged.delete(player.id);
  safe(() => player.runCommand("fog @s remove sonicexe_chase"));
}

export function clearAll() {
  for (const e of exes()) vanish(e, false);
  for (const id of [...tentacles.keys(), ...illusions.keys()]) {
    const e = world.getEntity(id);
    if (e) safe(() => e.remove());
  }
  tentacles.clear();
  illusions.clear();
  scenes.clear();
  locks.clear();
}
