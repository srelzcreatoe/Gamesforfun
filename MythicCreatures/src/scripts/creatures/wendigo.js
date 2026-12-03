// Wendigo: a night stalker. While you watch it, it cannot move; look away and it vanishes from
// sight and closes in. Up close it screeches (darkness), lunges and feeds on what it wounds.
// Wild Wendigos fade away when the sun touches them.
import { world } from '@minecraft/server';
import {
  register, T, v, face, ready, cool, busy, lock, freeze, setSpeed, anim, particle, sound, shake, say,
  after, repeat, hurt, addEffect, heal, target, leapTo, nearbyPlayers, isLookingAt, isProtected, alive,
  tagged,
} from '../core.js';

const ID = 'mythic:wendigo';

function watched(e) {
  const chest = v.up(e.location, 1.8);
  return nearbyPlayers(e.dimension, e.location, 40).some((p) => !isProtected(p) && isLookingAt(p, chest, 0.9));
}

function sunlit(e) {
  const tod = world.getTimeOfDay();
  if (tod < 300 || tod > 12200) return false;
  try {
    const top = e.dimension.getTopmostBlock({ x: e.location.x, z: e.location.z });
    return !top || top.location.y < e.location.y;
  } catch { return false; }
}

register(ID, {
  every: 4,
  regen: 2,
  think(e, st) {
    if (sunlit(e) && !tagged(e, 'mythic:summoned') && !e.nameTag && ready(st, 'sun')) {
      cool(st, 'sun', 100);
      const near = nearbyPlayers(e.dimension, e.location, 12).length;
      if (!near || Math.random() < 0.3) return vanish(e);
    }
    const t = target(e, st, 48, true);
    if (!t) { reveal(e, st); return; }
    const d = v.dist(t.location, e.location);
    const hunting = T.now - st.hurtTick > 300 && d > 7;
    if (hunting) {
      if (watched(e)) {
        // frozen in place under a living gaze
        freeze(e, st, 6);
        try { e.removeEffect('invisibility'); } catch { /* */ }
        if (ready(st, 'twitch')) {
          cool(st, 'twitch', 40);
          face(e, t.location);
          sound(e.dimension, 'mob.skeleton.step', e.location, 0.5, 0.5);
        }
      } else {
        addEffect(e, 'invisibility', 30, 0, false);
        setSpeed(e, st, 1.6);
      }
      st.revealed = false;
      return;
    }
    if (!st.revealed) {
      reveal(e, st);
      if (ready(st, 'screech') && d < 16) return screech(e, st);
    }
    if (busy(st)) return;
    if (d > 3.5 && d < 11 && ready(st, 'lunge')) lunge(e, st, t);
    else if (d < 16 && ready(st, 'screech') && Math.random() < 0.1) screech(e, st);
  },
  onHit(e, st, victim) {
    heal(e, 4);
    particle(e.dimension, 'minecraft:critical_hit_emitter', v.up(victim.location, 1));
    after(e, 2, () => {
      if (!alive(victim) && !busy(st)) feast(e, st);
    });
  },
  onHurt(e, st) {
    if (!st.revealed) reveal(e, st);
  },
});

function reveal(e, st) {
  st.revealed = true;
  try { e.removeEffect('invisibility'); } catch { /* */ }
  setSpeed(e, st, 1.0);
}

function vanish(e) {
  for (let i = 0; i < 6; i++) particle(e.dimension, 'minecraft:large_explosion', v.up(e.location, i * 0.5));
  sound(e.dimension, 'mob.endermen.portal', e.location, 1, 0.4);
  try { e.remove(); } catch { /* */ }
}

function screech(e, st) {
  cool(st, 'screech', 360);
  lock(st, 38);
  freeze(e, st, 36);
  anim(e, 'screech');
  sound(e.dimension, 'mob.ghast.scream', e.location, 2, 0.5);
  sound(e.dimension, 'mob.warden.roar', e.location, 1.2, 1.6);
  after(e, 8, () => {
    shake(e.dimension, e.location, 18, 0.35, 1.0);
    for (const p of nearbyPlayers(e.dimension, e.location, 18)) {
      if (isProtected(p)) continue;
      addEffect(p, 'darkness', 160, 0);
      addEffect(p, 'slowness', 60, 1);
      addEffect(p, 'nausea', 90, 0);
      try { p.onScreenDisplay.setActionBar('§7A bone-chilling shriek tears through the night...'); } catch { /* */ }
    }
  });
}

function lunge(e, st, t) {
  cool(st, 'lunge', 110);
  lock(st, 24);
  anim(e, 'lunge');
  sound(e.dimension, 'mob.wolf.growl', e.location, 1.2, 0.5);
  after(e, 8, () => {
    if (!t.isValid) return;
    face(e, t.location);
    leapTo(e, t.location, 0.42, 1.4);
    let done = false;
    repeat(e, 14, () => {
      if (done || !alive(t)) return false;
      if (v.dist(e.location, t.location) < 2.3) {
        done = true;
        hurt(e, t, 10);
        addEffect(t, 'wither', 60, 0);
        heal(e, 5);
        particle(e.dimension, 'minecraft:critical_hit_emitter', v.up(t.location, 1));
        return false;
      }
      return true;
    });
  });
}

function feast(e, st) {
  lock(st, 26);
  freeze(e, st, 26);
  anim(e, 'feast');
  sound(e.dimension, 'random.eat', e.location, 1.2, 0.5);
  heal(e, 20);
  say(e.dimension, e.location, 24, '§8The Wendigo feeds... its hunger only grows.');
}
