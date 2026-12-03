// Minotaur: bull charge (wall impacts stun it), ground slam, horn cleave, enrage below 50% HP.
import {
  register, T, v, forward, dirTo, face, ready, cool, busy, lock, freeze, setSpeed, anim, particle, ring, sound,
  shake, actionbar, say, after, repeat, victims, hurt, knock, blast, addEffect, hp, bossTarget, EntityDamageCause,
} from '../core.js';

const ID = 'mythic:minotaur';

register(ID, {
  every: 4,
  regen: 2,
  init(e, st) {
    st.enraged = !!e.getDynamicProperty('mythic:enraged');
    if (st.enraged) setSpeed(e, st, 1.3);
  },
  onSpawn(e) {
    roarIntro(e);
  },
  think(e, st) {
    if (st.enraged && ready(st, 'fx')) {
      cool(st, 'fx', 12);
      particle(e.dimension, 'minecraft:basic_smoke_particle', v.up(e.location, 2.6));
    }
    const t = bossTarget(e, st, 32);
    if (!t || busy(st)) return;
    if (!st.enraged && hp(e) < 0.5) return enrage(e, st);
    const d = v.dist(t.location, e.location);
    const dy = Math.abs(t.location.y - e.location.y);
    const k = st.enraged ? 0.7 : 1;
    if (d < 4.6 && ready(st, 'cleave')) cleave(e, st, k);
    else if (d < 6.5 && ready(st, 'slam')) slam(e, st, k);
    else if (d > 7 && d < 26 && dy < 3 && ready(st, 'charge')) charge(e, st, t, k);
  },
  onHurt(e, st, ev) {
    // a stunned Minotaur (after ramming a wall) takes 50% bonus damage
    if (st.vulnerableUntil > T.now && ev.damageSource.cause !== EntityDamageCause.override) {
      const src = ev.damageSource.damagingEntity;
      try {
        e.applyDamage(Math.ceil(ev.damage * 0.5), { cause: EntityDamageCause.override, damagingEntity: src });
      } catch { /* */ }
      particle(e.dimension, 'minecraft:critical_hit_emitter', v.up(e.location, 2));
    }
  },
  onDie(e, st) {
    say(e.dimension, st.loc, 48, '§6The Minotaur falls. The labyrinth is silent once more.');
  },
});

function roarIntro(e) {
  const players = e.dimension.getPlayers({ location: e.location, maxDistance: 24 });
  if (!players.length) return;
  anim(e, 'roar');
  sound(e.dimension, 'mob.ravager.roar', e.location, 2, 0.7);
  shake(e.dimension, e.location, 20, 0.3, 1.0);
}

function cleave(e, st, k) {
  cool(st, 'cleave', Math.round(90 * k));
  lock(st, 24);
  freeze(e, st, 22);
  anim(e, 'cleave');
  after(e, 11, () => {
    const fwd = forward(e);
    for (let i = -3; i <= 3; i++) {
      const a = Math.atan2(fwd.z, fwd.x) + i * 0.32;
      particle(e.dimension, 'minecraft:critical_hit_emitter',
        { x: e.location.x + Math.cos(a) * 3, y: e.location.y + 1.4, z: e.location.z + Math.sin(a) * 3 });
    }
    sound(e.dimension, 'game.player.attack.strong', e.location, 1.2, 0.6);
    blast(e, v.add(e.location, v.mul(fwd, 1.4)), 4.6, st.enraged ? 15 : 12,
      { cone: 0.2, knock: 1.1, up: 0.35, from: e.location });
  });
}

function slam(e, st, k) {
  cool(st, 'slam', Math.round(160 * k));
  lock(st, 30);
  freeze(e, st, 28);
  anim(e, 'slam');
  sound(e.dimension, 'mob.ravager.roar', e.location, 1.3, 0.9);
  after(e, 15, () => {
    const c = v.add(e.location, v.mul(forward(e), 1.5));
    sound(e.dimension, 'random.explode', c, 1, 0.6);
    shake(e.dimension, c, 18, 0.55, 0.7);
    particle(e.dimension, 'minecraft:huge_explosion_emitter', c);
    ring(e.dimension, 'minecraft:large_explosion', c, 2.5, 8);
    after(e, 3, () => ring(e.dimension, 'minecraft:large_explosion', c, 5, 14));
    blast(e, c, 6.5, st.enraged ? 17 : 13, { falloff: true, knock: 1.2, up: 0.7, effects: [['slowness', 60, 1]] });
  });
}

function charge(e, st, t, k) {
  cool(st, 'charge', Math.round(200 * k));
  lock(st, 70);
  face(e, t.location);
  freeze(e, st, 70);
  anim(e, 'charge_windup');
  sound(e.dimension, 'mob.ravager.roar', e.location, 1.6, 0.75);
  actionbar(e.dimension, e.location, 28, '§cThe Minotaur lowers its horns and paws the ground...');
  repeat(e, 18, (n) => {
    face(e, t.isValid ? t.location : v.add(e.location, forward(e)));
    if (n % 3 === 0) particle(e.dimension, 'minecraft:large_explosion', v.add(e.location, v.mul(forward(e), -1.2)));
  }, () => {
    let dir = t.isValid ? dirTo(e.location, t.location) : forward(e);
    anim(e, 'charge');
    sound(e.dimension, 'mob.ravager.step', e.location, 1.5, 0.6);
    const hit = new Set();
    let last = e.location;
    let slow = 0;
    let crashed = false;
    repeat(e, 42, (n) => {
      if (t.isValid) {
        const want = dirTo(e.location, t.location);
        dir = v.norm({ x: dir.x * 0.92 + want.x * 0.08, y: 0, z: dir.z * 0.92 + want.z * 0.08 });
      }
      face(e, v.add(e.location, dir));
      const vel = e.getVelocity();
      const speed = st.enraged ? 0.85 : 0.72;
      e.applyImpulse({ x: dir.x * speed - vel.x, y: 0, z: dir.z * speed - vel.z });
      if (n % 2 === 0) particle(e.dimension, 'minecraft:basic_smoke_particle', e.location);
      for (const o of victims(e, v.add(e.location, v.mul(dir, 1.3)), 2.0)) {
        if (hit.has(o.id)) continue;
        hit.add(o.id);
        hurt(e, o, st.enraged ? 21 : 16);
        knock(o, e.location, 2.6, 0.6);
        sound(e.dimension, 'mob.ravager.stun', o.location, 1, 1.2);
        shake(e.dimension, o.location, 6, 0.35, 0.4);
      }
      if (n > 5) {
        slow = v.dist(last, e.location) < 0.18 ? slow + 1 : 0;
        if (slow >= 2) { crashed = true; return false; }
      }
      last = e.location;
      return true;
    }, () => {
      if (crashed) {
        // rammed a wall: dazed and vulnerable
        anim(e, 'stunned');
        freeze(e, st, 60);
        lock(st, 60);
        st.vulnerableUntil = T.now + 60;
        sound(e.dimension, 'mob.ravager.stun', e.location, 2, 0.8);
        sound(e.dimension, 'random.anvil_land', e.location, 0.8, 0.5);
        shake(e.dimension, e.location, 14, 0.6, 0.6);
        ring(e.dimension, 'minecraft:large_explosion', v.add(e.location, v.mul(dir, 1.2)), 1.2, 6, 1.5);
        actionbar(e.dimension, e.location, 24, '§eThe Minotaur is stunned! Strike now!');
        after(e, 60, () => anim(e, 'animation.mythic.reset'));
      } else {
        anim(e, 'animation.mythic.reset');
        st.frozenUntil = T.now + 1;
        st.busyUntil = T.now + 4;
      }
    });
  });
}

function enrage(e, st) {
  st.enraged = true;
  e.setDynamicProperty('mythic:enraged', true);
  lock(st, 34);
  freeze(e, st, 32);
  anim(e, 'roar');
  sound(e.dimension, 'mob.ravager.roar', e.location, 2.5, 0.6);
  shake(e.dimension, e.location, 28, 0.5, 1.2);
  say(e.dimension, e.location, 40, '§4The Minotaur bellows in blind fury!');
  after(e, 10, () => {
    blast(e, e.location, 6, 4, { knock: 1.8, up: 0.45 });
    ring(e.dimension, 'minecraft:large_explosion', e.location, 3, 12);
    addEffect(e, 'resistance', 20 * 60 * 20, 0, false);
    addEffect(e, 'strength', 20 * 60 * 20, 0, false);
    setSpeed(e, st, 1.3);
    st.cd = {};
  });
}
