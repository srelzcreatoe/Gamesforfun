// Reusable body parts. All functions add bones/cubes to a Model in Bedrock space.
// Conventions: front of the creature is -Z, up is +Y, the creature's LEFT is +X.
// Every appendage is a bone chain: cubes are axis-aligned inside their bone and stacked so they
// touch, the bone's pivot sits at the joint, and bends come from bone rotations. That keeps all parts
// attached in every animation pose. Paired parts are defined once for the left side and mirrored.
//
// Rotation conventions (Bedrock): +X pitches the front down / swings a hanging limb backward /
// raises a backward-pointing tail; +Z tilts a vertical part's top toward +X (creature's left);
// +Y yaws toward the creature's right.
import { clamp } from '../lib/util.mjs';
import { rbox, mir, mirP, mirR } from './model.mjs';

const T = 0.12; // thin offset used to layer eye parts without z-fighting

/** Head box helpers: surface height / side extent that respect the bevel. */
function headInfo(w, h, d, y0, z0, bevel, domes = 0) {
  const top = y0 + h, back = z0 + d, b = bevel;
  return {
    w, h, d, y0, z0, x0: -w / 2, top, back, bevel: b,
    /** top surface height under a footprint (conservative: lower over the bevel) */
    topAt(xa, xb, za, zb) {
      const inX = Math.max(Math.abs(xa), Math.abs(xb)) <= w / 2 - b + 1e-6;
      const inZ = za >= z0 + b - 1e-6 && zb <= back - b + 1e-6;
      if (!(inX && inZ)) return top - b;
      let t = top;
      for (let i = 1; i <= domes; i++) {
        const ins = b + 1 + i;
        if (Math.max(Math.abs(xa), Math.abs(xb)) <= w / 2 - ins + 1e-6 && za >= z0 + ins - 1e-6 && zb <= back - ins + 1e-6) t = top + i;
      }
      return t;
    },
    /** half-width of the head at a height / depth */
    sideAt(ya, yb, za, zb) {
      const inY = ya >= y0 + b - 1e-6 && yb <= top - b + 1e-6;
      const inZ = za >= z0 + b - 1e-6 && zb <= back - b + 1e-6;
      return inY && inZ ? w / 2 : w / 2 - b;
    },
  };
}

/** Build the head with face, eyes (eye/pupil/lid bones), mouth, ears and head extras. */
export function buildHead(m, S, o) {
  const { look } = S;
  const { w, h, d, y0, z0 } = o;
  // simian faces: a heart-shaped bare face (eye rings + muzzle) in faceColor, a brow ridge and a
  // flat muzzle with nostrils, so monkeys and apes read as primates instead of dogs
  const simian = look.face === 'simian';
  if (simian) S.muzzleColor = look.faceColor || 'secondary';
  m.bone('head', o.parent, o.pivot);
  const decals = [];
  const headPaint = { mat: S.skinMat, zone: 'head', smooth: S.smooth, maskY: 0, maskH: 1.6 };
  const wantBevel = o.bevel ?? (S.plan === 'golem' || look.eyes === 'visor' ? Math.min(1, Math.min(w, h, d) >= 7 ? 1 : 0) : undefined);
  const HB = rbox(m, 'head', [-w / 2, y0, z0], [w, h, d], headPaint, { decals, bevel: wantBevel, dome: o.dome ?? look.dome });
  const hb = headInfo(w, h, d, y0, z0, HB.bevel, HB.domes);
  const P = HB.panel;                       // the flat front panel that carries the face
  hb.panel = P;
  hb.hFace = P.h;
  S.headBox = hb;
  const headCube = HB.front;

  // ---------------------------------------------------------------- snout / beak
  // Snouts are split into an upper muzzle (nose on top) and a hinged lower jaw bone ('jaw'),
  // so creatures can bare their teeth and roar. kind: short | long | flat
  let snout = null;
  const E = eyeLayout(S, hb);               // laid out first so snouts never cover the eyes
  const eyeBottom = E.eyes.length ? E.y - E.eh / 2 : P.y0 + P.h;
  if (o.snout && look.mouth !== 'beak') {
    const kind = o.snoutKind || look.snout || 'short';
    const lf = (o.snoutLen ? o.snoutLen / 0.32 : 1) * (S.prop?.snout ?? 1);
    const sw = clamp(Math.round(w * (kind === 'long' ? 0.5 : kind === 'flat' ? 0.66 : 0.56)), 2, P.w);
    const sy = P.y0 + Math.max(0, Math.round(h * 0.04));
    const shT = Math.max(2, Math.min(Math.round(h * (kind === 'long' ? 0.36 : kind === 'flat' ? 0.4 : 0.42)), Math.floor(eyeBottom - sy)));
    const sd = Math.max(1, Math.round(d * (kind === 'long' ? 0.5 : kind === 'flat' ? 0.2 : 0.32) * lf));
    const jh = shT >= 3 ? Math.max(1, Math.floor(shT * 0.4)) : 0;
    const uh = shT - jh;
    const snDecals = [];
    // upper muzzle in the head colour with a lighter front/underside; the jaw is light
    const mc = S.muzzleColor || 'secondary';
    const sp = { mat: S.skinMat, zone: 'head', color: mc, pattern: false, smooth: true };
    const up = { mat: S.skinMat, zone: 'head', smooth: true, pattern: false, belly: simian ? () => true : (p, n, f) => f === 'down' || p[1] < sy + jh + uh * 0.45 || (f === 'north' && p[1] < sy + jh + uh - 1), bellyColor: mc };
    const SB = rbox(m, 'head', [-sw / 2, sy + jh, z0 - sd], [sw, uh, sd + HB.bevel + 0.5], up, { decals: snDecals, bevel: sw >= 6 && uh >= 4 && sd >= 3 ? 1 : 0 });
    snout = { x0: SB.panel.x0, w: SB.panel.w, y0: sy, h: shT, z0: z0 - sd, jh, uh, sd, kind };
    // nose: a small dark pad on the top front edge (simian: two nostrils on a flat muzzle)
    const nw = Math.max(1, Math.min(sw - 2, Math.round(sw * 0.3)));
    if (simian) {
      const ny = SB.panel.y0 + SB.panel.h - 1.4;
      for (const sx of [-1, 1]) m.cube('head', { from: [sx > 0 ? 0.25 : -0.85, ny, z0 - sd - 0.2], size: [0.6, 0.6, 0.4], paint: { mat: 'skin', color: 'nose', pattern: false }, faces: ['north'], uvKey: 'nostril' });
    } else m.cube('head', { from: [-nw / 2, SB.panel.y0 + SB.panel.h - 0.8, z0 - sd - 0.3], size: [nw, 0.8, 0.8], paint: { mat: 'skin', color: 'nose', pattern: false }, uvKey: 'nose' });
    if (jh > 0) {
      // lower jaw (opens in attack/roar animations); inner mouth faces are painted dark red
      m.bone('jaw', 'head', [0, sy + jh, z0 + HB.bevel]);
      m.cube('jaw', { from: [-sw / 2 + 0.3, sy, z0 - sd + 0.4], size: [sw - 0.6, jh, sd + HB.bevel - 0.2], paint: { ...sp, tip: undefined }, uvKey: 'jaw' });
      m.cube('jaw', { from: [-sw / 2 + 0.8, sy + jh - 0.02, z0 - sd + 0.9], size: [Math.max(0.4, sw - 1.6), 0.04, Math.max(0.4, sd - 0.6)], paint: { mat: 'mouth' }, faces: ['up'], uvKey: 'mouthin' });
      m.cube('head', { from: [-sw / 2 + 0.8, sy + jh + 0.02, z0 - sd + 0.9], size: [Math.max(0.4, sw - 1.6), 0.04, Math.max(0.4, sd - 0.6)], paint: { mat: 'mouth' }, faces: ['down'], uvKey: 'mouthin' });
      if (['fang', 'tusks', 'open'].includes(look.mouth) || S.mature)
        m.pair((s, sx) => m.cube('head', mir(sx, { from: [sw / 2 - 1.5, sy + jh - 0.8, z0 - sd + 0.5], size: [0.7, 0.9, 0.6], paint: { mat: 'ivory' }, uvKey: 'fang' })));
    } else snDecals.push({ face: 'north', draw: (g) => mouthDecal(g, S, true) });
  } else if (look.mouth === 'beak') {
    const B = S.beak || { len: 1, wid: 1, hook: false };
    const bw = Math.max(2, Math.round(w * 0.36 * B.wid)), bd = Math.max(2, Math.round(d * (S.mature ? 0.5 : 0.42) * B.len));
    let bh = Math.max(1, Math.round(h * 0.26 * (B.len < 0.6 ? 1.2 : 1)));
    let by = P.y0 + Math.round(h * 0.16);
    // the beak sits under the eyes, never over them
    if (E.eyes.length && by + bh > eyeBottom) { by = Math.max(P.y0, Math.floor(eyeBottom - bh)); if (by + bh > eyeBottom) bh = Math.max(1, Math.floor(eyeBottom - by)); }
    m.bone('beak', 'head', [0, by, z0]);
    m.cube('beak', { from: [-bw / 2, by, z0 - bd], size: [bw, bh, bd + HB.bevel + 0.5], paint: { mat: 'skin', color: 'accent', pattern: false, smooth: true, tip: { axis: 'z', from: z0, to: z0 - bd, color: 'accentDark', start: 0.75 } } });
    if (bd >= 2) m.cube('beak', { from: [-bw / 2 + 0.5, by - 1, z0 - bd + 1], size: [Math.max(1, bw - 1), 1, bd - 1 + HB.bevel + 0.5], paint: { mat: 'skin', color: 'accent', pattern: false, smooth: true } });
    if ((S.mature || B.hook) && bd >= 2 && B.len >= 0.4) m.cube('beak', { from: [-0.5, by - 1, z0 - bd - 0.6], size: [1, bh + 1, 1], paint: { mat: 'skin', color: 'accentDark', pattern: false }, uvKey: 'hook' });
  }

  // muzzle patch (rounded) on flat faces
  if (!snout && look.mouth !== 'beak' && S.plan !== 'insect' && S.plan !== 'golem' && look.eyes !== 'visor' && P.h >= 7) {
    const rx = Math.max(1.6, P.w * 0.3), ry = Math.max(1.5, P.h * 0.3), cy = P.y0 + ry * 0.55;
    headPaint.belly = (p, n, f) => f === 'north' && (p[0] / rx) ** 2 + ((p[1] - cy) / ry) ** 2 < 1;
    headPaint.bellyColor = S.muzzleColor || 'secondary';
  }
  if (!snout && look.mouth !== 'beak') decals.push({ face: 'north', draw: (g) => mouthDecal(g, S, false) });

  // ---------------------------------------------------------------- eyes
  headPaint.maskY = E.y;
  headPaint.maskH = E.eh * 0.5 + 1;
  for (const e of E.eyes) buildEye(m, S, e, z0);
  S.eyeY = E.y;
  S.eyeTop = E.eyes.length ? E.y + E.eh / 2 : undefined;
  if (simian && E.eyes.length === 2) {
    // heart-shaped bare face: a ring around each eye merging into a wide muzzle area below
    const er = Math.max(E.ew, E.eh) / 2 + Math.max(1, Math.round(P.w * 0.09));
    const ey = E.y + 0.3;
    const lowTop = E.y - E.eh / 2;
    const ryL = Math.max(1.5, lowTop - P.y0 + 0.6), cyL = P.y0 + ryL * 0.25, rxL = Math.max(2, P.w * 0.4);
    headPaint.belly = (p, n, f) => f === 'north' && (E.eyes.some((e) => (p[0] - e.x) ** 2 + (p[1] - ey) ** 2 < er * er) || (p[0] / rxL) ** 2 + ((p[1] - cyL) / ryL) ** 2 < 1);
    headPaint.bellyColor = S.muzzleColor;
    // brow ridge: a heavy bar over both eyes in the fur colour
    const half = E.eyes[1].x + E.ew / 2 + 0.8;
    const bh = Math.max(1, Math.round(P.h * 0.1));
    m.cube('head', { from: [-half, E.y + E.eh / 2 + 0.1, z0 - 0.8], size: [2 * half, bh, 1], paint: { mat: S.skinMat, zone: 'head', color: look.browColor || 'primary', pattern: false, smooth: true }, uvKey: 'brow' });
    if (S.mature) m.cube('head', { from: [-half + 0.5, E.y + E.eh / 2 + 0.1 + bh, z0 - 0.3], size: [2 * half - 1, 1, 0.5], paint: { mat: S.skinMat, zone: 'head', color: look.browColor || 'primary', pattern: false, smooth: true }, uvKey: 'brow2' });
  }
  if (look.cheeks && E.eyes.length === 2) decals.push({ face: 'north', draw: (g) => cheekDecal(g, S, E, hb) });
  if (!snout && look.mouth !== 'beak' && ['quad', 'biped', 'blob', 'golem', 'dragon'].includes(S.plan) && !['visor', 'compound'].includes(look.eyes) && S.nose !== false) {
    decals.push({ face: 'north', draw: (g) => noseDecal(g, S, 1) });
  }

  // tusks / mandibles / fangs as geometry
  const face = snout || { x0: P.x0, w: P.w, y0: P.y0, h: P.h, z0 };
  if (look.mouth === 'tusks') {
    m.pair((s, sx) => {
      const tx = face.w / 2 - 1.2;
      m.cube('head', mir(sx, { from: [tx - 0.5, face.y0 - 1, face.z0 - 0.4], size: [1, Math.max(2, Math.round(h * 0.35)), 1], rot: [-15, 0, 0], pivot: [tx, face.y0, face.z0], paint: { mat: 'ivory' }, uvKey: 'tusk' }));
    });
  }
  if (look.mouth === 'mandibles') {
    m.pair((s, sx) => {
      const n = `mandible_${s}`;
      const mx = Math.min(P.w / 2 - 1, w * 0.3);
      m.bone(n, 'head', mirP(sx, [mx, P.y0 + 0.7, z0 + 0.3]), mirR(sx, [0, -25, 0]));
      m.cube(n, mir(sx, { from: [mx - 0.5, P.y0 + 0.2, z0 - 2.4], size: [1, 1, 3], paint: { mat: 'skin', color: 'detail', pattern: false }, uvKey: 'mandible' }));
      m.cube(n, mir(sx, { from: [mx - 1.3, P.y0 + 0.2, z0 - 2.4], size: [1, 1, 1], paint: { mat: 'skin', color: 'detail', pattern: false }, uvKey: 'mandtip' }));
    });
  }
  if (look.mouth === 'fang' && snout) {
    m.pair((s, sx) => {
      m.cube('head', mir(sx, { from: [snout.w / 2 - 1.4, snout.y0 - 0.9, face.z0 + 0.1], size: [1, 1, 0.6], paint: { mat: 'ivory' }, uvKey: 'fang' }));
    });
  }

  S.snout = snout;
  buildEars(m, S, hb);
  buildHeadExtra(m, S, hb);
  m.locators.head = { head_top: [0, hb.top + 1, z0 + d / 2] };
  return { headCube, hb, snout };
}

function eyeLayout(S, hb) {
  const { look } = S;
  const P = hb.panel;
  const w = P.w;
  const style = look.eyes;
  let ew, eh;
  const big = S.headF >= 1.2;
  switch (style) {
    case 'cute': ew = clamp(Math.round(w * 0.22), 2, 4); eh = clamp(ew + 1, 3, 5); break;
    case 'round': ew = clamp(Math.round(w * 0.21), 2, 4); eh = clamp(ew, 2, 4); break;
    case 'fierce': ew = clamp(Math.round(w * 0.21), 2, 4); eh = clamp(ew - 1, 2, 3); break;
    case 'sleepy': ew = clamp(Math.round(w * 0.21), 2, 4); eh = clamp(ew - 1, 2, 3); break;
    case 'bead': ew = w >= 6 ? 2 : 1; eh = w >= 6 ? 3 : 2; break;
    case 'visor': ew = Math.max(3, w - Math.max(2, Math.round(w * 0.25))); eh = clamp(Math.round(P.h * 0.2), 1, 3); break;
    case 'compound': ew = clamp(Math.round(w * 0.3), 2, 5); eh = clamp(Math.round(P.h * 0.4), 2, 5); break;
    default: ew = 3; eh = 3;
  }
  // round-bodied plans (the body is the head): keep eyes small so they don't read as babies
  if (['blob', 'floater'].includes(S.plan) && !['visor', 'compound'].includes(style)) { ew = Math.min(ew, clamp(Math.round(w * 0.17), 2, 4)); eh = Math.min(eh, ew + (style === 'cute' ? 1 : 0)); }
  // rows of the face panel: eyes start a little below the top, keep >= 2 rows for the mouth
  const Hf = Math.round(P.h);
  let et = Math.max(1, Math.round(Hf * (big ? 0.22 : 0.2)));
  if (style === 'visor') et = Math.max(1, Math.round(Hf * 0.3));
  while (et + eh > Hf - 2 && eh > 2) eh -= 1;
  while (et + eh > Hf - 2 && et > 1) et -= 1;
  const y = P.y0 + Hf - et - eh / 2;
  S.faceRows = { eyeTop: et, eyeBottom: et + eh, H: Hf };
  const eyes = [];
  if (style === 'visor') {
    eyes.push({ side: 'c', sx: 0, x: 0, y, ew, eh, style });
  } else {
    // keep a 1px margin to the panel edge and an inner gap; everything on the pixel grid
    let gap = Math.max(w >= 7 ? 2 : 1, Math.round(w * (style === 'compound' ? 0.12 : big ? 0.18 : 0.22)));
    if ((gap + 2 * ew) % 2 !== w % 2) gap += 1;
    while (gap + 2 * ew > w - 2 && gap > 2) gap -= 2;
    while (gap + 2 * ew > w - 2 && ew > 2) { ew -= 1; if ((gap + 2 * ew) % 2 !== w % 2) gap = Math.max(1, gap + 1); }
    while (gap + 2 * ew > w && gap > 1) gap -= 2;
    const cx = gap / 2 + ew / 2;
    eyes.push({ side: 'r', sx: -1, x: -cx, y, ew, eh, style, gap });
    eyes.push({ side: 'l', sx: 1, x: cx, y, ew, eh, style, gap });
  }
  return { eyes, y, ew, eh };
}

function buildEye(m, S, e, z0) {
  const { look } = S;
  const name = `eye_${e.side}`;
  m.bone(name, 'head', [e.x, e.y, z0]);
  const ex0 = e.x - e.ew / 2, ey0 = e.y - e.eh / 2;
  const corner = S.lidColor || 'primary';
  m.cube(name, { from: [ex0, ey0, z0 - T], size: [e.ew, e.eh, 0.6], paint: { mat: 'eye', style: e.style, sx: e.sx, corner }, faces: ['north', 'east', 'west', 'up', 'down'], uvKey: `eyebase_${e.side}` });
  // pupil (moves to look around)
  let pw = 0, ph = 0;
  if (['round', 'sleepy'].includes(e.style)) { pw = e.ew >= 5 ? 3 : 2; ph = Math.min(e.eh, e.eh >= 4 ? 3 : 2); }
  else if (e.style === 'visor') { pw = 1; ph = e.eh; }
  if (pw > 0) {
    const pn = `pupil_${e.side}`;
    m.bone(pn, name, [e.x, e.y, z0]);
    // keep the pupil on the pixel grid of the eye; odd leftover space biases it toward the nose
    const off = Math.floor((e.ew - pw) / 2);
    const px0 = e.sx === 0 ? e.x - pw / 2 : e.sx > 0 ? ex0 + off : ex0 + e.ew - off - pw;
    const py0 = ey0 + Math.floor((e.eh - ph) / 2);
    m.cube(pn, { from: [px0, py0, z0 - 2 * T], size: [pw, ph, 0.1], paint: { mat: e.style === 'visor' ? 'glowball' : 'pupil', style: e.style, color: 'eye', sx: e.sx }, faces: ['north'], uvKey: `pupil_${e.side}` });
  }
  // eyelid (scaled 0..1 by the blink animation; pivot at the top edge)
  if (e.style !== 'compound' && e.style !== 'visor') {
    const ln = `lid_${e.side}`;
    m.bone(ln, name, [e.x, ey0 + e.eh, z0 - 3 * T]);
    m.cube(ln, { from: [ex0 - 0.05, ey0 - 0.05, z0 - 3.2 * T], size: [e.ew + 0.1, e.eh + 0.1, 0.15], paint: { mat: 'lid', color: S.lidColor || 'primary' }, faces: ['north', 'down'], uvKey: 'lid' });
  }
  if (e.style === 'fierce' || (S.mature && ['round', 'sleepy'].includes(e.style))) {
    // angled brow ridge: the inner end dips over the eye for a determined, serious look
    const bn = `brow_${e.side}`;
    const fierce = e.style === 'fierce';
    const ang = fierce ? 16 : 7;
    const bw = e.ew + (fierce ? 1 : 0.6);
    const cy = ey0 + e.eh - (fierce ? 0.35 : 0.1);
    m.bone(bn, 'head', [e.x, cy, z0]);
    m.cube(bn, { from: [e.x - bw / 2, cy - 0.5, z0 - 0.7], size: [bw, 1, 0.95], rot: [0, 0, -e.sx * ang], pivot: [e.x, cy, z0], paint: { mat: 'brow', color: fierce ? 'detail' : S.lidColor || 'primary' }, faces: ['north', 'east', 'west', 'up', 'down'], uvKey: `brow_${e.side}` });
  }
}

// ---------------------------------------------------------------- decals (2D on face textures)
function centerCols(W) { return [Math.floor(W / 2) - 1, W % 2 ? Math.floor(W / 2) + 1 : Math.floor(W / 2)]; }

function mouthDecal(g, S, onSnout) {
  const { pal, look } = S;
  const W = g.w, H = g.h;
  const [a, b] = centerCols(W);
  const FR = S.faceRows || { eyeBottom: Math.round(H * 0.6) };
  const r = onSnout ? Math.max(1, H - 2) : clamp(Math.max(FR.eyeBottom + 2, Math.round(H * 0.78)), 1, H - 1);
  const ink = pal.ink;
  const odd = W % 2 === 1;
  switch (look.mouth) {
    case 'smile':
      // small rounded smile: corners up one row
      if (odd) { g.set(a, r, ink); g.set(a + 1, r, ink); g.set(b, r, ink); g.set(a - 1, r - 1, ink); g.set(b + 1, r - 1, ink); }
      else { g.set(a, r, ink); g.set(b, r, ink); g.set(a - 1, r - 1, ink); g.set(b + 1, r - 1, ink); }
      break;
    case 'w':
      if (odd) { g.set(a, r, ink); g.set(b, r, ink); g.set(a + 1, r - 1, ink); g.set(a - 1, r - 1, ink); g.set(b + 1, r - 1, ink); }
      else { g.set(a - 1, r - 1, ink); g.set(a, r, ink); g.set(b, r, ink); g.set(b + 1, r - 1, ink); }
      break;
    case 'fang':
      for (let x = a; x <= b; x++) g.set(x, r, ink);
      g.set(a - 1, r - 1, ink); g.set(b + 1, r - 1, ink);
      if (r + 1 < H) { g.set(a, r + 1, pal.ivory); g.set(b, r + 1, pal.ivory); }
      break;
    case 'open': {
      const r0 = Math.max(FR.eyeBottom + 1, r - 1);
      for (let x = a; x <= b; x++) { g.set(x, r0, ink); g.set(x, r0 + 1 < H ? r0 + 1 : r0, pal.mouth); }
      g.set(a - 1, r0, ink); g.set(b + 1, r0, ink);
      if (r0 + 1 < H) { if (odd) g.set(a + 1, r0 + 1, pal.tongue); else { g.set(a, r0 + 1, pal.tongue); g.set(b, r0 + 1, pal.tongue); } }
      break;
    }
    case 'neutral':
    case 'tusks':
      for (let x = a; x <= b; x++) g.set(x, r, ink);
      break;
    default:
      break;
  }
}
function noseDecal(g, S, mode) {
  const W = g.w;
  const [a, b] = centerCols(W);
  const nose = S.pal.nose;
  if (mode === 0) {
    // snout tip: a little rounded nose on the top row
    for (let x = a; x <= b; x++) g.set(x, 0, nose);
    if (b - a >= 2 && g.h > 2) g.set(a + 1, 1, nose);
  } else {
    const FR = S.faceRows || { eyeBottom: 0 };
    const mr = clamp(Math.max(FR.eyeBottom + 2, Math.round(g.h * 0.78)), 1, g.h - 1);
    const r = mr - 2;
    if (r < FR.eyeBottom || g.h < 9) return;
    if (W % 2) g.set(a + 1, r, nose); else { g.set(a, r, nose); g.set(b, r, nose); }
  }
}
function cheekDecal(g, S, E, hb) {
  // soft blush just below and outside each eye (never a band under the eye)
  const P = hb.panel;
  const e = E.eyes[1];
  const row = (S.faceRows ? S.faceRows.eyeBottom : 0) + 1;
  if (row >= g.h - 1) return;
  const outer = e.x + e.ew / 2;                       // outer edge of the left eye (+X)
  const blush = S.pal.blush;
  for (const sx of [-1, 1]) {
    for (const dx of [-1, 0]) {
      const x = sx > 0 ? outer + dx : -(outer + dx) - 1;  // texel left edge in model x
      const tx = Math.floor(x - P.x0);
      if (tx >= 0 && tx < g.w) {
        const cur = g.get(tx, row);
        g.set(tx, row, cur ? [Math.round((cur[0] + blush[0] * 2) / 3), Math.round((cur[1] + blush[1] * 2) / 3), Math.round((cur[2] + blush[2] * 2) / 3)] : blush);
      }
    }
  }
}

// ---------------------------------------------------------------- ears
export function buildEars(m, S, hb) {
  const { look } = S;
  const kind = look.ears;
  if (kind === 'none') return;
  const k = S.k;
  const R = (v) => Math.max(1, Math.round(v * Math.min(k, 1.6) * (S.prop?.ear ?? 1)));
  m.pair((s, sx) => {
    const n = `ear_${s}`;
    const inner = { mat: S.skinMat, color: 'secondary', pattern: false, smooth: true };
    const outer = { mat: S.skinMat, zone: 'head' };
    switch (kind) {
      case 'pointed': {
        const ew = R(2.5), eh = R(3.5), ed = R(1.2);
        const x = Math.min(hb.w / 2 - ew / 2 - Math.max(0.5, hb.w * 0.06), hb.w * 0.36), z = hb.z0 + hb.d * 0.3;
        const y = hb.topAt(x - ew / 2, x + ew / 2, z - ed / 2, z + ed / 2) - 0.6;
        m.bone(n, 'head', mirP(sx, [x, y, z]), mirR(sx, [-8, 0, 12]));
        m.cube(n, mir(sx, { from: [x - ew / 2, y, z - ed / 2], size: [ew, eh, ed], paint: { ...outer, tip: { axis: 'y', from: y, to: y + eh + 1, color: 'accent', start: 0.78 } }, uvKey: 'ear1' }));
        m.cube(n, mir(sx, { from: [x - ew / 4, y + eh, z - ed / 2 + 0.1], size: [ew / 2, Math.max(1, R(1.2)), Math.max(0.6, ed - 0.4)], paint: { ...outer, color: 'accent', pattern: false }, uvKey: 'ear2' }));
        if (ew >= 3) m.cube(n, mir(sx, { from: [x - ew / 2 + 0.5, y + 0.6, z - ed / 2 - 0.1], size: [ew - 1, eh - 1, 0.2], paint: inner, faces: ['north'], uvKey: 'ear_in' }));
        break;
      }
      case 'side': {
        // primate ears: round cupped discs on the sides of the head at eye level
        const ew = R(3.8), eh = R(4), ed = 1;
        const yc = Math.min(hb.top - eh / 2 - 0.5, (S.eyeY ?? hb.y0 + hb.h * 0.55) + 0.3), z = hb.z0 + hb.d * 0.5;
        const x = hb.sideAt(yc - eh / 2, yc + eh / 2, z - ew / 2, z + ew / 2) - 0.3;
        m.bone(n, 'head', mirP(sx, [x, yc, z]), mirR(sx, [0, 28, 6]));
        const xo = x + 0.9;
        m.cube(n, mir(sx, { from: [x - 0.2, yc - 0.8, z - 0.8], size: [1.4, 1.6, 1.6], paint: outer, uvKey: 'ear_stalk' }));
        m.cube(n, mir(sx, { from: [xo, yc - eh / 2 + 0.8, z - ew / 2], size: [ed, eh - 1.6, ew], paint: outer, uvKey: 'ear1' }));
        m.cube(n, mir(sx, { from: [xo, yc - eh / 2, z - ew / 2 + 0.8], size: [ed, eh, ew - 1.6], paint: outer, uvKey: 'ear2' }));
        m.cube(n, mir(sx, { from: [xo + ed - 0.1, yc - eh / 2 + 0.8, z - ew / 2 + 0.8], size: [0.3, eh - 1.6, ew - 1.6], paint: { ...inner, color: look.faceColor || 'secondary' }, uvKey: 'ear_in' }));
        break;
      }
      case 'round': {
        const ew = R(3), eh = R(2.6), ed = R(1);
        const x = Math.min(hb.w / 2 - ew / 2 - 0.3, hb.w * 0.36), z = hb.z0 + hb.d * 0.35;
        const y = hb.topAt(x - ew / 2, x + ew / 2, z - ed / 2, z + ed / 2) - 0.7;
        m.bone(n, 'head', mirP(sx, [x, y, z]), mirR(sx, [-5, 0, 18]));
        m.cube(n, mir(sx, { from: [x - ew / 2, y, z - ed / 2], size: [ew, eh, ed], paint: outer, uvKey: 'ear1' }));
        if (ew >= 2) m.cube(n, mir(sx, { from: [x - ew / 2 + 0.5, y + 0.7, z - ed / 2 - 0.1], size: [Math.max(1, ew - 1), Math.max(1, eh - 1), 0.2], paint: inner, faces: ['north'], uvKey: 'ear_in' }));
        break;
      }
      case 'long': {
        const ew = R(2), eh = R(6.5), ed = R(1);
        const x = Math.min(hb.w / 2 - ew / 2 - 0.6, hb.w * 0.32), z = hb.z0 + hb.d * 0.45;
        const y = hb.topAt(x - ew / 2, x + ew / 2, z - ed / 2, z + ed / 2) - 0.6;
        m.bone(n, 'head', mirP(sx, [x, y, z]), mirR(sx, [14, 0, 10]));
        m.cube(n, mir(sx, { from: [x - ew / 2, y, z - ed / 2], size: [ew, eh, ed], paint: { ...outer, tip: { axis: 'y', from: y, to: y + eh, color: 'accent', start: 0.82 } }, uvKey: 'ear1' }));
        m.cube(n, mir(sx, { from: [x - ew / 2 + 0.5, y + 1, z - ed / 2 - 0.1], size: [Math.max(0.5, ew - 1), eh - 2, 0.2], paint: inner, faces: ['north'], uvKey: 'ear_in' }));
        break;
      }
      case 'floppy': {
        const ew = R(1), eh = R(4.5), ed = R(3);
        const z = hb.z0 + hb.d * 0.4, yTop = hb.top - Math.max(1, hb.bevel) - 0.2;
        const x = hb.sideAt(yTop - eh, yTop, z - ed / 2, z + ed / 2) + ew / 2 - 0.3;
        m.bone(n, 'head', mirP(sx, [x, yTop, z]), mirR(sx, [0, 0, -12]));
        m.cube(n, mir(sx, { from: [x - ew / 2, yTop - eh, z - ed / 2], size: [ew, eh + 0.5, ed], paint: { ...outer, tip: { axis: 'y', from: yTop, to: yTop - eh, color: 'accent', start: 0.8 } }, uvKey: 'ear1' }));
        break;
      }
      case 'fin': {
        const ew = R(1), eh = R(3.5), ed = R(3.5);
        const y = hb.y0 + hb.h * 0.55, z = hb.z0 + hb.d * 0.45;
        const x = hb.sideAt(y - eh / 2, y + eh / 2, z, z + ed) + ew / 2 - 0.3;
        m.bone(n, 'head', mirP(sx, [x, y, z]), mirR(sx, [0, -20, -25]));
        m.cube(n, mir(sx, { from: [x - ew / 2, y - eh / 2, z], size: [ew, eh, ed], paint: { mat: 'fin', color: 'accent' }, uvKey: 'ear1' }));
        break;
      }
      case 'tuft': {
        const ew = R(1.6), eh = R(2.5), ed = R(1.2);
        const x = Math.min(hb.w / 2 - ew / 2 - 0.3, hb.w * 0.36), z = hb.z0 + hb.d * 0.3;
        const y = hb.topAt(x - ew / 2, x + ew / 2, z - ed / 2, z + ed / 2) - 0.5;
        m.bone(n, 'head', mirP(sx, [x, y, z]), mirR(sx, [-10, 0, 22]));
        m.cube(n, mir(sx, { from: [x - ew / 2, y, z - ed / 2], size: [ew, eh, ed], paint: { ...outer, color: 'accent', pattern: false }, uvKey: 'ear1' }));
        break;
      }
    }
  });
}

// ---------------------------------------------------------------- head extras
export function buildHeadExtra(m, S, hb) {
  const { look } = S;
  const kind = look.head_extra;
  if (kind === 'none') return;
  const kk = Math.min(S.k * 0.85 + 0.15, 2.6);
  const R = (v) => Math.max(1, Math.round(v * kk));
  const zc = Math.round((hb.z0 + hb.d * 0.45) * 2) / 2;
  const topC = (hw) => hb.topAt(-hw, hw, zc - hw, zc + hw);   // centred footprint
  const acc = { mat: 'skin', color: 'accent', pattern: false, smooth: true };
  const glowOn = look.glow === 'head';
  const g = (p) => ({ ...p, glow: glowOn ? 0.5 : p.glow || 0 });
  const B = 'head_extra';
  switch (kind) {
    case 'horn': {
      const w = R(2), h = R(3), t = R(2);
      const z = Math.max(hb.z0 + hb.bevel + w / 2, hb.z0 + hb.d * 0.25);
      const top = hb.topAt(-w / 2, w / 2, z - w / 2, z + w / 2);
      m.bone(B, 'head', [0, top - 0.5, z], [-15, 0, 0]);
      m.cube(B, { from: [-w / 2, top - 0.5, z - w / 2], size: [w, h + 0.5, w], paint: g(acc) });
      m.bone('horn_tip', B, [0, top + h, z], [-15, 0, 0]);
      m.cube('horn_tip', { from: [-w / 4, top + h - 0.2, z - w / 4], size: [w / 2, t, w / 2], paint: g({ ...acc, color: 'secondary' }) });
      break;
    }
    case 'twin_horns': {
      m.bone(B, 'head', [0, hb.top, zc]);
      m.pair((s, sx) => {
        const w = R(1.6), h = R(3.2);
        const x = hb.w / 2 - w - Math.max(0, hb.bevel - 0.5), z = Math.round((hb.z0 + hb.d * 0.4) * 2) / 2;
        const top = hb.topAt(x - w / 2, x + w / 2, z - w / 2, z + w / 2);
        const n = `horn_${s}`, n2 = `horn2_${s}`;
        m.bone(n, B, mirP(sx, [x, top - 0.5, z]), mirR(sx, [20, 0, 18]));
        m.cube(n, mir(sx, { from: [x - w / 2, top - 0.5, z - w / 2], size: [w, h + 0.5, w], paint: g(acc), uvKey: 'horn1' }));
        m.bone(n2, n, mirP(sx, [x, top + h, z]), mirR(sx, [25, 0, 12]));
        m.cube(n2, mir(sx, { from: [x - w / 4, top + h - 0.3, z - w / 4], size: [w / 2, R(2), w / 2], paint: g({ ...acc, color: 'secondary' }), uvKey: 'horn2' }));
      });
      break;
    }
    case 'antlers': {
      m.bone(B, 'head', [0, hb.top, zc]);
      m.pair((s, sx) => {
        const x = Math.min(hb.w / 2 - 1.2, hb.w * 0.34), z = zc;
        const h = R(4);
        const top = hb.topAt(x - 0.5, x + 0.5, z - 0.5, z + 0.5);
        const col = { mat: 'skin', color: 'accent', pattern: false, smooth: true, glow: glowOn ? 0.6 : 0 };
        const n = `antler_${s}`;
        m.bone(n, B, mirP(sx, [x, top - 0.5, z]), mirR(sx, [12, 0, 20]));
        m.cube(n, mir(sx, { from: [x - 0.5, top - 0.5, z - 0.5], size: [1, h + 0.5, 1], paint: col, uvKey: 'ant1' }));
        const nb = `antlerb_${s}`, by = top + h * 0.5;
        m.bone(nb, n, mirP(sx, [x, by, z]), mirR(sx, [0, 0, 55]));
        m.cube(nb, mir(sx, { from: [x - 0.5, by - 0.5, z - 0.5], size: [1, R(2.5) + 0.5, 1], paint: col, uvKey: 'ant2' }));
        const nt = `antlert_${s}`, ty = top + h;
        m.bone(nt, n, mirP(sx, [x, ty, z]), mirR(sx, [-30, 0, -15]));
        m.cube(nt, mir(sx, { from: [x - 0.5, ty - 0.5, z - 0.5], size: [1, R(2) + 0.5, 1], paint: col, uvKey: 'ant3' }));
      });
      break;
    }
    case 'crest':
    case 'mohawk': {
      const n = kind === 'crest' ? 3 : 4;
      const za = hb.z0 + hb.bevel + 0.5, zb = hb.back - hb.bevel - 0.5;
      const len = zb - za;
      m.bone(B, 'head', [0, hb.top, za]);
      for (let i = 0; i < n; i++) {
        const hh = R((kind === 'crest' ? 3.2 : 2.4) - i * 0.5);
        const z = za + (i * len) / n;
        const fw = kind === 'mohawk' ? 2 : 1;
        m.cube(B, { from: [-fw / 2, hb.top - 0.6, z], size: [fw, hh + 0.6, len / n + 0.5], rot: [-10 - i * 8, 0, 0], pivot: [0, hb.top, z], paint: g(acc) });
      }
      break;
    }
    case 'leaf_sprout': {
      const top = topC(0.5), sh = R(2.2);
      m.bone(B, 'head', [0, top - 0.5, zc]);
      m.cube(B, { from: [-0.5, top - 0.5, zc - 0.5], size: [1, sh + 0.5, 1], paint: { mat: 'leaf', color: 'leafc' } });
      const sy = top + sh - 0.3;
      m.pair((s, sx) => {
        const n = `sprout_${s}`;
        m.bone(n, B, mirP(sx, [0.3, sy, zc]), mirR(sx, [0, 0, 25]));
        m.cube(n, mir(sx, { from: [0, sy - 0.3, zc - R(1.2)], size: [R(3.5), 0.6, R(2.4)], paint: { mat: 'leaf', leafAxis: 'v' }, uvKey: 'sprout' }));
      });
      break;
    }
    case 'flame_tuft': {
      const w = R(2.6);
      const top = topC(w / 2);
      const rng = [top, top + R(5)];
      m.bone(B, 'head', [0, top, zc]);
      m.cube(B, { from: [-w / 2, top - 0.6, zc - w / 2], size: [w, R(2) + 0.6, w], paint: { mat: 'flame', range: rng } });
      m.cube(B, { from: [-w / 2 + 0.5, top + R(2) - 0.2, zc - w / 2 + 0.5], size: [Math.max(1, w - 1), R(1.6) + 0.2, Math.max(1, w - 1)], paint: { mat: 'flame', range: rng } });
      m.cube(B, { from: [-0.5, top + R(2) + R(1.6) - 0.2, zc - 0.5], size: [1, R(1.4) + 0.2, 1], paint: { mat: 'flame', range: rng } });
      break;
    }
    case 'crystal': {
      const w = R(2.2);
      const top = topC(w / 2 + 0.5);
      m.bone(B, 'head', [0, top, zc]);
      m.cube(B, { from: [-w / 2, top - 0.5, zc - w / 2], size: [w, R(3.5) + 0.5, w], rot: [0, 45, 0], pivot: [0, top, zc], paint: { mat: 'crystal' } });
      m.pair((s, sx) => {
        const n = `crystal_${s}`;
        const cw = Math.max(1, w / 2);
        m.bone(n, B, mirP(sx, [w * 0.45, top - 0.3, zc]), mirR(sx, [0, 0, -28]));
        m.cube(n, mir(sx, { from: [w * 0.45 - cw / 2, top - 0.5, zc - cw / 2], size: [cw, R(2) + 0.5, cw], paint: { mat: 'crystal', color: 'secondary' }, uvKey: 'crys2' }));
      });
      break;
    }
    case 'antennae': {
      m.bone(B, 'head', [0, hb.top, zc]);
      m.pair((s, sx) => {
        const x = Math.max(1, Math.min(hb.w * 0.22, hb.w / 2 - hb.bevel - 1)), z = Math.round((hb.z0 + hb.d * 0.3) * 2) / 2, h = R(4);
        const top = hb.topAt(x - 0.4, x + 0.4, z - 0.4, z + 0.4);
        const n = `antenna_${s}`;
        m.bone(n, B, mirP(sx, [x, top - 0.5, z]), mirR(sx, [-12, 0, 16]));
        m.cube(n, mir(sx, { from: [x - 0.4, top - 0.5, z - 0.4], size: [0.8, h + 0.5, 0.8], paint: { mat: 'skin', color: 'detail', pattern: false }, uvKey: 'ant' }));
        m.cube(n, mir(sx, { from: [x - 0.9, top + h - 0.6, z - 0.9], size: [1.8, 1.8, 1.8], paint: { mat: 'glowball', color: 'accent' }, uvKey: 'antball' }));
      });
      break;
    }
    case 'crown': {
      const b = hb.bevel;
      const iw = hb.w - 2 * b, id = hb.d - 2 * b;
      m.bone(B, 'head', [0, hb.top, zc]);
      m.cube(B, { from: [-iw / 2 + 0.2, hb.top - 0.4, hb.z0 + b + 0.2], size: [iw - 0.4, 1, id - 0.4], paint: g(acc) });
      const r = iw / 2 - 0.8;
      const pts = [[-r, hb.z0 + b + 0.8], [r, hb.z0 + b + 0.8], [-r, hb.back - b - 0.8], [r, hb.back - b - 0.8], [0, hb.z0 + b + 0.8]];
      for (const [x, z] of pts) m.cube(B, { from: [x - 0.5, hb.top + 0.4, z - 0.5], size: [1, R(x === 0 ? 2.8 : 2), 1], paint: { ...acc, glow: 0.5 }, uvKey: 'crown' + (x === 0 ? 'c' : '') });
      break;
    }
    case 'shell_cap': {
      m.bone(B, 'head', [0, hb.top, zc]);
      rbox(m, B, [-hb.w / 2 - 0.5, hb.top - R(1.5), hb.z0 - 0.4], [hb.w + 1, R(2), hb.d + 0.9], { mat: 'shell', color: 'secondary', grid: 3 }, { bevel: hb.w >= 6 ? 1 : 0 });
      m.cube(B, { from: [-hb.w / 2 + 1, hb.top - R(1.5) + R(2) - 0.2, hb.z0 + 1], size: [hb.w - 2, R(1.2) + 0.2, hb.d - 2], paint: { mat: 'shell', color: 'secondary', grid: 3 } });
      break;
    }
    case 'flower': {
      const c = R(2);
      const top = topC(c * 1.5);
      m.bone(B, 'head', [0, top, zc]);
      m.cube(B, { from: [-c / 2, top - 0.2, zc - c / 2], size: [c, 1, c], paint: { mat: 'skin', color: 'accent', pattern: false, glow: glowOn ? 0.6 : 0 } });
      for (let i = 0; i < 4; i++) {
        m.cube(B, { from: [-c / 2, top - 0.1, zc - c / 2 - c + 0.2], size: [c, 0.6, c], rot: [0, i * 90, 0], pivot: [0, top, zc], paint: { mat: 'skin', color: 'secondary', pattern: false, smooth: true }, uvKey: 'petal' });
      }
      break;
    }
    case 'halo': {
      m.bone('halo', 'head', [0, hb.top + R(3), zc]);
      const r = Math.max(2, hb.w * 0.38);
      const y = hb.top + R(3);
      const gp = { mat: 'glowball', color: 'accent' };
      m.cube('halo', { from: [-r, y, zc - r], size: [2 * r, 0.6, 0.8], paint: gp, uvKey: 'haloA' });
      m.cube('halo', { from: [-r, y, zc + r - 0.8], size: [2 * r, 0.6, 0.8], paint: gp, uvKey: 'haloA' });
      m.cube('halo', { from: [-r, y, zc - r + 0.8], size: [0.8, 0.6, 2 * r - 1.6], paint: gp, uvKey: 'haloB' });
      m.cube('halo', { from: [r - 0.8, y, zc - r + 0.8], size: [0.8, 0.6, 2 * r - 1.6], paint: gp, uvKey: 'haloB' });
      break;
    }
  }
}

// ---------------------------------------------------------------- tails
/** at: [x,y,z] base of tail on the creature's rear. thick: base thickness. len: total length */
export function buildTail(m, S, parent, at, thick, len, lift = 25) {
  const { look } = S;
  len *= S.prop?.tail ?? 1;
  const kind = look.tail;
  if (kind === 'none') return;
  const glow = look.glow === 'tail';
  const segs = kind === 'curly' && S.plan === 'monkey' ? 5 : kind === 'wisp' ? 3 : { short: 1, long: 3, bushy: 2, flame: 2, leaf: 2, fin: 2, club: 2, spiky: 3, feather: 1, curly: 4, bolt: 3, stinger: 3 }[kind] || 2;
  const totalLen = kind === 'short' ? len * 0.45 : kind === 'feather' ? len * 0.3 : len;
  const segLen = Math.max(1, Math.round(totalLen / segs));
  let th = Math.max(1, Math.round(kind === 'bushy' ? thick * 1.5 : kind === 'short' ? thick * 1.2 : thick));
  let [x, y, z] = at;
  let parentBone = parent;
  const tipCol = { bushy: 'secondary', long: 'accent', spiky: 'primary', curly: 'accent' }[kind];
  const kk = Math.min(S.k, 1.8);
  const R = (v) => Math.max(1, Math.round(v * kk));
  for (let i = 0; i < segs; i++) {
    const name = i === 0 ? 'tail' : `tail${i + 1}`;
    let rot = [0, 0, 0];
    if (i === 0) rot = [lift + (kind === 'bushy' ? 15 : 0), 0, 0];
    else if (kind === 'curly' && S.plan === 'monkey') rot = [[0, 10, 42, 64, 76][i] ?? 60, 0, 0]; // question-mark curl
    else if (kind === 'curly') rot = [38, 0, 0];
    else if (kind === 'wisp') rot = [i === 1 ? 22 : 30, 0, 0];        // sweeps back, then curls up
    else if (kind === 'stinger') rot = [30, 0, 0];
    else if (kind === 'bolt') rot = [(i % 2 ? 1 : -1) * 55, 0, 0]; // zig-zag in the vertical plane (symmetric)
    else rot = [kind === 'long' ? -8 : 6, 0, 0];
    m.bone(name, parentBone, [x, y, z], rot);
    const isLast = i === segs - 1;
    const paint = { mat: S.skinMat, zone: 'tail', axis: 'z', smooth: S.smooth };
    if (kind === 'bolt') Object.assign(paint, { color: i === 0 ? 'primary' : 'accent', glow: glow && i > 0 ? 0.7 : 0, pattern: false });
    if (kind === 'wisp') Object.assign(paint, { color: i === 0 ? 'primary' : 'accent', pattern: false, smooth: true, glow: i === segs - 1 ? 0.55 : i > 0 ? 0.25 : 0, tip: i === 0 ? { axis: 'z', from: z, to: z + segLen, color: 'accent', start: 0.7 } : undefined });
    if (isLast && tipCol && segs > 1) Object.assign(paint, { tip: { axis: 'z', from: z, to: z + segLen, color: tipCol, start: 0.5 } });
    if (isLast && kind === 'bushy') Object.assign(paint, { tip: { axis: 'z', from: z, to: z + segLen, color: 'secondary', start: 0.45 } });
    if (glow && isLast && !['flame', 'bolt'].includes(kind)) paint.glow = 0.55;
    if (kind === 'wisp') { const ww = Math.max(1, Math.round(th * 1.5)), wh = Math.max(1, Math.round(th * 0.55)); m.cube(name, { from: [x - ww / 2, y - wh / 2, z - 0.5], size: [ww, wh, segLen + 0.5], paint }); } // flat spectral ribbon
    else if (th >= 4 && segLen >= 3) rbox(m, name, [x - th / 2, y - th / 2, z - 0.5], [th, th, segLen + 0.5], paint, { bevel: 1 });
    else m.cube(name, { from: [x - th / 2, y - th / 2, z - 0.5], size: [th, th, segLen + 0.5], paint });
    if (kind === 'spiky') m.cube(name, { from: [x - 0.5, y + th / 2 - 0.5, z + segLen * 0.3], size: [1, R(1.6) + 0.5, 1], rot: [25, 0, 0], pivot: [x, y + th / 2, z + segLen * 0.3 + 0.5], paint: { mat: 'skin', color: 'accent', pattern: false }, uvKey: 'tspike' });
    parentBone = name;
    z += segLen;
    if (kind !== 'bushy') th = Math.max(1, Math.round(th * (kind === 'wisp' ? 0.6 : 0.8)));
  }
  // tip ornaments (a bone at the end of the chain)
  const tipBone = 'tail_tip';
  m.bone(tipBone, parentBone, [x, y, z]);
  switch (kind) {
    case 'flame': {
      const rng = [y - 1, y + R(6)];
      const w = R(3);
      m.cube(tipBone, { from: [x - w / 2, y - 1, z - w / 2 - 0.5], size: [w, R(2.5) + 0.2, w], paint: { mat: 'flame', range: rng } });
      m.cube(tipBone, { from: [x - w / 2 + 0.5, y - 1 + R(2.5), z - w / 2], size: [Math.max(1, w - 1), R(2) + 0.2, Math.max(1, w - 1)], paint: { mat: 'flame', range: rng } });
      m.cube(tipBone, { from: [x - 0.5, y - 1 + R(2.5) + R(2), z - 0.5], size: [1, R(1.5) + 0.2, 1], paint: { mat: 'flame', range: rng } });
      break;
    }
    case 'leaf':
      m.cube(tipBone, { from: [x - R(2), y - 0.3, z - 0.8], size: [R(4), 0.6, R(5)], paint: { mat: 'leaf', leafAxis: 'u', glow: glow ? 0.5 : 0 } });
      break;
    case 'fin':
      m.cube(tipBone, { from: [x - 0.5, y - R(3), z - 0.8], size: [1, R(6), R(3)], paint: { mat: 'fin', color: 'accent', glow: glow ? 0.5 : 0 } });
      break;
    case 'club': {
      const c = R(3.5);
      rbox(m, tipBone, [x - c / 2, y - c / 2, z - 0.8], [c, c, c], { mat: S.skinMat === 'rock' ? 'rock' : 'skin', color: 'accent', pattern: false, glow: glow ? 0.5 : 0 }, { bevel: c >= 5 ? 1 : 0 });
      break;
    }
    case 'feather':
      for (const ang of [-28, 0, 28]) m.cube(tipBone, { from: [x - R(1.2), y - 0.4, z - 0.8], size: [R(2.4), 0.8, R(6)], rot: [lift > 0 ? -10 : 0, ang, 0], pivot: [x, y, z], paint: { mat: 'feather', color: 'primary', tipColor: 'accent' }, uvKey: 'tfeather' });
      break;
    case 'bolt':
      m.cube(tipBone, { from: [x - 1, y - 1, z - 0.8], size: [2, R(3), 2.3], paint: { mat: 'glowball', color: 'accent' } });
      break;
    case 'wisp':
      m.cube(tipBone, { from: [x - 0.5, y - 0.5, z - 0.8], size: [1, R(2) + 0.5, 1], rot: [-30, 0, 0], pivot: [x, y, z], paint: { mat: 'glowball', color: 'accent' } });
      break;
    case 'stinger':
      m.cube(tipBone, { from: [x - 0.5, y - 0.5, z - 0.8], size: [1, 1, R(2.5) + 0.3], rot: [-35, 0, 0], pivot: [x, y, z], paint: { mat: 'skin', color: 'detail', pattern: false, glow: glow ? 0.6 : 0 } });
      break;
  }
  m.locators[tipBone] = { tail_tip: [x, y, z] };
}

// ---------------------------------------------------------------- back features
/** body: {x0,w,y0,h,z0,d,bevel} torso box */
export function buildBack(m, S, parent, body, opts = {}) {
  const { look } = S;
  if (!opts.kind) S.bodyBox = { ...body, bone: parent };
  const kind = opts.kind || look.back;
  if (kind === 'none') return;
  const glow = look.glow === 'back';
  const kk = Math.min(S.k, 2);
  const R = (v) => Math.max(1, Math.round(v * kk));
  const bev = body.bevel || 0;
  const top = body.y0 + body.h;
  m.bone('back', parent, [0, top, body.z0 + body.d / 2]);
  const B = 'back';
  const along = (n) => Array.from({ length: n }, (_, i) => body.z0 + body.d * (0.15 + (0.7 * i) / Math.max(1, n - 1)));
  switch (kind) {
    case 'spikes': {
      const zs = along(Math.max(3, Math.min(5, Math.round(body.d / 4))));
      zs.forEach((z, i) => {
        const s = R(i === 1 ? 2.2 : 1.8);
        m.cube(B, { from: [-s / 2, top - 0.5, z - s / 2], size: [s, R(1.6) + 0.5, s], paint: { mat: 'skin', color: 'accent', pattern: false, glow: glow ? 0.5 : 0 }, uvKey: 'spk1' + s });
        m.cube(B, { from: [-s / 4, top + R(1.6) - 0.2, z - s / 4], size: [s / 2, R(1.4) + 0.2, s / 2], paint: { mat: 'skin', color: 'accent', pattern: false, glow: glow ? 0.6 : 0 }, uvKey: 'spk2' + s });
      });
      break;
    }
    case 'plates': {
      const zs = along(Math.max(3, Math.min(5, Math.round(body.d / 4))));
      zs.forEach((z, i) => {
        const hh = R(2.5 + (i % 2) * 1.2);
        m.cube(B, { from: [-0.5, top - 0.6, z - R(1.4)], size: [1, hh + 0.6, R(2.8)], rot: [-12, 0, 0], pivot: [0, top, z], paint: { mat: 'skin', color: 'accent', pattern: false, glow: glow ? 0.5 : 0, tip: { axis: 'y', from: top, to: top + hh, color: 'secondary', start: 0.7 } } });
      });
      break;
    }
    case 'shell': {
      const sh = Math.round(body.h * 0.45) + R(1.5);
      const sp = { mat: 'shell', color: 'secondary', grid: Math.max(3, Math.round(4 * kk)) };
      rbox(m, B, [body.x0 - 1, top - Math.round(body.h * 0.45), body.z0 - 0.5], [body.w + 2, sh, body.d + 1], sp, { bevel: Math.min(2, body.w >= 8 ? 2 : 1), flatBottom: true });
      m.cube(B, { from: [body.x0 + 2, top + R(1.5) - 0.2, body.z0 + 2], size: [Math.max(1, body.w - 4), R(1.2) + 0.2, Math.max(1, body.d - 4)], paint: sp });
      break;
    }
    case 'leaves': {
      for (let i = 0; i < 3; i++) {
        const z = body.z0 + body.d * (0.3 + 0.25 * i);
        m.pair((s, sx) => {
          m.cube(B, mir(sx, { from: [0, top - 0.3, z - R(1.6)], size: [R(2.5), 0.6, R(4)], rot: [-20, 20, 30 + i * 8], pivot: [0, top, z], paint: { mat: 'leaf', leafAxis: 'u', glow: glow ? 0.4 : 0 }, uvKey: 'bleaf' }));
        });
      }
      break;
    }
    case 'flame_mane': {
      const rng = [top - 2, top + R(5)];
      const zf = body.z0 + Math.max(bev + 1, Math.min(3, body.d * 0.2));
      const piece = (x, sz, key) => {
        const s = R(sz);
        m.cube(B, { from: [x - s / 2, top - 1, zf - s / 2], size: [s, R(2.5) + 1, s], paint: { mat: 'flame', range: rng }, uvKey: 'fm1' + key });
        m.cube(B, { from: [x - s / 4, top + R(2.5) - 0.2, zf - s / 4 + 0.4], size: [s / 2, R(2) + 0.2, s / 2], paint: { mat: 'flame', range: rng }, uvKey: 'fm2' + key });
      };
      piece(0, 3, 'c');
      const xs = Math.min(body.w * 0.33, body.w / 2 - bev - 1);
      piece(-xs, 2.4, 's'); piece(xs, 2.4, 's');
      m.cube(B, { from: [-R(1.2), top - 1, zf + R(2) - 0.5], size: [2 * R(1.2), R(2.2) + 0.5, 2 * R(1.2)], paint: { mat: 'flame', range: rng } });
      break;
    }
    case 'crystals': {
      const pts = [[0, 0.35, 3.2], [0.25, 0.55, 2.4], [0, 0.78, 2]];
      for (const [fx, fz, hh] of pts) {
        const z = body.z0 + body.d * fz, s = R(1.6);
        const xs = fx === 0 ? [0] : [-fx * body.w, fx * body.w];
        for (const x of xs) {
          const sx = Math.sign(x) || 0;
          m.cube(B, { from: [x - s / 2, top - 0.8, z - s / 2], size: [s, R(hh) + 0.8, s], rot: [fz > 0.6 ? -15 : 0, sx === 0 ? 45 : 0, sx * 28], pivot: [x, top, z], paint: { mat: 'crystal', glow: glow ? 0.8 : 0.45 }, uvKey: 'bcrys' + hh });
        }
      }
      break;
    }
    case 'fins': {
      const hh = R(3.5);
      m.cube(B, { from: [-0.5, top - 0.6, body.z0 + body.d * 0.25], size: [1, hh + 0.6, Math.max(2, Math.round(body.d * 0.45))], rot: [-15, 0, 0], pivot: [0, top, body.z0 + body.d * 0.25], paint: { mat: 'fin', color: 'accent', glow: glow ? 0.5 : 0 } });
      break;
    }
    case 'mane': {
      const zf = body.z0 - 0.5;
      const mw = body.w + 2, mh = Math.round(body.h * 0.75) + 2;
      const mp = { mat: 'skin', color: 'secondary', pattern: false, glow: glow ? 0.4 : 0, fluffy: true };
      rbox(m, B, [-mw / 2, body.y0 + body.h - mh + 1.5, zf], [mw, mh, R(3)], mp, { bevel: mw >= 7 && mh >= 5 ? 1 : 0 });
      m.cube(B, { from: [-mw / 2 + 1, top + 0.2, zf + 0.5], size: [mw - 2, R(1.5), R(3.5)], paint: mp });
      break;
    }
    case 'cloud': {
      for (const [fx, fz, s] of [[0, 0.4, 4], [0.3, 0.58, 3], [0, 0.75, 2.6]]) {
        const ss = R(s);
        const xs = fx === 0 ? [0] : [-fx * body.w, fx * body.w];
        for (const x of xs) m.cube(B, { from: [x - ss / 2, top - 1, body.z0 + body.d * fz - ss / 2], size: [ss, ss * 0.7 + 0.5, ss], paint: { mat: 'cloud', color: 'secondary' }, uvKey: 'cloud' + s });
      }
      break;
    }
    case 'wings_small':
    case 'wings_big':
      buildWings(m, S, 'back', body, kind === 'wings_big' ? 1.6 : 1, opts.membrane);
      break;
  }
}

/** Wings folded along the back; animation spreads them by rotating around Z (and Y). */
export function buildWings(m, S, parent, body, scale = 1, membrane) {
  const { look } = S;
  const kk = Math.min(S.k, 2.2);
  const R = (v) => Math.max(1, Math.round(v * kk));
  const isMem = membrane ?? (S.types.some((t) => ['wyrm', 'shade', 'toxic', 'swarm', 'spirit'].includes(t)) && S.plan !== 'bird');
  const glow = look.glow === 'back';
  const span = R(6 * scale), chord = R(4.5 * scale);
  const top = body.y0 + body.h;
  const bev = body.bevel || 0;
  m.pair((s, sx) => {
    const n = `wing_${s}`;
    const px = body.w / 2 - bev - 0.5, py = top - bev - 0.5, pz = body.z0 + body.d * 0.3;
    m.bone(n, parent, mirP(sx, [px, py, pz]), mirR(sx, [-10, -14, -28]));
    const paint = isMem ? { mat: 'membrane', color: 'secondary', ribColor: 'primary', ribs: 3, glow: glow ? 0.4 : 0 } : { mat: 'feather', color: 'primary', tipColor: 'accent', glow: glow ? 0.4 : 0 };
    // shoulder joint (a small rounded block) so the wing visibly grows out of the body
    m.cube(n, mir(sx, { from: [px - 1, py - 1, pz - 0.5], size: [2, 2, Math.min(3, chord)], paint: { mat: S.skinMat, smooth: S.smooth }, uvKey: 'wjoint' }));
    m.cube(n, mir(sx, { from: [px, py - 0.5, pz], size: [span, 1, chord], paint, uvKey: 'wing1' }));
    const n2 = `wing2_${s}`;
    const ox = px + span;
    m.bone(n2, n, mirP(sx, [ox, py, pz]), mirR(sx, [0, 0, 24]));
    m.cube(n2, mir(sx, { from: [ox - 0.5, py - 0.5, pz + 0.5], size: [R(4 * scale) + 0.5, 1, Math.max(2, chord - 1)], paint, uvKey: 'wing2' }));
    if (isMem) m.cube(n2, mir(sx, { from: [ox - 0.5, py - 0.5, pz - 1], size: [1, 1, 1.6], paint: { mat: 'ivory' }, uvKey: 'wclaw' }));
  });
}

// Wing styles for dragons (look.wings). Every style keeps the same two bones per side (wing_* at the
// shoulder, wing2_* at the wrist), so flying, idle, roar and battle animations work for all of them.
export const WING_STYLES = ['bat', 'great', 'stub', 'tattered', 'bone', 'flame', 'magma', 'feather', 'seraph', 'crystal', 'ice', 'blade', 'cloud', 'leaf', 'insect'];

/** Default wing style for a dragon from its types (species can pick one with look.wings). */
export function defaultWingStyle(S) {
  const t = S.types;
  if (t.includes('flame')) return 'flame';
  if (t.includes('leaf')) return 'leaf';
  if (t.includes('frost')) return 'ice';
  if (t.includes('metal')) return 'blade';
  if (t.includes('swarm')) return 'insect';
  if (t.includes('gale')) return 'cloud';
  if (t.includes('shade')) return 'tattered';
  if (t.includes('spirit')) return 'bone';
  if (t.includes('terra')) return 'crystal';
  return S.stage === 1 ? 'stub' : 'bat';
}

export function buildStyledWings(m, S, parent, body, scale, style) {
  const { look } = S;
  const kk = Math.min(S.k, 2.2);
  const R = (v) => Math.max(1, Math.round(v * kk));
  const H = (v) => Math.max(0.5, Math.round(v * kk * 2) / 2);
  const glow = look.glow === 'back' ? 0.4 : 0;
  const top = body.y0 + body.h, bev = body.bevel || 0;
  const span = R(6 * scale), chord = R(4.5 * scale), span2 = R(4 * scale);
  const lerp = (a, b, t) => a + (b - a) * t;
  const skin = { mat: S.skinMat, color: 'primary', smooth: S.smooth };
  // resting pose: raised and swept back over the body like a perched dragon (flight opens them out)
  const REST = { insect: [-8, -10, -14], stub: [-20, -20, -30], cloud: [-22, -25, -38], seraph: [-30, -30, -52] };
  const REST2 = { insect: [0, -4, 4], stub: [0, -8, 12] };
  m.pair((s, sx) => {
    const n = `wing_${s}`, n2 = `wing2_${s}`;
    const px = body.w / 2 - bev - 0.5, py = top - bev - 0.5, pz = body.z0 + body.d * 0.3;
    m.bone(n, parent, mirP(sx, [px, py, pz]), mirR(sx, REST[style] || [-30, -30, -45]));
    const C = (bone, from, size, paint, key, extra = {}) => m.cube(bone, mir(sx, { from, size, paint, uvKey: `w_${style}_${key}`, ...extra }));
    // a plate swept back by `ang` degrees around a pivot (negative y rotation sweeps +x toward the tail)
    const fanC = (bone, piv, len, w, th, ang, dy, paint, key, z0 = 0) =>
      C(bone, [piv[0], piv[1] - th / 2 + dy, piv[2] + z0], [len, th, w], paint, key, { rot: [0, -ang, 0], pivot: piv });
    // shoulder joint so the wing visibly grows out of the body
    if (style !== 'insect') C(n, [px - 1, py - 1, pz - 0.5], [2, 2, Math.min(3, chord)], { mat: S.skinMat, smooth: S.smooth }, 'joint');
    const ox = px + span;
    m.bone(n2, n, mirP(sx, [ox, py, pz]), mirR(sx, REST2[style] || [0, -10, 15]));
    const wrist = [ox, py, pz];

    // ---- membrane wings: an arm along the leading edge, fingers fanning from the wrist, skin between
    const membraneWing = (o) => {
      const armT = o.armT ?? H(0.7) + 0.3;
      const memT = 0.5;
      C(n, [px, py - armT / 2, pz - armT / 2], [span, armT, armT], o.arm, 'arm');
      // inner skin: two panels so the trailing edge dips in a scallop before the wrist
      const c1 = Math.max(2, Math.round(chord * (o.inner ?? 1))), c2 = Math.max(2, Math.round(c1 * (o.tattered ? 0.6 : 0.82)));
      C(n, [px, py - memT / 2, pz], [Math.ceil(span * 0.55), memT, c1], o.mem, 'm1');
      C(n, [px + Math.ceil(span * 0.55), py - memT / 2 - 0.05, pz], [span - Math.ceil(span * 0.55), memT, c2], o.mem, 'm2');
      if (o.fringe) C(n, [px, py - memT / 2 + 0.05, pz + c1 - 0.5], [Math.ceil(span * 0.55), memT, H(1.2) + 0.5], o.fringe, 'f1');
      if (o.fringe) C(n, [px + Math.ceil(span * 0.55), py - memT / 2, pz + c2 - 0.5], [span - Math.ceil(span * 0.55), memT, H(1) + 0.5], o.fringe, 'f2');
      // outer hand: fingers fan back from the wrist, each carrying its own strip of skin
      const f = o.fingers;
      for (let i = 0; i < f; i++) {
        const t = f === 1 ? 0 : i / (f - 1);
        const ang = lerp(3, o.fanTo ?? 64, t);
        const L = Math.max(2, Math.round(span2 * lerp(1.2, 0.72, t) * (o.reach ?? 1)));
        const w = Math.max(1, Math.round(chord * lerp(0.62, 0.5, t) * (o.tattered && i % 2 ? 0.55 : 1) * (o.memW ?? 1)));
        fanC(n2, wrist, L, o.fingerT ?? 0.8, o.fingerT ?? 0.8, ang, 0.05 * i, o.arm, `fg${i}`, -(o.fingerT ?? 0.8) / 2);
        fanC(n2, wrist, Math.max(1, Math.round(L * (o.tattered ? 0.72 : 0.94))), w, memT, ang, -0.1 - 0.06 * i, o.mem, `fm${i}`, 0.2);
        if (o.fringe) fanC(n2, wrist, Math.max(1, Math.round(L * 0.85)), H(1.1) + 0.5, memT, ang, -0.04 - 0.06 * i, o.fringe, `ff${i}`, w - 0.3);
      }
      if (o.claw) C(n2, [ox - 0.5, py - 0.5, pz - 1.4], [1, 1, 1.6], { mat: 'ivory' }, 'claw');
      if (o.spikes) {
        // horn spikes along the leading edge
        for (let i = 0; i < o.spikes; i++) {
          const x = px + span * ((i + 1) / (o.spikes + 1));
          C(n, [x - 0.4, py + armT / 2 - 0.2, pz - armT / 2 - 0.1], [0.8, R(1.3), 0.8], { mat: 'ivory' }, `sp${i}`, { rot: [-24, 0, 0], pivot: [x, py, pz] });
        }
      }
    };
    // ---- plates (feathers, shards, blades) fanning from a pivot
    const plateFan = (bone, piv, count, from, to, len0, len1, w, th, paint, key, tip) => {
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0 : i / (count - 1);
        const L = Math.max(2, Math.round(lerp(len0, len1, t)));
        fanC(bone, piv, L, w, th, lerp(from, to, t), 0.07 * i, paint, `${key}${i}`, -w / 2);
        if (tip) fanC(bone, piv, L + tip.len, Math.max(0.5, w * 0.5), th * 0.8, lerp(from, to, t), 0.07 * i + 0.02, tip.paint, `${key}t${i}`, -w / 4);
      }
    };

    switch (style) {
      case 'stub': {
        // little rounded baby wings: one soft panel and a short rounded tip, no claws
        const mem = { mat: 'membrane', color: 'secondary', ribColor: 'primary', ribs: 2, glow };
        C(n, [px, py - 0.6, pz - 0.6], [span, 1.2, 1.2], skin, 'arm');
        C(n, [px, py - 0.4, pz], [span, 0.8, chord], mem, 'm1');
        C(n2, [ox - 0.5, py - 0.6, pz - 0.6], [Math.max(2, Math.round(span2 * 0.7)), 1.2, 1.2], skin, 'arm2');
        C(n2, [ox - 0.5, py - 0.4, pz], [Math.max(2, Math.round(span2 * 0.75)), 0.8, Math.max(1, chord - 1)], mem, 'm2');
        C(n2, [ox - 0.5, py - 0.45, pz + 0.5], [Math.max(2, Math.round(span2 * 0.75)) + 1, 0.7, Math.max(1, chord - 2)], mem, 'm3');
        break;
      }
      case 'bat':
        membraneWing({ arm: skin, mem: { mat: 'membrane', color: 'secondary', ribColor: 'primary', ribs: 3, glow }, fingers: 3, claw: true });
        break;
      case 'great':
        membraneWing({ arm: skin, mem: { mat: 'membrane', color: 'secondary', ribColor: 'primary', ribs: 4, glow }, fingers: 4, claw: true, spikes: 3, armT: H(0.9) + 0.4, fingerT: 1, reach: 1.1, fanTo: 70 });
        break;
      case 'tattered':
        membraneWing({ arm: { ...skin, color: 'detail' }, mem: { mat: 'membrane', color: 'secondary', ribColor: 'accent', ribs: 3, glow: Math.max(glow, 0.2) }, fingers: 4, claw: true, tattered: true, reach: 1.15, fanTo: 72 });
        break;
      case 'bone':
        membraneWing({ arm: { mat: 'ivory' }, mem: { mat: 'membrane', color: 'secondary', ribColor: 'accent', ribs: 2, glow: Math.max(glow, 0.35) }, fingers: 4, claw: true, tattered: true, memW: 0.7, inner: 0.7, reach: 1.1 });
        break;
      case 'flame':
        membraneWing({ arm: skin, mem: { mat: 'membrane', color: 'primary', ribColor: 'detail', ribs: 3, glow }, fringe: { mat: 'flame', axis: 2 }, fingers: 3, claw: true, memW: 0.8 });
        break;
      case 'magma':
        membraneWing({ arm: { mat: 'rock', color: 'primary' }, mem: { mat: 'flame', axis: 2 }, fingers: 4, claw: true, armT: H(1) + 0.5, fingerT: 1, fanTo: 66 });
        break;
      case 'feather':
      case 'seraph': {
        const big = style === 'seraph';
        const fp = { mat: 'feather', color: big ? 'secondary' : 'primary', tipColor: 'accent', glow };
        // coverts along the arm, secondaries hanging back, primaries fanning from the wrist
        C(n, [px, py - 0.75, pz - 0.6], [span, 1.5, Math.max(2, Math.round(chord * 0.5))], { ...fp, color: big ? 'accent' : 'primary', tipColor: undefined }, 'cov');
        const ns = big ? 4 : 3;
        for (let i = 0; i < ns; i++) {
          const x0 = px + (span * i) / ns;
          C(n, [x0, py - 0.5 - 0.06 * i, pz], [span / ns + 0.4, 1, Math.round(chord * lerp(1.05, 0.9, i / ns))], fp, `sec${i}`, { rot: [0, 6, 0], pivot: [x0, py, pz] });
        }
        C(n2, [ox - 0.5, py - 0.7, pz - 0.6], [Math.max(2, Math.round(span2 * 0.5)), 1.4, Math.max(2, Math.round(chord * 0.45))], { ...fp, color: big ? 'accent' : 'primary', tipColor: undefined }, 'alula');
        plateFan(n2, wrist, big ? 6 : 5, 0, big ? 58 : 50, span2 * (big ? 1.45 : 1.3), span2 * 0.85, H(1.3) + 0.5, 0.8, fp, 'pri');
        if (big) {
          // a second, smaller pair of wings below the first
          const nb = `wingb_${s}`;
          m.bone(nb, n, mirP(sx, [px, py - 1.5, pz + 1]), mirR(sx, [0, -10, 38]));
          plateFan(nb, [px, py - 1.5, pz + 1], 4, 10, 56, span * 0.95, span * 0.6, H(1.2) + 0.5, 0.8, { ...fp, color: 'primary' }, 'low');
        }
        break;
      }
      case 'crystal':
      case 'ice': {
        const col = style === 'ice' ? 'secondary' : 'accent';
        const cp = { mat: 'crystal', color: col, glow: style === 'ice' ? 0.25 : Math.max(0.35, glow) };
        const tp = { mat: 'crystal', color: style === 'ice' ? 'accent' : 'secondary', glow: 0.5 };
        C(n, [px, py - 0.6, pz - 0.6], [span, 1.2, 1.2], skin, 'arm');
        // shards hang from the arm, longer toward the wrist, each with a bright pointed tip
        for (let i = 0; i < 3; i++) {
          const x = px + span * (0.2 + 0.3 * i);
          const L = Math.round(chord * (0.75 + 0.22 * i));
          const piv = [x, py, pz];
          C(n, [x - 0.7, py - 0.45, pz], [1.4 + 0.2 * i, 0.9, L], cp, `sh${i}`, { rot: [0, 14 + 4 * i, 0], pivot: piv });
          C(n, [x - 0.35, py - 0.35, pz + L - 0.5], [0.7 + 0.1 * i, 0.7, Math.max(1, Math.round(L * 0.35))], tp, `st${i}`, { rot: [0, 14 + 4 * i, 0], pivot: piv });
        }
        C(n2, [ox - 0.5, py - 0.5, pz - 0.5], [Math.max(2, Math.round(span2 * 0.6)), 1, 1], skin, 'arm2');
        plateFan(n2, wrist, scale >= 1.8 ? 4 : 3, 2, 56, span2 * 1.35, span2 * 0.8, H(1.6) + 0.4, 0.9, cp, 'fan', { len: H(1.5) + 0.5, paint: tp });
        break;
      }
      case 'blade': {
        // metal sword-feathers with a bright cutting edge
        const mp = { mat: 'metal', color: 'primary' };
        const ep = { mat: 'crystal', color: 'accent', glow: Math.max(0.25, glow) };
        C(n, [px, py - 0.7, pz - 0.7], [span, 1.4, 1.4], mp, 'arm');
        for (let i = 0; i < 4; i++) {
          const x = px + span * (0.12 + 0.24 * i);
          const L = Math.round(chord * lerp(0.9, 1.15, i / 3));
          const piv = [x, py, pz];
          C(n, [x - 0.8, py - 0.4 - 0.05 * i, pz], [H(1.6) + 0.5, 0.8, L], mp, `bl${i}`, { rot: [0, 10, 0], pivot: piv });
          C(n, [x - 0.8 + H(1.6) + 0.3, py - 0.3 - 0.05 * i, pz + 0.5], [0.5, 0.6, L - 0.5], ep, `be${i}`, { rot: [0, 10, 0], pivot: piv });
        }
        C(n2, [ox - 0.5, py - 0.6, pz - 0.6], [Math.max(2, Math.round(span2 * 0.5)), 1.2, 1.2], mp, 'arm2');
        plateFan(n2, wrist, 5, 0, 56, span2 * 1.4, span2 * 0.85, H(2) + 0.5, 0.8, mp, 'sw', { len: 0.5, paint: ep });
        break;
      }
      case 'cloud': {
        // puffy storm-cloud wings that trail wisps
        const cp = { mat: 'cloud', color: 'secondary' };
        const ap = { mat: 'cloud', color: 'primary' };
        C(n, [px, py - 1, pz - 0.5], [span, 2, Math.round(chord * 0.75)], cp, 'p1');
        C(n, [px + Math.round(span * 0.3), py - 1.4, pz + Math.round(chord * 0.35)], [Math.round(span * 0.6), 2.4, Math.round(chord * 0.7)], ap, 'p2');
        C(n2, [ox - 1, py - 1.2, pz - 0.5], [Math.round(span2 * 0.8), 2.2, Math.round(chord * 0.7)], cp, 'p3');
        C(n2, [ox + Math.round(span2 * 0.5), py - 0.8, pz], [Math.round(span2 * 0.7), 1.6, Math.round(chord * 0.5)], ap, 'p4');
        plateFan(n2, [ox, py - 0.3, pz + 1], 3, 30, 70, span2 * 1.1, span2 * 0.7, 1, 0.6, { mat: 'cloud', color: 'accent' }, 'wisp');
        break;
      }
      case 'leaf': {
        // two big leaves per side with a midrib, and a thorn at the wrist
        const lp = { mat: 'leaf', color: 'leafc', leafAxis: 'u' };
        C(n, [px, py - 0.5, pz - 0.5], [span, 1, 1], { mat: 'leaf', color: 'primary' }, 'stem');
        C(n, [px + 0.5, py - 0.3, pz], [span - 1, 0.6, chord], lp, 'l1');
        C(n, [px + 1.5, py - 0.35, pz + chord - 0.5], [Math.max(1, span - 3), 0.6, H(1.5) + 0.5], lp, 'l1t');
        const L = Math.round(span2 * 1.35), W = Math.max(2, Math.round(chord * 0.75));
        for (const [i, ang] of [[0, 8], [1, 46]]) {
          const LL = i ? Math.round(L * 0.75) : L, WW = i ? Math.max(2, W - 1) : W;
          fanC(n2, wrist, LL, WW, 0.6, ang, 0.06 * i, lp, `lb${i}`, -WW / 2);
          fanC(n2, wrist, Math.round(LL * 0.3), Math.max(1, Math.round(WW * 0.45)), 0.6, ang, 0.06 * i + 0.01, lp, `lt${i}`, -WW / 4 + LL * 0);
          C(n2, [ox + LL - 0.5, py - 0.3 + 0.06 * i, pz - WW / 4], [Math.max(1, Math.round(LL * 0.25)), 0.6, Math.max(1, Math.round(WW * 0.5))], lp, `lp${i}`, { rot: [0, -ang, 0], pivot: wrist });
        }
        C(n2, [ox - 0.4, py + 0.3, pz - 0.4], [0.8, R(1.2), 0.8], { mat: 'crystal', color: 'accent', glow: 0.2 }, 'thorn', { rot: [-20, 0, 0], pivot: wrist });
        break;
      }
      case 'insect': {
        // dragonfly wings: two long glassy pairs, a dark spot near each tip
        const gp = { mat: 'crystal', color: 'secondary', glow: 0.2 };
        const sp = { ...skin, color: 'detail' };
        const w = Math.max(1, Math.round(chord * 0.4));
        const L1 = span, L2 = Math.round(span2 * 1.5);
        C(n, [px, py - 0.25, pz - 0.5], [L1, 0.5, w], gp, 'f1');
        C(n, [px, py - 0.35, pz + w + 0.2], [Math.round(L1 * 0.95), 0.5, w], gp, 'h1', { rot: [0, -12, 0], pivot: [px, py, pz] });
        C(n2, [ox - 0.5, py - 0.25, pz - 0.5], [L2, 0.5, w], gp, 'f2');
        C(n2, [ox - 0.5, py - 0.2, pz - 0.5 + w * 0.25], [L2 + 1, 0.4, Math.max(0.5, w * 0.5)], gp, 'f2t');
        C(n2, [ox + L2 - 2.5, py - 0.15, pz - 0.5 + w * 0.3], [1.2, 0.35, Math.max(0.5, w * 0.4)], sp, 'spot');
        C(n2, [ox - 0.5, py - 0.35, pz + w + 0.2], [Math.round(L2 * 0.9), 0.5, w], gp, 'h2', { rot: [0, -18, 0], pivot: wrist });
        break;
      }
      default:
        membraneWing({ arm: skin, mem: { mat: 'membrane', color: 'secondary', ribColor: 'primary', ribs: 3, glow }, fingers: 3, claw: true });
    }
  });
}

/** Biped/golem/ape arms. Bones arm_r/arm_l (+ forearm_r/forearm_l when o.elbow). */
export function buildArms(m, S, parent, body, o) {
  const { look } = S;
  const kind = look.arms;
  const kk = S.k;
  const R = (v) => Math.max(1, Math.round(v * kk));
  const bev = body.bevel || 0;
  m.pair((s, sx) => {
    const n = `arm_${s}`;
    const aw = o.armW, al = o.armL;
    const px = body.w / 2 + aw / 2 - (o.inset ?? 0.5) - bev, py = body.y0 + body.h - Math.max(bev, aw * 0.4), pz = body.z0 + body.d / 2;
    m.bone(n, parent, mirP(sx, [px, py, pz]), mirR(sx, [o.restX || 0, 0, o.splay ?? 6]));
    const paint = { mat: S.skinMat, zone: 'limb', axis: 'y', smooth: S.smooth };
    const seg = (bone, y0, len, w, key) => {
      if (w >= 4 && len >= 5) rbox(m, bone, mir(sx, { from: [px - w / 2, y0, pz - w / 2], size: [w, len, w] }).from, [w, len, w], paint, { bevel: 1, uvKey: key });
      else m.cube(bone, mir(sx, { from: [px - w / 2, y0, pz - w / 2], size: [w, len, w], paint, uvKey: key }));
    };
    const handY = py - al;
    let hb = n;
    let ua0 = al;
    if (o.elbow && al >= 5) {
      const ua = Math.round(al * 0.48);
      ua0 = ua;
      const ey = py - ua;
      seg(n, ey - 0.5, ua + aw * 0.3 + 0.5, aw, 'uarm');
      const fn = `forearm_${s}`;
      m.bone(fn, n, mirP(sx, [px, ey, pz]), [o.elbowBend ?? -14, 0, 0]);
      const fw = o.forearmW || aw;
      seg(fn, handY, al - ua + 0.5, fw, 'farm');
      hb = fn;
    } else {
      const rounded = aw >= 4 && al >= 5;
      if (rounded) rbox(m, n, mir(sx, { from: [px - aw / 2, py - al, pz - aw / 2], size: [aw, al + aw * 0.3, aw] }).from, [aw, al + aw * 0.3, aw], paint, { bevel: 1, flatBottom: true, uvKey: 'arm' });
      else m.cube(n, mir(sx, { from: [px - aw / 2, py - al, pz - aw / 2], size: [aw, al + aw * 0.3, aw], paint, uvKey: 'arm' }));
    }
    const rounded = aw >= 4 && al >= 5;
    if (sx > 0) S.arm = { px, py, pz, aw, al, ua: ua0, handY, handBone: hb.replace(/_l$/, ''), fist: o.fist || 0, elbow: hb !== n };
    if (o.fist) {
      const f = o.fist;
      const fp = { mat: S.skinMat, color: o.fistColor || 'primary', zone: 'limb', smooth: S.smooth };
      rbox(m, hb, mir(sx, { from: [px - f / 2, handY - f * 0.75, pz - f / 2], size: [f, f, f] }).from, [f, f, f], fp, { bevel: f >= 5 ? 1 : 0, uvKey: 'fist' });
      // knuckle ridge
      if (f >= 4) m.cube(hb, mir(sx, { from: [px - f / 2 + 0.5, handY - f * 0.75 + f * 0.25, pz - f / 2 - 0.4], size: [f - 1, Math.max(1, Math.round(f * 0.3)), 0.6], paint: { ...fp, color: o.knuckleColor || 'detail', pattern: false }, uvKey: 'knuckle' }));
    }
    switch (kind) {
      case 'claws':
        {
          const cx = Math.max(0, Math.min(aw / 3, aw / 2 - 0.35 - (rounded ? 1 : 0)));
          for (const dx of [-cx, 0, cx]) m.cube(hb, mir(sx, { from: [px + dx - 0.35, handY - R(1.2), pz - aw / 2 + (rounded ? 0.8 : 0) - 0.2], size: [0.7, R(1.2) + 0.5, 0.8], paint: { mat: 'ivory' }, uvKey: 'claw' }));
        }
        break;
      case 'blades':
        m.cube(hb, mir(sx, { from: [px + aw / 2 - 0.4, handY - R(2), pz - 0.5], size: [0.8, al * (hb === n ? 1 : 0.6) + R(1), R(2)], rot: [12, 0, 0], pivot: [px, handY, pz], paint: { mat: 'crystal', color: 'accent', glow: look.glow === 'back' ? 0.5 : 0.15 }, uvKey: 'blade' }));
        break;
      case 'fins':
        m.cube(hb, mir(sx, { from: [px + aw / 2 - 0.3, handY + al * 0.1, pz - 0.5], size: [0.6, al * 0.45, R(3)], paint: { mat: 'fin', color: 'accent' }, uvKey: 'afin' }));
        break;
      case 'leafy':
        m.cube(hb, mir(sx, { from: [px + aw / 2 - 0.5, handY + al * 0.2, pz - R(1.5)], size: [R(2.5) + 0.5, 0.6, R(3)], rot: [0, 0, -40], pivot: [px + aw / 2 - 0.5, handY + al * 0.2 + 0.3, pz], paint: { mat: 'leaf', leafAxis: 'u' }, uvKey: 'aleaf' }));
        break;
    }
  });
}
