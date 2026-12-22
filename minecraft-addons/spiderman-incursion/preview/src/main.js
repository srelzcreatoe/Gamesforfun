// Preview renderer: loads the add-on's real models + textures and renders
// scenes for screenshots / videos. Driven by preview/capture.mjs.
import * as THREE from 'three';
import { Fx } from './fx.js';
import { buildModel, loadTexture, fetchJSON, poseBone } from './bedrock.js';
import { buildCity } from './city.js';
import { generateBattleworld } from '../../src/battlegen.ts';
import { generateSite, siteInfo } from '../../src/structgen.ts';
import { Hero, loadAnimations, sample, vanillaBase } from './anim.js';

const RP = '/packs/RP/';
const W = window.innerWidth, H = window.innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const geoCache = {}, texCache = {};
async function geo(name) { return geoCache[name] ??= await fetchJSON(`${RP}models/entity/${name}.geo.json`); }
async function tex(path, emissive = false) { return texCache[path + emissive] ??= await loadTexture(RP + path, { emissive }); }

async function model(geoName, texPath, opts = {}) {
  const m = buildModel(await geo(geoName), await tex(texPath, opts.emissive), opts);
  return m;
}

// A full suit = four attachable pieces sharing the skeleton pose
async function suit(id) {
  const t = await tex(`textures/spidey/suits/${id}.png`);
  const parts = [];
  for (const slot of ['suit_head', 'suit_chest', 'suit_legs', 'suit_feet']) parts.push(buildModel(await geo(slot), t));
  const root = new THREE.Group();
  for (const p of parts) root.add(p.root);
  return {
    root,
    pose(bone, rot, pos) { for (const p of parts) poseBone(p, bone, rot, pos); },
  };
}

function skyBackground(scene, top = '#140a24', bottom = '#3b0f12', stars = true) {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 512;
  const ctx = cv.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 512);
  if (stars) {
    let s = 7;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 600; k++) {
      ctx.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.6})`;
      ctx.fillRect(r() * 1024, r() * 300, 1 + (r() > 0.9), 1 + (r() > 0.9));
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = t;
}

function webLine(a, b, width = 0.035) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geom = new THREE.CylinderGeometry(width, width, len, 5, 1, true);
  const mesh = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ color: 0xf4f6fa }));
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

async function particles(scene, count, box, cell, color, size, seed = 3) {
  const atlas = await tex('textures/spidey/fx.png');
  const t = atlas.tex.clone();
  t.needsUpdate = true;
  t.repeat.set(1 / 8, 1 / 8);
  t.offset.set((cell % 8) / 8, Math.floor(cell / 8) / 8);
  t.flipY = false;
  const pos = new Float32Array(count * 3);
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < count; k++) {
    pos[k * 3] = box[0] + r() * (box[3] - box[0]);
    pos[k * 3 + 1] = box[1] + r() * (box[4] - box[1]);
    pos[k * 3 + 2] = box[2] + r() * (box[5] - box[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ size, map: t, color, transparent: true, alphaTest: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const pts = new THREE.Points(g, m);
  pts.userData.base = pos.slice();
  scene.add(pts);
  return pts;
}

function drift(pts, t, vy = -0.6, sway = 0.4, box) {
  const p = pts.geometry.attributes.position.array, b = pts.userData.base;
  for (let k = 0; k < p.length; k += 3) {
    const h = box[4] - box[1];
    p[k] = b[k] + Math.sin(t * 0.7 + k) * sway;
    p[k + 1] = box[1] + ((b[k + 1] - box[1] + vy * t) % h + h) % h;
    p[k + 2] = b[k + 2] + Math.cos(t * 0.5 + k) * sway;
  }
  pts.geometry.attributes.position.needsUpdate = true;
}

function label(text, x, y, size = 28, color = '#fff') {
  const d = document.createElement('div');
  d.textContent = text;
  Object.assign(d.style, { position: 'fixed', left: x + 'px', top: y + 'px', color, font: `bold ${size}px "Trebuchet MS", sans-serif`, textShadow: '0 2px 0 #000, 0 0 12px rgba(0,0,0,.8)', letterSpacing: '1px', transform: 'translateX(-50%)', whiteSpace: 'nowrap' });
  document.body.appendChild(d);
  return d;
}

// ---------------------------------------------------------------------------
const SCENES = {};

SCENES.suits = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#0c0f1c', '#2a0a10');
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 200);
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.8); key.position.set(-3, 5, -6); scene.add(key);
  const rim = new THREE.DirectionalLight(0xff3344, 2.0); rim.position.set(4, 3, 5); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshLambertMaterial({ color: 0x15161e }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const ids = ['homemade', 'classic', 'bnd', 'black', 'multiverse'];
  const names = ['Homemade', 'Classic (Tobey)', 'Brand New Day (Tom)', 'Symbiote Black', 'Multiverse'];
  const suits = [];
  for (let k = 0; k < ids.length; k++) {
    const s = await suit(ids[k]);
    s.root.position.set((k - 2) * 1.6, 0, Math.abs(k - 2) * 0.45);
    s.root.rotation.y = (k - 2) * 0.16;
    scene.add(s.root);
    suits.push(s);
  }
  const poses = [
    () => { },
    (s) => { s.pose('rightArm', [-20, 0, 25]); s.pose('leftArm', [10, 0, -10]); },
    (s) => { s.pose('rightArm', [0, 0, 35]); s.pose('leftArm', [0, 0, -35]); s.pose('rightLeg', [0, 0, 8]); s.pose('leftLeg', [0, 0, -8]); },
    (s) => { s.pose('rightArm', [-90, 20, 0]); s.pose('head', [8, -15, 0]); },
    (s) => { s.pose('rightArm', [-150, 0, 10]); s.pose('leftArm', [15, 0, -12]); s.pose('rightLeg', [-12, 0, 0]); s.pose('leftLeg', [10, 0, 0]); },
  ];
  suits.forEach((s, k) => poses[k](s));
  const labels = ids.map((_, k) => label(names[k], 0, 0, 16));
  return (t) => {
    const a = Math.sin(t * 0.4) * 0.12;
    cam.position.set(Math.sin(a) * 11, 1.7, -Math.cos(a) * 11);
    cam.lookAt(0, 1.0, 0);
    cam.updateMatrixWorld(); // labels project with this frame's camera
    suits.forEach((s, k) => {
      const base = k === 2 ? 35 : 0;
      if (k === 0) { s.pose('rightArm', [Math.sin(t * 2) * 10, 0, 8]); s.pose('leftArm', [-Math.sin(t * 2) * 10, 0, -8]); }
      if (k === 2) { s.pose('rightArm', [0, 0, base + Math.sin(t * 1.5) * 6]); s.pose('leftArm', [0, 0, -base - Math.sin(t * 1.5) * 6]); }
      const v = new THREE.Vector3(s.root.position.x, 2.35, s.root.position.z).project(cam);
      labels[k].style.left = ((v.x + 1) / 2 * W) + 'px';
      labels[k].style.top = ((1 - v.y) / 2 * H - 30 - (k % 2) * 22) + 'px';
    });
    renderer.render(scene, cam);
  };
};

async function humanoidMob(name, opts = {}) {
  return model(name, `textures/spidey/entity/${name}.png`, opts);
}

SCENES.bosses = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#120818', '#4a1208');
  scene.fog = new THREE.Fog(0x3a1410, 18, 70);
  const cam = new THREE.PerspectiveCamera(34, W / H, 0.1, 300);
  scene.add(new THREE.AmbientLight(0xffe0d0, 1.7));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-4, 8, -8); scene.add(key);
  const fire = new THREE.PointLight(0xff6a1a, 60, 40); fire.position.set(-3, 3, 4); scene.add(fire);
  const fill = new THREE.HemisphereLight(0xffc8a0, 0x553322, 0.9); scene.add(fill);
  // put the fight on the clear stretch of the central avenue (city x 72..79, z 36..51); camera sits inside it
  await buildCity(scene, { origin: [-76, -1, -48], light: true });
  const wol = await humanoidMob('wolverine');
  const dp = await humanoidMob('deadpool');
  const ven = await humanoidMob('venom');
  // camera looks down +z, so screen-left is +x
  wol.root.position.set(1.6, 0, 0); wol.root.rotation.y = 0.35;
  dp.root.position.set(-1.6, 0, 0.2); dp.root.rotation.y = -0.35;
  ven.root.position.set(0, 0, 3.2); ven.root.rotation.y = 0; ven.root.scale.setScalar(1.6 / 16);
  scene.add(wol.root, dp.root, ven.root);
  const embers = await particles(scene, 300, [-12, 0, -10, 12, 10, 10], 3, 0xffaa55, 0.18);
  label('WOLVERINE', W * 0.33, H * 0.82, 26, '#ffd23a');
  label('DEADPOOL', W * 0.67, H * 0.82, 26, '#ff4a4a');
  label('VENOM', W * 0.5, H * 0.09, 26, '#e8eefc');
  return (t) => {
    poseBone(wol, 'rightArm', [-70 + Math.sin(t * 3) * 25, 10, 0]);
    poseBone(wol, 'leftArm', [-40 - Math.sin(t * 3) * 15, -10, 0]);
    poseBone(wol, 'head', [10, 15, 0]);
    poseBone(wol, 'rightLeg', [-20, 0, 0]); poseBone(wol, 'leftLeg', [15, 0, 0]);
    poseBone(dp, 'rightArm', [-100 + Math.sin(t * 2) * 10, -20, 0]);
    poseBone(dp, 'leftArm', [-30, 0, -20]);
    poseBone(dp, 'head', [0, -20, 12 * Math.sin(t)]);
    for (let k = 0; k < 4; k++) poseBone(ven, `tendril${k}`, [Math.sin(t * 2 + k) * 20, Math.cos(t * 1.7 + k) * 25, 0]);
    poseBone(ven, 'jaw', [12 + Math.sin(t * 3) * 6, 0, 0]);
    poseBone(ven, 'rightArm', [-30, 0, 30]); poseBone(ven, 'leftArm', [-30, 0, -30]);
    drift(embers, t, 0.8, 0.5, [-12, 0, -10, 12, 10, 10]);
    const a = t * 0.15;
    cam.position.set(Math.sin(a) * 2, 2.4, -10.5);
    cam.lookAt(0, 1.7, 1);
    renderer.render(scene, cam);
  };
};

SCENES.city = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#0b0618', '#3a1412');
  scene.fog = new THREE.Fog(0x4a1a14, 40, 230);
  const cam = new THREE.PerspectiveCamera(45, W / H, 0.5, 800);
  scene.add(new THREE.AmbientLight(0xffe6d8, 1.05));
  const key = new THREE.DirectionalLight(0xffd0b0, 1.6); key.position.set(-40, 80, -30); scene.add(key);
  const cityInfo = await buildCity(scene, { origin: [-80, 0, -80], light: true });
  const planet = await model('planet', 'textures/spidey/entity/planet.png', { emissive: true });
  // same spot and size as in-game: city (80,105,152), render scale 10
  planet.root.scale.setScalar(10 / 16); // models are built in pixel units
  planet.root.position.set(0, 105, 72);
  scene.add(planet.root);
  const ash = await particles(scene, 1500, [-90, 0, -90, 90, 90, 90], 2, 0xcccccc, 0.5);
  const embers = await particles(scene, 600, [-90, 0, -90, 90, 60, 90], 3, 0xffaa55, 0.7, 9);
  const up = new URLSearchParams(location.search).get('up');
  const camQ = new URLSearchParams(location.search).get('cam');
  return (t) => {
    if (camQ) {
      // a fixed shot (city coordinates): cam=x,y,z&look=x,y,z, slowly orbiting with orbit=radians/s
      const qs = new URLSearchParams(location.search);
      const [lx, ly, lz] = (qs.get('look') || '0,0,0').split(',').map(Number);
      const [cx, cy, cz] = camQ.split(',').map(Number);
      const orb = Number(qs.get('orbit') || 0) * t;
      const dx = cx - lx, dz = cz - lz;
      cam.position.set(lx - 80 + dx * Math.cos(orb) - dz * Math.sin(orb), cy, lz - 80 + dx * Math.sin(orb) + dz * Math.cos(orb));
      cam.lookAt(lx - 80, ly, lz - 80);
      planet.root.rotation.y = t * 0.05;
      drift(ash, t, -1.5, 1.0, [-90, 0, -90, 90, 90, 90]);
      drift(embers, t, 2.0, 1.2, [-90, 0, -90, 90, 60, 90]);
      renderer.render(scene, cam);
      return;
    }
    if (up) {
      // from a rooftop, look up at the upside-down towers hanging from the other Earth
      const qs = new URLSearchParams(location.search);
      const a = parseFloat(qs.get('a') || '0');
      cam.position.set(Math.cos(a) * 10, 70 + t * 0.6, Math.sin(a) * 10);
      cam.lookAt(Math.cos(a) * 60, 112, Math.sin(a) * 60);
      planet.root.rotation.y = t * 0.05;
      drift(ash, t, -1.5, 1.0, [-90, 0, -90, 90, 90, 90]);
      drift(embers, t, 2.0, 1.2, [-90, 0, -90, 90, 60, 90]);
      renderer.render(scene, cam);
      return;
    }
    // rise out of the avenue and tilt up to the other Earth hanging over the city
    const f = Math.min(1, t / 10), e = f * f * (3 - 2 * f);
    // crane shot: start at street level at the south end of the avenue, rise
    // above the rooftops to reveal the whole ruined city and the other Earth
    cam.position.set(-4.5, 14 + 84 * e, -100 - 12 * e);
    const look = new THREE.Vector3(-4.5, 16, 0).lerp(new THREE.Vector3(0, 52, 40), e);
    cam.lookAt(look);
    planet.root.rotation.y = t * 0.05;
    drift(ash, t, -1.5, 1.0, [-90, 0, -90, 90, 90, 90]);
    drift(embers, t, 2.0, 1.2, [-90, 0, -90, 90, 60, 90]);
    renderer.render(scene, cam);
  };
};

/** Battleworld: the same generator the game runs. cam=x,y,z&look=x,y,z in its own coordinates, orbit=radians/s. */
SCENES.battle = async () => {
  const qs = new URLSearchParams(location.search);
  const scene = new THREE.Scene();
  skyBackground(scene, qs.get('sky1') || '#0d1420', qs.get('sky2') || '#7a6a4c');
  scene.fog = new THREE.Fog(0x4e5648, 90, 330);
  const cam = new THREE.PerspectiveCamera(Number(qs.get('fov') || 45), W / H, 0.5, 900);
  scene.add(new THREE.AmbientLight(0xe8f0ea, 1.15));
  const key = new THREE.DirectionalLight(0xfff0c8, 1.9); key.position.set(-50, 90, -20); scene.add(key);
  await buildCity(scene, { origin: [-80, 0, -80], gen: generateBattleworld });
  const motes = await particles(scene, 900, [-90, 0, -90, 90, 80, 90], 2, 0xbfffd8, 0.6, 9);
  const cx = (qs.get('cam') || '-30,70,20').split(',').map(Number);
  const lk = (qs.get('look') || '80,14,80').split(',').map(Number);
  const to = qs.get('to') ? qs.get('to').split(',').map(Number) : null;
  const secs = Number(qs.get('secs') || 8);
  return (t) => {
    const orb = Number(qs.get('orbit') || 0) * t;
    const e = to ? (() => { const f = Math.min(1, t / secs); return f * f * (3 - 2 * f); })() : 0;
    const c = to ? cx.map((v, i) => v + (to[i] - v) * e) : cx;
    const dx = c[0] - lk[0], dz = c[2] - lk[2];
    cam.position.set(lk[0] - 80 + dx * Math.cos(orb) - dz * Math.sin(orb), c[1], lk[2] - 80 + dx * Math.sin(orb) + dz * Math.cos(orb));
    cam.lookAt(lk[0] - 80, lk[1], lk[2] - 80);
    drift(motes, t, 0.6, 0.8, [-90, 0, -90, 90, 80, 90]);
    renderer.render(scene, cam);
  };
};

// ---------------------------------------------------------------------------
// Animated heroes: the real suit + gear models, driven by the add-on's real animation file.
let ANIMS = null;
async function anims() { return ANIMS ??= await loadAnimations(`${RP}animations/spidey.animation.json`); }
const GEAR = { shooters: 'wrist_shooters', claws: 'claws', katana: 'katana', phone: 'phone' };

async function hero(suitId, gear = []) {
  const h = new Hero();
  const t = await tex(`textures/spidey/suits/${suitId}.png`);
  for (const slot of ['suit_head', 'suit_chest', 'suit_legs', 'suit_feet']) h.attach(await geo(slot), t);
  for (const g of gear) h.attach(await geo(GEAR[g]), await tex(`textures/spidey/entity/${GEAR[g]}.png`));
  // markers at both launcher nozzles (front of the wrist), for web lines
  const chest = h.models[1];
  h.hand = {};
  for (const [side, bone, fx] of [['r', 'rightArm', -6.0], ['l', 'leftArm', 6.0]]) {
    const m = new THREE.Object3D();
    m.position.set(-fx, 13.4, -4.2);
    chest.bones[bone].userData.content.add(m);
    h.hand[side] = m;
  }
  return h;
}

function handWorld(h, side) {
  h.root.updateMatrixWorld(true);
  return h.hand[side].getWorldPosition(new THREE.Vector3());
}

// --- a JavaScript port of the add-on's swing (src/powers.ts: findAnchor / attach / tickSwing / release),
// stepped at 20 ticks per second in the generated city
function simulateSwing(cityInfo, start, ticks, stopZ) {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const solid = (p) => cityInfo.solid(p.x, p.y, p.z);
  const look = V3(0, 0, 1);
  const yawRight = V3(-1, 0, 0); // facing +z, the right hand is -x
  // the player at the camera: looks for the open way down the avenue and turns toward it
  let heading = 0;
  function steer(vel) {
    let best = 0, score = -1e9;
    for (let k = -5; k <= 5; k++) {
      const a = k * 0.16;
      const dir = V3(Math.sin(a), Math.max(-0.12, Math.min(0.25, vel.y * 0.15)), Math.cos(a));
      let room = 34;
      for (const h of [0.4, 1.7]) for (const s of [-0.7, 0.7]) {
        const from = pos.clone().add(V3(Math.cos(a) * s, h, -Math.sin(a) * s));
        const hit = ray(from, dir, 34);
        if (hit) room = Math.min(room, hit.distanceTo(from));
      }
      const v = room - Math.abs(a) * 7 - Math.abs(pos.x + Math.sin(a) * 18 - start.x) * 0.45 - Math.abs(a - heading) * 5;
      if (v > score) { score = v; best = a; }
    }
    heading += Math.max(-0.07, Math.min(0.07, (best - heading) * 0.25));
    look.set(Math.sin(heading), 0, Math.cos(heading));
    yawRight.set(-Math.cos(heading), 0, Math.sin(heading));
  }
  const AGI = 4, boost = 1 + AGI * 0.04;
  const ray = (from, dir, range) => {
    const p = from.clone();
    const st = dir.clone().normalize().multiplyScalar(0.2);
    for (let d = 0; d < range; d += 0.2) {
      p.add(st);
      if (solid(p)) return p.clone().sub(st);
    }
    return null;
  };
  const groundBelow = (p) => {
    for (let d = 0; d < 64; d += 0.25) if (solid(V3(p.x, p.y - d, p.z))) return Math.floor(p.y - d) + 1;
    return null;
  };
  function findAnchor(head, vel, hand) {
    const hv = V3(vel.x, 0, vel.z);
    const fwd = hv.length() > 0.25 ? look.clone().multiplyScalar(0.65).add(hv.normalize().multiplyScalar(0.35)).normalize() : look.clone();
    const side = yawRight.clone().multiplyScalar(hand === 'r' ? 1 : -1);
    let best = null, bestScore = -1e9;
    for (const pitch of [55, 45, 65, 35, 75]) {
      const pr = pitch * Math.PI / 180;
      for (const yo of [8, 26, -10, 44, -28]) {
        const base = fwd.clone().multiplyScalar(Math.cos(pr)).add(V3(0, Math.sin(pr), 0));
        const dir = base.add(side.clone().multiplyScalar(Math.tan(yo * Math.PI / 180) * Math.cos(pr))).normalize();
        const hit = ray(head, dir, 44 + 2 * 2);
        if (!hit) continue;
        if (hit.y < head.y + 3 || hit.distanceTo(head) < 6) continue;
        const rel = hit.clone().sub(head);
        const ahead = rel.dot(fwd);
        if (ahead < 1) continue;
        const score = -Math.abs(rel.y - 15) * 0.6 - Math.abs(ahead - 11) * 0.45 + (rel.dot(side) > 0 ? 2 : 0);
        if (score > bestScore) { bestScore = score; best = hit; }
      }
    }
    if (best) {
      const rel = best.clone().sub(head);
      const ahead = rel.dot(fwd);
      const lat = V3(rel.x, 0, rel.z).sub(fwd.clone().multiplyScalar(ahead));
      return { hit: best, pivot: best.clone().sub(lat.multiplyScalar(0.7)), sky: false };
    }
    const sky = head.clone().add(fwd.clone().multiplyScalar(13)).add(V3(0, 17, 0)).add(side.clone().multiplyScalar(3));
    return { hit: sky, pivot: sky, sky: true };
  }

  const frames = [];
  const pos = start.clone(); // feet
  let vel = V3(0, 0, 0);
  let sw = null, chainAt = -1, nextHand = 'r', onGround = true, landedAt = -1;
  let attachTick = -99, releaseTick = -99, releasePose = 'release_front', lastHand = 'r';
  const TRICKS = ['release_front', 'release_spin', 'release_back', 'release_side'];
  let kick = null; // what is left of a launch: it builds up over three ticks
  let trick = 0, fallSpeed = 0, landPose = 'land_hero', chain = 0;
  const cam = pos.clone().add(V3(0, 2.2, -4.5));
  function attach(t) {
    const head = pos.clone().add(V3(0, 1.62, 0));
    const a = findAnchor(head, vel, nextHand);
    const g = onGround ? pos.y : groundBelow(pos);
    const maxLen = g === null ? 999 : Math.max(5, a.pivot.y - g - 2.6);
    const from = pos.clone().add(V3(0, 1, 0));
    if (onGround) {
      const toA = V3(a.pivot.x - pos.x, 0, a.pivot.z - pos.z).normalize();
      const dir = toA.multiplyScalar(0.6).add(look.clone().multiplyScalar(0.4)).normalize();
      vel = V3(vel.x * 0.5 + dir.x * 0.42, 0.95, vel.z * 0.5 + dir.z * 0.42);
    } else if (Math.hypot(vel.x, vel.z) < 0.3) {
      vel.add(look.clone().multiplyScalar(0.25));
    }
    sw = { anchor: a.pivot, hit: a.hit, vel: vel.clone(),
      ticks: 0, hand: nextHand, engaged: !onGround, maxLen, dropped: false, rising: false, slung: false, turn: 0, taut: false, pay: 0, len: Math.max(4, from.distanceTo(a.pivot)) };
    kick = null;
    chain = onGround ? 1 : chain + 1;
    lastHand = nextHand;
    nextHand = nextHand === 'r' ? 'l' : 'r';
    attachTick = t;
  }
  // how far above a good swinging height (tooHigh in src/powers.ts)
  const tooHigh = () => Math.max(0, Math.min(1, (pos.y - (sw.anchor.y - sw.maxLen - 2.6) - 16) / 20));
  function release(t, fling, chain0) {
    const v = sw.vel;
    if (fling && sw.ticks > 4) {
      const hs = Math.hypot(v.x, v.z);
      const h = hs > 0.01 ? V3(v.x / hs, 0, v.z / hs) : look.clone();
      const up = (0.36 + AGI * 0.015) * (1 - tooHigh() * 0.6);
      const nv = V3(v.x + h.x * 0.17, Math.max(v.y, -0.1) + up, v.z + h.z * 0.17);
      if (nv.length() > 1.75) nv.setLength(1.75);
      const most = 0.92 - tooHigh() * 0.5, flat = Math.hypot(nv.x, nv.z);
      if (nv.y > most && flat > 0.05) {
        const f = Math.min(1.3, Math.sqrt(nv.lengthSq() - most * most) / flat);
        nv.x *= f; nv.y = most; nv.z *= f;
      }
      kick = nv.sub(v).multiplyScalar(0.5);
      vel = v.clone().add(kick);
      // holding for the next web: reach for it with the other hand; letting go plays a trick
      releasePose = chain0 ? (nextHand === 'r' ? 'reach_r' : 'reach_l') : TRICKS[trick++ % TRICKS.length];
    } else releasePose = 'fall';
    releaseTick = t;
    sw = null;
    if (chain0) chainAt = t + 6 + (Math.hypot(vel.x, vel.z) > 1.3 ? 2 : 0);
  }
  const blocked = (p) => [0.02, 0.9, 1.75].some((h) => solid(V3(p.x, p.y + h, p.z)));
  const move = (v) => {
    // axis-separated collision in small steps, like the game: blocked components stop
    const n = Math.max(1, Math.ceil(v.length() / 0.2));
    for (let i = 0; i < n; i++) {
      for (const ax of ['y', 'x', 'z']) {
        if (v[ax] === 0) continue;
        const np = pos.clone();
        np[ax] += v[ax] / n;
        if (blocked(np)) v[ax] = 0;
        else pos[ax] = np[ax];
      }
    }
    onGround = v.y <= 0 && solid(V3(pos.x, pos.y - 0.05, pos.z));
  };
  const HOLD_FROM = 10;
  let letGo = false;
  for (let t = 0; t < ticks; t++) {
    if (pos.z > stopZ) letGo = true; // let go in time to land inside the city
    const holding = t >= HOLD_FROM && !letGo;
    steer(vel);
    if (t === HOLD_FROM) attach(t);
    if (chainAt === t && holding && !sw && !onGround) attach(t);
    if (sw) {
      sw.ticks++;
      const p1 = pos.clone().add(V3(0, 1, 0));
      let v = sw.vel.clone();
      v.y -= v.y < 0 ? 0.088 : 0.0736;
      const flow = 1 + Math.min(Math.max(0, chain - 1), 6) * 0.05;
      const hs = Math.hypot(v.x, v.z);
      if (hs > 0.05) {
        const curA = Math.atan2(v.z, v.x), want = Math.atan2(look.z, look.x);
        let diff = want - curA;
        while (diff > Math.PI) diff -= 2 * Math.PI;
        while (diff < -Math.PI) diff += 2 * Math.PI;
        const mt = 6.5 * Math.PI / 180;
        sw.turn += (Math.max(-mt, Math.min(mt, diff * 0.5)) - sw.turn) * 0.32;
        const a = curA + sw.turn;
        v.x = Math.cos(a) * hs; v.z = Math.sin(a) * hs;
        if (sw.engaged) {
          const ux = Math.cos(a), uz = Math.sin(a), rx = sw.anchor.x - p1.x, rz = sw.anchor.z - p1.z;
          const along = rx * ux + rz * uz;
          sw.anchor.x -= (rx - ux * along) * 0.045; sw.anchor.z -= (rz - uz * along) * 0.045;
        }
      }
      const toAnchor = sw.anchor.clone().sub(p1);
      const below = toAnchor.y > sw.len * 0.55;
      v.add(look.clone().multiplyScalar((below ? 0.034 : 0.012) * boost * flow));
      const off = p1.clone().sub(sw.anchor);
      const dist = off.length();
      const r = off.clone().multiplyScalar(1 / (dist || 1));
      if (!sw.engaged && (v.y <= 0.05 || sw.ticks > 18)) sw.engaged = true;
      if (sw.engaged) {
        const vr = v.dot(r);
        if (!sw.taut && (v.y <= 0.05 || p1.clone().add(v).distanceTo(sw.anchor) > sw.len)) { sw.taut = true; sw.pay = Math.max(0, vr); }
        if (sw.taut) {
          const room = sw.maxLen - dist;
          let want = v.y < -0.05 && !sw.rising ? Math.min(0.14 + tooHigh() * 0.2, Math.max(0, room) * 0.25) : 0;
          if (room < 0) want = Math.max(-0.42, room * 0.16);
          else if (sw.rising && dist > 6) want = -0.05;
          sw.pay += (want - sw.pay) * (want < sw.pay ? (room < sw.pay * 5 ? 0.42 : 0.24) : 0.3);
          const along = Math.sqrt(Math.max(0, v.lengthSq() - vr * vr));
          const most = sw.pay - Math.min(0.12, (along * along) / (2 * Math.max(4, dist)));
          if (vr > most) {
            const speed = v.length();
            v.sub(r.clone().multiplyScalar(vr - most));
            const tl = v.length();
            if (tl > 0.05) v.multiplyScalar((tl + Math.max(0, speed - tl) * 0.75) / tl);
          }
          sw.len = Math.max(4, dist);
        }
      }
      if (sw.engaged && sw.dropped && !sw.slung && v.y >= 0) { sw.slung = true; if (v.length() > 0.6) v.multiplyScalar(1.05 + Math.min(chain, 6) * 0.008); }
      v.multiplyScalar(0.997);
      const cap = Math.min(2.1 * flow, 1.34 * boost * flow);
      if (v.length() > cap) v.setLength(cap);
      vel = v.clone();
      move(vel);
      // the game trusts the measured motion when the world stopped the swing
      sw.vel = vel.distanceTo(v) > 0.35 ? v.clone().lerp(vel, 0.6) : v.clone();
      if (onGround && sw.ticks > 6) release(t, false, false);
      else if (!holding && sw.ticks >= 7) release(t, true, false);
      else if (sw.engaged) {
        if (v.y < -0.15) sw.dropped = true;
        if (sw.dropped && v.y > 0.1) sw.rising = true;
        const cosA = (sw.anchor.y - p1.y) / (dist || 1);
        const farSide = off.x * v.x + off.z * v.z > 0;
        if (sw.rising && farSide && (cosA < 0.74 + tooHigh() * 0.12 || v.y <= 0.04)) release(t, true, holding);
      }
    } else if (!onGround) {
      // the flight between webs: momentum carries (tickFlight in src/powers.ts)
      if (kick) {
        const first = t - releaseTick < 2;
        const part = kick.clone().multiplyScalar(first ? 0.62 : 1);
        vel.add(part);
        kick = first ? kick.sub(part) : null;
      }
      vel.y = Math.max(vel.y - (Math.abs(vel.y) < 0.25 ? 0.055 : 0.074), -1.35);
      const hBefore = Math.hypot(vel.x, vel.z);
      const h1 = Math.min(2.2, hBefore * 0.993 + (hBefore < 0.7 ? 0.012 : 0.004));
      if (hBefore > 0.01) { vel.x *= h1 / hBefore; vel.z *= h1 / hBefore; }
      if (vel.y < -0.8 && groundBelow(pos) !== null && pos.y - groundBelow(pos) < 4 - vel.y * 2) vel.y = Math.max(vel.y * 0.7, -0.95);
      move(vel);
      vel.hs = hBefore;
      fallSpeed = Math.min(fallSpeed, vel.y);
      if (onGround) {
        landedAt = t;
        landPose = fallSpeed < -0.9 && vel.hs > 0.42 ? 'land_roll' : 'land_hero';
      }
    } else {
      vel.set(0, 0, 0);
    }
    // third-person camera: behind the head along the view, smoothed
    const want = pos.clone().add(look.clone().multiplyScalar(-3.9)).add(V3(0, 1.9, 0));
    cam.lerp(want, 0.25);
    frames.push({ pos: pos.clone(), vel: vel.clone(), sw: sw ? { hit: sw.hit.clone(), hand: sw.hand } : null,
      attachTick, releaseTick, releasePose, lastHand, onGround, landedAt, landPose, cam: cam.clone(), yaw: heading });
  }
  return frames;
}

SCENES.swing = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#0b0618', '#3a1412');
  scene.fog = new THREE.Fog(0x4a1a14, 30, 190);
  const cam = new THREE.PerspectiveCamera(70, W / H, 0.1, 800);
  scene.add(new THREE.AmbientLight(0xffe6d8, 1.15));
  const key = new THREE.DirectionalLight(0xffd0b0, 1.6); key.position.set(-40, 80, -30); scene.add(key);
  const cityInfo = await buildCity(scene, { origin: [-80, 0, -80], light: true });
  const planet = await model('planet', 'textures/spidey/entity/planet.png', { emissive: true });
  planet.root.scale.setScalar(10 / 16); planet.root.position.set(0, 105, 72); scene.add(planet.root);
  const A = await anims();
  const spidey = await hero('bnd', ['shooters']);
  scene.add(spidey.root);
  const ash = await particles(scene, 1200, [-90, 0, -90, 90, 90, 90], 2, 0xcccccc, 0.45);
  // start on the avenue at the south end of the city, facing north (+z)
  const sx = cityInfo.avenueX, sz = -74;
  let gy = 40;
  while (gy > -20 && !cityInfo.solid(sx, gy - 0.5, sz)) gy--;
  const TICKS = 300;
  const frames = simulateSwing(cityInfo, new THREE.Vector3(sx, gy, sz), TICKS, 22);
  const landed = frames.find((fr) => fr.landedAt >= 0);
  console.error('[swing] height ' + frames.filter((_, i) => i % 10 === 0).map((fr) => fr.pos.y.toFixed(0) + (fr.sw ? '' : '^')).join(' ') + ' | m/s ' + frames.filter((_, i) => i % 20 === 0).map((fr) => (Math.hypot(fr.vel.x, fr.vel.z) * 20).toFixed(0)).join(' ') + ' | z ' + frames.filter((_, i) => i % 40 === 0).map((fr) => fr.pos.z.toFixed(0)).join(' '));
  console.error(`[swing] landed at ${landed ? (landed.landedAt / 20).toFixed(2) + 's ' + landed.landPose : 'never'} z=${landed?.pos.z.toFixed(1)}`);
  let line = null;
  label('RENDER · swing physics replayed from the add-on code', W / 2, H - 46, 16, '#cfd3da');
  const moveLabel = label('', W / 2, 26, 26, '#ffffff');
  return (t) => {
    const ft = Math.min(TICKS - 2, t * 20);
    const k = Math.floor(ft), f = ft - k;
    const a = frames[k], b = frames[k + 1];
    const pos = a.pos.clone().lerp(b.pos, f);
    const vel = a.vel.clone().lerp(b.vel, f);
    spidey.root.position.copy(pos);
    const yaw = a.yaw + (b.yaw - a.yaw) * f;
    spidey.root.rotation.y = Math.PI + yaw; // facing +z, down the avenue
    const list = [];
    const now = ft / 20;
    let name = '';
    if (a.sw) {
      list.push([A[a.sw.hand === 'r' ? 'player.swing_r' : 'player.swing_l'], now - a.attachTick / 20]);
      list.push([A[a.sw.hand === 'r' ? 'player.thwip_r' : 'player.thwip_l'], now - a.attachTick / 20]);
      name = a.attachTick === frames[HOLD(frames)].attachTick ? 'HOLD USE: web-swing' : 'still holding: the next web fires by itself';
    } else if (a.onGround && a.landedAt >= 0) {
      list.push([A['player.' + a.landPose], now - a.landedAt / 20]);
      name = a.landPose === 'land_roll' ? 'let go, land running: landing roll' : 'let go, land hard: hero landing';
    } else if (!a.onGround) {
      list.push([A['player.' + a.releasePose] ?? A['player.fall'], now - a.releaseTick / 20]);
      name = a.releasePose.startsWith('reach') ? 'the momentum carries you to the next web' : 'let go: launch with a trick';
    } else {
      list.push([vanillaBase(now, 0), now]);
      name = 'Brand New Day suit + wrist web-shooters';
    }
    spidey.pose(list, { vertical_speed: vel.y * 20, ground_speed: Math.hypot(vel.x, vel.z) * 20, life_time: now });
    moveLabel.textContent = name;
    if (line) { scene.remove(line); line = null; }
    if (a.sw) {
      line = webLine(handWorld(spidey, a.sw.hand), a.sw.hit, 0.045);
      scene.add(line);
    }
    const c = a.cam.clone().lerp(b.cam, f);
    cam.position.copy(c);
    cam.lookAt(pos.clone().add(new THREE.Vector3(Math.sin(yaw) * 3, 1.2, Math.cos(yaw) * 3)));
    drift(ash, t, -1.5, 1.0, [-90, 0, -90, 90, 90, 90]);
    renderer.render(scene, cam);
  };
};
function HOLD(frames) { return frames.findIndex((fr) => fr.sw); }

// The player's own walk, run, jumps and landing, played along a street from the real animation file.
// Movement is the game's: 4.3 m/s walking, 5.6+ sprinting, gravity 32 m/s2.
SCENES.gait = async () => {
  const qs = new URLSearchParams(location.search);
  const scene = new THREE.Scene();
  skyBackground(scene, '#0b0d1c', '#4a2430');
  scene.fog = new THREE.Fog(0x2a1822, 30, 110);
  const cam = new THREE.PerspectiveCamera(36, W / H, 0.05, 300);
  scene.add(new THREE.AmbientLight(0xffffff, 1.25));
  const key = new THREE.DirectionalLight(0xfff0e0, 2.5); key.position.set(-5, 8, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0x7799ff, 1.4); rim.position.set(6, 4, -6); scene.add(rim);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(14, 160), new THREE.MeshLambertMaterial({ color: 0x24262f }));
  road.rotation.x = -Math.PI / 2; road.position.z = 50; scene.add(road);
  for (let z = -10; z < 120; z += 4) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 1.8), new THREE.MeshBasicMaterial({ color: 0xc9a83c }));
    dash.rotation.x = -Math.PI / 2; dash.position.set(1.6, 0.01, z); scene.add(dash);
  }
  const lamp = new THREE.BoxGeometry(0.16, 4, 0.16), bulb = new THREE.BoxGeometry(0.5, 0.35, 0.5), block = new THREE.BoxGeometry(6, 1, 8);
  for (let z = -8; z < 120; z += 9) for (const x of [-7, 7]) {
    const a = new THREE.Mesh(lamp, new THREE.MeshLambertMaterial({ color: 0x30333d })); a.position.set(x, 2, z); scene.add(a);
    const b = new THREE.Mesh(bulb, new THREE.MeshBasicMaterial({ color: 0xffd27a })); b.position.set(x, 4.1, z); scene.add(b);
    const h = 9 + ((z * 7 + x) % 11 + 11) % 11;
    const w = new THREE.Mesh(block, new THREE.MeshLambertMaterial({ color: [0x3a2a30, 0x2c303c, 0x40343a][Math.abs(z) % 3] }));
    w.scale.y = h; w.position.set(x * 1.75, h / 2, z + 4); scene.add(w);
  }
  const A = await anims();
  const h = await hero(qs.get('suit') || 'bnd', ['shooters']);
  h.root.rotation.y = Math.PI;
  scene.add(h.root);
  // the script: [seconds, speed, what the add-on plays there, caption]; a jump lasts until it lands
  const PLAN = [
    [0.5, 0, 'stance', 'fighting stance'], [2.4, 4.3, 'walk', 'WALK: loose shoulders, light feet'],
    [2.6, 5.9, 'run', 'RUN: low and leaning in'], [0, 6.6, 'leap_r', 'RUNNING JUMP: a long bound'],
    [0.9, 6.6, 'run', 'RUN: low and leaning in'], [0, 6.6, 'leap_l', '...and off the other foot'],
    [1.2, 5.9, 'run', 'RUN: low and leaning in'], [0.8, 4.3, 'walk', 'WALK: loose shoulders, light feet'],
    [0, 1.2, 'jump_r', 'JUMP: a tucked spring'], [0.7, 0, 'stance', 'back in stance'],
  ];
  const T = [];
  let z = 0, y = 0, vy = 0, phase = 0, speed = 0, amount = 0;
  for (const [secs, sp, name, cap] of PLAN) {
    const air = secs === 0;
    if (air) vy = 8.4;
    const n = air ? 999 : Math.round(secs * 60);
    for (let k = 0; k < n; k++) {
      speed += (sp - speed) * 0.09;
      if (air) { y += vy / 60; vy -= 28 / 60; if (y <= 0) { y = 0; vy = 0; break; } }
      z += speed / 60;
      amount += ((Math.min(1, speed / 4.4) * (air ? 0.4 : 1)) - amount) * 0.12;
      phase += amount * 20 / 60;
      T.push({ z, y, vy, speed, phase, amount, name, cap, at: k / 60 });
    }
  }
  const text = label('', W / 2, 26, 26, '#ffffff');
  label("RENDER · the add-on's own animations, not in-game footage", W / 2, H - 46, 16, '#cfd3da');
  return (t) => {
    const i = Math.min(T.length - 1, Math.floor(t * 60));
    const s = T[i];
    h.root.position.set(0, s.y, s.z);
    const q = { life_time: t, modified_distance_moved: s.phase, modified_move_speed: s.amount, vertical_speed: s.vy, ground_speed: s.speed, yaw_speed: 0 };
    // the game cross-fades from one animation to the next
    let k = i; while (k > 0 && T[k - 1].name === s.name) k--;
    const before = k > 0 ? T[k - 1] : null, w = before ? Math.min(1, (i - k) / 60 / 0.16) : 1;
    const base = [[vanillaBase(t, 0), t], [VANILLA_WALK, t]];
    const list = [...base, [A['player.' + s.name], Math.min(9, s.at + 1), w]];
    if (w < 1) list.push([A['player.' + before.name], Math.min(9, before.at + 1), 1 - w]);
    h.pose(list, q);
    text.textContent = s.cap;
    const look = new THREE.Vector3(0, 0.95 + s.y * 0.55, s.z);
    const total = T.length / 60;
    const shot = t < total * 0.36 ? 0 : t < total * 0.72 ? 1 : 2;
    if (shot === 0) cam.position.set(-6.2 + t * 0.15, 1.5, s.z + 1.6 - t * 0.35);
    else if (shot === 1) cam.position.set(-3.4, 1.0, s.z + 5.6);
    else cam.position.set(-2.2, 1.9, s.z - 5.4);
    cam.lookAt(look);
    renderer.render(scene, cam);
  };
};

// The combat moves, played from the real animation file on the real suit, against a dummy
SCENES.moves = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#0c0f1c', '#2a0a10');
  scene.fog = new THREE.Fog(0x1a0c14, 14, 40);
  const cam = new THREE.PerspectiveCamera(34, W / H, 0.1, 200);
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-3, 6, -6); scene.add(key);
  const rim = new THREE.DirectionalLight(0xff3344, 2.2); rim.position.set(5, 3, 6); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshLambertMaterial({ color: 0x17181f }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.7, 64), new THREE.MeshBasicMaterial({ color: 0x8a1018 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; scene.add(ring);
  const A = await anims();
  const red = await hero('bnd', ['shooters']);
  const black = await hero('black', []);
  const thug = await model('thug_v1', 'textures/spidey/entity/thug_v1.png', { emissive: true });
  scene.add(red.root, black.root, thug.root);
  // heroes face +z (toward the dummy); the camera looks from the side-front
  const SEQ = [
    ['Jab', 'player.jab', 0.6, 'Spider Strike (slot 3): combo 1/4'],
    ['Hook', 'player.hook', 0.6, 'Spider Strike: combo 2/4'],
    ['Kick', 'player.kick', 0.7, 'Spider Strike: combo 3/4'],
    ['Uppercut', 'player.uppercut', 0.8, 'Spider Strike: combo finisher 4/4'],
    ['Air combo', 'player.spin_kick', 0.75, 'Spider Strike in the air: every 4th hit spikes'],
    ['Perfect dodge', 'player.dodge_l', 0.7, 'jump while your Spider-Sense flashes'],
    ['Web strike', 'player.web_strike', 0.8, 'Web Shot (slot 2): sneak + use'],
    ['Yank', 'player.yank', 0.8, 'Web Shot: use on a webbed-up enemy'],
    ['Web throw', 'player.throw', 0.8, 'sneak + attack a webbed-up enemy'],
    ['Takedown', 'player.takedown', 1.5, 'Spider Strike: sneak + use with a full Focus bar'],
    ['Web burst', 'player.blossom', 1.1, 'Gadgets (slot 4): Web Burst'],
    ['Dive slam', 'player.slam', 0.7, 'press sneak high in the air'],
    ['Hero landing', 'player.land_hero', 1.1, 'landing from a slam or a big fall'],
    ['Tendril lash', 'player.tendril_lash', 0.9, 'Symbiote (slot 6): Tendril Lash'],
    ['Symbiote explosion', 'player.surge', 1.4, 'Symbiote: Symbiote Explosion'],
  ];
  const starts = [];
  let acc = 0.4;
  for (const s of SEQ) { starts.push(acc); acc += s[2]; }
  const TOTAL = acc + 0.6;
  const nameL = label('', W / 2, 24, 32, '#ffffff');
  const ctrlL = label('', W / 2, 66, 18, '#ffcf6b');
  label('RENDER · animations played from the add-on\'s animation file', W / 2, H - 40, 15, '#9aa0aa');
  let line = null;
  return (t) => {
    t = Math.min(t, TOTAL - 0.01);
    let i = SEQ.length - 1;
    while (i > 0 && t < starts[i]) i--;
    const [name, anim, , ctrl] = SEQ[i];
    const lt = t - starts[i];
    const symb = i >= 13;
    const h = symb ? black : red;
    red.root.visible = !symb; black.root.visible = symb;
    h.root.position.set(0, 0, 0);
    h.root.rotation.y = Math.PI; // face +z
    const list = [[vanillaBase(t, 0), t, 0.6], [A[anim], Math.max(0, lt)]];
    let air = 0;
    if (anim === 'player.spin_kick') air = 0.8 * Math.sin(Math.min(1, lt / 0.75) * Math.PI);
    if (anim === 'player.slam') { air = Math.max(0, 1.5 - lt * 5); list.push([A['player.fall'], lt]); }
    h.root.position.y = air;
    h.pose(list, { life_time: t, vertical_speed: anim === 'player.slam' ? -30 : 0 });
    // the dummy reacts to hits
    const hit = ['player.jab', 'player.hook', 'player.kick', 'player.uppercut', 'player.spin_kick', 'player.takedown', 'player.tendril_lash', 'player.surge', 'player.blossom'].includes(anim);
    const react = hit ? Math.max(0, Math.sin(Math.min(1, Math.max(0, lt - 0.12) / 0.35) * Math.PI)) : 0;
    let tz = 2.2 + react * 0.35, ty = 0;
    if (anim === 'player.uppercut') ty = react * 0.8;
    if (anim === 'player.yank') tz = 2.2 + 3 - Math.min(3, lt * 7);
    if (anim === 'player.throw') { ty = Math.sin(Math.min(1, lt / 0.8) * Math.PI) * 1.6; tz = 2.2 - Math.sin(Math.min(1, lt / 0.8) * Math.PI) * 2.0; }
    if (anim === 'player.surge') tz = 2.2 + Math.min(1.6, lt * 3);
    thug.root.position.set(0, ty, tz);
    thug.root.rotation.set(-react * 0.35, 0, 0);
    poseBone(thug, 'rightArm', [-20 - react * 40, 0, 10]);
    poseBone(thug, 'leftArm', [-20 - react * 40, 0, -10]);
    if (line) { scene.remove(line); line = null; }
    if (['player.web_strike', 'player.yank'].includes(anim) && lt > 0.08 && lt < 0.6) {
      line = webLine(handWorld(h, 'r'), new THREE.Vector3(0, 1.2 + ty, tz), 0.03);
      scene.add(line);
    }
    nameL.textContent = name.toUpperCase();
    ctrlL.textContent = ctrl;
    const a = -0.95 + t * 0.03;
    cam.position.set(Math.sin(a) * 5.6, 2.0, Math.cos(a) * 5.6 + 1.1);
    cam.lookAt(0, 1.15, 1.1);
    renderer.render(scene, cam);
  };
};

// Close-ups of the 3D gear: web-shooters around both wrists, adamantium claws from both fists
SCENES.gear = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#0c0f1c', '#24101a');
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 100);
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 3.0); key.position.set(-3, 5, -6); scene.add(key);
  const rim = new THREE.DirectionalLight(0xff3344, 1.8); rim.position.set(4, 3, 5); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshLambertMaterial({ color: 0x15161e }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const A = await anims();
  const a = await hero('bnd', ['shooters']);
  const b = await hero('classic', ['claws']);
  a.root.position.set(0.95, 0, 0); b.root.position.set(-0.95, 0, 0);
  scene.add(a.root, b.root);
  label('Web-shooters on both wrists', W * 0.31, H * 0.1, 20);
  label('Adamantium claws from both fists', W * 0.69, H * 0.1, 20, '#cfe3ff');
  label('RENDER · the add-on\'s gear models (hidden in first person)', W / 2, H - 40, 15, '#9aa0aa');
  return (t) => {
    a.root.rotation.y = -1.05 + Math.sin(t * 0.6) * 0.3;
    b.root.rotation.y = 0.75 - Math.sin(t * 0.6) * 0.3;
    a.pose([[A['player.thwip_both'], 0.18], [vanillaBase(t), t, 0.5]], { life_time: t });
    // claws out: fists forward, guard up
    b.apply({
      rightArm: { rotation: [-80, -10, 8], position: [0, 0, 0] }, leftArm: { rotation: [-55, 20, -12], position: [0, 0, 0] },
      body: { rotation: [0, -10, 0], position: [0, 0, 0] }, rightLeg: { rotation: [-14, 0, 4], position: [0, 0, 0] },
      leftLeg: { rotation: [12, 0, -4], position: [0, 0, 0] }, head: { rotation: [6, 8, 0], position: [0, 0, 0] },
    });
    cam.position.set(0, 2.0, -5.2);
    cam.lookAt(0, 1.2, 0);
    renderer.render(scene, cam);
  };
};

// The saga-2 cutscenes: the meteor falls (camera path as in src/cinema.ts meteorScene/meteorImpact),
// then the symbiote bonds (bondScene). Overworld stand-in: a grass field at dusk.
SCENES.meteor = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#16223f', '#d8703f', true);
  scene.fog = new THREE.Fog(0x8a4a3a, 40, 160);
  const cam = new THREE.PerspectiveCamera(55, W / H, 0.05, 600);
  scene.add(new THREE.AmbientLight(0xffe0d0, 1.0));
  const sun = new THREE.DirectionalLight(0xffb27a, 2.0); sun.position.set(-30, 25, 40); scene.add(sun);
  // grass field + a few blocky trees
  const gcv = document.createElement('canvas'); gcv.width = gcv.height = 16;
  const gx = gcv.getContext('2d');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const n = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    gx.fillStyle = `rgb(${70 + n * 30 | 0},${118 + n * 40 | 0},${48 + n * 20 | 0})`; gx.fillRect(x, y, 1, 1);
  }
  const gt = new THREE.CanvasTexture(gcv); gt.magFilter = THREE.NearestFilter; gt.wrapS = gt.wrapT = THREE.RepeatWrapping;
  gt.repeat.set(300, 300); gt.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshLambertMaterial({ map: gt }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const trunkM = new THREE.MeshLambertMaterial({ color: 0x6b4a2b }), leafM = new THREE.MeshLambertMaterial({ color: 0x3f6e2a });
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) {
    const x = (rnd() - 0.5) * 160, z = (rnd() - 0.2) * 160;
    if (Math.hypot(x, z - 14) < 22) continue;
    const h = 4 + Math.floor(rnd() * 3);
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(1, h, 1), trunkM); trunk.position.set(Math.round(x) + 0.5, h / 2, Math.round(z) + 0.5);
    const leaves = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 5), leafM); leaves.position.set(trunk.position.x, h + 0.5, trunk.position.z);
    scene.add(trunk, leaves);
  }
  const A = await anims();
  const red = await hero('classic', ['shooters']);
  const black = await hero('black', []);
  scene.add(red.root, black.root);
  const meteor = await model('meteor', 'textures/spidey/entity/meteor.png', { emissive: true });
  meteor.root.scale.setScalar(1.5 / 16); scene.add(meteor.root);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff8a3a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(7); scene.add(glow);
  const sym = await model('symbiote', 'textures/spidey/entity/symbiote.png');
  sym.root.scale.setScalar(1.6 / 16); scene.add(sym.root);
  // the fall: from high on the player's side to a spot ahead (src/story.ts startMeteor), 1.6 blocks per tick
  const target = new THREE.Vector3(2, 0, 16);
  const startM = target.clone().add(new THREE.Vector3(-34, 64, -10));
  const FALL = startM.distanceTo(target) / (1.6 * 20);
  const T0 = 0.6, IMPACT = T0 + FALL;
  const meteorAt = (t) => startM.clone().lerp(target, Math.min(1, Math.max(0, (t - T0) / FALL)));
  const sprite = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d');
    const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const mkPoints = (n, size, blending) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ size, map: sprite, vertexColors: true, transparent: true, depthWrite: false, blending }));
    p.frustumCulled = false; // positions are rewritten every frame
    scene.add(p); return p;
  };
  const embers = mkPoints(160, 1.6, THREE.AdditiveBlending);
  const smoke = mkPoints(220, 3.2, THREE.NormalBlending);
  const goo = mkPoints(120, 0.35, THREE.NormalBlending);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 64), new THREE.MeshBasicMaterial({ color: 0xffb36b, transparent: true, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.copy(target).add(new THREE.Vector3(0, 0.05, 0)); scene.add(ring);
  const crater = new THREE.Group();
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2, r = 2 + (i % 3) * 0.8;
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, 0.4 + (i % 2) * 0.4, 1), new THREE.MeshLambertMaterial({ color: i % 5 === 0 ? 0xb5461a : 0x2c2830, emissive: i % 5 === 0 ? 0x7a2a08 : 0 }));
    b.position.set(target.x + Math.cos(a) * r, 0.2, target.z + Math.sin(a) * r); crater.add(b);
  }
  const pit = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), new THREE.MeshLambertMaterial({ color: 0x1a1216 }));
  pit.rotation.x = -Math.PI / 2; pit.position.copy(target).add(new THREE.Vector3(0, 0.03, 0)); crater.add(pit);
  scene.add(crater);
  const flash = document.createElement('div');
  Object.assign(flash.style, { position: 'fixed', inset: '0', background: '#ffd8a8', opacity: '0', pointerEvents: 'none' });
  document.body.appendChild(flash);
  const caption = label('', W / 2, 28, 26, '#ffffff');
  label('RENDER · cutscene camera paths follow the add-on code (grass field stands in for your world)', W / 2, H - 40, 15, '#d9dbe0');
  const BOND = IMPACT + 4.2, SWAP = BOND + 1.8;
  const eye = new THREE.Vector3(0, 1.62, 0);
  const shoulder = eye.clone().add(new THREE.Vector3(0.9, 0.6, -2.2));
  const ease = (x) => x * x * (3 - 2 * x);
  window.SPIDEY.length = BOND + 5.4;
  return (t) => {
    const m = meteorAt(t);
    const fallen = t >= IMPACT;
    meteor.root.visible = t >= T0 && !fallen;
    meteor.root.position.copy(m);
    meteor.root.rotation.set(t * 3, t * 2, 0);
    glow.visible = meteor.root.visible;
    glow.position.copy(m);
    if (!glow.material.map) glow.material.map = sprite, glow.material.needsUpdate = true;
    const ep = embers.geometry.attributes.position.array, ec = embers.geometry.attributes.color.array;
    for (let i = 0; i < 160; i++) {
      const age = (i / 160) * 0.9, tt = t - age;
      const vis = tt > T0 && tt < IMPACT && t >= T0;
      const p = meteorAt(tt);
      const j = Math.sin(i * 91.7) * 0.6, k = Math.cos(i * 53.1) * 0.6;
      ep[i * 3] = vis ? p.x + j * age * 3 : 0; ep[i * 3 + 1] = vis ? p.y + k * age * 2 : -999; ep[i * 3 + 2] = vis ? p.z + k * age * 3 : 0;
      const f = 1 - age / 0.9;
      ec[i * 3] = f; ec[i * 3 + 1] = 0.45 * f; ec[i * 3 + 2] = 0.12 * f;
    }
    embers.geometry.attributes.position.needsUpdate = true; embers.geometry.attributes.color.needsUpdate = true;
    const sp = smoke.geometry.attributes.position.array, sc = smoke.geometry.attributes.color.array;
    for (let i = 0; i < 220; i++) {
      let x = 0, y = -999, z = 0, c = 0.3;
      if (i < 110 && t >= T0 && !fallen) {
        const age = (i / 110) * 2.2, tt = t - age;
        if (tt > T0) { const p = meteorAt(tt); x = p.x + Math.sin(i) * age; y = p.y + age * 1.2; z = p.z + Math.cos(i) * age; c = 0.25 + age * 0.1; }
      } else if (i >= 110 && fallen) {
        const life = (t - IMPACT) - ((i - 110) / 110) * 2.5;
        if (life > 0) { const a = i * 2.4; x = target.x + Math.cos(a) * (0.5 + life * 0.9); y = 0.5 + life * 3.2; z = target.z + Math.sin(a) * (0.5 + life * 0.9); c = 0.18 + Math.min(0.2, life * 0.05); }
      }
      sp[i * 3] = x; sp[i * 3 + 1] = y; sp[i * 3 + 2] = z; sc[i * 3] = c; sc[i * 3 + 1] = c * 0.95; sc[i * 3 + 2] = c * 0.95;
    }
    smoke.geometry.attributes.position.needsUpdate = true; smoke.geometry.attributes.color.needsUpdate = true;
    const since = t - IMPACT;
    const surge = t - (BOND + 3.6);
    ring.visible = (fallen && since < 1.2) || (surge > 0 && surge < 1.0);
    if (fallen && since < 1.2) {
      ring.position.copy(target).add(new THREE.Vector3(0, 0.05, 0));
      ring.material.color.set(0xffb36b); ring.scale.setScalar(1 + since * 14); ring.material.opacity = 1 - since / 1.2;
    } else if (surge > 0 && surge < 1.0) {
      ring.position.set(0, 0.05, 0);
      ring.material.color.set(0x3a1d5c); ring.scale.setScalar(0.6 + surge * 6); ring.material.opacity = 1 - surge;
    }
    crater.visible = fallen;
    let fl = fallen && since < 1.1 ? Math.max(0, 1 - since / 1.1) : 0;
    flash.style.background = '#ffd8a8';
    sym.root.visible = fallen && since > 1.6 && t < BOND + 1.6;
    const crawl = Math.min(1, Math.max(0, (t - BOND) / 1.4));
    sym.root.position.copy(target.clone().lerp(new THREE.Vector3(0, 0, 0.6), ease(crawl)));
    sym.root.scale.setScalar((1.6 / 16) * (1 - crawl * 0.6));
    for (let k = 0; k < 6; k++) poseBone(sym, `tendril${k}`, [Math.sin(t * 3 + k) * 25, 0, 0]);
    const bonding = t >= BOND;
    red.root.visible = t < SWAP; black.root.visible = t >= SWAP;
    for (const h of [red, black]) {
      h.root.position.set(0, 0, 0);
      h.root.rotation.y = Math.PI;
      const list = [[vanillaBase(t), t, 0.6]];
      if (bonding) list.push([A['player.bond'], t - BOND]);
      h.pose(list, { life_time: t });
    }
    const gp = goo.geometry.attributes.position.array, gc = goo.geometry.attributes.color.array;
    for (let i = 0; i < 120; i++) {
      const life = (t - BOND - 0.6) - (i / 120) * 1.4;
      const on = bonding && life > 0 && t < SWAP + 1.2;
      const a = i * 2.39 + life * 4;
      gp[i * 3] = on ? Math.cos(a) * 0.45 : 0; gp[i * 3 + 1] = on ? Math.min(2.0, life * 1.3) : -999; gp[i * 3 + 2] = on ? Math.sin(a) * 0.3 : 0;
      gc[i * 3] = 0.05; gc[i * 3 + 1] = 0.05; gc[i * 3 + 2] = 0.08;
    }
    goo.geometry.attributes.position.needsUpdate = true; goo.geometry.attributes.color.needsUpdate = true;
    if (t >= SWAP - 0.3 && t < SWAP + 0.25) { flash.style.background = '#000'; fl = 1 - Math.abs(t - SWAP + 0.025) / 0.3; }
    flash.style.opacity = String(Math.max(0, fl));
    if (t < T0 + FALL * 0.35) {
      cam.position.copy(shoulder).add(new THREE.Vector3(0, 1.5 * ease(Math.min(1, t / 2.2)), 0));
      cam.lookAt(m);
      caption.textContent = 'Saga 2 · LOOK UP';
    } else if (!fallen) {
      const towards = target.clone().sub(m).normalize();
      cam.position.copy(m).addScaledVector(towards, -9).add(new THREE.Vector3(0, 3, 0));
      cam.lookAt(m);
      caption.textContent = '';
    } else if (t < BOND) {
      const k = ease(Math.min(1, Math.max(0, (since - 0.3) / 2.2)));
      const wide = target.clone().add(new THREE.Vector3(11, 5, 0)), near = target.clone().add(new THREE.Vector3(4.2, 1.7, 0));
      cam.position.copy(wide.lerp(near, k));
      cam.lookAt(target.clone().add(new THREE.Vector3(0, 0.4, 0)));
      caption.textContent = since > 1.8 ? 'Something moves inside the rock...' : 'IMPACT';
    } else {
      const bt = t - BOND;
      const ang = bt < 1.9 ? -0.7 + bt * 0.9 : 2.6 + (bt - 1.9) * 0.5;
      const rad = bt < 1.9 ? 3.4 + bt * 0.2 : 3.8 + (bt - 1.9) * 0.35;
      cam.position.set(Math.sin(ang) * rad, 0.9 + Math.min(0.7, bt * 0.2), Math.cos(ang) * rad);
      cam.lookAt(0, 1.0, 0);
      caption.textContent = bt < 1.9 ? 'The symbiote bonds' : 'BACK IN BLACK';
    }
    renderer.render(scene, cam);
  };
};

SCENES.origin = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#0a1022', '#1a2440', true);
  const cam = new THREE.PerspectiveCamera(28, W / H, 0.05, 100);
  scene.add(new THREE.AmbientLight(0xffffff, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-2, 4, -3); scene.add(key);
  const spider = await model('altered_spider', 'textures/spidey/entity/altered_spider.png');
  spider.root.scale.setScalar(1.5 / 16);
  scene.add(spider.root);
  const sym = await model('symbiote', 'textures/spidey/entity/symbiote.png');
  sym.root.scale.setScalar(0.9 / 16);
  sym.root.position.set(-2.2, 0, 1.5);
  scene.add(sym.root);
  const rift = await model('rift', 'textures/spidey/entity/rift.png', { emissive: true, doubleSide: true });
  rift.root.scale.setScalar(1.6 / 16);
  rift.root.position.set(2.4, 0, 2.5);
  rift.root.rotation.y = 0.5;
  scene.add(rift.root);
  const sparks = await particles(scene, 160, [1.6, 0, 2, 3.2, 3.4, 3], 5, 0xffa050, 0.12);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshLambertMaterial({ color: 0x2a2f3a }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  label('Altered Spider', W * 0.5, H * 0.78, 22);
  label('The Symbiote', W * 0.8, H * 0.78, 22);
  label('Incursion Rift', W * 0.2, H * 0.78, 22, '#ffb347');
  return (t) => {
    spider.root.rotation.y = Math.sin(t) * 0.6;
    for (let k = 0; k < 4; k++) {
      poseBone(spider, `legR${k}`, [0, Math.sin(t * 8 + k) * 12, 0]);
      poseBone(spider, `legL${k}`, [0, -Math.sin(t * 8 + k) * 12, 0]);
    }
    for (let k = 0; k < 6; k++) poseBone(sym, `tendril${k}`, [Math.sin(t * 3 + k) * 25, 0, 0]);
    sym.bones.blob.scale.set(1 + Math.sin(t * 2) * 0.05, 1 - Math.sin(t * 2) * 0.05, 1 + Math.sin(t * 2) * 0.05);
    rift.root.scale.setScalar(1.6 / 16 * (1 + Math.sin(t * 4) * 0.04));
    drift(sparks, t, 1.2, 0.2, [1.6, 0, 2, 3.2, 3.4, 3]);
    cam.position.set(0.2, 1.4, -6.5);
    cam.lookAt(0, 0.6, 1.2);
    renderer.render(scene, cam);
  };
};

// ---------------------------------------------------------------------------
// The v2 kit: stance, gadgets, drones, shield, focus heal, Venom Rage and Symbiote Explosion,
// all driven by the add-on's real models and animation file.

function mobPose(m, list, queries) {
  const acc = {};
  for (const [anim, time, w = 1] of list) {
    if (!anim) continue;
    for (const [bone, ch] of Object.entries(sample(anim, time, queries))) {
      acc[bone] ??= { rotation: [0, 0, 0], position: [0, 0, 0] };
      if (ch.rotation) for (let i = 0; i < 3; i++) acc[bone].rotation[i] += ch.rotation[i] * w;
      if (ch.position) for (let i = 0; i < 3; i++) acc[bone].position[i] += ch.position[i] * w;
    }
  }
  for (const name of Object.keys(m.bones)) {
    const a = acc[name];
    poseBone(m, name, a ? a.rotation : [0, 0, 0], a ? a.position : [0, 0, 0]);
  }
}

function zapLine(a, b, seed) {
  const pts = [];
  let s = seed * 9301 + 49297;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  for (let i = 0; i <= 8; i++) {
    const p = new THREE.Vector3().lerpVectors(a, b, i / 8);
    if (i > 0 && i < 8) p.add(new THREE.Vector3(r() * 0.35, r() * 0.35, r() * 0.35));
    pts.push(p);
  }
  const g = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const core = webLine(pts[i], pts[i + 1], 0.025);
    core.material = new THREE.MeshBasicMaterial({ color: 0xe8fbff });
    const glow = webLine(pts[i], pts[i + 1], 0.07);
    glow.material = new THREE.MeshBasicMaterial({ color: 0x38c8ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
    g.add(core, glow);
  }
  return g;
}

function tendril(a, b, t, k, width = 0.09) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const f = i / 10;
    const p = new THREE.Vector3().lerpVectors(a, b, f);
    const wave = Math.sin(f * Math.PI) * (0.35 * Math.sin(t * 5 + k * 1.7 + f * 6));
    p.addScaledVector(side, wave);
    p.y += Math.sin(f * Math.PI) * 0.25 * Math.cos(t * 4 + k);
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geom = new THREE.TubeGeometry(curve, 24, width, 6, false);
  // taper toward the tip
  const pos = geom.attributes.position;
  const center = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const seg = Math.floor(i / 7) / 24;
    curve.getPointAt(Math.min(1, seg), center);
    const v = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).sub(center).multiplyScalar(1 - seg * 0.75).add(center);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  return new THREE.Mesh(geom, new THREE.MeshLambertMaterial({ color: 0x15121c, emissive: 0x220a33 }));
}

SCENES.kit = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#081022', '#1a0c22');
  scene.fog = new THREE.Fog(0x120c1c, 12, 46);
  const cam = new THREE.PerspectiveCamera(36, W / H, 0.1, 200);
  scene.add(new THREE.AmbientLight(0xffffff, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-3, 7, -6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x3aa0ff, 1.8); rim.position.set(5, 3, 6); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshLambertMaterial({ color: 0x23252d }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  // a rooftop edge and a skyline behind
  for (let k = 0; k < 18; k++) {
    const h = 6 + ((k * 37) % 11) * 2.2;
    const b = new THREE.Mesh(new THREE.BoxGeometry(4 + (k % 3), h, 4), new THREE.MeshLambertMaterial({ color: k % 2 ? 0x1b1e2a : 0x222636 }));
    b.position.set(-30 + k * 3.6, h / 2 - 3, 22 + (k % 4) * 3);
    scene.add(b);
  }
  const A = await anims();
  const red = await hero('bnd', ['shooters']);
  const black = await hero('black', []);
  scene.add(red.root, black.root);
  const thugs = [await model('thug_v0', 'textures/spidey/entity/thug_v0.png'), await model('thug_v3', 'textures/spidey/entity/thug_v3.png')];
  for (const th of thugs) scene.add(th.root);
  const drones = [await model('spider_drone', 'textures/spidey/entity/spider_drone.png', { emissive: true }),
    await model('spider_drone', 'textures/spidey/entity/spider_drone.png', { emissive: true })];
  for (const d of drones) scene.add(d.root);
  const shield = await model('web_shield', 'textures/spidey/entity/web_shield.png', { doubleSide: true });
  shield.material.transparent = true; shield.material.opacity = 0.85; shield.material.alphaTest = 0.2;
  scene.add(shield.root);
  const heal = await particles(scene, 60, [-0.6, 0, -0.6, 0.6, 2.2, 0.6], 4, 0x7aff8a, 0.16);
  const SEG = [
    ['FIGHT STANCE', 'hold Spider Strike near enemies', 3.2],
    ['ELECTRIC WEB', 'Gadgets: use (chains to enemies close by)', 2.4],
    ['SPIDER-DRONES', 'Gadgets: robot spiders zap your enemies for 20 s', 3.2],
    ['WEB SHIELD', 'Gadgets: a web dome that soaks up 10 hits', 2.6],
    ['FOCUS HEAL', 'sneak + use Spider-Sense: half a Focus bar = +8 health', 1.8],
    ['VENOM RAGE', 'Symbiote: +50% damage, tendrils strike everyone close', 3.6],
    ['SYMBIOTE EXPLOSION', 'Symbiote: the suit bursts out in every direction', 2.4],
  ];
  const starts = [];
  let acc = 0;
  for (const sg of SEG) { starts.push(acc); acc += sg[2]; }
  const TOTAL = acc;
  const nameL = label('', W / 2, 24, 34, '#ffffff');
  const ctrlL = label('', W / 2, 70, 18, '#7fe0ff');
  label('RENDER · the add-on\'s real models and animation file (not an in-game capture)', W / 2, H - 38, 15, '#9aa0aa');
  let fx = [];
  const add = (o) => { scene.add(o); fx.push(o); };
  return (t) => {
    t = Math.min(t, TOTAL - 0.01);
    for (const o of fx) scene.remove(o);
    fx = [];
    let i = SEG.length - 1;
    while (i > 0 && t < starts[i]) i--;
    const lt = t - starts[i];
    const [nm, ctrl] = SEG[i];
    nameL.textContent = nm;
    ctrlL.textContent = ctrl;
    const symb = i >= 5;
    const h = symb ? black : red;
    red.root.visible = !symb; black.root.visible = symb;
    h.root.position.set(0, 0, 0);
    h.root.rotation.y = Math.PI;
    const list = [[vanillaBase(t, 0), t, 0.5]];
    const q = { life_time: t, vertical_speed: 0 };
    if (i === 0 || i === 2 || i === 3) list.push([A['player.stance'], lt + 1]);
    if (i === 1) list.push([A['player.thwip_r'], lt]);
    if (i === 4) list.push([A['player.breathe'], lt]);
    if (i === 5) list.push([A['player.roar'], lt]);
    if (i === 6) list.push([A['player.surge'], lt]);
    h.pose(list, q);
    // thugs: walk in during the stance, flinch when hit, fly back from the explosion
    const hits = [];
    thugs.forEach((th, k) => {
      const x = k ? -0.9 : 0.9;
      let z = 3.0, y = 0, moving = 0, hurt = 0;
      if (i === 0) { z = 5.5 - Math.min(2.5, lt * 1.1); moving = lt < 2.3 ? 1 : 0; }
      if (i === 1 && lt > 0.25 && lt < 1.2) hurt = 6 * (1 - (lt - 0.25) / 0.95);
      if (i === 2 && Math.sin(lt * 6 + k * 2) > 0.85) { hurt = 5; hits.push(k); }
      if (i === 5 && lt > 1.2 && Math.sin(lt * 5 + k * 1.5) > 0.6) { hurt = 6; hits.push(k); }
      if (i === 6 && lt > 0.45) { const f = Math.min(1, (lt - 0.45) / 0.6); z = 3.0 + f * 4.5; y = Math.sin(f * Math.PI) * 1.6; hurt = 6; }
      th.root.position.set(x, y, z);
      th.root.rotation.y = 0;
      mobPose(th, [[A['humanoid.look'], t], [A['humanoid.life'], t], [A['humanoid.walk'], t], [A['humanoid.idle'], t]],
        { life_time: t, modified_distance_moved: t * 2.2, modified_move_speed: moving * 0.55, hurt_time: hurt, target_x_rotation: 0, target_y_rotation: 0 });
    });
    const hand = handWorld(h, 'r');
    const chestP = new THREE.Vector3(0, 1.35, 0.1);
    if (i === 1 && lt > 0.12 && lt < 1.3) {
      add(zapLine(hand, new THREE.Vector3(0.9, 1.2, 3.0), Math.floor(t * 20)));
      if (lt > 0.4) add(zapLine(new THREE.Vector3(0.9, 1.2, 3.0), new THREE.Vector3(-0.9, 1.2, 3.0), Math.floor(t * 20) + 3));
    }
    drones.forEach((d, k) => {
      d.root.visible = i === 2;
      if (i !== 2) return;
      const a = lt * 1.6 + k * Math.PI;
      d.root.position.set(Math.cos(a) * 1.4, 2.3 + Math.sin(lt * 3 + k) * 0.15, Math.sin(a) * 1.4);
      d.root.rotation.y = -a;
      d.root.scale.setScalar(1 / 16);
      mobPose(d, [[A['drone.fly'], lt]], { life_time: t });
      if (hits.includes(k)) add(zapLine(d.root.position.clone(), new THREE.Vector3(k ? -0.9 : 0.9, 1.2, 3.0), Math.floor(t * 20) + k));
    });
    shield.root.visible = i === 3;
    if (i === 3) {
      shield.root.position.set(0, 0, 0);
      shield.root.scale.setScalar((1 / 16) * Math.min(1, lt / 0.3));
      mobPose(shield, [[A['web_shield.spin'], lt]], { life_time: t });
    }
    heal.visible = i === 4;
    if (i === 4) drift(heal, lt, 1.2, 0.15, [-0.6, 0, -0.6, 0.6, 2.2, 0.6]);
    if (i === 5 && lt > 0.5) {
      for (let k = 0; k < 4; k++) {
        const hit = hits.length && k < 2 && Math.sin(lt * 5 + k * 1.5) > 0.6;
        const tip = hit ? new THREE.Vector3(k ? -0.9 : 0.9, 1.3, 3.0)
          : new THREE.Vector3(Math.cos(k * 1.4 + lt) * 1.6, 2.0 + Math.sin(lt * 2 + k) * 0.6, -1.0 + Math.sin(k * 1.4 + lt) * 0.8);
        add(tendril(chestP, tip, t, k, 0.08));
      }
    }
    if (i === 6 && lt > 0.35 && lt < 1.6) {
      const f = Math.min(1, (lt - 0.35) / 0.25) * (lt > 1.2 ? (1.6 - lt) / 0.4 : 1);
      for (let k = 0; k < 12; k++) {
        const a = k * Math.PI / 6;
        const tip = chestP.clone().add(new THREE.Vector3(Math.cos(a), 0.25 * Math.sin(k * 2.3), Math.sin(a)).multiplyScalar(0.3 + 3.2 * f));
        add(tendril(chestP, tip, t, k, 0.1));
      }
    }
    // side-on camera: the hero on the left, the thugs on the right
    const a = 1.25 + Math.sin(t * 0.25) * 0.12;
    cam.position.set(Math.sin(a) * 7.0, 2.3, Math.cos(a) * 7.0 + 1.4);
    cam.lookAt(0, 1.15, 1.5);
    renderer.render(scene, cam);
  };
};

// A full-body hero on a green key background (cut out for the menu mockup)
// one face, close up, on a plain background (tools/pack_icon.py cuts it out for the pack icon)
SCENES.face = async () => {
  const qs = new URLSearchParams(location.search);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#' + (qs.get('bg') || '000000'));
  const cam = new THREE.PerspectiveCamera(22, W / H, 0.05, 50);
  scene.add(new THREE.AmbientLight(0xffffff, 1.15));
  const key = new THREE.DirectionalLight(0xfff2e4, 2.9); key.position.set(-3, 4, -5); scene.add(key);
  const rim = new THREE.DirectionalLight(new THREE.Color('#' + (qs.get('rim') || 'ff4050')), 3.2); rim.position.set(4, 2, 3); scene.add(rim);
  const A = await anims();
  const [kind, id] = (qs.get('who') || 'suit:classic').split(':');
  const e = kind === 'suit' ? await hero(id, []) : await model(id, `textures/spidey/entity/${id}.png`, { emissive: true });
  if (kind !== 'suit') e.root.scale.setScalar(1 / 16);
  scene.add(e.root);
  const look = Number(qs.get('look') || 1.62);
  return (t) => {
    if (kind === 'suit') e.pose([[vanillaBase(0.4, 0), 0.4]], { life_time: 0.4 });
    else mobPoseScaled(e, [[A['humanoid.idle'], 0.4]], { life_time: 0.4 });
    e.root.rotation.y = Number(qs.get('turn') || 0);
    cam.position.set(0, look - 0.1, -Number(qs.get('dist') || 3.1));
    cam.lookAt(0, look, 0);
    renderer.render(scene, cam);
  };
};

SCENES.portrait = async () => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x00ff00);
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 50);
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-3, 5, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x40e0ff, 2.0); rim.position.set(4, 3, -5); scene.add(rim);
  const A = await anims();
  const h = await hero(new URLSearchParams(location.search).get('suit') || window.PORTRAIT_SUIT || 'bnd', ['shooters']);
  scene.add(h.root);
  return (t) => {
    h.root.rotation.y = 0.35;
    h.pose([[vanillaBase(t, 0), t, 0.6], [A['player.stance'], 2]], { life_time: t });
    cam.position.set(0, 1.0, 5.2);
    cam.lookAt(0, 0.95, 0);
    renderer.render(scene, cam);
  };
};

// Close-up of an Echo Fragment at the Church echo spot, as the game draws it:
// geometry.spidey.echo_fragment, render scale 1.0, entity_emissive (always full
// bright, but it casts no light), animation.spidey.echo.idle. Right panel: the item.
SCENES.echo = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#0b0618', '#3a1412');
  scene.fog = new THREE.Fog(0x2a0f14, 14, 70);
  const cam = new THREE.PerspectiveCamera(34, W / H, 0.05, 400);
  scene.add(new THREE.AmbientLight(0xffe6d8, 0.75));
  const key = new THREE.DirectionalLight(0xffd0b0, 1.1); key.position.set(-40, 80, -30); scene.add(key);
  await buildCity(scene, { origin: [-80, 0, -80], light: true });
  const gem = await model('echo_fragment', 'textures/spidey/entity/echo_fragment.png', { emissive: true });
  gem.root.scale.setScalar(1 / 16);
  const spot = new THREE.Vector3(16.5 - 80, 2, 92.5 - 80); // INFO.echoes[0], the Church
  gem.root.position.copy(spot);
  scene.add(gem.root);
  const ash = await particles(scene, 400, [-80, 0, 0, -45, 30, 30], 2, 0xcccccc, 0.12);
  const qs = new URLSearchParams(location.search);
  if (qs.get('item') !== '0') {
    const box = document.createElement('div');
    Object.assign(box.style, { position: 'fixed', right: '4%', top: '18%', width: '26%', padding: '18px', background: 'rgba(16,0,24,.86)', border: '3px solid #2a0a5e', outline: '2px solid #120018', textAlign: 'center', font: 'bold 20px "Trebuchet MS", sans-serif', color: '#fff' });
    const img = document.createElement('img');
    img.src = RP + 'textures/spidey/items/echo_fragment.png';
    Object.assign(img.style, { width: '60%', imageRendering: 'pixelated', display: 'block', margin: '6px auto 12px' });
    const name = document.createElement('div'); name.textContent = 'Echo Fragment'; name.style.color = '#55ffff';
    const sub = document.createElement('div'); sub.textContent = 'Inventory icon (gets the enchant shimmer in game)'; Object.assign(sub.style, { font: '14px "Trebuchet MS", sans-serif', color: '#bbb', marginTop: '8px' });
    box.append(img, name, sub);
    document.body.appendChild(box);
  }
  label('Echo Fragment at the Church', W * (qs.get('item') === '0' ? 0.5 : 0.36), H * 0.88, 24);
  const yaw = parseFloat(qs.get('yaw') || '0.6');
  return (t) => {
    // animation.spidey.echo.idle (Molang sin() takes degrees)
    const sd = (deg) => Math.sin(deg * Math.PI / 180), cd = (deg) => Math.cos(deg * Math.PI / 180);
    poseBone(gem, 'root', [0, 0, 0], [0, sd(t * 120) * 1.2, 0]);
    poseBone(gem, 'gem', [0, t * 55, 0], null, 1 + sd(t * 300) * 0.035);
    poseBone(gem, 'orbit', [0, t * -130, 0], [0, sd(t * 200) * 0.6, 0]);
    poseBone(gem, 'halo', [sd(t * 50) * 9, t * -40, cd(t * 40) * 6]);
    drift(ash, t, -1.0, 0.6, [-80, 0, 0, -45, 30, 30]);
    const a = yaw + t * 0.05;
    const tx = spot.x + (qs.get("item") === "0" ? 0 : 0.9);
    cam.position.set(spot.x + Math.sin(a) * 4.0, spot.y + 1.6, spot.z + Math.cos(a) * 4.0);
    cam.lookAt(tx, spot.y + 0.85, spot.z);
    renderer.render(scene, cam);
  };
};

// Close-up of the two HD creatures (models at 2x, drawn at half scale in game)
SCENES.creatures = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#0b0f1e', '#1d2742', true);
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 100);
  scene.add(new THREE.AmbientLight(0xffffff, 1.2));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-3, 5, -4); scene.add(key);
  const rim = new THREE.DirectionalLight(0x6080ff, 1.6); rim.position.set(4, 2, 5); scene.add(rim);
  const spider = await model('altered_spider', 'textures/spidey/entity/altered_spider.png');
  spider.root.scale.setScalar(1.7 / 32);
  spider.root.position.set(-0.75, 0, 0);
  scene.add(spider.root);
  const sym = await model('symbiote', 'textures/spidey/entity/symbiote.png');
  sym.root.scale.setScalar(1.7 * 0.75 / 32);
  sym.root.position.set(0.85, 0, 0);
  scene.add(sym.root);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshLambertMaterial({ color: 0x252a36 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  label('Altered Spider', W * 0.3, H * 0.88, 22);
  label('The Symbiote', W * 0.72, H * 0.88, 22);
  const qs = new URLSearchParams(location.search);
  const yaw = parseFloat(qs.get('yaw') || '2.5');
  const syaw = parseFloat(qs.get('syaw') || '2.9');
  return (t) => {
    spider.root.rotation.y = yaw + Math.sin(t * 0.7) * 0.4;
    sym.root.rotation.y = syaw + Math.sin(t * 0.5) * 0.5;
    for (let k = 0; k < 4; k++) {
      poseBone(spider, `legR${k}`, [0, Math.sin(t * 6 + k * 1.6) * 10, Math.abs(Math.cos(t * 6 + k * 1.6)) * 8]);
      poseBone(spider, `legL${k}`, [0, -Math.sin(t * 6 + k * 1.6 + 1) * 10, Math.abs(Math.cos(t * 6 + k * 1.6 + 1)) * 8]);
    }
    for (let k = 0; k < 6; k++) poseBone(sym, `tendril${k}`, [Math.sin(t * 2 + k) * 14, Math.cos(t * 1.7 + k) * 10, 0]);
    cam.position.set(0, 1.25, 3.9);
    cam.lookAt(0, 0.22, 0);
    renderer.render(scene, cam);
  };
};

// The 7 henchmen (spidey:thug variants) in their hold poses, as the game's animations set them
const HENCH_HOLD = [
  { rightArm: [-14, 0, 0] },
  { rightArm: [-14, 0, 0] },
  { rightArm: [-80, -15, 0], leftArm: [-80, 25, 0] },
  { rightArm: [-14, 0, 0], leftArm: [-55, 10, 0] },
  { rightArm: [-40, -10, 0], leftArm: [-45, 35, 0] },
  { rightArm: [-14, 0, 0], leftArm: [-20, 0, -8] },
  { rightArm: [-35, -10, 0], leftArm: [-40, 28, 0] },
];
SCENES.henchmen = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#0c0f1c', '#2a0a10');
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 200);
  scene.add(new THREE.AmbientLight(0xffffff, 1.7));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-3, 6, -7); scene.add(key);
  const rim = new THREE.DirectionalLight(0x6688ff, 1.6); rim.position.set(4, 3, 6); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshLambertMaterial({ color: 0x15161e }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const names = ['Street Crew', 'Volt Gang', 'Jack Crew', 'Redline Riot', 'Redline Rifle', 'Chrono Raider', 'Chrono Brute'];
  const only = new URLSearchParams(location.search).get('v');
  const mobs = [];
  for (let k = 0; k < 7; k++) {
    const m = await model(`thug_v${k}`, `textures/spidey/entity/thug_v${k}.png`, { emissive: true });
    const n = 7;
    m.root.position.set((k - (n - 1) / 2) * -1.45, 0, Math.abs(k - 3) * 0.35);
    m.root.rotation.y = Math.PI + (k - 3) * 0.1;
    if (k === 6) m.root.scale.setScalar(1.3 / 16);
    scene.add(m.root);
    mobs.push(m);
  }
  const labels = names.map((nm) => label(nm, 0, 0, 15));
  return (t) => {
    const yaw = Number(new URLSearchParams(location.search).get('yaw') ?? window.HENCH_YAW ?? 0);
    const a = Math.sin(t * 0.4) * 0.1 + yaw;
    cam.position.set(Math.sin(a) * 12.5, 1.9, Math.cos(a) * 12.5);
    cam.lookAt(0, 1.05, 0);
    cam.updateMatrixWorld();
    mobs.forEach((m, k) => {
      const h = HENCH_HOLD[k];
      for (const b of ['rightArm', 'leftArm']) poseBone(m, b, h[b] || [Math.sin(t * 2 + k) * 4, 0, b === 'rightArm' ? 4 : -4]);
      if (k === 6) poseBone(m, 'head', [5, 0, 0]);
      const v = new THREE.Vector3(m.root.position.x, k === 6 ? 2.9 : 2.3, m.root.position.z).project(cam);
      labels[k].style.left = ((v.x + 1) / 2 * W) + 'px';
      labels[k].style.top = ((1 - v.y) / 2 * H - 24 - (k % 2) * 20) + 'px';
    });
    renderer.render(scene, cam);
  };
};


// A studio lineup of anything in the pack, posed with its real animations.
// one or more particle effects on a floor: ?fx=shockwave,impact_flash&at=0.15 (played once at t = 0)
SCENES.fx = async () => {
  const qs = new URLSearchParams(location.search);
  const scene = new THREE.Scene();
  skyBackground(scene, '#223049', '#50607c', false);
  const cam = new THREE.PerspectiveCamera(45, W / H, 0.1, 200);
  const ids = (qs.get('fx') || 'shockwave').split(',');
  const fx = new Fx(scene);
  await fx.preload(ids.map((i) => 'spidey:' + i));
  const gap = Number(qs.get('gap') || 7);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 60), new THREE.MeshBasicMaterial({ color: 0x3f4b5e }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const grid = new THREE.GridHelper(60, 60, 0x55637a, 0x4a576c);
  grid.position.y = 0.01;
  scene.add(grid);
  const y = Number(qs.get('fy') || 0);
  ids.forEach((id, k) => {
    const x = (k - (ids.length - 1) / 2) * gap;
    label(id, (0.5 + (k - (ids.length - 1) / 2) / ids.length) * W, H - 34, 17);
    fx.play('spidey:' + id, new THREE.Vector3(-x, y, 0), { vars: { 'd.x': 1, 'd.y': 0, 'd.z': 0 } });
  });
  await new Promise((r) => setTimeout(r, 400));
  const dist = Number(qs.get('dist') || 12);
  cam.position.set(0, dist * 0.42, -dist);
  cam.lookAt(0, 0.8, 0);
  return (t) => { fx.update(t, cam); renderer.render(scene, cam); };
};

// ?list=suit:classic,mob:doom&names=A,B&yaw=&dist=&ly=&y=&gap=&anim=<mob anims, comma+>&back=1&turn=1&bg=dark|warm|cold&title=
const MOB_SPEC = {
  wolverine: { anims: ['humanoid.idle', 'humanoid.stance'] }, deadpool: { anims: ['humanoid.idle', 'humanoid.stance', 'deadpool.sheathed'] },
  venom: { scale: 1.5, anims: ['humanoid.idle', 'venom.tendrils', 'venom.breathe'] },
  doc_ock: { scale: 1.05, anims: ['humanoid.idle', 'ock.arms'], glow: true }, sandman: { scale: 1.12, anims: ['humanoid.idle', 'sandman.fists_off', 'sandman.swirl_off'], glow: true },
  electro: { anims: ['humanoid.idle', 'electro.crackle'], glow: true }, lizard: { scale: 1.2, anims: ['humanoid.idle', 'lizard.tail', 'lizard.jaw'], glow: true },
  goblin: { scale: 1.05, anims: ['goblin.ride'], y: 0.9, glow: true },
  altered_spider: { scale: 0.5, anims: ['spider.idle', 'spider.walk'], glow: true, top: 1.2 }, symbiote: { scale: 0.85, anims: ['symbiote.wobble'], glow: true },
  doom: { anims: ['humanoid.idle', 'humanoid.cape'] }, god_doom: { scale: 1.25, anims: ['humanoid.idle', 'humanoid.cape', 'god_doom.halo'] }, witch: { anims: ['humanoid.levitate', 'humanoid.cape', 'witch.orbs'], y: 0.15 },
  thunder_guard: { scale: 1.08, anims: ['humanoid.idle', 'humanoid.cape', 'guard.hold'] }, gamma_baron: { scale: 1.45, anims: ['humanoid.idle'] }, pharaoh: { scale: 1.1, anims: ['humanoid.idle', 'humanoid.cape', 'pharaoh.hold'] },
  source: { anims: ['humanoid.idle', 'source.halo'] }, doombot: { anims: ['humanoid.idle'] },
};
SCENES.lineup = async () => {
  const qs = new URLSearchParams(location.search);
  const scene = new THREE.Scene();
  const bg = { dark: ['#0b0d18', '#23101a'], warm: ['#1a0c0a', '#4a1c10'], cold: ['#070c1a', '#12324a'], green: ['#06120c', '#12402a'], cosmic: ['#0a0620', '#2a1160'] }[qs.get('bg') || 'dark'];
  skyBackground(scene, bg[0], bg[1]);
  const cam = new THREE.PerspectiveCamera(28, W / H, 0.05, 200);
  scene.add(new THREE.AmbientLight(0xffffff, 1.35));
  const key = new THREE.DirectionalLight(0xffffff, 2.7); key.position.set(-3, 6, -7); scene.add(key);
  const rim = new THREE.DirectionalLight(0x7799ff, 1.8); rim.position.set(5, 3, 6); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 64), new THREE.MeshLambertMaterial({ color: 0x171923 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const A = await anims();
  const items = (qs.get('list') || 'suit:classic').split(',');
  const names = (qs.get('names') || '').split(',');
  const gap = Number(qs.get('gap') || 1.5), back = qs.get('back') === '1';
  const extra = (qs.get('anim') || '').split('+').filter(Boolean);
  const list = [];
  for (let k = 0; k < items.length; k++) {
    const [kind, id] = items[k].split(':');
    const x = -(k - (items.length - 1) / 2) * gap;
    const e = { kind, id, name: names[k] || '' };
    if (kind === 'suit') {
      e.h = await hero(id, (qs.get('gear') || '').split('+').filter(Boolean));
      e.h.root.position.set(x, 0, Math.abs(x) * 0.12);
      e.root = e.h.root; e.top = 2.15;
    } else {
      const spec = MOB_SPEC[id] || { anims: ['humanoid.idle'] };
      e.spec = spec;
      e.m = await model(id, `textures/spidey/entity/${id}.png`, { emissive: spec.glow !== false });
      e.m.root.position.set(x, spec.y || 0, Math.abs(x) * 0.12);
      e.m.root.scale.setScalar((spec.scale || 1) / 16);
      e.root = e.m.root; e.top = Number(qs.get('top') || spec.top || 2.15 * (spec.scale || 1));
    }
    e.root.rotation.y = Number(qs.get('face') || 0) + Math.PI * (back ? 1 : 0) - x * 0.09;
    e.base = e.root.rotation.y;
    scene.add(e.root);
    list.push(e);
  }
  const labels = list.map((e) => label(e.name, 0, 0, Number(qs.get('fs') || 17)));
  if (qs.get('title')) label(qs.get('title'), W / 2, H * 0.05, 26);
  const dist = Number(qs.get('dist') || 9), yaw = Number(qs.get('yaw') || 0), ly = Number(qs.get('ly') || 1), cy = Number(qs.get('y') || 1.6);
  return (t) => {
    const a = yaw + Math.sin(t * 0.5) * 0.14;
    cam.position.set(Math.sin(a) * dist, cy, -Math.cos(a) * dist);
    cam.lookAt(0, ly, 0);
    cam.updateMatrixWorld();
    list.forEach((e, k) => {
      if (qs.get('turn') === '1') e.root.rotation.y = e.base + t * 0.8;
      const vs = (qs.get('vs') || '0').split(',').map(Number);
      // ph: how far apart (in steps) the characters are, so one picture shows the whole cycle
      const q = { life_time: t + k, anim_time: t, modified_distance_moved: Number(qs.get('walk') || 0) * t * 20 + k * Number(qs.get('ph') || 0) * 9.4315, modified_move_speed: Number(qs.get('walk') || 0),
        vertical_speed: vs[k % vs.length], ground_speed: Number(qs.get('gs') || 0), yaw_speed: Number(qs.get('ys') || 0) };
      if (e.kind === 'suit') e.h.pose([[vanillaBase(t + k, 0), t], [VANILLA_WALK, t], ...(extra.length ? extra : ['player.stance']).map((n) => [A[n], A[n]?.length ? t % A[n].length : t])], q);
      else mobPoseScaled(e.m, [...e.spec.anims.filter((n) => !(extra.length && n === 'humanoid.stance')), ...extra].map((n) => [A[n], A[n]?.length ? (t + k * 0.2) % A[n].length : t]), q);
      const v = new THREE.Vector3(e.root.position.x, e.top + (e.spec?.y || 0), e.root.position.z).project(cam);
      labels[k].style.left = ((v.x + 1) / 2 * W) + 'px';
      labels[k].style.top = ((1 - v.y) / 2 * H - 26) + 'px';
    });
    renderer.render(scene, cam);
  };
};

// the game's own walk cycle (move.arms / move.legs), which the add-on's poses cancel
const VANILLA_WALK = { loop: true, length: 0, bones: {
  leftArm: { rotation: [(Q, V) => V.tcos0, () => 0, () => 0] }, rightArm: { rotation: [(Q, V) => -V.tcos0, () => 0, () => 0] },
  leftLeg: { rotation: [(Q, V) => V.tcos0 * -1.4, () => 0, () => 0] }, rightLeg: { rotation: [(Q, V) => V.tcos0 * 1.4, () => 0, () => 0] } } };

// Saga 5: the five villains and the two allied Spider-Men, posed with their real animations
function mobPoseScaled(m, list, queries) {
  const acc = {};
  for (const [anim, time, w = 1] of list) {
    if (!anim) continue;
    for (const [bone, ch] of Object.entries(sample(anim, time, queries))) {
      acc[bone] ??= { rotation: [0, 0, 0], position: [0, 0, 0], scale: null };
      if (ch.rotation) for (let i = 0; i < 3; i++) acc[bone].rotation[i] += ch.rotation[i] * w;
      if (ch.position) for (let i = 0; i < 3; i++) acc[bone].position[i] += ch.position[i] * w;
      if (ch.scale) acc[bone].scale = ch.scale;
    }
  }
  for (const [name, b] of Object.entries(m.bones)) {
    const a = acc[name];
    poseBone(m, name, a ? a.rotation : [0, 0, 0], a ? a.position : [0, 0, 0]);
    const sc = a?.scale ?? [1, 1, 1];
    b.scale.set(sc[0], sc[1], sc[2]);
  }
}

SCENES.villains = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#0a0d1c', '#2b0c12');
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 200);
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-3, 6, -7); scene.add(key);
  const rim = new THREE.DirectionalLight(0x6688ff, 1.5); rim.position.set(4, 3, 6); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 48), new THREE.MeshLambertMaterial({ color: 0x15161e }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const A = await anims();
  const qs = new URLSearchParams(location.search);
  const only = qs.get('v');
  const LIST = [
    { id: 'doc_ock', name: 'Doctor Octopus', scale: 1.05, anims: ['humanoid.idle', 'ock.arms'] },
    { id: 'sandman', name: 'Sandman', scale: 1.12, anims: ['humanoid.slam'], hide: [] },
    { id: 'electro', name: 'Electro', scale: 1.0, anims: ['humanoid.idle', 'electro.crackle'] },
    { id: 'lizard', name: 'Lizard', scale: 1.2, anims: ['humanoid.idle', 'lizard.tail', 'lizard.jaw'] },
    { id: 'goblin', name: 'Green Goblin', scale: 1.05, anims: ['goblin.ride'], y: 0.9 },
  ];
  const mobs = [];
  const shown = only ? LIST.filter((v) => v.id === only) : LIST;
  for (let k = 0; k < shown.length; k++) {
    const v = shown[k];
    const m = await model(v.id, `textures/spidey/entity/${v.id}.png`, { emissive: true });
    const n = shown.length;
    const a = n === 1 ? 0 : (k / (n - 1) - 0.5) * 2.1;
    m.root.position.set(Math.sin(a) * 6.5, v.y ?? 0, -Math.cos(a) * 6.5 + 6.5);
    m.root.rotation.y = Math.PI - a * 0.9;
    m.root.scale.setScalar(v.scale / 16);
    scene.add(m.root);
    mobs.push({ m, v });
  }
  const labels = shown.map((v) => label(v.name, 0, 0, 17));
  return (t) => {
    const yaw = Number(qs.get('yaw') ?? 0);
    const dist = Number(qs.get('dist') ?? (only ? 4.2 : 13.5));
    const a = Math.sin(t * 0.4) * 0.12 + yaw;
    cam.position.set(Math.sin(a) * dist, only ? 1.6 + (shown[0].y ?? 0) : 2.0, Math.cos(a) * dist);
    cam.lookAt(0, only ? 1.3 + (shown[0].y ?? 0) * 0.8 : 1.2, 0);
    cam.updateMatrixWorld();
    mobs.forEach(({ m, v }, k) => {
      mobPoseScaled(m, v.anims.map((nm) => [A[nm], t]), { life_time: t + k * 3, anim_time: t, property: () => (v.prop ?? 0) });
      const p = new THREE.Vector3(m.root.position.x, (v.y ?? 0) + 2.75 * v.scale, m.root.position.z).project(cam);
      labels[k].style.left = ((p.x + 1) / 2 * W) + 'px';
      labels[k].style.top = ((1 - p.y) / 2 * H - 18 - (k % 2) * 18) + 'px';
    });
    renderer.render(scene, cam);
  };
};

// Overworld landmarks, built by the SAME generator the add-on runs in-game (block tiles approximated).
SCENES.sites = async () => {
  const qs = new URLSearchParams(location.search);
  const kind = qs.get('k') || 'apartment';
  const info = siteInfo(kind);
  const scene = new THREE.Scene();
  const night = qs.get('night') === '1';
  skyBackground(scene, night ? '#0b1030' : '#6fa8e8', night ? '#3a2340' : '#cfe3f5', night);
  const cam = new THREE.PerspectiveCamera(40, W / H, 0.3, 900);
  scene.add(new THREE.AmbientLight(0xffffff, night ? 0.7 : 1.35));
  const sun = new THREE.DirectionalLight(night ? 0x8899ff : 0xfff2dd, night ? 0.8 : 1.6); sun.position.set(-30, 60, -20); scene.add(sun);
  const below = info.below || 0;
  const cut = qs.get('cut') === '1';
  const prefill = (sink) => {
    // surrounding ground for sites that dig in (not for a cutaway of the sewer lab)
    if (cut) return;
    if (below) sink.fill(0, -below, 0, info.w - 1, -1, info.d - 1, 'minecraft:dirt');
  };
  // cutaway: everything underground in front of z = cz, and the lab ceiling, is left out
  const cz = Number(qs.get('cz') ?? 3), ceil = Number(qs.get('ceil') ?? -7);
  const dropped = (x, y, z) => y < 0 && (z < cz || y >= ceil);
  const cutSink = (sink) => ({
    set: (x, y, z, b) => { if (!dropped(x, y, z)) sink.set(x, y, z, b); },
    fill: (x0, y0, z0, x1, y1, z1, b) => {
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
        for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
          for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) if (!dropped(x, y, z)) sink.set(x, y, z, b);
    },
  });
  await buildCity(scene, { origin: [-info.w / 2, 0, -info.d / 2], gen: (sink) => generateSite(kind, cut ? cutSink(sink) : sink), w: info.w, d: info.d, prefill });
  if (!cut) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ color: night ? 0x1f3418 : 0x5d8a3a }));
    g.rotation.x = -Math.PI / 2; g.position.y = 0.98;
    // a hole where the site is, so its own ground shows
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 1, 4), new THREE.MeshBasicMaterial({ visible: false }));
    scene.add(ring);
    const mask = new THREE.Shape([[-300, -300], [300, -300], [300, 300], [-300, 300]].map(([x, y]) => new THREE.Vector2(x, y)));
    const hw = info.w / 2, hd = info.d / 2;
    mask.holes.push(new THREE.Path([[-hw, -hd], [-hw, hd], [hw, hd], [hw, -hd]].map(([x, y]) => new THREE.Vector2(x, y))));
    const ground = new THREE.Mesh(new THREE.ShapeGeometry(mask), g.material);
    ground.rotation.x = -Math.PI / 2; ground.position.y = 0.99;
    scene.add(ground);
  }
  const yaw0 = Number(qs.get('yaw') ?? 0.7);
  const dist = Number(qs.get('dist') ?? Math.max(info.w, info.d) * 1.25);
  const elev = Number(qs.get('elev') ?? 0.5);
  const lookY = Number(qs.get('ly') ?? Math.min(12, info.h * 0.3));
  const spin = Number(qs.get('spin') ?? 0.08);
  return (t) => {
    const a = yaw0 + t * spin;
    cam.position.set(Math.sin(a) * dist * Math.cos(elev), lookY + dist * Math.sin(elev), -Math.cos(a) * dist * Math.cos(elev));
    cam.lookAt(0, lookY, 0);
    renderer.render(scene, cam);
  };
};

// ---------------------------------------------------------------------------
window.SPIDEY = {
  async init(name) {
    const draw = await SCENES[name]();
    window.SPIDEY.draw = draw;
    draw(0);
    return true;
  },
  frame(t) {
    window.SPIDEY.draw(t);
    return renderer.domElement.toDataURL('image/png');
  },
};
window.READY = true;
