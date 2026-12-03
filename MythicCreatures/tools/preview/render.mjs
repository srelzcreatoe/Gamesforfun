// Renders preview sheets of every Mythic Creatures entity with headless Chromium.
// usage: node preview/render.mjs <resource_pack_dir> <out_dir> [entity_name ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const [rpDir, outDir, ...only] = process.argv.slice(2);
if (!rpDir || !outDir) {
  console.error('usage: node preview/render.mjs <rp_dir> <out_dir> [names...]');
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const geos = {};
for (const f of fs.readdirSync(path.join(rpDir, 'models/entity'))) {
  const g = readJson(path.join(rpDir, 'models/entity', f));
  for (const d of g['minecraft:geometry']) geos[d.description.identifier] = g;
}
const anims = {};
for (const f of fs.readdirSync(path.join(rpDir, 'animations'))) {
  Object.assign(anims, readJson(path.join(rpDir, 'animations', f)).animations);
}
const poses = readJson(process.env.POSES || path.join(here, 'poses.json'));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 520 } });
await page.setContent('<html><body style="margin:0"><canvas id="c"></canvas></body></html>');
await page.addScriptTag({ path: path.join(here, '../node_modules/three/build/three.min.js') });
await page.addScriptTag({ path: path.join(here, 'viewer.js') });
page.on('console', (m) => { if (m.type() === 'error') console.error('[page]', m.text()); });

let failures = 0;
for (const f of fs.readdirSync(path.join(rpDir, 'entity'))) {
  const ce = readJson(path.join(rpDir, 'entity', f))['minecraft:client_entity'].description;
  const name = ce.identifier.split(':')[1];
  if (only.length && !only.includes(name)) continue;
  const geoId = ce.geometry.default;
  const texPath = path.join(rpDir, ce.textures.default + '.png');
  const animMap = {};
  const prefix = `animation.mythic.${name}.`;
  for (const [full, a] of Object.entries(anims)) if (full.startsWith(prefix)) animMap[full.slice(prefix.length)] = a;
  for (const [short, full] of Object.entries(ce.animations || {})) if (anims[full]) animMap[short] = anims[full];
  const sheets = poses[name] || [{ label: 'rest', panels: [{ yaw: 35 }, { yaw: 90 }, { yaw: 180 }, { yaw: -35, pitch: 40 }] }];
  for (const sheet of sheets) {
    const job = {
      geometry: geos[geoId],
      texture: 'data:image/png;base64,' + fs.readFileSync(
        sheet.texture ? path.join(rpDir, 'textures/entity/mythic', sheet.texture + '.png') : texPath).toString('base64'),
      animations: animMap,
      panels: sheet.panels,
      width: 350 * sheet.panels.length,
      height: 420,
      flat: !!sheet.flat, // magenta background, no floor grid: for cut-outs (pack icon)
    };
    if (!job.geometry) { console.error('missing geometry', geoId); failures++; continue; }
    await page.setViewportSize({ width: job.width, height: job.height });
    try {
      await page.evaluate((j) => window.renderEntity(j), job);
      const out = path.join(outDir, `${name}_${sheet.label}.png`);
      await page.locator('#c').screenshot({ path: out });
      console.log('rendered', out);
    } catch (e) {
      failures++;
      console.error('FAILED', name, sheet.label, e.message.split('\n')[0]);
    }
  }
}
await browser.close();
process.exit(failures ? 1 : 0);
