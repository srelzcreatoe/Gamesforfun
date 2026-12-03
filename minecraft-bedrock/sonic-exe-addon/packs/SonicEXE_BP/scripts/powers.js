// New nightmares, for both of them, from Sonic.exe, Lord X and Sonic.OMT:
//   too_slow       the finger wag, an arm's length from your face: "You're too slow"
//   one_more_time  GAME OVER... and then he asks if you want to play one more time (OMT)
//   sky_face       look up: his face fills the sky, grinning, and it keeps coming closer (OMT)
//   grab           Lord X: one arm stretches across the room, grabs you, drags you to him
//   spikes         both fists into the ground and a wave of bone spikes runs at you (step aside!)
//   hill_act       the ground dies around you: HILL ACT 1 (natural blocks only)
//   blood_rain     the sky bleeds
//   static         PLEASE STAND BY... and he is right there when the picture comes back
//   puppet_dance   Xoniezer makes you dance on his strings
//   scream         in your face, screaming
// Plus gore when they hit or kill you, and the rewards for fighting back.
import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import {
  rand, randInt, pick, chance, now, safe, after, isValid, dist, flatDir, facing, findGround, spotAround,
  sound, soundAt, voice, title, actionBar, effect, fade, particle, perm, setBlock, playersIn, shake,
  setMovement, setCameraLock, knock,
} from "./util.js";
import { config } from "./store.js";
import { lock, unlock, registerSceneKind, exeHooks } from "./exe.js";
import { registerXSceneKind, xHooks } from "./xoniezer.js";
import { WHO, stageOf, addDread, scareFace, hurt, summonBehind, hideHud } from "./dread.js";
import { giveRings, scatterRings } from "./rings.js";
import { EMERALD_ID, EYE_ID } from "./loot.js";

const brut = () => config().brutality;

function front(player, d, spread = 15) {
  return spotAround(player, d, 0, spread, 12);
}

function summon(player, who, spot, action, ticks = 40) {
  if (!spot) return undefined;
  const e = WHO[who].summon(player, spot);
  if (!e) return undefined;
  safe(() => e.triggerEvent("sonicexe:stalk"));
  if (action) WHO[who].act(e, action, ticks);
  return e;
}

function headOf(e) {
  return { x: e.location.x, y: e.location.y + 1.9, z: e.location.z };
}

// ---------------------------------------------------------------- "act": do one thing, then go
function startAct(player, who, e, ticks, then = "vanish") {
  WHO[who].scenes.set(e.id, { kind: "act", who, playerId: player.id, until: now() + ticks, then });
  lock(player, ticks + 10);
}

function actTick(e, sc, player) {
  if (now() <= sc.until) return;
  const W = WHO[sc.who];
  if (sc.then === "scare" && dist(e.location, player.location) < 8) {
    scareFace(player, sc.who, e);
    hurt(player, e, 2 + brut());
    shake(player, 0.7, 0.8);
  }
  W.gone(e, true, false);
}

// ---------------------------------------------------------------- too slow
export function tooSlow(player, who) {
  const e = summon(player, who, front(player, 4.5), "too_slow", 70);
  if (!e) return false;
  voice(player, who === "x" ? "x_weak" : "too_slow");
  title(player, who === "x" ? "§5TOO SLOW" : "§4YOU'RE TOO SLOW", "", 50);
  sound(player, WHO[who].giggle, 0.8, 1, e.location);
  startAct(player, who, e, 70, stageOf(player) >= 3 ? "scare" : "vanish");
  return true;
}

// ---------------------------------------------------------------- one more time (Sonic.OMT)
function showForm(player, form, cb, tries = 0) {
  form.show(player).then((res) => {
    if (res.canceled && res.cancelationReason === "UserBusy" && tries < 20) {
      return after(10, () => isValid(player) && showForm(player, form, cb, tries + 1));
    }
    cb(res);
  }).catch(() => cb({ canceled: true }));
}

export function oneMoreTime(player, who = "exe") {
  if (!config().questions) return false;
  lock(player, 20 * 25);
  hideHud(player, 120);
  setMovement(player, false);
  fade(player, 0, 0, 0, 0.3, 4.6, 1.0);
  sound(player, "sonicexe.music.gameover", 1, 1);
  after(20, () => {
    if (!isValid(player)) return;
    title(player, "§4GAME OVER", who === "x" ? "§5no continues" : "§8you were too slow", 70);
    voice(player, who === "x" ? "x_never" : "game_over");
  });
  after(110, () => {
    if (!isValid(player)) return;
    setMovement(player, true);
    const form = new ActionFormData()
      .title(who === "x" ? "§5ONE MORE TIME?" : "§4ONE MORE TIME?")
      .body("§8He's waiting for your answer.")
      .button("Yes")
      .button("No");
    showForm(player, form, (res) => {
      if (!isValid(player)) return;
      unlock(player);
      addDread(player, 6);
      const W = WHO[who];
      if (!res.canceled && res.selection === 0) {
        W.say(player, "One more time.", who === "exe" ? "one_more_time" : "x_again");
        after(30, () => isValid(player) && summonBehind(player, who));
      } else {
        W.say(player, "That wasn't a question.", who === "exe" ? "wrong" : "x_never");
        after(10, () => isValid(player) && screamScare(player, who, true));
      }
    });
  });
  return true;
}

// ---------------------------------------------------------------- the face in the sky (Sonic.OMT)
const skyFaces = new Map(); // entity id -> { playerId, who, until }

export function skyFace(player, who) {
  const dim = player.dimension;
  if (dim.id === "minecraft:nether") return false;
  const sky = safe(() => dim.getSkyLightLevel(player.getHeadLocation()), 0) ?? 0;
  if (sky < 8) return false; // only under the open sky
  const f = facing(player);
  const l = player.location;
  const loc = { x: l.x + f.x * 70, y: Math.min(300, l.y + 42), z: l.z + f.z * 70 };
  const e = safe(() => dim.spawnEntity(who === "x" ? "sonicexe:sky_face_x" : "sonicexe:sky_face", loc));
  if (!e) return false;
  skyFaces.set(e.id, { playerId: player.id, who, until: now() + 20 * 16 });
  title(player, " ", "§8look up.", 60);
  voice(player, who === "x" ? "x_see" : "look_up");
  sound(player, "sonicexe.fx.glitch", 0.4, 1);
  after(40, () => isValid(player) && sound(player, WHO[who].laugh, 0.6, 0.8));
  lock(player, 20 * 16);
  addDread(player, 3);
  return true;
}

function skyFaceStep(id, s) {
  const e = world.getEntity(id);
  const player = world.getEntity(s.playerId);
  if (!isValid(e) || !isValid(player) || player.dimension.id !== e.dimension.id || now() > s.until) {
    skyFaces.delete(id);
    if (isValid(e)) {
      particle(e.dimension, "sonicexe:glitch_burst", e.location);
      safe(() => e.remove());
    }
    return;
  }
  // it keeps coming closer, but always stays up there
  const dir = flatDir(e.location, player.location);
  const d = dist({ ...e.location, y: 0 }, { ...player.location, y: 0 });
  const step = d > 22 ? 1.4 : 0.0;
  safe(() => e.teleport({ x: e.location.x + dir.x * step, y: Math.max(e.location.y - 0.15, player.location.y + 22), z: e.location.z + dir.z * step }));
}

// ---------------------------------------------------------------- Lord X: the arm across the room
const grabs = new Map(); // entity id -> { who, playerId }

export function lordGrab(player, who) {
  const e = summon(player, who, front(player, 6.5, 25), "stretch", 200);
  if (!e) return false;
  WHO[who].scenes.set(e.id, { kind: "grab", who, playerId: player.id, until: now() + 20 * 10, t0: now(), phase: "reach" });
  grabs.set(e.id, { who, playerId: player.id });
  lock(player, 20 * 11);
  if (who === "x") WHO.x.say(player, "Come here, puppet.", "x_come_here");
  else if (chance(0.5)) WHO.exe.say(player, "Did you really think you could run from a god?", "run_from_god");
  else WHO.exe.say(player, "You're mine.", "youre_mine");
  sound(player, "sonicexe.fx.tentacle", 0.6, 1, e.location);
  return true;
}

function releaseGrab(player) {
  if (!isValid(player)) return;
  setMovement(player, true);
  setCameraLock(player, false);
  unlock(player);
}

function grabStep(e, who) {
  const W = WHO[who];
  const sc = W.scenes.get(e.id);
  const player = sc && world.getEntity(sc.playerId);
  if (!sc || sc.kind !== "grab" || !isValid(player) || player.dimension.id !== e.dimension.id) {
    grabs.delete(e.id);
    releaseGrab(player);
    return W.gone(e, true, false);
  }
  const t = now() - sc.t0;
  if (t < 12) return; // the arm is still on its way
  const dir = flatDir(e.location, player.location);
  const hold = { x: e.location.x + dir.x * 1.6, y: e.location.y + 1.0, z: e.location.z + dir.z * 1.6 };
  if (sc.phase === "reach") {
    sc.phase = "pull";
    setMovement(player, false);
    setCameraLock(player, true);
    W.act(e, "grab", 140);
    shake(player, 0.6, 0.6);
    hurt(player, e, 1);
  }
  if (sc.phase === "pull") {
    const p = player.location;
    const d = dist(p, hold);
    const k = Math.min(1, 1.0 / Math.max(d, 0.01));
    const next = d < 1 ? hold : { x: p.x + (hold.x - p.x) * k, y: p.y + (hold.y - p.y) * k, z: p.z + (hold.z - p.z) * k };
    safe(() => player.teleport(next, { facingLocation: headOf(e) }));
    if (d < 1) {
      sc.phase = "hold";
      sc.holdUntil = now() + 40;
      W.act(e, "scream", 40);
      sound(player, "sonicexe.fx.scream", 0.9, 1);
    }
    return;
  }
  if (sc.phase === "hold") {
    safe(() => player.teleport({ x: hold.x + rand(-0.05, 0.05), y: hold.y + rand(-0.05, 0.05), z: hold.z }, { facingLocation: headOf(e) }));
    if (now() > sc.holdUntil) {
      grabs.delete(e.id);
      releaseGrab(player);
      knock(player, dir.x, dir.z, 2.4, 0.7);
      hurt(player, e, 3 + brut());
      shake(player, 0.8, 0.8);
      W.gone(e, true, false);
    }
  }
}

function grabTick(e, sc) {
  if (now() > sc.until + 40) {
    grabs.delete(e.id);
    releaseGrab(world.getEntity(sc.playerId));
    WHO[sc.who].gone(e, true, false);
  }
}

// ---------------------------------------------------------------- bone spikes out of the ground
const waves = []; // { dim, pts, i, who, hit }
const spikes = []; // { id, until }

export function boneSpikes(player, who) {
  const e = summon(player, who, front(player, 10, 25), "slam", 60);
  if (!e) return false;
  startAct(player, who, e, 60);
  WHO[who].say(player, pick(who === "x" ? ["Kneel.", "The ground is mine too."] : ["Hehe... look down.", "Dance."]));
  after(9, () => {
    if (!isValid(e) || !isValid(player)) return;
    const from = e.location, to = player.location;
    const dir = flatDir(from, to);
    const len = Math.min(18, dist(from, to) + 3);
    const pts = [];
    for (let d = 1.5; d <= len; d += 1.1) {
      const g = findGround(e.dimension, from.x + dir.x * d, from.y + 1, from.z + dir.z * d, 3, 5);
      if (g) pts.push(g);
    }
    waves.push({ dim: e.dimension, pts, i: 0, who, hit: new Set() });
    for (const p of playersIn(e.dimension, from, 24)) shake(p, 0.45, 0.6);
    soundAt(e.dimension, "sonicexe.fx.bones", from, 0.8, 1);
  });
  return true;
}

function waveStep(w) {
  const pt = w.pts[w.i++];
  if (!pt) return false;
  const s = safe(() => w.dim.spawnEntity("sonicexe:bone_spike", pt));
  if (s) {
    safe(() => s.teleport(pt, { rotation: { x: 0, y: randInt(0, 359) } }));
    spikes.push({ id: s.id, until: now() + 34 });
    if (w.i % 3 === 0) soundAt(w.dim, "sonicexe.fx.bones", pt, rand(0.9, 1.2), 0.8);
  }
  particle(w.dim, "sonicexe:gore_burst", pt);
  for (const p of playersIn(w.dim, pt, 2.5)) {
    if (w.hit.has(p.id)) continue;
    if (Math.hypot(p.location.x - pt.x, p.location.z - pt.z) > 1.15 || Math.abs(p.location.y - pt.y) > 3) continue;
    w.hit.add(p.id);
    if (s) hurt(p, s, 4 + brut());
    knock(p, 0, 0, 0, 0.75);
    shake(p, 0.7, 0.5);
  }
  return true;
}

// ---------------------------------------------------------------- HILL ACT 1
const DEADEN = [
  [/^minecraft:grass_block$/, () => chance(0.15) ? perm("minecraft:podzol") : perm("minecraft:coarse_dirt", "minecraft:dirt")],
  [/^minecraft:(short_grass|tallgrass|fern)$/, () => perm("sonicexe:dead_grass")],
  [/^minecraft:(tall_grass|large_fern)$/, () => perm("minecraft:air")],
  [/^minecraft:(poppy|dandelion|blue_orchid|allium|azure_bluet|.*_tulip|oxeye_daisy|cornflower|lily_of_the_valley|red_flower|yellow_flower)$/,
    () => chance(0.15) ? perm("minecraft:wither_rose") : perm("minecraft:deadbush", "minecraft:dead_bush")],
];

export function hillAct(player) {
  if (player.dimension.id !== "minecraft:overworld") return false;
  const dim = player.dimension;
  const c = { x: Math.floor(player.location.x), y: Math.floor(player.location.y), z: Math.floor(player.location.z) };
  title(player, "§4HILL ACT 1", "§8you shouldn't be here", 70);
  safe(() => player.runCommand("fog @s push sonicexe:rift_fog sonicexe_hill"));
  after(20 * 40, () => isValid(player) && safe(() => player.runCommand("fog @s remove sonicexe_hill")));
  if (config().music) safe(() => player.playMusic("sonicexe.music.haunt", { fade: 2, volume: 0.9 }));
  after(60, () => isValid(player) && WHO.exe.say(player, pick(["Do you like my zone?", "Everything dies here.", "Welcome to my zone."]), "hill_act"));
  const blood = perm("sonicexe:blood_puddle");
  const job = function* () {
    for (let r = 0; r <= 14; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          const h = Math.hypot(dx, dz);
          if (h > r || h <= r - 1) continue;
          for (let y = c.y + 5; y >= c.y - 8; y--) {
            const b = safe(() => dim.getBlock({ x: c.x + dx, y, z: c.z + dz }));
            if (!b) break;
            if (b.isAir) continue;
            const id = b.typeId;
            const loc = b.location;
            const rule = DEADEN.find(([re]) => re.test(id));
            if (!rule) break; // anything else (stone, your builds) is left alone
            setBlock(dim, loc, rule[1]());
            if (/grass_block/.test(id)) {
              // the ground itself: done with this column
              const above = safe(() => dim.getBlock({ x: loc.x, y: loc.y + 1, z: loc.z }));
              if (above?.isAir && chance(0.04)) setBlock(dim, above.location, blood);
              break;
            }
          }
        }
      }
      yield;
    }
  };
  safe(() => system.runJob(job()));
  return true;
}

// ---------------------------------------------------------------- blood rain
const rains = new Map(); // player id -> { who, until, puddles, nextPuddle }

export function bloodRain(player, who) {
  if (player.dimension.id === "minecraft:nether") return false;
  rains.set(player.id, { who, until: now() + 20 * 30, puddles: 0, nextPuddle: now() + 40 });
  safe(() => player.dimension.setWeather("Thunder", 20 * 40));
  WHO[who].say(player, who === "x" ? "Even the sky bleeds for me." : "It's raining. Don't look up.", who === "x" ? "x_see" : "dont_look_up");
  return true;
}

function rainStep(player, r) {
  if (!isValid(player) || now() > r.until) return rains.delete(player.id);
  const l = player.location;
  particle(player.dimension, "sonicexe:blood_rain", { x: l.x, y: l.y + 10, z: l.z });
  if (now() >= r.nextPuddle && r.puddles < 8) {
    r.nextPuddle = now() + 40;
    const g = findGround(player.dimension, l.x + rand(-6, 6), l.y, l.z + rand(-6, 6), 3, 6);
    if (g && setBlock(player.dimension, g, perm("sonicexe:blood_puddle"))) r.puddles++;
  }
}

// ---------------------------------------------------------------- PLEASE STAND BY
const statics = new Map(); // player id -> until

export function tvStatic(player, who = "exe") {
  if (!config().jumpscares) return false;
  hideHud(player, 70);
  lock(player, 90);
  sound(player, "sonicexe.fx.static", 1, 1);
  title(player, "§fPLEASE STAND BY", "", 50);
  statics.set(player.id, now() + 50);
  after(50, () => {
    if (!isValid(player)) return;
    const e = summon(player, who, front(player, 2.2, 5), "glitch", 20);
    if (!e) return;
    scareFace(player, who, e);
    shake(player, 0.6, 0.6);
    startAct(player, who, e, 14);
  });
  return true;
}

// ---------------------------------------------------------------- dance, puppet
const dances = new Map(); // player id -> { xId, center, t0, until }

export function puppetDance(player) {
  const e = summon(player, "x", front(player, 6, 20), "strings", 120);
  if (!e) return false;
  startAct(player, "x", e, 110);
  setMovement(player, false);
  dances.set(player.id, { xId: e.id, center: { ...player.location }, t0: now(), until: now() + 90 });
  WHO.x.say(player, pick(["Dance for me.", "Every string leads to me.", "Puppets don't get to stop."]), "x_dance");
  sound(player, "sonicexe.fx.x_strings", 1, 1);
  return true;
}

function danceStep(player, d) {
  if (!isValid(player) || now() > d.until) {
    dances.delete(player?.id);
    if (isValid(player)) {
      setMovement(player, true);
      effect(player, "slowness", 60, 1);
      WHO.x.say(player, "...Boring. Again later.");
    }
    return;
  }
  const t = now() - d.t0;
  const a = (t * 12 * Math.PI) / 180;
  const jerk = (t % 10 < 2) ? rand(-0.25, 0.25) : 0;
  const pos = { x: d.center.x + Math.cos(a) * 1.2 + jerk, y: d.center.y + Math.abs(Math.sin(t * 0.35)) * 0.4, z: d.center.z + Math.sin(a) * 1.2 };
  const x = world.getEntity(d.xId);
  safe(() => player.teleport(pos, isValid(x) ? { facingLocation: headOf(x) } : {}));
}

// ---------------------------------------------------------------- screaming, in your face
export function screamScare(player, who, force = false) {
  if (!force && !config().jumpscares) return false;
  const e = summon(player, who, front(player, 1.7, 8), "scream", 30);
  if (!e) return false;
  scareFace(player, who, e);
  sound(player, "sonicexe.fx.scream", 1, 1);
  shake(player, 1.0, 0.8);
  hurt(player, e, 1 + brut() * 0.5);
  startAct(player, who, e, 26);
  return true;
}

// ================================================================ gore
export function goreHit(player) {
  const l = player.location;
  particle(player.dimension, "sonicexe:gore_burst", { x: l.x, y: l.y + 1, z: l.z });
  if (chance(0.2)) {
    const g = findGround(player.dimension, l.x + rand(-1, 1), l.y, l.z + rand(-1, 1), 1, 3);
    if (g) setBlock(player.dimension, g, perm("sonicexe:blood_splatter"));
  }
}

/** What they leave of you. */
export function goreDeath(player) {
  const dim = player.dimension;
  const l = { ...player.location };
  for (let i = 0; i < 3; i++) after(i * 3, () => particle(dim, "sonicexe:gore_burst", { x: l.x + rand(-0.5, 0.5), y: l.y + 1, z: l.z + rand(-0.5, 0.5) }));
  for (let i = 0; i < randInt(3, 6); i++) {
    const g = findGround(dim, l.x + rand(-2.5, 2.5), l.y, l.z + rand(-2.5, 2.5), 2, 4);
    if (g) setBlock(dim, g, perm(chance(0.5) ? "sonicexe:blood_puddle" : "sonicexe:blood_splatter"));
  }
  const g = findGround(dim, l.x, l.y, l.z, 2, 6);
  const body = g && safe(() => dim.spawnEntity("sonicexe:remains", g));
  if (body) safe(() => body.teleport(g, { rotation: { x: 0, y: randInt(0, 359) } }));
  for (const p of playersIn(dim, l, 24)) shake(p, 0.35, 0.6);
}

// ================================================================ rewards
function godItem(who) {
  return safe(() => new ItemStack(who === "x" ? EYE_ID : EMERALD_ID, 1));
}

/** You lived through a whole hunt. */
export function huntSurvived(player, who) {
  if (!isValid(player)) return;
  const n = randInt(4, 8) + brut();
  giveRings(player, n);
  safe(() => player.addExperience(20 + brut() * 10));
  title(player, " ", "§ayou survived", 40);
  actionBar(player, `§e+${n} rings  §a+XP`);
  sound(player, "random.levelup", 1, 0.6);
  if (chance(0.06)) {
    const it = godItem(who);
    if (it) safe(() => player.dimension.spawnItem(it, player.location));
    actionBar(player, "§dSomething fell out of the dark.");
  }
}

/** You killed one of them (for now). Rings everywhere, experience, maybe something of theirs. */
export function bossDrops(dead, who) {
  const dim = dead.dimension;
  const l = { ...dead.location };
  scatterRings(dim, l, who === "x" ? 30 : 20, 600);
  for (let i = 0; i < 12; i++) safe(() => dim.spawnEntity("minecraft:xp_orb", { x: l.x + rand(-1, 1), y: l.y + 1, z: l.z + rand(-1, 1) }));
  if (chance(0.15)) {
    const it = godItem(who);
    if (it) safe(() => dim.spawnItem(it, { x: l.x, y: l.y + 1, z: l.z }));
  }
}

// ================================================================ ticking
let counter = 0;

/** Runs every 2 ticks. */
export function powersFastTick() {
  for (const [id, g] of [...grabs]) {
    const e = world.getEntity(id);
    if (!isValid(e)) {
      grabs.delete(id);
      releaseGrab(world.getEntity(g.playerId)); // he vanished: let go
      continue;
    }
    safe(() => grabStep(e, g.who));
  }
  for (const w of [...waves]) {
    if (!safe(() => waveStep(w), false)) waves.splice(waves.indexOf(w), 1);
  }
  for (const [pid, d] of [...dances]) safe(() => danceStep(world.getEntity(pid), d));
  for (const [pid, until] of [...statics]) {
    const p = world.getEntity(pid);
    if (!isValid(p) || now() > until) {
      statics.delete(pid);
      continue;
    }
    const h = p.getHeadLocation(), v = p.getViewDirection();
    particle(p.dimension, "sonicexe:static", { x: h.x + v.x * 0.7, y: h.y + v.y * 0.7, z: h.z + v.z * 0.7 });
  }
  if (++counter % 2) return;
  for (let i = spikes.length - 1; i >= 0; i--) {
    if (now() < spikes[i].until) continue;
    const s = world.getEntity(spikes[i].id);
    if (isValid(s)) safe(() => s.remove());
    spikes.splice(i, 1);
  }
  for (const [id, s] of [...skyFaces]) safe(() => skyFaceStep(id, s));
  for (const [pid, r] of [...rains]) safe(() => rainStep(world.getEntity(pid), r));
}

for (const [kind, fn] of [["act", actTick], ["grab", grabTick]]) {
  registerSceneKind(kind, fn);
  registerXSceneKind(kind, fn);
}
exeHooks.onHuntSurvived = huntSurvived;
xHooks.onHuntSurvived = huntSurvived;

// ================================================================ event lists for both directors
const scares = (c) => c.jumpscares;
const manip = (c) => c.manipulation;

function list(who, p) {
  const id = (s) => p + s;
  return [
    { id: id("too_slow"), w: 6, st: [0.4, 1.2, 1.5], cd: 2400, run: (pl) => tooSlow(pl, who) },
    { id: id("sky_face"), w: 3, st: [0.5, 1, 1.5], cd: 9000, run: (pl) => skyFace(pl, who) },
    { id: id("grab"), w: 4, st: [0, 1, 2], cd: 4000, run: (pl) => lordGrab(pl, who) },
    { id: id("spikes"), w: 4, st: [0, 1, 2], cd: 3600, run: (pl) => boneSpikes(pl, who) },
    { id: id("blood_rain"), w: 2, st: [0.3, 1, 1.5], cd: 12000, run: (pl) => bloodRain(pl, who) },
    { id: id("scream"), w: 4, ok: scares, st: [0.2, 1, 1.6], cd: 2400, run: (pl) => screamScare(pl, who) },
  ];
}

export const EXE_POWER_EVENTS = [
  ...list("exe", ""),
  { id: "one_more_time", w: 3, ok: (c) => c.questions, st: [0.3, 1, 1.5], cd: 9000, run: (pl) => oneMoreTime(pl, "exe") },
  { id: "hill_act", w: 2, ok: manip, st: [0.5, 1, 1.5], cd: 12000, run: (pl) => hillAct(pl) },
  { id: "static", w: 4, ok: scares, st: [0.6, 1, 1.4], cd: 3000, run: (pl) => tvStatic(pl, "exe") },
];
export const X_POWER_EVENTS = [
  ...list("x", "x_"),
  { id: "x_puppet_dance", w: 4, st: [0.3, 1, 1.6], cd: 4000, run: (pl) => puppetDance(pl) },
  { id: "x_one_more_time", w: 2, ok: (c) => c.questions, st: [0.3, 1, 1.5], cd: 9000, run: (pl) => oneMoreTime(pl, "x") },
];

