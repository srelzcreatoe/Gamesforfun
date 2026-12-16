import { Player, system } from '@minecraft/server';
import { data } from './data';
import { safe } from './util';

/**
 * The add-on's own soundtrack (tools/gen_music.py, original compositions):
 *   theme      - swinging around your world
 *   symbiote   - bonded to the symbiote / the Back in Black saga
 *   incursion  - inside the ruined city
 *   boss       - boss fights (Venom, Deadpool & Wolverine)
 *   victory    - a short stinger when a saga is completed
 * The track follows what you're doing, cross-fading between tracks. Settings > Music turns it off.
 */
export type Track = 'theme' | 'symbiote' | 'incursion' | 'boss';

interface MusicState {
  playing?: Track;
  lastSwing: number;
  stingerUntil: number;
}

const states = new Map<string, MusicState>();

function st(p: Player): MusicState {
  let s = states.get(p.id);
  if (!s) {
    s = { lastSwing: -99999, stingerUntil: 0 };
    states.set(p.id, s);
  }
  return s;
}

const VOLUME: Record<Track, number> = { theme: 0.7, symbiote: 0.75, incursion: 0.8, boss: 0.85 };

/** Remember that the player is swinging (the theme plays while you travel by web). */
export function noteSwing(p: Player) {
  st(p).lastSwing = system.currentTick;
}

export function stopMusic(p: Player) {
  const s = st(p);
  if (s.playing) safe(() => p.stopMusic());
  s.playing = undefined;
}

export function victoryStinger(p: Player) {
  if (!data(p).settings.music) return;
  const s = st(p);
  s.stingerUntil = system.currentTick + 220;
  s.playing = undefined;
  safe(() => p.playMusic('spidey.music.victory', { fade: 0.5, loop: false, volume: 0.9 }));
}

/**
 * Called every 2 seconds with what the player is doing right now.
 */
export function tickMusic(p: Player, ctx: { boss: boolean; city: boolean; symbiote: boolean; saga: number }) {
  const s = st(p);
  const d = data(p);
  if (!d.settings.music) {
    stopMusic(p);
    return;
  }
  if (system.currentTick < s.stingerUntil) return;
  let want: Track | undefined;
  if (ctx.boss) want = 'boss';
  else if (ctx.city) want = 'incursion';
  else if (ctx.symbiote && (ctx.saga === 2 || system.currentTick - s.lastSwing < 1200)) want = 'symbiote';
  else if (system.currentTick - s.lastSwing < 1200) want = 'theme';
  if (want === s.playing) return;
  if (!want) {
    // leave the world's own music alone once we're done
    stopMusic(p);
    return;
  }
  s.playing = want;
  safe(() => p.playMusic(`spidey.music.${want}`, { fade: 2.5, loop: true, volume: VOLUME[want] }));
}

export function dropMusic(id: string) {
  states.delete(id);
}
