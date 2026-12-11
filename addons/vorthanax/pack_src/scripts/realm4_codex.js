// Codex pages for the Tidewake Sea and the Glowscar Wastes, v4: the realm pages (now with the towns, the spire
// cities and the wrecks), a Realm Creatures chapter, a Realm Hazards chapter (the tides and currents, whirlpools and
// vents, radiation, acid storms and geysers - with the live state where there is one) and the new folk.
import { NS, SITES } from "./lib.js";
import { STRUCTS2 } from "./realm2_data.js";
import { registerCodexChapter, registerCodexPage, recipeText } from "./codex.js";
import { SITES4 } from "./realm4_sites.js";
import { R4_HP } from "./realm4_data.js";
import { tideState, TIDE_TICKS, CURRENTS } from "./tide_life.js";
import { radsOf, stormState } from "./scar_life.js";

const ITEM = (n) => `textures/items/${NS}_${n}`;
const xz = (v) => `${Math.floor(v.x)}, ${Math.floor(v.z)}`;
const xyz = (v) => `${Math.floor(v.x)}, ${Math.floor(v.y)}, ${Math.floor(v.z)}`;
const mins = (t) => { const s = Math.round(t / 20); return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`; };
const mid = (s) => { const z = STRUCTS2[s.struct] ?? [64, 32, 64]; return { x: s.origin.x + z[0] / 2, z: s.origin.z + z[2] / 2 }; };
const hp = (n) => `§8(${R4_HP[n] / 2} hearts)§7`;

// ---------------------------------------------------------------- realms & keys
registerCodexPage("realms", { id: "realms:tide", title: "The Tidewake Sea", icon: ITEM("tide_key"), body: () =>
  "§7Open water over a sand seabed: big islands, sandbars, reef atolls and sea-stack arches, harbor hamlets, "
  + "lighthouses, sunken ruins and wrecks. The tide turns every five minutes (see §fRealm Hazards§7).\n\n"
  + `§f§lBrinewatch§r§7, the town of four islands round the arrival (${xyz(SITES.tideArrival.spot)}): Harbor Master `
  + "Maren, Shipwright Odo, Coral-Singer Ysolde and Lookout Teo. No creature spawns in town.\n"
  + `§f§lThe Coralspire§r§7 around ${xz(SITES4.coralspire.centre)} (x, z): a spire city of coral and prismarine - `
  + "pods, bridges and crowns, Tide Sentinels on guard, air vents below, the richest chests in the sea.\n"
  + `§f§lThe Drowned Armada§r§7: the flagship around ${xz(SITES4.flagship.centre)} (treasure hold below decks) and a `
  + `half-sunk escort around ${xz(SITES4.escort.centre)}.\n`
  + `§f§lThe Leviathan Reef§r§7, Bell Altar around ${xyz(SITES.reefArena.altar)}: Cinderwake.\n`
  + `§f§lThe Sunken Citadel§r§7 around ${xz(mid(SITES.sunkenCitadel))} (x, z): its two vault chests each hold a Sunken Bell.\n\n`
  + "§3§lTide Key§r\n" + recipeText(`${NS}:tide_key`) });
registerCodexPage("realms", { id: "realms:scar", title: "The Glowscar Wastes", icon: ITEM("scar_key"), body: () =>
  "§7A scarstone plain round a reactor that went critical: mesas, impact craters, ruined city blocks, geyser "
  + "fields, crystal fields and pools of §aglow sludge§7 (it burns and poisons). Radiation and acid storms are real "
  + "here (see §fRealm Hazards§7).\n\n"
  + `§f§lLast Light§r§7, the walled settlement round the arrival (${xyz(SITES.scarArrival.spot)}): Warden Kessa Vane, `
  + "Medic Ilsa, Scrapwright Dov and Stormwatcher Ama. No creature spawns inside; rads drain faster.\n"
  + `§f§lThe Reactor Spire§r§7 around ${xz(SITES4.reactorSpire.centre)} (x, z): the ruined district round the cracked `
  + "spire - catwalks, loot rooms high up, and a core that is still hot.\n"
  + `§f§lThe Iron Behemoth§r§7 around ${xz(SITES4.crawler.centre)}: a crashed land-crawler with a cargo hold and a split reactor.\n`
  + `§f§lGround Zero§r§7, the crater altar around ${xyz(SITES.groundZero.altar)}: Skarnox.\n`
  + `§f§lThe Reactor Vault§r§7 around ${xz(mid(SITES.reactorVault))} (x, z), sunk into the ground: two vault chests each hold a Tyrant Lure.\n\n`
  + "§a§lScar Key§r\n" + recipeText(`${NS}:scar_key`) });

// ---------------------------------------------------------------- creatures
registerCodexChapter("creatures", { title: "Realm Creatures", icon: ITEM("tide_scale"), order: 35 });
registerCodexPage("creatures", { id: "creatures:tide", title: "Creatures of the Tidewake", icon: ITEM("tide_scale"), order: 0, body: () =>
  `§b§lReef Clacker§r ${hp("reef_clacker")} - a crab of the islands and sandbars. Hit it and it may pull into its shell `
  + "for a moment: wait it out. §8Drops: prismarine, cod, emeralds, Tide Scales.\n"
  + `§b§lLantern Eel§r ${hp("lantern_eel")} - a lure-lit eel in open water. When its lure brightens and crackles, get `
  + "out of the water or out of reach: the jolt only hits swimmers. §8Drops: Air Bladders, glow ink, prismarine crystals.\n"
  + `§b§lTide Sentinel§r ${hp("tide_sentinel")} - a prismarine guardian with a glowing core. Both fists go up, then it `
  + "slams a ring of surf: back off or jump it. Rare, and on guard at the Coralspire and the Armada. §8Drops: prismarine, "
  + "sea lanterns, Tide Scales, emeralds, rarely a Heart of the Sea.\n"
  + `§b§lGale Ray§r ${hp("gale_ray")} - a manta that rides the sea wind. It climbs, tucks its wings and dives in a `
  + "straight line: side-step. §8Drops: Air Bladders, phantom membrane, feathers." });
registerCodexPage("creatures", { id: "creatures:scar", title: "Creatures of the Glowscar", icon: ITEM("glow_gland"), order: 1, body: () =>
  `§a§lGlowmaw Stalker§r ${hp("glowmaw_stalker")} - a crystal-backed hound that hunts in pairs. It crouches and `
  + "growls before it pounces; its bite is radioactive. §8Drops: Glow Glands, bones, leather, Fission Crystals.\n"
  + `§a§lSludge Bloater§r ${hp("sludge_bloater")} - a toad with a gas sac on its back. When it swells, run: it bursts `
  + "in a cloud of toxic gas that lingers, and leaves an acid pool when it dies. §8Drops: Glow Glands, slime, rarely an "
  + "Antirad Tonic.\n"
  + `§a§lScrap Walker§r ${hp("scrap_walker")} - a rusted two-legged machine with a rivet gun. Its lamp flares as it locks `
  + "on; three rivets follow to that spot. Keep moving, or put a wall between you. §8Drops: iron, copper, redstone, "
  + "gunpowder, Fission Crystals, rarely netherite scrap.\n"
  + `§a§lFission Mite§r ${hp("fission_mite")} - glowing crystal ticks that swarm. Each one pops in a little flash of `
  + "radiation when it dies. §8Drops: glowstone dust, Fission Crystals, amethyst." });
registerCodexPage("creatures", { id: "creatures:ways", title: "Where They Come From", icon: ITEM("air_bladder"), order: 2, body:
  "§7The realm creatures come a few at a time, out of sight - on the islands and in the sea round you, or across the "
  + "wastes - and only while someone is out exploring. They never come into the towns (Brinewatch, Last Light) or "
  + "into a boss arena (only the kaiju belongs there), and they wander off when nobody is near.\n\n"
  + "§7The spire cities and the wrecks keep a few posted as guards.\n\n"
  + "§7Every move has a tell - a sound, a glow and an animation - before it lands. Watch for it." });

// ---------------------------------------------------------------- hazards
registerCodexChapter("hazards", { title: "Realm Hazards", icon: ITEM("antirad_tonic"), order: 36 });
registerCodexPage("hazards", { id: "hazards:tides", title: "Tides & Currents", icon: ITEM("tide_key"), order: 0, body: () => {
  const t = tideState();
  return `§7The Tidewake's tide turns every §f${TIDE_TICKS / 1200} minutes§7.\n\n`
    + "§b- §fFlood§7: the great currents run §fout§7 from Brinewatch.\n"
    + "§b- §fEbb§7: they run §fhome§7 to Brinewatch, and whirlpools open in deep water.\n\n"
    + `§7The currents: ${CURRENTS.map((c) => `§b${c.name}§7 (${c.out.replace("toward ", "to ")})`).join(", ")}. You can see `
    + "them: streaks of foam on the water, all running one way. Swim or row into one and it carries you along - you "
    + "can always swim back out.\n\n"
    + (t.flood ? `§7Right now: §bflood tide§7, turning in §f${mins(t.left)}§7.` : `§7Right now: §3ebb tide§7, turning in §f${mins(t.left)}§7.`);
} });
registerCodexPage("hazards", { id: "hazards:whirl", title: "Whirlpools & Vents", icon: ITEM("air_bladder"), order: 1, body:
  "§b- §fWhirlpools§7 open on the ebb tide, in deep water. They pull swimmers and boats round and in. Reach the eye and "
  + "the sea throws you clear (you float down slowly) along with something from the deep. They do no harm.\n"
  + "§b- §fAir vents§7 bubble up from the seabed under the Coralspire and the reef atolls. Swim through a bubble column "
  + "for a lungful of air: §fWater Breathing§7 for 20 s.\n"
  + "§b- §fAir Bladders§7 (from Lantern Eels and Gale Rays, or whirlpools): use one for §fConduit Power§7 for a minute." });
registerCodexPage("hazards", { id: "hazards:rads", title: "Radiation", icon: ITEM("antirad_tonic"), order: 2, body: (p) => {
  const r = Math.round(radsOf(p));
  return "§7In the Glowscar Wastes a §fRADS§7 meter (0-100) shows on your action bar.\n\n"
    + "§a- §7It climbs in §fhot spots§7 (crater floors, the reactor spire's core, the Iron Behemoth's reactor), out in "
    + "the open in an §facid storm§7, in §fglow sludge§7, and from creature bites and bursts.\n"
    + "§a- §7It drains slowly elsewhere, faster inside §fLast Light§7, fastest in Medic Ilsa's shower tent; leaving the "
    + "wastes drains it too.\n"
    + "§a- §640+§7 Weakness. §c65+§7 Hunger and Mining Fatigue. §485+§7 a pulse of Poison now and then. It never kills on its own.\n"
    + "§a- §eAntirad Tonic§7: clears it and halves what you take for 2 minutes. Milk halves it.\n\n"
    + `§7Your meter now: §f${r}§7.\n\n§e§lAntirad Tonic§r\n` + recipeText(`${NS}:antirad_tonic`);
} });
registerCodexPage("hazards", { id: "hazards:storms", title: "Acid Storms & Geysers", icon: ITEM("glow_gland"), order: 3, body: () => {
  const s = stormState();
  return "§e- §fAcid storms§7 roll over the wastes every 8-12 minutes while someone is out there, after a 20 s warning, "
    + "and last a minute or so: the sky turns green and the rain hisses. Under any roof you are safe; in the open your "
    + "rads climb. Boss arenas are spared.\n"
    + "§e- §fGlow geysers§7 (geyser fields, the mesas, the reactor spire) rumble and spark for 2 s, then erupt. Stand "
    + "on the vent and it throws you high into the air, with Slow Falling to land - the way onto the mesas.\n\n"
    + (s.phase === "storm" ? `§7Right now: §2a storm§7, about §f${mins(s.left)}§7 left.`
      : `§7Next storm: in about §f${mins(s.left)}§7 of time in the wastes.`);
} });

// ---------------------------------------------------------------- folk
const FOLK_PAGES = [
  ["odo", "Shipwright Odo Hask", "tide_scale", "Brinewatch's east ward (the boatyard)",
    "§b- §7directions to the Drowned Armada\n§b- §fSalvage a Heart of the Sea§7: 6 Tide Scales + 2 Nautilus Shells + 8 Emeralds\n"
    + "§b- §fA sturdy chest boat§7: 3 Emeralds\n§b- §7how to ride the currents, and the tide"],
  ["ysolde", "Coral-Singer Ysolde", "air_bladder", "Brinewatch's west ward (the reef chapel)",
    "§b- §fSing a Conduit§7: 1 Heart of the Sea + 4 Nautilus Shells + 4 Tide Scales\n"
    + "§b- §fTwo Air Bladders§7: 6 Prismarine Crystals + 2 Glow Ink Sacs\n§b- §7whirlpools, vents and the tide"],
  ["teo", "Lookout Teo Marrin", "tide_key", "Brinewatch's north ward (the lighthouse)",
    "§b- §7directions to the Coralspire, the flagship and the escort\n"
    + "§b- §fSignal rockets§7: 3 Gunpowder + 3 Paper + 1 Emerald for 6 Firework Rockets\n§b- §7the tide report"],
  ["ilsa", "Medic Ilsa Brann", "antirad_tonic", "Last Light's west ward (the clinic and shower tent)",
    "§a- §7reads your rads\n§a- §fAntirad Tonic§7: 3 Emeralds + 1 Glow Gland\n§a- §fDecontaminate§7: 1 Emerald clears your rads\n"
    + "§a- §7how radiation works"],
  ["dov", "Scrapwright Dov Kettle", "glow_gland", "Last Light's east ward (the workshop)",
    "§a- §7directions to the Iron Behemoth\n§a- §fFuse a Netherite Ingot§7: 2 Netherite Scrap + 4 Gold + 8 Copper\n"
    + "§a- §fRivet plate§7: 6 Iron + 6 Copper + 4 Redstone for an Iron Chestplate and a Shield\n§a- §7how Scrap Walkers shoot"],
  ["ama", "Stormwatcher Ama Reyes", "scar_key", "Last Light's north ward (the weather mast)",
    "§a- §7the storm report\n§a- §7directions to the Reactor Spire\n"
    + "§a- §fStorm kit§7: 4 Copper + 2 Glow Glands for an Antirad Tonic and 16 Scaffolding\n§a- §7storms and geysers"],
];
FOLK_PAGES.forEach(([id, name, icon, where, list], i) => registerCodexPage("folk", { id: `folk:${id}`, title: name, icon: ITEM(icon),
  order: 10 + i, body: `§7Lives in ${where}. Interact for their menu:\n\n${list}` }));
registerCodexPage("folk", { id: "folk:towns", title: "Towns and Guards", icon: "textures/items/emerald", order: 30, body:
  "§7Brinewatch (four islands) and Last Light (a walled settlement of four wards) are full of villagers with their own "
  + "trades, iron golems on watch, and the named folk above. Nothing hostile spawns inside either town.\n\n"
  + "§7Smaller harbors and survivor camps dot the realms. The spire cities, wrecks, ruins and vaults have guards of "
  + "their own - the realm's creatures, which stay while vanilla monsters are kept out.\n\n"
  + "§7Chests in the realms roll from the add-on's own loot tables: the towns are modest, the spire cities and the "
  + "wrecks rich (diamonds, enchanted gear, now and then an elytra or an enchanted golden apple), the vaults the richest." });
