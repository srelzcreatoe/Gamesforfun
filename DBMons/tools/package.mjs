// Package the built packs as DBMon.mcaddon (both packs) plus individual .mcpack files in dist/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKS = path.join(ROOT, 'build/packs'), DIST = path.join(ROOT, 'dist');
fs.mkdirSync(DIST, { recursive: true });
const zip = (out, cwd, entries) => { fs.rmSync(out, { force: true }); execFileSync('zip', ['-q', '-r', '-X', out, ...entries], { cwd }); };
zip(path.join(DIST, 'DBMon.mcaddon'), PACKS, ['DBMon_BP', 'DBMon_RP']);
zip(path.join(DIST, 'DBMon_BP.mcpack'), path.join(PACKS, 'DBMon_BP'), ['.']);
zip(path.join(DIST, 'DBMon_RP.mcpack'), path.join(PACKS, 'DBMon_RP'), ['.']);
for (const f of fs.readdirSync(DIST)) console.log(`${f.padEnd(20)} ${(fs.statSync(path.join(DIST, f)).size / 1048576).toFixed(2)} MiB`);
