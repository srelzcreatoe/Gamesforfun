// Phoenix: flame nova, dive-bomb, fireball volleys (behaviour pack), weak to water - and when its
// first life ends it bursts into ash and is REBORN in soul fire, angrier than before.
import { system, world } from '@minecraft/server';
import {
  register, v, face, ready, cool, busy, lock, anim, particle, ring, sound, shake, say, after, repeat, victims,
  knock, blast, target, nearbyPlayers, report, EntityDamageCause,
} from '../core.js';

const ID = 'mythic:phoenix';

function variant(e) {
  try { return e.getComponent('minecraft:variant')?.value ?? 0; } catch { return 0; }
}

register(ID, {
  every: 4,
  regen: 3,
  think(e, st) {
    st.variant = variant(e);
    const soul = st.variant === 1;
    if (e.isInWater && ready(st, 'douse')) {
      cool(st, 'douse', 20);
      e.applyDamage(3, { cause: EntityDamageCause.drowning });
      particle(e.dimension, 'minecraft:white_smoke_particle', v.up(e.location, 1));
      sound(e.dimension, 'random.fizz', e.location, 1, 1);
    }
    const t = target(e, st, 40, soul);
    if (!t || busy(st)) return;
    const d = v.dist(t.location, e.location);
    const crowd = victims(e, e.location, 7).length;
    if ((d < 6 || crowd >= 3) && ready(st, 'nova')) nova(e, st, soul);
    else if (d > 7 && d < 26 && e.location.y - t.location.y > 1.5 && ready(st, 'dive')) dive(e, st, t, soul);
  },
  onDie(e, st) {
    if ((st.variant ?? variant(e)) !== 0) {
      say(e.dimension, st.loc, 48, '§bThe soul fire gutters out. The Phoenix is finally at rest.');
      return;
    }
    rebirth(e.dimension.id, st.loc);
  },
});

function nova(e, st, soul) {
  cool(st, 'nova', soul ? 140 : 200);
  lock(st, 28);
  anim(e, 'nova');
  sound(e.dimension, 'mob.blaze.breathe', e.location, 1.5, 0.6);
  after(e, 16, () => {
    const flame = soul ? 'minecraft:blue_flame_particle' : 'minecraft:basic_flame_particle';
    for (const r of [2, 4, 6]) ring(e.dimension, flame, e.location, r, r * 6, 0.5);
    particle(e.dimension, 'minecraft:huge_explosion_emitter', e.location);
    sound(e.dimension, 'mob.ghast.fireball', e.location, 1.5, 0.7);
    shake(e.dimension, e.location, 12, 0.3, 0.4);
    blast(e, e.location, 7, soul ? 12 : 8, { knock: 1.5, up: 0.5, fire: 5, falloff: true, cause: EntityDamageCause.fire });
  });
}

function dive(e, st, t, soul) {
  cool(st, 'dive', soul ? 160 : 220);
  lock(st, 36);
  face(e, t.location);
  anim(e, 'dive');
  sound(e.dimension, 'mob.phantom.swoop', e.location, 2, 0.7);
  after(e, 6, () => {
    repeat(e, 22, (n) => {
      if (!t.isValid) return false;
      const aim = v.up(t.location, 0.5);
      const dir = v.norm(v.sub(aim, e.location));
      const cur = e.getVelocity();
      e.applyImpulse({ x: dir.x * 1.1 - cur.x, y: dir.y * 1.1 - cur.y, z: dir.z * 1.1 - cur.z });
      particle(e.dimension, soul ? 'minecraft:blue_flame_particle' : 'minecraft:basic_flame_particle', e.location);
      return v.dist(e.location, aim) > 2.2 && !(n > 4 && e.isOnGround);
    }, () => {
      particle(e.dimension, 'minecraft:large_explosion', e.location);
      sound(e.dimension, 'random.explode', e.location, 1, 1.1);
      blast(e, e.location, 3.6, soul ? 13 : 10, { knock: 1.2, up: 0.6, fire: 4, cause: EntityDamageCause.fire });
      try { e.applyImpulse({ x: 0, y: 0.8, z: 0 }); } catch { /* */ }
    });
  });
}

function rebirth(dimId, loc) {
  const dim = world.getDimension(dimId);
  say(dim, loc, 48, '§6The Phoenix collapses into smouldering ash...');
  sound(dim, 'mob.blaze.death', loc, 1.5, 0.6);
  let n = 0;
  const h = system.runInterval(() => {
    try {
      n += 5;
      for (let i = 0; i < 3; i++) {
        particle(dim, 'minecraft:basic_flame_particle', { x: loc.x + Math.random() - 0.5, y: loc.y + n * 0.03, z: loc.z + Math.random() - 0.5 });
      }
      particle(dim, 'minecraft:basic_smoke_particle', v.up(loc, 0.3));
      if (n === 40) {
        for (const p of nearbyPlayers(dim, loc, 32)) {
          try { p.onScreenDisplay.setActionBar('§6The ashes are stirring...'); } catch { /* */ }
        }
      }
      if (n < 70) return;
      system.clearRun(h);
      const e = dim.spawnEntity(ID, v.up(loc, 0.5), { spawnEvent: 'mythic:rebirth' });
      anim(e, 'rebirth');
      sound(dim, 'random.totem', loc, 1.5, 0.8);
      sound(dim, 'mob.blaze.shoot', loc, 1.5, 0.5);
      ring(dim, 'minecraft:blue_flame_particle', loc, 3, 20, 0.5);
      particle(dim, 'minecraft:huge_explosion_emitter', loc);
      say(dim, loc, 48, '§bThe Phoenix is REBORN in soul fire!');
      system.runTimeout(() => {
        if (!e.isValid) return;
        for (const o of victims(e, e.location, 6)) {
          knock(o, e.location, 2.0, 0.6);
          try { o.setOnFire(5, true); } catch { /* */ }
        }
      }, 24);
    } catch (err) {
      system.clearRun(h);
      report(err);
    }
  }, 5);
}

