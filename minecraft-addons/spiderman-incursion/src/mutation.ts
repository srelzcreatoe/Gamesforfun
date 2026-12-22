import { Block, Entity, ItemStack, Player, system, Vector3 } from '@minecraft/server';
import { progress } from './bus';
import { data, PData, save } from './data';
import { ensureAbilities } from './abilities';
import { biteScene, bondScene } from './cinema';
import { syncEffects } from './effects';
import { markAlert, rushing, state } from './powers';
import { extraHearts, rank, regenLevel, resistAmp, speedAmp, strengthAmp } from './stats';
import { forceWear, giveSuit, ownedSuits, stripSuit, SUIT_BY_ID, worn } from './suits';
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
  progress(p, 'bitten');
  if (!ownedSuits(p).length) giveSuit(p, 'homemade');
  const reveal = () => {
    if (!valid(p)) return;
    title(p, '§c§lAWAKENED', source === 'bite'
      ? '§fThe spider\'s venom rewrites your DNA'
      : source === 'hormone' ? '§fArachnid hormones flood your system' : '§fWith great power...', 80);
    ensureAbilities(p);
    tell(p, '§fYour abilities are in your hotbar now: §bhold Web Swing§f to swing, §cSpider Strike§f to fight. ' +
      `You can §ecrawl walls§f, feel §espider-sense§f and survive any fall. You have §e${data(p).hero.points} stat points§f: ` +
      'spend them in §cSpider Wheel > Stats§f.');
  };
  if (source === 'skip') {
    psound(p, 'spidey.sense', 1, 0.8);
    reveal();
    return;
  }
  biteScene(p, reveal, source === 'bite');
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
    title(p, '§d§lSTAGE 2', '§fYou make your own webs now', 80);
    giveOrganicWebs(p);
    tell(p, '§fNew power: §dOrganic Webs§f — no shooters, no fluid. Overusing them destabilises your DNA.');
  } else if (d.hormone === 3 && before < 3) {
    title(p, '§5§lFULL MUTATION', '§fStronger, faster, less stable', 80);
  } else {
    actionbar(p, `§dDNA instability rises: ${Math.round(d.instability)}%`);
  }
  progress(p, 'hormone');
}

/** Stage 2: the web abilities switch to their organic versions (no wrist shooters). */
export function giveOrganicWebs(p: Player) {
  ensureAbilities(p);
}

export function drinkSuppressant(p: Player) {
  const d = data(p);
  sound(p.dimension, 'spidey.hormone', p.location, 1, 0.7);
  if (d.instability < 20 && d.hormone >= 2) {
    d.hormone--;
    title(p, '§b§lSTABILISED', `§fBack to stage ${d.hormone}`, 60);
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
  title(p, '§4§lMUTATING', '§fDrink a Suppressant Serum!', 70);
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
  d.corruption = Math.max(d.corruption, 1);
  save(p);
  sound(p.dimension, 'spidey.bond', p.location);
  const wear = () => {
    if (!valid(p)) return;
    forceWear(p, 'black');
    ensureAbilities(p);
    particle(p.dimension, 'spidey:goo', V.add(p.location, { x: 0, y: 1, z: 0 }));
  };
  const done = () => {
    if (!valid(p)) return;
    title(p, '§f§lBONDED', '§7Stronger than any suit on Earth', 80);
    tell(p, '§fThe symbiote has taken hold. While you wear the full §8Symbiote Suit§f you get its strength, its ' +
      'healing and the §8Symbiote§f ability (in your hotbar, next to the others). It is still settling in: darkness comes and goes until the ' +
      '§5bond§f reaches 100%, then it stops. Take the suit off and its powers go with it.');
  };
  bondScene(p, wear, done);
  progress(p, 'bond');
}

export function giveItemOnce(p: Player, id: string) {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  if (!inv) return;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === id) return;
  const left = inv.addItem(new ItemStack(id, 1));
  if (left) safe(() => p.dimension.spawnItem(left, p.location));
}

/** Ringing a bell shakes the symbiote loose (classic church bell moment). */
export function onBellRung(p: Player, block: Block): boolean {
  const d = data(p);
  const w = worn(p);
  const wearingBlack = (w.counts['black'] ?? 0) > 0;
  stunVenomNear(block);
  if (!wearingBlack && !d.bonded) return false;
  if (!(d.saga === 2 && d.obj === 3)) {
    // outside the story a bell only shakes the suit off you: it lands in your inventory, still yours
    if (!wearingBlack) return false;
    stripSuit(p, 'black', true);
    effect(p, 'slowness', 40, 1);
    sound(p.dimension, 'spidey.symbiote', p.location, 1.2, 0.7);
    for (let i = 0; i < 4; i++) particle(p.dimension, 'spidey:goo', V.add(p.location, { x: 0, y: 1 + i * 0.4, z: 0 }));
    title(p, '§f§lRATTLED', '§7The bell shook the suit off you', 60);
    tell(p, '§8The symbiote hates that sound. §7The suit is in your inventory: put it back on any time.');
    return true;
  }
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
  const t = system.currentTick;
  // (an episode can never outlast 15 seconds, whatever the clock did while the world was closed)
  if (d.episodeUntil > t + 300) d.episodeUntil = t + 300;

  const want = wantedEffects(d, w.full);
  // flying fast on a web: the game widens your view with speed, exactly like sprinting does
  if (d.powers && rushing(p)) want.speed = Math.min(6, (want.speed ?? -1) + 3);
  syncEffects(p, want);

  if (d.powers && d.hormone >= 2) {
    d.instability = clamp(d.instability + (d.hormone >= 3 ? 0.025 : 0.009), 0, 100);
    if (d.episodeUntil > t) episodeTick(p, d);
    else if (d.instability >= 100) startEpisode(p, d);
  } else if (d.episodeUntil > t) {
    episodeTick(p, d);
  }

  // Bonding: only while the full Symbiote Suit is on. The bond (0-100%) fills in about 80 seconds
  // of wearing it (kills speed it up). Until it is full, darkness pulses every 15 seconds and the
  // symbiote whispers; once it reaches 100% that stops for good.
  if (w.full === 'black' && d.powers && d.corruption < 100) {
    d.corruption = clamp(d.corruption + 1.25, 0, 100);
    if (d.corruption >= 100) {
      safe(() => p.removeEffect('darkness'));
      sound(p.dimension, 'spidey.bond', p.location, 1, 1.2);
      title(p, '§5§lFULLY BONDED', '§7The darkness lifts', 70);
      save(p);
    } else if (t % 300 < 20) {
      effect(p, 'darkness', 50, 0);
      psound(p, 'spidey.heartbeat', 0.8, 0.8);
      actionbar(p, `§8§o"${pick(WHISPERS)}" §r§5Bond ${Math.floor(d.corruption)}%`);
      markAlert(p);
    } else if (Math.random() < 0.05) {
      actionbar(p, `§8§o"${pick(WHISPERS)}"`);
    }
  }
  if (t % 100 < 20) save(p);
}

/**
 * Every effect the add-on keeps on a player: base powers, the suit's perks and Upgrades ranks.
 * The symbiote is an alien organism: bonding adds +4 Strength/Durability/Health ranks on top of
 * the suit itself, which already beats every Earth-made suit.
 */
export function wantedEffects(d: PData, full: string | undefined): Record<string, number> {
  const suit = SUIT_BY_ID[full ?? ''];
  const want: Record<string, number> = {};
  if (!d.powers && !suit) return want;
  const sym = d.powers && full === 'black';
  const r = (k: Parameters<typeof rank>[1]) => (d.powers ? rank(d, k, sym) : 0);
  want.speed = Math.max(speedAmp(d, sym), suit?.speed ?? -1);
  want.jump_boost = Math.max(d.powers ? 1 : -1, suit?.jump ?? -1, r('speed') >= 10 ? 2 : -1);
  // spider powers alone already mean super strength; the add-on adds its own damage per Strength point
  want.strength = Math.max(strengthAmp(d, sym), suit?.strength ?? -1, d.powers && d.hormone >= 3 ? 1 : -1);
  want.resistance = Math.min(3, Math.max(resistAmp(d, sym), suit?.resist ?? -1));
  want.health_boost = extraHearts(d, sym) / 2 - 1;
  want.regeneration = Math.max(regenLevel(d, sym), sym ? 0 : -1);
  want.night_vision = (d.powers && d.hormone >= 3) || full === 'multiverse' || sym ? 0 : -1;
  if (full === 'antivenom') want.regeneration = Math.max(want.regeneration ?? -1, 0);
  if (full === 'integrated' || full === 'doombreaker') want.fire_resistance = 0;
  if (full === 'cosmic') {
    want.regeneration = Math.max(want.regeneration ?? -1, 0);
    want.night_vision = 0;
  }
  for (const k of Object.keys(want)) if (want[k] < 0) delete want[k];
  return want;
}

/** Small status line shown while holding a web tool or the phone. */
export function statusLine(p: Player): string {
  const d = data(p);
  const parts: string[] = [];
  const st = state(p);
  if (st.swing) parts.push('§fSWINGING §7(let go of use to fling · jump at the top: Perfect Release)');
  else if (st.crawl) parts.push('§fWALL-CRAWL §7(sneak: let go · jump: wall-jump)');
  else if (st.glide) parts.push('§fWEB WINGS §7(look down to dive)');
  parts.push(`§eLv ${d.hero.level}${d.hero.points ? ` §6(+${d.hero.points})` : ''}`);
  parts.push(`§c${STAGE_NAMES[d.hormone]}`);
  if (st.focus > 0) parts.push(`§6FOCUS ${bar(st.focus / 100, 8, '§6', '§8')}`);
  if (d.hormone >= 2) parts.push(`§dDNA ${bar(d.instability / 100, 8, '§d', '§8')}`);
  if (worn(p).full === 'black' && d.corruption < 100) parts.push(`§5BOND ${bar(d.corruption / 100, 8, '§5', '§8')}`);
  return parts.join(' §8| ');
}

export function hormonePos(p: Player): Vector3 {
  return p.location;
}
