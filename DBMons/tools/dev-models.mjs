// Dev loop: build sample (or selected) creatures and render a contact sheet.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { buildCreature } from './model/plans.mjs';
import { packAndPaint, toGeometryJSON } from './model/model.mjs';
import { makePainter } from './model/paint.mjs';
import { writeJSON, previewMaps } from './lib/util.mjs';
import { SAMPLES } from './samples.mjs';
import { withRenderer } from './preview/shoot.mjs';
import { buildAnimations } from './anim/animations.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'build/dev');
const which = process.argv[2];
let specs = SAMPLES;
if (which && which.endsWith('.json')) specs = JSON.parse(fs.readFileSync(which, 'utf8'));
else if (which && which !== 'samples') {
  const all = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/species.json'), 'utf8'));
  if (/[a-z]/.test(which)) { const ks = which.split(','); specs = ks.map((k) => all.find((s) => s.key === k)).filter(Boolean); }
  else { const [a, b] = which.split('-').map(Number); specs = all.filter((s) => s.id >= a && s.id <= (b || a)); }
}
fs.rmSync(OUT, { recursive: true, force: true });
const items = [];
for (const spec of specs) {
  const { model, S, meta } = buildCreature(spec);
  const { img, W, H } = packAndPaint(model, makePainter({ pal: S.pal, look: S.look, seed: S.seed }));
  const geo = toGeometryJSON(model, `geometry.dbmon.${spec.key}`, W, H);
  const gp = path.join(OUT, `${spec.key}.geo.json`), tp = path.join(OUT, `${spec.key}.png`), ap = path.join(OUT, `${spec.key}.anim.json`);
  writeJSON(gp, geo);
  img.save(tp);
  { const pm = previewMaps(img); pm.col.save(tp.replace(/\.png$/, '.prev.png')); pm.emi.save(tp.replace(/\.png$/, '.emi.png')); }
  let anim = null;
  try { anim = buildAnimations(spec, meta, model); writeJSON(ap, anim); } catch (e) { if (!String(e.message).includes('Cannot find')) console.log('anim', spec.key, e.message); }
  items.push({ spec, gp, tp, ap: anim ? ap : null, meta, W, H });
  console.log(spec.key.padEnd(12), meta.plan.padEnd(8), `tex ${W}x${H}`, `bones ${model.bones.length}`, `k=${S.k.toFixed(2)}`);
}
const mode = process.argv[3] || 'still';
await withRenderer(async (R) => {
  for (const it of items) {
    await R.set(it.gp, it.tp, it.ap);
    const play = it.ap ? [{ name: 'idle' }, { name: 'blink' }] : [];
    fs.writeFileSync(path.join(OUT, `${it.spec.key}_r.png`), await R.frame({ play, t: 0.3, size: 384 }));
  }
});
const files = items.map((it) => path.join(OUT, `${it.spec.key}_r.png`));
execFileSync('montage', [...files, '-tile', process.env.TILE || '4x', '-geometry', process.env.GEOM || '+4+4', '-background', '#bcd8ee', path.join(OUT, 'sheet.png')]);
console.log('sheet', path.join(OUT, 'sheet.png'));
