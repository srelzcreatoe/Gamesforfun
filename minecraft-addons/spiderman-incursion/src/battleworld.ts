import { Dimension, Entity, EntityComponentTypes, EquipmentSlot, ItemStack, Player, system, Vector3, world } from '@minecraft/server';
import { BATTLE_BLOCKS, battleInfo, domainAt, Domain, GATE_BLOCK, gateBlocks, generateBattleworld, SIZE } from './battlegen';
import { holdBoss } from './bosses';
import { progress, quest } from './bus';
import { battleArrivalScene, rebirthScene, villainIntro } from './cinema';
import { clearSlot, COURT, floorUnder, holdCourt, keepBoss, say } from './court';
import { data, save, wdata, wsave } from './data';
import { BATTLE_DIM } from './dims';
import { areaLoaded, exitCity, holdTravel, inCity, onRiftTo, openRiftNear, riftNear, WorldSink } from './incursion';
import {
  actionbar, cmd, effect, particle, players, psound, rand, safe, sound, tell, title, V, valid,
} from './util';
import { giveReward, haveItem, spendItem } from './suits';

/**
 * Saga 7, Secret Wars: Battleworld, the planet Doom stitched together from what was left. A city, a
 * gamma jungle, a desert out of time and a domain of living night around his citadel, each held by
 * a baron. The world is built once, into its own empty dimension (src/battlegen.ts draws it).
 *
 * Like the Doomsday saga, everything a step needs is put back once a second for whoever is on it.
 */
const SAGA = 7;
const VERSION = 1;
export const BATTLE_ORIGIN: Vector3 = { x: 0, y: 100, z: 0 };
export const BINFO = battleInfo();
const at = (v: Vector3): Vector3 => ({ x: BATTLE_ORIGIN.x + v.x, y: BATTLE_ORIGIN.y + v.y, z: BATTLE_ORIGIN.z + v.z });
const bdim = (): Dimension => world.getDimension(BATTLE_DIM);

export function inBattle(p: Player): boolean {
  return p.dimension.id === BATTLE_DIM;
}

// ------------------------------------------------------------------ building it
let building = false;
let pct = 0;
const waiting: (() => void)[] = [];

export function battleBuilt(): boolean {
  return wdata().battleVersion === VERSION;
}

export function battleStatus(): string {
  if (building) return `forming ${Math.round(pct * 100)}%`;
  return battleBuilt() ? 'stable' : 'not yet formed';
}

let awake: boolean | undefined; // undefined: a new session, the area may still be there from the last one
/** Keeps the whole planet loaded: only while it is being built, visited, or somebody's story needs it. */
function wake() {
  const o = BATTLE_ORIGIN;
  if (awake) return;
  awake = true;
  // no 'remove' first: the game drops both when they come in the same tick. If the area is still there
  // from the last session, 'add' is refused and the old one simply stays.
  cmd(bdim(), `tickingarea add ${o.x} ${o.y} ${o.z} ${o.x + SIZE - 1} ${o.y} ${o.z + SIZE - 1} spidey_battle true`);
}

let idleSince = 0;
/** Called every 10 seconds: a planet nobody visits for a minute goes to sleep. */
function rest() {
  const t = system.currentTick;
  if (building || waiting.length || players().some((p) => valid(p) && inBattle(p))) {
    idleSince = t;
    wake();
  } else if (t - idleSince > 1200 && awake !== false) {
    awake = false;
    cmd(bdim(), 'tickingarea remove spidey_battle');
  }
}

export function buildBattle(then?: () => void) {
  if (battleBuilt() && !building) {
    then?.();
    return;
  }
  if (then) waiting.push(then);
  if (building) return;
  building = true;
  pct = 0;
  const dim = bdim();
  const o = BATTLE_ORIGIN;
  wake();
  let waited = 0;
  const poll = system.runInterval(() => {
    waited++;
    if (!areaLoaded(dim, o) && waited < 60) return;
    system.clearRun(poll);
    system.runJob(job(dim));
  }, 20);
}

function* job(dim: Dimension): Generator<void, void, void> {
  const sink = new WorldSink(dim, BATTLE_ORIGIN);
  const t0 = Date.now();
  if (wdata().battleVersion > 0) {
    // an older Battleworld is standing: wipe it first
    for (const type of ['spidey:loom', 'spidey:source', 'spidey:incursion_rift', 'minecraft:item']) {
      for (const e of safe(() => dim.getEntities({ type }), []) ?? []) safe(() => e.remove());
    }
    // from the top down: sand that loses its support falls and breaks into loose items
    for (let y = 120; y >= -46; y--) {
      sink.fill(0, y, 0, SIZE - 1, y, SIZE - 1, BATTLE_BLOCKS.air);
      if (y % 3 === 0) yield;
    }
  }
  for (const f of generateBattleworld(sink)) {
    pct = f;
    yield;
  }
  console.warn(`[spidey] battleworld generated in ${Date.now() - t0} ms with ${sink.failures} failures`);
  const w = wdata();
  w.battleVersion = VERSION;
  w.gateOpen = false;
  wsave();
  building = false;
  system.runTimeout(() => {
    ensureProps();
    for (const cb of waiting.splice(0)) safe(cb);
  }, 5);
}

function one(type: string, where: Vector3, r = 6): Entity | undefined {
  const dim = bdim();
  const list = safe(() => dim.getEntities({ type, location: where, maxDistance: r }), []) ?? [];
  for (const extra of list.slice(1)) safe(() => extra.remove());
  return list[0] ?? safe(() => dim.spawnEntity(type, where));
}

/** The way home, the loom and the prisoner in the crypt are always there. */
function ensureProps() {
  if (!battleBuilt() || !areaLoaded(bdim(), BATTLE_ORIGIN)) return;
  const rift = one('spidey:incursion_rift', at(BINFO.exitRift));
  if (rift) safe(() => rift.setRotation({ x: 0, y: 90 }));
  const loom = one('spidey:loom', at(BINFO.loom));
  if (loom) safe(() => { loom.nameTag = '§5The Loom'; });
  const src = one('spidey:source', at(BINFO.source));
  if (src) safe(() => { src.nameTag = '§eThe Source'; });
}

// ------------------------------------------------------------------ travel
/** Called at the start of saga 7: Battleworld forms, then a rift to it opens. */
const coming = new Set<string>();
export function beginBattle(p: Player) {
  if (coming.has(p.id)) return;
  coming.add(p.id);
  if (!battleBuilt()) actionbar(p, '§2What is left of everything is being stitched together...');
  sound(p.dimension, 'spidey.rumble', p.location, 1.4, 0.6);
  buildBattle(() => {
    coming.delete(p.id);
    const pl = world.getEntity(p.id) as Player | undefined;
    if (valid(pl)) openBattleRift(pl);
  });
}

export function openBattleRift(p: Player) {
  openRiftNear(p, 'battleworld', '§a§lBATTLEWORLD', '§fA rift has opened. Step through.');
}

onRiftTo('battleworld', (p) => enterBattle(p));

export function enterBattle(p: Player) {
  if (!battleBuilt() || building) {
    actionbar(p, `§2Battleworld is still forming... ${battleStatus()}`);
    buildBattle();
    return;
  }
  const d = data(p);
  if (!inCity(p) && !inBattle(p)) {
    d.home = { x: p.location.x, y: p.location.y, z: p.location.z, dim: p.dimension.id };
    save(p);
  }
  holdTravel(p, 100);
  wake();
  idleSince = system.currentTick;
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.4, holdTime: 0.9, fadeOutTime: 1.2 }, fadeColor: { red: 0.8, green: 1, blue: 0.85 } }));
  sound(p.dimension, 'spidey.teleport', p.location, 1.5, 0.7);
  system.runTimeout(() => {
    if (!valid(p)) return;
    const a = at(BINFO.arrival);
    safe(() => p.teleport(a, { dimension: bdim(), rotation: { x: 0, y: BINFO.arrivalYaw } }));
    system.runTimeout(() => {
      if (!valid(p) || !inBattle(p)) return;
      ensureProps();
      applyFog(p);
      battleArrivalScene(p, {
        arrival: a, sun: at(BINFO.sun), statue: at(BINFO.statue), high: at({ x: -8, y: 74, z: 28 }), low: at({ x: 4, y: 9, z: 72 }),
      }, () => {
        if (!valid(p)) return;
        tell(p, data(p).saga === SAGA
          ? '§fA street, a jungle, a desert and a piece of night, stapled together under a §agreen sun§f. Everyone here kneels to the same man.'
          : '§fWelcome back to §aBattleworld§f. The rift behind you leads home.');
      });
      progress(p, 'battle_enter');
    }, 10);
  }, 14);
}

const fogged = new Set<string>();
function applyFog(p: Player) {
  cmd(p, 'fog @s remove spidey_battle');
  if (cmd(p, 'fog @s push spidey:battle_fog spidey_battle')) fogged.add(p.id);
}

// ------------------------------------------------------------------ being there
const DOMAIN_NAME: Record<Domain, string> = {
  city: '§bTHE LAST BLOCK §7of Manhattan', gamma: '§aTHE GAMMA JUNGLE §7· Baron\'s land', time: '§6THE LONG DESERT §7· where it is always yesterday',
  night: '§5THE NIGHT DOMAIN §7· it is looking back at you', dead: '§4THE DEAD LANDS §7· behind the wall. Stay out', doom: '§2THE CITADEL OF DOOM',
};
const lastDomain = new Map<string, Domain>();

/** Every tick, for every player: fog, the void below, ambience, the name of the domain you're in. */
export function tickBattlePlayer(p: Player) {
  if (!inBattle(p)) {
    if (fogged.has(p.id)) {
      cmd(p, 'fog @s remove spidey_battle');
      fogged.delete(p.id);
      lastDomain.delete(p.id);
    }
    return;
  }
  const t = system.currentTick;
  if (!fogged.has(p.id)) applyFog(p);
  const l = p.location;
  if (l.y < BATTLE_ORIGIN.y - 48) {
    safe(() => p.teleport(at(BINFO.arrival), { rotation: { x: 0, y: BINFO.arrivalYaw } }));
    title(p, '', '§7There is nothing below Battleworld. It puts you back.', 44);
    effect(p, 'slow_falling', 60, 0, false);
    return;
  }
  if (t % 20 !== 0) return;
  const rx = Math.floor(l.x - BATTLE_ORIGIN.x), rz = Math.floor(l.z - BATTLE_ORIGIN.z);
  const dom = domainAt(rx, rz);
  particle(p.dimension, 'spidey:battle_mote', V.add(l, { x: rand(-8, 8), y: rand(1, 5), z: rand(-8, 8) }));
  if (dom === 'gamma') particle(p.dimension, 'spidey:gamma_spark', V.add(l, { x: rand(-10, 10), y: rand(0, 3), z: rand(-10, 10) }));
  else if (dom === 'time') particle(p.dimension, 'spidey:time_sand', V.add(l, { x: rand(-9, 9), y: rand(0, 2), z: rand(-9, 9) }));
  else if (dom === 'night') particle(p.dimension, 'spidey:sym_drip', V.add(l, { x: rand(-7, 7), y: rand(2, 5), z: rand(-7, 7) }));
  else if (dom === 'dead') particle(p.dimension, 'spidey:ash', V.add(l, { x: 0, y: 5, z: 0 }));
  else if (dom === 'doom' && Math.random() < 0.4) particle(p.dimension, 'spidey:doom_spark', V.add(l, { x: rand(-9, 9), y: rand(1, 6), z: rand(-9, 9) }));
  if (lastDomain.get(p.id) !== dom) {
    const first = !lastDomain.has(p.id);
    lastDomain.set(p.id, dom);
    if (!first) actionbar(p, DOMAIN_NAME[dom]);
  }
}

/** Nothing but Doom's court lives on Battleworld (natural spawns are removed). */
export function unwelcomeInBattle(e: Entity): boolean {
  const type = safe(() => e.typeId) ?? '';
  if (type === 'minecraft:player' || type === 'spidey:venom' || COURT.includes(type)) return false;
  return !!safe(() => e.matches({ families: ['mob'] }), false);
}

export function sweepBattle() {
  if (!battleBuilt()) return;
  for (const e of safe(() => bdim().getEntities({ families: ['mob'] }), []) ?? []) if (unwelcomeInBattle(e)) safe(() => e.remove());
}

// ------------------------------------------------------------------ the story
const deadPlayer = (p: Player) => (safe(() => p.getComponent('minecraft:health')?.currentValue) ?? 1) <= 0;
const on = (kind: string): Player[] => players().filter((p) => valid(p) && inBattle(p) && !deadPlayer(p) && quest.kind(p) === kind);

function meet(key: string, type: string, home: Vector3, hunters: Player[], o: {
  name: string; place: string; line: string; again: string; near?: number; leash?: number;
}) {
  if (!hunters.length) return;
  const dim = bdim();
  keepBoss(key, dim, type, home, {
    near: o.near ?? 24, leash: o.leash ?? 19, hunters, arrive: (e, first) => {
      particle(dim, 'spidey:force_ring', V.add(e.location, { x: 0, y: 0.2, z: 0 }));
      sound(dim, 'spidey.doom_hit', e.location, 1.8, 1.1);
      const speak = (m: string) => (type === 'spidey:venom'
        ? hunters.forEach((p) => valid(p) && safe(() => p.sendMessage(`§5The Night Baron:§f "${m}"`))) : say(e, m));
      if (!first) {
        speak(o.again);
        return;
      }
      if (type === 'spidey:venom') holdBoss(e, 146);
      else holdCourt(e, 146);
      system.runTimeout(() => {
        for (const p of hunters) if (valid(p) && valid(e)) villainIntro(p, e, o.name, o.place, o.line, () => undefined);
      }, 4);
    },
  });
}

let nextGuard = 0;
function tickPatrol(t: number) {
  const hunters = on('thunder_guard');
  if (!hunters.length || t < nextGuard) return;
  const home = at(BINFO.patrol);
  if (!hunters.some((p) => V.dist(p.location, home) < 32)) return;
  const dim = bdim();
  const alive = (safe(() => dim.getEntities({ type: 'spidey:thunder_guard' }), []) ?? []).length;
  const left = 4 - Math.min(...hunters.map((p) => Math.floor(quest.at(p).prog)));
  if (alive >= Math.min(2, left)) return;
  nextGuard = t + 50;
  const spot = floorUnder(dim, V.add(home, { x: rand(-4, 5), y: 3, z: rand(-4, 4) })) ?? home;
  // they arrive the way thunder does
  particle(dim, 'spidey:telegraph', V.add(spot, { x: 0, y: 0.1, z: 0 }));
  system.runTimeout(() => {
    const g = safe(() => dim.spawnEntity('spidey:thunder_guard', spot));
    if (!g) return;
    safe(() => g.addTag('spidey_story'));
    particle(dim, 'spidey:electric', V.add(spot, { x: 0, y: 1, z: 0 }));
    particle(dim, 'spidey:thunder_spark', V.add(spot, { x: 0, y: 0.5, z: 0 }));
    particle(dim, 'spidey:shockwave', spot);
    sound(dim, 'spidey.zap', spot, 1.8, 0.7);
  }, 14);
}

// ---- the gate
function gateWanted(): boolean {
  // open for everyone who walked through the loom's step, and for visitors after the story
  return !players().some((p) => valid(p) && inBattle(p) && quest.at(p).saga === SAGA && quest.at(p).obj <= STEP.loom);
}
export const STEP = { enter: 0, guard: 1, gamma: 2, time: 3, night: 4, loom: 5, source: 6, god: 7 };

function tickGate() {
  if (!battleBuilt()) return;
  if (!players().some((p) => valid(p) && inBattle(p))) return;
  const want = gateWanted();
  const w = wdata();
  if (w.gateOpen === want) return;
  setGate(want);
}

function setGate(open: boolean) {
  const dim = bdim();
  const w = wdata();
  let ok = true;
  for (const [x, y, z] of gateBlocks()) {
    const b = at({ x, y, z });
    const done = safe(() => {
      dim.setBlockType(b, open ? BATTLE_BLOCKS.air : GATE_BLOCK);
      return true;
    }, false);
    if (!done) ok = false;
    else if (open && (y + z) % 3 === 0) particle(dim, 'spidey:doom_spark', V.add(b, { x: 0.5, y: 0.5, z: 0.5 }));
  }
  if (!ok) return; // not loaded: tried again next second
  w.gateOpen = open;
  wsave();
  sound(dim, open ? 'spidey.shield_break' : 'spidey.force', at(BINFO.gate), 2.5, open ? 0.7 : 0.6);
}

// ---- the loom
const loomBusy = new Map<string, number>();
export function onLoomUse(p: Player) {
  const t = system.currentTick;
  if ((loomBusy.get(p.id) ?? 0) > t) return;
  const story = quest.kind(p) === 'loom';
  loomBusy.set(p.id, t + (story ? 200 : 2400));
  const dim = p.dimension;
  const loom = at(BINFO.loom);
  sound(dim, 'spidey.loom', loom, 1.6, 1);
  for (let i = 0; i < 12; i++) {
    system.runTimeout(() => {
      if (!valid(p)) return;
      particle(dim, 'spidey:goo_spiral', V.add(p.location, { x: 0, y: (i % 6) * 0.35, z: 0 }));
      particle(dim, 'spidey:cosmic_spark', V.lerp(V.add(loom, { x: 0, y: 1.4, z: 0 }), V.add(p.location, { x: 0, y: 1.2, z: 0 }), (i % 6) / 6));
    }, i * 5);
  }
  system.runTimeout(() => {
    if (!valid(p)) return;
    mend(p);
    particle(dim, 'spidey:fx_dark_flash', V.add(p.location, { x: 0, y: 1.1, z: 0 }));
    sound(dim, 'spidey.symbiote', p.location, 1, 1.2);
    if (!story) {
      actionbar(p, '§5The loom mends your suit. It still remembers your size.');
      return;
    }
    tell(p, '§5The machine is not from any of these worlds.§f It mends every tear in your suit, then holds up a black thread and waits.');
    tell(p, '§fYou say no, thank you. §7It looks almost hurt.');
    progress(p, 'loom');
    system.runTimeout(() => {
      if (!valid(p)) return;
      title(p, '§a§lTHE GATE IS OPEN', '§fAll three sigils answered the loom', 56);
      psound(p, 'spidey.horn', 1, 0.8);
    }, 30);
  }, 64);
}

/** Every worn piece goes back to full durability. */
function mend(p: Player) {
  const eq = safe(() => p.getComponent(EntityComponentTypes.Equippable));
  if (!eq) return;
  for (const slot of [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet]) {
    safe(() => {
      const it = eq.getEquipment(slot);
      const dur = it?.getComponent('minecraft:durability');
      if (!it || !dur || !dur.damage) return;
      dur.damage = 0;
      eq.setEquipment(slot, it);
    });
  }
  effect(p, 'regeneration', 100, 1, false);
}

// ---- the Source: the man in the crypt who holds all of this up, and is hungry
const FOOD = /bread|apple|carrot|potato|cooked_|beef|chicken|porkchop|mutton|rabbit|cod|salmon|cookie|pie|cake|melon_slice|berries|stew|soup|beetroot$|kelp$|honey_bottle|chorus_fruit$/;
function isFood(it: ItemStack | undefined): boolean {
  if (!it) return false;
  return !!safe(() => it.getComponent('minecraft:food')) || FOOD.test(it.typeId);
}

const CAKES = 'spidey:wheat_cakes';

function holdsFood(p: Player): boolean {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  for (let i = 0; inv && i < inv.size; i++) if (isFood(safe(() => inv.getItem(i)))) return true;
  return false;
}

/** The Source asks for something to eat; nobody should be stuck because their pockets are empty. */
export function ensureFood(p: Player) {
  if (holdsFood(p) || haveItem(p, CAKES)) return;
  giveReward(p, CAKES, 1);
  tell(p, '§7You find a wrapped stack of §eWheat Cakes§7 at the bottom of your bag. Of course you do.');
}

const srcBusy = new Map<string, number>();
export function onSourceUse(p: Player) {
  const t = system.currentTick;
  if ((srcBusy.get(p.id) ?? 0) > t) return;
  srcBusy.set(p.id, t + 40);
  const src = (safe(() => bdim().getEntities({ type: 'spidey:source', location: at(BINFO.source), maxDistance: 6 }), []) ?? [])[0];
  const talk = (m: string) => valid(p) && safe(() => p.sendMessage(`§eThe Source:§f "${m}"`));
  if (quest.kind(p) !== 'source') {
    talk(quest.at(p).saga === SAGA && quest.at(p).obj > STEP.source ? 'Go on. He\'s upstairs, pretending he isn\'t scared.' : 'Mm. You smell like a world that still has weather. That\'s nice.');
    return;
  }
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  const slot = p.selectedSlotIndex;
  const it = safe(() => inv?.getItem(slot));
  // no room to carry the cakes: they come straight out of the locker
  const packed = !isFood(it) && !holdsFood(p) && haveItem(p, CAKES) > 0;
  if (!inv || (!isFood(it) && !packed)) {
    talk('He asks me for suns and oceans. Nobody ever asks if I\'ve eaten.');
    actionbar(p, '§7Hold any §efood§7 and use it on the Source.');
    return;
  }
  srcBusy.set(p.id, t + 400);
  const left = packed ? 0 : it!.amount - 1;
  safe(() => {
    if (packed) spendItem(p, CAKES, 1);
    else if (left > 0) {
      it!.amount = left;
      inv.setItem(slot, it!);
    } else inv.setItem(slot, undefined);
  });
  if (src) {
    safe(() => src.setProperty('spidey:anim', 18));
    system.runTimeout(() => valid(src) && safe(() => src.setProperty('spidey:anim', 0)), 150);
    for (let i = 0; i < 8; i++) system.runTimeout(() => valid(src) && particle(src.dimension, 'spidey:cosmic_gather', V.add(src.location, { x: 0, y: 1.2, z: 0 })), i * 16);
  }
  sound(p.dimension, 'random.eat', p.location, 1, 1);
  system.runTimeout(() => talk('...Huh. You shared. You had one thing and you shared it.'), 24);
  system.runTimeout(() => talk('Everything up there runs on me. His sun. His sky. His being right all the time.'), 74);
  system.runTimeout(() => talk('I\'m going to stop helping him now. Just him. Go and see.'), 130);
  system.runTimeout(() => {
    if (!valid(p)) return;
    particle(p.dimension, 'spidey:cosmic_nova', V.add(p.location, { x: 0, y: 1, z: 0 }));
    psound(p, 'spidey.nova', 0.9, 1.3);
    gift(p);
    progress(p, 'source');
  }, 176);
}

/** What the Source gives you for the last fight. */
function gift(p: Player) {
  effect(p, 'absorption', 2400, 3, false);
  effect(p, 'regeneration', 200, 1, false);
  effect(p, 'resistance', 1200, 0, false);
  actionbar(p, '§eThe Source is on your side: §fextra hearts and resistance.');
}

// ---- the God Emperor
let endingUntil = 0;
function tickGod(t: number) {
  if (t < endingUntil) return;
  const hunters = on('god_doom');
  if (!hunters.length) return;
  const court = at(BINFO.court);
  meet('god_doom', 'spidey:god_doom', court, hunters, {
    name: 'God Emperor Doom', place: 'He made this world. He will not share it', near: 17, leash: 22,
    line: 'I saved all of this. Every stone, every breath. And you came to thank me with your fists.',
    again: 'You died. I noticed. I allowed you back, so that you would understand it.',
  });
}

const nextRift = new Map<string, number>();
let sweptAt = 0;

/** Every 10 ticks. */
export function tickBattleworld() {
  const t = system.currentTick;
  const mine = players().filter((p) => valid(p) && quest.at(p).saga === SAGA);
  if (t - sweptAt >= 100) {
    sweptAt = t;
    sweepBattle();
    if (players().some((p) => valid(p) && inBattle(p))) ensureProps();
    if (!mine.length) clearCourt();
  }
  if (t % 200 === 0) rest();
  if (t % 20 !== 0) return;
  tickGate();
  if (!mine.length) return;
  tickPatrol(t);
  meet('gamma', 'spidey:gamma_baron', at(BINFO.gamma), on('sigil_gamma'), {
    name: 'The Gamma Baron', place: 'He ate the last baron of the jungle', line: 'NEW BUG! BARON WAS SO BORED!', again: 'BUG CAME BACK! GOOD BUG!',
  });
  meet('time', 'spidey:pharaoh', at(BINFO.time), on('sigil_time'), {
    name: 'The Time Pharaoh', place: 'Ruler of one endless afternoon', line: 'You are late. You are always late. Sit. Watch yourself lose.',
    again: 'And here you are again. I did say.',
  });
  meet('night', 'spidey:venom', at(BINFO.night), on('sigil_night'), {
    name: 'The Night Baron', place: 'A symbiote with a kingdom to feed', line: 'Doom gave us a country, little spider. All it needs is a heart. YOURS will do.',
    again: 'We could taste you coming.',
  });
  tickGod(t);
  // died or left in the middle of it: the rift comes back
  for (const p of mine) {
    if (inBattle(p) || inCity(p) || deadPlayer(p) || t < endingUntil || quest.at(p).obj < STEP.guard) {
      nextRift.set(p.id, t + 120);
      continue;
    }
    if (!nextRift.has(p.id)) nextRift.set(p.id, t + 120);
    if (t < nextRift.get(p.id)! || riftNear(p)) continue;
    nextRift.set(p.id, t + 400);
    if (battleBuilt()) openBattleRift(p);
    else beginBattle(p);
  }
}

/** Nobody is playing the saga: the court goes home (the domains are peaceful to visit). */
function clearCourt() {
  if (!battleBuilt()) return;
  const dim = bdim();
  for (const type of [...COURT, 'spidey:venom']) {
    for (const e of safe(() => dim.getEntities({ type, tags: ['spidey_story'] }), []) ?? []) safe(() => e.remove());
  }
  for (const k of ['gamma', 'time', 'night', 'god_doom']) clearSlot(k);
}

const SIGIL: Record<string, { key: string; kind: 'sigil_gamma' | 'sigil_time' | 'sigil_night'; name: string; last: string }> = {
  'spidey:gamma_baron': { key: 'gamma', kind: 'sigil_gamma', name: '§aGAMMA SIGIL', last: '§aThe Gamma Baron:§f "Baron... sleepy. Bug can have the shiny."' },
  'spidey:pharaoh': { key: 'time', kind: 'sigil_time', name: '§6TIME SIGIL', last: '§6The Time Pharaoh:§f "Ah. So this is the tenth time."' },
  'spidey:venom': { key: 'night', kind: 'sigil_night', name: '§5NIGHT SIGIL', last: '§5The Night Baron:§f "It was cold here anyway..."' },
};

/** From the global death handler. */
export function onBattleDeath(type: string, where: Vector3, dim: Dimension) {
  if (dim.id !== BATTLE_DIM) return;
  const near = (kind: string) => on(kind).filter((p) => V.dist(p.location, where) < 80);
  if (type === 'spidey:thunder_guard') {
    particle(dim, 'spidey:thunder_spark', V.add(where, { x: 0, y: 0.6, z: 0 }));
    for (const p of near('thunder_guard')) progress(p, 'thunder_guard');
    return;
  }
  const s = SIGIL[type];
  if (s) {
    clearSlot(s.key);
    particle(dim, 'spidey:cosmic_nova', V.add(where, { x: 0, y: 1.2, z: 0 }));
    sound(dim, 'spidey.nova', where, 1.4, 1.1);
    for (const p of near(s.kind)) {
      safe(() => p.sendMessage(s.last));
      const d = data(p);
      if (type !== 'spidey:venom') d.stats.bosses++;
      save(p);
      title(p, `§l${s.name}`, '§fThe baron\'s seal is yours', 50);
      progress(p, s.kind);
    }
    return;
  }
  if (type === 'spidey:god_doom') {
    const team = on('god_doom');
    clearSlot('god_doom');
    if (!team.length) return;
    endingUntil = system.currentTick + 400;
    for (const p of team) {
      rebirthScene(p, where, at(BINFO.sun), () => {
        if (!valid(p)) return;
        const d = data(p);
        d.stats.bosses++;
        save(p);
        exitCity(p);
        system.runTimeout(() => {
          if (!valid(p)) return;
          tell(p, '§fYour own bed. Your own street. Somebody is burning toast two floors down. §7It smells wonderful.');
          progress(p, 'god_doom');
        }, 40);
      });
    }
  }
}

/** Where the current step is (the sidebar arrow). */
export function battleTarget(p: Player, kind: string | undefined): { name: string; at: Vector3 } | undefined {
  if (!kind || !inBattle(p)) return undefined;
  switch (kind) {
    case 'thunder_guard': return { name: 'Thunder Guard', at: at(BINFO.patrol) };
    case 'sigil_gamma': return { name: 'Gamma Jungle', at: at(BINFO.gamma) };
    case 'sigil_time': return { name: 'Long Desert', at: at(BINFO.time) };
    case 'sigil_night': return { name: 'Night Domain', at: at(BINFO.night) };
    case 'loom': return { name: 'The Loom', at: at(BINFO.loom) };
    case 'source': return { name: 'The Crypt', at: at(BINFO.source) };
    case 'god_doom': return { name: 'The Court', at: at(BINFO.court) };
    default: return undefined;
  }
}

export function dropBattle(id: string) {
  loomBusy.delete(id);
  srcBusy.delete(id);
  nextRift.delete(id);
  lastDomain.delete(id);
  fogged.delete(id);
  coming.delete(id);
}

/** A fresh run of the saga: first meetings again, the gate up again. */
export function resetBattle() {
  for (const k of ['gamma', 'time', 'night', 'god_doom']) clearSlot(k);
}
