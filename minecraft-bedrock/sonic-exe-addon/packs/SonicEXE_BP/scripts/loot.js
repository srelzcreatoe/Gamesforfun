// God loot: what waits in their worlds' chests, and the two cursed items you can find there.
//   Corrupted Chaos Emerald (Sonic.exe)  - his powers, one per level, up to omnipotence (chaos.js). He feels every use.
//   Xoniezer's Eye                       - blink where you look and pull nearby monsters on strings.
import { system, ItemStack, EnchantmentTypes } from "@minecraft/server";
import { randInt, pick, chance, safe, after, isValid, sound, actionBar, effect, particle, perm, setBlock } from "./util.js";
import { useChaosEmerald } from "./chaos.js";

export const EMERALD_ID = "sonicexe:dark_emerald";
export const EYE_ID = "sonicexe:void_eye";

// ---------------------------------------------------------------- items
function enchant(item, list) {
  const comp = safe(() => item.getComponent("minecraft:enchantable"));
  if (!comp) return item;
  for (const [id, level] of list) {
    const type = safe(() => EnchantmentTypes.get(id));
    if (!type) continue;
    safe(() => comp.addEnchantment({ type, level: Math.min(level, type.maxLevel) }));
  }
  return item;
}

function make(id, amount = 1, name, lore, enchants) {
  const item = safe(() => new ItemStack(id, amount));
  if (!item) return undefined;
  if (name) safe(() => { item.nameTag = name; });
  if (lore) safe(() => item.setLore(lore));
  if (enchants) enchant(item, enchants);
  return item;
}

const ARMOR = ["protection", 4], UNB = ["unbreaking", 3], MEND = ["mending", 1];
const GEAR = {
  helmet: (w) => make("minecraft:netherite_helmet", 1, w === "x" ? "§5Crown of Strings" : "§4Crown of the Fallen", [w === "x" ? "§8It sees what you see." : "§8Still warm."],
    [ARMOR, UNB, MEND, ["respiration", 3], ["aqua_affinity", 1]]),
  chest: (w) => make("minecraft:netherite_chestplate", 1, w === "x" ? "§5Puppet's Heart" : "§4Ribcage of a God", ["§8Taken from his world."], [ARMOR, UNB, MEND]),
  legs: (w) => make("minecraft:netherite_leggings", 1, w === "x" ? "§5Strings of the Void" : "§4Legs That Never Stop", ["§8Taken from his world."], [ARMOR, UNB, MEND, ["swift_sneak", 3]]),
  boots: (w) => make("minecraft:netherite_boots", 1, w === "x" ? "§5Steps Without Sound" : "§4Too Fast for You", ["§8Taken from his world."],
    [ARMOR, UNB, MEND, ["feather_falling", 4], ["depth_strider", 3], ["soul_speed", 3]]),
  sword: (w) => make("minecraft:netherite_sword", 1, w === "x" ? "§5No Remorse" : "§4EXE's Requiem", [w === "x" ? "§8He felt nothing. Neither will they." : "§8I AM GOD"],
    [["sharpness", 5], ["looting", 3], ["fire_aspect", 2], ["knockback", 2], UNB, MEND]),
  pickaxe: (w) => make("minecraft:netherite_pickaxe", 1, w === "x" ? "§5Gravedigger" : "§4Dig Your Own Grave", ["§8Taken from his world."],
    [["efficiency", 5], ["fortune", 3], UNB, MEND]),
  axe: (w) => make("minecraft:netherite_axe", 1, w === "x" ? "§5The Severing" : "§4Splitter", ["§8Taken from his world."], [["sharpness", 5], ["efficiency", 5], UNB, MEND]),
  bow: (w) => make("minecraft:bow", 1, w === "x" ? "§5The Last String" : "§4Can't Miss", ["§8Taken from his world."],
    [["power", 5], ["punch", 2], ["flame", 1], ["infinity", 1], UNB]),
  mace: (w) => make("minecraft:mace", 1, w === "x" ? "§5Kneel" : "§4Ground Zero", ["§8Taken from his world."], [["density", 5], ["wind_burst", 3], UNB, MEND]),
  trident: (w) => make("minecraft:trident", 1, "§4Drowned Prayer", ["§8Taken from his world."], [["loyalty", 3], ["impaling", 5], ["channeling", 1], UNB, MEND]),
};

const opItem = (w) => w === "x"
  ? make(EYE_ID, 1, undefined, ["§8Use: blink where you look,", "§8and pull everything near you on strings.", "§5He can see through it too."])
  : make(EMERALD_ID, 1, undefined, ["§7Level §c1§7/8", "§8Use: unleash it. Sneak + use: choose.", "§8It grows every time you use it.", "§4Every use, he gets closer."]);

const stack = (id, a, b) => make(id, randInt(a, b));

/** The contents of one chest. tier: "god" (the altar / throne room), "cache" (scattered across his world),
 *  "zone_main" (the heart of one of his zones in the Overworld) or "zone" (the rest of a zone). */
function chestContents(tier, w, slot) {
  const out = [];
  if (tier === "god") {
    // the four god chests share a full kit between them
    if (slot === 0) out.push(GEAR.helmet(w), GEAR.chest(w), GEAR.legs(w), GEAR.boots(w), stack("minecraft:totem_of_undying", 1, 2));
    if (slot === 1) out.push(GEAR.sword(w), GEAR.pickaxe(w), GEAR.axe(w), GEAR.bow(w), make("minecraft:arrow", 1), chance(0.5) ? GEAR.mace(w) : GEAR.trident(w));
    if (slot === 2) out.push(stack("minecraft:enchanted_golden_apple", 3, 6), stack("minecraft:golden_carrot", 16, 32), stack("minecraft:experience_bottle", 32, 64),
      stack("minecraft:totem_of_undying", 1, 2), stack("minecraft:ender_pearl", 8, 16), stack("sonicexe:ring", 48, 64));
    if (slot === 3) {
      out.push(stack("minecraft:netherite_ingot", 3, 6), stack("minecraft:diamond_block", 4, 9), stack("minecraft:emerald_block", 3, 8),
        make("minecraft:nether_star", 1), opItem(w));
      out.push(w === "x" ? make("minecraft:elytra", 1, "§5Wings Made of Strings", ["§8Taken from his world."], [UNB, MEND]) : make("minecraft:beacon", 1));
    }
  } else if (tier === "zone_main") {
    // the treasure at the heart of one of his zones: two pieces of his kit, and maybe the cursed item itself
    const keys = Object.keys(GEAR);
    const a = pick(keys);
    let b = pick(keys);
    if (b === a) b = pick(keys);
    out.push(GEAR[a](w), GEAR[b](w), stack("minecraft:enchanted_golden_apple", 1, 3), make("minecraft:totem_of_undying", 1),
      stack("minecraft:diamond", 6, 14), stack("minecraft:netherite_ingot", 1, 2), stack("minecraft:experience_bottle", 16, 32),
      stack("sonicexe:ring", 24, 48));
    if (chance(0.3)) out.push(opItem(w));
  } else if (tier === "zone") {
    const pool = [
      () => stack("minecraft:diamond", 3, 9), () => stack("minecraft:emerald", 8, 20), () => stack("minecraft:golden_apple", 2, 5),
      () => stack("minecraft:enchanted_golden_apple", 1, 1), () => stack("minecraft:netherite_scrap", 1, 3), () => stack("minecraft:ender_pearl", 4, 10),
      () => stack("minecraft:experience_bottle", 10, 24), () => stack("minecraft:golden_carrot", 8, 20), () => make("minecraft:totem_of_undying", 1),
      () => stack("sonicexe:ring", 12, 32), () => stack("sonicexe:ring", 12, 32), () => GEAR[pick(Object.keys(GEAR))](w),
      () => stack("minecraft:iron_ingot", 8, 20), () => stack("minecraft:gold_ingot", 6, 16),
    ];
    for (let i = randInt(4, 7); i > 0; i--) out.push(pick(pool)());
    if (chance(0.04)) out.push(opItem(w));
  } else {
    const pool = [
      () => stack("minecraft:enchanted_golden_apple", 1, 2), () => stack("minecraft:diamond", 4, 12), () => stack("minecraft:netherite_ingot", 1, 2),
      () => stack("minecraft:experience_bottle", 8, 24), () => stack("minecraft:golden_apple", 2, 5), () => make("minecraft:totem_of_undying", 1),
      () => stack("minecraft:ender_pearl", 3, 8), () => stack("minecraft:emerald", 6, 16), () => GEAR[pick(Object.keys(GEAR))](w),
      () => GEAR[pick(["sword", "pickaxe", "helmet", "chest", "legs", "boots"])](w),
      () => stack("sonicexe:ring", 8, 24), () => stack("sonicexe:ring", 8, 24),
    ];
    for (let i = randInt(3, 6); i > 0; i--) out.push(pick(pool)());
    if (chance(0.07)) out.push(opItem(w));
  }
  return out.filter(Boolean);
}

/** Place a chest at loc in dim and fill it with god loot. */
export function placeLootChest(dim, loc, tier = "cache", w = "exe", slot = 0) {
  const pm = perm(["minecraft:chest", { "minecraft:cardinal_direction": pick(["north", "south", "east", "west"]) }], "minecraft:chest");
  if (!setBlock(dim, loc, pm)) return false;
  const items = chestContents(tier, w, slot);
  after(1, () => {
    const c = safe(() => dim.getBlock(loc)?.getComponent("minecraft:inventory")?.container);
    if (!c) return;
    const size = safe(() => c.size, 27) ?? 27;
    const slots = [...Array(size).keys()].sort(() => Math.random() - 0.5);
    items.forEach((it, i) => safe(() => c.setItem(slots[i % size], it)));
  });
  return true;
}

// ---------------------------------------------------------------- using the cursed items
const lastUse = new Map(); // `${player.id}:${item id}` -> tick it was last used

/** Returns true when the item was one of ours. hooks.addDread(player, n), hooks.summonBehind(player, who), hooks.hunt(player). */
export function onGodItemUse(player, item, hooks = {}) {
  const id = item?.typeId;
  if (id !== EMERALD_ID && id !== EYE_ID) return false;
  if (id === EMERALD_ID) {
    // every power keeps its own cooldown
    useChaosEmerald(player, hooks);
    return true;
  }
  const key = `${player.id}:${id}`;
  const cd = 20 * 8;
  const left = (lastUse.get(key) ?? -1e9) + cd - system.currentTick;
  if (left > 0) {
    actionBar(player, `§8It's not ready. ${Math.ceil(left / 20)}s.`);
    return true;
  }
  lastUse.set(key, system.currentTick);
  useEye(player, hooks);
  return true;
}

function useEye(player, hooks) {
  const dim = player.dimension;
  const head = player.getHeadLocation();
  const dir = player.getViewDirection();
  // blink: as far as you can see, up to 32 blocks, landing on top of whatever you look at
  const hit = safe(() => player.getBlockFromViewDirection({ maxDistance: 32 }));
  let to;
  if (hit?.block) {
    const b = hit.block.location;
    const face = hit.face;
    const off = { Up: [0, 1, 0], Down: [0, -2, 0], North: [0, 0, -1], South: [0, 0, 1], East: [1, 0, 0], West: [-1, 0, 0] }[face] ?? [0, 1, 0];
    to = { x: b.x + 0.5 + off[0], y: b.y + off[1], z: b.z + 0.5 + off[2] };
  } else {
    to = { x: head.x + dir.x * 32, y: head.y + dir.y * 32 - 1.6, z: head.z + dir.z * 32 };
  }
  particle(dim, "sonicexe:glitch_burst", player.location);
  safe(() => player.teleport(to, { dimension: dim, keepVelocity: false }));
  particle(dim, "sonicexe:glitch_burst", to);
  sound(player, "sonicexe.fx.x_strings", 1.2, 1);
  effect(player, "invisibility", 100);
  effect(player, "night_vision", 600);
  effect(player, "slow_falling", 60);
  // everything hostile near where you land is pulled up on strings
  const near = safe(() => dim.getEntities({ location: to, maxDistance: 12, families: ["monster"] }), []) ?? [];
  for (const m of near.slice(0, 12)) {
    if (m.typeId.startsWith("sonicexe:")) continue;
    effect(m, "levitation", 40, 2);
    safe(() => m.applyDamage(8));
    particle(dim, "sonicexe:glitch_burst", m.location);
  }
  hooks.addDread?.(player, 2);
  if (chance(0.25)) actionBar(player, pick(["§5You see with my eye now.", "§5I see what you see.", "§5Careful. It looks both ways."]));
  if (chance(0.04)) hooks.summonBehind?.(player, "x");
}
