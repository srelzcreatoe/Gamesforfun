// Sonic.exe Horror: entry point. Wires the loops and game events together.
//   tv.js        cartridge + Small TV summoning ceremony
//   director.js  the haunting: what he does to each player, and when
//   exe.js       Sonic.exe himself: scenes, powers, illusions, tentacles
//   rift.js      his world under the orange sky, and the rifts into it
//   ui.js        the EXE Config Wheel
import { world, system } from "@minecraft/server";
import { EXE_ID, ILLUSION_ID, TV_ID, TENTACLE_ID, CARTRIDGE_ID, WHEEL_ID, safe, after, isValid, giveItem, exeSays, sound, allPlayers } from "./util.js";
import { worldState, saveWorld, pdata, markDirty, savePlayer, flushPlayers, forgetPlayer } from "./store.js";
import {
  exeTick, fastTick, dashTick, onExeHurt, onPlayerHurtByExe, onPlayerKilledByExe, onExeKilled, popIllusion,
  resetPlayerControls, clearAll,
} from "./exe.js";
import { directorTick, delayPlayer, runEventById, EVENT_IDS } from "./director.js";
import { portalTick, sessionTick, onRespawnAfterDeath, onRejoin, closeAllPortals, openRiftNear } from "./rift.js";
import { onTvInsert } from "./tv.js";
import { openConfig } from "./ui.js";

const guard = (name, fn) => () => {
  try {
    fn();
  } catch (e) {
    console.warn(`[Sonic.exe] ${name}: ${e}`);
  }
};

system.runInterval(guard("dash", dashTick), 2);
system.runInterval(guard("fast", () => {
  fastTick();
  portalTick();
}), 4);
system.runInterval(guard("exe", exeTick), 10);
system.runInterval(guard("director", () => {
  directorTick();
  sessionTick();
}), 20);
system.runInterval(guard("save", flushPlayers), 100);

// ---------------------------------------------------------------- players
world.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  if (ev.initialSpawn) {
    resetPlayerControls(p);
    onRejoin(p);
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
        sound(p, "sonicexe.fx.static", 1, 0.5);
      });
    }
    if (worldState().awakened) delayPlayer(p, 20 * 60);
  } else {
    onRespawnAfterDeath(p);
    resetPlayerControls(p);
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
  if (hurt.typeId === "minecraft:player" && by && (by.typeId === EXE_ID || by.typeId === TENTACLE_ID)) {
    if (by.typeId === EXE_ID) onPlayerHurtByExe(hurt, by);
  }
});

world.afterEvents.entityHitEntity.subscribe((ev) => {
  const hit = ev.hitEntity;
  if (isValid(hit) && hit.typeId === ILLUSION_ID && ev.damagingEntity?.typeId === "minecraft:player") popIllusion(hit);
});

world.afterEvents.entityDie.subscribe((ev) => {
  const dead = ev.deadEntity;
  const by = ev.damageSource?.damagingEntity;
  if (dead.typeId === EXE_ID) {
    onExeKilled(dead, by);
    if (by?.typeId === "minecraft:player") {
      const ws = worldState();
      ws.defeats = (ws.defeats ?? 0) + 1;
      if (ws.awakened) ws.banishTicks = 20 * 60 * (10 + Math.floor(Math.random() * 10));
      saveWorld();
      for (const p of allPlayers()) {
        p.sendMessage("§4<Sonic.exe>§r ...You can't kill a god.");
        sound(p, "sonicexe.fx.death", 1, 0.8);
        if (ws.awakened) after(60, () => p.sendMessage("§8He'll be back."));
      }
    }
    return;
  }
  if (dead.typeId === "minecraft:player") {
    const d = pdata(dead);
    d.deaths = (d.deaths ?? 0) + 1;
    markDirty(dead);
    if (by && (by.typeId === EXE_ID || by.typeId === TENTACLE_ID)) onPlayerKilledByExe(dead);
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
  if (ev.eventId === "sonicexe:insert_cartridge" && ev.entity?.typeId === TV_ID) onTvInsert(ev.entity);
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
  if (ev.itemStack?.typeId === WHEEL_ID && ev.source?.typeId === "minecraft:player") openConfig(ev.source);
});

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
    Object.assign(ws, { awakened: false, banishTicks: 0, riftCountdown: 0 });
    saveWorld();
    clearAll();
    closeAllPortals();
  } else if (ev.id === "sonicexe:wheel" && p?.typeId === "minecraft:player") {
    openConfig(p);
  } else if (ev.id === "sonicexe:event" && p?.typeId === "minecraft:player") {
    const id = (ev.message || "").trim();
    if (id === "rift") openRiftNear(p);
    else if (!runEventById(p, id)) p.sendMessage(`§7Events: rift, ${EVENT_IDS.join(", ")}`);
  }
});
