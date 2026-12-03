// Fallen King: summons Royal Guards, soul-lightning strikes with telegraphs, a royal decree that
// drags challengers in, a soul-fire greatsword slam and a phase-two wrath with a withering aura.
import {
  register, T, v, forward, face, ready, cool, busy, lock, freeze, setSpeed, anim, particle, ring, sound,
  shake, say, after, repeat, victims, hurt, knock, pull, blast, addEffect, hp, bossTarget,
  nearbyPlayers, isProtected, groundNear, rand, isPlayer, EntityDamageCause,
} from '../core.js';

const KING = 'mythic:fallen_king';
const GUARD = 'mythic:royal_guard';
const SPEAK = '§5§lFallen King:§r§d ';
const ALLIES = ['royal_guard'];

function guardsOf(e) {
  try {
    return e.dimension.getEntities({ type: GUARD, location: e.location, maxDistance: 64 })
      .filter((g) => g.getDynamicProperty('mythic:king') === e.id);
  } catch { return []; }
}

register(KING, {
  every: 4,
  regen: 3,
  init(e, st) {
    st.phase2 = !!e.getDynamicProperty('mythic:phase2');
    if (st.phase2) setSpeed(e, st, 1.25);
  },
  onSpawn(e) {
    if (nearbyPlayers(e.dimension, e.location, 32).length) {
      anim(e, 'summon');
      sound(e.dimension, 'mob.wither.spawn', e.location, 1, 0.8);
      say(e.dimension, e.location, 40, `${SPEAK}Who dares disturb the eternal court?`);
    }
  },
  think(e, st) {
    if (ready(st, 'fx')) { cool(st, 'fx', 8); particle(e.dimension, 'minecraft:soul_particle', v.up(e.location, 3.0)); }
    if (st.phase2 && ready(st, 'aura')) { cool(st, 'aura', 40); witherAura(e); }
    const t = bossTarget(e, st, 40);
    if (!t || busy(st)) return;
    if (!st.phase2 && hp(e) < 0.5) return wrath(e, st);
    const d = v.dist(t.location, e.location);
    const maxGuards = st.phase2 ? 6 : 4;
    if (ready(st, 'summon') && guardsOf(e).length < maxGuards - 1) summon(e, st, st.phase2 ? 3 : 2);
    else if (d < 5 && ready(st, 'slam')) slam(e, st);
    else if (d > 9 && d < 22 && ready(st, 'decree')) decree(e, st);
    else if (d < 32 && ready(st, 'lightning')) lightning(e, st, t);
  },
  onDie(e, st) {
    const dim = e.dimension;
    say(dim, st.loc, 64, `${SPEAK}My crown... my kingdom... ash...`);
    sound(dim, 'mob.wither.death', st.loc, 1, 1.2);
    for (const g of guardsOf(e)) {
      particle(dim, 'minecraft:soul_particle', v.up(g.location, 1));
      particle(dim, 'minecraft:large_explosion', v.up(g.location, 1));
      try { g.kill(); } catch { /* */ }
    }
  },
});

function summon(e, st, n) {
  cool(st, 'summon', st.phase2 ? 380 : 520);
  lock(st, 42);
  freeze(e, st, 40);
  anim(e, 'summon');
  sound(e.dimension, 'mob.evocation_illager.prepare_summon', e.location, 1.5, 0.7);
  say(e.dimension, e.location, 40, `${SPEAK}Rise, my loyal guard!`);
  after(e, 24, () => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(0, 1);
      const spot = groundNear(e.dimension, e.location.x + Math.cos(a) * 3.5, Math.floor(e.location.y),
        e.location.z + Math.sin(a) * 3.5, 4);
      if (!spot) continue;
      for (let y = 0; y < 3; y += 0.5) particle(e.dimension, 'minecraft:soul_particle', v.up(spot, y));
      particle(e.dimension, 'minecraft:large_explosion', spot);
      try {
        const g = e.dimension.spawnEntity(GUARD, spot);
        g.triggerEvent('mythic:persist');
        g.setDynamicProperty('mythic:king', e.id);
      } catch { /* */ }
    }
    sound(e.dimension, 'mob.zombie.unfect', e.location, 1, 0.6);
  });
}

function strike(e, st, mark, delay, dmg) {
  repeat(e, delay, (n) => {
    if (n % 3 === 0) {
      ring(e.dimension, 'minecraft:soul_particle', mark, 1.6, 10, 0.1);
      particle(e.dimension, 'minecraft:blue_flame_particle', v.up(mark, 0.2));
    }
  }, () => {
    for (let y = 12; y >= 0; y -= 0.8) {
      particle(e.dimension, 'minecraft:electric_spark_particle',
        { x: mark.x + rand(-0.25, 0.25), y: mark.y + y, z: mark.z + rand(-0.25, 0.25) });
    }
    particle(e.dimension, 'minecraft:large_explosion', mark);
    ring(e.dimension, 'minecraft:soul_particle', mark, 2.2, 14, 0.3);
    sound(e.dimension, 'ambient.weather.lightning.impact', mark, 1.6, 0.9);
    sound(e.dimension, 'ambient.weather.thunder', mark, 2, 0.8);
    shake(e.dimension, mark, 10, 0.4, 0.4);
    blast(e, mark, 2.8, dmg, { knock: 0.6, up: 0.55, allies: ALLIES, cause: EntityDamageCause.lightning,
      effects: [['slowness', 40, 1]] });
  });
}

function lightning(e, st, t) {
  cool(st, 'lightning', st.phase2 ? 110 : 170);
  lock(st, 38);
  freeze(e, st, 36);
  face(e, t.location);
  anim(e, 'lightning');
  sound(e.dimension, 'mob.evocation_illager.cast_spell', e.location, 1.5, 0.6);
  const targets = nearbyPlayers(e.dimension, e.location, 32).filter((p) => !isProtected(p));
  if (!targets.includes(/** @type {any} */ (t))) targets.unshift(/** @type {any} */ (t));
  const dmg = st.phase2 ? 14 : 11;
  for (const p of targets.slice(0, st.phase2 ? 5 : 3)) {
    strike(e, st, p.location, 24, dmg);
    if (isPlayer(p)) {
      try { p.onScreenDisplay.setActionBar('§bSoul lightning gathers beneath you - MOVE!'); } catch { /* */ }
    }
    if (st.phase2) {
      // a second bolt chases the dodger
      after(e, 26, () => { if (p.isValid) strike(e, st, p.location, 14, dmg); });
    }
  }
}

function decree(e, st) {
  cool(st, 'decree', 300);
  lock(st, 38);
  freeze(e, st, 36);
  anim(e, 'decree');
  say(e.dimension, e.location, 32, `${SPEAK}§lKNEEL!`);
  sound(e.dimension, 'mob.elderguardian.curse', e.location, 1.5, 0.5);
  after(e, 18, () => {
    for (const p of nearbyPlayers(e.dimension, e.location, 22)) {
      if (isProtected(p)) continue;
      const d = v.dist(p.location, e.location);
      pull(p, e.location, 1.0 + d * 0.09, 0.35);
      addEffect(p, 'slowness', 60, 2);
      addEffect(p, 'darkness', 60, 0);
      ring(e.dimension, 'minecraft:soul_particle', p.location, 1, 8, 0.5);
    }
    st.cd.slam = 0;
  });
}

function slam(e, st) {
  cool(st, 'slam', st.phase2 ? 100 : 140);
  lock(st, 36);
  freeze(e, st, 34);
  anim(e, 'slam');
  after(e, 20, () => {
    const fwd = forward(e);
    const start = e.location;
    const hit = new Set();
    sound(e.dimension, 'random.explode', start, 1, 0.8);
    shake(e.dimension, start, 16, 0.5, 0.6);
    repeat(e, 9, (n) => {
      const p = v.add(start, v.mul(fwd, n * 1.1));
      particle(e.dimension, 'minecraft:blue_flame_particle', v.up(p, 0.3));
      particle(e.dimension, 'minecraft:soul_particle', v.up(p, 0.6));
      if (n % 2 === 0) particle(e.dimension, 'minecraft:large_explosion', p);
      for (const o of victims(e, p, 1.9, ALLIES)) {
        if (hit.has(o.id)) continue;
        hit.add(o.id);
        hurt(e, o, st.phase2 ? 17 : 13);
        knock(o, start, 0.9, 0.65);
        try { o.setOnFire(3, true); } catch { /* */ }
      }
    });
  });
}

function witherAura(e) {
  ring(e.dimension, 'minecraft:soul_particle', e.location, 5, 18, 0.4);
  for (const o of victims(e, e.location, 6.5, ALLIES)) addEffect(o, 'wither', 60, 0);
}

function wrath(e, st) {
  st.phase2 = true;
  e.setDynamicProperty('mythic:phase2', true);
  lock(st, 56);
  freeze(e, st, 54);
  anim(e, 'wrath');
  addEffect(e, 'resistance', 54, 4, false);
  say(e.dimension, e.location, 48, `${SPEAK}You dare wound your KING? Then witness my WRATH!`);
  sound(e.dimension, 'mob.wither.spawn', e.location, 1.2, 1.0);
  shake(e.dimension, e.location, 32, 0.4, 2.6);
  repeat(e, 30, (n) => {
    if (n % 3 === 0) ring(e.dimension, 'minecraft:soul_particle', e.location, 1 + n * 0.15, 12, n * 0.08);
  }, () => {
    particle(e.dimension, 'minecraft:huge_explosion_emitter', v.up(e.location, 1));
    sound(e.dimension, 'random.explode', e.location, 1.5, 0.6);
    blast(e, e.location, 8, 9, { knock: 2.2, up: 0.6, allies: ALLIES, falloff: true });
    addEffect(e, 'strength', 20 * 60 * 30, 0, false);
    setSpeed(e, st, 1.25);
    st.cd = {};
    after(e, 26, () => summon(e, st, 3));
  });
}

// ------------------------------------------------------------ royal guard ---
register(GUARD, {
  every: 6,
  onHurt(e, st, ev) {
    // shield block: catches frontal melee blows
    const src = ev.damageSource.damagingEntity;
    if (!src || ev.damageSource.cause !== EntityDamageCause.entityAttack || !ready(st, 'block')) return;
    const toSrc = v.norm(v.flat(v.sub(src.location, e.location)));
    if (v.dot(forward(e), toSrc) < 0.35 || Math.random() > 0.35) return;
    cool(st, 'block', 30);
    const h = e.getComponent('minecraft:health');
    if (h && h.currentValue > 0) h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + ev.damage * 0.75));
    anim(e, 'block');
    sound(e.dimension, 'item.shield.block', e.location, 1, 1);
    knock(src, e.location, 0.5, 0.1);
  },
  think(e, st) {
    const king = e.getDynamicProperty('mythic:king');
    if (typeof king !== 'string' || T.now - st.born < 200 || !ready(st, 'kingcheck')) return;
    cool(st, 'kingcheck', 60);
    // a guard whose king is gone crumbles back to dust
    let found = false;
    try {
      found = e.dimension.getEntities({ type: KING, location: e.location, maxDistance: 96 }).some((k) => k.id === king);
    } catch { /* */ }
    if (!found) {
      particle(e.dimension, 'minecraft:soul_particle', v.up(e.location, 1));
      try { e.kill(); } catch { /* */ }
    }
  },
});

