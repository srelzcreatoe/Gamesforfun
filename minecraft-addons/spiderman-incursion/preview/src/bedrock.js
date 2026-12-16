// Minimal Bedrock geometry loader for three.js.
// Converts Bedrock file space (model faces -Z, right arm on -X) into a
// render space where X is mirrored, matching how the game draws models.
import * as THREE from 'three';

const D2R = Math.PI / 180;

export function rotToRender(r) {
  return [-(r[0] || 0) * D2R, -(r[1] || 0) * D2R, (r[2] || 0) * D2R];
}

function boxFaces(c, tw, th, inflate) {
  const [ox, oy, oz] = c.origin;
  const [sx, sy, sz] = c.size;
  const inf = inflate;
  // render-space bounds (x mirrored)
  const xmin = -(ox + sx) - inf, xmax = -ox + inf;
  const ymin = oy - inf, ymax = oy + sy + inf;
  const zmin = oz - inf, zmax = oz + sz + inf;
  const faces = [];
  const P = {
    north: [[xmax, ymax, zmin], [xmin, ymax, zmin], [xmin, ymin, zmin], [xmax, ymin, zmin]],
    south: [[xmin, ymax, zmax], [xmax, ymax, zmax], [xmax, ymin, zmax], [xmin, ymin, zmax]],
    right: [[xmax, ymax, zmax], [xmax, ymax, zmin], [xmax, ymin, zmin], [xmax, ymin, zmax]],
    left: [[xmin, ymax, zmin], [xmin, ymax, zmax], [xmin, ymin, zmax], [xmin, ymin, zmin]],
    up: [[xmax, ymax, zmax], [xmin, ymax, zmax], [xmin, ymax, zmin], [xmax, ymax, zmin]],
    down: [[xmax, ymin, zmin], [xmin, ymin, zmin], [xmin, ymin, zmax], [xmax, ymin, zmax]],
  };
  if (Array.isArray(c.uv)) {
    const [u, v] = c.uv;
    const w = sx, h = sy, d = sz;
    const R = {
      up: [u + d, v, w, d], down: [u + d + w, v, w, d],
      right: [u, v + d, d, h], north: [u + d, v + d, w, h],
      left: [u + d + w, v + d, d, h], south: [u + 2 * d + w, v + d, w, h],
    };
    if (c.mirror) { const t = R.right; R.right = R.left; R.left = t; }
    for (const k of Object.keys(P)) {
      let [x, y, ww, hh] = R[k];
      let uv = [[x, y], [x + ww, y], [x + ww, y + hh], [x, y + hh]];
      if (c.mirror) uv = [uv[1], uv[0], uv[3], uv[2]];
      faces.push({ pos: P[k], uv: uv.map(([a, b]) => [a / tw, b / th]) });
    }
  } else {
    // per-face uv: Bedrock east = file +X = render -X ("left" here)
    const map = { north: 'north', south: 'south', east: 'left', west: 'right', up: 'up', down: 'down' };
    for (const [bk, rk] of Object.entries(map)) {
      const f = c.uv[bk];
      if (!f) continue;
      const [x, y] = f.uv, [ww, hh] = f.uv_size;
      const uv = [[x, y], [x + ww, y], [x + ww, y + hh], [x, y + hh]];
      faces.push({ pos: P[rk], uv: uv.map(([a, b]) => [a / tw, b / th]) });
    }
  }
  return faces;
}

function cubeGeometry(c, tw, th, boneInflate) {
  const faces = boxFaces(c, tw, th, (c.inflate ?? boneInflate ?? 0));
  const pos = [], uv = [], idx = [], nrm = [];
  let n = 0;
  for (const f of faces) {
    const [a, b, cc, d] = f.pos.map((p) => new THREE.Vector3(...p));
    const normal = new THREE.Vector3().subVectors(d, a).cross(new THREE.Vector3().subVectors(b, a)).normalize();
    for (let k = 0; k < 4; k++) {
      pos.push(...f.pos[k]);
      uv.push(...f.uv[k]);
      nrm.push(normal.x, normal.y, normal.z);
    }
    idx.push(n, n + 3, n + 1, n + 1, n + 3, n + 2);
    n += 4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

export async function loadTexture(url, { emissive = false } = {}) {
  const img = await new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const ctx = cv.getContext('2d');
  ctx.drawImage(img, 0, 0);
  let emis = null;
  if (emissive) {
    const data = ctx.getImageData(0, 0, cv.width, cv.height);
    const e = ctx.createImageData(cv.width, cv.height);
    for (let k = 0; k < data.data.length; k += 4) {
      const a = data.data[k + 3];
      const glow = 1 - a / 255;
      e.data[k] = data.data[k] * glow; e.data[k + 1] = data.data[k + 1] * glow; e.data[k + 2] = data.data[k + 2] * glow; e.data[k + 3] = 255;
      data.data[k + 3] = 255;
    }
    ctx.putImageData(data, 0, 0);
    const ec = document.createElement('canvas');
    ec.width = cv.width; ec.height = cv.height;
    ec.getContext('2d').putImageData(e, 0, 0);
    emis = new THREE.CanvasTexture(ec);
    for (const t of [emis]) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, emis };
}

export async function fetchJSON(url) {
  const r = await fetch(url);
  const t = await r.text();
  return JSON.parse(t.replace(/^\s*\/\/.*$/gm, ''));
}

// Build a model. Returns { root, bones: {name: Object3D} }
export function buildModel(geoJson, texInfo, opts = {}) {
  const g = geoJson['minecraft:geometry'][0];
  const tw = g.description.texture_width, th = g.description.texture_height;
  const mat = new THREE.MeshLambertMaterial({
    map: texInfo.tex,
    transparent: false,
    alphaTest: 0.5,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (texInfo.emis) {
    mat.emissiveMap = texInfo.emis;
    mat.emissive = new THREE.Color(0xffffff);
  }
  const root = new THREE.Group();
  const bones = {};
  const byName = {};
  for (const b of g.bones) byName[b.name] = b;
  for (const b of g.bones) {
    const pivot = b.pivot || [0, 0, 0];
    const holder = new THREE.Group(); // positioned at pivot (render space)
    holder.name = b.name;
    holder.userData.pivot = new THREE.Vector3(-pivot[0], pivot[1], pivot[2]);
    const r = rotToRender(b.rotation || [0, 0, 0]);
    holder.userData.baseRot = new THREE.Euler(r[0], r[1], r[2], 'ZYX');
    holder.rotation.copy(holder.userData.baseRot);
    holder.userData.anim = new THREE.Euler(0, 0, 0, 'ZYX');
    const content = new THREE.Group();
    content.position.copy(holder.userData.pivot).multiplyScalar(-1);
    holder.add(content);
    holder.userData.content = content;
    for (const c of b.cubes || []) {
      const geom = cubeGeometry(c, tw, th, b.inflate);
      const mesh = new THREE.Mesh(geom, mat);
      if (c.rotation) {
        const cp = c.pivot || [0, 0, 0];
        const piv = new THREE.Vector3(-cp[0], cp[1], cp[2]);
        const rr = rotToRender(c.rotation);
        const pg = new THREE.Group();
        pg.position.copy(piv);
        pg.rotation.copy(new THREE.Euler(rr[0], rr[1], rr[2], 'ZYX'));
        mesh.position.copy(piv).multiplyScalar(-1);
        pg.add(mesh);
        content.add(pg);
      } else {
        content.add(mesh);
      }
    }
    bones[b.name] = holder;
  }
  for (const b of g.bones) {
    const holder = bones[b.name];
    const parent = b.parent && bones[b.parent];
    if (parent) {
      // position relative to parent pivot
      holder.position.copy(holder.userData.pivot).sub(parent.userData.pivot);
      parent.add(holder);
    } else {
      holder.position.copy(holder.userData.pivot);
      root.add(holder);
    }
  }
  root.scale.setScalar(1 / 16);
  return { root, bones, material: mat };
}

// Set bone rotation in Bedrock animation convention (degrees)
export function poseBone(model, name, rot = [0, 0, 0], pos = null, scale = null) {
  const b = model.bones[name];
  if (!b) return;
  const base = b.userData.baseRot;
  const r = rotToRender(rot);
  b.rotation.set(base.x + r[0], base.y + r[1], base.z + r[2], 'ZYX');
  if (pos) {
    const parentPivot = b.parent && b.parent.userData && b.parent.userData.pivot ? b.parent.userData.pivot : new THREE.Vector3();
    const p = b.userData.pivot.clone().sub(b.parent && b.parent.userData.pivot ? parentPivot : new THREE.Vector3());
    b.position.set(p.x - pos[0], p.y + pos[1], p.z + pos[2]);
  }
  if (scale != null) b.scale.setScalar(scale);
}
