// Whole-roster contact sheets for design review: every species from the front 3/4 and the back 3/4.
//   node tools/roster-sheet.mjs [front|back|both] [from-to]  -> build/roster/roster_<view>_<n>.jpg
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
const OUT = process.env.DBM_OUT ? path.resolve(process.env.DBM_OUT) : path.join(ROOT, 'build/roster');
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (/^roster_.*\.jpg$/.test(f) || f === 'tmp') fs.rmSync(path.join(OUT, f), { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const mode = process.argv[2] || 'both';
const [a, b] = (process.argv[3] || '1-999').split('-').map(Number);
const all = previewSpecies().filter((s) => s.id >= a && s.id <= b);
const VIEWS = { front: [0.7, 0.3, -1], back: [-0.6, 0.35, 1] };
const views = mode === 'both' ? ['front', 'back'] : [mode];
const SZ = 150, COLS = 12, PER = 60;
const FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
await withRenderer(async (R) => {
  for (const spec of all) {
    const { model, S, meta } = buildCreature(spec);
    const { img, W, H } = packAndPaint(model, makePainter({ pal: S.pal, look: S.look, seed: S.seed }));
    const tmp = path.join(OUT, 'tmp'); fs.mkdirSync(tmp, { recursive: true });
    const gp = path.join(tmp, `${spec.key}.geo.json`), tp = path.join(tmp, `${spec.key}.png`), ap = path.join(tmp, `${spec.key}.anim.json`);
    writeJSON(gp, toGeometryJSON(model, `geometry.dbmon.${spec.key}`, W, H)); img.save(tp);
    const pm = previewMaps(img); pm.col.save(tp.replace(/\.png$/, '.prev.png')); pm.emi.save(tp.replace(/\.png$/, '.emi.png'));
    writeJSON(ap, buildAnimations(spec, meta, model));
    await R.set(gp, tp, ap);
    for (const v of views) {
      const f = path.join(OUT, `${v}_${String(spec.id).padStart(3, '0')}.png`);
      fs.writeFileSync(f, await R.frame({ play: [{ name: 'idle' }, { name: 'blink' }], t: 0.3, size: SZ, view: VIEWS[v], bg: '#c8d8e8' }));
      execFileSync('convert', [f, '-gravity', 'south', '-font', FONT, '-pointsize', '11', '-fill', '#203040', '-annotate', '+0+2', `${spec.id} ${spec.name}`, f]);
    }
  }
});
for (const v of views) {
  const files = fs.readdirSync(OUT).filter((f) => f.startsWith(v + '_')).sort();
  for (let i = 0; i < files.length; i += PER) {
    const out = path.join(OUT, `roster_${v}_${i / PER + 1}.jpg`);
    execFileSync('montage', [...files.slice(i, i + PER).map((f) => path.join(OUT, f)), '-tile', `${COLS}x`, '-geometry', `${SZ}x${SZ}+0+0`, '-background', '#c8d8e8', '-quality', '88', out]);
    console.log(out);
  }
  files.forEach((f) => fs.rmSync(path.join(OUT, f)));
}
fs.rmSync(path.join(OUT, 'tmp'), { recursive: true, force: true });
