// Screenshots a labelled browser mockup page: preview/hud_mockup.html (v2 HUD) by default,
// or the page named in the second argument (e.g. 'ps_menu_mockup.html?screen=stats').
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const file = path.resolve(path.join(ROOT, decodeURIComponent(req.url.split('?')[0])));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(0);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const html = process.argv[3] || 'hud_mockup.html';
await page.goto(`http://localhost:${server.address().port}/preview/${html}`);
await page.waitForFunction(() => window.READY === true);
await page.waitForLoadState('networkidle');
const out = process.argv[2] || path.join(ROOT, 'previews/hud_mockup.png');
await page.screenshot({ path: out });
console.log('wrote', out);
await browser.close();
server.close();
