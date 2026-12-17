# Spider-Man: Incursion — Minecraft Bedrock Add-On (v2.0.1)

An unofficial **fan-made** add-on for **Minecraft Bedrock Edition** (Android, iOS, Windows,
consoles). You get Spider-Man powers as **seven ability items locked in your hotbar**:
web-swinging with a visible web line, a full combat moveset, nine web gadgets, spider-sense,
symbiote powers and suit powers. A **Spider Wheel** and a console-style **SPIDER-OS** menu hold
your **stats** (spend points on Strength, Durability, Health, Speed, Spider-Sense and Web Power),
a **skill tree**, **suits and suit mods**, **street crimes** and four story **sagas**. The suits
mix the Raimi-era classic look with the newer Brand New Day style. There's also the **Arachnid
Hormone**, the **symbiote**, and a multiverse **Incursion** that drops you into a destroyed New
York to fight **Wolverine and Deadpool**.

> **Disclaimer:** This is a free fan project. It is not affiliated with, endorsed by or
> connected to Marvel, Disney, Sony Pictures or Mojang/Microsoft. All textures, models,
> sounds, music and dialogue were made from scratch for this add-on. No movie, comic or
> game assets, logos or quotes are included.

![The v2 HUD: abilities locked in the hotbar (mockup)](previews/hud_mockup.png)

| | |
|---|---|
| ![Stats menu (mockup)](previews/menu_stats.png) | ![Gadgets menu (mockup)](previews/menu_gadgets.png) |
| ![Skill tree (mockup)](previews/menu_skills.png) | ![Suits menu (mockup)](previews/menu_suits.png) |
| ![Swinging through the ruined city](previews/swing.png) | ![Combat moves](previews/moves.png) |
| ![Wrist shooters and adamantium claws](previews/gear.png) | ![The symbiote meteor](previews/meteor.png) |
| ![Earth-96283 city](previews/city.png) | ![Wolverine, Deadpool and Venom](previews/bosses.png) |

Videos: [`kit`](previews/kit.mp4) (web line, gadgets, drones, shield, tendrils) ·
[`moves`](previews/moves.mp4) · [`swing`](previews/swing.mp4) · [`gear`](previews/gear.mp4) ·
[`meteor`](previews/meteor.mp4) · [`city`](previews/city.mp4) · [`bosses`](previews/bosses.mp4) ·
[`suits`](previews/suits.mp4) · [`origin`](previews/origin.mp4)

> **About the previews:** these are **not in-game screenshots**. The 3D pictures and videos come
> from a small Three.js previewer (`preview/`) that loads the add-on's real models, textures,
> animation file and city generator; Minecraft's block textures are swapped for simple tiles and
> the lighting differs. The HUD and menu pictures are **browser mockups** drawn from the add-on's
> own textures, icons, glyphs and menu text. Things will look a bit different in Minecraft.

---

## Updating

- **From 2.0.0:** import the new `.mcaddon`. 2.0.1 has the same pack IDs and a higher version,
  so Minecraft replaces 2.0.0 and your worlds keep their progress.
- **From 1.x:** v2 is a **new pack** (new pack IDs). A world that still has Spider-Man:
  Incursion 1.0 or 1.1 on it keeps running the old version. **Create a new world**, or remove
  the old packs from the world's Behavior and Resource Packs first.

When the new version is running you see **"Spider-Man: Incursion v2.0.1 loaded"** in chat when
you join.

### What 2.0.1 fixes

- **Spider Wheel:** every slot showed the first button ("Quick Start" or "Stats"). Each slot now
  shows its own page: Stats, Skills, Suits, Gadgets, Sagas, Crimes, Settings and so on.
- **SPIDER-OS menus** (Stats, Sagas, Settings…) were squashed to nothing but the title and your
  character. They now fill the screen.
- **HUD icons** above the hotbar were about three times too big. They're now the size of the text.
- The **ability panel** waits about 2 seconds after you switch slots, so it no longer covers the
  item name that Minecraft shows.
- **Titles** (crime, saga, boss, level up) are short enough to fit a phone screen; details are
  in the line under them.
- **Spider Strike** now works on the **attack button**: hitting a mob while holding it does a
  Strike combo hit for **double damage**. **Use** still dashes you to the nearest enemy.
- **Web shots** now deal their **Web Power** damage (it was shown but never applied), and fast
  webs no longer fly past small mobs.
- Auto-aim and the gadgets no longer target the add-on's own effects (damage numbers, web lines,
  drones, the web shield).
- Symbiote Rage tendrils, drones and the web shield are cleared when you die.

## Install

1. Download **`dist/SpiderMan_Incursion.mcaddon`**.
2. **Android / iOS:** tap the file and open it with Minecraft. **Windows:** double-click it.
   Minecraft imports both packs ("Spider-Man: Incursion v2.0.1 BP" and "… RP").
3. Create a world, or edit an existing one:
   - **Behavior Packs** → activate *Spider-Man: Incursion BP*. The resource pack is added
     automatically.
   - Cheats are not required. No experimental toggles are needed: the scripts use only stable
     Script API versions (`@minecraft/server` 2.4.0, `@minecraft/server-ui` 2.0.0).
4. Requires **Minecraft 1.21.130 or newer**.

The separate `.mcpack` files in `dist/` are the same two packs, if you'd rather import them
one at a time.

## Getting started

- When you join you get the **Spider Wheel** in hotbar **slot 9**. Tap it to open the wheel;
  **sneak + tap** opens the full **SPIDER-OS** list.
- To play the origin story, start **Saga 1: With Great Power**. Find an **Altered Spider**
  (a small red-and-blue spider on the surface) and let it bite you, or catch it in a glass
  bottle and use the jar. A cutscene plays and your abilities appear in slots 1-7.
- To skip the story, pick **Quick Start** in the menu: powers and the Homemade Suit right away.
- To unlock everything at once: **SPIDER-OS → Settings → Complete all sagas** (no cheats
  needed), or `/function spidey/complete_all`. You get every saga reward, and every saga can
  still be replayed.

## Your abilities (hotbar)

Every ability is an item **locked in its slot** (Bedrock's red corner marker): it can't be
moved, dropped or lost, and you **keep it when you die**. The Spider Wheel is locked in your
inventory (yellow marker). If one goes missing (say after `/clear`) it comes back by itself,
or run `/function spidey/abilities`. Ability items are invisible in your hand. While you hold
one, a **HUD panel** above the hotbar shows its state: swing point and distance, web ammo,
Focus and combo, gadget cooldown, shield hits.

| Slot | Ability | Use | Sneak + use |
|---|---|---|---|
| 1 | **Web Swing** | Hold: swing, keep holding to chain swings; let go to fling with a flip | Point Launch to where you look |
| 2 | **Web Shot** | Web shot (3 hits = webbed up); on a webbed enemy: yank | Web Strike: zip in with a flying kick |
| 3 | **Spider Strike** | **Attack** a mob: Strike combo hit, **double damage**. **Use**: dash to the nearest enemy and hit | Launcher (sneak + attack or use); with full Focus on a weak enemy: **Takedown** |
| 4 | **Web Gadgets** | Fire the selected gadget | Switch gadget |
| 5 | **Spider-Sense** | Sense pulse: enemies glow through walls and slow down | **Focus Heal** (half a Focus bar → +8 health) |
| 6 | **Symbiote** | Selected symbiote power | Switch power |
| 7 | **Suit Power** | The special move of the full suit you wear | — |
| 9 | **Spider Wheel** | Open the wheel | Open SPIDER-OS |

Slot 6 appears once you bond with the symbiote (Saga 2) and works while you're bonded or wear the
full Symbiote Suit. With the hormone at Stage 2, slots 1 and 2 turn into **organic** webs. The
cooldown sweep on each icon matches the real recharge time.

**3D gear:** Web Shooters wrap around **both wrists** as 3D launcher bands. **Adamantium Claws**
are three 3D blades out of each fist. In first person the wrist bands and claws are hidden.

### Moving

| Move | How |
|---|---|
| **Web-swing** | Hold **use** on slot 1. A **3D web line** runs from your hand to the anchor while you swing |
| **Chain swings** | Keep holding: you speed up at the bottom; at the end you flip off and the next web fires |
| **Fling** | Let go of **use**. Letting go on the up-swing sends you furthest. Steer by looking |
| **Point Launch** | **Sneak + use** on slot 1 |
| **Web wings (glide)** | Press **jump** in mid-air. Look down to dive |
| **Dive slam** | Press **sneak** high in the air: smash everyone where you land |
| **Super leap** | Hold **sneak** a moment, then **jump** |
| **Wall-crawl / wall-run** | Walk or run into a wall. Jump kicks off, sneak lets go |
| **Landings** | No fall damage. Land hard for a superhero landing, fast for a roll |

With no buildings around, webs stick to the sky (Settings → *Sky webs*). Holding **Spider
Strike** near enemies puts you in a **fighting stance**.

### Fighting

| Move | How |
|---|---|
| **Combo** | Hit mobs with the **attack** button while holding Spider Strike (double damage), or plain punches: jab, hook, kick, uppercut. Every hit fills **Focus**; the HUD counts your combo |
| **Launcher** | **Sneak + use** Spider Strike: knock them up and follow |
| **Air combo** | Hit in mid-air; every 4th hit spikes them down |
| **Takedown** | Full Focus + **sneak + use** on an enemy under half health |
| **Perfect dodge** | When spider-sense flashes **⚠**, press **jump** |
| **Web shot / yank / Web Strike** | Slot 2. **20+ shots** that reload by themselves; each shot deals Web Power damage |
| Skip a cutscene | **Sneak** |

## Gadgets

Pick one in **Spider Wheel → Gadgets**; new ones unlock as you level up. Web Power and the Tech
skills make them recharge faster.

| Gadget | Level | What it does |
|---|---|---|
| Web Bomb | 1 | A thrown web grenade that webs everyone it bursts on |
| Electric Web | 1 | Stuns its target and jumps to enemies close by |
| Impact Web | 3 | Knocks an enemy away and pins them to walls |
| Web Burst | 5 | Leap up and web every enemy around you |
| Web Trap | 7 | A web mine: when an enemy comes close, everyone near is webbed and pulled in |
| Spider-Drones | 9 | Small robot spiders fly with you for 20 seconds and zap your enemies |
| Web Shield | 12 | A dome of webbing around you that soaks up 10 hits |
| Gravity Web | 15 | Lifts every enemy around you into the air |
| Air Blast | 18 | Throws back every enemy in front of you |

## Stats, skills and suit mods

Fights, swings, dodges, crimes and sagas earn **Hero XP** (up to **level 60**). Every level gives
**2 stat points** (3 on every 5th level) and **1 skill point**; each finished saga adds 2 more
skill points.

**Stats** (Spider Wheel → Stats, each up to rank 20, free reset any time):

| Stat | What each point does |
|---|---|
| **Strength** | +0.5 damage on every hit, more knockback |
| **Durability** | −2.5% damage taken (up to −70%), Resistance at higher ranks |
| **Health** | +1 heart per point (2 hearts every 2 points), Regeneration at 10 and 20 |
| **Speed** | +2.5% swing speed, Speed I–IV, Jump Boost III at 10 |
| **Spider-Sense** | +0.75 block warning range, +2.2% auto-dodge (up to 45%) |
| **Web Power** | +1.2 block web range, stronger web shots, −3% gadget recharge |

**Skill tree** (Spider Wheel → Skills): three branches, four skills each, learned in order.

| Fighter | Tech | Traversal |
|---|---|---|
| Combo Master: combos last 50% longer | Overclock: gadgets recharge 15% faster | Swing Boost: +10% swing speed |
| Bigger Launcher: +4 damage, higher | Chain Lightning: Electric Web jumps to 3 more | Point Launch+: higher and farther |
| Quick Takedown: needs only 75% Focus | Drone Squad: two extra drones | Dive Bomb: +4 damage, 50% bigger area |
| Second Wind: takedowns heal 6 | Reinforced Shield: +6 shield hits | Wall Sprint: much faster on walls |

**Suit mods** (Suits → Suit Mods): equip **two**, on any suit. Heavy Hitter (+20% damage, LV 2),
Shock Absorbers (−40% fall/explosion/projectile damage, LV 4), Web Saver (LV 6), Focus Booster
(LV 8), Quick Recovery (LV 11), Spider Reflex (LV 14), Air Superiority (LV 17), Gadgeteer (LV 20).

## Street crimes

Every so often a crime breaks out near you: an armed robbery, a car theft, a store hold-up, a
street fight, a mugging or a smash-and-grab. The HUD shows how far it is, which way, and how
many crooks are left. Stop them for XP. Turn crimes off, or start one right away, in
**Spider Wheel → More → Street Crimes**.

## Spider-sense

A **⚠ SPIDER-SENSE** alert, a tingle and a red flash warn you just before a hit or projectile
lands, with the direction and distance. That's your window for a **perfect dodge**. Slot 5 adds
the **sense pulse** and **Focus Heal**, and the Spider-Sense stat adds range and auto-dodge.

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

A meteor crashes near you during *Back in Black*, in a cutscene. The black ooze inside bonds
with you and gives you the **Symbiote Suit** and the **Symbiote** ability (slot 6). It's an alien
organism, so it's **far stronger than any suit made on Earth**: Strength IV, Resistance III,
Regeneration, **+8 Strength, +8 Durability and +6 Health ranks**, +40% swing speed. It also
builds **corruption**. Ring a **bell** to shake it off. Then Venom shows up.

| Symbiote power | Recharge | What it does |
|---|---|---|
| Tendril Lash | 1 s | Tendrils whip out of your back at every enemy in front of you |
| Symbiote Yank | 5 s | A tendril drags an enemy to you and slams them |
| Symbiote Explosion | 25 s | Bursts out in every direction and throws everything back |
| Venom Rage | 2 min | 20 seconds: +50% damage, faster, tougher, healing, and tendrils that strike everyone close |

## Suits

| Suit | How to get | Perks (full set) | Suit Power (slot 7) |
|---|---|---|---|
| Homemade | Craft · Quick Start | Speed I, good dodge | **Underdog**: heal, half a Focus bar, speed and toughness |
| Classic (Tobey-inspired) | Craft · Saga 1 reward | Speed I, Jump II, +10% swing | **Web Blast**: webs every enemy around you |
| Brand New Day (Tom-inspired) | Craft · Saga 3 reward | Speed II, Jump II, Resistance I, +15% swing, better dodge | **Arachnid Instinct**: 15 s of dodging every hit |
| **Symbiote** (alien) | Bond with the symbiote · craft | Strength IV, Resistance III, Regeneration, +8/+8/+6 stat ranks, +40% swing | **Dark Surge**: tendrils grab and slam everyone around |
| Multiverse | Saga 4 reward · craft | Speed II, Strength I, Resistance II, Jump III, regen on kills, +25% swing | **Echo Strike**: echoes hit every enemy around three times |

Change suits and mods in **Spider Wheel → Suits**. Suits can be repaired with Web Fluid in an
anvil.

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

Saga 1 unlocks the rest. Quick Start counts as finishing it, and Settings has an *Unlock
everything* switch.

## Crafting

| Item | Recipe |
|---|---|
| Web Fluid ×3 | Slime Ball + 2 String + Glass Bottle (shapeless) |
| Web Shooters | `I R I` / `I W I`: I = Iron Ingot, R = Redstone, W = Web Fluid |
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
existing melodies): a main theme while you swing, a dark track for the symbiote, eerie ambience
in the ruined city, battle music for the bosses and a short fanfare when you finish a saga.

Cutscenes play for the spider bite (the spider sits on the back of your hand for the close-up),
the meteor, the symbiote bonding, the arrival through the rift and the finale. They use film
bars, subtitles and camera moves. **Sneak** skips one.

## Settings (Spider Wheel → More → Settings)

You can toggle the soundtrack, cutscenes, flips & tricks, spider-sense alerts, sky webs,
auto wall-cling, street crimes, the combat HUD and *Unlock everything*. There's also **Complete
all sagas** (every reward, sagas stay replayable) and a progress reset.

## Testing notes

- Tested on **Bedrock Dedicated Server 1.26.71** with a scripted test player:
  - All packs, items, entities, animations and recipes load with no content-log errors.
  - New player: Spider Wheel in slot 9. With powers: 6 abilities locked in slots 1-7 (7 after
    the symbiote), all still there after death.
  - Spending stat points changes health and effects; the web line exists while swinging and is
    gone after letting go; 3 Spider Strikes took a zombie from 20 to 10 health; attacking with
    Spider Strike held did 7-8.5 damage against 4.1 for a plain punch; a web shot hit a chicken
    standing in front of iron bars with either hand (4 → 3 health); web ammo drops
    and reloads; all 9 gadgets fire (drones and shield spawn); the 4 symbiote powers and the
    suit power hit; Focus Heal heals 8; a street crime spawns its thugs; skills and mods apply.
  - Every `/function spidey/...` works when run by a player.
  - Cutscenes (bite with the spider on the hand, bond, victory) finish without script errors.
- The menu layout (`RP/ui/server_form.json`) is checked by `tools/validate.py`, which knows
  which JSON UI properties each control type accepts. It flags the exact errors 2.0.0 logged
  (`collection_index` on a panel, `collection_name` on a panel) and a 0×0 menu container.
- **Not yet tested on a real phone or PC client.** How the swing *feels*, the animations, the 3D
  web line, the menus and HUD glyphs, the film bars, music and particles all need the game
  client: a dedicated server doesn't draw menus.
- **Web-swing velocity:** the add-on measures how your game applies knockback during the first
  few swings and adjusts itself. If swinging ever feels wrong, run
  `/scriptevent spidey:kbmode set` (or `add` or `half`) to force a mode, or
  `/scriptevent spidey:kbmode` with no argument to go back to automatic.
- The city is built inside **The End** at x=30000, z=30000, far from the dragon island.
- A content-log warning like *"Line: 311 - Invalid lang file format"* comes from another pack in
  your world: this add-on's language file is far shorter than 311 lines.

## Functions (cheats on)

| Function | What it does |
|---|---|
| `/function spidey/complete_all` | Finish every saga and get every reward (sagas stay replayable) |
| `/function spidey/powers` | Get spider powers and your abilities right away |
| `/function spidey/abilities` | Put every ability you own back into the hotbar |
| `/function spidey/max_level` | Jump to level 60 with every point to spend |
| `/function spidey/cooldowns` | Recharge every gadget, symbiote power and suit power |
| `/function spidey/crime` | Start a street crime near you |
| `/function spidey/wheel` | Open the Spider Wheel |
| `/function spidey/menu` | Open SPIDER-OS |

## Debug commands (cheats on)

`/scriptevent spidey:<cmd>` where `<cmd>` is one of: `powers`, `complete_all`, `abilities`,
`xp <n>`, `spend <stat> [n]`, `learn <skill>`, `mod <a> <b>`, `gadget <id>`, `sym <id>`,
`use <ability>`, `aim [range]`, `cdreset`, `focusheal [focus]`, `crime`, `kit`, `hp`, `wheel`, `form`, `suit`,
`saga <n> [obj]`, `enter`, `exit`, `city`, `cityreset`, `citycheck`, `bond`, `hormone`,
`cine <bite|bond|victory|status>`, `swing`, `release`, `state`, `kb`, `kbmode [set|add|half]`,
`data`, `flush`, `where`, `items`, `entities`.

## Building from source

```bash
npm install
npm run typecheck && npm run build    # TypeScript -> packs/BP/scripts/main.js
python3 tools/build_assets.py         # textures, models, icons, menu art, HUD glyphs
python3 tools/gen_sounds.py           # synthesised sound effects (needs numpy, ffmpeg)
python3 tools/gen_music.py            # the original soundtrack (needs numpy, scipy, ffmpeg)
python3 tools/build_packs.py          # all pack JSON (manifests, items, entities, animations, UI)
python3 tools/pack_icon.py
python3 tools/validate.py             # static cross-reference checks
python3 tools/package.py              # -> dist/*.mcaddon, dist/*.mcpack
node preview/capture.mjs <suits|bosses|city|swing|moves|gear|meteor|origin|kit> [still|video|frames] [seconds]
node preview/ui_mockup.mjs <out.png> <hud_mockup.html|ps_menu_mockup.html?screen=stats|gadgets|skills|suits>
```
