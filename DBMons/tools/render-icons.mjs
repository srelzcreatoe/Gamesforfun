// Render a portrait icon of every species (transparent PNG) for menus, the Dex and the chat glyph font,
// plus contact sheets of every species. Output: build/gen/icons/<key>.png (cached by the UI generator).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { buildCreature } from './model/plans.mjs';
import { packAndPaint, toGeometryJSON } from './model/model.mjs';
import { makePainter } from './model/paint.mjs';
import { writeJSON, previewMaps } from './lib/util.mjs';
import { withRenderer } from './preview/shoot.mjs';
import { buildAnimations } from './anim/animations.mjs';
import { codeHash, iconStamp, readStamps, writeStamps } from './lib/iconstamp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'build/icons-src'), OUT = path.join(ROOT, 'build/gen/icons'), SHOTS = path.join(ROOT, 'build/gallery');
fs.mkdirSync(SRC, { recursive: true }); fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(SHOTS, { recursive: true });
const all = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/species.json'), 'utf8'));
const only = process.argv[2] ? process.argv[2].split(',') : null;
const specs = only ? all.filter((s) => only.includes(s.key)) : all;
const items = specs.map((spec) => {
  const { model, S, meta } = buildCreature(spec);
  const { img, W, H } = packAndPaint(model, makePainter({ pal: S.pal, look: S.look, seed: S.seed }));
  const gp = path.join(SRC, `${spec.key}.geo.json`), tp = path.join(SRC, `${spec.key}.png`), ap = path.join(SRC, `${spec.key}.anim.json`);
  writeJSON(gp, toGeometryJSON(model, `geometry.dbmon.${spec.key}`, W, H));
  img.save(tp);
  const pm = previewMaps(img); pm.col.save(tp.replace(/\.png$/, '.prev.png')); pm.emi.save(tp.replace(/\.png$/, '.emi.png'));
  writeJSON(ap, buildAnimations(spec, meta, model));
  return { spec, gp, tp, ap };
});
const t0 = Date.now();
await withRenderer(async (R) => {
  for (const it of items) {
    await R.set(it.gp, it.tp, it.ap);
    const play = [{ name: 'idle' }, { name: 'blink' }];
    fs.writeFileSync(path.join(OUT, `${it.spec.key}.png`), await R.frame({ play, t: 0.3, size: 128, view: [0.55, 0.28, -1], zoom: 1.12, shadowOn: false }));
    fs.writeFileSync(path.join(SHOTS, `${String(it.spec.id).padStart(3, '0')}_${it.spec.key}.png`), await R.frame({ play, t: 0.3, size: 256, view: [0.75, 0.42, -1], zoom: 1 }));
  }
});
const code = codeHash(ROOT), stamps = readStamps(ROOT);
for (const it of items) stamps[it.spec.key] = iconStamp(code, it.spec);
writeStamps(ROOT, stamps);
console.log(`rendered ${items.length} icons in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (!only && !process.env.DBM_NO_SHEETS) {
  // contact sheets: 50 per sheet with names
  const files = fs.readdirSync(SHOTS).filter((f) => /^\d{3}_/.test(f)).sort();
  for (let s = 0; s < files.length; s += 50) {
    const args = [];
    for (const f of files.slice(s, s + 50)) { const [id, key] = f.replace('.png', '').split('_'); const sp = all.find((x) => x.key === key); args.push('-label', `#${Number(id)} ${sp.name}`, path.join(SHOTS, f)); }
    execFileSync('montage', [...args, '-tile', '10x', '-geometry', '200x200+4+4', '-pointsize', '15', '-background', '#bcd8ee', path.join(SHOTS, `sheet_${s / 50 + 1}.png`)]);
  }
  console.log('gallery sheets in', SHOTS);
}
