// Cobblemon-style UI art for DBMon (all original pixel art, drawn procedurally).
// Everything is written to textures/dbm/ (short paths: the HUD sends full texture paths inside fixed-width
// title fields, see data/hud_layout.json). Light (_l) and dark (_d) variants for the themed parts.
import path from 'node:path';
import { Img, hex2rgb, shade, mix, writeJSON } from '../lib/util.mjs';
import { sym, outline, art } from './ui.mjs';

// ------------------------------------------------------------------------------------ 3x5 pixel font
const F = {
  A: ['.x.', 'x.x', 'xxx', 'x.x', 'x.x'], B: ['xx.', 'x.x', 'xx.', 'x.x', 'xx.'], C: ['.xx', 'x..', 'x..', 'x..', '.xx'],
  D: ['xx.', 'x.x', 'x.x', 'x.x', 'xx.'], E: ['xxx', 'x..', 'xx.', 'x..', 'xxx'], F: ['xxx', 'x..', 'xx.', 'x..', 'x..'],
  G: ['.xx', 'x..', 'x.x', 'x.x', '.xx'], H: ['x.x', 'x.x', 'xxx', 'x.x', 'x.x'], I: ['xxx', '.x.', '.x.', '.x.', 'xxx'],
  J: ['..x', '..x', '..x', 'x.x', '.x.'], K: ['x.x', 'x.x', 'xx.', 'x.x', 'x.x'], L: ['x..', 'x..', 'x..', 'x..', 'xxx'],
  M: ['x...x', 'xx.xx', 'x.x.x', 'x...x', 'x...x'], N: ['x..x', 'xx.x', 'x.xx', 'x..x', 'x..x'], O: ['.x.', 'x.x', 'x.x', 'x.x', '.x.'],
  P: ['xx.', 'x.x', 'xx.', 'x..', 'x..'], Q: ['.x.', 'x.x', 'x.x', 'xx.', '.xx'], R: ['xx.', 'x.x', 'xx.', 'x.x', 'x.x'],
  S: ['.xx', 'x..', '.x.', '..x', 'xx.'], T: ['xxx', '.x.', '.x.', '.x.', '.x.'], U: ['x.x', 'x.x', 'x.x', 'x.x', 'xxx'],
  V: ['x.x', 'x.x', 'x.x', 'x.x', '.x.'], W: ['x...x', 'x...x', 'x.x.x', 'xx.xx', 'x...x'], X: ['x.x', 'x.x', '.x.', 'x.x', 'x.x'],
  Y: ['x.x', 'x.x', '.x.', '.x.', '.x.'], Z: ['xxx', '..x', '.x.', 'x..', 'xxx'],
  0: ['xxx', 'x.x', 'x.x', 'x.x', 'xxx'], 1: ['.x', 'xx', '.x', '.x', '.x'], 2: ['xx.', '..x', '.x.', 'x..', 'xxx'],
  3: ['xx.', '..x', '.x.', '..x', 'xx.'], 4: ['x.x', 'x.x', 'xxx', '..x', '..x'], 5: ['xxx', 'x..', 'xx.', '..x', 'xx.'],
  6: ['.xx', 'x..', 'xxx', 'x.x', 'xxx'], 7: ['xxx', '..x', '.x.', '.x.', '.x.'], 8: ['xxx', 'x.x', 'xxx', 'x.x', 'xxx'],
  9: ['xxx', 'x.x', 'xxx', '..x', 'xx.'], '.': ['.', '.', '.', '.', 'x'], '/': ['..x', '..x', '.x.', 'x..', 'x..'],
  '+': ['...', '.x.', 'xxx', '.x.', '...'], '-': ['...', '...', 'xxx', '...', '...'], '!': ['x', 'x', 'x', '.', 'x'],
  ' ': ['..', '..', '..', '..', '..'], '%': ['x.x', '..x', '.x.', 'x..', 'x.x'],
};
export function textWidth(s, k = 1) { let w = 0; for (const c of s.toUpperCase()) w += ((F[c] ?? F[' '])[0].length + 1) * k; return Math.max(0, w - k); }
export function text(img, s, x0, y0, col, k = 1, shadowCol = null) {
  let x = x0;
  for (const c of s.toUpperCase()) {
    const g = F[c] ?? F[' '];
    g.forEach((row, y) => [...row].forEach((ch, xx) => {
      if (ch !== 'x') return;
      for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) {
        if (shadowCol) img.set(x + xx * k + a + k, y0 + y * k + b + k, shadowCol);
        img.set(x + xx * k + a, y0 + y * k + b, col);
      }
    }));
    x += (g[0].length + 1) * k;
  }
}

// ------------------------------------------------------------------------------------ shape helpers
/** inside test of a rounded rectangle (pixel centres) */
function inRR(x, y, x0, y0, w, h, r) {
  const px = x + 0.5, py = y + 0.5;
  if (px < x0 || py < y0 || px > x0 + w || py > y0 + h) return false;
  const cx = Math.min(Math.max(px, x0 + r), x0 + w - r), cy = Math.min(Math.max(py, y0 + r), y0 + h - r);
  return Math.hypot(px - cx, py - cy) <= r + 0.01;
}
/** filled rounded rect with 1px outline; fill(x, y, t) gets t = vertical 0..1 */
function rr(img, x0, y0, w, h, r, fill, out, alpha = 255) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    if (!inRR(x, y, x0, y0, w, h, r)) continue;
    const edge = !inRR(x - 1, y, x0, y0, w, h, r) || !inRR(x + 1, y, x0, y0, w, h, r) || !inRR(x, y - 1, x0, y0, w, h, r) || !inRR(x, y + 1, x0, y0, w, h, r);
    if (edge && out) img.set(x, y, out, 255);
    else { const c = typeof fill === 'function' ? fill(x, y, (y - y0) / Math.max(1, h - 1)) : fill; if (c) img.set(x, y, c, alpha); }
  }
}
function circle(img, cx, cy, r, fill, out) {
  const ins = (x, y) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r;
  for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
    if (!ins(x, y)) continue;
    const edge = !ins(x - 1, y) || !ins(x + 1, y) || !ins(x, y - 1) || !ins(x, y + 1);
    if (edge && out) img.set(x, y, out);
    else { const c = typeof fill === 'function' ? fill(x, y, Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r) : fill; if (c) img.set(x, y, c); }
  }
}
function flipX(src) { const o = new Img(src.w, src.h); for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) { const p = src.get(src.w - 1 - x, y); if (p[3]) o.set(x, y, p, p[3]); } return o; }
const nine = (dir, name, img, n) => { img.save(path.join(dir, `${name}.png`)); writeJSON(path.join(dir, `${name}.json`), { nineslice_size: n, base_size: [img.w, img.h] }); };

// ------------------------------------------------------------------------------------ palettes
export const THEME = {
  l: { out: [44, 42, 58], body: [238, 235, 226], body2: [214, 209, 196], band: [200, 205, 220], well: [205, 210, 224], rim: [150, 156, 176], ink: [44, 42, 58], sub: [226, 222, 210], hi: [255, 255, 255] },
  d: { out: [8, 9, 14], body: [52, 56, 76], body2: [36, 38, 54], band: [30, 32, 46], well: [26, 28, 40], rim: [92, 100, 132], ink: [236, 238, 246], sub: [44, 47, 66], hi: [96, 104, 136] },
};
const GOLD = [255, 204, 64], RED = [228, 72, 60];
export const STATUS = { brn: ['BRN', [236, 104, 48]], psn: ['PSN', [168, 84, 210]], tox: ['TOX', [120, 40, 170]], par: ['PAR', [232, 190, 30]], slp: ['SLP', [130, 136, 160]], frz: ['FRZ', [80, 190, 240]], fnt: ['FNT', [120, 30, 36]] };

// ------------------------------------------------------------------------------------ pieces
function bar(fill20, col, w = 80, h = 6) {
  const g = new Img(w, h);
  rr(g, 0, 0, w, h, 2, [52, 54, 70], [20, 20, 28]);
  const n = Math.round(((w - 2) * fill20) / 20);
  for (let x = 1; x < 1 + n; x++) for (let y = 1; y < h - 1; y++) {
    if (!inRR(x, y, 0, 0, w, h, 2)) continue;
    g.set(x, y, y === 1 ? mix(col, [255, 255, 255], 0.4) : y === h - 2 ? shade(col, 0.78) : col);
  }
  return g;
}
const hpCol = (k) => (k > 10 ? [84, 222, 112] : k > 4 ? [250, 204, 60] : [238, 74, 62]);

function partySlot(state, t) {
  const P = THEME[t];
  const g = new Img(84, 26);
  const faint = state === 'f', act = state === 'a';
  const body = faint ? mix(P.body, [150, 60, 60], 0.35) : P.body;
  const body2 = faint ? mix(P.body2, [120, 40, 40], 0.35) : P.body2;
  // plate with a brighter name strip on top and a sloped right end
  rr(g, 11, 2, 72, 22, 6, (x, y, v) => (y < 11 ? mix(body, P.hi, 0.22) : mix(body, body2, v)), act ? GOLD : P.out);
  if (act) rr(g, 12, 3, 70, 20, 5, null, mix(GOLD, [255, 255, 255], 0.45));
  for (let x = 26; x < 80; x++) { if (g.get(x, 11)?.[3]) g.set(x, 11, shade(body, 0.86)); }
  // hp groove
  rr(g, 27, 16, 54, 6, 2, P.band, null);
  // portrait well
  circle(g, 13, 13, 12.5, (x, y, d) => (faint ? [70, 50, 56] : shade(P.well, 1.08 - d * 0.18)), act ? GOLD : P.out);
  circle(g, 13, 13, 10.5, null, faint ? [90, 60, 66] : P.rim);
  // active marker: a small gold chevron on the right edge
  if (act) for (let i = 0; i < 4; i++) for (let j = -i; j <= i; j++) g.set(80 + i - 3, 13 + j, GOLD);
  return g;
}

function battleCard(foe, t) {
  const P = THEME[t];
  const g = new Img(136, 40);
  rr(g, 16, 4, 120, 32, 6, (x, y, v) => (y < 16 ? mix(P.body, P.hi, 0.25) : mix(P.body, P.body2, v)), P.out);
  rr(g, 38, 24, 96, 10, 3, P.band, null);
  circle(g, 19, 20, 18.5, (x, y, d) => shade(P.well, 1.1 - d * 0.22), P.out);
  circle(g, 19, 20, 16, null, P.rim);
  const o = foe ? flipX(g) : g;
  text(o, 'HP', foe ? 136 - 41 - textWidth('HP') : 41, 27, foe ? [236, 96, 80] : [84, 196, 112]);
  return o;
}

function pill(label, col, w) {
  const g = new Img(w, 8);
  rr(g, 0, 0, w, 8, 3, (x, y, v) => mix(mix(col, [255, 255, 255], 0.15), shade(col, 0.8), v), shade(col, 0.55));
  text(g, label, Math.round((w - textWidth(label)) / 2), 2, [255, 255, 255]);
  return g;
}

function typePill(t, col, dark) {
  const g = new Img(42, 11);
  rr(g, 0, 0, 42, 11, 4, (x, y, v) => mix(mix(col, [255, 255, 255], 0.22), shade(col, 0.82), v), dark);
  circle(g, 6, 5.5, 4.6, [255, 255, 255], null);
  const s = new Img(7, 7); sym(s, t, 0, 0, 1, col);
  for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) { const p = s.get(x, y); if (p[3]) g.set(3 + x - 0, 2 + y, dark); }
  const name = t.toUpperCase();
  text(g, name, 12 + Math.round((28 - textWidth(name)) / 2), 3, [255, 255, 255], 1, shade(dark, 0.7));
  return g;
}

function catIcon(cat) {
  const g = new Img(14, 10);
  if (cat === 'physical') { rr(g, 0, 0, 14, 10, 3, [236, 110, 60], [120, 40, 20]); for (const [x, y] of [[7, 2], [6, 3], [8, 3], [4, 4], [5, 4], [6, 4], [7, 4], [8, 4], [9, 4], [10, 4], [5, 5], [6, 5], [7, 5], [8, 5], [9, 5], [6, 6], [8, 6], [5, 7], [9, 7]]) g.set(x, y, [255, 236, 150]); }
  else if (cat === 'special') { rr(g, 0, 0, 14, 10, 3, [80, 120, 236], [24, 40, 120]); circle(g, 7, 5, 3.4, null, [200, 226, 255]); circle(g, 7, 5, 1.6, [255, 255, 255], null); }
  else { rr(g, 0, 0, 14, 10, 3, [150, 154, 170], [70, 72, 86]); circle(g, 7, 5, 3.4, [236, 238, 246], [70, 72, 86]); for (let y = 2; y < 9; y++) g.set(7, y, [70, 72, 86]); }
  return g;
}

function moveCard(t, col, dark, cat) {
  const g = new Img(108, 28);
  const c1 = mix(col, [255, 255, 255], 0.18), c2 = shade(col, 0.78);
  rr(g, 0, 0, 108, 28, 6, (x, y, v) => {
    const stripe = ((x + y) >> 3) % 2 === 0 && x > 60 ? 0.05 : 0;
    return mix(mix(c1, c2, v), [255, 255, 255], stripe);
  }, shade(dark, 0.7));
  for (let x = 6; x < 102; x++) g.set(x, 1, mix(c1, [255, 255, 255], 0.5));
  circle(g, 13, 14, 10, (x, y, d) => mix(shade(dark, 1.15), shade(dark, 0.8), d), shade(dark, 0.55));
  circle(g, 13, 14, 8.5, null, mix(col, [255, 255, 255], 0.35));
  const s = new Img(7, 7); sym(s, t, 0, 0, 1, col);
  for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) if (s.get(x, y)[3]) { for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) g.set(6 + x * 2 + a, 7 + y * 2 + b, [255, 255, 255]); }
  if (cat) g.blit(catIcon(cat), 90, 3);
  return g;
}

function menuButton(col, icon) {
  const g = new Img(92, 28);
  const c1 = mix(col, [255, 255, 255], 0.2), c2 = shade(col, 0.75);
  rr(g, 0, 0, 92, 28, 7, (x, y, v) => mix(c1, c2, v), shade(col, 0.45));
  for (let x = 7; x < 85; x++) g.set(x, 1, mix(c1, [255, 255, 255], 0.55));
  circle(g, 14, 14, 10.5, (x, y, d) => mix([255, 255, 255], mix(col, [255, 255, 255], 0.5), d * 0.6), shade(col, 0.45));
  const a = art(icon);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const p = a.get(x, y); if (p[3]) g.set(6 + x, 6 + y, p, p[3]); }
  return g;
}

function smallButton(col, icon, label) {
  const g = new Img(44, 28);
  const c1 = mix(col, [255, 255, 255], 0.2), c2 = shade(col, 0.75);
  rr(g, 0, 0, 44, 28, 6, (x, y, v) => mix(c1, c2, v), shade(col, 0.45));
  for (let x = 6; x < 38; x++) g.set(x, 1, mix(c1, [255, 255, 255], 0.55));
  const a = art(icon);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const p = a.get(x, y); if (p[3]) g.set(14 + x, 2 + y, p, p[3]); }
  text(g, label, Math.round((44 - textWidth(label)) / 2), 20, [255, 255, 255], 1, shade(col, 0.4));
  return g;
}

function tooltip(col, dark) {
  const g = new Img(156, 72);
  rr(g, 0, 0, 156, 72, 6, (x, y) => (y < 10 ? mix(col, [255, 255, 255], 0.1) : [22, 24, 34]), shade(dark, 0.6), 240);
  for (let x = 3; x < 153; x++) g.set(x, 10, shade(col, 0.7));
  return g;
}

function panel(t, inner = false) {
  const P = THEME[t];
  const g = new Img(24, 24);
  if (!inner) {
    rr(g, 0, 0, 24, 24, 6, P.body, P.out);
    for (let x = 5; x < 19; x++) g.set(x, 1, P.hi);
    for (let x = 5; x < 19; x++) g.set(x, 22, P.body2);
  } else rr(g, 0, 0, 24, 24, 5, P.sub, mix(P.out, P.body, 0.45));
  return g;
}
function tab(t, on) {
  const P = THEME[t];
  const g = new Img(16, 16);
  rr(g, 0, 0, 16, 16, 4, on ? GOLD : P.body2, P.out);
  if (on) for (let x = 3; x < 13; x++) g.set(x, 1, [255, 240, 190]);
  return g;
}
function btn(t, col) {
  const P = THEME[t];
  const g = new Img(16, 16);
  const c = col ?? P.body2;
  rr(g, 0, 0, 16, 16, 4, (x, y, v) => mix(mix(c, [255, 255, 255], 0.15), shade(c, 0.85), v), col ? shade(col, 0.5) : P.out);
  return g;
}
function logBox(t) {
  const P = THEME[t];
  const g = new Img(16, 16);
  rr(g, 0, 0, 16, 16, 4, t === 'l' ? [250, 248, 240] : [16, 17, 26], P.out, t === 'l' ? 225 : 210);
  return g;
}

function partyCard(state, t) {
  const P = THEME[t];
  const g = new Img(128, 36);
  const faint = state === 'f', act = state === 'a';
  rr(g, 12, 2, 116, 32, 6, (x, y, v) => mix(faint ? mix(P.body, [150, 60, 60], 0.35) : P.body, P.body2, v), act ? GOLD : P.out);
  rr(g, 40, 22, 84, 9, 3, P.band, null);
  circle(g, 17, 18, 16.5, (x, y, d) => (faint ? [70, 50, 56] : shade(P.well, 1.08 - d * 0.2)), act ? GOLD : P.out);
  circle(g, 17, 18, 14, null, P.rim);
  return g;
}

function tile(t, sel) {
  const P = THEME[t];
  const g = new Img(36, 36);
  rr(g, 0, 0, 36, 36, 7, (x, y, v) => mix(sel ? mix(GOLD, [255, 255, 255], 0.5) : P.well, sel ? GOLD : P.body2, v * 0.8), sel ? shade(GOLD, 0.6) : P.out);
  if (sel) rr(g, 1, 1, 34, 34, 6, null, [255, 250, 220]);
  return g;
}

function portraitBack(t) {
  const P = THEME[t];
  const g = new Img(80, 80);
  circle(g, 40, 40, 39.5, (x, y, d) => mix(P.hi, P.well, Math.min(1, d * 1.1)), P.out);
  circle(g, 40, 40, 33, null, mix(P.rim, P.well, 0.4));
  circle(g, 40, 40, 24, null, mix(P.rim, P.well, 0.6));
  return g;
}

function dot(kind) {
  const g = new Img(7, 7);
  if (kind === 'e') { circle(g, 3.5, 3.5, 3.4, null, [120, 124, 140]); return g; }
  if (kind === 'x') { circle(g, 3.5, 3.5, 3.4, [96, 98, 110], [40, 40, 50]); g.set(2, 2, [40, 40, 50]); g.set(4, 4, [40, 40, 50]); g.set(4, 2, [40, 40, 50]); g.set(2, 4, [40, 40, 50]); g.set(3, 3, [40, 40, 50]); return g; }
  const top = kind === 's' ? [244, 160, 50] : [232, 70, 58];
  circle(g, 3.5, 3.5, 3.4, (x, y) => (y < 3 ? top : y === 3 ? [30, 30, 40] : [244, 244, 248]), [30, 30, 40]);
  g.set(3, 3, [255, 255, 255]);
  return g;
}
function small(symKey, col) { const g = new Img(7, 7); sym(g, symKey, 0, 0, 1, col); return g; }

// ------------------------------------------------------------------------------------ story dialogue + quest tracker
export const FACTIONS = {
  hero: [70, 140, 240], rival: [222, 62, 52], hollow: [134, 72, 214], legend: [240, 186, 52], elder: [92, 172, 88],
  league: [226, 196, 86], ally: [64, 182, 196], folk: [136, 140, 160],
};
function dialogBox() {
  const g = new Img(32, 32);
  rr(g, 0, 0, 32, 32, 7, (x, y, v) => mix([30, 30, 48], [12, 12, 22], v), [6, 6, 12], 232);
  rr(g, 2, 2, 28, 28, 5, null, [86, 78, 128]);
  for (let x = 7; x < 25; x++) g.set(x, 3, [130, 120, 180], 200);
  return g;
}
function portraitFrame() {
  const g = new Img(56, 56);
  rr(g, 0, 0, 56, 56, 10, (x, y, v) => mix([64, 66, 98], [26, 26, 42], v), [8, 8, 14]);
  rr(g, 2, 2, 52, 52, 8, null, [214, 184, 108]);
  rr(g, 4, 4, 48, 48, 7, null, [96, 86, 60]);
  return g;
}
function namePlate(col) {
  const g = new Img(24, 16);
  rr(g, 0, 0, 24, 16, 5, (x, y, v) => mix(mix(col, [255, 255, 255], 0.18), shade(col, 0.7), v), shade(col, 0.4));
  for (let x = 4; x < 20; x++) g.set(x, 1, mix(col, [255, 255, 255], 0.5));
  return g;
}
function choiceButton() {
  const g = new Img(24, 16);
  rr(g, 0, 0, 24, 16, 4, (x, y, v) => mix([46, 46, 70], [24, 24, 38], v), [8, 8, 14], 236);
  for (let y = 3; y < 13; y++) { g.set(2, y, [240, 196, 80]); g.set(3, y, [200, 150, 50]); }
  return g;
}
function nextArrow() {
  const g = new Img(16, 16);
  circle(g, 8, 8, 7.5, (x, y, d) => mix([250, 214, 110], [200, 140, 40], d), [70, 46, 10]);
  for (let y = 4; y <= 11; y++) for (let x = 6; x <= 6 + Math.min(y - 4, 11 - y); x++) g.set(x, y, [40, 26, 8]);
  return g;
}
function questBack() {
  const g = new Img(24, 24);
  rr(g, 0, 0, 24, 24, 6, (x, y, v) => mix([24, 24, 40], [12, 12, 22], v), [6, 6, 12], 210);
  for (let y = 4; y < 20; y++) { g.set(2, y, [240, 196, 80]); g.set(3, y, [196, 146, 44]); }
  return g;
}
function questIcon() {
  const g = new Img(11, 11);
  const pts = [];
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 2.3 : 5.2; pts.push([5.5 + Math.cos(a) * r, 5.5 + Math.sin(a) * r]); }
  const inside = (x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  for (let y = 0; y < 11; y++) for (let x = 0; x < 11; x++) if (inside(x + 0.5, y + 0.5)) g.set(x, y, y < 5 ? [255, 230, 130] : [240, 180, 50]);
  return outline(g, [80, 50, 10]);
}
function bar1(col) { const g = new Img(4, 4); g.fill(0, 0, 4, 4, col); return g; }
// big title banner: a dark plate that fades out at both ends, gold trims with diamond studs
const BGOLD0 = [244, 202, 96], GOLD_D0 = [168, 116, 40];
// banner colour themes, picked in the HUD by the banner's colour code
export const BANNER_THEMES = {
  gold:   { top: [34, 30, 58], bot: [10, 10, 20], trim: null },
  red:    { top: [104, 18, 30], bot: [28, 4, 10], trim: null },
  blue:   { top: [18, 52, 112], bot: [6, 12, 34], trim: [[200, 236, 255], [90, 150, 210]] },
  purple: { top: [74, 24, 110], bot: [18, 6, 34], trim: [[255, 200, 250], [190, 110, 210]] },
  green:  { top: [20, 86, 50], bot: [4, 22, 12], trim: null },
  grey:   { top: [62, 64, 76], bot: [18, 18, 24], trim: [[236, 238, 244], [150, 154, 168]] },
};
function bannerPlate(theme = 'gold') {
  const T = BANNER_THEMES[theme];
  const BGOLD = T.trim ? T.trim[0] : BGOLD0, GOLD_D = T.trim ? T.trim[1] : GOLD_D0;
  const W = 256, H = 46, g = new Img(W, H);
  const fade = (x) => { const t = Math.abs(x - (W - 1) / 2) / ((W - 1) / 2); return Math.max(0, 1 - t ** 3); };
  for (let y = 7; y < H - 7; y++) for (let x = 0; x < W; x++) {
    const v = (y - 7) / (H - 15);
    g.set(x, y, mix(T.top, T.bot, v), Math.round(228 * fade(x)));
  }
  for (let x = 0; x < W; x++) {
    const f = Math.max(0, 1 - (Math.abs(x - (W - 1) / 2) / ((W - 1) / 2)) ** 2);
    if (f <= 0.02) continue;
    for (const [y, c] of [[5, BGOLD], [6, GOLD_D], [H - 7, GOLD_D], [H - 6, BGOLD]]) g.set(x, y, c, Math.round(255 * f));
    if (x % 2 === 0) g.set(x, 9, [120, 110, 170], Math.round(110 * f));
  }
  const stud = (cx, cy, r) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (Math.abs(x) + Math.abs(y) <= r) g.set(cx + x, cy + y, Math.abs(x) + Math.abs(y) === r ? GOLD_D : y < 0 ? [255, 236, 160] : BGOLD); };
  stud(W / 2, 5, 4); stud(W / 2, H - 6, 4);
  for (const x of [W / 2 - 46, W / 2 + 46]) { stud(x, 5, 2); stud(x, H - 6, 2); }
  return g;
}
/** A soft starburst glow behind the banner title. */
function bannerBurst() {
  const W = 128, H = 64, g = new Img(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - W / 2 + 0.5) / (W / 2), dy = (y - H / 2 + 0.5) / (H / 2);
    const r = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    const rays = Math.max(0, Math.cos(ang * 8)) ** 6 * Math.max(0, 1 - r) * 0.7;
    const glow = Math.max(0, 1 - r) ** 2 * 0.55;
    const a = Math.min(1, rays + glow);
    if (a > 0.01) g.set(x, y, [255, 244, 210], Math.round(a * 200));
  }
  return g;
}
function bannerShine() {
  const W = 48, H = 36, g = new Img(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = x - W / 2 + (y - H / 2) * 0.55;
    const a = Math.exp(-((d / 5) ** 2)) * 70 + Math.exp(-(((d - 9) / 2) ** 2)) * 34;
    if (a > 2) g.set(x, y, [255, 255, 255], Math.round(a));
  }
  return g;
}
function bannerWing(left) {
  const g = new Img(20, 16);
  for (let k = 0; k < 3; k++) {
    const x0 = 3 + k * 6;
    for (let y = 0; y < 16; y++) {
      const dx = Math.round(Math.abs(y - 7.5) * 0.7);
      for (let w = 0; w < 2; w++) { const x = x0 + dx + w; if (x < 20) g.set(left ? x : 19 - x, y, w ? GOLD_D0 : BGOLD0, 255 - k * 70); }
    }
  }
  return g;
}

// ------------------------------------------------------------------------------------ locator bar waypoints
/** Gym marker: a gold-rimmed shield with a badge gem. */
function wpGym() {
  const g = new Img(32, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const nx = Math.abs(x - 15.5) / 13, ny = (y - 3) / 27;
    if (ny < 0 || ny > 1) continue;
    const half = ny < 0.55 ? 1 : Math.sqrt(Math.max(0, 1 - ((ny - 0.55) / 0.45) ** 2));
    if (nx > half) continue;
    const edge = nx > half - 0.16 || ny < 0.07 || ny > 0.93;
    g.set(x, y, edge ? (y < 14 ? [255, 230, 140] : GOLD) : mix([228, 72, 60], [120, 26, 30], ny));
  }
  // gem
  for (let y = 9; y <= 21; y++) for (let x = 9; x <= 22; x++) {
    const d = Math.abs(x - 15.5) / 6.5 + Math.abs(y - 15) / 6.5;
    if (d <= 1) g.set(x, y, d > 0.72 ? [255, 244, 210] : mix([255, 255, 255], [120, 210, 255], d * 1.3));
  }
  return outline(g, [30, 18, 20]);
}
/** Story marker: a bright four-point star. */
function wpQuest() {
  const g = new Img(32, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const dx = Math.abs(x - 15.5), dy = Math.abs(y - 15.5);
    const r = Math.pow(Math.pow(dx / 14, 0.55) + Math.pow(dy / 14, 0.55), 1 / 0.55);
    if (r <= 1) g.set(x, y, r > 0.8 ? GOLD : mix([255, 255, 240], [255, 214, 90], r));
  }
  return outline(g, [40, 24, 10]);
}

// ------------------------------------------------------------------------------------ build

// ------------------------------------------------------------------------------------ DBMon Pad menus
// A sleek dark-glass look: black glass panels, a neon lime accent, angled cuts and light streaks.
const NEON = [214, 255, 58], NEON_D = [120, 160, 20], GLASS = [14, 16, 24], GLASS2 = [26, 30, 44], EDGE = [70, 78, 104];
/** full-screen dim with faint diagonal stripes (tiled) */
function menuDim() {
  const g = new Img(32, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) g.set(x, y, (x + y) % 16 < 2 ? [40, 46, 64] : [4, 5, 10], (x + y) % 16 < 2 ? 150 : 132);
  return g;
}
/** main glass frame with notched corners and neon corner brackets (nine-slice) */
function menuFrame() {
  const W = 48, H = 48, g = new Img(W, H), c = 6;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const cut = (x + y < c) || (W - 1 - x + (H - 1 - y) < c);       // notched top-left and bottom-right
    if (cut) continue;
    const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1 || x + y === c || W - 1 - x + (H - 1 - y) === c;
    const v = y / (H - 1);
    g.set(x, y, edge ? EDGE : mix(GLASS2, GLASS, v), edge ? 255 : 236);
  }
  // neon brackets
  for (let i = 0; i < 12; i++) { g.set(c + i, 1, NEON); g.set(1, c + i, NEON); g.set(W - 2 - c - i, H - 2, NEON); g.set(W - 2, H - 2 - c - i, NEON); }
  for (let i = 0; i < c; i++) { g.set(c - i, 1 + i, NEON); g.set(W - 1 - c + i, H - 2 - i, NEON); }
  return g;
}
/** header plate: angled neon strip on the left, a dark band with a gradient */
function menuHead() {
  const W = 330, H = 30, g = new Img(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const slant = x - (H - y) * 0.6;
    if (slant < 0) continue;
    const v = y / (H - 1);
    let col = mix([34, 38, 56], [16, 18, 28], v), a = 245;
    if (slant < 8) col = mix(NEON, NEON_D, v);                    // neon slab
    else if (slant < 10) { col = [8, 9, 14]; }
    if (y === H - 1) col = NEON;
    if (y === 0 && slant >= 10) col = [70, 78, 104];
    // fading light streaks on the right
    if (slant > 200 && (x + y * 2) % 22 < 2) col = mix(col, [255, 255, 255], 0.12);
    g.set(x, y, col, a);
  }
  return g;
}
/** menu tiles: dark glass, angled right edge; hover lights the edge neon and lifts the body */
function menuTile(state) {
  const W = 150, H = 26, g = new Img(W, H);
  const body = state === 'h' ? [44, 52, 72] : state === 'p' ? [10, 12, 18] : [26, 30, 42];
  const body2 = state === 'h' ? [30, 36, 52] : state === 'p' ? [6, 7, 12] : [16, 18, 28];
  const rim = state === 'h' ? NEON : state === 'p' ? NEON_D : [64, 72, 98];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const right = W - 1 - x - y * 0.35;                           // angled right edge
    if (right < 0) continue;
    const edge = y === 0 || y === H - 1 || x === 0 || right < 1;
    let col = edge ? rim : mix(body, body2, y / (H - 1));
    if (!edge && x < 4) col = state === 'h' ? NEON : state === 'p' ? NEON_D : [90, 100, 130];   // accent bar on the left
    if (!edge && y === 1 && state !== 'p') col = mix(col, [255, 255, 255], 0.12);
    g.set(x, y, col, edge ? 255 : 238);
  }
  // icon well
  for (let y = 4; y < 22; y++) for (let x = 7; x < 25; x++) {
    const e = x === 7 || x === 24 || y === 4 || y === 21;
    g.set(x, y, e ? (state === 'h' ? NEON_D : [50, 56, 76]) : [8, 10, 16], 230);
  }
  return g;
}
function menuClose(state) {
  const g = new Img(18, 18);
  for (let y = 0; y < 18; y++) for (let x = 0; x < 18; x++) {
    const e = x === 0 || y === 0 || x === 17 || y === 17;
    g.set(x, y, e ? (state === 'h' ? NEON : [80, 88, 116]) : state === 'h' ? [60, 30, 36] : [24, 26, 38], 240);
  }
  for (let i = 4; i < 14; i++) for (const [x, y] of [[i, i], [17 - i, i], [i + 1, i], [16 - i, i]]) g.set(x, y, state === 'h' ? [255, 120, 120] : [236, 238, 246]);
  return g;
}

export function buildUIArt({ RP, types }) {
  const D = path.join(RP, 'textures/dbm');
  const save = (n, img) => img.save(path.join(D, `${n}.png`));
  let n = 0;
  save('wp_gym', wpGym()); save('wp_quest', wpQuest()); n += 2;
  save('m_dim', menuDim()); nine(D, 'm_frame', menuFrame(), 12); save('m_head', menuHead());
  for (const st of ['n', 'h', 'p']) { save(`m_tile_${st}`, menuTile(st)); n++; }
  save('m_close_n', menuClose('n')); save('m_close_h', menuClose('h')); n += 5;
  for (const t of ['l', 'd']) {
    for (const s of ['n', 'a', 'f']) { save(`ps_${s}_${t}`, partySlot(s, t)); save(`pc_${s}_${t}`, partyCard(s, t)); n += 2; }
    save(`bc_a_${t}`, battleCard(false, t)); save(`bc_f_${t}`, battleCard(true, t));
    nine(D, `pn_${t}`, panel(t), 7); nine(D, `pn2_${t}`, panel(t, true), 6);
    nine(D, `tab_${t}`, tab(t, false), 5); nine(D, `tabon_${t}`, tab(t, true), 5);
    nine(D, `bt_${t}`, btn(t), 5); nine(D, `log_${t}`, logBox(t), 5); nine(D, `turn_${t}`, btn(t), 5);
    save(`tl_${t}`, tile(t, false)); save(`pbg_${t}`, portraitBack(t));
    n += 13;
  }
  save('tl_s', tile('l', true));
  nine(D, 'bt_go', btn('l', [232, 64, 52]), 5);
  nine(D, 'bt_gold', btn('l', [236, 176, 40]), 5);
  for (let k = 0; k <= 20; k++) {
    const kk = String(k).padStart(2, '0');
    save(`hp${kk}`, bar(k, hpCol(k)));
    save(`xp${kk}`, bar(k, [80, 186, 255]));
    save(`sb${kk}`, bar(k, [255, 170, 60]));
    n += 3;
  }
  for (const [k, [lbl, c]] of Object.entries(STATUS)) { save(`st_${k}`, pill(lbl, c, 20)); n++; }
  for (const k of ['o', 's', 'x', 'e']) { save(`d_${k}`, dot(k)); n++; }
  save('g_m', small('male', [80, 150, 255])); save('g_f', small('female', [255, 110, 170]));
  save('shiny', outline(small('star', [255, 220, 70]), [120, 80, 10]));
  { const m = art('mega'); const g = new Img(9, 9); for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) { const p = m.get(Math.floor(x * 16 / 9), Math.floor(y * 16 / 9)); if (p[3]) g.set(x, y, p, p[3]); } save('mega', g); }
  for (const c of ['physical', 'special', 'status']) save(`cat_${c}`, catIcon(c));
  for (const t of types.order) {
    const col = hex2rgb(types.types[t].color), dark = hex2rgb(types.types[t].dark);
    save(`tp_${t}`, typePill(t, col, dark));
    save(`tip_${t}`, tooltip(col, dark));
    for (const c of ['physical', 'special', 'status']) save(`mv_${t}_${c}`, moveCard(t, col, dark, c));
    n += 5;
  }
  save('mv_none', moveCard('beast', [150, 152, 166], [80, 82, 96], null));
  save('mv_mega_on', smallButton([214, 84, 230], 'mega', 'MEGA'));
  save('mv_mega_off', smallButton([120, 110, 140], 'mega', 'MEGA'));
  save('mv_back', smallButton([110, 116, 136], 'back', 'BACK'));
  save('mn_fight', menuButton(RED, 'fight'));
  save('mn_bag', menuButton([240, 172, 44], 'bag'));
  save('mn_party', menuButton([74, 186, 96], 'party'));
  save('mn_run', menuButton([70, 136, 232], 'run'));
  save('mn_forfeit', menuButton([126, 130, 148], 'run'));
  save('mn_back', menuButton([110, 116, 136], 'back'));
  // story dialogue + quest tracker
  nine(D, 'dlg_box', dialogBox(), 9);
  save('dlg_pf', portraitFrame());
  for (const [f, c] of Object.entries(FACTIONS)) nine(D, `np_${f}`, namePlate(c), 6);
  nine(D, 'dlg_ch', choiceButton(), 6);
  save('dlg_next', nextArrow());
  nine(D, 'qt_bg', questBack(), 7);
  save('qt_icon', questIcon());
  save('bar_black', bar1([0, 0, 0]));
  save('ban_plate', bannerPlate());
  for (const t of Object.keys(BANNER_THEMES)) if (t !== 'gold') save(`ban_plate_${t}`, bannerPlate(t));
  save('ban_burst', bannerBurst());
  save('ban_shine', bannerShine());
  save('ban_wing_l', bannerWing(true));
  save('ban_wing_r', bannerWing(false));
  n += 11 + Object.keys(FACTIONS).length;
  console.log(`[uiart] ${n + 14} UI textures in textures/dbm`);
}
