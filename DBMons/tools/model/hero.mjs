// Hand-built "hero" models: the Monklet line (drawn from the owner's concept art) and the story legendary
// Psylith. Same Model API and bone names as the procedural plans (body, head, jaw, eye_*, lid_*, arm_*,
// forearm_*, leg_*, shin_*, tail*, ear_*, halo, scarf), so the generated animations drive them unchanged.
// Units are model pixels (1/16 block); front is -Z, up is +Y, the creature's LEFT is +X.
import { rbox, mir, mirP, mirR } from './model.mjs';
import { buildHead } from './parts.mjs';

const CREAM = [246, 226, 168];
const CLOUD_W = [246, 250, 255], CLOUD_B = [150, 196, 240];
const CLOUD_GOLD = [255, 214, 92], CLOUD_GOLD_D = [236, 160, 40];
const SASH = [196, 34, 40], SASH_D = [150, 22, 30];
const STAFF_RED = [178, 30, 36];
const BAMBOO = [205, 184, 104], BAMBOO_D = [150, 128, 64];
const WHITE = [236, 236, 236];

/** paint helpers */
const fur = (S, extra = {}) => ({ mat: 'skin', zone: 'body', smooth: true, pattern: false, ...extra });
const stone = (extra = {}) => ({ mat: 'rock', color: 'detail', pattern: false, ...extra });
const gold = (extra = {}) => ({ mat: 'metal', color: 'accent', pattern: false, ...extra });
const col = (c, extra = {}) => ({ mat: 'skin', color: c, pattern: false, smooth: true, ...extra });

/** a zig-zag crack of glowing gold on a face: list of [x, y] steps drawn as 0.6px cubes on plane z */
function crack(m, bone, pts, z, w = 0.6) {
  for (const [x, y, h] of pts) m.cube(bone, { from: [x - w / 2, y, z - 0.12], size: [w, h ?? 1, 0.2], paint: gold({ glow: 0.85, mat: 'skin' }), faces: ['north', 'east', 'west', 'up', 'down'], uvKey: 'crack' });
}

/** round side ears (fur rim, peach inner) on the head sides at height ey, turned a little toward the front */
function sideEars(m, hb, ey, size, zc, yaw = 28) {
  m.pair((s, sx) => {
    const n = `ear_${s}`;
    const x = hb.w / 2 + 0.2;
    m.bone(n, 'head', mirP(sx, [x - 0.6, ey, zc]), mirR(sx, [0, yaw, 0]));
    const r = size, t = 1.2;
    m.cube(n, mir(sx, { from: [x, ey - r / 2 + 0.8, zc - r / 2], size: [t, r - 1.6, r], paint: fur(), uvKey: 'ear_a' }));
    m.cube(n, mir(sx, { from: [x, ey - r / 2, zc - r / 2 + 0.8], size: [t, r, r - 1.6], paint: fur(), uvKey: 'ear_b' }));
    m.cube(n, mir(sx, { from: [x - 0.8, ey - 1, zc - 1], size: [0.9, 2, 2], paint: fur(), uvKey: 'ear_stem' }));
    // peach inner disc on the outward face
    m.cube(n, mir(sx, { from: [x + t - 0.05, ey - r / 2 + 1, zc - r / 2 + 1.2], size: [0.3, r - 2, r - 2.4], paint: col('secondary'), faces: ['east', 'west'], uvKey: 'ear_in' }));
    m.cube(n, mir(sx, { from: [x + t - 0.05, ey - r / 2 + 1.2, zc - r / 2 + 1], size: [0.3, r - 2.4, r - 2], paint: col('secondary'), faces: ['east', 'west'], uvKey: 'ear_in2' }));
  });
}

/** +Z roll that tilts a spike on the creature's left (+X) side outward (checked on the renders) */
const OUT = 1;
/** fur spikes: [x, y, z, w, h, d, rx, rz, colour?] (on the given bone, pivot at the base centre); rz = outward tilt */
function spikes(m, bone, list, paint) {
  for (const [x, y, z, w, h, d, rx = 0, rz = 0, c] of list) {
    const out = x === 0 ? rz : Math.sign(x) * Math.abs(rz);
    m.cube(bone, { from: [x - w / 2, y, z - d / 2], size: [w, h, d], rot: [rx, 0, out * OUT], pivot: [x, y, z], paint: c ? { ...paint, color: c } : paint, uvKey: `spk${w}${h}${d}` });
  }
}

/** a fluffy cloud: a flat base and rounded puffs around a centre (cx, cz) from height y; darker underside */
function cloud(m, bone, cx, y, cz, w, d, h, top, under) {
  const p = (yy) => ({ mat: 'skin', color: top, pattern: false, smooth: true, belly: (q, n, f) => f === 'down' || q[1] < yy + 0.9, bellyColor: under });
  rbox(m, bone, [cx - w / 2, y, cz - d / 2], [w, h * 0.55, d], p(y), { bevel: Math.min(w, d) >= 8 ? 1 : 0, uvKey: 'clbase' });
  const puffs = [[-0.32, -0.18, 0.5, 0.55], [0.3, -0.22, 0.46, 0.5], [-0.05, 0.25, 0.55, 0.5], [0.36, 0.26, 0.34, 0.4], [-0.38, 0.24, 0.32, 0.42], [0.02, -0.02, 0.4, 0.45]];
  puffs.forEach(([ux, uz, sw, sd], i) => {
    const pw = Math.max(2, w * sw), pd = Math.max(2, d * sd), ph = h * (i === 5 ? 1 : 0.8);
    rbox(m, bone, [cx + ux * w - pw / 2, y + h * 0.2, cz + uz * d - pd / 2], [pw, ph, pd], p(y), { bevel: Math.min(pw, pd, ph) >= 3 ? 1 : 0, uvKey: `clp${i}` });
  });
  // wisps trailing behind
  m.cube(bone, { from: [cx - w * 0.12, y + h * 0.15, cz + d / 2 - 0.5], size: [w * 0.24, h * 0.35, d * 0.35], paint: p(y), uvKey: 'clw' });
}

/** legs: fur thigh, stone shin, stone foot. returns nothing; bones leg_*, shin_* */
function legs(m, S, o) {
  const { lx, legH, thighW, shinW, footL, knee } = o;
  m.pair((s, sx) => {
    const n = `leg_${s}`;
    m.bone(n, 'body', mirP(sx, [lx, legH, 0]), [o.thighRot ?? 0, 0, 0]);
    rbox(m, n, mir(sx, { from: [lx - thighW / 2, knee - 0.5, -thighW / 2], size: [thighW, legH - knee + 1.5, thighW] }).from, [thighW, legH - knee + 1.5, thighW], fur(S, { zone: 'limb' }), { bevel: thighW >= 4 ? 1 : 0, uvKey: 'thigh' });
    const sn = `shin_${s}`;
    m.bone(sn, n, mirP(sx, [lx, knee, 0]), [o.shinRot ?? 0, 0, 0]);
    const sp = o.shinPaint || stone();
    m.cube(sn, mir(sx, { from: [lx - shinW / 2, 0.8, -shinW / 2], size: [shinW, knee - 0.3, shinW], paint: sp, uvKey: 'shin' }));
    // foot: long monkey foot with a thumb toe
    m.cube(sn, mir(sx, { from: [lx - shinW / 2 - 0.4, 0, -shinW / 2 - footL + shinW], size: [shinW + 0.8, 1.2, footL], paint: stone({ color: o.footColor || 'detail' }), uvKey: 'foot' }));
    m.cube(sn, mir(sx, { from: [lx - shinW / 2 - 0.9, 0, -shinW / 2 - footL + shinW + 0.6], size: [0.8, 0.9, 1.4], paint: stone({ color: o.footColor || 'detail' }), uvKey: 'toe' }));
  });
}

/** arms: fur upper arm, stone forearm + fist; shoulder piece by callback. bones arm_*, forearm_* */
function arms(m, S, o) {
  const { px, py, upW, upL, foW, foL, fist, splay = 8, restX = 0, bend = -14 } = o;
  m.pair((s, sx) => {
    const n = `arm_${s}`;
    m.bone(n, 'body', mirP(sx, [px, py, 0]), mirR(sx, [restX, 0, splay]));
    rbox(m, n, mir(sx, { from: [px - upW / 2, py - upL, -upW / 2], size: [upW, upL + upW * 0.4, upW] }).from, [upW, upL + upW * 0.4, upW], fur(S, { zone: 'limb' }), { bevel: upW >= 4 ? 1 : 0, uvKey: 'uarm' });
    const fn = `forearm_${s}`;
    const ey = py - upL;
    m.bone(fn, n, mirP(sx, [px, ey + 0.4, 0]), [bend, 0, 0]);
    rbox(m, fn, mir(sx, { from: [px - foW / 2, ey - foL, -foW / 2], size: [foW, foL + 0.8, foW] }).from, [foW, foL + 0.8, foW], o.forePaint || stone(), { bevel: foW >= 4 ? 1 : 0, uvKey: 'farm' });
    const hy = ey - foL;
    rbox(m, fn, mir(sx, { from: [px - fist / 2, hy - fist * 0.8, -fist / 2], size: [fist, fist, fist] }).from, [fist, fist, fist], stone({ color: o.handColor || 'detail' }), { bevel: fist >= 5 ? 1 : 0, uvKey: 'fist' });
    // fingers ridge + thumb
    m.cube(fn, mir(sx, { from: [px - fist / 2 + 0.4, hy - fist * 0.8 + 0.2, -fist / 2 - 0.5], size: [fist - 0.8, Math.max(1, fist * 0.35), 0.6], paint: stone({ color: 'detail', mat: 'skin' }), uvKey: 'knuck' }));
    if (o.shoulder) o.shoulder(n, s, sx);
    if (o.hand) o.hand(fn, s, sx, { hx: px, hy: hy - fist * 0.8, fist });
  });
}

/** tail chain from at, segment lengths/thickness, curl rotations; tip segments in stone */
function tail(m, at, segs, rots, th0, th1, stoneFrom) {
  let [x, y, z] = at, parent = 'body';
  segs.forEach((len, i) => {
    const name = i === 0 ? 'tail' : `tail${i + 1}`;
    m.bone(name, parent, [x, y, z], [rots[i] ?? 0, 0, 0]);
    const th = th0 + (th1 - th0) * (i / Math.max(1, segs.length - 1));
    const tip = i >= stoneFrom;
    m.cube(name, { from: [x - th / 2, y - th / 2, z - 0.4], size: [th, th, len + 0.4], paint: tip ? stone() : fur(null, { zone: 'tail' }), uvKey: `tl${i}` });
    parent = name;
    z += len;
  });
  // spiral end piece
  m.bone('tail_tip', parent, [x, y, z]);
  m.cube('tail_tip', { from: [x - th1 / 2 - 0.3, y - th1 / 2 - 0.3, z - 0.6], size: [th1 + 0.6, th1 + 0.6, th1 + 0.4], paint: stone(), uvKey: 'ttip' });
}

/** head via the shared builder (eyes with lids, simian heart face, snout + jaw) */
function head(m, S, o) {
  const look = S.look;
  S.look = { ...look, ears: 'none', head_extra: 'none', face: 'simian', faceColor: 'secondary', browColor: 'primary', mouth: o.mouth, eyes: o.eyes, snout: 'flat', cheeks: false };
  const { hb } = buildHead(m, S, { parent: 'body', pivot: [0, o.y0, o.z0 + o.d / 2], w: o.w, h: o.h, d: o.d, y0: o.y0, z0: o.z0, snout: true, snoutKind: 'flat', snoutLen: o.snoutLen });
  S.look = look;
  return hb;
}

/** gold forehead mark: V (+ stem = Y) just below the top of the face */
function foreheadMark(m, hb, y, stem) {
  const z = hb.z0 - 0.15;
  for (const [x, yy] of [[-1.6, y + 0.6], [-0.8, y], [0, y - 0.6], [0.8, y], [1.6, y + 0.6]]) m.cube('head', { from: [x - 0.45, yy, z], size: [0.9, 0.9, 0.3], paint: gold({ mat: 'skin', glow: 0.25 }), faces: ['north', 'east', 'west', 'up', 'down'], uvKey: 'mark' });
  if (stem) m.cube('head', { from: [-0.45, y - 1.6, z], size: [0.9, 1.1, 0.3], paint: gold({ mat: 'skin', glow: 0.25 }), faces: ['north', 'east', 'west', 'up', 'down'], uvKey: 'markst' });
}

// =====================================================================================================
// Monklet: small crouching monkey, holds a dark pebble with a glowing crack
function monklet(m, S) {
  S.k = 1.3;
  const legH = 5;
  m.bone('body', 'root', [0, legH, 0], [6, 0, 0]);
  // torso: waist + chest, cream chest marking
  const chest = (p, n, f) => f === 'north' && (p[0] / 2.3) ** 2 + ((p[1] - (legH + 5.6)) / 2.6) ** 2 < 1;
  rbox(m, 'body', [-3.5, legH, -2.5], [7, 4.5, 5], fur(S, { belly: chest, bellyColor: CREAM }), { bevel: 1 });
  rbox(m, 'body', [-4, legH + 3.5, -2.75], [8, 5, 5.5], fur(S, { belly: chest, bellyColor: CREAM }), { bevel: 1 });
  legs(m, S, { lx: 1.9, legH, thighW: 3, shinW: 2.4, footL: 4, knee: 2.6, thighRot: -10, shinRot: 12 });
  arms(m, S, {
    px: 5, py: legH + 7.6, upW: 2.4, upL: 3.4, foW: 3, foL: 3.2, fist: 3.2, splay: 10, restX: -8, bend: -20,
    shoulder: (n, s, sx) => rbox(m, n, mir(sx, { from: [5 - 2, legH + 7, -2], size: [4, 2.2, 4] }).from, [4, 2.2, 4], stone(), { bevel: 0, uvKey: 'pad' }),
    hand: (fn, s, sx, h) => {
      if (sx < 0) return; // the pebble sits in the LEFT hand
      const pz = -h.fist / 2 - 2.2;
      rbox(m, fn, [h.hx - 1.5, h.hy + 0.4, pz], [3, 2.6, 2.6], stone({ color: [62, 64, 72] }), { bevel: 0, uvKey: 'pebble' });
      crack(m, fn, [[h.hx - 0.6, h.hy + 2.1, 0.6], [h.hx - 0.1, h.hy + 1.5, 0.7], [h.hx + 0.5, h.hy + 0.9, 0.7]], pz);
    },
  });
  // head: big round head, heart-shaped peach face, big round ears, spiky tuft, gold V mark
  const hy = legH + 8, hw = 10, hh = 9, hd = 9, z0 = -4.9;
  const hb = head(m, S, { y0: hy, z0, w: hw, h: hh, d: hd, mouth: 'smile', eyes: 'cute', snoutLen: 0.18 });
  sideEars(m, hb, hy + 4.4, 6, z0 + hd / 2 + 0.2, 30);
  spikes(m, 'head', [
    [0, hy + hh - 0.6, z0 + 3.5, 2.4, 3.6, 2.4, -14, 0], [-1.8, hy + hh - 0.6, z0 + 4.2, 1.8, 2.8, 2, -10, 24], [1.8, hy + hh - 0.6, z0 + 4.2, 1.8, 2.8, 2, -10, -24],
    [0, hy + hh - 0.8, z0 + 1.5, 1.6, 2, 1.6, 22, 0], [0, hy + hh - 0.5, z0 + 6, 2, 2.6, 2, -38, 0],
  ], fur(S));
  foreheadMark(m, hb, hy + hh - 2.2, true);
  // curly tail with a stone spiral tip
  tail(m, [0, legH + 2.2, 2.4], [3, 2.6, 2.4, 2.2, 2, 1.8], [38, 24, 40, 52, 64, 70], 1.6, 1.3, 4);
  return { seatY: legH + 8, legH, stride: 4, kind: 'biped' };
}

// =====================================================================================================
// Tuskape: lean leaping monkey with swept-back hair, gold circlet, bamboo staff and a little cloud
function tuskape(m, S) {
  S.k = 1.4;
  const legH = 8.5;
  m.bone('body', 'root', [0, legH, 0], [4, 0, 0]);
  const chest = (p, n, f) => f === 'north' && Math.abs(p[0]) < 1.6 && p[1] < legH + 8.4 && p[1] > legH + 1;
  rbox(m, 'body', [-3, legH, -2.2], [6, 4.5, 4.4], fur(S, { belly: chest, bellyColor: CREAM }), { bevel: 1 });
  rbox(m, 'body', [-4.2, legH + 3.5, -2.6], [8.4, 5.5, 5.2], fur(S, { belly: chest, bellyColor: CREAM }), { bevel: 1 });
  // stone shins/forearms with white swirl bands
  const swirl = (y0) => stone({ mat: 'skin', belly: (p, n, f) => f !== 'up' && f !== 'down' && ((p[1] - y0) % 2.6 + 2.6) % 2.6 < 0.7, bellyColor: WHITE });
  legs(m, S, { lx: 1.8, legH, thighW: 2.8, shinW: 2.2, footL: 3.8, knee: 4, thighRot: -16, shinRot: 22, shinPaint: swirl(0) });
  arms(m, S, {
    px: 5.2, py: legH + 8.2, upW: 2.3, upL: 4, foW: 2.6, foL: 4, fist: 2.8, splay: 12, restX: -6, bend: -24, forePaint: swirl(1),
    shoulder: (n, s, sx) => {
      // cream shoulder tufts
      rbox(m, n, mir(sx, { from: [5.2 - 1.9, legH + 7.2, -2.1], size: [3.8, 2.4, 4.2] }).from, [3.8, 2.4, 4.2], col(CREAM), { bevel: 0, uvKey: 'tuft' });
      spikes(m, n, [[sx * 6.6, legH + 7.6, 0, 1.4, 1.8, 2.4, 0, sx * -50]], col(CREAM));
    },
  });
  // bamboo staff (rings) slung diagonally across its back, stone caps with glowing cracks; the hands stay free
  {
    const len = 20, by = legH + 6.6, bz = 2.5;
    m.bone('staff', 'body', [0, by, bz + 0.6], [0, 0, 38]);
    const pole = { mat: 'skin', color: BAMBOO, pattern: false, belly: (p) => (((p[1] - by) % 3.4) + 3.4) % 3.4 < 0.5, bellyColor: BAMBOO_D };
    m.cube('staff', { from: [-0.7, by - len / 2, bz], size: [1.4, len, 1.4], paint: pole, uvKey: 'staff' });
    for (const e of [-len / 2 - 2.2, len / 2]) {
      m.cube('staff', { from: [-1.2, by + e, bz - 0.5], size: [2.4, 2.2, 2.4], paint: stone(), uvKey: 'cap' });
      m.cube('staff', { from: [-0.3, by + e + 0.4, bz + 1.95], size: [0.6, 1.4, 0.2], paint: gold({ mat: 'skin', glow: 0.85 }), faces: ['south'], uvKey: 'capcrack' });
    }
    // strap across the chest
    m.cube('body', { from: [-4.3, legH + 4.6, -2.75], size: [8.6, 1, 0.3], rot: [0, 0, -38], pivot: [0, legH + 5.1, -2.6], paint: col(BAMBOO_D), faces: ['north'], uvKey: 'strap' });
  }
  // head: smaller, fierce eyes, swept-back spiky hair, gold V circlet with horn points
  const hy = legH + 8.4, hw = 8, hh = 7.4, hd = 7.6, z0 = -4.2;
  const hb = head(m, S, { y0: hy, z0, w: hw, h: hh, d: hd, mouth: 'fang', eyes: 'fierce', snoutLen: 0.28 });
  sideEars(m, hb, hy + 3.8, 4.2, z0 + hd / 2 + 0.4, 24);
  const top = hy + hh - 0.5;
  spikes(m, 'head', [
    [0, top, z0 + 3, 2.6, 4.6, 2.6, -48, 0], [-2, top - 0.3, z0 + 3.4, 2, 4, 2.2, -54, 14], [2, top - 0.3, z0 + 3.4, 2, 4, 2.2, -54, -14],
    [0, top - 1.2, z0 + 6, 2.4, 4.4, 2.2, -70, 0], [-2.4, top - 2, z0 + 6, 1.8, 3.4, 2, -74, 22], [2.4, top - 2, z0 + 6, 1.8, 3.4, 2, -74, -22],
  ], fur(S));
  // circlet: band around the forehead + V front + two horn points
  const cy = hy + hh - 2.2;
  m.cube('head', { from: [-hw / 2 - 0.25, cy, z0 - 0.3], size: [hw + 0.5, 0.8, hd + 0.4], paint: gold(), faces: ['north', 'east', 'west', 'south'], uvKey: 'band' });
  foreheadMark(m, hb, cy - 0.2, false);
  spikes(m, 'head', [[-2.6, cy + 0.6, z0 - 0.1, 0.9, 2.6, 0.9, 0, 18], [2.6, cy + 0.6, z0 - 0.1, 0.9, 2.6, 0.9, 0, -18]], gold());
  tail(m, [0, legH + 2, 2], [3.2, 3, 2.8, 2.6, 2.4], [22, -8, 26, 40, 46], 1.4, 1.1, 4);
  // little white/blue cloud swirling at its heels (floats; never collides)
  m.bone('aura_cloud', 'root', [0, 0, 5]);
  cloud(m, 'aura_cloud', 0, 0.2, 5.5, 9, 6, 2.6, CLOUD_W, CLOUD_B);
  return { seatY: legH + 8, legH, stride: 6, kind: 'biped' };
}

// =====================================================================================================
// Haloback: muscular monkey king on a golden cloud: golden mane, swirl circlet, red sash, red staff
function haloback(m, S) {
  const mega = !!S.look.heroMega;
  S.k = 2;
  const cloudH = 3.5;
  const legH = 9 + cloudH;
  m.bone('body', 'root', [0, legH, 0], [6, 0, 0]);
  // golden cloud under the feet
  m.bone('aura_cloud', 'root', [0, 0, 0]);
  cloud(m, 'aura_cloud', 0, 0, 0.5, 19, 14, cloudH + 0.5, CLOUD_GOLD, CLOUD_GOLD_D);
  const chest = (p, n, f) => f === 'north' && (p[0] / 4) ** 2 + ((p[1] - (legH + 10)) / 3.4) ** 2 < 1;
  rbox(m, 'body', [-5, legH, -3.5], [10, 7, 7], fur(S, { belly: chest, bellyColor: 'secondary' }), { bevel: 1 });
  rbox(m, 'body', [-7, legH + 6, -4], [14, 8, 8], fur(S, { belly: chest, bellyColor: 'secondary' }), { bevel: 1 });
  // pecs/abs definition: darker grooves on the chest front
  m.cube('body', { from: [-0.3, legH + 2, -3.62], size: [0.6, 11, 0.2], paint: col([150, 80, 40]), faces: ['north'], uvKey: 'groove' });
  // red sash: band around the waist + knot with hanging tails (scarf bone sways)
  m.cube('body', { from: [-5.3, legH + 2.6, -3.8], size: [10.6, 2.2, 7.6], paint: col(SASH, { belly: (p) => p[1] < legH + 3.1, bellyColor: SASH_D }), uvKey: 'sash' });
  m.bone('scarf', 'body', [3.2, legH + 3, -3.8]);
  m.cube('scarf', { from: [2.2, legH + 2.2, -4.6], size: [2, 2, 1], paint: col(SASH_D), uvKey: 'knot' });
  m.cube('scarf', { from: [2.4, legH - 3.4, -4.4], size: [1.6, 5.8, 0.6], rot: [0, 0, -8], pivot: [3.2, legH + 2.2, -4.1], paint: col(SASH), uvKey: 'tail1' });
  m.cube('scarf', { from: [3.6, legH - 2.4, -4.3], size: [1.4, 4.8, 0.6], rot: [0, 0, -22], pivot: [3.6, legH + 2.2, -4], paint: col(SASH), uvKey: 'tail2' });
  legs(m, S, { lx: 2.8, legH: legH - cloudH, thighW: 4.4, shinW: 3.6, footL: 5.4, knee: 4.2, thighRot: -6, shinRot: 8 });
  // legs hang from the body pivot; lift the whole leg chain onto the cloud
  for (const b of m.bones) if (/^(leg|shin)_/.test(b.name)) b.pivot[1] += cloudH;
  for (const b of m.bones) if (/^(leg|shin)_/.test(b.name)) for (const c of b.cubes) c.from[1] += cloudH;
  const glowStaff = mega ? 0.5 : 0;
  arms(m, S, {
    px: 8.4, py: legH + 12.6, upW: 4.2, upL: 6, foW: 4.8, foL: 5.6, fist: 5.2, splay: 12, restX: -10, bend: -18,
    shoulder: (n, s, sx) => rbox(m, n, mir(sx, { from: [8.4 - 2.8, legH + 11.4, -3], size: [5.6, 3, 6] }).from, [5.6, 3, 6], fur(S), { bevel: 1, uvKey: 'delt' }),
    hand: (fn, s, sx, h) => {
      if (sx > 0) return; // the staff is in the RIGHT hand
      const sy = h.hy + h.fist / 2;
      const len = 40;
      const pole = { mat: 'skin', color: STAFF_RED, pattern: false, smooth: true, glow: glowStaff };
      const R = [12, 0, 20];
      m.cube(fn, { from: [h.hx - 0.9, sy - len * 0.42, -0.9], size: [1.8, len, 1.8], rot: R, pivot: [h.hx, sy, 0], paint: pole, uvKey: 'staff' });
      for (const [e, up] of [[-len * 0.42 - 3.2, false], [len * 0.58, true]]) {
        m.cube(fn, { from: [h.hx - 1.5, sy + e, -1.5], size: [3, 3.4, 3], rot: R, pivot: [h.hx, sy, 0], paint: gold({ glow: mega ? 0.6 : 0.1 }), uvKey: 'gcap' });
        // lightning marks below/above each cap
        const y0 = up ? sy + e - 3.4 : sy + e + 3.6;
        for (const [dx, dy] of [[0.5, 0], [-0.2, 1], [0.4, 2]]) m.cube(fn, { from: [h.hx + dx - 0.35, y0 + dy, -1.05], size: [0.7, 1, 0.2], rot: R, pivot: [h.hx, sy, 0], paint: gold({ mat: 'skin', glow: 0.8 }), faces: ['north'], uvKey: 'bolt' });
      }
    },
  });
  // head + golden mane
  const hy = legH + 13.4, hw = 9, hh = 8.4, hd = 8.4, z0 = -6.2;
  const hb = head(m, S, { y0: hy, z0, w: hw, h: hh, d: hd, mouth: 'fang', eyes: 'fierce', snoutLen: 0.3 });
  sideEars(m, hb, hy + 4, 4.2, z0 + hd / 2 + 0.6, 20);
  const mane = { mat: 'skin', color: 'accent', pattern: false, smooth: true, glow: mega ? 0.35 : 0, tip: { axis: 'y', from: hy - 4, to: hy + hh + 7, color: [255, 236, 150], start: 0.78 } };
  // ruff behind/around the head and down over the chest
  rbox(m, 'head', [-hw / 2 - 2.4, hy - 2.6, z0 + 3], [hw + 4.8, hh + 4.6, 5.4], mane, { bevel: 1, uvKey: 'ruff' });
  rbox(m, 'body', [-6.2, legH + 10.4, -5], [12.4, 4.2, 3], mane, { bevel: 1, uvKey: 'bib' });
  const mt = hy + hh;
  const big = mega ? 1.3 : 1;
  spikes(m, 'head', [
    // crown spikes sweeping back and up
    [0, mt - 0.8, z0 + 4.4, 3, 6 * big, 3, -30, 0], [-2.6, mt - 1, z0 + 4.8, 2.6, 5.4 * big, 2.6, -26, 26], [2.6, mt - 1, z0 + 4.8, 2.6, 5.4 * big, 2.6, -26, -26],
    [-4.6, mt - 2.6, z0 + 5, 2.4, 5 * big, 2.4, -18, 62], [4.6, mt - 2.6, z0 + 5, 2.4, 5 * big, 2.4, -18, -62],
    [-5.4, hy + 1.4, z0 + 5, 2.4, 4.4 * big, 2.4, -10, 108], [5.4, hy + 1.4, z0 + 5, 2.4, 4.4 * big, 2.4, -10, -108],
    [0, mt - 2, z0 + 7.4, 3.2, 6.4 * big, 3, -62, 0],
  ], mane);
  // gold swirl circlet: band + swirl studs at the temples + centre gem
  const cy = hy + hh - 2;
  m.cube('head', { from: [-hw / 2 - 0.3, cy, z0 - 0.35], size: [hw + 0.6, 1, hd + 0.4], paint: gold(), faces: ['north', 'east', 'west', 'south', 'up'], uvKey: 'band' });
  m.pair((s, sx) => {
    m.cube('head', mir(sx, { from: [hw / 2 - 0.2, cy - 0.7, z0 + 0.6], size: [0.8, 2.4, 2.4], paint: gold({ glow: 0.2 }), uvKey: 'swirl' }));
    m.cube('head', mir(sx, { from: [hw / 2 + 0.4, cy, z0 + 1.3], size: [0.4, 1, 1], paint: stone({ color: 'detail', mat: 'skin' }), faces: ['east', 'west'], uvKey: 'swirlc' }));
  });
  foreheadMark(m, hb, cy + 0.1, false);
  m.cube('head', { from: [-0.7, cy - 0.3, z0 - 0.6], size: [1.4, 1.6, 0.4], paint: { mat: 'crystal', color: [255, 120, 40], glow: 0.6 }, uvKey: 'gem' });
  // curled tail with a stone tip
  tail(m, [0, legH + 3, 3.2], [4, 3.6, 3.2, 3, 2.6], [30, 18, 38, 56, 70], 2.4, 1.8, 3);
  if (mega) {
    // Mega: glowing energy rings around the forearms + floating stones (halo bone spins in idle)
    m.bone('halo', 'body', [0, hy + hh + 9, 2]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, r = 9;
      m.cube('halo', { from: [Math.cos(a) * r - 1, hy + hh + 8 + (i % 2), 2 + Math.sin(a) * r - 1], size: [2, 2, 2], paint: { mat: 'rock', color: 'detail', glow: 0.1 }, uvKey: 'mstone' });
    }
  }
  return { seatY: legH + 14, legH, stride: 7, kind: 'biped' };
}

// =====================================================================================================
// Psylith: the engineered legendary. Slim feline psychic: huge notched ears, dark violet with a lilac
// face/belly stripe, gold crystal shards along the right forearm, a long tail with a gold slash and
// three dark stones floating over its raised left hand.
function psylith(m, S) {
  S.k = 1.8;
  const legH = 14;
  m.bone('body', 'root', [0, legH, 0]);
  const lilac = 'secondary';
  // body: narrow waist, slim chest, lilac stripe down the front; wide thighs
  const stripe = (p, n, f) => f === 'north' && Math.abs(p[0] + Math.sin(p[1] * 0.35) * 0.4) < 1.5 + Math.max(0, (p[1] - legH - 6) * 0.25);
  rbox(m, 'body', [-3, legH, -2.4], [6, 6, 4.8], fur(S, { belly: stripe, bellyColor: lilac }), { bevel: 1 });
  rbox(m, 'body', [-3.6, legH + 5.4, -2.6], [7.2, 6, 5.2], fur(S, { belly: stripe, bellyColor: lilac }), { bevel: 1 });
  m.cube('body', { from: [-1.4, legH + 11, -1.4], size: [2.8, 2.6, 2.8], paint: fur(S), uvKey: 'neck' });
  // legs: heavy thighs, slender shins, broad feet with toe lines (lilac inner shin)
  m.pair((s, sx) => {
    const n = `leg_${s}`, lx = 2.6;
    m.bone(n, 'body', mirP(sx, [lx, legH + 1, 0]), [-8, 0, 0]);
    rbox(m, n, mir(sx, { from: [lx - 2.6, legH - 6, -2.8], size: [5.2, 8, 5.6] }).from, [5.2, 8, 5.6], fur(S, { zone: 'limb', belly: (p, nn, f) => (sx > 0 ? f === 'west' : f === 'east'), bellyColor: lilac }), { bevel: 1, uvKey: 'thigh' });
    const sn = `shin_${s}`;
    m.bone(sn, n, mirP(sx, [lx, legH - 5.5, 0]), [14, 0, 0]);
    m.cube(sn, mir(sx, { from: [lx - 1.4, 1.2, -1.4], size: [2.8, legH - 6.4, 2.8], paint: fur(S, { zone: 'limb', belly: (p, nn, f) => f === 'north', bellyColor: lilac }), uvKey: 'shin' }));
    m.cube(sn, mir(sx, { from: [lx - 2, 0, -4.4], size: [4, 1.6, 5.6], paint: col(lilac), uvKey: 'foot' }));
    for (const dx of [-0.7, 0.7]) m.cube(sn, mir(sx, { from: [lx + dx - 0.1, 0.2, -4.5], size: [0.2, 1.2, 1.8], paint: col('primary'), faces: ['north', 'up'], uvKey: 'toeline' }));
  });
  // arms: slender, three-fingered hands; gold shards along the right forearm; the left hand is raised, palm up
  m.pair((s, sx) => {
    const n = `arm_${s}`, px = 4.6, py = legH + 10.6;
    const raised = sx > 0;
    m.bone(n, 'body', mirP(sx, [px, py, 0]), mirR(sx, raised ? [-10, 0, -68] : [0, 0, 12]));
    m.cube(n, mir(sx, { from: [px - 1.2, py - 6.2, -1.2], size: [2.4, 6.8, 2.4], paint: fur(S, { zone: 'limb' }), uvKey: 'uarm' }));
    const fn = `forearm_${s}`, ey = py - 6;
    m.bone(fn, n, mirP(sx, [px, ey, 0]), raised ? [0, 0, -84] : [-16, 0, 0]);
    m.cube(fn, mir(sx, { from: [px - 1.1, ey - 6, -1.1], size: [2.2, 6.4, 2.2], paint: fur(S, { zone: 'limb' }), uvKey: 'farm' }));
    // hand: palm + three fingers (lilac palm side)
    const hy = ey - 6;
    m.cube(fn, mir(sx, { from: [px - 1.5, hy - 2, -1.4], size: [3, 2.2, 2.8], paint: fur(S, { belly: (p, nn, f) => f === 'down', bellyColor: lilac }), uvKey: 'palm' }));
    for (const dz of [-1, 0, 1]) m.cube(fn, mir(sx, { from: [px - 0.5 + (dz === 0 ? 0.1 : 0), hy - 4.2 + (dz === 0 ? -0.4 : 0), dz - 0.45], size: [1, 2.4, 0.9], paint: col(lilac), uvKey: `fing${dz}` }));
    if (!raised) {
      // gold crystal shards jutting from the outer forearm (right arm)
      for (const [dy, h, ang] of [[1, 3.4, 34], [-1.6, 3, 30], [-4, 2.4, 26]]) m.cube(fn, mir(sx, { from: [px + 0.6, ey + dy - h, -0.9], size: [1.6, h, 1.8], rot: [0, 0, -ang], pivot: [px + 1.1, ey + dy, 0], paint: { mat: 'crystal', color: 'accent', glow: 0.35 }, uvKey: `shard${h}` }));
    }
  });
  // three dark stones floating over the raised left hand (the halo bone turns and bobs in idle)
  const rx = 12.2, ry = legH + 17;
  m.bone('halo', 'body', [rx, ry, -0.5]);
  for (const [dx, dy, dz, sz, rot] of [[-1.8, 0.4, -0.6, 3, [18, 24, 12]], [1.6, 2, 0.6, 2.4, [-12, 40, 20]], [0.4, -1.6, 1.2, 2, [30, 10, -16]]]) {
    m.cube('halo', { from: [rx + dx - sz / 2, ry + dy - sz / 2, -0.5 + dz - sz / 2], size: [sz, sz * 0.85, sz], rot, pivot: [rx + dx, ry + dy, -0.5 + dz], paint: { mat: 'rock', color: [58, 56, 66] }, uvKey: `stone${sz}` });
  }
  // head: feline, narrow chin, lilac lower face, huge notched ears
  const hy = legH + 12.6, hw = 7, hh = 6.4, hd = 6.4, z0 = -3.6;
  const look = S.look;
  S.look = { ...look, ears: 'none', head_extra: 'none', mouth: 'neutral', eyes: 'fierce', cheeks: false, face: undefined };
  S.muzzleColor = lilac;
  const { hb } = buildHead(m, S, { parent: 'body', pivot: [0, hy, z0 + hd / 2], w: hw, h: hh, d: hd, y0: hy, z0, snout: false });
  S.look = look;
  const headPaint = m.byName.get('head').cubes[0].paint;
  const eyeLow = (S.eyeY ?? hy + hh / 2) - 1;
  headPaint.belly = (p, nn, f) => (f === 'north' && p[1] < eyeLow) || f === 'down' || ((f === 'east' || f === 'west') && p[1] < eyeLow - 0.5 && p[2] < z0 + 2.5);
  headPaint.bellyColor = lilac;
  // pointed chin + forehead point (the dark "helmet" dips between the eyes)
  m.cube('head', { from: [-1.6, hy - 1.4, z0 + 0.6], size: [3.2, 1.6, 3.4], paint: col(lilac), uvKey: 'chin' });
  m.cube('head', { from: [-0.6, hy + hh - 2.6, z0 - 0.25], size: [1.2, 1.4, 0.3], paint: col('primary'), faces: ['north'], uvKey: 'peak' });
  m.pair((s, sx) => {
    const n = `ear_${s}`;
    m.bone(n, 'head', mirP(sx, [hw / 2 - 1, hy + hh - 0.5, z0 + 3]), mirR(sx, [-8, 0, 40]));
    const ex = hw / 2 - 1;
    // big triangular ear: stacked slabs narrowing upward, lilac inner face, a notch cut in the outer edge
    const rows = [[7, 2.8, 0], [6, 2.6, 2.8], [4.6, 2.4, 5.4], [3, 2.2, 7.8], [1.6, 2, 10]];
    rows.forEach(([w, h, y], i) => {
      const notch = i === 2;
      m.cube(n, mir(sx, { from: [ex - w / 2 + (notch ? 0.8 : 0), hy + hh - 0.5 + y, z0 + 2.2], size: [w - (notch ? 0.8 : 0), h, 1.6], paint: fur(S, { belly: (p, nn, f) => f === 'north' && Math.abs(p[0] - sx * ex) < w / 2 - 0.7, bellyColor: lilac }), uvKey: `earr${i}` }));
    });
  });
  // tail: long, thick at the base, rising in an S with a gold slash near the tip
  let [x, y, z] = [0, legH + 1.5, 2.2], parent = 'body';
  const segs = [[4.2, 3, 8], [4.2, 2.6, 22], [4, 2.4, 30], [3.6, 2.2, 22], [3.4, 2.2, -14], [3.2, 2.4, -36]];
  segs.forEach(([len, th, rot], i) => {
    const name = i === 0 ? 'tail' : `tail${i + 1}`;
    m.bone(name, parent, [x, y, z], [rot, 0, 0]);
    m.cube(name, { from: [x - th / 2, y - th / 2, z - 0.4], size: [th, th, len + 0.4], paint: fur(S, { zone: 'tail' }), uvKey: `tl${i}` });
    if (i === 4) m.cube(name, { from: [x - th / 2 - 0.1, y - 0.6, z + 0.4], size: [th + 0.2, 1.2, 2.6], rot: [-30, 0, 0], pivot: [x, y, z + 1.6], paint: { mat: 'crystal', color: 'accent', glow: 0.5 }, faces: ['east', 'west', 'up'], uvKey: 'slash' });
    parent = name;
    z += len;
  });
  // flared tail end
  m.bone('tail_tip', parent, [x, y, z]);
  m.cube('tail_tip', { from: [x - 1.4, y - 1.2, z - 0.4], size: [2.8, 2.6, 2.4], paint: fur(S), uvKey: 'ttip' });
  return { seatY: legH + 11, legH, stride: 7, kind: 'biped' };
}


// =====================================================================================================
// Rhinorush: a low, armoured brawler rhino. Barrel body with plated shoulders and hips, a long broad
// muzzle carrying a big forward-curved nose horn (and a second smaller one), small fierce eyes under a
// heavy brow, little cupped ears, thick pillar legs with wrapped fighting tape and three-toed feet.
function rhinorush(m, S) {
  S.k = 1;
  const legH = 7, bw = 13, bh = 11, bl = 22, y0 = legH - 1;
  const PLATE = 'secondary';
  m.bone('body', 'root', [0, legH + bh / 2, 0]);
  const hide = (extra = {}) => ({ mat: 'skin', zone: 'body', pattern: false, smooth: false, belly: (p, n, f) => f === 'down', bellyColor: 'secondary', ...extra });
  // chest (front, taller with a shoulder hump) and hips (rear, a bit narrower)
  rbox(m, 'body', [-bw / 2, y0, -bl / 2], [bw, bh, 13], hide(), { bevel: 1 });
  rbox(m, 'body', [-(bw - 1) / 2, y0 + 0.5, 1.5], [bw - 1, bh - 1, bl / 2 - 1.5], hide(), { bevel: 1 });
  rbox(m, 'body', [-4.5, y0 + bh - 1, -bl / 2 + 2], [9, 3, 8], hide(), { bevel: 1, uvKey: 'hump' });
  // armour plates: shoulder saddle and hip saddle in a lighter, rocky tone with a dark seam
  const plate = { mat: 'rock', color: PLATE, pattern: false };
  rbox(m, 'body', [-bw / 2 - 0.6, y0 + 3, -bl / 2 + 1.5], [bw + 1.2, bh - 1.5, 6], plate, { bevel: 1, uvKey: 'splate' });
  rbox(m, 'body', [-(bw - 1) / 2 - 0.6, y0 + 3.5, bl / 2 - 6.5], [bw - 1 + 1.2, bh - 2.5, 5.5], plate, { bevel: 1, uvKey: 'hplate' });
  // three red dorsal studs down the spine
  for (const [i, z] of [[0, -6], [1, -1], [2, 4]]) m.cube('body', { from: [-1, y0 + bh + (i === 0 ? 2 : 0) - 0.2, z], size: [2, 2 - i * 0.4, 2.4], paint: { mat: 'rock', color: 'accent', pattern: false }, uvKey: `stud${i}` });
  // legs: thick pillars, red fighting tape on the front pair, three toes
  for (const [fb, z] of [['f', -bl / 2 + 4], ['b', bl / 2 - 4]]) m.pair((sd, sx) => {
    const n = `leg_${fb}${sd}`, lx = bw / 2 - 2.6, lw = 4.6;
    m.bone(n, 'body', mirP(sx, [lx, legH + 1, z]));
    rbox(m, n, mir(sx, { from: [lx - lw / 2, 0, z - lw / 2], size: [lw, legH + 2, lw] }).from, [lw, legH + 2, lw], hide({ zone: 'limb' }), { bevel: 1, flatBottom: true, uvKey: 'leg' });
    if (fb === 'f') for (const y of [2.2, 4]) m.cube(n, mir(sx, { from: [lx - lw / 2 - 0.25, y, z - lw / 2 - 0.25], size: [lw + 0.5, 1.1, lw + 0.5], paint: { mat: 'skin', color: 'accent', pattern: false }, faces: ['north', 'east', 'west', 'south'], uvKey: 'tape' }));
    for (const dx of [-1.4, 0, 1.4]) m.cube(n, mir(sx, { from: [lx + dx - 0.6, 0, z - lw / 2 - 0.7], size: [1.2, 1.1, 1.2], paint: { mat: 'ivory', color: 'detail' }, uvKey: 'toe' }));
  });
  // head: big, low and long, angled slightly down
  const hw = 9, hh = 8, hd = 8, hz = -bl / 2 - hd + 2, hy = y0 + 3;
  const look = S.look;
  S.look = { ...look, ears: 'none', head_extra: 'none', eyes: 'fierce', mouth: 'neutral', cheeks: false, pattern: 'plain' };
  S.muzzleColor = 'primary';
  const { hb } = buildHead(m, S, { parent: 'body', pivot: [0, hy + hh * 0.6, hz + hd], w: hw, h: hh, d: hd, y0: hy, z0: hz, snout: true, snoutKind: 'flat', snoutLen: 1.2 });
  S.look = look;
  m.byName.get('head').rotation = [10, 0, 0];
  // the muzzle is wide and deep: a broad upper lip block in front of the face (rhino "beak")
  const sz = hz - 5.2;
  rbox(m, 'head', [-3.6, hy, sz - 1.5], [7.2, 4.6, 3], hide({ belly: (p, n, f) => f === 'down' }), { bevel: 1, uvKey: 'lip' });
  for (const sx of [-1, 1]) m.cube('head', { from: [sx > 0 ? 1.2 : -2.2, hy + 2.6, sz - 1.7], size: [1, 0.8, 0.3], paint: { mat: 'skin', color: 'nose', pattern: false }, faces: ['north'], uvKey: 'nostril' });
  // nose horn: three stacked, shrinking blocks curving forward-up; a second smaller horn behind
  m.bone('horn', 'head', [0, hy + 4.4, sz]);
  const horn = (i) => ({ mat: 'ivory', color: i === 2 ? [255, 236, 220] : 'accent', pattern: false });
  [[3.4, 3.2, 0], [2.6, 3, -16], [1.6, 2.8, -30]].reduce((y, [w, h, rx], i) => {
    m.cube('horn', { from: [-w / 2, y, sz - 0.4 - w / 2 + i * 0.6], size: [w, h, w], rot: [rx, 0, 0], pivot: [0, y, sz], paint: horn(i), uvKey: `horn${i}` });
    return y + h * 0.82;
  }, hy + 4.4);
  m.cube('head', { from: [-1.1, hy + hh - 0.4, hz + 1.2], size: [2.2, 2.4, 2.2], rot: [-12, 0, 0], pivot: [0, hy + hh, hz + 2], paint: { mat: 'ivory', color: 'accent', pattern: false }, uvKey: 'horn2' });
  // heavy brow plate over the eyes and little cupped ears on top
  m.cube('head', { from: [-hw / 2 - 0.3, hy + hh - 2.4, hz - 0.6], size: [hw + 0.6, 1.2, 1.4], paint: { mat: 'rock', color: PLATE, pattern: false }, uvKey: 'brow' });
  m.pair((sd, sx) => {
    const n = `ear_${sd}`;
    m.bone(n, 'head', mirP(sx, [hw / 2 - 1, hy + hh, hz + hd - 2.5]), mirR(sx, [0, 0, -20]));
    m.cube(n, mir(sx, { from: [hw / 2 - 2.2, hy + hh - 0.3, hz + hd - 3.3], size: [2.4, 3, 1.6], paint: hide(), uvKey: 'ear' }));
    m.cube(n, mir(sx, { from: [hw / 2 - 1.8, hy + hh + 0.4, hz + hd - 3.45], size: [1.6, 2, 0.2], paint: { mat: 'skin', color: 'accent', pattern: false }, faces: ['north'], uvKey: 'earin' }));
  });
  // short tail with a dark tuft
  m.bone('tail', 'body', [0, y0 + bh - 2.5, bl / 2], [30, 0, 0]);
  m.cube('tail', { from: [-0.7, y0 + bh - 6, bl / 2 - 0.4], size: [1.4, 4, 1.4], paint: hide(), uvKey: 'tail' });
  m.cube('tail', { from: [-1.1, y0 + bh - 8, bl / 2 - 0.8], size: [2.2, 2.4, 2.2], paint: { mat: 'skin', color: 'detail', pattern: false }, uvKey: 'tuft' });
  return { seatY: y0 + bh, bodyLen: bl, legH, stride: legH, kind: 'quad' };
}

export const HERO = { monklet, tuskape, haloback, psylith, rhinorush };
