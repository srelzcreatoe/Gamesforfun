// Core model representation for Bedrock entity geometry with per-face UVs and a procedural painter.
// Coordinates are Bedrock model space (1 unit = 1 pixel = 1/16 block). Front of the creature is -Z,
// up is +Y. The creature's RIGHT side is -X and its LEFT side is +X (Bedrock renders X mirrored).
import { Img, r1 } from '../lib/util.mjs';

export const FACES = ['north', 'south', 'east', 'west', 'up', 'down'];

export class Model {
  constructor(id) {
    this.id = id;
    this.bones = [];
    this.byName = new Map();
    this.locators = {};
  }
  bone(name, parent, pivot, rotation = [0, 0, 0]) {
    if (this.byName.has(name)) throw new Error(`duplicate bone ${name} in ${this.id}`);
    if (parent && !this.byName.has(parent)) throw new Error(`missing parent ${parent} for ${name}`);
    const b = { name, parent, pivot: pivot.map(r1), rotation: rotation.map(r1), cubes: [] };
    this.bones.push(b);
    this.byName.set(name, b);
    return b;
  }
  has(name) {
    return this.byName.has(name);
  }
  /**
   * Add a cube to a bone.
   * opts: from [x,y,z] min corner, size [w,h,d], paint {...}, rot [rx,ry,rz], pivot, inflate,
   * faces (subset of FACES to emit), uvKey (share texture with other cubes of same key+size)
   */
  cube(boneName, opts) {
    const b = this.byName.get(boneName);
    if (!b) throw new Error(`no bone ${boneName}`);
    const size = opts.size.map((v) => Math.max(0, v));
    const c = {
      from: opts.from.map(r1),
      size: size.map(r1),
      paint: opts.paint || { mat: 'skin' },
      rot: opts.rot,
      pivot: opts.pivot,
      inflate: opts.inflate,
      faces: opts.faces || FACES,
      uvKey: opts.uvKey,
      decals: opts.decals || [],
      bone: boneName,
    };
    if (opts.res > 1) c.res = opts.res;
    b.cubes.push(c);
    return c;
  }
  /** Symmetric helper: builds `${name}_r` at -X and `${name}_l` at +X. fn(side, sx, boneName) where sx = -1 right, +1 left */
  pair(fn) {
    fn('r', -1);
    fn('l', 1);
  }
  bounds() {
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const b of this.bones)
      for (const c of b.cubes)
        for (let i = 0; i < 3; i++) {
          mn[i] = Math.min(mn[i], c.from[i]);
          mx[i] = Math.max(mx[i], c.from[i] + c.size[i]);
        }
    return { mn, mx };
  }
}

// ------------------------------------------------------------------------------------------------
// Face geometry: for each face, compute texel grid size and a mapping (u,v)->3D point.
// Conventions (Bedrock coords, viewed from outside the cube, u to the right, v downward):
//   north (-Z): u along +X     south (+Z): u along -X
//   east (x=min side): u along -Z     west (x=max side): u along +Z
//   up: u along -X, v along +Z   down: u along -X, v along +Z
// These mirror Blockbench's Bedrock conventions; textures are symmetric so tiny orientation
// differences between viewers are invisible.
export function faceInfo(c, face) {
  const [x0, y0, z0] = c.from;
  const [w, h, d] = c.size;
  const x1 = x0 + w, y1 = y0 + h, z1 = z0 + d;
  // c.res > 1 paints this cube at a finer texel grid (used for the eyes: detailed irises and shines)
  const R = c.res || 1;
  const T = (v) => Math.max(1, Math.round(v * R));
  switch (face) {
    case 'north': return { tw: T(w), th: T(h), n: [0, 0, -1], at: (fu, fv) => [x0 + fu * w, y1 - fv * h, z0], area: w * h };
    case 'south': return { tw: T(w), th: T(h), n: [0, 0, 1], at: (fu, fv) => [x1 - fu * w, y1 - fv * h, z1], area: w * h };
    case 'east': return { tw: T(d), th: T(h), n: [-1, 0, 0], at: (fu, fv) => [x0, y1 - fv * h, z1 - fu * d], area: d * h };
    case 'west': return { tw: T(d), th: T(h), n: [1, 0, 0], at: (fu, fv) => [x1, y1 - fv * h, z0 + fu * d], area: d * h };
    case 'up': return { tw: T(w), th: T(d), n: [0, 1, 0], at: (fu, fv) => [x1 - fu * w, y1, z0 + fv * d], area: w * d };
    case 'down': return { tw: T(w), th: T(d), n: [0, -1, 0], at: (fu, fv) => [x1 - fu * w, y0, z0 + fv * d], area: w * d };
  }
  throw new Error(face);
}

// ------------------------------------------------------------------------------------------------
// UV packing (shelf packer) + painting
export function packAndPaint(model, painter) {
  const rects = [];
  const shared = new Map();
  for (const b of model.bones)
    for (const c of b.cubes) {
      c.uv = {};
      for (const f of c.faces) {
        const fi = faceInfo(c, f);
        // skip faces of zero area along a zero-size axis
        if (fi.area <= 0.0001) continue;
        const key = c.uvKey ? `${c.uvKey}|${c.size.join(',')}|${c.res || 1}|${f}` : null;
        if (key && shared.has(key)) {
          c.uv[f] = shared.get(key);
          continue;
        }
        const r = { w: fi.tw, h: fi.th, cube: c, face: f, fi };
        rects.push(r);
        c.uv[f] = r;
        if (key) shared.set(key, r);
      }
    }
  rects.sort((a, b) => b.h - a.h || b.w - a.w);
  let W = 32;
  const totalArea = rects.reduce((s, r) => s + (r.w + 0) * (r.h + 0), 0);
  while (W * W < totalArea * 1.1) W *= 2;
  for (;;) {
    if (tryPack(rects, W)) break;
    W *= 2;
    if (W > 2048) throw new Error(`texture too large for ${model.id}`);
  }
  // shrink height to the used extent, rounded up to power of two
  let usedH = 0;
  for (const r of rects) usedH = Math.max(usedH, r.y + r.h);
  let H = 16;
  while (H < usedH) H *= 2;
  H = Math.min(Math.max(H, 16), W);
  const img = new Img(W, H);
  for (const r of rects) painter(img, r);
  // apply decals after base paint
  for (const r of rects) {
    for (const dcl of r.cube.decals || []) {
      if (dcl.face !== r.face) continue;
      dcl.draw({
        w: r.w,
        h: r.h,
        set: (x, y, col, a = 255) => {
          if (x < 0 || y < 0 || x >= r.w || y >= r.h) return;
          img.set(r.x + x, r.y + y, col, a);
        },
        get: (x, y) => img.get(r.x + x, r.y + y),
      });
    }
  }
  return { img, W, H };
}

function tryPack(rects, W) {
  // simple skyline: rows (shelves)
  let x = 0, y = 0, rowH = 0;
  for (const r of rects) {
    if (r.w > W) return false;
    if (x + r.w > W) {
      x = 0;
      y += rowH;
      rowH = 0;
    }
    r.x = x;
    r.y = y;
    x += r.w;
    rowH = Math.max(rowH, r.h);
  }
  return y + rowH <= W;
}

// ------------------------------------------------------------------------------------------------
export function toGeometryJSON(model, identifier, W, H) {
  const { mn, mx } = model.bounds();
  const ext = Math.max(Math.abs(mn[0]), Math.abs(mx[0]), Math.abs(mn[2]), Math.abs(mx[2]));
  const bones = model.bones.map((b) => {
    const o = { name: b.name };
    if (b.parent) o.parent = b.parent;
    o.pivot = b.pivot;
    if (b.rotation.some((v) => v !== 0)) o.rotation = b.rotation;
    if (b.cubes.length) {
      o.cubes = b.cubes.map((c) => {
        const cc = { origin: c.from, size: c.size };
        if (c.inflate) cc.inflate = c.inflate;
        if (c.rot && c.rot.some((v) => v !== 0)) {
          cc.pivot = (c.pivot || [c.from[0] + c.size[0] / 2, c.from[1] + c.size[1] / 2, c.from[2] + c.size[2] / 2]).map(r1);
          cc.rotation = c.rot.map(r1);
        }
        cc.uv = {};
        for (const [f, r] of Object.entries(c.uv)) cc.uv[f] = { uv: [r.x, r.y], uv_size: [r.w, r.h] };
        return cc;
      });
    }
    if (model.locators[b.name]) o.locators = model.locators[b.name];
    return o;
  });
  return {
    format_version: '1.16.0',
    'minecraft:geometry': [
      {
        description: {
          identifier,
          texture_width: W,
          texture_height: H,
          visible_bounds_width: r1(Math.ceil(((ext * 2) / 16 + 1.5) * 2) / 2),
          visible_bounds_height: r1(Math.ceil(((mx[1] - Math.min(0, mn[1])) / 16 + 1.5) * 2) / 2),
          visible_bounds_offset: [0, r1((mx[1] + mn[1]) / 32), 0],
        },
        bones,
      },
    ],
  };
}

// ------------------------------------------------------------------------------------------------
// Shape helpers

/**
 * Rounded (bevelled) box built from intersecting cubes, the classic way to get soft, toy-like
 * silhouettes out of boxes. bevel 1 = 1px chamfer on every edge (3 cubes), bevel 2 = two-step
 * rounding (4 cubes). Coplanar overlaps always lie inside another cube, so nothing z-fights.
 * Returns { front, cubes, panel } where front is the cube carrying the front (-Z) face and
 * panel is that face's rectangle {x0,w,y0,h,z0}.
 */
export function rbox(m, bone, from, size, paint, opts = {}) {
  const [x0, y0, z0] = from;
  const [w, h, d] = size;
  const auto = Math.min(w, h, d) >= 13 ? 2 : Math.min(w, h, d) >= 5 ? 1 : 0;
  const b = Math.max(0, Math.min(opts.bevel ?? auto, Math.floor((Math.min(w, h, d) - 1) / 2)));
  const extra = { decals: opts.decals, uvKey: opts.uvKey };
  const cubes = [];
  const add = (f, s, p = paint, faces) => { const c = m.cube(bone, { from: f, size: s, paint: p, faces, ...extra, decals: undefined }); cubes.push(c); return c; };
  if (b === 0) {
    const c = m.cube(bone, { from, size, paint, decals: opts.decals, uvKey: opts.uvKey });
    return { front: c, cubes: [c], panel: { x0, w, y0, h, z0 }, bevel: 0 };
  }
  const bottom = opts.flatBottom ? 0 : b; // keep the underside flat (sits on legs / ground)
  add([x0, y0 + bottom, z0 + b], [w, h - b - bottom, d - 2 * b]);                 // X slab
  add([x0 + b, y0, z0 + b], [w - 2 * b, h, d - 2 * b]);                             // Y slab
  const front = m.cube(bone, { from: [x0 + b, y0 + bottom, z0], size: [w - 2 * b, h - b - bottom, d], paint, decals: opts.decals, uvKey: opts.uvKey }); // Z slab (face)
  cubes.push(front);
  if (b >= 2) add([x0 + 1, y0 + (bottom ? 1 : 0), z0 + 1], [w - 2, h - 1 - (bottom ? 1 : 0), d - 2]);
  // dome: soft stepped cap(s) on top for round, squishy creatures
  let domes = 0;
  for (let i = 1; i <= (opts.dome || 0); i++) {
    const ins = b + 1 + i;
    if (w - 2 * ins < 3 || d - 2 * ins < 3) break;
    add([x0 + ins, y0 + h + i - 1, z0 + ins], [w - 2 * ins, 1, d - 2 * ins]);
    domes = i;
  }
  return { domes, front, cubes, panel: { x0: x0 + b, w: w - 2 * b, y0: y0 + bottom, h: h - b - bottom, z0 }, bevel: b };
}

/** Mirror cube options defined for the creature's LEFT side (+X) to the right side when sx < 0. */
export function mir(sx, o) {
  if (sx > 0) return o;
  const r = { ...o };
  r.from = [-(o.from[0] + o.size[0]), o.from[1], o.from[2]];
  if (o.rot) r.rot = [o.rot[0], -o.rot[1], -o.rot[2]];
  if (o.pivot) r.pivot = [-o.pivot[0], o.pivot[1], o.pivot[2]];
  return r;
}
/** Mirror a bone pivot / rotation defined for the left side. */
export const mirP = (sx, p) => (sx > 0 ? p : [-p[0], p[1], p[2]]);
export const mirR = (sx, r) => (sx > 0 ? r : [r[0], -r[1], -r[2]]);

/** Rotate a Bedrock-space vector by a Bedrock cube/bone rotation [rx, ry, rz] (degrees), matching the engine. */
export function rotVec(rot, v) {
  const D = Math.PI / 180, a = -rot[0] * D, b = -rot[1] * D, c = rot[2] * D;
  let [x, y, z] = [-v[0], v[1], v[2]];
  [y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
  [x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)];
  [x, y] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)];
  return [-x, y, z];
}
