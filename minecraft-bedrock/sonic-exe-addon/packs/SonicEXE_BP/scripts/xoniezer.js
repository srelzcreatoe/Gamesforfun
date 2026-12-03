// Xoniezer (an original character by Sreluz).
//
// Lore: a boy bought a Sega disc. He was already falling apart, and the night he
// played it he drank a bottle of poison, hating everyone. Something from the void
// answered and wore what was left of him. That is Xoniezer: omniscient, merciless,
// and the one pulling Sonic.exe's strings.
//
// AI: he is a maniac, but a smart one. He watches from cover and tree tops, flanks
// you from your blind side, cuts off the direction you are running, punishes
// weakness, retreats after landing hits and comes back from somewhere else, and
// adapts to what you do (pillaring, hiding indoors, shooting arrows). He follows you
// into the Nether, the End and every other dimension. At half health he transforms:
// taller, tentacles, spasms, floating, and no mercy at all.
import { world, system } from "@minecraft/server";
import {
  ILLUSION_ID, rand, randInt, pick, chance, now, safe, after, isValid, dist, flatDir, facing, isWatching, lineOfSight,
  findGround, spotAround, moveTo, sound, voice, title, actionBar, say, effect, clearEffect, fade, redFlash, particle,
  setMovement, setCameraLock, playersIn, giveItem, allPlayers, knock, shake,
} from "./util.js";
import { config, worldState, saveWorld, pdata, markDirty } from "./store.js";
import { lock, unlock, isBusy, spawnTentacles, startHunt as exeHunt } from "./exe.js";
import { xOmniscientLine } from "./lines.js";

export const X_ID = "sonicexe:xoniezer";
export const X_ILLUSION = "sonicexe:x_illusion";
const scenes = new Map(); // xoniezer id -> scene
export const xScenes = scenes;
/** Set by other modules: onHuntSurvived(player, "x"), useMove / moveBusy / endMove (moves.js). */
export const xHooks = {};
/** Scene kinds handled by other modules (dread.js): kind -> fn(x, scene, player). */
const extKinds = new Map();
export function registerXSceneKind(kind, fn) {
  extKinds.set(kind, fn);
}
const actions = new Map(); // id -> tick to reset
const lunges = new Map(); // id -> { playerId, ticks }
const lastPos = new Map(); // player id -> { loc, t }
const brut = () => config().brutality;

export function xSays(player, text, voiceKey) {
  say(player, `§5<Xoniezer>§r ${text}`);
  if (voiceKey) voice(player, voiceKey);
}

function laugh(player, at) {
  sound(player, "sonicexe.xlaugh", 1, 1, at);
}

export function xAwake() {
  const ws = worldState();
  return !!ws.xAwakened && !((ws.xBanishTicks ?? 0) > 0);
}

export function setXAction(x, action, ticks = 40) {
  safe(() => x.setProperty("sonicexe:action", action));
  if (action !== "none") actions.set(x.id, now() + ticks);
  else actions.delete(x.id);
}

const formOf = (x) => safe(() => x.getProperty("sonicexe:form"), 1) ?? 1;

/** Keep a Xoniezer out of the AI for a while (ceremonies, cut-scenes). */
export function holdX(x, playerId, ticks) {
  scenes.set(x.id, { kind: "ceremony", playerId: playerId ?? "", until: now() + ticks });
}

export function findX(player, radius = 160) {
  const l = safe(() => player.dimension.getEntities({ type: X_ID, location: player.location, maxDistance: radius }), []);
  return l && l.length ? l[0] : undefined;
}

export function xSceneFor(player) {
  for (const [id, sc] of scenes) if (sc.playerId === player.id) return { id, sc };
  return undefined;
}

export function dismissX(x, withLaugh = true, silent = false) {
  vanishX(x, withLaugh, silent);
}

function vanishX(x, withLaugh = true, silent = false) {
  if (!isValid(x)) return;
  if (!silent) {
    particle(x.dimension, "sonicexe:glitch_burst", x.location);
    particle(x.dimension, "sonicexe:black_smoke", x.location);
  }
  if (withLaugh) for (const p of playersIn(x.dimension, x.location, 48)) laugh(p, x.location);
  const sc = scenes.get(x.id);
  if (sc) {
    const p = world.getEntity(sc.playerId);
    if (p) {
      unlock(p);
      if (sc.music) safe(() => p.stopMusic());
    }
  }
  scenes.delete(x.id);
  actions.delete(x.id);
  lunges.delete(x.id);
  safe(() => x.remove());
}

export function endXScenesFor(player) {
  for (const [id, sc] of [...scenes]) {
    if (sc.playerId !== player.id) continue;
    const x = world.getEntity(id);
    if (x) vanishX(x, false);
    else scenes.delete(id);
  }
}

// ================================================================ positioning
/** A spot near the player that the player cannot currently see (behind cover). */
function hiddenSpot(player, minD = 12, maxD = 26) {
  const eye = safe(() => player.getHeadLocation(), player.location);
  for (let i = 0; i < 14; i++) {
    const spot = spotAround(player, rand(minD, maxD), rand(90, 270), 30, 2);
    if (!spot) continue;
    if (!lineOfSight(player.dimension, eye, { x: spot.x, y: spot.y + 1.8, z: spot.z })) return spot;
  }
  return spotAround(player, rand(minD, maxD), 180, 60);
}

/** The top of a nearby tree (leaves canopy), or one of his own trees in his world. */
function treeTop(player) {
  const dim = player.dimension;
  const trees = safe(() => dim.getEntities({ type: "sonicexe:x_tree", location: player.location, maxDistance: 40 }), []) ?? [];
  if (trees.length) {
    const t = pick(trees);
    return { x: t.location.x, y: t.location.y + 19.3, z: t.location.z, own: true };
  }
  const p = player.location;
  for (let i = 0; i < 16; i++) {
    const a = rand(0, Math.PI * 2), d = rand(14, 30);
    const x = Math.floor(p.x + Math.cos(a) * d), z = Math.floor(p.z + Math.sin(a) * d);
    const top = safe(() => dim.getTopmostBlock({ x, z }));
    if (top && /leaves/.test(top.typeId) && top.location.y > p.y + 2) return { x: x + 0.5, y: top.location.y + 1, z: z + 0.5 };
  }
  return undefined;
}

/** There is only ever one of him: reuse him (from any dimension) unless he is busy with someone else. */
export function claimX(playerId) {
  const all = allX();
  for (const extra of all.slice(1)) safe(() => extra.remove());
  const x = all[0];
  if (!x) return { x: undefined, busy: false };
  const sc = scenes.get(x.id);
  if (sc && (sc.kind === "ceremony" || (sc.kind === "hunt" && sc.playerId !== playerId))) return { x, busy: true };
  scenes.delete(x.id);
  return { x, busy: false };
}

export function summonX(player, spot) {
  spot = spot ?? hiddenSpot(player);
  if (!spot) return undefined;
  let { x, busy } = claimX(player.id);
  if (busy) return undefined;
  if (!x) x = safe(() => player.dimension.spawnEntity(X_ID, spot));
  if (!x) return undefined;
  moveTo(x, spot, player.dimension, player.getHeadLocation());
  return x;
}

// ================================================================ scenes
/** Lurk: he watches from cover or a tree top, peeks, and closes in when you are not looking. */
export function xLurk(player, escalate = 0.4) {
  const top = chance(0.5) ? treeTop(player) : undefined;
  const x = summonX(player, top ?? hiddenSpot(player, 16, 30));
  if (!x) return false;
  safe(() => x.triggerEvent("sonicexe:stalk"));
  if (top) {
    safe(() => x.triggerEvent("sonicexe:float_on"));
    setXAction(x, "float", 400);
  }
  scenes.set(x.id, { kind: "lurk", playerId: player.id, until: now() + 20 * 50, stare: 0, moves: 0, nextMove: now() + 100, escalate, onTree: !!top });
  lock(player, 20 * 50);
  sound(player, "sonicexe.fx.x_strings", 0.8, 0.6, x.location);
  return true;
}

const HUNT_TAUNTS = [
  ["How fragile. How beautiful.", "x_weak"], ["Mercy is a mortal weakness.", "x_nomercy"], ["I feel nothing. That is divinity.", "x_remorse"],
  ["I see all. Every vein. Every lie.", "x_see"], ["Every world is mine. I simply haven't emptied them yet.", "x_every"],
  ["Every string in this world ends in my hand.", "x_strings"], ["Dance, puppet. Your tendons are my strings.", "x_puppet"],
  ["Hiding? How very mortal.", "x_cant_hide"], ["Come. Let me watch you bleed up close.", "x_closer"], ["Behind you, mortal.", "x_behind"],
  ["Kneel before a god.", "x_kneel"], ["Your blood is the only beautiful thing about you.", "x_beautiful"], ["This is justice.", "x_justice"],
  ["A world without mortals. How ideal.", "x_ideal"], ["Your existence is the sin.", "x_sin"], ["Gods do not bleed. You do.", "x_gods"],
];
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Hunt: tactical and merciless. */
export function xHunt(player, seconds, scare = true, existing) {
  let x = existing && isValid(existing) ? existing : summonX(player, hiddenSpot(player, 12, 20));
  if (!x) return false;
  const t = now();
  const len = seconds ?? (45 + brut() * 15);
  const sc = {
    kind: "hunt", playerId: player.id, until: t + 20 * len, next: t + 40, nextTaunt: t + 120, nextPulse: t,
    nextBeat: t, nextCut: t + 200, nextFlank: t + 140, retreatUntil: 0, music: config().music, puppetCalled: false,
  };
  scenes.set(x.id, sc);
  lock(player, 20 * len + 40);
  safe(() => x.triggerEvent("sonicexe:float_off"));
  if (scare && config().jumpscares) {
    const front = spotAround(player, 2.3, 0, 12);
    if (front) moveTo(x, front, player.dimension, player.getHeadLocation());
    title(player, "§5THERE YOU ARE", "§8no mercy", 30);
    voice(player, "x_found");
    shake(player, 0.8, 0.7);
    sound(player, "sonicexe.fx.jumpscare", 0.8, 1);
    effect(player, "darkness", 100);
    fade(player, 0.25, 0, 0.35, 0.05, 0.3, 0.6);
    setXAction(x, "point", 30);
  }
  safe(() => x.triggerEvent(formOf(x) === 2 ? "sonicexe:enrage" : "sonicexe:start_chase"));
  if (sc.music) safe(() => player.playMusic("sonicexe.music.x_chase", { loop: true, fade: 1, volume: 0.95 }));
  return true;
}

function relocate(x, player, spot) {
  if (!spot) return false;
  particle(x.dimension, "sonicexe:glitch_burst", x.location);
  const ok = moveTo(x, spot, player.dimension, player.getHeadLocation());
  if (ok) particle(player.dimension, "sonicexe:glitch_burst", spot);
  return ok;
}

function lurkTick(x, sc, player) {
  const t = now();
  if (t > sc.until) return vanishX(x, false);
  const head = { x: x.location.x, y: x.location.y + 2, z: x.location.z };
  const d = dist(x.location, player.location);
  if (isWatching(player, head, 0.94) && d < 80) {
    sc.stare += 10;
    if (sc.stare === 10) {
      // He doesn't hide. He stares back and points at you.
      setXAction(x, chance(0.5) ? "point" : "strings", 40);
      sound(player, "sonicexe.fx.x_strings", 1, 0.7, x.location);
    }
    if (sc.stare >= 50) {
      if (chance(sc.escalate) && sc.moves >= 1) return xHunt(player, undefined, true, x);
      laugh(player, x.location);
      relocate(x, player, hiddenSpot(player, Math.max(8, d * 0.6), Math.max(12, d * 0.8)));
      if (sc.onTree) {
        safe(() => x.triggerEvent("sonicexe:float_off"));
        sc.onTree = false;
      }
      sc.stare = 0;
      sc.moves++;
    }
  } else {
    sc.stare = Math.max(0, sc.stare - 10);
    if (t >= sc.nextMove) {
      sc.nextMove = t + randInt(80, 140);
      relocate(x, player, hiddenSpot(player, Math.max(6, d * 0.65), Math.max(10, d * 0.85)));
      sc.moves++;
      if (chance(0.4)) sound(player, "sonicexe.fx.footsteps", 0.8, 0.8, x.location);
    }
    if (sc.moves >= 4 && chance(sc.escalate)) return xHunt(player, undefined, true, x);
  }
}

function velocityOf(player) {
  const prev = lastPos.get(player.id);
  const cur = { loc: { ...player.location }, t: now() };
  lastPos.set(player.id, cur);
  if (!prev || cur.t === prev.t) return { x: 0, z: 0, speed: 0 };
  const dt = cur.t - prev.t;
  const vx = (cur.loc.x - prev.loc.x) / dt, vz = (cur.loc.z - prev.loc.z) / dt;
  return { x: vx, z: vz, speed: Math.hypot(vx, vz) };
}

function huntTick(x, sc, player) {
  const t = now();
  const d = dist(x.location, player.location);
  const rage = formOf(x) === 2;
  if (t > sc.until) {
    xSays(player, pick(["I let you live. Remember that.", "Not yet. I want you to suffer longer.", "Next time I won't stop."]));
    safe(() => xHooks.onHuntSurvived?.(player, "x"));
    return vanishX(x, true);
  }
  if (t < sc.retreatUntil) return; // hit and run: he is gone for a moment
  if (sc.retreatUntil && t >= sc.retreatUntil) {
    sc.retreatUntil = 0;
    const spot = hiddenSpot(player, 6, 12) ?? spotAround(player, 3, 180, 40);
    relocate(x, player, spot);
    voice(player, pick(["x_behind", "x_found", "x_again"]));
  }
  if (t >= sc.nextPulse) {
    sc.nextPulse = t + 40;
    for (const p of playersIn(x.dimension, x.location, 28)) effect(p, "darkness", 70);
  }
  if (t >= sc.nextBeat && d < 30) {
    sc.nextBeat = t + (d < 10 ? 12 : 22);
    sound(player, "mob.warden.heartbeat", d < 10 ? 1.35 : 0.9, 1);
  }
  if (xHooks.moveBusy?.(x)) return; // in the middle of a move (moves.js)
  const v = velocityOf(player);
  const hp = safe(() => player.getComponent("minecraft:health").currentValue, 20);
  const weak = hp <= 8;
  // Too far: he simply arrives.
  if (d > 42) {
    relocate(x, player, hiddenSpot(player, 10, 16));
    actionBar(player, "§5THERE IS NOWHERE TO GO");
    return;
  }
  // Cut off the escape: appear where you are running to.
  if (t >= sc.nextCut && v.speed > 0.2 && d > 9) {
    sc.nextCut = t + randInt(140, 240) - brut() * 10;
    const ahead = { x: player.location.x + (v.x / v.speed) * 9, z: player.location.z + (v.z / v.speed) * 9 };
    const spot = findGround(player.dimension, ahead.x, player.location.y, ahead.z, 4, 6);
    if (relocate(x, player, spot)) {
      xSays(player, "Predictable.", "x_predictable");
      setXAction(x, "point", 24);
    }
    return;
  }
  // Flank: if you are facing him, he goes for your blind side.
  if (t >= sc.nextFlank && d > 4 && d < 16 && isWatching(player, { x: x.location.x, y: x.location.y + 1.8, z: x.location.z }, 0.8)) {
    sc.nextFlank = t + randInt(120, 220) - (weak ? 40 : 0);
    if (relocate(x, player, spotAround(player, rand(2.5, 4), rand(120, 240), 20))) {
      sound(player, "sonicexe.fx.teleport", 0.8, 1);
      actionBar(player, "§5BEHIND YOU");
    }
    return;
  }
  // Adapt: pillaring up / hiding above him.
  if (player.location.y - x.location.y > 3.5 && !actions.has(x.id)) {
    safe(() => x.triggerEvent("sonicexe:float_on"));
    setXAction(x, "float", 80);
    const dir = flatDir(player.location, x.location);
    moveTo(x, { x: player.location.x + dir.x * 3, y: player.location.y, z: player.location.z + dir.z * 3 }, player.dimension, player.getHeadLocation());
    after(30, () => strings(x, player));
    after(90, () => isValid(x) && safe(() => x.triggerEvent("sonicexe:float_off")));
    return;
  }
  if (t >= sc.next && !actions.has(x.id)) {
    sc.next = t + Math.max(50, 200 - brut() * 25 - (weak ? 40 : 0) - (rage ? 40 : 0)) + randInt(0, 50);
    ability(x, sc, player, d, rage, weak);
  }
  if (t >= sc.nextTaunt) {
    sc.nextTaunt = t + randInt(200, 340);
    // Shuffled deck: no taunt repeats until he has used them all.
    if (!sc.taunts || !sc.taunts.length) sc.taunts = shuffle(HUNT_TAUNTS.slice());
    const [txt, key] = sc.taunts.pop();
    xSays(player, txt, key);
    setXAction(x, "talk", 30);
  }
}

function ability(x, sc, player, d, rage, weak) {
  if (xHooks.useMove?.(x, player, d, rage, weak)) return; // Outcome Memories / PC2 moves
  const c = config();
  const opts = [];
  if (d > 4 && d < 16) opts.push("lunge", "lunge");
  if (d < 12) opts.push("strings");
  if (c.tentacles && d < 14) opts.push("tentacles");
  if (d < 20) opts.push("decoys");
  if (!sc.puppetCalled && worldState().awakened && brut() >= 3 && d < 30) opts.push("puppet");
  if (weak) opts.push("lunge", "strings");
  if (rage) opts.push("lunge", "tentacles");
  opts.push("laugh");
  const a = pick(opts);
  if (a === "lunge") lunge(x, player);
  else if (a === "strings") strings(x, player);
  else if (a === "tentacles") spawnTentacles(player, randInt(3, 3 + brut()), 3);
  else if (a === "decoys") decoys(x, player);
  else if (a === "puppet") {
    sc.puppetCalled = true;
    xSays(player, "Did you think HE was the god here? Go, my puppet.", "x_exe");
    after(40, () => isValid(player) && exeHunt(player, 30 + brut() * 5, false));
  } else {
    setXAction(x, "laugh", 40);
    laugh(player, x.location);
  }
}

function lunge(x, player) {
  setXAction(x, "lunge", 26);
  lunges.set(x.id, { playerId: player.id, ticks: 26 });
  sound(player, "sonicexe.fx.x_spasm", 1, 1, x.location);
}

/** Puppet strings: he locks you in place, turns your head to him and drags you in. */
export function strings(x, player) {
  if (!isValid(x) || !isValid(player)) return;
  setXAction(x, "strings", 60);
  sound(player, "sonicexe.fx.x_strings", 1, 1);
  voice(player, "x_puppet");
  setMovement(player, false);
  setCameraLock(player, true);
  safe(() => player.teleport(player.location, { facingLocation: { x: x.location.x, y: x.location.y + 2, z: x.location.z } }));
  for (let i = 1; i <= 4; i++) {
    after(i * 10, () => {
      if (!isValid(x) || !isValid(player)) return;
      const dir = flatDir(player.location, x.location);
      knock(player, dir.x, dir.z, 0.5, 0.05);
      particle(player.dimension, "sonicexe:glitch_burst", player.location);
    });
  }
  after(50, () => {
    setMovement(player, true);
    setCameraLock(player, false);
    if (isValid(x) && isValid(player) && dist(x.location, player.location) < 4) {
      safe(() => player.applyDamage(4 + brut(), { cause: "entityAttack", damagingEntity: x }));
      laugh(player, x.location);
    }
  });
  after(90, () => {
    setMovement(player, true);
    setCameraLock(player, false);
  });
}

function decoys(x, player) {
  const n = randInt(3, 5);
  for (let i = 0; i < n; i++) {
    const spot = spotAround(player, rand(7, 11), (360 / n) * i, 15, 3);
    const e = spot && safe(() => player.dimension.spawnEntity(X_ILLUSION, spot));
    if (!e) continue;
    moveTo(e, spot, player.dimension, player.getHeadLocation());
    safe(() => e.setProperty("sonicexe:action", pick(["point", "laugh", "strings"])));
    after(randInt(100, 200), () => {
      if (!isValid(e)) return;
      particle(e.dimension, "sonicexe:glitch_burst", e.location);
      safe(() => e.remove());
    });
  }
  // the real one goes behind while you look at the decoys
  after(30, () => isValid(x) && isValid(player) && relocate(x, player, spotAround(player, 3, 180, 20)));
}

/** Runs every 2 ticks: lunges and action resets. */
export function xFastTick() {
  for (const [id, l] of [...lunges]) {
    const x = world.getEntity(id);
    const player = world.getEntity(l.playerId);
    if (!isValid(x) || !isValid(player) || l.ticks <= 0) {
      lunges.delete(id);
      continue;
    }
    l.ticks -= 2;
    const dir = flatDir(x.location, player.location);
    safe(() => {
      x.clearVelocity();
      x.applyImpulse({ x: dir.x * 0.85, y: 0.03, z: dir.z * 0.85 });
    });
    if (dist(x.location, player.location) < 2.0) {
      lunges.delete(id);
      setXAction(x, "none");
      safe(() => player.applyDamage(5 + brut() * 1.8, { cause: "entityAttack", damagingEntity: x }));
      knock(player, dir.x, dir.z, 1.6, 0.45);
      laugh(player, x.location);
    }
  }
  for (const [id, until] of [...actions]) {
    if (now() >= until) {
      actions.delete(id);
      const x = world.getEntity(id);
      if (isValid(x)) safe(() => x.setProperty("sonicexe:action", "none"));
    }
  }
}

// ================================================================ main loop
function allX() {
  const out = [];
  for (const d of ["overworld", "nether", "the_end", "sonicexe:exe_world", "sonicexe:xoniezer_world"]) {
    const dim = safe(() => world.getDimension(d));
    const list = dim && safe(() => dim.getEntities({ type: X_ID }), []);
    if (list) out.push(...list);
  }
  return out;
}

/** Runs every 10 ticks. Returns the Xoniezer entities currently hunting (for fog). */
export function xTick() {
  const hunters = [];
  for (const x of allX()) {
    if (!isValid(x)) continue;
    let sc = scenes.get(x.id);
    if (!sc) {
      const l = safe(() => x.dimension.getPlayers({ location: x.location, maxDistance: 128, closest: 1 }), []);
      if (!l || !l.length) continue;
      sc = { kind: "lurk", playerId: l[0].id, until: now() + 20 * 60, stare: 0, moves: 0, nextMove: now() + 80, escalate: 0.7 };
      scenes.set(x.id, sc);
    }
    if (sc.kind === "ceremony") {
      if (now() > sc.until) vanishX(x, true);
      continue;
    }
    const player = world.getEntity(sc.playerId);
    if (!isValid(player)) {
      vanishX(x, false);
      continue;
    }
    // Scenes from dread.js (glimpses, peeks, crawling...) end if you leave the dimension.
    if (extKinds.has(sc.kind)) {
      if (player.dimension.id !== x.dimension.id) vanishX(x, false, true);
      else safe(() => extKinds.get(sc.kind)(x, sc, player));
      continue;
    }
    // He follows you into every dimension.
    if (player.dimension.id !== x.dimension.id) {
      if (!sc.followAt) {
        sc.followAt = now() + 50;
        const where = player.dimension.id.includes("nether") ? ["Even hell kneels to me.", "x_nether"]
          : player.dimension.id.includes("end") ? ["The End is merely my doorstep.", "x_end"] : ["No world is beyond my reach, mortal.", "x_dimension"];
        after(20, () => isValid(player) && xSays(player, where[0], where[1]));
      } else if (now() >= sc.followAt) {
        sc.followAt = 0;
        const spot = hiddenSpot(player, 8, 16) ?? spotAround(player, 6, 180, 90);
        if (spot) safe(() => x.teleport(spot, { dimension: player.dimension, facingLocation: player.getHeadLocation() }));
        else vanishX(x, false);
      }
      continue;
    }
    sc.followAt = 0;
    if (sc.kind === "hunt") hunters.push(x);
    try {
      if (sc.kind === "lurk") lurkTick(x, sc, player);
      else if (sc.kind === "hunt") huntTick(x, sc, player);
    } catch (e) {
      console.warn(`[Xoniezer] scene error: ${e}`);
    }
  }
  return hunters;
}

// ================================================================ combat
export function onXHurt(x, attacker) {
  if (!isValid(x)) return;
  const player = attacker?.typeId === "minecraft:player" ? attacker : undefined;
  const sc = scenes.get(x.id);
  if (player && (!sc || sc.kind !== "hunt")) {
    xSays(player, "Gods do not bleed. You do.", "x_gods");
    xHunt(player, undefined, false, x);
    return;
  }
  const hp = safe(() => x.getComponent("minecraft:health"));
  if (hp && formOf(x) === 1 && hp.currentValue <= hp.effectiveMax * 0.5) return transform(x);
  // Arrows and hits: sometimes he is simply not there anymore.
  if (player && !xHooks.moveBusy?.(x) && chance(0.18 + brut() * 0.03)) {
    after(3, () => {
      if (isValid(x) && isValid(player) && !xHooks.moveBusy?.(x)) relocate(x, player, spotAround(player, 3, rand(100, 260), 30));
    });
  }
}

export function onXProjectile(x, shooter) {
  if (!isValid(x)) return;
  if (chance(0.6)) {
    const target = shooter?.typeId === "minecraft:player" ? shooter : undefined;
    after(2, () => {
      if (!isValid(x)) return;
      if (target && isValid(target)) relocate(x, target, spotAround(target, 3.5, 180, 40));
      if (target) actionBar(target, "§5TOO SLOW");
    });
  }
}

const transforming = new Set();
function transform(x) {
  if (transforming.has(x.id)) return;
  transforming.add(x.id);
  safe(() => xHooks.endMove?.(x));
  setXAction(x, "transform", 60);
  for (const p of playersIn(x.dimension, x.location, 64)) {
    sound(p, "sonicexe.fx.x_transform", 1, 1, x.location);
    title(p, "§5NO MERCY", "§8you made him angry", 60);
    effect(p, "darkness", 140);
    effect(p, "nausea", 120);
    fade(p, 0.3, 0, 0.4, 0.05, 0.6, 0.8);
  }
  safe(() => x.triggerEvent("sonicexe:float_on"));
  after(60, () => {
    transforming.delete(x.id);
    if (!isValid(x)) return;
    safe(() => x.triggerEvent("sonicexe:transform"));
    safe(() => x.setProperty("sonicexe:form", 2));
    safe(() => x.triggerEvent("sonicexe:enrage"));
    safe(() => x.triggerEvent("sonicexe:float_off"));
    const hp = safe(() => x.getComponent("minecraft:health"));
    if (hp) safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + hp.effectiveMax * 0.2)));
    for (const p of playersIn(x.dimension, x.location, 64)) laugh(p, x.location);
    const sc = scenes.get(x.id);
    if (sc) sc.until = Math.max(sc.until, now() + 20 * 90);
  });
}

export function onPlayerHurtByX(player, x) {
  if (brut() >= 3) effect(player, "slowness", 30 + brut() * 10, 1);
  if (brut() >= 4) effect(player, "wither", 60, 1);
  const sc = scenes.get(x?.id);
  // Hit and run: vanish and come back from somewhere else (not in the middle of a move).
  if (sc && sc.kind === "hunt" && !xHooks.moveBusy?.(x) && chance(0.35)) {
    sc.retreatUntil = now() + randInt(50, 100);
    after(4, () => {
      if (!isValid(x)) return;
      laugh(player, x.location);
      relocate(x, player, hiddenSpot(player, 18, 26));
    });
  }
}

export function onPlayerKilledByX(player) {
  const d = pdata(player);
  d.xDeaths = (d.xDeaths ?? 0) + 1;
  markDirty(player);
  sound(player, "sonicexe.music.gameover", 0.8, 1);
  after(30, () => xSays(player, "Again. I'm not finished with you.", "x_again"));
  for (const [id, sc] of [...scenes]) {
    if (sc.playerId === player.id) {
      const x = world.getEntity(id);
      if (x) {
        setXAction(x, "laugh", 60);
        after(60, () => vanishX(x, true));
      } else scenes.delete(id);
    }
  }
}

export function onXKilled(x, killer) {
  scenes.delete(x.id);
  lunges.delete(x.id);
  actions.delete(x.id);
  if (killer?.typeId !== "minecraft:player") return;
  const ws = worldState();
  ws.xBanishTicks = 20 * 60 * (20 + randInt(0, 10));
  ws.xDefeats = (ws.xDefeats ?? 0) + 1;
  saveWorld();
  for (const p of allPlayers()) {
    p.sendMessage("§5<Xoniezer>§r You think this is the end? I drank death once already.");
    sound(p, "sonicexe.fx.x_death", 1, 0.9);
  }
}

// ================================================================ his haunting
const xNext = new Map();

const X_EVENTS = [
  { id: "x_whisper", w: 10, run: (p) => {
    const lines = [["I see all. Every vein. Every lie.", "x_see"], ["Come. Let me watch you bleed up close.", "x_closer"], ["Behind you, mortal.", "x_behind"],
      ["Mortals. Such noisy, ugly things.", "x_hate"], ["The void chose me. It chose well.", "x_void"], ["I drank death once. It tasted like freedom.", "x_poison"],
      ["Watch closely. This is justice.", "x_watch"], ["You trespass in my garden.", "x_garden"], ["Mortal.", "x_mortal"]];
    const [txt, key] = pick(lines);
    sound(p, `sonicexe.voice.${key}`, 1, 0.6, spotAround(p, 3, 180, 50) ?? p.location);
    if (config().chat) say(p, `§8§o<Xoniezer> whispers to you: ${txt}`);
    return true;
  } },
  { id: "x_chat", w: 8, ok: (c) => c.chat, run: (p) => {
    const loc = p.location;
    const lines = [
      `I know where you sleep, ${p.name}. Mortals always sleep.`, `${Math.round(loc.x)} ${Math.round(loc.y)} ${Math.round(loc.z)}. Such a small, fragile place.`,
      "He was never the god here. I am.", "Every dimension is mine. Every world. Every save file.",
      "I drank death once. I felt nothing. I still feel nothing.", "Close your eyes, mortal. I will still be here.",
      `${p.name}, why are you trembling? A god is watching you. Be honored.`, "Did you think the cartridge was the worst thing you could find?",
      "You build. You dig. You breed. Insects do the same.", "I will make this world clean. It begins with you.",
    ];
    xSays(p, Math.random() < 0.55 ? xOmniscientLine(p) : pick(lines));
    return true;
  } },
  { id: "x_lurk", w: 9, st: [1.5, 1, 0.7], cd: 1200, run: (p) => xLurk(p, 0.25 + brut() * 0.08) },
  { id: "x_hunt", w: 5, st: () => [brut() >= 4 ? 0.6 : 0.2, 1, 2.2], big: true, cd: 3600, run: (p) => xHunt(p) },
  { id: "x_strings", w: 4, st: [0.3, 1, 1.5], cd: 3000, run: (p) => {
    const x = summonX(p, spotAround(p, 6, 0, 30));
    if (!x) return false;
    scenes.set(x.id, { kind: "ceremony", playerId: p.id, until: now() + 120 });
    strings(x, p);
    return true;
  } },
  { id: "x_mimic", w: 3, ok: (c) => c.fakeMessages, cd: 6000, run: (p) => {
    // He speaks with your voice.
    safe(() => world.sendMessage(`<${p.name}> ${pick(["help", "he's here", "something is wrong with my game", "i can't stop looking at it"])}`));
    after(60, () => xSays(p, "That wasn't you, was it?"));
    return true;
  } },
  { id: "x_eye", w: 4, cd: 4000, run: (p) => {
    // The eye from his world opens in your sky.
    const l = p.location;
    const eye = safe(() => p.dimension.spawnEntity("sonicexe:sky_eye", { x: l.x + rand(-20, 20), y: Math.min(300, l.y + 45), z: l.z - 60 }));
    if (!eye) return false;
    effect(p, "darkness", 200);
    sound(p, "sonicexe.fx.x_gateway", 0.6, 0.8);
    actionBar(p, "§8look up.");
    after(20 * 12, () => isValid(eye) && safe(() => eye.remove()));
    return true;
  } },
  { id: "x_tentacles", w: 3, st: [0.3, 1, 1.5], ok: (c) => c.tentacles, cd: 3000, run: (p) => spawnTentacles(p, randInt(4, 6), 3) > 0 },
  { id: "x_puppet", w: 3, st: [0, 1, 1.5], big: true, ok: () => worldState().awakened, cd: 6000, run: (p) => {
    xSays(p, "Every string in this world ends in my hand. Go, my puppet.", "x_strings");
    return exeHunt(p, 30 + brut() * 6, true);
  } },
];
const xLast = new Map();
const xBig = new Map();

/** Run one of Xoniezer's events for this player. Returns the event id or undefined. */
/** More events (dread.js); `st` = weight multipliers for dread stages 1..3. */
export function addXEvents(list) {
  for (const e of list) if (!X_EVENTS.some((o) => o.id === e.id)) X_EVENTS.push(e);
}
let stageFn = () => 1;
export function setXStageFn(fn) {
  stageFn = fn;
}
const weightOf = (e, stage) => e.w * (typeof e.st === "function" ? e.st()[stage - 1] : e.st ? e.st[stage - 1] : 1);

export function xEvent(player) {
  const c = config();
  const t = now();
  const stage = safe(() => stageFn(player), 1) ?? 1;
  const bigCd = [0, 12000, 9000, 6000, 4500, 3000][brut()] ?? 6000;
  const canBig = t - (xBig.get(player.id) ?? -1e9) >= bigCd;
  const pool = X_EVENTS.filter((e) => (!e.ok || e.ok(c, player)) && (!e.big || canBig) && weightOf(e, stage) > 0 &&
    t - (xLast.get(`${player.id}:${e.id}`) ?? -1e9) >= (e.cd ?? 0));
  for (let tries = 0; tries < 4 && pool.length; tries++) {
    const total = pool.reduce((s, e) => s + weightOf(e, stage), 0);
    let r = Math.random() * total;
    const ev = pool.find((e) => (r -= weightOf(e, stage)) < 0) ?? pool[0];
    const ok = safe(() => ev.run(player), false);
    xLast.set(`${player.id}:${ev.id}`, t);
    if (ok !== false) {
      if (ev.big) xBig.set(player.id, t);
      return ev.id;
    }
    pool.splice(pool.indexOf(ev), 1);
  }
  return undefined;
}

export function runXEventById(player, id) {
  const ev = X_EVENTS.find((e) => e.id === id);
  return ev ? safe(() => ev.run(player), false) !== false : false;
}

export const xEventIds = () => X_EVENTS.map((e) => e.id);

/** Inside his own world: he hides on his trees, watches, then hunts. */
export function xRealmTick(player, s, t) {
  if (!s.watched && t - s.begin > 160) {
    s.watched = true;
    xLurk(player, 0.0);
  }
  if (!s.hunted && t - s.begin > 20 * (60 - brut() * 6)) {
    s.hunted = true;
    endXScenesFor(player);
    xHunt(player, Math.max(30, Math.floor((s.end - t) / 20) - 5), true);
  }
}

export function isXHunting(player) {
  return xSceneFor(player)?.sc?.kind === "hunt";
}

export function clearAllX() {
  for (const x of allX()) vanishX(x, false);
  scenes.clear();
}

export function resetXFor(player) {
  setMovement(player, true);
  setCameraLock(player, false);
}
