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
| ![Swinging through the ruined city](previews/swing.png) | ![Wolverine, Deadpool and Venom](previews/bosses.png) |
| ![Earth-96283 city](previews/city.png) | ![SPIDER-OS menu mockup](previews/ui_mockup.png) |

Videos: [`previews/swing.mp4`](previews/swing.mp4) · [`previews/city.mp4`](previews/city.mp4) ·
[`previews/bosses.mp4`](previews/bosses.mp4) · [`previews/suits.mp4`](previews/suits.mp4) ·
[`previews/origin.mp4`](previews/origin.mp4)

> **About the previews:** these are **not in-game screenshots**. They come from a small
> Three.js previewer (`preview/`) that loads the add-on's real models, textures and city
> generator. Minecraft's block textures are swapped for simple procedural tiles, and the
> lighting differs from the game. The SPIDER-OS image is a **browser mockup** built from the
> add-on's own UI textures. Things will look a bit different in Minecraft.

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
  in a glass bottle and use the jar.
- To skip the story, pick **Quick Start** in SPIDER-OS. You get powers, Web Shooters and the
  Homemade Suit right away.

## Controls

| Action | Touch (phone/tablet) | Keyboard & mouse / controller |
|---|---|---|
| Web-swing | Look at a building, tap **Thwip!** (Web Shooters in hand) | Use item (right-click / LT) |
| Let go of the web | Tap **Thwip!** again, or sneak | Use again, or sneak |
| Reel in while swinging | Hold jump | Hold jump |
| Steer the swing | Movement stick | WASD / left stick |
| Web-zip to a spot | Sneak + tap **Thwip!** | Sneak + use |
| Web-shot (pin a mob) | Look at a mob, tap **Thwip!** | Look at a mob, use |
| Wall-crawl | Walk or jump into a wall; forward climbs, back descends | same |
| Wall-jump / let go | Jump kicks off · sneak lets go | same |
| Open SPIDER-OS | Spider-Phone → **Open Spider-OS** | Use the Spider-Phone |

Release at the bottom of the arc to get flung forward. With no buildings around, webs stick to
the sky (you can turn this off in Settings). SPIDER-OS → *Powers & Controls* has the same list
in-game.

## Powers

- **Web-swinging** with real pendulum physics: speed builds through the arc and you keep your
  momentum when you let go.
- **Web-zip**, **web-shots** that pin enemies, and **wall-crawling** with a vault over the top.
- **Spider-sense** warns of hostile mobs and incoming projectiles, with a direction arrow, and
  can dodge shots.
- **Agility**: no fall damage, superhero landings that send out a shockwave, jump boost.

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

A meteor crashes near you during *Back in Black*. The black ooze inside bonds with you and
gives you the **Black Suit**: Strength II and more. It also builds **corruption**. Ring a
**bell** to shake the symbiote off. Then Venom shows up.

## Suits

| Suit | How to get | Perks (full set) |
|---|---|---|
| Homemade | Craft | Speed I, good dodge |
| Classic (Tobey-inspired) | Craft · Saga 1 reward | Speed I, Jump II, +10% swing speed |
| Brand New Day (Tom-inspired) | Craft · Saga 3 reward | Speed II, Jump II, Resistance I, +15% swing, better dodge |
| Symbiote Black | Bond with the symbiote · craft | Strength II, Speed I, Jump II, Resistance I, builds corruption |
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

## Settings (SPIDER-OS → Settings)

You can toggle the spider-sense alerts, sky anchors, boss music, auto wall-cling, the status
HUD and *unlock all sagas*. There's also a progress reset.

## Testing notes

- Tested on **Bedrock Dedicated Server 1.26.71**:
  - All packs, items, entities and recipes load with no content-log errors.
  - All 34 items and 13 entities spawn with the right stats.
  - The city generates in about 1.4 s with 0 failed blocks.
  - A boss fight (Wolverine, Deadpool and Venom AI running) and the core finale ran without
    script errors.
- **Not yet tested on a real phone or PC client.** The menus, custom UI skin, armor
  rendering, particles, fog, camera and the feel of the swing physics all need the game client.
- **Web-swing velocity:** the add-on measures how your game applies knockback during the
  first few swings and adjusts itself. If swinging ever feels wrong, run
  `/scriptevent spidey:kbmode set` (or `add`) to force a mode, or `/scriptevent spidey:kbmode` with no
  argument to go back to automatic.
- The city is built inside **The End** at x=30000, z=30000, far from the dragon island.

## Debug commands (cheats on)

`/scriptevent spidey:<cmd>` where `<cmd>` is one of: `powers`, `suit`, `saga <n> [obj]`,
`enter`, `exit`, `city`, `cityreset`, `citycheck`, `bond`, `hormone`, `swing`, `release`,
`kb`, `kbmode [set|add]`, `data`, `flush`, `where`, `items`, `entities`, `form`.

## Building from source

```bash
npm install
npm run typecheck && npm run build    # TypeScript -> packs/BP/scripts/main.js
python3 tools/build_assets.py         # textures, models, icons, UI art
python3 tools/gen_sounds.py           # synthesised sounds + music (needs numpy, ffmpeg)
python3 tools/build_packs.py          # all pack JSON (manifests, items, entities, ...)
python3 tools/pack_icon.py
python3 tools/validate.py             # static cross-reference checks
python3 tools/package.py              # -> dist/*.mcaddon, dist/*.mcpack
node preview/capture.mjs <suits|bosses|city|swing|origin> [still|video] [seconds]
node preview/ui_mockup.mjs
```
