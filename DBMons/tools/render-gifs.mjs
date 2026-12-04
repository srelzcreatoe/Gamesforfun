// Animated GIF previews: each species plays idle, walk and attack (from build/icons-src, made by render-icons.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { withRenderer } from './preview/shoot.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'build/icons-src'), OUT = path.join(ROOT, 'build/gifs'), TMP = path.join(ROOT, 'build/gif-frames');
const keys = (process.argv[2] || 'kindlekid,cinderhorn,calderam,tusklet,tidetusk,narvaliant,budfawn,bloomstag,antlarbor').split(',');
fs.mkdirSync(OUT, { recursive: true });
const SEQ = [['idle', 1.6], ['walk', 1.6], ['attack', 1.0], ['happy', 1.2]];
const FPS = 15;
await withRenderer(async (R) => {
  for (const k of keys) {
    fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
    await R.set(path.join(SRC, `${k}.geo.json`), path.join(SRC, `${k}.png`), path.join(SRC, `${k}.anim.json`));
    let n = 0;
    for (const [anim, dur] of SEQ) for (let t = 0; t < dur; t += 1 / FPS) {
      const play = [{ name: anim, time: t }, { name: 'blink', time: t + n / FPS }];
      if (anim !== 'idle') play.push({ name: 'idle', time: t, weight: anim === 'walk' ? 0 : 0.4 });
      const ang = 0.9 + Math.sin(n / 40) * 0.25;
      const buf = await R.frame({ play, t: n / FPS, size: 320, view: [Math.sin(ang), 0.38, -Math.cos(ang)], bg: '#bcd8ee', Q: anim === 'walk' ? { modified_move_speed: 1 } : { modified_move_speed: 0 } });
      fs.writeFileSync(path.join(TMP, `f${String(n++).padStart(4, '0')}.png`), buf);
    }
    execFileSync('convert', ['-delay', String(Math.round(100 / FPS)), '-loop', '0', path.join(TMP, 'f*.png'), '-layers', 'Optimize', path.join(OUT, `${k}.gif`)]);
    console.log(k, n, 'frames', (fs.statSync(path.join(OUT, `${k}.gif`)).size / 1024).toFixed(0), 'KiB');
  }
});
fs.rmSync(TMP, { recursive: true, force: true });
