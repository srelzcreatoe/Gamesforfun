// Story dialogue: a Cobblemon-style dialogue box (portrait, faction name plate, text, choices) drawn by the
// resource pack's `dbm.dialog` screen, or a plain form in Classic UI mode. Lines are shown one per form;
// closing the box skips the rest of that conversation (choices then fall back to their first option).
import { Player, Entity } from '@minecraft/server';
import { SPECIES_BY_KEY } from '../core/data';
import { dialogForm, type Faction } from '../core/uicodec';
import { choose } from './forms';
import { getData } from './store';
import { cobbleUI } from './hud';
import { psound, npcAnim, isValid } from './util';

export interface Speaker { name: string; pic: string; faction: Faction; voice?: number }
const NPC_PIC = (id: string) => `textures/dbm/portrait/${id}`;
const MON_PIC = (key: string) => `textures/dbm/p/${key}`;

export const SPEAKERS: Record<string, Speaker> = {
  ada: { name: 'Professor Ada Quill', pic: NPC_PIC('professor'), faction: 'ally', voice: 1.1 },
  rook: { name: 'Rook', pic: NPC_PIC('rival'), faction: 'rival', voice: 0.95 },
  lyra: { name: 'Lyra', pic: NPC_PIC('sister_lyra'), faction: 'ally', voice: 1.25 },
  elm: { name: 'Warden Elm', pic: NPC_PIC('warden_elm'), faction: 'elder', voice: 0.7 },
  grunt: { name: 'Hollow Grunt', pic: NPC_PIC('hollow_m'), faction: 'hollow', voice: 0.9 },
  gruntf: { name: 'Hollow Grunt', pic: NPC_PIC('hollow_f'), faction: 'hollow', voice: 1.15 },
  vex: { name: 'Admin Vex', pic: NPC_PIC('admin_vex'), faction: 'hollow', voice: 1.05 },
  kestrel: { name: 'Admin Kestrel', pic: NPC_PIC('admin_kestrel'), faction: 'hollow', voice: 1.0 },
  malvek: { name: 'Director Malvek', pic: NPC_PIC('boss_malvek'), faction: 'hollow', voice: 0.75 },
  joule: { name: 'Joule', pic: NPC_PIC('leader_3'), faction: 'league', voice: 1.1 },
  hazel: { name: 'Hazel', pic: NPC_PIC('leader_1'), faction: 'league', voice: 1.15 },
  morrow: { name: 'Morrow', pic: NPC_PIC('leader_7'), faction: 'league', voice: 0.85 },
  aurelia: { name: 'Champion Aurelia', pic: NPC_PIC('champion'), faction: 'league', voice: 1.05 },
  coral: { name: 'Coral', pic: NPC_PIC('leader_2'), faction: 'league', voice: 1.1 },
  rocco: { name: 'Rocco', pic: NPC_PIC('leader_4'), faction: 'league', voice: 0.8 },
  vesper: { name: 'Vesper', pic: NPC_PIC('leader_5'), faction: 'league', voice: 1.0 },
  isolde: { name: 'Isolde', pic: NPC_PIC('leader_6'), faction: 'league', voice: 1.2 },
  bram: { name: 'Bram', pic: NPC_PIC('leader_8'), faction: 'league', voice: 0.7 },
  elderoot: { name: 'Elderoot', pic: MON_PIC('elderoot'), faction: 'legend', voice: 0.55 },
  fulminyx: { name: 'Fulminyx', pic: MON_PIC('fulminyx'), faction: 'legend', voice: 1.3 },
  voidmind: { name: 'Voidmind', pic: MON_PIC('voidmind'), faction: 'legend', voice: 0.6 },
  somnara: { name: 'Somnara', pic: MON_PIC('somnara'), faction: 'legend', voice: 1.4 },
  psylith: { name: 'Psylith', pic: MON_PIC('psylith'), faction: 'legend', voice: 0.8 },
  log: { name: 'Project Lithos - Lab Log', pic: 'textures/dbm/qt_icon', faction: 'hollow', voice: 1.3 },
  narrator: { name: '...', pic: 'textures/dbm/qt_icon', faction: 'folk', voice: 1 },
};
const COLOR: Record<Faction, string> = { hero: '§9', rival: '§c', hollow: '§5', legend: '§6', elder: '§2', league: '§e', ally: '§b', folk: '§7' };

/** Chapter tag shown in the corner of the box while a scene runs (per player). */
const tags = new Map<string, string>();
export function setDialogTag(p: Player, t: string) { if (t) tags.set(p.id, t); else tags.delete(p.id); }

/** Fills {p} player, {s} starter, {rs} rival's starter, {lead} lead DBMon. */
export function fmt(p: Player, text: string): string {
  const d = getData(p);
  const name = (k?: string) => (k && SPECIES_BY_KEY[k] ? SPECIES_BY_KEY[k].name : 'partner');
  const lead = d.party.find((m) => m.hp > 0) ?? d.party[0];
  return text
    .replace(/\{p\}/g, p.name)
    .replace(/\{s\}/g, name(d.starter))
    .replace(/\{rs\}/g, name(d.story?.rs))
    .replace(/\{lead\}/g, lead ? (lead.nick || name(lead.sp)) : 'partner');
}

/** One line. Returns the choice index, 0 for "next", -1 when closed. */
export async function say(p: Player, who: string | Speaker, text: string, choices?: string[], ent?: Entity): Promise<number> {
  if (!p.isValid) return -1;
  const sp = typeof who === 'string' ? SPEAKERS[who] ?? { name: who, pic: 'textures/dbm/qt_icon', faction: 'folk' as Faction } : who;
  const body = fmt(p, text);
  const ch = choices?.map((c) => fmt(p, c));
  if (isValid(ent)) npcAnim(ent, 'talk');
  psound(p, 'random.click', 0.35, sp.voice ?? 1);
  if (cobbleUI(p)) {
    const f = dialogForm({ name: sp.name, pic: sp.pic, faction: sp.faction, tag: tags.get(p.id) ?? '', choices: ch });
    const r = await choose(p, f.title, body, f.buttons);
    if (r < 0) return -1;
    return ch && ch.length ? Math.min(r, ch.length - 1) : 0;
  }
  const r = await choose(p, `${COLOR[sp.faction]}§l${sp.name}`, body, ch && ch.length ? ch.map((c) => ({ text: c })) : [{ text: '§l>>' }]);
  return r < 0 ? -1 : r;
}

export type Line = [who: string, text: string] | { who: string; text: string; choices?: string[]; on?: (i: number) => void | Promise<void>; ent?: Entity };
/** A conversation. Stops early when the player closes the box (skip). Returns false if skipped. */
export async function talk(p: Player, lines: Line[], ents: Record<string, Entity | undefined> = {}): Promise<boolean> {
  for (const l of lines) {
    const L = Array.isArray(l) ? { who: l[0], text: l[1] } : l;
    const c = 'choices' in L ? L.choices : undefined;
    const e = ('ent' in L ? L.ent : undefined) ?? ents[L.who];
    const r = await say(p, L.who, L.text, c, e);
    if ('on' in L && L.on) await L.on(Math.max(0, r));
    if (r < 0) return false;
  }
  return true;
}
