// DBMon expansion: one starter line for every type (13 new lines; flame/aqua/leaf already exist),
// the two story legendaries, signature moves and Mega forms. Running this script appends the new
// species and moves to data/*.json and (re)writes the Mega/look overrides of the starter finals.
// Usage: node tools/data/new-species.mjs        (idempotent: replaces entries it created before)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SP = path.join(ROOT, 'data/species.json'), MV = path.join(ROOT, 'data/moves.json');
const species = JSON.parse(fs.readFileSync(SP, 'utf8'));
const moves = JSON.parse(fs.readFileSync(MV, 'utf8'));

const C = (primary, secondary, accent, detail, eye) => ({ primary, secondary, accent, detail, eye });
const BASE = { build: 'normal', head: 'normal', pattern: 'belly', eyes: 'round', mouth: 'smile', cheeks: false, ears: 'none', head_extra: 'none', tail: 'none', back: 'none', arms: 'normal', glow: 'none', aura: 'none' };
const STATS = ['hp', 'atk', 'def', 'sat', 'sdf', 'spd'];
/** Spread a base-stat total over a weight profile (integers, exact total). */
function stats(bst, w) {
  const sum = STATS.reduce((a, k) => a + w[k], 0);
  const out = Object.fromEntries(STATS.map((k) => [k, Math.round((bst * w[k]) / sum)]));
  out.hp += bst - STATS.reduce((a, k) => a + out[k], 0);
  return out;
}

// ------------------------------------------------------------------------------------------------
// Starter lines. Each: keys, names, types per stage, ability pair, habitats, stat profile, heights,
// weights, look per stage, dex texts, signature move (final stage) and Mega overrides.
const LINES = [
  {
    keys: ['monklet', 'tuskape', 'haloback'], names: ['Monklet', 'Tuskape', 'Haloback'],
    types: [['brawl', 'terra'], ['brawl', 'terra'], ['brawl', 'terra']], abilities: ['grit', 'rock_head'], habitats: ['mountain', 'jungle', 'taiga'],
    prof: { hp: 1.05, atk: 1.3, def: 1.1, sat: 0.6, sdf: 0.9, spd: 0.95 }, heights: [0.8, 1.4, 2.3], weights: [14, 96, 310],
    colors: [C('#8b9099', '#ead9c0', '#f28a35', '#2f2b30', '#e8a23a'), C('#dde1e6', '#8e949c', '#76c24a', '#3a3f47', '#e8a23a'), C('#f3f2ee', '#bdb6ad', '#ff8a1f', '#3b2f2a', '#ffb020')],
    shiny: [{ primary: '#b98a5a', secondary: '#f4e6cf', accent: '#5fd0ff' }, { primary: '#e9d3b0', secondary: '#9a7f60', accent: '#ff7aa8' }, { primary: '#2e2a33', secondary: '#77707c', accent: '#5ff0ff' }],
    looks: [
      { plan: 'biped', build: 'slim', eyes: 'round', mouth: 'fang', ears: 'round', tail: 'curly', arms: 'big', aura: 'dust', extras: ['cheek_tufts'], knuckles: 'secondary' },
      { plan: 'ape', pattern: 'mask', eyes: 'fierce', mouth: 'tusks', ears: 'round', arms: 'big', aura: 'dust', extras: ['sprout', 'tusks_big', 'cheek_tufts'] },
      { plan: 'ape', build: 'chunky', pattern: 'mask', eyes: 'fierce', mouth: 'fang', ears: 'round', arms: 'big', glow: 'head', aura: 'sparkle', extras: ['halo_big', 'hair_curls', 'knuckle_rocks'] },
    ],
    dex: [
      'Monklet trains on mountain ledges, punching pebbles into dust. It meditates for exactly three seconds before getting bored and climbing something.',
      'A sprout took root on Tuskape\'s head during a long meditation. It refuses to fight anyone who might step on it, and wins anyway.',
      'Haloback\'s halo appeared after it moved a landslide with its bare fists to save a village. Its curls glow orange when it is about to strike.',
    ],
    sig: { key: 'halo_hammer', name: 'Halo Hammer', type: 'brawl', cat: 'physical', power: 125, acc: 95, pp: 8, contact: true, effects: [{ e: 'flinch', chance: 20 }], fx: 'punch', desc: 'Leaps skyward, charges both fists with its halo and brings them down like a falling mountain. May cause flinching.' },
    mega: { name: 'Mega Haloback', bst: 100, look: { glow: 'body', aura: 'sparkle', extras: ['halo_big', 'hair_curls', 'knuckle_rocks', 'shoulder_spikes', 'orbs'], colors: { accent: '#ffcf3a', eye: '#ffe066' } }, w: { atk: 40, def: 25, spd: 15, sdf: 20 } },
  },
  {
    keys: ['snarlet', 'rushound', 'kingfang'], names: ['Snarlet', 'Rushound', 'Kingfang'],
    types: [['beast'], ['beast'], ['beast']], abilities: ['menace', 'adaptable'], habitats: ['plains', 'forest', 'taiga'],
    prof: { hp: 1, atk: 1.25, def: 0.9, sat: 0.7, sdf: 0.85, spd: 1.3 }, heights: [0.6, 1.1, 1.7], weights: [8, 38, 120],
    colors: [C('#8c6f58', '#efe0c8', '#d94f3a', '#2b221c', '#ffcf3a'), C('#7a604c', '#efe0c8', '#d94f3a', '#2b221c', '#ffcf3a'), C('#4f3f36', '#f3e6cf', '#d8432c', '#1c1512', '#ffd84a')],
    shiny: [{ primary: '#c9c4bd', secondary: '#fffaf0', accent: '#3a8cff' }, { primary: '#bab4ac', secondary: '#fffaf0', accent: '#3a8cff' }, { primary: '#aaa39a', secondary: '#fffaf0', accent: '#3a8cff' }],
    looks: [
      { plan: 'quad', build: 'slim', eyes: 'round', mouth: 'fang', ears: 'pointed', tail: 'bushy', aura: 'dust', extras: ['cheek_tufts'] },
      { plan: 'quad', build: 'slim', legs: 'long', eyes: 'fierce', mouth: 'fang', ears: 'pointed', tail: 'bushy', pattern: 'socks', aura: 'dust', extras: ['cheek_tufts', 'ruff'] },
      { plan: 'quad', build: 'chunky', legs: 'long', eyes: 'fierce', mouth: 'fang', ears: 'pointed', tail: 'bushy', pattern: 'socks', aura: 'wind', extras: ['mane', 'brow_horns', 'back_ridge'], maneColor: 'accent' },
    ],
    dex: [
      'Snarlet growls at everything bigger than itself, which is almost everything. Its bark is loud, its bite is louder.',
      'Rushound runs down prey across open plains for hours. Packs follow the one with the reddest neck fur.',
      'Kingfang\'s crown of bone grows a new spike for every rival it has humbled. A single howl makes whole forests go quiet.',
    ],
    sig: { key: 'alpha_rush', name: 'Alpha Rush', type: 'beast', cat: 'physical', power: 120, acc: 100, pp: 8, contact: true, effects: [{ e: 'crit' }, { e: 'stat', target: 'foe', stats: { atk: -1 }, chance: 30 }], fx: 'tackle', desc: 'A howling full-speed charge with a crown of afterimages. High critical-hit ratio; may lower the foe\'s Attack.' },
    mega: { name: 'Mega Kingfang', bst: 100, look: { glow: 'eyes', aura: 'wind', extras: ['mane', 'crown_spikes', 'back_ridge', 'brow_horns'] }, w: { atk: 35, spd: 30, def: 15, sdf: 20 } },
  },
  {
    keys: ['zippex', 'voltraptor', 'thundrex'], names: ['Zippex', 'Voltraptor', 'Thundrex'],
    types: [['volt'], ['volt', 'wyrm'], ['volt', 'wyrm']], abilities: ['storm_heart', 'static_coat'], habitats: ['savanna', 'jungle', 'badlands'],
    prof: { hp: 0.95, atk: 1.3, def: 0.95, sat: 0.95, sdf: 0.8, spd: 1.2 }, heights: [0.5, 1.4, 2.3], weights: [5, 55, 280],
    colors: [C('#2e3f5c', '#f4e7b8', '#ffd23f', '#141a26', '#5ff0ff'), C('#2b3a58', '#f4e7b8', '#ffd23f', '#131824', '#5ff0ff'), C('#273452', '#f6ebc4', '#ffd23f', '#11151f', '#5ff0ff')],
    shiny: [{ primary: '#5a2e4f', secondary: '#ffe1ef', accent: '#9dff5c' }, { primary: '#552b4b', secondary: '#ffe1ef', accent: '#9dff5c' }, { primary: '#4f2846', secondary: '#ffe1ef', accent: '#9dff5c' }],
    looks: [
      { plan: 'quad', build: 'slim', legs: 'stubby', eyes: 'round', mouth: 'smile', tail: 'bolt', pattern: 'stripes', head_extra: 'antennae', glow: 'tail', aura: 'sparks' },
      { plan: 'biped', build: 'slim', legs: 'digi', eyes: 'fierce', mouth: 'fang', tail: 'bolt', head_extra: 'crest', arms: 'claws', pattern: 'stripes', glow: 'tail', aura: 'sparks', extras: ['back_ridge'], snout: 'long' },
      { plan: 'biped', build: 'chunky', legs: 'digi', eyes: 'fierce', mouth: 'fang', tail: 'bolt', head_extra: 'crest', arms: 'claws', back: 'spikes', pattern: 'stripes', glow: 'back', aura: 'sparks', extras: ['brow_horns'], snout: 'long', head: 'small' },
    ],
    dex: [
      'Zippex licks batteries left behind by travelers. Its tail zigzags faster than the eye can follow when it is happy.',
      'Voltraptor hunts in short bursts, storing lightning in its tail between sprints. Its claws crackle when it is hungry.',
      'Thundrex\'s footsteps echo like thunder rolling across the savanna. The generator in its tail can light a town for a week.',
    ],
    sig: { key: 'dynamo_fang', name: 'Dynamo Fang', type: 'volt', cat: 'physical', power: 120, acc: 95, pp: 8, contact: true, effects: [{ e: 'paralyze', chance: 30 }], fx: 'bite', desc: 'Spins its tail generator to overload, then clamps down with jaws full of lightning. May paralyze.' },
    mega: { name: 'Mega Thundrex', bst: 100, look: { glow: 'body', aura: 'sparks', extras: ['brow_horns', 'plasma_mane', 'back_ridge'] }, w: { atk: 40, spd: 25, sat: 15, def: 20 } },
  },
  {
    keys: ['chillpip', 'penglace', 'glaciknight'], names: ['Chillpip', 'Penglace', 'Glaciknight'],
    types: [['frost'], ['frost'], ['frost', 'metal']], abilities: ['frost_heart', 'chill_coat'], habitats: ['snow', 'beach', 'ocean'],
    prof: { hp: 1, atk: 0.8, def: 1.05, sat: 1.3, sdf: 1.05, spd: 0.85 }, heights: [0.5, 1.1, 1.9], weights: [6, 32, 145],
    colors: [C('#2f4a6e', '#f2f6fb', '#7fe3ff', '#16202e', '#ffcf3a'), C('#2c456a', '#f2f6fb', '#7fe3ff', '#141d2b', '#ffcf3a'), C('#263c5e', '#f4f8fc', '#9ff0ff', '#111a27', '#ffd84a')],
    shiny: [{ primary: '#6a2f4a', secondary: '#fff0f6', accent: '#ffb3e6' }, { primary: '#652c47', secondary: '#fff0f6', accent: '#ffb3e6' }, { primary: '#5e2943', secondary: '#fff0f6', accent: '#ffb3e6' }],
    looks: [
      { plan: 'bird', build: 'chunky', eyes: 'round', mouth: 'beak', tail: 'short', aura: 'snow' },
      { plan: 'biped', eyes: 'fierce', mouth: 'beak', arms: 'fins', head_extra: 'crest', aura: 'snow', extras: ['scarf'], scarfColor: 'accent' },
      { plan: 'humanoid', build: 'normal', legs: 'normal', eyes: 'fierce', mouth: 'beak', arms: 'blades', head_extra: 'crest', glow: 'back', aura: 'snow', extras: ['cape', 'shoulder_pads'], armor: 'crystal', capeColor: 'primary' },
    ],
    dex: [
      'Chillpip slides on its belly across frozen lakes, honking with delight. It is very proud of its icy little crest.',
      'Penglace practices swordplay with icicles and scarf flourishes. It takes every snowball fight extremely seriously.',
      'Glaciknight wears armor of never-melting ice and wields frozen blades. It bows before every duel and dances as it fights.',
    ],
    sig: { key: 'glacier_waltz', name: 'Glacier Waltz', type: 'frost', cat: 'special', power: 115, acc: 95, pp: 8, contact: false, effects: [{ e: 'freeze', chance: 20 }], fx: 'storm', desc: 'A spinning dance that raises a ring of glacier blades around the foe and shatters them inward. May freeze.' },
    mega: { name: 'Mega Glaciknight', bst: 100, look: { glow: 'body', aura: 'snow', extras: ['cape', 'shoulder_pads', 'crown_spikes', 'orbs'] }, w: { sat: 40, def: 20, sdf: 25, spd: 15 } },
  },
  {
    keys: ['molekin', 'diggrind', 'tectodon'], names: ['Molekin', 'Diggrind', 'Tectodon'],
    types: [['terra'], ['terra'], ['terra', 'metal']], abilities: ['rock_head', 'grit'], habitats: ['cave', 'badlands', 'desert'],
    prof: { hp: 1.1, atk: 1.25, def: 1.3, sat: 0.6, sdf: 0.85, spd: 0.75 }, heights: [0.5, 1.2, 2.3], weights: [9, 70, 400],
    colors: [C('#7a5a43', '#e8d2b0', '#c9c2b8', '#2a1d15', '#3a2a20'), C('#715240', '#e8d2b0', '#c9c2b8', '#271b14', '#ffb347'), C('#6a4c3b', '#e3cba5', '#d6d0c6', '#231811', '#ffb347')],
    shiny: [{ primary: '#4b5a6e', secondary: '#dfe6ee', accent: '#ffcf3a' }, { primary: '#46546a', secondary: '#dfe6ee', accent: '#ffcf3a' }, { primary: '#424f63', secondary: '#dfe6ee', accent: '#ffcf3a' }],
    looks: [
      { plan: 'quad', build: 'chunky', legs: 'stubby', eyes: 'bead', mouth: 'smile', snout: 'long', tail: 'short', aura: 'dust', extras: ['whiskers'] },
      { plan: 'biped', build: 'chunky', eyes: 'fierce', mouth: 'neutral', snout: 'long', arms: 'claws', aura: 'dust', extras: ['horn_nose', 'whiskers'] },
      { plan: 'quad', build: 'chunky', legs: 'stubby', eyes: 'fierce', mouth: 'tusks', snout: 'long', back: 'plates', tail: 'spiky', glow: 'back', aura: 'dust', extras: ['horn_nose', 'brow_horns'] },
    ],
    dex: [
      'Molekin can tunnel under a field overnight, leaving neat little hills behind. It sneezes when it digs through clay.',
      'Diggrind spins its nose-drill to bore through bedrock. Miners leave it snacks in exchange for new tunnels.',
      'Tectodon\'s plates shift like the ground itself. When it slams its drill-horn down, faults open for miles.',
    ],
    sig: { key: 'tectonic_drill', name: 'Tectonic Drill', type: 'terra', cat: 'physical', power: 125, acc: 90, pp: 8, contact: true, effects: [{ e: 'crit' }], fx: 'quake', desc: 'Dives underground and erupts beneath the foe on a spinning drill of bedrock. High critical-hit ratio.' },
    mega: { name: 'Mega Tectodon', bst: 100, look: { glow: 'back', aura: 'dust', back: 'crystals', extras: ['horn_nose', 'brow_horns', 'crown_spikes'] }, w: { atk: 35, def: 35, sdf: 15, spd: 15 } },
  },
  {
    keys: ['gustling', 'galehawk', 'stormtalon'], names: ['Gustling', 'Galehawk', 'Stormtalon'],
    types: [['gale'], ['gale'], ['gale', 'volt']], abilities: ['wind_rider', 'keen_eye'], habitats: ['mountain', 'plains', 'savanna'],
    prof: { hp: 0.95, atk: 1.25, def: 0.85, sat: 0.9, sdf: 0.85, spd: 1.4 }, heights: [0.5, 1.1, 2.0], weights: [3, 22, 84],
    colors: [C('#6b4a3a', '#f3e9dc', '#ffb32e', '#2b1f19', '#ffcf3a'), C('#624334', '#f3e9dc', '#ffb32e', '#271c16', '#ffcf3a'), C('#2f3a52', '#eef2ff', '#ffd23a', '#141a26', '#7fe3ff')],
    shiny: [{ primary: '#2f5a8f', secondary: '#eef5ff', accent: '#ff8a5c' }, { primary: '#2b5486', secondary: '#eef5ff', accent: '#ff8a5c' }, { primary: '#274e7e', secondary: '#eef5ff', accent: '#ff8a5c' }],
    looks: [
      { plan: 'bird', eyes: 'round', mouth: 'beak', head_extra: 'crest', tail: 'feather', aura: 'wind' },
      { plan: 'bird', build: 'slim', eyes: 'fierce', mouth: 'beak', head_extra: 'crest', tail: 'feather', aura: 'wind', extras: ['ruff'] },
      { plan: 'bird', build: 'normal', legs: 'long', eyes: 'fierce', mouth: 'beak', head_extra: 'crest', tail: 'feather', glow: 'back', aura: 'sparks', extras: ['ruff', 'plasma_mane'], ruffColor: 'accent' },
    ],
    dex: [
      'Gustling flaps furiously on windy days, hoping to be blown somewhere exciting. It usually lands in a hedge.',
      'Galehawk rides thermals for hours without a single wingbeat, scanning the ground with eyes sharper than glass.',
      'Stormtalon nests above the clouds. When it dives, the air behind it splits with a thunderclap.',
    ],
    sig: { key: 'skyfall_talon', name: 'Skyfall Talon', type: 'gale', cat: 'physical', power: 120, acc: 95, pp: 8, contact: true, effects: [{ e: 'crit' }], fx: 'slash', desc: 'Climbs above the clouds and dives in a sonic boom, raking the foe with lightning-fast talons. High crit ratio.' },
    mega: { name: 'Mega Stormtalon', bst: 100, look: { glow: 'back', aura: 'wind', extras: ['ruff', 'crown_spikes', 'plasma_mane'] }, w: { atk: 35, spd: 35, def: 15, sdf: 15 } },
  },
  {
    keys: ['croaklet', 'venotoad', 'shinobog'], names: ['Croaklet', 'Venotoad', 'Shinobog'],
    types: [['toxic'], ['toxic', 'brawl'], ['toxic', 'brawl']], abilities: ['venom_coat', 'limber'], habitats: ['swamp', 'jungle', 'river'],
    prof: { hp: 0.95, atk: 1.2, def: 0.85, sat: 1, sdf: 0.85, spd: 1.35 }, heights: [0.5, 1.1, 1.8], weights: [4, 30, 68],
    colors: [C('#5c3d8f', '#d9f27a', '#ff4fa3', '#1e1430', '#ffd23f'), C('#563986', '#d9f27a', '#ff4fa3', '#1c122d', '#ffd23f'), C('#4f347c', '#dcf47e', '#ff4fa3', '#19102a', '#ffd84a')],
    shiny: [{ primary: '#2f7a5c', secondary: '#ffe9a8', accent: '#ffb02e' }, { primary: '#2c7356', secondary: '#ffe9a8', accent: '#ffb02e' }, { primary: '#296b50', secondary: '#ffe9a8', accent: '#ffb02e' }],
    looks: [
      { plan: 'quad', build: 'chunky', legs: 'stubby', eyes: 'round', mouth: 'smile', snout: 'flat', pattern: 'spots', aura: 'bubbles' },
      { plan: 'biped', build: 'chunky', eyes: 'sleepy', mouth: 'neutral', snout: 'flat', pattern: 'spots', aura: 'bubbles', extras: ['belt'], beltColor: 'accent' },
      { plan: 'humanoid', build: 'slim', eyes: 'fierce', mouth: 'neutral', snout: 'none', pattern: 'spots', glow: 'spots', aura: 'bubbles', extras: ['scarf', 'wrist_blades'], scarfColor: 'accent' },
    ],
    dex: [
      'Croaklet puffs up its throat to look tougher than it is. Its spots ooze a tingly slime that makes noses itch.',
      'Venotoad trains in silence at the bottom of murky ponds. Its sash shows the rank it earned in a swamp dojo.',
      'Shinobog moves without a ripple and strikes with venom-coated wrist blades. Its scarf is the last thing foes see.',
    ],
    sig: { key: 'venom_kata', name: 'Venom Kata', type: 'toxic', cat: 'physical', power: 115, acc: 100, pp: 8, contact: true, effects: [{ e: 'poison', chance: 40 }], fx: 'slash', desc: 'Vanishes in a puff of toxic mist and lands a flurry of blade strikes from every side. May poison.' },
    mega: { name: 'Mega Shinobog', bst: 100, look: { glow: 'spots', aura: 'bubbles', extras: ['scarf', 'wrist_blades', 'cape'], capeColor: 'accent' }, w: { atk: 35, spd: 35, sat: 10, def: 20 } },
  },
  {
    keys: ['armadink', 'shieldillo', 'paladillo'], names: ['Armadink', 'Shieldillo', 'Paladillo'],
    types: [['metal'], ['metal'], ['metal', 'lumen']], abilities: ['iron_will', 'shell_guard'], habitats: ['badlands', 'desert', 'cave'],
    prof: { hp: 1.15, atk: 1.1, def: 1.45, sat: 0.7, sdf: 1.1, spd: 0.6 }, heights: [0.5, 1.2, 2.0], weights: [12, 85, 260],
    colors: [C('#8f9aa8', '#e7d6b3', '#4fa3ff', '#262b33', '#4fa3ff'), C('#87929f', '#e7d6b3', '#4fa3ff', '#242930', '#4fa3ff'), C('#7f8a97', '#ead9b8', '#ffcf3a', '#21252c', '#4fa3ff')],
    shiny: [{ primary: '#c49a4a', secondary: '#fff1d0', accent: '#ff5f5f' }, { primary: '#bb9246', secondary: '#fff1d0', accent: '#ff5f5f' }, { primary: '#b18a42', secondary: '#fff1d0', accent: '#ff5f5f' }],
    looks: [
      { plan: 'quad', build: 'chunky', legs: 'stubby', eyes: 'round', mouth: 'smile', ears: 'round', snout: 'long', tail: 'short', back: 'shell', aura: 'sparkle' },
      { plan: 'biped', build: 'chunky', eyes: 'fierce', mouth: 'neutral', ears: 'round', snout: 'long', back: 'shell', aura: 'sparkle', extras: ['shoulder_pads'] },
      { plan: 'humanoid', build: 'chunky', legs: 'normal', eyes: 'fierce', mouth: 'neutral', ears: 'round', snout: 'short', back: 'shell', head_extra: 'crest', glow: 'back', aura: 'sparkle', extras: ['shoulder_pads', 'cape'], capeColor: 'accent' },
    ],
    dex: [
      'Armadink rolls into a tight steel ball when startled and bounces away. It rattles when it laughs.',
      'Shieldillo uses its back plate as a shield to protect smaller DBMon. It has never once been knocked over.',
      'Paladillo swore an oath to defend the weak. Its shell shines gold before it charges, and its cape never tears.',
    ],
    sig: { key: 'aegis_breaker', name: 'Aegis Breaker', type: 'metal', cat: 'physical', power: 120, acc: 100, pp: 8, contact: true, effects: [{ e: 'stat', target: 'self', stats: { def: 1 }, chance: 100 }], fx: 'shield', desc: 'Raises a radiant shield wall, then smashes through the foe with it. Raises the user\'s Defense.' },
    mega: { name: 'Mega Paladillo', bst: 100, look: { glow: 'body', aura: 'sparkle', extras: ['shoulder_pads', 'cape', 'crown_spikes', 'gauntlets'] }, w: { def: 35, atk: 30, sdf: 25, hp: 10 } },
  },
  {
    keys: ['shadekit', 'gloomfox', 'noctisune'], names: ['Shadekit', 'Gloomfox', 'Noctisune'],
    types: [['shade'], ['shade'], ['shade', 'spirit']], abilities: ['dread', 'insomniac'], habitats: ['forest', 'taiga', 'cherry'],
    prof: { hp: 0.9, atk: 0.85, def: 0.85, sat: 1.35, sdf: 1.05, spd: 1.3 }, heights: [0.5, 1.0, 1.7], weights: [5, 24, 62],
    colors: [C('#2c2440', '#9c8cff', '#ff4f6d', '#120e1c', '#ff4f6d'), C('#29213c', '#9c8cff', '#ff4f6d', '#110d1a', '#ff4f6d'), C('#251e37', '#a99cff', '#ff4f6d', '#0f0b17', '#ff6b85')],
    shiny: [{ primary: '#f1ece2', secondary: '#ffd28a', accent: '#5fb8ff' }, { primary: '#efe9de', secondary: '#ffd28a', accent: '#5fb8ff' }, { primary: '#ece5d9', secondary: '#ffd28a', accent: '#5fb8ff' }],
    looks: [
      { plan: 'quad', build: 'slim', eyes: 'round', mouth: 'smile', ears: 'pointed', tail: 'bushy', pattern: 'socks', aura: 'shadow' },
      { plan: 'quad', build: 'slim', legs: 'long', eyes: 'fierce', mouth: 'fang', ears: 'pointed', tail: 'bushy', pattern: 'socks', glow: 'tail', aura: 'shadow', extras: ['ruff'] },
      { plan: 'quad', build: 'slim', legs: 'long', eyes: 'fierce', mouth: 'fang', ears: 'long', tail: 'bushy', pattern: 'socks', glow: 'tail', aura: 'shadow', extras: ['ruff', 'halo_big'], haloColor: 'secondary' },
    ],
    dex: [
      'Shadekit hides in its own shadow and pounces on passing shoes. Its red eyes are the only part of it you can see at night.',
      'Gloomfox can slip between two shadows in a blink. Villagers leave lanterns out to keep it from borrowing their dreams.',
      'Noctisune wears a ring of eclipse light above its head. Where it walks, dusk arrives early and stays a little longer.',
    ],
    sig: { key: 'nightfall_veil', name: 'Nightfall Veil', type: 'shade', cat: 'special', power: 115, acc: 100, pp: 8, contact: false, effects: [{ e: 'stat', target: 'foe', stats: { acc: -1 }, chance: 50 }], fx: 'wave', desc: 'Draws an eclipse over the battlefield and strikes from the darkness with crimson foxfire. May lower accuracy.' },
    mega: { name: 'Mega Noctisune', bst: 100, look: { glow: 'body', aura: 'shadow', extras: ['ruff', 'halo_big', 'orbs'] }, w: { sat: 40, spd: 30, sdf: 20, hp: 10 } },
  },
  {
    keys: ['solcub', 'sunmane', 'solarion'], names: ['Solcub', 'Sunmane', 'Solarion'],
    types: [['lumen'], ['lumen'], ['lumen', 'flame']], abilities: ['radiant', 'aurora_veil'], habitats: ['savanna', 'plains', 'desert'],
    prof: { hp: 1.1, atk: 1.05, def: 0.95, sat: 1.3, sdf: 1, spd: 1 }, heights: [0.6, 1.2, 2.0], weights: [10, 60, 190],
    colors: [C('#f2b23c', '#fff3d0', '#ff7a2f', '#4a2a12', '#3fa9ff'), C('#eea935', '#fff3d0', '#ff7a2f', '#45270f', '#3fa9ff'), C('#e9a02e', '#fff5da', '#ff6a1f', '#40240e', '#3fa9ff')],
    shiny: [{ primary: '#e8ecf2', secondary: '#ffffff', accent: '#9a7bff' }, { primary: '#e4e8ef', secondary: '#ffffff', accent: '#9a7bff' }, { primary: '#e0e4ec', secondary: '#ffffff', accent: '#9a7bff' }],
    looks: [
      { plan: 'quad', eyes: 'round', mouth: 'smile', ears: 'round', tail: 'long', aura: 'sparkle', extras: ['cheek_tufts'] },
      { plan: 'quad', eyes: 'fierce', mouth: 'fang', ears: 'round', tail: 'long', glow: 'head', aura: 'sparkle', extras: ['mane'] },
      { plan: 'quad', build: 'chunky', eyes: 'fierce', mouth: 'fang', ears: 'round', tail: 'flame', glow: 'head', aura: 'sparkle', extras: ['mane', 'halo_big'] },
    ],
    dex: [
      'Solcub naps in sunbeams and glows a little brighter after every nap. Its yawn is warm enough to toast bread.',
      'Sunmane\'s mane stores sunlight all day and gives it back as a soft glow at night. Lost travelers follow its light home.',
      'Solarion is said to carry a piece of the first sunrise in its halo. Its roar brings dawn to the darkest night.',
    ],
    sig: { key: 'dawn_roar', name: 'Dawn Roar', type: 'lumen', cat: 'special', power: 120, acc: 100, pp: 8, contact: false, effects: [{ e: 'stat', target: 'foe', stats: { sdf: -1 }, chance: 30 }], fx: 'beam', desc: 'A roar that summons a rising sun behind the user and blasts the foe with its corona. May lower Ward.' },
    mega: { name: 'Mega Solarion', bst: 100, look: { glow: 'body', aura: 'sparkle', extras: ['mane', 'halo_big', 'crown_spikes'] }, w: { sat: 40, atk: 20, sdf: 20, spd: 20 } },
  },
  {
    keys: ['wispet', 'phantorch', 'sepulcrown'], names: ['Wispet', 'Phantorch', 'Sepulcrown'],
    types: [['spirit'], ['spirit'], ['spirit', 'shade']], abilities: ['serene', 'pure_body'], habitats: ['forest', 'swamp', 'cave'],
    prof: { hp: 0.95, atk: 0.7, def: 0.95, sat: 1.4, sdf: 1.2, spd: 0.95 }, heights: [0.5, 1.2, 2.2], weights: [0.5, 4, 12],
    colors: [C('#2d3b5e', '#a8f0e6', '#c9a6ff', '#121826', '#a8f0e6'), C('#2a3758', '#a8f0e6', '#c9a6ff', '#111724', '#a8f0e6'), C('#263252', '#b0f4ea', '#d4b3ff', '#0f1420', '#c9a6ff')],
    shiny: [{ primary: '#5e2d3b', secondary: '#ffd6a8', accent: '#7affb0' }, { primary: '#582a37', secondary: '#ffd6a8', accent: '#7affb0' }, { primary: '#522734', secondary: '#ffd6a8', accent: '#7affb0' }],
    looks: [
      { plan: 'floater', head: 'big', eyes: 'round', mouth: 'smile', head_extra: 'flame_tuft', pattern: 'gradient', glow: 'eyes', aura: 'wisps' },
      { plan: 'floater', eyes: 'fierce', mouth: 'open', head_extra: 'flame_tuft', pattern: 'gradient', glow: 'head', aura: 'wisps', extras: ['cape'], capeColor: 'detail' },
      { plan: 'humanoid', build: 'slim', legs: 'normal', head: 'small', arms: 'normal', eyes: 'fierce', mouth: 'neutral', head_extra: 'crown', pattern: 'gradient', glow: 'body', aura: 'wisps', extras: ['cape', 'orbs'], capeColor: 'detail' },
    ],
    dex: [
      'Wispet bobs along behind travelers at night, giggling when they turn around. It is made of a candle\'s last flicker.',
      'Phantorch\'s violet flame shows the way to forgotten places. Those who follow it return wiser, or not at all.',
      'Sepulcrown rules over a court of drifting lights. It sings a requiem for every flame that goes out in the world.',
    ],
    sig: { key: 'lantern_requiem', name: 'Lantern Requiem', type: 'spirit', cat: 'special', power: 120, acc: 100, pp: 8, contact: false, effects: [{ e: 'confuse', chance: 20 }], fx: 'orb', desc: 'Summons a choir of spirit lanterns that circle the foe and burst one after another. May confuse.' },
    mega: { name: 'Mega Sepulcrown', bst: 100, look: { glow: 'body', aura: 'wisps', extras: ['cape', 'orbs', 'crown_spikes'] }, w: { sat: 40, sdf: 25, spd: 20, def: 15 } },
  },
  {
    keys: ['larvex', 'beetlance', 'hercoleon'], names: ['Larvex', 'Beetlance', 'Hercoleon'],
    types: [['swarm'], ['swarm', 'metal'], ['swarm', 'metal']], abilities: ['hive_heart', 'technique'], habitats: ['jungle', 'forest', 'mushroom'],
    prof: { hp: 1, atk: 1.4, def: 1.25, sat: 0.6, sdf: 0.9, spd: 0.85 }, heights: [0.4, 1.1, 2.0], weights: [3, 40, 150],
    colors: [C('#2f6b3a', '#c6e86a', '#ffcf3a', '#12241a', '#ff4f4f'), C('#2b6336', '#c6e86a', '#ffcf3a', '#112218', '#ff4f4f'), C('#275b32', '#cbeb72', '#ffd84a', '#0f1f15', '#ff5f5f')],
    shiny: [{ primary: '#8a2f2f', secondary: '#ffd6a8', accent: '#e8f0ff' }, { primary: '#822c2c', secondary: '#ffd6a8', accent: '#e8f0ff' }, { primary: '#7a2929', secondary: '#ffd6a8', accent: '#e8f0ff' }],
    looks: [
      { plan: 'serpent', build: 'chunky', eyes: 'round', mouth: 'mandibles', pattern: 'bands', aura: 'spores' },
      { plan: 'insect', eyes: 'compound', mouth: 'mandibles', back: 'shell', head_extra: 'horn', arms: 'claws', pattern: 'bands', aura: 'spores' },
      { plan: 'humanoid', build: 'chunky', legs: 'normal', eyes: 'compound', mouth: 'mandibles', back: 'shell', head_extra: 'horn', arms: 'claws', glow: 'back', aura: 'spores', extras: ['shoulder_pads', 'wrist_blades'], armor: 'shell' },
    ],
    dex: [
      'Larvex munches leaves all day and dreams of armor. It headbutts trees to practise for the horn it will one day grow.',
      'Beetlance charges horn-first at anything that threatens its grove. Its shell can deflect an arrow.',
      'Hercoleon can lift a fallen oak on its horn. It stands guard at the heart of the jungle and answers every challenge.',
    ],
    sig: { key: 'horn_guillotine', name: 'Horn Guillotine', type: 'swarm', cat: 'physical', power: 125, acc: 90, pp: 8, contact: true, effects: [{ e: 'crit' }], fx: 'slash', desc: 'Hooks the foe on its great horn, hurls it skyward and cuts it down on the way back. High crit ratio.' },
    mega: { name: 'Mega Hercoleon', bst: 100, look: { glow: 'back', aura: 'spores', extras: ['shoulder_pads', 'wrist_blades', 'crown_spikes'] }, w: { atk: 40, def: 30, spd: 15, sdf: 15 } },
  },
  {
    keys: ['scalekin', 'wyverang', 'dracolossus'], names: ['Scalekin', 'Wyverang', 'Dracolossus'],
    types: [['wyrm'], ['wyrm'], ['wyrm', 'gale']], abilities: ['regal', 'bloodlust'], habitats: ['mountain', 'cave', 'badlands'],
    prof: { hp: 1.05, atk: 1.25, def: 1.05, sat: 1.15, sdf: 0.95, spd: 1.05 }, heights: [0.6, 1.6, 3.0], weights: [12, 110, 520],
    colors: [C('#2f8f6b', '#f0e2b6', '#ffcf3a', '#132a22', '#ff7a2f'), C('#2b8664', '#f0e2b6', '#ffcf3a', '#12281f', '#ff7a2f'), C('#277c5c', '#f2e6bd', '#ffd84a', '#10241c', '#ff6a1f')],
    shiny: [{ primary: '#2f3f8f', secondary: '#e6e2ff', accent: '#ff7ad0' }, { primary: '#2c3b86', secondary: '#e6e2ff', accent: '#ff7ad0' }, { primary: '#28377c', secondary: '#e6e2ff', accent: '#ff7ad0' }],
    looks: [
      { plan: 'quad', eyes: 'round', mouth: 'fang', snout: 'long', head_extra: 'twin_horns', tail: 'long', back: 'spikes', aura: 'embers' },
      { plan: 'dragon', build: 'slim', eyes: 'fierce', mouth: 'fang', head_extra: 'twin_horns', tail: 'spiky', aura: 'embers' },
      { plan: 'dragon', build: 'chunky', eyes: 'fierce', mouth: 'fang', head_extra: 'twin_horns', back: 'wings_big', tail: 'spiky', glow: 'back', aura: 'embers', extras: ['brow_horns', 'back_ridge'] },
    ],
    dex: [
      'Scalekin chews on rocks to sharpen its teeth and polish its scales. It is convinced it can already fly.',
      'Wyverang finally can fly, and it never lands if it can help it. It loops around mountain peaks just to show off.',
      'Dracolossus is a living legend of the high peaks. When it beats its wings, avalanches start three valleys away.',
    ],
    sig: { key: 'comet_cataclysm', name: 'Comet Cataclysm', type: 'wyrm', cat: 'special', power: 130, acc: 90, pp: 5, contact: false, effects: [{ e: 'stat', target: 'self', stats: { sat: -1 }, chance: 100 }], fx: 'breath', desc: 'Calls down a burning comet with a draconic roar. The impact is tremendous but lowers the user\'s Arcana.' },
    mega: { name: 'Mega Dracolossus', bst: 100, look: { glow: 'body', aura: 'embers', extras: ['brow_horns', 'back_ridge', 'crown_spikes'] }, w: { atk: 30, sat: 30, def: 20, spd: 20 } },
  },
];

// Existing starter lines: new looks (more mature, Pokémon-like), signature moves and Megas.
const OLD = {
  kindlekid: { look: { extras: ['cheek_tufts'], eyes: 'round', cheeks: false } },
  cinderhorn: { look: { extras: ['ruff'], eyes: 'fierce', cheeks: false } },
  calderam: {
    look: { extras: ['gauntlets', 'ruff'] },
    sig: { key: 'magma_ram', name: 'Magma Ram', type: 'flame', cat: 'physical', power: 120, acc: 100, pp: 8, contact: true, effects: [{ e: 'burn', chance: 30 }], fx: 'tackle', desc: 'Wreathes its horns in magma and charges through a wall of fire. May leave the foe with a burn.' },
    mega: { name: 'Mega Calderam', bst: 100, look: { glow: 'body', aura: 'embers', extras: ['gauntlets', 'ruff', 'shoulder_spikes', 'crown_spikes'], colors: { accent: '#ffe14d' } }, w: { atk: 35, sat: 15, def: 25, spd: 25 } },
  },
  tusklet: { look: { plan: 'quad', build: 'chunky', legs: 'stubby', head: 'normal', eyes: 'round', mouth: 'tusks', snout: 'short', cheeks: false, tail: 'fin' } },
  tidetusk: { look: { extras: ['tusks_big'], eyes: 'fierce', cheeks: false } },
  narvaliant: {
    look: { plan: 'humanoid', legs: 'normal', extras: ['shoulder_pads', 'cape'], capeColor: 'secondary', armor: 'shell' },
    sig: { key: 'tidal_lance', name: 'Tidal Lance', type: 'aqua', cat: 'physical', power: 120, acc: 95, pp: 8, contact: true, effects: [{ e: 'crit' }], fx: 'projectile', desc: 'Rides a towering wave and drives its horn through the foe like a lance of the sea. High crit ratio.' },
    mega: { name: 'Mega Narvaliant', bst: 100, look: { glow: 'head', aura: 'bubbles', back: 'fins', extras: ['shoulder_pads', 'cape', 'orbs'] }, w: { atk: 35, sdf: 20, def: 20, spd: 25 } },
  },
  budfawn: { look: { eyes: 'round', cheeks: false } },
  bloomstag: { look: { extras: ['chest_tuft'], eyes: 'fierce', cheeks: false } },
  antlarbor: {
    look: { extras: ['ruff', 'sprout'] },
    sig: { key: 'verdant_crown', name: 'Verdant Crown', type: 'leaf', cat: 'special', power: 115, acc: 100, pp: 8, contact: false, effects: [{ e: 'drain', ratio: 0.4 }], fx: 'wave', desc: 'Its antlers bloom into a crown of ancient trees whose roots drain the foe\'s strength. Heals the user.' },
    mega: { name: 'Mega Antlarbor', bst: 100, look: { glow: 'head', aura: 'leaves', back: 'leaves', extras: ['ruff', 'sprout', 'orbs'] }, w: { sat: 35, def: 20, sdf: 25, hp: 20 } },
  },
};

// The two story legendaries.
const LEGENDS = [
  {
    key: 'fulminyx', name: 'Fulminyx', types: ['volt', 'brawl'], rarity: 'mythic', abilities: ['conductor', 'swift'], habitats: ['mountain', 'savanna'],
    stats: { hp: 88, atk: 122, def: 80, sat: 98, sdf: 84, spd: 128 }, height: 1.9, weight: 52, time: 'night',
    look: { ...BASE, plan: 'humanoid', build: 'slim', legs: 'digi', head: 'small', colors: C('#f1f0ff', '#7b4dff', '#ffd23f', '#1b1430', '#5ff0ff'), shiny: { primary: '#2a2438', secondary: '#ff4fa3', accent: '#9dff5c' }, pattern: 'stripes', eyes: 'fierce', mouth: 'fang', snout: 'short', ears: 'long', tail: 'bolt', arms: 'claws', glow: 'tail', aura: 'sparks', extras: ['plasma_mane', 'gauntlets', 'chest_gem'], armor: 'crystal' },
    dex: 'Fulminyx is a living storm that walks on two legs. It hunts thunderheads, and the lightning it catches becomes the plasma in its mane.',
    sig: { key: 'plasma_fang_rush', name: 'Plasma Fang Rush', type: 'volt', cat: 'physical', power: 100, acc: 100, pp: 8, prio: 1, contact: true, effects: [{ e: 'paralyze', chance: 20 }], fx: 'slash', desc: 'Becomes a bolt of plasma and strikes from a dozen angles before the foe can blink. Usually goes first.' },
    mega: { name: 'Mega Fulminyx', bst: 100, look: { glow: 'body', aura: 'sparks', extras: ['plasma_mane', 'gauntlets', 'chest_gem', 'orbs', 'shoulder_spikes'], colors: { primary: '#202036', secondary: '#ffd23f', accent: '#5ff0ff', eye: '#ffe066' } }, w: { atk: 35, spd: 30, sat: 20, def: 15 } },
  },
  {
    key: 'voidmind', name: 'Voidmind', types: ['spirit', 'shade'], rarity: 'legendary', abilities: ['dread', 'serene'], habitats: ['end', 'cave'],
    stats: { hp: 100, atk: 104, def: 86, sat: 140, sdf: 92, spd: 118 }, height: 2.2, weight: 120, time: 'night',
    look: { ...BASE, plan: 'humanoid', build: 'slim', legs: 'digi', head: 'small', colors: C('#d8d2e8', '#6b4fa8', '#b47bff', '#1a1426', '#b47bff'), shiny: { primary: '#e8f4ee', secondary: '#3fae86', accent: '#7affd0' }, pattern: 'gradient', eyes: 'fierce', mouth: 'neutral', snout: 'none', ears: 'none', head_extra: 'crest', tail: 'long', arms: 'claws', glow: 'eyes', aura: 'wisps', extras: ['crown_spikes', 'orbs'] },
    dex: 'Voidmind was born from a mind that stared into the void for too long. It bends thoughts like light and can silence a storm with a glance.',
    sig: { key: 'void_psystorm', name: 'Void Psystorm', type: 'spirit', cat: 'special', power: 130, acc: 95, pp: 5, contact: false, effects: [{ e: 'stat', target: 'foe', stats: { sdf: -1 }, chance: 30 }], fx: 'storm', desc: 'Tears open a rift of black psychic energy that crushes the foe from all sides. May lower Ward.' },
    mega: { name: 'Shadow Voidmind', bst: 100, form: 'shadow', look: { glow: 'body', aura: 'shadow', extras: ['crown_spikes', 'orbs', 'cape'], capeColor: 'detail', colors: { primary: '#2a2238', secondary: '#120d1c', accent: '#ff3b5c', eye: '#ff3b5c', detail: '#08060c' } }, w: { sat: 35, atk: 25, spd: 25, sdf: 15 } },
  },
];


// Mega / Shadow form designs: each one gets a new colour scheme, markings, glow and armour so the
// transformation reads instantly (merged over the base look; colours over the base colours).
const MEGA_DESIGN = {
  calderam: { pattern: 'stripes', glow: 'body', aura: 'embers', back: 'flame_mane', extras: ['gauntlets', 'shoulder_spikes', 'crown_spikes', 'ruff'], colors: { primary: '#2b1d1a', secondary: '#ff8a2a', accent: '#ffe14d', detail: '#120a08', eye: '#ffe94a' } },
  narvaliant: { pattern: 'bands', glow: 'spots', aura: 'bubbles', back: 'fins', extras: ['shoulder_pads', 'cape', 'orbs', 'crown_spikes'], capeColor: 'secondary', colors: { primary: '#10264f', secondary: '#7ff3ff', accent: '#e8fbff', detail: '#07122a', eye: '#ffe066' } },
  antlarbor: { pattern: 'spots', glow: 'back', aura: 'leaves', back: 'leaves', extras: ['ruff', 'sprout', 'orbs', 'mane'], maneColor: 'secondary', colors: { primary: '#3d2a1c', secondary: '#ffd6ea', accent: '#ff7ac0', detail: '#1c120b', eye: '#7affd0' } },
  haloback: { pattern: 'stripes', glow: 'body', aura: 'sparkle', extras: ['halo_big', 'hair_curls', 'knuckle_rocks', 'shoulder_spikes', 'gauntlets'], colors: { primary: '#fff6dc', secondary: '#ffcf3a', accent: '#ff8a2a', detail: '#3b2f2a', eye: '#ffe066' } },
  kingfang: { pattern: 'stripes', glow: 'eyes', aura: 'wind', back: 'spikes', extras: ['mane', 'brow_horns', 'crown_spikes'], maneColor: 'accent', colors: { primary: '#2a1714', secondary: '#ffdfc4', accent: '#ff2a2a', detail: '#0f0807', eye: '#ffe14d' } },
  thundrex: { pattern: 'stripes', glow: 'body', aura: 'sparks', back: 'crystals', extras: ['plasma_mane', 'brow_horns', 'back_ridge', 'shoulder_spikes'], colors: { primary: '#121a33', secondary: '#fff2a8', accent: '#5ff0ff', detail: '#070a14', eye: '#5ff0ff' } },
  glaciknight: { pattern: 'split', glow: 'body', aura: 'snow', back: 'crystals', extras: ['cape', 'shoulder_pads', 'crown_spikes', 'wrist_blades'], capeColor: 'secondary', colors: { primary: '#dff6ff', secondary: '#4aa8ff', accent: '#9ff0ff', detail: '#163056', eye: '#ffd84a' } },
  tectodon: { pattern: 'stripes', glow: 'back', aura: 'dust', back: 'crystals', extras: ['horn_nose', 'brow_horns', 'crown_spikes', 'back_ridge'], colors: { primary: '#3a3f4a', secondary: '#ffb347', accent: '#ff6a1f', detail: '#15181e', eye: '#ffb347' } },
  stormtalon: { pattern: 'bands', glow: 'body', aura: 'sparks', back: 'wings_big', extras: ['ruff', 'plasma_mane', 'crown_spikes'], ruffColor: 'accent', colors: { primary: '#1b2238', secondary: '#fff2a8', accent: '#5ff0ff', detail: '#0a0e1a', eye: '#5ff0ff' } },
  shinobog: { pattern: 'spots', glow: 'spots', aura: 'spores', extras: ['scarf', 'wrist_blades', 'cape', 'shoulder_pads'], scarfColor: 'accent', capeColor: 'detail', colors: { primary: '#1e1030', secondary: '#b6ff4f', accent: '#ff2f8a', detail: '#0b0612', eye: '#b6ff4f' } },
  paladillo: { pattern: 'split', glow: 'body', aura: 'sparkle', back: 'shell', extras: ['shoulder_pads', 'cape', 'crown_spikes', 'gauntlets', 'chest_gem'], capeColor: 'secondary', colors: { primary: '#f2f2f6', secondary: '#ffcf3a', accent: '#4fa3ff', detail: '#2a2f3a', eye: '#4fa3ff' } },
  noctisune: { pattern: 'mask', glow: 'spots', aura: 'shadow', back: 'flame_mane', extras: ['ruff', 'halo_big', 'orbs', 'cheek_tufts'], haloColor: 'accent', colors: { primary: '#0e0a18', secondary: '#ff4f6d', accent: '#c9a6ff', detail: '#050309', eye: '#ff4f6d' } },
  solarion: { pattern: 'belly', glow: 'body', aura: 'embers', back: 'flame_mane', extras: ['mane', 'halo_big', 'crown_spikes'], maneColor: 'secondary', colors: { primary: '#fff2c8', secondary: '#ff8a2a', accent: '#ff3b1f', detail: '#4a2208', eye: '#3fa9ff' } },
  sepulcrown: { pattern: 'gradient', glow: 'body', aura: 'wisps', extras: ['cape', 'orbs', 'crown_spikes', 'shoulder_pads'], capeColor: 'accent', colors: { primary: '#0d1022', secondary: '#7affd6', accent: '#b06bff', detail: '#05060f', eye: '#7affd6' } },
  hercoleon: { pattern: 'bands', glow: 'back', aura: 'sparkle', back: 'shell', extras: ['shoulder_pads', 'wrist_blades', 'crown_spikes', 'gauntlets'], colors: { primary: '#2b2210', secondary: '#ffd84a', accent: '#ff7a1f', detail: '#120e06', eye: '#ff5f5f' } },
  dracolossus: { pattern: 'spots', glow: 'spots', aura: 'sparkle', back: 'wings_big', extras: ['brow_horns', 'back_ridge', 'crown_spikes', 'orbs'], colors: { primary: '#1a1440', secondary: '#ffe8a0', accent: '#ff5af0', detail: '#0a0820', eye: '#ffe8a0' } },
};

// ------------------------------------------------------------------------------------------------
const created = new Set([...LINES.flatMap((l) => l.keys), ...LEGENDS.map((l) => l.key)]);
const out = species.filter((s) => !created.has(s.key));
const sigKeys = new Set([...LINES, ...Object.values(OLD), ...LEGENDS].map((x) => x.sig && x.sig.key).filter(Boolean));
const mvOut = moves.filter((m) => !sigKeys.has(m.key));

function megaOf(m, base, baseLook, key) {
  const w = m.w;
  const sum = Object.values(w).reduce((a, b) => a + b, 0);
  const st = { ...base };
  for (const k of STATS) st[k] += Math.round((m.bst * (w[k] || 0)) / sum);
  const d = MEGA_DESIGN[key] || m.look;
  const look = { ...d, colors: { ...baseLook.colors, ...(d.colors || {}) } };
  return { name: m.name, form: m.form || 'mega', stats: st, scale: m.scale || 1.15, look };
}
function sigMove(s, owner) {
  return { key: s.key, name: s.name, type: s.type, cat: s.cat, power: s.power, acc: s.acc, pp: s.pp, prio: s.prio || 0, tier: 5, contact: !!s.contact, effects: s.effects, fx: s.fx, desc: s.desc, sig: owner, cine: s.key };
}

let id = Math.max(...out.map((s) => s.id)) + 1;
for (const L of LINES) {
  const bst = [318, 410, 530];
  L.keys.forEach((key, i) => {
    const look = { ...BASE, ...L.looks[i], colors: L.colors[i], shiny: L.shiny[i] };
    const sp = {
      id: id++, key, name: L.names[i], types: L.types[i], stats: stats(bst[i], L.prof), abilities: L.abilities,
      evolves: i < 2 ? [{ to: L.keys[i + 1], level: i === 0 ? 16 : 36 }] : [], stage: i + 1, family: L.keys[0],
      catchRate: 45, xp: [62, 142, 263][i], growth: 'medium', rarity: 'starter', habitats: L.habitats, time: 'any',
      levels: [[5, 12], [16, 30], [36, 45]][i], height: L.heights[i], weight: L.weights[i],
      move: look.plan === 'bird' && i === 2 ? 'fly' : look.plan === 'floater' ? 'hover' : 'walk',
      ride: i === 2 && L.heights[2] >= 1.9 ? (look.plan === 'bird' || look.plan === 'dragon' ? 'fly' : look.plan === 'floater' || look.plan === 'humanoid' ? 'none' : 'land') : 'none',
      dex: L.dex[i], look,
    };
    if (i === 2) { sp.signature = L.sig.key; sp.mega = megaOf(L.mega, sp.stats, look, key); mvOut.push(sigMove(L.sig, key)); }
    out.push(sp);
  });
}
for (const G of LEGENDS) {
  const sp = {
    id: id++, key: G.key, name: G.name, types: G.types, stats: G.stats, abilities: G.abilities, evolves: [], stage: 1, family: G.key,
    catchRate: 3, xp: 340, growth: 'slow', rarity: G.rarity, habitats: G.habitats, time: G.time, levels: [60, 70],
    height: G.height, weight: G.weight, move: 'walk', ride: 'none', dex: G.dex, look: G.look, signature: G.sig.key,
  };
  sp.mega = megaOf(G.mega, sp.stats, G.look, G.key);
  out.push(sp);
  mvOut.push(sigMove(G.sig, G.key));
}
for (const [key, o] of Object.entries(OLD)) {
  const sp = out.find((s) => s.key === key);
  Object.assign(sp.look, o.look);
  if (o.sig) { sp.signature = o.sig.key; mvOut.push(sigMove(o.sig, key)); }
  if (o.mega) sp.mega = megaOf(o.mega, sp.stats, sp.look, key);
}
fs.writeFileSync(SP, '[\n' + out.map((s) => '  ' + JSON.stringify(s)).join(',\n') + '\n]\n');
fs.writeFileSync(MV, '[\n' + mvOut.map((m) => '  ' + JSON.stringify(m)).join(',\n') + '\n]\n');
console.log(`species: ${out.length} (${out.filter((s) => s.mega).length} with Mega forms), moves: ${mvOut.length} (${mvOut.filter((m) => m.sig).length} signature)`);
