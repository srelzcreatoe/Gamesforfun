// Build the Dex gallery page (build/site): index.html + dex.json + species portraits + starter GIFs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'build/site');
const rd = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
const species = rd('species.json'), types = rd('types.json'), items = rd('items.json'), L = rd('league.json');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'icons'), { recursive: true }); fs.mkdirSync(path.join(OUT, 'gifs'), { recursive: true });
const starters = [['kindlekid', 'cinderhorn', 'calderam'], ['tusklet', 'tidetusk', 'narvaliant'], ['budfawn', 'bloomstag', 'antlarbor']];
const dex = {
  species: species.map((s) => ({ id: s.id, key: s.key, name: s.name, types: s.types, rarity: s.rarity, family: s.family, evolves: s.evolves, dex: s.dex, height: s.height, weight: s.weight, habitats: s.habitats, ride: s.ride, stats: s.stats })),
  types: Object.fromEntries(Object.entries(types.types).map(([k, v]) => [k, { name: v.name, color: v.color }])),
  typeOrder: types.order,
  items: Object.fromEntries(items.filter((i) => i.cat === 'crystal').map((i) => [i.key, i.name])),
  starters,
  gyms: L.gyms.map((g) => ({ gym: g.gym, leader: g.leader, type: g.type, badge: g.badge, levels: g.levels })),
  elite: L.elite.map((e) => ({ name: e.name, type: e.type })),
  champion: L.champion.name,
};
fs.writeFileSync(path.join(OUT, 'dex.json'), JSON.stringify(dex));
for (const s of species) fs.copyFileSync(path.join(ROOT, 'build/gen/icons', `${s.key}.png`), path.join(OUT, 'icons', `${s.key}.png`));
for (const k of starters.flat()) fs.copyFileSync(path.join(ROOT, 'docs/previews', `${k}.gif`), path.join(OUT, 'gifs', `${k}.gif`));
fs.copyFileSync(path.join(ROOT, 'tools/site/index.html'), path.join(OUT, 'index.html'));
console.log('site files:', fs.readdirSync(OUT).length, '+', species.length, 'icons +', starters.flat().length, 'gifs');
