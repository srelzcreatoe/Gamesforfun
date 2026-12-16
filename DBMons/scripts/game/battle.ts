// Battle controller: connects the pure turn engine to the world (entities, camera, menus, effects,
// capture sequence, XP, level-ups, move learning, evolution, rewards).
import { Player, Entity, Vector3, Dimension, system, world, InputPermissionCategory, EasingType, type Block } from '@minecraft/server';
import { Battle, BattleEvent, Action, SideInit } from '../battle/engine';
import type { MonData } from '../core/types';
import { SPECIES_BY_KEY, MOVE_BY_KEY, ITEM_BY_KEY, ITEMS } from '../core/data';
import { maxHp, displayName, gainXp, learnMove, evolve, addEvs, moveMaxPp, healFull } from '../core/mon';
import type { BattleEvent as BEv } from '../battle/engine';
import { getData, markDirty, saveData, markSeen, markCaught, depositToPC } from './store';
import { meta, monOf, setMonOf, setPose, setTint, setForm, play, cry, statusTint, POSE, TINT, sendOut, recall, sentOut, nameTagFor, ringVars } from './mons';
import { setBattleView, battleSideText, battleHudMode, hudRefresh, hudBanner, cobbleUI, themeOf } from './hud';
import { battleForm, partyForm, FORMS, type SideView } from '../core/uicodec';
import { choose, confirm, info } from './forms';
import { moveFx, floatText, hurtFlash, centerOf, topOf, sizeOf } from './fx';
import { hasCine, playCine } from './cine';
import { countItem, consumeItem } from './inventory';
import { sleep, add, sub, mul, norm, dist, isValid, particle, sound, psound, actionbar, msg, groundAt, isFree, typeLabel, typeCode, typeName, sizeVars, colorVars, errorLog, lerp3, npcAnim } from './util';
import { speciesGlyph } from '../core/glyphs';
import type { TrainerDef } from './trainers';
import { CAPSULE_ORDER_KEYS, absorbIntoCapsule, dropCapsule, breakOut } from './capsules';
import { safeHome } from './world';
import { remember, metCode, bondAfterBattle } from './bond';

export interface BattleOptions {
  wild?: Entity;                 // wild battle against this entity
  trainer?: TrainerDef;          // trainer battle
  npc?: Entity;                  // trainer's NPC entity (faces the player, animates)
  myPos?: Vector3;               // explicit arena positions (gyms)
  foePos?: Vector3;
  music?: string;
  onWin?: (p: Player) => void | Promise<void>;
  onLose?: (p: Player) => void | Promise<void>;
  /** Called last with how the battle ended (story scenes branch on it). */
  onEnd?: (p: Player, result: 'win' | 'lose' | 'capture' | 'run') => void | Promise<void>;
  noLoseTeleport?: boolean;
}

interface Ctx {
  p: Player;
  dim: Dimension;
  b: Battle;
  o: BattleOptions;
  ent: [Entity | undefined, Entity | undefined];
  pos: [Vector3, Vector3];
  foeParty: MonData[];
  over: boolean;
  log: string[];
  pendingEvo: Map<string, string>; // uid -> species
  firstTurn: boolean;
  usedCapsule?: string;
  megaArmed: boolean;
  skipToFight?: boolean;
  /** > 0 while an animation is moving the battlers (the anchor waits) */
  moving: number;
  wildHome?: Vector3;
  npcHome?: Vector3;
}

const active = new Map<string, Ctx>();
export const inBattle = (p: Player) => active.has(p.id);
const finishing = new Set<string>();
/** In a battle, or still wrapping one up (rewards, evolutions, onEnd). */
export const battleBusy = (p: Player) => active.has(p.id) || finishing.has(p.id);
export const battleOf = (p: Player) => active.get(p.id);
export function entityInBattle(e: Entity) { return e.hasTag('dbmon_inbattle'); }

function isNight() { const t = world.getTimeOfDay(); return t >= 13000 && t < 23000; }

/** "Gym Leader Ivy", but "Mystic Wren" (not "Mystic Mystic Wren") when the name already carries the class. */
export function trainerLabel(t: { title: string; name: string }): string {
  return !t.title || t.name.toLowerCase().startsWith(t.title.toLowerCase()) ? t.name : `${t.title} ${t.name}`;
}

/** If the player ends up inside blocks (e.g. after a long teleport), move them to the nearest open floor. */
export function unstick(p: Player, delay = 10, tries = 6) {
  system.runTimeout(() => {
    if (!p.isValid) return;
    const dim = p.dimension, l = p.location;
    let head: Block | undefined, feet: Block | undefined;
    try {
      feet = dim.getBlock({ x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) });
      head = dim.getBlock({ x: Math.floor(l.x), y: Math.floor(l.y) + 1, z: Math.floor(l.z) });
    } catch { /* */ }
    if (!feet || !head) { if (tries > 0) unstick(p, 20, tries - 1); return; }   // area still loading
    if (isFree(feet) && isFree(head)) return;
    const g = groundAt(dim, l.x, l.y + 1, l.z, 12);
    if (g) { try { p.teleport(g); } catch { /* */ } return; }
    try { const t = dim.getTopmostBlock({ x: Math.floor(l.x), z: Math.floor(l.z) }); if (t) p.teleport({ x: Math.floor(l.x) + 0.5, y: t.location.y + 1, z: Math.floor(l.z) + 0.5 }); } catch { /* */ }
  }, delay);
}

// ------------------------------------------------------------------------------------- arena
/** Puts the player a couple of blocks behind their DBMon, facing the foe (only onto a safe, open spot). */
function placeTrainer(p: Player, myPos: Vector3, foePos: Vector3, wA: number) {
  const back = norm({ x: myPos.x - foePos.x, y: 0, z: myPos.z - foePos.z });
  for (const k of [wA / 2 + 1.9, wA / 2 + 1.4, wA / 2 + 2.6]) {
    const want = add(myPos, mul(back, k));
    const g = groundAt(p.dimension, want.x, myPos.y + 1, want.z, 3);
    if (!g || Math.abs(g.y - myPos.y) > 2.5) continue;
    try { p.teleport({ x: want.x, y: g.y, z: want.z }, { facingLocation: { x: foePos.x, y: foePos.y + 1, z: foePos.z } }); } catch { /* */ }
    return;
  }
}

/** Keeps both battlers on their marks between animations (no drifting, pushing or wandering). */
function anchor(ctx: Ctx) {
  if (ctx.moving > 0 || ctx.over) return;
  for (const s of [0, 1] as const) {
    const e = ctx.ent[s];
    if (!isValid(e)) continue;
    const home = s === 1 && ctx.o.wild && e.id === ctx.o.wild.id ? ctx.wildHome ?? ctx.pos[1] : ctx.pos[s];
    const l = e.location;
    if (Math.hypot(l.x - home.x, l.z - home.z) > 0.3 || l.y - home.y > 1.2 || home.y - l.y > 2.5) {
      try { e.teleport(home, { facingLocation: ctx.pos[s === 0 ? 1 : 0] }); } catch { /* */ }
    }
  }
  // the opposing trainer holds their spot behind their DBMon too
  const n = ctx.o.npc;
  if (n && ctx.npcHome && isValid(n)) {
    const l = n.location, h = ctx.npcHome;
    if (Math.hypot(l.x - h.x, l.z - h.z) > 0.4 || Math.abs(l.y - h.y) > 1.5) {
      try { n.teleport(h, { facingLocation: ctx.pos[1] }); } catch { /* */ }
    }
  }
}

// ------------------------------------------------------------------------------------- start
export async function startBattle(p: Player, o: BattleOptions): Promise<void> {
  if (active.has(p.id)) return;
  const d = getData(p);
  const lead = d.party.findIndex((m) => m.hp > 0);
  if (lead < 0) { msg(p, '§cAll of your DBMon have fainted! Heal them at a Healing Station first.'); return; }
  let foeParty: MonData[];
  let wildEnt: Entity | undefined;
  if (o.wild) {
    wildEnt = o.wild;
    if (!isValid(wildEnt) || wildEnt.hasTag('dbmon_inbattle')) return;
    const m = monOf(wildEnt);
    if (!m) return;
    foeParty = [m];
    wildEnt.addTag('dbmon_inbattle');
    try { wildEnt.triggerEvent('dbmon:to_frozen'); } catch { /* */ }
  } else if (o.trainer) {
    foeParty = o.trainer.team.map((m) => JSON.parse(JSON.stringify(m)) as MonData);
  } else return;

  const dim = p.dimension;
  // ---- arena positions: foe | gap | your DBMon | you (standing behind it)
  let foePos: Vector3, myPos: Vector3;
  const wF = meta(foeParty[0].sp).w, wA = meta(d.party[lead].sp).w;
  const gap = Math.max(3.4, wF / 2 + wA / 2 + 2.6);
  if (o.foePos && o.myPos) { foePos = o.foePos; myPos = o.myPos; }
  else if (wildEnt) {
    foePos = wildEnt.location;
    const dir = norm({ x: p.location.x - foePos.x, y: 0, z: p.location.z - foePos.z });
    const want = add(foePos, mul(dir, gap));
    myPos = groundAt(dim, want.x, foePos.y + 1, want.z, 5) ?? { x: want.x, y: foePos.y, z: want.z };
  } else {
    // the trainer's DBMon stands clear of the trainer, yours a fixed gap in front of it
    const npcLoc = o.npc?.location ?? add(p.location, { x: 6, y: 0, z: 0 });
    const dir = norm({ x: p.location.x - npcLoc.x, y: 0, z: p.location.z - npcLoc.z });
    const f = add(npcLoc, mul(dir, 1.4 + wF / 2));
    foePos = groundAt(dim, f.x, npcLoc.y + 1, f.z, 4) ?? { x: f.x, y: npcLoc.y, z: f.z };
    const m = add(foePos, mul(dir, gap));
    myPos = groundAt(dim, m.x, foePos.y + 1, m.z, 4) ?? { x: m.x, y: foePos.y, z: m.z };
  }
  placeTrainer(p, myPos, foePos, wA);

  for (const m of foeParty) markSeen(p, SPECIES_BY_KEY[m.sp]?.id ?? 0);
  const sideA: SideInit = { name: p.name, party: d.party, ai: 2, megaRing: countItem(p, 'mega_ring') > 0 };
  const sideB: SideInit = o.trainer
    ? { name: o.trainer.name, party: foeParty, ai: o.trainer.ai, items: { ...(o.trainer.items ?? {}) }, megaRing: !!o.trainer.megaRing }
    : { name: 'Wild', party: foeParty, isWild: true, ai: 0 };
  const underground = (() => { try { const top = dim.getTopmostBlock({ x: Math.floor(p.location.x), z: Math.floor(p.location.z) }); return !!top && top.location.y > p.location.y + 8; } catch { return false; } })();
  const b = new Battle(sideA, sideB, { night: isNight(), underground, canRun: !o.trainer, canCapture: !o.trainer, bond: true });
  const ctx: Ctx = { p, dim, b, o, ent: [undefined, wildEnt], pos: [myPos, foePos], foeParty, over: false, log: [], pendingEvo: new Map(), firstTurn: true, megaArmed: false, moving: 0, wildHome: wildEnt?.location, npcHome: o.npc && isValid(o.npc) ? o.npc.location : undefined };
  active.set(p.id, ctx);
  const anchorJob = system.runInterval(() => { try { anchor(ctx); } catch { /* */ } }, 4);
  d.steps++;
  markDirty(p);

  try {
    await intro(ctx);
    await runEvents(ctx, b.start());
    await loop(ctx);
  } catch (e) {
    errorLog('battle', e);
  } finally {
    system.clearRun(anchorJob);
    await finish(ctx);
  }
}

async function intro(ctx: Ctx) {
  const { p, o, dim } = ctx;
  recall(p, true);
  battleHudMode(p, true);
  try { p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, false); } catch { /* */ }
  psound(p, 'dbmon.sfx.encounter');
  try { p.playMusic(o.music ?? (o.trainer ? 'dbmon.music.battle_trainer' : 'dbmon.music.battle_wild'), { loop: true, fade: 0.5, volume: 0.6 }); } catch { /* */ }
  if (o.npc && isValid(o.npc)) {
    try { o.npc.teleport(o.npc.location, { facingLocation: p.location }); o.npc.playAnimation('animation.dbmon.npc.battle_ready', { blendOutTime: 0.3 }); } catch { /* */ }
    particle(dim, 'dbmon:exclaim', add(o.npc.location, { x: 0, y: 2.4, z: 0 }));
  }
  if (o.wild && isValid(o.wild)) {
    o.wild.teleport(o.wild.location, { facingLocation: ctx.pos[0] });
    setPose(o.wild, POSE.battle);
    cry(o.wild);
  }
  const cam = getData(p).cam;
  const foe = ctx.foeParty[0];
  if (o.trainer) {
    // title card + a low hero shot on the trainer, then the battle camera
    hudBanner(p, `§c§l${trainerLabel(o.trainer)}\n§f"${o.trainer.quote}"`, 56);
    if (cam) { if (o.npc && isValid(o.npc)) heroShot(ctx, o.npc, true); else battleCamera(ctx, 0); }
    actionbar(p, `§e${trainerLabel(o.trainer)}§f: "${o.trainer.quote}"`);
    msg(p, `§e§l${trainerLabel(o.trainer)}§r§e wants to battle!`);
    await sleep(40);
  } else {
    const sp = SPECIES_BY_KEY[foe.sp];
    const rare = sp?.rarity === 'legendary' || sp?.rarity === 'mythic';
    hudBanner(p, foe.shiny ? `§e§l${sp?.name}\n§e★ A shiny DBMon appeared! ★` : rare ? `§6§l${sp?.name}\n§eA ${sp?.rarity === 'mythic' ? 'mythical' : 'legendary'} DBMon appeared!` : `§f§l${sp?.name}\n§7A wild DBMon appeared!`, rare || foe.shiny ? 52 : 30);
    if (cam) { if (o.wild && isValid(o.wild)) heroShot(ctx, o.wild, false); else battleCamera(ctx, 0); }
    actionbar(p, `§fA wild §l${sp?.name}§r§f appeared!${foe.shiny ? ' §e★ It\'s shiny!' : ''}`);
    if (rare) try { p.runCommand('camerashake add @s 0.25 0.8 positional'); } catch { /* */ }
    await sleep(rare || foe.shiny ? 36 : 22);
  }
  if (cam) battleCamera(ctx, 0);
}

/** Low hero shot in front of a trainer (person) or a DBMon, looking slightly up at it. */
function heroShot(ctx: Ctx, e: Entity, person: boolean) {
  const sz = person ? 1 : sizeOf(e);
  const eye = person ? add(e.location, { x: 0, y: 1.6, z: 0 }) : centerOf(e);
  const toP = norm({ x: ctx.pos[0].x - e.location.x, y: 0, z: ctx.pos[0].z - e.location.z });
  const side = { x: -toP.z, y: 0, z: toP.x };
  const loc = add(add(eye, mul(toP, 2.1 + sz * 1.4)), add(mul(side, 0.7 + sz * 0.3), { x: 0, y: person ? -0.3 : -0.15 - sz * 0.15, z: 0 }));
  try { ctx.p.camera.setCamera('minecraft:free', { location: loc, facingLocation: eye, easeOptions: { easeTime: 0.7, easeType: EasingType.OutCubic } }); } catch { /* */ }
}
/** Quick push-in on a DBMon that just took a big hit (critical / super effective). */
function punchShot(ctx: Ctx, e: Entity, from: Entity | undefined, crit: boolean) {
  const sz = sizeOf(e), c = centerOf(e);
  const toward = from && isValid(from) ? norm({ x: from.location.x - e.location.x, y: 0, z: from.location.z - e.location.z }) : { x: 0, y: 0, z: 1 };
  const side = { x: -toward.z, y: 0, z: toward.x };
  const loc = add(add(c, mul(toward, 1.6 + sz * 1.2)), add(mul(side, 0.8 + sz * 0.3), { x: 0, y: 0.35, z: 0 }));
  try {
    ctx.p.camera.setCamera('minecraft:free', { location: loc, facingLocation: c, easeOptions: { easeTime: 0.15, easeType: EasingType.OutCubic } });
    ctx.p.runCommand(`camerashake add @s ${crit ? '0.45' : '0.3'} 0.35 positional`);
    if (crit) ctx.p.camera.fade({ fadeColor: { red: 1, green: 0.95, blue: 0.75 }, fadeTime: { fadeInTime: 0.03, holdTime: 0.03, fadeOutTime: 0.25 } });
  } catch { /* */ }
}
/** The battle-winning knockout: a slow orbit around the falling DBMon. */
async function finisherOrbit(ctx: Ctx, e: Entity) {
  const sz = sizeOf(e), c = centerOf(e);
  const base = Math.atan2(ctx.pos[0].z - e.location.z, ctx.pos[0].x - e.location.x);
  const r = 2.6 + sz * 1.5;
  for (let i = 0; i <= 7; i++) {
    const a = base + 0.5 + i * 0.13;
    try { ctx.p.camera.setCamera('minecraft:free', { location: { x: c.x + Math.cos(a) * r, y: c.y + 0.5 + sz * 0.3, z: c.z + Math.sin(a) * r }, facingLocation: c, easeOptions: { easeTime: 0.25, easeType: EasingType.Linear } }); } catch { return; }
    await sleep(5);
  }
}

/** Pokemon-style camera: behind/beside the player's mon looking at the foe. */
function battleCamera(ctx: Ctx, focus: 0 | 1 | -1) {
  const [a, f] = ctx.pos;
  const dir = norm(sub(f, a));
  const side = { x: -dir.z, y: 0, z: dir.x };
  const span = dist(a, f);
  const back = 3.2 + span * 0.25;
  const loc = add(add(a, mul(dir, -back)), add(mul(side, 2.4 + span * 0.2), { x: 0, y: 2.2 + span * 0.12, z: 0 }));
  const look = focus === 0 ? add(a, { x: 0, y: 0.8, z: 0 }) : focus === 1 ? add(f, { x: 0, y: 0.8, z: 0 }) : add(lerp3(a, f, 0.62), { x: 0, y: 0.6, z: 0 });
  try {
    ctx.p.camera.setCamera('minecraft:free', { location: loc, facingLocation: look, easeOptions: { easeTime: 0.8, easeType: EasingType.InOutSine } });
  } catch { /* camera API not available */ }
}

// ------------------------------------------------------------------------------------- loop
async function loop(ctx: Ctx) {
  const { b, p } = ctx;
  let guard = 0;
  while (!b.over && !ctx.over && guard++ < 400) {
    if (!p.isValid) { ctx.over = true; break; }
    updateHud(ctx);
    // forced replacements
    if (b.needsSwitch(0)) {
      const to = await chooseReplacement(ctx, true);
      if (to < 0) { await runEvents(ctx, b.forfeit(0)); break; }
      await runEvents(ctx, b.forceSwitch(0, to));
      continue;
    }
    if (b.needsSwitch(1)) {
      const to = b.chooseReplacement(1);
      await runEvents(ctx, b.forceSwitch(1, to));
      continue;
    }
    const act = await chooseAction(ctx);
    if (!act) continue;
    if (!p.isValid) { ctx.over = true; break; }
    const foeAct = b.chooseAI(1);
    const ev = b.turn(act, foeAct);
    ctx.firstTurn = false;
    await runEvents(ctx, ev);
  }
}

function sideView(ctx: Ctx, s: 0 | 1): SideView {
  const { b, o } = ctx;
  return { mon: b.activeMon(s), team: b.sides[s].party, stages: b.stages(s), foe: s === 1, wild: s === 1 && !o.trainer };
}
function updateHud(ctx: Ctx, formOpen = false) {
  const { b, p, o } = ctx;
  if (ctx.over && !active.has(p.id)) return;
  const mine = b.activeMon(0), foe = b.activeMon(1);
  const foeName = o.trainer ? `${trainerLabel(o.trainer)}` : undefined;
  const balls = o.trainer ? '  ' + b.sides[1].party.map((m) => (m.hp > 0 ? '§c■' : '§8■')).join('') : '';
  const classic = `${battleSideText(foe, true, foeName)}${balls}\n§r \n${battleSideText(mine, false)}`;
  setBattleView(p, { ally: sideView(ctx, 0), foe: sideView(ctx, 1), turn: b.turnNo, trainer: foeName, log: ctx.log, formOpen, classic });
}

/** Shows the Cobblemon-style battle form (menu or move phase); hides the HUD cards meanwhile. */
async function battleScreen(ctx: Ctx, phase: 'menu' | 'moves'): Promise<number> {
  const { b, p, o } = ctx;
  const mine = b.activeMon(0);
  const foeMax = maxHp(b.activeMon(1));
  const canMega = b.canMega(0);
  const f = battleForm({
    theme: themeOf(p), ally: sideView(ctx, 0), foe: sideView(ctx, 1), turn: b.turnNo, trainer: o.trainer ? `${trainerLabel(o.trainer)}` : undefined,
    log: ctx.log, prompt: phase === 'menu' ? `What will ${displayName(mine)} do?` : ctx.megaArmed && canMega ? '§dMega Evolve, then use...' : 'Choose a move',
    phase, trainerBattle: !!o.trainer, mega: canMega ? (ctx.megaArmed ? 'on' : 'off') : 'none',
    moves: mine.mv.map((x) => {
      const mv = MOVE_BY_KEY[x.k];
      if (!mv || mv.cat === 'status') return { key: x.k, pp: x.pp };
      const r = b.damageRange(0, x.k);
      return { key: x.k, pp: x.pp, eff: r.eff, dmg: [Math.min(100, Math.round((r.min / foeMax) * 100)), Math.min(100, Math.round((r.max / foeMax) * 100))] as [number, number] };
    }),
  });
  updateHud(ctx, true);
  const s = await choose(p, f.title, f.body, f.buttons);
  updateHud(ctx, false);
  return s;
}

async function chooseActionCobble(ctx: Ctx): Promise<Action | undefined> {
  const { b, p, o } = ctx;
  const mine = b.activeMon(0);
  let phase: 'menu' | 'moves' = ctx.skipToFight ? 'moves' : 'menu';
  ctx.skipToFight = false;
  for (let guard = 0; guard < 60; guard++) {
    if (!p.isValid || b.over) return undefined;
    const c = await battleScreen(ctx, phase);
    if (phase === 'menu') {
      if (c === -1) { await sleep(10); return undefined; }
      if (c === 0) { if (!mine.mv.some((m) => m.pp > 0)) return { kind: 'move', slot: -1 }; phase = 'moves'; continue; }
      if (c === 1) return bagMenu(ctx);
      if (c === 2) { const to = await chooseReplacement(ctx, false); if (to < 0) continue; return { kind: 'switch', to }; }
      if (c === 3) {
        if (o.trainer) { if (await confirm(p, 'Forfeit?', 'You will lose this battle.', 'Forfeit', 'Keep fighting')) { await runEvents(ctx, b.forfeit(0)); ctx.over = true; return undefined; } continue; }
        return { kind: 'run' };
      }
      continue;
    }
    if (c === -1 || c === FORMS.battle.back) { phase = 'menu'; continue; }
    if (c === FORMS.battle.mega && b.canMega(0)) {
      ctx.megaArmed = !ctx.megaArmed;
      if (ctx.megaArmed) { psound(p, 'dbmon.sfx.mega_arm'); particle(ctx.dim, 'dbmon:mega_ring_glint', add(p.location, { x: 0, y: 1.1, z: 0 })); }
      continue;
    }
    if (c >= 0 && c < mine.mv.length) {
      if (mine.mv[c].pp <= 0) { actionbar(p, '§cNo PP left for that move!'); continue; }
      const mega = b.canMega(0) && ctx.megaArmed;
      ctx.megaArmed = false;
      return { kind: 'move', slot: c, mega };
    }
  }
  return undefined;
}

function movesBody(m: MonData): string {
  return m.mv.map((x) => {
    const mv = MOVE_BY_KEY[x.k];
    return mv ? `${typeLabel(mv.type)} §f${mv.name} §7${mv.cat === 'status' ? 'Status' : 'Pow ' + mv.power} PP ${x.pp}/${moveMaxPp(x.k)}` : x.k;
  }).join('\n');
}

async function chooseAction(ctx: Ctx): Promise<Action | undefined> {
  if (cobbleUI(ctx.p)) return chooseActionCobble(ctx);
  const { b, p, o } = ctx;
  const mine = b.activeMon(0), foe = b.activeMon(1);
  const sp = SPECIES_BY_KEY[mine.sp];
  const body = `§b${displayName(mine)}§r Lv.${mine.lv}  HP §a${mine.hp}/${maxHp(mine)}\n§7vs ${o.trainer ? '' : 'wild '}§c${SPECIES_BY_KEY[foe.sp]?.name}§7 Lv.${foe.lv} ${SPECIES_BY_KEY[foe.sp]?.types.map(typeLabel).join(' ')}\n\n${movesBody(mine)}`;
  const buttons = [
    { text: '§l§cFIGHT', icon: 'textures/ui/dbmon/btn_fight' },
    { text: '§l§6BAG', icon: 'textures/ui/dbmon/btn_bag' },
    { text: '§l§aDB MONS', icon: 'textures/ui/dbmon/btn_party' },
    { text: o.trainer ? '§l§8FORFEIT' : '§l§9RUN', icon: 'textures/ui/dbmon/btn_run' },
  ];
  const c = ctx.skipToFight ? 0 : await choose(p, `§l${sp?.name ?? ''} - What will ${displayName(mine)} do?`, body, buttons);
  ctx.skipToFight = false;
  if (c === -1) { await sleep(10); return undefined; }
  if (c === 0) {
    const usable = mine.mv.filter((m) => m.pp > 0);
    if (!usable.length) return { kind: 'move', slot: -1 };
    const mb = mine.mv.map((x) => {
      const mv = MOVE_BY_KEY[x.k];
      const eff = mv && mv.cat !== 'status' ? b.damageRange(0, x.k).eff : 1;
      const tag = mv?.cat === 'status' ? '' : eff >= 2 ? ' §a▲' : eff === 0 ? ' §8✕' : eff < 1 ? ' §c▼' : '';
      return { text: `${mv?.name ?? x.k}${tag}\n§r§8${mv?.type.toUpperCase()} · PP ${x.pp}/${moveMaxPp(x.k)}`, icon: `textures/ui/dbmon/types/${mv?.type ?? 'beast'}` };
    });
    mb.push({ text: '§7Back', icon: 'textures/ui/dbmon/btn_back' });
    const canMega = b.canMega(0);
    const megaName = SPECIES_BY_KEY[mine.sp]?.mega?.name ?? '';
    if (canMega) mb.unshift({ text: ctx.megaArmed ? `§l§d✦ MEGA EVOLVE: ON\n§r§5${megaName}` : `§l§8✦ MEGA EVOLVE: OFF\n§r§7Tap to arm your Mega Ring`, icon: 'textures/ui/dbmon/btn_mega' });
    const off = canMega ? 1 : 0;
    const s = await choose(p, ctx.megaArmed && canMega ? '§dMega Evolve, then...' : 'Choose a move', movesBody(mine), mb);
    if (canMega && s === 0) { ctx.megaArmed = !ctx.megaArmed; if (ctx.megaArmed) { psound(p, 'dbmon.sfx.mega_arm'); particle(ctx.dim, 'dbmon:mega_ring_glint', add(p.location, { x: 0, y: 1.1, z: 0 })); } return chooseMoveAgain(ctx); }
    const slot = s - off;
    if (slot < 0 || slot >= mine.mv.length) return undefined;
    if (mine.mv[slot].pp <= 0) { actionbar(p, '§cNo PP left for that move!'); return undefined; }
    const mega = canMega && ctx.megaArmed;
    ctx.megaArmed = false;
    return { kind: 'move', slot, mega };
  }
  if (c === 1) return bagMenu(ctx);
  if (c === 2) {
    const to = await chooseReplacement(ctx, false);
    if (to < 0) return undefined;
    return { kind: 'switch', to };
  }
  if (c === 3) {
    if (o.trainer) { if (await confirm(p, 'Forfeit?', 'You will lose this battle.', 'Forfeit', 'Keep fighting')) { await runEvents(ctx, b.forfeit(0)); ctx.over = true; } return undefined; }
    return { kind: 'run' };
  }
  return undefined;
}

/** Re-opens the action menu straight on the move list (after toggling Mega). */
async function chooseMoveAgain(ctx: Ctx): Promise<Action | undefined> {
  ctx.skipToFight = true;
  return chooseAction(ctx);
}

async function bagMenu(ctx: Ctx): Promise<Action | undefined> {
  const { p, b, o } = ctx;
  const usable = ITEMS.filter((it) => (it.cat === 'capsule' && !o.trainer) || it.cat === 'medicine' || it.cat === 'berry').filter((it) => countItem(p, it.key) > 0);
  if (!usable.length) { actionbar(p, '§7Your bag has no usable items. Craft capsules and tonics, or buy them from a Clerk.'); return undefined; }
  const btns = usable.map((it) => ({ text: `${it.name} §8x${countItem(p, it.key)}\n§r§8${it.desc.slice(0, 40)}`, icon: `textures/items/dbmon/${it.key}` }));
  btns.push({ text: '§7Back', icon: 'textures/ui/dbmon/btn_back' });
  const s = await choose(p, 'Bag', 'Choose an item:', btns);
  if (s < 0 || s >= usable.length) return undefined;
  const it = usable[s];
  if (it.cat === 'capsule') {
    if (!b.canCapture(0)) { actionbar(p, '§cYou can\'t capture that!'); return undefined; }
    if (!consumeItem(p, it.key)) return undefined;
    ctx.usedCapsule = it.key;
    return { kind: 'capture', capsule: it.key };
  }
  // medicine: choose target
  const d = getData(p);
  if (cobbleUI(p)) {
    const f = partyForm(d.party, { theme: themeOf(p), header: `Use ${it.name} on...`, activeUid: d.party[b.active[0]]?.uid });
    const t = await choose(p, f.title, '', f.buttons);
    if (t < 0 || t >= d.party.length) return undefined;
    if (!b.canUseItem(0, it.key, t)) { actionbar(p, '§cIt won\'t have any effect.'); return undefined; }
    if (!consumeItem(p, it.key)) return undefined;
    return { kind: 'item', item: it.key, target: t };
  }
  const tb = d.party.map((m) => ({ text: `${displayName(m)} §7Lv.${m.lv}\n§r§8HP ${m.hp}/${maxHp(m)}${m.st ? ' · ' + m.st.toUpperCase() : ''}`, icon: `textures/dbm/p/${m.sp}` }));
  tb.push({ text: '§7Back', icon: 'textures/ui/dbmon/btn_back' });
  const t = await choose(p, `Use ${it.name} on...`, '', tb);
  if (t < 0 || t >= d.party.length) return undefined;
  if (!b.canUseItem(0, it.key, t)) { actionbar(p, '§cIt won\'t have any effect.'); return undefined; }
  if (!consumeItem(p, it.key)) return undefined;
  return { kind: 'item', item: it.key, target: t };
}

async function chooseReplacement(ctx: Ctx, forced: boolean): Promise<number> {
  const { p, b } = ctx;
  const d = getData(p);
  for (let tries = 0; tries < 20; tries++) {
    if (cobbleUI(p)) {
      const f = partyForm(d.party, { theme: themeOf(p), header: forced ? 'Choose your next DBMon!' : 'Switch DBMon', activeUid: d.party[b.active[0]]?.uid, back: forced ? '' : 'Back' });
      const s = await choose(p, f.title, '', f.buttons);
      if (s < 0) { if (!forced) return -1; if (!p.isValid) return -1; await sleep(10); continue; }
      if (s >= d.party.length) { if (!forced) return -1; continue; }
      if (d.party[s].hp <= 0) { actionbar(p, '§cThat DBMon has fainted!'); continue; }
      if (s === b.active[0] && !b.needsSwitch(0)) { actionbar(p, '§7Already in battle!'); if (!forced) return -1; continue; }
      return s;
    }
    const btns = d.party.map((m, i) => ({
      text: `${i === b.active[0] ? '§e' : m.hp > 0 ? '§f' : '§8'}${displayName(m)} §7Lv.${m.lv}\n§r§8HP ${m.hp}/${maxHp(m)}${m.hp <= 0 ? ' · FAINTED' : m.st ? ' · ' + m.st.toUpperCase() : ''}`,
      icon: `textures/dbm/p/${m.sp}`,
    }));
    if (!forced) btns.push({ text: '§7Back', icon: 'textures/ui/dbmon/btn_back' });
    const s = await choose(p, forced ? 'Choose your next DBMon!' : 'Switch DBMon', forced ? 'Your DBMon fainted. Who\'s next?' : '', btns);
    if (s < 0) { if (!forced) return -1; if (!p.isValid) return -1; await sleep(10); continue; }
    if (s >= d.party.length) return -1;
    if (d.party[s].hp <= 0) { actionbar(p, '§cThat DBMon has fainted!'); continue; }
    if (s === b.active[0] && !b.needsSwitch(0)) { actionbar(p, '§7Already in battle!'); if (!forced) return -1; continue; }
    return s;
  }
  return -1;
}

// ------------------------------------------------------------------------------------- events
async function spawnSideEntity(ctx: Ctx, side: 0 | 1, idx: number) {
  const { p, dim } = ctx;
  const m = ctx.b.sides[side].party[idx];
  const old = ctx.ent[side];
  if (isValid(old)) {
    particle(dim, 'dbmon:recall', centerOf(old), sizeVars(sizeOf(old)));
    sound(dim, 'dbmon.sfx.recall', old.location);
    try { old.remove(); } catch { /* */ }
    await sleep(6);
  }
  const at = ctx.pos[side];
  await throwOut(ctx, side, at, m.sp, (side === 0 && m.cap) || 'capsule');
  let e: Entity | undefined;
  if (side === 0) {
    e = sendOut(p, idx, { at, frozen: true });
  } else {
    try {
      e = dim.spawnEntity(`dbmon:${m.sp}`, at, { spawnEvent: 'dbmon:to_frozen' });
      e.addTag('dbmon_inbattle');
      e.addTag('dbmon_trainer_mon');
      setMonOf(e, m);
      if (m.shiny) e.setProperty('dbmon:shiny', true);
      setForm(e, m);
      e.nameTag = nameTagFor(m, false);
      particle(dim, 'dbmon:sendout', add(at, { x: 0, y: meta(m.sp).cy, z: 0 }));
      sound(dim, 'dbmon.sfx.sendout', at);
      play(e, 'sendout');
      system.runTimeout(() => cry(e), 6);
    } catch (err) { errorLog('spawn foe', err); }
  }
  if (e) {
    e.addTag('dbmon_inbattle');
    ctx.ent[side] = e;
    await sleep(2);
    faceEachOther(ctx);
    setPose(e, POSE.battle);
    setTint(e, statusTint(m.st));
  }
}

/** "Go!": the trainer throws the capsule, it spins through the air and bursts open above the spot. */
async function throwOut(ctx: Ctx, side: 0 | 1, at: Vector3, sp: string, cap: string) {
  const { p, dim } = ctx;
  const npc = ctx.o.npc && isValid(ctx.o.npc) ? ctx.o.npc : undefined;
  const thrower: Entity | undefined = side === 0 ? p : npc;
  if (!thrower || !p.isValid) return;
  const burst = add(at, { x: 0, y: 0.8 + meta(sp).cy * 0.6, z: 0 });
  if (side === 0) { try { p.playAnimation('animation.player.attack.rotations'); } catch { /* */ } }
  else npcAnim(npc, 'throw');
  await sleep(3);
  const capE = await throwCapsuleVisual(dim, handOf(thrower, burst), burst, cap, p.location);
  if (isValid(capE)) try { capE.playAnimation('animation.dbmon.capsule.open'); } catch { /* */ }
  particle(dim, 'dbmon:flash', burst, colorVars('#ffffff', 1.2));
  particle(dim, 'dbmon:capture_flash', burst, sizeVars(0.8));
  await sleep(3);
  try { if (isValid(capE)) capE.remove(); } catch { /* */ }
}

function faceEachOther(ctx: Ctx) {
  const [a, f] = ctx.ent;
  try { if (isValid(a)) a.teleport(ctx.pos[0], { facingLocation: ctx.pos[1] }); } catch { /* */ }
  try { if (isValid(f)) f.teleport(isValid(f) && ctx.o.wild && f.id === ctx.o.wild.id ? f.location : ctx.pos[1], { facingLocation: ctx.pos[0] }); } catch { /* */ }
}

function say(ctx: Ctx, text: string) {
  ctx.log.push(text);
  if (ctx.log.length > 6) ctx.log.shift();
  if (cobbleUI(ctx.p)) updateHud(ctx);
  else actionbar(ctx.p, text);
}

async function runEvents(ctx: Ctx, evs: BattleEvent[]) {
  for (const ev of evs) {
    if (!ctx.p.isValid) return;
    const anim = ev.t === 'move' || ev.t === 'capture' || ev.t === 'send' || ev.t === 'switch' || ev.t === 'faint';
    if (anim) ctx.moving++;
    try { await runEvent(ctx, ev); } catch (e) { errorLog('event ' + ev.t, e); }
    finally { if (anim) system.runTimeout(() => { ctx.moving = Math.max(0, ctx.moving - 1); }, 6); }
  }
  updateHud(ctx);
}

async function runEvent(ctx: Ctx, ev: BattleEvent) {
  const { p, dim, b } = ctx;
  switch (ev.t) {
    case 'msg':
      say(ctx, '§f' + ev.text);
      await sleep(14);
      break;
    case 'send':
      if (ev.side === 1 && ctx.o.wild) { ctx.ent[1] = ctx.o.wild; break; }
      await spawnSideEntity(ctx, ev.side, ev.idx);
      updateHud(ctx);
      await sleep(14);
      break;
    case 'switch':
      await spawnSideEntity(ctx, ev.side, ev.to);
      updateHud(ctx);
      await sleep(10);
      break;
    case 'move': {
      const user = ctx.ent[ev.side], target = ctx.ent[ev.side === 0 ? 1 : 0];
      if (getData(p).cam) battleCamera(ctx, ev.side === 0 ? 1 : 0);
      if (isValid(user)) {
        const mv = MOVE_BY_KEY[ev.move];
        const cam = getData(p).cam;
        if (mv?.cine && hasCine(mv.cine) && isValid(target)) {
          await playCine(mv.cine, dim, user, target, ev.type, ev.name, { player: p, cam, power: mv.power });
        } else {
          // every move gets a title callout: the move in its type colour, who used it, and its power
          const who = displayName(b.activeMon(ev.side));
          const big = !!mv && ev.cat !== 'status' && mv.power >= 90;
          hudBanner(p, `${typeCode(ev.type)}§l${ev.name}\n${ev.side === 0 ? '§b' : '§c'}${who}§f - ${typeName(ev.type)}${ev.cat === 'status' ? ' status move' : mv?.power ? ` - Power ${mv.power}` : ''}${big ? ' §6★' : ''}`, big ? 26 : 20);
          if (!mv?.contact) play(user, ev.cat === 'status' ? 'roar' : 'special');
          if (ev.cat === 'status') cry(user, 1.1);
          if (isValid(target)) await moveFx(dim, user, ev.cat === 'status' && ['buff', 'aura', 'heal', 'shield'].includes(ev.fx) ? user : target, ev.fx, ev.type, ev.cat, { player: p, cam, power: mv?.power });
          else await sleep(8);
        }
        if (cam) system.runTimeout(() => { if (!ctx.over) battleCamera(ctx, -1); }, 12);
      }
      break;
    }
    case 'damage': {
      const e = ctx.ent[ev.side];
      updateHud(ctx);
      if (isValid(e)) {
        play(e, 'hurt');
        const st = b.activeMon(ev.side).st;
        void hurtFlash(e, statusTint(st));
        const col = ev.eff >= 2 ? '§6' : ev.eff < 1 ? '§7' : '§c';
        floatText(dim, topOf(e), `${col}§l-${ev.amount}${ev.crit ? ' §e✦' : ''}`);
        if (ev.src === 'move') {
          sound(dim, ev.eff >= 2 ? 'dbmon.sfx.hit_super' : ev.eff < 1 ? 'dbmon.sfx.hit_weak' : 'dbmon.sfx.hit', e.location);
          if (ev.crit) floatText(dim, add(topOf(e), { x: 0, y: 0.35, z: 0 }), '§e§lCritical hit!');
          if (ev.eff >= 2) floatText(dim, add(topOf(e), { x: 0, y: 0.6, z: 0 }), '§6§lSuper effective!');
          else if (ev.eff > 0 && ev.eff < 1) floatText(dim, add(topOf(e), { x: 0, y: 0.6, z: 0 }), '§7Not very effective...');
          // big cinematic callouts for the hits that matter
          if (ev.crit) {
            hudBanner(p, `§c§lCRITICAL HIT!\n${ev.eff >= 2 ? '§6Super effective! §f' : '§f'}-${ev.amount} HP - a devastating strike!`, 26);
            try { p.runCommand('camerashake add @s 0.35 0.35 positional'); } catch { /* */ }
          } else if (ev.eff >= 2) {
            hudBanner(p, `§6§lSUPER EFFECTIVE!\n§f-${ev.amount} HP - it hit a weak spot!`, 24);
            try { p.runCommand('camerashake add @s 0.22 0.3 positional'); } catch { /* */ }
          } else if (ev.eff > 0 && ev.eff < 1) hudBanner(p, '§7§lNot very effective...\n§7It shrugged off most of the hit.', 18);
        } else {
          particle(dim, ev.src === 'brn' ? 'dbmon:status_brn' : ev.src === 'psn' || ev.src === 'tox' ? 'dbmon:status_psn' : 'dbmon:hit', centerOf(e), sizeVars(sizeOf(e)));
        }
      }
      const punch = getData(p).cam && ev.src === 'move' && (ev.crit || ev.eff >= 2) && isValid(e);
      if (punch) punchShot(ctx, e, ctx.ent[ev.side === 0 ? 1 : 0], !!ev.crit);
      await sleep(16);
      if (punch && !ctx.over) battleCamera(ctx, -1);
      break;
    }
    case 'miss': case 'immune': {
      const e = ctx.ent[ev.side];
      if (isValid(e)) floatText(dim, topOf(e), ev.t === 'miss' ? '§7Miss!' : '§8No effect');
      sound(dim, 'dbmon.sfx.miss', p.location);
      await sleep(10);
      break;
    }
    case 'heal': {
      const e = ctx.ent[ev.side];
      updateHud(ctx);
      if (isValid(e)) { particle(dim, 'dbmon:heal', e.location, sizeVars(sizeOf(e))); floatText(dim, topOf(e), `§a§l+${ev.amount}`); setTint(e, TINT.heal); system.runTimeout(() => setTint(e, statusTint(b.activeMon(ev.side).st)), 10); }
      sound(dim, 'dbmon.sfx.heal', p.location);
      await sleep(12);
      break;
    }
    case 'status': {
      const e = ctx.ent[ev.side];
      if (isValid(e)) {
        setTint(e, statusTint(ev.st));
        const pid = ev.st === 'brn' ? 'status_brn' : ev.st === 'par' ? 'status_par' : ev.st === 'frz' ? 'status_frz' : ev.st === 'slp' ? 'status_slp' : 'status_psn';
        particle(dim, `dbmon:${pid}`, centerOf(e), sizeVars(sizeOf(e)));
        sound(dim, `dbmon.sfx.status_${{ brn: 'burn', psn: 'poison', tox: 'poison', par: 'paralyze', frz: 'freeze', slp: 'sleep' }[ev.st as string] ?? 'poison'}`, e.location);
        if (ev.st === 'slp') setPose(e, POSE.sleep);
      }
      updateHud(ctx);
      await sleep(12);
      break;
    }
    case 'cure': {
      const e = ctx.ent[ev.side];
      if (isValid(e)) { setTint(e, TINT.none); setPose(e, POSE.battle); particle(dim, 'dbmon:heal', e.location, sizeVars(sizeOf(e))); }
      updateHud(ctx);
      await sleep(8);
      break;
    }
    case 'stat': {
      const e = ctx.ent[ev.side];
      if (isValid(e) && ev.delta !== 0) {
        particle(dim, ev.delta > 0 ? 'dbmon:stat_up' : 'dbmon:stat_down', e.location, colorVars(ev.delta > 0 ? '#ff9a40' : '#5a8aff', sizeOf(e)));
        sound(dim, ev.delta > 0 ? 'dbmon.sfx.stat_up' : 'dbmon.sfx.stat_down', e.location);
        if (ev.delta > 0) play(e, 'roar');
      }
      await sleep(10);
      break;
    }
    case 'confused': {
      const e = ctx.ent[ev.side];
      if (isValid(e)) particle(dim, 'dbmon:status_cnf', topOf(e));
      await sleep(8);
      break;
    }
    case 'protect': {
      const e = ctx.ent[ev.side];
      if (isValid(e)) particle(dim, 'dbmon:shield', centerOf(e), colorVars('#8ae8ff', sizeOf(e) + 0.3));
      await sleep(8);
      break;
    }
    case 'flinch': await sleep(6); break;
    case 'ability': {
      const e = ctx.ent[ev.side];
      if (isValid(e)) { floatText(dim, add(topOf(e), { x: 0, y: 0.3, z: 0 }), `§d[${ev.name}]`); particle(dim, 'dbmon:spark', centerOf(e), colorVars('#e8a0ff', 1)); }
      await sleep(10);
      break;
    }
    case 'faint': {
      const e = ctx.ent[ev.side];
      const final = ev.side === 1 && b.over && b.winner === 0 && b.sides[1].party.every((m) => m.hp <= 0);
      if (isValid(e)) {
        setPose(e, POSE.faint);
        cry(e, 0.7);
        sound(dim, 'dbmon.sfx.faint', e.location);
        particle(dim, 'dbmon:faint', e.location, sizeVars(sizeOf(e)));
      }
      updateHud(ctx);
      if (!final) {
        const fm = b.sides[ev.side].party[ev.idx];
        if (fm) hudBanner(p, ev.side === 0 ? `§8§l${displayName(fm)} fainted!\n§7Hang in there - choose your next DBMon.` : `§c§l${displayName(fm)} is down!\n§fKeep up the pressure!`, 26);
      }
      if (final && isValid(e) && getData(p).cam) {
        hudBanner(p, '§c§lK.O.!\n§fA decisive blow!', 40);
        particle(dim, 'dbmon:shockwave', add(e.location, { x: 0, y: 0.1, z: 0 }), sizeVars(sizeOf(e) + 1.2));
        await finisherOrbit(ctx, e);
      } else await sleep(24);
      if (ev.side === 1) await awardXp(ctx, ev.idx);
      break;
    }
    case 'item': {
      if (ev.side === 1 && ctx.o.npc && isValid(ctx.o.npc)) try { ctx.o.npc.playAnimation('animation.dbmon.npc.throw'); } catch { /* */ }
      const e = ctx.ent[ev.side];
      sound(dim, 'dbmon.sfx.heal', p.location);
      if (isValid(e)) particle(dim, 'dbmon:heal', e.location, sizeVars(sizeOf(e)));
      updateHud(ctx);
      await sleep(12);
      break;
    }
    case 'mega':
      await megaSequence(ctx, ev);
      break;
    case 'capture':
      await captureSequence(ctx, ev.shakes, ev.success);
      break;
    case 'run':
      if (ev.success) sound(dim, 'dbmon.sfx.recall', p.location);
      await sleep(8);
      break;
    case 'end':
      ctx.over = true;
      break;
  }
}

// ------------------------------------------------------------------------------------- mega
/** Mega Evolution / Shadow Surge cutscene: ring glint, energy link, cocoon, form swap, burst. */
async function megaSequence(ctx: Ctx, ev: Extract<BEv, { t: 'mega' }>) {
  const { p, dim } = ctx;
  const e = ctx.ent[ev.side];
  const m = ctx.b.sides[ev.side].party[ev.idx];
  if (!isValid(e) || !m) return;
  const shadow = ev.form === 'shadow';
  const trainerLoc = ev.side === 0 ? p.location : (ctx.o.npc && isValid(ctx.o.npc) ? ctx.o.npc.location : undefined);
  const c = centerOf(e), sz = sizeOf(e);
  const cam = getData(p).cam;
  const shake = (i: number, t: number) => { try { p.runCommand(`camerashake add @s ${i} ${t} positional`); } catch { /* */ } };
  // 1. the ring reacts
  if (trainerLoc) {
    const hand = add(trainerLoc, { x: 0, y: 1.2, z: 0 });
    if (cam) try { p.camera.setCamera('minecraft:free', { location: add(hand, mul(norm(sub(c, hand)), -2.2)), facingLocation: hand, easeOptions: { easeTime: 0.6, easeType: EasingType.InOutSine } }); } catch { /* */ }
    if (ev.side === 1 && ctx.o.npc) try { ctx.o.npc.playAnimation('animation.dbmon.npc.throw'); } catch { /* */ }
    psound(p, shadow ? 'dbmon.sfx.shadow_surge' : 'dbmon.sfx.mega_arm');
    for (let i = 0; i < 4; i++) { particle(dim, 'dbmon:mega_ring_glint', hand); await sleep(4); }
    // 2. energy link from the trainer to the mon
    for (let i = 0; i <= 14; i++) {
      particle(dim, 'dbmon:mega_link', lerp3(hand, c, i / 14));
      if (i % 2 === 0) await sleep(1);
    }
  }
  // 3. cocoon
  if (cam) {
    const dir = norm(sub(ctx.pos[ev.side === 0 ? 1 : 0], ctx.pos[ev.side]));
    const eye = add(add(c, mul(dir, 2.4 + sz * 1.6)), { x: 0, y: 0.6 + sz * 0.3, z: 0 });
    try { p.camera.setCamera('minecraft:free', { location: eye, facingLocation: c, easeOptions: { easeTime: 0.7, easeType: EasingType.InOutSine } }); } catch { /* */ }
  }
  play(e, 'special');
  psound(p, shadow ? 'dbmon.sfx.shadow_surge' : 'dbmon.sfx.mega_charge');
  setTint(e, shadow ? TINT.shadow : TINT.flash);
  particle(dim, 'dbmon:mega_sigil', add(e.location, { x: 0, y: 0.05, z: 0 }), sizeVars(sz + 0.6));
  shake(0.15, 1.6);
  for (let i = 0; i < 8; i++) {
    particle(dim, shadow ? 'dbmon:shadow_cocoon' : 'dbmon:mega_cocoon', c, sizeVars(sz + 0.8 - i * 0.07));
    if (i % 3 === 0) particle(dim, 'dbmon:evolve_swirl', e.location, sizeVars(sz * 0.6 + 0.3));
    await sleep(4);
  }
  // 4. transform
  setMonOf(e, m);
  setForm(e, m);
  e.nameTag = nameTagFor(m, ev.side === 0);
  try { p.camera.fade({ fadeColor: shadow ? { red: 0.15, green: 0, blue: 0.1 } : { red: 1, green: 1, blue: 1 }, fadeTime: { fadeInTime: 0.08, holdTime: 0.12, fadeOutTime: 0.5 } }); } catch { /* */ }
  await sleep(3);
  setTint(e, TINT.none);
  particle(dim, shadow ? 'dbmon:shadow_burst' : 'dbmon:mega_burst', c, sizeVars(sz + 0.5));
  if (!shadow) particle(dim, 'dbmon:mega_shards', c, sizeVars(sz * 0.7 + 0.3));
  particle(dim, 'dbmon:mega_beam', e.location, sizeVars(sz + 0.4));
  particle(dim, 'dbmon:mega_sigil', add(e.location, { x: 0, y: 0.05, z: 0 }), sizeVars(sz + 1.2));
  psound(p, shadow ? 'dbmon.sfx.shadow_burst' : 'dbmon.sfx.mega_burst');
  shake(0.5, 0.6);
  play(e, 'roar');
  cry(e, shadow ? 0.8 : 1.05);
  hudBanner(p, shadow ? `§4§l${ev.name}\n§5Shadow Surge!` : `§d§l${ev.name}\n§eMega Evolution!`, 40);
  updateHud(ctx);
  await sleep(36);
  if (cam) battleCamera(ctx, -1);
}

// ------------------------------------------------------------------------------------- capture
export async function throwCapsuleVisual(dim: Dimension, from: Vector3, to: Vector3, capKey: string, face?: Vector3): Promise<Entity | undefined> {
  let e: Entity | undefined;
  try {
    e = dim.spawnEntity('dbmon:capsule_display', from);
    e.setProperty('dbmon:cap', Math.max(0, CAPSULE_ORDER_KEYS.indexOf(capKey)));
    e.playAnimation('animation.dbmon.capsule.spin');
  } catch { return e; }
  sound(dim, 'dbmon.sfx.capsule_throw', from);
  const steps = 12;
  const h = 1.1 + dist(from, to) * 0.12;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const pt = add(lerp3(from, to, t), { x: 0, y: Math.sin(t * Math.PI) * h, z: 0 });
    try { if (isValid(e)) e.teleport(pt, face ? { facingLocation: { x: face.x, y: pt.y, z: face.z } } : undefined); } catch { /* */ }
    if (i % 3 === 0) particle(dim, 'dbmon:orb', pt, colorVars('#ffffff', 0.18));
    await sleep(1);
  }
  return e;
}

/** Camera helper for the capture and send-out shots. */
function camShot(p: Player, loc: Vector3, look: Vector3, ease: number, type: EasingType = EasingType.InOutSine) {
  try { p.camera.setCamera('minecraft:free', { location: loc, facingLocation: look, easeOptions: { easeTime: ease, easeType: type } }); } catch { /* */ }
}
/** The trainer's throwing hand: right side, shoulder height, a little ahead. */
function handOf(from: Entity, toward: Vector3): Vector3 {
  const f = norm({ x: toward.x - from.location.x, y: 0, z: toward.z - from.location.z });
  const right = { x: f.z, y: 0, z: -f.x };
  return add(from.location, add(add(mul(right, 0.4), mul(f, 0.4)), { x: 0, y: 1.5, z: 0 }));
}

async function captureSequence(ctx: Ctx, shakes: number, success: boolean) {
  const { p, dim } = ctx;
  const target = ctx.ent[1];
  if (!isValid(target)) return;
  const cam = getData(p).cam;
  const cap = ctx.usedCapsule ?? 'capsule';
  const sz = sizeOf(target);
  // the wild DBMon turns to face the trainer
  try { target.teleport(target.location, { facingLocation: p.location }); } catch { /* */ }
  const hit = add(centerOf(target), { x: 0, y: 0.2, z: 0 });
  const f = norm({ x: hit.x - p.location.x, y: 0, z: hit.z - p.location.z });
  const right = { x: f.z, y: 0, z: -f.x };
  // 1. over the shoulder: wind up and throw
  if (cam) camShot(p, add(add(p.location, mul(f, -2.2)), add(mul(right, 1.1), { x: 0, y: 2.2, z: 0 })), hit, 0.35);
  await sleep(6);
  try { p.playAnimation('animation.player.attack.rotations'); } catch { /* */ }
  const hand = handOf(p, hit);
  // 2. a side tracking shot follows the spinning capsule along its arc
  if (cam) { const mid = lerp3(hand, hit, 0.55); camShot(p, add(add(mid, mul(right, -3.4 - sz)), { x: 0, y: 1.2, z: 0 }), add(mid, mul(f, 0.8)), 0.45, EasingType.OutCubic); }
  const capE = await throwCapsuleVisual(dim, hand, hit, cap, p.location);
  // 3. impact: the capsule pops open and the DBMon turns to light (close on the target)
  particle(dim, 'dbmon:flash', hit, colorVars('#ffffff', 0.6 + sz * 0.4));
  if (cam) camShot(p, add(add(hit, mul(f, -2 - sz * 1.4)), add(mul(right, 1.4 + sz * 0.6), { x: 0, y: 0.4, z: 0 })), hit, 0.25, EasingType.OutCubic);
  const pop = await absorbIntoCapsule(target, capE, hit);
  const ground = await dropCapsule(target, capE, pop, p.location);
  // 4. low close-up of the capsule's front while it rocks
  const rest = add(ground, { x: 0, y: 0.35, z: 0 });
  if (cam) camShot(p, add(add(ground, mul(f, -1.9)), add(mul(right, 0.5), { x: 0, y: 0.75, z: 0 })), rest, 0.5);
  await sleep(12);
  for (let i = 0; i < Math.min(3, shakes); i++) {
    if (isValid(capE)) try { capE.playAnimation('animation.dbmon.capsule.shake'); } catch { /* */ }
    sound(dim, 'dbmon.sfx.capsule_shake', ground);
    particle(dim, 'dbmon:orb', add(rest, { x: 0, y: 0.25, z: 0 }), colorVars(i === 2 ? '#ffd84a' : '#ffffff', 0.25));
    if (cam) try { p.runCommand('camerashake add @s 0.06 0.25 positional'); } catch { /* */ }
    await sleep(22);
  }
  if (success) {
    // click! stars burst and the camera pulls back
    if (isValid(capE)) try { capE.playAnimation('animation.dbmon.capsule.success'); } catch { /* */ }
    particle(dim, 'dbmon:capture_success', add(ground, { x: 0, y: 0.4, z: 0 }));
    particle(dim, 'dbmon:shiny_sparkle', add(ground, { x: 0, y: 0.5, z: 0 }));
    particle(dim, 'dbmon:ring', add(ground, { x: 0, y: 0.05, z: 0 }), ringVars('#ffd84a', 1.2));
    sound(dim, 'dbmon.sfx.capture_success', ground);
    if (cam) camShot(p, add(add(ground, mul(f, -3.2)), add(mul(right, 1.2), { x: 0, y: 1.6, z: 0 })), rest, 0.8);
    await sleep(28);
    try { if (isValid(capE)) capE.remove(); } catch { /* */ }
    try { if (isValid(target)) target.remove(); } catch { /* */ }
    ctx.ent[1] = undefined;
    await onCaught(ctx, cap);
  } else {
    if (isValid(capE)) try { capE.playAnimation('animation.dbmon.capsule.burst'); } catch { /* */ }
    sound(dim, 'dbmon.sfx.capture_fail', ground);
    if (cam) battleCamera(ctx, 1);
    breakOut(target, ground, statusTint(ctx.b.activeMon(1).st));
    try { if (isValid(target)) target.teleport(target.location, { facingLocation: ctx.pos[0] }); } catch { /* */ }
    say(ctx, ['§cOh no! It broke free!', '§cAww! It appeared to be caught!', '§cAargh! Almost had it!'][Math.min(2, shakes)]);
    await sleep(10);
    try { if (isValid(capE)) capE.remove(); } catch { /* */ }
  }
}

/** Shared by battle capture and out-of-battle capture. */
export async function addCaughtMon(p: Player, m: MonData, cap: string) {
  const d = getData(p);
  m.cap = cap;
  m.ot = p.name;
  if (cap === 'heal_capsule') healFull(m);
  if (cap === 'lux_capsule') m.fr = Math.min(255, m.fr + 50);
  remember(m, metCode('c'));
  markCaught(p, SPECIES_BY_KEY[m.sp]?.id ?? 0);
  const sp = SPECIES_BY_KEY[m.sp];
  msg(p, `§a§lGotcha!§r §f${sp?.name} was caught!${m.shiny ? ' §e★ Shiny!' : ''}`);
  if (d.party.length < 6) { d.party.push(m); msg(p, `§7${sp?.name} joined your party.`); }
  else { const box = depositToPC(p, m); msg(p, box >= 0 ? `§7Your party is full - ${sp?.name} was sent to PC Box ${box + 1}.` : '§cYour PC is full! It was released...'); }
  markDirty(p);
  saveData(p);
}

async function onCaught(ctx: Ctx, cap: string) {
  const m = ctx.b.captured ?? ctx.b.activeMon(1);
  await addCaughtMon(ctx.p, m, cap);
}

// ------------------------------------------------------------------------------------- xp
async function awardXp(ctx: Ctx, foeIdx: number) {
  const { p, b, dim } = ctx;
  const d = getData(p);
  const awards = b.xpAwards(foeIdx);
  const foe = b.sides[1].party[foeIdx];
  for (const { idx, xp } of awards) {
    const m = d.party[idx];
    if (!m) continue;
    addEvs(m, foe.sp);
    const r = gainXp(m, xp);
    say(ctx, `§b${displayName(m)}§f gained §e${xp}§f XP!`);
    updateHud(ctx);
    await sleep(14);
    for (const lv of r.levelsGained) {
      say(ctx, `§b${displayName(m)}§f grew to §eLv. ${lv}§f!`);
      hudBanner(p, `§a§lLEVEL UP!\n§b${displayName(m)}§f reached §eLv. ${lv}§f!`, 30);
      const e = idx === b.active[0] ? ctx.ent[0] : undefined;
      if (isValid(e)) { particle(dim, 'dbmon:levelup', e.location, sizeVars(sizeOf(e))); play(e, 'happy'); }
      psound(p, 'dbmon.sfx.level_up');
      updateHud(ctx);
      await sleep(22);
    }
    for (const k of r.newMoves) {
      if (r.learned.includes(k)) { say(ctx, `§b${displayName(m)}§f learned §a${MOVE_BY_KEY[k]?.name}§f!`); await sleep(16); continue; }
      await promptLearn(p, m, k);
    }
    if (r.evolveTo) ctx.pendingEvo.set(m.uid, r.evolveTo);
  }
  markDirty(p);
}

export async function promptLearn(p: Player, m: MonData, k: string) {
  const mv = MOVE_BY_KEY[k];
  if (!mv) return;
  const btns = m.mv.map((x) => ({ text: `Forget ${MOVE_BY_KEY[x.k]?.name}\n§8${MOVE_BY_KEY[x.k]?.type.toUpperCase()} · Pow ${MOVE_BY_KEY[x.k]?.power || '-'}`, icon: `textures/ui/dbmon/types/${MOVE_BY_KEY[x.k]?.type}` }));
  btns.push({ text: `§cDon't learn ${mv.name}`, icon: 'textures/ui/dbmon/btn_back' });
  const s = await choose(p, `${displayName(m)} wants to learn ${mv.name}!`, `${typeLabel(mv.type)} §f${mv.name} §7(${mv.cat}, Pow ${mv.power || '-'}, Acc ${mv.acc || '∞'})\n§r${mv.desc}\n\nBut it already knows 4 moves. Forget one?`, btns);
  if (s >= 0 && s < m.mv.length) {
    const old = MOVE_BY_KEY[m.mv[s].k]?.name;
    learnMove(m, k, s);
    msg(p, `§b${displayName(m)}§f forgot ${old} and learned §a${mv.name}§f!`);
  } else msg(p, `§7${displayName(m)} did not learn ${mv.name}.`);
  markDirty(p);
}

// ------------------------------------------------------------------------------------- evolution
export async function evolveSequence(p: Player, m: MonData, to: string, askFirst = true): Promise<boolean> {
  const fromSp = SPECIES_BY_KEY[m.sp], toSp = SPECIES_BY_KEY[to];
  if (!fromSp || !toSp) return false;
  if (askFirst && !(await confirm(p, 'Evolution!', `What? §b${displayName(m)}§r is evolving!\n\n${speciesGlyph(fromSp.id)} §f${fromSp.name}  §7→  §e???`, 'Let it evolve', 'Stop'))) {
    msg(p, `§7${displayName(m)} stopped evolving.`);
    return false;
  }
  const d = getData(p);
  const idx = d.party.findIndex((x) => x.uid === m.uid);
  const dim = p.dimension;
  let e = sentOut(p);
  if (!e || d.out !== m.uid) { if (idx >= 0) e = sendOut(p, idx, { frozen: true }); await sleep(20); }
  if (!isValid(e)) { evolve(m, to); remember(m, `e:${world.getDay()}:${fromSp.key}`); markDirty(p); return true; }
  try { e.triggerEvent('dbmon:to_frozen'); } catch { /* */ }
  psound(p, 'dbmon.sfx.evolve_start');
  const sz = sizeOf(e);
  const at = e.location;
  for (let i = 0; i < 12; i++) {
    particle(dim, 'dbmon:evolve_swirl', at, sizeVars(sz + 0.3));
    play(e, 'evolve');
    setTint(e, i % 2 ? TINT.flash : TINT.none);
    await sleep(i < 6 ? 8 : 5);
  }
  setTint(e, TINT.flash);
  await sleep(6);
  const nickname = m.nick;
  const res = evolve(m, to);
  m.nick = nickname;
  remember(m, `e:${world.getDay()}:${fromSp.key}`);
  try { e.remove(); } catch { /* */ }
  const e2 = sendOut(p, idx, { at });
  particle(dim, 'dbmon:evolve_burst', add(at, { x: 0, y: meta(to).cy, z: 0 }), sizeVars(Math.max(0.6, meta(to).w)));
  psound(p, 'dbmon.sfx.evolve_done');
  if (isValid(e2)) { play(e2, 'roar'); cry(e2); }
  msg(p, `§a§lCongratulations!§r §fYour ${fromSp.name} evolved into §e§l${toSp.name}§r§f!`);
  markCaught(p, toSp.id);
  for (const k of res.newMoves) {
    if (res.learned.includes(k)) msg(p, `§b${displayName(m)}§f learned §a${MOVE_BY_KEY[k]?.name}§f!`);
    else await promptLearn(p, m, k);
  }
  markDirty(p);
  saveData(p);
  hudRefresh(p);
  return true;
}

// ------------------------------------------------------------------------------------- end
async function finish(ctx: Ctx) {
  finishing.add(ctx.p.id);
  try { await wrapUp(ctx); } finally { finishing.delete(ctx.p.id); }
}
async function wrapUp(ctx: Ctx) {
  const { p, b, o, dim } = ctx;
  active.delete(p.id);
  const won = b.winner === 0;
  const lost = b.winner === 1;
  const d = getData(p);
  try { p.camera.clear(); } catch { /* */ }
  try { p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, true); } catch { /* */ }
  battleHudMode(p, false);
  setBattleView(p, undefined);
  try { p.stopMusic(); } catch { /* */ }

  // foe entities
  const foeE = ctx.ent[1];
  if (o.wild) {
    const w = o.wild;
    if (isValid(w)) {
      if (b.endReason === 'capture' || lost === false && b.sides[1].party[0].hp <= 0) {
        if (b.sides[1].party[0].hp <= 0) { particle(dim, 'dbmon:faint', w.location, sizeVars(sizeOf(w))); await sleep(10); }
        try { w.remove(); } catch { /* */ }
      } else {
        // wild one survives: back to the wild with its current HP
        w.removeTag('dbmon_inbattle');
        setMonOf(w, b.sides[1].party[0]);
        setPose(w, POSE.normal);
        setTint(w, TINT.none);
        try { w.triggerEvent('dbmon:to_wild'); } catch { /* */ }
      }
    }
  } else if (isValid(foeE)) {
    particle(dim, 'dbmon:recall', centerOf(foeE), sizeVars(sizeOf(foeE)));
    try { foeE.remove(); } catch { /* */ }
  }
  // own battle entity -> normal companion
  const mine = ctx.ent[0];
  if (isValid(mine)) {
    mine.removeTag('dbmon_inbattle');
    setTint(mine, TINT.none);
    if (b.activeMon(0).hp > 0) { setPose(mine, POSE.normal); try { mine.triggerEvent('dbmon:to_owned'); } catch { /* */ } }
    else recall(p, false);
  }
  for (const m of d.party) if (m.hp <= 0) m.st = '';
  // Mega / Shadow forms end with the battle
  for (const m of d.party) {
    if (!m.fm) continue;
    const r = maxHp(m) > 0 ? m.hp / maxHp(m) : 0;
    m.fm = 0;
    if (m.hp > 0) m.hp = Math.max(1, Math.min(maxHp(m), Math.round(r * maxHp(m))));
    if (isValid(mine) && monOf(mine)?.uid === m.uid) {
      setMonOf(mine, m);
      setForm(mine, m);
      mine.nameTag = nameTagFor(m, true);
      particle(dim, 'dbmon:sendout', centerOf(mine));
    }
  }

  if (!p.isValid) return;
  // bond: everyone who fought gains friendship on a win or catch; legends are remembered either way
  try {
    const fought = new Set<number>();
    for (const s of b.participants) for (const i of s) fought.add(i);
    const mons = [...fought].map((i) => b.sides[0].party[i]).filter((m): m is MonData => !!m);
    const foeSp = SPECIES_BY_KEY[b.sides[1].party[0]?.sp ?? ''];
    const legend = o.wild && foeSp && (foeSp.rarity === 'legendary' || foeSp.rarity === 'mythic') ? foeSp.key : undefined;
    if (won || b.endReason === 'capture') bondAfterBattle(p, mons, !!o.trainer, legend);
    else if (legend) for (const m of mons) remember(m, `l:${legend}`);
  } catch (e) { errorLog('bond', e); }
  if (b.endReason === 'capture') hudBanner(p, `§e§lGOTCHA!\n§f${displayName(b.captured ?? b.sides[1].party[0])} was caught!`, 50);
  else if (won) hudBanner(p, o.trainer ? `§6§lVICTORY!\n§fYou defeated ${trainerLabel(o.trainer)}!` : '§6§lVICTORY!\n§fThe wild DBMon was defeated!', 46);
  else if (lost) hudBanner(p, '§8§lDEFEAT...\n§7Your team needs rest. Heal up and try again!', 50);
  if (won && o.trainer) {
    psound(p, 'dbmon.sfx.badge');
    try { p.playMusic('dbmon.music.victory', { loop: false, fade: 0.3, volume: 0.6 }); } catch { /* */ }
    d.coins += o.trainer.reward;
    msg(p, `§a§lYou defeated ${trainerLabel(o.trainer)}!§r\n§f"${o.trainer.lose}"\n§7You received §e${o.trainer.reward} coins§7.`);
    particle(dim, 'dbmon:coins', add(p.location, { x: 0, y: 1.6, z: 0 }));
    if (o.npc && isValid(o.npc)) try { o.npc.playAnimation('animation.dbmon.npc.defeat'); } catch { /* */ }
    if (o.onWin) await o.onWin(p);
  } else if (won && o.wild) {
    // wild battle won (fainted) - nothing extra
  } else if (lost) {
    const lose = Math.floor(d.coins * 0.1);
    d.coins -= lose;
    msg(p, `§c§lYou are out of usable DBMon!§r §7You dropped ${lose} coins in a panic and rushed back to safety...`);
    if (o.npc && isValid(o.npc)) try { o.npc.playAnimation(Math.random() < 0.5 ? 'animation.dbmon.npc.victory' : 'animation.dbmon.npc.laugh'); } catch { /* */ }
    if (o.onLose) await o.onLose(p);
    if (!o.noLoseTeleport) {
      try { p.camera.fade({ fadeColor: { red: 0, green: 0, blue: 0 }, fadeTime: { fadeInTime: 0.5, holdTime: 1, fadeOutTime: 0.8 } }); } catch { /* */ }
      await sleep(12);
      // back to the last DBMon Center; a trainer who never healed goes to the ground in front of the lab
      const home = d.lastHeal ? undefined : safeHome();
      // lastHeal is where the trainer stood (feet), safeHome the top block in front of the lab
      const to = d.lastHeal ? { x: d.lastHeal.x, y: d.lastHeal.y + 0.1, z: d.lastHeal.z } : { x: home!.x + 0.5, y: home!.y + 1, z: home!.z + 0.5 };
      try { p.teleport(to, { dimension: world.getDimension('overworld') }); } catch { /* */ }
      // a short grace period, then make sure the trainer is not stuck inside blocks once the area has loaded
      try { p.addEffect('resistance', 20 * 8, { amplifier: 4, showParticles: false }); } catch { /* */ }
      if (home?.high) try { p.addEffect('slow_falling', 20 * 30, { showParticles: false }); p.addEffect('resistance', 20 * 30, { amplifier: 4, showParticles: false }); } catch { /* */ }
      unstick(p, 20);
      for (const m of d.party) healFull(m);
      msg(p, '§dYour DBMon were fully healed.');
    }
  } else if (b.endReason === 'run') {
    actionbar(p, '§7Got away safely!');
  }
  markDirty(p);
  saveData(p);
  hudRefresh(p);
  // evolutions after battle
  for (const [uidv, to] of ctx.pendingEvo) {
    const m = d.party.find((x) => x.uid === uidv);
    if (m && SPECIES_BY_KEY[m.sp]?.evolves.some((e) => e.to === to)) await evolveSequence(p, m, to);
  }
  if (o.onEnd) {
    try { await o.onEnd(p, b.endReason === 'capture' ? 'capture' : won ? 'win' : lost ? 'lose' : 'run'); } catch (e) { errorLog('battle.onEnd', e); }
  }
}

/** Abort every battle (e.g. world shutdown / script reload safety). */
export function abortBattle(p: Player) {
  const c = active.get(p.id);
  if (c) { c.over = true; c.b.over = true; }
}
export { ringVars, dist };
