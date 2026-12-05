// UI assets: glyph font pages (E1 = UI icons/bars/types/badges, E2 = species portraits), menu button
// icons, type badges, species portraits for forms, the HUD panel texture and the hud_screen.json overlay
// that shows the party panel (title channel "dbp:") and the battle panel (subtitle channel "dbb:").
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { Img, hex2rgb, shade, mix, writeJSON } from '../lib/util.mjs';
import { badgeIcon, capsuleIcon } from './icons.mjs';

const OUT = [22, 20, 30];
const W = [255, 255, 255];

// 7x7 symbols ('x' = ink)
const SYM = {
  beast: ['.x...x.', '.x...x.', '.......', 'x.xxx.x', '..xxx..', '.xxxxx.', '.xxxxx.'],
  flame: ['...x...', '..xx...', '..xxx..', '.xxxx..', '.xxxxx.', 'xxx.xxx', '.xxxxx.'],
  aqua: ['...x...', '...x...', '..xxx..', '.xxxxx.', '.xx.xx.', '.xxxxx.', '..xxx..'],
  leaf: ['....xxx', '..xxxxx', '.xxxxxx', '.xxx.xx', '.xx.xx.', '.x.xx..', 'x......'],
  volt: ['...xxx.', '..xxx..', '.xxx...', '.xxxxx.', '...xxx.', '..xx...', '.x.....'],
  frost: ['...x...', '.x.x.x.', '..xxx..', 'xxxxxxx', '..xxx..', '.x.x.x.', '...x...'],
  terra: ['.......', '..xxx..', '.xxxxx.', '.xxx.xx', 'xxxxxxx', 'xx.xxxx', 'xxxxxxx'],
  gale: ['.......', 'xxxxx..', '.....x.', 'xxxxxx.', '.......', 'xxxx...', '....x..'],
  brawl: ['.xxxx..', 'xxxxxx.', 'xxxxxxx', 'xxxxxxx', '.xxxxxx', '..xxxx.', '..xxx..'],
  toxic: ['.....x.', '..x.x.x', '.xxx.x.', 'xxxxx..', 'xxxxx..', 'xxxxx..', '.xxx...'],
  metal: ['..xxx..', '.xxxxx.', 'xxx.xxx', 'xx...xx', 'xxx.xxx', '.xxxxx.', '..xxx..'],
  shade: ['..xxx..', '.xx....', 'xx.....', 'xx.....', 'xx.....', '.xx....', '..xxx..'],
  lumen: ['x..x..x', '.x.x.x.', '..xxx..', 'xxxxxxx', '..xxx..', '.x.x.x.', 'x..x..x'],
  spirit: ['..xxx..', '.xxxxx.', 'xx.x.xx', 'xxxxxxx', 'xxxxxxx', 'xxxxxxx', 'x.x.x.x'],
  swarm: ['x.....x', '.x...x.', '..xxx..', '.xxxxx.', 'xxxxxxx', '.xxxxx.', '..x.x..'],
  wyrm: ['x.....x', 'xx...xx', '.xx.xx.', '.xxxxx.', '..xxx..', '..xxx..', '...x...'],
  male: ['....xxx', '.....xx', '..xxx.x', '.x...x.', '.x...x.', '.x...x.', '..xxx..'],
  female: ['..xxx..', '.x...x.', '.x...x.', '..xxx..', '...x...', '.xxxxx.', '...x...'],
  heart: ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'],
  star: ['...x...', '...x...', 'xxxxxxx', '.xxxxx.', '..xxx..', '.xx.xx.', 'x.....x'],
  cross: ['x.....x', '.x...x.', '..x.x..', '...x...', '..x.x..', '.x...x.', 'x.....x'],
  up: ['...x...', '..xxx..', '.xx.xx.', 'xx...xx', '...x...', '..xxx..', '.xx.xx.'],
  arrow: ['..x....', '..xx...', '..xxx..', '..xxxx.', '..xxx..', '..xx...', '..x....'],
  person: ['..xxx..', '.xxxxx.', '.xxxxx.', '..xxx..', '.......', '.xxxxx.', 'xxxxxxx'],
  zz: ['xxxxxxx', '....xx.', '...xx..', '..xx...', '.xx....', 'xxxxxxx', '.......'],
  quest: ['.xxxxx.', 'xx...xx', '.....xx', '...xxx.', '...xx..', '.......', '...xx..'],
};

function outline(img, col = OUT) {
  const d = img.d.slice();
  const A = (x, y) => (x < 0 || y < 0 || x >= img.w || y >= img.h ? 0 : d[(y * img.w + x) * 4 + 3]);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    if (A(x, y) > 0) continue;
    if (A(x - 1, y) > 128 || A(x + 1, y) > 128 || A(x, y - 1) > 128 || A(x, y + 1) > 128) img.set(x, y, col, 255);
  }
  return img;
}
function sym(img, key, x0, y0, s, colFn) {
  SYM[key].forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch !== 'x') return;
    for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) img.set(x0 + x * s + xx, y0 + y * s + yy, typeof colFn === 'function' ? colFn(x, y) : colFn);
  }));
}
function disc(img, cx, cy, r, colFn) {
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d <= r) { const c = colFn(x, y, d / r); if (c) img.set(x, y, c); } }
}
function rect(img, x0, y0, w, h, col) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) img.set(x, y, typeof col === 'function' ? col(x, y) : col); }
function upscale(src, k) { const o = new Img(src.w * k, src.h * k); for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) { const p = src.get(Math.floor(x / k), Math.floor(y / k)); if (p[3]) o.set(x, y, p, p[3]); } return o; }
function loadPNG(file) { const p = PNG.sync.read(fs.readFileSync(file)); const img = new Img(p.width, p.height); img.d = new Uint8Array(p.data); return img; }
/** Area-average downscale honouring alpha (portraits -> glyph cells). */
function downscale(src, w, h) {
  const o = new Img(w, h); const kx = src.w / w, ky = src.h / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let yy = Math.floor(y * ky); yy < Math.floor((y + 1) * ky); yy++) for (let xx = Math.floor(x * kx); xx < Math.floor((x + 1) * kx); xx++) {
      const p = src.get(xx, yy); r += p[0] * p[3]; g += p[1] * p[3]; b += p[2] * p[3]; a += p[3]; n++;
    }
    if (a > 0 && a / n > 40) o.set(x, y, [r / a, g / a, b / a], Math.min(255, (a / n) * 1.25));
  }
  return o;
}

// ---------------------------------------------------------------------------------------- icon art (16x16)
function capsule16() {
  // the add-on's own faceted capsule (same art as the Capsule item)
  const c = capsuleIcon('#e2503c');
  return c.img ?? c;
}
function art(kind) {
  const g = new Img(16, 16);
  switch (kind) {
    case 'party': return capsule16();
    case 'pc': rect(g, 2, 2, 12, 9, [150, 156, 170]); rect(g, 3, 3, 10, 7, (x, y) => mix([70, 200, 240], [30, 110, 200], (y - 3) / 7)); g.set(4, 4, W); g.set(5, 4, W); rect(g, 7, 11, 2, 2, [120, 124, 136]); rect(g, 4, 13, 8, 1, [150, 156, 170]); break;
    case 'dex': rect(g, 3, 2, 10, 12, [214, 60, 56]); rect(g, 3, 2, 2, 12, [150, 36, 34]); rect(g, 12, 3, 1, 10, [240, 236, 220]); disc(g, 8.5, 8, 2.6, () => [240, 240, 246]); disc(g, 8.5, 8, 1.2, () => [214, 60, 56]); break;
    case 'bag': disc(g, 8, 10, 5.2, (x, y, d) => shade([176, 120, 70], 1.1 - d * 0.3)); rect(g, 6, 3, 4, 3, [150, 100, 58]); rect(g, 5, 5, 6, 1, [246, 200, 80]); rect(g, 6, 9, 4, 3, [214, 168, 110]); break;
    case 'card': rect(g, 1, 4, 14, 9, [120, 180, 240]); rect(g, 1, 4, 14, 2, [70, 130, 210]); rect(g, 3, 7, 3, 4, [60, 56, 80]); rect(g, 8, 7, 5, 1, W); rect(g, 8, 9, 4, 1, W); rect(g, 8, 11, 5, 1, [220, 230, 250]); break;
    case 'map': rect(g, 2, 3, 12, 10, [236, 220, 170]); disc(g, 6, 7, 2.6, () => [100, 180, 90]); rect(g, 9, 9, 4, 1, [80, 150, 230]); rect(g, 8, 10, 2, 1, [80, 150, 230]); sym(g, 'cross', 9, 3, 1, [220, 60, 50]); break;
    case 'settings': disc(g, 8, 8, 5.4, (x, y, d) => shade([170, 176, 190], 1.1 - d * 0.25)); for (const [x, y] of [[7, 1], [7, 13], [1, 7], [13, 7]]) rect(g, x, y, 2, 2, [150, 156, 170]); disc(g, 8, 8, 2, () => [70, 74, 90]); break;
    case 'back': sym(g, 'arrow', 1, 1, 2, () => W); { const f = new Img(16, 16); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const p = g.get(15 - x, y); if (p[3]) f.set(x, y, p, p[3]); } return outline(f); }
    case 'next': sym(g, 'arrow', 1, 1, 2, () => W); break;
    case 'run': rect(g, 2, 2, 7, 12, [150, 100, 58]); rect(g, 3, 3, 5, 10, [190, 136, 80]); g.set(7, 8, [246, 200, 80]); sym(g, 'arrow', 7, 4, 1, [90, 220, 110]); rect(g, 7, 7, 3, 1, [90, 220, 110]); break;
    case 'fight': for (let i = 0; i < 9; i++) { g.set(4 + i, 11 - i, [230, 236, 246]); g.set(5 + i, 11 - i, [180, 190, 210]); } rect(g, 3, 10, 4, 1, [246, 200, 80]); rect(g, 5, 8, 1, 4, [246, 200, 80]); g.set(3, 12, [120, 80, 50]); g.set(2, 13, [120, 80, 50]); break;
    case 'unknown': disc(g, 8, 8, 6.6, (x, y, d) => shade([110, 116, 134], 1.1 - d * 0.3)); sym(g, 'quest', 4, 4, 1, W); break;
    case 'coin': disc(g, 8, 8, 5.6, (x, y, d) => shade([250, 200, 60], 1.15 - d * 0.35)); disc(g, 8, 8, 3.2, () => [226, 160, 40]); g.set(6, 5, W); break;
    case 'badge_empty': disc(g, 8, 8, 5.6, () => [90, 94, 110]); disc(g, 8, 8, 4, (x, y) => null); disc(g, 8, 8, 3.9, () => [44, 46, 58]); break;
    case 'mega': {
      // Mega Ring sigil: gold ring around a swirling rainbow keystone
      disc(g, 8, 8, 7, (x, y, d) => (d > 0.72 ? shade([246, 200, 80], 1.2 - d * 0.4) : null));
      const rb = [[255, 110, 200], [255, 226, 90], [110, 240, 255], [180, 120, 255]];
      disc(g, 8, 8, 4.4, (x, y, d) => { const a = Math.atan2(y + 0.5 - 8, x + 0.5 - 8); const k = Math.floor(((a + Math.PI) / (2 * Math.PI)) * 4 + d * 1.5) % 4; return shade(rb[k], 1.15 - d * 0.35); });
      g.set(6, 6, W); g.set(7, 5, W);
      break;
    }
    case 'pad': rect(g, 3, 1, 10, 14, [60, 120, 220]); rect(g, 4, 2, 8, 9, (x, y) => mix([150, 230, 255], [70, 170, 240], (y - 2) / 9)); disc(g, 8, 13, 1, () => W); break;
    default: break;
  }
  return outline(g);
}
function symIcon(key, col) { const g = new Img(16, 16); sym(g, key, 1, 1, 2, (x, y) => shade(col, 1.12 - y * 0.04)); return outline(g); }

function typeBadge(color) {
  const g = new Img(16, 16);
  const c = hex2rgb(color);
  rect(g, 1, 1, 14, 14, (x, y) => shade(c, 1.12 - (y / 14) * 0.3));
  for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]]) g.set(x, y, [0, 0, 0], 0);
  return g;
}

// ---------------------------------------------------------------------------------------- bars
const HPC = [[80, 220, 100], [250, 200, 60], [236, 72, 60]];
function barCell(fill, col, y0, y1) {
  const g = new Img(16, 16);
  for (let x = 0; x < 16; x++) {
    g.set(x, y0, OUT); g.set(x, y1, OUT);
    for (let y = y0 + 1; y < y1; y++) {
      const on = x < fill * 2;
      g.set(x, y, on ? (y === y0 + 1 ? mix(col, W, 0.35) : shade(col, y === y1 - 1 ? 0.8 : 1)) : [52, 54, 70]);
    }
  }
  return g;
}
function capCell(right) { const g = new Img(16, 16); for (let y = 4; y <= 11; y++) for (const x of right ? [0, 1] : [14, 15]) g.set(x, y, OUT); return g; }

// ---------------------------------------------------------------------------------------- build
export function buildUI({ ROOT, RP, species, types, league }) {
  const UI = path.join(RP, 'textures/ui/dbmon');
  const ICONS = path.join(ROOT, 'build/gen/icons');
  fs.mkdirSync(path.join(UI, 'icons'), { recursive: true });
  fs.mkdirSync(path.join(UI, 'types'), { recursive: true });
  const typeList = types.order;
  const typeInfo = types.types;

  // menu buttons (32x32)
  for (const k of ['party', 'pc', 'dex', 'bag', 'card', 'map', 'settings', 'back', 'next', 'run', 'fight', 'mega']) upscale(art(k), 2).save(path.join(UI, `btn_${k}.png`));
  upscale(art('unknown'), 2).save(path.join(UI, 'unknown.png'));
  // type badges (32x32): coloured tile + white symbol
  for (const t of typeList) {
    const g = upscale(typeBadge(typeInfo[t].color), 2);
    sym(g, t, 5, 5, 3, (x, y) => (y < 2 ? W : [236, 240, 248]));
    g.save(path.join(UI, 'types', `${t}.png`));
  }
  // species portraits
  let have = 0;
  for (const s of species) {
    const f = path.join(ICONS, `${s.key}.png`);
    if (fs.existsSync(f)) { fs.copyFileSync(f, path.join(UI, 'icons', `${s.key}.png`)); have++; }
    else upscale(art('unknown'), 4).save(path.join(UI, 'icons', `${s.key}.png`));
  }
  // HUD panel (nine-slice)
  const hp = new Img(16, 16);
  rect(hp, 0, 0, 16, 16, [18, 22, 38]);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    const corner = (x === 0 || x === 15) && (y === 0 || y === 15);
    if (corner) hp.set(x, y, [0, 0, 0], 0);
    else if (edge) hp.set(x, y, [110, 140, 210], 235);
    else hp.set(x, y, y === 1 ? [40, 50, 80] : [18, 22, 38], 205);
  }
  hp.save(path.join(UI, 'hud_panel.png'));
  writeJSON(path.join(UI, 'hud_panel.json'), { nineslice_size: 3, base_size: [16, 16] });

  // ------------------------------------------------------------------ glyph page E1 (256x256, 16 px cells)
  const E1 = new Img(256, 256);
  const put = (i, img) => E1.blit(img, (i % 16) * 16, Math.floor(i / 16) * 16);
  typeList.forEach((t, i) => put(i, symIcon(t, hex2rgb(typeInfo[t].color))));
  const ST = { brn: ['flame', [255, 120, 50]], psn: ['toxic', [190, 90, 230]], tox: ['toxic', [120, 40, 170]], par: ['volt', [250, 210, 50]], slp: ['zz', [170, 176, 200]], frz: ['frost', [110, 210, 255]] };
  Object.entries(ST).forEach(([, [k, c]], i) => put(16 + i, symIcon(k, c)));
  put(22, capsule16()); put(23, art('coin')); put(24, art('badge_empty')); put(25, symIcon('star', [255, 220, 70]));
  put(26, symIcon('heart', [240, 80, 110])); put(27, symIcon('male', [80, 150, 255])); put(28, symIcon('female', [255, 110, 170]));
  put(29, symIcon('arrow', [240, 240, 246])); put(30, symIcon('cross', [150, 150, 160])); put(31, symIcon('up', [120, 230, 140]));
  for (let c = 0; c < 3; c++) for (let f = 0; f <= 8; f++) put(32 + c * 9 + f, barCell(f, HPC[c], 4, 11));
  put(59, capCell(false)); put(60, capCell(true));
  put(61, art('pad')); put(62, symIcon('person', [240, 200, 160])); put(63, art('dex'));
  league.gyms.forEach((g, i) => put(64 + i, badgeIcon(g.badgeColor, i)));
  for (let f = 0; f <= 8; f++) put(72 + f, barCell(f, [80, 170, 255], 6, 10));
  E1.save(path.join(RP, 'font/glyph_E1.png'));

  // ------------------------------------------------------------------ glyph page E2 (512x512, 32 px cells): species by id
  const E2 = new Img(512, 512);
  for (const s of species) {
    const f = path.join(ICONS, `${s.key}.png`);
    const i = s.id - 1;
    const cell = fs.existsSync(f) ? downscale(loadPNG(f), 32, 32) : upscale(art('unknown'), 2);
    E2.blit(cell, (i % 16) * 32, Math.floor(i / 16) * 32);
  }
  E2.save(path.join(RP, 'font/glyph_E2.png'));

  // ------------------------------------------------------------------ HUD overlay (JSON UI)
  const panel = (prefix, source) => ({
    type: 'image', texture: 'textures/ui/dbmon/hud_panel', size: ['100%c + 10px', '100%c + 8px'], alpha: 0.9, layer: 30,
    bindings: [
      { binding_name: source, binding_name_override: '#raw', binding_type: 'global' },
      { binding_type: 'view', source_property_name: `((not ((#raw - '${prefix}') = #raw)) and (not ((#raw - '${prefix}') = '')))`, target_property_name: '#visible' },
    ],
    controls: [{
      text: {
        type: 'label', size: ['default', 'default'], max_size: [240, 'default'], text: '#text', color: [1, 1, 1], shadow: true, layer: 31, offset: [0, 0.5],
        bindings: [
          { binding_name: source, binding_name_override: '#raw', binding_type: 'global' },
          { binding_type: 'view', source_property_name: `(#raw - '${prefix}')`, target_property_name: '#text' },
        ],
      },
    }],
  });
  const hud = {
    namespace: 'hud',
    root_panel: {
      modifications: [{ array_name: 'controls', operation: 'insert_back', value: [{ 'dbm_party@hud.dbm_party_panel': {} }, { 'dbm_battle@hud.dbm_battle_panel': {} }] }],
    },
    dbm_party_panel: { ...panel('dbp:', '#hud_title_text_string'), anchor_from: 'left_middle', anchor_to: 'left_middle', offset: [3, -10] },
    dbm_battle_panel: { ...panel('dbb:', '#hud_subtitle_text_string'), anchor_from: 'top_middle', anchor_to: 'top_middle', offset: [0, 3] },
    // hide the vanilla title/subtitle while our channel is in use
    hud_title_text: {
      bindings: [
        { binding_name: '#hud_title_text_string' },
        { binding_type: 'view', source_property_name: "((#hud_title_text_string - 'dbp:') = #hud_title_text_string)", target_property_name: '#visible' },
      ],
    },
  };
  writeJSON(path.join(RP, 'ui/hud_screen.json'), hud);
  console.log(`[ui] ${have}/${species.length} portraits, glyph pages E1/E2, ${typeList.length} type badges, HUD overlay`);
}
