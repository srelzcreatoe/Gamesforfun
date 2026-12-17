// Validates data/species.json and data/moves.json against data/SCHEMA.md.
// Usage: node tools/validate-data.mjs [species|moves|all]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTRAS } from './model/extras.mjs';
import { WING_STYLES } from './model/parts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const D = (f) => JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8'));
const which = process.argv[2] || 'all';

const types = D('types.json').order;
const abilities = Object.keys(D('abilities.json'));
const E = {
  plan: ['quad', 'biped', 'bird', 'serpent', 'fish', 'blob', 'insect', 'dragon', 'floater', 'golem', 'humanoid', 'ape', 'monkey'],
  build: ['slim', 'normal', 'chunky'],
  head: ['small', 'normal', 'big'],
  pattern: ['plain', 'belly', 'stripes', 'spots', 'mask', 'socks', 'gradient', 'split', 'bands'],
  eyes: ['round', 'cute', 'fierce', 'sleepy', 'bead', 'visor', 'compound'],
  mouth: ['smile', 'fang', 'neutral', 'open', 'w', 'beak', 'tusks', 'mandibles'],
  ears: ['none', 'pointed', 'round', 'long', 'floppy', 'fin', 'tuft', 'side'],
  head_extra: ['none', 'horn', 'twin_horns', 'antlers', 'crest', 'leaf_sprout', 'flame_tuft', 'crystal', 'antennae', 'crown', 'mohawk', 'shell_cap', 'flower', 'halo'],
  tail: ['none', 'short', 'long', 'bushy', 'flame', 'leaf', 'fin', 'club', 'spiky', 'feather', 'curly', 'bolt', 'stinger', 'wisp'],
  back: ['none', 'spikes', 'shell', 'leaves', 'wings_small', 'wings_big', 'flame_mane', 'crystals', 'fins', 'mane', 'plates', 'cloud'],
  arms: ['normal', 'big', 'claws', 'blades', 'fins', 'leafy'],
  glow: ['none', 'tail', 'head', 'back', 'eyes', 'spots', 'body'],
  aura: ['none', 'embers', 'bubbles', 'leaves', 'sparks', 'snow', 'dust', 'wind', 'shadow', 'sparkle', 'spores', 'wisps'],
  rarity: ['starter', 'common', 'uncommon', 'rare', 'very_rare', 'legendary', 'mythic'],
  habitats: ['plains', 'forest', 'jungle', 'taiga', 'snow', 'mountain', 'desert', 'badlands', 'savanna', 'swamp', 'beach', 'ocean', 'river', 'cave', 'mushroom', 'cherry', 'nether', 'end'],
  time: ['any', 'day', 'night'],
  growth: ['fast', 'medium', 'slow'],
  move: ['walk', 'fly', 'hover', 'swim', 'amphibious'],
  ride: ['none', 'land', 'swim', 'fly'],
  cat: ['physical', 'special', 'status'],
  fx: ['tackle', 'bite', 'slash', 'punch', 'kick', 'projectile', 'beam', 'burst', 'wave', 'rain', 'spikes', 'aura', 'orb', 'breath', 'quake', 'storm', 'heal', 'shield', 'buff', 'debuff', 'song'],
};
const STATS = ['hp', 'atk', 'def', 'sat', 'sdf', 'spd'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const errors = [];
const warn = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);

export function validateSpecies(list) {
  if (!Array.isArray(list)) return err('species', 'not an array');
  if (list.length < 200 || list.length > 255) err('species', `expected 200-255 entries (glyph page limit), got ${list.length}`);
  const keys = new Map();
  const names = new Set();
  list.forEach((s, i) => {
    const w = `species[${i}](${s.key})`;
    if (s.id !== i + 1) err(w, `id ${s.id} should be ${i + 1}`);
    if (!/^[a-z_]+$/.test(s.key || '')) err(w, 'bad key');
    if (keys.has(s.key)) err(w, 'duplicate key');
    keys.set(s.key, s);
    if (typeof s.name !== 'string' || !/^[A-Za-z][A-Za-z ]{2,11}$/.test(s.name)) err(w, `bad name "${s.name}"`);
    if (names.has((s.name || '').toLowerCase())) err(w, 'duplicate name');
    names.add((s.name || '').toLowerCase());
    if (!Array.isArray(s.types) || s.types.length < 1 || s.types.length > 2 || s.types.some((t) => !types.includes(t))) err(w, `bad types ${JSON.stringify(s.types)}`);
    if (s.types && s.types.length === 2 && s.types[0] === s.types[1]) err(w, 'duplicate type');
    for (const k of STATS) if (!Number.isInteger(s.stats?.[k]) || s.stats[k] < 5 || s.stats[k] > 255) err(w, `bad stat ${k}`);
    if (!Array.isArray(s.abilities) || s.abilities.length < 1 || s.abilities.length > 2 || s.abilities.some((a) => !abilities.includes(a))) err(w, `bad abilities ${JSON.stringify(s.abilities)}`);
    if (!Array.isArray(s.evolves)) err(w, 'evolves must be array');
    if (![1, 2, 3].includes(s.stage)) err(w, 'bad stage');
    if (!Number.isInteger(s.catchRate) || s.catchRate < 3 || s.catchRate > 255) err(w, 'bad catchRate');
    if (!Number.isInteger(s.xp) || s.xp < 20 || s.xp > 400) err(w, 'bad xp');
    for (const f of ['growth', 'rarity', 'time', 'move', 'ride']) if (!E[f].includes(s[f])) err(w, `bad ${f} "${s[f]}"`);
    if (!Array.isArray(s.habitats) || (s.habitats.length < 1 && !s.story) || s.habitats.some((h) => !E.habitats.includes(h))) err(w, `bad habitats ${JSON.stringify(s.habitats)}`);
    if (!Array.isArray(s.levels) || s.levels.length !== 2 || !(s.levels[0] >= 1 && s.levels[1] <= 100 && s.levels[0] <= s.levels[1])) err(w, 'bad levels');
    if (typeof s.height !== 'number' || s.height < 0.25 || s.height > 4.5) err(w, 'bad height');
    if (typeof s.weight !== 'number' || s.weight <= 0) err(w, 'bad weight');
    if (typeof s.dex !== 'string' || s.dex.length < 20 || s.dex.length > 220) err(w, 'bad dex text length');
    const L = s.look || {};
    for (const f of ['plan', 'build', 'head', 'pattern', 'eyes', 'mouth', 'ears', 'head_extra', 'tail', 'back', 'arms', 'glow', 'aura']) if (!E[f].includes(L[f])) err(w, `bad look.${f} "${L[f]}"`);
    if (L.extras && (!Array.isArray(L.extras) || L.extras.some((x) => !EXTRAS.includes(x)))) err(w, `bad look.extras ${JSON.stringify(L.extras)}`);
    if (s.mega) {
      if (typeof s.mega.name !== 'string' || s.mega.name.length > 20) err(w, 'bad mega.name');
      if (!s.mega.stats || STATS.some((k) => !Number.isInteger(s.mega.stats[k]) || s.mega.stats[k] < s.stats[k])) err(w, 'bad mega.stats');
      if (s.mega.look?.extras && s.mega.look.extras.some((x) => !EXTRAS.includes(x))) err(w, 'bad mega.look.extras');
    }
    if (typeof L.cheeks !== 'boolean') err(w, 'look.cheeks must be boolean');
    const PROPS = ['leg', 'limbW', 'bw', 'bh', 'bl', 'hw', 'hh', 'hd', 'arm', 'neck', 'snout', 'ear', 'tail'];
    if (L.prop !== undefined && (typeof L.prop !== 'object' || Object.entries(L.prop).some(([k, v]) => !PROPS.includes(k) || typeof v !== 'number' || v < 0.6 || v > 1.6))) err(w, `bad look.prop ${JSON.stringify(L.prop)}`);
    if (L.dome !== undefined && ![0, 1, 2].includes(L.dome)) err(w, 'look.dome must be 0, 1 or 2');
    if (L.wings !== undefined && !WING_STYLES.includes(L.wings)) err(w, `bad look.wings "${L.wings}"`);
    if (L.wingScale !== undefined && (typeof L.wingScale !== 'number' || L.wingScale < 0.8 || L.wingScale > 2.6)) err(w, 'look.wingScale must be 0.8-2.6');
    for (const c of ['primary', 'secondary', 'accent', 'detail', 'eye']) if (!HEX.test(L.colors?.[c] || '')) err(w, `bad color ${c}`);
    if (L.shiny) for (const c of ['primary', 'secondary', 'accent']) if (!HEX.test(L.shiny[c] || '')) err(w, `bad shiny color ${c}`);
  });
  // evolution graph
  for (const s of list) {
    const w = `species(${s.key})`;
    for (const ev of s.evolves || []) {
      const t = keys.get(ev.to);
      if (!t) { err(w, `evolves to unknown ${ev.to}`); continue; }
      if (t.stage !== s.stage + 1) err(w, `evolves to ${ev.to} with stage ${t.stage}, expected ${s.stage + 1}`);
      if (t.family !== s.family) err(w, `family mismatch with ${ev.to}`);
      const methods = ['level', 'item', 'friendship'].filter((m) => ev[m] !== undefined);
      if (methods.length !== 1) err(w, 'evolution needs exactly one method');
      if (ev.level !== undefined && !(Number.isInteger(ev.level) && ev.level > 1 && ev.level <= 80)) err(w, 'bad evo level');
      if (ev.item !== undefined && !(typeof ev.item === 'string' && ev.item.endsWith('_crystal') && types.includes(ev.item.replace('_crystal', '')))) err(w, `bad evo item ${ev.item}`);
    }
    const fam = keys.get(s.family);
    if (!fam) err(w, `unknown family ${s.family}`);
    else if (fam.stage !== 1) err(w, 'family root must be stage 1');
    if (s.stage > 1 && !list.some((p) => (p.evolves || []).some((e) => e.to === s.key))) err(w, 'stage>1 but nothing evolves into it');
  }
  const starters = list.slice(0, 9);
  const want = ['flame', 'flame', 'flame', 'aqua', 'aqua', 'aqua', 'leaf', 'leaf', 'leaf'];
  starters.forEach((s, i) => { if (!s.types?.includes(want[i])) err(`species[${i}]`, `starter slot should include ${want[i]}`); if (s.rarity !== 'starter') err(`species[${i}]`, 'starter rarity'); });
  const plans = {};
  list.forEach((s) => { plans[s.look?.plan] = (plans[s.look?.plan] || 0) + 1; });
  for (const p of E.plan) if ((plans[p] || 0) < 2) warn.push(`plan ${p} only used ${plans[p] || 0} times`);
  return { plans };
}

export function validateMoves(list) {
  if (!Array.isArray(list)) return err('moves', 'not an array');
  const keys = new Set();
  const perType = {};
  list.forEach((m, i) => {
    const w = `moves[${i}](${m.key})`;
    if (!/^[a-z_]+$/.test(m.key || '')) err(w, 'bad key');
    if (keys.has(m.key)) err(w, 'duplicate key');
    keys.add(m.key);
    if (typeof m.name !== 'string' || m.name.length < 3 || m.name.length > 16) err(w, 'bad name');
    if (!types.includes(m.type)) err(w, 'bad type');
    perType[m.type] = (perType[m.type] || 0) + 1;
    if (!E.cat.includes(m.cat)) err(w, 'bad cat');
    if (!Number.isInteger(m.power) || m.power < 0 || m.power > 200) err(w, 'bad power');
    if (m.cat === 'status' && m.power !== 0) err(w, 'status move needs power 0');
    if (m.cat !== 'status' && m.power === 0 && !(m.effects || []).some((e) => e.e === 'fixed')) err(w, 'damaging move needs power');
    if (!Number.isInteger(m.acc) || m.acc < 0 || m.acc > 100) err(w, 'bad acc');
    if (!Number.isInteger(m.pp) || m.pp < 1 || m.pp > 40) err(w, 'bad pp');
    if (!Number.isInteger(m.prio) || m.prio < -3 || m.prio > 3) err(w, 'bad prio');
    if (![1, 2, 3, 4, 5].includes(m.tier)) err(w, 'bad tier');
    if (typeof m.contact !== 'boolean') err(w, 'bad contact');
    if (!E.fx.includes(m.fx)) err(w, `bad fx ${m.fx}`);
    if (typeof m.desc !== 'string' || m.desc.length < 8 || m.desc.length > 140) err(w, 'bad desc');
    if (!Array.isArray(m.effects)) err(w, 'effects must be array');
    for (const e of m.effects || []) {
      const ok = {
        burn: 1, poison: 1, toxic: 1, paralyze: 1, sleep: 1, freeze: 1, confuse: 1, flinch: 1,
        stat: 1, heal: 1, drain: 1, recoil: 1, multi: 1, crit: 1, protect: 1, fixed: 1, rest: 1, cure: 1, leech: 1, never_miss: 1,
      };
      if (!ok[e.e]) { err(w, `unknown effect ${e.e}`); continue; }
      if (['burn', 'poison', 'toxic', 'paralyze', 'sleep', 'freeze', 'confuse', 'flinch'].includes(e.e) && !(e.chance >= 1 && e.chance <= 100)) err(w, `${e.e} needs chance`);
      if (e.e === 'stat') {
        if (!['self', 'foe'].includes(e.target)) err(w, 'stat target');
        if (!e.stats || !Object.keys(e.stats).length || Object.entries(e.stats).some(([k, v]) => ![...STATS.slice(1), 'acc', 'eva'].includes(k) || !Number.isInteger(v) || v === 0 || Math.abs(v) > 3)) err(w, 'stat stats');
        if (!(e.chance >= 1 && e.chance <= 100)) err(w, 'stat chance');
      }
      if (['heal', 'drain', 'recoil'].includes(e.e) && !(e.ratio > 0 && e.ratio <= 1)) err(w, `${e.e} ratio`);
      if (e.e === 'multi' && !(e.min >= 2 && e.max >= e.min && e.max <= 5)) err(w, 'multi range');
    }
  });
  for (const t of types) if ((perType[t] || 0) < 7) err('moves', `type ${t} has only ${perType[t] || 0} moves (need >= 7)`);
  return { perType };
}

if (process.argv[1] && process.argv[1].endsWith('validate-data.mjs')) {
  let info = {};
  if (which === 'species' || which === 'all') info.species = validateSpecies(D('species.json'));
  if (which === 'moves' || which === 'all') info.moves = validateMoves(D('moves.json'));
  console.log(JSON.stringify(info));
  warn.forEach((w) => console.log('WARN', w));
  if (errors.length) {
    console.log(errors.slice(0, 80).join('\n'));
    console.log(`\n${errors.length} error(s)`);
    process.exit(1);
  }
  console.log('OK');
}
