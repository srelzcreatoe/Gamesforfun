// Centaur: a proud archer that guards the plains from monsters. Fires fan volleys, kicks anything
// that gets behind it, and gallops back out of melee range to keep shooting.
import {
  register, v, forward, dirTo, face, ready, cool, busy, lock, freeze, anim, particle, sound, after, blast,
  hp, target, leapTo, alive, rand,
} from '../core.js';

const ID = 'mythic:centaur';

function nearestMonster(e) {
  try {
    const [m] = e.dimension.getEntities({
      location: e.location, maxDistance: 20, closest: 1, families: ['monster'],
      excludeTypes: ['minecraft:creeper', 'minecraft:enderman'], excludeFamilies: ['mythic'],
    });
    return m;
  } catch { return undefined; }
}

register(ID, {
  every: 4,
  regen: 1,
  think(e, st) {
    if (busy(st)) return;
    const t = target(e, st, 28, false) ?? nearestMonster(e);
    if (!t || !alive(t)) return;
    if (st.attacker && !st.flags.reared) {
      st.flags.reared = true;
      lock(st, 28);
      freeze(e, st, 26);
      anim(e, 'rear');
      sound(e.dimension, 'mob.horse.angry', e.location, 1.5, 0.8);
      return;
    }
    const d = v.dist(t.location, e.location);
    const behind = v.dot(forward(e), dirTo(e.location, t.location)) < -0.3;
    if (d < 3.4 && ready(st, 'kick') && (behind || Math.random() < 0.5)) kick(e, st);
    else if (d < 4.5 && hp(e) < 0.7 && ready(st, 'evade')) evade(e, st, t);
    else if (d > 6 && d < 24 && ready(st, 'volley')) volley(e, st, t);
  },
});

function kick(e, st) {
  cool(st, 'kick', 70);
  lock(st, 16);
  freeze(e, st, 14);
  anim(e, 'kick');
  after(e, 9, () => {
    sound(e.dimension, 'mob.horse.angry', e.location, 1, 1.1);
    particle(e.dimension, 'minecraft:critical_hit_emitter', v.add(e.location, v.mul(forward(e), -1.6)));
    blast(e, e.location, 3.4, 8, { knock: 1.9, up: 0.45, allies: ['centaur'] });
  });
}

function evade(e, st, t) {
  cool(st, 'evade', 80);
  const away = dirTo(t.location, e.location);
  const side = { x: -away.z, y: 0, z: away.x };
  const s = Math.random() < 0.5 ? -0.5 : 0.5;
  const goal = v.add(e.location, v.mul(v.norm(v.add(away, v.mul(side, s))), 7));
  leapTo(e, goal, 0.35, 1.2);
  sound(e.dimension, 'mob.horse.gallop', e.location, 1, 1);
}

function volley(e, st, t) {
  cool(st, 'volley', 150);
  lock(st, 26);
  freeze(e, st, 24);
  face(e, t.location);
  anim(e, 'volley');
  after(e, 12, () => {
    if (!t.isValid) return;
    const from = v.add(v.up(e.location, 2.7), v.mul(forward(e), 1.0));
    const aim = v.up(t.location, 1.0);
    const base = v.norm(v.sub(aim, from));
    const lift = v.dist(aim, from) * 0.006;
    for (const off of [-0.26, -0.13, 0, 0.13, 0.26]) {
      const c = Math.cos(off), s = Math.sin(off);
      const dir = v.norm({ x: base.x * c - base.z * s, y: base.y + lift + rand(-0.02, 0.02), z: base.x * s + base.z * c });
      try {
        const a = e.dimension.spawnEntity('minecraft:arrow', from);
        const proj = a.getComponent('minecraft:projectile');
        if (proj) {
          proj.owner = e;
          proj.shoot(v.mul(dir, 2.2));
        }
      } catch { /* */ }
    }
    sound(e.dimension, 'random.bow', from, 1.5, 0.8);
  });
}
