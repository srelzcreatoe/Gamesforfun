// PET HYDRA - hatch the egg Vorthanax leaves behind, raise it, ride it, fire its lasers and fly
// between saved Rift Waypoints. Stable APIs only (@minecraft/server 2.11.0, @minecraft/server-ui 2.0.0).
// HATCHLINGS - every boss leaves an egg: registerHatchling({...}) adds a kind of pet (its entity, egg block,
// stages, ride style and ability); hatching, growth, the Bond Horn menu, follow / stay / call, riding, the
// auto-ability against foes and the never-hurt-friends guard below then work for it too (see hatchlings.js).
import {
  world,
  system,
  ItemStack,
  EquipmentSlot,
  EntityDamageCause,
  InputButton,
  ButtonState,
  InputPermissionCategory,
} from "@minecraft/server";
import { ActionFormData, ModalFormData, FormCancelationReason } from "@minecraft/server-ui";
import {
  NS, RIFT, ABYSS, DIMS, SKIP_TYPES, V, add, sub, mul, hlen, dist, clamp, rand, wrapDeg, dirFromYaw, localToWorld,
  lerpV, safe, valid, particle, sound, beam, groundBelow, strike, consumeHeld, rotY,
} from "./lib.js";
import { PET_ANCHORS, PET_SCALE } from "./pet_data.js";

// ---------------------------------------------------------------- constants
export const PET = `${NS}:pet_hydra`;
const HORN = `${NS}:bond_horn`;
const COMPASS = `${NS}:rift_compass`;
const FRUIT = `${NS}:riftfruit`;
const SCALE_ITEM = `${NS}:hydra_scale`;
const P_GROWTH = `${NS}:growth`;
const P_VARIANT = `${NS}:variant`;
const P_MODE = `${NS}:mode`;
const P_ACT = `${NS}:action`;
const MODE = { FLY: 0, HOVER: 1, GROUND: 2, WALK: 3, DIVE: 4, GLIDE: 5 };
const ACT = { NONE: 0, ROAR: 1, BREATH_C: 3, BEAM: 5, BITE: 6 };
const JUVENILE = 0.35;               // growth where the hatchling becomes a young hydra
const ADULT_TICKS = 48000;           // two in-game days of being loaded
const REVIVE_MS = 120000;            // a fallen pet can be called back after 2 minutes
const MAX_WP = 12;
const UI = "vtxui";                  // title marker: the resource pack restyles forms that carry it
const ICON = (n) => `textures/ui/${NS}/icon_${n}`;
const STAGES = ["Hatchling", "Young Hydra", "Adult Hydra"];
const STAGE_EVENTS = ["to_baby", "to_juvenile", "to_adult"];
const BOSS_TYPES = [`${NS}:ender_hydra`, `${NS}:ember_hydra`];
const PROTECTED_FAMILIES = ["player", "vorthanax_pet", "villager", "wandering_trader", "irongolem", "inanimate"];
const FOLK_TAGS = ["vtx_resident", "vtxpet"];        // realm residents + bonded pets (realm NPCs carry vtx_npc:<id>)
const FOE_FAMILIES = ["monster", "vorthanax", "vorthanax_part", "kaiju", "titan"];
const DIM_NAMES = {
  "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "The End",
  [RIFT]: "Shattered Rift", [ABYSS]: "Ember Abyss",
};
const dimName = (id) => DIM_NAMES[id] ?? id.replace(/^.*:/, "");

const scaleOf = (g, kind = undefined) => (kind && kind.key !== HYDRA_KEY ? kind.scale[0] + kind.scale[1] * clamp(g, 0, 1)
  : PET_SCALE.base + PET_SCALE.growth * clamp(g, 0, 1));
const stageOf = (g) => (g >= 0.999 ? 2 : g >= JUVENILE ? 1 : 0);
const sleep = (ticks) => new Promise((res) => system.runTimeout(() => res(undefined), ticks));

// ---------------------------------------------------------------- small entity helpers
function prop(e, name, dflt) {
  const v = safe(() => e.getProperty(name));
  return v === undefined ? dflt : v;
}
function setProp(e, name, v) {
  if (prop(e, name, undefined) !== v) safe(() => e.setProperty(name, v));
}
const growthOf = (pet) => /** @type {number} */ (prop(pet, P_GROWTH, 0));
const variantOf = (pet) => /** @type {number} */ (prop(pet, P_VARIANT, 0));
const uidOf = (pet) => /** @type {string|undefined} */ (safe(() => pet.getDynamicProperty("vtxp:uid")));
function ownerId(pet) {
  return safe(() => pet.getComponent("minecraft:tameable")?.tamedToPlayerId)
    ?? /** @type {string|undefined} */ (safe(() => pet.getDynamicProperty("vtxp:owner")));
}
function riderOf(pet) {
  return safe(() => pet.getComponent("minecraft:rideable")?.getRiders()[0]);
}
const actionEnd = new Map(); // pet id -> tick
function setAction(pet, a, ticks) {
  setProp(pet, P_ACT, a);
  actionEnd.set(pet.id, system.currentTick + ticks);
}
function fx(pet, k) {
  const kind = kindOf(pet);
  if (kind.key !== HYDRA_KEY && kind.fx[k]) return kind.fx[k];
  const ember = variantOf(pet) === 1;
  return `${NS}:` + ({
    beam: ember ? "beam_ember" : "beam_void", core: ember ? "beam_ember_core" : "beam_core",
    flame: ember ? "hell_flame" : "void_flame", spark: ember ? "hell_ember" : "void_spark",
    burst: ember ? "hell_burst" : "void_burst_small", rift: ember ? "ember_rift" : "rift",
  })[k];
}
function chirp(pet, loud = 1) {
  const g = growthOf(pet);
  const at = pet.location;
  const S = kindOf(pet).sounds;
  if (g >= 0.999) sound(pet.dimension, S.growl, at, 1.2 * loud, rand(0.9, 1.05));
  else sound(pet.dimension, S.chirp, at, 0.9 * loud, 1.5 - 0.6 * g + rand(-0.05, 0.05));
}
function msg(p, text) { safe(() => p.sendMessage(text)); }
function bar(p, text) { safe(() => p.onScreenDisplay.setActionBar(text)); }

// ---------------------------------------------------------------- hatchling kinds (the registry)
/**
 * One kind of pet. registerHatchling() fills in the defaults, so a boss needs only:
 *   registerHatchling({ key: "<boss>", type: `${NS}:pet_<boss>`, egg: `${NS}:<boss>_egg`,
 *     name: "<Boss> Pup", noun: "<Boss>", tameItem: `${NS}:<boss>_scale`, scale: [0.5, 1.1],
 *     ride: "walk", ability: { name: "Skull Spit", cooldown: 60, range: 14, use(pet, ctx) { ...; return true; } } });
 * ride: "walk", "swim" (fast in water), "fly" (hovers: flies where the rider looks, jump rises, looking down sinks;
 * the hydra's own flight is the one with the lasers and rift travel) or "none"; a "fly" entity drops its gravity
 * while mounted (its mounted / dismounted events swap a no-gravity physics group in and out). immune: effect ids (that
 * are also damage causes, like "wither") that never touch the pet or its rider.
 * The entity needs the pet events (vorthanax:to_baby/to_juvenile/to_adult, on_tame, mounted, dismounted, stay,
 * follow), the int properties vorthanax:growth (float) / mode / action, minecraft:tameable, a rideable adult group
 * and the family "vorthanax_pet"; the egg block needs the vorthanax:crack state and the vorthanax:hydra_egg
 * custom component. ability.use(pet, ctx) gets ctx = { target?, at, dir, rider?, power, kind } and returns true
 * when it fired; pet.js handles the cooldown, the foe picking and the "never hurt a friend" guard.
 * @typedef {{ key: string, type: string, egg?: string, variant: number, name: string, noun: string, color: string,
 *   stages: string[], icon: string, ride: string, scale: number[], tameItem: string, tameName: string,
 *   acts: { roar: number, bite: number, ability?: number },
 *   fx: { spark: string, burst: string, rift: string }, sounds: { chirp: string, growl: string, egg?: string },
 *   walkSpeed: number, swimSpeed: number, flySpeed: number, fireBite: boolean, adultTicks: number, parent: string,
 *   immune: string[], modes: { idle: number, walk: number, swim?: number, fly?: number },
 *   hatchTitle: string, hatchMessage: string, blurb: string,
 *   ability?: { name: string, cooldown: number, range: number, use: (pet: any, ctx: any) => boolean, about?: string, length?: number },
 *   tick?: (pet: any, kind: any) => void, onHatch?: (pet: any, dim: any, at: any) => void,
 *   eggFx?: (dim: any, at: any, crack: number) => void }} HatchKind
 */
const HYDRA_KEY = "vorthanax";
/** @type {Map<string, HatchKind>} */
const KINDS = new Map();
/** @type {Map<string, HatchKind>} */
const BY_TYPE = new Map();
/** egg block -> kind + variant @type {Record<string, { key: string, v: number }>} */
const EGGS = {};

/** add (or replace) a kind of hatchling; returns the filled-in kind */
export function registerHatchling(def) {
  if (!def || !def.key || !def.type) throw new Error("registerHatchling needs at least { key, type }");
  const noun = def.noun ?? def.name ?? "companion";
  /** @type {HatchKind} */
  const k = {
    variant: 0, name: noun, color: "§d", stages: ["Hatchling", `Young ${noun}`, `Adult ${noun}`], icon: "egg",
    ride: "walk", scale: [0.5, 1], tameItem: SCALE_ITEM, tameName: "its scales", parent: noun,
    acts: { roar: 1, bite: 3, ability: 2 }, modes: { idle: 0, walk: 1, swim: 2 },
    walkSpeed: 0.3, swimSpeed: 0.4, flySpeed: 0.5, fireBite: false, adultTicks: ADULT_TICKS, immune: [],
    hatchTitle: `§l${noun.toUpperCase()} HATCHLING`, blurb: "",
    hatchMessage: `§l» Your ${noun} hatched!§r Feed it §dRiftfruit§r or ${def.tameName ?? "its scales"} to help it grow.`,
    ...def,
    noun,
    fx: { spark: `${NS}:void_spark`, burst: `${NS}:void_burst_small`, rift: `${NS}:rift`, ...(def.fx ?? {}) },
    sounds: { chirp: `${NS}.pet_chirp`, growl: `${NS}.pet_growl`, ...(def.sounds ?? {}) },
  };
  const old = KINDS.get(k.key);
  if (old) BY_TYPE.delete(old.type);
  KINDS.set(k.key, k);
  BY_TYPE.set(k.type, k);
  if (k.egg) EGGS[k.egg] = { key: k.key, v: k.variant };
  return k;
}
/** every registered kind (read-only view for the codex, sims and future bosses) */
export function hatchlingKinds() { return [...KINDS.values()]; }
export function hatchlingKind(key) { return KINDS.get(key); }
export const isPetType = (typeId) => BY_TYPE.has(typeId);
/** @returns {HatchKind} */
function kindOf(pet) { return BY_TYPE.get(safe(() => pet.typeId) ?? "") ?? KINDS.get(HYDRA_KEY); }
/** @returns {HatchKind|undefined} */
function recKind(r) { return KINDS.get(r?.t ?? HYDRA_KEY); }
const isHydra = (kind) => kind.key === HYDRA_KEY;
const petName = (r, kind) => r?.n || (isHydra(kind) ? (r?.v ? "Cinder Hydra" : "Void Hydra") : kind.name);

// the Void Hydra: Vorthanax's hatchling (rides through the air, maw lasers, rift travel)
registerHatchling({
  key: HYDRA_KEY, type: PET, egg: `${NS}:hydra_egg`, name: "Void Hydra", noun: "Hydra", parent: "Vorthanax",
  color: "§5", stages: STAGES, icon: "egg", ride: "fly", scale: [PET_SCALE.base, PET_SCALE.growth],
  tameItem: SCALE_ITEM, tameName: "§5Hydra Scales", acts: { roar: ACT.ROAR, bite: ACT.BITE },
  modes: { idle: MODE.GROUND, walk: MODE.WALK }, hatchTitle: "§5§lA HYDRA HATCHLING",
  hatchMessage: "§d§l» Your hydra hatched!§r§d Feed it §5Riftfruit§d or §5Hydra Scales§d to help it grow, "
    + "and keep it close: it becomes a young hydra, then an adult you can ride.\n§7Use the §dBond Horn§7 to call it, "
    + "make it stay, and later to fly between §5Rift Waypoints§7.",
  blurb: "Flies, fires its three maw lasers and carries you between Rift Waypoints.",
});
// the old Cinder Egg hatched an ember hydra; hatchlings.js hands the egg to the Pyrathrax hatchling (old ember
// hydras keep their variant through their record)
EGGS[`${NS}:cinder_egg`] = { key: HYDRA_KEY, v: 1 };

// ---------------------------------------------------------------- who is a friend, who is a foe
/** never hurt by a pet: players, villagers + realm folk, golems, other pets, anything tamed */
export function isFriend(e) {
  if (!e) return true;
  const t = safe(() => e.typeId) ?? "";
  if (t === "minecraft:player" || BY_TYPE.has(t) || SKIP_TYPES.includes(t)) return true;
  if (PROTECTED_FAMILIES.some((f) => safe(() => e.matches({ families: [f] })) === true)) {
    return safe(() => e.matches({ families: ["vorthanax_part"] })) !== true;   // boss hitboxes are fair game
  }
  const tags = safe(() => e.getTags()) ?? [];
  if (tags.some((g) => FOLK_TAGS.includes(g) || g.startsWith("vtx_npc"))) return true;
  if (safe(() => e.getComponent("minecraft:tameable")?.isTamed)) return true;
  return false;
}
export function isHostile(e) {
  return BOSS_TYPES.includes(safe(() => e.typeId) ?? "") || FOE_FAMILIES.some((f) => safe(() => e.matches({ families: [f] })) === true);
}

// ---------------------------------------------------------------- records (who owns which hydra)
// player dynamic property "vtxp:pets": { uid: { t, g, v, gr, n, hp, st, d, x, y, z } }; "vtxp:active": uid
// (t = the kind's key; records from before the hatchlings have none and are hydras, v = 1 an ember hydra)
// world dynamic property "vtxp:g:<uid>": generation (a re-summoned hydra makes older copies dissolve)
function records(p) {
  const raw = safe(() => p.getDynamicProperty("vtxp:pets"));
  if (typeof raw !== "string") return {};
  return safe(() => JSON.parse(raw)) ?? {};
}
function saveRecords(p, recs) { safe(() => p.setDynamicProperty("vtxp:pets", JSON.stringify(recs))); }
function activeUid(p) {
  const recs = records(p);
  let uid = /** @type {string|undefined} */ (safe(() => p.getDynamicProperty("vtxp:active")));
  if (!uid || !recs[uid]) uid = Object.keys(recs)[0];
  return uid;
}
function worldGen(uid) {
  const g = safe(() => world.getDynamicProperty(`vtxp:g:${uid}`));
  return typeof g === "number" ? g : 0;
}
function snapshot(pet, prev = {}) {
  const hc = safe(() => pet.getComponent("minecraft:health"));
  const l = pet.location;
  return {
    ...prev, t: kindOf(pet).key, g: worldGen(uidOf(pet)), v: variantOf(pet), gr: Math.round(growthOf(pet) * 1000) / 1000,
    n: safe(() => pet.nameTag) || prev.n || "", hp: hc ? Math.ceil(hc.currentValue) : prev.hp, mx: hc ? hc.effectiveMax : prev.mx,
    st: !!safe(() => pet.getDynamicProperty("vtxp:stay")), d: pet.dimension.id,
    x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z),
  };
}
function newUid() {
  return Date.now().toString(36) + Math.floor(Math.random() * 1e8).toString(36);
}
/** ties a hydra to a player: tags, ids, record, active bond */
function bond(player, pet, makeActive = true) {
  let uid = uidOf(pet);
  if (!uid) {
    uid = newUid();
    safe(() => pet.setDynamicProperty("vtxp:uid", uid));
  }
  const gen = worldGen(uid);
  safe(() => world.setDynamicProperty(`vtxp:g:${uid}`, gen));
  safe(() => pet.setDynamicProperty("vtxp:gen", gen));
  safe(() => pet.setDynamicProperty("vtxp:owner", player.id));
  safe(() => pet.addTag("vtxpet"));
  safe(() => pet.addTag(`vtxp:${uid}`));
  const recs = records(player);
  recs[uid] = snapshot(pet, recs[uid]);
  saveRecords(player, recs);
  if (makeActive) safe(() => player.setDynamicProperty("vtxp:active", uid));
  return uid;
}
/** the loaded body of a bonded pet (any kind), in any dimension */
export function findPet(uid) {
  if (!uid) return undefined;
  const gen = worldGen(uid);
  for (const d of DIMS) {
    const dim = safe(() => world.getDimension(d));
    if (!dim) continue;
    for (const e of safe(() => dim.getEntities({ tags: [`vtxp:${uid}`] })) ?? []) {
      if (valid(e) && BY_TYPE.has(e.typeId) && safe(() => e.getDynamicProperty("vtxp:gen")) === gen) return e;
    }
  }
  return undefined;
}
/** every loaded pet of every kind in a dimension (optionally near a point) */
function petsIn(dim, location, maxDistance) {
  const out = [];
  for (const type of BY_TYPE.keys()) {
    const q = location ? { type, location, maxDistance } : { type };
    for (const e of safe(() => dim.getEntities(q)) ?? []) if (valid(e)) out.push(e);
  }
  return out;
}

// ---------------------------------------------------------------- growth
function syncStage(pet, announce = true) {
  const kind = kindOf(pet);
  const s = stageOf(growthOf(pet));
  const old = safe(() => pet.getDynamicProperty("vtxp:stage"));
  if (old === s) return;
  safe(() => pet.triggerEvent(`${NS}:${STAGE_EVENTS[s]}`));
  safe(() => pet.setDynamicProperty("vtxp:stage", s));
  if (!announce || typeof old !== "number" || s <= old) return;
  // it grew up
  setAction(pet, kind.acts.roar, 64);
  chirp(pet, 2);
  particle(pet.dimension, fx(pet, "rift"), add(pet.location, V(0, 2 + 2 * s, 0)));
  for (let i = 0; i < 4; i++) particle(pet.dimension, `${NS}:summon_pillar`, add(pet.location, V(rand(-1, 1), 0, rand(-1, 1))));
  const owner = safe(() => world.getEntity(ownerId(pet) ?? ""));
  if (owner && owner.typeId === "minecraft:player") {
    const name = safe(() => pet.nameTag) || `Your ${kind.noun.toLowerCase()}`;
    const carry = kind.ride === "none" ? `${name} is fully grown!` : `${name} can now carry you. Right-click it to ride!`;
    safe(() => owner.onScreenDisplay.setTitle(s === 2 ? `${kind.color === "§d" ? "§5" : kind.color}§lFULLY GROWN` : "§d§lIT GREW!", {
      subtitle: s === 2 ? `§d${carry}` : `§d${name} is a ${kind.stages[s]} now`,
      fadeInDuration: 8, stayDuration: 60, fadeOutDuration: 16,
    }));
  }
}
export function grow(pet, amount) {
  const g = growthOf(pet);
  if (g >= 1) return false;
  safe(() => pet.setProperty(P_GROWTH, Math.min(1, g + amount)));
  syncStage(pet);
  return true;
}

// ---------------------------------------------------------------- the egg (block custom component)
function eggCrack(block) {
  return /** @type {number} */ (safe(() => block.permutation.getState(`${NS}:crack`)) ?? 0);
}
/** the kind an egg block hatches (and the hydra variant) */
function eggKind(typeId) {
  const e = EGGS[typeId];
  const kind = e && KINDS.get(e.key);
  return kind ? { kind, v: e.v } : undefined;
}
function eggTick(block, dim) {
  const ek = eggKind(block.typeId);
  if (!ek) return;
  const { kind, v } = ek;
  const hydra = isHydra(kind);
  const ember = hydra && v === 1;
  const c = add(block.location, V(0.5, 0.5, 0.5));
  const near = (safe(() => dim.getPlayers({ location: c, maxDistance: 8 })) ?? []).filter((p) => valid(p));
  particle(dim, hydra ? (ember ? `${NS}:hell_ember` : `${NS}:void_spark`) : kind.fx.spark, add(c, V(0, 0.4, 0)));
  if (!near.length) return;
  const k = eggCrack(block);
  if (k < 3) {
    const perm = /** @type {any} */ (block.permutation);
    safe(() => block.setPermutation(perm.withState(`${NS}:crack`, k + 1)));
    sound(dim, `${NS}.egg_crack`, c, 1.0, 1.1 - k * 0.1);
    if (kind.sounds.egg) sound(dim, kind.sounds.egg, c, 0.8, 1.0 + k * 0.08);
    for (let i = 0; i < 3; i++) particle(dim, hydra ? (ember ? `${NS}:hell_burst` : `${NS}:void_burst_small`) : kind.fx.burst, c);
    safe(() => kind.eggFx?.(dim, c, k + 1));
    const col = hydra ? "§5" : kind.color;
    for (const p of near) bar(p, `§d§oThe egg trembles... ${`${col}▮`.repeat(k + 1)}${"§8▮".repeat(2 - k)}`);
    return;
  }
  hatch(block, dim, near, kind, v);
}
function hatch(block, dim, near, kind, variant) {
  const hydra = isHydra(kind);
  const at = add(block.location, V(0.5, 0, 0.5));
  safe(() => block.setType("minecraft:air"));
  const pet = safe(() => dim.spawnEntity(kind.type, at));
  if (!pet) return;
  if (hydra) {
    safe(() => pet.setProperty(P_VARIANT, variant));
    if (variant === 1) safe(() => pet.triggerEvent(`${NS}:set_ember`));
  }
  safe(() => pet.setDynamicProperty("vtxp:stage", 0));
  const owner = near.sort((a, b) => dist(a.location, at) - dist(b.location, at))[0];
  if (owner) {
    safe(() => pet.getComponent("minecraft:tameable")?.tame(owner));
    safe(() => pet.triggerEvent(`${NS}:on_tame`));
    bond(owner, pet);
    if (!hasItem(owner, HORN)) safe(() => owner.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack(HORN, 1)));
  }
  sound(dim, `${NS}.egg_hatch`, at, 1.4, 1.0);
  const burst = hydra ? (variant ? `${NS}:hell_burst` : `${NS}:void_burst_small`) : kind.fx.burst;
  for (let i = 0; i < 5; i++) particle(dim, burst, add(at, V(0, 0.5, 0)));
  particle(dim, hydra ? (variant ? `${NS}:ember_rift` : `${NS}:rift`) : kind.fx.rift, add(at, V(0, 3, 0)));
  safe(() => kind.onHatch?.(pet, dim, at));
  system.runTimeout(() => { if (valid(pet)) { setAction(pet, kind.acts.roar, 64); chirp(pet, 1.5); } }, 10);
  const title = hydra && variant ? "§6§lA CINDER HATCHLING" : kind.hatchTitle;
  for (const p of near) {
    safe(() => p.onScreenDisplay.setTitle(title, {
      subtitle: "§dIt chirps at you... it is yours now", fadeInDuration: 8, stayDuration: 50, fadeOutDuration: 16,
    }));
  }
  if (owner) msg(owner, kind.hatchMessage);
}
function eggTouch(block, player) {
  if (!player || !eggKind(block.typeId)) return;
  const k = eggCrack(block);
  bar(player, k === 0 ? "§d§oThe egg is warm. Stay near it and it will hatch..." : `§d§oSomething inside is breaking out... (${k}/3)`);
  sound(block.dimension, `${NS}.pet_chirp`, add(block.location, V(0.5, 0.5, 0.5)), 0.4, 1.8);
}

/** solid, dry, open ground near a point (a boss may die over lava or the sea) */
function dryGround(dim, at) {
  for (const r of [0, 3, 6, 9, 12, 15]) {
    for (let k = 0; k < (r ? 8 : 1); k++) {
      const p = add(at, rotY(V(0, 0, r), k * 45));
      const g = groundBelow(dim, add(p, V(0, 6, 0)), 40);
      if (!g || g.liquid) continue;
      const spot = V(Math.floor(p.x), g.y, Math.floor(p.z));
      if (safe(() => dim.getBlock(spot)?.isAir)) return spot;
    }
  }
  return undefined;
}
/**
 * a defeated boss leaves its egg: the egg block on dry ground near `at`, or the egg item (beside the nearest
 * player when there is no ground, e.g. out at sea) - the same rules the Vorthanax and Pyrathrax eggs follow.
 * `egg` is an egg block id or a hatchling key. Returns "block", "item" or undefined.
 */
export function dropHatchEgg(dim, at, egg) {
  const kind = KINDS.get(egg);
  const id = kind?.egg ?? egg;
  const k = eggKind(id)?.kind;
  const spot = dryGround(dim, at);
  let how;
  if (spot && safe(() => { dim.getBlock(spot).setType(id); return true; })) {
    how = "block";
    const c = V(spot.x + 0.5, spot.y + 0.5, spot.z + 0.5);
    for (let i = 0; i < 3; i++) particle(dim, k ? k.fx.burst : `${NS}:void_burst_small`, c);
    particle(dim, `${NS}:summon_pillar`, c);
    sound(dim, `${NS}.egg_hatch`, c, 4, 0.6);
  } else {
    const players = (safe(() => dim.getPlayers({ location: at, maxDistance: 96 })) ?? [])
      .sort((a, b) => dist(a.location, at) - dist(b.location, at));
    const drop = players[0] ? add(players[0].location, V(0, 0.5, 0)) : add(at, V(0, 2, 0));
    if (safe(() => dim.spawnItem(new ItemStack(id, 1), drop))) how = "item";
  }
  const name = k ? (isHydra(k) ? "Hydra Egg" : `${k.parent} egg`) : "egg";
  for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 96 })) ?? []) {
    msg(p, how === "item" ? `${k?.color ?? "§d"}§oThe ${name} lands beside you... place it and stay near it to hatch it.`
      : `${k?.color ?? "§d"}§oThe ${name} rests where the battle ended... stay near it and it will hatch.`);
  }
  return how;
}

system.beforeEvents.startup.subscribe((ev) => {
  ev.blockComponentRegistry.registerCustomComponent(`${NS}:hydra_egg`, {
    onTick: (e) => { try { eggTick(e.block, e.dimension); } catch (_) { } },
    onPlayerInteract: (e) => { try { eggTouch(e.block, e.player); } catch (_) { } },
  });
});

// ---------------------------------------------------------------- inventory helpers
function hasItem(p, typeId) {
  const inv = safe(() => p.getComponent("minecraft:inventory")?.container);
  if (!inv) return false;
  for (let i = 0; i < inv.size; i++) if (safe(() => inv.getItem(i)?.typeId) === typeId) return true;
  return false;
}
function held(p) {
  return safe(() => p.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand));
}
function locked(p) {
  // boss cut-scenes switch the movement permission off
  return safe(() => p.inputPermissions.isPermissionCategoryEnabled(InputPermissionCategory.Movement)) === false;
}

// ---------------------------------------------------------------- riding
/** @typedef {{ key: string, pet: any, rider: any, vel: any, yaw: number, air: boolean, t: number, beam: number,
 *   cool: number, cruise: number, stuck: number, last: any, travel?: any, kind: HatchKind, hop: number }} Ride */
/** @type {Map<string, Ride>} */
const riding = new Map();   // uid -> ride state
const pendingTravel = new Map(); // player id -> waypoint (travel starts as soon as they are seated)

function rideOf(player) {
  for (const R of riding.values()) if (R.rider && R.rider.id === player.id) return R;
  return undefined;
}
function startRide(pet, rider) {
  if (rider.typeId !== "minecraft:player") { safe(() => pet.getComponent("minecraft:rideable")?.ejectRider(rider)); return; }
  const kind = kindOf(pet);
  if (ownerId(pet) !== rider.id || kind.ride === "none") {
    safe(() => pet.getComponent("minecraft:rideable")?.ejectRider(rider));
    bar(rider, `§cThis ${kind.noun.toLowerCase()} only lets its bonded rider on its back.`);
    chirp(pet, 1.2);
    return;
  }
  const uid = uidOf(pet) ?? bond(rider, pet);
  safe(() => pet.triggerEvent(`${NS}:mounted`));
  safe(() => pet.setDynamicProperty("vtxp:ridden", true));
  /** @type {Ride} */
  const R = {
    key: uid, pet, rider, vel: V(0, 0, 0), yaw: safe(() => pet.getRotation().y) ?? 0, air: !safe(() => pet.isOnGround),
    t: 0, beam: 0, cool: 0, cruise: 0, stuck: 0, last: pet.location, kind, hop: 0,
  };
  riding.set(uid, R);
  safe(() => rider.setDynamicProperty("vtxp:active", uid));
  chirp(pet, 1.3);
  if (!isHydra(kind)) {
    R.air = false;
    const tip = `vtxp:tip_${kind.key}`;
    if (!safe(() => rider.getDynamicProperty(tip))) {
      safe(() => rider.setDynamicProperty(tip, true));
      msg(rider, `${kind.color}§l» Riding your ${kind.noun}§r\n`
        + (kind.ride === "fly" ? "§7• §fMove§7 to fly where you look, §fjump§7 to rise, look down to sink\n§7• Let go to hover in place"
          : "§7• §fMove§7 to walk where you look, §fjump§7 to leap")
        + (kind.ride === "swim" ? "\n§7• In water it §fswims fast§7 where you look: look down to dive, jump to rise" : "")
        + (kind.ability ? `\n§7• Use the §dBond Horn§7 for its §f${kind.ability.name}§7 (aim with your view)` : "")
        + "\n§7• Sneak to climb off");
    }
  } else if (!safe(() => rider.getDynamicProperty("vtxp:tip"))) {
    safe(() => rider.setDynamicProperty("vtxp:tip", true));
    msg(rider, "§d§l» Riding your hydra§r\n§7• §dJump§7 to take off and climb, §dmove§7 to fly where you look (look down to dive)\n"
      + "§7• Stop moving to hover, glide down near the ground to land\n§7• Use the §dBond Horn§7 to fire its maw lasers, "
      + "the §5Rift Compass§7 to travel to a waypoint\n§7• Sneak to climb off (you get slow falling)");
  }
  const wp = pendingTravel.get(rider.id);
  if (wp) { pendingTravel.delete(rider.id); beginTravel(R, wp); }
}
function endRide(R) {
  riding.delete(R.key);
  const { pet, rider } = R;
  if (valid(pet)) {
    safe(() => pet.triggerEvent(`${NS}:dismounted`));
    safe(() => pet.setDynamicProperty("vtxp:ridden", false));
    if (safe(() => pet.getDynamicProperty("vtxp:stay"))) safe(() => pet.triggerEvent(`${NS}:stay`));
    safe(() => pet.clearVelocity());
    if (R.kind && !isHydra(R.kind)) setProp(pet, P_MODE, R.kind.modes.idle);
    else setProp(pet, P_MODE, safe(() => pet.isOnGround) ? MODE.GROUND : MODE.HOVER);
  }
  if (valid(rider) && R.air) safe(() => rider.addEffect("slow_falling", 160, { amplifier: 0, showParticles: false }));
}
function moveInput(rider) {
  const mv = safe(() => rider.inputInfo.getMovementVector()) ?? { x: 0, y: 0 };
  const jump = safe(() => rider.inputInfo.getButtonState(InputButton.Jump)) === ButtonState.Pressed;
  return { fwd: mv.y, side: mv.x, jump };
}
function rideTick(R) {
  const { pet } = R;
  if (!valid(pet)) { riding.delete(R.key); return; }
  if (R.travel) { travelTick(R); return; }
  const rider = R.rider;
  const seated = valid(rider) && riderOf(pet)?.id === rider.id;
  if (!seated) { endRide(R); return; }
  R.t++;
  if (R.cool > 0) R.cool--;
  const dim = pet.dimension;
  const s = scaleOf(growthOf(pet));
  const inp = locked(rider) ? { fwd: 0, side: 0, jump: false } : moveInput(rider);
  const view = safe(() => rider.getViewDirection()) ?? dirFromYaw(R.yaw);
  const ry = safe(() => rider.getRotation().y) ?? R.yaw;
  R.yaw = wrapDeg(R.yaw + clamp(wrapDeg(ry - R.yaw), -9, 9));
  if (R.kind && !isHydra(R.kind)) {
    if (R.kind.ride === "fly") hoverRideTick(R, inp, view); else groundRideTick(R, inp, view);
    if (R.kind.immune.length) { clearEffects(pet, R.kind.immune); clearEffects(rider, R.kind.immune); }
    return;
  }
  const fwd = dirFromYaw(R.yaw);
  const left = V(fwd.z, 0, -fwd.x);
  let want;
  if (!R.air) {
    want = add(mul(fwd, inp.fwd * 0.34), mul(left, inp.side * 0.18));
    want = V(want.x, -0.5, want.z);
    // walked into a step: hop it
    const moved = hlen(sub(pet.location, R.last));
    if (hlen(want) > 0.2 && moved < 0.05) R.stuck++; else R.stuck = 0;
    if (R.stuck > 3) { want = V(want.x, 0.55, want.z); R.stuck = 0; }
    if (inp.jump) {
      R.air = true;
      want = V(want.x, 0.95, want.z);
      sound(dim, `${NS}.wing_boost`, pet.location, 1.0, 1.0);
      for (let i = 0; i < 3; i++) particle(dim, `${NS}:dust`, add(pet.location, V(rand(-2, 2), 0.2, rand(-2, 2))));
    }
  } else {
    let sp = 0;
    if (inp.fwd > 0.1) sp = inp.fwd * (0.72 + 0.6 * Math.max(0, -view.y));      // diving gains speed
    else if (inp.fwd < -0.1) sp = inp.fwd * 0.25;
    want = mul(inp.fwd < -0.1 ? fwd : view, sp);
    want = add(want, mul(left, inp.side * 0.32));
    if (inp.jump) want = V(want.x, Math.max(want.y, 0.55), want.z);
    else if (Math.abs(inp.fwd) < 0.1) want = V(want.x, Math.sin(R.t / 12) * 0.03 - 0.012, want.z);   // hover bob
    const top = safe(() => dim.heightRange.max) ?? 320;
    if (pet.location.y > top - 8 && want.y > 0) want = V(want.x, 0, want.z);
    const g = groundBelow(dim, pet.location, 4);
    const above = g ? pet.location.y - g.y : 99;
    if (above < 0.4 && !inp.jump && want.y <= 0.05) {
      R.air = false;
      sound(dim, `${NS}.wing_flap`, pet.location, 1.0, 0.8);
      for (let i = 0; i < 4; i++) particle(dim, `${NS}:dust`, add(pet.location, V(rand(-2.5, 2.5), 0.2, rand(-2.5, 2.5))));
    }
  }
  R.last = pet.location;
  R.vel = lerpV(R.vel, want, R.air ? 0.14 : 0.4);
  safe(() => pet.clearVelocity());
  safe(() => pet.applyImpulse(R.vel));
  safe(() => pet.setRotation({ x: 0, y: R.yaw }));
  // animation mode
  const hs = hlen(R.vel);
  let mode;
  if (!R.air) mode = hs > 0.04 ? MODE.WALK : MODE.GROUND;
  else if (R.vel.y < -0.5 && hs > 0.45) mode = MODE.DIVE;
  else if (hs > 0.42) {
    R.cruise = !inp.jump && Math.abs(R.vel.y) < 0.25 ? R.cruise + 1 : 0;
    mode = R.cruise > 40 ? MODE.GLIDE : MODE.FLY;
  } else { R.cruise = 0; mode = MODE.HOVER; }
  setProp(pet, P_MODE, mode);
  if (R.air && hs > 0.6 && R.t % 30 === 0) sound(dim, `${NS}.glide_wind`, pet.location, 0.8, 1.0);
  if (R.beam > 0) beamTick(R, s);
}

/** in water? (the property where the API has it, else the block at its feet) */
export function inWater(e) {
  const w = safe(() => e.isInWater);
  if (typeof w === "boolean") return w;
  const id = safe(() => e.dimension.getBlock(e.location)?.typeId) ?? "";
  return id === "minecraft:water" || id === "minecraft:flowing_water";
}
/** walking / swimming mounts: walk where the rider looks, jump to leap; swimmers swim fast through water */
function groundRideTick(R, inp, view) {
  const { pet, kind } = R;
  const water = inWater(pet);
  const swim = water && kind.ride === "swim";
  const fwd = dirFromYaw(R.yaw);
  const left = V(fwd.z, 0, -fwd.x);
  let want;
  if (swim) {
    const sp = inp.fwd > 0.1 ? inp.fwd * kind.swimSpeed : inp.fwd * 0.15;
    want = add(mul(inp.fwd > 0.1 ? view : fwd, sp), mul(left, inp.side * 0.2));
    if (inp.jump) want = V(want.x, Math.max(want.y, 0.3), want.z);
    else if (Math.abs(inp.fwd) < 0.1) want = V(want.x, Math.sin(R.t / 10) * 0.02, want.z);
    R.air = false;
  } else {
    const sp = water ? kind.walkSpeed * 0.6 : kind.walkSpeed;
    want = add(mul(fwd, inp.fwd * sp), mul(left, inp.side * sp * 0.5));
    want = V(want.x, water ? 0.08 : -0.5, want.z);     // non-swimmers paddle at the surface
    const moved = hlen(sub(pet.location, R.last));
    if (hlen(want) > 0.12 && moved < 0.03) R.stuck++; else R.stuck = 0;
    if (R.stuck > 3) { R.hop = 4; R.stuck = 0; }       // walked into a step: hop it
    const ground = safe(() => pet.isOnGround) ?? true;
    if (inp.jump && R.hop <= 0 && (ground || water)) {
      R.hop = 7;
      sound(pet.dimension, kind.sounds.chirp, pet.location, 0.6, 1.2);
      for (let i = 0; i < 2; i++) particle(pet.dimension, `${NS}:dust`, add(pet.location, V(rand(-1, 1), 0.2, rand(-1, 1))));
    }
    if (R.hop > 0) want = V(want.x, 0.5, want.z);
  }
  R.last = pet.location;
  R.vel = lerpV(R.vel, want, swim ? 0.25 : 0.45);
  if (R.hop > 0 && !swim) { R.hop--; R.vel = V(R.vel.x, 0.42, R.vel.z); }          // a leap lifts at once
  else if (!swim && !water && R.vel.y < -0.3) R.vel = V(R.vel.x, -0.3, R.vel.z);
  safe(() => pet.clearVelocity());
  safe(() => pet.applyImpulse(R.vel));
  safe(() => pet.setRotation({ x: 0, y: R.yaw }));
  const hs = hlen(R.vel);
  if (swim && kind.modes.swim !== undefined) {
    setProp(pet, P_MODE, kind.modes.swim);
    if (hs > 0.3 && R.t % 3 === 0) particle(pet.dimension, `${NS}:cw_bubbles`, add(pet.location, mul(fwd, -1)));
  } else setProp(pet, P_MODE, hs > 0.04 ? kind.modes.walk : kind.modes.idle);
}

const HOVER_MIN = 0.45;            // blocks a hovering mount keeps between itself and the ground
/** hovering mounts (a "fly" kind other than the hydra - the Wither Lord's pup): it flies where the rider looks, jump
 *  rises, looking down sinks, letting go holds it hovering in place; it never settles on the ground */
function hoverRideTick(R, inp, view) {
  const { pet, kind } = R;
  const dim = pet.dimension;
  const sp = kind.flySpeed;
  const fwd = dirFromYaw(R.yaw);
  const left = V(fwd.z, 0, -fwd.x);
  let want = V(0, 0, 0);
  if (inp.fwd > 0.1) want = mul(view, inp.fwd * sp);                     // look up to climb, down to dive
  else if (inp.fwd < -0.1) want = mul(fwd, inp.fwd * sp * 0.4);          // back off slowly
  want = add(want, mul(left, inp.side * sp * 0.5));
  if (inp.jump) want = V(want.x, Math.max(want.y, sp * 0.7), want.z);   // rise
  else if (Math.abs(inp.fwd) < 0.1) want = V(want.x, view.y < -0.6 ? -sp * 0.6 : Math.sin(R.t / 12) * 0.03, want.z);
  const g = groundBelow(dim, pet.location, 8);
  const above = g ? pet.location.y - g.y : 99;
  if (above < HOVER_MIN && want.y < 0.1) want = V(want.x, Math.min(0.25, (HOVER_MIN - above) * 0.6 + 0.02), want.z);
  const top = safe(() => dim.heightRange.max) ?? 320;
  if (pet.location.y > top - 8 && want.y > 0) want = V(want.x, 0, want.z);
  R.air = above > 2;                                                     // (climbing off up there: slow falling)
  R.last = pet.location;
  R.vel = lerpV(R.vel, want, 0.22);
  // ease down onto the hover floor: never sink more than half the room left above it in one tick
  if (R.vel.y < 0 && g) R.vel = V(R.vel.x, Math.max(R.vel.y, -Math.max(0, above - HOVER_MIN) * 0.5), R.vel.z);
  safe(() => pet.clearVelocity());
  safe(() => pet.applyImpulse(R.vel));
  safe(() => pet.setRotation({ x: 0, y: R.yaw }));
  setProp(pet, P_MODE, kind.modes.fly ?? kind.modes.walk);
  if (hlen(R.vel) > 0.3 && R.t % 3 === 0) particle(dim, fx(pet, "spark"), pet.location);
}
/** a kind's immunities: the effects never stay on the pet (or its rider) */
function clearEffects(e, ids) {
  for (const id of ids) if (safe(() => e.getEffect(id))) safe(() => e.removeEffect(id));
}

// ---------------------------------------------------------------- abilities (hatchlings)
const abilityReady = new Map();   // pet id -> tick
/** what the rider is aiming at: the first thing that may be hit, else the block or a point ahead */
function riderAim(rider, pet, range) {
  const eye = safe(() => rider.getHeadLocation()) ?? add(rider.location, V(0, 1.6, 0));
  const dir = safe(() => rider.getViewDirection()) ?? dirFromYaw(safe(() => rider.getRotation().y) ?? 0);
  let reach = range;
  let target;
  const bh = safe(() => rider.getBlockFromViewDirection({ maxDistance: range, includeLiquidBlocks: false, includePassableBlocks: false }));
  if (bh) reach = Math.min(reach, dist(eye, add(bh.block.location, bh.faceLocation ?? V(0.5, 1, 0.5))));
  const hits = (safe(() => rider.getEntitiesFromViewDirection({ maxDistance: range })) ?? []).slice().sort((a, b) => a.distance - b.distance);
  for (const hit of hits) {
    if (hit.distance > reach) break;
    if (!hit.entity || hit.entity.id === pet.id || hit.entity.id === rider.id) continue;
    if (!isFriend(hit.entity)) { target = hit.entity; reach = hit.distance; break; }
  }
  return { target, at: target ? add(target.location, V(0, 0.8, 0)) : add(eye, mul(dir, reach)), dir };
}
/** fire a pet's ability (ridden: aimed by the rider; else at `target`); false while recharging */
export function useAbility(pet, target = undefined, rider = undefined) {
  const kind = kindOf(pet);
  const A = kind.ability;
  if (!A || !valid(pet)) return false;
  const now = system.currentTick;
  if ((abilityReady.get(pet.id) ?? 0) > now) {
    if (rider) bar(rider, `§7The ${A.name} is still recharging...`);
    return false;
  }
  const g = growthOf(pet);
  let ctx;
  if (rider) ctx = riderAim(rider, pet, A.range * 1.5);
  else {
    if (!valid(target)) return false;
    const at = add(target.location, V(0, 0.8, 0));
    const from = add(pet.location, V(0, scaleOf(g, kind) * 0.6, 0));
    const d = sub(at, from);
    const L = Math.max(0.01, Math.sqrt(d.x * d.x + d.y * d.y + d.z * d.z));
    ctx = { target, at, dir: mul(d, 1 / L) };
  }
  const fired = !!safe(() => A.use(pet, { ...ctx, rider, power: 0.35 + 0.65 * g, kind, growth: g }));
  if (fired) {
    abilityReady.set(pet.id, now + Math.round(A.cooldown * (rider ? 0.75 : 1)));
    if (kind.acts.ability !== undefined) setAction(pet, kind.acts.ability, Math.max(8, A.length ?? 30));
  }
  return fired;
}
/** a pet's foe: whoever hurt it or its owner, whatever its owner hit, else the nearest monster in reach */
const foes = new Map();           // pet id or owner id -> { e, until }
function markFoe(id, e) {
  if (!valid(e) || isFriend(e)) return;
  foes.set(id, { e, until: system.currentTick + 300 });
}
function foeOf(pet, kind) {
  const range = kind.ability?.range ?? 12;
  for (const id of [pet.id, ownerId(pet) ?? ""]) {
    const f = foes.get(id);
    if (!f) continue;
    if (system.currentTick > f.until || !valid(f.e) || isFriend(f.e)) { foes.delete(id); continue; }
    if (f.e.dimension.id === pet.dimension.id && dist(f.e.location, pet.location) <= range * 1.4) return f.e;
  }
  let best;
  let bd = range;
  for (const e of safe(() => pet.dimension.getEntities({ location: pet.location, maxDistance: range, families: ["monster"],
    excludeTypes: SKIP_TYPES })) ?? []) {
    if (!valid(e) || isFriend(e)) continue;
    const d = dist(e.location, pet.location);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
world.afterEvents.entityHurt?.subscribe?.((ev) => {
  const hurt = ev.hurtEntity;
  const src = ev.damageSource?.damagingEntity;
  if (!src || !valid(src) || !valid(hurt) || src.id === hurt.id) return;
  const ht = safe(() => hurt.typeId);
  const st = safe(() => src.typeId);
  if (BY_TYPE.has(ht)) markFoe(hurt.id, src);                 // someone hurt a pet
  else if (ht === "minecraft:player") markFoe(hurt.id, src);  // ... or its owner
  else if (st === "minecraft:player") markFoe(src.id, hurt);  // the owner picked a fight
});
// the guard: a pet never hurts its owner, a player, a villager or realm folk, another pet or anything tamed
world.beforeEvents?.entityHurt?.subscribe?.((ev) => {
  const src = ev.damageSource?.damagingEntity;
  if (!src || !BY_TYPE.has(safe(() => src.typeId) ?? "")) return;
  if (isFriend(ev.hurtEntity)) ev.cancel = true;
});
// a kind's immunities (the Wither Lord's pup: wither) shield the pet and whoever rides it
world.beforeEvents?.entityHurt?.subscribe?.((ev) => {
  const cause = ev.damageSource?.cause;
  if (!cause) return;
  const t = safe(() => ev.hurtEntity.typeId) ?? "";
  const kind = BY_TYPE.get(t) ?? (t === "minecraft:player" ? rideOf(ev.hurtEntity)?.kind : undefined);
  if (kind && kind.immune.includes(cause)) ev.cancel = true;
});

// ---------------------------------------------------------------- maw lasers
function fireLasers(R) {
  if (R.travel) return;
  if (R.cool > 0) { bar(R.rider, "§7The maws are still recharging..."); return; }
  R.beam = 22;
  R.cool = 46;
  setAction(R.pet, ACT.BEAM, 26);
  sound(R.pet.dimension, `${NS}.beam_charge`, R.pet.location, 1.2, 1.25);
}
function mouths(R, s) {
  const set = PET_ANCHORS[R.air ? "beam_hover" : "beam_ground"];
  return [0, 1, 2].map((i) => add(R.pet.location, localToWorld(set[i].map((v) => v * s), R.yaw)));
}
function canZap(e, R) {
  if (!valid(e) || e.id === R.pet.id || e.id === R.rider.id) return false;
  if (SKIP_TYPES.includes(e.typeId)) return false;
  if (PROTECTED_FAMILIES.some((f) => safe(() => e.matches({ families: [f] })))) {
    return safe(() => e.matches({ families: ["vorthanax_part"] })) === true;   // boss hitboxes are fair game
  }
  if (safe(() => e.getComponent("minecraft:tameable")?.isTamed)) return false;
  return !!safe(() => e.getComponent("minecraft:health")) || safe(() => e.matches({ families: ["vorthanax_part"] })) === true;
}
function isFoe(e) {
  return BOSS_TYPES.includes(e.typeId)
    || ["monster", "vorthanax", "vorthanax_part", "kaiju", "titan"].some((f) => safe(() => e.matches({ families: [f] })));
}
function beamTick(R, s) {
  const k = 22 - R.beam--;
  const { pet, rider } = R;
  const dim = pet.dimension;
  const M = mouths(R, s);
  if (k < 5) {                       // charge: the three maws glow
    if (k % 2 === 0) for (const m of M) particle(dim, fx(pet, "spark"), m);
    return;
  }
  const eye = safe(() => rider.getHeadLocation()) ?? add(rider.location, V(0, 1.6, 0));
  const dir = safe(() => rider.getViewDirection()) ?? dirFromYaw(R.yaw);
  let reach = 64;
  let target;
  const bh = safe(() => rider.getBlockFromViewDirection({ maxDistance: 64, includeLiquidBlocks: false, includePassableBlocks: false }));
  if (bh) reach = Math.min(reach, dist(eye, add(bh.block.location, bh.faceLocation)));
  for (const hit of safe(() => rider.getEntitiesFromViewDirection({ maxDistance: 64 })) ?? []) {
    if (hit.distance > reach) break;
    if (!hit.entity || hit.entity.id === pet.id || hit.entity.id === rider.id) continue;
    if (canZap(hit.entity, R)) { target = hit.entity; reach = hit.distance; }
    break;
  }
  const aim = add(eye, mul(dir, reach));
  const w = 0.55 * s;
  for (const m of M) {
    beam(dim, fx(pet, "beam"), m, aim, w);
    beam(dim, fx(pet, "core"), m, aim, w * 0.4);
  }
  if (k % 3 === 0) particle(dim, fx(pet, "burst"), aim);
  if (k % 10 === 5) sound(dim, `${NS}.beam_loop`, aim, 1.0, 1.3);
  if (k % 4 !== 1) return;
  const dmg = 4 + 10 * growthOf(pet);
  if (target) {
    strike(target, dmg, rider, EntityDamageCause.magic);
    if (variantOf(pet) === 1) safe(() => target.setOnFire(3, true));
  }
  for (const e of safe(() => dim.getEntities({ location: aim, maxDistance: 2.5 + s, excludeFamilies: ["vorthanax_pet", "player"], excludeTypes: SKIP_TYPES })) ?? []) {
    if (target && e.id === target.id) continue;
    if (isFoe(e) && canZap(e, R)) strike(e, dmg * 0.5, rider, EntityDamageCause.magic);
  }
}

// ---------------------------------------------------------------- waypoint travel (Shapescape-style rift flight)
function beginTravel(R, wp) {
  if (R.travel) return;
  R.travel = { wp, t: 0, moved: false };
  bar(R.rider, `§dOpening a rift to §l${wp.n}§r§d...`);
}
function travelTick(R) {
  const T = R.travel;
  const { rider } = R;
  T.t++;
  if (!valid(rider)) { R.travel = undefined; endRide(R); return; }
  const pet = R.pet;
  if (T.t <= 36) {                                   // climb, the sky tears open ahead
    if (!valid(pet)) { R.travel = undefined; riding.delete(R.key); return; }
    const dim = pet.dimension;
    const fwd = dirFromYaw(R.yaw);
    R.vel = lerpV(R.vel, add(mul(fwd, 0.45), V(0, 0.55, 0)), 0.15);
    safe(() => pet.clearVelocity());
    safe(() => pet.applyImpulse(R.vel));
    safe(() => pet.setRotation({ x: 0, y: R.yaw }));
    setProp(pet, P_MODE, MODE.FLY);
    const s = scaleOf(growthOf(pet));
    if (T.t === 1) { sound(dim, `${NS}.gateway_open`, pet.location, 2.0, 1.0); setAction(pet, ACT.ROAR, 40); chirp(pet, 2); }
    if (T.t % 6 === 0) particle(dim, fx(pet, "rift"), add(pet.location, add(mul(fwd, 10 * s), V(0, 3 * s, 0))));
    if (T.t % 3 === 0) particle(dim, fx(pet, "spark"), add(pet.location, V(rand(-3, 3), rand(2, 6), rand(-3, 3))));
    if (T.t === 24) {
      const col = variantOf(pet) === 1 ? { red: 1, green: 0.45, blue: 0.12 } : { red: 0.55, green: 0.2, blue: 0.85 };
      safe(() => rider.camera.fade({ fadeTime: { fadeInTime: 0.5, holdTime: 1.4, fadeOutTime: 1.0 }, fadeColor: col }));
    }
    return;
  }
  if (T.t === 37) {                                  // the screen is dark: jump
    const destDim = safe(() => world.getDimension(T.wp.d));
    if (!destDim) { R.travel = undefined; bar(rider, "§cThat waypoint's realm cannot be reached."); return; }
    const range = safe(() => destDim.heightRange) ?? { min: -64, max: 320 };
    const lift = T.wp.d === "minecraft:nether" ? 1 : 10;
    T.dest = V(T.wp.x + 0.5, clamp(T.wp.y + lift, range.min + 2, range.max - 6), T.wp.z + 0.5);
    T.destDim = destDim;
    T.uid = R.key;
    safe(() => pet.getComponent("minecraft:rideable")?.ejectRiders());
    safe(() => rider.teleport(T.dest, { dimension: destDim, rotation: { x: 10, y: R.yaw } }));
    safe(() => rider.addEffect("slow_falling", 240, { amplifier: 0, showParticles: false }));
    safe(() => rider.addEffect("resistance", 120, { amplifier: 4, showParticles: false }));
    return;
  }
  if (!T.moved) {                                    // bring the hydra once the destination chunk is ready
    const ready = !!safe(() => T.destDim.isChunkLoaded(T.dest));
    if (!ready && T.t < 140) return;
    const body = valid(pet) ? pet : findPet(T.uid);
    if (!body) { R.travel = undefined; riding.delete(R.key); bar(rider, "§7Your hydra lost the rift... call it with the Bond Horn."); return; }
    const spot = add(rider.location, V(0, -4.5, 0));
    safe(() => body.teleport(spot, { dimension: T.destDim, rotation: { x: 0, y: R.yaw } }));
    T.moved = true;
    T.movedAt = T.t;
    return;
  }
  // re-seat the rider
  if (!valid(R.pet) || R.pet.dimension.id !== T.destDim.id) {
    const again = (safe(() => T.destDim.getEntities({ tags: [`vtxp:${T.uid}`] })) ?? []).find((e) => BY_TYPE.has(e.typeId));
    if (again) R.pet = again;
  }
  const body = R.pet;
  if (valid(body) && T.t % 2 === 0) {
    const ok = safe(() => body.getComponent("minecraft:rideable")?.addRider(rider));
    if (ok || riderOf(body)?.id === rider.id) {
      R.travel = undefined;
      R.air = true;
      R.vel = V(0, 0, 0);
      R.rider = rider;
      safe(() => body.triggerEvent(`${NS}:mounted`));
      particle(T.destDim, fx(body, "rift"), add(body.location, V(0, 8, 0)));
      sound(T.destDim, `${NS}.gateway_open`, body.location, 1.6, 1.2);
      chirp(body, 2);
      safe(() => rider.removeEffect("resistance"));
      safe(() => rider.onScreenDisplay.setTitle(`§d§l${T.wp.n}`, {
        subtitle: `§7${dimName(T.wp.d)}`, fadeInDuration: 6, stayDuration: 40, fadeOutDuration: 14,
      }));
      return;
    }
  }
  if (T.t - T.movedAt > 80) {
    R.travel = undefined;
    riding.delete(R.key);
    if (valid(body)) { safe(() => body.triggerEvent(`${NS}:dismounted`)); safe(() => body.setDynamicProperty("vtxp:ridden", false)); }
    bar(rider, "§7Your hydra landed nearby.");
  }
}

// ---------------------------------------------------------------- calling, staying, re-summoning
function spotNear(player) {
  const v = safe(() => player.getViewDirection()) ?? V(0, 0, 1);
  const back = mul(V(-v.x, 0, -v.z), 3 / (hlen(v) || 1));
  return add(player.location, V(back.x, 0.2, back.z));
}
function callPet(player, uid) {
  const recs = records(player);
  const rec = recs[uid];
  if (!rec) return;
  const kind = recKind(rec);
  if (!kind) { bar(player, "§7That companion cannot answer here."); return; }
  const noun = kind.noun.toLowerCase();
  const dead = safe(() => world.getDynamicProperty(`vtxp:dead:${uid}`));
  if (typeof dead === "number" && Date.now() - dead < REVIVE_MS) {
    const left = Math.ceil((REVIVE_MS - (Date.now() - dead)) / 1000);
    bar(player, `§7Your ${noun} is still healing in the rift... ${left}s`);
    return;
  }
  const dim = player.dimension;
  const spot = spotNear(player);
  let pet = findPet(uid);
  if (pet && riding.has(uid)) return;
  if (pet) {
    safe(() => pet.teleport(spot, { dimension: dim }));
  } else {
    // its body is unloaded or gone: it tears through the rift (any copy left behind dissolves when it loads)
    const gen = worldGen(uid) + 1;
    safe(() => world.setDynamicProperty(`vtxp:g:${uid}`, gen));
    pet = safe(() => dim.spawnEntity(kind.type, spot));
    if (!pet) return;
    if (isHydra(kind)) {
      safe(() => pet.setProperty(P_VARIANT, rec.v ?? 0));
      if (rec.v === 1) safe(() => pet.triggerEvent(`${NS}:set_ember`));
    }
    safe(() => pet.setProperty(P_GROWTH, clamp(rec.gr ?? 0, 0, 1)));
    safe(() => pet.getComponent("minecraft:tameable")?.tame(player));
    safe(() => pet.triggerEvent(`${NS}:on_tame`));
    safe(() => pet.setDynamicProperty("vtxp:uid", uid));
    if (rec.n) safe(() => { pet.nameTag = rec.n; });
    bond(player, pet);
    syncStage(pet, false);
    const revived = typeof dead === "number";
    system.runTimeout(() => {
      const hc = safe(() => pet.getComponent("minecraft:health"));
      if (hc && rec.hp && !revived) safe(() => hc.setCurrentValue(clamp(rec.hp, 1, hc.effectiveMax)));
      if (hc && revived) safe(() => hc.setCurrentValue(Math.ceil(hc.effectiveMax / 2)));
    }, 2);
    safe(() => world.setDynamicProperty(`vtxp:dead:${uid}`, undefined));
  }
  safe(() => pet.setDynamicProperty("vtxp:stay", false));
  safe(() => pet.triggerEvent(`${NS}:follow`));
  particle(dim, fx(pet, "rift"), add(spot, V(0, 4, 0)));
  for (let i = 0; i < 3; i++) particle(dim, fx(pet, "burst"), add(spot, V(0, 1, 0)));
  sound(dim, `${NS}.gateway_open`, spot, 1.0, 1.3);
  system.runTimeout(() => { if (valid(pet)) chirp(pet, 1.5); }, 6);
}
function toggleStay(player, uid) {
  const pet = findPet(uid);
  const noun = (recKind(records(player)[uid]) ?? KINDS.get(HYDRA_KEY)).noun.toLowerCase();
  if (!pet) { bar(player, `§7Your ${noun} is too far away to hear you. Call it first.`); return; }
  const stay = !safe(() => pet.getDynamicProperty("vtxp:stay"));
  safe(() => pet.setDynamicProperty("vtxp:stay", stay));
  safe(() => pet.triggerEvent(stay ? `${NS}:stay` : `${NS}:follow`));
  chirp(pet);
  bar(player, stay ? `§dYour ${noun} settles down and waits here.` : `§dYour ${noun} follows you again.`);
  const recs = records(player);
  if (recs[uid]) { recs[uid].st = stay; saveRecords(player, recs); }
}
function mountPet(player, uid) {
  let pet = findPet(uid);
  if (!pet || pet.dimension.id !== player.dimension.id || dist(pet.location, player.location) > 24) {
    callPet(player, uid);
    pet = findPet(uid);
  }
  if (!pet) return false;
  if (kindOf(pet).ride === "none") { bar(player, "§7It cannot carry a rider."); return false; }
  if (stageOf(growthOf(pet)) < 2) { bar(player, "§7It is too young to carry you yet."); return false; }
  return !!safe(() => pet.getComponent("minecraft:rideable")?.addRider(player));
}
function travelTo(player, wp) {
  const R = rideOf(player);
  if (R && R.kind && !isHydra(R.kind)) { bar(player, `§7Only a hydra can carry you through the rift.`); return; }
  if (R) {
    if (R.pet.dimension.id === wp.d && dist(R.pet.location, V(wp.x, wp.y, wp.z)) < 24) { bar(player, "§7You are already there."); return; }
    beginTravel(R, wp);
    return;
  }
  const uid = activeUid(player);
  const pet = findPet(uid);
  if (!pet || stageOf(growthOf(pet)) < 2 || !isHydra(kindOf(pet))) {
    bar(player, "§7Only a fully grown hydra can carry you through the rift.");
    return;
  }
  pendingTravel.set(player.id, wp);
  if (!mountPet(player, uid)) { pendingTravel.delete(player.id); bar(player, "§7Your hydra could not reach you."); }
}

// ---------------------------------------------------------------- waypoints
function waypoints(p) {
  const raw = safe(() => p.getDynamicProperty("vtxp:wps"));
  const list = typeof raw === "string" ? safe(() => JSON.parse(raw)) : undefined;
  return Array.isArray(list) ? list : [];
}
function saveWaypoints(p, list) { safe(() => p.setDynamicProperty("vtxp:wps", JSON.stringify(list.slice(0, MAX_WP)))); }
const clean = (s, max = 24) => String(s ?? "").replace(/§./g, "").replace(/[\n\r]/g, " ").trim().slice(0, max);

// ---------------------------------------------------------------- forms
async function show(player, form) {
  for (let i = 0; i < 4; i++) {
    const r = await form.show(player);
    if (r.canceled && r.cancelationReason === FormCancelationReason.UserBusy) { await sleep(8); continue; }
    return r;
  }
  return undefined;
}
function growthBar(g) {
  const n = Math.round(g * 12);
  return `§d${"|".repeat(n)}§8${"|".repeat(12 - n)}§r §f${Math.floor(g * 100)}%`;
}
function statusText(player, uid) {
  const recs = records(player);
  const pet = findPet(uid);
  if (pet) { recs[uid] = snapshot(pet, recs[uid]); saveRecords(player, recs); }
  const r = recs[uid];
  const kind = recKind(r) ?? KINDS.get(HYDRA_KEY);
  const hydra = isHydra(kind);
  const g = r.gr ?? 0;
  const st = stageOf(g);
  const dead = safe(() => world.getDynamicProperty(`vtxp:dead:${uid}`));
  const lines = [
    `§d§l${petName(r, kind)}§r  §7${kind.stages[st]}${hydra && r.v ? " §6(Ember)" : ""}`,
    `§dGrowth  ${growthBar(g)}`,
  ];
  if (st < 2) lines.push(`§7Fully grown in about §f${Math.ceil(((1 - g) * kind.adultTicks) / 1200)}§7 min (Riftfruit and ${hydra ? "Hydra Scales" : kind.tameName}§7 help)`);
  if (kind.ability) lines.push(`§7Ability: ${kind.color}${kind.ability.name}§7${kind.ability.about ? ` - ${kind.ability.about}` : ""}`);
  if (typeof dead === "number") lines.push("§cHealing in the rift§7 - call it again soon");
  else lines.push(`§cHealth  §f${r.hp ?? "?"} / ${r.mx ?? "?"}`);
  lines.push(`§7${pet ? "Near" : "Last seen"}: §f${dimName(r.d ?? "minecraft:overworld")} ${r.x ?? 0}, ${r.y ?? 0}, ${r.z ?? 0}`);
  lines.push(`§7Mood: §f${r.st ? "waiting where you left it" : "following you"}`);
  return lines.join("\n");
}
export async function bondMenu(player) {
  const recs = records(player);
  const uid = activeUid(player);
  const kind = (uid && recKind(recs[uid])) || KINDS.get(HYDRA_KEY);
  const noun = kind.noun;
  const f = new ActionFormData().title(`${UI}§l${noun} Bond`);
  const acts = [];
  const opt = (label, icon, fn) => { f.button(label, ICON(icon)); acts.push(fn); };
  if (!uid) {
    f.body("§7You have no hydra yet.\n\n§dDefeat Vorthanax§7 and stay close to the egg it leaves behind. "
      + "It hatches into a hydra that is bonded to you.\n\n§7Every boss you defeat leaves an egg of its own: "
      + "§6Pyrathrax§7, §6Gorgauth§7, §bCinderwake§7 and §aSkarnox§7 hatchlings grow up beside you too."
      + "\n\n§7Wild hatchlings can be tamed with their parent's scales (a §5Hydra Scale§7 for a hydra).");
    opt("§lRift Waypoints§r\n§7Save the places you want to return to", "travel", () => waypointMenu(player));
    opt("§lClose", "back", () => { });
  } else {
    const r = recs[uid];
    f.body(statusText(player, uid));
    opt(`§lCall your ${noun}§r\n§7It tears through the rift to you`, isHydra(kind) ? "call" : kind.icon, () => callPet(player, uid));
    if (stageOf(records(player)[uid]?.gr ?? 0) >= 2 && kind.ride !== "none") opt("§lRide§r\n§7Climb onto the saddle", "mount", () => mountPet(player, uid));
    opt("§lRift Waypoints§r\n§7Save places and fly between them", "travel", () => waypointMenu(player));
    opt(r.st ? "§lFollow me§r\n§7Stop waiting" : "§lStay here§r\n§7Wait at this spot", r.st ? "follow" : "stay", () => toggleStay(player, uid));
    opt("§lRename§r\n§7Give it a name", "rename", () => renameMenu(player, uid));
    if (Object.keys(recs).length > 1) opt("§lSwitch Companion§r\n§7Pick which one the horn calls", "egg", () => switchMenu(player));
  }
  const res = await show(player, f);
  if (!res || res.canceled || res.selection === undefined) return;
  acts[res.selection]?.();
}
async function waypointMenu(player) {
  const wps = waypoints(player);
  const R = rideOf(player);
  const f = new ActionFormData().title(`${UI}§lRift Waypoints`);
  f.body(`§7Saved: §f${wps.length}/${MAX_WP}\n`
    + (R ? "§dPick a destination: your hydra opens a rift and carries you there." : "§7Riding a fully grown hydra lets you fly to any of these, even in other realms."));
  const acts = [];
  const opt = (label, icon, fn) => { f.button(label, ICON(icon)); acts.push(fn); };
  if (wps.length < MAX_WP) opt("§lSave this place§r\n§7Mark where you stand", "save", () => saveMenu(player));
  for (const wp of wps) {
    opt(`§l${wp.n}§r\n§7${dimName(wp.d)}  ${wp.x}, ${wp.y}, ${wp.z}`, "waypoint", () => travelTo(player, wp));
  }
  if (wps.length) opt("§lForget a waypoint", "delete", () => deleteMenu(player));
  opt("§lBack", "back", () => bondMenu(player));
  const res = await show(player, f);
  if (!res || res.canceled || res.selection === undefined) return;
  acts[res.selection]?.();
}
async function saveMenu(player) {
  const wps = waypoints(player);
  const l = player.location;
  const f = new ModalFormData().title("§5Name this waypoint")
    .textField(`§7${dimName(player.dimension.id)}  ${Math.floor(l.x)}, ${Math.floor(l.y)}, ${Math.floor(l.z)}`,
      "Home, Rift Throne, Base...", { defaultValue: `Waypoint ${wps.length + 1}` })
    .submitButton("Save");
  const res = await show(player, f);
  if (!res || res.canceled || !res.formValues) return;
  const name = clean(res.formValues[0]) || `Waypoint ${wps.length + 1}`;
  const now = player.location;
  wps.push({ n: name, d: player.dimension.id, x: Math.floor(now.x), y: Math.floor(now.y), z: Math.floor(now.z) });
  saveWaypoints(player, wps);
  sound(player.dimension, `${NS}.gateway_open`, now, 0.5, 1.6);
  particle(player.dimension, `${NS}:summon_pillar`, now);
  bar(player, `§dWaypoint §l${name}§r§d saved.`);
}
async function deleteMenu(player) {
  const wps = waypoints(player);
  const f = new ActionFormData().title(`${UI}§lForget a waypoint`).body("§7Pick the waypoint to forget.");
  for (const wp of wps) f.button(`§l${wp.n}§r\n§7${dimName(wp.d)}  ${wp.x}, ${wp.y}, ${wp.z}`, ICON("delete"));
  f.button("§lBack", ICON("back"));
  const res = await show(player, f);
  if (!res || res.canceled || res.selection === undefined) return;
  if (res.selection >= wps.length) { waypointMenu(player); return; }
  const [gone] = wps.splice(res.selection, 1);
  saveWaypoints(player, wps);
  bar(player, `§7Forgot §f${gone.n}`);
}
async function renameMenu(player, uid) {
  const recs = records(player);
  const kind = recKind(recs[uid]) ?? KINDS.get(HYDRA_KEY);
  const f = new ModalFormData().title(`§5Name your ${kind.noun.toLowerCase()}`)
    .textField("§7Name", `${kind.parent} Jr.`, { defaultValue: recs[uid]?.n ?? "" }).submitButton("Name it");
  const res = await show(player, f);
  if (!res || res.canceled || !res.formValues) return;
  const name = clean(res.formValues[0]);
  const pet = findPet(uid);
  if (pet) safe(() => { pet.nameTag = name; });
  const now = records(player);
  if (now[uid]) { now[uid].n = name; saveRecords(player, now); }
  if (pet) chirp(pet, 1.4);
}
async function switchMenu(player) {
  const recs = records(player);
  const ids = Object.keys(recs);
  const f = new ActionFormData().title(`${UI}§lYour Companions`).body("§7The Bond Horn calls the companion you pick.");
  for (const id of ids) {
    const r = recs[id];
    const k = recKind(r) ?? KINDS.get(HYDRA_KEY);
    const icon = isHydra(k) ? (r.v ? "call" : "egg") : k.icon;
    f.button(`§l${petName(r, k)}§r\n§7${k.stages[stageOf(r.gr ?? 0)]}  ${Math.floor((r.gr ?? 0) * 100)}%`, ICON(icon));
  }
  const res = await show(player, f);
  if (!res || res.canceled || res.selection === undefined) return;
  safe(() => player.setDynamicProperty("vtxp:active", ids[res.selection]));
  bondMenu(player);
}

// ---------------------------------------------------------------- events
world.afterEvents.itemUse.subscribe((ev) => {
  const id = ev.itemStack?.typeId;
  if (id !== HORN && id !== COMPASS) return;
  const p = ev.source;
  if (!valid(p) || locked(p)) return;
  system.run(() => {
    const R = rideOf(p);
    if (id === HORN && R) {
      if (R.kind && R.kind.ability) useAbility(R.pet, undefined, p);
      else fireLasers(R);
      return;
    }
    if (id === COMPASS) { waypointMenu(p); return; }
    bondMenu(p);
  });
});

world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
  const pet = ev.target;
  if (!valid(pet) || !BY_TYPE.has(pet.typeId)) return;
  const kind = kindOf(pet);
  const p = ev.player;
  const item = ev.beforeItemStack?.typeId;
  system.run(() => {
    if (!valid(pet)) return;
    const mine = ownerId(pet) === p.id;
    if (item === FRUIT) {
      grow(pet, 0.03);
      particle(pet.dimension, "minecraft:heart_particle", add(pet.location, V(0, 1.2 * scaleOf(growthOf(pet), kind), 0)));
      chirp(pet);
    } else if (item === kind.tameItem && mine && safe(() => pet.getComponent("minecraft:tameable")?.isTamed)) {
      if (consumeHeld(p, kind.tameItem)) {
        grow(pet, 0.08);
        safe(() => { const hc = pet.getComponent("minecraft:health"); hc.setCurrentValue(Math.min(hc.effectiveMax, hc.currentValue + 20)); });
        particle(pet.dimension, fx(pet, "burst"), add(pet.location, V(0, scaleOf(growthOf(pet), kind), 0)));
        chirp(pet, 1.2);
      }
    } else if (item === HORN && mine) {
      const uid = uidOf(pet) ?? bond(p, pet);
      safe(() => p.setDynamicProperty("vtxp:active", uid));
      bar(p, `§dThe Bond Horn now calls §l${safe(() => pet.nameTag) || `this ${kind.noun.toLowerCase()}`}`);
      chirp(pet);
    }
  });
});

world.afterEvents.entityHitEntity.subscribe((ev) => {
  const e = ev.damagingEntity;
  if (!valid(e) || !BY_TYPE.has(e.typeId)) return;
  const kind = kindOf(e);
  setAction(e, kind.acts.bite, 16);
  if (isFriend(ev.hitEntity)) return;
  if ((isHydra(kind) && variantOf(e) === 1) || kind.fireBite) safe(() => ev.hitEntity.setOnFire(2, true));
});

world.afterEvents.entityDie.subscribe((ev) => {
  const e = ev.deadEntity;
  if (!BY_TYPE.has(safe(() => e.typeId) ?? "")) return;
  const uid = uidOf(e);
  if (!uid) return;
  safe(() => world.setDynamicProperty(`vtxp:dead:${uid}`, Date.now()));
  const owner = safe(() => world.getEntity(ownerId(e) ?? ""));
  if (owner && owner.typeId === "minecraft:player") {
    msg(owner, `§d${safe(() => e.nameTag) || `Your ${kindOf(e).noun.toLowerCase()}`} §dwas struck down... it retreats into the rift to heal. `
      + "§7Call it again with the §dBond Horn§7 in 2 minutes.");
  }
  for (const R of riding.values()) if (R.key === uid) riding.delete(uid);
});

// ---------------------------------------------------------------- loops
/** every 2 ticks: pets near players - mounting, animation mode, action timers */
function nearTick() {
  const seen = new Set();
  const think = system.currentTick % 10 === 0;
  for (const p of world.getAllPlayers()) {
    for (const pet of petsIn(p.dimension, p.location, 96)) {
      if (seen.has(pet.id)) continue;
      seen.add(pet.id);
      const kind = kindOf(pet);
      const end = actionEnd.get(pet.id);
      if (end !== undefined && system.currentTick >= end) { setProp(pet, P_ACT, ACT.NONE); actionEnd.delete(pet.id); }
      const uid = uidOf(pet);
      if (uid && riding.has(uid)) continue;
      const rider = riderOf(pet);
      if (rider) { startRide(pet, rider); continue; }
      const v = safe(() => pet.getVelocity()) ?? V(0, 0, 0);
      const ground = safe(() => pet.isOnGround) ?? true;
      if (isHydra(kind)) {
        setProp(pet, P_MODE, ground || safe(() => pet.isInWater) ? (hlen(v) > 0.03 ? MODE.WALK : MODE.GROUND) : MODE.HOVER);
      } else {
        const swim = kind.modes.swim !== undefined && inWater(pet);
        setProp(pet, P_MODE, swim ? kind.modes.swim : hlen(v) > 0.03 ? kind.modes.walk : kind.modes.idle);
        if (kind.immune.length) clearEffects(pet, kind.immune);
        safe(() => kind.tick?.(pet, kind));
        // defend: a bonded pet uses its ability on a foe in reach
        if (think && kind.ability && uid && (abilityReady.get(pet.id) ?? 0) <= system.currentTick) {
          const foe = foeOf(pet, kind);
          if (foe) useAbility(pet, foe);
        }
      }
    }
  }
}
/** every second: every loaded pet - growth, bonds, stale copies, records */
let slow = 0;
function slowTick() {
  slow++;
  for (const d of DIMS) {
    const dim = safe(() => world.getDimension(d));
    if (!dim) continue;
    for (const pet of petsIn(dim)) {
      if (!valid(pet)) continue;
      let uid = uidOf(pet);
      if (!uid) {
        const tm = safe(() => pet.getComponent("minecraft:tameable"));
        const tp = safe(() => tm?.tamedToPlayer);
        if (tp) { uid = bond(tp, pet); safe(() => pet.triggerEvent(`${NS}:on_tame`)); }
      }
      if (uid) {
        const pg = safe(() => pet.getDynamicProperty("vtxp:gen"));
        if (typeof pg === "number" && pg !== worldGen(uid)) {      // an older body of a re-summoned hydra
          particle(dim, fx(pet, "burst"), pet.location);
          safe(() => pet.remove());
          continue;
        }
      }
      if (!riding.has(uid ?? "") && safe(() => pet.getDynamicProperty("vtxp:ridden"))) {
        safe(() => pet.triggerEvent(`${NS}:dismounted`));      // reloaded mid-flight
        safe(() => pet.setDynamicProperty("vtxp:ridden", false));
        if (safe(() => pet.getDynamicProperty("vtxp:stay"))) safe(() => pet.triggerEvent(`${NS}:stay`));
      }
      if (growthOf(pet) < 1) grow(pet, 20 / kindOf(pet).adultTicks);
      else syncStage(pet, false);
      if (Math.random() < 0.06) chirp(pet, 0.8);
      if (uid && slow % 5 === 0) {
        const owner = safe(() => world.getEntity(ownerId(pet) ?? ""));
        if (owner && owner.typeId === "minecraft:player") {
          const recs = records(owner);
          recs[uid] = snapshot(pet, recs[uid]);
          saveRecords(owner, recs);
        }
      }
    }
  }
}
function rideLoop() {
  for (const R of [...riding.values()]) {
    try { rideTick(R); } catch (err) {
      if (system.currentTick % 100 === 0) console.warn(`[Vorthanax pet] ride error: ${err}`);
    }
  }
}

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(rideLoop, 1);
  system.runInterval(() => { try { nearTick(); } catch (_) { } }, 2);
  system.runInterval(() => { try { slowTick(); } catch (_) { } }, 20);
});
world.afterEvents.playerLeave.subscribe((ev) => {
  for (const R of [...riding.values()]) if (R.rider && safe(() => R.rider.id) === ev.playerId) endRide(R);
  pendingTravel.delete(ev.playerId);
});
