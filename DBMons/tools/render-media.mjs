// Progress videos and sheets for the README / sharing (needs build/icons-src from render-icons.mjs and a built RP).
//   node tools/render-media.mjs [starters|megas|all]
// Output (build/media):
//   starters.mp4 / starters_sheet.png - every starter line, three stages side by side
//   megas.mp4    / megas_sheet.png    - each Mega (and Voidmind's Shadow form): base form, flash, Mega form
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { Img, previewMaps } from './lib/util.mjs';
import { withRenderer } from './preview/shoot.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'build/icons-src'), RP = path.join(ROOT, 'build/packs/DBMon_RP');
const OUT = path.join(ROOT, 'build/media'), TMP = path.join(OUT, 'tmp'), MSRC = path.join(OUT, 'src');
const what = process.argv[2] || 'all';
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(MSRC, { recursive: true });
const SPECIES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/species.json'), 'utf8'));
const TYPES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/types.json'), 'utf8')).types;
const BY = Object.fromEntries(SPECIES.map((s) => [s.key, s]));
const FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
const FPS = 20;
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const typeColor = (t) => TYPES[t]?.color || '#888888';
const im = (args) => execFileSync('convert', args);
const fresh = (d) => { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); };
const encode = (dir, file) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, 'c%05d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-preset', 'slow', '-movflags', '+faststart', file]);
const base = (k) => ({ geo: path.join(SRC, `${k}.geo.json`), tex: path.join(SRC, `${k}.png`), anim: path.join(SRC, `${k}.anim.json`) });
/** Mega assets come from the built resource pack; the renderer wants .prev/.emi maps next to the texture. */
function megaSrc(k) {
  const geo = path.join(MSRC, `${k}_mega.geo.json`), tex = path.join(MSRC, `${k}_mega.png`);
  fs.copyFileSync(path.join(RP, `models/entity/dbmon/${k}_mega.geo.json`), geo);
  const img = Img.load(path.join(RP, `textures/entity/dbmon/${k}_mega.png`));
  img.save(tex);
  const pm = previewMaps(img); pm.col.save(tex.replace(/\.png$/, '.prev.png')); pm.emi.save(tex.replace(/\.png$/, '.emi.png'));
  return { geo, tex, anim: path.join(SRC, `${k}.anim.json`) };
}
const play = (anim, t, n) => {
  const p = [{ name: anim, time: t }, { name: 'blink', time: n / FPS }];
  if (anim !== 'idle') p.push({ name: 'idle', time: t, weight: 0.4 });
  return p;
};
const view = (n, speed = 0.018) => { const a = 0.55 + n * speed; return [Math.sin(a), 0.32, -Math.cos(a)]; };

async function starters(R) {
  const lines = SPECIES.filter((s) => s.rarity === 'starter' && s.stage === 1).map((s) => {
    const chain = [s.key];
    while (chain.length < 3 && BY[chain[chain.length - 1]].evolves?.length) chain.push(BY[chain[chain.length - 1]].evolves[0].to);
    return chain;
  });
  const S = 360, PER = Math.round(2.6 * FPS);
  fresh(TMP);
  const frames = [];
  for (const [li, chain] of lines.entries()) {
    for (const [si, k] of chain.entries()) {
      const a = base(k);
      await R.set(a.geo, a.tex, a.anim);
      for (let n = 0; n < PER; n++) {
        const t = n / FPS;
        const anim = n > PER * 0.62 ? 'attack' : 'idle';
        const buf = await R.frame({ play: play(anim, anim === 'attack' ? t - PER * 0.62 / FPS : t, n), t, size: S, view: view(n + li * 7), zoom: 0.92 });
        fs.writeFileSync(path.join(TMP, `l${li}_s${si}_${n}.png`), buf);
      }
    }
    const sp = BY[chain[0]];
    const c1 = typeColor(sp.types[0]), c2 = typeColor(sp.types[1] || sp.types[0]);
    const names = chain.map((k) => BY[k].name).join('  >  ');
    const types = sp.types.map(title).join(' / ');
    const sig = BY[chain[2]]?.signature ? `  -  signature: ${BY[chain[2]].signature.split('_').map(title).join(' ')}` : '';
    const bg = path.join(TMP, `bg${li}.png`);
    im(['-size', '1080x460', `gradient:${c1}-${c2}`, '-fill', '#00000055', '-draw', 'rectangle 0,380 1080,460', '-font', FONT, '-pointsize', '28', '-fill', 'white', '-gravity', 'south', '-annotate', '+0+40', names, '-pointsize', '17', '-fill', '#ffffffcc', '-annotate', `+0+12`, `${types}${sig}`, bg]);
    for (let n = 0; n < PER; n++) frames.push({ li, n, chain });
    console.log(`starter line ${li + 1}/${lines.length}: ${names}`);
  }
  let i = 0;
  const COMP = path.join(TMP, 'comp'); fresh(COMP);
  for (const f of frames) {
    const args = [path.join(TMP, `bg${f.li}.png`)];
    f.chain.forEach((_, si) => args.push(path.join(TMP, `l${f.li}_s${si}_${f.n}.png`), '-geometry', `+${si * 360}+20`, '-composite'));
    args.push(path.join(COMP, `c${String(i++).padStart(5, '0')}.png`));
    im(args);
  }
  encode(COMP, path.join(OUT, 'starters.mp4'));
  // contact sheet: a still of every line (first frame of each attack pose)
  const stills = lines.map((_, li) => path.join(COMP, `c${String(li * PER + Math.round(PER * 0.8)).padStart(5, '0')}.png`));
  const rows = [];
  for (let r = 0; r < stills.length; r += 2) { const o = path.join(TMP, `row${r}.png`); im([...stills.slice(r, r + 2), '-resize', '540x230', '+append', o]); rows.push(o); }
  im([...rows, '-append', path.join(OUT, 'starters_sheet.png')]);
  console.log('starters.mp4', (fs.statSync(path.join(OUT, 'starters.mp4')).size / 1048576).toFixed(1), 'MiB');
}

async function megas(R) {
  const list = SPECIES.filter((s) => s.mega).map((s) => s.key);
  const S = 540, A = Math.round(1.3 * FPS), B = Math.round(1.7 * FPS);
  fresh(TMP);
  const COMP = path.join(TMP, 'comp'); fresh(COMP);
  let i = 0;
  const stills = [];
  for (const [mi, k] of list.entries()) {
    const sp = BY[k], mg = sp.mega;
    const shadow = mg.form === 'shadow';
    const c1 = typeColor(sp.types[0]), c2 = shadow ? '#1a0a24' : '#fff2b0';
    const bgA = path.join(TMP, `a${mi}.png`), bgB = path.join(TMP, `b${mi}.png`);
    const label = (file, from, to, text, sub) => im(['-size', `${S}x${S + 70}`, `gradient:${from}-${to}`, '-fill', '#00000066', '-draw', `rectangle 0,${S} ${S},${S + 70}`, '-font', FONT, '-pointsize', '26', '-fill', 'white', '-gravity', 'south', '-annotate', '+0+30', text, '-pointsize', '15', '-fill', '#ffffffcc', '-annotate', '+0+10', sub, file]);
    label(bgA, '#d8e4f0', c1, sp.name, sp.types.map(title).join(' / '));
    label(bgB, shadow ? '#5a2a7a' : '#ffffff', shadow ? '#0a0610' : c1, mg.name, shadow ? 'Shadow Form' : 'Mega Evolution');
    const a = base(k);
    await R.set(a.geo, a.tex, a.anim);
    for (let n = 0; n < A; n++) {
      const buf = await R.frame({ play: play('idle', n / FPS, n), t: n / FPS, size: S, view: view(n, 0.02), zoom: 0.95 });
      const raw = path.join(TMP, 'raw.png'); fs.writeFileSync(raw, buf);
      const flash = n > A - 6 ? (n - (A - 6)) / 6 : 0;
      im([bgA, raw, '-composite', ...(flash ? ['-fill', shadow ? '#8a2be2' : 'white', '-colorize', String(Math.round(flash * 90))] : []), path.join(COMP, `c${String(i++).padStart(5, '0')}.png`)]);
    }
    const m = megaSrc(k);
    await R.set(m.geo, m.tex, m.anim);
    for (let n = 0; n < B; n++) {
      const anim = n < B * 0.55 ? 'happy' : 'attack';
      const t = anim === 'happy' ? n / FPS : (n - B * 0.55) / FPS;
      const buf = await R.frame({ play: play(anim, t, n), t: n / FPS, size: S, view: view(A + n, 0.02), zoom: 0.88 });
      const raw = path.join(TMP, 'raw.png'); fs.writeFileSync(raw, buf);
      const flash = n < 6 ? 1 - n / 6 : 0;
      const out = path.join(COMP, `c${String(i++).padStart(5, '0')}.png`);
      im([bgB, raw, '-composite', ...(flash ? ['-fill', shadow ? '#8a2be2' : 'white', '-colorize', String(Math.round(flash * 90))] : []), out]);
      if (n === Math.round(B * 0.4)) stills.push(out);
    }
    console.log(`mega ${mi + 1}/${list.length}: ${mg.name}`);
  }
  encode(COMP, path.join(OUT, 'megas.mp4'));
  const rows = [];
  for (let r = 0; r < stills.length; r += 6) { const o = path.join(TMP, `row${r}.png`); im([...stills.slice(r, r + 6), '-resize', '270x305', '+append', o]); rows.push(o); }
  im([...rows, '-append', path.join(OUT, 'megas_sheet.png')]);
  console.log('megas.mp4', (fs.statSync(path.join(OUT, 'megas.mp4')).size / 1048576).toFixed(1), 'MiB');
}

await withRenderer(async (R) => {
  if (what === 'starters' || what === 'all') await starters(R);
  if (what === 'megas' || what === 'all') await megas(R);
});
fs.rmSync(TMP, { recursive: true, force: true });
