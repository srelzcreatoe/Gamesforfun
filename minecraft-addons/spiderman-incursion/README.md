# Spider-Man: Incursion — Minecraft Bedrock Add-On

An unofficial **fan-made** add-on for **Minecraft Bedrock Edition** (Android, iOS, Windows,
consoles). You get Spider-Man powers, web-swinging, wall-crawling and spider-sense, plus five
suits that mix the Raimi-era classic look with the newer Brand New Day style. There's also the
**Arachnid Hormone** mutation, the **symbiote**, four story **sagas**, and a multiverse
**Incursion** that drops you into a destroyed version of New York to fight **Wolverine and
Deadpool**. A custom **SPIDER-OS** menu replaces the plain Minecraft form screens.

> **Disclaimer:** This is a free fan project. It is not affiliated with, endorsed by or
> connected to Marvel, Disney, Sony Pictures or Mojang/Microsoft. All textures, models,
> sounds, music and dialogue were made from scratch for this add-on. No movie, comic or
> game assets, logos or quotes are included.

![Suits](previews/suits.png)

| | |
|---|---|
| ![Swinging through the ruined city](previews/swing.png) | ![Combat moves](previews/moves.png) |
| ![Wrist shooters and adamantium claws](previews/gear.png) | ![The symbiote meteor](previews/meteor.png) |
| ![Earth-96283 city](previews/city.png) | ![Locked ability items in the hotbar (mockup)](previews/hotbar_mockup.png) |
| ![Wolverine, Deadpool and Venom](previews/bosses.png) | ![SPIDER-OS menu mockup](previews/ui_mockup.png) |

Videos: [`swing`](previews/swing.mp4) · [`moves`](previews/moves.mp4) · [`gear`](previews/gear.mp4) ·
[`meteor`](previews/meteor.mp4) · [`city`](previews/city.mp4) · [`bosses`](previews/bosses.mp4) ·
[`suits`](previews/suits.mp4) · [`origin`](previews/origin.mp4)

> **About the previews:** these are **not in-game screenshots**. They come from a small
> Three.js previewer (`preview/`) that loads the add-on's real models, textures, animation file
> and city generator; the swing video replays the add-on's swing physics. Minecraft's block
> textures are swapped for simple procedural tiles, and the lighting differs from the game. The
> SPIDER-OS and hotbar images are **browser mockups** built from the add-on's own textures.
> Things will look a bit different in Minecraft.

---

## Install

1. Download **`dist/SpiderMan_Incursion.mcaddon`**.
2. **Android / iOS:** tap the file and open it with Minecraft. **Windows:** double-click it.
   Minecraft imports both packs ("Spider-Man: Incursion BP" and "… RP").
3. Create a world, or edit an existing one:
   - **Behavior Packs** → activate *Spider-Man: Incursion BP*. The resource pack is added
     automatically.
   - Cheats are not required. No experimental toggles should be needed, because the scripts
     use only stable Script API versions (`@minecraft/server` 2.4.0,
     `@minecraft/server-ui` 2.0.0).
4. Requires **Minecraft 1.21.130 or newer**.

The separate `.mcpack` files in `dist/` are the same two packs, if you'd rather import them
one at a time.

## Getting started

- When you join, you get a **Spider-Phone**. Use it (on touch screens: the *Open Spider-OS*
  button) to open **SPIDER-OS**, the add-on's menu.
- To play the origin story, start **Saga 1: With Great Power**. Find an **Altered Spider**
  (a small red-and-blue spider that spawns on the surface) and let it bite you, or catch it
  in a glass bottle and use the jar. The bite plays a short cutscene.
- To skip the story, pick **Quick Start** in SPIDER-OS. You get powers, Web Shooters and the
  Homemade Suit right away.
- To unlock everything at once, use **SPIDER-OS → Settings → Complete all sagas** (no cheats
  needed), or `/function spidey/complete_all` with cheats on. You get every saga reward, and every
  saga can still be replayed.

## Controls

Moves are inspired by open-world superhero games, with their own names and animations.
SPIDER-OS → *Moves & Controls* has the same list in-game.

### Getting around

| Move | How |
|---|---|
| **Web-swing** | Hold **use** with Web Shooters or Organic Webs. A web shoots from your hand to the best building ahead |
| **Chain swings** | Keep holding: at the end of each arc you let go with a flip and the next web fires by itself |
| **Fling** | Let go of **use** any time. Letting go on the up-swing sends you furthest |
| Steer / pump / reel | Look where you want to go · push forward at the bottom of the arc · hold **jump** to reel in |
| Single swing | Quick tap of **use** (tap again, or sneak, to drop early) |
| **Web-zip** | **Sneak + use** on a surface; you launch off the end |
| **Web wings (glide)** | Press **jump** in mid-air. Look down to dive; jump or sneak folds them |
| **Super leap** | Hold **sneak** for a moment, then **jump** |
| **Wall-crawl / wall-run** | Walk into a wall (run into it to wall-run). Forward climbs, **jump** kicks off with a back flip, sneak lets go |
| **Landings** | No fall damage. Land hard for a superhero landing (shockwave), land fast for a roll |

With no buildings around, webs stick to the sky (Settings → *Sky webs*). If a swing pins you
against a wall, you let go and cling to it.

### Combat

| Move | How |
|---|---|
| **Combo** | Keep hitting: jab, hook, kick, uppercut finisher. Each hit fills the **Focus** bar |
| **Launcher** | **Sneak + hit** knocks an enemy into the air, and you jump after them |
| **Air combo** | Hit in mid-air to juggle; every 4th hit spikes them down |
| **Dive slam** | **Sneak** in mid-air, high up: crash down with a shockwave |
| **Perfect dodge** | When spider-sense flashes **⚠**, press **jump**: you dodge and gain Focus |
| **Takedown** | With a full Focus bar, **sneak + hit** an enemy under half health |
| **Web shot** | **Use** webs while looking at an enemy. 3 hits and they're webbed up |
| **Yank** | **Use** webs on a webbed-up enemy: pull them in and slam them |
| **Web strike** | **Sneak + use** on an enemy: zip in with a flying kick |
| **Web throw** | **Sneak + hit** a webbed-up enemy: spin and hurl them |
| **Web Bomb / Web Blossom** | Web Gadgets: **use** / **sneak + use** |
| **Tendril Lash / Symbiote Surge** | Symbiote Powers: **use** / **sneak + use** (Surge costs half a Focus bar) |
| Open SPIDER-OS | Use the Spider-Phone (touch: the *Open Spider-OS* button) |
| Skip a cutscene | **Sneak** |

## Ability items

When you earn an ability, its item **appears in your hotbar by itself**:

| Item | You get it when | Lock |
|---|---|---|
| **Spider-Phone** | You join | Yellow marker: locked in your inventory (you can move it, never lose it) |
| **Organic Webs** | The hormone reaches Stage 2 | Red marker: locked in its slot |
| **Web Gadgets** | You finish Saga 1 | Red marker: locked in its slot |
| **Symbiote Powers** | You bond with the symbiote or finish Saga 2 | Red marker: locked in its slot |

Ability items can't be moved, dropped or thrown away, and you keep them when you die. If one goes
missing (for example after `/clear`), it comes back within a few seconds. If your hotbar is full,
an unlocked item is moved into your backpack to make room (or dropped at your feet if that's full
too). Ability items are invisible in your hand: you only see their icon in the hotbar.

**3D gear:** Web Shooters wrap around **both wrists** as 3D launcher bands. **Adamantium Claws**
are three 3D blades sticking out of each fist. The Katana and Spider-Phone are 3D too. In first
person the wrist bands and claws are hidden, so they don't block your view.

## Upgrades

Fights, swings, dodges and sagas earn **Hero XP** (up to level 60). Each level gives a stat
point to spend in **SPIDER-OS → Upgrades** (each stat goes to rank 10, and you can reset your
points at any time):

| Stat | What it does |
|---|---|
| **Strength** | Strength II/III/IV at ranks 3/6/9, +12% knockback and heavier finishers per rank |
| **Durability** | Resistance at ranks 3/6/9, faster recovery |
| **Health** | +1 heart per rank, regeneration from rank 7 |
| **Agility** | +4% swing speed per rank, Speed at ranks 4/8, Jump Boost at 6 |
| **Web Mastery** | +2 blocks web range and −6% gadget cooldowns per rank |
| **Spider-Sense** | +1.5 blocks range and +4% dodge per rank; enemy markers at 3, a longer dodge window at 5 |

## Spider-sense

A **⚠ SPIDER-SENSE** alert, a tingle sound and a red flash above your head warn you just before
a hit lands or a projectile reaches you, with where it's coming from and how far away it is. That's your window for a **perfect dodge**. At higher ranks it marks
the enemies around you and gives you a longer dodge window.

## The Arachnid Hormone (Brand New Day)

Your DNA keeps changing, inspired by the mutating-powers storyline of *Brand New Day*:

| Stage | Name | What changes |
|---|---|---|
| 0 | Human | Nothing yet |
| 1 | Bitten | Powers awaken (bite or first dose) |
| 2 | Mutating | **Organic webs**: swing without web fluid. DNA instability starts to build |
| 3 | Full Mutation | Stronger still, but instability climbs fast |

When **DNA instability** gets high you get **mutation episodes**: webs fire on their own and
your vision warps. Drink the **Suppressant Serum** to bring instability down or step back a
stage.

## The Symbiote

A meteor crashes near you during *Back in Black*, in a short cutscene. The black ooze inside
bonds with you and gives you the **Symbiote Suit**. It's an alien organism, so it's **far
stronger than any suit made on Earth**: Strength IV, Resistance III, Regeneration, +4 ranks to
Strength, Durability and Health, +40% swing speed, and the **Tendril Lash** and **Symbiote
Surge** powers. It also builds **corruption**. Ring a **bell** to shake the symbiote off. Then
Venom shows up.

## Suits

| Suit | How to get | Perks (full set) |
|---|---|---|
| Homemade | Craft | Speed I, good dodge |
| Classic (Tobey-inspired) | Craft · Saga 1 reward | Speed I, Jump II, +10% swing speed |
| Brand New Day (Tom-inspired) | Craft · Saga 3 reward | Speed II, Jump II, Resistance I, +15% swing, better dodge |
| **Symbiote** (alien) | Bond with the symbiote · craft | Strength IV, Resistance III, Regeneration, +4 Strength/Durability/Health ranks, Speed II, Jump III, +40% swing, Tendril Lash & Surge, builds corruption |
| Multiverse | Saga 4 reward · craft | Speed II, Strength I, Resistance II, Jump III, regen on kills, +25% swing |

Change suits from **SPIDER-OS → Wardrobe**. Suits can be repaired with Web Fluid in an anvil.

## Sagas

1. **With Great Power** (Origin): get bitten, build Web Shooters, learn to swing, stop the
   thugs and suit up.
2. **Back in Black** (Symbiote): find the crashed meteor, bond with the symbiote, ring the
   church bell, defeat **Venom**.
3. **Brand New Day** (Mutation): drink the Arachnid Hormone, master organic webs, survive a
   mutation episode, then stabilise with the suppressant.
4. **Incursion** (Multiverse): step through the rift into **Earth-96283**, a ruined New York
   under a red sky, with another Earth hanging overhead. Collect 3 memory **Echoes** (the
   church, the train, the house in Queens), then fight **Wolverine and Deadpool** in the arena.
   Finish by shattering the **Incursion Core**.

Saga 1 unlocks the rest. Quick Start counts as finishing it, and Settings has an *unlock all*
switch.

## Crafting

| Item | Recipe |
|---|---|
| Web Fluid ×3 | Slime Ball + 2 String + Glass Bottle (shapeless) |
| Web Shooters | `I R I` / `I W I`: I = Iron Ingot, R = Redstone, W = Web Fluid |
| Spider-Phone | `I G I` / `I R I`: G = Glass Pane |
| Aunt's Wheat Cakes ×2 | 3 Wheat + Egg + Sugar |
| Arachnid Hormone | Spider DNA + Fermented Spider Eye + Glowstone Dust + Glass Bottle |
| Suppressant Serum | Spider DNA + Honey Bottle + Golden Carrot |
| Homemade Mask / Chest / Legs / Boots | Red Wool + Glass Pane / Red Wool + String / Blue Wool / Leather + Blue Wool (armor shapes) |
| Classic pieces | Red & Blue Wool + Web Fluid (+ Spider Eye for the mask), armor shapes |
| Brand New Day piece | `D P D` / ` G `: D = Spider DNA, P = matching Classic piece, G = Diamond |
| Black Suit piece | Classic piece + 2 Symbiote Samples |
| Multiverse piece | Brand New Day piece + Incursion Shard + Echo Fragment + Gold Ingot |

**Spider DNA** drops from Altered Spiders. **Symbiote Samples** drop from symbiotes and Venom.
Wolverine drops **Adamantium Claws** and Deadpool drops a **Katana**.

## Mobs & bosses

| Mob | Notes |
|---|---|
| Altered Spider | Small, climbs walls; its bite grants powers |
| Street Thug | Spawns at night in the dark; the story uses gangs of them |
| Symbiote | Living ooze from the meteor |
| **Venom** | Boss: tendril pulls, leap slams, a roar at half health. Bells stun him |
| **Wolverine** | Boss: healing factor, berserk below 40%, leaping claw slams |
| **Deadpool** | Boss: pistol bursts, teleports behind you, talks constantly |
| Incursion Core | Shielded while the bosses live; summons thugs, pulses damage |

## Music & cutscenes

The add-on has its own **original soundtrack**, composed and synthesised for it (no samples, no
existing melodies): a main theme while you swing, a dark track for the symbiote, eerie ambience in
the ruined city, battle music for the bosses and a short fanfare when you finish a saga. The music
follows what you're doing.

Cutscenes play for the spider bite, the meteor, the symbiote bonding, the rift and the
finale. **Sneak** skips one.

## Settings (SPIDER-OS → Settings)

You can toggle the soundtrack, cutscenes, flips & tricks, spider-sense alerts, sky webs,
auto wall-cling, the status bar and *unlock all sagas*. There's also **Complete all sagas**
(every reward, sagas stay replayable) and a progress reset.

## Testing notes

- Tested on **Bedrock Dedicated Server 1.26.71**:
  - All packs, items, entities, animations and recipes load with no content-log errors.
  - A simulated player swung, chained swings, glided, dive-slammed, super-leapt and
    wall-clung; ability items came back locked after death; Complete all, the cutscenes
    (including skipping) and the boss fights ran without script errors.
- **Not yet tested on a real phone or PC client.** How the swing *feels*, the animations, 3D
  gear in first and third person, cutscene cameras, music, particles and the menus all need the
  game client.
- **Web-swing velocity:** the add-on measures how your game applies knockback during the
  first few swings and adjusts itself. If swinging ever feels wrong, run
  `/scriptevent spidey:kbmode set` (or `add` or `half`) to force a mode, or
  `/scriptevent spidey:kbmode` with no argument to go back to automatic.
- The city is built inside **The End** at x=30000, z=30000, far from the dragon island.
- A content-log warning like *"Line: 311 - Invalid lang file format"* comes from another pack in
  your world: this add-on's language file is far shorter than 311 lines.

## Functions (cheats on)

| Function | What it does |
|---|---|
| `/function spidey/complete_all` | Finish every saga and get every reward (sagas stay replayable) |
| `/function spidey/powers` | Get spider powers right away |
| `/function spidey/menu` | Open SPIDER-OS |

## Debug commands (cheats on)

`/scriptevent spidey:<cmd>` where `<cmd>` is one of: `powers`, `complete_all`, `xp <n>`,
`suit`, `saga <n> [obj]`, `enter`, `exit`, `city`, `cityreset`, `citycheck`, `bond`, `hormone`,
`cine <bite|bond|victory|status>`, `swing`, `release`, `state`, `kb`, `kbmode [set|add|half]`,
`data`, `flush`, `where`, `items`, `entities`, `form`.

## Building from source

```bash
npm install
npm run typecheck && npm run build    # TypeScript -> packs/BP/scripts/main.js
python3 tools/build_assets.py         # textures, models, icons, UI art
python3 tools/gen_sounds.py           # synthesised sound effects (needs numpy, ffmpeg)
python3 tools/gen_music.py            # the original soundtrack (needs numpy, scipy, ffmpeg)
python3 tools/build_packs.py          # all pack JSON (manifests, items, entities, animations, ...)
python3 tools/pack_icon.py
python3 tools/validate.py             # static cross-reference checks
python3 tools/package.py              # -> dist/*.mcaddon, dist/*.mcpack
node preview/capture.mjs <suits|bosses|city|swing|moves|gear|meteor|origin> [still|video|frames] [seconds]
node preview/ui_mockup.mjs [out.png] [ui_mockup.html|hotbar_mockup.html]
```
