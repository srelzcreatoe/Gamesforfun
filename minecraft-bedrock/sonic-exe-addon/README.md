# Sonic.exe Horror — Minecraft Bedrock Add-on

A fan-made horror mob for Minecraft **Bedrock Edition** (Windows, Android, iOS,
consoles). He stalks you through the forest at night, gets closer every time
you look away, and once he finds you, he doesn't stop running.

![Sonic.exe preview](docs/preview.png)

**Download:** [`dist/SonicEXE.mcaddon`](dist/SonicEXE.mcaddon)

## Install

1. Open `SonicEXE.mcaddon` on the device that runs Minecraft. It imports both
   packs automatically. On mobile, use "Open with → Minecraft".
2. Create or edit a world. Under **Behavior Packs**, activate
   **Sonic.exe Horror [Behavior]**. The resource pack is added with it; if it
   isn't, activate **Sonic.exe Horror [Resources]** under **Resource Packs**.
3. No experimental toggles are needed. The script uses only the stable
   `@minecraft/server` 1.16.0 API, so it needs Minecraft **1.21.50 or newer**.

## How to meet him

| Way | Details |
|---|---|
| Natural spawn | Rare, at night (light level 7 or lower), in forest, birch forest, dark forest and taiga biomes. At most one per area. Not in Peaceful. |
| Spawn egg | Creative inventory → "Spawn Sonic.exe" (blue egg with red spots). |
| **Cursed Cartridge** | Craft it, then use it (right-click / hold use) to summon him behind you. Recipe below. |

Cursed Cartridge recipe (crafting table):

```
 .  R  .        R = Redstone Dust
 G  P  G        G = Gold Ingot
 .  R  .        P = Ender Pearl
```

## What he does

**Stalk phase.** He stands perfectly still and stares at you with his head
tilted. When you're not looking, he teleports closer, always somewhere behind
you. If you stare at him for about two seconds, he glitches out in a burst of
red-and-black static and reappears closer. After a few of these, or if you get
within 5 blocks, or after about 75 seconds:

**Jump scare.** He appears right in front of you: *FOUND YOU*, a scream, a red
screen flash and darkness.

**Chase phase.**
- He sprints at you in a forward-leaning run, with a boss bar and a darkened sky.
- His hits deal 3.5 hearts plus Wither.
- He opens doors.
- Red fog closes in and darkness pulses while he's near you.
- You hear your heartbeat, faster when he's close.
- He randomly blinks behind you (*BEHIND YOU*) and taunts you on the action bar.
- If you outrun him past 40 blocks, he just appears behind you again.
- Hitting him has a chance to make him dodge and teleport behind you (*TOO SLOW*).

**Rage phase (under 50% health).** *I AM GOD*: thunder, a red flash, and he
gets faster (0.42 speed), hits harder (5.5 hearts) and blinks more often.

**Defeat.** 160 HP (80 hearts), 75% knockback resistance, and immune to fire,
fall damage and drowning. He drops 12–28 gold nuggets ("rings"), 2–6
redstone, 60 XP, and has a 35% chance of dropping a Cursed Cartridge, so you
can call him back.

## Files

```
packs/SonicEXE_BP/            behavior pack
  entities/sonic_exe.json       stats, states (stalk/chase/rage), AI goals
  scripts/main.js               stalking, teleports, jump scares, fog, taunts, cartridge
  spawn_rules/sonic_exe.json    natural spawning
  items/, recipes/, loot_tables/
packs/SonicEXE_RP/            resource pack
  models/entity/sonic_exe.geo.json      60-cube model (generated)
  textures/entity/sonic_exe.png         texture (generated; glowing pupils)
  animations/, animation_controllers/   idle, creepy walk, sprint, claw attack, head twitch
  fogs/chase_fog.json, particles/glitch_burst.json, sounds.json
tools/build_model.py          generates the model, texture and item icon
tools/build_addon.py          validates the packs and builds dist/SonicEXE.mcaddon
```

## Editing and rebuilding

The model and texture come from code. The face is drawn as pixel maps
(`SKULL_FRONT`, `MUZZLE_FRONT`) and the body parts are defined as cubes in
`tools/build_model.py`. After changing anything:

```bash
python3 tools/build_addon.py --regen
```

This needs Python 3 and Pillow (`pip install pillow`). Drop `--regen` if you
only changed hand-written JSON or the script.

Easy tweaks:

- **Pacing:** the stalk timing (`nextMove`, the `b.moves >= 5` trigger) and the
  blink cooldowns are in `scripts/main.js`.
- **Stats:** health, speed and damage are in `entities/sonic_exe.json`.
- **Spawn rarity:** `minecraft:weight` in `spawn_rules/sonic_exe.json`.

## Notes

- His pupils glow in the dark: the texture uses partial alpha with the
  `entity_emissive_alpha` material.
- The sound effects reuse vanilla Minecraft sounds (enderman, warden
  heartbeat, witch laugh at low pitch, wither), so the pack ships no audio.
- The red screen flash uses `/camera … fade`. On versions without that
  command, the flash is skipped and everything else still works.
- Fan-made and unofficial. Not affiliated with or endorsed by SEGA, Mojang or
  Microsoft. All textures, models and code in this add-on were made from
  scratch for it.
