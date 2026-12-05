// HYDRA GEAR - the Hydra armor set (fire resistance, Resistance II, creative-style wing flight)
// and the twelve weapons with their special abilities. Stable Script API only.
import {
  world,
  system,
  EquipmentSlot,
  GameMode,
  EntityDamageCause,
  InputButton,
  ButtonState,
} from "@minecraft/server";
import {
  NS, SKIP_TYPES, V, add, sub, mul, len, hlen, norm, dist, lerpV, clamp, rand, safe, valid, particle, sound,
  segment, beam, zigzag, groundBelow, rayDist, shake, wearingFullSet, strike,
} from "./lib.js";

// ---------------------------------------------------------------- ids
const W = {
  GREATSWORD: `${NS}:fang_greatsword`,
  MAUL: `${NS}:abyssal_maul`,
  STAFF: `${NS}:trimaw_staff`,
  SPEAR: `${NS}:riftspear`,
  SCYTHE: `${NS}:voidreaver_scythe`,
  AXE: `${NS}:molten_greataxe`,
  // leviathan arms (Cinderwake) and tyrant arms (Skarnox)
  LANCE: `${NS}:cinder_lance`,
  REEF: `${NS}:reefsplitter`,
  TIDE: `${NS}:tidecaller`,
  CLEAVER: `${NS}:tyrant_cleaver`,
  BLASTER: `${NS}:fission_blaster`,
  MELTDOWN: `${NS}:meltdown_maul`,
};
const FX = {
  arc: `${NS}:gear_arc`, arcFire: `${NS}:gear_arc_fire`, bolt: `${NS}:gear_bolt`, spark: `${NS}:gear_spark`,
  ember: `${NS}:gear_ember`, eruption: `${NS}:gear_eruption`, puff: `${NS}:gear_puff`, ring: `${NS}:gear_ring`,
  ringFire: `${NS}:gear_ring_fire`, whirl: `${NS}:gear_whirl`, trail: `${NS}:gear_trail`, wind: `${NS}:gear_wind`,
  lanceHalo: `${NS}:arm_lance_halo`, lanceCore: `${NS}:arm_lance_core`, lanceSpark: `${NS}:arm_lance_spark`,
  chargeCyan: `${NS}:arm_charge_cyan`, steam: `${NS}:arm_steam`, wave: `${NS}:arm_wave`, spray: `${NS}:arm_spray`,
  ringCyan: `${NS}:arm_ring_cyan`, geyser: `${NS}:arm_geyser`, geyserWarn: `${NS}:arm_geyser_warn`,
  fisHalo: `${NS}:arm_fission_halo`, fisCore: `${NS}:arm_fission_core`, fisArc: `${NS}:arm_fission_arc`,
  fisSpark: `${NS}:arm_fission_spark`, chargeGreen: `${NS}:arm_charge_green`, crystal: `${NS}:arm_crystal`,
  crystalFlash: `${NS}:arm_crystal_flash`, nova: `${NS}:arm_nova`, fallout: `${NS}:arm_fallout`, toxicPuff: `${NS}:arm_toxic_puff`,
};
const FLY_ANIM = `animation.${NS}.gear_fly`;
const FLY_END = `animation.${NS}.gear_fly_end`;
const FLY_CTRL = `${NS}.gear_fly`;
const FLY_STOP = "!q.is_alive || q.is_on_ground || q.is_in_water || q.is_riding";

const LORE = {
  [`${NS}:hydra_helmet`]: ["§7Hydra Armor", "§5Full set: §dFire Resistance, Resistance II", "§5Glows at night"],
  [`${NS}:hydra_chestplate`]: ["§7Hydra Armor", "§5Full set: §dWing Flight", "§8Double-tap Jump to take off or land,", "§8hold Jump to rise, Sneak to sink"],
  [`${NS}:hydra_leggings`]: ["§7Hydra Armor", "§5Full set: §dFire Resistance, Resistance II"],
  [`${NS}:hydra_boots`]: ["§7Hydra Armor", "§5Full set: §dno fall damage from flight"],
  [W.GREATSWORD]: ["§7Use: §dTri-Fang Rend", "§8Three rending slashes in a wide arc"],
  [W.MAUL]: ["§7Use: §dRift Quake", "§8Slam the ground, hurling foes skyward"],
  [W.STAFF]: ["§7Use: §dTri-Maw Lightning", "§8Three bolts of rift lightning that chain"],
  [W.SPEAR]: ["§7Use: §dRift Step", "§8Blink forward, piercing all in your path"],
  [W.SCYTHE]: ["§7Use: §dReaper's Whirl", "§8A spinning reap that steals life"],
  [W.AXE]: ["§7Use: §6Eruption Cleave", "§8A burning cleave that splits the earth"],
  [W.LANCE]: ["§7Use: §bLance Shot", "§8A scalding lance of light that pierces", "§8every foe in its path"],
  [W.REEF]: ["§7Use: §bTide Slam", "§8Split the ground and send a crashing", "§8wave rolling over your foes"],
  [W.TIDE]: ["§7Use: §3Geyser Call", "§8Steam geysers burst beneath up to three foes", "§8and the sea grants you Conduit Power"],
  [W.CLEAVER]: ["§7Use: §aFission Rend", "§8A toxic cleave, then a line of fission", "§8crystals tears out of the ground"],
  [W.BLASTER]: ["§7Use: §aFission Beam", "§8Charge, then pour a searing green beam", "§8wherever you look"],
  [W.MELTDOWN]: ["§7Use: §2Meltdown", "§8Slam down a fission nova that poisons", "§8and hurls everything around you"],
};

// ---------------------------------------------------------------- helpers
const right = (f) => V(-f.z, 0, f.x); // player's right for a horizontal forward vector
function flatForward(p) {
  const d = p.getViewDirection();
  const f = norm(V(d.x, 0, d.z));
  return len(f) > 0.01 ? f : V(0, 0, 1);
}
function isCreative(p) {
  return safe(() => p.getGameMode()) === GameMode.Creative;
}
function riding(p) {
  return !!safe(() => p.getComponent("minecraft:riding")?.entityRidingOn);
}

/** living foes for a player's ability: never the user, other players, pets / tamed mobs;
 *  a boss is hit once (through its nearest hitbox) even when many of its hitboxes are in range */
const FRIENDLY = new Set(["minecraft:villager_v2", "minecraft:villager", "minecraft:wandering_trader", "minecraft:iron_golem",
  "minecraft:snow_golem"]);
function isFoe(p, e) {
  if (!valid(e) || e.id === p.id || e.typeId === "minecraft:player") return false;
  if (FRIENDLY.has(e.typeId)) return false;   // harbor folk, guards and traders are never caught in an ability
  if (SKIP_TYPES.includes(e.typeId)) return false;
  if (safe(() => e.matches({ families: ["vorthanax_pet"] })) || safe(() => e.matches({ families: ["vorthanax_corpse"] }))) return false;
  if (safe(() => e.getComponent("minecraft:tameable")?.isTamed)) return false;
  if ((safe(() => e.getTags()) ?? []).some((t) => t.startsWith("vtxo:"))) return true;   // a boss hitbox
  return !!safe(() => e.getComponent("minecraft:health"));
}
function foes(p, center, r) {
  const dim = p.dimension;
  const list = safe(() => dim.getEntities({ location: center, maxDistance: r, excludeTypes: SKIP_TYPES,
    excludeFamilies: ["vorthanax_pet", "vorthanax_corpse"] })) ?? [];
  const owners = new Map();
  const out = [];
  for (const e of list) {
    if (!isFoe(p, e)) continue;
    const ownerTag = (safe(() => e.getTags()) ?? []).find((t) => t.startsWith("vtxo:"));
    if (ownerTag) {   // many hitboxes, one boss: keep the nearest hitbox only
      const d = dist(e.location, center);
      const prev = owners.get(ownerTag);
      if (!prev || d < prev.d) owners.set(ownerTag, { e, d });
      continue;
    }
    out.push(e);
  }
  const bossIds = new Set([...owners.keys()].map((t) => t.slice(5)));
  return out.filter((e) => !bossIds.has(e.id)).concat([...owners.values()].map((o) => o.e));
}
function inCone(p, e, maxD, halfDeg) {
  const eye = p.getHeadLocation();
  const c = centerOf(e);
  const d = sub(c, eye);
  const L = len(d);
  if (L > maxD) return false;
  if (L < 1.5) return true;
  const v = p.getViewDirection();
  const fwd = norm(V(v.x, 0, v.z));
  const dh = norm(V(d.x, 0, d.z));
  return fwd.x * dh.x + fwd.z * dh.z >= Math.cos((halfDeg * Math.PI) / 180);
}
function centerOf(e) {
  const h = safe(() => e.getHeadLocation());
  const l = e.location;
  return h ? V(l.x, (l.y + h.y) / 2, l.z) : V(l.x, l.y + 0.9, l.z);
}
function hit(p, e, dmg, cause = EntityDamageCause.entityAttack) {
  // boss hitboxes only take melee, projectile and magic damage (that keeps lava, fire and the
  // bosses' own lightning off them), so elemental weapon hits land on a boss as magic
  if (cause !== EntityDamageCause.entityAttack && isBossPart(e)) cause = EntityDamageCause.magic;
  return strike(e, dmg, p, cause);
}
function isBossPart(e) {
  return (safe(() => e.getTags()) ?? []).some((t) => t.startsWith("vtxo:"));
}
function launch(e, from, h, v) {
  const d = norm(V(e.location.x - from.x, 0, e.location.z - from.z));
  if (e.typeId === "minecraft:player") safe(() => e.applyKnockback({ x: d.x * h, z: d.z * h }, v));
  else safe(() => e.applyImpulse(V(d.x * h * 0.6, v * 0.75, d.z * h * 0.6)));
}
function heal(p, amount) {
  const hc = safe(() => p.getComponent("minecraft:health"));
  if (hc) safe(() => hc.setCurrentValue(Math.min(hc.effectiveMax, hc.currentValue + amount)));
}
/** wear the held weapon; breaks it with the vanilla sound when it runs out */
function wear(p, typeId, n) {
  if (isCreative(p)) return;
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  const it = safe(() => eq?.getEquipment(EquipmentSlot.Mainhand));
  if (!it || it.typeId !== typeId) return;
  const d = safe(() => it.getComponent("minecraft:durability"));
  if (!d) return;
  const next = d.damage + n;
  if (next >= d.maxDurability) {
    safe(() => eq.setEquipment(EquipmentSlot.Mainhand, undefined));
    sound(p.dimension, "random.break", p.location, 1, 0.9);
    return;
  }
  safe(() => { d.damage = next; });
  safe(() => eq.setEquipment(EquipmentSlot.Mainhand, it));
}
/** an arc of slash streaks in front of the player. a0/a1 = degrees (+ = right), tilt = how much the arc rises */
function slashArc(dim, center, fwd, radius, a0, a1, tilt, id, width = 0.7) {
  const r = right(fwd);
  const n = 7;
  let prev;
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    const pt = add(center, add(add(mul(fwd, Math.cos(a) * radius), mul(r, Math.sin(a) * radius)), V(0, Math.sin(a) * tilt, 0)));
    if (prev) segment(dim, id, prev, pt, width * (0.55 + 0.45 * Math.sin((i / n) * Math.PI)));
    prev = pt;
  }
}

/** where a held weapon's tip is: a little ahead of and below the eye, on the right hand side */
function tipOf(p) {
  const f = flatForward(p);
  return add(add(p.getHeadLocation(), add(mul(f, 0.9), mul(right(f), 0.35))), V(0, -0.3, 0));
}
/** every foe along a line (a boss counts once, however many of its hitboxes the line crosses) */
function lineFoes(p, a, b, r) {
  const L = dist(a, b);
  const n = Math.max(1, Math.ceil(L / 1.5));
  const seen = new Set();
  const out = [];
  for (let i = 0; i <= n; i++) {
    for (const e of foes(p, add(lerpV(a, b, i / n), V(0, -0.9, 0)), r)) {   // (entities are found by their feet)
      const key = (safe(() => e.getTags()) ?? []).find((t) => t.startsWith("vtxo:")) ?? e.id;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(e);
    }
  }
  return out;
}
/** fission sickness: poison for ordinary mobs (bosses shrug it off) */
function irradiate(e, ticks = 80, amp = 1) {
  if (isBossPart(e)) return;
  safe(() => e.addEffect("poison", ticks, { amplifier: amp, showParticles: true }));
}
function groundAt(dim, at, up = 3, down = 10) {
  const g = groundBelow(dim, add(at, V(0, up, 0)), up + down);
  return V(at.x, g ? g.y + 0.05 : at.y, at.z);
}

// ---------------------------------------------------------------- weapon abilities
const cooldowns = new Map(); // `${player}|${weapon}` -> tick when ready
const ABILITY = {
  /** Tri-Fang Rend: three crossing slashes, each hitting everything in a 140 degree arc */
  [W.GREATSWORD]: { cd: 80, wear: 2, run(p) {
    const dim = p.dimension;
    const fwd = flatForward(p);
    const base = add(p.location, V(0, 1.2, 0));
    const slashes = [[-70, 70, 1.4], [70, -70, -1.4], [-60, 60, 0]];
    slashes.forEach(([a0, a1, tilt], k) => system.runTimeout(() => {
      if (!valid(p)) return;
      const c = add(p.location, V(0, 1.2 + k * 0.15, 0));
      const f = flatForward(p);
      slashArc(dim, add(c, mul(f, 0.6)), f, 3.6 + k * 0.4, a0, a1, tilt, FX.arc, 0.9);
      particle(dim, FX.spark, add(c, mul(f, 2.5)));
      sound(dim, "vorthanax.slash", c, 1.0, 0.85 + k * 0.12);
      for (const e of foes(p, c, 6.5)) {
        if (!inCone(p, e, 6.5, 70)) continue;
        hit(p, e, 9 + k * 2);
        launch(e, p.location, 0.6, 0.25);
        particle(dim, FX.spark, centerOf(e));
      }
    }, k * 4));
    particle(dim, FX.trail, base);
  } },

  /** Rift Quake: a ground slam - shockwave ring, knock-up, everything nearby takes falling damage */
  [W.MAUL]: { cd: 120, wear: 3, run(p) {
    const dim = p.dimension;
    const g = groundBelow(dim, add(p.location, V(0, 0.5, 0)), 6);
    const at = V(p.location.x, g ? g.y + 0.05 : p.location.y, p.location.z);
    particle(dim, FX.ring, at);
    particle(dim, FX.puff, at);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      particle(dim, FX.spark, add(at, V(Math.cos(a) * 3.5, 0.3, Math.sin(a) * 3.5)));
    }
    sound(dim, "vorthanax.quake", at, 2.0, 1.0);
    sound(dim, "vorthanax.stomp", at, 2.0, 0.8);
    shake(dim, at, 14, 0.5, 0.6);
    for (const e of foes(p, at, 7.5)) {
      const d = dist(e.location, at);
      hit(p, e, 16 * clamp(1.15 - d / 8, 0.4, 1));
      launch(e, at, 0.9, 0.85);
      safe(() => e.addEffect("slowness", 60, { amplifier: 1, showParticles: true }));
    }
    system.runTimeout(() => particle(dim, FX.ring, add(at, V(0, 0.1, 0))), 4);
  } },

  /** Tri-Maw Lightning: three bolts from the staff's three maws converge on the target, then chain */
  [W.STAFF]: { cd: 50, wear: 1, run(p) {
    const dim = p.dimension;
    const eye = p.getHeadLocation();
    const dir = p.getViewDirection();
    let target;
    for (const h of safe(() => p.getEntitiesFromViewDirection({ maxDistance: 48, excludeTypes: SKIP_TYPES })) ?? []) {
      if (isFoe(p, h.entity)) { target = h.entity; break; }
    }
    const end = target ? centerOf(target) : add(eye, mul(dir, rayDist(dim, eye, dir, 40)));
    const fwd = flatForward(p);
    const r = right(fwd);
    const tip = add(add(eye, mul(fwd, 0.9)), V(0, 0.35, 0));
    const maws = [add(tip, mul(r, -0.7)), add(tip, V(0, 0.4, 0)), add(tip, mul(r, 0.7))];
    sound(dim, "vorthanax.staff_cast", eye, 1.2, 1.0);
    maws.forEach((m, k) => system.runTimeout(() => {
      zigzag(dim, FX.bolt, m, end, 0.9, 1.8, 0.5);
      particle(dim, FX.spark, end);
      sound(dim, "vorthanax.rift_zap", end, 1.2, 0.9 + k * 0.1);
    }, k * 2));
    system.runTimeout(() => {
      sound(dim, "vorthanax.rift_lightning", end, 1.5, 1.1);
      const struck = target && valid(target) ? [target] : foes(p, end, 2.5).slice(0, 1);
      for (const e of struck) hit(p, e, 7 * 3, EntityDamageCause.lightning);
      // chain to two more foes near the first
      let from = end;
      const done = new Set(struck.map((e) => e.id));
      for (let j = 0; j < 2; j++) {
        const next = foes(p, from, 7).filter((e) => !done.has(e.id))
          .sort((a, b) => dist(a.location, from) - dist(b.location, from))[0];
        if (!next) break;
        const to = centerOf(next);
        zigzag(dim, FX.bolt, from, to, 0.7, 1.5, 0.4);
        hit(p, next, 8, EntityDamageCause.lightning);
        done.add(next.id);
        from = to;
      }
    }, 5);
  } },

  /** Rift Step: blink up to 10 blocks along the view, damaging everything along the tear */
  [W.SPEAR]: { cd: 60, wear: 2, run(p) {
    const dim = p.dimension;
    const eye = p.getHeadLocation();
    const dir = p.getViewDirection();
    const free = rayDist(dim, eye, dir, 11);
    const L = clamp(free - 1.2, 0, 10);
    if (L < 1.5) { sound(dim, "note.bass", eye, 1, 0.5); return false; }
    const from = p.location;
    const eyeOff = eye.y - from.y;
    const dest = sub(add(eye, mul(dir, L)), V(0, eyeOff, 0));
    const mid = add(from, V(0, 1, 0));
    sound(dim, "vorthanax.spear_throw", mid, 1.2, 1.0);
    sound(dim, "mob.endermen.portal", mid, 1.0, 0.8);
    particle(dim, FX.spark, mid);
    safe(() => p.teleport(dest, { keepVelocity: false, checkForBlocks: true }));
    safe(() => p.applyKnockback({ x: dir.x * 0.6, z: dir.z * 0.6 }, 0.15));
    const a = add(from, V(0, 1, 0));
    const b = add(dest, V(0, 1, 0));
    segment(dim, FX.arc, a, b, 1.2);
    for (let i = 0; i <= 5; i++) particle(dim, FX.trail, lerpV(a, b, i / 5));
    const hitIds = new Set();
    for (let i = 0; i <= 6; i++) {
      for (const e of foes(p, lerpV(a, b, i / 6), 2.2)) {
        if (hitIds.has(e.id)) continue;
        hitIds.add(e.id);
        hit(p, e, 13);
        particle(dim, FX.spark, centerOf(e));
      }
    }
    particle(dim, FX.spark, b);
  } },

  /** Reaper's Whirl: two spinning reaps around the user; heals for a share of the damage dealt */
  [W.SCYTHE]: { cd: 100, wear: 2, run(p) {
    const dim = p.dimension;
    sound(dim, "vorthanax.scythe_whirl", p.location, 1.4, 1.0);
    for (let k = 0; k < 2; k++) {
      system.runTimeout(() => {
        if (!valid(p)) return;
        const c = add(p.location, V(0, 1.0, 0));
        particle(dim, FX.whirl, c);
        const f = flatForward(p);
        slashArc(dim, c, f, 3.2, k ? 180 : -180, k ? -180 : 180, 0.4, FX.arc, 0.6);
        let dealt = 0;
        for (const e of foes(p, c, 5.2)) {
          const before = safe(() => e.getComponent("minecraft:health")?.currentValue) ?? 0;
          hit(p, e, 9);
          const after = safe(() => e.getComponent("minecraft:health")?.currentValue) ?? before;
          dealt += Math.max(0, Math.min(9, before - after)) || 4;
          launch(e, c, -0.35, 0.15);  // the reap drags foes inward
          particle(dim, FX.spark, centerOf(e));
        }
        if (dealt > 0) {
          heal(p, Math.min(8, dealt * 0.3));
          particle(dim, FX.trail, add(p.location, V(0, 1.2, 0)));
        }
      }, k * 6);
    }
  } },

  /** Eruption Cleave: a burning cleave ahead, then the ground erupts in a line of geysers */
  [W.AXE]: { cd: 120, wear: 3, run(p) {
    const dim = p.dimension;
    const fwd = flatForward(p);
    const c = add(p.location, V(0, 1.1, 0));
    slashArc(dim, add(c, mul(fwd, 0.5)), fwd, 4.0, -55, 55, -1.2, FX.arcFire, 1.1);
    sound(dim, "vorthanax.slash", c, 1.2, 0.7);
    sound(dim, "mob.blaze.shoot", c, 1.0, 0.7);
    for (const e of foes(p, c, 7)) {
      if (!inCone(p, e, 7, 50)) continue;
      hit(p, e, 16, EntityDamageCause.fire);
      safe(() => e.setOnFire(6, true));
      launch(e, p.location, 0.8, 0.3);
    }
    for (let k = 1; k <= 3; k++) {
      system.runTimeout(() => {
        const spot0 = add(p.location, mul(fwd, 3 * k));
        const g = groundBelow(dim, add(spot0, V(0, 3, 0)), 10);
        if (!g) return;
        const at = V(spot0.x, g.y + 0.1, spot0.z);
        particle(dim, FX.eruption, at);
        particle(dim, FX.ringFire, at);
        particle(dim, FX.ember, add(at, V(0, 1, 0)));
        sound(dim, "vorthanax.explode", at, 1.2, 1.1);
        sound(dim, "vorthanax.quake", at, 1.0, 1.3);
        for (const e of foes(p, at, 2.8)) {
          hit(p, e, 8, EntityDamageCause.fire);
          safe(() => e.setOnFire(4, true));
          launch(e, at, 0.3, 0.9);
        }
      }, 4 + k * 4);
    }
  } },

  // ============================================================ the leviathan arms (Cinderwake)
  /** Lance Shot: a short charge at the tip, then a scalding lance that pierces everything along it */
  [W.LANCE]: { cd: 60, wear: 2, run(p) {
    const dim = p.dimension;
    sound(dim, "vorthanax.cw.charge", p.location, 0.5, 1.9);
    for (let k = 0; k < 3; k++) system.runTimeout(() => { if (valid(p)) particle(dim, FX.chargeCyan, tipOf(p)); }, k * 2);
    system.runTimeout(() => {
      if (!valid(p)) return;
      const eye = p.getHeadLocation();
      const dir = p.getViewDirection();
      const a = tipOf(p);
      const b = add(eye, mul(dir, rayDist(dim, eye, dir, 40)));
      for (let k = 0; k < 3; k++) system.runTimeout(() => { beam(dim, FX.lanceHalo, a, b, 1.1); beam(dim, FX.lanceCore, a, b, 0.42); }, k * 2);
      sound(dim, "vorthanax.lance_shot", eye, 1.2, 1.0);
      particle(dim, FX.lanceSpark, a);
      particle(dim, FX.lanceSpark, b);
      particle(dim, FX.steam, b);
      particle(dim, FX.ringCyan, b);
      for (const e of lineFoes(p, a, b, 1.8)) {
        hit(p, e, 16, EntityDamageCause.magic);
        safe(() => e.addEffect("slowness", 50, { amplifier: 1, showParticles: true }));
        particle(dim, FX.lanceSpark, centerOf(e));
        particle(dim, FX.steam, centerOf(e));
      }
    }, 6);
  } },

  /** Tide Slam: the ground splits and a crashing wave rolls forward, sweeping foes away */
  [W.REEF]: { cd: 120, wear: 3, run(p) {
    const dim = p.dimension;
    const fwd = flatForward(p);
    const r = right(fwd);
    const start = groundAt(dim, p.location, 0.5, 6);
    particle(dim, FX.ringCyan, start);
    particle(dim, FX.spray, start);
    sound(dim, "vorthanax.tide_slam", start, 1.6, 1.0);
    shake(dim, start, 16, 0.45, 0.6);
    const done = new Set();
    for (let k = 1; k <= 6; k++) {
      system.runTimeout(() => {
        const at = groundAt(dim, add(start, mul(fwd, k * 2.2)), 3, 8);
        const half = 1.2 + k * 0.35;
        for (const sgn of [-1, 0, 1]) particle(dim, FX.wave, add(at, mul(r, sgn * half)));
        if (k % 2) particle(dim, FX.spray, at);
        for (const e of foes(p, add(at, V(0, 0.8, 0)), half + 1.2)) {
          if (done.has(e.id)) continue;
          done.add(e.id);
          hit(p, e, 14);
          launch(e, start, 1.3, 0.45);
          safe(() => e.extinguishFire());
          particle(dim, FX.spray, centerOf(e));
        }
      }, k * 2);
    }
  } },

  /** Geyser Call: steam geysers burst beneath up to three foes in view; the sea grants Conduit Power */
  [W.TIDE]: { cd: 100, wear: 2, run(p) {
    const dim = p.dimension;
    const eye = p.getHeadLocation();
    const targets = foes(p, p.location, 24).filter((e) => inCone(p, e, 24, 40))
      .sort((a, b) => dist(a.location, p.location) - dist(b.location, p.location)).slice(0, 3);
    let spots = targets.map((e) => e.location);
    if (!spots.length) {
      const dir = p.getViewDirection();
      spots = [add(eye, mul(dir, rayDist(dim, eye, dir, 20)))];
    }
    safe(() => p.addEffect("conduit_power", 400, { amplifier: 0, showParticles: false }));
    sound(dim, "vorthanax.cw.vent", eye, 0.8, 1.5);
    particle(dim, FX.chargeCyan, tipOf(p));
    spots.forEach((s, i) => {
      const at = groundAt(dim, s, 2, 12);
      for (let k = 0; k < 4; k++) system.runTimeout(() => particle(dim, FX.geyserWarn, at), k * 3 + i * 2);
      system.runTimeout(() => {
        particle(dim, FX.geyser, at);
        particle(dim, FX.steam, add(at, V(0, 1, 0)));
        particle(dim, FX.ringCyan, at);
        sound(dim, "vorthanax.cw.vent", at, 1.2, 1.3);
        sound(dim, "random.splash", at, 1.0, 0.8);
        for (const e of foes(p, add(at, V(0, 1, 0)), 2.6)) {
          hit(p, e, 13, EntityDamageCause.magic);
          launch(e, at, 0.1, 1.25);
        }
      }, 14 + i * 3);
    });
  } },

  // ============================================================ the tyrant arms (Skarnox)
  /** Fission Rend: a toxic cleave, then a line of fission crystals tears out of the ground */
  [W.CLEAVER]: { cd: 100, wear: 3, run(p) {
    const dim = p.dimension;
    const fwd = flatForward(p);
    const c = add(p.location, V(0, 1.1, 0));
    const start = p.location;
    slashArc(dim, add(c, mul(fwd, 0.5)), fwd, 4.2, -60, 60, -1.0, FX.fisArc, 1.2);
    sound(dim, "vorthanax.slash", c, 1.2, 0.7);
    sound(dim, "vorthanax.fission_blast", c, 0.6, 1.4);
    for (const e of foes(p, c, 7)) {
      if (!inCone(p, e, 7, 60)) continue;
      hit(p, e, 16);
      launch(e, p.location, 0.7, 0.3);
      irradiate(e);
      particle(dim, FX.fisSpark, centerOf(e));
    }
    const done = new Set();
    for (let k = 1; k <= 5; k++) {
      system.runTimeout(() => {
        const at = groundAt(dim, add(start, mul(fwd, 1.5 + k * 2.2)), 3, 8);
        particle(dim, FX.crystal, at);
        particle(dim, FX.crystalFlash, add(at, V(0, 0.8, 0)));
        sound(dim, "random.glass", at, 0.9, 0.55 + k * 0.05);
        sound(dim, "vorthanax.quake", at, 0.6, 1.4);
        for (const e of foes(p, add(at, V(0, 1, 0)), 2.4)) {
          if (done.has(e.id)) continue;
          done.add(e.id);
          hit(p, e, 10, EntityDamageCause.magic);
          launch(e, at, 0.2, 0.9);
          irradiate(e);
        }
      }, 3 + k * 3);
    }
  } },

  /** Fission Beam: charge for a moment, then pour a green beam wherever you look for a second and a half */
  [W.BLASTER]: { cd: 120, wear: 2, run(p) {
    const dim = p.dimension;
    sound(dim, "vorthanax.beam_charge", p.location, 0.8, 1.3);
    safe(() => p.addEffect("slowness", 48, { amplifier: 1, showParticles: false }));
    for (let k = 0; k < 8; k++) system.runTimeout(() => { if (valid(p)) particle(dim, FX.chargeGreen, tipOf(p)); }, k * 2);
    for (let t = 0; t < 30; t++) {
      system.runTimeout(() => {
        if (!valid(p)) return;
        const eye = p.getHeadLocation();
        const dir = p.getViewDirection();
        const a = tipOf(p);
        const b = add(eye, mul(dir, rayDist(dim, eye, dir, 36)));
        beam(dim, FX.fisHalo, a, b, 0.9);
        beam(dim, FX.fisCore, a, b, 0.34);
        if (t % 6 === 0) sound(dim, "vorthanax.fission_blast", eye, 0.8, 0.9 + t / 60);
        if (t % 4 === 0) particle(dim, FX.toxicPuff, b);
        if (t % 3 === 0) {
          particle(dim, FX.fisSpark, b);
          for (const e of lineFoes(p, a, b, 1.8)) {
            hit(p, e, 4, EntityDamageCause.magic);
            irradiate(e, 40, 0);
          }
        }
      }, 16 + t);
    }
  } },

  /** Meltdown: raise the maul as it glows, then slam down a fission nova that lingers as fallout */
  [W.MELTDOWN]: { cd: 160, wear: 3, run(p) {
    const dim = p.dimension;
    sound(dim, "vorthanax.beam_charge", p.location, 0.9, 0.7);
    for (let k = 0; k < 5; k++) system.runTimeout(() => { if (valid(p)) particle(dim, FX.chargeGreen, add(p.location, V(0, 2.2, 0))); }, k * 2);
    system.runTimeout(() => {
      if (!valid(p)) return;
      const at = groundAt(dim, p.location, 0.5, 6);
      particle(dim, FX.nova, at);
      system.runTimeout(() => particle(dim, FX.nova, add(at, V(0, 0.1, 0))), 3);
      particle(dim, FX.toxicPuff, at);
      particle(dim, FX.fallout, at);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        particle(dim, FX.crystal, add(at, V(Math.cos(a) * 3.2, 0, Math.sin(a) * 3.2)));
      }
      sound(dim, "vorthanax.fission_blast", at, 1.4, 0.7);
      sound(dim, "vorthanax.quake", at, 1.6, 0.9);
      sound(dim, "vorthanax.explode", at, 1.0, 1.2);
      shake(dim, at, 18, 0.6, 0.8);
      for (const e of foes(p, at, 7.5)) {
        const d = dist(e.location, at);
        hit(p, e, 20 * clamp(1.15 - d / 8, 0.4, 1), EntityDamageCause.magic);
        launch(e, at, 1.0, 0.8);
        irradiate(e, 100, 1);
      }
      for (let k = 1; k <= 3; k++) {    // the fallout lingers
        system.runTimeout(() => {
          particle(dim, FX.fallout, at);
          for (const e of foes(p, add(at, V(0, 1, 0)), 5)) hit(p, e, 3, EntityDamageCause.magic);
        }, k * 10);
      }
    }, 10);
  } },
};

world.afterEvents.itemUse.subscribe((ev) => {
  const p = ev.source;
  const it = ev.itemStack;
  if (!it || !valid(p)) return;
  const ab = ABILITY[it.typeId];
  if (!ab) return;
  const key = `${p.id}|${it.typeId}`;
  const now = system.currentTick;
  if ((cooldowns.get(key) ?? 0) > now) return;
  const typeId = it.typeId;
  system.run(() => {
    if (!valid(p)) return;
    const ok = /** @type {boolean | void} */ (ab.run(p));
    if (ok === false) return;
    cooldowns.set(key, now + ab.cd);
    safe(() => it.getComponent("minecraft:cooldown")?.startCooldown(p));
    wear(p, typeId, ab.wear);
  });
});

// ---------------------------------------------------------------- armor: set bonus + wing flight
// Creative-style flight for anyone in the full Hydra set:
//   double-tap Jump (two presses within FLY.TAP ticks, on the ground or in mid-air) takes off and hovers,
//   hold Jump to rise, hold Sneak to sink, move to fly where you face (sprint flies faster),
//   double-tap Jump again to stop (a short slow fall, never fall damage); touching the ground also lands.
// Bedrock players ignore applyImpulse, and applyKnockback REPLACES the player's motion (the client then
// adds its own gravity and drag until the next push). So every tick the script sends the whole velocity
// it wants, eased toward the input target so starts and stops are smooth, and a hover holds an altitude
// target, which also cancels whatever gravity creeps in between pushes.
// (The old elytra glide tied the climb rate to the look pitch: the usual slightly-down look made the very
// first glide tick a dive, looking up stalled into a straight -0.3 drop, the boost the second tap asked
// for sat on a 30-tick cooldown, and sneaking cancelled it. None of that exists here.)
const FLY = {
  TAP: 8,           // max ticks between the two presses of a double tap (0.4 s)
  SPEED: 0.55,      // blocks/tick cruising (11 m/s, creative flight speed)
  SPRINT: 1.05,     // blocks/tick while sprinting
  RISE: 0.5,        // blocks/tick while Jump is held
  SINK: 0.5,        // blocks/tick while Sneak is held
  EASE_H: 0.24,     // per-tick easing toward the horizontal target
  EASE_V: 0.3,      // per-tick easing toward the vertical target
  HOLD: 0.22,       // hover altitude hold: target vy = (holdY - y) * HOLD
  HOLD_MAX: 0.3,
  POP: 0.68,        // take-off beat (vy for POP_T ticks): over 10.5 m/s, the wings' "spread now" cue
  POP_T: 3,
  GRACE: 6,         // ticks after take-off before ground contact lands you
  DROP_SLOW: 30,    // slow-fall ticks after you stop in mid-air
};
/** @type {Map<string, {t:number, vel:{x:number,y:number,z:number}, holdY:number|undefined, fast:boolean, pop:number}>} */
const fliers = new Map();
/** players dropping after a mid-air stop (id -> tick): fall damage is cancelled until they land */
const droppers = new Map();
const landed = new Map();     // dropper id -> tick it touched down
const lastJump = new Map();   // player id -> tick of the last Jump press (double-tap detection)
const heldBtn = new Map();    // `${id}|${button}` -> pressed (fallback when inputInfo can't be read)

function buttonHeld(p, button) {
  const st = safe(() => p.inputInfo.getButtonState(button));
  if (st !== undefined) return st === ButtonState.Pressed;
  return !!heldBtn.get(`${p.id}|${button}`);
}
function moveInput(p) {
  // x > 0 = strafe left, y > 0 = forward (the same convention the pet ride uses)
  const mv = safe(() => p.inputInfo.getMovementVector()) ?? { x: 0, y: 0 };
  return { side: clamp(mv.x, -1, 1), fwd: clamp(mv.y, -1, 1) };
}
function canFly(p) {
  if (!valid(p) || !wearingFullSet(p) || riding(p) || p.isInWater || p.isFlying || p.isGliding) return false;
  const gm = safe(() => p.getGameMode());
  return gm !== GameMode.Creative && gm !== GameMode.Spectator;   // creative players have their own flight
}
function startFlight(p) {
  const v = safe(() => p.getVelocity()) ?? V(0, 0, 0);
  fliers.set(p.id, { t: 0, vel: V(v.x, Math.max(0, v.y), v.z), holdY: undefined, fast: false, pop: FLY.POP_T });
  droppers.delete(p.id);
  landed.delete(p.id);
  safe(() => p.playAnimation(FLY_ANIM, { controller: FLY_CTRL, blendOutTime: 0.25, stopExpression: FLY_STOP }));
  safe(() => p.addEffect("slow_falling", 40, { amplifier: 0, showParticles: false }));
  const dim = p.dimension;
  sound(dim, "vorthanax.wing_flap", p.location, 0.7, 1.25);
  sound(dim, "vorthanax.wing_boost", p.location, 0.6, 1.1);
  particle(dim, FX.ring, add(p.location, V(0, 0.1, 0)));
  for (let i = 0; i < 4; i++) particle(dim, FX.wind, add(p.location, V(rand(-0.8, 0.8), 0.6 + rand(0, 0.8), rand(-0.8, 0.8))));
}
function stopFlight(p, reason = "") {
  fliers.delete(p.id);
  if (!valid(p)) return;
  safe(() => p.playAnimation(FLY_END, { controller: FLY_CTRL, blendOutTime: 0.2 }));
  if (reason === "ground") return;
  // in mid-air: a short slow fall, then you drop; any fall damage is cancelled until you land
  droppers.set(p.id, system.currentTick);
  landed.delete(p.id);
  safe(() => p.addEffect("slow_falling", FLY.DROP_SLOW, { amplifier: 0, showParticles: false }));
  sound(p.dimension, "vorthanax.wing_flap", p.location, 0.45, 0.95);
}
const ease = (a, b, k) => a + (b - a) * k;
function flyTick(p, f) {
  f.t++;
  if (p.isInWater || riding(p) || p.isFlying || p.isGliding) return stopFlight(p, "water");
  if (f.t % 10 === 0 && !wearingFullSet(p)) return stopFlight(p, "armor");
  const jump = buttonHeld(p, InputButton.Jump);
  const sneak = buttonHeld(p, InputButton.Sneak) || !!safe(() => p.isSneaking);   // on touch, sneak is a toggle
  const up = jump && !sneak;
  const down = sneak && !jump;
  if (f.t > FLY.GRACE && p.isOnGround && !up) return stopFlight(p, "ground");
  const loc = p.location;
  // horizontal: creative style, relative to where you face (looking up or down never climbs or dives)
  const inp = moveInput(p);
  const fwd = flatForward(p);
  const left = V(fwd.z, 0, -fwd.x);
  let dir = add(mul(fwd, inp.fwd), mul(left, inp.side));
  const m = Math.min(1, len(dir));
  dir = m > 0.05 ? mul(norm(dir), m) : V(0, 0, 0);
  if (inp.fwd > 0.3 && safe(() => p.isSprinting)) f.fast = true;   // sprint once: stay fast while moving forward
  if (inp.fwd <= 0.1) f.fast = false;
  const speed = f.fast ? FLY.SPRINT : FLY.SPEED;
  // vertical: rise / sink while held, otherwise hold the altitude (no slow sink)
  const top = (safe(() => p.dimension.heightRange.max) ?? 320) - 2;
  let ty;
  if (up) { ty = loc.y < top ? FLY.RISE : 0; f.holdY = undefined; }
  else if (down) { ty = -FLY.SINK; f.holdY = undefined; }
  else {
    if (f.holdY === undefined) f.holdY = Math.min(top, loc.y + Math.max(0, f.vel.y) * 3);   // coast to a stop
    ty = clamp((f.holdY - loc.y) * FLY.HOLD, -FLY.HOLD_MAX, FLY.HOLD_MAX);
  }
  f.vel = V(ease(f.vel.x, dir.x * speed, FLY.EASE_H), ease(f.vel.y, ty, FLY.EASE_V), ease(f.vel.z, dir.z * speed, FLY.EASE_H));
  if (f.pop > 0) {   // the take-off beat
    f.pop--;
    if (!down) f.vel = V(f.vel.x, FLY.POP, f.vel.z);
    if (f.pop === 0) f.holdY = undefined;
  }
  safe(() => p.applyKnockback({ x: f.vel.x, z: f.vel.z }, f.vel.y));
  // keep slow falling on: it softens any tick a push arrives late and rules out fall damage on landing
  if (f.t % 20 === 0) safe(() => p.addEffect("slow_falling", 40, { amplifier: 0, showParticles: false }));
  // wingbeats and wind: quicker beats while climbing, a rush of wind when flying fast
  const dim = p.dimension;
  const hs = hlen(f.vel);
  const beat = up ? 6 : hs > 0.8 ? 16 : 11;
  if (f.t % beat === 0) sound(dim, "vorthanax.wing_flap", loc, up ? 0.5 : 0.32, up ? 1.35 : 1.2 + rand(-0.05, 0.05));
  if (hs > 0.8 && f.t % 24 === 0) sound(dim, "vorthanax.glide_wind", loc, 0.35 + hs * 0.2, 0.9 + hs * 0.1);
  if (f.t % (hs > 0.4 ? 3 : 8) === 0) {
    const back = hs > 0.05 ? mul(norm(V(-f.vel.x, 0, -f.vel.z)), 0.6) : V(0, 0, 0);
    particle(dim, FX.wind, add(loc, add(back, V(rand(-0.7, 0.7), 1.0 + rand(-0.3, 0.4), rand(-0.7, 0.7)))));
  }
  if (up && f.t % 6 === 3) particle(dim, FX.trail, add(loc, V(0, 0.2, 0)));
}

// double tap: take off / land. Each press is timed; two within FLY.TAP ticks toggle the flight. No cooldowns.
world.afterEvents.playerButtonInput.subscribe((ev) => {
  const p = ev.player;
  if (!valid(p)) return;
  const now = system.currentTick;
  const prev = lastJump.get(p.id);
  if (prev !== undefined && now - prev <= FLY.TAP) {
    lastJump.delete(p.id);   // a third press starts a new double tap
    if (fliers.has(p.id)) stopFlight(p, "toggle");
    else if (canFly(p)) startFlight(p);
    return;
  }
  lastJump.set(p.id, now);
}, { buttons: [InputButton.Jump], state: ButtonState.Pressed });
// remember held buttons from the events too, in case a client's input info can't be read
world.afterEvents.playerButtonInput.subscribe((ev) => {
  if (!valid(ev.player)) return;
  heldBtn.set(`${ev.player.id}|${ev.button}`, ev.newButtonState === ButtonState.Pressed);
}, { buttons: [InputButton.Jump, InputButton.Sneak] });
// never fall damage from the wings: while flying, and after a mid-air stop until you land
world.beforeEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  if (ev.damageSource.cause !== EntityDamageCause.fall || e.typeId !== "minecraft:player") return;
  if (fliers.has(e.id) || droppers.has(e.id)) ev.cancel = true;
});

function setBonus(p) {
  safe(() => p.addEffect("fire_resistance", 60, { amplifier: 0, showParticles: false }));
  safe(() => p.addEffect("resistance", 60, { amplifier: 1, showParticles: false }));
}
/** lore lines on gear the first time it is held or worn */
function tagLore(p) {
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  if (!eq) return;
  for (const slot of [EquipmentSlot.Mainhand, EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet]) {
    const it = safe(() => eq.getEquipment(slot));
    if (!it || !LORE[it.typeId]) continue;
    if ((safe(() => it.getLore()) ?? []).length > 0) continue;
    safe(() => { it.setLore(LORE[it.typeId]); eq.setEquipment(slot, it); });
  }
}

function gearTick() {
  const t = system.currentTick;
  for (const [id, f] of fliers) {
    const p = world.getEntity(id);
    if (!p || !valid(p)) { fliers.delete(id); continue; }
    try { flyTick(p, f); } catch (_) { fliers.delete(id); }
  }
  for (const [id, since] of droppers) {   // dropping after a mid-air stop: done a few ticks after landing (or 30 s)
    const p = world.getEntity(id);
    if (!p || !valid(p) || t - since > 600) { droppers.delete(id); landed.delete(id); continue; }
    if (!p.isOnGround && !p.isInWater) { landed.delete(id); continue; }
    if (!landed.has(id)) landed.set(id, t);
    else if (t - (landed.get(id) ?? t) > 4) { droppers.delete(id); landed.delete(id); }
  }
  if (t % 20 === 0) {
    for (const p of world.getAllPlayers()) {
      if (!valid(p)) continue;
      if (wearingFullSet(p)) setBonus(p);
      tagLore(p);
    }
  }
}
system.runInterval(() => { try { gearTick(); } catch (_) { } }, 1);
world.afterEvents.playerLeave.subscribe((ev) => {
  fliers.delete(ev.playerId);
  droppers.delete(ev.playerId);
  landed.delete(ev.playerId);
  lastJump.delete(ev.playerId);
  for (const k of heldBtn.keys()) if (k.startsWith(ev.playerId + "|")) heldBtn.delete(k);
  for (const k of cooldowns.keys()) if (k.startsWith(ev.playerId + "|")) cooldowns.delete(k);
});
