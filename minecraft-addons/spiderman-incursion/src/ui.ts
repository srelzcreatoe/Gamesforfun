import { Player, system } from '@minecraft/server';
import { ActionFormData, FormCancelationReason } from '@minecraft/server-ui';
import { data, reset, save } from './data';
import { battleStatus, beginBattle, inBattle } from './battleworld';
import { buildCity, cityStatus, exitCity, inCity, openRiftNear } from './incursion';
import { ABILITIES, abilityShown, ensureAbilities, setAbilityShown, layout, slotOf, TOGGLE_SLOT } from './abilities';
import { activeCrime, radarBlips, radarGrid, relDir, startCrime } from './crimes';
import {
  cooldown, GADGETS, gadgetUnlocked, resetCooldowns, selectedGadget, selectedSym, selectGadget, SUIT_POWERS, SYM_POWERS,
  symbioteReady,
} from './kit';
import {
  BRANCHES, Branch, canLearn, hasMod, hasSkill, MOD_SLOTS, MODS, modUnlocked, SKILLS, skillPoints,
} from './perks';
import { grantPowers, STAGE_NAMES } from './mutation';
import { resetCalibration } from './powers';
import { MAX_LEVEL, MAX_RANK, rank, respec, spend, statEffect, STATS, totalSpent, xpToNext } from './stats';
import { abandonSaga, completeAll, currentObjective, Saga, SAGAS, skipObjective, startSaga, unlocked } from './story';
import { emptyLocker, equipFromInventory, giveReward, giveSuit, lockerCount, ownedSuits, SUIT_BY_ID, SuitId, SUITS, suitPieces, symActive, worn } from './suits';
import { G, segBar } from './hud';
import { countItem, psound, safe, takeItem, tell } from './util';
import { resetSidebarClaim } from './sidebar';

/** Where an ability sits right now, for menu text: "slot 4", "put away" or "not in your hotbar". */
function at(p: Player, key: string): string {
  const d = data(p);
  const n = slotOf(p, d, key);
  if (n !== undefined) return `slot ${n + 1}`;
  if (d.powers && !d.abilitiesOpen) return 'put away: tap slot 9 to bring it back';
  return 'not in your hotbar';
}


/** Hidden formatting-code tag: the resource pack's server_form.json themes any form whose title has it. */
export const TAG = '§s§p§d§r';
/** Second tag: lay the buttons out as the radial Spider Wheel (exactly 8 buttons). */
export const WHEEL = '§w§h§e§l';
const ICON = 'textures/spidey/ui/icons/';
const MENU = 'textures/spidey/ui/menu/';

class Menu {
  private form = new ActionFormData();
  private actions: (() => void)[] = [];
  constructor(title: string, wheel = false) {
    this.form.title(TAG + (wheel ? WHEEL : '') + title);
  }
  body(text: string) {
    this.form.body(text);
    return this;
  }
  button(text: string, icon: string | undefined, fn: () => void) {
    this.form.button(text, icon);
    this.actions.push(fn);
    return this;
  }
  show(p: Player, tries = 0) {
    this.form.show(p).then((r) => {
      if (r.canceled) {
        if (r.cancelationReason === FormCancelationReason.UserBusy && tries < 20) {
          system.runTimeout(() => this.show(p, tries + 1), 10);
        }
        return;
      }
      const fn = this.actions[r.selection ?? -1];
      if (fn) system.run(() => safe(fn));
    }).catch(() => undefined);
  }
}

let riftCooldown = new Map<string, number>();

/** Button descriptions get two short lines in the menu tiles: cut long ones at a word. */
function brief(text: string, max = 62): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 12)).replace(/[ ,:;.]+$/, '') + '...';
}

function homeLines(p: Player): string[] {
  const d = data(p);
  const w = worn(p);
  const suit = w.full ? SUIT_BY_ID[w.full] : undefined;
  const o = currentObjective(d);
  const saga = SAGAS.find((x) => x.id === d.saga);
  const lines = [badge(p)];
  lines.push(`§7${STAGE_NAMES[d.hormone]}${suit ? ` · ${suit.color}${suit.name}` : ''}`);
  if (d.hormone >= 2) lines.push(`§dDNA ${segBar(d.instability / 100, G.purple, 10)}`);
  if (w.full === 'black' && d.corruption < 100) lines.push(`§5BOND ${segBar(d.corruption / 100, G.purple, 10)} §7${Math.floor(d.corruption)}%`);
  if (saga && o) lines.push(`§6Saga ${saga.id}: §f${o.text} §7(${Math.floor(d.prog)}/${o.goal})`);
  const c = activeCrime(p);
  if (c) lines.push(`§c\uE629 CRIME: §f${c.kind} ${c.threatName} §f${c.dist}m ${c.rel}`);
  return lines;
}

/** The level badge line at the top of every menu: level, stat points and skill points. */
function badge(p: Player): string {
  const d = data(p);
  if (!d.powers) return '§8No powers yet - use Quick Start or play Saga 1';
  const pts = d.hero.points;
  const sp = skillPoints(d);
  return `§b§lLV ${d.hero.level}§r  §e\uE623 ${pts} stat point${pts === 1 ? '' : 's'}  §a\uE622 ${sp} skill point${sp === 1 ? '' : 's'}`;
}

function riftOpen(p: Player): boolean {
  const d = data(p);
  return inCity(p) || inBattle(p) || d.done.includes(4) || d.settings.unlockAll || (d.saga === 4 && d.obj >= 1);
}

/** The Spider Wheel: eight big buttons around the centre. Sneak + use the wheel for the full list menu. */
export function openWheel(p: Player) {
  psound(p, 'spidey.ui_open', 0.6, 1);
  const d = data(p);
  const pts = d.hero.points;
  const sp = skillPoints(d);
  const m = new Menu('SPIDER WHEEL', true).body(homeLines(p).join('\n'));
  if (d.powers) m.button(`Stats${pts ? ` §e(${pts})` : ''}`, ICON + 'upgrade', () => openUpgrades(p));
  else m.button('§eQuick Start', ICON + 'play', () => quickStart(p));
  m.button(`Skills${d.powers && sp ? ` §a(${sp})` : ''}`, MENU + 'b_fighter', () => openSkills(p));
  m.button('Suits', 'textures/spidey/items/bnd_mask', () => openSuits(p));
  m.button('Gadgets', MENU + 'g_bomb', () => openGadgets(p));
  m.button('Sagas', ICON + 'sagas', () => openSagas(p));
  m.button(activeCrime(p) ? '§cRadar §l!' : 'Radar', MENU + 'm_reflex', () => openCrimes(p));
  m.button(riftOpen(p) ? 'Rift Travel' : 'Records', ICON + (riftOpen(p) ? 'rift' : 'stats'),
    () => (riftOpen(p) ? openRift(p) : openStats(p)));
  m.button('More', ICON + 'guide', () => openHome(p));
  m.show(p);
}

/** The full menu as a list (everything, with room for text). */
export function openHome(p: Player) {
  psound(p, 'spidey.ui_open', 0.6, 1);
  const d = data(p);
  const o = currentObjective(d);
  const saga = SAGAS.find((x) => x.id === d.saga);
  const lines = [`§fHey, §e${p.name}§f.`, ...homeLines(p)];
  if (saga && o) lines.push(`§8${o.hint}`);
  else lines.push('§7No active saga. Open §fSagas§7 to start a story.');
  const m = new Menu('SPIDER-OS').body(lines.join('\n'));
  if (!d.powers) m.button('§eQuick Start\n§7Skip the origin, get powers now', ICON + 'play', () => quickStart(p));
  if (d.powers) {
    const pts = d.hero.points;
    m.button(`Stats${pts ? ` §6(${pts} point${pts === 1 ? '' : 's'})` : ''}\n§7Strength, Durability, Health, Speed...`,
      ICON + 'upgrade', () => openUpgrades(p));
    m.button(`Skills${skillPoints(d) ? ` §a(${skillPoints(d)})` : ''}\n§7Fighter, Tech and Traversal trees`, MENU + 'b_fighter',
      () => openSkills(p));
  }
  m.button('Suits\n§7Suits, suit mods, suit powers', 'textures/spidey/items/bnd_mask', () => openSuits(p));
  m.button('Gadgets\n§7Pick the gadget Web Gadgets fires', MENU + 'g_bomb', () => openGadgets(p));
  m.button('Symbiote\n§7Tendril powers and Venom Rage', 'textures/spidey/items/ab_symbiote', () => openSymbiote(p));
  m.button('Abilities\n§7Your hotbar abilities', 'textures/spidey/items/ab_swing', () => openAbilities(p));
  m.button('Sagas\n§7Stories & objectives', ICON + 'sagas', () => openSagas(p));
  m.button(`${activeCrime(p) ? '§c' : ''}Crime Radar\n§7Crimes and henchmen near you`, MENU + 'm_reflex', () => openCrimes(p));
  m.button('Moves & Controls\n§7Swinging, combat, gadgets', ICON + 'powers', () => openPowers(p));
  if (riftOpen(p)) m.button('Multiverse Rift\n§7Travel between Earths', ICON + 'rift', () => openRift(p));
  m.button('Records\n§7Your hero stats so far', ICON + 'stats', () => openStats(p));
  m.button('Settings', ICON + 'settings', () => openSettings(p));
  m.button('Spider Wheel', ICON + 'back', () => openWheel(p));
  m.show(p);
}

// ------------------------------------------------------------------ skills
function openSkills(p: Player) {
  const d = data(p);
  if (!d.powers) return noPowers(p, 'SKILLS');
  const lines = [badge(p), '',
    '§7Skill points come from levels (1 each) and finished sagas (2 each). Each tree goes from the top down:',
    '§7learn a skill to open the next one.'];
  const m = new Menu('SKILLS').body(lines.join('\n'));
  for (const b of BRANCHES) {
    const list = SKILLS.filter((k) => k.branch === b.id);
    const got = list.filter((k) => hasSkill(d, k.id)).length;
    m.button(`${b.color}§l${b.name.toUpperCase()}§r  §f${got}§7/${list.length}\n§7${b.blurb}`, MENU + 'b_' + b.id,
      () => openBranch(p, b.id));
  }
  m.button('Back', ICON + 'back', () => openWheel(p));
  m.show(p);
}

function openBranch(p: Player, branch: Branch) {
  const d = data(p);
  const b = BRANCHES.find((x) => x.id === branch)!;
  const list = SKILLS.filter((k) => k.branch === branch).sort((a, c) => a.tier - c.tier);
  const lines = [badge(p), '', `${b.color}§l${b.name.toUpperCase()} TREE§r`, `§7${b.blurb}`, ''];
  for (const k of list) {
    const mark = hasSkill(d, k.id) ? '§a\u2714' : canLearn(d, k).ok ? '§e\u25B6' : '§8\u25CB';
    lines.push(`${mark} §f${k.name}§7 - ${k.desc}`);
  }
  const m = new Menu(b.name.toUpperCase() + ' SKILLS').body(lines.join('\n'));
  for (const k of list) {
    const c = canLearn(d, k);
    const state = hasSkill(d, k.id) ? '§aLEARNED' : c.ok ? '§eLEARN · 1 point' : c.why === 'No skill points' ? '§8NO POINTS' : '§8LOCKED';
    m.button(`§l${k.name}§r  ${state}\n§7${brief(k.desc)}`, hasSkill(d, k.id) || c.ok ? MENU + 'b_' + branch : ICON + 'lock', () => {
      const now = canLearn(data(p), k);
      if (now.ok) {
        data(p).skills.push(k.id);
        save(p);
        psound(p, 'spidey.levelup', 0.7, 1.2);
        tell(p, `§aSkill learned: §f${k.name}§7 - ${k.desc}`);
      } else if (!hasSkill(d, k.id)) {
        psound(p, 'note.bass', 0.6, 0.8);
      }
      openBranch(p, branch);
    });
  }
  m.button('Back', ICON + 'back', () => openSkills(p));
  m.show(p);
}

// ------------------------------------------------------------------ suits, mods, suit powers
function suitHow(id: string): string {
  const fab = FAB_COST[id] ? ` Or ${FAB_COST[id]} Suit Tokens.` : '';
  switch (id) {
    case 'homemade': return 'Craft it, or use Quick Start.' + fab;
    case 'classic': return 'Saga 1 reward, or craft it.' + fab;
    case 'black': return 'Saga 2: bond with the symbiote. It only comes from the meteor.';
    case 'bnd': return 'Saga 3 reward, or craft it.' + fab;
    case 'amazing': return 'Saga 5 reward, or craft it with an Overcharged Core.' + fab;
    case 'antivenom': return 'Craft it with an Echo Cure and a Symbiote Sample.' + fab;
    case 'integrated': return 'Saga 5 reward, or craft it with Goblin Tech.' + fab;
    case 'doombreaker': return 'Saga 6 reward, or craft it with Latverian Alloy from Doombots.' + fab;
    case 'cosmic': return 'Saga 7 reward, or craft it with Cosmic Shards from Battleworld.' + fab;
    default: return 'Saga 4 reward, or craft it.' + fab;
  }
}

/** Suit Fabricator: every suit but the living symbiote can be built from Suit Tokens. */
const FAB_COST: Record<string, number> = {
  homemade: 2, classic: 4, bnd: 6, amazing: 6, antivenom: 8, multiverse: 10, integrated: 10,
  doombreaker: 14, cosmic: 18,
};
const TOKEN = 'spidey:suit_token';

function fabricate(p: Player, id: SuitId) {
  const cost = FAB_COST[id];
  if (!cost) return;
  const have = countItem(p, TOKEN);
  if (have < cost) {
    tell(p, `§7You need §e${cost} Suit Tokens§7 (you have ${have}). Stop crimes, open backpacks and finish sagas to earn them.`);
    return;
  }
  takeItem(p, TOKEN, cost);
  giveSuit(p, id);
  psound(p, 'spidey.levelup', 1, 1.1);
  psound(p, 'spidey.servo', 0.8, 1.2);
  tell(p, `§aFabricated: ${SUIT_BY_ID[id].color}§l${SUIT_BY_ID[id].name}§r§a. Tap Equip to put it on.`);
}

function openSuits(p: Player) {
  const d = data(p);
  const w = worn(p);
  const owned = ownedSuits(p);
  const parts = suitPieces(p);
  const cur = w.full ? SUIT_BY_ID[w.full] : undefined;
  const lines = [badge(p), ''];
  if (cur) {
    const sp = SUIT_POWERS[cur.id];
    lines.push(`§7EQUIPPED: ${cur.color}§l${cur.name}§r`, `§f${cur.blurb}`, `§7Perks: §a${cur.perks.join('§7, §a')}`,
      `§6Suit Power: §f${sp.name}§7 - ${sp.desc}`);
  } else {
    lines.push('§7No full suit on. Wear all four pieces of one suit for its perks and its §6Suit Power§7.');
  }
  const mods = d.mods.map((id) => MODS.find((x) => x.id === id)?.name).filter(Boolean);
  lines.push('', `§bSuit mods (${mods.length}/${MOD_SLOTS}): §f${mods.length ? mods.join(', ') : 'none'}`);
  const m = new Menu('SUITS').body(lines.join('\n'));
  m.button(`§bSuit Mods§r  §f${mods.length}§7/${MOD_SLOTS}\n§7Two passive perks for any suit`, MENU + 'm_heavy', () => openMods(p));
  const kept = lockerCount(p);
  if (kept) m.button(`§6Locker§r  §f${kept}§7 ${kept === 1 ? 'item' : 'items'}\n§7Rewards kept safe: take out all that fits`, 'textures/spidey/items/suit_token', () => {
    const n = emptyLocker(p);
    const left = lockerCount(p);
    psound(p, 'armor.equip_leather', 1, 1.1);
    tell(p, n ? `§aTook ${n} out of the locker.${left ? ` §7${left} more will fit once you make room.` : ''}` : '§7Your inventory is full. Make room first; nothing in the locker gets lost.');
  });
  m.button('§6Suit Powers\n§7The special move of each suit', 'textures/spidey/items/ab_power', () => openSuitPowers(p));
  for (const s of SUITS) {
    const have = owned.includes(s.id);
    const on = w.full === s.id;
    const state = on ? '§aEQUIPPED' : have ? '§fREADY' : parts[s.id] ? `§e${parts[s.id]}/4 PIECES` : '§8LOCKED';
    m.button(`${have ? s.color : '§8'}§l${s.name}§r  ${state}\n§7${have ? s.perks.slice(0, 2).join(', ') : suitHow(s.id)}`,
      have ? `textures/spidey/items/${s.id}_mask` : ICON + 'lock', () => openSuit(p, s.id));
  }
  m.button('Back', ICON + 'back', () => openWheel(p));
  m.show(p);
}

function openSuit(p: Player, id: SuitId) {
  const s = SUIT_BY_ID[id];
  const have = ownedSuits(p).includes(id);
  const on = worn(p).full === id;
  const sp = SUIT_POWERS[id];
  const m = new Menu(s.name.toUpperCase()).body([
    `${s.color}§l${s.name}§r  ${on ? '§aEQUIPPED' : have ? '§fREADY' : '§8LOCKED'}`,
    `§f${s.blurb}`, '', `§7Perks: §a${s.perks.join('§7, §a')}`,
    `§6Suit Power: §f${sp.name}§7 (${Math.round(sp.cd / 20)}s) - ${sp.desc}`,
    '', have ? '§7Tap Equip to suit up.' : `§8${suitHow(id)}`,
  ].join('\n'));
  const cost = FAB_COST[id];
  if (cost) {
    const tokens = countItem(p, TOKEN);
    m.button(`§eFabricate§r  §f${tokens}§7/${cost} tokens\n§7Build a new set from Suit Tokens`,
      'textures/spidey/items/suit_token', () => fabricate(p, id));
  }
  if (have && !on) {
    m.button('§aEquip', ICON + 'check', () => {
      const n = equipFromInventory(p, id);
      psound(p, 'armor.equip_leather', 1, 1);
      tell(p, n === 4 ? `§fSuited up: ${s.color}${s.name}§f. Suit Power: §6${sp.name}§f (Suit Power ability in your hotbar).` :
        `§7Equipped ${n}/4 pieces of the ${s.name}. Make room in your inventory for what you're wearing, then try again.`);
    });
  }
  m.button('Back', ICON + 'back', () => openSuits(p));
  m.show(p);
}

function openMods(p: Player) {
  const d = data(p);
  if (!d.powers) return noPowers(p, 'SUIT MODS');
  const lines = [badge(p), '', `§bSuit mods work with every suit. Equip up to ${MOD_SLOTS}. New mods unlock as you level up.`];
  const m = new Menu('SUIT MODS').body(lines.join('\n'));
  for (const mod of MODS) {
    const open = modUnlocked(d, mod) || d.settings.unlockAll;
    const on = hasMod(d, mod.id);
    const state = on ? '§aEQUIPPED' : open ? '§fREADY' : `§8LOCKED · LV ${mod.level}`;
    m.button(`§l${mod.name}§r  ${state}\n§7${brief(mod.desc)}`, open ? mod.icon : ICON + 'lock', () => {
      const dd = data(p);
      if (on) {
        dd.mods = dd.mods.filter((x) => x !== mod.id);
        psound(p, 'random.click', 0.6, 0.9);
      } else if (open) {
        if (dd.mods.length >= MOD_SLOTS) {
          const out = dd.mods.shift();
          tell(p, `§7Swapped out §f${MODS.find((x) => x.id === out)?.name}§7.`);
        }
        dd.mods.push(mod.id);
        psound(p, 'armor.equip_iron', 0.8, 1.3);
      } else {
        psound(p, 'note.bass', 0.6, 0.8);
      }
      save(p);
      openMods(p);
    });
  }
  m.button('Back', ICON + 'back', () => openSuits(p));
  m.show(p);
}

function openSuitPowers(p: Player) {
  const owned = ownedSuits(p);
  const full = worn(p).full;
  const lines = ['§6Every suit has its own Suit Power. Wear the full suit, then use the §fSuit Power§6 ability in your hotbar.', ''];
  for (const s of SUITS) {
    const sp = SUIT_POWERS[s.id];
    const cd = cooldown(p, 'p:' + s.id);
    const st = full === s.id ? (cd.left ? `§7${cd.left}s` : '§aREADY') : owned.includes(s.id) ? '§7suit owned' : '§8locked';
    lines.push(`${s.color}§l${sp.name}§r §8(${s.name}) ${st}`, `§7  ${sp.desc}`);
  }
  new Menu('SUIT POWERS').body(lines.join('\n')).button('Back', ICON + 'back', () => openSuits(p)).show(p);
}

// ------------------------------------------------------------------ gadgets
const GADGET_ICON = (id: string) => MENU + 'g_' + id;

function openGadgets(p: Player) {
  const d = data(p);
  if (!d.powers) return noPowers(p, 'GADGETS');
  const sel = selectedGadget(d);
  const lines = [badge(p), '', `§eSelected: §f§l${sel.name}§r`, `§7${sel.desc}`, '',
    `§7Use §fWeb Gadgets§7 (${at(p, 'gadgets')}) to fire the selected gadget. §fSneak + use§7 cycles through them.`,
    '§7Web Power stat makes gadgets recharge faster.'];
  const m = new Menu('GADGETS').body(lines.join('\n'));
  for (const g of GADGETS) {
    const open = gadgetUnlocked(d, g);
    const cd = cooldown(p, 'g:' + g.id);
    const state = !open ? `§8LOCKED · LV ${g.level}` : g.id === sel.id ? '§aSELECTED' : cd.left ? `§7${cd.left}s` : '§fREADY';
    m.button(`§l${g.name}§r  ${state}\n§7${brief(g.desc)}`, open ? GADGET_ICON(g.id) : ICON + 'lock', () => {
      if (open) {
        selectGadget(p, g.id);
        psound(p, 'random.click', 0.7, 1.4);
        tell(p, `§eGadget: §f${g.name}§7 - fire it with Web Gadgets (${at(p, 'gadgets')}).`);
      } else {
        psound(p, 'note.bass', 0.6, 0.8);
      }
      openGadgets(p);
    });
  }
  m.button('Back', ICON + 'back', () => openWheel(p));
  m.show(p);
}

// ------------------------------------------------------------------ symbiote
function openSymbiote(p: Player) {
  const d = data(p);
  const bonded = symbioteReady(p, d);
  const sel = selectedSym(d);
  const lines = [badge(p), ''];
  if (bonded) {
    lines.push(`§5Symbiote power: §f§l${sel.name}§r`, `§7${sel.desc}`, '',
      `§7Use §fSymbiote§7 (${at(p, 'symbiote')}). §fSneak + use§7 cycles powers.`,
      d.corruption >= 100 ? '§5§lFULLY BONDED§r§7 - no more darkness. A ringing bell still tears it off.'
        : `§5Bond ${segBar(d.corruption / 100, G.purple, 14)} §f${Math.floor(d.corruption)}%§7 - darkness comes and goes until it is complete.`);
  } else {
    lines.push('§8Nothing answers.§7 Symbiote powers work only while you wear the §ffull Symbiote Suit§7 ' +
      '(mask, chest, legs, boots). Find it in Saga 2 (Back in Black).');
  }
  const m = new Menu('SYMBIOTE').body(lines.join('\n'));
  for (const s of SYM_POWERS) {
    const cd = cooldown(p, 's:' + s.id);
    const state = !bonded ? '§8LOCKED' : s.id === sel.id ? '§aSELECTED' : cd.left ? `§7${cd.left}s` : '§fREADY';
    m.button(`§5§l${s.name}§r  ${state}\n§7${brief(s.desc)}`, bonded ? MENU + 's_' + s.id : ICON + 'lock', () => {
      if (bonded) {
        data(p).symPower = s.id;
        save(p);
        psound(p, 'spidey.symbiote', 0.5, 1.4);
      }
      openSymbiote(p);
    });
  }
  m.button('Back', ICON + 'back', () => openHome(p));
  m.show(p);
}

// ------------------------------------------------------------------ crime radar
/** The phone's crime radar: a live map (up = where you look), the crime, its crew and their tiers. */
function openCrimes(p: Player) {
  const d = data(p);
  const c = activeCrime(p);
  const blips = radarBlips(p, 64);
  const grid = radarGrid(p, blips);
  const lines = [badge(p), ''];
  if (c) {
    lines.push(`§c\uE629 §l${c.kind.toUpperCase()}§r §7· ${c.threatName}§7 threat`);
    lines.push(`§f${c.dist}m ${c.rel} §7(${c.dir}) · §f${c.left}/${c.total}§7 left · §f${c.secs}s`);
    lines.push(`§8${c.blurb}`);
  } else {
    lines.push('§7No crime right now. Scanning the streets...');
  }
  lines.push('', ...grid.lines);
  lines.push(`§a■§7 you  §c■§7 crew  §6■§7 others  §8(1 square = ${grid.scale}m)`);
  if (blips.length) {
    lines.push('', '§fHENCHMEN');
    for (const b of blips.slice(0, 6)) lines.push(`${b.crime ? '§c●' : '§6●'} ${b.label} §7${b.dist}m ${relDir(p, b.e.location)}`);
    if (blips.length > 6) lines.push(`§8+${blips.length - 6} more`);
  }
  lines.push('', `§7Crimes stopped: §f${d.stats.crimes}  §7Random crimes: ${d.settings.crimes ? '§aON' : '§cOFF'}`);
  lines.push('§8Tiers: §7Rookie §aVeteran §6Elite §dEnhanced');
  const m = new Menu('CRIME RADAR').body(lines.join('\n'));
  m.button('Refresh\n§7Update the radar', ICON + 'stats', () => openCrimes(p));
  if (!c && d.powers) {
    m.button('Find a crime now\n§7Start one nearby', MENU + 'm_reflex', () => {
      if (!startCrime(p)) tell(p, '§7No crime could start here. Try in an open area in the Overworld.');
    });
  }
  m.button(`Random crimes: ${d.settings.crimes ? '§aON' : '§cOFF'}\n§7Toggle crimes starting by themselves`,
    ICON + (d.settings.crimes ? 'check' : 'close'), () => {
      data(p).settings.crimes = !data(p).settings.crimes;
      save(p);
      openCrimes(p);
    });
  m.button('Back', ICON + 'back', () => openHome(p));
  m.show(p);
}

function noPowers(p: Player, title: string) {
  new Menu(title).body('§cNo powers yet.§7 Get bitten by the Altered Spider (Saga 1) or use Quick Start.')
    .button('§eQuick Start', ICON + 'play', () => quickStart(p))
    .button('Back', ICON + 'back', () => openWheel(p)).show(p);
}

/** Every ability, what it does, and whether its item sits in the hotbar. */
export function openAbilities(p: Player) {
  const d = data(p);
  const m = new Menu('ABILITIES').body(d.powers
    ? '§7Your abilities live in your hotbar, locked in place (red corner) and kept when you die. Tap one to ' +
      'read how it works or to take it off the hotbar.'
    : '§cNo powers yet.§7 Get bitten by the Altered Spider (Sagas) or use Quick Start, and every ability appears in ' +
      'your hotbar.');
  for (const a of ABILITIES) {
    if (a.key === 'wheel') continue;
    const have = a.owned(d, p);
    const on = abilityShown(d, a.key);
    const state = !have ? '§8LOCKED' : on ? '§aIN HOTBAR' : '§7HIDDEN';
    m.button(`${a.color}§l${a.name}§r  ${state}\n§7${a.short}`, `textures/spidey/items/${a.ids[0].slice(7)}`, () => {
      const page = new Menu(a.name.toUpperCase()).body([`${a.color}§l${a.name}§r`, ...a.lore.slice(1),
        '', have ? (on ? `§aIn your hotbar: ${at(p, a.key)}.` : '§7Hidden from your hotbar.') :
          a.key === 'symbiote' ? '§8Unlocks when you bond with the symbiote (Saga 2).' : '§8Unlocks with your powers.'].join('\n'));
      if (have && a.optional) {
        page.button(on ? 'Take it off my hotbar' : 'Put it back in my hotbar', ICON + (on ? 'close' : 'check'), () => {
          setAbilityShown(p, a.key, !on);
          openAbilities(p);
        });
      }
      page.button('Back', ICON + 'back', () => openAbilities(p)).show(p);
    });
  }
  m.button('Back', ICON + 'back', () => openWheel(p));
  m.show(p);
}

function quickStart(p: Player) {
  grantPowers(p, 'skip');
  giveReward(p, 'spidey:web_shooter');
  ensureAbilities(p);
  const d = data(p);
  if (!d.done.includes(1)) d.done.push(1);
  if (d.saga === 1) abandonSaga(p);
  save(p);
  tell(p, '§fOrigin skipped: powers, every ability, Web Shooters and the Homemade Suit are yours. §eSagas 2, 3 and 4§f are open; each later one opens when the one before it is done.');
}

function sagaState(p: Player, s: Saga): { label: string; icon: string } {
  const d = data(p);
  if (d.saga === s.id) return { label: '§e▶ IN PROGRESS', icon: ICON + 'play' };
  if (d.done.includes(s.id)) return { label: '§a✔ COMPLETE', icon: ICON + 'check' };
  if (!unlocked(d, s)) return { label: '§8LOCKED', icon: ICON + 'lock' };
  return { label: '§7Available', icon: s.icon };
}

export function openSagas(p: Player) {
  const m = new Menu('SAGAS').body('§7Seven stories, one Spider-Man. They tell one long tale: play them in order the first time.');
  for (const s of SAGAS) {
    const st = sagaState(p, s);
    m.button(`§l${s.id}. ${s.title}§r\n${st.label} §8· ${s.tag}`, st.icon, () => openSaga(p, s));
  }
  m.button('Back', ICON + 'back', () => openWheel(p));
  m.show(p);
}

function openSaga(p: Player, s: Saga) {
  const d = data(p);
  const active = d.saga === s.id;
  const lines = [`§f${s.intro}`, ''];
  s.objectives.forEach((o, i) => {
    let mark = '§8○';
    if (d.done.includes(s.id) && !active) mark = '§a✔';
    if (active && i < d.obj) mark = '§a✔';
    if (active && i === d.obj) mark = '§e▶';
    const prog = active && i === d.obj && o.goal > 1 ? ` §7(${Math.floor(d.prog)}/${o.goal})` : '';
    lines.push(`${mark} §f${o.text}${prog}`);
  });
  lines.push('', `§6Reward: §f${s.reward}`);
  const m = new Menu(s.title.toUpperCase()).body(lines.join('\n'));
  if (!unlocked(d, s)) {
    const need = SAGAS.find((x) => s.requires.includes(x.id) && !d.done.includes(x.id));
    m.button(`§8Locked\n§7Finish "${need?.title ?? 'With Great Power'}" first`, ICON + 'lock', () => openSaga(p, s));
  } else if (active) {
    const o = s.objectives[d.obj];
    m.button(`Current objective\n§7${o?.text ?? ''}`, ICON + 'guide', () => tell(p, `§6▶ ${o?.text}\n§7${o?.hint}`));
    m.button('Skip this step\n§7Only if it is stuck', ICON + 'play', () => {
      skipObjective(p);
      tell(p, `§7Skipped: §f${o?.text ?? ''}`);
    });
    m.button('Abandon saga', ICON + 'close', () => {
      abandonSaga(p);
      tell(p, `§7You stepped away from §f${s.title}§7.`);
    });
  } else {
    const replay = d.done.includes(s.id);
    m.button(replay ? 'Replay saga' : 'Start saga', ICON + 'play', () => {
      if (d.saga && d.saga !== s.id) tell(p, '§7Your previous saga was paused.');
      startSaga(p, s.id);
    });
  }
  m.button('Back', ICON + 'back', () => openSagas(p));
  m.show(p);
}

/** "Slot 1 Web Swing  Slot 2 Web Shot ..." for the abilities as they sit in the hotbar right now. */
function hotbarLine(p: Player): string {
  const d = data(p);
  if (!d.powers) return '§8Slot 9: Spider Wheel. Abilities appear once you have powers.';
  if (!d.abilitiesOpen) return '§eAbilities put away§7 - tap slot 9 to bring them back.';
  const parts = layout(p, d).map((a, i) => `§fSlot ${i + 1} ${a.color}${a.name}`);
  parts.push(`§fSlot ${TOGGLE_SLOT + 1} §cPut Away`);
  return parts.join('  ');
}

function openPowers(p: Player) {
  const m = new Menu('MOVES & CONTROLS').body([badge(p), '',
    '§7Your abilities sit together in the hotbar from slot 1, locked in place and kept when you die.',
    '§7Slot 9 is the toggle: §ctap the X§7 to put them away (your items come back), §etap again§7 to bring them back.',
    '§7Sneak + tap slot 9: Spider Wheel. The Symbiote ability appears only while you wear the full Symbiote Suit.',
    hotbarLine(p)].join('\n'));
  const page = (title: string, lines: string[]) => () => new Menu(title).body(lines.join('\n'))
    .button('Back', ICON + 'back', () => openPowers(p)).show(p);
  m.button('Traversal\n§7Swing, chain, launch, glide, crawl, dive', 'textures/spidey/items/ab_swing', page('TRAVERSAL', [
    `§bWEB SWING §7(${at(p, 'swing')})`,
    '§f• §eHold use§f: a web line shoots from your hand to the best building ahead and you swing.',
    '§f  The HUD shows §aSwing Point§f and its distance before you fire.',
    '§f• Keep holding: at the bottom of the arc you speed up; at the end you let go with a flip and',
    '§f  the next web fires by itself, so you chain swings down the street.',
    '§f• §eLet go§f to fling forward. Steer by looking, §estrafe§f for tight corners. §eSneak§f drops the web.',
    '§f• §eJump§f while swinging: let go with a launch. §bPerfect Release§f: jump as you climb to the',
    '§f  top of the arc for the biggest boost (still holding use, the next web fires by itself).',
    '§f• Webs in a row without touching the ground make a §6Chain§f (the HUD shows it and your speed).',
    '§f• §eSneak + use§f: §6Point Launch§f to the spot you look at.',
    '',
    '§6WEB WINGS: §epress jump in mid-air§f to glide. Look down to dive.',
    '§6DIVE SLAM: §epress sneak high in the air§f to dive down and smash everyone where you land.',
    '§6SUPER LEAP: §ehold sneak§f a moment, then §ejump§f.',
    '§6WALL-CRAWL / WALL-RUN: §fwalk or run into a wall. Jump kicks off, sneak lets go.',
    '§6LANDING: §fno fall damage. Land hard for a superhero landing, fast for a roll.',
  ]));
  m.button('Combat\n§7Combos, launcher, air combo, takedowns', 'textures/spidey/items/ab_strike', page('COMBAT', [
    `§cSPIDER STRIKE §7(${at(p, 'strike')})`,
    '§f• §eattack§f a mob while holding it: a §cStrike§f hit at §edouble damage§f. Keep attacking',
    '§f  for the combo: jab, hook, kick, jab, spin kick, uppercut (plain punches build the combo too).',
    '§f• §euse§f: dash to the enemy nearest to where you look and hit.',
    '§f• §esneak + attack§f (or sneak + use): §6Launcher§f (knock them up and follow them).',
    '§f• in the air: §6Air Combo§f, every 4th hit spikes them down.',
    '§f• Hits fill your §6FOCUS§f bar. Full Focus + §esneak + use§f on a weakened enemy: §6TAKEDOWN§f.',
    '§f• Focus Heal: §esneak + use Spider-Sense§f spends half a Focus bar for +8 health.',
    '',
    `§fWEB SHOT §7(${at(p, 'webs')}): §euse§f = web shot (3 shots = webbed up), §esneak + use§f = Web Strike`,
    '§f(zip in with a flying kick). Shots use ammo: §a20+§f webs that reload by themselves.',
    '§6PERFECT DODGE: §fwhen Spider-Sense flashes §c\u26A0§f, press §ejump§f. Hit back within 2 seconds',
    '§ffor a §6COUNTER§f (heavier, always staggers). §eDouble-tap sneak§f on the ground: quick dodge.',
    '§fEvery hit adds your §cStrength§f bonus. Upgrade it in §eStats§f.',
  ]));
  m.button('Gadgets\n§7Nine web gadgets', MENU + 'g_bomb', page('GADGETS', [
    `§eWEB GADGETS §7(${at(p, 'gadgets')}): §euse§f fires the selected gadget, §esneak + use§f switches gadget.`,
    '§fPick one in §eSpider Wheel > Gadgets§f. New gadgets unlock as you level up:',
    ...GADGETS.map((g) => `§e${g.name} §8(LV ${g.level})§7 - ${g.desc}`),
  ]));
  m.button('Spider-Sense\n§7Warnings, pulse, Focus Heal', 'textures/spidey/items/ab_sense', page('SPIDER-SENSE', [
    `§6SPIDER-SENSE §7(${at(p, 'sense')})`,
    '§f• Always on: your head tingles §c\u26A0§f before a hit lands - press §ejump§f to dodge.',
    '§f• §euse§f: sense pulse. Every enemy around you glows through walls and slows down.',
    '§f• §esneak + use§f: Focus Heal.',
    '§f• The §eSpider-Sense§f stat gives earlier warnings, a bigger pulse and auto-dodges.',
  ]));
  m.button('Symbiote & Suit Powers\n§7Tendrils, Venom Rage, suit specials', 'textures/spidey/items/ab_symbiote', page('SYMBIOTE & SUIT POWERS', [
    '§5SYMBIOTE §7(only with the full Symbiote Suit on): §euse§f = selected power, §esneak + use§f = next power.',
    ...SYM_POWERS.map((x) => `§5${x.name}§7 (${Math.round(x.cd / 20)}s) - ${x.desc}`),
    '§fThe symbiote is alien: it beats every suit made on Earth (+8 Strength, +8 Durability,',
    '§f+6 Health ranks) and heals you. It bonds while you wear it: darkness comes and goes until the bond is full.',
    '',
    '§6SUIT POWER §7(only with a full suit on): use it for the suit\'s special.',
    ...SUITS.map((x) => `${x.color}${SUIT_POWERS[x.id].name}§8 (${x.name})§7 - ${SUIT_POWERS[x.id].desc}`),
  ]));
  m.button('Mutation\n§7Hormone, instability', 'textures/spidey/items/arachnid_hormone', page('MUTATION', [
    '§dARACHNID HORMONE: §fdrink to mutate. Stage 2: your webs turn organic (no shooters).',
    '§fStage 3: full mutation, night vision, stronger.',
    '§fHigh DNA instability triggers episodes; the §bSuppressant Serum§f calms it.',
  ]));
  m.button('Back', ICON + 'back', () => openWheel(p));
  m.show(p);
}

// segmented glyph bars for each stat (the same pieces as the HUD)
const STAT_SEG: Record<string, string> = {
  strength: G.red, durability: G.gold, health: G.green, speed: G.blue, sense: G.purple, webs: G.cyan,
};
const RATINGS: [number, string][] = [
  [0, '§7Rookie'], [15, '§fFriendly'], [35, '§aAmazing'], [60, '§bSpectacular'], [90, '§6Superior'], [120, '§dUnlimited'],
];

/** Every stat point and the symbiote's boost, as one number and a title. */
export function heroRating(p: Player): { value: number; title: string } {
  const d = data(p);
  const sym = symActive(p, d);
  const value = STATS.reduce((n, st) => n + rank(d, st.key, sym), 0) + Math.floor(d.hero.level / 2);
  let title = RATINGS[0][1];
  for (const [min, t] of RATINGS) if (value >= min) title = t;
  return { value, title };
}

export function openUpgrades(p: Player) {
  const d = data(p);
  const h = d.hero;
  if (!d.powers) {
    return noPowers(p, 'STATS');
  }
  const sym = symActive(p, d);
  const next = h.level >= MAX_LEVEL ? 1 : h.xp / xpToNext(h.level);
  const hr = heroRating(p);
  const lines = [
    `§6§lLEVEL ${h.level}§r §7/ ${MAX_LEVEL}  ${segBar(next, G.gold, 12)} §7${h.level >= MAX_LEVEL ? 'MAX' : `${h.xp}/${xpToNext(h.level)} XP`}`,
    `§fHERO RATING §l${hr.value}§r ${hr.title}`,
    h.points ? `§e§l${h.points} POINT${h.points === 1 ? '' : 'S'} TO SPEND§r §7- tap a stat to add a point` :
      '§7No points left. Fights, swings, dodges and sagas earn XP; every level = 2 points.',
    sym ? '§5Symbiote Suit on: §d+8 Strength, +8 Durability, +6 Health, +4 Speed, +3 Sense' : '',
  ].filter(Boolean);
  const m = new Menu('STATS').body(lines.join('\n'));
  for (const st of STATS) {
    const r = h.ranks[st.key];
    const eff = rank(d, st.key, sym);
    m.button(`${st.color}§l${st.name}§r §f${r}§7/${MAX_RANK}${eff !== r ? ` §5+${eff - r}` : ''} ${segBar(r / MAX_RANK, STAT_SEG[st.key], 10)}` +
      `\n§7${statEffect(d, st.key, sym)}`, st.icon, () => openStat(p, st.key));
  }
  if (totalSpent(h) > 0) {
    m.button('Reset points\n§7Get every point back to spend again', ICON + 'close', () => {
      respec(p);
      openUpgrades(p);
    });
  }
  m.button('Back', ICON + 'back', () => openWheel(p));
  m.show(p);
}

function openStat(p: Player, key: (typeof STATS)[number]['key']) {
  const d = data(p);
  const h = d.hero;
  const st = STATS.find((x) => x.key === key)!;
  const sym = symActive(p, d);
  const r = h.ranks[key];
  const now = statEffect(d, key, sym);
  // what one more point would do
  const preview = { ...d, hero: { ...h, ranks: { ...h.ranks, [key]: Math.min(MAX_RANK, r + 1) } } };
  const after = statEffect(preview, key, sym);
  const m = new Menu(st.name.toUpperCase()).body([
    `${st.color}§l${st.name}§r  §f${r}§7/${MAX_RANK}`,
    segBar(r / MAX_RANK, STAT_SEG[st.key], 20),
    `§7${st.desc}.`,
    '',
    `§fNow: ${st.color}${now}`,
    r < MAX_RANK ? `§fWith one more point: §a${after}` : '§a§lMAXED OUT',
    '',
    `§7Points to spend: §e${h.points}`,
  ].join('\n'));
  if (r < MAX_RANK && h.points > 0) {
    m.button(`§a+1 ${st.name}`, ICON + 'upgrade', () => {
      spend(p, key, 1);
      openStat(p, key);
    });
    if (h.points >= 2 && r < MAX_RANK - 1) {
      const n = Math.min(5, h.points, MAX_RANK - r);
      m.button(`§a+${n} ${st.name}`, ICON + 'upgrade', () => {
        spend(p, key, n);
        openStat(p, key);
      });
    }
  }
  m.button('Back to Stats', ICON + 'back', () => openUpgrades(p));
  m.show(p);
}

function openRift(p: Player) {
  const m = new Menu('MULTIVERSE RIFT');
  const here = inCity(p);
  m.body(inBattle(p) ? '§fYou are on §aBattleworld§f. The rift on the street where you arrived leads home, or jump now.' : here
    ? '§fYou are on §cEarth-96283§f. The rift on the broken bridge leads home, or jump now.'
    : `§fRift travel to §cEarth-96283§f (ruined New York).\n§7City status: §f${cityStatus()}`);
  const bw = data(p).done.includes(7) || data(p).settings.unlockAll || (data(p).saga === 7 && data(p).obj >= 1);
  if (here || inBattle(p)) {
    m.button('Return home', ICON + 'home', () => exitCity(p));
  } else {
    m.button('Open a rift here', ICON + 'rift', () => {
      const until = riftCooldown.get(p.id) ?? 0;
      if (system.currentTick < until) {
        tell(p, `§7The rift is recharging (${Math.ceil((until - system.currentTick) / 20)}s).`);
        return;
      }
      riftCooldown.set(p.id, system.currentTick + 600);
      buildCity(() => openRiftNear(p));
    });
    if (bw) {
      m.button(`Rift to Battleworld\n§7${battleStatus()}`, 'textures/spidey/items/cosmic_shard', () => {
        const until = riftCooldown.get(p.id) ?? 0;
        if (system.currentTick < until) {
          tell(p, `§7The rift is recharging (${Math.ceil((until - system.currentTick) / 20)}s).`);
          return;
        }
        riftCooldown.set(p.id, system.currentTick + 600);
        beginBattle(p);
      });
    }
  }
  m.button('Back', ICON + 'back', () => openWheel(p));
  m.show(p);
}

function openStats(p: Player) {
  const d = data(p);
  const s = d.stats;
  const text = [
    `§7Blocks swung: §f${s.swing}`,
    `§7Webs fired: §f${s.webs}`,
    `§7Web-zips: §f${s.zips}`,
    `§7Hostiles stopped: §f${s.kills}`,
    `§7Bosses beaten: §f${s.bosses}`,
    `§7Spider-sense dodges: §f${s.dodges}`,
    `§7Mutation episodes: §f${s.episodes}`,
    `§7Echo fragments: §f${d.echoes.length}/3`,
    `§7Street crimes stopped: §f${s.crimes}`,
    `§7Sagas complete: §f${d.done.length}/${SAGAS.length}`,
    `§7Skills learned: §f${d.skills.length}/${SKILLS.length}`,
  ];
  new Menu('RECORDS').body(text.join('\n')).button('Back', ICON + 'back', () => openWheel(p)).show(p);
}

type Key = 'sense' | 'skyAnchor' | 'music' | 'cling' | 'unlockAll' | 'hud' | 'cinematics' | 'tricks' | 'moves' | 'crimes' | 'sidebar' | 'landmarks';
const SETTINGS: [Key, string, string][] = [
  ['music', 'Soundtrack', 'Original score while swinging, in the city and in boss fights'],
  ['cinematics', 'Cutscenes', 'Camera scenes for the bite, meteor, symbiote and rift'],
  ['tricks', 'Flips & tricks', 'Flips and spins when you let go of a web'],
  ['moves', 'Spider moves', 'Your own way of walking, running and jumping'],
  ['sense', 'Spider-sense alerts', 'Warnings + sound when danger is near'],
  ['skyAnchor', 'Sky webs', 'Swing even when no building is in reach'],
  ['cling', 'Auto wall-cling', 'Grab walls when you fall against them'],
  ['hud', 'Combat HUD', 'Focus, ammo, cooldown and swing panels above the hotbar'],
  ['sidebar', 'SPIDER-OS sidebar', 'Speed, enemies, crime and mission on the right'],
  ['landmarks', 'New landmarks', 'Apartments and saga sites appear as you explore (never on your builds)'],
  ['crimes', 'Street crimes', 'Crimes break out near you every few minutes'],
  ['unlockAll', 'Unlock everything', 'Play stories in any order, every gadget and mod open'],
];

function openSettings(p: Player) {
  const d = data(p);
  const m = new Menu('SETTINGS').body('§7Tap a setting to toggle it.');
  for (const [k, name, desc] of SETTINGS) {
    const on = d.settings[k];
    m.button(`${name}: ${on ? '§aON' : '§cOFF'}\n§7${desc}`, ICON + (on ? 'check' : 'close'), () => {
      d.settings[k] = !d.settings[k];
      if (k === 'sidebar' && d.settings.sidebar) resetSidebarClaim();
      save(p);
      openSettings(p);
    });
  }
  m.button('§6Complete all sagas\n§7Unlock every reward, keep replaying', ICON + 'trophy', () => confirmCompleteAll(p));
  m.button('Fix my swinging\n§7If webs throw you around: measure the physics again', 'textures/spidey/items/ab_swing', () => {
    resetCalibration();
    tell(p, '§aSwing physics reset. §7Take two or three normal swings and it tunes itself again.');
  });
  m.button('§cReset my progress', ICON + 'close', () => confirmReset(p));
  m.button('Back', ICON + 'back', () => openWheel(p));
  m.show(p);
}

function confirmCompleteAll(p: Player) {
  new Menu('COMPLETE ALL?')
    .body('§fMarks all seven sagas complete and gives you everything they reward: powers, organic webs, the ' +
      'Classic, Symbiote, Brand New Day, Multiverse, Amazing, Black & Gold, Doombreaker and Cosmic suits, the ' +
      'symbiote and its powers, echoes, items, stat points, ' +
      'skill points and Hero XP. ' +
      'Rift travel unlocks. §7You can still replay every saga.')
    .button('§6Yes, complete everything', ICON + 'trophy', () => {
      completeAll(p);
      resetCooldowns(p);
    })
    .button('No, go back', ICON + 'back', () => openSettings(p))
    .show(p);
}

function confirmReset(p: Player) {
  new Menu('RESET?')
    .body('§cThis wipes your powers, mutation, sagas and stats. Items stay. Are you sure?')
    .button('§cYes, reset everything', ICON + 'close', () => {
      reset(p);
      tell(p, '§7Progress reset.');
    })
    .button('No, go back', ICON + 'back', () => openSettings(p))
    .show(p);
}

export function resetRiftCooldowns() {
  riftCooldown = new Map();
}
