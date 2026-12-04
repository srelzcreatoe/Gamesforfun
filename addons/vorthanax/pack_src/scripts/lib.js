// Shared constants and helpers for every Vorthanax module.
import { world, system, MolangVariableMap, EntityDamageCause, EquipmentSlot, GameMode, Difficulty } from "@minecraft/server";

export const NS = "vorthanax";
export const RIFT = `${NS}:shattered_rift`;
export const ABYSS = `${NS}:ember_abyss`;
export const PART = `${NS}:hitbox`;
export const DIMS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end", RIFT, ABYSS];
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
  riftThrone: { dim: RIFT, struct: "rift_throne", origin: { x: -32, y: 64, z: 228 }, spot: { x: 0.5, y: 91, z: 268.5 },
    altar: { x: 0, y: 92, z: 260 } },
  abyssArrival: { dim: ABYSS, struct: "abyss_arrival", origin: { x: -22, y: 58, z: -22 }, spot: { x: 0.5, y: 81, z: 3.5 } },
  abyssCaldera: { dim: ABYSS, struct: "abyss_caldera", origin: { x: -32, y: 61, z: -272 }, spot: { x: 0.5, y: 86, z: -232.5 },
    altar: { x: 0, y: 86, z: -240 } },
  colossusPit: { dim: ABYSS, struct: "abyss_colossus_pit", origin: { x: 208, y: 58, z: -32 }, spot: { x: 240.5, y: 81, z: 12.5 },
    altar: { x: 240, y: 81, z: 0 } },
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
/** living things a boss may hurt around a point (never its own parts, pets or tamed hydras) */
export function victims(dim, loc, r, exclude = OURS) {
  const list = safe(() => dim.getEntities({ location: loc, maxDistance: r, excludeFamilies: exclude, excludeTypes: SKIP_TYPES })) ?? [];
  return list.filter((e) => {
    if (e.typeId === "minecraft:player") return isTargetablePlayer(e);
    return !!safe(() => e.getComponent("minecraft:health"));
  });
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
