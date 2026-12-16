// Spots in the Tidewake Sea and the Glowscar Wastes that the realm mechanics react to, read from the structure META
// (gen_sea.py / gen_scar.py / sea4.py / scar4.py) once a structure is in the world:
//   vent    [x, y, z]        an air vent on the seabed (tide_life.js: a breath of air)
//   hot     [x, y, z, r]     a radiation hot spot (scar_life.js: the rad meter climbs)
//   geyser  [x, y, z]        a glow geyser (scar_life.js: erupts on a cycle and throws you up)
//   shelter [x, y, z, r]     a decontamination shelter (scar_life.js: rads drain fast)
// The fixed landmarks are added again from their own META on every load (once realm.js has placed them); the
// scattered pieces are remembered in a world property (the newest MAX of them).
import { world } from "@minecraft/server";
import { safe } from "./lib.js";

const KINDS = { vents: "vent", hot: "hot", geysers: "geyser", shelters: "shelter" };
const MAX = 240;
const ZONES = new Map();          // dimId -> Map(key -> { kind, x, y, z, r })
const SAVED = new Map();          // dimId -> [[kind, x, y, z, r]...] of scattered pieces
const prop = (dimId) => `vtx:r4z:${dimId}`;

function bucket(dimId) {
  if (!ZONES.has(dimId)) {
    ZONES.set(dimId, new Map());
    // the scattered pieces placed in earlier sessions
    const raw = safe(() => world.getDynamicProperty(prop(dimId)));
    const list = typeof raw === "string" ? safe(() => JSON.parse(raw)) : undefined;
    SAVED.set(dimId, Array.isArray(list) ? list : []);
    for (const z of SAVED.get(dimId)) put(dimId, z[0], z[1], z[2], z[3], z[4]);
  }
  return ZONES.get(dimId);
}
function put(dimId, kind, x, y, z, r) {
  const m = ZONES.get(dimId);
  const k = `${kind}:${x},${y},${z}`;
  if (m.has(k)) return false;
  m.set(k, { kind, x, y, z, r: r ?? 0 });
  return true;
}
/** register one spot (world coordinates); persist: remember it across sessions (scattered pieces) */
export function addZone(dimId, kind, x, y, z, r = 0, persist = false) {
  bucket(dimId);
  if (!put(dimId, kind, x, y, z, r) || !persist) return;
  const list = SAVED.get(dimId);
  list.push([kind, x, y, z, r]);
  while (list.length > MAX) {
    const old = list.shift();
    ZONES.get(dimId).delete(`${old[0]}:${old[1]},${old[2]},${old[3]}`);
  }
  safe(() => world.setDynamicProperty(prop(dimId), JSON.stringify(list)));
}
/** every spot a structure's META names, placed with its corner at `origin` */
export function addZonesFromMeta(dimId, origin, meta, persist = false) {
  if (!meta) return 0;
  let n = 0;
  for (const [key, kind] of Object.entries(KINDS)) {
    for (const s of meta[key] ?? []) {
      addZone(dimId, kind, origin.x + s[0], origin.y + s[1], origin.z + s[2], s[3] ?? 0, persist);
      n++;
    }
  }
  return n;
}
/** the spots of one kind within `range` blocks (horizontally) of `loc` */
export function zonesNear(dimId, kind, loc, range) {
  const out = [];
  for (const z of bucket(dimId).values()) {
    if (z.kind === kind && Math.abs(z.x - loc.x) <= range && Math.abs(z.z - loc.z) <= range
      && Math.hypot(z.x - loc.x, z.z - loc.z) <= range) out.push(z);
  }
  return out;
}
export function zoneCount(dimId, kind) {
  let n = 0;
  for (const z of bucket(dimId).values()) if (!kind || z.kind === kind) n++;
  return n;
}
