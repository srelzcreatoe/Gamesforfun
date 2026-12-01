// @ts-check
// The Observer — entry point.
import { world, system, MolangVariableMap } from "@minecraft/server";
import { W, loadWorld, saveWorld, savePlayers, savePlayer, ps, now, dropPlayer, markPlayerDirty, markWorldDirty } from "./core/state.js";
import { S } from "./core/settings.js";
import { DEBUG, safe, trace, dimIndex, V, allPlayers, emit } from "./core/util.js";
import { PARTICLES, TARGET_TAG, ITEMS, SOUNDS, OBSERVER_ID } from "./core/constants.js";
import * as ledger from "./world/ledger.js";
import * as body from "./observer/body.js";
import * as memory from "./observer/memory.js";
import * as director from "./director/director.js";
import { context } from "./director/context.js";
import * as items from "./progression/items.js";
import * as dev from "./dev/commands.js";
import * as illusions from "./observer/illusions.js";
import { vigilStatus } from "./ui/forms.js";
import { openWheel, canConfigure } from "./ui/wheel.js";
import { give, discover } from "./progression/discoveries.js";
import * as flare from "./progression/flare.js";
import * as learn from "./observer/learn.js";
import * as hush from "./observer/hush.js";
import * as pages from "./observer/pages.js";
import * as returns from "./observer/returns.js";
import * as profile from "./observer/profile.js";
import * as dread from "./observer/dread.js";
import * as animals from "./observer/animals.js";
import * as dominion from "./observer/dominion.js";
import * as notYours from "./encounters/not_yours.js";
import * as puppets from "./observer/puppets.js";
import * as possession from "./observer/possession.js";
import * as herald from "./observer/herald.js";
import * as rivalHunt from "./encounters/rival_hunt.js";
import * as paralysis from "./encounters/paralysis.js";
import * as charm from "./progression/charm.js";
import * as talk from "./observer/talk.js";
import * as soundTest from "./ui/sounds.js";
import * as eyebloom from "./mire/eyebloom.js";
import { corrupt } from "./observer/corrupt.js";
import { stageHooks } from "./progression/discoveries.js";
import * as mire from "./mire/mire.js";
import { pending as mirePending } from "./encounters/mire_watcher.js";

// encounter library (each file registers itself)
import "./encounters/distant_watch.js";
import "./encounters/extra_step.js";
import "./encounters/home_visit.js";
import "./encounters/closed_path.js";
import "./encounters/borrowed_sound.js";
import "./encounters/turned_object.js";
import "./encounters/door_ajar.js";
import "./encounters/snuffed_lights.js";
import "./encounters/mirror_bearing.js";
import "./encounters/echo_ahead.js";
import "./encounters/unfamiliar_route.js";
import "./encounters/close_breath.js";
import "./encounters/pursuit.js";
import "./encounters/window_watch.js";
import "./encounters/second_witness.js";
import "./encounters/night_visit.js";
import "./encounters/portal_follow.js";
import "./encounters/vigil.js";
import "./encounters/showcase.js";
import "./encounters/creeping.js";
import "./encounters/inside.js";
import "./encounters/sign.js";
import "./encounters/borrowed_eyes.js";
import "./encounters/mire_watcher.js";
import "./encounters/its_eyes.js";
import "./encounters/knocking.js";
import "./encounters/bait.js";
import "./encounters/among_them.js";
import "./encounters/mirrored.js";
import "./encounters/guide.js";
import "./encounters/tests.js";
import * as riftDim from "./rift/dimension.js";
import * as riftPortal from "./rift/portal.js";
import * as riftHunt from "./rift/hunt.js";
import * as riftSky from "./rift/atmosphere.js";
import * as dwellers from "./link/dwellers.js";

let ready = false;

system.beforeEvents.startup.subscribe((ev) => {
  dev.registerCommands(ev.customCommandRegistry);
});

function init() {
  if (ready) return;
  ready = true;
  const existed = loadWorld();
  DEBUG.on = !!S().dev;
  DEBUG.trace = !!S().dev;
  const n = ledger.load();
  director.recoverInterrupted();
  body.sweepStrays(director.activeEncId());
  // a sleep paralysis cut short by a reload: give them back their movement and view
  for (const p of allPlayers()) safe(() => paralysis.recover(p));
  // and any creature still its own from before: give it back
  const freed = safe(() => puppets.recoverLoaded(), 0);
  if (freed) trace(`gave back ${freed} creature(s) it still held`);
  trace(`ready: world state ${existed ? "loaded" : "new"}, ${n} ledger entries, ${director.REGISTRY.length} encounter types`);
}

// ------------------------------------------------------------------ events

ledger.registerEvents();
illusions.registerEvents();
memory.registerEvents();
returns.registerEvents();
profile.registerEvents();
puppets.registerEvents();
// tribute: a creature it sends away may leave behind something you threw away (1.3.0)
dominion.hooks.sent = (at, dimId) => possession.tribute(at, dimId, (p, minAway) => returns.takeAway(p, minAway));
// its rage: the creatures it lets go near you hunt you as one (1.4.0)
dominion.hooks.pack = (p, ents) => possession.packHunt(p, ents);
// 1.5.0: its rage at the fifth stage takes every creature near you; the ground breaks up under you
dominion.hooks.takeover = (p) => possession.takeoverFor(p);
dominion.hooks.corrupt = (p) => corruptFor(p);
/** The ground around them breaks up (and the first time, they know it). @param {import("@minecraft/server").Player} p */
function corruptFor(p) {
  const n = corrupt(p);
  if (n) discover(p, "the_corruption");
  return n;
}
// 1.5.0: it talks — a word at each new stage, and what your answers to its questions do
stageHooks.push((p, st) => {
  if (st >= 2) talk.say(p, /** @type {any} */ (`stage${st}`), st >= 4 ? "title" : "chat");
});
talk.hooks.act = (p, what) => {
  const s = ps(p);
  if (what === "show") {
    if (!director.tryManual("close_breath", p, { anyway: true })) director.tryManual("distant_watch", p, { anyway: true });
  } else if (what === "angry") {
    s.tension = Math.min(100, (s.tension ?? 0) + 30);
    s.nextAt = Math.min(s.nextAt, now() + 15);
    s.quietUntil = 0;
    corruptFor(p);
    if (s.stage >= 4) possession.takeoverFor(p);
  } else if (what === "inside") {
    if (!director.tryManual("inside", p, { anyway: true })) director.tryManual("knocking", p, { anyway: true });
  } else if (what === "knock") {
    if (!director.tryManual("knocking", p, { anyway: true })) for (let i = 0; i < 3; i++) system.runTimeout(() => safe(() => p.playSound(SOUNDS.knock, { volume: 1 })), 20 + i * 12);
  } else if (what === "calm") {
    s.quietUntil = Math.max(s.quietUntil, now() + 300);
  }
  markPlayerDirty(p);
};
// the Weeping Mire, its home: wind, falling leaves and the torn pages. The Mire's old watcher is the
// Observer now: a torn page may bring it up behind you, and the last of the eight always does.
mire.register({
  watcher(p, o) {
    const go = () => {
      mirePending.set(p.id, o);
      if (director.tryManual("mire_watcher", p, { anyway: o.why === "all_pages" })) return true;
      mirePending.delete(p.id);
      return false;
    };
    if (go() || o.why !== "all_pages") return;
    // the last page always brings it: if it is busy, as soon as it is free (for up to a minute)
    let tries = 0;
    const h = system.runInterval(() => {
      if (!p.isValid || go() || ++tries >= 30) system.clearRun(h);
    }, 40);
  },
});
// it writes down what it has learned
learn.onAdapt((p, method) => {
  pages.learned(p, method);
  system.runTimeout(() => safe(() => p.isValid && p.onScreenDisplay.setActionBar({ rawtext: [{ translate: "observer.ui.learned" }] })), 60);
});
dev.register();
body.registerEvents(() => director.activeEncId());

// blocks placed by involved players are routed to their running encounters (e.g. bringing a light)
world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  for (const enc of director.running()) {
    if (enc.pid !== ev.player.id && !(enc.p.isValid && enc.witnesses(48).some((w) => w.id === ev.player.id))) continue;
    enc.inputs.push({ kind: "place", typeId: ev.block.typeId, loc: ev.block.location, player: ev.player });
  }
});

// ledger releases are routed to the encounter that made the change
ledger.onRelease((e, how, player) => {
  const enc = director.running().find((x) => x.id === e.enc);
  if (enc) enc.released.push({ kind: e.kind, how, player, loc: { x: e.x, y: e.y, z: e.z } });
});

items.registerEvents({
  openWheel,
  startVigil: (p) => {
    const def = director.byId("vigil");
    // the form may have stayed open for a while: check everything again
    if (!def || !S().enabled || !vigilStatus(p).ok) return;
    const own = director.encounterFor(p.id);
    if (own && own.def.id === "vigil") return;
    const act = director.activeEncounter();
    if (act && act.pid !== p.id) {
      safe(() => p.sendMessage({ rawtext: [{ translate: "observer.msg.vigil_busy" }] }));
      return;
    }
    director.start(def, p, undefined, true);
  },
  onLensed: (encId) => {
    const enc = director.running().find((x) => x.id === encId);
    if (!enc) return;
    enc.data.lastRepel = "lens";
    if (learn.shrug(enc, "lens")) return; // it has learned the lens: this time it only flinches
    enc.data.lensed = true;
  },
  onBodyHit: (p, encId) => {
    const enc = director.running().find((x) => x.id === encId);
    if (!enc) return;
    profile.note(p, "attack", enc.data.standoff ? 1 : 0.5);
    // in a standoff a blow is an attack, and it answers it
    if (enc.data.standoff) {
      enc.data.provoked = "hit";
      return;
    }
    enc.data.lastRepel = "hit";
    if (learn.shrug(enc, "hit")) return; // it has learned to take a blow: the first one does nothing
    if (enc.def.id === "closed_path" || enc.def.id === "pursuit") enc.data.hit = true;
    else {
      body.setState("recoil");
      enc.result(enc.outcome || "struck_away", true);
      enc.abort("struck");
    }
  },
  // shot at (an arrow, a trident, a snowball): it does not hurt it, but in a standoff it is a provocation
  onBodyShot: (p, encId) => {
    const enc = director.running().find((x) => x.id === encId);
    if (!enc) return;
    if (enc.data.standoff) enc.data.provoked = "shot";
    else profile.note(p, "attack", 0.5);
  },
});

// the Flare: its glare drives it off (or, once it has learned flares, makes it flinch back)
flare.registerEvents({
  onFlared: (encId, at, owner) => {
    const b = body.get();
    if (!b) return;
    const enc = director.running().find((x) => x.id === encId);
    if (!enc) {
      body.despawn("flare");
      return;
    }
    if (learn.shrug(enc, "flare")) {
      body.setState("recoil");
      const from = owner?.isValid ? owner.location : at;
      const g = body.groundNear(enc.dim, V.add(b.e.location, V.scale(V.flat(V.sub(b.e.location, from)), 5)));
      if (g) body.moveTo(g, enc.p.isValid ? enc.p.getHeadLocation() : undefined);
      system.runTimeout(() => {
        if (body.get() === b && b.state === "recoil") body.setState("stare");
      }, 16);
      return;
    }
    b.repelled = true;
    body.setMode("still");
    body.setState("recoil");
    enc.data.reacting = true;
    if (owner?.isValid) discover(owner, "light_it_doesnt_make");
    enc.result("flared", true);
    enc.abort("flared");
  },
});

world.afterEvents.worldLoad.subscribe(() => init());

/**
 * Run a part of a loop; with dev tracing on, a part that takes 25 ms or more is logged (it shows as a dip in the server's
 * tick rate). @param {string} name @param {() => any} fn
 */
function timed(name, fn) {
  if (!DEBUG.trace) return safe(fn);
  const t0 = Date.now();
  const r = safe(fn);
  const ms = Date.now() - t0;
  if (ms >= 25) console.warn(`[Observer] slow ${name}: ${ms} ms`);
  lastTimed = name;
  return r;
}
let lastTimed = "";
let lastTickMs = 0;
// with dev tracing on: a long pause between two ticks is logged with the last step that ran before it
system.runInterval(() => {
  const t = Date.now();
  if (DEBUG.trace && lastTickMs && t - lastTickMs >= 120) console.warn(`[Observer] hitch ${t - lastTickMs} ms (last step ${lastTimed})`);
  lastTickMs = t;
}, 1);

/** Players who died and have not come back yet (it has a word for that). @type {Set<string>} */
const diedAt = new Set();
/** Was each player in its home a second ago? @type {Map<string, boolean>} */
const inMireBefore = new Map();

world.afterEvents.playerSpawn.subscribe((ev) => {
  if (!ready) init();
  const p = ev.player;
  ps(p);
  if (!ev.initialSpawn) {
    if (diedAt.delete(p.id)) system.runTimeout(() => talk.react(p, "died", 0.8), 40);
    return;
  }
  // back in the world: it was waiting (1.5.0)
  if (ps(p).stage >= 2) system.runTimeout(() => talk.react(p, "greet"), 140);
  memory.motion(p);
  // first join: say that the add-on is running, and hand operators the Config Wheel
  const s = ps(p);
  if (!s.welcomed) {
    s.welcomed = true;
    markPlayerDirty(p);
    system.runTimeout(() => {
      if (!p.isValid) return;
      safe(() => p.sendMessage({ rawtext: [{ translate: "observer.msg.welcome", with: [String(S().graceMinutes)] }] }));
      if (canConfigure(p)) {
        give(p, ITEMS.wheel, 1);
        safe(() => p.sendMessage({ rawtext: [{ translate: "observer.msg.welcome_wheel" }] }));
      } else safe(() => p.sendMessage({ rawtext: [{ translate: "observer.msg.welcome_other" }] }));
    }, 60);
  }
  // someone who left (or crashed) mid-encounter keeps fog layers and tags on their player: clear ours
  if (!director.running().some((e) => e.pid === p.id)) {
    safe(() => p.removeTag(TARGET_TAG));
    for (const d of director.REGISTRY) safe(() => p.runCommand(`fog @s remove observer_${d.id}`));
    // and a sleep paralysis they quit (or crashed) out of leaves them unable to move: give it all back
    safe(() => paralysis.recover(p));
  }
});

world.beforeEvents.playerLeave.subscribe((ev) => {
  const id = ev.player.id;
  // save while the player object is still valid (dynamic properties may be written here)
  try {
    savePlayer(ev.player);
  } catch (e) {
    DEBUG.log(`leave save failed: ${e}`);
  }
  system.run(() => {
    director.abortFor(id, "target_left");
    memory.forget(id);
    hush.forget(id);
    returns.forget(id);
    mire.forget(id);
    dread.forget(id);
    herald.forget(id);
    charm.forget(id);
    talk.forget(id);
    soundTest.forget(id);
    inMireBefore.delete(id);
    diedAt.delete(id);
    dropPlayer(id);
  });
});

// the one cow, hit: the possession is torn out of it (1.3.0)
world.afterEvents.entityHurt.subscribe((ev) => {
  if (ready && puppets.get(ev.hurtEntity.id)) safe(() => possession.onHurt(ev.hurtEntity, ev.damageSource.damagingEntity));
});

// 1.7.0: it can be hurt now — 600 health, by players' blows and shots only (nothing else harms it). Worn down to its last
// tenth, it is torn apart where it stands and its encounter is over; it comes back whole, as it always does.
world.afterEvents.entityHurt.subscribe(
  (ev) => {
    if (!ready) return;
    const e = ev.hurtEntity;
    const hp = safe(() => e.getComponent("minecraft:health")?.currentValue, 600) ?? 600;
    emit("body", { what: "hurt", damage: ev.damage, hp });
    if (hp > 60) return;
    const b = body.get();
    if (!b || b.e.id !== e.id) return safe(() => e.remove());
    const enc = director.running().find((x) => x.id === b.enc);
    if (enc) {
      enc.result("torn_down", true);
      enc.abort("struck");
    } else body.despawn("unravel");
    emit("body", { what: "torn_down", by: ev.damageSource.damagingEntity?.typeId ?? "" });
  },
  { entityTypes: [OBSERVER_ID] },
);

// it does not share: a creature that hurts a player may find it standing behind it (1.2.0)
world.afterEvents.entityHurt.subscribe(
  (ev) => {
    if (!ready) return;
    const p = /** @type {import("@minecraft/server").Player} */ (ev.hurtEntity);
    const by = ev.damageSource.damagingEntity;
    if (by && by.typeId !== "minecraft:player") safe(() => notYours.onHurt(p, by, ev.damage));
    // one of its puppets' own blows landed: the hunt need not strike through it for a while (1.4.0)
    if (by) safe(() => puppets.landed(by));
  },
  { entityTypes: ["minecraft:player"] },
);

world.afterEvents.entityDie.subscribe((ev) => {
  if (ev.deadEntity.typeId === "minecraft:player") {
    director.onDeath(/** @type {any} */ (ev.deadEntity));
    diedAt.add(ev.deadEntity.id);
  }
});

world.afterEvents.playerDimensionChange.subscribe((ev) => {
  const p = ev.player;
  director.abortFor(p.id, "dimension");
  const s = ps(p);
  // (through a rift and back is not a portal it follows you through: the Rift has its own hunt)
  if (s.stage >= 2 && !s.witnessed && ev.fromDimension.id !== riftDim.RIFT_ID && ev.toDimension.id !== riftDim.RIFT_ID) {
    s.followAt = now() + 60 + Math.random() * 90;
    s.followFrom = [dimIndex(ev.toDimension.id), Math.floor(ev.toLocation.x), Math.floor(ev.toLocation.y), Math.floor(ev.toLocation.z)];
    markPlayerDirty(p);
  }
});

system.beforeEvents.shutdown.subscribe(() => {
  // each save on its own: one failing must not skip the others (periodic saves cover any failure)
  for (const fn of [() => saveWorld(true), () => savePlayers(true), () => ledger.save(true)]) {
    try {
      fn();
    } catch (e) {
      DEBUG.log(`shutdown save failed: ${e}`);
    }
  }
});

// ------------------------------------------------------------------ loops

/** Is it around this player: an encounter of theirs running, or its body within 64 blocks? @param {import("@minecraft/server").Player} p */
function isAround(p) {
  if (director.encounterFor(p.id)) return true;
  // the Rift is its: it is always around in there (1.6.0)
  if (riftDim.inRift(p)) return true;
  const b = body.get();
  if (b && b.e.dimension.id === p.dimension.id && V.dist(b.e.location, p.location) <= 64) return true;
  // one of its puppets near them is it, near them (1.3.0)
  return !!puppets.nearest(p.dimension.id, p.location, 32);
}

// Loops count their own runs: `system.currentTick % n` inside an interval only works if the
// interval happens to start on a multiple of n, which depends on load timing.
let fastRuns = 0;
system.runInterval(() => {
  if (!ready) return;
  fastRuns++;
  timed("body.maintain", () => body.maintain(fastRuns));
  // the rift: walked into, walked out of, turned to face you (1.6.0)
  timed("rift.fast", () => riftPortal.fastTick(fastRuns));
  // asleep long enough to wake in the night? (decided once per sleep, before the night is skipped)
  for (const p of allPlayers()) safe(() => paralysis.watchSleep(p));
  if (fastRuns % 2 === 0) timed("ledger.scan", () => ledger.scan(new Set(director.running().map((e) => e.id))));
  timed("director.nearCheck", () => director.nearCheck());
}, 5);

let slowRuns = 0;
system.runInterval(() => {
  if (!ready) return;
  slowRuns++;
  const tick = system.currentTick;
  for (const p of allPlayers()) {
    timed("memory.sample", () => memory.sample(p));
    // manual triggers: dimension follow-ups and sleeping
    const s = ps(p);
    if (s.followAt && now() >= s.followAt) {
      s.followAt = 0;
      if (p.dimension.id !== "minecraft:overworld" || Math.random() < 0.5) director.tryManual("portal_follow", p);
    }
    // where its home is: somewhere in the Mire someone has stood (the procession faces it, 1.4.0)
    // walking into its home: it has a word for that (1.5.0)
    const inMireNow = !!timed("mire.inMire", () => mire.inMire(p));
    if (inMireNow && !inMireBefore.get(p.id)) talk.react(p, "mire", 0.7);
    inMireBefore.set(p.id, inMireNow);
    if (slowRuns % 10 === 0 && inMireNow) {
      W.mireAt = [Math.round(p.location.x), Math.round(p.location.z)];
      markWorldDirty();
    }
    const m = memory.motion(p);
    if (m.sleeping && m.sleptAt > 0 && tick - m.sleptAt > 40) {
      m.sleptAt = -1;
      talk.react(p, "sleep", 0.6);
      director.tryManual("night_visit", p);
    }
  }
  timed("director.tick", () => director.tick());
  timed("illusions.tick", () => illusions.tick());
  // it talks, and asks (1.5.0); and from the fourth stage the world around you sometimes breaks up for a moment
  timed("talk.tick", () => talk.tick());
  // its dwellers near it answer to it (1.6.0)
  timed("dwellers.tick", () => dwellers.tick());
  // the Rift (1.6.0): its weather and its rules, the rifts opening and shutting, its hunt in there
  timed("rift.sky", () => riftSky.tick());
  timed("rift.portal", () => riftPortal.tick());
  timed("rift.hunt", () => riftHunt.tick());
  if (slowRuns % 5 === 0) timed("rift.sweep", () => riftPortal.sweep());
  // the eyeblooms watch you, in the Rift and in the Mire (1.5.1; found here once a second, turned below)
  timed("eyebloom.tick", () => eyebloom.tick((p) => inMireBefore.get(p.id) === true || riftDim.inRift(p)));
  for (const p of allPlayers()) {
    const s = ps(p);
    if (DEBUG.ambient !== "never" && s.stage >= 4 && !director.encounterFor(p.id) && now() - (s.corruptAt ?? -1e9) > 600 && Math.random() < 1 / 900) {
      s.corruptAt = now();
      safe(() => corruptFor(p));
    }
  }
  // while it is around you, your music is cut; when it is gone, it fades back
  timed("hush.presence", () => hush.presence(now(), isAround, (p) => mire.inMire(p) || riftDim.inRift(p)));
  if (slowRuns % 5 === 0) timed("returns.tick", () => returns.tick());
  // its puppets: the marked ones, the one cow, its guards, the night they turn; and what was left of its rivals (1.3.0)
  timed("possession.tick", () => possession.tick());
  timed("rivalHunt.tick", () => rivalHunt.tick());
  if (slowRuns % 20 === 0) timed("pages.tick", () => pages.tick(new Set(director.running().map((e) => e.pid))));
  timed("ledger.processDue", () => ledger.processDue(12));
  if (slowRuns % 2 === 0) {
    timed("items.renderMarks", () => items.renderMarks());
    timed("tickTraces", () => tickTraces());
  }
}, 20);

system.runInterval(() => {
  if (!ready) return;
  safe(() => saveWorld());
  safe(() => savePlayers());
  safe(() => ledger.save());
}, 100);

system.runInterval(() => {
  if (!ready) return;
  for (const p of allPlayers()) {
    safe(() => memory.decay(p));
    safe(() => learn.decay(p));
    // where they are and when: it is getting to know them
    safe(() => profile.sample(p, context(p)));
  }
  safe(() => body.sweepStrays(director.activeEncId()));
  safe(() => items.validateWards());
}, 1200);

system.runInterval(() => {
  if (ready) timed("body.tickPuppets", () => body.tickPuppets());
}, 10);

// the eyeblooms' eyes follow every step you take (1.7.0)
system.runInterval(() => {
  if (ready) timed("eyebloom.track", () => eyebloom.track());
}, 3);

// the Rift's grey sky goes where you go (1.8.0)
system.runInterval(() => {
  if (ready) timed("rift.dome", () => riftSky.domeTick());
}, 1);

// its presence, felt: a heartbeat only the player hears, and a light tremor when it is close and meaning harm
system.runInterval(() => {
  if (ready) timed("dread.tick", () => dread.tick((pid) => director.encounterFor(pid)));
}, 2);

// animals sense it: they turn to it and freeze, edge away, growl or hiss (every tick, for smooth turning and walking)
let tickRuns = 0;
system.runInterval(() => {
  if (!ready) return;
  tickRuns++;
  // another creature about to reach someone: it stops it first (1.4.0)
  if (tickRuns % 4 === 0) timed("possession.fast", () => possession.fast());
  // the charm of cold eyes hums near its puppets (1.4.0)
  if (tickRuns % 5 === 0) timed("charm.tick", () => charm.tick());
  timed("animals.tick", () => animals.tick());
  // the other creatures of the dark answer to it (1.2.0), and those it has taken for its own do its bidding (1.3.0)
  timed("dominion.tick", () => dominion.tick());
  timed("puppets.tick", () => puppets.tick());
}, 1);

// taiga illusions vanish the instant they are looked at; flares fly, burn and glare
system.runInterval(() => {
  if (!ready) return;
  timed("illusions.watch", () => illusions.watch());
  timed("flare.tick", () => flare.tick());
}, 2);

/**
 * Evidence: footprint trails it left are shown to players who come back to the place
 * (each trail lasts 25 minutes; shown to a player at most every 45 s).
 */
function tickTraces() {
  const t = now();
  const before = W.traces.length;
  W.traces = W.traces.filter((tr) => t - tr.t < 25 * 60);
  if (W.traces.length !== before) markWorldDirty();
  for (const p of allPlayers()) {
    const d = dimIndex(p.dimension.id);
    for (const tr of W.traces) {
      if (tr.d !== d) continue;
      if (t - (tr.seen[p.id] ?? -999) < 45) continue;
      const near = tr.pts.some((pt) => Math.hypot(pt[0] - p.location.x, pt[2] - p.location.z) < 10 && Math.abs(pt[1] - p.location.y) < 6);
      if (!near) continue;
      tr.seen[p.id] = t;
      for (let i = 0; i < tr.pts.length; i++) {
        const a = tr.pts[i], b = tr.pts[Math.min(i + 1, tr.pts.length - 1)];
        const yaw = V.yawTo({ x: a[0], y: 0, z: a[2] }, { x: b[0], y: 0, z: b[2] });
        safe(() => p.spawnParticle(PARTICLES.footprint, { x: a[0], y: a[1] + 0.03, z: a[2] }, footprintVars(yaw)));
      }
    }
  }
}

function footprintVars(yaw) {
  const v = new MolangVariableMap();
  v.setFloat("variable.yaw", yaw);
  return v;
}

system.run(() => {
  // scripts reloaded (/reload) after the world already loaded
  if (!ready && allPlayers().length > 0) init();
});
