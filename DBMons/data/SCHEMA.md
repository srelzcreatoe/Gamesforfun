# DBMon data schema

All gameplay data lives in this folder as JSON. The generator (`tools/`) turns it into
Minecraft Bedrock behavior/resource packs, and the scripts read a compiled copy at runtime.
Everything is ORIGINAL: no names, designs, or text from Pokémon, Digimon, Temtem, Cubimo,
Craftymon, Palworld or any other franchise.

Stat keys: `hp`, `atk` (Attack), `def` (Defense), `sat` (Arcana = special attack),
`sdf` (Ward = special defense), `spd` (Speed).

Types (16, see `types.json`): `beast flame aqua leaf volt frost terra gale brawl toxic metal shade lumen spirit swarm wyrm`.

Abilities: keys of `abilities.json`.

---------------------------------------------------------------------------------------------
## species.json

A JSON array of 200-255 objects (the species glyph page holds 256), ordered by `id` 1..n.
Ids 201+ are the extra starter lines and legends made by `tools/data/new-species.mjs` (idempotent).

```jsonc
{
  "id": 1,                       // 1..n, unique, sequential
  "key": "cindercub",            // unique snake_case, a-z and _ only, = lowercase name w/o spaces
  "name": "Cindercub",           // display name, 3-12 chars, letters only (one optional space ok)
  "types": ["flame"],            // 1 or 2 types
  "stats": { "hp": 45, "atk": 55, "def": 40, "sat": 50, "sdf": 40, "spd": 60 },
  "abilities": ["blaze_heart", "ember_coat"],   // 1-2 keys from abilities.json
  "evolves": [ { "to": "cinderhound", "level": 16 } ],
  //   evolution methods (exactly one of): "level": n | "item": "<type>_crystal" | "friendship": true
  //   items available: beast_crystal flame_crystal aqua_crystal leaf_crystal volt_crystal frost_crystal
  //   terra_crystal gale_crystal brawl_crystal toxic_crystal metal_crystal shade_crystal lumen_crystal
  //   spirit_crystal swarm_crystal wyrm_crystal. Empty array = does not evolve.
  "stage": 1,                    // 1, 2 or 3 position in its family
  "family": "cindercub",         // key of the stage-1 member of this line
  "catchRate": 45,               // 3 (legendary) .. 255 (very easy)
  "xp": 62,                      // base XP yield: ~45-70 stage1, ~120-160 stage2, ~220-270 stage3/singles, 300+ legend
  "growth": "medium",            // fast | medium | slow
  "rarity": "starter",           // starter | common | uncommon | rare | very_rare | legendary | mythic
  "story": true,                 // optional: only met in the story (never wild or on trainer teams); habitats may be []
  "habitats": ["plains", "forest"],
  //   plains forest jungle taiga snow mountain desert badlands savanna swamp beach ocean river cave
  //   mushroom cherry nether end
  "time": "any",                 // any | day | night
  "levels": [3, 12],             // wild level range
  "height": 0.7,                 // in-game height in BLOCKS (0.3 .. 4.0). Stage 1 ~0.4-0.9, final stages 1.2-3.
  "weight": 9.5,                 // kg, flavor only
  "move": "walk",                // walk | fly | hover | swim | amphibious
  "ride": "none",                // none | land | swim | fly  (only big final stages / legends)
  "dex": "One or two sentences of original flavor text.",
  "look": { ... see below ... },
  // optional:
  "signature": "halo_hammer",    // signature move key (moves.json entry with "sig": this species' key)
  "mega": {                      // Mega / Shadow form, unlocked in battle with a Mega Ring (once per battle)
    "name": "Mega Haloback",     // max 20 chars
    "form": "mega",              // "mega" | "shadow" (Shadow Surge: darker cutscene and particles)
    "stats": { ... },            // base stats of the form, each >= the normal form's
    "scale": 1.15,               // model height multiplier of the form
    "look": { ... }              // merged over the normal look (colors merged over its colors)
  }
}
```

Signature moves are learned only by their owner: when it evolves into its final form (the level of
that evolution), or at Lv 40 for single-stage legends. A Mega form lasts until the battle ends.

### look

The 3D model and texture are generated procedurally from this description, so pick values
that read well together. Models are blocky (Minecraft style) but cute/cool, with big animated eyes.

```jsonc
"look": {
  "plan": "quad",        // quad | biped | bird | serpent | fish | blob | insect | dragon | floater | golem |
                         // humanoid | ape
  "build": "normal",     // slim | normal | chunky
  "head": "big",         // small | normal | big   (babies/cute = big, imposing finals = normal/small)
  "colors": {            // all "#rrggbb"
    "primary":   "#e8743b",   // main body
    "secondary": "#ffe3b0",   // belly / muzzle / lighter areas
    "accent":    "#ffd23f",   // horns, crests, tail tips, glowing bits
    "detail":    "#3a2418",   // paws, claws, mouth, outlines of markings (usually dark)
    "eye":       "#2b6cff"    // iris colour
  },
  "shiny": { "primary": "#...", "secondary": "#...", "accent": "#..." },   // alternate shiny palette
  "pattern": "belly",    // plain | belly | stripes | spots | mask | socks | gradient | split | bands
  "eyes": "cute",        // round | cute | fierce | sleepy | bead | visor | compound
  "mouth": "smile",      // smile | fang | neutral | open | w | beak | tusks | mandibles
  "cheeks": false,       // blush marks
  "ears": "pointed",     // none | pointed | round | long | floppy | fin | tuft
  "head_extra": "none",  // none | horn | twin_horns | antlers | crest | leaf_sprout | flame_tuft | crystal |
                         // antennae | crown | mohawk | shell_cap | flower | halo
  "tail": "flame",       // none | short | long | bushy | flame | leaf | fin | club | spiky | feather | curly |
                         // bolt | stinger
  "back": "none",        // none | spikes | shell | leaves | wings_small | wings_big | flame_mane | crystals |
                         // fins | mane | plates | cloud
  "arms": "normal",      // normal | big | claws | blades | fins | leafy  (used by biped / golem / insect)
  "glow": "tail",        // none | tail | head | back | eyes | spots | body   (emissive/glowing parts)
  "aura": "embers",      // none | embers | bubbles | leaves | sparks | snow | dust | wind | shadow | sparkle |
                         // spores | wisps   (ambient particles)
  // optional fine-tuning:
  "snout": "long",       // none | short | long | flat   (default from plan / maturity)
  "legs": "long",        // long | stubby | normal | digi
  "neck": 1,             // neck length multiplier (quads)
  "headScale": 0.9,      // overrides the head-size rule
  "dome": 1,             // 0-2 stepped caps on top of the head for a rounder skull
  "wings": "crystal",    // dragon wing style: bat | great | stub | tattered | bone | flame | magma | feather |
                         //   seraph | crystal | ice | blade | cloud | leaf | insect   (default from the types)
  "wingScale": 1.6,      // dragon wing size (default: 1.25 first stages, 1.6 middle, 1.9 final forms)
  "prop": { "leg": 1.1, "snout": 1.2 },  // proportion factors (0.6-1.6) over the species' seeded profile:
                         //   leg limbW bw bh bl hw hh hd arm neck snout ear tail
                         //   (every species already gets its own seeded proportions; final forms are taller
                         //   and leaner, first stages compact - see proportions() in tools/model/plans.mjs)
  "extras": ["mane", "halo_big"],  // signature add-ons, see tools/model/extras.mjs EXTRAS:
  //   mane ruff cheek_tufts shoulder_spikes chest_gem gauntlets hair_curls tusks_big sprout halo_big
  //   knuckle_rocks scarf belt plasma_mane crown_spikes cape orbs whiskers horn_nose back_ridge
  //   shoulder_pads brow_horns chest_tuft wrist_blades fur_skirt
  //   colour keys for extras: maneColor tuftColor haloColor curlColor curlOutline ruffColor beltColor
  //   scarfColor capeColor orbColor gauntletColor rockColor (values: primary|secondary|accent|detail)
}
```

Plan notes:
- `quad` four-legged (canines, felines, deer, bears, lizards). `biped` upright two-legged with arms.
- `bird` has wings built in (flies). `dragon` = big quadruped with built-in wings and long neck.
- `serpent` long segmented body (snakes, eels, sea-dragons). `fish` swims, fins built in.
- `blob` round body, tiny feet, very cute (slimes, seeds, puffs). `floater` hovers, no legs (ghosts,
  jellyfish, wisps, balloons). `insect` six legs, segmented. `golem` chunky biped with big arms (rock/metal).
- Evolution lines should look related: same palette family, the same signature features, growing larger,
  cooler and more detailed (e.g. stage 1 `head:"big"` + `tail:"short"`, stage 3 `head:"normal"`, adds horns/back).

---------------------------------------------------------------------------------------------
## moves.json

A JSON array of move objects.

```jsonc
{
  "key": "ember_nip",          // unique snake_case
  "name": "Ember Nip",         // display name, max 16 chars
  "type": "flame",
  "cat": "physical",           // physical | special | status
  "power": 40,                 // 0 for status moves
  "acc": 100,                  // 1..100, or 0 = never misses
  "pp": 25,
  "prio": 0,                   // -3..+3 (quick attacks +1, protect-style +3)
  "tier": 1,                   // 1..5 learn tier (1 = learned at low level, 5 = signature/ultimate)
  "contact": true,             // physical touch moves
  "effects": [ { "e": "burn", "chance": 10 } ],
  "fx": "bite",                // animation/particle style, see list below
  "desc": "Short original description.",
  "sig": "haloback",           // optional: signature move of this species (excluded from other learnsets)
  "cine": "halo_hammer"        // optional: cinematic sequence key (signature moves)
}
```

Effects (array, may be empty):
- `{"e":"burn"|"poison"|"toxic"|"paralyze"|"sleep"|"freeze"|"confuse"|"flinch", "chance": 1-100}` (targets foe)
- `{"e":"stat", "target":"self"|"foe", "stats": {"atk":1, "def":-1, ...}, "chance": 1-100}`
  stat keys here may also include `acc` and `eva`; stages -3..+3
- `{"e":"heal", "ratio": 0.5}`  heal the user by ratio of max HP (status moves)
- `{"e":"drain", "ratio": 0.5}`  heal by ratio of damage dealt
- `{"e":"recoil", "ratio": 0.33}` user takes ratio of damage dealt
- `{"e":"multi", "min": 2, "max": 5}` hits multiple times
- `{"e":"crit"}` high critical-hit ratio
- `{"e":"protect"}` shields the user this turn (use prio 3)
- `{"e":"fixed", "damage": "level"}` deals damage equal to user level
- `{"e":"rest"}` user sleeps 2 turns and fully heals
- `{"e":"cure"}` cures the user's status
- `{"e":"leech"}` seeds the foe: it loses 1/8 HP each turn and the user heals that much
- `{"e":"never_miss"}`

fx: `tackle bite slash punch kick projectile beam burst wave rain spikes aura orb breath quake storm heal
shield buff debuff song`
