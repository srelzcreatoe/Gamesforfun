// Spider-Man: Incursion - unofficial fan add-on. Generated from src/*.ts by tools/build.mjs

// src/main.ts
import {
  ButtonState as ButtonState2,
  InputButton as InputButton2,
  ItemStack as ItemStack8,
  ScriptEventSource,
  system as system13,
  world as world6
} from "@minecraft/server";

// src/abilities.ts
import { ItemLockMode, ItemStack } from "@minecraft/server";

// src/data.ts
import { system, world } from "@minecraft/server";
var KEY = "spidey:data";
function defaults() {
  return {
    v: 2,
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
    settings: {
      sense: true,
      skyAnchor: true,
      music: true,
      cling: true,
      unlockAll: false,
      hud: true,
      cinematics: true,
      tricks: true
    },
    welcomed: false,
    episodeUntil: 0,
    hero: { level: 1, xp: 0, points: 2, ranks: { strength: 0, durability: 0, health: 0, agility: 0, webs: 0, sense: 0 } },
    seenCine: [],
    abilities: []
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
        settings: { ...d.settings, ...parsed.settings ?? {} },
        hero: {
          ...d.hero,
          ...parsed.hero ?? {},
          ranks: { ...d.hero.ranks, ...parsed.hero?.ranks ?? {} }
        },
        seenCine: Array.isArray(parsed.seenCine) ? parsed.seenCine : [],
        abilities: Array.isArray(parsed.abilities) ? parsed.abilities : []
      };
      d.v = 2;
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
  if (!particles && ticks >= 20) {
    if (cmd(e, `effect @s ${id} ${Math.ceil(ticks / 20)} ${Math.max(0, Math.floor(amp))} true`)) return;
  }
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

// src/abilities.ts
var ABILITIES = [
  {
    id: "spidey:spider_phone",
    name: "Spider-Phone",
    color: "\xA7c",
    lock: ItemLockMode.inventory,
    lore: ["\xA7cSpider-OS", "\xA77Sagas \xB7 Upgrades \xB7 Moves \xB7 Wardrobe", "\xA77Rift travel \xB7 Settings"],
    owned: () => true
  },
  {
    id: "spidey:organic_webs",
    name: "Organic Webs",
    color: "\xA7d",
    lock: ItemLockMode.slot,
    revocable: true,
    lore: [
      "\xA7dAbility \xB7 organic webbing",
      "\xA77Hold use: swing \xB7 let go: fling",
      "\xA77Sneak + use: web-zip / web strike",
      "\xA77Use on an enemy: web them up",
      "\xA78No fluid needed. Raises DNA instability."
    ],
    owned: (d) => d.powers && d.hormone >= 2
  },
  {
    id: "spidey:web_gadgets",
    name: "Web Gadgets",
    color: "\xA7f",
    lock: ItemLockMode.slot,
    lore: ["\xA7fAbility \xB7 web gadgets", "\xA77Use: Web Bomb", "\xA77Sneak + use: Web Blossom", "\xA78Web Mastery shortens cooldowns."],
    owned: (d) => d.powers && (d.abilities.includes("spidey:web_gadgets") || d.done.includes(1))
  },
  {
    id: "spidey:symbiote_powers",
    name: "Symbiote Powers",
    color: "\xA78",
    lock: ItemLockMode.slot,
    lore: ["\xA78Ability \xB7 symbiote", "\xA77Use: Tendril Lash", "\xA77Sneak + use: Symbiote Surge", "\xA78Needs the symbiote bonded or the full suit."],
    owned: (d) => d.powers && (d.abilities.includes("spidey:symbiote_powers") || d.done.includes(2) || d.bonded)
  }
];
var HOTBAR_ORDER = [8, 7, 6, 5, 4, 3, 2, 1, 0];
function styled(a) {
  const it = new ItemStack(a.id, 1);
  it.lockMode = a.lock;
  it.keepOnDeath = true;
  safe(() => it.setLore(a.lore));
  return it;
}
function isLocked(it) {
  return !!it && it.lockMode !== ItemLockMode.none;
}
function firstEmpty(inv, from, to) {
  for (let i = from; i < to; i++) if (!inv.getItem(i)) return i;
  return -1;
}
function place(p, inv, a) {
  for (const i of HOTBAR_ORDER) {
    if (!inv.getItem(i)) {
      inv.setItem(i, styled(a));
      return true;
    }
  }
  const spare = firstEmpty(inv, 9, inv.size);
  if (a.lock === ItemLockMode.inventory && spare >= 0) {
    inv.setItem(spare, styled(a));
    return true;
  }
  for (const i of HOTBAR_ORDER) {
    const cur = inv.getItem(i);
    if (isLocked(cur)) continue;
    if (spare >= 0) inv.setItem(spare, cur);
    else if (cur) safe(() => p.dimension.spawnItem(cur, p.location));
    inv.setItem(i, styled(a));
    return true;
  }
  return false;
}
function ensureAbilities(p) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  if (!inv) return;
  const d = data(p);
  for (const a of ABILITIES) {
    const slots = [];
    for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === a.id) slots.push(i);
    if (!a.owned(d)) {
      if (a.revocable) for (const s of slots) inv.setItem(s, void 0);
      continue;
    }
    if (!slots.length) {
      if (!place(p, inv, a)) continue;
      if (!d.abilities.includes(a.id)) {
        d.abilities.push(a.id);
        save(p);
        if (a.id !== "spidey:spider_phone") announce(p, a);
      }
      continue;
    }
    if (!d.abilities.includes(a.id)) {
      d.abilities.push(a.id);
      save(p);
    }
    slots.sort((x, y) => (x < 9 ? 0 : 1) - (y < 9 ? 0 : 1) || y - x);
    const [keep, ...extra] = slots;
    for (const s of extra) inv.setItem(s, void 0);
    const it = inv.getItem(keep);
    if (it && (it.lockMode !== a.lock || !it.keepOnDeath)) inv.setItem(keep, styled(a));
  }
}
function announce(p, a) {
  psound(p, "spidey.levelup", 0.8, 1.2);
  title(p, `${a.color}\xA7l${a.name.toUpperCase()}`, "\xA77New ability \xB7 added to your hotbar", 60);
  tell(p, `\xA76New ability: ${a.color}${a.name}\xA7f. It's locked in your hotbar and stays with you, even when you die. \xA77${a.lore.slice(1).join(" \xB7 ")}`);
}
function grantAbility(p, id) {
  const d = data(p);
  const a = ABILITIES.find((x) => x.id === id);
  if (!a) return;
  if (!d.abilities.includes(id)) {
    const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
    let has = false;
    for (let i = 0; inv && i < inv.size; i++) if (inv.getItem(i)?.typeId === id) has = true;
    if (inv && !has && a.owned({ ...d, abilities: [...d.abilities, id] }) && place(p, inv, a)) {
      d.abilities.push(id);
      save(p);
      if (id !== "spidey:spider_phone") announce(p, a);
      return;
    }
    d.abilities.push(id);
    save(p);
  }
  ensureAbilities(p);
}

// src/bosses.ts
import { EntityDamageCause as EntityDamageCause2, system as system5, world as world3 } from "@minecraft/server";

// src/powers.ts
import {
  ButtonState,
  EntityDamageCause,
  GameMode,
  InputButton,
  system as system4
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

// src/pose.ts
import { system as system3 } from "@minecraft/server";
var POSE = "spidey.pose";
var ACT = "spidey.act";
var current = /* @__PURE__ */ new Map();
var AIR_STOP = "q.is_on_ground || q.is_in_water || q.is_riding";
function pose(p, name, stop = AIR_STOP, blendOut = 0.25) {
  const cur = current.get(p.id);
  if (cur?.name === name) return;
  current.set(p.id, { name, since: system3.currentTick });
  safe(() => p.playAnimation(`animation.spidey.player.${name}`, {
    controller: POSE,
    blendOutTime: blendOut,
    stopExpression: stop
  }));
}
function repose(p, name, stop = AIR_STOP, blendOut = 0.25) {
  current.delete(p.id);
  pose(p, name, stop, blendOut);
}
function clearPose(p) {
  if (!current.has(p.id)) return;
  current.delete(p.id);
  safe(() => p.playAnimation("animation.spidey.player.stop", { controller: POSE, blendOutTime: 0.2 }));
}
function poseName(p) {
  return current.get(p.id)?.name;
}
function poseAge(p) {
  const c = current.get(p.id);
  return c ? system3.currentTick - c.since : 9999;
}
function act(p, name, blendOut = 0.12) {
  safe(() => p.playAnimation(`animation.spidey.player.${name}`, { controller: ACT, blendOutTime: blendOut }));
}
function landed(p) {
  const c = current.get(p.id);
  if (!c) return;
  if (c.name.startsWith("land_")) {
    if (system3.currentTick - c.since > 20) current.delete(p.id);
    return;
  }
  current.delete(p.id);
}
function dropPose(id) {
  current.delete(id);
}

// src/stats.ts
var MAX_RANK = 10;
var MAX_LEVEL = 60;
var STATS = [
  {
    key: "strength",
    name: "Strength",
    color: "\xA7c",
    icon: "powers",
    desc: "Hit harder and send enemies flying.",
    perRank: "Powers give Strength I; Strength II/III/IV at ranks 3/6/9; +12% knockback and heavier finishers per rank"
  },
  {
    key: "durability",
    name: "Durability",
    color: "\xA76",
    icon: "check",
    desc: "Shrug off hits.",
    perRank: "Resistance at ranks 3/6/9, faster recovery"
  },
  {
    key: "health",
    name: "Health",
    color: "\xA7a",
    icon: "play",
    desc: "More hearts, then a healing factor.",
    perRank: "+1 heart per rank, regeneration from rank 7"
  },
  {
    key: "agility",
    name: "Agility",
    color: "\xA7b",
    icon: "stats",
    desc: "Faster running, swinging and climbing.",
    perRank: "+4% swing speed per rank, Speed at 4/8, Jump at 6"
  },
  {
    key: "webs",
    name: "Web Mastery",
    color: "\xA7f",
    icon: "sagas",
    desc: "Longer webs and quicker gadgets.",
    perRank: "+2 blocks web range, -6% gadget cooldowns per rank"
  },
  {
    key: "sense",
    name: "Spider-Sense",
    color: "\xA7e",
    icon: "guide",
    desc: "See danger coming.",
    perRank: "+1.5 blocks range, +4% dodge; enemy markers at 3, longer dodge window at 5"
  }
];
function xpToNext(level) {
  return 60 + level * 35;
}
function rank(d, key, symbiote3 = false) {
  const base = d.hero.ranks[key] ?? 0;
  if (!symbiote3) return base;
  const bonus = { strength: 4, durability: 4, health: 4, agility: 2, sense: 1 };
  return base + (bonus[key] ?? 0);
}
function addXp(p, amount, why) {
  if (amount <= 0) return;
  const d = data(p);
  if (!d.powers) return;
  const h = d.hero;
  if (h.level >= MAX_LEVEL) return;
  h.xp += Math.round(amount);
  let ups = 0;
  while (h.level < MAX_LEVEL && h.xp >= xpToNext(h.level)) {
    h.xp -= xpToNext(h.level);
    h.level++;
    h.points += h.level % 5 === 0 ? 3 : 2;
    ups++;
  }
  save(p);
  if (ups) levelUp(p, h);
  else if (why && amount >= 10) safe(() => p.onScreenDisplay.setActionBar(`\xA7e+${Math.round(amount)} Hero XP \xA77(${why})`));
}
function levelUp(p, h) {
  psound(p, "spidey.levelup", 1, 1);
  title(p, `\xA76\xA7lLEVEL ${h.level}`, `\xA7fYou have \xA7e${h.points}\xA7f stat point${h.points === 1 ? "" : "s"} \xB7 Spider-OS > Upgrades`, 60);
  particle(p.dimension, "spidey:gold", V.add(p.location, { x: 0, y: 0.2, z: 0 }));
}
function spend(p, key) {
  const d = data(p);
  const h = d.hero;
  if (h.points <= 0 || (h.ranks[key] ?? 0) >= MAX_RANK) return false;
  h.ranks[key] = (h.ranks[key] ?? 0) + 1;
  h.points--;
  save(p);
  psound(p, "spidey.levelup", 0.6, 1.4);
  return true;
}
function respec(p) {
  const d = data(p);
  const h = d.hero;
  let refund = 0;
  for (const k of Object.keys(h.ranks)) {
    refund += h.ranks[k];
    h.ranks[k] = 0;
  }
  h.points += refund;
  save(p);
}
function totalSpent(h) {
  return Object.values(h.ranks).reduce((a, b) => a + b, 0);
}
function strengthAmp(r) {
  if (r >= 12) return 4;
  if (r >= 9) return 3;
  if (r >= 6) return 2;
  if (r >= 3) return 1;
  return -1;
}
function resistAmp(r) {
  if (r >= 12) return 3;
  if (r >= 9) return 2;
  if (r >= 6) return 1;
  if (r >= 3) return 0;
  return -1;
}

// src/suits.ts
import { EquipmentSlot, ItemStack as ItemStack2 } from "@minecraft/server";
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
    name: "Symbiote Suit",
    color: "\xA78",
    blurb: "A living alien. Far stronger than anything built on Earth: it heals you, hardens on impact and hits like a truck. It also wants to stay, forever.",
    perks: [
      "Strength IV",
      "Resistance III",
      "Regeneration",
      "+4 Strength/Durability/Health ranks",
      "Speed II",
      "Jump Boost III",
      "+40% swing speed",
      "Tendril Lash & Symbiote Surge",
      "Builds symbiote corruption"
    ],
    speed: 1,
    jump: 2,
    strength: 3,
    resist: 2,
    swing: 1.4,
    dodge: 0.75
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
    const left = inv?.addItem(new ItemStack2(suitPieceId(suit, k), 1));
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
    eq.setEquipment(slot, new ItemStack2(suitPieceId(suit, k), 1));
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
    s = {
      crawl: false,
      wallRun: false,
      glide: false,
      slam: false,
      lastUse: -10,
      pressTick: -10,
      holdMode: false,
      nextHand: "r",
      senseCooldown: 0,
      lastAlert: -100,
      dodgeUntil: -1,
      invulnUntil: -1,
      fallSpeed: 0,
      airborne: 0,
      lastVel: V.zero(),
      focus: 0,
      bombReady: 0,
      blossomReady: 0,
      glideSound: 0,
      glideVel: V.zero(),
      holding: false,
      chainAt: 0,
      chainOrganic: false,
      markTick: 0,
      sneakSince: -1
    };
    states.set(p.id, s);
  }
  return s;
}
function dropState(id) {
  states.delete(id);
}
function markAlert(p) {
  state(p).lastAlert = system4.currentTick;
}
function addFocus(p, n) {
  const s = state(p);
  const before = s.focus;
  s.focus = clamp(s.focus + n, 0, 100);
  if (before < 100 && s.focus >= 100) {
    psound(p, "spidey.combo", 0.8, 1.2);
    particle(p.dimension, "spidey:focus", p.location);
    actionbar(p, "\xA76\xA7lFOCUS FULL \xA7r\xA77- sneak + hit a weakened enemy for a Takedown");
    s.lastAlert = system4.currentTick;
  }
}
function symbiote(p, d) {
  return d.bonded || worn(p).full === "black";
}
function setVelocity(p, v) {
  try {
    const mode = wdata().kbMode;
    if (mode === "add") {
      const cur = p.getVelocity();
      p.applyKnockback({ x: v.x - cur.x, z: v.z - cur.z }, v.y - cur.y);
    } else if (mode === "half") {
      const cur = p.getVelocity();
      const y = v.y > 0 ? v.y - Math.min(0, cur.y) * 0.5 : v.y - cur.y * 0.5;
      p.applyKnockback({ x: v.x, z: v.z }, y);
    } else {
      p.applyKnockback({ x: v.x, z: v.z }, v.y);
    }
  } catch {
  }
}
function predictHalfY(prev, cmd2) {
  return cmd2 > 0 ? Math.min(prev * 0.5 + cmd2, cmd2) : prev * 0.5 + cmd2;
}
function rightOf(yaw) {
  const r = yaw * Math.PI / 180;
  return { x: -Math.cos(r), y: 0, z: -Math.sin(r) };
}
function handPos(p, h = "r") {
  const yaw = p.getRotation().y;
  const side2 = V.mul(rightOf(yaw), h === "r" ? 0.38 : -0.38);
  return V.add(V.add(p.location, { x: 0, y: 1.42, z: 0 }), V.add(side2, V.mul(yawDir(yaw), 0.12)));
}
function webParticle(p) {
  return symbiote(p, data(p)) ? "spidey:web_dot_dark" : "spidey:web_dot";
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
  if (Math.random() < rank(d, "webs") * 0.05) return;
  if (dur.damage + 1 >= dur.maxDurability) {
    inv.setItem(slot, void 0);
    psound(p, "random.break");
    actionbar(p, "\xA7cYour web shooters are out of fluid! \xA77Craft new ones or repair with Web Fluid.");
    return;
  }
  dur.damage = dur.damage + 1;
  inv.setItem(slot, it);
}
function webPress(p, item, source) {
  const s = state(p);
  const now = system4.currentTick;
  if (source === "start") {
    s.holdMode = true;
    s.holding = true;
    if (s.swing && s.swing.ticks <= 3) s.swing.held = true;
  }
  if (now - s.pressTick <= 3) return;
  s.pressTick = now;
  const d = data(p);
  if (!canUseWebs(p, d)) return;
  const organic = item.typeId === "spidey:organic_webs";
  if (s.swing) {
    release(p, true);
    return;
  }
  const target = lookTarget(p, 26 + rank(d, "webs") * 2);
  if (p.isSneaking) {
    if (target) webStrike(p, target, organic, d);
    else zip(p, organic, d);
    return;
  }
  if (target) {
    if (webbedLevel(target) >= 3) yank(p, target, organic, d);
    else webShot(p, target, organic, d);
    return;
  }
  attach(p, organic, d, source === "start" || s.holdMode);
}
function webRelease(p) {
  const s = state(p);
  s.holding = false;
  s.chainAt = 0;
  const sw = s.swing;
  if (sw && sw.held && sw.ticks >= 7) release(p, true);
}
function useWebTool(p, item) {
  state(p).pressTick = -10;
  webPress(p, item, "use");
}
function lookTarget(p, range) {
  const hits = safe(() => p.getEntitiesFromViewDirection({ maxDistance: range }), []) ?? [];
  return hits.map((h) => h.entity).find((e) => valid(e) && isShootable(e));
}
function isShootable(e) {
  if (e.typeId === "minecraft:item" || e.typeId === "minecraft:xp_orb") return false;
  if (safe(() => e.matches({ families: ["inanimate"] }), false)) return false;
  if (e.typeId === "minecraft:player") return false;
  return !!safe(() => e.getComponent("minecraft:health"));
}
function isBoss(e) {
  return safe(() => e.matches({ families: ["spidey_boss"] }), false) === true;
}
var webbed = /* @__PURE__ */ new Map();
function webbedLevel(e) {
  const w = webbed.get(e.id);
  return w && w.until > system4.currentTick ? w.n : 0;
}
function webEntity(e, levels, by) {
  const now = system4.currentTick;
  const cur = webbedLevel(e);
  const n = Math.min(3, cur + levels);
  webbed.set(e.id, { n, until: now + 140 });
  const boss = isBoss(e);
  if (boss) {
    effect(e, "slowness", 50, n >= 3 ? 2 : 1, true);
    return n;
  }
  effect(e, "slowness", 80 + n * 20, [1, 2, 4, 7][n], true);
  if (n >= 2) effect(e, "weakness", 120, 0, true);
  if (n >= 3) {
    particle(e.dimension, "spidey:wrap", e.location);
    sound(e.dimension, "spidey.wrap", e.location, 0.9, rand(0.9, 1.1));
    const feet = V.floor(e.location);
    const b = safe(() => e.dimension.getBlock(feet));
    if (b && b.isAir && e.typeId !== "minecraft:player") {
      safe(() => b.setType("minecraft:web"));
      system4.runTimeout(() => {
        const bb = safe(() => e.dimension.getBlock(feet));
        if (bb?.typeId === "minecraft:web") safe(() => bb.setType("minecraft:air"));
      }, 80);
    }
    if (by) {
      actionbar(by, "\xA7fWEBBED UP! \xA77Use your webs on them again to \xA7eyank\xA77 them.");
      addFocus(by, 8);
    }
  }
  return n;
}
function webShot(p, target, organic, d) {
  const s = state(p);
  const h = s.nextHand;
  s.nextHand = h === "r" ? "l" : "r";
  const from = handPos(p, h);
  const aim = V.norm(V.sub(V.add(target.location, { x: 0, y: 0.9, z: 0 }), from));
  const ball = safe(() => p.dimension.spawnEntity("spidey:web_ball", V.add(from, V.mul(aim, 0.8))));
  if (!ball) return;
  const proj = safe(() => ball.getComponent("minecraft:projectile"));
  if (proj) {
    proj.owner = p;
    proj.shoot(V.mul(aim, 2.6 + rank(d, "webs") * 0.08), { uncertainty: 0 });
  }
  sound(p.dimension, "spidey.thwip", from, 0.9, rand(1.1, 1.3));
  act(p, h === "r" ? "thwip_r" : "thwip_l");
  spendWeb(p, organic, d);
  save(p);
}
var bombs = /* @__PURE__ */ new Set();
function onWebBallHit(ballId, owner, dim, hit, at) {
  const p = owner && safe(() => owner.typeId) === "minecraft:player" ? owner : void 0;
  if (bombs.delete(ballId)) {
    bombBurst(dim, at, p);
    return;
  }
  particle(dim, "spidey:web_splat", at);
  if (!hit || !valid(hit)) return;
  webEntity(hit, 1, p);
}
function yank(p, target, organic, d) {
  const from = handPos(p, "r");
  line(p.dimension, webParticle(p), from, V.add(target.location, { x: 0, y: 1, z: 0 }), 0.4, 60);
  act(p, "yank");
  sound(p.dimension, "spidey.zip", p.location, 1, 1.3);
  const to = V.norm(V.sub(p.location, target.location));
  safe(() => target.applyKnockback({ x: to.x * 1.6, z: to.z * 1.6 }, 0.55));
  webbed.delete(target.id);
  spendWeb(p, organic, d);
  system4.runTimeout(() => {
    if (!valid(target) || !valid(p)) return;
    const dmg = 6 + rank(d, "strength") * 0.8 + (symbiote(p, d) ? 6 : 0);
    safe(() => target.applyKnockback({ x: 0, z: 0 }, -1.4));
    safe(() => target.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
    particle(target.dimension, "spidey:shockwave", target.location);
    particle(target.dimension, "spidey:hit_spark", V.add(target.location, { x: 0, y: 0.8, z: 0 }));
    sound(target.dimension, "spidey.heavy_impact", target.location, 0.8, 1.2);
    addFocus(p, 12);
    addXp(p, 4);
  }, 9);
}
function webStrike(p, target, organic, d) {
  const s = state(p);
  s.zip = { target: V.add(target.location, { x: 0, y: 1, z: 0 }), ticks: 0, organic, strike: target.id };
  s.swing = void 0;
  s.glide = false;
  s.crawl = false;
  line(p.dimension, webParticle(p), handPos(p, "r"), s.zip.target, 0.45, 80);
  particle(p.dimension, "spidey:web_splat", s.zip.target);
  sound(p.dimension, "spidey.zip", p.location, 1, rand(1.1, 1.25));
  act(p, "thwip_both");
  repose(p, "zip", "q.is_in_water");
  spendWeb(p, organic, d);
  save(p);
}
function findAnchor(p, d, h) {
  const head = p.getHeadLocation();
  const view = p.getViewDirection();
  const yaw = p.getRotation().y;
  const vel = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  const hv = { x: vel.x, y: 0, z: vel.z };
  const look = yawDir(yaw);
  const fwd = V.len(hv) > 0.25 ? V.norm(V.add(V.mul(look, 0.65), V.mul(V.norm(hv), 0.35))) : look;
  const side2 = V.mul(rightOf(yaw), h === "r" ? 1 : -1);
  const range = 44 + rank(d, "webs") * 2;
  const ray = (dir) => safe(() => p.dimension.getBlockFromRay(head, dir, {
    maxDistance: range,
    includeLiquidBlocks: false,
    includePassableBlocks: false
  }));
  const ok = (pos) => pos.y >= head.y + 3 && V.dist(pos, head) >= 6;
  if (view.y > 0.15) {
    const hit = ray(view);
    if (hit) {
      const pos = V.add(hit.block.location, hit.faceLocation);
      if (ok(pos)) return { pos, pivot: pos, sky: false };
    }
  }
  let best;
  let bestScore = -1e9;
  for (const pitch of [55, 45, 65, 35, 75]) {
    const pr = pitch * Math.PI / 180;
    for (const yo of [8, 26, -10, 44, -28]) {
      const base = V.add(V.mul(fwd, Math.cos(pr)), { x: 0, y: Math.sin(pr), z: 0 });
      const dir = V.norm(V.add(base, V.mul(side2, Math.tan(yo * Math.PI / 180) * Math.cos(pr))));
      const hit = ray(dir);
      if (!hit) continue;
      const pos = V.add(hit.block.location, hit.faceLocation);
      if (!ok(pos)) continue;
      const rel = V.sub(pos, head);
      const ahead = V.dot(rel, fwd);
      if (ahead < 1) continue;
      const height = rel.y;
      const score = -Math.abs(height - 15) * 0.6 - Math.abs(ahead - 11) * 0.45 + (V.dot(rel, side2) > 0 ? 2 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = pos;
      }
    }
  }
  if (best) {
    const rel = V.sub(best, head);
    const ahead = V.dot(rel, fwd);
    const lat = V.sub({ x: rel.x, y: 0, z: rel.z }, V.mul(fwd, ahead));
    return { pos: best, pivot: V.sub(best, V.mul(lat, 0.7)), sky: false };
  }
  if (!d.settings.skyAnchor) return void 0;
  const sky = V.add(head, V.add(V.mul(fwd, 13), V.add({ x: 0, y: 17, z: 0 }, V.mul(side2, 3))));
  return { pos: sky, pivot: sky, sky: true };
}
function attach(p, organic, d, held) {
  const s = state(p);
  const h = s.nextHand;
  const a = findAnchor(p, d, h);
  if (!a) {
    actionbar(p, "\xA77Nothing to swing from... look at a building.");
    return;
  }
  s.nextHand = h === "r" ? "l" : "r";
  const from = V.add(p.location, { x: 0, y: 1, z: 0 });
  const cur = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  let vel = { ...cur };
  const look = yawDir(p.getRotation().y);
  let groundY = p.isOnGround ? p.location.y : void 0;
  if (groundY === void 0) {
    const below = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
      maxDistance: 64,
      includePassableBlocks: false,
      includeLiquidBlocks: true
    }));
    if (below) groundY = below.block.location.y + 1;
  }
  const maxLen = groundY === void 0 ? 999 : Math.max(5, a.pivot.y - groundY - 2.6);
  const ground = p.isOnGround;
  if (ground) {
    const toA = { x: a.pivot.x - p.location.x, y: 0, z: a.pivot.z - p.location.z };
    const dir = V.norm(V.add(V.mul(V.norm(toA), 0.6), V.mul(look, 0.4)));
    vel = { x: cur.x * 0.5 + dir.x * 0.42, y: 0.95, z: cur.z * 0.5 + dir.z * 0.42 };
    setVelocity(p, vel);
  } else if (Math.hypot(cur.x, cur.z) < 0.3) {
    vel = { x: cur.x + look.x * 0.25, y: cur.y, z: cur.z + look.z * 0.25 };
  }
  s.swing = {
    anchor: a.pivot,
    hit: a.pos,
    len: Math.max(4, Math.min(maxLen, V.dist(from, a.pivot) * 0.97)),
    vel,
    last: from,
    ticks: 0,
    hand: h,
    sky: a.sky,
    organic,
    traveled: 0,
    prevMeasured: V.zero(),
    calib: { set: 0, add: 0, half: 0, n: 0 },
    held,
    engaged: !ground,
    maxLen,
    stuck: 0,
    dropped: false,
    rising: false
  };
  s.zip = void 0;
  s.crawl = false;
  s.glide = false;
  s.slam = false;
  line(p.dimension, webParticle(p), handPos(p, h), a.pos, 0.5, 100);
  if (!a.sky) particle(p.dimension, "spidey:web_splat", a.pos);
  sound(p.dimension, "spidey.thwip", p.location, 1, rand(0.9, 1.1));
  sound(p.dimension, "spidey.swing", p.location, 0.6, rand(0.9, 1.1));
  repose(p, h === "r" ? "swing_r" : "swing_l", "q.is_in_water");
  act(p, h === "r" ? "thwip_r" : "thwip_l");
  spendWeb(p, organic, d);
  save(p);
}
var RELEASES = ["release_front", "release_back", "release_spin", "release_side"];
function release(p, fling, chain = false) {
  const s = state(p);
  const sw = s.swing;
  if (!sw) return;
  s.swing = void 0;
  if (chain && s.holding) {
    s.chainAt = system4.currentTick + 5;
    s.chainOrganic = sw.organic;
  }
  const d = data(p);
  if (fling && sw.ticks > 4) {
    const v = sw.vel;
    const hs = Math.hypot(v.x, v.z);
    const h = hs > 0.01 ? { x: v.x / hs, y: 0, z: v.z / hs } : yawDir(p.getRotation().y);
    const up = 0.36 + rank(d, "agility") * 0.015;
    const nv = V.clampLen({ x: v.x + h.x * 0.22, y: Math.max(v.y, -0.1) + up, z: v.z + h.z * 0.22 }, 2);
    setVelocity(p, nv);
    sound(p.dimension, "spidey.whoosh", p.location, 0.7, rand(0.9, 1.2));
    if (d.settings.tricks && hs > 0.55) repose(p, pick(RELEASES));
    else repose(p, "release_front");
  } else if (!p.isOnGround) {
    repose(p, "fall");
  } else {
    clearPose(p);
  }
  const meters = Math.round(sw.traveled);
  if (meters > 0) {
    d.stats.swing += meters;
    progress(p, "swing", meters);
    addXp(p, meters / 12);
    save(p);
  }
}
var GRAVITY = 0.08;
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
  const boost = (suit?.swing ?? 1) * (1 + rank(d, "agility", symbiote(p, d)) * 0.04) * (d.hormone >= 3 ? 1.05 : 1);
  let v = { ...sw.vel };
  v.y -= GRAVITY;
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const yaw = p.getRotation().y;
  const look = yawDir(yaw);
  const left = { x: look.z, y: 0, z: -look.x };
  const hs = Math.hypot(v.x, v.z);
  if (hs > 0.05) {
    const curA = Math.atan2(v.z, v.x);
    const want = Math.atan2(look.z, look.x);
    let diff = want - curA;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const maxTurn = (mv.y > 0.2 ? 4 : 2) * Math.PI / 180;
    const a = curA + clamp(diff, -maxTurn, maxTurn);
    v.x = Math.cos(a) * hs;
    v.z = Math.sin(a) * hs;
  }
  const toAnchor = V.sub(sw.anchor, pos);
  const below = toAnchor.y > sw.len * 0.55;
  v = V.add(v, V.mul(look, (below ? 0.034 : 0.012) * boost * (mv.y > 0.2 ? 1 : 0.35)));
  v = V.add(v, V.mul(left, mv.x * 0.022));
  const jump = safe(() => p.inputInfo.getButtonState(InputButton.Jump)) === ButtonState.Pressed;
  if (jump) sw.len = Math.max(4, sw.len - 0.35);
  const off = V.sub(pos, sw.anchor);
  const dist = V.len(off);
  const r = V.mul(off, 1 / (dist || 1));
  if (!sw.engaged && (v.y <= 0.05 || sw.ticks > 18)) {
    sw.engaged = true;
    sw.len = Math.max(4, Math.min(dist, sw.maxLen));
    sound(p.dimension, "spidey.swing", p.location, 0.5, 1.2);
  }
  const next = V.dist(V.add(pos, v), sw.anchor);
  if (sw.engaged && next > sw.len) {
    const vr = V.dot(v, r);
    if (vr > 0) v = V.sub(v, V.mul(r, vr));
    if (dist > sw.len) v = V.sub(v, V.mul(r, Math.min(0.3, (dist - sw.len) * 0.5)));
  }
  v = V.clampLen(V.mul(v, 0.997), Math.min(2.3, 1.5 * boost));
  sw.vel = v;
  sw.lastCmd = v;
  setVelocity(p, v);
  line(p.dimension, webParticle(p), handPos(p, sw.hand), sw.hit, 0.6, 70);
  if (sw.ticks % 3 === 0 && V.len(v) > 1) particle(p.dimension, "spidey:trail", handPos(p, sw.hand === "r" ? "l" : "r"));
  if (sw.engaged && sw.ticks > 12 && Math.hypot(measured.x, measured.z) < 0.07 && wallDir(p, look)) sw.stuck++;
  else sw.stuck = 0;
  if (sw.stuck >= 6) {
    release(p, false);
    return;
  }
  const tooFar = dist > 72;
  const landedNow = p.isOnGround && sw.ticks > 6;
  if (tooFar || landedNow || p.isInWater || sw.ticks > 220) {
    release(p, !landedNow && !p.isInWater);
    return;
  }
  if (sw.engaged) {
    if (v.y < -0.15) sw.dropped = true;
    if (sw.dropped && v.y > 0.1) sw.rising = true;
    const cosA = (sw.anchor.y - pos.y) / (dist || 1);
    const farSide = off.x * v.x + off.z * v.z > 0;
    if (sw.rising && farSide && (cosA < 0.74 || v.y <= 0.04)) {
      release(p, true, true);
      return;
    }
  }
  if (sw.engaged && pos.y > sw.anchor.y - 1 && v.y > 0 && sw.ticks > 10) release(p, true, true);
}
function calibrate(sw, measured) {
  const w = wdata();
  if (w.kbMode || !sw.lastCmd || sw.ticks < 4) {
    sw.prevMeasured = measured;
    return;
  }
  if (V.len(measured) > 3.2) {
    w.kbMode = "add";
    wsave();
    console.warn("[spidey] knockback model calibrated: add (runaway)");
    return;
  }
  const c = sw.lastCmd;
  const u = sw.prevMeasured;
  sw.calib.set += V.len(V.sub(measured, c));
  sw.calib.add += V.len(V.sub(measured, V.add(u, c)));
  sw.calib.half += V.len(V.sub(measured, { x: c.x, y: predictHalfY(u.y, c.y), z: c.z }));
  sw.calib.n++;
  sw.prevMeasured = measured;
  if (sw.calib.n < 8) return;
  const errs = [["set", sw.calib.set], ["add", sw.calib.add], ["half", sw.calib.half]];
  errs.sort((a, b) => a[1] - b[1]);
  if (errs[0][1] > errs[1][1] * 0.6) {
    sw.calib = { set: 0, add: 0, half: 0, n: 0 };
    return;
  }
  w.kbMode = errs[0][0];
  wsave();
  console.warn(`[spidey] knockback model calibrated: ${w.kbMode} (${errs.map(([k, e]) => `${k} err ${e.toFixed(2)}`).join(", ")})`);
}
function zip(p, organic, d) {
  const head = p.getHeadLocation();
  const hit = safe(() => p.dimension.getBlockFromRay(head, p.getViewDirection(), {
    maxDistance: 44 + rank(d, "webs") * 2,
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
  s.glide = false;
  s.crawl = false;
  line(p.dimension, webParticle(p), handPos(p, "r"), target, 0.5, 100);
  particle(p.dimension, "spidey:web_splat", target);
  sound(p.dimension, "spidey.zip", p.location, 1, rand(0.95, 1.1));
  act(p, "thwip_both");
  repose(p, "zip", "q.is_in_water");
  d.stats.zips++;
  progress(p, "zip");
  spendWeb(p, organic, d);
  save(p);
}
function tickZip(p, s, d) {
  const z = s.zip;
  z.ticks++;
  let strikeTarget;
  if (z.strike) {
    strikeTarget = safe(() => p.dimension.getEntities({ location: z.target, maxDistance: 12 }).find((e) => e.id === z.strike));
    if (!valid(strikeTarget)) {
      s.zip = void 0;
      return;
    }
    z.target = V.add(strikeTarget.location, { x: 0, y: 1, z: 0 });
  }
  const pos = V.add(p.location, { x: 0, y: 0.9, z: 0 });
  const to = V.sub(z.target, pos);
  const dist = V.len(to);
  line(p.dimension, webParticle(p), handPos(p, "r"), z.target, 0.6, 70);
  const look = yawDir(p.getRotation().y);
  if (strikeTarget && dist < 2.4) {
    s.zip = void 0;
    strikeHit(p, strikeTarget, d, V.norm(to));
    return;
  }
  if (dist < 1.8 || z.ticks > 40 || p.isInWater) {
    s.zip = void 0;
    if (z.strike || p.isInWater) return;
    setVelocity(p, { x: look.x * 0.38, y: 0.95 + rank(d, "agility") * 0.02, z: look.z * 0.38 });
    sound(p.dimension, "spidey.whoosh", p.location, 0.8, 1.1);
    repose(p, d.settings.tricks ? pick(["release_front", "release_spin"]) : "release_front");
    return;
  }
  const v = V.mul(V.norm(to), Math.min(z.strike ? 1.9 : 1.6, 0.6 + z.ticks * 0.14));
  setVelocity(p, v);
}
function strikeHit(p, target, d, dir) {
  const sym = symbiote(p, d);
  const dmg = 5 + rank(d, "strength", sym) * 0.8 + (sym ? 4 : 0);
  const kb = 1.2 * (1 + rank(d, "strength", sym) * 0.12);
  act(p, "web_strike");
  safe(() => target.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
  safe(() => target.applyKnockback({ x: dir.x * kb, z: dir.z * kb }, 0.45));
  particle(p.dimension, sym ? "spidey:hit_spark_dark" : "spidey:hit_spark", V.add(target.location, { x: 0, y: 1, z: 0 }));
  sound(p.dimension, "spidey.kick_hit", target.location, 1, rand(0.9, 1.1));
  setVelocity(p, { x: -dir.x * 0.3, y: 0.5, z: -dir.z * 0.3 });
  addFocus(p, 10);
  addXp(p, 3);
}
function useGadget(p) {
  const d = data(p);
  if (!canUseWebs(p, d)) return;
  const s = state(p);
  const now = system4.currentTick;
  const cdScale = 1 - rank(d, "webs") * 0.06;
  if (p.isSneaking) {
    if (now < s.blossomReady) {
      actionbar(p, `\xA77Web Blossom recharging: \xA7f${Math.ceil((s.blossomReady - now) / 20)}s`);
      return;
    }
    s.blossomReady = now + Math.round(240 * cdScale);
    blossom(p, d);
    return;
  }
  if (now < s.bombReady) {
    actionbar(p, `\xA77Web Bomb recharging: \xA7f${Math.ceil((s.bombReady - now) / 20)}s`);
    return;
  }
  s.bombReady = now + Math.round(100 * cdScale);
  const from = handPos(p, "r");
  const aim = p.getViewDirection();
  const ball = safe(() => p.dimension.spawnEntity("spidey:web_ball", V.add(from, V.mul(aim, 0.8))));
  if (!ball) return;
  bombs.add(ball.id);
  if (bombs.size > 64) bombs.delete(bombs.values().next().value);
  const proj = safe(() => ball.getComponent("minecraft:projectile"));
  if (proj) {
    proj.owner = p;
    proj.shoot(V.mul(V.norm(V.add(aim, { x: 0, y: 0.12, z: 0 })), 1.7), { uncertainty: 0 });
  }
  act(p, "throw");
  sound(p.dimension, "spidey.thwip", from, 1, 0.7);
}
var NOT_TARGETS = /* @__PURE__ */ new Set([
  "spidey:altered_spider",
  "spidey:incursion_rift",
  "spidey:incursion_planet",
  "spidey:echo_fragment",
  "spidey:meteor",
  "spidey:web_ball",
  "spidey:bullet",
  "spidey:symbiote"
]);
function hostilesNear(p, at, r) {
  const list = safe(() => p.dimension.getEntities({ location: at, maxDistance: r }), []) ?? [];
  return list.filter((e) => e.id !== p.id && valid(e) && !NOT_TARGETS.has(e.typeId) && isShootable(e) && (safe(() => e.matches({ families: ["monster"] }), false) || isBoss(e) || e.typeId.startsWith("spidey:")));
}
function bombBurst(dim, at, p) {
  particle(dim, "spidey:web_burst", at);
  particle(dim, "spidey:wrap", at);
  sound(dim, "spidey.web_bomb", at, 1.2, rand(0.9, 1.1));
  if (!p) return;
  for (const e of hostilesNear(p, at, 4.5)) {
    webEntity(e, 3, p);
    safe(() => e.applyDamage(3, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
  }
  addXp(p, 2);
}
function blossom(p, d) {
  setVelocity(p, { x: 0, y: 0.6, z: 0 });
  act(p, "blossom");
  sound(p.dimension, "spidey.blossom", p.location, 1, 1);
  system4.runTimeout(() => {
    if (!valid(p)) return;
    const c = V.add(p.location, { x: 0, y: 1, z: 0 });
    particle(p.dimension, "spidey:web_burst", c);
    for (const e of hostilesNear(p, c, 8 + rank(d, "webs") * 0.4)) {
      line(p.dimension, webParticle(p), c, V.add(e.location, { x: 0, y: 1, z: 0 }), 0.5, 40);
      webEntity(e, 3, p);
      safe(() => e.applyDamage(4, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
    }
    addFocus(p, 10);
    addXp(p, 3);
  }, 7);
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
      setVelocity(p, { x: f.x * 0.32, y: 0.48, z: f.z * 0.32 });
      if (d.settings.tricks) repose(p, "release_front");
    }
    return;
  }
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const facing = V.dot(f, wall) > 0.45;
  if (!s.crawl) {
    const start = facing && mv.y > 0.5 || !p.isOnGround && d.settings.cling && s.airborne > 3 && !s.slam;
    if (!start) return;
    s.crawl = true;
    s.glide = false;
    const hv = Math.hypot(s.lastVel.x, s.lastVel.z);
    s.wallRun = facing && (hv > 0.2 || p.isSprinting);
  }
  const agi = rank(d, "agility", symbiote(p, d));
  const climb = (s.wallRun ? 0.42 : 0.24) + (d.hormone >= 3 ? 0.06 : 0) + agi * 0.012;
  const jump = safe(() => p.inputInfo.getButtonState(InputButton.Jump)) === ButtonState.Pressed;
  let vy = 0;
  if (facing && mv.y > 0.3) vy = climb;
  else if (!facing && mv.y > 0.3) vy = climb * 0.8;
  else if (mv.y < -0.3) vy = -0.22;
  if (vy <= 0) s.wallRun = false;
  if (jump && facing) {
    stopCrawl(p, s);
    setVelocity(p, { x: -wall.x * 0.65, y: 0.65, z: -wall.z * 0.65 });
    if (d.settings.tricks) repose(p, "release_back");
    return;
  }
  const left = { x: f.z, y: 0, z: -f.x };
  const lat = V.mul(left, mv.x * 0.16);
  setVelocity(p, { x: wall.x * 0.05 + lat.x, y: vy, z: wall.z * 0.05 + lat.z });
  if (vy <= 0) effect(p, "slow_falling", 4, 0);
  if (s.wallRun && system4.currentTick % 6 === 0) sound(p.dimension, "step.stone", p.location, 0.4, 1.4);
}
function stopCrawl(p, s) {
  s.crawl = false;
  s.wallRun = false;
  clearPose(p);
}
function startGlide(p, s) {
  s.glide = true;
  s.crawl = false;
  const cur = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  s.glideVel = { x: cur.x, y: clamp(cur.y, -0.6, 0.2), z: cur.z };
  repose(p, "glide");
  sound(p.dimension, "spidey.thwip", p.location, 0.6, 0.8);
  actionbar(p, "\xA7fWEB WINGS \xA77(look down to dive, jump/sneak to fold)");
  s.lastAlert = system4.currentTick;
}
function stopGlide(p, s) {
  if (!s.glide) return;
  s.glide = false;
  if (!p.isOnGround) repose(p, "fall");
}
function tickGlide(p, s, d) {
  if (p.isOnGround || p.isInWater || s.swing || s.zip || s.crawl) {
    s.glide = false;
    return;
  }
  const measured = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  if (Math.abs(measured.y) > 2.5) {
    stopGlide(p, s);
    return;
  }
  const view = p.getViewDirection();
  const f = yawDir(p.getRotation().y);
  const dive = clamp(-view.y, -0.5, 0.85);
  const speed = 0.6 + rank(d, "agility", symbiote(p, d)) * 0.02 + Math.max(0, dive) * 0.55;
  const g = s.glideVel;
  const hx = measured.x + (f.x * speed - measured.x) * 0.12;
  const hz = measured.z + (f.z * speed - measured.z) * 0.12;
  const wantY = -0.09 - Math.max(0, dive) * 0.5 + Math.max(0, -dive) * 0.1;
  const vy = clamp(g.y + (wantY - g.y) * 0.2, -0.6, 0.2);
  s.glideVel = { x: hx, y: vy, z: hz };
  setVelocity(p, s.glideVel);
  if (system4.currentTick % 2 === 0) {
    particle(p.dimension, "spidey:trail", handPos(p, "r"));
    particle(p.dimension, "spidey:trail", handPos(p, "l"));
  }
  if (system4.currentTick >= s.glideSound) {
    s.glideSound = system4.currentTick + 28;
    psound(p, "spidey.glide", 0.6, 1);
  }
}
function startSlam(p, s) {
  s.slam = true;
  s.glide = false;
  const cur = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  setVelocity(p, { x: cur.x * 0.2, y: -2.2, z: cur.z * 0.2 });
  act(p, "slam");
  sound(p.dimension, "spidey.whoosh", p.location, 1, 0.7);
}
function slamImpact(p, d) {
  const sym = symbiote(p, d);
  const r = 4.5 + (sym ? 1.5 : 0);
  particle(p.dimension, sym ? "spidey:shockwave_dark" : "spidey:shockwave", p.location);
  sound(p.dimension, "spidey.heavy_impact", p.location, 1.2, 0.9);
  cmd(p, "camerashake add @s 0.35 0.35 positional");
  const dmg = 6 + rank(d, "strength", sym) * 0.7 + (sym ? 5 : 0);
  for (const e of hostilesNear(p, p.location, r)) {
    const out = V.norm(V.sub(e.location, p.location));
    safe(() => e.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
    safe(() => e.applyKnockback({ x: out.x * 1.1, z: out.z * 1.1 }, 0.55));
  }
  addFocus(p, 10);
}
function onButton(p, button, st2) {
  const s = state(p);
  const now = system4.currentTick;
  if (button === InputButton.Sneak) s.sneakSince = st2 === ButtonState.Pressed ? now : -1;
  if (st2 !== ButtonState.Pressed) return;
  const d = data(p);
  if (!d.powers) return;
  if (button === InputButton.Jump) {
    if (now <= s.dodgeUntil && !s.swing) {
      perfectDodge(p, s, d);
      return;
    }
    if (p.isOnGround && s.sneakSince >= 0 && now - s.sneakSince >= 12 && !s.crawl) {
      superLeap(p, s, d);
      return;
    }
    if (s.swing || s.zip || s.crawl || p.isOnGround || p.isInWater) return;
    if (s.glide) stopGlide(p, s);
    else if (s.airborne >= 5) startGlide(p, s);
    return;
  }
  if (button === InputButton.Sneak) {
    if (s.swing) {
      release(p, false);
      return;
    }
    if (s.glide) {
      stopGlide(p, s);
      return;
    }
    if (!p.isOnGround && !s.crawl && !s.zip && !s.slam && s.airborne >= 6) {
      const below = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
        maxDistance: 3,
        includePassableBlocks: false
      }));
      if (!below) startSlam(p, s);
    }
  }
}
function superLeap(p, s, d) {
  s.sneakSince = -1;
  const sym = symbiote(p, d);
  const f = yawDir(p.getRotation().y);
  const power = 1.15 + rank(d, "strength", sym) * 0.025 + rank(d, "agility", sym) * 0.02;
  system4.runTimeout(() => {
    if (!valid(p)) return;
    setVelocity(p, { x: f.x * 0.55, y: power, z: f.z * 0.55 });
    particle(p.dimension, sym ? "spidey:shockwave_dark" : "spidey:shockwave", p.location);
    sound(p.dimension, "spidey.whoosh", p.location, 0.9, 0.8);
    repose(p, d.settings.tricks ? "release_spin" : "release_front");
  }, 1);
}
function perfectDodge(p, s, d) {
  s.dodgeUntil = -1;
  const from = s.dodgeFrom ?? V.add(p.location, V.mul(yawDir(p.getRotation().y), 3));
  const away = V.norm({ x: p.location.x - from.x, y: 0, z: p.location.z - from.z });
  const side2 = Math.random() < 0.5 ? 1 : -1;
  const perp = { x: -away.z * side2, y: 0, z: away.x * side2 };
  const dir = V.norm(V.add(V.mul(perp, 0.8), V.mul(away, 0.5)));
  setVelocity(p, { x: dir.x * 0.8, y: 0.34, z: dir.z * 0.8 });
  s.invulnUntil = system4.currentTick + 14;
  act(p, side2 > 0 ? "dodge_l" : "dodge_r");
  sound(p.dimension, "spidey.dodge", p.location, 1, rand(0.95, 1.1));
  actionbar(p, "\xA7b\xA7lPERFECT DODGE");
  s.lastAlert = system4.currentTick;
  d.stats.dodges++;
  addFocus(p, 20);
  addXp(p, 5);
  save(p);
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
function direction(p, at) {
  const to = V.sub(at, p.location);
  const ang = (Math.atan2(-to.x, to.z) * 180 / Math.PI - p.getRotation().y + 540) % 360 - 180;
  return Math.abs(ang) < 35 ? "\u25B2 AHEAD" : Math.abs(ang) > 145 ? "\u25BC BEHIND" : ang > 0 ? "\u25B6 RIGHT" : "\u25C0 LEFT";
}
function tickSense(p, s, d) {
  if (!d.settings.sense) return;
  const now = system4.currentTick;
  const sym = symbiote(p, d);
  const sr = rank(d, "sense", sym);
  const radius = 10 + sr * 1.5 + (d.hormone >= 2 ? 4 : 0);
  const near = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: radius }), []) ?? [];
  let danger;
  let projectile = false;
  const hostiles = [];
  for (const e of near) {
    if (e.id === p.id || !valid(e)) continue;
    if (THREAT_PROJECTILES.has(e.typeId)) {
      const v = safe(() => e.getVelocity(), V.zero()) ?? V.zero();
      const to = V.norm(V.sub(p.location, e.location));
      if (V.len(v) > 0.2 && V.dot(V.norm(v), to) > 0.75) {
        danger = e;
        projectile = true;
      }
      continue;
    }
    const hostile = safe(() => e.matches({ families: ["monster"] }), false) || isBoss(e);
    if (!hostile || safe(() => e.matches({ families: ["inanimate"] }), false)) continue;
    hostiles.push(e);
    if (!danger && V.dist(e.location, p.location) < 3.6) {
      const look = safe(() => e.getViewDirection(), V.zero()) ?? V.zero();
      const to = V.norm(V.sub(p.location, e.location));
      if (V.dot(look, to) > 0.6) danger = e;
    }
  }
  if ((sr >= 3 || sym) && now >= s.markTick) {
    s.markTick = now + 8;
    for (const e of hostiles) safe(() => p.spawnParticle("spidey:sense_mark", V.add(e.location, { x: 0, y: 2.4, z: 0 })));
  }
  if (!danger || s.senseCooldown > now) return;
  s.senseCooldown = now + (projectile ? 16 : 26);
  s.dodgeUntil = now + 10 + (sr >= 5 ? 6 : 0) + (sym ? 2 : 0);
  s.dodgeFrom = danger.location;
  particle(p.dimension, "spidey:sense_danger", V.add(p.getHeadLocation(), { x: 0, y: 0.25, z: 0 }));
  psound(p, "spidey.sense", 0.8, rand(0.95, 1.1));
  const dist = Math.round(V.dist(danger.location, p.location));
  actionbar(p, `\xA7c\xA7l\u26A0 SPIDER-SENSE \xA7r\xA76${direction(p, danger.location)} \xA77${dist}m \xA7f- JUMP to dodge`);
  s.lastAlert = now;
}
function onPlayerHurt(p, cause, amount, attacker) {
  const d = data(p);
  if (!d.powers) return;
  const hp = safe(() => p.getComponent("minecraft:health"));
  if (!hp || hp.currentValue <= 0) return;
  const s = state(p);
  const heal2 = (n) => safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + n)));
  if (cause === "fall") {
    heal2(amount);
    return;
  }
  if (system4.currentTick <= s.invulnUntil) {
    heal2(amount);
    return;
  }
  const sym = symbiote(p, d);
  if (cause === "projectile") {
    const suit = SUIT_BY_ID[worn(p).full ?? ""];
    const chance = Math.min(0.9, (suit?.dodge ?? 0.3) + rank(d, "sense", sym) * 0.04 + (d.hormone >= 3 ? 0.1 : 0));
    if (Math.random() < chance) {
      heal2(amount);
      const side2 = V.rotY(yawDir(p.getRotation().y), Math.random() < 0.5 ? 90 : -90);
      setVelocity(p, { x: side2.x * 0.7, y: 0.25, z: side2.z * 0.7 });
      act(p, Math.random() < 0.5 ? "dodge_l" : "dodge_r");
      actionbar(p, "\xA7b\xA7lDODGED! \xA7r\xA77Spider-sense saved you.");
      s.lastAlert = system4.currentTick;
      d.stats.dodges++;
      save(p);
      return;
    }
  }
  if (sym && amount > 0) heal2(amount * 0.25);
  void attacker;
}
function tickLanding(p, s, d) {
  const v = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  if (!p.isOnGround) {
    s.airborne++;
    s.fallSpeed = Math.min(s.fallSpeed, v.y);
    if (v.y < -0.75 && !s.swing && !s.zip && !s.slam) {
      const below = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
        maxDistance: 4,
        includePassableBlocks: false
      }));
      if (below) effect(p, "slow_falling", 6, 0);
    }
  } else {
    if (s.slam) {
      s.slam = false;
      slamImpact(p, d);
      repose(p, "land_hero", "!q.is_on_ground");
    } else if (s.airborne > 12 && s.fallSpeed < -0.9) {
      const hs = Math.hypot(s.lastVel.x, s.lastVel.z);
      if (hs > 0.42) {
        repose(p, "land_roll", "!q.is_on_ground");
        sound(p.dimension, "spidey.whoosh", p.location, 0.5, 1.4);
      } else {
        repose(p, "land_hero", "!q.is_on_ground");
        particle(p.dimension, "spidey:shockwave", p.location);
        sound(p.dimension, "spidey.rumble", p.location, 0.35, 1.6);
        for (const e of hostilesNear(p, p.location, 3.5)) {
          safe(() => e.applyDamage(4, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
        }
      }
    }
    s.airborne = 0;
    s.fallSpeed = 0;
  }
  s.lastVel = v;
}
function updatePose(p, s) {
  if (s.swing || s.zip) return;
  if (s.glide) {
    pose(p, "glide");
    return;
  }
  if (s.crawl) {
    pose(p, s.wallRun ? "wall_run" : "crawl", "q.is_in_water");
    return;
  }
  const name = poseName(p);
  if (!p.isOnGround) {
    if (name?.startsWith("release_") && poseAge(p) < 18) return;
    const vy = s.lastVel.y;
    if (s.airborne > 8 && vy < -0.45 && name !== "fall") pose(p, "fall");
    return;
  }
  if (name?.startsWith("land_")) {
    landed(p);
    return;
  }
  if (name) {
    clearPose(p);
    landed(p);
  }
}
function tickPowers(p) {
  const d = data(p);
  const s = state(p);
  if (s.swing) tickSwing(p, s, d);
  else if (s.zip) tickZip(p, s, d);
  if (!d.powers) return;
  if (s.chainAt && system4.currentTick >= s.chainAt) {
    s.chainAt = 0;
    const held = safe(() => p.getComponent("minecraft:inventory")?.container?.getItem(p.selectedSlotIndex)?.typeId);
    if (!held || !WEB_TOOLS.includes(held)) s.holding = false;
    if (s.holding && !s.swing && !s.zip && !p.isOnGround && !p.isInWater) attach(p, s.chainOrganic, d, true);
  }
  if (!s.swing && !s.zip && !s.glide) tickCrawl(p, s, d);
  if (s.glide) tickGlide(p, s, d);
  tickLanding(p, s, d);
  updatePose(p, s);
  if (system4.currentTick % 4 === 0) tickSense(p, s, d);
  if (s.focus > 0 && system4.currentTick % 40 === 0) s.focus = Math.max(0, s.focus - 1);
}

// src/bosses.ts
var brains = /* @__PURE__ */ new Map();
function brain(e) {
  let b = brains.get(e.id);
  if (!b) {
    const t = system5.currentTick;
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
  b.animUntil = system5.currentTick + ticks;
}
function stunned(e) {
  const until = safe(() => e.getDynamicProperty("spidey:stun"));
  return !!until && until > system5.currentTick;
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
  b.leaping = system5.currentTick;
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
  if (system5.currentTick < b.quipAt) return;
  b.quipAt = system5.currentTick + 400 + Math.floor(rand(0, 300));
  const msg = `${who}\xA7f "${pick(lines)}"`;
  for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
    safe(() => p.sendMessage(msg));
  }
  if (e.typeId === "spidey:deadpool") anim(e, b, 7, 30);
}
function tickWolverine(e) {
  const b = brain(e);
  const t = system5.currentTick;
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
  const t = system5.currentTick;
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
      system5.runTimeout(() => {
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
  const t = system5.currentTick;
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
      system5.runTimeout(() => {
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
  const t = system5.currentTick;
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
  if (system5.currentTick % 40 === 0 && Math.random() < 0.3) particle(e.dimension, "spidey:glitch", e.location);
}
function tickSymbiote(e) {
  if (system5.currentTick % 20 === 0) particle(e.dimension, "spidey:goo", V.add(e.location, { x: 0, y: 0.4, z: 0 }));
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
  b.lastHurt = system5.currentTick;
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

// src/cinema.ts
import {
  EasingType,
  HudVisibility,
  InputPermissionCategory,
  system as system6
} from "@minecraft/server";
var running = /* @__PURE__ */ new Map();
var LOCKS = [InputPermissionCategory.Camera, InputPermissionCategory.LateralMovement, InputPermissionCategory.Jump];
var FLAG = "spidey:cine";
function inCinematic(p) {
  return running.has(p.id);
}
function lock(p, on) {
  for (const c of LOCKS) safe(() => p.inputPermissions.setPermissionCategory(c, !on));
  safe(() => p.onScreenDisplay.setHudVisibility(on ? HudVisibility.Hide : HudVisibility.Reset));
  safe(() => p.setDynamicProperty(FLAG, on ? true : void 0));
}
function restore(p) {
  lock(p, false);
  safe(() => p.camera.clear());
}
function restoreIfStuck(p) {
  if (safe(() => p.getDynamicProperty(FLAG)) === true && !running.has(p.id)) restore(p);
}
function play(p, id, length, steps, onEnd) {
  const d = data(p);
  if (!d.settings.cinematics) {
    for (const s of steps) if (s.key) safe(() => s.run(p));
    onEnd?.(p, true);
    return;
  }
  if (running.has(p.id)) finish(p, true);
  const r = {
    id,
    pid: p.id,
    start: system6.currentTick,
    steps: [...steps].sort((a, b) => a.at - b.at),
    next: 0,
    length,
    onEnd,
    job: 0,
    sneak: safe(() => p.isSneaking) === true
  };
  running.set(p.id, r);
  lock(p, true);
  title(p, " ", "\xA78(sneak to skip)", Math.min(60, length));
  r.job = system6.runInterval(() => tick(p, r), 1);
}
function tick(p, r) {
  if (!valid(p)) {
    system6.clearRun(r.job);
    running.delete(r.pid);
    return;
  }
  const t = system6.currentTick - r.start;
  const sneaking = safe(() => p.isSneaking) === true;
  const pressed = sneaking && !r.sneak;
  r.sneak = sneaking;
  if (pressed && t >= 10) {
    finish(p, true);
    return;
  }
  try {
    while (r.next < r.steps.length && r.steps[r.next].at <= t) {
      const s = r.steps[r.next++];
      try {
        s.run(p);
      } catch (e) {
        console.warn(`[spidey] cutscene ${r.id} step failed: ${e}`);
      }
    }
  } finally {
    if (t >= r.length && running.get(p.id) === r) finish(p, false);
  }
}
function finish(p, skipped) {
  const r = running.get(p.id);
  if (!r) return;
  running.delete(p.id);
  system6.clearRun(r.job);
  if (skipped) {
    for (let i = r.next; i < r.steps.length; i++) if (r.steps[i].key) safe(() => r.steps[i].run(p));
    safe(() => p.camera.fade({ fadeColor: { red: 0, green: 0, blue: 0 }, fadeTime: { fadeInTime: 0, holdTime: 0.1, fadeOutTime: 0.5 } }));
  }
  restore(p);
  const d = data(p);
  if (!d.seenCine.includes(r.id)) {
    d.seenCine.push(r.id);
    save(p);
  }
  safe(() => r.onEnd?.(p, skipped));
}
function skip(p) {
  const r = running.get(p.id);
  if (!r || system6.currentTick - r.start < 10) return;
  finish(p, true);
}
function abort(id) {
  const r = running.get(id);
  if (!r) return;
  system6.clearRun(r.job);
  running.delete(id);
}
var E = EasingType;
function camAt(p, location, facing, ease = 0, type = E.InOutSine) {
  safe(() => p.camera.setCamera("minecraft:free", {
    location,
    facingLocation: facing,
    ...ease > 0 ? { easeOptions: { easeTime: ease, easeType: type } } : {}
  }));
}
function camFollow(p, location, target, ease = 0, type = E.Linear) {
  safe(() => p.camera.setCamera("minecraft:free", {
    location,
    facingEntity: target,
    ...ease > 0 ? { easeOptions: { easeTime: ease, easeType: type } } : {}
  }));
}
function fade(p, r, g, b, inT, hold, out) {
  safe(() => p.camera.fade({ fadeColor: { red: r, green: g, blue: b }, fadeTime: { fadeInTime: inT, holdTime: hold, fadeOutTime: out } }));
}
function shake(p, intensity, seconds) {
  cmd(p, `camerashake add @s ${intensity} ${seconds} positional`);
}
function side(yaw) {
  const r = yaw * Math.PI / 180;
  return { x: -Math.cos(r), y: 0, z: -Math.sin(r) };
}
function orbit(c, yaw, deg, radius, h) {
  const f = yawDir(yaw + deg);
  return { x: c.x + f.x * radius, y: c.y + h, z: c.z + f.z * radius };
}
function biteScene(p, finish2, bite = true) {
  const yaw = p.getRotation().y;
  const base = { ...p.location };
  const chest = V.add(base, { x: 0, y: 1.25, z: 0 });
  const f = yawDir(yaw);
  const r = side(yaw);
  const hand = V.add(chest, V.add(V.mul(f, 0.5), V.mul(r, 0.25)));
  play(p, "bite", 150, [
    { at: 0, run: (pl) => {
      camAt(pl, V.add(hand, V.add(V.mul(r, 1.3), { x: 0, y: 0.45, z: 0 })), hand);
      act(pl, "bitten");
      if (bite) psound(pl, "spidey.bite", 1, 1);
      psound(pl, "spidey.heartbeat", 1, 1);
    } },
    { at: 2, run: (pl) => camAt(pl, V.add(hand, V.add(V.mul(r, 0.9), { x: 0, y: 0.25, z: 0 })), hand, 1.2, E.OutCubic) },
    { at: 18, run: (pl) => {
      fade(pl, 0.6, 0, 0, 0.15, 0.05, 0.5);
      psound(pl, "spidey.heartbeat", 1, 1.1);
      particle(pl.dimension, "spidey:dna", hand);
    } },
    { at: 28, run: (pl) => camAt(pl, orbit(chest, yaw, 25, 2.4, 0.4), chest, 0.01) },
    { at: 30, run: (pl) => {
      camAt(pl, orbit(chest, yaw, 110, 2.6, 0.2), chest, 1.8, E.InOutSine);
      psound(pl, "spidey.heartbeat", 1, 1.2);
    } },
    ...[34, 44, 54, 64, 74].map((at, i) => ({ at, run: (pl) => {
      safe(() => pl.spawnParticle("spidey:dna", V.add(base, { x: 0, y: 0.2 + i * 0.35, z: 0 })));
      particle(pl.dimension, "spidey:dna", V.add(base, { x: 0, y: 0.6 + i * 0.25, z: 0 }));
    } })),
    { at: 48, run: (pl) => {
      fade(pl, 0.7, 0, 0, 0.1, 0.05, 0.6);
      psound(pl, "spidey.heartbeat", 1, 1.35);
      shake(pl, 0.2, 0.5);
    } },
    { at: 66, run: (pl) => camAt(pl, orbit(chest, yaw, 200, 3.2, -0.6), V.add(chest, { x: 0, y: 0.3, z: 0 }), 1.6, E.InOutCubic) },
    { at: 70, run: (pl) => psound(pl, "spidey.heartbeat", 1, 1.5) },
    { at: 92, run: (pl) => {
      act(pl, "surge");
      fade(pl, 1, 1, 1, 0.08, 0.1, 0.7);
      psound(pl, "spidey.sense", 1, 0.8);
      particle(pl.dimension, "spidey:sense_danger", V.add(base, { x: 0, y: 2.2, z: 0 }));
      particle(pl.dimension, "spidey:shockwave", base);
      shake(pl, 0.3, 0.4);
    } },
    { at: 94, run: (pl) => camAt(pl, orbit(chest, yaw, 0, 4.2, -0.9), V.add(chest, { x: 0, y: 0.4, z: 0 }), 0.01) },
    { at: 96, run: (pl) => camAt(pl, orbit(chest, yaw, 15, 5.5, -0.4), V.add(chest, { x: 0, y: 0.4, z: 0 }), 2.2, E.OutSine) },
    finishStep(104, finish2)
  ], () => void 0);
}
function finishStep(at, fn) {
  let done = false;
  return { at, key: true, run: () => {
    if (done) return;
    done = true;
    fn();
  } };
}
function meteorScene(p, meteor, target) {
  const yaw = p.getRotation().y;
  const eye = p.getHeadLocation();
  const r = side(yaw);
  const shoulder = V.add(eye, V.add(V.mul(yawDir(yaw), -2.2), V.add(V.mul(r, -0.9), { x: 0, y: 0.6, z: 0 })));
  const steps = [
    { at: 0, run: (pl) => {
      camFollow(pl, shoulder, meteor);
      psound(pl, "spidey.rumble", 1, 0.6);
    } },
    { at: 1, run: (pl) => camFollow(pl, V.add(shoulder, { x: 0, y: 1.5, z: 0 }), meteor, 2.2, E.InOutSine) }
  ];
  for (let t = 4; t < 60; t += 4) {
    steps.push({ at: t, run: (pl) => {
      if (valid(meteor)) {
        const m = meteor.location;
        const towards = V.norm(V.sub(target, m));
        const chase = V.add(m, V.add(V.mul(towards, -9), { x: 0, y: 3, z: 0 }));
        if (t >= 20 && t < 40) camFollow(pl, chase, meteor, 0.2, E.Linear);
        else if (t >= 40) camFollow(pl, V.add(target, V.add(V.mul(r, 12), { x: 0, y: 6, z: 0 })), meteor, 0.4, E.OutSine);
        else camFollow(pl, V.add(shoulder, { x: 0, y: 1.5, z: 0 }), meteor, 0.2, E.Linear);
      }
    } });
  }
  play(p, "meteor", 120, steps);
}
function meteorImpact(p, at) {
  if (!inCinematic(p)) {
    shake(p, 0.5, 0.8);
    return;
  }
  const yaw = p.getRotation().y;
  const r = side(yaw);
  shake(p, 0.8, 1.2);
  fade(p, 1, 0.7, 0.4, 0.05, 0.15, 0.9);
  const wide = V.add(at, V.add(V.mul(r, 11), { x: 0, y: 5, z: 0 }));
  camAt(p, wide, at);
  system6.runTimeout(() => {
    if (!inCinematic(p)) return;
    camAt(p, V.add(at, V.add(V.mul(r, 6), { x: 0, y: 2.4, z: 0 })), V.add(at, { x: 0, y: 0.4, z: 0 }), 2.2, E.InOutSine);
  }, 6);
  system6.runTimeout(() => {
    if (!inCinematic(p)) return;
    particle(p.dimension, "spidey:goo_spiral", at);
    psound(p, "spidey.symbiote", 1, 0.8);
    title(p, " ", "\xA78Something moves inside the rock...", 50);
  }, 36);
  system6.runTimeout(() => skipQuiet(p), 80);
}
function skipQuiet(p) {
  const r = running.get(p.id);
  if (r?.id === "meteor") finish(p, false);
}
function bondScene(p, applySuit, done) {
  const yaw = p.getRotation().y;
  const base = { ...p.location };
  const chest = V.add(base, { x: 0, y: 1.2, z: 0 });
  const steps = [
    { at: 0, run: (pl) => {
      camAt(pl, orbit(chest, yaw, -40, 1.8, -0.9), V.add(base, { x: 0, y: 0.3, z: 0 }));
      psound(pl, "spidey.bond", 1, 0.9);
      act(pl, "bond");
    } },
    { at: 1, run: (pl) => camAt(pl, orbit(chest, yaw, 60, 2.2, 0.1), chest, 2.6, E.InOutSine) }
  ];
  for (let i = 0; i < 8; i++) {
    steps.push({ at: 4 + i * 6, run: (pl) => {
      particle(pl.dimension, "spidey:goo_spiral", V.add(base, { x: 0, y: i * 0.22, z: 0 }));
      particle(pl.dimension, "spidey:goo", V.add(base, { x: 0, y: 0.2 + i * 0.25, z: 0 }));
    } });
  }
  steps.push(
    { at: 30, run: (pl) => {
      fade(pl, 0, 0, 0, 0.2, 0.25, 0.5);
      psound(pl, "spidey.heartbeat", 1, 0.7);
    } },
    { at: 36, key: true, run: () => applySuit() },
    { at: 40, run: (pl) => camAt(pl, orbit(chest, yaw, 180, 2.6, 0.6), V.add(chest, { x: 0, y: 0.3, z: 0 }), 0.01) },
    { at: 42, run: (pl) => camAt(pl, orbit(chest, yaw, 250, 3, 0.1), chest, 2, E.InOutSine) },
    { at: 72, run: (pl) => {
      shake(pl, 0.35, 0.5);
      particle(pl.dimension, "spidey:shockwave_dark", base);
      sound(pl.dimension, "spidey.surge", base, 1, 0.8);
    } },
    { at: 74, run: (pl) => camAt(pl, orbit(chest, yaw, 0, 3.4, -1), V.add(chest, { x: 0, y: 0.5, z: 0 }), 0.01) },
    { at: 76, run: (pl) => camAt(pl, orbit(chest, yaw, 10, 4.6, -0.6), V.add(chest, { x: 0, y: 0.5, z: 0 }), 1.6, E.OutSine) },
    finishStep(92, done)
  );
  play(p, "bond", 112, steps);
}
function arrivalScene(p, a, done) {
  play(p, "arrival", 170, [
    { at: 0, run: (pl) => {
      camAt(pl, a.high, a.planet);
      psound(pl, "spidey.rumble", 1.5, 0.5);
    } },
    { at: 1, run: (pl) => camAt(pl, V.add(a.high, { x: -14, y: -10, z: 18 }), a.skyline, 4, E.InOutSine) },
    { at: 10, key: true, run: (pl) => title(pl, "\xA7c\xA7lEARTH-96283", "\xA77A New York that lost its war with the multiverse", 90) },
    { at: 82, run: (pl) => camAt(pl, a.mid, V.add(a.arrival, { x: 0, y: 1.6, z: 0 }), 2.4, E.InOutCubic) },
    { at: 84, run: (pl) => particle(pl.dimension, "spidey:rift_debris", V.add(a.rift, { x: 0, y: 2, z: 0 })) },
    { at: 132, run: (pl) => camAt(pl, V.add(a.arrival, { x: -4, y: 2.4, z: 0 }), V.add(a.arrival, { x: 8, y: 1.5, z: 0 }), 1.4, E.OutCubic) },
    finishStep(150, done)
  ]);
}
function victoryScene(p, core, planet, done) {
  const yaw = p.getRotation().y;
  play(p, "victory", 150, [
    { at: 0, run: (pl) => {
      camAt(pl, orbit(core, yaw, 160, 14, 6), core);
      shake(pl, 0.6, 1.5);
    } },
    { at: 1, run: (pl) => camAt(pl, orbit(core, yaw, 200, 18, 9), core, 2.5, E.OutSine) },
    { at: 55, run: (pl) => {
      fade(pl, 1, 1, 1, 0.3, 0.3, 1.2);
    } },
    { at: 66, run: (pl) => camAt(pl, V.add(core, { x: 0, y: 30, z: -30 }), planet) },
    { at: 68, run: (pl) => camAt(pl, V.add(core, { x: 0, y: 40, z: -50 }), V.add(planet, { x: 0, y: 30, z: 0 }), 3.5, E.InOutSine) },
    finishStep(140, done)
  ]);
}

// src/combat.ts
import { EntityDamageCause as EntityDamageCause3, system as system7 } from "@minecraft/server";
var combos = /* @__PURE__ */ new Map();
var COMBO_WINDOW = 36;
var GROUND = ["jab", "hook", "kick", "uppercut"];
var AIR = ["kick", "spin_kick", "hook", "kick"];
function symbiote2(p, d) {
  return d.bonded || worn(p).full === "black";
}
function hpOf(e) {
  const h = safe(() => e.getComponent("minecraft:health"));
  return h ? { cur: h.currentValue, max: h.effectiveMax } : void 0;
}
function isBoss2(e) {
  return safe(() => e.matches({ families: ["spidey_boss"] }), false) === true || e.typeId === "spidey:venom";
}
function hurt(p, e, amount) {
  safe(() => e.applyDamage(amount, { cause: EntityDamageCause3.entityAttack, damagingEntity: p }));
}
function hurtLater(p, e, amount, ticks = 11) {
  system7.runTimeout(() => {
    if (valid(e) && valid(p)) hurt(p, e, amount);
  }, ticks);
}
function knock(e, dir, h, v) {
  system7.run(() => {
    if (valid(e)) safe(() => e.applyKnockback({ x: dir.x * h, z: dir.z * h }, v));
  });
}
function onMeleeHit(p, target) {
  const d = data(p);
  if (!d.powers || !valid(target) || !isShootable(target)) return;
  const s = state(p);
  const now = system7.currentTick;
  let c = combos.get(p.id);
  if (!c || now - c.last > COMBO_WINDOW) c = { n: 0, last: now };
  c.n++;
  c.last = now;
  c.target = target.id;
  combos.set(p.id, c);
  const sym = symbiote2(p, d);
  const str = rank(d, "strength", sym);
  const kbScale = 1 + str * 0.12;
  const dir = V.norm({ x: target.location.x - p.location.x, y: 0, z: target.location.z - p.location.z });
  const hp = hpOf(target);
  const boss = isBoss2(target);
  const spark = sym ? "spidey:hit_spark_dark" : "spidey:hit_spark";
  const hitAt = V.add(target.location, { x: 0, y: 1.1, z: 0 });
  if (p.isSneaking && s.focus >= 100 && hp && hp.cur <= hp.max * 0.5) {
    s.focus = 0;
    takedown(p, target, d, boss, dir);
    return;
  }
  if (p.isSneaking && webbedLevel(target) >= 3 && !boss) {
    act(p, "throw");
    const f = yawDir(p.getRotation().y);
    knock(target, f, 2.4 * kbScale, 0.6);
    hurtLater(p, target, 6 + str * 0.6, 14);
    sound(p.dimension, "spidey.whoosh", p.location, 1, 0.8);
    particle(p.dimension, "spidey:wrap", hitAt);
    addFocus(p, 10);
    comboText(p, c.n, "WEB THROW");
    return;
  }
  if (p.isSneaking && p.isOnGround) {
    act(p, "uppercut");
    knock(target, dir, 0.15, boss ? 0.45 : 1.05);
    system7.runTimeout(() => {
      if (valid(p)) setVelocity(p, { x: dir.x * 0.25, y: 1, z: dir.z * 0.25 });
    }, 2);
    particle(p.dimension, spark, hitAt);
    sound(p.dimension, "spidey.punch", hitAt, 1, 0.8);
    addFocus(p, 8);
    comboText(p, c.n, "LAUNCHER");
    return;
  }
  if (!p.isOnGround) {
    const move2 = AIR[(c.n - 1) % AIR.length];
    act(p, move2);
    const finisher = c.n % 4 === 0;
    if (finisher) {
      knock(target, dir, 1.4 * kbScale, -0.9);
      hurtLater(p, target, 3 + str * 0.4);
      sound(p.dimension, "spidey.heavy_impact", hitAt, 0.8, 1.3);
    } else {
      knock(target, dir, 0.12, boss ? 0.1 : 0.32);
      system7.run(() => {
        if (valid(p)) setVelocity(p, { x: dir.x * 0.05, y: 0.3, z: dir.z * 0.05 });
      });
      sound(p.dimension, "spidey.kick_hit", hitAt, 0.9, rand(1, 1.2));
    }
    particle(p.dimension, spark, hitAt);
    addFocus(p, 6);
    comboText(p, c.n, finisher ? "SPIKE" : "AIR");
    return;
  }
  const move = GROUND[(c.n - 1) % GROUND.length];
  act(p, move);
  if (move === "uppercut") {
    knock(target, dir, 0.9 * kbScale, boss ? 0.35 : 0.75);
    hurtLater(p, target, 2 + str * 0.5);
    particle(p.dimension, spark, hitAt);
    particle(p.dimension, "spidey:shockwave", target.location);
    sound(p.dimension, "spidey.heavy_impact", hitAt, 0.8, 1.2);
    if (str >= 6) safe(() => cmd(p, "camerashake add @s 0.15 0.2 positional"));
    addFocus(p, 8);
    addXp(p, 1);
  } else {
    knock(target, dir, (move === "kick" ? 0.75 : 0.4) * kbScale, 0.2);
    particle(p.dimension, spark, hitAt);
    sound(p.dimension, move === "kick" ? "spidey.kick_hit" : "spidey.punch", hitAt, 0.9, rand(0.95, 1.15));
    addFocus(p, 5);
  }
  comboText(p, c.n);
}
function comboText(p, n, move) {
  if (n < 2 && !move) return;
  const s = state(p);
  const color = n >= 15 ? "\xA76" : n >= 8 ? "\xA7e" : "\xA7f";
  const focus = Math.floor(s.focus / 10);
  const bar2 = `\xA76${"\u25A0".repeat(focus)}\xA78${"\u25A0".repeat(10 - focus)}`;
  actionbar(p, `${color}\xA7l${n}x COMBO${move ? ` \xA7r\xA7c${move}` : ""} \xA7r\xA77FOCUS ${bar2}`);
  s.lastAlert = system7.currentTick;
  if (n > 0 && n % 10 === 0) {
    psound(p, "spidey.combo", 0.8, 1 + Math.min(0.5, n / 60));
    addXp(p, 3);
  }
}
function takedown(p, target, d, boss, dir) {
  const sym = symbiote2(p, d);
  const str = rank(d, "strength", sym);
  act(p, "takedown");
  sound(p.dimension, "spidey.combo", p.location, 1, 0.8);
  safe(() => p.camera.fade({ fadeColor: { red: 1, green: 1, blue: 1 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.05, fadeOutTime: 0.3 } }));
  setVelocity(p, { x: 0, y: 0.55, z: 0 });
  knock(target, dir, 0.1, 0.8);
  system7.runTimeout(() => {
    if (!valid(target) || !valid(p)) return;
    const at = target.location;
    const hp = hpOf(target);
    const dmg = boss ? 18 + str * 1.5 + (sym ? 10 : 0) : (hp?.cur ?? 40) + 20;
    hurt(p, target, dmg);
    safe(() => target.applyKnockback({ x: dir.x * 1.2, z: dir.z * 1.2 }, -1.2));
    particle(p.dimension, sym ? "spidey:shockwave_dark" : "spidey:shockwave", at);
    particle(p.dimension, sym ? "spidey:hit_spark_dark" : "spidey:hit_spark", V.add(at, { x: 0, y: 1, z: 0 }));
    particle(p.dimension, "spidey:web_burst", at);
    sound(p.dimension, "spidey.heavy_impact", at, 1.3, 0.8);
    cmd(p, "camerashake add @s 0.4 0.3 positional");
    actionbar(p, "\xA76\xA7lTAKEDOWN!");
    state(p).lastAlert = system7.currentTick;
    addXp(p, 10, "Takedown");
  }, 9);
}
var symReady = /* @__PURE__ */ new Map();
function useSymbiotePower(p) {
  const d = data(p);
  if (!d.powers || !symbiote2(p, d)) {
    actionbar(p, "\xA78Nothing answers. \xA77(Bond with the symbiote or wear the full Symbiote Suit.)");
    return;
  }
  const s = state(p);
  const now = system7.currentTick;
  let r = symReady.get(p.id);
  if (!r) {
    r = { lash: 0, surge: 0 };
    symReady.set(p.id, r);
  }
  if (p.isSneaking) {
    if (now < r.surge) {
      actionbar(p, `\xA78Symbiote Surge recharging: \xA7f${Math.ceil((r.surge - now) / 20)}s`);
      return;
    }
    if (s.focus < 50) {
      actionbar(p, "\xA78Symbiote Surge needs \xA76half a Focus bar\xA78. Land some hits first.");
      return;
    }
    s.focus -= 50;
    r.surge = now + 300;
    surge(p, d);
    return;
  }
  if (now < r.lash) return;
  r.lash = now + 24;
  lash(p, d);
}
function lash(p, d) {
  act(p, "tendril_lash");
  sound(p.dimension, "spidey.tendril", p.location, 1, rand(0.9, 1.1));
  const c = V.add(p.location, { x: 0, y: 1.2, z: 0 });
  const str = rank(d, "strength", true);
  const look = p.getViewDirection();
  const targets = hostilesNear(p, c, 6).filter((e) => {
    const to = V.norm(V.sub(e.location, p.location));
    return V.dot({ x: to.x, y: 0, z: to.z }, { x: look.x, y: 0, z: look.z }) > -0.2;
  });
  for (let i = 0; i < 6; i++) {
    const a = p.getRotation().y + (i - 2.5) * 22;
    const dir = yawDir(a);
    particle(p.dimension, "spidey:tendril", V.add(c, V.mul(dir, 1.5 + i % 2)));
  }
  for (const e of targets) {
    const to = V.add(e.location, { x: 0, y: 1, z: 0 });
    particle(p.dimension, "spidey:tendril", to);
    particle(p.dimension, "spidey:hit_spark_dark", to);
    hurt(p, e, 7 + str * 0.6);
    const out = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
    safe(() => e.applyKnockback({ x: out.x * 1.3, z: out.z * 1.3 }, 0.4));
  }
  if (targets.length) {
    addFocus(p, 4 + targets.length * 2);
    d.corruption = Math.min(100, d.corruption + 0.5);
    save(p);
  }
}
function surge(p, d) {
  act(p, "surge");
  sound(p.dimension, "spidey.surge", p.location, 1.3, 1);
  setVelocity(p, { x: 0, y: 0.45, z: 0 });
  particle(p.dimension, "spidey:goo_spiral", p.location);
  safe(() => p.camera.fade({ fadeColor: { red: 0, green: 0, blue: 0 }, fadeTime: { fadeInTime: 0.1, holdTime: 0.1, fadeOutTime: 0.4 } }));
  system7.runTimeout(() => {
    if (!valid(p)) return;
    const str = rank(d, "strength", true);
    particle(p.dimension, "spidey:shockwave_dark", p.location);
    particle(p.dimension, "spidey:shockwave_dark", V.add(p.location, { x: 0, y: 1, z: 0 }));
    for (let i = 0; i < 10; i++) {
      const dir = yawDir(i * 36);
      particle(p.dimension, "spidey:tendril", V.add(p.location, V.add(V.mul(dir, rand(2, 6)), { x: 0, y: rand(0.3, 2), z: 0 })));
    }
    sound(p.dimension, "spidey.heavy_impact", p.location, 1.5, 0.6);
    cmd(p, "camerashake add @s 0.5 0.5 positional");
    for (const e of hostilesNear(p, p.location, 8 + str * 0.3)) {
      const out = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
      hurt(p, e, 16 + str * 1.2);
      safe(() => e.applyKnockback({ x: out.x * 2.2, z: out.z * 2.2 }, 0.8));
      safe(() => e.addEffect("weakness", 100, { amplifier: 1, showParticles: false }));
    }
    d.corruption = Math.min(100, d.corruption + 3);
    save(p);
    addXp(p, 4);
  }, 10);
}
function dropCombat(id) {
  combos.delete(id);
  symReady.delete(id);
}
function killXp(p, dead, maxHp, boss) {
  void dead;
  const xp = boss ? 150 : 5 + maxHp / 4;
  addXp(p, xp, boss ? "Boss defeated" : void 0);
  addFocus(p, boss ? 30 : 6);
}

// src/effects.ts
var owned = /* @__PURE__ */ new Map();
var SECONDS = { health_boost: 1800 };
var REFRESH = { health_boost: 120, night_vision: 15 };
function hidden(e, id, seconds, amp = 0) {
  safe(() => e.runCommand(`effect @s ${id} ${Math.max(1, Math.round(seconds))} ${Math.max(0, Math.floor(amp))} true`));
}
function syncEffects(p, want) {
  let mine = owned.get(p.id);
  if (!mine) {
    mine = /* @__PURE__ */ new Map();
    owned.set(p.id, mine);
  }
  for (const [id, amp] of Object.entries(want)) {
    if (amp < 0) continue;
    const cur = safe(() => p.getEffect(id));
    const ok = cur && cur.amplifier === amp && cur.duration > (REFRESH[id] ?? 10) * 20;
    if (!ok && (!cur || cur.amplifier <= amp || mine.get(id) === cur.amplifier)) {
      if (cur && cur.amplifier !== amp) safe(() => p.removeEffect(id));
      hidden(p, id, SECONDS[id] ?? 60, amp);
    }
    mine.set(id, amp);
  }
  for (const [id, amp] of [...mine.entries()]) {
    if ((want[id] ?? -1) >= 0) continue;
    const cur = safe(() => p.getEffect(id));
    if (cur && cur.amplifier === amp) safe(() => p.removeEffect(id));
    mine.delete(id);
  }
}
function forgetEffects(id) {
  owned.delete(id);
}

// src/music.ts
import { system as system8 } from "@minecraft/server";
var states2 = /* @__PURE__ */ new Map();
function st(p) {
  let s = states2.get(p.id);
  if (!s) {
    s = { lastSwing: -99999, stingerUntil: 0 };
    states2.set(p.id, s);
  }
  return s;
}
var VOLUME = { theme: 0.7, symbiote: 0.75, incursion: 0.8, boss: 0.85 };
function noteSwing(p) {
  st(p).lastSwing = system8.currentTick;
}
function stopMusic(p) {
  const s = st(p);
  if (s.playing) safe(() => p.stopMusic());
  s.playing = void 0;
}
function victoryStinger(p) {
  if (!data(p).settings.music) return;
  const s = st(p);
  s.stingerUntil = system8.currentTick + 220;
  s.playing = void 0;
  safe(() => p.playMusic("spidey.music.victory", { fade: 0.5, loop: false, volume: 0.9 }));
}
function tickMusic(p, ctx) {
  const s = st(p);
  const d = data(p);
  if (!d.settings.music) {
    stopMusic(p);
    return;
  }
  if (system8.currentTick < s.stingerUntil) return;
  let want;
  if (ctx.boss) want = "boss";
  else if (ctx.city) want = "incursion";
  else if (ctx.symbiote && (ctx.saga === 2 || system8.currentTick - s.lastSwing < 1200)) want = "symbiote";
  else if (system8.currentTick - s.lastSwing < 1200) want = "theme";
  if (want === s.playing) return;
  if (!want) {
    stopMusic(p);
    return;
  }
  s.playing = want;
  safe(() => p.playMusic(`spidey.music.${want}`, { fade: 2.5, loop: true, volume: VOLUME[want] }));
}
function dropMusic(id) {
  states2.delete(id);
}

// src/incursion.ts
import {
  BlockVolume,
  ItemStack as ItemStack4,
  system as system9,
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
  lantern: "minecraft:lantern",
  campfire: "minecraft:campfire",
  soulCampfire: "minecraft:soul_campfire",
  hay: "minecraft:hay_block",
  amethyst: "minecraft:amethyst_block",
  purpleGlass: "minecraft:purple_stained_glass",
  ash: "minecraft:gray_concrete_powder",
  blackConcrete: "minecraft:black_concrete",
  basalt: "minecraft:smooth_basalt"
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
  for (let k = 0; k < 9; k++) {
    const x = rng.pick(ROADS) + rng.int(1, 6), z = rng.int(10, SIZE - 10);
    const [cx, cz] = rng.chance(0.5) ? [x, z] : [z, x];
    if (!solid(cx, cz) || Math.hypot(cx - info.arrival.x, cz - info.arrival.z) < 14) continue;
    if (Math.hypot(cx - info.arena.x, cz - info.arena.z) < info.arenaRadius + 6) continue;
    crater(sink, cx, cz, rng.int(3, 5));
  }
  for (let x = 0; x < SIZE; x++) {
    for (let z = 0; z < SIZE; z++) {
      if (!(isRoad(x) || isRoad(z)) || !solid(x, z)) continue;
      if (vnoise(x, z, 7, 41) > 0.68 && hash(x, z, 42) > 0.35) sink.set(x, 0, z, B.ash);
    }
  }
  yield 0.8;
  const cracks = [[[20, 40], [60, 52], [70, 30]], [[150, 20], [125, 60], [140, 100]], [[60, 150], [80, 125], [50, 110]]];
  for (const pts of cracks) voidCrack(sink, rng, pts);
  yield 0.86;
  for (let k = 0; k < 20; k++) {
    const ang = rng.next() * Math.PI * 2;
    const r = 30 + rng.next() * 42;
    const cx = Math.round(80 + Math.cos(ang) * r), cz = Math.round(80 + Math.sin(ang) * r);
    const cy = k < 8 ? rng.int(55, 80) : rng.int(86, 106);
    floatingRock(sink, rng, cx, cy, cz, rng.int(2, 6));
  }
  for (let k = 0; k < 16; k++) {
    const near = k < 9;
    const ang = rng.next() * Math.PI * 2;
    const r = near ? 6 + rng.next() * 18 : 20 + rng.next() * 50;
    const bx = near ? info.arena.x : 80, bz = near ? info.arena.z : 80;
    const x = Math.round(bx + Math.cos(ang) * r), z = Math.round(bz + Math.sin(ang) * r);
    if (x < 2 || z < 2 || x > SIZE - 6 || z > SIZE - 6) continue;
    floatingCar(sink, rng, x, rng.int(near ? 16 : 24, near ? 34 : 60), z);
  }
  for (let k = 0; k < 24; k++) {
    const ang = rng.next() * Math.PI * 2, r = 4 + rng.next() * 16;
    const x = Math.round(info.arena.x + Math.cos(ang) * r), z = Math.round(info.arena.z + Math.sin(ang) * r);
    const y = rng.int(12, 40);
    sink.fill(x, y, z, x + rng.int(0, 1), y + rng.int(0, 1), z + rng.int(0, 1), rng.pick([B.rubble, B.concrete, B.brick, B.asphalt, B.crying]));
  }
  for (let k = 0; k < 14; k++) {
    const road = rng.pick(ROADS) + rng.pick([0, ROAD_W - 1]);
    const along = rng.int(6, SIZE - 7);
    const [x, z] = rng.chance(0.5) ? [road, along] : [along, road];
    if (!solid(x, z) || Math.hypot(x - info.arrival.x, z - info.arrival.z) < 12) continue;
    smokeFire(sink, x, 1, z);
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
var LeanSink = class {
  constructor(s, start, step, dx, dz) {
    this.s = s;
    this.start = start;
    this.step = step;
    this.dx = dx;
    this.dz = dz;
  }
  off(y) {
    return y <= this.start ? 0 : Math.ceil((y - this.start) / this.step);
  }
  set(x, y, z, b) {
    const o = this.off(y);
    this.s.set(x + o * this.dx, y, z + o * this.dz, b);
  }
  fill(x0, y0, z0, x1, y1, z1, b) {
    const hi = Math.max(y0, y1);
    let y = Math.min(y0, y1);
    while (y <= hi) {
      const o = this.off(y);
      const end = Math.min(hi, this.start + o * this.step);
      this.s.fill(x0 + o * this.dx, y, z0 + o * this.dz, x1 + o * this.dx, end, z1 + o * this.dz, b);
      y = end + 1;
    }
  }
};
function smokeFire(sink, x, y, z, soul = false) {
  sink.set(x, y, z, B.hay);
  sink.set(x, y + 1, z, soul ? B.soulCampfire : B.campfire);
}
function fallenSection(sink, x, z, from, len, w, dx, dz, wall, seed) {
  for (let k = 0; k <= len; k++) {
    const t = k / len;
    const yb = Math.max(1, Math.round(from * (1 - t) * (1 - t * 0.3)));
    const cx = x + dx * k, cz = z + dz * k;
    if (platformDepth(cx, cz) === 0 && yb <= 1) break;
    const [ax, az, bx, bz] = dx !== 0 ? [cx, z, cx, z + w - 1] : [x, cz, x + w - 1, cz];
    sink.fill(ax, yb, az, bx, yb + w - 1, bz, wall);
    if (k > 0 && k < len) sink.fill(dx !== 0 ? ax : ax + 1, yb + 1, dx !== 0 ? az + 1 : az, dx !== 0 ? bx : bx - 1, yb + w - 2, dx !== 0 ? bz - 1 : bz, B.air);
    if (k % 2 === 0 && k > 0 && k < len) {
      const g = hash(k, seed, 3) > 0.5 ? B.darkGlass : B.air;
      if (dx !== 0) {
        sink.fill(cx, yb + 1, z, cx, yb + w - 2, z, g);
        sink.fill(cx, yb + 1, z + w - 1, cx, yb + w - 2, z + w - 1, g);
      } else {
        sink.fill(x, yb + 1, cz, x, yb + w - 2, cz, g);
        sink.fill(x + w - 1, yb + 1, cz, x + w - 1, yb + w - 2, cz, g);
      }
    }
    if (yb <= 2 && hash(k, seed, 8) > 0.6) {
      sink.fill(ax - dz, 1, az - dx, bx + dz, 1, bz + dx, B.rubble);
    }
  }
}
function crater(sink, cx, cz, r) {
  for (let dx = -r - 1; dx <= r + 1; dx++) {
    for (let dz = -r - 1; dz <= r + 1; dz++) {
      const x = cx + dx, z = cz + dz;
      const d = Math.hypot(dx, dz);
      const pd = platformDepth(x, z);
      if (!pd) continue;
      if (d <= r) {
        const depth = Math.min(pd - 2, Math.floor(Math.sqrt(r * r - d * d) * 0.7));
        if (depth < 1) continue;
        sink.fill(x, -depth + 1, z, x, 3, z, B.air);
        const h = hash(x, z, 31);
        sink.set(x, -depth, z, h > 0.75 ? B.magma : h > 0.4 ? B.coal : B.basalt);
      } else if (d <= r + 1.2 && hash(x, z, 32) > 0.3) {
        sink.fill(x, 1, z, x, hash(x, z, 33) > 0.6 ? 2 : 1, z, hash(x, z, 34) > 0.5 ? B.rubble : B.coal);
      }
    }
  }
  sink.set(cx, 1, cz, B.air);
}
function windowColumn(x, z, y, seed) {
  const h = hash(x * 3 + z, y, seed);
  if (h > 0.93) return B.litWindow;
  if (h > 0.82) return B.blackGlass;
  if (h > 0.7) return B.air;
  return seed % 2 ? B.glass : B.darkGlass;
}
function tower(sink0, rng, x0, z0, x1, z1, height0, style, fate = {}) {
  const sink = fate.lean ? new LeanSink(sink0, Math.floor(height0 * 0.35), 6, fate.lean[0], fate.lean[1]) : sink0;
  const height = fate.topple ? Math.max(8, Math.floor(height0 * 0.45)) : height0;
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
    if (x1 - x0 > 3 && z1 - z0 > 3) smokeFire(sink, Math.min(x1 - 1, fx + 1), fy + 1, fz);
  }
  if (fate.topple) {
    const [dx, dz] = fate.topple;
    const w = Math.max(4, Math.min(x1 - x0, z1 - z0, 9));
    const sx = dx > 0 ? x1 + 1 : dx < 0 ? x0 - 1 : x0 + Math.floor((x1 - x0 - w) / 2);
    const sz = dz > 0 ? z1 + 1 : dz < 0 ? z0 - 1 : z0 + Math.floor((z1 - z0 - w) / 2);
    const len = Math.min(height0 - height + 6, 34);
    fallenSection(sink0, sx, sz, height - 2, len, w, dx, dz, wall, x0 * 31 + z0);
    smokeFire(sink0, Math.floor((x0 + x1) / 2), Math.max(1, height - 3), Math.floor((z0 + z1) / 2));
    rubblePile(sink0, rng, sx + dx * 3 + (dx ? 0 : Math.floor(w / 2)), sz + dz * 3 + (dz ? 0 : Math.floor(w / 2)), 3);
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
    const roll = rng.next();
    const dir = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]]);
    const fate = h > 34 && roll < 0.22 ? { topple: dir } : h > 30 && roll < 0.42 ? { lean: dir } : {};
    tower(sink, rng, a + inset, b + inset, c - inset, d - inset, h, rng.int(0, 5), fate);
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
  if (burnt && rng.chance(0.6)) {
    sink.set(x, 2, z, B.netherrack);
    sink.set(x, 3, z, B.fire);
    sink.set(x1, 2, z1, B.campfire);
  }
}
function floatingCar(sink, rng, x, y, z) {
  const col = rng.pick([B.yellow, B.red, B.blue, B.white, B.blackConcrete]);
  const alongZ = rng.chance(0.5);
  const x1 = alongZ ? x + 1 : x + 3, z1 = alongZ ? z + 3 : z + 1;
  sink.fill(x, y, z, x1, y, z1, col);
  if (alongZ) sink.fill(x, y + 1, z + 1, x1, y + 1, z1 - 1, B.blackGlass);
  else sink.fill(x + 1, y + 1, z, x1 - 1, y + 1, z1, B.blackGlass);
  if (rng.chance(0.6)) sink.fill(x, y - 1, z, x, y - 1, z1, B.asphalt);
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
  if (rng.chance(0.3)) smokeFire(sink, x, r, z);
  else if (rng.chance(0.2)) {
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
    for (let k = 0; k < 3; k++) {
      const t = rng.next();
      const x = Math.round(ax + (bx - ax) * t) + rng.int(-5, 5), z = Math.round(az + (bz - az) * t) + rng.int(-5, 5);
      if (!platformDepth(x, z) || isRoad(x) === false && isRoad(z) === false && rng.chance(0.5)) continue;
      const h = rng.int(3, 7);
      const lx = rng.int(-1, 1), lz = rng.int(-1, 1);
      for (let y = 1; y <= h; y++) {
        const o = Math.floor(y / 3);
        sink.set(x + lx * o, y, z + lz * o, y === h ? B.amethyst : B.rift);
        if (y < h - 1) sink.set(x + lx * o + 1, y, z + lz * o, B.rift);
      }
    }
  }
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
            if ((k + dx + dz) % 5 === 0) sink.set(x + dx, -2, z + dz, B.light);
          } else {
            const h = hash(x + dx, z + dz, 10);
            sink.fill(x + dx, -Math.min(d - 1, 5), z + dz, x + dx, -1, z + dz, h > 0.55 ? B.crying : h > 0.25 ? B.purpleGlass : B.obsidian);
            if (hash(x + dx, z + dz, 8) > 0.35) sink.set(x + dx, 0, z + dz, h > 0.5 ? B.crying : B.obsidian);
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
var CITY_VERSION = 2;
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
  const poll = system9.runInterval(() => {
    waited++;
    if (!areaLoaded(dim) && waited < 60) return;
    system9.clearRun(poll);
    console.warn(`[spidey] city chunks ready after ${waited}s (loaded=${areaLoaded(dim)})`);
    system9.runJob(job(dim));
  }, 20);
}
function* job(dim) {
  const sink = new WorldSink(dim);
  const t0 = Date.now();
  if (wdata().cityVersion > 0) {
    for (let y = -30; y <= 255 - ORIGIN.y; y++) {
      sink.fill(0, y, 0, SIZE - 1, y, SIZE - 1, "minecraft:air");
      if (y % 3 === 0) yield;
    }
  }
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
  system9.runTimeout(() => {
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
  if (!coreAlive && system9.currentTick - w.arenaClearTick > 2400) {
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
  travelCooldown.set(p.id, system9.currentTick + 80);
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.4, holdTime: 0.9, fadeOutTime: 1.2 }, fadeColor: { red: 0.9, green: 0.45, blue: 0.1 } }));
  sound(p.dimension, "spidey.teleport", p.location, 1.5, 0.8);
  system9.runTimeout(() => {
    if (!valid(p)) return;
    const arrival = toWorld(INFO.arrival);
    safe(() => p.teleport(arrival, { dimension: endDim(), rotation: { x: 0, y: INFO.arrivalYaw } }));
    system9.runTimeout(() => {
      if (!valid(p)) return;
      ensureCityEntities();
      applyFog(p);
      arrivalCinematic(p);
      progress(p, "rift_enter");
    }, 10);
  }, 14);
}
function arrivalCinematic(p) {
  const arrival = toWorld(INFO.arrival);
  sound(p.dimension, "spidey.rumble", arrival, 1.5, 0.5);
  arrivalScene(p, {
    arrival,
    planet: toWorld(INFO.planet),
    rift: toWorld(INFO.exitRift),
    skyline: toWorld({ x: 80, y: 20, z: 100 }),
    high: toWorld({ x: 40, y: 70, z: 20 }),
    mid: toWorld({ x: 22, y: 14, z: 70 })
  }, () => {
    if (!valid(p)) return;
    const d = data(p);
    tell(p, "\xA7fThis is \xA7cEarth-96283\xA7f \u2014 or what's left of it. Another Earth hangs in the sky. " + (d.saga === 4 ? "Find the \xA7bEcho Fragments\xA7f, then the \xA7dIncursion Core\xA7f." : "The rift on the bridge leads home."));
  });
}
function exitCity(p) {
  const d = data(p);
  travelCooldown.set(p.id, system9.currentTick + 80);
  const home = d.home;
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.4, holdTime: 0.6, fadeOutTime: 1 }, fadeColor: { red: 1, green: 1, blue: 1 } }));
  sound(p.dimension, "spidey.teleport", p.location, 1.5, 1.2);
  system9.runTimeout(() => {
    if (!valid(p)) return;
    removeFog(p);
    stopMusic(p);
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
      particle(dim, "spidey:vortex", center);
      if (system9.currentTick % 10 === 0) particle(dim, "spidey:portal_swirl", center);
      if (system9.currentTick % 15 === 0) particle(dim, "spidey:rift_debris", center);
      if (system9.currentTick % 20 === 0) particle(dim, "spidey:rift_spark", V.add(center, { x: rand(-1.5, 1.5), y: rand(-1.5, 1.5), z: rand(-1.5, 1.5) }));
      if (system9.currentTick % 60 === 0) sound(dim, "spidey.rift", center, 0.6, rand(0.9, 1.1));
      for (const p of safe(() => dim.getPlayers({ location: center, maxDistance: 2.2 }), []) ?? []) {
        if ((travelCooldown.get(p.id) ?? 0) > system9.currentTick) continue;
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
  const t = system9.currentTick;
  const d = data(p);
  if (t % 20 === 0) {
    particle(p.dimension, "spidey:ash", V.add(p.location, { x: 0, y: 6, z: 0 }));
    if (Math.random() < 0.5) particle(p.dimension, "spidey:ember", p.location);
    if (Math.random() < 0.35) {
      particle(p.dimension, "spidey:smoke", V.add(p.location, { x: rand(-14, 14), y: rand(2, 10), z: rand(-14, 14) }));
    }
  }
  if (t % 30 === 0) {
    const r = toWorld(INFO.arena);
    particle(p.dimension, "spidey:rift_debris", { x: r.x + rand(-20, 20), y: r.y + rand(5, 30), z: r.z + rand(-20, 20) });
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
    const left = inv?.addItem(new ItemStack4("spidey:echo_fragment", 1));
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
  const t = system9.currentTick;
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
    system9.runTimeout(() => safe(() => e.setProperty("spidey:anim", 0)), 50);
  }
  sound(endDim(), "spidey.snikt", toWorld(INFO.wolverine), 2, 1);
  for (const pl of cityPlayers()) {
    title(pl, "\xA7c\xA7lDEADPOOL \xA7f& \xA7e\xA7lWOLVERINE", "\xA77Guardians of the Incursion Core", 90);
  }
  system9.runTimeout(() => {
    for (const pl of cityPlayers()) {
      tell(pl, '\xA7cDeadpool:\xA7f "Oh good, a Spider-Man. Do you know how hard it is to get a cameo in a block game?"');
    }
  }, 40);
  system9.runTimeout(() => {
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
    system9.runTimeout(() => {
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
    wdata().arenaClearTick = system9.currentTick;
    wsave();
    particle(endDim(), "spidey:shockwave", where);
    for (let i = 0; i < 6; i++) {
      system9.runTimeout(() => {
        particle(endDim(), "spidey:rift_spark", V.add(where, { x: rand(-3, 3), y: rand(-2, 3), z: rand(-3, 3) }));
        particle(endDim(), "minecraft:huge_explosion_emitter", V.add(where, { x: rand(-3, 3), y: rand(-2, 3), z: rand(-3, 3) }));
        sound(endDim(), "random.explode", where, 2, rand(0.6, 0.9));
      }, i * 6);
    }
    for (const pl of cityPlayers()) {
      victoryStinger(pl);
      victoryScene(pl, where, toWorld(INFO.planet), () => void 0);
      title(pl, "\xA76\xA7lINCURSION AVERTED", "\xA7fThe two Earths begin to drift apart", 100);
      progress(pl, "core_dead");
      const d = data(pl);
      d.stats.bosses++;
      save(pl);
      system9.runTimeout(() => tell(pl, "\xA7fThe city is quiet for the first time in years. The rift on the bridge will take you home."), 120);
    }
  }
}

// src/mutation.ts
import { ItemStack as ItemStack5, system as system10 } from "@minecraft/server";
var STAGE_NAMES = ["Human", "Bitten", "Mutating", "Full Mutation"];
function grantPowers(p, source) {
  const d = data(p);
  if (d.powers) return;
  d.powers = true;
  d.hormone = Math.max(d.hormone, 1);
  save(p);
  progress(p, "bitten");
  const reveal = () => {
    if (!valid(p)) return;
    title(p, "\xA7c\xA7lPOWERS AWAKENED", source === "bite" ? "\xA7fThe spider's venom rewrites your DNA" : source === "hormone" ? "\xA7fArachnid hormones flood your system" : "\xA7fWith great power...", 80);
    tell(p, "\xA7fYou can \xA7ecrawl walls\xA7f, feel \xA7espider-sense\xA7f, survive big falls and hit hard. Craft \xA7eWeb Shooters\xA7f (iron, redstone, web fluid) to swing! Level up and spend stat points in \xA7eSpider-OS > Upgrades\xA7f.");
  };
  if (source === "skip") {
    psound(p, "spidey.sense", 1, 0.8);
    reveal();
    return;
  }
  biteScene(p, reveal, source === "bite");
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
  grantAbility(p, "spidey:organic_webs");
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
  if (d.episodeUntil > system10.currentTick) endEpisode(p, d);
  save(p);
  progress(p, "suppress");
}
function startEpisode(p, d) {
  d.episodeUntil = system10.currentTick + 300;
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
  if (system10.currentTick >= d.episodeUntil) endEpisode(p, d);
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
  sound(p.dimension, "spidey.bond", p.location);
  const wear = () => {
    if (!valid(p)) return;
    forceWear(p, "black");
    grantAbility(p, "spidey:symbiote_powers");
    particle(p.dimension, "spidey:goo", V.add(p.location, { x: 0, y: 1, z: 0 }));
  };
  const done = () => {
    if (!valid(p)) return;
    title(p, "\xA7f\xA7lBONDED", "\xA77An alien organism, far beyond any suit built on Earth", 80);
    tell(p, "\xA7fThe symbiote has bonded with you. \xA78Symbiote Suit\xA7f: Strength IV, Resistance III, regeneration, +4 ranks of Strength/Durability/Health. Hold \xA78Symbiote Powers\xA7f: use = \xA78Tendril Lash\xA7f, sneak + use = \xA78Symbiote Surge\xA7f. Watch your \xA75corruption\xA7f meter.");
  };
  bondScene(p, wear, done);
  progress(p, "bond");
}
function giveItemOnce(p, id) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  if (!inv) return;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === id) return;
  const left = inv.addItem(new ItemStack5(id, 1));
  if (left) p.dimension.spawnItem(left, p.location);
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
    safe(() => v.setDynamicProperty("spidey:stun", system10.currentTick + 100));
    sound(v.dimension, "spidey.roar", v.location, 1, 1.4);
  }
}
function tickMutation(p) {
  const d = data(p);
  const w = worn(p);
  const t = system10.currentTick;
  syncEffects(p, wantedEffects(d, w.full));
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
function wantedEffects(d, full) {
  const suit = SUIT_BY_ID[full ?? ""];
  const want = {};
  if (!d.powers && !suit) return want;
  const sym = d.powers && (d.bonded || full === "black");
  const r = (k) => d.powers ? rank(d, k, sym) : 0;
  const agi = r("agility");
  want.speed = Math.max(d.powers ? 0 : -1, suit?.speed ?? -1, agi >= 8 ? 2 : agi >= 4 ? 1 : -1);
  want.jump_boost = Math.max(d.powers ? 1 : -1, suit?.jump ?? -1, agi >= 6 ? 2 : -1);
  want.strength = Math.max(
    strengthAmp(r("strength")),
    suit?.strength ?? -1,
    d.powers ? 0 : -1,
    d.powers && d.hormone >= 3 ? 1 : -1,
    d.bonded && d.corruption >= 100 ? 4 : -1
  );
  want.resistance = Math.min(3, Math.max(resistAmp(r("durability")), suit?.resist ?? -1));
  const hp = r("health");
  want.health_boost = Math.floor(hp / 2) - 1;
  want.regeneration = sym ? hp >= 7 ? 1 : 0 : hp >= 7 ? 0 : -1;
  want.night_vision = d.powers && d.hormone >= 3 || full === "multiverse" || sym ? 0 : -1;
  for (const k of Object.keys(want)) if (want[k] < 0) delete want[k];
  return want;
}
function statusLine(p) {
  const d = data(p);
  const parts = [];
  const st2 = state(p);
  if (st2.swing) parts.push("\xA7fSWINGING \xA77(let go of use to fling \xB7 jump: reel in)");
  else if (st2.crawl) parts.push("\xA7fWALL-CRAWL \xA77(sneak: let go \xB7 jump: wall-jump)");
  else if (st2.glide) parts.push("\xA7fWEB WINGS \xA77(look down to dive)");
  parts.push(`\xA7eLv ${d.hero.level}${d.hero.points ? ` \xA76(+${d.hero.points})` : ""}`);
  parts.push(`\xA7c${STAGE_NAMES[d.hormone]}`);
  if (st2.focus > 0) parts.push(`\xA76FOCUS ${bar(st2.focus / 100, 8, "\xA76", "\xA78")}`);
  if (d.hormone >= 2) parts.push(`\xA7dDNA ${bar(d.instability / 100, 8, "\xA7d", "\xA78")}`);
  if (d.bonded || d.corruption > 0) parts.push(`\xA75SYM ${bar(d.corruption / 100, 8, "\xA75", "\xA78")}`);
  return parts.join(" \xA78| ");
}

// src/story.ts
import { ItemStack as ItemStack6, system as system11, world as world5 } from "@minecraft/server";
function give(p, id, n = 1) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const left = inv?.addItem(new ItemStack6(id, n));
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
        hint: "Hold Web Shooters and HOLD use to swing; let go to fling yourself forward. Tap use again or sneak to drop."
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
    reward: "Classic Suit, Web Gadgets (web bomb + web blossom), 8 Web Fluid, 4 Wheat Cakes",
    give: (p) => {
      giveSuit(p, "classic");
      grantAbility(p, "spidey:web_gadgets");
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
    reward: "Symbiote Suit (keep it!), Symbiote Powers, 3 Symbiote Samples",
    give: (p) => {
      giveSuit(p, "black");
      grantAbility(p, "spidey:symbiote_powers");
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
          if (d.hormone >= 2) grantAbility(p, "spidey:organic_webs");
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
  system11.runTimeout(() => {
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
  addXp(p, d.done.includes(s.id) ? 15 : 40, "Objective");
  d.obj++;
  d.prog = 0;
  save(p);
  if (d.obj >= s.objectives.length) {
    finishSaga(p, s, d);
    return;
  }
  system11.runTimeout(() => beginObjective(p), 50);
}
function finishSaga(p, s, d) {
  const replay = d.done.includes(s.id);
  if (!replay) d.done.push(s.id);
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
  system11.runTimeout(() => {
    victoryStinger(p);
    title(p, "\xA76\xA7lSAGA COMPLETE", `\xA7f${s.title}`, 90);
    particle(p.dimension, "spidey:gold", p.location);
    safe(() => s.give(p));
    safe(() => p.addLevels(s.id * 3));
    addXp(p, replay ? 100 : 300, "Saga complete");
    tell(p, `\xA7aSaga complete! \xA7fReward: \xA7e${s.reward}\xA7f. Open Spider-OS to start the next one (you can replay any saga).`);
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
  const r = yawDir(p.getRotation().y + 90);
  const start = V.add(target, { x: r.x * 34 - f.x * 10, y: 64, z: r.z * 34 - f.z * 10 });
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
  meteorScene(p, m, target);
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
      particle(m.dim, "spidey:smoke", at);
      particle(m.dim, "minecraft:huge_explosion_emitter", at);
      sound(m.dim, "spidey.rumble", at, 2, 0.6);
      sound(m.dim, "random.explode", at, 2, 0.6);
      const owner = world5.getEntity(m.owner);
      if (valid(owner)) meteorImpact(owner, at);
      cmd(m.dim, `fill ${Math.floor(at.x) - 1} ${Math.floor(at.y) - 2} ${Math.floor(at.z) - 1} ${Math.floor(at.x) + 1} ${Math.floor(at.y) - 2} ${Math.floor(at.z) + 1} magma replace`);
      system11.runTimeout(() => {
        safe(() => m.dim.spawnEntity("spidey:symbiote", { x: at.x, y: at.y + 0.5, z: at.z }));
        crashSites.push({ pos: at, dim: m.dim.id, owner: m.owner });
      }, 30);
      continue;
    }
    const step = V.mul(V.norm(to), Math.min(d, 1.6));
    safe(() => e.teleport(V.add(e.location, step), { facingLocation: m.target }));
    particle(m.dim, "spidey:meteor_trail", e.location);
    if (m.t % 2 === 0) {
      particle(m.dim, "spidey:ember", e.location);
      particle(m.dim, "spidey:smoke", e.location);
    }
    if (m.t % 6 === 0) particle(m.dim, "minecraft:large_explosion", e.location);
    if (m.t % 10 === 0) sound(m.dim, "spidey.rumble", e.location, 1.5, 0.5 + m.t / 200);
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
  system11.runTimeout(() => {
    const v = safe(() => p.dimension.spawnEntity("spidey:venom", at));
    if (!v) return;
    particle(p.dimension, "spidey:goo", at);
    sound(p.dimension, "spidey.roar", at, 2, 0.9);
    safe(() => v.setProperty("spidey:anim", 2));
    system11.runTimeout(() => safe(() => v.setProperty("spidey:anim", 0)), 40);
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
function completeAll(p) {
  const d = data(p);
  if (!d.powers) grantPowers(p, "skip");
  d.hormone = Math.max(d.hormone, 2);
  giveOrganicWebs(p);
  giveItemOnce(p, "spidey:web_shooter");
  grantAbility(p, "spidey:web_gadgets");
  let xp = 0;
  for (const s of SAGAS) {
    if (d.done.includes(s.id)) continue;
    d.done.push(s.id);
    safe(() => s.give(p));
    xp += 300 + s.objectives.length * 40;
  }
  for (const id of [0, 1, 2]) {
    if (d.echoes.includes(id)) continue;
    d.echoes.push(id);
    give(p, "spidey:echo_fragment");
  }
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
  if (xp) addXp(p, xp, "All sagas");
  victoryStinger(p);
  title(p, "\xA76\xA7lALL SAGAS COMPLETE", "\xA7fEvery reward unlocked \xB7 replay any saga from Spider-OS", 90);
  particle(p.dimension, "spidey:gold", p.location);
  tell(p, "\xA7aEvery saga is marked complete and all rewards are in your inventory \xA77(Classic, Symbiote, Brand New Day and Multiverse suits, Web Gadgets, Symbiote Powers, Organic Webs, echoes and more)\xA7a. Rift travel is unlocked. Open \xA7eSagas\xA7a any time to replay a story.");
}

// src/ui.ts
import { ItemStack as ItemStack7, system as system12 } from "@minecraft/server";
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
          system12.runTimeout(() => this.show(p, tries + 1), 10);
        }
        return;
      }
      const fn = this.actions[r.selection ?? -1];
      if (fn) system12.run(() => safe(fn));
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
  if (d.powers) {
    const pts = d.hero.points;
    m.button(
      `Upgrades${pts ? ` \xA76(${pts} point${pts === 1 ? "" : "s"})` : ""}
\xA77Level ${d.hero.level} \xB7 Strength, Health, Sense...`,
      ICON + "upgrade",
      () => openUpgrades(p)
    );
  }
  m.button("Moves & Controls\n\xA77Swinging, combat, gadgets", ICON + "powers", () => openPowers(p));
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
    const left = inv?.addItem(new ItemStack7(id, id === "spidey:web_fluid" ? 8 : 1));
    if (left) p.dimension.spawnItem(left, p.location);
  }
  giveSuit(p, "homemade");
  grantAbility(p, "spidey:web_gadgets");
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
    const st2 = sagaState(p, s);
    m.button(`\xA7l${s.id}. ${s.title}\xA7r
${st2.label} \xA78\xB7 ${s.tag}`, st2.icon, () => openSaga(p, s));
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
  const m = new Menu("MOVES & CONTROLS").body("\xA77Pick a topic.");
  const page = (title2, lines) => () => new Menu(title2).body(lines.join("\n")).button("Back", ICON + "back", () => openPowers(p)).show(p);
  m.button("Web-swinging\n\xA77Swing, fling, zip, glide", ICON + "sagas", page("WEB-SWINGING", [
    "\xA76SWING \xA77(Web Shooters / Organic Webs)",
    "\xA7f\u2022 \xA7eHold use\xA7f: a web shoots from your hand to the best building ahead and you swing.",
    "\xA7f\u2022 Keep holding: at the end of each arc you let go with a flip and the next web fires by",
    "\xA7f  itself, so you chain swings down the street.",
    "\xA7f\u2022 \xA7eLet go\xA7f any time to fling forward. Webs alternate hands. Steer by looking around;",
    "\xA7f  push forward at the bottom of the arc to pump speed. Hold \xA7ejump\xA7f to reel the web in.",
    "\xA7f\u2022 Quick tap = one swing. Tap again (or sneak) to drop early.",
    "\xA7f\u2022 No buildings? Webs stick to the sky (Settings).",
    "",
    "\xA76WEB-ZIP: \xA7esneak + use\xA7f on a surface. You launch off the end (point launch).",
    "\xA76WEB WINGS: \xA7epress jump in mid-air\xA7f to glide. Look down to dive. Jump/sneak folds them.",
    "\xA76SUPER LEAP: \xA7ehold sneak\xA7f for a moment, then \xA7ejump\xA7f.",
    "\xA76WALL-CRAWL / WALL-RUN: \xA7fwalk into a wall (run into it to wall-run). Forward climbs,",
    "\xA7fjump kicks off with a back flip, sneak lets go.",
    "\xA76LANDING: \xA7fno fall damage; land hard for a superhero landing, fast for a roll."
  ]));
  m.button("Combat\n\xA77Combos, launchers, takedowns", ICON + "powers", page("COMBAT", [
    "\xA76COMBO: \xA7fpunch again and again: jab, hook, kick, uppercut finisher. The combo counter",
    "\xA7fand \xA76Focus\xA7f bar fill as you fight.",
    "\xA76LAUNCHER: \xA7esneak + hit\xA7f knocks an enemy into the air; you jump after them.",
    "\xA76AIR COMBO: \xA7fhit in mid-air to juggle; every 4th hit spikes them down.",
    "\xA76TAKEDOWN: \xA7fwith a full Focus bar, \xA7esneak + hit\xA7f an enemy under half health.",
    "\xA76DIVE SLAM: \xA7esneak in mid-air\xA7f, high up: crash down with a shockwave.",
    "\xA76PERFECT DODGE: \xA7fwhen spider-sense flashes \xA7c\u26A0\xA7f, press \xA7ejump\xA7f: dodge + Focus.",
    "",
    "\xA76WEB SHOT: \xA7euse\xA7f webs while looking at an enemy. 3 hits = \xA7fwebbed up\xA7f.",
    "\xA76YANK: \xA7fuse webs on a webbed-up enemy: pull and slam them.",
    "\xA76WEB STRIKE: \xA7esneak + use\xA7f on an enemy: zip in with a flying kick.",
    "\xA76WEB THROW: \xA7esneak + hit\xA7f a webbed-up enemy: spin and hurl them."
  ]));
  m.button("Gadgets & Symbiote\n\xA77Web bomb, blossom, tendrils", "textures/spidey/items/web_gadgets", page("GADGETS & SYMBIOTE", [
    "\xA76WEB GADGETS \xA77(item)",
    "\xA7f\u2022 \xA7euse\xA7f: \xA7fWeb Bomb\xA7f - bursts and webs up everyone around it.",
    "\xA7f\u2022 \xA7esneak + use\xA7f: \xA7fWeb Blossom\xA7f - webs every enemy around you.",
    "\xA7fWeb Mastery shortens the cooldowns.",
    "",
    "\xA78SYMBIOTE POWERS \xA77(item; needs the symbiote bonded or the full Symbiote Suit)",
    "\xA7f\u2022 \xA7euse\xA7f: \xA78Tendril Lash\xA7f - black tendrils hit everything in front of you.",
    "\xA7f\u2022 \xA7esneak + use\xA7f: \xA78Symbiote Surge\xA7f - a huge blast; costs half a Focus bar.",
    "\xA7fThe symbiote is an alien organism: it beats every suit made on Earth, heals you and",
    "\xA7fhardens on impact, but builds \xA75corruption\xA7f. A ringing bell tears it off."
  ]));
  m.button("Powers & mutation\n\xA77Sense, hormone, stats", ICON + "guide", page("POWERS", [
    "\xA76SPIDER-SENSE: \xA7fa \xA7c\u26A0\xA7f flash and sound before a hit lands, with the direction.",
    "\xA7fRank 3+ marks enemies around you; rank 5+ gives a longer dodge window.",
    "\xA76UPGRADES: \xA7fevery fight, swing and saga earns Hero XP. Level up, then spend points in",
    "\xA7eSpider-OS > Upgrades\xA7f on Strength, Durability, Health, Agility, Web Mastery, Spider-Sense.",
    "",
    "\xA7dARACHNID HORMONE: \xA7fdrink to mutate (Stage 2 = organic webs, Stage 3 = full mutation).",
    "\xA7fHigh DNA instability triggers episodes; the \xA7bSuppressant Serum\xA7f calms it."
  ]));
  m.button("Back", ICON + "back", () => openHome(p));
  m.show(p);
}
function openUpgrades(p) {
  const d = data(p);
  const h = d.hero;
  const sym = d.bonded || worn(p).full === "black";
  const next = h.level >= MAX_LEVEL ? 1 : h.xp / xpToNext(h.level);
  const lines = [
    `\xA76Hero Level ${h.level}\xA77/${MAX_LEVEL}   \xA7fXP ${bar(next, 14, "\xA7e", "\xA78")} \xA77${h.level >= MAX_LEVEL ? "MAX" : `${h.xp}/${xpToNext(h.level)}`}`,
    `\xA7fStat points: \xA7e${h.points}   \xA77(spent ${totalSpent(h)})`,
    sym ? "\xA78Symbiote bonus: \xA77+4 Strength, Durability, Health \xB7 +2 Agility \xB7 +1 Sense" : "",
    "\xA77Tap a stat to spend a point."
  ].filter(Boolean);
  const m = new Menu("UPGRADES").body(lines.join("\n"));
  for (const st2 of STATS) {
    const r = h.ranks[st2.key];
    const eff = rank(d, st2.key, sym);
    const full = r >= MAX_RANK;
    m.button(`${st2.color}\xA7l${st2.name}\xA7r ${bar(r / MAX_RANK, 10, st2.color, "\xA78")} \xA7f${r}${eff !== r ? `\xA78(+${eff - r})` : ""}
\xA77${full ? "MAXED" : st2.desc}`, ICON + st2.icon, () => {
      if (full) {
        new Menu(st2.name.toUpperCase()).body(`\xA7f${st2.desc}
\xA77${st2.perRank}

\xA7aThis stat is maxed.`).button("Back", ICON + "back", () => openUpgrades(p)).show(p);
        return;
      }
      if (h.points <= 0) {
        new Menu(st2.name.toUpperCase()).body(`\xA7f${st2.desc}
\xA77${st2.perRank}

\xA7cNo stat points.\xA77 Earn Hero XP by fighting, swinging, dodging and finishing sagas.`).button("Back", ICON + "back", () => openUpgrades(p)).show(p);
        return;
      }
      spend(p, st2.key);
      openUpgrades(p);
    });
  }
  if (totalSpent(h) > 0) {
    m.button("Reset points\n\xA77Get every point back to spend again", ICON + "close", () => {
      respec(p);
      openUpgrades(p);
    });
  }
  m.button("Back", ICON + "back", () => openHome(p));
  m.show(p);
}
function openWardrobe(p) {
  const w = worn(p);
  const owned2 = ownedSuits(p);
  const cur = w.full ? SUIT_BY_ID[w.full] : void 0;
  const lines = [cur ? `\xA77Wearing: ${cur.color}${cur.name}
\xA7f${cur.blurb}
\xA77Perks: \xA7a${cur.perks.join("\xA77, \xA7a")}` : "\xA77You are not wearing a full suit. Full sets give perks.", "", "\xA77Suits in your inventory:"];
  const m = new Menu("WARDROBE");
  if (!owned2.length) lines.push("\xA78None yet \u2014 craft the Homemade Suit or finish sagas.");
  for (const s of SUITS) {
    if (!owned2.includes(s.id)) continue;
    m.button(`${s.color}\xA7l${s.name}\xA7r
\xA77${s.perks.slice(0, 2).join(", ")}`, `textures/spidey/items/${s.id}_mask`, () => {
      const n = equipFromInventory(p, s.id);
      psound(p, "armor.equip_leather", 1, 1);
      tell(p, n === 4 ? `\xA7fSuited up: ${s.color}${s.name}\xA7f.` : `\xA77Equipped ${n}/4 pieces of the ${s.name}.`);
    });
  }
  m.body(lines.join("\n"));
  const locked = SUITS.filter((s) => !owned2.includes(s.id)).map((s) => `\xA78\u2022 ${s.name}`).join("\n");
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
      if (system12.currentTick < until) {
        tell(p, `\xA77The rift is recharging (${Math.ceil((until - system12.currentTick) / 20)}s).`);
        return;
      }
      riftCooldown.set(p.id, system12.currentTick + 600);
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
  ["music", "Soundtrack", "Original score while swinging, in the city and in boss fights"],
  ["cinematics", "Cutscenes", "Camera scenes for the bite, meteor, symbiote and rift"],
  ["tricks", "Flips & tricks", "Flips and spins when you let go of a web"],
  ["sense", "Spider-sense alerts", "Warnings + sound when danger is near"],
  ["skyAnchor", "Sky webs", "Swing even when no building is in reach"],
  ["cling", "Auto wall-cling", "Grab walls when you fall against them"],
  ["hud", "Status bar", "Show level/swing status while holding webs"],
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
  m.button("\xA76Complete all sagas\n\xA77Unlock every reward, keep replaying", ICON + "trophy", () => confirmCompleteAll(p));
  m.button("\xA7cReset my progress", ICON + "close", () => confirmReset(p));
  m.button("Back", ICON + "back", () => openHome(p));
  m.show(p);
}
function confirmCompleteAll(p) {
  new Menu("COMPLETE ALL?").body("\xA7fMarks all four sagas complete and gives you everything they reward: powers, organic webs, the Classic, Symbiote, Brand New Day and Multiverse suits, Web Gadgets, Symbiote Powers, echoes, items and Hero XP. Rift travel unlocks. \xA77You can still replay every saga.").button("\xA76Yes, complete everything", ICON + "trophy", () => completeAll(p)).button("No, go back", ICON + "back", () => openSettings(p)).show(p);
}
function confirmReset(p) {
  new Menu("RESET?").body("\xA7cThis wipes your powers, mutation, sagas and stats. Items stay. Are you sure?").button("\xA7cYes, reset everything", ICON + "close", () => {
    reset(p);
    tell(p, "\xA77Progress reset.");
  }).button("No, go back", ICON + "back", () => openSettings(p)).show(p);
}

// src/main.ts
var NOT_ENEMIES = /* @__PURE__ */ new Set([
  "spidey:altered_spider",
  "spidey:web_ball",
  "spidey:bullet",
  "spidey:incursion_rift",
  "spidey:incursion_planet",
  "spidey:echo_fragment",
  "spidey:meteor",
  "spidey:symbiote"
]);
var HOSTILE_EXTRA = /* @__PURE__ */ new Set(["minecraft:slime", "minecraft:magma_cube", "minecraft:ghast", "minecraft:phantom", "minecraft:shulker"]);
var lastUse = /* @__PURE__ */ new Map();
var HUD_ITEMS = [...WEB_TOOLS, "spidey:spider_phone", "spidey:web_gadgets", "spidey:symbiote_powers"];
function handleUse(p, item, source = "use") {
  if (!item) return;
  if (inCinematic(p)) return;
  if (WEB_TOOLS.includes(item.typeId)) {
    webPress(p, item, source);
    return;
  }
  const t = system13.currentTick;
  const key = p.id + item.typeId;
  if ((lastUse.get(key) ?? -9) >= t - 2) return;
  lastUse.set(key, t);
  if (item.typeId === "spidey:spider_phone") openHome(p);
  else if (item.typeId === "spidey:altered_spider_jar") useJar(p);
  else if (item.typeId === "spidey:web_gadgets") useGadget(p);
  else if (item.typeId === "spidey:symbiote_powers") useSymbiotePower(p);
}
world6.afterEvents.itemUse.subscribe((ev) => handleUse(ev.source, ev.itemStack));
world6.afterEvents.itemStartUse.subscribe((ev) => {
  if (!WEB_TOOLS.includes(ev.itemStack.typeId) || inCinematic(ev.source)) return;
  webPress(ev.source, ev.itemStack, "start");
});
world6.afterEvents.itemStopUse.subscribe((ev) => {
  if (ev.itemStack && WEB_TOOLS.includes(ev.itemStack.typeId)) webRelease(ev.source);
});
world6.afterEvents.itemReleaseUse.subscribe((ev) => {
  if (ev.itemStack && WEB_TOOLS.includes(ev.itemStack.typeId)) webRelease(ev.source);
});
function buttonInput(p, button, st2) {
  if (inCinematic(p)) {
    if (button === InputButton2.Sneak && st2 === ButtonState2.Pressed) skip(p);
    return;
  }
  onButton(p, button, st2);
}
world6.afterEvents.playerButtonInput.subscribe((ev) => buttonInput(ev.player, ev.button, ev.newButtonState));
world6.afterEvents.entityHitEntity.subscribe((ev) => {
  const a = ev.damagingEntity;
  if (a?.typeId !== "minecraft:player") return;
  onMeleeHit(a, ev.hitEntity);
});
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
  if (ev.isFirstEvent && ev.itemStack && HUD_ITEMS.includes(ev.itemStack.typeId)) {
    handleUse(p, ev.itemStack, "block");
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
      const left = inv.addItem(new ItemStack8("spidey:altered_spider_jar", 1));
      if (left) p.dimension.spawnItem(left, p.location);
    } else {
      inv.setItem(p.selectedSlotIndex, new ItemStack8("spidey:altered_spider_jar", 1));
    }
    particle(p.dimension, "spidey:glitch", ev.target.location);
    safe(() => ev.target.remove());
    actionbar(p, "\xA7fYou trapped the \xA7cAltered Spider\xA7f in a jar. Use it to... let it bite you?");
  }
});
function useJar(p) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  if (!inv) return;
  inv.setItem(p.selectedSlotIndex, new ItemStack8("minecraft:glass_bottle", 1));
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
        system13.runTimeout(() => {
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
  const hostile = type.startsWith("spidey:") ? !NOT_ENEMIES.has(type) : safe(() => dead.matches({ families: ["monster"] }), false) || HOSTILE_EXTRA.has(type);
  if (!hostile) return;
  d.stats.kills++;
  save(p);
  const boss = type === "spidey:venom" || type === "spidey:wolverine" || type === "spidey:deadpool" || type === "spidey:incursion_core";
  killXp(p, dead, safe(() => dead.getComponent("minecraft:health")?.effectiveMax) ?? 20, boss);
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
  if (safe(() => ev.projectile.typeId) !== "spidey:web_ball") return;
  const hit = safe(() => ev.getEntityHit().entity);
  onWebBallHit(safe(() => ev.projectile.id) ?? "", ev.source, ev.dimension, hit, ev.location);
});
world6.afterEvents.projectileHitBlock.subscribe((ev) => {
  if (safe(() => ev.projectile.typeId) !== "spidey:web_ball") return;
  onWebBallHit(safe(() => ev.projectile.id) ?? "", ev.source, ev.dimension, void 0, ev.location);
});
world6.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  restoreIfStuck(p);
  if (!inCity(p)) removeFog(p);
  const d = data(p);
  if (ev.initialSpawn && !d.welcomed) {
    d.welcomed = true;
    save(p);
    system13.runTimeout(() => {
      if (!valid(p)) return;
      ensureAbilities(p);
      title(p, "\xA7c\xA7lSPIDER-MAN\xA7r \xA76\xA7lINCURSION", "\xA77Unofficial fan add-on \xB7 use the Spider-Phone", 90);
      tell(p, "\xA7fWelcome! You got a \xA7eSpider-Phone\xA7f. Use it to open \xA7cSpider-OS\xA7f: start the sagas, or hit \xA7eQuick Start\xA7f to swing right away.");
    }, 60);
  }
});
world6.beforeEvents.playerLeave.subscribe((ev) => {
  const id = ev.player.id;
  system13.run(() => {
    abort(id);
    dropState(id);
    dropPose(id);
    dropCombat(id);
    dropMusic(id);
    forgetEffects(id);
    forget(id);
  });
});
system13.runInterval(() => {
  const t = system13.currentTick;
  for (const p of players()) {
    try {
      tickPowers(p);
      if (state(p).swing) noteSwing(p);
      tickCityPlayer(p);
      if (t % 20 === 0) tickMutation(p);
      if (t % 40 === 0) {
        checkState(p);
        music(p);
        ensureAbilities(p);
      }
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
function music(p) {
  const d = data(p);
  const near = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 48, families: ["spidey_boss"] }), []) ?? [];
  const venom = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 48, type: "spidey:venom" }), []) ?? [];
  const boss = [...near, ...venom].some((e) => e.typeId !== "spidey:incursion_core" || safe(() => e.getProperty("spidey:shield")) === false);
  tickMusic(p, { boss, city: inCity(p), symbiote: d.bonded || worn(p).full === "black", saga: d.saga });
}
function hud(p) {
  const d = data(p);
  if (!d.settings.hud || inCinematic(p)) return;
  const held = safe(() => p.getComponent("minecraft:inventory")?.container?.getItem(p.selectedSlotIndex)?.typeId);
  if (!held || !HUD_ITEMS.includes(held)) return;
  if (system13.currentTick - state(p).lastAlert < 50) return;
  actionbar(p, statusLine(p));
}
system13.afterEvents.scriptEventReceive.subscribe((ev) => {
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
        "altered_spider_jar",
        "web_gadgets",
        "symbiote_powers"
      ];
      for (const s of ["homemade", "classic", "bnd", "black", "multiverse"]) for (const k of ["mask", "chest", "legs", "boots"]) ids.push(`${s}_${k}`);
      let ok = 0;
      for (const id of ids) {
        try {
          const it = new ItemStack8("spidey:" + id, 1);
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
      system13.runTimeout(() => log(`kb v1=${JSON.stringify(p.getVelocity())}`), 1);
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
    case "complete_all":
      if (p) completeAll(p);
      return log("all sagas complete");
    case "xp":
      if (p) addXp(p, Number(args[0] ?? 100), "debug");
      return log(`level ${p ? data(p).hero.level : "?"} points ${p ? data(p).hero.points : "?"}`);
    case "cine":
      if (p && args[0] === "bite") biteScene(p, () => log("bite scene done"));
      if (p && args[0] === "bond") bondSymbiote(p);
      if (p && args[0] === "victory") {
        const f = p.getViewDirection();
        const core = { x: p.location.x + f.x * 6, y: p.location.y + 2, z: p.location.z + f.z * 6 };
        victoryScene(p, core, { x: core.x + f.x * 80, y: core.y + 60, z: core.z + f.z * 80 }, () => log("victory scene done"));
      }
      if (p && args[0] === "status") return log(`in cinematic: ${inCinematic(p)}`);
      return log(`cine ${args[0]}`);
    case "press":
      if (p) {
        const it = new ItemStack8("spidey:web_shooter", 1);
        if (args[0] === "let") webRelease(p);
        else webPress(p, it, args[0] === "hold" ? "start" : "use");
        log(`swinging=${!!state(p).swing} held=${state(p).swing?.held} anchor=${JSON.stringify(state(p).swing?.anchor)}`);
      }
      return;
    case "btn":
      if (p) {
        buttonInput(
          p,
          args[0] === "sneak" ? InputButton2.Sneak : InputButton2.Jump,
          args[1] === "release" ? ButtonState2.Released : ButtonState2.Pressed
        );
        const s = state(p);
        log(`after btn ${args[0]}: glide=${s.glide} slam=${s.slam} airborne=${s.airborne}`);
      }
      return;
    case "state":
      if (p) {
        const s = state(p);
        const sw = s.swing;
        const f1 = (n) => n.toFixed(1);
        const sws = sw ? ` pivot=(${f1(sw.anchor.x)},${f1(sw.anchor.y)},${f1(sw.anchor.z)}) len=${f1(sw.len)} engaged=${sw.engaged} sky=${sw.sky}` : "";
        log(`swing=${!!sw}${sws} zip=${!!s.zip} crawl=${s.crawl} glide=${s.glide} focus=${s.focus} v=${JSON.stringify(p.getVelocity())}`);
      }
      return;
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
        const it = new ItemStack8("spidey:web_shooter", 1);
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
