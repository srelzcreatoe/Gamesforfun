import { Player } from '@minecraft/server';

/** Tiny event bus so gameplay systems can report progress to the saga tracker without import cycles. */
export type Progress =
  | 'bitten' | 'swing' | 'web' | 'zip' | 'kill' | 'kill_black' | 'bond' | 'meteor_found' | 'bell_venom'
  | 'venom_dead' | 'organic_web' | 'episode' | 'suppress' | 'hormone' | 'rift_enter' | 'echo' | 'arena'
  | 'bosses_dead' | 'deadpool_dead' | 'wolverine_dead' | 'core_dead' | 'thug'
  | 'cure_doc_ock' | 'cure_sandman' | 'cure_electro' | 'cure_lizard' | 'cure_goblin'
  | 'site_apartment' | 'site_trainyard' | 'site_quarry' | 'site_powerstation' | 'site_sewerlab' | 'site_tower'
  | 'backpack';

type Fn = (p: Player, kind: Progress, amount: number) => void;
const subs: Fn[] = [];

export function onProgress(fn: Fn) {
  subs.push(fn);
}

export function progress(p: Player, kind: Progress, amount = 1) {
  for (const fn of subs) {
    try {
      fn(p, kind, amount);
    } catch (e) {
      console.warn(`[spidey] progress handler failed: ${e}`);
    }
  }
}
