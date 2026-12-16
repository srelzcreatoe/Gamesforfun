// Procedural pixel-art painter. Every texel is painted from its 3D position on the model, so
// patterns (stripes, spots, gradients) flow continuously across cubes like hand-painted skins.
// Emissive (glowing) texels are written with alpha < 255: the creature material is
// `entity_emissive_alpha`, where lower alpha = more glow (colour is kept).
import { hex2rgb, shade, mix, hash3, vnoise, clamp, rgb2hsl, hsl2rgb } from '../lib/util.mjs';

const WHITE = [255, 255, 255];
const SCLERA = [250, 250, 252], SCLERA_SH = [212, 218, 232];

export function makePalette(colors) {
  const pal = {};
  for (const k of ['primary', 'secondary', 'accent', 'detail', 'eye']) pal[k] = hex2rgb(colors[k]);
  pal.flameTip = mix(pal.accent, [255, 250, 220], 0.6);
  pal.flameMid = pal.accent;
  pal.flameBase = shade(mix(pal.accent, pal.primary, 0.45), 0.92);
  // leaf colour: the greenest of the palette, else a nice default
  const cands = [pal.accent, pal.secondary, pal.primary].map((c) => ({ c, hsl: rgb2hsl(c) }));
  const green = cands.find(({ hsl: [h, s, l] }) => h > 0.2 && h < 0.45 && s > 0.25 && l > 0.2 && l < 0.8);
  pal.leaf = green ? green.c : [96, 184, 64];
  pal.ivory = [246, 240, 222];
  pal.accentDark = shade(pal.accent, 0.72);
  pal.nose = shade(mix(pal.detail, [60, 30, 36], 0.4), 0.85);
  pal.mouth = shade(mix(pal.detail, [120, 30, 40], 0.5), 0.9);
  pal.tongue = [232, 112, 128];
  pal.blush = mix(mix(pal.primary, [255, 120, 150], 0.65), WHITE, 0.15);
  const dl = rgb2hsl(pal.detail)[2];
  pal.ink = dl < 0.3 ? pal.detail : shade(pal.detail, 0.45);
  return pal;
}

export function colorOf(pal, key) {
  if (Array.isArray(key)) return key;
  return pal[key] || pal.primary;
}

/**
 * Build the painter.
 * ctx: { pal, look, scale, seed }
 */
export function makePainter(ctx) {
  const { pal, look, seed } = ctx;
  const pattern = look.pattern;
  // dorsal marking (computed per species by the body plan): a type motif painted down the back
  const mark = look.marking && typeof look.marking === 'object' ? look.marking : null;
  const markCol = mark ? colorOf(pal, mark.color) : null;
  return function paintRect(img, r) {
    const { cube, fi, face } = r;
    const P = cube.paint;
    for (let ty = 0; ty < r.h; ty++)
      for (let tx = 0; tx < r.w; tx++) {
        const fu = (tx + 0.5) / r.w, fv = (ty + 0.5) / r.h;
        const p = fi.at(fu, fv);
        const t = { P, p, n: fi.n, fu, fv, tx, ty, tw: r.w, th: r.h, face, cube };
        let [col, glow] = texel(t);
        img.set(r.x + tx, r.y + ty, col, Math.round(255 * (1 - clamp(glow, 0, 1))));
      }
  };

  function texel(t) {
    const { P } = t;
    const mat = P.mat || 'skin';
    let col, glow = P.glow || 0;
    switch (mat) {
      case 'flame': return flame(t);
      case 'leaf': col = leaf(t); break;
      case 'crystal': [col, glow] = crystal(t); break;
      case 'shell': col = shell(t); break;
      case 'feather': col = feather(t); break;
      case 'membrane': col = membrane(t); break;
      case 'fin': [col, glow] = fin(t); break;
      case 'cloud': col = cloud(t); break;
      case 'metal': col = metal(t); break;
      case 'rock': col = rock(t); break;
      case 'eye': return eye(t);
      case 'pupil': return pupil(t);
      case 'lid': col = lid(t); break;
      case 'ivory': col = solid(t, pal.ivory, 0.03); break;
      case 'mouth': col = pal.mouth; break;
      case 'brow': col = shade(colorOf(pal, P.color || 'detail'), 0.9); break;
      case 'glowball': return [mix(colorOf(pal, P.color || 'accent'), WHITE, 0.35 + 0.3 * (1 - t.fv)), 1];
      default: col = skin(t); if (t.tipHit && P.tipGlow) glow = Math.max(glow, P.tipGlow);
    }
    return [col, glow];
  }

  // all noise is sampled at |x| so the left and right halves of a creature are exact mirror images
  function noiseK(p, amt, s = 0) {
    return 1 + (hash3(Math.floor(Math.abs(p[0]) + 1000), Math.floor(p[1] + 1000), Math.floor(p[2] + 1000), seed + s) - 0.5) * amt;
  }
  function sideShade(t, col) {
    // light from above: top rows slightly lighter, bottom rows darker; down faces darker
    let k = 1;
    if (t.face === 'up') k = 1.05;
    else if (t.face === 'down') k = 0.86;
    else {
      k = 1.05 - 0.12 * t.fv;
      if (t.ty === 0 && t.th >= 3) k *= 1.05; // rim highlight
      if (t.ty === t.th - 1 && t.th >= 3) k *= 0.94;
    }
    return shade(col, k);
  }
  function solid(t, c, n = 0.05) {
    return sideShade(t, shade(c, noiseK(t.p, n)));
  }

  // ---------------------------------------------------------------- skin + patterns
  function skin(t) {
    const { P, p } = t;
    let base = colorOf(pal, P.color || 'primary');
    let c = base;
    const absx = Math.abs(p[0]);
    // tip colouring (ears/tails/horn tips)
    if (P.tip) {
      const { axis, from, to, color, start = 0.65 } = P.tip;
      const ai = { x: 0, y: 1, z: 2 }[axis];
      const v = ai === 0 ? absx : p[ai];
      const tt = (v - from) / (to - from || 1);
      if (tt >= start) { c = colorOf(pal, color); t.tipHit = true; }
    }
    const bellyHit = P.belly && P.belly(p, t.n, t.face);
    if (bellyHit) c = colorOf(pal, P.bellyColor || 'secondary');
    if (P.pattern !== false && c === base) c = applyPattern(t, c);
    if (mark && !bellyHit && !P.tip && P.pattern !== false && !P.color) { const mc = markingAt(t, c); if (mc) c = mc; }
    if (P.socks && p[1] < P.socks) c = colorOf(pal, P.socksColor || 'secondary');
    // outlined pieces (curls, plates): a 1-texel rim in another colour
    if (P.outline && (t.tx === 0 || t.ty === 0 || t.tx === t.tw - 1 || t.ty === t.th - 1) && t.tw > 1 && t.th > 1) c = colorOf(pal, P.outline);
    // clean, toy-like finish: very light value noise, no speckle
    const out = shade(c, noiseK(p, P.smooth ? 0.018 : 0.04));
    return sideShade(t, out);
  }

  /** Dorsal motif: u = 0 on the spine .. 1 at the body's side, v = 0 at the neck .. 1 at the hips. */
  function markingAt(t, c) {
    const M = mark, { p, face } = t;
    if ((t.P.zone || 'body') !== 'body') return null;
    if (M.axis === 'y' ? face !== 'south' : face !== 'up') return null;
    const u = Math.abs(p[0]) / M.hw;
    const v = M.axis === 'y' ? (M.a1 - p[1]) / (M.a1 - M.a0) : (p[2] - M.a0) / (M.a1 - M.a0);
    if (v < 0 || v > 1 || u > 1.2) return null;
    const px = 1 / M.hw;                 // one texel in u units (keeps thin lines >= 1px)
    const fr = (x) => x - Math.floor(x);
    let hit = false;
    switch (M.kind) {
      case 'stripe': hit = u < Math.max(px * 1.01, 0.14) && v > 0.04 && v < 0.96; break;
      case 'saddle': {
        // a soft shoulder saddle with a scalloped lower edge (silverback / mantle look)
        const low = 0.5 - 0.1 * u + 0.06 * Math.cos(u * 9);
        hit = v > 0.06 && v < low && u < 0.92;
        if (hit) return mix(c, markCol, M.amt * 0.7);
        break;
      }
      case 'chevrons': hit = u < 0.75 && fr(v * 3.2 + u * 0.9) < 0.3 && v > 0.08 && v < 0.94; break;
      case 'diamonds': { const dv = Math.abs(fr(v * 3) - 0.5) * 2; hit = u / 0.5 + dv < 1 && v > 0.04 && v < 0.96; break; }
      case 'zigzag': { const tri = Math.abs(fr(v * 2.5) - 0.5) * 2; hit = Math.abs(u - (0.18 + 0.32 * tri)) < Math.max(px * 0.75, 0.11) && v > 0.06 && v < 0.94; break; }
      case 'flame': {
        const w = 1 - v;                    // 0 at the hips, rising toward the neck
        const h = Math.max(0.78 * (1 - (u / 0.26) ** 2), 0.5 * (1 - ((u - 0.55) / 0.2) ** 2), 0.28 * (1 - ((u - 0.88) / 0.14) ** 2));
        hit = w < h; break;
      }
      case 'leaf': hit = (u < Math.max(px * 0.6, 0.06) && v > 0.05 && v < 0.95) || (u < 0.62 && Math.abs(fr(v * 3.4 + u * 1.1) - 0.5) < 0.09 && v > 0.1 && v < 0.9); break;
      case 'dots': { const cv = fr(v * 3.2) - 0.5; hit = ((u - 0.38) / 0.17) ** 2 + (cv / 0.2) ** 2 < 1 && v > 0.08 && v < 0.94; break; }
      case 'rune': {
        const L = M.len, dx = Math.abs(p[0]), dy = (v - 0.36) * L, r = Math.sqrt(dx * dx + dy * dy), R0 = Math.max(2.2, M.hw * 0.42);
        hit = (Math.abs(r - R0) < 0.62) || r < 0.9 || (dx < 0.6 && v > 0.36 + (R0 + 1) / L && v < 0.9);
        break;
      }
    }
    return hit ? mix(c, markCol, M.amt) : null;
  }

  function applyPattern(t, c) {
    const { P, p, n } = t;
    const absx = Math.abs(p[0]);
    const zone = P.zone || 'body';
    const ax = P.axis === 'y' ? 1 : P.axis === 'x' ? 0 : 2;
    switch (pattern) {
      case 'stripes': {
        if (zone === 'head' && t.face === 'north') return c;
        if (n[1] < 0) return c;
        const period = P.period || 5;
        const w = vnoise(absx * 0.3, p[1] * 0.3, p[2] * 0.3, seed) * 1.2;
        const s = (((p[ax] + w) / period) % 1 + 1) % 1;
        if ((zone === 'body' || zone === 'tail' || zone === 'limb' || zone === 'head') && s < 0.3) return mix(c, pal.detail, 0.8);
        return c;
      }
      case 'spots': {
        if (zone === 'eyeface') return c;
        const cs = P.spotCell || 5;
        const cx = Math.floor(absx / cs), cy = Math.floor(p[1] / cs), cz = Math.floor(p[2] / cs);
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            for (let dz = -1; dz <= 1; dz++) {
              const X = cx + dx, Y = cy + dy, Z = cz + dz;
              if (hash3(X, Y, Z, seed + 3) < 0.55) continue;
              const ox = (X + 0.2 + 0.6 * hash3(X, Y, Z, seed + 4)) * cs;
              const oy = (Y + 0.2 + 0.6 * hash3(X, Y, Z, seed + 5)) * cs;
              const oz = (Z + 0.2 + 0.6 * hash3(X, Y, Z, seed + 6)) * cs;
              const rr = cs * (0.22 + 0.16 * hash3(X, Y, Z, seed + 8));
              const d2 = (absx - ox) ** 2 + (p[1] - oy) ** 2 + (p[2] - oz) ** 2;
              if (d2 < rr * rr) return look.glow === 'spots' ? mix(pal.accent, WHITE, 0.15) : pal.secondary;
            }
        return c;
      }
      case 'bands': {
        if (zone === 'head') return c;
        const period = P.period || 6;
        const s = ((p[ax] / period) % 1 + 1) % 1;
        if (s < 0.22) return pal.accent;
        return c;
      }
      case 'split': {
        const sy = P.splitY;
        if (sy !== undefined && p[1] < sy) return pal.secondary;
        return c;
      }
      case 'gradient': {
        if (P.grad) {
          const { axis, from, to } = P.grad;
          const ai = { x: 0, y: 1, z: 2 }[axis];
          const v = ai === 0 ? absx : p[ai];
          const tt = clamp((v - from) / (to - from || 1), 0, 1);
          // stepped gradient (3 bands) for a pixel-art look
          const st = Math.floor(tt * 3.999) / 3;
          return mix(c, pal.accent, st * 0.85);
        }
        return c;
      }
      case 'mask': {
        if (zone === 'head' && P.maskY !== undefined && Math.abs(p[1] - P.maskY) <= (P.maskH || 1.6) && t.face !== 'up' && t.face !== 'down') return mix(c, pal.detail, 0.85);
        return c;
      }
      default:
        return c;
    }
  }

  // ---------------------------------------------------------------- special materials
  function flame(t) {
    const { P, p } = t;
    const [y0, y1] = P.range || [t.cube.from[1], t.cube.from[1] + t.cube.size[1]];
    let h = clamp((p[1] - y0) / (y1 - y0 || 1), 0, 1);
    h += (hash3(Math.floor(Math.abs(p[0]) + 99), Math.floor(p[1] * 1.5), Math.floor(p[2] + 99), seed + 11) - 0.5) * 0.3;
    let c;
    if (h > 0.66) c = pal.flameTip;
    else if (h > 0.3) c = pal.flameMid;
    else c = pal.flameBase;
    if (t.face === 'up') c = pal.flameTip;
    return [shade(c, noiseK(p, 0.08, 12)), 1];
  }
  function leaf(t) {
    const { P } = t;
    const base = P.color && P.color !== 'leafc' ? colorOf(pal, P.color) : pal.leaf;
    let c = base;
    const along = P.leafAxis === 'u' ? t.fv : t.fu; // midrib runs along the long axis
    if (t.face === 'north' || t.face === 'south' || t.face === 'up' || t.face === 'down') {
      if (Math.abs(along - 0.5) < 0.5 / Math.max(2, P.leafAxis === 'u' ? t.th : t.tw) + 0.001) c = shade(base, 0.78);
      else if ((t.tx + t.ty) % 4 === 0) c = shade(base, 1.08);
    }
    return sideShade(t, shade(c, noiseK(t.p, 0.06, 2)));
  }
  function crystal(t) {
    const { P } = t;
    const base = colorOf(pal, P.color || 'accent');
    let c = base;
    const d = t.fu + (1 - t.fv);
    if (Math.abs(d - 1.0) < 0.22) c = mix(base, WHITE, 0.55);
    else if (t.tx === 0 || t.ty === t.th - 1) c = shade(base, 0.8);
    return [sideShade(t, c), P.glow ?? 0.55];
  }
  function shell(t) {
    const { P, p } = t;
    const base = colorOf(pal, P.color || 'secondary');
    const g = P.grid || 4;
    const gx = ((Math.abs(p[0]) + (Math.floor(p[2] / g) % 2) * g * 0.5) % g + g) % g;
    const gz = ((p[2] % g) + g) % g;
    let c = base;
    if (t.face === 'up' || t.n[1] === 0) {
      if (gx < 0.75 || gz < 0.75) c = mix(base, pal.detail, 0.55);
      else if (gx < 1.75 && gz < 1.75) c = shade(base, 1.12);
    }
    return sideShade(t, shade(c, noiseK(p, 0.05, 5)));
  }
  function feather(t) {
    const { P, p } = t;
    const base = colorOf(pal, P.color || 'primary');
    let c = base;
    if (P.tipColor && t.fv > 0.72) c = colorOf(pal, P.tipColor);
    if (t.tx % 2 === 1) c = shade(c, 0.9);
    if (t.fv > 0.9) c = shade(c, 0.85);
    return sideShade(t, shade(c, noiseK(p, 0.05, 6)));
  }
  function membrane(t) {
    const { P } = t;
    const base = colorOf(pal, P.color || 'secondary');
    let c = base;
    const ribs = P.ribs || 3;
    const rib = Math.abs(((t.fu * ribs) % 1) - 0.5) > 0.42;
    if (rib) c = colorOf(pal, P.ribColor || 'primary');
    return sideShade(t, shade(c, noiseK(t.p, 0.05, 9)));
  }
  function fin(t) {
    const { P } = t;
    const base = colorOf(pal, P.color || 'secondary');
    let c = base;
    if (t.tx % 2 === 0) c = shade(base, 0.86);
    if (t.fv > 0.75) c = mix(c, WHITE, 0.25);
    return [sideShade(t, c), P.glow || 0];
  }
  function cloud(t) {
    const base = mix(colorOf(pal, t.P.color || 'secondary'), WHITE, 0.6);
    let c = base;
    if (t.face === 'down' || t.fv > 0.8) c = shade(base, 0.86);
    return shade(c, noiseK(t.p, 0.04, 13));
  }
  function metal(t) {
    const { P, p } = t;
    const base = colorOf(pal, P.color || 'primary');
    let c = base;
    if (t.ty % 3 === 0) c = shade(base, 1.08);
    if ((t.tx === 1 || t.tx === t.tw - 2) && (t.ty === 1 || t.ty === t.th - 2) && t.tw > 4 && t.th > 4) c = shade(base, 0.7); // rivets
    return sideShade(t, shade(c, noiseK(p, 0.03, 14)));
  }
  function rock(t) {
    const { P, p } = t;
    const base = colorOf(pal, P.color || 'primary');
    let c = shade(base, noiseK(p, 0.08, 15));
    const v = vnoise(Math.abs(p[0]) * 0.35, p[1] * 0.35, p[2] * 0.35, seed + 16);
    if (Math.abs(v - 0.5) < 0.035) c = shade(base, 0.62);
    else if (v > 0.78) c = shade(base, 1.12);
    return sideShade(t, c);
  }

  // ---------------------------------------------------------------- eyes
  // Eyes are painted per side so the two eyes are mirror images: column c counts from the OUTER edge.
  // Shapes are rounded by painting the corners in the surrounding skin colour.
  function eyeFrame(t) {
    const { P, tx, ty, tw, th } = t;
    const c = (P.sx || 1) > 0 ? tw - 1 - tx : tx;   // 0 = outer column
    const skin = colorOf(pal, P.corner || 'primary');
    const edgeC = (cc) => cc === 0 || cc === tw - 1, edgeR = (rr) => rr === 0 || rr === th - 1;
    // only eyes of 4x4 and up get rounded corners; small eyes stay crisp rectangles (no "plus" shapes)
    const cornerCut = (cc, rr) => {
      if (tw >= 4 && th >= 4 && edgeC(cc) && edgeR(rr)) return true;
      if (tw >= 6 && th >= 6 && (((cc === 1 || cc === tw - 2) && edgeR(rr)) || (edgeC(cc) && (rr === 1 || rr === th - 2)))) return true;
      return false;
    };
    return { c, r: ty, skin, cut: cornerCut(c, ty) };
  }
  // rounded eye shape on any texel grid: a soft superellipse; fierce eyes lose the top-inner corner
  function eyeMask(style, tw, th) {
    const p = 2.2;
    const inside = (c, r) => {
      if (c < 0 || r < 0 || c >= tw || r >= th) return false;
      if (tw <= 2 || th <= 2) return true;
      const u = ((c + 0.5) / tw) * 2 - 1, v = ((r + 0.5) / th) * 2 - 1;
      if (Math.abs(u) ** p + Math.abs(v) ** p > 1) return false;
      if (style === 'fierce' && tw >= 4 && (r + 0.5) / th < 0.42 * ((c + 0.5) / tw) - 0.02) return false;
      return true;
    };
    const edge = (c, r) => inside(c, r) && (!inside(c - 1, r) || !inside(c + 1, r) || !inside(c, r - 1) || !inside(c, r + 1));
    return { inside, edge };
  }
  function eye(t) {
    const { P } = t;
    const style = P.style;
    const glow = look.glow === 'eyes' ? 0.85 : 0;
    const F = eyeFrame(t);
    if (t.face !== 'north') return [sideShade(t, F.skin), 0];
    const iris = pal.eye;
    const dark = mix(pal.ink, iris, 0.28);
    const { tw, th } = t;
    const { c, r } = F;
    const W = [255, 255, 255];
    switch (style) {
      case 'cute':
      case 'round':
      case 'sleepy':
      case 'fierce': {
        // outlined eye: thick lash line on top, soft line below, white (or dark for cute eyes) inside;
        // the iris plate in front adds the colour, pupil and shine
        const M = eyeMask(style, tw, th);
        if (!M.inside(c, r)) return [F.skin, 0];
        if (M.edge(c, r)) return [r < th / 2 ? pal.ink : mix(pal.ink, F.skin, 0.45), 0];
        if (style === 'cute') return [mix(dark, iris, 0.15), glow];
        if (!M.inside(c, r - 2) || r <= 1) return [SCLERA_SH, glow];
        return [SCLERA, glow];
      }
      case 'bead': {
        const M = eyeMask('round', tw, th);
        if (!M.inside(c, r)) return [F.skin, 0];
        const hs = tw >= 4 ? 1 : 0;
        if (r === hs && c === hs) return [W, glow];
        if (r === th - 1 - hs && c === tw - 1 - hs && tw >= 4) return [mix(dark, iris, 0.6), glow];
        return [dark, glow * 0.5];
      }
      case 'visor': {
        const cc = mix(iris, W, r === 0 ? 0.45 : 0.1);
        return [cc, 0.9];
      }
      case 'compound': {
        const hex = (t.tx + (r % 2)) % 2 === 0;
        const cc = hex ? shade(iris, 1.1) : shade(iris, 0.8);
        return [r === 0 && c === 0 ? mix(iris, W, 0.7) : cc, glow || 0.25];
      }
      default: {
        if (tw >= 4 && th >= 4 && (c === 0 || c === tw - 1) && (r === 0 || r === th - 1)) return [F.skin, 0];
        if (r === th - 1) return [[222, 226, 236], glow];
        return [SCLERA, glow];
      }
    }
  }
  function pupil(t) {
    const glow = look.glow === 'eyes' ? 1 : 0;
    if (t.face !== 'north') return [pal.ink, glow * 0.5];
    const { P, tx, ty, tw, th } = t;
    const c = (P.sx || 1) > 0 ? tw - 1 - tx : tx;   // 0 = outer column
    const r = ty;
    const iris = pal.eye;
    const W = [255, 255, 255];
    const style = P.style;
    if (style === 'visor') return [mix(iris, W, 0.5), 1];
    const cute = style === 'cute';
    const behind = cute ? mix(mix(pal.ink, iris, 0.28), iris, 0.15) : r === 0 ? SCLERA_SH : SCLERA;
    // round the iris only when it is big enough to stay readable
    if (tw >= 5 && th >= 5) {
      const M = eyeMask('round', tw, th);
      if (!M.inside(c, r)) return [behind, 0];
    }
    // shine: a big square top-outer, a small dot low on the inside
    const hs = tw >= 6 && th >= 6 ? 2 : 1;
    const h0 = tw >= 4 && th >= 4 ? 1 : 0;
    if (c >= h0 && c < h0 + hs && r >= h0 + (h0 ? 0 : 1) && r < h0 + hs + (h0 ? 0 : 1)) return [W, glow];
    if (tw >= 4 && th >= 5 && c === tw - 2 && r === th - 2) return [mix(W, iris, 0.3), glow];
    // pupil: an oval in the middle (a narrow slit for fierce eyes), a dark core on small irises
    const u = (c + 0.5) / tw, v = (r + 0.5) / th;
    if (tw >= 4) {
      // in texels, as a rounded square so small pupils don't turn into plus signs
      const rx = Math.max(0.9, tw * (style === 'fierce' ? 0.13 : cute ? 0.29 : 0.24)), ry = Math.max(1.2, th * 0.3);
      const dx = c + 0.5 - tw / 2, dy = r + 0.5 - th * 0.52;
      if (Math.abs(dx / rx) ** 3 + Math.abs(dy / ry) ** 3 <= 1) return [pal.ink, glow];
    } else if (tw === 3) {
      if (c === 1 && r >= 1 && r <= th - 2) return [pal.ink, glow];
    } else if (r < th / 2 && !(c === 0 && r === 1)) return [mix(pal.ink, iris, 0.15), glow];
    // iris: shaded under the lid, bright toward the bottom
    if (r === 0) return [mix(shade(iris, 0.62), pal.ink, 0.2), glow];
    if (v < 0.36) return [shade(iris, 0.78), glow];
    if (r === th - 1) return [mix(iris, W, 0.3), glow];
    return [mix(iris, W, clamp((v - 0.5) * 0.4, 0, 0.2)), glow];
  }
  function lid(t) {
    const { P } = t;
    const c = colorOf(pal, P.color || 'primary');
    if (t.face === 'north' && t.ty === t.th - 1) return pal.ink; // lash line
    return sideShade(t, c);
  }
}
