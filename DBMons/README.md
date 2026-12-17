# DBMon — a creature-collecting add-on for Minecraft Bedrock

**DBMon** brings a full monster-catching adventure to Minecraft Bedrock, in the spirit of mods like
Cobblemon and Pixelmon. It ships **244 original creatures** with blocky, Minecraft-style rigged models.
There is a long story campaign, **The Dreamroot Saga**, with a rival, a villain team, cutscenes and five
story legendaries. There are also turn-based battles with cinematic moves, **Mega Evolution**, capsules
for catching, a party and PC, a Dex, trainers on the routes, 8 gyms, an Elite Council and a Champion,
plus a custom biome, the **Dreamroot Grove**. Everything uses **stable APIs only**, so no experimental toggles are needed.

> All creatures, names, moves, music and art are original to this add-on.

| Monklet line (Brawl / Terra) | | | Legendaries | |
|---|---|---|---|---|
| ![](docs/previews/monklet.gif) Monklet | ![](docs/previews/tuskape.gif) Tuskape | ![](docs/previews/haloback.gif) Haloback | ![](docs/previews/fulminyx.gif) Fulminyx | ![](docs/previews/voidmind.gif) Voidmind |

**Videos:** [all 16 starter lines](docs/videos/starters.mp4) · [Mega Evolutions](docs/videos/megas.mp4) · [Dreamroot Grove](docs/videos/grove_turntable.mp4)

**Pictures:** [starter lines](docs/previews/starters_sheet.jpg) · [Megas](docs/previews/megas_sheet.jpg) · [UI screens](docs/previews/ui_sheet.jpg) · [Dreamroot Grove](docs/previews/grove.jpg) ([night](docs/previews/grove_night.jpg))

The full Dex: [#1–50](docs/previews/dex_sheet_1.jpg) · [#51–100](docs/previews/dex_sheet_2.jpg) · [#101–150](docs/previews/dex_sheet_3.jpg) · [#151–200](docs/previews/dex_sheet_4.jpg) · [#201–241](docs/previews/dex_sheet_5.jpg)

![UI screens](docs/previews/ui_sheet.jpg)

## New: Remodel update

Previews: [before and after, part 1](docs/preview/models/before_after_1.jpg) · [part 2](docs/preview/models/before_after_2.jpg) · [dragon wings](docs/preview/models/dragon_wings.jpg) · [eyes](docs/preview/models/eyes.jpg) · [whole roster #1-60](docs/preview/models/roster_1.jpg), [#61-120](docs/preview/models/roster_2.jpg), [#121-180](docs/preview/models/roster_3.jpg), [#181-240](docs/preview/models/roster_4.jpg), [#241-244](docs/preview/models/roster_5.jpg) · [town, dry even in a swamp](docs/preview/models/town_dry.jpg)

- **Every DBMon remodelled.** 216 species got new designs, and every evolution line was reworked so each
  stage has its own silhouette. First stages are compact and round. Middle stages gain new features.
  Final forms stand taller and get their signature manes, horns, crests, armour and tails. Look-alikes
  across the roster were separated: for example, the kangaroo line now boxes with red gloves and no longer
  looks like the rabbits or Rhinorush. On top of that, every species has its own proportions (legs, body,
  head, snout, ears, tail and neck), so no two share the same body shape.
- **Classic eyes.** The eyes use the original DBMon style again: glossy dark eyes for cute DBMon, sharp
  eyes under a brow for fierce ones and round eyes with a moving pupil for the rest. Beaks and brows sit
  around the eyes, never over them.
- **Every dragon has its own wings.** The 16 dragons now have 14 different wing styles between them: little stub
  wings, crystal shards, bat wings, flaming wings, lava wings with rocky bones, ice wings, storm-cloud
  wings, metal sword-feathers, tattered shadow wings, ghostly bone wings, dragonfly wings, leaf wings, and a
  regal two-pair feathered set. Wings grow with each evolution, rest raised over the back, and open out
  to beat when the dragon flies. Species can pick a style with `look.wings` (see `data/SCHEMA.md`).
- **Every joint moves.** Brows, antennae, mandibles, folded wings, tail tips, feet, crystals, sprouts,
  necks and ears all have their own gentle motion. The motion is small and never moves the whole body, so
  nothing jitters or slides. Brows frown in battle, birds stretch their wings now and then, and bugs clack
  their mandibles.
- **The monkey starters, rebuilt from concept art.** Monklet sits on a pebble, Tuskape rides a cloud with
  its staff slung across its back, and Haloback stands on a golden cloud holding a red staff. Rhinorush has
  its own rhino model.
- **Psylith, a story-only legendary.** Psylith was engineered in a Team Hollow lab and never appears in the
  wild. Chapter 8 frees it from its pod in a cutscene. In the postgame it waits for you on a stormy night.
- **Capsule throws with camera work.** The camera follows the capsule, the DBMon faces you, and the
  capsule's front faces you while it shakes. Trainers throw their DBMon out at the start of a battle, and
  big hits flash, shake and send out shockwaves.
- **The town never floods.** The lab, DBMon Center, the new DBMon Mart and the town houses sit on raised
  foundations with grassy banks, so a swamp or river spawn can no longer cover them with water. The town is
  bigger, with three more houses, a fountain square and boardwalks over water.

## New: Town, capsules and Pad update

Previews: [starter town and cottages](docs/preview/town/town_and_cottages.jpg) · [new DBMon Pad and HUD](docs/preview/town/ui_pad_and_hud.jpg) · [new capsules](docs/preview/town/new_capsules.jpg) · [bird variety](docs/preview/town/bird_variety.jpg)

- **A little town and cottages.** Five cottages, footpaths and lamp posts now surround the lab and the
  DBMon Center. Out in the world, cottages appear as you explore: about two in every five 160×160 areas,
  in oak, birch, spruce, desert (on sand) and snowy (on snow) styles. A cottage is only built where the
  house and its yard are dry and flat, with no cliff, ravine or steep slope right next to it. That means
  no houses in the ocean, in rivers or hanging off mountain edges. Each one has a real door, a gable
  roof, a bed, a table and chairs, a kitchen, shelves and a chest of useful loot. A resident lives
  inside and gives each player a one-time gift. Existing worlds get the town too.
- **Catching like it should look.** The capsule pops open and the DBMon shrinks into it in a red-and-white
  light stream. The capsule then drops, bounces, shakes, and either clicks shut or bursts open. All ten
  capsules have a new, detailed design, each with its own pattern and a glowing gem.
- **The DBMon Pad has its own look.** The Pad and every menu built on it (party, PC, Dex, bag, shop,
  guide, journal, partner, settings, confirmations) use a new neon panel style with tiles and paging,
  instead of plain Minecraft buttons. Sliders and text boxes still use the game's own form.
- **Battles stay in place.** You stand behind your DBMon, the two DBMon face each other, and nobody
  wanders off mid-fight. Contact moves lunge and return.
- **Flashier battle text.** Every move gets a type-coloured callout, along with CRITICAL HIT!,
  SUPER EFFECTIVE!, fainted, LEVEL UP!, GOTCHA!, VICTORY! and DEFEAT banners.
- **Cutscenes on the ground.** Story characters spawn on the ground, not on roofs, and walk along the
  terrain instead of floating.
- **Party HUD.** Each slot shows the portrait, name, level, HP bar and status. The locator bar marks
  your next gym or story goal (Minecraft 1.26.30 or newer).
- **More varied birds.** The 21 birds now have 11 body plans: songbird, raptor, thunderbird, owl, crane,
  stilt-walker, swan, gull, vulture, penguin and bat.
- **Fresh portraits.** Every portrait was re-rendered from the new models, and the build now re-renders
  any portrait whose model has changed.
- **Content log fixes.** Fixes cover recipe unlock data, the mega locator errors, the particle `v.size`
  errors and the `give` command alias clash (it is now `/dbmon:givemon`).

## New: The Dreamroot Saga update

Previews: [story dialogue](docs/preview/update/story_dialogue.png) · [title banners and quest tracker](docs/preview/update/banners_and_quest_hud.png) · [Elder Dreamroot Grove](docs/preview/update/elder_dreamroot_grove.png) ([turntable video](docs/preview/update/elder_grove_turntable.mp4)) · [monkey line and the new legends](docs/preview/update/monkey_line_and_legends.png)

- **Story campaign.** Chapters run from the Professor's lab to the Champion and beyond, paced against the
  gym levels. Your rival Rook picks the starter with the type edge and battles you at key points. Team
  Hollow is stealing the region's dreams. There are cutscenes, a Cobblemon-style dialogue box with
  portraits and choices, a quest tracker on the HUD and a Journal in the DBMon Pad. Story mode can be
  turned off in Settings. Existing saves skip ahead to match the badges they already have.
- **Story legendaries.** Fulminyx and Voidmind appear in the story, plus two new ones: **Elderoot**
  (#242, the guardian of the groves) and **Somnara** (#243, the keeper of dreams). Each has its own
  cinematic signature move.
- **Bigger Dreamroot Groves.** The groves are larger and each has a name. The Moonwell Grove holds the
  **Elder Dreamroot**, a giant tree with a glowing hollow, roots, hanging strands and a moonlit pond.
  Groves built in older worlds widen around what is already there.
- **Cinematic battles.** Trainers get title-card intros, and wild and legendary DBMon get hero-shot
  entrances. Crits and super-effective hits punch the camera in. Big moves show a type banner, and the
  final KO gets a banner and an orbiting finisher shot.
- **Partner bond.** These are features fans have asked for for a long time:
  - Friendship grows as you walk with your partner out, win battles and talk to it.
  - A partner at 220+ friendship may hang on at 1 HP, shake off a status condition and land more
    critical hits.
  - **Partner Talk** (*Pad > Partner*): your partner reacts to the time, the place, its health and its
    type. Once a day it may hand you an item it found.
  - **Memories**: every DBMon remembers the day you met, its evolutions, the badges you won together,
    the legends you faced and its win milestones.
  - **Photo Mode**: six camera shots (hero, portrait, profile, duo, bird's eye, slow orbit) and five
    poses, with the HUD hidden for clean screenshots.
  - **Idle life**: stand still and your partner sits beside you, or dozes off at night.

## Install

1. Download `dist/DBMon.mcaddon` and open it. Minecraft imports both packs.
2. Create a world and activate **DBMon BP** under *Behavior Packs*. The resource pack is added automatically.
   No experimental toggles are required.
3. Requires Minecraft Bedrock **1.26.30 or newer** (Script API `@minecraft/server` 2.8.0, for the locator-bar waypoints, `@minecraft/server-ui` 2.0.0).

**Updating.** Every release has a higher pack version (shown at the start of the pack description, for
example `v1.1.27`), so a new download imports over the old one. Builds made before v1.1 were all
version 1.0.0. If Minecraft still says *Duplicate pack detected*, delete the old DBMon packs under
*Settings > Storage* and open the new `.mcaddon` again. Then check that your world's behavior and
resource packs show the new version.

## How to play

* **Start:** you get a **DBMon Pad** when you join. Visit **Professor Ada Quill** at the lab next to world spawn
  and pick your partner from a grid of **16 starters**, one for every type. Each line has 3 stages, and
  every final stage has its own **signature move** with a cinematic sequence.
  You also receive 10 Capsules, 5 Tonics and 3 Berries.
* **Wild DBMon** spawn by biome (18 habitats), by time of day and underground. Rarer and stronger
  ones appear as you earn badges. Shinies are about 1 in 1024.
* **Battle:** hit or interact with a wild DBMon. The camera frames the fight, both creatures face off,
  and you pick Fight / Bag / DBMon (switch) / Run. Move cards show type, category and PP; hover one for
  power, accuracy, crit chance and how effective it is against the foe. Strong moves play camera shots,
  lunges, beams and impact effects.
* **Mega Evolution:** after your third badge the Professor gives you a **Mega Ring**. In battle, open
  FIGHT and arm the ring before choosing a move: an eligible DBMon (every final starter, plus Fulminyx)
  Mega Evolves for the rest of the battle, once per battle. Voidmind takes its **Shadow Form** instead.
* **Catch:** throw a Capsule at a wild DBMon (use the item), or use one from the Bag in battle.
  The capsule wobbles 1–3 times before it locks. Weaken the target and inflict status first.
  Legendary and mythic DBMon must be battled first.
* **Your DBMon** follows you once sent out. Sneak + interact for its menu. Interact to **ride**
  any of the 54 rideable species: 23 walk, 10 swim (jump to rise) and 21 fly (hold jump to climb,
  look and move to steer).
* **Dreamroot Groves:** three small groves of mint moss, pale blossom trees, glowing caps and a crystal
  shrine grow around the world the first time you come near. Inside, a pastel haze, petals and glowing
  motes drift by, and wild DBMon there are mostly Lumen, Spirit, Leaf, Gale and Swarm types: rare ones
  appear three times as often and shinies are 1 in 256. The Pad's *Guide & Map* points to the nearest one.
* **DBMon Centers** (one at spawn, one by every gym, one at the League): the Medic heals your team and
  the Clerk sells and buys items. Healing Stations and PC Terminals work everywhere.
* **Route trainers** stand in the wild. When one spots you they shout "!" and challenge you. They come
  back for a rematch every in-game day.
* **Fishing:** aim a **Lure Rod** at water. When something bites, an aqua-leaning wild DBMon appears
  and the battle starts.
* **Evolution** happens by level, by friendship, or with type **Crystals** (16 kinds). There is an
  evolution cutscene, and you can cancel it.
* **Interface:** a Cobblemon-style UI with a party column on the left, battle cards with portraits,
  team dots, stat stages and a turn counter, a battle log, and Info/Moves/Stats summary pages.
  *Settings* on the Pad switches between light and dark themes, or back to the classic text panels.

### Starter lines

| Line | Type | Signature move |
|---|---|---|
| Kindlekid → Cinderhorn → Calderam | Flame | Magma Ram |
| Tusklet → Tidetusk → Narvaliant | Aqua | Tidal Lance |
| Budfawn → Bloomstag → Antlarbor | Leaf | Verdant Crown |
| Monklet → Tuskape → Haloback | Brawl / Terra | Halo Hammer |
| Snarlet → Rushound → Kingfang | Beast | Alpha Rush |
| Zippex → Voltraptor → Thundrex | Volt | Dynamo Fang |
| Chillpip → Penglace → Glaciknight | Frost | Glacier Waltz |
| Molekin → Diggrind → Tectodon | Terra | Tectonic Drill |
| Gustling → Galehawk → Stormtalon | Gale | Skyfall Talon |
| Croaklet → Venotoad → Shinobog | Toxic | Venom Kata |
| Armadink → Shieldillo → Paladillo | Metal | Aegis Breaker |
| Shadekit → Gloomfox → Noctisune | Shade | Nightfall Veil |
| Solcub → Sunmane → Solarion | Lumen | Dawn Roar |
| Wispet → Phantorch → Sepulcrown | Spirit | Lantern Requiem |
| Larvex → Beetlance → Hercoleon | Swarm | Horn Guillotine |
| Scalekin → Wyverang → Dracolossus | Wyrm | Comet Cataclysm |

Two legends have signature moves of their own. **Voidmind** (Spirit / Shade, *Void Psystorm*, Shadow
Form) can appear at night in caves and the End once you hold all 8 badges. **Fulminyx** (Volt / Brawl,
*Plasma Fang Rush*, Mega Fulminyx) is mythic: after you become Champion it may descend on mountains and
savannas at night, far more often during a thunderstorm.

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
| Creatures | 243 species in 139 families: 16 starter lines (48 species), 60 common, 50 uncommon, 40 rare, 26 very rare, 12 legendary, 7 mythic |
| Mega Evolution | 18 forms (every final starter, Mega Fulminyx and Shadow Voidmind) with their own models, stats, auras and a transformation cutscene; Mega Ring |
| Types | 16: Beast, Flame, Aqua, Leaf, Volt, Frost, Terra, Gale, Brawl, Toxic, Metal, Shade, Lumen, Spirit, Swarm, Wyrm |
| Battle system | 199 moves (20 signature moves with cinematic sequences), 40 abilities, 25 natures, IVs/EVs, stat stages, 6 status conditions, STAB, type chart, crits, priority, trainer AI (4 levels) |
| Items | 9 capsule kinds, medicine, revives, PP restores, berries, candies, 16 evolution crystals, DBMon Pad, Lure Rod, Spawn Charm |
| Blocks | Healing Station, PC Terminal, League Tile; Dreamroot Moss, Soil, Log and Blossoms, Glowcap, Dreambloom, Dream Crystal |
| World | Professor's lab, 10 DBMon Centers, 8 themed gyms, 4 Elite halls and the Champion hall, 3 Dreamroot Groves (custom biome with its own fog and spawns), all built by script |
| Trainers | Professor, medics, clerks, 8 gym leaders, Elite Council, Champion, townsfolk, procedurally generated route trainers (36 NPC skins) |
| UI | Cobblemon-style JSON UI: party column, battle cards, move cards with tooltips, battle log, party switch screen, Info/Moves/Stats summary, starter grid; light and dark themes; story dialogue box, title banners and quest tracker; 243 portraits; DBMon Pad menus for party, 12-box PC, Dex, bag, trainer card, guide/map and settings; classic text mode |
| Audio | 243 unique cries, sound effects, 9 music tracks (town, wild, trainer, rival, Team Hollow, gym, legendary, champion, victory) |
| Visuals | Per-species idle/walk/fly/battle/attack/special/hurt/faint/sleep/happy/capture/send-out/evolve animations, blinking eyes and moving pupils, glowing parts, shiny variants, type auras, Mega auras, 273 particle effects |

## Commands

| Command | Who | What |
|---|---|---|
| `/dbmon:pad` | everyone | open the DBMon Pad |
| `/dbmon:party` | everyone | open your party |
| `/dbmon:heal` | operators (cheats) | heal your party |
| `/dbmon:givemon <species> [level] [shiny]` | operators (cheats) | give a DBMon |
| `/dbmon:coins <amount>` | operators (cheats) | add or remove coins |
| `/dbmon:badges <count>` | operators (cheats) | set badge count |
| `/dbmon:structures <on/off>` | operators | turn automatic gym/town building on or off |
| `/dbmon:rebuild <site>` | operators (cheats) | rebuild `lab`, `center_N`, `gym_N`, `elite_N` or `champion` |
| `/dbmon:grove [grove_N/all]` | operators (cheats) | teleport to the nearest Dreamroot Grove, or regrow one |

## Crafting

Capsule (4×), Prime Capsule, Apex Capsule, Tonic, DBMon Pad, Lure Rod, Healing Station and PC Terminal
are craftable. All other items come from DBMon Centers, trainers and gyms.

## Building from source

Everything (models, textures, animations, sounds, UI, entity files) is generated from `data/*.json`
by the tools in `tools/`.

```bash
npm install
npm run build      # generate packs -> typecheck -> bundle scripts -> validate -> package dist/DBMon.mcaddon
npm test           # battle engine + UI encoder checks (18,905 checks)
node tools/check-models.mjs      # rig checker: every part attached, mirrored pairs symmetric
node tools/render-icons.mjs      # species portraits + Dex contact sheets (headless Chromium)
node tools/render-gifs.mjs       # animated previews
node tools/ui-preview.mjs        # renders the JSON UI screens from real encoder output (build/ui-preview)
node tools/grove-preview.mjs --video   # grows a Dreamroot Grove on a mock world and renders it
node tools/render-media.mjs      # starter-line and Mega videos + contact sheets (build/media)
```

Model notes: every creature is a rigged bone hierarchy. Limbs, tails, wings, ears and head pieces are
children of the body or head with pivots at their joints, so they move together and never come apart.
Left and right parts are mirror images. Rounded "bevelled" boxes give the soft, toy-like Cobblemon look.
`tools/check-models.mjs` verifies all 243 rigs: no floating or detached parts, symmetric pairs, centred
features.

## Known limitations

* The pack has passed static validation, but it has not been play-tested inside a running copy of
  Minecraft. Please report anything that behaves oddly.
* Flying mounts steer with impulses (Bedrock has no native flying-mount controller), so they feel
  floatier than in Java mods.
* The custom HUD uses the title/subtitle channel. Other add-ons that use titles heavily can conflict.
* The Cobblemon-style screens were checked with an offline JSON UI renderer (`tools/ui-preview.mjs`),
  not yet in the game. If a screen looks wrong, set *Interface style* to *Classic menus* in the Pad's Settings.
