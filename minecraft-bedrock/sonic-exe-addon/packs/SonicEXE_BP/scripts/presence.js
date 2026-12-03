// Presence: they are around even when nothing is happening.
//   tree    half of him behind a trunk 14-36 blocks away, leaning out, head tipped over, staring at you
//   ridge   standing perfectly still on high ground (Xoniezer: on top of the trees) 34-58 blocks away
//   corner  at the very edge of your sight. Turn toward him and he is already gone.
//   window  you are inside, and he is outside the glass, looking in
//   pair    both of them side by side, far away
// They vanish a moment after you look straight at them, when you come close, or when time runs out
// while you are looking somewhere else. Look away from one for long enough and he is behind a closer tree.
// Outside their zones they only show up once they are awake. Inside a zone the owner is always there.
import { world } from "@minecraft/server";
import {
  ILLUSION_ID, rand, randInt, pick, chance, now, safe, after, isValid, dist, flatDir, facing, isWatching, lineOfSight,
  passable, standable, findGround, spotAround, sound, particle, allPlayers,
} from "./util.js";
import { config, worldState, pdata, markDirty, isNight } from "./store.js";
import { isBusy } from "./exe.js";
import { X_ILLUSION } from "./xoniezer.js";
import { WHO, activeWho, stageOf, addDread } from "./dread.js";

const ID = { exe: ILLUSION_ID, x: X_ILLUSION };
const LOG = /_log$|_stem$|^minecraft:log2?$/;
const AROUND = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const glimpses = new Map(); // illusion id -> { who, kind, playerId, until, cos, near, react, hide, goAt, away, steps, partner }
const nextAt = new Map(); // player id -> tick of their next glimpse
const lastZone = new Map(); // player id -> zone type they were in on the last tick ("" = none)
let zoneFn = () => undefined;

/** main.js passes zones.js's zoneAt(player) -> { type: "exe" | "x" } | undefined. */
export function setPresenceZoneFn(fn) {
  zoneFn = fn;
}

const WHISPERS = {
  exe: ["Looking for me?", "Blink.", "Closer than you think.", "You saw nothing.", "I let you see me.", "Keep looking."],
  x: ["You saw a god. Few mortals do.", "Avert your eyes, mortal.", "I allowed that.", "Your eyes are mine as well.", "Look away. It is kinder."],
};

function banished(w) {
  const ws = worldState();
  return w === "exe" ? (ws.banishTicks ?? 0) > 0 : (ws.xBanishTicks ?? 0) > 0;
}

function whoFor(zone) {
  const c = config();
  if (!c.enabled) return [];
  const out = new Set(activeWho());
  if (zone && !banished(zone.type) && (zone.type === "exe" || c.xEnabled)) out.add(zone.type);
  return [...out];
}

function interval(player, inZone) {
  const st = stageOf(player);
  const [a, b] = inZone ? [25, 60] : st >= 3 ? [50, 120] : st === 2 ? [80, 180] : [120, 270];
  return Math.round((rand(a, b) * 20) / (0.6 + config().frequency * 0.2));
}

function countFor(playerId) {
  let n = 0;
  for (const g of glimpses.values()) if (g.playerId === playerId) n++;
  return n;
}

/** Runs every 20 ticks: decides when each player catches the next glimpse. */
export function presenceTick() {
  const t = now();
  for (const p of allPlayers()) {
    const zone = safe(() => zoneFn(p));
    const zt = zone?.type ?? "";
    const entered = zt && zt !== (lastZone.get(p.id) ?? "");
    lastZone.set(p.id, zt);
    const who = whoFor(zone);
    if (!who.length) continue;
    // walking into one of their zones: they notice you almost at once
    if (entered) nextAt.set(p.id, t + randInt(100, 400));
    if (!nextAt.has(p.id)) nextAt.set(p.id, t + interval(p, !!zt));
    if (t < nextAt.get(p.id)) continue;
    nextAt.set(p.id, t + interval(p, !!zt));
    if (isBusy(p) || countFor(p.id) > 0) continue;
    safe(() => show(p, who, zone));
  }
}

/** Force a glimpse (testing, other modules). kind: tree, ridge, corner, window, pair, or undefined for any. */
export function presenceNow(player, who = "exe", kind) {
  if (kind === "pair") return pair(player);
  if (kind && KINDS[kind]) return KINDS[kind](player, who);
  return show(player, [who], undefined);
}

function show(player, who, zone) {
  if (who.length === 2 && (stageOf(player) >= 2 || zone) && chance(0.15) && pair(player)) return true;
  const w = zone && who.includes(zone.type) && chance(0.75) ? zone.type : pick(who);
  const weights = [["tree", 40], ["ridge", 25], ["corner", 20]];
  if (isIndoors(player)) weights.push(["window", isNight() ? 45 : 15]);
  // try them in a weighted random order until one finds a place
  while (weights.length) {
    let r = rand(0, weights.reduce((s, k) => s + k[1], 0));
    const i = Math.max(0, weights.findIndex((k) => (r -= k[1]) <= 0));
    const [kind] = weights.splice(i, 1)[0];
    if (KINDS[kind](player, w)) return true;
  }
  return false;
}

function isIndoors(player) {
  if (player.dimension.id !== "minecraft:overworld") return false;
  const h = player.getHeadLocation();
  const top = safe(() => player.dimension.getTopmostBlock({ x: h.x, z: h.z }));
  return !!top && top.location.y > h.y + 1;
}

function spawnAt(player, who, spot, kind, opts = {}) {
  const e = safe(() => player.dimension.spawnEntity(ID[who], spot));
  if (!e) return undefined;
  safe(() => e.teleport(spot, { facingLocation: player.getHeadLocation() }));
  if (opts.action) safe(() => e.setProperty("sonicexe:action", opts.action));
  glimpses.set(e.id, {
    who, kind, playerId: player.id, until: now() + (opts.life ?? 20 * 25), cos: opts.cos ?? 0.985, near: opts.near ?? 10,
    react: opts.react ?? [4, 9], hide: opts.hide, away: 0, steps: 0,
  });
  // now and then a faint sound gives him away, if you are listening
  if (chance(0.2)) {
    const l = { x: spot.x, y: spot.y + 1.6, z: spot.z };
    if (who === "x") sound(player, "sonicexe.fx.x_strings", 0.6, 0.25, l);
    else sound(player, "sonicexe.fx.breath", 0.6, 0.3, l);
  }
  return e;
}

// ================================================================ where they stand
/** The trunk of a tree (two logs on top of each other) right next to the ground near (x, z). */
function trunkNear(dim, x, y, z) {
  const g = findGround(dim, x, y, z, 6, 8);
  if (!g) return undefined;
  const bx = Math.floor(g.x), bz = Math.floor(g.z);
  for (const [dx, dz] of AROUND) {
    const lo = safe(() => dim.getBlock({ x: bx + dx, y: g.y, z: bz + dz }));
    if (!lo || !LOG.test(lo.typeId)) continue;
    const hi = safe(() => dim.getBlock({ x: bx + dx, y: g.y + 1, z: bz + dz }));
    if (hi && LOG.test(hi.typeId)) return { x: bx + dx + 0.5, y: g.y, z: bz + dz + 0.5 };
  }
  return undefined;
}

/** Behind a trunk, leaning out so half of him shows and his right hand grips the bark. */
function treeSpot(player, minD, maxD, baseAngle, spread = 0.85, tries = 14) {
  const dim = player.dimension;
  const p = player.location;
  const eye = player.getHeadLocation();
  for (let i = 0; i < tries; i++) {
    const a = baseAngle + rand(-spread, spread), d = rand(minD, maxD);
    const trunk = trunkNear(dim, p.x + Math.cos(a) * d, p.y, p.z + Math.sin(a) * d);
    if (!trunk) continue;
    const to = flatDir(p, trunk);
    const right = { x: to.z, z: -to.x }; // his right, once he has turned to face you
    const x = trunk.x + to.x * 1.05 - right.x * 0.62, z = trunk.z + to.z * 1.05 - right.z * 0.62;
    const g = findGround(dim, x, trunk.y, z, 1, 2);
    if (!g || Math.floor(g.x) !== Math.floor(x) || Math.floor(g.z) !== Math.floor(z)) continue;
    // the half of his face that sticks out must be visible from where you stand
    if (!lineOfSight(dim, eye, { x: x - right.x * 0.25, y: g.y + 2.0, z: z - right.z * 0.25 })) continue;
    return { spot: { x, y: g.y, z }, hide: { x: trunk.x + to.x * 1.1, y: g.y, z: trunk.z + to.z * 1.1 } };
  }
  return undefined;
}

/** High ground far away, in the direction you are looking, that you can see from here. */
function ridgeSpot(player, minD, maxD, canopy) {
  const dim = player.dimension;
  const p = player.location;
  const eye = player.getHeadLocation();
  const f = facing(player);
  const base = Math.atan2(f.z, f.x);
  const open = dim.id === "minecraft:overworld" || dim.id.startsWith("sonicexe:");
  let best;
  for (let i = 0; i < 12; i++) {
    const a = base + rand(-0.6, 0.6), d = rand(minD, maxD);
    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    let spot;
    if (open) {
      if (!safe(() => dim.isChunkLoaded({ x, y: p.y, z }), false)) continue;
      const top = safe(() => dim.getTopmostBlock({ x, z }));
      if (!top || top.isLiquid) continue;
      const ty = top.location.y;
      let feet = ty + 1;
      if (passable(top)) {
        // grass or snow on top: he stands in it
        const below = safe(() => dim.getBlock({ x: top.location.x, y: ty - 1, z: top.location.z }));
        if (!below || !standable(below)) continue;
        feet = ty;
      } else if (/leaves/.test(top.typeId)) {
        if (!canopy) continue;
      } else if (!standable(top)) continue;
      spot = { x: Math.floor(x) + 0.5, y: feet, z: Math.floor(z) + 0.5 };
      if (spot.y < p.y - 4 || spot.y > p.y + 40) continue;
    } else {
      spot = findGround(dim, x, p.y, z, 8, 8);
      if (!spot) continue;
    }
    if (!lineOfSight(dim, eye, { x: spot.x, y: spot.y + 2, z: spot.z })) continue;
    const score = spot.y - p.y + rand(0, 4);
    if (!best || score > best.score) best = { x: spot.x, y: spot.y, z: spot.z, score };
    if (i >= 6) break;
  }
  return best && { x: best.x, y: best.y, z: best.z };
}

const KINDS = {
  tree(player, w) {
    const f = facing(player);
    const ts = treeSpot(player, 14, 36, Math.atan2(f.z, f.x));
    if (!ts) return false;
    return !!spawnAt(player, w, ts.spot, "tree", { action: "peek", life: 20 * 28, cos: 0.985, near: 9, react: [4, 10], hide: ts.hide });
  },

  ridge(player, w) {
    const s = ridgeSpot(player, 34, 58, w === "x");
    if (!s) return false;
    return !!spawnAt(player, w, s, "ridge", { life: 20 * 26, cos: 0.993, near: 24, react: [3, 7] });
  },

  corner(player, w) {
    const side = chance(0.5) ? 1 : -1;
    const spot = spotAround(player, rand(9, 16), side * rand(38, 48), 3, 8);
    if (!spot || !lineOfSight(player.dimension, player.getHeadLocation(), { x: spot.x, y: spot.y + 2, z: spot.z })) return false;
    return !!spawnAt(player, w, spot, "corner", { life: 20 * randInt(6, 10), cos: 0.92, near: 6, react: [0, 1] });
  },

  /** You are inside. He is outside the glass, his face right at the window. */
  window(player, w) {
    const dim = player.dimension;
    const h = player.getHeadLocation();
    const hx = Math.floor(h.x), hy = Math.floor(h.y), hz = Math.floor(h.z);
    const panes = [];
    for (let dx = -7; dx <= 7; dx++) {
      for (let dz = -7; dz <= 7; dz++) {
        for (let dy = -1; dy <= 1; dy++) {
          const b = safe(() => dim.getBlock({ x: hx + dx, y: hy + dy, z: hz + dz }));
          if (b && /glass/.test(b.typeId)) panes.push(b.location);
        }
      }
    }
    panes.sort(() => Math.random() - 0.5);
    for (const wl of panes.slice(0, 12)) {
      const c = { x: wl.x + 0.5, z: wl.z + 0.5 };
      const dGlass = Math.hypot(c.x - h.x, c.z - h.z);
      for (const [nx, nz] of AROUND.slice(0, 4)) {
        const ox = c.x + nx * 1.6, oz = c.z + nz * 1.6;
        if (Math.hypot(ox - h.x, oz - h.z) <= dGlass + 1) continue; // outside means the far side of the glass
        const inside = safe(() => dim.getBlock({ x: Math.floor(c.x - nx), y: wl.y, z: Math.floor(c.z - nz) }));
        if (!inside || !passable(inside)) continue; // the window has to face into your room
        const g = findGround(dim, ox, wl.y, oz, 1, 3);
        if (!g) continue;
        const top = safe(() => dim.getTopmostBlock({ x: g.x, z: g.z }));
        if (top && top.location.y > g.y + 3) continue; // still under a roof: not outside
        // float him so his eyes are at the glass
        const spot = { x: ox, y: Math.min(g.y + 0.6, wl.y - 1.6), z: oz };
        if (spot.y < g.y - 1) spot.y = g.y - 1;
        return !!spawnAt(player, w, spot, "window", { life: 20 * 30, cos: 0.95, near: 2.6, react: [8, 16] });
      }
    }
    return false;
  },
};

/** Both of them, side by side, far away. */
function pair(player) {
  const s = ridgeSpot(player, 30, 48, false);
  if (!s) return false;
  const to = flatDir(s, player.location);
  const r = { x: -to.z, z: to.x };
  const s2 = findGround(player.dimension, s.x + r.x * 2.2, s.y, s.z + r.z * 2.2, 2, 3);
  if (!s2) return false;
  const opts = { life: 20 * 24, cos: 0.993, near: 22, react: [3, 7] };
  const a = spawnAt(player, "exe", s, "ridge", opts);
  const b = a && spawnAt(player, "x", s2, "ridge", opts);
  if (!a || !b) {
    if (a) drop(a.id, a);
    return false;
  }
  glimpses.get(a.id).partner = b.id;
  glimpses.get(b.id).partner = a.id;
  return true;
}

// ================================================================ being seen
/** Runs every 2 ticks: are you looking at one of them? */
export function presenceFastTick() {
  if (!glimpses.size) return;
  const t = now();
  for (const [id, g] of [...glimpses]) {
    const e = world.getEntity(id);
    if (!isValid(e)) {
      glimpses.delete(id);
      continue;
    }
    const player = world.getEntity(g.playerId);
    if (!isValid(player) || player.dimension.id !== e.dimension.id) {
      drop(id, e);
      continue;
    }
    if (g.goAt !== undefined) {
      if (t >= g.goAt) vanish(id, g, e, player);
      continue;
    }
    const loc = e.location;
    const head = { x: loc.x, y: loc.y + 1.9, z: loc.z };
    if (dist(player.location, loc) < g.near) {
      g.goAt = t + (g.kind === "tree" ? 2 : 0);
      continue;
    }
    if (isWatching(player, head, g.cos) && (g.kind === "corner" || lineOfSight(e.dimension, player.getHeadLocation(), head))) {
      spotted(g, player, t);
      continue;
    }
    const inView = isWatching(player, head, 0.55);
    g.away = inView ? 0 : g.away + 2;
    if (g.kind === "tree" && g.away >= 60 && g.steps < 2 && stageOf(player) >= 2) closer(g, e, player);
    if (t >= g.until && (!inView || t >= g.until + 20 * 10)) drop(id, e);
  }
}

function spotted(g, player, t) {
  g.goAt = t + randInt(g.react[0], g.react[1]);
  const pg = g.partner && glimpses.get(g.partner);
  if (pg && pg.goAt === undefined) pg.goAt = t + randInt(pg.react[0], pg.react[1]) + 2;
  addDread(player, 0.6);
  const d = pdata(player);
  d.glimpses = (d.glimpses ?? 0) + 1;
  markDirty(player);
  if (chance(0.3)) sound(player, "sonicexe.fx.heartbeat", 1, 0.7);
}

function vanish(id, g, e, player) {
  glimpses.delete(id);
  if (g.kind === "tree" && g.hide && chance(0.6)) {
    // he slides back behind the trunk
    safe(() => e.teleport(g.hide, { facingLocation: player.getHeadLocation() }));
    safe(() => e.setProperty("sonicexe:action", "none"));
    after(8, () => isValid(e) && safe(() => e.remove()));
  } else {
    if (g.kind === "ridge" && chance(0.35)) {
      const l = e.location;
      particle(e.dimension, "sonicexe:black_smoke", { x: l.x, y: l.y + 1, z: l.z });
    }
    safe(() => e.remove());
  }
  aftertaste(player, g.who);
}

/** Sometimes it doesn't end when he's gone. */
function aftertaste(player, who) {
  const st = stageOf(player);
  if (st >= 2 && chance(0.1) && config().chat) {
    after(randInt(30, 70), () => isValid(player) && WHO[who].whisper(player, pick(WHISPERS[who])));
  } else if (st >= 3 && chance(0.12)) {
    after(randInt(20, 50), () => {
      if (!isValid(player)) return;
      const f = facing(player);
      const p = player.location;
      const behind = { x: p.x - f.x * 1.5, y: p.y + 1.6, z: p.z - f.z * 1.5 };
      sound(player, who === "x" ? "sonicexe.xlaugh" : "sonicexe.fx.breath", 0.7, 0.5, behind);
    });
  }
}

/** You looked away for too long: he is behind a closer tree now. */
function closer(g, e, player) {
  g.away = 0;
  g.steps++;
  const p = player.location;
  const d = dist(p, e.location);
  if (d < 14) return;
  const ts = treeSpot(player, d * 0.5, d * 0.75, Math.atan2(e.location.z - p.z, e.location.x - p.x), 0.5, 8);
  if (!ts) return;
  safe(() => e.teleport(ts.spot, { facingLocation: player.getHeadLocation() }));
  g.hide = ts.hide;
  g.until = Math.max(g.until, now() + 20 * 12);
}

function drop(id, e) {
  glimpses.delete(id);
  safe(() => e.remove());
}

export function clearPresence() {
  for (const id of glimpses.keys()) {
    const e = world.getEntity(id);
    if (e) safe(() => e.remove());
  }
  glimpses.clear();
}
