import {
  BlockVolume, Dimension, Entity, ItemStack, Player, system, Vector3, world,
} from '@minecraft/server';
import { progress } from './bus';
import { arrivalScene, victoryScene } from './cinema';
import { stopMusic, victoryStinger } from './music';
import { cityInfo, CitySink, generateCity, SIZE } from './citygen';
import { data, save, wdata, wsave } from './data';
import {
  actionbar, cmd, particle, players, psound, rand, safe, sound, tell, title, V, valid, yawDir,
} from './util';

/** The ruined city is built far out in The End, where the void below and the dark sky sell the
 *  "torn loose from its universe" look. */
export const ORIGIN: Vector3 = { x: 30000, y: 140, z: 30000 };
export const END = 'minecraft:the_end';
const CITY_VERSION = 2;
const INFO = cityInfo();

export const toWorld = (v: Vector3): Vector3 => ({ x: ORIGIN.x + v.x, y: ORIGIN.y + v.y, z: ORIGIN.z + v.z });

function endDim(): Dimension {
  return world.getDimension('the_end');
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

export function cityStatus(): string {
  if (wdata().cityBuilt) return 'stable';
  return building ? `forming ${Math.round(buildPct * 100)}%` : 'not yet formed';
}

class WorldSink implements CitySink {
  constructor(private dim: Dimension) {}
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string) {
    // clip to the ticking area so nothing is written into unloaded chunks
    const ax = Math.max(0, Math.min(x0, x1)), bx = Math.min(SIZE - 1, Math.max(x0, x1));
    const ay = Math.min(y0, y1), by = Math.min(Math.max(y0, y1), 255 - ORIGIN.y);
    const az = Math.max(0, Math.min(z0, z1)), bz = Math.min(SIZE - 1, Math.max(z0, z1));
    if (ax > bx || az > bz || ay > by) return;
    const dx = bx - ax + 1, dz = bz - az + 1;
    const layers = Math.max(1, Math.floor(32768 / (dx * dz)));
    for (let y = ay; y <= by; y += layers) {
      const yy = Math.min(by, y + layers - 1);
      try {
        this.dim.fillBlocks(new BlockVolume(toWorld({ x: ax, y, z: az }), toWorld({ x: bx, y: yy, z: bz })), block,
          { ignoreChunkBoundErrors: true });
      } catch (e) {
        failures++;
        if (failures < 5) console.warn(`[spidey] fill ${block} failed: ${e}`);
      }
    }
  }
  set(x: number, y: number, z: number, block: string) {
    if (x < 0 || z < 0 || x >= SIZE || z >= SIZE || y > 255 - ORIGIN.y) return;
    try {
      this.dim.setBlockType(toWorld({ x, y, z }), block);
    } catch (e) {
      failures++;
      if (failures < 5) console.warn(`[spidey] set ${block} failed: ${e}`);
    }
  }
}
let failures = 0;

function areaLoaded(dim: Dimension): boolean {
  for (const [x, z] of [[0, 0], [SIZE - 1, 0], [0, SIZE - 1], [SIZE - 1, SIZE - 1], [80, 80]]) {
    if (!safe(() => dim.isChunkLoaded(toWorld({ x, y: 0, z })), false)) return false;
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
  failures = 0;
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
  if (wdata().cityVersion > 0) {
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
  console.warn(`[spidey] city generated in ${Date.now() - t0} ms with ${failures} failures`);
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
  const coreAlive = findNear('spidey:incursion_core', toWorld(INFO.core), 12).length > 0;
  const w = wdata();
  if (!coreAlive && system.currentTick - w.arenaClearTick > 2400) {
    const core = ensure('spidey:incursion_core', INFO.core, 12);
    safe(() => core?.setProperty('spidey:shield', true));
  }
}

// ------------------------------------------------------------------ travel
const fogged = new Set<string>();
const travelCooldown = new Map<string, number>();

export function beginIncursionSaga(p: Player) {
  tell(p, '§fThe sky over you §ccracks like glass§f. Spider-OS: "Two universes are touching. Stay back." §7(You won\'t.)');
  sound(p.dimension, 'spidey.rumble', p.location, 1.5, 0.6);
  if (!wdata().cityBuilt) actionbar(p, '§5The other universe is bleeding through...');
  buildCity(() => {
    const pl = world.getEntity(p.id) as Player | undefined;
    if (valid(pl)) openRiftNear(pl);
  });
}

export function openRiftNear(p: Player) {
  const f = yawDir(p.getRotation().y);
  const at = { x: p.location.x + f.x * 7, y: p.location.y + 0.2, z: p.location.z + f.z * 7 };
  const r = safe(() => p.dimension.spawnEntity('spidey:incursion_rift', at));
  if (!r) return;
  safe(() => r.setDynamicProperty('spidey:expire', Date.now() + 180000));
  safe(() => r.setRotation({ x: 0, y: p.getRotation().y + 180 }));
  sound(p.dimension, 'spidey.rift', at, 2, 1);
  particle(p.dimension, 'spidey:rift_spark', V.add(at, { x: 0, y: 1.5, z: 0 }));
  title(p, '§5§lINCURSION', '§fA rift has opened. Step through.', 60);
}

export function enterCity(p: Player) {
  if (!wdata().cityBuilt) {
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
      (d.saga === 4 ? 'Find the §bEcho Fragments§f, then the §dIncursion Core§f.' : 'The rift on the bridge leads home.'));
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
  for (const dimId of ['overworld', 'nether', 'the_end']) {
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
        if (inCity(p)) exitCity(p);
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

export function tickCityPlayer(p: Player) {
  if (!inCity(p)) {
    if (fogged.has(p.id)) removeFog(p);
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
  // the colliding Earth pulls debris up toward the sky
  if (t % 30 === 0) {
    const r = toWorld(INFO.arena);
    particle(p.dimension, 'spidey:rift_debris', { x: r.x + rand(-20, 20), y: r.y + rand(5, 30), z: r.z + rand(-20, 20) });
  }
  // the void spits you back
  if (p.location.y < ORIGIN.y - 48) {
    safe(() => p.teleport(toWorld(INFO.arrival), { rotation: { x: 0, y: INFO.arrivalYaw } }));
    title(p, '', '§7The void spits you back out...', 40);
    safe(() => p.addEffect('slow_falling', 60, { showParticles: false }));
  }
  if (t % 10 !== 0) return;
  // echoes
  for (const e of INFO.echoes) {
    const at = toWorld(e.pos);
    if (V.dist(at, p.location) > 3) continue;
    if (d.echoes.includes(e.id)) {
      if (t % 100 === 0) actionbar(p, `§b${e.title}§7 — you already carry this echo.`);
      continue;
    }
    d.echoes.push(e.id);
    save(p);
    const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
    const left = inv?.addItem(new ItemStack('spidey:echo_fragment', 1));
    if (left) p.dimension.spawnItem(left, p.location);
    psound(p, 'spidey.chapter', 0.7, 1.3);
    particle(p.dimension, 'spidey:gold', at);
    title(p, `§b§l${e.title.toUpperCase()}`, `§7Echo ${d.echoes.length}/3`, 60);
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

let lastArenaIntro = -99999;

function bossesAlive(): Entity[] {
  const at = toWorld(INFO.arena);
  return [...findNear('spidey:deadpool', at, 80), ...findNear('spidey:wolverine', at, 80)];
}

export function cityPlayers(): Player[] {
  return players().filter(inCity);
}

function triggerArena(p: Player) {
  progress(p, 'arena');
  const t = system.currentTick;
  const core = findNear('spidey:incursion_core', toWorld(INFO.core), 16)[0];
  if (!core) {
    if (t - wdata().arenaClearTick > 2400) ensureCityEntities();
    return;
  }
  const shield = safe(() => core.getProperty('spidey:shield')) as boolean | undefined;
  if (!shield || bossesAlive().length) return;
  if (t - lastArenaIntro < 200) return;
  lastArenaIntro = t;
  const dp = safe(() => endDim().spawnEntity('spidey:deadpool', toWorld(INFO.deadpool)));
  const wv = safe(() => endDim().spawnEntity('spidey:wolverine', toWorld(INFO.wolverine)));
  for (const e of [dp, wv]) {
    if (!e) continue;
    particle(e.dimension, 'spidey:glitch', e.location);
    safe(() => e.setProperty('spidey:anim', e === dp ? 7 : 2));
    system.runTimeout(() => safe(() => e.setProperty('spidey:anim', 0)), 50);
  }
  sound(endDim(), 'spidey.snikt', toWorld(INFO.wolverine), 2, 1);
  for (const pl of cityPlayers()) {
    title(pl, '§c§lDEADPOOL §f& §e§lWOLVERINE', '§7Guardians of the Incursion Core', 90);
  }
  system.runTimeout(() => {
    for (const pl of cityPlayers()) {
      tell(pl, '§cDeadpool:§f "Oh good, a Spider-Man. Do you know how hard it is to get a cameo in a block game?"');
    }
  }, 40);
  system.runTimeout(() => {
    for (const pl of cityPlayers()) tell(pl, '§eWolverine:§f "Quit talkin\'. Kid wants a fight, kid gets a fight."');
  }, 110);
}

/** Called from the global death handler. */
export function onCityDeath(type: string, where: Vector3) {
  if (type === 'spidey:wolverine' || type === 'spidey:deadpool') {
    for (const pl of cityPlayers()) progress(pl, 'bosses_dead');
    if (type === 'spidey:wolverine') {
      for (const pl of cityPlayers()) tell(pl, '§cDeadpool:§f "He\'ll be fine. He\'s always fine. It\'s kind of his whole thing."');
    } else {
      for (const pl of cityPlayers()) tell(pl, '§eWolverine:§f "...He\'ll grow back. Unfortunately."');
    }
    system.runTimeout(() => {
      if (bossesAlive().length) return;
      const core = findNear('spidey:incursion_core', toWorld(INFO.core), 16)[0];
      if (!core) return;
      safe(() => core.setProperty('spidey:shield', false));
      safe(() => { core.nameTag = 'Incursion Core (Exposed)'; });
      sound(endDim(), 'spidey.core_hum', core.location, 2, 0.6);
      for (const pl of cityPlayers()) {
        title(pl, '§d§lSHIELD DOWN', '§fDestroy the Incursion Core!', 70);
      }
    }, 20);
  }
  if (type === 'spidey:incursion_core') {
    wdata().arenaClearTick = system.currentTick;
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
      title(pl, '§6§lINCURSION AVERTED', '§fThe two Earths begin to drift apart', 100);
      progress(pl, 'core_dead');
      const d = data(pl);
      d.stats.bosses++;
      save(pl);
      system.runTimeout(() => tell(pl, '§fThe city is quiet for the first time in years. The rift on the bridge will take you home.'), 120);
    }
  }
}
