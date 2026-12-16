// Face close-up sheet for design review: node tools/faces.mjs key1,key2,... -> build/dev/faces.png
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
const OUT = process.env.DBM_OUT ? path.resolve(process.env.DBM_OUT, 'faces') : path.join(ROOT, 'build/dev/faces');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const all = previewSpecies();
const keys = (process.argv[2] || 'monklet').split(',');
const out = process.argv[3] || path.join(process.env.DBM_OUT ? path.resolve(process.env.DBM_OUT) : path.join(ROOT, 'build/dev'), 'faces.png');
const FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
await withRenderer(async (R) => {
  const tiles = [];
  for (const k of keys) {
    const spec = all.find((s) => s.key === k);
    const { model, S, meta } = buildCreature(spec);
    const { img, W, H } = packAndPaint(model, makePainter({ pal: S.pal, look: S.look, seed: S.seed }));
    const gp = path.join(OUT, `${k}.geo.json`), tp = path.join(OUT, `${k}.png`), ap = path.join(OUT, `${k}.anim.json`);
    writeJSON(gp, toGeometryJSON(model, `geometry.dbmon.${k}`, W, H)); img.save(tp);
    const pm = previewMaps(img); pm.col.save(tp.replace(/\.png$/, '.prev.png')); pm.emi.save(tp.replace(/\.png$/, '.emi.png'));
    writeJSON(ap, buildAnimations(spec, meta, model));
    await R.set(gp, tp, ap);
    const a = path.join(OUT, `${k}_a.png`), b = path.join(OUT, `${k}_b.png`);
    fs.writeFileSync(a, await R.frame({ play: [{ name: 'idle' }, { name: 'blink' }], t: 0.3, size: 260, view: [0.0, 0.1, -1], zoom: 1.0, bg: '#c8d8e8' }));
    fs.writeFileSync(b, await R.frame({ play: [{ name: 'idle' }, { name: 'blink' }], t: 0.3, size: 260, view: [0.75, 0.3, -1], bg: '#c8d8e8' }));
    const t = path.join(OUT, `${k}_t.png`);
    execFileSync('convert', [a, b, '+append', '-gravity', 'south', '-background', '#c8d8e8', '-splice', '0x22', '-font', FONT, '-pointsize', '16', '-fill', '#203040', '-annotate', '+0+2', `${spec.id} ${spec.name}`, t]);
    tiles.push(t);
  }
  const rows = [];
  for (let i = 0; i < tiles.length; i += 3) {
    const r = path.join(OUT, `row${i}.png`);
    execFileSync('convert', [...tiles.slice(i, i + 3), '+append', r]);
    rows.push(r);
  }
  execFileSync('convert', [...rows, '-background', '#c8d8e8', '-append', out]);
});
console.log('faces ->', out);
