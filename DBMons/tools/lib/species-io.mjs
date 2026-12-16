// Read/write data/species.json in its house format: one species per line.
import fs from 'node:fs';
export const SPECIES_FILE = new URL('../../data/species.json', import.meta.url);
export const readSpecies = () => JSON.parse(fs.readFileSync(SPECIES_FILE, 'utf8'));
export const writeSpecies = (list) => fs.writeFileSync(SPECIES_FILE, '[\n' + list.map((s) => '  ' + JSON.stringify(s)).join(',\n') + '\n]\n');

/**
 * Species for the preview tools, with optional look patches applied in memory (nothing is written):
 *   DBM_PATCH=build/dev/patches/a.json,b.json node tools/views.mjs key
 * A patch file maps species keys to partial looks: { "duskit": { "ears": "tuft", "prop": { "leg": 0.9 } } }.
 * colors / prop objects are merged; every other field replaces the old value.
 */
export function previewSpecies() {
  const all = readSpecies();
  for (const f of (process.env.DBM_PATCH || '').split(',').filter(Boolean)) applyLookPatch(all, JSON.parse(fs.readFileSync(f, 'utf8')));
  return all;
}
export function applyLookPatch(all, patch) {
  for (const [key, part] of Object.entries(patch)) {
    const s = all.find((x) => x.key === key);
    if (!s) throw new Error(`patch: unknown species ${key}`);
    const look = { ...s.look };
    for (const [k, v] of Object.entries(part)) look[k] = (k === 'colors' || k === 'prop') && v && typeof v === 'object' ? { ...(look[k] || {}), ...v } : v;
    s.look = look;
  }
  return all;
}
