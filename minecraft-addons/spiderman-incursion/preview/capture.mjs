// Renders preview scenes to PNG stills and MP4 videos.
// usage: node preview/capture.mjs <scene> [still|video] [seconds] [out]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn, execSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [scene = 'suits', mode = 'still', secs = '8', outArg, tArg] = process.argv.slice(2);
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720);
const FPS = Number(process.env.FPS || 30);

// NOBUILD=1: several captures side by side share one bundle
if (!process.env.NOBUILD) execSync(`npx esbuild preview/src/main.js --bundle --alias:three=./node_modules/three --format=iife --outfile=preview/dist/bundle.js --log-level=warning`, { cwd: ROOT, stdio: 'inherit' });
fs.writeFileSync(path.join(ROOT, 'preview/dist/index.html'), `<!doctype html><html><head><style>html,body{margin:0;background:#000;overflow:hidden}</style></head><body><script src="bundle.js"></script></body></html>`);

const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  const file = path.resolve(p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(0);
const port = server.address().port;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on('console', (m) => { if (m.type() === 'error') console.error('[page]', m.text()); });
page.on('pageerror', (e) => console.error('[pageerror]', e.message));
await page.goto(`http://localhost:${port}/preview/dist/index.html${process.env.Q ? "?" + process.env.Q : ""}`);
await page.waitForFunction(() => window.READY === true);
await page.evaluate((s) => window.SPIDEY.init(s), scene);

const outDir = path.join(ROOT, 'previews');
fs.mkdirSync(outDir, { recursive: true });

async function snap(t) {
  await page.evaluate((tt) => window.SPIDEY.draw(tt), t);
  return await page.screenshot({ type: 'png' });
}

if (mode === 'frames') {
  // several stills in one go: times are comma separated, files are <out>_<i>.png
  const times = String(tArg || '1').split(',').map(Number);
  const base = outArg || path.join(outDir, scene);
  for (let i = 0; i < times.length; i++) fs.writeFileSync(`${base}_${i}.png`, await snap(times[i]));
  console.log('wrote', times.length, 'frames');
} else if (mode === 'still') {
  const out = outArg || path.join(outDir, `${scene}.png`);
  fs.writeFileSync(out, await snap(Number(tArg || 1.5)));
  console.log('wrote', out);
} else {
  const out = outArg || path.join(outDir, `${scene}.mp4`);
  const n = Math.round(Number(secs) * FPS);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'medium', '-crf', '20', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let k = 0; k < n; k++) {
    const buf = await snap(k / FPS);
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (k % 30 === 0) process.stdout.write(`\r${scene}: frame ${k}/${n}`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  console.log('\nwrote', out);
}
await browser.close();
server.close();
