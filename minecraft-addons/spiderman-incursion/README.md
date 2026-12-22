# Spider-Man: Incursion — Minecraft Bedrock Add-On (v3.0.0)

An unofficial **fan-made** add-on for **Minecraft Bedrock Edition** (Android, iOS, Windows,
consoles). You get Spider-Man powers as **ability items locked together in your hotbar**, with a
**toggle in slot 9** that puts them away and brings them back:
web-swinging with a visible web line, a full combat moveset, nine web gadgets, spider-sense,
symbiote powers and suit powers. A **Spider Wheel** and a console-style **SPIDER-OS** menu hold
your **stats** (spend points on Strength, Durability, Health, Speed, Spider-Sense and Web Power),
a **skill tree**, **suits and suit mods**, **street crimes** and seven story **sagas**. The suits
mix the Raimi-era classic look with the newer Brand New Day style. There's also the **Arachnid
Hormone**, the **symbiote**, and a multiverse **Incursion** that drops you into a destroyed New
York, a dimension of its own, to fight **Deadpool, then Wolverine**, one-on-one. Seven kinds of **henchmen** in
four difficulty tiers run the streets, from Street Crew bruisers to time-rift **Chrono Raiders**.
The fifth saga, **Web of Echoes**, brings five villains from other Spider-Men's worlds into yours
(Doctor Octopus, Sandman, Electro, the Lizard and the Green Goblin). You subdue and **cure** them at
new buildings that appear around your world, starting with the **Parker Apartments**.
The sixth, **Doomsday**, brings **Doctor Doom** and his Doombots to your sky. The seventh, **Secret
Wars**, takes you to **Battleworld**, a patchwork planet in a dimension of its own, to face **God
Emperor Doom**. Both are this add-on's own take on the comics, set in its own Spider-Man universe.

> **Disclaimer:** This is a free fan project. It is not affiliated with, endorsed by or
> connected to Marvel, Disney, Sony Pictures or Mojang/Microsoft. All textures, models,
> sounds, music and dialogue were made from scratch for this add-on. No movie, comic or
> game assets, logos or quotes are included.

| | |
|---|---|
| ![Abilities out: packed together, the X in slot 9 (mockup)](previews/hud_toggle_open.png) | ![Abilities put away: your own items are back (mockup)](previews/hud_toggle_closed.png) |

| | |
|---|---|
| ![Stats menu (mockup)](previews/menu_stats.png) | ![Gadgets menu (mockup)](previews/menu_gadgets.png) |
| ![Skill tree (mockup)](previews/menu_skills.png) | ![Suits menu (mockup)](previews/menu_suits.png) |
| ![Swinging through the ruined city](previews/swing.png) | ![Combat moves](previews/moves.png) |
| ![Wrist shooters and adamantium claws](previews/gear.png) | ![The symbiote meteor](previews/meteor.png) |
| ![Earth-96283, the ruined city](previews/city.png) | ![Upside-down towers hanging over Earth-96283](previews/city_sky.png) |
| ![The seven henchmen](previews/henchmen.png) | ![Wolverine, Deadpool and Venom](previews/bosses.png) |
| ![Altered Spider, Symbiote, Symbiote Suit and Venom](previews/creatures.png) | ![The new pack icon](previews/pack_icon.png) |
| ![The Web of Echoes villains](previews/villains.png) | ![Parker Apartments, Train Yard, Sand Quarry, Power Station, Osborn Tower](previews/sites.png) |
| ![The new gothic church in the ruined city](previews/church.png) | ![The redesigned Echo Fragment](previews/echo_fragment.png) |
| ![SPIDER-OS sidebar (mockup)](previews/sidebar.png) | ![Doom's court: Doombot, Doctor Doom, God Emperor Doom, Thunder Guard, Gamma Baron, Time Pharaoh](previews/doom_court.png) |
| ![Battleworld and the statue of Doom](previews/battleworld.png) | ![Every suit](previews/suits.png) |

Videos: [`gait`](previews/gait.mp4) (walk, run, jumps) · [`battleworld`](previews/battleworld.mp4) ·
[`doom_court`](previews/doom_court.mp4) · [`villains`](previews/villains.mp4) · [`sites`](previews/sites.mp4) · [`echo`](previews/echo_fragment.mp4) ·
[`kit`](previews/kit.mp4) (web line, gadgets, drones, shield, tendrils) ·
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

- **From any 2.x version:** import the new `.mcaddon`. 3.0.0 has the same pack IDs and a higher
  version, so Minecraft replaces the old one and your worlds keep their progress. The packs have a
  new name and icon: look for **Spider-Man Incursion: Secret Wars v3.0.0**.
- **From 1.x:** v2 is a **new pack** (new pack IDs). A world that still has Spider-Man:
  Incursion 1.0 or 1.1 on it keeps running the old version. **Create a new world**, or remove
  the old packs from the world's Behavior and Resource Packs first.

When the new version is running you see **"Spider-Man: Incursion v3.0.0 loaded"** in chat when
you join.

### What's new in 3.0.0

- **Saga 6, Doomsday.** Doombots fall from the sky, Reality Siphons drain it, and Doom's witch
  Morwenna hunts you. Defend the **World Heart** in the ruined city beside two old enemies, then
  bring down **Doctor Doom**. Reward: the **Doombreaker Suit**.
- **Saga 7, Secret Wars.** Cross to **Battleworld**: a ruined Manhattan, a gamma jungle, a desert out
  of time, a symbiote wasteland and Doom's citadel on one patchwork planet. Beat three barons for their sigils,
  wake the Loom, feed the Source and fight **God Emperor Doom**. Reward: the **Cosmic Suit**, and
  Battleworld stays open to visit from the Travel menu.
- **Swinging rebuilt.** The web no longer catches with a jolt, launches build up over a few ticks,
  speed carries from web to web, arcs settle between the buildings and don't climb over the roofs
  (look up to climb), and hitting a wall head-on turns into a run up it and over the
  top. The first few swings also measure how your device turns a push into movement and correct for it.
- **Your own walk, run and jump**, plus a long bound when you jump while running.
- **Every model rebuilt** at four times the texture detail, with elbows and knees, and smoother
  animations for every enemy.
- **Symbiote:** the Tendril Lash is a three-hit chain, and there's a new power, **Abyss Spikes**.
- **Music:** nine tracks and a victory jingle, with separate music for Doomsday, Battleworld, Doom and farewells.
  New sound effects throughout.
- **Bosses talk differently as the fight turns**, and they notice what suit you're wearing.
- **New look:** pack icon, name and menu theme.
- **Reward locker:** rewards that don't fit in your inventory wait in **Spider Wheel → Suits →
  Locker** and never drop on the ground. *Complete all sagas* puts every suit there.
- **Fixed:** the Altered Spider can really be caught in a glass bottle now (using one on it did nothing
  before), a full inventory can't block a mission any more, and swinging no longer carries you backwards
  or leaves you hanging on a wall.

### What's new in 2.3.0

- **Saga 5, Web of Echoes.** It unlocks after the Incursion saga. Five villains from other
  Spider-Men's worlds leak into yours:
  - **Doctor Octopus** at the Train Yard: smashes, grabs and throws, lobs debris, climbs and dives.
  - **Sandman** at the Sand Quarry: hammer fists, sand waves, a healing sandstorm; turns giant at half health.
  - **Electro** at the Power Station: bolts, chain lightning, lightning from the sky; water shorts him out.
  - **The Lizard** in the Sewer Lab: claw combos, tail whips, pounces; regenerates if you stop hitting him.
  - **The Green Goblin** at Osborn Tower: flies on his glider throwing pumpkin bombs and razor bats.
    Wreck the glider at 45% and finish him on the ground.

  You don't kill them. Bring one down to **12%** and they're **subdued**, then use an **Echo Cure**
  next to them to send them home. You get a free Echo Cure if you run out. For the final battle, two
  Spider-Men from other worlds swing in and fight beside you, and stay for a farewell cutscene.
- **New buildings around your world.** The **Parker Apartments** is a five-storey brick building
  with a fire escape, a water tower, Peter's room with a stash chest, and a backpack on the roof.
  The saga also builds a Train Yard, a Sand Quarry, a Power Station, a Sewer Lab and Osborn Tower.
  They appear on flat open ground away from your builds and spawn, and never on top of anything
  you've made. Chests hold Suit Tokens, Echo Cures, Spider DNA and web fluid. **Backpacks** give
  a short story note, Suit Tokens and items. You can turn new buildings off in Settings.
- **Every suit can be earned.** Three new suits: the **Amazing Suit**, the white **Anti-Venom
  Suit** (double damage to Venom and symbiotes) and the **Black & Gold Suit**. Every suit except
  the living symbiote can also be built with **Suit Tokens** from the **Suit Fabricator** (Spider
  Wheel → Suits → pick a suit → Fabricate). You get tokens from crimes, backpacks, chests, cures
  and sagas.
- **Bosses, buffed and with more moves.** Each move is on its own cooldown, and the big ones are
  telegraphed with a red line or ring so you can dodge:
  - **Wolverine** (800 health): a grab-and-toss, a **counter stance** (hit him while his claws
    are crossed and he answers with a rising slash), a **berserker charge** you can sidestep
    (into a wall it dazes him), and an **adamantium dive** from above.
  - **Deadpool** (680 health): a **sniper shot** down a red laser (move before it fires), a
    **katana dash** through you, a **smoke bomb** vanish, a spinning **bullet ring** and a
    **sticky bomb** (dodge to shake it off).
  - **Venom** (500 health, hits 1.5× harder): a **spike line** through the ground, a **web
    pounce** into two claw swipes, a **shriek**, and a **devouring grab** (hit it three times
    to break free). It **rages** at half health: faster, stronger, shorter cooldowns.
- **SPIDER-OS sidebar.** The numbers that crowded the middle of the screen moved to a coloured
  scoreboard on the right: swing speed, the nearest enemies and how far they are, the active
  crime, boss health and your mission, with a ➤ arrow and distance to the next saga building.
  Turn it off in Settings.
- **Text that fits.** Pop-up titles are short now, with the details on a smaller line under them.
- **Cutscenes:** entrance cutscenes for Deadpool, Wolverine, Venom and every saga 5 villain (a
  wide shot, a push-in to their face with a name card, then back over your shoulder). A farewell
  scene ends Web of Echoes. The older scenes got sound on their cuts, and **nothing can hurt you
  while a cutscene plays**.
- **The symbiote can't die before you bond with it.** It's immune to fire, lava, magma and
  drowning, the meteor crater no longer has magma in it, and it climbs out of water. If it's lost
  anyway, a new one appears right away for anyone who still needs it.
- **Redesigned Echo Fragment:** a many-faced glowing crystal with a beam of light above it, and a
  burst, chime and flash when you pick it up.
- **Redesigned church** in the ruined city: a gothic church with a bell tower, spire, flying
  buttresses, stained-glass windows, pews and a graveyard.

### What's new in 2.2.0

- **Ability toggle in hotbar slot 9.** Tap the **X** to put your abilities away: they leave the
  hotbar and your own items come back to the slots they were in. Tap it again (now a spider
  badge) to bring the abilities back. The toggle is locked in slot 9 like the abilities: it
  can't be moved, dropped or lost, and you keep it when you die. **Sneak + tap** opens the
  Spider Wheel. Your items are **never dropped** to make room: if your inventory is too full to
  bring the abilities back, you're told how many slots to free.
- **All abilities sit together** from slot 1 with no gaps. The Symbiote ability slots in next to
  the others while you wear the Symbiote Suit and the rest close up when you take it off.
- **Boss fight, one-on-one:** **Deadpool first**, then **Wolverine** drops in from the rooftops
  once Deadpool is down. Both are much tougher: Deadpool 520 health, Wolverine 640, harder
  hits, and new moves (Wolverine's berserker **cyclone**, Deadpool's **teleport combo**). Their
  second phase starts at half health.
- **No more respawning bosses.** Each one is fought once. The Incursion Core no longer comes back
  two minutes after you destroy it (that is what kept bringing both bosses back). Leave the
  arena or die mid-fight and the boss leaves too, then comes back at full health when you
  return. Replaying the Incursion saga starts the fight over.
- **Nothing else in the ruined city:** no monsters, animals, henchmen or Venom spawn there, and
  the core no longer summons henchmen. Only Deadpool and Wolverine, and only as part of the story.
- **Better swinging:** a chained web catches you without killing your speed; every web chained
  without touching the ground lets you go a little faster (up to +30%); pushing forward out of
  the bottom of an arc gives a **slingshot** boost; the next web is picked further ahead and
  higher when you're fast, and avoids arcs that would scrape the street; clipping the edge of a
  building slides you along it instead of stopping you (a head-on hit still lands you on the wall).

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
   Minecraft imports both packs ("Spider-Man Incursion: Secret Wars v3.0.0" Behavior and Resources).
3. Create a world, or edit an existing one:
   - **Behavior Packs** → activate *Spider-Man Incursion: Secret Wars (Behavior)*. The resource pack is added
     automatically.
   - Cheats are not required. No experimental toggles are needed: the scripts use only stable
     Script API versions (`@minecraft/server` 2.8.0, `@minecraft/server-ui` 2.0.0).
4. Requires **Minecraft 1.26.30 or newer** (custom dimensions need it).

The separate `.mcpack` files in `dist/` are the same two packs, if you'd rather import them
one at a time.

## Getting started

- When you join you get the **Spider Wheel** in hotbar **slot 9**. Tap it to open the wheel;
  **sneak + tap** opens the full **SPIDER-OS** list. Once you have powers, slot 9 becomes the
  **ability toggle** and the Spider Wheel joins your abilities.
- To play the origin story, start **Saga 1: With Great Power**. Find an **Altered Spider**
  (a small red-and-blue spider on the surface) and let it bite you, or tap it with a glass
  bottle in your hand to catch it, then use the jar. A cutscene plays and your abilities appear in the hotbar from slot 1.
- To skip the story, pick **Quick Start** in the menu: powers and the Homemade Suit right away.
- To unlock everything at once: **SPIDER-OS → Settings → Complete all sagas** (no cheats
  needed), or `/function spidey/complete_all`. You get every saga reward, and every saga can
  still be replayed.

## Your abilities (hotbar)

Every ability is an item **locked in its slot** (Bedrock's red corner marker): it can't be
moved, dropped or lost, and you **keep it when you die**. They sit **together from slot 1**, in
the order below, with no gaps. If one goes missing (say after `/clear`) it comes back by itself,
or run `/function spidey/abilities`.

**Slot 9 is the toggle**, locked the same way. Tap the **X** to put the abilities away: your own
items come back to the hotbar slots they were in. Tap it again to bring the abilities back (your
items move to your inventory). Sneak + tap opens the Spider Wheel. Nothing is ever dropped to
make room. If your inventory is full you're asked to free a few slots first. Ability items are invisible in your hand. While you hold
one, a **HUD panel** above the hotbar shows its state: swing point and distance, web ammo,
Focus and combo, gadget cooldown, shield hits.

| Slot (all out) | Ability | Use | Sneak + use |
|---|---|---|---|
| 1 | **Web Swing** | Hold: swing, keep holding to chain swings; let go to fling with a flip | Point Launch to where you look |
| 2 | **Web Shot** | Web shot (3 hits = webbed up); on a webbed enemy: yank | Web Strike: zip in with a flying kick |
| 3 | **Spider Strike** | **Attack** a mob: Strike combo hit, **double damage**. **Use**: dash to the nearest enemy and hit | Launcher (sneak + attack or use); with full Focus on a weak enemy: **Takedown** |
| 4 | **Web Gadgets** | Fire the selected gadget | Switch gadget |
| 5 | **Spider-Sense** | Sense pulse: enemies glow through walls and slow down | **Focus Heal** (half a Focus bar → +8 health) |
| 6 | **Symbiote** | Selected symbiote power | Switch power |
| 7 | **Suit Power** | The special move of the full suit you wear | — |
| 8 | **Spider Wheel** | Open the wheel | Open SPIDER-OS |
| 9 | **Toggle** | **X**: put the abilities away · spider badge: bring them back | Open the Spider Wheel |

The **Symbiote** ability is there only while you wear the full, bonded Symbiote Suit (Saga 2).
Without it, Suit Power moves up to slot 6 and the Spider Wheel to slot 7: the abilities always
stay together. Switching an optional ability off in Spider Wheel → Abilities closes the gap too. With the hormone at Stage 2, slots 1 and 2 turn into **organic** webs. The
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
with you and gives you the **Symbiote Suit** and the **Symbiote** ability (next to your other abilities). It's an alien
organism, so it's **far stronger than any suit made on Earth**: Strength IV, Resistance III,
Regeneration, **+8 Strength, +8 Durability and +6 Health ranks**, +40% swing speed.

- **Symbiote powers work only while you wear the full Symbiote Suit.** Take it off and the Symbiote
  ability leaves the hotbar (the others close the gap), and every symbiote effect ends.
- **Bonding:** while you wear it, the bond fills from 0 to 100% (about 80 seconds; fights speed
  it up). Until then, darkness pulses now and then and the symbiote whispers. At **100%** you
  are **fully bonded**: the darkness stops for good.
- The tendrils, spikes and aura are part of the suit: they stay fixed to your body and move
  with you.
- Ring a **bell** while you wear it and the suit is shaken off you into your inventory: put it back on
  any time. During *Back in Black*, the church bell also brings out Venom.

| Symbiote power | Recharge | What it does |
|---|---|---|
| Tendril Lash | 1 s | Keep pressing for a chain: whip, cross-cut, then a skewer that hits twice as hard |
| Symbiote Yank | 5 s | A tendril drags an enemy to you and slams them |
| Abyss Spikes | 8.5 s | Black spikes tear up through the ground in a line ahead of you and throw enemies into the air |
| Symbiote Explosion | 25 s | Bursts out in every direction and throws everything back |
| Venom Rage | 2 min | 20 seconds: +50% damage, faster, tougher, healing, and tendrils that strike everyone close |

## Suits

| Suit | How to get | Perks (full set) | Suit Power (Suit Power ability) |
|---|---|---|---|
| Homemade | Craft · Quick Start | Speed I, good dodge | **Underdog**: heal, half a Focus bar, speed and toughness |
| Classic (Tobey-inspired) | Craft · Saga 1 reward | Speed I, Jump II, +10% swing | **Web Blast**: webs every enemy around you |
| Brand New Day (Tom-inspired) | Craft · Saga 3 reward | Speed II, Jump II, Resistance I, +15% swing, better dodge | **Arachnid Instinct**: 15 s of dodging every hit |
| **Symbiote** (alien) | Bond with the symbiote · craft | Strength IV, Resistance III, Regeneration, +8/+8/+6 stat ranks, +40% swing | **Dark Surge**: tendrils grab and slam everyone around |
| Multiverse | Saga 4 reward · craft | Speed II, Strength I, Resistance II, Jump III, regen on kills, +25% swing | **Echo Strike**: echoes hit every enemy around three times |
| Amazing (Andrew-inspired) | Saga 5 reward · craft | Speed II, Jump III, +20% swing, better dodge | **Web Lattice**: a huge net pulls every enemy in front together and sticks them |
| Anti-Venom | Craft | Strength II, Resistance II, Regeneration, immune to poison and wither, double damage to symbiotes | **Purge**: a white shockwave heals you, clears bad effects and burns enemies (triple damage to symbiotes) |
| Black & Gold | Saga 5 reward · craft | Speed II, Strength II, Resistance II, Jump III, fire resistance, +30% swing | **Golden Overdrive**: 12 s faster, harder hits and a golden web shock around you |
| Doombreaker | Saga 6 reward · craft with Latverian Alloy | Strength II, Resistance II, Speed II, Jump II, fire resistance, half damage from explosions, +20% swing | **Tyrant's Volley**: a force field goes up and green beams lash every enemy around you, three times |
| Cosmic | Saga 7 reward · craft with Cosmic Shards | Strength III, Resistance II, Speed II, Jump III, Regeneration, night vision, +35% swing, best dodge | **Supernova**: gravity lets go of every enemy around you, then a star goes off |

**Suit Fabricator:** every suit except the Symbiote can also be built from **Suit Tokens**
(Spider Wheel → Suits → pick one → Fabricate): Homemade 2, Classic 4, Brand New Day 6, Amazing 6,
Anti-Venom 8, Multiverse 10, Black & Gold 10, Doombreaker 14, Cosmic 18.

**Locker:** rewards that don't fit in your inventory are kept in **Spider Wheel → Suits → Locker**. You
can equip a suit straight from it, and suit tokens, Echo Cures and quest food are used from it
automatically when your pockets are full.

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
   church, the train, the house in Queens), then two one-on-one boss fights in the arena:
   **Deadpool** first, then **Wolverine**. Finish by shattering the **Incursion Core**.

5. **Web of Echoes** (Spider-Verse): go to the **Parker Apartments**, then cure **Doctor
   Octopus** (Train Yard), **Sandman** (Sand Quarry), **Electro** (Power Station), **the Lizard**
   (Sewer Lab, down the manhole in the brick kiosk) and finally the **Green Goblin** (Osborn Tower)
   with two Spider-Men from other worlds at your side. Follow the ➤ on the sidebar to each
   building: the saga builds it 70–110 blocks ahead of you if there isn't one nearby. Reward:
   the Amazing and Black & Gold suits, +6 stat points and 3 Echo Cures.
6. **Doomsday** (Doom): destroy 8 Doombots, shut down 3 Reality Siphons (their guards feed the
   shield, so beat them first), defeat **Morwenna, Doom's Witch**, follow the rift to the ruined
   city, hold off 3 waves at the **World Heart**, then stop **Doctor Doom**. Reward: the Doombreaker
   Suit, +7 stat points and 8 Latverian Alloy.
7. **Secret Wars** (Battleworld): cross over (the planet takes a moment to form the first time), get
   past the **Thunder Guard**, win the Gamma, Time and Night sigils from the **Gamma Baron**, the
   **Time Pharaoh** and the **Night Baron**, wake the **Loom**, feed the **Source**, and defeat **God
   Emperor Doom**. You can use the Loom and the Source by tapping or hitting them. Reward: the Cosmic
   Suit, +10 stat points and 6 Cosmic Shards.

Saga 1 unlocks 2, 3 and 4. After that they go in order: 5 needs 4, 6 needs 5 and 7 needs 6. Quick Start counts as finishing it, and Settings has an *Unlock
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
| Echo Cure | Spider DNA + Glowstone Dust + Glass Bottle (shapeless) |
| Amazing piece | Classic piece + Overcharged Core + Lapis Lazuli |
| Anti-Venom piece | Classic piece + Symbiote Sample + Echo Cure + White Dye |
| Black & Gold piece | Brand New Day piece + Echo Fragment + Goblin Tech + 2 Gold Ingots |

**Spider DNA** drops from Altered Spiders. **Symbiote Samples** drop from symbiotes and Venom.
Wolverine drops **Adamantium Claws** and Deadpool drops a **Katana**. Curing Electro gives
**Overcharged Cores** and curing the Goblin gives **Goblin Tech**.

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
| **Venom** | Boss (500 health, 1.5× damage): tendril pulls, leap slams, a spike line through the ground, a web pounce into claw swipes, a shriek, and a devouring grab (hit it 3 times to break free). Rages at half health. Bells stun him |
| **Deadpool** | Boss fight 1 (680 health): sniper shot down a red laser, katana dash, smoke-bomb vanish, spinning bullet ring, sticky bomb (dodge to shake it off), katana combos with a spinning finisher, gun-kata bursts from both pistols, teleports behind you for a backstab, grenades, dance breaks that leave him open, a chimichanga break to heal. A second wind at half health: faster, and a three-hit **teleport combo**. Talks constantly |
| **Wolverine** | Boss fight 2 (800 health), drops in once Deadpool is down: grab-and-toss, counter stance, berserker charge (into a wall it dazes him), adamantium dive, three-hit claw combos, a low pounce that pins you for a flurry of slashes, leaping slams, blocks with crossed claws and counters, a healing surge when nearly down. Berserker rage at half health with a **claw cyclone** that drags you in |
| **Doctor Octopus** | Saga 5 (Train Yard): smash, grab-and-throw, debris lob, spin, climb-and-dive; reactor pull later in the fight |
| **Sandman** | Saga 5 (Sand Quarry): hammer fists, uppercut, sand wave, a sandstorm that blinds you and heals him, burrowing; turns giant below half health |
| **Electro** | Saga 5 (Power Station): bolts, chain lightning, a lightning dash, shock rings, lightning markers from the sky; hovers later in the fight; water hurts him |
| **The Lizard** | Saga 5 (Sewer Lab): three-hit claws, tail whip, pounce, roar; regenerates when you stop hitting him; frenzy below half health |
| **Green Goblin** | Saga 5 finale (Osborn Tower): circles you on his glider throwing pumpkin bombs and razor bats, glider ram, shocks; at 45% the glider breaks and he fights on foot |
| Doombot | Saga 6 (44 health): drops from the sky, fires bolts, and overloads when broken: finish it or get clear |
| **Morwenna, Doom's Witch** | Saga 6 (420 health): homing bolts, runes on the ground, and a thread that drains you until you hit her or run |
| **Doctor Doom** | Saga 6 finale (900 health): a force field you break with fast hits, runes, beams and Doombot reinforcements |
| Thunder Guard | Saga 7 (90 health): hammer swings and lightning rings |
| **The Gamma Baron** | Saga 7 (560 health): leaps, smashes and shockwaves; faster at half health |
| **The Time Pharaoh** | Saga 7 (460 health): rewinds his own wounds unless you hit him four times fast |
| **God Emperor Doom** | Saga 7 finale (1,300 health): Doom's moves at full power, rings that roll along the floor, stopped time |
| Incursion Core | Shielded until Wolverine is beaten, then pulses damage at anyone close. Never comes back once destroyed (replay the saga to fight again) |

**Saga 5 villains** are never killed: at 12% health they're subdued for 30 seconds (they
recover to 35% if you wait too long). Use an **Echo Cure** within 8 blocks to send them home.

**The arena:** one boss at a time, and only while you're on the Incursion saga's boss steps. The
boss stays inside the arena; leave it (or die) and the boss leaves too, then returns at full
health when you come back. Nothing else spawns in the ruined city: no monsters, animals,
henchmen or Venom.

## Music & cutscenes

The add-on has its own **original soundtrack**, composed and synthesised for it (no samples, no
existing melodies). Nine tracks: two themes that take turns while you play, the symbiote, the ruined
city, Doomsday, Battleworld, the bosses, Doom, and the farewells, plus a short fanfare when you
finish a saga.

Cutscenes play for the spider bite (the spider sits on the back of your hand for the close-up),
the meteor, the symbiote bonding, the arrival through the rift, the finale, every boss and
villain entrance, the Web of Echoes farewell, and the endings of Doomsday and Secret Wars. They use film bars, subtitles and camera moves,
and nothing can hurt you while one plays. **Sneak** skips one.

## Settings (Spider Wheel → More → Settings)

You can toggle the soundtrack, cutscenes, flips & tricks, spider-sense alerts, sky webs,
auto wall-cling, street crimes, the combat HUD, the SPIDER-OS sidebar, new buildings and
*Unlock everything*. There's also **Complete
all sagas** (every reward, sagas stay replayable) and a progress reset.

## Testing notes

- Tested on **Bedrock Dedicated Server 1.26.71** with a scripted test player. These notes list the 2.2.0 checks, all
  repeated for 3.0.0:
  - **Loading:** all packs, items, entities, animations and recipes load with no content-log
    errors.
  - **Abilities and the toggle:**
    - A new player gets the Spider Wheel in slot 9. With powers, the abilities are packed from
      slot 1 and the toggle is locked in slot 9.
    - Items the player had in the hotbar move to the inventory, and putting the abilities away puts
      them back in the same slots. Nothing was dropped at any point.
    - With the Symbiote Suit on, the Symbiote ability slots in after Spider-Sense. Taking the suit
      off closes the gap.
    - With a full inventory, bringing the abilities back is refused and nothing moves.
    - Put-away abilities stay put away after death, and the toggle is kept.
  - **Boss fight:**
    - Walking into the arena spawns nobody unless you're on the saga's boss step. On that step
      only Deadpool spawns.
    - A stray Wolverine during the Deadpool fight is removed.
    - Leaving the arena sends Deadpool away, and he comes back at full health (680) when you
      return.
    - Beating him drops Wolverine (800) in from the rooftops, and Deadpool never returns.
    - Beating Wolverine drops the core's shield. Once destroyed, the core stays gone (even after
      the city check that used to respawn it).
    - Replaying the saga resets the fight.
    - Wolverine's berserk cyclone and Deadpool's moves fire and hit.
  - **City:** zombies, skeletons, a creeper, a pig, a henchman and Venom spawned in the city are
    all gone within 4 ticks.
  - **Swinging:** a chained web now keeps the swing's speed (0.78 blocks a tick after the catch,
    where 2.1.0 dropped to 0.46). The test swing covered 72 blocks in 5 seconds.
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
`saga <n> [obj]`, `enter`, `exit`, `city`, `cityreset`, `citycheck`, `arena`, `citymobs <allow|block>`, `bond`, `unbond`, `hormone`,
`hench [variant] [tier]`, `radar`, `site <apartment|trainyard|quarry|powerstation|sewerlab|tower|list|clear>`,
`villain <doc_ock|sandman|electro|lizard|goblin>`, `vdebug [off]` (logs boss and villain moves),
`battle [reset]`, `battlego`, `battlecheck`, `court <mob> [distance]`,
`where6`, `goto6`, `heart`, `poselog [off|swing]`, `cine <bite|bond|victory|farewell|status>`, `swing`, `release`, `state`, `kb`, `kbmode [set|add|half]`,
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
python3 tools/pack_icon.py <folder>   # pack icon, from the renders of the "face" preview scene
python3 tools/validate.py             # static cross-reference checks
python3 tools/package.py              # -> dist/*.mcaddon, dist/*.mcpack
node preview/capture.mjs <suits|bosses|city|battle|swing|gait|moves|gear|meteor|origin|kit|henchmen|villains|sites|creatures|lineup|fx|face> [still|video|frames] [seconds]
node preview/ui_mockup.mjs <out.png> <hud_mockup.html|ps_menu_mockup.html?screen=stats|gadgets|skills|suits>
```
