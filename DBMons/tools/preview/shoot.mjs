// Drives preview/render.html in headless Chromium (Playwright) to render models to PNG buffers.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function withRenderer(fn) {
  const { chromium } = require('playwright');
  const { server, port } = await serve(ROOT);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  page.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text()); });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`http://127.0.0.1:${port}/preview/render.html`);
  await page.waitForFunction(() => window.READY === true);
  const rel = (p) => '/' + path.relative(ROOT, p).split(path.sep).join('/');
  const R = {
    page,
    async set(geo, tex, anim) { return page.evaluate(([g, t, a]) => window.DB.setModel(g, t, a), [rel(geo), rel(tex), anim ? rel(anim) : null]); },
    async frame(opts) {
      const url = await page.evaluate((o) => window.DB.frame(o), opts);
      return Buffer.from(url.split(',')[1], 'base64');
    },
  };
  try { return await fn(R); } finally { await browser.close(); server.close(); }
}
