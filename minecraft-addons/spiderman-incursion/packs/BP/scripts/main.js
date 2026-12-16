// Spider-Man: Incursion - unofficial fan add-on. Generated from src/*.ts by tools/build.mjs

// src/main.ts
import {
  ItemStack as ItemStack7,
  ScriptEventSource,
  system as system9,
  world as world6
} from "@minecraft/server";

// src/bosses.ts
import { EntityDamageCause as EntityDamageCause2, system as system4, world as world3 } from "@minecraft/server";

// src/data.ts
import { system, world } from "@minecraft/server";
var KEY = "spidey:data";
function defaults() {
  return {
    v: 1,
    powers: false,
    hormone: 0,
    instability: 0,
    corruption: 0,
    bonded: false,
    saga: 0,
    obj: 0,
    prog: 0,
    done: [],
    echoes: [],
    stats: { swing: 0, webs: 0, zips: 0, kills: 0, bosses: 0, dodges: 0, episodes: 0 },
    settings: { sense: true, skyAnchor: true, music: true, cling: true, unlockAll: false, hud: true },
    welcomed: false,
    episodeUntil: 0
  };
}
var cache = /* @__PURE__ */ new Map();
var dirty = /* @__PURE__ */ new Set();
function data(p) {
  let d = cache.get(p.id);
  if (d) return d;
  d = defaults();
  try {
    const raw = p.getDynamicProperty(KEY);
    if (typeof raw === "string") {
      const parsed = JSON.parse(raw);
      d = {
        ...d,
        ...parsed,
        stats: { ...d.stats, ...parsed.stats ?? {} },
        settings: { ...d.settings, ...parsed.settings ?? {} }
      };
    }
  } catch {
  }
  cache.set(p.id, d);
  return d;
}
function save(p) {
  dirty.add(p.id);
}
function flush(p) {
  const d = cache.get(p.id);
  if (!d) return;
  try {
    p.setDynamicProperty(KEY, JSON.stringify(d));
    dirty.delete(p.id);
  } catch {
  }
}
function reset(p) {
  cache.set(p.id, defaults());
  flush(p);
}
function forget(id) {
  cache.delete(id);
  dirty.delete(id);
}
system.runInterval(() => {
  if (!dirty.size) return;
  for (const p of world.getAllPlayers()) if (dirty.has(p.id)) flush(p);
}, 40);
var wcache;
function wdata() {
  if (wcache) return wcache;
  wcache = { cityBuilt: false, cityVersion: 0, arenaClearTick: -99999, kbMode: "" };
  try {
    const raw = world.getDynamicProperty("spidey:world");
    if (typeof raw === "string") wcache = { ...wcache, ...JSON.parse(raw) };
  } catch {
  }
  return wcache;
}
function wsave() {
  if (!wcache) return;
  try {
    world.setDynamicProperty("spidey:world", JSON.stringify(wcache));
  } catch {
  }
}

// src/powers.ts
import {
  EntityDamageCause,
  GameMode,
  InputButton,
  ButtonState,
  system as system3
} from "@minecraft/server";

// src/bus.ts
var subs = [];
function onProgress(fn) {
  subs.push(fn);
}
function progress(p, kind, amount = 1) {
  for (const fn of subs) {
    try {
      fn(p, kind, amount);
    } catch (e) {
      console.warn(`[spidey] progress handler failed: ${e}`);
    }
  }
}

// src/suits.ts
import { EquipmentSlot, ItemStack } from "@minecraft/server";

// src/util.ts
import { system as system2, world as world2 } from "@minecraft/server";
var V = {
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
  mul: (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s }),
  dot: (a, b) => a.x * b.x + a.y * b.y + a.z * b.z,
  len: (a) => Math.hypot(a.x, a.y, a.z),
  dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
  norm: (a) => {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  },
  lerp: (a, b, t) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t
  }),
  cross: (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x
  }),
  clampLen: (a, max) => {
    const l = Math.hypot(a.x, a.y, a.z);
    return l > max ? { x: a.x / l * max, y: a.y / l * max, z: a.z / l * max } : a;
  },
  floor: (a) => ({ x: Math.floor(a.x), y: Math.floor(a.y), z: Math.floor(a.z) }),
  zero: () => ({ x: 0, y: 0, z: 0 }),
  rotY: (a, deg) => {
    const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    return { x: a.x * c - a.z * s, y: a.y, z: a.x * s + a.z * c };
  }
};
var clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
var rand = (lo, hi) => lo + Math.random() * (hi - lo);
var randInt = (lo, hi) => Math.floor(rand(lo, hi + 1));
var pick = (a) => a[Math.floor(Math.random() * a.length)];
function yawDir(yaw) {
  const r = yaw * Math.PI / 180;
  return { x: -Math.sin(r), y: 0, z: Math.cos(r) };
}
function safe(fn, fallback) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}
function valid(e) {
  return !!e && safe(() => e.isValid, false) === true;
}
function particle(dim, id, loc) {
  try {
    dim.spawnParticle(id, loc);
  } catch {
  }
}
function sound(dim, id, loc, volume = 1, pitch = 1) {
  try {
    dim.playSound(id, loc, { volume, pitch });
  } catch {
  }
}
function psound(p, id, volume = 1, pitch = 1) {
  try {
    p.playSound(id, { volume, pitch });
  } catch {
  }
}
function line(dim, id, a, b, spacing = 0.45, max = 90) {
  const d = V.sub(b, a);
  const n = Math.min(max, Math.max(1, Math.floor(V.len(d) / spacing)));
  for (let i = 0; i <= n; i++) particle(dim, id, V.add(a, V.mul(d, i / n)));
}
var PREFIX = "\xA7c[\xA7fSpider-OS\xA7c]\xA7r ";
function tell(p, msg) {
  safe(() => p.sendMessage(PREFIX + msg));
}
function title(p, t, sub = "", stay = 60) {
  safe(() => p.onScreenDisplay.setTitle(t, { subtitle: sub, fadeInDuration: 8, stayDuration: stay, fadeOutDuration: 16 }));
}
function actionbar(p, t) {
  safe(() => p.onScreenDisplay.setActionBar(t));
}
function cmd(target, c) {
  try {
    target.runCommand(c);
    return true;
  } catch {
    return false;
  }
}
function effect(e, id, ticks, amp = 0, particles = false) {
  safe(() => e.addEffect(id, ticks, { amplifier: amp, showParticles: particles }));
}
function players() {
  return world2.getAllPlayers();
}
var PASSABLE = /grass|flower|torch|sapling|vine|carpet|button|rail|sign|banner|fern|bush|web|snow_layer|pressure_plate|lever|redstone_wire|tripwire|light_block|kelp|coral_fan|dandelion|poppy|tulip|orchid|allium|bluet|daisy|lily|rose|cornflower|mushroom|wheat|carrots|potatoes|beetroot|sugar_cane|fire|portal|structure_void|barrier|scaffolding|ladder|candle|leaves_litter|pink_petals|wildflowers|firefly_bush|chain/;
function isSolid(dim, loc) {
  const b = safe(() => dim.getBlock(loc));
  if (!b) return false;
  return safe(() => !b.isAir && !b.isLiquid && !PASSABLE.test(b.typeId), false) === true;
}
function bar(frac, len = 10, on = "\xA7a", off = "\xA78") {
  const n = Math.round(clamp(frac, 0, 1) * len);
  return on + "|".repeat(n) + off + "|".repeat(len - n) + "\xA7r";
}
function healthOf(e) {
  return safe(() => e.getComponent("minecraft:health"));
}

// src/suits.ts
var SUITS = [
  {
    id: "homemade",
    name: "Homemade Suit",
    color: "\xA7c",
    blurb: "A red hoodie, swim goggles and a lot of heart. Where every hero starts.",
    perks: ["Speed I"],
    speed: 0,
    jump: -1,
    strength: -1,
    resist: -1,
    swing: 1,
    dodge: 0.35
  },
  {
    id: "classic",
    name: "Classic Suit",
    color: "\xA74",
    blurb: "Deep red, royal blue and raised silver webbing: the timeless look of the original wall-crawler.",
    perks: ["Speed I", "Jump Boost II", "+10% swing speed"],
    speed: 0,
    jump: 1,
    strength: -1,
    resist: -1,
    swing: 1.1,
    dodge: 0.45
  },
  {
    id: "bnd",
    name: "Brand New Day Suit",
    color: "\xA79",
    blurb: "A hand-made street suit: bold black web lines, a huge chest spider and deeper blues.",
    perks: ["Speed II", "Jump Boost II", "Resistance I", "+15% swing speed", "Better dodge"],
    speed: 1,
    jump: 1,
    strength: -1,
    resist: 0,
    swing: 1.15,
    dodge: 0.6
  },
  {
    id: "black",
    name: "Black Suit",
    color: "\xA78",
    blurb: "Living alien fabric. Stronger, faster, angrier. It wants to stay.",
    perks: ["Strength II", "Speed I", "Jump Boost II", "Resistance I", "Builds symbiote corruption"],
    speed: 0,
    jump: 1,
    strength: 1,
    resist: 0,
    swing: 1.15,
    dodge: 0.5
  },
  {
    id: "multiverse",
    name: "Multiverse Suit",
    color: "\xA76",
    blurb: "Forged from incursion shards: the classic red of one universe, the gold trim of another.",
    perks: ["Speed II", "Strength I", "Resistance II", "Jump Boost III", "Regeneration on kills", "+25% swing speed"],
    speed: 1,
    jump: 2,
    strength: 0,
    resist: 1,
    swing: 1.25,
    dodge: 0.65
  }
];
var SUIT_BY_ID = Object.fromEntries(SUITS.map((s) => [s.id, s]));
var PIECES = ["mask", "chest", "legs", "boots"];
var SLOTS = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet];
function suitPieceId(suit, k) {
  return `spidey:${suit}_${PIECES[k]}`;
}
function suitOfItem(typeId) {
  if (!typeId?.startsWith("spidey:")) return void 0;
  const m = /^spidey:(homemade|classic|bnd|black|multiverse)_(mask|chest|legs|boots)$/.exec(typeId);
  return m ? m[1] : void 0;
}
function worn(p) {
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  const counts = {};
  let pieces = 0;
  let mask;
  if (eq) {
    SLOTS.forEach((slot, k) => {
      const s = suitOfItem(safe(() => eq.getEquipment(slot))?.typeId);
      if (s) {
        counts[s] = (counts[s] ?? 0) + 1;
        pieces++;
        if (k === 0) mask = s;
      }
    });
  }
  const full = Object.keys(counts).find((k) => counts[k] === 4);
  return { full, pieces, mask, counts };
}
function equipFromInventory(p, suit) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  if (!inv || !eq) return 0;
  let moved = 0;
  SLOTS.forEach((slot, k) => {
    const want = suitPieceId(suit, k);
    if (eq.getEquipment(slot)?.typeId === want) {
      moved++;
      return;
    }
    for (let i = 0; i < inv.size; i++) {
      const it = inv.getItem(i);
      if (it?.typeId !== want) continue;
      const old = eq.getEquipment(slot);
      eq.setEquipment(slot, it);
      inv.setItem(i, old);
      moved++;
      break;
    }
  });
  return moved;
}
function giveSuit(p, suit) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  for (let k = 0; k < 4; k++) {
    const left = inv?.addItem(new ItemStack(suitPieceId(suit, k), 1));
    if (left) p.dimension.spawnItem(left, p.location);
  }
}
function forceWear(p, suit) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  if (!eq) return;
  SLOTS.forEach((slot, k) => {
    const old = eq.getEquipment(slot);
    if (old && suitOfItem(old.typeId) === suit) return;
    eq.setEquipment(slot, new ItemStack(suitPieceId(suit, k), 1));
    if (old) {
      const left = inv?.addItem(old);
      if (left) p.dimension.spawnItem(left, p.location);
    }
  });
}
function stripSuit(p, suit, keep) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  if (!eq) return 0;
  let n = 0;
  for (const slot of SLOTS) {
    const it = eq.getEquipment(slot);
    if (!it || suitOfItem(it.typeId) !== suit) continue;
    eq.setEquipment(slot, void 0);
    n++;
    if (keep) {
      const left = inv?.addItem(it);
      if (left) p.dimension.spawnItem(left, p.location);
    }
  }
  return n;
}
function ownedSuits(p) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const w = worn(p);
  const have = { ...w.counts };
  if (inv) {
    for (let i = 0; i < inv.size; i++) {
      const s = suitOfItem(inv.getItem(i)?.typeId);
      if (s) have[s] = (have[s] ?? 0) + 1;
    }
  }
  return SUITS.map((s) => s.id).filter((id) => (have[id] ?? 0) > 0);
}

// src/powers.ts
var WEB_TOOLS = ["spidey:web_shooter", "spidey:organic_webs"];
var states = /* @__PURE__ */ new Map();
function state(p) {
  let s = states.get(p.id);
  if (!s) {
    s = { crawl: false, lastUse: -10, senseCooldown: 0, lastAlert: -100, fallSpeed: 0, airborne: 0, lastVel: V.zero() };
    states.set(p.id, s);
  }
  return s;
}
function dropState(id) {
  states.delete(id);
}
function isSwinging(p) {
  return !!state(p).swing;
}
function markAlert(p) {
  state(p).lastAlert = system3.currentTick;
}
function setVelocity(p, v) {
  try {
    if (wdata().kbMode === "add") {
      const cur = p.getVelocity();
      p.applyKnockback({ x: v.x - cur.x, z: v.z - cur.z }, v.y - cur.y);
    } else {
      p.applyKnockback({ x: v.x, z: v.z }, v.y);
    }
  } catch {
  }
}
function hand(p) {
  const yaw = p.getRotation().y;
  const r = yaw * Math.PI / 180;
  const right = { x: -Math.cos(r), y: 0, z: -Math.sin(r) };
  return V.add(V.add(p.location, { x: 0, y: 1.35, z: 0 }), V.mul(right, 0.38));
}
function webParticle(p) {
  const w = worn(p);
  return w.full === "black" || data(p).bonded ? "spidey:web_dot_dark" : "spidey:web_dot";
}
function canUseWebs(p, d) {
  if (d.powers) return true;
  actionbar(p, "\xA7cYour arms can't take the strain! \xA77Get your powers first (Spider-Phone > Sagas).");
  return false;
}
function spendWeb(p, organic, d) {
  d.stats.webs++;
  progress(p, "web");
  if (organic) {
    progress(p, "organic_web");
    d.instability = clamp(d.instability + 0.4, 0, 100);
    return;
  }
  if (safe(() => p.getGameMode()) === GameMode.Creative) return;
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const slot = p.selectedSlotIndex;
  const it = inv?.getItem(slot);
  if (!inv || it?.typeId !== "spidey:web_shooter") return;
  const dur = it.getComponent("minecraft:durability");
  if (!dur) return;
  if (dur.damage + 1 >= dur.maxDurability) {
    inv.setItem(slot, void 0);
    psound(p, "random.break");
    actionbar(p, "\xA7cYour web shooters are out of fluid! \xA77Craft new ones or repair with Web Fluid.");
    return;
  }
  dur.damage = dur.damage + 1;
  inv.setItem(slot, it);
}
function useWebTool(p, item) {
  const s = state(p);
  const now = system3.currentTick;
  if (now - s.lastUse < 3) return;
  s.lastUse = now;
  const d = data(p);
  if (!canUseWebs(p, d)) return;
  const organic = item.typeId === "spidey:organic_webs";
  if (s.swing) {
    release(p, true);
    return;
  }
  if (p.isSneaking) {
    zip(p, organic, d);
    return;
  }
  const hits = safe(() => p.getEntitiesFromViewDirection({ maxDistance: 26 }), []) ?? [];
  const target = hits.map((h) => h.entity).find((e) => valid(e) && isShootable(e));
  if (target) {
    webShot(p, target, organic, d);
    return;
  }
  attach(p, organic, d);
}
function isShootable(e) {
  if (e.typeId === "minecraft:item" || e.typeId === "minecraft:xp_orb") return false;
  if (safe(() => e.matches({ families: ["inanimate"] }), false)) return false;
  if (e.typeId === "minecraft:player") return false;
  return !!safe(() => e.getComponent("minecraft:health"));
}
function webShot(p, target, organic, d) {
  const from = hand(p);
  const aim = V.norm(V.sub(V.add(target.location, { x: 0, y: 0.9, z: 0 }), from));
  const ball = safe(() => p.dimension.spawnEntity("spidey:web_ball", V.add(from, V.mul(aim, 0.8))));
  if (!ball) return;
  const proj = safe(() => ball.getComponent("minecraft:projectile"));
  if (proj) {
    proj.owner = p;
    proj.shoot(V.mul(aim, 2.4), { uncertainty: 0 });
  }
  sound(p.dimension, "spidey.thwip", from, 0.9, rand(1.1, 1.3));
  safe(() => p.playAnimation("animation.spidey.player.thwip", { blendOutTime: 0.15 }));
  spendWeb(p, organic, d);
  save(p);
}
function onWebBallHit(ball, hit, at) {
  const dim = ball.dimension;
  particle(dim, "spidey:web_splat", at);
  if (!hit || !valid(hit)) return;
  const boss = safe(() => hit.matches({ families: ["spidey_boss"] }), false);
  effect(hit, "slowness", boss ? 50 : 120, boss ? 1 : 4, true);
  effect(hit, "weakness", boss ? 40 : 120, 0, false);
  if (!boss && hit.typeId !== "minecraft:player") {
    const feet = V.floor(hit.location);
    const b = safe(() => dim.getBlock(feet));
    if (b && b.isAir) {
      safe(() => b.setType("minecraft:web"));
      system3.runTimeout(() => {
        const bb = safe(() => dim.getBlock(feet));
        if (bb?.typeId === "minecraft:web") safe(() => bb.setType("minecraft:air"));
      }, 70);
    }
  }
}
function findAnchor(p, d) {
  const head = p.getHeadLocation();
  const dir = p.getViewDirection();
  const up = { x: 0, y: 1, z: 0 };
  const tries = [
    dir,
    V.norm(V.add(dir, V.mul(up, 0.45))),
    V.rotY(V.norm(V.add(dir, V.mul(up, 0.55))), 28),
    V.rotY(V.norm(V.add(dir, V.mul(up, 0.55))), -28),
    V.norm(V.add(dir, V.mul(up, 1.1)))
  ];
  for (const t of tries) {
    const hit = safe(() => p.dimension.getBlockFromRay(head, t, {
      maxDistance: 52,
      includeLiquidBlocks: false,
      includePassableBlocks: false
    }));
    if (!hit) continue;
    const pos = V.add(hit.block.location, hit.faceLocation);
    if (pos.y < head.y + 2.5) continue;
    if (V.dist(pos, head) < 5) continue;
    return { pos, sky: false };
  }
  if (!d.settings.skyAnchor) return void 0;
  const f = yawDir(p.getRotation().y);
  return { pos: V.add(head, { x: f.x * 15, y: 21, z: f.z * 15 }), sky: true };
}
function attach(p, organic, d) {
  const a = findAnchor(p, d);
  if (!a) {
    actionbar(p, "\xA77Nothing to swing from... look at a building.");
    return;
  }
  const s = state(p);
  const from = V.add(p.location, { x: 0, y: 1, z: 0 });
  const cur = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  const vel = { ...cur };
  if (p.isOnGround) vel.y = Math.max(vel.y, 0.55);
  s.swing = {
    anchor: a.pos,
    len: Math.max(4, V.dist(from, a.pos) * 0.9),
    vel,
    last: from,
    ticks: 0,
    sky: a.sky,
    organic,
    traveled: 0,
    prevMeasured: V.zero(),
    calib: { set: 0, add: 0, n: 0 }
  };
  s.zip = void 0;
  s.crawl = false;
  line(p.dimension, webParticle(p), hand(p), a.pos, 0.5, 100);
  if (!a.sky) particle(p.dimension, "spidey:web_splat", a.pos);
  sound(p.dimension, "spidey.thwip", p.location, 1, rand(0.9, 1.1));
  sound(p.dimension, "spidey.swing", p.location, 0.6, rand(0.9, 1.1));
  safe(() => p.playAnimation("animation.spidey.player.swing", {
    blendOutTime: 0.2,
    stopExpression: "q.is_on_ground || q.is_in_water"
  }));
  spendWeb(p, organic, d);
  save(p);
}
function release(p, fling) {
  const s = state(p);
  const sw = s.swing;
  if (!sw) return;
  s.swing = void 0;
  if (fling && sw.ticks > 4) {
    const v = sw.vel;
    const h = V.norm({ x: v.x, y: 0, z: v.z });
    setVelocity(p, { x: v.x + h.x * 0.25, y: Math.max(v.y, 0) + 0.42, z: v.z + h.z * 0.25 });
    sound(p.dimension, "spidey.swing", p.location, 0.5, 1.3);
  }
  safe(() => p.playAnimation("animation.spidey.player.dive", {
    blendOutTime: 0.25,
    stopExpression: "q.is_on_ground || q.is_in_water"
  }));
  const d = data(p);
  const meters = Math.round(sw.traveled);
  if (meters > 0) {
    d.stats.swing += meters;
    progress(p, "swing", meters);
    save(p);
  }
}
function zip(p, organic, d) {
  const head = p.getHeadLocation();
  const hit = safe(() => p.dimension.getBlockFromRay(head, p.getViewDirection(), {
    maxDistance: 44,
    includeLiquidBlocks: false,
    includePassableBlocks: false
  }));
  if (!hit) {
    actionbar(p, "\xA77Web-zip needs a surface to stick to.");
    return;
  }
  const s = state(p);
  const target = V.add(hit.block.location, hit.faceLocation);
  s.zip = { target, ticks: 0, organic };
  s.swing = void 0;
  line(p.dimension, webParticle(p), hand(p), target, 0.5, 100);
  particle(p.dimension, "spidey:web_splat", target);
  sound(p.dimension, "spidey.zip", p.location, 1, rand(0.95, 1.1));
  safe(() => p.playAnimation("animation.spidey.player.zip", { blendOutTime: 0.2, stopExpression: "q.is_on_ground" }));
  d.stats.zips++;
  progress(p, "zip");
  spendWeb(p, organic, d);
  save(p);
}
var GRAVITY = 0.072;
var MAX_SPEED = 1.45;
function tickSwing(p, s, d) {
  const sw = s.swing;
  sw.ticks++;
  const pos = V.add(p.location, { x: 0, y: 1, z: 0 });
  const measured = V.sub(pos, sw.last);
  sw.last = pos;
  if (sw.ticks > 2) {
    const err = V.len(V.sub(measured, sw.vel));
    if (err > 0.35) sw.vel = V.lerp(sw.vel, measured, 0.6);
  }
  sw.traveled += Math.hypot(measured.x, measured.z);
  calibrate(sw, measured);
  const suit = SUIT_BY_ID[worn(p).full ?? ""];
  const boost = (suit?.swing ?? 1) * (d.hormone >= 3 ? 1.05 : 1);
  let v = { ...sw.vel };
  v.y -= GRAVITY;
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const yaw = p.getRotation().y;
  const f = yawDir(yaw);
  const left = { x: f.z, y: 0, z: -f.x };
  const steer = V.add(V.mul(f, mv.y), V.mul(left, mv.x));
  v = V.add(v, V.mul(steer, 0.03 * boost));
  const jump = safe(() => p.inputInfo.getButtonState(InputButton.Jump)) === ButtonState.Pressed;
  if (jump) sw.len = Math.max(3.5, sw.len - 0.28);
  let next = V.add(pos, v);
  const off = V.sub(next, sw.anchor);
  const dist = V.len(off);
  if (dist > sw.len) {
    next = V.add(sw.anchor, V.mul(off, sw.len / dist));
    v = V.sub(next, pos);
    if (pos.y < sw.anchor.y) v = V.mul(v, 1 + 0.012 * boost);
  }
  v = V.clampLen(V.mul(v, 0.995), MAX_SPEED * boost);
  sw.vel = v;
  sw.lastCmd = v;
  setVelocity(p, v);
  if (sw.ticks % 2 === 0) line(p.dimension, webParticle(p), hand(p), sw.anchor, 0.55, 80);
  const tooFar = V.dist(pos, sw.anchor) > 64;
  const landed = p.isOnGround && sw.ticks > 6;
  if (tooFar || landed || p.isInWater || sw.ticks > 260 || sw.ticks > 4 && p.isSneaking) {
    release(p, !landed && !p.isSneaking);
    return;
  }
  if (pos.y > sw.anchor.y - 0.5 && sw.ticks > 10) release(p, true);
}
function calibrate(sw, measured) {
  const w = wdata();
  if (w.kbMode || !sw.lastCmd || sw.ticks < 4) {
    sw.prevMeasured = measured;
    return;
  }
  if (V.len(measured) > MAX_SPEED * 1.8) {
    w.kbMode = "add";
    wsave();
    console.warn("[spidey] knockback model calibrated: add (runaway)");
    return;
  }
  sw.calib.set += V.len(V.sub(measured, sw.lastCmd));
  sw.calib.add += V.len(V.sub(measured, V.add(sw.prevMeasured, sw.lastCmd)));
  sw.calib.n++;
  sw.prevMeasured = measured;
  if (sw.calib.n < 8) return;
  const { set, add } = sw.calib;
  if (add < set * 0.4) w.kbMode = "add";
  else if (set < add * 0.6) w.kbMode = "set";
  else {
    sw.calib = { set: 0, add: 0, n: 0 };
    return;
  }
  wsave();
  console.warn(`[spidey] knockback model calibrated: ${w.kbMode} (set err ${set.toFixed(2)}, add err ${add.toFixed(2)})`);
}
function tickZip(p, s) {
  const z = s.zip;
  z.ticks++;
  const pos = V.add(p.location, { x: 0, y: 0.9, z: 0 });
  const to = V.sub(z.target, pos);
  const dist = V.len(to);
  if (z.ticks % 2 === 0) line(p.dimension, webParticle(p), hand(p), z.target, 0.55, 80);
  if (dist < 1.8 || z.ticks > 40 || p.isInWater) {
    s.zip = void 0;
    setVelocity(p, { x: 0, y: 0.5, z: 0 });
    effect(p, "slow_falling", 30, 0);
    return;
  }
  const v = V.mul(V.norm(to), Math.min(1.5, 0.6 + z.ticks * 0.12));
  setVelocity(p, v);
}
var DIRS = [{ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }];
function wallDir(p, prefer) {
  const loc = p.location;
  let best;
  let bestDot = -2;
  for (const d of DIRS) {
    let touch = false;
    for (const h of [0.4, 1.4]) {
      if (isSolid(p.dimension, V.floor({ x: loc.x + d.x * 0.56, y: loc.y + h, z: loc.z + d.z * 0.56 }))) {
        touch = true;
        break;
      }
    }
    if (!touch) continue;
    const dot = V.dot(d, prefer);
    if (dot > bestDot) {
      bestDot = dot;
      best = d;
    }
  }
  return best;
}
function tickCrawl(p, s, d) {
  if (p.isSneaking || p.isFlying || p.isSwimming || p.isGliding || p.isInWater || safe(() => p.isClimbing)) {
    if (s.crawl) stopCrawl(p, s);
    return;
  }
  const yaw = p.getRotation().y;
  const f = yawDir(yaw);
  const wall = wallDir(p, f);
  if (!wall) {
    if (s.crawl) {
      stopCrawl(p, s);
      setVelocity(p, { x: f.x * 0.3, y: 0.42, z: f.z * 0.3 });
    }
    return;
  }
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const facing = V.dot(f, wall) > 0.45;
  if (!s.crawl) {
    const start = facing && mv.y > 0.5 || !p.isOnGround && d.settings.cling && s.airborne > 3;
    if (!start) return;
    s.crawl = true;
    safe(() => p.playAnimation("animation.spidey.player.crawl", { blendOutTime: 0.2, stopExpression: "q.is_on_ground" }));
  }
  const climb = 0.24 + (d.hormone >= 3 ? 0.08 : 0);
  const jump = safe(() => p.inputInfo.getButtonState(InputButton.Jump)) === ButtonState.Pressed;
  let vy = 0;
  if (facing && mv.y > 0.3) vy = climb;
  else if (!facing && mv.y > 0.3) vy = climb * 0.8;
  else if (mv.y < -0.3) vy = -0.22;
  if (jump && facing) {
    stopCrawl(p, s);
    setVelocity(p, { x: -wall.x * 0.6, y: 0.6, z: -wall.z * 0.6 });
    return;
  }
  const left = { x: f.z, y: 0, z: -f.x };
  const lat = V.mul(left, mv.x * 0.16);
  setVelocity(p, { x: wall.x * 0.05 + lat.x, y: vy, z: wall.z * 0.05 + lat.z });
  if (vy <= 0) effect(p, "slow_falling", 4, 0);
}
function stopCrawl(p, s) {
  s.crawl = false;
  safe(() => p.playAnimation("animation.spidey.player.reset", { blendOutTime: 0.2 }));
}
var THREAT_PROJECTILES = /* @__PURE__ */ new Set([
  "minecraft:arrow",
  "minecraft:small_fireball",
  "minecraft:fireball",
  "minecraft:thrown_trident",
  "minecraft:wither_skull",
  "minecraft:wither_skull_dangerous",
  "minecraft:shulker_bullet",
  "minecraft:llama_spit",
  "minecraft:breeze_wind_charge_projectile",
  "spidey:bullet",
  "minecraft:splash_potion"
]);
function tickSense(p, s, d) {
  if (!d.settings.sense || s.senseCooldown > system3.currentTick) return;
  const radius = d.hormone >= 2 ? 14 : 10;
  const near = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: radius }), []) ?? [];
  let threat;
  for (const e of near) {
    if (e.id === p.id) continue;
    if (THREAT_PROJECTILES.has(e.typeId)) {
      const v = safe(() => e.getVelocity(), V.zero()) ?? V.zero();
      const to2 = V.norm(V.sub(p.location, e.location));
      if (V.len(v) > 0.2 && V.dot(V.norm(v), to2) > 0.7) {
        threat = e;
        break;
      }
      continue;
    }
    if (safe(() => e.matches({ families: ["monster"] }), false) && V.dist(e.location, p.location) < radius * 0.6) {
      threat = threat ?? e;
    }
  }
  if (!threat) return;
  s.senseCooldown = system3.currentTick + (THREAT_PROJECTILES.has(threat.typeId) ? 40 : 100);
  const head = p.getHeadLocation();
  particle(p.dimension, "spidey:sense", V.add(head, { x: 0, y: 0.25, z: 0 }));
  psound(p, "spidey.sense", 0.7, rand(0.95, 1.1));
  const to = V.sub(threat.location, p.location);
  const ang = (Math.atan2(-to.x, to.z) * 180 / Math.PI - p.getRotation().y + 540) % 360 - 180;
  const arrow = Math.abs(ang) < 35 ? "\u25B2 ahead" : Math.abs(ang) > 145 ? "\u25BC behind" : ang > 0 ? "\u25B6 right" : "\u25C0 left";
  actionbar(p, `\xA7e\xA7l\u26A0 SPIDER-SENSE \xA7r\xA76${arrow}`);
  s.lastAlert = system3.currentTick;
}
function onPlayerHurt(p, cause, amount, attacker) {
  const d = data(p);
  if (!d.powers) return;
  const hp = safe(() => p.getComponent("minecraft:health"));
  if (!hp || hp.currentValue <= 0) return;
  if (cause === "fall") {
    safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount)));
    return;
  }
  if (cause === "projectile") {
    const suit = SUIT_BY_ID[worn(p).full ?? ""];
    const chance = (suit?.dodge ?? 0.3) + (d.hormone >= 3 ? 0.1 : 0);
    if (Math.random() < chance) {
      safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount)));
      const side = V.rotY(yawDir(p.getRotation().y), Math.random() < 0.5 ? 90 : -90);
      setVelocity(p, { x: side.x * 0.7, y: 0.25, z: side.z * 0.7 });
      actionbar(p, "\xA7b\xA7lDODGED! \xA7r\xA77Spider-sense saved you.");
      s_alert(p);
      d.stats.dodges++;
      save(p);
    }
  }
  void attacker;
}
function s_alert(p) {
  state(p).lastAlert = system3.currentTick;
}
function tickLanding(p, s) {
  const v = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  if (!p.isOnGround) {
    s.airborne++;
    s.fallSpeed = Math.min(s.fallSpeed, v.y);
    if (v.y < -0.75 && !s.swing && !s.zip) {
      const below = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
        maxDistance: 4,
        includePassableBlocks: false
      }));
      if (below) effect(p, "slow_falling", 6, 0);
    }
  } else {
    if (s.airborne > 12 && s.fallSpeed < -0.9) {
      particle(p.dimension, "spidey:shockwave", p.location);
      sound(p.dimension, "spidey.rumble", p.location, 0.35, 1.6);
      for (const e of safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 3.5, families: ["monster"] }), []) ?? []) {
        safe(() => e.applyDamage(4, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
      }
    }
    s.airborne = 0;
    s.fallSpeed = 0;
  }
  s.lastVel = v;
}
function tickPowers(p) {
  const d = data(p);
  const s = state(p);
  if (s.swing) tickSwing(p, s, d);
  else if (s.zip) tickZip(p, s);
  if (!d.powers) return;
  if (!s.swing && !s.zip) tickCrawl(p, s, d);
  tickLanding(p, s);
  if (system3.currentTick % 4 === 0) tickSense(p, s, d);
}

// src/bosses.ts
var brains = /* @__PURE__ */ new Map();
function brain(e) {
  let b = brains.get(e.id);
  if (!b) {
    const t = system4.currentTick;
    b = {
      next: { leap: t + 80, gun: t + 60, blink: t + 200, pull: t + 100, roar: t + 40, spawn: t + 60, pulse: t + 80 },
      lastHurt: 0,
      phase: 0,
      animUntil: 0,
      leaping: 0,
      quipAt: t + 300
    };
    brains.set(e.id, b);
  }
  return b;
}
function forgetBrain(id) {
  brains.delete(id);
}
function nearestPlayer(e, r) {
  const ps = safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: r, excludeGameModes: ["Spectator", "Creative"] }), []) ?? [];
  let best;
  let bd = 1e9;
  for (const p of ps) {
    const d = V.dist(p.location, e.location);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}
function anim(e, b, n, ticks) {
  safe(() => e.setProperty("spidey:anim", n));
  b.animUntil = system4.currentTick + ticks;
}
function stunned(e) {
  const until = safe(() => e.getDynamicProperty("spidey:stun"));
  return !!until && until > system4.currentTick;
}
function heal(e, amount) {
  const hp = healthOf(e);
  if (hp && hp.currentValue > 0 && hp.currentValue < hp.effectiveMax) {
    safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount)));
  }
}
function hpFrac(e) {
  const hp = healthOf(e);
  return hp ? hp.currentValue / hp.effectiveMax : 1;
}
function leap(e, b, target, power = 1) {
  const to = V.sub(target, e.location);
  const h = Math.hypot(to.x, to.z) || 1;
  const sp = Math.min(1.6, h / 9) * power;
  safe(() => e.applyImpulse({ x: to.x / h * sp, y: 0.75 * power, z: to.z / h * sp }));
  anim(e, b, 1, 30);
  b.leaping = system4.currentTick;
}
function slam(e, b, dmg, r) {
  anim(e, b, 5, 10);
  particle(e.dimension, "spidey:shockwave", e.location);
  sound(e.dimension, "spidey.rumble", e.location, 1, 1.2);
  for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: r }), []) ?? []) {
    safe(() => p.applyDamage(dmg, { cause: EntityDamageCause2.entityAttack, damagingEntity: e }));
    const away = V.norm(V.sub(p.location, e.location));
    setVelocity(p, { x: away.x * 0.9, y: 0.5, z: away.z * 0.9 });
  }
}
var DEADPOOL_QUIPS = [
  "Is this thing on? Hello, person holding the phone!",
  "Fun fact: I wrote half of this boss fight myself.",
  "Swinging around like that? Show-off. I have a teleporter belt, which is cheating, which is better.",
  "Hey Logan, should we tell the kid this is a multiverse thing? ...No? Cool.",
  "You know these blocks are cubes, right? Everything is cubes. My face is cubes. Don't look at my face.",
  "Pew pew! Sorry, the sound effects guy quit.",
  "Somebody check if I'm still rated for all ages.",
  "If you web my mouth shut I'll just narrate in my head. LOUDER."
];
var WOLVERINE_QUIPS = [
  "Hold still, bub.",
  "Stop bouncin' around!",
  "I've been doin' this longer than you've been alive.",
  "Webs? Seriously?",
  "Heal factor, kid. You can't outlast me."
];
function quip(e, b, lines, who) {
  if (system4.currentTick < b.quipAt) return;
  b.quipAt = system4.currentTick + 400 + Math.floor(rand(0, 300));
  const msg = `${who}\xA7f "${pick(lines)}"`;
  for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
    safe(() => p.sendMessage(msg));
  }
  if (e.typeId === "spidey:deadpool") anim(e, b, 7, 30);
}
function tickWolverine(e) {
  const b = brain(e);
  const t = system4.currentTick;
  const target = nearestPlayer(e, 40);
  if (b.animUntil && t > b.animUntil) {
    safe(() => e.setProperty("spidey:anim", 0));
    b.animUntil = 0;
  }
  if (t - b.lastHurt > 60 && t % 10 === 0) {
    heal(e, 2);
    if (hpFrac(e) < 1) particle(e.dimension, "spidey:glow", V.add(e.location, { x: 0, y: 1, z: 0 }));
  }
  if (b.phase === 0 && hpFrac(e) < 0.4) {
    b.phase = 1;
    anim(e, b, 2, 40);
    sound(e.dimension, "spidey.roar", e.location, 2, 1.25);
    effect(e, "speed", 99999, 1, false);
    effect(e, "strength", 99999, 1, false);
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
      safe(() => p.onScreenDisplay.setTitle("", { subtitle: "\xA76Wolverine goes \xA7lBERSERK", fadeInDuration: 5, stayDuration: 40, fadeOutDuration: 10 }));
    }
  }
  if (!target) return;
  quip(e, b, WOLVERINE_QUIPS, "\xA7eWolverine:");
  const dist = V.dist(target.location, e.location);
  if (b.leaping) {
    if (t - b.leaping > 6 && safe(() => e.isOnGround)) {
      b.leaping = 0;
      slam(e, b, b.phase ? 8 : 6, 3.5);
      sound(e.dimension, "spidey.slash", e.location, 1.5, 0.9);
    }
    return;
  }
  if (t > b.next.leap && dist > 4 && dist < 18) {
    b.next.leap = t + (b.phase ? 70 : 110) + Math.floor(rand(0, 40));
    sound(e.dimension, "spidey.snikt", e.location, 2, rand(0.9, 1.1));
    leap(e, b, target.location);
  }
}
function tickDeadpool(e) {
  const b = brain(e);
  const t = system4.currentTick;
  const target = nearestPlayer(e, 40);
  if (b.animUntil && t > b.animUntil) {
    safe(() => e.setProperty("spidey:anim", 0));
    b.animUntil = 0;
  }
  if (t - b.lastHurt > 80 && t % 20 === 0) heal(e, 2);
  if (!target) return;
  quip(e, b, DEADPOOL_QUIPS, "\xA7cDeadpool:");
  const dist = V.dist(target.location, e.location);
  if (t > b.next.gun && dist > 4.5 && dist < 30) {
    b.next.gun = t + 70 + Math.floor(rand(0, 40));
    anim(e, b, 3, 24);
    for (let i = 0; i < 3; i++) {
      system4.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        const from = V.add(e.location, { x: 0, y: 1.5, z: 0 });
        const aim = V.norm(V.sub(V.add(target.location, { x: rand(-0.3, 0.3), y: 1, z: rand(-0.3, 0.3) }), from));
        const bullet = safe(() => e.dimension.spawnEntity("spidey:bullet", V.add(from, V.mul(aim, 0.9))));
        const proj = bullet && safe(() => bullet.getComponent("minecraft:projectile"));
        if (proj) {
          proj.owner = e;
          proj.shoot(V.mul(aim, 2.6), { uncertainty: 1.5 });
        }
        sound(e.dimension, "spidey.gunshot", from, 1.5, rand(0.9, 1.15));
      }, 6 + i * 5);
    }
  }
  if (t > b.next.blink && dist < 24) {
    b.next.blink = t + 180 + Math.floor(rand(0, 80));
    const behind = V.sub(target.location, V.mul(V.norm({ ...target.getViewDirection(), y: 0 }), 2.2));
    particle(e.dimension, "spidey:glitch", e.location);
    sound(e.dimension, "spidey.teleport", e.location, 1.5, 1.3);
    if (safe(() => e.tryTeleport(behind, { checkForBlocks: true, keepVelocity: false }))) {
      particle(e.dimension, "spidey:glitch", behind);
      sound(e.dimension, "spidey.slash", behind, 1.2, 1.1);
    }
  }
}
function tickVenom(e) {
  const b = brain(e);
  const t = system4.currentTick;
  if (b.animUntil && t > b.animUntil && !stunned(e)) {
    safe(() => e.setProperty("spidey:anim", 0));
    b.animUntil = 0;
  }
  if (stunned(e)) {
    if (t % 6 === 0) particle(e.dimension, "spidey:goo", V.add(e.location, { x: 0, y: 2, z: 0 }));
    b.animUntil = t + 2;
    return;
  }
  const target = nearestPlayer(e, 40);
  if (!target) return;
  const dist = V.dist(target.location, e.location);
  if (t % 30 === 0) particle(e.dimension, "spidey:goo", V.add(e.location, { x: 0, y: 1.5, z: 0 }));
  if (b.phase === 0 && hpFrac(e) < 0.5) {
    b.phase = 1;
    anim(e, b, 2, 40);
    sound(e.dimension, "spidey.roar", e.location, 2.5, 0.8);
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 14 }), []) ?? []) {
      effect(p, "slowness", 60, 1, true);
      effect(p, "darkness", 60, 0);
    }
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
      safe(() => p.sendMessage('\xA78Venom:\xA7f "WE ARE NOT FINISHED WITH YOU."'));
    }
  }
  if (b.leaping) {
    if (t - b.leaping > 6 && safe(() => e.isOnGround)) {
      b.leaping = 0;
      slam(e, b, 7, 4);
    }
    return;
  }
  if (t > b.next.pull && dist > 5 && dist < 18) {
    b.next.pull = t + 120 + Math.floor(rand(0, 60));
    anim(e, b, 3, 16);
    sound(e.dimension, "spidey.symbiote", e.location, 2, 0.8);
    for (let i = 0; i < 6; i++) {
      system4.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        line(
          e.dimension,
          "spidey:web_dot_dark",
          V.add(e.location, { x: 0, y: 2, z: 0 }),
          V.add(target.location, { x: 0, y: 1, z: 0 }),
          0.4,
          60
        );
        if (i === 5) {
          const to = V.norm(V.sub(e.location, target.location));
          setVelocity(target, { x: to.x * 1.3, y: 0.45, z: to.z * 1.3 });
        }
      }, i * 2);
    }
    return;
  }
  if (t > b.next.leap && dist > 6 && dist < 20) {
    b.next.leap = t + 140 + Math.floor(rand(0, 60));
    sound(e.dimension, "spidey.roar", e.location, 1.5, 1.1);
    leap(e, b, target.location, 1.1);
  }
}
function tickCore(e) {
  const b = brain(e);
  const t = system4.currentTick;
  const shield = safe(() => e.getProperty("spidey:shield"));
  if (t % 8 === 0) particle(e.dimension, "spidey:rift_spark", V.add(e.location, { x: 0, y: 1.5, z: 0 }));
  if (t % 80 === 0) sound(e.dimension, "spidey.core_hum", e.location, 1.5, shield ? 1 : 0.7);
  if (t % 20 === 0) {
    const home = safe(() => e.getDynamicProperty("spidey:home"));
    if (!home) safe(() => e.setDynamicProperty("spidey:home", e.location));
    else if (V.dist(home, e.location) > 0.5) safe(() => e.teleport(home));
  }
  if (shield) {
    if (t > b.next.spawn) {
      b.next.spawn = t + 240;
      const thugs = safe(() => e.dimension.getEntities({ type: "spidey:thug", location: e.location, maxDistance: 40 }), []) ?? [];
      const anyone = safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 36 }), []) ?? [];
      if (anyone.length && thugs.length < 3) {
        for (let i = 0; i < 2; i++) {
          const ang = Math.random() * Math.PI * 2;
          const at = { x: e.location.x + Math.cos(ang) * 8, y: e.location.y - 23, z: e.location.z + Math.sin(ang) * 8 };
          const th = safe(() => e.dimension.spawnEntity("spidey:thug", at));
          if (th) particle(e.dimension, "spidey:glitch", at);
        }
      }
    }
    return;
  }
  if (t > b.next.pulse) {
    b.next.pulse = t + 50;
    particle(e.dimension, "spidey:shockwave", V.add(e.location, { x: 0, y: 1, z: 0 }));
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 5 }), []) ?? []) {
      safe(() => p.applyDamage(3, { cause: EntityDamageCause2.magic }));
      const away = V.norm(V.sub(p.location, e.location));
      setVelocity(p, { x: away.x * 1.1, y: 0.4, z: away.z * 1.1 });
    }
  }
}
function tickThug(e) {
  if (system4.currentTick % 40 === 0 && Math.random() < 0.3) particle(e.dimension, "spidey:glitch", e.location);
}
function tickSymbiote(e) {
  if (system4.currentTick % 20 === 0) particle(e.dimension, "spidey:goo", V.add(e.location, { x: 0, y: 0.4, z: 0 }));
}
var TICKERS = {
  "spidey:wolverine": tickWolverine,
  "spidey:deadpool": tickDeadpool,
  "spidey:venom": tickVenom,
  "spidey:incursion_core": tickCore,
  "spidey:thug": tickThug,
  "spidey:symbiote": tickSymbiote
};
var DIMS = ["overworld", "nether", "the_end"];
function tickBosses() {
  for (const id of DIMS) {
    const dim = world3.getDimension(id);
    for (const type of Object.keys(TICKERS)) {
      const list = safe(() => dim.getEntities({ type }), []) ?? [];
      for (const e of list) {
        try {
          TICKERS[type](e);
        } catch (err) {
          console.warn(`[spidey] ${type} brain error: ${err}`);
        }
      }
    }
  }
}
function onBossHurt(e, attacker) {
  const b = brain(e);
  b.lastHurt = system4.currentTick;
  if (e.typeId === "spidey:deadpool" && attacker?.typeId === "minecraft:player" && Math.random() < 0.08) {
    b.quipAt = 0;
  }
  if (e.typeId === "spidey:venom" && stunned(e)) {
    const hp = healthOf(e);
    if (hp && hp.currentValue > 3) safe(() => hp.setCurrentValue(hp.currentValue - 3));
  }
}
function onBossDeath(type, at, dim) {
  if (type === "spidey:venom") {
    particle(dim, "spidey:goo", at);
    sound(dim, "spidey.symbiote", at, 2, 0.6);
    for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 64 }), []) ?? []) {
      tell(p, "\xA7fThe symbiote shrieks and dissolves into the ground. \xA77(For now.)");
      const d = data(p);
      d.stats.bosses++;
    }
  }
  if (type === "spidey:wolverine" || type === "spidey:deadpool") {
    particle(dim, "spidey:glitch", at);
    for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 80 }), []) ?? []) data(p).stats.bosses++;
  }
}

// src/incursion.ts
import {
  BlockVolume,
  EasingType,
  InputPermissionCategory,
  ItemStack as ItemStack3,
  system as system5,
  world as world4
} from "@minecraft/server";

// src/citygen.ts
var SIZE = 160;
var ROADS = [32, 72, 112];
var ROAD_W = 8;
function cityInfo() {
  return {
    size: SIZE,
    arrival: { x: 6.5, y: 1, z: 75.5 },
    arrivalYaw: -90,
    exitRift: { x: 3.5, y: 1, z: 79.5 },
    arena: { x: 96, y: 1, z: 96 },
    arenaRadius: 15,
    core: { x: 96.5, y: 25, z: 96.5 },
    deadpool: { x: 90.5, y: 1, z: 96.5 },
    wolverine: { x: 102.5, y: 1, z: 96.5 },
    bell: { x: 8, y: 31, z: 96 },
    planet: { x: 80, y: 105, z: 152 },
    echoes: [
      { id: 0, pos: { x: 16.5, y: 2, z: 92.5 }, title: "The Church" },
      { id: 1, pos: { x: 115.5, y: 16, z: 58.5 }, title: "The Train" },
      { id: 2, pos: { x: 140.5, y: 2, z: 144.5 }, title: "The House in Queens" }
    ],
    avenueX: 76
  };
}
function hash(x, y, s) {
  let n = x * 374761393 + y * 668265263 + s * 1442695041 | 0;
  n = Math.imul(n ^ n >>> 13, 1274126177);
  n = n ^ n >>> 16;
  return (n >>> 0) / 4294967295;
}
function vnoise(x, z, scale, s) {
  const fx = x / scale, fz = z / scale;
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const tx = fx - x0, tz = fz - z0;
  const sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
  const a = hash(x0, z0, s), b = hash(x0 + 1, z0, s), c = hash(x0, z0 + 1, s), d = hash(x0 + 1, z0 + 1, s);
  return (a * (1 - sx) + b * sx) * (1 - sz) + (c * (1 - sx) + d * sx) * sz;
}
var Rng = class {
  constructor(s) {
    this.s = s;
  }
  next() {
    this.s = this.s * 16807 % 2147483647;
    return (this.s - 1) / 2147483646;
  }
  int(a, b) {
    return a + Math.floor(this.next() * (b - a + 1));
  }
  pick(arr) {
    return arr[Math.floor(this.next() * arr.length)];
  }
  chance(p) {
    return this.next() < p;
  }
};
var B = {
  air: "minecraft:air",
  stone: "minecraft:stone",
  deep: "minecraft:cobbled_deepslate",
  deepslate: "minecraft:deepslate",
  tuff: "minecraft:tuff",
  black: "minecraft:blackstone",
  dirt: "minecraft:dirt",
  asphalt: "minecraft:gray_concrete",
  asphaltCrack: "minecraft:cobbled_deepslate",
  lane: "minecraft:yellow_concrete",
  cross: "minecraft:white_concrete",
  sidewalk: "minecraft:smooth_stone",
  curb: "minecraft:stone_bricks",
  brick: "minecraft:brick_block",
  stoneBrick: "minecraft:stone_bricks",
  cracked: "minecraft:cracked_stone_bricks",
  mossy: "minecraft:mossy_stone_bricks",
  chiseled: "minecraft:chiseled_stone_bricks",
  concrete: "minecraft:light_gray_concrete",
  white: "minecraft:white_concrete",
  gray: "minecraft:gray_concrete",
  andesite: "minecraft:polished_andesite",
  sandstone: "minecraft:cut_sandstone",
  glass: "minecraft:light_blue_stained_glass",
  darkGlass: "minecraft:gray_stained_glass",
  blackGlass: "minecraft:black_stained_glass",
  litWindow: "minecraft:shroomlight",
  seaLantern: "minecraft:sea_lantern",
  iron: "minecraft:iron_block",
  bars: "minecraft:iron_bars",
  girder: "minecraft:yellow_concrete",
  rubble: "minecraft:cobblestone",
  gravel: "minecraft:gravel",
  coal: "minecraft:coal_block",
  magma: "minecraft:magma",
  netherrack: "minecraft:netherrack",
  fire: "minecraft:fire",
  obsidian: "minecraft:obsidian",
  crying: "minecraft:crying_obsidian",
  rift: "minecraft:magenta_stained_glass",
  redGlass: "minecraft:red_stained_glass",
  blueGlass: "minecraft:blue_stained_glass",
  yellowGlass: "minecraft:yellow_stained_glass",
  bell: "minecraft:bell",
  light: "minecraft:light_block_15",
  red: "minecraft:red_concrete",
  blue: "minecraft:blue_concrete",
  yellow: "minecraft:yellow_concrete",
  terracotta: "minecraft:white_terracotta",
  roof: "minecraft:deepslate_tiles",
  grass: "minecraft:grass_block",
  deadLog: "minecraft:stripped_dark_oak_log",
  deckSlab: "minecraft:polished_deepslate",
  pillar: "minecraft:polished_blackstone_bricks",
  lantern: "minecraft:lantern"
};
function isRoad(v) {
  return ROADS.some((r) => v >= r && v < r + ROAD_W);
}
function lotBounds(i) {
  const starts = [0, ROADS[0] + ROAD_W, ROADS[1] + ROAD_W, ROADS[2] + ROAD_W];
  const ends = [ROADS[0] - 1, ROADS[1] - 1, ROADS[2] - 1, SIZE - 1];
  return [starts[i], ends[i]];
}
function platformDepth(x, z) {
  const edge = Math.min(x, z, SIZE - 1 - x, SIZE - 1 - z);
  const rag = vnoise(x, z, 9, 7) * 7 + vnoise(x, z, 3, 8) * 2.5;
  if (edge + 1 < rag * 0.9) return 0;
  const d = 3 + Math.floor(Math.min(edge, 60) / 3.2 + vnoise(x, z, 6, 9) * 6);
  return Math.min(d, 26);
}
function* generateCity(sink) {
  const rng = new Rng(96283);
  const info = cityInfo();
  const solid = (x, z) => platformDepth(x, z) > 0;
  for (let x = 0; x < SIZE; x++) {
    for (let z = 0; z < SIZE; z++) {
      const d = platformDepth(x, z);
      if (!d) continue;
      const mat = hash(x, z, 3) > 0.7 ? B.deep : hash(x, z, 4) > 0.75 ? B.tuff : B.stone;
      sink.fill(x, -d, z, x, -2, z, mat);
      if (d > 10) sink.set(x, -d, z, B.black);
      sink.set(x, -1, z, B.dirt);
      let top = B.sidewalk;
      const rx = isRoad(x), rz = isRoad(z);
      if (rx || rz) {
        top = B.asphalt;
        const lx = ROADS.find((r) => x >= r && x < r + ROAD_W);
        const lz = ROADS.find((r) => z >= r && z < r + ROAD_W);
        if (rx && !rz && lx !== void 0 && x - lx === 3 && z % 6 < 3) top = B.lane;
        if (rz && !rx && lz !== void 0 && z - lz === 3 && x % 6 < 3) top = B.lane;
        if (rx && !rz && ROADS.some((r) => z === r - 2 || z === r + ROAD_W + 1) && x % 2 === 0) top = B.cross;
        if (rz && !rx && ROADS.some((r) => x === r - 2 || x === r + ROAD_W + 1) && z % 2 === 0) top = B.cross;
        if (hash(x, z, 11) > 0.93) top = B.asphaltCrack;
      } else if (ROADS.some((r) => x === r - 1 || x === r + ROAD_W || z === r - 1 || z === r + ROAD_W)) {
        top = B.curb;
      }
      sink.set(x, 0, z, top);
    }
    if (x % 8 === 7) yield 0.12 * (x / SIZE);
  }
  const special = {
    "0,2": (x0, z0, x1, z1) => church(sink, x0, z0, x1, z1, info),
    "2,2": (x0, z0, x1, z1) => arena(sink, rng, x0, z0, x1, z1),
    "3,3": (x0, z0, x1, z1) => queens(sink, rng, x0, z0, x1, z1),
    "1,3": (x0, z0, x1, z1) => park(sink, rng, x0, z0, x1, z1)
  };
  let done = 0;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const [x0, x1] = lotBounds(i);
      const [z0, z1] = lotBounds(j);
      const key = `${i},${j}`;
      if (special[key]) special[key](x0 + 1, z0 + 1, x1 - 1, z1 - 1);
      else downtownLot(sink, rng, x0 + 1, z0 + 1, x1 - 1, z1 - 1, i, j);
      done++;
      yield 0.12 + 0.55 * (done / 16);
    }
  }
  elevatedTrain(sink, rng);
  yield 0.72;
  for (let k = 0; k < 34; k++) {
    const onX = rng.chance(0.5);
    const road = rng.pick(ROADS);
    const along = rng.int(4, SIZE - 8);
    const x = onX ? road + rng.int(1, 4) : along;
    const z = onX ? along : road + rng.int(1, 4);
    if (!solid(x, z) || !solid(x + 3, z + 3)) continue;
    car(sink, rng, x, z, onX);
  }
  for (let k = 0; k < 40; k++) {
    const x = rng.int(4, SIZE - 5), z = rng.int(4, SIZE - 5);
    if (!solid(x, z) || Math.hypot(x - info.arrival.x, z - info.arrival.z) < 8) continue;
    rubblePile(sink, rng, x, z, rng.int(2, 4));
  }
  yield 0.8;
  const cracks = [[[20, 40], [60, 52], [70, 30]], [[150, 20], [125, 60], [140, 100]], [[60, 150], [80, 125], [50, 110]]];
  for (const pts of cracks) voidCrack(sink, rng, pts);
  yield 0.86;
  for (let k = 0; k < 14; k++) {
    const ang = rng.next() * Math.PI * 2;
    const r = 48 + rng.next() * 22;
    const cx = Math.round(80 + Math.cos(ang) * r), cz = Math.round(80 + Math.sin(ang) * r);
    const cy = rng.int(88, 104);
    floatingRock(sink, rng, cx, cy, cz, rng.int(3, 6));
  }
  yield 0.92;
  sink.fill(0, 0, 72, 12, 0, 80, B.stoneBrick);
  sink.fill(0, -3, 72, 12, -1, 80, B.stone);
  sink.fill(0, 1, 72, 12, 1, 72, B.bars);
  sink.fill(0, 1, 80, 12, 1, 80, B.bars);
  sink.fill(0, 1, 73, 0, 4, 73, B.stoneBrick);
  sink.fill(0, 1, 79, 0, 4, 79, B.stoneBrick);
  sink.set(0, 5, 73, B.lantern);
  sink.set(0, 5, 79, B.lantern);
  sink.fill(1, 1, 73, 12, 6, 79, B.air);
  sink.fill(1, 1, 72, 12, 1, 72, B.bars);
  sink.fill(1, 1, 80, 12, 1, 80, B.bars);
  for (let x = 2; x < SIZE; x += 7) {
    for (let z = 2; z < SIZE; z += 7) {
      if (!solid(x, z)) continue;
      if (isRoad(x) || isRoad(z)) sink.set(x, 3, z, B.light);
    }
  }
  yield 1;
}
function windowColumn(x, z, y, seed) {
  const h = hash(x * 3 + z, y, seed);
  if (h > 0.93) return B.litWindow;
  if (h > 0.82) return B.blackGlass;
  if (h > 0.7) return B.air;
  return seed % 2 ? B.glass : B.darkGlass;
}
function tower(sink, rng, x0, z0, x1, z1, height, style) {
  const wall = [B.concrete, B.white, B.andesite, B.sandstone, B.gray, B.brick][style % 6];
  const trim = [B.gray, B.andesite, B.stoneBrick, B.sandstone, B.concrete, B.stoneBrick][style % 6];
  const seed = 100 + style * 7 + x0;
  const cut = (x, z) => {
    const slope = (x - x0) / Math.max(1, x1 - x0) * 0.35 + (z - z0) / Math.max(1, z1 - z0) * 0.2;
    return Math.floor(height * (1 - slope * (hash(x0, z0, 5) > 0.4 ? 1 : 0)) - vnoise(x, z, 3, seed) * 6);
  };
  for (let y = 1; y <= height; y += 4) sink.fill(x0, y, z0, x1, y, z1, trim);
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      if (!edge) continue;
      const top = cut(x, z);
      if (top < 2) continue;
      const corner = (x === x0 || x === x1) && (z === z0 || z === z1);
      const pillar = corner || (x - x0) % 4 === 0 && (z === z0 || z === z1) || (z - z0) % 4 === 0 && (x === x0 || x === x1);
      if (pillar) {
        sink.fill(x, 1, z, x, top, z, wall);
        continue;
      }
      sink.fill(x, 1, z, x, top, z, wall);
      for (let y = 2; y < top; y += 4) {
        const w = windowColumn(x, z, y, seed);
        sink.fill(x, y, z, x, Math.min(y + 1, top), z, w);
      }
    }
  }
  for (let x = x0 + 1; x < x1; x++) {
    for (let z = z0 + 1; z < z1; z++) {
      const top = cut(x, z);
      if (top < height) sink.fill(x, Math.max(1, top), z, x, height, z, B.air);
    }
  }
  const holes = rng.int(1, 3);
  for (let k = 0; k < holes; k++) {
    const hx = rng.pick([x0, x1, rng.int(x0, x1)]), hz = rng.pick([z0, z1, rng.int(z0, z1)]);
    const hy = rng.int(6, Math.max(7, height - 4));
    blast(sink, hx, hy, hz, rng.int(2, 4));
  }
  if (rng.chance(0.55)) {
    const fy = Math.floor(rng.int(3, Math.max(4, height - 6)) / 4) * 4 + 1;
    const fx = rng.int(x0 + 1, x1 - 1), fz = rng.int(z0 + 1, z1 - 1);
    sink.set(fx, fy, fz, B.netherrack);
    sink.set(fx, fy + 1, fz, B.fire);
    sink.set(fx + 1, fy, fz, B.magma);
  }
}
function brownstones(sink, rng, x0, z0, x1, z1) {
  for (let x = x0; x + 6 <= x1; x += 7) {
    const h = rng.int(10, 17);
    const mat = rng.pick([B.brick, B.brick, B.terracotta, "minecraft:granite", B.stoneBrick]);
    const depth = Math.min(z1 - z0, 14);
    tower(sink, rng, x, z0, x + 6, z0 + depth, h, mat === B.brick ? 5 : 2);
    sink.fill(x + 2, 1, z0 - 1, x + 4, 1, z0 - 1, B.stoneBrick);
  }
}
function downtownLot(sink, rng, x0, z0, x1, z1, i, j) {
  const centrality = 1 - (Math.abs(i - 1.5) + Math.abs(j - 1.5)) / 3;
  const kind = hash(i, j, 21);
  if (kind < 0.25) {
    brownstones(sink, rng, x0, z0, x1, z1);
    return;
  }
  const split = rng.chance(0.6);
  const parts = split ? [[x0, z0, Math.floor((x0 + x1) / 2) - 1, z1], [Math.floor((x0 + x1) / 2) + 1, z0, x1, z1]] : [[x0, z0, x1, z1]];
  for (const [a, b, c, d] of parts) {
    const inset = rng.int(1, 3);
    const h = Math.floor(22 + centrality * 40 + rng.next() * 18);
    tower(sink, rng, a + inset, b + inset, c - inset, d - inset, h, rng.int(0, 5));
  }
}
function church(sink, x0, z0, x1, z1, info) {
  const nx0 = x0 + 4, nx1 = x0 + 24, nz0 = z0 + 6, nz1 = z1 - 6;
  sink.fill(nx0, 1, nz0, nx1, 12, nz1, B.stoneBrick);
  sink.fill(nx0 + 1, 1, nz0 + 1, nx1 - 1, 11, nz1 - 1, B.air);
  for (let x = nx0 + 3; x < nx1 - 1; x += 4) {
    sink.fill(x, 4, nz0, x + 1, 9, nz0, x % 8 < 4 ? B.redGlass : B.blueGlass);
    sink.fill(x, 4, nz1, x + 1, 9, nz1, x % 8 < 4 ? B.yellowGlass : B.redGlass);
  }
  for (let k = 0; k < 6; k++) sink.fill(nx0, 13 + k, nz0 + k, nx1, 13 + k, nz1 - k, B.roof);
  sink.fill(nx1, 1, Math.floor((nz0 + nz1) / 2) - 1, nx1, 5, Math.floor((nz0 + nz1) / 2) + 1, B.air);
  const bx = info.bell.x, bz = info.bell.z;
  sink.fill(bx - 3, 1, bz - 3, bx + 3, 34, bz + 3, B.stoneBrick);
  sink.fill(bx - 2, 1, bz - 2, bx + 2, 34, bz + 2, B.air);
  sink.fill(bx - 3, 27, bz - 3, bx + 3, 30, bz + 3, B.air);
  for (const [cx, cz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) sink.fill(bx + cx, 27, bz + cz, bx + cx, 30, bz + cz, B.chiseled);
  sink.fill(bx - 3, 26, bz - 3, bx + 3, 26, bz + 3, B.stoneBrick);
  sink.set(bx, info.bell.y - 1, bz, B.stoneBrick);
  sink.set(bx, info.bell.y, bz, B.bell);
  for (let k = 0; k < 5; k++) sink.fill(bx - 3 + k, 35 + k, bz - 3 + k, bx + 3 - k, 35 + k, bz + 3 - k, B.roof);
  for (let y = 4; y < 26; y += 4) sink.fill(bx - 2, y, bz - 2 + y / 4 % 2 * 3, bx + 2, y, bz - 1 + y / 4 % 2 * 3, B.stoneBrick);
  const e = info.echoes[0].pos;
  sink.fill(Math.floor(e.x) - 1, 1, Math.floor(e.z) - 1, Math.floor(e.x) + 1, 1, Math.floor(e.z) + 1, B.chiseled);
  blast(sink, nx0 + 14, 12, nz0, 4);
  blast(sink, nx1, 16, nz1 - 3, 3);
  sink.set(nx0 + 6, 1, nz0 + 4, B.mossy);
}
function arena(sink, rng, x0, z0, x1, z1) {
  sink.fill(x0, 0, z0, x1, 0, z1, B.gravel);
  sink.fill(x0 + 2, 0, z0 + 2, x1 - 2, 0, z1 - 2, B.gray);
  const cx = Math.floor((x0 + x1) / 2), cz = Math.floor((z0 + z1) / 2);
  for (let x = x0 + 1; x <= x1 - 1; x += 6) {
    for (let z = z0 + 1; z <= z1 - 1; z += 6) {
      const rim = x <= x0 + 1 || x >= x1 - 6 || z <= z0 + 1 || z >= z1 - 6;
      if (!rim) continue;
      const h = 18 + (hash(x, z, 4) * 22 | 0);
      sink.fill(x, 1, z, x, h, z, B.girder);
      for (let y = 6; y <= h; y += 6) {
        if (x + 6 <= x1 - 1) sink.fill(x, y, z, x + 6, y, z, B.girder);
        if (z + 6 <= z1 - 1) sink.fill(x, y, z, x, y, z + 6, B.girder);
      }
    }
  }
  for (const y of [6, 12, 18]) {
    sink.fill(x0 + 1, y, z0 + 1, x0 + 5, y, z1 - 1, B.iron);
    sink.fill(x1 - 5, y, z0 + 1, x1 - 1, y, z1 - 1, B.iron);
  }
  sink.fill(x0 + 1, 30, cz, x1 - 1, 30, cz, B.girder);
  sink.fill(cx, 27, cz, cx, 29, cz, B.bars);
  sink.fill(cx - 2, 1, cz - 2, cx + 2, 1, cz + 2, B.obsidian);
  sink.fill(cx - 1, 2, cz - 1, cx + 1, 2, cz + 1, B.crying);
  for (const [lx, lz] of [[x0 + 3, z0 + 3], [x1 - 3, z0 + 3], [x0 + 3, z1 - 3], [x1 - 3, z1 - 3]]) {
    sink.fill(lx, 1, lz, lx, 8, lz, B.bars);
    sink.set(lx, 9, lz, B.seaLantern);
  }
  for (let k = 0; k < 6; k++) rubblePile(sink, rng, rng.int(x0 + 4, x1 - 4), rng.int(z0 + 4, z1 - 4), 2);
}
function queens(sink, rng, x0, z0, x1, z1) {
  sink.fill(x0, 0, z0, x1, 0, z1, B.grass);
  const homes = [[x0 + 2, z0 + 3], [x0 + 20, z0 + 3], [x0 + 2, z0 + 21], [x0 + 15, z0 + 21]];
  homes.forEach(([hx, hz], k) => {
    const w = 10, d = 9;
    const wall = k === 3 ? "minecraft:birch_planks" : rng.pick([B.terracotta, "minecraft:light_gray_terracotta", B.white]);
    sink.fill(hx, 1, hz, hx + w, 7, hz + d, wall);
    sink.fill(hx + 1, 1, hz + 1, hx + w - 1, 6, hz + d - 1, B.air);
    sink.fill(hx, 4, hz + 1, hx, 7, hz + d - 1, wall);
    for (let x = hx + 2; x < hx + w - 1; x += 3) {
      sink.fill(x, 2, hz + d, x, 3, hz + d, "minecraft:glass");
      sink.fill(x, 5, hz + d, x, 6, hz + d, "minecraft:glass");
    }
    for (let r = 0; r < 4; r++) sink.fill(hx - 1, 8 + r, hz - 1 + r, hx + w + 1, 8 + r, hz + d + 1 - r, B.roof);
    sink.fill(hx + 2, 1, hz + d + 1, hx + w - 2, 1, hz + d + 3, "minecraft:spruce_planks");
    sink.fill(hx + 2, 2, hz + d + 3, hx + 2, 4, hz + d + 3, "minecraft:spruce_fence");
    sink.fill(hx + w - 2, 2, hz + d + 3, hx + w - 2, 4, hz + d + 3, "minecraft:spruce_fence");
    sink.fill(hx + 2, 5, hz + d + 1, hx + w - 2, 5, hz + d + 3, B.roof);
    sink.fill(hx + 4, 1, hz + d, hx + 5, 3, hz + d, B.air);
  });
  blast(sink, x0 + 25, 8, z0 + 6, 4);
  sink.fill(x0 + 30, 1, z0 + 30, x0 + 30, 6, z0 + 30, B.deadLog);
}
function park(sink, rng, x0, z0, x1, z1) {
  sink.fill(x0, 0, z0, x1, 0, z1, B.grass);
  for (let k = 0; k < 9; k++) {
    const x = rng.int(x0 + 2, x1 - 2), z = rng.int(z0 + 2, z1 - 2);
    const h = rng.int(4, 8);
    sink.fill(x, 1, z, x, h, z, B.deadLog);
    sink.set(x + 1, h - 1, z, B.deadLog);
    sink.set(x, h - 2, z + 1, B.deadLog);
  }
  blast(sink, Math.floor((x0 + x1) / 2), 0, Math.floor((z0 + z1) / 2), 5);
  sink.fill(Math.floor((x0 + x1) / 2) - 1, -2, Math.floor((z0 + z1) / 2) - 1, Math.floor((x0 + x1) / 2) + 1, -2, Math.floor((z0 + z1) / 2) + 1, B.magma);
}
function elevatedTrain(sink, rng) {
  const x0 = ROADS[2], x1 = ROADS[2] + ROAD_W - 1;
  const deck = 14;
  for (let z = 2; z < SIZE - 2; z++) {
    if (platformDepth(x0 + 3, z) === 0) continue;
    if (z > 62 && z < 74) continue;
    sink.fill(x0 + 1, deck, z, x1 - 1, deck, z, B.deckSlab);
    sink.set(x0 + 2, deck + 1, z, "minecraft:rail");
    sink.set(x1 - 2, deck + 1, z, "minecraft:rail");
    if (z % 10 === 0) {
      sink.fill(x0 + 1, 1, z, x0 + 1, deck - 1, z, B.pillar);
      sink.fill(x1 - 1, 1, z, x1 - 1, deck - 1, z, B.pillar);
      sink.fill(x0 + 1, deck - 1, z, x1 - 1, deck - 1, z, B.pillar);
    }
  }
  const cz = 52;
  sink.fill(x0 + 1, deck + 1, cz, x1 - 1, deck + 5, cz + 10, B.concrete);
  sink.fill(x0 + 2, deck + 2, cz + 1, x1 - 2, deck + 4, cz + 9, B.air);
  sink.fill(x0 + 1, deck + 3, cz + 1, x0 + 1, deck + 4, cz + 9, B.glass);
  sink.fill(x1 - 1, deck + 3, cz + 1, x1 - 1, deck + 4, cz + 9, B.glass);
  sink.fill(x0 + 1, deck + 2, cz, x1 - 1, deck + 2, cz + 10, B.red);
  sink.fill(x0 + 2, deck - 6, 64, x1 - 2, deck - 1, 70, B.concrete);
  sink.fill(x0 + 3, deck - 5, 65, x1 - 3, deck - 2, 69, B.air);
  sink.fill(x0 + 2, deck - 4, 64, x1 - 2, deck - 3, 64, B.glass);
}
function car(sink, rng, x, z, alongZ) {
  const col = rng.pick([B.yellow, B.yellow, B.red, B.blue, B.white, "minecraft:black_concrete"]);
  const [w, l] = [2, 4];
  const x1 = alongZ ? x + w - 1 : x + l - 1;
  const z1 = alongZ ? z + l - 1 : z + w - 1;
  const burnt = rng.chance(0.3);
  sink.fill(x, 1, z, x1, 1, z1, burnt ? B.coal : col);
  if (alongZ) sink.fill(x, 2, z + 1, x1, 2, z1 - 1, burnt ? B.coal : B.blackGlass);
  else sink.fill(x + 1, 2, z, x1 - 1, 2, z1, burnt ? B.coal : B.blackGlass);
  if (burnt && rng.chance(0.5)) {
    sink.set(x, 2, z, B.netherrack);
    sink.set(x, 3, z, B.fire);
  }
}
function rubblePile(sink, rng, x, z, r) {
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const h = Math.floor(r - Math.hypot(dx, dz) + hash(x + dx, z + dz, 2) * 1.5);
      if (h <= 0) continue;
      const m = hash(x + dx, z + dz, 6) > 0.5 ? B.rubble : hash(x + dx, z + dz, 7) > 0.5 ? B.gravel : B.cracked;
      sink.fill(x + dx, 1, z + dz, x + dx, h, z + dz, m);
    }
  }
  if (rng.chance(0.25)) {
    sink.set(x, r + 1, z, B.netherrack);
    sink.set(x, r + 2, z, B.fire);
  }
}
function blast(sink, cx, cy, cz, r) {
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const rr = r * r - dx * dx - dz * dz;
      if (rr < 0) continue;
      const h = Math.floor(Math.sqrt(rr));
      sink.fill(cx + dx, Math.max(1, cy - h), cz + dz, cx + dx, cy + h, cz + dz, B.air);
      if (cy - h - 1 >= 1 && hash(cx + dx, cz + dz, 9) > 0.6) sink.set(cx + dx, cy - h - 1, cz + dz, B.coal);
    }
  }
}
function voidCrack(sink, rng, pts) {
  for (let s = 0; s < pts.length - 1; s++) {
    const [ax, az] = pts[s], [bx, bz] = pts[s + 1];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const x = Math.round(ax + (bx - ax) * t + (hash(k, s, 3) - 0.5) * 2);
      const z = Math.round(az + (bz - az) * t + (hash(k, s, 4) - 0.5) * 2);
      const w = 1 + (hash(k, s, 5) > 0.6 ? 1 : 0);
      for (let dx = -w - 1; dx <= w + 1; dx++) {
        for (let dz = -w - 1; dz <= w + 1; dz++) {
          const d = platformDepth(x + dx, z + dz);
          if (!d) continue;
          if (Math.abs(dx) <= w && Math.abs(dz) <= w) {
            sink.fill(x + dx, -d - 1, z + dz, x + dx, 2, z + dz, B.air);
          } else if (hash(x + dx, z + dz, 8) > 0.35) {
            sink.set(x + dx, 0, z + dz, hash(x + dx, z + dz, 10) > 0.5 ? B.crying : B.obsidian);
          }
        }
      }
    }
  }
}
function floatingRock(sink, rng, cx, cy, cz, r) {
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const rr = r - Math.hypot(dx, dz);
      if (rr <= 0) continue;
      const depth = Math.floor(rr * 1.6 + hash(cx + dx, cz + dz, 1) * 2);
      sink.fill(cx + dx, cy - depth, cz + dz, cx + dx, cy, cz + dz, hash(dx, dz, 2) > 0.8 ? B.crying : B.stone);
      sink.set(cx + dx, cy, cz + dz, B.sidewalk);
    }
  }
  if (rng.chance(0.5)) {
    const h = rng.int(3, 7);
    sink.fill(cx - 1, cy + 1, cz - 1, cx + 1, cy + h, cz + 1, rng.pick([B.brick, B.concrete, B.stoneBrick]));
    sink.fill(cx - 1, cy + 2, cz - 1, cx + 1, cy + h - 1, cz - 1, B.darkGlass);
  }
}

// src/incursion.ts
var ORIGIN = { x: 3e4, y: 140, z: 3e4 };
var END = "minecraft:the_end";
var CITY_VERSION = 1;
var INFO = cityInfo();
var toWorld = (v) => ({ x: ORIGIN.x + v.x, y: ORIGIN.y + v.y, z: ORIGIN.z + v.z });
function endDim() {
  return world4.getDimension("the_end");
}
function inCity(p) {
  if (p.dimension.id !== END) return false;
  const l = p.location;
  return l.x > ORIGIN.x - 60 && l.x < ORIGIN.x + SIZE + 60 && l.z > ORIGIN.z - 60 && l.z < ORIGIN.z + SIZE + 60;
}
var building = false;
var buildPct = 0;
var waiting = [];
function cityStatus() {
  if (wdata().cityBuilt) return "stable";
  return building ? `forming ${Math.round(buildPct * 100)}%` : "not yet formed";
}
var WorldSink = class {
  constructor(dim) {
    this.dim = dim;
  }
  fill(x0, y0, z0, x1, y1, z1, block) {
    const ax = Math.max(0, Math.min(x0, x1)), bx = Math.min(SIZE - 1, Math.max(x0, x1));
    const ay = Math.min(y0, y1), by = Math.min(Math.max(y0, y1), 255 - ORIGIN.y);
    const az = Math.max(0, Math.min(z0, z1)), bz = Math.min(SIZE - 1, Math.max(z0, z1));
    if (ax > bx || az > bz || ay > by) return;
    const dx = bx - ax + 1, dz = bz - az + 1;
    const layers = Math.max(1, Math.floor(32768 / (dx * dz)));
    for (let y = ay; y <= by; y += layers) {
      const yy = Math.min(by, y + layers - 1);
      try {
        this.dim.fillBlocks(
          new BlockVolume(toWorld({ x: ax, y, z: az }), toWorld({ x: bx, y: yy, z: bz })),
          block,
          { ignoreChunkBoundErrors: true }
        );
      } catch (e) {
        failures++;
        if (failures < 5) console.warn(`[spidey] fill ${block} failed: ${e}`);
      }
    }
  }
  set(x, y, z, block) {
    if (x < 0 || z < 0 || x >= SIZE || z >= SIZE || y > 255 - ORIGIN.y) return;
    try {
      this.dim.setBlockType(toWorld({ x, y, z }), block);
    } catch (e) {
      failures++;
      if (failures < 5) console.warn(`[spidey] set ${block} failed: ${e}`);
    }
  }
};
var failures = 0;
function areaLoaded(dim) {
  for (const [x, z] of [[0, 0], [SIZE - 1, 0], [0, SIZE - 1], [SIZE - 1, SIZE - 1], [80, 80]]) {
    if (!safe(() => dim.isChunkLoaded(toWorld({ x, y: 0, z })), false)) return false;
  }
  return true;
}
function buildCity(then) {
  if (wdata().cityBuilt && wdata().cityVersion === CITY_VERSION) {
    then?.();
    return;
  }
  if (then) waiting.push(then);
  if (building) return;
  building = true;
  buildPct = 0;
  failures = 0;
  const dim = endDim();
  cmd(dim, `tickingarea add ${ORIGIN.x} ${ORIGIN.y} ${ORIGIN.z} ${ORIGIN.x + SIZE - 1} ${ORIGIN.y} ${ORIGIN.z + SIZE - 1} spidey_city true`);
  let waited = 0;
  const poll = system5.runInterval(() => {
    waited++;
    if (!areaLoaded(dim) && waited < 60) return;
    system5.clearRun(poll);
    console.warn(`[spidey] city chunks ready after ${waited}s (loaded=${areaLoaded(dim)})`);
    system5.runJob(job(dim));
  }, 20);
}
function* job(dim) {
  const sink = new WorldSink(dim);
  const t0 = Date.now();
  for (const pct of generateCity(sink)) {
    buildPct = pct;
    yield;
  }
  console.warn(`[spidey] city generated in ${Date.now() - t0} ms with ${failures} failures`);
  building = false;
  const w = wdata();
  w.cityBuilt = true;
  w.cityVersion = CITY_VERSION;
  wsave();
  system5.runTimeout(() => {
    ensureCityEntities();
    const cbs = waiting.splice(0);
    for (const cb of cbs) safe(cb);
  }, 5);
}
function findNear(type, at, r) {
  return safe(() => endDim().getEntities({ type, location: at, maxDistance: r }), []) ?? [];
}
function ensure(type, rel, r = 4) {
  const at = toWorld(rel);
  const have = findNear(type, at, r);
  if (have.length) {
    for (const extra of have.slice(1)) safe(() => extra.remove());
    return have[0];
  }
  return safe(() => endDim().spawnEntity(type, at));
}
function ensureCityEntities() {
  if (!wdata().cityBuilt) return;
  const planet = ensure("spidey:incursion_planet", INFO.planet, 12);
  safe(() => planet?.setRotation({ x: 0, y: 200 }));
  const exit = ensure("spidey:incursion_rift", INFO.exitRift, 3);
  safe(() => exit?.setRotation({ x: 0, y: 90 }));
  for (const e of INFO.echoes) {
    const ent = ensure("spidey:echo_fragment", e.pos, 3);
    safe(() => ent?.setDynamicProperty("spidey:echo", e.id));
  }
  const coreAlive = findNear("spidey:incursion_core", toWorld(INFO.core), 12).length > 0;
  const w = wdata();
  if (!coreAlive && system5.currentTick - w.arenaClearTick > 2400) {
    const core = ensure("spidey:incursion_core", INFO.core, 12);
    safe(() => core?.setProperty("spidey:shield", true));
  }
}
var fogged = /* @__PURE__ */ new Set();
var travelCooldown = /* @__PURE__ */ new Map();
function beginIncursionSaga(p) {
  tell(p, `\xA7fThe sky over you \xA7ccracks like glass\xA7f. Spider-OS: "Two universes are touching. Stay back." \xA77(You won't.)`);
  sound(p.dimension, "spidey.rumble", p.location, 1.5, 0.6);
  if (!wdata().cityBuilt) actionbar(p, "\xA75The other universe is bleeding through...");
  buildCity(() => {
    const pl = world4.getEntity(p.id);
    if (valid(pl)) openRiftNear(pl);
  });
}
function openRiftNear(p) {
  const f = yawDir(p.getRotation().y);
  const at = { x: p.location.x + f.x * 7, y: p.location.y + 0.2, z: p.location.z + f.z * 7 };
  const r = safe(() => p.dimension.spawnEntity("spidey:incursion_rift", at));
  if (!r) return;
  safe(() => r.setDynamicProperty("spidey:expire", Date.now() + 18e4));
  safe(() => r.setRotation({ x: 0, y: p.getRotation().y + 180 }));
  sound(p.dimension, "spidey.rift", at, 2, 1);
  particle(p.dimension, "spidey:rift_spark", V.add(at, { x: 0, y: 1.5, z: 0 }));
  title(p, "\xA75\xA7lINCURSION", "\xA7fA rift has opened. Step through.", 60);
}
function enterCity(p) {
  if (!wdata().cityBuilt) {
    actionbar(p, `\xA75The rift is still stabilising... ${cityStatus()}`);
    buildCity();
    return;
  }
  const d = data(p);
  if (!inCity(p)) {
    d.home = { x: p.location.x, y: p.location.y, z: p.location.z, dim: p.dimension.id };
    save(p);
  }
  travelCooldown.set(p.id, system5.currentTick + 80);
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.4, holdTime: 0.9, fadeOutTime: 1.2 }, fadeColor: { red: 0.9, green: 0.45, blue: 0.1 } }));
  sound(p.dimension, "spidey.teleport", p.location, 1.5, 0.8);
  system5.runTimeout(() => {
    if (!valid(p)) return;
    const arrival = toWorld(INFO.arrival);
    safe(() => p.teleport(arrival, { dimension: endDim(), rotation: { x: 0, y: INFO.arrivalYaw } }));
    system5.runTimeout(() => {
      if (!valid(p)) return;
      ensureCityEntities();
      applyFog(p);
      arrivalCinematic(p);
      progress(p, "rift_enter");
    }, 10);
  }, 14);
}
function arrivalCinematic(p) {
  const cam = safe(() => p.camera);
  if (!cam) return;
  const arrival = toWorld(INFO.arrival);
  safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, false));
  safe(() => cam.setCamera("minecraft:free", {
    location: toWorld({ x: 40, y: 70, z: 20 }),
    facingLocation: toWorld(INFO.planet)
  }));
  safe(() => cam.setCamera("minecraft:free", {
    location: toWorld({ x: 30, y: 30, z: 60 }),
    facingLocation: toWorld({ x: 80, y: 20, z: 100 }),
    easeOptions: { easeTime: 4, easeType: EasingType.InOutSine }
  }));
  title(p, "\xA7c\xA7lEARTH-96283", "\xA77A New York that lost its war with the multiverse", 90);
  sound(p.dimension, "spidey.rumble", arrival, 1.5, 0.5);
  system5.runTimeout(() => {
    safe(() => cam.setCamera("minecraft:free", {
      location: V.add(arrival, { x: -5, y: 2.8, z: 0 }),
      facingLocation: V.add(arrival, { x: 8, y: 1.5, z: 0 }),
      easeOptions: { easeTime: 2.5, easeType: EasingType.InOutCubic }
    }));
  }, 85);
  system5.runTimeout(() => {
    safe(() => cam.clear());
    safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, true));
    const d = data(p);
    tell(p, "\xA7fThis is \xA7cEarth-96283\xA7f \u2014 or what's left of it. Another Earth hangs in the sky. " + (d.saga === 4 ? "Find the \xA7bEcho Fragments\xA7f, then the \xA7dIncursion Core\xA7f." : "The rift on the bridge leads home."));
  }, 140);
}
function exitCity(p) {
  const d = data(p);
  travelCooldown.set(p.id, system5.currentTick + 80);
  const home = d.home;
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.4, holdTime: 0.6, fadeOutTime: 1 }, fadeColor: { red: 1, green: 1, blue: 1 } }));
  sound(p.dimension, "spidey.teleport", p.location, 1.5, 1.2);
  system5.runTimeout(() => {
    if (!valid(p)) return;
    removeFog(p);
    safe(() => p.stopMusic());
    if (home) {
      safe(() => p.teleport({ x: home.x, y: home.y + 0.2, z: home.z }, { dimension: world4.getDimension(home.dim) }));
    } else {
      const sp = safe(() => p.getSpawnPoint());
      const ow = world4.getDimension("overworld");
      const ds = world4.getDefaultSpawnLocation();
      if (sp) safe(() => p.teleport(sp, { dimension: sp.dimension }));
      else {
        safe(() => p.addEffect("slow_falling", 600, { showParticles: false }));
        safe(() => p.teleport({ x: ds.x + 0.5, y: Math.min(ds.y, 200), z: ds.z + 0.5 }, { dimension: ow }));
      }
    }
  }, 14);
}
function applyFog(p) {
  cmd(p, "fog @s remove spidey_incursion");
  if (cmd(p, "fog @s push spidey:incursion_fog spidey_incursion")) fogged.add(p.id);
}
function removeFog(p) {
  cmd(p, "fog @s remove spidey_incursion");
  fogged.delete(p.id);
}
function tickRifts() {
  const now = Date.now();
  for (const dimId of ["overworld", "nether", "the_end"]) {
    const dim = world4.getDimension(dimId);
    const rifts = safe(() => dim.getEntities({ type: "spidey:incursion_rift" }), []) ?? [];
    for (const r of rifts) {
      const exp = safe(() => r.getDynamicProperty("spidey:expire"));
      if (exp && now > exp) {
        particle(dim, "spidey:rift_spark", V.add(r.location, { x: 0, y: 1.5, z: 0 }));
        safe(() => r.remove());
        continue;
      }
      const center = V.add(r.location, { x: 0, y: 1.6, z: 0 });
      if (system5.currentTick % 10 === 0) particle(dim, "spidey:portal_swirl", center);
      if (system5.currentTick % 60 === 0) sound(dim, "spidey.rift", center, 0.6, rand(0.9, 1.1));
      for (const p of safe(() => dim.getPlayers({ location: center, maxDistance: 2.2 }), []) ?? []) {
        if ((travelCooldown.get(p.id) ?? 0) > system5.currentTick) continue;
        if (inCity(p)) exitCity(p);
        else enterCity(p);
      }
    }
  }
}
var ECHO_TEXT = [
  "A bell tower. A man in black tore himself free of something that loved him too much \u2014 and chose to be himself again.",
  "Six cars, no brakes, one man holding the train back with his bare hands. The passengers carried him home.",
  'A little house in Queens. Breakfast on the table, a note on the fridge: "Be careful. Come home."'
];
function tickCityPlayer(p) {
  if (!inCity(p)) {
    if (fogged.has(p.id)) removeFog(p);
    return;
  }
  if (!fogged.has(p.id)) applyFog(p);
  const t = system5.currentTick;
  const d = data(p);
  if (t % 20 === 0) {
    particle(p.dimension, "spidey:ash", V.add(p.location, { x: 0, y: 6, z: 0 }));
    if (Math.random() < 0.5) particle(p.dimension, "spidey:ember", p.location);
  }
  if (p.location.y < ORIGIN.y - 48) {
    safe(() => p.teleport(toWorld(INFO.arrival), { rotation: { x: 0, y: INFO.arrivalYaw } }));
    title(p, "", "\xA77The void spits you back out...", 40);
    safe(() => p.addEffect("slow_falling", 60, { showParticles: false }));
  }
  if (t % 10 !== 0) return;
  for (const e of INFO.echoes) {
    const at = toWorld(e.pos);
    if (V.dist(at, p.location) > 3) continue;
    if (d.echoes.includes(e.id)) {
      if (t % 100 === 0) actionbar(p, `\xA7b${e.title}\xA77 \u2014 you already carry this echo.`);
      continue;
    }
    d.echoes.push(e.id);
    save(p);
    const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
    const left = inv?.addItem(new ItemStack3("spidey:echo_fragment", 1));
    if (left) p.dimension.spawnItem(left, p.location);
    psound(p, "spidey.chapter", 0.7, 1.3);
    particle(p.dimension, "spidey:gold", at);
    title(p, `\xA7b\xA7l${e.title.toUpperCase()}`, `\xA77Echo ${d.echoes.length}/3`, 60);
    tell(p, `\xA7b\u2726 Echo \u2014 ${e.title}: \xA77\xA7o${ECHO_TEXT[e.id]}`);
    progress(p, "echo");
  }
  const arena2 = toWorld(INFO.arena);
  if (Math.hypot(p.location.x - arena2.x, p.location.z - arena2.z) < INFO.arenaRadius + 4 && Math.abs(p.location.y - arena2.y) < 14) {
    triggerArena(p);
  }
}
var lastArenaIntro = -99999;
function bossesAlive() {
  const at = toWorld(INFO.arena);
  return [...findNear("spidey:deadpool", at, 80), ...findNear("spidey:wolverine", at, 80)];
}
function cityPlayers() {
  return players().filter(inCity);
}
function triggerArena(p) {
  progress(p, "arena");
  const t = system5.currentTick;
  const core = findNear("spidey:incursion_core", toWorld(INFO.core), 16)[0];
  if (!core) {
    if (t - wdata().arenaClearTick > 2400) ensureCityEntities();
    return;
  }
  const shield = safe(() => core.getProperty("spidey:shield"));
  if (!shield || bossesAlive().length) return;
  if (t - lastArenaIntro < 200) return;
  lastArenaIntro = t;
  const dp = safe(() => endDim().spawnEntity("spidey:deadpool", toWorld(INFO.deadpool)));
  const wv = safe(() => endDim().spawnEntity("spidey:wolverine", toWorld(INFO.wolverine)));
  for (const e of [dp, wv]) {
    if (!e) continue;
    particle(e.dimension, "spidey:glitch", e.location);
    safe(() => e.setProperty("spidey:anim", e === dp ? 7 : 2));
    system5.runTimeout(() => safe(() => e.setProperty("spidey:anim", 0)), 50);
  }
  sound(endDim(), "spidey.snikt", toWorld(INFO.wolverine), 2, 1);
  for (const pl of cityPlayers()) {
    title(pl, "\xA7c\xA7lDEADPOOL \xA7f& \xA7e\xA7lWOLVERINE", "\xA77Guardians of the Incursion Core", 90);
    if (data(pl).settings.music) safe(() => pl.playMusic("spidey.music.boss", { loop: true, fade: 2, volume: 0.8 }));
  }
  system5.runTimeout(() => {
    for (const pl of cityPlayers()) {
      tell(pl, '\xA7cDeadpool:\xA7f "Oh good, a Spider-Man. Do you know how hard it is to get a cameo in a block game?"');
    }
  }, 40);
  system5.runTimeout(() => {
    for (const pl of cityPlayers()) tell(pl, `\xA7eWolverine:\xA7f "Quit talkin'. Kid wants a fight, kid gets a fight."`);
  }, 110);
}
function onCityDeath(type, where) {
  if (type === "spidey:wolverine" || type === "spidey:deadpool") {
    for (const pl of cityPlayers()) progress(pl, "bosses_dead");
    if (type === "spidey:wolverine") {
      for (const pl of cityPlayers()) tell(pl, `\xA7cDeadpool:\xA7f "He'll be fine. He's always fine. It's kind of his whole thing."`);
    } else {
      for (const pl of cityPlayers()) tell(pl, `\xA7eWolverine:\xA7f "...He'll grow back. Unfortunately."`);
    }
    system5.runTimeout(() => {
      if (bossesAlive().length) return;
      const core = findNear("spidey:incursion_core", toWorld(INFO.core), 16)[0];
      if (!core) return;
      safe(() => core.setProperty("spidey:shield", false));
      safe(() => {
        core.nameTag = "Incursion Core (Exposed)";
      });
      sound(endDim(), "spidey.core_hum", core.location, 2, 0.6);
      for (const pl of cityPlayers()) {
        title(pl, "\xA7d\xA7lSHIELD DOWN", "\xA7fDestroy the Incursion Core!", 70);
      }
    }, 20);
  }
  if (type === "spidey:incursion_core") {
    wdata().arenaClearTick = system5.currentTick;
    wsave();
    particle(endDim(), "spidey:shockwave", where);
    for (let i = 0; i < 6; i++) {
      system5.runTimeout(() => {
        particle(endDim(), "spidey:rift_spark", V.add(where, { x: rand(-3, 3), y: rand(-2, 3), z: rand(-3, 3) }));
        particle(endDim(), "minecraft:huge_explosion_emitter", V.add(where, { x: rand(-3, 3), y: rand(-2, 3), z: rand(-3, 3) }));
        sound(endDim(), "random.explode", where, 2, rand(0.6, 0.9));
      }, i * 6);
    }
    for (const pl of cityPlayers()) {
      safe(() => pl.stopMusic());
      safe(() => pl.camera.fade({ fadeTime: { fadeInTime: 0.2, holdTime: 0.5, fadeOutTime: 2 }, fadeColor: { red: 1, green: 1, blue: 1 } }));
      title(pl, "\xA76\xA7lINCURSION AVERTED", "\xA7fThe two Earths begin to drift apart", 100);
      progress(pl, "core_dead");
      const d = data(pl);
      d.stats.bosses++;
      save(pl);
      system5.runTimeout(() => tell(pl, "\xA7fThe city is quiet for the first time in years. The rift on the bridge will take you home."), 120);
    }
  }
}

// src/mutation.ts
import { ItemStack as ItemStack4, system as system6 } from "@minecraft/server";
var STAGE_NAMES = ["Human", "Bitten", "Mutating", "Full Mutation"];
function grantPowers(p, source) {
  const d = data(p);
  if (d.powers) return;
  d.powers = true;
  d.hormone = Math.max(d.hormone, 1);
  save(p);
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.3, holdTime: 0.8, fadeOutTime: 1.6 }, fadeColor: { red: 0.55, green: 0, blue: 0 } }));
  effect(p, "nausea", 120, 0);
  psound(p, "spidey.sense", 1, 0.8);
  system6.runTimeout(() => {
    title(p, "\xA7c\xA7lPOWERS AWAKENED", source === "bite" ? "\xA7fThe spider's venom rewrites your DNA" : "\xA7fArachnid hormones flood your system", 80);
    tell(p, "\xA7fYou can \xA7ecrawl walls\xA7f, feel \xA7espider-sense\xA7f, survive big falls and hit hard. Craft \xA7eWeb Shooters\xA7f (iron, redstone, web fluid) to swing!");
  }, 25);
  progress(p, "bitten");
}
function drinkHormone(p) {
  const d = data(p);
  if (!d.powers) {
    grantPowers(p, "hormone");
    progress(p, "hormone");
    return;
  }
  const before = d.hormone;
  d.hormone = clamp(d.hormone + 1, 1, 3);
  d.instability = clamp(d.instability + 25, 0, 100);
  save(p);
  sound(p.dimension, "spidey.hormone", p.location);
  particle(p.dimension, "spidey:rift_spark", V.add(p.location, { x: 0, y: 1, z: 0 }));
  effect(p, "nausea", 100, 0);
  if (d.hormone === 2 && before < 2) {
    title(p, "\xA7d\xA7lMUTATION: STAGE 2", "\xA7fYour body makes its own webbing now", 80);
    giveOrganicWebs(p);
    tell(p, "\xA7fNew power: \xA7dOrganic Webs\xA7f \u2014 no shooters, no fluid. Overusing them destabilises your DNA.");
  } else if (d.hormone === 3 && before < 3) {
    title(p, "\xA75\xA7lFULL MUTATION", "\xA7fNight vision. Faster climbing. Stronger. Less stable.", 80);
  } else {
    actionbar(p, `\xA7dDNA instability rises: ${Math.round(d.instability)}%`);
  }
  progress(p, "hormone");
}
function giveOrganicWebs(p) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  if (!inv) return;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === "spidey:organic_webs") return;
  const left = inv.addItem(new ItemStack4("spidey:organic_webs", 1));
  if (left) p.dimension.spawnItem(left, p.location);
}
function drinkSuppressant(p) {
  const d = data(p);
  sound(p.dimension, "spidey.hormone", p.location, 1, 0.7);
  if (d.instability < 20 && d.hormone >= 2) {
    d.hormone--;
    title(p, "\xA7b\xA7lSTABILISED", `\xA7fMutation reversed to stage ${d.hormone}: ${STAGE_NAMES[d.hormone]}`, 60);
  } else {
    d.instability = clamp(d.instability - 60, 0, 100);
    actionbar(p, `\xA7bDNA stabilised. Instability ${Math.round(d.instability)}%`);
  }
  if (d.episodeUntil > system6.currentTick) endEpisode(p, d);
  save(p);
  progress(p, "suppress");
}
function startEpisode(p, d) {
  d.episodeUntil = system6.currentTick + 300;
  d.stats.episodes++;
  save(p);
  title(p, "\xA74\xA7lMUTATION EPISODE", "\xA7fYour DNA is fighting itself! (Drink a Suppressant Serum)", 70);
  effect(p, "nausea", 300, 0);
  effect(p, "slowness", 300, 0);
  effect(p, "hunger", 300, 1);
  psound(p, "spidey.sense", 1, 0.5);
  markAlert(p);
}
function endEpisode(p, d) {
  d.episodeUntil = 0;
  d.instability = Math.min(d.instability, 55);
  safe(() => p.removeEffect("nausea"));
  safe(() => p.removeEffect("slowness"));
  actionbar(p, "\xA7aThe episode passes. You got through it.");
  progress(p, "episode");
  save(p);
}
function episodeTick(p, d) {
  if (Math.random() < 0.35) {
    const dir = V.norm({ x: rand(-1, 1), y: rand(0.1, 0.8), z: rand(-1, 1) });
    const ball = safe(() => p.dimension.spawnEntity("spidey:web_ball", V.add(p.getHeadLocation(), dir)));
    const proj = ball && safe(() => ball.getComponent("minecraft:projectile"));
    if (proj) {
      proj.owner = p;
      proj.shoot(V.mul(dir, 1.6));
    }
    sound(p.dimension, "spidey.thwip", p.location, 0.8, rand(0.6, 0.9));
  }
  particle(p.dimension, "spidey:glitch", p.location);
  if (system6.currentTick >= d.episodeUntil) endEpisode(p, d);
}
var WHISPERS = [
  "You could hit harder. Let us.",
  "They don't appreciate you.",
  "Why hold back?",
  "We are stronger together.",
  "Nobody tells us what to do.",
  "Keep the suit. Keep the power."
];
function bondSymbiote(p, sym) {
  const d = data(p);
  if (d.bonded) return;
  if (sym && valid(sym)) {
    particle(sym.dimension, "spidey:goo", sym.location);
    safe(() => sym.remove());
  }
  d.bonded = true;
  d.corruption = Math.max(d.corruption, 5);
  save(p);
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.2, holdTime: 0.6, fadeOutTime: 1.2 }, fadeColor: { red: 0, green: 0, blue: 0 } }));
  sound(p.dimension, "spidey.bond", p.location);
  system6.runTimeout(() => {
    forceWear(p, "black");
    particle(p.dimension, "spidey:goo", V.add(p.location, { x: 0, y: 1, z: 0 }));
    title(p, "\xA70\xA7l\xA7fBONDED", "\xA77The black suit flows over you...", 80);
    tell(p, "\xA7fThe symbiote has bonded with you. \xA78Black Suit\xA7f: more strength, faster swings \u2014 and a temper. Watch your \xA75corruption\xA7f meter.");
  }, 10);
  progress(p, "bond");
}
function onBellRung(p, block) {
  const d = data(p);
  const w = worn(p);
  const wearingBlack = (w.counts["black"] ?? 0) > 0;
  stunVenomNear(block);
  if (!wearingBlack && !d.bonded) return false;
  stripSuit(p, "black", false);
  d.bonded = false;
  d.corruption = 0;
  save(p);
  effect(p, "slowness", 60, 2);
  sound(p.dimension, "spidey.symbiote", p.location, 1.2, 0.7);
  for (let i = 0; i < 4; i++) particle(p.dimension, "spidey:goo", V.add(p.location, { x: 0, y: 1 + i * 0.4, z: 0 }));
  title(p, "\xA7f\xA7lFREE", "\xA77The bell's toll tears the symbiote away", 70);
  progress(p, "bell_venom");
  return true;
}
function stunVenomNear(block) {
  const venoms = safe(() => block.dimension.getEntities({ location: block.location, maxDistance: 28, type: "spidey:venom" }), []) ?? [];
  for (const v of venoms) {
    safe(() => v.setProperty("spidey:anim", 4));
    effect(v, "slowness", 100, 6, true);
    effect(v, "weakness", 100, 2, true);
    safe(() => v.setDynamicProperty("spidey:stun", system6.currentTick + 100));
    sound(v.dimension, "spidey.roar", v.location, 1, 1.4);
  }
}
function tickMutation(p) {
  const d = data(p);
  const w = worn(p);
  const suit = SUIT_BY_ID[w.full ?? ""];
  const t = system6.currentTick;
  if (d.powers || suit) {
    const speed = Math.max(d.powers ? 0 : -1, suit?.speed ?? -1);
    const jump = Math.max(d.powers ? 1 : -1, suit?.jump ?? -1);
    let strength = Math.max(d.hormone >= 3 ? 0 : -1, suit?.strength ?? -1);
    const resist = suit?.resist ?? -1;
    if (d.bonded && d.corruption >= 100) strength = Math.max(strength, 2);
    if (speed >= 0 && !isSwinging(p)) effect(p, "speed", 50, speed);
    if (jump >= 0 && !p.isSneaking) effect(p, "jump_boost", 50, jump);
    if (strength >= 0) effect(p, "strength", 50, strength);
    if (resist >= 0) effect(p, "resistance", 50, resist);
    if ((d.hormone >= 3 || w.full === "multiverse") && t % 200 < 20) effect(p, "night_vision", 420, 0);
  }
  if (d.powers && d.hormone >= 2) {
    d.instability = clamp(d.instability + (d.hormone >= 3 ? 0.025 : 9e-3), 0, 100);
    if (d.episodeUntil > t) episodeTick(p, d);
    else if (d.instability >= 100) startEpisode(p, d);
  } else if (d.episodeUntil > t) {
    episodeTick(p, d);
  }
  const black = w.full === "black" || d.bonded;
  if (black) {
    d.corruption = clamp(d.corruption + 0.04, 0, 100);
    if (d.corruption > 50 && Math.random() < 0.06) {
      actionbar(p, `\xA78\xA7o"${pick(WHISPERS)}"`);
      markAlert(p);
      particle(p.dimension, "spidey:goo", V.add(p.location, { x: 0, y: 1.2, z: 0 }));
    }
    if (d.corruption >= 100 && t % 600 < 20) {
      effect(p, "darkness", 60, 0);
      title(p, "", "\xA78The symbiote is in control. \xA77Find a bell...", 50);
    }
  } else if (d.corruption > 0) {
    d.corruption = clamp(d.corruption - 0.2, 0, 100);
  }
  if (t % 100 < 20) save(p);
}
function statusLine(p) {
  const d = data(p);
  const parts = [];
  const st = state(p);
  if (st.swing) parts.push("\xA7fSWINGING \xA77(use: let go \xB7 jump: reel in)");
  else if (st.crawl) parts.push("\xA7fWALL-CRAWL \xA77(sneak: let go \xB7 jump: wall-jump)");
  parts.push(`\xA7c${STAGE_NAMES[d.hormone]}`);
  if (d.hormone >= 2) parts.push(`\xA7dDNA ${bar(d.instability / 100, 8, "\xA7d", "\xA78")}`);
  if (d.bonded || d.corruption > 0) parts.push(`\xA75SYM ${bar(d.corruption / 100, 8, "\xA75", "\xA78")}`);
  return parts.join(" \xA78| ");
}

// src/story.ts
import { ItemStack as ItemStack5, system as system7, world as world5 } from "@minecraft/server";
function give(p, id, n = 1) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const left = inv?.addItem(new ItemStack5(id, n));
  if (left) p.dimension.spawnItem(left, p.location);
}
var SAGAS = [
  {
    id: 1,
    title: "With Great Power",
    tag: "Origin",
    icon: "textures/spidey/items/altered_spider_jar",
    intro: "A genetics lab across town lost a jar last night. Something small, red and blue is loose in your neighbourhood, and it bites.",
    requires: [],
    objectives: [
      {
        text: "Get bitten by the Altered Spider",
        goal: 1,
        kind: "bitten",
        hint: "One escaped spider is crawling near you. Let it bite you (or drink an Arachnid Hormone).",
        start: (p, d) => {
          if (d.powers) return;
          spawnNear(p, "spidey:altered_spider", 10, 16);
          tell(p, `\xA7fYour Spider-Phone picks up a lab alert: \xA7c"Specimen 42 escaped."\xA7f It's close.`);
        }
      },
      {
        text: "Craft Web Shooters",
        goal: 1,
        kind: "have",
        item: ["spidey:web_shooter", "spidey:organic_webs"],
        hint: "Web Fluid = slime ball + 2 string + glass bottle. Shooters = iron, redstone, web fluid (IRI / IWI)."
      },
      {
        text: "Web-swing 150 blocks",
        goal: 150,
        kind: "swing",
        hint: "Hold Web Shooters, look at a tall building and USE. USE again (or sneak) to let go."
      },
      {
        text: "Stop 5 Variant Thugs",
        goal: 5,
        kind: "thug",
        hint: "Thugs glitch in at night. A few just appeared near you.",
        start: (p) => {
          for (let i = 0; i < 3; i++) spawnNear(p, "spidey:thug", 12, 20);
          tell(p, "\xA7fScanner: \xA7cthree armed thugs\xA7f flickering in from another universe. Go!");
        }
      },
      {
        text: "Suit up: wear a full Homemade or Classic suit",
        goal: 1,
        kind: "wear",
        suits: ["homemade", "classic"],
        hint: "Homemade suit: red & blue wool, string, glass, leather. Open the Wardrobe in Spider-OS to equip."
      }
    ],
    reward: "Classic Suit, 8 Web Fluid, 4 Wheat Cakes",
    give: (p) => {
      giveSuit(p, "classic");
      give(p, "spidey:web_fluid", 8);
      give(p, "spidey:wheat_cakes", 4);
    }
  },
  {
    id: 2,
    title: "Back in Black",
    tag: "Symbiote",
    icon: "textures/spidey/items/symbiote_sample",
    intro: "A meteor is falling toward your world. Whatever is riding it is alive, hungry for a host, and it likes you.",
    requires: [1],
    objectives: [
      {
        text: "Investigate the meteor crash",
        goal: 1,
        kind: "meteor_found",
        hint: "Look up! Follow the smoke trail to the crater.",
        start: (p) => startMeteor(p)
      },
      {
        text: "Let the symbiote bond with you",
        goal: 1,
        kind: "bond",
        hint: "The black goo crawls toward you. Stand still and let it touch you."
      },
      {
        text: "Defeat 10 hostile mobs in the Black Suit",
        goal: 10,
        kind: "kill_black",
        hint: "The suit makes you strong. Too strong? Watch the corruption meter."
      },
      {
        text: "Break free: ring the church bell",
        goal: 1,
        kind: "bell_venom",
        hint: "A bell tower rose nearby. Climb it and ring the bell (interact) while wearing the suit.",
        start: (p) => buildBellTower(p)
      },
      {
        text: "Defeat Venom",
        goal: 1,
        kind: "venom_dead",
        hint: "The symbiote found a new host. Ring the bell again to stun Venom!"
      }
    ],
    reward: "Black Suit (keep it!), 3 Symbiote Samples",
    give: (p) => {
      giveSuit(p, "black");
      give(p, "spidey:symbiote_sample", 3);
    }
  },
  {
    id: 3,
    title: "Brand New Day",
    tag: "Mutation",
    icon: "textures/spidey/items/arachnid_hormone",
    intro: "Something is wrong with your DNA. The arachnid hormones are taking over the human ones: new powers, organic webbing, and episodes nobody can explain. Time to find a cure without losing who you are.",
    requires: [1],
    objectives: [
      {
        text: "Reach mutation stage 2 (drink the Arachnid Hormone)",
        goal: 2,
        kind: "stage",
        hint: "Drink the vial Spider-OS just synthesised for you.",
        start: (p, d) => give(p, "spidey:arachnid_hormone", d.hormone >= 1 ? 1 : 2)
      },
      {
        text: "Use your Organic Webs 25 times",
        goal: 25,
        kind: "organic_web",
        hint: "Swing, zip or web-shoot with the Organic Webs item.",
        start: (p, d) => {
          if (d.hormone >= 2) {
            const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
            let has = false;
            for (let i = 0; inv && i < inv.size; i++) if (inv.getItem(i)?.typeId === "spidey:organic_webs") has = true;
            if (!has) give(p, "spidey:organic_webs");
          }
        }
      },
      {
        text: "Survive a mutation episode",
        goal: 1,
        kind: "episode",
        hint: "Your instability is spiking. Ride it out \u2014 or keep swinging until it hits.",
        start: (p, d) => {
          d.instability = Math.max(d.instability, 99.6);
          save(p);
        }
      },
      {
        text: "Stabilise: drink a Suppressant Serum",
        goal: 1,
        kind: "suppress",
        hint: "Craft it: Spider DNA + honey bottle + golden carrot. (Spider-OS gave you some DNA.)",
        start: (p) => give(p, "spidey:spider_dna", 2)
      },
      {
        text: "Brand new day: defeat 8 hostile mobs",
        goal: 8,
        kind: "kill",
        hint: "Patrol the night. Your city needs you."
      }
    ],
    reward: "Brand New Day Suit, 2 Suppressant Serums",
    give: (p) => {
      giveSuit(p, "bnd");
      give(p, "spidey:hormone_suppressant", 2);
    }
  },
  {
    id: 4,
    title: "Incursion",
    tag: "Multiverse",
    icon: "textures/spidey/ui/icons/rift",
    intro: "Two Earths are colliding. A rift has torn open, and on the other side is a ruined New York from another universe \u2014 the home of a different, older Spider-Man. Two unstoppable mercenaries are guarding the thing causing it.",
    requires: [1],
    objectives: [
      {
        text: "Enter the incursion rift",
        goal: 1,
        kind: "rift_enter",
        hint: "A rift is opening near you. Walk into it.",
        start: (p) => beginIncursionSaga(p)
      },
      {
        text: "Collect 3 Echo Fragments",
        goal: 3,
        kind: "echo",
        hint: "Echoes glow at the Church (west), the Train (north-east) and the House in Queens (south-east)."
      },
      {
        text: "Find the Incursion Core",
        goal: 1,
        kind: "arena",
        hint: "Head for the construction site in the south-east, under the glowing crystal."
      },
      {
        text: "Defeat Deadpool and Wolverine",
        goal: 2,
        kind: "bosses_dead",
        hint: "Webs slow them down. They heal if you give them time."
      },
      {
        text: "Destroy the Incursion Core",
        goal: 1,
        kind: "core_dead",
        hint: "With its guardians gone the core's shield is down. Hit it!"
      }
    ],
    reward: "Multiverse Suit, 4 Incursion Shards, rift travel",
    give: (p) => {
      giveSuit(p, "multiverse");
      give(p, "spidey:incursion_shard", 4);
    }
  }
];
var SAGA_BY_ID = Object.fromEntries(SAGAS.map((s) => [s.id, s]));
function unlocked(d, s) {
  return d.settings.unlockAll || s.requires.every((r) => d.done.includes(r));
}
function startSaga(p, id) {
  const s = SAGA_BY_ID[id];
  const d = data(p);
  if (!s || !unlocked(d, s)) return;
  d.saga = id;
  d.obj = 0;
  d.prog = 0;
  save(p);
  psound(p, "spidey.chapter", 1, 1);
  title(p, `\xA7c\xA7l${s.title.toUpperCase()}`, `\xA77Saga ${id} \xB7 ${s.tag}`, 70);
  system7.runTimeout(() => {
    tell(p, `\xA7e${s.title}\xA7f \u2014 ${s.intro}`);
    beginObjective(p);
  }, 40);
}
function abandonSaga(p) {
  const d = data(p);
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
}
function currentObjective(d) {
  return SAGA_BY_ID[d.saga]?.objectives[d.obj];
}
function beginObjective(p) {
  const d = data(p);
  const o = currentObjective(d);
  if (!o) return;
  tell(p, `\xA76\u25B6 Objective:\xA7f ${o.text}
\xA77${o.hint}`);
  safe(() => o.start?.(p, d));
  checkState(p);
}
function completeObjective(p) {
  const d = data(p);
  const s = SAGA_BY_ID[d.saga];
  if (!s) return;
  const o = s.objectives[d.obj];
  psound(p, "random.levelup", 0.6, 1.4);
  title(p, "", `\xA7a\u2714 ${o.text}`, 40);
  d.obj++;
  d.prog = 0;
  save(p);
  if (d.obj >= s.objectives.length) {
    finishSaga(p, s, d);
    return;
  }
  system7.runTimeout(() => beginObjective(p), 50);
}
function finishSaga(p, s, d) {
  if (!d.done.includes(s.id)) d.done.push(s.id);
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
  system7.runTimeout(() => {
    psound(p, "spidey.chapter", 1, 0.9);
    title(p, "\xA76\xA7lSAGA COMPLETE", `\xA7f${s.title}`, 90);
    particle(p.dimension, "spidey:gold", p.location);
    safe(() => s.give(p));
    safe(() => p.addLevels(s.id * 3));
    tell(p, `\xA7aSaga complete! \xA7fReward: \xA7e${s.reward}\xA7f. Open Spider-OS to start the next one.`);
  }, 40);
}
onProgress((p, kind, amount) => {
  const d = data(p);
  if (!d.saga) return;
  const o = currentObjective(d);
  if (!o || o.kind !== kind) return;
  d.prog = Math.min(o.goal, d.prog + amount);
  save(p);
  if (d.prog >= o.goal) completeObjective(p);
  else if (o.goal > 1) {
    safe(() => p.onScreenDisplay.setActionBar(`\xA76${o.text}: \xA7f${Math.floor(d.prog)}/${o.goal}`));
  }
});
function checkState(p) {
  const d = data(p);
  const o = currentObjective(d);
  if (!o) return;
  let met = false;
  if (o.kind === "bitten") met = d.powers;
  else if (o.kind === "stage") met = d.hormone >= o.goal;
  else if (o.kind === "wear") met = !!o.suits?.includes(worn(p).full);
  else if (o.kind === "have") {
    const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
    for (let i = 0; inv && i < inv.size; i++) if (o.item?.includes(inv.getItem(i)?.typeId ?? "")) met = true;
  }
  if (met) {
    d.prog = o.goal;
    completeObjective(p);
  }
}
function spawnNear(p, type, minR, maxR) {
  for (let tries = 0; tries < 12; tries++) {
    const ang = Math.random() * Math.PI * 2;
    const r = rand(minR, maxR);
    const x = p.location.x + Math.cos(ang) * r;
    const z = p.location.z + Math.sin(ang) * r;
    const top = safe(() => p.dimension.getTopmostBlock({ x, z }, Math.floor(p.location.y) + 12));
    if (!top || top.isLiquid || Math.abs(top.location.y - p.location.y) > 14) continue;
    const at = { x, y: top.location.y + 1, z };
    const e = safe(() => p.dimension.spawnEntity(type, at));
    if (e) {
      particle(p.dimension, "spidey:glitch", at);
      return e;
    }
  }
  return safe(() => p.dimension.spawnEntity(type, V.add(p.location, { x: 3, y: 0, z: 3 })));
}
var meteors = [];
function startMeteor(p) {
  const f = yawDir(p.getRotation().y);
  const dist = 28;
  const tx = p.location.x + f.x * dist + rand(-6, 6);
  const tz = p.location.z + f.z * dist + rand(-6, 6);
  const top = safe(() => p.dimension.getTopmostBlock({ x: tx, z: tz }));
  const target = { x: tx, y: (top?.location.y ?? p.location.y) + 1, z: tz };
  const start = V.add(target, { x: -12, y: 60, z: -8 });
  const m = safe(() => p.dimension.spawnEntity("spidey:meteor", start));
  if (!m) {
    safe(() => p.dimension.spawnEntity("spidey:symbiote", target));
    crashSites.push({ pos: target, dim: p.dimension.id, owner: p.id });
    title(p, "\xA76\xA7lIMPACT", "\xA7fSomething crashed nearby. Go look!", 60);
    return;
  }
  meteors.push({ id: m.id, target, dim: p.dimension, owner: p.id, t: 0 });
  title(p, "\xA76\xA7lLOOK UP", "\xA7fSomething is falling from the sky...", 60);
  sound(p.dimension, "spidey.rumble", p.location, 1, 0.7);
}
var crashSites = [];
function tickMeteors() {
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i];
    const e = world5.getEntity(m.id);
    if (!valid(e)) {
      meteors.splice(i, 1);
      continue;
    }
    m.t++;
    const to = V.sub(m.target, e.location);
    const d = V.len(to);
    if (d < 2.2 || m.t > 400) {
      meteors.splice(i, 1);
      const at = e.location;
      safe(() => e.remove());
      safe(() => m.dim.createExplosion(at, 3.2, { breaksBlocks: true, causesFire: false }));
      particle(m.dim, "spidey:shockwave", at);
      particle(m.dim, "spidey:ember", at);
      sound(m.dim, "spidey.rumble", at, 2, 0.6);
      cmd(m.dim, `fill ${Math.floor(at.x) - 1} ${Math.floor(at.y) - 2} ${Math.floor(at.z) - 1} ${Math.floor(at.x) + 1} ${Math.floor(at.y) - 2} ${Math.floor(at.z) + 1} magma replace`);
      system7.runTimeout(() => {
        safe(() => m.dim.spawnEntity("spidey:symbiote", { x: at.x, y: at.y + 0.5, z: at.z }));
        crashSites.push({ pos: at, dim: m.dim.id, owner: m.owner });
      }, 30);
      continue;
    }
    const step = V.mul(V.norm(to), Math.min(d, 1.6));
    safe(() => e.teleport(V.add(e.location, step)));
    if (m.t % 2 === 0) {
      particle(m.dim, "spidey:ember", e.location);
      particle(m.dim, "minecraft:large_explosion", e.location);
    }
  }
  for (let i = crashSites.length - 1; i >= 0; i--) {
    const c = crashSites[i];
    for (const p of world5.getAllPlayers()) {
      if (p.dimension.id !== c.dim || V.dist(p.location, c.pos) > 7) continue;
      crashSites.splice(i, 1);
      const d = data(p);
      if (d.saga === 2) {
        tell(p, "\xA7fThe crater is still hot. Something black and glistening slithers out of the rock...");
        progress(p, "meteor_found");
      }
      break;
    }
  }
}
function buildBellTower(p) {
  const f = yawDir(p.getRotation().y);
  const bx = Math.floor(p.location.x + f.x * 14);
  const bz = Math.floor(p.location.z + f.z * 14);
  const top = safe(() => p.dimension.getTopmostBlock({ x: bx, z: bz }));
  const y0 = (top?.location.y ?? Math.floor(p.location.y)) + 1;
  const dim = p.dimension;
  const h = 12;
  const c = (s) => cmd(dim, s);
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
  particle(dim, "spidey:glitch", { x: bx, y: y0 + 4, z: bz });
  sound(dim, "note.bell", { x: bx, y: y0 + h, z: bz }, 2, 0.8);
  safe(() => p.setDynamicProperty("spidey:bell", { x: bx, y: y0 + h - 1, z: bz }));
}
function spawnVenomFor(p) {
  const bell = safe(() => p.getDynamicProperty("spidey:bell"));
  const base = bell ? { x: bell.x + 4, y: p.location.y, z: bell.z + 4 } : V.add(p.location, { x: 6, y: 0, z: 6 });
  const top = safe(() => p.dimension.getTopmostBlock({ x: base.x, z: base.z }, Math.floor(p.location.y) + 20));
  const at = { x: base.x + 0.5, y: (top?.location.y ?? p.location.y) + 1, z: base.z + 0.5 };
  system7.runTimeout(() => {
    const v = safe(() => p.dimension.spawnEntity("spidey:venom", at));
    if (!v) return;
    particle(p.dimension, "spidey:goo", at);
    sound(p.dimension, "spidey.roar", at, 2, 0.9);
    safe(() => v.setProperty("spidey:anim", 2));
    system7.runTimeout(() => safe(() => v.setProperty("spidey:anim", 0)), 40);
    title(p, "\xA70\xA7l\xA7fVENOM", "\xA77The symbiote found a new host", 70);
  }, 60);
}
function randomThugNight() {
  const time = world5.getTimeOfDay();
  if (time < 13e3 || time > 23e3) return;
  for (const p of world5.getAllPlayers()) {
    if (p.dimension.id !== "minecraft:overworld") continue;
    if (!data(p).powers || Math.random() > 0.25) continue;
    const near = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 40, type: "spidey:thug" }), []) ?? [];
    if (near.length >= 3) continue;
    spawnNear(p, "spidey:thug", 18, 30);
    void randInt;
  }
}

// src/ui.ts
import { ItemStack as ItemStack6, system as system8 } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";
var TAG = "\xA7s\xA7p\xA7d\xA7r";
var ICON = "textures/spidey/ui/icons/";
var Menu = class {
  constructor(title2) {
    this.form = new ActionFormData();
    this.actions = [];
    this.form.title(TAG + title2);
  }
  body(text) {
    this.form.body(text);
    return this;
  }
  button(text, icon, fn) {
    this.form.button(text, icon);
    this.actions.push(fn);
    return this;
  }
  show(p, tries = 0) {
    this.form.show(p).then((r) => {
      if (r.canceled) {
        if (r.cancelationReason === FormCancelationReason.UserBusy && tries < 20) {
          system8.runTimeout(() => this.show(p, tries + 1), 10);
        }
        return;
      }
      const fn = this.actions[r.selection ?? -1];
      if (fn) system8.run(() => safe(fn));
    }).catch(() => void 0);
  }
};
var riftCooldown = /* @__PURE__ */ new Map();
function openHome(p) {
  psound(p, "spidey.ui_open", 0.6, 1);
  const d = data(p);
  const w = worn(p);
  const suit = w.full ? SUIT_BY_ID[w.full] : void 0;
  const o = currentObjective(d);
  const saga = SAGAS.find((s) => s.id === d.saga);
  const lines = [
    `\xA7fHey, \xA7e${p.name}\xA7f.`,
    `\xA77Status: \xA7c${STAGE_NAMES[d.hormone]}${d.powers ? "" : " \xA78(no powers yet)"}`,
    `\xA77Suit: ${suit ? suit.color + suit.name : "\xA78none"}`
  ];
  if (d.hormone >= 2) lines.push(`\xA77DNA instability: ${bar(d.instability / 100, 12, "\xA7d", "\xA78")} \xA7d${Math.round(d.instability)}%`);
  if (d.bonded || d.corruption > 0) lines.push(`\xA77Symbiote: ${bar(d.corruption / 100, 12, "\xA75", "\xA78")} \xA75${Math.round(d.corruption)}%`);
  if (saga && o) {
    lines.push("", `\xA76Saga ${saga.id}: ${saga.title}`, `\xA7f\u25B6 ${o.text} \xA77(${Math.floor(d.prog)}/${o.goal})`, `\xA78${o.hint}`);
  } else {
    lines.push("", "\xA77No active saga. Open \xA7fSagas\xA77 to start a story.");
  }
  const m = new Menu("SPIDER-OS").body(lines.join("\n"));
  m.button("Sagas\n\xA77Stories & objectives", ICON + "sagas", () => openSagas(p));
  if (!d.powers) m.button("\xA7eQuick Start\n\xA77Skip the origin, get powers now", ICON + "play", () => quickStart(p));
  m.button("Powers & Controls\n\xA77How to swing, crawl, zip", ICON + "powers", () => openPowers(p));
  m.button("Wardrobe\n\xA77Swap suits, see perks", "textures/spidey/items/bnd_mask", () => openWardrobe(p));
  if (inCity(p) || d.done.includes(4) || d.settings.unlockAll || d.saga === 4 && d.obj >= 1) {
    m.button("Multiverse Rift\n\xA77Travel between Earths", ICON + "rift", () => openRift(p));
  }
  m.button("Stats", ICON + "stats", () => openStats(p));
  m.button("Settings", ICON + "settings", () => openSettings(p));
  m.show(p);
}
function quickStart(p) {
  grantPowers(p, "skip");
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  for (const id of ["spidey:web_shooter", "spidey:web_fluid"]) {
    const left = inv?.addItem(new ItemStack6(id, id === "spidey:web_fluid" ? 8 : 1));
    if (left) p.dimension.spawnItem(left, p.location);
  }
  giveSuit(p, "homemade");
  const d = data(p);
  if (!d.done.includes(1)) d.done.push(1);
  if (d.saga === 1) abandonSaga(p);
  save(p);
  tell(p, "\xA7fOrigin skipped: powers, Web Shooters and the Homemade Suit are yours. Sagas 2-4 are unlocked.");
}
function sagaState(p, s) {
  const d = data(p);
  if (d.saga === s.id) return { label: "\xA7e\u25B6 IN PROGRESS", icon: ICON + "play" };
  if (d.done.includes(s.id)) return { label: "\xA7a\u2714 COMPLETE", icon: ICON + "check" };
  if (!unlocked(d, s)) return { label: "\xA78LOCKED", icon: ICON + "lock" };
  return { label: "\xA77Available", icon: s.icon };
}
function openSagas(p) {
  const m = new Menu("SAGAS").body("\xA77Four stories across the multiverse. Finish \xA7fWith Great Power\xA77 to unlock the rest.");
  for (const s of SAGAS) {
    const st = sagaState(p, s);
    m.button(`\xA7l${s.id}. ${s.title}\xA7r
${st.label} \xA78\xB7 ${s.tag}`, st.icon, () => openSaga(p, s));
  }
  m.button("Back", ICON + "back", () => openHome(p));
  m.show(p);
}
function openSaga(p, s) {
  const d = data(p);
  const active = d.saga === s.id;
  const lines = [`\xA7f${s.intro}`, ""];
  s.objectives.forEach((o, i) => {
    let mark = "\xA78\u25CB";
    if (d.done.includes(s.id) && !active) mark = "\xA7a\u2714";
    if (active && i < d.obj) mark = "\xA7a\u2714";
    if (active && i === d.obj) mark = "\xA7e\u25B6";
    const prog = active && i === d.obj && o.goal > 1 ? ` \xA77(${Math.floor(d.prog)}/${o.goal})` : "";
    lines.push(`${mark} \xA7f${o.text}${prog}`);
  });
  lines.push("", `\xA76Reward: \xA7f${s.reward}`);
  const m = new Menu(s.title.toUpperCase()).body(lines.join("\n"));
  if (!unlocked(d, s)) {
    m.button('\xA78Locked\n\xA77Complete "With Great Power" first', ICON + "lock", () => openSaga(p, s));
  } else if (active) {
    const o = s.objectives[d.obj];
    m.button(`Current objective
\xA77${o?.text ?? ""}`, ICON + "guide", () => tell(p, `\xA76\u25B6 ${o?.text}
\xA77${o?.hint}`));
    m.button("Abandon saga", ICON + "close", () => {
      abandonSaga(p);
      tell(p, `\xA77You stepped away from \xA7f${s.title}\xA77.`);
    });
  } else {
    const replay = d.done.includes(s.id);
    m.button(replay ? "Replay saga" : "Start saga", ICON + "play", () => {
      if (d.saga && d.saga !== s.id) tell(p, "\xA77Your previous saga was paused.");
      startSaga(p, s.id);
    });
  }
  m.button("Back", ICON + "back", () => openSagas(p));
  m.show(p);
}
function openPowers(p) {
  const text = [
    "\xA76WEB-SWING \xA77(Web Shooters / Organic Webs)",
    "\xA7f\u2022 \xA7eUse\xA7f while looking at a building to fire a web and swing.",
    "\xA7f\u2022 \xA7eUse\xA7f again, or \xA7esneak\xA7f, to let go \u2014 release at the bottom of the arc to fly.",
    "\xA7f\u2022 Hold \xA7ejump\xA7f while swinging to reel in. Steer with movement.",
    "\xA7f\u2022 No buildings? Webs stick to the sky (toggle in Settings).",
    "\xA7f\u2022 On touch screens, tap the \xA7eThwip!\xA7f button.",
    "",
    "\xA76WEB-ZIP: \xA7esneak + use\xA7f \u2014 zip straight to the spot you look at.",
    "\xA76WEB-SHOT: \xA7euse\xA7f while looking at a mob \u2014 webs it in place.",
    "",
    "\xA76WALL-CRAWL: \xA7fwalk into a wall or jump at it. Forward climbs, back descends,",
    "\xA7fjump kicks off, sneak lets go. Reach the top to vault over.",
    "",
    "\xA76SPIDER-SENSE: \xA7fwarns you of mobs and incoming projectiles, and can dodge shots.",
    "\xA76AGILITY: \xA7fno fall damage, superhero landings, jump boost.",
    "",
    "\xA7dARACHNID HORMONE: \xA7fdrink to mutate (Stage 2 = organic webs, Stage 3 = full mutation).",
    "\xA7fHigh DNA instability triggers episodes; the \xA7bSuppressant Serum\xA7f calms it.",
    "\xA75SYMBIOTE: \xA7fthe Black Suit is powerful but corrupting. A ringing bell shakes it off."
  ];
  new Menu("POWERS & CONTROLS").body(text.join("\n")).button("Back", ICON + "back", () => openHome(p)).show(p);
}
function openWardrobe(p) {
  const w = worn(p);
  const owned = ownedSuits(p);
  const cur = w.full ? SUIT_BY_ID[w.full] : void 0;
  const lines = [cur ? `\xA77Wearing: ${cur.color}${cur.name}
\xA7f${cur.blurb}
\xA77Perks: \xA7a${cur.perks.join("\xA77, \xA7a")}` : "\xA77You are not wearing a full suit. Full sets give perks.", "", "\xA77Suits in your inventory:"];
  const m = new Menu("WARDROBE");
  if (!owned.length) lines.push("\xA78None yet \u2014 craft the Homemade Suit or finish sagas.");
  for (const s of SUITS) {
    if (!owned.includes(s.id)) continue;
    m.button(`${s.color}\xA7l${s.name}\xA7r
\xA77${s.perks.slice(0, 2).join(", ")}`, `textures/spidey/items/${s.id}_mask`, () => {
      const n = equipFromInventory(p, s.id);
      psound(p, "armor.equip_leather", 1, 1);
      tell(p, n === 4 ? `\xA7fSuited up: ${s.color}${s.name}\xA7f.` : `\xA77Equipped ${n}/4 pieces of the ${s.name}.`);
    });
  }
  m.body(lines.join("\n"));
  const locked = SUITS.filter((s) => !owned.includes(s.id)).map((s) => `\xA78\u2022 ${s.name}`).join("\n");
  if (locked) m.body(lines.join("\n") + "\n\n\xA77Not owned yet:\n" + locked);
  m.button("Back", ICON + "back", () => openHome(p));
  m.show(p);
}
function openRift(p) {
  const m = new Menu("MULTIVERSE RIFT");
  const here = inCity(p);
  m.body(here ? "\xA7fYou are on \xA7cEarth-96283\xA7f. The rift on the broken bridge leads home, or jump now." : `\xA7fRift travel to \xA7cEarth-96283\xA7f (ruined New York).
\xA77City status: \xA7f${cityStatus()}`);
  if (here) {
    m.button("Return home", ICON + "home", () => exitCity(p));
  } else {
    m.button("Open a rift here", ICON + "rift", () => {
      const until = riftCooldown.get(p.id) ?? 0;
      if (system8.currentTick < until) {
        tell(p, `\xA77The rift is recharging (${Math.ceil((until - system8.currentTick) / 20)}s).`);
        return;
      }
      riftCooldown.set(p.id, system8.currentTick + 600);
      buildCity(() => openRiftNear(p));
    });
  }
  m.button("Back", ICON + "back", () => openHome(p));
  m.show(p);
}
function openStats(p) {
  const d = data(p);
  const s = d.stats;
  const text = [
    `\xA77Blocks swung: \xA7f${s.swing}`,
    `\xA77Webs fired: \xA7f${s.webs}`,
    `\xA77Web-zips: \xA7f${s.zips}`,
    `\xA77Hostiles stopped: \xA7f${s.kills}`,
    `\xA77Bosses beaten: \xA7f${s.bosses}`,
    `\xA77Spider-sense dodges: \xA7f${s.dodges}`,
    `\xA77Mutation episodes: \xA7f${s.episodes}`,
    `\xA77Echo fragments: \xA7f${d.echoes.length}/3`,
    `\xA77Sagas complete: \xA7f${d.done.length}/4`
  ];
  new Menu("STATS").body(text.join("\n")).button("Back", ICON + "back", () => openHome(p)).show(p);
}
var SETTINGS = [
  ["sense", "Spider-sense alerts", "Warnings + sound when danger is near"],
  ["skyAnchor", "Sky webs", "Swing even when no building is in reach"],
  ["cling", "Auto wall-cling", "Grab walls when you fall against them"],
  ["hud", "Status bar", "Show mutation/swing status while holding webs"],
  ["music", "Boss music", "Battle theme during boss fights"],
  ["unlockAll", "Unlock all sagas", "Play stories in any order"]
];
function openSettings(p) {
  const d = data(p);
  const m = new Menu("SETTINGS").body("\xA77Tap a setting to toggle it.");
  for (const [k, name, desc] of SETTINGS) {
    const on = d.settings[k];
    m.button(`${name}: ${on ? "\xA7aON" : "\xA7cOFF"}
\xA77${desc}`, ICON + (on ? "check" : "close"), () => {
      d.settings[k] = !d.settings[k];
      save(p);
      openSettings(p);
    });
  }
  m.button("\xA7cReset my progress", ICON + "close", () => confirmReset(p));
  m.button("Back", ICON + "back", () => openHome(p));
  m.show(p);
}
function confirmReset(p) {
  new Menu("RESET?").body("\xA7cThis wipes your powers, mutation, sagas and stats. Items stay. Are you sure?").button("\xA7cYes, reset everything", ICON + "close", () => {
    reset(p);
    tell(p, "\xA77Progress reset.");
  }).button("No, go back", ICON + "back", () => openSettings(p)).show(p);
}

// src/main.ts
var HOSTILE_EXTRA = /* @__PURE__ */ new Set(["minecraft:slime", "minecraft:magma_cube", "minecraft:ghast", "minecraft:phantom", "minecraft:shulker"]);
var lastUse = /* @__PURE__ */ new Map();
function handleUse(p, item) {
  if (!item) return;
  const t = system9.currentTick;
  const key = p.id + item.typeId;
  if ((lastUse.get(key) ?? -9) >= t - 2) return;
  lastUse.set(key, t);
  if (WEB_TOOLS.includes(item.typeId)) useWebTool(p, item);
  else if (item.typeId === "spidey:spider_phone") openHome(p);
  else if (item.typeId === "spidey:altered_spider_jar") useJar(p);
}
world6.afterEvents.itemUse.subscribe((ev) => handleUse(ev.source, ev.itemStack));
world6.afterEvents.playerInteractWithBlock.subscribe((ev) => {
  const p = ev.player;
  if (ev.block.typeId === "minecraft:bell") {
    const d = data(p);
    const venomCue = d.saga === 2 && d.obj === 3;
    const freed = onBellRung(p, ev.block);
    if (venomCue) {
      if (!freed) {
        tell(p, "\xA7fThe bell's toll echoes for miles. Somewhere nearby, the symbiote screams... and finds a new host.");
        progress(p, "bell_venom");
      }
      spawnVenomFor(p);
    }
    return;
  }
  if (ev.isFirstEvent && ev.itemStack && (WEB_TOOLS.includes(ev.itemStack.typeId) || ev.itemStack.typeId === "spidey:spider_phone")) {
    handleUse(p, ev.itemStack);
  }
});
world6.afterEvents.playerInteractWithEntity.subscribe((ev) => {
  const p = ev.player;
  if (ev.target.typeId === "spidey:altered_spider" && ev.beforeItemStack?.typeId === "minecraft:glass_bottle") {
    const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
    const it = inv?.getItem(p.selectedSlotIndex);
    if (!inv || it?.typeId !== "minecraft:glass_bottle") return;
    if (it.amount > 1) {
      it.amount--;
      inv.setItem(p.selectedSlotIndex, it);
      const left = inv.addItem(new ItemStack7("spidey:altered_spider_jar", 1));
      if (left) p.dimension.spawnItem(left, p.location);
    } else {
      inv.setItem(p.selectedSlotIndex, new ItemStack7("spidey:altered_spider_jar", 1));
    }
    particle(p.dimension, "spidey:glitch", ev.target.location);
    safe(() => ev.target.remove());
    actionbar(p, "\xA7fYou trapped the \xA7cAltered Spider\xA7f in a jar. Use it to... let it bite you?");
  }
});
function useJar(p) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  if (!inv) return;
  inv.setItem(p.selectedSlotIndex, new ItemStack7("minecraft:glass_bottle", 1));
  sound(p.dimension, "spidey.bite", p.location, 1, 1);
  if (data(p).powers) {
    actionbar(p, "\xA77The spider bites, but you already have its powers. It scuttles off.");
    return;
  }
  grantPowers(p, "bite");
}
world6.afterEvents.itemCompleteUse.subscribe((ev) => {
  const p = ev.source;
  if (ev.itemStack.typeId === "spidey:arachnid_hormone") drinkHormone(p);
  else if (ev.itemStack.typeId === "spidey:hormone_suppressant") drinkSuppressant(p);
  else if (ev.itemStack.typeId === "spidey:wheat_cakes") {
    effect(p, "regeneration", 100, 0, false);
    actionbar(p, "\xA76Wheat cakes. Just like she used to make.");
  }
});
world6.afterEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  const src = ev.damageSource;
  const attacker = src.damagingEntity;
  if (e.typeId === "minecraft:player") {
    const p = e;
    if (attacker?.typeId === "spidey:altered_spider") {
      sound(p.dimension, "spidey.bite", p.location, 1, 1);
      if (!data(p).powers) {
        grantPowers(p, "bite");
        const spider = attacker;
        system9.runTimeout(() => {
          if (!valid(spider)) return;
          particle(spider.dimension, "spidey:glitch", spider.location);
          safe(() => spider.remove());
        }, 30);
      }
    } else if (attacker?.typeId === "spidey:symbiote") {
      if (data(p).powers) bondSymbiote(p, attacker);
      else {
        effect(p, "darkness", 80, 0);
        actionbar(p, "\xA78The goo recoils from you. It wants someone... special.");
      }
    }
    onPlayerHurt(p, src.cause, ev.damage, attacker);
    return;
  }
  if (safe(() => e.matches({ families: ["spidey_boss"] }), false) || e.typeId === "spidey:venom") onBossHurt(e, attacker);
});
function killer(src) {
  const k = src.damagingEntity;
  if (k?.typeId === "minecraft:player") return k;
  return void 0;
}
world6.afterEvents.entityDie.subscribe((ev) => {
  const dead = ev.deadEntity;
  const type = safe(() => dead.typeId) ?? "";
  const where = safe(() => dead.location) ?? V.zero();
  const dim = safe(() => dead.dimension);
  forgetBrain(safe(() => dead.id) ?? "");
  if (dim) {
    if (type === "spidey:venom" || type === "spidey:wolverine" || type === "spidey:deadpool") onBossDeath(type, where, dim);
    if (type === "spidey:venom") {
      for (const p2 of safe(() => dim.getPlayers({ location: where, maxDistance: 64 }), []) ?? []) progress(p2, "venom_dead");
    }
  }
  if (dim?.id === "minecraft:the_end") onCityDeath(type, where);
  const p = killer(ev.damageSource);
  if (!p) return;
  const d = data(p);
  const hostile = type.startsWith("spidey:") ? type !== "spidey:altered_spider" : safe(() => dead.matches({ families: ["monster"] }), false) || HOSTILE_EXTRA.has(type);
  if (!hostile) return;
  d.stats.kills++;
  save(p);
  progress(p, "kill");
  if (type === "spidey:thug") progress(p, "thug");
  const w = worn(p);
  if (w.full === "black" || d.bonded) {
    progress(p, "kill_black");
    d.corruption = Math.min(100, d.corruption + 2);
  }
  if (w.full === "multiverse") effect(p, "regeneration", 60, 1);
});
world6.afterEvents.projectileHitEntity.subscribe((ev) => {
  if (ev.projectile?.typeId !== "spidey:web_ball") return;
  const hit = safe(() => ev.getEntityHit().entity);
  onWebBallHit(ev.projectile, hit, ev.location);
});
world6.afterEvents.projectileHitBlock.subscribe((ev) => {
  if (safe(() => ev.projectile.typeId) !== "spidey:web_ball") return;
  onWebBallHit(ev.projectile, void 0, ev.location);
});
world6.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  if (!inCity(p)) removeFog(p);
  const d = data(p);
  if (ev.initialSpawn && !d.welcomed) {
    d.welcomed = true;
    save(p);
    system9.runTimeout(() => {
      if (!valid(p)) return;
      const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
      const left = inv?.addItem(new ItemStack7("spidey:spider_phone", 1));
      if (left) p.dimension.spawnItem(left, p.location);
      title(p, "\xA7c\xA7lSPIDER-MAN\xA7r \xA76\xA7lINCURSION", "\xA77Unofficial fan add-on \xB7 use the Spider-Phone", 90);
      tell(p, "\xA7fWelcome! You got a \xA7eSpider-Phone\xA7f. Use it to open \xA7cSpider-OS\xA7f: start the sagas, or hit \xA7eQuick Start\xA7f to swing right away.");
    }, 60);
  }
});
world6.beforeEvents.playerLeave.subscribe((ev) => {
  const id = ev.player.id;
  system9.run(() => {
    dropState(id);
    forget(id);
  });
});
system9.runInterval(() => {
  const t = system9.currentTick;
  for (const p of players()) {
    try {
      tickPowers(p);
      tickCityPlayer(p);
      if (t % 20 === 0) tickMutation(p);
      if (t % 40 === 0) checkState(p);
      if (t % 10 === 0) hud(p);
    } catch (e) {
      console.warn(`[spidey] player tick: ${e}`);
    }
  }
  if (t % 2 === 0) tickBosses();
  if (t % 5 === 0) tickRifts();
  tickMeteors();
  if (t % 1200 === 0) randomThugNight();
}, 1);
function hud(p) {
  const d = data(p);
  if (!d.settings.hud) return;
  const held = safe(() => p.getComponent("minecraft:inventory")?.container?.getItem(p.selectedSlotIndex)?.typeId);
  if (!held || !(WEB_TOOLS.includes(held) || held === "spidey:spider_phone")) return;
  if (system9.currentTick - state(p).lastAlert < 50) return;
  actionbar(p, statusLine(p));
}
system9.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (!ev.id.startsWith("spidey:")) return;
  const cmd2 = ev.id.slice(7);
  const args = ev.message.trim().split(/\s+/).filter(Boolean);
  const src = ev.sourceType === ScriptEventSource.Entity && ev.sourceEntity?.typeId === "minecraft:player" ? ev.sourceEntity : players()[0];
  const log = (m) => {
    console.warn(`[spidey:test] ${m}`);
    if (src) safe(() => src.sendMessage(`\xA77[test] ${m}`));
  };
  try {
    runDebug(cmd2, args, src, log);
  } catch (e) {
    log(`ERROR ${cmd2}: ${e}`);
  }
});
function runDebug(cmd2, args, p, log) {
  switch (cmd2) {
    case "city": {
      const t0 = Date.now();
      buildCity(() => log(`city ready after ${Date.now() - t0} ms`));
      log("city build requested");
      return;
    }
    case "cityreset": {
      const w = wdata();
      w.cityBuilt = false;
      w.cityVersion = 0;
      wsave();
      log("city flagged for rebuild");
      return;
    }
    case "citycheck": {
      const end = world6.getDimension("the_end");
      const probes = [
        ["street", { x: 40, y: 0, z: 40 }],
        ["arrival", { x: 6, y: 0, z: 75 }],
        ["bridge", { x: 6, y: 0, z: 76 }],
        ["arena", { x: 96, y: 0, z: 96 }],
        ["church", { x: 8, y: 30, z: 96 }],
        ["bell", { x: 8, y: 31, z: 96 }],
        ["light", { x: 37, y: 3, z: 2 }],
        ["deep", { x: 80, y: -10, z: 80 }]
      ];
      for (const [name, rel] of probes) {
        const b = safe(() => end.getBlock(toWorld(rel)));
        log(`${name} ${JSON.stringify(toWorld(rel))}: ${b ? b.typeId : "unloaded"}`);
      }
      ensureCityEntities();
      for (const type of ["spidey:incursion_planet", "spidey:incursion_rift", "spidey:echo_fragment", "spidey:incursion_core"]) {
        const n = safe(() => end.getEntities({ type, location: toWorld({ x: 80, y: 0, z: 80 }), maxDistance: 200 }).length, -1);
        log(`${type}: ${n}`);
      }
      return;
    }
    case "entities": {
      const dim = p?.dimension ?? world6.getDimension("overworld");
      const base = p?.location ?? { x: 0, y: 100, z: 0 };
      const types = [
        "spidey:altered_spider",
        "spidey:thug",
        "spidey:symbiote",
        "spidey:venom",
        "spidey:wolverine",
        "spidey:deadpool",
        "spidey:web_ball",
        "spidey:bullet",
        "spidey:incursion_rift",
        "spidey:incursion_core",
        "spidey:incursion_planet",
        "spidey:echo_fragment",
        "spidey:meteor"
      ];
      for (const type of types) {
        try {
          const e = dim.spawnEntity(type, V.add(base, { x: 3, y: 1, z: 3 }));
          const hp = safe(() => e.getComponent("minecraft:health"));
          let prop = "";
          if (["spidey:thug", "spidey:venom", "spidey:wolverine", "spidey:deadpool"].includes(type)) {
            e.setProperty("spidey:anim", 3);
            prop = ` anim=${e.getProperty("spidey:anim")}`;
          }
          if (type === "spidey:incursion_core") prop = ` shield=${e.getProperty("spidey:shield")}`;
          log(`${type}: ok hp=${hp?.currentValue}/${hp?.effectiveMax}${prop}`);
          e.remove();
        } catch (err) {
          log(`${type}: FAILED ${err}`);
        }
      }
      return;
    }
    case "items": {
      const ids = [
        "web_shooter",
        "organic_webs",
        "web_fluid",
        "spider_phone",
        "arachnid_hormone",
        "hormone_suppressant",
        "spider_dna",
        "wheat_cakes",
        "symbiote_sample",
        "adamantium_claws",
        "katana",
        "incursion_shard",
        "echo_fragment",
        "altered_spider_jar"
      ];
      for (const s of ["homemade", "classic", "bnd", "black", "multiverse"]) for (const k of ["mask", "chest", "legs", "boots"]) ids.push(`${s}_${k}`);
      let ok = 0;
      for (const id of ids) {
        try {
          const it = new ItemStack7("spidey:" + id, 1);
          void it;
          ok++;
        } catch (err) {
          log(`item spidey:${id} FAILED ${err}`);
        }
      }
      log(`items ok: ${ok}/${ids.length}`);
      return;
    }
    case "blocks": {
      const dim = world6.getDimension("overworld");
      const at = { x: 0, y: 200, z: 0 };
      const ids = (args[0] ?? "").split(",").filter(Boolean);
      for (const id of ids) {
        try {
          dim.setBlockType(at, id);
          log(`block ${id}: ok`);
        } catch (err) {
          log(`block ${id}: FAILED ${err}`);
        }
      }
      safe(() => dim.setBlockType(at, "minecraft:air"));
      return;
    }
    case "kb": {
      if (!p) return log("kb needs a player");
      const v0 = p.getVelocity();
      setVelocity(p, { x: 0.5, y: 0.4, z: 0 });
      log(`kb mode=${wdata().kbMode || "set"} v0=${JSON.stringify(v0)}`);
      system9.runTimeout(() => log(`kb v1=${JSON.stringify(p.getVelocity())}`), 1);
      return;
    }
    case "kbraw": {
      if (!p) return log("kbraw needs a player");
      const [x, z, y, n] = [Number(args[0] ?? 0.5), Number(args[1] ?? 0), Number(args[2] ?? 0.4), Number(args[3] ?? 1)];
      for (let i = 0; i < n; i++) p.applyKnockback({ x, z }, y);
      log(`kbraw applied ${n}x (${x},${z},${y})`);
      return;
    }
    case "form":
      if (p) openHome(p);
      return log("form opened");
    case "kbmode": {
      wdata().kbMode = args[0] ?? "";
      wsave();
      log(`kbMode=${wdata().kbMode}`);
      return;
    }
    case "powers":
      if (p) grantPowers(p, "skip");
      return log("powers granted");
    case "suit":
      if (p) giveSuit(p, args[0] ?? "bnd");
      return log("suit given");
    case "saga":
      if (p) {
        startSaga(p, Number(args[0] ?? 1));
        const d = data(p);
        if (args[1]) {
          d.obj = Number(args[1]);
          save(p);
        }
      }
      return log(`saga ${args[0]}`);
    case "enter":
      if (p) enterCity(p);
      return log("enter city");
    case "exit":
      if (p) exitCity(p);
      return log("exit city");
    case "swing":
      if (p) {
        const it = new ItemStack7("spidey:web_shooter", 1);
        useWebTool(p, it);
        log(`swinging=${!!state(p).swing} anchor=${JSON.stringify(state(p).swing?.anchor)}`);
      }
      return;
    case "release":
      if (p) release(p, true);
      return;
    case "data":
      if (p) log(JSON.stringify(data(p)));
      return;
    case "flush":
      if (p) flush(p);
      return log("flushed");
    case "bond":
      if (p) bondSymbiote(p);
      return log("bonded");
    case "hormone":
      if (p) drinkHormone(p);
      return log("hormone");
    case "where":
      if (p) log(`${p.dimension.id} ${JSON.stringify(p.location)} inCity=${inCity(p)} origin=${JSON.stringify(ORIGIN)}`);
      return;
    default:
      log(`unknown command ${cmd2}`);
  }
}
console.warn("[spidey] Spider-Man: Incursion scripts loaded");
