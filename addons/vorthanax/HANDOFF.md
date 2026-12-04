# Vorthanax, the Ender Hydra: project handoff

A Minecraft Bedrock add-on: a 3-headed Ender Dragon hydra kaiju boss (black scales, red
wings, purple Ender eyes). It has a 3-stage survival boss fight, a cinematic intro and
death scene, 22 hitboxes that follow the body, Void Crystals in stage 2 and a Hydra
armor set. It works with no experimental toggles.

## Status (v1.0.0, shipped)
- `final/Vorthanax_Ender_Hydra.mcaddon` is the delivered add-on (BP + RP).
- Script API: `@minecraft/server` **2.4.0** (stable). `min_engine_version` [1, 21, 130].
- Namespace: `vorthanax:`. Entities: `ender_hydra`, `hitbox`, `void_crystal`, `corpse`.
  Items: `abyssal_egg`, `hydra_scale`, `hydra_helmet`, `hydra_chestplate`,
  `hydra_leggings`, `hydra_boots`.
- Summon in survival: craft the Abyssal Hydra Egg (Dragon Egg + Nether Star + Blaze Rod,
  shapeless) and use it on the ground under open sky. The creative spawn egg plays the same intro.
- The pack manifests use fixed UUIDs (see `build/gen_pack.py`), so rebuilt versions
  replace the old one. Bump `VERSION` there for updates.

## Open question from the user
They originally asked for a **kaiju version** and a **boss-fight version**. v1 is a single
entity that does both: it fights players and automatically targets other kaiju add-on mobs
(godzilla, ghidorah, kong...). It deals 3x damage to them and takes half damage from them.
The proposed split:
- Kaiju spawn egg: much more HP and damage, targets kaiju first, no cutscene.
- Boss version: the current one (intro, 3 stages, loot).
It isn't built yet; this is awaiting the user's answer.

## User's standing rules for their Bedrock add-ons
- Must work with **no experimental toggles** (Beta APIs included), first try.
- Run every check before delivering. Always send the .mcaddon plus preview pictures.
- Every custom **dimension** must get its own distinct sky color (this add-on has none).
- No body parts clipping through each other (wings through the body, etc.).

## Layout
- `build/`: everything is generated from Python.
  - `hydra_model.py`: the model (bones and cubes). `geo.py`: Bedrock geometry toolkit
    (box UV packing, export, Blockbench-convention posing).
  - `paint.py`: procedural textures (stage 1/2/3). `gen_assets.py`: crystal model, armor
    models and texture, particle atlas, 16x16 item icons.
  - `anims.py`: all animations (python dicts mirroring the Bedrock animation JSON).
    `molang.py`: a small molang evaluator used for previews and the baked hitbox poses.
  - `gen_pack.py`: **builds the whole add-on** into `out/` (BP + RP JSON, textures,
    particles, sounds, lang, manifests, and `scripts/pose_data.js` = baked hitbox anchors).
  - `validate.py`: checks every JSON against the Blockception Bedrock schemas, plus
    cross-references (bones, animations, textures, particles, sounds, events). The only
    expected flag is `minecraft:pushable`: the schema is newest-format only, and the
    component is valid for entity format 1.21.100.
  - `clipcheck.py` / `fullcheck.py`: self-intersection test across every animation.
  - `render.py`, `scene.py`, `fx.py`, `stills.py`, `make_video.py`, `make_cards.py`,
    `make_audio.py`: preview renderer (moderngl/EGL) for the pictures and video.
- `pack_src/scripts/main.js`: **the boss AI** (hand-written). `gen_pack.py` copies it into the BP.
- `sim/`: headless Node simulation. `node_modules/@minecraft/server/index.js` is a mock
  of the API. `run_sim.mjs` / `run_sim_long.mjs` run full fights; `run_edge.mjs` covers
  the spawn egg, cutscene skip, kaiju rival, reload and orphan cleanup. All passed with 0 errors.
- `typecheck/`: `tsconfig.json` + `globals.d.ts`. Run `npm i @minecraft/server@2.4.0 typescript@5`
  there, copy the BP scripts into `typecheck/src/`, then run `npx tsc -p .` (it passed with 0 errors).
- `out/`: the generated packs. `final/`: the delivered .mcaddon and preview pictures.

## Rebuild + verify
Paths in the scripts are absolute (`/home/claude/hydra/...`, `/home/claude/schemas`,
`/home/claude/vanilla`, `/home/claude/jl.py`). Unzip to `/home/claude/` or edit the paths.
1. `pip install numpy pillow moderngl jsonschema referencing opencv-python`
2. Schemas: `git clone --depth 1 https://github.com/Blockception/Minecraft-bedrock-json-schemas.git /home/claude/schemas`
3. Vanilla samples (only used for sound-path checks): sparse clone of `Mojang/bedrock-samples` to `/home/claude/vanilla`
4. `cd build && python3 gen_pack.py && python3 validate.py`
5. Type check (see above), then `cd sim && node run_sim_long.mjs && node run_edge.mjs`
6. Zip `out/Vorthanax_BP` + `out/Vorthanax_RP` into the .mcaddon.

## Key design numbers
- Model is rendered at scale 3.0 (`scripts.scale` in the client entity). The collision box
  stays 5x5; the hit area comes from the 22 `vorthanax:hitbox` part entities, teleported each
  tick to the anchors baked in `pose_data.js` and forwarding damage to the boss.
  Damage multipliers: heads 1.5, necks 1.15, wings 0.75, legs 0.85.
- HP 1500. Stage 2 at 66% (spawns 4 healing Void Crystals); stage 3 at 33%.
- Client animation is driven by the synced int properties `vorthanax:mode` (0 fly, 1 hover,
  2 ground, 3 walk, 4 dive), `vorthanax:action` (0 none, 1 roar, 2-4 breath l/c/r,
  5 tri-beam, 6 bite, 7 tail, 8 stomp, 9 spit, 10 phase roar) and `vorthanax:phase` (0-3,
  which also selects the texture).
