// Cyclops: lobs boulders with a ballistic lead on moving targets, a shockwave stomp you can jump
// over, an enraged roar, and a weak point - projectiles that hit its eye stun it.
import { world } from '@minecraft/server';
import {
  register, T, v, forward, face, ready, cool, busy, lock, freeze, setSpeed, anim, particle, ring, sound,
  shake, actionbar, say, after, victims, hurt, knock, blast, addEffect, hp, bossTarget, nearbyPlayers,
  isProtected, stateOf, EntityDamageCause,
} from '../core.js';

const ID = 'mythic:cyclops';
const GRAVITY = 0.06; // matches the boulder projectile's "gravity"

register(ID, {
  every: 4,
  regen: 2,
  init(e, st) {
    st.enraged = !!e.getDynamicProperty('mythic:enraged');
    if (st.enraged) setSpeed(e, st, 1.25);
  },
  onSpawn(e) {
    if (nearbyPlayers(e.dimension, e.location, 28).length) {
      anim(e, 'roar');
      sound(e.dimension, 'mob.polarbear.warning', e.location, 2, 0.4);
    }
  },
  think(e, st) {
    const t = bossTarget(e, st, 36);
    if (!t || busy(st)) return;
    if (!st.enraged && hp(e) < 0.5) return roar(e, st);
    const d = v.dist(t.location, e.location);
    if (d < 5 && ready(st, 'stomp')) stomp(e, st);
    else if (d > 6 && d < 32 && ready(st, 'throw')) throwBoulder(e, st, t);
  },
  onDie(e, st) {
    say(e.dimension, st.loc, 48, '§7The Cyclops topples like a felled mountain.');
    shake(e.dimension, st.loc, 24, 0.5, 1.0);
  },
});

function throwBoulder(e, st, t) {
  cool(st, 'throw', st.enraged ? 75 : 110);
  lock(st, 30);
  freeze(e, st, 28);
  face(e, t.location);
  anim(e, 'throw');
  sound(e.dimension, 'mob.irongolem.throw', e.location, 1.5, 0.5);
  after(e, 17, () => {
    if (!t.isValid) return;
    const fwd = forward(e);
    const from = v.add(v.up(e.location, 4.2), v.mul(fwd, 1.0));
    const dist = v.hdist(t.location, from);
    const T_ = Math.max(10, Math.min(40, Math.round(dist * 1.15)));
    // lead the target by its current velocity
    let aim = t.location;
    try {
      const tv = t.getVelocity();
      aim = { x: aim.x + tv.x * T_ * 0.8, y: aim.y, z: aim.z + tv.z * T_ * 0.8 };
    } catch { /* */ }
    const vel = {
      x: (aim.x - from.x) / T_,
      y: (aim.y + 0.5 - from.y + (GRAVITY * T_ * (T_ + 1)) / 2) / T_,
      z: (aim.z - from.z) / T_,
    };
    try {
      const b = e.dimension.spawnEntity('mythic:boulder', from);
      const proj = b.getComponent('minecraft:projectile');
      if (proj) {
        proj.owner = e;
        proj.shoot(vel);
      }
    } catch { /* */ }
  });
}

function impact(dim, loc, owner) {
  particle(dim, 'minecraft:huge_explosion_emitter', loc);
  ring(dim, 'minecraft:falling_dust_gravel_particle', loc, 1.5, 10, 0.5);
  sound(dim, 'random.explode', loc, 1.2, 0.7);
  sound(dim, 'dig.stone', loc, 1.5, 0.5);
  shake(dim, loc, 14, 0.45, 0.5);
  if (owner && owner.isValid) {
    blast(owner, loc, 3.8, 9, { falloff: true, knock: 1.1, up: 0.5 });
  } else {
    try {
      for (const o of dim.getEntities({ location: loc, maxDistance: 3.8, excludeFamilies: ['inanimate', 'mythic_projectile'] })) {
        if (o.typeId === ID || isProtected(o)) continue;
        o.applyDamage(7, { cause: EntityDamageCause.fallingBlock });
      }
    } catch { /* */ }
  }
}

function typeOf(ent) {
  try { return ent?.typeId; } catch { return undefined; }
}

world.afterEvents.projectileHitBlock.subscribe((ev) => {
  if (typeOf(ev.projectile) !== 'mythic:boulder') return;
  impact(ev.dimension, ev.location, ev.source);
});

world.afterEvents.projectileHitEntity.subscribe((ev) => {
  if (typeOf(ev.projectile) === 'mythic:boulder') {
    impact(ev.dimension, ev.location, ev.source);
    return;
  }
  // eye weak point: projectiles landing high on the Cyclops' face
  const hit = ev.getEntityHit()?.entity;
  if (!hit || hit.typeId !== ID || !hit.isValid) return;
  const st = stateOf(hit);
  const rel = ev.location.y - hit.location.y;
  if (rel < 2.85 || !ready(st, 'eyestun')) return;
  cool(st, 'eyestun', 300);
  freeze(hit, st, 60);
  st.busyUntil = T.now + 60;
  anim(hit, 'stunned');
  after(hit, 60, () => anim(hit, 'animation.mythic.reset'));
  try {
    hit.applyDamage(10, { cause: EntityDamageCause.override, damagingEntity: ev.source });
  } catch { /* */ }
  particle(ev.dimension, 'minecraft:critical_hit_emitter', ev.location);
  sound(ev.dimension, 'mob.irongolem.hit', hit.location, 1.5, 0.5);
  actionbar(ev.dimension, hit.location, 32, '§6Critical hit! The Cyclops is blinded!');
});

function stomp(e, st) {
  cool(st, 'stomp', st.enraged ? 100 : 140);
  lock(st, 26);
  freeze(e, st, 24);
  anim(e, 'stomp');
  after(e, 12, () => {
    const c = e.location;
    sound(e.dimension, 'random.explode', c, 1, 0.5);
    shake(e.dimension, c, 20, 0.6, 0.6);
    const hit = new Set();
    // the shockwave travels outward along the ground - jump to avoid it
    for (let i = 0; i < 5; i++) {
      const r = 1.5 + i * 1.5;
      after(e, i * 2, () => {
        ring(e.dimension, 'minecraft:large_explosion', c, r, Math.round(r * 4), 0.1);
        for (const o of victims(e, c, r + 0.8)) {
          if (hit.has(o.id) || !o.isOnGround) continue;
          hit.add(o.id);
          hurt(e, o, Math.round((st.enraged ? 14 : 11) * (1 - i * 0.12)));
          knock(o, c, 0.6, 0.85);
          addEffect(o, 'slowness', 50, 1);
        }
      });
    }
  });
}

function roar(e, st) {
  st.enraged = true;
  e.setDynamicProperty('mythic:enraged', true);
  lock(st, 36);
  freeze(e, st, 34);
  anim(e, 'roar');
  sound(e.dimension, 'mob.polarbear.warning', e.location, 2.5, 0.35);
  sound(e.dimension, 'mob.ravager.roar', e.location, 2, 0.5);
  shake(e.dimension, e.location, 28, 0.5, 1.4);
  say(e.dimension, e.location, 40, '§7The Cyclops roars, its single eye blazing with rage!');
  after(e, 12, () => {
    blast(e, e.location, 7, 4, { knock: 1.9, up: 0.5 });
    for (const p of nearbyPlayers(e.dimension, e.location, 14)) {
      addEffect(p, 'slowness', 60, 1);
      addEffect(p, 'nausea', 100, 0);
    }
    addEffect(e, 'strength', 20 * 60 * 20, 0, false);
    setSpeed(e, st, 1.25);
    st.cd = {};
  });
}
