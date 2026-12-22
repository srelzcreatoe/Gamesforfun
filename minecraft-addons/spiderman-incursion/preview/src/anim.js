// Plays the add-on's real Bedrock animations (packs/RP/animations/spidey.animation.json) in the
// preview renderer: a small Molang evaluator plus a player rig that mirrors the game's skeleton.
import * as THREE from 'three';
import { buildModel, fetchJSON, rotToRender } from './bedrock.js';

const D = Math.PI / 180;
// Molang math works in degrees
const M = {
  sin: (d) => Math.sin(d * D), cos: (d) => Math.cos(d * D), abs: Math.abs, min: Math.min, max: Math.max,
  clamp: (v, a, b) => Math.min(b, Math.max(a, v)), lerp: (a, b, t) => a + (b - a) * t, sqrt: Math.sqrt,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, pow: Math.pow, exp: Math.exp, mod: (a, b) => a % b,
  pi: Math.PI, atan2: (y, x) => Math.atan2(y, x) / D, asin: (x) => Math.asin(x) / D, acos: (x) => Math.acos(x) / D,
};

const compiled = new Map();
function compile(expr) {
  if (typeof expr === 'number') return () => expr;
  let fn = compiled.get(expr);
  if (fn) return fn;
  const src = String(expr).toLowerCase()
    .replace(/\bmath\./g, 'M.')
    .replace(/\b(query|q)\./g, 'Q.')
    .replace(/\b(variable|v)\./g, 'VV.')
    .replace(/\b(context|c)\./g, 'C.');
  const raw = new Function('M', 'Q', 'VV', 'C', `return (${src});`);
  fn = (Q, VV, C) => {
    const r = Number(raw(M, Q, VV, C));
    return Number.isFinite(r) ? r : 0;
  };
  compiled.set(expr, fn);
  return fn;
}

export async function loadAnimations(url) {
  const j = await fetchJSON(url);
  const lib = {};
  for (const [name, a] of Object.entries(j.animations)) {
    const bones = {};
    for (const [bone, ch] of Object.entries(a.bones || {})) {
      bones[bone] = {};
      for (const [k, v] of Object.entries(ch)) {
        const arr = Array.isArray(v) ? v : [v, v, v];
        bones[bone][k] = arr.map(compile);
      }
    }
    lib[name.replace('animation.spidey.', '')] = { loop: a.loop, length: a.animation_length ?? 0, bones };
  }
  return lib;
}

/** Evaluate one animation at its own time; returns {bone: {rotation, position, scale}} */
export function sample(anim, time, queries) {
  let t = time;
  if (anim.loop === 'hold_on_last_frame' || anim.loop === false || anim.loop === undefined) t = Math.min(time, anim.length);
  const Q = { life_time: 0, vertical_speed: 0, ground_speed: 0, target_x_rotation: 0, target_y_rotation: 0, modified_move_speed: 0, modified_distance_moved: 0, hurt_time: 0, is_sneaking: 0, is_using_item: 0, yaw_speed: 0,
    property: (n) => queries.props?.[n] ?? 0, ...queries, anim_time: t };
  // v.s<n> is a state's own clock in the game (see tools/mob_anims.py): here it is the animation's time
  const VV = new Proxy({ is_first_person: 0, tcos0: Math.cos(Q.modified_distance_moved * 38.17 * Math.PI / 180) * Q.modified_move_speed * 57.3, attack_time: queries.attack_time ?? 0 }, {
    get: (o, k) => (k in o ? o[k] : /^s\d+$/.test(String(k)) ? time : 0),
  });
  const C = { is_first_person: 0 };
  const out = {};
  for (const [bone, ch] of Object.entries(anim.bones)) {
    out[bone] = {};
    for (const [k, fns] of Object.entries(ch)) out[bone][k] = fns.map((f) => f(Q, VV, C));
  }
  return out;
}

// --------------------------------------------------------------------------- the player rig
const PLAYER_PARENTS = { waist: null, body: 'waist', head: 'body', rightArm: 'body', leftArm: 'body', rightLeg: null, leftLeg: null };

/**
 * A suited player. Bones follow the game's player skeleton (legs hang from root, not body, exactly
 * like the vanilla player model the attachables bind to), and every attached model (four suit
 * pieces, wrist shooters, claws...) is driven by the same bone transforms.
 */
export class Hero {
  constructor() {
    this.root = new THREE.Group();   // world placement
    this.rootBone = new THREE.Group(); // the animated 'root' bone (pivot 0,0,0)
    this.root.add(this.rootBone);
    this.models = [];
  }

  attach(geoJson, texInfo, opts = {}) {
    const m = buildModel(geoJson, texInfo, opts);
    // re-parent the legs to the root like the real player skeleton
    for (const [name, parent] of Object.entries(PLAYER_PARENTS)) {
      const b = m.bones[name];
      if (!b || parent !== null || name === 'waist') continue;
      b.parent?.remove(b);
      b.position.copy(b.userData.pivot);
      m.root.add(b);
    }
    this.rootBone.add(m.root);
    this.models.push(m);
    return m;
  }

  /** Sum several animations (each [anim, time]) and apply them. Bedrock adds them together. */
  pose(list, queries = {}) {
    const acc = {};
    for (const [anim, time, weight = 1] of list) {
      if (!anim) continue;
      const s = sample(anim, time, queries);
      for (const [bone, ch] of Object.entries(s)) {
        acc[bone] ??= { rotation: [0, 0, 0], position: [0, 0, 0], scale: null };
        if (ch.rotation) for (let i = 0; i < 3; i++) acc[bone].rotation[i] += ch.rotation[i] * weight;
        if (ch.position) for (let i = 0; i < 3; i++) acc[bone].position[i] += ch.position[i] * weight;
        if (ch.scale) acc[bone].scale = ch.scale;
      }
    }
    this.apply(acc);
  }

  apply(acc) {
    const r = acc.root ?? { rotation: [0, 0, 0], position: [0, 0, 0] };
    const rr = rotToRender(r.rotation);
    this.rootBone.rotation.set(rr[0], rr[1], rr[2], 'ZYX');
    this.rootBone.position.set(-r.position[0] / 16, r.position[1] / 16, r.position[2] / 16);
    for (const m of this.models) {
      for (const [name, b] of Object.entries(m.bones)) {
        const a = acc[name];
        const base = b.userData.baseRot;
        const rot = a ? rotToRender(a.rotation) : [0, 0, 0];
        b.rotation.set(base.x + rot[0], base.y + rot[1], base.z + rot[2], 'ZYX');
        const parentPivot = b.parent?.userData?.pivot ?? new THREE.Vector3();
        const rest = b.userData.pivot.clone().sub(parentPivot);
        const pos = a ? a.position : [0, 0, 0];
        b.position.set(rest.x - pos[0], rest.y + pos[1], rest.z + pos[2]);
        if (a?.scale) b.scale.set(a.scale[0], a.scale[1], a.scale[2]);
      }
    }
  }
}

/** A simple stand-in for the vanilla walk/idle the game plays underneath ours. */
export function vanillaBase(t, speed = 0) {
  const sw = Math.sin(t * 9) * 38 * Math.min(1, speed);
  const breathe = Math.sin(t * 1.6) * 2.5;
  return {
    loop: true, length: 1, bones: {
      rightArm: { rotation: [() => sw, () => 0, () => breathe] },
      leftArm: { rotation: [() => -sw, () => 0, () => -breathe] },
      rightLeg: { rotation: [() => -sw, () => 0, () => 0] },
      leftLeg: { rotation: [() => sw, () => 0, () => 0] },
    },
  };
}
