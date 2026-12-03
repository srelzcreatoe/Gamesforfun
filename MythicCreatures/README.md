# Mythic Creatures: Minecraft Bedrock Add-On

Eleven new mythical creatures for Minecraft Bedrock Edition. Seven are boss fights with scripted AI: the
Minotaur, the Basilisk (a giant serpent), the Fallen King and his Royal Guard, the Kraken, the Cyclops, the
Phoenix and the Wendigo. The Griffin, Centaur and Unicorn are rideable or allied creatures. The add-on
also includes 24 new items, crafting recipes and summoning relics.

**No experimental toggles are needed.** The add-on uses only stable entity components and the stable
Script API (`@minecraft/server` 2.0.0). You can turn it on in any world, including existing survival worlds.

![All creatures](docs/lineup.png)

## Install

1. Download `dist/MythicCreatures.mcaddon` and open it. Minecraft imports both packs.
   On consoles or servers, install `MythicCreatures_BP.mcpack` and `MythicCreatures_RP.mcpack` separately.
2. Edit your world, then under **Behavior Packs** activate *Mythic Creatures (Behavior)*. The resource pack
   is added automatically.
3. You do not need to turn on any experiments. You need Minecraft Bedrock **1.21.90 or newer**.

Every creature has a spawn egg in the creative inventory. You can also summon them with
`/summon mythic:minotaur` (or `basilisk`, `fallen_king`, `royal_guard`, `kraken`, `cyclops`, `griffin`,
`phoenix`, `wendigo`, `centaur`, `unicorn`).

## The creatures

| Creature | Health | Where it spawns | What it does |
|---|---|---|---|
| **Minotaur** (boss) | 240 | Caves anywhere in the Overworld; badlands and savanna at night | Cleaves, ground slams and long bull charges. If you dodge a charge, it hits the wall and is stunned, and takes **+50% damage**. Below 50% health it enrages and gets faster and stronger. |
| **Basilisk** (boss) | 260 | Jungles and swamps at night; lush caves | Spits venom (three shots at a time when enraged) and sweeps its tail. Its **petrifying gaze** turns you to stone unless you look away when the warning appears. It can wrap you in its coils; deal 30 damage to break free. |
| **Fallen King** (boss) | 400 | Dark forest and pale garden at night; soul sand valley | Summons Royal Guards, calls down telegraphed soul-lightning strikes, pulls you in with his decree and slams lines of soul fire. In phase 2 he has a wither aura. His guards crumble when he dies. |
| Royal Guard | 36 | With the King, or in small patrols | Raises its shield to block frontal hits and protects its king. |
| **Kraken** (boss) | 320 | Deep oceans | Capsizes boats, grabs you and drags you under, sprays blinding ink, and makes whirlpools in phase 2. |
| **Cyclops** (boss) | 230 | Mountains and windswept hills | Throws boulders that lead their target and stomps out shockwaves. **Its eye is a weak spot**: hitting it high stuns the Cyclops. |
| **Phoenix** (boss) | 150 | Basalt deltas and crimson forest; rarely over deserts and badlands | Flies, bursts in fire novas, dive-bombs and shoots fireballs. Water hurts it. **When it first dies it is reborn** in blue soul fire, stronger than before. |
| **Wendigo** (boss) | 140 | Taiga and snowy biomes at night | Freezes while you look at it. When you look away it turns invisible and fast. It screeches, lunges, drains your life and heals by feeding. It vanishes at sunrise unless it was summoned or name-tagged. |
| Centaur | 80 | Plains, savanna and meadows, in groups | Peaceful toward players unless attacked, and hunts nearby monsters. It fires five-arrow volleys, kicks anything behind it and gallops out of melee range. |
| Griffin | 60 | Mountains, meadows, badlands and savanna | Tame it with raw meat or fish, then saddle it and **fly**. Look where you want to go, hold forward to fly, press jump to climb, and let go to glide. Wild griffins screech and dive at you. |
| Unicorn | 70 | Flower forests, cherry groves, meadows and birch forests | Tame it with golden apples or golden carrots. A tamed unicorn **heals its owner** with an aura. When ridden, press jump for a high leap. Wild unicorns charge horn-first and teleport away when badly hurt. |

### How the AI works

* **Pathfinding.** All creatures use vanilla pathfinding: walk, hover and swim navigation, with door
  opening, water and hazard avoidance and target tracking. Scripts add to it, they don't replace it.
* **Scripted brains.** Each creature has its own script that picks abilities based on distance, angle,
  crowding and health. Abilities have cooldowns and readable wind-ups, so you can learn to dodge them.
* **Anti-cheese.** Bosses detect when they are stuck or when you pillar up out of reach. They leap up to you,
  or teleport if they have been stuck far away for a long time. Their attacks hit groups of players, and
  they regenerate slowly once they have been out of combat for 15 seconds.
* **Phases.** Most bosses enrage or enter a second phase at low health. The phase is saved, so it
  survives the world being reloaded.

## Items

| Item | How to get it | What it does |
|---|---|---|
| Minotaur War Horn | Minotaur | Use it to give yourself, nearby players and your tamed pets Strength II, Speed and Resistance for 30 s (60 s cooldown). |
| Labrys | Minotaur (35%) or crafted | A heavy axe whose hits cleave every enemy in an arc in front of you. |
| Basilisk Scale | Basilisk | Use it to cure poison and wither, then become immune to them with Resistance for 60 s. Also used in crafting. |
| Basilisk Fang | Basilisk | Crafting material. |
| Venomfang | Crafted | A sword that poisons and slows. It withers undead instead, because poison doesn't affect them. |
| Fallen King's Crown | Fallen King | A helmet that gives +4 hearts and Resistance while you wear it. |
| Royal Greatsword | Fallen King (50%) | Use it to strike the block or mob you're looking at with soul lightning, up to 32 blocks away. |
| Royal Sigil | Royal Guard (6%) | Needed to craft the Royal Decree. |
| Kraken Tentacle | Kraken | Food. Eating it gives Water Breathing for 2 min. |
| Abyssal Pearl | Kraken | Hold it in either hand to get Conduit Power and Resistance while in water. |
| Cyclops Eye | Cyclops | Hold it in either hand for Night Vision. |
| Griffin Feather | Griffin | Hold it in either hand for Jump Boost. It also slows your fall automatically. |
| Phoenix Feather | Phoenix | **Automatic revive:** if your health drops to 3 hearts or less while one is anywhere in your inventory, it burns up and restores you to full health, knocking back nearby enemies and setting them on fire (60 s cooldown). |
| Unicorn Horn | Unicorn (50%) | Use it to remove negative effects and heal all players within 8 blocks. |
| Wendigo Heart | Wendigo | Food. Eating it gives Strength II, Speed II and Night Vision for 60 s, but also hunger and nausea. |
| Wendigo Antler | Wendigo (50%) | Hold it in either hand for Speed and Strength at night. |
| Centaur Hoof | Centaur (35%) | Hold it in either hand for Speed and Jump Boost. |

### Summoning relics

Use a relic to summon its boss for a rematch. Each relic is used up, except in Creative mode. Summoned
bosses never despawn.

| Relic | Recipe (crafting table, 3×3) | Summons |
|---|---|---|
| Labyrinth Totem | Iron block in the centre, hay blocks on the edges, bone blocks in the corners | Minotaur |
| Basilisk Egg | Emerald block in the centre, spider eyes on the edges, slime balls in the corners | Basilisk |
| Royal Decree | Skeleton skull in the centre, Royal Sigils on the left and right, diamonds on the top and bottom, gold ingots in the corners | Fallen King |
| Abyssal Lure | Nautilus shell in the centre, ink sacs on the edges, prismarine shards in the corners. **Use it next to deep water.** | Kraken |
| Giant's Effigy | Eye of ender in the centre, raw iron on the edges, mossy cobblestone in the corners | Cyclops |
| Phoenix Ember | Fire charge in the centre, gold ingots on the edges, blaze rods in the corners | Phoenix |
| Wendigo Effigy | Soul lantern in the centre, rotten flesh on the edges, bones in the corners | Wendigo |

Other recipes:
* **Labrys:** Iron Horn Iron / Iron Stick Iron / _ Stick _, where Horn is a Minotaur War Horn.
* **Venomfang:** Basilisk Fang above a Basilisk Scale above a stick.

## About the design

* **Vanilla-style textures.** Every texture is low-resolution pixel art drawn by the build scripts with
  Minecraft-style palettes, edge shading and noise, so the creatures look at home next to vanilla mobs.
* **Symmetrical models.** Models are built from one half and mirrored automatically: limbs, wings, horns
  and locators. The left and right sides always match exactly.
* **Natural spawning.** Every creature has spawn rules for fitting biomes, light levels and difficulties,
  plus a spawn egg. Bosses are rare (one at a time per area). Centaurs and Royal Guards spawn in groups.

## Building from source

The packs are generated by Python scripts. You need Python 3 with Pillow, and Node 18+ for checking.

```bash
cd MythicCreatures
python3 tools/build.py                 # writes packs/ and dist/*.mcaddon, dist/*.mcpack
cd tools && npm install                # TypeScript, schemas, three.js for previews
node_modules/.bin/tsc -p tsconfig.scripts.json --noUnusedLocals   # type-check the scripts
cd .. && node tools/validate.mjs       # schema + cross-reference checks
node tools/preview/render.mjs packs/MythicCreatures_RP out/        # render preview sheets (needs Playwright)
```

`tools/validate.mjs` checks the files against the published Bedrock JSON schemas, skipping the few schemas
that are known to be wrong. It also checks that
geometry, textures, animations, render controllers, loot tables, items and language keys all line up.
If you set `VANILLA_RP` to a vanilla resource list, it also checks every sound and particle ID.

Source layout:
* `tools/creatures/*.py` contains each creature's model, texture, animations, behaviour, spawn rules and loot.
* `tools/items.py` contains the items, icons, recipes and the crown model.
* `src/scripts/` contains the Script API code: `core.js` (the AI framework), `creatures/*.js` (one brain per
  creature) and `items.js` (item powers and summoning).
