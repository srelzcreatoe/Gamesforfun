// Shared helpers: colour math, seeded RNG / hash noise, PNG writing, fs helpers.
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export function hex2rgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgb2hex([r, g, b]) {
  return '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
}
export function rgb2hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
export function hsl2rgb([h, s, l]) {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3) * 255, hue(p, q, h) * 255, hue(p, q, h - 1 / 3) * 255];
}
/** multiply brightness (k>1 lighter), with slight hue-shift toward warm when lighter / cool when darker (pixel-art style) */
export function shade(rgb, k) {
  const [h, s, l] = rgb2hsl(rgb);
  let nh = h;
  if (k < 1) nh = h + (0.62 - h) * (1 - k) * 0.12; // drift toward blue-ish
  else nh = h + (0.12 - h) * (k - 1) * 0.10; // drift toward warm yellow
  const nl = clamp(l * k + (k > 1 ? (k - 1) * 0.12 : 0), 0, 1);
  const ns = clamp(s * (k < 1 ? 1 + (1 - k) * 0.25 : 1 - (k - 1) * 0.2), 0, 1);
  return hsl2rgb([(nh + 1) % 1, ns, nl]);
}
export function mix(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
export function luminance([r, g, b]) {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

// --- deterministic randomness -------------------------------------------------------------
export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** integer lattice hash -> [0,1) */
export function hash3(x, y, z, s = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647) + Math.imul(s | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** smooth value noise in 3D */
export function vnoise(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const sm = (t) => t * t * (3 - 2 * t);
  const u = sm(xf), v = sm(yf), w = sm(zf);
  let r = 0;
  for (let dx = 0; dx < 2; dx++)
    for (let dy = 0; dy < 2; dy++)
      for (let dz = 0; dz < 2; dz++) {
        const wgt = (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
        r += wgt * hash3(xi + dx, yi + dy, zi + dz, s);
      }
  return r;
}

// --- image -----------------------------------------------------------------------------------
export class Img {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.d = new Uint8Array(w * h * 4);
  }
  set(x, y, [r, g, b], a = 255) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.d[i] = clamp(Math.round(r), 0, 255);
    this.d[i + 1] = clamp(Math.round(g), 0, 255);
    this.d[i + 2] = clamp(Math.round(b), 0, 255);
    this.d[i + 3] = clamp(Math.round(a), 0, 255);
  }
  get(x, y) {
    const i = (y * this.w + x) * 4;
    return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]];
  }
  fill(x0, y0, w, h, c, a = 255) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, c, a);
  }
  blit(src, dx, dy) {
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        const p = src.get(x, y);
        if (p[3] === 0) continue;
        this.set(dx + x, dy + y, p, p[3]);
      }
  }
  toPNG() {
    const png = new PNG({ width: this.w, height: this.h });
    png.data = Buffer.from(this.d);
    return PNG.sync.write(png);
  }
  save(file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, this.toPNG());
  }
  static load(file) {
    const png = PNG.sync.read(fs.readFileSync(file));
    const im = new Img(png.width, png.height);
    im.d = new Uint8Array(png.data);
    return im;
  }
}

export function writeJSON(file, obj, pretty = true) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, pretty ? 2 : 0) + '\n');
}
export function writeText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
export const r1 = (v) => Math.round(v * 1000) / 1000;

/** Split a game texture (alpha = inverse glow) into preview maps: opaque colour + emissive. */
export function previewMaps(img) {
  const col = new Img(img.w, img.h), emi = new Img(img.w, img.h);
  for (let i = 0; i < img.d.length; i += 4) {
    const e = 1 - img.d[i + 3] / 255;
    for (let c = 0; c < 3; c++) { col.d[i + c] = img.d[i + c]; emi.d[i + c] = Math.round(img.d[i + c] * e); }
    col.d[i + 3] = 255; emi.d[i + 3] = 255;
  }
  return { col, emi };
}
