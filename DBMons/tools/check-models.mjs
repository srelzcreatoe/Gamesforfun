// Runs the rig checker over every species and prints a summary.
import fs from 'node:fs';
import { buildCreature } from './model/plans.mjs';
import { checkModel } from './model/check.mjs';
const all = JSON.parse(fs.readFileSync(new URL('../data/species.json', import.meta.url), 'utf8'));
const only = process.argv[2];
const counts = {};
let bad = 0;
for (const spec of all) {
  if (only && !only.split(',').includes(spec.key) && !only.split(',').includes(spec.look.plan)) continue;
  const { model } = buildCreature(spec);
  const iss = checkModel(model);
  if (iss.length) { bad++; console.log(spec.id, spec.key.padEnd(12), spec.look.plan.padEnd(8), iss.map((i) => `${i.kind}:${i.bone}`).join(' ')); }
  for (const i of iss) { const k = `${i.kind}:${i.bone.replace(/\d+/g, '#')}`; counts[k] = (counts[k] || 0) + 1; }
}
console.log('\nspecies with issues:', bad);
console.log(Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('\n'));
