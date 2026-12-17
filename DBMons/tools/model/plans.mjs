// Body plans. Each plan lays out the creature at a design scale, computes k so the final model is
// `height` blocks tall, then builds bones/cubes with integer pixel sizes.
import { HERO } from './hero.mjs';
import { Model, rbox, mir, mirP } from './model.mjs';
import { makePalette } from './paint.mjs';
import { buildHead, buildTail, buildBack, buildWings, buildArms, buildStyledWings, defaultWingStyle } from './parts.mjs';
import { hashStr } from '../lib/util.mjs';
import { buildExtras } from './extras.mjs';

const pick = (b, slim, normal, chunky) => (b === 'slim' ? slim : b === 'chunky' ? chunky : normal);

/** Rounded torso (bevelled box). Returns its bevel. */
function torso(m, bone, from, size, paint, opts = {}) {
  return rbox(m, bone, from, size, paint, opts).bevel;
}

/** Bird body types (look.form). Factors scale the base bird proportions. */
const BIRD_FORMS = {
  songbird: { tilt: -10, legH: 0.8, bw: 1.15, bh: 1.12, bl: 0.82, head: 1.12, wingL: 0.9, beakL: 0.75, tailL: 0.8 },
  raptor:   { tilt: -24, legH: 1.0, bw: 0.95, bh: 1.0, bl: 1.05, head: 0.9, wingL: 1.3, beakL: 1.0, hook: true, brow: true, talons: true, tailL: 1.2, tailW: 0.8 },
  thunder:  { tilt: -22, legH: 1.0, bw: 1.0, bh: 1.05, bl: 1.05, head: 0.88, wingL: 1.45, beakL: 1.05, hook: true, brow: true, talons: true, spread: 48, tailL: 1.3 },
  owl:      { tilt: -6, upright: true, legH: 0.5, bw: 1.25, bh: 1.35, bl: 0.8, head: 1.28, wingL: 0.95, beakL: 0.45, hook: true, talons: true, tailL: 0.5 },
  stilt:    { tilt: -12, legH: 1.9, bw: 1.05, bh: 1.05, bl: 0.85, head: 1.1, wingL: 0.95, beakL: 1.35, beakW: 0.8, tailL: 0.6 },
  crane:    { tilt: -6, legH: 2.1, bw: 0.85, bh: 0.88, bl: 1.0, head: 0.78, neck: 1.5, wingL: 1.15, beakL: 1.9, beakW: 0.7, tailL: 0.7 },
  swan:     { tilt: -4, legH: 0.55, bw: 1.15, bh: 0.95, bl: 1.25, head: 0.74, neck: 1.9, sneck: true, wingL: 1.1, beakL: 1.25, tailL: 0.6, smooth: true },
  gull:     { tilt: -6, legH: 0.85, bw: 1.15, bh: 0.9, bl: 1.1, head: 0.9, wingL: 1.55, beakL: 1.25, hook: true, tailL: 0.8 },
  vulture:  { tilt: -18, legH: 1.0, bw: 1.15, bh: 1.05, bl: 1.0, head: 0.72, neck: 0.75, neckFwd: true, ruff: true, bareNeck: true, wingL: 1.35, beakL: 1.1, hook: true, talons: true, spread: 24 },
  penguin:  { tilt: -4, upright: true, legH: 0.35, bw: 1.15, bh: 1.25, bl: 1.0, head: 0.95, flipper: true, beakL: 0.95, feetBig: true, whiteBelly: true, smooth: true, tailL: 0.4 },
  bat:      { tilt: -12, legH: 0.6, bw: 0.9, bh: 1.0, bl: 0.85, head: 1.12, wingL: 1.4, spread: 58, membrane: true, beakL: 0.6, tailL: 0.5 },
};

/** Four legs as children of the body (they follow every body motion). */
function legsQuad(m, S, o) {
  const { bw, bl, legH, legW, bev, k } = o;
  const lx = Math.min(bw / 2 - legW / 2 - (o.inset || 0), bw / 2 - bev - legW / 2 + 0.5);
  const lz = [-bl / 2 + legW / 2 + 0.5 + bev * 0.5, bl / 2 - legW / 2 - 0.5 - bev * 0.5];
  const lp = { mat: S.skinMat, zone: 'limb', axis: 'y', socks: S.look.pattern === 'socks' ? legH * 0.5 : 0.01, socksColor: 'secondary', smooth: S.smooth };
  for (const [fb, z] of [['f', lz[0]], ['b', lz[1]]])
    m.pair((s, sx) => {
      const n = `leg_${fb}${s}`;
      m.bone(n, 'body', mirP(sx, [lx, legH, z]));
      const from = [lx - legW / 2, 0, z - legW / 2], size = [legW, legH + 1 + bev, legW];
      if (legW >= 4 && legH >= 4) rbox(m, n, mir(sx, { from, size }).from, size, lp, { bevel: 1, flatBottom: true, uvKey: 'leg' });
      else m.cube(n, mir(sx, { from, size, paint: lp, uvKey: 'leg' }));
      m.cube(n, mir(sx, { from: [lx - legW / 2 - 0.01, 0, z - legW / 2 - 0.2], size: [legW + 0.02, Math.max(0.5, Math.round(k * 0.6)), 0.4], paint: { mat: 'skin', color: 'detail', pattern: false }, faces: ['north'], uvKey: 'paw' }));
      if (o.claws) for (const dx of [-legW / 3, legW / 3]) m.cube(n, mir(sx, { from: [lx + dx - 0.4, 0, z - legW / 2 - 0.8], size: [0.8, 0.8, 1.2], paint: { mat: 'ivory' }, uvKey: 'dclaw' }));
    });
}

/** Head scale from the look + evolution stage (later stages and legends get smaller heads). */
export function headScale(spec) {
  const look = spec.look;
  if (look.headScale) return look.headScale;
  const base = { small: 0.8, normal: 0.92, big: 1.08 }[look.head] || 0.92;
  const st = spec.stage || 1;
  const solo = st === 1 && !(spec.evolves || []).length && spec.rarity !== 'starter';
  const f = solo ? (['legendary', 'mythic', 'very_rare'].includes(spec.rarity) ? 0.88 : 0.94) : st === 1 ? 1.06 : st === 2 ? 0.97 : 0.9;
  return Math.round(base * f * 100) / 100;
}

/**
 * Per-species proportions. Body plans share their base dimensions per build (slim/normal/chunky),
 * which made many creatures the same shape in different colours. Every species now gets its own
 * seeded profile (leg length, body depth/length, head shape, snout, ears, tail, neck), and
 * evolution stages change it on purpose: first stages are compact and round, final forms stand
 * taller and leaner with longer muzzles and necks. look.prop overrides any factor.
 */
export function proportions(spec) {
  const key = spec.key;
  const r = (i) => ((hashStr(key + ':' + i) % 2001) / 1000) - 1;           // -1 .. 1, stable per species
  const P = {
    leg: 1 + 0.16 * r(1), limbW: 1 + 0.12 * r(2), bw: 1 + 0.12 * r(3), bh: 1 + 0.1 * r(4), bl: 1 + 0.12 * r(5),
    hw: 1 + 0.08 * r(6), hh: 1 + 0.08 * r(7), hd: 1 + 0.12 * r(8), arm: 1 + 0.12 * r(9), neck: 1 + 0.25 * r(10),
    snout: 1 + 0.22 * r(11), ear: 1 + 0.22 * r(12), tail: 1 + 0.25 * r(13),
  };
  const st = spec.stage || 1;
  const evolves = (spec.evolves || []).length > 0;
  const mul = (o) => { for (const [k, v] of Object.entries(o)) P[k] *= v; };
  if (st === 1 && evolves) mul({ leg: 0.9, bl: 0.93, bh: 1.04, limbW: 1.04, snout: 0.85, tail: 0.9 });  // compact first stages
  else if (st >= 2 && !evolves) mul({ leg: 1.1, bl: 1.07, bw: 1.04, limbW: 1.06, neck: 1.2, hd: 1.06, snout: 1.15, ear: 1.1, tail: 1.12 }); // final forms
  if (['legendary', 'mythic'].includes(spec.rarity)) mul({ leg: 1.06, neck: 1.1 });
  for (const [k, v] of Object.entries(spec.look.prop || {})) P[k] = v;
  for (const k of Object.keys(P)) P[k] = Math.round(P[k] * 1000) / 1000;
  return P;
}
// which proportion factor scales each plan dimension
const PROP_OF = {
  legH: 'leg', legW: 'limbW', armW: 'limbW', armL: 'arm', foot: 'leg', lift: 'leg',
  bw: 'bw', w: 'bw', tw: 'bw', aw: 'bw', t: 'bw',
  bh: 'bh', h: 'bh', th: 'bh', ah: 'bh',
  bl: 'bl', bd: 'bl', l: 'bl', d: 'bl', td: 'bl', ad: 'bl',
  hw: 'hw', hh: 'hh', hd: 'hd', hs: 'hw', nl: 'neck', neck: 'neck',
};
/** Apply the species' proportion profile to a plan's design dimensions (in place). */
function vary(S, D) {
  const P = S.prop;
  if (!P) return D;
  for (const k of Object.keys(D)) if (PROP_OF[k] && typeof D[k] === 'number') D[k] *= P[PROP_OF[k]];
  return D;
}

/** Default snout per plan / mouth unless the look names one. */
function snoutKind(S) {
  const L = S.look;
  if (L.snout) return L.snout === 'none' ? null : L.snout;
  if (['beak', 'mandibles'].includes(L.mouth) || ['visor', 'compound'].includes(L.eyes)) return null;
  if (S.plan === 'quad') {
    // floppy-eared grazers (calves, bison, yaks, boars) get a broad flat muzzle instead of a dog's snout
    if (L.ears === 'floppy' && L.mouth !== 'fang') return 'flat';
    return ['fang', 'tusks'].includes(L.mouth) || S.stage >= 2 ? 'long' : 'short';
  }
  if (S.plan === 'dragon' || S.plan === 'serpent') return 'long';
  if (S.plan === 'biped') return S.mature || ['fang', 'tusks', 'open'].includes(L.mouth) ? 'short' : null;
  if (S.plan === 'ape' || S.plan === 'monkey') return 'flat';
  if (S.plan === 'humanoid') return L.mouth === 'neutral' ? null : 'short';
  return null;
}

export function buildCreature(spec) {
  const look = spec.look;
  const pal = makePalette(look.colors);
  const S = {
    key: spec.key,
    look,
    pal,
    types: spec.types,
    plan: look.plan,
    seed: hashStr(spec.key) % 100000,
    stage: spec.stage || 1,
    evolves: (spec.evolves || []).length > 0,
    // head size: Pokémon-like proportions. Big heads only on first stages; finals get smaller,
    // more imposing heads. Blob/floater bodies ARE the head and keep their own scale (bodyF).
    headF: headScale(spec),
    bodyF: { small: 0.85, normal: 1, big: 1.2 }[look.head] || 1,
    mature: (spec.stage || 1) >= 2 || ['rare', 'very_rare', 'legendary', 'mythic'].includes(spec.rarity) || look.head === 'small',
    build: look.build,
    // small creatures are modelled with more detail and scaled down in game (like vanilla babies)
    Hpx: Math.max(spec.height * 16, Math.min(24, spec.height * 16 * 2.6)),
    skinMat: 'skin',
    smooth: false,
    lidColor: 'primary',
    muzzleColor: 'secondary',
  };
  S.snoutKind = snoutKind(S);
  // hand-built hero models keep their exact proportions
  S.prop = HERO[spec.key] ? null : proportions(spec);
  const t0 = spec.types[0];
  if (look.plan === 'golem' && (t0 === 'terra' || spec.types.includes('terra'))) S.skinMat = 'rock';
  if (look.plan === 'golem' && (t0 === 'metal' || spec.types.includes('metal'))) S.skinMat = 'metal';
  if (['fish', 'serpent', 'floater', 'blob'].includes(look.plan) || ['aqua', 'frost', 'spirit', 'toxic', 'lumen'].includes(t0)) S.smooth = true;
  if (look.pattern === 'mask') S.lidColor = 'detail';
  const m = new Model(spec.key);
  m.bone('root', null, [0, 0, 0]);
  const hero = HERO[spec.key];
  const meta = (hero ? hero(m, S) : PLANS[look.plan](m, S)) || {};
  if (!hero) {
    const mk = dorsalMarking(spec, S);
    if (mk) S.look = { ...S.look, marking: mk };
    buildExtras(m, S);
  }
  meta.plan = look.plan;
  meta.k = S.k;
  const { mn, mx } = m.bounds();
  meta.renderScale = Math.min(1, (spec.height * 16) / S.Hpx);
  meta.width = (Math.max(mx[0] - mn[0], mx[2] - mn[2]) / 16) * meta.renderScale;
  meta.height = ((mx[1] - Math.min(0, mn[1])) / 16) * meta.renderScale;
  meta.bones = m.bones.map((b) => b.name);
  return { model: m, S, meta, pal };
}

// Dorsal markings: every creature without a busy pattern or a back feature gets a motif painted
// down its back, picked from its type (and seed), so models read differently from behind too.
const MARK_BY_TYPE = {
  flame: ['flame'], aqua: ['chevrons', 'dots'], leaf: ['leaf'], volt: ['zigzag'], frost: ['diamonds', 'chevrons'],
  terra: ['diamonds', 'saddle'], gale: ['chevrons'], brawl: ['saddle'], toxic: ['dots'], metal: ['stripe', 'diamonds'],
  shade: ['rune', 'zigzag'], lumen: ['rune', 'diamonds'], spirit: ['rune'], swarm: ['dots', 'chevrons'], wyrm: ['chevrons', 'diamonds'],
  beast: ['saddle', 'stripe', 'chevrons'],
};
const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
function dorsalMarking(spec, S) {
  const L = S.look;
  if (L.marking === 'none') return null;
  if (!L.marking && (['stripes', 'spots', 'bands'].includes(L.pattern) || ['shell', 'mane', 'cloud', 'flame_mane', 'leaves', 'plates', 'spikes', 'crystals'].includes(L.back) || ['blob', 'insect', 'serpent'].includes(S.plan) || (L.extras || []).includes('cape'))) return null;
  const B = S.bodyBox;
  if (!B || B.w < 4) return null;
  const t0 = spec.types[0];
  const opts = MARK_BY_TYPE[t0] || ['stripe'];
  const kind = typeof L.marking === 'string' ? L.marking : opts[S.seed % opts.length];
  const upright = ['biped', 'humanoid', 'ape', 'monkey', 'golem', 'floater'].includes(S.plan);
  // colour: energy types glow in their accent; others use the stronger of detail/secondary vs the fur
  const pal = S.pal, P0 = lum(pal.primary);
  let color = 'accent', amt = 0.8;
  if (L.markingColor) color = L.markingColor;
  else if (!['flame', 'volt', 'lumen', 'spirit', 'shade'].includes(t0)) {
    const dD = Math.abs(lum(pal.detail) - P0), dS = Math.abs(lum(pal.secondary) - P0);
    if (Math.max(dD, dS) > 28) { color = dD > dS * 1.15 ? 'detail' : 'secondary'; amt = color === 'detail' ? 0.72 : 0.9; }
  } else amt = 0.9;
  const hw = B.w / 2;
  if (upright) return { kind, axis: 'y', a0: B.y0, a1: B.y0 + B.h, hw, len: B.h, color, amt };
  return { kind, axis: 'z', a0: B.z0, a1: B.z0 + B.d, hw, len: B.d, color, amt };
}

const PLANS = {
  // ------------------------------------------------------------------------------------------
  // Four-legged: chest + tucked hips, a neck on mature forms, two-part legs (thigh/haunch +
  // shin) and a muzzle with a hinged jaw.
  quad(m, S) {
    const b = S.build, hf = S.headF, L = S.look;
    const legs = L.legs || (b === 'slim' && S.mature ? 'long' : 'normal');
    const legF = legs === 'long' ? 1.25 : legs === 'stubby' ? 0.72 : 1;
    const D = {
      legH: pick(b, 5.5, 4.7, 3.9) * legF, legW: pick(b, 2.1, 2.6, 3.3),
      bw: pick(b, 5, 6, 8), bh: pick(b, 5, 6, 7), bl: pick(b, 10.5, 10.5, 11.5),
      hw: 6.6 * hf, hh: 5.6 * hf, hd: 6 * hf, nl: 2.4 * (L.neck ?? (S.mature ? 1 : 0)),
    }; vary(S, D);
    const NA = 40, sinA = Math.sin((NA * Math.PI) / 180), cosA = Math.cos((NA * Math.PI) / 180);
    const designH = D.legH + D.bh * 0.62 + D.nl * sinA + D.hh * 0.75;
    const k = (S.k = S.Hpx / designH);
    const R = (v) => Math.max(1, Math.round(v * k));
    const legH = R(D.legH), legW = R(D.legW), bw = R(D.bw), bh = R(D.bh), bl = R(D.bl), nl = D.nl > 0 ? R(D.nl) : 0;
    const hw = R(D.hw), hh = R(D.hh), hd = R(D.hd);
    m.bone('body', 'root', [0, legH + bh / 2, 0]);
    const belly = L.pattern === 'plain' || L.pattern === 'split' ? undefined : (p, n, f) => f === 'down' || (f === 'north' && p[1] < legH + bh * 0.72 && Math.abs(p[0]) < bw * 0.36);
    const tp = { mat: S.skinMat, zone: 'body', axis: 'z', belly, splitY: legH + bh * 0.45, grad: { axis: 'z', from: -bl / 2, to: bl / 2 }, period: Math.max(3, Math.round(bl / 3.2)), smooth: S.smooth };
    // chest (front) and hips (rear, narrower with a tucked belly) on mature bodies
    const twoPart = S.mature && bw >= 5 && bl >= 9;
    const cl = twoPart ? Math.round(bl * 0.6) : bl;
    const bev = torso(m, 'body', [-bw / 2, legH, -bl / 2], [bw, bh, cl], tp);
    const hipW = twoPart ? bw - 2 * Math.max(1, Math.round(bw * 0.1)) : bw;
    const tuck = twoPart ? Math.max(1, Math.round(bh * 0.14)) : 0;
    if (twoPart) torso(m, 'body', [-hipW / 2, legH + tuck, -bl / 2 + cl - bev - 1], [hipW, bh - tuck, bl - cl + bev + 1], tp);
    const body = { x0: -bw / 2, w: bw, y0: legH, h: bh, z0: -bl / 2, d: bl, bevel: bev };
    // legs (children of the body)
    const lz = [-bl / 2 + legW / 2 + 0.5 + bev * 0.5, bl / 2 - legW / 2 - 0.5 - bev * 0.5];
    const lp = { mat: S.skinMat, zone: 'limb', axis: 'y', socks: L.pattern === 'socks' ? legH * 0.5 : 0.01, socksColor: 'secondary', smooth: S.smooth };
    for (const [fb, z] of [['f', lz[0]], ['b', lz[1]]]) {
      const w0 = fb === 'b' && twoPart ? hipW : bw;
      const lx = Math.min(w0 / 2 - legW / 2 - (bw >= 8 ? 0.5 : 0), w0 / 2 - bev - legW / 2 + 0.5);
      const top = legH + (fb === 'b' ? tuck : 0);
      m.pair((s, sx) => {
        const n = `leg_${fb}${s}`;
        m.bone(n, 'body', mirP(sx, [lx, top, z]));
        if (legH >= 6 && S.mature) {
          // thigh / upper leg (wider; hind legs get a haunch) + shin bone at the knee
          const kneeY = Math.round(legH * 0.48);
          const tw = legW + (fb === 'b' ? Math.max(1, Math.round(legW * 0.4)) : 0);
          const tz = fb === 'b' ? z - tw / 2 + 0.3 : z - legW / 2;
          const th = top - kneeY + 1 + bev;
          if (tw >= 4) rbox(m, n, mir(sx, { from: [lx - tw / 2, kneeY - 0.5, tz], size: [tw, th + 0.5, tw] }).from, [tw, th + 0.5, tw], lp, { bevel: 1, uvKey: 'thigh' + fb });
          else m.cube(n, mir(sx, { from: [lx - tw / 2, kneeY - 0.5, tz], size: [tw, th + 0.5, tw], paint: lp, uvKey: 'thigh' + fb }));
          const sn = `shin_${fb}${s}`;
          const sw = Math.max(1, legW - (legW >= 3 ? 1 : 0));
          m.bone(sn, n, mirP(sx, [lx, kneeY, z]));
          m.cube(sn, mir(sx, { from: [lx - sw / 2, 0.5, z - sw / 2], size: [sw, kneeY + 0.5, sw], paint: lp, uvKey: 'shin' }));
          // paw: wider pad, toes poke forward
          m.cube(sn, mir(sx, { from: [lx - legW / 2, 0, z - legW / 2 - 0.5], size: [legW, Math.max(1, Math.round(k * 0.8)), legW + 0.5], paint: { ...lp, socks: undefined }, uvKey: 'paw' }));
          m.cube(sn, mir(sx, { from: [lx - legW / 2 + 0.01, 0, z - legW / 2 - 0.62], size: [legW - 0.02, Math.max(0.5, Math.round(k * 0.6)), 0.4], paint: { mat: 'skin', color: 'detail', pattern: false }, faces: ['north'], uvKey: 'toes' }));
        } else {
          const from = [lx - legW / 2, 0, z - legW / 2], size = [legW, top + 1 + bev, legW];
          if (legW >= 4 && legH >= 4) rbox(m, n, mir(sx, { from, size }).from, size, lp, { bevel: 1, flatBottom: true, uvKey: 'leg' });
          else m.cube(n, mir(sx, { from, size, paint: lp, uvKey: 'leg' }));
          m.cube(n, mir(sx, { from: [lx - legW / 2 - 0.01, 0, z - legW / 2 - 0.2], size: [legW + 0.02, Math.max(0.5, Math.round(k * 0.6)), 0.4], paint: { mat: 'skin', color: 'detail', pattern: false }, faces: ['north'], uvKey: 'toes' }));
        }
      });
    }
    // neck + head
    let parent = 'body', hy0, hz0;
    if (nl > 0) {
      const nw = Math.max(2, Math.round(Math.min(bw, hw) * 0.62));
      const npz = -bl / 2 + nw * 0.5 + bev, npy = legH + bh - nw * 0.55 - bev * 0.5;
      m.bone('neck', 'body', [0, npy, npz], [-NA, 0, 0]);
      const np = { mat: S.skinMat, zone: 'body', axis: 'z', belly: (p, n, f) => f === 'down', smooth: S.smooth };
      if (nw >= 5) rbox(m, 'neck', [-nw / 2, npy - nw / 2, npz - nl], [nw, nw, nl + nw * 0.5], np, { bevel: 1 }); else m.cube('neck', { from: [-nw / 2, npy - nw / 2, npz - nl], size: [nw, nw, nl + nw * 0.5], paint: np });
      parent = 'neck'; hy0 = npy; hz0 = npz - nl;
    }
    if (parent === 'neck') {
      const y0 = hy0 - hh * 0.38, z0 = hz0 - hd * 0.62;
      buildHead(m, S, { parent: 'neck', pivot: [0, hy0, hz0], w: hw, h: hh, d: hd, y0, z0, snout: !!S.snoutKind, snoutKind: S.snoutKind });
      m.byName.get('head').rotation = [NA, 0, 0];
    } else {
      const y0 = legH + bh * 0.5;
      const z0 = -bl / 2 - hd * 0.62 + bev;
      buildHead(m, S, { parent: 'body', pivot: [0, y0 + hh * 0.3, z0 + hd * 0.8], w: hw, h: hh, d: hd, y0, z0, snout: !!S.snoutKind, snoutKind: S.snoutKind });
    }
    buildTail(m, S, 'body', [0, legH + bh * 0.7, bl / 2 - 0.5 - bev], R(1.8), R(7), 30);
    buildBack(m, S, 'body', body);
    return { seatY: legH + bh, bodyLen: bl, legH, stride: legH, kind: 'quad' };
  },

  // ------------------------------------------------------------------------------------------
  // Upright two-legged: chest + waist, thigh/shin legs (digitigrade option), elbowed arms.
  biped(m, S) {
    const b = S.build, hf = S.headF, L = S.look;
    const hum = S.plan === 'humanoid';
    // monkey: a crouched, knees-forward stance, slim chest, long arms that hang to the knees,
    // a big round head and a long tail that curls up behind like a question mark
    const mk = S.plan === 'monkey';
    const torsoK = L.torso || (hum ? 'vshape' : mk ? 'normal' : b === 'chunky' ? 'barrel' : S.types.includes('brawl') ? 'vshape' : 'normal');
    const legs = L.legs || (hum || mk ? 'digi' : 'normal');
    const D = {
      legH: pick(b, 5, 4.2, 3.6) * (legs === 'long' || legs === 'digi' ? 1.3 : legs === 'stubby' ? 0.7 : 1) * (hum ? 1.25 : 1),
      legW: pick(b, 2.4, 3, 3.6) * (mk ? 0.85 : 1),
      bw: pick(b, 6, 7, 9) * (mk ? 0.9 : 1), bh: pick(b, 7, 7, 8) * (hum ? 1.15 : 1), bd: pick(b, 4, 5, 6) * (mk ? 0.92 : 1),
      armW: pick(b, 2, 2.4, 3) * (mk ? 0.85 : 1), armL: pick(b, 5.5, 6, 6.5) * (hum ? 1.2 : mk ? 1.5 : 1),
      hw: (mk ? 7 : 6.4) * hf, hh: (mk ? 6.5 : 6.2) * hf, hd: (mk ? 6.2 : 6) * hf, neck: S.mature ? 1 : 0.4,
    }; vary(S, D);
    const designH = D.legH + D.bh + D.neck + D.hh - 0.5;
    const k = (S.k = S.Hpx / designH);
    const R = (v) => Math.max(1, Math.round(v * k));
    const legH = R(D.legH), legW = R(D.legW), bw = R(D.bw), bh = R(D.bh), bd = R(D.bd);
    const hw = R(D.hw), hh = R(D.hh), hd = R(D.hd), neck = Math.round(D.neck * k);
    m.bone('body', 'root', [0, legH, 0]);
    const belly = L.pattern === 'plain' || L.pattern === 'split' ? undefined : (p, n, f) => f === 'north' && Math.abs(p[0]) < bw * 0.3 && p[1] < legH + bh * 0.85;
    const tp = { mat: S.skinMat, zone: 'body', axis: 'y', belly, splitY: legH + bh * 0.5, grad: { axis: 'y', from: legH, to: legH + bh }, period: Math.max(3, Math.round(bh / 2.6)), smooth: S.smooth };
    // waist/hips (lower) + chest (upper). vshape: broad chest, narrow waist; barrel: one big trunk.
    const two = torsoK !== 'barrel' && bh >= 7;
    const wh = two ? Math.round(bh * 0.45) : bh;
    const ww = two ? (torsoK === 'vshape' ? bw - 2 * Math.max(1, Math.round(bw * 0.15)) : torsoK === 'pear' ? bw + 2 : bw - 2 * Math.max(1, Math.round(bw * 0.08))) : bw;
    const cw = two && torsoK === 'vshape' ? bw + 2 * Math.max(1, Math.round(bw * 0.08)) : bw;
    const bev = torso(m, 'body', [-ww / 2, legH, -bd / 2 + (two ? 0.25 : 0)], [ww, wh + (two ? 1 : 0), bd - (two ? 0.5 : 0)], tp);
    if (two) torso(m, 'body', [-cw / 2, legH + wh, -bd / 2], [cw, bh - wh, bd], tp);
    const body = { x0: -cw / 2, w: cw, y0: legH, h: bh, z0: -bd / 2, d: bd, bevel: bev };
    // legs: thigh -> shin -> foot
    const lx = Math.min(ww / 2 - legW / 2 - 0.3, ww / 2 - bev - legW / 2 + 0.5);
    const digi = legs === 'digi';
    m.pair((s, sx) => {
      const n = `leg_${s}`;
      const lp = { mat: S.skinMat, zone: 'limb', axis: 'y', socks: L.pattern === 'socks' ? legH * 0.6 : undefined, smooth: S.smooth };
      m.bone(n, 'body', mirP(sx, [lx, legH, 0]), digi ? [-22, 0, 0] : [0, 0, 0]);
      const kneeY = Math.round(legH * (digi ? 0.5 : 0.45));
      const tw = legW + (legW >= 3 ? 1 : 0);
      if (legH >= 5) {
        // the knee sits a bit lower when the thigh is tilted forward (digitigrade)
        const thH = legH - kneeY + 1 + bev;
        if (tw >= 4) rbox(m, n, mir(sx, { from: [lx - tw / 2, kneeY - 0.5, -tw / 2], size: [tw, thH + 0.5, tw] }).from, [tw, thH + 0.5, tw], lp, { bevel: 1, uvKey: 'thigh' });
        else m.cube(n, mir(sx, { from: [lx - tw / 2, kneeY - 0.5, -tw / 2], size: [tw, thH + 0.5, tw], paint: lp, uvKey: 'thigh' }));
        const sn = `shin_${s}`;
        m.bone(sn, n, mirP(sx, [lx, kneeY, 0]), digi ? [44, 0, 0] : [0, 0, 0]);
        const sw = Math.max(1, legW - (legW >= 4 ? 1 : 0));
        m.cube(sn, mir(sx, { from: [lx - sw / 2, 0.5, -sw / 2], size: [sw, kneeY + 0.5, sw], paint: lp, uvKey: 'shin' }));
        const fb = digi ? `foot_${s}` : sn;
        if (digi) m.bone(fb, sn, mirP(sx, [lx, 1, 0]), [-22, 0, 0]);
        m.cube(fb, mir(sx, { from: [lx - legW / 2 - 0.3, 0, -legW / 2 - R(1.1)], size: [legW + 0.6, Math.max(1, R(0.9)), legW + R(1.1)], paint: { mat: 'skin', color: L.feet || 'detail', pattern: false }, uvKey: 'foot' }));
        if (L.arms === 'claws' || hum) for (const dx of [-legW / 3, legW / 3]) m.cube(fb, mir(sx, { from: [lx + dx - 0.35, 0, -legW / 2 - R(1.1) - 0.6], size: [0.7, 0.7, 0.8], paint: { mat: 'ivory' }, uvKey: 'fclaw' }));
      } else {
        if (legW >= 4 && legH >= 4) rbox(m, n, mir(sx, { from: [lx - legW / 2, 0, -legW / 2], size: [legW, legH + 1 + bev, legW] }).from, [legW, legH + 1 + bev, legW], lp, { bevel: 1, flatBottom: true, uvKey: 'leg' });
        else m.cube(n, mir(sx, { from: [lx - legW / 2, 0, -legW / 2], size: [legW, legH + 1 + bev, legW], paint: lp, uvKey: 'leg' }));
        m.cube(n, mir(sx, { from: [lx - legW / 2 - 0.3, 0, -legW / 2 - R(1)], size: [legW + 0.6, Math.max(1, R(0.9)), legW + R(1)], paint: { mat: 'skin', color: L.feet || 'detail', pattern: false }, uvKey: 'foot' }));
      }
    });
    if (mk) buildArms(m, S, 'body', body, { armW: R(D.armW), armL: R(D.armL), splay: 9, restX: -6, elbow: true, elbowBend: -16, fist: R(D.armW * (L.arms === 'big' ? 1.6 : 1.3)), fistColor: L.fists || L.faceColor || 'secondary', knuckleColor: L.knuckles || 'detail' });
    else buildArms(m, S, 'body', body, { armW: R(D.armW), armL: R(D.armL), splay: 8, elbow: S.mature || hum, fist: L.arms === 'big' ? R(D.armW * 1.5) : 0 });
    // short neck (inside the chest top) + head
    const y0 = legH + bh - 0.5 + Math.max(0, neck - 1);
    const z0 = -hd / 2 - 0.4 - (S.snoutKind ? 0.5 : 0);
    if (neck >= 2) {
      const nw = Math.max(2, Math.round(hw * 0.5));
      m.cube('body', { from: [-nw / 2, legH + bh - 1.5, -nw / 2], size: [nw, neck + 1.5, nw], paint: { mat: S.skinMat, zone: 'body', smooth: S.smooth }, uvKey: 'neck' });
    }
    buildHead(m, S, { parent: 'body', pivot: [0, y0, z0 + hd / 2], w: hw, h: hh, d: hd, y0, z0, snout: !!S.snoutKind, snoutKind: S.snoutKind });
    if (mk) buildTail(m, S, 'body', [0, legH + bh * 0.16, bd / 2 - 0.5 - bev], R(1.5), R(11), -24);
    else buildTail(m, S, 'body', [0, legH + bh * 0.22, bd / 2 - 0.5 - bev], R(1.8), R(hum ? 9 : 6), hum ? 12 : 5);
    buildBack(m, S, 'body', body);
    return { seatY: legH + bh, legH, stride: legH, kind: 'biped' };
  },

  humanoid(m, S) {
    return PLANS.biped(m, S);
  },

  monkey(m, S) {
    return PLANS.biped(m, S);
  },

  // ------------------------------------------------------------------------------------------
  // Great-ape posture: huge shoulders and arms that reach the ground (knuckle stance), short
  // thick legs, the head set low in front of the shoulders, chest pitched forward.
  ape(m, S) {
    const b = S.build, hf = S.headF, L = S.look;
    const P = 16; // forward pitch of the torso (degrees)
    const D = {
      legH: pick(b, 4, 3.5, 3.2), legW: pick(b, 3, 3.4, 4),
      bw: pick(b, 9, 10, 12), bh: pick(b, 8, 8.5, 9), bd: pick(b, 6, 6.5, 7.5),
      armW: pick(b, 3, 3.4, 4.2), hw: 6.8 * hf, hh: 6.4 * hf, hd: 6.2 * hf,
    }; vary(S, D);
    const designH = D.legH + D.bh * 0.96 + D.hh * 0.55;
    const k = (S.k = S.Hpx / designH);
    const R = (v) => Math.max(1, Math.round(v * k));
    const legH = R(D.legH), legW = R(D.legW), bw = R(D.bw), bh = R(D.bh), bd = R(D.bd), aw = R(D.armW);
    const hw = R(D.hw), hh = R(D.hh), hd = R(D.hd);
    m.bone('body', 'root', [0, legH, 0], [P, 0, 0]);
    const belly = L.pattern === 'plain' ? undefined : (p, n, f) => f === 'north' && Math.abs(p[0]) < bw * 0.28 && p[1] < legH + bh * 0.8;
    const tp = { mat: S.skinMat, zone: 'body', axis: 'y', belly, splitY: legH + bh * 0.5, grad: { axis: 'y', from: legH, to: legH + bh }, period: Math.max(3, Math.round(bh / 2.6)), smooth: S.smooth };
    const ww = bw - 2 * Math.max(1, Math.round(bw * 0.14)), wh = Math.round(bh * 0.42);
    const bev = torso(m, 'body', [-ww / 2, legH, -bd / 2 + 0.5], [ww, wh + 1, bd - 1], tp);
    torso(m, 'body', [-bw / 2, legH + wh, -bd / 2], [bw, bh - wh, bd], tp);
    // shoulder humps
    const sh = Math.max(2, Math.round(bw * 0.17));
    m.pair((s, sx) => rbox(m, 'body', mir(sx, { from: [bw / 2 - sh - 0.5, legH + bh - 1, -sh / 2 + 0.5], size: [sh, Math.max(1, Math.round(sh * 0.4)) + 1, sh] }).from, [sh, Math.max(1, Math.round(sh * 0.4)) + 1, sh], tp, { bevel: sh >= 5 ? 1 : 0, uvKey: 'hump' }));
    const body = { x0: -bw / 2, w: bw, y0: legH, h: bh, z0: -bd / 2, d: bd, bevel: bev };
    // chest plates (pecs) in the belly colour, and a crest of fur tufts sweeping back off the
    // shoulders and down the spine, so the ape has a real silhouette from the side and behind
    const pw = Math.max(2, Math.round(bw * 0.3)), ph = Math.max(2, Math.round(bh * 0.24));
    const pecP = { mat: S.skinMat, zone: 'body', color: L.pattern === 'plain' ? 'primary' : 'secondary', pattern: false, smooth: S.smooth };
    m.pair((s, sx) => rbox(m, 'body', mir(sx, { from: [0.4, legH + bh - ph - Math.max(1, bev) - 0.5, -bd / 2 - 0.7], size: [pw, ph, 1.2] }).from, [pw, ph, 1.2], pecP, { bevel: 0, uvKey: 'pec' }));
    const ft = Math.max(1, Math.round(k * 1.2)), fl = Math.max(2, Math.round(k * 2.4));
    const furP = { mat: S.skinMat, zone: 'tail', color: L.furColor || 'primary', pattern: false, smooth: S.smooth, tip: { axis: 'z', from: bd / 2, to: bd / 2 + fl + 1, color: L.furTip || 'secondary', start: 0.6 } };
    for (const [fy, fx, ang] of [[0.96, 0, -34], [0.9, 0.26, -40], [0.74, 0.13, -46], [0.54, 0, -52]]) {
      const y = legH + bh * fy, xs = fx ? [fx * bw, -fx * bw] : [0];
      for (const x of xs) m.cube('body', { from: [x - ft, y - ft * 0.35, bd / 2 - 0.8], size: [2 * ft, Math.max(1, ft * 0.7), fl + 0.8], rot: [ang, 0, 0], pivot: [x, y, bd / 2 - 0.4], paint: furP, uvKey: 'apefur' });
    }
    // legs: short and thick, counter-rotated so they stand straight
    const lx = Math.min(ww / 2 - legW / 2, ww / 2 - bev - legW / 2 + 0.5);
    m.pair((s, sx) => {
      const n = `leg_${s}`;
      m.bone(n, 'body', mirP(sx, [lx, legH, 0]), [-P, 0, 0]);
      const lp = { mat: S.skinMat, zone: 'limb', axis: 'y', smooth: S.smooth };
      const size = [legW, legH + 1 + bev, legW];
      if (legW >= 4) rbox(m, n, mir(sx, { from: [lx - legW / 2, 0, -legW / 2], size }).from, size, lp, { bevel: 1, flatBottom: true, uvKey: 'leg' });
      else m.cube(n, mir(sx, { from: [lx - legW / 2, 0, -legW / 2], size, paint: lp, uvKey: 'leg' }));
      m.cube(n, mir(sx, { from: [lx - legW / 2 - 0.3, 0, -legW / 2 - R(1)], size: [legW + 0.6, Math.max(1, R(0.9)), legW + R(1)], paint: { mat: 'skin', color: L.feet || 'detail', pattern: false }, uvKey: 'foot' }));
    });
    // long arms reaching the ground in front of the body (knuckle stance)
    const shoulderY = legH + bh - Math.max(bev, aw * 0.5);
    const fist = Math.round(aw * 1.45);
    // shoulder height after the pitch, minus the fist: the knuckles rest on the ground
    const reach = Math.max(4, Math.round((legH + (shoulderY - legH) * Math.cos((P * Math.PI) / 180)) / Math.cos((8 * Math.PI) / 180) - fist * 0.75 + 0.5));
    buildArms(m, S, 'body', body, { armW: aw, armL: reach, splay: 6, restX: -P - 8, elbow: true, elbowBend: 0, inset: -0.4, fist, fistColor: L.fists || 'primary', knuckleColor: L.knuckles || 'detail', forearmW: aw + (aw >= 3 ? 1 : 0) });
    // elbow fur: shaggy tufts hanging off the back of each forearm
    const A = S.arm;
    if (A && A.elbow) m.pair((s, sx) => {
      const fb = `forearm_${s}`, ey = A.py - A.ua, x = A.px, z = A.pz + A.aw / 2;
      m.cube(fb, mir(sx, { from: [x - ft / 2 - 0.3, ey - fl - 0.5, z - 0.6], size: [ft + 0.6, fl + 0.5, ft], rot: [-28, 0, 0], pivot: [x, ey, z], paint: furP, uvKey: 'elbowfur' }));
    });
    // head forward of the shoulders (not sunk between them), counter-rotated to look ahead
    const y0 = legH + bh - hh * 0.1, z0 = -bd / 2 - hd * 0.62;
    buildHead(m, S, { parent: 'body', pivot: [0, y0 + hh * 0.3, z0 + hd * 0.7], w: hw, h: hh, d: hd, y0, z0, snout: !!S.snoutKind, snoutKind: S.snoutKind });
    m.byName.get('head').rotation = [-P, 0, 0];
    buildTail(m, S, 'body', [0, legH + bh * 0.25, bd / 2 - 0.5 - bev], R(1.8), R(6), -10);
    buildBack(m, S, 'body', body);
    return { seatY: legH + bh, legH, stride: legH, kind: 'biped' };
  },

  // ------------------------------------------------------------------------------------------
  bird(m, S) {
    // Birds come in clearly different body types (look.form): round songbirds, upright raptors with
    // hooked beaks and talons, owls, long-legged cranes, S-necked swans, wide-winged gulls, hunched
    // vultures, penguins and bat-winged night fliers - instead of one shared template.
    const b = S.build, hf = S.headF;
    const K = BIRD_FORMS[S.look.form] || BIRD_FORMS.songbird;
    const D = { legH: pick(b, 3.6, 3, 2.4) * K.legH, bw: pick(b, 5, 6, 7) * K.bw, bh: pick(b, 5, 6, 6.5) * K.bh, bl: pick(b, 8, 8, 8.5) * K.bl, hs: 5.4 * hf * K.head, neck: 5.4 * (K.neck || 0) }; vary(S, D);
    const designH = D.legH + D.bh * (K.upright ? 1.2 : 0.6) + D.hs * (K.upright ? 0.75 : 1) + D.neck * 0.8;
    const k = (S.k = S.Hpx / designH);
    const R = (v) => Math.max(1, Math.round(v * k));
    const legH = R(D.legH), bw = R(D.bw), hs = R(D.hs), neckL = K.neck ? R(D.neck) : 0;
    // upright birds (owls, penguins) stand tall: a high, short body instead of a tipped-over one
    const bh = K.upright ? R(D.bh * 1.35) : R(D.bh), bl = K.upright ? R(D.bl * 0.62) : R(D.bl);
    const tilt = K.tilt;
    m.bone('body', 'root', [0, legH + bh / 2, 0], [tilt, 0, 0]);
    const belly = S.look.pattern === 'plain' && !K.whiteBelly ? undefined : (p, n, f) => f === 'down' || (f === 'north' && Math.abs(p[0]) < bw * (K.whiteBelly ? 0.48 : 0.4));
    const bev = torso(m, 'body', [-bw / 2, legH, -bl / 2], [bw, bh, bl], { mat: S.skinMat, zone: 'body', axis: 'z', belly, splitY: legH + bh * 0.45, grad: { axis: 'z', from: -bl / 2, to: bl / 2 }, smooth: S.smooth || K.smooth });
    const body = { x0: -bw / 2, w: bw, y0: legH, h: bh, z0: -bl / 2, d: bl, bevel: bev };
    // where a point fixed to the body ends up once the body is tilted (rotation about x through its pivot)
    const a = (tilt * Math.PI) / 180, by0 = legH + bh / 2;
    const tiltDy = (y, z) => { const vy = y - by0; return vy * Math.cos(a) + z * Math.sin(a) - vy; };
    // legs: counter-rotated to stand upright and lengthened/shortened so the feet meet the ground
    const lw = Math.max(1, Math.round(k * 0.55 * (K.talons ? 1.5 : 1)));
    m.pair((s, sx) => {
      const n = `leg_${s}`;
      const x = Math.min(bw * 0.22, bw / 2 - bev - 1);
      const pz = 0.5;
      const dy = tiltDy(legH + 0.5, pz);
      m.bone(n, 'body', mirP(sx, [x, legH + 0.5, pz]), [-tilt, 0, 0]);
      const foot = -dy;
      const legPaint = { mat: 'skin', color: 'accent', pattern: false };
      m.cube(n, mir(sx, { from: [x - lw / 2, foot, pz - lw / 2], size: [lw, legH + 1.5 + bev - foot, lw], paint: legPaint, uvKey: 'bleg' }));
      const fh = Math.max(0.6, Math.round(k * 0.6));
      if (K.feetBig) m.cube(n, mir(sx, { from: [x - lw / 2 - 1, foot, pz - 3], size: [lw + 2, fh, 4], paint: legPaint, uvKey: 'bfoot' }));
      else m.cube(n, mir(sx, { from: [x - lw / 2 - 0.5, foot, pz - 1.5], size: [lw + 1, fh, 3], paint: legPaint, uvKey: 'bfoot' }));
      if (K.talons) {
        // three forward claws and a hind claw
        for (const dx of [-lw / 2 - 0.3, lw / 2 - 0.5]) m.cube(n, mir(sx, { from: [x + dx, foot, pz - 2.4], size: [0.8, 0.8, 1], paint: { mat: 'ivory' }, uvKey: 'talon' }));
        m.cube(n, mir(sx, { from: [x - 0.4, foot, pz - 2.6], size: [0.8, 0.8, 1.2], paint: { mat: 'ivory' }, uvKey: 'talon' }));
        m.cube(n, mir(sx, { from: [x - 0.4, foot, pz + lw / 2], size: [0.8, 0.8, 1], paint: { mat: 'ivory' }, uvKey: 'talon' }));
      }
    });
    // wings
    const top = legH + bh;
    const isMem = K.membrane || S.types.includes('wyrm');
    const paint = isMem ? { mat: 'membrane', color: 'secondary' } : { mat: 'feather', color: 'primary', tipColor: 'accent', glow: S.look.glow === 'back' ? 0.4 : 0 };
    if (K.flipper) {
      const fl = Math.max(2, Math.round(bh * 0.7));
      m.pair((s, sx) => {
        const n = `wing_${s}`, px = bw / 2 - 0.3;
        m.bone(n, 'body', mirP(sx, [px, top - bev - 1, -bl / 2 + R(2)]), [0, 0, -sx * 12]);
        m.cube(n, mir(sx, { from: [px - 0.2, top - bev - 1 - fl, -bl / 2 + R(1)], size: [1, fl, Math.max(2, R(2.6))], paint: { mat: 'skin', color: 'primary', pattern: false }, uvKey: 'flipper' }));
        const n2 = `wing2_${s}`;
        m.bone(n2, n, mirP(sx, [px + 0.3, top - bev - 1 - fl, -bl / 2 + R(1)]));
      });
    } else {
      const wh = Math.max(2, bh - 1), wl = Math.round((bl + R(1.5)) * K.wingL), wz = -bl / 2 + R(1);
      m.pair((s, sx) => {
        const n = `wing_${s}`;
        const px = bw / 2 - 0.3;
        // half-open wings rest raised away from the body (the fly animation allows for it)
        m.bone(n, 'body', mirP(sx, [px, top - 0.5 - bev, wz]), [0, 0, -sx * (K.spread || 0)]);
        m.cube(n, mir(sx, { from: [px - 0.4, top - 0.5 - bev - wh, wz], size: [1.4, wh, wl], paint, uvKey: 'wing1' }));
        if (K.wingL >= 1.2 && !isMem) {
          // layered primary feathers along the trailing edge
          m.cube(n, mir(sx, { from: [px - 0.2, top - 0.5 - bev - wh - R(0.8), wz + R(1)], size: [1, R(0.8), wl - R(1.5)], paint: { mat: 'feather', color: 'accent', pattern: false }, uvKey: 'primaries' }));
        }
        const n2 = `wing2_${s}`;
        m.bone(n2, n, mirP(sx, [px + 0.5, top - 0.5 - bev - wh, wz]), [0, 0, K.spread ? sx * K.spread * 0.5 : 0]);
        m.cube(n2, mir(sx, { from: [px + 0.5, top - 0.5 - bev - wh, wz + 1], size: [1, wh, Math.max(2, wl - R(1.5))], paint: { ...paint, tipColor: 'accent' }, uvKey: 'wing2' }));
      });
    }
    // neck (cranes, swans, vultures) and head; the head is counter-rotated so it always looks ahead
    let headParent = 'body', y0 = legH + bh * (K.upright ? 0.86 : 0.62), z0 = K.upright ? -hs / 2 - 0.5 : -bl / 2 - hs * 0.45 + bev;
    let hp = [0, y0 + 1, z0 + hs * 0.7], headRot = -tilt;
    if (neckL) {
      const nt = Math.max(2, Math.round(hs * 0.42));
      const nz = K.neckFwd ? -bl / 2 + nt / 2 : -bl / 2 + nt / 2 + 0.5;
      const ny = K.neckFwd ? legH + bh * 0.6 : legH + bh - bev - 1;
      const neckPaint = { mat: S.skinMat, zone: 'body', smooth: S.smooth, color: K.bareNeck ? 'secondary' : undefined, pattern: !K.bareNeck };
      if (K.sneck) {
        // S-curve: a lower section leaning forward, an upper one curving back under the head
        const l1 = Math.round(neckL * 0.55), l2 = neckL - l1;
        m.bone('neck', 'body', [0, ny, nz], [-tilt + 22, 0, 0]);
        m.cube('neck', { from: [-nt / 2, ny, nz - nt / 2], size: [nt, l1 + 1, nt], paint: neckPaint, uvKey: 'neck1' });
        m.bone('neck2', 'neck', [0, ny + l1, nz], [-34, 0, 0]);
        m.cube('neck2', { from: [-nt / 2, ny + l1, nz - nt / 2], size: [nt, l2 + 1, nt], paint: neckPaint, uvKey: 'neck2' });
        headParent = 'neck2'; headRot = 12;
        y0 = ny + neckL - Math.round(hs * 0.35); z0 = nz - hs * 0.55;
      } else {
        const lean = K.neckFwd ? 38 : 10;
        m.bone('neck', 'body', [0, ny, nz], [-tilt + lean, 0, 0]);
        m.cube('neck', { from: [-nt / 2, ny, nz - nt / 2], size: [nt, neckL + 1, nt], paint: neckPaint, uvKey: 'neck1' });
        headParent = 'neck'; headRot = -lean;
        y0 = ny + neckL - Math.round(hs * 0.3); z0 = nz - hs * 0.55;
        if (K.ruff) m.cube('neck', { from: [-nt / 2 - 1.2, ny - 0.5, nz - nt / 2 - 1.2], size: [nt + 2.4, Math.max(1.5, R(1.4)), nt + 2.4], paint: { mat: 'fur', color: 'secondary', pattern: false }, uvKey: 'ruff' });
      }
      hp = [0, y0 + 1, z0 + hs * 0.7];
    }
    S.beak = { len: K.beakL || 1, wid: K.beakW || 1, hook: !!K.hook };
    buildHead(m, S, { parent: headParent, pivot: hp, w: hs, h: hs, d: hs, y0, z0, snout: false });
    m.byName.get('head').rotation = [headRot, 0, 0];
    if (K.brow) {
      // a heavy brow ridge gives raptors their fierce look
      const hb = S.headBox;
      // it rests on top of the eyes (overlapping only their lash line), never across them
      const browH = Math.max(0.8, R(0.7));
      const browY = S.eyeTop !== undefined ? Math.min(y0 + hs - browH, Math.max(y0 + Math.round(hs * 0.66), S.eyeTop - 0.4)) : y0 + Math.round(hs * 0.66);
      m.cube('head', { from: [-hs / 2 + 0.3, browY, z0 - 0.7], size: [hs - 0.6, browH, 1.4], paint: { mat: S.skinMat, color: 'detail', pattern: false }, uvKey: 'brow' });
      void hb;
    }
    if (S.look.tail !== 'none') buildTail(m, S, 'body', [0, legH + bh * 0.6, bl / 2 - 0.5 - bev], R(1.6 * (K.tailW || 1)), R(6 * (K.tailL || 1)), K.tailLift ?? 5);
    if (!['wings_small', 'wings_big'].includes(S.look.back)) buildBack(m, S, 'body', body);
    return { seatY: top, legH, stride: legH, kind: 'bird', flier: !K.flipper };
  },

  // ------------------------------------------------------------------------------------------
  serpent(m, S) {
    const b = S.build, hf = S.headF;
    const D = { t: pick(b, 3.5, 4.5, 5.5), seg: 5, n: 5, hw: 6.5 * hf, hh: 5.5 * hf, hd: 6.5 * hf }; vary(S, D);
    const designH = D.t * 1.1 + D.hh + 1;
    const k = (S.k = S.Hpx / designH);
    const R = (v) => Math.max(1, Math.round(v * k));
    const t = R(D.t), seg = R(D.seg), hw = R(D.hw), hh = R(D.hh), hd = R(D.hd);
    // first segment (neck) rises toward the head
    m.bone('body', 'root', [0, t / 2, 0]);
    const belly = (p, n, f) => f === 'down' || (S.look.pattern !== 'plain' && p[1] < t * 0.3);
    let parent = 'body';
    let z = 0, th = t;
    for (let i = 1; i <= D.n; i++) {
      const name = i === 1 ? 'seg1' : `seg${i}`;
      const curve = [0, 0, 24, -36, 32, -22][i] || 0;
      m.bone(name, parent, [0, t / 2, z], [0, curve, 0]);
      const sp = { mat: S.skinMat, zone: 'body', axis: 'z', belly, period: Math.max(3, seg * 0.8), smooth: S.smooth, splitY: t * 0.45, grad: { axis: 'z', from: 0, to: seg * D.n } };
      rbox(m, name, [-th / 2, (t - th) / 2, z - 0.5 - (th >= 5 ? 0.5 : 0)], [th, th, seg + 0.5 + (th >= 5 ? 1 : 0)], sp, { bevel: th >= 5 && seg >= 4 ? 1 : 0 });
      parent = name;
      z += seg;
      if (i >= 3) th = Math.max(1, Math.round(th * 0.82));
    }
    // neck
    const nl = R(4);
    m.bone('neck', 'body', [0, t / 2, 0.5], [-35, 0, 0]);
    rbox(m, 'neck', [-t / 2 + 0.25, 0.25, 0.5 - nl - 0.5], [t - 0.5, t - 0.5, nl + 1.5], { mat: S.skinMat, zone: 'body', axis: 'z', belly, smooth: S.smooth }, { bevel: t >= 6 ? 1 : 0 });
    // the head pivot sits at the neck's end in the neck's own (unrotated) frame
    const ny = t / 2, nz = 0.5 - nl + 0.5;
    const y0 = ny - hh * 0.4, z0 = nz - hd * 0.72;
    buildHead(m, S, { parent: 'neck', pivot: [0, ny, nz], w: hw, h: hh, d: hd, y0, z0, snout: !!S.snoutKind, snoutKind: S.snoutKind, snoutLen: 0.36 });
    // un-rotate the head so it looks forward: apply compensating rotation on head bone
    m.byName.get('head').rotation = [35, 0, 0];
    if (S.look.tail !== 'none') buildTail(m, S, parent, [0, t / 2, z], Math.max(1, th), R(4), 0);
    const bodyBox = { x0: -t / 2, w: t, y0: 0, h: t, z0: 0, d: seg * 3 };
    buildBack(m, S, 'seg2', bodyBox);
    return { seatY: t, legH: 0, stride: seg, kind: 'serpent', segs: D.n };
  },

  // ------------------------------------------------------------------------------------------
  fish(m, S) {
    const b = S.build, hf = S.headF;
    const D = { w: pick(b, 3.5, 4.5, 6), h: pick(b, 5, 6, 7), l: pick(b, 10, 9, 9) }; vary(S, D);
    const designH = D.h + 2;
    const k = (S.k = S.Hpx / designH);
    const R = (v) => Math.max(1, Math.round(v * k));
    const w = R(D.w), h = R(D.h), l = R(D.l);
    const y0 = R(1);
    const hl = Math.max(2, Math.round(l * 0.38));
    m.bone('body', 'root', [0, y0 + h / 2, 0]);
    const belly = S.look.pattern === 'plain' ? undefined : (p, n, f) => f === 'down' || p[1] < y0 + h * 0.32;
    const zb = -l / 2 + hl;
    const bev = torso(m, 'body', [-w / 2, y0, zb - 0.5], [w, h, l - hl + 0.5], { mat: S.skinMat, zone: 'body', axis: 'z', belly, smooth: true, splitY: y0 + h * 0.45, grad: { axis: 'z', from: -l / 2, to: l / 2 }, period: Math.max(3, Math.round(l / 3)) });
    // head = front block, slightly smaller
    const hw = Math.max(2, w - (w > 4 ? 1 : 0)), hh = Math.max(3, h - 1);
    buildHead(m, S, { parent: 'body', pivot: [0, y0 + h / 2, zb], w: Math.round(hw * Math.max(1, hf * 0.9)), h: Math.round(hh * Math.max(1, hf * 0.9)), d: hl + 0.5, y0: y0 + (h - Math.round(hh * Math.max(1, hf * 0.9))) / 2, z0: -l / 2, snout: false });
    // tapered rear section + tail fin
    const pl = Math.max(2, Math.round(l * 0.28)), pw = Math.max(1, w - 2), ph = Math.max(2, Math.round(h * 0.55));
    m.bone('body2', 'body', [0, y0 + h / 2, l / 2], [0, 0, 0]);
    m.cube('body2', { from: [-pw / 2, y0 + (h - ph) / 2, l / 2 - 0.5 - bev], size: [pw, ph, pl + 0.5 + bev], paint: { mat: S.skinMat, zone: 'body', axis: 'z', belly, smooth: true, splitY: y0 + h * 0.45 } });
    m.bone('tail', 'body2', [0, y0 + h / 2, l / 2 + pl], [0, 0, 0]);
    const tf = R(4.5);
    const tz = l / 2 + pl;
    m.cube('tail', { from: [-0.5, y0 + h / 2 - tf / 2, tz - 0.5], size: [1, tf, R(2)], paint: { mat: 'fin', color: 'accent', glow: S.look.glow === 'tail' ? 0.6 : 0 } });
    m.cube('tail', { from: [-0.5, y0 + h / 2 - tf * 0.85, tz + R(1.5)], size: [1, tf * 1.7, R(1.5)], paint: { mat: 'fin', color: 'accent', glow: S.look.glow === 'tail' ? 0.6 : 0 } });
    // pectoral fins
    m.pair((s, sx) => {
      const n = `fin_${s}`;
      const fx = w / 2 - 0.5;
      m.bone(n, 'body', mirP(sx, [fx, y0 + h * 0.35, zb + 0.5]), [0, sx * -30, sx * -35]);
      m.cube(n, mir(sx, { from: [fx - 0.3, y0 + h * 0.35 - 0.3, zb], size: [R(3) + 0.3, 0.6, R(2.5)], paint: { mat: 'fin', color: 'accent' }, uvKey: 'pfin' }));
    });
    // dorsal fin (unless back feature replaces it)
    const body = { x0: -w / 2, w, y0, h, z0: zb, d: l - hl, bevel: bev };
    if (S.look.back === 'none') buildBack(m, S, 'body', body, { kind: 'fins' });
    else buildBack(m, S, 'body', body);
    return { seatY: y0 + h, legH: 0, stride: l, kind: 'fish', swimmer: true };
  },

  // ------------------------------------------------------------------------------------------
  blob(m, S) {
    const b = S.build, hf = S.bodyF;
    const D = { w: pick(b, 7, 8, 10) * hf, h: pick(b, 7, 6.5, 6.2) * hf, d: pick(b, 7, 7.5, 9) * hf, foot: 1.8 }; vary(S, D);
    const designH = D.h + D.foot;
    const k = (S.k = S.Hpx / designH);
    const R = (v) => Math.max(1, Math.round(v * k));
    const w = R(D.w), h = R(D.h), d = R(D.d), fh = R(D.foot);
    m.bone('body', 'root', [0, 0, 0]);
    S.nose = false;
    buildHead(m, S, { parent: 'body', pivot: [0, fh, 0], w, h, d, y0: fh, z0: -d / 2, snout: false, dome: w >= 10 ? 2 : 1 });
    const hbv = S.headBox.bevel;
    for (const c of m.byName.get('head').cubes) {
      if (c.paint.mat !== S.skinMat || c.paint.zone !== 'head') continue;
      Object.assign(c.paint, { zone: 'body', axis: 'y', period: Math.max(3, Math.round(h / 2.5)), splitY: fh + h * 0.4, grad: { axis: 'y', from: fh, to: fh + h } });
    }
    // feet (children of the body so hops carry them)
    m.pair((s, sx) => {
      const n = `leg_${s}`;
      const fw = Math.max(1, Math.round(w * 0.26));
      const fx = Math.min(w * 0.26, w / 2 - hbv - fw / 2);
      m.bone(n, 'body', mirP(sx, [fx, fh, -1]));
      m.cube(n, mir(sx, { from: [fx - fw / 2, 0, -fw / 2 - 1], size: [fw, fh + 0.5 + hbv, fw + 1], paint: { mat: 'skin', color: 'secondary', pattern: false, smooth: true }, uvKey: 'foot' }));
    });
    // little nub arms on the sides
    m.pair((s, sx) => {
      const n = `arm_${s}`;
      const aw = Math.max(1, Math.round(w * 0.16));
      const py = fh + h * 0.42;
      m.bone(n, 'head', mirP(sx, [w / 2 - 0.5, py, 0]), [0, 0, sx * 20]);
      m.cube(n, mir(sx, { from: [w / 2 - 0.6, py - aw * 1.4, -aw / 2], size: [aw + 0.6, aw * 1.6, aw], paint: { mat: S.skinMat, zone: 'limb', smooth: true }, uvKey: 'nub' }));
    });
    buildTail(m, S, 'head', [0, fh + h * 0.3, d / 2 - 0.5 - hbv], R(1.5), R(4), 20);
    const body = { x0: -w / 2, w, y0: fh, h, z0: -d / 2, d, bevel: hbv };
    if (S.look.back !== 'none') buildBack(m, S, 'head', body);
    return { seatY: fh + h, legH: fh, stride: 3, kind: 'blob' };
  },

  // ------------------------------------------------------------------------------------------
  insect(m, S) {
    const b = S.build, hf = S.headF;
    const D = { lift: pick(b, 4, 3.5, 3), tw: pick(b, 4, 5, 6), th: 4, td: 4, aw: pick(b, 5, 6, 7.5), ah: pick(b, 4.5, 5, 6), ad: pick(b, 7, 7, 8), hs: 5 * hf }; vary(S, D);
    const designH = D.lift + Math.max(D.th, D.ah) * 0.7 + D.hs * 0.9;
    const k = (S.k = S.Hpx / designH);
    const R = (v) => Math.max(1, Math.round(v * k));
    const lift = R(D.lift), tw = R(D.tw), th = R(D.th), td = R(D.td), aw = R(D.aw), ah = R(D.ah), ad = R(D.ad), hs = R(D.hs);
    m.bone('body', 'root', [0, lift + th / 2, 0]);
    const tb = rbox(m, 'body', [-tw / 2, lift, -td / 2], [tw, th, td], { mat: S.skinMat, zone: 'body', smooth: true }, { bevel: Math.min(tw, th, td) >= 6 ? 1 : 0 }).bevel;
    m.bone('abdomen', 'body', [0, lift + th / 2, td / 2 - tb], [-12, 0, 0]);
    const ab = rbox(m, 'abdomen', [-aw / 2, lift + th / 2 - ah / 2, td / 2 - 0.5 - tb], [aw, ah, ad + 0.5], { mat: S.skinMat, zone: 'body', axis: 'z', period: Math.max(2, Math.round(ad / 3)), belly: (p, n, f) => f === 'down', grad: { axis: 'z', from: td / 2, to: td / 2 + ad }, splitY: lift + th / 2, smooth: true }).bevel;
    // 3 pairs of legs, angled out (children of the thorax)
    const legLen = (lift + th * 0.3) / Math.cos((35 * Math.PI) / 180);
    const lw = Math.max(1, Math.round(k * 0.5));
    [-td / 2 + 0.6 + tb, 0, td / 2 - 0.6 - tb].forEach((z, i) =>
      m.pair((s, sx) => {
        const n = `leg_${i + 1}${s}`;
        const px = tw / 2 - 0.5 - tb, py = lift + th * 0.3 + tb * 0.5;
        m.bone(n, 'body', mirP(sx, [px, py, z]), [0, sx * (i - 1) * 20, -sx * 35]);
        m.cube(n, mir(sx, { from: [px - lw / 2, py - legLen, z - lw / 2], size: [lw, legLen + 0.5, lw], paint: { mat: 'skin', color: 'detail', pattern: false }, uvKey: 'ileg' }));
      }),
    );
    const y0 = lift + th * 0.3, z0 = -td / 2 - hs * 0.8 + tb;
    if (S.look.head_extra === 'none') S.look = { ...S.look, head_extra: 'antennae' };
    buildHead(m, S, { parent: 'body', pivot: [0, y0 + hs / 2, -td / 2], w: hs, h: hs, d: hs, y0, z0, snout: false });
    const body = { x0: -tw / 2, w: tw, y0: lift, h: th, z0: -td / 2, d: td + ad * 0.4, bevel: tb };
    if (['wings_small', 'wings_big'].includes(S.look.back)) buildWings(m, S, 'body', body, S.look.back === 'wings_big' ? 1.5 : 1.0, true);
    else buildBack(m, S, 'abdomen', { x0: -aw / 2, w: aw, y0: lift + th / 2 - ah / 2, h: ah, z0: td / 2, d: ad, bevel: ab });
    if (S.look.tail === 'stinger') buildTail(m, S, 'abdomen', [0, lift + th / 2, td / 2 + ad - 0.5 - ab], 1, R(3), 30);
    if (S.look.arms === 'blades' || S.look.arms === 'claws') {
      m.pair((s, sx) => {
        const n = `arm_${s}`;
        const px = tw / 2 - 0.5 - tb, py = lift + th * 0.8 - tb;
        m.bone(n, 'body', mirP(sx, [px, py, -td / 2 + tb + 0.5]), [-50, 0, sx * 10]);
        m.cube(n, mir(sx, { from: [px - 0.5, py - R(4), -td / 2 + tb], size: [1, R(4) + 0.5, 1], paint: { mat: 'skin', color: 'detail', pattern: false }, uvKey: 'iarm' }));
        m.cube(n, mir(sx, { from: [px - 0.4, py - R(4) - R(2.5) + 0.2, -td / 2 + tb + 0.1], size: [0.8, R(2.5), 0.8], paint: { mat: S.look.arms === 'blades' ? 'crystal' : 'ivory', color: 'accent', glow: 0.1 }, uvKey: 'iblade' }));
      });
    }
    return { seatY: lift + th, legH: lift, stride: lift, kind: 'insect', flier: ['wings_small', 'wings_big'].includes(S.look.back) };
  },

  // ------------------------------------------------------------------------------------------
  dragon(m, S) {
    const b = S.build, hf = S.headF;
    const D = { legH: pick(b, 5.5, 5, 4.2), legW: pick(b, 2.6, 3, 3.6), bw: pick(b, 6.5, 8, 9.5), bh: pick(b, 6, 7, 8), bl: pick(b, 13, 13, 13), nl: 5, hw: 6 * hf, hh: 5 * hf, hd: 7 * hf }; vary(S, D);
    const sin35 = Math.sin((38 * Math.PI) / 180), cos35 = Math.cos((38 * Math.PI) / 180);
    const designH = D.legH + D.bh + D.nl * sin35 + D.hh * 0.6;
    const k = (S.k = S.Hpx / designH);
    const R = (v) => Math.max(1, Math.round(v * k));
    const legH = R(D.legH), legW = R(D.legW), bw = R(D.bw), bh = R(D.bh), bl = R(D.bl), nl = R(D.nl);
    const hw = R(D.hw), hh = R(D.hh), hd = R(D.hd);
    m.bone('body', 'root', [0, legH + bh / 2, 0]);
    const belly = S.look.pattern === 'plain' ? undefined : (p, n, f) => f === 'down' || (f === 'north' && Math.abs(p[0]) < bw * 0.32);
    const bev = torso(m, 'body', [-bw / 2, legH, -bl / 2], [bw, bh, bl], { mat: S.skinMat, zone: 'body', axis: 'z', belly, splitY: legH + bh * 0.42, grad: { axis: 'z', from: -bl / 2, to: bl / 2 }, period: Math.max(3, Math.round(bl / 3.5)), smooth: S.smooth });
    const body = { x0: -bw / 2, w: bw, y0: legH, h: bh, z0: -bl / 2, d: bl, bevel: bev };
    legsQuad(m, S, { bw, bl, legH, legW, bev, k, inset: 0, claws: true });
    // neck + head (the neck starts inside the chest so the joint never opens)
    const nw = Math.max(2, Math.round(Math.min(bw, hw) * 0.6));
    const npz = -bl / 2 + 1 + bev, npy = legH + bh - nw * 0.6 - bev * 0.5;
    m.bone('neck', 'body', [0, npy, npz], [-38, 0, 0]);
    const np = { mat: S.skinMat, zone: 'body', axis: 'z', belly: (p, n, f) => f === 'down', smooth: S.smooth };
    if (nw >= 5) rbox(m, 'neck', [-nw / 2, npy - nw / 2, npz - nl], [nw, nw, nl + 1.5], np, { bevel: 1 }); else m.cube('neck', { from: [-nw / 2, npy - nw / 2, npz - nl], size: [nw, nw, nl + 1.5], paint: np });
    const hy = npy, hz = npz - nl + 0.5;
    const y0 = hy - hh * 0.45, z0 = hz - hd * 0.7;
    buildHead(m, S, { parent: 'neck', pivot: [0, hy, hz], w: hw, h: hh, d: hd, y0, z0, snout: !!S.snoutKind, snoutKind: S.snoutKind, snoutLen: 0.42 });
    m.byName.get('head').rotation = [38, 0, 0];
    if (S.look.tail === 'none') S.look = { ...S.look, tail: 'long' };
    buildTail(m, S, 'body', [0, legH + bh * 0.62, bl / 2 - 0.5 - bev], R(2.6), R(13), 8);
    // wings grow with each stage: little first-stage wings, full spread on final forms
    const evolving = S.evolves, st = S.stage;
    const wScale = S.look.wingScale ?? (st === 1 && evolving ? 1.25 : evolving ? 1.6 : 1.9);
    buildStyledWings(m, S, 'body', body, wScale, S.look.wings || defaultWingStyle(S));
    if (!['wings_small', 'wings_big'].includes(S.look.back)) buildBack(m, S, 'body', body);
    return { seatY: legH + bh, legH, stride: legH, kind: 'dragon', flier: true };
  },

  // ------------------------------------------------------------------------------------------
  floater(m, S) {
    const b = S.build, hf = S.bodyF;
    const D = { hover: 3, w: pick(b, 7, 8, 10) * Math.max(1, hf * 0.9), h: pick(b, 9, 8, 8) * Math.max(1, hf * 0.9), d: pick(b, 6, 7, 8.5) * Math.max(1, hf * 0.9) }; vary(S, D);
    const designH = D.hover + D.h;
    const k = (S.k = S.Hpx / designH);
    const R = (v) => Math.max(1, Math.round(v * k));
    const hover = R(D.hover), w = R(D.w), h = R(D.h), d = R(D.d);
    m.bone('body', 'root', [0, hover, 0]);
    S.nose = false;
    buildHead(m, S, { parent: 'body', pivot: [0, hover + h / 2, 0], w, h, d, y0: hover, z0: -d / 2, snout: false, dome: w >= 12 ? 2 : 1 });
    const hbv = S.headBox.bevel;
    for (const c of m.byName.get('head').cubes) {
      if (c.paint.mat !== S.skinMat || c.paint.zone !== 'head') continue;
      Object.assign(c.paint, { zone: 'body', axis: 'y', splitY: hover + h * 0.4, grad: { axis: 'y', from: hover + h, to: hover } });
    }
    // skirt / tentacles: symmetric about x = 0, tops buried in the rounded underside
    const n = w >= 8 ? 4 : 3;
    const tw = Math.max(1, Math.floor((w - 2 * hbv) / n) - (n === 3 ? 0 : 0.5));
    const span = w - 2 * hbv - tw;
    const tents = [];
    for (let i = 0; i < n; i++) {
      const x = -span / 2 + (span * i) / Math.max(1, n - 1);
      const name = `tent${i + 1}`;
      const len = R([3.4, 2.6, 2.6, 3.4][n === 4 ? i : [0, 1, 0][i]] ?? 3);
      tents.push(name);
      m.bone(name, 'head', [x, hover + 0.5, 0], [0, 0, 0]);
      m.cube(name, { from: [x - tw / 2, hover - len + 0.5, -d / 2 + 0.5 + hbv], size: [tw, len + hbv + 0.5, d - 1 - 2 * hbv], paint: { mat: S.skinMat, zone: 'body', color: S.look.pattern === 'gradient' ? 'accent' : 'primary', smooth: true, glow: S.look.glow === 'tail' ? 0.5 : 0, tip: { axis: 'y', from: hover, to: hover - len, color: 'accent', start: 0.6 } }, uvKey: `tent${len}` });
    }
    // little mitten hands that grow out of the sides
    m.pair((s, sx) => {
      const nm = `arm_${s}`;
      const aw = Math.max(1, Math.round(w * 0.18));
      const px = w / 2 + aw / 2 - 0.6, py = hover + h * 0.4;
      m.bone(nm, 'head', mirP(sx, [px - aw / 2, py, -1]), [0, 0, sx * 15]);
      m.cube(nm, mir(sx, { from: [px - aw / 2, py - aw, -1 - aw / 2], size: [aw, aw * 1.4, aw], paint: { mat: S.skinMat, zone: 'limb', smooth: true, glow: S.look.glow === 'body' ? 0.3 : 0 }, uvKey: 'hand' }));
    });
    // spirits and shades trail a glowing wisp instead of having no tail at all
    if (S.look.tail === 'none' && S.types.some((t) => ['spirit', 'shade'].includes(t))) S.look = { ...S.look, tail: 'wisp' };
    if (S.look.tail === 'wisp') buildTail(m, S, 'head', [0, hover + h * 0.22, d / 2 - 0.5 - hbv], R(2.2), R(7.5), -8);
    else if (S.look.tail !== 'none') buildTail(m, S, 'head', [0, hover + h * 0.3, d / 2 - 0.5 - hbv], R(1.5), R(4), 30);
    const body = { x0: -w / 2, w, y0: hover, h, z0: -d / 2, d, bevel: hbv };
    S.bodyBox = { ...body, bone: 'head' };
    if (S.look.back !== 'none') buildBack(m, S, 'head', body);
    return { seatY: hover + h, legH: hover, stride: 3, kind: 'floater', hover: hover };
  },

  // ------------------------------------------------------------------------------------------
  golem(m, S) {
    const b = S.build, hf = S.headF;
    const D = { legH: pick(b, 4.5, 4, 3.5), legW: pick(b, 3.2, 3.8, 4.4), bw: pick(b, 9, 11, 12.5), bh: pick(b, 9, 9, 9.5), bd: pick(b, 6, 6.5, 7.5), armW: pick(b, 3.2, 3.8, 4.4), armL: pick(b, 8.5, 9, 9), hs: 5.5 * hf }; vary(S, D);
    const designH = D.legH + D.bh + D.hs * 0.55;
    const k = (S.k = S.Hpx / designH);
    const R = (v) => Math.max(1, Math.round(v * k));
    const legH = R(D.legH), legW = R(D.legW), bw = R(D.bw), bh = R(D.bh), bd = R(D.bd), hs = R(D.hs);
    m.bone('body', 'root', [0, legH, 0]);
    const bev = torso(m, 'body', [-bw / 2, legH, -bd / 2], [bw, bh, bd], { mat: S.skinMat, zone: 'body', axis: 'y', belly: S.look.pattern === 'belly' ? (p, n, f) => f === 'north' && Math.abs(p[0]) < bw * 0.3 && p[1] < legH + bh * 0.75 : undefined, splitY: legH + bh * 0.4, grad: { axis: 'y', from: legH, to: legH + bh } });
    const body = { x0: -bw / 2, w: bw, y0: legH, h: bh, z0: -bd / 2, d: bd, bevel: bev };
    // chest core
    const cs = Math.max(2, Math.round(bw * 0.26));
    m.cube('body', { from: [-cs / 2, legH + bh * 0.5, -bd / 2 - 0.5], size: [cs, cs, 1 + bev], paint: { mat: 'crystal', glow: S.look.glow === 'body' || S.look.glow === 'spots' ? 0.9 : 0.5 } });
    m.pair((s, sx) => {
      const n = `leg_${s}`;
      const x = Math.min(bw / 2 - legW / 2 - 0.8, bw / 2 - bev - legW / 2 + 0.5);
      m.bone(n, 'body', mirP(sx, [x, legH, 0]));
      const lp = { mat: S.skinMat, zone: 'limb' };
      const size = [legW, legH + 1 + bev, legW];
      if (legW >= 4 && legH >= 4) rbox(m, n, mir(sx, { from: [x - legW / 2, 0, -legW / 2], size }).from, size, lp, { bevel: 1, flatBottom: true, uvKey: 'leg' });
      else m.cube(n, mir(sx, { from: [x - legW / 2, 0, -legW / 2], size, paint: lp, uvKey: 'leg' }));
    });
    buildArms(m, S, 'body', body, { armW: R(D.armW), armL: R(D.armL), splay: 10, inset: 0.2, fist: Math.round(R(D.armW) * 1.35), fistColor: 'accent' });
    const y0 = legH + bh - hs * 0.45 - bev, z0 = -bd / 2 - hs * 0.55 + bev;
    buildHead(m, S, { parent: 'body', pivot: [0, y0, z0 + hs / 2], w: hs, h: hs, d: hs, y0, z0, snout: !!S.snoutKind, snoutKind: S.snoutKind });
    buildBack(m, S, 'body', body);
    if (S.look.tail !== 'none') buildTail(m, S, 'body', [0, legH + bh * 0.25, bd / 2 - 0.5 - bev], R(2.2), R(5), 10);
    return { seatY: legH + bh, legH, stride: legH, kind: 'golem' };
  },
};

export const PLAN_NAMES = Object.keys(PLANS);
