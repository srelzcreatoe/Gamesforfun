// Sample UI states for tools/ui-preview.mjs, built with the real encoders (scripts/core/uicodec.ts).
import { makeMon } from '../scripts/core/mon';
import { hudRecord, battleForm, partyForm, summaryForm, starterForm, dialogForm, menuPage, menuLayout, type Theme, type SideView } from '../scripts/core/uicodec';
import { SPECIES } from '../scripts/core/data';
import type { MonData } from '../scripts/core/types';

let seed = 7;
const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const mon = (k: string, lv: number, o: Partial<MonData> = {}): MonData => Object.assign(makeMon(k, lv, { rng, ot: 'Alex' } as any), o);

const party: MonData[] = [
  mon('haloback', 52, { nick: 'Kong' }), mon('calderam', 48), mon('tidetusk', 31), mon('thundrex', 40), mon('bloomstag', 28), mon('noctisune', 45),
];
party[1].hp = Math.round(party[1].hp * 0.42);
party[2].hp = 0;
party[3].st = 'par';
party[4].hp = Math.round(party[4].hp * 0.15);
party[5].shiny = true;
party[0].mv = [{ k: 'halo_hammer', pp: 5 }, ...party[0].mv.filter((m) => m.k !== 'halo_hammer').slice(0, 3)];
const foeTeam: MonData[] = [mon('dracolossus', 55), mon('stormtalon', 50), mon('kingfang', 51)];
foeTeam[0].hp = Math.round(foeTeam[0].hp * 0.63);
foeTeam[1].hp = 0;
foeTeam[0].fm = 1;

const ally: SideView = { mon: party[0], team: party, stages: { atk: 2, spd: -1 }, foe: false, wild: false };
const foe: SideView = { mon: foeTeam[0], team: foeTeam, stages: { def: 1 }, foe: true, wild: false };
const log = ['§fKong used §aHalo Hammer§f!', '§6It\'s super effective!', '§fDracolossus Mega Evolved into §dMega Dracolossus§f!', '§fMega Dracolossus used §bComet Cataclysm§f!', '§fKong\'s Attack rose sharply!'];

export interface Scenario { name: string; hud?: { title: string; subtitle: string }; form?: { title: string; body: string; buttons: { text: string; icon?: string }[]; hover?: number }; bg: string }
const out: Scenario[] = [];
for (const theme of ['l', 'd'] as Theme[]) {
  const T = theme === 'l' ? 'light' : 'dark';
  out.push({ name: `hud_party_${T}`, bg: 'field', hud: { title: hudRecord({ theme, party: { mons: party, outUid: party[0].uid } }), subtitle: '' } });
  out.push({ name: `hud_battle_${T}`, bg: 'battle', hud: { title: hudRecord({ theme, banner: '§d§lMega Dracolossus\n§eMega Evolution!', battle: { ally, foe, turn: 4, trainer: 'Champion Valen', log } }), subtitle: '' } });
  const base = { theme, ally, foe, turn: 4, trainer: 'Champion Valen', log, trainerBattle: true } as const;
  const fm = battleForm({ ...base, phase: 'menu', prompt: 'What will Kong do?' });
  out.push({ name: `battle_menu_${T}`, bg: 'battle', form: { ...fm, hover: 0 } });
  const moves = party[0].mv.map((x, i) => ({ key: x.k, pp: x.pp, eff: [2, 1, 0.5, 1][i], dmg: [[38, 45], [20, 24], [8, 10], [14, 17]][i] as [number, number] }));
  const fv = battleForm({ ...base, phase: 'moves', prompt: 'Choose a move', moves, mega: 'off' });
  out.push({ name: `battle_moves_${T}`, bg: 'battle', form: { ...fv, hover: 0 } });
  out.push({ name: `battle_moves_tip2_${T}`, bg: 'battle', form: { ...fv, hover: 3 } });
  const pf = partyForm(party, { theme, header: 'Switch DBMon', activeUid: party[0].uid });
  out.push({ name: `party_${T}`, bg: 'battle', form: { title: pf.title, body: '', buttons: pf.buttons, hover: 1 } });
  for (const tab of ['info', 'moves', 'stats'] as const) {
    const sf = summaryForm(party[0], { theme, tab, actions: ['Recall', 'Item', 'Name', '', 'To PC'], canPrev: false, canNext: true });
    out.push({ name: `summary_${tab}_${T}`, bg: 'field', form: { title: sf.title, body: '', buttons: sf.buttons } });
  }
  const starters = SPECIES.filter((s) => s.rarity === 'starter' && s.stage === 1).map((s) => s.key);
  const st = starterForm(starters, 4, theme);
  out.push({ name: `starter_${T}`, bg: 'lab', form: { title: st.title, body: '', buttons: st.buttons, hover: 9 } });
}
// title banners
out.push({ name: 'hud_banner_chapter', bg: 'field', hud: { title: hudRecord({ theme: 'd', banner: '§6§lCHAPTER 3\n§fMoonwell Shadows', party: { mons: party, outUid: party[0].uid, quest: { title: 'Ch.3 Moonwell Shadows', goal: 'Find Team Hollow at Moonwell Grove  212m NE' } } }), subtitle: '' } });
out.push({ name: 'hud_banner_legend', bg: 'battle', hud: { title: hudRecord({ theme: 'd', banner: '§5§lVOIDMIND\n§fBorn of Stolen Dreams' }), subtitle: '' } });
// capture in progress: battle cards stay drawn while the menu is closed (no stray text)
const wildFoe: SideView = { mon: mon('rhinorush', 19), team: [], foe: true, wild: true };
out.push({ name: 'hud_capture', bg: 'battle', hud: { title: hudRecord({ theme: 'l', banner: '§e§lGotcha!\n§fRhinorush was caught!', battle: { ally, foe: wildFoe, turn: 4, log: ['§fYou threw a §bCapsule§f!', '§f...', '§f...', '§aGotcha! Rhinorush was caught!'] } }), subtitle: '' } });
// story: quest tracker + dialogue boxes
out.push({ name: 'hud_quest', bg: 'field', hud: { title: hudRecord({ theme: 'd', party: { mons: party, outUid: party[0].uid, quest: { title: 'Ch.1 Whispers in the Grove', goal: 'Talk to Professor Quill at the lab  38m N' } } }), subtitle: '' } });
const dr = dialogForm({ name: 'Rook', pic: 'textures/dbm/portrait/rival', faction: 'rival', tag: 'Chapter 3' });
out.push({ name: 'dialog_rival', bg: 'field', form: { title: dr.title, body: "§fYou again? Good. I've been training nonstop since the grove. §eLet's see if you kept up§f!", buttons: dr.buttons } });
const dc = dialogForm({ name: 'Malvek', pic: 'textures/dbm/portrait/boss_malvek', faction: 'hollow', tag: 'Hollow Outpost', choices: ['I will stop you.', 'Why steal dreams?', 'Step aside.'] });
out.push({ name: 'dialog_choice', bg: 'battle', form: { title: dc.title, body: '§fEvery dream this region forgets flows into my Siphon. Imagine it: a world that never wakes up §7— and never hurts again.', buttons: dc.buttons } });
const dp = dialogForm({ name: 'Haloback', pic: 'textures/dbm/p/haloback', faction: 'hero' });
out.push({ name: 'dialog_partner', bg: 'field', form: { title: dp.title, body: "§oHaloback found a §eHoney Berry§f§o and wants you to have it!", buttons: dp.buttons } });
const dl = dialogForm({ name: 'Elderoot', pic: 'textures/dbm/p/elderoot', faction: 'legend' });
out.push({ name: 'dialog_legend', bg: 'lab', form: { title: dl.title, body: '§b...Little dreamer. The roots remember your footsteps. Will you carry the grove\'s song into the dark?', buttons: dl.buttons, hover: 4 } });
(globalThis as any).__SCENARIOS__ = out;

// DBMon Pad menus (generic screen used by every choose() menu)
const padBtns = [
  { text: '§lParty\n§r§7Your team of six', icon: 'textures/ui/dbmon/btn_party' },
  { text: '§lPC Boxes\n§r§7Stored DBMon', icon: 'textures/ui/dbmon/btn_pc' },
  { text: '§lDex\n§r§7All 243 species', icon: 'textures/ui/dbmon/btn_dex' },
  { text: '§lBag\n§r§7Items & medicine', icon: 'textures/ui/dbmon/btn_bag' },
  { text: '§lTrainer Card\n§r§7Badges & records', icon: 'textures/ui/dbmon/btn_card' },
  { text: '§lGuide & Map\n§r§7Where to go next', icon: 'textures/ui/dbmon/btn_map' },
  { text: '§l§6Journal\n§r§7Story & quests', icon: 'textures/dbm/qt_icon' },
  { text: '§l§dPartner\n§r§7Talk, memories, photos', icon: 'textures/ui/dbmon/btn_party' },
  { text: '§lSettings', icon: 'textures/ui/dbmon/btn_settings' },
];
const padBody = '§7Trainer §fAlex   §e12840 coins   §64/8 badges\n§7Dex: §f88 caught / 131 seen';
const pg = menuPage(menuLayout(padBody, padBtns.length), '§l§cDB PAD', padBtns, 0);
out.push({ name: 'menu_pad', bg: 'field', form: { title: pg.title, body: padBody, buttons: pg.buttons, hover: 0 } });
const longBody = '§lHaloback§r §7#006  Brawl / Terra\n\n§fThe sacred halo on its back glows brighter with every victory. It guards the forest shrines and is said to have lifted a falling mountain to protect its trainer.\n\n§7Height 2.1 m   Weight 180 kg\n§7Abilities: Iron Fist, Steadfast';
const dx = menuPage(menuLayout(longBody, 3), 'Dex Entry', [{ text: '§lCry', icon: 'textures/ui/dbmon/btn_next' }, { text: '§lForms', icon: 'textures/ui/dbmon/btn_dex' }, { text: '§lBack', icon: 'textures/ui/dbmon/btn_back' }], 0);
out.push({ name: 'menu_dex_entry', bg: 'field', form: { title: dx.title, body: longBody, buttons: dx.buttons, hover: 2 } });
const shop = Array.from({ length: 14 }, (_, i) => ({ text: `§l${['Capsule', 'Prime Capsule', 'Apex Capsule', 'Tonic', 'Super Tonic', 'Revive'][i % 6]}\n§r§e${[200, 600, 1200, 300, 700, 1500][i % 6]} coins`, icon: `textures/items/dbmon/${['capsule', 'prime_capsule', 'apex_capsule', 'tonic', 'tonic', 'tonic'][i % 6]}` }));
const sp = menuPage('a', 'Mart', shop, 0);
out.push({ name: 'menu_shop_paged', bg: 'field', form: { title: sp.title, body: '§7What would you like to buy?  §eYou have 12840 coins.', buttons: sp.buttons, hover: 9 } });
