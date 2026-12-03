// Griffin: a tameable, saddleable flying mount. Riders steer with their view direction:
// W to fly where you look, hold JUMP to climb (or take off from the ground), release to glide down.
// Wild griffins soar in lazy circles and dive at prey.
import { system, world, InputButton, ButtonState } from '@minecraft/server';
import {
  register, v, ready, cool, busy, lock, anim, particle, sound, repeat, target, leapTo, addEffect, report, rand,
  isPlayer,
} from '../core.js';

const ID = 'mythic:griffin';
const GRAV = 0.08;
/** @type {Map<string, {rider: string, airborne: boolean}>} */
const ridden = new Map();

function riderOf(e) {
  try {
    const r = e.getComponent('minecraft:rideable')?.getRiders() ?? [];
    return r.find((x) => isPlayer(x));
  } catch { return undefined; }
}

function isTamed(e) {
  try { return !!e.getComponent('minecraft:tameable')?.isTamed; } catch { return false; }
}

/** Ease the entity's velocity toward `want` (non-player entities only). */
function steer(e, want, k = 0.3) {
  const cur = e.getVelocity();
  e.applyImpulse({ x: (want.x - cur.x) * k, y: (want.y - cur.y) * k + GRAV, z: (want.z - cur.z) * k });
}

register(ID, {
  every: 4,
  regen: 1,
  think(e, st) {
    const rider = riderOf(e);
    if (rider) {
      if (!ridden.has(e.id)) ridden.set(e.id, { rider: rider.id, airborne: false });
      return;
    }
    if (isTamed(e) || busy(st)) return;
    const t = target(e, st, 24, false);
    if (t) {
      if (!st.flags.screeched) {
        st.flags.screeched = true;
        anim(e, 'screech');
        sound(e.dimension, 'mob.phantom.swoop', e.location, 1.5, 0.6);
      }
      const d = v.dist(t.location, e.location);
      if (d > 5 && d < 16 && ready(st, 'dive')) {
        cool(st, 'dive', 120);
        lock(st, 20);
        leapTo(e, t.location, 0.9, 1.3);
        sound(e.dimension, 'mob.phantom.swoop', e.location, 1.5, 0.8);
      }
      return;
    }
    st.flags.screeched = false;
    if (e.isOnGround && ready(st, 'soar') && Math.random() < 0.08) soar(e, st);
  },
});

function soar(e, st) {
  cool(st, 'soar', Math.round(rand(900, 1800)));
  lock(st, 200);
  const base = e.location.y;
  const center = e.location;
  let a = rand(0, Math.PI * 2);
  const radius = rand(6, 11);
  sound(e.dimension, 'mob.enderdragon.flap', e.location, 0.8, 1.4);
  repeat(e, 190, (n) => {
    if (riderOf(e) || st.target) return false;
    a += 0.045;
    const goal = { x: center.x + Math.cos(a) * radius, y: base + (n < 150 ? 14 : 0), z: center.z + Math.sin(a) * radius };
    const d = v.sub(goal, e.location);
    const h = Math.hypot(d.x, d.z) || 1;
    steer(e, { x: (d.x / h) * 0.42, y: Math.max(-0.25, Math.min(0.3, d.y * 0.06)), z: (d.z / h) * 0.42 }, 0.15);
    if (n > 150 && e.isOnGround) return false;
    return true;
  }, () => { st.busyUntil = 0; });
}

// ---------------------------------------------------------- rider flight ---
system.runInterval(() => {
  for (const [id, info] of ridden) {
    const e = world.getEntity(id);
    if (!e || !e.isValid) { ridden.delete(id); continue; }
    try {
      const p = riderOf(e);
      if (!p) {
        // rider bailed out mid-air: let them float down safely
        if (info.airborne) {
          const last = world.getEntity(info.rider);
          if (last && last.isValid) addEffect(last, 'slow_falling', 120, 0, false);
        }
        ridden.delete(id);
        continue;
      }
      const player = /** @type {import('@minecraft/server').Player} */ (p);
      const input = player.inputInfo;
      const mv = input.getMovementVector();
      const jump = input.getButtonState(InputButton.Jump) === ButtonState.Pressed;
      const look = player.getViewDirection();
      if (e.isOnGround) {
        info.airborne = false;
        if (jump) {
          e.applyImpulse({ x: look.x * 0.3, y: 0.95, z: look.z * 0.3 });
          sound(e.dimension, 'mob.enderdragon.flap', e.location, 1, 1.3);
          info.airborne = true;
        }
        continue;
      }
      info.airborne = true;
      e.setRotation({ x: 0, y: player.getRotation().y });
      const fwd = mv.y;
      let want;
      if (fwd > 0.1) {
        const speed = 0.75 * fwd;
        want = { x: look.x * speed, y: look.y * speed * 0.9, z: look.z * speed };
      } else {
        const flat = v.norm(v.flat(look));
        want = { x: flat.x * (fwd < -0.1 ? -0.12 : 0.12), y: -0.14, z: flat.z * (fwd < -0.1 ? -0.12 : 0.12) };
      }
      if (jump) want.y = Math.max(want.y, 0) + 0.42;
      steer(e, want, 0.28);
      if (system.currentTick % 14 === 0) sound(e.dimension, 'mob.enderdragon.flap', e.location, 0.6, 1.5);
      if (system.currentTick % 6 === 0) particle(e.dimension, 'minecraft:basic_smoke_particle', e.location);
    } catch (err) { report(err); ridden.delete(id); }
  }
}, 1);

