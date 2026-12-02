// His world: a pocket of the Overworld far away, under an orange sky.
// Built once (on first visit), entered through rifts that tear open near you.
import { world, system } from "@minecraft/server";
import {
  PORTAL_ID, TV_ID, rand, randInt, pick, chance, now, safe, after, isValid, dist, flatDir, findGround, spotAround,
  moveTo, sound, soundAt, voice, title, actionBar, exeSays, exeWhispers, effect, clearEffect, fade, particle,
  perm, setBlock, setMovement, playersIn, allPlayers,
} from "./util.js";
import { config, worldState, saveWorld, pdata, savePlayer } from "./store.js";
import {
  startHunt, startWatch, spawnTentacles, spawnIllusions, endScenesFor, lock, unlock, resetPlayerControls, sceneFor,
} from "./exe.js";

export const RIFT = { x: 300000, y: 250, z: 300000 };
const RIFT_VERSION = 1;
const R = 42;
const PROP_TYPES = ["sonicexe:dead_palm", "sonicexe:eye_flower", "sonicexe:corpse", "sonicexe:totem", "sonicexe:rift_sky"];

const portals = new Map(); // portal id -> { playerId, until, nextPull, nextFx }
const sessions = new Map(); // player id -> session
let building = false;
const waiting = [];

const overworld = () => world.getDimension("overworld");

export function inRiftArea(entity) {
  return safe(() => entity.dimension.id === "minecraft:overworld" &&
    Math.abs(entity.location.x - RIFT.x) < 120 && Math.abs(entity.location.z - RIFT.z) < 120, false);
}

export function inSession(player) {
  return sessions.has(player.id);
}

// ---------------------------------------------------------------- terrain
function heightAt(dx, dz) {
  return RIFT.y + Math.round(1.1 * Math.sin(dx * 0.15) + 0.9 * Math.cos(dz * 0.12) + 0.8 * Math.sin((dx + dz) * 0.09));
}

function hash(x, z, s = 0) {
  const v = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

function palette() {
  return {
    dirt: perm("minecraft:dirt"),
    coarse: perm("minecraft:coarse_dirt", ["minecraft:dirt", { dirt_type: "coarse" }], "minecraft:dirt"),
    redSand: perm("minecraft:red_sand", ["minecraft:sand", { sand_type: "red" }], "minecraft:sand"),
    sand: perm("minecraft:sand"),
    clay: perm("minecraft:orange_terracotta", ["minecraft:stained_hardened_clay", { color: "orange" }], "minecraft:hardened_clay"),
    podzol: perm("minecraft:podzol", "minecraft:dirt"),
    deadBush: perm("minecraft:deadbush", "minecraft:dead_bush"),
    deadGrass: perm("sonicexe:dead_grass"),
    blood: perm("sonicexe:blood_puddle"),
    splat: perm("sonicexe:blood_splatter"),
    light: perm("minecraft:light_block_15", ["minecraft:light_block", { block_light_level: 15 }]),
    barrier: perm("minecraft:barrier"),
    black: perm("minecraft:blackstone", "minecraft:obsidian"),
    basalt: perm("minecraft:basalt", "minecraft:blackstone", "minecraft:obsidian"),
    altar: perm("minecraft:polished_blackstone_bricks", "minecraft:nether_brick"),
    redBrick: perm("minecraft:red_nether_brick", "minecraft:nether_brick"),
    air: perm("minecraft:air"),
  };
}

function chunksReady(dim) {
  for (const [dx, dz] of [[0, 0], [R, R], [-R, -R], [R, -R], [-R, R]]) {
    const b = safe(() => dim.getBlock({ x: RIFT.x + dx, y: RIFT.y, z: RIFT.z + dz }));
    if (!b) return false;
  }
  return true;
}

function mulberry(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function* buildJob() {
  const dim = overworld();
  const P = palette();
  for (const t of PROP_TYPES) {
    const old = safe(() => dim.getEntities({ type: t, location: RIFT, maxDistance: 100 }), []) ?? [];
    for (const e of old) safe(() => e.remove());
  }
  yield;
  let ops = 0;
  for (let dx = -R - 2; dx <= R + 2; dx++) {
    for (let dz = -R - 2; dz <= R + 2; dz++) {
      const r = Math.hypot(dx, dz);
      if (r > R + 2.5) continue;
      const x = RIFT.x + dx, z = RIFT.z + dz;
      const h = heightAt(dx, dz);
      if (r > R + 0.5) {
        for (let y = h - 3; y <= h + 10; y++) setBlock(dim, { x, y, z }, P.barrier);
        ops += 14;
      } else {
        for (let y = RIFT.y - 6; y < h; y++) setBlock(dim, { x, y, z }, y < h - 2 ? P.dirt : P.coarse);
        const n = hash(Math.floor(dx / 5), Math.floor(dz / 5)) * 0.7 + hash(dx, dz) * 0.3;
        const top = n < 0.5 ? P.redSand : n < 0.72 ? P.sand : n < 0.86 ? P.coarse : n < 0.94 ? P.clay : P.podzol;
        setBlock(dim, { x, y: h, z }, top);
        for (let y = h + 1; y <= h + 4; y++) setBlock(dim, { x, y, z }, P.air);
        const lightCell = ((dx % 6) + 6) % 6 === 0 && ((dz % 6) + 6) % 6 === 0;
        if (lightCell) {
          setBlock(dim, { x, y: h + 2, z }, P.light);
        } else if (r > 6) {
          const roll = hash(dx, dz, 3);
          if (roll < 0.06) setBlock(dim, { x, y: h + 1, z }, P.deadBush);
          else if (roll < 0.15) setBlock(dim, { x, y: h + 1, z }, P.deadGrass);
          else if (roll < 0.18) setBlock(dim, { x, y: h + 1, z }, P.blood);
          else if (roll < 0.2) setBlock(dim, { x, y: h + 1, z }, P.splat);
        }
        ops += RIFT.y - h + 12;
      }
      if (ops > 2500) {
        ops = 0;
        yield;
      }
    }
  }
  // Jagged black spikes around the rim, echoing the dead forest on the horizon.
  const rnd = mulberry(1666);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rnd() * 0.2;
    const rr = 31 + rnd() * 9;
    const cx = Math.round(Math.cos(a) * rr), cz = Math.round(Math.sin(a) * rr);
    const base = heightAt(cx, cz);
    const tall = 4 + Math.floor(rnd() * 8);
    for (let y = 0; y < tall; y++) {
      const w = y < tall * 0.35 ? 1 : 0;
      for (let ox = -w; ox <= w; ox++) for (let oz = -w; oz <= w; oz++) {
        if (w && Math.abs(ox) + Math.abs(oz) === 2 && rnd() < 0.6) continue;
        setBlock(dim, { x: RIFT.x + cx + ox, y: base + 1 + y, z: RIFT.z + cz + oz }, rnd() < 0.5 ? P.black : P.basalt);
      }
    }
    yield;
  }
  // The altar at the centre.
  const ah = heightAt(0, 0);
  for (let ox = -3; ox <= 3; ox++) for (let oz = -3; oz <= 3; oz++) {
    setBlock(dim, { x: RIFT.x + ox, y: ah, z: RIFT.z + oz }, Math.abs(ox) === 3 || Math.abs(oz) === 3 ? P.redBrick : P.altar);
    setBlock(dim, { x: RIFT.x + ox, y: ah + 1, z: RIFT.z + oz }, rnd() < 0.35 ? P.blood : P.air);
  }
  for (const [ox, oz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
    for (let y = 1; y <= 3; y++) setBlock(dim, { x: RIFT.x + ox, y: ah + y, z: RIFT.z + oz }, P.redBrick);
  }
  yield;
  // Props.
  const spawnProp = (type, dx, dz, yaw = rnd() * 360) => {
    const y = heightAt(Math.round(dx), Math.round(dz)) + 1;
    const loc = { x: RIFT.x + dx + 0.5, y, z: RIFT.z + dz + 0.5 };
    const e = safe(() => dim.spawnEntity(type, loc));
    if (e) safe(() => e.teleport(loc, { rotation: { x: 0, y: yaw } }));
    return e;
  };
  spawnProp("sonicexe:rift_sky", 0, 0, 0);
  spawnProp("sonicexe:totem", -5, 0, 90);
  spawnProp("sonicexe:totem", 5, 0, -90);
  const used = [];
  const free = (dx, dz, gap) => Math.hypot(dx, dz) > 6 && used.every(([ux, uz]) => Math.hypot(ux - dx, uz - dz) > gap);
  const scatter = (type, count, minR, maxR, gap) => {
    let made = 0;
    for (let tries = 0; tries < count * 12 && made < count; tries++) {
      const a = rnd() * Math.PI * 2;
      const rr = minR + rnd() * (maxR - minR);
      const dx = Math.round(Math.cos(a) * rr), dz = Math.round(Math.sin(a) * rr);
      if (!free(dx, dz, gap)) continue;
      used.push([dx, dz]);
      spawnProp(type, dx, dz);
      made++;
    }
  };
  scatter("sonicexe:dead_palm", 16, 8, 37, 6);
  yield;
  scatter("sonicexe:eye_flower", 28, 7, 38, 2.5);
  yield;
  scatter("sonicexe:corpse", 14, 7, 36, 3);
  const ws = worldState();
  ws.riftVersion = RIFT_VERSION;
  saveWorld();
}

/** Make sure his world exists, then call back. */
export function ensureRift(cb) {
  const ws = worldState();
  const dim = overworld();
  const sky = safe(() => dim.getEntities({ type: "sonicexe:rift_sky", location: RIFT, maxDistance: 32 }), []) ?? [];
  if (ws.riftVersion === RIFT_VERSION && sky.length) return cb(true);
  waiting.push(cb);
  if (building) return;
  building = true;
  safe(() => dim.runCommand(`tickingarea add circle ${RIFT.x} ${RIFT.y} ${RIFT.z} 4 sonicexe_rift true`));
  const started = now();
  const poll = system.runInterval(() => {
    if (!chunksReady(dim) && now() - started < 20 * 30) return;
    system.clearRun(poll);
    const finish = () => {
      building = false;
      safe(() => dim.runCommand("tickingarea remove sonicexe_rift"));
      for (const fn of waiting.splice(0)) safe(() => fn(true));
    };
    const job = function* () {
      try {
        yield* buildJob();
      } catch (e) {
        console.warn(`[Sonic.exe] rift build error: ${e}`);
      }
      finish();
    };
    const jobId = safe(() => system.runJob(job()));
    if (jobId === undefined) {
      // Fallback: step the generator a few times per tick.
      const g = job();
      const iv = system.runInterval(() => {
        for (let i = 0; i < 6; i++) {
          if (g.next().done) {
            system.clearRun(iv);
            return;
          }
        }
      }, 1);
    }
  }, 10);
}

// ---------------------------------------------------------------- portals
export function openRiftNear(player) {
  if (inSession(player) || pdata(player).inRift) return false;
  const spot = spotAround(player, 7, 0, 35) ?? spotAround(player, 6, 180, 180);
  if (!spot) return false;
  const e = safe(() => player.dimension.spawnEntity(PORTAL_ID, { x: spot.x, y: spot.y + 0.2, z: spot.z }));
  if (!e) return false;
  portals.set(e.id, { playerId: player.id, until: now() + 20 * 45, nextPull: now() + 20, nextFx: now() });
  for (const p of playersIn(player.dimension, spot, 32)) {
    sound(p, "sonicexe.fx.rift_open", 1, 1, spot);
    title(p, " ", "§8something tore open...", 50);
  }
  exeWhispers(player, "Come with me.");
  return true;
}

/** Runs every 4 ticks. */
export function portalTick() {
  for (const [id, pt] of [...portals]) {
    const e = world.getEntity(id);
    if (!isValid(e)) {
      portals.delete(id);
      continue;
    }
    const t = now();
    if (t > pt.until) {
      portals.delete(id);
      particle(e.dimension, "sonicexe:glitch_burst", e.location);
      const victim = world.getEntity(pt.playerId);
      safe(() => e.remove());
      if (isValid(victim) && config().brutality >= 4 && chance(0.5) && !pdata(victim).inRift) {
        exeSays(victim, "You can't refuse me.", "join_me");
        after(30, () => enterRift(victim, "dragged"));
      }
      continue;
    }
    if (t >= pt.nextFx) {
      pt.nextFx = t + 12;
      particle(e.dimension, "sonicexe:rift_embers", e.location);
    }
    for (const p of playersIn(e.dimension, e.location, 12)) {
      const d = dist(p.location, e.location);
      if (d < 1.8) {
        portals.delete(id);
        safe(() => e.remove());
        enterRift(p, "portal");
        break;
      }
      if (t >= pt.nextPull) {
        const dir = flatDir(p.location, e.location);
        safe(() => p.applyKnockback(dir.x, dir.z, 0.05 + (12 - d) * 0.025, 0));
      }
    }
    if (t >= pt.nextPull) pt.nextPull = t + 8;
  }
  for (const [pid, s] of sessions) {
    if (s.phase !== "active" || !s.exitId) continue;
    const p = world.getEntity(pid);
    const tv = world.getEntity(s.exitId);
    if (isValid(p) && isValid(tv) && dist(p.location, tv.location) < 1.9) leaveRift(p, "escaped");
  }
}

// ---------------------------------------------------------------- sessions
export function enterRift(player, how = "portal") {
  if (!isValid(player) || sessions.has(player.id)) return;
  const d = pdata(player);
  if (!d.inRift || !d.ret) {
    const loc = player.location;
    d.ret = { x: loc.x, y: loc.y, z: loc.z, dim: player.dimension.id, ry: safe(() => player.getRotation().y, 0) };
  }
  d.inRift = true;
  savePlayer(player);
  endScenesFor(player, false);
  lock(player, 20 * 600);
  sessions.set(player.id, { phase: "loading", start: now() });
  fade(player, 0, 0, 0, 0.6, 4.0, 1.5);
  sound(player, "sonicexe.fx.rift_open", 1, 1);
  if (how !== "rejoin") voice(player, "join_me");
  setMovement(player, false);
  effect(player, "resistance", 400, 4);
  effect(player, "slow_falling", 400);
  after(16, () => {
    if (!isValid(player)) return;
    safe(() => player.teleport({ x: RIFT.x + 0.5, y: RIFT.y + 6, z: RIFT.z + 0.5 }, { dimension: overworld() }));
    ensureRift(() => after(10, () => beginSession(player)));
  });
}

function beginSession(player) {
  const s = sessions.get(player.id);
  if (!s || !isValid(player)) return;
  const dim = overworld();
  const spawn = findGround(dim, RIFT.x + 0.5, RIFT.y + 6, RIFT.z + 28.5, 6, 12) ?? { x: RIFT.x + 0.5, y: RIFT.y + 3, z: RIFT.z + 28.5 };
  safe(() => player.teleport(spawn, { dimension: dim, facingLocation: { x: RIFT.x, y: RIFT.y + 2, z: RIFT.z } }));
  setMovement(player, true);
  clearEffect(player, "slow_falling");
  safe(() => player.runCommand("fog @s push sonicexe:rift_fog sonicexe_rift"));
  const b = config().brutality;
  Object.assign(s, {
    phase: "active", begin: now(), end: now() + 20 * (140 + b * 15), nextFx: now() + 100, watched: false, hunted: false,
    riftMusic: false, exitId: undefined,
  });
  title(player, "§6WELCOME TO MY WORLD", "§8you shouldn't be here", 60);
  after(10, () => voice(player, "welcome"));
  // The way out: a TV full of static somewhere in his world.
  let exit;
  for (let i = 0; i < 12 && !exit; i++) {
    const a = rand(0, Math.PI * 2), r = rand(16, 34);
    const ex = RIFT.x + Math.cos(a) * r, ez = RIFT.z + Math.sin(a) * r;
    if (Math.hypot(ex - RIFT.x, ez - RIFT.z) > R - 4 || Math.hypot(ex - spawn.x, ez - spawn.z) < 14) continue;
    const g = findGround(dim, ex, RIFT.y + 4, ez, 6, 10);
    if (g) exit = safe(() => dim.spawnEntity(TV_ID, g));
  }
  if (exit) {
    safe(() => exit.addTag("sonicexe:exit"));
    safe(() => exit.setProperty("sonicexe:screen", "static"));
    s.exitId = exit.id;
  }
  after(70, () => actionBar(player, "§7Find the TV full of static. Touch it to get out."));
}

/** Runs every 20 ticks. */
export function sessionTick() {
  for (const p of allPlayers()) {
    const d = pdata(p);
    if (d.inRift && !sessions.has(p.id)) {
      // Script reloaded mid-visit (or rejoined): restart the visit cleanly.
      if (inRiftArea(p)) {
        sessions.set(p.id, { phase: "loading", start: now() });
        ensureRift(() => beginSession(p));
      } else {
        d.inRift = false;
        d.ret = null;
        savePlayer(p);
      }
    }
  }
  for (const [pid, s] of [...sessions]) {
    const player = world.getEntity(pid);
    if (!isValid(player)) {
      sessions.delete(pid);
      continue;
    }
    if (s.phase !== "active") {
      if (s.phase === "loading" && now() - s.start > 20 * 60) leaveRift(player, "lost");
      continue;
    }
    const t = now();
    if (t > s.end) {
      leaveRift(player, "released");
      continue;
    }
    if (!inRiftArea(player)) {
      leaveRift(player, "lost");
      continue;
    }
    if (player.location.y < RIFT.y - 12) {
      safe(() => player.teleport({ x: RIFT.x + 0.5, y: RIFT.y + 4, z: RIFT.z + 28.5 }));
    }
    const hunting = sceneFor(player)?.sc?.kind === "hunt";
    if (!hunting && !s.riftMusic && config().music) {
      safe(() => player.playMusic("sonicexe.music.rift", { loop: true, fade: 2, volume: 0.9 }));
      s.riftMusic = true;
    }
    if (hunting) s.riftMusic = false;
    particle(player.dimension, "sonicexe:rift_embers", player.location);
    if (!s.watched && t - s.begin > 200) {
      s.watched = true;
      startWatch(player, 0.0);
    }
    if (!s.hunted && t - s.begin > 20 * (55 - config().brutality * 5)) {
      s.hunted = true;
      endScenesFor(player, false);
      startHunt(player, Math.max(20, Math.floor((s.end - t) / 20) - 5), true);
    }
    if (t >= s.nextFx) {
      s.nextFx = t + randInt(140, 260);
      riftEvent(player);
    }
  }
}

function riftEvent(player) {
  const ev = pick(["whisper", "tentacles", "illusions", "giggle", "voice", "flowers", "blood"]);
  if (ev === "tentacles") spawnTentacles(player, randInt(3, 6), 3.5);
  else if (ev === "illusions") spawnIllusions(player, randInt(3, 6), 11);
  else if (ev === "giggle") sound(player, "sonicexe.giggle", 1, 1, spotAround(player, 6, 180, 60) ?? player.location);
  else if (ev === "voice") voice(player, pick(["forever", "join_me", "no_escape", "everywhere", "soul", "too_late"]));
  else if (ev === "flowers") {
    for (const f of safe(() => player.dimension.getEntities({ type: "sonicexe:eye_flower", location: player.location, maxDistance: 16 }), []) ?? []) {
      sound(player, "sonicexe.fx.glitch", rand(0.5, 0.8), 0.5, f.location);
    }
    actionBar(player, "§8the flowers are watching you");
  } else if (ev === "blood") {
    for (let i = 0; i < 6; i++) {
      const p = player.location;
      particle(player.dimension, "sonicexe:blood_drip", { x: p.x + rand(-4, 4), y: p.y + 4, z: p.z + rand(-4, 4) });
    }
  } else exeWhispers(player, pick(["Stay.", "You're mine now.", "Nobody leaves.", "Do you like it here?"]));
}

export function leaveRift(player, reason) {
  const s = sessions.get(player.id);
  sessions.delete(player.id);
  if (s?.exitId) {
    const tv = world.getEntity(s.exitId);
    if (tv) safe(() => tv.remove());
  }
  endScenesFor(player, false);
  const d = pdata(player);
  const ret = d.ret;
  fade(player, 0, 0, 0, 0.3, 1.5, 1.0);
  after(8, () => {
    if (!isValid(player)) return;
    const dim = safe(() => world.getDimension(ret?.dim ?? "overworld"), overworld());
    const loc = ret ? { x: ret.x, y: ret.y, z: ret.z } : safe(() => world.getDefaultSpawnLocation(), { x: 0, y: 80, z: 0 });
    if (!ret && loc.y < -60) loc.y = 100; // default spawn has no fixed height
    safe(() => player.teleport(loc, { dimension: dim, rotation: { x: 0, y: ret?.ry ?? 0 } }));
    cleanupPlayer(player);
    if (!ret) effect(player, "slow_falling", 200);
    if (reason === "escaped") after(30, () => exeSays(player, "Fine. Run back to your little world. I'll visit.", "for_now"));
    else if (reason === "released") after(30, () => exeSays(player, "That's enough for today. I'll be back.", "for_now"));
  });
}

/** Undo everything the rift did to a player (also used after death / rejoin). */
export function cleanupPlayer(player) {
  const d = pdata(player);
  d.inRift = false;
  d.ret = null;
  savePlayer(player);
  sessions.delete(player.id);
  safe(() => player.runCommand("fog @s remove sonicexe_rift"));
  safe(() => player.stopMusic());
  for (const e of ["darkness", "slowness", "levitation", "slow_falling", "nausea", "blindness"]) clearEffect(player, e);
  resetPlayerControls(player);
  unlock(player);
}

export function onRespawnAfterDeath(player) {
  const d = pdata(player);
  if (!d.inRift) return;
  const s = sessions.get(player.id);
  if (s?.exitId) {
    const tv = world.getEntity(s.exitId);
    if (tv) safe(() => tv.remove());
  }
  cleanupPlayer(player);
  after(20, () => {
    title(player, "§4You're too slow.", "§7Want to try again?", 60);
  });
}

export function onRejoin(player) {
  const d = pdata(player);
  if (!d.inRift) return;
  if (!inRiftArea(player)) return cleanupPlayer(player);
  sessions.set(player.id, { phase: "leaving", start: now() });
  after(40, () => {
    if (isValid(player)) leaveRift(player, "rejoin");
  });
}

export function closeAllPortals() {
  for (const id of portals.keys()) {
    const e = world.getEntity(id);
    if (e) safe(() => e.remove());
  }
  portals.clear();
}

export function anySession() {
  return sessions.size > 0;
}
