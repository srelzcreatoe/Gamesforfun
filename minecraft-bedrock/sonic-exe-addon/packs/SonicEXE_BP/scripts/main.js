// Sonic.exe Horror — behavior script (@minecraft/server 1.16.0, stable APIs only)
//
// Sonic.exe has three states, stored in the entity property "sonicexe:state":
//   stalk  – stands still and stares. While you are not looking he relocates
//            closer, somewhere behind you. Stare at him too long and he
//            glitches out and reappears elsewhere. Eventually he jump-scares
//            you and the chase begins.
//   chase  – sprints after you, darkens the screen, blinks behind you,
//            taunts you, red fog closes in.
//   rage   – below half health: faster, hits harder, blinks more often.
import { world, system } from "@minecraft/server";

const ID = "sonicexe:sonic_exe";
const CARTRIDGE = "sonicexe:cursed_cartridge";
const FOG_ID = "sonicexe:chase_fog";
const FOG_SLOT = "sonicexe_chase";
const TICK_RATE = 10; // main loop period in ticks

const TAUNTS = [
  "§4YOU CAN'T RUN",
  "§4YOU'RE TOO SLOW",
  "§4FOUND YOU",
  "§4LET'S PLAY A GAME",
  "§4I AM GOD",
  "§4HELLO.",
  "§4WANT TO PLAY WITH ME?",
  "§4THERE'S NO ESCAPE",
];

/** Per-entity runtime state, keyed by entity id. Rebuilt after a reload. */
const brains = new Map();
/** Players that currently have the chase fog pushed. */
const foggedPlayers = new Set();
/** Cartridge cooldowns: player id -> tick when it can be used again. */
const cartridgeCooldown = new Map();

// ---------------------------------------------------------------- helpers
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const now = () => system.currentTick;

function isValid(e) {
  if (!e) return false;
  try {
    return typeof e.isValid === "function" ? e.isValid() : !!e.isValid;
  } catch {
    return false;
  }
}

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

function dist(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function cmd(entity, command) {
  try {
    if (typeof entity.runCommand === "function") {
      entity.runCommand(command);
      return;
    }
  } catch {
    return;
  }
  try {
    const p = entity.runCommandAsync?.(command);
    p?.catch?.(() => {});
  } catch {
    /* command unavailable on this version */
  }
}

function sound(player, id, pitch = 1, volume = 1, location) {
  safe(() => player.playSound(id, location ? { pitch, volume, location } : { pitch, volume }));
}

function title(player, text, subtitle) {
  safe(() =>
    player.onScreenDisplay.setTitle(text, {
      subtitle: subtitle ?? "",
      fadeInDuration: 2,
      stayDuration: 30,
      fadeOutDuration: 12,
    })
  );
}

function actionBar(player, text) {
  safe(() => player.onScreenDisplay.setActionBar(text));
}

function effect(player, id, ticks, amplifier = 0) {
  safe(() => player.addEffect(id, ticks, { amplifier, showParticles: false }));
}

function redFlash(player) {
  cmd(player, "camera @s fade time 0.05 0.3 0.6 color 110 0 0");
}

function glitchBurst(entity) {
  const loc = entity.location;
  safe(() => entity.dimension.spawnParticle("sonicexe:glitch_burst", loc));
}

function stateOf(sonic) {
  return safe(() => sonic.getProperty("sonicexe:state")) ?? "stalk";
}

function brainOf(sonic) {
  let b = brains.get(sonic.id);
  if (!b) {
    const t = now();
    b = {
      started: -1,        // tick the current stalk began (-1 = no victim yet)
      nextMove: t + 60,   // next unseen relocation
      moves: 0,
      watchTicks: 0,
      noticed: false,
      nextBlink: t + 200, // chase: next teleport-behind
      nextTaunt: t + 120,
      nextPulse: t,
      nextBeat: t,
      chaseStart: -1,
    };
    brains.set(sonic.id, b);
  }
  return b;
}

/** Horizontal unit vector the player is facing. */
function facing(player) {
  const v = player.getViewDirection();
  const len = Math.hypot(v.x, v.z) || 1;
  return { x: v.x / len, z: v.z / len };
}

/** Is the player looking roughly at the entity? */
function isWatching(player, entity, cosLimit = 0.9) {
  const eye = player.getHeadLocation();
  const v = player.getViewDirection();
  const t = { x: entity.location.x, y: entity.location.y + 1.6, z: entity.location.z };
  const dx = t.x - eye.x, dy = t.y - eye.y, dz = t.z - eye.z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  return (v.x * dx + v.y * dy + v.z * dz) / d >= cosLimit;
}

const PASSABLE = /short_grass|tall_grass|tallgrass|fern|flower|poppy|dandelion|tulip|orchid|allium|bluet|daisy|cornflower|lily_of_the_valley|deadbush|dead_bush|double_plant|snow_layer|leaf_litter|sapling|vine|torch|button|carpet|pressure_plate|_rail|^minecraft:rail$|red_mushroom$|brown_mushroom$/;
const BAD_GROUND = /leaves|water|lava|fire|magma|cactus|sweet_berry|powder_snow|campfire/;

function passable(block) {
  return block.isAir || (!block.isLiquid && PASSABLE.test(block.typeId));
}

function standable(block) {
  return !block.isAir && !block.isLiquid && !passable(block) && !BAD_GROUND.test(block.typeId);
}

/** Find a spot with solid ground and 3 blocks of headroom near (x, y, z). */
function findGround(dimension, x, y, z) {
  const bx = Math.floor(x), bz = Math.floor(z), by = Math.floor(y);
  for (let dy = 6; dy >= -10; dy--) {
    const yy = by + dy;
    const blocks = safe(() => [
      dimension.getBlock({ x: bx, y: yy - 1, z: bz }),
      dimension.getBlock({ x: bx, y: yy, z: bz }),
      dimension.getBlock({ x: bx, y: yy + 1, z: bz }),
      dimension.getBlock({ x: bx, y: yy + 2, z: bz }),
    ]);
    if (!blocks || blocks.some((b) => !b)) continue; // unloaded / out of world
    const [below, feet, mid, head] = blocks;
    if (standable(below) && passable(feet) && passable(mid) && passable(head)) {
      return { x: bx + 0.5, y: yy, z: bz + 0.5 };
    }
  }
  return undefined;
}

/**
 * Teleport the entity to a ground spot `distance` blocks from the player,
 * at an angle relative to where the player is looking (180 = behind them).
 */
function relocate(sonic, player, distance, angleDeg, spreadDeg = 50) {
  const f = facing(player);
  const base = Math.atan2(f.z, f.x);
  for (let attempt = 0; attempt < 8; attempt++) {
    const a = base + ((angleDeg + rand(-spreadDeg, spreadDeg)) * Math.PI) / 180;
    const d = distance * rand(0.85, 1.15);
    const p = player.location;
    const spot = findGround(player.dimension, p.x + Math.cos(a) * d, p.y, p.z + Math.sin(a) * d);
    if (!spot) continue;
    const ok = safe(() => {
      sonic.teleport(spot, { dimension: player.dimension, facingLocation: player.getHeadLocation() });
      return true;
    });
    if (ok) return true;
  }
  return false;
}

function playersNear(location, dimension, radius) {
  return safe(() => dimension.getPlayers({ location, maxDistance: radius })) ?? [];
}

function nearestPlayer(sonic, radius) {
  const list = safe(() => sonic.dimension.getPlayers({ location: sonic.location, maxDistance: radius, closest: 1 }));
  return list && list.length ? list[0] : undefined;
}

// ---------------------------------------------------------------- stalking
function stalkTick(sonic, player, b) {
  const t = now();
  const d = dist(sonic.location, player.location);

  if (b.started < 0) {
    b.started = t;
    b.nextMove = t + randInt(60, 120);
    sound(player, "ambient.cave", 0.6, 1);
    actionBar(player, "§8§o...something is watching you");
  }

  // Lost the victim? Follow at a distance, out of sight.
  if (d > 44 && !isWatching(player, sonic, 0.7)) {
    relocate(sonic, player, 30, 180, 60);
    return;
  }

  if (isWatching(player, sonic) && d < 48) {
    if (!b.noticed) {
      b.noticed = true;
      sound(player, "mob.endermen.stare", 0.5, 0.8);
    }
    b.watchTicks += TICK_RATE;
    if (b.watchTicks >= 40) {
      // Glitch out and reappear closer, behind the player.
      glitchBurst(sonic);
      sound(player, "mob.endermen.portal", 0.5, 1);
      effect(player, "darkness", 50);
      relocate(sonic, player, Math.max(6, Math.min(24, d * 0.6)), 180, 70);
      b.moves++;
      b.watchTicks = 0;
      b.noticed = false;
      b.nextMove = t + randInt(80, 140);
    }
  } else {
    b.watchTicks = Math.max(0, b.watchTicks - TICK_RATE);
    b.noticed = false;
    if (t >= b.nextMove) {
      relocate(sonic, player, Math.max(5, Math.min(28, d * 0.7)), 180, 60);
      if (Math.random() < 0.4) sound(player, "ambient.cave", rand(0.5, 0.8), 0.7, sonic.location);
      b.moves++;
      b.nextMove = t + randInt(80, 160);
    }
  }

  const tooLong = t - b.started > 20 * 75;
  if (b.moves >= 5 || d <= 5 || tooLong) startChase(sonic, player);
}

function startChase(sonic, player) {
  const b = brainOf(sonic);
  b.chaseStart = now();
  b.nextBlink = now() + randInt(160, 260);
  b.nextTaunt = now() + randInt(100, 200);

  // Jump scare: appear right in front of the player.
  relocate(sonic, player, 2.2, 0, 12);
  glitchBurst(sonic);
  title(player, "§4FOUND YOU", "§7run.");
  sound(player, "mob.endermen.scream", 0.55, 1);
  sound(player, "mob.witch.ambient", 0.5, 1);
  effect(player, "darkness", 80);
  effect(player, "slowness", 30, 1);
  redFlash(player);
  safe(() => sonic.triggerEvent("sonicexe:start_chase"));
}

// ---------------------------------------------------------------- chasing
function chaseTick(sonic, player, b, rage) {
  const t = now();
  const d = dist(sonic.location, player.location);

  // Darkness pulses and a heartbeat for everyone close by.
  if (t >= b.nextPulse) {
    b.nextPulse = t + 40;
    for (const p of playersNear(sonic.location, sonic.dimension, 24)) effect(p, "darkness", 70);
  }
  if (t >= b.nextBeat && d < 28) {
    b.nextBeat = t + (d < 10 ? 14 : 24);
    sound(player, "mob.warden.heartbeat", d < 10 ? 1.3 : 0.9, 1);
  }

  // Can't outrun him: if you get far away he simply appears behind you.
  if (d > 40) {
    relocate(sonic, player, 14, 180, 40);
    actionBar(player, "§4YOU CAN'T RUN");
    return;
  }

  if (t >= b.nextBlink && d > 7) {
    b.nextBlink = t + (rage ? randInt(100, 180) : randInt(160, 280));
    glitchBurst(sonic);
    if (relocate(sonic, player, 2.6, 180, 25)) {
      glitchBurst(sonic);
      sound(player, "mob.endermen.portal", 0.6, 1);
      sound(player, "mob.witch.ambient", 0.45, 1);
      actionBar(player, "§4BEHIND YOU");
      redFlash(player);
    }
  }

  if (t >= b.nextTaunt) {
    b.nextTaunt = t + randInt(180, 320);
    actionBar(player, pick(TAUNTS));
  }
}

// ---------------------------------------------------------------- fog
function updateFog(chasers) {
  const wanted = new Set();
  for (const sonic of chasers) {
    for (const p of playersNear(sonic.location, sonic.dimension, 48)) wanted.add(p.id);
  }
  for (const p of world.getAllPlayers()) {
    const has = foggedPlayers.has(p.id);
    if (wanted.has(p.id) && !has) {
      cmd(p, `fog @s push ${FOG_ID} ${FOG_SLOT}`);
      foggedPlayers.add(p.id);
    } else if (!wanted.has(p.id) && has) {
      cmd(p, `fog @s remove ${FOG_SLOT}`);
      foggedPlayers.delete(p.id);
    }
  }
}

// ---------------------------------------------------------------- main loop
function allSonics() {
  const out = [];
  for (const dimId of ["overworld", "nether", "the_end"]) {
    const dim = safe(() => world.getDimension(dimId));
    if (!dim) continue;
    const list = safe(() => dim.getEntities({ type: ID }));
    if (list) out.push(...list);
  }
  return out;
}

system.runInterval(() => {
  const sonics = allSonics();
  const chasers = [];
  for (const sonic of sonics) {
    if (!isValid(sonic)) continue;
    const state = stateOf(sonic);
    const b = brainOf(sonic);
    const player = nearestPlayer(sonic, 80);
    if (state !== "stalk") chasers.push(sonic);
    if (!player) continue;
    try {
      if (state === "stalk") stalkTick(sonic, player, b);
      else chaseTick(sonic, player, b, state === "rage");
    } catch (e) {
      console.warn(`[Sonic.exe] tick error: ${e}`);
    }
  }
  updateFog(chasers);
}, TICK_RATE);

// Forget brains of entities that no longer exist.
system.runInterval(() => {
  for (const id of brains.keys()) {
    const e = safe(() => world.getEntity(id));
    if (!isValid(e)) brains.delete(id);
  }
}, 400);

// ---------------------------------------------------------------- events
world.afterEvents.entityHurt.subscribe(
  (ev) => {
    const sonic = ev.hurtEntity;
    if (!isValid(sonic)) return;
    const attacker = ev.damageSource?.damagingEntity;
    const player = attacker?.typeId === "minecraft:player" ? attacker : nearestPlayer(sonic, 32);
    const state = stateOf(sonic);

    if (state === "stalk") {
      if (player) startChase(sonic, player);
      else safe(() => sonic.triggerEvent("sonicexe:start_chase"));
      return;
    }

    const hp = safe(() => sonic.getComponent("minecraft:health"));
    if (hp && state === "chase" && hp.currentValue <= hp.effectiveMax * 0.5) {
      safe(() => sonic.triggerEvent("sonicexe:enrage"));
      glitchBurst(sonic);
      for (const p of playersNear(sonic.location, sonic.dimension, 40)) {
        title(p, "§4I AM GOD", "§8you shouldn't have done that");
        sound(p, "ambient.weather.thunder", 0.7, 1);
        sound(p, "mob.wither.spawn", 0.6, 0.6);
        redFlash(p);
        effect(p, "darkness", 100);
      }
      return;
    }

    // Sometimes he dodges away and reappears behind whoever hit him.
    if (player && Math.random() < 0.22) {
      system.runTimeout(() => {
        if (!isValid(sonic) || !isValid(player)) return;
        glitchBurst(sonic);
        if (relocate(sonic, player, 2.6, 180, 25)) {
          sound(player, "mob.endermen.portal", 0.6, 1);
          actionBar(player, "§4TOO SLOW");
        }
      }, 4);
    }
  },
  { entityTypes: [ID] }
);

world.afterEvents.entityDie.subscribe(
  (ev) => {
    const sonic = ev.deadEntity;
    brains.delete(sonic.id);
    const loc = safe(() => sonic.location);
    const dim = safe(() => sonic.dimension);
    if (!loc || !dim) return;
    safe(() => dim.spawnParticle("sonicexe:glitch_burst", loc));
    for (const p of playersNear(loc, dim, 48)) {
      title(p, "§8...", "§4you win. for now.");
      sound(p, "mob.witch.ambient", 0.4, 1);
      sound(p, "ambient.weather.thunder", 0.5, 0.8);
    }
  },
  { entityTypes: [ID] }
);

world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  if (!isValid(e) || e.typeId !== ID) return;
  brainOf(e);
});

// Clear any chase fog left over from a previous session.
world.afterEvents.playerSpawn.subscribe((ev) => {
  if (!ev.initialSpawn) return;
  cmd(ev.player, `fog @s remove ${FOG_SLOT}`);
  foggedPlayers.delete(ev.player.id);
});

// ---------------------------------------------------------------- cursed cartridge
function consumeHeldItem(player) {
  const ok = safe(() => {
    const eq = player.getComponent("minecraft:equippable");
    const held = eq.getEquipment("Mainhand");
    if (!held || held.typeId !== CARTRIDGE) return false;
    if (held.amount > 1) {
      held.amount -= 1;
      eq.setEquipment("Mainhand", held);
    } else {
      eq.setEquipment("Mainhand", undefined);
    }
    return true;
  });
  if (!ok) cmd(player, `clear @s ${CARTRIDGE} 0 1`);
}

world.afterEvents.itemUse.subscribe((ev) => {
  const player = ev.source;
  if (!ev.itemStack || ev.itemStack.typeId !== CARTRIDGE || player?.typeId !== "minecraft:player") return;
  const t = now();
  if ((cartridgeCooldown.get(player.id) ?? 0) > t) {
    actionBar(player, "§8It isn't ready yet...");
    return;
  }
  cartridgeCooldown.set(player.id, t + 100);

  const dim = player.dimension;
  const f = facing(player);
  const behind = findGround(dim, player.location.x - f.x * 14, player.location.y, player.location.z - f.z * 14);
  const spot = behind ?? player.location;
  const sonic = safe(() => dim.spawnEntity(ID, spot));
  if (!sonic) {
    actionBar(player, "§8Nothing answers.");
    return;
  }
  consumeHeldItem(player);
  safe(() => dim.spawnEntity("minecraft:lightning_bolt", spot));
  safe(() => sonic.teleport(spot, { facingLocation: player.getHeadLocation() }));
  const b = brainOf(sonic);
  b.started = t;
  b.nextMove = t + 100;
  title(player, "§4HELLO.", "§7Do you want to play with me?");
  sound(player, "mob.witch.ambient", 0.5, 1);
  effect(player, "darkness", 100);
  redFlash(player);
});

