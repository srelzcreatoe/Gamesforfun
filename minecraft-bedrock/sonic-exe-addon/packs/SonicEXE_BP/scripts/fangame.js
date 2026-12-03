// Things borrowed from the gruesome Sonic.exe fan games, rebuilt for Minecraft:
//   Sonic.pendrive     RIP chat floods, the paralysis countdown (no strobing when "Flashing lights" is off),
//                      bleeding eyes, §k-garbled titles
//   Pillar Chase 2     the sniff (he smells where you are), FINAL ACT
//   Abyssal Escape     the ring trap: rings that throw you somewhere else, closer to him every time
//   Spirits of Hell    a friend asks you to come over. Your friend never said that.
//   One More Time      the floor opens under you
//   Lord X             the trees bite
//   EYX                it grows every time you come back
// (The burning swap mid-chase lives in moves.js.)
import { world, ItemStack } from "@minecraft/server";
import {
  rand, pick, now, safe, after, isValid, dist, facing, findGround, spotAround, moveTo, sound, voice, title, actionBar, say,
  effect, fade, redFlash, particle, perm, setMovement, setCameraLock, allPlayers, shake, isCreative,
} from "./util.js";
import { config, pdata, savePlayer } from "./store.js";
import { lock, unlock, isBusy, startHunt, sceneFor } from "./exe.js";
import { WHO, activeWho, stageOf, addDread, scareFace, hurt, standAt, summonBehind } from "./dread.js";
import { RING_ID } from "./rings.js";
import { summon } from "./core.js";

const brut = () => config().brutality;
const flashes = () => config().flashes !== false;
const eyeOf = (p) => safe(() => p.getHeadLocation(), p.location) ?? p.location;
const garble = (n) => `§k${"x".repeat(n)}§r`;
const color = (who) => (who === "x" ? "§5" : "§4");
/** Still haunting? (The curse can end, or they can be banished, while something is under way.) */
const here = (who) => activeWho().includes(who);

/** He appears right next to you, gets you, and is gone. */
function strike(player, who, ticks = 24) {
  if (!here(who)) return undefined;
  const e = summon(player, who, spotAround(player, 1.7, 0, 15), ticks + 16);
  if (!e) return undefined;
  scareFace(player, who, e);
  hurt(player, e, 2 + brut());
  after(ticks, () => isValid(e) && WHO[who].gone(e, true, false));
  return e;
}

// ---------------------------------------------------------------- Sonic.pendrive: RIP
export function ripFlood(player) {
  const others = allPlayers().filter((p) => p.id !== player.id).map((p) => p.name);
  const lines = ["§4RIP", `§4RIP ${player.name}`, "§8rip", "§4R.I.P.", `§4RIP ${garble(6)}`, "§4rip rip rip rip", `§8${player.name} is not here anymore`,
    "§4YOU CAN'T RUN", `§4${garble(4)} RIP ${garble(4)}`, ...others.map((n) => `§4RIP ${n}`)];
  sound(player, "sonicexe.fx.static", 0.8, 0.6);
  for (let i = 0; i < 18; i++) after(i * 3, () => isValid(player) && say(player, pick(lines)));
  after(60, () => {
    if (!isValid(player)) return;
    title(player, `${garble(3)} §4RIP §r${garble(3)}`, `§8${player.name}`, 40);
    sound(player, "sonicexe.laugh_glitch", 0.7, 0.8);
  });
  lock(player, 110);
  return true;
}

// ---------------------------------------------------------------- Sonic.pendrive: paralysis
const paralyzed = new Set();
function freeFromParalysis(player) {
  if (!paralyzed.delete(player.id)) return;
  setMovement(player, true);
  setCameraLock(player, false);
}

export function paralysis(player, who) {
  lock(player, 160);
  paralyzed.add(player.id);
  setMovement(player, false);
  setCameraLock(player, true);
  title(player, who === "x" ? "§5HOLD STILL" : "§4PARALYSIS", garble(5), 30);
  if (who === "exe") voice(player, "hold_still");
  else WHO.x.say(player, "Silence. Your screaming is ugly.", "x_silence");
  if (!flashes()) fade(player, 0.25, 0, 0, 0.6, 5.0, 1.0);
  for (let i = 0; i < 6; i++) {
    after(10 + i * 20, () => {
      if (!isValid(player) || !paralyzed.has(player.id)) return;
      actionBar(player, `${color(who)}${garble(2)} ${5 - i} ${garble(2)}`);
      sound(player, "sonicexe.fx.heartbeat", 1 + i * 0.06, 0.9);
      if (flashes()) {
        fade(player, 0.5, 0, 0, 0.02, 0.05, 0.12);
        after(10, () => isValid(player) && fade(player, 0, 0, 0, 0.02, 0.05, 0.12));
      }
      shake(player, 0.1 + i * 0.05, 0.8);
    });
  }
  after(130, () => {
    if (!isValid(player) || !paralyzed.has(player.id)) return;
    freeFromParalysis(player);
    strike(player, who);
    unlock(player);
  });
  return true;
}

// ---------------------------------------------------------------- Sonic.pendrive (Hispanic): bleeding eyes
export function bleedingEyes(player, who) {
  lock(player, 110);
  fade(player, 0.3, 0, 0, 0.6, 3.5, 1.5);
  title(player, " ", who === "x" ? "§5weep for me, mortal" : "§4your eyes are bleeding", 70);
  sound(player, "sonicexe.fx.flesh", 0.6, 0.6);
  for (let i = 0; i < 24; i++) {
    after(i * 4, () => {
      if (!isValid(player)) return;
      const e = eyeOf(player);
      const v = safe(() => player.getViewDirection(), { x: 0, y: 0, z: 1 });
      const side = { x: -v.z, z: v.x };
      for (const s of [-0.22, 0.22]) {
        particle(player.dimension, "sonicexe:blood_drip",
          { x: e.x + v.x * 0.55 + side.x * s, y: e.y + v.y * 0.55 + rand(0, 0.15), z: e.z + v.z * 0.55 + side.z * s });
      }
    });
  }
  after(30, () => {
    if (!isValid(player)) return;
    if (who === "x") WHO.x.say(player, "Your blood is the only beautiful thing about you.", "x_beautiful");
    else WHO.exe.whisper(player, "Your eyes. Bleeding. Look anyway.");
  });
  after(100, () => isValid(player) && unlock(player));
  return true;
}

// ---------------------------------------------------------------- Pillar Chase 2: the sniff
export function sniff(player, who) {
  const from = spotAround(player, 14, 180, 60) ?? player.location;
  for (let i = 0; i < 3; i++) after(i * 9, () => isValid(player) && sound(player, "sonicexe.fx.breath", 0.55 + i * 0.05, 1, from));
  after(30, () => {
    if (!isValid(player)) return;
    if (who === "x") WHO.x.say(player, "I see all. Every vein. Every lie.", "x_see");
    else WHO.exe.say(player, "I can smell you.", "smell_you");
    actionBar(player, who === "x" ? "§5HE SEES WHERE YOU ARE" : "§4HE SMELLS WHERE YOU ARE");
  });
  // you are marked: a red pulse at your feet that everyone can see (Bedrock has no glowing effect)
  for (let i = 0; i < 20; i++) after(30 + i * 10, () => isValid(player) && particle(player.dimension, "sonicexe:red_pulse", player.location));
  if (stageOf(player) >= 2) after(110, () => isValid(player) && !isBusy(player) && summonBehind(player, who));
  lock(player, 100);
  return true;
}

// ---------------------------------------------------------------- Pillar Chase 2: FINAL ACT
const acts = new Map(); // player id -> tick the act ends
export function finalAct(player) {
  const secs = 45 + brut() * 5;
  title(player, "§4FINAL ACT", "§8survive", 50);
  sound(player, "sonicexe.fx.heartbeat", 0.8, 1);
  shake(player, 0.6, 1.2);
  lock(player, 60);
  after(50, () => {
    if (!isValid(player)) return;
    unlock(player);
    if (!here("exe") || !startHunt(player, secs, true)) return;
    acts.set(player.id, now() + secs * 20);
    // he's faster this time
    const s = sceneFor(player);
    const e = s && world.getEntity(s.id);
    if (isValid(e)) {
      safe(() => e.triggerEvent("sonicexe:enrage"));
      effect(e, "speed", secs * 20, 1);
    }
  });
  return true;
}

// ---------------------------------------------------------------- Abyssal Escape: the ring trap
const traps = new Map(); // player id -> { who, rings: [{ id, loc }], jumps, until, busy }
function dropRing(t, dim, loc) {
  const it = safe(() => dim.spawnItem(new ItemStack(RING_ID, 1), loc));
  if (it) t.rings.push({ id: it.id, loc: { ...loc } });
  return it;
}
function ringAhead(t, player, d) {
  const f = facing(player);
  const s = findGround(player.dimension, player.location.x + f.x * d, player.location.y, player.location.z + f.z * d, 3, 4);
  return s ? dropRing(t, player.dimension, { x: s.x, y: s.y + 0.2, z: s.z }) : undefined;
}

export function ringTrap(player, who) {
  if (traps.has(player.id)) return false;
  const t = { who, rings: [], jumps: 0, until: now() + 20 * 45, busy: false };
  for (let i = 0; i < 5; i++) ringAhead(t, player, 4 + i * 1.6);
  if (t.rings.length < 2) {
    for (const r of t.rings) safe(() => world.getEntity(r.id)?.remove());
    return false;
  }
  traps.set(player.id, t);
  sound(player, "sonicexe.fx.ring_loss", 1.2, 0.5);
  return true;
}

function endTrap(pid, t) {
  traps.delete(pid);
  for (const r of t.rings) safe(() => world.getEntity(r.id)?.remove());
  t.rings = [];
}

function trapStep(pid, t) {
  const player = world.getEntity(pid);
  if (!isValid(player) || now() > t.until || !here(t.who)) return endTrap(pid, t);
  if (t.busy) return;
  let taken;
  for (const r of [...t.rings]) {
    const e = world.getEntity(r.id);
    if (isValid(e)) {
      r.loc = e.location;
      if (e.dimension.id === player.dimension.id && dist(e.location, player.location) < 1.7) {
        taken = r;
        safe(() => e.remove());
      }
    } else if (dist(r.loc, player.location) < 3) {
      taken = r; // they already picked it up
    } else {
      t.rings.splice(t.rings.indexOf(r), 1); // despawned, or a mob took it
    }
    if (taken) break;
  }
  if (!taken) {
    if (!t.rings.length) endTrap(pid, t);
    return;
  }
  t.rings.splice(t.rings.indexOf(taken), 1);
  t.jumps++;
  t.busy = true;
  // it throws you somewhere else, and he is a little closer every time
  const spot = spotAround(player, rand(18, 30), rand(0, 360), 180, 14);
  particle(player.dimension, "sonicexe:static", eyeOf(player));
  sound(player, "sonicexe.fx.static", 1.3, 0.8);
  if (spot) safe(() => player.teleport(spot, { keepVelocity: false }));
  fade(player, 0, 0, 0, 0.02, 0.1, 0.3);
  const who = t.who;
  if (t.jumps >= 3) {
    endTrap(pid, t);
    after(6, () => {
      if (!isValid(player)) return;
      if (who === "exe") WHO.exe.say(player, "Gotcha.", "gotcha");
      else WHO.x.say(player, "Predictable.", "x_predictable");
      strike(player, who);
    });
    return;
  }
  // another ring waits where you land, and he waits behind it
  after(4, () => {
    t.busy = false;
    if (!isValid(player) || traps.get(pid) !== t) return;
    ringAhead(t, player, 5);
    const e = summon(player, who, spotAround(player, 24 - t.jumps * 7, 0, 20), 60);
    if (e) after(50, () => isValid(e) && WHO[who].gone(e, false, false));
    actionBar(player, who === "x" ? "§5Take another ring, mortal." : "§4Collect them all.");
  });
}

// ---------------------------------------------------------------- Spirits of Hell: your friend
const NAMES = ["Steve", "Alex", "Noor", "Sunny", "Makena", "Kai", "Zuri", "Efe", "Ari"];
export function fakeFriend(player, who) {
  const spot = spotAround(player, rand(32, 44), rand(0, 360), 180, 14);
  if (!spot) return false;
  const others = allPlayers().filter((p) => p.id !== player.id);
  const name = others.length ? pick(others).name : pick(NAMES);
  const e = standAt(player, who, spot, { mode: "scare", near: 5, ticks: 20 * 120, action: "none" });
  if (!e) return false;
  const x = Math.round(spot.x), y = Math.round(spot.y), z = Math.round(spot.z);
  say(player, `<${name}> ${pick([`come to ${x} ${y} ${z} i found something`, `hey can you come to ${x} ${y} ${z}`, `${x} ${y} ${z} hurry`,
    `help me at ${x} ${y} ${z}`])}`);
  if (others.length) after(20 * 100, () => isValid(player) && say(player, `§8(${name} never sent that message.)`));
  return true;
}

// ---------------------------------------------------------------- One More Time: the floor opens
const NATURAL = /^minecraft:(grass_block|dirt|coarse_dirt|podzol|rooted_dirt|stone|deepslate|tuff|andesite|diorite|granite|mud|moss_block|clay|netherrack|terracotta)$/;
const FALLS = /sand|gravel|concrete_powder|anvil|scaffolding|pointed_dripstone/;
const pits = [];
export function trapdoor(player, who) {
  if (!safe(() => player.isOnGround, true)) return false;
  const dim = player.dimension;
  const bx = Math.floor(player.location.x), by = Math.floor(player.location.y), bz = Math.floor(player.location.z);
  const cells = [];
  for (let dx = 0; dx <= 1; dx++) {
    for (let dz = 0; dz <= 1; dz++) {
      const above = safe(() => dim.getBlock({ x: bx + dx, y: by, z: bz + dz }));
      if (!above || above.isLiquid || FALLS.test(above.typeId)) return false;
      for (let dy = 1; dy <= 3; dy++) {
        const b = safe(() => dim.getBlock({ x: bx + dx, y: by - dy, z: bz + dz }));
        if (!b || !NATURAL.test(b.typeId)) return false;
        cells.push(b);
      }
      const floor = safe(() => dim.getBlock({ x: bx + dx, y: by - 4, z: bz + dz }));
      if (!floor || floor.isAir || floor.isLiquid) return false;
    }
  }
  // nothing that flows or falls in from the sides
  for (const b of cells) {
    for (const n of [safe(() => b.north()), safe(() => b.south()), safe(() => b.east()), safe(() => b.west())]) {
      if (n && (n.isLiquid || FALLS.test(n.typeId))) return false;
    }
  }
  const saved = cells.map((b) => [{ ...b.location }, b.permutation]);
  const air = perm("minecraft:air");
  for (const b of cells) safe(() => b.setPermutation(air));
  sound(player, "random.door_open", 0.6, 1);
  title(player, " ", `${color(who)}one more time`, 30);
  pits.push({ dimId: dim.id, saved, until: now() + 20 * 6, giveUp: now() + 20 * 120, playerId: player.id, x: bx, y: by, z: bz });
  lock(player, 20 * 7);
  after(14, () => {
    if (!isValid(player) || !here(who)) return;
    const edge = findGround(dim, bx + 2.5, by, bz + 1, 2, 2) ?? findGround(dim, bx - 0.5, by, bz + 1, 2, 2);
    const e = summon(player, who, edge, 80);
    if (!e) return;
    moveTo(e, edge, dim, eyeOf(player));
    if (who === "exe") WHO.exe.say(player, "Gotcha.", "gotcha");
    else WHO.x.say(player, "Kneel before a god.", "x_kneel");
    sound(player, WHO[who].laugh, 0.8, 1, edge);
    after(70, () => isValid(e) && WHO[who].gone(e, false, false));
  });
  return true;
}

/** Fill a pit back in, then lift out anyone (or anything) still down there. */
function closePit(pit, force) {
  const dim = safe(() => world.getDimension(pit.dimId));
  if (!dim) return true;
  const blocks = pit.saved.map(([loc]) => safe(() => dim.getBlock(loc)));
  if (blocks.some((b) => !b) && !force) return now() > pit.giveUp; // not loaded: try again later
  const inside = safe(() => dim.getEntities({ location: { x: pit.x + 1, y: pit.y - 2, z: pit.z + 1 }, maxDistance: 3 }), []) ?? [];
  const trapped = inside.filter((e) => {
    const l = e.location;
    return l.x >= pit.x && l.x < pit.x + 2 && l.z >= pit.z && l.z < pit.z + 2 && l.y < pit.y - 0.3 && l.y > pit.y - 4.5;
  });
  pit.saved.forEach(([, pm], i) => {
    const b = blocks[i];
    if (b?.isAir) safe(() => b.setPermutation(pm));
  });
  for (const e of trapped) safe(() => e.teleport({ x: e.location.x, y: pit.y + 0.05, z: e.location.z }));
  const p = world.getEntity(pit.playerId);
  if (isValid(p)) unlock(p);
  return true;
}

function pitTick(force = false) {
  for (const pit of [...pits]) {
    if (!force && now() < pit.until) continue;
    if (closePit(pit, force)) pits.splice(pits.indexOf(pit), 1);
  }
}

// ---------------------------------------------------------------- Lord X: the trees bite
export function bitingTree(player) {
  const dim = player.dimension;
  const p = player.location;
  let log;
  for (let dx = -2; dx <= 2 && !log; dx++) {
    for (let dz = -2; dz <= 2 && !log; dz++) {
      for (let dy = 0; dy <= 2 && !log; dy++) {
        const b = safe(() => dim.getBlock({ x: Math.floor(p.x) + dx, y: Math.floor(p.y) + dy, z: Math.floor(p.z) + dz }));
        if (b && /_log$|_stem$/.test(b.typeId)) log = b;
      }
    }
  }
  if (!log) return false;
  const at = { x: log.location.x + 0.5, y: log.location.y + 1, z: log.location.z + 0.5 };
  sound(player, "sonicexe.fx.bones", 0.7, 1, at);
  sound(player, "sonicexe.fx.flesh", 0.8, 1, at);
  for (let i = 0; i < 4; i++) {
    after(i * 5, () => particle(dim, "sonicexe:blood_drip", { x: at.x + rand(-0.4, 0.4), y: at.y + rand(0, 1.5), z: at.z + rand(-0.4, 0.4) }));
  }
  if (!isCreative(player)) safe(() => player.applyDamage(1 + brut(), { cause: "contact" }));
  effect(player, "slowness", 40, 1);
  redFlash(player);
  shake(player, 0.5, 0.4);
  actionBar(player, "§4The tree bit you.");
  after(30, () => isValid(player) && sound(player, "sonicexe.giggle", 0.6, 0.8, at));
  lock(player, 40);
  return true;
}

// ---------------------------------------------------------------- EYX: it grows every time you come back
export function onFangameJoin(player) {
  const active = activeWho();
  if (!active.length) return;
  const d = pdata(player);
  d.rejoins = (d.rejoins ?? 0) + 1;
  savePlayer(player);
  const n = d.rejoins;
  if (n < 2) return;
  addDread(player, Math.min(10, n * 1.5));
  const who = active.includes("exe") ? "exe" : "x";
  const W = WHO[who];
  after(100, () => {
    if (!isValid(player)) return;
    if (n === 2) say(player, "§8...welcome back.");
    else if (n === 3) W.say(player, who === "x" ? "You return. Mortals always do." : "You keep coming back.");
    else if (n <= 5) {
      title(player, `${garble(2)} ${color(who)}YOU CAME BACK ${garble(2)}`, `§8visit ${n}`, 50);
      W.say(player, who === "x" ? "Every time you return, my kingdom grows." : "Every time you leave, I get stronger.");
    } else {
      title(player, `${garble(4)} ${color(who)}AGAIN ${garble(4)}`, `§8visit ${garble(2)}${n}${garble(2)}`, 50);
      W.say(player, `${garble(3)} ${n} times. You can't stay away from me either.`);
      if (who === "exe" && active.includes("x")) after(60, () => isValid(player) && WHO.x.say(player, "Hello again, mortal.", "x_hello"));
    }
  });
}

// ---------------------------------------------------------------- ticking, cleanup
/** Runs every 2 ticks. */
export function fangameFastTick() {
  for (const [pid, t] of [...traps]) safe(() => trapStep(pid, t));
  if (pits.length) safe(() => pitTick());
  if (now() % 20 < 2) {
    for (const [pid, end] of [...acts]) {
      const p = world.getEntity(pid);
      const left = Math.ceil((end - now()) / 20);
      if (!isValid(p) || left <= 0) {
        acts.delete(pid);
        continue;
      }
      actionBar(p, `§4FINAL ACT §c${left}s`);
    }
  }
}

/** On respawn and on join: nothing from these may stay stuck to the player. */
export function releaseFangameFor(player) {
  acts.delete(player.id);
  paralyzed.add(player.id);
  freeFromParalysis(player);
  const t = traps.get(player.id);
  if (t) endTrap(player.id, t);
}

export function clearFangame() {
  for (const [pid, t] of [...traps]) endTrap(pid, t);
  acts.clear();
  for (const id of [...paralyzed]) {
    const p = world.getEntity(id);
    if (isValid(p)) freeFromParalysis(p);
  }
  paralyzed.clear();
  pitTick(true);
}

// ---------------------------------------------------------------- events for both directors
const manip = (c) => c.manipulation;
const fake = (c) => c.chat && c.fakeMessages;
export const EXE_FAN_EVENTS = [
  { id: "rip_flood", w: 3, ok: fake, st: [0.5, 1, 1.2], cd: 9000, run: (p) => ripFlood(p) },
  { id: "paralysis", w: 2, ok: (c) => c.jumpscares, st: [0, 1, 1.4], cd: 9000, run: (p) => paralysis(p, "exe") },
  { id: "bleeding_eyes", w: 3, st: [0.4, 1, 1.2], cd: 6000, run: (p) => bleedingEyes(p, "exe") },
  { id: "sniff", w: 4, st: [1, 1, 1], cd: 3000, run: (p) => sniff(p, "exe") },
  { id: "final_act", w: 2, big: true, st: [0, 0.5, 1.5], cd: 18000, run: (p) => finalAct(p) },
  { id: "ring_trap", w: 3, st: [0.4, 1, 1.2], cd: 6000, run: (p) => ringTrap(p, "exe") },
  { id: "fake_friend", w: 2, ok: fake, st: [0.5, 1, 1], cd: 12000, run: (p) => fakeFriend(p, "exe") },
  { id: "trapdoor", w: 2, ok: manip, st: [0, 1, 1.3], cd: 9000, run: (p) => trapdoor(p, "exe") },
  { id: "biting_tree", w: 3, st: [0.3, 1, 1.3], cd: 4000, run: (p) => bitingTree(p) },
];
export const X_FAN_EVENTS = [
  { id: "x_paralysis", w: 2, ok: (c) => c.jumpscares, st: [0, 1, 1.4], cd: 9000, run: (p) => paralysis(p, "x") },
  { id: "x_bleeding_eyes", w: 2, st: [0.4, 1, 1.2], cd: 6000, run: (p) => bleedingEyes(p, "x") },
  { id: "x_sniff", w: 3, st: [1, 1, 1], cd: 3000, run: (p) => sniff(p, "x") },
  { id: "x_ring_trap", w: 2, st: [0.4, 1, 1.2], cd: 6000, run: (p) => ringTrap(p, "x") },
  { id: "x_fake_friend", w: 2, ok: fake, st: [0.5, 1, 1], cd: 12000, run: (p) => fakeFriend(p, "x") },
  { id: "x_trapdoor", w: 2, ok: manip, st: [0, 1, 1.3], cd: 9000, run: (p) => trapdoor(p, "x") },
];
