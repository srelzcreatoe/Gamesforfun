// Package the built packs as DBMons.mcaddon (both packs) plus individual .mcpack files in dist/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKS = path.join(ROOT, 'build/packs'), DIST = path.join(ROOT, 'dist');
fs.mkdirSync(DIST, { recursive: true });
const zip = (out, cwd, entries) => { fs.rmSync(out, { force: true }); execFileSync('zip', ['-q', '-r', '-X', out, ...entries], { cwd }); };
zip(path.join(DIST, 'DBMons.mcaddon'), PACKS, ['DBMons_BP', 'DBMons_RP']);
zip(path.join(DIST, 'DBMons_BP.mcpack'), path.join(PACKS, 'DBMons_BP'), ['.']);
zip(path.join(DIST, 'DBMons_RP.mcpack'), path.join(PACKS, 'DBMons_RP'), ['.']);
for (const f of fs.readdirSync(DIST)) console.log(`${f.padEnd(20)} ${(fs.statSync(path.join(DIST, f)).size / 1048576).toFixed(2)} MiB`);
