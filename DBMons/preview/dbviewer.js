// Minimal Bedrock entity renderer for three.js: geometry (per-face UV), emissive-alpha textures,
// bone hierarchy and Molang-driven animations. Mirrors Blockbench's Bedrock conventions:
// three.x = -bedrock.x, rotations become (-rx, -ry, rz) with Euler order ZYX.
import * as THREE from 'three';

const D2R = Math.PI / 180;

/** img: opaque colour image; emiImg: emissive image (black = no glow). Browsers premultiply alpha,
 * so the generator writes these two preview maps instead of the game's alpha-encoded texture. */
export function loadTextureCanvas(img, emiImg) {
  const w = img.width, h = img.height;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const col = g.getImageData(0, 0, w, h);
  let emi;
  if (emiImg) { g.clearRect(0, 0, w, h); g.drawImage(emiImg, 0, 0); emi = g.getImageData(0, 0, w, h); }
  else { emi = g.createImageData(w, h); for (let i = 3; i < emi.data.length; i += 4) emi.data[i] = 255; }
  const mk = (data) => {
    const cc = document.createElement('canvas'); cc.width = w; cc.height = h;
    cc.getContext('2d').putImageData(data, 0, 0);
    const t = new THREE.CanvasTexture(cc);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;
    return t;
  };
  return { map: mk(col), emissiveMap: mk(emi) };
}

function faceQuad(face, x0, x1, y0, y1, z0, z1) {
  // returns [TL, TR, BL, BR] positions and normal in three space (x already mirrored, x0<x1)
  switch (face) {
    case 'north': return { v: [[x1, y1, z0], [x0, y1, z0], [x1, y0, z0], [x0, y0, z0]], n: [0, 0, -1] };
    case 'south': return { v: [[x0, y1, z1], [x1, y1, z1], [x0, y0, z1], [x1, y0, z1]], n: [0, 0, 1] };
    case 'east': return { v: [[x1, y1, z1], [x1, y1, z0], [x1, y0, z1], [x1, y0, z0]], n: [1, 0, 0] };
    case 'west': return { v: [[x0, y1, z0], [x0, y1, z1], [x0, y0, z0], [x0, y0, z1]], n: [-1, 0, 0] };
    case 'up': return { v: [[x0, y1, z0], [x1, y1, z0], [x0, y1, z1], [x1, y1, z1]], n: [0, 1, 0] };
    case 'down': return { v: [[x0, y0, z0], [x1, y0, z0], [x0, y0, z1], [x1, y0, z1]], n: [0, -1, 0] };
  }
}

function cubeGeometry(cube, origin, W, H) {
  // origin: point (three space) the vertices are relative to
  const inf = cube.inflate || 0;
  const [bx, by, bz] = cube.origin, [w, h, d] = cube.size;
  const x0 = -(bx + w) - inf, x1 = -bx + inf;
  const y0 = by - inf, y1 = by + h + inf, z0 = bz - inf, z1 = bz + d + inf;
  const pos = [], nor = [], uv = [], idx = [];
  for (const [face, f] of Object.entries(cube.uv || {})) {
    const q = faceQuad(face, x0, x1, y0, y1, z0, z1);
    const [u, v] = f.uv, [uw, vh] = f.uv_size;
    const uvs = [[u, v], [u + uw, v], [u, v + vh], [u + uw, v + vh]];
    const base = pos.length / 3;
    for (let i = 0; i < 4; i++) {
      pos.push(q.v[i][0] - origin[0], q.v[i][1] - origin[1], q.v[i][2] - origin[2]);
      nor.push(...q.n);
      uv.push(uvs[i][0] / W, uvs[i][1] / H);
    }
    idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Build a rig from a Bedrock geometry JSON object. */
export function buildRig(geoJson, tex) {
  const geo = geoJson['minecraft:geometry'][0];
  const W = geo.description.texture_width, H = geo.description.texture_height;
  const mat = new THREE.MeshLambertMaterial({ map: tex.map, emissiveMap: tex.emissiveMap, emissive: 0xffffff, side: THREE.DoubleSide });
  const root = new THREE.Group();
  const bones = {};
  for (const b of geo.bones) {
    const g = new THREE.Group();
    g.name = b.name;
    const piv = [-b.pivot[0], b.pivot[1], b.pivot[2]];
    const rot = b.rotation || [0, 0, 0];
    bones[b.name] = { g, piv, rot, parent: b.parent, data: b };
    for (const c of b.cubes || []) {
      if (c.rotation) {
        const cp = [-c.pivot[0], c.pivot[1], c.pivot[2]];
        const cg = new THREE.Group();
        cg.position.set(cp[0] - piv[0], cp[1] - piv[1], cp[2] - piv[2]);
        cg.rotation.order = 'ZYX';
        cg.rotation.set(-c.rotation[0] * D2R, -c.rotation[1] * D2R, c.rotation[2] * D2R);
        cg.add(new THREE.Mesh(cubeGeometry(c, cp, W, H), mat));
        g.add(cg);
      } else {
        g.add(new THREE.Mesh(cubeGeometry(c, piv, W, H), mat));
      }
    }
  }
  for (const [name, b] of Object.entries(bones)) {
    const parent = b.parent ? bones[b.parent] : null;
    const pp = parent ? parent.piv : [0, 0, 0];
    b.base = [b.piv[0] - pp[0], b.piv[1] - pp[1], b.piv[2] - pp[2]];
    b.g.position.set(...b.base);
    b.g.rotation.order = 'ZYX';
    (parent ? parent.g : root).add(b.g);
  }
  return { root, bones, geo };
}

// ------------------------------------------------------------------------------------- Molang
const fnCache = new Map();
export function molang(expr) {
  if (typeof expr === 'number') return () => expr;
  if (fnCache.has(expr)) return fnCache.get(expr);
  let js = String(expr).toLowerCase();
  js = js.replace(/\b(query|q)\./g, 'Q.').replace(/\b(variable|v)\./g, 'V.').replace(/\b(temp|t)\./g, 'V.').replace(/\bmath\./g, 'M.');
  js = js.replace(/q\.property\(\s*'([^']+)'\s*\)/gi, "Q.property('$1')");
  let f;
  try {
    // eslint-disable-next-line no-new-func
    f = new Function('Q', 'V', 'M', `return (${js});`);
  } catch (e) {
    console.error('molang parse error', expr, js);
    f = () => 0;
  }
  fnCache.set(expr, f);
  return f;
}
export const MATH = {
  sin: (d) => Math.sin(d * D2R), cos: (d) => Math.cos(d * D2R), abs: Math.abs, clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  min: Math.min, max: Math.max, pow: Math.pow, sqrt: Math.sqrt, floor: Math.floor, ceil: Math.ceil, round: Math.round, mod: (a, b) => a % b,
  lerp: (a, b, t) => a + (b - a) * t, pi: Math.PI, random: (a, b) => a + Math.random() * (b - a), trunc: Math.trunc, exp: Math.exp,
  hermite_blend: (t) => 3 * t * t - 2 * t * t * t, die_roll: () => 0, atan2: (y, x) => Math.atan2(y, x) / D2R,
};

function evalVec(v, Q, V) {
  if (typeof v === 'number') return [v, v, v];
  if (!Array.isArray(v)) v = [v, v, v];
  return v.map((e) => (typeof e === 'number' ? e : molang(e)(Q, V, MATH)));
}
function sampleChannel(ch, t, Q, V) {
  if (Array.isArray(ch) || typeof ch !== 'object') return evalVec(ch, Q, V);
  const keys = Object.keys(ch).map(Number).sort((a, b) => a - b);
  const val = (k) => {
    let v = ch[String(k)] ?? ch[k.toFixed(1)] ?? ch[Object.keys(ch).find((kk) => Number(kk) === k)];
    if (v && !Array.isArray(v) && typeof v === 'object') v = v.post || v.pre;
    return evalVec(v, Q, V);
  };
  if (t <= keys[0]) return val(keys[0]);
  if (t >= keys[keys.length - 1]) return val(keys[keys.length - 1]);
  for (let i = 0; i < keys.length - 1; i++) {
    if (t >= keys[i] && t <= keys[i + 1]) {
      const a = val(keys[i]), b = val(keys[i + 1]);
      const f = (t - keys[i]) / (keys[i + 1] - keys[i] || 1);
      return a.map((x, j) => x + (b[j] - x) * f);
    }
  }
  return [0, 0, 0];
}

/**
 * Apply a list of animations: [{anim, time, weight}] where anim is a Bedrock animation object.
 * Q: query values (life_time, modified_distance_moved, ...). Rotation/position channels add up; scale multiplies.
 */
export function applyAnims(rig, list, Q) {
  const acc = {};
  for (const name of Object.keys(rig.bones)) acc[name] = { r: [0, 0, 0], p: [0, 0, 0], s: [1, 1, 1] };
  for (const { anim, time, weight = 1 } of list) {
    if (!anim) continue;
    const len = anim.animation_length || 0;
    let t = time;
    if (anim.loop === true && len > 0) t = time % len;
    else if (len > 0) t = Math.min(time, len);
    const QQ = { ...Q, anim_time: t };
    // v.seed staggers the idle fidgets per creature in game; previews use a seed at which no fidget
    // (head turn, preen, wing stretch ...) and no blink is running in the first ~0.6 s, so stills
    // and portraits show the creature at rest
    const V = new Proxy({ seed: 52.1 }, { get: (o, k) => (k in o ? o[k] : 0) });
    for (const [bn, chs] of Object.entries(anim.bones || {})) {
      const a = acc[bn];
      if (!a) continue;
      if (chs.rotation !== undefined) { const r = sampleChannel(chs.rotation, t, QQ, V); for (let i = 0; i < 3; i++) a.r[i] += r[i] * weight; }
      if (chs.position !== undefined) { const p = sampleChannel(chs.position, t, QQ, V); for (let i = 0; i < 3; i++) a.p[i] += p[i] * weight; }
      if (chs.scale !== undefined) { const s = sampleChannel(chs.scale, t, QQ, V); for (let i = 0; i < 3; i++) a.s[i] *= 1 + (s[i] - 1) * weight; }
    }
  }
  for (const [name, b] of Object.entries(rig.bones)) {
    const a = acc[name];
    b.g.rotation.set(-(b.rot[0] + a.r[0]) * D2R, -(b.rot[1] + a.r[1]) * D2R, (b.rot[2] + a.r[2]) * D2R);
    b.g.position.set(b.base[0] - a.p[0], b.base[1] + a.p[1], b.base[2] + a.p[2]);
    b.g.scale.set(a.s[0], a.s[1], a.s[2]);
  }
}

export function makeScene(renderer, { background = null } = {}) {
  const scene = new THREE.Scene();
  if (background) scene.background = new THREE.Color(background);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a9a, 1.55));
  const sun = new THREE.DirectionalLight(0xffffff, 1.15);
  sun.position.set(-0.6, 1.4, -1.0);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35);
  fill.position.set(1, 0.3, 1);
  scene.add(fill);
  return scene;
}

export { THREE };
