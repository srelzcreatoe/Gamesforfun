import { Block, Entity, ItemStack, Player, system, Vector3 } from '@minecraft/server';
import { progress } from './bus';
import { data, PData, save } from './data';
import { isSwinging, markAlert, state } from './powers';
import { forceWear, stripSuit, SUIT_BY_ID, worn } from './suits';
import {
  actionbar, bar, clamp, effect, particle, pick, psound, rand, safe, sound, tell, title, V, valid,
} from './util';

export const STAGE_NAMES = ['Human', 'Bitten', 'Mutating', 'Full Mutation'];

/** First bite / first dose: powers awaken. */
export function grantPowers(p: Player, source: 'bite' | 'hormone' | 'skip') {
  const d = data(p);
  if (d.powers) return;
  d.powers = true;
  d.hormone = Math.max(d.hormone, 1);
  save(p);
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.3, holdTime: 0.8, fadeOutTime: 1.6 }, fadeColor: { red: 0.55, green: 0.0, blue: 0.0 } }));
  effect(p, 'nausea', 120, 0);
  psound(p, 'spidey.sense', 1, 0.8);
  system.runTimeout(() => {
    title(p, '§c§lPOWERS AWAKENED', source === 'bite'
      ? '§fThe spider\'s venom rewrites your DNA'
      : '§fArachnid hormones flood your system', 80);
    tell(p, '§fYou can §ecrawl walls§f, feel §espider-sense§f, survive big falls and hit hard. ' +
      'Craft §eWeb Shooters§f (iron, redstone, web fluid) to swing!');
  }, 25);
  progress(p, 'bitten');
}

export function drinkHormone(p: Player) {
  const d = data(p);
  if (!d.powers) {
    grantPowers(p, 'hormone');
    progress(p, 'hormone');
    return;
  }
  const before = d.hormone;
  d.hormone = clamp(d.hormone + 1, 1, 3);
  d.instability = clamp(d.instability + 25, 0, 100);
  save(p);
  sound(p.dimension, 'spidey.hormone', p.location);
  particle(p.dimension, 'spidey:rift_spark', V.add(p.location, { x: 0, y: 1, z: 0 }));
  effect(p, 'nausea', 100, 0);
  if (d.hormone === 2 && before < 2) {
    title(p, '§d§lMUTATION: STAGE 2', '§fYour body makes its own webbing now', 80);
    giveOrganicWebs(p);
    tell(p, '§fNew power: §dOrganic Webs§f — no shooters, no fluid. Overusing them destabilises your DNA.');
  } else if (d.hormone === 3 && before < 3) {
    title(p, '§5§lFULL MUTATION', '§fNight vision. Faster climbing. Stronger. Less stable.', 80);
  } else {
    actionbar(p, `§dDNA instability rises: ${Math.round(d.instability)}%`);
  }
  progress(p, 'hormone');
}

export function giveOrganicWebs(p: Player) {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  if (!inv) return;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === 'spidey:organic_webs') return;
  const left = inv.addItem(new ItemStack('spidey:organic_webs', 1));
  if (left) p.dimension.spawnItem(left, p.location);
}

export function drinkSuppressant(p: Player) {
  const d = data(p);
  sound(p.dimension, 'spidey.hormone', p.location, 1, 0.7);
  if (d.instability < 20 && d.hormone >= 2) {
    d.hormone--;
    title(p, '§b§lSTABILISED', `§fMutation reversed to stage ${d.hormone}: ${STAGE_NAMES[d.hormone]}`, 60);
  } else {
    d.instability = clamp(d.instability - 60, 0, 100);
    actionbar(p, `§bDNA stabilised. Instability ${Math.round(d.instability)}%`);
  }
  if (d.episodeUntil > system.currentTick) endEpisode(p, d);
  save(p);
  progress(p, 'suppress');
}

function startEpisode(p: Player, d: PData) {
  d.episodeUntil = system.currentTick + 300;
  d.stats.episodes++;
  save(p);
  title(p, '§4§lMUTATION EPISODE', '§fYour DNA is fighting itself! (Drink a Suppressant Serum)', 70);
  effect(p, 'nausea', 300, 0);
  effect(p, 'slowness', 300, 0);
  effect(p, 'hunger', 300, 1);
  psound(p, 'spidey.sense', 1, 0.5);
  markAlert(p);
}

function endEpisode(p: Player, d: PData) {
  d.episodeUntil = 0;
  d.instability = Math.min(d.instability, 55);
  safe(() => p.removeEffect('nausea'));
  safe(() => p.removeEffect('slowness'));
  actionbar(p, '§aThe episode passes. You got through it.');
  progress(p, 'episode');
  save(p);
}

function episodeTick(p: Player, d: PData) {
  // involuntary web bursts
  if (Math.random() < 0.35) {
    const dir = V.norm({ x: rand(-1, 1), y: rand(0.1, 0.8), z: rand(-1, 1) });
    const ball = safe(() => p.dimension.spawnEntity('spidey:web_ball', V.add(p.getHeadLocation(), dir)));
    const proj = ball && safe(() => ball.getComponent('minecraft:projectile'));
    if (proj) {
      proj.owner = p;
      proj.shoot(V.mul(dir, 1.6));
    }
    sound(p.dimension, 'spidey.thwip', p.location, 0.8, rand(0.6, 0.9));
  }
  particle(p.dimension, 'spidey:glitch', p.location);
  if (system.currentTick >= d.episodeUntil) endEpisode(p, d);
}

// ------------------------------------------------------------------ symbiote
const WHISPERS = [
  'You could hit harder. Let us.', 'They don\'t appreciate you.', 'Why hold back?',
  'We are stronger together.', 'Nobody tells us what to do.', 'Keep the suit. Keep the power.',
];

export function bondSymbiote(p: Player, sym?: Entity) {
  const d = data(p);
  if (d.bonded) return;
  if (sym && valid(sym)) {
    particle(sym.dimension, 'spidey:goo', sym.location);
    safe(() => sym.remove());
  }
  d.bonded = true;
  d.corruption = Math.max(d.corruption, 5);
  save(p);
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.2, holdTime: 0.6, fadeOutTime: 1.2 }, fadeColor: { red: 0, green: 0, blue: 0 } }));
  sound(p.dimension, 'spidey.bond', p.location);
  system.runTimeout(() => {
    forceWear(p, 'black');
    particle(p.dimension, 'spidey:goo', V.add(p.location, { x: 0, y: 1, z: 0 }));
    title(p, '§0§l§fBONDED', '§7The black suit flows over you...', 80);
    tell(p, '§fThe symbiote has bonded with you. §8Black Suit§f: more strength, faster swings — and a temper. ' +
      'Watch your §5corruption§f meter.');
  }, 10);
  progress(p, 'bond');
}

/** Ringing a bell shakes the symbiote loose (classic church bell moment). */
export function onBellRung(p: Player, block: Block): boolean {
  const d = data(p);
  const w = worn(p);
  const wearingBlack = (w.counts['black'] ?? 0) > 0;
  stunVenomNear(block);
  if (!wearingBlack && !d.bonded) return false;
  stripSuit(p, 'black', false);
  d.bonded = false;
  d.corruption = 0;
  save(p);
  effect(p, 'slowness', 60, 2);
  sound(p.dimension, 'spidey.symbiote', p.location, 1.2, 0.7);
  for (let i = 0; i < 4; i++) particle(p.dimension, 'spidey:goo', V.add(p.location, { x: 0, y: 1 + i * 0.4, z: 0 }));
  title(p, '§f§lFREE', '§7The bell\'s toll tears the symbiote away', 70);
  progress(p, 'bell_venom');
  return true;
}

function stunVenomNear(block: Block) {
  const venoms = safe(() => block.dimension.getEntities({ location: block.location, maxDistance: 28, type: 'spidey:venom' }), []) ?? [];
  for (const v of venoms) {
    safe(() => v.setProperty('spidey:anim', 4));
    effect(v, 'slowness', 100, 6, true);
    effect(v, 'weakness', 100, 2, true);
    safe(() => v.setDynamicProperty('spidey:stun', system.currentTick + 100));
    sound(v.dimension, 'spidey.roar', v.location, 1, 1.4);
  }
}

// ------------------------------------------------------------------ periodic effects (every 20 ticks)
export function tickMutation(p: Player) {
  const d = data(p);
  const w = worn(p);
  const suit = SUIT_BY_ID[w.full ?? ''];
  const t = system.currentTick;

  if (d.powers || suit) {
    // base powers + suit bonuses, refreshed quietly
    const speed = Math.max(d.powers ? 0 : -1, suit?.speed ?? -1);
    const jump = Math.max(d.powers ? 1 : -1, suit?.jump ?? -1);
    let strength = Math.max(d.hormone >= 3 ? 0 : -1, suit?.strength ?? -1);
    const resist = suit?.resist ?? -1;
    if (d.bonded && d.corruption >= 100) strength = Math.max(strength, 2);
    if (speed >= 0 && !isSwinging(p)) effect(p, 'speed', 50, speed);
    if (jump >= 0 && !p.isSneaking) effect(p, 'jump_boost', 50, jump);
    if (strength >= 0) effect(p, 'strength', 50, strength);
    if (resist >= 0) effect(p, 'resistance', 50, resist);
    if ((d.hormone >= 3 || w.full === 'multiverse') && t % 200 < 20) effect(p, 'night_vision', 420, 0);
  }

  if (d.powers && d.hormone >= 2) {
    d.instability = clamp(d.instability + (d.hormone >= 3 ? 0.025 : 0.009), 0, 100);
    if (d.episodeUntil > t) episodeTick(p, d);
    else if (d.instability >= 100) startEpisode(p, d);
  } else if (d.episodeUntil > t) {
    episodeTick(p, d);
  }

  const black = w.full === 'black' || d.bonded;
  if (black) {
    d.corruption = clamp(d.corruption + 0.04, 0, 100);
    if (d.corruption > 50 && Math.random() < 0.06) {
      actionbar(p, `§8§o"${pick(WHISPERS)}"`);
      markAlert(p);
      particle(p.dimension, 'spidey:goo', V.add(p.location, { x: 0, y: 1.2, z: 0 }));
    }
    if (d.corruption >= 100 && t % 600 < 20) {
      effect(p, 'darkness', 60, 0);
      title(p, '', '§8The symbiote is in control. §7Find a bell...', 50);
    }
  } else if (d.corruption > 0) {
    d.corruption = clamp(d.corruption - 0.2, 0, 100);
  }
  if (t % 100 < 20) save(p);
}

/** Small status line shown while holding a web tool or the phone. */
export function statusLine(p: Player): string {
  const d = data(p);
  const parts: string[] = [];
  const st = state(p);
  if (st.swing) parts.push('§fSWINGING §7(use: let go · jump: reel in)');
  else if (st.crawl) parts.push('§fWALL-CRAWL §7(sneak: let go · jump: wall-jump)');
  parts.push(`§c${STAGE_NAMES[d.hormone]}`);
  if (d.hormone >= 2) parts.push(`§dDNA ${bar(d.instability / 100, 8, '§d', '§8')}`);
  if (d.bonded || d.corruption > 0) parts.push(`§5SYM ${bar(d.corruption / 100, 8, '§5', '§8')}`);
  return parts.join(' §8| ');
}

export function hormonePos(p: Player): Vector3 {
  return p.location;
}
