// Signature-move cinematics. Each final starter form and each legend has its own sequence: camera
// shots, the user moving through the arena, layered particles, flashes and camera shake. A sequence
// resolves at the moment of impact (the battle then shows the damage) and returns the user home.
import { hudBanner } from './hud';
import { Entity, Dimension, Vector3, Player, EasingType } from '@minecraft/server';
import { add, mul, lerp3, particle, colorVars, sizeVars, sound, isValid, sleep } from './util';
import { play, cry, setTint, TINT } from './mons';
import { Cam, frame, at, glide, beam, impact, vars, dirVars, centerOf, sizeOf, radiusOf, typeColor } from './fx';

interface C {
  dim: Dimension;
  cam: Cam;
  p?: Player;
  u: Entity;             // user
  t: Entity;             // target
  type: string;
  col: string;
  F: ReturnType<typeof frame>;
  home: Vector3;         // user's feet before the move
  us: number;            // user size
  ts: number;            // target size
  power: number;
}

const up = (v: Vector3, y: number): Vector3 => add(v, { x: 0, y, z: 0 });
/** Feet position in front of the target (contact distance). */
const front = (c: C, extra = 0.1): Vector3 => add(c.t.location, mul(c.F.fwd, -(radiusOf(c.t) + radiusOf(c.u) + extra)));
const hide = (e: Entity, on: boolean) => { try { if (on) e.addEffect('invisibility', 200, { showParticles: false }); else e.removeEffect('invisibility'); } catch { /* */ } };

async function title(c: C, name: string, sub: string) {
  if (!c.p) return;
  hudBanner(c.p, `§l${name}\n${sub}`, 30);
}

/** Charge-up close-up on the user with type energy gathering in. */
async function chargeUp(c: C, ticks = 14) {
  c.cam.shot(at(c.F.A, c.F, 2.2 + c.us * 1.4, -1.2 - c.us * 0.5, 0.2 + c.us * 0.25), up(c.F.A, 0.25), 0.4);
  play(c.u, 'roar');
  cry(c.u, 1.05);
  setTint(c.u, TINT.flash);
  for (let i = 0; i < ticks; i += 4) {
    particle(c.dim, `dbmon:charge_${c.type}`, centerOf(c.u), vars({ size: c.us + 0.3 }));
    particle(c.dim, 'dbmon:ring', up(c.u.location, 0.08), colorVars(c.col, c.us + 0.4 + i * 0.03));
    await sleep(4);
  }
  setTint(c.u, TINT.none);
}

const SEQ: Record<string, (c: C) => Promise<void>> = {
  // Haloback: leaps skyward, halo blazes, both fists come down like a falling mountain.
  async halo_hammer(c) {
    await chargeUp(c, 12);
    const sky = up(front(c, 0.4), 6 + c.ts * 2);
    c.cam.shot(at(c.F.B, c.F, -4 - c.ts, 3 + c.ts, 1.2), up(c.F.B, 3), 0.5);
    particle(c.dim, 'dbmon:speedlines', centerOf(c.u), dirVars(centerOf(c.u), sky, { size: c.us }));
    await glide(c.u, sky, 6, c.F.B);
    particle(c.dim, 'dbmon:flare', centerOf(c.u), vars({ size: c.us * 1.6 }, '#ffcf3a'));
    particle(c.dim, 'dbmon:vortex_lumen', c.u.location, vars({ size: c.us }));
    await sleep(8);
    play(c.u, 'attack');
    c.cam.shot(at(c.F.B, c.F, -2.5 - c.ts, 2.2 + c.ts, 0.4), up(c.F.B, 0.8), 0.25, EasingType.OutCubic);
    await glide(c.u, front(c), 4, c.F.B);
    particle(c.dim, 'dbmon:fist', c.F.B, vars({ size: c.ts + 1 }, '#ffcf3a'));
    particle(c.dim, 'dbmon:pillar_terra', c.t.location, vars({ size: c.ts + 1 }));
    particle(c.dim, 'dbmon:dust_ring', up(c.t.location, 0.1), vars({ size: c.ts + 1.4 }));
    particle(c.dim, 'dbmon:scorch', up(c.t.location, 0.05), vars({ size: c.ts + 1.6 }));
    c.cam.fade('#fff4c8', 0.05, 0.05, 0.3);
    impact(c.dim, c.cam, c.F.B, 'brawl', 140, c.ts + 0.4);
  },
  // Kingfang: a howling full-speed charge with a crown of afterimages.
  async alpha_rush(c) {
    await chargeUp(c, 8);
    c.cam.shot(at(c.F.A, c.F, -2.5, 0.9, 0.5), c.F.B, 0.35);
    for (let k = 0; k < 3; k++) {
      const side = (k % 2 ? 1 : -1) * (0.8 + c.ts * 0.4);
      const p = add(front(c, 0.3), mul(c.F.side, side));
      particle(c.dim, 'dbmon:speedlines', centerOf(c.u), dirVars(centerOf(c.u), up(p, 0.5), { size: c.us }));
      play(c.u, 'attack');
      await glide(c.u, p, 3, c.F.B);
      particle(c.dim, 'dbmon:crescent', c.F.B, vars({ size: c.ts + 0.6 }, k === 2 ? '#ffffff' : c.col));
      particle(c.dim, 'dbmon:hit_big', c.F.B);
      c.cam.shake(0.12, 0.2);
      await sleep(2);
    }
    c.cam.shot(at(c.F.B, c.F, -2 - c.ts, -2 - c.ts, 0.4), c.F.B, 0.2);
    await glide(c.u, front(c), 2, c.F.B);
    impact(c.dim, c.cam, c.F.B, 'beast', 120, c.ts + 0.3);
  },
  // Thundrex: jaws crackling with a dynamo, a lightning-fast bite.
  async dynamo_fang(c) {
    await chargeUp(c, 10);
    particle(c.dim, 'dbmon:vortex_volt', c.u.location, vars({ size: c.us }));
    const sky = up(c.F.B, 7);
    c.cam.shot(at(c.F.B, c.F, -2.2 - c.ts, 1.8 + c.ts, 0.6), c.F.B, 0.3);
    play(c.u, 'attack');
    await glide(c.u, front(c), 3, c.F.B);
    particle(c.dim, 'dbmon:fangs', c.F.B, vars({ size: c.ts + 0.6 }, '#fff27a'));
    for (let i = 0; i < 3; i++) { void beam(c.dim, add(sky, mul(c.F.side, (i - 1) * 1.5)), c.F.B, 'volt', 4, 0.7); await sleep(2); }
    c.cam.fade('#ffffff', 0.03, 0.03, 0.2);
    particle(c.dim, 'dbmon:status_par', c.F.B, sizeVars(c.ts + 0.4));
    impact(c.dim, c.cam, c.F.B, 'volt', 120, c.ts + 0.3);
  },
  // Glaciknight: a spinning dance raises a ring of glacier blades that shatter inward.
  async glacier_waltz(c) {
    c.cam.shot(at(c.F.B, c.F, 0, 6 + c.ts * 2, 4 + c.ts), c.F.B, 0.5);
    play(c.u, 'special');
    const R = 1.4 + c.ts;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const p = add(c.t.location, { x: Math.cos(a) * R, y: 0, z: Math.sin(a) * R });
      particle(c.dim, 'dbmon:pillar_frost', p, vars({ size: 0.4 }));
      particle(c.dim, 'dbmon:status_frz', up(p, 0.8), sizeVars(0.5));
      await sleep(2);
    }
    particle(c.dim, 'dbmon:vortex_frost', c.t.location, vars({ size: R * 0.6 }));
    await sleep(6);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const p = add(c.t.location, { x: Math.cos(a) * R, y: 0.9, z: Math.sin(a) * R });
      particle(c.dim, 'dbmon:stream_frost', p, dirVars(p, c.F.B));
    }
    await sleep(6);
    c.cam.fade('#dff6ff', 0.05, 0.05, 0.35);
    particle(c.dim, 'dbmon:shockwave', up(c.t.location, 0.2), vars({ size: c.ts + 0.8 }, '#9ff0ff'));
    impact(c.dim, c.cam, c.F.B, 'frost', 115, c.ts + 0.4);
  },
  // Tectodon: dives underground and erupts beneath the foe on a spinning drill of bedrock.
  async tectonic_drill(c) {
    play(c.u, 'attack');
    particle(c.dim, 'dbmon:dust_ring', up(c.u.location, 0.1), vars({ size: c.us + 1 }));
    particle(c.dim, 'dbmon:pillar_terra', c.u.location, vars({ size: c.us }));
    c.cam.shake(0.2, 0.5);
    hide(c.u, true);
    await sleep(4);
    c.cam.shot(at(c.F.B, c.F, -3.5 - c.ts, 2.5 + c.ts, 0.1), up(c.F.B, 0.6), 0.45);
    for (let i = 0; i < 4; i++) {
      particle(c.dim, 'dbmon:dust_ring', up(lerp3(c.home, c.t.location, i / 4), 0.1), vars({ size: 0.6 }));
      c.cam.shake(0.08 + i * 0.03, 0.25);
      await sleep(4);
    }
    try { c.u.teleport(up(front(c, -radiusOf(c.u) * 0.5), -1.5), { facingLocation: c.F.B }); } catch { /* */ }
    hide(c.u, false);
    await glide(c.u, up(front(c, -radiusOf(c.u) * 0.5), 1.2), 3, c.F.B);
    particle(c.dim, 'dbmon:pillar_terra', c.t.location, vars({ size: c.ts + 1.4 }));
    particle(c.dim, 'dbmon:vortex_terra', c.t.location, vars({ size: c.ts }));
    particle(c.dim, 'dbmon:scorch', up(c.t.location, 0.05), vars({ size: c.ts + 2 }));
    impact(c.dim, c.cam, c.F.B, 'terra', 125, c.ts + 0.5);
  },
  // Stormtalon: climbs above the clouds and dives in a sonic boom.
  async skyfall_talon(c) {
    play(c.u, 'roar');
    const sky = up(c.F.A, 12);
    c.cam.shot(at(c.F.A, c.F, -2, 2, 0.2), up(c.F.A, 6), 0.5);
    particle(c.dim, 'dbmon:feathers', centerOf(c.u), vars({ size: c.us + 0.4 }, '#eef2ff'));
    await glide(c.u, sky, 8, c.F.B);
    await sleep(6);
    c.cam.shot(at(c.F.B, c.F, -3 - c.ts, 3 + c.ts, 0.3), up(c.F.B, 2.5), 0.35);
    play(c.u, 'attack');
    const dive = front(c);
    particle(c.dim, 'dbmon:shockwave', up(c.u.location, 0.5), vars({ size: 1.5 }, '#ffffff'));
    for (let i = 1; i <= 5; i++) {
      const p = lerp3(sky, dive, i / 5);
      try { c.u.teleport(p, { facingLocation: c.F.B }); } catch { /* */ }
      particle(c.dim, 'dbmon:speedlines', up(p, 0.5), dirVars(sky, dive, { size: c.us }));
      particle(c.dim, 'dbmon:trail_gale', up(p, 0.5));
      await sleep(1);
    }
    particle(c.dim, 'dbmon:crescent', c.F.B, vars({ size: c.ts + 0.8 }, '#5ff0ff'));
    particle(c.dim, 'dbmon:crescent', up(c.F.B, 0.3), vars({ size: c.ts + 1 }, '#ffffff'));
    c.cam.fade('#ffffff', 0.03, 0.04, 0.25);
    impact(c.dim, c.cam, c.F.B, 'gale', 120, c.ts + 0.4);
  },
  // Shinobog: a blur of venom-coated strikes from every side, then the poison blooms.
  async venom_kata(c) {
    await chargeUp(c, 6);
    c.cam.shot(at(c.F.B, c.F, 0, 4 + c.ts, 1.8), c.F.B, 0.4);
    const R = radiusOf(c.t) + radiusOf(c.u) + 0.4;
    for (let k = 0; k < 5; k++) {
      const a = k * 2.4;
      const p = add(c.t.location, { x: Math.cos(a) * R, y: 0, z: Math.sin(a) * R });
      hide(c.u, true);
      await sleep(1);
      try { c.u.teleport(p, { facingLocation: c.F.B }); } catch { /* */ }
      hide(c.u, false);
      play(c.u, 'attack');
      particle(c.dim, 'dbmon:crescent', c.F.B, vars({ size: c.ts + 0.5 }, k % 2 ? '#b6ff4f' : '#ff2f8a'));
      particle(c.dim, 'dbmon:status_psn', c.F.B, sizeVars(c.ts));
      c.cam.shake(0.08, 0.15);
      await sleep(3);
    }
    particle(c.dim, 'dbmon:vortex_toxic', c.t.location, vars({ size: c.ts + 0.3 }));
    impact(c.dim, c.cam, c.F.B, 'toxic', 115, c.ts + 0.3);
  },
  // Paladillo: raises a hex shield, then rams through the foe's guard with it.
  async aegis_breaker(c) {
    await chargeUp(c, 8);
    particle(c.dim, 'dbmon:hexshield', centerOf(c.u), vars({ size: c.us + 0.5 }, '#ffcf3a'));
    await sleep(6);
    c.cam.shot(at(c.F.A, c.F, -2.4, 1.2, 0.6), c.F.B, 0.3);
    play(c.u, 'attack');
    particle(c.dim, 'dbmon:speedlines', centerOf(c.u), dirVars(c.F.A, c.F.B, { size: c.us }));
    await glide(c.u, front(c), 4, c.F.B);
    particle(c.dim, 'dbmon:hexshield', c.F.B, vars({ size: c.ts + 0.4 }, '#4fa3ff'));
    particle(c.dim, 'dbmon:status_frz', c.F.B, sizeVars(c.ts + 0.3));
    c.cam.shot(at(c.F.B, c.F, -1.8 - c.ts, 1.8 + c.ts, 0.5), c.F.B, 0.15);
    impact(c.dim, c.cam, c.F.B, 'metal', 130, c.ts + 0.4);
  },
  // Noctisune: night falls over the arena, then crescent slashes cut from the dark.
  async nightfall_veil(c) {
    c.cam.fade('#000000', 0.25, 0.5, 0.6);
    c.cam.shot(at(c.F.B, c.F, -3 - c.ts, 2.5 + c.ts, 0.6), c.F.B, 0.6);
    play(c.u, 'special');
    await sleep(6);
    hide(c.u, true);
    particle(c.dim, 'dbmon:vortex_shade', c.t.location, vars({ size: c.ts + 0.6 }));
    for (let k = 0; k < 4; k++) {
      particle(c.dim, 'dbmon:crescent', add(c.F.B, { x: (Math.random() - 0.5) * 0.6, y: (Math.random() - 0.3) * 0.6, z: (Math.random() - 0.5) * 0.6 }), vars({ size: c.ts + 0.7 }, k % 2 ? '#ff4f6d' : '#c9a6ff'));
      sound(c.dim, 'dbmon.sfx.move_slash', c.F.B, 0.8, 1.2 + k * 0.1);
      c.cam.shake(0.1, 0.15);
      await sleep(3);
    }
    hide(c.u, false);
    particle(c.dim, 'dbmon:impact_shade', c.F.B, vars({ size: c.ts + 0.6 }));
    impact(c.dim, c.cam, c.F.B, 'shade', 120, c.ts + 0.3);
  },
  // Solarion: a sun rises behind the user and its corona blasts the foe.
  async dawn_roar(c) {
    const sun = add(at(c.F.A, c.F, -1.5, 0, 3 + c.us * 1.5), { x: 0, y: 0, z: 0 });
    c.cam.shot(at(c.F.A, c.F, 4 + c.us, -2.5, 0.2), up(sun, -1), 0.6);
    for (let i = 0; i < 5; i++) {
      particle(c.dim, 'dbmon:flash', sun, vars({ size: 1.6 + i * 0.4 }, '#ffd27a', 0.8));
      particle(c.dim, 'dbmon:flare', sun, vars({ size: 1.5 + i * 0.3 }, '#ff8a2a'));
      particle(c.dim, 'dbmon:charge_lumen', sun, vars({ size: 1.4 }));
      await sleep(4);
    }
    play(c.u, 'roar');
    cry(c.u, 0.9);
    c.cam.shot(at(c.F.B, c.F, -3 - c.ts, 2.2 + c.ts, 0.5), c.F.B, 0.35);
    c.cam.shake(0.2, 1);
    await beam(c.dim, sun, c.F.B, 'lumen', 14, 1.6);
    particle(c.dim, 'dbmon:pillar_flame', c.t.location, vars({ size: c.ts + 0.6 }));
    c.cam.fade('#fff4c8', 0.04, 0.06, 0.35);
    impact(c.dim, c.cam, c.F.B, 'lumen', 120, c.ts + 0.5);
  },
  // Sepulcrown: a choir of spirit lanterns circles the foe and bursts one after another.
  async lantern_requiem(c) {
    play(c.u, 'special');
    c.cam.shot(at(c.F.B, c.F, -3.5 - c.ts, 3 + c.ts, 1.4), c.F.B, 0.5);
    const R = 1.2 + c.ts;
    const L: Vector3[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      L.push(add(c.F.B, { x: Math.cos(a) * R, y: 0.4 + Math.sin(i * 1.7) * 0.3, z: Math.sin(a) * R }));
    }
    for (let k = 0; k < 4; k++) {
      for (const p of L) particle(c.dim, 'dbmon:orb', p, colorVars(k % 2 ? '#b0f4ea' : '#c9a6ff', 0.45));
      particle(c.dim, 'dbmon:note', c.F.B, colorVars('#d4b3ff', 1));
      await sleep(4);
    }
    for (const p of L) {
      particle(c.dim, 'dbmon:flash', p, vars({ size: 0.9 }, '#c9a6ff', 0.9));
      particle(c.dim, 'dbmon:burst_spirit', p);
      sound(c.dim, 'dbmon.sfx.hit', p, 0.6, 1.4);
      c.cam.shake(0.07, 0.12);
      await sleep(2);
    }
    impact(c.dim, c.cam, c.F.B, 'spirit', 120, c.ts + 0.4);
  },
  // Hercoleon: hooks the foe on its horn, hurls it skyward and cuts it down on the way back.
  async horn_guillotine(c) {
    await chargeUp(c, 6);
    play(c.u, 'attack');
    await glide(c.u, front(c), 3, c.F.B);
    const tHome = c.t.location;
    c.cam.shot(at(c.F.B, c.F, -3 - c.ts, 2.5 + c.ts, 0.2), up(c.F.B, 2.5), 0.3);
    particle(c.dim, 'dbmon:hit_big', c.F.B);
    await glide(c.t, up(tHome, 3.5), 5);
    await sleep(3);
    particle(c.dim, 'dbmon:crescent', centerOf(c.t), vars({ size: c.ts + 1 }, '#ffd84a'));
    particle(c.dim, 'dbmon:crescent', centerOf(c.t), vars({ size: c.ts + 1.2 }, '#ffffff'));
    await glide(c.t, tHome, 3);
    particle(c.dim, 'dbmon:dust_ring', up(tHome, 0.1), vars({ size: c.ts + 1 }));
    impact(c.dim, c.cam, centerOf(c.t), 'swarm', 125, c.ts + 0.4);
  },
  // Dracolossus: calls down a comet storm from the stratosphere.
  async comet_cataclysm(c) {
    play(c.u, 'roar');
    cry(c.u, 0.85);
    c.cam.shot(at(c.F.A, c.F, 3 + c.us, -3 - c.us, 0.2), up(c.F.A, 8), 0.6);
    particle(c.dim, 'dbmon:beam_wyrm', up(c.F.A, 6), dirVars(c.F.A, up(c.F.A, 12), { size: 1.2 }));
    particle(c.dim, 'dbmon:beamcore_wyrm', up(c.F.A, 6), dirVars(c.F.A, up(c.F.A, 12), { size: 1.2 }));
    await sleep(10);
    c.cam.shot(at(c.F.B, c.F, -5 - c.ts, 4 + c.ts, 1.5), up(c.F.B, 2), 0.5);
    for (let k = 0; k < 4; k++) {
      const land = add(c.t.location, { x: (Math.random() - 0.5) * (1 + c.ts), y: 0.3, z: (Math.random() - 0.5) * (1 + c.ts) });
      const start = add(land, { x: 6 * c.F.side.x - 3 * c.F.fwd.x, y: 14, z: 6 * c.F.side.z - 3 * c.F.fwd.z });
      for (let i = 1; i <= 6; i++) { particle(c.dim, 'dbmon:meteor_trail', lerp3(start, land, i / 6), vars({ size: 1.2 })); await sleep(1); }
      particle(c.dim, 'dbmon:impact_wyrm', land, vars({ size: 1.2 }));
      particle(c.dim, 'dbmon:pillar_flame', land, vars({ size: 0.6 }));
      particle(c.dim, 'dbmon:scorch', up(land, -0.25), vars({ size: 1.4 }));
      c.cam.shake(0.18, 0.3);
    }
    c.cam.fade('#ffe8a0', 0.05, 0.1, 0.4);
    impact(c.dim, c.cam, c.F.B, 'wyrm', 140, c.ts + 0.6);
  },
  // Calderam: horns blazing, it rams through like a lava flow and the ground erupts.
  async magma_ram(c) {
    await chargeUp(c, 10);
    c.cam.shot(at(c.F.A, c.F, -2.5, 1.4, 0.4), c.F.B, 0.3);
    particle(c.dim, 'dbmon:stream_flame', centerOf(c.u), dirVars(c.F.B, c.F.A));
    play(c.u, 'attack');
    const n = 5;
    const start = c.u.location, end = front(c);
    for (let i = 1; i <= n; i++) {
      const p = lerp3(start, end, i / n);
      try { c.u.teleport(p, { facingLocation: c.F.B }); } catch { /* */ }
      particle(c.dim, 'dbmon:burst_flame', up(p, 0.3));
      particle(c.dim, 'dbmon:scorch', up(p, 0.05), vars({ size: 0.9 }));
      await sleep(1);
    }
    c.cam.shot(at(c.F.B, c.F, -2.2 - c.ts, -2 - c.ts, 0.4), c.F.B, 0.2);
    particle(c.dim, 'dbmon:pillar_flame', c.t.location, vars({ size: c.ts + 1.2 }));
    impact(c.dim, c.cam, c.F.B, 'flame', 130, c.ts + 0.5);
  },
  // Narvaliant: hurls a spear of pressurised sea water that falls from the sky.
  async tidal_lance(c) {
    await chargeUp(c, 8);
    const sky = up(c.F.B, 9);
    c.cam.shot(at(c.F.B, c.F, -3.5 - c.ts, 2.5 + c.ts, 0.2), up(c.F.B, 3), 0.45);
    particle(c.dim, 'dbmon:vortex_aqua', up(c.F.B, 5), vars({ size: 1.2 }));
    await sleep(8);
    await beam(c.dim, sky, c.F.B, 'aqua', 8, 1.3);
    particle(c.dim, 'dbmon:pillar_aqua', c.t.location, vars({ size: c.ts + 1.4 }));
    particle(c.dim, 'dbmon:shockwave', up(c.t.location, 0.2), vars({ size: c.ts + 0.8 }, '#5ab8ff'));
    impact(c.dim, c.cam, c.F.B, 'aqua', 125, c.ts + 0.5);
  },
  // Antlarbor: a crown of ancient vines bursts from the ground around the foe.
  async verdant_crown(c) {
    play(c.u, 'roar');
    c.cam.shot(at(c.F.B, c.F, 0, 5 + c.ts, 3), c.F.B, 0.5);
    const R = 1 + c.ts;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      particle(c.dim, 'dbmon:pillar_leaf', add(c.t.location, { x: Math.cos(a) * R, y: 0, z: Math.sin(a) * R }), vars({ size: 0.4 }));
      await sleep(1);
    }
    await sleep(5);
    particle(c.dim, 'dbmon:vortex_leaf', c.t.location, vars({ size: R * 0.7 }));
    particle(c.dim, 'dbmon:rise_leaf', c.t.location, sizeVars(R));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const p = add(c.t.location, { x: Math.cos(a) * R, y: 1.2, z: Math.sin(a) * R });
      particle(c.dim, 'dbmon:stream_leaf', p, dirVars(p, c.F.B));
    }
    await sleep(6);
    impact(c.dim, c.cam, c.F.B, 'leaf', 120, c.ts + 0.4);
  },
  // Fulminyx: plasma claws and a lightning-step rush that ends in a thunderclap.
  async plasma_fang_rush(c) {
    c.cam.fade('#ffffff', 0.03, 0.02, 0.2);
    particle(c.dim, 'dbmon:vortex_volt', c.u.location, vars({ size: c.us + 0.2 }));
    play(c.u, 'roar');
    await sleep(4);
    const R = radiusOf(c.t) + radiusOf(c.u) + 0.5;
    c.cam.shot(at(c.F.B, c.F, -3 - c.ts, 3 + c.ts, 0.9), c.F.B, 0.3);
    let prev = centerOf(c.u);
    for (let k = 0; k < 4; k++) {
      const a = Math.PI + k * 1.7;
      const p = add(c.t.location, { x: Math.cos(a) * R, y: 0, z: Math.sin(a) * R });
      try { c.u.teleport(p, { facingLocation: c.F.B }); } catch { /* */ }
      void beam(c.dim, prev, up(p, 0.6), 'volt', 2, 0.6);
      prev = up(p, 0.6);
      play(c.u, 'attack');
      particle(c.dim, 'dbmon:fangs', c.F.B, vars({ size: c.ts + 0.4 }, '#5ff0ff'));
      particle(c.dim, 'dbmon:status_par', c.F.B, sizeVars(c.ts));
      c.cam.shake(0.1, 0.12);
      await sleep(3);
    }
    void beam(c.dim, up(c.F.B, 8), c.F.B, 'volt', 6, 1.2);
    c.cam.fade('#ffffff', 0.03, 0.05, 0.25);
    impact(c.dim, c.cam, c.F.B, 'volt', 130, c.ts + 0.5);
  },
  // Voidmind: the arena warps; a psychic storm of void orbs collapses onto the foe.
  async void_psystorm(c) {
    c.cam.fade('#1a0028', 0.2, 0.3, 0.5);
    play(c.u, 'special');
    c.cam.shot(at(c.F.A, c.F, 2.5 + c.us, -1.5, 1.2), up(c.F.A, 0.6), 0.5);
    for (let i = 0; i < 4; i++) {
      particle(c.dim, 'dbmon:vortex_spirit', c.u.location, vars({ size: c.us + i * 0.3 }));
      particle(c.dim, 'dbmon:charge_shade', centerOf(c.u), vars({ size: c.us + 0.4 }));
      await sleep(4);
    }
    c.cam.shot(at(c.F.B, c.F, -4 - c.ts, 3 + c.ts, 1.6), c.F.B, 0.45);
    const R = 2 + c.ts;
    for (let k = 0; k < 8; k++) {
      const a = k * 0.785;
      const p = add(c.F.B, { x: Math.cos(a) * R, y: 1 + Math.sin(k) * 0.8, z: Math.sin(a) * R });
      particle(c.dim, 'dbmon:orb', p, colorVars(k % 2 ? '#ff3b5c' : '#b06bff', 0.6));
      particle(c.dim, 'dbmon:stream_spirit', p, dirVars(p, c.F.B));
      await sleep(2);
    }
    c.cam.shake(0.3, 0.8);
    await beam(c.dim, centerOf(c.u), c.F.B, 'spirit', 10, 1.4);
    c.cam.fade('#ff3b5c', 0.03, 0.05, 0.3);
    impact(c.dim, c.cam, c.F.B, 'spirit', 140, c.ts + 0.6);
  },
  // Elderoot: plants its antlers; roots erupt in a closing spiral, a tree of light grows through the foe and the
  // stolen strength flows back to it.
  async rootsong_requiem(c) {
    await chargeUp(c, 14);
    c.cam.shot(at(c.F.B, c.F, -3 - c.ts * 1.5, 3.5 + c.ts, 1.6 + c.ts), c.F.B, 0.6);
    play(c.u, 'special');
    cry(c.u, 0.7);
    const R0 = 3 + c.ts;
    for (let i = 0; i < 16; i++) {
      const a = i * 0.9, r = R0 * (1 - i / 18);
      const p = add(c.t.location, { x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r });
      particle(c.dim, 'dbmon:pillar_leaf', p, vars({ size: 0.45 + i * 0.02 }));
      particle(c.dim, 'dbmon:dust_ring', up(p, 0.05), vars({ size: 0.5 }));
      if (i % 4 === 0) c.cam.shake(0.08, 0.2);
      await sleep(2);
    }
    particle(c.dim, 'dbmon:vortex_leaf', c.t.location, vars({ size: c.ts + 0.8 }));
    c.cam.shot(at(c.F.B, c.F, -1.5 - c.ts, -2.5 - c.ts, -0.3), up(c.F.B, 2.5 + c.ts), 0.4);
    for (let k = 0; k < 5; k++) {
      particle(c.dim, 'dbmon:rise_leaf', up(c.t.location, k * 0.8), vars({ size: c.ts + 0.6 }));
      particle(c.dim, 'dbmon:dream_rise', up(c.t.location, k * 0.6), colorVars('#c8ffd8', c.ts + 1));
      await sleep(3);
    }
    particle(c.dim, 'dbmon:flare', up(c.F.B, 1.5 + c.ts), vars({ size: c.ts * 2 + 1 }, '#d8ffc8'));
    c.cam.fade('#eaffd8', 0.05, 0.1, 0.4);
    impact(c.dim, c.cam, c.F.B, 'leaf', 150, c.ts + 0.6);
    for (let i = 0; i < 3; i++) void beam(c.dim, add(c.F.B, mul(c.F.side, (i - 1) * 0.6)), centerOf(c.u), 'leaf', 6, 0.5);
    particle(c.dim, 'dbmon:heal', centerOf(c.u), sizeVars(c.us));
  },
  // Somnara: rises on moonlit wings, aurora curtains ripple down over the foe and a lullaby pulls it under.
  async lullaby_aurora(c) {
    c.cam.shot(at(c.F.A, c.F, 2 + c.us, -1.5 - c.us, 0.4), up(c.F.A, 1.2), 0.5);
    play(c.u, 'special');
    cry(c.u, 1.4);
    await glide(c.u, up(c.u.location, 2.2 + c.us), 8, c.F.B);
    particle(c.dim, 'dbmon:flare', centerOf(c.u), vars({ size: c.us * 1.8 }, '#ffd0f4'));
    for (let i = 0; i < 3; i++) { particle(c.dim, 'dbmon:note', up(centerOf(c.u), 0.4), sizeVars(c.us)); await sleep(3); }
    c.cam.shot(at(c.F.B, c.F, -4 - c.ts * 1.4, 2 + c.ts, 2.8 + c.ts), up(c.F.B, 1.5), 0.7);
    const cols = ['#7af0ff', '#b48cff', '#ffc8f0', '#a8ffcf'];
    for (let k = 0; k < 8; k++) {
      for (let j = -2; j <= 2; j++) {
        const p = add(c.F.B, add(mul(c.F.side, j * (0.6 + c.ts * 0.3)), { x: 0, y: 4 - k * 0.45, z: 0 }));
        particle(c.dim, 'dbmon:dream_rise', p, colorVars(cols[(k + j + 4) % 4], 0.8 + c.ts * 0.4));
      }
      await sleep(2);
    }
    particle(c.dim, 'dbmon:sleep_z', up(c.F.B, 0.6 + c.ts * 0.5), sizeVars(c.ts + 0.5));
    particle(c.dim, 'dbmon:shockwave', up(c.t.location, 0.1), vars({ size: c.ts + 1.5 }, '#ffc8f0'));
    c.cam.fade('#2a1850', 0.05, 0.15, 0.5);
    impact(c.dim, c.cam, c.F.B, 'lumen', 130, c.ts + 0.5);
  },
  // Psylith: lifts its hand, the three heartstones swell into boulders orbiting overhead, their gold cracks
  // blaze, and it drops them one by one onto the foe; the last one splits the ground open.
  async heartstone_cataclysm(c) {
    c.cam.fade('#140a24', 0.15, 0.2, 0.5);
    play(c.u, 'special');
    cry(c.u, 0.85);
    const over = up(c.u.location, 2.4 + c.us * 1.4);
    c.cam.shot(at(c.F.A, c.F, 2.2 + c.us * 1.2, -2 - c.us, -0.2), up(c.F.A, 2 + c.us), 0.5);
    for (let t = 0; t < 24; t += 2) {
      const r = 0.6 + t * 0.05 + c.us * 0.3;
      for (let k = 0; k < 3; k++) {
        const a = t * 0.4 + (k * Math.PI * 2) / 3;
        const p = add(over, { x: Math.cos(a) * r, y: Math.sin(t * 0.3 + k) * 0.25, z: Math.sin(a) * r });
        particle(c.dim, 'dbmon:orb', p, colorVars('#2b2340', 0.5 + t * 0.03));
        if (t % 4 === 0) particle(c.dim, 'dbmon:orb', p, colorVars('#f5c034', 0.2 + t * 0.012));
      }
      if (t % 6 === 0) { particle(c.dim, 'dbmon:charge_spirit', centerOf(c.u), vars({ size: c.us + 0.4 })); c.cam.shake(0.06, 0.2); }
      await sleep(2);
    }
    // the cracks blaze gold
    setTint(c.u, TINT.flash);
    particle(c.dim, 'dbmon:flare', over, vars({ size: c.us * 2 + 1 }, '#f5c034'));
    particle(c.dim, 'dbmon:ring', up(c.u.location, 0.08), colorVars('#b48cff', c.us + 1.6));
    sound(c.dim, 'beacon.activate', c.u.location, 1, 0.7);
    await sleep(6);
    setTint(c.u, TINT.none);
    // three boulders fall on the foe
    c.cam.shot(at(c.F.B, c.F, -5 - c.ts * 1.2, 3.5 + c.ts, 2 + c.ts), up(c.F.B, 1.5), 0.5);
    for (let k = 0; k < 3; k++) {
      const land = add(c.t.location, { x: c.F.side.x * (k - 1) * (0.5 + c.ts * 0.3), y: 0.3, z: c.F.side.z * (k - 1) * (0.5 + c.ts * 0.3) });
      const start = add(over, { x: 0, y: 3 + k, z: 0 });
      for (let i = 1; i <= 6; i++) {
        const p = lerp3(start, land, i / 6);
        particle(c.dim, 'dbmon:orb', p, colorVars('#2b2340', 1.1));
        particle(c.dim, 'dbmon:meteor_trail', p, vars({ size: 0.9 }));
        await sleep(1);
      }
      particle(c.dim, 'dbmon:impact_terra', land, vars({ size: c.ts + 0.6 }));
      particle(c.dim, 'dbmon:flare', up(land, 0.4), vars({ size: c.ts + 0.8 }, '#f5c034'));
      particle(c.dim, 'dbmon:dust_ring', up(land, -0.2), vars({ size: c.ts + 1 }));
      sound(c.dim, 'random.explode', land, 0.5, 1.2 - k * 0.15);
      c.cam.shake(0.2 + k * 0.08, 0.35);
      await sleep(3);
    }
    // the ground splits
    c.cam.shot(at(c.F.B, c.F, -2.5 - c.ts, 1.2 + c.ts * 0.5, 0.6), up(c.F.B, 0.6), 0.2, EasingType.OutCubic);
    particle(c.dim, 'dbmon:pillar_terra', c.t.location, vars({ size: c.ts + 1.2 }));
    particle(c.dim, 'dbmon:pillar_spirit', c.t.location, vars({ size: c.ts + 0.8 }));
    particle(c.dim, 'dbmon:shockwave', up(c.t.location, 0.1), vars({ size: c.ts + 3 }, '#b48cff'));
    particle(c.dim, 'dbmon:scorch', up(c.t.location, 0.05), vars({ size: c.ts + 2 }));
    c.cam.fade('#f5c034', 0.04, 0.08, 0.4);
    impact(c.dim, c.cam, c.F.B, 'terra', 150, c.ts + 0.7);
  },
};

/** True when a cinematic exists for this key. */
export const hasCine = (key: string | undefined) => !!key && !!SEQ[key];

/** Plays a signature-move cinematic. Resolves at the moment of impact; the user then returns home. */
export async function playCine(key: string, dim: Dimension, user: Entity, target: Entity, type: string, name: string, opts: { player?: Player; cam?: boolean; power?: number }) {
  const fn = SEQ[key];
  if (!fn || !isValid(user) || !isValid(target)) return;
  const c: C = {
    dim, cam: new Cam(opts.player, opts.cam !== false), p: opts.player, u: user, t: target, type, col: typeColor(type),
    F: frame(user, target), home: user.location, us: sizeOf(user), ts: sizeOf(target), power: opts.power ?? 120,
  };
  sound(dim, 'dbmon.sfx.signature', user.location, 1, 1);
  void title(c, name, '§6✦ Signature Move ✦');
  try { await fn(c); } catch { /* entity vanished mid-sequence */ }
  await sleep(4);
  hide(user, false);
  if (isValid(user)) void glide(user, c.home, 6, centerOf(target));
}
