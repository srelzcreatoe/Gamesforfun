// Shared helpers. Every call into the game is wrapped so one failure never
// breaks the haunting loop.
import { world, system, BlockPermutation, ItemStack, InputPermissionCategory } from "@minecraft/server";

export const EXE_ID = "sonicexe:sonic_exe";
export const ILLUSION_ID = "sonicexe:exe_illusion";
export const TV_ID = "sonicexe:haunted_tv";
export const TENTACLE_ID = "sonicexe:tentacle";
export const PORTAL_ID = "sonicexe:rift_portal";
export const CARTRIDGE_ID = "sonicexe:cursed_cartridge";
export const WHEEL_ID = "sonicexe:config_wheel";

export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const chance = (p) => Math.random() < p;
export const now = () => system.currentTick;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function safe(fn, fallback) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function after(ticks, fn) {
  return system.runTimeout(() => safe(fn), Math.max(0, Math.round(ticks)));
}

export function isValid(e) {
  if (!e) return false;
  try {
    return typeof e.isValid === "function" ? e.isValid() : !!e.isValid;
  } catch {
    return false;
  }
}

export function dist(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function flatDir(from, to) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
}

/** Horizontal unit vector the player is facing. */
export function facing(player) {
  const v = safe(() => player.getViewDirection(), { x: 0, y: 0, z: 1 });
  const len = Math.hypot(v.x, v.z) || 1;
  return { x: v.x / len, z: v.z / len };
}

/** Is the player looking roughly at a location? */
export function isWatching(player, loc, cosLimit = 0.9) {
  return safe(() => {
    const eye = player.getHeadLocation();
    const v = player.getViewDirection();
    const dx = loc.x - eye.x, dy = loc.y - eye.y, dz = loc.z - eye.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    return (v.x * dx + v.y * dy + v.z * dz) / d >= cosLimit;
  }, false);
}

/** True when nothing solid blocks the straight line between two points. */
export function lineOfSight(dim, from, to) {
  return safe(() => {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 0.5) return true;
    const hit = dim.getBlockFromRay(from, { x: dx / d, y: dy / d, z: dz / d }, { maxDistance: d, includePassableBlocks: false, includeLiquidBlocks: false });
    return !hit;
  }, true);
}

const PASSABLE = /short_grass|tall_grass|tallgrass|fern|flower|poppy|dandelion|tulip|orchid|allium|bluet|daisy|cornflower|lily_of_the_valley|deadbush|dead_bush|double_plant|snow_layer|leaf_litter|sapling|vine|torch|button|carpet|pressure_plate|_rail|^minecraft:rail$|red_mushroom$|brown_mushroom$|sonicexe:|light_block|^minecraft:light|dry_grass|wither_rose|eyeblossom|:bush$|firefly_bush|pale_hanging_moss|hanging_roots|glow_lichen|sculk_vein/;
const BAD_GROUND = /leaves|water|lava|fire|magma|cactus|sweet_berry|powder_snow|campfire|barrier/;

export function passable(block) {
  return block.isAir || (!block.isLiquid && PASSABLE.test(block.typeId));
}

export function standable(block) {
  return !block.isAir && !block.isLiquid && !passable(block) && !BAD_GROUND.test(block.typeId);
}

/** Find a spot with solid ground and 3 blocks of headroom near (x, y, z). */
export function findGround(dimension, x, y, z, up = 6, down = 12) {
  const bx = Math.floor(x), bz = Math.floor(z), by = Math.floor(y);
  for (let dy = up; dy >= -down; dy--) {
    const yy = by + dy;
    const blocks = safe(() => [
      dimension.getBlock({ x: bx, y: yy - 1, z: bz }),
      dimension.getBlock({ x: bx, y: yy, z: bz }),
      dimension.getBlock({ x: bx, y: yy + 1, z: bz }),
      dimension.getBlock({ x: bx, y: yy + 2, z: bz }),
    ]);
    if (!blocks || blocks.some((b) => !b)) continue;
    const [below, feet, mid, head] = blocks;
    if (standable(below) && passable(feet) && passable(mid) && passable(head)) {
      return { x: bx + 0.5, y: yy, z: bz + 0.5 };
    }
  }
  return undefined;
}

/** A ground spot `distance` blocks from the player at `angleDeg` from where they look (0 = in front, 180 = behind). */
export function spotAround(player, distance, angleDeg, spreadDeg = 40, tries = 10) {
  const f = facing(player);
  const base = Math.atan2(f.z, f.x);
  const p = player.location;
  for (let i = 0; i < tries; i++) {
    const a = base + ((angleDeg + rand(-spreadDeg, spreadDeg)) * Math.PI) / 180;
    const d = distance * rand(0.85, 1.15);
    const spot = findGround(player.dimension, p.x + Math.cos(a) * d, p.y, p.z + Math.sin(a) * d);
    if (spot) return spot;
  }
  return undefined;
}

export function moveTo(entity, spot, dimension, lookAt) {
  return safe(() => {
    entity.teleport(spot, { dimension, facingLocation: lookAt });
    return true;
  }, false);
}

// ---------------------------------------------------------------- feedback
export function sound(player, id, pitch = 1, volume = 1, location) {
  safe(() => player.playSound(id, location ? { pitch, volume, location } : { pitch, volume }));
}

export function soundAt(dim, id, location, pitch = 1, volume = 1) {
  safe(() => dim.playSound(id, location, { pitch, volume }));
}

export function voice(player, key, location) {
  sound(player, `sonicexe.voice.${key}`, 1, 1, location);
}

export function title(player, text, subtitle = "", stay = 40) {
  safe(() => player.onScreenDisplay.setTitle(text, { subtitle, fadeInDuration: 2, stayDuration: stay, fadeOutDuration: 12 }));
}

export function actionBar(player, text) {
  safe(() => player.onScreenDisplay.setActionBar(text));
}

export function say(player, text) {
  safe(() => player.sendMessage(text));
}

/** EXE speaks in chat (and out loud when a voice line is given). */
export function exeSays(player, text, voiceKey) {
  say(player, `§4<Sonic.exe>§r ${text}`);
  if (voiceKey) voice(player, voiceKey);
}

export function exeWhispers(player, text) {
  say(player, `§8§o<Sonic.exe> whispers to you: ${text}`);
}

export function effect(entity, id, ticks, amplifier = 0) {
  safe(() => entity.addEffect(id, ticks, { amplifier, showParticles: false }));
}

export function clearEffect(entity, id) {
  safe(() => entity.removeEffect(id));
}

let gentle = () => false;
/** main.js tells us when "Flashing lights" is switched off. */
export function setGentleFlashes(fn) {
  gentle = fn;
}

export function fade(player, r, g, b, inT = 0.1, hold = 0.3, outT = 0.6) {
  // "Flashing lights" off: no sudden flashes. Every fade comes in and goes out slowly, and bright ones are dimmer.
  if (safe(gentle, false)) {
    const k = Math.max(r, g, b) > 0.5 ? 0.5 / Math.max(r, g, b) : 1;
    [r, g, b, inT, outT] = [r * k, g * k, b * k, Math.max(inT, 0.3), Math.max(outT, 0.6)];
  }
  safe(() => player.camera.fade({ fadeColor: { red: r, green: g, blue: b }, fadeTime: { fadeInTime: inT, holdTime: hold, fadeOutTime: outT } }));
}

export function redFlash(player) {
  if (safe(gentle, false)) fade(player, 0.3, 0, 0, 0.4, 0.4, 0.9); // a slow red tint instead of a flash
  else fade(player, 0.45, 0, 0, 0.05, 0.25, 0.6);
}

export function particle(dim, id, loc) {
  safe(() => dim.spawnParticle(id, loc));
}

export function glitchBurst(entity) {
  safe(() => particle(entity.dimension, "sonicexe:glitch_burst", entity.location));
}

export function cmd(target, command) {
  try {
    target.runCommand(command);
    return true;
  } catch {
    return false;
  }
}

/** Shake the player's camera (Bedrock /camerashake). */
export function shake(player, intensity = 0.3, seconds = 0.6, type = "rotational") {
  return cmd(player, `camerashake add @s ${Math.min(4, Math.max(0.01, intensity)).toFixed(2)} ${seconds.toFixed(2)} ${type}`);
}

export function setMovement(player, enabled) {
  safe(() => player.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, enabled));
}

/** Stop a player walking but keep sneak and jump working (so they can struggle). */
export function setPinned(player, pinned) {
  const cat = InputPermissionCategory.LateralMovement;
  if (cat !== undefined) safe(() => player.inputPermissions.setPermissionCategory(cat, !pinned));
}

export function setCameraLock(player, locked) {
  safe(() => player.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, !locked));
}

/** Push an entity horizontally along (dx, dz) with strength h, plus an upward kick v. */
export function knock(entity, dx, dz, h, v) {
  safe(() => entity.applyKnockback({ x: dx * h, z: dz * h }, v));
}

// ---------------------------------------------------------------- blocks & items
const permCache = new Map();
/** Resolve the first block permutation that exists on this game version. */
export function perm(...candidates) {
  const key = JSON.stringify(candidates);
  if (permCache.has(key)) return permCache.get(key);
  let found;
  for (const c of candidates) {
    const [id, states] = Array.isArray(c) ? c : [c, undefined];
    found = safe(() => BlockPermutation.resolve(id, states));
    if (found) break;
  }
  permCache.set(key, found);
  return found;
}

export function setBlock(dim, loc, permutation) {
  if (!permutation) return false;
  return safe(() => {
    dim.setBlockPermutation(loc, permutation);
    return true;
  }, false);
}

export function giveItem(player, id, amount = 1) {
  return safe(() => {
    const inv = player.getComponent("minecraft:inventory").container;
    const left = inv.addItem(new ItemStack(id, amount));
    if (left) player.dimension.spawnItem(left, player.location);
    return true;
  }, false);
}

export function prettyItem(typeId) {
  return (typeId || "").replace(/^[a-z_]+:/, "").replace(/_/g, " ");
}

export function isCreative(player) {
  // GameMode values are "Creative" in @minecraft/server 2.x (they were "creative" in 1.x)
  return safe(() => String(player.getGameMode()).toLowerCase() === "creative", false);
}

export function playersIn(dim, location, radius) {
  return safe(() => dim.getPlayers({ location, maxDistance: radius }), []) ?? [];
}

export function allPlayers() {
  return safe(() => world.getAllPlayers(), []) ?? [];
}
