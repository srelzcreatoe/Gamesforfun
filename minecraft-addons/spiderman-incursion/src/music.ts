import { Player, system } from '@minecraft/server';
import { data } from './data';
import { safe } from './util';

/**
 * The add-on's own soundtrack (tools/gen_music.py, original compositions):
 *   theme       - swinging around your world...
 *   rooftops    - ...and its quieter late-night partner: the two take turns
 *   symbiote    - bonded to the symbiote / the Back in Black saga
 *   incursion   - inside the ruined city
 *   doomsday    - saga 6: Doom's machines are in your world
 *   battleworld - saga 7: the patchwork planet
 *   boss        - boss fights
 *   doom        - the fights against Doctor Doom
 *   farewell    - goodbyes and endings (cutscenes)
 *   victory     - a short stinger when a saga is completed
 * The track follows what you're doing, cross-fading between tracks. Settings > Music turns it off.
 */
export type Track = 'theme' | 'rooftops' | 'symbiote' | 'incursion' | 'doomsday' | 'battleworld' | 'boss' | 'doom' | 'farewell';

interface MusicState {
  playing?: Track;
  lastSwing: number;
  stingerUntil: number;
  since: number;       // when the current track started
  swingTrack: 'theme' | 'rooftops';
}

const states = new Map<string, MusicState>();

function st(p: Player): MusicState {
  let s = states.get(p.id);
  if (!s) {
    s = { lastSwing: -99999, stingerUntil: 0, since: 0, swingTrack: Math.random() < 0.5 ? 'theme' : 'rooftops' };
    states.set(p.id, s);
  }
  return s;
}

const VOLUME: Record<Track, number> = {
  theme: 0.7, rooftops: 0.7, symbiote: 0.75, incursion: 0.8, doomsday: 0.75, battleworld: 0.8, boss: 0.85, doom: 0.9, farewell: 0.85,
};
/** How long a swing track plays before the other one takes over (ticks). */
const TURN = 20 * 130;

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

/** The music of a cutscene: it takes over for `ticks`, then the game's own choice comes back. */
export function sceneMusic(p: Player, track: Track, ticks: number) {
  if (!data(p).settings.music) return;
  const s = st(p);
  s.stingerUntil = system.currentTick + ticks;
  s.playing = track;
  s.since = system.currentTick;
  safe(() => p.playMusic(`spidey.music.${track}`, { fade: 1.2, loop: true, volume: VOLUME[track] }));
}

/**
 * Called every 2 seconds with what the player is doing right now.
 */
export function tickMusic(p: Player, ctx: { boss: boolean; doom: boolean; city: boolean; battle: boolean; symbiote: boolean; saga: number }) {
  const s = st(p);
  const d = data(p);
  if (!d.settings.music) {
    stopMusic(p);
    return;
  }
  if (system.currentTick < s.stingerUntil) return;
  let want: Track | undefined;
  const swinging = system.currentTick - s.lastSwing < 1200;
  if (ctx.doom) want = 'doom';
  else if (ctx.boss) want = 'boss';
  else if (ctx.battle) want = 'battleworld';
  else if (ctx.saga === 6) want = 'doomsday';
  else if (ctx.city) want = 'incursion';
  else if (ctx.symbiote && (ctx.saga === 2 || swinging)) want = 'symbiote';
  else if (swinging) {
    // the two swing tracks take turns, so a long night out doesn't loop one tune
    if (s.playing === s.swingTrack && system.currentTick - s.since > TURN) s.swingTrack = s.swingTrack === 'theme' ? 'rooftops' : 'theme';
    want = s.swingTrack;
  }
  if (want === s.playing) return;
  if (!want) {
    // leave the world's own music alone once we're done
    stopMusic(p);
    return;
  }
  if ((s.playing === 'theme' || s.playing === 'rooftops') && !swinging) s.swingTrack = s.playing === 'theme' ? 'rooftops' : 'theme';
  s.playing = want;
  s.since = system.currentTick;
  safe(() => p.playMusic(`spidey.music.${want}`, { fade: 2.5, loop: true, volume: VOLUME[want] }));
}

export function dropMusic(id: string) {
  states.delete(id);
}
