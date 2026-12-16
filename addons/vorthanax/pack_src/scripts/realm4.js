// THE TIDEWAKE SEA AND THE GLOWSCAR WASTES, v4. This module wires the bigger realms into the shared systems:
//  * landmarks (realm.js places them like the older ones, the towns first):
//      Tidewake  - Brinewatch, a town of four islands (the harbor + three wards round it), the Coralspire (a
//                  coral-and-prismarine spire city, four tiles) and the Drowned Armada (a flagship galleon with a
//                  treasure hold and a half-sunk escort);
//      Glowscar  - Last Light, a walled settlement (the outpost + three wards), the Reactor Spire district (a ruined
//                  city round a cracked reactor spire, four tiles) and the Iron Behemoth (a crashed land-crawler);
//  * the towns are safe zones (realm_spawns.js spawns nothing inside them);
//  * the realm creatures (realm4_mobs.js) spawn through registerRealmMob, a few at a time and never in towns or
//    arenas; the structures post some of them as guards (GUARD_TYPES);
//  * the new folk (realm4_folk.js) get their names and looks (NPC_NAMES / NPC_JOBS);
//  * vents, hot spots, geysers and shelters named in the structure META are handed to the realm mechanics
//    (realm4_zones.js -> tide_life.js and scar_life.js) once their structure is in the world.
import { world } from "@minecraft/server";
import { NS, TIDE, SCAR, V, safe } from "./lib.js";
import { registerRealmSite, onRealmPopulate, NPC_NAMES, NPC_JOBS, GUARD_TYPES } from "./realm.js";
import { registerRealmMob, registerSafeZone, setRealmSpawnLimits } from "./realm_spawns.js";
import { META2 } from "./realm2_data.js";
import { R4_MOBS } from "./realm4_data.js";
import { addZonesFromMeta } from "./realm4_zones.js";
import { SITES4, TOWNS } from "./realm4_sites.js";
import "./realm4_mobs.js";     // the creatures' abilities, sounds and effects
import "./tide_life.js";       // tides, currents, whirlpools and air vents
import "./scar_life.js";       // the rad meter, acid storms and glow geysers
import "./realm4_folk.js";     // the new townsfolk
import "./realm4_codex.js";    // the codex pages for all of the above

// ---------------------------------------------------------------- landmarks
for (const k of ["brinewatchEast", "brinewatchWest", "brinewatchNorth", "wardEast", "wardWest", "wardNorth"]) {
  registerRealmSite(SITES4[k], { early: true });
}
for (const k of ["coralspire", "flagship", "escort", "reactorSpire", "crawler"]) registerRealmSite(SITES4[k]);
for (const [dim, t] of Object.entries(TOWNS)) registerSafeZone(dim, t.center, t.radius);

// ---------------------------------------------------------------- folk and guards
Object.assign(NPC_NAMES, {
  shipwright: "§bShipwright Odo Hask", coral_singer: "§dCoral-Singer Ysolde", lookout: "§3Lookout Teo Marrin",
  medic: "§aMedic Ilsa Brann", scrapwright: "§6Scrapwright Dov Kettle", stormwatch: "§eStormwatcher Ama Reyes",
});
Object.assign(NPC_JOBS, {
  shipwright: "toolsmith", coral_singer: "cleric", lookout: "cartographer",
  medic: "cleric", scrapwright: "weaponsmith", stormwatch: "librarian",
});
for (const n of R4_MOBS) GUARD_TYPES[n] = `${NS}:${n}`;

// ---------------------------------------------------------------- the creatures
// One attempt per explorer every 4 s, and only a third of them go ahead: a handful of creatures at a time,
// spread over the realm, never in a town (safe zone) or a boss arena (realm_spawns.js checks both).
setRealmSpawnLimits({ perPlayer: 4, perDim: 16, chance: 0.35 }, TIDE);
setRealmSpawnLimits({ perPlayer: 4, perDim: 16, chance: 0.35 }, SCAR);
const mob = (dim, n, o) => registerRealmMob({ dim, typeId: `${NS}:${n}`, minDist: 24, maxDist: 44, ...o });
// Tidewake: clackers on the islands and sandbars, eels in the water, sentinels rarely, rays over the waves
mob(TIDE, "reef_clacker", { weight: 10, group: [1, 2], cap: 6 });
mob(TIDE, "lantern_eel", { weight: 8, group: [1, 1], cap: 4, surface: false, water: true });
mob(TIDE, "tide_sentinel", { weight: 3, group: [1, 1], cap: 2 });
mob(TIDE, "gale_ray", { weight: 6, group: [1, 2], cap: 4, surface: false });
// Glowscar: stalkers hunt in pairs, bloaters wander, walkers are rare, mites swarm (but die in one hit)
mob(SCAR, "glowmaw_stalker", { weight: 9, group: [1, 2], cap: 5 });
mob(SCAR, "sludge_bloater", { weight: 6, group: [1, 1], cap: 3 });
mob(SCAR, "scrap_walker", { weight: 4, group: [1, 1], cap: 2 });
mob(SCAR, "fission_mite", { weight: 7, group: [2, 4], cap: 8 });

// ---------------------------------------------------------------- mechanics spots
onRealmPopulate((dim, struct, origin, rot, meta) => {
  const id = dim.id;
  if (id !== TIDE && id !== SCAR) return;
  const fixed = Object.values(SITES4).some((s) => s.struct === struct || s.tiles?.some((t) => t[0] === struct));
  addZonesFromMeta(id, origin, meta, !fixed);
});
// the fixed landmarks already standing from an earlier session
world.afterEvents.worldLoad.subscribe(() => {
  const all = [{ dim: TIDE, struct: "tide_arrival", origin: V(-32, 40, -32) }, { dim: SCAR, struct: "scar_arrival", origin: V(-32, 40, -32) },
    { dim: TIDE, struct: "sunken_citadel", origin: V(256, 40, 96) }, { dim: SCAR, struct: "reactor_vault", origin: V(320, 10, 128) }];
  for (const s of Object.values(SITES4)) {
    if (s.tiles) for (const [struct, origin] of s.tiles) all.push({ dim: s.dim, struct, origin });
    else all.push(s);
  }
  for (const s of all) {
    if (!safe(() => world.getDynamicProperty(`vtx:site:${s.struct}`))) continue;
    const oy = META2[s.struct]?.oy;
    addZonesFromMeta(s.dim, oy !== undefined ? V(s.origin.x, oy, s.origin.z) : s.origin, META2[s.struct]);
  }
});
