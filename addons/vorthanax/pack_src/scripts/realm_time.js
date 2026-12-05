// Fixed realm time. Bedrock keeps one clock for the whole world, so this is done in script: while EVERY online
// player is inside the same realm, the daylight cycle is stopped and the clock is held at that realm's hour
// (the Shattered Rift a starry midnight, the Ember Abyss a red dusk, the Tidewake Sea bright noon, the Glowscar
// Wastes a hazy, sickly late afternoon). The moment that stops being true - someone steps out, players split up,
// or the last one in a realm logs off and someone joins outside it - the clock and the doDayLightCycle gamerule
// are put back exactly as they were when the hold began. What to restore is kept in the world dynamic property
// vtx:timelock, so a reload in the middle of a hold can never leave the Overworld frozen. While players are
// spread over several dimensions the clock is left alone. Weather is not touched (the API cannot read it back).
import { world, system } from "@minecraft/server";
import { RIFT, ABYSS, TIDE, SCAR, safe, valid } from "./lib.js";

const TIMES = new Map([[RIFT, 18000], [ABYSS, 12300], [TIDE, 6000], [SCAR, 10500]]);
/** hold `dim` at `time` (ticks of the day, 0-23999) while every player is in it */
export function registerRealmTime(dim, time) { TIMES.set(dim, ((Math.round(time) % 24000) + 24000) % 24000); }
export function realmTime(dim) { return TIMES.get(dim); }

const KEY = "vtx:timelock";
/** @returns {{ t: number, c: boolean, r: string } | undefined} */
export function timeLock() {
  const raw = safe(() => world.getDynamicProperty(KEY));
  const L = typeof raw === "string" ? safe(() => JSON.parse(raw)) : undefined;
  return L && typeof L.t === "number" ? L : undefined;
}
function setLock(L) { safe(() => world.setDynamicProperty(KEY, L ? JSON.stringify(L) : undefined)); }

function hold(dimId, T) {
  let L = timeLock();
  if (!L) {
    const t = safe(() => world.getAbsoluteTime());
    const c = safe(() => world.gameRules.doDayLightCycle);
    if (typeof t !== "number") return;
    L = { t, c: c !== false, r: dimId };
    setLock(L);
  } else if (L.r !== dimId) {
    L.r = dimId;                     // realm to realm: keep what to restore, change the hour
    setLock(L);
  }
  if (safe(() => world.gameRules.doDayLightCycle) !== false) safe(() => { world.gameRules.doDayLightCycle = false; });
  if (safe(() => world.getTimeOfDay()) !== T) safe(() => world.setTimeOfDay(T));
}
function release(L) {
  safe(() => world.setAbsoluteTime(L.t));
  safe(() => { world.gameRules.doDayLightCycle = L.c; });
  setLock(undefined);
}

export function evaluateTime() {
  const players = world.getAllPlayers().filter((p) => valid(p));
  if (!players.length) return;     // nobody online: nothing to decide until someone joins
  const dims = new Set(players.map((p) => safe(() => p.dimension.id)));
  const only = dims.size === 1 ? [...dims][0] : undefined;
  const T = only !== undefined ? TIMES.get(only) : undefined;
  if (T !== undefined) { hold(only, T); return; }
  const L = timeLock();
  if (L) release(L);
}

world.afterEvents.playerDimensionChange.subscribe(() => system.run(() => { try { evaluateTime(); } catch (_) { } }));
world.afterEvents.playerLeave.subscribe(() => system.run(() => { try { evaluateTime(); } catch (_) { } }));
world.afterEvents.playerSpawn.subscribe(() => system.run(() => { try { evaluateTime(); } catch (_) { } }));
world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { evaluateTime(); } catch (_) { } }, 20);
});
