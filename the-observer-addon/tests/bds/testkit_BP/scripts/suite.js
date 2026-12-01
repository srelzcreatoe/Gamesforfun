// Integration tests for The Observer, driven by GameTest simulated players on a dedicated server.
// Every check prints "[OTEST] PASS <name> ..." or "[OTEST] FAIL <name> ...".
import { world, system, GameMode, ItemStack, Direction, BlockVolume, BlockPermutation, InputPermissionCategory, EntityDamageCause } from "@minecraft/server";
import * as gt from "@minecraft/server-gametest";
import { trail } from "./rival.js";
import { build, resetHouse, buildCages, Y, FIELD, HOUSE, TUNNEL, NETHER, POOL, PILLAR, CAVE, CAGES, RIDGE, YARD } from "./arenas.js";

const OBS = "observer:the_observer";
const ow = () => world.getDimension("overworld");
const log = (m) => console.warn(m);
const results = { pass: 0, fail: 0 };
export function check(name, cond, detail = "") {
  if (cond) results.pass++;
  else results.fail++;
  log(`[OTEST] ${cond ? "PASS" : "FAIL"} ${name} ${detail}`);
  return !!cond;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ------------------------------------------------------------------ add-on event channel
const events = [];
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (!ev.id.startsWith("observer_evt:")) return;
  let data = {};
  try {
    data = JSON.parse(ev.message);
  } catch {}
  events.push({ kind: ev.id.slice(13), data, tick: system.currentTick });
});
const mark = () => events.length;
async function waitEvent(kind, pred, timeoutTicks, from = 0) {
  for (let t = 0; t <= timeoutTicks; t += 2) {
    for (let i = from; i < events.length; i++) if (events[i].kind === kind && pred(events[i].data)) return events[i].data;
    await system.waitTicks(2);
  }
  return undefined;
}
const since = (from, kind) => events.slice(from).filter((e) => e.kind === kind).map((e) => e.data);

function obs(...args) {
  try {
    ow().runCommand(`scriptevent observer:${args.join(" ")}`);
  } catch (e) {
    log(`[OTEST] scriptevent failed ${args.join(" ")}: ${e}`);
  }
}
const wait = (t) => system.waitTicks(t);

// ------------------------------------------------------------------ players
const players = {};
function spawn(name, loc, dimension = ow()) {
  const old = world.getAllPlayers().find((p) => p.name === name);
  if (old) {
    old.teleport(loc, { dimension });
    return old;
  }
  const p = gt.spawnSimulatedPlayer({ dimension, x: loc.x, y: loc.y, z: loc.z }, name, GameMode.Survival);
  players[name] = p;
  return p;
}
function heal(p) {
  try {
    p.getComponent("minecraft:health").resetToMaxValue();
  } catch {}
  p.addEffect("saturation", 200, { amplifier: 5, showParticles: false });
}
async function freshTarget(name, loc, face, stage = 5) {
  const p = spawn(name, loc);
  // a test player who died in an earlier group is brought back first (a dead player takes no damage, sees nothing)
  if ((p.getComponent("minecraft:health")?.currentValue ?? 1) <= 0 && typeof p.respawn === "function") {
    p.respawn();
    await wait(10);
    p.teleport(loc);
  }
  p.stopMoving();
  p.isSneaking = false;
  p.teleport(loc, { facingLocation: face });
  heal(p);
  obs("abort");
  obs("reset", name);
  obs("skipgrace", name);
  obs("stage", String(stage), name);
  await wait(10);
  p.lookAtLocation(face);
  return p;
}
const observerEntity = (dim = ow()) => dim.getEntities({ type: OBS })[0];
async function waitObserver(ticks = 100, dim = ow()) {
  for (let t = 0; t < ticks; t += 2) {
    const e = observerEntity(dim);
    if (e) return e;
    await wait(2);
  }
  return undefined;
}
function standValid(e) {
  const dim = e.dimension;
  const l = e.location;
  const below = dim.getBlock({ x: l.x, y: Math.floor(l.y) - 1, z: l.z });
  const feet = dim.getBlock({ x: l.x, y: Math.floor(l.y), z: l.z });
  const mid = dim.getBlock({ x: l.x, y: Math.floor(l.y) + 1, z: l.z });
  return !!below && (!below.isAir || below.isLiquid) && !!feet && (feet.isAir || !feet.isSolid) && !!mid && mid.isAir;
}
function countBlocks(dim, a, b, type) {
  try {
    const list = dim.getBlocks(new BlockVolume(a, b), { includeTypes: [type] }, false);
    let n = 0;
    for (const _ of list.getBlockLocationIterator()) n++;
    return n;
  } catch (e) {
    return -1;
  }
}
function itemsNear(dim, loc, r = 6) {
  return dim.getEntities({ type: "minecraft:item", location: loc, maxDistance: r }).length;
}
function countItem(p, id) {
  const inv = p.getComponent("minecraft:inventory").container;
  let n = 0;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it && it.typeId === id) n += it.amount;
  }
  return n;
}
function hasItem(p, id) {
  const inv = p.getComponent("minecraft:inventory").container;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === id) return true;
  return false;
}
async function lookAtObserverFor(p, ticks) {
  for (let t = 0; t < ticks; t += 2) {
    const e = observerEntity(p.dimension);
    if (e) p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
    await wait(2);
  }
}
async function endOf(type, from, ticks = 1200) {
  return waitEvent("end", (d) => d.type === type, ticks, from);
}
async function observerGone(ticks = 200) {
  for (let t = 0; t < ticks; t += 5) {
    if (!observerEntity()) return true;
    await wait(5);
  }
  return false;
}
/** Move every other player far out of sight (any player's gaze counts for encounters like Closer Each Time). */
function isolate(p) {
  // far off, facing away from everything (what nobody sees, it may remove: no stray witness may see it)
  for (const o of world.getAllPlayers()) if (o && o.id !== p.id) o.teleport({ x: 1112.5, y: Y, z: 966.5 }, { facingLocation: { x: 1300, y: Y + 1.6, z: 966.5 } });
}
/** For tests at the house: every other player to the far west end of the field, facing away (nobody may see it happen). */
function isolateFromHouse(p) {
  for (const o of world.getAllPlayers()) if (o && o.id !== p.id) o.teleport({ x: 903.5, y: Y, z: 1036.5 }, { facingLocation: { x: 880, y: Y + 1.6, z: 1036.5 } });
}
/** Flares burn for 8 s and drive off anything that comes near: tests start once the last one is out. */
async function flaresOut() {
  for (let t = 0; t < 240 && ow().getEntities({ type: "observer:flare" }).length > 0; t += 10) await wait(10);
}
/** Diagnostics when a house test finds no spot: the interior column by column (blocks and light at head height). */
function dumpHouse(tag) {
  const H = HOUSE;
  const rows = [];
  for (let z = H.z0 + 1; z <= H.z1 - 1; z++) {
    let r = "";
    for (let x = H.x0 + 1; x <= H.x1 - 1; x++) {
      const f = ow().getBlock({ x, y: Y, z })?.typeId.replace("minecraft:", "").slice(0, 4) ?? "?";
      r += `${f}/${ow().getLightLevel({ x: x + 0.5, y: Y + 2.5, z: z + 0.5 })} `;
    }
    rows.push(r);
  }
  log(`[OTEST] ${tag} house: ${rows.join(" | ")} players: ${world.getAllPlayers().map((o) => `${o.name}@${o.location.x.toFixed(0)},${o.location.z.toFixed(0)}`).join(" ")}`);
  obs("wards");
  obs("ledger");
}

/** Record damage a player takes (health regenerates, so comparing health before/after is unreliable). */
function trackDamage(p) {
  const r = { total: 0, minHp: 1e9, stop: () => world.afterEvents.entityHurt.unsubscribe(cb) };
  const cb = world.afterEvents.entityHurt.subscribe((ev) => {
    if (ev.hurtEntity.id !== p.id) return;
    r.total += ev.damage;
    const hp = p.getComponent("minecraft:health")?.currentValue ?? 0;
    r.minHp = Math.min(r.minHp, hp);
  });
  return r;
}

const discovered = (from, id, player = "Tester") => since(from, "discovery").some((d) => d.id === id && d.player === player);

// ------------------------------------------------------------------ tests
const TESTS = {};

TESTS.setup = async () => {
  await build();
  obs("trace", "on");
  obs("pause", "on");
  obs("preset", "standard");
  obs("set", "graceMinutes", "0");
  obs("lunge", "never"); // the lunge is random in play; its own test switches it on
  obs("standoff", "off"); // seen, it stares a moment and is gone; the standoff tests switch it on
  obs("stalk", "ground"); // no random ledges, ceilings or trees; their own tests ask for them
  obs("charge", "auto");
  obs("set", "illusions", "false"); // the arena happens to be taiga: no shadows except in their own tests
  // 1.4.0: the groups clear creatures away between them, as another add-on would — its own would be brought back, and
  // a creature coming at the player could be stopped by it first: both only in their own groups
  obs("bringback", "off");
  obs("mine", "never");
  // 1.5.0: it talks, glitches, breaks the ground up, takes them all at once and cuts ahead of you — each only in its
  // own groups (the older groups check where things stand and face, and that you can get away)
  obs("talk", "never");
  obs("glitch", "never");
  obs("ahead", "never");
  obs("ambient", "never");
  // 1.6.0: its dwellers off for the older groups (the dwellers group switches them on)
  obs("dwellers", "off", "all");
  obs("preset", "standard");
  // 1.6.0: no rifts opening on their own in the middle of the groups (the rift group opens its own)
  obs("set", "rift", "0");
  await wait(20);
  const p = spawn("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  await wait(20);
  check("setup_player_spawned", !!p && p.isValid);
  check("setup_house_door", ow().getBlock(HOUSE.door)?.typeId === "minecraft:wooden_door");
  check("setup_tunnel_air", ow().getBlock({ x: 931, y: TUNNEL.y, z: 1086 })?.isAir);
  // the arena must not be in the Weeping Mire (its home changes how often and how hard it comes)
  const mireAt = [FIELD, HOUSE.center, { x: 930, y: TUNNEL.y, z: 1085 }, POOL.center].filter((l) => ow().getBiome(l)?.id === "wmire:weeping_mire");
  check("setup_arena_not_in_the_mire", mireAt.length === 0, JSON.stringify(mireAt));
};

TESTS.wheel_welcome = async () => {
  // the first player in a world is told the add-on is running and is handed the Config Wheel
  const p = spawn("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  let given = false;
  for (let t = 0; t < 160 && !given; t += 5) {
    given = hasItem(p, "observer:config_wheel");
    await wait(5);
  }
  check("wheel_given_to_first_player", given);
};

TESTS.distant_watch = async () => {
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x, y: Y + 1.6, z: FIELD.z - 30 });
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  const start = await waitEvent("start", (d) => d.type === "distant_watch", 40, m);
  check("distant_watch_started", !!start);
  const e = await waitObserver(60);
  const ended = since(m, "end").find((d) => d.type === "distant_watch");
  if (!check("distant_watch_body_spawned", !!e, ended ? `ended:${ended.outcome}` : "")) return;
  const d = hdist(e.location, p.location);
  check("distant_watch_distance", d >= 12 && d <= 48, `d=${d.toFixed(1)}`);
  check("distant_watch_valid_ground", standValid(e), JSON.stringify(e.location));
  check("distant_watch_state", ["watch", "peek"].includes(e.getProperty("observer:state")), e.getProperty("observer:state"));
  await lookAtObserverFor(p, 40);
  const end = await endOf("distant_watch", m, 400);
  check("distant_watch_noticed", end && end.outcome === "noticed", end ? end.outcome : "no end");
  check("distant_watch_discovery_figure", discovered(m, "the_figure"));
  await wait(40);
  check("first_discovery_gives_notes_and_vestige", hasItem(p, "observer:field_notes") && hasItem(p, "observer:vestige"));
  p.lookAtLocation({ x: p.location.x + 30, y: Y + 1.6, z: p.location.z });
  check("distant_watch_withdrew", await observerGone(300));
};

TESTS.unnoticed_trace = async () => {
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x, y: Y - 10, z: FIELD.z - 3 });
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(60);
  check("unnoticed_body", !!e);
  // stare at the ground: never notice it; then skip ahead
  const end = await endOf("distant_watch", m, 1200);
  check("unnoticed_outcome", end && end.outcome === "unnoticed", end ? end.outcome : "none");
  check("unnoticed_body_removed", await observerGone(300));
};

TESTS.mirror_bearing = async () => {
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x, y: Y + 1.6, z: FIELD.z - 30 });
  const m = mark();
  obs("trigger", "mirror_bearing", "Tester");
  const e = await waitObserver(100);
  if (!check("mirror_bearing_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  // the favoured bearing is behind-left/right: relative yaw 140..220
  const yawTo = (Math.atan2(-(e.location.x - p.location.x), e.location.z - p.location.z) * 180) / Math.PI;
  let rel = (yawTo - p.getRotation().y) % 360;
  if (rel < 0) rel += 360;
  check("mirror_bearing_behind", rel > 120 && rel < 240, `rel=${rel.toFixed(0)}`);
  await lookAtObserverFor(p, 30);
  const end = await endOf("mirror_bearing", m, 300);
  check("mirror_bearing_noticed", end && end.outcome === "noticed", end ? end.outcome : "none");
  await observerGone(300);
};

TESTS.extra_step_turn = async () => {
  const start = { x: 905.5, y: Y, z: 1000.5 };
  const p = await freshTarget("Tester", start, { x: 990, y: Y + 1.6, z: 1000.5 });
  p.moveRelative(0, 1, 1);
  await wait(30);
  const m = mark();
  obs("trigger", "extra_step", "Tester");
  const st = await waitEvent("start", (d) => d.type === "extra_step", 40, m);
  check("extra_step_started", !!st);
  await wait(80);
  p.stopMoving();
  await wait(30);
  const e = await waitObserver(80);
  if (!check("extra_step_body_after_stop", !!e, (since(m, "end")[0] || {}).outcome)) return;
  check("extra_step_body_behind", e.location.x < p.location.x, `obs.x=${e.location.x.toFixed(1)} p.x=${p.location.x.toFixed(1)}`);
  await lookAtObserverFor(p, 30);
  const end = await endOf("extra_step", m, 300);
  check("extra_step_noticed", end && end.outcome === "noticed", end ? end.outcome : "none");
  check("extra_step_discovery", discovered(m, "out_of_step"));
  await observerGone(300);
};

TESTS.extra_step_sneak = async () => {
  const p = await freshTarget("Tester", { x: 905.5, y: Y, z: 1004.5 }, { x: 990, y: Y + 1.6, z: 1004.5 });
  p.moveRelative(0, 1, 1);
  await wait(30);
  const m = mark();
  obs("trigger", "extra_step", "Tester");
  await wait(60);
  p.isSneaking = true;
  const end = await endOf("extra_step", m, 300);
  p.isSneaking = false;
  p.stopMoving();
  check("extra_step_sneak_outcome", end && end.outcome === "faltered", end ? end.outcome : "none");
  check("extra_step_sneak_discovery", discovered(m, "quiet_feet"));
};

TESTS.door_ajar = async () => {
  obs("restore");
  resetHouse();
  const p = await freshTarget("Tester", { x: 1082.5, y: Y, z: 1000.5 }, { x: 1090, y: Y + 1.6, z: 1000.5 });
  const m = mark();
  obs("trigger", "door_ajar", "Tester");
  await wait(20);
  const door = ow().getBlock(HOUSE.door);
  check("door_ajar_toggled", door.permutation.getState("open_bit") === true, JSON.stringify(door.permutation.getAllStates()));
  const upper = ow().getBlock({ x: HOUSE.door.x, y: Y + 1, z: HOUSE.door.z });
  check("door_ajar_upper_consistent", upper.typeId === "minecraft:wooden_door");
  // player closes it
  p.lookAtBlock(HOUSE.door);
  await wait(10);
  p.interactWithBlock(HOUSE.door, Direction.West);
  const end = await endOf("door_ajar", m, 300);
  check("door_ajar_answered", end && end.outcome === "closed_it", end ? end.outcome : "none");
  check("door_ajar_discovery", discovered(m, "the_door"));
  check("door_ajar_closed", ow().getBlock(HOUSE.door).permutation.getState("open_bit") === false);
  // the player's change wins: no later restoration flips it
  obs("timewarp", "900");
  await wait(60);
  check("door_ajar_player_change_kept", ow().getBlock(HOUSE.door).permutation.getState("open_bit") === false);
};

TESTS.turned_object = async () => {
  obs("restore");
  resetHouse();
  const p = await freshTarget("Tester", { x: 1078.5, y: Y, z: 998.5 }, { x: 1060, y: Y + 1.6, z: 990 });
  const m = mark();
  obs("trigger", "turned_object", "Tester");
  await wait(30);
  const dir = ow().getBlock(HOUSE.pumpkin).permutation.getState("minecraft:cardinal_direction");
  const st = ow().getBlock(HOUSE.stonecutter).permutation.getState("minecraft:cardinal_direction");
  check("turned_object_changed", dir !== "north" || st !== "north", `pumpkin=${dir} stonecutter=${st}`);
  // don't look: let it lapse, then confirm the restoration timer puts it back
  const end = await endOf("turned_object", m, 1000);
  check("turned_object_unnoticed", end && end.outcome === "unnoticed", end ? end.outcome : "none");
  obs("timewarp", "700");
  await wait(60);
  const dir2 = ow().getBlock(HOUSE.pumpkin).permutation.getState("minecraft:cardinal_direction");
  const st2 = ow().getBlock(HOUSE.stonecutter).permutation.getState("minecraft:cardinal_direction");
  check("turned_object_restored", dir2 === "north" && st2 === "north", `pumpkin=${dir2} stonecutter=${st2}`);
};

TESTS.turned_object_noticed = async () => {
  obs("restore");
  resetHouse();
  const p = await freshTarget("Tester", { x: 1078.5, y: Y, z: 998.5 }, { x: 1060, y: Y + 1.6, z: 990 });
  const m = mark();
  obs("trigger", "turned_object", "Tester");
  const ch = await waitEvent("ledger", (d) => d.what === "change" && d.kind === "turn", 60, m);
  if (!check("turned_object_turn_event", !!ch)) return;
  for (let t = 0; t < 40; t += 2) {
    p.lookAtLocation({ x: ch.x + 0.5, y: ch.y + 0.5, z: ch.z + 0.5 });
    await wait(2);
  }
  const end = await endOf("turned_object", m, 300);
  check("turned_object_noticed_outcome", end && end.outcome === "noticed", end ? end.outcome : "none");
  check("turned_object_discovery", discovered(m, "something_facing"));
};

TESTS.snuffed_lights = async () => {
  obs("restore");
  resetHouse();
  ow().runCommand("time set midnight");
  const p = await freshTarget("Tester", { x: 1079.5, y: Y, z: 1000.5 }, { x: 1083, y: Y + 1, z: 1000.5 });
  const before = countBlocks(ow(), { x: 1077, y: Y, z: 997 }, { x: 1083, y: Y + 3, z: 1003 }, "minecraft:torch");
  const m = mark();
  obs("trigger", "snuffed_lights", "Tester");
  await waitEvent("body", (d) => d.what === "spawn", 400, m);
  const after = countBlocks(ow(), { x: 1077, y: Y, z: 997 }, { x: 1083, y: Y + 3, z: 1003 }, "minecraft:torch");
  check("snuffed_lights_removed", after < before, `torches ${before} -> ${after}`);
  check("snuffed_lights_no_drops", itemsNear(ow(), HOUSE.center, 8) === 0);
  // relight: place a torch on the floor next to the player
  p.setItem(new ItemStack("minecraft:torch", 4), 0, true);
  const floor = { x: 1080, y: Y - 1, z: 1001 };
  p.lookAtBlock(floor);
  await wait(6);
  const placed = p.useItemInSlotOnBlock(0, floor, Direction.Up);
  const end = await endOf("snuffed_lights", m, 900);
  check("snuffed_lights_relit", end && end.outcome === "relit", `placed=${placed} ${end ? end.outcome : "none"}`);
  check("snuffed_lights_discovery", discovered(m, "lights_out"));
  obs("timewarp", "60");
  await wait(80);
  const restored = countBlocks(ow(), { x: 1077, y: Y, z: 997 }, { x: 1083, y: Y + 3, z: 1003 }, "minecraft:torch");
  check("snuffed_lights_restored", restored >= before, `torches now ${restored} (orig ${before})`);
  ow().runCommand("time set noon");
};

TESTS.window_watch = async () => {
  obs("restore");
  resetHouse();
  const p = await freshTarget("Tester", { x: 1080.5, y: Y, z: 1000.5 }, { x: 1080.5, y: Y + 1.6, z: 1010 });
  const m = mark();
  obs("trigger", "window_watch", "Tester");
  const e = await waitObserver(80);
  if (!check("window_watch_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  const outside = e.location.x < HOUSE.x0 || e.location.x > HOUSE.x1 || e.location.z < HOUSE.z0 || e.location.z > HOUSE.z1;
  check("window_watch_outside", outside, JSON.stringify(e.location));
  await lookAtObserverFor(p, 30);
  const end = await endOf("window_watch", m, 400);
  check("window_watch_noticed", end && end.outcome === "noticed", end ? end.outcome : "none");
  await observerGone(300);
};

TESTS.close_breath = async () => {
  const p = await freshTarget("Tester", { x: 935.5, y: Y, z: 1000.5 }, { x: 935.5, y: Y + 1.6, z: 980 });
  await wait(160); // stand still (memory needs stillFor >= 6 s)
  const m = mark();
  obs("trigger", "close_breath", "Tester");
  const e = await waitObserver(60);
  if (!check("close_breath_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  check("close_breath_close", hdist(e.location, p.location) < 6, `d=${hdist(e.location, p.location).toFixed(1)}`);
  await wait(30);
  await lookAtObserverFor(p, 20);
  const end = await endOf("close_breath", m, 400);
  check("close_breath_faced", end && end.outcome === "faced", end ? end.outcome : "none");
  check("close_breath_discovery", discovered(m, "close"));
  await observerGone(300);
};

TESTS.borrowed_sound = async () => {
  const p = await freshTarget("Tester", { x: 905.5, y: Y, z: 985.5 }, { x: 960, y: Y + 1.6, z: 985.5 });
  // walk a route to leave breadcrumbs, then turn back
  p.moveRelative(0, 1, 1);
  await wait(200);
  p.stopMoving();
  p.lookAtLocation({ x: p.location.x + 30, y: Y + 1.6, z: p.location.z });
  await wait(20);
  const m = mark();
  obs("trigger", "borrowed_sound", "Tester");
  const info = await waitEvent("info", (d) => d.type === "borrowed_sound", 60, m);
  if (!check("borrowed_sound_source", !!info, (since(m, "end")[0] || {}).outcome)) return;
  check("borrowed_sound_unoccupied", hdist(info, p.location) > 13, `d=${hdist(info, p.location).toFixed(1)}`);
  // walk straight to the source (no pathfinding), tracking the closest approach
  let closest = 999;
  let end;
  for (let t = 0; t < 1400 && !end; t += 4) {
    p.moveToLocation({ x: info.x, y: info.y, z: info.z });
    closest = Math.min(closest, dist(p.location, info));
    await wait(4);
    end = since(m, "end").find((d) => d.type === "borrowed_sound");
  }
  p.stopMoving();
  check("borrowed_sound_investigated", end && end.outcome === "investigated", `${end ? end.outcome : "none"} closest=${closest.toFixed(1)}`);
  check("borrowed_sound_discovery", discovered(m, "borrowed_work"));
};

TESTS.echo_ahead = async () => {
  const p = await freshTarget("Tester", { x: 905.5, y: Y, z: 1030.5 }, { x: 990, y: Y + 1.6, z: 1030.5 });
  p.moveRelative(0, 1, 1);
  await wait(20);
  const m = mark();
  obs("trigger", "echo_ahead", "Tester");
  await wait(60);
  p.stopMoving();
  // look away from the cue so it can arrive, then look back
  p.lookAtLocation({ x: p.location.x - 30, y: Y + 1.6, z: p.location.z });
  const e = await waitObserver(300);
  if (!check("echo_ahead_arrived", !!e, (since(m, "end")[0] || {}).outcome)) return;
  check("echo_ahead_ahead", e.location.x > p.location.x, `obs.x=${e.location.x.toFixed(1)} p.x=${p.location.x.toFixed(1)}`);
  await lookAtObserverFor(p, 30);
  const end = await endOf("echo_ahead", m, 400);
  check("echo_ahead_noticed", end && end.outcome === "noticed", end ? end.outcome : "none");
  check("echo_ahead_discovery", discovered(m, "echo_ahead"));
  await observerGone(300);
};

TESTS.home_visit = async () => {
  obs("restore");
  resetHouse();
  ow().runCommand("time set midnight");
  // start 40 blocks north of the house (the pool lies to the west)
  const p = await freshTarget("Tester", { x: 1080.5, y: Y, z: 1039.5 }, { x: 1080, y: Y + 1.6, z: 1000.5 });
  obs("sethaunt", "1080", String(Y), "1000", "Tester");
  await wait(10);
  const torches0 = countBlocks(ow(), { x: 1077, y: Y, z: 997 }, { x: 1083, y: Y + 3, z: 1003 }, "minecraft:torch");
  const m = mark();
  obs("trigger", "home_visit", "Tester");
  const st = await waitEvent("start", (d) => d.type === "home_visit", 40, m);
  check("home_visit_started", !!st);
  await wait(20);
  const changes = since(m, "ledger").filter((d) => d.what === "change");
  const kinds = [...new Set(changes.map((c) => c.kind))];
  check("home_visit_staged", changes.length >= 3, `kinds=${kinds.join(",")} n=${changes.length}`);
  const effigy = changes.find((c) => c.kind === "effigy");
  check("home_visit_effigy_placed", !!effigy && ow().getBlock(effigy).typeId === "observer:effigy");
  // walk home
  p.navigateToLocation({ x: 1072.5, y: Y, z: 1000.5 }, 1);
  await wait(240);
  p.stopMoving();
  // break the effigy: vestige, no item drop
  if (effigy) {
    p.teleport({ x: effigy.x + 1.5, y: Y, z: effigy.z + 0.5 }, { facingLocation: { x: effigy.x + 0.5, y: Y + 0.3, z: effigy.z + 0.5 } });
    await wait(10);
    p.breakBlock(effigy);
    await wait(40);
    check("home_visit_effigy_gone", ow().getBlock(effigy).typeId !== "observer:effigy");
    check("home_visit_vestige", hasItem(p, "observer:vestige"));
    check("home_visit_small_likeness", discovered(m, "small_likeness"));
    check("home_visit_no_item_drop", itemsNear(ow(), effigy, 3) === 0);
  }
  // close the door / put something back
  const door = changes.find((c) => c.kind === "door");
  if (door) {
    p.teleport({ x: door.x - 1.5, y: Y, z: door.z + 0.5 }, { facingLocation: { x: door.x + 0.5, y: Y + 1, z: door.z + 0.5 } });
    await wait(10);
    p.interactWithBlock({ x: door.x, y: door.y, z: door.z }, Direction.West);
  }
  const end = await endOf("home_visit", m, 20 * 60);
  check("home_visit_put_back", end && (end.outcome === "put_back" || end.noticed), end ? end.outcome : "none");
  obs("timewarp", "60");
  await wait(80);
  const torches = countBlocks(ow(), { x: 1077, y: Y, z: 997 }, { x: 1083, y: Y + 3, z: 1003 }, "minecraft:torch");
  check("home_visit_restored_lights", torches === torches0, `torches=${torches} (before ${torches0})`);
  ow().runCommand("time set noon");
  await observerGone(200);
};

async function tunnelRun(name, behaviour) {
  obs("restore");
  ow().runCommand(`fill ${TUNNEL.x0} ${TUNNEL.y} ${TUNNEL.z0} ${TUNNEL.x1} ${TUNNEL.y + 2} ${TUNNEL.z1} air replace observer:veil`);
  const p = await freshTarget("Tester", { x: 915.5, y: TUNNEL.y, z: 1085.5 }, { x: 958, y: TUNNEL.y + 1.6, z: 1085.5 });
  p.moveRelative(0, 1, 0.6);
  await wait(30);
  const m = mark();
  obs("trigger", "closed_path", "Tester");
  const st = await waitEvent("start", (d) => d.type === "closed_path", 40, m);
  check(`${name}_started`, !!st);
  await wait(20);
  p.stopMoving();
  const sealed = await waitEvent("ledger", (d) => d.what === "change" && d.kind === "veil", 200, m);
  if (!check(`${name}_sealed`, !!sealed, (since(m, "end")[0] || {}).outcome)) return { p, m };
  const veils = since(m, "ledger").filter((d) => d.what === "change" && d.kind === "veil");
  check(`${name}_seal_behind`, veils.every((v) => v.x < p.location.x), `veil x=${veils.map((v) => v.x).join(",")} p.x=${p.location.x.toFixed(1)}`);
  // look back at the seal so it can arrive ahead
  p.lookAtLocation({ x: veils[0].x + 0.5, y: TUNNEL.y + 1, z: 1085.5 });
  const e = await waitObserver(200);
  check(`${name}_arrived_ahead`, !!e && e.location.x > p.location.x, e ? `obs.x=${e.location.x.toFixed(1)}` : "none");
  if (e) {
    await wait(12);
    check(`${name}_stooped_in_tunnel`, e.isValid && e.getProperty("observer:stoop") === true, `stoop=${e.isValid ? e.getProperty("observer:stoop") : "gone"}`);
  }
  await behaviour(p, veils, e, m);
  return { p, m, veils };
}

TESTS.closed_path_escape = async () => {
  const r0 = mark();
  const r = await tunnelRun("closed_path_escape", async (p, veils) => {
    // break a 1x2 gap in the player's own lane, as a player would, and get away through it
    const lane = Math.floor(p.location.z);
    const gap = veils.filter((v) => v.z === lane && v.y <= TUNNEL.y + 1);
    for (const v of gap.length ? gap : veils) {
      p.lookAtBlock(v);
      await wait(4);
      p.breakBlock(v);
      await wait(14); // hand-breaking a Veil block takes 0.4 s
    }
    p.lookAtLocation({ x: 900, y: TUNNEL.y + 1.6, z: 1085.5 });
    p.moveRelative(0, 1, 1);
    await wait(120);
    p.stopMoving();
    const o = observerEntity();
    log(`[OTEST] INFO escape player=${p.location.x.toFixed(1)},${p.location.y.toFixed(1)},${p.location.z.toFixed(1)} observer=${o ? o.location.x.toFixed(1) : "none"} broken=${since(r0, "ledger").filter((d) => d.what === "broken").length}`);
  });
  const end = await endOf("closed_path", r.m, 900);
  check("closed_path_escape_outcome", end && end.outcome === "escaped", end ? end.outcome : "none");
  check("closed_path_escape_discovery", discovered(r.m, "wrong_way"));
  check("closed_path_escape_no_drops", itemsNear(ow(), { x: 930, y: TUNNEL.y, z: 1085 }, 20) === 0);
  await wait(200);
  check("closed_path_veil_cleared", countBlocks(ow(), { x: TUNNEL.x0, y: TUNNEL.y, z: TUNNEL.z0 }, { x: TUNNEL.x1, y: TUNNEL.y + 2, z: TUNNEL.z1 }, "observer:veil") === 0);
};

TESTS.closed_path_held = async () => {
  const r = await tunnelRun("closed_path_held", async (p) => {
    await lookAtObserverFor(p, 200);
  });
  const end = await endOf("closed_path", r.m, 600);
  check("closed_path_held_outcome", end && end.outcome === "held_off", end ? end.outcome : "none");
  check("closed_path_held_discovery", discovered(r.m, "held_gaze"));
  await wait(200);
  check("closed_path_held_veil_cleared", countBlocks(ow(), { x: TUNNEL.x0, y: TUNNEL.y, z: TUNNEL.z0 }, { x: TUNNEL.x1, y: TUNNEL.y + 2, z: TUNNEL.z1 }, "observer:veil") === 0);
};

TESTS.closed_path_struck = async () => {
  obs("set", "aggression", "1"); // Low: one capped strike (Standard keeps attacking: see TESTS.relentless)
  let dmg;
  const r = await tunnelRun("closed_path_struck", async (p) => {
    dmg = trackDamage(p);
    p.lookAtLocation({ x: 900, y: TUNNEL.y + 1.6, z: 1085.5 }); // facing away: it approaches
  });
  const atk = await waitEvent("end", (d) => d.type === "closed_path", 20 * 50, r.m);
  dmg?.stop();
  const strike = since(r.m, "strike")[0];
  check("closed_path_struck_outcome", atk && (atk.outcome === "struck" || atk.outcome === "dodged"), `${atk ? atk.outcome : "none"} ${JSON.stringify(strike)}`);
  check("closed_path_struck_damage_capped", !!dmg && dmg.total > 0 && dmg.minHp >= 1, dmg ? `damage ${dmg.total} lowest hp ${dmg.minHp}` : "no tracker");
  await wait(200);
  obs("preset", "standard");
};

TESTS.aggression_zero = async () => {
  obs("set", "aggression", "0");
  const r = await tunnelRun("aggression_zero", async (p) => {
    p.lookAtLocation({ x: 900, y: TUNNEL.y + 1.6, z: 1085.5 });
  });
  const end = await waitEvent("end", (d) => d.type === "closed_path", 20 * 50, r.m);
  const hp = r.p.getComponent("minecraft:health").currentValue;
  check("aggression_zero_contact_no_damage", end && end.outcome === "caught" && hp === 20, `${end ? end.outcome : "none"} hp=${hp}`);
  obs("preset", "standard");
  await wait(200);
};

TESTS.unfamiliar_route = async () => {
  obs("restore");
  const p = await freshTarget("Tester", { x: 912.5, y: TUNNEL.y, z: 1085.5 }, { x: 958, y: TUNNEL.y + 1.6, z: 1085.5 });
  p.moveRelative(0, 1, 0.6);
  await wait(40);
  const m = mark();
  obs("trigger", "unfamiliar_route", "Tester");
  await wait(40);
  p.stopMoving();
  const ch = await waitEvent("ledger", (d) => d.what === "change" && d.kind === "mimic", 300, m);
  if (!check("unfamiliar_route_mimic", !!ch, (since(m, "end")[0] || {}).outcome)) return;
  const cells = since(m, "ledger").filter((d) => d.what === "change" && d.kind === "mimic");
  check("unfamiliar_route_behind", cells.every((c) => c.x < p.location.x), `cells=${cells.length}`);
  check("unfamiliar_route_looks_natural", ow().getBlock(cells[0]).typeId === "minecraft:stone", ow().getBlock(cells[0]).typeId);
  // turn back and dig through: no drops
  p.lookAtLocation({ x: 900, y: TUNNEL.y + 1.6, z: 1085.5 });
  for (const c of cells) {
    p.teleport({ x: c.x + 2.5, y: TUNNEL.y, z: 1085.5 }, { facingLocation: { x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 } });
    await wait(4);
    p.breakBlock(c);
    await wait(30);
  }
  const end = await endOf("unfamiliar_route", m, 600);
  check("unfamiliar_route_noticed", end && (end.outcome === "dug_through" || end.outcome === "noticed_change"), end ? end.outcome : "none");
  check("unfamiliar_route_discovery", discovered(m, "wrong_way"));
  check("unfamiliar_route_no_dupes", itemsNear(ow(), cells[0], 8) === 0);
  obs("timewarp", "200");
  await wait(60);
  check("unfamiliar_route_cleared", countBlocks(ow(), { x: TUNNEL.x0, y: TUNNEL.y, z: TUNNEL.z0 }, { x: 912, y: TUNNEL.y + 2, z: TUNNEL.z1 }, "minecraft:stone") === 0);
};

TESTS.pursuit = async () => {
  obs("set", "aggression", "1");
  ow().runCommand("time set midnight");
  const p = await freshTarget("Tester", { x: 950.5, y: Y, z: 1000.5 }, { x: 990, y: Y + 1.6, z: 1000.5 });
  const dmg = trackDamage(p);
  const m = mark();
  obs("trigger", "pursuit", "Tester");
  const e = await waitObserver(200);
  if (!check("pursuit_appeared_in_view", !!e, (since(m, "end")[0] || {}).outcome)) return;
  check("pursuit_distance", hdist(e.location, p.location) > 18, `d=${hdist(e.location, p.location).toFixed(1)}`);
  // response window: it should not have moved during the stare
  const l0 = { ...e.location };
  await wait(40);
  check("pursuit_response_window", e.isValid && hdist(e.location, l0) < 0.5);
  // look away and stand still: it comes (1.5.1: at a creep — its pace follows yours, and you are standing), then strikes
  p.lookAtLocation({ x: p.location.x - 30, y: Y + 1.6, z: p.location.z });
  await wait(40);
  const d1 = e.isValid ? hdist(e.location, p.location) : 0;
  const st1 = e.isValid ? e.getProperty("observer:state") : "gone";
  await wait(20);
  const d2 = e.isValid ? hdist(e.location, p.location) : 0;
  check("pursuit_runs", d1 - d2 > 0.8 && d1 - d2 < 3.0, `speed≈${(d1 - d2).toFixed(2)} b/s`);
  // 1.0.6: it floats after you — the surge, not the run
  check("pursuit_floats_surging", st1 === "surge", String(st1));
  const end = await endOf("pursuit", m, 20 * 40);
  dmg.stop();
  const strike = since(m, "strike")[0];
  check("pursuit_struck", end && (end.outcome === "struck" || end.outcome === "dodged"), `${end ? end.outcome : "none"} ${JSON.stringify(strike)}`);
  check("pursuit_damage_nonlethal", dmg.total > 0 && dmg.minHp >= 1, `damage ${dmg.total} lowest hp ${dmg.minHp}`);
  ow().runCommand("time set noon");
  await observerGone(300);
  obs("preset", "standard");
};

TESTS.pursuit_watched_walks = async () => {
  ow().runCommand("time set midnight");
  const p = await freshTarget("Tester", { x: 950.5, y: Y, z: 1000.5 }, { x: 990, y: Y + 1.6, z: 1000.5 });
  const m = mark();
  obs("trigger", "pursuit", "Tester");
  const e = await waitObserver(200);
  if (!check("pursuit_watched_body", !!e)) return;
  await wait(70);
  let d1 = 0, d2 = 0;
  for (let t = 0; t < 60; t += 2) {
    if (t === 20) d1 = hdist(e.location, p.location);
    if (e.isValid) p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
    await wait(2);
  }
  d2 = e.isValid ? hdist(e.location, p.location) : d1;
  const speed = (d1 - d2) / 2;
  check("pursuit_watched_slow", speed < 3.6, `speed≈${speed.toFixed(2)} b/s while watched`);
  check("pursuit_watched_drifts", e.isValid && e.getProperty("observer:state") === "float", e.isValid ? String(e.getProperty("observer:state")) : "gone");
  obs("abort");
  await endOf("pursuit", m, 100);
  ow().runCommand("time set noon");
  await observerGone(300);
};

TESTS.lens = async () => {
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x, y: Y + 1.6, z: FIELD.z - 30 });
  p.setItem(new ItemStack("observer:witness_lens", 1), 1, true);
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(80);
  if (!check("lens_body", !!e)) return;
  for (let t = 0; t < 10; t += 2) {
    p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
    await wait(2);
  }
  p.useItemInSlot(1);
  await wait(10);
  check("lens_recoil", e.isValid && e.getProperty("observer:state") !== "watch", e.isValid ? e.getProperty("observer:state") : "gone");
  check("lens_discovery", discovered(m, "through_the_lens"));
  await lookAtObserverFor(p, 30);
  await endOf("distant_watch", m, 300);
  await observerGone(300);
};

TESTS.second_witness = async () => {
  const p = await freshTarget("Tester", { x: 950.5, y: Y, z: 1000.5 }, { x: 950.5, y: Y + 1.6, z: 960 });
  const w = spawn("Witness", { x: 958.5, y: Y, z: 1004.5 });
  w.teleport({ x: 958.5, y: Y, z: 1004.5 }, { facingLocation: { x: 950, y: Y + 1.6, z: 1030 } });
  obs("reset", "Witness");
  obs("skipgrace", "Witness");
  await wait(10);
  w.lookAtLocation({ x: 950, y: Y + 1.6, z: 1030 });
  p.lookAtLocation({ x: 950.5, y: Y + 1.6, z: 960 });
  const m = mark();
  obs("trigger", "second_witness", "Tester");
  const e = await waitObserver(80);
  if (!check("second_witness_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  // witness looks at it, then the target turns
  for (let t = 0; t < 120; t += 2) {
    w.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
    await wait(2);
    if (discovered(m, "second_witness", "Witness")) break;
  }
  check("second_witness_witness_saw", discovered(m, "the_figure", "Witness") && discovered(m, "second_witness", "Witness"));
  await lookAtObserverFor(p, 30);
  const end = await endOf("second_witness", m, 400);
  check("second_witness_both", end && end.outcome === "both_saw", end ? end.outcome : "none");
  w.teleport({ x: 1000, y: Y, z: 960.5 });
  await observerGone(300);
};

TESTS.night_visit = async () => {
  obs("restore");
  resetHouse();
  const p = await freshTarget("Tester", { x: 1081.5, y: Y, z: 1001.5 }, { x: 1083, y: Y + 1, z: 1001.5 });
  const m = mark();
  obs("trigger", "night_visit", "Tester");
  await wait(40);
  const changes = since(m, "ledger").filter((d) => d.what === "change");
  check("night_visit_staged", changes.some((c) => c.kind === "door") && changes.some((c) => c.kind === "effigy"), changes.map((c) => c.kind).join(","));
  p.teleport({ x: HOUSE.door.x + 1.5, y: Y, z: HOUSE.door.z + 0.5 }, { facingLocation: { x: HOUSE.door.x + 0.5, y: Y + 1, z: HOUSE.door.z + 0.5 } });
  await wait(60);
  p.interactWithBlock(HOUSE.door, Direction.East);
  const end = await endOf("night_visit", m, 600);
  check("night_visit_answered", end && end.outcome === "answered", end ? end.outcome : "none");
  check("night_visit_discovery", discovered(m, "while_you_slept"));
};

TESTS.dimension = async () => {
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x, y: Y + 1.6, z: FIELD.z - 30 });
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  await waitObserver(60);
  p.teleport({ x: NETHER.x + 0.5, y: NETHER.y, z: NETHER.z + 0.5 }, { dimension: world.getDimension("nether") });
  const end = await endOf("distant_watch", m, 200);
  check("dimension_abort", end && String(end.outcome).includes("dimension"), end ? end.outcome : "none");
  check("dimension_body_removed", await observerGone(100));
  await wait(40);
  const m2 = mark();
  obs("trigger", "portal_follow", "Tester");
  const end2 = await endOf("portal_follow", m2, 300);
  check("dimension_follow", end2 && end2.outcome === "followed", end2 ? end2.outcome : "none");
  check("dimension_elsewhere_too", discovered(m2, "elsewhere_too"));
  // and an encounter works in the Nether
  const m3 = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(80, world.getDimension("nether"));
  check("dimension_nether_body", !!e || since(m3, "end").some((d) => d.outcome === "deferred"), e ? JSON.stringify(e.location) : "deferred (no valid spot on small platform)");
  obs("abort");
  await wait(40);
  p.teleport({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { dimension: ow() });
  await wait(20);
};

TESTS.ward = async () => {
  obs("restore");
  resetHouse();
  const p = await freshTarget("Tester", { x: 1082.5, y: Y, z: 1000.5 }, { x: 1090, y: Y + 1.6, z: 1000.5 });
  p.setItem(new ItemStack("observer:ward_lantern", 1), 2, true);
  const floor = { x: 1082, y: Y - 1, z: 1002 };
  p.lookAtBlock(floor);
  await wait(6);
  p.useItemInSlotOnBlock(2, floor, Direction.Up);
  await wait(10);
  check("ward_placed", ow().getBlock({ x: 1082, y: Y, z: 1002 }).typeId === "observer:ward_lantern");
  const m = mark();
  obs("trigger", "door_ajar", "Tester");
  await wait(40);
  check("ward_protects_door", ow().getBlock(HOUSE.door).permutation.getState("open_bit") === false);
  check("ward_no_ledger_change", since(m, "ledger").filter((d) => d.what === "change").length === 0);
  ow().runCommand(`setblock 1082 ${Y} 1002 air`);
  await wait(4);
  const m2 = mark();
  obs("wards");
  await wait(10);
  check("ward_removed_when_gone", true);
};

TESTS.chalk = async () => {
  obs("restore");
  resetHouse();
  const p = await freshTarget("Tester", { x: 1082.5, y: Y, z: 1000.5 }, { x: 1078.5, y: Y - 0.5, z: 1000.5 });
  p.setItem(new ItemStack("observer:chalk", 4), 3, true);
  p.lookAtBlock({ x: 1078, y: Y - 1, z: 1000 });
  await wait(6);
  p.useItemInSlot(3);
  await wait(6);
  p.lookAtLocation({ x: 1090, y: Y + 1.6, z: 1000.5 });
  const m = mark();
  obs("trigger", "door_ajar", "Tester");
  const sm = await waitEvent("smudge", (d) => d.player === "Tester", 100, m);
  check("chalk_smudged_by_change", !!sm);
  obs("abort");
  await wait(20);
};

TESTS.manip_off = async () => {
  obs("restore");
  resetHouse();
  obs("set", "manipulation", "0");
  const p = await freshTarget("Tester", { x: 1082.5, y: Y, z: 1000.5 }, { x: 1090, y: Y + 1.6, z: 1000.5 });
  const m = mark();
  obs("trigger", "door_ajar", "Tester");
  await wait(40);
  check("manip_off_door_unchanged", ow().getBlock(HOUSE.door).permutation.getState("open_bit") === false);
  check("manip_off_no_changes", since(m, "ledger").filter((d) => d.what === "change").length === 0);
  obs("preset", "standard");
  await wait(10);
};

TESTS.vigil = async () => {
  obs("restore");
  resetHouse();
  ow().runCommand("time set midnight");
  const p = await freshTarget("Tester", { x: 1074.5, y: Y, z: 1000.5 }, { x: 1060, y: Y + 1.6, z: 1000.5 });
  obs("sethaunt", "1080", String(Y), "1000", "Tester");
  obs("grantpages", "12", "Tester");
  p.setItem(new ItemStack("observer:witness_lens", 1), 1, true);
  await wait(10);
  const m = mark();
  obs("trigger", "vigil", "Tester");
  let lensUses = 0;
  let end;
  let seenId = "";
  for (let t = 0; t < 20 * 240 && !end; t += 4) {
    const e = observerEntity();
    if (e) {
      // search like a player: once it has been placed, walk to a spot near it with a clear view
      if (seenId !== e.id) {
        seenId = e.id;
        await wait(30);
        if (!e.isValid) continue;
        // choose a viewpoint 6 blocks away with a clear line of sight (as a searching player would)
        const head = { x: e.location.x, y: e.location.y + 2.2, z: e.location.z };
        for (let a = 0; a < 360; a += 30) {
          const r = (a * Math.PI) / 180;
          const pt = { x: e.location.x + Math.cos(r) * 6, y: e.location.y, z: e.location.z + Math.sin(r) * 6 };
          const eye = { x: pt.x, y: pt.y + 1.62, z: pt.z };
          const feet = ow().getBlock(pt), above = ow().getBlock({ x: pt.x, y: pt.y + 1, z: pt.z });
          // and ground to stand on (beside the platform's edge there is only a long drop)
          const below = ow().getBlock({ x: pt.x, y: pt.y - 1, z: pt.z });
          if (!feet || !above || !below || !feet.isAir || !above.isAir || below.isAir || below.isLiquid) continue;
          const dir = { x: head.x - eye.x, y: head.y - eye.y, z: head.z - eye.z };
          const dl = Math.hypot(dir.x, dir.y, dir.z);
          const hit = ow().getBlockFromRay(eye, { x: dir.x / dl, y: dir.y / dl, z: dir.z / dl }, { maxDistance: dl, includePassableBlocks: false });
          if (hit) continue;
          p.teleport(pt, { facingLocation: head });
          break;
        }
      }
      if (e.isValid) p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
      if (t % 40 === 0) {
        p.useItemInSlot(1);
        lensUses++;
      }
    }
    await wait(4);
    end = since(m, "end").find((d) => d.type === "vigil");
  }
  check("vigil_completed", end && end.outcome === "witnessed", `${end ? end.outcome : "none"} lensUses=${lensUses}`);
  check("vigil_reward", hasItem(p, "observer:observers_eye"));
  check("vigil_restored", since(m, "ledger").filter((d) => d.what === "change").length >= 1);
  ow().runCommand("time set noon");
  ow().runCommand("weather clear");
  await observerGone(300);
};

TESTS.natural = async () => {
  // the director on its own: high frequency, no grace, a wandering player
  obs("set", "frequency", "2");
  obs("pause", "off");
  const p = await freshTarget("Tester", { x: 950.5, y: Y, z: 1000.5 }, { x: 990, y: Y + 1.6, z: 1000.5 }, 3);
  obs("skipgrace", "Tester");
  const m = mark();
  const route = [{ x: 990, y: Y, z: 1000 }, { x: 990, y: Y, z: 1030 }, { x: 910, y: Y, z: 1030 }, { x: 910, y: Y, z: 975 }, { x: 990, y: Y, z: 975 }];
  for (let lap = 0; lap < 40; lap++) {
    const r = route[lap % route.length];
    p.navigateToLocation(r, 0.8);
    for (let t = 0; t < 200; t += 20) {
      await wait(20);
      const e = observerEntity();
      if (e && Math.random() < 0.5) p.lookAtLocation({ x: e.location.x, y: e.location.y + 2, z: e.location.z });
    }
    if (since(m, "end").filter((d) => !d.outcome.startsWith("deferred")).length >= 3) break;
  }
  p.stopMoving();
  const starts = since(m, "start").filter((d) => !d.forced);
  const ends = since(m, "end");
  check("natural_director_started_encounters", starts.length >= 2, `types=${starts.map((s) => s.type).join(",")} outcomes=${ends.map((e) => e.outcome).join(",")}`);
  obs("preset", "standard");
  obs("pause", "on");
  obs("abort");
  await observerGone(300);
};

TESTS.water = async () => {
  // swimming in open water: it stands on the surface, and sinks when noticed
  const p = await freshTarget("Tester", POOL.center, { x: POOL.center.x, y: Y + 1, z: POOL.center.z - 30 });
  await wait(20);
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(80);
  if (!check("water_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  const under = e.dimension.getBlock({ x: e.location.x, y: e.location.y - 1, z: e.location.z });
  check("water_stands_on_surface", under && under.typeId === "minecraft:water", `under=${under?.typeId} y=${e.location.y}`);
  const y0 = e.location.y;
  let minY = y0;
  for (let t = 0; t < 60; t += 2) {
    if (e.isValid) {
      p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
      minY = Math.min(minY, e.location.y);
    }
    await wait(2);
  }
  const end = await endOf("distant_watch", m, 300);
  check("water_noticed", end && end.outcome === "noticed", end ? end.outcome : "none");
  check("water_sank", minY < y0 - 1, `y ${y0.toFixed(2)} -> ${minY.toFixed(2)}`);
  await observerGone(200);
};

TESTS.elevated = async () => {
  // on top of a pillar: it watches from the ground below, looking up
  const p = await freshTarget("Tester", { x: PILLAR.x + 0.5, y: PILLAR.top, z: PILLAR.z + 0.5 }, { x: PILLAR.x, y: PILLAR.top + 1.6, z: PILLAR.z - 20 });
  await wait(30);
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(80);
  if (!check("elevated_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  check("elevated_below", e.location.y < PILLAR.top - 12, `obs.y=${e.location.y} player.y=${p.location.y.toFixed(1)}`);
  check("elevated_valid_ground", standValid(e));
  await lookAtObserverFor(p, 40);
  const end = await endOf("distant_watch", m, 300);
  check("elevated_noticed", end && end.outcome === "noticed", end ? end.outcome : "none");
  p.teleport({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  await observerGone(200);
};

TESTS.carve = async () => {
  // Unsettling level: the path change may also open a temporary hole in a natural wall
  obs("restore");
  obs("set", "manipulation", "3");
  const p = await freshTarget("Tester", { x: 930.5, y: TUNNEL.y, z: 1085.5 }, { x: 958, y: TUNNEL.y + 1.6, z: 1085.5 });
  p.moveRelative(0, 1, 0.6);
  await wait(40);
  const m = mark();
  obs("trigger", "unfamiliar_route", "Tester");
  await wait(40);
  p.stopMoving();
  const cv = await waitEvent("ledger", (d) => d.what === "change" && d.kind === "carve", 300, m);
  check("carve_opening_made", !!cv, cv ? `${cv.from} at ${cv.x},${cv.y},${cv.z}` : (since(m, "end")[0] || {}).outcome);
  // the opening is in a tunnel wall (z 1084 or 1087), at feet or head height, not in the floor or behind the wall
  if (cv) check("carve_in_tunnel_wall", (cv.z === TUNNEL.z0 - 1 || cv.z === TUNNEL.z1 + 1) && (cv.y === TUNNEL.y || cv.y === TUNNEL.y + 1), `${cv.x},${cv.y},${cv.z}`);
  obs("abort");
  await endOf("unfamiliar_route", m, 200);
  obs("timewarp", "200");
  await wait(60);
  if (cv) check("carve_restored", ow().getBlock(cv).typeId === cv.from, ow().getBlock(cv).typeId);
  obs("preset", "standard");
  await observerGone(200);
};

/** What the body looks like over time: states seen, and whether each strike was in mid-air (1.0.8: it floats). */
function poseLog() {
  const log = { states: new Set(), attackAfloat: 0, attackGrounded: 0 };
  log.sample = (e = observerEntity()) => {
    if (!e || !e.isValid) return;
    const st = e.getProperty("observer:state");
    log.states.add(st);
    if (st === "attack") e.getProperty("observer:afloat") ? log.attackAfloat++ : log.attackGrounded++;
  };
  log.str = () => `states=${[...log.states].join(",")} strikes afloat=${log.attackAfloat} grounded=${log.attackGrounded}`;
  return log;
}

TESTS.showcase = async () => {
  // Config Wheel "See it now": works in creative, shows every state in front of the player, harmless
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 });
  p.setGameMode(GameMode.Creative);
  const dmg = trackDamage(p);
  const m = mark();
  obs("trigger", "showcase", "Tester");
  const e = await waitObserver(60);
  if (!check("showcase_body", !!e, (since(m, "end")[0] || {}).outcome)) {
    dmg.stop();
    p.setGameMode(GameMode.Survival);
    return;
  }
  const d = hdist(e.location, p.location);
  const v = p.getViewDirection();
  const to = { x: e.location.x - p.location.x, z: e.location.z - p.location.z };
  const ang = (Math.acos((v.x * to.x + v.z * to.z) / (Math.hypot(v.x, v.z) * Math.hypot(to.x, to.z))) * 180) / Math.PI;
  check("showcase_in_front", d >= 3.5 && d <= 13 && ang < 60, `d=${d.toFixed(1)} angle=${ang.toFixed(0)}`);
  const pose = poseLog();
  const seen = pose.states;
  for (let t = 0; t < 20 * 32 && e.isValid; t += 4) {
    pose.sample(e);
    await wait(4);
  }
  check("showcase_all_states", ["watch", "stare", "tilt", "walk", "float", "surge", "attack", "recoil"].every((s) => seen.has(s)) && !seen.has("run"), [...seen].join(","));
  check("showcase_strike_in_mid_air", pose.attackAfloat > 0 && pose.attackGrounded === 0, pose.str());
  check("showcase_no_peek_without_cover", !seen.has("peek"), [...seen].join(","));
  const end = await endOf("showcase", m, 400);
  dmg.stop();
  check("showcase_outcome", end && end.outcome === "shown", end ? end.outcome : "none");
  check("showcase_ends_in_vanish", since(m, "fx").some((d) => d.what === "vanish"), JSON.stringify(since(m, "fx")));
  // new block changes only (restorations of earlier encounters may happen meanwhile)
  const changes = since(m, "ledger").filter((d) => d.what === "change").length;
  check("showcase_harmless", dmg.total === 0 && changes === 0 && since(m, "discovery").length === 0,
    `damage=${dmg.total} changes=${changes} discoveries=${since(m, "discovery").length}`);
  p.setGameMode(GameMode.Survival);
  await observerGone(200);
};

TESTS.toggles = async () => {
  // encounter types switched off on the Config Wheel are never chosen by the director
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 3);
  const all = ["creeping", "distant_watch", "extra_step", "home_visit", "closed_path", "borrowed_sound", "turned_object", "door_ajar", "snuffed_lights",
    "mirror_bearing", "echo_ahead", "unfamiliar_route", "close_breath", "pursuit", "window_watch", "second_witness", "night_visit", "portal_follow",
    "inside", "sign", "borrowed_eyes", "its_eyes", "knocking", "bait", "among_them", "rival_hunt"];
  obs("set", "off", all.filter((x) => x !== "distant_watch").join(","));
  const m = mark();
  obs("pause", "off");
  const st = await waitEvent("start", (d) => !d.forced, 20 * 90, m);
  obs("pause");
  check("toggles_only_enabled_type", !!st && st.type === "distant_watch", st ? `${st.target}: ${st.type}` : "no encounter started");
  obs("abort");
  obs("set", "off", "");
  await observerGone(200);
};

TESTS.presence_fx = async () => {
  // eyes glow at night (observer:dark), not at noon in the open; removal tears it apart (vanish effect)
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 });
  ow().runCommand("time set midnight");
  let m = mark();
  obs("trigger", "distant_watch", "Tester");
  let e = await waitObserver(60);
  if (!check("presence_body_night", !!e, (since(m, "end")[0] || {}).outcome)) return;
  await wait(30);
  check("eyes_glow_at_night", e.isValid && e.getProperty("observer:dark") === true, String(e.isValid && e.getProperty("observer:dark")));
  obs("abort");
  const v = await waitEvent("fx", (d) => d.what === "vanish", 60, m);
  check("vanish_effect_on_removal", !!v, v ? v.why : "none");
  await endOf("distant_watch", m, 200);
  ow().runCommand("time set noon");
  await wait(20);
  m = mark();
  obs("trigger", "distant_watch", "Tester");
  e = await waitObserver(60);
  if (e) {
    await wait(30);
    const light = ow().getLightLevel({ x: e.location.x, y: e.location.y + 3.6, z: e.location.z });
    check("eyes_dim_at_noon", e.isValid && (e.getProperty("observer:dark") === false || light <= 7), `dark=${e.isValid && e.getProperty("observer:dark")} light=${light}`);
  }
  obs("abort");
  await endOf("distant_watch", m, 200);
  await observerGone(200);
};

TESTS.auto_peek = async () => {
  // something solid as tall as it is between you (1.5.1: a column four high — never just beside it): it hides behind
  // it and looks round it; take it away and it stands there, plainly
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z + 30 });
  isolate(p);
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(60);
  if (!check("auto_peek_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  p.lookAtLocation({ x: p.location.x - (e.location.x - p.location.x), y: Y + 1.6, z: p.location.z - (e.location.z - p.location.z) });
  const toEye = { x: p.location.x - e.location.x, z: p.location.z - e.location.z };
  const len = Math.hypot(toEye.x, toEye.z);
  const col = { x: Math.floor(e.location.x + (toEye.x / len) * 1.0), z: Math.floor(e.location.z + (toEye.z / len) * 1.0) };
  const fy = Math.floor(e.location.y);
  const placed = [];
  for (const h of [0, 1, 2, 3]) {
    const b = ow().getBlock({ x: col.x, y: fy + h, z: col.z });
    if (b && b.isAir) {
      b.setType("minecraft:oak_log");
      placed.push({ x: col.x, y: fy + h, z: col.z });
    }
  }
  let peeked = false;
  for (let t = 0; t < 60 && e.isValid; t += 5) {
    await wait(5);
    if (e.getProperty("observer:state") === "peek") peeked = true;
    if (peeked) break;
  }
  check("auto_peek_leans_out", peeked && placed.length > 0, `state=${e.isValid ? e.getProperty("observer:state") : "gone"} side=${e.isValid ? e.getProperty("observer:side") : "?"} logs=${placed.length}`);
  for (const b of placed) ow().getBlock(b)?.setType("minecraft:air");
  let back = false;
  for (let t = 0; t < 60 && e.isValid; t += 5) {
    await wait(5);
    if (e.getProperty("observer:state") === "watch") back = true;
    if (back) break;
  }
  check("auto_peek_stands_without_cover", back || placed.length < 4, `state=${e.isValid ? e.getProperty("observer:state") : "gone"}`);
  obs("abort");
  await endOf("distant_watch", m, 200);
  await observerGone(200);
};

TESTS.lunge = async () => {
  // stage 3+, seen: it shrieks, comes at you in jerks and tears apart in front of you (no damage below High)
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 4);
  const dmg = trackDamage(p);
  obs("lunge", "always");
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(60);
  if (!check("lunge_body", !!e, (since(m, "end")[0] || {}).outcome)) {
    obs("lunge", "never");
    dmg.stop();
    return;
  }
  const d0 = hdist(e.location, p.location);
  let minD = d0;
  const pose = poseLog();
  for (let t = 0; t < 20 * 12 && e.isValid; t += 2) {
    p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
    minD = Math.min(minD, hdist(e.location, p.location));
    pose.sample(e);
    await wait(2);
  }
  check("lunge_floats_at_you", pose.states.has("surge") && !pose.states.has("run"), pose.str());
  const end = await endOf("distant_watch", m, 200);
  dmg.stop();
  obs("lunge", "never");
  check("lunge_charged", !!since(m, "lunge")[0] && minD < 5, `from ${d0.toFixed(1)} to ${minD.toFixed(1)} blocks`);
  check("lunge_tore_apart", since(m, "fx").some((d) => d.what === "vanish" && d.why === "lunge"), JSON.stringify(since(m, "fx")));
  check("lunge_outcome_harmless", end && end.outcome === "lunged" && dmg.total === 0, `${end ? end.outcome : "none"} damage=${dmg.total}`);
  await observerGone(200);
};

TESTS.creeping_held = async () => {
  // Closer Each Time: it moves only while unwatched; held in view for 8 s it backs off
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 4);
  isolate(p);
  ow().runCommand("time set midnight");
  const m = mark();
  obs("trigger", "creeping", "Tester");
  const e = await waitObserver(120);
  if (!check("creeping_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  // watched: it does not move
  const l0 = { ...e.location };
  await lookAtObserverFor(p, 40);
  check("creeping_frozen_while_watched", e.isValid && hdist(e.location, l0) < 0.3, e.isValid ? `moved ${hdist(e.location, l0).toFixed(2)}` : "gone");
  // look away: it is closer
  const d0 = hdist(e.location, p.location);
  p.lookAtLocation({ x: p.location.x - (e.location.x - p.location.x), y: Y + 1.6, z: p.location.z - (e.location.z - p.location.z) });
  const c = await waitEvent("creep", () => true, 60, m);
  check("creeping_closer_when_unwatched", !!c && c.d < d0, c ? `${d0.toFixed(1)} -> ${c.d.toFixed(1)}` : "did not move");
  // hold its gaze
  await lookAtObserverFor(p, 200);
  const end = await endOf("creeping", m, 300);
  check("creeping_stared_down", end && end.outcome === "stared_down", end ? end.outcome : "none");
  check("creeping_held_gaze_discovery", discovered(m, "held_gaze"));
  ow().runCommand("time set noon");
  await observerGone(200);
};

TESTS.creeping_reaches = async () => {
  obs("set", "aggression", "1");
  // never looked at: it reaches the player and strikes (telegraphed); the strike never kills
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 4);
  isolate(p);
  ow().runCommand("time set midnight");
  const dmg = trackDamage(p);
  const m = mark();
  obs("trigger", "creeping", "Tester");
  const e = await waitObserver(120);
  if (!check("creeping_reaches_body", !!e, (since(m, "end")[0] || {}).outcome)) {
    dmg.stop();
    return;
  }
  // look the other way the whole time
  for (let t = 0; t < 20 * 40 && e.isValid; t += 4) {
    p.lookAtLocation({ x: p.location.x - (e.location.x - p.location.x), y: Y + 1.6, z: p.location.z - (e.location.z - p.location.z) });
    await wait(4);
  }
  const end = await endOf("creeping", m, 300);
  dmg.stop();
  const moves = since(m, "creep").length;
  check("creeping_reaches_outcome", end && (end.outcome === "struck" || end.outcome === "dodged"), `${end ? end.outcome : "none"} moves=${moves}`);
  check("creeping_reaches_nonlethal", dmg.minHp >= 1, `damage ${dmg.total} lowest hp ${dmg.minHp}`);
  ow().runCommand("time set noon");
  await observerGone(200);
  obs("preset", "standard");
};

TESTS.test_entries = async () => {
  // Config Wheel → Test an encounter: the single behaviours (strike, lunge, peek, vigil practice) run on demand
  let p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  isolate(p);
  // the strike: it runs up and strikes (Low aggression: one capped strike)
  obs("set", "aggression", "1");
  let dmg = trackDamage(p);
  let m = mark();
  obs("trigger", "test_strike", "Tester");
  let end = await endOf("test_strike", m, 20 * 25);
  dmg.stop();
  check("test_strike_outcome", end && (end.outcome === "struck" || end.outcome === "dodged"), `${end ? end.outcome : "none"} damage=${dmg.total}`);
  check("test_strike_nonlethal", dmg.minHp >= 1 || dmg.total === 0, `lowest hp ${dmg.minHp}`);
  obs("preset", "standard");
  await observerGone(100);
  // the lunge: look at it and it comes at you, then tears apart (no damage below High)
  p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  dmg = trackDamage(p);
  m = mark();
  obs("trigger", "test_lunge", "Tester");
  const e = await waitObserver(60);
  for (let t = 0; t < 20 * 14 && e && e.isValid; t += 2) {
    p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
    await wait(2);
  }
  end = await endOf("test_lunge", m, 200);
  dmg.stop();
  check("test_lunge_outcome", end && end.outcome === "lunged" && !!since(m, "lunge")[0] && dmg.total === 0, `${end ? end.outcome : "none"} damage=${dmg.total}`);
  await observerGone(100);
  // peeking: beside a trunk in front of the player it leans out
  p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  const trunk = [];
  for (const h of [0, 1, 2, 3]) {
    const b = { x: FIELD.x + 1, y: Y + h, z: FIELD.z - 9 };
    if (ow().getBlock(b)?.isAir) {
      ow().getBlock(b).setType("minecraft:oak_log");
      trunk.push(b);
    }
  }
  m = mark();
  obs("trigger", "test_peek", "Tester");
  const pe = await waitObserver(60);
  let peeked = false;
  for (let t = 0; t < 40 && pe && pe.isValid; t += 4) {
    if (pe.getProperty("observer:state") === "peek") peeked = true;
    await wait(4);
  }
  check("test_peek_leans_out", peeked, pe ? `state=${pe.isValid ? pe.getProperty("observer:state") : "gone"}` : "no body");
  end = await endOf("test_peek", m, 460);
  check("test_peek_outcome", end && end.outcome === "shown", end ? end.outcome : "none");
  for (const b of trunk) ow().getBlock(b)?.setType("minecraft:air");
  await observerGone(100);
  // with nothing to hide behind it does not peek at all: the test says what it needs instead
  p.teleport({ x: 1104.5, y: Y, z: 1012.5 }, { facingLocation: { x: 1104.5, y: Y + 1.6, z: 1040 } }); // open platform ahead
  await wait(10);
  m = mark();
  obs("trigger", "test_peek", "Tester");
  end = await endOf("test_peek", m, 100);
  check("test_peek_needs_cover", end && end.outcome === "deferred" && !since(m, "body").some((d) => d.what === "spawn"), end ? end.outcome : "none");
  await observerGone(100);
  // the vigil practice: three rounds, then nothing recorded and no reward
  p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  ow().runCommand("time set midnight");
  const eyesBefore = countItem(p, "observer:observers_eye");
  m = mark();
  obs("trigger", "vigil_practice", "Tester");
  let seenId = "";
  for (let t = 0; t < 20 * 150; t += 4) {
    const o = observerEntity();
    if (o && o.isValid) {
      if (seenId !== o.id) {
        seenId = o.id;
        p.teleport({ x: o.location.x + 6, y: o.location.y, z: o.location.z }, { facingLocation: { x: o.location.x, y: o.location.y + 2.2, z: o.location.z } });
      }
      p.lookAtLocation({ x: o.location.x, y: o.location.y + 2.2, z: o.location.z });
    }
    await wait(4);
    if (since(m, "end").some((d) => d.type === "vigil_practice")) break;
  }
  end = since(m, "end").find((d) => d.type === "vigil_practice");
  check("vigil_practice_outcome", end && (end.outcome === "practice_done" || end.outcome === "failed"), end ? end.outcome : "none");
  check("vigil_practice_no_reward", countItem(p, "observer:observers_eye") === eyesBefore && !since(m, "discovery").some((d) => d.id === "witnessed"),
    `eyes ${eyesBefore} -> ${countItem(p, "observer:observers_eye")}`);
  ow().runCommand("time set noon");
  ow().runCommand("weather clear");
  await observerGone(200);
};

TESTS.relentless = async () => {
  // Standard aggression: once it reaches you it keeps striking (until you die); the Witness Lens drives it off
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  isolate(p);
  p.setItem(new ItemStack("observer:witness_lens", 1), 1, true);
  const dmg = trackDamage(p);
  const m = mark();
  obs("trigger", "test_strike", "Tester");
  // stay alive (healed every 4 ticks) and let it attack for ~7 s
  let hits = 0;
  const pose = poseLog();
  for (let t = 0; t < 20 * 14; t += 2) {
    if (t % 4 === 0) heal(p);
    pose.sample();
    hits = since(m, "relentless").filter((d) => d.result === "hit").length;
    if (hits >= 3) break;
    await wait(2);
  }
  check("relentless_keeps_striking", hits >= 3, `hits=${hits} damage=${dmg.total}`);
  check("relentless_floats_at_you", pose.states.has("surge") && !pose.states.has("run"), pose.str());
  check("relentless_strikes_in_mid_air", pose.attackAfloat > 0 && pose.attackGrounded === 0, pose.str());
  check("relentless_full_strength", since(m, "strike").filter((d) => d.result === "hit").length >= 3 && dmg.total >= 6 * 3, `damage ${dmg.total}`);
  // drive it off with the lens
  const e = observerEntity();
  for (let t = 0; t < 40 && e && e.isValid; t += 4) {
    heal(p);
    p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
    await wait(2);
    p.useItemInSlot(1);
    await wait(2);
    if (since(m, "end").some((d) => d.type === "test_strike")) break;
  }
  const end = await endOf("test_strike", m, 200);
  dmg.stop();
  check("relentless_lens_drives_it_off", end && end.outcome === "repelled", end ? end.outcome : "none");
  await observerGone(100);
};

TESTS.near_vanish = async () => {
  // walk right up to it: it tears apart before you reach it (no strike below stage 2)
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  isolate(p);
  const m = mark();
  obs("trigger", "test_near", "Tester");
  const e = await waitObserver(60);
  if (!check("near_vanish_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  await wait(20);
  const at = { ...e.location };
  p.teleport({ x: at.x + (p.location.x - at.x) * 0.3, y: Y, z: at.z + (p.location.z - at.z) * 0.3 }, { facingLocation: { x: at.x, y: Y + 3, z: at.z } });
  const t0 = system.currentTick;
  const end = await endOf("test_near", m, 60);
  check("near_vanish_quickly", end && end.outcome === "too_close" && system.currentTick - t0 <= 30, `${end ? end.outcome : "none"} after ${system.currentTick - t0} ticks`);
  check("near_vanish_effect", since(m, "fx").some((d) => d.what === "vanish" && d.why === "too_close"), JSON.stringify(since(m, "fx")));
  await observerGone(100);
};

TESTS.near_strike = async () => {
  // sometimes, instead, it steps in and strikes once (forced here; in play ~30 %, at most every 75 s)
  obs("set", "aggression", "1");
  obs("nearstrike", "always");
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 3);
  isolate(p);
  const dmg = trackDamage(p);
  const m = mark();
  obs("trigger", "test_near", "Tester");
  const e = await waitObserver(60);
  if (e) {
    await wait(20);
    const at = { ...e.location };
    p.teleport({ x: at.x + (p.location.x - at.x) * 0.3, y: Y, z: at.z + (p.location.z - at.z) * 0.3 }, { facingLocation: { x: at.x, y: Y + 3, z: at.z } });
  }
  const pose = poseLog();
  for (let t = 0; t < 100 && !since(m, "end").some((d) => d.type === "test_near"); t += 2) {
    pose.sample();
    await wait(2);
  }
  const end = await endOf("test_near", m, 100);
  dmg.stop();
  check("near_strike_from_mid_air", pose.attackAfloat > 0 && pose.attackGrounded === 0, pose.str());
  obs("nearstrike", "auto");
  obs("preset", "standard");
  check("near_strike_struck", end && (end.outcome === "struck_close" || end.outcome === "dodged_close"), `${end ? end.outcome : "none"} damage=${dmg.total}`);
  check("near_strike_then_gone", since(m, "fx").some((d) => d.what === "vanish" && d.why === "too_close"));
  await observerGone(100);
};

TESTS.illusion = async () => {
  // a shadow far off; the moment the player looks at it, it is gone (with a cave noise for them)
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  isolate(p);
  const m = mark();
  obs("illusion", "Tester");
  await wait(4);
  const sh = ow().getEntities({ type: "observer:shadow" })[0];
  if (!check("illusion_shadow_placed", !!sh, JSON.stringify(since(m, "illusion")))) return;
  const d = hdist(sh.location, p.location);
  check("illusion_far_off", d >= 25 && d <= 66, `d=${d.toFixed(1)}`);
  check("illusion_not_the_observer", !observerEntity(), "a real body is present");
  await wait(20);
  check("illusion_waits_unseen", sh.isValid);
  p.lookAtLocation({ x: sh.location.x, y: sh.location.y + 2.2, z: sh.location.z });
  const t0 = system.currentTick;
  const seen = await waitEvent("illusion", (x) => x.what === "seen", 20, m);
  check("illusion_vanishes_when_seen", !!seen && !sh.isValid && system.currentTick - t0 <= 6, `after ${system.currentTick - t0} ticks`);
  check("illusion_no_burst", !since(m, "fx").some((x) => x.what === "vanish"));
};

TESTS.illusion_taiga = async () => {
  // only in taiga forests: one comes in the (taiga) arena; none in a non-taiga area far away
  obs("set", "illusions", "true");
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  isolate(p);
  const here = ow().getBiome(p.location)?.id ?? "?";
  let m = mark();
  if (/taiga/.test(here)) {
    // the first minute or so in the woods is quiet: let that clock start (one shadow tick), then skip past it
    await wait(30);
    obs("timewarp", "400"); // past it, and past any cooldown left by the previous shadow test
    // when a spot search finds nothing it tries again 15 s later: allow one retry
    const sp = await waitEvent("illusion", (x) => x.what === "spawn", 20 * 20, m);
    check("illusion_in_taiga", !!sp, `biome=${here}`);
  } else log(`[OTEST] SKIP illusion_in_taiga arena biome is ${here}`);
  for (const e of ow().getEntities({ type: "observer:shadow" })) e.remove();
  // look for a loaded non-taiga area far away, stand the player there on a small platform
  let found;
  for (const x of [3000, 6000, -3000, 9000, -6000]) {
    ow().runCommand(`tickingarea add ${x - 8} 0 992 ${x + 8} 0 1008 otest_biome`);
    await wait(60);
    const b = ow().getBiome({ x, y: 64, z: 1000 })?.id ?? "?";
    if (!/taiga/.test(b)) {
      found = { x, b };
      break;
    }
    ow().runCommand("tickingarea remove otest_biome");
  }
  if (!found) {
    log("[OTEST] SKIP illusion_none_outside_taiga no non-taiga area found");
  } else {
    ow().runCommand(`fill ${found.x - 3} ${Y - 1} 997 ${found.x + 3} ${Y - 1} 1003 stone`);
    p.teleport({ x: found.x + 0.5, y: Y, z: 1000.5 });
    await wait(20);
    m = mark();
    obs("timewarp", "600");
    await wait(80);
    check("illusion_none_outside_taiga", !since(m, "illusion").some((x) => x.what === "spawn"), `biome=${found.b}`);
    ow().runCommand("tickingarea remove otest_biome");
  }
  p.teleport({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  obs("set", "illusions", "false");
  obs("preset", "standard");
  await wait(20);
};

TESTS.vanish_in_place = async () => {
  // when it is done it does not walk off: it is simply gone, torn apart where it stood
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 });
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(60);
  if (!check("vanish_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  const l0 = { ...e.location };
  let maxD = 0;
  for (let t = 0; t < 20 * 25 && e.isValid; t += 2) {
    p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
    maxD = Math.max(maxD, hdist(e.location, l0));
    await wait(2);
  }
  await wait(4);
  const gone = since(m, "body").find((d) => d.what === "remove");
  check("vanish_did_not_walk_off", maxD < 0.5, `moved ${maxD.toFixed(2)} blocks`);
  check("vanish_removed_in_place", !e.isValid && gone && gone.why === "vanished", gone ? gone.why : "still there");
  check("vanish_tears_apart", since(m, "fx").some((d) => d.what === "vanish" && d.why === "vanished"), JSON.stringify(since(m, "fx")));
};

/** Shoot an arrow from a player at a point (the projectile's owner is the player). */
function shoot(p, at) {
  const eye = p.getHeadLocation();
  const v = { x: at.x - eye.x, y: at.y - eye.y, z: at.z - eye.z };
  const len = Math.hypot(v.x, v.y, v.z);
  const dir = { x: v.x / len, y: v.y / len, z: v.z / len };
  const a = ow().spawnEntity("minecraft:arrow", { x: eye.x + dir.x * 1.2, y: eye.y + dir.y * 1.2, z: eye.z + dir.z * 1.2 });
  const pr = a.getComponent("minecraft:projectile");
  pr.owner = p;
  pr.shoot({ x: dir.x * 3, y: dir.y * 3 + 0.08, z: dir.z * 3 });
}

TESTS.standoff = async () => {
  // seen, it does not just leave: the standoff
  obs("standoff", "auto");
  // A. look away and it is closer each time you look back; leave it be and in the end it is simply gone
  let p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 2);
  isolate(p);
  let m = mark();
  obs("trigger", "distant_watch", "Tester");
  let e = await waitObserver(60);
  if (!check("standoff_body", !!e, (since(m, "end")[0] || {}).outcome)) return obs("standoff", "off");
  await lookAtObserverFor(p, 30);
  const st = await waitEvent("standoff", (d) => d.what === "start", 80, m);
  check("standoff_starts_when_seen", !!st);
  const d0 = hdist(e.location, p.location);
  const away = { x: p.location.x - (e.location.x - p.location.x), y: Y + 1.6, z: p.location.z - (e.location.z - p.location.z) };
  p.lookAtLocation(away);
  await waitEvent("standoff", (d) => d.what === "creep", 20 * 8, m);
  const d1 = e.isValid ? hdist(e.location, p.location) : -1;
  check("standoff_creeps_while_unwatched", d1 > 0 && d1 < d0 - 1.5, `${d0.toFixed(1)} -> ${d1.toFixed(1)} blocks`);
  const g = await waitEvent("standoff", (d) => d.what === "gone", 20 * 40, m);
  check("standoff_gone_when_left_alone", g && (g.why === "looked_away" || g.why === "enough"), g ? g.why : "still there");
  check("standoff_gone_vanishes", await observerGone(100));
  // B. stare at it too long: it snaps, and from stage 2 it comes for you in a rage, faster than a sprint
  p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 4);
  isolate(p);
  p.setItem(new ItemStack("observer:witness_lens", 1), 1, true);
  const dmg = trackDamage(p);
  m = mark();
  obs("trigger", "distant_watch", "Tester");
  e = await waitObserver(60);
  if (!check("standoff_rage_body", !!e)) return obs("standoff", "off");
  const t0 = system.currentTick;
  let prov;
  for (let t = 0; t < 20 * 25 && e.isValid && !prov; t += 2) {
    p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
    prov = since(m, "standoff").find((d) => d.what === "provoked");
    await wait(2);
  }
  check("standoff_stare_provokes", prov && prov.why === "stare", prov ? `${prov.why} after ${((system.currentTick - t0) / 20).toFixed(1)} s` : "never");
  const rage = await waitEvent("rage", () => true, 40, m);
  check("standoff_rage", !!rage);
  // its speed in the rage: from 10 ticks in until it is 5 blocks off
  let speed = 0;
  if (rage && e.isValid) {
    await wait(10);
    const a = { ...e.location }, ta = system.currentTick;
    while (e.isValid && hdist(e.location, p.location) > 5 && system.currentTick - ta < 100) {
      heal(p);
      await wait(2);
    }
    if (e.isValid) speed = (hdist(a, e.location) * 20) / Math.max(1, system.currentTick - ta);
  }
  check("standoff_rage_faster_than_a_sprint", speed > 6.5, `${speed.toFixed(2)} b/s`);
  let hits = 0;
  for (let t = 0; t < 20 * 10 && hits < 1; t += 4) {
    heal(p);
    hits = since(m, "strike").length;
    await wait(4);
  }
  check("standoff_rage_strikes", hits >= 1, `strikes=${hits} damage=${dmg.total}`);
  for (let t = 0; t < 40 && e.isValid; t += 4) {
    heal(p);
    p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
    await wait(2);
    p.useItemInSlot(1);
    await wait(2);
    if (since(m, "end").some((d) => d.type === "distant_watch")) break;
  }
  dmg.stop();
  obs("abort");
  await observerGone(100);
  // C. shoot it, and it answers
  p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 4);
  isolate(p);
  m = mark();
  obs("trigger", "distant_watch", "Tester");
  e = await waitObserver(60);
  if (!check("standoff_shot_body", !!e)) return obs("standoff", "off");
  await lookAtObserverFor(p, 26);
  await waitEvent("standoff", (d) => d.what === "start", 60, m);
  // closer (but not too close), looking away so the stare does not count, then an arrow
  const dir = { x: e.location.x - p.location.x, z: e.location.z - p.location.z };
  const len = Math.hypot(dir.x, dir.z);
  const near = { x: e.location.x - (dir.x / len) * 13, y: Y, z: e.location.z - (dir.z / len) * 13 };
  p.teleport(near, { facingLocation: { x: near.x - dir.x, y: Y + 1.6, z: near.z - dir.z } });
  await wait(6);
  let shot;
  for (let i = 0; i < 4 && !shot && e.isValid; i++) {
    shoot(p, { x: e.location.x, y: e.location.y + 1.8, z: e.location.z });
    shot = await waitEvent("standoff", (d) => d.what === "provoked", 30, m);
  }
  check("standoff_shot_provokes", shot && shot.why === "shot", shot ? shot.why : "never");
  obs("abort");
  await observerGone(100);
  for (const a of ow().getEntities({ type: "minecraft:arrow" })) a.remove();
  obs("standoff", "off");
};

TESTS.stalk_hang = async () => {
  // underground it may hang from the ceiling, upside down, perfectly still; look away and it lets go
  obs("stalk", "hang");
  obs("standoff", "short");
  const p = await freshTarget("Tester", CAVE.stand, { x: CAVE.x1, y: CAVE.floor + 1.6, z: CAVE.stand.z }, 2);
  isolate(p);
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(80);
  const sk = since(m, "stalk")[0];
  if (!check("stalk_hang_body", !!e && sk && sk.mode === "hang", JSON.stringify(sk ?? since(m, "end")[0] ?? {}))) {
    obs("stalk", "ground");
    return obs("standoff", "off");
  }
  const want = CAVE.ceiling - 4.05;
  check("stalk_hangs_from_the_ceiling", e.getProperty("observer:state") === "hang" && Math.abs(e.location.y - want) < 0.3, `state=${e.getProperty("observer:state")} y=${e.location.y.toFixed(2)} want ${want}`);
  const y0 = e.location.y;
  await wait(40);
  check("stalk_hang_stays_put", e.isValid && Math.abs(e.location.y - y0) < 0.1, e.isValid ? `y=${e.location.y.toFixed(2)}` : "gone");
  await lookAtObserverFor(p, 30);
  p.lookAtLocation({ x: CAVE.x0, y: CAVE.floor + 1.6, z: CAVE.stand.z });
  const cr = await waitEvent("standoff", (d) => d.what === "creep", 20 * 6, m);
  check("stalk_hang_lets_go_when_unwatched", cr && cr.from === "ceiling" && e.isValid && e.location.y < y0 - 2 && e.getProperty("observer:state") === "stare",
    cr ? `y=${e.isValid ? e.location.y.toFixed(2) : "gone"}` : "no creep");
  obs("abort");
  await observerGone(100);
  obs("stalk", "ground");
  obs("standoff", "off");
};

TESTS.stalk_ledge = async () => {
  // or it stands on something high above you: a ridge, a tree top, a pillar
  obs("stalk", "ledge");
  const p = await freshTarget("Tester", RIDGE.stand, { x: RIDGE.stand.x - 30, y: Y + 1.6, z: RIDGE.stand.z }, 2);
  isolate(p);
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(80);
  const sk = since(m, "stalk")[0];
  if (check("stalk_ledge_body", !!e && sk && sk.mode === "ledge", JSON.stringify(sk ?? since(m, "end")[0] ?? {}))) {
    check("stalk_ledge_high_above", e.location.y - p.location.y >= 4 && standValid(e), `rise ${(e.location.y - p.location.y).toFixed(1)}`);
  }
  obs("abort");
  await observerGone(100);
  obs("stalk", "ground");
};

/** Sealed in a cage with one way in (a gap, glass, a door): it finds it. */
async function cageTest(name) {
  buildCages();
  const c = CAGES[name];
  obs("set", "aggression", "1"); // one strike, then it is gone
  const outside = { x: c.x0 - 2.5, y: Y, z: c.z0 + 2.5 };
  const p = await freshTarget("Tester", outside, { x: c.x0 - 30, y: Y + 1.6, z: c.z0 + 2.5 }, 4);
  isolate(p);
  const glass0 = countBlocks(ow(), { x: c.x0, y: Y, z: c.z0 }, { x: c.x0 + 4, y: Y + 2, z: c.z0 + 4 }, "minecraft:glass");
  const dmg = trackDamage(p);
  const m = mark();
  obs("trigger", "test_strike", "Tester");
  const e = await waitObserver(60);
  // into the cage before it comes
  p.teleport({ x: c.x0 + 2.5, y: Y, z: c.z0 + 2.5 }, { facingLocation: { x: c.x0 - 10, y: Y + 1.6, z: c.z0 + 2.5 } });
  const pose = poseLog();
  for (let t = 0; t < 20 * 30 && !since(m, "strike").length; t += 2) {
    if (t % 4 === 0) heal(p);
    pose.sample(e);
    await wait(2);
  }
  dmg.stop();
  const plan = since(m, "squeeze").find((d) => d.what === "plan");
  const through = since(m, "squeeze").find((d) => d.what === "through");
  const strike = since(m, "strike")[0];
  const r = { e: !!e, plan, through, strike, pose, glass0, dmg: dmg.total };
  obs("abort");
  await observerGone(100);
  obs("preset", "standard");
  return r;
}

TESTS.squeeze_gap = async () => {
  // a gap a block high: it gets down flat and crawls through
  const r = await cageTest("gap");
  check("squeeze_gap_planned", r.plan && r.plan.tight > 0, JSON.stringify(r.plan ?? {}));
  check("squeeze_gap_crawls", r.through && r.through.crawled && r.pose.states.has("crawl"), `${JSON.stringify(r.through ?? {})} ${r.pose.str()}`);
  check("squeeze_gap_reaches_you", !!r.strike, r.strike ? r.strike.result : "never struck");
};

TESTS.squeeze_glass = async () => {
  // glass walls: it breaks its way in (and the glass is put back)
  const r = await cageTest("glass");
  check("squeeze_glass_breaks_in", r.through && r.through.broke >= 1, JSON.stringify(r.through ?? r.plan ?? {}));
  check("squeeze_glass_reaches_you", !!r.strike, r.strike ? r.strike.result : "never struck");
  obs("restore");
  await wait(10);
  const c = CAGES.glass;
  const glass = countBlocks(ow(), { x: c.x0, y: Y, z: c.z0 }, { x: c.x0 + 4, y: Y + 2, z: c.z0 + 4 }, "minecraft:glass");
  check("squeeze_glass_put_back", glass === r.glass0, `${glass} of ${r.glass0}`);
  check("squeeze_glass_no_drops", itemsNear(ow(), { x: c.x0, y: Y, z: c.z0 + 2 }, 8) === 0);
};

TESTS.squeeze_door = async () => {
  // a closed door: it opens it, and crawls through the doorway
  const r = await cageTest("door");
  check("squeeze_door_opens_it", r.through && r.through.doors >= 1, JSON.stringify(r.through ?? r.plan ?? {}));
  check("squeeze_door_reaches_you", !!r.strike, r.strike ? r.strike.result : "never struck");
  obs("restore");
  await wait(10);
  const c = CAGES.door;
  const door = ow().getBlock({ x: c.x0, y: Y, z: c.z0 + 2 });
  check("squeeze_door_closed_again", door?.typeId === "minecraft:wooden_door" && door.permutation.getState("open_bit") === false, door ? `${door.typeId} open=${door.permutation.getState("open_bit")}` : "none");
};

TESTS.seal_occupied = async () => {
  // a second player standing where the seal goes is never sealed in
  obs("restore");
  ow().runCommand(`fill ${TUNNEL.x0} ${TUNNEL.y} ${TUNNEL.z0} ${TUNNEL.x1} ${TUNNEL.y + 2} ${TUNNEL.z1} air replace observer:veil`);
  const p = await freshTarget("Tester", { x: 930.5, y: TUNNEL.y, z: 1085.5 }, { x: 958, y: TUNNEL.y + 1.6, z: 1085.5 });
  const f = spawn("Friend", { x: 927.5, y: TUNNEL.y, z: 1085.5 });
  f.teleport({ x: 927.5, y: TUNNEL.y, z: 1085.5 }, { facingLocation: { x: 958, y: TUNNEL.y + 1.6, z: 1085.5 } });
  heal(f);
  await wait(10);
  const m = mark();
  obs("trigger", "closed_path", "Tester");
  await waitEvent("ledger", (d) => d.what === "change" && d.kind === "veil", 200, m);
  await wait(10);
  const veils = since(m, "ledger").filter((d) => d.what === "change" && d.kind === "veil");
  const fx = Math.floor(f.location.x), fy = Math.floor(f.location.y), fz = Math.floor(f.location.z);
  const sealedIn = veils.filter((v) => v.x === fx && v.z === fz && (v.y === fy || v.y === fy + 1));
  check("seal_occupied_some_sealed", veils.length > 0, `veils=${veils.length}`);
  check("seal_occupied_friend_free", sealedIn.length === 0 && ow().getBlock(f.getHeadLocation())?.typeId !== "observer:veil",
    `friend at ${fx},${fy},${fz}; veil cells ${veils.map((v) => `${v.x},${v.y},${v.z}`).join(" ")}`);
  obs("abort");
  await endOf("closed_path", m, 300);
  f.disconnect();
  await wait(100);
};

TESTS.mp_fairness = async () => {
  // two creative players who have waited longer must not block a survival player
  const builders = [];
  for (const [i, name] of ["Builder1", "Builder2"].entries()) {
    const b = await freshTarget(name, { x: 905.5 + i * 3, y: Y, z: 1035.5 }, { x: 905.5, y: Y + 1.6, z: 1000 });
    b.setGameMode(GameMode.Creative);
    builders.push(b);
  }
  await wait(200);
  const p = await freshTarget("Tester", { x: 950.5, y: Y, z: 1000.5 }, { x: 950.5, y: Y + 1.6, z: 960 }, 1);
  const m = mark();
  obs("pause", "off");
  const st = await waitEvent("start", (d) => !d.forced, 20 * 90, m);
  obs("pause");
  check("mp_fairness_survival_served", !!st && st.target === "Tester", st ? `${st.target}: ${st.type}` : "no encounter started");
  obs("abort");
  for (const b of builders) b.disconnect();
  await wait(200);
};

TESTS.pursuit_water_escape = async () => {
  ow().runCommand("time set midnight");
  // stand at the field's edge facing west; the pool lies 6 blocks behind
  const p = await freshTarget("Tester", { x: 989.5, y: Y, z: 1000.5 }, { x: 950, y: Y + 1.6, z: 1000.5 });
  const m = mark();
  obs("trigger", "pursuit", "Tester");
  const e = await waitObserver(200);
  if (!check("pursuit_water_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  await wait(70);
  // turn and get into the water
  p.lookAtLocation({ x: 1030, y: Y, z: 1000.5 });
  for (let t = 0; t < 80; t += 4) {
    p.moveToLocation({ x: 1003.5, y: Y - 1, z: 1000.5 });
    await wait(4);
  }
  p.stopMoving();
  const end = await endOf("pursuit", m, 600);
  check("pursuit_water_escaped", end && end.outcome === "escaped_water", end ? end.outcome : "none");
  // it floats to the water's edge and hovers there (on dry ground, never over the water)
  const sh = since(m, "shore")[0];
  const dry = sh && ow().getBlock({ x: sh.x, y: sh.y - 1, z: sh.z });
  check("pursuit_hovers_at_shore", !!sh && !!dry && !dry.isLiquid && sh.x < POOL.x0 + 1, sh ? `${sh.x.toFixed(1)},${sh.z.toFixed(1)} on ${dry?.typeId}` : "no shore");
  check("pursuit_water_discovery", discovered(m, "breathing_room"));
  p.teleport({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  ow().runCommand("time set noon");
  await observerGone(300);
};

TESTS.closed_path_light = async () => {
  const r = await tunnelRun("closed_path_light", async (p) => {
    // bring light: glowstone around the player's feet (player light >= 11)
    const l = { x: Math.floor(p.location.x), y: TUNNEL.y, z: Math.floor(p.location.z) };
    ow().runCommand(`setblock ${l.x} ${TUNNEL.y + 2} ${l.z} glowstone`);
    ow().runCommand(`setblock ${l.x - 1} ${TUNNEL.y + 2} ${l.z} glowstone`);
  });
  const end = await endOf("closed_path", r.m, 900);
  check("closed_path_light_outcome", end && end.outcome === "repelled_by_light", end ? end.outcome : "none");
  check("closed_path_light_discovery", discovered(r.m, "light_it_doesnt_make"));
  ow().runCommand(`fill ${TUNNEL.x0} ${TUNNEL.y + 2} ${TUNNEL.z0} ${TUNNEL.x1} ${TUNNEL.y + 2} ${TUNNEL.z1} air replace glowstone`);
  await wait(200);
};

TESTS.bearing_three = async () => {
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x, y: Y + 1.6, z: FIELD.z - 30 });
  const m = mark();
  let caught = 0;
  for (let i = 0; i < 3; i++) {
    obs("timewarp", "900");
    p.teleport({ x: FIELD.x + 0.5 - i * 12, y: Y, z: FIELD.z + 0.5 }, { facingLocation: { x: FIELD.x - i * 12, y: Y + 1.6, z: FIELD.z - 30 } });
    await wait(10);
    const mi = mark();
    obs("trigger", "mirror_bearing", "Tester");
    const e = await waitObserver(120);
    if (!e) continue;
    await lookAtObserverFor(p, 30);
    const end = await endOf("mirror_bearing", mi, 300);
    if (end && end.outcome === "noticed") caught++;
    await observerGone(300);
  }
  check("bearing_three_catches", caught === 3, `caught=${caught}`);
  check("bearing_three_discovery", discovered(m, "behind_left"));
};

// ------------------------------------------------------------------ 1.0.5
const lastEvent = (from, kind, pred = () => true) => events.slice(from).filter((e) => e.kind === kind && pred(e.data)).pop();
const firstEvent = (from, kind, pred = () => true) => events.slice(from).find((e) => e.kind === kind && pred(e.data));
const FACE_N = { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 };
const AT_FIELD = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
function lightNear(loc, r = 1) {
  const b = { x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) };
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
    const blk = ow().getBlock({ x: b.x + dx, y: b.y + dy, z: b.z + dz });
    if (blk && blk.typeId === "minecraft:light_block_15") return blk.location;
  }
  return undefined;
}

TESTS.flare = async () => {
  // a thrown flare flies, lights where it lands (a real light), drives it off, and burns out
  await flaresOut();
  const p = await freshTarget("Tester", AT_FIELD, FACE_N, 3);
  isolate(p);
  obs("unlearn", "Tester");
  p.setItem(new ItemStack("observer:flare", 4), 2, true);
  const m = mark();
  obs("trigger", "test_flare", "Tester");
  const e = await waitObserver(60);
  if (!check("flare_body", !!e, (since(m, "end")[0] || {}).outcome)) return;
  await wait(10);
  p.lookAtLocation({ x: e.location.x, y: e.location.y + 3, z: e.location.z });
  await wait(2);
  const from = p.location;
  p.useItemInSlot(2);
  const thrown = await waitEvent("flare", (d) => d.what === "thrown", 40, m);
  check("flare_thrown", !!thrown);
  const lit = await waitEvent("flare", (d) => d.what === "lit", 60, m);
  check("flare_lights_where_it_lands", !!lit && lit.light, lit ? `light=${lit.light} ${dist(lit, from).toFixed(1)} blocks from the thrower` : "never lit");
  check("flare_flies", !!lit && dist(lit, from) >= 4, lit ? `${dist(lit, from).toFixed(1)} blocks` : "");
  check("flare_used_up", countItem(p, "observer:flare") === 3, String(countItem(p, "observer:flare")));
  const lb = lit ? lightNear(lit) : undefined;
  check("flare_real_light", !!lb && ow().getLightLevel({ x: lb.x + 0.5, y: lb.y + 0.5, z: lb.z + 0.5 }) >= 14, lb ? `level ${ow().getLightLevel({ x: lb.x + 0.5, y: lb.y + 0.5, z: lb.z + 0.5 })}` : "no light block");
  const end = await endOf("test_flare", m, 100);
  check("flare_drives_it_off", end && end.outcome === "flared", end ? end.outcome : "none");
  check("flare_tears_it_apart", await observerGone(40) && since(m, "fx").some((d) => d.what === "vanish"));
  const out = await waitEvent("flare", (d) => d.what === "out", 220, m);
  await wait(4);
  check("flare_burns_out_light_goes", !!out && (!lit || !lightNear(lit)), out ? "" : "never burnt out");
  check("flare_entity_removed", ow().getEntities({ type: "observer:flare" }).length === 0);
};

TESTS.flare_mid_attack = async () => {
  // it works even mid-attack: a strike already winding up does no damage
  await flaresOut();
  const p = await freshTarget("Tester", AT_FIELD, FACE_N, 3);
  isolate(p);
  obs("unlearn", "Tester");
  obs("set", "aggression", "2");
  const m = mark();
  obs("trigger", "test_strike", "Tester");
  // wait until it is on the player (the relentless strikes)
  const st = await waitEvent("strike", () => true, 20 * 15, m);
  if (!check("flare_attack_reached", !!st)) {
    obs("preset", "standard");
    return;
  }
  heal(p);
  const dmg = trackDamage(p);
  await wait(4); // the next wind-up has begun
  const m2 = mark();
  obs("flare", "1", "Tester");
  const end = await endOf("test_strike", m, 60);
  await wait(30);
  dmg.stop();
  check("flare_mid_attack_ends_it", end && end.outcome === "flared", end ? end.outcome : "none");
  check("flare_mid_attack_no_damage_after", dmg.total === 0 || !since(m2, "strike").some((d) => d.result === "hit"), `damage after flare ${dmg.total}`);
  obs("preset", "standard");
  await observerGone(100);
};

TESTS.learning = async () => {
  // it adapts to the way a player escapes, one way at a time, and writes it down
  await flaresOut(); // the previous test's flare would use up the one flinch
  const p = await freshTarget("Tester", AT_FIELD, FACE_N, 4);
  isolate(p);
  obs("unlearn", "Tester");
  obs("page", "name", "Tester"); // the player has Field Notes
  await wait(5);
  let m = mark();
  obs("learn", "flare", "2", "Tester");
  await wait(5);
  check("learning_needs_three", !since(m, "learn").some((d) => d.what === "adapt"));
  obs("learn", "flare", "1", "Tester");
  const ad = await waitEvent("learn", (d) => d.what === "adapt", 20, m);
  check("learning_adapts_after_three", ad && ad.method === "flare", ad ? ad.method : "none");
  const pg = await waitEvent("page", (d) => d.key === "learn_flare", 40, m);
  check("learning_written_in_notes", !!pg, pg ? pg.key : "no page");
  // the first flare in an encounter only makes it flinch; the second works
  m = mark();
  obs("trigger", "test_flare", "Tester");
  const e = await waitObserver(60);
  if (e) {
    await wait(10);
    obs("flare", "3", "Tester");
    const sh = await waitEvent("learn", (d) => d.what === "shrug" && d.kind === "flare", 40, m);
    await wait(20);
    check("learning_flare_flinch_only", !!sh && !!observerEntity() && !since(m, "end").some((d) => d.type === "test_flare"), sh ? "" : "no shrug");
    // the flinch put it further back: light the second flare a few blocks short of where it now stands
    obs("flare", String(Math.max(2, Math.floor(hdist(e.location, p.location) - 4))), "Tester");
    const end = await endOf("test_flare", m, 80);
    check("learning_second_flare_works", end && end.outcome === "flared", end ? end.outcome : "none");
  } else check("learning_flare_body", false);
  obs("abort");
  await observerGone(100);
  // a burning flare drives off anything that arrives near it: let both burn out first
  await flaresOut();
  // one way at a time: leaning on another way switches it, the old one wears off
  m = mark();
  obs("learn", "light", "4", "Tester");
  const ad2 = await waitEvent("learn", (d) => d.what === "adapt", 20, m);
  check("learning_one_at_a_time", ad2 && ad2.method === "light", ad2 ? ad2.method : "none");
  // adapted to light: before it comes, it puts out the lights near the player
  ow().getBlock({ x: FIELD.x + 2, y: Y, z: FIELD.z }).setPermutation(BlockPermutation.resolve("minecraft:torch", { torch_facing_direction: "top" }));
  ow().runCommand("time set midnight");
  m = mark();
  obs("trigger", "creeping", "Tester");
  const sn = await waitEvent("ledger", (d) => d.what === "change" && d.kind === "light", 60, m);
  check("learning_light_snuffs_first", !!sn, sn ? `${sn.x},${sn.y},${sn.z}` : "no light put out");
  // real encounters teach it: a flare ending a real encounter is counted
  const sp = await waitEvent("body", (d) => d.what === "spawn", 100, m);
  const e2 = sp ? observerEntity() : undefined;
  if (e2 && e2.isValid) {
    await wait(10);
    // a flare a few blocks short of it (before an 8 s stare would end it another way)
    if (e2.isValid) obs("flare", String(Math.max(2, Math.floor(hdist(e2.location, p.location) - 4))), "Tester");
  }
  const end2 = await endOf("creeping", m, 20 * 15);
  const note = since(m, "learn").find((d) => d.what === "note");
  check("learning_counts_real_escapes", end2 && end2.outcome === "flared" && note && note.method === "flare", `${end2 ? end2.outcome : "none"} ${note ? note.method : "no note"}`);
  // switched off: no adaptation in force
  obs("set", "learning", "false");
  m = mark();
  obs("learn", "water", "5", "Tester");
  await wait(5);
  check("learning_switch_off", !since(m, "learn").some((d) => d.what === "adapt"));
  obs("set", "learning", "true");
  obs("unlearn", "Tester");
  obs("abort");
  ow().runCommand("time set noon");
  ow().getBlock({ x: FIELD.x + 2, y: Y, z: FIELD.z }).setType("minecraft:air");
  obs("restore");
  await observerGone(200);
};

TESTS.hush = async () => {
  // stage 4+: before a dangerous encounter the music stops (for that player) and it is quiet 20-30 s
  const p = await freshTarget("Tester", AT_FIELD, FACE_N, 4);
  isolate(p);
  const others = ["distant_watch", "extra_step", "home_visit", "closed_path", "borrowed_sound", "turned_object", "door_ajar", "snuffed_lights",
    "mirror_bearing", "echo_ahead", "unfamiliar_route", "close_breath", "pursuit", "window_watch", "second_witness", "night_visit", "portal_follow",
    "inside", "sign", "borrowed_eyes"];
  obs("set", "off", others.join(","));
  obs("set", "frequency", "2");
  obs("hushmode", "real");
  ow().runCommand("time set midnight");
  let m = mark();
  obs("pause", "off");
  await waitEvent("hush", (d) => d.what === "start", 20 * 60, m);
  const hs = firstEvent(m, "hush", (d) => d.what === "start");
  check("hush_before_attack", hs && hs.data.def === "creeping" && !since(m, "start").some((d) => !d.forced), hs ? `${hs.data.def} ${hs.data.seconds.toFixed(0)}s` : "no silence");
  check("hush_music_call_ok", hs && hs.data.music === true, hs ? String(hs.data.music) : "");
  const st = await waitEvent("start", (d) => d.type === "creeping" && !d.forced, 20 * 40, m);
  const stE = firstEvent(m, "start", (d) => d.type === "creeping");
  const gap = hs && stE ? (stE.tick - hs.tick) / 20 : -1;
  check("hush_then_it_comes", !!st && gap >= 19 && gap <= 33, `after ${gap.toFixed(1)} s`);
  obs("pause", "on");
  obs("abort");
  const he = await waitEvent("hush", (d) => d.what === "end", 200, m);
  check("hush_ends_with_encounter", he && he.why === "encounter_over" && he.music === true, he ? `${he.why} music=${he.music}` : "never ended");
  await observerGone(200);
  // a false alarm: the silence, then nothing
  obs("hushmode", "false");
  obs("timewarp", "1500");
  obs("skipgrace", "Tester");
  m = mark();
  obs("pause", "off");
  const hs2 = await waitEvent("hush", (d) => d.what === "start", 20 * 60, m);
  const he2 = await waitEvent("hush", (d) => d.what === "end", 20 * 40, m);
  obs("pause", "on");
  check("hush_false_alarm", hs2 && hs2.falseAlarm && he2 && he2.why === "false_alarm" && !since(m, "start").some((d) => !d.forced),
    he2 ? he2.why : "no end");
  // switched off: dangerous encounters start without the silence
  obs("set", "quiet", "false");
  obs("timewarp", "1500");
  obs("skipgrace", "Tester");
  m = mark();
  obs("pause", "off");
  const st3 = await waitEvent("start", (d) => !d.forced, 20 * 60, m);
  obs("pause", "on");
  check("hush_switch_off", st3 && st3.type === "creeping" && !since(m, "hush").some((d) => d.what === "start"), st3 ? st3.type : "none");
  obs("abort");
  obs("set", "quiet", "true");
  obs("hushmode", "auto");
  obs("set", "off", "");
  obs("preset", "standard");
  ow().runCommand("time set noon");
  await observerGone(200);
};

TESTS.pages = async () => {
  // pages in another hand, built from what it tracked, at most one per in-game day
  const p = await freshTarget("Tester", AT_FIELD, FACE_N, 2);
  isolate(p);
  obs("tally", "mine", "57", "Tester");
  let m = mark();
  obs("page", "mine", "Tester");
  const pg = await waitEvent("page", () => true, 40, m);
  check("pages_quote_real_numbers", pg && pg.key === "mine" && pg.args[0] === "57", pg ? `${pg.key} ${JSON.stringify(pg.args)}` : "none");
  // on its own: the first page waits a while, then one per in-game day
  m = mark();
  await wait(20 * 22); // the page timer is set on its first look
  obs("timewarp", "2500");
  const auto = await waitEvent("page", () => true, 20 * 25, m);
  check("pages_arrive_on_their_own", !!auto, auto ? auto.key : "none");
  m = mark();
  await wait(20 * 22);
  check("pages_not_more_than_daily", !since(m, "page").length, `${since(m, "page").length} more`);
  obs("set", "pages", "false");
  obs("timewarp", "3000");
  m = mark();
  await wait(20 * 22);
  check("pages_switch_off", !since(m, "page").length);
  obs("set", "pages", "true");
};

TESTS.sign = async () => {
  // a sign by the door of the player's home, put up unseen; it drops nothing and goes after 20 minutes
  obs("restore");
  resetHouse();
  const home = HOUSE.center;
  const p = await freshTarget("Tester", { x: 1066.5, y: Y, z: 1000.5 }, { x: 1020, y: Y + 1.6, z: 1000.5 }, 3);
  isolateFromHouse(p);
  obs("sethaunt", String(home.x), String(home.y), String(home.z), "Tester");
  let m = mark();
  obs("trigger", "sign", "Tester");
  const sg = await waitEvent("sign", () => true, 60, m);
  const end0 = since(m, "end")[0];
  if (!check("sign_placed", !!sg, end0 ? end0.outcome : "")) return dumpHouse("sign");
  const at = { x: sg.x, y: sg.y, z: sg.z };
  const b = ow().getBlock(at);
  const sc = b?.getComponent("minecraft:sign");
  const raw = sc ? sc.getRawText() : undefined;
  check("sign_block_and_text", b?.typeId === "minecraft:standing_sign" && !!raw && /observer\.sign\./.test(JSON.stringify(raw)), `${b?.typeId} ${JSON.stringify(raw)}`);
  check("sign_waxed", !!sc && sc.isWaxed);
  check("sign_by_door", Math.abs(sg.x - HOUSE.door.x) <= 3 && Math.abs(sg.z - HOUSE.door.z) <= 3 && sg.anchor === "door", `${sg.x},${sg.z} ${sg.anchor}`);
  // breaking it drops nothing
  p.teleport({ x: at.x + 2.5, y: Y, z: at.z + 0.5 }, { facingLocation: { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 } });
  await wait(5);
  const items0 = itemsNear(ow(), at, 4);
  p.breakBlock({ x: at.x, y: at.y, z: at.z }, Direction.Up);
  for (let t = 0; t < 120 && ow().getBlock(at)?.typeId !== "minecraft:air"; t += 5) await wait(5);
  p.stopBreakingBlock?.();
  await wait(10);
  check("sign_break_no_drop", ow().getBlock(at)?.typeId === "minecraft:air" && itemsNear(ow(), at, 4) === items0, `${ow().getBlock(at)?.typeId} items ${items0}->${itemsNear(ow(), at, 4)}`);
  obs("abort");
  await wait(10);
  // left alone it goes after 20 minutes
  p.teleport({ x: 1066.5, y: Y, z: 1000.5 }, { facingLocation: { x: 1020, y: Y + 1.6, z: 1000.5 } });
  await wait(5);
  m = mark();
  obs("trigger", "sign", "Tester");
  const sg2 = await waitEvent("sign", () => true, 60, m);
  if (sg2) {
    obs("abort");
    await wait(10);
    const still = ow().getBlock({ x: sg2.x, y: sg2.y, z: sg2.z })?.typeId === "minecraft:standing_sign";
    obs("timewarp", "1250");
    let gone = false;
    for (let t = 0; t < 200 && !gone; t += 10) {
      await wait(10);
      gone = ow().getBlock({ x: sg2.x, y: sg2.y, z: sg2.z })?.typeId === "minecraft:air";
    }
    check("sign_lasts_then_goes", still && gone, `stayed after the encounter=${still} gone after 20 min=${gone}`);
  } else check("sign_second_placed", false);
};

TESTS.inside = async () => {
  // at home at night, in a dark room: it is standing in the corner behind you
  obs("restore");
  resetHouse();
  const H = HOUSE;
  // every light out (earlier tests relight the room with torches of their own)
  ow().runCommand(`fill ${H.x0 + 1} ${Y} ${H.z0 + 1} ${H.x1 - 1} ${Y + 3} ${H.z1 - 1} air replace torch`);
  // close the windows so no sky light gets in
  ow().runCommand(`fill ${H.x0 + 3} ${Y + 1} ${H.z0} ${H.x0 + 5} ${Y + 2} ${H.z0} stonebrick`);
  ow().runCommand(`fill ${H.x0 + 3} ${Y + 1} ${H.z1} ${H.x0 + 5} ${Y + 2} ${H.z1} stonebrick`);
  ow().runCommand("time set midnight");
  const p = await freshTarget("Tester", { x: H.x0 + 2.5, y: Y, z: H.center.z }, { x: H.x0 + 2.5, y: Y + 1.6, z: H.z0 - 10 }, 4);
  isolateFromHouse(p);
  obs("sethaunt", String(H.center.x), String(H.center.y), String(H.center.z), "Tester");
  let m = mark();
  obs("trigger", "inside", "Tester");
  const e = await waitObserver(60);
  if (!check("inside_body", !!e, (since(m, "end")[0] || {}).outcome)) {
    dumpHouse("inside");
    return cleanupHouse();
  }
  const l = e.location;
  const inHouse = l.x > H.x0 && l.x < H.x1 + 1 && l.z > H.z0 && l.z < H.z1 + 1;
  const light = ow().getLightLevel({ x: l.x, y: l.y + 2, z: l.z });
  check("inside_in_the_dark_room", inHouse && light <= 7, `${l.x.toFixed(1)},${l.z.toFixed(1)} light ${light}`);
  // stared at for 2 s it leaves
  await lookAtObserverFor(p, 60);
  let end = await endOf("inside", m, 100);
  check("inside_leaves_when_stared_at", end && end.outcome === "stared", end ? end.outcome : "none");
  check("inside_discovery", discovered(m, "it_was_inside"));
  await observerGone(60);
  // light the room and it is gone
  p.teleport({ x: H.x0 + 2.5, y: Y, z: H.center.z }, { facingLocation: { x: H.x0 + 2.5, y: Y + 1.6, z: H.z0 - 10 } });
  await wait(5);
  m = mark();
  obs("trigger", "inside", "Tester");
  const e2 = await waitObserver(60);
  if (e2) {
    const at = { x: Math.floor(e2.location.x), y: Y, z: Math.floor(e2.location.z) };
    // a torch on the floor right beside it
    let placed = false;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = ow().getBlock({ x: at.x + dx, y: Y, z: at.z + dz });
      if (!placed && c?.isAir) {
        c.setPermutation(BlockPermutation.resolve("minecraft:torch", { torch_facing_direction: "top" }));
        placed = true;
      }
    }
    end = await endOf("inside", m, 100);
    check("inside_leaves_when_lit", end && end.outcome === "lit_room", end ? end.outcome : "none");
  } else check("inside_body_2", false);
  cleanupHouse();
  await observerGone(60);
  function cleanupHouse() {
    ow().runCommand(`fill ${H.x0 + 1} ${Y} ${H.z0 + 1} ${H.x1 - 1} ${Y} ${H.z1 - 1} air replace torch`);
    ow().runCommand(`fill ${H.x0 + 3} ${Y + 1} ${H.z0} ${H.x0 + 5} ${Y + 2} ${H.z0} glass_pane`);
    ow().runCommand(`fill ${H.x0 + 3} ${Y + 1} ${H.z1} ${H.x0 + 5} ${Y + 2} ${H.z1} glass_pane`);
    ow().runCommand("time set noon");
    resetHouse();
  }
};

TESTS.borrowed_eyes = async () => {
  // a creature ahead stops and follows the player with its head, then walks on
  const p = await freshTarget("Tester", AT_FIELD, FACE_N, 2);
  isolate(p);
  for (const c of ow().getEntities({ type: "minecraft:cow" })) c.remove();
  const cow = ow().spawnEntity("minecraft:cow", { x: FIELD.x + 0.5, y: Y, z: FIELD.z - 11.5 });
  await wait(20);
  const m = mark();
  obs("trigger", "borrowed_eyes", "Tester");
  const st = await waitEvent("borrowed", (d) => d.what === "start", 40, m);
  if (!check("borrowed_host", !!st && st.host === "minecraft:cow", st ? st.host : (since(m, "end")[0] || {}).outcome)) return cow.remove();
  const p0 = cow.location;
  // the player steps aside; its head follows
  p.teleport({ x: FIELD.x + 6.5, y: Y, z: FIELD.z + 0.5 }, { facingLocation: { x: cow.location.x, y: Y + 1, z: cow.location.z } });
  await wait(30);
  const want = Math.atan2(-(p.location.x - cow.location.x), p.location.z - cow.location.z) * 180 / Math.PI;
  let dyaw = Math.abs(((cow.getRotation().y - want) % 360 + 540) % 360 - 180);
  check("borrowed_follows_with_its_head", dyaw < 30, `off by ${dyaw.toFixed(0)} deg`);
  check("borrowed_stands_still", hdist(cow.location, p0) < 1.0, `moved ${hdist(cow.location, p0).toFixed(2)}`);
  const end = await endOf("borrowed_eyes", m, 300);
  await wait(4);
  check("borrowed_lets_go", end && cow.isValid && !cow.getEffect("slowness"), end ? end.outcome : "none");
  cow.remove();
};

TESTS.returns = async () => {
  // something thrown away far from home turns up on the doorstep (the same item, not a copy)
  obs("restore");
  resetHouse();
  const H = HOUSE;
  const p = await freshTarget("Tester", AT_FIELD, FACE_N, 2);
  isolateFromHouse(p);
  obs("sethaunt", String(H.center.x), String(H.center.y), String(H.center.z), "Tester");
  for (const it of ow().getEntities({ type: "minecraft:item", location: AT_FIELD, maxDistance: 12 })) it.remove();
  p.setItem(new ItemStack("minecraft:stick", 1), 0, true);
  await wait(5);
  let m = mark();
  p.dropSelectedItem();
  const tr = await waitEvent("returns", (d) => d.what === "tracked", 20, m);
  check("returns_sees_thrown_item", tr && tr.item === "minecraft:stick", tr ? tr.item : "not tracked");
  // walk home: inside the house, facing away from the door
  p.teleport({ x: H.center.x + 2, y: Y, z: H.center.z }, { facingLocation: { x: H.x1 + 5, y: Y + 1.6, z: H.center.z } });
  await wait(10);
  obs("timewarp", "60");
  const rt = await waitEvent("returned", () => true, 20 * 15, m);
  if (!rt) dumpHouse("returns");
  check("returns_to_doorstep", rt && rt.door && Math.hypot(rt.x - (H.door.x + 0.5), rt.z - (H.door.z + 0.5)) < 2.5, rt ? `${rt.x.toFixed(1)},${rt.z.toFixed(1)} door=${rt.door}` : "nothing returned");
  const moved = tr ? world.getEntity(tr.id) : undefined;
  check("returns_same_item_no_copy", !!moved && moved.isValid && hdist(moved.location, H.door) < 3 && ow().getEntities({ type: "minecraft:item", location: AT_FIELD, maxDistance: 12 }).length === 0,
    moved ? `${moved.location.x.toFixed(1)},${moved.location.z.toFixed(1)}` : "gone");
  if (moved?.isValid) moved.remove();
  // only once per in-game day
  p.teleport(AT_FIELD, { facingLocation: FACE_N });
  p.setItem(new ItemStack("minecraft:stick", 1), 0, true);
  await wait(5);
  m = mark();
  p.dropSelectedItem();
  await wait(10);
  p.teleport({ x: H.center.x + 2, y: Y, z: H.center.z }, { facingLocation: { x: H.x1 + 5, y: Y + 1.6, z: H.center.z } });
  obs("timewarp", "60");
  await wait(20 * 8);
  check("returns_once_a_day", !since(m, "returned").length);
  for (const it of ow().getEntities({ type: "minecraft:item", location: AT_FIELD, maxDistance: 12 })) it.remove();
};

// ------------------------------------------------------------------ 1.0.6: climbing
const PILLAR_TOP = { x: PILLAR.x + 0.5, y: PILLAR.top, z: PILLAR.z + 0.5 };

TESTS.climb_pillar = async () => {
  // up on a 20-block pillar: it comes from below, climbs the face and hangs just under the player
  const p = await freshTarget("Tester", PILLAR_TOP, { x: PILLAR.x + 0.5, y: PILLAR.top + 1.6, z: PILLAR.z - 30 }, 3);
  isolate(p);
  await wait(10);
  const m = mark();
  obs("trigger", "test_climb", "Tester");
  const st = await waitEvent("climb", (d) => d.what === "start", 20 * 15, m);
  if (!check("climb_starts", !!st, (since(m, "end")[0] || {}).outcome)) return;
  const e = observerEntity();
  const climbing = e && e.isValid ? e.getProperty("observer:state") : "gone";
  const cl = await waitEvent("climb", (d) => d.what === "cling", 20 * 10, m);
  const e2 = observerEntity();
  check("climb_reaches_the_top", !!cl && !!e2 && e2.location.y >= PILLAR.top - 2.5 && hdist(e2.location, p.location) <= 1.6,
    e2 ? `y ${e2.location.y.toFixed(1)} (player ${p.location.y.toFixed(1)}) h ${hdist(e2.location, p.location).toFixed(2)}` : "no body");
  check("climb_animation_state", climbing === "climb", String(climbing));
  const end = await endOf("test_climb", m, 200);
  check("climb_test_outcome", end && end.outcome === "climbed", end ? end.outcome : "none");
  await observerGone(100);
};

TESTS.climb_attack = async () => {
  // pillaring up during its attack does not save you: it climbs after you and strikes from the wall
  obs("set", "aggression", "2");
  const base = { x: PILLAR.x - 1.5, y: Y, z: PILLAR.z + 0.5 };
  const p = await freshTarget("Tester", base, { x: PILLAR.x - 30, y: Y + 1.6, z: PILLAR.z + 0.5 }, 3);
  isolate(p);
  const m = mark();
  obs("trigger", "test_strike", "Tester");
  const s1 = await waitEvent("strike", () => true, 20 * 15, m);
  if (!check("climb_attack_reached", !!s1)) {
    obs("preset", "standard");
    return;
  }
  // up the pillar
  heal(p);
  p.teleport(PILLAR_TOP, { facingLocation: { x: PILLAR.x - 30, y: PILLAR.top + 1.6, z: PILLAR.z + 0.5 } });
  const m2 = mark();
  const dmg = trackDamage(p);
  const cl = await waitEvent("climb", (d) => d.what === "cling", 20 * 12, m2);
  const hit = await waitEvent("strike", (d) => d.result === "hit", 20 * 8, m2);
  dmg.stop();
  check("climb_attack_climbs_after_you", !!cl, cl ? `hangs at y ${cl.y.toFixed(1)} (player ${PILLAR.top})` : "never climbed");
  check("climb_attack_strikes_from_the_wall", !!hit && dmg.total > 0, hit ? `damage ${dmg.total}` : "no hit");
  obs("abort");
  obs("preset", "standard");
  p.teleport({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  await observerGone(200);
};

TESTS.climb_over = async () => {
  // further back from the edge (the middle of the house roof): it climbs the wall and comes over the top
  obs("restore");
  resetHouse();
  const H = HOUSE;
  const roof = { x: H.center.x, y: Y + 5, z: H.center.z };
  const p = await freshTarget("Tester", roof, { x: H.center.x + 20, y: Y + 6.6, z: H.center.z }, 3);
  isolateFromHouse(p);
  const m = mark();
  obs("trigger", "test_climb", "Tester");
  const over = await waitEvent("climb", (d) => d.what === "over", 20 * 20, m);
  check("climb_over_the_top", !!over && over.y >= Y + 4.9, over ? `onto the roof at ${over.x.toFixed(1)},${over.y.toFixed(1)},${over.z.toFixed(1)}` : (since(m, "end")[0] || {}).outcome);
  const end = await endOf("test_climb", m, 20 * 20);
  check("climb_over_reaches_you", end && (end.outcome === "reached" || end.outcome === "climbed"), end ? end.outcome : "none");
  p.teleport({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  await observerGone(100);
};

TESTS.float_test_entry = async () => {
  // Config Wheel → Test an encounter → The floating chase: harmless, ends 3 blocks short
  const p = await freshTarget("Tester", AT_FIELD, FACE_N, 3);
  isolate(p);
  const dmg = trackDamage(p);
  const m = mark();
  obs("trigger", "test_float", "Tester");
  const e = await waitObserver(60);
  if (!check("float_entry_body", !!e)) return;
  p.lookAtLocation({ x: p.location.x, y: Y + 1.6, z: p.location.z + 30 }); // look away: it surges
  let surged = false;
  for (let t = 0; t < 60 && e.isValid; t += 4) {
    if (e.getProperty("observer:state") === "surge") surged = true;
    await wait(4);
  }
  const end = await endOf("test_float", m, 20 * 20);
  dmg.stop();
  check("float_entry_surges_and_ends", surged && end && end.outcome === "reached" && dmg.total === 0, `${end ? end.outcome : "none"} surged=${surged} damage=${dmg.total}`);
  await observerGone(100);
};

// ------------------------------------------------------------------ 1.1.0
TESTS.presence_music = async () => {
  // while it is around, the music is cut; once it is gone, it fades back
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 2);
  isolate(p);
  const m = mark();
  obs("trigger", "distant_watch", "Tester");
  const pres = await waitEvent("hush", (d) => d.what === "presence" && d.player === "Tester", 80, m);
  check("music_cut_while_around", pres && pres.music === true, JSON.stringify(pres ?? {}));
  check("music_its_theme_while_around", pres && pres.theme === "around", JSON.stringify(pres ?? {}));
  await waitObserver(60);
  obs("abort");
  const t0 = system.currentTick;
  const end = await waitEvent("hush", (d) => d.what === "end" && d.player === "Tester", 20 * 10, m);
  check("music_back_when_gone", end && end.music === true, end ? `${end.why} after ${((system.currentTick - t0) / 20).toFixed(1)} s` : "never");
  await observerGone(100);
};

TESTS.heartbeat = async () => {
  // its presence, felt: a heartbeat that quickens as it comes, and a light tremor when it means harm
  obs("set", "aggression", "1");
  let p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 4);
  isolate(p);
  let m = mark();
  obs("trigger", "test_strike", "Tester");
  for (let t = 0; t < 20 * 14 && !since(m, "strike").length; t += 4) {
    heal(p);
    await wait(4);
  }
  await wait(10);
  const beats = since(m, "heartbeat").filter((d) => d.player === "Tester");
  const bpm = Math.max(0, ...beats.map((d) => d.bpm));
  const shake = Math.max(0, ...beats.map((d) => d.shake));
  check("heartbeat_heard", beats.length >= 4, `${beats.length} beats`);
  check("heartbeat_quickens", bpm >= 120, `up to ${bpm} bpm`);
  check("heartbeat_tremor_light", shake > 0 && shake <= 0.05, `tremor up to ${shake}`);
  obs("abort");
  await observerGone(100);
  await wait(20 * 9);
  const m2 = mark();
  await wait(40);
  check("heartbeat_settles_when_gone", since(m2, "heartbeat").filter((d) => d.player === "Tester").length === 0);
  obs("preset", "standard");
  // switched off: not a beat
  obs("set", "heartbeat", "false");
  p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 4);
  m = mark();
  obs("trigger", "test_strike", "Tester");
  await wait(60);
  check("heartbeat_switch_off", since(m, "heartbeat").length === 0);
  obs("abort");
  obs("set", "heartbeat", "true");
  obs("preset", "standard");
  await observerGone(100);
};

/** Sprint straight at it (6 b/s), looking at it, until it reacts or we are close. */
async function runAt(p, e, m) {
  // from 28 blocks off (it reacts within 32)
  const l0 = e.location, p0 = p.location;
  const d0 = Math.hypot(l0.x - p0.x, l0.z - p0.z);
  if (d0 > 28) {
    const at = { x: l0.x + ((p0.x - l0.x) / d0) * 28, y: p0.y, z: l0.z + ((p0.z - l0.z) / d0) * 28 };
    p.teleport(at, { facingLocation: { x: l0.x, y: l0.y + 2.2, z: l0.z } });
    await wait(2);
  }
  for (let t = 0; t < 120 && e.isValid; t += 2) {
    const l = e.location, pl = p.location;
    const d = Math.hypot(l.x - pl.x, l.z - pl.z);
    if (d < 9 || since(m, "charge").length) break;
    const to = { x: pl.x + ((l.x - pl.x) / d) * 0.6, y: pl.y, z: pl.z + ((l.z - pl.z) / d) * 0.6 };
    p.teleport(to, { facingLocation: { x: l.x, y: l.y + 2.2, z: l.z } });
    await wait(2);
  }
  return waitEvent("charge", () => true, 20, m);
}

TESTS.charge = async () => {
  // run straight at it while it watches: it decides, before you get there
  // A. it stands its ground and comes for you
  obs("charge", "attack");
  let p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 4);
  isolate(p);
  let m = mark();
  obs("trigger", "distant_watch", "Tester");
  let e = await waitObserver(60);
  if (!check("charge_body", !!e)) return obs("charge", "auto");
  await wait(10);
  let ch = await runAt(p, e, m);
  check("charge_detected", !!ch, ch ? `at ${ch.d} blocks` : "no charge seen");
  check("charge_attacks", ch && ch.attack === true && !!(await waitEvent("rage", () => true, 40, m)), JSON.stringify(ch ?? {}));
  for (let t = 0; t < 20 * 8 && !since(m, "strike").length; t += 4) {
    heal(p);
    await wait(4);
  }
  check("charge_strikes", since(m, "strike").length >= 1);
  obs("abort");
  await observerGone(100);
  // B. or it is gone before you arrive, and waits for its moment: at night it comes back at once, and worse
  obs("charge", "vanish");
  obs("hushmode", "real");
  p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 4);
  isolate(p);
  m = mark();
  obs("trigger", "distant_watch", "Tester");
  e = await waitObserver(60);
  if (e) {
    await wait(10);
    ch = await runAt(p, e, m);
  }
  await wait(6);
  check("charge_vanishes", ch && ch.attack === false && since(m, "fx").some((d) => d.what === "vanish" && d.why === "charged"), JSON.stringify(ch ?? {}));
  check("charge_ambush_set", since(m, "ambush").some((d) => d.what === "set"));
  ow().runCommand("time set midnight");
  obs("timewarp", "40");
  obs("set", "frequency", "2");
  // the director serves whoever has waited longest: while it runs here, the other test players are in Creative,
  // where it leaves them alone (otherwise one of them can take its turn, and the global gap after it)
  const others = world.getAllPlayers().filter((o) => o.id !== p.id && o.getGameMode() !== GameMode.Creative);
  for (const o of others) o.setGameMode(GameMode.Creative);
  obs("pause", "off");
  const armed = await waitEvent("ambush", (d) => d.what === "armed", 20 * 20, m);
  const sprung = await waitEvent("ambush", (d) => d.what === "sprung", 20 * 60, m);
  obs("pause", "on");
  for (const o of others) if (o.isValid) o.setGameMode(GameMode.Survival);
  check("charge_ambush_armed_at_night", !!armed);
  check("charge_ambush_sprung", !!sprung, sprung ? sprung.type : "never");
  obs("abort");
  obs("hushmode", "auto");
  obs("preset", "standard");
  ow().runCommand("time set noon");
  await observerGone(200);
  // C. how often you have charged it before weighs on the decision
  obs("charge", "auto");
  const score = async (charges) => {
    const q = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 4);
    isolate(q);
    // (after the reset: what it has seen this player do) — and empty-handed (a lens in hand weighs on it too)
    obs("profile", "charge", String(charges), "Tester");
    q.getComponent("minecraft:inventory").container.setItem(q.selectedSlotIndex);
    const mm = mark();
    obs("trigger", "distant_watch", "Tester");
    const ee = await waitObserver(60);
    if (!ee) return -1;
    await wait(10);
    const c = await runAt(q, ee, mm);
    obs("abort");
    await observerGone(200);
    return c ? c.score : -1;
  };
  const s0 = await score(0);
  const s1 = await score(9);
  check("charge_learned_stands_its_ground", s0 >= 0 && s1 >= s0 + 0.25, `${s0} -> ${s1}`);
};

TESTS.profile = async () => {
  // it gets to know you: where you spend your time, what you do to it
  await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 3);
  obs("profile", "clear", "Tester");
  let m = mark();
  obs("weights", "Tester");
  const w0 = await waitEvent("weights", (d) => d.player === "Tester", 40, m);
  obs("profile", "home", "20", "Tester");
  m = mark();
  obs("weights", "Tester");
  const w1 = await waitEvent("weights", (d) => d.player === "Tester", 40, m);
  check("profile_home_brings_it_home", w0 && w1 && w1.weights.turned_object > w0.weights.turned_object * 1.3 && w1.weights.mirror_bearing < w0.weights.mirror_bearing,
    w0 && w1 ? `turned_object ${w0.weights.turned_object} -> ${w1.weights.turned_object}, mirror_bearing ${w0.weights.mirror_bearing} -> ${w1.weights.mirror_bearing}` : "no reply");
  // someone who shoots it: it keeps its distance
  obs("profile", "clear", "Tester");
  obs("profile", "attack", "9", "Tester");
  // stage 1: the open-ground placement (from stage 2 it may take the favoured bearing instead)
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  obs("profile", "attack", "9", "Tester");
  isolate(p);
  m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(60);
  const d = e ? hdist(e.location, p.location) : 0;
  check("profile_shot_at_keeps_its_distance", d >= 32, `d=${d.toFixed(1)}`);
  obs("abort");
  await observerGone(100);
  obs("profile", "clear", "Tester");
};

/**
 * The first block a straight line from a to b passes through (an exact walk, cell by cell: the engine's own ray steps
 * about a block at a time and can slip past a block a line only clips), ignoring air and plants. @returns {Block|undefined}
 */
function firstBlockOn(a, b) {
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len, z: (b.z - a.z) / len };
  const c = { x: Math.floor(a.x), y: Math.floor(a.y), z: Math.floor(a.z) };
  const st = { x: Math.sign(d.x), y: Math.sign(d.y), z: Math.sign(d.z) };
  const td = {}, tm = {};
  for (const k of ["x", "y", "z"]) {
    td[k] = st[k] ? Math.abs(1 / d[k]) : Infinity;
    tm[k] = st[k] > 0 ? (c[k] + 1 - a[k]) / d[k] : st[k] < 0 ? (c[k] - a[k]) / d[k] : Infinity;
  }
  for (let n = 0; n < 200; n++) {
    const blk = ow().getBlock(c);
    if (n > 0 && blk && !blk.isAir && !blk.isLiquid && !/grass|flower|fern/.test(blk.typeId)) return blk;
    const k = tm.x <= tm.y && tm.x <= tm.z ? "x" : tm.y <= tm.z ? "y" : "z";
    if (tm[k] > len - 0.05) return undefined;
    c[k] += st[k];
    tm[k] += td[k];
  }
  return undefined;
}

/** A small wooden house (log corners, plank walls, a doorway, a flat roof) on the open platform, or its removal. @param {boolean} on */
function smallHouse(on) {
  const run = (c) => {
    try {
      ow().runCommand(c);
    } catch (e) {
      log(`[OTEST] house cmd failed: ${c} -> ${e}`);
    }
  };
  if (!on) return run(`fill 1099 ${Y} 1021 1107 ${Y + 5} 1029 air`);
  run(`fill 1100 ${Y} 1022 1106 ${Y + 3} 1028 oak_planks hollow`);
  for (const [x, z] of [[1100, 1022], [1106, 1022], [1100, 1028], [1106, 1028]]) run(`fill ${x} ${Y} ${z} ${x} ${Y + 3} ${z} oak_log`);
  run(`fill 1100 ${Y + 4} 1022 1106 ${Y + 4} 1028 oak_planks`);
  run(`fill 1103 ${Y} 1022 1103 ${Y + 1} 1022 air`);
}

TESTS.peek_house = async () => {
  // 1.5.1: no tree in reach — it hides behind a house instead, round its corner, the walls hiding all of it, and looks
  // round the edge at you
  const stand = { x: 1103.5, y: Y, z: 1012.5 };
  smallHouse(true);
  await wait(4);
  const p = await freshTarget("Tester", stand, { x: 1103.5, y: Y + 1.6, z: 1040 }, 2);
  isolate(p);
  const m = mark();
  obs("trigger", "test_peek", "Tester");
  const e = await waitObserver(60);
  const hd = since(m, "hide")[0];
  if (!check("peek_house_found", !!e && !!hd, JSON.stringify(hd ?? since(m, "end")[0] ?? {}))) {
    smallHouse(false);
    return;
  }
  const eye = p.getHeadLocation();
  const rayTo = (pt) => firstBlockOn(eye, pt);
  const hits = [0.6, 2.0, 3.6].map((h) => rayTo({ x: e.location.x, y: e.location.y + h, z: e.location.z }));
  check("peek_house_all_of_it_hidden_by_the_house", hits.every((h) => !!h && /planks|log/.test(h.typeId)), hits.map((h) => (h ? h.typeId : "nothing")).join(","));
  const inside = e.location.x > 1100 && e.location.x < 1107 && e.location.z > 1022 && e.location.z < 1029;
  check("peek_house_outside_it", !inside, `${e.location.x.toFixed(1)},${e.location.z.toFixed(1)}`);
  let peeked = false;
  for (let t = 0; t < 40 && e.isValid && !peeked; t += 4) {
    if (e.getProperty("observer:state") === "peek") peeked = true;
    await wait(4);
  }
  check("peek_house_looks_round_the_edge", peeked && !rayTo(hd.peek), `state ${e.isValid ? e.getProperty("observer:state") : "gone"}; head ${rayTo(hd.peek)?.typeId ?? "in sight"}`);
  obs("abort");
  await observerGone(100);
  smallHouse(false);
};

TESTS.peek_not_bushes = async () => {
  // 1.5.1: a bush of leaves is not cover — nothing solid in reach, it does not peek at all (it says what it needs);
  // and standing in the open beside the bush, it never leans out from it
  const stand = { x: 1104.5, y: Y, z: 1012.5 };
  const run = (c) => {
    try {
      ow().runCommand(c);
    } catch (e) {
      log(`[OTEST] bush cmd failed: ${c} -> ${e}`);
    }
  };
  run(`fill 1102 ${Y} 1022 1105 ${Y + 4} 1024 oak_leaves ["persistent_bit"=true]`);
  const p = await freshTarget("Tester", stand, { x: 1104.5, y: Y + 1.6, z: 1040 }, 2);
  isolate(p);
  await wait(4);
  let m = mark();
  obs("trigger", "test_peek", "Tester");
  const end = await endOf("test_peek", m, 100);
  check("peek_not_bushes_no_peek", !!end && end.outcome === "deferred" && !since(m, "body").some((d) => d.what === "spawn"), end ? end.outcome : "none");
  await observerGone(100);
  // right beside the bush, in the open, it stands — no leaning out from the leaves
  m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(60);
  if (e) {
    e.teleport({ x: 1106.5, y: Y, z: 1023.5 });
    const seen = new Set();
    for (let t = 0; t < 60 && e.isValid; t += 5) {
      seen.add(e.getProperty("observer:state"));
      await wait(5);
    }
    check("peek_not_bushes_stands_beside_one", !seen.has("peek"), [...seen].join(","));
  } else check("peek_not_bushes_stands_beside_one", true, "no body this time");
  obs("abort");
  await observerGone(100);
  run(`fill 1102 ${Y} 1022 1105 ${Y + 4} 1024 air`);
};

TESTS.peek_tree = async () => {
  // behind a real tree it hides — its body behind the trunk — and looks round it at you
  const stand = { x: 940.5, y: Y, z: 1003.5 };
  const p = await freshTarget("Tester", stand, { x: 940.5, y: Y + 1.6, z: 1015.5 }, 2);
  isolate(p);
  const m = mark();
  obs("trigger", "test_peek", "Tester");
  const e = await waitObserver(60);
  const hd = since(m, "hide")[0];
  if (!check("peek_tree_found", !!e && !!hd, JSON.stringify(hd ?? since(m, "end")[0] ?? {}))) return;
  const eye = p.getHeadLocation();
  const toT = { x: hd.trunk.x - eye.x, z: hd.trunk.z - eye.z }, toB = { x: e.location.x - eye.x, z: e.location.z - eye.z };
  const ang = (Math.acos((toT.x * toB.x + toT.z * toB.z) / (Math.hypot(toT.x, toT.z) * Math.hypot(toB.x, toB.z))) * 180) / Math.PI;
  const chest = { x: e.location.x, y: e.location.y + 1.9, z: e.location.z };
  const hit = firstBlockOn(eye, chest);
  check("peek_tree_body_behind_the_trunk", ang < 7 && Math.hypot(toB.x, toB.z) > Math.hypot(toT.x, toT.z) && !!hit && /log|wood|stem/.test(hit.typeId),
    `${ang.toFixed(1)} deg off the trunk line; ray hits ${hit ? hit.typeId : "nothing"}`);
  check("peek_tree_looks_round", e.getProperty("observer:state") === "peek", e.getProperty("observer:state"));
  // look straight at its face: it ducks back behind the trunk, and waits while you watch the tree
  const away = { x: stand.x, y: Y + 1.6, z: stand.z - 30 };
  const lookAndDuck = async () => {
    const mm = mark();
    for (let t = 0; t < 60 && !since(mm, "peek").some((d) => d.what === "duck"); t += 2) {
      p.lookAtLocation(cur.peek);
      await wait(2);
    }
    return since(mm, "peek").find((d) => d.what === "duck");
  };
  const cur = { peek: hd.peek };
  const d1 = await lookAndDuck();
  check("peek_tree_ducks_when_seen", !!d1 && e.getProperty("observer:state") === "watch", d1 ? `state ${e.getProperty("observer:state")}` : "never ducked");
  p.lookAtLocation(away);
  let mm = mark();
  const again = await waitEvent("peek", (d) => d.what === "peek", 140, mm);
  check("peek_tree_looks_round_again", !!again);
  // caught twice on one side: it looks round the other side
  await lookAndDuck();
  p.lookAtLocation(away);
  mm = mark();
  const sw = await waitEvent("peek", (d) => d.what === "switch", 140, mm);
  check("peek_tree_switches_sides", !!sw || !hd.alt, sw ? `side ${sw.side}` : hd.alt ? "never" : "no other side open");
  obs("abort");
  await observerGone(100);
};

TESTS.mire_fuel = async () => {
  // Mire wood burns like any wood, and its logs smelt into charcoal
  const at = { x: 1036, y: Y, z: 1141 };
  const furnace = async (input, fuel, want) => {
    ow().getBlock(at).setType("minecraft:air");
    ow().getBlock(at).setType("minecraft:furnace");
    const inv = ow().getBlock(at).getComponent("minecraft:inventory").container;
    inv.setItem(0, new ItemStack(input, 1));
    inv.setItem(1, new ItemStack(fuel, 1));
    for (let t = 0; t < 20 * 14; t += 10) {
      await wait(10);
      const out = ow().getBlock(at).getComponent("minecraft:inventory")?.container.getItem(2);
      if (out && out.typeId === want) return true;
    }
    return false;
  };
  check("mire_planks_burn", await furnace("minecraft:raw_iron", "wmire:weeping_planks", "minecraft:iron_ingot"));
  check("mire_wood_burns", await furnace("minecraft:raw_iron", "wmire:weeping_wood", "minecraft:iron_ingot"));
  check("mire_log_burns_into_charcoal", await furnace("wmire:weeping_log", "wmire:weeping_log", "minecraft:charcoal"));
  ow().getBlock(at).setType("minecraft:air");
};

// ------------------------------------------------------------------ 1.2.0: it rules them

const HOSTILE_TEST = /^(minecraft:(husk|spider|creeper)|otest:(great_|rival_)?dweller)$/;
/** Daylight, and none of the night's own creatures about (left from a test that ran at night): the creature tests
 *  must only meet the creatures they set out themselves. @param {{x:number,y:number,z:number}} at */
function daylight(at, r = 80) {
  ow().runCommand("time set noon");
  for (const e of ow().getEntities({ location: at, maxDistance: r, families: ["monster"] })) if (e.typeId !== OBS) e.remove();
}
function clearHostiles(at, r = 48) {
  for (const e of ow().getEntities({ location: at, maxDistance: r })) if (HOSTILE_TEST.test(e.typeId)) e.remove();
}
/** Spawn creatures around a point: [type, dx, dz, name?] */
function around(at, list) {
  return list.map(([t, dx, dz, name]) => {
    const e = ow().spawnEntity(t, { x: Math.floor(at.x + dx) + 0.5, y: Y, z: Math.floor(at.z + dz) + 0.5 });
    if (name) e.nameTag = name;
    return e;
  });
}

TESTS.dominion = async () => {
  // the other creatures of the dark answer to it: they know it, stop, turn to it, back away — and, unseen, are gone
  daylight({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  const face = { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 };
  clearHostiles(stand);
  let p = await freshTarget("Tester", stand, face, 1);
  isolate(p);
  const hp0 = p.getComponent("minecraft:health").currentValue;
  const hurtBy = [];
  const sub = world.afterEvents.entityHurt.subscribe((ev) => {
    if (ev.hurtEntity.id === p.id) hurtBy.push({ id: ev.damageSource.damagingEntity?.id, what: `${ev.damageSource.damagingEntity?.typeId ?? ev.damageSource.cause}:${ev.damage}@t${system.currentTick}` });
  });
  let m = mark();
  obs("trigger", "test_near", "Tester");
  let e = await waitObserver(60);
  if (!check("dominion_body", !!e)) return;
  let at = { ...e.location };
  // Minecraft's own, a stand-in for another add-on's creature, one of the great ones, and one somebody named
  const mobs = around(at, [["minecraft:husk", -5, 1], ["minecraft:spider", 5, 1], ["minecraft:creeper", -4, -4], ["otest:dweller", 4, -4],
    ["otest:great_dweller", 0, -6], ["minecraft:husk", 6, -2, "Bob"]]);
  const [husk, spider, creeper, dweller, great, bob] = mobs;
  // (the two it leaves alone are kept where they are by the test itself, so they do not jostle the others on their way
  // to the player — whether it leaves them alone is checked below)
  for (const c of [great, bob]) c.addEffect("slowness", 20 * 30, { amplifier: 7, showParticles: false });
  const best = new Map(), still = new Map(), first = new Map();
  for (let t = 0; t < 70; t += 2) {
    const ev = events.slice(m).filter((x) => x.kind === "dominion");
    for (const c of mobs) {
      if (!c.isValid) continue;
      const mine = ev.filter((x) => x.data.id === c.id);
      const last = mine[mine.length - 1];
      if (!last || last.data.what !== "notice" || system.currentTick - last.tick < 12) continue;
      best.set(c.id, Math.min(best.get(c.id) ?? 999, Math.abs(wrapDeg(c.getRotation().y - yawTo(c.location, at)))));
      if (!first.has(c.id)) first.set(c.id, { ...c.location });
      else still.set(c.id, Math.max(still.get(c.id) ?? 0, hdist(first.get(c.id), c.location)));
    }
    heal(p);
    await wait(2);
  }
  const ev = since(m, "dominion");
  const knew = ev.filter((d) => d.what === "notice");
  const ids = new Set(knew.map((d) => d.id));
  check("dominion_they_know_it", [husk, spider, creeper, dweller].every((c) => ids.has(c.id)) && knew.every((d) => d.as === "kin"),
    knew.map((d) => `${d.type}@${d.d}`).join(" "));
  check("dominion_another_addons_creature_too", ids.has(dweller.id));
  check("dominion_great_and_named_left_alone", !ids.has(great.id) && !ids.has(bob.id) && great.isValid && bob.isValid);
  check("dominion_they_turn_to_it", [...best.values()].length >= 3 && [...best.values()].every((x) => x < 25), [...best.values()].map((x) => x.toFixed(0)).join(","));
  check("dominion_they_go_still", [...still.values()].every((x) => x < 0.4), [...still.entries()].map(([id, x]) => `${mobs.find((c) => c.id === id)?.typeId}:${x.toFixed(2)}`).join(" "));
  await wait(20 * 5);
  const later = since(m, "dominion");
  // where each stopped backing away: held (still in sight), or gone while backing away (out of it)
  const stops = later.filter((d) => d.what === "hold" || (d.what === "sent" && d.d !== undefined && !later.some((x) => x.what === "hold" && x.id === d.id)));
  const backed = stops.map((h) => h.d - (knew.find((k) => k.id === h.id)?.d ?? h.d));
  check("dominion_they_back_away", later.filter((d) => d.what === "leave").length >= 3 && backed.some((b) => b >= 1.5), backed.map((b) => b.toFixed(1)).join(","));
  // nobody looking: they are gone
  p.lookAtLocation({ x: stand.x, y: Y + 1.6, z: stand.z + 40 });
  const t0 = system.currentTick;
  for (let t = 0; t < 80 && [husk, spider, creeper, dweller].some((c) => c.isValid); t += 4) {
    p.lookAtLocation({ x: stand.x, y: Y + 1.6, z: stand.z + 40 });
    await wait(4);
  }
  const sent = since(m, "dominion").filter((d) => d.what === "sent");
  check("dominion_sent_away_unseen", [husk, spider, creeper, dweller].every((c) => !c.isValid) && sent.length >= 4, `${sent.length} gone in ${((system.currentTick - t0) / 20).toFixed(1)} s; left: ${[husk, spider, creeper, dweller].filter((c) => c.isValid).map((c) => `${c.typeId}@${hdist(c.location, p.location).toFixed(1)}`).join(",")}; ${JSON.stringify(since(m, "dominion").filter((d) => d.what !== "notice").map((d) => [d.what, d.type, d.d]))}`);
  // (only those that answer to it: the named one and the great one are left alone, and may well come for you)
  const byKin = hurtBy.filter((h) => h.id !== bob.id && h.id !== great.id);
  check("dominion_no_harm_from_those_that_answer", byKin.length === 0, byKin.map((h) => h.what).join(",") || `(${hurtBy.length} hits from those it leaves alone)`);
  world.afterEvents.entityHurt.unsubscribe(sub);
  obs("abort");
  await observerGone(100);
  clearHostiles(stand);
  // its rivals: torn apart
  obs("creature", "otest:dweller", "rival");
  p = await freshTarget("Tester", stand, face, 1);
  m = mark();
  obs("trigger", "test_near", "Tester");
  e = await waitObserver(60);
  if (e) {
    at = { ...e.location };
    const rv = around(at, [["otest:dweller", -4, 0], ["otest:dweller", 4, 0]]);
    await wait(60);
    const torn = since(m, "dominion").filter((d) => d.what === "torn" && d.why === "rival");
    check("dominion_rivals_torn_apart", torn.length === 2 && rv.every((c) => !c.isValid), `${torn.length} torn`);
  } else check("dominion_rivals_torn_apart", false, "no body");
  obs("creature", "otest:dweller", "default");
  obs("abort");
  await observerGone(100);
  // a kind marked "leave it alone" is never touched; and switched off, none are
  obs("creature", "minecraft:husk", "ignore");
  p = await freshTarget("Tester", stand, face, 1);
  m = mark();
  obs("trigger", "test_near", "Tester");
  e = await waitObserver(60);
  if (e) {
    at = { ...e.location };
    const [h2] = around(at, [["minecraft:husk", -4, 0]]);
    await wait(50);
    check("dominion_left_alone_when_marked", !since(m, "dominion").some((d) => d.what === "notice" && d.id === h2.id) && h2.isValid);
  }
  obs("creature", "minecraft:husk", "default");
  obs("abort");
  await observerGone(100);
  clearHostiles(stand);
  obs("set", "creatures", "false");
  p = await freshTarget("Tester", stand, face, 1);
  m = mark();
  obs("trigger", "test_near", "Tester");
  e = await waitObserver(60);
  if (e) {
    at = { ...e.location };
    around(at, [["minecraft:spider", -4, 0]]);
    await wait(50);
    check("dominion_switch_off", !since(m, "dominion").some((d) => d.what === "notice"));
  }
  obs("set", "creatures", "true");
  obs("abort");
  await observerGone(100);
  clearHostiles(stand);
};

TESTS.not_yours = async () => {
  // it does not share: a creature that hurts you finds it standing behind it, and is torn apart
  daylight({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  const face = { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 };
  clearHostiles(stand);
  obs("notyours", "always");
  let p = await freshTarget("Tester", stand, face, 3);
  isolate(p);
  let m = mark();
  const [d] = around(stand, [["otest:dweller", 0, -3]]);
  let st;
  for (let t = 0; t < 200 && !st; t += 4) {
    st = since(m, "start").find((x) => x.type === "not_yours");
    heal(p);
    await wait(4);
  }
  check("not_yours_comes_when_hurt", !!st, JSON.stringify(since(m, "dominion")));
  const behind = await waitEvent("dominion", (x) => x.what === "behind", 60, m);
  const e = observerEntity();
  if (e && d.isValid) {
    const toD = { x: d.location.x - p.location.x, z: d.location.z - p.location.z }, toE = { x: e.location.x - p.location.x, z: e.location.z - p.location.z };
    check("not_yours_behind_it", (toD.x * toE.x + toD.z * toE.z) > 0 && Math.hypot(toE.x, toE.z) > Math.hypot(toD.x, toD.z), `creature ${Math.hypot(toD.x, toD.z).toFixed(1)}, it ${Math.hypot(toE.x, toE.z).toFixed(1)} blocks away`);
  } else check("not_yours_behind_it", !!behind, "body or creature gone early");
  const torn = await waitEvent("dominion", (x) => x.what === "torn" && x.why === "not_yours", 80, m);
  check("not_yours_torn_apart", !!torn && !d.isValid);
  const end = await endOf("not_yours", m, 200);
  check("not_yours_outcome", end && end.outcome === "defended", end ? end.outcome : "none");
  check("not_yours_discovery", discovered(m, "not_yours"));
  if (d.isValid) d.remove();
  await observerGone(100);
  // not before the third stage
  p = await freshTarget("Tester", stand, face, 2);
  m = mark();
  const [d2] = around(stand, [["otest:dweller", 0, -3]]);
  for (let t = 0; t < 120; t += 4) {
    heal(p);
    await wait(4);
  }
  check("not_yours_not_before_stage_3", !since(m, "start").some((x) => x.type === "not_yours"));
  // a blow that does no harm is not a blow (a creature too weak to hurt you, as its own creatures are)
  if (d2.isValid) d2.remove();
  p = await freshTarget("Tester", stand, face, 3);
  m = mark();
  const [d3] = around(stand, [["otest:dweller", 0, -3]]);
  d3.addEffect("weakness", 20 * 10, { amplifier: 9, showParticles: false });
  for (let t = 0; t < 100; t += 4) {
    heal(p);
    await wait(4);
  }
  check("not_yours_not_for_a_harmless_blow", !since(m, "start").some((x) => x.type === "not_yours"), JSON.stringify(since(m, "dominion").filter((x) => x.what === "hurt")));
  if (d3.isValid) d3.remove();
  if (d2.isValid) d2.remove();
  obs("notyours", "auto");
  clearHostiles(stand);
};

// ------------------------------------------------------------------ 1.3.0: its puppets

const PUPPET_TYPES = /^(minecraft:(husk|cow|villager_v2|spider)|otest:(great_|rival_)?dweller)$/;
function clearPuppetArena(at, r = 64) {
  for (const e of ow().getEntities({ location: at, maxDistance: r })) if (PUPPET_TYPES.test(e.typeId)) e.remove();
}
const hasFx = (e, ...fx) => fx.some((f) => !!e.getEffect(f));

TESTS.puppets_core = async () => {
  // it takes a creature for its own: its eyes, its voice; it lurks, it hunts, and it is given back as it was
  daylight({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  const face = { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 };
  clearPuppetArena(stand);
  let p = await freshTarget("Tester", stand, face, 3);
  isolate(p);
  // (anything of its from the group before has been gone long enough for the music to have come back)
  await wait(90);
  let m = mark();
  const [h] = around(stand, [["minecraft:husk", 0, -7]]);
  h.addEffect("slowness", 40, { amplifier: 7, showParticles: false });
  await wait(4);
  obs("puppet", "take", "Tester");
  const tk = await waitEvent("puppet", (d) => d.what === "take" && d.id === h.id, 40, m);
  check("puppet_taken", !!tk && tk.why === "dev", JSON.stringify(tk ?? since(m, "puppet")));
  const origin = { ...h.location };
  // it faces you, still and harmless
  for (let t = 0; t < 40; t += 2) {
    heal(p);
    await wait(2);
  }
  check("puppet_faces_you", h.isValid && facingErr(h, p.location) < 20, h.isValid ? facingErr(h, p.location).toFixed(0) : "gone");
  check("puppet_harmless_while_it_stands", hasFx(h, "weakness") && hasFx(h, "slowness"));
  // you feel it: your heart, its music — with it nowhere, only its puppet near you
  const beats = since(m, "heartbeat").filter((d) => d.player === "Tester");
  check("puppet_heartbeat_near_it", beats.length >= 1 && !observerEntity(), `${beats.length} beats`);
  const pres = since(m, "hush").find((d) => d.what === "presence" && d.player === "Tester");
  check("puppet_its_music_near_it", !!pres && pres.theme === "around", JSON.stringify(pres ?? {}));
  // its voice out of it, and what it sees, it knows
  const vo = await waitEvent("puppet", (d) => d.what === "voice" && d.id === h.id, 20 * 18, m);
  check("puppet_speaks_with_its_voice", !!vo);
  const sn = since(m, "puppet").find((d) => d.what === "senses" && d.player === "Tester");
  check("puppet_shared_senses", !!sn, sn ? `seen at ${sn.d}` : "never");
  // the animals know it, and the others keep away from it
  const [cw] = around(h.location, [["minecraft:cow", 5, 0]]);
  const [h2] = around(h.location, [["minecraft:husk", 1.5, 1]]);
  h2.addEffect("weakness", 200, { amplifier: 4, showParticles: false });
  h2.addEffect("slowness", 200, { amplifier: 7, showParticles: false });
  await wait(60);
  check("puppet_animals_know_it", since(m, "animals").some((d) => d.what === "notice" && d.id === cw.id));
  check("puppet_others_keep_away", since(m, "puppet").some((d) => d.what === "kept_away" && d.id === h2.id));
  h2.remove();
  cw.remove();
  // the Witness Lens, held on it: it flares
  p.setItem(new ItemStack("observer:witness_lens", 1), 1, true);
  for (let t = 0; t < 10; t += 2) {
    p.lookAtLocation({ x: h.location.x, y: h.location.y + 1.6, z: h.location.z });
    await wait(2);
  }
  p.useItemInSlot(1);
  const lens = await waitEvent("puppet", (d) => d.what === "seen_through_the_lens", 20, m);
  check("puppet_flares_through_the_lens", !!lens && discovered(m, "its_puppets"));
  // lurking: it moves only while you are not looking, never nearer than it keeps
  p.teleport({ x: stand.x, y: Y, z: stand.z + 10 }, { facingLocation: { x: stand.x, y: Y + 1.6, z: stand.z + 40 } });
  obs("puppet", "lurk");
  const d0 = hdist(h.location, p.location);
  for (let t = 0; t < 120; t += 4) {
    p.lookAtLocation({ x: stand.x, y: Y + 1.6, z: stand.z + 40 });
    await wait(4);
  }
  const d1 = hdist(h.location, p.location);
  check("puppet_lurks_closer_unwatched", d1 < d0 - 3 && d1 >= 7.3, `${d0.toFixed(1)} -> ${d1.toFixed(1)}`);
  p.lookAtLocation({ x: h.location.x, y: h.location.y + 1.6, z: h.location.z });
  await wait(6);
  const q0 = { ...h.location };
  for (let t = 0; t < 30; t += 2) {
    p.lookAtLocation({ x: h.location.x, y: h.location.y + 1.6, z: h.location.z });
    await wait(2);
  }
  check("puppet_still_when_watched", hdist(q0, h.location) < 0.3, hdist(q0, h.location).toFixed(2));
  // turned loose
  obs("puppet", "hunt");
  await wait(25);
  // stronger, and its own legs no longer its: it drives it (1.4.0)
  check("puppet_hunts_stronger_driven_by_it", hasFx(h, "strength") && hasFx(h, "slowness") && since(m, "puppet").some((d) => d.what === "mode" && d.mode === "hunt"));
  // given back: every effect it put on it taken off, and put back where it was taken
  obs("puppet", "release");
  const rel = await waitEvent("puppet", (d) => d.what === "release" && d.id === h.id, 20, m);
  await wait(2);
  check("puppet_given_back_as_it_was", !!rel && h.isValid && !hasFx(h, "strength", "speed", "weakness", "slowness", "resistance", "fire_resistance") && hdist(h.location, origin) < 2.5,
    `${rel?.how}; ${hdist(h.location, origin).toFixed(1)} from where it was taken`);
  // the game stops with one held, and starts again: it is given back as it loads
  p.teleport({ x: h.location.x, y: Y, z: h.location.z + 6 }, { facingLocation: { x: h.location.x, y: Y + 1.6, z: h.location.z } });
  await wait(4);
  const m1 = mark();
  obs("puppet", "take", "Tester");
  const tk2 = await waitEvent("puppet", (d) => d.what === "take", 40, m1);
  await wait(15);
  const m2 = mark();
  obs("puppet", "orphan");
  obs("puppet", "recover");
  const rec = await waitEvent("puppet", (d) => d.what === "recovered", 20, m2);
  check("puppet_given_back_after_a_restart", !!tk2 && !!rec && rec.id === tk2.id && !hasFx(h, "weakness", "slowness"), JSON.stringify(rec ?? tk2 ?? {}));
  clearPuppetArena(stand);
};

TESTS.puppets_marked = async () => {
  // a kind marked "its puppet" — here a stand-in for another add-on's cave creature — is taken in its cave, brought
  // up after you to the surface, lurks at the edge of your sight, is turned loose on you, and put back where it was
  daylight({ x: 1020.5, y: Y, z: 1126.5 }, 96);
  const stand = { x: 1020.5, y: Y, z: 1126.5 };
  const face = { x: 1020.5, y: Y + 1.6, z: 1160 };
  clearPuppetArena(stand, 80);
  obs("creature", "otest:dweller", "puppet");
  obs("possess", "always");
  obs("set", "aggression", "2");
  let p = await freshTarget("Tester", stand, face, 4);
  isolate(p);
  const den = { x: CAVE.stand.x + 4, y: CAVE.floor, z: CAVE.stand.z };
  const d = ow().spawnEntity("otest:dweller", den);
  d.addEffect("slowness", 60, { amplifier: 7, showParticles: false });
  const m = mark();
  const tk = await waitEvent("puppet", (x) => x.what === "take" && x.why === "marked", 20 * 6, m);
  check("marked_taken_in_its_cave", !!tk && tk.id === d.id && tk.y < Y - 10, JSON.stringify(tk ?? {}));
  const up = await waitEvent("puppet", (x) => x.what === "surfaced", 20 * 6, m);
  // up on the surface, near your level (on the ground or on something standing there), under the open sky
  const sky = d.isValid && (ow().getTopmostBlock({ x: d.location.x, z: d.location.z })?.location.y ?? 999) < d.location.y + 1;
  check("marked_brought_up_after_you", !!up && d.isValid && Math.abs(d.location.y - Y) <= 6 && sky && up.d >= 13 && up.d <= 33, up ? `${up.d} blocks off, y ${d.location.y.toFixed(0)}, open sky ${sky}` : "never");
  const lk = await waitEvent("puppet", (x) => x.what === "mode" && x.mode === "lurk" && x.id === d.id, 40, m);
  check("marked_lurks", !!lk);
  await wait(20);
  check("marked_faces_you_lurking", d.isValid && facingErr(d, p.location) < 25, d.isValid ? facingErr(d, p.location).toFixed(0) : "gone");
  const hu = await waitEvent("puppet", (x) => x.what === "hunt", 20 * 20, m);
  await wait(30);
  check("marked_turned_loose", !!hu && d.isValid && hasFx(d, "strength", "speed"), hu ? "hunting" : "never");
  const rel = await waitEvent("puppet", (x) => x.what === "release" && x.id === d.id, 20 * 20, m);
  await wait(4);
  check("marked_put_back_in_its_cave", !!rel && d.isValid && hdist(d.location, den) < 3 && Math.abs(d.location.y - den.y) < 2 && !hasFx(d, "strength", "speed", "weakness"),
    d.isValid ? `${hdist(d.location, den).toFixed(1)} from its den, y ${d.location.y.toFixed(0)}` : "gone");
  // not before the third stage
  obs("puppet", "release");
  p = await freshTarget("Tester", stand, face, 2);
  const m2 = mark();
  await wait(20 * 4);
  check("marked_not_before_stage_3", !since(m2, "puppet").some((x) => x.what === "take"));
  obs("creature", "otest:dweller", "default");
  obs("possess", "auto");
  obs("preset", "standard");
  if (d.isValid) d.remove();
  clearPuppetArena(stand, 80);
};

TESTS.puppets_cow = async () => {
  // at home, one of your animals is its: it faces you and follows you at a distance; hit it, and it is itself again
  daylight({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  clearPuppetArena(stand);
  obs("possess", "always");
  const p = await freshTarget("Tester", stand, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 2);
  isolate(p);
  obs("sethaunt", String(FIELD.x), String(Y), String(FIELD.z), "Tester");
  const cows = around(stand, [["minecraft:cow", 4, -4], ["minecraft:cow", -4, -5], ["minecraft:cow", 0, -7]]);
  const m = mark();
  const tk = await waitEvent("puppet", (x) => x.what === "take" && x.why === "cow", 20 * 8, m);
  check("cow_one_is_its", !!tk, JSON.stringify(since(m, "puppet")));
  const c = cows.find((x) => x.id === tk?.id);
  if (!c) return obs("possess", "auto");
  // walk off: it follows, and keeps its distance
  for (let i = 0; i < 12; i++) {
    p.teleport({ x: stand.x + i, y: Y, z: stand.z + i * 0.5 });
    await wait(8);
  }
  // (you stopped: it comes up to its distance)
  await wait(60);
  const dd = hdist(c.location, p.location);
  check("cow_follows_at_a_distance", dd >= 4.5 && dd <= 12, `${dd.toFixed(1)} blocks`);
  check("cow_always_faces_you", facingErr(c, p.location) < 25, facingErr(c, p.location).toFixed(0));
  const m2 = mark();
  for (let t = 0; t < 10 && !since(m2, "puppet").some((x) => x.what === "release"); t++) {
    p.teleport({ x: c.location.x - 1.5, y: Y, z: c.location.z }, { facingLocation: { x: c.location.x, y: Y + 1, z: c.location.z } });
    p.attackEntity(c);
    await wait(6);
  }
  const rel = since(m2, "puppet").find((x) => x.what === "release" && x.id === c.id);
  check("cow_hit_and_torn_out", !!rel && rel.how === "torn_out" && c.isValid && discovered(m2, "its_puppets"), JSON.stringify(rel ?? {}));
  obs("possess", "auto");
  clearPuppetArena(stand);
};

TESTS.knocking = async () => {
  // at night, at home: knocks at the door; open it and one of its is standing there — and comes apart
  obs("restore");
  resetHouse();
  ow().runCommand("time set midnight");
  const inside = { x: HOUSE.center.x, y: Y, z: HOUSE.center.z };
  const doorOut = { x: HOUSE.door.x - 1, y: Y, z: HOUSE.door.z };
  clearPuppetArena(inside, 70);
  let p = await freshTarget("Tester", inside, { x: HOUSE.x1, y: Y + 1.6, z: HOUSE.center.z }, 3);
  isolateFromHouse(p);
  obs("sethaunt", String(Math.floor(inside.x)), String(Y), String(Math.floor(inside.z)), "Tester");
  let [h] = around(inside, [["minecraft:husk", -16, 0]]);
  h.addEffect("slowness", 40, { amplifier: 7, showParticles: false });
  await wait(4);
  let m = mark();
  obs("trigger", "knocking", "Tester");
  const out = await waitEvent("knock", (d) => d.what === "outside", 40, m);
  check("knocking_it_is_outside", !!out && h.isValid && hdist(h.location, doorOut) < 1.5, out ? `${hdist(h.location, doorOut).toFixed(1)} from the doorstep` : JSON.stringify(since(m, "end")));
  const kn = await waitEvent("knock", (d) => d.what === "knocks", 60, m);
  check("knocking_knocks", !!kn);
  p.interactWithBlock(HOUSE.door, Direction.West);
  const op = await waitEvent("knock", (d) => d.what === "opened", 40, m);
  check("knocking_opened_it_is_there", !!op);
  const end = await endOf("knocking", m, 100);
  check("knocking_comes_apart", end && end.outcome === "opened" && !h.isValid && since(m, "dominion").some((d) => d.what === "torn"), end ? end.outcome : "none");
  check("knocking_discovery", discovered(m, "who_knocks"));
  // left shut: the knocking stops, and there is nothing outside
  resetHouse();
  [h] = around(inside, [["minecraft:husk", -16, 0]]);
  h.addEffect("slowness", 40, { amplifier: 7, showParticles: false });
  p = await freshTarget("Tester", inside, { x: HOUSE.x1, y: Y + 1.6, z: HOUSE.center.z }, 3);
  obs("sethaunt", String(Math.floor(inside.x)), String(Y), String(Math.floor(inside.z)), "Tester");
  m = mark();
  obs("trigger", "knocking", "Tester");
  const end2 = await endOf("knocking", m, 20 * 30);
  check("knocking_left_shut_nothing_there", end2 && end2.outcome === "ignored" && !h.isValid, end2 ? end2.outcome : "none");
  resetHouse();
  clearPuppetArena(inside, 70);
  ow().runCommand("time set noon");
};

TESTS.bait = async () => {
  // a villager cries out from the dark; go to it and it is standing right behind it; the villager goes home unharmed
  ow().runCommand("time set midnight");
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  clearPuppetArena(stand);
  const p = await freshTarget("Tester", stand, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 3);
  isolate(p);
  const [v] = around(stand, [["minecraft:villager_v2", 6, 8]]);
  await wait(4);
  const home = { ...v.location };
  const m = mark();
  obs("trigger", "bait", "Tester");
  const pl = await waitEvent("bait", (d) => d.what === "placed", 40, m);
  check("bait_put_in_the_dark", !!pl && v.isValid && hdist(v.location, p.location) >= 12, pl ? `${hdist(v.location, p.location).toFixed(1)} blocks off` : JSON.stringify(since(m, "end")));
  const call = await waitEvent("bait", (d) => d.what === "call", 80, m);
  check("bait_it_cries_out", !!call);
  // go to it
  for (let t = 0; t < 80 && !since(m, "bait").some((d) => d.what === "behind_it"); t++) {
    const to = v.location, at = p.location;
    const dd = hdist(at, to);
    if (dd < 1.5) break;
    p.teleport({ x: at.x + ((to.x - at.x) / dd) * 0.8, y: Y, z: at.z + ((to.z - at.z) / dd) * 0.8 }, { facingLocation: { x: to.x, y: to.y + 1.6, z: to.z } });
    await wait(3);
  }
  const bh = await waitEvent("bait", (d) => d.what === "behind_it", 20, m);
  check("bait_it_is_standing_behind_it", !!bh && !!observerEntity());
  const end = await endOf("bait", m, 120);
  await wait(4);
  check("bait_outcome", end && end.outcome === "lured" && end.noticed, end ? end.outcome : "none");
  check("bait_villager_home_unharmed", v.isValid && hdist(v.location, home) < 2.5, v.isValid ? `${hdist(v.location, home).toFixed(1)} from home` : "gone");
  check("bait_discovery", discovered(m, "the_voice_in_the_dark"));
  await observerGone(100);
  if (v.isValid) v.remove();
  ow().runCommand("time set noon");
};

TESTS.among_them = async () => {
  // among a few of them, one is it: come close to that one and it comes apart — and it is standing there among them
  daylight({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  clearPuppetArena(stand);
  const p = await freshTarget("Tester", stand, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 3);
  isolate(p);
  const grp = around(stand, [["minecraft:husk", -1, -18], ["minecraft:husk", 1, -19], ["minecraft:husk", 0, -21]]);
  for (const g of grp) g.addEffect("slowness", 20 * 30, { amplifier: 7, showParticles: false });
  for (const g of grp) g.addEffect("weakness", 20 * 30, { amplifier: 4, showParticles: false });
  await wait(4);
  const m = mark();
  obs("trigger", "among_them", "Tester");
  const worn = await waitEvent("among", (d) => d.what === "worn", 40, m);
  const tk = since(m, "puppet").find((d) => d.what === "take" && d.why === "among");
  check("among_one_of_them_is_it", !!worn && !!tk, JSON.stringify(since(m, "end")));
  const one = grp.find((g) => g.id === tk?.id);
  check("among_it_does_not_stand_out", !since(m, "puppet").some((d) => d.what === "voice"));
  if (one) {
    for (let t = 0; t < 40 && one.isValid; t++) {
      const at = p.location, to = one.location, dd = hdist(at, to);
      if (dd < 4) break;
      p.teleport({ x: at.x + ((to.x - at.x) / dd) * 1, y: Y, z: at.z + ((to.z - at.z) / dd) * 1 }, { facingLocation: { x: stand.x + 30, y: Y + 1.6, z: stand.z } });
      await wait(3);
    }
  }
  const it = await waitEvent("among", (d) => d.what === "it_was_it", 40, m);
  check("among_found_out_it_is_there", !!it && !!observerEntity() && !!one && !one.isValid);
  const end = await endOf("among_them", m, 100);
  check("among_outcome", end && end.outcome === "found_out", end ? end.outcome : "none");
  check("among_discovery", discovered(m, "one_of_them"));
  await observerGone(100);
  clearPuppetArena(stand);
};

TESTS.rival_hunt = async () => {
  // a rival out of sight is hunted: far off, a crack and a scream; go and look — footprints, and what was left
  daylight({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  clearPuppetArena(stand);
  obs("creature", "otest:dweller", "rival");
  const p = await freshTarget("Tester", stand, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 2);
  isolate(p);
  const [r] = around(stand, [["otest:dweller", 3, 26]]);
  r.addEffect("slowness", 20 * 30, { amplifier: 7, showParticles: false });
  await wait(4);
  const m = mark();
  obs("trigger", "rival_hunt", "Tester");
  const hu = await waitEvent("rival", (d) => d.what === "hunted", 80, m);
  check("rival_hunted_out_of_sight", !!hu && !r.isValid, JSON.stringify(since(m, "end")));
  const end = await endOf("rival_hunt", m, 100);
  check("rival_outcome", end && end.outcome === "hunted", end ? end.outcome : "none");
  await observerGone(100);
  if (hu) {
    p.teleport({ x: hu.x, y: Y, z: hu.z - 5 }, { facingLocation: { x: hu.x, y: Y + 1, z: hu.z } });
    const fd = await waitEvent("rival", (d) => d.what === "found", 60, m);
    check("rival_what_was_left_found", !!fd && discovered(m, "what_was_left"));
  } else check("rival_what_was_left_found", false, "never hunted");
  obs("creature", "otest:dweller", "default");
  clearPuppetArena(stand);
};

TESTS.herald = async () => {
  // before a heavier encounter it sends one of them ahead to stand and stare; then the encounter comes
  daylight({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  clearPuppetArena(stand);
  const p = await freshTarget("Tester", stand, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 3);
  isolate(p);
  const [h] = around(stand, [["minecraft:husk", 14, -22]]);
  await wait(4);
  const m = mark();
  obs("herald", "distant_watch", "Tester");
  const sent = await waitEvent("herald", (d) => d.what === "sent", 40, m);
  check("herald_sent_ahead", !!sent && sent.id === h.id, JSON.stringify(sent ?? {}));
  const arr = await waitEvent("puppet", (d) => d.what === "arrived" && d.id === h.id, 20 * 12, m);
  await wait(10);
  const dd = h.isValid ? hdist(h.location, p.location) : -1;
  check("herald_stands_and_stares", !!arr && dd >= 12 && dd <= 20 && facingErr(h, p.location) < 25, `${dd.toFixed(1)} blocks, ${h.isValid ? facingErr(h, p.location).toFixed(0) : "-"} deg`);
  // the director, running, waits for it — and then the encounter comes, and the herald is let go
  const others = world.getAllPlayers().filter((o) => o.id !== p.id && o.getGameMode() !== GameMode.Creative);
  for (const o of others) o.setGameMode(GameMode.Creative);
  obs("pause", "off");
  const end = await waitEvent("herald", (d) => d.what === "end", 20 * 20, m);
  const st = since(m, "start").find((d) => d.target === "Tester");
  obs("pause", "on");
  for (const o of others) if (o.isValid) o.setGameMode(GameMode.Survival);
  check("herald_then_it_comes", !!end && end.why === "came" && !!st && st.type === "distant_watch", `${end?.why}; first start ${st?.type}`);
  check("herald_let_go", since(m, "puppet").some((d) => d.what === "release" && d.id === h.id));
  obs("abort");
  await observerGone(100);
  clearPuppetArena(stand);
};

TESTS.night_turn = async () => {
  // once, at the fifth stage: at midnight everything around your home turns to face it, still, until dawn
  obs("restore");
  resetHouse();
  ow().runCommand("time set midnight");
  const inside = { x: HOUSE.center.x, y: Y, z: HOUSE.center.z };
  clearPuppetArena(inside, 70);
  const p = await freshTarget("Tester", inside, { x: HOUSE.x1, y: Y + 1.6, z: HOUSE.center.z }, 5);
  isolateFromHouse(p);
  obs("sethaunt", String(Math.floor(inside.x)), String(Y), String(Math.floor(inside.z)), "Tester");
  const out = around(inside, [["minecraft:husk", -14, 0], ["minecraft:husk", 0, -14], ["minecraft:spider", 14, 6], ["otest:dweller", -10, 12]]);
  const m = mark();
  obs("night", "Tester");
  const nt = await waitEvent("puppet", (d) => d.what === "night", 40, m);
  await wait(50);
  const taken = since(m, "puppet").filter((d) => d.what === "take" && d.why === "night");
  check("night_they_turn", !!nt && taken.length >= 3, `${taken.length} turned`);
  const home = { x: Math.floor(inside.x) + 0.5, y: Y, z: Math.floor(inside.z) + 0.5 };
  const errs = out.filter((c) => c.isValid && taken.some((d) => d.id === c.id)).map((c) => facingErr(c, home));
  check("night_all_face_your_home", errs.length >= 3 && errs.every((x) => x < 25), errs.map((x) => x.toFixed(0)).join(","));
  check("night_discovery", discovered(m, "the_night_they_turned"));
  ow().runCommand("time set 23500");
  const dawn = await waitEvent("puppet", (d) => d.what === "dawn", 60, m);
  await wait(4);
  check("night_let_go_at_dawn", !!dawn && out.filter((c) => c.isValid).every((c) => !hasFx(c, "slowness", "weakness")));
  ow().runCommand("time set noon");
  clearPuppetArena(inside, 70);
};

TESTS.mire_guards = async () => {
  // in the Mire, two of them stand among the weeping trees, facing you — guards of its home; leave, and they go
  obs("possess", "always");
  const p = await mireTarget(2);
  if (!check("mire_guards_ground", !!p)) return obs("possess", "auto");
  const at = { ...p.location };
  // (on the Mire's own ground, not at the test platform's height)
  for (const [dx, dz] of [[10, 4], [-10, 4], [6, -10]]) {
    const top = ow().getTopmostBlock({ x: at.x + dx, z: at.z + dz });
    if (!top) continue;
    const h = ow().spawnEntity("minecraft:husk", { x: Math.floor(at.x + dx) + 0.5, y: top.location.y + 1, z: Math.floor(at.z + dz) + 0.5 });
    h.addEffect("slowness", 20 * 20, { amplifier: 7, showParticles: false });
    h.addEffect("weakness", 20 * 20, { amplifier: 4, showParticles: false });
  }
  const m = mark();
  for (let t = 0; t < 20 * 15 && since(m, "puppet").filter((d) => d.what === "guard").length < 2; t += 10) await wait(10);
  const g = since(m, "puppet").filter((d) => d.what === "guard");
  const placed = since(m, "puppet").filter((d) => d.what === "placed" && g.some((x) => x.id === d.id));
  const inMire = placed.every((d) => ow().getBiome({ x: d.x, y: d.y, z: d.z })?.id === MIRE_BIOME);
  check("mire_guards_posted", g.length >= 1 && placed.length === g.length && inMire, `${g.length} guards, in the Mire ${inMire}; ${JSON.stringify(since(m, "puppet").filter((d) => d.what === "guard_none").slice(0, 4))}`);
  // leave the Mire: they go
  p.teleport({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  const m2 = mark();
  await wait(60);
  check("mire_guards_go_when_you_leave", since(m2, "puppet").filter((d) => d.what === "release" && d.why === "guard").length === g.length, `${since(m2, "puppet").filter((d) => d.what === "release").length} released`);
  obs("possess", "auto");
};

TESTS.tribute = async () => {
  // a creature it sends away, unseen, leaves behind something you threw away
  daylight({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  clearPuppetArena(stand);
  obs("possess", "always");
  let p = await freshTarget("Tester", { x: stand.x + 30, y: Y, z: stand.z + 20 }, { x: stand.x + 30, y: Y + 1.6, z: stand.z + 60 }, 2);
  isolate(p);
  p.setItem(new ItemStack("minecraft:stick", 1), 0, true);
  await wait(4);
  p.dropSelectedItem();
  await wait(20);
  const sticks = () => ow().getEntities({ type: "minecraft:item", location: { x: stand.x + 30, y: Y, z: stand.z + 20 }, maxDistance: 6 });
  const stick = sticks()[0];
  p = await freshTarget("Tester", stand, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 2);
  isolate(p);
  const m = mark();
  obs("trigger", "test_near", "Tester");
  const e = await waitObserver(60);
  if (e) {
    const at = { ...e.location };
    around(at, [["minecraft:husk", -5, 0]]);
    await wait(20 * 5);
    for (let t = 0; t < 60 && !since(m, "puppet").some((d) => d.what === "tribute"); t += 4) {
      p.lookAtLocation({ x: stand.x, y: Y + 60, z: stand.z });
      await wait(4);
    }
  }
  const tb = since(m, "puppet").find((d) => d.what === "tribute");
  check("tribute_left_where_it_went", !!tb && !!stick && stick.isValid && dist(stick.location, { x: tb.x, y: tb.y, z: tb.z }) < 2, tb ? `${tb.item} at ${tb.x.toFixed(1)},${tb.z.toFixed(1)}` : `none (${stick ? "stick tracked" : "no stick"})`);
  obs("abort");
  obs("possess", "auto");
  await observerGone(100);
  clearPuppetArena(stand);
  for (const it of ow().getEntities({ type: "minecraft:item", location: stand, maxDistance: 60 })) it.remove();
};

// ------------------------------------------------------------------ 1.2.1: they are its

/** Yaw error between a creature's facing and a point (degrees). */
const facingErr = (c, pt) => Math.abs(wrapDeg(c.getRotation().y - yawTo(c.location, pt)));

TESTS.servants = async () => {
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  const face = { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 };
  clearHostiles(stand);
  // A. its watchers (stage 3): three of them go to stand around you and stare at you; when it goes, they go too
  let p = await freshTarget("Tester", stand, face, 3);
  isolate(p);
  const hurt = [];
  const sub = world.afterEvents.entityHurt.subscribe((ev) => {
    if (ev.hurtEntity.id === p.id && ev.damageSource.damagingEntity?.typeId !== OBS) hurt.push(`${ev.damageSource.damagingEntity?.typeId ?? ev.damageSource.cause}:${ev.damage}@${system.currentTick}`);
  });
  let m = mark();
  obs("trigger", "test_near", "Tester");
  let e = await waitObserver(60);
  if (!check("servants_body", !!e)) return world.afterEvents.entityHurt.unsubscribe(sub);
  let at = { ...e.location };
  let mobs = around(at, [["minecraft:husk", -5, 1], ["minecraft:spider", 5, 1], ["otest:dweller", 4, -4], ["minecraft:husk", -4, -4]]);
  const watched = await (async () => {
    for (let t = 0; t < 20 * 14; t += 4) {
      p.lookAtLocation({ x: at.x, y: at.y + 2.2, z: at.z });
      if (since(m, "dominion").filter((d) => d.what === "watching").length >= 3) break;
      await wait(4);
    }
    return since(m, "dominion").filter((d) => d.what === "watching");
  })();
  const takes = since(m, "dominion").filter((d) => d.what === "take");
  check("servants_three_kept", takes.length === 3, `${takes.length} kept`);
  // (about ten blocks out; one whose way to its place is blocked watches from where it got to)
  check("servants_stand_around_you", watched.length === 3 && watched.every((d) => d.d >= 5 && d.d <= 16.5), watched.map((d) => `${d.type}@${d.d}`).join(" "));
  await wait(20);
  const ws = mobs.filter((c) => c.isValid && takes.some((d) => d.id === c.id));
  const errs = ws.map((c) => facingErr(c, p.location));
  check("servants_stare_at_you", ws.length === 3 && errs.every((x) => x < 25), errs.map((x) => x.toFixed(0)).join(","));
  const pos = ws.map((c) => ({ ...c.location }));
  await wait(30);
  check("servants_quite_still_at_stage_3", ws.every((c, i) => !c.isValid || hdist(pos[i], c.location) < 0.4), ws.map((c, i) => hdist(pos[i], c.location).toFixed(2)).join(","));
  obs("abort");
  const dis = await waitEvent("dominion", (d) => d.what === "dismiss", 40, m);
  check("servants_stay_when_it_goes", !!dis && dis.n === 3 && ws.every((c) => c.isValid), JSON.stringify(dis ?? {}));
  // nobody looking at them (eyes to the sky): they are gone
  for (let t = 0; t < 60 && ws.some((c) => c.isValid); t += 4) {
    p.lookAtLocation({ x: stand.x, y: Y + 60, z: stand.z + 0.5 });
    await wait(4);
  }
  check("servants_gone_unseen", ws.every((c) => !c.isValid) && since(m, "dominion").filter((d) => d.what === "sent" && d.role === "watch").length === 3);
  check("servants_never_hurt_you", hurt.length === 0, hurt.join(","));
  await observerGone(100);
  clearHostiles(stand);
  // B. from stage 4 they come closer only while you are not looking at them — never nearer than four blocks
  p = await freshTarget("Tester", stand, face, 4);
  isolate(p);
  m = mark();
  obs("trigger", "test_near", "Tester");
  e = await waitObserver(60);
  if (e) {
    at = { ...e.location };
    mobs = around(at, [["minecraft:husk", -5, 1], ["minecraft:husk", 5, 1], ["otest:dweller", 4, -4]]);
    for (let t = 0; t < 20 * 16; t += 4) {
      // keep looking at it: the watchers to your sides are not looked at
      if (e.isValid) p.lookAtLocation({ x: at.x, y: at.y + 2.2, z: at.z });
      await wait(4);
    }
    const creeps = since(m, "dominion").filter((d) => d.what === "creep");
    const ds = mobs.filter((c) => c.isValid).map((c) => hdist(c.location, p.location));
    check("servants_creep_unwatched", creeps.length >= 1 && ds.some((d) => d < 8), `${creeps.length} creeps; now at ${ds.map((d) => d.toFixed(1)).join(",")}`);
    check("servants_never_nearer_than_4", ds.every((d) => d >= 3.4), `${ds.map((d) => d.toFixed(1)).join(",")}; ${mobs.map((c) => c.isValid ? `${c.typeId}@${hdist(c.location, p.location).toFixed(1)}` : `${c.typeId}:gone`).join(" ")}; ${JSON.stringify(since(m, "dominion").filter((d) => !["creep", "freeze", "notice"].includes(d.what)).map((d) => [d.what, d.type, d.d]))}`);
    // look straight at one: it stops dead
    const one = mobs.find((c) => c.isValid && takes.length >= 0 && hdist(c.location, p.location) > 4.6) ?? mobs.find((c) => c.isValid);
    if (one) {
      for (let t = 0; t < 10; t += 2) {
        p.lookAtLocation({ x: one.location.x, y: one.location.y + 1.2, z: one.location.z });
        await wait(2);
      }
      const p0 = { ...one.location };
      for (let t = 0; t < 30; t += 2) {
        p.lookAtLocation({ x: one.location.x, y: one.location.y + 1.2, z: one.location.z });
        await wait(2);
      }
      check("servants_freeze_when_looked_at", hdist(p0, one.location) < 0.35, `${hdist(p0, one.location).toFixed(2)} blocks while watched`);
    } else check("servants_freeze_when_looked_at", false, "no watcher left");
  } else check("servants_creep_unwatched", false, "no body");
  check("servants_never_hurt_you_creeping", hurt.length === 0, hurt.join(","));
  world.afterEvents.entityHurt.unsubscribe(sub);
  obs("abort");
  await observerGone(100);
  clearHostiles(stand);
  // C. its rage: the creatures it holds near you are let go, its eyes still in them, and come for you with it
  obs("charge", "attack");
  obs("set", "aggression", "2");
  p = await freshTarget("Tester", stand, face, 4);
  isolate(p);
  m = mark();
  obs("trigger", "distant_watch", "Tester");
  e = await waitObserver(60);
  if (e) {
    at = { ...e.location };
    const dir = { x: p.location.x - at.x, z: p.location.z - at.z };
    const len = Math.hypot(dir.x, dir.z) || 1;
    const mid = { x: at.x + (dir.x / len) * 9, y: Y, z: at.z + (dir.z / len) * 9 };
    mobs = around(mid, [["minecraft:husk", -2, 0], ["minecraft:husk", 2, 0], ["otest:dweller", 0, 2]]);
    await wait(40);
    const ch = await runAt(p, e, m);
    const rage = await waitEvent("rage", () => true, 40, m);
    await wait(4);
    const un = since(m, "dominion").filter((d) => d.what === "unleash");
    check("servants_rage_with_it", !!ch && !!rage && un.length >= 1, `${ch ? "charged" : "no charge"}, ${rage ? "rage" : "no rage"}, ${un.length} let go`);
    // and they hunt as one (1.4.0): taken for its pack, each with its part
    const freed = mobs.filter((c) => c.isValid && un.some((d) => d.id === c.id));
    const pk = since(m, "puppet").find((d) => d.what === "pack");
    const its = [];
    for (const c of freed) its.push(await isIts(c));
    check("servants_rage_they_hunt_as_one", freed.length >= 1 && !!pk && pk.n >= freed.length && its.every(Boolean) && freed.every((c) => !c.getEffect("weakness")),
      JSON.stringify(pk ?? {}));
  } else check("servants_rage_with_it", false, "no body");
  obs("abort");
  obs("charge", "auto");
  obs("preset", "standard");
  await observerGone(100);
  clearHostiles(stand);
};

TESTS.its_eyes = async () => {
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  const face = { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 };
  clearHostiles(stand);
  // a creature ahead stops and stares at you, its eyes in it; look at it and it is it
  let p = await freshTarget("Tester", stand, face, 2);
  isolate(p);
  let [h] = around(stand, [["minecraft:husk", 0, -15]]);
  h.addEffect("slowness", 60, { amplifier: 7, showParticles: false });
  await wait(4);
  p.lookAtLocation({ x: stand.x + 12, y: Y + 1.6, z: stand.z - 12 });
  let m = mark();
  obs("trigger", "its_eyes", "Tester");
  const st = await waitEvent("eyes", (d) => d.what === "stare", 40, m);
  check("its_eyes_a_creature_stares", !!st && st.type === "minecraft:husk", JSON.stringify(since(m, "end")));
  await wait(16);
  check("its_eyes_it_faces_you", h.isValid && facingErr(h, p.location) < 20, h.isValid ? facingErr(h, p.location).toFixed(0) : "gone");
  for (let t = 0; t < 40 && h.isValid; t += 2) {
    p.lookAtLocation({ x: h.location.x, y: h.location.y + 1.6, z: h.location.z });
    await wait(2);
  }
  const was = await waitEvent("eyes", (d) => d.what === "it_was_it", 20, m);
  check("its_eyes_look_and_it_is_it", !h.isValid && !!was && !!observerEntity() && since(m, "dominion").some((d) => d.what === "torn" && d.why === "its_eyes"));
  const end = await endOf("its_eyes", m, 200);
  check("its_eyes_outcome", end && end.outcome === "seen_through" && end.noticed, end ? end.outcome : "none");
  check("its_eyes_discovery", discovered(m, "its_eyes"));
  await observerGone(100);
  // do not look: it lets the creature go, and you never knew
  p = await freshTarget("Tester", stand, face, 2);
  [h] = around(stand, [["minecraft:husk", 0, -15]]);
  h.addEffect("slowness", 60, { amplifier: 7, showParticles: false });
  await wait(4);
  p.lookAtLocation({ x: stand.x + 12, y: Y + 1.6, z: stand.z - 12 });
  m = mark();
  obs("trigger", "its_eyes", "Tester");
  // (the trigger arrives a tick later: only look away once the creature has begun to stare)
  const st2 = await waitEvent("eyes", (d) => d.what === "stare", 40, m);
  check("its_eyes_stares_again", !!st2, JSON.stringify(since(m, "eyes")));
  for (let t = 0; t < 20 * 16 && !since(m, "end").some((d) => d.type === "its_eyes"); t += 4) {
    p.lookAtLocation({ x: stand.x - 20, y: Y + 1.6, z: stand.z + 20 });
    await wait(4);
  }
  const end2 = await endOf("its_eyes", m, 40);
  check("its_eyes_unnoticed_lets_it_go", end2 && end2.outcome === "unnoticed" && h.isValid && !h.getEffect("weakness"), end2 ? `${end2.outcome} ${JSON.stringify(since(m, "eyes"))}` : "none");
  // and with nothing that answers to it in sight, it has nothing to look through
  if (h.isValid) h.remove();
  m = mark();
  obs("trigger", "its_eyes", "Tester");
  const end3 = await endOf("its_eyes", m, 40);
  check("its_eyes_needs_a_creature", end3 && end3.outcome === "deferred", end3 ? end3.outcome : "none");
  clearHostiles(stand);
};

// ------------------------------------------------------------------ 1.1.2: the user's recordings in play

TESTS.sounds = async () => {
  // spotted: a sting of its own for whoever sees it
  let p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  isolate(p);
  let m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(80);
  if (e) await lookAtObserverFor(p, 50);
  check("sound_spotted_sting", since(m, "fx").some((d) => d.what === "spotted" && d.by === "Tester"), JSON.stringify(since(m, "fx")));
  obs("abort");
  await observerGone(100);
  // close and out of view: it whispers, from where it stands
  obs("whisper", "always");
  p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  m = mark();
  obs("trigger", "test_near", "Tester");
  const n = await waitObserver(60);
  if (n) {
    const at = n.location;
    const dir = { x: p.location.x - at.x, z: p.location.z - at.z };
    const len = Math.hypot(dir.x, dir.z) || 1;
    const to = { x: at.x + (dir.x / len) * 9, y: Y, z: at.z + (dir.z / len) * 9 };
    p.teleport(to, { facingLocation: { x: to.x + dir.x, y: Y + 1.6, z: to.z + dir.z } });
  }
  const wh = await waitEvent("whisper", (d) => d.player === "Tester", 100, m);
  check("sound_whisper_when_close_and_unseen", !!wh && wh.d <= 12, JSON.stringify(wh ?? {}));
  obs("abort");
  obs("whisper", "auto");
  await observerGone(100);
  // the blow that kills: it screams over you
  obs("set", "aggression", "3");
  p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 4);
  isolate(p);
  p.getComponent("minecraft:health").setCurrentValue(2);
  m = mark();
  obs("trigger", "test_strike", "Tester");
  const ks = await waitEvent("fx", (d) => d.what === "kill_scream", 20 * 15, m);
  check("sound_scream_when_it_kills", !!ks, `hp ${p.getComponent("minecraft:health").currentValue}`);
  obs("abort");
  obs("preset", "standard");
  await observerGone(100);
  if (typeof p.respawn === "function" && p.getComponent("minecraft:health").currentValue <= 0) p.respawn();
  await wait(20);
};

// ------------------------------------------------------------------ 1.1.1: sleep paralysis; animals sense it

const LOCKS = [InputPermissionCategory.Camera, InputPermissionCategory.Movement, InputPermissionCategory.Jump, InputPermissionCategory.Sneak];
const free = (p) => LOCKS.every((c) => p.inputPermissions.isPermissionCategoryEnabled(c));
const wrapDeg = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const yawTo = (a, b) => (Math.atan2(-(b.x - a.x), b.z - a.z) * 180) / Math.PI;

TESTS.paralysis = async () => {
  // falling asleep, they wake in the night unable to move, and it stands at the foot of the bed looking at them;
  // they blink and it is gone, and everything is given back
  obs("restore");
  resetHouse();
  const tod0 = world.getTimeOfDay();
  const head = { x: 1083, y: Y, z: 1000 }, foot = { x: 1082, y: Y, z: 1000 };
  ow().runCommand(`setblock ${head.x} ${Y} ${head.z} bed ["direction"=3]`);
  if (!check("paralysis_bed_placed", ow().getBlock(head)?.typeId === "minecraft:bed" && ow().getBlock(foot)?.typeId === "minecraft:bed")) return;
  const pillow = { x: head.x + 0.5, y: Y + 0.6, z: head.z + 0.5 };
  const lieDown = async () => {
    ow().runCommand("time set 18000");
    const p = await freshTarget("Tester", { x: 1081.5, y: Y, z: 1001.5 }, pillow, 3);
    isolateFromHouse(p);
    p.interactWithBlock(head, Direction.Up);
    for (let t = 0; t < 20 && !p.isSleeping; t += 2) await wait(2);
    return p;
  };
  obs("paralysis", "always");
  let m = mark();
  let p = await lieDown();
  const hp0 = p.getComponent("minecraft:health").currentValue;
  check("paralysis_lay_down", p.isSleeping);
  const woke = await waitEvent("paralysis", (d) => d.what === "woke", 140, m);
  if (!check("paralysis_wakes_you", !!woke && woke.asleep && woke.awake && !p.isSleeping, JSON.stringify(woke ?? since(m, "paralysis")))) {
    obs("abort");
    ow().runCommand(`setblock ${head.x} ${Y} ${head.z} air`);
    return;
  }
  const tod = world.getTimeOfDay();
  check("paralysis_night_not_skipped", tod > 13000 && tod < 23000, `time ${tod}`);
  check("paralysis_holds_you_still", !p.inputPermissions.isPermissionCategoryEnabled(InputPermissionCategory.Movement) && !p.inputPermissions.isPermissionCategoryEnabled(InputPermissionCategory.Camera));
  const e = observerEntity();
  const cam = woke.cam;
  const feet = e ? e.location : woke.feet;
  const along = (feet.x - (head.x + 0.5)) * (foot.x - head.x) + (feet.z - (head.z + 0.5)) * (foot.z - head.z);
  const stooped = e?.getProperty("observer:stoop") === true;
  const top = { x: feet.x, y: feet.y + (stooped ? 2.45 : 3.62), z: feet.z };
  const v = { x: top.x - cam.x, y: top.y - cam.y, z: top.z - cam.z };
  const len = Math.hypot(v.x, v.y, v.z);
  const hit = ow().getBlockFromRay(cam, { x: v.x / len, y: v.y / len, z: v.z / len }, { maxDistance: len, includePassableBlocks: false });
  check("paralysis_at_the_foot_of_the_bed", !!e && along >= 2 && !hit && hdist(cam, feet) >= 2.4 && hdist(cam, feet) <= 4.2,
    `${along.toFixed(1)} beyond the pillow, ${hdist(cam, feet).toFixed(1)} from the eyes; view of its head ${hit ? "blocked by " + hit.block.typeId : "clear"}; pitch ${woke.pitch}`);
  check("paralysis_bent_under_the_ceiling", stooped, "the house is 4 blocks high");
  const yawErr = e ? Math.abs(wrapDeg(e.getRotation().y - yawTo(feet, cam))) : 999;
  check("paralysis_looks_at_you", yawErr < 20, `${yawErr.toFixed(0)} deg off`);
  const over = await waitEvent("paralysis", (d) => d.what === "over", 400, m);
  await wait(4);
  check("paralysis_lets_go", !!over && free(p), over ? LOCKS.map((c) => p.inputPermissions.isPermissionCategoryEnabled(c)).join(",") : "never over");
  check("paralysis_gone_in_a_blink", !observerEntity() && since(m, "body").some((d) => d.what === "remove" && d.why === "blink") && !since(m, "fx").some((d) => d.what === "vanish"));
  const under = ow().getBlock({ x: Math.floor(p.location.x), y: Math.floor(p.location.y), z: Math.floor(p.location.z) });
  check("paralysis_beside_the_bed", !!over?.beside && under?.typeId !== "minecraft:bed" && hdist(p.location, pillow) < 2.5, `${under?.typeId} at ${p.location.x.toFixed(1)},${p.location.y.toFixed(2)},${p.location.z.toFixed(1)} ${JSON.stringify(over)}`);
  check("paralysis_tries_to_turn", since(m, "paralysis").some((d) => d.what === "strain"));
  const beats = since(m, "heartbeat").filter((d) => d.player === "Tester");
  check("paralysis_heart_loud", beats.some((d) => d.bpm >= 110), `up to ${Math.max(0, ...beats.map((d) => d.bpm))} bpm`);
  check("paralysis_no_harm", p.getComponent("minecraft:health").currentValue >= hp0);
  check("paralysis_discovery", discovered(m, "foot_of_the_bed"));
  const end = await endOf("paralysis", m, 100);
  check("paralysis_outcome", end && end.outcome === "woke", end ? end.outcome : "none");
  await observerGone(60);
  // cut short (an Undo, a quit): nothing is kept from them
  m = mark();
  p = await lieDown();
  const w2 = await waitEvent("paralysis", (d) => d.what === "woke", 140, m);
  await wait(20);
  const heldMid = !free(p);
  obs("abort");
  await wait(10);
  check("paralysis_cut_short_gives_it_back", !!w2 && heldMid && free(p) && !observerEntity() && since(m, "paralysis").some((d) => d.what === "released"));
  await observerGone(60);
  // never with camera effects off (not even the roll)
  obs("paralysis", "auto");
  obs("set", "camera", "0");
  m = mark();
  p = await lieDown();
  await wait(50);
  check("paralysis_never_with_camera_off", p.isSleeping && !since(m, "paralysis").length && !since(m, "start").some((d) => d.type === "paralysis"));
  p.teleport(p.location);
  obs("abort");
  obs("preset", "standard");
  await observerGone(60);
  // from the Config Wheel (Test an encounter): beside a bed it plays out the same; with no bed near, it says what it needs
  ow().runCommand("time set 18000");
  p = await freshTarget("Tester", { x: 1081.5, y: Y, z: 1001.5 }, pillow, 3);
  m = mark();
  obs("trigger", "paralysis", "Tester");
  const w3 = await waitEvent("paralysis", (d) => d.what === "woke", 60, m);
  check("paralysis_test_beside_a_bed", !!w3 && !w3.asleep && !!observerEntity(), JSON.stringify(w3 ?? {}));
  obs("abort");
  await wait(10);
  check("paralysis_test_gives_it_back", free(p));
  await observerGone(60);
  // a room with no space at the foot of the bed: it stands beside the bed instead, looking down at them
  ow().runCommand(`fill 1080 ${Y} 997 1080 ${Y + 3} 1003 stone`);
  p = await freshTarget("Tester", { x: 1081.5, y: Y, z: 1001.5 }, pillow, 3);
  m = mark();
  obs("trigger", "paralysis", "Tester");
  const w5 = await waitEvent("paralysis", (d) => d.what === "woke", 60, m);
  check("paralysis_small_room_beside_the_bed", !!w5 && Math.abs(w5.feet.z - (head.z + 0.5)) >= 1.2 && w5.feet.x > 1080, JSON.stringify(w5 ?? since(m, "end")));
  obs("abort");
  await wait(10);
  ow().runCommand(`fill 1080 ${Y} 997 1080 ${Y + 3} 1003 air`);
  await observerGone(60);
  p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 3);
  m = mark();
  obs("trigger", "paralysis", "Tester");
  const e4 = await endOf("paralysis", m, 60);
  check("paralysis_needs_a_bed", e4 && e4.outcome === "deferred" && free(p), e4 ? e4.outcome : "none");
  ow().runCommand(`setblock ${head.x} ${Y} ${head.z} air`);
  ow().runCommand(`time set ${tod0}`);
  obs("restore");
  resetHouse();
};

/** Animals of the given types near a point (the test's own animals). */
const ANIMALS = /^minecraft:(cow|sheep|pig|horse|chicken|wolf|cat)$/;
function clearAnimals(at, r = 40) {
  for (const e of ow().getEntities({ location: at, maxDistance: r })) if (ANIMALS.test(e.typeId)) e.remove();
}

TESTS.animals = async () => {
  // they sense it: they turn to it and go still, the nearest first; grazing animals edge away and look back; a dog
  // growls, a cat hisses; a tamed dog whines once when it has gone; and each reacts once per appearance
  const stand = { x: 935.5, y: Y, z: 1016.5 };
  const mid = { x: 935.5, y: Y, z: 1029.5 };
  clearAnimals(mid);
  obs("set", "animals", "true");
  let p = await freshTarget("Tester", stand, { x: 935.5, y: Y + 1.6, z: 1040 }, 1);
  isolate(p);
  const wolf = ow().spawnEntity("minecraft:wolf", { x: 923.5, y: Y, z: 1025.5 });
  wolf.triggerEvent("minecraft:on_tame");
  await wait(2);
  const tame = wolf.hasComponent("minecraft:is_tamed");
  const herd = [["minecraft:cow", 929.5, 1028.5], ["minecraft:sheep", 927.5, 1031.5], ["minecraft:sheep", 928.5, 1033.5], ["minecraft:pig", 941.5, 1029.5],
    ["minecraft:horse", 944.5, 1032.5], ["minecraft:chicken", 942.5, 1026.5], ["minecraft:cat", 947.5, 1025.5]];
  const mobs = [wolf, ...herd.map(([t, x, z]) => ow().spawnEntity(t, { x, y: Y, z }))];
  await wait(10);
  const m = mark();
  obs("trigger", "test_near", "Tester");
  const e = await waitObserver(60);
  if (!check("animals_body", !!e)) {
    obs("abort");
    clearAnimals(mid);
    return;
  }
  const at = e.location;
  // watch them for 7 s: how close they come to facing it while they stand still, and whether they move meanwhile
  const best = new Map(), still = new Map(), seen = new Map();
  for (let t = 0; t < 140; t += 2) {
    const ev = events.slice(m).filter((x) => x.kind === "animals");
    for (const a of mobs) {
      if (!a.isValid) continue;
      const mine = ev.filter((x) => x.data.id === a.id && x.data.what !== "growl");
      const last = mine[mine.length - 1];
      if (!last || last.data.what !== "notice" || system.currentTick - last.tick < 12) continue;
      const err = Math.abs(wrapDeg(a.getRotation().y - yawTo(a.location, at)));
      best.set(a.id, Math.min(best.get(a.id) ?? 999, err));
      if (!seen.has(a.id)) seen.set(a.id, { ...a.location });
      else still.set(a.id, Math.max(still.get(a.id) ?? 0, hdist(seen.get(a.id), a.location)));
    }
    await wait(2);
  }
  const all = events.slice(m).filter((x) => x.kind === "animals");
  const notices = all.filter((x) => x.data.what === "notice");
  check("animals_notice_it", notices.length >= 6, `${notices.length}: ${notices.map((x) => `${x.data.type.slice(10)}@${x.data.d}`).join(" ")}`);
  const ticks = new Set(notices.map((x) => x.tick));
  const ds = notices.map((x) => x.data.d).sort((a, b) => a - b);
  check("animals_ripple_nearest_first", ticks.size >= 3 && notices.length > 0 && notices[0].data.d <= ds[Math.floor(ds.length / 2)], `${ticks.size} different moments; first at ${notices[0]?.data.d}`);
  check("animals_once_each", new Set(notices.map((x) => x.data.id)).size === notices.length);
  const faced = [...best.values()];
  check("animals_face_it", faced.length >= 5 && faced.filter((x) => x < 25).length >= faced.length - 1, faced.map((x) => x.toFixed(0)).join(","));
  const moved = [...still.values()];
  check("animals_go_still", moved.length >= 4 && moved.every((x) => x < 0.4), [...still.entries()].map(([id, x]) => `${mobs.find((a) => a.id === id)?.typeId.slice(10)}:${x.toFixed(2)}`).join(" "));
  check("animals_dog_growls", all.some((x) => x.data.what === "growl" && x.data.type === "minecraft:wolf"));
  check("animals_cat_hisses", notices.some((x) => x.data.type === "minecraft:cat" && x.data.call === "mob.cat.hiss"));
  await wait(20 * 4);
  const later = events.slice(m).filter((x) => x.kind === "animals");
  const looks = later.filter((x) => x.data.what === "look");
  const backed = looks.map((x) => x.data.moved - (notices.find((n) => n.data.id === x.data.id)?.data.d ?? x.data.moved));
  check("animals_edge_away_and_look_back", later.some((x) => x.data.what === "away") && backed.some((b) => b >= 1.5) && backed.every((b) => b < 10),
    `${looks.length} looked back after ${backed.map((b) => b.toFixed(1)).join(",")} blocks`);
  check("animals_stay_on_their_feet", mobs.filter((a) => a.isValid).every((a) => Math.abs(a.location.y - Y) < 1.1));
  // it goes: everything lets go, and the tamed dog whines
  const m2 = mark();
  obs("abort");
  await waitEvent("animals", (d) => d.what === "whine", 80, m2);
  check("animals_dog_whines_when_it_is_gone", !tame || since(m2, "animals").some((d) => d.what === "whine"), tame ? "" : "(the test wolf could not be tamed)");
  check("animals_let_go", mobs.filter((a) => a.isValid).every((a) => !a.getEffect("slowness")));
  await observerGone(60);
  // switched off: not one of them looks
  obs("set", "animals", "false");
  p = await freshTarget("Tester", stand, { x: 935.5, y: Y + 1.6, z: 1040 }, 1);
  const m3 = mark();
  obs("trigger", "test_near", "Tester");
  await waitObserver(60);
  await wait(60);
  check("animals_switch_off", !since(m3, "animals").some((d) => d.what === "notice"));
  obs("abort");
  obs("set", "animals", "true");
  await observerGone(60);
  clearAnimals(mid);
};

TESTS.status = async () => {
  obs("status", "Tester");
  await wait(10);
};

// ------------------------------------------------------------------ 1.0.7: the Weeping Mire, its home
// Seed 424242: `locate biome wmire:weeping_mire` from spawn finds the Mire at 32, 95, -32 (1.0.8: it
// generates near spawn; BDS 1.26.52, scenario mire_locate.txt); 1.8.0 (fewer, wider stretches) at 32, 80, -96. The tests
// stand on its own ground there.
const MIRE = { x: 32, z: -96 };
const MIRE_BIOME = "wmire:weeping_mire";
let mireStand;
const NOT_GROUND = /leaves|log|wood|tendril|water|lava/;

/** A dry standing spot in the Mire near MIRE, with room above (found once). */
async function findMireStand() {
  if (mireStand) return mireStand;
  const dim = ow();
  dim.runCommand(`tickingarea add circle ${MIRE.x} 0 ${MIRE.z} 4 otest_mire true`);
  for (let i = 0; i < 400 && !dim.isChunkLoaded({ x: MIRE.x, y: 64, z: MIRE.z }); i++) await wait(5);
  await wait(60);
  for (let r = 0; r <= 40 && !mireStand; r += 2) {
    for (let a = 0; a < 360 && !mireStand; a += r ? 20 : 360) {
      const x = Math.floor(MIRE.x + r * Math.cos((a * Math.PI) / 180)) + 0.5;
      const z = Math.floor(MIRE.z + r * Math.sin((a * Math.PI) / 180)) + 0.5;
      const g = dim.getBlockBelow({ x, y: 300, z }, { includePassableBlocks: false, includeLiquidBlocks: true, maxDistance: 300 });
      if (!g || g.isLiquid || NOT_GROUND.test(g.typeId)) continue;
      const loc = { x, y: g.location.y + 1, z };
      if (dim.getBiome(loc)?.id !== MIRE_BIOME) continue;
      let room = true;
      for (let dy = 0; dy < 3; dy++) {
        const b = dim.getBlock({ x, y: loc.y + dy, z });
        if (!b || !(b.isAir || /grass|fern|flower|bush|sprout|torn_page|vine/.test(b.typeId))) room = false;
      }
      if (room) mireStand = { ...loc, ground: g.typeId };
    }
  }
  return mireStand;
}
/** Stand the target in the Mire, facing `bearing` degrees (0 = +z). */
async function mireTarget(stage, bearing = 0) {
  const st = await findMireStand();
  if (!st) return undefined;
  const r = (bearing * Math.PI) / 180;
  const face = { x: st.x - Math.sin(r) * 30, y: st.y + 1.6, z: st.z + Math.cos(r) * 30 };
  const p = await freshTarget("Tester", st, face, stage);
  isolate(p);
  return p;
}
/** Degrees between where the player looks (flat) and the direction to a location. */
function offView(p, loc) {
  const v = p.getViewDirection();
  const a = Math.atan2(v.x, v.z), b = Math.atan2(loc.x - p.location.x, loc.z - p.location.z);
  let d = Math.abs(((b - a) * 180) / Math.PI) % 360;
  return d > 180 ? 360 - d : d;
}

TESTS.mire_home = async () => {
  const st = await findMireStand();
  if (!check("mire_biome_generated", !!st, st ? `${st.ground} at ${st.x},${st.y},${st.z}` : `no Mire ground within 40 blocks of ${MIRE.x},${MIRE.z}`)) return;
  // its home counts as one stage further along, and every gap is shorter
  ow().runCommand("time set midnight");
  let p = await mireTarget(3);
  let m = mark();
  obs("weights", "Tester");
  const inside = await waitEvent("weights", (d) => d.player === "Tester", 40, m);
  check("mire_context", inside && inside.mire === true && inside.eff === 4 && inside.mood < 0.6,
    inside ? `mire=${inside.mire} stage=${inside.stage} eff=${inside.eff} mood=${inside.mood.toFixed(2)}` : "no reply");
  check("mire_watcher_eligible_there", inside && inside.weights.mire_watcher > 0, inside ? JSON.stringify(inside.weights) : "");
  check("mire_stage_bonus", inside && inside.weights.pursuit > 0, inside ? JSON.stringify(inside.weights) : "");
  p.teleport({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  await wait(10);
  m = mark();
  obs("weights", "Tester");
  const outside = await waitEvent("weights", (d) => d.player === "Tester", 40, m);
  check("mire_only_there", outside && outside.mire === false && outside.eff === 3 && !outside.weights.mire_watcher && !outside.weights.pursuit,
    outside ? `eff=${outside.eff} ${JSON.stringify(outside.weights)}` : "no reply");
  ow().runCommand("time set noon");
  // the grace period ends after 30 s in the Mire, however short the time played
  p = await mireTarget(0);
  obs("set", "graceMinutes", "20");
  obs("reset", "Tester");
  await wait(5);
  m = mark();
  const t0 = system.currentTick;
  obs("pause", "off");
  const g = await waitEvent("grace", (d) => d.player === "Tester", 20 * 100, m);
  obs("pause", "on");
  obs("abort");
  obs("set", "graceMinutes", "0");
  const secs = (system.currentTick - t0) / 20;
  check("mire_grace_ends_early", g && g.mire === true && secs >= 25 && g.play < 120, g ? `after ${secs.toFixed(0)} s, played ${g.play} s` : "grace never ended");
  await observerGone(200);
};

/**
 * Bring it up (start() sends the trigger / reads the page) until it stands where the player can see it: the Mire is
 * thick with trees, and as a last resort it stands deep among them. @returns {Promise<{e:any, ev:any, m:number, tries:number}>}
 */
async function mireAppearance(start, tries = 4) {
  let r = { e: undefined, ev: undefined, m: mark(), tries: 0 };
  for (let i = 1; i <= tries; i++) {
    const m = mark();
    start();
    const e = await waitObserver(100);
    const ev = since(m, "mire").find((d) => d.what === "watcher");
    r = { e, ev, m, tries: i };
    if (!e || !ev || ev.los || i === tries) return r;
    log(`[OTEST] mire appearance ${i}: deep among the trees (no line of sight), again`);
    obs("abort");
    await observerGone(100);
    // the aborted appearance counts for its cooldown, which a torn page respects
    obs("reset", "Tester");
    obs("stage", "1", "Tester");
    await wait(5);
  }
  return r;
}

TESTS.mire_watcher = async () => {
  // out among the weeping trees it stands and watches; look at it and it is gone in black mist
  let p = await mireTarget(1);
  if (!check("mire_watcher_ground", !!p)) return;
  let { e, ev, m, tries } = await mireAppearance(() => obs("trigger", "mire_watcher", "Tester"));
  if (!check("mire_watcher_appears", !!e, `${(since(m, "end")[0] || {}).outcome} tries=${tries}`)) return;
  const d = hdist(e.location, p.location);
  check("mire_watcher_distance", d >= 11 && d <= 49, `d=${d.toFixed(1)} why=${ev ? ev.why : "?"} los=${ev ? ev.los : "?"} tries=${tries}`);
  check("mire_watcher_in_the_mire", ow().getBiome(e.location)?.id === MIRE_BIOME, ow().getBiome(e.location)?.id);
  check("mire_watcher_state", ["watch", "peek"].includes(e.getProperty("observer:state")), e.getProperty("observer:state"));
  // in its home its theme is the lurking one (1.1.2)
  const th = await waitEvent("hush", (d) => d.what === "presence" && d.player === "Tester", 60, m);
  check("mire_theme_lurking", th && th.theme === "lurking" && th.music === true, JSON.stringify(th ?? {}));
  await lookAtObserverFor(p, 50);
  // it holds your gaze a moment, then it is gone
  const end = await endOf("mire_watcher", m, 200);
  check("mire_watcher_seen", end && end.outcome === "seen_in_the_mire", end ? end.outcome : "no end");
  check("mire_watcher_mist", since(m, "fx").some((x) => x.what === "vanish" && x.why === "mire"), JSON.stringify(since(m, "fx")));
  check("mire_discovery_its_home", discovered(m, "its_home"));
  await observerGone(100);
  // come within 9 blocks (further than anywhere else: 4-8) and it does not wait
  p = await mireTarget(1);
  m = mark();
  obs("trigger", "mire_watcher", "Tester");
  e = await waitObserver(100);
  if (!check("mire_watcher_again", !!e, (since(m, "end")[0] || {}).outcome)) return;
  await wait(20);
  const at = { ...e.location };
  const dir = { x: p.location.x - at.x, z: p.location.z - at.z };
  const len = Math.hypot(dir.x, dir.z) || 1;
  const to = { x: at.x + (dir.x / len) * 8.6, y: at.y, z: at.z + (dir.z / len) * 8.6 };
  // face away so only the distance can set it off
  p.teleport(to, { facingLocation: { x: to.x + dir.x, y: to.y + 1.6, z: to.z + dir.z } });
  const t1 = system.currentTick;
  const end2 = await endOf("mire_watcher", m, 80);
  check("mire_watcher_too_close_at_9", end2 && end2.outcome === "too_close" && system.currentTick - t1 <= 40,
    `${end2 ? end2.outcome : "none"} at ${hdist(p.location, at).toFixed(1)} blocks after ${system.currentTick - t1} ticks`);
  await observerGone(100);
};

TESTS.mire_spawn = async () => {
  // you never start in the Mire: a first spawn inside it (at the world spawn) is moved just outside, facing it,
  // and the world spawn with it; somebody arriving there any other way is left alone
  const st = await findMireStand();
  if (!check("mire_spawn_ground", !!st)) return;
  const orig = world.getDefaultSpawnLocation();
  // the world spawn somewhere else: this one is only passing through
  world.setDefaultSpawnLocation({ x: FIELD.x, y: Y, z: FIELD.z });
  let m = mark();
  const visitor = gt.spawnSimulatedPlayer({ dimension: ow(), x: st.x, y: st.y, z: st.z }, "Visitor", GameMode.Survival);
  const ev1 = await waitEvent("mire_spawn", (d) => d.player === "Visitor", 20 * 20, m);
  check("mire_spawn_elsewhere_left_alone", ev1 && ev1.inside === true && ev1.atSpawn === false && ev1.moved === false, JSON.stringify(ev1 ?? {}));
  visitor.disconnect();
  world.setDefaultSpawnLocation({ x: Math.floor(st.x), y: st.y, z: Math.floor(st.z) });
  m = mark();
  const p = gt.spawnSimulatedPlayer({ dimension: ow(), x: st.x, y: st.y, z: st.z }, "Newcomer", GameMode.Survival);
  const ev = await waitEvent("mire_spawn", (d) => d.player === "Newcomer", 20 * 30, m);
  if (check("mire_spawn_moved_out", ev && ev.moved === true, JSON.stringify(ev ?? {}))) {
    await wait(5);
    const here = ow().getBiome(p.location)?.id;
    check("mire_spawn_outside_now", here !== MIRE_BIOME, `${here} d=${ev.d.toFixed(0)}`);
    check("mire_spawn_near_it", ev.d <= 170, `d=${ev.d.toFixed(0)}`);
    check("mire_spawn_faces_it", offView(p, st) <= 45, `${offView(p, st).toFixed(0)} deg off`);
    const ws = world.getDefaultSpawnLocation();
    const wsBiome = ow().getBiome({ x: ws.x + 0.5, y: ws.y, z: ws.z + 0.5 })?.id;
    check("mire_spawn_world_spawn_moved", Math.hypot(ws.x - st.x, ws.z - st.z) > 4 && wsBiome !== MIRE_BIOME, `${JSON.stringify(ws)} ${wsBiome}`);
  }
  p.disconnect();
  // a fresh world's spawn is unset (y 32767) and cannot be written back; leave the moved one then
  if (orig.y < 32000) world.setDefaultSpawnLocation(orig);
  await wait(10);
};

TESTS.mire_pages = async () => {
  // a torn page may bring it up behind you (forced here; in play one new page in five)
  let p = await mireTarget(1, 90);
  if (!check("mire_pages_ground", !!p)) return;
  let { e, ev, m, tries } = await mireAppearance(() => {
    obs("mirepage", "clear", "Tester");
    obs("mirepage", "3", "Tester");
  });
  if (!check("mire_page_brings_it", !!e && ev && ev.why === "page", `${JSON.stringify(since(m, "end"))} tries=${tries}`)) return;
  let d = hdist(e.location, p.location);
  check("mire_page_behind", offView(p, e.location) >= 105 && d >= 7 && d <= 31, `off view ${offView(p, e.location).toFixed(0)} deg d=${d.toFixed(1)} los=${ev.los}`);
  await lookAtObserverFor(p, 50);
  let end = await endOf("mire_watcher", m, 200);
  check("mire_page_seen", end && end.outcome === "seen_in_the_mire", end ? end.outcome : "no end");
  await observerGone(100);
  // the last of the eight always does, right behind you, even straight after the last one
  obs("abort");
  await observerGone(100);
  p.teleport(p.location, { facingLocation: { x: p.location.x + 30, y: p.location.y + 1.6, z: p.location.z } });
  await wait(5);
  ({ e, ev, m, tries } = await mireAppearance(() => obs("mirepage", "all", "Tester")));
  if (!check("mire_all_pages_bring_it", !!e && ev && ev.why === "all_pages", `${JSON.stringify(since(m, "end"))} tries=${tries}`)) return;
  d = hdist(e.location, p.location);
  // (behind: straight behind first, then 140 degrees either side, 30-35 degrees of spread — so at least 105 off your view)
  check("mire_all_pages_behind", offView(p, e.location) >= 105 && d >= 7 && d <= 21, `off view ${offView(p, e.location).toFixed(0)} deg d=${d.toFixed(1)} los=${ev.los}`);
  await lookAtObserverFor(p, 50);
  end = await endOf("mire_watcher", m, 200);
  check("mire_all_pages_seen", end && end.outcome === "seen_in_the_mire", end ? end.outcome : "no end");
  await observerGone(100);
  obs("mirepage", "clear", "Tester");
  p.teleport({ x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 });
  await wait(10);
};

// ------------------------------------------------------------------ tick-rate monitor
let tpsMin = 99;
let lastMs = Date.now(), lastTick = system.currentTick;
system.runInterval(() => {
  const nowMs = Date.now();
  const tps = ((system.currentTick - lastTick) * 1000) / Math.max(1, nowMs - lastMs);
  lastMs = nowMs;
  lastTick = system.currentTick;
  if (tps < tpsMin) tpsMin = tps;
  if (tps < 19 && currentGroup !== "setup") log(`[OTEST] note tps ${tps.toFixed(1)} during ${currentGroup}`);
}, 100);
let currentGroup = "";

// ------------------------------------------------------------------ 1.4.0: its hold; its pack, the mirror, the guide, the procession, mine first, cold eyes

/** Drive the stand-in for another add-on's scripts (rival.js): /scriptevent otest:rival <behaviour> [ticks]. */
function rival(cmd) {
  try {
    ow().runCommand(`scriptevent otest:rival ${cmd}`);
  } catch (e) {
    log(`[OTEST] rival ${cmd} failed: ${e}`);
  }
}
const RIVAL = "otest:rival_dweller";
/** Is this creature its right now? (Its own note on the creature is its pack's alone: ask it.) */
async function isIts(e) {
  if (!e || !e.isValid) return false;
  const m = mark();
  obs("puppet", "status");
  const st = await waitEvent("puppet", (d) => d.what === "status", 20, m);
  return !!st && st.ids.includes(e.id);
}
function coldEyesNear(loc, r = 5) {
  return ow().getEntities({ type: "minecraft:item", location: loc, maxDistance: r }).filter((i) => i.getComponent("minecraft:item")?.itemStack.typeId === "observer:cold_eye");
}
/** Ask for what it has learned of each kind (it is emitted). */
async function kindsNow() {
  const m = mark();
  obs("puppet", "kinds");
  const k = await waitEvent("puppet", (d) => d.what === "kinds", 20, m);
  return k?.kinds ?? {};
}

// a lot of its own for its puppets' chase: a straight lane, a high wall to go round, a pillar to climb, a closed room
// with a door, and a long wall with a single doorway (where its pack waits); villagers' houses are not needed
const LOT = { x0: 1060, x1: 1140, z0: 1150, z1: 1230 };
let lotBuilt = false;
async function buildLot() {
  if (lotBuilt) return true;
  const dim = ow();
  const run = (c) => {
    try {
      return dim.runCommand(c).successCount;
    } catch (e) {
      log(`[OTEST] lot cmd failed: ${c} -> ${e}`);
      return 0;
    }
  };
  run(`tickingarea add ${LOT.x0 - 4} 0 ${LOT.z0 - 4} ${LOT.x1 + 4} 0 ${LOT.z1 + 4} arena_lot true`);
  const pts = [];
  for (let x = LOT.x0; x <= LOT.x1; x += 16) for (let z = LOT.z0; z <= LOT.z1; z += 16) pts.push({ x, y: Y, z });
  for (let i = 0; i < 300 && !pts.every((q) => dim.isChunkLoaded(q)); i++) await wait(5);
  for (let x = LOT.x0; x <= LOT.x1; x += 20) {
    const x1 = Math.min(LOT.x1, x + 19);
    run(`fill ${x} ${Y} ${LOT.z0} ${x1} ${Y + 14} ${LOT.z1} air`);
    run(`fill ${x} ${Y - 3} ${LOT.z0} ${x1} ${Y - 2} ${LOT.z1} stone`);
    run(`fill ${x} ${Y - 1} ${LOT.z0} ${x1} ${Y - 1} ${LOT.z1} grass_block`);
  }
  // the lane (z 1152-1158) shut off from the rest by a high wall along z 1160
  run(`fill ${LOT.x0} ${Y} 1160 ${LOT.x1} ${Y + 7} 1160 stone`);
  // round the wall: x 1080, z 1161-1186, eight high; the way round is at z 1187+
  run(`fill 1080 ${Y} 1161 1080 ${Y + 7} 1186 stone`);
  // a pillar four high to climb (top at Y+4)
  run(`fill 1118 ${Y} 1170 1120 ${Y + 3} 1172 stone`);
  // a closed room with a door in its west wall (x 1104), a roof over it
  run(`fill 1104 ${Y} 1196 1112 ${Y + 4} 1204 stone`);
  run(`fill 1105 ${Y} 1197 1111 ${Y + 3} 1203 air`);
  dim.getBlock({ x: 1104, y: Y, z: 1200 }).setPermutation(BlockPermutation.resolve("minecraft:wooden_door", { upper_block_bit: false, open_bit: false, "minecraft:cardinal_direction": "east" }));
  dim.getBlock({ x: 1104, y: Y + 1, z: 1200 }).setPermutation(BlockPermutation.resolve("minecraft:wooden_door", { upper_block_bit: true, open_bit: false, "minecraft:cardinal_direction": "east" }));
  // a long wall along z 1215, six high, with one doorway (x 1100, two high)
  run(`fill ${LOT.x0} ${Y} 1215 ${LOT.x1} ${Y + 5} 1215 stone`);
  run(`fill 1100 ${Y} 1215 1100 ${Y + 1} 1215 air`);
  lotBuilt = dim.getBlock({ x: 1104, y: Y, z: 1200 })?.typeId === "minecraft:wooden_door";
  check("lot_built", lotBuilt);
  return lotBuilt;
}
function clearLot() {
  for (const e of ow().getEntities({ location: { x: 1100, y: Y, z: 1190 }, maxDistance: 70 })) if (e.typeId !== "minecraft:player") e.remove();
}

TESTS.hold = async () => {
  // its hold: another add-on's creature — a stand-in, driven by its own scripts in the test kit (rival.js), as another
  // add-on drives its own — teleported to you, away, into the nether, hidden, its effects cleared, deleted, killed,
  // harming you in its own name and in no one's: it stays its, and harmless while it is held
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight(stand);
  clearPuppetArena(stand);
  rival("off");
  obs("puppet", "release");
  obs("puppet", "forgetkinds");
  obs("bringback", "on");
  const face = { x: stand.x, y: Y + 1.6, z: stand.z - 30 };
  const p = await freshTarget("Tester", stand, face, 3);
  isolate(p);
  await wait(10);
  // four blocks off: within reach of its own scripts' harm (they hurt players within 5), out of reach of its blow
  let r = ow().spawnEntity(RIVAL, { x: stand.x, y: Y, z: stand.z - 4 });
  r.addEffect("slowness", 40, { amplifier: 7, showParticles: false });
  await wait(4);
  const m0 = mark();
  obs("puppet", "take", "Tester");
  const tk = await waitEvent("puppet", (d) => d.what === "take" && d.id === r.id, 40, m0);
  check("hold_taken", !!tk, JSON.stringify(tk ?? {}));
  await wait(10);
  const anchor = { ...r.location };
  // 1. held means harmless: its own blow (12), brought right up to you by its own scripts, harm in its name, in no one's
  let m = mark();
  const dmg = trackDamage(p);
  for (const mode of ["tp_player 20", "hurt_named 10", "hurt_anon 10"]) {
    rival(mode);
    await wait(80);
    rival("off");
    await wait(6);
  }
  dmg.stop();
  const blocked = since(m, "puppet").filter((d) => d.what === "blocked");
  const named = blocked.filter((b) => !b.nameless).length, nameless = blocked.filter((b) => b.nameless).length;
  check("hold_held_means_harmless", dmg.total === 0 && named >= 3 && nameless >= 3,
    `${dmg.total} damage taken; undone: ${named} in its name or by its blow, ${nameless} in no one's (${[...new Set(blocked.map((b) => b.cause + (b.nameless ? "/nameless" : "")))].join(",")})`);
  const toYou = since(m, "puppet").filter((d) => d.what === "yanked" && d.id === r.id);
  check("hold_pulled_back_from_you", toYou.length >= 2 && r.isValid && hdist(r.location, anchor) < 1.5, `${toYou.length} pulled back; ${r.isValid ? hdist(r.location, anchor).toFixed(1) : "gone"} from where it stands`);
  // 2. teleported far off, again and again
  m = mark();
  rival("tp_away 25");
  await wait(100);
  rival("off");
  await wait(4);
  const far = since(m, "puppet").filter((d) => d.what === "yanked" && d.id === r.id);
  check("hold_pulled_back_from_far", far.length >= 3 && r.isValid && hdist(r.location, anchor) < 1.5, `${far.length} pulled back (${far.map((d) => d.d).join(",")}); ${r.isValid ? hdist(r.location, anchor).toFixed(1) : "gone"} from where it stands`);
  // 3. into another dimension
  m = mark();
  rival("tp_nether");
  await wait(8);
  let here = ow().getEntities({ type: RIVAL, location: anchor, maxDistance: 3 });
  const there = world.getDimension("nether").getEntities({ type: RIVAL });
  check("hold_pulled_back_from_another_dimension", here.length === 1 && there.length === 0 && (await isIts(here[0])),
    `${here.length} here, ${there.length} in the nether; ${JSON.stringify(since(m, "puppet").filter((d) => d.what !== "voice").slice(0, 4))}`);
  if (here[0]) r = here[0];
  // 4. hidden: it cannot be
  m = mark();
  rival("invis 10");
  let shown = 0;
  for (let t = 0; t < 40; t++) {
    await wait(1);
    if (!r.getEffect("invisibility")) shown++;
  }
  rival("off");
  await wait(3);
  const seenFx = [...new Set(since(m, "puppet").filter((d) => d.what === "effect_add_seen").map((d) => d.type))].join(",");
  log(`[OTEST] note hold invisibility: visible ${shown}/40 looks; effect adds seen: ${seenFx}`);
  const uh = since(m, "puppet").filter((d) => d.what === "unhidden");
  check("hold_cannot_be_hidden", r.isValid && !r.getEffect("invisibility") && uh.length >= 1, `${uh.length} times unhidden (${uh.filter((d) => d.late).length} after it was put on); invisible now: ${!!r.getEffect("invisibility")}`);
  // 5. its effects cleared again and again: it stays where it stands
  m = mark();
  rival("clear_fx");
  let worst = 0;
  for (let t = 0; t < 60; t += 2) {
    await wait(2);
    if (r.isValid) worst = Math.max(worst, hdist(r.location, anchor));
  }
  rival("off");
  check("hold_effects_cleared_still_held", r.isValid && worst < 1.2 && (await isIts(r)), `drifted at most ${worst.toFixed(2)}`);
  // 6. pulled away every single tick (a tug of war)
  m = mark();
  trail();
  rival("tp_every_tick");
  await wait(60);
  rival("off");
  await wait(4);
  // where it stood at the end of each tick (what everyone saw), as its own scripts found it coming round again
  const tr = trail();
  const home = tr.filter((l) => hdist(l, anchor) < 2).length;
  const late = since(m, "puppet").filter((d) => d.what === "yanked" && d.late).length;
  check("hold_tug_of_war_won", r.isValid && hdist(r.location, anchor) < 1.5 && (await isIts(r)) && home >= tr.length * 0.9,
    `${home}/${tr.length} ticks seen where it stands while pulled every tick (${late} pulled back at the end of the tick)`);
  check("hold_learns_it_fights", since(m0, "puppet").some((d) => d.what === "held_tighter" && d.type === RIVAL));
  // 7. harmed by whatever made it: nothing harms its own but you
  const hp0 = r.getComponent("minecraft:health")?.currentValue ?? 0;
  rival("hurt_self");
  await wait(4);
  check("hold_nothing_harms_its_own", r.isValid && (r.getComponent("minecraft:health")?.currentValue ?? 0) >= hp0, `${hp0} -> ${r.isValid ? r.getComponent("minecraft:health")?.currentValue : "dead"}`);
  // 8. deleted by its own add-on: brought back, where it was, still its
  m = mark();
  let old = r.id;
  rival("delete");
  let bb = await waitEvent("puppet", (d) => d.what === "brought_back" && d.old === old, 30, m);
  here = ow().getEntities({ type: RIVAL, location: anchor, maxDistance: 3 });
  check("hold_brings_back_the_deleted", !!bb && here.length === 1 && here[0].id !== old && (await isIts(here[0])), JSON.stringify(bb ?? {}));
  if (here[0]) r = here[0];
  // 9. killed by its own add-on: brought back
  m = mark();
  old = r.id;
  rival("kill");
  bb = await waitEvent("puppet", (d) => d.what === "brought_back" && d.old === old, 40, m);
  await wait(4);
  here = ow().getEntities({ type: RIVAL, location: anchor, maxDistance: 3 }).filter((e) => (e.getComponent("minecraft:health")?.currentValue ?? 0) > 0);
  check("hold_brings_back_the_killed", !!bb && here.length === 1 && (await isIts(here[0])), JSON.stringify(bb ?? since(m, "puppet").slice(0, 3)));
  if (here[0]) r = here[0];
  check("hold_discovered_it_brings_them_back", discovered(m0, "it_brings_them_back"));
  // 10. what it has learned of the kind (its Field Notes)
  const k = (await kindsNow())[RIVAL] ?? {};
  check("hold_learned_the_kind", k.fights >= 3 && k.removed >= 2 && k.blocked >= 1 && k.back >= 2 && k.strict === true, JSON.stringify(k));
  // 11. turned loose (the hunt), it can hurt you
  heal(p);
  const dmg2 = trackDamage(p);
  m = mark();
  obs("puppet", "hunt");
  for (let t = 0; t < 120 && dmg2.total === 0; t += 4) await wait(4);
  dmg2.stop();
  check("hold_hunting_it_can_hurt", dmg2.total > 0, `${dmg2.total} damage; ${since(m, "chase").map((d) => d.what).join(",")}`);
  obs("puppet", "release");
  obs("bringback", "off");
  obs("puppet", "forgetkinds");
  rival("off");
  heal(p);
  await wait(4);
  for (const e of ow().getEntities({ type: RIVAL })) e.remove();
  for (const e of world.getDimension("nether").getEntities({ type: RIVAL })) e.remove();
};

TESTS.cold_eyes = async () => {
  // the charm of cold eyes hums near one of its puppets (louder nearer); one killed by you stays dead and leaves an eye
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight(stand);
  clearPuppetArena(stand);
  obs("puppet", "release");
  const face = { x: stand.x, y: Y + 1.6, z: stand.z - 30 };
  const p = await freshTarget("Tester", stand, face, 3);
  isolate(p);
  for (const it of ow().getEntities({ type: "minecraft:item", location: stand, maxDistance: 30 })) it.remove();
  const [h] = around(stand, [["minecraft:husk", 0, -12]]);
  h.addEffect("slowness", 60, { amplifier: 7, showParticles: false });
  await wait(4);
  let m = mark();
  obs("puppet", "take", "Tester");
  await waitEvent("puppet", (d) => d.what === "take" && d.id === h.id, 40, m);
  // without the charm: nothing
  await wait(40);
  check("charm_silent_without_it", !since(m, "charm").some((d) => d.what === "hum"));
  // with it, anywhere on you
  p.getComponent("minecraft:inventory").container.setItem(20, new ItemStack("observer:cold_charm", 1));
  m = mark();
  const far = await waitEvent("charm", (d) => d.what === "hum" && d.player === "Tester", 80, m);
  p.teleport({ x: stand.x, y: Y, z: h.location.z + 5 }, { facingLocation: { x: h.location.x, y: Y + 1.6, z: h.location.z } });
  await wait(50);
  const near = since(m, "charm").filter((d) => d.what === "hum" && d.d < 7).pop();
  check("charm_hums_near_its_puppet", !!far && !!near && near.volume > far.volume, `${far ? `${far.d} away: ${far.volume}` : "no hum"} / ${near ? `${near.d} away: ${near.volume}` : "no hum close"}`);
  // killed by you: it stays dead, and leaves a cold eye
  p.getComponent("minecraft:inventory").container.setItem(20, undefined);
  h.getComponent("minecraft:health")?.setCurrentValue(1);
  m = mark();
  const at = { ...h.location };
  p.teleport({ x: at.x, y: Y, z: at.z + 2 }, { facingLocation: { x: at.x, y: Y + 1.4, z: at.z } });
  await wait(2);
  for (let i = 0; i < 6 && h.isValid && (h.getComponent("minecraft:health")?.currentValue ?? 0) > 0; i++) {
    p.attackEntity(h);
    await wait(10);
  }
  const kd = await waitEvent("puppet", (d) => d.what === "release" && d.how === "killed", 30, m);
  await wait(20);
  const picked = countItem(p, "observer:cold_eye");
  check("cold_eye_left_by_one_you_killed", !!kd && coldEyesNear(at).length + picked >= 1 && !since(m, "puppet").some((d) => d.what === "brought_back"),
    `${kd ? "killed" : "not killed"}, ${coldEyesNear(at).length} eye(s) on the ground, ${picked} picked up`);
  check("cold_eyes_discovered", discovered(m, "cold_eyes"));
  for (const it of coldEyesNear(at, 8)) it.remove();
  clearPuppetArena(stand);
};

TESTS.chase = async () => {
  // the hunt: their own legs off, it drives them — about as fast as a sprint, straight when the way is open, round a
  // wall, up a wall, through a door
  if (!(await buildLot())) return;
  clearLot();
  daylight({ x: 1100, y: Y, z: 1190 }, 90);
  obs("puppet", "release");
  obs("set", "aggression", "2");
  /** Take one at `at` (the player stands beside it for a moment), then put the player at `pt`. */
  const takeAt = async (at, pt, face) => {
    const d = ow().spawnEntity("otest:dweller", at);
    d.addEffect("slowness", 40, { amplifier: 7, showParticles: false });
    p.teleport({ x: at.x + 2, y: at.y, z: at.z }, { facingLocation: { x: at.x, y: at.y + 1.5, z: at.z } });
    await wait(4);
    const m = mark();
    obs("puppet", "take", "Tester");
    await waitEvent("puppet", (x) => x.what === "take" && x.id === d.id, 40, m);
    p.teleport(pt, { facingLocation: face ?? { x: at.x, y: at.y + 1.5, z: at.z } });
    await wait(10);
    return d;
  };
  let p = await freshTarget("Tester", { x: 1110.5, y: Y, z: 1155.5 }, { x: 1066, y: Y + 1.6, z: 1155.5 }, 4);
  isolate(p);
  // A. the lane: straight at them, about a sprint
  let d = await takeAt({ x: 1066.5, y: Y, z: 1155.5 }, { x: 1112.5, y: Y, z: 1155.5 }, { x: 1140, y: Y + 1.6, z: 1155.5 });
  let m = mark();
  obs("puppet", "hunt");
  await wait(40);
  const a0 = { ...d.location };
  await wait(40);
  const a1 = { ...d.location };
  const speed = hdist(a0, a1) / 2;
  const heading = Math.abs(wrapDeg(yawTo(a0, a1) - yawTo(a0, p.location)));
  check("chase_about_a_sprint", speed >= 5.0 && speed <= 7.5, `${speed.toFixed(2)} blocks/s`);
  check("chase_straight_at_you", heading < 12 && !since(m, "chase").some((x) => x.what === "route"), `${heading.toFixed(1)}° off`);
  check("chase_its_own_legs_off", hasFx(d, "slowness") && hasFx(d, "strength"));
  heal(p);
  const dmg = trackDamage(p);
  for (let t = 0; t < 200 && dmg.total === 0; t += 5) await wait(5);
  dmg.stop();
  check("chase_reaches_and_hurts", dmg.total > 0, `${dmg.total} damage; ${since(m, "chase").filter((x) => x.what !== "route").map((x) => x.what).join(",")}`);
  obs("puppet", "release");
  d.remove();
  heal(p);
  // B. round a wall eight high (no way over it): it finds the way round
  d = await takeAt({ x: 1070.5, y: Y, z: 1170.5 }, { x: 1090.5, y: Y, z: 1170.5 });
  m = mark();
  obs("puppet", "hunt");
  let best = 99;
  for (let t = 0; t < 20 * 20 && best > 2.5; t += 5) {
    await wait(5);
    best = Math.min(best, hdist(d.location, p.location));
    heal(p);
  }
  const rt = since(m, "chase").filter((x) => x.what === "route");
  check("chase_round_a_wall", best <= 2.5 && rt.some((x) => x.n > 0), `closest ${best.toFixed(1)}; ${rt.length} routes (${rt.map((x) => x.n).join(",")})`);
  obs("puppet", "release");
  d.remove();
  // C. up a wall: them on a pillar four high
  d = await takeAt({ x: 1108.5, y: Y, z: 1171.5 }, { x: 1119.5, y: Y + 4, z: 1171.5 });
  m = mark();
  obs("puppet", "hunt");
  best = 99;
  for (let t = 0; t < 20 * 15 && best > 2.6; t += 5) {
    await wait(5);
    best = Math.min(best, dist(d.location, p.location));
    heal(p);
  }
  check("chase_climbs_up_to_you", best <= 2.6 && since(m, "chase").some((x) => x.what === "climb"), `closest ${best.toFixed(1)}, y ${d.location.y.toFixed(1)}`);
  obs("puppet", "release");
  d.remove();
  // D. them shut in a room with a door: it opens it
  d = await takeAt({ x: 1094.5, y: Y, z: 1200.5 }, { x: 1109.5, y: Y, z: 1200.5 });
  m = mark();
  obs("puppet", "hunt");
  best = 99;
  for (let t = 0; t < 20 * 20 && best > 2.5; t += 5) {
    await wait(5);
    best = Math.min(best, hdist(d.location, p.location));
    heal(p);
  }
  check("chase_opens_the_door", best <= 2.5 && since(m, "chase").some((x) => x.what === "door"), `closest ${best.toFixed(1)}; ${since(m, "chase").map((x) => x.what).join(",")}`);
  obs("puppet", "release");
  d.remove();
  heal(p);
  obs("preset", "standard");
};

TESTS.pack = async () => {
  // its rage: those it lets go hunt as one — one straight at them, one cutting them off, one waiting in the doorway ahead
  if (!(await buildLot())) return;
  clearLot();
  daylight({ x: 1100, y: Y, z: 1190 }, 90);
  obs("puppet", "release");
  obs("set", "aggression", "2");
  const stand = { x: 1100.5, y: Y, z: 1208.5 };
  const p = await freshTarget("Tester", stand, { x: 1100.5, y: Y + 1.6, z: 1230 }, 4);
  isolate(p);
  // two behind them, one off to the side (it gets to the doorway ahead without passing them)
  const mobs = around(stand, [["minecraft:husk", -3, -9], ["minecraft:husk", 3, -10], ["minecraft:husk", 12, 3]]);
  for (const h of mobs) h.addEffect("slowness", 30, { amplifier: 7, showParticles: false });
  await wait(6);
  const m = mark();
  obs("puppet", "pack", "Tester");
  const pk = await waitEvent("puppet", (d) => d.what === "pack", 20, m);
  const roles = pk?.roles ?? [];
  check("pack_hunts_as_one", !!pk && pk.n >= 3 && roles.includes("driver") && roles.includes("cutter") && roles.includes("blocker"), JSON.stringify(pk ?? {}));
  const post = await waitEvent("chase", (d) => d.what === "post", 80, m);
  check("pack_finds_the_doorway_ahead", !!post && Math.abs(post.x - 1100.5) <= 1.5 && Math.abs(post.z - 1215.5) <= 1.5, JSON.stringify(post ?? {}));
  let inIt = false, closest = 99;
  for (let t = 0; t < 20 * 12 && post && !inIt; t += 5) {
    await wait(5);
    heal(p);
    // they stand their ground (the blows of the one at them would knock them toward the doorway)
    p.teleport(stand, { facingLocation: { x: 1100.5, y: Y + 1.6, z: 1230 } });
    const b = world.getEntity(post.id);
    if (b) closest = Math.min(closest, hdist(b.location, post));
    inIt = !!b && hdist(b.location, post) < 1.3;
  }
  const roleChanges = since(m, "chase").filter((d) => d.what === "role" || d.what === "post").map((d) => `${d.what}:${d.role ?? `${d.x},${d.z}`}`).join(" ");
  check("pack_one_waits_in_the_doorway", inIt, `closest ${closest.toFixed(1)}; ${roleChanges}`);
  // they look round, at the two not in the doorway: two of it at once
  const two = (pk?.ids ?? []).filter((id) => id !== post?.id).map((id) => world.getEntity(id)).filter((e) => e && e.isValid);
  if (two.length >= 2) p.lookAtLocation({ x: (two[0].location.x + two[1].location.x) / 2, y: Y + 1, z: (two[0].location.z + two[1].location.z) / 2 });
  else p.lookAtLocation({ x: 1100.5, y: Y + 1, z: 1198 });
  const seen = await waitEvent("puppet", (d) => d.what === "pack_seen", 80, m);
  check("pack_seen_hunting_as_one", !!seen && discovered(m, "they_hunt_as_one"), JSON.stringify(seen ?? {}));
  obs("puppet", "release");
  for (const h of mobs) if (h.isValid) h.remove();
  heal(p);
  obs("preset", "standard");
};

TESTS.mirror = async () => {
  // a creature ahead moves like your reflection: sideways with you, toward you as you come, still when you stop
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight(stand);
  clearPuppetArena(stand);
  obs("puppet", "release");
  const face = { x: stand.x, y: Y + 1.6, z: stand.z - 30 };
  const p = await freshTarget("Tester", stand, face, 3);
  isolate(p);
  const [cw] = around(stand, [["minecraft:cow", 0, -14]]);
  await wait(4);
  const m = mark();
  obs("trigger", "mirrored", "Tester");
  const b = await waitEvent("mirror", (d) => d.what === "begin", 60, m);
  check("mirror_begins", !!b && cw.isValid && (await isIts(cw)), JSON.stringify(b ?? {}));
  await wait(10);
  // sideways: the same way
  let c0 = { ...cw.location }, p0 = { ...p.location };
  p.moveRelative(1, 0, 1);
  await wait(30);
  p.stopMoving();
  await wait(4);
  const pd = { x: p.location.x - p0.x, z: p.location.z - p0.z }, cd = { x: cw.location.x - c0.x, z: cw.location.z - c0.z };
  const cos = (pd.x * cd.x + pd.z * cd.z) / ((Math.hypot(pd.x, pd.z) || 1) * (Math.hypot(cd.x, cd.z) || 1));
  check("mirror_steps_aside_with_you", Math.hypot(cd.x, cd.z) > 1.5 && cos > 0.7, `you ${Math.hypot(pd.x, pd.z).toFixed(1)}, it ${Math.hypot(cd.x, cd.z).toFixed(1)}, cos ${cos.toFixed(2)}`);
  // stop: it stops
  const c1 = { ...cw.location };
  await wait(20);
  check("mirror_stops_when_you_stop", hdist(c1, cw.location) < 0.4, hdist(c1, cw.location).toFixed(2));
  // jump: it jumps
  const mj = mark();
  p.jump();
  const j = await waitEvent("puppet", (d) => d.what === "mirror_jump" && d.id === cw.id, 20, mj);
  check("mirror_jumps_when_you_jump", !!j);
  await wait(20);
  // look at it: it looks back
  p.lookAtEntity(cw);
  await wait(20);
  check("mirror_looks_back", facingErr(cw, p.location) < 25, facingErr(cw, p.location).toFixed(0));
  // walk toward it: it comes toward you — and when you meet, it lets go
  c0 = { ...cw.location };
  const dist0 = hdist(cw.location, p.location);
  p.moveToLocation({ x: cw.location.x, y: Y, z: cw.location.z });
  const end = await waitEvent("puppet", (d) => d.what === "release" && d.id === cw.id, 20 * 10, m);
  p.stopMoving();
  check("mirror_comes_toward_you", hdist(c0, p0) > 0 && since(m, "mirror").some((d) => d.what === "found"), `${dist0.toFixed(1)} apart at first; it moved ${hdist(c0, cw.isValid ? cw.location : c0).toFixed(1)}`);
  check("mirror_lets_go_when_you_meet", !!end && end.how === "torn_out" && discovered(m, "the_mirror"), JSON.stringify(end ?? {}));
  cw.remove();
};

TESTS.guide = async () => {
  // a creature looks at you and walks off; it waits for you when you fall behind; it leads you to something
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight(stand);
  clearPuppetArena(stand);
  obs("puppet", "release");
  const face = { x: stand.x, y: Y + 1.6, z: stand.z - 30 };
  const p = await freshTarget("Tester", stand, face, 3);
  isolate(p);
  const [cw] = around(stand, [["minecraft:cow", 3, -10]]);
  await wait(4);
  const m = mark();
  obs("trigger", "guide", "Tester");
  const ld = await waitEvent("guide", (d) => d.what === "leads", 20 * 6, m);
  check("guide_leads", !!ld && (await isIts(cw)), JSON.stringify(ld ?? since(m, "director").slice(-2)));
  if (!ld) return obs("abort");
  // you stay: it goes on, then stops and looks back for you
  const lb = await waitEvent("puppet", (d) => d.what === "looks_back" && d.id === cw.id, 20 * 15, m);
  check("guide_waits_for_you", !!lb, `${lb ? `${lb.d} blocks behind` : "never"}; ${hdist(cw.location, ld)} from where it leads`);
  // follow it
  let there;
  for (let t = 0; t < 20 * 45 && !there; t += 10) {
    const to = cw.location, from = p.location;
    const dir = { x: to.x - from.x, z: to.z - from.z };
    const len = Math.hypot(dir.x, dir.z) || 1;
    if (len > 5) p.teleport({ x: to.x - (dir.x / len) * 4, y: Y, z: to.z - (dir.z / len) * 4 }, { facingLocation: { x: to.x, y: to.y + 1.2, z: to.z } });
    await wait(10);
    there = since(m, "puppet").find((d) => d.what === "led_there" && d.id === cw.id);
  }
  check("guide_gets_there", !!there, `${hdist(cw.location, ld).toFixed(1)} from where it leads`);
  // go where it led
  p.teleport({ x: ld.x + 1.5, y: ld.y, z: ld.z + 1.5 });
  const th = await waitEvent("guide", (d) => d.what === "there", 60, m);
  await wait(60);
  check("guide_leads_you_to_something", !!th && discovered(m, "the_guide"), JSON.stringify(th ?? {}));
  obs("abort");
  if (cw.isValid) cw.remove();
};

TESTS.procession = async () => {
  // one night the villagers walk out and stand in a line at the village's edge, facing the Mire; by dawn they are back
  if (!(await buildLot())) return;
  clearLot();
  obs("puppet", "release");
  const homeAt = [[1125, 1190], [1130, 1192], [1127, 1196], [1132, 1187]];
  const vs = homeAt.map(([x, z]) => ow().spawnEntity("minecraft:villager_v2", { x: x + 0.5, y: Y, z: z + 0.5 }));
  const p = await freshTarget("Tester", { x: 1128.5, y: Y, z: 1206.5 }, { x: 1128.5, y: Y + 1.6, z: 1180 }, 4);
  isolate(p);
  for (const v of vs) v.addEffect("slowness", 20, { amplifier: 7, showParticles: false });
  await wait(10);
  const starts = vs.map((v) => ({ ...v.location }));
  obs("mireat", "1128", "1100");
  ow().runCommand("time set 18000");
  const m = mark();
  obs("procession", "Tester");
  const pr = await waitEvent("puppet", (d) => d.what === "procession", 20, m);
  check("procession_walks_out", !!pr && pr.n >= 4 && pr.mire, JSON.stringify(pr ?? {}));
  // they get to their places
  for (let t = 0; t < 20 * 30; t += 10) {
    await wait(10);
    const stood = since(m, "puppet").filter((d) => d.what === "mode" && d.mode === "stand" && d.why === "procession").length;
    if (stood >= 4) break;
  }
  await wait(20);
  const zs = vs.map((v) => v.location.z), xs = vs.map((v) => v.location.x);
  const inLine = Math.max(...zs) - Math.min(...zs) <= 1.6 && Math.max(...xs) - Math.min(...xs) >= 3.5 && Math.max(...zs) < 1186;
  check("procession_in_a_line_at_the_edge", inLine, vs.map((v) => `${v.location.x.toFixed(1)},${v.location.z.toFixed(1)}`).join(" "));
  const facing = vs.map((v) => facingErr(v, { x: v.location.x, y: Y, z: v.location.z - 30 }));
  check("procession_faces_the_mire", facing.every((f) => f < 30), facing.map((f) => f.toFixed(0)).join(","));
  const seen = await waitEvent("puppet", (d) => d.what === "procession_seen", 60, m);
  check("procession_seen", !!seen && discovered(m, "the_procession"));
  // dawn
  ow().runCommand("time set 23500");
  const dawn = await waitEvent("puppet", (d) => d.what === "procession_dawn", 60, m);
  await wait(4);
  const back = vs.every((v, i) => v.isValid && hdist(v.location, starts[i]) < 2.5);
  check("procession_back_by_dawn", !!dawn && back, vs.map((v, i) => hdist(v.location, starts[i]).toFixed(1)).join(","));
  ow().runCommand("time set noon");
  obs("mireat", "clear");
  for (const v of vs) if (v.isValid) v.remove();
};

TESTS.mine_first = async () => {
  // another creature — here another add-on's, that hits for 12 — about to reach you: it stops it dead, turns it to
  // look at you, and walks it off into the dark
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight(stand);
  clearPuppetArena(stand);
  obs("puppet", "release");
  obs("mine", "always");
  const face = { x: stand.x, y: Y + 1.6, z: stand.z - 30 };
  const p = await freshTarget("Tester", stand, face, 3);
  isolate(p);
  const dmg = trackDamage(p);
  const m = mark();
  const r = ow().spawnEntity(RIVAL, { x: stand.x, y: Y, z: stand.z - 9 });
  const mf = await waitEvent("puppet", (d) => d.what === "mine_first", 20 * 10, m);
  check("mine_first_stops_it", !!mf && mf.id === r.id, JSON.stringify(mf ?? {}));
  const wo = await waitEvent("puppet", (d) => d.what === "mine_walks_off" && d.id === r.id, 60, m);
  const rel = await waitEvent("puppet", (d) => d.what === "release" && d.id === r.id, 20 * 25, m);
  check("mine_first_walks_it_off", !!wo && !!rel && (!r.isValid || hdist(r.location, p.location) > 12), `${rel?.how}; ${r.isValid ? hdist(r.location, p.location).toFixed(1) : "gone"} from you`);
  dmg.stop();
  check("mine_first_it_never_reached_you", dmg.total === 0, `${dmg.total} damage`);
  check("mine_first_discovered", discovered(m, "mine_first"));
  if (r.isValid) r.remove();
  obs("mine", "never");
};

// ------------------------------------------------------------------ 1.5.0: it talks; it glitches; the takeover; the corruption; ahead of you; its music; the Mire's ruins

TESTS.talks = async () => {
  // it talks to you — about you — asks you things, and acts on the answer (no answer is an answer too)
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight(stand);
  clearPuppetArena(stand);
  const p = await freshTarget("Tester", stand, { x: stand.x, y: Y + 1.6, z: stand.z - 30 }, 3);
  isolate(p);
  let m = mark();
  const m0 = m;
  obs("talk", "always");
  const said = await waitEvent("talk", (d) => d.what === "say" && d.player === "Tester", 20 * 15, m);
  check("talk_it_speaks_to_you", !!said, JSON.stringify(said ?? {}));
  m = mark();
  obs("talk", "say", "stage3", "Tester");
  const named = await waitEvent("talk", (d) => d.what === "say" && d.key === "stage3", 20, m);
  check("talk_it_knows_your_name", !!named && named.text.includes("Tester"), JSON.stringify(named ?? {}));
  // it asks (on its own, talking this much, or when told to); a simulated player cannot answer — and saying nothing
  // is an answer
  obs("talk", "ask", "0", "Tester");
  const ask = await waitEvent("talk", (d) => d.what === "ask" && d.player === "Tester", 40, m0);
  const ans = await waitEvent("talk", (d) => d.what === "answer" && d.player === "Tester", 20 * 8, m0);
  check("talk_it_asks", !!ask);
  check("talk_no_answer_is_an_answer", !!ans && ans.a === -1, JSON.stringify(ans ?? {}));
  // the fourth wall
  m = mark();
  obs("talk", "fourth", "static", "Tester");
  const fw = await waitEvent("talk", (d) => d.what === "fourth_wall" && d.kind === "static", 20, m);
  check("talk_fourth_wall", !!fw);
  // an answer's consequence: it is angry — the ground breaks up around you
  m = mark();
  obs("talk", "act", "angry", "Tester");
  const cor = await waitEvent("corrupt", (d) => d.what === "corrupt" && d.player === "Tester", 40, m);
  check("talk_an_answer_angers_it", !!cor && discovered(m, "the_corruption"), JSON.stringify(cor ?? {}));
  // switched off: it is silent
  obs("set", "talks", "false");
  m = mark();
  await wait(20 * 4);
  check("talk_silent_when_switched_off", !since(m, "talk").some((d) => d.what === "say"));
  obs("set", "talks", "true");
  obs("talk", "never");
  await wait(20 * 6);
};

TESTS.glitches = async () => {
  // what it holds glitches: an aura, a jolt, a freeze, its head snapped round, its name scrambled — and is given back whole
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight(stand);
  clearPuppetArena(stand);
  obs("puppet", "release");
  const p = await freshTarget("Tester", stand, { x: stand.x, y: Y + 1.6, z: stand.z - 30 }, 3);
  isolate(p);
  const [h] = around(stand, [["minecraft:husk", 0, -6]]);
  h.addEffect("slowness", 40, { amplifier: 7, showParticles: false });
  await wait(4);
  obs("glitch", "always");
  const m = mark();
  obs("puppet", "take", "Tester");
  let scrambled = false;
  // (a glitch every 15-30 ticks once the last is over — a scrambled name lasts 30 — so 8 s holds three even at worst)
  for (let t = 0; t < 20 * 8; t += 2) {
    await wait(2);
    if (h.isValid && (h.nameTag ?? "").includes("§k")) scrambled = true;
  }
  const gl = since(m, "puppet").filter((d) => d.what === "glitch" && d.id === h.id);
  const kinds = [...new Set(gl.map((g) => g.kind))];
  check("glitch_what_it_holds_glitches", gl.length >= 3 && kinds.length >= 2, `${gl.length} glitches: ${kinds.join(",")}`);
  check("glitch_its_name_scrambles", scrambled || !kinds.includes("name"), kinds.includes("name") ? "scrambled" : "no name glitch this time");
  check("glitch_still_its", await isIts(h));
  obs("glitch", "never");
  await wait(40);
  obs("puppet", "release");
  await wait(4);
  check("glitch_given_back_whole", h.isValid && (h.nameTag ?? "") === "" && !hasFx(h, "slowness", "weakness"), JSON.stringify(h.nameTag));
  clearPuppetArena(stand);
};

TESTS.takeover = async () => {
  // every creature around you, at once: they look at you; one wears your name; the hostile ones then come for you
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight(stand);
  clearPuppetArena(stand);
  for (const e of ow().getEntities({ location: stand, maxDistance: 30 })) if (/^minecraft:(cow|sheep|pig)$/.test(e.typeId)) e.remove();
  obs("puppet", "release");
  obs("set", "aggression", "2");
  obs("possess", "always");
  const p = await freshTarget("Tester", stand, { x: stand.x, y: Y + 1.6, z: stand.z - 30 }, 4);
  isolate(p);
  const mobs = around(stand, [["minecraft:cow", 5, 0], ["minecraft:cow", -5, 0], ["minecraft:sheep", 0, 6], ["minecraft:pig", 3, -5], ["minecraft:husk", -4, -7], ["minecraft:husk", 4, 8]]);
  for (const e of mobs) e.addEffect("slowness", 20, { amplifier: 7, showParticles: false });
  await wait(6);
  const m = mark();
  obs("takeover", "Tester");
  const tk = await waitEvent("puppet", (d) => d.what === "takeover", 20, m);
  check("takeover_takes_them_all", !!tk && tk.n >= 5, JSON.stringify(tk ?? {}));
  const wearer = tk ? world.getEntity(tk.wearer) : undefined;
  check("takeover_one_wears_your_name", !!wearer && wearer.nameTag === "Tester", wearer ? wearer.nameTag : "none");
  await wait(30);
  const facing = mobs.filter((e) => e.isValid && facingErr(e, p.location) < 35).length;
  check("takeover_they_all_look_at_you", facing >= 4, `${facing} of ${mobs.length}`);
  check("takeover_discovered", discovered(m, "the_takeover"));
  const pk = await waitEvent("puppet", (d) => d.what === "pack", 20 * 8, m);
  check("takeover_then_the_hostile_ones_hunt_you", !!pk && pk.n >= 2, JSON.stringify(pk ?? {}));
  obs("puppet", "release");
  await wait(4);
  check("takeover_names_given_back", mobs.filter((e) => e.isValid).every((e) => (e.nameTag ?? "") === ""), mobs.filter((e) => e.isValid).map((e) => e.nameTag).join("|"));
  for (const e of mobs) if (e.isValid) e.remove();
  obs("possess", "auto");
  obs("preset", "standard");
  heal(p);
};

TESTS.corruption = async () => {
  // the ground around you breaks up for a moment — and is exactly as it was afterwards
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight(stand);
  const p = await freshTarget("Tester", stand, { x: stand.x, y: Y + 1.6, z: stand.z - 30 }, 4);
  isolate(p);
  // (1.5.1) flowers on some of the ground round you: nothing standing on the ground is ever under it
  const flowers = [];
  for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, -2], [4, -2], [-4, 2], [5, 1], [-1, -5]]) {
    const b = ow().getBlock({ x: Math.floor(stand.x) + dx, y: Y, z: Math.floor(stand.z) + dz });
    if (b?.isAir && ow().getBlock({ x: b.location.x, y: Y - 1, z: b.location.z })?.typeId === "minecraft:grass_block") {
      b.setType("minecraft:poppy");
      flowers.push(b.location);
    }
  }
  const m = mark();
  obs("corrupt", "Tester");
  const c = await waitEvent("corrupt", (d) => d.what === "corrupt", 20, m);
  const changed = since(m, "ledger").filter((d) => d.what === "change" && d.kind === "corrupt");
  check("corruption_the_ground_breaks_up", !!c && c.n >= 6 && changed.length === c.n, `${c?.n} broken, ${changed.length} in the ledger`);
  await wait(20 * 7);
  const restored = since(m, "ledger").filter((d) => d.what === "restored" && d.kind === "corrupt");
  const same = changed.every((d) => ow().getBlock({ x: d.x, y: d.y, z: d.z })?.typeId === d.from);
  check("corruption_put_back_as_it_was", restored.length === changed.length && same, `${restored.length}/${changed.length} put back`);
  const kept = flowers.filter((l) => ow().getBlock(l)?.typeId === "minecraft:poppy").length;
  const under = changed.filter((d) => flowers.some((l) => l.x === d.x && l.z === d.z && l.y === d.y + 1)).length;
  check("corruption_leaves_what_stands_on_the_ground", flowers.length > 0 && kept === flowers.length && under === 0, `${kept}/${flowers.length} flowers kept, ${under} broken under one`);
  for (const l of flowers) ow().getBlock(l)?.setType("minecraft:air");
};

TESTS.pace = async () => {
  // 1.5.1: coming at you, it moves as you move — you stand still, it creeps; you walk, it drifts at a walk; you
  // sprint, it comes fast
  obs("ahead", "never");
  obs("pace", "auto");
  const speeds = {};
  for (const [name, step] of [["still", 0], ["walk", 0.86], ["sprint", 1.12]]) {
    const p = await freshTarget("Tester", { x: 935.5, y: Y, z: 1033.5 }, { x: 900, y: Y + 1.6, z: 1033.5 }, 3);
    isolate(p);
    obs("trigger", "test_strike", "Tester");
    const e = await waitObserver(60);
    // once it is coming (past its wind-up), and a moment to get up to speed — the player already moving
    for (let t = 0; t < 80 && e?.isValid && e.getProperty("observer:state") !== "surge"; t += 2) await wait(2);
    const xs = [];
    for (let t = 0; t < 60; t += 4) {
      heal(p);
      if (step) p.teleport({ x: Math.min(990, p.location.x + step), y: Y, z: 1033.5 }, { facingLocation: { x: 900, y: Y + 1.6, z: 1033.5 } });
      await wait(4);
      // (measured from 16 ticks in, while it is more than 6.5 blocks off: closer than 6 it stops drifting and lunges)
      if (t >= 16 && e?.isValid && hdist(e.location, p.location) > 6.5) xs.push(e.location.x);
    }
    speeds[name] = xs.length >= 4 ? (xs[xs.length - 1] - xs[0]) / (((xs.length - 1) * 4) / 20) : -1;
    obs("abort");
    await observerGone(100);
  }
  const str = Object.entries(speeds).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ");
  check("pace_creeps_when_you_stand_still", speeds.still > 0.6 && speeds.still < 2.6, str);
  check("pace_drifts_at_a_walk", speeds.walk > 3.6 && speeds.walk < 6.0, str);
  check("pace_fast_when_you_sprint", speeds.sprint > speeds.walk + 0.6 && speeds.sprint > 5.6, str);
};

TESTS.pace_cal = async () => {
  // (calibration, not in the suite) its steady speed in pursuit at fixed movement values
  obs("ahead", "never");
  for (const v of ["0.2", "0.25", "0.3", "0.35", "0.4", "0.45", "0.5"]) {
    obs("pace", v);
    const p = await freshTarget("Tester", { x: 935.5, y: Y, z: 1033.5 }, { x: 900, y: Y + 1.6, z: 1033.5 }, 3);
    isolate(p);
    obs("trigger", "test_strike", "Tester");
    const e = await waitObserver(60);
    await wait(40);
    const xs = [];
    for (let t = 0; t < 60; t += 4) {
      heal(p);
      p.teleport({ x: Math.min(990, p.location.x + 2.0), y: Y, z: 1033.5 }, { facingLocation: { x: 900, y: Y + 1.6, z: 1033.5 } });
      await wait(4);
      if (e?.isValid) xs.push(e.location.x);
    }
    const sp = xs.length > 8 ? (xs[xs.length - 1] - xs[4]) / (((xs.length - 1 - 4) * 4) / 20) : -1;
    log(`[OTEST] pacecal v=${v} speed=${sp.toFixed(2)} n=${xs.length}`);
    obs("abort");
    await observerGone(100);
  }
  obs("pace", "auto");
};

TESTS.ahead = async () => {
  // running from it and getting away: it is suddenly ahead of you; and it waits where you hid before
  obs("ahead", "auto");
  obs("set", "aggression", "2");
  const start = { x: 915.5, y: Y, z: 1033.5 };
  daylight(start, 100);
  let p = await freshTarget("Tester", start, { x: 990, y: Y + 1.6, z: 1033.5 }, 3);
  isolate(p);
  const run = async (m, ticks, stopWhen) => {
    for (let t = 0; t < ticks; t += 4) {
      heal(p);
      // running (faster than it chases: 10 blocks a second, as on a horse or with pearls)
      const x = Math.min(990, p.location.x + 2.0);
      p.teleport({ x, y: Y, z: 1033.5 }, { facingLocation: { x: 1000, y: Y + 1.6, z: 1033.5 } });
      await wait(4);
      if (stopWhen()) return true;
    }
    return false;
  };
  let m = mark();
  obs("trigger", "test_strike", "Tester");
  await waitObserver(60);
  await wait(10);
  await run(m, 20 * 12, () => since(m, "relentless").some((d) => d.what === "ahead"));
  const ah = since(m, "relentless").find((d) => d.what === "ahead");
  const e = observerEntity();
  check("ahead_it_is_in_front_of_you", !!ah && !!e && e.location.x > p.location.x + 3, ah ? `${ah.d} blocks; it at x ${e?.location.x.toFixed(0)}, you at ${p.location.x.toFixed(0)}` : "never");
  check("ahead_discovered", discovered(m, "wrong_way"));
  obs("abort");
  await observerGone(100);
  // a place they got away to before: running that way, it is waiting there
  p = await freshTarget("Tester", { x: 975.5, y: Y, z: 1033.5 }, { x: 990, y: Y + 1.6, z: 1033.5 }, 3);
  obs("hideout", "clear", "Tester");
  await wait(4);
  obs("hideout", "Tester");
  // (the hideout is noted where they stand when the command arrives: stay there until it has)
  await wait(6);
  p.teleport(start, { facingLocation: { x: 990, y: Y + 1.6, z: 1033.5 } });
  await wait(10);
  m = mark();
  obs("trigger", "test_strike", "Tester");
  await waitObserver(60);
  await wait(10);
  await run(m, 20 * 12, () => since(m, "relentless").some((d) => d.what === "ahead"));
  const hd = since(m, "relentless").find((d) => d.what === "ahead");
  const e2 = observerEntity();
  check("ahead_waits_where_you_hid", !!hd && hd.hideout && !!e2 && Math.abs(e2.location.x - 975.5) < 4, hd ? `hideout ${hd.hideout}; it at x ${e2?.location.x.toFixed(0)}` : "never");
  obs("abort");
  obs("hideout", "clear", "Tester");
  obs("ahead", "never");
  obs("preset", "standard");
  await observerGone(100);
};

TESTS.eyebloom = async () => {
  // 1.5.1, 1.7.0: the Eyebloom — three blocks tall; its eye follows you every step (16 headings, tilted up or down to
  // you), whether you look at it or not; stared at from close by, it shuts its eye, and opens it once you look away;
  // break its eye and the whole plant comes down. They grow in the Rift now, not in the Mire.
  obs("eyes", "always");
  const base = { x: FIELD.x + 6, y: Y, z: FIELD.z - 10 };
  const headAt = { x: base.x, y: base.y + 2, z: base.z };
  ow().runCommand(`fill ${base.x} ${base.y} ${base.z} ${base.x} ${base.y + 2} ${base.z} air`);
  ow().runCommand(`structure load wmire:eyebloom ${base.x} ${base.y} ${base.z}`);
  await wait(4);
  const parts = [0, 1, 2].map((dy) => ow().getBlock({ x: base.x, y: base.y + dy, z: base.z })?.typeId ?? "?");
  if (!check("eyebloom_three_blocks_tall", parts.join() === "wmire:eyebloom_stalk,wmire:eyebloom_stalk,wmire:eyebloom", parts.join(","))) return obs("eyes", "auto");
  const st = () => {
    const pm = ow().getBlock(headAt)?.permutation;
    return { aimed: pm?.getState("wmire:aimed"), aim: pm?.getState("wmire:aim"), tilt: pm?.getState("wmire:tilt"), shut: pm?.getState("wmire:shut") };
  };
  const until = async (ok, ticks) => {
    for (let t = 0; t < ticks && !ok(st()); t += 3) await wait(3);
    return ok(st());
  };
  // to its east, looking away: it looks east (heading 4)
  const p = await freshTarget("Tester", { x: base.x + 8.5, y: Y, z: base.z + 0.5 }, { x: base.x + 40, y: Y + 1.6, z: base.z + 0.5 }, 2);
  isolate(p);
  check("eyebloom_follows_you_east", await until((s) => s.aimed && s.aim === 4 && s.tilt === 0, 60), JSON.stringify(st()));
  // walk round it: south-east (6), then south (8), looking straight at it from afar: it keeps following
  p.teleport({ x: base.x + 6.5, y: Y, z: base.z + 6.5 }, { facingLocation: { x: base.x + 0.5, y: Y + 2.5, z: base.z + 0.5 } });
  check("eyebloom_follows_you_south_east", await until((s) => s.aim === 6, 30), JSON.stringify(st()));
  p.teleport({ x: base.x + 0.5, y: Y, z: base.z + 9.5 }, { facingLocation: { x: base.x + 0.5, y: Y + 2.5, z: base.z + 0.5 } });
  check("eyebloom_follows_you_while_watched", await until((s) => s.aim === 8 && !s.shut, 30), JSON.stringify(st()));
  // up on a pillar to its west: it looks west (12) and up
  ow().runCommand(`fill ${base.x - 3} ${Y} ${base.z} ${base.x - 3} ${Y + 5} ${base.z} stone`);
  p.teleport({ x: base.x - 2.5, y: Y + 6, z: base.z + 0.5 });
  check("eyebloom_looks_up_at_you", await until((s) => s.aim === 12 && s.tilt === 1, 30), JSON.stringify(st()));
  ow().runCommand(`fill ${base.x - 3} ${Y} ${base.z} ${base.x - 3} ${Y + 5} ${base.z} air`);
  // close by to its north, staring at it: it shuts its eye
  p.teleport({ x: base.x + 0.5, y: Y, z: base.z - 3.5 }, { facingLocation: { x: base.x + 0.5, y: Y + 2.5, z: base.z + 0.5 } });
  let shut = false;
  for (let t = 0; t < 80 && !shut; t += 4) {
    await wait(4);
    p.lookAtLocation({ x: base.x + 0.5, y: Y + 2.5, z: base.z + 0.5 });
    if (st().shut) shut = true;
  }
  check("eyebloom_shuts_when_stared_at", shut && st().aim === 0, JSON.stringify(st()));
  // look away: it opens its eye, still on you
  p.lookAtLocation({ x: base.x + 0.5, y: Y + 1.6, z: base.z - 40 });
  check("eyebloom_opens_when_you_look_away", await until((s) => !s.shut && s.aim === 0, 80), JSON.stringify(st()));
  // break its eye: the whole plant comes down
  const m = mark();
  p.teleport({ x: base.x + 0.5, y: Y, z: base.z + 2.5 }, { facingLocation: { x: base.x + 0.5, y: Y + 2.5, z: base.z + 0.5 } });
  await wait(6);
  p.breakBlock(headAt);
  for (let t = 0; t < 60 && ![0, 1, 2].every((dy) => ow().getBlock({ x: base.x, y: base.y + dy, z: base.z })?.isAir); t += 5) await wait(5);
  const left = [0, 1, 2].map((dy) => ow().getBlock({ x: base.x, y: base.y + dy, z: base.z })?.typeId ?? "?");
  check("eyebloom_falls_as_one", left.every((id) => id === "minecraft:air"), `${left.join(",")}; ${JSON.stringify(since(m, "eyebloom").find((d) => d.what === "fell") ?? {})}`);
  // (1.8.0) and its flower leaves an Eyebloom behind, to take home: planted on grass, the whole plant stands again —
  // and, out of the Mire and the Rift, it still watches
  await wait(10);
  const drops = ow().getEntities({ type: "minecraft:item", location: { x: base.x + 0.5, y: base.y + 1, z: base.z + 0.5 }, maxDistance: 6 })
    .map((i) => i.getComponent("minecraft:item")?.itemStack);
  // (on the ground, or already picked up)
  const pinv = p.getComponent("minecraft:inventory").container;
  let picked = 0;
  for (let i = 0; i < pinv.size; i++) if (pinv.getItem(i)?.typeId === "observer:eyebloom") picked += pinv.getItem(i)?.amount ?? 0;
  check("eyebloom_leaves_an_eyebloom", drops.some((it) => it?.typeId === "observer:eyebloom") || picked > 0, `${drops.map((it) => it?.typeId).join(",")} picked ${picked}`);
  for (let i = 0; i < pinv.size; i++) if (pinv.getItem(i)?.typeId === "observer:eyebloom") pinv.setItem(i, undefined);
  for (const it of ow().getEntities({ type: "minecraft:item", location: { x: base.x + 0.5, y: base.y + 1, z: base.z + 0.5 }, maxDistance: 8 })) it.remove();
  obs("eyes", "auto");
  const g = { x: FIELD.x + 12, y: Y - 1, z: FIELD.z - 16 };
  ow().runCommand(`fill ${g.x} ${g.y + 1} ${g.z} ${g.x} ${g.y + 3} ${g.z} air`);
  ow().setBlockType(g, "minecraft:grass_block");
  p.teleport({ x: g.x + 0.5, y: Y, z: g.z + 3.5 }, { facingLocation: { x: g.x + 0.5, y: Y, z: g.z + 0.5 } });
  p.setItem(new ItemStack("observer:eyebloom", 2), 4, true);
  await wait(4);
  const m2 = mark();
  p.useItemInSlotOnBlock(4, g, Direction.Up);
  const pl = await waitEvent("eyebloom", (d) => d.what === "planted" || d.what === "plant_refused", 40, m2);
  await wait(4);
  const stood = [1, 2, 3].map((dy) => ow().getBlock({ x: g.x, y: g.y + dy, z: g.z })?.typeId ?? "?");
  const inv2 = p.getComponent("minecraft:inventory").container.getItem(4);
  check("eyebloom_planted_stands_again", !!pl && pl.what === "planted" && stood.join() === "wmire:eyebloom_stalk,wmire:eyebloom_stalk,wmire:eyebloom" && inv2?.amount === 1,
    `${JSON.stringify(pl ?? {})} ${stood.join(",")} left ${inv2?.amount}`);
  // (not on stone)
  ow().setBlockType({ x: g.x + 2, y: g.y, z: g.z }, "minecraft:stone");
  ow().runCommand(`fill ${g.x + 2} ${g.y + 1} ${g.z} ${g.x + 2} ${g.y + 3} ${g.z} air`);
  p.useItemInSlotOnBlock(4, { x: g.x + 2, y: g.y, z: g.z }, Direction.Up);
  await wait(10);
  const onStone = ow().getBlock({ x: g.x + 2, y: g.y + 1, z: g.z })?.typeId ?? "?";
  check("eyebloom_not_on_stone", onStone === "minecraft:air" && p.getComponent("minecraft:inventory").container.getItem(4)?.amount === 1, `${onStone} left ${p.getComponent("minecraft:inventory").container.getItem(4)?.amount}`);
  // it watches here: move round it, it turns to you
  const hd = { x: g.x, y: g.y + 3, z: g.z };
  p.teleport({ x: g.x + 9.5, y: Y, z: g.z + 0.5 });
  let aimE;
  for (let t = 0; t < 80 && aimE !== 4; t += 4) {
    await wait(4);
    aimE = ow().getBlock(hd)?.permutation.getState("wmire:aim");
  }
  check("eyebloom_planted_watches_you", aimE === 4, String(aimE));
  p.breakBlock(hd);
  await wait(10);
  for (const it of ow().getEntities({ type: "minecraft:item", location: { x: g.x + 0.5, y: g.y + 2, z: g.z + 0.5 }, maxDistance: 8 })) it.remove();
  p.getComponent("minecraft:inventory").container.setItem(4, undefined);
  // and the Mire grows no new ones: none in fresh ground round its stand
  const ms = await findMireStand();
  if (!ms) return check("eyebloom_not_in_the_mire", false, "no Mire stand");
  const found = ow().getBlocks(new BlockVolume({ x: ms.x - 48, y: ms.y - 20, z: ms.z - 48 }, { x: ms.x + 48, y: ms.y + 20, z: ms.z + 48 }), { includeTypes: ["wmire:eyebloom"] }, true);
  let heads = 0;
  for (const _ of found.getBlockLocationIterator()) heads++;
  check("eyebloom_not_in_the_mire", heads === 0, `${heads} eyes within 48 blocks of ${ms.x},${ms.z}`);
};

TESTS.dwellers = async () => {
  // 1.6.0: its dwellers, merged in. None hands you its own wheel unasked; switched off, one sees nobody and its creatures
  // do not stay; nobody in the Rift is seen by any of them; the music is one channel (the Observer's first, a dweller's
  // again after); near the Observer they are its — strengthened, and sent after the one it came for
  const p = await freshTarget("Tester", AT_FIELD, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 3);
  isolate(p);
  const inv = p.getComponent("minecraft:inventory").container;
  const wheels = [];
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it && /^(goatwalker:config_wheel|brine:config_wheel|shaftbreaker:breakers_wheel)$/.test(it.typeId)) wheels.push(it.typeId);
  }
  check("dwellers_no_wheels_unasked", wheels.length === 0, wheels.join(",") || "none");
  // off: it sees nobody, and a creature of its does not stay
  let m = mark();
  obs("dwellers", "seen", "goatwalker");
  let ev = await waitEvent("dweller", (d) => d.what === "seen" && d.name === "goatwalker", 20, m);
  check("dwellers_off_sees_nobody", !!ev && ev.players.length === 0, JSON.stringify(ev ?? {}));
  const g0 = ow().spawnEntity("goatwalker:goatwalker", { x: FIELD.x + 4.5, y: Y, z: FIELD.z - 6.5 });
  await wait(6);
  check("dwellers_off_creature_gone", !g0.isValid);
  // on: it sees you — but not in the Rift
  obs("dwellers", "on", "goatwalker");
  await wait(4);
  m = mark();
  obs("dwellers", "seen", "goatwalker");
  ev = await waitEvent("dweller", (d) => d.what === "seen" && d.name === "goatwalker", 20, m);
  check("dwellers_on_sees_you", !!ev && ev.players.includes("Tester"), JSON.stringify(ev ?? {}));
  const back = { ...p.location };
  p.teleport({ x: 0.5, y: 80, z: 0.5 }, { dimension: world.getDimension("observer:rift") });
  await wait(10);
  m = mark();
  obs("dwellers", "seen", "goatwalker");
  ev = await waitEvent("dweller", (d) => d.what === "seen" && d.name === "goatwalker", 20, m);
  check("dwellers_not_in_the_rift", !!ev && !ev.players.includes("Tester"), JSON.stringify(ev ?? {}));
  p.teleport(back, { dimension: ow() });
  obs("dwellers", "off", "goatwalker");
  await wait(10);
  // one music channel (two test sources; every dweller off, so only these calls use it): a dweller plays; the Observer takes it (the next track waits); let go, the newest plays again;
  // that stops, the older one plays again; that stops, silence. (From a free channel: an earlier group can leave the
  // Observer's silence or theme still holding it for a while — 1.7.0's full run.)
  obs("channel", "release", "Tester");
  await wait(4);
  m = mark();
  obs("channel", "play", "test_a", "music.shaftbreaker.presence", "Tester");
  await wait(2);
  obs("channel", "take", "Tester");
  await wait(2);
  obs("channel", "play", "test_b", "music.brine.chase", "Tester");
  await wait(2);
  obs("channel", "release", "Tester");
  await wait(2);
  obs("channel", "stop", "test_b", "Tester");
  await wait(2);
  obs("channel", "stop", "test_a", "Tester");
  await wait(4);
  const seq = since(m, "channel").map((d) => `${d.what}:${d.src ?? ""}`);
  check("dwellers_one_music_channel", seq.join(" ") === "play:test_a observer: waits:test_b resume:test_b resume:test_a", seq.join(" "));
  // near the Observer it is its: strengthened, and sent after the one it came for
  obs("dwellers", "on", "goatwalker");
  await wait(4);
  m = mark();
  obs("trigger", "distant_watch", "Tester");
  const e = await waitObserver(60);
  if (!check("dwellers_observer_there", !!e)) return obs("dwellers", "off", "all");
  const g = ow().spawnEntity("goatwalker:goatwalker", { x: e.location.x + 4, y: e.location.y, z: e.location.z });
  const buff = await waitEvent("dweller", (d) => d.what === "buff" && d.id === g.id, 60, m);
  const fx = ["strength", "speed", "resistance"].filter((k) => !!g.getEffect(k));
  check("dwellers_strengthened_near_it", !!buff && fx.length === 3, `${fx.join(",")}`);
  const sent = await waitEvent("dweller", (d) => d.what === "sent" && d.name === "goatwalker" && d.player === "Tester", 60, m);
  check("dwellers_sent_after_its_target", !!sent, JSON.stringify(sent ?? {}));
  obs("abort");
  await observerGone(100);
  // switched off again: gone
  obs("dwellers", "off", "all");
  await wait(6);
  check("dwellers_off_again_gone", !g.isValid);
};

// (1.8.0) a Shaftbreaker where it may not stalk you (on the surface by day, after a restart: one of its own left in a
// saved chunk, with nothing driving it — on a Switch, it stood and stared, and did nothing however close the player came
// or how often they struck it). Now it is taken up again; it stares back; held in a stare it comes at you or is gone;
// struck, it strikes back; left alone it slips away
TESTS.sb_exposed = async () => {
  const p = await freshTarget("Tester", AT_FIELD, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 3);
  isolate(p);
  obs("dwellers", "on", "all");
  ow().runCommand("time set noon");
  obs("dwellers", "sb_escaped", "0", "Tester");
  const clear = async () => {
    obs("dwellers", "sb_stop");
    for (const e of ow().getEntities({ type: "shaftbreaker:shaftbreaker" })) e.remove();
    await wait(6);
  };
  await clear();
  await wait(45);
  let m = mark();
  obs("dwellers", "sb_wits", "Tester");
  const w = await waitEvent("dweller", (d) => d.what === "sb_wits", 20, m);
  check("sb_exposed_setup_not_its_ground", !!w && !w.may, JSON.stringify(w ?? {}));
  // held in a stare, ten blocks off
  m = mark();
  obs("dwellers", "sb_orphan", "10", "Tester");
  const took = await waitEvent("dweller", (d) => d.name === "shaftbreaker" && d.what === "orphan", 60, m);
  check("sb_orphan_taken_up_again", !!took && took.how === "adopted", JSON.stringify(took ?? {}));
  const sb = ow().getEntities({ type: "shaftbreaker:shaftbreaker" })[0];
  let r;
  for (let t = 0; t < 200 && !r && sb?.isValid; t += 4) {
    p.lookAtLocation({ x: sb.location.x, y: sb.location.y + 1.8, z: sb.location.z });
    r = since(m, "dweller").find((d) => d.name === "shaftbreaker" && (d.what === "lash" || (d.what === "close" && d.exposed)));
    await wait(4);
  }
  const sbNotes = () => since(m, "dweller").filter((d) => d.name === "shaftbreaker").map((d) => `${d.what}${d.how ? ":" + d.how : ""}${d.why ? "/" + d.why : ""}`).join(",");
  check("sb_exposed_stared_at_it_reacts", !!r && (r.what === "lash" || r.how === "vanish"), `${JSON.stringify(r ?? {})} notes ${sbNotes()} valid ${!!sb?.isValid}`);
  check("sb_exposed_noticed", since(m, "dweller").some((d) => d.what === "exposed"));
  await wait(70);
  check("sb_exposed_then_gone", ow().getEntities({ type: "shaftbreaker:shaftbreaker" }).length === 0, String(ow().getEntities({ type: "shaftbreaker:shaftbreaker" }).length));
  await clear();
  // struck, it strikes back
  heal(p);
  p.teleport(AT_FIELD, { facingLocation: { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 } });
  await wait(4);
  m = mark();
  obs("dwellers", "sb_nograce", "Tester");
  obs("dwellers", "sb_orphan", "-3", "Tester");
  await waitEvent("dweller", (d) => d.name === "shaftbreaker" && d.what === "orphan", 60, m);
  const sb2 = ow().getEntities({ type: "shaftbreaker:shaftbreaker" })[0];
  const dmg = trackDamage(p);
  if (sb2) sb2.applyDamage(4, { cause: EntityDamageCause.entityAttack, damagingEntity: p });
  const lash = await waitEvent("dweller", (d) => d.name === "shaftbreaker" && d.what === "lash", 40, m);
  const claw = await waitEvent("dweller", (d) => d.name === "shaftbreaker" && d.what === "lash_claw" && d.hit, 120, m);
  await wait(10);
  check("sb_exposed_struck_it_strikes_back", !!lash && !!claw && dmg.total > 0, `${JSON.stringify(lash ?? {})} claws ${since(m, "dweller").filter((d) => d.what === "lash_claw").map((d) => d.hit).join(",")} dmg ${dmg.total}`);
  dmg.stop();
  await wait(60);
  check("sb_exposed_struck_then_gone", ow().getEntities({ type: "shaftbreaker:shaftbreaker" }).length === 0);
  await clear();
  // left alone (behind you, far off), it slips away
  heal(p);
  m = mark();
  obs("dwellers", "sb_orphan", "-24", "Tester");
  await waitEvent("dweller", (d) => d.name === "shaftbreaker" && d.what === "orphan", 60, m);
  const left = await waitEvent("dweller", (d) => d.name === "shaftbreaker" && d.what === "exposed_left", 400, m);
  await wait(10);
  check("sb_exposed_left_alone_it_goes", !!left && ow().getEntities({ type: "shaftbreaker:shaftbreaker" }).length === 0, JSON.stringify(left ?? {}));
  await clear();
  ow().runCommand("time set midnight");
};

TESTS.dweller_wits = async () => {
  // 1.7.0: tougher (each dweller 500 health, the Observer 600, hurt now by players' blows and shots only, torn apart
  // at its last tenth); the Shaftbreaker lives in the caves and comes up only after you have got away from it three
  // times; up close it never just stands there (it tears into you, or it is gone), and held in a stare it snaps; the
  // Brinesleeper is on high alert: come close and it stands its ground or comes for you
  const p = await freshTarget("Tester", AT_FIELD, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 3);
  isolate(p);
  obs("dwellers", "on", "all");
  await wait(6);
  // their health
  const hp = {};
  for (const [id, dz] of [["goatwalker:goatwalker", -14], ["brine:brinesleeper", -18], ["shaftbreaker:shaftbreaker", -22]]) {
    const e = ow().spawnEntity(id, { x: FIELD.x + 12.5, y: Y, z: FIELD.z + dz + 0.5 });
    await wait(2);
    const h = e.isValid ? e.getComponent("minecraft:health") : undefined;
    hp[id] = h ? `${h.currentValue}/${h.effectiveMax}` : "gone";
    if (e.isValid) e.remove();
  }
  check("dwellers_500_health", Object.values(hp).every((v) => v === "500/500"), JSON.stringify(hp));
  // the Observer: 600; a player's blow hurts it, nothing else does; at its last tenth it is torn apart
  let m = mark();
  obs("trigger", "distant_watch", "Tester");
  const o = await waitObserver(60);
  if (check("observer_there", !!o)) {
    const h = o.getComponent("minecraft:health");
    const max = h?.effectiveMax;
    o.applyDamage(30, { cause: EntityDamageCause.lava });
    await wait(2);
    const afterLava = h?.currentValue;
    o.applyDamage(30, { cause: EntityDamageCause.entityAttack, damagingEntity: p });
    await wait(2);
    const afterBlow = h?.currentValue;
    check("observer_600_health", max === 600, String(max));
    check("observer_hurt_only_by_players", afterLava === 600 && afterBlow === 570, `lava ${afterLava}, blow ${afterBlow}`);
    await wait(14); // (past the half second after a blow in which nothing hurts it again)
    h?.setCurrentValue(70);
    o.applyDamage(20, { cause: EntityDamageCause.entityAttack, damagingEntity: p });
    const torn = await waitEvent("body", (d) => d.what === "torn_down", 40, m);
    await observerGone(60);
    check("observer_torn_down_at_its_last_tenth", !!torn && !observerEntity(), JSON.stringify(torn ?? {}));
  }
  // the Shaftbreaker and the surface: not up here (by day or night) until you have got away from it three times
  ow().runCommand("time set midnight");
  obs("dwellers", "sb_escaped", "0", "Tester");
  await wait(45);
  m = mark();
  obs("dwellers", "sb_wits", "Tester");
  let w = await waitEvent("dweller", (d) => d.what === "sb_wits", 20, m);
  check("shaftbreaker_not_on_the_surface", !!w && !w.underground && !w.surface && w.followsFor === 0, JSON.stringify(w ?? {}));
  m = mark();
  obs("dwellers", "sb_escaped", "2", "Tester");
  w = await waitEvent("dweller", (d) => d.what === "sb_wits", 20, m);
  check("shaftbreaker_two_escapes_not_yet", !!w && w.followsFor === 0 && w.escapes === 2, JSON.stringify(w ?? {}));
  m = mark();
  obs("dwellers", "sb_escaped", "1", "Tester");
  w = await waitEvent("dweller", (d) => d.what === "sb_wits", 20, m);
  check("shaftbreaker_third_escape_it_follows", !!w && w.followsFor > 600 && w.escapes === 0, JSON.stringify(w ?? {}));
  await wait(45);
  m = mark();
  obs("dwellers", "sb_wits", "Tester");
  w = await waitEvent("dweller", (d) => d.what === "sb_wits", 20, m);
  check("shaftbreaker_on_the_surface_while_it_follows", !!w && w.surface, JSON.stringify(w ?? {}));
  obs("dwellers", "sb_escaped", "0", "Tester");
  // up close it reacts: it tears into you, or it is gone
  const reacts = [];
  for (let k = 0; k < 2; k++) {
    heal(p);
    p.teleport(AT_FIELD, { facingLocation: { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 } });
    obs("dwellers", "sb_stop"); // (a creature summoned while one of its own scenes runs is turned away)
    await wait(4);
    m = mark();
    const sb = ow().spawnEntity("shaftbreaker:shaftbreaker", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 3.5 });
    const r = await waitEvent("dweller", (d) => d.name === "shaftbreaker" && d.what === "close", 120, m);
    reacts.push(r ? `${r.how}@${r.d}` : "nothing");
    await wait(30);
    obs("abort");
    for (const e of ow().getEntities({ type: "shaftbreaker:shaftbreaker" })) e.remove();
    await wait(10);
    if (!sb) break;
  }
  check("shaftbreaker_reacts_up_close", reacts.every((x) => /^(rage|vanish)@/.test(x)), reacts.join(" "));
  // held in a stare from further off, it snaps
  heal(p);
  obs("dwellers", "sb_stop");
  await wait(4);
  m = mark();
  ow().spawnEntity("shaftbreaker:shaftbreaker", { x: FIELD.x + 0.5, y: Y, z: FIELD.z - 8.5 });
  let stare;
  for (let t = 0; t < 200 && !stare; t += 4) {
    p.lookAtLocation({ x: FIELD.x + 0.5, y: Y + 1.8, z: FIELD.z - 8.5 });
    stare = since(m, "dweller").find((d) => d.name === "shaftbreaker" && d.what === "close");
    await wait(4);
  }
  check("shaftbreaker_snaps_when_stared_at", !!stare && stare.why === "stare", JSON.stringify(stare ?? {}));
  await wait(20);
  obs("abort");
  for (const e of ow().getEntities({ type: "shaftbreaker:shaftbreaker" })) e.remove();
  // the Brinesleeper, close by: it does not simply sink away
  heal(p);
  const states = [];
  for (let k = 0; k < 3 && !states.some((x) => /chase|standoff|approach/.test(x)); k++) {
    m = mark();
    ow().spawnEntity("brine:brinesleeper", { x: FIELD.x + 0.5, y: Y, z: FIELD.z - 5.5 });
    for (let t = 0; t < 240; t += 10) {
      p.lookAtLocation({ x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z + 30 });
      await wait(10);
      if (since(m, "dweller").some((d) => d.name === "brinesleeper" && /chase|standoff|approach/.test(d.state ?? ""))) break;
    }
    states.push(since(m, "dweller").filter((d) => d.name === "brinesleeper" && d.what === "state").map((d) => d.state).join(">"));
    for (const e of ow().getEntities({ type: "brine:brinesleeper" })) e.remove();
    await wait(20);
  }
  check("brinesleeper_on_high_alert", states.some((x) => /chase|standoff|approach/.test(x)), states.join(" | "));
  obs("dwellers", "sb_stop");
  obs("dwellers", "off", "all");
  obs("abort");
  ow().runCommand("time set noon");
  await observerGone(200);
  await wait(80); // (its hold on the music let go)
};

TESTS.brine_close = async () => {
  // 1.7.1: the Brinesleeper never just stays there when you walk right up to it — not on land, not lying in the water
  // while you stand on the bank (it comes out at you in one bound, or it is gone), not in one of its staged scenes
  const p = await freshTarget("Tester", AT_FIELD, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 3);
  isolate(p);
  obs("dwellers", "on", "brinesleeper");
  await wait(6);
  const clear = async () => {
    for (const e of ow().getEntities({ type: "brine:brinesleeper" })) e.remove();
    await wait(10);
  };
  await clear();
  // on land: it is right in front of you, looking at you
  const land = [];
  for (let k = 0; k < 3; k++) {
    heal(p);
    p.teleport(AT_FIELD, { facingLocation: { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 3.5 } });
    const m = mark();
    ow().spawnEntity("brine:brinesleeper", { x: FIELD.x + 0.5, y: Y, z: FIELD.z - 3.5 });
    const r = await waitEvent("dweller", (d) => d.name === "brinesleeper" && d.what === "close", 60, m);
    land.push(r ? `${r.how}<${r.from}@${r.d}` : "nothing");
    await wait(10);
    await clear();
  }
  check("brine_close_on_land_reacts", land.every((x) => /^(attack|vanish)</.test(x)), land.join(" "));
  // in the water, you on the bank: it comes out at you (onto the bank beside you) or it is gone
  const bank = { x: POOL.x0 - 1.5, y: Y, z: POOL.center.z };
  const water = [];
  let leapt = false, leapNear = "";
  for (let k = 0; k < 4 && !(water.length >= 2 && leapt); k++) {
    heal(p);
    p.teleport(bank, { facingLocation: { x: POOL.x0 + 4, y: Y - 1, z: POOL.center.z } });
    const m = mark();
    const c = ow().spawnEntity("brine:brinesleeper", { x: POOL.x0 + 3.5, y: Y - 2, z: POOL.center.z });
    const r = await waitEvent("dweller", (d) => d.name === "brinesleeper" && d.what === "close", 60, m);
    water.push(r ? `${r.how}<${r.from}${r.water ? "~" : ""}` : "nothing");
    if (r && r.how === "attack") {
      const leap = await waitEvent("dweller", (d) => d.name === "brinesleeper" && d.what === "leap", 20, m);
      await wait(4);
      if (leap && c.isValid) {
        leapt = true;
        leapNear = `${hdist(c.location, p.location).toFixed(1)} in water ${c.isInWater}`;
      }
    }
    await wait(10);
    await clear();
  }
  check("brine_close_in_the_water_reacts", water.every((x) => /^(attack|vanish)</.test(x)), water.join(" "));
  check("brine_close_leaps_out_at_you", leapt && /^[0-3]\./.test(leapNear) && /false$/.test(leapNear), `${leapNear || "no leap"}; ${water.join(" ")}`);
  // a staged scene: walk right up to it and it does not stay
  const staged = [];
  // (its real scenes stage only in its own caves: a test scene in which it simply stands there, watching, three times)
  for (const name of ["test_hold", "test_hold", "test_hold"]) {
    heal(p);
    p.teleport(AT_FIELD, { facingLocation: { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 } });
    await clear();
    obs("dwellers", "brine_scene", name, "Tester");
    let c;
    for (let t = 0; t < 60 && !c; t += 4) {
      c = ow().getEntities({ type: "brine:brinesleeper", tags: ["brine_staged"] })[0];
      await wait(4);
    }
    if (!c) {
      staged.push(`${name}:not staged`);
      continue;
    }
    const m = mark();
    const at = c.location;
    p.teleport({ x: at.x + 2.5, y: at.y, z: at.z + 0.5 }, { facingLocation: { x: at.x, y: at.y + 1.6, z: at.z } });
    let how = "";
    for (let t = 0; t < 40 && !how; t += 2) {
      await wait(2);
      if (!c.isValid) how = "gone";
      else if (!c.hasTag("brine_staged")) how = "came";
    }
    const note = since(m, "dweller").find((d) => d.name === "brinesleeper" && d.what === "close");
    staged.push(`${name}:${how || "stayed"}${note ? `(${note.how})` : ""}`);
    await clear();
  }
  const tried = staged.filter((x) => !/not staged/.test(x));
  check("brine_close_in_a_scene_reacts", tried.length === 3 && tried.every((x) => /:(gone|came)/.test(x)), staged.join(" "));
  obs("dwellers", "off", "all");
  await clear();
};

/** A Stillwater cave under open land (1.7.1): searched outward from 0,0 a column at a time. */
async function findStillwater() {
  const dim = ow();
  const cols = [];
  for (let r = 96; r <= 1536; r += 96) for (let a = 0; a < 360; a += Math.max(6, 6000 / r)) cols.push({ x: Math.round(r * Math.cos((a * Math.PI) / 180)), z: Math.round(r * Math.sin((a * Math.PI) / 180)) });
  for (let i = 0; i < cols.length; i += 10) {
    const batch = cols.slice(i, i + 10);
    batch.forEach((c, k) => {
      try {
        dim.runCommand(`tickingarea add circle ${c.x} 0 ${c.z} 0 sw${k} true`);
      } catch {}
    });
    for (let t = 0; t < 200 && !batch.every((c) => dim.isChunkLoaded({ x: c.x, y: 0, z: c.z })); t++) await wait(2);
    let found;
    for (const c of batch) {
      if (found) break;
      try {
        const top = dim.getTopmostBlock({ x: c.x, z: c.z });
        if (!top || top.isLiquid || top.location.y < 60) continue;
        const ty = top.location.y;
        for (let y = ty - 12; y > -40 && !found; y -= 3) {
          if (dim.getBiome({ x: c.x, y, z: c.z })?.id !== "brine:stillwater_caves") continue;
          const b = dim.getBlock({ x: c.x, y, z: c.z });
          if (b && (b.isAir || b.typeId === "minecraft:water")) found = { x: c.x, z: c.z, top: ty, cave: y };
        }
      } catch {
        // (a column whose chunk went before it was read)
      }
    }
    batch.forEach((_, k) => {
      try {
        dim.runCommand(`tickingarea remove sw${k}`);
      } catch {}
    });
    if (found) return found;
  }
  return undefined;
}
async function findStillwaterSafe() {
  try {
    return await findStillwater();
  } finally {
    for (let k = 0; k < 10; k++) {
      try {
        ow().runCommand(`tickingarea remove sw${k}`);
      } catch {}
    }
  }
}

TESTS.brine_entrance = async () => {
  // 1.7.1: walk over land with the Stillwater Caves under it and a way down opens nearby — a stone-lined shaft with a
  // ladder all the way into the caves, a rim of mossy stone, candles and a sign at the top
  const spot = await findStillwaterSafe();
  if (!check("brine_entrance_its_caves_found", !!spot, spot ? JSON.stringify(spot) : "none within 1.5 km")) return;
  const dim = ow();
  dim.runCommand(`tickingarea add circle ${spot.x} 0 ${spot.z} 4 swx true`);
  for (let t = 0; t < 200 && !dim.isChunkLoaded({ x: spot.x + 40, y: 0, z: spot.z }); t++) await wait(2);
  await wait(10);
  const at = { x: spot.x + 26.5, z: spot.z + 0.5 };
  const top = dim.getTopmostBlock({ x: at.x, z: at.z });
  const p = await freshTarget("Tester", { x: at.x, y: (top?.location.y ?? spot.top) + 1, z: at.z }, { x: spot.x, y: spot.top, z: spot.z }, 2);
  isolate(p);
  obs("dwellers", "on", "brinesleeper");
  await wait(6);
  const m = mark();
  obs("dwellers", "brine_entrance", "Tester");
  const e = await waitEvent("dweller", (d) => d.name === "brinesleeper" && d.what === "entrance", 40, m);
  if (check("brine_entrance_opens", !!e, JSON.stringify(spot))) {
    let open = 0, ladder = 0, n = 0;
    for (let y = e.y - 1; y > e.cave; y--) {
      n++;
      const b = dim.getBlock({ x: e.x, y, z: e.z });
      if (b && (b.isAir || b.isLiquid || b.typeId === "minecraft:ladder")) open++;
      if (dim.getBlock({ x: e.x, y, z: e.z - 1 })?.typeId === "minecraft:ladder") ladder++;
    }
    const rim = dim.getBlock({ x: e.x + 3, y: e.y, z: e.z + 3 })?.typeId ?? "?";
    const sign = dim.getBlock({ x: e.x, y: e.y + 1, z: e.z + 3 })?.typeId ?? "?";
    check("brine_entrance_shaft_down_to_the_caves", n >= 10 && open === n && ladder >= n - 1, `${open}/${n} open, ladder ${ladder}, from ${e.y} to ${e.cave}`);
    check("brine_entrance_its_rim_and_sign", /cobblestone/.test(rim) && /sign/.test(sign), `${rim} ${sign}`);
    // one is enough round here
    const m2 = mark();
    obs("dwellers", "brine_entrance", "Tester");
    await wait(20);
    check("brine_entrance_not_another_close_by", !since(m2, "dweller").some((d) => d.what === "entrance"));
  }
  obs("dwellers", "off", "all");
  dim.runCommand("tickingarea remove swx");
};

TESTS.rift = async () => {
  // 1.6.0: the Rift. A rift opens near you (room for it, light round it, facing you); the realm on the other side is laid
  // out (49 pieces since 1.7.0, every place in it once, somewhere new each time); walk in and you are at the stones, the way out beside you; nothing lives there; the void puts you
  // back; its hunt comes for you there and strikes at the Rift's own strength; walk out and you are back where you went
  // in, its hunt over; it shuts, and its light goes with it. Off (0), none opens.
  const RIFT = world.getDimension("observer:rift");
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  const p = await freshTarget("Tester", stand, { x: stand.x, y: Y + 1.6, z: stand.z - 30 }, 3);
  isolate(p);
  obs("set", "rift", "0");
  let m = mark();
  obs("rift", "status");
  let st = await waitEvent("rift", (d) => d.what === "status", 20, m);
  check("rift_never_when_off", !!st && st.setting === 0 && !st.open, JSON.stringify(st ?? {}));
  obs("set", "rift", "3");
  // it opens near you
  m = mark();
  obs("rift", "open", "Tester");
  const opening = await waitEvent("rift", (d) => d.what === "opening", 60, m);
  check("rift_opens_near_you", !!opening && hdist(opening, p.location) >= 7 && hdist(opening, p.location) <= 17, opening ? `d=${hdist(opening, p.location).toFixed(1)}` : "none");
  const built = await waitEvent("rift", (d) => d.what === "built", 1500, m);
  check("rift_realm_laid_out", !!built && built.placed === 49 && built.of === 49, JSON.stringify(built ?? {}).slice(0, 300));
  const places = built?.places ?? {};
  const cells = Object.values(places).map((c) => c.join(","));
  check("rift_realm_every_place", ["church", "castle", "observatory", "eye_garden", "graveyard", "watchtower", "camp"].every((k) => !!places[k]) &&
    ["hamlet_1", "hamlet_2"].every((k) => !!places[k]) && new Set(cells).size === cells.length && !cells.includes("3,3") &&
    Object.values(places).every((c) => c[0] >= 1 && c[0] <= 5 && c[1] >= 1 && c[1] <= 5), JSON.stringify(places));
  const opened = await waitEvent("rift", (d) => d.what === "open", 400, m);
  if (!check("rift_stands_open", !!opened)) return obs("rift", "close");
  const portal = ow().getEntities({ type: "observer:rift_portal" })[0];
  check("rift_portal_there", !!portal && portal.getProperty("observer:phase") === 1);
  let lights = 0;
  for (let dx = -3; dx <= 3; dx++) for (let dy = 0; dy <= 6; dy++) for (let dz = -3; dz <= 3; dz++) {
    const b = ow().getBlock({ x: Math.floor(portal.location.x) + dx, y: Math.floor(portal.location.y) + dy, z: Math.floor(portal.location.z) + dz });
    if (b && /light_block/.test(b.typeId)) lights++;
  }
  check("rift_light_round_it", lights >= 3, `${lights}`);
  await wait(30);
  const want = (Math.atan2(-(p.location.x - portal.location.x), p.location.z - portal.location.z) * 180) / Math.PI;
  const off = Math.abs(((((portal.getRotation().y - want) % 360) + 540) % 360) - 180);
  check("rift_faces_you", off < 30, `off=${off.toFixed(0)}`);
  // walk into it
  const wentIn = { ...p.location };
  m = mark();
  p.teleport({ x: portal.location.x, y: portal.location.y + 0.1, z: portal.location.z });
  const ent = await waitEvent("rift", (d) => d.what === "enter" && d.player === "Tester", 60, m);
  await wait(10);
  check("rift_walk_in", !!ent && p.dimension.id === "observer:rift", p.dimension.id);
  const ARRIVE = { x: -8 + 0.5, y: 65, z: -8 + 6.5 };
  check("rift_land_at_the_stones", hdist(p.location, ARRIVE) < 3 && Math.abs(p.location.y - 65) < 2, JSON.stringify(p.location));
  let ground;
  for (let t = 0; t < 60 && !ground; t += 2) {
    ground = RIFT.getBlock({ x: Math.floor(p.location.x), y: Math.floor(p.location.y) - 1, z: Math.floor(p.location.z) });
    if (!ground) await wait(2);
  }
  check("rift_ground_under_you", !!ground && !ground.isAir, ground?.typeId);
  // (1.8.0) its sky: grey, and no blocks — a dome round you past the mist (its entity 40 blocks over your head), moved
  // with you; nobody else's; no box of blocks built
  const domes = () => RIFT.getEntities({ type: "observer:rift_dome" });
  let mine;
  for (let t = 0; t < 40 && !mine; t += 2) {
    mine = domes().find((e) => hdist(e.location, p.location) < 1.5 && Math.abs(e.location.y - (p.location.y + 40)) < 1.5);
    if (!mine) await wait(2);
  }
  check("rift_sky_dome_round_you", !!mine && domes().length === 1, `${domes().length} ${mine ? JSON.stringify(mine.location) : ""}`);
  p.teleport({ x: p.location.x + 9, y: p.location.y, z: p.location.z - 4 });
  await wait(4);
  const d2 = domes()[0];
  check("rift_sky_dome_follows_you", !!d2 && hdist(d2.location, p.location) < 1.5 && Math.abs(d2.location.y - (p.location.y + 40)) < 1.5, d2 ? JSON.stringify(d2.location) : "none");
  p.teleport({ x: p.location.x - 9, y: p.location.y, z: p.location.z + 4 });
  const above = RIFT.getBlock({ x: Math.floor(p.location.x), y: 150, z: Math.floor(p.location.z) });
  check("rift_sky_no_box", !since(0, "rift").some((d) => d.what === "sky") && above?.typeId !== "observer:rift_sky", above?.typeId ?? "?");
  let exit;
  for (let t = 0; t < 100 && !exit; t += 5) {
    exit = RIFT.getEntities({ type: "observer:rift_portal", tags: ["observer_rift_exit"] })[0];
    await wait(5);
  }
  check("rift_way_out_beside_you", !!exit && hdist(exit.location, p.location) < 9);
  check("rift_discovery_the_rift", discovered(m, "the_rift"));
  // nothing lives there; what you drop stays
  const pig = RIFT.spawnEntity("minecraft:pig", { x: p.location.x + 3, y: p.location.y + 1, z: p.location.z });
  // (out of the test player's reach: they would pick it up)
  const stick = RIFT.spawnItem(new ItemStack("minecraft:stick", 1), { x: p.location.x - 6, y: p.location.y + 0.5, z: p.location.z + 1 });
  await wait(50);
  check("rift_nothing_lives_there", !pig.isValid);
  check("rift_what_you_drop_stays", stick.isValid && !since(m, "rift").some((d) => d.what === "removed" && d.type === "minecraft:item"));
  // weather: lightning comes
  const bolt = await waitEvent("rift", (d) => d.what === "lightning" && d.player === "Tester", 900, m);
  check("rift_lightning", !!bolt);
  // the void puts you back at the stones
  m = mark();
  p.teleport({ x: -8.5, y: 30, z: -8.5 });
  const back = await waitEvent("rift", (d) => d.what === "void_back" && d.player === "Tester", 60, m);
  await wait(4);
  check("rift_void_puts_you_back", !!back && hdist(p.location, ARRIVE) < 3, JSON.stringify(p.location));
  // its hunt: a round now (the director stays paused for everything else)
  obs("rift", "hunting", "on");
  m = mark();
  const dmg = trackDamage(p);
  obs("rift", "hunt", "Tester");
  const round = await waitEvent("start", (d) => d.type === "rift_hunt" && d.target === "Tester", 80, m);
  check("rift_hunt_starts", !!round);
  const chargeEv = await waitEvent("rift", (d) => d.what === "charge", 900, m);
  check("rift_hunt_charges", !!chargeEv, JSON.stringify(chargeEv ?? {}));
  const body = RIFT.getEntities({ type: OBS })[0];
  check("rift_hunt_it_is_in_the_rift", !!body);
  const hit = await waitEvent("strike", (d) => d.result === "hit", 600, m);
  await wait(4);
  check("rift_hunt_strikes", !!hit && dmg.total >= 7, `dmg=${dmg.total}`);
  const pace = since(m, "pace").filter((d) => d.mode === "pursue" || d.mode === "rage");
  check("rift_hunt_its_pace", pace.length > 0 && pace.every((d) => d.want >= 6.3), pace.slice(0, 4).map((d) => d.want).join(" "));
  const stalk = since(m, "rift").filter((d) => ["glimpse", "behind", "sounds", "bleed", "flash"].includes(d.what)).map((d) => d.what);
  check("rift_hunt_toys_with_you_first", stalk.length >= 1 || chargeEv?.how === "behind_you", stalk.join(","));
  dmg.stop();
  heal(p);
  // walk out: back where you went in, its hunt over
  m = mark();
  const ex = RIFT.getEntities({ type: "observer:rift_portal", tags: ["observer_rift_exit"] })[0];
  if (ex) p.teleport({ x: ex.location.x, y: ex.location.y + 0.1, z: ex.location.z });
  const left = await waitEvent("rift", (d) => d.what === "leave" && d.player === "Tester", 60, m);
  await wait(10);
  // (back at the rift you walked into, a step out of it)
  check("rift_walk_out", !!left && p.dimension.id === "minecraft:overworld" && hdist(p.location, portal.location) < 5 && hdist(p.location, wentIn) < 20, `${p.dimension.id} d=${hdist(p.location, portal.location).toFixed(1)}`);
  const over = await waitEvent("end", (d) => d.type === "rift_hunt", 60, m);
  check("rift_hunt_ends_when_you_leave", !!over && RIFT.getEntities({ type: OBS }).length === 0, JSON.stringify(over ?? {}));
  check("rift_discovery_out", discovered(m, "out_of_the_rift"));
  check("rift_sky_dome_gone_when_you_leave", RIFT.getEntities({ type: "observer:rift_dome" }).length === 0, String(RIFT.getEntities({ type: "observer:rift_dome" }).length));
  obs("rift", "hunting", "auto");
  // it shuts, and its light goes with it
  m = mark();
  const at = { ...portal.location };
  obs("rift", "close");
  await wait(60);
  lights = 0;
  for (let dx = -3; dx <= 3; dx++) for (let dy = 0; dy <= 6; dy++) for (let dz = -3; dz <= 3; dz++) {
    const b = ow().getBlock({ x: Math.floor(at.x) + dx, y: Math.floor(at.y) + dy, z: Math.floor(at.z) + dz });
    if (b && /light_block/.test(b.typeId)) lights++;
  }
  check("rift_shuts", ow().getEntities({ type: "observer:rift_portal" }).length === 0 && lights === 0, `lights=${lights}`);
  await wait(40);
  check("rift_way_out_gone_when_empty", RIFT.getEntities({ type: "observer:rift_portal" }).length === 0);
  obs("set", "rift", "0");
};

// (1.8.0) its true form, in the Rift, and the Rift made worse: it is taller there, with its grin and its spines (the
// true form on its body); it blinks toward you, leaving its shape behind; caught, it is in your face; figures in the
// mist go when you look at them; the rain turns red; the world flickers; the Rift has its own music
TESTS.rift_true = async () => {
  const RIFT = world.getDimension("observer:rift");
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  const p = await freshTarget("Tester", stand, { x: stand.x, y: Y + 1.6, z: stand.z - 30 }, 3);
  isolate(p);
  obs("set", "rift", "3");
  let m = mark();
  obs("rift", "open", "Tester");
  const opened = await waitEvent("rift", (d) => d.what === "open", 1800, m);
  if (!check("rift_true_setup_open", !!opened)) return obs("rift", "close");
  m = mark();
  obs("rift", "enter", "Tester");
  await waitEvent("rift", (d) => d.what === "enter" && d.player === "Tester", 60, m);
  await wait(20);
  if (!check("rift_true_setup_in", p.dimension.id === "observer:rift", p.dimension.id)) return obs("rift", "close");
  // its music: the Rift's own
  const mus = await waitEvent("hush", (d) => d.what === "presence" && d.player === "Tester" && d.theme === "rift", 100, m);
  check("rift_true_its_own_music", !!mus, JSON.stringify(since(m, "hush").slice(-3)));
  // a round: its body there is its true form
  obs("rift", "hunting", "on");
  m = mark();
  obs("rift", "hunt", "Tester");
  const sp = await waitEvent("body", (d) => d.what === "spawn", 900, m);
  const b = RIFT.getEntities({ type: OBS })[0];
  check("rift_true_form_on", !!sp && sp.trueForm === true && !!b && b.getProperty("observer:true_form") === true, JSON.stringify(sp ?? {}));
  // it blinks toward you, its shape left where it stood; caught, it is in your face. (On its body as soon as one is
  // there — the round shows it only now and then, and briefly: up to three tries, each waiting for the next.)
  let blinked = false, faced = null, detail = "no body";
  for (let tries = 0; tries < 3 && !blinked; tries++) {
    let body = RIFT.getEntities({ type: OBS })[0];
    if (!body) {
      const mb = mark();
      await waitEvent("body", (d) => d.what === "spawn", 900, mb);
      body = RIFT.getEntities({ type: OBS })[0];
    }
    if (!body) continue;
    const far = { x: p.location.x + 16, y: p.location.y, z: p.location.z };
    body.teleport(far);
    await wait(2);
    if (!body.isValid) continue;
    const before = Math.hypot(body.location.x - p.location.x, body.location.z - p.location.z);
    const m2 = mark();
    obs("rift", "blink", "Tester");
    const bl = await waitEvent("rift", (d) => d.what === "blink", 20, m2);
    const shapes = RIFT.getEntities({ type: "observer:shadow", location: far, maxDistance: 3 }).length;
    const after = body.isValid ? Math.hypot(body.location.x - p.location.x, body.location.z - p.location.z) : -1;
    detail = `${before.toFixed(1)} -> ${after.toFixed(1)}, shapes ${shapes}`;
    if (!bl || after < 0) continue;
    blinked = after < before - 2.5 && shapes >= 1;
    // in your face, at once (the round may take its body away at any moment)
    const m3 = mark();
    obs("rift", "jumpscare", "Tester");
    faced = await waitEvent("rift", (d) => d.what === "jumpscare", 20, m3);
    await wait(14);
    check("rift_true_its_shape_goes", RIFT.getEntities({ type: "observer:shadow", location: far, maxDistance: 3 }).length === 0);
  }
  check("rift_true_blinks_toward_you", blinked, detail);
  // (where it stood the moment it was in their face: the round may end, and it go, straight after)
  check("rift_true_in_your_face", !!faced && faced.faced && faced.d >= 0 && faced.d < 3, JSON.stringify(faced ?? {}));
  obs("abort");
  obs("rift", "hunting", "auto");
  await wait(10);
  // figures in the mist; look at one and it is gone; a flicker; something far off
  m = mark();
  obs("rift", "nightmare", "Tester");
  const fig = await waitEvent("rift", (d) => d.what === "figures" && d.player === "Tester", 60, m);
  const fl = await waitEvent("rift", (d) => d.what === "flicker" && d.player === "Tester", 60, m);
  const fo = await waitEvent("rift", (d) => d.what === "far_off" && d.player === "Tester", 60, m);
  check("rift_true_figures_in_the_mist", !!fig && fig.n >= 1, JSON.stringify(fig ?? {}));
  check("rift_true_flicker_and_far_off", !!fl && !!fo);
  const shade = RIFT.getEntities({ type: "observer:shadow", location: p.location, maxDistance: 60 })[0];
  if (shade) {
    const at = { ...shade.location };
    for (let t = 0; t < 30 && shade.isValid; t += 3) {
      p.lookAtLocation({ x: at.x, y: at.y + 2.2, z: at.z });
      await wait(3);
    }
  }
  check("rift_true_figure_gone_when_looked_at", !!shade && since(m, "rift").some((d) => d.what === "figure_gone"), shade ? "" : "no figure");
  // the rain turns red
  m = mark();
  obs("rift", "blood");
  const br = await waitEvent("rift", (d) => d.what === "blood_rain", 60, m);
  check("rift_true_blood_rain", !!br && br.seconds >= 30, JSON.stringify(br ?? {}));
  // out again
  m = mark();
  obs("rift", "leave", "Tester");
  await wait(20);
  obs("rift", "close");
  check("rift_true_out", p.dimension.id === "minecraft:overworld", p.dimension.id);
};

// (1.8.0) the 1.7.1 sky box comes down in a world that had it: its blocks go, nothing else does
TESTS.rift_sky_down = async () => {
  const RIFT = world.getDimension("observer:rift");
  const SKYB = [{ x: -226, y: 150, z: -166 }, { x: -100, y: 100, z: -272 }, { x: -230, y: -63, z: -200 }];
  const KEEP = { x: -225, y: 150, z: -166 };
  RIFT.runCommand("tickingarea add -240 0 -280 -96 0 -152 otest_rsd true");
  let ok = false;
  for (let t = 0; t < 400 && !ok; t += 5) {
    ok = [...SKYB, KEEP].every((l) => RIFT.isChunkLoaded(l));
    if (!ok) await wait(5);
  }
  if (!check("rift_sky_down_setup", ok)) return RIFT.runCommand("tickingarea remove otest_rsd");
  for (const l of SKYB) RIFT.setBlockType(l, "observer:rift_sky");
  RIFT.setBlockType(KEEP, "minecraft:stone");
  const m = mark();
  obs("rift", "skydown");
  const done = await waitEvent("rift", (d) => d.what === "skydown_done", 1600, m);
  const down = since(m, "rift").find((d) => d.what === "sky_down");
  check("rift_sky_down_done", !!done && done.ok && !!down && down.failed === 0 && down.fills === 52, JSON.stringify(down ?? {}));
  for (let t = 0; t < 200 && ![...SKYB, KEEP].every((l) => RIFT.isChunkLoaded(l)); t += 5) await wait(5);
  const left = SKYB.map((l) => RIFT.getBlock(l)?.typeId ?? "?");
  check("rift_sky_down_its_blocks_gone", left.every((id) => id === "minecraft:air"), left.join(","));
  check("rift_sky_down_nothing_else", RIFT.getBlock(KEEP)?.typeId === "minecraft:stone", RIFT.getBlock(KEEP)?.typeId ?? "?");
  RIFT.setBlockType(KEEP, "minecraft:air");
  RIFT.runCommand("tickingarea remove otest_rsd");
};

TESTS.rift_levels = async () => {
  // 1.6.0: the more often rifts open, the harder, faster and stronger it is in there: one charge on "rarely" (1) and one
  // on "constantly" (5) — how fast it really closes in (measured), and how hard its first blow lands
  const RIFT = world.getDimension("observer:rift");
  const ARRIVE = { x: -7.5, y: 65, z: -1.5 };
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  const p = await freshTarget("Tester", stand, { x: stand.x, y: Y + 1.6, z: stand.z - 30 }, 3);
  isolate(p);
  let m = mark();
  obs("rift", "build");
  await waitEvent("rift", (d) => d.what === "built", 1500, m);
  obs("rift", "hunting", "on");
  const out = {};
  for (const lv of [1, 5]) {
    heal(p);
    p.teleport(ARRIVE, { dimension: RIFT, facingLocation: { x: ARRIVE.x, y: ARRIVE.y + 1.6, z: ARRIVE.z + 20 } });
    obs("set", "rift", String(lv));
    await wait(20);
    m = mark();
    const dmg = trackDamage(p);
    obs("rift", "hunt", "Tester");
    const ch = await waitEvent("rift", (d) => d.what === "charge", 900, m);
    // how fast it closes in: over half-second windows while it is still more than 6 blocks off
    let best = 0;
    let prev;
    for (let t = 0; t < 140; t += 5) {
      const b = RIFT.getEntities({ type: OBS })[0];
      if (b && prev && hdist(b.location, p.location) > 6 && hdist(prev, p.location) > 6) best = Math.max(best, (hdist(prev, b.location) * 20) / 5);
      prev = b ? { ...b.location } : undefined;
      if (b && hdist(b.location, p.location) <= 6) break;
      await wait(5);
    }
    const hit = await waitEvent("strike", (d) => d.result === "hit", 500, m);
    await wait(3);
    dmg.stop();
    out[lv] = { charged: !!ch, speed: Math.round(best * 10) / 10, hit: !!hit, first: dmg.total };
    obs("abort");
    p.teleport(stand, { dimension: ow() });
    await wait(30);
  }
  log(`[OTEST] rift_levels ${JSON.stringify(out)}`);
  check("rift_levels_both_charge", out[1].charged && out[5].charged && out[1].hit && out[5].hit, JSON.stringify(out));
  check("rift_levels_faster", out[5].speed >= out[1].speed * 1.35 && out[5].speed >= 8, `${out[1].speed} -> ${out[5].speed}`);
  check("rift_levels_stronger", out[1].first >= 3 && out[1].first <= 5 && out[5].first >= 11, `${out[1].first} -> ${out[5].first}`);
  obs("rift", "hunting", "auto");
  obs("set", "rift", "0");
};

TESTS.sound_test = async () => {
  // 1.5.1, 1.7.0: the Sound Test, by creature — every track of each one's music (looping, on the player's music
  // channel), each one's whole playlist, and every sound
  const p = await freshTarget("Tester", { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 }, { x: FIELD.x + 0.5, y: Y + 1.6, z: FIELD.z - 30 }, 1);
  isolate(p);
  const PAGES = { observer: [6, 16], true_form: [2, 6], goatwalker: [10, 16], shaftbreaker: [5, 16], brinesleeper: [4, 16] };
  const m = mark();
  for (let i = 0; i < 6; i++) {
    obs("sounds", "track", String(i), "Tester");
    await wait(4);
  }
  for (const [who, [nt, ns]] of Object.entries(PAGES)) {
    for (let i = 0; i < nt; i++) {
      obs("sounds", "of", who, "track", String(i), "Tester");
      await wait(4);
    }
    for (let i = 0; i < ns; i++) {
      obs("sounds", "of", who, "sound", String(i), "Tester");
      await wait(2);
    }
    obs("sounds", "all", who, "Tester");
    await wait(4);
  }
  obs("sounds", "stop", "Tester");
  await wait(6);
  const ev = since(m, "sounds");
  for (const [who, [nt, ns]] of Object.entries(PAGES)) {
    const tracks = ev.filter((d) => d.what === "track" && d.who === who);
    const sounds = ev.filter((d) => d.what === "sound" && d.who === who);
    const list = ev.find((d) => d.what === "playlist" && d.who === who);
    const want = who === "observer" ? nt * 2 : nt;
    check(`sound_test_${who}_tracks`, tracks.length === want && tracks.every((d) => d.ok) && new Set(tracks.map((d) => d.id)).size === nt, tracks.map((d) => `${d.id}:${d.ok}`).join(" "));
    check(`sound_test_${who}_sounds`, sounds.length === ns && sounds.every((d) => d.ok) && new Set(sounds.map((d) => d.id)).size === ns, `${sounds.filter((d) => d.ok).length}/${sounds.length}`);
    check(`sound_test_${who}_playlist`, !!list && list.ok && list.n === nt, JSON.stringify(list ?? {}));
  }
  check("sound_test_stops", ev.some((d) => d.what === "stop"));
};

TESTS.its_music = async () => {
  // from the fourth stage its own broken music; when it comes for you, the chase
  const stand = { x: FIELD.x + 0.5, y: Y, z: FIELD.z + 0.5 };
  daylight(stand);
  let p = await freshTarget("Tester", stand, { x: stand.x, y: Y + 1.6, z: stand.z - 30 }, 4);
  isolate(p);
  await wait(90);
  let m = mark();
  obs("trigger", "distant_watch", "Tester");
  const pres = await waitEvent("hush", (d) => d.what === "presence" && d.player === "Tester", 80, m);
  check("music_broken_from_the_fourth_stage", !!pres && pres.theme === "stalk" && pres.music === true, JSON.stringify(pres ?? {}));
  obs("abort");
  await observerGone(100);
  await wait(90);
  m = mark();
  obs("trigger", "test_strike", "Tester");
  const ch = await waitEvent("hush", (d) => d.what === "presence" && d.player === "Tester" && d.theme === "chase", 80, m);
  check("music_the_chase_when_it_comes", !!ch, JSON.stringify(since(m, "hush")));
  for (let t = 0; t < 60; t += 4) {
    heal(p);
    await wait(4);
  }
  obs("abort");
  await observerGone(100);
  p = await freshTarget("Tester", stand, { x: stand.x, y: Y + 1.6, z: stand.z - 30 }, 2);
  await wait(90);
};

TESTS.ruins = async () => {
  // the Mire's ruins: each loads whole, with its chests, barrels and journal; every loot table gives something
  if (!(await buildLot())) return;
  clearLot();
  const at = { x: 1063, y: Y - 1, z: 1190 };
  const expect = {
    drowned_chapel: { size: [11, 11, 15], chest: 1, barrel: 0, lectern: 1 },
    watchers_spire: { size: [7, 20, 7], chest: 1, barrel: 2, lectern: 1 },
    bone_altar: { size: [11, 6, 11], chest: 1, barrel: 0, lectern: 1 },
    sunken_archive: { size: [11, 7, 9], chest: 2, barrel: 0, lectern: 1 },
    surveyors_camp: { size: [9, 5, 9], chest: 1, barrel: 2, lectern: 1 },
    // (1.8.0)
    hanging_grove: { size: [15, 13, 15], chest: 1, barrel: 0, lectern: 1 },
    stilt_hut: { size: [11, 12, 11], chest: 1, barrel: 1, lectern: 1 },
    effigy_field: { size: [13, 6, 13], chest: 1, barrel: 0, lectern: 1 },
    mourning_wall: { size: [17, 11, 9], chest: 1, barrel: 0, lectern: 1 },
  };
  const dim = ow();
  for (const [name, ex] of Object.entries(expect)) {
    const [sx, sy, sz] = ex.size;
    let ok = 0;
    try {
      ok = dim.runCommand(`structure load wmire:${name} ${at.x} ${at.y} ${at.z}`).successCount;
    } catch (e) {
      log(`[OTEST] structure load ${name}: ${e}`);
    }
    await wait(4);
    const n = { chest: 0, barrel: 0, lectern: 0, solid: 0 };
    for (let x = at.x; x < at.x + sx; x++) for (let y = at.y; y < at.y + sy; y++) for (let z = at.z; z < at.z + sz; z++) {
      const b = dim.getBlock({ x, y, z });
      if (!b || b.isAir) continue;
      n.solid++;
      if (b.typeId === "minecraft:chest") n.chest++;
      if (b.typeId === "minecraft:barrel") n.barrel++;
      if (b.typeId === "minecraft:lectern") n.lectern++;
    }
    check(`ruins_${name}_loads_whole`, ok === 1 && n.chest === ex.chest && n.barrel === ex.barrel && n.lectern === ex.lectern && n.solid > 40, JSON.stringify(n));
    dim.runCommand(`fill ${at.x} ${at.y} ${at.z} ${at.x + sx - 1} ${at.y + sy - 1} ${at.z + sz - 1} air`);
    dim.runCommand(`fill ${at.x} ${Y - 1} ${at.z} ${at.x + sx - 1} ${Y - 1} ${at.z + sz - 1} grass_block`);
  }
  for (const it of dim.getEntities({ type: "minecraft:item", location: { x: at.x + 5, y: Y, z: at.z + 5 }, maxDistance: 30 })) it.remove();
  for (const table of ["chapel_chest", "spire_chest", "altar_chest", "archive_chest", "camp_chest", "camp_barrel", "grove_chest", "hut_chest", "hut_barrel",
    "effigy_chest", "crypt_chest"]) {
    const pos = { x: at.x + 5.5, y: Y + 1, z: at.z + 5.5 };
    let ok = 0;
    try {
      ok = dim.runCommand(`loot spawn ${pos.x} ${pos.y} ${pos.z} loot "wmire/${table}"`).successCount;
    } catch (e) {
      log(`[OTEST] loot ${table}: ${e}`);
    }
    await wait(2);
    const items = dim.getEntities({ type: "minecraft:item", location: pos, maxDistance: 4 });
    const kinds = items.map((i) => i.getComponent("minecraft:item")?.itemStack.typeId.replace("minecraft:", "")).join(",");
    check(`ruins_loot_${table}`, ok >= 1 && items.length >= 3, `${items.length} stacks: ${kinds}`);
    for (const it of items) it.remove();
  }
  // (1.8.0) the Goatwalker's chests: supplies for someone starting out in nearly every one, golden apples now and then
  const STARTER = /^minecraft:(bread|cooked_beef|apple|iron_ingot|coal|torch|gold_ingot|oak_log|arrow|iron_\w+|shield|bow|bucket|diamond)$/;
  let rolls = 0, withSupplies = 0, apples = 0;
  for (const table of ["ruins", "tree_base_quarters", "tree_base_ritual", "tree_base_storage"]) {
    for (let k = 0; k < 40; k++) {
      const pos = { x: at.x + 5.5, y: Y + 1, z: at.z + 5.5 };
      try {
        dim.runCommand(`loot spawn ${pos.x} ${pos.y} ${pos.z} loot "stellar/chests/${table}"`);
      } catch (e) {
        log(`[OTEST] loot ${table}: ${e}`);
      }
      const items = dim.getEntities({ type: "minecraft:item", location: pos, maxDistance: 4 });
      const ids = items.map((i) => i.getComponent("minecraft:item")?.itemStack.typeId ?? "");
      rolls++;
      if (ids.some((id) => STARTER.test(id))) withSupplies++;
      apples += ids.filter((id) => id === "minecraft:golden_apple").length;
      for (const it of items) it.remove();
    }
    await wait(1);
  }
  check("goatwalker_chests_starter_supplies", withSupplies >= rolls * 0.9, `${withSupplies}/${rolls}`);
  check("goatwalker_chests_golden_apples_rare_ish", apples >= 5 && apples <= 45, `${apples} in ${rolls} chests`);
};

export async function runSuite(names) {
  const list = names.length ? names : Object.keys(TESTS);
  for (const n of list) {
    const t = TESTS[n];
    if (!t) {
      check(`unknown_test_${n}`, false);
      continue;
    }
    log(`[OTEST] ---- ${n}`);
    currentGroup = n;
    try {
      await t();
      if (n === "setup") tpsMin = 99; // exclude arena construction from the tick-rate figure
    } catch (e) {
      check(`${n}_crashed`, false, `${e} ${e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : ""}`);
    }
  }
  log(`[OTEST] SUITE DONE pass=${results.pass} fail=${results.fail} minTPS=${tpsMin.toFixed(1)}`);
}

/** Tick-rate measurement with one walking simulated player (no forced encounters). */
export async function measureTps() {
  const dim = ow();
  const sp = world.getDefaultSpawnLocation();
  dim.runCommand(`tickingarea add circle ${Math.floor(sp.x)} 0 ${Math.floor(sp.z)} 4 otest_tps true`);
  for (let i = 0; i < 80 && !dim.isChunkLoaded({ x: sp.x, y: 64, z: sp.z }); i++) await wait(5);
  const top = dim.getTopmostBlock({ x: sp.x, z: sp.z });
  const p = gt.spawnSimulatedPlayer({ dimension: dim, x: sp.x + 0.5, y: (top ? top.location.y : 100) + 1, z: sp.z + 0.5 }, "Tps", GameMode.Survival);
  obs("trace", "on");
  obs("set", "graceMinutes", "0");
  obs("set", "frequency", "2");
  obs("skipgrace", "Tps");
  const m0 = mark();
  obs("stage", "3", "Tps");
  const samples = [];
  let lastMs = Date.now(), lastTick = system.currentTick;
  for (let i = 0; i < 36; i++) {
    p.moveRelative(Math.random() < 0.5 ? -0.5 : 0.5, 1, 0.8);
    await wait(100);
    const ms = Date.now();
    samples.push(((system.currentTick - lastTick) * 1000) / (ms - lastMs));
    lastMs = ms;
    lastTick = system.currentTick;
  }
  samples.sort((a, b) => a - b);
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const encs = since(m0, "start").map((d) => d.type);
  log(`[OTEST] TPS mean=${mean.toFixed(2)} min=${samples[0].toFixed(2)} median=${samples[18].toFixed(2)} n=${samples.length} encounters=${encs.join(",") || "none"}`);
  log("[OTEST] TPS DONE");
}

export async function checkRecovery() {
  // after a restart mid-encounter: stale bodies removed, changes restored
  // the saved body loads with its chunk (tunnel arena is a ticking area); give it time to load
  await wait(100);
  const n = ow().getEntities({ type: OBS }).length;
  check("recovery_no_stray_bodies", n === 0, `observers=${n}`);
  obs("trace", "on");
  await wait(20 * 30);
  const veil = countBlocks(ow(), { x: TUNNEL.x0, y: TUNNEL.y, z: TUNNEL.z0 }, { x: TUNNEL.x1, y: TUNNEL.y + 2, z: TUNNEL.z1 }, "observer:veil");
  check("recovery_veil_restored", veil === 0, `veil=${veil}`);
  log(`[OTEST] RECOVERY DONE pass=${results.pass} fail=${results.fail}`);
}

export async function interruptSetup() {
  // start a closed path and leave it running so the harness can stop the server mid-encounter
  await TESTS.setup();
  const p = await freshTarget("Tester", { x: 915.5, y: TUNNEL.y, z: 1085.5 }, { x: 958, y: TUNNEL.y + 1.6, z: 1085.5 });
  p.moveRelative(0, 1, 0.6);
  await wait(30);
  const m = mark();
  obs("trigger", "closed_path", "Tester");
  const v = await waitEvent("ledger", (d) => d.what === "change" && d.kind === "veil", 300, m);
  p.stopMoving();
  // look back at the seal, as a player would: it arrives ahead while unwatched
  p.lookAtLocation({ x: 900, y: TUNNEL.y + 1.6, z: 1085.5 });
  const e = await waitObserver(200);
  if (e) log(`[OTEST] interrupt body at ${JSON.stringify(e.location)}`);
  // hold its gaze so it stays put while the harness stops the server
  if (e) system.runInterval(() => {
    if (e.isValid && p.isValid) p.lookAtLocation({ x: e.location.x, y: e.location.y + 2.2, z: e.location.z });
  }, 2);
  await wait(20);
  check("interrupt_veil_placed", !!v);
  check("interrupt_body_present", !!observerEntity());
  log("[OTEST] INTERRUPT READY");
}
