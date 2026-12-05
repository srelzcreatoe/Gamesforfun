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

// isometric cube capsule (the DBMon "capsule" is a cube, not a ball)
export function capsuleIcon(hex, opts = {}) {
  const g = canvas();
  const c = hex2rgb(hex);
  const white = opts.lower ? hex2rgb(opts.lower) : [236, 236, 240];
  const top = shade(c, 1.22), left = c, right = shade(c, 0.74);
  const wl = white, wr = shade(white, 0.78);
  const band = [34, 30, 40];
  // vertices
  const T = [8, 1], L = [1.5, 4.6], R = [14.5, 4.6], C = [8, 8.2], BL = [1.5, 11.6], BR = [14.5, 11.6], B = [8, 15.2];
  g.poly([T, R, C, L], (x, y) => (x + y < 9 ? shade(top, 1.08) : top));
  const midY = (x) => { const t = Math.abs(x + 0.5 - 8) / 6.5; return 8.2 + 0 * t + (-3.6 * t) + 3.4; };
  g.poly([L, C, B, BL], (x, y) => { const m = 4.6 + ((x + 0.5 - 1.5) / 6.5) * 3.6 + 3.4; return y + 0.5 < m - 0.6 ? left : y + 0.5 < m + 0.6 ? band : wl; });
  g.poly([C, R, BR, B], (x, y) => { const m = 8.2 - ((x + 0.5 - 8) / 6.5) * 3.6 + 3.4; return y + 0.5 < m - 0.6 ? right : y + 0.5 < m + 0.6 ? band : wr; });
  // front edge button
  g.rect(7, 10, 2, 2, [250, 250, 250]);
  g.set(7, 10, [255, 255, 255]);
  g.set(8, 11, [190, 190, 200]);
  if (opts.mark) g.set(5, 4, opts.mark), g.set(6, 4, opts.mark), g.set(10, 4, opts.mark), g.set(9, 4, opts.mark);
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
    case 'capsule': return capsuleIcon(item.color, { lower: item.key === 'lux_capsule' ? '#d8b040' : undefined, mark: item.key === 'omni_capsule' ? [255, 90, 200] : undefined });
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
  return T;
}
