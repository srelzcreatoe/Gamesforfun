// THE GLOWSCAR WASTES: the rad meter, acid storms and glow geysers. Readable and slow: the meter climbs where the
// wastes are hot and drains where they are not, and nothing here can kill you on its own.
//  * RADS (0-100, on the action bar while you carry any). They climb in hot spots (the crater floors, the reactor
//    spire's core, the wreck's split reactor), out in the open during an acid storm, standing in glow sludge, and
//    from the creatures' bites and bursts. They drain slowly anywhere else, fast inside Last Light, and fastest in
//    a decontamination shelter. 40+: Weakness. 65+: Hunger and Mining Fatigue too. 85+: a pulse of Poison now and
//    then (Poison never takes your last heart). An Antirad Tonic clears them and halves what you take for 2
//    minutes; milk halves them. Leaving the wastes drains them steadily.
//  * ACID STORMS roll in every 8-12 minutes (only while someone is in the wastes) after a 20 s warning, and last
//    60-90 s: the sky turns sickly green and the rain hisses. Under any roof you are safe; in the open the meter
//    climbs. The arena is spared (Skarnox fights are left alone).
//  * GLOW GEYSERS cycle: quiet, a rumbling warning with sparks (2 s), then an eruption (2.5 s) that throws anyone
//    standing on the vent high into the air with Slow Falling - the way up onto the mesas.
import { world, system } from "@minecraft/server";
import { NS, SCAR, V, add, rand, clamp, safe, valid, particle, sound, isTargetablePlayer } from "./lib.js";
import { inArena } from "./arena_guard.js";
import { inSafeZone } from "./realm_spawns.js";
import { zonesNear } from "./realm4_zones.js";

const PROP = "vtx:rads";
const BANDS = [[85, "§4", "SEVERE"], [65, "§c", "HIGH"], [40, "§6", "RAISED"], [0, "§a", "LOW"]];
const R = new Map();          // player id -> { rads, shield (tick), gain (last second), band, saved }
let now = 0;

function rec(p) {
  let r = R.get(p.id);
  if (!r) {
    const v = safe(() => p.getDynamicProperty(PROP));
    r = { rads: typeof v === "number" ? clamp(v, 0, 100) : 0, shield: 0, gain: 0, band: 3, saved: 0, shown: false, pulse: 0 };
    R.set(p.id, r);
  }
  return r;
}
export function radsOf(p) { return valid(p) ? rec(p).rads : 0; }
export function shieldLeft(p) { return valid(p) ? Math.max(0, rec(p).shield - now) : 0; }
/** add radiation to a player (halved while an Antirad Tonic protects them) */
export function addRads(p, n) {
  if (!valid(p) || p.typeId !== "minecraft:player" || !(n > 0) || !isTargetablePlayer(p)) return 0;
  const r = rec(p);
  const k = r.shield > now ? 0.5 : 1;
  const before = r.rads;
  r.rads = clamp(r.rads + n * k, 0, 100);
  r.gain += r.rads - before;
  return r.rads - before;
}
export function setRads(p, v) { if (valid(p)) { rec(p).rads = clamp(v, 0, 100); save(p, rec(p), true); } }
function save(p, r, force = false) {
  if (!force && Math.abs(r.rads - r.saved) < 3) return;
  r.saved = r.rads;
  safe(() => p.setDynamicProperty(PROP, Math.round(r.rads * 10) / 10));
}
function bandOf(v) { return BANDS.findIndex((b) => v >= b[0]); }
function meter(r, why) {
  const n = Math.round(r.rads / 5);
  const b = BANDS[bandOf(r.rads)];
  const bar = `${b[1]}${"|".repeat(n)}§8${"|".repeat(20 - n)}`;
  const shield = r.shield > now ? ` §e[tonic ${Math.ceil((r.shield - now) / 20)}s]` : "";
  return `§7RADS ${bar} ${b[1]}${Math.round(r.rads)}§7 ${b[2]}${shield}${why ? ` §8- ${why}` : ""}`;
}
const fx = (dim, id, loc) => particle(dim, `${NS}:${id}`, loc);
const up = (l, y) => V(l.x, l.y + y, l.z);

// ---------------------------------------------------------------- acid storms
const storm = { phase: "calm", next: 6000, end: 0, clock: 0, warned: false };
export function stormState() {
  const s = storm;
  if (s.phase === "storm") return { phase: "storm", left: Math.max(0, s.end - s.clock) };
  return { phase: s.clock >= s.next - 400 ? "warning" : "calm", left: Math.max(0, s.next - s.clock) };
}
/** for the headless runs: the next storm starts in `t` ticks */
export function setStormIn(t) { storm.phase = "calm"; storm.next = storm.clock + t; storm.warned = false; }
const fogged = new Set();
function skyOpen(p) {
  const h = up(p.location, 1.9);
  return !safe(() => p.dimension.getBlockFromRay(h, V(0, 1, 0), { maxDistance: 48, includeLiquidBlocks: true, includePassableBlocks: false }));
}
function stormTick(players) {
  // the storm clock runs only while someone is in the wastes
  if (!players.length) return;
  storm.clock += 20;
  const s = storm;
  if (s.phase === "calm") {
    if (!s.warned && s.clock >= s.next - 400) {
      s.warned = true;
      for (const p of players) {
        sound(p.dimension, `${NS}.r4.storm_warn`, p.location, 1, 1);
        safe(() => p.onScreenDisplay.setTitle("§e", { subtitle: "§eAn acid storm is rolling in - get under a roof", fadeInDuration: 10, stayDuration: 60, fadeOutDuration: 20 }));
      }
    }
    if (s.clock >= s.next) {
      s.phase = "storm";
      s.end = s.clock + Math.round(rand(60, 90)) * 20;
      for (const p of players) sound(p.dimension, `${NS}.r4.storm_warn`, p.location, 1.2, 0.8);
    }
  } else if (s.clock >= s.end) {
    s.phase = "calm";
    s.next = s.clock + Math.round(rand(480, 720)) * 20;
    s.warned = false;
    for (const p of players) safe(() => p.onScreenDisplay.setActionBar("§aThe acid storm passes."));
  }
  // the green sky while it rains
  for (const p of world.getAllPlayers()) {
    if (!valid(p)) continue;
    const want = s.phase === "storm" && p.dimension.id === SCAR;
    if (want && !fogged.has(p.id)) { fogged.add(p.id); safe(() => p.runCommand("fog @s push vorthanax:acid_storm vtx_storm")); }
    else if (!want && fogged.has(p.id)) { fogged.delete(p.id); safe(() => p.runCommand("fog @s remove vtx_storm")); }
  }
}

// ---------------------------------------------------------------- glow geysers
const GEY = new Map();        // "x,y,z" -> { phase, until, launched }
const WARN = 40, ERUPT = 50;
export function geyserState(z) { return GEY.get(`${z.x},${z.y},${z.z}`); }
function geyserTick(players) {
  const seen = new Set();
  for (const p of players) {
    for (const z of zonesNear(SCAR, "geyser", p.location, 40)) {
      const k = `${z.x},${z.y},${z.z}`;
      if (seen.has(k)) continue;
      seen.add(k);
      let g = GEY.get(k);
      if (!g) { g = { phase: "idle", until: now + Math.round(rand(60, 300)), launched: new Set() }; GEY.set(k, g); }
      const dim = p.dimension, base = V(z.x + 0.5, z.y + 1, z.z + 0.5);
      if (g.phase === "idle") {
        if (now % 40 === 0) fx(dim, "sc_geyser_steam", base);
        if (now >= g.until) { g.phase = "warn"; g.until = now + WARN; sound(dim, `${NS}.r4.geyser_warn`, base, 1.2, 1); }
      } else if (g.phase === "warn") {
        if (now % 6 === 0) fx(dim, "sc_geyser_warn", base);
        if (now >= g.until) {
          g.phase = "erupt"; g.until = now + ERUPT; g.launched.clear();
          fx(dim, "sc_geyser_ring", up(base, 0.1)); fx(dim, "sc_flash", up(base, 0.6));
          sound(dim, `${NS}.r4.geyser`, base, 1.6, 1);
        }
      } else {
        if (now % 10 === 0) { fx(dim, "sc_geyser", base); fx(dim, "sc_geyser_steam", up(base, 2)); }
        for (const e of safe(() => dim.getEntities({ location: up(base, 2), maxDistance: 4.5 })) ?? []) {
          if (!valid(e) || g.launched.has(e.id)) continue;
          const l = e.location;
          if (Math.hypot(l.x - base.x, l.z - base.z) > 1.6 || l.y < base.y - 1 || l.y > base.y + 4) continue;
          g.launched.add(e.id);
          if (e.typeId === "minecraft:player") {
            safe(() => e.addEffect("slow_falling", 200, { amplifier: 0, showParticles: false }));
            safe(() => e.applyKnockback({ x: 0, z: 0 }, 1.9));
            addRads(e, 4);
            safe(() => e.onScreenDisplay.setActionBar("§aThe geyser throws you skyward!"));
          } else if (safe(() => e.getComponent("minecraft:health"))) {
            safe(() => e.applyImpulse(V(0, 1.2, 0)));
          }
        }
        if (now >= g.until) { g.phase = "idle"; g.until = now + Math.round(rand(10, 18) * 20); }
      }
    }
  }
}

// ---------------------------------------------------------------- the rad meter
function radTick(p, inScar) {
  const r = rec(p);
  const l = p.location, dim = p.dimension;
  let why = "", exposed = false;
  if (inScar && isTargetablePlayer(p)) {
    for (const z of zonesNear(SCAR, "hot", l, 40)) {
      const d = Math.hypot(l.x - z.x, (l.y - z.y) * 0.7, l.z - z.z);
      if (d >= z.r) continue;
      addRads(p, 1 + 4 * (1 - d / z.r));
      why = "hot zone"; exposed = true;
      if (Math.random() < 0.6) fx(dim, "sc_rad_motes", up(l, 1));
    }
    if (storm.phase === "storm" && !inArena(SCAR, l)) {
      if (skyOpen(p)) {
        addRads(p, 2.5); why = why || "acid rain"; exposed = true;
        fx(dim, "sc_acid_hiss", l);
      }
      for (let k = 0; k < 3; k++) fx(dim, "sc_acid_rain", V(l.x + rand(-8, 8), l.y + rand(8, 12), l.z + rand(-8, 8)));
      if (now % 80 === 0) sound(dim, `${NS}.r4.acid_rain`, l, 0.9, rand(0.9, 1.05));
    }
    const under = safe(() => dim.getBlock(V(Math.floor(l.x), Math.floor(l.y - 0.4), Math.floor(l.z)))?.typeId);
    if (under === `${NS}:glow_sludge`) { addRads(p, 3); why = why || "glow sludge"; exposed = true; }
  }
  // draining
  if (!exposed) {
    let drain = inScar ? 0.6 : 2;
    if (inScar && zonesNear(SCAR, "shelter", l, 16).some((z) => Math.hypot(l.x - z.x, l.z - z.z) <= z.r && Math.abs(l.y - z.y) < 6)) {
      drain = 6; why = "decontaminating";
      if (r.rads > 0) fx(dim, "sc_decon", up(l, 2.2));
    } else if (inScar && inSafeZone(SCAR, l)) drain = 3;
    r.rads = Math.max(0, r.rads - drain);
  }
  // the geiger counter ticks with what you just took
  if (r.gain > 0.05) sound(dim, `${NS}.r4.geiger`, l, clamp(0.3 + r.gain / 4, 0.3, 1), clamp(0.9 + r.gain / 10, 0.9, 1.4));
  r.gain = 0;
  // what the rads do (never lethal)
  const band = bandOf(r.rads);
  if (band < r.band) {
    sound(dim, `${NS}.r4.rad_warn`, l, 1, 1);
    if (band <= 2) safe(() => p.sendMessage(`§7Your rads are ${BANDS[band][1]}${BANDS[band][2]}§7 - find shelter or drink an §eAntirad Tonic§7.`));
  }
  r.band = band;
  if (r.rads >= 40) safe(() => p.addEffect("weakness", 50, { amplifier: 0, showParticles: false }));
  if (r.rads >= 65) {
    safe(() => p.addEffect("hunger", 50, { amplifier: 0, showParticles: false }));
    safe(() => p.addEffect("mining_fatigue", 50, { amplifier: 0, showParticles: false }));
  }
  if (r.rads >= 85 && now >= r.pulse) { r.pulse = now + 100; safe(() => p.addEffect("poison", 30, { amplifier: 0, showParticles: true })); }
  if (r.rads >= 40 && now % 40 === 0) fx(dim, "sc_rad_motes", up(l, 1.2));
  // the meter
  if (r.rads > 0.5 || exposed) { r.shown = true; safe(() => p.onScreenDisplay.setActionBar(meter(r, why))); }
  else if (r.shown) { r.shown = false; safe(() => p.onScreenDisplay.setActionBar("§7RADS §aclear")); }
  save(p, r);
}

// ---------------------------------------------------------------- the loop
function tick() {
  now += 2;
  const all = world.getAllPlayers().filter((p) => valid(p));
  const scar = all.filter((p) => p.dimension.id === SCAR);
  geyserTick(scar);
  if (now % 20 !== 0) return;
  stormTick(scar);
  for (const p of all) {
    const r = R.get(p.id);
    const inScar = p.dimension.id === SCAR;
    if (!inScar && (!r || r.rads <= 0) && !safe(() => p.getDynamicProperty(PROP))) continue;
    try { radTick(p, inScar); } catch (_) { }
  }
}
world.afterEvents.itemCompleteUse.subscribe((ev) => {
  const id = ev.itemStack?.typeId, p = ev.source;
  if (!valid(p) || p.typeId !== "minecraft:player") return;
  if (id === `${NS}:antirad_tonic`) {
    const r = rec(p);
    r.rads = 0; r.shield = now + 2400; r.band = 3;
    save(p, r, true);
    fx(p.dimension, "sc_tonic", up(p.location, 1)); fx(p.dimension, "sc_decon", up(p.location, 2.2));
    sound(p.dimension, `${NS}.r4.tonic`, p.location, 1, 1);
    safe(() => p.onScreenDisplay.setActionBar("§eAntirad Tonic§7: rads cleared, and halved for 2 minutes"));
  } else if (id === "minecraft:milk_bucket") {
    const r = rec(p);
    if (r.rads <= 0) return;
    r.rads = Math.floor(r.rads / 2);
    save(p, r, true);
    fx(p.dimension, "sc_decon", up(p.location, 2.2));
  }
});
world.afterEvents.entityDie.subscribe((ev) => {
  const p = ev.deadEntity;
  if (p?.typeId !== "minecraft:player") return;
  const r = R.get(p.id);
  if (r) { r.rads = 0; r.band = 3; r.shield = 0; }
  safe(() => p.setDynamicProperty(PROP, 0));
}, { entityTypes: ["minecraft:player"] });
world.afterEvents.playerLeave.subscribe((ev) => { R.delete(ev.playerId); fogged.delete(ev.playerId); });
world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { tick(); } catch (_) { } }, 2);
});
/** for the headless runs */
export function geysersKnown() { return GEY; }
