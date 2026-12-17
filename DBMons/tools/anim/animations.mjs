// Generates the Bedrock animations for one creature, tailored to its body plan, size and bones.
// Short names: idle walk fly blink pupils look_at battle sleep faint attack special hurt happy roar
// capture sendout evolve.   Full id: animation.dbmon.<key>.<short>
//
// Pose property dbmon:pose: 0 normal, 1 battle, 2 sleep, 3 fainted, 4 sit/stay, 5 display
import { r1 } from '../lib/util.mjs';

const f = (v) => (Math.abs(v) < 1e-6 ? '0' : String(r1(v)));

export function buildAnimations(spec, meta, model) {
  const key = spec.key;
  const bones = new Set(model.bones.map((b) => b.name));
  const has = (b) => bones.has(b);
  const k = meta.k;
  const kk = Math.min(k, 2.2);
  // ape / humanoid bodies animate like bipeds (the ape keeps its forward pitch in the rest pose)
  const plan = ['ape', 'humanoid', 'monkey'].includes(meta.plan) ? 'biped' : meta.plan;
  const ape = meta.plan === 'ape';
  const seed = [...key].reduce((a, c) => a + c.charCodeAt(0), 0);
  const A = {};
  const anim = (name, opts = {}) => (A[name] = { ...opts, bones: {} });
  const ch = (name, bone, channel, value) => {
    if (!has(bone)) return;
    const a = A[name];
    a.bones[bone] = a.bones[bone] || {};
    const cur = a.bones[bone][channel];
    if (cur && Array.isArray(cur) && Array.isArray(value) && cur.every((x) => typeof x === 'string' || typeof x === 'number') && value.every((x) => typeof x === 'string' || typeof x === 'number')) {
      // combine expressions additively
      a.bones[bone][channel] = cur.map((c, i) => (channel === 'scale' ? `(${c})*(${value[i]})` : `(${c})+(${value[i]})`));
    } else a.bones[bone][channel] = value;
  };
  const sides = [['r', -1], ['l', 1]];
  const tails = model.bones.filter((b) => /^tail\d*$/.test(b.name)).map((b) => b.name);
  const segs = model.bones.filter((b) => /^seg\d+$/.test(b.name)).map((b) => b.name);
  const tents = model.bones.filter((b) => /^tent\d+$/.test(b.name)).map((b) => b.name);
  const quadLegs = ['leg_fr', 'leg_fl', 'leg_br', 'leg_bl'].filter(has);
  const isFlier = !!meta.flier && (has('wing_r') || has('wing_l'));
  const birdWings = plan === 'bird';
  const legH = meta.legH || 4;
  const rsc = meta.renderScale || 1;
  const W = (meta.width * 16) / rsc, H = (meta.height * 16) / rsc;
  const lidBase = spec.look.eyes === 'sleepy' ? 0.45 : 0;
  const blinkPer = r1(3.2 + (seed % 23) / 10);
  const stride = Math.max(4, meta.stride || 4);
  const freq = r1(Math.max(12, Math.min(48, (38 * 5) / stride)));
  const D = 'q.modified_distance_moved';
  const LT = 'q.life_time';

  // ----------------------------------------------------------------------------------- always-on
  anim('blink', { loop: true });
  const lidExpr = `(q.property('dbmon:pose') == 2 || q.property('dbmon:pose') == 3) ? 1 : math.max(${lidBase}, math.clamp(1 - math.abs(math.mod(${LT} + v.seed, ${blinkPer}) - 0.09) / 0.09, 0, 1))`;
  for (const [s] of sides) ch('blink', `lid_${s}`, 'scale', [1, lidExpr, 1]);

  anim('pupils', { loop: true });
  const pamp = spec.look.eyes === 'cute' ? 0.4 : 0.5;
  const pupilX = `math.clamp(math.sin(${LT} * 41 + v.seed * 97) * 3, -1, 1) * ${pamp}`;
  const pupilY = `math.clamp(math.sin(${LT} * 23 + v.seed * 31) * 2, -1, 1) * 0.2`;
  for (const [s] of sides) ch('pupils', `pupil_${s}`, 'position', [pupilX, pupilY, 0]);
  ch('pupils', 'pupil_c', 'position', [`math.sin(${LT} * 120) * ${f(Math.max(1, (W * 0.3) / 2))}`, 0, 0]);

  anim('look_at', { loop: true });
  ch('look_at', 'head', 'rotation', ['math.clamp(q.target_x_rotation, -30, 30)', 'math.clamp(q.target_y_rotation, -50, 50)', 0]);

  // ----------------------------------------------------------------------------------- idle
  anim('idle', { loop: true });
  const breathe = `math.sin(${LT} * 110) * ${f(0.22 * kk)}`;
  if (['quad', 'dragon', 'biped', 'bird', 'insect', 'golem'].includes(plan)) ch('idle', 'body', 'scale', [1, `1 + math.sin(${LT} * 110) * 0.012`, 1]); // breathing (keeps feet planted)
  ch('idle', 'head', 'rotation', [`math.sin(${LT} * 57) * 2`, `math.sin(${LT} * 31) * 5`, `math.sin(${LT} * 23) * 2`]);
  tails.forEach((t, i) => ch('idle', t, 'rotation', [`math.sin(${LT} * 70 - ${i * 40}) * 4`, `math.sin(${LT} * 90 - ${i * 45}) * ${10 + i * 3}`, 0]));
  for (const [s, sx] of sides) {
    ch('idle', `ear_${s}`, 'rotation', [0, 0, `(math.mod(${LT} + v.seed * ${sx > 0 ? 1.3 : 1}, 3.7) < 0.2 ? math.sin(${LT} * 1800) * 9 : 0) * ${sx}`]);
    ch('idle', `arm_${s}`, 'rotation', [`math.sin(${LT} * 60) * 3`, 0, `${-sx} * (math.sin(${LT} * 60) * 2 + 2)`]);
    ch('idle', `fin_${s}`, 'rotation', [0, `math.sin(${LT} * 300) * 12 * ${sx}`, 0]);
    if (!birdWings) ch('idle', `wing_${s}`, 'rotation', [0, 0, `math.sin(${LT} * 80) * 3 * ${-sx}`]);
  }
  ch('idle', 'halo', 'rotation', [0, `${LT} * 40`, 0]);
  ch('idle', 'halo', 'position', [0, `math.sin(${LT} * 90) * 0.5`, 0]);
  ch('idle', 'head_extra', 'rotation', [`math.sin(${LT} * 75) * 3`, 0, 0]);
  tents.forEach((t, i) => ch('idle', t, 'rotation', [`math.sin(${LT} * 120 + ${i * 70}) * 10`, 0, `math.sin(${LT} * 95 + ${i * 50}) * 6`]));
  if (plan === 'floater') ch('idle', 'body', 'position', [0, `math.sin(${LT} * 90) * ${f(0.9 * kk)}`, 0]);
  if (plan === 'blob') ch('idle', 'body', 'scale', [`1 + math.sin(${LT} * 160) * 0.025`, `1 - math.sin(${LT} * 160) * 0.03`, `1 + math.sin(${LT} * 160) * 0.025`]);
  if (plan === 'fish') {
    ch('idle', 'body2', 'rotation', [0, `math.sin(${LT} * 220 - 40) * 8`, 0]);
    ch('idle', 'tail', 'rotation', [0, `math.sin(${LT} * 220) * 14`, 0]);
    ch('idle', 'body', 'rotation', [0, `math.sin(${LT} * 110) * 3`, 0]);
  }
  segs.forEach((sg, i) => ch('idle', sg, 'rotation', [0, `math.sin(${LT} * 80 - ${i * 55}) * 7`, 0]));
  if (has('neck') && plan === 'serpent') ch('idle', 'neck', 'rotation', [`math.sin(${LT} * 70) * 4`, `math.sin(${LT} * 45) * 6`, 0]);
  if (has('neck') && plan === 'dragon') ch('idle', 'neck', 'rotation', [`math.sin(${LT} * 60) * 3`, 0, 0]);
  if (has('abdomen')) ch('idle', 'abdomen', 'rotation', [`math.sin(${LT} * 100) * 3`, 0, 0]);
  // new anatomy: neck sway, a breathing jaw, cape/scarf flutter, orbiting orbs, sprout wiggle
  if (has('neck') && plan === 'quad') ch('idle', 'neck', 'rotation', [`math.sin(${LT} * 50) * 3`, 0, 0]);
  ch('idle', 'jaw', 'rotation', [`math.max(0, math.sin(${LT} * 40 + v.seed * 50) - 0.8) * 30`, 0, 0]);
  ch('idle', 'cape', 'rotation', [`4 + math.sin(${LT} * 90) * 4`, 0, `math.sin(${LT} * 60) * 2`]);
  ch('idle', 'scarf', 'rotation', [`math.sin(${LT} * 110) * 8`, `math.sin(${LT} * 70) * 10`, 0]);
  ch('idle', 'aura_orbit', 'rotation', [0, `${LT} * 90`, 0]);
  ch('idle', 'aura_orbit', 'position', [0, `math.sin(${LT} * 120) * 0.6`, 0]);
  ch('idle', 'sprout', 'rotation', [0, 0, `math.sin(${LT} * 140) * 6`]);
  for (const [s] of sides) ch('idle', `forearm_${s}`, 'rotation', [`math.sin(${LT} * 60 + 30) * 3`, 0, 0]);

  // idle fidgets: every few seconds (offset per individual by v.seed) the creature does something —
  // looks around, shakes itself off, scratches, sniffs the ground, preens, spins — so a resting
  // creature never looks frozen. win() is a smooth 0..1..0 bump that lasts `dur` seconds every `per`.
  const clock = (per, off) => `math.mod(${LT} + v.seed * ${f(1.7 + off)}, ${per})`;
  const win = (per, dur, off = 0) => `(${clock(per, off)} < ${dur} ? math.sin(${clock(per, off)} * ${f(180 / dur)}) : 0)`;
  const sweep = (per, dur, off = 0) => `math.sin(${clock(per, off)} * ${f(360 / dur)})`;
  const upright = ['biped', 'golem'].includes(plan);
  ch('idle', 'head', 'rotation', [`${win(9.3, 2.4)} * -6`, `${win(9.3, 2.4)} * ${sweep(9.3, 2.4)} * 34`, 0]);
  if (tails.length) ch('idle', tails[0], 'rotation', [0, `${win(7.3, 0.8, 1)} * math.sin(${LT} * 1500) * 22`, 0]);
  if (quadLegs.length || upright) ch('idle', 'body', 'rotation', [0, 0, `${win(13.9, 0.9, 6)} * math.sin(${LT} * 2000) * ${upright ? 4 : 6}`]);
  if (quadLegs.length) {
    ch('idle', 'head', 'rotation', [`${win(11.1, 1.8, 2)} * 24`, 0, 0]);                 // sniff the ground
    if (has('neck')) ch('idle', 'neck', 'rotation', [`${win(11.1, 1.8, 2)} * 14`, 0, 0]);
  }
  if (upright && has('arm_r')) {
    if (ape) for (const [s, sx] of sides) ch('idle', `arm_${s}`, 'rotation', [`${win(17.3, 1.8, 5)} * (-75 + math.sin(${LT} * 1500 + ${sx > 0 ? 180 : 0}) * 28)`, 0, 0]); // chest beat
    else {
      ch('idle', 'arm_r', 'rotation', [`${win(15.7, 1.8, 3)} * (-145 + math.sin(${LT} * 1400) * 8)`, 0, `${win(15.7, 1.8, 3)} * 18`]); // scratch head
      ch('idle', 'forearm_r', 'rotation', [`${win(15.7, 1.8, 3)} * -55`, 0, 0]);
      ch('idle', 'head', 'rotation', [0, 0, `${win(15.7, 1.8, 3)} * -8`]);
    }
  }
  if (plan === 'bird') ch('idle', 'head', 'rotation', [`${win(12.7, 1.4, 2)} * 18`, `${win(12.7, 1.4, 2)} * 110`, 0]); // preen
  if (plan === 'floater') ch('idle', 'body', 'rotation', [0, `(${clock(14.3, 4)} < 1.2 ? ${clock(14.3, 4)} * 300 : 0)`, 0]);  // twirl
  if (plan === 'blob') ch('idle', 'root', 'position', [0, `${win(8.9, 0.55, 2)} * ${f(2.6 * kk)}`, 0]);                   // hop
  if (plan === 'serpent' && has('neck')) ch('idle', 'neck', 'rotation', [`${win(10.3, 1.6, 2)} * -22`, 0, 0]);          // rear up
  if (plan === 'fish') ch('idle', 'body', 'rotation', [0, `${win(6.7, 0.5, 2)} * math.sin(${LT} * 2200) * 9`, 0]);       // dart
  if (plan === 'insect') ch('idle', 'head', 'rotation', [`${win(9.9, 0.8, 3)} * math.sin(${LT} * 2600) * 8`, 0, 0]);    // twitch

  // ----------------------------------------------------------------------------------- walk
  anim('walk', { loop: true });
  const sw = (amp, phase = 0) => `math.sin(${D} * ${freq} + ${phase}) * ${amp}`;
  if (quadLegs.length) {
    const amp = plan === 'dragon' || k > 2 ? 30 : 40;
    ch('walk', 'leg_fr', 'rotation', [sw(amp), 0, 0]);
    ch('walk', 'leg_bl', 'rotation', [sw(amp), 0, 0]);
    ch('walk', 'leg_fl', 'rotation', [sw(-amp), 0, 0]);
    ch('walk', 'leg_br', 'rotation', [sw(-amp), 0, 0]);
    ch('walk', 'body', 'position', [0, `math.abs(math.sin(${D} * ${freq})) * ${f(0.35 * kk)}`, 0]);
    ch('walk', 'head', 'rotation', [`math.sin(${D} * ${freq * 2}) * 3`, 0, 0]);
  }
  if (plan === 'biped' || plan === 'golem' || plan === 'bird') {
    const amp = plan === 'golem' ? 26 : plan === 'bird' ? 45 : 38;
    ch('walk', 'leg_r', 'rotation', [sw(amp), 0, 0]);
    ch('walk', 'leg_l', 'rotation', [sw(-amp), 0, 0]);
    if (plan !== 'bird') {
      ch('walk', 'arm_r', 'rotation', [sw(-amp * 0.8), 0, 0]);
      ch('walk', 'arm_l', 'rotation', [sw(amp * 0.8), 0, 0]);
    }
    ch('walk', 'body', 'position', [0, `math.abs(math.sin(${D} * ${freq})) * ${f(0.3 * kk)}`, 0]);
    ch('walk', 'body', 'rotation', [0, sw(plan === 'golem' ? 4 : 3), plan === 'golem' ? sw(3) : 0]);
    if (plan === 'bird') ch('walk', 'head', 'position', [0, 0, `math.sin(${D} * ${freq * 2}) * ${f(0.6 * kk)}`]);
  }
  if (plan === 'insect') {
    for (let i = 1; i <= 3; i++)
      for (const [s, sx] of sides) {
        const ph = (i + (sx > 0 ? 1 : 0)) % 2 ? 0 : 180;
        ch('walk', `leg_${i}${s}`, 'rotation', [sw(25, ph), sw(18, ph + 90), 0]);
      }
  }
  if (plan === 'blob') {
    ch('walk', 'body', 'position', [0, `math.abs(math.sin(${D} * ${freq * 0.8})) * ${f(2.2 * kk)}`, 0]);
    ch('walk', 'body', 'scale', [1, `1 + math.abs(math.cos(${D} * ${freq * 0.8})) * 0.06 - 0.03`, 1]);
    ch('walk', 'leg_r', 'rotation', [sw(30), 0, 0]);
    ch('walk', 'leg_l', 'rotation', [sw(-30), 0, 0]);
  }
  if (plan === 'floater') {
    ch('walk', 'body', 'rotation', ['8', 0, 0]);
    tents.forEach((t) => ch('walk', t, 'rotation', ['-18', 0, 0]));
  }
  if (plan === 'fish') {
    ch('walk', 'body2', 'rotation', [0, `math.sin(${LT} * 520 - 40) * 14`, 0]);
    ch('walk', 'tail', 'rotation', [0, `math.sin(${LT} * 520) * 22`, 0]);
    ch('walk', 'body', 'rotation', [0, `math.sin(${LT} * 260) * 5`, 0]);
  }
  if (segs.length) {
    segs.forEach((sg, i) => ch('walk', sg, 'rotation', [0, `math.sin(${D} * ${freq * 1.5} + ${LT} * 120 - ${i * 65}) * 16`, 0]));
    if (has('neck')) ch('walk', 'neck', 'rotation', [0, `math.sin(${D} * ${freq * 1.5} + ${LT} * 120 + 60) * -8`, 0]);
  }
  tails.forEach((t, i) => ch('walk', t, 'rotation', [0, `math.sin(${D} * ${freq} - ${i * 50}) * 12`, 0]));
  // knees bend while the leg swings forward (shins are children of the legs)
  const knee = (ph, amp) => `math.max(0, math.sin(${D} * ${freq} + ${ph})) * ${amp}`;
  for (const [s, sx] of sides) {
    ch('walk', `shin_f${s}`, 'rotation', [knee(sx > 0 ? 180 : 0, -35), 0, 0]);
    ch('walk', `shin_b${s}`, 'rotation', [knee(sx > 0 ? 0 : 180, 40), 0, 0]);
    ch('walk', `shin_${s}`, 'rotation', [knee(sx > 0 ? 0 : 180, 45), 0, 0]);
    ch('walk', `forearm_${s}`, 'rotation', [knee(sx > 0 ? 180 : 0, -25), 0, 0]);
  }
  ch('walk', 'cape', 'rotation', [`18 + math.sin(${D} * ${freq * 2}) * 6`, 0, 0]);
  ch('walk', 'scarf', 'rotation', [`-20 + math.sin(${D} * ${freq * 2}) * 10`, 0, 0]);

  // ----------------------------------------------------------------------------------- fly
  anim('fly', { loop: true });
  if (birdWings) {
    for (const [s, sx] of sides) {
      // birds whose wings rest half-open (thunderbirds, vultures, bats) already carry that rest angle
      const rest1 = model?.byName?.get(`wing_${s}`)?.rotation?.[2] ?? 0, rest2 = model?.byName?.get(`wing2_${s}`)?.rotation?.[2] ?? 0;
      ch('fly', `wing_${s}`, 'rotation', [0, 0, `${-sx} * (78 + math.sin(${LT} * 700) * 38) - (${f(rest1)})`]);
      ch('fly', `wing2_${s}`, 'rotation', [0, 0, `${sx} * (172 + math.sin(${LT} * 700 - 40) * 14) - (${f(rest2)})`]);
      ch('fly', `leg_${s}`, 'rotation', ['55', 0, 0]);
    }
    ch('fly', 'body', 'rotation', ['6', 0, 0]);
  } else if (has('wing_r')) {
    const fast = plan === 'insect' ? 2600 : 520;
    const amp = plan === 'insect' ? 30 : 34;
    for (const [s, sx] of sides) {
      // dragons rest with their wings raised and swept back; in flight they open out to the classic
      // spread pose, so the flap is measured from that spread pose instead of the resting one
      const o1 = [0, 0, 0], o2 = [0, 0, 0];
      if (plan === 'dragon') {
        const r1 = model?.byName?.get(`wing_${s}`)?.rotation || [0, 0, 0], r2 = model?.byName?.get(`wing2_${s}`)?.rotation || [0, 0, 0];
        const spread1 = [-10, -14 * sx, -28 * sx], spread2 = [0, 0, 24 * sx];
        for (let i = 0; i < 3; i++) { o1[i] = spread1[i] - r1[i]; o2[i] = spread2[i] - r2[i]; }
      }
      const add = (v, o) => (Math.abs(o) < 0.01 ? v : v === 0 ? f(o) : `${v} + (${f(o)})`);
      ch('fly', `wing_${s}`, 'rotation', [add(0, o1[0]), add(`${sx} * 10`, o1[1]), add(`${-sx} * (math.sin(${LT} * ${fast}) * ${amp} - 10)`, o1[2])]);
      ch('fly', `wing2_${s}`, 'rotation', [add(0, o2[0]), add(0, o2[1]), add(`${sx} * (math.sin(${LT} * ${fast} - 50) * ${plan === 'insect' ? 10 : 22} - 18)`, o2[2])]);
    }
    for (const l of quadLegs) ch('fly', l, 'rotation', [l.includes('f') ? '-35' : '45', 0, 0]);
    ch('fly', 'body', 'position', [0, `math.sin(${LT} * 260) * ${f(0.6 * kk)}`, 0]);
  }
  tails.forEach((t, i) => ch('fly', t, 'rotation', [`-10 + math.sin(${LT} * 260 - ${i * 40}) * 6`, 0, 0]));

  // ----------------------------------------------------------------------------------- battle stance
  anim('battle', { loop: true });
  ch('battle', 'body', 'rotation', [plan === 'biped' || plan === 'golem' ? '6' : '4', 0, 0]);
  ch('battle', 'head', 'rotation', [plan === 'biped' ? '-4' : '-8', 0, 0]);
  ch('battle', 'root', 'position', [0, `math.abs(math.sin(${LT} * 220)) * ${f(0.35 * kk)}`, 0]);
  tails.forEach((t, i) => ch('battle', t, 'rotation', [i === 0 ? '-12' : '0', `math.sin(${LT} * 200 - ${i * 50}) * 14`, 0]));
  for (const [s, sx] of sides) {
    ch('battle', `arm_${s}`, 'rotation', ['-35', 0, `${-sx} * 12`]);
    ch('battle', `ear_${s}`, 'rotation', ['10', 0, 0]);
  }

  // ----------------------------------------------------------------------------------- sleep / rest
  // rest (sit / stay, pose 4+) is the same lowered body as sleep, but awake with the head up
  const slowBreath = (a) => `math.sin(${LT} * 60) * ${f(a)}`;
  const lowPose = (name, asleep) => {
    anim(name, { loop: true });
    const hd = (rot) => ch(name, 'head', 'rotation', asleep ? rot : ['-4', 0, 0]);
    if (quadLegs.length) {
      const drop = -legH * 0.78;
      ch(name, 'body', 'position', [0, `${f(drop)} + ${slowBreath(0.2 * kk)}`, 0]);
      // legs are children of the body, so they come down with it and fold flat
      for (const l of quadLegs) ch(name, l, 'rotation', [l.includes('f') ? '-82' : '82', 0, 0]);
      hd(['14', '-14', '6']);
      if (has('neck')) ch(name, 'neck', 'rotation', [asleep ? '30' : '-6', 0, 0]);
    } else if (plan === 'biped' || plan === 'golem') {
      const drop = -legH * 0.85;
      ch(name, 'body', 'position', [0, `${f(drop)} + ${slowBreath(0.15 * kk)}`, 0]);
      for (const [s] of sides) {
        ch(name, `leg_${s}`, 'rotation', ['-82', 0, 0]);
        ch(name, `arm_${s}`, 'rotation', [asleep ? '-20' : '-38', 0, 0]);
      }
      hd(['18', 0, '8']);
    } else if (plan === 'bird') {
      ch(name, 'body', 'position', [0, `${f(-legH * 0.9)} + ${slowBreath(0.15 * kk)}`, 0]);
      for (const [s] of sides) ch(name, `leg_${s}`, 'scale', [1, 0.15, 1]);
      hd(['22', '-25', 0]);
    } else if (plan === 'insect') {
      ch(name, 'body', 'position', [0, f(-legH * 0.7), 0]);
      for (let i = 1; i <= 3; i++) for (const [s, sx] of sides) ch(name, `leg_${i}${s}`, 'rotation', [0, 0, `${-sx} * 40`]);
    } else if (plan === 'floater') {
      ch(name, 'body', 'position', [0, `${f(-(meta.hover || 3) * (asleep ? 0.7 : 0.45))} + ${slowBreath(0.3 * kk)}`, 0]);
      if (asleep) ch(name, 'body', 'rotation', [0, 0, '8']);
    } else if (plan === 'blob') {
      ch(name, 'body', 'scale', ['1.06', `0.9 + math.sin(${LT} * 60) * 0.02`, '1.06']);
    } else if (plan === 'serpent') {
      if (has('neck')) ch(name, 'neck', 'rotation', asleep ? ['34', '20', 0] : ['-10', 0, 0]);
      segs.forEach((sg, i) => ch(name, sg, 'rotation', [0, `${i % 2 ? -1 : 1} * 22`, 0]));
    } else if (plan === 'fish') {
      ch(name, 'tail', 'rotation', [0, `math.sin(${LT} * ${asleep ? 60 : 120}) * 6`, 0]);
    }
    tails.forEach((t, i) => ch(name, t, 'rotation', [i === 0 ? '-20' : '0', i === 0 ? '45' : '30', 0]));
    for (const [s] of sides) if (!birdWings) ch(name, `wing_${s}`, 'rotation', [0, 0, 0]);
    ch(name, 'root', 'position', [0, 0, 0]);       // every creature has a root: the file is never empty
  };
  lowPose('sleep', true);
  lowPose('rest', false);

  // ----------------------------------------------------------------------------------- faint (holds)
  anim('faint', { loop: 'hold_on_last_frame', animation_length: 0.8 });
  if (plan === 'fish') {
    ch('faint', 'root', 'rotation', { '0.0': [0, 0, 0], '0.6': [0, 0, 170] });
    ch('faint', 'root', 'position', { '0.0': [0, 0, 0], '0.6': [0, f(H * 0.95), 0] });
  } else if (plan === 'blob') {
    ch('faint', 'body', 'scale', { '0.0': [1, 1, 1], '0.5': [1.25, 0.55, 1.25] });
  } else if (plan === 'serpent') {
    if (has('neck')) ch('faint', 'neck', 'rotation', { '0.0': [0, 0, 0], '0.6': [36, 0, 0] });
    ch('faint', 'root', 'rotation', { '0.0': [0, 0, 0], '0.6': [0, 0, 80] });
    ch('faint', 'root', 'position', { '0.0': [0, 0, 0], '0.6': [f(-H * 0.2), f(W * 0.18), 0] });
  } else {
    const ang = 80;
    const lift = Math.min(W, 16 * 3) * 0.42;
    const cy = plan === 'floater' ? (meta.hover || 0) : 0;
    ch('faint', 'root', 'rotation', { '0.0': [0, 0, 0], '0.25': [0, 0, 15], '0.6': [0, 0, ang] });
    ch('faint', 'root', 'position', { '0.0': [0, 0, 0], '0.25': [0, f(1 * kk), 0], '0.6': [f(-H * 0.35), f(lift - cy), 0] });
    ch('faint', 'head', 'rotation', { '0.0': [0, 0, 0], '0.6': [20, 0, 0] });
    for (const [s, sx] of sides) ch('faint', `wing_${s}`, 'rotation', { '0.0': [0, 0, 0], '0.6': [0, 0, -sx * 20] });
  }

  // ----------------------------------------------------------------------------------- one-shot actions
  const kz = (v) => f(v * kk);
  anim('attack', { animation_length: 0.75 });
  const lungeBone = 'root';
  ch('attack', lungeBone, 'position', { '0.0': [0, 0, 0], '0.15': [0, 0, kz(1.5)], '0.32': [0, plan === 'blob' ? kz(2.5) : 0, kz(-3.5)], '0.75': [0, 0, 0] });
  ch('attack', 'head', 'rotation', { '0.0': [0, 0, 0], '0.15': [-16, 0, 0], '0.32': [22, 0, 0], '0.75': [0, 0, 0] });
  if (plan === 'biped') {
    ch('attack', 'arm_r', 'rotation', { '0.0': [0, 0, 0], '0.18': [-150, 0, 10], '0.34': [25, 0, 0], '0.75': [0, 0, 0] });
    ch('attack', 'body', 'rotation', { '0.0': [0, 0, 0], '0.18': [0, -20, 0], '0.34': [8, 18, 0], '0.75': [0, 0, 0] });
  }
  if (plan === 'golem') {
    for (const [s] of sides) ch('attack', `arm_${s}`, 'rotation', { '0.0': [0, 0, 0], '0.25': [-160, 0, 0], '0.4': [10, 0, 0], '0.75': [0, 0, 0] });
    ch('attack', 'body', 'rotation', { '0.0': [0, 0, 0], '0.25': [-10, 0, 0], '0.4': [14, 0, 0], '0.75': [0, 0, 0] });
  }
  if (plan === 'floater') for (const [s] of sides) ch('attack', `arm_${s}`, 'rotation', { '0.0': [0, 0, 0], '0.3': [-90, 0, 0], '0.75': [0, 0, 0] });
  if (has('neck')) ch('attack', 'neck', 'rotation', { '0.0': [0, 0, 0], '0.15': [-15, 0, 0], '0.32': [25, 0, 0], '0.75': [0, 0, 0] });
  if (quadLegs.length) ch('attack', 'leg_fr', 'rotation', { '0.0': [0, 0, 0], '0.32': [-35, 0, 0], '0.75': [0, 0, 0] }), ch('attack', 'leg_fl', 'rotation', { '0.0': [0, 0, 0], '0.32': [-35, 0, 0], '0.75': [0, 0, 0] });
  ch('attack', 'jaw', 'rotation', { '0.0': [0, 0, 0], '0.15': [38, 0, 0], '0.3': [0, 0, 0], '0.45': [10, 0, 0], '0.75': [0, 0, 0] });
  ch('attack', 'forearm_r', 'rotation', { '0.0': [0, 0, 0], '0.18': [-60, 0, 0], '0.34': [0, 0, 0], '0.75': [0, 0, 0] });
  if (ape) for (const [s] of sides) ch('attack', `arm_${s}`, 'rotation', { '0.0': [0, 0, 0], '0.25': [-150, 0, 0], '0.4': [8, 0, 0], '0.75': [0, 0, 0] });
  if (has('arm_r') && plan === 'insect') for (const [s] of sides) ch('attack', `arm_${s}`, 'rotation', { '0.0': [0, 0, 0], '0.2': [-40, 0, 0], '0.35': [40, 0, 0], '0.75': [0, 0, 0] });

  anim('special', { animation_length: 1.0 });
  ch('special', 'root', 'scale', { '0.0': [1, 1, 1], '0.35': [1.06, 1.06, 1.06], '0.55': [0.97, 0.97, 0.97], '1.0': [1, 1, 1] });
  ch('special', 'root', 'position', { '0.0': [0, 0, 0], '0.35': [0, kz(1.2), 0], '0.6': [0, 0, kz(-1)], '1.0': [0, 0, 0] });
  ch('special', 'body', 'rotation', { '0.0': [0, 0, 0], '0.35': [-14, 0, 0], '0.6': [6, 0, 0], '1.0': [0, 0, 0] });
  ch('special', 'head', 'rotation', { '0.0': [0, 0, 0], '0.35': [-22, 0, 0], '0.6': [10, 0, 0], '1.0': [0, 0, 0] });
  for (const [s, sx] of sides) {
    ch('special', `arm_${s}`, 'rotation', { '0.0': [0, 0, 0], '0.35': [-40, 0, -sx * 110], '0.6': [-70, 0, -sx * 20], '1.0': [0, 0, 0] });
    if (birdWings) ch('special', `wing_${s}`, 'rotation', { '0.0': [0, 0, 0], '0.35': [0, 0, -sx * 85], '0.7': [0, 0, -sx * 60], '1.0': [0, 0, 0] });
    else ch('special', `wing_${s}`, 'rotation', { '0.0': [0, 0, 0], '0.35': [0, 0, -sx * 30], '1.0': [0, 0, 0] });
  }
  tails.forEach((t) => ch('special', t, 'rotation', { '0.0': [0, 0, 0], '0.35': [-25, 0, 0], '1.0': [0, 0, 0] }));

  anim('hurt', { animation_length: 0.45 });
  ch('hurt', 'root', 'position', { '0.0': [0, 0, 0], '0.08': [0, kz(0.6), kz(2.2)], '0.45': [0, 0, 0] });
  ch('hurt', 'body', 'rotation', { '0.0': [0, 0, 0], '0.08': [-12, 0, 0], '0.45': [0, 0, 0] });
  ch('hurt', 'head', 'rotation', { '0.0': [0, 0, 0], '0.1': [-10, 14, 0], '0.2': [-6, -12, 0], '0.3': [-3, 8, 0], '0.45': [0, 0, 0] });

  anim('happy', { animation_length: 0.9 });
  ch('happy', 'root', 'position', { '0.0': [0, 0, 0], '0.2': [0, kz(3), 0], '0.4': [0, 0, 0], '0.6': [0, kz(2), 0], '0.8': [0, 0, 0] });
  ch('happy', 'head', 'rotation', { '0.0': [0, 0, 0], '0.2': [-10, 0, 10], '0.6': [-10, 0, -10], '0.9': [0, 0, 0] });
  tails.forEach((t) => ch('happy', t, 'rotation', [0, `math.sin(q.anim_time * 1400) * 25`, 0]));

  anim('roar', { animation_length: 1.2 });
  ch('roar', 'head', 'rotation', { '0.0': [0, 0, 0], '0.3': [-32, 0, 0], '0.45': [-28, 6, 0], '0.6': [-32, -6, 0], '0.9': [-30, 0, 0], '1.2': [0, 0, 0] });
  ch('roar', 'body', 'rotation', { '0.0': [0, 0, 0], '0.3': [-10, 0, 0], '0.9': [-10, 0, 0], '1.2': [0, 0, 0] });
  if (has('neck')) ch('roar', 'neck', 'rotation', { '0.0': [0, 0, 0], '0.3': [-18, 0, 0], '0.9': [-18, 0, 0], '1.2': [0, 0, 0] });
  for (const [s, sx] of sides) {
    if (birdWings) ch('roar', `wing_${s}`, 'rotation', { '0.0': [0, 0, 0], '0.3': [0, 0, -sx * 80], '0.9': [0, 0, -sx * 80], '1.2': [0, 0, 0] });
    else ch('roar', `wing_${s}`, 'rotation', { '0.0': [0, 0, 0], '0.3': [0, 0, -sx * 35], '0.9': [0, 0, -sx * 35], '1.2': [0, 0, 0] });
    ch('roar', `arm_${s}`, 'rotation', { '0.0': [0, 0, 0], '0.3': [-30, 0, -sx * 50], '0.9': [-30, 0, -sx * 50], '1.2': [0, 0, 0] });
  }

  ch('roar', 'jaw', 'rotation', { '0.0': [0, 0, 0], '0.25': [45, 0, 0], '0.95': [42, 0, 0], '1.2': [0, 0, 0] });
  ch('special', 'jaw', 'rotation', { '0.0': [0, 0, 0], '0.35': [30, 0, 0], '0.7': [30, 0, 0], '1.0': [0, 0, 0] });
  ch('battle', 'jaw', 'rotation', [`math.max(0, math.sin(${LT} * 90)) * 8`, 0, 0]);
  ch('hurt', 'jaw', 'rotation', { '0.0': [0, 0, 0], '0.1': [25, 0, 0], '0.45': [0, 0, 0] });

  anim('capture', { animation_length: 0.6, loop: 'hold_on_last_frame' });
  ch('capture', 'root', 'scale', { '0.0': [1, 1, 1], '0.15': [1.1, 0.9, 1.1], '0.6': [0, 0, 0] });
  ch('capture', 'root', 'rotation', { '0.0': [0, 0, 0], '0.6': [0, 360, 0] });
  ch('capture', 'root', 'position', { '0.0': [0, 0, 0], '0.6': [0, kz(4), 0] });

  anim('sendout', { animation_length: 0.55 });
  ch('sendout', 'root', 'scale', { '0.0': [0, 0, 0], '0.3': [1.15, 1.15, 1.15], '0.42': [0.95, 0.95, 0.95], '0.55': [1, 1, 1] });
  ch('sendout', 'root', 'rotation', { '0.0': [0, -180, 0], '0.3': [0, 0, 0] });

  anim('evolve', { loop: true, animation_length: 1.0 });
  ch('evolve', 'root', 'rotation', [0, `${LT} * 360`, 0]);
  ch('evolve', 'root', 'scale', [`1 + math.sin(${LT} * 720) * 0.08`, `1 + math.sin(${LT} * 720) * 0.08`, `1 + math.sin(${LT} * 720) * 0.08`]);
  ch('evolve', 'root', 'position', [0, `${kz(2)} + math.sin(${LT} * 360) * ${kz(0.8)}`, 0]);

  // ----------------------------------------------------------------------------------- secondary motion
  // Every jointed part gets its own gentle motion so nothing hangs stiff: brows, antennae, mandibles,
  // folded wings, tail tips, feet, crystals, sprouts, necks. Amplitudes stay small (a few degrees),
  // each part runs on its own phase, and nothing here moves the root, so the creature stays planted.
  const names = model.bones.map((b) => b.name);
  const ph = (n) => [...n].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  const sideOf = (n) => (/_l$/.test(n) ? 1 : /_r$/.test(n) ? -1 : 0);
  const walkStep = (amp, phase = 0, mul = 2) => `math.sin(${D} * ${f(freq * mul)} + ${phase}) * ${amp}`;
  for (const n of names) {
    const sx = sideOf(n), p0 = ph(n);
    if (/^brow_[lr]$/.test(n)) {
      // a brow raise now and then (curious), a hard frown in battle
      ch('idle', n, 'position', [0, `${win(8.3, 0.9, 4)} * 0.35`, 0]);
      ch('battle', n, 'rotation', [0, 0, `${-sx} * 7`]);
      ch('battle', n, 'position', [0, '-0.2', 0]);
    } else if (/^antenna_[lr]$/.test(n)) {
      ch('idle', n, 'rotation', [`math.sin(${LT} * 140 + ${p0}) * 7`, 0, `math.sin(${LT} * 95 + ${p0}) * 5 * ${sx || 1}`]);
      ch('walk', n, 'rotation', [walkStep(9, 60), 0, 0]);
      ch('battle', n, 'rotation', ['-14', 0, 0]);
    } else if (/^mandible_[lr]$/.test(n)) {
      ch('idle', n, 'rotation', [0, `${sx} * (math.sin(${LT} * 160) * 4 + ${win(5.9, 0.5, 2)} * 16)`, 0]);
      ch('battle', n, 'rotation', [0, `${sx} * math.abs(math.sin(${LT} * 300)) * 14`, 0]);
    } else if (/^crystal_[lr]$/.test(n) || /^crystal\d*$/.test(n)) {
      ch('idle', n, 'position', [0, `math.sin(${LT} * 90 + ${p0}) * 0.25`, 0]);
      ch('idle', n, 'rotation', [0, `math.sin(${LT} * 40 + ${p0}) * 6`, 0]);
    } else if (/^sprout(_[lr])?$/.test(n) && n !== 'sprout') {
      ch('idle', n, 'rotation', [`math.sin(${LT} * 110 + ${p0}) * 5`, 0, `math.sin(${LT} * 140 + ${p0}) * 7`]);
      ch('walk', n, 'rotation', [walkStep(8, 30), 0, 0]);
    } else if (n === 'tail_tip') {
      ch('idle', n, 'rotation', [`math.sin(${LT} * 70 - 70) * 5`, `math.sin(${LT} * 90 - 80) * 14`, 0]);
      ch('walk', n, 'rotation', [0, `math.sin(${D} * ${freq} - 90) * 16`, 0]);
      ch('battle', n, 'rotation', [0, `math.sin(${LT} * 200 - 90) * 18`, 0]);
    } else if (/^foot_[lr]$/.test(n)) {
      ch('walk', n, 'rotation', [`math.max(0, math.sin(${D} * ${freq} + ${sx > 0 ? 180 : 0})) * -28`, 0, 0]);
    } else if (/^ear_[lr]$/.test(n)) {
      ch('idle', n, 'rotation', [`math.sin(${LT} * 50 + ${p0}) * 3`, 0, 0]);
      ch('walk', n, 'rotation', [walkStep(6, 40), 0, 0]);
    } else if (n === 'neck' && !['quad', 'serpent', 'dragon'].includes(plan)) {
      ch('idle', n, 'rotation', [`math.sin(${LT} * 55) * 3`, `math.sin(${LT} * 35) * 3`, 0]);
      ch('walk', n, 'rotation', [walkStep(4), 0, 0]);
    } else if (/^neck\d+$/.test(n)) {
      const i = +n.slice(4);
      ch('idle', n, 'rotation', [`math.sin(${LT} * 55 - ${i * 40}) * 3`, `math.sin(${LT} * 35 - ${i * 40}) * 4`, 0]);
      ch('walk', n, 'rotation', [walkStep(3, i * 40), 0, 0]);
    } else if (n === 'aura_cloud') {
      ch('idle', n, 'position', [0, `math.sin(${LT} * 80) * 0.5`, 0]);
      ch('idle', n, 'rotation', [0, `math.sin(${LT} * 30) * 4`, 0]);
    } else if (n === 'staff') {
      ch('idle', n, 'rotation', [0, 0, `math.sin(${LT} * 60) * 1.5`]);
      ch('walk', n, 'rotation', [0, 0, walkStep(3)]);
    } else if (n === 'head_extra') {
      ch('walk', n, 'rotation', [walkStep(4, 90), 0, 0]);
    } else if (/^leg_\d[lr]$/.test(n)) {
      // insect legs shift their weight a little while standing
      const i = +n[4];
      ch('idle', n, 'rotation', [`math.sin(${LT} * 70 + ${i * 70 + (sx > 0 ? 35 : 0)}) * 3`, 0, 0]);
    } else if (/^wing2?_[lr]$/.test(n) && birdWings) {
      // folded bird wings breathe, and now and then stretch out and settle back
      const outer = n.startsWith('wing2');
      ch('idle', n, 'rotation', [0, 0, `${-sx} * (math.sin(${LT} * 110) * ${outer ? 1.5 : 2} + ${win(16.9, 1.4, 7)} * ${outer ? 30 : 38})`]);
      if (!outer) ch('walk', n, 'rotation', [0, 0, `${-sx} * (math.abs(math.sin(${D} * ${freq})) * 6)`]);
      if (!outer) ch('battle', n, 'rotation', [0, 0, `${-sx} * (18 + math.sin(${LT} * 160) * 4)`]);
    } else if (/^wing2?_[lr]$/.test(n) && !isFlier) {
      ch('walk', n, 'rotation', [0, 0, `${-sx} * math.abs(math.sin(${D} * ${freq})) * 5`]);
    }
  }

  // ----------------------------------------------------------------------------------- output
  const out = {};
  for (const [name, a] of Object.entries(A)) {
    const o = {};
    if (a.loop !== undefined) o.loop = a.loop;
    if (a.animation_length) o.animation_length = a.animation_length;
    if (Object.keys(a.bones).length) o.bones = a.bones;   // an empty bones object makes Bedrock reject the whole file
    out[`animation.dbmon.${key}.${name}`] = o;
  }
  return { format_version: '1.8.0', animations: out };
}

export const ANIM_NAMES = ['idle', 'walk', 'fly', 'blink', 'pupils', 'look_at', 'battle', 'sleep', 'rest', 'faint', 'attack', 'special', 'hurt', 'happy', 'roar', 'capture', 'sendout', 'evolve'];
