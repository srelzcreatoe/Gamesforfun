// Item powers: weapons, the King's crown, charms and the boss-summoning relics.
import { world, system, EquipmentSlot, GameMode, EntityDamageCause } from '@minecraft/server';
import {
  T, v, forward, particle, ring, sound, shake, addEffect, heal, victims, hurt, knock, groundNear, isPlayer,
  nearbyPlayers, anim, report,
} from './core.js';

const NS = 'mythic:';
/** @type {Map<string, number>} */
const cooldowns = new Map();

function onCooldown(p, key, ticks) {
  const k = `${p.id}:${key}`;
  if ((cooldowns.get(k) ?? 0) > T.now) return true;
  cooldowns.set(k, T.now + ticks);
  try { p.startItemCooldown(`${NS}${key}`, ticks); } catch { /* item has no matching category */ }
  return false;
}

const creative = (p) => {
  try { return p.getGameMode() === GameMode.Creative; } catch { return false; }
};

function equipment(p) {
  return p.getComponent('minecraft:equippable');
}

function held(p, slot = EquipmentSlot.Mainhand) {
  try { return equipment(p)?.getEquipment(slot); } catch { return undefined; }
}

function holds(p, id) {
  return held(p)?.typeId === id || held(p, EquipmentSlot.Offhand)?.typeId === id;
}

function consumeMainhand(p) {
  if (creative(p)) return;
  const eq = equipment(p);
  const it = eq?.getEquipment(EquipmentSlot.Mainhand);
  if (!eq || !it) return;
  if (it.amount > 1) {
    it.amount -= 1;
    eq.setEquipment(EquipmentSlot.Mainhand, it);
  } else {
    eq.setEquipment(EquipmentSlot.Mainhand, undefined);
  }
}

function wearMainhand(p, amount) {
  if (creative(p)) return;
  const eq = equipment(p);
  const it = eq?.getEquipment(EquipmentSlot.Mainhand);
  const dur = it?.getComponent('minecraft:durability');
  if (!eq || !it || !dur) return;
  if (dur.damage + amount >= dur.maxDurability) {
    eq.setEquipment(EquipmentSlot.Mainhand, undefined);
    sound(p.dimension, 'random.break', p.location);
  } else {
    dur.damage += amount;
    eq.setEquipment(EquipmentSlot.Mainhand, it);
  }
}

/** Keep a passive effect topped up without flicker. */
function ensure(p, id, amp = 0, min = 220, dur = 420) {
  try {
    const ef = p.getEffect(id);
    if (!ef || ef.duration < min || ef.amplifier < amp) p.addEffect(id, dur, { amplifier: amp, showParticles: false });
  } catch { /* */ }
}

const BAD_EFFECTS = ['poison', 'wither', 'slowness', 'weakness', 'mining_fatigue', 'nausea', 'blindness',
  'hunger', 'darkness', 'levitation'];

// ---------------------------------------------------------------- summons ---
const SUMMONS = {
  'mythic:minotaur_totem': { entity: 'mythic:minotaur', title: '§4Minotaur', sub: '§7Lord of the Labyrinth', intro: 'roar' },
  'mythic:basilisk_egg': { entity: 'mythic:basilisk', title: '§2Basilisk', sub: '§7The Serpent King', intro: 'tail_sweep' },
  'mythic:royal_decree': { entity: 'mythic:fallen_king', title: '§5The Fallen King', sub: '§7Sovereign of Ash', intro: 'summon' },
  'mythic:kraken_lure': { entity: 'mythic:kraken', title: '§3Kraken', sub: '§7Terror of the Deep', intro: 'slam', water: true },
  'mythic:giants_effigy': { entity: 'mythic:cyclops', title: '§6Cyclops', sub: '§7The One-Eyed Giant', intro: 'roar' },
  'mythic:phoenix_ember': { entity: 'mythic:phoenix', title: '§cPhoenix', sub: '§7Undying Flame', intro: 'rebirth', air: true },
  'mythic:wendigo_effigy': { entity: 'mythic:wendigo', title: '§8Wendigo', sub: '§7Eternal Hunger', intro: 'screech' },
};

function findWater(dim, c) {
  for (let r = 2; r <= 12; r += 2) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x = Math.floor(c.x + Math.cos(a) * r), z = Math.floor(c.z + Math.sin(a) * r);
      for (let dy = 0; dy >= -6; dy--) {
        try {
          const b = dim.getBlock({ x, y: Math.floor(c.y) + dy, z });
          const below = dim.getBlock({ x, y: Math.floor(c.y) + dy - 2, z });
          if (b?.isLiquid && b.typeId.includes('water') && below?.isLiquid) return { x: x + 0.5, y: b.location.y - 1, z: z + 0.5 };
        } catch { /* */ }
      }
    }
  }
  return undefined;
}

function summon(p, cfg) {
  const dim = p.dimension;
  const fwd = forward(p);
  let spot;
  if (cfg.water) {
    spot = findWater(dim, p.location);
    if (!spot) {
      p.onScreenDisplay.setActionBar('§bThe lure must be cast near deep water.');
      return;
    }
  } else if (cfg.air) {
    spot = { x: p.location.x + fwd.x * 5, y: p.location.y + 4, z: p.location.z + fwd.z * 5 };
  } else {
    spot = groundNear(dim, p.location.x + fwd.x * 6, Math.floor(p.location.y), p.location.z + fwd.z * 6, 6);
    if (!spot) {
      p.onScreenDisplay.setActionBar('§cThere is no room here for such a creature.');
      return;
    }
  }
  if (onCooldown(p, 'summon', 60)) return;
  consumeMainhand(p);
  sound(dim, 'mob.evocation_illager.prepare_summon', spot, 1.5, 0.6);
  let n = 0;
  const h = system.runInterval(() => {
    n += 2;
    try {
      ring(dim, 'minecraft:soul_particle', spot, 2.5 - n * 0.04, 10, 0.2 + n * 0.03);
      particle(dim, 'minecraft:basic_portal_particle', v.up(spot, 1));
      if (n < 50) return;
      system.clearRun(h);
      const e = dim.spawnEntity(cfg.entity, spot);
      try { e.triggerEvent('mythic:persist'); } catch { /* */ }
      e.addTag('mythic:summoned');
      anim(e, cfg.intro);
      particle(dim, 'minecraft:huge_explosion_emitter', spot);
      sound(dim, 'mob.wither.spawn', spot, 0.8, 1.2);
      shake(dim, spot, 32, 0.4, 1.2);
      for (const q of nearbyPlayers(dim, spot, 48)) {
        try {
          q.onScreenDisplay.setTitle(cfg.title, { subtitle: cfg.sub, fadeInDuration: 10, stayDuration: 50, fadeOutDuration: 20 });
        } catch { /* */ }
      }
    } catch (err) {
      system.clearRun(h);
      report(err);
    }
  }, 2);
}

// ------------------------------------------------------------- item uses ---
world.afterEvents.itemUse.subscribe((ev) => {
  const p = ev.source;
  const id = ev.itemStack?.typeId;
  if (!id || !id.startsWith(NS) || !isPlayer(p)) return;
  try {
    if (SUMMONS[id]) return summon(p, SUMMONS[id]);
    switch (id) {
      case 'mythic:minotaur_horn': return warHorn(p);
      case 'mythic:royal_greatsword': return soulLightning(p);
      case 'mythic:basilisk_scale': return scaleWard(p);
      case 'mythic:unicorn_horn': return purify(p);
      default:
    }
  } catch (err) { report(err); }
});

function warHorn(p) {
  if (onCooldown(p, 'war_horn', 1200)) return;
  sound(p.dimension, 'raid.horn', p.location, 2, 1.1);
  shake(p.dimension, p.location, 16, 0.2, 0.6);
  ring(p.dimension, 'minecraft:large_explosion', p.location, 2.5, 10);
  for (const q of nearbyPlayers(p.dimension, p.location, 14)) {
    addEffect(q, 'strength', 600, 1);
    addEffect(q, 'speed', 600, 0);
    addEffect(q, 'resistance', 600, 0);
  }
  for (const o of p.dimension.getEntities({ location: p.location, maxDistance: 14, families: ['mob'] })) {
    try {
      if (o.getComponent('minecraft:tameable')?.tamedToPlayer?.id === p.id) {
        addEffect(o, 'strength', 600, 1);
        addEffect(o, 'speed', 600, 0);
      }
    } catch { /* */ }
  }
  p.onScreenDisplay.setActionBar('§6The war horn rallies your allies!');
}

function soulLightning(p) {
  if (onCooldown(p, 'soul_lightning', 120)) return;
  let mark;
  try {
    const hit = p.getEntitiesFromViewDirection({ maxDistance: 32 })[0];
    if (hit) mark = hit.entity.location;
  } catch { /* */ }
  if (!mark) {
    const b = p.getBlockFromViewDirection({ maxDistance: 32 });
    if (!b) return;
    mark = v.up(b.block.location, 1);
    mark = { x: mark.x + 0.5, y: mark.y, z: mark.z + 0.5 };
  }
  const dim = p.dimension;
  for (let y = 12; y >= 0; y -= 0.8) particle(dim, 'minecraft:electric_spark_particle', v.up(mark, y));
  particle(dim, 'minecraft:large_explosion', mark);
  ring(dim, 'minecraft:soul_particle', mark, 2, 12, 0.3);
  sound(dim, 'ambient.weather.lightning.impact', mark, 1.5, 1.1);
  for (const o of victims(p, mark, 3)) {
    if (isPlayer(o) || o.getComponent('minecraft:tameable')?.isTamed) continue;
    hurt(p, o, 12, EntityDamageCause.lightning);
    knock(o, mark, 0.6, 0.4);
  }
  wearMainhand(p, 4);
}

function scaleWard(p) {
  if (onCooldown(p, 'scale_ward', 400)) return;
  consumeMainhand(p);
  for (const id of ['poison', 'wither']) { try { p.removeEffect(id); } catch { /* */ } }
  addEffect(p, 'resistance', 1200, 0);
  p.addTag('mythic:venom_ward');
  system.runTimeout(() => { try { p.removeTag('mythic:venom_ward'); } catch { /* */ } }, 1200);
  ring(p.dimension, 'minecraft:villager_happy', p.location, 1, 10, 1);
  sound(p.dimension, 'armor.equip_chain', p.location, 1, 0.8);
  p.onScreenDisplay.setActionBar('§2Basilisk scales harden over your skin. Venom cannot touch you.');
}

function purify(p) {
  if (onCooldown(p, 'purify', 800)) return;
  const dim = p.dimension;
  for (const q of nearbyPlayers(dim, p.location, 8)) {
    for (const id of BAD_EFFECTS) { try { q.removeEffect(id); } catch { /* */ } }
    addEffect(q, 'regeneration', 160, 1);
    heal(q, 6);
    ring(dim, 'minecraft:villager_happy', q.location, 1, 10, 1);
  }
  ring(dim, 'minecraft:totem_particle', p.location, 3, 16, 0.5);
  sound(dim, 'random.levelup', p.location, 1, 1.6);
}

world.afterEvents.itemCompleteUse.subscribe((ev) => {
  const p = ev.source;
  const id = ev.itemStack?.typeId;
  try {
    if (id === 'mythic:kraken_tentacle') {
      addEffect(p, 'water_breathing', 2400, 0);
      addEffect(p, 'night_vision', 600, 0);
    } else if (id === 'mythic:wendigo_heart') {
      addEffect(p, 'strength', 1200, 1);
      addEffect(p, 'speed', 1200, 1);
      addEffect(p, 'night_vision', 1200, 0);
      addEffect(p, 'hunger', 200, 1);
      addEffect(p, 'nausea', 120, 0);
      p.onScreenDisplay.setActionBar('§8Its hunger becomes your strength...');
    }
  } catch (err) { report(err); }
});

// ----------------------------------------------------------- weapon hits ---
world.afterEvents.entityHitEntity.subscribe((ev) => {
  const p = ev.damagingEntity;
  if (!isPlayer(p)) return;
  const victim = ev.hitEntity;
  const id = held(p)?.typeId;
  try {
    if (id === 'mythic:labrys') {
      // sweeping cleave hits everything else in an arc in front of you
      const fwd = forward(p);
      const c = v.add(p.location, v.mul(fwd, 1.8));
      ring(p.dimension, 'minecraft:critical_hit_emitter', c, 1.6, 6, 1);
      for (const o of victims(p, c, 3)) {
        if (o.id === victim.id || isPlayer(o) || o.getComponent('minecraft:tameable')?.isTamed) continue;
        if (o.matches({ families: ['villager'] }) || o.matches({ families: ['irongolem'] })) continue;
        hurt(p, o, 6);
        knock(o, p.location, 0.7, 0.25);
      }
    } else if (id === 'mythic:venomfang') {
      if (victim.matches({ families: ['undead'] })) addEffect(victim, 'wither', 80, 1);
      else addEffect(victim, 'poison', 100, 1);
      addEffect(victim, 'slowness', 60, 0);
      particle(p.dimension, 'minecraft:villager_happy', v.up(victim.location, 1));
    } else if (id === 'mythic:royal_greatsword') {
      particle(p.dimension, 'minecraft:soul_particle', v.up(victim.location, 1));
    }
  } catch (err) { report(err); }
});

// ------------------------------------------------------------- phoenix ---
function findItem(p, id) {
  const inv = p.getComponent('minecraft:inventory')?.container;
  if (!inv) return -1;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === id) return i;
  return -1;
}

world.afterEvents.entityHurt.subscribe((ev) => {
  const p = ev.hurtEntity;
  if (!isPlayer(p)) return;
  try {
    if (p.hasTag('mythic:venom_ward') && (ev.damageSource.cause === EntityDamageCause.wither ||
        ev.damageSource.cause === EntityDamageCause.magic)) {
      for (const id of ['poison', 'wither']) { try { p.removeEffect(id); } catch { /* */ } }
    }
    const h = p.getComponent('minecraft:health');
    if (!h || h.currentValue <= 0 || h.currentValue > 6) return;
    const slot = findItem(p, 'mythic:phoenix_feather');
    if (slot < 0) return;
    const key = `${p.id}:phoenix`;
    if ((cooldowns.get(key) ?? 0) > T.now) return;
    cooldowns.set(key, T.now + 1200);
    const inv = p.getComponent('minecraft:inventory').container;
    const it = inv.getItem(slot);
    if (it.amount > 1) { it.amount -= 1; inv.setItem(slot, it); } else inv.setItem(slot, undefined);
    h.resetToMaxValue();
    addEffect(p, 'regeneration', 200, 1);
    addEffect(p, 'fire_resistance', 600, 0);
    addEffect(p, 'absorption', 400, 1);
    for (const r of [1.5, 3, 4.5]) ring(p.dimension, 'minecraft:basic_flame_particle', p.location, r, r * 8, 0.6);
    particle(p.dimension, 'minecraft:totem_particle', v.up(p.location, 1));
    sound(p.dimension, 'random.totem', p.location, 1, 1.2);
    for (const o of victims(p, p.location, 4.5)) {
      if (isPlayer(o) || o.getComponent('minecraft:tameable')?.isTamed) continue;
      knock(o, p.location, 1.4, 0.4);
      try { o.setOnFire(5, true); } catch { /* */ }
    }
    p.onScreenDisplay.setActionBar('§6A Phoenix Feather bursts into flame - you rise again!');
  } catch (err) { report(err); }
});

// -------------------------------------------------------- passive charms ---
system.runInterval(() => {
  const night = (() => { const t = world.getTimeOfDay(); return t > 12500 && t < 23500; })();
  for (const p of world.getAllPlayers()) {
    try {
      const head = held(p, EquipmentSlot.Head)?.typeId;
      if (head === 'mythic:kings_crown') {
        // long duration: refreshing health boost too often would clip the bonus hearts
        if (!p.hasTag('mythic:crowned')) p.addTag('mythic:crowned');
        ensure(p, 'health_boost', 1, 600, 12000);
        ensure(p, 'resistance', 0);
        particle(p.dimension, 'minecraft:soul_particle', v.up(p.location, 2.3));
      } else if (p.hasTag('mythic:crowned')) {
        p.removeTag('mythic:crowned');
        for (const id of ['health_boost', 'resistance']) { try { p.removeEffect(id); } catch { /* */ } }
      }
      if (holds(p, 'mythic:cyclops_eye')) ensure(p, 'night_vision', 0, 260, 500);
      if (holds(p, 'mythic:abyssal_pearl') && p.isInWater) {
        ensure(p, 'conduit_power', 0);
        ensure(p, 'resistance', 0);
      }
      if (holds(p, 'mythic:griffin_feather')) {
        ensure(p, 'jump_boost', 0);
        if (!p.isOnGround && p.getVelocity().y < -0.6 && !p.isSneaking) addEffect(p, 'slow_falling', 40, 0, false);
      }
      if (holds(p, 'mythic:centaur_hoof')) {
        ensure(p, 'speed', 0);
        ensure(p, 'jump_boost', 0);
      }
      if (holds(p, 'mythic:wendigo_antler') && night) {
        ensure(p, 'speed', 0);
        ensure(p, 'strength', 0);
      }
      if (p.hasTag('mythic:venom_ward')) {
        for (const id of ['poison', 'wither']) { try { if (p.getEffect(id)) p.removeEffect(id); } catch { /* */ } }
      }
    } catch (err) { report(err); }
  }
  if (cooldowns.size > 500) for (const [k, t] of cooldowns) if (t < T.now) cooldowns.delete(k);
}, 20);

