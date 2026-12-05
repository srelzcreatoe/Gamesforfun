// Rig / attachment checker. Places every cube in rest pose (bone rotations about pivots, cube rotations),
// then verifies with an oriented-box overlap test that
//   1. every cube is connected (through touching cubes) to the main body, and
//   2. every bone's geometry touches the geometry of its ancestor chain, so it stays attached when animated.
// Also checks left/right mirror symmetry of *_l / *_r bones and of centred bones.
const D2R = Math.PI / 180;

function matMul(a, b) {
  const r = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j];
  return r;
}
const mv = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
function rotZYX(rx, ry, rz) {
  // three.js space: x flipped, rotations (-rx, -ry, rz), order ZYX -> M = Rz*Ry*Rx
  const a = -rx * D2R, b = -ry * D2R, c = rz * D2R;
  const Rx = [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
  const Ry = [Math.cos(b), 0, Math.sin(b), 0, 1, 0, -Math.sin(b), 0, Math.cos(b)];
  const Rz = [Math.cos(c), -Math.sin(c), 0, Math.sin(c), Math.cos(c), 0, 0, 0, 1];
  return matMul(Rz, matMul(Ry, Rx));
}
const T = (p) => [-p[0], p[1], p[2]];

/** World transform of each bone: {R, t} so that world = R*local + t (three space). */
function boneTransforms(model, extraRot = {}) {
  const out = new Map();
  for (const b of model.bones) {
    const par = b.parent ? out.get(b.parent) : { R: I3, t: [0, 0, 0] };
    const rot = (extraRot[b.name] || [0, 0, 0]).map((v, i) => v + (b.rotation[i] || 0));
    const Rl = rotZYX(...rot);
    const pv = T(b.pivot);
    // local transform: x -> pv + Rl*(x - pv)
    const R = matMul(par.R, Rl);
    const tl = pv.map((v, i) => v - mv(Rl, pv)[i]);
    const t = mv(par.R, tl).map((v, i) => v + par.t[i]);
    out.set(b.name, { R, t });
  }
  return out;
}

/** Oriented boxes for all cubes. */
export function placedCubes(model, extraRot) {
  const tr = boneTransforms(model, extraRot);
  const boxes = [];
  for (const b of model.bones) {
    const { R, t } = tr.get(b.name);
    b.cubes.forEach((c, i) => {
      const inf = c.inflate || 0;
      const size = c.size.map((v) => Math.max(0.001, v + 2 * inf));
      const from = c.from.map((v) => v - inf);
      // centre in three space
      let ctr = T([from[0] + size[0] / 2, from[1] + size[1] / 2, from[2] + size[2] / 2]);
      let Rc = I3;
      if (c.rot && c.rot.some((v) => v)) {
        const cp = T(c.pivot || [c.from[0] + c.size[0] / 2, c.from[1] + c.size[1] / 2, c.from[2] + c.size[2] / 2]);
        Rc = rotZYX(...c.rot);
        ctr = mv(Rc, ctr.map((v, k) => v - cp[k])).map((v, k) => v + cp[k]);
      }
      const Rw = matMul(R, Rc);
      const cw = mv(R, ctr).map((v, k) => v + t[k]);
      const axes = [0, 1, 2].map((k) => [Rw[k], Rw[3 + k], Rw[6 + k]]);
      boxes.push({ bone: b.name, idx: i, c: cw, ax: axes, h: size.map((v) => v / 2), cube: c });
    });
  }
  return boxes;
}

function overlap(A, B, tol) {
  const axes = [...A.ax, ...B.ax];
  for (const a of A.ax) for (const b of B.ax) {
    const cx = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const l = Math.hypot(...cx);
    if (l > 1e-6) axes.push(cx.map((v) => v / l));
  }
  const d = A.c.map((v, i) => B.c[i] - v);
  for (const L of axes) {
    const ra = A.h.reduce((s, h, i) => s + h * Math.abs(A.ax[i][0] * L[0] + A.ax[i][1] * L[1] + A.ax[i][2] * L[2]), 0);
    const rb = B.h.reduce((s, h, i) => s + h * Math.abs(B.ax[i][0] * L[0] + B.ax[i][1] * L[1] + B.ax[i][2] * L[2]), 0);
    if (Math.abs(d[0] * L[0] + d[1] * L[1] + d[2] * L[2]) > ra + rb + tol) return false;
  }
  return true;
}

const FLOATING_OK = /^(halo|aura)/;
const FACE = /^(eye|pupil|lid|brow)_/;

export function checkModel(model, opts = {}) {
  const tol = opts.tol ?? 0.15;
  const boxes = placedCubes(model);
  const issues = [];
  const parentOf = new Map(model.bones.map((b) => [b.name, b.parent]));
  const ancestors = (n) => { const a = []; let p = parentOf.get(n); while (p) { a.push(p); p = parentOf.get(p); } return a; };
  // 1. connectivity (union-find)
  const par = boxes.map((_, i) => i);
  const find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      if (overlap(boxes[i], boxes[j], tol)) par[find(i)] = find(j);
  const bodyIdx = boxes.findIndex((b) => b.bone === 'body') >= 0 ? boxes.findIndex((b) => b.bone === 'body') : boxes.findIndex((b) => b.bone === 'head');
  if (bodyIdx >= 0) {
    const main = find(bodyIdx);
    const loose = new Set();
    boxes.forEach((b, i) => { if (find(i) !== main && !FLOATING_OK.test(b.bone)) loose.add(b.bone); });
    for (const b of loose) issues.push({ kind: 'floating', bone: b });
  }
  // 2. each bone touches its ancestor chain
  const byBone = new Map();
  boxes.forEach((b) => { if (!byBone.has(b.bone)) byBone.set(b.bone, []); byBone.get(b.bone).push(b); });
  for (const bn of model.bones) {
    const mine = byBone.get(bn.name);
    if (!mine || !bn.parent || FLOATING_OK.test(bn.name)) continue;
    const anc = ancestors(bn.name).flatMap((a) => byBone.get(a) || []);
    if (!anc.length) continue;
    if (!mine.some((m) => anc.some((a) => overlap(m, a, tol)))) issues.push({ kind: 'detached', bone: bn.name, parent: bn.parent });
  }
  // 3. mirror symmetry
  const near = (a, b, e = 0.02) => Math.abs(a - b) < e;
  const isPaired = (n) => (n.endsWith('r') && model.byName.has(n.slice(0, -1) + 'l')) || (n.endsWith('l') && model.byName.has(n.slice(0, -1) + 'r'));
  for (const bn of model.bones) {
    if (!bn.name.endsWith('r') || !isPaired(bn.name)) continue;
    const m = [null, bn.name.slice(0, -1)];
    const other = model.byName.get(`${m[1]}l`);
    const ok = near(bn.pivot[0], -other.pivot[0]) && near(bn.pivot[1], other.pivot[1]) && near(bn.pivot[2], other.pivot[2]) &&
      near(bn.rotation[0], other.rotation[0]) && near(bn.rotation[1], -other.rotation[1]) && near(bn.rotation[2], -other.rotation[2]) &&
      bn.cubes.length === other.cubes.length &&
      bn.cubes.every((c, i) => { const o = other.cubes[i]; return near(c.from[0], -(o.from[0] + o.size[0])) && near(c.from[1], o.from[1]) && near(c.from[2], o.from[2]) && c.size.every((v, k) => near(v, o.size[k])); });
    if (!ok) issues.push({ kind: 'asymmetric', bone: `${m[1]}r/l` });
  }
  // centred bones: all cubes mirrored within the bone
  for (const bn of model.bones) {
    if (isPaired(bn.name) || /^(seg|tail|tent)/.test(bn.name)) continue;
    if (Math.abs(bn.pivot[0]) > 0.01 && !FACE.test(bn.name)) { issues.push({ kind: 'offcentre', bone: bn.name }); continue; }
    if (FACE.test(bn.name)) continue;
    const key = (c) => `${c.from[1]}|${c.from[2]}|${c.size.join(',')}`;
    for (const c of bn.cubes) {
      if (near(c.from[0], -(c.from[0] + c.size[0]))) {
        const ry = c.rot ? c.rot[1] : 0, rz = c.rot ? c.rot[2] : 0;
        const diamond = (Math.abs(((Math.abs(ry) % 90) - 45)) < 0.01 && near(c.size[0], c.size[2])) || (Math.abs(ry % 90) < 0.01 && Math.abs(rz) < 0.01)
          || (Math.abs(ry) < 0.01 && Math.abs(((Math.abs(rz) % 90) - 45)) < 0.01 && near(c.size[0], c.size[1])); // a square turned 45° on the front is symmetric
        if (Math.abs(ry) < 0.01 && diamond && Math.abs(rz) > 0.01) continue;
        if ((Math.abs(rz) > 0.01 || (Math.abs(ry) > 0.01 && !diamond)) && !near(c.pivot ? c.pivot[0] : 0, 0, 0.01) === false) issues.push({ kind: 'tilted', bone: bn.name });
        continue;
      }
      const twin = bn.cubes.find((o) => o !== c && key(o) === key(c) && near(o.from[0], -(c.from[0] + c.size[0])));
      if (!twin) { issues.push({ kind: 'asymmetric', bone: bn.name }); break; }
    }
  }
  return issues;
}
