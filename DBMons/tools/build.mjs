// DBMon pack generator: data/*.json -> build/packs/{DBMon_BP,DBMon_RP}
// Usage: node tools/build.mjs [--only=<key,key>] [--no-audio]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeJSON, writeText, Img } from './lib/util.mjs';
import { buildSpeciesAssets, behaviorEntity, clientEntity, SIZE_CLASS } from './gen/species.mjs';
import { renderControllers, animationControllers } from './gen/shared.mjs';
import { buildParticles, buildAtlas } from './gen/particles.mjs';
import { itemIcon, blockTextures, badgeIcon } from './gen/icons.mjs';
import { NPCS, paintSkin, paintPortrait, capsuleGeometry, capsuleTexture, capsuleAnimations, CAPSULE_ORDER } from './gen/npc.mjs';
import * as NA from './gen/npc_assets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'build/packs');
const BP = path.join(OUT, 'DBMon_BP');
const RP = path.join(OUT, 'DBMon_RP');
const GEN = path.join(ROOT, 'build/gen');
const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const noAudio = args.includes('--no-audio');

// Pack version: major.minor from package.json, patch = number of commits so far + 1 (the build is
// committed with the next commit). Every release must have a new version, or Minecraft rejects the
// import with "Duplicate pack detected" when an older build is already installed.
const commitCount = () => { try { return Number(execFileSync('git', ['rev-list', '--count', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()) || 0; } catch { return 0; } };
const [MAJ, MIN] = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version.split('.').map(Number);
export const VERSION = [MAJ, MIN, commitCount() + 1];
const VERSION_TEXT = VERSION.join('.');
export const MIN_ENGINE = [1, 26, 30];
const uuid = (s) => {
  const h = crypto.createHash('sha1').update('dbmons:' + s).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const load = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));

const t0 = Date.now();
const spFile = (args.find((a) => a.startsWith('--species=')) || '').slice(10);
const species = spFile ? JSON.parse(fs.readFileSync(spFile, 'utf8')) : load('species.json');
const items = load('items.json');
const types = load('types.json');
const moves = load('moves.json');

for (const d of [BP, RP]) fs.rmSync(d, { recursive: true, force: true });
fs.mkdirSync(GEN, { recursive: true });

// ------------------------------------------------------------------------------------ manifests
writeJSON(path.join(BP, 'manifest.json'), {
  format_version: 2,
  header: { name: 'pack.name', description: 'pack.description', uuid: uuid('bp'), version: VERSION, min_engine_version: MIN_ENGINE },
  modules: [
    { type: 'data', uuid: uuid('bp-data'), version: VERSION },
    { type: 'script', language: 'javascript', uuid: uuid('bp-script'), version: VERSION, entry: 'scripts/main.js' },
  ],
  dependencies: [
    { uuid: uuid('rp'), version: VERSION },
    { module_name: '@minecraft/server', version: '2.8.0' },
    { module_name: '@minecraft/server-ui', version: '2.0.0' },
  ],
  metadata: { authors: ['DBMon Team'], product_type: 'addon' },
});
writeJSON(path.join(RP, 'manifest.json'), {
  format_version: 2,
  header: { name: 'pack.name', description: 'pack.description', uuid: uuid('rp'), version: VERSION, min_engine_version: MIN_ENGINE },
  modules: [{ type: 'resources', uuid: uuid('rp-res'), version: VERSION }],
  dependencies: [{ uuid: uuid('bp'), version: VERSION }],
  metadata: { authors: ['DBMon Team'], product_type: 'addon' },
});

// ------------------------------------------------------------------------------------ species
const lang = [];
const L = (k, v) => lang.push(`${k}=${v}`);
const entitySounds = {};
const meta = {};
const list = only.length ? species.filter((s) => only.includes(s.key)) : species;
for (const spec of list) {
  const A = buildSpeciesAssets(spec);
  const k = spec.key;
  writeJSON(path.join(RP, `models/entity/dbmon/${k}.geo.json`), A.geo, false);
  A.img.save(path.join(RP, `textures/entity/dbmon/${k}.png`));
  A.shinyImg.save(path.join(RP, `textures/entity/dbmon/${k}_shiny.png`));
  if (A.mega) {
    writeJSON(path.join(RP, `models/entity/dbmon/${k}_mega.geo.json`), A.mega.geo, false);
    A.mega.img.save(path.join(RP, `textures/entity/dbmon/${k}_mega.png`));
    A.mega.shinyImg.save(path.join(RP, `textures/entity/dbmon/${k}_mega_shiny.png`));
  }
  writeJSON(path.join(RP, `animations/dbmon/${k}.animation.json`), A.anims, false);
  writeJSON(path.join(RP, `entity/dbmon/${k}.entity.json`), clientEntity(spec, A));
  const bpe = behaviorEntity(spec, A);
  bpe['minecraft:entity'].components['minecraft:ambient_sound_interval'] = { value: 14, range: 18, event_name: 'ambient' };
  writeJSON(path.join(BP, `entities/dbmon/${k}.json`), bpe);
  entitySounds[`dbmon:${k}`] = { volume: 0.7, pitch: [0.95, 1.05], events: { ambient: `dbmon.cry.${k}` } };
  L(`entity.dbmon:${k}.name`, spec.name);
  L(`item.spawn_egg.entity.dbmon:${k}.name`, `${spec.name} Spawn Egg`);
  const box = bpe['minecraft:entity'].components['minecraft:collision_box'];
  const rs = A.meta.renderScale || 1;
  meta[k] = { w: box.width, h: box.height, seat: A.meta.seatY ? +((A.meta.seatY * rs) / 16).toFixed(2) : null, size: SIZE_CLASS(A.meta), plan: A.meta.plan, cy: +((A.bounds.mx[1] * rs) / 32).toFixed(2), top: +((A.bounds.mx[1] * rs) / 16).toFixed(2), rs: +rs.toFixed(3) };
}
writeJSON(path.join(GEN, 'meta.json'), meta);
writeJSON(path.join(GEN, 'npcs.json'), NPCS.map((n) => n.id));
console.log(`species: ${list.length} built in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

// ------------------------------------------------------------------------------------ shared RP
writeJSON(path.join(RP, 'render_controllers/dbmon.render_controllers.json'), (() => {
  const rc = renderControllers();
  Object.assign(rc.render_controllers, NA.npcRenderController());
  return rc;
})());
writeJSON(path.join(RP, 'animation_controllers/dbmon.animation_controllers.json'), (() => {
  const ac = animationControllers();
  Object.assign(ac.animation_controllers, NA.npcAnimControllers().animation_controllers);
  return ac;
})());
const particles = buildParticles();
for (const [id, p] of Object.entries(particles)) writeJSON(path.join(RP, `particles/dbmon/${id.split(':')[1]}.json`), p);
buildAtlas().save(path.join(RP, 'textures/particle/dbmon_particles.png'));

// ------------------------------------------------------------------------------------ NPCs / capsules / helpers
writeJSON(path.join(RP, 'models/entity/dbmon_npc.geo.json'), NA.npcGeometry());
writeJSON(path.join(RP, 'animations/dbmon_npc.animation.json'), NA.npcAnimations());
writeJSON(path.join(RP, 'entity/dbmon_npc.entity.json'), NA.npcClientEntity());
writeJSON(path.join(BP, 'entities/dbmon_npc.json'), NA.npcBehavior());
NPCS.forEach((n) => paintSkin(n).save(path.join(RP, `textures/entity/dbmon_npc/${n.id}.png`)));
fs.mkdirSync(path.join(RP, 'textures/dbm/portrait'), { recursive: true });
NPCS.forEach((n) => paintPortrait(n).save(path.join(RP, `textures/dbm/portrait/${n.id}.png`)));
L('entity.dbmon:npc.name', 'Trainer');
writeJSON(path.join(RP, 'models/entity/dbmon_capsule.geo.json'), capsuleGeometry('geometry.dbmon.capsule'));
writeJSON(path.join(RP, 'models/entity/dbmon_empty.geo.json'), NA.emptyGeometry());
writeJSON(path.join(RP, 'animations/dbmon_capsule.animation.json'), capsuleAnimations());
const capC = NA.capsuleClientEntities();
writeJSON(path.join(RP, 'entity/dbmon_capsule_thrown.entity.json'), capC.thrown);
writeJSON(path.join(RP, 'entity/dbmon_capsule_display.entity.json'), capC.display);
writeJSON(path.join(BP, 'entities/dbmon_capsule_thrown.json'), NA.capsuleThrownBehavior());
writeJSON(path.join(BP, 'entities/dbmon_capsule_display.json'), NA.capsuleDisplayBehavior());
writeJSON(path.join(BP, 'entities/dbmon_float_text.json'), NA.floatTextBehavior());
writeJSON(path.join(RP, 'entity/dbmon_float_text.entity.json'), NA.floatTextClient());
for (const k of CAPSULE_ORDER) {
  const it = items.find((i) => i.key === k);
  capsuleTexture(it.color, k).save(path.join(RP, `textures/entity/dbmon_capsule/${k}.png`));
}
L('entity.dbmon:capsule_thrown.name', 'Capsule');
L('entity.dbmon:capsule_display.name', 'Capsule');
L('entity.dbmon:float_text.name', ' ');

// ------------------------------------------------------------------------------------ items
const itemTex = {};
const groups = { capsule: 'itemGroup.name.dbmon_capsules', medicine: 'itemGroup.name.dbmon_medicine', berry: 'itemGroup.name.dbmon_medicine', candy: 'itemGroup.name.dbmon_medicine', crystal: 'itemGroup.name.dbmon_crystals', key: 'itemGroup.name.dbmon_tools' };
for (const it of items) {
  const tex = `dbmon_${it.key}`;
  itemIcon(it).save(path.join(RP, `textures/items/dbmon/${it.key}.png`));
  itemTex[tex] = { textures: `textures/items/dbmon/${it.key}` };
  const comps = {
    'minecraft:icon': { textures: { default: tex } },
    'minecraft:display_name': { value: it.name },
    'minecraft:max_stack_size': it.cat === 'key' ? 1 : 64,
  };
  if (it.cat === 'capsule' || it.key === 'db_pad' || it.key === 'lure_rod') comps['minecraft:cooldown'] = { category: `dbmon_${it.cat === 'capsule' ? 'capsule' : it.key}`, duration: it.cat === 'capsule' ? 0.6 : 0.3 };
  if (it.key === 'lure_rod') comps['minecraft:hand_equipped'] = true;
  if (it.cat === 'crystal') comps['minecraft:glint'] = true;
  if (it.key === 'omni_capsule') comps['minecraft:rarity'] = 'epic';
  writeJSON(path.join(BP, `items/${it.key}.json`), {
    format_version: '1.21.0',
    'minecraft:item': { description: { identifier: `dbmon:${it.key}`, menu_category: { category: it.cat === 'key' ? 'equipment' : 'items', group: groups[it.cat] } }, components: comps },
  });
}
L('itemGroup.name.dbmon_capsules', 'DBMon Capsules');
L('itemGroup.name.dbmon_medicine', 'DBMon Medicine');
L('itemGroup.name.dbmon_crystals', 'DBMon Crystals');
L('itemGroup.name.dbmon_tools', 'DBMon Tools');
// badges (textures used by the UI / trainer card; also exposed as icons)
const league = load('league.json');
league.gyms.forEach((g, i) => {
  badgeIcon(g.badgeColor, i).save(path.join(RP, `textures/ui/dbmon/badge_${i + 1}.png`));
});
writeJSON(path.join(RP, 'textures/item_texture.json'), { resource_pack_name: 'dbmons', texture_name: 'atlas.items', texture_data: itemTex });

// ------------------------------------------------------------------------------------ blocks
const bt = blockTextures();
const terrain = {};
for (const [k, im] of Object.entries(bt)) { im.save(path.join(RP, `textures/blocks/dbmon/${k}.png`)); terrain[k] = { textures: `textures/blocks/dbmon/${k}` }; }
writeJSON(path.join(RP, 'textures/terrain_texture.json'), { resource_pack_name: 'dbmons', texture_name: 'atlas.terrain', padding: 8, num_mip_levels: 4, texture_data: terrain });
const NATURE = { category: 'nature' };
const PLANT_SOIL = ['minecraft:grass_block', 'minecraft:dirt', 'minecraft:podzol', 'minecraft:moss_block', 'minecraft:coarse_dirt', 'dbmon:grove_grass', 'dbmon:grove_soil'];
const BLOCKS = [
  { key: 'healing_station', name: 'Healing Station', inst: { '*': 'dbmon_station_side', up: 'dbmon_station_top' }, light: 10, color: '#e86a9a' },
  { key: 'pc_terminal', name: 'PC Terminal', inst: { '*': 'dbmon_terminal_side', north: 'dbmon_terminal_front', south: 'dbmon_terminal_front' }, light: 7, color: '#3a6a9a' },
  { key: 'league_tile', name: 'League Tile', inst: { '*': 'dbmon_tile' }, light: 0, color: '#e6e1d6' },
  // Dreamroot Grove (custom biome blocks)
  { key: 'grove_grass', name: 'Dreamroot Moss', inst: { '*': 'dbmon_grove_grass_side', up: 'dbmon_grove_grass_top', down: 'dbmon_grove_dirt' }, light: 0, color: '#68cca8', menu: NATURE, sound: 'grass', mine: 0.6 },
  { key: 'grove_soil', name: 'Dreamroot Soil', inst: { '*': 'dbmon_grove_dirt' }, light: 0, color: '#70525e', menu: NATURE, sound: 'gravel', mine: 0.5 },
  { key: 'grove_log', name: 'Dreamroot Log', inst: { '*': 'dbmon_grove_log', up: 'dbmon_grove_log_top', down: 'dbmon_grove_log_top' }, light: 0, color: '#ccbae0', menu: NATURE, sound: 'wood', mine: 2 },
  { key: 'grove_leaves', name: 'Dreamroot Blossoms', inst: { '*': 'dbmon_grove_leaves' }, render: 'alpha_test', light: 3, dampen: 1, color: '#f092c6', menu: NATURE, sound: 'grass', mine: 0.3 },
  { key: 'glowcap', name: 'Glowcap', inst: { '*': 'dbmon_glowcap' }, geo: 'geometry.dbmon_cross', render: 'alpha_test', plant: true, light: 9, color: '#46d6e2', menu: NATURE, sound: 'grass', mine: 0 },
  { key: 'grove_bloom', name: 'Dreambloom', inst: { '*': 'dbmon_grove_bloom' }, geo: 'geometry.dbmon_cross', render: 'alpha_test', plant: true, light: 2, color: '#ff96ce', menu: NATURE, sound: 'grass', mine: 0 },
  { key: 'dream_crystal', name: 'Dream Crystal', inst: { '*': 'dbmon_dream_crystal' }, geo: 'geometry.dbmon_crystal', render: 'alpha_test', light: 12, dampen: 0, color: '#a87af6', menu: NATURE, sound: 'glass', mine: 1,
    collision: { origin: [-4, 0, -4], size: [8, 10, 8] }, selection: { origin: [-5, 0, -5], size: [10, 12, 10] } },
];
const blocksJson = { format_version: '1.21.0' };
for (const b of BLOCKS) {
  const mi = {};
  for (const [f, t] of Object.entries(b.inst)) mi[f] = { texture: t, render_method: b.render || 'opaque', ...(b.geo ? { ambient_occlusion: false, face_dimming: false } : {}) };
  const comps = {
    'minecraft:geometry': b.geo || 'minecraft:geometry.full_block',
    'minecraft:material_instances': mi,
    'minecraft:destructible_by_mining': { seconds_to_destroy: b.mine ?? 1.2 },
    'minecraft:destructible_by_explosion': { explosion_resistance: b.menu ? 3 : 30 },
    'minecraft:light_emission': b.light,
    'minecraft:map_color': b.color,
    'minecraft:display_name': b.name,
  };
  if (b.dampen !== undefined || b.plant) comps['minecraft:light_dampening'] = b.plant ? 0 : b.dampen;
  if (b.plant) {
    comps['minecraft:collision_box'] = false;
    comps['minecraft:selection_box'] = { origin: [-5, 0, -5], size: [10, 11, 10] };
    comps['minecraft:placement_filter'] = { conditions: [{ allowed_faces: ['up'], block_filter: PLANT_SOIL }] };
  }
  if (b.collision) comps['minecraft:collision_box'] = b.collision;
  if (b.selection) comps['minecraft:selection_box'] = b.selection;
  writeJSON(path.join(BP, `blocks/${b.key}.json`), {
    format_version: '1.21.0',
    'minecraft:block': {
      description: { identifier: `dbmon:${b.key}`, menu_category: b.menu || { category: 'items', group: 'itemGroup.name.dbmon_tools' } },
      components: comps,
    },
  });
  blocksJson[`dbmon:${b.key}`] = { sound: b.sound || 'stone' };
}
// custom block geometry: crossed planes for plants and a crystal cluster
const face = (u, v, w, h) => ({ uv: [u, v], uv_size: [w, h] });
const plane = (ry) => ({ origin: [-8, 0, 0], size: [16, 16, 0], pivot: [0, 0, 0], rotation: [0, ry, 0], uv: { north: face(0, 0, 16, 16), south: face(0, 0, 16, 16) } });
const shard = (o, sz, pivot, rot) => {
  const [w, h, d] = sz;
  return { origin: o, size: sz, pivot, rotation: rot, uv: { north: face(2, 15 - h, w, h), south: face(6, 15 - h, w, h), east: face(10, 15 - h, d, h), west: face(1, 15 - h, d, h), up: face(4, 0, w, d), down: face(8, 12, w, d) } };
};
const blockGeo = (id, cubes) => ({ format_version: '1.12.0', 'minecraft:geometry': [{ description: { identifier: id, texture_width: 16, texture_height: 16, visible_bounds_width: 2, visible_bounds_height: 2.5, visible_bounds_offset: [0, 0.75, 0] }, bones: [{ name: 'root', pivot: [0, 0, 0], cubes }] }] });
writeJSON(path.join(RP, 'models/blocks/dbmon_cross.geo.json'), blockGeo('geometry.dbmon_cross', [plane(45), plane(-45)]));
writeJSON(path.join(RP, 'models/blocks/dbmon_crystal.geo.json'), blockGeo('geometry.dbmon_crystal', [
  shard([-2, 0, -2], [4, 13, 4], [0, 0, 0], [0, 45, 0]),
  shard([-5, 0, -1.5], [3, 8, 3], [-3.5, 0, 0], [0, 0, 22.5]),
  shard([2, 0, -1.5], [3, 7, 3], [3.5, 0, 0], [0, 0, -22.5]),
  shard([-1.5, 0, 2], [3, 6, 3], [0, 0, 3.5], [-22.5, 0, 0]),
  shard([-1, 0, -4.5], [2, 5, 2], [0, 0, -3.5], [22.5, 0, 0]),
]));
// grove atmosphere: a soft pastel haze pushed onto players inside a Dreamroot Grove
writeJSON(path.join(RP, 'fogs/grove_fog.json'), {
  format_version: '1.16.100',
  'minecraft:fog_settings': {
    description: { identifier: 'dbmon:grove_fog' },
    distance: {
      air: { fog_start: 0.18, fog_end: 0.85, fog_color: '#d8b8ee', render_distance_type: 'render' },
      weather: { fog_start: 0.1, fog_end: 0.6, fog_color: '#a890c8', render_distance_type: 'render' },
    },
  },
});
writeJSON(path.join(RP, 'blocks.json'), blocksJson);

// recipes (capsules & medicine craftable early so the game is playable without shops)
const R = (key, pattern, keyMap, count = 1, tag = 'crafting_table') => writeJSON(path.join(BP, `recipes/${key}.json`), {
  format_version: '1.20.10',
  'minecraft:recipe_shaped': { description: { identifier: `dbmon:craft_${key}` }, tags: [tag], pattern, key: keyMap, unlock: [{ context: 'AlwaysUnlocked' }], result: { item: `dbmon:${key}`, count } },
});
R('capsule', ['RRR', 'IBI', 'WWW'], { R: { item: 'minecraft:red_dye' }, I: { item: 'minecraft:iron_nugget' }, B: { item: 'minecraft:stone_button' }, W: { item: 'minecraft:white_dye' } }, 4);
R('prime_capsule', ['LLL', 'ICI', 'WWW'], { L: { item: 'minecraft:lapis_lazuli' }, I: { item: 'minecraft:iron_ingot' }, C: { item: 'dbmon:capsule' }, W: { item: 'minecraft:white_dye' } }, 2);
R('apex_capsule', ['GGG', 'ICI', 'WWW'], { G: { item: 'minecraft:gold_ingot' }, I: { item: 'minecraft:iron_ingot' }, C: { item: 'dbmon:prime_capsule' }, W: { item: 'minecraft:white_dye' } }, 2);
R('tonic', [' S ', 'GBG', ' G '], { S: { item: 'minecraft:sugar' }, G: { item: 'minecraft:glass_pane' }, B: { item: 'minecraft:sweet_berries' } }, 2);
R('db_pad', ['IRI', 'IGI', 'IRI'], { I: { item: 'minecraft:iron_ingot' }, R: { item: 'minecraft:redstone' }, G: { item: 'minecraft:glass_pane' } }, 1);
R('lure_rod', ['  S', ' SL', 'S C'], { S: { item: 'minecraft:stick' }, L: { item: 'minecraft:string' }, C: { item: 'dbmon:capsule' } }, 1);
R('healing_station', ['WRW', 'WGW', 'III'], { W: { item: 'minecraft:white_concrete' }, R: { item: 'minecraft:glistering_melon_slice' }, G: { item: 'minecraft:glowstone' }, I: { item: 'minecraft:iron_ingot' } }, 1);
R('pc_terminal', ['III', 'IGI', 'IRI'], { I: { item: 'minecraft:iron_ingot' }, G: { item: 'minecraft:glass_pane' }, R: { item: 'minecraft:redstone_block' } }, 1);

// ------------------------------------------------------------------------------------ sounds
let soundManifest = {};
const audioOut = path.join(ROOT, 'build/audio');
if (!noAudio && fs.existsSync(path.join(ROOT, 'tools/gen/audio.py'))) {
  try {
    execFileSync('python3', [path.join(ROOT, 'tools/gen/audio.py'), '--data', path.join(ROOT, 'data'), '--out', audioOut], { stdio: 'inherit' });
  } catch (e) { console.warn('audio generation failed:', e.message); }
}
if (fs.existsSync(path.join(audioOut, 'sound_manifest.json'))) {
  soundManifest = JSON.parse(fs.readFileSync(path.join(audioOut, 'sound_manifest.json'), 'utf8'));
  fs.cpSync(path.join(audioOut, 'sounds'), path.join(RP, 'sounds'), { recursive: true });
}
const defs = {};
for (const [ev, s] of Object.entries(soundManifest)) {
  defs[ev] = {
    category: s.category || 'neutral',
    ...(s.min_distance ? { min_distance: s.min_distance } : {}),
    ...(s.max_distance ? { max_distance: s.max_distance } : {}),
    sounds: [{ name: s.file, volume: s.volume ?? 1, pitch: s.pitch ?? 1, ...(s.stream ? { stream: true } : {}), load_on_low_memory: true }],
  };
}
writeJSON(path.join(RP, 'sounds/sound_definitions.json'), { format_version: '1.20.20', sound_definitions: defs });
writeJSON(path.join(RP, 'sounds.json'), { entity_sounds: { entities: entitySounds } });

// ------------------------------------------------------------------------------------ lang + static files
L('action.interact.dbmon.battle', 'Battle');
L('action.interact.dbmon.menu', 'Menu');
L('action.interact.dbmon.talk', 'Talk');
L('tile.dbmon:healing_station.name', 'Healing Station');
L('tile.dbmon:pc_terminal.name', 'PC Terminal');
L('tile.dbmon:league_tile.name', 'League Tile');
const packTexts = ['pack.name=DBMon', `pack.description=v${VERSION_TEXT} - Catch, train and battle ${species.length} original DBMon. Story, Mega Evolution, Gyms, Elite Council & Champion!`];
writeText(path.join(RP, 'texts/en_US.lang'), [...packTexts, ...lang].join('\n') + '\n');
writeText(path.join(BP, 'texts/en_US.lang'), packTexts.join('\n') + '\n');
// pack icon (shown in the pack list and on import)
for (const d of [BP, RP]) fs.copyFileSync(path.join(ROOT, 'tools/assets/pack_icon.png'), path.join(d, 'pack_icon.png'));
for (const d of [BP, RP]) writeJSON(path.join(d, 'texts/languages.json'), ['en_US']);
// hand-written static pack files (UI, fonts, ...)
for (const [src, dst] of [[path.join(ROOT, 'packs_static/RP'), RP], [path.join(ROOT, 'packs_static/BP'), BP]]) if (fs.existsSync(src)) fs.cpSync(src, dst, { recursive: true });
// generated UI assets
// portraits: re-render any that are older than the current models (see tools/lib/iconstamp.mjs)
{
  const { staleIcons } = await import('./lib/iconstamp.mjs');
  const stale = staleIcons(ROOT, species);
  if (stale.length && !args.includes('--no-icons')) {
    console.log(`re-rendering ${stale.length} outdated portrait icon(s)...`);
    for (let i = 0; i < stale.length; i += 60) execFileSync('node', [path.join(ROOT, 'tools/render-icons.mjs'), stale.slice(i, i + 60).join(',')], { stdio: 'inherit', cwd: ROOT });
  } else if (stale.length) console.warn(`WARNING: ${stale.length} portrait icon(s) are outdated (--no-icons given)`);
}
try { (await import('./gen/ui.mjs')).buildUI({ ROOT, RP, species, items, types, league }); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; else console.warn('ui.mjs not present yet'); }
// pack icons
for (const d of [BP, RP]) {
  const icon = path.join(ROOT, 'art/pack_icon.png');
  if (fs.existsSync(icon)) fs.copyFileSync(icon, path.join(d, 'pack_icon.png'));
}
console.log(`packs written to ${OUT} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
