// Static validation of the generated packs: JSON syntax, manifests, and every cross-reference
// (client entity -> geometry/textures/animations/controllers/particles, BP entity events -> component
// groups, items/blocks -> textures, sounds -> files, script imports -> manifest deps, lang keys).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BP = path.join(ROOT, 'build/packs/DBMon_BP'), RP = path.join(ROOT, 'build/packs/DBMon_RP');
const errors = [], warns = [];
const err = (m) => errors.push(m), warn = (m) => warns.push(m);
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
const rel = (f) => path.relative(path.join(ROOT, 'build/packs'), f);
const json = new Map();
for (const f of [...walk(BP), ...walk(RP)].filter((f) => f.endsWith('.json'))) {
  try { json.set(f, JSON.parse(fs.readFileSync(f, 'utf8'))); } catch (e) { err(`JSON syntax: ${rel(f)}: ${e.message}`); }
}
const filesIn = (dir) => [...json.keys()].filter((f) => f.startsWith(dir + path.sep));
const texExists = (t) => ['.png', '.tga', '.jpg'].some((ext) => fs.existsSync(path.join(RP, t + ext)));

// ---------------------------------------------------------------- manifests
const mb = json.get(path.join(BP, 'manifest.json')), mr = json.get(path.join(RP, 'manifest.json'));
const uuids = [mb.header.uuid, ...mb.modules.map((m) => m.uuid), mr.header.uuid, ...mr.modules.map((m) => m.uuid)];
if (new Set(uuids).size !== uuids.length) err('manifest: duplicate uuids');
for (const d of [BP, RP]) if (!fs.existsSync(path.join(d, 'pack_icon.png'))) err(`manifest: ${path.basename(d)} has no pack_icon.png`);
if (!mb.dependencies.some((d) => d.uuid === mr.header.uuid)) err('BP manifest does not depend on the RP');
const depMods = new Set(mb.dependencies.filter((d) => d.module_name).map((d) => d.module_name));
for (const d of mb.dependencies.filter((d) => d.module_name)) if (/beta|alpha/.test(d.version)) err(`BP depends on non-stable ${d.module_name}@${d.version} (needs experimental toggles)`);

// ---------------------------------------------------------------- RP registries
const geos = new Set(), anims = new Set(), ctrls = new Set(), rcs = new Set(), parts = new Set();
const geoLocators = new Map();   // geometry id -> { locator: JSON of its value }
for (const f of filesIn(path.join(RP, 'models'))) for (const g of json.get(f)['minecraft:geometry'] ?? []) {
  geos.add(g.description.identifier);
  const L = {};
  for (const b of g.bones ?? []) for (const [k, v] of Object.entries(b.locators ?? {})) L[k] = JSON.stringify(v);
  geoLocators.set(g.description.identifier, L);
}
// Bedrock rejects a whole animation file if any animation has an empty bones object or a key it does not know
const ANIM_KEYS = new Set(['loop', 'animation_length', 'bones', 'timeline', 'sound_effects', 'particle_effects', 'blend_weight', 'start_delay', 'loop_delay', 'anim_time_update', 'override_previous_animation']);
for (const f of filesIn(path.join(RP, 'animations'))) for (const [k, a] of Object.entries(json.get(f).animations ?? {})) {
  anims.add(k);
  if (a.bones && !Object.keys(a.bones).length) err(`${rel(f)}: ${k} has an empty bones object`);
  for (const key of Object.keys(a)) if (!ANIM_KEYS.has(key)) err(`${rel(f)}: ${k} has unknown key '${key}'`);
  if (a.loop !== undefined && ![true, false, 'hold_on_last_frame'].includes(a.loop)) err(`${rel(f)}: ${k} loop must be true, false or "hold_on_last_frame"`);
}
for (const f of filesIn(path.join(RP, 'animation_controllers'))) for (const k of Object.keys(json.get(f).animation_controllers ?? {})) ctrls.add(k);
for (const f of filesIn(path.join(RP, 'render_controllers'))) for (const k of Object.keys(json.get(f).render_controllers ?? {})) rcs.add(k);
for (const f of filesIn(path.join(RP, 'particles'))) { const p = json.get(f).particle_effect; parts.add(p.description.identifier); const t = p.description.basic_render_parameters?.texture; if (t && !texExists(t)) err(`particle ${p.description.identifier}: missing texture ${t}`); }
// animation controllers reference animations by short name; their states must reference existing states
for (const f of filesIn(path.join(RP, 'animation_controllers'))) for (const [id, c] of Object.entries(json.get(f).animation_controllers)) {
  if (!c.states?.[c.initial_state ?? 'default']) err(`${id}: missing initial state`);
  for (const [sn, s] of Object.entries(c.states ?? {})) for (const t of s.transitions ?? []) for (const to of Object.keys(t)) if (!c.states[to]) err(`${id}.${sn}: transition to unknown state ${to}`);
}

// ---------------------------------------------------------------- client entities
const clientIds = new Set();
let checkedAnims = 0;
for (const f of filesIn(path.join(RP, 'entity'))) {
  const d = json.get(f)['minecraft:client_entity']?.description;
  if (!d) { err(`${rel(f)}: no client_entity`); continue; }
  clientIds.add(d.identifier);
  for (const g of Object.values(d.geometry ?? {})) if (!geos.has(g)) err(`${d.identifier}: geometry ${g} not found`);
  { // locators shared by several geometries of one client entity must match exactly
    const seen = {};
    for (const g of Object.values(d.geometry ?? {})) for (const [k, v] of Object.entries(geoLocators.get(g) ?? {})) {
      if (seen[k] !== undefined && seen[k] !== v) err(`${d.identifier}: locator ${k} differs between geometries`);
      seen[k] = v;
    }
  }
  for (const t of Object.values(d.textures ?? {})) if (!texExists(t)) err(`${d.identifier}: texture ${t} missing`);
  const short = d.animations ?? {};
  for (const [k, a] of Object.entries(short)) { checkedAnims++; if (!(a.startsWith('controller.') ? ctrls.has(a) : anims.has(a))) err(`${d.identifier}: animation ${k} -> ${a} not found`); }
  for (const a of d.scripts?.animate ?? []) { const k = typeof a === 'string' ? a : Object.keys(a)[0]; if (!short[k]) err(`${d.identifier}: animate '${k}' not declared`); }
  for (const r of d.render_controllers ?? []) { const k = typeof r === 'string' ? r : Object.keys(r)[0]; if (!rcs.has(k)) err(`${d.identifier}: render controller ${k} not found`); }
  for (const p of Object.values(d.particle_effects ?? {})) if (!parts.has(p)) err(`${d.identifier}: particle ${p} not found`);
  // controllers used by this entity must only reference declared short names
  for (const [, a] of Object.entries(short)) if (a.startsWith('controller.')) {
    const c = [...filesIn(path.join(RP, 'animation_controllers'))].map((x) => json.get(x).animation_controllers[a]).find(Boolean);
    for (const s of Object.values(c?.states ?? {})) for (const an of s.animations ?? []) { const k = typeof an === 'string' ? an : Object.keys(an)[0]; if (!short[k]) err(`${d.identifier}: controller ${a} plays undeclared '${k}'`); }
    for (const s of Object.values(c?.states ?? {})) for (const pe of s.particle_effects ?? []) if (pe.effect && !d.particle_effects?.[pe.effect]) err(`${d.identifier}: controller ${a} uses undeclared particle '${pe.effect}'`);
  }
}

// ---------------------------------------------------------------- BP entities
const bpIds = new Set();
for (const f of filesIn(path.join(BP, 'entities'))) {
  const e = json.get(f)['minecraft:entity'];
  const id = e.description.identifier;
  bpIds.add(id);
  if (!clientIds.has(id)) err(`${id}: no client entity in RP`);
  const groups = new Set(Object.keys(e.component_groups ?? {}));
  const props = new Set(Object.keys(e.description.properties ?? {}));
  const visit = (ev, name) => {
    if (!ev || typeof ev !== 'object') return;
    for (const g of [...(ev.add?.component_groups ?? []), ...(ev.remove?.component_groups ?? [])]) if (!groups.has(g)) err(`${id}: event ${name} uses unknown group ${g}`);
    for (const p of Object.keys(ev.set_property ?? {})) if (!props.has(p)) err(`${id}: event ${name} sets unknown property ${p}`);
    for (const k of ['sequence', 'randomize']) for (const sub of ev[k] ?? []) visit(sub, name);
    if (ev.trigger && typeof ev.trigger === 'string' && !e.events[ev.trigger]) err(`${id}: event ${name} triggers unknown ${ev.trigger}`);
  };
  for (const [n, ev] of Object.entries(e.events ?? {})) visit(ev, n);
  const scan = (o) => { if (!o || typeof o !== 'object') return; for (const [k, v] of Object.entries(o)) { if ((k === 'event' || k === 'on_rider_enter_event' || k === 'on_rider_exit_event') && typeof v === 'string' && v.startsWith('dbmon:') && !e.events[v]) err(`${id}: component references unknown event ${v}`); else scan(v); } };
  scan(e.components); scan(e.component_groups);
}
for (const c of clientIds) if (!bpIds.has(c)) warn(`client entity ${c} has no BP entity`);

// ---------------------------------------------------------------- items & blocks
const itemTex = json.get(path.join(RP, 'textures/item_texture.json'))?.texture_data ?? {};
for (const [k, v] of Object.entries(itemTex)) { const t = typeof v.textures === 'string' ? v.textures : v.textures?.[0]; if (!texExists(t)) err(`item_texture ${k}: ${t} missing`); }
const lang = new Set();
for (const f of [path.join(RP, 'texts/en_US.lang'), path.join(BP, 'texts/en_US.lang')]) if (fs.existsSync(f)) for (const line of fs.readFileSync(f, 'utf8').split('\n')) { const i = line.indexOf('='); if (i > 0) lang.add(line.slice(0, i).trim()); }
const itemIds = new Set();
for (const f of filesIn(path.join(BP, 'items'))) {
  const it = json.get(f)['minecraft:item'];
  const id = it.description.identifier;
  itemIds.add(id);
  const icon = it.components['minecraft:icon'];
  const key = typeof icon === 'string' ? icon : icon?.textures?.default ?? icon?.texture;
  if (!key || !itemTex[key]) err(`${id}: icon '${key}' not in item_texture.json`);
  if (!it.components['minecraft:display_name'] && !lang.has(`item.${id}`) && !lang.has(`item.${id}.name`)) warn(`${id}: no display name / lang key`);
}
const terr = json.get(path.join(RP, 'textures/terrain_texture.json'))?.texture_data ?? {};
for (const [k, v] of Object.entries(terr)) { const t = typeof v.textures === 'string' ? v.textures : v.textures?.[0]?.path ?? v.textures?.[0]; if (t && !texExists(t)) err(`terrain_texture ${k}: ${t} missing`); }
for (const f of filesIn(path.join(BP, 'blocks'))) {
  const b = json.get(f)['minecraft:block'];
  const mi = b.components['minecraft:material_instances'] ?? {};
  for (const [face, m] of Object.entries(mi)) if (m.texture && !terr[m.texture]) err(`${b.description.identifier}: material ${face} texture '${m.texture}' not in terrain_texture.json`);
}
for (const f of filesIn(path.join(BP, 'recipes'))) {
  const r = json.get(f);
  const body = r['minecraft:recipe_shaped'] ?? r['minecraft:recipe_shapeless'];
  const res = body?.result; const rid = typeof res === 'string' ? res : res?.item;
  if (rid?.startsWith('dbmon:') && !itemIds.has(rid) && !rid.includes('healing_station') && !rid.includes('pc_terminal')) err(`recipe ${rel(f)}: result ${rid} is not an item`);
}

// ---------------------------------------------------------------- sounds
const sd = json.get(path.join(RP, 'sounds/sound_definitions.json'))?.sound_definitions ?? {};
let soundFiles = 0;
for (const [k, v] of Object.entries(sd)) for (const s of v.sounds ?? []) { const n = typeof s === 'string' ? s : s.name; soundFiles++; if (!['.ogg', '.wav', '.fsb'].some((x) => fs.existsSync(path.join(RP, n + x)))) err(`sound ${k}: file ${n} missing`); }


// ---------------------------------------------------------------- HUD (in-game rules learned the hard way)
// The in-game HUD does not draw images whose texture comes from a binding, and aliased global bindings
// ("binding_name_override") did not hide panels: every HUD image must have a static texture that exists, shown by
// a token test on #hud_title_text_string.
{
  const hf = path.join(RP, 'ui/hud_screen.json');
  if (!fs.existsSync(hf)) err('ui/hud_screen.json missing');
  else {
    const hud = JSON.parse(fs.readFileSync(hf, 'utf8'));
    let imgs = 0;
    const visit = (n, where) => {
      if (Array.isArray(n)) { n.forEach((x) => visit(x, where)); return; }
      if (!n || typeof n !== 'object') return;
      for (const b of n.bindings ?? []) {
        if (b.binding_name_override) err(`hud ${where}: binding_name_override is not allowed on the HUD`);
        if (b.target_property_name === '#texture') err(`hud ${where}: dynamic #texture binding is not allowed on the HUD`);
      }
      if (n.type === 'image') {
        imgs++;
        if (typeof n.texture !== 'string' || n.texture.startsWith('#')) err(`hud ${where}: image without a static texture`);
        else if (!texExists(n.texture)) err(`hud ${where}: missing texture ${n.texture}`);
      }
      for (const [k, v] of Object.entries(n)) if (v && typeof v === 'object') visit(v, k);
    };
    visit(hud, 'root');
    if (imgs < 100) err(`hud: only ${imgs} images (expected the token image stacks)`);
  }
}

// ---------------------------------------------------------------- scripts
const main = path.join(BP, 'scripts/main.js');
if (!fs.existsSync(main)) err('scripts/main.js missing (run npm run bundle)');
else {
  const src = fs.readFileSync(main, 'utf8');
  for (const m of src.matchAll(/from\s+"(@minecraft\/[a-z-]+)"/g)) if (!depMods.has(m[1])) err(`script imports ${m[1]} but the manifest does not depend on it`);
  const used = new Set([...src.matchAll(/"dbmon\.(sfx|music)\.[a-z_]+"/g)].map((m) => m[0].slice(1, -1)));
  for (const s of used) if (!sd[s]) err(`script plays unknown sound ${s}`);
  const usedP = new Set([...src.matchAll(/"dbmon:([a-z_]+)"/g)].map((m) => `dbmon:${m[1]}`));
  void usedP;
  for (const m of src.matchAll(/textures\/ui\/dbmon\/(btn_[a-z]+|unknown)/g)) if (!texExists(`textures/ui/dbmon/${m[1]}`)) err(`script uses missing UI texture ${m[0]}`);
}

console.log(`validated: ${json.size} JSON files, ${clientIds.size} client entities (${checkedAnims} animation refs), ${bpIds.size} BP entities, ${itemIds.size} items, ${soundFiles} sound files, ${geos.size} geometries`);
for (const w of warns.slice(0, 20)) console.log('warn:', w);
if (warns.length > 20) console.log(`... ${warns.length - 20} more warnings`);
for (const e of errors.slice(0, 60)) console.log('ERROR:', e);
console.log(errors.length ? `${errors.length} error(s)` : 'OK - no errors');
process.exit(errors.length ? 1 : 0);
