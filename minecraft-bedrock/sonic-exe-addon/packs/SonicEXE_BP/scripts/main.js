// Sonic.exe Horror: entry point. Wires the loops and game events together.
//   tv.js         cartridge / disc + Small TV summoning ceremonies
//   director.js   the haunting: what Sonic.exe does to each player, and when
//   exe.js        Sonic.exe himself: scenes, powers, illusions, tentacles
//   xoniezer.js   Xoniezer: tactical AI, phase two, strings, every dimension
//   rift.js       their worlds as real custom dimensions, terrain generation, rifts
//   dread.js      the stalking that escalates, Herobrine-style signs, omnipotence (both of them)
//   loot.js       god loot in their worlds and the two cursed items
//   presence.js   glimpses of them behind trees, far away, outside your window
//   zones.js      their zones: rotten pieces of the Overworld with structures and loot
//   moves.js      hunt moves: charge, God's Trickery, counters, invisibility, thorns, kneel
//   core.js       core powers: hellscape, the loop, time stop, soul steal, the fake, statues, smoke, dreams
//   chaos.js      the Corrupted Chaos Emerald: powers that level up toward omnipotence
//   fangame.js    from the fan games: RIP floods, paralysis, bleeding eyes, the sniff, FINAL ACT,
//                 ring traps, fake friends, the floor opening, biting trees, coming back
//   ui.js         the EXE Config Wheel
import { world, system } from "@minecraft/server";
import {
  EXE_ID, ILLUSION_ID, TV_ID, TENTACLE_ID, CARTRIDGE_ID, WHEEL_ID, safe, after, isValid, giveItem, particle, allPlayers, setGentleFlashes,
} from "./util.js";
import { config as worldConfig, worldState, saveWorld, pdata, markDirty, savePlayer, flushPlayers, forgetPlayer } from "./store.js";
import {
  exeTick, fastTick, dashTick, onExeHurt, onPlayerHurtByExe, onPlayerKilledByExe, onExeKilled, popIllusion,
  resetPlayerControls, clearAll, startHunt, isBusy,
} from "./exe.js";
import { directorTick, delayPlayer, runEventById, eventIds, addEvents, setStageFn, tvTalk, setDirectorZoneFn } from "./director.js";
import {
  portalTick, sessionTick, followTick, onRespawnAfterDeath, onRejoin, closeAllPortals, openRiftNear, registerDimensions,
  cleanPortalLights,
} from "./rift.js";
import {
  X_ID, X_ILLUSION, xTick, xFastTick, xRealmTick, isXHunting, onXHurt, onXProjectile, onPlayerHurtByX, onPlayerKilledByX,
  onXKilled, runXEventById, xEventIds, clearAllX, resetXFor, addXEvents, setXStageFn,
} from "./xoniezer.js";
import {
  dreadTick, dreadFastTick, onContainerOpened, onContainerClosed, onHotbarChange, setDreadHooks, EXE_DREAD_EVENTS, X_DREAD_EVENTS,
  stageOf, addDread, setDread, summonBehind, activeWho,
} from "./dread.js";
import { onGodItemUse } from "./loot.js";
import { powersFastTick, EXE_POWER_EVENTS, X_POWER_EVENTS, goreHit, goreDeath, bossDrops } from "./powers.js";
import { setupRings } from "./rings.js";
import { presenceTick, presenceFastTick, presenceNow, clearPresence, setPresenceZoneFn } from "./presence.js";
import { zonesTick, zoneAt, zoneCommand, onZoneChestOpened, onZoneChestClosed, onZonePlayerJoin, clearZoneState } from "./zones.js";
import { movesFastTick, clearMoves, releaseMovesFor, isMoveClone, testMove } from "./moves.js";
import { coreFastTick, coreTick, clearCore, releaseCoreFor, cleanseSoul, EXE_CORE_EVENTS, X_CORE_EVENTS } from "./core.js";
import { chaosFastTick, releaseChaosFor, clearChaos } from "./chaos.js";
import { fangameFastTick, releaseFangameFor, clearFangame, onFangameJoin, EXE_FAN_EVENTS, X_FAN_EVENTS } from "./fangame.js";
import { remember } from "./lines.js";
import { onTvInsert, onTvDisc } from "./tv.js";
import { openConfig } from "./ui.js";

const DISC_ID = "sonicexe:xoniezer_disc";

// Both directors pick from the dread events too, weighted by how far the dread has gone.
addEvents(EXE_DREAD_EVENTS);
addXEvents(X_DREAD_EVENTS);
addEvents(EXE_POWER_EVENTS);
addXEvents(X_POWER_EVENTS);
addEvents(EXE_CORE_EVENTS);
addXEvents(X_CORE_EVENTS);
addEvents(EXE_FAN_EVENTS);
addXEvents(X_FAN_EVENTS);
setGentleFlashes(() => worldConfig().flashes === false);
setupRings();
setStageFn(stageOf);
setXStageFn(stageOf);
setDreadHooks({ tvTalk });
setPresenceZoneFn(zoneAt);
setDirectorZoneFn(zoneAt);

// Their worlds are real dimensions: they must be registered while the game starts.
system.beforeEvents.startup.subscribe((ev) => {
  safe(() => registerDimensions(ev.dimensionRegistry));
});

const guard = (name, fn) => () => {
  try {
    fn();
  } catch (e) {
    console.warn(`[Sonic.exe] ${name}: ${e}`);
  }
};

system.runInterval(guard("fast2", () => {
  dashTick();
  xFastTick();
  followTick();
  dreadFastTick();
  powersFastTick();
  presenceFastTick();
  movesFastTick();
  coreFastTick();
  chaosFastTick();
  fangameFastTick();
}), 2);
system.runInterval(guard("fast4", () => {
  fastTick();
  portalTick();
}), 4);
system.runInterval(guard("entities", () => exeTick(xTick())), 10);
system.runInterval(guard("director", () => {
  directorTick();
  dreadTick();
  zonesTick();
  presenceTick();
  coreTick();
  sessionTick({ xRealmTick, isHunted: isXHunting });
}), 20);
system.runInterval(guard("save", flushPlayers), 100);
// light blocks left by portals that were open when the world was closed
system.runTimeout(guard("lights", cleanPortalLights), 40);

// ---------------------------------------------------------------- players
world.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  if (ev.initialSpawn) {
    remember(p.id, "joined", system.currentTick);
    onZonePlayerJoin(p);
    releaseMovesFor(p);
    releaseCoreFor(p);
    releaseChaosFor(p);
    releaseFangameFor(p);
    resetPlayerControls(p);
    resetXFor(p);
    onRejoin(p);
    onFangameJoin(p);
    const d = pdata(p);
    if (!d.gifted) {
      d.gifted = true;
      savePlayer(p);
      after(60, () => {
        if (!isValid(p)) return;
        giveItem(p, CARTRIDGE_ID, 1);
        giveItem(p, WHEEL_ID, 1);
        p.sendMessage("§7You found a strange §4cartridge§7 in your pocket. It's warm.");
        p.sendMessage("§8Craft a §fSmall TV§8 (iron ingot + redstone dust), place it, and insert the cartridge... if you dare.");
        p.sendMessage("§8The §cEXE Config Wheel§8 lets you tune or end the haunting.");
      });
    }
    if (!d.giftedDisc) {
      d.giftedDisc = true;
      savePlayer(p);
      after(140, () => {
        if (!isValid(p)) return;
        giveItem(p, DISC_ID, 1);
        p.sendMessage("§8There's a §5disc§8 under the cartridge. Someone scratched a name into it: §5XONIEZER§8.");
        p.sendMessage("§8Play it in a Small TV and something else comes out.");
      });
    }
    if (worldState().awakened || worldState().xAwakened) delayPlayer(p, 20 * 60);
  } else {
    onRespawnAfterDeath(p);
    releaseMovesFor(p);
    releaseCoreFor(p);
    releaseChaosFor(p);
    releaseFangameFor(p);
    resetPlayerControls(p);
    resetXFor(p);
  }
});

// Player data is flushed every 5 s (and immediately for important changes),
// so on leave we only drop the cache; before-events cannot write data.
world.beforeEvents.playerLeave.subscribe((ev) => {
  const id = ev.player.id;
  system.run(() => forgetPlayer(id));
});

// ---------------------------------------------------------------- combat
world.afterEvents.entityHurt.subscribe((ev) => {
  const hurt = ev.hurtEntity;
  const by = ev.damageSource?.damagingEntity;
  if (!isValid(hurt)) return;
  if (hurt.typeId === EXE_ID) return onExeHurt(hurt, by);
  if (hurt.typeId === X_ID) return onXHurt(hurt, by);
  if (hurt.typeId === "minecraft:player" && by) {
    if (by.typeId === EXE_ID) onPlayerHurtByExe(hurt, by);
    else if (by.typeId === X_ID) onPlayerHurtByX(hurt, by);
    if (by.typeId.startsWith("sonicexe:")) goreHit(hurt);
  }
});

world.afterEvents.projectileHitEntity.subscribe((ev) => {
  const hit = safe(() => ev.getEntityHit()?.entity);
  if (isValid(hit) && hit.typeId === X_ID) onXProjectile(hit, ev.source);
});

world.afterEvents.entityHitEntity.subscribe((ev) => {
  const hit = ev.hitEntity;
  if (!isValid(hit) || ev.damagingEntity?.typeId !== "minecraft:player") return;
  if (isMoveClone(hit.id)) return; // a copy from God's Trickery: moves.js decides
  if (hit.typeId === ILLUSION_ID) popIllusion(hit);
  else if (hit.typeId === X_ILLUSION) {
    particle(hit.dimension, "sonicexe:glitch_burst", hit.location);
    safe(() => hit.remove());
  }
});

world.afterEvents.entityDie.subscribe((ev) => {
  const dead = ev.deadEntity;
  const by = ev.damageSource?.damagingEntity;
  if (dead.typeId === EXE_ID) {
    onExeKilled(dead, by);
    if (by?.typeId === "minecraft:player") {
      addDread(by, -25);
      cleanseSoul(by);
      bossDrops(dead, "exe");
      const ws = worldState();
      ws.defeats = (ws.defeats ?? 0) + 1;
      if (ws.awakened) ws.banishTicks = 20 * 60 * (10 + Math.floor(Math.random() * 10));
      saveWorld();
      for (const p of allPlayers()) {
        p.sendMessage("§4<Sonic.exe>§r ...You can't kill a god.");
        if (ws.awakened) after(60, () => p.sendMessage("§8He'll be back."));
      }
    }
    return;
  }
  if (dead.typeId === X_ID) {
    if (by?.typeId === "minecraft:player") {
      addDread(by, -20);
      cleanseSoul(by);
      bossDrops(dead, "x");
    }
    return onXKilled(dead, by);
  }
  if (dead.typeId === "minecraft:player") {
    const d = pdata(dead);
    d.deaths = (d.deaths ?? 0) + 1;
    markDirty(dead);
    if (by && (by.typeId === EXE_ID || by.typeId === TENTACLE_ID)) {
      onPlayerKilledByExe(dead);
      addDread(dead, 3);
    } else if (by?.typeId === X_ID) {
      onPlayerKilledByX(dead);
      addDread(dead, 3);
    }
    if (by?.typeId?.startsWith("sonicexe:")) goreDeath(dead);
    return;
  }
  if (by?.typeId === "minecraft:player") {
    const d = pdata(by);
    d.kills = (d.kills ?? 0) + 1;
    markDirty(by);
  }
});

// ---------------------------------------------------------------- TV, items, blocks
world.afterEvents.dataDrivenEntityTrigger.subscribe((ev) => {
  if (ev.entity?.typeId !== TV_ID) return;
  if (ev.eventId === "sonicexe:insert_cartridge") onTvInsert(ev.entity);
  else if (ev.eventId === "sonicexe:insert_disc") onTvDisc(ev.entity);
});

world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  if (!isValid(e) || e.typeId !== TV_ID || ev.cause === "Loaded") return;
  // Turn a freshly placed TV toward whoever placed it.
  after(1, () => {
    const l = safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 8, closest: 1 }), []);
    if (l && l.length) safe(() => e.teleport(e.location, { facingLocation: l[0].location }));
  });
});

world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.source?.typeId !== "minecraft:player") return;
  if (ev.itemStack?.typeId === WHEEL_ID) return openConfig(ev.source);
  onGodItemUse(ev.source, ev.itemStack, {
    addDread, summonBehind,
    // after omnipotence wears off, he comes to take it back
    hunt: (p) => activeWho().includes("exe") && !isBusy(p) && startHunt(p, 60 + 10 * worldConfig().brutality, true),
  });
});

// He knows what's in your chests. Sometimes he's behind you when you close one.
world.afterEvents.blockContainerOpened.subscribe((ev) => {
  const p = ev.openSource?.entity;
  if (p?.typeId !== "minecraft:player") return;
  onContainerOpened(p, ev.block);
  onZoneChestOpened(p, ev.block);
});
world.afterEvents.blockContainerClosed.subscribe((ev) => {
  const p = ev.closeSource?.entity;
  if (p?.typeId !== "minecraft:player") return;
  onContainerClosed(p);
  onZoneChestClosed(p, ev.block);
});
world.afterEvents.playerHotbarSelectedSlotChange.subscribe((ev) => onHotbarChange(ev.player, ev.itemStack));

world.afterEvents.playerBreakBlock.subscribe((ev) => {
  const d = pdata(ev.player);
  d.mined = (d.mined ?? 0) + 1;
  markDirty(ev.player);
});

world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  const d = pdata(ev.player);
  d.placed = (d.placed ?? 0) + 1;
  markDirty(ev.player);
});

// ---------------------------------------------------------------- /scriptevent hooks for testing
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  const p = ev.sourceEntity;
  if (ev.id === "sonicexe:reset") {
    const ws = worldState();
    Object.assign(ws, { awakened: false, banishTicks: 0, riftCountdown: 0, xAwakened: false, xBanishTicks: 0 });
    saveWorld();
    for (const pl of allPlayers()) setDread(pl, 0);
    clearAll();
    clearAllX();
    clearPresence();
    clearZoneState();
    clearMoves();
    clearCore();
    clearChaos();
    clearFangame();
    closeAllPortals();
  } else if (ev.id === "sonicexe:zone" && p?.typeId === "minecraft:player") {
    // /scriptevent sonicexe:zone exe|x|off|where
    zoneCommand(p, (ev.message || "").trim());
  } else if (ev.id === "sonicexe:move" && p?.typeId === "minecraft:player") {
    // /scriptevent sonicexe:move exe charge   (exe: charge, trickery, counter, invisible, thorns, smoke, swap)
    // /scriptevent sonicexe:move x kneel      (x: charge, trickery, counter, invisible, kneel, smoke)
    const [who, kind] = (ev.message || "").trim().split(/\s+/);
    testMove(p, who === "x" ? "x" : "exe", kind);
  } else if (ev.id === "sonicexe:wheel" && p?.typeId === "minecraft:player") {
    openConfig(p);
  } else if (ev.id === "sonicexe:event" && p?.typeId === "minecraft:player") {
    const id = (ev.message || "").trim();
    const [head, arg] = id.split(/\s+/);
    if (head === "presence" || head === "xpresence") presenceNow(p, head === "xpresence" ? "x" : "exe", arg);
    else if (id === "rift") openRiftNear(p, "exe");
    else if (id === "xrift") openRiftNear(p, "x");
    else if (!runEventById(p, id) && !runXEventById(p, id)) {
      p.sendMessage(`§7Events: rift, xrift, presence [tree|ridge|corner|window|pair], xpresence, ${eventIds().join(", ")}, ${xEventIds().join(", ")}`);
    }
  } else if (ev.id === "sonicexe:dread" && p?.typeId === "minecraft:player") {
    // /scriptevent sonicexe:dread <0-100>  (no number: just show it)
    const v = parseFloat(ev.message);
    if (!isNaN(v)) setDread(p, v);
    p.sendMessage(`§7Dread: ${Math.round(pdata(p).dread ?? 0)} (stage ${stageOf(p)})`);
  }
});
