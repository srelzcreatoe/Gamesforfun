import {
  BlockPermutation,
  BlockVolume, Dimension, Entity, ItemStack, Player, system, Vector3, world,
} from '@minecraft/server';
import { progress } from './bus';
import { BATTLE_DIM, CITY_DIM } from './dims';
import { arrivalScene, victoryScene } from './cinema';
import { stopMusic, victoryStinger } from './music';
import { bossEntrance, holdBoss } from './bosses';
import { villainIntro } from './cinema';
import { cityInfo, CitySink, generateCity, SIZE } from './citygen';
import { data, save, wdata, wsave } from './data';
import {
  actionbar, cmd, particle, players, psound, rand, safe, sound, tell, title, V, valid, yawDir,
} from './util';

/**
 * The ruined city is its own dimension, Earth-96283: an empty void world (registered at startup in
 * main.ts) that the add-on builds the city into. Nothing else lives there.
 */
export { CITY_DIM };
export const ORIGIN: Vector3 = { x: 0, y: 100, z: 0 };
/** Kept for older code paths: the id of the dimension the city stands in. */
export const END = CITY_DIM;
const CITY_VERSION = 6;
export const INFO = cityInfo();

export const toWorld = (v: Vector3): Vector3 => ({ x: ORIGIN.x + v.x, y: ORIGIN.y + v.y, z: ORIGIN.z + v.z });

export function endDim(): Dimension {
  return world.getDimension(CITY_DIM);
}

export function inCity(p: Player): boolean {
  if (p.dimension.id !== END) return false;
  const l = p.location;
  return l.x > ORIGIN.x - 60 && l.x < ORIGIN.x + SIZE + 60 && l.z > ORIGIN.z - 60 && l.z < ORIGIN.z + SIZE + 60;
}

// ------------------------------------------------------------------ generation
let building = false;
let buildPct = 0;
const waiting: (() => void)[] = [];

/** For /scriptevent spidey:arena: where the fight is and who's in it. */
export function arenaInfo(): string {
  const core = theCore();
  const g = guardians().map((e) => `${e.typeId.slice(7)} hp=${Math.round(safe(() => e.getComponent('minecraft:health')?.currentValue, 0) ?? 0)}` +
    ` at ${Math.round(e.location.x)},${Math.round(e.location.y)},${Math.round(e.location.z)}`);
  const w = wdata();
  return `stage=${arenaStage()} dp=${w.dpBeaten} wv=${w.wvBeaten} coreGone=${w.coreDestroyed} v2=${w.arenaV2} ` +
    `core=${core ? `shield:${safe(() => core.getProperty('spidey:shield'))}` : 'none'} guardians=[${g.join('; ')}]` +
    ` cores=${safe(() => endDim().getEntities({ type: 'spidey:incursion_core' }).length, -1)}`;
}

export function cityStatus(): string {
  if (building) return `forming ${Math.round(buildPct * 100)}%`;
  return wdata().cityBuilt ? 'stable' : 'not yet formed';
}

/** Writes a generated place into the world, one block volume at a time. */
/** Leaves must not decay: everything else is placed as its plain block type. */
const solid = new Map<string, string | BlockPermutation>();
function placed(block: string): string | BlockPermutation {
  let b = solid.get(block);
  if (b === undefined) {
    b = block.endsWith('_leaves') ? safe(() => BlockPermutation.resolve(block, { persistent_bit: true })) ?? block : block;
    solid.set(block, b);
  }
  return b;
}

export class WorldSink implements CitySink {
  failures = 0;
  constructor(private dim: Dimension, private o: Vector3 = ORIGIN) {}
  private at(v: Vector3): Vector3 {
    return { x: this.o.x + v.x, y: this.o.y + v.y, z: this.o.z + v.z };
  }
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string) {
    // clip to the ticking area so nothing is written into unloaded chunks
    const ax = Math.max(0, Math.min(x0, x1)), bx = Math.min(SIZE - 1, Math.max(x0, x1));
    const ay = Math.min(y0, y1), by = Math.min(Math.max(y0, y1), 255 - this.o.y);
    const az = Math.max(0, Math.min(z0, z1)), bz = Math.min(SIZE - 1, Math.max(z0, z1));
    if (ax > bx || az > bz || ay > by) return;
    const dx = bx - ax + 1, dz = bz - az + 1;
    const layers = Math.max(1, Math.floor(32768 / (dx * dz)));
    for (let y = ay; y <= by; y += layers) {
      const yy = Math.min(by, y + layers - 1);
      try {
        this.dim.fillBlocks(new BlockVolume(this.at({ x: ax, y, z: az }), this.at({ x: bx, y: yy, z: bz })), placed(block),
          { ignoreChunkBoundErrors: true });
      } catch (e) {
        this.failures++;
        if (this.failures < 5) console.warn(`[spidey] fill ${block} failed: ${e}`);
      }
    }
  }
  set(x: number, y: number, z: number, block: string) {
    if (x < 0 || z < 0 || x >= SIZE || z >= SIZE || y > 255 - this.o.y) return;
    try {
      const b = placed(block);
      if (typeof b === 'string') this.dim.setBlockType(this.at({ x, y, z }), b);
      else this.dim.setBlockPermutation(this.at({ x, y, z }), b);
    } catch (e) {
      this.failures++;
      if (this.failures < 5) console.warn(`[spidey] set ${block} failed: ${e}`);
    }
  }
}

export function areaLoaded(dim: Dimension, o: Vector3 = ORIGIN): boolean {
  for (const [x, z] of [[0, 0], [SIZE - 1, 0], [0, SIZE - 1], [SIZE - 1, SIZE - 1], [80, 80]]) {
    if (!safe(() => dim.isChunkLoaded({ x: o.x + x, y: o.y, z: o.z + z }), false)) return false;
  }
  return true;
}

export function buildCity(then?: () => void) {
  if (wdata().cityBuilt && wdata().cityVersion === CITY_VERSION) {
    then?.();
    return;
  }
  if (then) waiting.push(then);
  if (building) return;
  building = true;
  buildPct = 0;
  const dim = endDim();
  cmd(dim, `tickingarea add ${ORIGIN.x} ${ORIGIN.y} ${ORIGIN.z} ${ORIGIN.x + SIZE - 1} ${ORIGIN.y} ${ORIGIN.z + SIZE - 1} spidey_city true`);
  let waited = 0;
  const poll = system.runInterval(() => {
    waited++;
    if (!areaLoaded(dim) && waited < 60) return;
    system.clearRun(poll);
    console.warn(`[spidey] city chunks ready after ${waited}s (loaded=${areaLoaded(dim)})`);
    system.runJob(job(dim));
  }, 20);
}

function* job(dim: Dimension): Generator<void, void, void> {
  const sink = new WorldSink(dim);
  const t0 = Date.now();
  // version 3 moved the city out of The End: there is nothing to wipe in the new dimension
  if (wdata().cityVersion >= 3) {
    // an older city is standing: wipe it first so nothing of it is left floating
    for (let y = -30; y <= 255 - ORIGIN.y; y++) {
      sink.fill(0, y, 0, SIZE - 1, y, SIZE - 1, 'minecraft:air');
      if (y % 3 === 0) yield;
    }
  }
  for (const pct of generateCity(sink)) {
    buildPct = pct;
    yield;
  }
  console.warn(`[spidey] city generated in ${Date.now() - t0} ms with ${sink.failures} failures`);
  building = false;
  const w = wdata();
  w.cityBuilt = true;
  w.cityVersion = CITY_VERSION;
  wsave();
  system.runTimeout(() => {
    ensureCityEntities();
    const cbs = waiting.splice(0);
    for (const cb of cbs) safe(cb);
  }, 5);
}

function findNear(type: string, at: Vector3, r: number): Entity[] {
  return safe(() => endDim().getEntities({ type, location: at, maxDistance: r }), []) ?? [];
}

function ensure(type: string, rel: Vector3, r = 4): Entity | undefined {
  const at = toWorld(rel);
  const have = findNear(type, at, r);
  if (have.length) {
    for (const extra of have.slice(1)) safe(() => extra.remove());
    return have[0];
  }
  return safe(() => endDim().spawnEntity(type, at));
}

export function ensureCityEntities() {
  if (!wdata().cityBuilt) return;
  const planet = ensure('spidey:incursion_planet', INFO.planet, 12);
  safe(() => planet?.setRotation({ x: 0, y: 200 }));
  const exit = ensure('spidey:incursion_rift', INFO.exitRift, 3);
  safe(() => exit?.setRotation({ x: 0, y: 90 }));
  for (const e of INFO.echoes) {
    const ent = ensure('spidey:echo_fragment', e.pos, 3);
    safe(() => ent?.setDynamicProperty('spidey:echo', e.id));
  }
  migrateArena();
  // the core is there until it is destroyed: it never comes back on its own (only a saga replay resets it)
  if (!wdata().coreDestroyed) syncCore(ensure('spidey:incursion_core', INFO.core, 12));
}

// ------------------------------------------------------------------ travel
const fogged = new Set<string>();
const travelCooldown = new Map<string, number>();
export function holdTravel(p: Player, ticks: number) {
  travelCooldown.set(p.id, system.currentTick + ticks);
}

const riftComing = new Set<string>();

export function beginIncursionSaga(p: Player) {
  tell(p, '§fThe sky over you §ccracks like glass§f. Spider-OS: "Two universes are touching. Stay back." §7(You won\'t.)');
  sound(p.dimension, 'spidey.rumble', p.location, 1.5, 0.6);
  if (!wdata().cityBuilt) actionbar(p, '§5The other universe is bleeding through...');
  // one rift per player, however often this is asked while the city is still forming
  if (riftComing.has(p.id)) return;
  riftComing.add(p.id);
  buildCity(() => {
    riftComing.delete(p.id);
    const pl = world.getEntity(p.id) as Player | undefined;
    if (valid(pl)) openRiftNear(pl);
  });
}

/** Rifts can lead somewhere else than the ruined city (Battleworld): `to` names the place. */
const doors = new Map<string, (p: Player) => void>();
export function onRiftTo(to: string, enter: (p: Player) => void) {
  doors.set(to, enter);
}

export function openRiftNear(p: Player, to?: string, head = '§5§lINCURSION', sub = '§fA rift has opened. Step through.') {
  const f = yawDir(p.getRotation().y);
  const at = { x: p.location.x + f.x * 7, y: p.location.y + 0.2, z: p.location.z + f.z * 7 };
  const r = safe(() => p.dimension.spawnEntity('spidey:incursion_rift', at));
  if (!r) return;
  safe(() => r.setDynamicProperty('spidey:expire', Date.now() + 180000));
  if (to) safe(() => r.setDynamicProperty('spidey:to', to));
  safe(() => r.setRotation({ x: 0, y: p.getRotation().y + 180 }));
  sound(p.dimension, 'spidey.rift', at, 2, 1);
  particle(p.dimension, 'spidey:rift_spark', V.add(at, { x: 0, y: 1.5, z: 0 }));
  title(p, head, sub, 60);
}

export function enterCity(p: Player) {
  const w = wdata();
  // an older city (from an earlier version of the add-on) is rebuilt first, but only while nobody
  // is inside it
  const outdated = w.cityBuilt && w.cityVersion !== CITY_VERSION && !players().some((q) => inCity(q));
  if (!w.cityBuilt || outdated || building) {
    actionbar(p, `§5The rift is still stabilising... ${cityStatus()}`);
    buildCity();
    return;
  }
  const d = data(p);
  if (!inCity(p)) {
    d.home = { x: p.location.x, y: p.location.y, z: p.location.z, dim: p.dimension.id };
    save(p);
  }
  travelCooldown.set(p.id, system.currentTick + 80);
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.4, holdTime: 0.9, fadeOutTime: 1.2 }, fadeColor: { red: 0.9, green: 0.45, blue: 0.1 } }));
  sound(p.dimension, 'spidey.teleport', p.location, 1.5, 0.8);
  system.runTimeout(() => {
    if (!valid(p)) return;
    const arrival = toWorld(INFO.arrival);
    safe(() => p.teleport(arrival, { dimension: endDim(), rotation: { x: 0, y: INFO.arrivalYaw } }));
    system.runTimeout(() => {
      if (!valid(p)) return;
      ensureCityEntities();
      applyFog(p);
      arrivalCinematic(p);
      progress(p, 'rift_enter');
    }, 10);
  }, 14);
}

function arrivalCinematic(p: Player) {
  const arrival = toWorld(INFO.arrival);
  sound(p.dimension, 'spidey.rumble', arrival, 1.5, 0.5);
  arrivalScene(p, {
    arrival, planet: toWorld(INFO.planet), rift: toWorld(INFO.exitRift), skyline: toWorld({ x: 80, y: 20, z: 100 }),
    high: toWorld({ x: 40, y: 70, z: 20 }), mid: toWorld({ x: 22, y: 14, z: 70 }),
  }, () => {
    if (!valid(p)) return;
    const d = data(p);
    tell(p, '§fThis is §cEarth-96283§f — or what\'s left of it. Another Earth hangs in the sky. ' +
      (d.saga === 4 ? 'Find the §bEcho Fragments§f, then the §dIncursion Core§f.'
        : d.saga === 6 ? 'Get to the §acrater arena§f: that\'s where the heart is.' : 'The rift on the bridge leads home.'));
  });
}

export function exitCity(p: Player) {
  const d = data(p);
  travelCooldown.set(p.id, system.currentTick + 80);
  const home = d.home;
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.4, holdTime: 0.6, fadeOutTime: 1.0 }, fadeColor: { red: 1, green: 1, blue: 1 } }));
  sound(p.dimension, 'spidey.teleport', p.location, 1.5, 1.2);
  system.runTimeout(() => {
    if (!valid(p)) return;
    removeFog(p);
    stopMusic(p);
    if (home) {
      safe(() => p.teleport({ x: home.x, y: home.y + 0.2, z: home.z }, { dimension: world.getDimension(home.dim) }));
    } else {
      const sp = safe(() => p.getSpawnPoint());
      const ow = world.getDimension('overworld');
      const ds = world.getDefaultSpawnLocation();
      if (sp) safe(() => p.teleport(sp, { dimension: sp.dimension }));
      else {
        safe(() => p.addEffect('slow_falling', 600, { showParticles: false }));
        safe(() => p.teleport({ x: ds.x + 0.5, y: Math.min(ds.y, 200), z: ds.z + 0.5 }, { dimension: ow }));
      }
    }
  }, 14);
}

function applyFog(p: Player) {
  cmd(p, 'fog @s remove spidey_incursion');
  if (cmd(p, 'fog @s push spidey:incursion_fog spidey_incursion')) fogged.add(p.id);
}

export function removeFog(p: Player) {
  cmd(p, 'fog @s remove spidey_incursion');
  fogged.delete(p.id);
}

// ------------------------------------------------------------------ rifts
export function tickRifts() {
  const now = Date.now();
  for (const dimId of ['overworld', 'nether', 'the_end', CITY_DIM, BATTLE_DIM]) {
    const dim = world.getDimension(dimId);
    const rifts = safe(() => dim.getEntities({ type: 'spidey:incursion_rift' }), []) ?? [];
    for (const r of rifts) {
      const exp = safe(() => r.getDynamicProperty('spidey:expire')) as number | undefined;
      if (exp && now > exp) {
        particle(dim, 'spidey:rift_spark', V.add(r.location, { x: 0, y: 1.5, z: 0 }));
        safe(() => r.remove());
        continue;
      }
      const center = V.add(r.location, { x: 0, y: 1.6, z: 0 });
      particle(dim, 'spidey:vortex', center);
      if (system.currentTick % 10 === 0) particle(dim, 'spidey:portal_swirl', center);
      if (system.currentTick % 15 === 0) particle(dim, 'spidey:rift_debris', center);
      if (system.currentTick % 20 === 0) particle(dim, 'spidey:rift_spark', V.add(center, { x: rand(-1.5, 1.5), y: rand(-1.5, 1.5), z: rand(-1.5, 1.5) }));
      if (system.currentTick % 60 === 0) sound(dim, 'spidey.rift', center, 0.6, rand(0.9, 1.1));
      for (const p of safe(() => dim.getPlayers({ location: center, maxDistance: 2.2 }), []) ?? []) {
        if ((travelCooldown.get(p.id) ?? 0) > system.currentTick) continue;
        const to = safe(() => r.getDynamicProperty('spidey:to')) as string | undefined;
        travelCooldown.set(p.id, system.currentTick + 60);
        if (to && doors.has(to)) doors.get(to)!(p);
        else if (inCity(p) || dimId === BATTLE_DIM) exitCity(p);
        else enterCity(p);
      }
    }
  }
}

// ------------------------------------------------------------------ city ambience / objectives
const ECHO_TEXT = [
  'A bell tower. A man in black tore himself free of something that loved him too much — and chose to be himself again.',
  'Six cars, no brakes, one man holding the train back with his bare hands. The passengers carried him home.',
  'A little house in Queens. Breakfast on the table, a note on the fridge: "Be careful. Come home."',
];

const nextSky = new Map<string, { streak: number; pulse: number; glitch: number }>();

/**
 * The sky of a dying universe: burning debris streaks across it and crashes in the distance, the
 * colliding Earth pulses (a deep hum, the ground trembles, everything is pulled upward for a moment),
 * and reality glitches around you.
 */
function skyEvents(p: Player, t: number) {
  let n = nextSky.get(p.id);
  if (!n) {
    n = { streak: t + 100, pulse: t + 500, glitch: t + 300 };
    nextSky.set(p.id, n);
  }
  const dim = p.dimension;
  const at = p.location;
  if (t >= n.streak) {
    n.streak = t + Math.floor(rand(120, 260));
    const ang = rand(0, Math.PI * 2);
    const far = rand(40, 70);
    const end = { x: at.x + Math.cos(ang) * far, y: ORIGIN.y + rand(0, 6), z: at.z + Math.sin(ang) * far };
    const side = ang + rand(-1.2, 1.2);
    const start = { x: end.x + Math.cos(side) * 35, y: end.y + rand(45, 65), z: end.z + Math.sin(side) * 35 };
    for (let i = 0; i <= 14; i++) {
      system.runTimeout(() => {
        if (!valid(p)) return;
        const q = V.lerp(start, end, i / 14);
        particle(dim, 'spidey:ember', q);
        particle(dim, 'spidey:smoke', q);
        if (i === 14) {
          particle(dim, 'minecraft:huge_explosion_emitter', end);
          sound(dim, 'spidey.heavy_impact', end, 3, 0.55);
        }
      }, i);
    }
  }
  if (t >= n.pulse) {
    n.pulse = t + Math.floor(rand(700, 1100));
    sound(dim, 'spidey.core_hum', at, 1, 0.5);
    sound(dim, 'spidey.rumble', at, 0.8, 0.6);
    cmd(p, 'camerashake add @s 0.12 1.8 rotational');
    for (let i = 0; i < 10; i++) {
      particle(dim, 'spidey:rift_debris', { x: at.x + rand(-12, 12), y: at.y + rand(0, 6), z: at.z + rand(-12, 12) });
    }
    actionbar(p, '§6§lINCURSION PULSE §r§7- the other Earth is getting closer');
  }
  if (t >= n.glitch) {
    n.glitch = t + Math.floor(rand(400, 800));
    const g = { x: at.x + rand(-6, 6), y: at.y + rand(1, 4), z: at.z + rand(-6, 6) };
    for (let i = 0; i < 4; i++) particle(dim, 'spidey:glitch', V.add(g, { x: rand(-1, 1), y: rand(-1, 1), z: rand(-1, 1) }));
    particle(dim, 'spidey:rift_spark', g);
    sound(dim, 'spidey.rift', g, 0.5, rand(1.4, 1.8));
  }
}

/** Where 2.0.x built the city: in The End, at x/z 30000. */
function inOldCity(p: Player): boolean {
  if (p.dimension.id !== 'minecraft:the_end') return false;
  const l = p.location;
  return l.x > 29900 && l.x < 30300 && l.z > 29900 && l.z < 30300;
}

export function tickCityPlayer(p: Player) {
  // a player who logged off in the old city (2.0.x) would be stranded in The End: send them home
  if (system.currentTick % 40 === 0 && inOldCity(p) && (travelCooldown.get(p.id) ?? 0) <= system.currentTick) {
    tell(p, '§7The ruined city has moved into its own dimension. Taking you home - step through a rift to go back.');
    exitCity(p);
    return;
  }
  // the void below (or beyond the edge of the ruins) always spits you back out
  if (p.dimension.id === END && (p.location.y < ORIGIN.y - 48 || (!inCity(p) && system.currentTick % 20 === 0))) {
    safe(() => p.teleport(toWorld(INFO.arrival), { rotation: { x: 0, y: INFO.arrivalYaw } }));
    title(p, '', '§7The void spits you back out...', 40);
    safe(() => p.addEffect('slow_falling', 60, { showParticles: false }));
    return;
  }
  if (!inCity(p)) {
    if (fogged.has(p.id)) removeFog(p);
    nextSky.delete(p.id);
    return;
  }
  if (!fogged.has(p.id)) applyFog(p);
  const t = system.currentTick;
  const d = data(p);
  // ambience
  if (t % 20 === 0) {
    particle(p.dimension, 'spidey:ash', V.add(p.location, { x: 0, y: 6, z: 0 }));
    if (Math.random() < 0.5) particle(p.dimension, 'spidey:ember', p.location);
    if (Math.random() < 0.35) {
      particle(p.dimension, 'spidey:smoke', V.add(p.location, { x: rand(-14, 14), y: rand(2, 10), z: rand(-14, 14) }));
    }
  }
  skyEvents(p, t);
  // the colliding Earth pulls debris up toward the sky
  if (t % 30 === 0) {
    const r = toWorld(INFO.arena);
    particle(p.dimension, 'spidey:rift_debris', { x: r.x + rand(-20, 20), y: r.y + rand(5, 30), z: r.z + rand(-20, 20) });
  }
  if (t % 10 !== 0) return;
  // echoes
  for (const e of INFO.echoes) {
    const at = toWorld(e.pos);
    const dist = V.dist(at, p.location);
    // an echo you haven't collected marks itself with a rising column of light you can see from afar
    if (!d.echoes.includes(e.id) && dist < 120 && t % 20 === 0) particle(p.dimension, 'spidey:echo_beam', at);
    if (dist > 3) continue;
    if (d.echoes.includes(e.id)) {
      if (t % 100 === 0) actionbar(p, `§b${e.title}§7 — you already carry this echo.`);
      continue;
    }
    d.echoes.push(e.id);
    save(p);
    const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
    const left = inv?.addItem(new ItemStack('spidey:echo_fragment', 1));
    if (left) safe(() => p.dimension.spawnItem(left, p.location));
    echoPickupFx(p, at);
    title(p, `§b§lECHO ${d.echoes.length}/3`, `§f${e.title}`, 60);
    tell(p, `§b✦ Echo — ${e.title}: §7§o${ECHO_TEXT[e.id]}`);
    progress(p, 'echo');
  }
  // arena
  const arena = toWorld(INFO.arena);
  if (Math.hypot(p.location.x - arena.x, p.location.z - arena.z) < INFO.arenaRadius + 4 &&
    Math.abs(p.location.y - arena.y) < 14) {
    triggerArena(p);
  }
}


/** Collecting an echo: a burst of light, a chime and a flash of the memory it holds. */
export function echoPickupFx(p: Player, at: Vector3) {
  particle(p.dimension, 'spidey:echo_burst', at);
  particle(p.dimension, 'spidey:gold', at);
  sound(p.dimension, 'spidey.echo', at, 1.2, 1);
  psound(p, 'spidey.chapter', 0.5, 1.4);
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.05, holdTime: 0.1, fadeOutTime: 0.6 },
    fadeColor: { red: 0.55, green: 0.9, blue: 1 } }));
}

/** True when the core stands with its shield down (both guardians beaten); undefined if it isn't loaded. */
export function coreShieldDown(): boolean | undefined {
  const core = findNear('spidey:incursion_core', toWorld(INFO.core), 16)[0];
  if (!core) return undefined;
  return safe(() => core.getProperty('spidey:shield')) === false;
}

/** A rift for this player to step through, if one is open near them. */
export function riftNear(p: Player, r = 48): boolean {
  return (safe(() => p.dimension.getEntities({ location: p.location, maxDistance: r, type: 'spidey:incursion_rift' }), []) ?? []).length > 0;
}

/** Everything allowed in the city besides players: the two guardians, the core, scenery and effects. */
const CITY_ALLOWED = new Set(['spidey:deadpool', 'spidey:wolverine', 'spidey:incursion_core', 'minecraft:armor_stand']);

/** Doom's machines and your two allies, only while the Doomsday saga is being played in the city. */
const DOOM_CAST = new Set(['spidey:doombot', 'spidey:doom', 'spidey:echo_spider', 'spidey:world_heart']);
let doomInCity: () => boolean = () => false;
export function setDoomCheck(fn: () => boolean) {
  doomInCity = fn;
}

/** Debug only (/scriptevent spidey:citymobs allow), never saved: lets the test bots fight zombies in the city. */
let freeCity = false;
export function setFreeCity(v: boolean) {
  freeCity = v;
}

/** True for a mob that doesn't belong in the ruined city (monsters, animals, henchmen, Venom...). */
export function unwelcomeInCity(e: Entity): boolean {
  if (freeCity) return false;
  const type = safe(() => e.typeId) ?? '';
  if (type === 'minecraft:player' || CITY_ALLOWED.has(type)) return false;
  if (DOOM_CAST.has(type) && doomInCity()) return false;
  // living mobs only: items, xp, projectiles and the add-on's props and effects are left alone
  return !!safe(() => e.matches({ families: ['mob'] }), false);
}

/** Clear any mob that got into the city anyway (spawned before this version, or by natural spawning). */
export function sweepCity() {
  if (!wdata().cityBuilt) return;
  for (const e of safe(() => endDim().getEntities({ families: ['mob'] }), []) ?? []) {
    if (unwelcomeInCity(e)) safe(() => e.remove());
  }
}

export function cityPlayers(): Player[] {
  return players().filter(inCity);
}

// ------------------------------------------------------------------ the boss fight
/*
 * A one-on-one fight, one guardian at a time, and only as part of the story (the Incursion saga's
 * "Defeat Deadpool" and "Defeat Wolverine" steps): Deadpool first; once he is down, Wolverine drops
 * in. Beating Wolverine drops the core's shield. Every guardian is fought once: nothing respawns
 * after a kill, and the core never comes back by itself. Leave the arena (or die) mid-fight and the
 * guardian leaves too, then comes back fresh when you return. Replaying the saga resets the fight.
 */
export type ArenaStage = 'deadpool' | 'wolverine' | 'core' | 'done';
const GUARDIANS = ['spidey:deadpool', 'spidey:wolverine'];
const LEASH = INFO.arenaRadius + 12;   // a guardian further than this from the arena is brought back
const PRESENCE = INFO.arenaRadius + 26; // a player closer than this counts as "in the fight"

/** Set by the saga tracker: is this player on one of the fight steps? */
let fightWanted: (p: Player) => boolean = () => false;
export function setFightCheck(fn: (p: Player) => boolean) {
  fightWanted = fn;
}

export function arenaStage(): ArenaStage {
  const w = wdata();
  if (w.coreDestroyed) return 'done';
  if (w.wvBeaten) return 'core';
  if (w.dpBeaten) return 'wolverine';
  return 'deadpool';
}

/** Saga replay: the core comes back with its shield up and both guardians are waiting again. */
export function resetArena() {
  const w = wdata();
  w.dpBeaten = false;
  w.wvBeaten = false;
  w.coreDestroyed = false;
  wsave();
  for (const g of guardians()) safe(() => g.remove());
  if (w.cityBuilt) ensureCityEntities();
}

function guardians(): Entity[] {
  const dim = endDim();
  return GUARDIANS.flatMap((type) => safe(() => dim.getEntities({ type }), []) ?? []);
}

function theCore(): Entity | undefined {
  return findNear('spidey:incursion_core', toWorld(INFO.core), 16)[0];
}

/** Keep the core's shield in step with the fight (up until Wolverine is beaten). */
function syncCore(core: Entity | undefined) {
  if (!core) return;
  const up = !wdata().wvBeaten;
  if (safe(() => core.getProperty('spidey:shield')) !== up) safe(() => core.setProperty('spidey:shield', up));
  const tag = up ? 'Incursion Core' : 'Incursion Core (Exposed)';
  if (safe(() => core.nameTag) !== tag) safe(() => { core.nameTag = tag; });
}

/** Worlds from 2.1 and older: read the old fight's state from the core once. */
function migrateArena() {
  const w = wdata();
  if (w.arenaV2) return;
  const core = theCore();
  if (core) {
    if (safe(() => core.getProperty('spidey:shield')) === false) {
      w.dpBeaten = true;
      w.wvBeaten = true;
    }
  } else if (w.arenaClearTick > -99999) {
    // the core was destroyed in an older version
    w.dpBeaten = true;
    w.wvBeaten = true;
    w.coreDestroyed = true;
  } else {
    return; // not loaded yet: look again later
  }
  // leftover guardians from the old two-at-once fight: start clean
  for (const g of guardians()) safe(() => g.remove());
  w.arenaV2 = true;
  wsave();
}

let nextGuardianAt = 0;
let emptySince = -1;
let lastPolice = 0;

function inArena(p: Player, r = INFO.arenaRadius + 4): boolean {
  const arena = toWorld(INFO.arena);
  return Math.hypot(p.location.x - arena.x, p.location.z - arena.z) < r && Math.abs(p.location.y - arena.y) < 14;
}

function triggerArena(p: Player) {
  progress(p, 'arena');
  migrateArena();
  const st = arenaStage();
  if (st === 'done') return;
  const core = theCore();
  if (!core) {
    ensureCityEntities();
    return;
  }
  syncCore(core);
  if (st === 'core') return;
  if (guardians().length || system.currentTick < nextGuardianAt || !fightWanted(p)) return;
  spawnGuardian(st === 'deadpool' ? 'spidey:deadpool' : 'spidey:wolverine');
}

const seenIntro = new Set<string>();

function spawnGuardian(type: string) {
  const dp = type === 'spidey:deadpool';
  const home = toWorld(dp ? INFO.deadpool : INFO.wolverine);
  // Deadpool teleports in; Wolverine drops from the rooftops and lands with a slam
  const at = dp ? home : V.add(home, { x: 0, y: 16, z: 0 });
  const e = safe(() => endDim().spawnEntity(type, at));
  if (!e) return;
  safe(() => e.setDynamicProperty('spidey:home', home));
  bossEntrance(e);
  const dim = endDim();
  for (let i = 0; i < 6; i++) particle(dim, 'spidey:glitch', V.add(home, { x: rand(-1.5, 1.5), y: rand(0, 2.5), z: rand(-1.5, 1.5) }));
  particle(dim, 'spidey:shockwave', home);
  sound(dim, dp ? 'spidey.teleport' : 'spidey.snikt', home, 2.5, dp ? 1.1 : 0.9);
  sound(dim, 'spidey.rumble', home, 1.5, 0.7);
  const again = seenIntro.has(type);
  seenIntro.add(type);
  for (const pl of cityPlayers()) {
    cmd(pl, 'camerashake add @s 0.25 0.8 positional');
    if (again) {
      title(pl, dp ? '§c§lDEADPOOL' : '§e§lWOLVERINE', dp ? '§fBoss fight 1 of 2' : '§fBoss fight 2 of 2', 70);
    }
  }
  if (!again) {
    // the first time: an entrance cutscene (Wolverine's starts once he's landed)
    holdBoss(e, dp ? 150 : 175);
    system.runTimeout(() => {
      if (!valid(e)) return;
      for (const pl of cityPlayers().filter((q) => inArena(q, PRESENCE))) {
        villainIntro(pl, e, dp ? 'Deadpool' : 'Wolverine', dp ? 'Boss fight 1 of 2 · the Merc with a Mouth' : 'Boss fight 2 of 2 · adamantium and a bad temper',
          dp ? 'Hi! Big fan. Let\'s ruin this nice ruined city.' : 'You beat Wade? Lucky shot, bub.', () => undefined);
      }
    }, dp ? 4 : 28);
  }
  const lines: [number, string][] = dp
    ? (again
      ? [[30, '§cDeadpool:§f "Round two! I had a nap. And a chimichanga. Mostly the chimichanga."']]
      : [[30, '§cDeadpool:§f "Oh good, a Spider-Man. Do you know how hard it is to get a cameo in a block game?"'],
        [110, `§cDeadpool:§f "Logan's up next, but he called dibs on 'brooding in the corner'. So it's you and me, Spidey."`]])
    : (again
      ? [[30, '§eWolverine:§f "Back for more, bub?"']]
      : [[25, '§eWolverine:§f "Wade went down to a kid in pyjamas? ...Figures."'],
        [95, '§eWolverine:§f "My turn. Try not to bleed on the claws."']]);
  for (const [delay, msg] of lines) system.runTimeout(() => cityPlayers().forEach((pl) => tell(pl, msg)), delay);
}

/** Every second: one guardian at a time, the right one, staying in the arena; reset when nobody's there. */
export function tickArena() {
  const t = system.currentTick;
  if (t - lastPolice < 20) return;
  lastPolice = t;
  if (!wdata().cityBuilt || freeCity) return;
  const st = arenaStage();
  const want = st === 'deadpool' ? 'spidey:deadpool' : st === 'wolverine' ? 'spidey:wolverine' : undefined;
  const list = guardians();
  let kept: Entity | undefined;
  for (const g of list) {
    if (g.typeId !== want || kept) {
      // the wrong guardian for this point of the fight, or a second copy
      particle(g.dimension, 'spidey:glitch', g.location);
      safe(() => g.remove());
      continue;
    }
    kept = g;
  }
  syncCore(theCore());
  if (!kept) {
    emptySince = -1;
    return;
  }
  const arena = toWorld(INFO.arena);
  const home = (safe(() => kept!.getDynamicProperty('spidey:home')) as Vector3 | undefined) ?? arena;
  const l = kept.location;
  if (Math.hypot(l.x - arena.x, l.z - arena.z) > LEASH || l.y < arena.y - 8 || l.y > arena.y + 30) {
    particle(kept.dimension, 'spidey:glitch', l);
    safe(() => kept!.teleport(home));
    particle(kept.dimension, 'spidey:glitch', home);
  }
  // nobody left in the fight (left the arena or died): the guardian leaves, and comes back fresh
  const anyone = cityPlayers().some((pl) => inArena(pl, PRESENCE));
  if (anyone) {
    emptySince = -1;
    return;
  }
  if (emptySince < 0) emptySince = t;
  if (t - emptySince > 160) {
    particle(kept.dimension, 'spidey:glitch', kept.location);
    safe(() => kept!.remove());
    emptySince = -1;
  }
}

/** Called from the global death handler. */
export function onCityDeath(type: string, where: Vector3) {
  const w = wdata();
  if (type === 'spidey:deadpool' && !w.dpBeaten) {
    w.dpBeaten = true;
    wsave();
    nextGuardianAt = system.currentTick + 120;
    for (const pl of cityPlayers()) {
      progress(pl, 'deadpool_dead');
      title(pl, '§a§lDEADPOOL DOWN', '§7...something is coming', 60);
      tell(pl, '§cDeadpool:§f "Tell my agent... I want... a sequel..." §7(He\'ll be fine. He always is.)');
    }
    system.runTimeout(() => {
      for (const pl of cityPlayers()) {
        sound(pl.dimension, 'spidey.snikt', pl.location, 1.5, 0.85);
        tell(pl, '§7A metal §fSNIKT§7 echoes off the girders above you.');
      }
    }, 70);
  }
  if (type === 'spidey:wolverine' && !w.wvBeaten) {
    w.wvBeaten = true;
    wsave();
    for (const pl of cityPlayers()) {
      progress(pl, 'wolverine_dead');
      tell(pl, '§eWolverine:§f "...Not bad, kid. Now finish it." §7(He\'ll heal. Eventually.)');
    }
    system.runTimeout(() => {
      const core = theCore();
      if (!core) return;
      syncCore(core);
      sound(endDim(), 'spidey.core_hum', core.location, 2, 0.6);
      particle(endDim(), 'spidey:shockwave', core.location);
      for (const pl of cityPlayers()) title(pl, '§d§lSHIELD DOWN', '§fDestroy the Incursion Core!', 70);
    }, 30);
  }
  if (type === 'spidey:incursion_core') {
    w.coreDestroyed = true;
    w.arenaClearTick = system.currentTick;
    wsave();
    particle(endDim(), 'spidey:shockwave', where);
    for (let i = 0; i < 6; i++) {
      system.runTimeout(() => {
        particle(endDim(), 'spidey:rift_spark', V.add(where, { x: rand(-3, 3), y: rand(-2, 3), z: rand(-3, 3) }));
        particle(endDim(), 'minecraft:huge_explosion_emitter', V.add(where, { x: rand(-3, 3), y: rand(-2, 3), z: rand(-3, 3) }));
        sound(endDim(), 'random.explode', where, 2, rand(0.6, 0.9));
      }, i * 6);
    }
    for (const pl of cityPlayers()) {
      victoryStinger(pl);
      victoryScene(pl, where, toWorld(INFO.planet), () => undefined);
      title(pl, '§6§lVICTORY', '§fThe two Earths drift apart', 100);
      progress(pl, 'core_dead');
      const d = data(pl);
      d.stats.bosses++;
      save(pl);
      system.runTimeout(() => tell(pl, '§fThe city is quiet for the first time in years. The rift on the bridge will take you home.'), 120);
    }
  }
}
