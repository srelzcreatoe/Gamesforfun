// Rings: the one thing that works in your favour, just like in his games.
// Carry rings and a hit from Sonic.exe, Xoniezer or anything of theirs doesn't hurt you:
// your rings burst out around you instead. Grab them back before they blink away.
// Rings come from crafting (1 gold ingot = 8), their worlds' chests, surviving hunts and killing them.
import { world, system, ItemStack } from "@minecraft/server";
import { rand, safe, after, isValid, now, sound, actionBar, particle } from "./util.js";

export const RING_ID = "sonicexe:ring";
const OURS = new Set([
  "sonicexe:sonic_exe", "sonicexe:xoniezer", "sonicexe:tentacle", "sonicexe:flesh_tentacle", "sonicexe:bone_spike",
  "sonicexe:exe_illusion", "sonicexe:x_illusion",
]);
const iframes = new Map(); // player id -> tick until which their hits are ignored

function inventoryOf(player) {
  return safe(() => player.getComponent("minecraft:inventory")?.container);
}

export function ringCount(player) {
  const c = inventoryOf(player);
  if (!c) return 0;
  let n = 0;
  for (let i = 0; i < (safe(() => c.size, 0) ?? 0); i++) {
    const it = safe(() => c.getItem(i));
    if (it && it.typeId === RING_ID) n += it.amount;
  }
  return n;
}

export function giveRings(player, n) {
  const c = inventoryOf(player);
  let left = n;
  while (left > 0) {
    const k = Math.min(64, left);
    const rest = c ? safe(() => c.addItem(new ItemStack(RING_ID, k))) : new ItemStack(RING_ID, k);
    if (rest) safe(() => player.dimension.spawnItem(rest, player.location));
    left -= k;
  }
}

function takeAllRings(player) {
  const c = inventoryOf(player);
  let n = 0;
  if (!c) return 0;
  for (let i = 0; i < (safe(() => c.size, 0) ?? 0); i++) {
    const it = safe(() => c.getItem(i));
    if (it && it.typeId === RING_ID) {
      n += it.amount;
      safe(() => c.setItem(i, undefined));
    }
  }
  return n;
}

/** Rings burst out of a spot and blink away after a while unless picked up. */
export function scatterRings(dim, loc, n, vanishTicks = 180) {
  const items = [];
  const shown = Math.min(n, 24);
  for (let i = 0; i < shown; i++) {
    const amount = Math.floor(n / shown) + (i < n % shown ? 1 : 0);
    if (amount <= 0) continue;
    const it = safe(() => dim.spawnItem(new ItemStack(RING_ID, amount), { x: loc.x, y: loc.y + 1, z: loc.z }));
    if (!it) continue;
    const a = (i / shown) * Math.PI * 2 + rand(-0.2, 0.2);
    const sp = rand(0.25, 0.45);
    safe(() => it.applyImpulse({ x: Math.cos(a) * sp, y: rand(0.25, 0.45), z: Math.sin(a) * sp }));
    items.push(it);
  }
  if (vanishTicks) after(vanishTicks, () => { for (const it of items) if (isValid(it)) safe(() => it.remove()); });
}

function loseRings(player) {
  const n = takeAllRings(player);
  if (n <= 0) return;
  iframes.set(player.id, now() + 30);
  scatterRings(player.dimension, player.location, n);
  sound(player, "sonicexe.fx.ring_loss", 1, 1);
  particle(player.dimension, "sonicexe:rift_sparks", { x: player.location.x, y: player.location.y - 1, z: player.location.z });
  actionBar(player, `§eRINGS: 0  §7(you dropped ${n}, grab them!)`);
}

export function setupRings() {
  world.beforeEvents.entityHurt.subscribe((ev) => {
    const p = ev.hurtEntity;
    if (p?.typeId !== "minecraft:player") return;
    const src = ev.damageSource?.damagingEntity;
    if (!src || !OURS.has(src.typeId)) return;
    if ((iframes.get(p.id) ?? 0) > now()) {
      ev.cancel = true;
      return;
    }
    if (ringCount(p) <= 0) return;
    ev.cancel = true;
    iframes.set(p.id, now() + 30);
    system.run(() => isValid(p) && loseRings(p));
  });
}

export function ringsBar(player) {
  const n = ringCount(player);
  return n > 0 ? `§eRINGS: ${n}` : "§cRINGS: 0";
}

