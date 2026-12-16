// Preview renderer: loads the add-on's real models + textures and renders
// scenes for screenshots / videos. Driven by preview/capture.mjs.
import * as THREE from 'three';
import { buildModel, loadTexture, fetchJSON, poseBone } from './bedrock.js';
import { buildCity } from './city.js';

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
  const atlas = await tex('textures/spidey/particles.png');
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
  return (t) => {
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

SCENES.swing = async () => {
  const scene = new THREE.Scene();
  skyBackground(scene, '#0b0618', '#3a1412');
  scene.fog = new THREE.Fog(0x4a1a14, 30, 200);
  const cam = new THREE.PerspectiveCamera(60, W / H, 0.1, 800);
  scene.add(new THREE.AmbientLight(0xffe6d8, 1.1));
  const key = new THREE.DirectionalLight(0xffd0b0, 1.6); key.position.set(-40, 80, -30); scene.add(key);
  const cityInfo = await buildCity(scene, { origin: [-80, 0, -80], light: true });
  const planet = await model('planet', 'textures/spidey/entity/planet.png', { emissive: true });
  planet.root.scale.setScalar(2.4); planet.root.position.set(30, 150, 140); scene.add(planet.root);
  const hero = await suit('bnd');
  scene.add(hero.root);
  const ash = await particles(scene, 1200, [-90, 0, -90, 90, 90, 90], 2, 0xcccccc, 0.45);
  let line = null;
  // Swing down the central avenue. Each anchor is a real block on a facade beside
  // the avenue (found the way the add-on's findAnchor looks for one), falling back
  // to a "sky anchor" like the add-on's optional setting does when nothing is near.
  const street = cityInfo.avenueX;
  const L = 16, AY = 36, SPAN = 0.9, STEP = 2 * Math.sin(SPAN) * L;
  const anchors = [];
  // 6 swings fit inside the 160-block city (world z -80..80)
  for (let k = 0; k < 6; k++) {
    const az = -72 + k * STEP;
    const pref = k % 2 ? 1 : -1;
    let hit = null;
    for (const side of [pref, -pref]) {
      for (let d = 5; d <= 22 && !hit; d++) {
        for (const dy of [0, 2, -2, 4, -4]) if (!hit && cityInfo.solid(street + side * d, AY + dy, az)) hit = new THREE.Vector3(street + side * d - side * 0.05, AY + dy, az);
      }
      if (hit) break;
    }
    anchors.push(hit ?? new THREE.Vector3(street + pref * 9, AY + 4, az));
  }
  const PERIOD = 1.5;
  const pathAt = (t) => {
    const k = Math.min(anchors.length - 1, Math.floor(t / PERIOD));
    const f = Math.min(1, t / PERIOD - k);
    const A = anchors[k];
    const ang = -SPAN + 2 * SPAN * (0.5 - 0.5 * Math.cos(Math.PI * f)) ;
    const side = Math.sign(A.x - street) || 1;
    const pos = new THREE.Vector3(street + side * 1.6 * Math.cos(ang * 1.7), AY - Math.cos(ang) * L, A.z + Math.sin(ang) * L);
    return { k, A, ang, side, pos };
  };
  const camPos = new THREE.Vector3();
  return (t) => {
    const { A, ang, side, pos } = pathAt(t);
    hero.root.position.copy(pos).add(new THREE.Vector3(0, -1.0, 0));
    hero.root.rotation.set(0, Math.PI, 0);
    hero.root.rotateX(-ang * 0.6);
    hero.root.rotateZ(side * 0.25 * Math.cos(ang));
    // hero faces +z, so the anchor side +x is the hero's left hand
    const up = [-170, 0, 0], loose = [-30 + Math.sin(t * 6) * 10, 0, 0];
    hero.pose(side > 0 ? 'leftArm' : 'rightArm', [up[0], 0, side > 0 ? -18 : 18]);
    hero.pose(side > 0 ? 'rightArm' : 'leftArm', [loose[0], 0, side > 0 ? 25 : -25]);
    hero.pose('rightLeg', [-25 - ang * 25, 0, 0]);
    hero.pose('leftLeg', [15 + ang * 15, 0, 0]);
    if (line) scene.remove(line);
    const hand = pos.clone().add(new THREE.Vector3(side * 0.35, 0.9, 0));
    line = webLine(hand, A, 0.05);
    scene.add(line);
    // chase camera, smoothed by averaging recent path samples (deterministic per t,
    // so stills and video frames agree), kept inside the avenue's open air
    camPos.set(0, 0, 0);
    const N = 10;
    for (let j = 0; j < N; j++) {
      const p = pathAt(Math.max(0, t - j * 0.04));
      const want = p.pos.clone().add(new THREE.Vector3(-p.side * 1.8, 2.0, -6.5));
      want.x = Math.max(street - 3, Math.min(street + 3, want.x));
      camPos.add(want);
    }
    cam.position.copy(camPos.multiplyScalar(1 / N));
    cam.lookAt(pos.clone().add(new THREE.Vector3(0, 0.6, 5)));
    drift(ash, t, -1.5, 1.0, [-90, 0, -90, 90, 90, 90]);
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
  spider.root.scale.setScalar(3 / 16);
  scene.add(spider.root);
  const sym = await model('symbiote', 'textures/spidey/entity/symbiote.png');
  sym.root.scale.setScalar(1.2 / 16);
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
