// World-side DBMon entities: wild spawns, sending out / recalling party members, entity <-> data.
import { Entity, Player, Dimension, Vector3, EntityTameableComponent, system } from '@minecraft/server';
import type { MonData } from '../core/types';
import { SPECIES_BY_KEY } from '../core/data';
import { maxHp, displayName } from '../core/mon';
import { getData, markDirty } from './store';
import { isValid, particle, sound, sizeVars, errorLog, groundAt, add, yawVec } from './util';
import META from '../../build/gen/meta.json';

export interface MetaInfo { w: number; h: number; seat: number | null; size: string; plan: string; cy: number; top: number }
export const meta = (key: string): MetaInfo => (META as Record<string, MetaInfo>)[key] ?? { w: 0.8, h: 0.9, seat: null, size: 'm', plan: 'quad', cy: 0.45, top: 0.9 };

export const POSE = { normal: 0, battle: 1, sleep: 2, faint: 3, sit: 4, display: 5 } as const;
export const TINT = { none: 0, burn: 1, poison: 2, par: 3, frz: 4, flash: 5, shadow: 6, heal: 7, gold: 8, capture: 9 } as const;

const P_MON = 'dbm:mon';
const P_OWNER = 'dbm:owner';
const P_UID = 'dbm:uid';

export function isDbMon(e: Entity): boolean {
  try { return e.typeId.startsWith('dbmon:') && !!SPECIES_BY_KEY[e.typeId.slice(6)]; } catch { return false; }
}
export function monOf(e: Entity): MonData | undefined {
  try {
    const raw = e.getDynamicProperty(P_MON);
    if (typeof raw === 'string') return JSON.parse(raw) as MonData;
  } catch { /* ignore */ }
  return undefined;
}
export function setMonOf(e: Entity, m: MonData) { try { e.setDynamicProperty(P_MON, JSON.stringify(m)); } catch { /* ignore */ } }
export function ownerIdOf(e: Entity): string | undefined {
  try { const o = e.getDynamicProperty(P_OWNER); return typeof o === 'string' && o ? o : undefined; } catch { return undefined; }
}
export const isWild = (e: Entity) => isDbMon(e) && !ownerIdOf(e);

/** Battle form (Mega / Shadow) of an entity; only species with a Mega form have the property. */
export function setForm(e: Entity | undefined, m: MonData) {
  if (!isValid(e) || !SPECIES_BY_KEY[m.sp]?.mega) return;
  try { e.setProperty('dbmon:form', m.fm ? 1 : 0); } catch { /* ignore */ }
}
export function setPose(e: Entity | undefined, pose: number) { if (isValid(e)) try { e.setProperty('dbmon:pose', pose); } catch { /* ignore */ } }
export function setTint(e: Entity | undefined, tint: number) { if (isValid(e)) try { e.setProperty('dbmon:tint', tint); } catch { /* ignore */ } }
export function play(e: Entity | undefined, anim: string, blendOut = 0.2) {
  if (!isValid(e)) return;
  try { e.playAnimation(`animation.dbmon.${e.typeId.slice(6)}.${anim}`, { blendOutTime: blendOut }); } catch { /* ignore */ }
}
export function cry(e: Entity | undefined, pitch = 1) {
  if (!isValid(e)) return;
  sound(e.dimension, `dbmon.cry.${e.typeId.slice(6)}`, e.location, 1, pitch);
}
export function statusTint(st: string): number {
  return st === 'brn' ? TINT.burn : st === 'psn' || st === 'tox' ? TINT.poison : st === 'par' ? TINT.par : st === 'frz' ? TINT.frz : TINT.none;
}

/** Name tag shown above a mon. */
export function nameTagFor(m: MonData, owned: boolean): string {
  const sp = SPECIES_BY_KEY[m.sp];
  const shiny = m.shiny ? '§e★ ' : '';
  const mega = m.fm && sp?.mega ? (sp.mega.form === 'shadow' ? '§4◆ ' : '§d✦ ') : '';
  const name = owned ? `§b${m.nick || (m.fm && sp?.mega ? sp.mega.name : sp?.name ?? m.sp)}` : `§f${m.fm && sp?.mega ? sp.mega.name : sp?.name ?? m.sp}`;
  return `${shiny}${mega}${name} §7Lv.${m.lv}`;
}

/** Spawn a wild mon entity for given data at a location. */
export function spawnWild(dim: Dimension, loc: Vector3, m: MonData): Entity | undefined {
  try {
    const e = dim.spawnEntity(`dbmon:${m.sp}`, loc);
    setMonOf(e, m);
    if (m.shiny) e.setProperty('dbmon:shiny', true);
    e.nameTag = nameTagFor(m, false);
    return e;
  } catch (err) { errorLog('spawnWild', err); return undefined; }
}

// --------------------------------------------------------------------------------- party entities
const outEntities = new Map<string, Entity>(); // player id -> sent-out entity

export function sentOut(p: Player): Entity | undefined {
  const e = outEntities.get(p.id);
  if (isValid(e)) return e;
  outEntities.delete(p.id);
  return undefined;
}

/** Writes the live entity's data back (HP etc. are only changed in data, so only nickname/pose need syncing). */
export function partyIndexByUid(p: Player, uid: string) { return getData(p).party.findIndex((m) => m.uid === uid); }

export function recall(p: Player, silent = false) {
  const e = sentOut(p);
  const d = getData(p);
  d.out = '';
  markDirty(p);
  if (!e) return;
  outEntities.delete(p.id);
  if (!silent) {
    particle(e.dimension, 'dbmon:recall', add(e.location, { x: 0, y: meta(e.typeId.slice(6)).cy, z: 0 }), sizeVars(Math.max(0.5, meta(e.typeId.slice(6)).h * 0.6)));
    sound(e.dimension, 'dbmon.sfx.recall', e.location);
  }
  try { e.remove(); } catch { /* ignore */ }
}

/** Send out a party member next to the player as an owned companion. */
export function sendOut(p: Player, idx: number, opts: { at?: Vector3; frozen?: boolean } = {}): Entity | undefined {
  const d = getData(p);
  const m = d.party[idx];
  if (!m) return undefined;
  recall(p, true);
  const dim = p.dimension;
  let at = opts.at;
  if (!at) {
    const f = yawVec(p.getRotation().y);
    const tgt = add(p.location, { x: f.x * 2, y: 0, z: f.z * 2 });
    at = groundAt(dim, tgt.x, tgt.y + 1, tgt.z, 4) ?? p.location;
  }
  try {
    const e = dim.spawnEntity(`dbmon:${m.sp}`, at, { spawnEvent: opts.frozen ? 'dbmon:to_frozen' : 'dbmon:to_owned' });
    e.setDynamicProperty(P_OWNER, p.id);
    e.setDynamicProperty(P_UID, m.uid);
    setMonOf(e, m);
    if (m.shiny) e.setProperty('dbmon:shiny', true);
    setForm(e, m);
    e.nameTag = nameTagFor(m, true);
    e.addTag('dbmon_owned');
    e.addTag(`dbmon_owner_${p.id}`);
    try { (e.getComponent('minecraft:tameable') as EntityTameableComponent | undefined)?.tame(p); } catch { /* not tameable */ }
    if (opts.frozen) system.runTimeout(() => { if (isValid(e)) e.triggerEvent('dbmon:to_frozen'); }, 2);
    outEntities.set(p.id, e);
    d.out = m.uid;
    markDirty(p);
    const mm = meta(m.sp);
    particle(dim, 'dbmon:sendout', add(at, { x: 0, y: mm.cy, z: 0 }));
    particle(dim, 'dbmon:ring', add(at, { x: 0, y: 0.1, z: 0 }), ringVars('#8ad8ff', Math.max(0.6, mm.w)));
    sound(dim, 'dbmon.sfx.sendout', at);
    play(e, 'sendout');
    system.runTimeout(() => cry(e), 6);
    if (m.hp <= 0) setPose(e, POSE.faint);
    return e;
  } catch (err) { errorLog('sendOut', err); return undefined; }
}

import { MolangVariableMap } from '@minecraft/server';
import { hexToRGB } from './util';
export function ringVars(hex: string, size: number) {
  const v = new MolangVariableMap();
  v.setColorRGBA('variable.color', { ...hexToRGB(hex), alpha: 1 });
  v.setFloat('variable.size', size);
  return v;
}

/** Remove stray owned entities whose owner is gone or that no longer match the party (e.g. after a crash). */
export function cleanupOwned(dim: Dimension, onlinePlayerIds: Set<string>) {
  try {
    for (const e of dim.getEntities({ tags: ['dbmon_owned'] })) {
      const o = ownerIdOf(e);
      const tracked = o ? outEntities.get(o) : undefined;
      if (!o || !onlinePlayerIds.has(o) || (tracked && tracked.id !== e.id) || !tracked) {
        // an owned entity we are not tracking (left over from a previous session)
        if (!tracked || tracked.id !== e.id) e.remove();
      }
    }
  } catch { /* ignore */ }
}

/** Keep the companion's name/HP tag fresh. */
export function refreshOut(p: Player) {
  const e = sentOut(p);
  if (!e) return;
  const d = getData(p);
  const m = d.party.find((x) => x.uid === d.out);
  if (!m) { recall(p, true); return; }
  const tag = nameTagFor(m, true);
  if (e.nameTag !== tag) e.nameTag = tag;
  setMonOf(e, m);
}

export function hpRatio(m: MonData) { return m.hp / Math.max(1, maxHp(m)); }
