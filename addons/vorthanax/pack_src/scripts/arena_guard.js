// Arena guard: a boss arena belongs to its boss. Any other mob that spawns, wanders or is loaded inside one of the
// five arenas (the Throne, the Caldera, the Colossus Pit, the Leviathan Reef, Ground Zero) is cleared away with a
// puff of dust: on spawn (world.afterEvents.entitySpawn) and by a sweep every two seconds while a player is near.
// Never touched: players, every Vorthanax entity (bosses, their hitbox parts, crystals, corpses, pet hydras) except
// the hostile realm mobs (family vtx_realm_hostile), which are cleared like any other mob,
// item / xp / projectile / vehicle entities, the realm folk (vtx_npc:*, vtx_resident, vtx_guard), tamed or
// player-ridden animals, and summons a boss tags with tagSummon(). An arena is the whole column over the
// structure's footprint. registerArena() adds more.
import { world, system } from "@minecraft/server";
import { NS, SITES, SKIP_TYPES, safe, valid, particle } from "./lib.js";
import { STRUCTS } from "./realm_data.js";
import { STRUCTS2 } from "./realm2_data.js";

const SIZES = { ...STRUCTS, ...STRUCTS2 };
/** @type {{ name: string, dim: string, boss: string[], x0: number, z0: number, x1: number, z1: number }[]} */
const ARENAS = [];

/** an arena: every column from `from` to `to` (inclusive x / z) in `dim`; `boss` may stay (plus its summons) */
export function registerArena({ name, dim, boss, from, to }) {
  const A = { name, dim, boss: [].concat(boss ?? []), x0: Math.min(from.x, to.x), z0: Math.min(from.z, to.z),
    x1: Math.max(from.x, to.x), z1: Math.max(from.z, to.z) };
  ARENAS.push(A);
  return A;
}
/** an arena made of one landmark (or the tiles of one), sized from the structure files */
function siteArena(name, site, boss) {
  const tiles = site.tiles ?? [[site.struct, site.origin]];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [struct, o] of tiles) {
    const s = SIZES[struct] ?? [64, 64, 64];
    x0 = Math.min(x0, o.x); z0 = Math.min(z0, o.z);
    x1 = Math.max(x1, o.x + s[0] - 1); z1 = Math.max(z1, o.z + s[2] - 1);
  }
  return registerArena({ name, dim: site.dim, boss, from: { x: x0, z: z0 }, to: { x: x1, z: z1 } });
}
siteArena("Throne of Vorthanax", SITES.riftThrone, `${NS}:ender_hydra`);
siteArena("Caldera", SITES.abyssCaldera, `${NS}:pyrathrax`);
siteArena("Colossus Pit", SITES.colossusPit, `${NS}:titan`);
siteArena("Leviathan Reef", SITES.reefArena, `${NS}:cinderwake`);
siteArena("Ground Zero", SITES.groundZero, `${NS}:skarnox`);

export function arenas() { return ARENAS.slice(); }
/** the arena a spot lies in (or undefined) */
export function arenaAt(dimId, loc) {
  const x = Math.floor(loc.x), z = Math.floor(loc.z);
  return ARENAS.find((A) => A.dim === dimId && x >= A.x0 && x <= A.x1 && z >= A.z0 && z <= A.z1);
}
export function inArena(dimId, loc) { return !!arenaAt(dimId, loc); }
/** a boss marks the vanilla mobs it calls up so its own arena keeps them */
export function tagSummon(e, bossTypeId) {
  safe(() => e.addTag("vtx_summon"));
  if (bossTypeId) safe(() => e.addTag(`vtx_summon:${bossTypeId}`));
}

// things that are not mobs at all
const NON_MOBS = new Set([...SKIP_TYPES, ...[
  "item", "xp_orb", "xp_bottle", "arrow", "thrown_trident", "snowball", "egg", "ender_pearl", "eye_of_ender_signal",
  "fireball", "small_fireball", "dragon_fireball", "wither_skull", "wither_skull_dangerous", "splash_potion",
  "lingering_potion", "fishing_hook", "llama_spit", "shulker_bullet", "wind_charge_projectile",
  "breeze_wind_charge_projectile", "fireworks_rocket", "ender_crystal", "evocation_fang", "area_effect_cloud",
  "lightning_bolt", "tnt", "tnt_minecart", "falling_block", "boat", "chest_boat", "minecart", "chest_minecart",
  "hopper_minecart", "command_block_minecart", "armor_stand", "painting", "leash_knot", "npc", "agent",
  "tripod_camera", "player",
].map((n) => `minecraft:${n}`)]);
const KEEP_TAGS = ["vtx_summon", "vtx_resident", "vtx_guard", "vtxpet"];
// Hostile realm mobs: Vorthanax entities that carry the family vtx_realm_hostile (the realms' own wandering
// monsters) are the one kind of our entity an arena does not keep. Bosses, hitbox parts, crystals, corpses and pets
// never carry that family, so they stay exactly as before.
const realmHostile = (e) => !!safe(() => e.matches({ families: ["vtx_realm_hostile"] }));

/** may this entity stay in arena A? */
export function belongs(e, A) {
  const t = safe(() => e.typeId);
  if (!t || NON_MOBS.has(t) || A.boss.includes(t)) return true;
  if (t.startsWith(`${NS}:`) && !realmHostile(e)) return true;      // hostile realm mobs fall through to the checks below
  const tags = safe(() => e.getTags()) ?? [];
  if (tags.some((g) => KEEP_TAGS.includes(g) || g.startsWith("vtx_npc:") || g.startsWith("vtx_summon:"))) return true;
  if (safe(() => e.getComponent("minecraft:tameable")?.isTamed)) return true;
  if (safe(() => e.getComponent("minecraft:tamemount")?.isTamed)) return true;
  const riders = safe(() => e.getComponent("minecraft:rideable")?.getRiders()) ?? [];
  if (riders.some((r) => safe(() => r.typeId) === "minecraft:player")) return true;
  if (!safe(() => e.getComponent("minecraft:health"))) return true;   // not a living thing
  return false;
}

let evicted = 0;
export function evictedCount() { return evicted; }
function check(e) {
  if (!valid(e)) return false;
  const dimId = safe(() => e.dimension.id);
  const loc = safe(() => e.location);
  if (!dimId || !loc) return false;
  const A = arenaAt(dimId, loc);
  if (!A || belongs(e, A)) return false;
  particle(e.dimension, `${NS}:gear_puff`, { x: loc.x, y: loc.y + 0.8, z: loc.z });
  if (safe(() => { e.remove(); return true; })) { evicted++; return true; }
  return false;
}

world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  if (!valid(e)) return;
  // quick reject before deferring: our own entities and non-mobs never leave
  const t = safe(() => e.typeId);
  if (!t || NON_MOBS.has(t) || (t.startsWith(`${NS}:`) && !realmHostile(e))) return;
  system.run(() => check(e));   // a tick later: the spawner has tagged its summon by then
});

function sweep() {
  const near = new Map();
  for (const p of world.getAllPlayers()) {
    if (!valid(p)) continue;
    const d = p.dimension.id;
    if (!near.has(d)) near.set(d, []);
    near.get(d).push(p.location);
  }
  for (const A of ARENAS) {
    const ls = near.get(A.dim);
    if (!ls) continue;
    const cx = (A.x0 + A.x1 + 1) / 2, cz = (A.z0 + A.z1 + 1) / 2;
    const r = Math.hypot(A.x1 - A.x0 + 1, A.z1 - A.z0 + 1) / 2;
    if (!ls.some((l) => Math.hypot(l.x - cx, l.z - cz) < r + 160)) continue;
    const dim = safe(() => world.getDimension(A.dim));
    if (!dim) continue;
    // one query per arena, centred on it at the players' height band
    const ys = ls.map((l) => l.y);
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const reach = r + 64 + (Math.max(...ys) - Math.min(...ys)) / 2;
    for (const e of safe(() => dim.getEntities({ location: { x: cx, y: cy, z: cz }, maxDistance: reach })) ?? []) check(e);
  }
}
world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { sweep(); } catch (_) { } }, 40);
});
