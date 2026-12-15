// Partner bond: features fans keep asking for.
//  - Bond grows as you walk, battle and talk together; a close partner (friendship >= BOND_FR) may hang on
//    at 1 HP, shake off status and land more critical hits (battle engine `bond` option).
//  - Partner Talk: your partner reacts to the place, time, its health and your shared memories, and once
//    a day it may hand you something it found.
//  - Memories: each DBMon remembers the day you met, evolutions, badges and legends you faced together.
//  - Photo Mode: cinematic camera presets around your partner with the HUD hidden.
//  - Idle life: stand still and your partner sits down beside you, or dozes off at night.
import { Player, Entity, world, HudVisibility, InputPermissionCategory, EasingType } from '@minecraft/server';
import type { MonData } from '../core/types';
import { SPECIES_BY_KEY, ITEM_BY_KEY } from '../core/data';
import { displayName, maxHp } from '../core/mon';
import { BOND_FR } from '../battle/engine';
import { getData, markDirty, saveData } from './store';
import { sentOut, sendOut, setPose, play, cry, POSE } from './mons';
import { say } from './dialog';
import { choose, info } from './forms';
import { giveItem } from './inventory';
import { inBattle } from './battle';
import { centerOf, sizeOf } from './fx';
import { particle, psound, actionbar, msg, isValid, sleep, sizeVars, colorVars, errorLog, typeName } from './util';
import { GYMS } from './trainers';

const SCENE_TAG = 'dbm_scene';
const day = () => { try { return world.getDay(); } catch { return 0; } };

// ------------------------------------------------------------------------------------- memories
const MAX_MEM = 8;
/** Records a memory code on a mon (kept short: saved with every party/PC mon). */
export function remember(m: MonData, code: string) {
  const mem = (m.mem ??= []);
  const kind = code.split(':')[0];
  if (mem.includes(code)) return;
  // one "met" memory and one "champion" memory per mon
  if ((kind === 'm' || kind === 'h') && mem.some((c) => c.startsWith(kind + ':'))) return;
  mem.push(code);
  while (mem.length > MAX_MEM) {
    const i = mem.findIndex((c) => !c.startsWith('m:'));
    mem.splice(i < 0 ? 0 : i, 1);
  }
}
export const metCode = (how: 'c' | 's' | 'g') => `m:${day()}:${how}`;

function memoryText(m: MonData, code: string): string {
  const n = displayName(m);
  const [k, a, b] = code.split(':');
  const sp = (key?: string) => (key && SPECIES_BY_KEY[key]?.name) || 'a legend';
  switch (k) {
    case 'm': return b === 's' ? `Day ${a}: the day you chose ${n} at Professor Quill's lab.` : b === 'g' ? `Day ${a}: ${n} joined your team.` : `Day ${a}: you caught ${n} in a capsule. It still remembers the click!`;
    case 'e': return `Day ${a}: ${n} evolved from ${sp(b)} right in front of you.`;
    case 'b': { const g = GYMS[Number(a)]; return g ? `You won the ${g.badge} together against ${g.leader}.` : 'You won a badge together.'; }
    case 'l': return `You stood together before ${sp(a)}.`;
    case 'h': return `Day ${a}: you became Champion together!`;
    case 'w': return `${a} battles won side by side.`;
    default: return '';
  }
}
export function memoryList(m: MonData): string[] { return (m.mem ?? []).map((c) => memoryText(m, c)).filter(Boolean); }

/** After a won battle: friendship and win-count memories for everyone who fought. */
export function bondAfterBattle(p: Player, fought: MonData[], trainer: boolean, legend?: string) {
  for (const m of fought) {
    const before = m.fr | 0;
    m.fr = Math.min(255, before + (trainer ? 3 : 2));
    m.wn = (m.wn ?? 0) + 1;
    if (m.wn === 25 || m.wn === 100 || m.wn === 250 || m.wn === 500) remember(m, `w:${m.wn}`);
    if (legend) remember(m, `l:${legend}`);
    bondMilestone(p, m, before);
  }
}

/** Announces crossing the bond threshold. */
export function bondMilestone(p: Player, m: MonData, before: number) {
  if (before < BOND_FR && (m.fr | 0) >= BOND_FR) {
    msg(p, `§d❤ ${displayName(m)} trusts you completely! §7(Bond perks: it may hang on at 1 HP, shake off status and crit more often.)`);
    psound(p, 'random.levelup', 0.6, 1.4);
    const e = sentOut(p);
    if (isValid(e)) particle(e.dimension, 'dbmon:hearts', centerOf(e), sizeVars(sizeOf(e)));
  }
}

// ------------------------------------------------------------------------------------- partner talk
const TYPE_LINES: Record<string, string[]> = {
  flame: ['{n}\'s flame flickers warmly next to you.', '{n} is toasting a berry on its own tail. It offers you half.'],
  aqua: ['{n} flicks a few drops of water at you and looks very pleased with itself.', '{n} wants to go for a swim.'],
  leaf: ['{n} is soaking up the sunlight, eyes half closed.', '{n} sniffs a flower and sneezes.'],
  volt: ['{n} is crackling with static. Your hair stands on end!', '{n} bounces on its toes, buzzing with energy.'],
  frost: ['{n} breathes a little puff of snow and watches it fall.', '{n} cools your hand with its paw.'],
  terra: ['{n} digs a small hole, inspects it, then fills it back in.', '{n} stamps the ground proudly.'],
  gale: ['{n} rides a gust of wind around you in a circle.', '{n} is watching the clouds race by.'],
  brawl: ['{n} throws a few practice punches at the air.', '{n} flexes. You flex back. It approves.'],
  toxic: ['{n} is carefully not touching any of your snacks.', '{n} blows a bubble. It pops with a puff.'],
  metal: ['{n} is polishing itself until it gleams.', '{n} taps its armour. It rings like a bell.'],
  shade: ['{n} hides in your shadow, then pops out to surprise you.', '{n} is quiet, watching the dark for you.'],
  lumen: ['{n} glows softly, lighting your way.', '{n} hums a bright little tune.'],
  spirit: ['{n} is staring at something you can\'t see. It waves at it.', '{n} drifts closer, chilly but friendly.'],
  swarm: ['{n} chases a passing bug, then remembers you and comes back.', '{n} is tidying its wings.'],
  wyrm: ['{n} lets out a small, proud roar.', '{n} curls its tail around your ankle.'],
  beast: ['{n} rolls over, asking for a belly rub.', '{n} nudges your hand with its head.'],
};
const GIFTS: [string, number][] = [['tonic', 30], ['rosy_berry', 18], ['mint_berry', 14], ['honey_berry', 12], ['capsule', 14], ['prime_capsule', 6], ['pp_drop', 5], ['xp_candy', 4], ['revive_shard', 3]];

function pickGift(): string {
  let r = Math.random() * GIFTS.reduce((s, g) => s + g[1], 0);
  for (const [k, w] of GIFTS) { r -= w; if (r <= 0) return k; }
  return 'tonic';
}
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

function moodLine(m: MonData): string {
  const fr = m.fr | 0;
  if (fr >= BOND_FR) return pick(['{n} adores you. It would push past its limits for you!', '{n} leans against you and won\'t let go.', '{n} looks at you like you hung the moon.']);
  if (fr >= 150) return pick(['{n} is really happy to be by your side!', '{n} keeps glancing at you and smiling.']);
  if (fr >= 70) return pick(['{n} seems to enjoy your company.', '{n} is warming up to you.']);
  return pick(['{n} is still getting used to you. Give it time.', '{n} watches you carefully, curious.']);
}

function contextLines(p: Player, m: MonData): string[] {
  const out: string[] = [];
  const hp = m.hp / Math.max(1, maxHp(m));
  if (m.hp <= 0) return ['{n} is resting in its capsule. It needs to be healed.'];
  if (hp < 0.35) out.push('{n} is breathing hard... maybe it\'s time to rest at the lab.');
  if (m.st === 'brn') out.push('{n} keeps blowing on its burn. A Cure Spray would help.');
  else if (m.st === 'psn' || m.st === 'tox') out.push('{n} looks pale from the poison...');
  else if (m.st === 'par') out.push('{n} twitches now and then. It\'s still a little paralysed.');
  const t = world.getTimeOfDay();
  const y = p.location.y;
  if (t > 13000 && t < 23000) out.push(pick(['{n} is gazing up at the stars.', '{n} yawns. It\'s getting late.', '{n} points at the moon, then at you.']));
  else if (t > 22500 || t < 1500) out.push('{n} is watching the sunrise with you.');
  else if (t > 11500 && t < 13000) out.push('{n}\'s eyes shine orange in the sunset.');
  if (y < 40) out.push('{n} sticks close to you in the dark.');
  else if (y > 130) out.push('{n} is enjoying the view from way up here!');
  if (p.isInWater) out.push('{n} is paddling next to you.');
  const types = SPECIES_BY_KEY[m.sp]?.types ?? [];
  for (const ty of types) if (TYPE_LINES[ty]) out.push(pick(TYPE_LINES[ty]));
  return out;
}

function partnerOf(p: Player): { m: MonData; idx: number } | undefined {
  const d = getData(p);
  let idx = d.out ? d.party.findIndex((x) => x.uid === d.out) : -1;
  if (idx < 0) idx = d.party.findIndex((x) => x.hp > 0);
  if (idx < 0) idx = 0;
  const m = d.party[idx];
  return m ? { m, idx } : undefined;
}
const speaker = (m: MonData) => ({ name: displayName(m), pic: `textures/dbm/p/${m.sp}`, faction: 'hero' as const, voice: 1.2 });
const fill = (m: MonData, s: string) => '§o' + s.replace(/\{n\}/g, displayName(m));

/** Pad > Partner. */
export async function partnerMenu(p: Player) {
  if (inBattle(p) || p.hasTag(SCENE_TAG)) return;
  const pm = partnerOf(p);
  if (!pm) { actionbar(p, '§cYou don\'t have a partner yet.'); return; }
  for (;;) {
    const { m } = partnerOf(p) ?? pm;
    const fr = m.fr | 0;
    const hearts = '§d' + '❤'.repeat(Math.min(5, Math.floor(fr / 51))) + '§8' + '❤'.repeat(5 - Math.min(5, Math.floor(fr / 51)));
    const c = await choose(p, `§l${displayName(m)} §r§7- Partner`, `Bond ${hearts}  §7(${fr}/255)\n${fr >= BOND_FR ? '§dBond perks active!' : `§7Bond perks unlock at ${BOND_FR}.`}\n§8Walk, battle and talk together to grow your bond.`, [
      { text: '§lTalk\n§r§8See how it\'s doing', icon: `textures/dbm/p/${m.sp}` },
      { text: '§lMemories\n§r§8Your journey together', icon: 'textures/dbm/qt_icon' },
      { text: '§lPhoto Mode\n§r§8Cinematic camera', icon: 'textures/ui/dbmon/btn_map' },
      { text: '§lBack' },
    ]);
    if (c < 0 || c === 3) return;
    if (c === 0) await partnerTalk(p);
    else if (c === 1) await memories(p);
    else if (c === 2) { await photoMode(p); return; }
  }
}

async function partnerTalk(p: Player) {
  const pm = partnerOf(p);
  if (!pm) return;
  const { m } = pm;
  const d = getData(p);
  const e = sentOut(p);
  const lines = contextLines(p, m);
  const first = pick(lines.length ? lines : [moodLine(m)]);
  if (isValid(e)) { play(e, 'happy'); cry(e, 1.1); particle(e.dimension, 'dbmon:hearts', centerOf(e), sizeVars(sizeOf(e))); }
  await say(p, speaker(m), fill(m, first));
  await say(p, speaker(m), fill(m, moodLine(m)));
  const mem = m.mem ?? [];
  if (mem.length && Math.random() < 0.6) {
    const t = memoryText(m, pick(mem));
    if (t) await say(p, speaker(m), `§o${displayName(m)} seems to be remembering something...\n§r§7"${t}"`);
  }
  // once a day: a little more bond, and maybe a present
  const today = day();
  if (d.pt !== today) {
    d.pt = today;
    const before = m.fr | 0;
    m.fr = Math.min(255, before + 3);
    bondMilestone(p, m, before);
    if (Math.random() < 0.4) {
      const it = pickGift();
      giveItem(p, it, 1);
      psound(p, 'random.pop', 0.8, 1.2);
      await say(p, speaker(m), `§o${displayName(m)} found a §e${ITEM_BY_KEY[it]?.name ?? it}§f§o and wants you to have it!`);
    }
    markDirty(p);
    saveData(p);
  }
}

async function memories(p: Player) {
  const pm = partnerOf(p);
  if (!pm) return;
  const { m } = pm;
  const list = memoryList(m);
  const sp = SPECIES_BY_KEY[m.sp];
  const head = `§l${displayName(m)}§r §7${sp ? sp.types.map(typeName).join(' / ') : ''} · Lv.${m.lv}\n§7Battles won together: §f${m.wn ?? 0}\n\n`;
  await info(p, `§l${displayName(m)}'s Memories`, head + (list.length ? list.map((t) => `§d• §f${t}`).join('\n\n') : '§7No memories yet. Go make some!'));
}

// ------------------------------------------------------------------------------------- photo mode
const SHOTS = [
  { name: 'Hero shot', sub: 'Low and heroic', eye: (s: number) => ({ f: 2.2 + s * 1.4, sd: 0.9 + s * 0.4, up: 0.15 }), look: 0.75 },
  { name: 'Portrait', sub: 'Face to face', eye: (s: number) => ({ f: 1.6 + s * 1.2, sd: 0, up: 0.55 + s * 0.2 }), look: 0.7 },
  { name: 'Profile', sub: 'Side on', eye: (s: number) => ({ f: 0.2, sd: 2.6 + s * 1.6, up: 0.4 }), look: 0.55 },
  { name: 'Duo', sub: 'You and your partner', eye: (s: number) => ({ f: 1.3, sd: -(3.4 + s), up: 0.9 }), look: 0.6, duo: true },
  { name: 'Bird\'s eye', sub: 'Straight from above', eye: (s: number) => ({ f: 0.6, sd: 0.2, up: 4.5 + s * 2 }), look: 0.2 },
  { name: 'Slow orbit', sub: 'A full turntable', eye: (s: number) => ({ f: 2.6 + s * 1.5, sd: 0, up: 0.8 }), look: 0.6, orbit: true },
] as const;
const POSES: { name: string; pose: number; anim?: string }[] = [
  { name: 'Natural', pose: POSE.normal },
  { name: 'Battle stance', pose: POSE.battle, anim: 'roar' },
  { name: 'Show off', pose: POSE.display, anim: 'happy' },
  { name: 'Sit', pose: POSE.sit },
  { name: 'Sleepy', pose: POSE.sleep },
];

export async function photoMode(p: Player) {
  if (inBattle(p) || p.hasTag(SCENE_TAG)) return;
  const d = getData(p);
  let e = sentOut(p);
  if (!isValid(e)) {
    const pm = partnerOf(p);
    if (!pm || pm.m.hp <= 0) { actionbar(p, '§cYour partner needs to be healthy to pose!'); return; }
    e = sendOut(p, pm.idx);
    await sleep(20);
  }
  if (!isValid(e)) return;
  const s = await choose(p, '§lPhoto Mode', '§7Pick a shot. The HUD hides so you can take a clean screenshot.\n§8Sneak to leave early.', SHOTS.map((x) => ({ text: `§l${x.name}\n§r§8${x.sub}` })));
  if (s < 0) return;
  const ps = await choose(p, '§lPose', '§7How should your partner pose?', POSES.map((x) => ({ text: `§l${x.name}` })));
  if (ps < 0) return;
  const shot = SHOTS[s], pose = POSES[ps];
  if (!isValid(e) || !p.isValid) return;

  p.addTag(SCENE_TAG);
  try { p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, false); } catch { /* */ }
  try { e.triggerEvent('dbmon:to_frozen'); } catch { /* */ }
  try {
    // partner stands a little in front of the player, facing them
    const yaw = (p.getRotation().y * Math.PI) / 180;
    const fwd = { x: -Math.sin(yaw), y: 0, z: Math.cos(yaw) };
    const side = { x: -fwd.z, y: 0, z: fwd.x };
    const pl = p.location;
    const spot = { x: pl.x + fwd.x * 2.6, y: pl.y, z: pl.z + fwd.z * 2.6 };
    try { e.teleport(spot, { facingLocation: { x: pl.x, y: pl.y + 1, z: pl.z } }); } catch { /* */ }
    await sleep(2);
    setPose(e, pose.pose);
    const size = Math.max(0.6, sizeOf(e));
    const base = e.location;
    const back = { x: -fwd.x, y: 0, z: -fwd.z }; // from partner towards the player
    const look = { x: base.x, y: base.y + size * shot.look, z: base.z };
    const eyeAt = (ang: number) => {
      const o = shot.eye(size);
      const c = Math.cos(ang), sn = Math.sin(ang);
      const bx = back.x * c - back.z * sn, bz = back.x * sn + back.z * c; // rotate the "front" direction
      const sx = -bz, sz = bx;
      return { x: base.x + bx * o.f + sx * o.sd, y: base.y + o.up * (shot.name === 'Bird\'s eye' ? 1 : size + 0.4), z: base.z + bz * o.f + sz * o.sd };
    };
    const duoLook = { x: (base.x + pl.x) / 2, y: base.y + 0.9, z: (base.z + pl.z) / 2 };
    try { p.onScreenDisplay.setHudVisibility(HudVisibility.Hide); } catch { /* */ }
    try { p.onScreenDisplay.setTitle(' ', { fadeInDuration: 0, stayDuration: 1, fadeOutDuration: 0 }); } catch { /* */ }
    const cam = p.camera;
    // shutter flash then a clean hold
    try { cam.fade({ fadeColor: { red: 1, green: 1, blue: 1 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.05, fadeOutTime: 0.35 } }); } catch { /* */ }
    psound(p, 'random.click', 1, 0.6);
    try { cam.setCamera('minecraft:free', { location: eyeAt(0), facingLocation: 'duo' in shot ? duoLook : look }); } catch { /* */ }
    if (pose.anim) { await sleep(6); play(e, pose.anim); }
    if (pose.pose === POSE.sleep) particle(e.dimension, 'dbmon:sleep_z', { x: base.x, y: base.y + size, z: base.z }, sizeVars(size));
    const total = 'orbit' in shot ? 240 : 160;
    for (let t = 0; t < total; t += 4) {
      if (!p.isValid || !isValid(e) || p.isSneaking) break;
      if ('orbit' in shot) {
        try { cam.setCamera('minecraft:free', { location: eyeAt((t / total) * Math.PI * 2), facingLocation: look, easeOptions: { easeTime: 0.25, easeType: EasingType.Linear } }); } catch { /* */ }
      }
      if (t === 80 && (d.party.find((x) => x.uid === d.out)?.fr ?? 0) >= BOND_FR) particle(e.dimension, 'dbmon:hearts', centerOf(e), sizeVars(size));
      await sleep(4);
    }
  } catch (err) {
    errorLog('photoMode', err);
  } finally {
    if (p.isValid) {
      try { p.camera.clear(); } catch { /* */ }
      try { p.onScreenDisplay.setHudVisibility(HudVisibility.Reset); } catch { /* */ }
      try { p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, true); } catch { /* */ }
      p.removeTag(SCENE_TAG);
      actionbar(p, '§7Nice shot!');
    }
    if (isValid(e)) { try { e.triggerEvent('dbmon:to_owned'); } catch { /* */ } setPose(e, POSE.normal); }
  }
}

// ------------------------------------------------------------------------------------- idle life
interface Idle { x: number; z: number; still: number; walked: number; resting: boolean }
const idle = new Map<string, Idle>();

/** Every ~5 seconds per player: walking bond and idle sit/sleep reactions. */
export function bondTick(p: Player) {
  if (!p.isValid) return;
  const e = sentOut(p);
  const st = idle.get(p.id) ?? { x: p.location.x, z: p.location.z, still: 0, walked: 0, resting: false };
  idle.set(p.id, st);
  const moved = Math.hypot(p.location.x - st.x, p.location.z - st.z);
  st.x = p.location.x; st.z = p.location.z;
  if (!isValid(e) || inBattle(p) || p.hasTag(SCENE_TAG) || e.hasTag('dbmon_inbattle')) { st.still = 0; st.resting = false; return; }
  const d = getData(p);
  const m = d.party.find((x) => x.uid === d.out);
  if (!m) return;
  if (moved > 0.6) {
    if (st.resting) { st.resting = false; setPose(e, POSE.normal); }
    st.still = 0;
    if (moved < 40 && !p.getComponent('minecraft:riding')) {
      st.walked += moved;
      if (st.walked >= 120) {
        st.walked = 0;
        const before = m.fr | 0;
        if (before < 255) {
          m.fr = before + 1;
          markDirty(p);
          bondMilestone(p, m, before);
          if (Math.random() < 0.25) particle(e.dimension, 'dbmon:hearts', centerOf(e), sizeVars(sizeOf(e)));
        }
      }
    }
    return;
  }
  st.still += 5;
  if (st.still >= 20 && !st.resting) {
    const t = world.getTimeOfDay();
    const night = t > 13000 && t < 23000;
    st.resting = true;
    setPose(e, night ? POSE.sleep : POSE.sit);
    if (night) particle(e.dimension, 'dbmon:sleep_z', { x: e.location.x, y: e.location.y + sizeOf(e), z: e.location.z }, sizeVars(sizeOf(e)));
    else if ((m.fr | 0) >= 150) particle(e.dimension, 'dbmon:hearts', centerOf(e), sizeVars(sizeOf(e)));
  } else if (st.resting && st.still % 30 === 0) {
    const night = world.getTimeOfDay() > 13000 && world.getTimeOfDay() < 23000;
    if (night) particle(e.dimension, 'dbmon:sleep_z', { x: e.location.x, y: e.location.y + sizeOf(e), z: e.location.z }, sizeVars(sizeOf(e)));
    else if (Math.random() < 0.5) { cry(e, 1.2); particle(e.dimension, 'dbmon:note', centerOf(e), colorVars('#ffd6f0', 1)); }
  }
}
export function bondForget(id: string) { idle.delete(id); }
