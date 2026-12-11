// The v4 landmarks of the Tidewake Sea and the Glowscar Wastes and their towns (world corners; tiled sites list
// their tiles nw, ne, sw, se). realm4.js registers them; the folk and the codex point at them.
import { TIDE, SCAR, V } from "./lib.js";

const tiles = (names, x0, y, z0) => names.map((n, i) => [n, V(x0 + (i % 2) * 64, y, z0 + Math.floor(i / 2) * 64)]);
/** the v4 landmarks (world corners). Tiled sites: nw, ne, sw, se */
export const SITES4 = {
  // Tidewake Sea (structure y 0 = world 40)
  brinewatchEast: { dim: TIDE, struct: "brinewatch_east", origin: V(32, 40, -32) },
  brinewatchWest: { dim: TIDE, struct: "brinewatch_west", origin: V(-96, 40, -32) },
  brinewatchNorth: { dim: TIDE, struct: "brinewatch_north", origin: V(-32, 40, -96) },
  coralspire: { dim: TIDE, struct: "coralspire_se", origin: V(-320, 40, -96), centre: V(-320, 64, -96),
    tiles: tiles(["coralspire_nw", "coralspire_ne", "coralspire_sw", "coralspire_se"], -384, 40, -160) },
  flagship: { dim: TIDE, struct: "galleon_flagship", origin: V(-352, 40, -32), centre: V(-320, 66, -18) },
  escort: { dim: TIDE, struct: "galleon_escort", origin: V(-440, 40, -100), centre: V(-416, 62, -87) },
  // Glowscar Wastes (structure y 0 = world 40, ground top 46)
  wardEast: { dim: SCAR, struct: "lastlight_east", origin: V(32, 40, -32) },
  wardWest: { dim: SCAR, struct: "lastlight_west", origin: V(-96, 40, -32) },
  wardNorth: { dim: SCAR, struct: "lastlight_north", origin: V(-32, 40, -96) },
  reactorSpire: { dim: SCAR, struct: "reactor_spire_se", origin: V(352, 40, -160), centre: V(352, 47, -160),
    tiles: tiles(["reactor_spire_nw", "reactor_spire_ne", "reactor_spire_sw", "reactor_spire_se"], 288, 40, -224) },
  crawler: { dim: SCAR, struct: "crawler_wreck", origin: V(200, 40, -40), centre: V(232, 47, -16) },
};
/** the towns: round the arrival sites, nothing hostile spawns inside */
export const TOWNS = {
  [TIDE]: { name: "Brinewatch", center: V(0, 62, -32), radius: 116 },
  [SCAR]: { name: "Last Light", center: V(0, 47, -32), radius: 116 },
};
