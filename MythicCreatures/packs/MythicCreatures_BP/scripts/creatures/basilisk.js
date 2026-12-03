// Basilisk: venom spit, petrifying gaze (look away to survive), constriction, tail sweep.
import {
  register, v, forward, dirTo, face, ready, cool, busy, lock, freeze, setSpeed, anim, particle, ring, sound,
  shake, actionbar, say, after, repeat, victims, hurt, knock, blast, addEffect, hp, bossTarget, isLookingAt,
  isProtected, nearbyPlayers, alive, EntityDamageCause,
} from '../core.js';

const ID = 'mythic:basilisk';
const headOf = (e) => v.add(v.up(e.location, 2.7), v.mul(forward(e), 1.6));

register(ID, {
  every: 4,
  regen: 2,
  init(e, st) {
    st.enraged = !!e.getDynamicProperty('mythic:enraged');
    if (st.enraged) setSpeed(e, st, 1.25);
  },
  onSpawn(e) {
    if (nearbyPlayers(e.dimension, e.location, 24).length) {
      sound(e.dimension, 'mob.cat.hiss', e.location, 2, 0.4);
      anim(e, 'tail_sweep');
    }
  },
  think(e, st) {
    const t = bossTarget(e, st, 32);
    if (!t || busy(st)) return;
    if (!st.enraged && hp(e) < 0.4) {
      st.enraged = true;
      e.setDynamicProperty('mythic:enraged', true);
      setSpeed(e, st, 1.25);
      say(e.dimension, e.location, 40, '§2The Basilisk\'s hood flares - its eyes burn brighter!');
      st.cd.gaze = 0;
    }
    const d = v.dist(t.location, e.location);
    const behind = v.dot(forward(e), dirTo(e.location, t.location)) < -0.2;
    const crowd = victims(e, e.location, 6).length;
    if (d < 4.2 && ready(st, 'constrict') && !t.matches({ families: ['mythic_boss'] })) constrict(e, st, t);
    else if (d < 6.5 && ready(st, 'sweep') && (behind || crowd >= 2)) tailSweep(e, st);
    else if (d < 22 && ready(st, 'gaze')) gaze(e, st);
    else if (d > 4.5 && d < 26 && ready(st, 'spit')) spit(e, st, t);
  },
  onHurt(e, st, ev) {
    if (st.constricting) st.constrictDamage = (st.constrictDamage ?? 0) + ev.damage;
  },
  onDie(e, st) {
    say(e.dimension, st.loc, 48, '§2The Basilisk\'s eyes dim forever.');
  },
});

function spit(e, st, t) {
  cool(st, 'spit', st.enraged ? 34 : 50);
  lock(st, 20);
  freeze(e, st, 18);
  face(e, t.location);
  anim(e, 'spit');
  after(e, 9, () => {
    if (!t.isValid) return;
    const from = headOf(e);
    const aim = v.up(t.location, 1.0);
    const base = v.norm(v.sub(aim, from));
    const dist = v.dist(aim, from);
    const shots = st.enraged ? [-0.18, 0, 0.18] : [0];
    for (const off of shots) {
      const c = Math.cos(off), s = Math.sin(off);
      const dir = { x: base.x * c - base.z * s, y: base.y + dist * 0.008, z: base.x * s + base.z * c };
      try {
        const p = e.dimension.spawnEntity('mythic:venom_spit', from);
        const proj = p.getComponent('minecraft:projectile');
        if (proj) {
          proj.owner = e;
          proj.shoot(v.mul(v.norm(dir), 1.35));
        }
      } catch { /* */ }
    }
    sound(e.dimension, 'mob.llama.spit', from, 1.5, 0.6);
  });
}

function gaze(e, st) {
  cool(st, 'gaze', st.enraged ? 260 : 400);
  lock(st, 46);
  freeze(e, st, 44);
  anim(e, 'gaze');
  sound(e.dimension, 'mob.elderguardian.curse', e.location, 1.2, 1.3);
  actionbar(e.dimension, e.location, 26, '§e§l! §r§6The Basilisk\'s eyes begin to glow... §lLOOK AWAY! §r§e§l!');
  repeat(e, 28, (n) => {
    if (n % 4 === 0) particle(e.dimension, 'minecraft:villager_happy', headOf(e));
  }, () => {
    const eye = headOf(e);
    particle(e.dimension, 'minecraft:huge_explosion_emitter', eye);
    sound(e.dimension, 'mob.evocation_illager.cast_spell', eye, 1.5, 0.6);
    for (const p of nearbyPlayers(e.dimension, e.location, 26)) {
      if (isProtected(p)) continue;
      if (isLookingAt(p, eye, 0.72)) {
        petrify(e, p);
      } else {
        try { p.onScreenDisplay.setActionBar('§aYou averted your eyes just in time.'); } catch { /* */ }
      }
    }
    // mobs in front of it never know to look away
    for (const o of victims(e, v.add(e.location, v.mul(forward(e), 5)), 6)) {
      if (o.typeId !== 'minecraft:player') petrify(e, o);
    }
  });
}

function petrify(e, o) {
  addEffect(o, 'slowness', 110, 5);
  addEffect(o, 'mining_fatigue', 110, 2);
  addEffect(o, 'weakness', 110, 1);
  addEffect(o, 'blindness', 30, 0);
  hurt(e, o, 6, EntityDamageCause.magic);
  for (let i = 0; i < 6; i++) particle(o.dimension, 'minecraft:falling_dust_gravel_particle', v.up(o.location, i * 0.35));
  sound(o.dimension, 'dig.stone', o.location, 1.2, 0.5);
  if (o.typeId === 'minecraft:player') {
    try { /** @type {any} */ (o).onScreenDisplay.setActionBar('§7Your limbs turn to stone!'); } catch { /* */ }
  }
}

function constrict(e, st, t) {
  cool(st, 'constrict', 260);
  lock(st, 68);
  freeze(e, st, 66);
  face(e, t.location);
  anim(e, 'constrict');
  sound(e.dimension, 'mob.cat.hiss', e.location, 1.5, 0.5);
  st.constricting = true;
  st.constrictDamage = 0;
  const released = () => {
    st.constricting = false;
    if (t.isValid) knock(t, e.location, 1.2, 0.45);
  };
  after(e, 8, () => {
    if (!alive(t) || v.dist(t.location, e.location) > 5) { released(); return; }
    repeat(e, 56, (n) => {
      if (!alive(t) || st.constrictDamage > 30) {
        if (st.constrictDamage > 30) {
          actionbar(e.dimension, e.location, 16, '§aYou broke free of the coils!');
          freeze(e, st, 30);
        }
        return false;
      }
      const hold = v.add(v.up(e.location, 0.4), v.mul(forward(e), 2.0));
      if (n % 2 === 0) {
        try { t.teleport(hold, { keepVelocity: false }); } catch { /* */ }
      }
      if (n % 14 === 0) {
        hurt(e, t, 4);
        addEffect(t, 'poison', 60, 0);
        particle(e.dimension, 'minecraft:critical_hit_emitter', v.up(t.location, 1));
        sound(e.dimension, 'game.player.hurt', t.location, 0.6, 0.8);
      }
      return true;
    }, released);
  });
}

function tailSweep(e, st) {
  cool(st, 'sweep', st.enraged ? 100 : 140);
  lock(st, 22);
  freeze(e, st, 20);
  anim(e, 'tail_sweep');
  after(e, 10, () => {
    ring(e.dimension, 'minecraft:critical_hit_emitter', e.location, 4, 12, 0.6);
    sound(e.dimension, 'game.player.attack.strong', e.location, 1.4, 0.5);
    shake(e.dimension, e.location, 10, 0.3, 0.4);
    blast(e, e.location, 7, st.enraged ? 13 : 10, { knock: 1.9, up: 0.35 });
  });
}
