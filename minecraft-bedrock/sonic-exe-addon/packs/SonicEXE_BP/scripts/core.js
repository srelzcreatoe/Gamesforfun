// Their core powers, for both of them:
//   reality warping   hellscape (the ground around you turns to hell, then back), the endless loop
//                     (walk out one side, walk in the other), time stop (he walks up in frozen time)
//   souls             soul steal (out of your body, mash to pull it back) and corruption that stays;
//                     corrupted animals that stare, beg and burst
//   shapeshifting     the fake (a normal blue Sonic waving at you; it isn't), a mob that glides at you
//                     and opens up, a fake death screen, statues that move when you don't look
//   smoke and flight  black smoke when they come and go, smoke-hop stalking, a flyover above the trees
//   mind and dreams   sleep and you wake in a copy of your bedroom floating in the dark; domination
//                     (a hand on your head: "On your knees." / strings: "Look at me.")
import { world, system, BlockPermutation, BlockVolume, StructureSaveMode, EasingType } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import {
  ILLUSION_ID, rand, randInt, pick, chance, now, safe, after, isValid, dist, flatDir, facing, isWatching, lineOfSight,
  findGround, spotAround, moveTo, sound, voice, title, actionBar, say, effect, clearEffect, fade, redFlash,
  particle, perm, setMovement, setCameraLock, setPinned, playersIn, allPlayers, knock, shake, cmd,
} from "./util.js";
import { config, worldState, saveWorld, pdata, markDirty, savePlayer, isNight, absTime } from "./store.js";
import { lock, unlock, isBusy, startHunt, registerSceneKind } from "./exe.js";
import { X_ILLUSION, xHunt, registerXSceneKind } from "./xoniezer.js";
import { WHO, activeWho, stageOf, addDread, scareFace, hurt, hideHud, summonBehind } from "./dread.js";
import { giveRings } from "./rings.js";
import { struggleFor } from "./moves.js";

const brut = () => config().brutality;
const manip = (c) => c.manipulation;
const CLONE = { exe: ILLUSION_ID, x: X_ILLUSION };
const headOf = (e) => ({ x: e.location.x, y: e.location.y + 2.0, z: e.location.z });
const eyeOf = (p) => safe(() => p.getHeadLocation(), p.location) ?? p.location;
const EASE = () => safe(() => EasingType.InOutSine, "InOutSine") ?? "InOutSine";

// ================================================================ shared bits
/** Keep him out of the hunt AI while a power uses him. */
function holdScene(player, who, e, ticks) {
  WHO[who].scenes.set(e.id, { kind: "core", who, playerId: player.id, until: now() + ticks });
}
function coreSceneTick(e, sc) {
  if (now() > sc.until) WHO[sc.who].gone(e, false, false);
}
registerSceneKind("core", coreSceneTick);
registerXSceneKind("core", coreSceneTick);

/** Summon him at a spot and hold him there for `ticks` (also used by fangame.js). */
export function summon(player, who, spot, ticks) {
  if (!spot) return undefined;
  const e = WHO[who].summon(player, spot);
  if (!e) return undefined;
  safe(() => e.triggerEvent("sonicexe:stalk"));
  holdScene(player, who, e, ticks);
  return e;
}

function smoke(dim, loc) {
  particle(dim, "sonicexe:black_smoke", loc);
}

function goneInSmoke(e, who, laugh = false) {
  if (!isValid(e)) return;
  smoke(e.dimension, e.location);
  for (const p of playersIn(e.dimension, e.location, 32)) sound(p, "sonicexe.fx.smoke", 1, 0.8, e.location);
  WHO[who].gone(e, laugh, true);
}

function setMoveProp(e, mv) {
  safe(() => e.setProperty("sonicexe:action", "none"));
  safe(() => e.setProperty("sonicexe:move", mv));
}

function outdoors(player) {
  return safe(() => player.dimension.getSkyLightLevel(eyeOf(player)) >= 8, true);
}

function showForm(player, form, cb, tries = 0) {
  form.show(player).then((res) => {
    if (res.canceled && res.cancelationReason === "UserBusy" && tries < 20) {
      return after(10, () => isValid(player) && showForm(player, form, cb, tries + 1));
    }
    safe(() => cb(res));
  }).catch(() => safe(() => cb({ canceled: true })));
}

// ================================================================ 1. reality warping
// ---------------------------------------------------------------- hellscape (restored afterwards)
const SURFACE = /^minecraft:(grass_block|dirt|coarse_dirt|podzol|mycelium|dirt_with_roots|rooted_dirt|moss_block|pale_moss_block|sand|red_sand|gravel|stone|andesite|diorite|granite|tuff|snow|clay|mud|sandstone|red_sandstone|terracotta)$/;
const PLANT = /^minecraft:(short_grass|tallgrass|fern|dead_bush|deadbush|poppy|dandelion|[a-z_]*tulip|blue_orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|snow_layer|leaf_litter|short_dry_grass|bush|firefly_bush|wildflowers|pink_petals|red_mushroom|brown_mushroom)$/;
const HELLS = {
  exe: {
    soil: [["minecraft:netherrack", 45], ["minecraft:crimson_nylium", 30], ["minecraft:soul_soil", 15], ["minecraft:nether_wart_block", 10]],
    leaves: [["minecraft:nether_wart_block", 50], ["minecraft:air", 30], ["minecraft:shroomlight", 6], ["minecraft:cobweb", 14]],
    plant: [["minecraft:crimson_roots", 35], ["minecraft:air", 35], ["sonicexe:blood_puddle", 20], ["minecraft:wither_rose", 10]],
    soul: /soul_soil/, fog: "sonicexe:hell_fog", particle: "sonicexe:rift_embers",
    title: ["§4WELCOME TO HELL", "§8act 666"], line: ["My world now. My rules.", "my_rules"],
  },
  x: {
    soil: [["minecraft:soul_sand", 30], ["minecraft:blackstone", 25], ["minecraft:tuff", 20], ["minecraft:bone_block", 15], ["minecraft:pale_moss_block", 10]],
    leaves: [["minecraft:air", 45], ["minecraft:cobweb", 25], ["minecraft:pale_oak_leaves", 30]],
    plant: [["minecraft:air", 40], ["minecraft:wither_rose", 25], ["minecraft:open_eyeblossom", 20], ["sonicexe:blood_puddle", 15]],
    soul: /soul_sand/, fog: "sonicexe:x_zone_fog", particle: "sonicexe:ash",
    title: ["§5MY KINGDOM", "§8every world is mine"], line: ["Your world bends to my will.", "x_bend"],
  },
};
const WARP_KEY = "sonicexe:warps";
const warps = new Map(); // player id -> { who, dimId, saved, until, nextFx, restoring }
let pendingRestores = []; // [{ dimId, saved }] from a crash or unloaded chunks

function pickPerm(list) {
  const total = list.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [id, w] of list) {
    if ((r -= w) < 0) {
      const p = id === "minecraft:pale_oak_leaves" ? perm(["minecraft:pale_oak_leaves", { persistent_bit: true }], ["minecraft:birch_leaves", { persistent_bit: true }]) : perm(id);
      if (p) return [id, p];
    }
  }
  return ["minecraft:air", perm("minecraft:air")];
}

function persistWarps() {
  const all = [...[...warps.values()].map((w) => ({ dimId: w.dimId, saved: w.saved })), ...pendingRestores];
  safe(() => world.setDynamicProperty(WARP_KEY, all.length ? JSON.stringify(all) : undefined));
}

function record(saved, b, placedId, p) {
  const st = safe(() => b.permutation.getAllStates(), {}) ?? {};
  const orig = b.typeId;
  if (!safe(() => (b.setPermutation(p), true), false)) return;
  // what actually went in (a fallback block on older versions); short ids keep the saved list small
  const placed = safe(() => b.typeId, placedId) ?? placedId;
  saved.push([b.location.x, b.location.y, b.location.z, short(orig), Object.keys(st).length ? st : 0, short(placed)]);
}
const short = (id) => id.replace(/^minecraft:/, "");
const full = (id) => (id.includes(":") ? id : `minecraft:${id}`);
const MAX_WARP = 420; // the saved list has to fit in one dynamic property

function* warpJob(w, dim, center, H) {
  const R = 8;
  let n = 0;
  for (let dx = -R; dx <= R; dx++) {
    for (let dz = -R; dz <= R; dz++) {
      if (dx * dx + dz * dz > R * R + 2) continue;
      const x = Math.floor(center.x) + dx, z = Math.floor(center.z) + dz;
      safe(() => {
        let b = dim.getTopmostBlock({ x, z });
        if (!b || Math.abs(b.location.y - center.y) > 12) return;
        if (w.saved.length >= MAX_WARP) return;
        if (/leaves$/.test(b.typeId)) {
          if (safe(() => b.permutation.getState("persistent_bit"), true)) return; // somebody's hedge
          const [id, p] = pickPerm(H.leaves);
          return record(w.saved, b, id, p);
        }
        let deco;
        if (PLANT.test(b.typeId)) {
          deco = b;
          b = b.below();
        }
        if (!b || !SURFACE.test(b.typeId)) return;
        const [sid, sp] = pickPerm(H.soil);
        record(w.saved, b, sid, sp);
        const above = deco ?? b.above();
        if (!above) return;
        if (deco) {
          const [pid, pp] = H.soul.test(sid) && chance(0.35) ? ["minecraft:soul_fire", perm("minecraft:soul_fire")] : pickPerm(H.plant);
          if (pp) record(w.saved, above, pid, pp);
        } else if (above.isAir) {
          if (H.soul.test(sid) && chance(0.3)) record(w.saved, above, "minecraft:soul_fire", perm("minecraft:soul_fire"));
          else if (chance(0.08)) record(w.saved, above, "sonicexe:blood_puddle", perm("sonicexe:blood_puddle"));
        }
      });
      if (++n % 24 === 0) {
        if (n % 96 === 0) persistWarps(); // a crash halfway still gets cleaned up
        yield;
      }
    }
  }
  persistWarps();
}

/** Put a list of changed blocks back, newest first. Returns entries that could not be done yet. */
function restoreList(dim, saved) {
  const left = [];
  for (let i = saved.length - 1; i >= 0; i--) {
    const [x, y, z, id, st, placed] = saved[i];
    const b = safe(() => dim.getBlock({ x, y, z }));
    if (!b) {
      left.unshift(saved[i]);
      continue;
    }
    if (b.typeId !== full(placed)) continue; // the player changed it: leave theirs
    const p = safe(() => BlockPermutation.resolve(full(id), st || undefined));
    if (p) safe(() => b.setPermutation(p));
  }
  return left;
}

export function hellscape(player, who) {
  if (warps.size || !outdoors(player) || player.dimension.id !== "minecraft:overworld") return false;
  const H = HELLS[who];
  const len = 20 * (20 + brut() * 3);
  const w = { who, dimId: player.dimension.id, saved: [], until: now() + len, nextFx: now() + 10, center: { ...player.location } };
  warps.set(player.id, w);
  lock(player, len + 20);
  fade(player, who === "x" ? 0.35 : 0.5, 0, 0, 0.1, 0.4, 1.2);
  sound(player, "sonicexe.fx.warp", 1, 1);
  shake(player, 0.5, 1.2);
  cmd(player, `fog @s push ${H.fog} sonicexe_hell`);
  after(8, () => safe(() => system.runJob(warpJob(w, player.dimension, w.center, H))));
  after(24, () => {
    if (!isValid(player)) return;
    title(player, H.title[0], H.title[1], 50);
    WHO[who].say(player, H.line[0], H.line[1]);
    const e = summon(player, who, spotAround(player, rand(12, 16), 0, 50), 160);
    if (e) {
      setMoveProp(e, "warp");
      effect(e, "slowness", 160, 255);
      after(150, () => goneInSmoke(e, who, true));
    }
  });
  addDread(player, 4);
  return true;
}

function warpStep(player, w) {
  if (!isValid(player) || now() >= w.until || player.dimension.id !== w.dimId || dist(player.location, w.center) > 72) return endWarp(player, w);
  if (now() < w.nextFx) return;
  w.nextFx = now() + 10;
  const p = player.location, H = HELLS[w.who];
  particle(player.dimension, H.particle, { x: p.x + rand(-6, 6), y: p.y + rand(1, 4), z: p.z + rand(-6, 6) });
  if (chance(0.12)) sound(player, chance(0.5) ? "mob.ghast.moan" : "sonicexe.fx.scream", rand(0.4, 0.6), 0.35,
    { x: p.x + rand(-20, 20), y: p.y + rand(-2, 6), z: p.z + rand(-20, 20) });
}

function endWarp(player, w) {
  const id = [...warps].find(([, v]) => v === w)?.[0];
  if (id) warps.delete(id);
  const dim = safe(() => world.getDimension(w.dimId));
  const left = dim ? restoreList(dim, w.saved) : w.saved;
  if (left.length) pendingRestores.push({ dimId: w.dimId, saved: left });
  persistWarps();
  if (isValid(player)) {
    cmd(player, "fog @s remove sonicexe_hell");
    fade(player, 1, 1, 1, 0.05, 0.1, 0.8);
    sound(player, "sonicexe.fx.warp", 1.4, 0.7);
    unlock(player);
    after(20, () => isValid(player) && WHO[w.who].whisper(player, "It was never yours."));
  }
}

function retryRestores() {
  if (!pendingRestores.length) return;
  const next = [];
  for (const r of pendingRestores) {
    const dim = safe(() => world.getDimension(r.dimId));
    const left = dim ? restoreList(dim, r.saved) : r.saved;
    if (left.length) next.push({ dimId: r.dimId, saved: left });
  }
  const changed = next.length !== pendingRestores.length || next.some((r, i) => r.saved.length !== pendingRestores[i].saved.length);
  pendingRestores = next;
  if (changed) persistWarps();
}

// ---------------------------------------------------------------- the endless loop
const loops = new Map(); // player id -> loop
export function endlessLoop(player, who) {
  if (loops.has(player.id)) return false;
  const len = 20 * 25;
  loops.set(player.id, { who, center: { ...player.location }, dimId: player.dimension.id, r: 11, until: now() + len, n: 0, maxN: 4 + brut(),
    lastLoop: now() });
  lock(player, len + 20);
  sound(player, "sonicexe.fx.warp", 0.8, 0.7);
  title(player, who === "x" ? "§5THERE IS NO EXIT" : "§4ACT 1", who === "x" ? "§8walk, puppet" : "§8no exit", 50);
  return true;
}

function loopStep(player, L) {
  const quiet = now() - L.lastLoop > 20 * 12; // they stopped trying
  if (!isValid(player) || now() > L.until || player.dimension.id !== L.dimId || L.n >= L.maxN || quiet) return endLoop(player, L);
  const l = player.location;
  const dx = l.x - L.center.x, dz = l.z - L.center.z;
  const d = Math.hypot(dx, dz);
  if (d <= L.r) return;
  // out of the far side, in through the near side
  const nx = L.center.x - (dx / d) * (L.r - 1.5), nz = L.center.z - (dz / d) * (L.r - 1.5);
  const g = findGround(player.dimension, nx, l.y, nz, 8, 12);
  if (!g) return endLoop(player, L);
  safe(() => player.teleport({ x: nx, y: g.y, z: nz }, { keepVelocity: true }));
  L.n++;
  L.lastLoop = now();
  particle(player.dimension, "sonicexe:static", eyeOf(player));
  sound(player, "sonicexe.fx.static", 1, 0.5);
  actionBar(player, `${L.who === "x" ? "§5" : "§4"}ACT ${"1".repeat(L.n + 1)}`);
  if (L.n === 2) {
    if (L.who === "exe") WHO.exe.say(player, "Again. And again. And again.", "play_again");
    else WHO.x.say(player, "Every world is mine. I simply haven't emptied them yet.", "x_every");
    const e = summon(player, L.who, findGround(player.dimension, L.center.x, L.center.y, L.center.z, 4, 6), 120);
    if (e) after(100, () => goneInSmoke(e, L.who));
  }
}

function endLoop(player, L) {
  for (const [id, v] of loops) if (v === L) loops.delete(id);
  if (!isValid(player)) return;
  unlock(player);
  sound(player, "sonicexe.fx.warp", 1.3, 0.6);
  actionBar(player, "§7...the loop lets go of you.");
}

// ---------------------------------------------------------------- time stop
const stops = new Map(); // player id -> { who, id, until, next, mobs }
export function timeStop(player, who) {
  if (stops.has(player.id)) return false;
  const len = 100 + brut() * 10;
  const e = summon(player, who, spotAround(player, 12, 0, 25) ?? spotAround(player, 10, 180, 60), len + 40);
  if (!e) return false;
  effect(e, "slowness", len + 40, 255);
  const mobs = (safe(() => player.dimension.getEntities({ location: player.location, maxDistance: 24, excludeTypes: ["minecraft:player"] }), []) ?? [])
    .filter((m) => !m.typeId.startsWith("sonicexe:") && safe(() => !!m.getComponent("minecraft:health"), false)).slice(0, 24);
  for (const m of mobs) effect(m, "slowness", len, 255);
  stops.set(player.id, { who, id: e.id, until: now() + len, next: now() + 16, mobs: mobs.map((m) => m.id) });
  lock(player, len + 30);
  setMovement(player, false);
  cmd(player, "fog @s push sonicexe:x_zone_fog sonicexe_timestop");
  fade(player, 1, 1, 1, 0.05, 0.1, 0.5);
  sound(player, "sonicexe.fx.time_stop", 1, 1);
  WHO[who].act(e, "point", len);
  after(10, () => isValid(player) && actionBar(player, "§7§o. . . time has stopped . . ."));
  if (who === "x") after(30, () => isValid(player) && WHO.x.say(player, "Silence. Your screaming is ugly.", "x_silence"));
  return true;
}

function stopStep(player, s) {
  const e = world.getEntity(s.id);
  if (!isValid(player) || !isValid(e) || player.dimension.id !== e.dimension.id) return endStop(player, s, e, false);
  const d = dist(e.location, player.location);
  if (now() >= s.until || d < 1.9) return endStop(player, s, e, true);
  if (now() < s.next) return;
  // he moves in jump cuts; the only sound in the world is a clock
  s.next = now() + 16;
  sound(player, "random.click", 0.5, 0.9);
  const dir = flatDir(e.location, player.location);
  const step = Math.min(1.4, d - 1.5);
  const g = findGround(e.dimension, e.location.x + dir.x * step, e.location.y, e.location.z + dir.z * step, 2, 3);
  if (g) moveTo(e, g, e.dimension, eyeOf(player));
}

function endStop(player, s, e, strike) {
  for (const [id, v] of [...stops]) if (v === s) stops.delete(id);
  for (const id of s.mobs) {
    const m = world.getEntity(id);
    if (isValid(m)) clearEffect(m, "slowness");
  }
  if (!isValid(player)) return;
  setMovement(player, true);
  cmd(player, "fog @s remove sonicexe_timestop");
  sound(player, "sonicexe.fx.time_stop", 1.5, 0.8);
  unlock(player);
  if (strike && isValid(e)) {
    if (s.who === "exe") WHO.exe.say(player, "Now you know how God feels.", "now_god");
    hurt(player, e, 3 + brut());
    const dir = flatDir(e.location, player.location);
    knock(player, dir.x, dir.z, 1.8, 0.4);
    redFlash(player);
    shake(player, 0.8, 0.5);
    after(14, () => goneInSmoke(e, s.who, true));
  } else if (isValid(e)) goneInSmoke(e, s.who);
}

// ================================================================ 2. souls
const souls = new Map(); // player id -> { who, id, until }
export function soulSteal(player, who) {
  if (souls.has(player.id)) return false;
  const e = summon(player, who, spotAround(player, 7, 0, 30) ?? spotAround(player, 7, 180, 60), 20 * 8);
  if (!e) return false;
  effect(e, "slowness", 20 * 8, 255);
  setMoveProp(e, "soul");
  lock(player, 20 * 8);
  setPinned(player, true);
  sound(player, "sonicexe.fx.soul", 1, 1);
  if (who === "exe") WHO.exe.say(player, "Your soul tastes like fear.", "soul_taste");
  else WHO.x.say(player, "Your soul belongs on my strings.", "x_soul");
  // out of your body: the view floats up behind you, then is drawn toward him
  const eye = eyeOf(player), f = facing(player);
  safe(() => player.camera.setCamera("minecraft:free", { location: { x: eye.x - f.x * 3.5, y: eye.y + 1.6, z: eye.z - f.z * 3.5 },
    facingLocation: eye, easeOptions: { easeTime: 1.2, easeType: EASE() } }));
  after(26, () => {
    if (!isValid(player) || !isValid(e) || !souls.has(player.id)) return;
    const h = headOf(e), p = eyeOf(player);
    safe(() => player.camera.setCamera("minecraft:free", { location: { x: p.x + (h.x - p.x) * 0.65, y: p.y + 0.6 + (h.y - p.y) * 0.65, z: p.z + (h.z - p.z) * 0.65 },
      facingLocation: h, easeOptions: { easeTime: 2.2, easeType: EASE() } }));
  });
  const corr = pdata(player).corruption ?? 0;
  souls.set(player.id, { who, id: e.id, until: now() + 90 });
  const s = struggleFor(player, 6 + brut() + corr, 76, "§b§lPULL YOUR SOUL BACK", () => soulEnd(player, true), () => soulEnd(player, false));
  if (!s) after(60, () => soulEnd(player, false));
  return true;
}

function soulStep(player, s) {
  const e = world.getEntity(s.id);
  if (!isValid(player) || !isValid(e) || now() > s.until) return soulEnd(player, false);
  // your soul, streaming out of you into his hand
  const a = { x: player.location.x, y: player.location.y + 1.2, z: player.location.z }, b = headOf(e);
  const k = Math.random();
  particle(player.dimension, "sonicexe:soul_wisp", { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
}

function soulEnd(player, free) {
  const s = souls.get(player?.id);
  if (!s) return;
  souls.delete(player.id);
  const e = world.getEntity(s.id);
  if (!isValid(player)) return;
  safe(() => player.camera.clear());
  setPinned(player, false);
  unlock(player);
  if (isValid(e)) setMoveProp(e, "none");
  if (free) {
    title(player, "", "§bYour soul snaps back.", 30);
    sound(player, "sonicexe.fx.soul", 1.6, 0.8);
    addDread(player, 2);
    if (isValid(e)) after(6, () => goneInSmoke(e, s.who));
    return;
  }
  const d = pdata(player);
  d.corruption = Math.min(5, (d.corruption ?? 0) + 1);
  d.corrAt = absTime();
  markDirty(player);
  effect(player, "wither", 60, 1);
  effect(player, "nausea", 80);
  if (isValid(e)) hurt(player, e, 2 + brut());
  actionBar(player, `§4YOUR SOUL: §c${"■".repeat(d.corruption)}§8${"■".repeat(5 - d.corruption)}`);
  addDread(player, 5);
  if (isValid(e)) after(10, () => goneInSmoke(e, s.who, true));
  if (d.corruption >= 5) after(40, () => isValid(player) && soulHarvest(player, s.who));
}

/** All five pieces: he comes for the rest. */
function soulHarvest(player, who) {
  const d = pdata(player);
  d.corruption = 2;
  markDirty(player);
  title(player, "§4YOUR SOUL IS MINE", "§8all of it", 60);
  sound(player, "sonicexe.fx.soul", 0.5, 1);
  fade(player, 0.3, 0, 0, 0.1, 1.0, 1.0);
  after(40, () => {
    if (!isValid(player)) return;
    if (who === "x") xHunt(player, 60 + brut() * 10, true);
    else startHunt(player, 60 + brut() * 10, true);
  });
}

/** Killing either of them gives back every piece. */
export function cleanseSoul(player) {
  const d = pdata(player);
  if (!(d.corruption > 0)) return;
  d.corruption = 0;
  markDirty(player);
  after(40, () => isValid(player) && say(player, "§bYou feel the missing pieces of your soul come back."));
}

function corruptionTick(player) {
  const d = pdata(player);
  const c = d.corruption ?? 0;
  if (c <= 0) return;
  // one piece back for every Minecraft day without losing another
  if (absTime() - (d.corrAt ?? 0) > 24000) {
    d.corruption = c - 1;
    d.corrAt = absTime();
    markDirty(player);
    return;
  }
  if (isBusy(player)) return;
  if (chance(0.006 * c)) actionBar(player, pick(["§8§o...I still have a piece of you.", "§8§oit itches where your soul used to be", "§8§oyou feel thinner"]));
  if (c >= 3 && chance(0.004 * c)) {
    shake(player, 0.4, 1.0);
    effect(player, "nausea", 60);
    particle(player.dimension, "sonicexe:soul_wisp", eyeOf(player));
    sound(player, "sonicexe.fx.soul", 0.7, 0.5);
  }
}

// ---------------------------------------------------------------- corrupted animals
const PASSIVE = /^minecraft:(cow|pig|sheep|chicken|rabbit|goat|mooshroom|llama|turtle|frog|armadillo)$/;
const ANIMAL_SOUND = { cow: "mob.cow.say", pig: "mob.pig.say", sheep: "mob.sheep.say", chicken: "mob.chicken.say", mooshroom: "mob.cow.say", goat: "mob.goat.ambient" };
const corrupts = new Map(); // player id -> { who, ids, until, next }
export function corruptAnimals(player, who) {
  if (corrupts.has(player.id)) return false;
  const list = (safe(() => player.dimension.getEntities({ location: player.location, maxDistance: 28 }), []) ?? [])
    .filter((a) => PASSIVE.test(a.typeId) && !safe(() => a.nameTag, "") && !safe(() => a.getComponent("minecraft:leashable")?.isLeashed, false)
      && !safe(() => a.getComponent("minecraft:is_tamed"), undefined))
    .slice(0, 5);
  if (!list.length) return false;
  const names = ["§4help", "§4HELP ME", "§4run", "§4he's here", "§4it hurts", "§4don't look at me", `§4${player.name}`, "§4he's wearing us"];
  for (const a of list) {
    effect(a, "slowness", 400, 255);
    safe(() => (a.nameTag = pick(names)));
  }
  corrupts.set(player.id, { who, ids: list.map((a) => a.id), until: now() + 200, next: now() });
  sound(player, "sonicexe.fx.flesh", 0.6, 0.6);
  lock(player, 210);
  return true;
}

function corruptStep(player, c) {
  const animals = c.ids.map((id) => world.getEntity(id)).filter(isValid);
  if (!isValid(player) || !animals.length || now() > c.until) return endCorrupt(player, c, animals);
  if (now() < c.next) return;
  c.next = now() + 10;
  const h = eyeOf(player);
  for (const a of animals) {
    safe(() => a.teleport(a.location, { facingLocation: h }));
    if (chance(0.3)) particle(a.dimension, "sonicexe:blood_drip", { x: a.location.x, y: a.location.y + 1.0, z: a.location.z });
    const snd = ANIMAL_SOUND[a.typeId.split(":")[1]];
    if (snd && chance(0.25)) sound(player, snd, rand(0.3, 0.45), 1, a.location);
  }
}

function endCorrupt(player, c, animals) {
  for (const [id, v] of [...corrupts]) if (v === c) corrupts.delete(id);
  if (isValid(player)) unlock(player);
  for (const a of animals) {
    if (brut() >= 2) {
      particle(a.dimension, "sonicexe:blood_drip", { x: a.location.x, y: a.location.y + 0.8, z: a.location.z });
      if (isValid(player)) sound(player, "sonicexe.fx.flesh", rand(0.8, 1.1), 0.8, a.location);
      safe(() => a.kill());
    } else {
      safe(() => (a.nameTag = ""));
      clearEffect(a, "slowness");
    }
  }
  if (isValid(player)) after(10, () => isValid(player) && sound(player, WHO[c.who].giggle, 0.8, 0.6));
}

// ================================================================ 3. shapeshifting & illusions
// ---------------------------------------------------------------- the fake
const FAKE_ID = "sonicexe:fake_sonic";
const fakes = new Map(); // fake id -> { playerId, until, nextHey, turned }
export function fakeSonic(player) {
  const eye = eyeOf(player);
  let spot;
  for (let i = 0; i < 8 && !spot; i++) {
    const s = spotAround(player, rand(20, 28), 0, 45);
    if (s && lineOfSight(player.dimension, eye, { x: s.x, y: s.y + 1.5, z: s.z })) spot = s;
  }
  if (!spot) return false;
  const e = safe(() => player.dimension.spawnEntity(FAKE_ID, spot));
  if (!e) return false;
  moveTo(e, spot, player.dimension, eye);
  fakes.set(e.id, { playerId: player.id, until: now() + 20 * 30, nextHey: now() + 30, turned: false });
  sound(player, "sonicexe.music.fake_hill", 1, 1, spot);
  lock(player, 20 * 32);
  return true;
}

function fakeStep(id, f) {
  const e = world.getEntity(id);
  const player = world.getEntity(f.playerId);
  if (!isValid(e) || !isValid(player) || player.dimension.id !== e.dimension.id) {
    fakes.delete(id);
    if (isValid(e)) safe(() => e.remove());
    if (isValid(player)) unlock(player);
    return;
  }
  if (f.turned) return;
  const d = dist(e.location, player.location);
  if (now() >= f.nextHey) {
    f.nextHey = now() + 120;
    sound(player, "sonicexe.voice.fake_hey", 1, 1, e.location);
  }
  if (d < 6.5 || f.hit) return turnFake(e, f, player, true);
  if (now() > f.until) return turnFake(e, f, player, false);
}

/** It isn't him. It never was. */
function turnFake(e, f, player, close) {
  f.turned = true;
  safe(() => e.setProperty("sonicexe:turn", true));
  cmd(player, "stopsound @s sonicexe.music.fake_hill");
  particle(e.dimension, "sonicexe:glitch_burst", e.location);
  if (close) {
    sound(player, "sonicexe.fx.jumpscare", 1, 1);
    shake(player, 0.9, 0.6);
    redFlash(player);
    title(player, "§4HI.", "", 16);
    sound(player, "sonicexe.laugh_glitch", 1, 1, e.location);
  } else {
    sound(player, "sonicexe.giggle", 0.7, 0.8, e.location);
    after(20, () => isValid(player) && say(player, "§8It wasn't him."));
  }
  after(close ? 14 : 30, () => {
    fakes.delete(e.id);
    if (isValid(e)) {
      smoke(e.dimension, e.location);
      safe(() => e.remove());
    }
    if (!isValid(player)) return;
    unlock(player);
    if (close && activeWho().includes("exe")) {
      if (stageOf(player) >= 3) startHunt(player, undefined, false);
      else after(30, () => isValid(player) && summonBehind(player, "exe"));
    }
  });
}

// ---------------------------------------------------------------- the disguise: a mob that glides at you
const DISGUISES = ["minecraft:cow", "minecraft:pig", "minecraft:sheep", "minecraft:villager_v2", "minecraft:chicken"];
const glides = new Map(); // mob id -> { who, playerId, until }
export function disguise(player, who) {
  if (player.dimension.id !== "minecraft:overworld") return false;
  const spot = spotAround(player, rand(16, 22), 0, 40);
  if (!spot) return false;
  const m = safe(() => player.dimension.spawnEntity(pick(DISGUISES), spot));
  if (!m) return false;
  safe(() => m.addTag("sonicexe:disguise"));
  effect(m, "slowness", 20 * 40, 255);
  glides.set(m.id, { who, playerId: player.id, until: now() + 20 * 30 });
  lock(player, 20 * 30);
  return true;
}

function glideStep(id, g) {
  const m = world.getEntity(id);
  const player = world.getEntity(g.playerId);
  if (!isValid(m) || !isValid(player) || player.dimension.id !== m.dimension.id) {
    glides.delete(id);
    if (isValid(player)) unlock(player);
    return;
  }
  const d = dist(m.location, player.location);
  if (now() > g.until) {
    glides.delete(id);
    unlock(player);
    smoke(m.dimension, m.location);
    safe(() => m.remove());
    return;
  }
  if (d < 2.3) return unzip(m, g, player);
  // no legs move: it slides, faster when you are not looking, and never stops staring
  const seen = isWatching(player, { x: m.location.x, y: m.location.y + 1, z: m.location.z }, 0.9);
  const step = seen ? 0.18 : 0.42;
  const dir = flatDir(m.location, player.location);
  const nx = m.location.x + dir.x * step, nz = m.location.z + dir.z * step;
  const ground = findGround(m.dimension, nx, m.location.y, nz, 2, 3);
  safe(() => m.teleport({ x: nx, y: ground ? ground.y : m.location.y, z: nz }, { facingLocation: eyeOf(player) }));
}

function unzip(m, g, player) {
  glides.delete(m.id);
  const at = { ...m.location };
  particle(m.dimension, "sonicexe:blood_drip", { x: at.x, y: at.y + 1, z: at.z });
  particle(m.dimension, "sonicexe:glitch_burst", at);
  sound(player, "sonicexe.fx.flesh", 0.7, 1, at);
  safe(() => m.remove());
  const e = summon(player, g.who, findGround(player.dimension, at.x, at.y, at.z, 2, 3) ?? at, 60);
  unlock(player);
  if (!e) return;
  scareFace(player, g.who, e);
  hurt(player, e, 2 + brut());
  after(20, () => goneInSmoke(e, g.who, true));
}

// ---------------------------------------------------------------- the fake death screen
export function deathScreen(player, who) {
  if (!config().questions) return false;
  lock(player, 20 * 30);
  hideHud(player, 160);
  setMovement(player, false);
  fade(player, 0.45, 0, 0, 0.2, 2.6, 0.8);
  sound(player, "sonicexe.fx.death", 1, 1);
  after(34, () => isValid(player) && askRespawn(player, who, 0));
  return true;
}

function askRespawn(player, who, round) {
  const form = new ActionFormData()
    .title("§lYou died!")
    .body(`§7Score: §e0\n\n§8${who === "x" ? "Xoniezer" : "Sonic.exe"} was faster.`)
    .button(round ? "§4Respawn" : "Respawn");
  if (!round) form.button("Main Menu");
  showForm(player, form, (res) => {
    if (!isValid(player)) return;
    if (!round && !res.canceled && res.selection === 1) {
      title(player, "§4THERE IS NO MAIN MENU", "", 40);
      sound(player, "sonicexe.fx.static", 1, 1);
      return after(40, () => isValid(player) && askRespawn(player, who, 1));
    }
    // "respawn": you were never dead. He was waiting for you to open your eyes.
    setMovement(player, true);
    unlock(player);
    fade(player, 0, 0, 0, 0.1, 0.6, 0.6);
    after(14, () => {
      if (!isValid(player)) return;
      const e = summon(player, who, spotAround(player, 1.6, 0, 8), 60);
      if (!e) return;
      scareFace(player, who, e);
      if (who === "exe") WHO.exe.say(player, "Again? Bleed slower this time.", "try_again");
      else WHO.x.say(player, "Again. I'm not finished with you.", "x_again");
      after(24, () => goneInSmoke(e, who, true));
    });
  });
}

// ---------------------------------------------------------------- statues: they move when you don't look
const statues = new Map(); // player id -> { who, ids, until, next }
export function statuesAround(player, who) {
  if (statues.has(player.id)) return false;
  const n = randInt(5, 8);
  const base = rand(0, 360);
  const ids = [];
  for (let i = 0; i < n; i++) {
    const a = ((base + (360 / n) * i) * Math.PI) / 180, r = rand(13, 18), p = player.location;
    const spot = findGround(player.dimension, p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r, 4, 6);
    const e = spot && safe(() => player.dimension.spawnEntity(CLONE[who], spot));
    if (!e) continue;
    moveTo(e, spot, player.dimension, eyeOf(player));
    ids.push(e.id);
  }
  if (ids.length < 3) {
    for (const id of ids) safe(() => world.getEntity(id)?.remove());
    return false;
  }
  statues.set(player.id, { who, ids, until: now() + 20 * 28, next: now() + 20 });
  lock(player, 20 * 29);
  sound(player, "sonicexe.fx.static", 0.6, 0.6);
  actionBar(player, who === "x" ? "§5Do not take your eyes off a god." : "§4Don't. Blink.");
  return true;
}

function statueStep(player, s) {
  const list = s.ids.map((id) => world.getEntity(id)).filter(isValid);
  if (!isValid(player) || !list.length) return endStatues(player, s, list, false);
  if (now() > s.until) return endStatues(player, s, list, true);
  if (now() < s.next) return;
  s.next = now() + 10;
  for (const e of list) {
    if (isWatching(player, headOf(e), 0.86) && lineOfSight(player.dimension, eyeOf(player), headOf(e))) continue;
    const d = dist(e.location, player.location);
    if (d < 2.2) {
      // it got you
      const face = spotAround(player, 1.1, 0, 5);
      if (face) moveTo(e, face, player.dimension, eyeOf(player));
      safe(() => e.setProperty("sonicexe:action", "scream"));
      sound(player, "sonicexe.fx.jumpscare", 1, 0.9);
      shake(player, 0.8, 0.5);
      hurt(player, e, 2 + brut());
      return after(10, () => endStatues(player, s, s.ids.map((id) => world.getEntity(id)).filter(isValid), false));
    }
    const dir = flatDir(e.location, player.location);
    const step = Math.min(1.6, d - 1.6);
    const g = findGround(e.dimension, e.location.x + dir.x * step, e.location.y, e.location.z + dir.z * step, 2, 3);
    if (g) {
      moveTo(e, g, e.dimension, eyeOf(player));
      sound(player, "step.stone", 0.5, 0.6, g);
    }
  }
}

function endStatues(player, s, list, survived) {
  for (const [id, v] of [...statues]) if (v === s) statues.delete(id);
  for (const e of list) {
    particle(e.dimension, "sonicexe:glitch_burst", e.location);
    safe(() => e.remove());
  }
  if (!isValid(player)) return;
  unlock(player);
  if (survived) {
    say(player, s.who === "x" ? "§5<Xoniezer>§r ...Perceptive." : "§4<Sonic.exe>§r ...You didn't blink.");
    giveRings(player, 5 + brut());
  } else sound(player, WHO[s.who].laugh, 1, 0.8);
}

// ================================================================ 4. black smoke and flight
// ---------------------------------------------------------------- smoke-hop stalking
const stalks = new Map(); // player id -> { who, id, until, watched, nextHop }
export function smokeStalk(player, who) {
  if (stalks.has(player.id)) return false;
  const e = summon(player, who, spotAround(player, rand(26, 32), 0, 60), 20 * 36);
  if (!e) return false;
  smoke(e.dimension, e.location);
  sound(player, "sonicexe.fx.smoke", 0.8, 0.6, e.location);
  stalks.set(player.id, { who, id: e.id, until: now() + 20 * 35, watched: 0, nextHop: now() + 40 });
  lock(player, 20 * 36);
  return true;
}

function stalkStep(player, s) {
  const e = world.getEntity(s.id);
  if (!isValid(player) || !isValid(e) || now() > s.until) return endStalk(player, s, e, "");
  const seen = isWatching(player, headOf(e), 0.9) && lineOfSight(player.dimension, eyeOf(player), headOf(e));
  if (seen) {
    s.watched += 2;
    if (s.watched >= 120) return endStalk(player, s, e, s.who === "x" ? "§5<Xoniezer>§r Hm. Watch me, then. It changes nothing." : "§4<Sonic.exe>§r ...Fine. Watch me, then.");
    return;
  }
  if (now() < s.nextHop) return;
  s.nextHop = now() + randInt(30, 60);
  const d = dist(e.location, player.location);
  const spot = spotAround(player, Math.max(3, d * 0.6), 180, 70);
  if (!spot) return;
  smoke(e.dimension, e.location);
  moveTo(e, spot, player.dimension, eyeOf(player));
  smoke(e.dimension, spot);
  sound(player, "sonicexe.fx.smoke", 1, 0.9, spot);
  if (dist(spot, player.location) <= 4.2) {
    if (s.who === "exe") WHO.exe.say(player, "Found you.", "found_you");
    else WHO.x.say(player, "Ah. There you are.", config().jumpscares ? undefined : "x_found"); // the scare says it out loud
    scareFace(player, s.who, e);
    if (stageOf(player) >= 3) {
      stalks.delete(player.id);
      WHO[s.who].scenes.delete(e.id);
      unlock(player);
      return s.who === "x" ? xHunt(player, undefined, false, e) : startHunt(player, undefined, false, e);
    }
    return endStalk(player, s, e, "");
  }
}

function endStalk(player, s, e, line) {
  for (const [id, v] of [...stalks]) if (v === s) stalks.delete(id);
  if (isValid(player)) {
    unlock(player);
    if (line) say(player, line);
  }
  if (isValid(e)) after(line ? 4 : 10, () => goneInSmoke(e, s.who));
}

// ---------------------------------------------------------------- flyover: across the sky, above the trees
const flights = new Map(); // player id -> { who, id, from, to, t, len, stare }
export function flyover(player, who) {
  if (flights.has(player.id) || !outdoors(player)) return false;
  const f = facing(player), p = player.location, side = { x: -f.z, z: f.x };
  const from = { x: p.x + f.x * 30 + side.x * 26, y: p.y + 16, z: p.z + f.z * 30 + side.z * 26 };
  const to = { x: p.x + f.x * 8 - side.x * 34, y: p.y + 21, z: p.z + f.z * 8 - side.z * 34 };
  const e = summon(player, who, from, 220);
  if (!e) return false;
  safe(() => e.triggerEvent("sonicexe:float_on"));
  WHO[who].act(e, "float", 220);
  flights.set(player.id, { who, id: e.id, from, to, t: 0, len: 140, stare: 0 });
  sound(player, "sonicexe.fx.smoke", 0.6, 0.7, from);
  return true;
}

function flightStep(player, fl) {
  const e = world.getEntity(fl.id);
  if (!isValid(player) || !isValid(e)) return flights.delete(player?.id);
  const seen = isWatching(player, headOf(e), 0.95);
  // look at him and he stops in the air to look back
  if (seen && fl.stare < 40) fl.stare += 2;
  else fl.t += 2;
  if (fl.stare === 40) {
    fl.stare = 41;
    sound(player, WHO[fl.who].laugh, 0.8, 0.8, e.location);
  }
  const k = Math.min(1, fl.t / fl.len);
  const s = k * k * (3 - 2 * k);
  const pos = { x: fl.from.x + (fl.to.x - fl.from.x) * s, y: fl.from.y + (fl.to.y - fl.from.y) * s + Math.sin(k * Math.PI) * 4, z: fl.from.z + (fl.to.z - fl.from.z) * s };
  safe(() => e.teleport(pos, { facingLocation: eyeOf(player) }));
  particle(e.dimension, "sonicexe:smoke_trail", { x: pos.x, y: pos.y + 1, z: pos.z });
  if (k >= 1) {
    flights.delete(player.id);
    safe(() => e.triggerEvent("sonicexe:float_off"));
    goneInSmoke(e, fl.who);
    if (stageOf(player) >= 3 && chance(0.5)) after(30, () => isValid(player) && summonBehind(player, fl.who));
  }
}

// ================================================================ 5. mind and dreams
// ---------------------------------------------------------------- domination
const doms = new Map(); // player id -> { who, id, until, phase }
export function dominate(player, who) {
  if (doms.has(player.id)) return false;
  if (who === "exe") {
    // a hand comes down on top of your head from behind
    const e = summon(player, "exe", spotAround(player, 0.9, 180, 10), 20 * 7);
    if (!e) return false;
    setMoveProp(e, "dominate");
    effect(e, "slowness", 20 * 7, 255);
    const r = safe(() => player.getRotation(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
    safe(() => player.teleport(player.location, { rotation: { x: 70, y: r.y } }));
    setPinned(player, true);
    setCameraLock(player, true);
    effect(player, "slowness", 100, 4);
    shake(player, 0.6, 0.6);
    WHO.exe.say(player, "On your knees.", "knees");
    lock(player, 20 * 7);
    doms.set(player.id, { who, id: e.id, until: now() + 20 * 6 });
    const s = struggleFor(player, 6 + brut(), 70, "§4§lHIS HAND IS ON YOUR HEAD", () => endDom(player, true), () => endDom(player, false));
    if (!s) after(70, () => endDom(player, false));
    return true;
  }
  // Xoniezer: "Look at me." Strings turn your head to him and drag you to his feet.
  const e = summon(player, "x", spotAround(player, 11, 0, 40), 20 * 8);
  if (!e) return false;
  effect(e, "slowness", 20 * 8, 255);
  safe(() => e.setProperty("sonicexe:action", "strings"));
  WHO.x.say(player, "Mortal.", "x_mortal");
  title(player, "", "§5look at me", 40);
  sound(player, "sonicexe.fx.x_strings", 1, 1);
  setMovement(player, false);
  lock(player, 20 * 8);
  doms.set(player.id, { who, id: e.id, until: now() + 20 * 7, phase: "drag" });
  return true;
}

function domStep(player, d) {
  const e = world.getEntity(d.id);
  if (!isValid(player) || !isValid(e) || now() > d.until) return endDom(player, d.who === "x");
  if (d.who === "exe") {
    const hand = { x: e.location.x, y: e.location.y, z: e.location.z };
    const dir = flatDir(hand, player.location);
    safe(() => e.teleport({ x: player.location.x - dir.x * 0.9, y: player.location.y, z: player.location.z - dir.z * 0.9 }, { facingLocation: eyeOf(player) }));
    return;
  }
  if (d.phase !== "drag") return;
  const dd = dist(e.location, player.location);
  if (dd < 2.2) {
    d.phase = "kneel";
    d.until = now() + 50;
    setMoveProp(e, "dominate");
    const r = safe(() => player.getRotation(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
    safe(() => player.teleport(player.location, { rotation: { x: 65, y: r.y } }));
    setCameraLock(player, true);
    effect(player, "slowness", 80, 4);
    hurt(player, e, 2 + brut());
    title(player, "§5KNEEL", "", 30);
    WHO.x.say(player, "Kneel before a god.", "x_kneel");
    return;
  }
  const dir = flatDir(player.location, e.location);
  const nx = player.location.x + dir.x * 0.18, nz = player.location.z + dir.z * 0.18;
  const g = findGround(player.dimension, nx, player.location.y, nz, 1, 3);
  safe(() => player.teleport({ x: nx, y: g ? g.y : player.location.y, z: nz }, { facingLocation: headOf(e) }));
  if (chance(0.15)) particle(player.dimension, "sonicexe:x_motes", eyeOf(player));
}

function endDom(player, free) {
  const d = doms.get(player?.id);
  if (!d) return;
  doms.delete(player.id);
  const e = world.getEntity(d.id);
  if (!isValid(player)) return;
  setPinned(player, false);
  setMovement(player, true);
  setCameraLock(player, false);
  unlock(player);
  if (d.who === "exe") {
    if (free) say(player, "§4<Sonic.exe>§r ...Defiant. I like that.");
    else if (isValid(e)) {
      hurt(player, e, 3 + brut());
      WHO.exe.say(player, "Good.", "good");
    }
  }
  if (isValid(e)) after(8, () => goneInSmoke(e, d.who, !free));
}

// ---------------------------------------------------------------- dreams
const DREAM_Y = 300;
const dreams = new Map(); // player id -> dream
let dreamCount = 0;
const CONTAINER = /chest|barrel|shulker|furnace|smoker|hopper|dropper|dispenser|brewing_stand|crafter|decorated_pot|chiseled_bookshelf|lectern|jukebox|campfire|frame|suspicious|_shelf$|vault/;
const LIGHTS = /torch|lantern|glowstone|shroomlight|lit_redstone_lamp|candle|end_rod|lit_pumpkin|froglight|sea_lantern|^minecraft:light_block|beacon/;

function fillBox(dim, b, p) {
  safe(() => dim.fillBlocks(new BlockVolume({ x: b.x1, y: b.y1, z: b.z1 }, { x: b.x2, y: b.y2, z: b.z2 }), p));
}

function trackBox(box, add) {
  const ws = worldState();
  ws.dreamBoxes = (ws.dreamBoxes ?? []).filter((b) => !(b.x1 === box.x1 && b.y1 === box.y1 && b.z1 === box.z1));
  if (add) ws.dreamBoxes.push(box);
  saveWorld();
}

function emptySky(dim, b) {
  for (let x = b.x1; x <= b.x2; x++) {
    for (let y = b.y1; y <= b.y2; y++) {
      for (let z = b.z1; z <= b.z2; z++) {
        const k = safe(() => dim.getBlock({ x, y, z }));
        if (!k || !k.isAir) return false;
      }
    }
  }
  return true;
}

/** Sleep, and wake in a copy of your room floating in the dark. */
export function dream(player, who) {
  if (dreams.has(player.id) || player.dimension.id !== "minecraft:overworld") return false;
  const dim = player.dimension;
  const top = safe(() => dim.heightRange.max, 320) ?? 320;
  const p = player.location;
  const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
  if (by > DREAM_Y - 24 || DREAM_Y + 10 >= top) return false;
  const sid = `sonicexe:dream${++dreamCount}`;
  const from = { x: bx - 6, y: by - 1, z: bz - 6 }, to = { x: bx + 6, y: by + 5, z: bz + 6 };
  safe(() => world.structureManager.delete(sid));
  const st = safe(() => world.structureManager.createFromWorld(sid, dim, from, to,
    { includeBlocks: true, includeEntities: false, saveMode: safe(() => StructureSaveMode.Memory, "Memory") ?? "Memory" }));
  if (!st) return false;
  const oy = DREAM_Y;
  const outer = { dim: dim.id, x1: bx - 8, y1: oy - 2, z1: bz - 8, x2: bx + 8, y2: oy + 8, z2: bz + 8 };
  // only in empty sky: never over somebody's sky base
  if (!emptySky(dim, outer)) {
    safe(() => world.structureManager.delete(sid));
    return false;
  }
  trackBox(outer, true);
  const d = pdata(player);
  d.dream = { x: p.x, y: p.y, z: p.z, box: outer };
  savePlayer(player);
  // walls you can't break out of, black walls you can see, then your room inside
  fillBox(dim, outer, perm("minecraft:barrier"));
  fillBox(dim, { x1: bx - 7, y1: oy - 1, z1: bz - 7, x2: bx + 7, y2: oy + 7, z2: bz + 7 }, perm("minecraft:black_concrete"));
  const placed = safe(() => (world.structureManager.place(st, dim, { x: bx - 6, y: oy, z: bz - 6 }, { includeEntities: false }), true), false);
  safe(() => world.structureManager.delete(sid));
  if (!placed) {
    fillBox(dim, outer, perm("minecraft:air"));
    trackBox(outer, false);
    d.dream = null;
    savePlayer(player);
    return false;
  }
  // nothing in a dream is yours to keep; and the lights are its to take
  const lights = [];
  const air = perm("minecraft:air");
  for (let x = bx - 6; x <= bx + 6; x++) {
    for (let y = oy; y <= oy + 6; y++) {
      for (let z = bz - 6; z <= bz + 6; z++) {
        const b = safe(() => dim.getBlock({ x, y, z }));
        if (!b || b.isAir) continue;
        if (CONTAINER.test(b.typeId)) safe(() => b.setPermutation(air));
        else if (LIGHTS.test(b.typeId)) lights.push({ x, y, z });
      }
    }
  }
  const dy = oy - (by - 1);
  const spot = findGround(dim, p.x, p.y + dy, p.z, 2, 3) ?? findGround(dim, p.x + 1, p.y + dy, p.z, 2, 3) ?? findGround(dim, p.x, p.y + dy, p.z + 1, 2, 3)
    ?? { x: p.x, y: p.y + dy + 0.6, z: p.z };
  const r = safe(() => player.getRotation(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  safe(() => player.teleport(spot, { rotation: { x: 0, y: r.y } }));
  cmd(player, "fog @s push sonicexe:dream_fog sonicexe_dream");
  safe(() => player.playMusic("sonicexe.music.dream", { loop: true, fade: 2, volume: 0.9 }));
  sound(player, "sonicexe.fx.dream", 1, 1);
  dreams.set(player.id, { who, box: outer, inner: { x1: bx - 6, y1: oy, z1: bz - 6, x2: bx + 6, y2: oy + 6, z2: bz + 6 }, lights, t: 0, figure: undefined,
    seen: 0, dimId: dim.id, ret: { x: p.x, y: p.y, z: p.z } });
  lock(player, 20 * 40);
  addDread(player, 4);
  return true;
}

function dreamSpot(dm, player, far) {
  const b = dm.inner;
  const dim = player.dimension;
  let best, bestD = far ? -1 : 1e9;
  for (let i = 0; i < 24; i++) {
    const s = findGround(dim, rand(b.x1 + 0.5, b.x2 + 0.5), b.y1 + 3, rand(b.z1 + 0.5, b.z2 + 0.5), 3, 3);
    if (!s || s.y < b.y1 || s.y > b.y2 - 1) continue;
    const d = dist(s, player.location);
    if (d < 1.6) continue;
    if (far ? d > bestD : d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

function dreamFigure(dm, player, far) {
  const old = dm.figure && world.getEntity(dm.figure);
  if (isValid(old)) {
    particle(old.dimension, "sonicexe:glitch_burst", old.location);
    safe(() => old.remove());
  }
  const spot = far ? dreamSpot(dm, player, true) : spotAround(player, 1.6, 180, 20);
  const e = spot && safe(() => player.dimension.spawnEntity(CLONE[dm.who], spot));
  if (!e) return;
  moveTo(e, spot, player.dimension, eyeOf(player));
  dm.figure = e.id;
  dm.seen = 0;
}

function dreamStep(player, dm) {
  if (!isValid(player)) return;
  if (player.dimension.id !== dm.dimId) return endDream(player, dm, false);
  dm.t += 2;
  const t = dm.t;
  const W = WHO[dm.who];
  if (t === 30) {
    if (dm.who === "exe") W.say(player, "Sleep. Dream of me.", "dream_of_me");
    else W.say(player, "Dream, mortal. I live there now.", "x_dream");
  }
  // blood on the floor, a little more every few seconds
  if (t >= 60 && t % 40 === 0) {
    const s = dreamSpot(dm, player, false);
    if (s) safe(() => player.dimension.setBlockPermutation(s, perm("sonicexe:blood_puddle")));
  }
  // and the lights go out, one by one
  if (t >= 80 && t % 12 === 0 && dm.lights.length) {
    const l = dm.lights.splice(randInt(0, dm.lights.length - 1), 1)[0];
    safe(() => player.dimension.setBlockPermutation(l, perm("minecraft:air")));
    sound(player, "random.fizz", 0.6, 0.5, l);
  }
  if (t === 120 || t === 220) dreamFigure(dm, player, true);
  const fig = dm.figure && world.getEntity(dm.figure);
  if (isValid(fig) && t < 300) {
    if (isWatching(player, headOf(fig), 0.92)) {
      dm.seen += 2;
      if (dm.seen >= 20) {
        particle(fig.dimension, "sonicexe:glitch_burst", fig.location);
        safe(() => fig.remove());
        dm.figure = undefined;
        sound(player, "sonicexe.fx.static", 1.2, 0.5);
      }
    }
  }
  if (t === 260) {
    // something knocks on the walls of your room, from the outside
    for (let i = 0; i < 4; i++) {
      after(i * 9, () => isValid(player) && sound(player, "random.door_close", 0.5, 1,
        { x: player.location.x + rand(-6, 6), y: player.location.y + 1, z: player.location.z + rand(-6, 6) }));
    }
    if (dm.who === "exe") W.say(player, "You let me in. Mistake.", "let_me_in");
    else W.say(player, "Step inside. My mouth is a door.", "x_mouth");
  }
  if (t === 320) {
    dreamFigure(dm, player, false);
    const e = dm.figure && world.getEntity(dm.figure);
    if (isValid(e)) {
      safe(() => e.setProperty("sonicexe:action", "scream"));
      sound(player, "sonicexe.fx.jumpscare", 1, 1);
      shake(player, 1.0, 0.7);
      redFlash(player);
    }
    if (dm.who === "exe") W.say(player, "Wake up. Oh. You can't.", "wake_up");
    else W.say(player, "You will wake when I allow it.");
  }
  if (t === 344) fade(player, 0, 0, 0, 0.3, 1.2, 1.0);
  if (t >= 360) endDream(player, dm, true);
}

function clearDream(player, dm) {
  dreams.delete(player.id);
  const fig = dm.figure && world.getEntity(dm.figure);
  if (isValid(fig)) safe(() => fig.remove());
  const d = pdata(player);
  d.dream = null;
  savePlayer(player);
}

function endDream(player, dm, wake) {
  clearDream(player, dm);
  const dim = safe(() => world.getDimension(dm.dimId));
  if (isValid(player)) {
    if (wake || player.dimension.id === dm.dimId) safe(() => player.teleport(dm.ret, { dimension: dim }));
    cmd(player, "fog @s remove sonicexe_dream");
    safe(() => player.stopMusic());
    unlock(player);
    if (wake) after(30, () => isValid(player) && actionBar(player, "§8§oyou don't feel rested."));
  }
  if (dim) after(4, () => cleanBoxes());
}

/** Clear dream rooms nobody is standing in (also after a crash). */
function cleanBoxes() {
  const ws = worldState();
  const boxes = ws.dreamBoxes ?? [];
  if (!boxes.length) return;
  const keep = [];
  for (const b of boxes) {
    const dim = safe(() => world.getDimension(b.dim));
    const inside = allPlayers().some((p) => p.dimension.id === b.dim && p.location.x >= b.x1 - 2 && p.location.x <= b.x2 + 3 &&
      p.location.y >= b.y1 - 2 && p.location.y <= b.y2 + 3 && p.location.z >= b.z1 - 2 && p.location.z <= b.z2 + 3);
    const loaded = dim && safe(() => dim.isChunkLoaded({ x: b.x1, y: b.y1, z: b.z1 }) && dim.isChunkLoaded({ x: b.x2, y: b.y2, z: b.z2 }), false);
    if (inside || !loaded) {
      keep.push(b);
      continue;
    }
    fillBox(dim, b, perm("minecraft:air"));
  }
  if (keep.length !== boxes.length) {
    ws.dreamBoxes = keep;
    saveWorld();
  }
}

/** They fell asleep. Maybe they dream. */
function sleepCheck(player) {
  if (dreams.has(player.id) || isBusy(player) || !isNight()) return;
  if (!safe(() => player.isSleeping, false)) {
    sleepers.delete(player.id);
    return;
  }
  if (sleepers.has(player.id)) return;
  sleepers.add(player.id);
  const who = activeWho();
  if (!who.length) return;
  const d = pdata(player);
  if (absTime() - (d.lastDream ?? -1e9) < 24000) return;
  if (!chance([0.15, 0.35, 0.6][stageOf(player) - 1])) {
    if (who.includes("exe") && chance(0.35)) {
      after(30, () => {
        if (!isValid(player)) return;
        WHO.exe.whisper(player, "Sleep. I'll be inside your head.");
        voice(player, "sleep");
      });
    }
    return;
  }
  d.lastDream = absTime();
  markDirty(player);
  const w = pick(who);
  fade(player, 0, 0, 0, 0.6, 1.6, 1.4);
  after(20, () => isValid(player) && safe(() => player.isSleeping, false) && dream(player, w));
}
const sleepers = new Set();

// ================================================================ ticking, cleanup, events
/** Runs every 2 ticks. */
export function coreFastTick() {
  for (const [pid, s] of [...stops]) safe(() => stopStep(world.getEntity(pid), s));
  for (const [pid, s] of [...souls]) safe(() => soulStep(world.getEntity(pid), s));
  for (const [pid, l] of [...loops]) safe(() => loopStep(world.getEntity(pid), l));
  for (const [pid, d] of [...doms]) safe(() => domStep(world.getEntity(pid), d));
  for (const [pid, f] of [...flights]) safe(() => flightStep(world.getEntity(pid), f));
  for (const [pid, s] of [...stalks]) safe(() => stalkStep(world.getEntity(pid), s));
  for (const [pid, dm] of [...dreams]) {
    const p = world.getEntity(pid);
    if (!isValid(p)) continue; // offline: handled when they come back
    safe(() => dreamStep(p, dm));
  }
  for (const [id, g] of [...glides]) safe(() => glideStep(id, g));
  for (const [id, f] of [...fakes]) safe(() => fakeStep(id, f));
  for (const [pid, w] of [...warps]) safe(() => warpStep(world.getEntity(pid), w));
}

let slow = 0;
let booted = false;
/** Runs every 20 ticks. */
export function coreTick() {
  if (!booted) {
    booted = true;
    const raw = safe(() => world.getDynamicProperty(WARP_KEY));
    const list = typeof raw === "string" ? safe(() => JSON.parse(raw), []) ?? [] : [];
    pendingRestores.push(...list);
  }
  for (const [pid, c] of [...corrupts]) safe(() => corruptStep(world.getEntity(pid), c));
  for (const [pid, s] of [...statues]) safe(() => statueStep(world.getEntity(pid), s));
  for (const p of allPlayers()) {
    safe(() => sleepCheck(p));
    safe(() => corruptionTick(p));
  }
  if (++slow % 3 === 0) {
    safe(retryRestores);
    safe(cleanBoxes);
  }
}

/** A player respawned, rejoined or the haunting was reset: undo everything that holds them. */
export function releaseCoreFor(player) {
  const pid = player.id;
  const dm = dreams.get(pid);
  if (dm) endDream(player, dm, false);
  else {
    const d = pdata(player);
    if (d.dream) {
      // they left (or the game closed) in the middle of a dream
      safe(() => player.teleport({ x: d.dream.x, y: d.dream.y, z: d.dream.z }, { dimension: world.getDimension("minecraft:overworld") }));
      cmd(player, "fog @s remove sonicexe_dream");
      safe(() => player.stopMusic());
      d.dream = null;
      savePlayer(player);
    }
  }
  if (souls.has(pid)) soulEnd(player, true);
  if (doms.has(pid)) endDom(player, true);
  const st = stops.get(pid);
  if (st) endStop(player, st, world.getEntity(st.id), false);
  const lp = loops.get(pid);
  if (lp) endLoop(player, lp);
  const w = warps.get(pid);
  if (w) endWarp(player, w);
  safe(() => player.camera.clear());
  cmd(player, "fog @s remove sonicexe_hell");
  cmd(player, "fog @s remove sonicexe_timestop");
}

export function clearCore() {
  for (const p of allPlayers()) releaseCoreFor(p);
  for (const [id] of [...fakes]) safe(() => world.getEntity(id)?.remove());
  for (const [id] of [...glides]) safe(() => world.getEntity(id)?.remove());
  for (const s of statues.values()) for (const id of s.ids) safe(() => world.getEntity(id)?.remove());
  fakes.clear();
  glides.clear();
  statues.clear();
  corrupts.clear();
  stalks.clear();
  flights.clear();
  retryRestores();
}

// the fake can be hit; the disguise can be killed
safe(() => world.afterEvents.entityHitEntity.subscribe((ev) => {
  const hit = ev.hitEntity;
  if (ev.damagingEntity?.typeId !== "minecraft:player" || !hit) return;
  const f = fakes.get(safe(() => hit.id));
  if (f) f.hit = true;
}));
safe(() => world.afterEvents.entityDie.subscribe((ev) => {
  const dead = ev.deadEntity;
  const id = safe(() => dead.id);
  const g = id && glides.get(id);
  if (!g) return;
  glides.delete(id);
  const player = world.getEntity(g.playerId);
  if (!isValid(player)) return;
  unlock(player);
  sound(player, WHO[g.who].laugh, 0.7, 0.9, safe(() => dead.location));
  say(player, g.who === "x" ? "§8It was never an animal. It was never anything." : "§8It was never a cow.");
}));

// ================================================================ events for both directors
function list(who, pre) {
  const id = (s) => pre + s;
  return [
    { id: id("hellscape"), w: 2, big: true, ok: manip, st: [0, 0.7, 1.4], cd: 24000, run: (p) => hellscape(p, who) },
    { id: id("loop"), w: 3, st: [0.3, 1, 1.3], cd: 9000, run: (p) => endlessLoop(p, who) },
    { id: id("time_stop"), w: 2, big: true, st: [0, 0.8, 1.4], cd: 12000, run: (p) => timeStop(p, who) },
    { id: id("soul"), w: 3, big: true, st: [0, 0.8, 1.5], cd: 9000, run: (p) => soulSteal(p, who) },
    { id: id("corrupt"), w: 3, ok: manip, st: [0.3, 1, 1.3], cd: 9000, run: (p) => corruptAnimals(p, who) },
    { id: id("disguise"), w: 3, st: [0.4, 1, 1.3], cd: 6000, run: (p) => disguise(p, who) },
    { id: id("death_screen"), w: 2, ok: (c) => c.questions && c.jumpscares, st: [0, 1, 1.3], cd: 18000, run: (p) => deathScreen(p, who) },
    { id: id("statues"), w: 3, st: [0.3, 1, 1.3], cd: 6000, run: (p) => statuesAround(p, who) },
    { id: id("smoke_stalk"), w: 4, st: [1, 1, 1], cd: 3000, run: (p) => smokeStalk(p, who) },
    { id: id("flyover"), w: 3, st: [1, 1, 1], cd: 4000, run: (p) => flyover(p, who) },
    { id: id("dominate"), w: 3, st: [0, 1, 1.4], cd: 6000, run: (p) => dominate(p, who) },
    { id: id("dream"), w: 0, run: (p) => dream(p, who) },
  ];
}
export const EXE_CORE_EVENTS = [...list("exe", ""), { id: "fake_sonic", w: 3, st: [1, 1, 0.8], cd: 12000, run: (p) => fakeSonic(p) }];
export const X_CORE_EVENTS = list("x", "x_");
