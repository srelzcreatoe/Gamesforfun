import { Dimension, Entity, EntityDamageCause, Player, system, Vector3, world } from '@minecraft/server';
import { progress, quest } from './bus';
import { doomWinsScene, villainIntro } from './cinema';
import { clearSlot, floorUnder, frac, holdCourt, keepBoss, say, SUBDUED } from './court';
import { data, save, wdata } from './data';
import { BATTLE_DIM, CITY_DIM } from './dims';
import { beginIncursionSaga, exitCity, INFO, inCity, openRiftNear, riftNear, setDoomCheck, toWorld } from './incursion';
import { flashLine, LINE_ZAP } from './lines';
import {
  actionbar, cmd, effect, particle, players, psound, rand, safe, sound, tell, title, V, valid,
} from './util';

/**
 * Saga 6, Doomsday: Doom's machines arrive in your world, his siphons drain it, his witch guards the
 * last one, and the trail ends in the ruined city, where the heart of what's left is beating. You
 * hold it together with two old enemies - and Doom takes it anyway.
 *
 * Everything here is driven by who is on which step (quest.kind), once a second, so a death, a
 * rejoin or a reload can't break it: whatever the step needs is put back.
 */
const SAGA = 6;
const ORBIT = 'spidey:siphon'; // player property: where this player's next siphon stands

const on = (kind: string): Player[] => players().filter((p) => valid(p) && quest.kind(p) === kind);
const deadPlayer = (p: Player) => (safe(() => p.getComponent('minecraft:health')?.currentValue) ?? 1) <= 0;

/** A spot on open ground between minR and maxR blocks from the player. */
export function groundNear(p: Player, minR: number, maxR: number): Vector3 | undefined {
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = rand(minR, maxR);
    const x = Math.floor(p.location.x + Math.cos(a) * r) + 0.5;
    const z = Math.floor(p.location.z + Math.sin(a) * r) + 0.5;
    const top = safe(() => p.dimension.getTopmostBlock({ x, z }, Math.floor(p.location.y) + 24));
    if (!top || top.isLiquid || Math.abs(top.location.y - p.location.y) > 22) continue;
    return { x, y: top.location.y + 1, z };
  }
  return undefined;
}

/** A Doombot drops out of the sky: a burning streak, a marked landing spot, a crater of light. */
export function dropBot(dim: Dimension, at: Vector3, tag: string) {
  particle(dim, 'spidey:telegraph', V.add(at, { x: 0, y: 0.1, z: 0 }));
  const lean = { x: rand(-14, 14), y: 38, z: rand(-14, 14) };
  for (let i = 0; i <= 14; i++) {
    system.runTimeout(() => {
      const q = V.add(at, V.mul(lean, 1 - i / 14));
      particle(dim, 'spidey:meteor_trail', q);
      particle(dim, 'spidey:doom_spark', q);
      if (i === 4) sound(dim, 'spidey.whoosh', at, 1.4, 0.6);
      if (i < 14) return;
      const bot = safe(() => dim.spawnEntity('spidey:doombot', at));
      if (!bot) return;
      safe(() => bot.addTag(tag));
      safe(() => bot.setProperty('spidey:anim', 5));
      system.runTimeout(() => valid(bot) && safe(() => bot.setProperty('spidey:anim', 0)), 12);
      particle(dim, 'spidey:shockwave', at);
      particle(dim, 'spidey:force_burst', V.add(at, { x: 0, y: 1, z: 0 }));
      sound(dim, 'spidey.heavy_impact', at, 1.3, 0.8);
      sound(dim, 'spidey.doom_step', at, 1.4, 0.8);
    }, i + 8);
  }
}

function botsNear(dim: Dimension, at: Vector3, r: number): Entity[] {
  return (safe(() => dim.getEntities({ type: 'spidey:doombot', location: at, maxDistance: r }), []) ?? []).filter(valid);
}

/** The first two chapters happen under your own sky. */
function atHome(p: Player): boolean {
  return p.dimension.id !== CITY_DIM && p.dimension.id !== BATTLE_DIM;
}

// ------------------------------------------------------------------ 1. the machines
const nextBot = new Map<string, number>();

function tickBots(t: number) {
  for (const p of on('doombot')) {
    if (deadPlayer(p)) continue;
    if (!atHome(p)) {
      if (t % 100 === 0) actionbar(p, '§7The Doombots are falling on your own world. Go home first.');
      continue;
    }
    const want = Math.min(3, 8 - Math.floor(quest.at(p).prog)) - botsNear(p.dimension, p.location, 48).length;
    if (want <= 0 || t < (nextBot.get(p.id) ?? 0)) continue;
    const at = groundNear(p, 8, 16);
    nextBot.set(p.id, t + (at ? 70 : 100));
    if (at) dropBot(p.dimension, at, 'spidey_story');
    else actionbar(p, '§7Get out in the open: the machines are looking for you.');
  }
}

// ------------------------------------------------------------------ 2. the siphons
interface Spot { x: number; y: number; z: number; dim: string }

function spotOf(p: Player): Spot | undefined {
  const raw = safe(() => p.getDynamicProperty(ORBIT));
  if (typeof raw !== 'string') return undefined;
  return safe(() => JSON.parse(raw) as Spot);
}

function setSpot(p: Player, s: Spot | undefined) {
  safe(() => p.setDynamicProperty(ORBIT, s ? JSON.stringify(s) : undefined));
}

const siphonAt = new Map<string, number>(); // when this player's siphon was last (re)built

function siphonNear(dim: Dimension, at: Vector3, r = 8): Entity | undefined {
  return (safe(() => dim.getEntities({ type: 'spidey:siphon', location: at, maxDistance: r }), []) ?? [])[0];
}

function tickSiphons(t: number) {
  for (const p of on('siphon')) {
    if (deadPlayer(p) || !atHome(p)) continue;
    const dim = p.dimension;
    let s = spotOf(p);
    // (too far away, another dimension: the next one is raised closer to you)
    if (!s || s.dim !== dim.id || Math.hypot(s.x - p.location.x, s.z - p.location.z) > 260) {
      const at = groundNear(p, 36, 58) ?? groundNear(p, 18, 32);
      if (!at) {
        actionbar(p, '§7No open ground for the siphon here. Head somewhere open.');
        continue;
      }
      s = { ...at, dim: dim.id };
      setSpot(p, s);
      tell(p, '§2Reality Siphon§f detected. §7Follow the ➤ on the sidebar, or the green light in the sky.');
      psound(p, 'spidey.horn', 0.7, 1.2);
    }
    const d = Math.hypot(s.x - p.location.x, s.z - p.location.z);
    // its light can be seen from far away
    if (d < 90) for (let y = 3; y < 44; y += 4) particle(dim, 'spidey:siphon_beam', { x: s.x, y: s.y + y, z: s.z });
    if (d > 32) continue;
    let e = siphonNear(dim, s);
    if (!e) {
      if (t - (siphonAt.get(p.id) ?? -999) < 60) continue;
      siphonAt.set(p.id, t);
      const g = floorUnder(dim, V.add(s, { x: 0, y: 6, z: 0 }), 24) ?? s;
      e = safe(() => dim.spawnEntity('spidey:siphon', g));
      if (!e) continue;
      setSpot(p, { x: g.x, y: g.y, z: g.z, dim: dim.id });
      safe(() => { e!.nameTag = '§2Reality Siphon'; });
      particle(dim, 'spidey:force_ring', V.add(g, { x: 0, y: 0.2, z: 0 }));
      sound(dim, 'spidey.force', g, 1.6, 0.6);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        const at = floorUnder(dim, { x: g.x + Math.cos(a) * 5, y: g.y + 3, z: g.z + Math.sin(a) * 5 }, 16);
        if (at) dropBot(dim, at, 'spidey_story');
      }
      tell(p, '§fIts shield feeds on its guards. §7Break the §2Doombots§7, then the siphon.');
      continue;
    }
    if (t - (siphonAt.get(p.id) ?? -999) < 60) continue; // its guards are still landing
    siphonAt.delete(p.id);
    const guards = botsNear(dim, e.location, 26).length;
    const up = guards > 0;
    if (safe(() => e!.getProperty('spidey:shield')) !== up) {
      safe(() => e!.setProperty('spidey:shield', up));
      if (!up) {
        sound(dim, 'spidey.shield_break', e.location, 1.6, 1);
        particle(dim, 'spidey:force_burst', V.add(e.location, { x: 0, y: 1.4, z: 0 }));
        title(p, '', '§aShield down. Smash the siphon!', 46);
      }
    }
    if (up) for (const b of botsNear(dim, e.location, 26)) flashLine(dim, 16, LINE_ZAP, () => (valid(b) && valid(e) ? { at: V.add(b.location, { x: 0, y: 1.3, z: 0 }), to: V.add(e.location, { x: 0, y: 1.8, z: 0 }) } : undefined), 4);
  }
}

// ------------------------------------------------------------------ 3. Morwenna
let witchHome: { dim: string; at: Vector3 } | undefined;

function tickWitch() {
  const hunters = on('witch').filter((p) => atHome(p) && !deadPlayer(p));
  if (!hunters.length) return;
  const lead = hunters[0];
  if (!witchHome) {
    // she may still be standing there from before a reload
    const e = (safe(() => lead.dimension.getEntities({ type: 'spidey:witch', location: lead.location, maxDistance: 80 }), []) ?? [])[0];
    if (e) witchHome = { dim: lead.dimension.id, at: { ...e.location } };
  }
  if (!witchHome || !hunters.some((p) => p.dimension.id === witchHome!.dim && V.dist(p.location, witchHome!.at) < 90)) {
    const at = groundNear(lead, 14, 22);
    if (!at) {
      actionbar(lead, '§7She is waiting under the open sky.');
      return;
    }
    witchHome = { dim: lead.dimension.id, at };
  }
  const dim = world.getDimension(witchHome.dim);
  keepBoss('witch', dim, 'spidey:witch', witchHome.at, {
    near: 44, leash: 30, hunters, arrive: (e, first) => {
      particle(dim, 'spidey:shockwave_dark', e.location);
      sound(dim, 'spidey.rift', e.location, 1.6, 0.7);
      if (!first) {
        say(e, 'You came back. The page said you would.');
        return;
      }
      holdCourt(e, 146);
      system.runTimeout(() => {
        for (const p of hunters) {
          if (valid(p) && valid(e)) {
            villainIntro(p, e, 'Morwenna', 'The witch who reads the last page first',
              'He told me you would come. He told me how it ends, too.', () => undefined);
          }
        }
      }, 4);
    },
  });
}

// ------------------------------------------------------------------ 5. the World Heart
const HEART = (): Vector3 => V.add(toWorld(INFO.arena), { x: 0.5, y: 0, z: 0.5 });
interface Fight { wave: number; hp: number; left: number; nextDrop: number; pauseUntil: number; low: boolean }
let fight: Fight | undefined;
let endingUntil = 0;

/** In the ruined city for the last two chapters of Doomsday. */
function inDoomCity(p: Player): boolean {
  const q = quest.at(p);
  return q.saga === SAGA && q.obj >= 4 && inCity(p);
}
setDoomCheck(() => players().some((p) => valid(p) && quest.at(p).saga === SAGA && quest.at(p).obj >= 3 && inCity(p)));

const FRIENDS: { v: number; name: string; hello: string }[] = [
  { v: 2, name: '§eWolverine', hello: 'You look like hell, kid. Good. Means you\'re paying attention.' },
  { v: 3, name: '§cDeadpool', hello: 'Team-up! I\'m contractually obligated to say I was never really a villain.' },
];
const friendNext = new Map<string, number>();

function heartEntity(dim: Dimension): Entity | undefined {
  return (safe(() => dim.getEntities({ type: 'spidey:world_heart', location: HEART(), maxDistance: 12 }), []) ?? [])[0];
}

function friends(dim: Dimension): Entity[] {
  return (safe(() => dim.getEntities({ type: 'spidey:echo_spider' }), []) ?? []).filter(valid);
}

function clearCity() {
  const dim = world.getDimension(CITY_DIM);
  for (const type of ['spidey:world_heart', 'spidey:echo_spider', 'spidey:doombot', 'spidey:doom']) {
    for (const e of safe(() => dim.getEntities({ type }), []) ?? []) {
      particle(dim, 'spidey:force_burst', V.add(e.location, { x: 0, y: 1, z: 0 }));
      safe(() => e.remove());
    }
  }
  fight = undefined;
  clearSlot('doom');
}

let cleared = false;
function tickHeart(t: number) {
  const here = players().filter((p) => valid(p) && inDoomCity(p));
  if (!here.length) {
    if (!cleared && t > endingUntil) {
      clearCity();
      cleared = true;
    }
    return;
  }
  cleared = false;
  if (t < endingUntil) return;
  const dim = world.getDimension(CITY_DIM);
  const heartPos = HEART();
  const near = here.filter((p) => V.dist(p.location, heartPos) < 34 && !deadPlayer(p));
  if (here.some((p) => V.dist(p.location, heartPos) < 60) && !heartEntity(dim)) {
    const g = floorUnder(dim, V.add(heartPos, { x: 0, y: 4, z: 0 })) ?? heartPos;
    const h = safe(() => dim.spawnEntity('spidey:world_heart', g));
    if (h) safe(() => { h.nameTag = '§aThe World Heart'; });
  }
  const heart = heartEntity(dim);
  if (near.length && heart) ensureFriends(dim, near);
  tickFriends(dim, t);
  if (heart && t % 20 === 0) particle(dim, 'spidey:heart_glow', V.add(heart.location, { x: 0, y: 1, z: 0 }));

  const defenders = near.filter((p) => quest.kind(p) === 'heart_wave');
  if (defenders.length && heart) tickWave(dim, heart, defenders, t);
  const fighters = here.filter((p) => quest.kind(p) === 'doom_down');
  if (fighters.length && heart) tickDoomFight(dim, heart, fighters);
}

function ensureFriends(dim: Dimension, near: Player[]) {
  const have = new Set(friends(dim).map((e) => safe(() => e.getProperty('spidey:variant'))));
  for (const f of FRIENDS) {
    if (have.has(f.v)) continue;
    const at = floorUnder(dim, V.add(HEART(), { x: f.v === 2 ? -4 : 4, y: 3, z: 3 })) ?? HEART();
    const e = safe(() => dim.spawnEntity('spidey:echo_spider', at));
    if (!e) continue;
    safe(() => e.setProperty('spidey:variant', f.v));
    safe(() => { e.nameTag = f.name; });
    particle(dim, 'spidey:echo_arrive', V.add(at, { x: 0, y: 1, z: 0 }));
    sound(dim, f.v === 2 ? 'spidey.snikt' : 'spidey.teleport', at, 1.2, 1);
    system.runTimeout(() => near.forEach((p) => valid(p) && safe(() => p.sendMessage(`${f.name}§f: "${f.hello}"`))), 20 + f.v * 24);
  }
}

/** Your two allies: they stay near the heart and make their hits count. */
function tickFriends(dim: Dimension, t: number) {
  const home = HEART();
  for (const e of friends(dim)) {
    if (V.dist(e.location, home) > 22) {
      particle(dim, 'spidey:glitch', V.add(e.location, { x: 0, y: 1, z: 0 }));
      safe(() => e.teleport(floorUnder(dim, V.add(home, { x: rand(-5, 5), y: 3, z: rand(-5, 5) })) ?? home));
    }
    if ((friendNext.get(e.id) ?? 0) > t) continue;
    const logan = safe(() => e.getProperty('spidey:variant')) === 2;
    const reach = logan ? 3.6 : 16;
    const foe = (safe(() => dim.getEntities({ families: ['spidey_doom'], location: e.location, maxDistance: reach, closest: 1, excludeTags: [SUBDUED] }), []) ?? [])[0];
    if (!foe) continue;
    friendNext.set(e.id, t + (logan ? 24 : 34) + Math.floor(rand(0, 14)));
    const body = V.add(foe.location, { x: 0, y: 1.2, z: 0 });
    safe(() => e.teleport(e.location, { facingLocation: body }));
    safe(() => e.setProperty('spidey:anim', logan ? 9 : 14));
    system.runTimeout(() => valid(e) && safe(() => e.setProperty('spidey:anim', 0)), 12);
    if (logan) {
      particle(dim, 'spidey:claw_slash', body);
      sound(dim, 'spidey.slash', body, 1, 0.9);
    } else {
      particle(dim, 'spidey:muzzle', V.add(e.location, { x: 0, y: 1.4, z: 0 }));
      particle(dim, 'spidey:hit_spark', body);
      sound(dim, 'spidey.gunshot', e.location, 0.8, 1);
    }
    safe(() => foe.applyDamage(logan ? 9 : 6, { cause: EntityDamageCause.entityAttack, damagingEntity: e }));
  }
}

function tickWave(dim: Dimension, heart: Entity, team: Player[], t: number) {
  const wave = Math.min(...team.map((p) => Math.floor(quest.at(p).prog))) + 1;
  if (!fight || fight.wave !== wave) {
    fight = { wave, hp: Math.min(100, (fight?.hp ?? 100) + 30), left: 3 + wave, nextDrop: 0, pauseUntil: t + 70, low: false };
    for (const p of team) {
      title(p, `§a§lWAVE ${wave}/3`, '§fKeep them off the World Heart', 50);
      psound(p, 'spidey.horn', 0.8, 0.9 + wave * 0.08);
    }
    return;
  }
  if (t < fight.pauseUntil) return;
  const home = heart.location;
  if (fight.left > 0 && t >= fight.nextDrop) {
    const a = Math.random() * Math.PI * 2;
    const at = floorUnder(dim, { x: home.x + Math.cos(a) * 11, y: home.y + 6, z: home.z + Math.sin(a) * 11 }, 18);
    fight.nextDrop = t + 34 - wave * 4;
    if (at) {
      fight.left--;
      dropBot(dim, at, 'spidey_story');
      fight.pauseUntil = Math.max(fight.pauseUntil, t);
      lastDrop = t;
    }
  }
  const bots = botsNear(dim, home, 40);
  const draining = bots.filter((b) => V.dist(b.location, home) < 4.6);
  if (draining.length) {
    fight.hp = Math.max(0, fight.hp - draining.length * 0.6);
    for (const b of draining) flashLine(dim, 8, LINE_ZAP, () => (valid(b) ? { at: V.add(b.location, { x: 0, y: 1.3, z: 0 }), to: V.add(home, { x: 0, y: 1.2, z: 0 }) } : undefined), 3);
    if (t % 20 === 0) sound(dim, 'spidey.core_hum', home, 1.2, 1.4);
    if (fight.hp < 40 && !fight.low) {
      fight.low = true;
      for (const p of team) title(p, '', '§cThe heart is failing! Get them off it!', 46);
    }
  }
  if (fight.hp <= 0) {
    for (const b of bots) {
      particle(dim, 'spidey:force_burst', V.add(b.location, { x: 0, y: 1, z: 0 }));
      safe(() => b.remove());
    }
    particle(dim, 'spidey:force_ring', V.add(home, { x: 0, y: 0.3, z: 0 }));
    sound(dim, 'spidey.shield_break', home, 2, 0.6);
    fight = { wave, hp: 100, left: 3 + wave, nextDrop: 0, pauseUntil: t + 100, low: false };
    for (const p of team) {
      title(p, '§c§lHEART OVERLOAD', '§fIt threw them back. Hold the line again.', 60);
      tell(p, '§eWolverine:§f "On your feet. We go again."');
    }
    return;
  }
  // (bots take a moment to land after they were called down)
  if (fight.left <= 0 && !bots.length && t - lastDrop > 40) {
    particle(dim, 'spidey:cosmic_spark', V.add(home, { x: 0, y: 1.4, z: 0 }));
    sound(dim, 'spidey.cine_hit', home, 1.2, 1.2);
    const said = ['§cDeadpool:§f "That\'s one! Do we get a jingle? We should get a jingle."',
      '§eWolverine:§f "They\'re testing us. The real thing\'s still up there."',
      '§eWolverine:§f "...You smell that? Ozone. And cheap theatrics. He\'s here."'];
    for (const p of team) {
      safe(() => p.sendMessage(said[Math.min(2, wave - 1)]));
      progress(p, 'heart_wave');
    }
  }
}
let lastDrop = 0;

// ------------------------------------------------------------------ 6. Doom
function tickDoomFight(dim: Dimension, heart: Entity, fighters: Player[]) {
  const home = V.add(heart.location, { x: 0, y: 0, z: -7 });
  const e = keepBoss('doom', dim, 'spidey:doom', home, {
    near: 30, leash: 24, hunters: fighters.filter((p) => !deadPlayer(p)), arrive: (d, first) => {
      particle(dim, 'spidey:force_ring', V.add(d.location, { x: 0, y: 0.2, z: 0 }));
      particle(dim, 'spidey:doom_rune', V.add(d.location, { x: 0, y: 0.1, z: 0 }));
      sound(dim, 'spidey.doom_hit', d.location, 2, 1);
      if (!first) {
        say(d, 'Again? Very well. Doom has time. You do not.');
        return;
      }
      holdCourt(d, 146);
      system.runTimeout(() => {
        for (const p of fighters) {
          if (valid(p) && valid(d)) {
            villainIntro(p, d, 'Doctor Doom', 'Sovereign of the last two universes',
              'Step away from it, child. One of us knows what it is for.', () => undefined);
          }
        }
      }, 4);
    },
  });
  if (e && frac(e) <= 0.15) doomFalls(e);
}

/** Called when Doom takes damage: at 15% he stops the fight himself. */
export function onDoomHurt(e: Entity) {
  if (e.dimension.id !== CITY_DIM || system.currentTick < endingUntil) return;
  if (frac(e) <= 0.15 && on('doom_down').some((p) => inCity(p))) doomFalls(e);
}

function doomFalls(e: Entity | undefined) {
  const t = system.currentTick;
  if (t < endingUntil) return;
  endingUntil = t + 380;
  const dim = world.getDimension(CITY_DIM);
  if (e && valid(e)) {
    safe(() => e.addTag(SUBDUED));
    safe(() => e.setProperty('spidey:anim', 20));
    effect(e, 'slowness', 400, 255, false);
    effect(e, 'weakness', 400, 9, false);
  }
  for (const b of botsNear(dim, HEART(), 60)) safe(() => b.remove());
  const heart = heartEntity(dim)?.location ?? HEART();
  const team = on('doom_down').filter((p) => inCity(p));
  for (const p of team) {
    doomWinsScene(p, e, heart, friends(dim), () => {
      if (!valid(p)) return;
      const d = data(p);
      d.stats.bosses++;
      save(p);
      exitCity(p);
      system.runTimeout(() => {
        if (!valid(p)) return;
        tell(p, '§7You wake up at home. The clocks have all stopped at the same second, and the stars are in the wrong places.');
        progress(p, 'doom_down');
      }, 40);
    });
  }
}

// ------------------------------------------------------------------ hooks
/** The rift to the ruined city, for the later chapters (you died, left, or never got there). */
export function ensureDoomRift(p: Player) {
  if (inCity(p) || riftNear(p) || deadPlayer(p)) return;
  if (wdata().cityBuilt) openRiftNear(p, undefined, '§2§lDOOMSDAY', '§fThe rift is open. The heart is on the other side.');
  else beginIncursionSaga(p);
}

const nextRift = new Map<string, number>();

/** Every 10 ticks. */
export function tickDoomsday() {
  const t = system.currentTick;
  const any = players().some((p) => valid(p) && quest.at(p).saga === SAGA);
  if (t % 200 === 0) sweepStrays();
  if (!any) {
    if (!cleared && t > endingUntil) {
      clearCity();
      cleared = true;
    }
    return;
  }
  if (t % 20 === 0) {
    tickBots(t);
    tickSiphons(t);
    tickWitch();
    // back at home in the middle of the last chapters: a rift opens again a few seconds later
    for (const p of [...on('heart_wave'), ...on('doom_down')]) {
      if (inCity(p) || deadPlayer(p) || t < endingUntil) {
        nextRift.set(p.id, t + 120);
        continue;
      }
      if (t < (nextRift.get(p.id) ?? (nextRift.set(p.id, t + 120), t + 120))) continue;
      nextRift.set(p.id, t + 400);
      ensureDoomRift(p);
    }
  }
  tickHeart(t);
}

/** Doombots nobody is fighting any more fall apart instead of haunting the world. */
function sweepStrays() {
  for (const id of ['overworld', 'nether', 'the_end']) {
    const dim = safe(() => world.getDimension(id));
    if (!dim) continue;
    for (const type of ['spidey:doombot', 'spidey:siphon', 'spidey:witch']) {
      for (const e of safe(() => dim.getEntities({ type }), []) ?? []) {
        if (type !== 'spidey:siphon' && !e.hasTag('spidey_story') && !e.hasTag('spidey_minion')) continue;
        const wanted = players().some((p) => valid(p) && p.dimension.id === e.dimension.id && V.dist(p.location, e.location) < 120 && quest.at(p).saga === SAGA);
        if (wanted) continue;
        particle(dim, 'spidey:force_burst', V.add(e.location, { x: 0, y: 1, z: 0 }));
        safe(() => e.remove());
      }
    }
  }
}

/** Called from the global death handler: kills count for everyone on the step who is nearby. */
export function onDoomDeath(type: string, where: Vector3, dim: Dimension) {
  const near = (kind: string, r: number) => on(kind).filter((p) => p.dimension.id === dim.id && V.dist(p.location, where) < r);
  if (type === 'spidey:doombot') {
    particle(dim, 'spidey:doom_spark', V.add(where, { x: 0, y: 1, z: 0 }));
    particle(dim, 'spidey:fx_metal', V.add(where, { x: 0, y: 0.8, z: 0 }));
    for (const p of near('doombot', 56)) progress(p, 'doombot');
  } else if (type === 'spidey:siphon') {
    particle(dim, 'spidey:force_ring', V.add(where, { x: 0, y: 0.3, z: 0 }));
    particle(dim, 'spidey:fx_fireball', V.add(where, { x: 0, y: 1.4, z: 0 }));
    particle(dim, 'spidey:cosmic_spark', V.add(where, { x: 0, y: 1.4, z: 0 }));
    sound(dim, 'spidey.nova', where, 1.4, 1.3);
    for (const p of near('siphon', 72)) {
      cmd(p, 'camerashake add @s 0.35 0.5 positional');
      setSpot(p, undefined);
      siphonAt.delete(p.id);
      progress(p, 'siphon');
    }
  } else if (type === 'spidey:witch') {
    witchHome = undefined;
    clearSlot('witch');
    particle(dim, 'spidey:shockwave_dark', where);
    particle(dim, 'spidey:cosmic_nova', V.add(where, { x: 0, y: 1, z: 0 }));
    sound(dim, 'spidey.echo', where, 1.6, 0.5);
    for (const p of near('witch', 110)) {
      safe(() => p.sendMessage('§dMorwenna:§f "This... is not the page I read..."'));
      const d = data(p);
      d.stats.bosses++;
      save(p);
      progress(p, 'witch');
    }
  } else if (type === 'spidey:doom' && dim.id === CITY_DIM) {
    doomFalls(undefined);
  }
}

/** Where the current step is (the sidebar arrow). */
export function doomTarget(p: Player, kind: string | undefined): { name: string; at: Vector3 } | undefined {
  if (kind === 'siphon') {
    const s = spotOf(p);
    return s && s.dim === p.dimension.id ? { name: 'Siphon', at: s } : undefined;
  }
  if (kind === 'witch' && witchHome && witchHome.dim === p.dimension.id) return { name: 'Morwenna', at: witchHome.at };
  if ((kind === 'heart_wave' || kind === 'doom_down') && inCity(p)) return { name: 'World Heart', at: HEART() };
  return undefined;
}

/** Extra sidebar lines while the heart is under attack. */
export function heartLines(p: Player): string[] {
  if (!fight || quest.kind(p) !== 'heart_wave' || !inCity(p)) return [];
  const n = Math.max(0, Math.min(10, Math.round(fight.hp / 10)));
  const c = fight.hp > 60 ? '§a' : fight.hp > 30 ? '§e' : '§c';
  return [`§a§lHEART §r${c}${'|'.repeat(n)}§8${'|'.repeat(10 - n)} §f${Math.ceil(fight.hp)}%`];
}

/** A fresh run of the saga. */
export function resetDoomsday(p: Player) {
  setSpot(p, undefined);
  siphonAt.delete(p.id);
  nextBot.delete(p.id);
  witchHome = undefined;
  clearSlot('witch');
  clearSlot('doom');
  fight = undefined;
}

export function dropDoomsday(id: string) {
  siphonAt.delete(id);
  nextBot.delete(id);
  nextRift.delete(id);
}
