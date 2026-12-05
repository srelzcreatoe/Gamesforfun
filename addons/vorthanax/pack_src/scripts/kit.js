// Creative test kit: /vorthanax:kit [player] (operators, cheats on), /function vorthanax/kit, or
// /scriptevent vorthanax:kit (what the function runs). The player gets shulker boxes full of max-enchanted gear:
//  * purple "Armory": full netherite armor, netherite sword / axe / pickaxe / shovel / hoe, bow, crossbow, trident,
//    mace and netherite spear (when the game has them), shield, elytra, 64 arrows, 2 totems, 16 enchanted golden apples;
//  * magenta "Relics": the Hydra armor, every Vorthanax weapon (read from the item files at build time) and strong
//    potions (more boxes follow if the add-on ever outgrows one).
// Every enchantment goes through ItemEnchantableComponent.canAddEnchantment (levels clamped to the type's maximum),
// so nothing invalid is ever added. Delivery: each box is placed in a free AIR block right next to the player
// (never over anything else), filled through the block's inventory container and broken with
// "setblock x y z air destroy", so it drops as a shulker box item holding its contents at the player's feet.
// Two ticks later every box that did not turn up as a dropped item (or in the inventory) is handed over as loose
// items instead: straight into the inventory, anything that does not fit dropped at the player's feet. With the
// doTileDrops gamerule off, or no free block next to the player, the items go straight to the inventory.
import {
  world, system, ItemStack, ItemTypes, EnchantmentTypes, Potions, CommandPermissionLevel, CustomCommandStatus,
  CustomCommandParamType,
} from "@minecraft/server";
import { safe, valid, particle, sound, later } from "./lib.js";
import { KIT_GEAR } from "./systems_data.js";

/** @typedef {Array<[string, number]>} Enchants */
/** @type {Enchants} */
const ARMOR = [["protection", 4], ["unbreaking", 3], ["mending", 1], ["thorns", 3]];
/** @type {Enchants} */
const HEAD = [...ARMOR, ["respiration", 3], ["aqua_affinity", 1]];
/** @type {Enchants} */
const LEGS = [...ARMOR, ["swift_sneak", 3]];
/** @type {Enchants} */
const FEET = [...ARMOR, ["feather_falling", 4], ["depth_strider", 3], ["soul_speed", 3]];
/** @type {Enchants} */
const SWORD = [["sharpness", 5], ["looting", 3], ["fire_aspect", 2], ["knockback", 2], ["unbreaking", 3], ["mending", 1]];
/** @type {Enchants} */
const TOOL = [["efficiency", 5], ["fortune", 3], ["unbreaking", 3], ["mending", 1]];
/** @type {Enchants} */
const KEEP = [["unbreaking", 3], ["mending", 1]];
/** [item, amount, enchantments, only if the game has it]
 * @type {Array<[string, number, Enchants?, boolean?]>} */
export const ARMORY = [
  ["netherite_helmet", 1, HEAD], ["netherite_chestplate", 1, ARMOR], ["netherite_leggings", 1, LEGS],
  ["netherite_boots", 1, FEET], ["netherite_sword", 1, SWORD],
  ["netherite_axe", 1, [["efficiency", 5], ["sharpness", 5], ["fortune", 3], ["unbreaking", 3], ["mending", 1]]],
  ["netherite_pickaxe", 1, TOOL], ["netherite_shovel", 1, TOOL], ["netherite_hoe", 1, TOOL],
  ["bow", 1, [["power", 5], ["punch", 2], ["flame", 1], ["infinity", 1], ["unbreaking", 3]]],
  ["crossbow", 1, [["quick_charge", 3], ["multishot", 1], ["unbreaking", 3], ["mending", 1]]],
  ["trident", 1, [["loyalty", 3], ["impaling", 5], ["channeling", 1], ["unbreaking", 3], ["mending", 1]]],
  ["mace", 1, [["density", 5], ["wind_burst", 3], ["fire_aspect", 2], ["unbreaking", 3], ["mending", 1]], true],
  ["netherite_spear", 1, [["sharpness", 5], ["lunge", 3], ["looting", 3], ["fire_aspect", 2], ["unbreaking", 3], ["mending", 1]], true],
  ["shield", 1, KEEP], ["elytra", 1, KEEP], ["arrow", 64], ["totem_of_undying", 1], ["totem_of_undying", 1],
  ["enchanted_golden_apple", 16],
];
export const POTIONS = [
  ["strong_healing", "ThrownSplash"], ["strong_healing", "ThrownSplash"], ["strong_regeneration", "Consume"],
  ["strong_strength", "Consume"], ["strong_swiftness", "Consume"], ["long_fire_resistance", "Consume"],
  ["long_nightvision", "Consume"], ["long_slow_falling", "Consume"], ["long_water_breathing", "Consume"],
];
/** the add-on's own gear, by enchantable / wearable slot */
const BY_SLOT = {
  sword: SWORD, axe: [["sharpness", 5], ["efficiency", 5], ["unbreaking", 3], ["mending", 1]],
  armor_head: HEAD, armor_torso: ARMOR, armor_legs: LEGS, armor_feet: FEET,
};
export const BOX_COLORS = ["purple", "magenta", "light_blue", "lime", "orange", "yellow"];

/** add every enchantment the item accepts (max level of its type at most); returns how many went on */
export function enchant(stack, list) {
  const ench = safe(() => stack.getComponent("minecraft:enchantable"));
  if (!ench || !list) return 0;
  let n = 0;
  for (const [id, lvl] of list) {
    const type = safe(() => EnchantmentTypes.get(`minecraft:${id}`));
    if (!type) continue;
    const e = { type, level: Math.max(1, Math.min(lvl, type.maxLevel)) };
    if (!safe(() => ench.canAddEnchantment(e))) continue;
    if (safe(() => { ench.addEnchantment(e); return true; })) n++;
  }
  return n;
}
function item(id, amount = 1, list) {
  const s = safe(() => new ItemStack(id, amount));
  if (s) enchant(s, list);
  return s;
}

/** the loads, one per box (27 slots each) */
export function kitLoads() {
  const armory = [];
  for (const [id, n, list, optional] of ARMORY) {
    if (optional && !safe(() => ItemTypes.get(`minecraft:${id}`))) continue;
    const s = item(`minecraft:${id}`, n, list);
    if (s) armory.push(s);
  }
  const relics = [];
  for (const g of KIT_GEAR) {
    const s = item(g.id, 1, BY_SLOT[g.slot] ?? KEEP);
    if (s) relics.push(s);
  }
  for (const [effect, delivery] of POTIONS) {
    const s = safe(() => Potions.resolve(`minecraft:${effect}`, delivery));
    if (s) relics.push(s);
  }
  const loads = [{ name: "Armory", items: armory }];
  for (let i = 0; i < relics.length; i += 27) loads.push({ name: i ? "Relics (more)" : "Relics", items: relics.slice(i, i + 27) });
  return loads;
}

// free air blocks right next to the player, feet level first
const AROUND = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [1, 0, 1], [-1, 0, -1], [1, 0, -1], [-1, 0, 1],
  [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1], [0, 2, 0]];
function boxSpot(p) {
  const dim = p.dimension;
  const b0 = { x: Math.floor(p.location.x), y: Math.floor(p.location.y + 0.01), z: Math.floor(p.location.z) };
  const hr = safe(() => dim.heightRange) ?? { min: -64, max: 320 };
  for (const [dx, dy, dz] of AROUND) {
    const at = { x: b0.x + dx, y: b0.y + dy, z: b0.z + dz };
    if (at.y < hr.min || at.y >= hr.max) continue;
    const b = safe(() => dim.getBlock(at));
    if (b && b.typeId === "minecraft:air") return at;
  }
  return undefined;
}
function count(container, typeId) {
  let n = 0;
  const size = safe(() => container?.size) ?? 0;
  for (let i = 0; i < size; i++) if (safe(() => container.getItem(i)?.typeId) === typeId) n++;
  return n;
}
/** place, fill and break one box; true if the break went through */
function dropBox(dim, at, boxId, items) {
  const b = safe(() => dim.getBlock(at));
  if (!b || b.typeId !== "minecraft:air") return false;
  if (!safe(() => { b.setType(boxId); return true; })) return false;
  const c = safe(() => dim.getBlock(at)?.getComponent("minecraft:inventory")?.container);
  if (!c) { safe(() => dim.getBlock(at)?.setType("minecraft:air")); return false; }
  items.forEach((it, i) => safe(() => c.setItem(i, it)));
  const r = safe(() => dim.runCommand(`setblock ${at.x} ${at.y} ${at.z} air destroy`));
  if (r && r.successCount > 0 && safe(() => dim.getBlock(at)?.typeId) !== boxId) return true;
  // the break did not happen: empty the box and take it away again, the items go loose
  safe(() => c.clearAll());
  safe(() => dim.getBlock(at)?.setType("minecraft:air"));
  return false;
}
function giveLoose(p, items) {
  const inv = safe(() => p.getComponent("minecraft:inventory")?.container);
  for (const it of items) {
    const left = inv ? safe(() => inv.addItem(it)) : it;
    if (left) safe(() => p.dimension.spawnItem(left, p.location));
  }
}

let given = 0;
export function kitsGiven() { return given; }
/** hand the kit to a player (see the top of the file for exactly how) */
export function giveKit(p) {
  if (!valid(p)) return;
  const dim = p.dimension;
  const loads = kitLoads();
  const drops = safe(() => world.gameRules.doTileDrops) !== false;
  const at = drops ? boxSpot(p) : undefined;
  const inv = safe(() => p.getComponent("minecraft:inventory")?.container);
  const sent = loads.map((L, i) => {
    const box = `minecraft:${BOX_COLORS[i % BOX_COLORS.length]}_shulker_box`;
    const before = count(inv, box);
    const ok = !!at && dropBox(dim, at, box, L.items);
    return { ...L, box, before, ok };
  });
  if (at) particle(dim, "vorthanax:gear_puff", { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 });
  sound(dim, "random.pop", p.location, 1, 0.8);
  later(() => {
    if (!valid(p)) return;
    const near = at ? safe(() => dim.getEntities({ type: "minecraft:item", location: { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 }, maxDistance: 4 })) ?? [] : [];
    const dropped = new Set(near.map((e) => safe(() => e.getComponent("minecraft:item")?.itemStack?.typeId)));
    const inv2 = safe(() => p.getComponent("minecraft:inventory")?.container);
    let boxes = 0, loose = 0;
    for (const s of sent) {
      if (s.ok && (dropped.has(s.box) || count(inv2, s.box) > s.before)) { boxes++; continue; }
      giveLoose(p, s.items);
      loose++;
    }
    given++;
    const names = sent.map((s) => `${s.box.replace("minecraft:", "").replace("_shulker_box", "").replace("_", " ")}: ${s.name}`).join(", ");
    safe(() => p.sendMessage(boxes
      ? `§dVorthanax test kit: §f${boxes} shulker box${boxes > 1 ? "es" : ""}§7 dropped at your feet (${names}).${loose ? " §7Some items came loose into your inventory." : ""}`
      : "§dVorthanax test kit: §7no room for the boxes here, so the items went straight into your inventory (extras dropped at your feet)."));
  }, 2);
}

// ---------------------------------------------------------------- triggers
system.beforeEvents.startup.subscribe((ev) => {
  safe(() => ev.customCommandRegistry.registerCommand({
    name: "vorthanax:kit",
    description: "Vorthanax test kit: shulker boxes of max-enchanted gear, the boss weapons and the Hydra armor",
    permissionLevel: CommandPermissionLevel.GameDirectors,
    cheatsRequired: true,
    optionalParameters: [{ name: "player", type: CustomCommandParamType.PlayerSelector }],
  }, (origin, targets) => {
    const src = origin.initiator ?? origin.sourceEntity;
    const list = Array.isArray(targets) && targets.length ? targets : src && src.typeId === "minecraft:player" ? [src] : [];
    if (!list.length) return { status: CustomCommandStatus.Failure, message: "Run it as a player, or name one: /vorthanax:kit <player>" };
    system.run(() => { for (const p of list) giveKit(p); });   // the callback may not change the world itself
    return { status: CustomCommandStatus.Success, message: `Vorthanax test kit on its way (${list.length} player${list.length > 1 ? "s" : ""}).` };
  }));
});
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.id !== "vorthanax:kit") return;
  let p = ev.sourceEntity ?? ev.initiator;
  if (!p || p.typeId !== "minecraft:player") {
    const b = ev.sourceBlock;
    p = b ? (safe(() => b.dimension.getPlayers({ location: b.location, maxDistance: 16, closest: 1 })) ?? [])[0] : undefined;
  }
  if (p) giveKit(p);
});
