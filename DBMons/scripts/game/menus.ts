// DBMon Pad: party, PC boxes, Dex, bag, trainer card, guide, settings.
import { Player, world } from '@minecraft/server';
import { ModalFormData } from '@minecraft/server-ui';
import { SPECIES, SPECIES_BY_KEY, MOVE_BY_KEY, ITEM_BY_KEY, ITEMS, NATURES, ABILITIES } from '../core/data';
import type { MonData } from '../core/types';
import { calcStats, maxHp, displayName, abilityOf, abilityName, canEvolve, gainXp, xpForLevel, moveMaxPp, healFull } from '../core/mon';
import { getData, markDirty, saveData, getBox, setBox, BOX_COUNT, BOX_SIZE, hasBit, countBits, badgeCount } from './store';
import { sendOut, recall, refreshOut } from './mons';
import { choose, confirm, info, askText, askModal } from './forms';
import { countItem, consumeItem, bag } from './inventory';
import { typeLabel, msg, actionbar, titleCase } from './util';
import { hudRefresh, cobbleUI, themeOf } from './hud';
import { partyForm, summaryForm, FORMS, type SummaryTab } from '../core/uicodec';
import { inBattle, evolveSequence, promptLearn } from './battle';
import { GYMS } from './trainers';
import { gymLocation, leagueLocation } from './world';
import { nearestGrove, groveName } from './grove';
import { journal, storyGoalText } from './story';
import { partnerMenu } from './bond';

const ICON = (sp: string) => `textures/dbm/p/${sp}`;
const BACK = { text: '§7Back', icon: 'textures/ui/dbmon/btn_back' };

export async function openPad(p: Player) {
  if (inBattle(p)) return;
  const d = getData(p);
  if (!d.starter) { await info(p, 'DBMon Pad', 'Visit §eProfessor Ada Quill§r at the lab near world spawn to receive your first DBMon!\n\n§7Tip: the lab is marked on your Guide page.'); return guide(p); }
  for (;;) {
    const c = await choose(p, '§l§cDB PAD', `§7Trainer §f${p.name}   §e${d.coins} coins   §6${badgeCount(d)}/8 badges\n§7Dex: §f${countBits(d.caught)} caught / ${countBits(d.seen)} seen`, [
      { text: '§lParty\n§r§8Your team of six', icon: 'textures/ui/dbmon/btn_party' },
      { text: '§lPC Boxes\n§r§8Stored DBMon', icon: 'textures/ui/dbmon/btn_pc' },
      { text: `§lDex\n§r§8All ${SPECIES.length} species`, icon: 'textures/ui/dbmon/btn_dex' },
      { text: '§lBag\n§r§8Items & medicine', icon: 'textures/ui/dbmon/btn_bag' },
      { text: '§lTrainer Card\n§r§8Badges & records', icon: 'textures/ui/dbmon/btn_card' },
      { text: '§lGuide & Map\n§r§8Where to go next', icon: 'textures/ui/dbmon/btn_map' },
      { text: '§l§6Journal\n§r§8Story & quests', icon: 'textures/dbm/qt_icon' },
      { text: '§l§dPartner\n§r§8Talk, memories, photos', icon: 'textures/ui/dbmon/btn_party' },
      { text: '§lSettings', icon: 'textures/ui/dbmon/btn_settings' },
    ]);
    if (c < 0) return;
    if (c === 0) await partyMenu(p);
    else if (c === 1) await pcMenu(p);
    else if (c === 2) await dexMenu(p);
    else if (c === 3) await bagMenu(p);
    else if (c === 4) await trainerCard(p);
    else if (c === 5) await guide(p);
    else if (c === 6) await journal(p);
    else if (c === 7) await partnerMenu(p);
    else if (c === 8) await settings(p);
  }
}

// ---------------------------------------------------------------------------------- party
function monButton(m: MonData, out: boolean) {
  const st = m.hp <= 0 ? ' §c[FNT]' : m.st ? ` §6[${m.st.toUpperCase()}]` : '';
  return { text: `${out ? '§e» ' : ''}${m.shiny ? '§e★ ' : ''}§f${displayName(m)} §7Lv.${m.lv}${st}\n§r§8HP ${m.hp}/${maxHp(m)} · ${SPECIES_BY_KEY[m.sp]?.types.join('/')}`, icon: ICON(m.sp) };
}

export async function partyMenu(p: Player) {
  for (;;) {
    const d = getData(p);
    if (!d.party.length) { await info(p, 'Party', 'You have no DBMon yet.'); return; }
    if (cobbleUI(p)) {
      const f = partyForm(d.party, { theme: themeOf(p), header: 'Party', activeUid: d.out });
      const s = await choose(p, f.title, '', f.buttons);
      if (s < 0 || s >= d.party.length) return;
      await partySummary(p, s);
      continue;
    }
    const btns = d.party.map((m) => monButton(m, m.uid === d.out));
    btns.push(BACK);
    const s = await choose(p, '§lParty', '§7Choose a DBMon.  §e»§7 = currently out', btns);
    if (s < 0 || s >= d.party.length) return;
    await monMenu(p, s);
  }
}

const TABS: SummaryTab[] = ['info', 'moves', 'stats'];
const FS = FORMS.summary;

/** Cobblemon-style summary of a party member with Info / Moves / Stats tabs and the party actions. */
export async function partySummary(p: Player, idx: number, tab: SummaryTab = 'info') {
  for (;;) {
    const d = getData(p);
    const m = d.party[idx];
    if (!m) return;
    const out = d.out === m.uid;
    const f = summaryForm(m, { theme: themeOf(p), tab, actions: [out ? 'Recall' : 'Send', 'Item', 'Name', idx === 0 ? '' : 'Lead', 'To PC'], canPrev: idx > 0, canNext: idx < d.party.length - 1 });
    const c = await choose(p, f.title, '', f.buttons);
    if (c < 0 || c === FS.close) return;
    if (c >= FS.tabs && c < FS.tabs + 3) { tab = TABS[c - FS.tabs]; continue; }
    if (c === FS.prev) { idx = Math.max(0, idx - 1); continue; }
    if (c === FS.next) { idx = Math.min(d.party.length - 1, idx + 1); continue; }
    const a = c - FS.actions;
    if (a === 0) {
      if (out) recall(p);
      else if (m.hp <= 0) actionbar(p, '§cIt has fainted and can\'t come out!');
      else sendOut(p, idx);
      hudRefresh(p);
    } else if (a === 1) await useItemOn(p, idx);
    else if (a === 2) {
      const n = await askText(p, 'Nickname', 'New nickname (empty = species name)', m.nick ?? '');
      if (n !== undefined) { const clean = n.replace(/§./g, '').trim().slice(0, 14); m.nick = clean || undefined; markDirty(p); refreshOut(p); hudRefresh(p); }
    } else if (a === 3 && idx > 0) { d.party.splice(idx, 1); d.party.unshift(m); idx = 0; markDirty(p); hudRefresh(p); }
    else if (a === 4) {
      if (d.party.length <= 1) { actionbar(p, '§cYou must keep at least one DBMon in your party.'); continue; }
      const box = findBoxWithRoom(p);
      if (box < 0) { actionbar(p, '§cYour PC is full!'); continue; }
      if (out) recall(p, true);
      const b = getBox(p, box); b.push(m); setBox(p, box, b);
      d.party.splice(idx, 1); markDirty(p); saveData(p); hudRefresh(p);
      msg(p, `§7${displayName(m)} was sent to PC Box ${box + 1}.`);
      return;
    }
    saveData(p);
  }
}

export async function monMenu(p: Player, idx: number) {
  if (cobbleUI(p)) return partySummary(p, idx);
  for (;;) {
    const d = getData(p);
    const m = d.party[idx];
    if (!m) return;
    const out = d.out === m.uid;
    const opts = [
      { text: '§lSummary', icon: 'textures/ui/dbmon/btn_dex' },
      { text: out ? '§lRecall' : '§lSend Out', icon: 'textures/ui/dbmon/btn_party' },
      { text: '§lUse Item', icon: 'textures/ui/dbmon/btn_bag' },
      { text: '§lMoves', icon: `textures/ui/dbmon/types/${SPECIES_BY_KEY[m.sp]?.types[0]}` },
      { text: '§lNickname', icon: 'textures/ui/dbmon/btn_settings' },
      { text: idx === 0 ? '§8Already leading' : '§lMake Leader', icon: 'textures/ui/dbmon/btn_card' },
      { text: '§lSend to PC', icon: 'textures/ui/dbmon/btn_pc' },
      BACK,
    ];
    const c = await choose(p, `${displayName(m)} §7Lv.${m.lv}`, summaryShort(m), opts);
    if (c < 0 || c === 7) return;
    if (c === 0) await info(p, `${displayName(m)}`, summaryFull(m));
    else if (c === 1) {
      if (out) recall(p);
      else if (m.hp <= 0) actionbar(p, '§cIt has fainted and can\'t come out!');
      else sendOut(p, idx);
      hudRefresh(p);
    } else if (c === 2) await useItemOn(p, idx);
    else if (c === 3) await info(p, 'Moves', m.mv.map((x) => { const mv = MOVE_BY_KEY[x.k]; return mv ? `${typeLabel(mv.type)} §l§f${mv.name}§r §7${titleCase(mv.cat)} · Pow ${mv.power || '-'} · Acc ${mv.acc || '∞'} · PP ${x.pp}/${moveMaxPp(x.k)}\n§8${mv.desc}` : x.k; }).join('\n\n'));
    else if (c === 4) {
      const n = await askText(p, 'Nickname', 'New nickname (empty = species name)', m.nick ?? '');
      if (n !== undefined) { const clean = n.replace(/§./g, '').trim().slice(0, 14); m.nick = clean || undefined; markDirty(p); refreshOut(p); }
    } else if (c === 5 && idx > 0) { d.party.splice(idx, 1); d.party.unshift(m); markDirty(p); hudRefresh(p); return; }
    else if (c === 6) {
      if (d.party.length <= 1) { actionbar(p, '§cYou must keep at least one DBMon in your party.'); continue; }
      const box = findBoxWithRoom(p);
      if (box < 0) { actionbar(p, '§cYour PC is full!'); continue; }
      if (out) recall(p, true);
      const b = getBox(p, box); b.push(m); setBox(p, box, b);
      d.party.splice(idx, 1); markDirty(p); saveData(p); hudRefresh(p);
      msg(p, `§7${displayName(m)} was sent to PC Box ${box + 1}.`);
      return;
    }
    saveData(p);
  }
}

function summaryShort(m: MonData) {
  const sp = SPECIES_BY_KEY[m.sp];
  return `${sp?.types.map(typeLabel).join(' ')}  §7HP §a${m.hp}/${maxHp(m)}${m.st ? ' §6' + m.st.toUpperCase() : ''}\n§7Ability: §f${abilityName(abilityOf(m))}   §7Nature: §f${NATURES[m.nat]?.name ?? '?'}`;
}
export function summaryFull(m: MonData) {
  const sp = SPECIES_BY_KEY[m.sp];
  const s = calcStats(m);
  const lo = xpForLevel(sp.growth, m.lv), hi = xpForLevel(sp.growth, m.lv + 1);
  const nat = NATURES[m.nat];
  const ab = abilityOf(m);
  const st = (k: keyof typeof s, n: string) => `§7${n}: §f${s[k]}${nat?.up === k ? ' §a▲' : nat?.down === k ? ' §c▼' : ''}`;
  return [
    `§l${sp.name}§r  §8#${String(sp.id).padStart(3, '0')}  ${m.shiny ? '§e★ Shiny' : ''}`,
    `${sp.types.map(typeLabel).join(' ')}   §7${['Male', 'Female', 'Genderless'][m.g] ?? ''}`,
    `§7Level §f${m.lv}§7   XP §f${m.xp - lo}/${hi - lo}§7 to next`,
    `§7Ability: §d${abilityName(ab)}§7 - ${ABILITIES[ab]?.desc ?? ''}`,
    `§7Nature: §f${nat?.name ?? '?'}   §7Friendship: §f${m.fr}`,
    '',
    `${st('hp', 'HP')}  ${st('atk', 'Attack')}  ${st('def', 'Defense')}`,
    `${st('sat', 'Arcana')}  ${st('sdf', 'Ward')}  ${st('spd', 'Speed')}`,
    `§8IVs ${m.iv.join('/')}  EVs ${m.ev.join('/')}`,
    '',
    `§7Caught in a §f${ITEM_BY_KEY[m.cap]?.name ?? 'Capsule'}§7 by §f${m.ot || '?'}`,
    `§8${sp.dex}`,
  ].join('\n');
}

function findBoxWithRoom(p: Player) { for (let i = 0; i < BOX_COUNT; i++) if (getBox(p, i).length < BOX_SIZE) return i; return -1; }

/** Use a bag item on a party mon (outside battle). */
export async function useItemOn(p: Player, idx: number, preselect?: string) {
  const d = getData(p);
  const m = d.party[idx];
  if (!m) return;
  const usable = ITEMS.filter((it) => ['medicine', 'berry', 'candy', 'crystal'].includes(it.cat) && countItem(p, it.key) > 0 && (!preselect || it.key === preselect));
  if (!usable.length) { actionbar(p, '§7You have no items that can be used on DBMon.'); return; }
  let it = usable[0];
  if (!preselect) {
    const s = await choose(p, `Use on ${displayName(m)}`, '', [...usable.map((x) => ({ text: `${x.name} §8x${countItem(p, x.key)}\n§r§8${x.desc.slice(0, 44)}`, icon: `textures/items/dbmon/${x.key}` })), BACK]);
    if (s < 0 || s >= usable.length) return;
    it = usable[s];
  }
  const mh = maxHp(m);
  let used = false;
  if (it.cat === 'crystal') {
    const to = canEvolve(m, { kind: 'item', item: it.key });
    if (!to) { actionbar(p, `§7${it.name} has no effect on ${displayName(m)}.`); return; }
    if (!consumeItem(p, it.key)) return;
    await evolveSequence(p, m, to, false);
    return;
  }
  if (it.revive) { if (m.hp > 0) { actionbar(p, '§7It isn\'t fainted.'); return; } m.hp = Math.max(1, Math.floor(mh * it.revive)); m.st = ''; used = true; }
  else {
    if (it.heal && m.hp > 0 && m.hp < mh) { m.hp = Math.min(mh, m.hp + it.heal); used = true; }
    if (it.cure && m.st) { m.st = ''; used = true; }
    if (it.pp) { for (const x of m.mv) { const mx = moveMaxPp(x.k); if (x.pp < mx) { x.pp = Math.min(mx, x.pp + it.pp); used = true; } } }
    if (it.friend) { m.fr = Math.min(255, m.fr + it.friend); used = true; }
    if (it.levels || it.xpgain) {
      if (m.lv >= 100) { actionbar(p, '§7Already at max level.'); return; }
      const sp = SPECIES_BY_KEY[m.sp];
      const amount = it.levels ? Math.max(1, xpForLevel(sp.growth, m.lv + 1) - m.xp) : it.xpgain!;
      if (!consumeItem(p, it.key)) return;
      const r = gainXp(m, amount);
      msg(p, `§b${displayName(m)}§f ${r.levelsGained.length ? `grew to §eLv.${m.lv}§f!` : `gained ${amount} XP.`}`);
      for (const k of r.newMoves) { if (r.learned.includes(k)) msg(p, `§b${displayName(m)}§f learned §a${MOVE_BY_KEY[k]?.name}§f!`); else await promptLearn(p, m, k); }
      markDirty(p); refreshOut(p); hudRefresh(p);
      if (r.evolveTo) await evolveSequence(p, m, r.evolveTo);
      return;
    }
  }
  if (!used) { actionbar(p, '§7It won\'t have any effect.'); return; }
  consumeItem(p, it.key);
  msg(p, `§fUsed ${it.name} on §b${displayName(m)}§f.`);
  if (it.friend && m.fr >= 220) { const to = canEvolve(m, { kind: 'friendship' }); if (to) await evolveSequence(p, m, to); }
  markDirty(p); refreshOut(p); hudRefresh(p);
}

// ---------------------------------------------------------------------------------- PC
export async function pcMenu(p: Player) {
  let box = 0;
  for (;;) {
    const d = getData(p);
    const mons = getBox(p, box);
    const btns = [
      { text: `§l◀ Box ${box === 0 ? BOX_COUNT : box}`, icon: 'textures/ui/dbmon/btn_back' },
      { text: `§l▶ Box ${box + 2 > BOX_COUNT ? 1 : box + 2}`, icon: 'textures/ui/dbmon/btn_next' },
      { text: `§lDeposit from party`, icon: 'textures/ui/dbmon/btn_party' },
      ...mons.map((m) => monButton(m, false)),
    ];
    const s = await choose(p, `§lPC Box ${box + 1}`, `§7${mons.length}/${BOX_SIZE} DBMon. Choose one to withdraw, view or release.`, btns);
    if (s < 0) return;
    if (s === 0) { box = (box + BOX_COUNT - 1) % BOX_COUNT; continue; }
    if (s === 1) { box = (box + 1) % BOX_COUNT; continue; }
    if (s === 2) {
      if (d.party.length <= 1) { actionbar(p, '§cKeep at least one DBMon in your party.'); continue; }
      if (mons.length >= BOX_SIZE) { actionbar(p, '§cThis box is full.'); continue; }
      const i = await choose(p, 'Deposit', '', [...d.party.map((m) => monButton(m, m.uid === d.out)), BACK]);
      if (i < 0 || i >= d.party.length) continue;
      const m = d.party[i];
      if (m.uid === d.out) recall(p, true);
      healFull(m);
      mons.push(m); setBox(p, box, mons); d.party.splice(i, 1); markDirty(p); saveData(p); hudRefresh(p);
      continue;
    }
    const mi = s - 3;
    const m = mons[mi];
    if (!m) continue;
    if (cobbleUI(p)) {
      let tab: SummaryTab = 'info';
      let act = -1;
      for (;;) {
        const f = summaryForm(m, { theme: themeOf(p), tab, actions: [d.party.length < 6 ? 'Take' : '', 'Release', '', '', ''], canPrev: false, canNext: false });
        const c = await choose(p, f.title, '', f.buttons);
        if (c >= FS.tabs && c < FS.tabs + 3) { tab = TABS[c - FS.tabs]; continue; }
        act = c - FS.actions;
        break;
      }
      if (act === 0 && d.party.length < 6) { mons.splice(mi, 1); setBox(p, box, mons); d.party.push(m); markDirty(p); saveData(p); hudRefresh(p); }
      else if (act === 1 && (await confirm(p, 'Release?', `Release ${displayName(m)} into the wild? This cannot be undone.`, 'Release', 'Keep'))) {
        mons.splice(mi, 1); setBox(p, box, mons); msg(p, `§7Bye bye, ${displayName(m)}!`);
      }
      continue;
    }
    const c = await choose(p, `${displayName(m)} §7Lv.${m.lv}`, summaryFull(m), [
      { text: d.party.length < 6 ? '§lWithdraw to party' : '§8Party is full', icon: 'textures/ui/dbmon/btn_party' },
      { text: '§cRelease', icon: 'textures/ui/dbmon/btn_run' },
      BACK,
    ]);
    if (c === 0 && d.party.length < 6) { mons.splice(mi, 1); setBox(p, box, mons); d.party.push(m); markDirty(p); saveData(p); hudRefresh(p); }
    else if (c === 1 && (await confirm(p, 'Release?', `Release ${displayName(m)} into the wild? This cannot be undone.`, 'Release', 'Keep'))) {
      mons.splice(mi, 1); setBox(p, box, mons); msg(p, `§7Bye bye, ${displayName(m)}!`);
    }
  }
}

// ---------------------------------------------------------------------------------- Dex
export async function dexMenu(p: Player) {
  const d = getData(p);
  let page = 0;
  const per = 20;
  for (;;) {
    const list = SPECIES.slice(page * per, page * per + per);
    const btns = [
      { text: '§l◀ Previous', icon: 'textures/ui/dbmon/btn_back' },
      { text: '§l▶ Next', icon: 'textures/ui/dbmon/btn_next' },
      ...list.map((s) => {
        const seen = hasBit(d.seen, s.id), caught = hasBit(d.caught, s.id);
        return { text: `§8#${String(s.id).padStart(3, '0')} ${caught ? '§a●§f ' + s.name : seen ? '§7○ ' + s.name : '§8???'}\n§r§8${seen ? s.types.join('/') : ''}`, icon: seen ? ICON(s.key) : 'textures/ui/dbmon/unknown' };
      }),
    ];
    const s = await choose(p, `§lDex §7(${countBits(d.caught)} caught / ${countBits(d.seen)} seen)`, `§7Species ${page * per + 1}-${page * per + list.length} of ${SPECIES.length}`, btns);
    if (s < 0) return;
    if (s === 0) { page = (page + Math.ceil(SPECIES.length / per) - 1) % Math.ceil(SPECIES.length / per); continue; }
    if (s === 1) { page = (page + 1) % Math.ceil(SPECIES.length / per); continue; }
    const sp = list[s - 2];
    if (!sp || !hasBit(d.seen, sp.id)) { actionbar(p, '§7Not seen yet.'); continue; }
    const caught = hasBit(d.caught, sp.id);
    const evo = sp.evolves.map((e) => `${SPECIES_BY_KEY[e.to]?.name} (${e.level ? 'Lv. ' + e.level : e.item ? ITEM_BY_KEY[e.item]?.name : 'friendship'})`).join(', ');
    const st = sp.stats;
    await info(p, `#${String(sp.id).padStart(3, '0')} ${sp.name}`, [
      `${sp.types.map(typeLabel).join(' ')}  §7${titleCase(sp.rarity)}`,
      `§f${sp.dex}`,
      '',
      `§7Height §f${sp.height} blocks§7  Weight §f${sp.weight} kg`,
      `§7Found in: §f${sp.habitats.map(titleCase).join(', ')}${sp.time !== 'any' ? ` §7(${sp.time} only)` : ''}`,
      caught ? `§7Base stats: §fHP ${st.hp} · Atk ${st.atk} · Def ${st.def} · Arc ${st.sat} · Ward ${st.sdf} · Spd ${st.spd}` : '§8Catch it to learn its stats.',
      caught ? `§7Abilities: §d${sp.abilities.map(abilityName).join(', ')}` : '',
      evo ? `§7Evolves into: §f${evo}` : '',
    ].join('\n'));
  }
}

// ---------------------------------------------------------------------------------- bag / card / guide
async function bagMenu(p: Player) {
  const b = bag(p);
  const keys = Object.keys(b).filter((k) => ITEM_BY_KEY[k]);
  if (!keys.length) { await info(p, 'Bag', 'Your bag is empty.\n\n§7Craft §fCapsules§7 (red dye, iron nuggets, a button, white dye) and §fTonics§7, or buy items from the Clerk in any DBMon Center.'); return; }
  const s = await choose(p, '§lBag', '§7Items are kept in your normal inventory.', [...keys.map((k) => ({ text: `${ITEM_BY_KEY[k].name} §8x${b[k]}\n§r§8${ITEM_BY_KEY[k].desc.slice(0, 44)}`, icon: `textures/items/dbmon/${k}` })), BACK]);
  if (s < 0 || s >= keys.length) return;
  const it = ITEM_BY_KEY[keys[s]];
  if (['medicine', 'berry', 'candy', 'crystal'].includes(it.cat)) {
    const d = getData(p);
    const t = await choose(p, `Use ${it.name} on...`, '', [...d.party.map((m) => monButton(m, false)), BACK]);
    if (t >= 0 && t < d.party.length) await useItemOn(p, t, it.key);
  } else await info(p, it.name, it.desc);
}

async function trainerCard(p: Player) {
  const d = getData(p);
  const badges = GYMS.map((g, i) => `${d.badges & (1 << i) ? '§6●' : '§8○'} §f${g.badge} §7- ${g.leader} (${titleCase(g.type)})`).join('\n');
  await info(p, `§lTrainer Card - ${p.name}`, [
    `§eCoins: §f${d.coins}`,
    `§7Dex: §f${countBits(d.caught)}§7 caught, §f${countBits(d.seen)}§7 seen of ${SPECIES.length}`,
    `§7Battles: §f${d.steps}§7   Caught total: §f${d.caughtCount}`,
    `§7Starter: §f${SPECIES_BY_KEY[d.starter]?.name ?? '-'}`,
    '',
    `§lBadges ${badgeCount(d)}/8`,
    badges,
    '',
    `§7Elite Council: §f${d.elite}/4   §7Champion titles: §f${d.champion}`,
  ].join('\n'));
}

function dirText(p: Player, x: number, z: number) {
  const dx = x - p.location.x, dz = z - p.location.z;
  const distv = Math.round(Math.hypot(dx, dz));
  const ang = (Math.atan2(dx, -dz) * 180) / Math.PI; // 0 = north (-z)
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return `${distv} blocks ${dirs[Math.round(((ang + 360) % 360) / 45) % 8]} (x ${Math.round(x)}, z ${Math.round(z)})`;
}

export async function guide(p: Player) {
  const d = getData(p);
  const sp = world.getDefaultSpawnLocation();
  const next = GYMS.findIndex((_, i) => !(d.badges & (1 << i)));
  const lines: string[] = [];
  const sg = storyGoalText(p);
  if (sg) lines.push(`§e► Story: §r${sg}`, '');
  if (!d.starter) lines.push(`§e► Visit Professor Ada Quill's lab: ${dirText(p, sp.x + 8, sp.z + 8)}`);
  else if (next >= 0) {
    const g = GYMS[next];
    const loc = gymLocation(next);
    lines.push(`§e► Next: ${g.gym} (${titleCase(g.type)} type, Lv. ~${g.levels[1]})\n  Leader ${g.leader}: ${dirText(p, loc.x, loc.z)}`);
  } else {
    const loc = leagueLocation();
    lines.push(`§e► All 8 badges! Challenge the DBMon League: ${dirText(p, loc.x, loc.z)}`);
  }
  lines.push('', '§lGyms');
  GYMS.forEach((g, i) => { const l = gymLocation(i); lines.push(`${d.badges & (1 << i) ? '§6●' : '§8○'} §f${g.gym} §7(${titleCase(g.type)}) - ${dirText(p, l.x, l.z)}`); });
  const ll = leagueLocation();
  lines.push(`§d◆ §fDBMon League §7- ${dirText(p, ll.x, ll.z)}`);
  const gv = nearestGrove(p.location);
  if (gv) lines.push(`§a● §f${groveName(gv)} §7(Dreamroot Grove: rare DBMon, more shinies) - ${dirText(p, gv.cx, gv.cz)}`);
  lines.push('', '§lHow to play', '§7• Hit or interact with a wild DBMon to battle it.', '§7• Throw Capsules (use the item) at wild DBMon to catch them. Weaken them first!', '§7• Sneak + interact with your DBMon for its menu; interact to ride big ones.', '§7• Healing Stations & Medics restore your team. Clerks sell items.', '§7• Route trainers challenge you on sight. Gym Leaders give badges.', '§7• Use the DBMon Pad (or /dbmon:pad) any time.');
  await info(p, '§lGuide & Map', lines.join('\n'));
}

async function settings(p: Player) {
  const d = getData(p);
  const f = new ModalFormData().title('Settings')
    .toggle('Cinematic battle camera', { defaultValue: d.cam })
    .toggle('Show party HUD', { defaultValue: d.hud })
    .dropdown('Interface style', ['DBMon screens (Cobblemon-style)', 'Classic menus'], { defaultValueIndex: d.ui === 'k' ? 1 : 0 })
    .dropdown('Theme', ['Light', 'Dark'], { defaultValueIndex: d.theme === 'd' ? 1 : 0 });
  const r = await askModal(p, f);
  if (!r) return;
  d.cam = !!r[0];
  d.hud = !!r[1];
  d.ui = r[2] === 1 ? 'k' : 'c';
  d.theme = r[3] === 1 ? 'd' : 'l';
  markDirty(p); saveData(p); hudRefresh(p);
}

