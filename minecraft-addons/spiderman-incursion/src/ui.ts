import { ItemStack, Player, system } from '@minecraft/server';
import { ActionFormData, FormCancelationReason } from '@minecraft/server-ui';
import { data, reset, save } from './data';
import { buildCity, cityStatus, exitCity, inCity, openRiftNear } from './incursion';
import { grantAbility } from './abilities';
import { grantPowers, STAGE_NAMES } from './mutation';
import { MAX_LEVEL, MAX_RANK, rank, respec, spend, STATS, totalSpent, xpToNext } from './stats';
import { abandonSaga, completeAll, currentObjective, Saga, SAGAS, startSaga, unlocked } from './story';
import { equipFromInventory, giveSuit, ownedSuits, SUIT_BY_ID, SUITS, worn } from './suits';
import { bar, psound, safe, tell } from './util';

/** Hidden formatting-code tag: the resource pack's server_form.json themes any form whose title has it. */
export const TAG = '§s§p§d§r';
const ICON = 'textures/spidey/ui/icons/';

class Menu {
  private form = new ActionFormData();
  private actions: (() => void)[] = [];
  constructor(title: string) {
    this.form.title(TAG + title);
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

export function openHome(p: Player) {
  psound(p, 'spidey.ui_open', 0.6, 1);
  const d = data(p);
  const w = worn(p);
  const suit = w.full ? SUIT_BY_ID[w.full] : undefined;
  const o = currentObjective(d);
  const saga = SAGAS.find((s) => s.id === d.saga);
  const lines = [
    `§fHey, §e${p.name}§f.`,
    `§7Status: §c${STAGE_NAMES[d.hormone]}${d.powers ? '' : ' §8(no powers yet)'}`,
    `§7Suit: ${suit ? suit.color + suit.name : '§8none'}`,
  ];
  if (d.hormone >= 2) lines.push(`§7DNA instability: ${bar(d.instability / 100, 12, '§d', '§8')} §d${Math.round(d.instability)}%`);
  if (d.bonded || d.corruption > 0) lines.push(`§7Symbiote: ${bar(d.corruption / 100, 12, '§5', '§8')} §5${Math.round(d.corruption)}%`);
  if (saga && o) {
    lines.push('', `§6Saga ${saga.id}: ${saga.title}`, `§f▶ ${o.text} §7(${Math.floor(d.prog)}/${o.goal})`, `§8${o.hint}`);
  } else {
    lines.push('', '§7No active saga. Open §fSagas§7 to start a story.');
  }
  const m = new Menu('SPIDER-OS').body(lines.join('\n'));
  m.button('Sagas\n§7Stories & objectives', ICON + 'sagas', () => openSagas(p));
  if (!d.powers) m.button('§eQuick Start\n§7Skip the origin, get powers now', ICON + 'play', () => quickStart(p));
  if (d.powers) {
    const pts = d.hero.points;
    m.button(`Upgrades${pts ? ` §6(${pts} point${pts === 1 ? '' : 's'})` : ''}\n§7Level ${d.hero.level} · Strength, Health, Sense...`,
      ICON + 'upgrade', () => openUpgrades(p));
  }
  m.button('Moves & Controls\n§7Swinging, combat, gadgets', ICON + 'powers', () => openPowers(p));
  m.button('Wardrobe\n§7Swap suits, see perks', 'textures/spidey/items/bnd_mask', () => openWardrobe(p));
  if (inCity(p) || d.done.includes(4) || d.settings.unlockAll || (d.saga === 4 && d.obj >= 1)) {
    m.button('Multiverse Rift\n§7Travel between Earths', ICON + 'rift', () => openRift(p));
  }
  m.button('Stats', ICON + 'stats', () => openStats(p));
  m.button('Settings', ICON + 'settings', () => openSettings(p));
  m.show(p);
}

function quickStart(p: Player) {
  grantPowers(p, 'skip');
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  for (const id of ['spidey:web_shooter', 'spidey:web_fluid']) {
    const left = inv?.addItem(new ItemStack(id, id === 'spidey:web_fluid' ? 8 : 1));
    if (left) p.dimension.spawnItem(left, p.location);
  }
  giveSuit(p, 'homemade');
  grantAbility(p, 'spidey:web_gadgets');
  const d = data(p);
  if (!d.done.includes(1)) d.done.push(1);
  if (d.saga === 1) abandonSaga(p);
  save(p);
  tell(p, '§fOrigin skipped: powers, Web Shooters and the Homemade Suit are yours. Sagas 2-4 are unlocked.');
}

function sagaState(p: Player, s: Saga): { label: string; icon: string } {
  const d = data(p);
  if (d.saga === s.id) return { label: '§e▶ IN PROGRESS', icon: ICON + 'play' };
  if (d.done.includes(s.id)) return { label: '§a✔ COMPLETE', icon: ICON + 'check' };
  if (!unlocked(d, s)) return { label: '§8LOCKED', icon: ICON + 'lock' };
  return { label: '§7Available', icon: s.icon };
}

export function openSagas(p: Player) {
  const m = new Menu('SAGAS').body('§7Four stories across the multiverse. Finish §fWith Great Power§7 to unlock the rest.');
  for (const s of SAGAS) {
    const st = sagaState(p, s);
    m.button(`§l${s.id}. ${s.title}§r\n${st.label} §8· ${s.tag}`, st.icon, () => openSaga(p, s));
  }
  m.button('Back', ICON + 'back', () => openHome(p));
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
    m.button('§8Locked\n§7Complete "With Great Power" first', ICON + 'lock', () => openSaga(p, s));
  } else if (active) {
    const o = s.objectives[d.obj];
    m.button(`Current objective\n§7${o?.text ?? ''}`, ICON + 'guide', () => tell(p, `§6▶ ${o?.text}\n§7${o?.hint}`));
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

function openPowers(p: Player) {
  const m = new Menu('MOVES & CONTROLS').body('§7Pick a topic.');
  const page = (title: string, lines: string[]) => () => new Menu(title).body(lines.join('\n'))
    .button('Back', ICON + 'back', () => openPowers(p)).show(p);
  m.button('Web-swinging\n§7Swing, fling, zip, glide', ICON + 'sagas', page('WEB-SWINGING', [
    '§6SWING §7(Web Shooters / Organic Webs)',
    '§f• §eHold use§f: a web shoots from your hand to the best building ahead and you swing.',
    '§f• Keep holding: at the end of each arc you let go with a flip and the next web fires by',
    '§f  itself, so you chain swings down the street.',
    '§f• §eLet go§f any time to fling forward. Webs alternate hands. Steer by looking around;',
    '§f  push forward at the bottom of the arc to pump speed. Hold §ejump§f to reel the web in.',
    '§f• Quick tap = one swing. Tap again (or sneak) to drop early.',
    '§f• No buildings? Webs stick to the sky (Settings).',
    '',
    '§6WEB-ZIP: §esneak + use§f on a surface. You launch off the end (point launch).',
    '§6WEB WINGS: §epress jump in mid-air§f to glide. Look down to dive. Jump/sneak folds them.',
    '§6SUPER LEAP: §ehold sneak§f for a moment, then §ejump§f.',
    '§6WALL-CRAWL / WALL-RUN: §fwalk into a wall (run into it to wall-run). Forward climbs,',
    '§fjump kicks off with a back flip, sneak lets go.',
    '§6LANDING: §fno fall damage; land hard for a superhero landing, fast for a roll.',
  ]));
  m.button('Combat\n§7Combos, launchers, takedowns', ICON + 'powers', page('COMBAT', [
    '§6COMBO: §fpunch again and again: jab, hook, kick, uppercut finisher. The combo counter',
    '§fand §6Focus§f bar fill as you fight.',
    '§6LAUNCHER: §esneak + hit§f knocks an enemy into the air; you jump after them.',
    '§6AIR COMBO: §fhit in mid-air to juggle; every 4th hit spikes them down.',
    '§6TAKEDOWN: §fwith a full Focus bar, §esneak + hit§f an enemy under half health.',
    '§6DIVE SLAM: §esneak in mid-air§f, high up: crash down with a shockwave.',
    '§6PERFECT DODGE: §fwhen spider-sense flashes §c⚠§f, press §ejump§f: dodge + Focus.',
    '',
    '§6WEB SHOT: §euse§f webs while looking at an enemy. 3 hits = §fwebbed up§f.',
    '§6YANK: §fuse webs on a webbed-up enemy: pull and slam them.',
    '§6WEB STRIKE: §esneak + use§f on an enemy: zip in with a flying kick.',
    '§6WEB THROW: §esneak + hit§f a webbed-up enemy: spin and hurl them.',
  ]));
  m.button('Gadgets & Symbiote\n§7Web bomb, blossom, tendrils', 'textures/spidey/items/web_gadgets', page('GADGETS & SYMBIOTE', [
    '§6WEB GADGETS §7(item)',
    '§f• §euse§f: §fWeb Bomb§f - bursts and webs up everyone around it.',
    '§f• §esneak + use§f: §fWeb Blossom§f - webs every enemy around you.',
    '§fWeb Mastery shortens the cooldowns.',
    '',
    '§8SYMBIOTE POWERS §7(item; needs the symbiote bonded or the full Symbiote Suit)',
    '§f• §euse§f: §8Tendril Lash§f - black tendrils hit everything in front of you.',
    '§f• §esneak + use§f: §8Symbiote Surge§f - a huge blast; costs half a Focus bar.',
    '§fThe symbiote is an alien organism: it beats every suit made on Earth, heals you and',
    '§fhardens on impact, but builds §5corruption§f. A ringing bell tears it off.',
  ]));
  m.button('Powers & mutation\n§7Sense, hormone, stats', ICON + 'guide', page('POWERS', [
    '§6SPIDER-SENSE: §fa §c⚠§f flash and sound before a hit lands, with the direction.',
    '§fRank 3+ marks enemies around you; rank 5+ gives a longer dodge window.',
    '§6UPGRADES: §fevery fight, swing and saga earns Hero XP. Level up, then spend points in',
    '§eSpider-OS > Upgrades§f on Strength, Durability, Health, Agility, Web Mastery, Spider-Sense.',
    '',
    '§dARACHNID HORMONE: §fdrink to mutate (Stage 2 = organic webs, Stage 3 = full mutation).',
    '§fHigh DNA instability triggers episodes; the §bSuppressant Serum§f calms it.',
  ]));
  m.button('Back', ICON + 'back', () => openHome(p));
  m.show(p);
}

export function openUpgrades(p: Player) {
  const d = data(p);
  const h = d.hero;
  const sym = d.bonded || worn(p).full === 'black';
  const next = h.level >= MAX_LEVEL ? 1 : h.xp / xpToNext(h.level);
  const lines = [
    `§6Hero Level ${h.level}§7/${MAX_LEVEL}   §fXP ${bar(next, 14, '§e', '§8')} §7${h.level >= MAX_LEVEL ? 'MAX' : `${h.xp}/${xpToNext(h.level)}`}`,
    `§fStat points: §e${h.points}   §7(spent ${totalSpent(h)})`,
    sym ? '§8Symbiote bonus: §7+4 Strength, Durability, Health · +2 Agility · +1 Sense' : '',
    '§7Tap a stat to spend a point.',
  ].filter(Boolean);
  const m = new Menu('UPGRADES').body(lines.join('\n'));
  for (const st of STATS) {
    const r = h.ranks[st.key];
    const eff = rank(d, st.key, sym);
    const full = r >= MAX_RANK;
    m.button(`${st.color}§l${st.name}§r ${bar(r / MAX_RANK, 10, st.color, '§8')} §f${r}${eff !== r ? `§8(+${eff - r})` : ''}` +
      `\n§7${full ? 'MAXED' : st.desc}`, ICON + st.icon, () => {
      if (full) {
        new Menu(st.name.toUpperCase()).body(`§f${st.desc}\n§7${st.perRank}\n\n§aThis stat is maxed.`)
          .button('Back', ICON + 'back', () => openUpgrades(p)).show(p);
        return;
      }
      if (h.points <= 0) {
        new Menu(st.name.toUpperCase()).body(`§f${st.desc}\n§7${st.perRank}\n\n§cNo stat points.§7 Earn Hero XP by ` +
          'fighting, swinging, dodging and finishing sagas.').button('Back', ICON + 'back', () => openUpgrades(p)).show(p);
        return;
      }
      spend(p, st.key);
      openUpgrades(p);
    });
  }
  if (totalSpent(h) > 0) {
    m.button('Reset points\n§7Get every point back to spend again', ICON + 'close', () => {
      respec(p);
      openUpgrades(p);
    });
  }
  m.button('Back', ICON + 'back', () => openHome(p));
  m.show(p);
}

function openWardrobe(p: Player) {
  const w = worn(p);
  const owned = ownedSuits(p);
  const cur = w.full ? SUIT_BY_ID[w.full] : undefined;
  const lines = [cur ? `§7Wearing: ${cur.color}${cur.name}\n§f${cur.blurb}\n§7Perks: §a${cur.perks.join('§7, §a')}` :
    '§7You are not wearing a full suit. Full sets give perks.', '', '§7Suits in your inventory:'];
  const m = new Menu('WARDROBE');
  if (!owned.length) lines.push('§8None yet — craft the Homemade Suit or finish sagas.');
  for (const s of SUITS) {
    if (!owned.includes(s.id)) continue;
    m.button(`${s.color}§l${s.name}§r\n§7${s.perks.slice(0, 2).join(', ')}`, `textures/spidey/items/${s.id}_mask`, () => {
      const n = equipFromInventory(p, s.id);
      psound(p, 'armor.equip_leather', 1, 1);
      tell(p, n === 4 ? `§fSuited up: ${s.color}${s.name}§f.` : `§7Equipped ${n}/4 pieces of the ${s.name}.`);
    });
  }
  m.body(lines.join('\n'));
  const locked = SUITS.filter((s) => !owned.includes(s.id)).map((s) => `§8• ${s.name}`).join('\n');
  if (locked) m.body(lines.join('\n') + '\n\n§7Not owned yet:\n' + locked);
  m.button('Back', ICON + 'back', () => openHome(p));
  m.show(p);
}

function openRift(p: Player) {
  const m = new Menu('MULTIVERSE RIFT');
  const here = inCity(p);
  m.body(here
    ? '§fYou are on §cEarth-96283§f. The rift on the broken bridge leads home, or jump now.'
    : `§fRift travel to §cEarth-96283§f (ruined New York).\n§7City status: §f${cityStatus()}`);
  if (here) {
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
  }
  m.button('Back', ICON + 'back', () => openHome(p));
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
    `§7Sagas complete: §f${d.done.length}/4`,
  ];
  new Menu('STATS').body(text.join('\n')).button('Back', ICON + 'back', () => openHome(p)).show(p);
}

type Key = 'sense' | 'skyAnchor' | 'music' | 'cling' | 'unlockAll' | 'hud' | 'cinematics' | 'tricks';
const SETTINGS: [Key, string, string][] = [
  ['music', 'Soundtrack', 'Original score while swinging, in the city and in boss fights'],
  ['cinematics', 'Cutscenes', 'Camera scenes for the bite, meteor, symbiote and rift'],
  ['tricks', 'Flips & tricks', 'Flips and spins when you let go of a web'],
  ['sense', 'Spider-sense alerts', 'Warnings + sound when danger is near'],
  ['skyAnchor', 'Sky webs', 'Swing even when no building is in reach'],
  ['cling', 'Auto wall-cling', 'Grab walls when you fall against them'],
  ['hud', 'Status bar', 'Show level/swing status while holding webs'],
  ['unlockAll', 'Unlock all sagas', 'Play stories in any order'],
];

function openSettings(p: Player) {
  const d = data(p);
  const m = new Menu('SETTINGS').body('§7Tap a setting to toggle it.');
  for (const [k, name, desc] of SETTINGS) {
    const on = d.settings[k];
    m.button(`${name}: ${on ? '§aON' : '§cOFF'}\n§7${desc}`, ICON + (on ? 'check' : 'close'), () => {
      d.settings[k] = !d.settings[k];
      save(p);
      openSettings(p);
    });
  }
  m.button('§6Complete all sagas\n§7Unlock every reward, keep replaying', ICON + 'trophy', () => confirmCompleteAll(p));
  m.button('§cReset my progress', ICON + 'close', () => confirmReset(p));
  m.button('Back', ICON + 'back', () => openHome(p));
  m.show(p);
}

function confirmCompleteAll(p: Player) {
  new Menu('COMPLETE ALL?')
    .body('§fMarks all four sagas complete and gives you everything they reward: powers, organic webs, the ' +
      'Classic, Symbiote, Brand New Day and Multiverse suits, Web Gadgets, Symbiote Powers, echoes, items and Hero XP. ' +
      'Rift travel unlocks. §7You can still replay every saga.')
    .button('§6Yes, complete everything', ICON + 'trophy', () => completeAll(p))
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
