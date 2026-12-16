import { Entity, Player } from '@minecraft/server';
import { safe } from './util';

/**
 * Status effects the add-on keeps on a player (powers, suit perks, stats).
 *
 * Effects are applied through the /effect command with hideParticles = true: no swirls around the
 * player. They are only re-applied when missing, at the wrong level, or about to run out, so the
 * HUD icons don't flicker. Effects the add-on no longer wants are removed, but only if they are
 * still at the level the add-on gave (a potion the player drank is left alone).
 */
const owned = new Map<string, Map<string, number>>();

// health_boost gets a very long duration: re-applying it can reset the extra hearts
const SECONDS: Record<string, number> = { health_boost: 1800 };
const REFRESH: Record<string, number> = { health_boost: 120, night_vision: 15 };

export function hidden(e: Entity, id: string, seconds: number, amp = 0) {
  safe(() => e.runCommand(`effect @s ${id} ${Math.max(1, Math.round(seconds))} ${Math.max(0, Math.floor(amp))} true`));
}

/** Make the player's managed effects match `want` (effect id -> amplifier). */
export function syncEffects(p: Player, want: Record<string, number>) {
  let mine = owned.get(p.id);
  if (!mine) {
    mine = new Map();
    owned.set(p.id, mine);
  }
  for (const [id, amp] of Object.entries(want)) {
    if (amp < 0) continue;
    const cur = safe(() => p.getEffect(id));
    const ok = cur && cur.amplifier === amp && cur.duration > (REFRESH[id] ?? 10) * 20;
    if (!ok && (!cur || cur.amplifier <= amp || mine.get(id) === cur.amplifier)) {
      if (cur && cur.amplifier !== amp) safe(() => p.removeEffect(id));
      hidden(p, id, SECONDS[id] ?? 60, amp);
    }
    mine.set(id, amp);
  }
  for (const [id, amp] of [...mine.entries()]) {
    if ((want[id] ?? -1) >= 0) continue;
    const cur = safe(() => p.getEffect(id));
    if (cur && cur.amplifier === amp) safe(() => p.removeEffect(id));
    mine.delete(id);
  }
}

export function forgetEffects(id: string) {
  owned.delete(id);
}
