// THE SOULSPIRE EXPANSE - the fifth realm, behind the Soul Key (forged from a heart or core of each of the five
// kaiju). A haunted sky realm of great floating isles of soulspire stone, ashen turf and soul soil, with ashwood
// groves, soul-fire lanterns, chains and soulfalls pouring off the rims into the void, under a cold teal sky.
// It was the sky-court of the Hollow Crown: the arrival isle and its Soul Gateway, a long causeway of black-and-
// violet banners running south past the wreck of a soul galleon and the lamp-wardens' village (a safe zone), the
// ruined Citadel town and, at the end of the road, the Throne Hall where the Wither Lord waits (witherlord.js).
//  * registerRealm() (realm.js) adds the realm to the sky scatter (soul isles + ash clouds round explorers), the
//    landmarks, the fall-out-of-the-world rescue and the ambience; registerRealmPortal() (portals.js) the key;
//  * populate: chests, villagers, the two named folk (their own menus below), and the Ashbound / Sentinel guards
//    posted in the galleon and the Citadel; onSoulPlaced(fn) lets witherlord.js seat the guardian on its throne;
//  * creatures: Ashbound, Gloom Hounds, Soulbound Sentinels and (by night) Soul Wisps, kept rare by low caps;
//  * the realm's own mechanic - SOUL WELLS and WITHER MIST: stand on the glowing core of a Soul Well and its fire
//    wraps you in the Soulflame Ward (45 s: no Wither, Strength I; a well answers each traveller once a minute).
//    Banks of grey-green wither mist drift onto the isles near explorers: unwarded, the mist withers and slows
//    you; walk into it warded and the ward burns it away, leaving Soul Embers behind.
import { world, system, ItemStack, GameMode, StructureRotation } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";
import { NS, SOUL, SITES, V, add, hdist, rand, randInt, safe, valid, particle, sound, slainCount, isTargetablePlayer, groundBelow } from "./lib.js";
import { registerRealm, fillChest } from "./realm.js";
import { registerRealmPortal } from "./portals.js";
import { registerRealmTime } from "./realm_time.js";
import { registerRealmMob, registerSafeZone, inSafeZone } from "./realm_spawns.js";
import { inArena } from "./arena_guard.js";
import { registerCodexPage, recipeText } from "./codex.js";
import { STRUCTS5, META5 } from "./realm5_data.js";

export const SOUL_SITES = [SITES.soulArrival, SITES.soulCauseway, SITES.soulGalleon, SITES.soulVillage, SITES.soulTown, SITES.soulThrone];
const FX = {
  well: `${NS}:soul_well_flame`, wellRing: `${NS}:soul_well_ring`, wellBurst: `${NS}:soul_well_burst`, ward: `${NS}:soul_ward`,
  mist: `${NS}:soul_mist`, mistSkull: `${NS}:soul_mist_skull`, cleanse: `${NS}:soul_cleanse`, cleanseRing: `${NS}:soul_cleanse_ring`,
  mote: `${NS}:soul_mote`,
};
const WELL_BLOCK = `${NS}:soul_well`;
const EMBER = `${NS}:soul_ember`;
const UI = "vtxui";
const ITEM_ICON = (n) => `textures/items/${NS}_${n}`;

// ---------------------------------------------------------------- the realm
/** structure -> world origin of every landmark tile */
const ORIGINS = {};
for (const s of SOUL_SITES) for (const [struct, o] of s.tiles ?? [[s.struct, s.origin]]) ORIGINS[struct] = o;
/** every Soul Well: where you stand on its core (the village's great well has a 3 x 3 core) */
export const WELLS = Object.entries(META5).flatMap(([struct, M]) => {
  const o = ORIGINS[struct];
  if (!o) return [];
  return (M.wells ?? []).map((w) => ({ x: o.x + w[0] + 0.5, y: o.y + w[1], z: o.z + w[2] + 0.5, r: struct === "soul_village" ? 2.2 : 1.3 }));
});

const placedHooks = [];
/** fn(dim, struct, origin) runs after each landmark of the realm is placed (witherlord.js seats its guardian) */
export function onSoulPlaced(fn) { placedHooks.push(fn); }

const GUARDS = { ashbound: `${NS}:ashbound`, sentinel: `${NS}:soul_sentinel` };
const FOLK_NAMES = { soul_keeper: "§3Lamp-Warden Veyla", soul_archivist: "§3Archivist Corvin Hale" };
const FOLK_JOB = { soul_keeper: "cleric", soul_archivist: "librarian" };
function at(origin, p) { return V(origin.x + p[0] + 0.5, origin.y + p[1], origin.z + p[2] + 0.5); }
function resident(dim, loc, prof) {
  const e = safe(() => dim.spawnEntity("minecraft:villager_v2", loc, { spawnEvent: `minecraft:spawn_${prof}`, initialPersistence: true }));
  if (e) safe(() => e.addTag("vtx_resident"));
  return e;
}
function populate(dim, struct, origin, rot) {
  const M = META5[struct];
  if (M && (!rot || rot === StructureRotation.None)) {
    for (const c of M.chests ?? []) {
      const b = safe(() => dim.getBlock(V(origin.x + c[0], origin.y + c[1], origin.z + c[2])));
      if (b) fillChest(b, c[3]);
    }
    for (const v of M.villagers ?? []) resident(dim, at(origin, v), v[3]);
    for (const n of M.npcs ?? []) {
      const e = resident(dim, at(origin, n), FOLK_JOB[n[3]] ?? "cleric");
      if (!e) continue;
      safe(() => e.addTag(`vtx_npc:${n[3]}`));
      safe(() => { e.nameTag = FOLK_NAMES[n[3]] ?? n[3]; });
    }
    for (const g of M.guards ?? []) {
      const id = GUARDS[g[3]];
      const e = id && safe(() => dim.spawnEntity(id, at(origin, g), { initialPersistence: true }));
      if (e) safe(() => e.addTag("vtx_guard"));
    }
  }
  for (const fn of placedHooks) safe(() => fn(dim, struct, origin));
}

export const LOOK5 = {
  title: "§3§lTHE SOULSPIRE EXPANSE", sub: "§7The sky-court of the Hollow Crown", fx: "soul_rift", vortex: "soul_vortex",
  fade: { red: 0.12, green: 0.62, blue: 0.62 }, ambient: "soul_ash", loop: "vorthanax.soul_ambient",
  isles: ["soul_isle_0", "soul_isle_1", "soul_isle_2", "soul_isle_3"], isleW: [4, 3, 2, 3],
  clouds: ["soul_cloud_0", "soul_cloud_1"],
};
registerRealm(SOUL, {
  key: "soul", sites: SOUL_SITES, arrival: SITES.soulArrival, look: LOOK5, sizes: STRUCTS5, salt: 5, tag: "u",
  arena: SITES.soulThrone.center, populate,
});
registerRealmPortal({
  key: `${NS}:soul_key`, realm: SOUL, gate: `${NS}:soul_portal`, name: "Soul Gateway", realmName: "the Soulspire Expanse",
  color: "§3", frame: `${NS}:soulspire_bricks`, accent: `${NS}:soulspire_stone`, base: `${NS}:soulspire_tiles`,
  corner: `${NS}:chiseled_soulspire`, crown: `${NS}:soul_well`, fx: { small: `${NS}:soul_rift_small`, vortex: `${NS}:soul_vortex` },
  sound: "vorthanax.soul_portal",
});
// a cold night with the moon up: the Soul Wisps drift and the soul fire is the only warm light
export const SOUL_TIME = 13800;
registerRealmTime(SOUL, SOUL_TIME);

// the creatures - few of each at a time, so the isles feel haunted rather than crowded
registerRealmMob({ dim: SOUL, typeId: `${NS}:ashbound`, weight: 10, group: [1, 2], cap: 4, minDist: 24, maxDist: 44 });
registerRealmMob({ dim: SOUL, typeId: `${NS}:gloom_hound`, weight: 6, group: [2, 2], cap: 4, minDist: 26, maxDist: 46 });
registerRealmMob({ dim: SOUL, typeId: `${NS}:soul_sentinel`, weight: 3, group: [1, 1], cap: 2, minDist: 28, maxDist: 48 });
registerRealmMob({ dim: SOUL, typeId: `${NS}:soul_wisp`, weight: 4, group: [1, 2], cap: 3, minDist: 20, maxDist: 40, surface: false, night: true });
registerSafeZone(SOUL, SITES.soulVillage.spot, SITES.soulVillage.radius);

// ---------------------------------------------------------------- Soul Wells: the Soulflame Ward
export const WARD_TICKS = 900;          // 45 s
export const WELL_COOL = 1200;          // a well answers each traveller once a minute
const ward = new Map();                 // player id -> tick the ward ends
const wellCool = new Map();             // player id -> tick the wells answer again
export function warded(p) { return valid(p) && (ward.get(p.id) ?? 0) > system.currentTick; }
export function wardLeft(p) { return Math.max(0, (ward.get(p.id) ?? 0) - system.currentTick); }
/** wrap a player in the Soulflame Ward (a Soul Well, or the Lamp-Warden) */
export function grantWard(p, ticks = WARD_TICKS) {
  const now = system.currentTick;
  ward.set(p.id, Math.max(ward.get(p.id) ?? 0, now + ticks));
  safe(() => p.removeEffect("wither"));
  safe(() => p.addEffect("strength", 40, { amplifier: 0, showParticles: false }));
  const l = p.location;
  particle(p.dimension, FX.wellBurst, l);
  particle(p.dimension, FX.wellRing, V(l.x, l.y + 0.1, l.z));
  sound(p.dimension, "vorthanax.soul_well", l, 1.2, 1.0);
  safe(() => p.onScreenDisplay.setActionBar(`§bThe soul fire wraps you: §3§lSoulflame Ward§r§b for ${Math.round(ticks / 20)} s §7(no Wither, Strength I)`));
}
/** the Soul Well a player stands on (or undefined) */
export function wellAt(p) {
  const l = p.location;
  for (const w of WELLS) if (Math.abs(l.y - w.y) < 1.2 && hdist(l, w) < w.r) return w;
  const id = safe(() => p.dimension.getBlock(V(Math.floor(l.x), Math.floor(l.y - 0.3), Math.floor(l.z)))?.typeId);
  return id === WELL_BLOCK ? l : undefined;
}
function wellsTick(p, now) {
  const w = wellAt(p);
  if (w) {
    const ready = wellCool.get(p.id) ?? 0;
    if (now >= ready) {
      wellCool.set(p.id, now + WELL_COOL);
      grantWard(p);
    } else if (beat % 40 === 0 && !warded(p)) {
      safe(() => p.onScreenDisplay.setActionBar(`§7The well's fire is gathering... §3${Math.ceil((ready - now) / 20)} s`));
    }
  }
  if (warded(p)) {
    safe(() => p.removeEffect("wither"));
    safe(() => p.addEffect("strength", 40, { amplifier: 0, showParticles: false }));
    if (beat % 20 === 0) particle(p.dimension, FX.ward, add(p.location, V(0, 1, 0)));
    const left = wardLeft(p);
    if (left > 0 && left <= 10) safe(() => p.onScreenDisplay.setActionBar("§7The Soulflame Ward gutters out."));
  }
}
function wellGlow(players, now) {
  if (beat % 20 !== 0) return;
  for (const w of WELLS) {
    if (!players.some((p) => hdist(p.location, w) < 28 && Math.abs(p.location.y - w.y) < 24)) continue;
    const dim = players[0].dimension;
    particle(dim, FX.well, V(w.x, w.y + 0.1, w.z));
    if (beat % 80 === 0) particle(dim, FX.mote, V(w.x + rand(-1, 1), w.y + 1.5, w.z + rand(-1, 1)));
  }
}

// ---------------------------------------------------------------- wither mist: drifts onto the isles; a ward burns it away
export const MIST = { life: 600, r: 4.5, every: [1400, 2200], near: [10, 22] };
/** @type {{ dim: any, at: {x:number,y:number,z:number}, r: number, t: number, nag: Map<string, number> }[]} */
export const mists = [];
const nextMist = new Map();             // player id -> tick a bank may next drift in near them
function mistSpot(p) {
  const dim = p.dimension;
  for (let tries = 0; tries < 6; tries++) {
    const a = Math.random() * Math.PI * 2, r = rand(MIST.near[0], MIST.near[1]);
    const x = p.location.x + Math.cos(a) * r, z = p.location.z + Math.sin(a) * r;
    const g = groundBelow(dim, V(x, p.location.y + 6, z), 18);
    if (!g || g.liquid) continue;
    const spot = V(x, g.y, z);
    if (inSafeZone(SOUL, spot) || inArena(SOUL, spot)) continue;
    return spot;
  }
  return undefined;
}
/** a bank of wither mist at `spot` (realm events and the tests use it) */
export function spawnMist(dim, spot, life = MIST.life) {
  const m = { dim, at: V(spot.x, spot.y, spot.z), r: MIST.r, t: life, nag: new Map() };
  mists.push(m);
  if (mists.length > 12) mists.shift();
  sound(dim, "vorthanax.wl.mist", spot, 1.5, 1.2);
  return m;
}
function cleanse(m, p) {
  const dim = m.dim;
  m.t = 0;
  particle(dim, FX.cleanse, add(m.at, V(0, 1, 0)));
  particle(dim, FX.cleanseRing, V(m.at.x, m.at.y + 0.1, m.at.z));
  sound(dim, "vorthanax.soul_well", m.at, 1.4, 1.5);
  const n = randInt(1, 2);
  safe(() => dim.spawnItem(new ItemStack(EMBER, n), add(m.at, V(0, 0.6, 0))));
  safe(() => dim.spawnXp(add(m.at, V(0, 0.5, 0)), 12));
  safe(() => p.onScreenDisplay.setActionBar("§bYour ward burns the wither mist away. §7Soul Embers glitter where it hung."));
}
function mistTick(now) {
  for (let i = mists.length - 1; i >= 0; i--) {
    const m = mists[i];
    m.t -= 5;
    if (m.t <= 0) { mists.splice(i, 1); continue; }
    if (beat % 10 === 0) {
      for (let k = 0; k < 3; k++) particle(m.dim, FX.mist, add(m.at, V(rand(-m.r, m.r) * 0.8, rand(0.3, 1.8), rand(-m.r, m.r) * 0.8)));
      if (beat % 40 === 0) particle(m.dim, FX.mistSkull, add(m.at, V(rand(-2, 2), rand(1, 2.5), rand(-2, 2))));
      for (const p of safe(() => m.dim.getPlayers({ location: m.at, maxDistance: m.r + 3 })) ?? []) {
        if (!isTargetablePlayer(p) || hdist(p.location, m.at) > m.r || Math.abs(p.location.y - m.at.y) > 3) continue;
        if (warded(p)) { cleanse(m, p); break; }
        safe(() => p.addEffect("wither", 60, { amplifier: 0 }));
        safe(() => p.addEffect("slowness", 40, { amplifier: 0 }));
        if ((m.nag.get(p.id) ?? -999) < now - 100) {
          m.nag.set(p.id, now);
          safe(() => p.onScreenDisplay.setActionBar("§8The wither mist clings to you... §3a Soul Well's ward would burn it away."));
        }
      }
    }
  }
}
function driftMist(p, now) {
  const next = nextMist.get(p.id);
  if (next === undefined) { nextMist.set(p.id, now + randInt(MIST.every[0], MIST.every[1])); return; }
  if (now < next) return;
  nextMist.set(p.id, now + randInt(MIST.every[0], MIST.every[1]));
  if (!isTargetablePlayer(p) || inSafeZone(SOUL, p.location) || inArena(SOUL, p.location)) return;
  if (mists.filter((m) => hdist(m.at, p.location) < 64).length >= 2) return;
  const spot = mistSpot(p);
  if (spot) spawnMist(p.dimension, spot);
}

// ---------------------------------------------------------------- the Ashbound's bows
// (an aimed arrow every 2-3.5 s at a survivor 4-18 blocks away in plain sight; a bow-bash up close is their own)
export const ARCHERY = { min: 4, max: 18, every: [40, 70], speed: 1.6 };
const nextShot = new Map();            // archer id -> tick
function loose(dim, archer, p) {
  const from = add(archer.location, V(0, 1.5, 0));
  const to = add(p.location, V(0, 1.1, 0));
  const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  if (d < 0.5) return false;
  // line of sight
  const hit = safe(() => dim.getBlockFromRay(from, V((to.x - from.x) / d, (to.y - from.y) / d, (to.z - from.z) / d),
    { maxDistance: d, includeLiquidBlocks: false, includePassableBlocks: false }));
  if (hit) return false;
  const t = d / ARCHERY.speed;
  const vel = V((to.x - from.x) / t, (to.y - from.y) / t + 0.025 * t, (to.z - from.z) / t);   // lifted against the drop
  const a = safe(() => dim.spawnEntity("minecraft:arrow", add(from, V(vel.x * 0.4, vel.y * 0.4, vel.z * 0.4))));
  if (!a) return false;
  const proj = safe(() => a.getComponent("minecraft:projectile"));
  if (proj) {
    safe(() => { proj.owner = archer; });
    safe(() => proj.shoot(vel, { uncertainty: 3 }));
  } else safe(() => a.applyImpulse(vel));
  sound(dim, "random.bow", from, 1, rand(0.8, 1.0));
  return true;
}
function archery(players, now) {
  if (beat % 10 !== 0) return;
  const dim = players[0].dimension;
  const seen = new Set();
  for (const p of players) {
    if (!isTargetablePlayer(p)) continue;
    for (const e of safe(() => dim.getEntities({ type: `${NS}:ashbound`, location: p.location, maxDistance: ARCHERY.max })) ?? []) {
      if (seen.has(e.id) || !valid(e)) continue;
      seen.add(e.id);
      const d = hdist(e.location, p.location);
      if (d < ARCHERY.min) continue;
      if ((nextShot.get(e.id) ?? 0) > now) continue;
      if (loose(dim, e, p)) nextShot.set(e.id, now + randInt(ARCHERY.every[0], ARCHERY.every[1]));
    }
  }
  if (nextShot.size > 200) for (const [id, t] of nextShot) if (t < now - 400) nextShot.delete(id);
}

// (soulTick runs every 5 ticks from whenever the world loaded: its own beat keeps the every-N-ticks checks honest)
let beat = 0;
function soulTick() {
  const now = system.currentTick;
  beat += 5;
  const here = [];
  for (const p of world.getAllPlayers()) {
    if (!valid(p) || safe(() => p.dimension.id) !== SOUL) continue;
    here.push(p);
    wellsTick(p, now);
    driftMist(p, now);
  }
  if (here.length) { wellGlow(here, now); archery(here, now); }
  mistTick(now);
}
world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { soulTick(); } catch (_) { } }, 5);
});
world.afterEvents.playerLeave.subscribe((ev) => { ward.delete(ev.playerId); wellCool.delete(ev.playerId); nextMist.delete(ev.playerId); });

// ---------------------------------------------------------------- the folk: Lamp-Warden Veyla and Archivist Corvin Hale
function container(p) { return safe(() => p.getComponent("minecraft:inventory")?.container); }
function count(p, id) {
  const inv = container(p);
  let n = 0;
  if (inv) for (let i = 0; i < inv.size; i++) { const it = safe(() => inv.getItem(i)); if (it?.typeId === id) n += it.amount; }
  return n;
}
function take(p, id, n) {
  const inv = container(p);
  if (!inv) return;
  for (let i = 0; i < inv.size && n > 0; i++) {
    const it = safe(() => inv.getItem(i));
    if (it?.typeId !== id) continue;
    const k = Math.min(n, it.amount);
    n -= k;
    if (it.amount > k) { it.amount -= k; safe(() => inv.setItem(i, it)); } else safe(() => inv.setItem(i, undefined));
  }
}
function give(p, id, n = 1) {
  const st = safe(() => new ItemStack(id, n));
  if (!st) return false;
  const left = safe(() => container(p)?.addItem(st));
  if (left) safe(() => p.dimension.spawnItem(left, p.location));
  return true;
}
function pay(p, cost) {
  if (safe(() => p.getGameMode()) === GameMode.Creative) return true;
  const missing = cost.filter(([id, n]) => count(p, id) < n);
  if (missing.length) {
    safe(() => p.sendMessage(`§7You still need: ${missing.map(([id, n, name]) => `§f${n - count(p, id)}x ${name}`).join("§7, ")}`));
    sound(p.dimension, "mob.villager.no", p.location, 1, 1);
    return false;
  }
  for (const [id, n] of cost) take(p, id, n);
  return true;
}
async function show(p, form) {
  for (let i = 0; i < 4; i++) {
    const r = await form.show(p);
    if (r.canceled && r.cancelationReason === FormCancelationReason.UserBusy) {
      await new Promise((res) => system.runTimeout(() => res(undefined), 8));
      continue;
    }
    return r;
  }
  return undefined;
}
async function page(p, title, body, back) {
  const r = await show(p, new ActionFormData().title(`${UI}${title}`).body(body).button("§lBack"));
  if (r && !r.canceled && back) back();
}
function compass(dx, dz) {
  const names = ["south", "south-west", "west", "north-west", "north", "north-east", "east", "south-east"];
  return names[((Math.round(Math.atan2(-dx, dz) / (Math.PI / 4)) % 8) + 8) % 8];
}
function directions(p, label, c) {
  const dx = c.x - p.location.x, dz = c.z - p.location.z;
  const d = Math.round(Math.hypot(dx, dz));
  const line = d < 24 ? `${label}§7 is right here.`
    : `${label}§7 lies §f${d}§7 blocks to the §f${compass(dx, dz)}§7 (§f${Math.floor(c.x)}§7, §f${Math.floor(c.z)}§7).`;
  safe(() => p.sendMessage(line));
  safe(() => p.onScreenDisplay.setActionBar(line));
}
const centre = (site) => {
  if (site.center) return site.center;
  const s = STRUCTS5[site.struct] ?? [32, 32, 32];
  return site.spot ?? V(site.origin.x + s[0] / 2, site.origin.y + s[1] / 2, site.origin.z + s[2] / 2);
};
export const COST_CROWN = [[EMBER, 10, "Soul Ember"], ["minecraft:gold_ingot", 4, "Gold Ingot"]];
const COST_LIGHT = [[EMBER, 6, "Soul Ember"]];
const COST_RELIGHT = [[EMBER, 2, "Soul Ember"]];
const costText = (c) => c.map(([, n, name]) => `${n} ${name}`).join(" + ");

const SOUL_FOLK = {
  soul_keeper: {
    title: "§lLamp-Warden Veyla",
    body() {
      return "§7Keep to the light, traveller. Out there the mist is hungry.\n\n"
        + "§7Every §3Soul Well§7 on these isles still holds a little of the old court's fire. Stand on a well's core and it "
        + "wraps you in the §3Soulflame Ward§7: the wither cannot touch you, and the mist burns away where you walk.\n\n"
        + "§7We wardens kept the lamps of the whole sky once. Now we keep this village, and the wells, and our distance "
        + "from the Throne Hall.";
    },
    options: [
      ["§3The Throne Hall\n§8at the end of the causeway", ITEM_ICON("hollow_crown"), (p) => directions(p, "§3The Throne Hall", SITES.soulThrone.center)],
      ["§3The Citadel\n§8the ruined court town", ITEM_ICON("dread_plate"), (p) => directions(p, "§3The Citadel", centre(SITES.soulTown))],
      [`§bRekindle my ward\n§8${costText(COST_RELIGHT)}`, ITEM_ICON("soul_ember"), (p) => {
        if (!pay(p, COST_RELIGHT)) return;
        grantWard(p);
        safe(() => p.sendMessage("§3\"Hold still. There - you'll burn bright a while yet.\""));
      }],
      [`§bBottled soul-light\n§8${costText(COST_LIGHT)} -> 8 Bottles o' Enchanting`, "textures/items/experience_bottle", (p) => {
        if (!pay(p, COST_LIGHT)) return;
        give(p, "minecraft:experience_bottle", 8);
        sound(p.dimension, "random.orb", p.location, 1, 0.8);
      }],
      ["§7Wells and the mist\n§8how to live up here", ITEM_ICON("soul_key"), (p, back) => page(p, "§lWells and the Mist",
        "§3- §7A §3Soul Well§7 is the glowing block in the middle of a ring of tiles. Stand on it: §3Soulflame Ward§7 for 45 s.\n"
        + "§3- §7A well answers each of you once a minute. The great well of this village is the brightest.\n"
        + "§3- §7Grey-green §8wither mist§7 drifts onto the isles. Walk in unwarded and it withers you. Walk in warded "
        + "and it burns away - and it leaves §bSoul Embers§7 behind.\n"
        + "§3- §7Soul Ember Ore glows in the stone of the isles. We trade in embers here.\n"
        + "§3- §7The Ashbound shoot from the ruins. Hounds hunt in pairs. Sentinels are slow - do not trade blows with them.", back)],
    ],
  },
  soul_archivist: {
    title: "§lArchivist Corvin Hale",
    body() {
      const n = slainCount("witherlord");
      return n > 0
        ? `§7You broke him (§f${n}§7 ${n === 1 ? "time" : "times"}). The Hall is quiet, and the archive is finally honest.\n\n`
          + "§7But a crown remembers its head. Bring me Soul Embers and gold and I will make you a §3Hollow Crown§7 - "
          + "set it on the throne altar and he will come back to take it."
        : "§7So you came to see him. Everyone does, once.\n\n"
          + "§7This was the sky-court of the Hollow Crown. Its last emperor would not die: he drank the soul fire of his "
          + "whole court and became the §3§lWither Lord§r§7. The court burned down to Ashbound and Sentinels.\n\n"
          + "§7He sits on his throne at the end of the causeway, cold, as if asleep. He is not asleep.";
    },
    options: [
      ["§3The Throne Hall\n§8where he waits", ITEM_ICON("hollow_crown"), (p) => directions(p, "§3The Throne Hall", SITES.soulThrone.center)],
      [`§3Forge a Hollow Crown\n§8${costText(COST_CROWN)}`, ITEM_ICON("hollow_crown"), (p) => {
        if (slainCount("witherlord") < 1) {
          safe(() => p.sendMessage("§3\"While he still wears the crown, there is nothing to forge. Break him first.\""));
          sound(p.dimension, "mob.villager.no", p.location, 1, 1);
          return;
        }
        if (!pay(p, COST_CROWN)) return;
        give(p, `${NS}:hollow_crown`, 1);
        sound(p.dimension, "random.anvil_use", p.location, 0.8, 0.8);
        sound(p.dimension, "vorthanax.soul_well", p.location, 0.6, 0.6);
        safe(() => p.sendMessage("§3\"Set it on the altar before the throne. Then run, or don't.\" §7- you receive a §3Hollow Crown§7."));
      }],
      ["§7Fighting the Wither Lord\n§8from the archive", ITEM_ICON("dread_plate"), (p, back) => page(p, "§lFighting the Wither Lord",
        "§3- §7His §3heart of soul fire§7 burns in the open cage of his chest. Strike it: it takes double damage. His "
        + "plate and pauldrons take less.\n"
        + "§3- §7The three skulls spit §8wither skulls§7 in turn: left, right, then the crown. Keep moving sideways.\n"
        + "§3- §7When his crown-skull draws the light in, the §bsoul beam§7 follows and sweeps. Run against the sweep, or get in under him.\n"
        + "§3- §7He raises his orb and the dead climb out of sigils on the floor. Break the sigils' wither skeletons fast.\n"
        + "§3- §7When the hall goes dark under the §5eclipse§7, stand on a §3Soul Well§7 - its light is the only shelter.\n"
        + "§3- §7Drink at the hall's four wells: the ward stops his Wither. Bring milk anyway.", back)],
      ["§7The Hollow Crown\n§8the archive's story", ITEM_ICON("soul_ember"), (p, back) => page(p, "§lThe Hollow Crown",
        "§7The court lit the sky with soul fire. Lanterns on every causeway, wells on every isle, galleons sailing the "
        + "clouds between the citadels.\n\n"
        + "§7The fire was never free. Every lantern held a soul, and the court grew rich and cold on them. The last "
        + "emperor feared his own lantern most of all - so he took them all.\n\n"
        + "§7The wells are what is left of the honest fire, kept by the lamp-wardens who ran. The rest of it burns in him.", back)],
    ],
  },
};
async function talk(p, npc, role) {
  const F = SOUL_FOLK[role];
  if (!F || !valid(p)) return;
  if (valid(npc)) sound(npc.dimension, "mob.villager.haggle", npc.location, 1, 0.9);
  const f = new ActionFormData().title(`${UI}${F.title}`).body(F.body());
  for (const [label, icon] of F.options) f.button(label, icon);
  f.button("§lFarewell");
  const r = await show(p, f);
  if (!r || r.canceled || r.selection === undefined || r.selection >= F.options.length) return;
  F.options[r.selection][2](p, () => talk(p, npc, role));
}
world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
  const t = ev.target;
  const role = (safe(() => t.getTags()) ?? []).find((x) => x.startsWith("vtx_npc:"))?.slice(8);
  if (!role || !SOUL_FOLK[role]) return;
  ev.cancel = true;
  const p = ev.player;
  system.run(() => {
    if (valid(t)) particle(t.dimension, FX.mote, add(t.location, V(0, 2.1, 0)));
    talk(p, t, role);
  });
});
export function soulFolk() { return SOUL_FOLK; }

// ---------------------------------------------------------------- the codex
const at3 = (v) => `${Math.floor(v.x)}, ${Math.floor(v.y)}, ${Math.floor(v.z)}`;
registerCodexPage("start", { id: "start:soul", title: "The Final Realm", icon: ITEM_ICON("soul_key"), body: () =>
  "§7When all five kaiju have fallen, their hearts open the last door.\n\n"
  + "§f6. §7A §5Void Heart§7, an §6Ember Heart§7, a §6Titan Core§7, a §bLeviathan Pearl§7 and a §aFission Core§7 forge the "
  + "§3Soul Key§7. Its gateway leads to the §3Soulspire Expanse§7, where the §3§lWither Lord§r§7 waits on his throne - "
  + "already there, the first time you come.\n\n"
  + "§7See §fRealms & Keys§7 and §fThe Kaiju§7 for the details." });
registerCodexPage("realms", { id: "realms:soul", title: "The Soulspire Expanse", icon: ITEM_ICON("soul_key"), body: () =>
  "§7Great floating isles of soulspire stone, ashen turf and soul soil under a cold teal sky, lit by soul-fire lanterns, "
  + "hung with chains and banners, with soulfalls pouring into the void. Soul Ember Ore glows in the stone.\n\n"
  + `§f§lArrival isle§r§7 around ${at3(SITES.soulArrival.spot)} - its gateway leads home. The causeway runs south from it.\n`
  + `§f§lThe lamp-wardens' village§r§7 around ${at3(SITES.soulVillage.spot)}: Lamp-Warden Veyla and Archivist Corvin Hale. Nothing hostile spawns there.\n`
  + `§f§lThe soul galleon§r§7 wreck east of the causeway, around ${at3(centre(SITES.soulGalleon))}: two chests, Ashbound crew.\n`
  + `§f§lThe Citadel§r§7 around ${at3(centre(SITES.soulTown))}: the ruined court town, Sentinels at its gates, eight chests.\n`
  + `§f§lThe Throne Hall§r§7 around ${at3(SITES.soulThrone.center)}: the Wither Lord.\n\n`
  + "§3§lSoul Wells§r§7: stand on the glowing core for the §3Soulflame Ward§7 (45 s: no Wither, Strength I; once a minute).\n"
  + "§8§lWither mist§r§7 drifts onto the isles: it withers the unwarded. Walk into it warded and it burns away, "
  + "leaving 1-2 Soul Embers.\n\n"
  + "§7Its creatures: §8Ashbound§7 archers, §8Gloom Hounds§7 in pairs, §8Soulbound Sentinels§7 and, by night, §8Soul Wisps§7.\n\n"
  + "§3§lSoul Key§r §7(raises its gateway anywhere but the Soulspire Expanse)\n" + recipeText(`${NS}:soul_key`) });
registerCodexPage("portals", { id: "portals:soul", title: "The Soul Key", icon: ITEM_ICON("soul_key"), body: () =>
  "§3§lSoul Key§r§7 - anywhere but the Soulspire Expanse. Soulspire brick frame on a tiled base, chiseled corners and "
  + "a glowing Soul Well crown.\n\n§7Forged from one heart or core of each of the five kaiju: the Void Heart (Vorthanax), "
  + "the Ember Heart (Pyrathrax), the Titan Core (Gorgauth), the Leviathan Pearl (Cinderwake) and the Fission Core (Skarnox)." });
registerCodexPage("folk", { id: "folk:veyla", title: "Lamp-Warden Veyla", icon: ITEM_ICON("soul_ember"), body: () =>
  "§7The keeper of the wells, in the lamp-wardens' village of the Soulspire Expanse.\n\n"
  + "§3- §7Rekindles your Soulflame Ward any time: " + costText(COST_RELIGHT) + ".\n"
  + "§3- §7Bottled soul-light: " + costText(COST_LIGHT) + " for 8 Bottles o' Enchanting.\n"
  + "§3- §7Directions to the Throne Hall and the Citadel, and how to live with the mist." });
registerCodexPage("folk", { id: "folk:corvin", title: "Archivist Corvin Hale", icon: ITEM_ICON("hollow_crown"), body: () =>
  "§7The last archivist of the Hollow Crown's court, in the lamp-wardens' village.\n\n"
  + "§3- §7The story of the Wither Lord, and how to fight him.\n"
  + "§3- §7Once the Wither Lord has fallen: a §3Hollow Crown§7 for " + costText(COST_CROWN) + " (it calls him back). "
  + "It can also be crafted." });
