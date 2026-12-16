// The DBMon story, "The Dreamroot Saga": a prologue, 11 chapters and a postgame. Quests are either
// event scenes (go to a place: NPCs wait there, a cutscene with camera shots, dialogue, battles and
// legendary encounters plays) or goals (earn a badge, become Champion) that complete on their own.
// Story mode can be switched off in Settings; then nothing here runs and gyms are not gated.
import { Player, Entity, Vector3, Dimension, system, world, InputPermissionCategory, EasingType, WeatherType, type EntityRidingComponent, type EntityRideableComponent } from '@minecraft/server';
import { SPECIES, SPECIES_BY_KEY } from '../core/data';
import { makeMon, typeEffect, healFull } from '../core/mon';
import type { MonData } from '../core/types';
import { getData, markDirty, saveData, badgeCount, type StoryData, type PlayerData } from './store';
import { say, talk, setDialogTag } from './dialog';
import { confirm, choose } from './forms';
import { startBattle, inBattle, battleBusy, type BattleOptions } from './battle';
import { evolveForLevel, type TrainerDef } from './trainers';
import { spawnNpc, npcInfo, siteById, spot, gymLocation, leagueLocation, labLocation, outpostLocal, frontOf, NPC_SKIN } from './world';
import { allGroves, nearestGrove, elderHollow } from './grove';
import { spawnWild, setPose, setTint, play, cry, POSE, TINT } from './mons';
import { hudBanner, hudRefresh, battleHudMode, setQuestProvider } from './hud';
import { Cam, centerOf, vars } from './fx';
import { giveItem } from './inventory';
import { add, sub, mul, norm, dist2, particle, sound, psound, msg, npcAnim, isValid, sleep, errorLog, groundAt, onlinePlayers, colorVars, sizeVars, lerp3 } from './util';

// ------------------------------------------------------------------------------------------ state
const STARTER_KEYS = SPECIES.filter((s) => s.rarity === 'starter' && s.stage === 1).map((s) => s.key);
export function storyOf(p: Player): StoryData {
  const d = getData(p);
  if (!d.story) {
    d.story = { q: d.starter ? 1 : 0, on: true, f: [], rs: d.starter ? pickRival(d.starter, p.name) : '', rw: 0, rl: 0, v: STORY_V };
    // a save from before the story: pick it up where the trainer already is (Champions go straight to the postgame)
    const b = badgeCount(d);
    if (d.champion >= 1) d.story.q = QI('post_elderoot');
    else if (b > 0) d.story.q = QI(`badge${Math.min(8, b)}`) + 1;
    markDirty(p);
  }
  const s = d.story;
  if ((s.v ?? 1) < STORY_V) {
    // older saves count quests in an older list: find the same quest in the new one. Finished stories go on
    // to the new postgame chapter (Psylith); a story past the Outpost skips its new scene (Malvek tells it later).
    const id = V1_IDS[s.q];
    const n = id === 'complete' ? QI('post_psylith') : id ? QI(id) : -1;
    if (n >= 0) s.q = n;
    s.v = STORY_V;
    markDirty(p);
  }
  return s;
}
/** The quest list `q` indexed before Psylith's chapters were added (story version 1). */
const V1_IDS = ['pro_rival', 'grove1', 'badge1', 'rival2', 'badge2', 'moonwell', 'voltworks', 'badge3', 'ring', 'rival3', 'badge4', 'stormcrest', 'badge5',
  'rival4', 'badge6', 'badge7', 'out_gate', 'out_vex', 'out_malvek', 'badge8', 'nightfall', 'summit', 'champion', 'post_elderoot', 'post_somnara', 'post_malvek', 'complete'];
const STORY_V = 2;
export const storyOn = (p: Player) => !!getData(p).starter && storyOf(p).on;
/** The prologue was cut short (quit or crash mid-scene): the Professor starts it again. */
export const needsPrologue = (p: Player) => storyOn(p) && storyOf(p).q === 0;
const flag = (p: Player, f: string) => storyOf(p).f.includes(f);
function setFlag(p: Player, f: string) { const s = storyOf(p); if (!s.f.includes(f)) { s.f.push(f); markDirty(p); saveData(p); } }
const topLevel = (d: PlayerData) => d.party.reduce((m, x) => Math.max(m, x.lv), 1);
/** Story NPCs and legends that only live for a running scene (swept if a scene was cut short). */
const TEMP_TAG = 'dbm_story_temp';
const liveTemps = new Set<string>();
export const SCENE_TAG = 'dbm_scene';

/** The rival takes the starter whose element beats yours (a different one each world/player name). */
export function pickRival(starter: string, seed: string): string {
  const mine = SPECIES_BY_KEY[starter]?.types ?? [];
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  const strong = STARTER_KEYS.filter((k) => k !== starter && typeEffect(SPECIES_BY_KEY[k].types[0], mine) > 1 && !SPECIES_BY_KEY[k].types.some((t) => mine.includes(t)));
  const pool = strong.length ? strong : STARTER_KEYS.filter((k) => k !== starter);
  return pool[Math.abs(h) % pool.length];
}

// ------------------------------------------------------------------------------------------ teams
function mk(key: string, lv: number, ot: string): MonData {
  const k = evolveForLevel(key, lv);
  const m = makeMon(k, lv, { ot });
  return m;
}
const team = (ot: string, list: [string, number][]) => list.map(([k, lv]) => mk(k, lv, ot));
function trainer(id: string, name: string, title: string, npc: string, t: MonData[], reward: number, quote: string, lose: string, o: Partial<TrainerDef> = {}): TrainerDef {
  return { id: `story:${id}`, name, title, npc, kind: 'story', ai: 2, team: t, reward, quote, lose, ...o };
}
const finalOf = (k: string) => { let s = SPECIES_BY_KEY[k]; for (let i = 0; i < 4 && s?.evolves?.length; i++) s = SPECIES_BY_KEY[s.evolves[0].to] ?? s; return s?.key ?? k; };
const RIVAL_SUPPORT = ['chirplet', 'rivetpup', 'drakelet', 'sparkeel', 'jellop', 'duskit', 'fogglet'];
const RIVAL_LEVELS = [[5], [14, 15, 17], [27, 28, 29, 31], [37, 38, 39, 40, 42], [58, 59, 60, 61, 62, 64]];
/** Rook's team for encounter `stage` (0..4, 5 = postgame rematch). He leads with whatever counters your lead. */
function rivalTeam(p: Player, stage: number): { team: MonData[]; mega: boolean } {
  const s = storyOf(p);
  const d = getData(p);
  const rs = s.rs || pickRival(d.starter, p.name);
  const lvls = stage < RIVAL_LEVELS.length ? RIVAL_LEVELS[stage] : (() => { const t = Math.min(98, topLevel(d) + 3); return [t - 4, t - 3, t - 2, t - 2, t - 1, t]; })();
  const rsTypes = SPECIES_BY_KEY[rs]?.types ?? [];
  let support = RIVAL_SUPPORT.filter((k) => !SPECIES_BY_KEY[k].types.some((t) => rsTypes.includes(t)));
  const mega = stage >= 3;
  if (mega && !SPECIES_BY_KEY[finalOf(rs)]?.mega) support = ['stormtalon', ...support.filter((k) => k !== 'chirplet')];
  const t = lvls.slice(0, -1).map((lv, i) => mk(support[i % support.length], lv, 'Rook'));
  t.push(mk(rs, lvls[lvls.length - 1], 'Rook'));
  // counter-lead: the member whose types hit the player's lead hardest goes first (the ace stays last)
  const lead = d.party.find((m) => m.hp > 0);
  if (lead && t.length > 2) {
    const lt = SPECIES_BY_KEY[lead.sp]?.types ?? [];
    let best = 0, bv = -1;
    for (let i = 0; i < t.length - 1; i++) { const v = Math.max(...(SPECIES_BY_KEY[t[i].sp]?.types ?? []).map((x) => typeEffect(x, lt))); if (v > bv) { bv = v; best = i; } }
    t.unshift(t.splice(best, 1)[0]);
  }
  return { team: t, mega };
}
function rivalDef(p: Player, stage: number): TrainerDef {
  const { team: t, mega } = rivalTeam(p, stage);
  const quotes = ['Let\'s see what our partners are made of!', 'I\'ve been training non-stop. Watch this!', 'No holding back this time.', 'Ready to see my partner\'s true power?', 'Just us. Like the very first day.', 'Rematch! Loser buys the berry tarts!'];
  return trainer(`rival${stage}`, 'Rook', 'Rival', 'rival', t, 400 + stage * 1600, quotes[Math.min(stage, 5)], 'Next time it\'s mine!', { ai: stage >= 2 ? 3 : 2, megaRing: mega, items: stage >= 2 ? { super_tonic: stage >= 4 ? 3 : 1 } : undefined });
}
const RIVAL_MUSIC = 'dbmon.music.battle_rival', HOLLOW_MUSIC = 'dbmon.music.battle_hollow', LEGEND_MUSIC = 'dbmon.music.battle_legend';

// ------------------------------------------------------------------------------------------ places
const P = (x: number, z: number, y = 64): Vector3 => ({ x, y, z });
function groveSpot(i: number): Vector3 | undefined {
  const g = allGroves()[i];
  return g ? P(g.cx + 0.5, g.cz + 0.5, g.gy !== undefined ? g.gy + 1 : 64) : undefined;
}
function labInside(lx: number, lz: number): Vector3 | undefined { const s = siteById('lab'); return s ? spot(s, lx, 1, lz) : undefined; }
function ground(dim: Dimension, at: Vector3, yHint: number): Vector3 {
  // nearest floor to the spot's own height first (never the roof above it), then to the hint height
  return groundAt(dim, at.x, at.y + 1, at.z, 8)
    ?? groundAt(dim, at.x, yHint + 1, at.z, 12)
    ?? { x: Math.floor(at.x) + 0.5, y: yHint, z: Math.floor(at.z) + 0.5 };
}
function dirText(p: Player, at: Vector3): string {
  const dx = at.x - p.location.x, dz = at.z - p.location.z;
  const d = Math.round(Math.hypot(dx, dz) / 5) * 5;
  if (d < 12) return 'here';
  const a = (Math.atan2(dx, -dz) * 180) / Math.PI;
  return `${d}m ${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((a + 360) % 360) / 45) % 8]}`;
}

// ------------------------------------------------------------------------------------------ scenes
interface Cast { key: string; npc: string; name: string; off: [number, number] }
class Scene {
  readonly cam: Cam;
  readonly dim: Dimension;
  temps: Entity[] = [];
  constructor(readonly p: Player, readonly q: Quest) { this.cam = new Cam(p, true); this.dim = p.dimension; }
  private ownRes = false;
  lock() {
    const p = this.p;
    if (!p.isValid) return;
    try { p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, false); } catch { /* */ }
    battleHudMode(p, true);
    try { p.addTag(SCENE_TAG); } catch { /* */ }
    // keep a potion's resistance; otherwise protect the frozen player for the whole scene
    try { if (!p.getEffect('resistance') || this.ownRes) { p.addEffect('resistance', 20 * 600, { amplifier: 4, showParticles: false }); this.ownRes = true; } } catch { /* */ }
    try { const mount = (p.getComponent('minecraft:riding') as EntityRidingComponent | undefined)?.entityRidingOn; (mount?.getComponent('minecraft:rideable') as EntityRideableComponent | undefined)?.ejectRider(p); } catch { /* */ }
  }
  unlock() {
    const p = this.p;
    if (!p.isValid) return;
    try { p.camera.clear(); } catch { /* */ }
    try { p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, true); } catch { /* */ }
    battleHudMode(p, false);
    try { p.removeTag(SCENE_TAG); } catch { /* */ }
    if (this.ownRes) try { p.removeEffect('resistance'); this.ownRes = false; } catch { /* */ }
  }
  begin() { setDialogTag(this.p, `Chapter ${this.q.ch} - ${CHAPTERS[this.q.ch]}`); this.lock(); }
  private undo: (() => void)[] = [];
  /** Runs when the scene ends, however it ends (puts back blocks the scene placed). */
  onEnd(f: () => void) { this.undo.push(f); }
  end() {
    for (const f of this.undo.splice(0)) try { f(); } catch { /* */ }
    this.unlock();
    if (this.p.isValid) setDialogTag(this.p, '');
    for (const e of this.temps) { try { liveTemps.delete(e.id); } catch { /* */ } if (isValid(e)) try { e.remove(); } catch { /* */ } }
    this.temps = [];
  }
  private keep(e: Entity) { this.temps.push(e); try { e.addTag(TEMP_TAG); liveTemps.add(e.id); } catch { /* */ } }
  /** Runs a battle; the battle owns the camera meanwhile. */
  async battle(o: BattleOptions): Promise<'win' | 'lose' | 'capture' | 'run' | 'abort'> {
    let res: 'win' | 'lose' | 'capture' | 'run' | 'abort' = 'abort';      // stays 'abort' if the battle never started
    if (!getData(this.p).party.some((m) => m.hp > 0)) this.heal('A warm dream restored your');
    this.unlock();
    await startBattle(this.p, { ...o, onEnd: (_pl, r) => { res = r; } });
    if (!this.p.isValid) return 'abort';
    this.lock();
    return res;
  }
  /** Story NPC that lives only for this scene. */
  npc(id: string, name: string, at: Vector3, face?: Vector3): Entity | undefined {
    const e = spawnNpc(this.dim, ground(this.dim, at, this.p.location.y), { id, role: 'story', site: `story:${this.q.id}`, name }, face ?? this.p.location);
    if (e) { try { e.addTag('dbm_story'); } catch { /* */ } this.keep(e); }
    return e;
  }
  cast(key: string): Entity | undefined {
    try { return this.dim.getEntities({ type: 'dbmon:npc', tags: [`dbm_sq:${this.q.id}:${key}`], location: this.p.location, maxDistance: 64 })[0]; } catch { return undefined; }
  }
  // ---- camera language
  eye(e: Entity | Vector3): Vector3 {
    if (!('typeId' in e)) return e;
    const tall = e.typeId === 'minecraft:player' || e.typeId === 'dbmon:npc';
    return tall ? add(e.location, { x: 0, y: 1.55, z: 0 }) : centerOf(e);
  }
  /** Close-up of a speaker's face from the listener's side. */
  close(e: Entity | undefined, toward?: Entity | Vector3, dist = 2.3, side = 0.55, ease = 0.6) {
    if (!isValid(e)) return;
    const a = this.eye(e);
    const b = toward && (!('typeId' in toward) || isValid(toward)) ? this.eye(toward) : this.eye(this.p);
    const f = norm({ x: b.x - a.x, y: 0, z: b.z - a.z });
    const r = { x: -f.z, y: 0, z: f.x };
    this.cam.shot(add(add(a, mul(f, dist)), add(mul(r, side), { x: 0, y: 0.15, z: 0 })), a, ease);
  }
  /** Over the player's shoulder toward someone. */
  over(e: Entity | undefined, ease = 0.6) {
    if (!isValid(e)) return;
    const a = this.eye(this.p), b = this.eye(e);
    const f = norm({ x: b.x - a.x, y: 0, z: b.z - a.z });
    const r = { x: -f.z, y: 0, z: f.x };
    this.cam.shot(add(add(a, mul(f, -1.7)), add(mul(r, 0.75), { x: 0, y: 0.35, z: 0 })), b, ease);
  }
  /** Wide establishing shot of a place from a compass angle. */
  wide(center: Vector3, ang: number, dist: number, h: number, ease = 1.2) {
    const a = (ang * Math.PI) / 180;
    this.cam.shot({ x: center.x + Math.sin(a) * dist, y: center.y + h, z: center.z - Math.cos(a) * dist }, add(center, { x: 0, y: 1, z: 0 }), ease);
  }
  async orbit(center: Vector3, r: number, h: number, a0: number, a1: number, ticks: number, lookUp = 1) {
    const steps = Math.max(1, Math.round(ticks / 5));
    for (let i = 0; i <= steps; i++) {
      const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
      this.cam.shot({ x: center.x + Math.sin(a) * r, y: center.y + h, z: center.z - Math.cos(a) * r }, add(center, { x: 0, y: lookUp, z: 0 }), 0.3, EasingType.Linear);
      await sleep(5);
    }
  }
  face(e: Entity | undefined, at: Vector3) { if (isValid(e)) try { e.teleport(e.location, { facingLocation: at }); } catch { /* */ } }
  async walk(e: Entity | undefined, to: Vector3, ticks = 30) {
    if (!isValid(e)) return;
    const from = e.location;
    const dest = ground(this.dim, to, from.y);
    npcAnim(e, 'walk');
    // follow the terrain step by step: up and down slopes, never through the air
    let y = from.y;
    for (let i = 1; i <= ticks; i++) {
      if (!isValid(e)) return;
      const at = lerp3(from, dest, i / ticks);
      const g = groundAt(this.dim, at.x, y + 1, at.z, 3);
      if (g && Math.abs(g.y - y) <= 1.6) y = g.y;
      try { e.teleport({ x: at.x, y, z: at.z }, { facingLocation: add(dest, mul(norm(sub(dest, from)), 4)) }); } catch { return; }
      await sleep(1);
    }
  }
  poof(e: Entity | undefined) {
    if (!isValid(e)) return;
    particle(this.dim, 'dbmon:hollow_smoke', add(e.location, { x: 0, y: 1, z: 0 }));
    sound(this.dim, 'mob.endermen.portal', e.location, 0.8, 0.7);
    try { e.remove(); } catch { /* */ }
  }
  async leave(e: Entity | undefined, away: Vector3) {
    if (!isValid(e)) return;
    await this.walk(e, add(e.location, mul(norm(sub(e.location, away)), 7)), 34);
    if (isValid(e)) try { e.remove(); } catch { /* */ }
  }
  heal(by?: string) {
    const d = getData(this.p);
    for (const m of d.party) healFull(m);
    markDirty(this.p);
    particle(this.dim, 'dbmon:heal', add(this.p.location, { x: 0, y: 1, z: 0 }));
    psound(this.p, 'dbmon.sfx.heal_station');
    msg(this.p, `§d${by ?? 'Your'} DBMon were fully healed.`);
    hudRefresh(this.p);
  }
  /** A legendary as a still figure for visions (no battle, removed with the scene). */
  vision(key: string, at: Vector3, lv = 70): Entity | undefined {
    const e = spawnWild(this.dim, ground(this.dim, at, this.p.location.y), makeMon(key, lv, { ot: '' }));
    if (!e) return undefined;
    try { e.addTag('dbmon_inbattle'); e.triggerEvent('dbmon:to_frozen'); e.nameTag = ''; } catch { /* */ }
    this.face(e, this.p.location);
    this.keep(e);
    return e;
  }
  /** A wild legendary to battle (left in the world only if it is still valid afterwards and caught/beaten handled). */
  legend(key: string, lv: number, at: Vector3): Entity | undefined {
    const m = makeMon(key, lv, { ot: '' });
    const e = spawnWild(this.dim, ground(this.dim, at, this.p.location.y), m);
    // held still for the camera until the battle starts (the battle freezes and releases it itself)
    if (e) { try { e.triggerEvent('dbmon:to_frozen'); } catch { /* */ } this.face(e, this.p.location); this.keep(e); }
    return e;
  }
  fade(hex = '#000000', inT = 0.4, hold = 0.4, out = 0.6) { this.cam.fade(hex, inT, hold, out); }
  shake(i = 0.6, s = 0.8) { this.cam.shake(i, s); }
}
const solo = () => onlinePlayers().length <= 1;
const setNight = () => { if (solo()) try { world.setTimeOfDay(14000); } catch { /* */ } };
const setStorm = (dim: Dimension, on: boolean) => { if (solo()) try { dim.setWeather(on ? WeatherType.Thunder : WeatherType.Clear, on ? 20 * 240 : 20 * 600); } catch { /* */ } };

// ---- Project Lithos: the stasis pod Psylith wakes in (scene-only blocks, always put back)
interface PodBlock { at: Vector3; type: string; layer: number; glass: boolean }
/** A 5x5 pod around `c`: blackstone pillars, glass walls, a lit cap. Only fills air, so nothing of the outpost is lost. */
function podPlan(c: Vector3): PodBlock[] {
  const bx = Math.floor(c.x), by = Math.floor(c.y), bz = Math.floor(c.z);
  const out: PodBlock[] = [];
  for (let y = 0; y <= 4; y++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2, corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
    let type = '';
    if (y === 4) type = dx === 0 && dz === 0 ? 'minecraft:sea_lantern' : corner ? '' : edge ? 'minecraft:polished_blackstone_bricks' : 'minecraft:purple_stained_glass';
    else if (corner) type = y === 3 ? 'minecraft:crying_obsidian' : 'minecraft:chiseled_polished_blackstone';
    else if (edge) type = y === 0 ? 'minecraft:polished_blackstone_bricks' : 'minecraft:glass';
    if (type) out.push({ at: { x: bx + dx, y: by + y, z: bz + dz }, type, layer: y, glass: type.endsWith('glass') });
  }
  return out;
}
/** Raises the pod a layer at a time (it slides up out of the floor). Returns the blocks it placed. */
async function raisePod(sc: Scene, c: Vector3): Promise<PodBlock[]> {
  const placed: PodBlock[] = [];
  sc.onEnd(() => clearPod(sc.dim, placed, false));
  const plan = podPlan(c);
  for (let layer = 0; layer <= 4; layer++) {
    for (const b of plan) {
      if (b.layer !== layer) continue;
      try { const blk = sc.dim.getBlock(b.at); if (blk?.isAir) { blk.setType(b.type); placed.push(b); } } catch { /* unloaded */ }
    }
    sound(sc.dim, 'tile.piston.out', c, 0.9, 0.6 + layer * 0.08);
    particle(sc.dim, 'dbmon:dust_ring', add(c, { x: 0, y: 0.1, z: 0 }), colorVars('#6a5a8a', 2.6));
    sc.shake(0.15, 0.3);
    await sleep(6);
  }
  return placed;
}
/** Takes the pod away again: glass shatters (no drops), the rest just disappears. */
function clearPod(dim: Dimension, placed: PodBlock[], shatter: boolean) {
  for (const b of placed.splice(0)) {
    try {
      const blk = dim.getBlock(b.at);
      if (!blk || blk.typeId !== b.type) continue;            // something else is there now: leave it
      if (shatter && b.glass) dim.runCommand(`setblock ${b.at.x} ${b.at.y} ${b.at.z} air destroy`);
      else blk.setType('minecraft:air');
    } catch { /* */ }
  }
}
/** The three dark stones that orbit Psylith. */
function heartstones(dim: Dimension, c: Vector3, r: number, t: number) {
  for (let k = 0; k < 3; k++) {
    const a = t * 0.35 + (k * Math.PI * 2) / 3;
    const at = add(c, { x: Math.cos(a) * r, y: Math.sin(t * 0.2 + k) * 0.3, z: Math.sin(a) * r });
    particle(dim, 'dbmon:orb', at, colorVars('#2b2340', 0.7));
    particle(dim, 'dbmon:orb', at, colorVars('#f5c034', 0.25));
  }
}

// ------------------------------------------------------------------------------------------ quests
interface Quest {
  id: string;
  ch: number;
  goal: string;
  rec?: number;
  where?: (p: Player) => Vector3 | undefined;
  r?: number;
  ready?: (d: PlayerData, p: Player) => boolean;
  wait?: string;
  done?: (d: PlayerData) => boolean;
  cast?: Cast[];
  run?: (p: Player, sc: Scene) => Promise<boolean>;
  after?: (p: Player) => Promise<void>;
}
export const CHAPTERS = ['A Partner\'s Promise', 'Whispers in the Grove', 'First Steps, First Badge', 'Moonwell Shadows', 'Sparks at Voltworks', 'Fists of a Rival',
  'Eye of the Storm', 'Venom and Frost', 'The Hollow Outpost', 'The Final Badge', 'Nightfall', 'The Summit', 'Dreamwalker'];
const JOURNAL: string[] = [
  'You chose your first partner in Professor Quill\'s lab. Rook, the Professor\'s assistant, picked a partner with an edge over yours and challenged you on the spot.',
  'In the Whispering Grove you caught Team Hollow draining a dream shrine. Warden Elm told you about the Elder Dreamroot, and the Elderoot spoke to you in a vision: "Find me... before Nightfall."',
  'Hazel gave you your first badge. Rook was waiting outside the Tideglass Gym, already sure he would win.',
  'At Moonwell Grove, Admin Vex revealed Project Nightfall: Director Malvek wants to give everyone a dream that never ends. The Elder Dreamroot\'s heart is sealed beneath Moonwell.',
  'You drove Team Hollow out of the Voltworks. They had been stealing power for a "Storm Lure". Professor Quill trusted you with a Mega Ring.',
  'Rook told you about his sister Lyra, lost to the Sleeping Sickness for a year. Everyone who fell asleep lived near a grove Team Hollow had visited.',
  'At Stormcrest Grove, Admin Kestrel\'s Storm Lure called down Fulminyx, a living thunderbolt. You faced the storm itself.',
  'Vesper and Isolde tested you. Rook unveiled his own Mega Evolution and told you where Team Hollow hides: an outpost far to the south-west.',
  'You stormed the Hollow Outpost with Rook. Vex let you pass, and Malvek told you about his daughter before escaping with the Dream Core. Beneath the Siphon, a secret project woke up: Psylith, a DBMon grown from the fossil heart of the First Dreamer. It asked whether a thing that was made may choose what it becomes, then vanished into the night.',
  'Bram\'s Bedrock Badge completed your set. Then the sky over Moonwell went dark.',
  'At the Elder Dreamroot the Dream Core shattered and Voidmind was born from twenty years of stolen dreams. The Elderoot awoke and returned every dream, and Lyra woke up.',
  'Rook met you at the League gate for one last battle, just the two of you, like the first day. Then you climbed to the Champion\'s hall.',
  'You are the Champion. Legends still drift through the groves at night, and Rook comes by the lab for a rematch every day. On a stormy night Psylith came back to the place it was made, to face its creator, and to test the bond between you and your partners.',
];

const G = (i: number) => () => gymLocation(i);
const groveQ = (i: number) => () => groveSpot(i);

// ---- reusable beats
/** Rival battles move the story on whether you win or lose. Returns true if the player won. */
async function rivalBattle(p: Player, sc: Scene, stage: number, rook: Entity | undefined): Promise<boolean> {
  const s = storyOf(p);
  const res = await sc.battle({ trainer: rivalDef(p, stage), npc: rook, music: RIVAL_MUSIC, noLoseTeleport: true });
  if (res === 'win') { s.rw++; npcAnim(rook, 'defeat'); } else { s.rl++; npcAnim(rook, 'victory'); }
  markDirty(p);
  if (res !== 'win') sc.heal('Rook patched you up. Your');
  return res === 'win';
}
async function villain(p: Player, sc: Scene, fl: string, t: TrainerDef, e: Entity | undefined): Promise<boolean> {
  if (flag(p, fl)) return true;
  sc.close(e, p, 2.4, 0.5);
  const res = await sc.battle({ trainer: t, npc: e, music: HOLLOW_MUSIC });
  if (res !== 'win') return false;
  setFlag(p, fl);
  return true;
}
function rivalMood(p: Player): 'ahead' | 'behind' | 'even' {
  const s = storyOf(p);
  return s.rl > s.rw ? 'ahead' : s.rw > s.rl ? 'behind' : 'even';
}

export const QUESTS: Quest[] = [
  // ============================================================================ PROLOGUE
  {
    id: 'pro_rival', ch: 0, goal: 'Talk to Professor Quill', rec: 5, where: () => labLocation(), r: 6,
    run: async (p, sc) => {
      const s = storyOf(p);
      const d = getData(p);
      if (!s.rs) s.rs = pickRival(d.starter, p.name);
      const lab = siteById('lab');
      const door = labInside(6, 1) ?? add(p.location, { x: 4, y: 0, z: 0 });
      const prof = sc.dim.getEntities({ type: 'dbmon:npc', tags: ['dbm_npcid:lab:professor'], location: p.location, maxDistance: 24 })[0];
      sound(sc.dim, 'random.door_open', door);
      const rook = sc.npc('rival', 'Rook', door, p.location);
      sc.close(rook, p, 3, 0.8, 0.4);
      await sc.walk(rook, add(p.location, mul(norm(sub(door, p.location)), 2.2)), 26);
      sc.face(rook, p.location);
      await talk(p, [
        ['rook', 'Professor! Sorry I\'m late - the Dreamroot trail was swarming with Glimmerflies and I - oh. Someone beat me here.'],
        ['ada', 'Rook, this is {p}. {p}, meet Rook: my most enthusiastic assistant, and my least punctual one.'],
        ['rook', 'So you\'re the new trainer. And that\'s your partner? {s}, huh...'],
      ], { rook, ada: prof });
      sc.close(rook, p, 2, 0.5);
      npcAnim(rook, 'point');
      await talk(p, [
        ['rook', 'Then I pick this one. {rs}! You and me - we\'re going to be legends.'],
        ['ada', 'Rook! You can\'t just - ...well. I suppose {rs} does seem to like you.'],
        { who: 'rook', text: 'Every great rivalry needs a first battle. What do you say, {p}? Let\'s see what our partners are made of!', choices: ['You\'re on!', '...Fine. One battle.'] },
      ], { rook, ada: prof });
      // outside on the plaza
      sc.fade('#000000', 0.35, 0.5, 0.6);
      await sleep(10);
      if (lab) {
        const me = spot(lab, (lab.W - 1) / 2, 1, -5), them = spot(lab, (lab.W - 1) / 2, 1, -12);
        try { p.teleport(me, { facingLocation: them }); } catch { /* */ }
        if (isValid(rook)) try { rook.teleport(them, { facingLocation: me }); } catch { /* */ }
      }
      await sleep(8);
      const won = await rivalBattle(p, sc, 0, rook);
      sc.close(rook, p);
      await talk(p, won
        ? [['rook', 'Hah... okay. You\'re the real deal. That was amazing - don\'t let it go to your head.']]
        : [['rook', 'Yes! Did you see that, Professor? ...Hey, don\'t look so down. You two will get stronger. Probably.']], { rook });
      sc.heal('Professor Quill healed your');
      await talk(p, [
        ['ada', 'What a first battle! Now listen, both of you. Something strange is happening in the Whispering Grove, south-east of here.'],
        ['ada', 'The dream crystals there have started to dim, and the wild DBMon are restless. I\'d like you to take a look - carefully.'],
        ['ada', 'Your DBMon Pad has a Journal and the quest tracker in the corner of your screen will point the way. And take these Capsules.'],
      ]);
      giveItem(p, 'capsule', 5);
      giveItem(p, 'tonic', 3);
      sc.close(rook, p);
      npcAnim(rook, 'wave');
      await talk(p, [['rook', 'Race you there! Loser buys the berry tarts!']], { rook });
      await sc.leave(rook, p.location);
      return true;
    },
  },
  // ============================================================================ CHAPTER 1
  {
    id: 'grove1', ch: 1, goal: 'Investigate the Whispering Grove', rec: 8, where: groveQ(0), r: 13,
    cast: [{ key: 'g1', npc: 'hollow_m', name: 'Hollow Grunt', off: [-2, 2] }, { key: 'g2', npc: 'hollow_f', name: 'Hollow Grunt', off: [2, 2] }],
    run: async (p, sc) => {
      const at = groveSpot(0)!;
      const g1 = sc.cast('g1'), g2 = sc.cast('g2');
      if (!flag(p, 'g1_intro')) {
        sc.wide(at, 200, 9, 6, 1.4);
        for (let i = 0; i < 4; i++) { particle(sc.dim, 'dbmon:stream_spirit', add(at, { x: 0, y: 2, z: 0 })); particle(sc.dim, 'dbmon:hollow_smoke', add(at, { x: 0, y: 1.5, z: 0 })); await sleep(8); }
        sc.close(g1, g2);
        await talk(p, [
          ['grunt', 'Keep the siphon steady! The Director wants every last drop of dream energy out of this shrine.'],
          ['gruntf', 'It\'s working! Look at it glow... I mean, dim. Whatever. Same thing.'],
        ], { grunt: g1, gruntf: g2 });
        sc.face(g1, p.location); sc.face(g2, p.location);
        npcAnim(g1, 'surprised');
        sc.over(g1);
        await talk(p, [
          { who: 'grunt', text: 'Hey! A kid with a DBMon? This grove is closed - by order of Team Hollow!', choices: ['What are you doing to the shrine?', 'Team who?'] },
          ['gruntf', 'We\'re "collecting". Dreams are just energy, kid. Energy that\'s wasted on a bunch of sleeping DBMon.'],
          ['grunt', 'Enough talk. Let\'s make this quick!'],
        ], { grunt: g1, gruntf: g2 });
        setFlag(p, 'g1_intro');
      } else await talk(p, [['grunt', 'You again? Fine - round two!']], { grunt: g1 });
      if (!(await villain(p, sc, 'g1_b1', trainer('g1a', 'Grunt', 'Team Hollow', 'hollow_m', team('Hollow', [['oozlet', 7], ['duskit', 8]]), 600, 'Team Hollow never sleeps! ...Well, we do. Eventually.', 'Ugh, useless!'), g1))) return false;
      sc.close(g2, p);
      await talk(p, [['gruntf', 'Out of the way, rookie. My turn!']], { gruntf: g2 });
      if (!(await villain(p, sc, 'g1_b2', trainer('g1b', 'Grunt', 'Team Hollow', 'hollow_f', team('Hollow', [['stingbit', 8], ['rascoon', 9]]), 700, 'Dreams belong to the Director!', 'This is so not fair!'), g2))) return false;
      sc.wide(at, 160, 6, 2.5, 0.8);
      await talk(p, [['grunt', 'This isn\'t over! When Director Malvek\'s plan is complete, nobody will ever need to wake up again!']], { grunt: g1 });
      sc.poof(g1); sc.poof(g2);
      await sleep(14);
      // Warden Elm
      const elm = sc.npc('warden_elm', 'Warden Elm', add(p.location, { x: 5, y: 0, z: 4 }), p.location);
      sc.close(elm, p, 2.6, 0.6, 1);
      await sc.walk(elm, add(p.location, { x: 1.8, y: 0, z: 1.4 }), 24);
      sc.face(elm, p.location);
      await talk(p, [
        ['elm', 'Hm. Not many young trainers would stand up to Team Hollow. You have the look of someone the groves trust.'],
        ['elm', 'I am Elm, Warden of the Dreamroot Groves. For forty years I have tended these trees... and never have I seen them so frightened.'],
        ['elm', 'Every grove grows from a single root: the Elder Dreamroot, far to the south-west. Its heart holds the Dream Core - the source of every dream a DBMon has ever had.'],
        ['elm', 'If Team Hollow is draining the shrines, they are searching for that heart. Come. Touch the crystal. It wants to show you something.'],
      ], { elm });
      // the vision
      sc.fade('#ffffff', 0.6, 0.8, 1.2);
      await sleep(16);
      const vis = sc.vision('elderoot', add(at, { x: 0, y: 0, z: -3 }));
      for (let i = 0; i < 3; i++) particle(sc.dim, 'dbmon:dream_rise', add(at, { x: 0, y: 0.5, z: 0 }), colorVars('#ffffff', 5));
      const orbit = sc.orbit(add(at, { x: 0, y: 0, z: -3 }), 7, 4, 140, 220, 120, 1.6);
      if (vis) { play(vis, 'roar'); cry(vis, 0.7); }
      await talk(p, [
        ['elderoot', '...Child of the waking world. The long night is coming.'],
        ['elderoot', 'One who wishes to sleep forever has found the path to my heart. When the Core breaks, every dream will become a cage.'],
        ['elderoot', 'Grow strong beside your partner. Find me... before Nightfall.'],
      ]);
      await orbit;
      sc.fade('#ffffff', 0.4, 0.6, 1.0);
      await sleep(10);
      if (isValid(vis)) try { vis.remove(); } catch { /* */ }
      sc.close(elm, p);
      await talk(p, [
        ['elm', '...You saw it too. The Elderoot, guardian of the Elder Dreamroot. It has not spoken to anyone in a hundred years.'],
        ['elm', 'Go to the Gym Leaders and earn their badges. Their trust - and your strength - will be needed. I will watch over the groves. Take these.'],
      ], { elm });
      giveItem(p, 'prime_capsule', 3);
      giveItem(p, 'tonic', 3);
      const rook = sc.npc('rival', 'Rook', add(p.location, { x: -6, y: 0, z: 2 }), p.location);
      await sc.walk(rook, add(p.location, { x: -2, y: 0, z: 1 }), 18);
      sc.close(rook, p);
      await talk(p, [
        ['rook', 'Phew - did I miss something? Why is everyone glowing?'],
        ['rook', 'Team Hollow?! ...Hmph. Next time they show up, they\'ll have to deal with me and {rs}.'],
        ['rook', 'See you around, {p}. I\'m getting my first badge before you - Greenhollow Gym, north of the lab!'],
      ], { rook });
      void sc.leave(rook, p.location);
      await sc.leave(elm, p.location);
      return true;
    },
  },
  // ============================================================================ CHAPTER 2
  {
    id: 'badge1', ch: 2, goal: 'Earn the Sprout Badge from Hazel', rec: 13, where: G(0), done: (d) => badgeCount(d) >= 1,
    after: async (p) => { await talk(p, [['hazel', 'Before you go - my trainees saw people in purple coats prowling the Tideglass coast. Keep your eyes open, okay?']]); },
  },
  {
    id: 'rival2', ch: 2, goal: 'Someone is waiting at the Tideglass Gym', rec: 16, where: G(1), r: 9,
    cast: [{ key: 'rook', npc: 'rival', name: 'Rook', off: [0, 0] }],
    run: async (p, sc) => {
      const rook = sc.cast('rook');
      sc.over(rook, 0.8);
      const mood = rivalMood(p);
      await talk(p, [
        ['rook', mood === 'ahead' ? 'There you are! Still recovering from last time?' : mood === 'behind' ? 'There you are. I\'ve been training every day since you beat me. Every. Single. Day.' : 'There you are! I\'ve been waiting so long my {rs} fell asleep twice.'],
        ['rook', 'I got my first badge yesterday. Hazel said I was "enthusiastic". I\'m choosing to take that as a compliment.'],
        ['rook', 'Before you take on Coral - let\'s see if you\'ve gotten any better!'],
      ], { rook });
      const won2 = await rivalBattle(p, sc, 1, rook);
      sc.close(rook, p);
      await talk(p, [
        ['rook', won2 ? 'Okay, okay, you\'ve improved. A little. A lot. Stop smiling like that.' : 'Ha! Maybe train a bit more before you go in there.'],
        ['rook', 'Here, use my Field Kit. Don\'t make it weird.'],
      ], { rook });
      sc.heal('Rook healed your');
      await talk(p, [['rook', 'By the way... people say Team Hollow has been seen near the Moonwell Grove, out west. Something about a "ritual". Be careful, alright?']], { rook });
      await sc.leave(rook, p.location);
      return true;
    },
  },
  // ============================================================================ CHAPTER 3
  {
    id: 'badge2', ch: 3, goal: 'Earn the Ripple Badge from Coral', rec: 20, where: G(1), done: (d) => badgeCount(d) >= 2,
    after: async (p) => { await talk(p, [['coral', 'Nicely surfed! Hey - a ranger told me the Moonwell Grove has been glowing purple at night. That\'s not a normal color for a grove, right?']]); },
  },
  {
    id: 'moonwell', ch: 3, goal: 'Find Team Hollow at Moonwell Grove', rec: 22, where: groveQ(1), r: 14,
    cast: [{ key: 'vex', npc: 'admin_vex', name: 'Admin Vex', off: [0, 2] }, { key: 'g1', npc: 'hollow_m', name: 'Hollow Grunt', off: [-3, 0] }, { key: 'g2', npc: 'hollow_f', name: 'Hollow Grunt', off: [3, 0] }],
    run: async (p, sc) => {
      const at = groveSpot(1)!;
      const vex = sc.cast('vex'), g1 = sc.cast('g1'), g2 = sc.cast('g2');
      setNight();
      if (!flag(p, 'mw_intro')) {
        sc.wide(at, 30, 10, 5, 1.5);
        particle(sc.dim, 'dbmon:vortex_shade', add(at, { x: 0, y: 0.5, z: 0 }), colorVars('#9a6aff', 1.6));
        await sleep(20);
        sc.close(vex, g1);
        await talk(p, [['vex', 'Shh. Do you hear it? The Elder Dreamroot... dreaming beneath our feet.']], { vex });
        sc.face(vex, p.location);
        sc.over(vex);
        await talk(p, [
          ['vex', 'Ah. The little hero from the Whispering Grove. My grunts told me all about you. They cried a lot.'],
          { who: 'vex', text: 'Well? Say something.', choices: ['Stop draining the groves!', 'Who are you?'] },
          ['vex', 'I am Vex, Admin of Team Hollow. And we drain nothing. We are freeing dreams from their cages of flesh.'],
          ['vex', 'Director Malvek lost someone, long ago. He understands what the rest of you refuse to: the waking world only takes. Dreams never do.'],
          ['vex', 'Project Nightfall will give everyone a dream that never ends. Tell me - is that so cruel?'],
          ['grunt', 'Admin Vex, let us handle the kid!'],
        ], { vex, grunt: g1 });
        setFlag(p, 'mw_intro');
      }
      if (!(await villain(p, sc, 'mw_b1', trainer('mwa', 'Grunt', 'Team Hollow', 'hollow_m', team('Hollow', [['flitterby', 19], ['hissbane', 20], ['spindlet', 21]]), 1400, 'For the eternal dream!', 'Admin Vex, I\'m sorry!'), g1))) return false;
      if (!(await villain(p, sc, 'mw_b2', trainer('mwb', 'Grunt', 'Team Hollow', 'hollow_f', team('Hollow', [['nudibit', 20], ['gravepup', 21], ['bogsnort', 21]]), 1400, 'You\'re not getting past me!', 'Ugh! Fine!'), g2))) return false;
      sc.close(vex, p, 2.2, 0.4);
      await talk(p, [['vex', 'Pathetic. Step aside - I\'ll show this child what a nightmare feels like.']], { vex });
      if (!(await villain(p, sc, 'mw_vex', trainer('vex1', 'Vex', 'Team Hollow Admin', 'admin_vex', team('Vex', [['spookle', 21], ['duskit', 22], ['fogglet', 24]]), 3200, 'Sleep now, little hero.', '...Interesting.', { ai: 3, items: { super_tonic: 1 } }), vex))) return false;
      sc.close(vex, p);
      await talk(p, [
        ['vex', '...Interesting. You fight like someone with something to protect.'],
        ['vex', 'No matter. We found what we came for. The seal under Moonwell answers only to the Dream Core... and the Core is closer than you think.'],
      ], { vex });
      sc.poof(vex); sc.poof(g1); sc.poof(g2);
      await sleep(16);
      const elm = sc.npc('warden_elm', 'Warden Elm', add(p.location, { x: 4, y: 0, z: -4 }), p.location);
      await sc.walk(elm, add(p.location, { x: 1.6, y: 0, z: -1.4 }), 20);
      sc.close(elm, p);
      await talk(p, [
        ['elm', 'Moonwell... so this is where the Elder Dreamroot sleeps. Its heart is sealed below this very shrine.'],
        ['elm', 'If they need the Dream Core to open it, they don\'t have it yet. Good. That gives us time.'],
        ['elm', 'Joule at the Voltworks has been asking for help - her power plant went dark three days ago. I fear Team Hollow is behind that, too.'],
      ], { elm });
      await sc.leave(elm, p.location);
      return true;
    },
  },
  // ============================================================================ CHAPTER 4
  {
    id: 'voltworks', ch: 4, goal: 'Help Joule take back the Voltworks', rec: 24, where: G(2), r: 10,
    cast: [{ key: 'joule', npc: 'leader_3', name: 'Joule', off: [3, -2] }, { key: 'g1', npc: 'hollow_m', name: 'Hollow Grunt', off: [-1, 1] }, { key: 'g2', npc: 'hollow_f', name: 'Hollow Grunt', off: [1, 1] }],
    run: async (p, sc) => {
      const joule = sc.cast('joule'), g1 = sc.cast('g1'), g2 = sc.cast('g2');
      sc.close(joule, p);
      npcAnim(joule, 'point');
      await talk(p, [
        ['joule', 'You! Trainer! These goons barricaded my gym, and they\'re draining the Voltworks generators dry!'],
        ['grunt', 'Stealing is such an ugly word. We\'re borrowing a few billion volts for Admin Kestrel\'s Storm Lure.'],
        { who: 'grunt', text: 'You want the gym back? Come and take it!', choices: ['Gladly.', 'Joule, stand back!'] },
      ], { joule, grunt: g1 });
      if (!(await villain(p, sc, 'vw_b1', trainer('vwa', 'Grunt', 'Team Hollow', 'hollow_m', team('Hollow', [['buzzap', 23], ['oozlet', 24]]), 1600, 'Shocking, isn\'t it?', 'I got grounded...'), g1))) return false;
      if (!(await villain(p, sc, 'vw_b2', trainer('vwb', 'Grunt', 'Team Hollow', 'hollow_f', team('Hollow', [['zipscale', 24], ['stingbit', 24], ['raylet', 25]]), 1700, 'Lights out, kid!', 'Overloaded!'), g2))) return false;
      await talk(p, [['gruntf', 'Fine, keep your gym! Kestrel already has more than enough juice anyway!']], { gruntf: g2 });
      sc.poof(g1); sc.poof(g2);
      sc.close(joule, p);
      npcAnim(joule, 'victory');
      await talk(p, [
        ['joule', 'A Storm Lure? That doesn\'t sound good... Thanks, kid. The power\'s flowing again.'],
        ['joule', 'My gym\'s open - and my circuits are fully charged. Come challenge me when you\'re ready!'],
      ], { joule });
      if (isValid(joule)) try { joule.remove(); } catch { /* */ }
      return true;
    },
  },
  {
    id: 'badge3', ch: 4, goal: 'Earn the Spark Badge from Joule', rec: 26, where: G(2), done: (d) => badgeCount(d) >= 3,
    after: async (p) => { await talk(p, [['joule', 'Wait! I traced where they sent my power - a ridge in the north called Stormcrest. Something big lives up there during storms... And Professor Quill called. She has something for you at the lab!']]); },
  },
  { id: 'ring', ch: 4, goal: 'Visit Professor Quill for a gift', rec: 26, where: () => labLocation(), done: (d) => !!d.megaRing },
  // ============================================================================ CHAPTER 5
  {
    id: 'rival3', ch: 5, goal: 'Rook is waiting at the Ironfist Dojo', rec: 30, where: G(3), r: 9,
    cast: [{ key: 'rook', npc: 'rival', name: 'Rook', off: [0, 0] }],
    run: async (p, sc) => {
      const rook = sc.cast('rook');
      sc.over(rook, 0.9);
      npcAnim(rook, 'think');
      await talk(p, [['rook', '...Hey.'], ['rook', 'Sorry. I\'m not really in a joking mood today. Let\'s just battle.']], { rook });
      await rivalBattle(p, sc, 2, rook);
      sc.close(rook, p, 2.6, 0.7, 1);
      await talk(p, [
        ['rook', 'My sister, Lyra. She was a trainer too - way better than me. A year ago she fell asleep... and never woke up.'],
        ['rook', 'The doctors call it the Sleeping Sickness. Dozens of people all over the region. Her DBMon won\'t leave her bedside.'],
        ['rook', 'Then today Elm told me something. Everyone who fell asleep... lived near a grove Team Hollow had visited.'],
        { who: 'rook', text: 'They took her dream, {p}. I know it.', choices: ['We\'ll stop them. Together.', 'We\'ll get her back, Rook.'] },
        ['rook', '...Yeah. Yeah, we will.'],
        ['rook', 'Don\'t tell anyone I got emotional. Especially not Rocco. He\'d make me do push-ups.'],
      ], { rook });
      sc.heal('Rook healed your');
      await sc.leave(rook, p.location);
      return true;
    },
  },
  {
    id: 'badge4', ch: 5, goal: 'Earn the Knuckle Badge from Rocco', rec: 31, where: G(3), done: (d) => badgeCount(d) >= 4,
    after: async (p) => { await talk(p, [['rocco', 'HAH! Good form!'], ['elm', '{p}! Elm here - come to the Stormcrest Grove in the north-east, quickly. The sky there is screaming.']]); },
  },
  // ============================================================================ CHAPTER 6
  {
    id: 'stormcrest', ch: 6, goal: 'Stop Team Hollow at Stormcrest Grove', rec: 35, where: groveQ(2), r: 14,
    cast: [{ key: 'kes', npc: 'admin_kestrel', name: 'Admin Kestrel', off: [0, 3] }, { key: 'g1', npc: 'hollow_m', name: 'Hollow Grunt', off: [3, 1] }],
    run: async (p, sc) => {
      const at = groveSpot(2)!;
      const kes = sc.cast('kes'), g1 = sc.cast('g1');
      try { sc.dim.setWeather(WeatherType.Thunder, 20 * 240); } catch { /* */ }
      if (!flag(p, 'sc_kes')) {
        sc.wide(at, 120, 11, 7, 1.4);
        for (let i = 0; i < 4; i++) { particle(sc.dim, 'dbmon:skybolt', add(at, { x: Math.random() * 16 - 8, y: 0, z: Math.random() * 16 - 8 })); sc.cam.fade('#ffffff', 0.02, 0.02, 0.2); sound(sc.dim, 'ambient.weather.thunder', at, 1, 1.2); await sleep(12); }
        sc.close(kes, g1);
        npcAnim(kes, 'laugh');
        await talk(p, [['kestrel', 'Ha! Right on schedule. The Storm Lure is pulling in every thunderhead for fifty miles!']], { kestrel: kes });
        sc.face(kes, p.location);
        sc.over(kes);
        await talk(p, [
          ['kestrel', 'Oh, it\'s you. The name\'s Kestrel - Admin, engineer, and the reason your lights flickered last month.'],
          ['kestrel', 'Somewhere in that storm is Fulminyx, a living thunderbolt. The Director needs its power to crack the Moonwell seal, and I\'m going to catch it.'],
          { who: 'kestrel', text: 'So unless you want to get fried...', choices: ['Not if I stop you first!', 'You\'ll hurt it!'] },
          ['kestrel', 'Hurt it? I\'m going to make it useful. Grunt - keep the Lure running while I deal with this.'],
        ], { kestrel: kes });
        if (!(await villain(p, sc, 'sc_b1', trainer('sca', 'Grunt', 'Team Hollow', 'hollow_m', team('Hollow', [['venomaul', 32], ['umbralynx', 33]]), 1900, 'You\'ll never reach the Lure!', 'Admin Kestrel, help!'), g1))) return false;
        if (!(await villain(p, sc, 'sc_kes', trainer('kes1', 'Kestrel', 'Team Hollow Admin', 'admin_kestrel', team('Kestrel', [['buzzap', 33], ['rivetpup', 34], ['zipscale', 34], ['sparkeel', 36]]), 4800, 'Let\'s see how you handle high voltage!', 'My readings... they\'re spiking!', { ai: 3, items: { super_tonic: 2 } }), kes))) return false;
        sc.close(kes, p);
        await talk(p, [['kestrel', 'No, no, no - the Lure is overloading! Everybody get DOWN!']], { kestrel: kes });
        for (let i = 0; i < 3; i++) { particle(sc.dim, 'dbmon:skybolt', add(at, { x: i * 2 - 2, y: 0, z: 2 })); await sleep(3); }
        sc.fade('#ffffff', 0.05, 0.3, 0.7);
        sc.shake(1.2, 1.2);
        sound(sc.dim, 'ambient.weather.thunder', at, 1.4, 0.8);
        sc.poof(kes); sc.poof(g1);
        await sleep(14);
      }
      // Fulminyx descends
      const fx = sc.legend('fulminyx', 40, add(at, { x: 0, y: 0, z: 4 }));
      if (!fx) return true;
      setPose(fx, POSE.battle);
      sc.cam.shot(add(fx.location, { x: 0, y: 0.4, z: -3.2 }), add(fx.location, { x: 0, y: 1.6, z: 0 }), 0.01);
      for (let i = 0; i < 5; i++) { particle(sc.dim, 'dbmon:skybolt', fx.location); particle(sc.dim, 'dbmon:charge_volt', centerOf(fx), colorVars('#ffd23f', 2)); await sleep(4); }
      sc.fade('#ffffff', 0.03, 0.1, 0.5);
      sc.shake(0.9, 0.9);
      play(fx, 'roar');
      cry(fx, 1);
      hudBanner(p, '§e§lFULMINYX\n§fThe Living Storm', 60);
      await sleep(24);
      sc.over(fx);
      await talk(p, [['narrator', 'Fulminyx stares at you. Plasma crackles through its mane - it wants to test your strength!']]);
      const res = await sc.battle({ wild: fx, music: LEGEND_MUSIC, noLoseTeleport: false });
      if (res === 'lose' || res === 'abort') return false;
      setFlag(p, res === 'capture' ? 'fulminyx_caught' : 'fulminyx_met');
      if (isValid(fx) && res !== 'capture') { particle(sc.dim, 'dbmon:skybolt', fx.location); try { fx.remove(); } catch { /* */ } }
      try { sc.dim.setWeather(WeatherType.Clear, 20 * 600); } catch { /* */ }
      const elm = sc.npc('warden_elm', 'Warden Elm', add(p.location, { x: 4, y: 0, z: 3 }), p.location);
      await sc.walk(elm, add(p.location, { x: 1.6, y: 0, z: 1.2 }), 20);
      sc.close(elm, p);
      await talk(p, [
        ['elm', res === 'capture' ? 'You... caught it? Then Fulminyx chose you. A storm does not go anywhere it does not want to go.' : 'The storm is calming... You kept Fulminyx out of Team Hollow\'s hands. It will remember you.'],
        ['elm', 'But they will try again. They need raw power to break the Moonwell seal - and if not Fulminyx, something worse.'],
      ], { elm });
      await sc.leave(elm, p.location);
      return true;
    },
  },
  // ============================================================================ CHAPTER 7
  {
    id: 'badge5', ch: 7, goal: 'Earn the Thorn Badge from Vesper', rec: 36, where: G(4), done: (d) => badgeCount(d) >= 5,
    after: async (p) => { await talk(p, [['vesper', 'Darling, a little bird tells me Team Hollow buys its sleeping powder from my swamp. I\'ve had words with my suppliers. Strong words. Rook is waiting for you by the Glacier Hall, by the way.']]); },
  },
  {
    id: 'rival4', ch: 7, goal: 'Meet Rook outside the Glacier Hall', rec: 40, where: G(5), r: 9,
    cast: [{ key: 'rook', npc: 'rival', name: 'Rook', off: [0, 0] }],
    run: async (p, sc) => {
      const rook = sc.cast('rook');
      sc.over(rook);
      npcAnim(rook, 'point');
      await talk(p, [
        ['rook', 'Look what Professor Quill gave me! Now we\'re even.'],
        ['rook', 'Lyra\'s DBMon... I\'ve been training them too. For when she wakes up. Ready to see my partner\'s true form?'],
      ], { rook });
      await rivalBattle(p, sc, 3, rook);
      sc.close(rook, p);
      await talk(p, [
        ['rook', 'Elm and I have been tracking the Hollow grunts. They come and go from a camp far to the south-west, past the frost lands.'],
        ['rook', 'We think that\'s where they keep the stolen dreams. Lyra\'s dream.'],
        ['rook', 'Get your next two badges first. Morrow knows things about the dark nobody else does. Then we storm that outpost. Together.'],
      ], { rook });
      sc.heal('Rook healed your');
      await sc.leave(rook, p.location);
      return true;
    },
  },
  {
    id: 'badge6', ch: 7, goal: 'Earn the Frostbite Badge from Isolde', rec: 41, where: G(5), done: (d) => badgeCount(d) >= 6,
    after: async (p) => { await talk(p, [['isolde', 'Your heart burns hot, little flame. Morrow will want to meet you. Go gently in his manor - the shadows there listen.']]); },
  },
  // ============================================================================ CHAPTER 8
  {
    id: 'badge7', ch: 8, goal: 'Earn the Eclipse Badge from Morrow', rec: 46, where: G(6), done: (d) => badgeCount(d) >= 7,
    after: async (p) => { await talk(p, [['morrow', 'You have seen their outpost in your dreams, haven\'t you? So have I. The shadows there are not natural.'], ['morrow', 'Go. Your rival waits at the gate of the Hollow Outpost, far to the south-west.']]); },
  },
  {
    id: 'out_gate', ch: 8, goal: 'Storm the Team Hollow Outpost', rec: 46, where: () => outpostLocal(15, -3), r: 10,
    cast: [{ key: 'rook', npc: 'rival', name: 'Rook', off: [-3, -2] }, { key: 'g1', npc: 'hollow_m', name: 'Hollow Grunt', off: [-1, 3] }, { key: 'g2', npc: 'hollow_f', name: 'Hollow Grunt', off: [1, 3] }],
    run: async (p, sc) => {
      const rook = sc.cast('rook'), g1 = sc.cast('g1'), g2 = sc.cast('g2');
      if (!flag(p, 'og_intro')) {
        const s = siteById('outpost');
        if (s) sc.wide(frontOf(s), 0, 14, 9, 1.4);
        await sleep(24);
        sc.close(rook, p);
        await talk(p, [
          ['rook', 'About time! I counted twelve grunts and one very creepy tower. Elm is circling around the back to free the captured DBMon.'],
          ['rook', 'I\'ll keep the patrols busy. You go straight through the middle. Ready?'],
        ], { rook });
        sc.over(g1);
        npcAnim(g1, 'surprised');
        await talk(p, [['grunt', 'Intruders! INTRUDERS! Sound the alarm!']], { grunt: g1 });
        setFlag(p, 'og_intro');
      }
      if (!(await villain(p, sc, 'og_b1', trainer('oga', 'Grunt', 'Team Hollow', 'hollow_m', team('Hollow', [['widowmire', 44], ['bogtitan', 45]]), 2600, 'Nobody gets past the gate!', 'Somebody else get past the gate...'), g1))) return false;
      sc.heal('Rook\'s Field Kit healed your');
      if (!(await villain(p, sc, 'og_b2', trainer('ogb', 'Grunt', 'Team Hollow', 'hollow_f', team('Hollow', [['scorpiax', 45], ['gloomwing', 45], ['nudiluxe', 46]]), 2700, 'The Director will reward me for this!', 'The Director will... not reward me for this.'), g2))) return false;
      sc.heal('Rook\'s Field Kit healed your');
      sc.close(rook, p);
      await talk(p, [['rook', 'Go, go, go! I\'ve got the others!']], { rook });
      void sc.leave(rook, p.location);
      sc.poof(g1); sc.poof(g2);
      return true;
    },
  },
  {
    id: 'out_vex', ch: 8, goal: 'Push deeper into the Outpost', rec: 47, where: () => outpostLocal(15, 12), r: 8,
    cast: [{ key: 'vex', npc: 'admin_vex', name: 'Admin Vex', off: [0, 2] }],
    run: async (p, sc) => {
      const vex = sc.cast('vex');
      sc.over(vex, 0.8);
      npcAnim(vex, 'think');
      await talk(p, [
        ['vex', 'You again. You know... I used to believe the Director was right.'],
        ['vex', 'But I\'ve seen what\'s inside the Siphon. They aren\'t just dreams. They\'re people. They\'re crying.'],
        ['vex', 'I can\'t simply let you pass. If I do, he\'ll know. So - make it look convincing.'],
      ], { vex });
      if (!(await villain(p, sc, 'ov_vex', trainer('vex2', 'Vex', 'Team Hollow Admin', 'admin_vex', team('Vex', [['banditcoon', 45], ['eclipanther', 46], ['shrinelamp', 47], ['veilwraith', 48]]), 6400, 'Show me you can end this.', 'Thank you.', { ai: 3, items: { super_tonic: 2 } }), vex))) return false;
      sc.close(vex, p);
      await talk(p, [
        ['vex', '...Go. The Director is at the tower.'],
        ['vex', 'And the girl with teal hair - her dream is inside the Core. It\'s still bright. Still fighting.'],
      ], { vex });
      await sc.leave(vex, p.location);
      return true;
    },
  },
  {
    id: 'out_malvek', ch: 8, goal: 'Confront Director Malvek at the Siphon', rec: 49, where: () => outpostLocal(15, 17), r: 7,
    cast: [{ key: 'malvek', npc: 'boss_malvek', name: 'Director Malvek', off: [0, 1] }, { key: 'kes', npc: 'admin_kestrel', name: 'Admin Kestrel', off: [3, 1] }],
    run: async (p, sc) => {
      const mal = sc.cast('malvek'), kes = sc.cast('kes');
      const tower = outpostLocal(15, 21) ?? p.location;
      if (!flag(p, 'om_intro')) {
        sc.cam.shot(add(tower, { x: 2, y: 1, z: -7 }), add(tower, { x: 0, y: 7, z: 0 }), 1.6);
        for (let i = 0; i < 4; i++) { particle(sc.dim, 'dbmon:vortex_spirit', add(tower, { x: 0, y: 6, z: 0 }), colorVars('#b07aff', 1.4)); await sleep(10); }
        sc.close(mal, p, 2.6, 0.6, 1);
        await talk(p, [
          ['malvek', 'So. The child who keeps ruining my evenings.'],
          ['malvek', 'Do you know what it is to lose everything, {p}? I do. My daughter fell asleep twenty years ago, in a grove very much like the ones you love to protect.'],
          ['malvek', 'She dreamed... and smiled... and never woke.'],
          ['malvek', 'I spent two decades learning why. The Dreamroot does not give dreams - it keeps them. I simply intend to take them back. All of them.'],
          ['malvek', 'Project Nightfall will open the Elder Dreamroot\'s heart. Every mind in the region will join one eternal dream - a world without loss. She will be there. Waiting.'],
          { who: 'malvek', text: 'Join us, or step aside.', choices: ['That\'s not a dream. It\'s a prison.', 'Lyra and the others are suffering!'] },
          ['malvek', 'Suffering? They are sleeping peacefully. It is the rest of you who suffer. Very well.'],
        ], { malvek: mal });
        setFlag(p, 'om_intro');
      }
      if (!(await villain(p, sc, 'om_mal', trainer('mal1', 'Malvek', 'Team Hollow Director', 'boss_malvek', team('Malvek', [['noctyrant', 47], ['widowmire', 48], ['veilwraith', 48], ['eclipanther', 50]]), 9000, 'Let me show you the weight of grief.', 'Impressive.', { ai: 3, items: { super_tonic: 2, full_restore: 1 } }), mal))) return false;
      sc.close(mal, p);
      await talk(p, [['malvek', '...Impressive. But you have only defeated a man. Kestrel - now!'], ['kestrel', 'Lure\'s charged, sir! Going up!']], { malvek: mal, kestrel: kes });
      particle(sc.dim, 'dbmon:skybolt', mal?.location ?? tower);
      sc.fade('#ffffff', 0.05, 0.3, 0.8);
      sc.shake(1, 1);
      sound(sc.dim, 'ambient.weather.thunder', tower, 1.2, 1);
      sc.poof(mal); sc.poof(kes);
      await sleep(16);
      const rook = sc.npc('rival', 'Rook', add(p.location, { x: -4, y: 0, z: -3 }), p.location);
      const elm = sc.npc('warden_elm', 'Warden Elm', add(p.location, { x: 4, y: 0, z: -3 }), p.location);
      void sc.walk(elm, add(p.location, { x: 1.8, y: 0, z: -1.2 }), 18);
      await sc.walk(rook, add(p.location, { x: -1.8, y: 0, z: -1.2 }), 18);
      sc.close(rook, p);
      await talk(p, [
        ['rook', 'NO! He took the Core... Lyra\'s dream is in there!'],
        ['elm', 'We freed the captured DBMon. But with the Core, Malvek will go to the Elder Dreamroot and try to force open its heart.'],
        ['elm', 'The seal can only be forced under a moonless sky. We have a little time. {p} - earn your final badge. Bram\'s strength, and yours, must be at their peak.'],
        ['rook', 'I\'ll keep watch at Moonwell. The second he shows up, I\'ll call you.'],
      ], { rook, elm });
      void sc.leave(rook, p.location);
      await sc.leave(elm, p.location);
      return true;
    },
  },
  {
    id: 'out_lab', ch: 8, goal: 'Something stirs beneath the Siphon tower', rec: 49, where: () => outpostLocal(15, 12), r: 9,
    run: async (p, sc) => {
      const c = outpostLocal(15, 12);
      if (!c) return true;
      const view = outpostLocal(15, 5) ?? p.location;
      const tower = outpostLocal(15, 21) ?? c;
      setNight();
      // the tower groans; the player is moved clear of where the floor opens
      sc.fade('#000000', 0.3, 0.7, 0.9);
      await sleep(8);
      try { p.teleport(ground(sc.dim, view, c.y), { facingLocation: c }); } catch { /* */ }
      sc.cam.shot(add(tower, { x: 6, y: 3, z: -9 }), add(tower, { x: 0, y: 5, z: 0 }), 0.1);
      await sleep(14);
      sc.shake(0.4, 1.2);
      sound(sc.dim, 'ambient.cave', c, 1, 0.6);
      await talk(p, [['narrator', 'The Siphon tower groans. Somewhere beneath your feet, machinery wakes up.']]);
      // alarm, and the pod slides up out of the floor
      sc.wide(c, 200, 10, 4, 1);
      for (let i = 0; i < 4; i++) { sound(sc.dim, 'note.bass', c, 1, i % 2 ? 0.5 : 0.7); particle(sc.dim, 'dbmon:flash', add(c, { x: 0, y: 3, z: 0 }), vars({ size: 3 }, '#ff3048')); await sleep(5); }
      const pod = await raisePod(sc, c);
      const ps = sc.vision('psylith', c, 70);
      if (ps) setPose(ps, POSE.sleep);
      sound(sc.dim, 'beacon.ambient', c, 1, 0.7);
      for (let t = 0; t < 30; t += 3) { heartstones(sc.dim, add(c, { x: 0, y: 1.6, z: 0 }), 0.9, t); particle(sc.dim, 'dbmon:dream_rise', add(c, { x: 0, y: 0.4, z: 0 }), vars({ size: 1.2 }, '#b48cff')); await sleep(3); }
      // the lab logs play from a cracked terminal
      sc.cam.shot(add(c, { x: 2.6, y: 1.4, z: -4.2 }), add(c, { x: 0, y: 1.6, z: 0 }), 1.2);
      await talk(p, [
        ['log', '[LOG 1] Project Lithos, day one. The Heartstone arrived today: the fossil heart of the First Dreamer, the DBMon that old songs say dreamed this world awake. It is still warm.'],
        ['log', '[LOG 23] We feed it the dreams the Siphon collects. It has started to grow a body around them. Not the body we designed.'],
        ['log', '[LOG 40] Subject L-01 opened its eyes. Three of our instruments rose into the air and would not come down. The Director calls it "the key". I call it frightened.'],
        ['log', '[LOG 41] It does not sleep any more. It listens. If anyone hears this, do NOT open the po-'],
      ]);
      // it wakes
      sc.cam.shot(add(c, { x: 0, y: 1.1, z: -3.4 }), add(c, { x: 0, y: 1.8, z: 0 }), 0.5);
      await sleep(10);
      if (ps) { setPose(ps, POSE.normal); setTint(ps, TINT.flash); }
      for (let i = 0; i < 3; i++) { sound(sc.dim, 'random.glass', c, 0.7, 1.4 - i * 0.2); particle(sc.dim, 'dbmon:mega_shards', add(c, { x: 0, y: 1.5, z: 0 }), sizeVars(1 + i * 0.4)); sc.shake(0.2 + i * 0.15, 0.4); await sleep(8); }
      sc.fade('#ffffff', 0.05, 0.35, 0.9);
      await sleep(2);
      clearPod(sc.dim, pod, true);
      particle(sc.dim, 'dbmon:shockwave', add(c, { x: 0, y: 0.2, z: 0 }), vars({ size: 4 }, '#b48cff'));
      particle(sc.dim, 'dbmon:flare', add(c, { x: 0, y: 1.6, z: 0 }), vars({ size: 3 }, '#f5c034'));
      sc.shake(1.1, 1.2);
      if (ps) { setTint(ps, TINT.none); setPose(ps, POSE.battle); play(ps, 'roar'); cry(ps, 0.8); }
      sc.cam.shot(add(c, { x: 0.8, y: 0.5, z: -2.8 }), add(c, { x: 0, y: 2.1, z: 0 }), 0.6, EasingType.OutCubic);
      hudBanner(p, '§5§lPSYLITH\n§fThe One Who Was Made', 80);
      for (let t = 0; t < 24; t += 3) { heartstones(sc.dim, add(c, { x: 0, y: 2.4, z: 0 }), 1.1, t); await sleep(3); }
      // it speaks without speaking
      sc.close(ps, p, 3.2, 0.6, 1);
      let pick = 0;
      await talk(p, [
        ['psylith', '§o...Light. Noise. So much noise.'],
        ['psylith', '§oYou are not one of them. Your mind is warm. Your partner\'s mind is warm too.'],
        ['psylith', '§oThey called me L-01. The key. They filled me with dreams that were never mine and called it a gift.'],
        { who: 'psylith', text: '§oTell me, human. Is a thing that was made allowed to choose what it becomes?', choices: ['Yes. Nobody gets to choose for you.', 'You\'re already choosing. Right now.'], on: (i) => { pick = i; } },
      ]);
      await talk(p, [
        ['psylith', pick === 0 ? '§oNobody... Then I will not be anyone\'s key.' : '§oRight now... Yes. I can feel it. The choosing.'],
        ['psylith', '§oI do not know what I am yet. When I do, I will find you. Be ready, {p}.'],
      ]);
      setFlag(p, pick === 0 ? 'psy_free' : 'psy_now');
      // it rises into the night and is gone
      if (ps) {
        const from = ps.location;
        sc.cam.shot(add(from, { x: 3, y: 0.4, z: -5 }), add(from, { x: 0, y: 5, z: 0 }), 1.2);
        sound(sc.dim, 'mob.endermen.portal', from, 1, 0.5);
        for (let i = 1; i <= 16; i++) {
          if (!isValid(ps)) break;
          try { ps.teleport(add(from, { x: 0, y: i * 0.45, z: 0 }), { facingLocation: p.location }); } catch { break; }
          if (i % 3 === 0) { particle(sc.dim, 'dbmon:vortex_spirit', ps.location, vars({ size: 1.4 })); heartstones(sc.dim, add(ps.location, { x: 0, y: 1.2, z: 0 }), 1.2, i); }
          await sleep(2);
        }
        if (isValid(ps)) { particle(sc.dim, 'dbmon:flash', add(ps.location, { x: 0, y: 1, z: 0 }), vars({ size: 3 }, '#b48cff')); particle(sc.dim, 'dbmon:portal', ps.location); sc.poof(ps); }
        sc.fade('#1a0a2e', 0.05, 0.2, 0.6);
      }
      await sleep(16);
      // Rook and Elm come running back
      const rook = sc.npc('rival', 'Rook', add(p.location, { x: -5, y: 0, z: -3 }), p.location);
      const elm = sc.npc('warden_elm', 'Warden Elm', add(p.location, { x: 5, y: 0, z: -3 }), p.location);
      void sc.walk(elm, add(p.location, { x: 1.8, y: 0, z: -1.4 }), 18);
      await sc.walk(rook, add(p.location, { x: -1.8, y: 0, z: -1.4 }), 18);
      sc.close(rook, p);
      npcAnim(rook, 'surprised');
      await talk(p, [
        ['rook', 'What was THAT?! The whole outpost just lit up purple!'],
        ['elm', '...A DBMon grown from the Heartstone. I believed that fossil was only a story we told children.'],
        ['elm', 'Malvek did not only steal dreams. He tried to build a living key to force the Dreamroot open. And it woke up with a will of its own.'],
        ['rook', 'Great. One more thing to worry about. ...It looked scared, though. Didn\'t it?'],
        ['elm', 'Everything is scared on the day it is born. Let us hope it finds kindness before it finds Malvek again.'],
      ], { rook, elm });
      setFlag(p, 'psy_wake');
      void sc.leave(rook, p.location);
      await sc.leave(elm, p.location);
      return true;
    },
  },
  // ============================================================================ CHAPTER 9
  {
    id: 'badge8', ch: 9, goal: 'Earn the Bedrock Badge from Bram', rec: 51, where: G(7), done: (d) => badgeCount(d) >= 8,
    after: async (p) => { await talk(p, [['bram', 'Unshakable! ...Hm? Your Pad is ringing.'], ['rook', '{p}! It\'s happening. The sky over Moonwell just went black - Malvek is there. HURRY!']]); },
  },
  // ============================================================================ CHAPTER 10
  {
    id: 'nightfall', ch: 10, goal: 'Stop Project Nightfall at Moonwell Grove', rec: 56, where: groveQ(1), r: 14,
    cast: [{ key: 'malvek', npc: 'boss_malvek', name: 'Director Malvek', off: [0, 2] }, { key: 'kes', npc: 'admin_kestrel', name: 'Admin Kestrel', off: [-3, -1] }],
    run: async (p, sc) => {
      const at = groveSpot(1)!;
      const mal = sc.cast('malvek'), kes = sc.cast('kes');
      setNight();
      if (!flag(p, 'nf_kes')) {
        sc.wide(at, 220, 14, 10, 1.6);
        for (let i = 0; i < 5; i++) { particle(sc.dim, 'dbmon:vortex_shade', add(at, { x: 0, y: 1, z: 0 }), colorVars('#7a4aff', 2)); particle(sc.dim, 'dbmon:portal', add(at, { x: 0, y: 3, z: 0 })); await sleep(10); }
        sc.close(kes, mal);
        await talk(p, [
          ['kestrel', 'Sir... the readings are off the charts. The Core isn\'t stable. If we force the seal now -'],
          ['malvek', 'Then we force it now, Kestrel.'],
        ], { kestrel: kes, malvek: mal });
        sc.face(kes, p.location);
        sc.over(kes);
        await talk(p, [['kestrel', 'You. Kid. ...I\'m not letting you stop this. I\'ve followed him too long to quit now.']], { kestrel: kes });
        if (!(await villain(p, sc, 'nf_kes', trainer('kes2', 'Kestrel', 'Team Hollow Admin', 'admin_kestrel', team('Kestrel', [['hivolt', 51], ['chromalupus', 52], ['stormanta', 52], ['thundrollo', 54], ['voltanguis', 55]]), 9000, 'Full power!', 'He\'s not listening to me anymore...', { ai: 3, items: { super_tonic: 2 } }), kes))) return false;
        sc.close(kes, p);
        await talk(p, [['kestrel', '...He\'s not listening to me anymore. Please. Stop him.']], { kestrel: kes });
        void sc.leave(kes, p.location);
      }
      if (!flag(p, 'nf_mal')) {
        sc.close(mal, p, 2.4, 0.5, 1);
        await talk(p, [
          ['malvek', 'Twenty years, child. Twenty years of grief. And you think a few battles will stop me?'],
          ['malvek', 'The Core is singing. Can you hear her? She is RIGHT THERE.'],
        ], { malvek: mal });
        if (!(await villain(p, sc, 'nf_mal', trainer('mal2', 'Malvek', 'Team Hollow Director', 'boss_malvek', team('Malvek', [['gemwyrm', 54], ['scorpiax', 55], ['shrinelamp', 55], ['veilwraith', 56], ['noctyrant', 57], ['noctisune', 58]]), 14000, 'For her!', 'No... the Core -', { ai: 3, megaRing: true, items: { full_restore: 2 } }), mal))) return false;
      }
      // the Core shatters: Voidmind
      let rook: Entity | undefined;
      if (!flag(p, 'nf_void')) {
        sc.close(mal, p);
        await talk(p, [['malvek', 'No... the Core - it\'s cracking - !']], { malvek: mal });
        sc.fade('#2a0050', 0.1, 0.4, 0.9);
        sc.shake(1.4, 1.5);
        for (let i = 0; i < 4; i++) { particle(sc.dim, 'dbmon:shadow_burst', add(at, { x: 0, y: 2, z: 0 })); particle(sc.dim, 'dbmon:skybolt', at); await sleep(5); }
        const vm = sc.legend('voidmind', 60, add(at, { x: 0, y: 0, z: 0 }));
        if (!vm) setFlag(p, 'nf_void');                                // could not spawn: go straight to the finale
        else {
        setTint(vm, TINT.shadow);
        setPose(vm, POSE.battle);
        sc.cam.shot(add(vm.location, { x: 0, y: 0.3, z: -3.4 }), add(vm.location, { x: 0, y: 1.8, z: 0 }), 0.05);
        play(vm, 'roar');
        cry(vm, 0.6);
        hudBanner(p, '§5§lVOIDMIND\n§fBorn of Stolen Dreams', 70);
        await sleep(28);
        await talk(p, [
          ['voidmind', 'ALL THE DREAMS... ALL THE GRIEF... I AM WHAT YOU MADE, MALVEK.'],
          ['voidmind', 'SLEEP. SLEEP FOREVER.'],
          ['malvek', 'What... what is that? That was never part of - '],
        ], { malvek: mal });
        rook = sc.npc('rival', 'Rook', add(p.location, { x: -5, y: 0, z: -2 }), p.location);
        await sc.walk(rook, add(p.location, { x: -2, y: 0, z: -1 }), 14);
        sc.close(rook, p);
        await talk(p, [['rook', '{p}! It\'s pulling everyone into the dream - I can feel it! You have to stop it, NOW!']], { rook });
        sc.over(vm);
        const res = await sc.battle({ wild: vm, music: LEGEND_MUSIC });
        if (res === 'lose' || res === 'run' || res === 'abort') { if (isValid(vm)) try { vm.remove(); } catch { /* */ } return false; }
        setFlag(p, res === 'capture' ? 'voidmind_caught' : 'voidmind_beaten');
        setFlag(p, 'nf_void');
        if (isValid(vm)) { particle(sc.dim, 'dbmon:dream_rise', vm.location, colorVars('#ffffff', 2)); try { vm.remove(); } catch { /* */ } }
        }
      }
      // the Elderoot awakens
      sc.fade('#ffffff', 0.5, 0.6, 1.4);
      await sleep(14);
      const er = sc.vision('elderoot', add(at, { x: 0, y: 0, z: 3 }), 70);
      for (let i = 0; i < 6; i++) { particle(sc.dim, 'dbmon:dream_rise', add(at, { x: 0, y: 0.3, z: 0 }), colorVars('#ffffff', 8)); particle(sc.dim, 'dbmon:pillar_lumen', add(at, { x: Math.cos(i) * 5, y: 0, z: Math.sin(i) * 5 }), colorVars('#fff4c8', 1.5)); await sleep(4); }
      if (er) { play(er, 'roar'); cry(er, 0.6); }
      hudBanner(p, '§a§lELDEROOT\n§fGuardian of the Elder Dreamroot', 70);
      const orb = sc.orbit(add(at, { x: 0, y: 0, z: 3 }), 8, 3.5, 200, 300, 160, 2);
      const malv = isValid(mal) ? mal : sc.npc('boss_malvek', 'Malvek', add(at, { x: 3, y: 0, z: -2 }));
      await talk(p, [
        ['elderoot', 'Child of the waking world. You stood against the long night.'],
        ['elderoot', 'Malvek. Your daughter\'s dream was never stolen. She dreamed of you... and in the end, she let you go. It is time you did the same.'],
        ['malvek', '...Mira. I\'m so sorry.'],
        ['elderoot', 'The dreams return to those who dream them. Wake, little ones.'],
      ], { malvek: malv });
      npcAnim(malv, 'defeat');
      await orb;
      sc.fade('#ffffff', 0.6, 0.8, 1.2);
      await sleep(18);
      const lyra = sc.npc('sister_lyra', 'Lyra', add(p.location, { x: -3, y: 0, z: 1.5 }), p.location);
      const rook2 = (isValid(rook) ? rook : undefined) ?? sc.npc('rival', 'Rook', add(p.location, { x: -1.5, y: 0, z: -1.5 }), p.location);
      sc.face(rook2, lyra?.location ?? p.location);
      sc.close(lyra, rook2);
      await talk(p, [
        ['lyra', '...Rook? Why are you crying? ...And since when are you so tall?'],
        ['rook', 'LYRA!'],
      ], { lyra, rook: rook2 });
      npcAnim(rook2, 'victory');
      sc.close(er, p, 4, 0.8, 1);
      await talk(p, [
        ['elderoot', 'Take my blessing, {p}. When you have proven yourself among the champions of this land, return to me here.'],
      ]);
      giveItem(p, 'apex_capsule', 3);
      giveItem(p, 'max_tonic', 3);
      const elm = sc.npc('warden_elm', 'Warden Elm', add(p.location, { x: 3, y: 0, z: -2 }), p.location);
      sc.close(elm, p);
      await talk(p, [
        ['elm', 'It is over. Every sleeper in the region is waking up as we speak.'],
        ['elm', 'The DBMon League has opened its doors to you, {p}. Go - become the Champion this land needs.'],
      ], { elm });
      if (isValid(malv)) sc.poof(malv);
      return true;
    },
  },
  // ============================================================================ CHAPTER 11
  {
    id: 'summit', ch: 11, goal: 'Rook waits at the gate of the DBMon League', rec: 60, where: () => leagueLocation(), r: 9,
    cast: [{ key: 'rook', npc: 'rival', name: 'Rook', off: [0, -3] }],
    run: async (p, sc) => {
      const rook = sc.cast('rook');
      sc.over(rook, 0.9);
      await talk(p, [
        ['rook', 'Lyra\'s home. She keeps beating me at cards. It\'s horrible. It\'s wonderful.'],
        ['rook', 'I\'ve been thinking about what I want, now that everything\'s okay. And I know.'],
        { who: 'rook', text: 'One more battle. No grunts. No legends. Just us - like that day at the lab.', choices: ['Let\'s make it the best one yet!', 'I won\'t hold back.'] },
      ], { rook });
      const won = await rivalBattle(p, sc, 4, rook);
      sc.close(rook, p);
      await talk(p, [
        ['rook', won ? '...Hah. Of course. You were always going to get here first.' : 'I... won? I WON! ...Okay, don\'t tell Lyra I cried.'],
        ['rook', 'Go on. The Elite Council and Champion Aurelia are waiting. I\'ll be cheering. Loudly. Embarrassingly.'],
      ], { rook });
      sc.heal('Rook healed your');
      await sc.leave(rook, p.location);
      return true;
    },
  },
  {
    id: 'champion', ch: 11, goal: 'Defeat the Elite Council and become Champion', rec: 64, where: () => leagueLocation(), done: (d) => d.champion >= 1,
    after: async (p) => { await ending(p); },
  },
  // ============================================================================ POSTGAME
  {
    id: 'post_elderoot', ch: 12, goal: 'The Elderoot awaits at the Elder Dreamroot', rec: 70, where: () => elderHollow() ?? groveSpot(1), r: 10,
    run: async (p, sc) => {
      const at = elderHollow() ?? groveSpot(1)!;
      sc.fade('#ffffff', 0.5, 0.5, 1);
      await sleep(10);
      const er = sc.legend('elderoot', 70, add(at, { x: 0, y: 0, z: 3 }));
      if (!er) return true;
      setPose(er, POSE.battle);
      for (let i = 0; i < 3; i++) { particle(sc.dim, 'dbmon:dream_rise', at, colorVars('#ffffff', 6)); await sleep(5); }
      sc.close(er, p, 4.5, 0.8, 1);
      play(er, 'roar');
      await talk(p, [
        ['elderoot', 'Champion. You have become the light this land needed.'],
        ['elderoot', 'Now show me the bond that carried you here. If it is true... I will walk beside you.'],
      ]);
      const res = await sc.battle({ wild: er, music: LEGEND_MUSIC });
      if (res === 'lose' || res === 'abort') return false;
      setFlag(p, res === 'capture' ? 'elderoot_caught' : 'elderoot_met');
      if (isValid(er)) { particle(sc.dim, 'dbmon:dream_rise', er.location, colorVars('#ffffff', 3)); try { er.remove(); } catch { /* */ } }
      await talk(p, [['narrator', res === 'capture' ? 'The Elderoot has joined you. Somewhere, every grove in the region blooms at once.' : 'The Elderoot bows its antlers and sinks back into the roots. It will return when you are ready.']]);
      return res === 'capture' || res === 'win';
    },
  },
  {
    id: 'post_somnara', ch: 12, goal: 'A dream moth drifts through the groves at night', rec: 65, r: 12,
    where: (p) => { const g = nearestGrove(p.location); return g ? P(g.cx + 0.5, g.cz + 0.5, g.gy !== undefined ? g.gy + 1 : 64) : undefined; },
    ready: () => { const t = world.getTimeOfDay(); return t >= 13000 && t < 23000; }, wait: 'A dream moth drifts through the groves at night (wait for nightfall)',
    run: async (p, sc) => {
      const g = nearestGrove(p.location);
      const at = g ? P(g.cx + 0.5, g.cz + 0.5, g.gy !== undefined ? g.gy + 1 : p.location.y) : p.location;
      const sm = sc.legend('somnara', 65, add(at, { x: 0, y: 0, z: 2 }));
      if (!sm) return true;
      sc.wide(sm.location, 180, 5, 2, 1.2);
      for (let i = 0; i < 4; i++) { if (!isValid(sm)) return false; particle(sc.dim, 'dbmon:grove_shrine', sm.location); particle(sc.dim, 'dbmon:dream_rise', sm.location, colorVars('#ffd0f4', 2)); await sleep(6); }
      if (!isValid(sm)) return false;
      cry(sm, 1.3);
      hudBanner(p, '§d§lSOMNARA\n§fThe Dream Moth', 60);
      await sleep(20);
      const res = await sc.battle({ wild: sm, music: LEGEND_MUSIC });
      if (res === 'lose' || res === 'abort') return false;
      setFlag(p, res === 'capture' ? 'somnara_caught' : 'somnara_met');
      if (isValid(sm)) try { sm.remove(); } catch { /* */ }
      return res === 'capture' || res === 'win';
    },
  },
  {
    id: 'post_malvek', ch: 12, goal: 'Visit the old Hollow Outpost', rec: 72, where: () => outpostLocal(15, 12), r: 8,
    cast: [{ key: 'malvek', npc: 'boss_malvek', name: 'Malvek', off: [0, 2] }, { key: 'vex', npc: 'admin_vex', name: 'Vex', off: [-3, 1] }, { key: 'kes', npc: 'admin_kestrel', name: 'Kestrel', off: [3, 1] }],
    run: async (p, sc) => {
      const mal = sc.cast('malvek'), vex = sc.cast('vex'), kes = sc.cast('kes');
      sc.over(mal);
      await talk(p, [
        ['vex', 'Welcome to the Dreamwatch Sanctuary. Formerly the evil lair. We kept the tents.'],
        ['kestrel', 'I rewired the Siphon. Now it gives energy back to DBMon that lost their dreams. Way less evil, way more efficient.'],
        ['malvek', '{p}. I owe you more than I can ever repay. I will not ask for forgiveness - only for one thing.'],
        { who: 'malvek', text: 'A battle. No schemes. No grief. I want to remember what it feels like to battle for joy.', choices: ['Let\'s do it.', 'Show me your real strength.'] },
      ], { malvek: mal, vex, kestrel: kes });
      const t = trainer('mal3', 'Malvek', 'Dreamwatch Keeper', 'boss_malvek', team('Malvek', [['zephyrcoil', 70], ['bogtitan', 70], ['chromalupus', 71], ['veilwraith', 71], ['eclipanther', 72], ['noctisune', 74]]), 20000, 'For joy, this time.', 'Thank you, Champion.', { ai: 3, megaRing: true, items: { full_restore: 3 } });
      const res = await sc.battle({ trainer: t, npc: mal, music: HOLLOW_MUSIC, noLoseTeleport: true });
      sc.close(mal, p);
      await talk(p, [['malvek', res === 'win' ? 'Ha... ha ha! I had forgotten. Thank you. Take this - you have earned every one.' : 'You held nothing back. Neither did I. Thank you, Champion.']], { malvek: mal });
      if (res === 'win') { giveItem(p, 'apex_capsule', 5); getData(p).coins += 10000; }
      sc.heal('Vex healed your');
      sc.close(kes, p);
      await talk(p, [
        ['kestrel', 'One more thing, Champion. On stormy nights the Siphon\'s sensors pick up a psychic signal. Huge. Coming from right above us.'],
        ['malvek', '...It is looking for me. Come back when the sky turns, {p}. I would rather not face it alone.'],
      ], { kestrel: kes, malvek: mal });
      return true;
    },
  },
  {
    id: 'post_psylith', ch: 12, goal: 'A psychic storm gathers over the Dreamwatch Sanctuary', rec: 75, where: () => outpostLocal(15, 12), r: 10,
    ready: () => { const t = world.getTimeOfDay(); return t >= 13000 && t < 23000; }, wait: 'A psychic storm gathers over the Dreamwatch Sanctuary (wait for nightfall)',
    cast: [{ key: 'malvek', npc: 'boss_malvek', name: 'Malvek', off: [-2, -4] }],
    run: async (p, sc) => {
      const c = outpostLocal(15, 12) ?? p.location;
      const mal = sc.cast('malvek');
      setStorm(sc.dim, true);
      if (!flag(p, 'psy_intro')) {
        // the sky over the sanctuary turns
        sc.wide(c, 160, 16, 12, 1.6);
        for (let i = 0; i < 6; i++) {
          particle(sc.dim, 'dbmon:vortex_spirit', add(c, { x: 0, y: 12, z: 0 }), vars({ size: 3 + i * 0.4 }));
          if (i % 2 === 0) { particle(sc.dim, 'dbmon:skybolt', add(c, { x: (i - 3) * 3, y: 0, z: 6 })); sound(sc.dim, 'ambient.weather.thunder', c, 0.8, 1.1); sc.shake(0.3, 0.5); }
          await sleep(8);
        }
        sc.close(mal, p, 2.6, 0.6, 1);
        const saw = flag(p, 'psy_wake');
        await talk(p, [
          ['malvek', 'You came. Then you feel it too. This storm is not weather, {p}. It is a mind.'],
          ...(saw ? [
            ['malvek', 'Psylith. The one you saw wake beneath my tower. I named it L-01. I named it a key. I never once asked it what it wanted.'],
          ] as [string, string][] : [
            ['malvek', 'There is something I never told you. Beneath the Siphon, we kept a second project. Project Lithos.'],
            ['malvek', 'We took the Heartstone, the fossil heart of the First Dreamer, and fed it stolen dreams until it grew a body. A living key for the Elder Dreamroot.'],
            ['malvek', 'The night you stormed the outpost, it woke. And it left.'],
          ] as [string, string][]),
          ['malvek', 'It has come back to the place it was made. To me, I think. I will not run from what I made. Not again.'],
        ], { malvek: mal });
        setFlag(p, 'psy_intro');
      }
      // it descends out of the storm
      const ps = sc.legend('psylith', 75, add(c, { x: 0, y: 0, z: 2 }));
      if (!ps) { setStorm(sc.dim, false); return true; }
      const land = ps.location;
      try { ps.teleport(add(land, { x: 0, y: 9, z: 0 }), { facingLocation: p.location }); } catch { /* */ }
      sc.cam.shot(add(land, { x: 1.5, y: 0.3, z: -5.5 }), add(land, { x: 0, y: 6, z: 0 }), 0.8);
      sound(sc.dim, 'beacon.activate', land, 1, 0.6);
      for (let i = 1; i <= 18; i++) {
        if (!isValid(ps)) return false;
        try { ps.teleport(add(land, { x: 0, y: 9 * (1 - i / 18) ** 1.6, z: 0 }), { facingLocation: p.location }); } catch { break; }
        if (i % 3 === 0) { heartstones(sc.dim, add(ps.location, { x: 0, y: 2.6, z: 0 }), 1.2, i); particle(sc.dim, 'dbmon:dream_rise', ps.location, vars({ size: 1.6 }, '#b48cff')); }
        await sleep(2);
      }
      if (!isValid(ps)) return false;
      particle(sc.dim, 'dbmon:shockwave', add(land, { x: 0, y: 0.1, z: 0 }), vars({ size: 5 }, '#b48cff'));
      particle(sc.dim, 'dbmon:skybolt', add(land, { x: 0, y: 0, z: 3 }));
      sound(sc.dim, 'ambient.weather.thunder', land, 1.2, 0.9);
      sc.fade('#ffffff', 0.03, 0.15, 0.6);
      sc.shake(1, 1);
      setPose(ps, POSE.battle);
      play(ps, 'roar');
      cry(ps, 0.8);
      sc.cam.shot(add(land, { x: 0.6, y: 0.4, z: -3.4 }), add(land, { x: 0, y: 2.2, z: 0 }), 0.3, EasingType.OutCubic);
      hudBanner(p, '§5§lPSYLITH\n§fThe One Who Was Made', 80);
      for (let t = 0; t < 30; t += 3) { heartstones(sc.dim, add(land, { x: 0, y: 2.6, z: 0 }), 1.2, t); await sleep(3); }
      sc.close(ps, mal, 3.4, 0.7, 1);
      await talk(p, [
        ['psylith', '§oCreator.'],
        ['malvek', 'Psylith. I... I am sorry. I made you to be a key. You deserved to be a child.'],
        ['psylith', '§oI have flown over every grove in this land. I watched trainers and their partners. I watched them laugh, and lose, and stand back up together.'],
        ['psylith', '§oThe First Dreamer dreamed this world because it was alive. I carry its heart. So I am alive too. Not a key. Not a weapon. Me.'],
        ['malvek', '...Yes. You are.'],
      ], { malvek: mal });
      npcAnim(mal, 'defeat');
      sc.close(ps, p, 3.2, 0.6, 0.8);
      await talk(p, [
        ['psylith', flag(p, 'psy_now') ? '§o{p}. You told me I was already choosing. You were right. I chose to come back.' : '§o{p}. You told me nobody chooses for me. So I chose this. I chose to come back.'],
        ['psylith', '§oI want to know the bond I saw between you and {lead}. Whether it is real, or only another dream.'],
        { who: 'psylith', text: '§oShow me. Battle me with everything you are. If your bond is real, I will walk beside you.', choices: ['Then let\'s show you!', 'Everything we have.'] },
      ]);
      sc.over(ps);
      const res = await sc.battle({ wild: ps, music: LEGEND_MUSIC });
      if (res === 'capture') {
        setFlag(p, 'psylith_caught');
        setStorm(sc.dim, false);
        particle(sc.dim, 'dbmon:dream_rise', land, vars({ size: 3 }, '#ffe8a8'));
        sc.close(mal, p);
        await talk(p, [
          ['narrator', 'Psylith joined you! Above the sanctuary the storm breaks apart, and for the first time in years the stars come out over the old outpost.'],
          ['malvek', 'Take care of it, Champion. Better than I ever did.'],
        ], { malvek: mal });
        return true;
      }
      if (isValid(ps)) { particle(sc.dim, 'dbmon:flash', add(ps.location, { x: 0, y: 1, z: 0 }), vars({ size: 3 }, '#b48cff')); sc.poof(ps); }
      setStorm(sc.dim, false);
      if (res === 'win') {
        setFlag(p, 'psylith_met');
        await talk(p, [['psylith', '§oYour bond is strong. Stronger than any dream. ...I am not ready to stop asking yet. Come back when the storm calls, {p}, and ask me again.'], ['narrator', 'Psylith rose into the clouds. It will return on another night.']]);
      } else await talk(p, [['narrator', 'Psylith rose back into the storm. It will be waiting on another night.']]);
      return false;
    },
  },
  { id: 'complete', ch: 12, goal: 'Complete your DBDex - Rook rematches daily at the lab' },
];
const QI = (id: string) => QUESTS.findIndex((q) => q.id === id);

async function ending(p: Player) {
  const sc = new Scene(p, QUESTS[QI('champion')]);
  running.add(p.id);
  try {
    sc.begin();
    const l = leagueLocation();
    sc.wide(l, 0, 18, 12, 2);
    hudBanner(p, `§6§lCHAMPION ${p.name.toUpperCase()}\n§fHall of Fame`, 100);
    for (let i = 0; i < 6; i++) { particle(sc.dim, 'dbmon:evolve_burst', add(l, { x: Math.random() * 10 - 5, y: 6 + Math.random() * 4, z: Math.random() * 10 - 5 })); await sleep(8); }
    const aur = sc.npc('champion', 'Aurelia', add(p.location, { x: 2.5, y: 0, z: 2 }), p.location);
    const ada = sc.npc('professor', 'Professor Ada Quill', add(p.location, { x: -2.5, y: 0, z: 2 }), p.location);
    const rook = sc.npc('rival', 'Rook', add(p.location, { x: -1, y: 0, z: 3.2 }), p.location);
    const lyra = sc.npc('sister_lyra', 'Lyra', add(p.location, { x: 0.6, y: 0, z: 3.6 }), p.location);
    const elm = sc.npc('warden_elm', 'Warden Elm', add(p.location, { x: 3.5, y: 0, z: 3.4 }), p.location);
    sc.close(aur, p);
    await talk(p, [['aurelia', 'A new Champion! {p}, the League - and every DBMon in this land - owes you far more than a title.']], { aurelia: aur });
    sc.close(ada, p);
    npcAnim(ada, 'victory');
    await talk(p, [['ada', 'I knew it the moment {s} chose you. Look how far the two of you have come!']], { ada });
    sc.close(rook, p);
    await talk(p, [['rook', 'Not bad, Champion. Not bad at all. Lyra says she wants a battle. And that she\'ll win.'], ['lyra', 'I will!']], { rook, lyra });
    sc.close(elm, p);
    await talk(p, [['elm', 'The Elder Dreamroot sleeps peacefully again. But dreams have a way of calling to those who listen... The Elderoot will be waiting at Moonwell.']], { elm });
    for (const e of [aur, ada, rook, lyra, elm]) npcAnim(e, 'wave');
    await sc.orbit(p.location, 6, 2.5, 0, 160, 100, 1.4);
    hudBanner(p, '§d§lTHE END\n§7...or is it?', 90);
    await sleep(70);
    msg(p, '§d§lPostgame unlocked!§r §7The Elderoot awaits at Moonwell Grove. Rumours tell of a dream moth in the groves at night. Rook comes by the lab every day for a rematch.');
  } catch (e) { errorLog('ending', e); }
  finally { sc.end(); running.delete(p.id); }
}

// ------------------------------------------------------------------------------------------ engine
const running = new Set<string>();
const declined = new Map<string, string>();
export const inScene = (p: Player) => running.has(p.id);

function current(p: Player): Quest | undefined { return QUESTS[storyOf(p).q]; }
function goalText(p: Player, q: Quest): string {
  const d = getData(p);
  if (q.ready && !q.ready(d, p) && q.wait) return q.wait;
  return q.goal;
}
/** Quest tracker line for the HUD. */
setQuestProvider((p) => {
  if (!storyOn(p)) return undefined;
  const q = current(p);
  if (!q) return undefined;
  const at = q.where?.(p);
  const far = at ? ` - ${dirText(p, at)}` : '';
  return { title: q.ch === 0 ? 'Prologue' : q.ch >= 12 ? 'Postgame: Dreamwalker' : `Ch.${q.ch} ${CHAPTERS[q.ch]}`, goal: `${goalText(p, q)}${far}`.slice(0, 46) };
});

function advance(p: Player) {
  const s = storyOf(p);
  const before = current(p);
  s.q = Math.min(QUESTS.length - 1, s.q + 1);
  if (!s.seen) s.seen = [];
  if (before && !s.seen.includes(String(before.ch))) s.seen.push(String(before.ch));
  markDirty(p);
  saveData(p);
  const now = current(p);
  if (now && before && now.ch !== before.ch) {
    system.runTimeout(() => {
      if (!p.isValid) return;
      hudBanner(p, now.ch >= 12 ? '§d§lPOSTGAME\n§fDreamwalker' : `§6§lCHAPTER ${now.ch}\n§f${CHAPTERS[now.ch]}`, 80);
      psound(p, 'dbmon.sfx.badge', 0.7, 0.8);
    }, 30);
  }
  hudRefresh(p);
}

/** Start the story right after the starter is chosen (Professor Quill's lab). */
export async function storyPrologue(p: Player) {
  const s = storyOf(p);
  s.rs = pickRival(getData(p).starter, p.name);
  s.q = 0;
  markDirty(p);
  if (!s.on) { s.q = 1; return; }
  await trigger(p, QUESTS[0], true);
}

async function trigger(p: Player, q: Quest, force = false): Promise<void> {
  if (running.has(p.id) || !q.run) return;
  running.add(p.id);
  try {
    const d = getData(p);
    if (!force && q.rec && topLevel(d) < q.rec - 3) {
      const ok = await confirm(p, '§6§lStory', `§fRecommended level: §e${q.rec}\n§fYour strongest DBMon: §c${topLevel(d)}\n\n§7This part of the story may be tough. Train a little first, or go ahead anyway?`, 'Go ahead', 'Not yet');
      if (!ok) { declined.set(p.id, q.id); return; }
    }
    const sc = new Scene(p, q);
    let ok = false;
    try {
      sc.begin();
      ok = await q.run(p, sc);
    } catch (e) { errorLog(`story ${q.id}`, e); }
    finally { sc.end(); }
    if (!p.isValid) return;
    if (ok && current(p)?.id === q.id) advance(p);
    else if (!ok) declined.set(p.id, q.id);       // lost, fled or cut short: replays once the player leaves and returns
  } catch (e) { errorLog(`story ${q.id}`, e); }
  finally { running.delete(p.id); }
}

let tickN = 0;
/** Per player, once a second. */
export function storyTick(p: Player) {
  tickN++;
  if (!p.isValid || !storyOn(p) || running.has(p.id) || battleBusy(p)) return;
  if (p.dimension.id !== 'minecraft:overworld') return;
  const q = current(p);
  if (!q) return;
  const d = getData(p);
  if (q.done) {
    if (q.done(d)) {
      running.add(p.id);
      void (async () => {
        try {
          await sleep(30);
          for (let i = 0; i < 120 && p.isValid && battleBusy(p); i++) await sleep(10);   // rewards, evolutions, ending...
          await sleep(20);
          if (q.after && p.isValid) { setDialogTag(p, q.ch >= 12 ? 'Postgame' : `Chapter ${q.ch} - ${CHAPTERS[q.ch]}`); await q.after(p); if (p.isValid) setDialogTag(p, ''); }
        }
        catch (e) { errorLog(`story after ${q.id}`, e); }
        finally { running.delete(p.id); if (p.isValid && current(p)?.id === q.id) advance(p); }
      })();
    }
    return;
  }
  if (rematchOpen(p)) rematchTick(p);
  if (q.id === 'complete') return;
  const at = q.where?.(p);
  if (!at) return;
  const dd = dist2(p.location, at);
  if (q.ready && !q.ready(d, p)) return;
  if (dd < 72) {
    const g = ground(p.dimension, at, p.location.y);
    if (tickN % 2 === 0) particle(p.dimension, 'dbmon:quest_beacon', g);
    if (q.cast) ensureCast(p, q, g);
  }
  const r = q.r ?? 10;
  if (declined.get(p.id) === q.id) { if (dd > r + 14) declined.delete(p.id); return; }
  if (dd <= r && (p.isOnGround || !!p.getComponent('minecraft:riding'))) void trigger(p, q);
}

function ensureCast(p: Player, q: Quest, at: Vector3) {
  const dim = p.dimension;
  for (const c of q.cast ?? []) {
    const tag = `dbm_sq:${q.id}:${c.key}`;
    let have: Entity[] = [];
    try { have = dim.getEntities({ type: 'dbmon:npc', tags: [tag], location: at, maxDistance: 64 }); } catch { continue; }
    if (have.length) { for (const extra of have.slice(1)) try { extra.remove(); } catch { /* */ } continue; }
    const loc = ground(dim, add(at, { x: c.off[0], y: 0, z: c.off[1] }), at.y);
    try { if (!dim.isChunkLoaded(loc)) continue; } catch { continue; }
    const e = spawnNpc(dim, loc, { id: c.npc, role: 'story', site: `story:${q.id}`, name: c.name }, p.location);
    if (e) try { e.addTag('dbm_story'); e.addTag(tag); e.setProperty('dbmon:skin', NPC_SKIN(c.npc)); } catch { /* */ }
  }
}

/** Every few seconds: removes story NPCs nobody needs (wrong quest or nobody near). */
export function storyCleanup() {
  try {
    const dim = world.getDimension('overworld');
    const ps = onlinePlayers();
    for (const e of dim.getEntities({ type: 'dbmon:npc', tags: ['dbm_story'] })) {
      if (e.hasTag('dbmon_inbattle')) continue;
      const n = npcInfo(e);
      const qid = n?.site.startsWith('story:') ? n.site.slice(6) : '';
      const wanted = ps.some((p) => dist2(p.location, e.location) < 90 && (running.has(p.id) || current(p)?.id === qid || (qid === 'complete' && rematchOpen(p))));
      if (!wanted) try { e.remove(); } catch { /* */ }
    }
    for (const e of dim.getEntities({ tags: [TEMP_TAG] })) if (!liveTemps.has(e.id)) try { e.remove(); } catch { /* */ }
  } catch (e) { errorLog('storyCleanup', e); }
}

/** Talking to a story NPC starts its scene if it belongs to the player's current quest. */
export async function onStoryNpc(p: Player, e: Entity) {
  const n = npcInfo(e);
  if (!n) return;
  const qid = n.site.startsWith('story:') ? n.site.slice(6) : '';
  const q = current(p);
  if (storyOn(p) && q && q.run && q.id === qid && (!q.ready || q.ready(getData(p), p))) { void trigger(p, q); return; }
  if (n.id === 'rival' && qid === 'complete' && rematchOpen(p)) { await rematch(p, e); return; }
  const idle: Record<string, string> = { rival: 'rook', hollow_m: 'grunt', hollow_f: 'gruntf', admin_vex: 'vex', admin_kestrel: 'kestrel', boss_malvek: 'malvek', warden_elm: 'elm', sister_lyra: 'lyra' };
  const lines: Record<string, string> = { rival: 'Don\'t you have somewhere to be, {p}?', hollow_m: 'Move along. Nothing to see here.', hollow_f: 'Team Hollow business. Scram!', admin_vex: '...', admin_kestrel: 'Busy. Go away.', boss_malvek: 'Not now.', warden_elm: 'The groves are listening, {p}.', sister_lyra: 'My brother talks about you all the time, you know.' };
  await say(p, idle[n.id] ?? 'narrator', lines[n.id] ?? '...', undefined, e);
}

// ------------------------------------------------------------------------------------------ postgame rematches
const today = () => { try { return world.getDay(); } catch { return 0; } };
/** Rook's daily rematches start with the postgame's last chapter (Psylith) and never end. */
function rematchOpen(p: Player): boolean { const id = current(p)?.id; return id === 'complete' || id === 'post_psylith'; }
function rematchTick(p: Player) {
  const s = storyOf(p);
  if (s.day === today()) return;
  const lab = labLocation();
  if (dist2(p.location, lab) > 48) return;
  const dim = p.dimension;
  const tag = 'dbm_sq:complete:rook';
  try { if (dim.getEntities({ type: 'dbmon:npc', tags: [tag], location: lab, maxDistance: 40 }).length) return; } catch { return; }
  const ls = siteById('lab');
  // on the plaza in front of the lab, a few blocks to the side of the door (never inside or on the building)
  const at = ground(dim, ls ? spot(ls, (ls.W - 1) / 2 + 3, 1, -5) : add(lab, { x: 3, y: 0, z: -1 }), lab.y);
  const e = spawnNpc(dim, at, { id: 'rival', role: 'story', site: 'story:complete', name: 'Rook' }, p.location);
  if (e) try { e.addTag('dbm_story'); e.addTag(tag); } catch { /* */ }
}
async function rematch(p: Player, e: Entity) {
  const s = storyOf(p);
  if (s.day === today()) { await say(p, 'rook', 'Same time tomorrow, Champion. I\'ll be ready.', undefined, e); return; }
  const r = await say(p, 'rook', `Daily rematch! Record so far: you ${s.rw} - me ${s.rl}. Ready?`, ['Bring it on!', 'Not today.'], e);
  if (r !== 0) return;
  const sc = new Scene(p, QUESTS[QI('complete')]);
  running.add(p.id);
  try {
    const res = await sc.battle({ trainer: rivalDef(p, 5), npc: e, music: RIVAL_MUSIC, noLoseTeleport: true });
    if (res === 'win') s.rw++; else s.rl++;
    s.day = today();
    markDirty(p);
    sc.heal('Rook healed your');
    await say(p, 'rook', res === 'win' ? 'Again?! Tomorrow. Same place. I\'m figuring you out, I swear.' : 'Ha! Tally that one for me! See you tomorrow.', undefined, e);
  } finally { sc.end(); running.delete(p.id); }
}

// ------------------------------------------------------------------------------------------ gating + journal
/** Gym order and story gates (only with story mode on). Returns a reason to refuse, or undefined. */
const GYM_GATE = ['badge1', 'badge2', 'badge3', 'badge4', 'badge5', 'badge6', 'badge7', 'badge8'];
export function gymGate(p: Player, i: number): string | undefined {
  const d = getData(p);
  if (!storyOn(p) || d.badges & (1 << i)) return undefined;
  const need = QI(GYM_GATE[i]);
  if (storyOf(p).q >= need) return undefined;
  const q = current(p);
  return `Not yet! Something else needs your attention first.\n\n§eCurrent story goal:§r ${q ? goalText(p, q) : ''}\n\n§7(Story mode can be turned off in the Pad's Settings.)`;
}
export function leagueGate(p: Player): string | undefined {
  if (!storyOn(p)) return undefined;
  if (storyOf(p).q >= QI('champion')) return undefined;
  const q = current(p);
  return `The League's doors are sealed until the region is safe.\n\n§eCurrent story goal:§r ${q ? goalText(p, q) : ''}`;
}
/** Where the current story objective is (for the locator bar), if it has a place. */
export function storyTarget(p: Player): Vector3 | undefined {
  if (!storyOn(p)) return undefined;
  const q = current(p);
  return q?.where?.(p);
}

export function storyGoalText(p: Player): string | undefined {
  if (!storyOn(p)) return undefined;
  const q = current(p);
  if (!q) return undefined;
  const at = q.where?.(p);
  return `§6${q.ch === 0 ? 'Prologue' : q.ch >= 12 ? 'Postgame' : `Chapter ${q.ch}: ${CHAPTERS[q.ch]}`}§r\n${goalText(p, q)}${at ? ` §7(${dirText(p, at)})` : ''}${q.rec ? `\n§7Recommended level: ${q.rec}` : ''}`;
}

export async function journal(p: Player) {
  const s = storyOf(p);
  const q = current(p);
  const lines: string[] = [];
  lines.push(storyGoalText(p) ?? '§7Story mode is off.');
  lines.push('', '§lThe story so far');
  const reached = q?.ch ?? 0;
  for (let c = 0; c < CHAPTERS.length; c++) {
    if (c > reached) { lines.push(`§8${c === 0 ? 'Prologue' : c >= 12 ? 'Postgame' : `Chapter ${c}`}: ???`); continue; }
    const done = c < reached || (q?.id === 'complete');
    lines.push(`${done ? '§a✔' : '§e►'} §f§l${c === 0 ? 'Prologue' : c >= 12 ? 'Postgame' : `Chapter ${c}`}: ${CHAPTERS[c]}§r`);
    if (done || c === reached) lines.push(`§7${JOURNAL[c]}`);
  }
  lines.push('', `§lRival record: §ayou ${s.rw}§f - §cRook ${s.rl}`);
  const legends = [['fulminyx_caught', 'Fulminyx (caught)'], ['fulminyx_met', 'Fulminyx (encountered)'], ['voidmind_caught', 'Voidmind (caught)'], ['voidmind_beaten', 'Voidmind (defeated)'], ['elderoot_caught', 'Elderoot (caught)'], ['somnara_caught', 'Somnara (caught)'], ['psylith_caught', 'Psylith (caught)'], ['psylith_met', 'Psylith (encountered)']].filter(([f]) => s.f.includes(f)).map(([, t]) => t);
  if (legends.length) lines.push(`§lLegends: §d${legends.join(', ')}`);
  const c = await choose(p, '§l§6Journal', lines.join('\n'), [{ text: s.on ? '§lStory mode: ON\n§r§8Tap to turn off' : '§lStory mode: OFF\n§r§8Tap to turn on' }, { text: '§7Close' }]);
  if (c === 0) {
    s.on = !s.on;
    markDirty(p);
    saveData(p);
    hudRefresh(p);
    msg(p, s.on ? '§6Story mode on. §7Follow the quest tracker in the top right.' : '§7Story mode off: no story scenes or gym order. You can turn it back on in the Journal.');
  }
}

/** Admin/testing: jump to a quest by id or index. */
export function setQuest(p: Player, idOrIndex: string): boolean {
  const n = /^\d+$/.test(idOrIndex) ? Number(idOrIndex) : QI(idOrIndex);
  if (n < 0 || n >= QUESTS.length) return false;
  const s = storyOf(p);
  s.q = n;
  s.on = true;
  declined.delete(p.id);
  markDirty(p);
  saveData(p);
  hudRefresh(p);
  return true;
}
export const QUEST_IDS = QUESTS.map((q) => q.id);
