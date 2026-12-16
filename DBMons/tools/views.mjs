// Four-angle model sheets for design review: node tools/views.mjs key1,key2,...  -> build/dev/views_<key>.png
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { buildCreature } from './model/plans.mjs';
import { packAndPaint, toGeometryJSON } from './model/model.mjs';
import { makePainter } from './model/paint.mjs';
import { writeJSON, previewMaps } from './lib/util.mjs';
import { buildAnimations } from './anim/animations.mjs';
import { withRenderer } from './preview/shoot.mjs';
import { previewSpecies } from './lib/species-io.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.DBM_OUT ? path.resolve(process.env.DBM_OUT) : path.join(ROOT, 'build/dev');
fs.mkdirSync(OUT, { recursive: true });
const all = previewSpecies();
const keys = (process.argv[2] || 'monklet').split(',');
const VIEWS = [[0, 0.15, -1], [0.75, 0.35, -1], [1, 0.2, 0], [0.4, 0.3, 1]];
const items = keys.map((k) => {
  const spec = all.find((s) => s.key === k);
  const { model, S, meta } = buildCreature(spec);
  const { img, W, H } = packAndPaint(model, makePainter({ pal: S.pal, look: S.look, seed: S.seed }));
  const gp = path.join(OUT, `${k}.geo.json`), tp = path.join(OUT, `${k}.png`), ap = path.join(OUT, `${k}.anim.json`);
  writeJSON(gp, toGeometryJSON(model, `geometry.dbmon.${k}`, W, H)); img.save(tp);
  const pm = previewMaps(img); pm.col.save(tp.replace(/\.png$/, '.prev.png')); pm.emi.save(tp.replace(/\.png$/, '.emi.png'));
  writeJSON(ap, buildAnimations(spec, meta, model));
  return { k, gp, tp, ap };
});
await withRenderer(async (R) => {
  for (const it of items) {
    await R.set(it.gp, it.tp, it.ap);
    const files = [];
    for (const [i, v] of VIEWS.entries()) {
      const f = path.join(OUT, `${it.k}_v${i}.png`);
      fs.writeFileSync(f, await R.frame({ play: [{ name: 'idle' }, { name: 'blink' }], t: 0.3, size: 300, view: v, bg: '#c8d8e8' }));
      files.push(f);
    }
    execFileSync('convert', [...files, '+append', path.join(OUT, `views_${it.k}.png`)]);
    files.forEach((f) => fs.rmSync(f));
  }
});
if (items.length > 1) execFileSync('convert', [...items.map((it) => path.join(OUT, `views_${it.k}.png`)), '-append', path.join(OUT, 'views_sheet.png')]);
console.log('views ->', items.length > 1 ? 'build/dev/views_sheet.png' : `build/dev/views_${items[0].k}.png`);
