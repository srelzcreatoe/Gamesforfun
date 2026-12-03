// Validates the built packs:
//  1. every JSON file against the official Bedrock JSON schemas (@minecraft/bedrock-schemas)
//  2. cross references: geometry / textures / animations / render controllers / loot / items / spawn eggs
//  3. sound + particle ids used by scripts and client files against the vanilla resource list
// Usage: node tools/validate.mjs  (run from MythicCreatures/, after python3 tools/build.py)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, 'package.json'));
const Ajv = require('ajv');
const root = path.resolve(here, '..');
const BP = path.join(root, 'packs/MythicCreatures_BP');
const RP = path.join(root, 'packs/MythicCreatures_RP');
const vanillaPath = process.env.VANILLA_RP;

let errors = 0, warnings = 0;
const err = (m) => { errors++; console.log('ERROR ', m); };
const warn = (m) => { warnings++; console.log('warn  ', m); };

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) =>
  f.isDirectory() ? walk(path.join(d, f.name)) : [path.join(d, f.name)]);
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

// ------------------------------------------------------------------ schemas --
const schemaRoot = path.join(here, 'node_modules/@minecraft/bedrock-schemas');
const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false });
for (const f of walk(path.join(schemaRoot, 'schemas'))) {
  if (!f.endsWith('.schema.json')) continue;
  const s = readJson(f);
  s.$id = pathToFileURL(f).href;
  try { ajv.addSchema(s); } catch (e) { /* duplicate ids are fine */ }
}
// a few $refs in the published package point at files it does not ship; stub them as "anything"
function compileWithStubs(id) {
  for (let i = 0; i < 50; i++) {
    try { return ajv.getSchema(id); } catch (e) {
      if (!e.missingRef) throw e;
      warn(`schema package is missing ${path.relative(schemaRoot, fileURLToPath(e.missingRef.split('#')[0]))} - stubbed`);
      ajv.addSchema({}, e.missingRef.split('#')[0]);
    }
  }
  return undefined;
}
const catalog = readJson(path.join(schemaRoot, 'catalog.json')).schemas;
const globToRe = (g) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  .replace(/\*\*\//g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '(?:.*/)?') + '$');
const matchers = catalog.map((c) => ({ ...c, res: c.fileMatch.map(globToRe) }));
const compiled = new Map();
function validatorFor(rel) {
  // prefer the schema whose folder is the file's top-level pack folder (loot_tables/entities/x.json is a loot table)
  const top = rel.split('/')[0];
  const hits = matchers.filter((c) => c.res.some((r) => r.test(rel)));
  const m = hits.find((c) => c.fileMatch.some((g) => g.startsWith(`**/${top}/`))) ?? hits[0];
  if (!m) return undefined;
  if (!compiled.has(m.url)) {
    const id = pathToFileURL(path.join(schemaRoot, m.url)).href;
    try { compiled.set(m.url, compileWithStubs(id)); } catch (e) { warn(`schema ${m.url} failed to compile: ${e.message}`); compiled.set(m.url, null); }
  }
  return compiled.get(m.url) ? { name: m.name, fn: compiled.get(m.url) } : undefined;
}

// Known gaps in @minecraft/bedrock-schemas: its recipe schema only covers brewing mixes, its geometry
// schema types every coordinate as a string and has no box-UV form (geometry is checked below), languages.json
// is a plain array in vanilla packs, and a few generated schemas reject the short forms vanilla files
// use (string item textures, string attachable materials, array part_visibility).
const SCHEMA_SKIP = [/^recipes\//, /^texts\/languages\.json$/, /^models\//];
const SCHEMA_IGNORE = [
  (rel, e) => rel.startsWith('attachables/') && /^\/minecraft:attachable\/description\/(materials|textures|geometry)\//.test(e.instancePath) && e.keyword === 'type',
  (rel, e) => rel === 'textures/item_texture.json' && /\/textures$/.test(e.instancePath) && e.keyword === 'type',
  (rel, e) => rel.startsWith('render_controllers/') && /\/part_visibility$/.test(e.instancePath) && e.keyword === 'type',
  // vanilla entity files use these forms (tempt item arrays, play_sounds strings, blaze charge_charged_trigger 0)
  (rel, e) => rel.startsWith('entities/') && /behavior\.tempt\/items$/.test(e.instancePath),
  (rel, e) => rel.startsWith('entities/') && /minecraft:interact\/interactions(\/\d+\/play_sounds)?$/.test(e.instancePath),
  (rel, e) => rel.startsWith('entities/') && /ranged_attack\/charge_charged_trigger$/.test(e.instancePath) && e.keyword === 'exclusiveMinimum',
];
let checked = 0;
for (const pack of [BP, RP]) {
  for (const f of walk(pack)) {
    if (!f.endsWith('.json')) continue;
    const rel = path.relative(pack, f).split(path.sep).join('/');
    let data;
    try { data = readJson(f); } catch (e) { err(`${rel}: invalid JSON ${e.message}`); continue; }
    if (rel === 'manifest.json' || SCHEMA_SKIP.some((r) => r.test(rel))) continue;
    const v = validatorFor(rel);
    if (!v) continue;
    checked++;
    if (!v.fn(data)) {
      // anyOf/oneOf noise: show the most specific few
      const list = (v.fn.errors ?? []).filter((e) => !['anyOf', 'oneOf', 'if'].includes(e.keyword))
        .filter((e) => !SCHEMA_IGNORE.some((ig) => ig(rel, e))).slice(0, 4);
      if (!list.length) continue;
      err(`${path.basename(pack)}/${rel} (${v.name}):\n        ` + list.map((e) => `${e.instancePath} ${e.message} ${JSON.stringify(e.params)}`).join('\n        '));
    }
  }
}
console.log(`schema-checked ${checked} files`);

// ----------------------------------------------------------- cross refs --
const geos = new Map();
for (const f of walk(path.join(RP, 'models'))) {
  for (const g of readJson(f)['minecraft:geometry'] ?? []) {
    geos.set(g.description.identifier, new Set((g.bones ?? []).map((b) => b.name)));
  }
}
// geometry sanity: numeric vectors, unique bones, parents exist, UVs inside the texture
for (const f of walk(path.join(RP, 'models'))) {
  const rel = path.relative(RP, f);
  for (const g of readJson(f)['minecraft:geometry'] ?? []) {
    const { identifier: gid, texture_width: tw, texture_height: th } = g.description;
    const names = new Set();
    const vec = (a, n) => Array.isArray(a) && a.length === n && a.every((x) => typeof x === 'number' && Number.isFinite(x));
    for (const b of g.bones ?? []) {
      if (names.has(b.name)) err(`${rel} ${gid}: duplicate bone ${b.name}`);
      names.add(b.name);
      if (b.pivot && !vec(b.pivot, 3)) err(`${rel} ${gid}: bad pivot on ${b.name}`);
      if (b.rotation && !vec(b.rotation, 3)) err(`${rel} ${gid}: bad rotation on ${b.name}`);
      for (const c of b.cubes ?? []) {
        if (!vec(c.origin, 3) || !vec(c.size, 3)) { err(`${rel} ${gid}: bad cube in ${b.name}`); continue; }
        if (Array.isArray(c.uv)) {
          const [u, v] = c.uv;
          const [sx, sy, sz] = c.size.map((x) => Math.ceil(Math.abs(x)));
          const w = 2 * (sx + sz), h = sz + sy;
          if (u < 0 || v < 0 || u + w > tw || v + h > th) err(`${rel} ${gid}: ${b.name} uv [${u},${v}] size ${c.size} exceeds ${tw}x${th}`);
        }
      }
    }
    for (const b of g.bones ?? []) if (b.parent && !names.has(b.parent)) err(`${rel} ${gid}: ${b.name} parent ${b.parent} missing`);
  }
}

const anims = new Map();
for (const f of walk(path.join(RP, 'animations'))) {
  for (const [k, a] of Object.entries(readJson(f).animations)) anims.set(k, a);
}
const controllers = new Set();
for (const f of walk(path.join(RP, 'animation_controllers'))) {
  for (const k of Object.keys(readJson(f).animation_controllers)) controllers.add(k);
}
const rcs = new Set();
for (const f of walk(path.join(RP, 'render_controllers'))) {
  for (const k of Object.keys(readJson(f).render_controllers)) rcs.add(k);
}
const texExists = (p) => ['.png', '.tga'].some((x) => fs.existsSync(path.join(RP, p + x)));
const lang = fs.readFileSync(path.join(RP, 'texts/en_US.lang'), 'utf8');
const langKeys = new Set(lang.split('\n').map((l) => l.split('=')[0].trim()).filter(Boolean));
const itemTex = readJson(path.join(RP, 'textures/item_texture.json')).texture_data;

const bpEntities = new Map();
for (const f of walk(path.join(BP, 'entities'))) {
  const e = readJson(f)['minecraft:entity'];
  bpEntities.set(e.description.identifier, e);
}
const clientEntities = new Map();
for (const f of walk(path.join(RP, 'entity'))) {
  const e = readJson(f)['minecraft:client_entity'].description;
  clientEntities.set(e.identifier, e);
}

for (const [id, e] of bpEntities) {
  const ce = clientEntities.get(id);
  if (!ce) { err(`${id}: no client entity`); continue; }
  for (const [k, g] of Object.entries(ce.geometry ?? {})) if (!geos.has(g)) err(`${id}: geometry.${k} ${g} missing`);
  for (const [k, t] of Object.entries(ce.textures ?? {})) if (!texExists(t)) err(`${id}: texture.${k} ${t} missing`);
  for (const [k, a] of Object.entries(ce.animations ?? {})) {
    if (!anims.has(a) && !controllers.has(a)) err(`${id}: animation ${k} -> ${a} missing`);
  }
  for (const rc of ce.render_controllers ?? []) {
    const name = typeof rc === 'string' ? rc : Object.keys(rc)[0];
    if (!rcs.has(name)) err(`${id}: render controller ${name} missing`);
  }
  // animation bones exist in geometry
  const bones = new Set([...Object.values(ce.geometry ?? {})].flatMap((g) => [...(geos.get(g) ?? [])]));
  for (const a of Object.values(ce.animations ?? {})) {
    for (const b of Object.keys(anims.get(a)?.bones ?? {})) if (!bones.has(b)) warn(`${id}: ${a} animates unknown bone ${b}`);
  }
  if (ce.spawn_egg && !langKeys.has(`item.spawn_egg.entity.${id}.name`)) err(`${id}: spawn egg name missing from lang`);
  if (!langKeys.has(`entity.${id}.name`)) err(`${id}: entity name missing from lang`);
  // loot tables
  const comps = [e.components ?? {}, ...Object.values(e.component_groups ?? {})];
  for (const c of comps) {
    const lt = c['minecraft:loot']?.table;
    if (lt && !fs.existsSync(path.join(BP, lt))) err(`${id}: loot ${lt} missing`);
  }
  // events referenced by spawn events / scripts
  if (e.description.is_summonable === false) warn(`${id}: not summonable`);
}

// scripts: entity ids, events, animations
const scriptFiles = walk(path.join(BP, 'scripts')).filter((f) => f.endsWith('.js'));
const scripts = scriptFiles.map((f) => [path.relative(BP, f), fs.readFileSync(f, 'utf8')]);
const allScript = scripts.map(([, s]) => s).join('\n');
for (const m of allScript.matchAll(/'(mythic:[a-z_]+)'/g)) {
  const id = m[1];
  if (bpEntities.has(id) || !/minotaur$|basilisk$|fallen_king$|royal_guard$|kraken$|cyclops$|griffin$|phoenix$|wendigo$|centaur$|unicorn$|venom_spit$|boulder$/.test(id)) continue;
  err(`script references unknown entity ${id}`);
}
const persistNeeded = ['minotaur', 'basilisk', 'fallen_king', 'royal_guard', 'kraken', 'cyclops', 'phoenix', 'wendigo'];
for (const n of persistNeeded) {
  const e = bpEntities.get(`mythic:${n}`);
  if (!e?.events?.['mythic:persist']) err(`mythic:${n} lacks mythic:persist event`);
}
if (!bpEntities.get('mythic:phoenix')?.events?.['mythic:rebirth']) err('phoenix lacks mythic:rebirth event');
// scripted animations: anim(e, 'name') -> animation.mythic.<type>.<name>
const animCalls = [...allScript.matchAll(/\banim\(\s*\w+\s*,\s*'([a-z_]+)'/g)].map((m) => m[1]);
const knownSuffixes = new Set([...anims.keys()].map((k) => k.split('.').pop()));
for (const a of new Set(animCalls)) if (!knownSuffixes.has(a)) err(`script plays unknown animation suffix '${a}'`);
for (const [file, s] of scripts) {
  if (!file.includes('creatures/')) continue;
  const type = (s.match(/const ID = 'mythic:([a-z_]+)'/) ?? [])[1];
  if (!type) continue;
  for (const m of s.matchAll(/\banim\(\s*\w+\s*,\s*'([a-z_]+)'/g)) {
    const full = `animation.mythic.${type}.${m[1]}`;
    if (!anims.has(full) && !(type === 'fallen_king' && anims.has(`animation.mythic.royal_guard.${m[1]}`))) {
      warn(`${file}: ${full} not found`);
    }
  }
}

// items
const bpItems = new Map();
for (const f of walk(path.join(BP, 'items'))) {
  const it = readJson(f)['minecraft:item'];
  bpItems.set(it.description.identifier, it);
  const icon = it.components['minecraft:icon']?.textures?.default ?? it.components['minecraft:icon'];
  if (!itemTex[icon]) err(`${it.description.identifier}: icon ${icon} not in item_texture.json`);
  else if (!texExists(itemTex[icon].textures)) err(`${it.description.identifier}: icon texture missing`);
  const dn = it.components['minecraft:display_name']?.value;
  if (dn && !langKeys.has(dn)) err(`${it.description.identifier}: display name key ${dn} missing`);
}
const knownItem = (id) => bpItems.has(id) || !id.startsWith('mythic:');
for (const f of walk(path.join(BP, 'loot_tables'))) {
  const s = JSON.stringify(readJson(f));
  for (const m of s.matchAll(/"name":"(mythic:[a-z_]+)"/g)) if (!knownItem(m[1])) err(`${path.basename(f)} drops unknown ${m[1]}`);
}
for (const f of walk(path.join(BP, 'recipes'))) {
  const s = JSON.stringify(readJson(f));
  for (const m of s.matchAll(/"(mythic:[a-z_]+)"/g)) if (!knownItem(m[1]) && !m[1].startsWith('mythic:recipe')) err(`${path.basename(f)} uses unknown ${m[1]}`);
}
for (const m of allScript.matchAll(/'(mythic:[a-z_]+)'/g)) {
  const id = m[1];
  if (bpEntities.has(id) || bpItems.has(id)) continue;
  if (/^mythic:(enraged|phase2|king|summoned|venom_ward|crowned|persist|rebirth|ash|mythic|.*_[a-z]+)$/.test(id)) continue;
}

// ---------------------------------------------------- vanilla sounds/particles --
if (vanillaPath && fs.existsSync(vanillaPath)) {
  const van = readJson(vanillaPath);
  const sounds = new Set(van.Sounds);
  const particles = new Set(van.Particles);
  const defs = path.join(RP, 'sounds/sound_definitions.json');
  const ownSounds = new Set(fs.existsSync(defs) ? Object.keys(readJson(defs).sound_definitions ?? {}) : []);
  const used = new Set();
  for (const [, s] of scripts) {
    for (const m of s.matchAll(/sound\([^,]+,\s*'([a-z0-9_.]+)'/g)) used.add(m[1]);
    for (const m of s.matchAll(/playSound\('([a-z0-9_.]+)'/g)) used.add(m[1]);
  }
  // animation keyframe sounds (short names, resolved via the client entity's sound_effects) and particles
  const animSounds = new Map(), animParticles = new Map();
  for (const [k, a] of anims) {
    for (const list of Object.values(a.sound_effects ?? {})) for (const x of [].concat(list)) animSounds.set(x.effect, k);
    for (const list of Object.values(a.particle_effects ?? {})) for (const x of [].concat(list)) animParticles.set(x.effect, k);
  }
  for (const [id, ce] of clientEntities) {
    for (const s of Object.values(ce.sound_effects ?? {})) used.add(s);
    for (const p of Object.values(ce.particle_effects ?? {})) if (!particles.has(p)) err(`${id}: particle_effects -> unknown '${p}'`);
    const own = new Set(Object.values(ce.animations ?? {}));
    for (const [short, a] of animSounds) if (own.has(a) && !(ce.sound_effects ?? {})[short]) err(`${id}: ${a} uses undeclared sound effect '${short}'`);
    for (const [short, a] of animParticles) if (own.has(a) && !(ce.particle_effects ?? {})[short]) err(`${id}: ${a} uses undeclared particle effect '${short}'`);
  }
  let soundsJson = {};
  try { soundsJson = readJson(path.join(RP, 'sounds.json')); } catch { /* */ }
  for (const ent of Object.values(soundsJson.entity_sounds?.entities ?? {})) {
    for (const ev of Object.values(ent.events ?? {})) used.add(typeof ev === 'string' ? ev : ev.sound);
  }
  for (const s of used) if (s && !sounds.has(s) && !ownSounds.has(s)) err(`unknown sound id '${s}'`);
  console.log(`checked ${used.size} sound ids`);
  const pused = new Set();
  for (const [, s] of scripts) for (const m of s.matchAll(/'(minecraft:[a-z_]+(?:particle|emitter|explosion|flame|portal|spark|dust|smoke|happy)[a-z_]*)'/g)) pused.add(m[1]);
  for (const f of walk(RP)) {
    if (!f.endsWith('.json')) continue;
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/"(minecraft:[a-z_]+)"/g)) {
      if (/particle|emitter/.test(m[1])) pused.add(m[1]);
    }
  }
  for (const p of pused) if (!particles.has(p)) err(`unknown particle '${p}'`);
  console.log(`checked ${pused.size} particle ids`);
} else {
  warn('VANILLA_RP not set - skipped sound/particle id check');
}

console.log(`\n${errors} errors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);
