// THE TIDEWAKE SEA: tides, currents, whirlpools and air vents. Nothing here hurts you; the sea just moves.
//  * The tide turns every TIDE_TICKS (5 minutes). On the flood the three great currents run OUT from Brinewatch
//    (to the Coralspire and the Drowned Armada, to the Leviathan Reef, to the Sunken Citadel); on the ebb they
//    run back IN, home to the town. Streaks of foam show each current and which way it is running.
//  * Swim (or row) into a current and it carries you: it adds to your own speed, so you can still steer out.
//  * On the ebb, whirlpools open in deep water now and then: they draw in swimmers and boats, spin them round and
//    throw them up out of the sea (with slow falling to land), coughing up something from the deep.
//  * Air vents on the seabed (the Coralspire, reef atolls) bubble up: swim through a column for a lungful of air
//    (Water Breathing). An Air Bladder (from eels and rays) gives Conduit Power when you use it.
import { world, system, MolangVariableMap, ItemStack } from "@minecraft/server";
import { NS, TIDE, V, add, mul, rand, randInt, clamp, safe, valid, particle, sound } from "./lib.js";
import { inArena } from "./arena_guard.js";
import { inSafeZone } from "./realm_spawns.js";
import { zonesNear } from "./realm4_zones.js";

export const TIDE_TICKS = 6000;
const SURFACE = 62;                    // the top of the sea (water fills y 44..61)
const LANE_W = 5;                      // half the width of a current
const DRIFT = 0.06;                    // blocks/tick added every other tick (about 3.5 blocks/s with water drag)
const CAP = 0.42;                      // never faster than this (blocks/tick) from the current alone
/** the great currents, from the town outwards (world x, z) */
export const CURRENTS = [
  { name: "the Westrun", out: "toward the Coralspire and the Drowned Armada", pts: [[-100, -16], [-190, -16], [-274, -18]] },
  { name: "the Southrun", out: "toward the Leviathan Reef", pts: [[0, 36], [8, 140], [0, 234]] },
  { name: "the Eastrun", out: "toward the Sunken Citadel", pts: [[98, 0], [176, 48], [242, 92]] },
];
const WHIRL = { r: 9, life: 400, chance: 1 / 40, cooldown: 900 };

let clock = 0;
/** the tide right now: flood (currents run out) or ebb (they run home), and ticks until it turns */
export function tideState() {
  const k = Math.floor(clock / TIDE_TICKS);
  return { flood: k % 2 === 0, left: TIDE_TICKS - (clock % TIDE_TICKS), turns: k };
}
const vars = (d) => { const m = new MolangVariableMap(); m.setVector3("variable.dir", d); return m; };
const fx = (dim, id, loc, v) => particle(dim, `${NS}:${id}`, loc, v);

// ---------------------------------------------------------------- currents
/** the current at (x, z): { lane, dir (unit xz, the way it runs now), d (distance from its middle) } */
export function currentAt(x, z) {
  const flood = tideState().flood;
  let best;
  for (const lane of CURRENTS) {
    for (let i = 0; i < lane.pts.length - 1; i++) {
      const [ax, az] = lane.pts[i], [bx, bz] = lane.pts[i + 1];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1);
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (d > LANE_W || (best && d >= best.d)) continue;
      const L = Math.sqrt(L2), s = flood ? 1 : -1;
      best = { lane, d, dir: V((dx / L) * s, 0, (dz / L) * s), t: (i + t) / (lane.pts.length - 1) };
    }
  }
  return best;
}
function inWater(p) { return !!safe(() => p.isInWater); }
function boatOf(p) {
  const r = safe(() => p.getComponent("minecraft:riding")?.entityRidingOn);
  return r && /boat/.test(safe(() => r.typeId) ?? "") ? r : undefined;
}
/** add a push to a player's own motion (applyKnockback replaces it, so the player's velocity goes back in) */
function drift(p, push) {
  const v = safe(() => p.getVelocity()) ?? V(0, 0, 0);
  let x = v.x + push.x, z = v.z + push.z;
  const h = Math.hypot(x, z);
  if (h > CAP && Math.hypot(v.x, v.z) <= CAP) { x *= CAP / h; z *= CAP / h; }
  safe(() => p.applyKnockback({ x, z }, v.y + (push.y ?? 0)));
}
const inLane = new Map();              // player id -> lane name they are riding
function currents(p, now) {
  const l = p.location;
  const c = currentAt(l.x, l.z);
  const near = l.y > SURFACE - 14 && l.y < SURFACE + 3;
  if (c && near) {
    const boat = boatOf(p);
    if (boat) safe(() => boat.applyImpulse(mul(c.dir, 0.05)));
    else if (inWater(p)) drift(p, mul(c.dir, DRIFT));
    if ((boat || inWater(p)) && inLane.get(p.id) !== c.lane.name) {
      inLane.set(p.id, c.lane.name);
      const tide = tideState();
      safe(() => p.onScreenDisplay.setActionBar(tide.flood ? `§b${cap(c.lane.name)}§7 carries you out ${c.lane.out}`
        : `§b${cap(c.lane.name)}§7 carries you home to Brinewatch`));
      sound(p.dimension, `${NS}.r4.current`, l, 0.8, 1);
    }
    if (now % 60 === 0 && (boat || inWater(p))) sound(p.dimension, `${NS}.r4.current`, l, 0.5, rand(0.9, 1.1));
  } else if (inLane.has(p.id) && (!c || !near)) inLane.delete(p.id);
  // show the currents near the player: streaks of foam running the way the water goes
  if (now % 8 !== 0) return;
  for (let k = 0; k < 3; k++) {
    const x = l.x + rand(-18, 18), z = l.z + rand(-18, 18);
    const s = currentAt(x, z);
    if (!s || s.d > LANE_W - 1) continue;
    fx(p.dimension, "tw_current", V(x, SURFACE + 0.15, z), vars(s.dir));
    if (Math.random() < 0.35) fx(p.dimension, "tw_current_foam", V(x, SURFACE + 0.05, z));
  }
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- whirlpools
const pools = [];
const lastPool = new Map();
const misted = new Set();
/** what a whirlpool throws up: [item, min, max, weight] @type {[string, number, number, number][]} */
const HAUL = [["minecraft:prismarine_crystals", 2, 4, 20], ["minecraft:cod", 1, 3, 16], ["minecraft:salmon", 1, 2, 10],
  [`${NS}:air_bladder`, 1, 1, 14], ["minecraft:nautilus_shell", 1, 1, 6], ["minecraft:emerald", 1, 3, 12],
  [`${NS}:tide_scale`, 1, 1, 6], ["minecraft:gold_nugget", 3, 8, 10], ["minecraft:heart_of_the_sea", 1, 1, 1]];
function haul() {
  const tot = HAUL.reduce((a, h) => a + h[3], 0);
  let k = Math.random() * tot;
  for (const h of HAUL) { k -= h[3]; if (k <= 0) return h; }
  return HAUL[0];
}
function deepWater(dim, x, z) {
  for (const y of [SURFACE - 1, SURFACE - 6, SURFACE - 12]) if (!safe(() => dim.getBlock(V(x, y, z))?.isLiquid)) return false;
  return !safe(() => dim.getBlock(V(x, SURFACE, z))?.isLiquid) && !!safe(() => dim.getBlock(V(x, SURFACE, z))?.isAir);
}
function maybeWhirl(p, now) {
  if (tideState().flood || pools.length >= 3) return;
  if (now - (lastPool.get(p.id) ?? -WHIRL.cooldown) < WHIRL.cooldown || Math.random() >= WHIRL.chance) return;
  const dim = p.dimension;
  for (let tries = 0; tries < 6; tries++) {
    const a = rand(0, Math.PI * 2), r = rand(14, 30);
    const x = Math.floor(p.location.x + Math.cos(a) * r) + 0.5, z = Math.floor(p.location.z + Math.sin(a) * r) + 0.5;
    const at = V(x, SURFACE, z);
    if (inArena(TIDE, at) || inSafeZone(TIDE, at) || !deepWater(dim, x, z)) continue;
    if (pools.some((w) => Math.hypot(w.at.x - x, w.at.z - z) < 40)) continue;
    pools.push({ dim, at, until: now + WHIRL.life, born: now, tossed: new Set() });
    lastPool.set(p.id, now);
    sound(dim, `${NS}.r4.whirlpool`, at, 1.4, 0.8);
    safe(() => p.onScreenDisplay.setActionBar("§bThe ebb tide opens a whirlpool nearby..."));
    return;
  }
}
function whirlTick(now) {
  for (let i = pools.length - 1; i >= 0; i--) {
    const w = pools[i];
    if (now >= w.until) { pools.splice(i, 1); continue; }
    const age = now - w.born, fade = Math.min(1, age / 60, (w.until - now) / 60);
    const c = w.at;
    if (now % 8 === 0) fx(w.dim, "tw_whirl", V(c.x, SURFACE + 0.05, c.z));
    if (now % 4 === 0) fx(w.dim, "tw_whirl_core", V(c.x, SURFACE - 0.5, c.z));
    if (now % 16 === 0) for (let k = 0; k < 3; k++) {
      const a = rand(0, Math.PI * 2), r = rand(2, WHIRL.r);
      fx(w.dim, "tw_current_foam", V(c.x + Math.cos(a) * r, SURFACE + 0.05, c.z + Math.sin(a) * r));
    }
    if (now % 40 === 0) sound(w.dim, `${NS}.r4.whirlpool`, c, 1.0, rand(0.75, 0.9));
    for (const p of safe(() => w.dim.getPlayers({ location: c, maxDistance: WHIRL.r + 6 })) ?? []) {
      if (!valid(p)) continue;
      const dx = c.x - p.location.x, dz = c.z - p.location.z, d = Math.hypot(dx, dz);
      const boat = boatOf(p);
      if (d > WHIRL.r || p.location.y < SURFACE - 12 || p.location.y > SURFACE + 3 || (!boat && !inWater(p))) continue;
      if (d < 2.2) {
        if (w.tossed.has(p.id)) continue;
        w.tossed.add(p.id);
        toss(w, p, boat);
        continue;
      }
      // in towards the eye and round it
      const n = V(dx / d, 0, dz / d), t = V(-n.z, 0, n.x);
      const k = fade * (0.35 + 0.65 * (1 - d / WHIRL.r));
      const push = add(mul(n, 0.05 * k), mul(t, 0.07 * k));
      if (boat) safe(() => boat.applyImpulse(mul(push, 0.9)));
      else drift(p, push);
    }
  }
  // the sea mist inside a whirlpool's pull
  for (const p of world.getAllPlayers()) {
    if (!valid(p)) continue;
    const inside = p.dimension.id === TIDE && pools.some((w) => Math.hypot(w.at.x - p.location.x, w.at.z - p.location.z) < WHIRL.r + 4);
    if (inside && !misted.has(p.id)) { misted.add(p.id); safe(() => p.runCommand("fog @s push vorthanax:tide_mist vtx_whirl")); }
    else if (!inside && misted.has(p.id)) { misted.delete(p.id); safe(() => p.runCommand("fog @s remove vtx_whirl")); }
  }
}
function toss(w, p, boat) {
  const c = w.at;
  fx(w.dim, "tw_whirl_toss", V(c.x, SURFACE, c.z)); fx(w.dim, "tw_spray", V(c.x, SURFACE + 1, c.z)); fx(w.dim, "tw_flash", V(c.x, SURFACE + 0.5, c.z));
  sound(w.dim, `${NS}.r4.whirl_toss`, c, 1.4, 1);
  safe(() => p.addEffect("slow_falling", 120, { amplifier: 0, showParticles: false }));
  if (boat) safe(() => boat.applyImpulse(V(rand(-0.3, 0.3), 1.0, rand(-0.3, 0.3))));
  else safe(() => p.applyKnockback({ x: rand(-0.35, 0.35), z: rand(-0.35, 0.35) }, 1.25));
  // the deep gives something back
  const [id, lo, hi] = haul();
  const it = safe(() => new ItemStack(id, randInt(lo, hi)));
  const e = it && safe(() => w.dim.spawnItem(it, V(c.x, SURFACE + 1.2, c.z)));
  if (e) safe(() => e.applyImpulse(V(rand(-0.1, 0.1), 0.45, rand(-0.1, 0.1))));
  safe(() => p.onScreenDisplay.setActionBar("§bThe whirlpool throws you clear - and something with you!"));
}

// ---------------------------------------------------------------- air vents
const lastBreath = new Map();
function vents(p, now) {
  const dim = p.dimension, l = p.location;
  for (const v of zonesNear(TIDE, "vent", l, 28)) {
    const base = V(v.x + 0.5, v.y + 1, v.z + 0.5);
    if (now % 20 === 0) { fx(dim, "tw_vent", base); fx(dim, "tw_vent_glow", base); }
    if (now % 80 === 0) sound(dim, `${NS}.r4.vent`, base, 0.7, rand(0.9, 1.1));
    // anywhere in the bubble column above the vent
    if (Math.hypot(l.x - base.x, l.z - base.z) > 2.5 || l.y < v.y - 1 || l.y > SURFACE + 1 || !inWater(p)) continue;
    if (now - (lastBreath.get(p.id) ?? -999) < 100) continue;
    lastBreath.set(p.id, now);
    safe(() => p.addEffect("water_breathing", 400, { amplifier: 0, showParticles: true }));
    fx(dim, "tw_breath", add(l, V(0, 1.4, 0)));
    sound(dim, `${NS}.r4.breath`, l, 1, 1);
    safe(() => p.onScreenDisplay.setActionBar("§bA lungful of vent air §7(Water Breathing, 20 s)"));
  }
}

// ---------------------------------------------------------------- the tide turning
let lastTurn = -1;
function tideTurn(players) {
  const t = tideState();
  if (lastTurn === t.turns) return;
  const first = lastTurn < 0;
  lastTurn = t.turns;
  if (first) return;
  for (const p of players) {
    fx(p.dimension, "tw_tide_turn", V(p.location.x, SURFACE + 0.1, p.location.z));
    sound(p.dimension, `${NS}.r4.tide_turn`, p.location, 1, 1);
    safe(() => p.onScreenDisplay.setActionBar(t.flood ? "§bThe tide turns: §lFLOOD§r§b - the currents run out to sea"
      : "§3The tide turns: §lEBB§r§3 - the currents run home, and whirlpools open"));
  }
}

// ---------------------------------------------------------------- the loop
function tick() {
  clock += 2;
  const players = world.getAllPlayers().filter((p) => valid(p) && p.dimension.id === TIDE);
  tideTurn(players);
  for (const p of players) {
    try {
      currents(p, clock);
      if (clock % 10 === 0) vents(p, clock);
      if (clock % 20 === 0) maybeWhirl(p, clock);
    } catch (_) { }
  }
  whirlTick(clock);
}
world.afterEvents.itemCompleteUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== `${NS}:air_bladder`) return;
  const p = ev.source;
  if (!valid(p)) return;
  safe(() => p.addEffect("conduit_power", 1200, { amplifier: 0, showParticles: true }));
  fx(p.dimension, "tw_breath", add(p.location, V(0, 1.4, 0)));
  sound(p.dimension, `${NS}.r4.breath`, p.location, 1, 1.2);
});
world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { tick(); } catch (_) { } }, 2);
});
/** for the headless runs */
export function whirlpools() { return pools; }
export function setTideClock(t) { clock = t; }
export function openWhirlpool(dim, at) { pools.push({ dim, at: V(at.x, SURFACE, at.z), until: clock + WHIRL.life, born: clock - 60, tossed: new Set() }); }
