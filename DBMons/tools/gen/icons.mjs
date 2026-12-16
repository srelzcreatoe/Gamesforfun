// Procedural 16x16 pixel-art icons for items and blocks (Minecraft style: dark outline,
// top-left light, hue-shifted shading).
import { Img, hex2rgb, shade, mix, hash3, clamp } from '../lib/util.mjs';

const OUT = [24, 20, 28];
function canvas() {
  const img = new Img(16, 16);
  const g = {
    img,
    set: (x, y, c, a = 255) => img.set(x, y, c, a),
    get: (x, y) => img.get(x, y),
    poly(pts, colFn) {
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          let inside = false;
          const X = x + 0.5, Y = y + 0.5;
          for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const [xi, yi] = pts[i], [xj, yj] = pts[j];
            if (yi > Y !== yj > Y && X < ((xj - xi) * (Y - yi)) / (yj - yi) + xi) inside = !inside;
          }
          if (inside) { const c = colFn(x, y); if (c) img.set(x, y, c); }
        }
    },
    disc(cx, cy, r, colFn) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d <= r) { const c = colFn(x, y, d / r); if (c) img.set(x, y, c); } }
    },
    rect(x0, y0, w, h, colFn) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const c = typeof colFn === 'function' ? colFn(x, y) : colFn; if (c) img.set(x, y, c); } },
    outline(col = OUT) {
      const d = img.d.slice();
      const A = (x, y) => (x < 0 || y < 0 || x > 15 || y > 15 ? 0 : d[(y * 16 + x) * 4 + 3]);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (!A(x, y) && (A(x - 1, y) || A(x + 1, y) || A(x, y - 1) || A(x, y + 1))) img.set(x, y, col);
    },
  };
  return g;
}

// shell/gem colours per capsule kind (kept in step with CAP_STYLE in npc.mjs)
const CAP_LOWER = { apex_capsule: '#2a2a32', dusk_capsule: '#2c2a3a', lux_capsule: '#d8b040', heal_capsule: '#ffffff' };
const CAP_GEM = { capsule: '#9ff0ff', prime_capsule: '#bfe0ff', apex_capsule: '#fff2a0', swift_capsule: '#c8ffff', dusk_capsule: '#ffd870', tide_capsule: '#8ff0e0', heal_capsule: '#ffd0e8', lux_capsule: '#ffe080', omni_capsule: '#ffb0ff' };
// isometric cube capsule (the DBMon "capsule" is a cube, not a ball)
export function capsuleIcon(hex, opts = {}) {
  const g = canvas();
  const c = hex2rgb(hex);
  const white = opts.lower ? hex2rgb(opts.lower) : [236, 236, 240];
  const top = shade(c, 1.22), left = c, right = shade(c, 0.74);
  const wl = white, wr = shade(white, 0.78);
  const band = [58, 60, 72];
  // vertices
  const T = [8, 1], L = [1.5, 4.6], R = [14.5, 4.6], C = [8, 8.2], BL = [1.5, 11.6], BR = [14.5, 11.6], B = [8, 15.2];
  g.poly([T, R, C, L], (x, y) => (x + y < 9 ? shade(top, 1.08) : top));
  const midY = (x) => { const t = Math.abs(x + 0.5 - 8) / 6.5; return 8.2 + 0 * t + (-3.6 * t) + 3.4; };
  g.poly([L, C, B, BL], (x, y) => { const m = 4.6 + ((x + 0.5 - 1.5) / 6.5) * 3.6 + 3.4; return y + 0.5 < m - 0.6 ? left : y + 0.5 < m + 0.6 ? band : wl; });
  g.poly([C, R, BR, B], (x, y) => { const m = 8.2 - ((x + 0.5 - 8) / 6.5) * 3.6 + 3.4; return y + 0.5 < m - 0.6 ? right : y + 0.5 < m + 0.6 ? band : wr; });
  // glowing core gem in a graphite frame on the front-left face
  const gem = opts.gem ? hex2rgb(opts.gem) : [150, 240, 255];
  g.rect(3, 8, 3, 3, [62, 64, 76]);
  g.rect(4, 9, 2, 2, gem);
  g.set(4, 9, [255, 255, 255]);
  // emblem on top
  g.set(8, 4, opts.mark || [255, 255, 255]); g.set(7, 4, shade(top, 1.3)); g.set(9, 4, shade(top, 1.3)); g.set(8, 3, shade(top, 1.3)); g.set(8, 5, shade(top, 0.9));
  // edge highlight
  for (let i = 0; i < 6; i++) g.set(2 + i, 4 - Math.round(i * 0.5) + 0, shade(top, 1.25));
  g.outline();
  return g.img;
}

function bottle(hex, opts = {}) {
  const g = canvas();
  const liq = hex2rgb(hex);
  const glass = [206, 226, 236];
  g.rect(6, 1, 4, 2, opts.cap ? hex2rgb(opts.cap) : [120, 86, 60]);
  g.rect(6, 3, 4, 2, (x) => (x === 6 ? [235, 245, 250] : glass));
  g.disc(8, 10.2, 5.2, (x, y, t) => {
    if (y < 7) return x < 7 ? [240, 248, 255] : glass;
    const base = t > 0.8 ? shade(liq, 0.75) : liq;
    if (x < 6 && y < 10) return shade(liq, 1.35);
    return base;
  });
  g.set(5, 9, [255, 255, 255]); g.set(5, 10, [255, 255, 255]);
  if (opts.plus) { const w = [255, 255, 255]; g.set(8, 10, w); g.set(7, 10, w); g.set(9, 10, w); g.set(8, 9, w); g.set(8, 11, w); }
  g.outline();
  return g.img;
}

function spray(hex) {
  const g = canvas();
  const c = hex2rgb(hex);
  g.rect(5, 5, 6, 10, (x) => (x === 5 ? shade(c, 1.3) : x === 10 ? shade(c, 0.75) : c));
  g.rect(5, 8, 6, 3, (x) => (x === 5 ? [255, 255, 255] : [235, 235, 240]));
  g.rect(6, 2, 3, 3, [190, 190, 200]);
  g.rect(9, 2, 3, 1, [150, 150, 160]);
  g.set(12, 1, [255, 255, 255]); g.set(13, 2, [220, 240, 255]); g.set(13, 0, [220, 240, 255]);
  g.outline();
  return g.img;
}

function gem(hex, small) {
  const g = canvas();
  const c = hex2rgb(hex);
  const s = small ? 0.75 : 1;
  const P = (x, y) => [8 + (x - 8) * s, 8.5 + (y - 8.5) * s];
  g.poly([P(8, 1), P(14, 6), P(8, 15.5), P(2, 6)], (x, y) => {
    if (y < 6 * s + 2) return x < 8 ? shade(c, 1.35) : shade(c, 1.1);
    return x < 8 ? c : shade(c, 0.72);
  });
  g.set(6, 5, [255, 255, 255]); g.set(5, 6, [255, 255, 255]);
  g.outline(shade(c, 0.35));
  return g.img;
}

function shard(hex) {
  const g = canvas();
  const c = hex2rgb(hex);
  g.poly([[9, 1], [13, 7], [10, 15], [5, 10], [6, 5]], (x, y) => (x < 9 ? shade(c, 1.2) : shade(c, 0.82)));
  g.poly([[4, 6], [6, 9], [4, 13], [2, 9]], (x) => shade(c, 0.95));
  g.set(8, 4, [255, 255, 255]); g.set(7, 6, [255, 255, 255]);
  g.outline();
  return g.img;
}

function drop(hex) {
  const g = canvas();
  const c = hex2rgb(hex);
  for (let y = 1; y < 16; y++) { const w = y < 8 ? (y - 1) * 0.62 : Math.sqrt(Math.max(0, 25 - (y - 10) ** 2)); for (let x = 0; x < 16; x++) if (Math.abs(x + 0.5 - 8) <= w) g.set(x, y, x < 7 && y > 8 && y < 12 ? shade(c, 1.4) : x > 9 ? shade(c, 0.78) : c); }
  g.outline();
  return g.img;
}

function berry(hex) {
  const g = canvas();
  const c = hex2rgb(hex);
  g.disc(8, 9.5, 5.5, (x, y, t) => (x < 7 && y < 9 ? shade(c, 1.3) : t > 0.75 ? shade(c, 0.75) : c));
  g.set(6, 7, [255, 255, 255]);
  g.rect(8, 2, 1, 3, [90, 60, 30]);
  g.poly([[9, 3], [13, 1.5], [14, 3], [10, 5]], () => [80, 170, 60]);
  for (const [x, y] of [[10, 11], [7, 12], [11, 8]]) g.set(x, y, shade(c, 1.15));
  g.outline();
  return g.img;
}

function candy(hex) {
  const g = canvas();
  const c = hex2rgb(hex);
  g.disc(8, 8, 4.2, (x, y, t) => ((x + y) % 4 < 2 ? c : [255, 255, 255]));
  g.poly([[3.5, 8], [0.5, 5], [0.5, 11]], () => shade(c, 0.85));
  g.poly([[12.5, 8], [15.5, 5], [15.5, 11]], () => shade(c, 0.85));
  g.set(6, 6, [255, 255, 255]);
  g.outline();
  return g.img;
}

function pad(hex) {
  const g = canvas();
  const c = hex2rgb(hex);
  g.rect(2, 2, 12, 13, (x, y) => (x === 2 || y === 2 ? shade(c, 1.25) : x === 13 || y === 14 ? shade(c, 0.7) : c));
  g.rect(4, 4, 8, 6, (x, y) => (y === 4 ? [140, 230, 255] : (x + y) % 5 === 0 ? [120, 210, 240] : [60, 150, 210]));
  g.rect(5, 6, 2, 2, [255, 255, 255]);
  g.rect(4, 11, 2, 2, [240, 240, 240]);
  g.rect(9, 11, 3, 1, [40, 40, 50]);
  g.rect(9, 13, 3, 1, [40, 40, 50]);
  g.outline();
  return g.img;
}

function rod() {
  const g = canvas();
  for (let i = 0; i < 13; i++) g.set(2 + i, 14 - i, i < 4 ? [70, 50, 40] : [150, 100, 60]);
  for (let i = 0; i < 12; i++) g.set(3 + i, 15 - i, i < 4 ? [50, 36, 28] : [110, 72, 44]);
  for (let y = 2; y < 11; y++) g.set(14, y, [230, 230, 230]);
  g.rect(13, 10, 3, 3, (x, y) => (y === 10 ? [255, 80, 80] : [250, 250, 250]));
  g.rect(3, 11, 2, 2, [200, 60, 60]);
  g.outline();
  return g.img;
}

function megaRing() {
  // a gold band holding a swirling keystone
  const g = canvas();
  g.disc(8, 10, 5.2, (x, y, t) => (t > 0.62 ? (y < 10 ? [255, 222, 120] : [214, 160, 50]) : null));
  const rb = [[255, 110, 200], [255, 226, 90], [110, 240, 255], [180, 120, 255]];
  g.disc(8, 5, 3.4, (x, y, t) => { const a = Math.atan2(y + 0.5 - 5, x + 0.5 - 8); const k = Math.floor(((a + Math.PI) / (2 * Math.PI)) * 4 + t * 1.5) % 4; return t < 0.35 ? [255, 255, 255] : rb[k]; });
  g.outline();
  return g.img;
}

function charm() {
  const g = canvas();
  for (let i = 0; i < 6; i++) { g.set(4 + i, 1 + Math.round(Math.abs(i - 2.5)), [220, 200, 120]); }
  g.disc(8, 10, 4.5, (x, y, t) => (t < 0.55 ? (x < 8 && y < 10 ? [255, 255, 255] : [200, 230, 255]) : [230, 190, 80]));
  g.outline();
  return g.img;
}

function badge(hex, i) {
  const g = canvas();
  const c = hex2rgb(hex);
  const n = 5 + (i % 4);
  const pts = [];
  for (let k = 0; k < n * 2; k++) { const a = (k / (n * 2)) * Math.PI * 2 - Math.PI / 2; const r = k % 2 ? 4 : 7; pts.push([8 + Math.cos(a) * r, 8 + Math.sin(a) * r]); }
  g.poly(pts, (x, y) => (x + y < 15 ? shade(c, 1.3) : shade(c, 0.85)));
  g.disc(8, 8, 2.2, () => [255, 250, 230]);
  g.outline();
  return g.img;
}

export function itemIcon(item) {
  switch (item.cat) {
    case 'capsule': return capsuleIcon(item.color, { lower: CAP_LOWER[item.key], gem: CAP_GEM[item.key], mark: item.key === 'omni_capsule' ? [255, 150, 240] : item.key === 'apex_capsule' ? [40, 40, 48] : undefined });
    case 'medicine':
      if (item.key === 'cure_spray') return spray(item.color);
      if (item.revive) return shard(item.color);
      if (item.pp) return drop(item.color);
      return bottle(item.color, { plus: item.key === 'full_restore', cap: item.key === 'max_tonic' ? '#f0f0f0' : undefined });
    case 'berry': return berry(item.color);
    case 'candy': return candy(item.color);
    case 'crystal': return gem(item.color);
    case 'key':
      if (item.key === 'db_pad') return pad(item.color);
      if (item.key === 'lure_rod') return rod();
      if (item.key === 'mega_ring') return megaRing();
      return charm();
  }
  return gem(item.color, true);
}
export { badge as badgeIcon };

// ------------------------------------------------------------------------------- block textures
function noiseFill(img, base, amt, s) {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const n = hash3(x, y, s) - 0.5; img.set(x, y, shade(base, 1 + n * amt)); }
}
export function blockTextures() {
  const T = {};
  // healing station: white machine with pink cross top, panel sides
  { const im = new Img(16, 16); noiseFill(im, [236, 232, 238], 0.08, 1);
    for (let i = 0; i < 16; i++) { im.set(i, 0, [190, 186, 196]); im.set(i, 15, [150, 146, 160]); im.set(0, i, [190, 186, 196]); im.set(15, i, [150, 146, 160]); }
    for (let y = 4; y < 12; y++) for (let x = 6; x < 10; x++) { im.set(x, y, [255, 110, 150]); im.set(y, x, [255, 110, 150]); }
    T.dbmon_station_top = im; }
  { const im = new Img(16, 16); noiseFill(im, [226, 222, 230], 0.08, 2);
    for (let x = 0; x < 16; x++) { im.set(x, 0, [200, 196, 206]); im.set(x, 15, [120, 116, 130]); im.set(x, 11, [255, 120, 160]); im.set(x, 12, [220, 90, 130]); }
    for (let y = 3; y < 9; y++) for (let x = 3; x < 13; x++) im.set(x, y, y === 3 ? [120, 220, 255] : [50, 120, 180]);
    T.dbmon_station_side = im; }
  // PC terminal
  { const im = new Img(16, 16); noiseFill(im, [70, 90, 120], 0.1, 3);
    for (let y = 2; y < 10; y++) for (let x = 2; x < 14; x++) im.set(x, y, (x + y) % 7 === 0 ? [140, 255, 200] : [30, 200, 160]);
    for (let x = 3; x < 13; x += 2) im.set(x, 12, [220, 230, 240]);
    for (let i = 0; i < 16; i++) { im.set(i, 0, [110, 130, 160]); im.set(i, 15, [40, 50, 70]); }
    T.dbmon_terminal_front = im; }
  { const im = new Img(16, 16); noiseFill(im, [80, 100, 130], 0.1, 4); for (let i = 0; i < 16; i++) { im.set(i, 0, [110, 130, 160]); im.set(i, 15, [40, 50, 70]); } for (let y = 4; y < 12; y += 2) for (let x = 3; x < 13; x++) im.set(x, y, [60, 76, 100]); T.dbmon_terminal_side = im; }
  // league floor tile
  { const im = new Img(16, 16); noiseFill(im, [230, 225, 214], 0.06, 5); for (let i = 0; i < 16; i++) { im.set(i, 0, [200, 190, 170]); im.set(0, i, [200, 190, 170]); } im.set(8, 8, [220, 180, 80]); im.set(7, 8, [220, 180, 80]); im.set(8, 7, [220, 180, 80]); im.set(9, 8, [220, 180, 80]); im.set(8, 9, [220, 180, 80]); T.dbmon_tile = im; }
  Object.assign(T, groveTextures());
  return T;
}

// ------------------------------------------------------------------------------- Dreamroot Grove
// A small custom biome: mint moss over violet soil, pale lilac dreamroot trees with blossom canopies,
// glowing caps, pink blooms and dream crystals.
function groveTextures() {
  const T = {};
  const H = (x, y, s) => hash3(x, y, s);
  const DIRT = [112, 82, 94];
  const dirt = (s) => {
    const im = new Img(16, 16); noiseFill(im, DIRT, 0.16, s);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const h = H(x, y, s + 9); if (h < 0.07) im.set(x, y, [84, 58, 74]); else if (h > 0.95) im.set(x, y, [156, 124, 138]); }
    return im;
  };
  const GRASS = [[102, 184, 138], [120, 200, 150], [148, 220, 168], [84, 160, 124]];
  T.dbmon_grove_dirt = dirt(31);
  { const im = new Img(16, 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const h = H(x, y, 32); im.set(x, y, GRASS[h < 0.3 ? 0 : h < 0.7 ? 1 : h < 0.9 ? 2 : 3]); }
    for (const [x, y] of [[3, 4], [11, 2], [7, 11], [13, 12]]) im.set(x, y, [255, 176, 214]);   // fallen petals
    for (const [x, y] of [[5, 13], [12, 7]]) im.set(x, y, [196, 255, 246]);                     // glow specks
    T.dbmon_grove_grass_top = im; }
  { const im = dirt(33);
    for (let x = 0; x < 16; x++) {
      const drip = 3 + Math.floor(H(x, 0, 34) * 3) - (x % 5 === 2 ? 1 : 0);
      for (let y = 0; y < drip; y++) { const h = H(x, y, 35); im.set(x, y, GRASS[y === drip - 1 ? 3 : h < 0.5 ? 0 : 1]); }
    }
    im.set(4, 1, [255, 176, 214]); im.set(12, 0, [196, 255, 246]);
    T.dbmon_grove_grass_side = im; }
  // dreamroot log: pale lilac bark with faint cyan runes
  { const im = new Img(16, 16); noiseFill(im, [204, 186, 224], 0.08, 36);
    for (let x = 0; x < 16; x++) {
      const groove = x % 4 === 1 || (x % 4 === 3 && H(x, 0, 37) < 0.4);
      if (groove) for (let y = 0; y < 16; y++) if (H(x, y, 38) > 0.15) im.set(x, y, [164, 140, 196]);
    }
    for (let y = 0; y < 16; y++) if (H(0, y, 39) < 0.3) im.set(Math.floor(H(1, y, 39) * 16), y, [226, 212, 238]);
    for (const [x, y] of [[6, 3], [6, 4], [7, 5], [6, 6], [10, 10], [11, 10], [10, 11], [2, 12], [3, 13]]) im.set(x, y, [126, 238, 236]);
    T.dbmon_grove_log = im; }
  { const im = new Img(16, 16); noiseFill(im, [232, 218, 238], 0.05, 40);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const r = Math.hypot(x - 7.5, y - 7.5);
      if (r > 6.6) im.set(x, y, [168, 144, 200]);
      else if (r <= 1.2) im.set(x, y, [150, 240, 236]);
      else if (Math.round(r) % 2 === 0) im.set(x, y, [206, 188, 222]);
    }
    T.dbmon_grove_log_top = im; }
  // blossom leaves (alpha tested)
  { const im = new Img(16, 16);
    const C = [[238, 146, 198], [250, 176, 216], [214, 124, 190], [186, 136, 226], [255, 214, 236]];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if (H(x, y, 41) < 0.16) continue;                       // holes
      const k = H(x, y, 42);
      im.set(x, y, C[k < 0.35 ? 0 : k < 0.62 ? 1 : k < 0.8 ? 2 : k < 0.93 ? 3 : 4]);
    }
    T.dbmon_grove_leaves = im; }
  // glowcap (cross plant): a tall cyan cap and a small violet one
  { const im = new Img(16, 16);
    const cap = (cx, cy, rx, ry, base, hi) => {
      for (let y = Math.floor(cy - ry); y <= cy; y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const t = ((x - cx) / (rx + 0.5)) ** 2 + ((y - cy) / (ry + 0.5)) ** 2;
        if (t <= 1) im.set(x, y, y < cy - ry / 2 ? hi : base);
      }
    };
    for (let y = 9; y < 16; y++) { im.set(6, y, [230, 226, 240]); im.set(7, y, [206, 200, 222]); }
    cap(6.5, 9, 4, 4, [70, 214, 226], [160, 250, 250]);
    for (const [x, y] of [[4, 7], [8, 6], [6, 8]]) im.set(x, y, [255, 255, 255]);
    for (let y = 12; y < 16; y++) im.set(12, y, [226, 220, 238]);
    cap(12, 12, 2, 2, [168, 120, 255], [214, 186, 255]);
    im.set(12, 10, [255, 255, 255]);
    T.dbmon_glowcap = im; }
  // grove bloom (cross plant)
  { const im = new Img(16, 16);
    const stem = [76, 158, 116], leaf = [96, 186, 132];
    for (let y = 7; y < 16; y++) im.set(8, y, stem);
    for (let y = 10; y < 16; y++) im.set(4, y, stem);
    for (const [x, y] of [[9, 12], [10, 11], [7, 13], [6, 12], [5, 14], [3, 13]]) im.set(x, y, leaf);
    const flower = (cx, cy, r, petal, dark, core) => {
      for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) { const d = Math.hypot(x - cx, y - cy); if (d <= r + 0.3) im.set(x, y, d > r - 0.7 ? dark : petal); }
      im.set(cx, cy, core);
    };
    flower(8, 5, 3, [255, 150, 206], [226, 104, 172], [255, 232, 120]);
    flower(4, 9, 1, [196, 160, 255], [160, 120, 236], [255, 240, 160]);
    T.dbmon_grove_bloom = im; }
  // dream crystal: cyan-to-violet facets
  { const im = new Img(16, 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const c = mix([150, 246, 255], [168, 110, 246], y / 15);
      const facet = (x + y) % 6 === 0 ? 1.25 : (x - y + 16) % 7 === 0 ? 0.85 : 1;
      im.set(x, y, shade(c, facet));
    }
    for (let y = 0; y < 16; y++) { im.set(0, y, [110, 80, 200]); im.set(15, y, [110, 80, 200]); }
    for (let y = 1; y < 6; y++) im.set(3, y, [255, 255, 255]);
    T.dbmon_dream_crystal = im; }
  return T;
}
