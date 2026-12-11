// Shared constants and helpers for every Vorthanax module.
import { world, system, MolangVariableMap, EntityDamageCause, EquipmentSlot, GameMode, Difficulty } from "@minecraft/server";

export const NS = "vorthanax";
export const RIFT = `${NS}:shattered_rift`;
export const ABYSS = `${NS}:ember_abyss`;
export const TIDE = `${NS}:tidewake_sea`;
export const SCAR = `${NS}:glowscar_wastes`;
export const SOUL = `${NS}:soulspire_expanse`;     // the Soulspire Expanse (soulspire.js)
export const PART = `${NS}:hitbox`;
export const DIMS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end", RIFT, ABYSS, TIDE, SCAR, SOUL];
export const ARMOR = [`${NS}:hydra_helmet`, `${NS}:hydra_chestplate`, `${NS}:hydra_leggings`, `${NS}:hydra_boots`];
export const OURS = ["vorthanax", "vorthanax_part", "vorthanax_crystal", "vorthanax_corpse", "vorthanax_pet", "inanimate"];
export const SKIP_TYPES = ["minecraft:item", "minecraft:xp_orb", "minecraft:arrow", "minecraft:snowball", "minecraft:egg",
  "minecraft:ender_pearl", "minecraft:fireball", "minecraft:small_fireball", "minecraft:dragon_fireball",
  "minecraft:wither_skull", "minecraft:wither_skull_dangerous", "minecraft:area_effect_cloud", "minecraft:lightning_bolt",
  "minecraft:tnt", "minecraft:falling_block", "minecraft:armor_stand", "minecraft:painting", "minecraft:leash_knot"];
/** fixed landmarks of the two realms (structures are placed by realm.js the first time a player comes near).
 *  origin = structure corner, spot = where a player stands, altar = summoning point */
export const SITES = {
  riftArrival: { dim: RIFT, struct: "rift_arrival", origin: { x: -24, y: 56, z: -24 }, spot: { x: 0.5, y: 81, z: 3.5 } },
  // the Throne of Vorthanax (gen_world.build_throne: four 64x64x64 tiles, floor blocks at y 90, radius 48)
  riftThrone: { dim: RIFT, struct: "rift_throne_se", origin: { x: 0, y: 52, z: 260 }, spot: { x: 0.5, y: 91, z: 276.5 },
    altar: { x: 0, y: 92, z: 260 }, center: { x: 0, y: 91, z: 260 }, radius: 48,
    tiles: [["rift_throne_nw", { x: -64, y: 52, z: 196 }], ["rift_throne_ne", { x: 0, y: 52, z: 196 }],
      ["rift_throne_sw", { x: -64, y: 52, z: 260 }], ["rift_throne_se", { x: 0, y: 52, z: 260 }]] },
  abyssArrival: { dim: ABYSS, struct: "abyss_arrival", origin: { x: -22, y: 58, z: -22 }, spot: { x: 0.5, y: 81, z: 3.5 } },
  // the Caldera (py_world.py): four 64x64 tiles round the magma lake at (0, -240); floor y 85 (stand at 86), radius 44;
  // the altar dais is on the south side, facing the lake (stand on it at y 87)
  abyssCaldera: { dim: ABYSS, struct: "abyss_caldera_se", origin: { x: 0, y: 56, z: -240 }, spot: { x: 0.5, y: 87, z: -203.5 },
    altar: { x: 0, y: 87, z: -206 }, emerge: { x: 0, y: 86, z: -240 },
    tiles: [["abyss_caldera_nw", { x: -64, y: 56, z: -304 }], ["abyss_caldera_ne", { x: 0, y: 56, z: -304 }],
      ["abyss_caldera_sw", { x: -64, y: 56, z: -240 }], ["abyss_caldera_se", { x: 0, y: 56, z: -240 }]] },
  colossusPit: { dim: ABYSS, struct: "abyss_colossus_pit", origin: { x: 208, y: 58, z: -32 }, spot: { x: 240.5, y: 81, z: 12.5 },
    altar: { x: 240, y: 81, z: 0 } },
  // the Tidewake Sea (gen_sea.py: structure y 0 = world 40; seabed 40-43, water 44-61)
  tideArrival: { dim: TIDE, struct: "tide_arrival", origin: { x: -32, y: 40, z: -32 }, spot: { x: 0.5, y: 65, z: -4.5 } },
  reefArena: { dim: TIDE, struct: "reef_arena_se", origin: { x: 0, y: 40, z: 320 }, spot: { x: 9.5, y: 66, z: 365.5 },
    altar: { x: 9, y: 67, z: 367 }, emerge: { x: 0, y: 56, z: 320 },
    tiles: [["reef_arena_nw", { x: -64, y: 40, z: 256 }], ["reef_arena_ne", { x: 0, y: 40, z: 256 }],
      ["reef_arena_sw", { x: -64, y: 40, z: 320 }], ["reef_arena_se", { x: 0, y: 40, z: 320 }]] },
  sunkenCitadel: { dim: TIDE, struct: "sunken_citadel", origin: { x: 256, y: 40, z: 96 } },
  // the Glowscar Wastes (gen_scar.py: ground bedrock 40, scarstone 41-45, ashen soil 46, feet at 47)
  scarArrival: { dim: SCAR, struct: "scar_arrival", origin: { x: -32, y: 40, z: -32 }, spot: { x: 0.5, y: 47, z: -0.5 } },
  groundZero: { dim: SCAR, struct: "ground_zero_se", origin: { x: 0, y: 30, z: 384 }, spot: { x: 6.5, y: 55, z: 437.5 },
    altar: { x: 6, y: 55, z: 439 }, emerge: { x: 0, y: 40, z: 384 },
    tiles: [["ground_zero_nw", { x: -64, y: 30, z: 320 }], ["ground_zero_ne", { x: 0, y: 30, z: 320 }],
      ["ground_zero_sw", { x: -64, y: 30, z: 384 }], ["ground_zero_se", { x: 0, y: 30, z: 384 }]] },
  reactorVault: { dim: SCAR, struct: "reactor_vault", origin: { x: 320, y: 10, z: 128 } },
  // the Soulspire Expanse (soul_world.py: the walkways at y 80, stand at 81; the Throne Hall floor at y 99, stand at 100)
  soulArrival: { dim: SOUL, struct: "soul_arrival", origin: { x: -24, y: 52, z: -24 }, spot: { x: 0.5, y: 81, z: 3.5 } },
  soulCauseway: { dim: SOUL, struct: "soul_causeway_1", origin: { x: -32, y: 52, z: 88 },
    tiles: [["soul_causeway_0", { x: -16, y: 52, z: 24 }], ["soul_causeway_1", { x: -32, y: 52, z: 88 }],
      ["soul_causeway_2", { x: -16, y: 52, z: 152 }]] },
  soulGalleon: { dim: SOUL, struct: "soul_galleon", origin: { x: 32, y: 60, z: 90 } },
  soulVillage: { dim: SOUL, struct: "soul_village", origin: { x: -96, y: 52, z: 88 }, spot: { x: -64.5, y: 81, z: 120.5 }, radius: 40 },
  soulTown: { dim: SOUL, struct: "soul_town_w", origin: { x: -64, y: 52, z: 216 },
    tiles: [["soul_town_w", { x: -64, y: 52, z: 216 }], ["soul_town_e", { x: 0, y: 52, z: 216 }]] },
  // the Throne Hall: four 64 x 96 x 64 tiles round the arena centre (0, 344); the throne dais on the south side
  soulThrone: { dim: SOUL, struct: "soul_throne_se", origin: { x: 0, y: 52, z: 344 }, spot: { x: 0.5, y: 100, z: 300.5 },
    altar: { x: 0, y: 100, z: 364 }, throne: { x: 0.5, y: 102, z: 380.5 }, center: { x: 0, y: 100, z: 344 }, radius: 44,
    tiles: [["soul_throne_nw", { x: -64, y: 52, z: 280 }], ["soul_throne_ne", { x: 0, y: 52, z: 280 }],
      ["soul_throne_sw", { x: -64, y: 52, z: 344 }], ["soul_throne_se", { x: 0, y: 52, z: 344 }]] },
};
export const KAIJU_WORDS = ["godzilla", "gojira", "ghidorah", "kaiju", "kong", "mothra", "rodan", "titan", "mecha",
  "biollante", "destoroyah", "gigan", "hedorah", "megalon", "anguirus", "orga", "spacegodzilla", "scylla", "skar"];

// ---------------------------------------------------------------- math
export const V = (x, y, z) => ({ x, y, z });
export const add = (a, b) => V(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a, b) => V(a.x - b.x, a.y - b.y, a.z - b.z);
export const mul = (a, s) => V(a.x * s, a.y * s, a.z * s);
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const len = (a) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const hlen = (a) => Math.sqrt(a.x * a.x + a.z * a.z);
export const norm = (a) => { const l = len(a); return l > 1e-6 ? mul(a, 1 / l) : V(0, 0, 0); };
export const dist = (a, b) => len(sub(a, b));
export const hdist = (a, b) => hlen(sub(a, b));
export const lerpV = (a, b, t) => add(a, mul(sub(b, a), t));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const wrapDeg = (d) => { d %= 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
export const yawTo = (from, to) => (Math.atan2(-(to.x - from.x), to.z - from.z) * 180) / Math.PI;
export const dirFromYaw = (yaw, pitch = 0) => {
  const r = (yaw * Math.PI) / 180, p = (pitch * Math.PI) / 180;
  return V(-Math.sin(r) * Math.cos(p), -Math.sin(p), Math.cos(r) * Math.cos(p));
};
/** model-local (x = left, y = up, z = forward, blocks) -> world offset */
export const localToWorld = (l, yaw) => {
  const r = (yaw * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return V(l[0] * c - l[2] * s, l[1], l[0] * s + l[2] * c);
};
export const rotY = (v, deg) => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return V(v.x * c - v.z * s, v.y, v.x * s + v.z * c);
};
export const floorV = (a) => V(Math.floor(a.x), Math.floor(a.y), Math.floor(a.z));

export function safe(fn) {
  try { return fn(); } catch (e) { return undefined; }
}
export function valid(e) {
  try { return !!e && e.isValid; } catch (_) { return false; }
}

// ---------------------------------------------------------------- world helpers
export function particle(dim, id, loc, vars) {
  try { dim.spawnParticle(id, loc, vars); } catch (_) { /* unloaded */ }
}
export function sound(dim, id, loc, volume = 1, pitch = 1) {
  try { dim.playSound(id, loc, { volume, pitch }); } catch (_) { }
}
/** one straight glowing segment (beam / lightning) drawn with a single stretched particle */
export function segment(dim, id, a, b, width = 1) {
  const d = sub(b, a);
  const L = len(d);
  if (L < 0.05) return;
  const m = new MolangVariableMap();
  const n = mul(d, 1 / L);
  m.setVector3("variable.dir", n);
  m.setFloat("variable.len", L);
  m.setFloat("variable.width", width);
  particle(dim, id, lerpV(a, b, 0.5), m);
}
/** a straight beam, cut into <= 12 block pieces so it stays inside particle size limits */
export function beam(dim, id, a, b, width = 1) {
  const L = dist(a, b);
  const n = Math.max(1, Math.ceil(L / 12));
  for (let i = 0; i < n; i++) segment(dim, id, lerpV(a, b, i / n), lerpV(a, b, (i + 1) / n), width);
}
/** jagged lightning between two points; returns the joints */
export function zigzag(dim, id, a, b, jitter = 1.4, step = 2.6, width = 1) {
  const L = dist(a, b);
  const n = Math.max(2, Math.ceil(L / step));
  const pts = [a];
  for (let i = 1; i < n; i++) {
    const p = lerpV(a, b, i / n);
    const k = jitter * Math.sin((i / n) * Math.PI);
    pts.push(add(p, V(rand(-k, k), rand(-k, k), rand(-k, k))));
  }
  pts.push(b);
  for (let i = 0; i < pts.length - 1; i++) segment(dim, id, pts[i], pts[i + 1], width);
  return pts;
}
export function groundBelow(dim, pos, maxDist = 120) {
  return safe(() => {
    const hit = dim.getBlockFromRay(V(pos.x, pos.y + 1, pos.z), V(0, -1, 0),
      { maxDistance: maxDist, includeLiquidBlocks: true, includePassableBlocks: false });
    if (!hit) return undefined;
    return { y: hit.block.location.y + 1, liquid: hit.block.isLiquid, block: hit.block };
  });
}
export function rayDist(dim, from, dir, max) {
  const hit = safe(() => dim.getBlockFromRay(from, dir, { maxDistance: max, includeLiquidBlocks: false, includePassableBlocks: false }));
  if (!hit) return max;
  const b = hit.block.location;
  return dist(from, V(b.x + 0.5, b.y + 0.5, b.z + 0.5));
}
export function griefing() {
  return safe(() => world.gameRules.mobGriefing) ?? true;
}
export function difficultyMult() {
  const d = safe(() => world.getDifficulty());
  if (d === Difficulty.Easy) return 0.7;
  if (d === Difficulty.Hard) return 1.3;
  return 1.0;
}
export function isTargetablePlayer(p) {
  if (!valid(p) || p.typeId !== "minecraft:player") return false;
  const gm = safe(() => p.getGameMode());
  return gm !== GameMode.Creative && gm !== GameMode.Spectator;
}
export function isKaiju(e) {
  if (!valid(e) || e.typeId.startsWith(NS + ":")) return false;
  const id = e.typeId.toLowerCase();
  if (KAIJU_WORDS.some((w) => id.includes(w))) return true;
  if (id === "minecraft:wither" || id === "minecraft:ender_dragon" || id === "minecraft:warden") return true;
  return !!safe(() => e.matches({ families: ["kaiju"] })) || !!safe(() => e.matches({ families: ["titan"] }));
}
/** living things a boss may hurt around a point (never its own parts, pets or tamed hydras).
 *  While Kaiju Rivalry is on and a boss is acting (setActing), the other bosses whose bodies reach
 *  into the area are included too, so every attack can land on a rival. */
export function victims(dim, loc, r, exclude = OURS) {
  const list = safe(() => dim.getEntities({ location: loc, maxDistance: r, excludeFamilies: exclude, excludeTypes: SKIP_TYPES })) ?? [];
  const out = list.filter((e) => {
    if (e.typeId === "minecraft:player") return isTargetablePlayer(e);
    return !!safe(() => e.getComponent("minecraft:health"));
  });
  if (acting && exclude === OURS && rivalryOn()) {
    for (const b of rivalsNear(dim, loc, r)) if (!out.some((e) => e.id === b.e.id)) out.push(b.e);
  }
  return out;
}

// ---------------------------------------------------------------- the boss registry + Kaiju Rivalry
// Every boss module registers a provider returning its live bosses as
//   { e, name, points(): Vec3[] (hitbox centres), onRivalHit(attackerEntity, damage) }.
// With Kaiju Rivalry switched on (the Clash Horn, or /scriptevent vorthanax:rivalry on|off) the bosses
// hunt and fight each other: in creative worlds with no targetable players, and in survival too.
const bossProviders = [];
let acting;
export function registerBosses(fn) { bossProviders.push(fn); }
export function liveBosses() {
  const out = [];
  for (const fn of bossProviders) for (const b of safe(fn) ?? []) if (valid(b.e)) out.push(b);
  return out;
}
/** the boss whose attack is being resolved right now (its hits may land on rivals) */
export function setActing(e) { acting = e; }
export function actingBoss() { return acting; }
/** how many times a boss has been brought down in this world (the realm folk remember) */
export function markSlain(key) {
  const k = `vtx:slain:${key}`;
  const n = (safe(() => world.getDynamicProperty(k)) ?? 0) + 1;
  safe(() => world.setDynamicProperty(k, n));
  return n;
}
export function slainCount(key) { return safe(() => world.getDynamicProperty(`vtx:slain:${key}`)) ?? 0; }
export function rivalryOn() { return safe(() => world.getDynamicProperty("vtx:rivalry")) === true; }
export function setRivalry(on) { safe(() => world.setDynamicProperty("vtx:rivalry", !!on)); }
export function isOurBoss(e) { return valid(e) && liveBosses().some((b) => b.e.id === e.id); }
/** other live bosses (not the acting one) with any part of their body within r of loc */
export function rivalsNear(dim, loc, r, self = acting) {
  const out = [];
  for (const b of liveBosses()) {
    if (self && b.e.id === self.id) continue;
    if (safe(() => b.e.dimension.id) !== dim.id) continue;
    const pts = safe(() => b.points()) ?? [b.e.location];
    if (pts.some((p) => dist(p, loc) <= r + 2.5)) out.push(b);
  }
  return out;
}
/** rival bosses a boss could pick as a target (Rivalry on, same dimension, within range) */
export function rivalTargets(self, range) {
  if (!rivalryOn()) return [];
  const dimId = safe(() => self.dimension.id);
  return liveBosses().filter((b) => b.e.id !== self.id && safe(() => b.e.dimension.id) === dimId &&
    dist(b.e.location, self.location) < range);
}
/** damage one of our bosses from another: no damagingEntity (their damage sensors ignore hits from our
 *  family), scaled up so a clash of titans actually ends, and the victim learns who hit it */
export function rivalHurt(target, amount, attacker) {
  const b = liveBosses().find((x) => x.e.id === target.id);
  if (!b) return false;
  const ok = !!safe(() => target.applyDamage(amount * 3.0, { cause: EntityDamageCause.entityAttack }));
  if (ok && attacker) safe(() => b.onRivalHit?.(attacker, amount));
  return ok;
}
export function centerOf(e) {
  const h = safe(() => e.getHeadLocation());
  const l = e.location;
  if (!h) return V(l.x, l.y + 0.9, l.z);
  return V(l.x, (l.y + h.y) / 2, l.z);
}
export function shake(dim, center, radius, intensity, secs) {
  for (const p of safe(() => dim.getPlayers({ location: center, maxDistance: radius })) ?? []) {
    const d = dist(p.location, center);
    const k = clamp(intensity * (1 - d / radius) + 0.05, 0.05, 1.0);
    safe(() => p.runCommand(`camerashake add @s ${k.toFixed(2)} ${secs.toFixed(1)} positional`));
  }
}
export function wearingFullSet(p) {
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  if (!eq) return false;
  const slots = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet];
  return slots.every((s, i) => safe(() => eq.getEquipment(s)?.typeId) === ARMOR[i]);
}
export function heldItem(p) {
  return safe(() => p.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand));
}
/** consume one of the held item (survival / adventure) */
export function consumeHeld(p, typeId) {
  if (safe(() => p.getGameMode()) === GameMode.Creative) return true;
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  const it = safe(() => eq?.getEquipment(EquipmentSlot.Mainhand));
  if (!it || it.typeId !== typeId) return false;
  if (it.amount > 1) { it.amount -= 1; safe(() => eq.setEquipment(EquipmentSlot.Mainhand, it)); }
  else safe(() => eq.setEquipment(EquipmentSlot.Mainhand, undefined));
  return true;
}
export function dimOf(id) {
  return safe(() => world.getDimension(id));
}
export function titleAll(dim, center, r, title, subtitle, stay = 60) {
  for (const p of safe(() => dim.getPlayers({ location: center, maxDistance: r })) ?? []) {
    safe(() => p.onScreenDisplay.setTitle(title, { subtitle, fadeInDuration: 8, stayDuration: stay, fadeOutDuration: 18 }));
  }
}
export function later(fn, ticks) {
  return system.runTimeout(() => { try { fn(); } catch (_) { } }, ticks);
}
/** generic damage from an add-on source (weapons, pets) */
export function strike(target, amount, attacker, cause = EntityDamageCause.entityAttack) {
  if (!valid(target)) return false;
  return !!safe(() => target.applyDamage(amount, attacker && valid(attacker) ? { cause, damagingEntity: attacker } : { cause }));
}
