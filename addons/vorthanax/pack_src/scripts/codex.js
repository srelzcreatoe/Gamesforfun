// THE VORTHANAX CODEX - the guide book. Every player is handed one on their first spawn (once: the player
// property vtx:codex remembers it); more are crafted from a Book and an Ender Pearl. Using it opens a styled menu
// (the "vtxui" title marker) of chapters and pages. Everything here is data: registerCodexPage(chapter, page) adds or
// replaces a page (same id), registerCodexChapter(id, {...}) a chapter, so later work documents itself. The facts
// are read from the code wherever they can be (SITES for places, systems_data.js - generated from the built pack -
// for recipes, item names, boss health and the kit's gear).
import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";
import { NS, SITES, safe, valid, sound } from "./lib.js";
import { STRUCTS2 } from "./realm2_data.js";
import { RECIPES, NAMES, KIT_GEAR, BOSS_HP, GEAR_DAMAGE } from "./systems_data.js";

const UI = "vtxui";
export const BOOK = `${NS}:realm_codex`;
const ITEM = (n) => `textures/items/${NS}_${n}`;
const UICON = (n) => `textures/ui/${NS}/icon_${n}`;

// ---------------------------------------------------------------- registry
/** @type {Map<string, { id: string, title: string, icon?: string, order: number, pages: any[] }>} */
const chapters = new Map();
/** a chapter of the codex (registering it again updates it)
 * @param {string} id
 * @param {{ title?: string, icon?: string, order?: number }} [opts] */
export function registerCodexChapter(id, { title, icon, order } = {}) {
  const c = chapters.get(id) ?? { id, title: title ?? id, icon, order: order ?? 100 + chapters.size, pages: [] };
  if (title) c.title = title;
  if (icon) c.icon = icon;
  if (order !== undefined) c.order = order;
  chapters.set(id, c);
  return c;
}
/**
 * Add a page to a chapter (the chapter is created if needed); a page with the id of an existing one replaces it.
 * @param {string} chapter
 * @param {{ id?: string, title: string, icon?: string, order?: number, body: string | ((player: any) => string) }} page
 */
export function registerCodexPage(chapter, page) {
  const c = chapters.get(chapter) ?? registerCodexChapter(chapter);
  const P = { order: c.pages.length, ...page, id: page.id ?? `${chapter}:${c.pages.length}` };
  const i = c.pages.findIndex((q) => q.id === P.id);
  if (i >= 0) c.pages[i] = P; else c.pages.push(P);
  c.pages.sort((a, b) => a.order - b.order);
  return P;
}
export function codexChapters() { return [...chapters.values()].sort((a, b) => a.order - b.order); }
export function pageText(page, player) {
  return typeof page.body === "function" ? String(safe(() => page.body(player)) ?? "") : String(page.body ?? "");
}

// ---------------------------------------------------------------- text helpers
const plain = (s) => String(s ?? "").replace(/§./g, "");
export function nameOf(id) {
  if (NAMES[id]) return plain(NAMES[id]);
  const n = id.split(":")[1] ?? id;
  return n.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}
const at = (v) => `${Math.floor(v.x)}, ${Math.floor(v.y)}, ${Math.floor(v.z)}`;
function centreOf(site) {
  const s = STRUCTS2[site.struct] ?? [32, 32, 32];
  return { x: site.origin.x + s[0] / 2, y: site.origin.y + s[1] / 2, z: site.origin.z + s[2] / 2 };
}
const aroundXZ = (v) => `${Math.floor(v.x)}, ${Math.floor(v.z)}`;
const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
/** the crafting recipes for an item, written out from the pack's recipe files */
export function recipeText(id) {
  const list = RECIPES[id];
  if (!list || !list.length) return "§7(no crafting recipe)";
  return list.map((r) => {
    const makes = r.n > 1 ? ` §7(makes §f${r.n}§7)` : "";
    if (r.t === "shapeless") {
      return `§7Any shape:§f ${r.i.map(([it, n]) => `${n > 1 ? `${n} ` : ""}${nameOf(it)}`).join(" §7+§f ")}${makes}`;
    }
    const grid = r.p.map((row) => "§8" + [...row.padEnd(3, " ")].map((ch) => (ch === " " ? "[ - ]" : `[ §f${ch}§8 ]`)).join("")).join("\n");
    const legend = Object.entries(r.k).map(([ch, it]) => `§f${ch}§7 ${nameOf(it)}`).join("§8 · ");
    return `${grid}\n${legend}${makes}`;
  }).join("\n§7- or -\n");
}

// ---------------------------------------------------------------- the menus
async function show(p, form) {
  for (let i = 0; i < 4; i++) {
    const r = await form.show(p);
    if (r.canceled && r.cancelationReason === FormCancelationReason.UserBusy) {
      await new Promise((res) => system.runTimeout(() => res(undefined), 8));
      continue;
    }
    return r;
  }
  return undefined;
}
export async function openCodex(p) {
  if (!valid(p)) return;
  const list = codexChapters().filter((c) => c.pages.length);
  const f = new ActionFormData().title(`${UI}§lVorthanax Codex`)
    .body("§7Notes on the four realms, the five kaiju, their gear and the hydra you can raise. Pick a chapter.");
  for (const c of list) f.button(`§l${c.title}§r\n§8${c.pages.length} page${c.pages.length > 1 ? "s" : ""}`, c.icon);
  f.button("§lClose", UICON("back"));
  const r = await show(p, f);
  if (!r || r.canceled || r.selection === undefined || r.selection >= list.length) return;
  await openChapter(p, list[r.selection]);
}
async function openChapter(p, c) {
  if (c.pages.length === 1) return openPage(p, c, 0, true);
  const f = new ActionFormData().title(`${UI}§l${c.title}`).body("§7Pick a page.");
  for (const pg of c.pages) f.button(`§l${pg.title}`, pg.icon ?? c.icon);
  f.button("§lBack", UICON("back"));
  const r = await show(p, f);
  if (!r || r.canceled || r.selection === undefined) return;
  if (r.selection >= c.pages.length) return openCodex(p);
  return openPage(p, c, r.selection, false);
}
async function openPage(p, c, i, single) {
  const pg = c.pages[i];
  const f = new ActionFormData().title(`${UI}§l${pg.title}`).body(pageText(pg, p));
  const next = c.pages[i + 1];
  if (next) f.button(`§lNext: ${next.title}`, next.icon ?? c.icon);
  f.button("§lBack", UICON("back"));
  sound(p.dimension, "item.book.page_turn", p.location, 0.8, 1.0);
  const r = await show(p, f);
  if (!r || r.canceled || r.selection === undefined) return;
  if (next && r.selection === 0) return openPage(p, c, i + 1, single);
  return single ? openCodex(p) : openChapter(p, c);
}

// ---------------------------------------------------------------- handing it out
export function giveCodex(p) {
  if (!valid(p) || safe(() => p.getDynamicProperty("vtx:codex"))) return false;
  const book = safe(() => new ItemStack(BOOK, 1));
  if (!book) return false;
  const inv = safe(() => p.getComponent("minecraft:inventory")?.container);
  const left = inv ? safe(() => inv.addItem(book)) : book;
  if (left) safe(() => p.dimension.spawnItem(left, p.location));
  safe(() => p.setDynamicProperty("vtx:codex", true));
  safe(() => p.sendMessage("§dYou carry the §lVorthanax Codex§r§d. §7Use it to read about the realms, the kaiju and their gear."));
  return true;
}
world.afterEvents.playerSpawn.subscribe((ev) => {
  if (!ev.initialSpawn) return;
  const p = ev.player;
  system.runTimeout(() => { try { giveCodex(p); } catch (_) { } }, 40);
});
world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== BOOK) return;
  const p = ev.source;
  system.run(() => { openCodex(p).catch(() => { }); });
});

// ================================================================ the pages
registerCodexChapter("start", { title: "Getting Started", icon: ITEM("realm_codex"), order: 0 });
registerCodexChapter("realms", { title: "Realms & Keys", icon: ITEM("rift_key"), order: 10 });
registerCodexChapter("portals", { title: "Portals", icon: UICON("portal"), order: 20 });
registerCodexChapter("bosses", { title: "The Kaiju", icon: ITEM("abyssal_egg"), order: 30 });
registerCodexChapter("folk", { title: "Folk & Trades", icon: ITEM("sunken_bell"), order: 40 });
registerCodexChapter("rivalry", { title: "Kaiju Rivalry", icon: ITEM("clash_horn"), order: 50 });
registerCodexChapter("gear", { title: "Gear & Weapons", icon: ITEM("fang_greatsword"), order: 60 });
registerCodexChapter("pets", { title: "Hydra Companions", icon: UICON("egg"), order: 70 });
registerCodexChapter("kit", { title: "Test Kit", icon: UICON("kit"), order: 80 });

// ---------------------------------------------------------------- getting started
registerCodexPage("start", { id: "start:path", title: "The Path", icon: ITEM("abyssal_egg"), body: () =>
  "§7Vorthanax brings four realms, five kaiju, the gear forged from their remains and a hydra you can raise.\n\n"
  + "§f1. §7Craft an §dAbyssal Hydra Egg§7 and use it outside under open sky to call §5Vorthanax§7, the Ender Hydra.\n"
  + "§f2. §7Its Hydra Scales and Void Heart make the §dRift Key§7: use it to raise a gateway to the §dShattered Rift§7.\n"
  + "§f3. §7Ember Crystals from the Rift isles, Rift Shards and the Rift Key make the §6Cinder Key§7. Raise its gateway "
  + "inside the Rift and cross into the §6Ember Abyss§7, where an egg used at the Caldera wakes §6Pyrathrax§7.\n"
  + "§f4. §7Pyrathrax leaves Ember Hearts: one used at the Colossus Pit wakes §6Gorgauth§7.\n"
  + "§f5. §7The §3Tide Key§7 and §aScar Key§7 are made from vanilla materials. Behind them wait §bCinderwake§7 and §aSkarnox§7.\n\n"
  + "§7Every chapter of this book has the details: recipes, coordinates, drops and tips." });
registerCodexPage("start", { id: "start:rules", title: "How the Realms Work", icon: UICON("status"), body: () =>
  "§f§lFalling is not the end.§r §7Drop into the void of a realm and you come back: out of the Shattered Rift you fall "
  + "into the Overworld sky, out of the Ember Abyss onto the Rift's arrival isle, out of the Sea or the Wastes back over "
  + "their own arrival site - with slow falling either way.\n\n"
  + "§f§lTime stands still.§r §7While every player online is in the same realm, the clock holds that realm's hour "
  + "(the Rift a starry midnight, the Abyss a red dusk, the Sea bright noon, the Wastes a hazy late afternoon). "
  + "It is put back exactly as it was the moment anyone steps out.\n\n"
  + "§f§lArenas are kept clear.§r §7No other mob may stay inside a kaiju's arena: the Throne, the Caldera, the Colossus "
  + "Pit, the Leviathan Reef and Ground Zero. Players, pets and the realm folk are never touched.\n\n"
  + "§f§lKaiju on your locator bar.§r §7A living kaiju shows its head on the locator bar of everyone in its dimension "
  + "within 256 blocks." });
registerCodexPage("start", { id: "start:book", title: "This Book", icon: ITEM("realm_codex"), body: () =>
  "§7Every player is handed one Codex the first time they join. Lost it? Craft another:\n\n" + recipeText(BOOK) });

// ---------------------------------------------------------------- realms & keys
registerCodexPage("realms", { id: "realms:rift", title: "The Shattered Rift", icon: ITEM("rift_key"), body: () =>
  "§7Floating isles of voidstone and riftwood under a violet sky, where the Ender Hydra was born. "
  + "§bRift Crystal§7 clusters break into 2-4 Rift Shards, §6Ember Crystal Ore§7 into 1-3 Ember Crystals, and one "
  + "Riftwood Leaves block in eight drops a §dRiftfruit§7 (Regeneration II for 10 s, Slow Falling for 20 s).\n\n"
  + `§f§lArrival isle§r§7 around ${at(SITES.riftArrival.spot)} - its gateway leads home.\n`
  + `§f§lThrone of Vorthanax§r§7 around ${at(SITES.riftThrone.altar)}.\n\n`
  + "§7Endermen are welcome here; other monsters are kept out.\n\n§d§lRift Key§r\n" + recipeText(`${NS}:rift_key`) });
registerCodexPage("realms", { id: "realms:abyss", title: "The Ember Abyss", icon: ITEM("cinder_key"), body: () =>
  "§7Ash and cinder isles over a burning void, the forge of the Cinder Hydra. Ember Crystal clusters break into "
  + "2-4 Ember Crystals.\n\n"
  + `§f§lArrival isle§r§7 around ${at(SITES.abyssArrival.spot)} - its cinder gateway leads back to the Rift portal you came through.\n`
  + `§f§lThe Caldera§r§7 around ${at(SITES.abyssCaldera.altar)}: Pyrathrax.\n`
  + `§f§lThe Colossus Pit§r§7 around ${at(SITES.colossusPit.altar)}: Gorgauth.\n\n`
  + "§6§lCinder Key§r §7(raises its gateway only inside the Shattered Rift)\n" + recipeText(`${NS}:cinder_key`) });
registerCodexPage("realms", { id: "realms:tide", title: "The Tidewake Sea", icon: ITEM("tide_key"), body: () =>
  "§7Open water over a sand seabed: harbor towns, fishing islets, lighthouses, sunken ruins and wrecks, "
  + "with villagers, guards and loot chests.\n\n"
  + `§f§lThe harbor§r§7 (arrival) around ${at(SITES.tideArrival.spot)}: Harbor Master Maren.\n`
  + `§f§lThe Leviathan Reef§r§7, Bell Altar around ${at(SITES.reefArena.altar)}: Cinderwake.\n`
  + `§f§lThe Sunken Citadel§r§7 around ${aroundXZ(centreOf(SITES.sunkenCitadel))} (x, z): its two vault chests each hold a Sunken Bell.\n\n`
  + "§3§lTide Key§r\n" + recipeText(`${NS}:tide_key`) });
registerCodexPage("realms", { id: "realms:scar", title: "The Glowscar Wastes", icon: ITEM("scar_key"), body: () =>
  "§7A scarstone plain around a reactor that went critical: ruined towers, rubble, crystal fields, bunkers and "
  + "pools of §aglow sludge§7 - standing in it burns and poisons you. Fission Crystals grow out of the ground.\n\n"
  + `§f§lThe survivor outpost§r§7 (arrival) around ${at(SITES.scarArrival.spot)}: Warden Kessa Vane.\n`
  + `§f§lGround Zero§r§7, the crater altar around ${at(SITES.groundZero.altar)}: Skarnox.\n`
  + `§f§lThe Reactor Vault§r§7 around ${aroundXZ(centreOf(SITES.reactorVault))} (x, z), sunk into the ground: its two vault chests each hold a Tyrant Lure.\n\n`
  + "§a§lScar Key§r\n" + recipeText(`${NS}:scar_key`) });

// ---------------------------------------------------------------- portals
registerCodexPage("portals", { id: "portals:raise", title: "Raising a Gateway", icon: UICON("portal"), body:
  "§7Use a realm key anywhere outside its realm and a gateway rises 2-5 blocks in front of you: a frame of the "
  + "realm's own stone, 6 wide and 7 tall, built course by course, then a 4 x 5 sheet of the realm's gateway.\n\n"
  + "§7It needs open space. Only air, grass, ferns, flowers, leaf litter, vines and snow layers are ever replaced: "
  + "if anything else is in the way you are told to find an open spot.\n\n"
  + "§7The key is never used up and the gateway stays for good. Use the key next to a damaged gateway to mend it. "
  + "Break a frame block and the sheet collapses, like a Nether portal - the key raises a new one." });
registerCodexPage("portals", { id: "portals:travel", title: "Going and Coming Back", icon: UICON("travel"), body:
  "§7Walk into the sheet to travel to the realm's arrival site.\n\n"
  + "§7To come back, step into the gateway at the realm's arrival site, or use the realm's key while you are inside it: "
  + "you come out in front of the very portal you used, facing away from it. Trips chain - Overworld to Rift to "
  + "Abyss - and the way out retraces them step by step.\n\n"
  + "§7Everyone standing next to you comes along when you use a key inside a realm." });
registerCodexPage("portals", { id: "portals:keys", title: "Which Key Works Where", icon: ITEM("cinder_key"), body:
  "§d§lRift Key§r§7 - anywhere but the Shattered Rift. Voidstone frame, rift crystal crown.\n\n"
  + "§6§lCinder Key§r§7 - only inside the §dShattered Rift§7: the Ember Abyss lies beyond it. The Abyss's cinder gateway "
  + "brings you back to that Rift portal. Cinder brick frame, ember crystal crown.\n\n"
  + "§3§lTide Key§r§7 - anywhere but the Tidewake Sea. Reef brick frame with glowing reef stone.\n\n"
  + "§a§lScar Key§r§7 - anywhere but the Glowscar Wastes. Scarstone frame, rust plating and a fission crystal crown." });

// ---------------------------------------------------------------- the kaiju
const hp = (id) => (BOSS_HP[id] ? num(BOSS_HP[id]) : "?");
registerCodexPage("bosses", { id: "boss:vorthanax", title: "Vorthanax, the Ender Hydra", icon: "textures/ui/vorthanax/wp_vorthanax", body: () =>
  `§5§lVorthanax§r §7- ${hp(`${NS}:ender_hydra`)} health, three stages.\n\n`
  + "§f§lWhere:§r§7 anywhere except the Ember Abyss: the Overworld, or the "
  + `§dThrone of Vorthanax§7 in the Shattered Rift (around ${at(SITES.riftThrone.altar)}).\n`
  + "§f§lSummon:§r§7 use an §dAbyssal Hydra Egg§7 on the ground under open sky (nothing above for about 48 blocks), "
  + "not on Peaceful. The egg is used up. Only one hydra may hunt within 200 blocks.\n"
  + "§f§lThe egg:§r§7\n" + recipeText(`${NS}:abyssal_egg`) + "\n\n"
  + "§f§lTips:§r§7 it flies, dives and breathes void fire from three heads. In stage II §dVoid Crystals§7 appear and heal "
  + "it - break them first. Bring Fire Resistance and a bow.\n"
  + "§f§lDrops:§r§7 28-36 Hydra Scales, 1-2 Void Hearts, 8-14 Rift Shards, the §5Hydra Egg§7 (it hatches a companion) "
  + "and 60,000 XP." });
registerCodexPage("bosses", { id: "boss:pyrathrax", title: "Pyrathrax, the Cinder Hydra", icon: "textures/ui/vorthanax/wp_pyrathrax", body: () =>
  `§6§lPyrathrax§r §7- ${hp(`${NS}:ember_hydra`)} health, three stages.\n\n`
  + `§f§lWhere:§r§7 the §6Caldera§7 in the Ember Abyss (altar around ${at(SITES.abyssCaldera.altar)}).\n`
  + "§f§lSummon:§r§7 use an §dAbyssal Hydra Egg§7 within 64 blocks of the Caldera altar, under open sky, not on "
  + "Peaceful. In the Abyss the egg calls Pyrathrax instead of Vorthanax.\n"
  + "§f§lThe egg:§r§7 see Vorthanax (same egg).\n\n"
  + "§f§lTips:§r§7 everything it does burns - drink Fire Resistance before the egg hatches. It has no healing crystals "
  + "but far more health.\n"
  + "§f§lDrops:§r§7 28-36 Cinder Scales, 1-2 §6Ember Hearts§7, 10-16 Ember Crystals, the §6Cinder Egg§7 (it hatches an "
  + "ember companion) and 90,000 XP." });
registerCodexPage("bosses", { id: "boss:gorgauth", title: "Gorgauth, the Cinder Colossus", icon: "textures/ui/vorthanax/wp_gorgauth", body: () =>
  `§6§lGorgauth§r §7- ${hp(`${NS}:titan`)} health, three stages.\n\n`
  + `§f§lWhere:§r§7 the §6Colossus Pit§7 in the Ember Abyss (altar around ${at(SITES.colossusPit.altar)}).\n`
  + "§f§lSummon:§r§7 use an §6Ember Heart§7 within 40 blocks of the altar, not on Peaceful. It will not rise while "
  + "a hydra hunts within 120 blocks.\n"
  + "§f§lThe heart:§r§7 Pyrathrax drops 1-2 of them.\n\n"
  + "§f§lTips:§r§7 its glowing §6core§7 takes double damage, the head and snout half again as much; the back and "
  + "shoulders are armoured. Jump the shockwave ring of its ground pound. From stage II it tears open lava geysers.\n"
  + "§f§lDrops:§r§7 the §6Titan Core§7 (for the Molten Greataxe), 2-4 Netherite Scrap and 100,000 XP." });
registerCodexPage("bosses", { id: "boss:cinderwake", title: "Cinderwake, the Reef Leviathan", icon: "textures/ui/vorthanax/wp_cinderwake", body: () =>
  `§b§lCinderwake§r §7- ${hp(`${NS}:cinderwake`)} health, three stages.\n\n`
  + `§f§lWhere:§r§7 the §bLeviathan Reef§7 in the Tidewake Sea (Bell Altar around ${at(SITES.reefArena.altar)}).\n`
  + "§f§lSummon:§r§7 ring a §bSunken Bell§7 within 30 blocks of the Bell Altar, not on Peaceful. It will not answer "
  + "while another titan fights nearby.\n"
  + "§f§lThe bell:§r§7 Harbor Master Maren forges one (1 Heart of the Sea, 16 Prismarine Shards, 4 Gold Ingots), "
  + "and the Sunken Citadel's vault chests each hold one.\n\n"
  + "§f§lTips:§r§7 strike the glowing throat sac. When its back vents light up one by one the Cinder Lance beam is "
  + "coming - get out of its line. It swims fast in deep water: fight it from the reef. Bring Water Breathing.\n"
  + "§f§lDrops:§r§7 the §bLeviathan Pearl§7, 8-14 Tide Scales, one of its arms (Cinder Lance, Reefsplitter or "
  + "Tidecaller; 35% chance of a second), a Heart of the Sea, 3-6 Nautilus Shells, 6-12 Diamonds, 20-40 Emeralds, "
  + "16 Prismarine Crystals, a 60% chance of §bLeviathan's Tine§7 (an enchanted trident) and 110,000 XP." });
registerCodexPage("bosses", { id: "boss:skarnox", title: "Skarnox, the Glowscar Tyrant", icon: "textures/ui/vorthanax/wp_skarnox", body: () =>
  `§a§lSkarnox§r §7- ${hp(`${NS}:skarnox`)} health, three stages.\n\n`
  + `§f§lWhere:§r§7 §aGround Zero§7 in the Glowscar Wastes (crater altar around ${at(SITES.groundZero.altar)}).\n`
  + "§f§lSummon:§r§7 use a §aTyrant Lure§7 within 30 blocks of the altar, not on Peaceful. It will not rise while "
  + "another titan fights nearby.\n"
  + "§f§lThe lure:§r§7 Warden Kessa Vane rigs one (8 Fission Crystals, 2 Echo Shards, 6 Iron Ingots), and the "
  + "Reactor Vault's vault chests each hold one.\n\n"
  + "§f§lTips:§r§7 the glowing fissures on its chest and throat are soft; the crystals are armour. When the crystals "
  + "light up from tail to head the Fission Beam follows - break line of sight. Bring milk and a shield.\n"
  + "§f§lDrops:§r§7 the §aFission Core§7, 8-14 Tyrant Scales, one of its arms (Tyrant Cleaver, Fission Blaster or "
  + "Meltdown Maul; 35% chance of a second), 2-4 Netherite Ingots, 8-14 Diamonds, 24-40 Emeralds, 4-8 Echo Shards, "
  + "a Totem of Undying and 120,000 XP." });

// ---------------------------------------------------------------- folk & trades
registerCodexPage("folk", { id: "folk:maren", title: "Harbor Master Maren", icon: ITEM("sunken_bell"), body: () =>
  `§7Keeps the harbor at the Tidewake Sea's arrival site (around ${at(SITES.tideArrival.spot)}). Interact with her `
  + "for her own menu instead of the trade screen:\n\n"
  + "§b- §7directions to the Leviathan Reef and the Sunken Citadel\n"
  + "§b- §fForge a Sunken Bell§7: 1 Heart of the Sea + 16 Prismarine Shards + 4 Gold Ingots (free in Creative)\n"
  + "§b- §7advice for fighting Cinderwake, and the harbor's story" });
registerCodexPage("folk", { id: "folk:kessa", title: "Warden Kessa Vane", icon: ITEM("tyrant_lure"), body: () =>
  `§7Runs the survivor outpost at the Glowscar Wastes' arrival site (around ${at(SITES.scarArrival.spot)}). `
  + "Interact with her for her menu:\n\n"
  + "§a- §7directions to Ground Zero and the Reactor Vault\n"
  + "§a- §fRig a Tyrant Lure§7: 8 Fission Crystals + 2 Echo Shards + 6 Iron Ingots (free in Creative)\n"
  + "§a- §7advice for fighting Skarnox, and how the wastes burned" });
registerCodexPage("folk", { id: "folk:towns", title: "Towns and Guards", icon: "textures/items/emerald", body:
  "§7The harbor towns and the survivor camps are full of ordinary villagers with their own trades. Guards keep watch "
  + "over towns, wrecks, ruins and vaults - the realm's own creatures, which stay while vanilla monsters are kept out.\n\n"
  + "§7Chests in the realms roll from the add-on's own loot tables; the vaults hold the rarest finds." });

// ---------------------------------------------------------------- kaiju rivalry
registerCodexPage("rivalry", { id: "rivalry:horn", title: "The Clash Horn", icon: ITEM("clash_horn"), body: () =>
  "§7Blow the §6Clash Horn§7 and every kaiju of the add-on turns on the others: the hydras, the colossus, the "
  + "leviathan and the tyrant hunt each other down, and the one-boss rule is lifted so you can summon a second kaiju "
  + "right next to the first. Blow it again for peace.\n\n"
  + "§7In Creative the kaiju ignore players and fight only each other; in Survival you are caught in between.\n\n"
  + "§7Operators can also switch it with §f/scriptevent vorthanax:rivalry on§7, §foff§7 or §ftoggle§7.\n\n"
  + "§6§lClash Horn§r\n" + recipeText(`${NS}:clash_horn`) });

// ---------------------------------------------------------------- gear & weapons
/** what each weapon does when used (gear.js) */
export const ABILITIES = {
  [`${NS}:fang_greatsword`]: "Tri-Fang Rend: three rending slashes in a wide arc",
  [`${NS}:abyssal_maul`]: "Rift Quake: slam the ground, hurling foes skyward",
  [`${NS}:trimaw_staff`]: "Tri-Maw Lightning: three bolts of rift lightning that chain",
  [`${NS}:riftspear`]: "Rift Step: blink forward, piercing all in your path",
  [`${NS}:voidreaver_scythe`]: "Reaper's Whirl: a spinning reap that steals life",
  [`${NS}:molten_greataxe`]: "Eruption Cleave: a burning cleave that splits the earth",
  [`${NS}:cinder_lance`]: "Lance Shot: a scalding lance of light through every foe in its path",
  [`${NS}:reefsplitter`]: "Tide Slam: split the ground and roll a crashing wave over your foes",
  [`${NS}:tidecaller`]: "Geyser Call: steam geysers under up to three foes, and Conduit Power for you",
  [`${NS}:tyrant_cleaver`]: "Fission Rend: a toxic cleave, then a line of fission crystals",
  [`${NS}:fission_blaster`]: "Fission Beam: charge, then pour a searing green beam where you look",
  [`${NS}:meltdown_maul`]: "Meltdown: a fission nova that poisons and hurls everything around you",
};
const ARMOR_IDS = KIT_GEAR.filter((g) => g.slot.startsWith("armor")).map((g) => g.id);
const WEAPON_IDS = KIT_GEAR.filter((g) => !g.slot.startsWith("armor")).map((g) => g.id);
registerCodexPage("gear", { id: "gear:armor", title: "Hydra Armor", icon: ITEM("hydra_chestplate"), body: () =>
  "§7Forged from Hydra Scales and Netherite. Wear all four pieces for:\n"
  + "§5- §dFire Resistance§7 and §dResistance II\n"
  + "§5- §dWing Flight§7: double-tap Jump to take off, hold Jump to rise, hold Sneak to sink, move to fly where you look "
  + "(sprint to fly faster), let go to hover; double-tap Jump again to land. No cooldown.\n"
  + "§5- §7no fall damage from flying or landing, and the set glows at night\n\n"
  + ARMOR_IDS.map((id) => `§5§l${nameOf(id)}§r\n${recipeText(id)}`).join("\n\n") });
registerCodexPage("gear", { id: "gear:weapons", title: "Kaiju Weapons", icon: ITEM("fang_greatsword"), body: () =>
  "§7Every weapon has a special ability: use it (the use button) to unleash it, then wait out its cooldown.\n\n"
  + WEAPON_IDS.map((id) => `§f§l${nameOf(id)}§r§7 - ${GEAR_DAMAGE[id] ?? "?"} attack damage\n§7${ABILITIES[id] ?? "a special ability (see its tooltip)"}`).join("\n\n") });
registerCodexPage("gear", { id: "gear:recipes", title: "Weapon Recipes", icon: ITEM("molten_greataxe"), body: () =>
  "§7Cinderwake and Skarnox also drop their own arms.\n\n"
  + WEAPON_IDS.map((id) => `§f§l${nameOf(id)}§r\n${recipeText(id)}`).join("\n\n") });

// ---------------------------------------------------------------- pets
registerCodexPage("pets", { id: "pets:hatch", title: "Hatching", icon: UICON("egg"), body: () =>
  "§7Vorthanax leaves a §5Hydra Egg§7 where it falls (Pyrathrax a §6Cinder Egg§7). Stay within 8 blocks of it: it "
  + "cracks three times, then hatches into a hatchling bonded to the nearest player, who also receives a "
  + "§dBond Horn§7.\n\n§7Wild hatchlings can be tamed with a §5Hydra Scale§7.\n\n§d§lBond Horn§r\n" + recipeText(`${NS}:bond_horn`) });
registerCodexPage("pets", { id: "pets:raise", title: "Raising and Riding", icon: UICON("mount"), body:
  "§7A hydra grows while it is loaded: about two in-game days from hatchling to adult. Feed it §dRiftfruit§7 "
  + "(+3%) or §5Hydra Scales§7 (+8%) to speed it up. At 35% it becomes a young hydra; fully grown it can be ridden.\n\n"
  + "§7Use the Bond Horn for the §dHydra Bond§7 menu: call it to you, ride it, stay or follow, rename it, switch hydras.\n\n"
  + "§7Riding: jump to take off and climb, move to fly where you look, stop to hover, glide down near the ground to "
  + "land, sneak to climb off. The Bond Horn fires its maw lasers while you ride.\n\n"
  + "§7A fallen hydra can be called back after 2 minutes." });
registerCodexPage("pets", { id: "pets:compass", title: "Rift Waypoints", icon: ITEM("rift_compass"), body: () =>
  "§7The §5Rift Compass§7 saves up to 12 Rift Waypoints, in any dimension. Pick one and your fully grown hydra "
  + "(you ride it, or it comes for you and you climb on) tears a rift and carries you there - even into another "
  + "realm. Only an adult can make the trip.\n\n§5§lRift Compass§r\n" + recipeText(`${NS}:rift_compass`) });

// ---------------------------------------------------------------- the test kit
registerCodexPage("kit", { id: "kit:command", title: "The Test Kit", icon: UICON("kit"), body:
  "§7For testing in Creative. Operators (cheats on) can run:\n\n"
  + "§f/vorthanax:kit§7 - for yourself, or §f/vorthanax:kit <player>§7\n"
  + "§f/function vorthanax/kit§7 - runs §f/scriptevent vorthanax:kit§7 for whoever runs it\n\n"
  + "§7You get shulker boxes at your feet: §5purple§7 holds max-enchanted netherite armor, tools and sword, bow, "
  + "crossbow, trident, mace and spear (when your game has them), shield, elytra, arrows, totems and enchanted golden apples; §dmagenta§7 holds "
  + "the Hydra armor, every kaiju weapon (enchanted) and strong potions.\n\n"
  + "§7The boxes are placed in free air next to you, filled and broken so they drop with everything inside. If there "
  + "is no free block next to you, or block drops are switched off, the items go straight into your inventory." });
