// Unicorn: shy and swift. Wild ones blink away when badly hurt; provoked ones charge horn-first.
// A tamed unicorn radiates a healing aura for its owner and leaps high when ridden (press JUMP).
import { InputButton, ButtonState } from '@minecraft/server';
import {
  register, v, dirTo, face, ready, cool, busy, lock, freeze, setSpeed, anim, particle, ring, sound, after,
  repeat, hurt, knock, addEffect, heal, hp, target, nearbyPlayers, groundNear, isPlayer, rand, alive,
} from '../core.js';

const ID = 'mythic:unicorn';

function tame(e) {
  try { return e.getComponent('minecraft:tameable'); } catch { return undefined; }
}

function riderOf(e) {
  try { return (e.getComponent('minecraft:rideable')?.getRiders() ?? []).find((r) => isPlayer(r)); } catch { return undefined; }
}

register(ID, {
  every: 2,
  regen: 2,
  think(e, st) {
    const rider = riderOf(e);
    if (rider) return ridden(e, st, /** @type {import('@minecraft/server').Player} */ (rider));
    if (st.speedMul !== 1) setSpeed(e, st, 1);
    const tm = tame(e);
    if (tm?.isTamed && ready(st, 'aura')) {
      cool(st, 'aura', 80);
      const owner = tm.tamedToPlayer;
      for (const p of nearbyPlayers(e.dimension, e.location, 7)) {
        if (owner && p.id !== owner.id && !p.matches({ location: e.location, maxDistance: 5 })) continue;
        addEffect(p, 'regeneration', 90, 0, false);
        particle(e.dimension, 'minecraft:villager_happy', v.up(p.location, 1.2));
      }
    }
    if (busy(st)) return;
    const t = target(e, st, 24, false);
    if (!t) return;
    const d = v.dist(t.location, e.location);
    if (d > 3 && d < 14 && ready(st, 'charge')) charge(e, st, t);
  },
  onHurt(e, st) {
    const tm = tame(e);
    if (tm?.isTamed || hp(e) > 0.4 || !ready(st, 'blink')) return;
    blink(e, st);
  },
});

function ridden(e, st, p) {
  if (st.speedMul !== 1.3) setSpeed(e, st, 1.3);
  if (!e.isOnGround || !ready(st, 'leap')) return;
  if (p.inputInfo.getButtonState(InputButton.Jump) !== ButtonState.Pressed) return;
  cool(st, 'leap', 14);
  const look = v.norm(v.flat(p.getViewDirection()));
  try { e.applyImpulse({ x: look.x * 0.75, y: 0.78, z: look.z * 0.75 }); } catch { /* */ }
  ring(e.dimension, 'minecraft:villager_happy', e.location, 1, 8, 0.2);
  sound(e.dimension, 'mob.horse.jump', e.location, 1, 1.2);
}

function charge(e, st, t) {
  cool(st, 'charge', 140);
  lock(st, 30);
  freeze(e, st, 28);
  face(e, t.location);
  anim(e, 'charge');
  sound(e.dimension, 'mob.horse.angry', e.location, 1.5, 1.3);
  after(e, 6, () => {
    let hit = false;
    repeat(e, 18, () => {
      if (hit || !alive(t)) return false;
      const dir = dirTo(e.location, t.location);
      face(e, t.location);
      const cur = e.getVelocity();
      e.applyImpulse({ x: dir.x * 0.6 - cur.x, y: 0, z: dir.z * 0.6 - cur.z });
      particle(e.dimension, 'minecraft:villager_happy', v.up(e.location, 1.8));
      if (v.dist(e.location, t.location) < 2.2) {
        hit = true;
        hurt(e, t, 10);
        knock(t, e.location, 2.0, 0.5);
        sound(e.dimension, 'game.player.attack.strong', t.location, 1.2, 1.2);
        return false;
      }
      return true;
    }, () => { st.frozenUntil = 0; setSpeed(e, st, st.speedMul); });
  });
}

function blink(e, st) {
  cool(st, 'blink', 200);
  for (let i = 0; i < 6; i++) {
    const a = rand(0, Math.PI * 2);
    const r = rand(8, 13);
    const spot = groundNear(e.dimension, e.location.x + Math.cos(a) * r, Math.floor(e.location.y), e.location.z + Math.sin(a) * r);
    if (!spot) continue;
    ring(e.dimension, 'minecraft:villager_happy', e.location, 1.2, 10, 1);
    particle(e.dimension, 'minecraft:large_explosion', v.up(e.location, 1));
    sound(e.dimension, 'mob.endermen.portal', e.location, 1, 1.4);
    e.teleport(spot);
    ring(e.dimension, 'minecraft:villager_happy', spot, 1.2, 10, 1);
    heal(e, 6);
    return;
  }
}

