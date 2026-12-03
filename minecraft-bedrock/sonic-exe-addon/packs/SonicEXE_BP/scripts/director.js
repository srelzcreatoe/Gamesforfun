// The haunting director: once he is awake it decides, per player, what he does
// next. Omnipresent stalking, chat, questions, manipulation, games, rifts.
import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import {
  ILLUSION_ID, TV_ID, rand, randInt, pick, chance, now, safe, after, isValid, dist, facing, spotAround, findGround,
  moveTo, sound, soundAt, voice, title, actionBar, say, exeSays, exeWhispers, effect, fade, redFlash, particle,
  perm, setBlock, setMovement, setCameraLock, giveItem, isCreative, allPlayers, playersIn,
} from "./util.js";
import { config, worldState, saveWorld, pdata, markDirty, isNight } from "./store.js";
import { omniscientLine, signText, questions } from "./lines.js";
import {
  startWatch, startHunt, startSearch, startTag, spawnIllusions, popIllusion, spawnTentacles, isBusy, lock, jumpscare,
} from "./exe.js";
import { openRiftNear, inSession } from "./rift.js";
import { xAwake, xEvent, xSays } from "./xoniezer.js";

const brut = () => config().brutality;
const nextEvent = new Map();
const lastRun = new Map();
const lastBig = new Map();
let saveCounter = 0;

const WHISPER_VOICES = ["behind_you", "i_see_you", "come_closer", "join_me", "not_alone", "why_run", "look_at_me", "too_late", "hello", "watching", "hear_me"];
const WHISPER_TEXT = {
  behind_you: "Behind you.", i_see_you: "I see you.", come_closer: "Come closer.", join_me: "Join the others. In pieces.",
  not_alone: "Never alone. Not anymore.", why_run: "Why run? You'll just die tired.", look_at_me: "Look. At. Me.", too_late: "Too late.",
  hello: "Well. Hello.", watching: "Watching. Always.", hear_me: "Hear that? Your heart. Racing.",
};
/** Chat lines that are also recorded voice lines: say them out loud too. */
const SPOKEN = {
  "Nobody's coming.": "nobody", "Hear that? Your heart. Racing.": "hear_me", "I can smell you.": "smell_you", "You let me in. Mistake.": "let_me_in",
  "So fragile.": "fragile", "I'll wear your bones.": "your_bones", "None of this is real. Except me.": "not_real", "Watching. Always.": "watching",
  "I'm in every shadow.": "everywhere", "You're mine.": "youre_mine", "Fun, isn't it?": "fun",
};

const EVENTS = [
  { id: "whisper", w: 10, run: whisper },
  { id: "chat", w: 10, ok: (c) => c.chat, run: chatLine },
  { id: "question", w: 6, ok: (c) => c.questions, cd: 2400, run: askQuestion },
  { id: "watch", w: 9, st: [1.2, 1, 0.6], cd: 1200, run: (p) => startWatch(p, 0.12 + brut() * 0.06) },
  { id: "behind", w: 7, st: [0.6, 1, 1.3], cd: 900, run: (p) => behindYou(p) },
  { id: "lights", w: 5, ok: (c) => c.manipulation, cd: 2400, run: lightsOut },
  { id: "doors", w: 4, ok: (c) => c.manipulation, cd: 1800, run: doors },
  { id: "sign", w: 3, ok: (c) => c.manipulation, cd: 3600, run: placeSign },
  { id: "time", w: 2, ok: (c) => c.manipulation && !isNight(), cd: 12000, run: makeNight },
  { id: "fake_join", w: 3, ok: (c) => c.fakeMessages, cd: 6000, run: fakeJoin },
  { id: "fake_death", w: 2, ok: (c) => c.fakeMessages, cd: 9000, run: fakeDeath },
  { id: "possess", w: 4, st: [0.3, 1, 1.5], cd: 3000, run: possess },
  { id: "glitch", w: 6, cd: 1200, run: glitch },
  { id: "illusions", w: 4, cd: 2400, run: (p) => spawnIllusions(p, randInt(3, 6), 10).length > 0 },
  { id: "tentacles", w: 4, st: [0.3, 1, 1.5], ok: (c) => c.tentacles && c.brutality >= 2, cd: 2400, run: (p) => spawnTentacles(p, randInt(3, 3 + brut()), 3) > 0 },
  { id: "levitate", w: 2, st: [0, 1, 1.5], ok: (c) => c.brutality >= 3, cd: 6000, run: levitate },
  { id: "prank", w: 3, ok: (c) => c.pranks, cd: 3000, run: prank },
  { id: "gift", w: 4, cd: 3600, run: bloodGift },
  { id: "tv", w: 5, ok: (c, p) => !!nearestTv(p), cd: 1200, run: (p) => tvTalk(nearestTv(p), p) },
  { id: "music", w: 3, ok: (c) => c.music, cd: 6000, run: (p) => safe(() => (p.playMusic("sonicexe.music.haunt", { fade: 4, volume: 0.8 }), true)) },
  { id: "darkness", w: 4, cd: 1200, run: darknessPulse },
  { id: "hunt", w: 5, st: () => [brut() >= 4 ? 0.6 : 0.2, 1, 2.2], big: true, cd: 3000, run: (p) => startHunt(p) },
  { id: "game_run", w: 3, st: [0.5, 1, 1], big: true, cd: 6000, run: gameRun },
  { id: "game_dont_turn", w: 3, cd: 4000, run: gameDontTurn },
  { id: "game_hide", w: 2, st: [0.5, 1, 1], big: true, cd: 8000, run: gameHide },
  { id: "game_tag", w: 2, st: [0.5, 1, 1], big: true, cd: 8000, run: gameTag },
];

function interval() {
  const base = [0, 170, 120, 80, 55, 35][config().frequency] ?? 80;
  return Math.round(20 * base * rand(0.6, 1.4) * (isNight() ? 0.75 : 1));
}

const bigCooldown = () => [0, 9600, 7200, 5400, 3600, 2400][brut()] ?? 5400;

/** More events (dread.js); `st` = weight multipliers for dread stages 1..3. */
export function addEvents(list) {
  for (const e of list) if (!EVENTS.some((o) => o.id === e.id)) EVENTS.push(e);
}
let stageFn = () => 1;
let zoneFn = () => undefined;
/** main.js passes zones.js's zoneAt(player): inside one of their zones the owner takes nearly every event. */
export function setDirectorZoneFn(fn) {
  zoneFn = fn;
}
export function setStageFn(fn) {
  stageFn = fn;
}
const weightOf = (e, stage) => e.w * (typeof e.st === "function" ? e.st()[stage - 1] : e.st ? e.st[stage - 1] : 1);

function runRandomEvent(player) {
  const c = config();
  const t = now();
  const stage = safe(() => stageFn(player), 1) ?? 1;
  const canBig = t - (lastBig.get(player.id) ?? -1e9) >= bigCooldown();
  const pool = EVENTS.filter((e) => (!e.ok || e.ok(c, player)) && (!e.big || canBig) && weightOf(e, stage) > 0 &&
    t - (lastRun.get(`${player.id}:${e.id}`) ?? -1e9) >= (e.cd ?? 0));
  for (let tries = 0; tries < 4 && pool.length; tries++) {
    const total = pool.reduce((s, e) => s + weightOf(e, stage), 0);
    let r = Math.random() * total;
    const ev = pool.find((e) => (r -= weightOf(e, stage)) < 0) ?? pool[0];
    const ok = safe(() => ev.run(player), false);
    lastRun.set(`${player.id}:${ev.id}`, t);
    if (ok !== false) {
      if (ev.big) lastBig.set(player.id, t);
      return ev.id;
    }
    pool.splice(pool.indexOf(ev), 1);
  }
  return undefined;
}

/** Runs every 20 ticks. */
export function directorTick() {
  const cfg = config();
  const ws = worldState();
  if (!cfg.enabled) return;
  if ((ws.xBanishTicks ?? 0) > 0) {
    ws.xBanishTicks -= 20;
    if (ws.xBanishTicks <= 0) {
      ws.xBanishTicks = 0;
      for (const p of allPlayers()) xSays(p, "Hello again, mortal. Gods do not die. They wait.", "x_hello");
    }
  }
  if ((ws.banishTicks ?? 0) > 0) {
    ws.banishTicks -= 20;
    if (ws.banishTicks <= 0) {
      ws.banishTicks = 0;
      saveWorld();
      for (const p of allPlayers()) {
        exeSays(p, "Well. Hello. Did you miss me?", "hello");
        sound(p, "sonicexe.laugh", 1, 0.8);
      }
    } else if (++saveCounter % 15 === 0) saveWorld();
  }
  const exeActive = ws.awakened && !((ws.banishTicks ?? 0) > 0);
  const xActive = cfg.xEnabled && xAwake();
  if (!exeActive && !xActive) return;
  for (const p of allPlayers()) {
    if (pdata(p).inRift || inSession(p) || isBusy(p)) continue;
    if (!nextEvent.has(p.id)) {
      nextEvent.set(p.id, now() + randInt(500, 1000));
      continue;
    }
    if (now() < nextEvent.get(p.id)) continue;
    // Xoniezer pulls the strings: when both are awake he takes a bigger share.
    // In one of their zones the owner takes nearly every event, and they come twice as often.
    const zone = safe(() => zoneFn(p));
    let useX = xActive && (!exeActive || chance(0.55));
    if (zone?.type === "x" && xActive) useX = !exeActive || chance(0.85);
    else if (zone?.type === "exe" && exeActive) useX = xActive && chance(0.15);
    if (useX) xEvent(p);
    else runRandomEvent(p);
    nextEvent.set(p.id, now() + Math.round(interval() * (zone ? 0.5 : 1)));
  }
  // Rifts tear open roughly every N minutes of play.
  if (cfg.riftMinutes > 0) {
    if (!(ws.riftCountdown > 0)) ws.riftCountdown = riftInterval();
    ws.riftCountdown -= 20;
    if (ws.riftCountdown <= 0) {
      const cands = allPlayers().filter((p) => !pdata(p).inRift && !inSession(p) && !isBusy(p));
      const realm = xActive && (!exeActive || chance(0.5)) ? "x" : "exe";
      if (cands.length && openRiftNear(pick(cands), realm)) ws.riftCountdown = riftInterval();
      else ws.riftCountdown = 20 * 30; // try again soon
    }
    if (++saveCounter % 15 === 0) saveWorld();
  }
}

export function riftInterval() {
  return Math.round(config().riftMinutes * 1200 * rand(0.8, 1.2));
}

/** Run a named event right now (used by /scriptevent sonicexe:event <id>). */
export function runEventById(player, id) {
  const ev = EVENTS.find((e) => e.id === id);
  if (!ev) return false;
  lastRun.set(`${player.id}:${ev.id}`, now());
  return safe(() => ev.run(player), false) !== false;
}

export const eventIds = () => EVENTS.map((e) => e.id);

/** Give a freshly awakened / returning player a quiet minute first. */
export function delayPlayer(player, ticks) {
  nextEvent.set(player.id, now() + ticks);
}

// ================================================================ events
function whisper(player) {
  const key = pick(WHISPER_VOICES);
  const spot = spotAround(player, 3, 180, 50) ?? player.location;
  sound(player, `sonicexe.voice.${key}`, 1, 0.55, spot);
  if (config().chat && chance(0.6)) exeWhispers(player, WHISPER_TEXT[key]);
  else actionBar(player, "§8§o*whispering*");
  return true;
}

function chatLine(player) {
  const line = omniscientLine(player);
  exeSays(player, line, SPOKEN[line]);
  if (chance(0.4)) sound(player, "sonicexe.giggle", 1, 0.5, spotAround(player, 4, 180, 60) ?? player.location);
  return true;
}

const QUESTION_VOICE = {
  "Play with me.": "play_with_me", "Fun, isn't it?": "fun", "Why run? You'll just die tired.": "why_run",
  "Hear that? Your heart. Racing.": "hear_me", "Want to see my world? My world. Your grave.": "welcome",
};

function showForm(player, form, cb, tries = 0) {
  form.show(player).then((res) => {
    if (res.canceled && res.cancelationReason === "UserBusy" && tries < 6) {
      after(60, () => isValid(player) && showForm(player, form, cb, tries + 1));
      return;
    }
    safe(() => cb(res));
  }).catch(() => {});
}

export function askQuestion(player) {
  const q = pick(questions(player));
  const form = new ActionFormData().title("§4Sonic.exe").body(`§4${q.q}`);
  for (const [label] of q.a) form.button(label);
  sound(player, "sonicexe.fx.static", 1, 0.6);
  if (QUESTION_VOICE[q.q]) voice(player, QUESTION_VOICE[q.q]);
  lock(player, 20 * 20);
  showForm(player, form, (res) => {
    if (res.canceled) {
      if (chance(0.5)) exeSays(player, "Wrong answer. Silence is an answer too.", "wrong");
      else exeSays(player, "Boring. Scream louder.", "boring");
      after(30, () => (brut() >= 3 ? glitch(player) : whisper(player)));
      return;
    }
    const [, outcome, reply] = q.a[res.selection] ?? q.a[0];
    exeSays(player, reply);
    after(30, () => doOutcome(player, outcome));
  });
  return true;
}

function doOutcome(player, outcome) {
  if (!isValid(player)) return;
  switch (outcome) {
    case "hunt": return startHunt(player);
    case "rift": return config().riftMinutes > 0 ? openRiftNear(player) : sound(player, "sonicexe.laugh", 1, 1);
    case "tentacles": return spawnTentacles(player, randInt(3, 6), 3);
    case "illusions": return spawnIllusions(player, randInt(4, 6), 9);
    case "possess": return possess(player);
    case "liar":
      sound(player, "sonicexe.laugh", 1, 1);
      if (xAwake() && chance(0.5)) after(50, () => isValid(player) && xSays(player, "Liar. Mortals always lie.", "x_liar"));
      return possess(player);
    case "gift":
      giveItem(player, "minecraft:gold_nugget", randInt(3, 12));
      exeSays(player, "A gift. Still warm.", "gift");
      return sound(player, "sonicexe.giggle", 1, 0.8);
    case "laugh": return sound(player, "sonicexe.laugh", 1, 1);
    case "game":
      exeSays(player, "A game. The loser gets opened up.", "lets_play");
      after(60, () => isValid(player) && pick([gameRun, gameDontTurn, gameHide, gameTag])(player));
      return true;
    case "glitch": return glitch(player);
    case "scare": return behindYou(player, true);
    case "heal_wither":
      effect(player, "regeneration", 80, 1);
      after(90, () => {
        effect(player, "wither", 60 + brut() * 20, 0);
        exeSays(player, "I told you. You shouldn't.");
      });
      return true;
    default: return true;
  }
}

function behindYou(player, forced = false) {
  const start = facing(player);
  const spot = spotAround(player, 3, 180, 25) ?? player.location;
  sound(player, "sonicexe.fx.footsteps", 1, 0.9, spot);
  after(20, () => sound(player, "sonicexe.fx.breath", 1, 1, spot));
  lock(player, 120);
  let ticks = 0;
  const iv = system.runInterval(() => {
    ticks += 4;
    if (!isValid(player)) return system.clearRun(iv);
    const f = facing(player);
    const turned = f.x * start.x + f.z * start.z < -0.2;
    if (turned || (forced && ticks >= 40)) {
      system.clearRun(iv);
      const front = spotAround(player, 1.8, 0, 10);
      const ill = front && safe(() => player.dimension.spawnEntity(ILLUSION_ID, front));
      if (ill) {
        moveTo(ill, front, player.dimension, player.getHeadLocation());
        safe(() => ill.setProperty("sonicexe:action", "glitch"));
        after(16, () => popIllusion(ill));
      }
      if (config().jumpscares) {
        sound(player, "sonicexe.fx.jumpscare", 1, 1);
        redFlash(player);
        effect(player, "darkness", 60);
      } else sound(player, "sonicexe.laugh", 1, 1);
      return;
    }
    if (ticks >= 100) {
      system.clearRun(iv);
      sound(player, "sonicexe.giggle", 1, 0.6, spot);
    }
  }, 4);
  return true;
}

const LIGHTS = /(^minecraft:(torch|soul_torch|lantern|soul_lantern|copper_torch)$)/;

function scan(player, radius, height, test, limit = 16) {
  const out = [];
  const dim = player.dimension;
  const p = player.location;
  for (let dx = -radius; dx <= radius && out.length < limit; dx++) {
    for (let dz = -radius; dz <= radius && out.length < limit; dz++) {
      for (let dy = -height; dy <= height && out.length < limit; dy++) {
        const b = safe(() => dim.getBlock({ x: Math.floor(p.x) + dx, y: Math.floor(p.y) + dy, z: Math.floor(p.z) + dz }));
        if (b && safe(() => test(b), false)) out.push(b);
      }
    }
  }
  return out;
}

function lightsOut(player) {
  const lights = scan(player, 10, 4, (b) => LIGHTS.test(b.typeId), 14);
  if (!lights.length) return darknessPulse(player);
  lights.forEach((b, i) => after(i * 5, () => {
    const id = safe(() => b.typeId);
    const loc = safe(() => b.location);
    if (!id || !loc || !LIGHTS.test(id)) return;
    safe(() => b.setType("minecraft:air"));
    safe(() => player.dimension.spawnItem(new ItemStack(id.replace("wall_", ""), 1), { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 }));
    soundAt(player.dimension, "random.fizz", loc, 1, 0.8);
  }));
  after(lights.length * 5 + 10, () => {
    sound(player, "sonicexe.giggle", 1, 0.9);
    if (config().chat) exeSays(player, pick(["Afraid of the dark?", "Lights out.", "Better. Now I can see you."]));
  });
  return true;
}

function doors(player) {
  const found = scan(player, 12, 3, (b) => /door/.test(b.typeId) && b.permutation.getState("open_bit") !== undefined &&
    b.permutation.getState("upper_block_bit") !== true, 6);
  if (!found.length) return whisper(player);
  for (let i = 0; i < 6; i++) {
    after(i * 12, () => {
      for (const b of found) {
        safe(() => {
          const pm = b.permutation;
          const open = !!pm.getState("open_bit");
          b.setPermutation(pm.withState("open_bit", !open));
          soundAt(player.dimension, open ? "random.door_close" : "random.door_open", b.location, rand(0.7, 1.0), 1);
        });
      }
    });
  }
  after(80, () => sound(player, "sonicexe.giggle", 1, 0.8));
  return true;
}

function placeSign(player) {
  const spot = spotAround(player, 4, 180, 40);
  if (!spot) return false;
  const p = player.location;
  const yaw = (Math.atan2(-(spot.x - p.x), spot.z - p.z) * 180) / Math.PI;
  const dir = Math.floor(((yaw + 180) * 16) / 360 + 0.5) & 15;
  const pm = perm(["minecraft:standing_sign", { ground_sign_direction: dir }], "minecraft:standing_sign");
  if (!isAirAt(player.dimension, spot) || !setBlock(player.dimension, spot, pm)) return false;
  const text = signText(player);
  after(2, () => safe(() => player.dimension.getBlock(spot).getComponent("minecraft:sign").setText(text)));
  sound(player, "sonicexe.giggle", 1, 0.5, spot);
  if (config().chat) after(40, () => exeSays(player, "I left you a note. Behind you."));
  return true;
}

function makeNight(player) {
  safe(() => world.setTimeOfDay(13000));
  for (const p of allPlayers()) {
    sound(p, "ambient.weather.thunder", 0.6, 0.8);
    if (config().chat) exeSays(p, "It's always night with me.");
  }
  return true;
}

function fakeJoin() {
  safe(() => world.sendMessage("§eSonic.exe joined the game"));
  after(randInt(100, 220), () => {
    if (config().chat) safe(() => world.sendMessage("§4<Sonic.exe>§r hi"));
  });
  after(randInt(300, 500), () => safe(() => world.sendMessage("§eSonic.exe left the game")));
  return true;
}

function fakeDeath(player) {
  safe(() => world.sendMessage(`${player.name} was slain by Sonic.exe`));
  sound(player, "sonicexe.music.gameover", 1, 0.8);
  after(80, () => exeSays(player, "Not yet. Enjoy it. It won't last.", "for_now"));
  return true;
}

export function possess(player) {
  const spot = spotAround(player, 3, 0, 20);
  if (!spot) return false;
  const ill = safe(() => player.dimension.spawnEntity(ILLUSION_ID, spot));
  if (!ill) return false;
  moveTo(ill, spot, player.dimension, player.getHeadLocation());
  lock(player, 100);
  setMovement(player, false);
  safe(() => player.teleport(player.location, { facingLocation: { x: spot.x, y: spot.y + 1.9, z: spot.z } }));
  setCameraLock(player, true);
  voice(player, "look_at_me");
  effect(player, "nausea", 100);
  effect(player, "darkness", 80);
  actionBar(player, "§4you can't move");
  const restore = () => {
    setMovement(player, true);
    setCameraLock(player, false);
  };
  after(70, () => {
    restore();
    popIllusion(ill);
    actionBar(player, "§8...");
  });
  after(120, restore); // belt and braces
  return true;
}

export function glitch(player) {
  sound(player, "sonicexe.fx.static", 1, 1);
  sound(player, "sonicexe.fx.glitch", 1, 1);
  effect(player, "nausea", 140);
  title(player, "§k|||||||||||", "§4§kxx§r §4I AM IN YOUR GAME §kxx", 30);
  if (config().flashes === false) fade(player, 0.35, 0, 0, 0.4, 0.6, 0.8);
  else for (let i = 0; i < 4; i++) after(i * 7, () => fade(player, i % 2 ? 0 : 0.5, 0, 0, 0.02, 0.08, 0.15));
  after(30, () => actionBar(player, "§k|||||||||||||||||||||||"));
  if (config().chat) {
    after(40, () => say(player, "§c[ERROR] world.exe has stopped responding"));
    after(70, () => say(player, "§kxxxx§r §4CAN YOU SEE ME? §kxxxx"));
  }
  after(60, () => sound(player, "sonicexe.laugh_glitch", 1, 1));
  return true;
}

function levitate(player) {
  voice(player, "i_am_god");
  effect(player, "levitation", 30, 2);
  after(32, () => {
    if (brut() < 4) effect(player, "slow_falling", 100);
    sound(player, "sonicexe.laugh", 1, 1);
  });
  return true;
}

function prank(player) {
  if (isCreative(player)) return false;
  const inv = safe(() => player.getComponent("minecraft:inventory").container);
  if (!inv) return false;
  const held = safe(() => player.selectedSlotIndex, 0);
  if (brut() >= 4 && chance(0.25)) {
    const item = safe(() => inv.getItem(held));
    if (item) {
      safe(() => inv.setItem(held, undefined));
      const spot = spotAround(player, 3, 180, 60) ?? player.location;
      safe(() => player.dimension.spawnItem(item, spot));
      exeSays(player, "You dropped something.");
      return true;
    }
  }
  const other = pick([0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => i !== held));
  safe(() => inv.swapItems(held, other, inv));
  actionBar(player, "§8something moved your things...");
  sound(player, "sonicexe.giggle", 1, 0.7);
  return true;
}

function bloodGift(player) {
  const spot = spotAround(player, 4, 0, 40);
  if (!spot) return false;
  const corpse = safe(() => player.dimension.spawnEntity("sonicexe:corpse", spot));
  if (corpse) safe(() => corpse.triggerEvent("sonicexe:make_temporary"));
  const blood = perm("sonicexe:blood_puddle");
  const splat = perm("sonicexe:blood_splatter");
  for (let i = 0; i < 7; i++) {
    const g = findGround(player.dimension, spot.x + rand(-3, 3), spot.y + 1, spot.z + rand(-3, 3), 2, 3);
    if (g && isAirAt(player.dimension, g)) setBlock(player.dimension, g, chance(0.6) ? blood : splat);
  }
  particle(player.dimension, "sonicexe:blood_drip", { x: spot.x, y: spot.y + 1, z: spot.z });
  voice(player, "gift");
  if (config().chat) after(30, () => exeSays(player, "I left you a gift."));
  return true;
}

/** Only ever place things into empty air, never over the player's blocks. */
function isAirAt(dim, loc) {
  return safe(() => dim.getBlock(loc).isAir, false);
}

function nearestTv(player) {
  const l = safe(() => player.dimension.getEntities({ type: TV_ID, location: player.location, maxDistance: 32, closest: 1 }), []);
  return l && l.length ? l[0] : undefined;
}

export function tvTalk(tv, player) {
  if (!isValid(tv)) return false;
  safe(() => tv.setProperty("sonicexe:screen", "static"));
  soundAt(tv.dimension, "sonicexe.fx.tv_on", tv.location, 1, 1);
  after(30, () => safe(() => tv.setProperty("sonicexe:screen", "face")));
  after(40, () => soundAt(tv.dimension, `sonicexe.voice.${pick(["hello", "i_see_you", "play_with_me", "let_me_in", "watching", "hear_me"])}`, tv.location, 1, 1));
  after(110, () => soundAt(tv.dimension, "sonicexe.giggle", tv.location, 1, 0.8));
  after(140, () => safe(() => tv.setProperty("sonicexe:screen", "static")));
  after(170, () => safe(() => tv.setProperty("sonicexe:screen", "off")));
  if (player) after(60, () => actionBar(player, "§8the TV turned itself on"));
  return true;
}

function darknessPulse(player) {
  effect(player, "darkness", 180);
  for (let i = 0; i < 8; i++) after(i * 18, () => sound(player, "mob.warden.heartbeat", 0.8 + i * 0.05, 1));
  after(60, () => voice(player, "not_alone"));
  return true;
}

// ================================================================ games
function countdown(player, label, seconds, done) {
  for (let i = 0; i < seconds; i++) {
    after(i * 20, () => {
      actionBar(player, `§4${label} §c${seconds - i}`);
      sound(player, "mob.warden.heartbeat", 1 + i * 0.05, 0.8);
    });
  }
  after(seconds * 20, done);
}

export function gameRun(player) {
  lock(player, 260);
  exeSays(player, "Ten seconds. Then I start cutting.", "ten_seconds");
  after(50, () => voice(player, "run"));
  countdown(player, "RUN", 10, () => isValid(player) && startHunt(player, undefined, false));
  return true;
}

export function gameDontTurn(player) {
  lock(player, 200);
  exeSays(player, "Don't. Turn. Around.", "dont_turn");
  const start = facing(player);
  const spot = spotAround(player, 2.5, 180, 15) ?? player.location;
  sound(player, "sonicexe.fx.breath", 1, 1, spot);
  let ticks = 0;
  const iv = system.runInterval(() => {
    ticks += 4;
    if (!isValid(player)) return system.clearRun(iv);
    if (ticks % 40 === 0) sound(player, "sonicexe.fx.footsteps", 1, 0.8, spot);
    const f = facing(player);
    if (f.x * start.x + f.z * start.z < 0) {
      system.clearRun(iv);
      exeSays(player, "I told you.");
      const front = spotAround(player, 1.8, 0, 10);
      const ill = front && safe(() => player.dimension.spawnEntity(ILLUSION_ID, front));
      if (ill) {
        moveTo(ill, front, player.dimension, player.getHeadLocation());
        after(20, () => popIllusion(ill));
      }
      jumpscare(player);
      safe(() => player.applyDamage(3 + brut(), { cause: "magic" }));
      return;
    }
    if (ticks >= 160) {
      system.clearRun(iv);
      exeSays(player, "Good.", "good");
    }
  }, 4);
  return true;
}

export function gameHide(player) {
  lock(player, 20 * 75);
  exeSays(player, "Hide. I'll follow the blood. Ten seconds.", "hide_seek");
  countdown(player, "HIDE", 10, () => {
    if (!isValid(player)) return;
    voice(player, "ready");
    startSearch(player);
  });
  return true;
}

export function gameTag(player) {
  exeSays(player, "You're it. Touch me before time runs out.", "youre_it");
  return startTag(player);
}
