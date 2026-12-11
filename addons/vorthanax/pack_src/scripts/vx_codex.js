// Vorthanax's page in the Codex, rewritten for the reworked void moveset (replaces codex.js's boss:vorthanax page).
import { NS, SITES } from "./lib.js";
import { registerCodexPage, recipeText } from "./codex.js";
import { BOSS_HP } from "./systems_data.js";

const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const at = (p) => `${Math.floor(p.x)} ${Math.floor(p.y)} ${Math.floor(p.z)}`;

registerCodexPage("bosses", { id: "boss:vorthanax", order: 0, title: "Vorthanax, the Ender Hydra",
  icon: "textures/ui/vorthanax/wp_vorthanax", body: () =>
  `§5§lVorthanax§r §7- ${BOSS_HP[`${NS}:ender_hydra`] ? num(BOSS_HP[`${NS}:ender_hydra`]) : "?"} health, three stages.\n\n`
  + "§f§lWhere:§r§7 anywhere except the Ember Abyss: the Overworld, or its own arena, the "
  + `§dThrone of Vorthanax§7 in the Shattered Rift (around ${at(SITES.riftThrone.altar)}): a 96-block ring of `
  + "obsidian and purpur with six crystal-crowned pillars. At the Throne it never strays far from the ring.\n"
  + "§f§lSummon:§r§7 use an §dAbyssal Hydra Egg§7 on the ground under open sky (nothing above for about 48 blocks), "
  + "not on Peaceful. The egg is used up. Only one hydra may hunt within 200 blocks.\n"
  + "§f§lThe egg:§r§7\n" + recipeText(`${NS}:abyssal_egg`) + "\n\n"
  + "§f§lStage I:§r§7 §dVoid Sweep§7 - the centre maw swells a void orb, then a beam carves a line across the floor "
  + "(step out of the warning marks). §dChain Lightning§7 - bolts leap from player to player, so spread out. "
  + "§dDragon's Breath§7 leaves lingering pools. §dBlink§7 - it tears through the void to your flank. "
  + "§dWing Gust§7 throws back anyone in front of it. It still bites, sweeps its tail and slams.\n"
  + "§f§lStage II:§r§7 §dRift Portals§7 open on the pillar crowns and spit crystal shards; one drops a "
  + "§dVoid Crystal§7 that heals it - break crystals first. §dGravity Well§7 lifts everyone near the rune, then slams "
  + "them down. §dVoid Storm§7 splits the sky: watch for the runes on the ground before each strike.\n"
  + "§f§lStage III:§r§7 the §dEnder Ray§7 - three maws join into one beam that rakes the arena, and every attack "
  + "comes faster.\n"
  + "§f§lTips:§r§7 bring a bow for the crystals, keep moving sideways during beams, and never stand in a group.\n"
  + "§f§lDrops:§r§7 28-36 Hydra Scales, 1-2 Void Hearts, 8-14 Rift Shards, the §5Hydra Egg§7 (it hatches a companion) "
  + "and 60,000 XP." });
