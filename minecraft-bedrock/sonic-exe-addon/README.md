# Sonic.exe Horror — Minecraft Bedrock Add-on (v3)

A fan-made horror add-on for Minecraft **Bedrock Edition** (Windows, Android,
iOS, consoles). You start the world with a strange cartridge. Craft a little TV,
put the cartridge in, and he crawls out. After that he is everywhere: he
watches you, talks to you in chat, asks you questions, plays games with you,
messes with your world, hunts you, and drags you into his world under an orange
sky.

Then there's the disc. Play it and **Xoniezer** comes out: a second EXE,
stronger than Sonic.exe, who pulls the strings behind everything and follows
you through every dimension into his own gray kingdom.

![Sonic.exe](docs/preview.png)

![Xoniezer](docs/xoniezer.png)

![Xoniezer's world](docs/xoniezer_world.png)

![Sonic.exe's world](docs/rift.png)

**Download:** [`dist/SonicEXE.mcaddon`](dist/SonicEXE.mcaddon)

## Install

1. Open `SonicEXE.mcaddon` on the device that runs Minecraft. Both packs import
   automatically. On mobile, use "Open with → Minecraft".
2. In your world's settings, activate **Sonic.exe Horror [Behavior]** under
   Behavior Packs. The resource pack is added with it.
3. No experimental toggles are needed. The add-on needs Minecraft **1.26.30 or
   newer**: both worlds are real custom dimensions, which need that version's
   script API.
4. Play on Easy, Normal or Hard. On Peaceful the game deletes hostile mobs, so
   he can still talk and haunt you but he can't hunt you.

## Getting started

1. When you first join, you get a **Cursed Cartridge**, the **EXE Config
   Wheel** and, a few seconds later, **Xoniezer's Disc**.
2. Craft a **Small TV** from **1 iron ingot + 1 redstone dust**. It's a
   shapeless recipe, so any slots work.
3. Place the TV, hold the cartridge, and use it on the TV ("Insert
   Cartridge").
4. The summoning plays out:
   - the TV boots up with a jingle that rots into static;
   - his face appears and he says *"Hello."* and *"Do you want to play with
     me?"*;
   - lightning, and he climbs out laughing, points at you, and says *"I am
     god."*;
   - then he vanishes into your world.

From then on the haunting runs on its own.

| Item | How to get it |
|---|---|
| Cursed Cartridge | Given on first join. Also craftable: redstone above and below an ender pearl, with gold ingots on either side. |
| Small TV | Iron ingot + redstone dust. |
| EXE Config Wheel | Given on first join. Also craftable: redstone dust + gold nugget. |
| Xoniezer's Disc | Given on first join. Also craftable: poisonous potato + glass bottle + redstone dust + obsidian. |

## What he does

He is omnipresent. Every player gets their own stream of events, more often at
night and more often at higher settings.

**Watching and stalking**
- He stands far away and stares. Look at him too long and he glitches out and
  reappears closer, always behind you.
- Footsteps and breathing behind you. Turn around and he's in your face.
- Illusions: rings of fake EXEs that pop when you look at them or hit them.
- Whispers from right behind your head.

**Talking to you**
- Chat messages that prove he's watching. He knows:
  - your coordinates, your bed, and what you're holding;
  - how many blocks you've mined and placed, how many times you've died (and
    how many of those were him);
  - whether you're underground, whether you're alone, and who else is online.
- Questions in pop-up menus, such as *"Do you want to play with me?"*, *"Is
  anyone with you?"*, *"Which hand?"* and *"Want to see my world?"*. Your
  answer changes what happens, and he catches you lying. Ignoring him makes
  things worse.
- A deep, distorted demonic voice for about 40 lines. The laugh you supplied is
  his main laugh, and he also has giggles and a glitched laugh.

**Manipulating your world**
- Snuffs out nearby torches and lanterns. They drop as items, so nothing is
  lost.
- Slams nearby doors and trapdoors open and shut.
- Leaves signs behind you (*"I SEE YOU"*, *"TURN AROUND"*…).
- Makes it night. Shuffles your hotbar. At high brutality he sometimes drops
  your held item.
- Leaves "gifts": a mutilated critter and blood.
- Turns on any Small TV near you to talk through it.
- Glitches your game with screen flashes, obfuscated text and a fake
  *"world.exe has stopped responding"*.
- Possession: freezes you and forces you to look at him.
- Fake *"Sonic.exe joined the game"* and fake death messages.

**Games** (each ends with a reward or a hunt)
- *Run*: you get a 10-second head start before the hunt.
- *Don't turn around*: turn and he punishes you.
- *Hide and seek*: he teleports around searching. Stay out of his line of
  sight for a minute and you win some "rings".
- *Tag*: hit him before time runs out.

**Hunts.** He sprints after you with a boss bar, red fog, darkness pulses, your
heartbeat and chase music. His powers:
- **Blink**: teleports behind you (*"Behind you."*).
- **Spin dash**: curls into a ball and launches at you.
- **Tentacles**: lashes out with them, or makes them burst out of the ground
  around you.
- **Grab**: lifts you and throws you.
- **Levitation**, Lord X style: if you pillar up to escape, he floats up to you.
- **Rage** at half health: *"I AM GOD"*, permanent tentacle form, faster and
  stronger.

Kill him (300 HP) and he's banished for 10–20 minutes. Then he comes back.

**His world (the rift).** Roughly every 20 minutes (you can change this) a rift
tears open near you and pulls you toward it. Step in and you fall into his
world, a real dimension of its own with endless generated terrain:
- an orange sky over a jagged black dead forest;
- red sand dunes, dead grass, blood, and black rock spikes;
- dead palm trees with impaled corpses, and eye-flowers that turn to watch
  you and blink;
- corpses, totems, and a blood altar near where you land.

He hunts you there. To get out, find the TV full of static and touch it, or
survive until he lets you go. If you die there, you respawn at home and he
asks *"Want to try again?"*. Log out inside and you're put back where you
came from on rejoin.

## Xoniezer

> A boy bought a Sega disc nobody else wanted. He hated everyone. One night
> he drank a bottle of poison, and something from the void merged with what
> was left of his soul. The disc still works.

Put **Xoniezer's Disc** into a Small TV. The screen tears, his lore scrolls
through chat, and he climbs out with strings in his hands: *"I AM
XONIEZER."* If Sonic.exe is already loose, Xoniezer makes it clear who was in
control all along.

He has 600 HP. He's a maniac, but a tactical one:
- **Hides in plain sight.** He waits on top of trees or behind them, floating
  with his arms crossed. Look at him and he stares back and points. Look away
  and he's closer.
- **Hunts with a plan.** He cuts you off when you sprint, flanks you from your
  blind side, and hits and runs. Pillar up and he floats up to you. Shoot him
  and he's often already behind you.
- **Pulls the strings.** He freezes you in place, locks your camera, and drags
  you to him.
- **Other powers.** Lunges, tentacles out of the ground, decoys of himself,
  and he speaks in chat with *your* name.
- **Makes Sonic.exe his puppet.** He sends Sonic.exe after you: *"Go, my
  puppet."*
- **Follows you everywhere.** Into the Nether, the End, and both EXE worlds:
  *"There is no dimension I can't reach."*
- **Second form at half health.** He spasms and goes taller (Enderman height),
  grows tentacles, gets faster and hits harder.

Kill him and he's banished for 20–30 minutes.

**His kingdom.** His gateway is a gory mouth of flesh and teeth with an eye
inside. Step in and you're in his dimension:
- a strict gray sky with a huge bloodshot eye in place of the sun;
- endless generated dead land of podzol, mud, gravel and soul soil, with
  black rock spikes;
- very tall dead palm and dead-wood trees, some with bodies hanging from
  them;
- two-block eye-flowers that turn to follow you;
- cobwebs, skulls and blood.

North of where you land stands his **castle**:
- deepslate walls and towers with spires, and a barred gate;
- cages with bones, chains and soul lanterns, and bodies hanging from the
  ceiling;
- a red carpet to a crying-obsidian throne.

![Inside his castle](docs/xoniezer_castle.png)

The only way out is the TV on his throne. He'll be waiting.

## EXE Config Wheel

Use the wheel to open its menu:

- **Settings**:
  - haunting on/off;
  - how often he acts (1–5);
  - brutality (1–5);
  - rift interval in minutes (0 = never);
  - chat messages, questions, jump scares, tentacles, world manipulation,
    inventory pranks, music, and fake messages, each switchable.
- **Open a rift to his world** / **Open Xoniezer's gateway**.
- **Sonic.exe hunts me now** / **Xoniezer hunts me now**.
- **Banish them (30 min)**.
- **End the curse**: they both leave, and the cartridge and disc come back to
  you.

Settings also has a switch to turn Xoniezer off.

Testing commands (cheats on):

```
/scriptevent sonicexe:event hunt
/scriptevent sonicexe:event x_hunt
/scriptevent sonicexe:event rift
/scriptevent sonicexe:event xrift
/scriptevent sonicexe:event list
/scriptevent sonicexe:reset
```

The first runs any event by name:
- Sonic.exe's events: `hunt`, `watch`, `chat` and the rest;
- Xoniezer's events: `x_hunt`, `x_lurk`, `x_strings`, `x_puppet`,
  `x_tentacles`, `x_eye`, `x_mimic`, `x_chat`, `x_whisper`;
- `rift` and `xrift` open the two worlds.

`list` (any unknown name) prints every event name. `sonicexe:reset` puts
both of them back to sleep.

## About the art, music and voice

Everything except the main laugh was made for this add-on in code:
- the 60+ cube Sonic.exe model with the hollow black eyes and toothless
  grin;
- the Xoniezer model: Sonic.exe's head repainted with white pinpoint pupils
  and painted-on sharp teeth, flowing ink-tipped quills, and a second form;
- every prop and texture, in a vanilla Minecraft style;
- the eight music tracks:
  - for Sonic.exe: the haunt ambience, his world's broken lament, the chase,
    the TV jingle and the game-over sting;
  - for Xoniezer: his kingdom, his chase and his disc. All original compositions,
  detuned, bit-crushed, tape-warped and distorted. None of the games' music
  is sampled or transcribed.

The voice is synthesized speech pitched down into layered demonic octaves with
growl, distortion and reverse-reverb swells.

The main laugh is your own recording, `assets/exe_main_laugh.mp3`. Xoniezer's
laugh is that recording twisted deeper and glitched, layered with a
synthesized maniac laugh. His own songs can replace the placeholder tracks
later.

## Building

```bash
python3 tools/build_addon.py --regen --audio
```

What it needs:
- Python 3 with Pillow, numpy and scipy;
- ffmpeg with libvorbis;
- for `--audio`, also espeak-ng and the mbrola-us2 voice.

What the flags do:
- `--regen` rebuilds the models, textures and JSON definitions.
- `--audio` re-synthesizes every sound.
- With no flags, it only validates and zips.

Every build:
- validates all JSON;
- syntax-checks the scripts;
- runs `tools/check_refs.py`, which cross-checks every sound, voice line,
  animation, geometry, texture, fog and particle reference.

## Files

```
packs/SonicEXE_BP/scripts/
  main.js       wiring: loops and game events
  director.js   the haunting: picks what he does to each player, and when
  exe.js        Sonic.exe: watch / hunt / hide-and-seek / tag, powers, illusions, tentacles
  xoniezer.js   Xoniezer: tactical AI, strings, second form, follows you through dimensions
  rift.js       both worlds as custom dimensions: terrain generation, castle, altar, rifts in and out
  tv.js         Small TV + cartridge and disc summoning ceremonies
  ui.js         EXE Config Wheel
  lines.js      what he says and asks
  store.js      settings and saved state
tools/          generators for models, props, animations, definitions and audio; build and checks
assets/         the supplied main laugh
```

## Notes

- Both worlds are their own dimensions (`sonicexe:exe_world` and
  `sonicexe:xoniezer_world`). Their terrain is generated by the script,
  chunk by chunk around each player, from vanilla blocks.
- On arrival you hang in the air for a moment while the land under you
  generates. Xoniezer's castle builds itself the first time anyone enters his
  world.
- Torches he removes drop as items. He never destroys anything else in your
  builds. Signs and blood he places can be broken normally.
- Fan-made and unofficial. Not affiliated with or endorsed by SEGA, Mojang or
  Microsoft.
