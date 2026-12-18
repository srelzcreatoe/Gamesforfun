# Spider-Man: Incursion — Minecraft Bedrock Add-On (v2.1.0)

An unofficial **fan-made** add-on for **Minecraft Bedrock Edition** (Android, iOS, Windows,
consoles). You get Spider-Man powers as **seven ability items locked in your hotbar**:
web-swinging with a visible web line, a full combat moveset, nine web gadgets, spider-sense,
symbiote powers and suit powers. A **Spider Wheel** and a console-style **SPIDER-OS** menu hold
your **stats** (spend points on Strength, Durability, Health, Speed, Spider-Sense and Web Power),
a **skill tree**, **suits and suit mods**, **street crimes** and four story **sagas**. The suits
mix the Raimi-era classic look with the newer Brand New Day style. There's also the **Arachnid
Hormone**, the **symbiote**, and a multiverse **Incursion** that drops you into a destroyed New
York, a dimension of its own, to fight **Wolverine and Deadpool**. Seven kinds of **henchmen** in
four difficulty tiers run the streets, from Street Crew bruisers to time-rift **Chrono Raiders**.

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
| ![Earth-96283, the ruined city](previews/city.png) | ![Upside-down towers hanging over Earth-96283](previews/city_sky.png) |
| ![The seven henchmen](previews/henchmen.png) | ![Wolverine, Deadpool and Venom](previews/bosses.png) |
| ![Altered Spider and the Symbiote](previews/creatures.png) | |

Videos: [`kit`](previews/kit.mp4) (web line, gadgets, drones, shield, tendrils) ·
[`moves`](previews/moves.mp4) · [`swing`](previews/swing.mp4) · [`gear`](previews/gear.mp4) ·
[`meteor`](previews/meteor.mp4) · [`city`](previews/city.mp4) · [`bosses`](previews/bosses.mp4) ·
[`suits`](previews/suits.mp4) · [`origin`](previews/origin.mp4) · [`henchmen`](previews/henchmen.mp4)

> **About the previews:** these are **not in-game screenshots**. The 3D pictures and videos come
> from a small Three.js previewer (`preview/`) that loads the add-on's real models, textures,
> animation file and city generator; Minecraft's block textures are swapped for simple tiles and
> the lighting differs. The HUD and menu pictures are **browser mockups** drawn from the add-on's
> own textures, icons, glyphs and menu text. Things will look a bit different in Minecraft.

---

## Updating

- **From 2.0.x:** import the new `.mcaddon`. 2.1.0 has the same pack IDs and a higher version,
  so Minecraft replaces 2.0.x and your worlds keep their progress. The ruined city is rebuilt in
  its new dimension the next time you go through the rift. If you logged off inside the old city,
  you're sent home when you join.
- **From 1.x:** v2 is a **new pack** (new pack IDs). A world that still has Spider-Man:
  Incursion 1.0 or 1.1 on it keeps running the old version. **Create a new world**, or remove
  the old packs from the world's Behavior and Resource Packs first.

When the new version is running you see **"Spider-Man: Incursion v2.1.0 loaded"** in chat when
you join.

### What's new in 2.1.0

- **Swinging:** a heavier, faster arc with a swoop at the bottom; steer with the movement keys
  as well as by looking; **Perfect Release** (press jump at the top of the arc) and **swing
  chains**; the web clears the ground by itself; speed lines and wind at high speed; the HUD
  shows your speed and chain.
- **Combat:** a new 6-hit combo (jab, hook, kick, jab, spin kick, uppercut), heavy finishers
  with an impact flash, a camera shake and a short freeze, and **counters** after a perfect
  dodge.
- **Real dodges:** a dodge now throws you several blocks out of the way. **Double-tap sneak**
  on the ground dodges any time (the way you're moving, or backwards).
- **Symbiote effects stay on you:** tendrils, the web shield, drones and auras are attached to
  you and move with you, instead of trailing behind.
- **Symbiote rules fixed:** symbiote powers work only while the Symbiote Suit is on. Darkness
  only comes while the bond is filling, and stops for good at 100%.
- **Saga fixes:** objectives you already did count when you reach them. For example, bonding
  with the symbiote before the *let it bond* step no longer blocks *Back in Black*.
- **Henchmen:** seven new designs, four difficulty tiers, special moves for each type, and
  Chrono Raiders with time powers.
- **Bosses:** Wolverine and Deadpool each fight in their own style.
- **Street crimes:** six kinds, each with its own crew and a threat level. A phone alert tells
  you about each one, and the new **Crime Radar** points the way.
- **The rift:** it leads to **Earth-96283**, a real dimension of its own (not The End). The
  ruined city has upside-down towers hanging from the sky, falling burning debris and
  incursion pulses.
- **New HD models:** the Altered Spider and the Symbiote.
- **New sound effects:** the thwip, swings, punches and impacts.
- **Smoother menus:** they slide in, and the stats bars are segmented.

### What 2.0.1 fixed

The Spider Wheel slots, squashed SPIDER-OS menus, oversized HUD icons, the ability panel
covering item names, titles running off the screen, Spider Strike on the attack button, web-shot
damage, and auto-aim targeting the add-on's own effects.

## Install

1. Download **`dist/SpiderMan_Incursion.mcaddon`**.
2. **Android / iOS:** tap the file and open it with Minecraft. **Windows:** double-click it.
   Minecraft imports both packs ("Spider-Man: Incursion v2.1.0 BP" and "… RP").
3. Create a world, or edit an existing one:
   - **Behavior Packs** → activate *Spider-Man: Incursion BP*. The resource pack is added
     automatically.
   - Cheats are not required. No experimental toggles are needed: the scripts use only stable
     Script API versions (`@minecraft/server` 2.8.0, `@minecraft/server-ui` 2.0.0).
4. Requires **Minecraft 1.26.30 or newer** (custom dimensions need it).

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

Slot 6 appears once you bond with the symbiote (Saga 2) and works only while you wear the full
Symbiote Suit. With the hormone at Stage 2, slots 1 and 2 turn into **organic** webs. The
cooldown sweep on each icon matches the real recharge time.

**3D gear:** Web Shooters wrap around **both wrists** as 3D launcher bands. **Adamantium Claws**
are three 3D blades out of each fist. In first person the wrist bands and claws are hidden.

### Moving

| Move | How |
|---|---|
| **Web-swing** | Hold **use** on slot 1. A **3D web line** runs from your hand to the anchor while you swing |
| **Steer** | Look where you want to go; the **movement keys** turn the swing too (left/right for corners) |
| **Chain swings** | Keep holding: you speed up at the bottom; at the end you flip off and the next web fires. The HUD counts your chain and speed |
| **Perfect Release** | Press **jump** at the top of the arc, on the far side: a big boost, Focus and XP. Jump at any other moment for a smaller boost |
| **Fling** | Let go of **use**. Letting go on the up-swing sends you furthest |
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
| **Combo** | Hit mobs with the **attack** button while holding Spider Strike (double damage), or plain punches: jab, hook, kick, jab, spin kick, uppercut. The uppercut is a heavy finisher. Every hit fills **Focus**; the HUD counts your combo |
| **Launcher** | **Sneak + use** Spider Strike: knock them up and follow |
| **Air combo** | Hit in mid-air; every 4th hit spikes them down |
| **Takedown** | Full Focus + **sneak + use** on an enemy under half health |
| **Quick dodge** | **Double-tap sneak** on the ground: a fast dash the way you're moving (backwards if you're standing still) |
| **Perfect dodge** | When spider-sense flashes **⚠**, press **jump** or double-tap sneak: you dash out of the way and nearby enemies slow down |
| **Counter** | Hit back within 2 seconds of a perfect dodge: a heavy blow for 1.6× damage |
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

Every few minutes, when you have powers and are in the Overworld, a crime breaks out near you.
Your **phone buzzes** with an alert: what it is, how far, which way and its **threat level**.

| Crime | Crew | From level |
|---|---|---|
| Mugging | Street Crew | 1 |
| Armed Robbery | Street Crew + a Redline Rifleman | 1 |
| Gang Turf War | Street Crew + Volt Gang | 2 |
| Jack Crew Heist | Pumpkin-masked Jack Crew with rocket launchers | 3 |
| Redline Convoy | Redline riot guards and riflemen | 5 |
| Time-Rift Raid | Chrono Raiders and a Chrono Brute | 7 |

The **Crime Radar** (Spider Wheel → Radar) shows a live map (up is where you're looking) with
you, the crew and other henchmen on it, the active crime with its distance, direction and time
left, and every henchman within 64 blocks with their tier. The HUD points the way while a crime
is on. Stop them for **30 XP + 30 per threat level**. Turn crimes off, or start one right away, in **Spider Wheel →
More → Street Crimes**.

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
Regeneration, **+8 Strength, +8 Durability and +6 Health ranks**, +40% swing speed.

- **Symbiote powers work only while you wear the full Symbiote Suit.** Take it off and slot 6
  goes quiet, and every symbiote effect ends.
- **Bonding:** while you wear it, the bond fills from 0 to 100% (about 80 seconds; fights speed
  it up). Until then, darkness pulses now and then and the symbiote whispers. At **100%** you
  are **fully bonded**: the darkness stops for good.
- The tendrils, spikes and aura are part of the suit: they stay fixed to your body and move
  with you.
- Ring a **bell** to tear it off. Then Venom shows up.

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
4. **Incursion** (Multiverse): step through the rift into **Earth-96283**, a dimension of its
   own: a ruined New York under a red sky, with another Earth hanging overhead and upside-down
   towers from it reaching down. Collect 3 memory **Echoes** (the
   church, the train, the house in Queens), then fight **Wolverine and Deadpool** in the arena.
   Finish by shattering the **Incursion Core**.

Saga 1 unlocks the rest. Quick Start counts as finishing it, and Settings has an *Unlock
everything* switch. If you already did an objective before its step comes up (say the symbiote
bonded with you early), it's ticked off as soon as you get there.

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

### Henchmen

One crew can be a pushover one night and dangerous the next. Every henchman rolls a **tier**
that goes up with your level, shown over their head:

| Tier | Health | Damage | Extras |
|---|---|---|---|
| Rookie (grey) | low | ×1 | basic attacks, poor aim |
| Veteran (green) | more | ×1.35 | unlocks their special move |
| Elite (gold) | high | ×1.75 | faster, second special, better aim |
| Enhanced (pink) | highest | ×2.3 | powered up, rarely miss, get angry when hurt |

| Henchman | Look | Moves |
|---|---|---|
| Street Crew Bruiser | Beanie, bandana, baseball bat | Bat swings; a big wind-up haymaker |
| Volt Gang Enforcer | Full helmet with a glowing visor, shoulder pads, shock baton | Shock lunge, stuns |
| Jack Crew Gunner | Pumpkin mask, rocket launcher | Rockets that lead you; shoves you off when close |
| Redline Riot Guard | Red-and-black tactical helmet, riot shield, baton | Blocks hits from the front, shield bash, shield charge |
| Redline Rifleman | Red-and-black helmet and goggles, rifle | Aimed bursts; a laser sight before a long burst |
| Chrono Raider | Time pirate: tricorn, long coat, clock gauntlet, cutlass | Blinks behind you to slash, time-slow pulse, **rewinds** to heal once |
| Chrono Brute | Big armoured time pirate, two-handed time hammer | Overhead time-hammer smash |

Every special move is telegraphed (a flash over their head and your spider-sense), so you can
dodge it.

### Other mobs and bosses

| Mob | Notes |
|---|---|
| Altered Spider | Small, climbs walls; its bite grants powers |
| Symbiote | Living ooze from the meteor |
| **Venom** | Boss: tendril pulls, leap slams, a roar at half health. Bells stun him |
| **Wolverine** | Boss, fights up close: three-hit claw combos, a low pounce that pins you for a flurry of slashes, leaping slams, blocks with crossed claws and counters, a healing surge when nearly down, berserker rage below 40% |
| **Deadpool** | Boss, unpredictable: katana combos with a spinning finisher, gun-kata bursts from both pistols, teleports behind you for a backstab, grenades, dance breaks that leave him open, a chimichanga break to heal, "Maximum Effort" below 40%. Talks constantly |
| Incursion Core | Shielded while the bosses live; summons henchmen, pulses damage |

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

- Tested on **Bedrock Dedicated Server 1.26.71** with a scripted test player (2.1.0):
  - **Loading:** all packs, items, entities, animations and recipes load with no content-log
    errors.
  - **Abilities:** a new player gets the Spider Wheel in slot 9. With powers, the abilities are
    locked in slots 1-7, and they're all still there after death.
  - **Swinging and movement:** swing, chain swings, jump release, glide, dive slam and super leap
    all work. The web line exists while swinging and is gone after letting go. A double-tap
    sneak dodge moved the player 5 blocks.
  - **Combat and gadgets:**
    - A plain punch took a zombie from 20 to 14.9 health; an attack with Spider Strike held
      took one from 20 to 9.9.
    - Web shots hit, even past iron bars. All 9 gadgets fire, and drones and the shield spawn.
    - Spending stat points changes health and effects. Focus Heal heals 8.
  - **Attached effects:** the web shield, drones and the symbiote's tendrils and spikes ride on
    the player. Their offset stays the same while walking, turning and jumping.
  - **Symbiote:**
    - With the suit on, Symbiote Explosion took 3 zombies from 19 to 0 health and threw them
      5-7 blocks back. Venom Rage's tendrils killed one zombie and took another to 8.
    - Taking the suit off removes the powers, the ability item and every symbiote effect.
    - The bond fills only while the suit is worn, and no darkness is applied once it's full.
  - **Sagas:** bonding with the symbiote during the meteor step ticks off the *let it bond* step
    when you reach it.
  - **Henchmen:** all 7 types spawn in all 4 tiers with the right health. Rifle bullets and
    rockets hit the player (3 and 5 damage). Gunners hold fire when a crewmate is in the way.
  - **Bosses:** Wolverine and Deadpool use their own moves (claw combos and pounces, katana and
    gun-kata).
  - **Crimes:** a crime spawns its crew, and the radar shows them with tier, distance and
    direction.
  - **The rift:** it takes you into `spidey:earth_96283`. The city, church, bell, rift, core,
    echoes and the hanging skyline (1,956 blocks) are all there.
  - **Functions and cutscenes:** every `/function spidey/...` works when run by a player. The
    bite, bond and victory cutscenes start and finish.
- **Not tested on a real phone or PC client yet.** How the swing *feels*, the animations, the
  new models in game, the menus and HUD, the music, sounds and particles all need the game
  client: a dedicated server doesn't draw anything.
- The menu layout (`RP/ui/server_form.json`) is checked by `tools/validate.py`, which knows
  which JSON UI properties each control type accepts. It flags the exact errors 2.0.0 logged
  (`collection_index` on a panel, `collection_name` on a panel) and a 0×0 menu container.
- **Web-swing velocity:** the add-on measures how your game applies knockback during the first
  few swings and adjusts itself. If swinging ever feels wrong, run
  `/scriptevent spidey:kbmode set` (or `add` or `half`) to force a mode, or
  `/scriptevent spidey:kbmode` with no argument to go back to automatic.
- The ruined city is built in its own dimension, `spidey:earth_96283`. It's created when the
  world starts, so it needs Minecraft 1.26.30 or newer.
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
`saga <n> [obj]`, `enter`, `exit`, `city`, `cityreset`, `citycheck`, `bond`, `unbond`, `hormone`,
`hench [variant] [tier]`, `radar`,
`cine <bite|bond|victory|status>`, `swing`, `release`, `state`, `kb`, `kbmode [set|add|half]`,
`data`, `flush`, `where`, `items`, `entities`.

## Building from source

```bash
npm install
npm run typecheck && npm run build    # TypeScript -> packs/BP/scripts/main.js
python3 tools/build_assets.py         # textures, models, icons, menu art, HUD glyphs
python3 tools/henchmen.py             # the 7 henchmen models and textures
python3 tools/creatures.py            # the Altered Spider and Symbiote models and textures
python3 tools/gen_sounds.py           # synthesised sound effects (needs numpy, ffmpeg)
python3 tools/gen_music.py            # the original soundtrack (needs numpy, scipy, ffmpeg)
python3 tools/build_packs.py          # all pack JSON (manifests, items, entities, animations, UI)
python3 tools/pack_icon.py
python3 tools/validate.py             # static cross-reference checks
python3 tools/package.py              # -> dist/*.mcaddon, dist/*.mcpack
node preview/capture.mjs <suits|bosses|city|swing|moves|gear|meteor|origin|kit|henchmen|creatures> [still|video|frames] [seconds]
node preview/ui_mockup.mjs <out.png> <hud_mockup.html|ps_menu_mockup.html?screen=stats|gadgets|skills|suits>
```
