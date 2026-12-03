/* Bedrock entity preview renderer (runs in a browser page with THREE loaded).
 * Reproduces Bedrock geometry conventions (box UV, mirrored X, ZYX Euler with
 * X/Y rotations negated) and evaluates Molang animation channels so poses can
 * be checked visually. */
(function () {
  const DEG = Math.PI / 180;

  // ------------------------------------------------------------- molang ---
  const M = {
    sin: (d) => Math.sin(d * DEG), cos: (d) => Math.cos(d * DEG),
    abs: Math.abs, sqrt: Math.sqrt, pow: Math.pow, floor: Math.floor, ceil: Math.ceil,
    round: Math.round, min: Math.min, max: Math.max, exp: Math.exp, ln: Math.log,
    trunc: Math.trunc, pi: Math.PI, mod: (a, b) => a % b,
    clamp: (v, a, b) => Math.min(Math.max(v, a), b),
    lerp: (a, b, t) => a + (b - a) * t,
    lerprotate: (a, b, t) => a + (b - a) * t,
    random: (a, b) => (a + b) / 2, random_integer: (a, b) => Math.round((a + b) / 2),
    die_roll: (n, a, b) => n * (a + b) / 2, hermite_blend: (t) => 3 * t * t - 2 * t * t * t,
    atan: (v) => Math.atan(v) / DEG, atan2: (y, x) => Math.atan2(y, x) / DEG,
    asin: (v) => Math.asin(v) / DEG, acos: (v) => Math.acos(v) / DEG,
    sign: Math.sign,
  };

  function compile(expr) {
    if (typeof expr === 'number') return () => expr;
    let s = String(expr).toLowerCase();
    s = s.replace(/\bmath\./g, 'M.')
      .replace(/\b(query|q)\./g, 'Q.')
      .replace(/\b(variable|v)\./g, 'V.')
      .replace(/\b(temp|t)\./g, 'T.')
      .replace(/\b(context|c)\./g, 'C.');
    const body = s.includes(';') ? s : `return (${s});`;
    try {
      // eslint-disable-next-line no-new-func
      return new Function('M', 'Q', 'V', 'T', 'C', body);
    } catch (e) {
      throw new Error('molang compile failed: ' + expr + ' :: ' + e.message);
    }
  }

  function scope(obj) {
    return new Proxy(obj, {
      get: (t, k) => (k in t ? t[k] : 0),
      set: (t, k, v) => { t[k] = v; return true; },
    });
  }

  function evalVec(v, env) {
    if (v === undefined || v === null) return null;
    if (!Array.isArray(v)) v = [v, v, v];
    return v.map((e) => {
      const f = compile(e);
      const r = f(M, env.Q, env.V, scope({}), scope({}));
      return typeof r === 'number' && isFinite(r) ? r : 0;
    });
  }

  function sampleChannel(ch, t, env) {
    if (ch === undefined) return null;
    if (Array.isArray(ch) || typeof ch !== 'object') return evalVec(ch, env);
    // keyframes
    const keys = Object.keys(ch).map(parseFloat).sort((a, b) => a - b);
    const val = (k, which) => {
      let raw = ch[Object.keys(ch).find((x) => parseFloat(x) === k)];
      if (raw && !Array.isArray(raw) && typeof raw === 'object') raw = raw[which] || raw.post || raw.pre;
      return evalVec(raw, env);
    };
    if (t <= keys[0]) return val(keys[0], 'pre');
    if (t >= keys[keys.length - 1]) return val(keys[keys.length - 1], 'post');
    for (let i = 0; i < keys.length - 1; i++) {
      if (t >= keys[i] && t <= keys[i + 1]) {
        const a = val(keys[i], 'post');
        const b = val(keys[i + 1], 'pre');
        const f = (t - keys[i]) / (keys[i + 1] - keys[i]);
        return a.map((x, j) => x + (b[j] - x) * f);
      }
    }
    return null;
  }

  // ----------------------------------------------------------- geometry ---
  function faceUV(u, v, w, h, d, mirror) {
    let r = {
      east: [u, v + d, d, h],
      north: [u + d, v + d, w, h],
      west: [u + d + w, v + d, d, h],
      south: [u + 2 * d + w, v + d, w, h],
      up: [u + d, v, w, d],
      down: [u + d + w, v, w, d],
    };
    if (mirror) {
      const e = r.east; r.east = r.west; r.west = e;
    }
    return r;
  }

  function buildCube(c, texW, texH, bonePivot, mat) {
    const [ox, oy, oz] = c.origin;
    const [sw, sh, sd] = c.size;
    const inf = c.inflate || 0;
    // Blockbench space: x flipped
    let x0 = -(ox + sw) - inf, x1 = -ox + inf;
    let y0 = oy - inf, y1 = oy + sh + inf;
    let z0 = oz - inf, z1 = oz + sd + inf;
    const [u, v] = c.uv;
    const W = Math.floor(sw), H = Math.floor(sh), D = Math.floor(sd);
    const f = faceUV(u, v, W, H, D, !!c.mirror);
    const pos = [], uvs = [], idx = [];
    const quad = (pts, rect, flipU, flipV) => {
      const [ru, rv, rw, rh] = rect;
      if (rw <= 0 && rh <= 0) return;
      let u0 = ru / texW, u1 = (ru + rw) / texW;
      let v0 = 1 - rv / texH, v1 = 1 - (rv + rh) / texH;
      if (flipU) [u0, u1] = [u1, u0];
      if (flipV) [v0, v1] = [v1, v0];
      const base = pos.length / 3;
      // pts order: top-left, top-right, bottom-right, bottom-left as seen from outside
      pts.forEach((p) => pos.push(p[0] - bonePivot[0], p[1] - bonePivot[1], p[2] - bonePivot[2]));
      uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
      idx.push(base, base + 3, base + 1, base + 1, base + 3, base + 2);
    };
    const m = !!c.mirror;
    // north (-z): viewer-left is +x
    quad([[x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0]], f.north, m, false);
    // south (+z): viewer-left is -x
    quad([[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]], f.south, m, false);
    // east (+x in BB): viewer-left is +z
    quad([[x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1]], f.east, m, false);
    // west (-x in BB): viewer-left is -z
    quad([[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0]], f.west, m, false);
    // up: top row of rect = back (+z)
    quad([[x1, y1, z1], [x0, y1, z1], [x0, y1, z0], [x1, y1, z0]], f.up, m, false);
    // down
    quad([[x1, y0, z0], [x0, y0, z0], [x0, y0, z1], [x1, y0, z1]], f.down, m, false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    if (c.rotation) {
      // per-cube rotation around its pivot (bedrock -> bb space)
      const p = c.pivot;
      const pv = [-p[0] - bonePivot[0], p[1] - bonePivot[1], p[2] - bonePivot[2]];
      const grp = new THREE.Group();
      grp.position.set(pv[0], pv[1], pv[2]);
      grp.rotation.order = 'ZYX';
      grp.rotation.set(-c.rotation[0] * DEG, -c.rotation[1] * DEG, c.rotation[2] * DEG);
      mesh.position.set(-pv[0], -pv[1], -pv[2]);
      grp.add(mesh);
      return grp;
    }
    return mesh;
  }

  function buildModel(geo, texture) {
    const g = geo['minecraft:geometry'][0];
    const texW = g.description.texture_width, texH = g.description.texture_height;
    const mat = new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.05, side: THREE.DoubleSide, transparent: false });
    const root = new THREE.Group();
    const nodes = {};
    for (const b of g.bones) {
      const pivot = [-(b.pivot ? b.pivot[0] : 0), b.pivot ? b.pivot[1] : 0, b.pivot ? b.pivot[2] : 0];
      const grp = new THREE.Group();
      grp.rotation.order = 'ZYX';
      grp.userData = { pivot, rest: b.rotation || [0, 0, 0], parent: b.parent };
      for (const c of b.cubes || []) grp.add(buildCube(c, texW, texH, pivot, mat));
      nodes[b.name.toLowerCase()] = grp;
    }
    for (const b of g.bones) {
      const grp = nodes[b.name.toLowerCase()];
      const parent = b.parent ? nodes[b.parent.toLowerCase()] : null;
      const pp = parent ? parent.userData.pivot : [0, 0, 0];
      grp.userData.base = [grp.userData.pivot[0] - pp[0], grp.userData.pivot[1] - pp[1], grp.userData.pivot[2] - pp[2]];
      (parent || root).add(grp);
    }
    return { root, nodes };
  }

  function applyPose(model, animations, env) {
    for (const n of Object.values(model.nodes)) {
      n.userData.rot = n.userData.rest.slice();
      n.userData.off = [0, 0, 0];
      n.userData.scl = [1, 1, 1];
    }
    for (const { anim, time } of animations) {
      for (const [bone, ch] of Object.entries(anim.bones || {})) {
        const n = model.nodes[bone.toLowerCase()];
        if (!n) continue;
        env.Q.anim_time = time;
        const r = sampleChannel(ch.rotation, time, env);
        const p = sampleChannel(ch.position, time, env);
        const s = sampleChannel(ch.scale, time, env);
        if (r) n.userData.rot = n.userData.rot.map((x, i) => x + r[i]);
        if (p) n.userData.off = n.userData.off.map((x, i) => x + p[i]);
        if (s) n.userData.scl = n.userData.scl.map((x, i) => x * s[i]);
      }
    }
    for (const n of Object.values(model.nodes)) {
      const r = n.userData.rot, o = n.userData.off, b = n.userData.base, s = n.userData.scl;
      n.position.set(b[0] - o[0], b[1] + o[1], b[2] + o[2]);
      n.rotation.set(-r[0] * DEG, -r[1] * DEG, r[2] * DEG);
      n.scale.set(s[0], s[1], s[2]);
    }
  }

  window.renderEntity = async function (job) {
    const W = job.width || 1400, H = job.height || 520;
    const canvas = document.getElementById('c');
    canvas.width = W; canvas.height = H;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
    renderer.setSize(W, H, false);
    renderer.setScissorTest(true);
    const tex = await new THREE.TextureLoader().loadAsync(job.texture);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    const panels = job.panels;
    const pw = W / panels.length;
    for (let i = 0; i < panels.length; i++) {
      const panel = panels[i];
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(job.flat ? 0xff00ff : (i % 2 ? 0x8fa5b8 : 0x9ab0c2));
      scene.add(new THREE.AmbientLight(0xffffff, 1.6));
      const dl = new THREE.DirectionalLight(0xffffff, 1.5);
      dl.position.set(-0.6, 1, -0.8);
      scene.add(dl);
      const dl2 = new THREE.DirectionalLight(0xffffff, 0.5);
      dl2.position.set(0.8, 0.4, 0.9);
      scene.add(dl2);
      const model = buildModel(job.geometry, tex);
      const env = { Q: scope(Object.assign({ modified_move_speed: 0, modified_distance_moved: 0, life_time: 0 }, panel.query || {})), V: scope(Object.assign({}, panel.vars || {})) };
      const anims = (panel.anims || []).map(([name, time]) => ({ anim: job.animations[name], time }));
      for (const a of anims) if (!a.anim) throw new Error('missing animation ' + JSON.stringify(panel.anims));
      applyPose(model, anims, env);
      scene.add(model.root);
      // grid floor
      if (!job.flat) scene.add(new THREE.GridHelper(160, 10, 0x55606a, 0x6a7782));
      const box = new THREE.Box3().setFromObject(model.root);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(size.x, size.y, size.z) * 0.62 + 4;
      const cam = new THREE.PerspectiveCamera(30, pw / H, 1, 5000);
      const yaw = (panel.yaw ?? 35) * DEG, pitch = (panel.pitch ?? 18) * DEG;
      const dist = radius / Math.tan(15 * DEG);
      // yaw 0 = looking at the mob's face (mob faces -z)
      cam.position.set(center.x + dist * Math.sin(yaw) * Math.cos(pitch), center.y + dist * Math.sin(pitch), center.z - dist * Math.cos(yaw) * Math.cos(pitch));
      cam.lookAt(center);
      renderer.setViewport(i * pw, 0, pw, H);
      renderer.setScissor(i * pw, 0, pw, H);
      renderer.render(scene, cam);
    }
    return true;
  };
})();
