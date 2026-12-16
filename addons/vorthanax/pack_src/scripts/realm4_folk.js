// The townsfolk of Brinewatch (Tidewake Sea) and Last Light (Glowscar Wastes), v4. Like Maren and Kessa (npc.js),
// talking to one opens their own menu: directions to the new landmarks, what they know about the realm's ways
// (the tides, the rads, the storms), and trades that turn the realm creatures' drops into something worth having.
//   Brinewatch:  Shipwright Odo Hask (east ward), Coral-Singer Ysolde (west ward), Lookout Teo Marrin (north ward)
//   Last Light:  Medic Ilsa Brann (west ward), Scrapwright Dov Kettle (east ward), Stormwatcher Ama Reyes (north ward)
import { NS, safe, sound, particle, V, add } from "./lib.js";
import { FOLK, ITEM_ICON, directions, give, pay, page, costText, isCreative } from "./npc.js";
import { SITES4 } from "./realm4_sites.js";
import { tideState, CURRENTS } from "./tide_life.js";
import { radsOf, setRads, stormState } from "./scar_life.js";

const VI = (n) => `textures/items/${n}`;
const at = (s) => ({ struct: s.struct, origin: s.origin, spot: s.centre ?? s.origin });
const mins = (ticks) => {
  const s = Math.max(0, Math.round(ticks / 20));
  return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
};
/** a trade button: cost -> items, with a line from the trader */
function trade(label, icon, cost, gives, line, snd = "random.anvil_use") {
  return [`${label}\n§8${costText(cost)}`, icon, (p) => {
    if (!pay(p, cost)) return;
    for (const [id, n] of gives) give(p, id, n);
    sound(p.dimension, snd, p.location, 0.8, 1.1);
    particle(p.dimension, "minecraft:villager_happy", add(p.location, V(0, 2, 0)));
    safe(() => p.sendMessage(line));
  }];
}
function tideReport() {
  const t = tideState();
  return t.flood
    ? `§bFlood tide§7: the currents run §fout§7 from Brinewatch. It turns to the ebb in §f${mins(t.left)}§7.`
    : `§3Ebb tide§7: the currents run §fhome§7, and whirlpools open in deep water. It turns to the flood in §f${mins(t.left)}§7.`;
}
function stormReport() {
  const s = stormState();
  if (s.phase === "storm") return `§2An acid storm is on us§7 - it should blow over in about §f${mins(s.left)}§7. Stay under a roof.`;
  if (s.phase === "warning") return `§eA storm is rolling in§7 - §f${mins(s.left)}§7 at most. Get under a roof.`;
  return `§7The sky is quiet. My instruments give it about §f${mins(s.left)}§7 before the next acid storm `
    + "(the clock only runs while someone is out in the wastes).";
}

// ---------------------------------------------------------------- Brinewatch
const C_HEART = [[`${NS}:tide_scale`, 6, "Tide Scale"], ["minecraft:nautilus_shell", 2, "Nautilus Shell"], ["minecraft:emerald", 8, "Emerald"]];
const C_BOAT = [["minecraft:emerald", 3, "Emerald"]];
const C_CONDUIT = [["minecraft:heart_of_the_sea", 1, "Heart of the Sea"], ["minecraft:nautilus_shell", 4, "Nautilus Shell"],
  [`${NS}:tide_scale`, 4, "Tide Scale"]];
const C_BLADDER = [["minecraft:prismarine_crystals", 6, "Prismarine Crystals"], ["minecraft:glow_ink_sac", 2, "Glow Ink Sac"]];
const C_ROCKETS = [["minecraft:gunpowder", 3, "Gunpowder"], ["minecraft:paper", 3, "Paper"], ["minecraft:emerald", 1, "Emerald"]];

FOLK.shipwright = {
  title: "§lShipwright Odo Hask",
  body: () => "§7Mind the slipway, it's greased.\n\n§7Out west the old fleet - the §bDrowned Armada§7 - rides at anchor "
    + "off the Coralspire: a flagship with her hold still full, and an escort half under. The crews went down with the "
    + "bells. Their gold didn't.\n\n§7Ride the §bWestrun§7 on the flood and it takes you right there.",
  options: [
    ["§3The Drowned Armada\n§8the flagship's treasure hold", VI("boat_oak"), (p) => directions(p, "§bThe Drowned Armada", at(SITES4.flagship))],
    trade("§bSalvage a Heart of the Sea", VI("heartofthesea_closed"), C_HEART, [["minecraft:heart_of_the_sea", 1]],
      "§b\"Pulled her out of a sunk escort's figurehead. Don't ask.\" §7- you receive a §bHeart of the Sea§7."),
    trade("§bA sturdy chest boat", VI("boat_oak"), C_BOAT, [["minecraft:oak_chest_boat", 1]],
      "§b\"Tarred her keel myself. The currents will do the rowing.\" §7- you receive an §bOak Boat with Chest§7."),
    ["§7Riding the currents\n§8how the sea moves", ITEM_ICON("tide_scale"), (p, back) => page(p, "§lRiding the Currents",
      "§7Three great currents run from Brinewatch: the §bWestrun§7 (to the Coralspire and the Armada), the "
      + "§bSouthrun§7 (to the Leviathan Reef) and the §bEastrun§7 (to the Sunken Citadel). You can see them - streaks "
      + "of foam on the water, all running one way.\n\n"
      + "§7On the §bflood§7 they run out; on the §3ebb§7 they run home. Swim or row into one and it carries you - "
      + "and you can always swim back out of it.\n\n" + tideReport(), back)],
  ],
};
FOLK.coral_singer = {
  title: "§lCoral-Singer Ysolde",
  body: () => "§7Hush - listen. The reef is breathing.\n\n§7The sea breathes in and out, twice an hour for you and me. "
    + "When it breathes out - the §3ebb§7 - it opens its throat: §bwhirlpools§7. Don't fear them. Let one take you; it "
    + "throws you back up, and it never sends you back empty-handed.\n\n" + tideReport(),
  options: [
    trade("§dSing a Conduit", ITEM_ICON("leviathan_pearl"), C_CONDUIT, [["minecraft:conduit", 1]],
      "§d\"It hums when the tide turns. Keep it near water.\" §7- you receive a §dConduit§7.", "block.beacon.activate"),
    trade("§dTwo Air Bladders", ITEM_ICON("air_bladder"), C_BLADDER, [[`${NS}:air_bladder`, 2]],
      "§d\"Squeeze, breathe, swim.\" §7- you receive §b2 Air Bladders§7.", "random.pop"),
    ["§7Whirlpools and vents\n§8the sea's breath", ITEM_ICON("air_bladder"), (p, back) => page(p, "§lWhirlpools and Vents",
      "§b- §7Whirlpools open only on the §3ebb§7, in deep water. They pull you round and in; reach the eye and the sea "
      + "throws you clear, with something from the deep. You float down gently.\n"
      + "§b- §7Bubble columns rise from §bair vents§7 on the seabed below the Coralspire and the reef atolls. Swim "
      + "through one for a lungful of air: Water Breathing.\n"
      + "§b- §7An §bAir Bladder§7 (eels and rays carry them) gives Conduit Power for a minute.", back)],
  ],
};
FOLK.lookout = {
  title: "§lLookout Teo Marrin",
  body: () => "§7Best view in the realm, up here.\n\n§7West: the §bCoralspire§7, a tower city grown out of the reef. "
    + "Spire Sentinels on the bridges, loot in the pods - and they say an §delytra§7 hangs in one of the crowns.\n\n"
    + `§7Currents running now: ${CURRENTS.map((c) => c.name.replace("the ", "")).join(", ")}. ` + tideReport(),
  options: [
    ["§3The Coralspire\n§8the spire city", VI("prismarine_shard"), (p) => directions(p, "§bThe Coralspire", at(SITES4.coralspire))],
    ["§3The Drowned Armada\n§8flagship and escort", VI("boat_oak"), (p) => directions(p, "§bThe Drowned Armada", at(SITES4.flagship))],
    ["§3The half-sunk escort\n§8the second ship", VI("boat_oak"), (p) => directions(p, "§bThe Escort", at(SITES4.escort))],
    trade("§3Signal rockets", VI("fireworks"), C_ROCKETS, [["minecraft:firework_rocket", 6]],
      "§3\"For the crowns of the spire. Or for help.\" §7- you receive §b6 Firework Rockets§7.", "firework.launch"),
  ],
};

// ---------------------------------------------------------------- Last Light
const C_TONIC = [["minecraft:emerald", 3, "Emerald"], [`${NS}:glow_gland`, 1, "Glow Gland"]];
const C_DECON = [["minecraft:emerald", 1, "Emerald"]];
const C_NETHERITE = [["minecraft:netherite_scrap", 2, "Netherite Scrap"], ["minecraft:gold_ingot", 4, "Gold Ingot"],
  ["minecraft:copper_ingot", 8, "Copper Ingot"]];
const C_PLATE = [["minecraft:iron_ingot", 6, "Iron Ingot"], ["minecraft:copper_ingot", 6, "Copper Ingot"], ["minecraft:redstone", 4, "Redstone"]];
const C_KIT = [["minecraft:copper_ingot", 4, "Copper Ingot"], [`${NS}:glow_gland`, 2, "Glow Gland"]];

FOLK.medic = {
  title: "§lMedic Ilsa Brann",
  body: (p) => {
    const r = Math.round(radsOf(p));
    return "§7Sit. Let me read you.\n\n"
      + (r <= 0 ? "§7Clean. Keep it that way." : `§7You're carrying §f${r}§7 rads. `
        + (r >= 85 ? "§4That's severe§7 - you'll be sick until it drains." : r >= 65 ? "§cThat's high§7. Your hands shake, your belly aches."
          : r >= 40 ? "§6Raised§7 - you're weaker than you think." : "§aLow§7. It'll drain."))
      + "\n\n§7The shower tent behind me drains rads fast. So does my §eAntirad Tonic§7.";
  },
  options: [
    trade("§eAntirad Tonic", ITEM_ICON("antirad_tonic"), C_TONIC, [[`${NS}:antirad_tonic`, 1]],
      "§e\"Drink it all. It tastes like pennies.\" §7- you receive an §eAntirad Tonic§7.", "random.bottle.fill"),
    [`§eDecontaminate me\n§8${costText(C_DECON)}`, ITEM_ICON("glow_gland"), (p) => {
      if (radsOf(p) <= 0 && !isCreative(p)) { safe(() => p.sendMessage("§7\"You're clean. Save your emerald.\"")); return; }
      if (!pay(p, C_DECON)) return;
      setRads(p, 0);
      particle(p.dimension, `${NS}:sc_decon`, add(p.location, V(0, 2.2, 0)));
      sound(p.dimension, `${NS}.r4.tonic`, p.location, 1, 0.9);
      safe(() => p.sendMessage("§a\"Scrubbed. Next!\" §7- your rads are cleared."));
    }],
    ["§7Radiation\n§8what the meter means", ITEM_ICON("antirad_tonic"), (p, back) => page(p, "§lRadiation",
      "§a- §7The wastes are hot in places: crater floors, the reactor spire's core, the wreck's split reactor. Glow sludge "
      + "and acid rain too, and the creatures' bites.\n"
      + "§a- §6 40+§7 Weakness. §c65+§7 Hunger and Mining Fatigue. §484+§7 a pulse of Poison now and then. It never kills "
      + "on its own - but it makes everything else harder.\n"
      + "§a- §7Rads drain slowly out in the clean, faster inside Last Light, fastest in my shower tent. "
      + "Milk halves them. An §eAntirad Tonic§7 clears them and halves what you take for two minutes "
      + "(brew one: Glass Bottle + Glow Gland + Charcoal).", back)],
  ],
};
FOLK.scrapwright = {
  title: "§lScrapwright Dov Kettle",
  body: () => "§7Watch the sparks.\n\n§7East of here lies the §6Iron Behemoth§7 - a land-crawler the size of a "
    + "church, tipped over in the dust with its reactor split open. Scrap Walkers guard it like it's still theirs. "
    + "Bring me what they drop and I'll make it worth your while.",
  options: [
    ["§6The Iron Behemoth\n§8the crashed crawler", VI("iron_ingot"), (p) => directions(p, "§6The Iron Behemoth", at(SITES4.crawler))],
    trade("§6Fuse a Netherite Ingot", VI("netherite_ingot"), C_NETHERITE, [["minecraft:netherite_ingot", 1]],
      "§6\"Two scraps and a bit of copper flux. Old crawler trick.\" §7- you receive a §6Netherite Ingot§7."),
    trade("§6Rivet plate", VI("iron_chestplate"), C_PLATE, [["minecraft:iron_chestplate", 1], ["minecraft:shield", 1]],
      "§6\"Stops rivets. Mostly.\" §7- you receive an §6Iron Chestplate§7 and a §6Shield§7."),
    ["§7Scrap Walkers\n§8how they shoot", ITEM_ICON("glow_gland"), (p, back) => page(p, "§lScrap Walkers",
      "§7When a walker's lamp flares, it's locking on to where you stand. Three rivets follow - to that spot, not to "
      + "you. Keep moving and they miss. Close in and it can only swing.\n\n"
      + "§7Shields stop rivets. Walls stop them better.", back)],
  ],
};
FOLK.stormwatch = {
  title: "§lStormwatcher Ama Reyes",
  body: () => "§7Hold onto your hat.\n\n" + stormReport() + "\n\n§7North-east stands the §eReactor Spire§7, "
    + "what's left of the city round the reactor. Its catwalks go up a long way, and the core still burns.",
  options: [
    ["§eThe Reactor Spire\n§8the ruined district", "textures/blocks/lightning_rod", (p) => directions(p, "§eThe Reactor Spire", at(SITES4.reactorSpire))],
    trade("§eStorm kit", "textures/blocks/scaffolding_top", C_KIT, [[`${NS}:antirad_tonic`, 1], ["minecraft:scaffolding", 16]],
      "§e\"A roof in a hurry, and something for after.\" §7- you receive a §eStorm Kit§7."),
    ["§7Storms and geysers\n§8the sky and the ground", "textures/blocks/lightning_rod", (p, back) => page(p, "§lStorms and Geysers",
      "§e- §7An acid storm gives you twenty seconds' warning. Then the sky goes green and the rain hisses. Under any "
      + "roof you're fine; in the open your rads climb.\n"
      + "§e- §7Glow geysers rumble and spark before they blow. Stand on the vent when it erupts and it throws you "
      + "high - slow falling brings you down. That's how we get onto the mesas.\n\n" + stormReport(), back)],
  ],
};
