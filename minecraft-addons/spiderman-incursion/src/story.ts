import { Dimension, Player, system, Vector3, world } from '@minecraft/server';
import { onProgress, progress, Progress, quest } from './bus';
import { data, PData, save, wdata } from './data';
import { HenchOpts, setupHench } from './enemies';
import { meteorImpact, meteorScene, villainIntro } from './cinema';
import { holdBoss } from './bosses';
import { ensureAbilities } from './abilities';
import { giveItemOnce, giveOrganicWebs, grantPowers } from './mutation';
import { victoryStinger } from './music';
import { addXp, bonusPoints } from './stats';
import { giveReward, giveSuit, intoLocker, ownedSuits, SuitId, worn } from './suits';
import { ensureSite, hookLandmarks, nearestSite } from './landmarks';
import { setFinaleCheck, spawnVillainFor } from './villains';
import { battleBuilt, beginBattle, ensureFood, inBattle, openBattleRift, resetBattle } from './battleworld';
import { ensureDoomRift, resetDoomsday } from './doomsday';
import {
  actionbar, cmd, particle, psound, rand, randInt, safe, sound, tell, title, V, valid, yawDir,
} from './util';
import {
  arenaStage, beginIncursionSaga, inCity, openRiftNear, resetArena, riftNear,
} from './incursion';

export interface Objective {
  text: string;
  goal: number;
  kind: Progress | 'have' | 'wear' | 'stage';
  item?: string[];
  suits?: SuitId[];
  hint: string;
  start?: (p: Player, d: PData) => void;
  /** Already true? Then the objective completes by itself, even if it happened out of order. */
  met?: (p: Player, d: PData) => boolean;
  /** Progress read from the world instead of counted (echoes you already carry). */
  count?: (p: Player, d: PData) => number;
  /** Keeps the objective possible: brings back whatever it needs if that got lost or despawned. */
  ensure?: (p: Player, d: PData) => void;
}

export interface Saga {
  id: number;
  title: string;
  tag: string;
  icon: string;
  intro: string;
  objectives: Objective[];
  reward: string;
  give: (p: Player) => void;
  requires: number[];
}

function give(p: Player, id: string, n = 1) {
  giveReward(p, id, n);
}

/** How many of `type` are within `r` blocks of the player. */
function near(p: Player, type: string, r: number): number {
  return (safe(() => p.dimension.getEntities({ location: p.location, maxDistance: r, type }), []) ?? []).length;
}

function countItem(p: Player, ids: string[]): number {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  let n = 0;
  for (let i = 0; inv && i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it && ids.includes(it.typeId)) n += it.amount;
  }
  for (const id of ids) n += data(p).locker[id] ?? 0; // waiting in the locker still counts
  return n;
}

const HORMONE = 'spidey:arachnid_hormone';

/** Stage 2 objectives need a vial on hand while the player is still below stage 2. */
function ensureHormone(p: Player, d: PData) {
  if (d.hormone >= 2 || countItem(p, [HORMONE])) return;
  give(p, HORMONE);
  tell(p, '§dSpider-OS synthesised another Arachnid Hormone. §7This step needs mutation stage 2: drink it.');
}

/** The symbiote has to be on you for the Black Suit objectives; if it slipped off, it comes back. */
function ensureSymbiote(p: Player, d: PData, why: string) {
  if (worn(p).full === 'black') return;
  if (d.bonded) {
    // bonded, but the suit isn't on: it's yours, so it comes back if it was lost
    if (ownedSuits(p).includes('black')) {
      actionbar(p, '§8Put the whole Symbiote Suit on: §fSpider Wheel > Suits');
      return;
    }
    giveSuit(p, 'black');
    tell(p, '§8The symbiote found its way back to you. §7Spider Wheel > Suits puts it on.');
    return;
  }
  if (!d.powers) {
    tell(p, '§8The symbiote only bonds with someone who has spider powers. §7Finish Saga 1 or use Quick Start first.');
    return;
  }
  if (near(p, 'spidey:symbiote', 40) || meteorPending(p)) return;
  spawnNear(p, 'spidey:symbiote', 7, 11);
  tell(p, `§8${why} §7Let it touch you.`);
}

/** A symbiote was lost before it bonded (killed, or gone): anyone who still needs it gets a new one at once. */
export function onSymbioteLost(at: Vector3, dimId: string) {
  system.runTimeout(() => {
    for (const p of world.getAllPlayers()) {
      if (p.dimension.id !== dimId || V.dist(p.location, at) > 96) continue;
      const d = data(p);
      if (d.saga !== 2 || d.bonded || worn(p).full === 'black') continue;
      ensureSymbiote(p, d, 'The symbiote reformed from the goo.');
    }
  }, 60);
}

export const SAGAS: Saga[] = [
  {
    id: 1, title: 'With Great Power', tag: 'Origin', icon: 'textures/spidey/items/altered_spider_jar',
    intro: 'Last night a lab across town lost a jar. This morning they are calling it "nothing to worry about", ' +
      'very loudly, with torches, in your neighbourhood.',
    requires: [],
    objectives: [
      {
        text: 'Get bitten by the Altered Spider', goal: 1, kind: 'bitten',
        hint: 'One escaped spider is crawling near you. Let it bite you (or drink an Arachnid Hormone).',
        start: (p, d) => {
          if (d.powers) return;
          spawnNear(p, 'spidey:altered_spider', 10, 16);
          tell(p, '§fLab channel, intercepted: §c"Forty-two is out. No, don\'t tell anyone. Find a glass or something."');
        },
        ensure: (p, d) => {
          if (d.powers || near(p, 'spidey:altered_spider', 40) || countItem(p, ['spidey:altered_spider_jar', HORMONE])) return;
          spawnNear(p, 'spidey:altered_spider', 9, 14);
          actionbar(p, '§cLab alert: §fanother altered spider is crawling near you.');
        },
      },
      {
        text: 'Point-launch 3 times', goal: 3, kind: 'zip',
        hint: 'Your abilities are in your hotbar. Look at a high spot, then SNEAK + use Web Swing to launch there.',
      },
      {
        text: 'Web-swing 150 blocks', goal: 150, kind: 'swing',
        hint: 'Select Web Swing and HOLD use: you swing, and keep chaining while you hold. Let go to fling forward.',
      },
      {
        text: 'Stop 5 thugs', goal: 5, kind: 'thug',
        hint: 'A few just appeared near you. Spider Strike dashes in and hits; keep using it for a full combo.',
        start: (p) => {
          for (let i = 0; i < 3; i++) setupHench(spawnNear(p, 'spidey:thug', 12, 20), FIRST_FIGHT);
          tell(p, '§fPolice scanner: §c"...three of them, shaking down the corner shop. Nearest car is twenty minutes out."§f You are twenty seconds out.');
        },
        // the goal is 5: keep a few around until it's reached
        ensure: (p, d) => {
          const want = Math.min(3, 5 - Math.floor(d.prog)) - near(p, 'spidey:thug', 40);
          for (let i = 0; i < want; i++) setupHench(spawnNear(p, 'spidey:thug', 12, 20), FIRST_FIGHT);
          if (want > 0) actionbar(p, '§cScanner: §fmore thugs showing up nearby.');
        },
      },
      {
        text: 'Suit up: wear a full Homemade or Classic suit', goal: 1, kind: 'wear', suits: ['homemade', 'classic'],
        hint: 'You got the Homemade Suit when you were bitten. Spider Wheel > Suits puts it on.',
        ensure: (p) => {
          if (ownedSuits(p).some((s) => s === 'homemade' || s === 'classic')) return;
          giveSuit(p, 'homemade');
          tell(p, '§fYou had no suit on you, so here\'s a fresh §eHomemade Suit§f. Spider Wheel > Suits puts it on.');
        },
      },
    ],
    reward: 'Classic Suit, +3 stat points, Web Shooters, 4 Wheat Cakes',
    give: (p) => {
      giveSuit(p, 'classic');
      bonusPoints(p, 3);
      giveItemOnce(p, 'spidey:web_shooter');
      give(p, 'spidey:wheat_cakes', 4);
    },
  },
  {
    id: 2, title: 'Back in Black', tag: 'Symbiote', icon: 'textures/spidey/items/symbiote_sample',
    intro: 'Something fell out of the sky tonight, and it aimed. It crossed four galaxies in the dark, all alone, ' +
      'looking for somebody exactly like you.',
    requires: [1],
    objectives: [
      {
        text: 'Investigate the meteor crash', goal: 1, kind: 'meteor_found',
        hint: 'Look up! Follow the smoke trail to the crater.',
        start: (p) => startMeteor(p),
        // the symbiote can reach you before you reach the crater: then you've found it
        met: (p, d) => d.bonded || worn(p).full === 'black',
        ensure: (p) => ensureMeteor(p),
      },
      {
        text: 'Let the symbiote bond with you', goal: 1, kind: 'bond',
        hint: 'The black goo crawls toward you. Stand still and let it touch you.',
        met: (p, d) => d.bonded || worn(p).full === 'black',
        ensure: (p, d) => ensureSymbiote(p, d, 'The symbiote is crawling toward you again.'),
      },
      {
        text: 'Defeat 10 hostile mobs in the Black Suit', goal: 10, kind: 'kill_black',
        hint: 'Its powers work only while you wear the whole suit. Darkness comes and goes until the bond is full.',
        ensure: (p, d) => ensureSymbiote(p, d, 'The symbiote slipped off you... it is crawling back.'),
      },
      {
        text: 'Break free: ring the church bell', goal: 1, kind: 'bell_venom',
        hint: 'A bell tower rose nearby. Climb it and ring the bell (interact) while wearing the suit.',
        start: (p) => buildBellTower(p),
        ensure: (p) => ensureBellTower(p),
      },
      {
        text: 'Defeat Venom', goal: 1, kind: 'venom_dead',
        hint: 'The symbiote found a new host. Ring the bell again to stun Venom!',
        ensure: (p) => {
          if (!near(p, 'spidey:venom', 80)) spawnVenomFor(p);
        },
      },
    ],
    reward: 'Symbiote Suit (keep it!), the Symbiote ability, +3 stat points, 3 Symbiote Samples',
    give: (p) => {
      giveSuit(p, 'black');
      ensureAbilities(p);
      bonusPoints(p, 3);
      give(p, 'spidey:symbiote_sample', 3);
    },
  },
  {
    id: 3, title: 'Brand New Day', tag: 'Mutation', icon: 'textures/spidey/items/arachnid_hormone',
    intro: 'You woke up stuck to the ceiling, and you hadn\'t done it on purpose. The spider in your blood is still ' +
      'writing. Before it finishes the sentence, you need to decide which words are yours.',
    requires: [1],
    objectives: [
      {
        text: 'Reach mutation stage 2 (drink the Arachnid Hormone)', goal: 2, kind: 'stage',
        hint: 'Drink the vial Spider-OS just synthesised for you.',
        start: (p, d) => give(p, HORMONE, d.hormone >= 1 ? 1 : 2),
        ensure: ensureHormone,
      },
      {
        text: 'Use your Organic Webs 25 times', goal: 25, kind: 'organic_web',
        hint: 'Your Web Swing and Web Shot are organic now: swing, launch or shoot 25 times.',
        start: (p, d) => {
          if (d.hormone >= 2) ensureAbilities(p);
        },
        ensure: (p, d) => {
          ensureHormone(p, d);
          if (d.hormone >= 2) ensureAbilities(p);
        },
      },
      {
        text: 'Survive a mutation episode', goal: 1, kind: 'episode',
        hint: 'Your instability is spiking. Ride it out — or keep swinging until it hits.',
        start: (p, d) => {
          d.instability = Math.max(d.instability, 99.6);
          save(p);
        },
        // episodes only happen at stage 2+, and a serum resets the instability
        ensure: (p, d) => {
          ensureHormone(p, d);
          if (d.hormone >= 2 && d.episodeUntil <= system.currentTick && d.instability < 99) {
            d.instability = 99.6;
            save(p);
          }
        },
      },
      {
        text: 'Stabilise: drink a Suppressant Serum', goal: 1, kind: 'suppress',
        hint: 'Craft it: Spider DNA + honey bottle + golden carrot. (You were given some DNA.)',
        start: (p) => give(p, 'spidey:spider_dna', 2),
        ensure: (p) => {
          if (countItem(p, ['spidey:hormone_suppressant', 'spidey:spider_dna'])) return;
          give(p, 'spidey:spider_dna', 2);
          tell(p, '§bSpider-OS: §fhere\'s more Spider DNA for the serum §7(DNA + honey bottle + golden carrot).');
        },
      },
      {
        text: 'Brand new day: defeat 8 hostile mobs', goal: 8, kind: 'kill',
        hint: 'Go out and be somebody\'s good luck tonight.',
      },
    ],
    reward: 'Brand New Day Suit, +3 stat points, 2 Suppressant Serums',
    give: (p) => {
      giveSuit(p, 'bnd');
      bonusPoints(p, 3);
      give(p, 'spidey:hormone_suppressant', 2);
    },
  },
  {
    id: 4, title: 'Incursion', tag: 'Multiverse', icon: 'textures/spidey/ui/icons/rift',
    intro: 'There is a second sun in the sky, and it has streetlights. Another Earth is leaning on yours, and a rift ' +
      'has torn open between them. On the far side is a New York that already lost its Spider-Man, and two men ' +
      'who were paid to make sure nobody closes the door.',
    requires: [1],
    objectives: [
      {
        text: 'Enter the incursion rift', goal: 1, kind: 'rift_enter',
        hint: 'A rift is opening near you. Walk into it.',
        start: (p) => beginIncursionSaga(p),
        met: (p) => inCity(p),
        // a rift closes after 3 minutes: open a new one if you missed it
        ensure: (p) => {
          if (inCity(p) || riftNear(p)) return;
          if (wdata().cityBuilt) openRiftNear(p);
          else beginIncursionSaga(p);
        },
      },
      {
        text: 'Collect 3 Echo Fragments', goal: 3, kind: 'echo',
        hint: 'Echoes glow at the Church (west), the Train (north-east) and the House in Queens (south-east).',
        count: (_p, d) => d.echoes.length,
      },
      {
        text: 'Find the Incursion Core', goal: 1, kind: 'arena',
        hint: 'Head for the construction site in the south-east, under the glowing crystal.',
      },
      {
        text: 'Boss fight 1: defeat Deadpool', goal: 1, kind: 'deadpool_dead',
        hint: 'One-on-one in the arena. He teleports behind you and heals if you let him snack: keep the pressure on.',
        // beaten earlier (or by a friend) still counts
        met: () => arenaStage() !== 'deadpool',
      },
      {
        text: 'Boss fight 2: defeat Wolverine', goal: 1, kind: 'wolverine_dead',
        hint: 'He drops in once Deadpool is down. Dodge the pounce, punish his combos, don\'t let him heal.',
        met: () => arenaStage() === 'core' || arenaStage() === 'done',
      },
      {
        text: 'Destroy the Incursion Core', goal: 1, kind: 'core_dead',
        met: () => arenaStage() === 'done',
        hint: 'With its guardians gone the core\'s shield is down. Hit it!',
      },
    ],
    reward: 'Multiverse Suit, +5 stat points, 4 Incursion Shards, rift travel',
    give: (p) => {
      giveSuit(p, 'multiverse');
      bonusPoints(p, 5);
      give(p, 'spidey:incursion_shard', 4);
    },
  },
  {
    id: 5, title: 'Web of Echoes', tag: 'Spider-Verse', icon: 'textures/spidey/items/echo_fragment',
    intro: 'You shut the door, but three other worlds had their fingers in it. Five men came through who each lost ' +
      'to a Spider-Man you have never met. Every one of them was somebody\'s friend, once. Beat them, cure them, ' +
      'send them home alive. You won\'t be alone at the end.',
    requires: [4],
    objectives: [
      {
        text: 'Go to the Parker Apartments in Queens', goal: 1, kind: 'site_apartment',
        hint: 'Follow the ➤ on the sidebar. Peter\'s stash is in the closet of his room (third floor up, fire escape side).',
        start: (p) => {
          give(p, 'spidey:cure_kit', 2);
          ensureSite(p, 'apartment');
        },
        met: (p) => {
          const s = nearestSite(p.location, 'apartment', 18);
          return !!s && p.dimension.id === 'minecraft:overworld';
        },
      },
      {
        text: 'Cure Doctor Octopus at the Train Yard', goal: 1, kind: 'cure_doc_ock',
        hint: 'He grabs and throws you, smashes the ground (red rings) and leaps. Bring him to 12%, then use an Echo Cure.',
        start: (p) => ensureSite(p, 'trainyard'),
      },
      {
        text: 'Cure Sandman at the Sand Quarry', goal: 1, kind: 'cure_sandman',
        hint: 'Get out of his sandstorm (it heals him). At half health he turns giant: keep moving.',
        start: (p) => ensureSite(p, 'quarry'),
      },
      {
        text: 'Cure Electro at the Power Station', goal: 1, kind: 'cure_electro',
        hint: 'Dodge the bolts, watch the sky for lightning markers. Water shorts him out.',
        start: (p) => ensureSite(p, 'powerstation'),
      },
      {
        text: 'Cure the Lizard in the Sewer Lab', goal: 1, kind: 'cure_lizard',
        hint: 'Go down the manhole in the brick kiosk. Keep hitting him: he regenerates when left alone.',
        start: (p) => ensureSite(p, 'sewerlab'),
      },
      {
        text: 'Final battle: cure the Green Goblin at Osborn Tower', goal: 1, kind: 'cure_goblin',
        hint: 'Two Spider-Men from other worlds fight beside you. Wreck his glider (45%), then finish it on the ground.',
        start: (p) => ensureSite(p, 'tower'),
      },
    ],
    reward: 'Amazing Suit, Black & Gold Suit, +6 stat points, 3 Echo Cures',
    give: (p) => {
      giveSuit(p, 'amazing');
      giveSuit(p, 'integrated');
      bonusPoints(p, 6);
      give(p, 'spidey:cure_kit', 3);
    },
  },
  {
    id: 6, title: 'Doomsday', tag: 'Doom', icon: 'textures/spidey/items/doom_alloy',
    intro: 'It started as rain, and then the rain had faces. Someone has been keeping count of the universes, ' +
      'and he is down to two: yours, and the ruined one you closed the door on. He intends to be left with one. ' +
      'His name is §2Victor von Doom§f, and the worst part is that he may be right.',
    requires: [5],
    objectives: [
      {
        text: 'Destroy 8 Doombots', goal: 8, kind: 'doombot',
        hint: 'They fall from the sky around you. A broken one overloads: finish it or get clear.',
        start: (p) => {
          resetDoomsday(p);
          tell(p, '§2A voice, from every one of them at once:§f "This world is now an asset. Do not damage the asset."');
        },
      },
      {
        text: 'Shut down 3 Reality Siphons', goal: 3, kind: 'siphon',
        hint: 'Follow the ➤ to the green light. Its guards feed the shield: break them first, then the siphon.',
        start: (p) => tell(p, '§fThe sky is a shade paler than yesterday. §7Something is drinking it.'),
      },
      {
        text: 'Defeat Morwenna, Doom\'s Witch', goal: 1, kind: 'witch',
        hint: 'Dodge the homing bolts and step off the runes. When she ties a thread to you, hit her or run.',
        start: (p) => tell(p, '§dSomeone hums nearby, a tune you don\'t know yet. §7Follow the ➤.'),
      },
      {
        text: 'Follow the trail to the ruined city', goal: 1, kind: 'rift_enter',
        hint: 'The siphons all pumped into one place: Earth-96283. A rift is opening. Step through.',
        start: (p) => ensureDoomRift(p),
        met: (p) => inCity(p),
        ensure: (p) => ensureDoomRift(p),
      },
      {
        text: 'Defend the World Heart: 3 waves', goal: 3, kind: 'heart_wave',
        hint: 'It beats in the crater arena. Keep the Doombots off it. Two old enemies are already there, on your side.',
        start: (p) => tell(p, '§fTwo universes left, one heart between them. §7If it stops, so does everybody.'),
      },
      {
        text: 'Stop Doctor Doom', goal: 1, kind: 'doom_down',
        hint: 'Break his force field with fast hits, dodge the runes and the beam. Bring him to his knees.',
      },
    ],
    reward: 'Doombreaker Suit, +7 stat points, 8 Latverian Alloy... and a world that isn\'t yours any more',
    give: (p) => {
      giveSuit(p, 'doombreaker');
      bonusPoints(p, 7);
      give(p, 'spidey:doom_alloy', 8);
    },
  },
  {
    id: 7, title: 'Secret Wars', tag: 'Battleworld', icon: 'textures/spidey/items/cosmic_shard',
    intro: 'Everything died. Then somebody swept up the pieces, glued them into one planet and called himself God. ' +
      'On §aBattleworld§f nobody remembers there was ever anything else. Nobody but you, because you were holding on ' +
      'to somebody\'s hand when the sky went white.',
    requires: [6],
    objectives: [
      {
        text: 'Cross over to Battleworld', goal: 1, kind: 'battle_enter',
        hint: 'A rift opens as soon as the patchwork planet has formed. Step through.',
        start: (p) => {
          resetBattle();
          beginBattle(p);
        },
        met: (p) => inBattle(p),
        ensure: (p) => {
          if (inBattle(p) || riftNear(p)) return;
          if (battleBuilt()) openBattleRift(p);
          else beginBattle(p);
        },
      },
      {
        text: 'Get past the Thunder Guard', goal: 4, kind: 'thunder_guard',
        hint: 'Doom\'s police hold the street to the citadel. Watch the hammers, dodge the lightning rings.',
        start: (p) => tell(p, '§b"HALT. Name your baron." §f...§b "He has no baron. HE HAS NO BARON!"'),
      },
      {
        text: 'Gamma Sigil: beat the Gamma Baron', goal: 1, kind: 'sigil_gamma',
        hint: 'North, in the jungle. When he leaps, leave the ring on the ground. He gets faster at half health.',
        start: (p) => tell(p, '§fThree barons, three sigils, one gate. §7The jungle is north of the ring road.'),
      },
      {
        text: 'Time Sigil: beat the Time Pharaoh', goal: 1, kind: 'sigil_time',
        hint: 'East, in the desert. When he starts to rewind, hit him four times fast or he undoes your work.',
      },
      {
        text: 'Night Sigil: beat the Night Baron', goal: 1, kind: 'sigil_night',
        hint: 'South, where the ground is black. You know this one. He has had a whole country to eat since.',
      },
      {
        text: 'Wake the Loom', goal: 1, kind: 'loom',
        hint: 'An alien machine stands south of the night arena. Use it: the sigils open the citadel through it.',
      },
      {
        text: 'Feed the Source', goal: 1, kind: 'source',
        hint: 'Through the open gate and down the stairs in the court. Hold any food and use it on him.',
        start: (p) => ensureFood(p),
        ensure: (p) => ensureFood(p),
      },
      {
        text: 'Defeat God Emperor Doom', goal: 1, kind: 'god_doom',
        hint: 'In the court of the citadel. Jump the ring that rolls along the floor, and move the second time starts again.',
      },
    ],
    reward: 'Cosmic Suit, +10 stat points, 6 Cosmic Shards, Battleworld travel, and every world back where it belongs',
    give: (p) => {
      giveSuit(p, 'cosmic');
      bonusPoints(p, 10);
      give(p, 'spidey:cosmic_shard', 6);
    },
  },
];

// saga 5: the landmarks know which objective you're on and spawn the villain when you arrive
hookLandmarks((p) => {
  const d = data(p);
  if (d.saga !== 5 || pending.has(p.id)) return undefined;
  return currentObjective(d)?.kind;
}, spawnVillainFor);

setFinaleCheck((p) => {
  const d = data(p);
  return d.saga === 5 && currentObjective(d)?.kind === 'cure_goblin';
});

export const SAGA_BY_ID: Record<number, Saga> = Object.fromEntries(SAGAS.map((s) => [s.id, s]));

// sagas 6 and 7 run themselves from who is on which step
quest.kind = (p) => (pending.has(p.id) ? undefined : currentObjective(data(p))?.kind);
quest.at = (p) => {
  const d = data(p);
  return { saga: d.saga, obj: d.obj, prog: d.prog };
};

export function unlocked(d: PData, s: Saga) {
  return d.settings.unlockAll || s.requires.every((r) => d.done.includes(r));
}

/** Players whose next objective is about to begin (completions wait for it). */
const pending = new Set<string>();
/** When each player's current objective began, and when its ensure() last ran. */
const begunAt = new Map<string, number>();
const lastEnsure = new Map<string, number>();

/** Is this player on one of the Incursion boss-fight steps? (main.ts hands this to the arena.) */
export function onFightStep(p: Player): boolean {
  const d = data(p);
  const o = currentObjective(d);
  // (also while the core stands: skipping both fights must not leave its shield up forever)
  return d.saga === 4 && (o?.kind === 'deadpool_dead' || o?.kind === 'wolverine_dead' || o?.kind === 'core_dead');
}

export function startSaga(p: Player, id: number) {
  const s = SAGA_BY_ID[id];
  const d = data(p);
  if (!s || !unlocked(d, s)) return;
  d.saga = id;
  d.obj = 0;
  d.prog = 0;
  // replaying the Incursion: the echoes are out there to find again, and the fight starts over
  if (id === 4 && d.done.includes(4)) d.echoes = [];
  if (id === 4 && (d.done.includes(4) || arenaStage() === 'done')) resetArena();
  save(p);
  psound(p, 'spidey.chapter', 1, 1);
  title(p, `§c§lSAGA ${id}`, `§f${s.title}`, 70);
  pending.add(p.id);
  system.runTimeout(() => {
    pending.delete(p.id);
    if (!valid(p)) return;
    tell(p, `§e${s.title}§f — ${s.intro}`);
    beginObjective(p);
  }, 40);
}

export function abandonSaga(p: Player) {
  const d = data(p);
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
}

export function currentObjective(d: PData): Objective | undefined {
  return SAGA_BY_ID[d.saga]?.objectives[d.obj];
}

function beginObjective(p: Player) {
  pending.delete(p.id);
  if (!valid(p)) return;
  const d = data(p);
  const o = currentObjective(d);
  if (!o) return;
  begunAt.set(p.id, system.currentTick);
  if (isMet(p, d, o)) {
    // already done (out of order, or before the saga started): no need to set it up again
    tell(p, `§6▶ Objective:§f ${o.text} §a(already done)`);
    completeObjective(p);
    return;
  }
  tell(p, `§6▶ Objective:§f ${o.text}\n§7${o.hint}`);
  safe(() => o.start?.(p, d));
}

/** Is the objective already done, whatever order things happened in? */
function isMet(p: Player, d: PData, o: Objective): boolean {
  if (o.count) {
    const n = Math.min(o.goal, Math.max(0, safe(() => o.count!(p, d), 0) ?? 0));
    if (n !== d.prog) {
      d.prog = n;
      save(p);
    }
  }
  if (d.prog >= o.goal) return true;
  if (safe(() => o.met?.(p, d), false)) return true;
  if (o.kind === 'bitten') return d.powers;
  if (o.kind === 'stage') return d.hormone >= o.goal;
  if (o.kind === 'wear') return !!o.suits?.includes(worn(p).full as SuitId);
  if (o.kind === 'have') return countItem(p, o.item ?? []) > 0;
  return false;
}

function completeObjective(p: Player) {
  if (pending.has(p.id)) return;
  const d = data(p);
  const s = SAGA_BY_ID[d.saga];
  if (!s) return;
  const o = s.objectives[d.obj];
  if (!o) return;
  psound(p, 'random.levelup', 0.6, 1.4);
  title(p, '', `§a✔ ${o.text}`, 40);
  addXp(p, d.done.includes(s.id) ? 15 : 40, 'Objective');
  d.obj++;
  d.prog = 0;
  save(p);
  if (d.obj >= s.objectives.length) {
    finishSaga(p, s, d);
    return;
  }
  pending.add(p.id);
  system.runTimeout(() => beginObjective(p), 50);
}

function finishSaga(p: Player, s: Saga, d: PData) {
  const replay = d.done.includes(s.id);
  if (!replay) d.done.push(s.id);
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
  // the rewards are yours right away, even if you quit before the title card
  const tokens = replay ? 2 : 4;
  safe(() => s.give(p));
  safe(() => p.addLevels(s.id * 3));
  giveReward(p, 'spidey:suit_token', tokens);
  system.runTimeout(() => {
    if (!valid(p)) return;
    victoryStinger(p);
    title(p, '§6§lSAGA COMPLETE', `§f${s.title}`, 90);
    particle(p.dimension, 'spidey:gold', p.location);
    addXp(p, replay ? 100 : 300, 'Saga complete');
    tell(p, `§aSaga complete! §fReward: §e${s.reward}§f, §6${tokens} Suit Tokens§f. Open the Spider Wheel to start the next one ` +
      '(you can replay any saga).');
  }, 40);
}

/** Progress reports from gameplay systems. */
onProgress((p, kind, amount) => {
  const d = data(p);
  if (!d.saga) return;
  const o = currentObjective(d);
  if (!o || o.kind !== kind || o.count) return;
  d.prog = Math.min(o.goal, d.prog + amount);
  save(p);
  // between two objectives: the next one checks its progress when it begins
  if (pending.has(p.id)) return;
  if (d.prog >= o.goal) completeObjective(p);
  else if (o.goal > 1) {
    safe(() => p.onScreenDisplay.setActionBar(`§6${o.text}: §f${Math.floor(d.prog)}/${o.goal}`));
  }
});

/**
 * Polled every 2 seconds. Completes an objective that is already true (things can happen out of
 * order: the symbiote can bond before you reach the crater), and every 30 seconds runs its
 * ensure() so nothing it needs (a spider, thugs, the symbiote, the rift, Venom) stays lost.
 */
export function checkState(p: Player) {
  if (pending.has(p.id)) return;
  const d = data(p);
  const o = currentObjective(d);
  if (!o) return;
  if (isMet(p, d, o)) {
    d.prog = o.goal;
    completeObjective(p);
    return;
  }
  const t = system.currentTick;
  if (!begunAt.has(p.id)) begunAt.set(p.id, t);
  if (!o.ensure || t - (begunAt.get(p.id) ?? t) < 400 || t - (lastEnsure.get(p.id) ?? -99999) < 600) return;
  lastEnsure.set(p.id, t);
  safe(() => o.ensure!(p, d));
}

/** Safety valve from the saga page: count the current objective as done. */
export function skipObjective(p: Player) {
  const d = data(p);
  const o = currentObjective(d);
  if (!o || pending.has(p.id)) return;
  d.prog = o.goal;
  completeObjective(p);
}

/** Forget per-player saga bookkeeping when they leave. */
export function dropSaga(id: string) {
  pending.delete(id);
  begunAt.delete(id);
  lastEnsure.delete(id);
}

// ------------------------------------------------------------------ story events
// the first fight of saga 1: easy street crews
const FIRST_FIGHT: HenchOpts = { pool: [0, 0, 1], tier: 1, tag: 'spidey_story' };

export function spawnNear(p: Player, type: string, minR: number, maxR: number) {
  for (let tries = 0; tries < 12; tries++) {
    const ang = Math.random() * Math.PI * 2;
    const r = rand(minR, maxR);
    const x = p.location.x + Math.cos(ang) * r;
    const z = p.location.z + Math.sin(ang) * r;
    const top = safe(() => p.dimension.getTopmostBlock({ x, z }, Math.floor(p.location.y) + 12));
    if (!top || top.isLiquid || Math.abs(top.location.y - p.location.y) > 14) continue;
    const at = { x: x, y: top.location.y + 1, z };
    const e = safe(() => p.dimension.spawnEntity(type, at));
    if (e) {
      particle(p.dimension, 'spidey:glitch', at);
      return e;
    }
  }
  return safe(() => p.dimension.spawnEntity(type, V.add(p.location, { x: 3, y: 0, z: 3 })));
}

interface Meteor { id: string; target: Vector3; dim: Dimension; owner: string; t: number }
const meteors: Meteor[] = [];

function startMeteor(p: Player) {
  const f = yawDir(p.getRotation().y);
  const dist = 28;
  const tx = p.location.x + f.x * dist + rand(-6, 6);
  const tz = p.location.z + f.z * dist + rand(-6, 6);
  const top = safe(() => p.dimension.getTopmostBlock({ x: tx, z: tz }));
  const target = { x: tx, y: (top?.location.y ?? p.location.y) + 1, z: tz };
  const r = yawDir(p.getRotation().y + 90);
  const start = V.add(target, { x: r.x * 34 - f.x * 10, y: 64, z: r.z * 34 - f.z * 10 });
  const m = safe(() => p.dimension.spawnEntity('spidey:meteor', start));
  if (!m) {
    // sky chunk not loaded: the meteor "already landed"
    safe(() => p.dimension.spawnEntity('spidey:symbiote', target));
    crashSites.push({ pos: target, dim: p.dimension.id, owner: p.id });
    saveCrash(p, target);
    title(p, '§6§lIMPACT', '§fSomething crashed nearby. Go look!', 60);
    return;
  }
  meteors.push({ id: m.id, target, dim: p.dimension, owner: p.id, t: 0 });
  saveCrash(p, target);
  title(p, '§6§lLOOK UP', '§fSomething is falling from the sky...', 60);
  sound(p.dimension, 'spidey.rumble', p.location, 1, 0.7);
  meteorScene(p, m, target);
}

const crashSites: { pos: Vector3; dim: string; owner: string }[] = [];

/** The crash site is remembered on the player, so a rejoin or /reload can't lose it. */
function saveCrash(p: Player, at: Vector3) {
  safe(() => p.setDynamicProperty('spidey:crash', JSON.stringify({ x: at.x, y: at.y, z: at.z, dim: p.dimension.id })));
}

function loadCrash(p: Player): { pos: Vector3; dim: string } | undefined {
  const raw = safe(() => p.getDynamicProperty('spidey:crash')) as string | undefined;
  if (!raw) return undefined;
  try {
    const c = JSON.parse(raw);
    return { pos: { x: c.x, y: c.y, z: c.z }, dim: c.dim };
  } catch {
    return undefined;
  }
}

function meteorPending(p: Player): boolean {
  return meteors.some((m) => m.owner === p.id);
}

/** "Investigate the meteor crash" can't get lost: the site is restored, or a new meteor falls. */
function ensureMeteor(p: Player) {
  if (meteorPending(p)) return;
  let site = crashSites.find((c) => c.owner === p.id);
  if (!site) {
    const saved = loadCrash(p);
    if (saved) {
      site = { pos: saved.pos, dim: saved.dim, owner: p.id };
      crashSites.push(site);
    }
  }
  if (!site || site.dim !== p.dimension.id || V.dist(site.pos, p.location) > 300) {
    if (site) crashSites.splice(crashSites.indexOf(site), 1);
    startMeteor(p);
    return;
  }
  const to = V.sub(site.pos, p.location);
  const dirs = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
  const dir = dirs[Math.round(((Math.atan2(-to.x, to.z) * 180 / Math.PI + 360) % 360) / 45) % 8];
  actionbar(p, `§6Crash site: §f${Math.round(V.len(to))}m ${dir}`);
}

export function tickMeteors() {
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i];
    const e = world.getEntity(m.id);
    if (!valid(e)) {
      meteors.splice(i, 1);
      continue;
    }
    m.t++;
    const to = V.sub(m.target, e.location);
    const d = V.len(to);
    if (d < 2.2 || m.t > 400) {
      // impact
      meteors.splice(i, 1);
      const at = e.location;
      safe(() => e.remove());
      safe(() => m.dim.createExplosion(at, 3.2, { breaksBlocks: true, causesFire: false }));
      particle(m.dim, 'spidey:shockwave', at);
      particle(m.dim, 'spidey:ember', at);
      particle(m.dim, 'spidey:smoke', at);
      particle(m.dim, 'minecraft:huge_explosion_emitter', at);
      sound(m.dim, 'spidey.rumble', at, 2, 0.6);
      sound(m.dim, 'random.explode', at, 2, 0.6);
      const owner = world.getEntity(m.owner) as Player | undefined;
      if (valid(owner)) meteorImpact(owner, at);
      // a scorched crater floor (no magma: under water it makes bubble columns that drag the symbiote down)
      cmd(m.dim, `fill ${Math.floor(at.x) - 1} ${Math.floor(at.y) - 2} ${Math.floor(at.z) - 1} ${Math.floor(at.x) + 1} ${Math.floor(at.y) - 2} ${Math.floor(at.z) + 1} blackstone replace`);
      cmd(m.dim, `setblock ${Math.floor(at.x)} ${Math.floor(at.y) - 2} ${Math.floor(at.z)} crying_obsidian`);
      system.runTimeout(() => {
        safe(() => m.dim.spawnEntity('spidey:symbiote', { x: at.x, y: at.y + 0.5, z: at.z }));
        crashSites.push({ pos: at, dim: m.dim.id, owner: m.owner });
      }, 30);
      continue;
    }
    const step = V.mul(V.norm(to), Math.min(d, 1.6));
    safe(() => e.teleport(V.add(e.location, step), { facingLocation: m.target }));
    particle(m.dim, 'spidey:meteor_trail', e.location);
    if (m.t % 2 === 0) {
      particle(m.dim, 'spidey:ember', e.location);
      particle(m.dim, 'spidey:smoke', e.location);
    }
    if (m.t % 6 === 0) particle(m.dim, 'minecraft:large_explosion', e.location);
    if (m.t % 10 === 0) sound(m.dim, 'spidey.rumble', e.location, 1.5, 0.5 + m.t / 200);
  }
  // players reaching a crash site
  for (let i = crashSites.length - 1; i >= 0; i--) {
    const c = crashSites[i];
    for (const p of world.getAllPlayers()) {
      if (p.dimension.id !== c.dim || V.dist(p.location, c.pos) > 7) continue;
      crashSites.splice(i, 1);
      safe(() => p.setDynamicProperty('spidey:crash', undefined));
      const d = data(p);
      if (d.saga === 2) {
        tell(p, '§fThe crater is still hot. Something black and glistening slithers out of the rock...');
        progress(p, 'meteor_found');
      }
      break;
    }
  }
}

/** Builds a small stone bell tower near the player for the "Back in Black" finale. */
function buildBellTower(p: Player) {
  const f = yawDir(p.getRotation().y);
  const bx = Math.floor(p.location.x + f.x * 14);
  const bz = Math.floor(p.location.z + f.z * 14);
  const top = safe(() => p.dimension.getTopmostBlock({ x: bx, z: bz }));
  const y0 = (top?.location.y ?? Math.floor(p.location.y)) + 1;
  const dim = p.dimension;
  const h = 12;
  const c = (s: string) => cmd(dim, s);
  c(`fill ${bx - 2} ${y0 - 1} ${bz - 2} ${bx + 2} ${y0 - 1} ${bz + 2} stone_bricks`);
  c(`fill ${bx - 2} ${y0} ${bz - 2} ${bx + 2} ${y0 + h} ${bz + 2} stone_bricks hollow`);
  c(`fill ${bx - 1} ${y0} ${bz - 2} ${bx + 1} ${y0 + 2} ${bz - 2} air`);
  for (const [dx, dz] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
    c(`fill ${bx + dx} ${y0 + h - 3} ${bz + dz} ${bx + dx} ${y0 + h - 1} ${bz + dz} air`);
  }
  c(`fill ${bx - 2} ${y0 + h + 1} ${bz - 2} ${bx + 2} ${y0 + h + 1} ${bz + 2} deepslate_tiles`);
  c(`fill ${bx - 1} ${y0 + h + 2} ${bz - 1} ${bx + 1} ${y0 + h + 2} ${bz + 1} deepslate_tiles`);
  c(`setblock ${bx} ${y0 + h + 3} ${bz} deepslate_tile_wall`);
  c(`fill ${bx - 1} ${y0 + h - 4} ${bz - 1} ${bx + 1} ${y0 + h - 4} ${bz + 1} oak_planks`);
  c(`setblock ${bx} ${y0 + h} ${bz} oak_planks`);
  c(`setblock ${bx} ${y0 + h - 1} ${bz} bell ["attachment"="hanging"]`);
  for (let k = 0; k < h - 4; k++) c(`setblock ${bx + 1} ${y0 + k} ${bz + 1} ladder ["facing_direction"=2]`);
  c(`setblock ${bx} ${y0 + 3} ${bz + 1} lantern`);
  particle(dim, 'spidey:glitch', { x: bx, y: y0 + 4, z: bz });
  sound(dim, 'note.bell', { x: bx, y: y0 + h, z: bz }, 2, 0.8);
  safe(() => p.setDynamicProperty('spidey:bell', { x: bx, y: y0 + h - 1, z: bz }));
  safe(() => p.setDynamicProperty('spidey:bell_dim', dim.id));
}

/** The bell tower must still be standing (and near) for "ring the church bell". */
function ensureBellTower(p: Player) {
  const bell = safe(() => p.getDynamicProperty('spidey:bell')) as Vector3 | undefined;
  const dim = safe(() => p.getDynamicProperty('spidey:bell_dim')) as string | undefined;
  if (!bell || (dim && dim !== p.dimension.id) || V.dist(bell, p.location) > 200) {
    buildBellTower(p);
    tell(p, '§fA bell tower rose near you. §7Climb it and ring the bell.');
    return;
  }
  const block = safe(() => p.dimension.getBlock(bell));
  if (block && block.typeId !== 'minecraft:bell') {
    buildBellTower(p);
    tell(p, '§fThe bell was gone, so a new bell tower rose near you.');
  }
}

/** Called after the symbiote is shaken off during saga 2: it finds a new host. */
export function spawnVenomFor(p: Player) {
  const bell = safe(() => p.getDynamicProperty('spidey:bell')) as Vector3 | undefined;
  const base = bell ? { x: bell.x + 4, y: p.location.y, z: bell.z + 4 } : V.add(p.location, { x: 6, y: 0, z: 6 });
  const top = safe(() => p.dimension.getTopmostBlock({ x: base.x, z: base.z }, Math.floor(p.location.y) + 20));
  const at = { x: base.x + 0.5, y: (top?.location.y ?? p.location.y) + 1, z: base.z + 0.5 };
  system.runTimeout(() => {
    const v = safe(() => p.dimension.spawnEntity('spidey:venom', at));
    if (!v) return;
    particle(p.dimension, 'spidey:goo', at);
    sound(p.dimension, 'spidey.roar', at, 2, 0.9);
    safe(() => v.setProperty('spidey:anim', 2));
    system.runTimeout(() => safe(() => v.setProperty('spidey:anim', 0)), 40);
    holdBoss(v, 140);
    villainIntro(p, v, 'Venom', 'The symbiote found a new host', 'You threw us away, little spider. Now we are HUNGRY.', () => undefined);
  }, 60);
}

export function randomThugNight() {
  // a few variant thugs glitch in near players at night (story flavour, outside the city)
  const time = world.getTimeOfDay();
  if (time < 13000 || time > 23000) return;
  for (const p of world.getAllPlayers()) {
    if (p.dimension.id !== 'minecraft:overworld') continue;
    if (!data(p).powers || Math.random() > 0.25) continue;
    const near = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 40, type: 'spidey:thug' }), []) ?? [];
    if (near.length >= 3) continue;
    setupHench(spawnNear(p, 'spidey:thug', 18, 30));
    void randInt;
  }
}

/**
 * Finishes every saga at once and hands out everything the stories give: powers, mutation stage 2
 * with organic webs, every saga reward (suits, gadgets, items), all echoes and the Hero XP.
 * The sagas stay replayable from Spider Wheel > Sagas.
 * Run it from Spider Wheel > Settings, or with /function spidey/complete_all (or /scriptevent spidey:complete_all).
 */
export function completeAll(p: Player) {
  const d = data(p);
  if (!d.powers) grantPowers(p, 'skip');
  d.hormone = Math.max(d.hormone, 2);
  giveOrganicWebs(p);
  giveItemOnce(p, 'spidey:web_shooter');
  ensureAbilities(p);
  let xp = 0;
  for (const s of SAGAS) {
    if (d.done.includes(s.id)) continue;
    d.done.push(s.id);
    intoLocker(() => safe(() => s.give(p)));
    xp += 300 + s.objectives.length * 40;
  }
  for (const id of [0, 1, 2]) {
    if (d.echoes.includes(id)) continue;
    d.echoes.push(id);
    give(p, 'spidey:echo_fragment');
  }
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
  if (xp) addXp(p, xp, 'All sagas');
  victoryStinger(p);
  title(p, '§6§lCOMPLETE!', '§fEvery reward unlocked', 90);
  particle(p.dimension, 'spidey:gold', p.location);
  tell(p, '§aAll seven sagas are marked complete and every reward is yours §7(Classic, Symbiote, Brand New Day, ' +
    'Multiverse, Amazing, Black & Gold, Doombreaker and Cosmic suits, every ability incl. the Symbiote, organic webs, ' +
    'stat points, echoes and more)§a. §eYour new suits are in Spider Wheel > Suits: pick one and tap Equip.§a Rift travel is unlocked. Open §eSpider Wheel > Sagas§a any time to replay a story.');
}
