# Sonic.exe Horror — Minecraft Bedrock Add-on (v2)

A fan-made horror add-on for Minecraft **Bedrock Edition** (Windows, Android,
iOS, consoles). You start the world with a strange cartridge. Craft a little TV,
put the cartridge in, and he crawls out. After that he is everywhere: he
watches you, talks to you in chat, asks you questions, plays games with you,
messes with your world, hunts you, and drags you into his world under an orange
sky.

![Sonic.exe](docs/preview.png)

![His world](docs/rift.png)

**Download:** [`dist/SonicEXE.mcaddon`](dist/SonicEXE.mcaddon)

## Install

1. Open `SonicEXE.mcaddon` on the device that runs Minecraft. Both packs import
   automatically. On mobile, use "Open with → Minecraft".
2. In your world's settings, activate **Sonic.exe Horror [Behavior]** under
   Behavior Packs. The resource pack is added with it.
3. No experimental toggles are needed. The add-on needs Minecraft **1.21.50 or
   newer**.
4. Play on Easy, Normal or Hard. On Peaceful the game deletes hostile mobs, so
   he can still talk and haunt you but he can't hunt you.

## Getting started

1. When you first join, you get a **Cursed Cartridge** and the **EXE Config
   Wheel**.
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
tears open near you and pulls you toward it. Step in and you wake up in his
world:
- an orange sky over a jagged black dead forest;
- dead palm trees with impaled corpses, and eye-flowers that turn to watch
  you and blink;
- corpses, blood, a blood altar and black spikes.

He hunts you there. To get out, find the TV full of static and touch it, or
survive until he lets you go. If you die there, you respawn at home and he
asks *"Want to try again?"*. Log out inside and you're put back where you
came from on rejoin.

## EXE Config Wheel

Use the wheel to open its menu:

- **Settings**:
  - haunting on/off;
  - how often he acts (1–5);
  - brutality (1–5);
  - rift interval in minutes (0 = never);
  - chat messages, questions, jump scares, tentacles, world manipulation,
    inventory pranks, music, and fake messages, each switchable.
- **Open a rift now** / **Make him hunt me now**.
- **Banish him (30 min)**.
- **End the curse**: he leaves, and the cartridge comes back to you.

Testing commands (cheats on):

```
/scriptevent sonicexe:event hunt
/scriptevent sonicexe:event rift
/scriptevent sonicexe:event list
/scriptevent sonicexe:reset
```

The first runs any event by name. `list` (any unknown name) prints every event
name. `sonicexe:reset` puts him back to sleep.

## About the art, music and voice

Everything except the main laugh was made for this add-on in code:
- the 60+ cube Sonic.exe model with the hollow black eyes and toothless
  grin;
- every prop and texture, in a vanilla Minecraft style;
- the five music tracks: the haunt ambience, his world's broken lament, the
  chase, the TV jingle and the game-over sting. All original compositions,
  detuned, bit-crushed, tape-warped and distorted. None of the games' music
  is sampled or transcribed.

The voice is synthesized speech pitched down into layered demonic octaves with
growl, distortion and reverse-reverb swells.

The main laugh is your own recording, `assets/exe_main_laugh.mp3`.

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
  rift.js       builds his world, rifts in and out, safety returns
  tv.js         Small TV + cartridge summoning ceremony
  ui.js         EXE Config Wheel
  lines.js      what he says and asks
  store.js      settings and saved state
tools/          generators for models, props, animations, definitions and audio; build and checks
assets/         the supplied main laugh
```

## Notes

- His world is built far away in the Overworld, around x=300000, z=300000, at
  y=250, the first time someone enters a rift. Building takes a few seconds
  behind a black screen.
- Torches he removes drop as items. He never destroys anything else in your
  builds. Signs and blood he places can be broken normally.
- Fan-made and unofficial. Not affiliated with or endorsed by SEGA, Mojang or
  Microsoft.
