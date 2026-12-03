// Kraken: tentacle grab, boat capsizing, ink cloud escape, tentacle slam and a phase-two whirlpool.
import {
  register, T, v, forward, dirTo, face, ready, cool, busy, lock, freeze, setSpeed, anim, particle, ring, sound,
  shake, say, after, repeat, victims, hurt, pull, blast, addEffect, hp, target, nearbyPlayers, alive, rand,
} from '../core.js';

const ID = 'mythic:kraken';

register(ID, {
  every: 4,
  regen: 3,
  init(e, st) {
    st.phase2 = !!e.getDynamicProperty('mythic:phase2');
    if (st.phase2) setSpeed(e, st, 1.3);
  },
  onSpawn(e) {
    if (nearbyPlayers(e.dimension, e.location, 32).length) {
      anim(e, 'slam');
      sound(e.dimension, 'mob.elderguardian.curse', e.location, 1.5, 0.5);
    }
  },
  think(e, st) {
    if (ready(st, 'fx') && e.isInWater) {
      cool(st, 'fx', 10);
      particle(e.dimension, 'minecraft:bubble_column_up_particle', v.up(e.location, 1.5));
    }
    const t = target(e, st, 36, true);
    if (!t || busy(st)) return;
    if (!st.phase2 && hp(e) < 0.5) {
      st.phase2 = true;
      e.setDynamicProperty('mythic:phase2', true);
      setSpeed(e, st, 1.3);
      say(e.dimension, e.location, 48, '§3The Kraken rises in a frenzy - the sea itself begins to churn!');
      st.cd.whirlpool = 0;
      return ink(e, st, t);
    }
    const d = v.dist(t.location, e.location);
    const boat = ridingBoat(t);
    if (boat && d < 14 && ready(st, 'capsize')) capsize(e, st, boat);
    else if (d < 7 && ready(st, 'slam')) slam(e, st);
    else if (st.phase2 && d < 16 && ready(st, 'whirlpool')) whirlpool(e, st);
    else if (d < 18 && d > 3 && ready(st, 'grab')) grab(e, st, t);
    else if (ready(st, 'ink') && T.now - st.hurtTick < 60 && hp(e) < 0.75) ink(e, st, t);
  },
  onDie(e, st) {
    say(e.dimension, st.loc, 48, '§3The Kraken sinks back into the abyss...');
  },
});

function ridingBoat(t) {
  try {
    const r = t.getComponent('minecraft:riding');
    const m = r?.entityRidingOn;
    return m && (m.typeId.includes('boat') || m.typeId.includes('raft')) ? m : undefined;
  } catch { return undefined; }
}

function capsize(e, st, boat) {
  cool(st, 'capsize', 240);
  lock(st, 30);
  freeze(e, st, 28);
  face(e, boat.location);
  anim(e, 'grab');
  after(e, 12, () => {
    if (!boat.isValid) return;
    for (let i = 0; i < 8; i++) particle(e.dimension, 'minecraft:bubble_column_up_particle', v.up(boat.location, rand(0, 1.5)));
    sound(e.dimension, 'random.splash', boat.location, 1.5, 0.6);
    try { boat.getComponent('minecraft:rideable')?.ejectRiders(); } catch { /* */ }
    try { boat.kill(); } catch { /* */ }
  });
}

function grab(e, st, t) {
  cool(st, 'grab', st.phase2 ? 110 : 160);
  lock(st, 34);
  freeze(e, st, 32);
  face(e, t.location);
  anim(e, 'grab');
  sound(e.dimension, 'mob.squid.ink_squirt', e.location, 1.2, 0.5);
  after(e, 10, () => {
    if (!alive(t) || v.dist(t.location, e.location) > 20) return;
    repeat(e, 16, (n) => {
      if (!alive(t)) return false;
      const d = v.dist(t.location, e.location);
      if (d < 3.6) return false;
      pull(t, e.location, Math.min(1.4, 0.55 + d * 0.05), 0.12);
      if (n % 3 === 0) particle(e.dimension, 'minecraft:bubble_column_up_particle', t.location);
      return true;
    }, () => {
      if (!alive(t) || v.dist(t.location, e.location) > 6) return;
      hurt(e, t, st.phase2 ? 11 : 8);
      addEffect(t, 'slowness', 60, 2);
      if (t.isInWater) addEffect(t, 'mining_fatigue', 80, 1);
      sound(e.dimension, 'random.splash', t.location, 1, 0.8);
    });
  });
}

function ink(e, st, t) {
  cool(st, 'ink', 300);
  lock(st, 20);
  anim(e, 'ink');
  sound(e.dimension, 'mob.squid.ink_squirt', e.location, 2, 0.4);
  for (let i = 0; i < 10; i++) {
    particle(e.dimension, 'minecraft:ink_emitter',
      { x: e.location.x + rand(-3, 3), y: e.location.y + rand(0, 3), z: e.location.z + rand(-3, 3) });
  }
  for (const p of nearbyPlayers(e.dimension, e.location, 12)) {
    addEffect(p, 'blindness', 120, 0);
    addEffect(p, 'darkness', 100, 0);
  }
  addEffect(e, 'speed', 80, 2, false);
  addEffect(e, 'regeneration', 100, 1, false);
  // jet away from the attacker
  const away = v.mul(dirTo(t.location, e.location), 1.3);
  try { e.applyImpulse({ x: away.x, y: 0.2, z: away.z }); } catch { /* */ }
}

function whirlpool(e, st) {
  cool(st, 'whirlpool', 420);
  lock(st, 62);
  freeze(e, st, 60);
  anim(e, 'whirlpool');
  say(e.dimension, e.location, 32, '§3The water spirals into a crushing whirlpool!');
  sound(e.dimension, 'mob.elderguardian.curse', e.location, 1.5, 0.4);
  const c = e.location;
  repeat(e, 60, (n) => {
    const spin = n * 0.35;
    for (let i = 0; i < 4; i++) {
      const a = spin + (i * Math.PI) / 2;
      const r = 3 + ((n + i * 4) % 10);
      particle(e.dimension, 'minecraft:bubble_column_up_particle',
        { x: c.x + Math.cos(a) * r, y: c.y + 0.5, z: c.z + Math.sin(a) * r });
    }
    if (n % 2 !== 0) return true;
    for (const o of victims(e, c, 15)) {
      const inward = dirTo(o.location, c);
      const tangent = { x: -inward.z, y: 0, z: inward.x };
      const dir = v.norm({ x: inward.x * 0.6 + tangent.x * 0.8, y: 0, z: inward.z * 0.6 + tangent.z * 0.8 });
      try { o.applyKnockback({ x: dir.x * 0.5, z: dir.z * 0.5 }, o.isInWater ? -0.05 : 0.02); } catch { /* */ }
      if (n % 20 === 0 && v.dist(o.location, c) < 6) hurt(e, o, 4);
    }
    return true;
  }, () => anim(e, 'animation.mythic.reset'));
}

function slam(e, st) {
  cool(st, 'slam', st.phase2 ? 80 : 110);
  lock(st, 28);
  freeze(e, st, 26);
  anim(e, 'slam');
  after(e, 14, () => {
    const c = v.add(e.location, v.mul(forward(e), 2.5));
    particle(e.dimension, 'minecraft:large_explosion', c);
    ring(e.dimension, 'minecraft:bubble_column_up_particle', c, 3, 12);
    sound(e.dimension, 'random.splash', c, 2, 0.5);
    sound(e.dimension, 'random.explode', c, 0.8, 0.8);
    shake(e.dimension, c, 14, 0.45, 0.5);
    blast(e, c, 5.5, st.phase2 ? 15 : 12, { knock: 1.3, up: 0.75, falloff: true });
  });
}
