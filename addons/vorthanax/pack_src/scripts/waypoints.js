// Boss icons on the locator bar. Every living boss gets one EntityWaypoint with its own 16 x 16 head icon
// (textures/ui/vorthanax/wp_<boss>.png), shown on the locator bar of every player in the same dimension within
// 256 blocks (dropped again past 272, or when they change dimension). The icon shrinks with distance. When the boss
// dies or is removed (or unloads) the waypoint is removed from every bar. A full locator bar (count = maxCount)
// or a locator bar error (LocatorBarErrorReason) only skips that player; a texture the client refuses falls back
// to a tinted circle. registerBossWaypoint(typeId, { icon, color }) adds a boss.
import { world, system, EntityWaypoint, WaypointTexture, LocatorBarErrorReason } from "@minecraft/server";
import { NS, safe, valid } from "./lib.js";

export const SHOW_RANGE = 256, DROP_RANGE = 272;
/** @type {Map<string, { icon: string, color: { red: number, green: number, blue: number } }>} */
const DEFS = new Map();
/** typeId -> icon path (textures/ui/...) and the boss's colour (tints the fallback circle) */
export function registerBossWaypoint(typeId, { icon, color }) {
  DEFS.set(typeId, { icon, color: color ?? { red: 1, green: 1, blue: 1 } });
}
const hex = (h) => ({ red: parseInt(h.slice(1, 3), 16) / 255, green: parseInt(h.slice(3, 5), 16) / 255, blue: parseInt(h.slice(5, 7), 16) / 255 });
registerBossWaypoint(`${NS}:ender_hydra`, { icon: "textures/ui/vorthanax/wp_vorthanax", color: hex("#A040E0") });
registerBossWaypoint(`${NS}:ember_hydra`, { icon: "textures/ui/vorthanax/wp_pyrathrax", color: hex("#F07020") });
registerBossWaypoint(`${NS}:titan`, { icon: "textures/ui/vorthanax/wp_gorgauth", color: hex("#E04818") });
registerBossWaypoint(`${NS}:cinderwake`, { icon: "textures/ui/vorthanax/wp_cinderwake", color: hex("#30C8D8") });
registerBossWaypoint(`${NS}:skarnox`, { icon: "textures/ui/vorthanax/wp_skarnox", color: hex("#7CE83C") });
export function bossWaypointDefs() { return new Map(DEFS); }

/** near: full size, then smaller with distance */
function selector(icon) {
  return { textureBoundsList: [
    { lowerBound: 0, upperBound: 64, texture: { path: icon, iconWidth: 1, iconHeight: 1 } },
    { lowerBound: 64, upperBound: 160, texture: { path: icon, iconWidth: 0.8, iconHeight: 0.8 } },
    { lowerBound: 160, texture: { path: icon, iconWidth: 0.6, iconHeight: 0.6 } },
  ] };
}
const WHITE = { red: 1, green: 1, blue: 1 };
const RULES = { showDead: false, showInvisible: true, showSneaking: true };

/** entity id -> { e, wp, shown: Set<player id> } */
const tracked = new Map();
export function trackedBosses() { return tracked; }
function make(e, def) {
  try { return new EntityWaypoint(e, selector(def.icon), RULES, WHITE); } catch (_) { /* texture refused */ }
  try {
    return new EntityWaypoint(e, { textureBoundsList: [{ lowerBound: 0, texture: WaypointTexture.Circle }] }, RULES, def.color);
  } catch (_) { return undefined; }
}
function alive(e) {
  if (!valid(e)) return false;
  const hp = safe(() => e.getComponent("minecraft:health")?.currentValue);
  return hp === undefined || hp > 0;
}
function drop(id) {
  const T = tracked.get(id);
  if (!T) return;
  tracked.delete(id);
  safe(() => T.wp.remove());
}
const warned = new Set();
function show(p, T) {
  const bar = safe(() => p.locatorBar);
  if (!bar) return;
  if (safe(() => bar.hasWaypoint(T.wp))) { T.shown.add(p.id); return; }
  const count = safe(() => bar.count) ?? 0, max = safe(() => bar.maxCount) ?? Infinity;
  if (count >= max) { note(p, "full"); return; }
  try {
    bar.addWaypoint(T.wp);
    T.shown.add(p.id);
  } catch (err) {
    const reason = /** @type {any} */ (err)?.reason;
    if (reason === LocatorBarErrorReason.WaypointAlreadyExists) T.shown.add(p.id);
    else if (reason === LocatorBarErrorReason.WaypointLimitExceeded) note(p, "full");
    // anything else (an invalid waypoint): try again next round
  }
}
function note(p, why) {
  const k = `${p.id}:${why}`;
  if (warned.has(k)) return;
  warned.add(k);
  safe(() => p.sendMessage("§7(Your locator bar is full: a boss marker could not be added.)"));
}
function hide(p, T) {
  T.shown.delete(p.id);
  const bar = safe(() => p.locatorBar);
  if (!bar) return;
  try { bar.removeWaypoint(T.wp); } catch (err) {
    // WaypointNotFound: it is already gone - nothing to do
    if (/** @type {any} */ (err)?.reason !== LocatorBarErrorReason.WaypointNotFound) { /* engine error: ignore */ }
  }
}

function tick() {
  const players = world.getAllPlayers().filter((p) => valid(p));
  const dims = new Set(players.map((p) => p.dimension.id));
  const seen = new Set();
  for (const dimId of dims) {
    const dim = safe(() => world.getDimension(dimId));
    if (!dim) continue;
    for (const [typeId, def] of DEFS) {
      for (const e of safe(() => dim.getEntities({ type: typeId })) ?? []) {
        if (!alive(e)) continue;
        seen.add(e.id);
        if (!tracked.has(e.id)) {
          const wp = make(e, def);
          if (wp) tracked.set(e.id, { e, wp, shown: new Set() });
        }
      }
    }
  }
  for (const [id, T] of tracked) {
    if (!seen.has(id) || !alive(T.e) || !safe(() => T.wp.isValid)) { drop(id); continue; }
    const dimId = safe(() => T.e.dimension.id);
    const at = safe(() => T.e.location);
    for (const p of players) {
      const same = p.dimension.id === dimId && at;
      const d = same ? Math.hypot(p.location.x - at.x, p.location.y - at.y, p.location.z - at.z) : Infinity;
      const has = T.shown.has(p.id);
      if (!has && d <= SHOW_RANGE) show(p, T);
      else if (has && d > DROP_RANGE) hide(p, T);
    }
    for (const pid of [...T.shown]) if (!players.some((p) => p.id === pid)) T.shown.delete(pid);
  }
}

world.afterEvents.entityDie.subscribe((ev) => {
  const id = safe(() => ev.deadEntity.id);
  if (id && tracked.has(id)) drop(id);
});
world.afterEvents.entityRemove.subscribe((ev) => {
  if (tracked.has(ev.removedEntityId)) drop(ev.removedEntityId);
});
world.afterEvents.playerLeave.subscribe((ev) => {
  for (const T of tracked.values()) T.shown.delete(ev.playerId);
});
world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { tick(); } catch (_) { } }, 20);
});
