// PET HYDRA - hatch the egg Vorthanax leaves behind, raise it, ride it, fire its lasers and fly
// between saved Rift Waypoints. Stable APIs only (@minecraft/server 2.11.0, @minecraft/server-ui 2.0.0).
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
  lerpV, safe, valid, particle, sound, beam, groundBelow, strike, consumeHeld,
} from "./lib.js";
import { PET_ANCHORS, PET_SCALE } from "./pet_data.js";

// ---------------------------------------------------------------- constants
export const PET = `${NS}:pet_hydra`;
const HORN = `${NS}:bond_horn`;
const COMPASS = `${NS}:rift_compass`;
const FRUIT = `${NS}:riftfruit`;
const SCALE_ITEM = `${NS}:hydra_scale`;
const EGGS = { [`${NS}:hydra_egg`]: 0, [`${NS}:cinder_egg`]: 1 };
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
const DIM_NAMES = {
  "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "The End",
  [RIFT]: "Shattered Rift", [ABYSS]: "Ember Abyss",
};
const dimName = (id) => DIM_NAMES[id] ?? id.replace(/^.*:/, "");

const scaleOf = (g) => PET_SCALE.base + PET_SCALE.growth * clamp(g, 0, 1);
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
  if (g >= 0.999) sound(pet.dimension, `${NS}.pet_growl`, at, 1.2 * loud, rand(0.9, 1.05));
  else sound(pet.dimension, `${NS}.pet_chirp`, at, 0.9 * loud, 1.5 - 0.6 * g + rand(-0.05, 0.05));
}
function msg(p, text) { safe(() => p.sendMessage(text)); }
function bar(p, text) { safe(() => p.onScreenDisplay.setActionBar(text)); }

// ---------------------------------------------------------------- records (who owns which hydra)
// player dynamic property "vtxp:pets": { uid: { g, v, gr, n, hp, st, d, x, y, z } }; "vtxp:active": uid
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
    ...prev, g: worldGen(uidOf(pet)), v: variantOf(pet), gr: Math.round(growthOf(pet) * 1000) / 1000,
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
/** the loaded body of a bonded hydra, in any dimension */
function findPet(uid) {
  if (!uid) return undefined;
  const gen = worldGen(uid);
  for (const d of DIMS) {
    const dim = safe(() => world.getDimension(d));
    if (!dim) continue;
    for (const e of safe(() => dim.getEntities({ type: PET, tags: [`vtxp:${uid}`] })) ?? []) {
      if (valid(e) && safe(() => e.getDynamicProperty("vtxp:gen")) === gen) return e;
    }
  }
  return undefined;
}

// ---------------------------------------------------------------- growth
function syncStage(pet, announce = true) {
  const s = stageOf(growthOf(pet));
  const old = safe(() => pet.getDynamicProperty("vtxp:stage"));
  if (old === s) return;
  safe(() => pet.triggerEvent(`${NS}:${STAGE_EVENTS[s]}`));
  safe(() => pet.setDynamicProperty("vtxp:stage", s));
  if (!announce || typeof old !== "number" || s <= old) return;
  // it grew up
  setAction(pet, ACT.ROAR, 64);
  chirp(pet, 2);
  particle(pet.dimension, fx(pet, "rift"), add(pet.location, V(0, 2 + 2 * s, 0)));
  for (let i = 0; i < 4; i++) particle(pet.dimension, `${NS}:summon_pillar`, add(pet.location, V(rand(-1, 1), 0, rand(-1, 1))));
  const owner = safe(() => world.getEntity(ownerId(pet) ?? ""));
  if (owner && owner.typeId === "minecraft:player") {
    const name = safe(() => pet.nameTag) || "Your hydra";
    safe(() => owner.onScreenDisplay.setTitle(s === 2 ? "§5§lFULLY GROWN" : "§d§lIT GREW!", {
      subtitle: s === 2 ? `§d${name} can now carry you. Right-click it to ride!` : `§d${name} is a ${STAGES[s]} now`,
      fadeInDuration: 8, stayDuration: 60, fadeOutDuration: 16,
    }));
  }
}
function grow(pet, amount) {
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
function eggTick(block, dim) {
  if (!(block.typeId in EGGS)) return;
  const c = add(block.location, V(0.5, 0.5, 0.5));
  const near = (safe(() => dim.getPlayers({ location: c, maxDistance: 8 })) ?? []).filter((p) => valid(p));
  particle(dim, EGGS[block.typeId] ? `${NS}:hell_ember` : `${NS}:void_spark`, add(c, V(0, 0.4, 0)));
  if (!near.length) return;
  const k = eggCrack(block);
  if (k < 3) {
    const perm = /** @type {any} */ (block.permutation);
    safe(() => block.setPermutation(perm.withState(`${NS}:crack`, k + 1)));
    sound(dim, `${NS}.egg_crack`, c, 1.0, 1.1 - k * 0.1);
    for (let i = 0; i < 3; i++) particle(dim, EGGS[block.typeId] ? `${NS}:hell_burst` : `${NS}:void_burst_small`, c);
    for (const p of near) bar(p, `§d§oThe egg trembles... ${"§5▮".repeat(k + 1)}${"§8▮".repeat(2 - k)}`);
    return;
  }
  hatch(block, dim, near);
}
function hatch(block, dim, near) {
  const variant = EGGS[block.typeId] ?? 0;
  const at = add(block.location, V(0.5, 0, 0.5));
  safe(() => block.setType("minecraft:air"));
  const pet = safe(() => dim.spawnEntity(PET, at));
  if (!pet) return;
  safe(() => pet.setProperty(P_VARIANT, variant));
  if (variant === 1) safe(() => pet.triggerEvent(`${NS}:set_ember`));
  safe(() => pet.setDynamicProperty("vtxp:stage", 0));
  const owner = near.sort((a, b) => dist(a.location, at) - dist(b.location, at))[0];
  if (owner) {
    safe(() => pet.getComponent("minecraft:tameable")?.tame(owner));
    safe(() => pet.triggerEvent(`${NS}:on_tame`));
    bond(owner, pet);
    if (!hasItem(owner, HORN)) safe(() => owner.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack(HORN, 1)));
  }
  sound(dim, `${NS}.egg_hatch`, at, 1.4, 1.0);
  for (let i = 0; i < 5; i++) particle(dim, variant ? `${NS}:hell_burst` : `${NS}:void_burst_small`, add(at, V(0, 0.5, 0)));
  particle(dim, variant ? `${NS}:ember_rift` : `${NS}:rift`, add(at, V(0, 3, 0)));
  system.runTimeout(() => { if (valid(pet)) { setAction(pet, ACT.ROAR, 64); chirp(pet, 1.5); } }, 10);
  for (const p of near) {
    safe(() => p.onScreenDisplay.setTitle(variant ? "§6§lA CINDER HATCHLING" : "§5§lA HYDRA HATCHLING", {
      subtitle: "§dIt chirps at you... it is yours now", fadeInDuration: 8, stayDuration: 50, fadeOutDuration: 16,
    }));
  }
  if (owner) {
    msg(owner, "§d§l» Your hydra hatched!§r§d Feed it §5Riftfruit§d or §5Hydra Scales§d to help it grow, "
      + "and keep it close: it becomes a young hydra, then an adult you can ride.\n§7Use the §dBond Horn§7 to call it, "
      + "make it stay, and later to fly between §5Rift Waypoints§7.");
  }
}
function eggTouch(block, player) {
  if (!player || !(block.typeId in EGGS)) return;
  const k = eggCrack(block);
  bar(player, k === 0 ? "§d§oThe egg is warm. Stay near it and it will hatch..." : `§d§oSomething inside is breaking out... (${k}/3)`);
  sound(block.dimension, `${NS}.pet_chirp`, add(block.location, V(0.5, 0.5, 0.5)), 0.4, 1.8);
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
 *   cool: number, cruise: number, stuck: number, last: any, travel?: any }} Ride */
/** @type {Map<string, Ride>} */
const riding = new Map();   // uid -> ride state
const pendingTravel = new Map(); // player id -> waypoint (travel starts as soon as they are seated)

function rideOf(player) {
  for (const R of riding.values()) if (R.rider && R.rider.id === player.id) return R;
  return undefined;
}
function startRide(pet, rider) {
  if (rider.typeId !== "minecraft:player") { safe(() => pet.getComponent("minecraft:rideable")?.ejectRider(rider)); return; }
  if (ownerId(pet) !== rider.id) {
    safe(() => pet.getComponent("minecraft:rideable")?.ejectRider(rider));
    bar(rider, "§cThis hydra only lets its bonded rider on its back.");
    chirp(pet, 1.2);
    return;
  }
  const uid = uidOf(pet) ?? bond(rider, pet);
  safe(() => pet.triggerEvent(`${NS}:mounted`));
  safe(() => pet.setDynamicProperty("vtxp:ridden", true));
  /** @type {Ride} */
  const R = {
    key: uid, pet, rider, vel: V(0, 0, 0), yaw: safe(() => pet.getRotation().y) ?? 0, air: !safe(() => pet.isOnGround),
    t: 0, beam: 0, cool: 0, cruise: 0, stuck: 0, last: pet.location,
  };
  riding.set(uid, R);
  safe(() => rider.setDynamicProperty("vtxp:active", uid));
  chirp(pet, 1.3);
  if (!safe(() => rider.getDynamicProperty("vtxp:tip"))) {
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
    setProp(pet, P_MODE, safe(() => pet.isOnGround) ? MODE.GROUND : MODE.HOVER);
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
    const again = safe(() => T.destDim.getEntities({ type: PET, tags: [`vtxp:${T.uid}`] }))?.[0];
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
  const dead = safe(() => world.getDynamicProperty(`vtxp:dead:${uid}`));
  if (typeof dead === "number" && Date.now() - dead < REVIVE_MS) {
    const left = Math.ceil((REVIVE_MS - (Date.now() - dead)) / 1000);
    bar(player, `§7Your hydra is still healing in the rift... ${left}s`);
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
    pet = safe(() => dim.spawnEntity(PET, spot));
    if (!pet) return;
    safe(() => pet.setProperty(P_VARIANT, rec.v ?? 0));
    if (rec.v === 1) safe(() => pet.triggerEvent(`${NS}:set_ember`));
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
  if (!pet) { bar(player, "§7Your hydra is too far away to hear you. Call it first."); return; }
  const stay = !safe(() => pet.getDynamicProperty("vtxp:stay"));
  safe(() => pet.setDynamicProperty("vtxp:stay", stay));
  safe(() => pet.triggerEvent(stay ? `${NS}:stay` : `${NS}:follow`));
  chirp(pet);
  bar(player, stay ? "§dYour hydra settles down and waits here." : "§dYour hydra follows you again.");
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
  if (stageOf(growthOf(pet)) < 2) { bar(player, "§7It is too young to carry you yet."); return false; }
  return !!safe(() => pet.getComponent("minecraft:rideable")?.addRider(player));
}
function travelTo(player, wp) {
  const R = rideOf(player);
  if (R) {
    if (R.pet.dimension.id === wp.d && dist(R.pet.location, V(wp.x, wp.y, wp.z)) < 24) { bar(player, "§7You are already there."); return; }
    beginTravel(R, wp);
    return;
  }
  const uid = activeUid(player);
  const pet = findPet(uid);
  if (!pet || stageOf(growthOf(pet)) < 2) {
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
  const g = r.gr ?? 0;
  const st = stageOf(g);
  const dead = safe(() => world.getDynamicProperty(`vtxp:dead:${uid}`));
  const lines = [
    `§d§l${r.n || (r.v ? "Cinder Hydra" : "Void Hydra")}§r  §7${STAGES[st]}${r.v ? " §6(Ember)" : ""}`,
    `§dGrowth  ${growthBar(g)}`,
  ];
  if (st < 2) lines.push(`§7Fully grown in about §f${Math.ceil(((1 - g) * ADULT_TICKS) / 1200)}§7 min (Riftfruit and Hydra Scales help)`);
  if (typeof dead === "number") lines.push("§cHealing in the rift§7 - call it again soon");
  else lines.push(`§cHealth  §f${r.hp ?? "?"} / ${r.mx ?? "?"}`);
  lines.push(`§7${pet ? "Near" : "Last seen"}: §f${dimName(r.d ?? "minecraft:overworld")} ${r.x ?? 0}, ${r.y ?? 0}, ${r.z ?? 0}`);
  lines.push(`§7Mood: §f${r.st ? "waiting where you left it" : "following you"}`);
  return lines.join("\n");
}
export async function bondMenu(player) {
  const recs = records(player);
  const uid = activeUid(player);
  const f = new ActionFormData().title(`${UI}§lHydra Bond`);
  const acts = [];
  const opt = (label, icon, fn) => { f.button(label, ICON(icon)); acts.push(fn); };
  if (!uid) {
    f.body("§7You have no hydra yet.\n\n§dDefeat Vorthanax§7 and stay close to the egg it leaves behind. "
      + "It hatches into a hydra that is bonded to you.\n\n§7Wild hatchlings can be tamed with a §5Hydra Scale§7.");
    opt("§lRift Waypoints§r\n§7Save the places you want to return to", "travel", () => waypointMenu(player));
    opt("§lClose", "back", () => { });
  } else {
    const r = recs[uid];
    f.body(statusText(player, uid));
    opt("§lCall your Hydra§r\n§7It tears through the rift to you", "call", () => callPet(player, uid));
    if (stageOf(records(player)[uid]?.gr ?? 0) >= 2) opt("§lRide§r\n§7Climb onto the saddle", "mount", () => mountPet(player, uid));
    opt("§lRift Waypoints§r\n§7Save places and fly between them", "travel", () => waypointMenu(player));
    opt(r.st ? "§lFollow me§r\n§7Stop waiting" : "§lStay here§r\n§7Wait at this spot", r.st ? "follow" : "stay", () => toggleStay(player, uid));
    opt("§lRename§r\n§7Give it a name", "rename", () => renameMenu(player, uid));
    if (Object.keys(recs).length > 1) opt("§lSwitch Hydra§r\n§7Pick which hydra the horn calls", "egg", () => switchMenu(player));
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
  const f = new ModalFormData().title("§5Name your hydra")
    .textField("§7Name", "Vorthanax Jr.", { defaultValue: recs[uid]?.n ?? "" }).submitButton("Name it");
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
  const f = new ActionFormData().title(`${UI}§lYour Hydras`).body("§7The Bond Horn calls the hydra you pick.");
  for (const id of ids) {
    const r = recs[id];
    f.button(`§l${r.n || (r.v ? "Cinder Hydra" : "Void Hydra")}§r\n§7${STAGES[stageOf(r.gr ?? 0)]}  ${Math.floor((r.gr ?? 0) * 100)}%`, ICON(r.v ? "call" : "egg"));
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
    if (id === HORN && R) { fireLasers(R); return; }
    if (id === COMPASS) { waypointMenu(p); return; }
    bondMenu(p);
  });
});

world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
  const pet = ev.target;
  if (!valid(pet) || pet.typeId !== PET) return;
  const p = ev.player;
  const item = ev.beforeItemStack?.typeId;
  system.run(() => {
    if (!valid(pet)) return;
    const mine = ownerId(pet) === p.id;
    if (item === FRUIT) {
      grow(pet, 0.03);
      particle(pet.dimension, "minecraft:heart_particle", add(pet.location, V(0, 1.2 * scaleOf(growthOf(pet)), 0)));
      chirp(pet);
    } else if (item === SCALE_ITEM && mine && safe(() => pet.getComponent("minecraft:tameable")?.isTamed)) {
      if (consumeHeld(p, SCALE_ITEM)) {
        grow(pet, 0.08);
        safe(() => { const hc = pet.getComponent("minecraft:health"); hc.setCurrentValue(Math.min(hc.effectiveMax, hc.currentValue + 20)); });
        particle(pet.dimension, fx(pet, "burst"), add(pet.location, V(0, scaleOf(growthOf(pet)), 0)));
        chirp(pet, 1.2);
      }
    } else if (item === HORN && mine) {
      const uid = uidOf(pet) ?? bond(p, pet);
      safe(() => p.setDynamicProperty("vtxp:active", uid));
      bar(p, `§dThe Bond Horn now calls §l${safe(() => pet.nameTag) || "this hydra"}`);
      chirp(pet);
    }
  });
});

world.afterEvents.entityHitEntity.subscribe((ev) => {
  const e = ev.damagingEntity;
  if (!valid(e) || e.typeId !== PET) return;
  setAction(e, ACT.BITE, 16);
  if (variantOf(e) === 1) safe(() => ev.hitEntity.setOnFire(2, true));
});

world.afterEvents.entityDie.subscribe((ev) => {
  const e = ev.deadEntity;
  const uid = uidOf(e);
  if (!uid) return;
  safe(() => world.setDynamicProperty(`vtxp:dead:${uid}`, Date.now()));
  const owner = safe(() => world.getEntity(ownerId(e) ?? ""));
  if (owner && owner.typeId === "minecraft:player") {
    msg(owner, `§d${safe(() => e.nameTag) || "Your hydra"} §dwas struck down... it retreats into the rift to heal. `
      + "§7Call it again with the §dBond Horn§7 in 2 minutes.");
  }
  for (const R of riding.values()) if (R.key === uid) riding.delete(uid);
}, { entityTypes: [PET] });

// ---------------------------------------------------------------- loops
/** every 2 ticks: pets near players - mounting, animation mode, action timers */
function nearTick() {
  const seen = new Set();
  for (const p of world.getAllPlayers()) {
    for (const pet of safe(() => p.dimension.getEntities({ type: PET, location: p.location, maxDistance: 96 })) ?? []) {
      if (seen.has(pet.id)) continue;
      seen.add(pet.id);
      const end = actionEnd.get(pet.id);
      if (end !== undefined && system.currentTick >= end) { setProp(pet, P_ACT, ACT.NONE); actionEnd.delete(pet.id); }
      const uid = uidOf(pet);
      if (uid && riding.has(uid)) continue;
      const rider = riderOf(pet);
      if (rider) { startRide(pet, rider); continue; }
      const v = safe(() => pet.getVelocity()) ?? V(0, 0, 0);
      const ground = safe(() => pet.isOnGround) ?? true;
      setProp(pet, P_MODE, ground || safe(() => pet.isInWater) ? (hlen(v) > 0.03 ? MODE.WALK : MODE.GROUND) : MODE.HOVER);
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
    for (const pet of safe(() => dim.getEntities({ type: PET })) ?? []) {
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
      if (growthOf(pet) < 1) grow(pet, 20 / ADULT_TICKS);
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
