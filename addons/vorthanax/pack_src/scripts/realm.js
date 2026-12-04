// The two realms: the Shattered Rift (vorthanax:shattered_rift) and the Ember Abyss
// (vorthanax:ember_abyss). Both are true custom dimensions (JSON dimension files, void
// generation); this module builds their landmarks, scatters floating isles and clouds
// around explorers, handles the keys / gateways that take you there and back, and keeps
// the realms free of vanilla monsters. Stable Script API only.
import { world, system, StructureRotation, GameMode, EntityInitializationCause } from "@minecraft/server";
import { STRUCTS } from "./realm_data.js";
import {
  NS, RIFT, ABYSS, SITES, V, add, sub, mul, dist, hdist, rand, randInt, clamp, safe, valid, particle, sound, shake,
  dirFromYaw, dimOf, later,
} from "./lib.js";

const RIFT_KEY = `${NS}:rift_key`;
const CINDER_KEY = `${NS}:cinder_key`;
const CELL = 96;               // one island cell
const RANGE = 2;               // cells around each explorer kept generated
const REALM_SITES = {
  [RIFT]: [SITES.riftArrival, SITES.riftThrone],
  [ABYSS]: [SITES.abyssArrival, SITES.abyssCaldera, SITES.colossusPit],
};
const LOOK = {
  [RIFT]: { title: "§d§lTHE SHATTERED RIFT", sub: "§7Where the Ender Hydra was born", fx: "rift", fade: { red: 0.6, green: 0.3, blue: 0.9 },
    isles: ["rift_isle_0", "rift_isle_1", "rift_isle_2", "rift_isle_3", "rift_isle_4"], isleW: [4, 4, 3, 2, 3],
    clouds: ["rift_cloud_0", "rift_cloud_1", "rift_cloud_2"], ambient: "rift_motes" },
  [ABYSS]: { title: "§c§lTHE EMBER ABYSS", sub: "§7The forge of the Cinder Hydra", fx: "ember_rift", fade: { red: 0.9, green: 0.35, blue: 0.1 },
    isles: ["abyss_isle_0", "abyss_isle_1", "abyss_isle_2", "abyss_isle_3"], isleW: [4, 3, 2, 3],
    clouds: ["abyss_cloud_0", "abyss_cloud_1"], ambient: "ash_fall" },
};
// vanilla monsters never belong in the realms (Endermen are welcome in the Rift)
const NO_SPAWN = ["minecraft:zombie", "minecraft:husk", "minecraft:drowned", "minecraft:skeleton", "minecraft:stray",
  "minecraft:bogged", "minecraft:creeper", "minecraft:spider", "minecraft:cave_spider", "minecraft:witch",
  "minecraft:zombie_villager_v2", "minecraft:zombie_villager", "minecraft:phantom", "minecraft:slime", "minecraft:silverfish",
  "minecraft:pillager", "minecraft:breeze", "minecraft:rabbit", "minecraft:camel", "minecraft:armadillo"];

export function realmOf(dim) {
  const id = dim && safe(() => dim.id);
  return id === RIFT ? "rift" : id === ABYSS ? "abyss" : undefined;
}
export function arenaCenter(dim) {
  const id = dim && safe(() => dim.id);
  if (id === RIFT) return SITES.riftThrone.altar;
  if (id === ABYSS) return SITES.abyssCaldera.altar;
  return undefined;
}

// ---------------------------------------------------------------- structure placement (one job at a time)
const jobs = [];
let busy = false;
const placedSites = new Set();

function siteKey(site) { return `vtx:site:${site.struct}`; }
function sitePlaced(site) {
  if (placedSites.has(site.struct)) return true;
  if (safe(() => world.getDynamicProperty(siteKey(site)))) { placedSites.add(site.struct); return true; }
  return false;
}
function boxOf(name, origin) {
  const s = STRUCTS[name] ?? [48, 40, 48];
  return { from: origin, to: V(origin.x + s[0] - 1, origin.y + s[1] - 1, origin.z + s[2] - 1) };
}
function queue(job) {
  if (jobs.some((j) => j.id === job.id)) return;
  jobs.push(job);
}
function pump() {
  if (busy || jobs.length === 0) return;
  const job = jobs.shift();
  const dim = dimOf(job.dim);
  if (!dim) return;
  busy = true;
  const area = `vtx_${job.id.replace(/[^a-z0-9_]/gi, "_")}`.slice(0, 60);
  const box = boxOf(job.struct, job.origin);
  const done = () => {
    safe(() => world.tickingAreaManager.removeTickingArea(area));
    busy = false;
  };
  const place = () => {
    try {
      world.structureManager.place(`${NS}:${job.struct}`, dim, job.origin, { rotation: job.rot ?? StructureRotation.None });
      job.ok && job.ok();
    } catch (e) {
      job.tries = (job.tries ?? 0) + 1;
      if (job.tries < 4) jobs.push(job);
      else console.warn(`[Vorthanax] could not place ${job.struct}: ${e}`);
    }
    done();
  };
  let p;
  try {
    p = world.tickingAreaManager.createTickingArea(area, { dimension: dim, from: box.from, to: box.to });
  } catch (_) {
    // no capacity / already exists: fall back to placing if the chunks happen to be loaded
    if (safe(() => dim.isChunkLoaded(box.from) && dim.isChunkLoaded(box.to))) place();
    else { jobs.push(job); done(); }
    return;
  }
  let finished = false;
  p.then(() => { if (!finished) { finished = true; place(); } }, () => { if (!finished) { finished = true; jobs.push(job); done(); } });
  // never wait forever on a ticking area
  later(() => { if (!finished) { finished = true; jobs.push(job); done(); } }, 200);
}

function ensureSites(dimId) {
  for (const site of REALM_SITES[dimId] ?? []) {
    if (sitePlaced(site)) continue;
    queue({ id: `site_${site.struct}`, dim: dimId, struct: site.struct, origin: site.origin,
      ok: () => { placedSites.add(site.struct); safe(() => world.setDynamicProperty(siteKey(site), true)); } });
  }
}

// ---------------------------------------------------------------- isles + clouds around explorers
const cells = { [RIFT]: new Set(), [ABYSS]: new Set() };
const cellsLoaded = { [RIFT]: false, [ABYSS]: false };
function loadCells(dimId) {
  if (cellsLoaded[dimId]) return;
  cellsLoaded[dimId] = true;
  const raw = safe(() => world.getDynamicProperty(`vtx:cells:${dimId}`));
  if (typeof raw === "string" && raw.length) for (const k of raw.split(";")) cells[dimId].add(k);
}
function saveCells(dimId) {
  let s = [...cells[dimId]].join(";");
  if (s.length > 30000) s = s.slice(s.length - 30000).replace(/^[^;]*;/, "");
  safe(() => world.setDynamicProperty(`vtx:cells:${dimId}`, s));
}
function seeded(cx, cz, salt) {
  let h = (cx * 73856093) ^ (cz * 19349663) ^ (salt * 83492791);
  return () => {
    h = (h ^ (h >>> 13)) * 1274126177;
    h ^= h >>> 16;
    return ((h >>> 0) % 100000) / 100000;
  };
}
function nearSite(dimId, from, to, margin = 14) {
  for (const s of REALM_SITES[dimId] ?? []) {
    const b = boxOf(s.struct, s.origin);
    if (from.x - margin <= b.to.x && to.x + margin >= b.from.x && from.z - margin <= b.to.z && to.z + margin >= b.from.z) return true;
  }
  return false;
}
function planCell(dimId, cx, cz) {
  const L = LOOK[dimId];
  const r = seeded(cx, cz, dimId === RIFT ? 1 : 2);
  const out = [];
  const pick = (names, w) => {
    const tot = w.reduce((a, b) => a + b, 0);
    let k = r() * tot;
    for (let i = 0; i < names.length; i++) { k -= w[i]; if (k <= 0) return names[i]; }
    return names[0];
  };
  const rots = [StructureRotation.None, StructureRotation.Rotate90, StructureRotation.Rotate180, StructureRotation.Rotate270];
  if (r() < 0.8) {
    const name = pick(L.isles, L.isleW);
    const s = STRUCTS[name] ?? [40, 30, 40];
    const ox = cx * CELL + Math.floor(r() * Math.max(1, CELL - s[0]));
    const oz = cz * CELL + Math.floor(r() * Math.max(1, CELL - s[2]));
    const oy = 34 + Math.floor(r() * 70);
    out.push({ struct: name, origin: V(ox, oy, oz), rot: rots[Math.floor(r() * 4)] });
  }
  for (let i = 0; i < 2; i++) {
    if (r() < (i === 0 ? 0.6 : 0.3)) {
      const name = L.clouds[Math.floor(r() * L.clouds.length)];
      const s = STRUCTS[name] ?? [30, 10, 30];
      const ox = cx * CELL + Math.floor(r() * Math.max(1, CELL - s[0]));
      const oz = cz * CELL + Math.floor(r() * Math.max(1, CELL - s[2]));
      const oy = (i === 0 ? 118 : 150) + Math.floor(r() * 22);
      out.push({ struct: name, origin: V(ox, oy, oz), rot: rots[Math.floor(r() * 4)] });
    }
  }
  return out.filter((p) => {
    const b = boxOf(p.struct, p.origin);
    return !nearSite(dimId, b.from, b.to);
  });
}
function scatter(p) {
  const dimId = p.dimension.id;
  if (!LOOK[dimId]) return;
  loadCells(dimId);
  const pcx = Math.floor(p.location.x / CELL), pcz = Math.floor(p.location.z / CELL);
  const todo = [];
  for (let dx = -RANGE; dx <= RANGE; dx++) {
    for (let dz = -RANGE; dz <= RANGE; dz++) {
      const k = `${pcx + dx},${pcz + dz}`;
      if (!cells[dimId].has(k)) todo.push([pcx + dx, pcz + dz, dx * dx + dz * dz]);
    }
  }
  todo.sort((a, b) => a[2] - b[2]);
  for (const [cx, cz] of todo.slice(0, 2)) {
    const k = `${cx},${cz}`;
    cells[dimId].add(k);
    saveCells(dimId);
    planCell(dimId, cx, cz).forEach((pl, i) => queue({ id: `c_${dimId === RIFT ? "r" : "a"}_${k}_${i}`, dim: dimId, ...pl }));
  }
}

// ---------------------------------------------------------------- travel
const travelling = new Set();
const portalCool = new Map();

function saveReturn(p) {
  if (realmOf(p.dimension)) return;
  const l = p.location;
  safe(() => p.setDynamicProperty("vtx:return", JSON.stringify({ d: p.dimension.id, x: l.x, y: l.y, z: l.z })));
}
function returnPoint(p) {
  const raw = safe(() => p.getDynamicProperty("vtx:return"));
  if (typeof raw === "string") {
    const r = safe(() => JSON.parse(raw));
    if (r && typeof r.x === "number") return { dim: dimOf(r.d) ?? dimOf("minecraft:overworld"), loc: V(r.x, r.y, r.z), known: true };
  }
  const sp = safe(() => p.getSpawnPoint());
  if (sp) return { dim: sp.dimension, loc: V(sp.x + 0.5, sp.y, sp.z + 0.5), known: true };
  const w = safe(() => world.getDefaultSpawnLocation()) ?? V(0, 100, 0);
  return { dim: dimOf("minecraft:overworld"), loc: V(w.x + 0.5, w.y > 320 ? 200 : w.y, w.z + 0.5), known: w.y <= 320 };
}

function fade(p, col) {
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.35, holdTime: 0.5, fadeOutTime: 1.2 }, fadeColor: col }));
}
function safeLanding(p, secs = 20) {
  safe(() => p.addEffect("slow_falling", secs * 20, { amplifier: 0, showParticles: false }));
  safe(() => p.addEffect("resistance", 100, { amplifier: 4, showParticles: false }));
}

/** take a player to a realm landmark; holds them in place until the ground has been built */
function sendToSite(p, site, opts = {}) {
  if (travelling.has(p.id)) return;
  travelling.add(p.id);
  const dim = dimOf(site.dim);
  if (!dim) { travelling.delete(p.id); return; }
  ensureSites(site.dim);
  const L = LOOK[site.dim];
  fade(p, L.fade);
  sound(p.dimension, "vorthanax.gateway_open", p.location, 2, 1.0);
  later(() => {
    if (!valid(p)) { travelling.delete(p.id); return; }
    const spot = opts.sky ? add(site.spot, V(0, 90, 0)) : site.spot;
    safeLanding(p, opts.sky ? 40 : 12);
    safe(() => p.teleport(spot, { dimension: dim, facingLocation: add(site.spot, V(0, 0, 12)) }));
    let t = 0;
    const id = system.runInterval(() => {
      t++;
      try {
        if (!valid(p)) { system.clearRun(id); travelling.delete(p.id); return; }
        if (t === 4) {
          safe(() => p.onScreenDisplay.setTitle(L.title, { subtitle: L.sub, fadeInDuration: 10, stayDuration: 60, fadeOutDuration: 20 }));
          sound(dim, "vorthanax.realm_ambient", p.location, 1.2, 1.0);
        }
        const below = safe(() => dim.getBlock(V(Math.floor(site.spot.x), Math.floor(site.spot.y) - 1, Math.floor(site.spot.z))));
        const solid = below && !below.isAir;
        if (solid || t > 260) {
          if (!solid) {
            // the island could not be built in time: leave a small platform so nobody falls
            for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
              safe(() => dim.getBlock(V(Math.floor(site.spot.x) + x, Math.floor(site.spot.y) - 1, Math.floor(site.spot.z) + z))?.setType(`${NS}:polished_voidstone`));
            }
          }
          system.clearRun(id);
          travelling.delete(p.id);
          return;
        }
        // hover over the spot while the landmark is built
        if (!opts.sky && p.location.y < site.spot.y - 1.5) safe(() => p.teleport(site.spot, { dimension: dim }));
      } catch (_) { system.clearRun(id); travelling.delete(p.id); }
    }, 1);
  }, 14);
}

function sendHome(p) {
  if (travelling.has(p.id)) return;
  travelling.add(p.id);
  const r = returnPoint(p);
  fade(p, { red: 0.1, green: 0.05, blue: 0.15 });
  sound(p.dimension, "vorthanax.gateway_open", p.location, 2, 0.8);
  later(() => {
    travelling.delete(p.id);
    if (!valid(p) || !r.dim) return;
    if (!r.known) safeLanding(p, 40);
    safe(() => p.teleport(r.loc, { dimension: r.dim }));
  }, 14);
}

/** the key opens a rift in front of the player; everyone standing close travels together */
function openRift(p, toDim) {
  const dim = p.dimension;
  const at = add(add(p.location, mul(dirFromYaw(safe(() => p.getRotation().y) ?? 0), 3)), V(0, 1.4, 0));
  const fx = toDim === ABYSS ? "ember_rift" : "rift";
  const going = toDim ? LOOK[toDim].title : "§7§lHOME";
  if (toDim) ensureSites(toDim);
  sound(dim, "vorthanax.gateway_open", at, 3, toDim === ABYSS ? 0.8 : 1.0);
  sound(dim, "vorthanax.portal", at, 3, 0.8);
  safe(() => p.onScreenDisplay.setActionBar(`§7The air tears open... ${going}`));
  let t = 0;
  const id = system.runInterval(() => {
    t++;
    try {
      if (t % 4 === 0) particle(dim, `${NS}:${fx}_small`, at);
      if (t % 2 === 0) particle(dim, `${NS}:${toDim === ABYSS ? "ember_vortex" : "vortex"}`, sub(at, V(0, 1.2, 0)));
      if (t === 20) shake(dim, at, 16, 0.25, 1.5);
      if (t >= 44) {
        system.clearRun(id);
        const party = (safe(() => dim.getPlayers({ location: at, maxDistance: 5 })) ?? []).filter((q) => valid(q));
        if (!party.some((q) => q.id === p.id) && valid(p)) party.push(p);
        for (const q of party) {
          if (toDim) {
            saveReturn(q);
            sendToSite(q, toDim === RIFT ? SITES.riftArrival : SITES.abyssArrival);
          } else sendHome(q);
        }
      }
    } catch (_) { system.clearRun(id); }
  }, 1);
}

const keyCool = new Map();
world.afterEvents.itemUse.subscribe((ev) => {
  const id = ev.itemStack?.typeId;
  if (id !== RIFT_KEY && id !== CINDER_KEY) return;
  const p = ev.source;
  const now = system.currentTick;
  if ((keyCool.get(p.id) ?? -999) > now - 80) return;
  keyCool.set(p.id, now);
  const here = p.dimension.id;
  system.run(() => {
    if (id === RIFT_KEY) {
      if (here === RIFT) openRift(p, undefined);           // Rift -> home
      else if (here === ABYSS) openRift(p, RIFT);          // Abyss -> Rift
      else openRift(p, RIFT);                              // anywhere else -> Rift
    } else {
      if (here === ABYSS) openRift(p, RIFT);
      else if (here === RIFT) openRift(p, ABYSS);
      else safe(() => p.sendMessage("§6The Cinder Key only burns inside the Shattered Rift. Travel there with a Rift Key first."));
    }
  });
});

// Riftfruit grows on the Rift isles: eating one mends you and makes the fall between isles gentle.
world.afterEvents.itemCompleteUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== `${NS}:riftfruit`) return;
  const p = ev.source;
  if (!valid(p)) return;
  safe(() => p.addEffect("regeneration", 200, { amplifier: 1, showParticles: true }));
  safe(() => p.addEffect("slow_falling", 400, { amplifier: 0, showParticles: false }));
  safe(() => p.dimension.spawnParticle(`${NS}:rift_motes`, { x: p.location.x, y: p.location.y + 1, z: p.location.z }));
});

// ---------------------------------------------------------------- per-player realm upkeep
function realmTick() {
  for (const p of world.getAllPlayers()) {
    if (!valid(p)) continue;
    const dim = p.dimension;
    const dimId = dim.id;
    if (dimId !== RIFT && dimId !== ABYSS) continue;
    const l = p.location;
    // falling out of the sky
    if (l.y < 2 && !travelling.has(p.id)) {
      if (dimId === RIFT) {
        const r = returnPoint(p);
        travelling.add(p.id);
        safeLanding(p, 45);
        safe(() => p.teleport(V(l.x / 8 + r.loc.x, 300, l.z / 8 + r.loc.z), { dimension: dimOf("minecraft:overworld") }));
        later(() => travelling.delete(p.id), 20);
        safe(() => p.onScreenDisplay.setActionBar("§dYou fell through the Rift... back into the Overworld sky."));
      } else {
        sendToSite(p, SITES.riftArrival, { sky: true });
      }
      continue;
    }
    // gateways back
    const now = system.currentTick;
    if ((portalCool.get(p.id) ?? -999) < now - 60) {
      const feet = safe(() => dim.getBlock(V(Math.floor(l.x), Math.floor(l.y), Math.floor(l.z)))?.typeId);
      const head = safe(() => dim.getBlock(V(Math.floor(l.x), Math.floor(l.y + 1), Math.floor(l.z)))?.typeId);
      if (feet === `${NS}:rift_portal` || head === `${NS}:rift_portal`) { portalCool.set(p.id, now); sendHome(p); continue; }
      if (feet === `${NS}:cinder_portal` || head === `${NS}:cinder_portal`) {
        portalCool.set(p.id, now);
        sendToSite(p, SITES.riftArrival);
        continue;
      }
    }
    ensureSites(dimId);
    scatter(p);
    // ambience
    if (now % 10 === 0) particle(dim, `${NS}:${LOOK[dimId].ambient}`, add(l, V(rand(-6, 6), rand(2, 7), rand(-6, 6))));
    if (now % 600 === 0 && Math.random() < 0.6) sound(dim, "vorthanax.realm_ambient", add(l, V(rand(-8, 8), 4, rand(-8, 8))), 0.8, rand(0.85, 1.1));
  }
}

// keep the realms free of vanilla monsters
world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  if (!valid(e) || ev.cause !== EntityInitializationCause.Spawned) return;
  const d = safe(() => e.dimension.id);
  if (d !== RIFT && d !== ABYSS) return;
  if (!NO_SPAWN.includes(e.typeId) && !(d === ABYSS && e.typeId === "minecraft:enderman")) return;
  safe(() => e.remove());
});

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { realmTick(); } catch (e) { } }, 5);
  system.runInterval(() => { try { pump(); } catch (e) { busy = false; } }, 10);
});
