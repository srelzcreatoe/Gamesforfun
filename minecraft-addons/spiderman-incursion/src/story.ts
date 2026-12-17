import { Dimension, ItemStack, Player, system, Vector3, world } from '@minecraft/server';
import { onProgress, progress, Progress } from './bus';
import { data, PData, save } from './data';
import { meteorImpact, meteorScene } from './cinema';
import { ensureAbilities } from './abilities';
import { giveItemOnce, giveOrganicWebs, grantPowers } from './mutation';
import { victoryStinger } from './music';
import { addXp, bonusPoints } from './stats';
import { giveSuit, SuitId, worn } from './suits';
import {
  cmd, particle, psound, rand, randInt, safe, sound, tell, title, V, valid, yawDir,
} from './util';
import { beginIncursionSaga } from './incursion';

export interface Objective {
  text: string;
  goal: number;
  kind: Progress | 'have' | 'wear' | 'stage';
  item?: string[];
  suits?: SuitId[];
  hint: string;
  start?: (p: Player, d: PData) => void;
}

export interface Saga {
  id: number;
  title: string;
  tag: string;
  icon: string;
  intro: string;
  objectives: Objective[];
  reward: string;
  give: (p: Player) => void;
  requires: number[];
}

function give(p: Player, id: string, n = 1) {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  const left = inv?.addItem(new ItemStack(id, n));
  if (left) p.dimension.spawnItem(left, p.location);
}

export const SAGAS: Saga[] = [
  {
    id: 1, title: 'With Great Power', tag: 'Origin', icon: 'textures/spidey/items/altered_spider_jar',
    intro: 'A genetics lab across town lost a jar last night. Something small, red and blue is loose in ' +
      'your neighbourhood, and it bites.',
    requires: [],
    objectives: [
      {
        text: 'Get bitten by the Altered Spider', goal: 1, kind: 'bitten',
        hint: 'One escaped spider is crawling near you. Let it bite you (or drink an Arachnid Hormone).',
        start: (p, d) => {
          if (d.powers) return;
          spawnNear(p, 'spidey:altered_spider', 10, 16);
          tell(p, '§fYour Spider Wheel picks up a lab alert: §c"Specimen 42 escaped."§f It\'s close.');
        },
      },
      {
        text: 'Point-launch 3 times', goal: 3, kind: 'zip',
        hint: 'Your abilities are in your hotbar. Look at a high spot, then SNEAK + use Web Swing to launch there.',
      },
      {
        text: 'Web-swing 150 blocks', goal: 150, kind: 'swing',
        hint: 'Select Web Swing and HOLD use: you swing, and keep chaining while you hold. Let go to fling forward.',
      },
      {
        text: 'Stop 5 Variant Thugs', goal: 5, kind: 'thug',
        hint: 'A few just appeared near you. Spider Strike dashes in and hits; keep using it for a full combo.',
        start: (p) => {
          for (let i = 0; i < 3; i++) spawnNear(p, 'spidey:thug', 12, 20);
          tell(p, '§fScanner: §cthree armed thugs§f flickering in from another universe. Go!');
        },
      },
      {
        text: 'Suit up: wear a full Homemade or Classic suit', goal: 1, kind: 'wear', suits: ['homemade', 'classic'],
        hint: 'You got the Homemade Suit when you were bitten. Spider Wheel > Suits puts it on.',
      },
    ],
    reward: 'Classic Suit, +3 stat points, Web Shooters, 4 Wheat Cakes',
    give: (p) => {
      giveSuit(p, 'classic');
      bonusPoints(p, 3);
      giveItemOnce(p, 'spidey:web_shooter');
      give(p, 'spidey:wheat_cakes', 4);
    },
  },
  {
    id: 2, title: 'Back in Black', tag: 'Symbiote', icon: 'textures/spidey/items/symbiote_sample',
    intro: 'A meteor is falling toward your world. Whatever is riding it is alive, hungry for a host, and it ' +
      'likes you.',
    requires: [1],
    objectives: [
      {
        text: 'Investigate the meteor crash', goal: 1, kind: 'meteor_found',
        hint: 'Look up! Follow the smoke trail to the crater.',
        start: (p) => startMeteor(p),
      },
      {
        text: 'Let the symbiote bond with you', goal: 1, kind: 'bond',
        hint: 'The black goo crawls toward you. Stand still and let it touch you.',
      },
      {
        text: 'Defeat 10 hostile mobs in the Black Suit', goal: 10, kind: 'kill_black',
        hint: 'The suit makes you strong. Too strong? Watch the corruption meter.',
      },
      {
        text: 'Break free: ring the church bell', goal: 1, kind: 'bell_venom',
        hint: 'A bell tower rose nearby. Climb it and ring the bell (interact) while wearing the suit.',
        start: (p) => buildBellTower(p),
      },
      {
        text: 'Defeat Venom', goal: 1, kind: 'venom_dead',
        hint: 'The symbiote found a new host. Ring the bell again to stun Venom!',
      },
    ],
    reward: 'Symbiote Suit (keep it!), the Symbiote ability, +3 stat points, 3 Symbiote Samples',
    give: (p) => {
      giveSuit(p, 'black');
      ensureAbilities(p);
      bonusPoints(p, 3);
      give(p, 'spidey:symbiote_sample', 3);
    },
  },
  {
    id: 3, title: 'Brand New Day', tag: 'Mutation', icon: 'textures/spidey/items/arachnid_hormone',
    intro: 'Something is wrong with your DNA. The arachnid hormones are taking over the human ones: new ' +
      'powers, organic webbing, and episodes nobody can explain. Time to find a cure without losing who you are.',
    requires: [1],
    objectives: [
      {
        text: 'Reach mutation stage 2 (drink the Arachnid Hormone)', goal: 2, kind: 'stage',
        hint: 'Drink the vial Spider-OS just synthesised for you.',
        start: (p, d) => give(p, 'spidey:arachnid_hormone', d.hormone >= 1 ? 1 : 2),
      },
      {
        text: 'Use your Organic Webs 25 times', goal: 25, kind: 'organic_web',
        hint: 'Your Web Swing and Web Shot are organic now: swing, launch or shoot 25 times.',
        start: (p, d) => {
          if (d.hormone >= 2) ensureAbilities(p);
        },
      },
      {
        text: 'Survive a mutation episode', goal: 1, kind: 'episode',
        hint: 'Your instability is spiking. Ride it out — or keep swinging until it hits.',
        start: (p, d) => {
          d.instability = Math.max(d.instability, 99.6);
          save(p);
        },
      },
      {
        text: 'Stabilise: drink a Suppressant Serum', goal: 1, kind: 'suppress',
        hint: 'Craft it: Spider DNA + honey bottle + golden carrot. (You were given some DNA.)',
        start: (p) => give(p, 'spidey:spider_dna', 2),
      },
      {
        text: 'Brand new day: defeat 8 hostile mobs', goal: 8, kind: 'kill',
        hint: 'Patrol the night. Your city needs you.',
      },
    ],
    reward: 'Brand New Day Suit, +3 stat points, 2 Suppressant Serums',
    give: (p) => {
      giveSuit(p, 'bnd');
      bonusPoints(p, 3);
      give(p, 'spidey:hormone_suppressant', 2);
    },
  },
  {
    id: 4, title: 'Incursion', tag: 'Multiverse', icon: 'textures/spidey/ui/icons/rift',
    intro: 'Two Earths are colliding. A rift has torn open, and on the other side is a ruined New York from ' +
      'another universe — the home of a different, older Spider-Man. Two unstoppable mercenaries are guarding ' +
      'the thing causing it.',
    requires: [1],
    objectives: [
      {
        text: 'Enter the incursion rift', goal: 1, kind: 'rift_enter',
        hint: 'A rift is opening near you. Walk into it.',
        start: (p) => beginIncursionSaga(p),
      },
      {
        text: 'Collect 3 Echo Fragments', goal: 3, kind: 'echo',
        hint: 'Echoes glow at the Church (west), the Train (north-east) and the House in Queens (south-east).',
      },
      {
        text: 'Find the Incursion Core', goal: 1, kind: 'arena',
        hint: 'Head for the construction site in the south-east, under the glowing crystal.',
      },
      {
        text: 'Defeat Deadpool and Wolverine', goal: 2, kind: 'bosses_dead',
        hint: 'Webs slow them down. They heal if you give them time.',
      },
      {
        text: 'Destroy the Incursion Core', goal: 1, kind: 'core_dead',
        hint: 'With its guardians gone the core\'s shield is down. Hit it!',
      },
    ],
    reward: 'Multiverse Suit, +5 stat points, 4 Incursion Shards, rift travel',
    give: (p) => {
      giveSuit(p, 'multiverse');
      bonusPoints(p, 5);
      give(p, 'spidey:incursion_shard', 4);
    },
  },
];

export const SAGA_BY_ID: Record<number, Saga> = Object.fromEntries(SAGAS.map((s) => [s.id, s]));

export function unlocked(d: PData, s: Saga) {
  return d.settings.unlockAll || s.requires.every((r) => d.done.includes(r));
}

export function startSaga(p: Player, id: number) {
  const s = SAGA_BY_ID[id];
  const d = data(p);
  if (!s || !unlocked(d, s)) return;
  d.saga = id;
  d.obj = 0;
  d.prog = 0;
  save(p);
  psound(p, 'spidey.chapter', 1, 1);
  title(p, `§c§l${s.title.toUpperCase()}`, `§7Saga ${id} · ${s.tag}`, 70);
  system.runTimeout(() => {
    tell(p, `§e${s.title}§f — ${s.intro}`);
    beginObjective(p);
  }, 40);
}

export function abandonSaga(p: Player) {
  const d = data(p);
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
}

export function currentObjective(d: PData): Objective | undefined {
  return SAGA_BY_ID[d.saga]?.objectives[d.obj];
}

function beginObjective(p: Player) {
  const d = data(p);
  const o = currentObjective(d);
  if (!o) return;
  tell(p, `§6▶ Objective:§f ${o.text}\n§7${o.hint}`);
  safe(() => o.start?.(p, d));
  checkState(p);
}

function completeObjective(p: Player) {
  const d = data(p);
  const s = SAGA_BY_ID[d.saga];
  if (!s) return;
  const o = s.objectives[d.obj];
  psound(p, 'random.levelup', 0.6, 1.4);
  title(p, '', `§a✔ ${o.text}`, 40);
  addXp(p, d.done.includes(s.id) ? 15 : 40, 'Objective');
  d.obj++;
  d.prog = 0;
  save(p);
  if (d.obj >= s.objectives.length) {
    finishSaga(p, s, d);
    return;
  }
  system.runTimeout(() => beginObjective(p), 50);
}

function finishSaga(p: Player, s: Saga, d: PData) {
  const replay = d.done.includes(s.id);
  if (!replay) d.done.push(s.id);
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
  system.runTimeout(() => {
    victoryStinger(p);
    title(p, '§6§lSAGA COMPLETE', `§f${s.title}`, 90);
    particle(p.dimension, 'spidey:gold', p.location);
    safe(() => s.give(p));
    safe(() => p.addLevels(s.id * 3));
    addXp(p, replay ? 100 : 300, 'Saga complete');
    tell(p, `§aSaga complete! §fReward: §e${s.reward}§f. Open the Spider Wheel to start the next one ` +
      '(you can replay any saga).');
  }, 40);
}

/** Progress reports from gameplay systems. */
onProgress((p, kind, amount) => {
  const d = data(p);
  if (!d.saga) return;
  const o = currentObjective(d);
  if (!o || o.kind !== kind) return;
  d.prog = Math.min(o.goal, d.prog + amount);
  save(p);
  if (d.prog >= o.goal) completeObjective(p);
  else if (o.goal > 1) {
    safe(() => p.onScreenDisplay.setActionBar(`§6${o.text}: §f${Math.floor(d.prog)}/${o.goal}`));
  }
});

/** State-based objectives (items, suits, stages) are polled. */
export function checkState(p: Player) {
  const d = data(p);
  const o = currentObjective(d);
  if (!o) return;
  let met = false;
  if (o.kind === 'bitten') met = d.powers;
  else if (o.kind === 'stage') met = d.hormone >= o.goal;
  else if (o.kind === 'wear') met = !!o.suits?.includes(worn(p).full as SuitId);
  else if (o.kind === 'have') {
    const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
    for (let i = 0; inv && i < inv.size; i++) if (o.item?.includes(inv.getItem(i)?.typeId ?? '')) met = true;
  }
  if (met) {
    d.prog = o.goal;
    completeObjective(p);
  }
}

// ------------------------------------------------------------------ story events
export function spawnNear(p: Player, type: string, minR: number, maxR: number) {
  for (let tries = 0; tries < 12; tries++) {
    const ang = Math.random() * Math.PI * 2;
    const r = rand(minR, maxR);
    const x = p.location.x + Math.cos(ang) * r;
    const z = p.location.z + Math.sin(ang) * r;
    const top = safe(() => p.dimension.getTopmostBlock({ x, z }, Math.floor(p.location.y) + 12));
    if (!top || top.isLiquid || Math.abs(top.location.y - p.location.y) > 14) continue;
    const at = { x: x, y: top.location.y + 1, z };
    const e = safe(() => p.dimension.spawnEntity(type, at));
    if (e) {
      particle(p.dimension, 'spidey:glitch', at);
      return e;
    }
  }
  return safe(() => p.dimension.spawnEntity(type, V.add(p.location, { x: 3, y: 0, z: 3 })));
}

interface Meteor { id: string; target: Vector3; dim: Dimension; owner: string; t: number }
const meteors: Meteor[] = [];

function startMeteor(p: Player) {
  const f = yawDir(p.getRotation().y);
  const dist = 28;
  const tx = p.location.x + f.x * dist + rand(-6, 6);
  const tz = p.location.z + f.z * dist + rand(-6, 6);
  const top = safe(() => p.dimension.getTopmostBlock({ x: tx, z: tz }));
  const target = { x: tx, y: (top?.location.y ?? p.location.y) + 1, z: tz };
  const r = yawDir(p.getRotation().y + 90);
  const start = V.add(target, { x: r.x * 34 - f.x * 10, y: 64, z: r.z * 34 - f.z * 10 });
  const m = safe(() => p.dimension.spawnEntity('spidey:meteor', start));
  if (!m) {
    // sky chunk not loaded: the meteor "already landed"
    safe(() => p.dimension.spawnEntity('spidey:symbiote', target));
    crashSites.push({ pos: target, dim: p.dimension.id, owner: p.id });
    title(p, '§6§lIMPACT', '§fSomething crashed nearby. Go look!', 60);
    return;
  }
  meteors.push({ id: m.id, target, dim: p.dimension, owner: p.id, t: 0 });
  title(p, '§6§lLOOK UP', '§fSomething is falling from the sky...', 60);
  sound(p.dimension, 'spidey.rumble', p.location, 1, 0.7);
  meteorScene(p, m, target);
}

const crashSites: { pos: Vector3; dim: string; owner: string }[] = [];

export function tickMeteors() {
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i];
    const e = world.getEntity(m.id);
    if (!valid(e)) {
      meteors.splice(i, 1);
      continue;
    }
    m.t++;
    const to = V.sub(m.target, e.location);
    const d = V.len(to);
    if (d < 2.2 || m.t > 400) {
      // impact
      meteors.splice(i, 1);
      const at = e.location;
      safe(() => e.remove());
      safe(() => m.dim.createExplosion(at, 3.2, { breaksBlocks: true, causesFire: false }));
      particle(m.dim, 'spidey:shockwave', at);
      particle(m.dim, 'spidey:ember', at);
      particle(m.dim, 'spidey:smoke', at);
      particle(m.dim, 'minecraft:huge_explosion_emitter', at);
      sound(m.dim, 'spidey.rumble', at, 2, 0.6);
      sound(m.dim, 'random.explode', at, 2, 0.6);
      const owner = world.getEntity(m.owner) as Player | undefined;
      if (valid(owner)) meteorImpact(owner, at);
      cmd(m.dim, `fill ${Math.floor(at.x) - 1} ${Math.floor(at.y) - 2} ${Math.floor(at.z) - 1} ${Math.floor(at.x) + 1} ${Math.floor(at.y) - 2} ${Math.floor(at.z) + 1} magma replace`);
      system.runTimeout(() => {
        safe(() => m.dim.spawnEntity('spidey:symbiote', { x: at.x, y: at.y + 0.5, z: at.z }));
        crashSites.push({ pos: at, dim: m.dim.id, owner: m.owner });
      }, 30);
      continue;
    }
    const step = V.mul(V.norm(to), Math.min(d, 1.6));
    safe(() => e.teleport(V.add(e.location, step), { facingLocation: m.target }));
    particle(m.dim, 'spidey:meteor_trail', e.location);
    if (m.t % 2 === 0) {
      particle(m.dim, 'spidey:ember', e.location);
      particle(m.dim, 'spidey:smoke', e.location);
    }
    if (m.t % 6 === 0) particle(m.dim, 'minecraft:large_explosion', e.location);
    if (m.t % 10 === 0) sound(m.dim, 'spidey.rumble', e.location, 1.5, 0.5 + m.t / 200);
  }
  // players reaching a crash site
  for (let i = crashSites.length - 1; i >= 0; i--) {
    const c = crashSites[i];
    for (const p of world.getAllPlayers()) {
      if (p.dimension.id !== c.dim || V.dist(p.location, c.pos) > 7) continue;
      crashSites.splice(i, 1);
      const d = data(p);
      if (d.saga === 2) {
        tell(p, '§fThe crater is still hot. Something black and glistening slithers out of the rock...');
        progress(p, 'meteor_found');
      }
      break;
    }
  }
}

/** Builds a small stone bell tower near the player for the "Back in Black" finale. */
function buildBellTower(p: Player) {
  const f = yawDir(p.getRotation().y);
  const bx = Math.floor(p.location.x + f.x * 14);
  const bz = Math.floor(p.location.z + f.z * 14);
  const top = safe(() => p.dimension.getTopmostBlock({ x: bx, z: bz }));
  const y0 = (top?.location.y ?? Math.floor(p.location.y)) + 1;
  const dim = p.dimension;
  const h = 12;
  const c = (s: string) => cmd(dim, s);
  c(`fill ${bx - 2} ${y0 - 1} ${bz - 2} ${bx + 2} ${y0 - 1} ${bz + 2} stone_bricks`);
  c(`fill ${bx - 2} ${y0} ${bz - 2} ${bx + 2} ${y0 + h} ${bz + 2} stone_bricks hollow`);
  c(`fill ${bx - 1} ${y0} ${bz - 2} ${bx + 1} ${y0 + 2} ${bz - 2} air`);
  for (const [dx, dz] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
    c(`fill ${bx + dx} ${y0 + h - 3} ${bz + dz} ${bx + dx} ${y0 + h - 1} ${bz + dz} air`);
  }
  c(`fill ${bx - 2} ${y0 + h + 1} ${bz - 2} ${bx + 2} ${y0 + h + 1} ${bz + 2} deepslate_tiles`);
  c(`fill ${bx - 1} ${y0 + h + 2} ${bz - 1} ${bx + 1} ${y0 + h + 2} ${bz + 1} deepslate_tiles`);
  c(`setblock ${bx} ${y0 + h + 3} ${bz} deepslate_tile_wall`);
  c(`fill ${bx - 1} ${y0 + h - 4} ${bz - 1} ${bx + 1} ${y0 + h - 4} ${bz + 1} oak_planks`);
  c(`setblock ${bx} ${y0 + h} ${bz} oak_planks`);
  c(`setblock ${bx} ${y0 + h - 1} ${bz} bell ["attachment"="hanging"]`);
  for (let k = 0; k < h - 4; k++) c(`setblock ${bx + 1} ${y0 + k} ${bz + 1} ladder ["facing_direction"=2]`);
  c(`setblock ${bx} ${y0 + 3} ${bz + 1} lantern`);
  particle(dim, 'spidey:glitch', { x: bx, y: y0 + 4, z: bz });
  sound(dim, 'note.bell', { x: bx, y: y0 + h, z: bz }, 2, 0.8);
  safe(() => p.setDynamicProperty('spidey:bell', { x: bx, y: y0 + h - 1, z: bz }));
}

/** Called after the symbiote is shaken off during saga 2: it finds a new host. */
export function spawnVenomFor(p: Player) {
  const bell = safe(() => p.getDynamicProperty('spidey:bell')) as Vector3 | undefined;
  const base = bell ? { x: bell.x + 4, y: p.location.y, z: bell.z + 4 } : V.add(p.location, { x: 6, y: 0, z: 6 });
  const top = safe(() => p.dimension.getTopmostBlock({ x: base.x, z: base.z }, Math.floor(p.location.y) + 20));
  const at = { x: base.x + 0.5, y: (top?.location.y ?? p.location.y) + 1, z: base.z + 0.5 };
  system.runTimeout(() => {
    const v = safe(() => p.dimension.spawnEntity('spidey:venom', at));
    if (!v) return;
    particle(p.dimension, 'spidey:goo', at);
    sound(p.dimension, 'spidey.roar', at, 2, 0.9);
    safe(() => v.setProperty('spidey:anim', 2));
    system.runTimeout(() => safe(() => v.setProperty('spidey:anim', 0)), 40);
    title(p, '§0§l§fVENOM', '§7The symbiote found a new host', 70);
  }, 60);
}

export function randomThugNight() {
  // a few variant thugs glitch in near players at night (story flavour, outside the city)
  const time = world.getTimeOfDay();
  if (time < 13000 || time > 23000) return;
  for (const p of world.getAllPlayers()) {
    if (p.dimension.id !== 'minecraft:overworld') continue;
    if (!data(p).powers || Math.random() > 0.25) continue;
    const near = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 40, type: 'spidey:thug' }), []) ?? [];
    if (near.length >= 3) continue;
    spawnNear(p, 'spidey:thug', 18, 30);
    void randInt;
  }
}

/**
 * Finishes every saga at once and hands out everything the stories give: powers, mutation stage 2
 * with organic webs, every saga reward (suits, gadgets, items), all echoes and the Hero XP.
 * The sagas stay replayable from Spider Wheel > Sagas.
 * Run it from Spider Wheel > Settings, or with /function spidey/complete_all (or /scriptevent spidey:complete_all).
 */
export function completeAll(p: Player) {
  const d = data(p);
  if (!d.powers) grantPowers(p, 'skip');
  d.hormone = Math.max(d.hormone, 2);
  giveOrganicWebs(p);
  giveItemOnce(p, 'spidey:web_shooter');
  ensureAbilities(p);
  let xp = 0;
  for (const s of SAGAS) {
    if (d.done.includes(s.id)) continue;
    d.done.push(s.id);
    safe(() => s.give(p));
    xp += 300 + s.objectives.length * 40;
  }
  for (const id of [0, 1, 2]) {
    if (d.echoes.includes(id)) continue;
    d.echoes.push(id);
    give(p, 'spidey:echo_fragment');
  }
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
  if (xp) addXp(p, xp, 'All sagas');
  victoryStinger(p);
  title(p, '§6§lALL SAGAS COMPLETE', '§fEvery reward unlocked · replay any saga from the Spider Wheel', 90);
  particle(p.dimension, 'spidey:gold', p.location);
  tell(p, '§aEvery saga is marked complete and all rewards are yours §7(Classic, Symbiote, Brand New Day and ' +
    'Multiverse suits, every ability incl. the Symbiote, organic webs, stat points, echoes and more)§a. ' +
    'Rift travel is unlocked. Open §eSpider Wheel > Sagas§a any time to replay a story.');
}
