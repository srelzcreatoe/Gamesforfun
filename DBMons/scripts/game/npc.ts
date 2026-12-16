// NPCs: Professor (starters), DBMon Center medic + clerk (shop), gym leaders, Elite Council, Champion,
// townsfolk, and route trainers that are generated per world cell and challenge players on sight.
import { Player, Entity, Vector3, world, system } from '@minecraft/server';
import { ModalFormData } from '@minecraft/server-ui';
import LEAGUE from '../../data/league.json';
import { SPECIES, SPECIES_BY_KEY, ITEMS, ITEM_BY_KEY } from '../core/data';
import { makeMon, healFull, displayName } from '../core/mon';
import type { MonData } from '../core/types';
import { getData, markDirty, saveData, markSeen, markCaught, badgeCount, countBits } from './store';
import { choose, confirm, info, askModal } from './forms';
import { giveItem, bag, consumeItem } from './inventory';
import { startBattle, inBattle } from './battle';
import { gymTrainer, eliteTrainer, championTrainer, routeTrainer, GYMS } from './trainers';
import { npcInfo, siteById, arenaOf, spawnNpc, allSites, NPC_SKIN, gymLocation, leagueLocation } from './world';
import { recall } from './mons';
import { hudRefresh, hudBanner, cobbleUI, themeOf } from './hud';
import { starterForm, FORMS } from '../core/uicodec';
import { floatText } from './fx';
import { msg, actionbar, particle, sound, psound, typeLabel, isValid, dist2, groundAt, errorLog, sleep, onlinePlayers, add, colorVars, npcAnim } from './util';
import { storyOn, storyPrologue, needsPrologue, gymGate, leagueGate, onStoryNpc, storyGoalText, inScene } from './story';
import { remember, metCode } from './bond';

/** Every first-stage starter (one line per element), in Dex order. */
export const STARTERS = SPECIES.filter((s) => s.rarity === 'starter' && s.stage === 1).map((s) => s.key);
const today = () => { try { return world.getDay(); } catch { return 0; } };
const usable = (p: Player) => getData(p).party.some((m) => m.hp > 0);

/** Heal the whole party (DBMon Center / healing station). */
export function healParty(p: Player, at?: Vector3) {
  const d = getData(p);
  for (const m of d.party) healFull(m);
  d.lastHeal = { x: p.location.x, y: p.location.y, z: p.location.z };
  markDirty(p);
  saveData(p);
  hudRefresh(p);
  const where = at ?? p.location;
  particle(p.dimension, 'dbmon:heal', add(where, { x: 0, y: 1, z: 0 }));
  particle(p.dimension, 'dbmon:station', add(where, { x: 0, y: 0.5, z: 0 }));
  sound(p.dimension, 'dbmon.sfx.heal_station', where);
}

function dirText(from: Vector3, to: Vector3): string {
  const dx = to.x - from.x, dz = to.z - from.z;
  const d = Math.round(Math.hypot(dx, dz));
  if (d < 12) return '§aright here';
  const ang = (Math.atan2(dx, -dz) * 180) / Math.PI; // 0 = north (-z), 90 = east (+x)
  const names = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  return `§e${d} blocks ${names[Math.round(((ang + 360) % 360) / 45) % 8]}§r`;
}

function nextGoal(p: Player): string {
  const sg = storyGoalText(p);
  if (sg) return sg;
  const d = getData(p);
  for (let i = 0; i < GYMS.length; i++) if (!(d.badges & (1 << i))) {
    const g = GYMS[i];
    return `The ${g.gym} (${typeLabel(g.type)}) led by ${g.leader} is ${dirText(p.location, gymLocation(i))}.`;
  }
  if (d.champion === 0) return `You have all 8 badges! The DBMon League is ${dirText(p.location, leagueLocation())}.`;
  return 'You are the Champion! Try completing your DBDex, or challenge the League again for a rematch.';
}

// ------------------------------------------------------------------------------------- professor
async function professor(p: Player) {
  const d = getData(p);
  if (!d.starter) {
    await info(p, '§lProfessor Ada Quill', `Welcome to the world of §bDBMon§r!\n\nThese clever creatures live in every biome - forests, oceans, caves, even the sky. Trainers befriend them, battle alongside them and catch them in §eCapsules§r.\n\nI look after ${STARTERS.length} young DBMon - one of every element - and each of them is looking for a partner. Choose wisely!`, 'Let me see!');
    let sel = 0;
    for (;;) {
      let i: number;
      if (cobbleUI(p)) {
        const f = starterForm(STARTERS, sel, themeOf(p));
        const c = await choose(p, f.title, '', f.buttons);
        if (c < 0 || c === FORMS.starter.close) return;
        // tap a starter to look at it; tap the highlighted one again (or I CHOOSE YOU!) to pick it
        if (c < STARTERS.length && c !== sel) { sel = c; psound(p, 'random.click'); continue; }
        if (c !== sel && c !== FORMS.starter.go) continue;
        i = sel;
      } else {
        i = await choose(p, '§lChoose your partner', 'Pick the DBMon that will start your adventure.', STARTERS.map((k) => {
          const s = SPECIES_BY_KEY[k];
          return { text: `§l${s.name}§r\n${s.types.map(typeLabel).join(' ')}`, icon: `textures/dbm/p/${k}` };
        }));
        if (i < 0) return;
      }
      const s = SPECIES_BY_KEY[STARTERS[i]];
      if (!cobbleUI(p)) {
        const ok = await confirm(p, s.name, `§l${s.name}§r  ${s.types.map(typeLabel).join(' ')}\n\n${s.dex}\n\nDo you want ${s.name} as your partner?`, `Yes, ${s.name}!`, 'Let me think...');
        if (!ok) continue;
      }
      const m = makeMon(s.key, 5, { ot: p.name, cap: 'lux_capsule' });
      m.fr = Math.max(m.fr ?? 0, 120);
      remember(m, metCode('s'));
      d.party.push(m);
      d.starter = s.key;
      markSeen(p, s.id);
      markCaught(p, s.id);
      d.caughtCount++;
      for (const k of STARTERS) markSeen(p, SPECIES_BY_KEY[k].id);
      giveItem(p, 'capsule', 10);
      giveItem(p, 'tonic', 5);
      giveItem(p, 'rosy_berry', 3);
      if (!Object.keys(bag(p)).includes('db_pad')) giveItem(p, 'db_pad', 1);
      markDirty(p);
      saveData(p);
      hudRefresh(p);
      psound(p, 'dbmon.sfx.badge');
      particle(p.dimension, 'dbmon:evolve_burst', add(p.location, { x: 0, y: 1.2, z: 0 }));
      msg(p, `§a§l${s.name} joined your team!§r §7Received 10 Capsules, 5 Tonics, 3 Rosy Berries and your §bDBMon Pad§7.`);
      if (storyOn(p)) {
        await info(p, '§lProfessor Ada Quill', `${s.name} already looks happy with you!\n\n§eTips:§r\n• Your §bDBMon Pad§r holds your party, PC, Dex, bag and story §6Journal§r.\n• Hit a wild DBMon to battle it, or throw a Capsule at it.\n• Sneak + use on your own DBMon to open its menu. Ride big ones!\n• Heal at §dDBMon Centers§r. Route trainers challenge you on sight.`, 'Thanks, Professor!');
        await storyPrologue(p);
        return;
      }
      await info(p, '§lProfessor Ada Quill', `${s.name} already looks happy with you!\n\n§eTips:§r\n• Use your §bDBMon Pad§r to see your party, PC, Dex and bag.\n• Hit a wild DBMon to start a battle, or throw a Capsule at it.\n• Sneak + use on your own DBMon to open its menu. Ride big ones!\n• Heal at §dDBMon Centers§r. Trainers on the routes will challenge you on sight.\n\n${nextGoal(p)}`, 'Thanks, Professor!');
      return;
    }
  }
  if (needsPrologue(p)) { await storyPrologue(p); return; }
  if (badgeCount(d) >= 3 && !d.megaRing) {
    await info(p, '§lProfessor Ada Quill', `Three badges already! Then you are ready for this.\n\nThis is a §dMega Ring§r. The §dKeystone§r in it resonates with DBMon that share a deep bond with their trainer. Some fully evolved partners - and a few legends - can §dMega Evolve§r with it, once per battle.\n\n§7In battle, open FIGHT and arm the ring before choosing a move.`, 'Thank you!');
    giveItem(p, 'mega_ring', 1);
    d.megaRing = true;
    markDirty(p);
    saveData(p);
    psound(p, 'dbmon.sfx.mega_arm');
    particle(p.dimension, 'dbmon:mega_ring_glint', add(p.location, { x: 0, y: 1.2, z: 0 }));
    msg(p, '§d§lYou received the Mega Ring!');
    return;
  }
  const seen = countBits(d.seen), caught = countBits(d.caught);
  const i = await choose(p, '§lProfessor Ada Quill', `How is your research going, ${p.name}?`, [{ text: 'Rate my DBDex' }, { text: 'Where should I go next?' }, { text: 'Goodbye' }]);
  if (i === 0) {
    const r = caught >= SPECIES.length ? 'You did it - every single DBMon! You are a true DBMon Master!' : caught >= SPECIES.length * 0.75 ? 'Remarkable! Only the rarest remain.' : caught >= 80 ? 'Wonderful progress. Try different biomes, at night and underground.' : caught >= 30 ? 'A fine start! Remember: some DBMon only appear at night.' : 'Every journey starts somewhere. Weaken wild DBMon before you throw a Capsule!';
    await info(p, '§lDBDex Rating', `Seen: §e${seen}§r / ${SPECIES.length}\nCaught: §a${caught}§r / ${SPECIES.length}\n\n${r}`);
  } else if (i === 1) await info(p, '§lProfessor Ada Quill', nextGoal(p));
}

// ------------------------------------------------------------------------------------- shop
async function clerk(p: Player) {
  const i = await choose(p, '§lDBMon Mart', `Welcome! You have §e${getData(p).coins}§r coins.`, [{ text: 'Buy' }, { text: 'Sell' }, { text: 'Leave' }]);
  if (i === 0) await buy(p);
  else if (i === 1) await sell(p);
}

async function buy(p: Player) {
  const d = getData(p);
  const badges = badgeCount(d);
  const stock = ITEMS.filter((it) => it.price && it.price > 0 && (it.badges ?? 0) <= badges);
  const i = await choose(p, '§lDBMon Mart - Buy', `Coins: §e${d.coins}§r\n§7More items unlock as you earn badges.`, stock.map((it) => ({ text: `${it.name}\n§8${it.price} coins`, icon: `textures/items/dbmon/${it.key}` })));
  if (i < 0) return;
  const it = stock[i];
  const max = Math.min(64, Math.floor(d.coins / (it.price ?? 1)));
  if (max < 1) { await info(p, '§lDBMon Mart', `You can't afford ${it.name}.`); return; }
  const f = new ModalFormData().title(`Buy ${it.name}`).slider(`${it.desc}\n\nPrice: ${it.price} coins each. How many?`, 1, max, { valueStep: 1, defaultValue: 1 });
  const r = await askModal(p, f);
  if (!r) return;
  const n = Math.max(1, Math.min(max, Math.round(Number(r[0]) || 1)));
  d.coins -= n * (it.price ?? 0);
  giveItem(p, it.key, n);
  // a little thank-you bonus like the classic games
  if (it.cat === 'capsule' && n >= 10) giveItem(p, 'prime_capsule', Math.floor(n / 10));
  markDirty(p);
  saveData(p);
  psound(p, 'dbmon.sfx.coin');
  msg(p, `§aBought ${n}x ${it.name} for ${n * (it.price ?? 0)} coins.${it.cat === 'capsule' && n >= 10 ? ' §dBonus: Prime Capsule!' : ''}`);
}

async function sell(p: Player) {
  const d = getData(p);
  const b = bag(p);
  const list = Object.entries(b).filter(([k]) => ITEM_BY_KEY[k] && (ITEM_BY_KEY[k].price ?? 0) > 0 && ITEM_BY_KEY[k].cat !== 'key');
  if (!list.length) { await info(p, '§lDBMon Mart - Sell', 'You have nothing I can buy.'); return; }
  const i = await choose(p, '§lDBMon Mart - Sell', 'I pay half the shop price.', list.map(([k, n]) => ({ text: `${ITEM_BY_KEY[k].name} x${n}\n§8${Math.floor((ITEM_BY_KEY[k].price ?? 0) / 2)} each`, icon: `textures/items/dbmon/${k}` })));
  if (i < 0) return;
  const [k, have] = list[i];
  const f = new ModalFormData().title(`Sell ${ITEM_BY_KEY[k].name}`).slider('How many?', 1, Math.max(1, have), { valueStep: 1, defaultValue: 1 });
  const r = await askModal(p, f);
  if (!r) return;
  const n = Math.max(1, Math.min(have, Math.round(Number(r[0]) || 1)));
  if (!consumeItem(p, k, n)) return;
  const gain = n * Math.floor((ITEM_BY_KEY[k].price ?? 0) / 2);
  d.coins += gain;
  markDirty(p);
  saveData(p);
  psound(p, 'dbmon.sfx.coin');
  msg(p, `§aSold ${n}x ${ITEM_BY_KEY[k].name} for ${gain} coins.`);
}

// ------------------------------------------------------------------------------------- gyms / league
function prepareArena(p: Player, npc: Entity, siteId: string) {
  const s = siteById(siteId);
  if (!s) return undefined;
  const a = arenaOf(s);
  try { p.teleport(a.player, { facingLocation: a.npc }); } catch { /* */ }
  try { npc.teleport(a.npc, { facingLocation: a.player }); } catch { /* */ }
  return a;
}

async function canChallenge(p: Player): Promise<boolean> {
  if (!getData(p).party.length) { await info(p, 'Hold on!', 'You need a DBMon first! Visit Professor Ada Quill at the lab near spawn.'); return false; }
  if (!usable(p)) { await info(p, 'Hold on!', 'All of your DBMon have fainted. Heal them at a DBMon Center first.'); return false; }
  return true;
}

async function leader(p: Player, e: Entity, siteId: string) {
  const s = siteById(siteId);
  const i = s?.index ?? 0;
  const g = GYMS[i];
  const d = getData(p);
  const has = (d.badges & (1 << i)) !== 0;
  const gate = gymGate(p, i);
  if (gate) { await info(p, `§l${g.leader}§r - ${g.title}`, `"Hold on, challenger."\n\n${gate}`); return; }
  const body = has
    ? `"${g.lose}"\n\nYou already earned the §l${g.badge}§r. Want a rematch for practice?`
    : `"${g.quote}"\n\n§7${g.gym} - ${typeLabel(g.type)} specialist.\nWin to earn the §l${g.badge}§r§7.`;
  const ok = await confirm(p, `§l${g.leader}§r - ${g.title}`, body, has ? 'Rematch!' : 'Battle!', 'Not yet');
  if (!ok || !(await canChallenge(p))) return;
  const a = prepareArena(p, e, siteId);
  recall(p, true);
  const t = gymTrainer(i);
  if (has) t.reward = Math.floor(t.reward / 3);
  await startBattle(p, {
    trainer: t, npc: e, myPos: a?.myPos, foePos: a?.foePos, music: 'dbmon.music.battle_gym', noLoseTeleport: false,
    onWin: async (pl) => {
      const dd = getData(pl);
      if (dd.badges & (1 << i)) return;
      dd.badges |= 1 << i;
      for (const m of dd.party) remember(m, `b:${i}`);
      giveItem(pl, `${g.type}_crystal`, 1);
      giveItem(pl, 'super_tonic', 3);
      markDirty(pl);
      saveData(pl);
      psound(pl, 'dbmon.sfx.badge');
      particle(pl.dimension, 'dbmon:badge_glow', add(pl.location, { x: 0, y: 1.2, z: 0 }), colorVars(g.badgeColor, 1));
      hudBanner(pl, `§6§l${g.badge}\n§fBadge ${badgeCount(dd)}/8`, 70);
      msg(pl, `§6§lYou earned the ${g.badge}!§r §7Also received a ${ITEM_BY_KEY[`${g.type}_crystal`]?.name ?? 'crystal'} and 3 Super Tonics.\n§7${nextGoal(pl)}`);
    },
  });
}

async function elite(p: Player, e: Entity, siteId: string) {
  const s = siteById(siteId);
  const i = s?.index ?? 0;
  const E = LEAGUE.elite[i];
  const d = getData(p);
  if (badgeCount(d) < 8) { await info(p, `§l${E.name}§r`, `"Only trainers with all 8 gym badges may challenge the Elite Council."\n\n§7Badges: ${badgeCount(d)}/8`); return; }
  const lg = leagueGate(p);
  if (lg) { await info(p, `§l${E.name}§r`, lg); return; }
  if (d.elite < i) { await info(p, `§l${E.name}§r`, `"Challenge the Council in order. First, defeat ${LEAGUE.elite[d.elite].name}."`); return; }
  if (d.elite > i) { await info(p, `§l${E.name}§r`, `"You have already bested me. Move on - the next hall awaits."`); return; }
  const ok = await confirm(p, `§l${E.name}§r - ${E.title}`, `"${E.quote}"\n\n§7Lose once and your League run starts over.`, 'Battle!', 'Not yet');
  if (!ok || !(await canChallenge(p))) return;
  const a = prepareArena(p, e, siteId);
  recall(p, true);
  await startBattle(p, {
    trainer: eliteTrainer(i), npc: e, myPos: a?.myPos, foePos: a?.foePos, music: 'dbmon.music.battle_gym',
    onWin: (pl) => { const dd = getData(pl); dd.elite = Math.max(dd.elite, i + 1); markDirty(pl); saveData(pl); msg(pl, i < 3 ? `§6Elite ${E.name} defeated! (${i + 1}/4) §7Head to the next hall.` : '§6§lAll four Elite Council members defeated!§r §7The Champion awaits at the back of the League.'); },
    onLose: (pl) => { const dd = getData(pl); dd.elite = 0; markDirty(pl); },
  });
}

async function champion(p: Player, e: Entity, siteId: string) {
  const C = LEAGUE.champion;
  const d = getData(p);
  if (d.elite < 4) { await info(p, `§l${C.name}§r`, `"Defeat all four members of the Elite Council, then come to me." §7(${d.elite}/4)`); return; }
  const ok = await confirm(p, `§l${C.name}§r - ${C.title}`, `"${C.quote}"`, 'Battle!', 'Not yet');
  if (!ok || !(await canChallenge(p))) return;
  const a = prepareArena(p, e, siteId);
  recall(p, true);
  await startBattle(p, {
    trainer: championTrainer(), npc: e, myPos: a?.myPos, foePos: a?.foePos, music: 'dbmon.music.battle_champion',
    onWin: async (pl) => {
      const dd = getData(pl);
      dd.champion++;
      for (const m of dd.party) remember(m, `h:${world.getDay()}`);
      dd.elite = 0;
      giveItem(pl, 'omni_capsule', 1);
      giveItem(pl, 'max_tonic', 5);
      markDirty(pl);
      saveData(pl);
      hudBanner(pl, `§6§lCHAMPION!\n§f${pl.name} - Hall of Fame`, 100);
      for (let k = 0; k < 6; k++) { particle(pl.dimension, 'dbmon:evolve_burst', add(pl.location, { x: Math.random() * 4 - 2, y: 2 + Math.random() * 2, z: Math.random() * 4 - 2 })); await sleep(6); }
      const team = dd.party.map((m: MonData) => `${displayName(m)} Lv${m.lv}`).join(', ');
      world.sendMessage(`§6§l${pl.name} became the DBMon League Champion!§r §7Team: ${team}`);
      msg(pl, '§dYou received an Omni Capsule - it never fails. Use it wisely!');
    },
    onLose: (pl) => { const dd = getData(pl); dd.elite = 0; markDirty(pl); },
  });
}

const TIPS = [
  'DBMon that are asleep or paralysed are much easier to catch!',
  'Dusk Capsules work best at night and in caves.',
  'Some DBMon only evolve when you use a type Crystal on them.',
  'A happy DBMon might evolve when it levels up. Feed it berries!',
  'Big DBMon can be ridden. Sneak and use on them to open their menu.',
  'Route trainers come back for a rematch every new day.',
  'Fishing with a Lure Rod near water can hook rare aqua DBMon.',
  'Type matchups matter: Flame beats Leaf, Leaf beats Aqua, Aqua beats Flame.',
  'Shiny DBMon sparkle and have different colors. They are super rare!',
];

export async function onNpcInteract(p: Player, e: Entity) {
  if (inBattle(p) || inScene(p)) return;
  const n = npcInfo(e);
  if (!n) return;
  try { e.teleport(e.location, { facingLocation: p.location }); } catch { /* */ }
  npcAnim(e, n.role === 'medic' || n.role === 'clerk' ? 'bow' : n.role === 'professor' ? 'wave' : 'talk');
  try {
    switch (n.role) {
      case 'professor': await professor(p); break;
      case 'medic': {
        if (!getData(p).party.length) { await info(p, n.name, 'Welcome to the DBMon Center! Come back once you have a DBMon.'); break; }
        if (await confirm(p, n.name, 'Welcome to the DBMon Center!\nShall I restore your DBMon to full health?', 'Yes please', 'No thanks')) {
          healParty(p, e.location);
          await info(p, n.name, 'Your DBMon are fighting fit! We hope to see you again!');
        }
        break;
      }
      case 'clerk': await clerk(p); break;
      case 'leader': await leader(p, e, n.site); break;
      case 'elite': await elite(p, e, n.site); break;
      case 'champion': await champion(p, e, n.site); break;
      case 'trainer': await routeTalk(p, e, n.id); break;
      case 'story': await onStoryNpc(p, e); break;
      case 'resident': await resident(p, n.site, n.name); break;
      default: await info(p, n.name, `"${TIPS[Math.floor(Math.random() * TIPS.length)]}"`);
    }
  } catch (err) { errorLog('npc', err); }
}

// ------------------------------------------------------------------------------------- cottage residents
const RESIDENT_LINES = [
  'Make yourself at home! Just mind the muddy boots.',
  'I saw a shiny DBMon down by the river once. Nobody believes me!',
  "Have you met Professor Quill? Her lab is the best place to start.",
  'Wild DBMon get bolder at night. Keep your party healthy out there.',
  'If you ever find a Dreamroot Grove, listen closely. The trees hum.',
  'My grandpa travelled with a Monklet. Said it never once left his side.',
  "Gym Leaders are tough. Bring DBMon that beat the leader's type!",
  'A DBMon Center heals your whole team for free. Never pass one by!',
  'Berries make DBMon happy. Happy DBMon fight harder, you know.',
  'Feel free to peek in the chest. I keep a few spares for travellers.',
];
const RESIDENT_GIFTS: [string, number][] = [['capsule', 5], ['prime_capsule', 2], ['tonic', 3], ['super_tonic', 2], ['rosy_berry', 4], ['cure_spray', 2], ['revive_shard', 1], ['xp_candy', 1]];
async function resident(p: Player, site: string, name: string) {
  const line = RESIDENT_LINES[Math.floor(Math.random() * RESIDENT_LINES.length)];
  let gifts: string[] = [];
  try { const raw = p.getDynamicProperty('dbm:gifts'); if (typeof raw === 'string') gifts = JSON.parse(raw); } catch { /* fresh */ }
  if (gifts.includes(site)) { await info(p, name, `"${line}"`); return; }
  let h = 0;
  for (let i = 0; i < site.length; i++) h = (h * 31 + site.charCodeAt(i)) >>> 0;
  const [key, n] = RESIDENT_GIFTS[h % RESIDENT_GIFTS.length];
  gifts.push(site);
  if (gifts.length > 400) gifts.splice(0, gifts.length - 400);
  try { p.setDynamicProperty('dbm:gifts', JSON.stringify(gifts)); } catch { /* */ }
  giveItem(p, key, n);
  psound(p, 'random.levelup', 0.6, 1.4);
  await info(p, name, `"${line}"\n\nOh, and take this for your journey!\n§e${n}x ${ITEM_BY_KEY[key]?.name ?? key}§r`);
}

// ------------------------------------------------------------------------------------- route trainers
const CELL = 48;
const beatenKey = (id: string) => `${id}@${today()}`;
const isBeaten = (p: Player, id: string) => getData(p).beaten.includes(beatenKey(id));
const engaging = new Set<string>(); // player ids currently being approached by a trainer

function cellSpot(cx: number, cz: number): { x: number; z: number } | undefined {
  // deterministic: about 40 % of cells hold one trainer, at a hashed offset inside the cell
  let h = (cx * 73856093) ^ (cz * 19349663);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  h ^= h >>> 15;
  const u = (h >>> 0) / 4294967296;
  if (u > 0.4) return undefined;
  const ox = 8 + Math.floor(((h >>> 8) & 0xff) / 255 * (CELL - 16));
  const oz = 8 + Math.floor(((h >>> 16) & 0xff) / 255 * (CELL - 16));
  return { x: cx * CELL + ox, z: cz * CELL + oz };
}

function nearAnySite(x: number, z: number, r: number) {
  return allSites().some((s) => Math.abs(s.cx - x) < r && Math.abs(s.cz - z) < r);
}

async function battleRoute(p: Player, e: Entity, id: string) {
  const sp = world.getDefaultSpawnLocation();
  const [, xs, zs] = id.split(':');
  const def = routeTrainer(Number(xs), Number(zs), badgeCount(getData(p)), Math.hypot(Number(xs) - sp.x, Number(zs) - sp.z));
  recall(p, true);
  await startBattle(p, {
    trainer: def, npc: e,
    onWin: (pl) => { const d = getData(pl); d.beaten = [...d.beaten.filter((b) => !b.endsWith(`@${today() - 3}`)).slice(-200), beatenKey(id)]; markDirty(pl); },
  });
}

async function routeTalk(p: Player, e: Entity, id: string) {
  if (isBeaten(p, id)) { await info(p, e.nameTag || 'Trainer', '"That was a great battle! Come back tomorrow for a rematch."'); return; }
  if (!(await canChallenge(p))) return;
  await battleRoute(p, e, id);
}

/** Per-player tick (every 20 ticks): spawn nearby route trainers and let them spot the player. */
export function routeTick(p: Player) {
  try {
    const d = getData(p);
    if (!d.starter || p.dimension.id !== 'minecraft:overworld') return;
    const dim = p.dimension;
    const sp = world.getDefaultSpawnLocation();
    const pcx = Math.floor(p.location.x / CELL), pcz = Math.floor(p.location.z / CELL);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const cx = pcx + dx, cz = pcz + dz;
      const s = cellSpot(cx, cz);
      if (!s) continue;
      if (Math.hypot(s.x - sp.x, s.z - sp.z) < 70 || nearAnySite(s.x, s.z, 40)) continue;
      if (dist2(p.location, { x: s.x, y: 0, z: s.z }) > 44) continue;
      const tag = `dbm_rt:${cx}:${cz}`;
      if (dim.getEntities({ type: 'dbmon:npc', tags: [tag] }).length) continue;
      if (!dim.isChunkLoaded({ x: s.x, y: p.location.y, z: s.z })) continue;
      const top = dim.getTopmostBlock({ x: s.x, z: s.z });
      if (!top || top.isLiquid || top.typeId.includes('leaves')) continue;
      const g = groundAt(dim, s.x + 0.5, top.location.y + 2, s.z + 0.5, 4);
      if (!g) continue;
      const id = `rt:${s.x}:${s.z}`;
      const def = routeTrainer(s.x, s.z, badgeCount(d), Math.hypot(s.x - sp.x, s.z - sp.z));
      const e = spawnNpc(dim, g, { id, role: 'trainer', site: 'route', name: `${def.name}` }, p.location, false);
      if (e) { try { e.setProperty('dbmon:skin', NPC_SKIN(def.npc)); e.addTag(tag); e.addTag('dbm_route'); } catch { /* */ } }
    }
    // sight check
    if (inBattle(p) || inScene(p) || engaging.has(p.id) || !usable(p)) return;
    for (const e of dim.getEntities({ type: 'dbmon:npc', tags: ['dbm_route'], location: p.location, maxDistance: 9 })) {
      const n = npcInfo(e);
      if (!n || isBeaten(p, n.id)) continue;
      if (Math.abs(e.location.y - p.location.y) > 3) continue;
      const vd = e.getViewDirection();
      const to = { x: p.location.x - e.location.x, z: p.location.z - e.location.z };
      const l = Math.hypot(to.x, to.z) || 1;
      if ((vd.x * to.x + vd.z * to.z) / l < 0.3 && l > 4) continue; // not facing the player (and not right next to them)
      engaging.add(p.id);
      void (async () => {
        try {
          particle(dim, 'dbmon:exclaim', add(e.location, { x: 0, y: 2.4, z: 0 }));
          sound(dim, 'dbmon.sfx.exclaim', e.location);
          floatText(dim, add(e.location, { x: 0, y: 2.6, z: 0 }), '§c§l!', 24);
          try { e.teleport(e.location, { facingLocation: p.location }); } catch { /* */ }
          npcAnim(e, 'surprised');
          actionbar(p, `§e${n.name} wants to battle!`);
          msg(p, `§e${n.name}:§f "${routeTrainer(Number(n.id.split(':')[1]), Number(n.id.split(':')[2]), 0, 0).quote}"`);
          await sleep(26);
          if (isValid(e) && !inBattle(p) && usable(p)) await battleRoute(p, e, n.id);
        } catch (err) { errorLog('routeEngage', err); }
        finally { system.runTimeout(() => engaging.delete(p.id), 100); }
      })();
      return;
    }
  } catch (err) { errorLog('routeTick', err); }
}

/** Remove route trainers nobody is near (keeps the world clean). Call every few seconds. */
export function routeCleanup() {
  try {
    const dim = world.getDimension('overworld');
    const ps = onlinePlayers();
    for (const e of dim.getEntities({ type: 'dbmon:npc', tags: ['dbm_route'] })) {
      if (ps.some((p) => p.dimension.id === dim.id && dist2(p.location, e.location) < 96)) continue;
      if (e.hasTag('dbmon_inbattle')) continue;
      try { e.remove(); } catch { /* */ }
    }
  } catch (err) { errorLog('routeCleanup', err); }
}
