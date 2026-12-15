// Signature extras: optional parts listed in look.extras that give each line its own silhouette
// (manes, ruffs, tusks, gauntlets, curls, capes, plasma spikes ...). They attach to geometry the
// body plan recorded on S: S.headBox (head bone), S.bodyBox (torso + its bone), S.arm (left arm,
// mirrored), S.snout. Conventions as in parts.mjs: front -Z, up +Y, creature's left +X.
import { rbox, mir, mirP, mirR, rotVec } from './model.mjs';

export const EXTRAS = [
  'mane', 'ruff', 'cheek_tufts', 'shoulder_spikes', 'chest_gem', 'gauntlets', 'hair_curls', 'tusks_big',
  'sprout', 'halo_big', 'knuckle_rocks', 'scarf', 'belt', 'plasma_mane', 'crown_spikes', 'cape', 'orbs',
  'whiskers', 'horn_nose', 'back_ridge', 'shoulder_pads', 'brow_horns', 'chest_tuft', 'wrist_blades', 'fur_skirt',
];

/** Fallback torso box: bounds of the cubes in a bone. */
function boneBox(m, bone) {
  const b = m.byName.get(bone);
  if (!b || !b.cubes.length) return null;
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const c of b.cubes) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], c.from[i]); mx[i] = Math.max(mx[i], c.from[i] + c.size[i]); }
  return { x0: mn[0], w: mx[0] - mn[0], y0: mn[1], h: mx[1] - mn[1], z0: mn[2], d: mx[2] - mn[2], bevel: 0, bone };
}

export function buildExtras(m, S) {
  const list = S.look.extras || [];
  if (!list.length) return;
  const hb = S.headBox;
  const B = S.bodyBox || boneBox(m, 'body') || boneBox(m, 'head');
  const kk = Math.min(S.k, 2.4);
  const R = (v) => Math.max(1, Math.round(v * kk));
  const glowAll = S.look.glow;
  for (const ex of list) {
    switch (ex) {
      // -------------------------------------------------------------------------------- head
      case 'mane': {
        // lion-like frame of fur behind the face, with spiky tufts on the rim
        if (!hb) break;
        const e = Math.max(2, Math.round(hb.w * 0.3));
        const zf = hb.z0 + hb.d * 0.5, t = Math.max(2, Math.round(hb.d * 0.45));
        const mp = { mat: 'skin', color: S.look.maneColor || 'accent', pattern: false, tip: { axis: 'y', from: hb.y0 - e, to: hb.top + e, color: 'secondary', start: 0.92 } };
        rbox(m, 'head', [-hb.w / 2 - e, hb.y0 - Math.round(e * 0.7), zf], [hb.w + 2 * e, hb.h + Math.round(e * 1.6), t], mp, { bevel: 1, uvKey: 'mane' });
        m.pair((s, sx) => {
          for (const [fy, ang, len] of [[0.95, 35, 1], [0.55, 70, 0.9], [0.15, 110, 0.8]]) {
            const y = hb.y0 - e * 0.7 + (hb.h + e * 1.6) * fy, x = hb.w / 2 + e - 0.5;
            const L = Math.max(2, Math.round(e * len));
            m.cube('head', mir(sx, { from: [x - 0.5, y - 1, zf + 0.5], size: [L, 2, Math.max(1, t - 1)], rot: [0, 0, ang - 90], pivot: [x, y, zf + t / 2], paint: mp, uvKey: 'manetuft' }));
          }
        });
        m.cube('head', { from: [-1, hb.top + Math.round(e * 0.9) - 1, zf + 0.5], size: [2, Math.max(2, Math.round(e * 0.8)), Math.max(1, t - 1)], paint: mp, uvKey: 'manetop' });
        break;
      }
      case 'plasma_mane': {
        // electric spikes sweeping back from the head (glowing)
        if (!hb) break;
        const gp = { mat: 'glowball', color: 'accent' };
        const zb = hb.back - 1;
        const spikes = [[0, 0.95, -55, 0, 1.15], [0.28, 0.85, -48, 30, 1], [0.42, 0.55, -35, 60, 0.85], [0.4, 0.22, -25, 85, 0.7]];
        for (const [fx, fy, rx, rz, l] of spikes) {
          const len = R(5.5 * l), y = hb.y0 + hb.h * fy;
          const xs = fx === 0 ? [[0, 1]] : [[hb.w * fx, 1], [-hb.w * fx, -1]];
          for (const [x, sx] of xs) m.cube('head', { from: [x - 0.6, y - 0.6, zb - 0.5], size: [1.2, 1.2, len + 0.5], rot: [rx, sx * rz * 0.5, 0], pivot: [x, y, zb], paint: gp, uvKey: 'plasma' + Math.round(l * 10) });
        }
        break;
      }
      case 'crown_spikes': {
        if (!hb) break;
        const n = hb.w >= 7 ? 3 : 2;
        for (let i = 0; i < n; i++) {
          const x = n === 3 ? (i - 1) * Math.max(1.5, hb.w * 0.22) : (i ? 1 : -1) * Math.max(1, hb.w * 0.15);
          const z = hb.z0 + hb.d * 0.35, len = R(i === 1 || n === 2 ? 3.2 : 2.4);
          const y = hb.topAt(x - 0.5, x + 0.5, z - 0.5, z + 0.5) - 0.5;
          m.cube('head', { from: [x - 0.6, y, z - 0.6], size: [1.2, len + 0.5, 1.2], rot: [-25, 0, -Math.sign(x) * 12], pivot: [x, y, z], paint: { mat: 'skin', color: 'accent', pattern: false, glow: glowAll === 'head' ? 0.5 : 0, tip: { axis: 'y', from: y, to: y + len, color: 'accentDark', start: 0.75 } }, uvKey: 'crownsp' + len });
        }
        break;
      }
      case 'brow_horns': {
        if (!hb) break;
        m.pair((s, sx) => {
          const x = hb.w / 2 - 1, y = hb.top - Math.max(1, hb.bevel) - 0.5, z = hb.z0 + 1;
          const len = R(3.5);
          m.cube('head', mir(sx, { from: [x - 0.7, y, z - 0.7], size: [1.4, len + 0.5, 1.4], rot: [-35, 0, 28], pivot: [x, y, z], paint: { mat: 'ivory', tip: { axis: 'y', from: y, to: y + len, color: 'detail', start: 0.8 } }, uvKey: 'browhorn' }));
        });
        break;
      }
      case 'cheek_tufts': {
        if (!hb) break;
        const tl = Math.max(1, Math.round(hb.w * 0.2)), tt = Math.max(1, Math.round(hb.h * 0.16));
        m.pair((s, sx) => {
          const x = hb.w / 2 - 0.5, z = hb.z0 + hb.d * 0.45;
          for (const [fy, len, ang] of [[0.34, 1, 30], [0.12, 0.7, 50]]) {
            const y = hb.y0 + hb.h * fy, L = Math.max(1, Math.round(tl * len));
            m.cube('head', mir(sx, { from: [x - 0.5, y - tt / 2, z - tt / 2], size: [L + 0.5, tt, tt], rot: [0, 25, -ang], pivot: [x, y, z], paint: { mat: 'skin', color: S.look.tuftColor || 'primary', pattern: false, tip: { axis: 'x', from: x, to: x + L, color: 'secondary', start: 0.6 } }, uvKey: 'ctuft' + Math.round(len * 4) }));
          }
        });
        break;
      }
      case 'whiskers': {
        const sn = S.snout;
        if (!sn) break;
        m.pair((s, sx) => {
          for (const dy of [0.3, -0.5]) m.cube('head', mir(sx, { from: [sn.w / 2 - 0.3, sn.y0 + sn.h * 0.6 + dy, sn.z0 + 0.6], size: [R(3.2), 0.2, 0.2], rot: [0, 15, -dy * 20], pivot: [sn.w / 2, sn.y0 + sn.h * 0.6, sn.z0 + 0.7], paint: { mat: 'skin', color: 'detail', pattern: false }, uvKey: 'whisker' }));
        });
        break;
      }
      case 'horn_nose': {
        const sn = S.snout;
        const zt = sn ? sn.z0 + 1 : hb.z0 + 1, yt = sn ? sn.y0 + sn.h - 0.5 : hb.y0 + hb.h * 0.55;
        const len = R(3.5);
        m.cube('head', { from: [-0.9, yt, zt - 1], size: [1.8, len + 0.5, 1.8], rot: [-30, 0, 0], pivot: [0, yt, zt], paint: { mat: 'ivory', tip: { axis: 'y', from: yt, to: yt + len, color: 'accent', start: 0.7 } }, uvKey: 'nosehorn' });
        break;
      }
      case 'tusks_big': {
        // curved tusks sweeping out and up from the lower jaw
        const sn = S.snout;
        const bone = m.has('jaw') ? 'jaw' : 'head';
        const w = sn ? sn.w : hb.panel.w, y = sn ? sn.y0 + 0.5 : hb.y0 + 1, z = sn ? sn.z0 + 1 : hb.z0 + 0.5;
        m.pair((s, sx) => {
          const x = w / 2 - 0.4;
          const l1 = R(2.6), l2 = R(2.2);
          const r1 = [14, 0, 25], r2 = [-12, 0, -6];
          m.cube(bone, mir(sx, { from: [x - 0.7, y - 0.5, z - 0.7], size: [1.4, l1 + 0.5, 1.4], rot: r1, pivot: [x, y, z], paint: { mat: 'ivory' }, uvKey: 'tusk1' }));
          const tv = rotVec(r1, [0, l1 - 0.2, 0]);
          const ex = x + tv[0], ey = y + tv[1], ez = z + tv[2];
          m.cube(bone, mir(sx, { from: [ex - 0.55, ey - 0.6, ez - 0.55], size: [1.1, l2 + 0.6, 1.1], rot: r2, pivot: [ex, ey, ez], paint: { mat: 'ivory', tip: { axis: 'y', from: ey, to: ey + l2, color: 'accent', start: 0.7 } }, uvKey: 'tusk2' }));
        });
        break;
      }
      case 'sprout': {
        if (!hb) break;
        const z = hb.z0 + hb.d * 0.45, y = hb.topAt(-0.5, 0.5, z - 0.5, z + 0.5) - 0.3;
        m.bone('sprout', 'head', [0, y, z]);
        const sh = R(2.2);
        m.cube('sprout', { from: [-0.5, y, z - 0.5], size: [1, sh + 0.3, 1], paint: { mat: 'leaf', leafAxis: 'v' }, uvKey: 'sstem' });
        for (const sx of [-1, 1]) m.cube('sprout', { from: [sx > 0 ? 0 : -R(3), y + sh - 0.2, z - R(1.2)], size: [R(3), 0.5, R(2.4)], rot: [0, 0, sx * 22], pivot: [0, y + sh, z], paint: { mat: 'leaf', leafAxis: 'u' }, uvKey: 'sleaf' });
        break;
      }
      case 'halo_big': {
        if (!hb || m.has('halo')) break;
        const zc = hb.z0 + hb.d * 0.5;
        const y = hb.top + Math.max(1.5, R(1.6)), r = Math.max(3, hb.w * 0.6);
        m.bone('halo', 'head', [0, y, zc], [-18, 0, 0]);
        const gp = { mat: 'glowball', color: S.look.haloColor || 'accent' };
        const ht = Math.max(1, Math.round(r * 0.2));
        m.cube('halo', { from: [-r + ht, y, zc - r], size: [2 * r - 2 * ht, 1, ht], paint: gp, uvKey: 'hbA' });
        m.cube('halo', { from: [-r + ht, y, zc + r - ht], size: [2 * r - 2 * ht, 1, ht], paint: gp, uvKey: 'hbA' });
        m.cube('halo', { from: [-r, y, zc - r + ht], size: [ht, 1, 2 * r - 2 * ht], paint: gp, uvKey: 'hbB' });
        m.cube('halo', { from: [r - ht, y, zc - r + ht], size: [ht, 1, 2 * r - 2 * ht], paint: gp, uvKey: 'hbB' });
        break;
      }
      case 'hair_curls': {
        // a cap of round curls on the crown and nape, each outlined in the accent colour
        if (!hb) break;
        const c = Math.max(2, R(2.2));
        const cp = { mat: 'skin', color: S.look.curlColor || 'primary', pattern: false, outline: S.look.curlOutline || 'accent' };
        const cols = hb.w >= 9 ? [-1, 0, 1] : [-0.6, 0.6];
        const step = Math.max(c - 0.5, hb.w * 0.3);
        cols.forEach((fx, i) => {
          for (const fz of [0.25, 0.6]) {
            const x = fx * step, z = hb.z0 + hb.d * fz;
            const y = hb.topAt(x - c / 2, x + c / 2, z - c / 2, z + c / 2) - c * 0.45 + (i % 2 ? 0.4 : 0);
            m.cube('head', { from: [x - c / 2, y, z - c / 2], size: [c, c, c], paint: cp, uvKey: 'curl' });
          }
        });
        // nape curls
        for (const fx of [-0.3, 0.3]) m.cube('head', { from: [fx * hb.w - c / 2, hb.y0 + hb.h * 0.45, hb.back - c * 0.5], size: [c, c, c], paint: cp, uvKey: 'curl' });
        // shoulder curls on the torso
        if (B && B.bone === 'body') m.pair((s, sx) => m.cube('body', mir(sx, { from: [B.w / 2 - c - 0.5, B.y0 + B.h - c * 0.5, B.z0 + B.d * 0.3], size: [c, c, c], paint: cp, uvKey: 'curl' })));
        break;
      }
      // -------------------------------------------------------------------------------- torso
      case 'ruff': {
        if (!B) break;
        const fp = { mat: 'skin', color: S.look.ruffColor || 'secondary', pattern: false };
        const upright = S.plan === 'biped' || S.plan === 'humanoid' || S.plan === 'golem' || S.plan === 'ape' || S.plan === 'monkey';
        if (upright) {
          const t = R(2);
          rbox(m, B.bone, [-B.w / 2 - 0.5, B.y0 + B.h - t, B.z0 - 0.5], [B.w + 1, t + 0.5, B.d + 1], fp, { bevel: 1, uvKey: 'ruffring' });
          for (const fx of [-0.25, 0, 0.25]) m.cube(B.bone, { from: [fx * B.w - 1, B.y0 + B.h - t - R(1.6), B.z0 - 0.7], size: [2, R(1.6) + 0.5, 1], paint: fp, uvKey: 'rufftip' });
        } else {
          const rh = Math.round(B.h * 0.75), rd = R(2.5);
          rbox(m, B.bone, [-B.w / 2 - 0.5, B.y0 + B.h - rh + 0.5, B.z0 - 0.8], [B.w + 1, rh, rd], fp, { bevel: B.w >= 6 ? 1 : 0, uvKey: 'ruff' });
          m.cube(B.bone, { from: [-1, B.y0 + B.h - rh - R(1.4) + 0.5, B.z0 - 0.6], size: [2, R(1.4) + 0.5, 1.5], paint: fp, uvKey: 'rufftip2' });
        }
        break;
      }
      case 'chest_tuft': {
        if (!B) break;
        const fp = { mat: 'skin', color: 'secondary', pattern: false };
        const y = B.y0 + B.h * 0.55, w = Math.max(2, Math.round(B.w * 0.45));
        m.cube(B.bone, { from: [-w / 2, y, B.z0 - 1], size: [w, Math.round(B.h * 0.35), 1.5], paint: fp, uvKey: 'ctuftA' });
        m.cube(B.bone, { from: [-w / 4, y - R(1.2), B.z0 - 0.8], size: [w / 2, R(1.2) + 0.5, 1.2], paint: fp, uvKey: 'ctuftB' });
        break;
      }
      case 'chest_gem': {
        if (!B) break;
        const g = Math.max(2, R(2)), y = B.y0 + B.h * 0.62;
        m.cube(B.bone, { from: [-g / 2, y - g / 2, B.z0 - 0.6], size: [g, g, 1.2], rot: [0, 0, 45], pivot: [0, y, B.z0], paint: { mat: 'crystal', color: 'accent', glow: 0.8 }, uvKey: 'cgem' });
        break;
      }
      case 'belt': {
        if (!B) break;
        const y = B.y0 + B.h * 0.36, t = Math.max(1, R(1));
        m.cube(B.bone, { from: [-B.w / 2 - 0.3, y, B.z0 - 0.3], size: [B.w + 0.6, t, B.d + 0.6], paint: { mat: 'skin', color: S.look.beltColor || 'detail', pattern: false }, uvKey: 'belt' });
        m.cube(B.bone, { from: [-1, y - 0.3, B.z0 - 0.6], size: [2, t + 0.6, 0.6], paint: { mat: 'metal', color: 'accent' }, uvKey: 'buckle' });
        break;
      }
      case 'fur_skirt': {
        if (!B) break;
        const y = B.y0 - 0.5, h = R(2.2);
        const fp = { mat: 'skin', color: 'secondary', pattern: false, tip: { axis: 'y', from: y + h, to: y - 0.5, color: 'accent', start: 0.85 } };
        m.cube(B.bone, { from: [-B.w / 2 - 0.4, y - h + 1, B.z0 - 0.4], size: [B.w + 0.8, h, B.d + 0.8], paint: fp, uvKey: 'skirt' });
        break;
      }
      case 'scarf': {
        if (!B) break;
        const t = Math.max(1, R(1.2)), y = B.y0 + B.h - t - 0.2;
        const sp = { mat: 'skin', color: S.look.scarfColor || 'accent', pattern: false };
        m.cube(B.bone, { from: [-B.w / 2 - 0.4, y, B.z0 - 0.4], size: [B.w + 0.8, t + 0.4, B.d + 0.8], paint: sp, uvKey: 'scarf' });
        m.bone('scarf', B.bone, [0, y + t * 0.5, B.z0 + B.d], [25, 0, 0]);
        const L = R(5), sw = Math.max(1, R(1.4));
        m.pair((s, sx) => m.cube('scarf', mir(sx, { from: [0.2, y - 0.2, B.z0 + B.d - 0.2], size: [sw, 0.6, L], paint: sp, uvKey: 'scarftail' })));
        break;
      }
      case 'cape': {
        // a tattered cape: strips of uneven length that flare out at the edges, each ending in an
        // accent-coloured (glowing on spirit/shade creatures) frayed tip. Floaters wear it as a
        // shroud hanging from high on the back; walkers get a collar across the shoulders.
        if (!B) break;
        const floater = S.plan === 'floater';
        const cw = floater ? Math.max(4, Math.round(B.w * 0.84)) : B.w + 1;
        const ch = Math.round(B.h * (floater ? 1.0 : 1.25));
        const top = floater ? B.y0 + B.h * 0.86 : B.y0 + B.h - 0.5;
        const zb = B.z0 + B.d - (floater ? (B.bevel || 0) * 0.5 : 0);
        m.bone('cape', B.bone, [0, top, zb], [floater ? 4 : 6, 0, 0]);
        const glow = ['spirit', 'shade', 'lumen', 'flame'].includes(S.types[0]) ? 0.6 : 0;
        const n = Math.max(3, Math.min(5, Math.round(cw / 3)));
        const sw = cw / n;
        const lens = [1, 0.8, 0.94, 0.72, 0.88];
        for (let i = 0; i < n; i++) {
          const j = Math.min(i, n - 1 - i);                 // mirrored index keeps it symmetric
          const xc = -cw / 2 + (i + 0.5) * sw, edge = Math.abs(xc) / (cw / 2);
          const len = Math.max(2, Math.round(ch * lens[(n - 1) / 2 - j < 0 ? 0 : Math.round((n - 1) / 2 - j) % lens.length]));
          const flare = xc === 0 ? 0 : -Math.sign(xc) * 9 * edge;
          const cp = { mat: 'skin', color: S.look.capeColor || 'secondary', pattern: false, smooth: true, tip: { axis: 'y', from: top, to: top - len, color: 'accent', start: 0.8 }, tipGlow: glow };
          m.cube('cape', { from: [xc - sw / 2 - 0.02, top - len, zb - 0.2 + (j % 2) * 0.12], size: [sw + 0.04, len + 0.5, floater ? 1 : 0.6], rot: [0, 0, flare], pivot: [xc, top, zb], paint: cp, uvKey: 'capestrip' + len });
        }
        const cc = { mat: 'skin', color: S.look.capeColor || 'secondary', pattern: false, smooth: true };
        if (floater) {
          // clasp: a band across the top of the shroud with a glowing gem
          m.cube('cape', { from: [-cw / 2 - 0.3, top - 0.6, zb - 0.4], size: [cw + 0.6, 1.4, 0.9], paint: cc, uvKey: 'capeclasp' });
          m.cube('cape', { from: [-0.8, top - 0.8, zb + 0.3], size: [1.6, 1.6, 0.6], paint: { mat: 'glowball', color: 'accent' }, uvKey: 'capegem' });
        } else m.cube(B.bone, { from: [-cw / 2 - 0.3, B.y0 + B.h - 1, B.z0 - 0.2], size: [cw + 0.6, 1.2, B.d + 0.4], paint: cc, uvKey: 'capecollar' });
        break;
      }
      case 'back_ridge': {
        if (!B) break;
        const upright = ['biped', 'humanoid', 'golem', 'ape', 'monkey'].includes(S.plan);
        const n = upright ? 3 : 4;
        for (let i = 0; i < n; i++) {
          const f = (i + 0.5) / n, len = R(2.2 - Math.abs(f - 0.4) * 1.5);
          const rp = { mat: 'skin', color: 'accent', pattern: false, glow: glowAll === 'back' ? 0.5 : 0 };
          if (upright) m.cube(B.bone, { from: [-0.6, B.y0 + B.h * (0.35 + f * 0.6) - 0.6, B.z0 + B.d - 0.5], size: [1.2, 1.2, len + 0.5], rot: [-30, 0, 0], pivot: [0, B.y0 + B.h * (0.35 + f * 0.6), B.z0 + B.d], paint: rp, uvKey: 'ridge' + len });
          else m.cube(B.bone, { from: [-0.6, B.y0 + B.h - 0.5, B.z0 + B.d * f - 0.6], size: [1.2, len + 0.5, 1.2], rot: [25, 0, 0], pivot: [0, B.y0 + B.h, B.z0 + B.d * f], paint: rp, uvKey: 'ridge' + len });
        }
        break;
      }
      case 'orbs': {
        // floating glowing orbs circling the body (bone 'aura_orbit' spins in idle)
        if (!B) break;
        const cy = B.y0 + B.h * 0.6, r = Math.max(B.w, B.d) / 2 + R(3);
        m.bone('aura_orbit', 'root', [0, cy, 0]);
        const o = Math.max(1, R(1.5));
        for (let i = 0; i < 4; i++) {
          const a = ((i + 0.5) / 4) * Math.PI * 2;
          m.cube('aura_orbit', { from: [Math.cos(a) * r - o / 2, cy - o / 2 + (Math.sin(a) > 0 ? 0.8 : -0.8), Math.sin(a) * r - o / 2], size: [o, o, o], paint: { mat: 'glowball', color: S.look.orbColor || 'accent' }, uvKey: 'orb' });
        }
        break;
      }
      // -------------------------------------------------------------------------------- arms
      case 'shoulder_spikes':
      case 'shoulder_pads': {
        const A = S.arm;
        if (!A) break;
        m.pair((s, sx) => {
          const bone = `arm_${s}`;
          if (ex === 'shoulder_pads') {
            const p = A.aw + 1.5;
            rbox(m, bone, mir(sx, { from: [A.px - p / 2, A.py - p * 0.35, A.pz - p / 2], size: [p, Math.max(2, Math.round(p * 0.55)), p] }).from, [p, Math.max(2, Math.round(p * 0.55)), p], { mat: S.look.armor || 'metal', color: 'accent', pattern: false }, { bevel: p >= 5 ? 1 : 0, uvKey: 'spad' });
          }
          for (const [dz, ang] of [[-0.6, 22], [0.6, 40]]) {
            const len = R(ex === 'shoulder_pads' ? 1.8 : 2.6);
            const y = A.py + A.aw * 0.3 - (A.aw >= 4 ? 1.2 : 0.4), z = A.pz + dz * A.aw * 0.35;
            m.cube(bone, mir(sx, { from: [A.px - 0.6, y - 0.4, z - 0.6], size: [1.2, len + 0.4, 1.2], rot: [dz * 25, 0, ang], pivot: [A.px, y, z], paint: { mat: 'ivory', tip: { axis: 'y', from: y, to: y + len, color: 'accent', start: 0.7 } }, uvKey: 'sspike' + len }));
          }
        });
        break;
      }
      case 'gauntlets': {
        const A = S.arm;
        if (!A) break;
        m.pair((s, sx) => {
          const bone = `${A.handBone}_${s}`;
          const gw = A.aw + 1, gl = Math.max(2, Math.round((A.elbow ? A.al - A.ua : A.al) * 0.62));
          const gp = { mat: S.look.armor || 'metal', color: S.look.gauntletColor || 'accent', pattern: false, glow: glowAll === 'body' ? 0.3 : 0 };
          rbox(m, bone, mir(sx, { from: [A.px - gw / 2, A.handY + 0.2, A.pz - gw / 2], size: [gw, gl, gw] }).from, [gw, gl, gw], gp, { bevel: gw >= 5 ? 1 : 0, uvKey: 'gaunt' });
          m.cube(bone, mir(sx, { from: [A.px + gw / 2 - 0.5, A.handY + gl * 0.4, A.pz - 0.6], size: [R(1.6) + 0.5, 1.2, 1.2], rot: [0, 0, 20], pivot: [A.px + gw / 2, A.handY + gl * 0.4, A.pz], paint: { ...gp, color: 'secondary' }, uvKey: 'gspike' }));
        });
        break;
      }
      case 'wrist_blades': {
        const A = S.arm;
        if (!A) break;
        m.pair((s, sx) => {
          const bone = `${A.handBone}_${s}`;
          const y = A.handY + 1, len = R(4.5);
          m.cube(bone, mir(sx, { from: [A.px + A.aw / 2 - 0.4, y, A.pz - 0.4], size: [0.8, len, 0.8 + R(1.2)], rot: [-35, 0, 8], pivot: [A.px + A.aw / 2, y, A.pz], paint: { mat: 'crystal', color: 'accent', glow: 0.35 }, uvKey: 'wblade' }));
        });
        break;
      }
      case 'knuckle_rocks': {
        const A = S.arm;
        if (!A || !A.fist) break;
        m.pair((s, sx) => {
          const bone = `${A.handBone}_${s}`;
          const f = A.fist, y = A.handY - f * 0.75;
          const rp = { mat: 'rock', color: S.look.rockColor || 'secondary', pattern: false };
          const rs = Math.max(2, Math.round(f * 0.45));
          for (const dx of [-0.26, 0.26]) m.cube(bone, mir(sx, { from: [A.px + dx * f - rs / 2, y + f * 0.35, A.pz - f / 2 - 0.8], size: [rs, rs, rs], paint: rp, uvKey: 'krock' }));
        });
        break;
      }
    }
  }
}
