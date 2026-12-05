# DBMon — a creature-collecting add-on for Minecraft Bedrock

**DBMon** brings a full monster-catching adventure to Minecraft Bedrock, in the spirit of mods like
Cobblemon and Pixelmon. It ships **200 original creatures** with blocky, Minecraft-style models.
There are turn-based battles, capsules for catching, a party and PC, a Dex, trainers on the routes,
8 gyms, an Elite Council and a Champion. Everything uses **stable APIs only**, so no experimental
toggles are needed.

> All creatures, names, moves, music and art are original to this add-on.

| Starter lines | | |
|---|---|---|
| ![](docs/previews/kindlekid.gif) Kindlekid (Flame) | ![](docs/previews/cinderhorn.gif) Cinderhorn | ![](docs/previews/calderam.gif) Calderam |
| ![](docs/previews/tusklet.gif) Tusklet (Aqua) | ![](docs/previews/tidetusk.gif) Tidetusk | ![](docs/previews/narvaliant.gif) Narvaliant |
| ![](docs/previews/budfawn.gif) Budfawn (Leaf) | ![](docs/previews/bloomstag.gif) Bloomstag | ![](docs/previews/antlarbor.gif) Antlarbor |

The full Dex: [#1–50](docs/previews/dex_sheet_1.jpg) · [#51–100](docs/previews/dex_sheet_2.jpg) · [#101–150](docs/previews/dex_sheet_3.jpg) · [#151–200](docs/previews/dex_sheet_4.jpg)

## Install

1. Download `dist/DBMon.mcaddon` and open it. Minecraft imports both packs.
2. Create a world and activate **DBMon BP** under *Behavior Packs*. The resource pack is added automatically.
   No experimental toggles are required.
3. Requires Minecraft Bedrock **1.21.130 or newer** (Script API `@minecraft/server` 2.4.0, `@minecraft/server-ui` 2.0.0).

## How to play

* **Start:** you get a **DBMon Pad** when you join. Visit **Professor Ada Quill** at the lab next to world spawn
  and choose **Kindlekid** (Flame), **Tusklet** (Aqua) or **Budfawn** (Leaf). Each has 3 evolution stages.
  You also receive 10 Capsules, 5 Tonics and 3 Berries.
* **Wild DBMon** spawn by biome (18 habitats), by time of day and underground. Rarer and stronger
  ones appear as you earn badges. Shinies are about 1 in 1024.
* **Battle:** hit or interact with a wild DBMon. The camera frames the fight, both creatures face off,
  and you pick Fight / Bag / DBMon (switch) / Run from the battle menu.
* **Catch:** throw a Capsule at a wild DBMon (use the item), or use one from the Bag in battle.
  The capsule wobbles 1–3 times before it locks. Weaken the target and inflict status first.
  Legendary and mythic DBMon must be battled first.
* **Your DBMon** follows you once sent out. Sneak + interact for its menu. Interact to **ride**
  any of the 48 rideable species: 19 walk, 10 swim (jump to rise) and 19 fly (hold jump to climb,
  look and move to steer).
* **DBMon Centers** (one at spawn, one by every gym, one at the League): the Medic heals your team and
  the Clerk sells and buys items. Healing Stations and PC Terminals work everywhere.
* **Route trainers** stand in the wild. When one spots you they shout "!" and challenge you. They come
  back for a rematch every in-game day.
* **Fishing:** aim a **Lure Rod** at water. When something bites, an aqua-leaning wild DBMon appears
  and the battle starts.
* **Evolution** happens by level, by friendship, or with type **Crystals** (16 kinds). There is an
  evolution cutscene, and you can cancel it.

### The road to Champion

Gyms are built around world spawn as you approach them. The DBMon Pad's *Guide & Map* page shows the
distance and direction to each one.

| # | Gym | Leader | Type | Badge | Levels |
|---|---|---|---|---|---|
| 1 | Greenhollow Gym | Hazel | Leaf | Sprout Badge | 12–15 |
| 2 | Tideglass Gym | Coral | Aqua | Ripple Badge | 18–21 |
| 3 | Voltworks Gym | Joule | Volt | Spark Badge | 24–27 |
| 4 | Ironfist Dojo | Rocco | Brawl | Knuckle Badge | 29–32 |
| 5 | Mirefen Gym | Vesper | Toxic | Thorn Badge | 34–37 |
| 6 | Glacier Hall | Isolde | Frost | Frostbite Badge | 39–42 |
| 7 | Duskveil Manor | Morrow | Shade | Eclipse Badge | 44–47 |
| 8 | Quarry Gym | Bram | Terra | Bedrock Badge | 49–52 |

With all 8 badges, travel to the **DBMon League**, about 1300 blocks from spawn. Beat the
**Elite Council** in order: Ferrum (Metal), Seraphine (Spirit), Zephyr (Gale), Vael (Wyrm). One loss
restarts the run. Then face Champion **Aurelia** (Lumen).

## Content

| | |
|---|---|
| Creatures | 200 species in 122 families: 9 starters, 60 common, 50 uncommon, 40 rare, 26 very rare, 10 legendary, 5 mythic |
| Types | 16: Beast, Flame, Aqua, Leaf, Volt, Frost, Terra, Gale, Brawl, Toxic, Metal, Shade, Lumen, Spirit, Swarm, Wyrm |
| Battle system | 179 moves, 40 abilities, 25 natures, IVs/EVs, stat stages, 6 status conditions, STAB, type chart, crits, priority, trainer AI (4 levels) |
| Items | 9 capsule kinds, medicine, revives, PP restores, berries, candies, 16 evolution crystals, DBMon Pad, Lure Rod, Spawn Charm |
| Blocks | Healing Station, PC Terminal, League Tile |
| World | Professor's lab, 10 DBMon Centers, 8 themed gyms, 4 Elite halls and the Champion hall, all built by script |
| Trainers | Professor, medics, clerks, 8 gym leaders, Elite Council, Champion, townsfolk, procedurally generated route trainers (36 NPC skins) |
| UI | Party HUD and battle HUD panels (JSON UI), glyph font with species portraits, HP/XP bars, type and status icons; DBMon Pad menus for party, 12-box PC, Dex, bag, trainer card, guide/map and settings |
| Audio | 200 unique cries, 53 sound effects, 6 music tracks (town, wild, trainer, gym, champion, victory) |
| Visuals | Per-species idle/walk/fly/battle/attack/special/hurt/faint/sleep/happy/capture/send-out/evolve animations, blinking eyes and moving pupils, glowing parts, shiny variants, type auras, 131 particle effects |

## Commands

| Command | Who | What |
|---|---|---|
| `/dbmon:pad` | everyone | open the DBMon Pad |
| `/dbmon:party` | everyone | open your party |
| `/dbmon:heal` | operators (cheats) | heal your party |
| `/dbmon:give <species> [level] [shiny]` | operators (cheats) | give a DBMon |
| `/dbmon:coins <amount>` | operators (cheats) | add or remove coins |
| `/dbmon:badges <count>` | operators (cheats) | set badge count |
| `/dbmon:structures <on/off>` | operators | turn automatic gym/town building on or off |
| `/dbmon:rebuild <site>` | operators (cheats) | rebuild `lab`, `center_N`, `gym_N`, `elite_N` or `champion` |

## Crafting

Capsule (4×), Prime Capsule, Apex Capsule, Tonic, DBMon Pad, Lure Rod, Healing Station and PC Terminal
are craftable. All other items come from DBMon Centers, trainers and gyms.

## Building from source

Everything (models, textures, animations, sounds, UI, entity files) is generated from `data/*.json`
by the tools in `tools/`.

```bash
npm install
npm run build      # generate packs -> typecheck -> bundle scripts -> validate -> package dist/DBMon.mcaddon
npm test           # battle engine checks (16,964 checks)
node tools/check-models.mjs      # rig checker: every part attached, mirrored pairs symmetric
node tools/render-icons.mjs      # species portraits + Dex contact sheets (headless Chromium)
node tools/render-gifs.mjs       # animated previews
```

Model notes: every creature is a rigged bone hierarchy. Limbs, tails, wings, ears and head pieces are
children of the body or head with pivots at their joints, so they move together and never come apart.
Left and right parts are mirror images. Rounded "bevelled" boxes give the soft, toy-like Cobblemon look.
`tools/check-models.mjs` verifies all 200 rigs: no floating or detached parts, symmetric pairs, centred
features.

## Known limitations

* The pack has passed static validation, but it has not been play-tested inside a running copy of
  Minecraft. Please report anything that behaves oddly.
* Flying mounts steer with impulses (Bedrock has no native flying-mount controller), so they feel
  floatier than in Java mods.
* The custom HUD uses the title/subtitle channel. Other add-ons that use titles heavily can conflict.
