// Spider-Man: Incursion - unofficial fan add-on. Generated from src/*.ts by tools/build.mjs

// src/main.ts
import {
  ButtonState as ButtonState2,
  InputButton as InputButton2,
  ItemStack as ItemStack7,
  ScriptEventSource,
  system as system27,
  world as world12
} from "@minecraft/server";

// src/abilities.ts
import { ItemLockMode, ItemStack as ItemStack2 } from "@minecraft/server";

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
    stats: { swing: 0, webs: 0, zips: 0, kills: 0, bosses: 0, dodges: 0, episodes: 0, crimes: 0 },
    settings: {
      sense: true,
      skyAnchor: true,
      music: true,
      cling: true,
      unlockAll: false,
      hud: true,
      cinematics: true,
      tricks: true,
      moves: true,
      crimes: true,
      sidebar: true,
      landmarks: true
    },
    welcomed: false,
    episodeUntil: 0,
    hero: { level: 1, xp: 0, points: 5, ranks: { strength: 0, durability: 0, health: 0, speed: 0, webs: 0, sense: 0 } },
    seenCine: [],
    abilities: [],
    hiddenAbilities: [],
    abilitiesOpen: true,
    stash: [],
    gadget: "bomb",
    symPower: "lash",
    locker: {},
    mods: [],
    skills: [],
    packs: 0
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
        abilities: Array.isArray(parsed.abilities) ? parsed.abilities : [],
        hiddenAbilities: Array.isArray(parsed.hiddenAbilities) ? parsed.hiddenAbilities : [],
        abilitiesOpen: parsed.abilitiesOpen !== false,
        stash: Array.isArray(parsed.stash) ? parsed.stash.filter((s) => s && Number.isInteger(s.from) && Number.isInteger(s.to) && typeof s.id === "string") : [],
        mods: Array.isArray(parsed.mods) ? parsed.mods : [],
        skills: Array.isArray(parsed.skills) ? parsed.skills : []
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
  const { locker } = data(p);
  cache.set(p.id, { ...defaults(), locker });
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
  wcache = {
    cityBuilt: false,
    cityVersion: 0,
    arenaClearTick: -99999,
    kbMode: "",
    push: 1,
    dpBeaten: false,
    wvBeaten: false,
    coreDestroyed: false,
    arenaV2: false,
    battleVersion: 0,
    gateOpen: false
  };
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

// src/suits.ts
import { EquipmentSlot, ItemStack, system as system3 } from "@minecraft/server";

// src/util.ts
import { MolangVariableMap, system as system2, world as world2 } from "@minecraft/server";

// src/fx.ts
var LAYERS = {
  "spidey:impact_flash": ["spidey:fx_hit_ring"],
  "spidey:hit_spark": ["spidey:fx_star"],
  "spidey:hit_spark_dark": ["spidey:fx_goo_flash"],
  "spidey:shockwave": ["spidey:fx_dust_ring", "spidey:fx_chips", "spidey:fx_crack"],
  "spidey:shockwave_dark": ["spidey:fx_ring_violet", "spidey:fx_goo_chunks"],
  "spidey:claw_slash": ["spidey:fx_metal"],
  "spidey:katana_slash": ["spidey:fx_metal"],
  "spidey:web_burst": ["spidey:fx_web_net"],
  "spidey:web_splat": ["spidey:fx_splat_big"],
  "spidey:electric": ["spidey:fx_bolt2"],
  "spidey:pumpkin_flash": ["spidey:fx_boom_flash", "spidey:fx_fireball"],
  "spidey:cosmic_nova": ["spidey:fx_ring_cosmic", "spidey:cosmic_spark"],
  // a full explosion (not a particle of its own: the first layer is what plays)
  "spidey:fx_fireball": ["spidey:fx_boom_flash", "spidey:fx_embers"]
};
var GROUND_LAYERS = /* @__PURE__ */ new Set(["spidey:fx_dust_ring", "spidey:fx_chips", "spidey:fx_crack"]);

// src/util.ts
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
    const more = LAYERS[id];
    if (!more) return;
    const ground = more.some((m) => GROUND_LAYERS.has(m)) && !!dim.getBlock({ x: loc.x, y: loc.y - 0.7, z: loc.z })?.isValid && !dim.getBlock({ x: loc.x, y: loc.y - 0.7, z: loc.z })?.isAir;
    for (const extra of more) if (ground || !GROUND_LAYERS.has(extra)) dim.spawnParticle(extra, loc);
  } catch {
  }
}
function particleVars(dim, id, loc, vars) {
  try {
    const m = new MolangVariableMap();
    for (const [k, v] of Object.entries(vars)) {
      if (typeof v === "number") m.setFloat("variable." + k, v);
      else m.setVector3("variable." + k, v);
    }
    dim.spawnParticle(id, loc, m);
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
var LETTERBOX = "\xA70\xA71\xA72\xA7r";
var boxed = /* @__PURE__ */ new Set();
function title(p, t, sub = "", stay = 60) {
  const text = boxed.has(p.id) ? LETTERBOX + (t || " ") : t;
  safe(() => p.onScreenDisplay.setTitle(text, { subtitle: sub, fadeInDuration: 8, stayDuration: stay, fadeOutDuration: 16 }));
}
var notes = /* @__PURE__ */ new Map();
function actionbar(p, t) {
  notes.set(p.id, system2.currentTick);
  safe(() => p.onScreenDisplay.setActionBar(t));
}
function noteAge(p) {
  return system2.currentTick - (notes.get(p.id) ?? -9999);
}
function hudBar(p, t) {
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
function healthOf(e) {
  return safe(() => e.getComponent("minecraft:health"));
}
function countItem(p, id) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  if (!inv) return 0;
  let n = 0;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it?.typeId === id) n += it.amount;
  }
  return n;
}
function takeItem(p, id, n) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  if (!inv) return 0;
  let left = n;
  for (let i = 0; i < inv.size && left > 0; i++) {
    const it = inv.getItem(i);
    if (it?.typeId !== id) continue;
    const take = Math.min(left, it.amount);
    left -= take;
    if (take >= it.amount) inv.setItem(i, void 0);
    else {
      it.amount -= take;
      inv.setItem(i, it);
    }
  }
  return n - left;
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
    color: "\xA7c",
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
    color: "\xA77",
    blurb: "A living alien. Far stronger than anything built on Earth: it heals you, hardens on impact and hits like a truck. It also wants to stay, forever.",
    perks: [
      "Strength IV",
      "Resistance III",
      "Regeneration",
      "+4 Strength/Durability/Health ranks",
      "Speed II",
      "Jump Boost III",
      "+40% swing speed",
      "Symbiote powers: Lash, Yank, Explosion, Venom Rage",
      "Bonds with you while worn (darkness until fully bonded)"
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
  },
  {
    id: "amazing",
    name: "Amazing Suit",
    color: "\xA7c",
    blurb: "A sleek suit from another universe: textured red, bright blue and big amber lenses. Built for speed.",
    perks: ["Speed II", "Jump Boost III", "+20% swing speed", "Better dodge"],
    speed: 1,
    jump: 2,
    strength: -1,
    resist: -1,
    swing: 1.2,
    dodge: 0.6
  },
  {
    id: "antivenom",
    name: "Anti-Venom Suit",
    color: "\xA7f",
    blurb: "A white living suit grown from the Echo Cure. It burns away poison and hurts symbiotes on touch.",
    perks: [
      "Strength II",
      "Resistance II",
      "Regeneration",
      "Immune to poison and wither",
      "Double damage to Venom and symbiotes"
    ],
    speed: 0,
    jump: 1,
    strength: 1,
    resist: 1,
    swing: 1.15,
    dodge: 0.55
  },
  {
    id: "integrated",
    name: "Black & Gold Suit",
    color: "\xA76",
    blurb: "Black with golden webbing, stitched together with tech from three universes. The best suit made on Earth.",
    perks: ["Speed II", "Strength II", "Resistance II", "Jump Boost III", "Fire resistance", "+30% swing speed"],
    speed: 1,
    jump: 2,
    strength: 1,
    resist: 1,
    swing: 1.3,
    dodge: 0.7
  },
  {
    id: "doombreaker",
    name: "Doombreaker Suit",
    color: "\xA72",
    blurb: "A spider wearing the tyrant's own armour: Latverian steel over green weave, bolted together out of broken Doombots. Blasts wash over it.",
    perks: [
      "Strength II",
      "Resistance II",
      "Speed II",
      "Jump Boost II",
      "Fire resistance",
      "Half damage from explosions",
      "+20% swing speed"
    ],
    speed: 1,
    jump: 1,
    strength: 1,
    resist: 1,
    swing: 1.2,
    dodge: 0.6
  },
  {
    id: "cosmic",
    name: "Cosmic Suit",
    color: "\xA7b",
    blurb: "Woven by the Loom out of the light between universes. It remembers every world that was saved.",
    perks: [
      "Strength III",
      "Resistance II",
      "Speed II",
      "Jump Boost III",
      "Regeneration",
      "Night vision",
      "+35% swing speed",
      "Best dodge"
    ],
    speed: 1,
    jump: 2,
    strength: 2,
    resist: 1,
    swing: 1.35,
    dodge: 0.8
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
  const m = /^spidey:(homemade|classic|bnd|black|multiverse|amazing|antivenom|integrated|doombreaker|cosmic)_(mask|chest|legs|boots)$/.exec(typeId);
  return m ? m[1] : void 0;
}
function symActive(p, d) {
  return d.powers && worn(p).full === "black";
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
var lockerNote = /* @__PURE__ */ new Set();
var straightToLocker = false;
function intoLocker(fn) {
  straightToLocker = true;
  try {
    fn();
  } finally {
    straightToLocker = false;
  }
}
function lockerCount(p) {
  return Object.values(data(p).locker).reduce((a, b) => a + b, 0);
}
function store(p, id, n) {
  const d = data(p);
  d.locker[id] = (d.locker[id] ?? 0) + n;
  save(p);
  if (straightToLocker || lockerNote.has(p.id)) return;
  lockerNote.add(p.id);
  system3.runTimeout(() => {
    lockerNote.delete(p.id);
    if (valid(p)) safe(() => p.sendMessage("\xA76\xA7lLOCKER\xA7r \xA7fYour inventory is full, so your reward is safe in \xA7eSpider Wheel > Suits > Locker\xA7f."));
  }, 30);
}
function giveReward(p, id, n = 1) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const left = inv ? inv.addItem(new ItemStack(id, n)) : void 0;
  if (!inv) store(p, id, n);
  else if (left) store(p, id, left.amount);
}
function haveItem(p, id) {
  return countItem(p, id) + (data(p).locker[id] ?? 0);
}
function spendItem(p, id, n) {
  const got = takeItem(p, id, n);
  const d = data(p);
  const more = Math.min(n - got, d.locker[id] ?? 0);
  if (more > 0) {
    d.locker[id] -= more;
    if (d.locker[id] <= 0) delete d.locker[id];
    save(p);
  }
  return got + more;
}
function putAway(p, it) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const left = inv ? inv.addItem(it) : it;
  if (!left) return;
  if (suitOfItem(left.typeId)) store(p, left.typeId, left.amount);
  else safe(() => p.dimension.spawnItem(left, p.location));
}
function emptyLocker(p) {
  const d = data(p);
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  if (!inv) return 0;
  let out = 0;
  for (const [id, n] of Object.entries(d.locker)) {
    let left = n;
    while (left > 0) {
      const one2 = safe(() => new ItemStack(id, 1));
      if (!one2) {
        left = 0;
        break;
      }
      const k = Math.min(left, one2.maxAmount);
      one2.amount = k;
      const rest2 = inv.addItem(one2)?.amount ?? 0;
      left -= k - rest2;
      out += k - rest2;
      if (rest2) break;
    }
    if (left > 0) d.locker[id] = left;
    else delete d.locker[id];
  }
  save(p);
  return out;
}
function equipFromInventory(p, suit) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  if (!inv || !eq) return 0;
  const d = data(p);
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
      const old2 = eq.getEquipment(slot);
      eq.setEquipment(slot, it);
      inv.setItem(i, old2);
      moved++;
      return;
    }
    if (!d.locker[want]) return;
    const old = eq.getEquipment(slot);
    if (old && inv.emptySlotsCount < 1) return;
    eq.setEquipment(slot, new ItemStack(want, 1));
    if (old) inv.addItem(old);
    if (--d.locker[want] <= 0) delete d.locker[want];
    moved++;
  });
  save(p);
  return moved;
}
function giveSuit(p, suit) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const room = !straightToLocker && inv && inv.emptySlotsCount >= 4;
  for (let k = 0; k < 4; k++) {
    if (room) giveReward(p, suitPieceId(suit, k));
    else store(p, suitPieceId(suit, k), 1);
  }
}
function forceWear(p, suit) {
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  if (!eq) return;
  SLOTS.forEach((slot, k) => {
    const old = eq.getEquipment(slot);
    if (old && suitOfItem(old.typeId) === suit) return;
    eq.setEquipment(slot, new ItemStack(suitPieceId(suit, k), 1));
    if (old) putAway(p, old);
  });
}
function stripSuit(p, suit, keep) {
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  if (!eq) return 0;
  let n = 0;
  for (const slot of SLOTS) {
    const it = eq.getEquipment(slot);
    if (!it || suitOfItem(it.typeId) !== suit) continue;
    eq.setEquipment(slot, void 0);
    n++;
    if (keep) putAway(p, it);
  }
  return n;
}
function suitPieces(p) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  const ids = /* @__PURE__ */ new Set();
  if (eq) for (const slot of SLOTS) ids.add(safe(() => eq.getEquipment(slot))?.typeId ?? "");
  if (inv) for (let i = 0; i < inv.size; i++) ids.add(inv.getItem(i)?.typeId ?? "");
  for (const id of Object.keys(data(p).locker)) ids.add(id);
  const have = {};
  for (const id of ids) {
    const s = suitOfItem(id);
    if (s) have[s] = (have[s] ?? 0) + 1;
  }
  return have;
}
function ownedSuits(p) {
  const have = suitPieces(p);
  return SUITS.map((s) => s.id).filter((id) => (have[id] ?? 0) === 4);
}

// src/abilities.ts
var organic = (d) => d.hormone >= 2;
var ABILITIES = [
  {
    key: "swing",
    name: "Web Swing",
    color: "\xA7b",
    lock: ItemLockMode.slot,
    optional: false,
    ids: ["spidey:ab_swing", "spidey:ab_swing_organic"],
    variant: (d) => organic(d) ? "spidey:ab_swing_organic" : "spidey:ab_swing",
    owned: (d) => d.powers,
    short: "Hold: swing \xB7 Sneak: launch",
    lore: [
      "\xA7bAbility \xB7 web-swinging",
      "\xA77Hold use: swing (keep holding to chain)",
      "\xA77Let go: fling with a flip",
      "\xA77Sneak + use: point launch",
      "\xA77Jump in mid-air: web wings"
    ]
  },
  {
    key: "webs",
    name: "Web Shot",
    color: "\xA7f",
    lock: ItemLockMode.slot,
    optional: true,
    ids: ["spidey:ab_webs", "spidey:ab_webs_organic"],
    variant: (d) => organic(d) ? "spidey:ab_webs_organic" : "spidey:ab_webs",
    owned: (d) => d.powers,
    short: "Shoot \xB7 Sneak: web strike",
    lore: [
      "\xA7fAbility \xB7 web combat",
      "\xA77Use: web shot (3 hits = webbed up)",
      "\xA77Use on a webbed enemy: yank",
      "\xA77Sneak + use: web strike (zip-kick)"
    ]
  },
  {
    key: "strike",
    name: "Spider Strike",
    color: "\xA7c",
    lock: ItemLockMode.slot,
    optional: true,
    ids: ["spidey:ab_strike"],
    variant: () => "spidey:ab_strike",
    owned: (d) => d.powers,
    short: "Combo \xB7 Sneak: launcher",
    lore: [
      "\xA7cAbility \xB7 combat",
      "\xA77Attack a mob: Strike combo, double damage",
      "\xA77Use: dash to the nearest enemy",
      "\xA77Sneak + attack: launcher \xB7 in the air: air combo",
      "\xA77Full Focus: takedown"
    ]
  },
  {
    key: "gadgets",
    name: "Web Gadgets",
    color: "\xA7e",
    lock: ItemLockMode.slot,
    optional: true,
    ids: ["spidey:ab_gadgets"],
    variant: () => "spidey:ab_gadgets",
    owned: (d) => d.powers,
    short: "Fire \xB7 Sneak: next gadget",
    lore: [
      "\xA7eAbility \xB7 gadgets",
      "\xA77Use: fire the selected gadget",
      "\xA77Sneak + use: switch gadget",
      "\xA77More gadgets unlock as you level up"
    ]
  },
  {
    key: "sense",
    name: "Spider-Sense",
    color: "\xA76",
    lock: ItemLockMode.slot,
    optional: true,
    ids: ["spidey:ab_sense"],
    variant: () => "spidey:ab_sense",
    owned: (d) => d.powers,
    short: "Sense pulse",
    lore: [
      "\xA76Ability \xB7 spider-sense",
      "\xA77Use: sense pulse - reveals and slows",
      "\xA77every enemy around you",
      "\xA77Always on: warns you before hits land"
    ]
  },
  {
    key: "symbiote",
    name: "Symbiote",
    color: "\xA77",
    lock: ItemLockMode.slot,
    optional: true,
    ids: ["spidey:ab_symbiote"],
    variant: () => "spidey:ab_symbiote",
    // only while the full Symbiote Suit is on: take it off and the powers go with it
    owned: (d, p) => symActive(p, d),
    short: "Power \xB7 Sneak: next power",
    lore: [
      "\xA78Ability \xB7 the symbiote",
      "\xA77Use: the selected power",
      "\xA77Sneak + use: switch power",
      "\xA77Tendril Lash \xB7 Symbiote Yank \xB7 Symbiote Explosion \xB7 Venom Rage",
      "\xA78Only while you wear the full Symbiote Suit."
    ]
  },
  {
    key: "power",
    name: "Suit Power",
    color: "\xA76",
    lock: ItemLockMode.slot,
    optional: true,
    ids: ["spidey:ab_power"],
    variant: () => "spidey:ab_power",
    owned: (d) => d.powers,
    short: "Power of your full suit",
    lore: [
      "\xA76Ability \xB7 suit power",
      "\xA77Use: unleash the power of the",
      "\xA77complete suit you are wearing",
      "\xA77Every suit has its own power"
    ]
  },
  {
    key: "wheel",
    name: "Spider Wheel",
    color: "\xA7c",
    lock: ItemLockMode.slot,
    optional: false,
    ids: ["spidey:spider_wheel"],
    variant: () => "spidey:spider_wheel",
    owned: () => true,
    short: "Menu",
    lore: [
      "\xA7cSpider Wheel",
      "\xA77Stats \xB7 Skills \xB7 Suits \xB7 Sagas",
      "\xA77Moves \xB7 Settings \xB7 Rift travel",
      "\xA78Sneak + use: list menu"
    ]
  }
];
var ABILITY_BY_KEY = Object.fromEntries(ABILITIES.map((a) => [a.key, a]));
var BY_ITEM = /* @__PURE__ */ new Map();
for (const a of ABILITIES) for (const id of a.ids) BY_ITEM.set(id, a);
function abilityOf(typeId) {
  return typeId ? BY_ITEM.get(typeId) : void 0;
}
var ABILITY_ITEMS = [...BY_ITEM.keys()];
function styled(a, id) {
  const it = new ItemStack2(id, 1);
  it.lockMode = a.lock;
  it.keepOnDeath = true;
  safe(() => it.setLore(a.lore));
  return it;
}
function active(p, d, a) {
  return a.owned(d, p) && !(a.optional && d.hiddenAbilities.includes(a.key));
}
function firstEmpty(inv, from, to) {
  for (let i = from; i < to; i++) if (!inv.getItem(i)) return i;
  return -1;
}
var TOGGLE_SLOT = 8;
var TOGGLE_HIDE = "spidey:abilities_hide";
var TOGGLE_SHOW = "spidey:abilities_show";
var TOGGLES = [TOGGLE_HIDE, TOGGLE_SHOW];
function toggleItem(open) {
  const it = new ItemStack2(open ? TOGGLE_HIDE : TOGGLE_SHOW, 1);
  it.lockMode = ItemLockMode.slot;
  it.keepOnDeath = true;
  safe(() => it.setLore(open ? ["\xA7cPut your abilities away", "\xA77Tap: your own items come back", "\xA77to the hotbar", "\xA78Sneak + tap: Spider Wheel"] : [
    "\xA7eBring your abilities back",
    "\xA77Tap: abilities return to the hotbar,",
    "\xA77your items go to your inventory",
    "\xA78Sneak + tap: Spider Wheel"
  ]));
  return it;
}
function isOurs(typeId) {
  return !!abilityOf(typeId) || TOGGLES.includes(typeId);
}
function layout(p, d) {
  if (!d.powers) return [];
  return ABILITIES.filter((a) => active(p, d, a)).slice(0, TOGGLE_SLOT);
}
function slotOf(p, d, key) {
  if (!d.powers) return key === "wheel" ? TOGGLE_SLOT : void 0;
  if (!d.abilitiesOpen) return void 0;
  const i = layout(p, d).findIndex((a) => a.key === key);
  return i >= 0 ? i : void 0;
}
function makeRoom(d, inv, slot) {
  const cur = inv.getItem(slot);
  if (!cur) return true;
  if (isOurs(cur.typeId)) {
    inv.setItem(slot, void 0);
    return true;
  }
  if (cur.lockMode === ItemLockMode.slot) return false;
  const spare = firstEmpty(inv, 9, inv.size);
  if (spare < 0) return false;
  inv.setItem(spare, cur);
  inv.setItem(slot, void 0);
  d.stash = d.stash.filter((s) => s.to !== spare && s.from !== slot);
  d.stash.push({ from: slot, to: spare, id: cur.typeId });
  return true;
}
function restoreStash(d, inv) {
  for (const s of d.stash) {
    if (s.from >= TOGGLE_SLOT || inv.getItem(s.from)) continue;
    const it = inv.getItem(s.to);
    if (!it || it.typeId !== s.id) continue;
    inv.setItem(s.from, it);
    inv.setItem(s.to, void 0);
  }
  d.stash = [];
}
function roomCheck(p, d, inv) {
  const want = layout(p, d);
  let need = 0;
  for (let i = 0; i < want.length; i++) {
    const it = inv.getItem(i);
    if (it && !isOurs(it.typeId)) need++;
  }
  let free = 0;
  for (let i = 9; i < inv.size; i++) if (!inv.getItem(i)) free++;
  return { need, free };
}
function setAbilitiesOpen(p, open) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const d = data(p);
  if (!inv || !d.powers) return false;
  if (open) {
    const r = roomCheck(p, d, inv);
    if (r.need > r.free) {
      title(p, "\xA7c\xA7lINVENTORY FULL", `\xA77Free \xA7f${r.need - r.free}\xA77 more slot${r.need - r.free > 1 ? "s" : ""} for your abilities`, 50);
      psound(p, "note.bass", 0.8, 0.7);
      return false;
    }
    d.stash = [];
    d.abilitiesOpen = true;
    save(p);
    ensureAbilities(p, false);
    psound(p, "spidey.thwip", 0.6, 1.4);
    return true;
  }
  d.abilitiesOpen = false;
  save(p);
  ensureAbilities(p, false);
  restoreStash(d, inv);
  save(p);
  psound(p, "spidey.thwip", 0.5, 0.8);
  return true;
}
var roomWarned = /* @__PURE__ */ new Map();
function ensureAbilities(p, announceNew = true) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  if (!inv) return;
  const d = data(p);
  const open = d.abilitiesOpen;
  const target = /* @__PURE__ */ new Map();
  if (!d.powers) target.set(TOGGLE_SLOT, { a: ABILITY_BY_KEY.wheel, id: ABILITY_BY_KEY.wheel.variant(d) });
  else if (open) layout(p, d).forEach((a, i) => target.set(i, { a, id: a.variant(d) }));
  const toggle = d.powers ? open ? TOGGLE_HIDE : TOGGLE_SHOW : void 0;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (!it || !isOurs(it.typeId)) continue;
    if (TOGGLES.includes(it.typeId)) {
      if (i !== TOGGLE_SLOT || it.typeId !== toggle || it.lockMode !== ItemLockMode.slot || !it.keepOnDeath) inv.setItem(i, void 0);
      continue;
    }
    const a = abilityOf(it.typeId);
    const tg = target.get(i);
    if (!tg || tg.a !== a || tg.id !== it.typeId || it.lockMode !== a.lock || !it.keepOnDeath) inv.setItem(i, void 0);
  }
  if (toggle && inv.getItem(TOGGLE_SLOT)?.typeId !== toggle && makeRoom(d, inv, TOGGLE_SLOT)) {
    inv.setItem(TOGGLE_SLOT, toggleItem(open));
  }
  const fresh = [];
  const blocked = [];
  for (const [slot, { a, id }] of target) {
    if (inv.getItem(slot)?.typeId === id) continue;
    if (!makeRoom(d, inv, slot)) {
      blocked.push(a);
      continue;
    }
    inv.setItem(slot, styled(a, id));
    if (!d.abilities.includes(a.key)) {
      d.abilities.push(a.key);
      fresh.push(a);
    }
  }
  save(p);
  if (blocked.length) {
    const now4 = Date.now();
    if (now4 - (roomWarned.get(p.id) ?? 0) > 3e4) {
      roomWarned.set(p.id, now4);
      tell(p, `\xA7cYour inventory is full:\xA77 make room so ${blocked.map((a) => `${a.color}${a.name}\xA77`).join(", ")} can go in your hotbar. Your items are never dropped to make room.`);
    }
  }
  if (fresh.length && announceNew) announce(p, fresh);
}
function announce(p, list) {
  const shown2 = list.filter((a) => a.key !== "wheel");
  if (!shown2.length) return;
  psound(p, "spidey.levelup", 0.8, 1.2);
  if (shown2.length === 1) {
    const a = shown2[0];
    title(p, `${a.color}\xA7l${a.name.toUpperCase()}`, "\xA77New ability in your hotbar", 60);
  } else {
    title(p, "\xA7c\xA7lUNLOCKED!", `\xA7f${shown2.length} new abilities`, 70);
  }
  const lines = shown2.map((a) => `\xA78\u2022 ${a.color}${a.name}\xA77: ${a.short}`);
  tell(p, `\xA76New abilities in your hotbar\xA77 (locked there, kept when you die):
${lines.join("\n")}`);
}
function setAbilityShown(p, key, shown2) {
  const d = data(p);
  const a = ABILITY_BY_KEY[key];
  if (!a?.optional) return;
  d.hiddenAbilities = d.hiddenAbilities.filter((k) => k !== key);
  if (!shown2) d.hiddenAbilities.push(key);
  save(p);
  ensureAbilities(p, false);
}
function abilityShown(d, key) {
  return !d.hiddenAbilities.includes(key);
}

// src/bosses.ts
import { EntityDamageCause as EntityDamageCause3, system as system9, world as world3 } from "@minecraft/server";

// src/dims.ts
import { system as system4 } from "@minecraft/server";
var CITY_DIM = "spidey:earth_96283";
var BATTLE_DIM = "spidey:battleworld";
system4.beforeEvents.startup.subscribe((ev) => {
  for (const id of [CITY_DIM, BATTLE_DIM]) {
    try {
      ev.dimensionRegistry.registerCustomDimension(id);
    } catch (e) {
      console.warn(`[spidey] could not register ${id}: ${e}`);
    }
  }
});

// src/enemies.ts
import { EntityDamageCause as EntityDamageCause2, system as system8 } from "@minecraft/server";

// src/powers.ts
import {
  ButtonState,
  Direction,
  EntityDamageCause,
  GameMode,
  InputButton,
  system as system7
} from "@minecraft/server";

// src/bus.ts
var quest = { kind: () => void 0, at: () => ({ saga: 0, obj: 0, prog: 0 }) };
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

// src/perks.ts
var MOD_SLOTS = 2;
var MODS = [
  { id: "heavy", name: "Heavy Hitter", desc: "+20% damage on every hit.", level: 2, icon: "textures/spidey/ui/menu/m_heavy" },
  {
    id: "shock",
    name: "Shock Absorbers",
    desc: "-40% fall, explosion and projectile damage.",
    level: 4,
    icon: "textures/spidey/ui/menu/m_shock"
  },
  { id: "websaver", name: "Web Saver", desc: "Web shots reload twice as fast.", level: 6, icon: "textures/spidey/ui/menu/m_websaver" },
  { id: "focus", name: "Focus Booster", desc: "+50% Focus from every hit.", level: 8, icon: "textures/spidey/ui/menu/m_focus" },
  {
    id: "recovery",
    name: "Quick Recovery",
    desc: "Regenerate health while you fight.",
    level: 11,
    icon: "textures/spidey/ui/menu/m_recovery"
  },
  { id: "reflex", name: "Spider Reflex", desc: "+15% chance to auto-dodge any hit.", level: 14, icon: "textures/spidey/ui/menu/m_reflex" },
  {
    id: "air",
    name: "Air Superiority",
    desc: "+30% damage while you are in the air.",
    level: 17,
    icon: "textures/spidey/ui/menu/m_air"
  },
  { id: "gadgeteer", name: "Gadgeteer", desc: "Gadgets recharge 25% faster.", level: 20, icon: "textures/spidey/ui/menu/m_gadgeteer" }
];
var MOD_BY_ID = Object.fromEntries(MODS.map((m) => [m.id, m]));
function hasMod(d, id) {
  return d.mods.includes(id);
}
function modUnlocked(d, m) {
  return d.hero.level >= m.level;
}
var BRANCHES = [
  { id: "fighter", name: "Fighter", color: "\xA7c", blurb: "Combos, launchers and takedowns." },
  { id: "tech", name: "Tech", color: "\xA7b", blurb: "Gadgets, drones and shields." },
  { id: "traversal", name: "Traversal", color: "\xA7a", blurb: "Swinging, launching and diving." }
];
var SKILLS = [
  { id: "combo_master", branch: "fighter", tier: 1, name: "Combo Master", desc: "Combos last 50% longer between hits." },
  { id: "launcher_plus", branch: "fighter", tier: 2, name: "Bigger Launcher", desc: "Launchers deal +4 damage and go higher." },
  { id: "takedown_plus", branch: "fighter", tier: 3, name: "Quick Takedown", desc: "Takedowns need only 75% Focus." },
  { id: "finisher_heal", branch: "fighter", tier: 4, name: "Second Wind", desc: "Every takedown heals 6 health." },
  { id: "gadget_overclock", branch: "tech", tier: 1, name: "Overclock", desc: "Gadgets recharge 15% faster." },
  { id: "shock_web", branch: "tech", tier: 2, name: "Chain Lightning", desc: "Electric Web jumps to 3 more enemies." },
  { id: "double_drones", branch: "tech", tier: 3, name: "Drone Squad", desc: "Spider-Drones: two extra drones." },
  { id: "shield_plus", branch: "tech", tier: 4, name: "Reinforced Shield", desc: "Web Shield takes 6 more hits." },
  { id: "swing_boost", branch: "traversal", tier: 1, name: "Swing Boost", desc: "+10% swing speed." },
  { id: "launch_plus", branch: "traversal", tier: 2, name: "Point Launch+", desc: "Point launches fling you higher and farther." },
  { id: "dive_master", branch: "traversal", tier: 3, name: "Dive Bomb", desc: "Dive slams hit +4 harder in a 50% bigger area." },
  { id: "wall_sprint", branch: "traversal", tier: 4, name: "Wall Sprint", desc: "Crawl and run on walls much faster." }
];
var SKILL_BY_ID = Object.fromEntries(SKILLS.map((s) => [s.id, s]));
function hasSkill(d, id) {
  return d.skills.includes(id);
}
function skillPointsEarned(d) {
  return Math.max(0, d.hero.level - 1) + d.done.length * 2 + 1;
}
function skillPoints(d) {
  return Math.max(0, skillPointsEarned(d) - d.skills.length);
}
function canLearn(d, s) {
  if (hasSkill(d, s.id)) return { ok: false, why: "Learned" };
  const prev = SKILLS.find((k) => k.branch === s.branch && k.tier === s.tier - 1);
  if (prev && !hasSkill(d, prev.id)) return { ok: false, why: `Needs ${prev.name}` };
  if (skillPoints(d) < 1) return { ok: false, why: "No skill points" };
  return { ok: true, why: "" };
}

// src/lines.ts
import { system as system5 } from "@minecraft/server";
var LINE_WEB = 0;
var LINE_DARK = 1;
var LINE_TENDRIL = 2;
var LINE_ZAP = 3;
var FROM_RHAND_UP = 1;
var FROM_LHAND_UP = 2;
var FROM_RHAND = 3;
var FROM_BACK = 5;
var FROM_CHEST = 6;
var FROM = [
  [0, 0, 0],
  [0.42, 2.05, 0.2],
  [-0.42, 2.05, 0.2],
  [0.36, 1.32, 0.7],
  [-0.36, 1.32, 0.7],
  [0, 1.3, -0.25],
  [0, 1.2, 0.2]
];
var lastAt = /* @__PURE__ */ new Map();
var owners = /* @__PURE__ */ new Map();
function bodyPoint(p, from) {
  const [r, u, f] = FROM[from] ?? FROM[0];
  const yaw = playerYaw(p) * Math.PI / 180;
  const l = p.location;
  return {
    x: l.x - Math.cos(yaw) * r - Math.sin(yaw) * f,
    y: l.y + u,
    z: l.z - Math.sin(yaw) * r + Math.cos(yaw) * f
  };
}
function spawnLine(dim, at3, to, kind) {
  const e = safe(() => dim.spawnEntity("spidey:web_line", at3));
  if (!e) return void 0;
  safe(() => e.setProperty("spidey:kind", kind));
  safe(() => e.teleport(at3, { rotation: { x: 0, y: 0 } }));
  lastAt.set(e.id, at3);
  aimLine(e, at3, to);
  return e;
}
function playerLine(p, to, kind, from = FROM_CHEST) {
  const start = bodyPoint(p, from);
  const e = spawnLine(p.dimension, start, to, kind);
  if (!e) return void 0;
  if (attach(p, e)) {
    safe(() => e.setProperty("spidey:from", from));
    owners.set(e.id, { p, from });
    aimLine(e, start, to);
  }
  return e;
}
function aimLine(e, at3, to) {
  if (!valid(e)) return;
  const own = owners.get(e.id);
  if (own && valid(own.p)) {
    at3 = bodyPoint(own.p, own.from);
  } else {
    const prev = lastAt.get(e.id);
    if (!prev || V.dist(prev, at3) > 0.02) {
      safe(() => e.teleport(at3, { rotation: { x: 0, y: 0 } }));
      lastAt.set(e.id, at3);
    }
  }
  const d = V.sub(to, at3);
  const r = (n) => Math.round(clamp(n, -127.9, 127.9) * 100) / 100;
  safe(() => {
    e.setProperty("spidey:dx", r(d.x));
    e.setProperty("spidey:dy", r(d.y));
    e.setProperty("spidey:dz", r(d.z));
  });
}
function killLine(e) {
  if (!e) return;
  lastAt.delete(e.id);
  owners.delete(e.id);
  if (valid(e)) safe(() => e.remove());
}
function flashLine(dim, ticks, kind, ends, retract = 3) {
  const first = ends();
  if (!first) return;
  runFlash(spawnLine(dim, first.at, first.to, kind), ticks, ends, retract);
}
function flashPlayerLine(p, ticks, kind, to, retract = 3, from = FROM_CHEST) {
  const first = safe(to);
  if (!first) return;
  runFlash(playerLine(p, first, kind, from), ticks, () => {
    if (!valid(p)) return void 0;
    const end = to();
    return end ? { at: bodyPoint(p, from), to: end } : void 0;
  }, retract);
}
function runFlash(e, ticks, ends, retract) {
  if (!e) return;
  let t = 0;
  const id = system5.runInterval(() => {
    t++;
    const cur = t < ticks ? safe(() => ends()) : void 0;
    if (!cur || !valid(e) || t >= ticks + retract) {
      system5.clearRun(id);
      killLine(e);
      return;
    }
    if (t >= ticks - retract) aimLine(e, cur.at, V.add(cur.at, V.mul(V.sub(cur.to, cur.at), 0.05)));
    else aimLine(e, cur.at, cur.to);
  }, 1);
}
var AURA = "spidey:aura";
var anchors = /* @__PURE__ */ new Map();
var sentYaw = /* @__PURE__ */ new Map();
var SHOULDER_ARG = Math.atan2(-0.1, 0.4);
function vehicleOf(e) {
  return safe(() => e.getComponent("minecraft:riding")?.entityRidingOn);
}
var wrap = (a) => a - 360 * Math.round(a / 360);
function playerYaw(p) {
  const a = anchors.get(p.id)?.aura;
  const head2 = safe(() => p.getRotation().y, 0) ?? 0;
  if (!valid(a)) return head2;
  const dx = a.location.x - p.location.x;
  const dz = a.location.z - p.location.z;
  if (Math.hypot(dx, dz) < 0.3 || Math.hypot(dx, dz) > 0.6) return head2;
  return wrap((Math.atan2(dz, dx) - SHOULDER_ARG) * 180 / Math.PI);
}
function onLeftShoulder(p, a) {
  const yaw = (safe(() => p.getRotation().y, 0) ?? 0) * Math.PI / 180;
  const dx = a.location.x - p.location.x;
  const dz = a.location.z - p.location.z;
  return -(dx * Math.cos(yaw) + dz * Math.sin(yaw)) < 0;
}
function spawnAura(p) {
  const a = safe(() => p.dimension.spawnEntity(AURA, p.getHeadLocation()));
  if (!a) return void 0;
  KEEP.add(a.id);
  if (!safe(() => p.getComponent("minecraft:rideable")?.addRider(a), false) || !onLeftShoulder(p, a)) {
    killAura(a);
    return void 0;
  }
  return a;
}
function killAura(a) {
  if (!a) return;
  KEEP.delete(a.id);
  if (valid(a)) safe(() => a.remove());
}
function auraFor(p, an) {
  const a = an.aura;
  if (valid(a) && a.dimension.id === p.dimension.id && (vehicleOf(a)?.id === p.id || safe(() => p.getComponent("minecraft:rideable")?.addRider(a), false))) {
    return a;
  }
  killAura(a);
  an.aura = spawnAura(p);
  return an.aura;
}
function sendYaw(e, yaw, force = false) {
  const last = sentYaw.get(e.id);
  if (!force && last !== void 0 && Math.abs(wrap(yaw - last)) < 0.25) return;
  sentYaw.set(e.id, yaw);
  safe(() => e.setProperty("spidey:pyaw", Math.round(yaw * 10) / 10));
}
function attach(p, e) {
  let an = anchors.get(p.id);
  if (!an) {
    an = { riders: /* @__PURE__ */ new Set(), idle: 0 };
    anchors.set(p.id, an);
  }
  const a = auraFor(p, an);
  if (!a || !safe(() => a.getComponent("minecraft:rideable")?.addRider(e), false)) return false;
  an.riders.add(e);
  an.idle = 0;
  sendYaw(e, playerYaw(p), true);
  return true;
}
function isAttached(e) {
  if (!valid(e)) return false;
  return vehicleOf(e)?.typeId === AURA;
}
function tickAttach(p) {
  const an = anchors.get(p.id);
  if (!an) return;
  if (system5.currentTick % 5 === 0) {
    for (const e of an.riders) {
      const id = safe(() => e.id);
      if (!valid(e)) {
        an.riders.delete(e);
        if (id) sentYaw.delete(id);
      }
    }
    if (!an.riders.size) {
      if (++an.idle > 20) dropAttach(p.id);
      return;
    }
    an.idle = 0;
    const a = auraFor(p, an);
    if (!a) return;
    for (const e of an.riders) {
      if (vehicleOf(e)?.id === a.id) continue;
      if (e.dimension.id !== p.dimension.id) safe(() => e.teleport(p.location, { dimension: p.dimension }));
      safe(() => a.getComponent("minecraft:rideable")?.addRider(e));
    }
  }
  if (!an.riders.size) return;
  const yaw = playerYaw(p);
  for (const e of an.riders) if (valid(e)) sendYaw(e, yaw);
}
function dropAttach(id) {
  const an = anchors.get(id);
  if (!an) return;
  anchors.delete(id);
  for (const e of an.riders) sentYaw.delete(safe(() => e.id) ?? "");
  killAura(an.aura);
}
function sweepProps(dim, at3) {
  for (const type of ["spidey:web_line", "spidey:spider_drone", "spidey:web_shield", "spidey:sym_aura", AURA]) {
    const list = safe(() => dim.getEntities({ type, location: at3, maxDistance: 160 }), []) ?? [];
    for (const e of list) if (!lastAt.has(e.id) && !KEEP.has(e.id)) safe(() => e.remove());
  }
}
var KEEP = /* @__PURE__ */ new Set();

// src/pose.ts
import { system as system6 } from "@minecraft/server";
var POSE = "spidey.pose";
var ACT = "spidey.act";
var current = /* @__PURE__ */ new Map();
var poseLog = { on: false };
var AIR_STOP = "q.is_on_ground || q.is_in_water || q.is_riding";
function pose(p, name, stop = AIR_STOP, blendOut = 0.25) {
  const cur = current.get(p.id);
  if (cur?.name === name) return;
  current.set(p.id, { name, since: system6.currentTick });
  if (poseLog.on) console.warn(`[spidey] pose ${name} (${p.name})`);
  safe(() => p.playAnimation(`animation.spidey.player.${name}`, {
    controller: POSE,
    blendOutTime: blendOut,
    stopExpression: stop
  }));
}
var MOVES = /* @__PURE__ */ new Set(["walk", "run", "jump_r", "jump_l", "leap_r", "leap_l"]);
function isMove(name) {
  return !!name && MOVES.has(name);
}
function repose(p, name, stop = AIR_STOP, blendOut = 0.25) {
  current.delete(p.id);
  pose(p, name, stop, blendOut);
}
function clearPose(p) {
  if (!current.has(p.id)) return;
  if (poseLog.on) console.warn(`[spidey] pose cleared (was ${current.get(p.id)?.name})`);
  current.delete(p.id);
  safe(() => p.playAnimation("animation.spidey.player.stop", { controller: POSE, blendOutTime: 0.2 }));
}
function poseName(p) {
  return current.get(p.id)?.name;
}
function poseAge(p) {
  const c = current.get(p.id);
  return c ? system6.currentTick - c.since : 9999;
}
function act(p, name, blendOut = 0.12) {
  safe(() => p.playAnimation(`animation.spidey.player.${name}`, { controller: ACT, blendOutTime: blendOut }));
}
function landed(p) {
  const c = current.get(p.id);
  if (!c) return;
  if (c.name.startsWith("land_")) {
    if (system6.currentTick - c.since > 20) current.delete(p.id);
    return;
  }
  current.delete(p.id);
}
function dropPose(id) {
  current.delete(id);
}

// src/stats.ts
var MAX_RANK = 20;
var MAX_LEVEL = 60;
var STATS = [
  { key: "strength", name: "Strength", color: "\xA7c", icon: "textures/spidey/ui/menu/st_strength", desc: "Hit harder, send enemies flying" },
  { key: "durability", name: "Durability", color: "\xA76", icon: "textures/spidey/ui/menu/st_durability", desc: "Take less damage" },
  { key: "health", name: "Health", color: "\xA7a", icon: "textures/spidey/ui/menu/st_health", desc: "More hearts, then regeneration" },
  { key: "speed", name: "Speed", color: "\xA7b", icon: "textures/spidey/ui/menu/st_speed", desc: "Run, swing and climb faster" },
  { key: "sense", name: "Spider-Sense", color: "\xA7e", icon: "textures/spidey/ui/menu/st_sense", desc: "Earlier warnings, auto-dodge" },
  { key: "webs", name: "Web Power", color: "\xA7f", icon: "textures/spidey/ui/menu/st_webs", desc: "Longer, stronger webs, faster gadgets" }
];
var SYMBIOTE_BONUS = { strength: 8, durability: 8, health: 6, speed: 4, sense: 3, webs: 2 };
function xpToNext(level) {
  return 40 + level * 25;
}
function rank(d, key, symbiote4 = false) {
  const base = d.powers ? d.hero.ranks[key] ?? 0 : 0;
  return symbiote4 && d.powers ? base + SYMBIOTE_BONUS[key] : base;
}
function meleeBonus(d, sym) {
  if (!d.powers) return 0;
  const base = 2 + rank(d, "strength", sym) * 0.5;
  return Math.round((sym ? base * 1.5 + 2 : base) * 10) / 10;
}
function knockScale(d, sym) {
  return 1 + rank(d, "strength", sym) * 0.06;
}
function damageReduction(d, sym) {
  if (!d.powers) return 0;
  return Math.min(0.7, rank(d, "durability", sym) * 0.025 + (sym ? 0.15 : 0));
}
function extraHearts(d, sym) {
  return Math.floor(rank(d, "health", sym) / 2) * 2;
}
function regenLevel(d, sym) {
  const h = rank(d, "health", sym);
  return h >= 20 ? 1 : h >= 10 ? 0 : -1;
}
function speedAmp(d, sym) {
  if (!d.powers) return -1;
  const s = rank(d, "speed", sym);
  return s >= 20 ? 3 : s >= 13 ? 2 : s >= 6 ? 1 : 0;
}
function swingBoost(d, sym) {
  return 1 + rank(d, "speed", sym) * 0.025;
}
function senseRange(d, sym) {
  return 10 + rank(d, "sense", sym) * 0.75;
}
function autoDodge(d, sym) {
  return Math.min(0.45, rank(d, "sense", sym) * 0.022);
}
function webRange(d, sym = false) {
  return 28 + rank(d, "webs", sym) * 1.2;
}
function webDamage(d, sym = false) {
  return 1 + rank(d, "webs", sym) * 0.25;
}
function gadgetCooldown(d) {
  return 1 - Math.min(0.6, rank(d, "webs") * 0.03);
}
function statEffect(d, key, sym) {
  const pct2 = (v) => `${Math.round(v * 100)}%`;
  switch (key) {
    case "strength":
      return `+${meleeBonus(d, sym)} damage per hit \xB7 ${pct2(knockScale(d, sym))} knockback`;
    case "durability":
      return `-${pct2(damageReduction(d, sym))} damage taken`;
    case "health": {
      const r = regenLevel(d, sym);
      return `+${extraHearts(d, sym)} hearts${r >= 0 ? ` \xB7 Regeneration ${r + 1}` : " \xB7 regen at 10"}`;
    }
    case "speed":
      return `Speed ${speedAmp(d, sym) + 1} \xB7 ${pct2(swingBoost(d, sym))} swing speed`;
    case "sense":
      return `${senseRange(d, sym).toFixed(1)} block range \xB7 ${pct2(autoDodge(d, sym))} auto-dodge`;
    case "webs":
      return `${Math.round(webRange(d, sym))} block webs \xB7 ${webDamage(d, sym).toFixed(1)} dmg \xB7 -${pct2(1 - gadgetCooldown(d))} gadget time`;
  }
  return "";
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
  title(p, `\xA76\xA7lLEVEL ${h.level}`, `\xA7e+${h.points}\xA7f stat point${h.points === 1 ? "" : "s"} to spend`, 60);
  particle(p.dimension, "spidey:gold", V.add(p.location, { x: 0, y: 0.2, z: 0 }));
}
function spend(p, key, n = 1) {
  const d = data(p);
  const h = d.hero;
  let done = 0;
  while (done < n && h.points > 0 && (h.ranks[key] ?? 0) < MAX_RANK) {
    h.ranks[key] = (h.ranks[key] ?? 0) + 1;
    h.points--;
    done++;
  }
  if (done) {
    save(p);
    psound(p, "spidey.levelup", 0.6, 1.2 + Math.min(0.6, (h.ranks[key] ?? 0) * 0.03));
  }
  return done;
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
function strengthAmp(d, sym) {
  if (!d.powers) return -1;
  const r = rank(d, "strength", sym);
  return r >= 15 ? 2 : r >= 8 ? 1 : 0;
}
function resistAmp(d, sym) {
  const r = rank(d, "durability", sym);
  return r >= 20 ? 2 : r >= 14 ? 1 : r >= 8 ? 0 : -1;
}
function bonusPoints(p, n) {
  const d = data(p);
  d.hero.points += n;
  save(p);
  safe(() => p.sendMessage(`\xA76+${n} stat points\xA77 \xB7 spend them in Spider Wheel > Stats`));
}

// src/powers.ts
var swingLog = { on: false };
var states = /* @__PURE__ */ new Map();
function state(p) {
  let s = states.get(p.id);
  if (!s) {
    s = {
      crawl: false,
      wallRun: false,
      kicks: 0,
      glide: false,
      slam: false,
      stance: false,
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
      sneakSince: -1,
      pulseReady: 0,
      lastSneakTap: -100,
      dashReady: 0,
      counterUntil: 0,
      chain: 0,
      windAt: 0,
      gait: -5,
      lead: "r",
      threats: [],
      threatUntil: 0
    };
    states.set(p.id, s);
  }
  return s;
}
function dropState(id) {
  states.delete(id);
  clearRope(id);
}
function markAlert(p) {
  state(p).lastAlert = system7.currentTick;
}
function addFocus(p, n) {
  const s = state(p);
  if (n > 0 && hasMod(data(p), "focus")) n *= 1.5;
  const before = s.focus;
  s.focus = clamp(s.focus + n, 0, 100);
  if (before < 100 && s.focus >= 100) {
    psound(p, "spidey.combo", 0.8, 1.2);
    particle(p.dimension, "spidey:focus", p.location);
    actionbar(p, "\xA76\xA7lFOCUS FULL \xA7r\xA77- sneak + hit a weakened enemy for a Takedown");
    s.lastAlert = system7.currentTick;
  }
}
function symbiote(p, d) {
  return symActive(p, d);
}
var ropes = /* @__PURE__ */ new Map();
var LEAD = 0.5;
function ropeKind(p) {
  return symbiote(p, data(p)) ? LINE_DARK : LINE_WEB;
}
function setRope(p, anchor, h = "r", from) {
  clearRope(p);
  const e = playerLine(p, anchor, ropeKind(p), from ?? (h === "r" ? FROM_RHAND_UP : FROM_LHAND_UP));
  if (e) ropes.set(p.id, e);
}
function aimRope(p, anchor, hand2, vel) {
  const e = ropes.get(p.id);
  if (e) aimLine(e, hand2, V.sub(anchor, V.mul(vel, LEAD)));
}
function clearRope(p) {
  const id = typeof p === "string" ? p : p.id;
  killLine(ropes.get(id));
  ropes.delete(id);
}
function webTether(p, target, ticks) {
  flashPlayerLine(
    p,
    ticks,
    ropeKind(p),
    () => valid(target) ? V.add(target.location, { x: 0, y: 1, z: 0 }) : void 0,
    3,
    FROM_RHAND
  );
}
function setVelocity(p, v) {
  const fl = states.get(p.id)?.flight;
  if (fl) fl.vel = { ...v };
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
function drive(p, v) {
  const k = wdata().push || 1;
  setVelocity(p, { x: v.x / k, y: v.y, z: v.z / k });
}
function trust(v, measured) {
  const side2 = Math.hypot(measured.x - v.x, measured.z - v.z) > 0.35 ? 0.6 : 0;
  const up = Math.abs(measured.y - v.y) > 0.3 ? 0.7 : 0;
  return { x: v.x + (measured.x - v.x) * side2, y: v.y + (measured.y - v.y) * up, z: v.z + (measured.z - v.z) * side2 };
}
var pushSaved = 0;
function learnPush(v, before, measured) {
  const w = wdata();
  if (w.kbMode === "add") return;
  const h = Math.hypot(v.x, v.z), m = Math.hypot(measured.x, measured.z);
  if (!before || h < 0.45 || m < 0.25 || Math.hypot(v.x - before.x, v.z - before.z) > 0.1) return;
  if ((v.x * measured.x + v.z * measured.z) / (h * m) < 0.985) return;
  const seen = m / h * (w.push || 1);
  if (seen < 0.55 || seen > 1.12) return;
  w.push = clamp((w.push || 1) + (seen - (w.push || 1)) * 0.07, 0.62, 1.06);
  if (Math.abs(w.push - pushSaved) > 0.03) {
    pushSaved = w.push;
    wsave();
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
  actionbar(p, "\xA7cYour arms can't take the strain! \xA77Get your powers first (Spider Wheel > Sagas, or Quick Start).");
  return false;
}
function spendWeb(p, organic2, d) {
  d.stats.webs++;
  progress(p, "web");
  if (organic2) {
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
  if (Math.random() < rank(d, "webs") * 0.025) return;
  if (dur.damage + 1 >= dur.maxDurability) {
    inv.setItem(slot, void 0);
    psound(p, "random.break");
    actionbar(p, "\xA7cYour web shooters are out of fluid! \xA77Craft new ones or repair with Web Fluid.");
    return;
  }
  dur.damage = dur.damage + 1;
  inv.setItem(slot, it);
}
var SWING_TOOLS = ["spidey:ab_swing", "spidey:ab_swing_organic", "spidey:web_shooter"];
var WEB_TOOLS = [...SWING_TOOLS];
var isOrganic = (item) => item.typeId.endsWith("_organic");
function webPress(p, item, source) {
  const s = state(p);
  const now4 = system7.currentTick;
  if (source === "start") {
    s.holdMode = true;
    s.holding = true;
    if (s.swing && s.swing.ticks <= 3) s.swing.held = true;
  }
  if (now4 - s.pressTick <= 3) return;
  s.pressTick = now4;
  const d = data(p);
  if (!canUseWebs(p, d)) return;
  const organic2 = isOrganic(item);
  if (s.swing) {
    release(p, true);
    return;
  }
  if (p.isSneaking) {
    zip(p, organic2, d);
    return;
  }
  attach2(p, organic2, d, source === "start" || s.holdMode);
}
function aimTarget(p, range, cone = 0.82) {
  const direct = lookTarget(p, range);
  if (direct) return direct;
  const head2 = p.getHeadLocation();
  const look = p.getViewDirection();
  let best;
  let bestScore = -1;
  for (const e of mobsNear(p, p.location, range)) {
    const to = V.sub(bodyCenter(e), head2);
    const dist = V.len(to);
    const dot = V.dot(V.mul(to, 1 / (dist || 1)), look);
    if (dot < cone) continue;
    const hostile = safe(() => e.matches({ families: ["monster"] }), false) || isBoss(e) || e.typeId.startsWith("spidey:");
    const score = dot * 2 - dist / range + (hostile ? 0.15 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}
function mobsNear(p, at3, r) {
  const list = safe(() => p.dimension.getEntities({ location: at3, maxDistance: r }), []) ?? [];
  return list.filter((e) => e.id !== p.id && valid(e) && !NOT_TARGETS.has(e.typeId) && isShootable(e) && !safe(() => e.getComponent("minecraft:is_tamed"), void 0));
}
function shotPress(p, item) {
  const s = state(p);
  const now4 = system7.currentTick;
  if (now4 - s.pressTick <= 3) return false;
  s.pressTick = now4;
  const d = data(p);
  if (!canUseWebs(p, d)) return false;
  const organic2 = isOrganic(item);
  const target = aimTarget(p, webRange(d));
  if (!target) {
    actionbar(p, "\xA77No target in sight");
    return false;
  }
  if (p.isSneaking) webStrike(p, target, organic2, d);
  else if (webbedLevel(target) >= 3) yank(p, target, organic2, d);
  else webShot(p, target, organic2, d);
  return true;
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
  return hits.map((h) => h.entity).find((e) => valid(e) && !NOT_TARGETS.has(e.typeId) && isShootable(e));
}
function bodyCenter(e) {
  const head2 = safe(() => e.getHeadLocation());
  const h = head2 ? Math.max(0.3, head2.y - e.location.y) : 1.6;
  return V.add(e.location, { x: 0, y: Math.max(0.2, h * 0.58), z: 0 });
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
  return w && w.until > system7.currentTick ? w.n : 0;
}
function webEntity(e, levels, by) {
  const now4 = system7.currentTick;
  const cur = webbedLevel(e);
  const n = Math.min(3, cur + levels);
  webbed.set(e.id, { n, until: now4 + 140 });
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
    const dim = e.dimension;
    const b = safe(() => dim.getBlock(feet));
    if (b && b.isAir && e.typeId !== "minecraft:player") {
      safe(() => b.setType("minecraft:web"));
      const clean = (tries) => {
        const bb = safe(() => dim.getBlock(feet));
        if (bb?.typeId === "minecraft:web") safe(() => bb.setType("minecraft:air"));
        else if (!bb && tries > 0) system7.runTimeout(() => clean(tries - 1), 200);
      };
      system7.runTimeout(() => clean(30), 80);
    }
    if (by) {
      actionbar(by, "\xA7fWEBBED UP! \xA77Use your webs on them again to \xA7eyank\xA77 them.");
      addFocus(by, 8);
    }
  }
  return n;
}
function webShot(p, target, organic2, d) {
  const s = state(p);
  const h = s.nextHand;
  s.nextHand = h === "r" ? "l" : "r";
  const from = handPos(p, h);
  const speed = 2.6 + rank(d, "webs") * 0.04;
  const at3 = bodyCenter(target);
  const ticks = V.dist(from, at3) / speed;
  const aim = V.norm(V.sub(V.add(at3, { x: 0, y: 0.01 * ticks * ticks, z: 0 }), from));
  const ball2 = safe(() => p.dimension.spawnEntity("spidey:web_ball", V.add(from, V.mul(aim, 0.8))));
  if (!ball2) return;
  const proj = safe(() => ball2.getComponent("minecraft:projectile"));
  if (proj) {
    proj.owner = p;
    proj.shoot(V.mul(aim, speed), { uncertainty: 0 });
  }
  sound(p.dimension, "spidey.thwip", from, 0.9, rand(1.1, 1.3));
  act(p, h === "r" ? "thwip_r" : "thwip_l");
  spendWeb(p, organic2, d);
  save(p);
  guideWeb(p, ball2, target);
}
function guideWeb(p, ball2, target) {
  const id = ball2.id;
  const dim = ball2.dimension;
  const g = { target, last: { ...ball2.location } };
  guided.set(id, g);
  let ticks = 0;
  const h = system7.runInterval(() => {
    if (++ticks > 30 || !valid(ball2) || !valid(target) || handledBalls.has(id)) {
      system7.clearRun(h);
      system7.runTimeout(() => guided.delete(id), 2);
      return;
    }
    const now4 = { ...ball2.location };
    line(dim, webParticle(p), g.last, now4, 0.3, 12);
    const near2 = passedNear(g.last, now4, target);
    g.last = now4;
    if (!near2) return;
    system7.clearRun(h);
    guided.delete(id);
    safe(() => ball2.remove());
    onWebBallHit(id, p, dim, target, near2);
  }, 1);
}
function passedNear(a, b, target) {
  if (!valid(target)) return void 0;
  const c = bodyCenter(target);
  const seg = V.sub(b, a);
  const len2 = V.dot(seg, seg);
  const t = len2 > 0 ? Math.max(0, Math.min(1, V.dot(V.sub(c, a), seg) / len2)) : 0;
  const closest = V.add(a, V.mul(seg, t));
  return V.dist(closest, c) <= 0.95 ? closest : void 0;
}
var guided = /* @__PURE__ */ new Map();
var handledBalls = /* @__PURE__ */ new Set();
var bombs = /* @__PURE__ */ new Set();
function onWebBallHit(ballId, owner, dim, hit, at3) {
  if (handledBalls.has(ballId)) return;
  handledBalls.add(ballId);
  system7.runTimeout(() => handledBalls.delete(ballId), 40);
  const g = guided.get(ballId);
  guided.delete(ballId);
  if (!hit && g) {
    const near2 = passedNear(g.last, at3, g.target);
    if (near2) {
      hit = g.target;
      at3 = near2;
    }
  }
  const p = owner && safe(() => owner.typeId) === "minecraft:player" ? owner : void 0;
  if (bombs.delete(ballId)) {
    bombBurst(dim, at3, p);
    return;
  }
  particle(dim, "spidey:web_splat", at3);
  if (!hit || !valid(hit)) return;
  webEntity(hit, 1, p);
  if (p && valid(p) && isShootable(hit)) {
    const d = data(p);
    const dmg = webDamage(d, symActive(p, d));
    safe(() => hit.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
  }
}
function yank(p, target, organic2, d) {
  webTether(p, target, 9);
  act(p, "yank");
  sound(p.dimension, "spidey.zip", p.location, 1, 1.3);
  const to = V.norm(V.sub(p.location, target.location));
  safe(() => target.applyKnockback({ x: to.x * 1.6, z: to.z * 1.6 }, 0.55));
  webbed.delete(target.id);
  spendWeb(p, organic2, d);
  system7.runTimeout(() => {
    if (!valid(target) || !valid(p)) return;
    const dmg = 4 + meleeBonus(d, symbiote(p, d));
    safe(() => target.applyKnockback({ x: 0, z: 0 }, -1.4));
    safe(() => target.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
    particle(target.dimension, "spidey:shockwave", target.location);
    particle(target.dimension, "spidey:hit_spark", V.add(target.location, { x: 0, y: 0.8, z: 0 }));
    sound(target.dimension, "spidey.heavy_impact", target.location, 0.8, 1.2);
    addFocus(p, 12);
    addXp(p, 4);
  }, 9);
}
function webStrike(p, target, organic2, d) {
  const s = state(p);
  s.zip = { target: V.add(target.location, { x: 0, y: 1, z: 0 }), ticks: 0, organic: organic2, strike: target.id };
  s.swing = void 0;
  s.glide = false;
  s.crawl = false;
  setRope(p, s.zip.target, "r", FROM_RHAND);
  particle(p.dimension, "spidey:web_splat", s.zip.target);
  sound(p.dimension, "spidey.zip", p.location, 1, rand(1.1, 1.25));
  act(p, "thwip_both");
  repose(p, "zip", "q.is_in_water");
  spendWeb(p, organic2, d);
  save(p);
}
function findAnchor(p, d, h) {
  const head2 = p.getHeadLocation();
  const view = p.getViewDirection();
  const yaw = p.getRotation().y;
  const vel = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  const hv = { x: vel.x, y: 0, z: vel.z };
  const look = yawDir(yaw);
  const speed = V.len(hv);
  const fast = clamp((speed - 0.4) / 1, 0, 1);
  const fwd = speed > 0.25 ? V.norm(V.add(V.mul(look, 0.65 - fast * 0.2), V.mul(V.norm(hv), 0.35 + fast * 0.2))) : look;
  const wantHeight = 14 + fast * 5;
  const wantAhead = 10 + fast * 8;
  const floor = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
    maxDistance: 48,
    includePassableBlocks: false,
    includeLiquidBlocks: true
  }));
  const floorY = floor ? floor.block.location.y + 1 : void 0;
  const side2 = V.mul(rightOf(yaw), h === "r" ? 1 : -1);
  const range = 16 + webRange(d);
  const ray = (dir) => safe(() => p.dimension.getBlockFromRay(head2, dir, {
    maxDistance: range,
    includeLiquidBlocks: false,
    includePassableBlocks: false
  }));
  const ok = (pos) => pos.y >= head2.y + 3 && V.dist(pos, head2) >= 6;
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
      const rel = V.sub(pos, head2);
      const ahead = V.dot(rel, fwd);
      if (ahead < 1) continue;
      const height = rel.y;
      const bottom = pos.y - V.dist(pos, head2);
      const scrape = floorY === void 0 ? 0 : Math.max(0, floorY + 2.5 - bottom) * 0.5;
      const score = -Math.abs(height - wantHeight) * 0.6 - Math.abs(ahead - wantAhead) * 0.45 + (V.dot(rel, side2) > 0 ? 2 : 0) - scrape;
      if (score > bestScore) {
        bestScore = score;
        best = pos;
      }
    }
  }
  if (best) {
    const rel = V.sub(best, head2);
    const ahead = V.dot(rel, fwd);
    const lat = V.sub({ x: rel.x, y: 0, z: rel.z }, V.mul(fwd, ahead));
    return { pos: best, pivot: V.sub(best, V.mul(lat, 0.7)), sky: false };
  }
  if (!d.settings.skyAnchor) return void 0;
  const sky = V.add(head2, V.add(V.mul(fwd, 13), V.add({ x: 0, y: 17, z: 0 }, V.mul(side2, 3))));
  return { pos: sky, pivot: sky, sky: true };
}
function swingPreview(p) {
  const a = findAnchor(p, data(p), state(p).nextHand);
  return a ? { dist: Math.round(V.dist(p.getHeadLocation(), a.pos)), sky: a.sky } : void 0;
}
function swingRange(p) {
  return Math.round(16 + webRange(data(p)));
}
function webLength(p) {
  const s = state(p);
  const to = s.swing?.hit ?? s.zip?.target;
  return to ? Math.round(V.dist(p.location, to)) : void 0;
}
function attach2(p, organic2, d, held) {
  const s = state(p);
  const h = s.nextHand;
  const a = findAnchor(p, d, h);
  if (!a) {
    actionbar(p, "\xA77Nothing to swing from... look at a building.");
    return;
  }
  s.nextHand = h === "r" ? "l" : "r";
  const from = V.add(p.location, { x: 0, y: 1, z: 0 });
  const cur = s.flight?.vel ?? safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  s.flight = void 0;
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
  const maxLen = groundY === void 0 ? 999 : Math.max(5, a.pivot.y - groundY - 3.6);
  const ground = p.isOnGround;
  if (ground) {
    const toA = { x: a.pivot.x - p.location.x, y: 0, z: a.pivot.z - p.location.z };
    const dir = V.norm(V.add(V.mul(V.norm(toA), 0.6), V.mul(look, 0.4)));
    vel = { x: cur.x * 0.5 + dir.x * 0.42, y: 0.95, z: cur.z * 0.5 + dir.z * 0.42 };
    drive(p, vel);
  } else if (Math.hypot(cur.x, cur.z) < 0.3) {
    vel = { x: cur.x + look.x * 0.25, y: cur.y, z: cur.z + look.z * 0.25 };
  }
  s.swing = {
    anchor: a.pivot,
    hit: a.pos,
    len: Math.max(4, V.dist(from, a.pivot)),
    vel,
    last: from,
    ticks: 0,
    hand: h,
    sky: a.sky,
    organic: organic2,
    traveled: 0,
    prevMeasured: V.zero(),
    calib: { set: 0, add: 0, half: 0, n: 0 },
    held,
    engaged: !ground,
    maxLen,
    stuck: 0,
    dropped: false,
    rising: false,
    swooped: false,
    slung: false,
    glance: -99,
    turn: 0,
    taut: false,
    pay: 0
  };
  if (!ground) s.chain++;
  else s.chain = 1;
  s.zip = void 0;
  s.crawl = false;
  s.glide = false;
  s.slam = false;
  line(p.dimension, webParticle(p), handPos(p, h), a.pos, 0.9, 40);
  setRope(p, a.pos, h);
  if (!a.sky) particle(p.dimension, "spidey:web_splat", a.pos);
  sound(p.dimension, "spidey.thwip", p.location, 1, rand(0.9, 1.1));
  sound(p.dimension, "spidey.swing", p.location, 0.6, rand(0.9, 1.1));
  repose(p, h === "r" ? "swing_r" : "swing_l", "q.is_in_water");
  act(p, h === "r" ? "thwip_r" : "thwip_l");
  spendWeb(p, organic2, d);
  save(p);
}
function tooHigh(p, sw) {
  const ground = sw.anchor.y - sw.maxLen - 3.6;
  const up = Math.max(0, safe(() => p.getViewDirection().y, 0) ?? 0);
  return clamp((p.location.y - ground - 16) / 20, 0, 1) * clamp(1 - up * 2.5, 0, 1);
}
var RELEASES = ["release_front", "release_back", "release_spin", "release_side"];
function release(p, fling, chain = false, boost = "none") {
  const s = state(p);
  const sw = s.swing;
  if (!sw) return;
  s.swing = void 0;
  if (!valid(p)) return;
  clearRope(p);
  if (chain && s.holding) {
    s.chainAt = system7.currentTick + (boost === "none" ? 6 : 9) + (Math.hypot(sw.vel.x, sw.vel.z) > 1.3 ? 2 : 0);
    s.chainOrganic = sw.organic;
  }
  const d = data(p);
  if (fling && sw.ticks > 4) {
    const v = sw.vel;
    const hs = Math.hypot(v.x, v.z);
    const h = hs > 0.01 ? { x: v.x / hs, y: 0, z: v.z / hs } : yawDir(p.getRotation().y);
    const extra = boost === "perfect" ? 1 : boost === "boost" ? 0.5 : 0;
    const up = (0.36 + rank(d, "speed") * 75e-4) * (extra ? 1 : 1 - tooHigh(p, sw) * 0.6) + extra * 0.3;
    const fwd = 0.17 + extra * 0.25;
    const nv = V.clampLen({ x: v.x + h.x * fwd, y: Math.max(v.y, -0.1) + up, z: v.z + h.z * fwd }, 1.75 + extra * 0.35);
    if (!extra) {
      const most = 0.92 - tooHigh(p, sw) * 0.5;
      const flat2 = Math.hypot(nv.x, nv.z);
      if (nv.y > most && flat2 > 0.05) {
        const f = Math.min(1.3, Math.sqrt(V.dot(nv, nv) - most * most) / flat2);
        nv.x *= f;
        nv.y = most;
        nv.z *= f;
      }
    }
    const add = V.sub(nv, v);
    const first = V.add(v, V.mul(add, 0.5));
    if (p.isOnGround) drive(p, nv);
    else {
      drive(p, first);
      startFlight(p, s, first);
      s.flight.kick = V.mul(add, 0.5);
    }
    sound(p.dimension, "spidey.whoosh", p.location, 0.7 + extra * 0.4, rand(0.9, 1.2) + extra * 0.2);
    if (boost === "perfect") {
      particle(p.dimension, "spidey:shockwave", V.add(p.location, { x: 0, y: 0.6, z: 0 }));
      particle(p.dimension, "spidey:sense", p.location);
      sound(p.dimension, "spidey.swing", p.location, 0.8, 1.6);
      actionbar(p, `\xA7b\xA7lPERFECT RELEASE${s.chain >= 3 ? `  \xA76Chain x${s.chain}` : ""}`);
      addXp(p, 2 + Math.min(s.chain, 10) * 0.5);
      addFocus(p, 4);
    }
    if (s.chainAt && !extra) repose(p, s.nextHand === "r" ? "reach_r" : "reach_l");
    else if (d.settings.tricks && (hs > 0.55 || extra > 0)) repose(p, extra > 0 ? pick(["release_spin", "release_back", "release_side"]) : pick(RELEASES));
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
  if (sw.ticks > (s.chain > 1 ? 0 : 2) && startSurge(p, s, sw.vel, measured)) return;
  if (sw.ticks > 2) {
    sw.vel = trust(sw.vel, measured);
  }
  sw.traveled += Math.hypot(measured.x, measured.z);
  learnPush(sw.vel, sw.before, measured);
  sw.before = sw.vel;
  calibrate(sw, measured);
  const suit = SUIT_BY_ID[worn(p).full ?? ""];
  const boost = (suit?.swing ?? 1) * swingBoost(d, symbiote(p, d)) * (d.hormone >= 3 ? 1.05 : 1) * (hasSkill(d, "swing_boost") ? 1.1 : 1);
  const flow = 1 + Math.min(Math.max(0, s.chain - 1), 6) * 0.05;
  let v = { ...sw.vel };
  v.y -= v.y < 0 ? GRAVITY * 1.1 : GRAVITY * 0.92;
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
    const maxTurn = (mv.y > 0.2 ? 6.5 : 3.5) * Math.PI / 180;
    sw.turn += (clamp(diff * 0.5, -maxTurn, maxTurn) - mv.x * 2.6 * Math.PI / 180 - sw.turn) * 0.32;
    const a = curA + sw.turn;
    v.x = Math.cos(a) * hs;
    v.z = Math.sin(a) * hs;
    if (sw.engaged) {
      const ux = Math.cos(a), uz = Math.sin(a);
      const rx = sw.anchor.x - pos.x, rz = sw.anchor.z - pos.z;
      const along = rx * ux + rz * uz;
      sw.anchor.x -= (rx - ux * along) * 0.045;
      sw.anchor.z -= (rz - uz * along) * 0.045;
    }
  }
  const toAnchor = V.sub(sw.anchor, pos);
  const below = toAnchor.y > sw.len * 0.55;
  v = V.add(v, V.mul(look, (below ? 0.034 : 0.012) * boost * flow * (mv.y > 0.2 ? 1 : 0.35)));
  v = V.add(v, V.mul(left, mv.x * 0.022));
  if (sw.ticks % 4 === 0) {
    const below2 = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
      maxDistance: sw.len + 4,
      includePassableBlocks: false,
      includeLiquidBlocks: true
    }));
    if (below2) sw.maxLen = Math.max(4, Math.min(sw.maxLen, sw.anchor.y - (below2.block.location.y + 1) - 3.4));
  }
  const off = V.sub(pos, sw.anchor);
  const dist = V.len(off);
  const r = V.mul(off, 1 / (dist || 1));
  if (!sw.engaged && (v.y <= 0.05 || sw.ticks > 18)) {
    sw.engaged = true;
    sound(p.dimension, "spidey.swing", p.location, 0.5, 1.2);
  }
  const high = sw.engaged ? tooHigh(p, sw) : 0;
  if (sw.engaged) {
    const vr = V.dot(v, r);
    if (!sw.taut && (v.y <= 0.05 || V.dist(V.add(pos, v), sw.anchor) > sw.len)) {
      sw.taut = true;
      sw.pay = Math.max(0, vr);
    }
    if (sw.taut) {
      const room = sw.maxLen - dist;
      let want = v.y < -0.05 && !sw.rising ? Math.min(0.14 + high * 0.2, Math.max(0, room) * 0.25) : 0;
      if (room < 0) want = Math.max(-0.42, room * 0.16);
      else if (sw.rising && mv.y > 0.2 && dist > 6) want = -0.05;
      const ease = want < sw.pay ? room < sw.pay * 5 ? 0.42 : 0.24 : 0.3;
      sw.pay += (want - sw.pay) * ease;
      const along = Math.sqrt(Math.max(0, V.dot(v, v) - vr * vr));
      const most = sw.pay - Math.min(0.12, along * along / (2 * Math.max(4, dist)));
      if (vr > most) {
        const speed = V.len(v);
        v = V.sub(v, V.mul(r, vr - most));
        const t = V.len(v);
        if (t > 0.05) v = V.mul(v, (t + Math.max(0, speed - t) * 0.75) / t);
      }
      sw.len = Math.max(4, dist);
    }
  }
  if (sw.engaged && sw.dropped && !sw.slung && v.y >= 0) {
    sw.slung = true;
    if (mv.y > 0.2 && V.len(v) > 0.6) {
      v = V.mul(v, 1.05 + Math.min(s.chain, 6) * 8e-3);
      sound(p.dimension, "spidey.swing", p.location, 0.55, 1.35 + Math.min(s.chain, 6) * 0.04);
      if (V.len(v) > 1.1) cmd(p, "camerashake add @s 0.05 0.25 rotational");
    }
  }
  v = glanceOffWalls(p, sw, v);
  v = V.clampLen(V.mul(v, 0.997), Math.min(2.1 * flow, 1.34 * boost * flow));
  if (swingLog.on) {
    const d3 = (a) => `${a.x.toFixed(2)}/${a.y.toFixed(2)}/${a.z.toFixed(2)}`;
    console.warn(`[spidey] sw ${sw.ticks} eng=${sw.engaged ? 1 : 0} was=${d3(sw.vel)} moved=${d3(measured)} v=${d3(v)} dist=${dist.toFixed(1)} pay=${sw.pay.toFixed(2)} k=${(wdata().push || 1).toFixed(2)} max=${sw.maxLen.toFixed(1)} to=${d3(toAnchor)} hit=${d3(sw.hit)} hand=${sw.hand}`);
  }
  sw.vel = v;
  sw.lastCmd = v;
  drive(p, v);
  if (sw.engaged && !sw.swooped && sw.dropped && v.y >= 0 && V.len(v) > 0.8) {
    sw.swooped = true;
    sound(p.dimension, "spidey.whoosh", p.location, 0.45 + V.len(v) * 0.25, 0.75 + V.len(v) * 0.15);
  }
  aimRope(p, sw.hit, handPos(p, sw.hand), v);
  if (sw.ticks % 3 === 0 && V.len(v) > 1) particle(p.dimension, "spidey:trail", handPos(p, sw.hand === "r" ? "l" : "r"));
  if (sw.engaged && sw.ticks > 12 && Math.hypot(measured.x, measured.z) < 0.14 && wallDir(p, look)) sw.stuck++;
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
    const best = cosA < 0.74 + high * 0.12;
    if (farSide && (sw.rising ? best || v.y <= 0.04 : sw.ticks > 8 && best)) {
      release(p, true, true);
      return;
    }
    const ahead = off.x * look.x + off.z * look.z;
    if (sw.ticks > 10 && ahead > 3 && v.x * look.x + v.z * look.z < 0.12 && mv.y > -0.3) {
      release(p, true, true);
      return;
    }
  }
  if (sw.engaged && pos.y > sw.anchor.y - 1 && v.y > 0 && sw.ticks > 10) release(p, true, true);
}
function startFlight(p, s, vel) {
  s.flight = { vel: { ...vel }, cmd: { ...vel }, last: { ...p.location }, ticks: 0, stuck: 0, turn: 0, dive: false };
}
function tickFlight(p, s) {
  const f = s.flight;
  f.ticks++;
  if (p.isOnGround && f.ticks > 2 || p.isInWater || s.crawl || s.glide || s.slam || s.swing || s.zip || p.isFlying || p.isGliding || p.isSneaking || f.ticks > 160) {
    s.flight = void 0;
    return;
  }
  const pos = p.location;
  const measured = V.sub(pos, f.last);
  f.last = { ...pos };
  if (f.ticks > 2 && startSurge(p, s, f.cmd, measured)) return;
  if (f.ticks > 2 && V.len(V.sub(measured, f.cmd)) > 0.35) {
    f.vel = trust(f.vel, measured);
    f.stuck = Math.hypot(measured.x, measured.z) < 0.08 ? f.stuck + 1 : 0;
    if (f.stuck >= 3) {
      s.flight = void 0;
      return;
    }
  }
  learnPush(f.vel, f.before, measured);
  f.before = f.vel;
  const v = { ...f.vel };
  if (f.kick) {
    const part = V.mul(f.kick, f.ticks < 2 ? 0.62 : 1);
    v.x += part.x;
    v.y += part.y;
    v.z += part.z;
    f.kick = f.ticks < 2 ? V.sub(f.kick, part) : void 0;
  }
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const view = p.getViewDirection();
  const look = yawDir(p.getRotation().y);
  f.dive = view.y < -0.55 && mv.y > 0.2 && v.y < 0.25 && f.ticks > 6;
  v.y -= f.dive ? 0.11 : Math.abs(v.y) < 0.25 ? 0.055 : 0.074;
  v.y = Math.max(v.y, f.dive ? -2 : -1.35);
  const hs = Math.hypot(v.x, v.z);
  if (hs > 0.05) {
    let diff = Math.atan2(look.z, look.x) - Math.atan2(v.z, v.x);
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const maxTurn = (mv.y > 0.2 ? 5 : 2) * Math.PI / 180;
    f.turn += (clamp(diff * 0.5, -maxTurn, maxTurn) - mv.x * 2.4 * Math.PI / 180 - f.turn) * 0.3;
    const a = Math.atan2(v.z, v.x) + f.turn;
    const keep = mv.y < -0.3 ? 0.95 : 0.993;
    const h = Math.min(2.2, hs * keep + (mv.y > 0.2 ? f.dive ? 0.016 : hs < 0.7 ? 0.012 : 4e-3 : 0));
    v.x = Math.cos(a) * h;
    v.z = Math.sin(a) * h;
  } else if (mv.y > 0.2) {
    v.x += look.x * 0.02;
    v.z += look.z * 0.02;
  }
  if (v.y < -0.8) {
    const below = safe(() => p.dimension.getBlockFromRay(pos, { x: 0, y: -1, z: 0 }, {
      maxDistance: 4 - v.y * 2,
      includePassableBlocks: false,
      includeLiquidBlocks: true
    }));
    if (below) v.y = Math.max(v.y * 0.7, -0.95);
  }
  drive(p, v);
  f.vel = v;
  f.cmd = v;
  if (f.dive && f.ticks % 3 === 0) particle(p.dimension, "spidey:trail", V.add(pos, { x: 0, y: 0.4, z: 0 }));
}
function rushing(p) {
  const s = state(p);
  return !!(s.swing || s.flight || s.zip) && V.len(s.lastVel) > 1;
}
var FACE_NORMAL = {
  [Direction.North]: { x: 0, y: 0, z: -1 },
  [Direction.South]: { x: 0, y: 0, z: 1 },
  [Direction.East]: { x: 1, y: 0, z: 0 },
  [Direction.West]: { x: -1, y: 0, z: 0 }
};
function glanceOffWalls(p, sw, v) {
  const hv = Math.hypot(v.x, v.z);
  if (!sw.engaged || hv < 0.35) return v;
  const dir = { x: v.x / hv, y: 0, z: v.z / hv };
  let n;
  for (const y of [0.3, 1.4]) {
    const hit = safe(() => p.dimension.getBlockFromRay(V.add(p.location, { x: 0, y, z: 0 }), dir, {
      maxDistance: 0.9 + hv * 2.2,
      includePassableBlocks: false,
      includeLiquidBlocks: false
    }));
    n = hit ? FACE_NORMAL[hit.face] : void 0;
    if (n) break;
  }
  if (!n) return v;
  const into = v.x * n.x + v.z * n.z;
  if (into >= 0 || -into / hv > 0.82) return v;
  const out = { x: v.x - n.x * into * 1.1, y: v.y, z: v.z - n.z * into * 1.1 };
  const oh = Math.hypot(out.x, out.z);
  if (oh < 0.05) return v;
  const k = Math.min(1.5, hv * 0.95 / oh);
  if (system7.currentTick - sw.glance > 10) {
    sound(p.dimension, "spidey.whoosh", p.location, 0.35, 1.5);
    particle(p.dimension, "spidey:hit_spark", V.add(p.location, { x: -n.x * 0.4, y: 1, z: -n.z * 0.4 }));
  }
  sw.glance = system7.currentTick;
  return { x: out.x * k, y: out.y, z: out.z * k };
}
var runaway = 0;
function resetCalibration() {
  runaway = 0;
  wdata().kbMode = "";
  wsave();
}
function calibrate(sw, measured) {
  const w = wdata();
  if (w.kbMode || !sw.lastCmd || sw.ticks < 4) {
    sw.prevMeasured = measured;
    return;
  }
  if (V.len(measured) > 3.2) {
    if (++runaway < 4) return;
    w.kbMode = "add";
    wsave();
    console.warn("[spidey] knockback model calibrated: add (runaway)");
    return;
  }
  runaway = 0;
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
function zip(p, organic2, d) {
  const head2 = p.getHeadLocation();
  const hit = safe(() => p.dimension.getBlockFromRay(head2, p.getViewDirection(), {
    maxDistance: 16 + webRange(d),
    includeLiquidBlocks: false,
    includePassableBlocks: false
  }));
  if (!hit) {
    actionbar(p, "\xA77Web-zip needs a surface to stick to.");
    return;
  }
  const s = state(p);
  const target = V.add(hit.block.location, hit.faceLocation);
  s.zip = { target, ticks: 0, organic: organic2 };
  s.swing = void 0;
  s.glide = false;
  s.crawl = false;
  setRope(p, target, "r", FROM_RHAND);
  particle(p.dimension, "spidey:web_splat", target);
  sound(p.dimension, "spidey.zip", p.location, 1, rand(0.95, 1.1));
  act(p, "thwip_both");
  repose(p, "zip", "q.is_in_water");
  d.stats.zips++;
  progress(p, "zip");
  spendWeb(p, organic2, d);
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
  aimRope(p, z.target, handPos(p, "r"), safe(() => p.getVelocity(), V.zero()) ?? V.zero());
  const look = yawDir(p.getRotation().y);
  if (strikeTarget && dist < 2.4) {
    s.zip = void 0;
    strikeHit(p, strikeTarget, d, V.norm(to));
    return;
  }
  if (dist < 1.8 || z.ticks > 40 || p.isInWater) {
    s.zip = void 0;
    if (z.strike || p.isInWater) return;
    const plus = hasSkill(d, "launch_plus") ? 1.2 : 1;
    const lv = { x: look.x * 0.42 * plus, y: (0.95 + rank(d, "speed") * 0.01) * plus, z: look.z * 0.42 * plus };
    setVelocity(p, lv);
    if (!p.isOnGround) startFlight(p, s, lv);
    sound(p.dimension, "spidey.whoosh", p.location, 0.8, 1.1);
    repose(p, d.settings.tricks ? pick(["release_front", "release_spin"]) : "release_front");
    return;
  }
  const v = V.mul(V.norm(to), Math.min(z.strike ? 1.9 : 1.6, 0.6 + z.ticks * 0.14));
  setVelocity(p, v);
}
function strikeHit(p, target, d, dir) {
  const sym = symbiote(p, d);
  const dmg = 3 + meleeBonus(d, sym);
  const kb = 1.2 * knockScale(d, sym);
  act(p, "web_strike");
  safe(() => target.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
  safe(() => target.applyKnockback({ x: dir.x * kb, z: dir.z * kb }, 0.45));
  particle(p.dimension, sym ? "spidey:hit_spark_dark" : "spidey:hit_spark", V.add(target.location, { x: 0, y: 1, z: 0 }));
  sound(p.dimension, "spidey.kick_hit", target.location, 1, rand(0.9, 1.1));
  setVelocity(p, { x: -dir.x * 0.3, y: 0.5, z: -dir.z * 0.3 });
  addFocus(p, 10);
  addXp(p, 3);
}
function throwWebBomb(p) {
  const d = data(p);
  if (!canUseWebs(p, d)) return false;
  const from = handPos(p, "r");
  const aim = p.getViewDirection();
  const ball2 = safe(() => p.dimension.spawnEntity("spidey:web_ball", V.add(from, V.mul(aim, 0.8))));
  if (!ball2) return false;
  bombs.add(ball2.id);
  if (bombs.size > 64) bombs.delete(bombs.values().next().value);
  const proj = safe(() => ball2.getComponent("minecraft:projectile"));
  if (proj) {
    proj.owner = p;
    proj.shoot(V.mul(V.norm(V.add(aim, { x: 0, y: 0.03, z: 0 })), 1.7), { uncertainty: 0 });
  }
  act(p, "throw");
  sound(p.dimension, "spidey.thwip", from, 1, 0.7);
  return true;
}
function webBurst(p) {
  const d = data(p);
  if (!canUseWebs(p, d)) return false;
  blossom(p, d);
  return true;
}
var NOT_TARGETS = /* @__PURE__ */ new Set([
  "spidey:altered_spider",
  "spidey:incursion_rift",
  "spidey:incursion_planet",
  "spidey:echo_fragment",
  "spidey:meteor",
  "spidey:web_ball",
  "spidey:bullet",
  "spidey:symbiote",
  "spidey:popup",
  "spidey:web_line",
  "spidey:web_shield",
  "spidey:spider_drone",
  "spidey:hench_bullet",
  "spidey:rocket",
  "spidey:sym_aura",
  "spidey:aura",
  "spidey:echo_spider",
  "spidey:world_heart",
  "spidey:loom",
  "spidey:source"
]);
function hostilesNear(p, at3, r) {
  const list = safe(() => p.dimension.getEntities({ location: at3, maxDistance: r }), []) ?? [];
  return list.filter((e) => e.id !== p.id && valid(e) && !NOT_TARGETS.has(e.typeId) && isShootable(e) && (safe(() => e.matches({ families: ["monster"] }), false) || isBoss(e) || e.typeId.startsWith("spidey:")));
}
function bombBurst(dim, at3, p) {
  particle(dim, "spidey:web_burst", at3);
  particle(dim, "spidey:wrap", at3);
  sound(dim, "spidey.web_bomb", at3, 1.2, rand(0.9, 1.1));
  if (!p) return;
  for (const e of hostilesNear(p, at3, 4.5)) {
    webEntity(e, 3, p);
    safe(() => e.applyDamage(3, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
  }
  addXp(p, 2);
}
function blossom(p, d) {
  setVelocity(p, { x: 0, y: 0.6, z: 0 });
  act(p, "blossom");
  sound(p.dimension, "spidey.blossom", p.location, 1, 1);
  system7.runTimeout(() => {
    if (!valid(p)) return;
    const c = V.add(p.location, { x: 0, y: 1, z: 0 });
    particle(p.dimension, "spidey:web_burst", c);
    for (const e of hostilesNear(p, c, 8 + rank(d, "webs") * 0.2)) {
      flashPlayerLine(p, 8, ropeKind(p), () => valid(e) ? V.add(e.location, { x: 0, y: 1, z: 0 }) : void 0);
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
function startSurge(p, s, going, measured) {
  const hv = Math.hypot(going.x, going.z);
  if (hv < 0.4 || p.isSneaking || !data(p).settings.cling) return false;
  const dir = { x: going.x / hv, y: 0, z: going.z / hv };
  if (measured.x * dir.x + measured.z * dir.z > hv * 0.45) return false;
  const wall = wallDir(p, dir);
  if (!wall || V.dot(wall, dir) < 0.55) return false;
  if (s.swing) {
    s.chainOrganic = s.swing.organic;
    release(p, false);
  }
  s.flight = void 0;
  s.crawl = true;
  s.wallRun = true;
  s.surge = { dir, speed: hv, up: clamp(hv * 0.8 + Math.max(0, going.y) * 0.35, 0.55, 1.15), ticks: 0, blocked: 0, now: clamp(going.y, -1.5, 0.6) };
  pose(p, "wall_run", "q.is_in_water");
  s.surge.now += Math.min(0.4, s.surge.up - s.surge.now);
  setVelocity(p, { x: wall.x * 0.1, y: s.surge.now, z: wall.z * 0.1 });
  sound(p.dimension, "spidey.whoosh", p.location, 0.6, 1.3);
  particle(p.dimension, "spidey:hit_spark", V.add(p.location, { x: wall.x * 0.5, y: 0.4, z: wall.z * 0.5 }));
  return true;
}
function tickSurge(p, s) {
  const g = s.surge;
  g.ticks++;
  const wall = wallDir(p, g.dir);
  if (!wall || V.dot(wall, g.dir) < 0.4) {
    s.surge = void 0;
    s.kicks = 0;
    stopCrawl(p, s);
    const sp = clamp(g.speed * 0.9, 0.5, 1.4);
    const v = { x: g.dir.x * sp, y: 0.46, z: g.dir.z * sp };
    drive(p, v);
    startFlight(p, s, v);
    repose(p, data(p).settings.tricks ? "release_front" : "fall");
    sound(p.dimension, "spidey.whoosh", p.location, 0.6, 1);
    if (s.holding) s.chainAt = system7.currentTick + 9;
    return true;
  }
  g.blocked = g.ticks > 3 && g.now > 0.3 && s.lastVel.y < 0.08 ? g.blocked + 1 : 0;
  g.up -= 0.02;
  if (g.up < 0.34 || g.blocked > 2) {
    s.surge = void 0;
    if (s.holding && s.kicks < 3) {
      s.kicks++;
      stopCrawl(p, s);
      const v = { x: -wall.x * 0.6, y: 0.55, z: -wall.z * 0.6 };
      drive(p, v);
      startFlight(p, s, v);
      repose(p, data(p).settings.tricks ? "release_back" : "fall");
      sound(p.dimension, "spidey.whoosh", p.location, 0.7, 1.2);
      s.chainAt = system7.currentTick + 7;
      return true;
    }
    return false;
  }
  g.now += clamp(g.up - g.now, -0.4, 0.4);
  setVelocity(p, { x: wall.x * 0.1, y: g.now, z: wall.z * 0.1 });
  if (g.ticks % 3 === 0) sound(p.dimension, "step.stone", p.location, 0.6, 1.2 + g.up * 0.4);
  return true;
}
function tickCrawl(p, s, d) {
  if (s.surge) {
    if (!s.crawl || p.isSneaking || p.isFlying || p.isInWater || p.isGliding) s.surge = void 0;
    else if (tickSurge(p, s)) return;
  }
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
  const agi = rank(d, "speed", symbiote(p, d)) / 2;
  const climb = ((s.wallRun ? 0.42 : 0.24) + (d.hormone >= 3 ? 0.06 : 0) + agi * 0.012) * (hasSkill(d, "wall_sprint") ? 1.3 : 1);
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
  if (s.wallRun && system7.currentTick % 6 === 0) sound(p.dimension, "step.stone", p.location, 0.4, 1.4);
}
function stopCrawl(p, s) {
  s.crawl = false;
  s.wallRun = false;
  clearPose(p);
}
function startGlide(p, s) {
  s.glide = true;
  s.crawl = false;
  const cur = s.flight?.vel ?? safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  s.flight = void 0;
  s.glideVel = { x: cur.x, y: clamp(cur.y, -0.6, 0.2), z: cur.z };
  repose(p, "glide");
  sound(p.dimension, "spidey.thwip", p.location, 0.6, 0.8);
  actionbar(p, "\xA7fWEB WINGS \xA77(look down to dive, jump/sneak to fold)");
  s.lastAlert = system7.currentTick;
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
  const speed = 0.6 + rank(d, "speed", symbiote(p, d)) * 0.01 + Math.max(0, dive) * 0.55;
  const g = s.glideVel;
  const hx = measured.x + (f.x * speed - measured.x) * 0.12;
  const hz = measured.z + (f.z * speed - measured.z) * 0.12;
  const wantY = -0.09 - Math.max(0, dive) * 0.5 + Math.max(0, -dive) * 0.1;
  const vy = clamp(g.y + (wantY - g.y) * 0.2, -0.6, 0.2);
  s.glideVel = { x: hx, y: vy, z: hz };
  setVelocity(p, s.glideVel);
  if (system7.currentTick % 2 === 0) {
    particle(p.dimension, "spidey:trail", handPos(p, "r"));
    particle(p.dimension, "spidey:trail", handPos(p, "l"));
  }
  if (system7.currentTick >= s.glideSound) {
    s.glideSound = system7.currentTick + 28;
    psound(p, "spidey.glide", 0.6, 1);
  }
}
function diveSlam(p) {
  const s = state(p);
  if (p.isOnGround || s.crawl || s.zip || s.slam) return false;
  const below = safe(() => p.dimension.getBlockFromRay(p.location, { x: 0, y: -1, z: 0 }, {
    maxDistance: 2.5,
    includePassableBlocks: false
  }));
  if (below) return false;
  if (s.swing) release(p, false);
  startSlam(p, s);
  return true;
}
function startSlam(p, s) {
  s.slam = true;
  s.glide = false;
  s.flight = void 0;
  const cur = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  setVelocity(p, { x: cur.x * 0.2, y: -2.2, z: cur.z * 0.2 });
  act(p, "slam");
  sound(p.dimension, "spidey.whoosh", p.location, 1, 0.7);
}
function slamImpact(p, d) {
  const sym = symbiote(p, d);
  const dive = hasSkill(d, "dive_master");
  const r = (4.5 + (sym ? 1.5 : 0)) * (dive ? 1.5 : 1);
  particle(p.dimension, sym ? "spidey:shockwave_dark" : "spidey:shockwave", p.location);
  sound(p.dimension, "spidey.heavy_impact", p.location, 1.2, 0.9);
  cmd(p, "camerashake add @s 0.35 0.35 positional");
  const dmg = 4 + meleeBonus(d, sym) * 1.2 + (dive ? 4 : 0);
  for (const e of hostilesNear(p, p.location, r)) {
    const out = V.norm(V.sub(e.location, p.location));
    safe(() => e.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
    safe(() => e.applyKnockback({ x: out.x * 1.1, z: out.z * 1.1 }, 0.55));
  }
  addFocus(p, 10);
}
function onButton(p, button, st2) {
  const s = state(p);
  const now4 = system7.currentTick;
  if (button === InputButton.Sneak) s.sneakSince = st2 === ButtonState.Pressed ? now4 : -1;
  if (st2 !== ButtonState.Pressed) return;
  const d = data(p);
  if (!d.powers) return;
  if (button === InputButton.Jump) {
    if (s.swing) {
      jumpRelease(p, s);
      return;
    }
    if (now4 <= s.dodgeUntil && !s.swing) {
      perfectDodge(p, s, d);
      return;
    }
    if (p.isOnGround && s.sneakSince >= 0 && now4 - s.sneakSince >= 12 && !s.crawl) {
      superLeap(p, s, d);
      return;
    }
    if (s.swing || s.zip || s.crawl || p.isOnGround || p.isInWater) return;
    if (s.glide) stopGlide(p, s);
    else if (s.airborne >= 5) startGlide(p, s);
    return;
  }
  if (button === InputButton.Sneak) {
    const tap = s.lastSneakTap;
    s.lastSneakTap = now4;
    if (now4 - tap <= 7 && p.isOnGround && !s.swing && !s.crawl && !s.zip && now4 >= s.dashReady) {
      s.lastSneakTap = -100;
      manualDodge(p, s, d);
      return;
    }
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
function jumpRelease(p, s) {
  const sw = s.swing;
  if (!sw.engaged || sw.ticks < 6) return;
  const pos = V.add(p.location, { x: 0, y: 1, z: 0 });
  const off = V.sub(pos, sw.anchor);
  const dist = V.len(off) || 1;
  const cosA = (sw.anchor.y - pos.y) / dist;
  const farSide = off.x * sw.vel.x + off.z * sw.vel.z > 0;
  const perfect = sw.rising && farSide && cosA < 0.93 && cosA > 0.2;
  release(p, true, true, perfect ? "perfect" : "boost");
}
function superLeap(p, s, d) {
  s.sneakSince = -1;
  const sym = symbiote(p, d);
  const f = yawDir(p.getRotation().y);
  const power = 1.15 + rank(d, "strength", sym) * 0.0125 + rank(d, "speed", sym) * 0.01;
  system7.runTimeout(() => {
    if (!valid(p)) return;
    setVelocity(p, { x: f.x * 0.55, y: power, z: f.z * 0.55 });
    particle(p.dimension, sym ? "spidey:shockwave_dark" : "spidey:shockwave", p.location);
    sound(p.dimension, "spidey.whoosh", p.location, 0.9, 0.8);
    repose(p, d.settings.tricks ? "release_spin" : "release_front");
  }, 1);
}
function dodgeDash(p, dir, power = 1, iframes = 12) {
  const s = state(p);
  const d = data(p);
  const flat2 = V.norm({ x: dir.x, y: 0, z: dir.z });
  const sym = symbiote(p, d);
  const speed = (1.05 + rank(d, "speed", sym) * 8e-3) * power;
  const yaw = p.getRotation().y;
  const f = yawDir(yaw);
  const right = rightOf(yaw);
  const fwd = V.dot(flat2, f);
  const side2 = V.dot(flat2, right);
  const anim4 = Math.abs(fwd) >= Math.abs(side2) ? fwd < 0 ? "dodge_back" : "dodge_roll" : side2 > 0 ? "dodge_r" : "dodge_l";
  s.invulnUntil = Math.max(s.invulnUntil, system7.currentTick + iframes);
  s.dashReady = system7.currentTick + 10;
  act(p, anim4);
  sound(p.dimension, "spidey.dodge", p.location, 1, rand(0.95, 1.1));
  sound(p.dimension, "spidey.whoosh", p.location, 0.7, rand(1.2, 1.4));
  const trail = sym ? "spidey:hit_spark_dark" : "spidey:trail";
  const curve = [1, 1, 0.9, 0.72, 0.5];
  for (let i = 0; i < curve.length; i++) {
    system7.runTimeout(() => {
      if (!valid(p)) return;
      const k = curve[i];
      const cur = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
      setVelocity(p, { x: flat2.x * speed * k, y: i === 0 ? 0.22 : Math.max(-0.3, Math.min(cur.y, 0.1)), z: flat2.z * speed * k });
      particle(p.dimension, trail, V.add(p.location, { x: 0, y: 1, z: 0 }));
      particle(p.dimension, "spidey:smoke", V.add(p.location, { x: 0, y: 0.1, z: 0 }));
    }, i);
  }
}
function slowNear(p, at3) {
  for (const e of hostilesNear(p, at3, 5)) {
    effect(e, "slowness", 30, 3, false);
    particle(e.dimension, "spidey:sense", V.add(e.location, { x: 0, y: 1.8, z: 0 }));
  }
}
function manualDodge(p, s, d) {
  const yaw = p.getRotation().y;
  const mv = safe(() => p.inputInfo.getMovementVector(), { x: 0, y: 0 }) ?? { x: 0, y: 0 };
  const f = yawDir(yaw);
  const r = rightOf(yaw);
  let dir = V.add(V.mul(f, mv.y), V.mul(r, -mv.x));
  if (V.len(dir) < 0.2) dir = V.mul(f, -1);
  if (system7.currentTick <= s.dodgeUntil) {
    perfectDodge(p, s, d, dir);
    return;
  }
  dodgeDash(p, dir, 1, 10);
  d.stats.dodges++;
  save(p);
}
function perfectDodge(p, s, d, want) {
  s.dodgeUntil = -1;
  const from = s.dodgeFrom ?? V.add(p.location, V.mul(yawDir(p.getRotation().y), 3));
  const away = V.norm({ x: p.location.x - from.x, y: 0, z: p.location.z - from.z });
  const side2 = Math.random() < 0.5 ? 1 : -1;
  const perp = { x: -away.z * side2, y: 0, z: away.x * side2 };
  const dir = want ?? V.norm(V.add(V.mul(perp, 0.8), V.mul(away, 0.5)));
  dodgeDash(p, dir, 1.15, 16);
  slowNear(p, from);
  actionbar(p, "\xA7b\xA7lPERFECT DODGE \xA7r\xA77- hit back now to \xA76COUNTER");
  s.counterUntil = system7.currentTick + 40;
  s.lastAlert = system7.currentTick;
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
  "spidey:hench_bullet",
  "spidey:rocket",
  "minecraft:splash_potion"
]);
function foeName(e) {
  const tag = safe(() => e.nameTag, "") ?? "";
  const clean = tag.replace(/§./g, "").split("\n")[0].trim();
  if (clean) return clean.length > 14 ? clean.slice(0, 13) + "." : clean;
  const id = e.typeId.split(":")[1] ?? e.typeId;
  const name = id.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  return name.length > 14 ? name.slice(0, 13) + "." : name;
}
function direction(p, at3) {
  const to = V.sub(at3, p.location);
  const ang2 = (Math.atan2(-to.x, to.z) * 180 / Math.PI - p.getRotation().y + 540) % 360 - 180;
  return Math.abs(ang2) < 35 ? "\u25B2 AHEAD" : Math.abs(ang2) > 145 ? "\u25BC BEHIND" : ang2 > 0 ? "\u25B6 RIGHT" : "\u25C0 LEFT";
}
function tickSense(p, s, d) {
  if (!d.settings.sense) return;
  const now4 = system7.currentTick;
  const sym = symbiote(p, d);
  const sr = rank(d, "sense", sym) / 2;
  const radius = senseRange(d, sym) + (d.hormone >= 2 ? 4 : 0);
  const near2 = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: radius }), []) ?? [];
  let danger;
  let projectile = false;
  const hostiles = [];
  for (const e of near2) {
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
  if ((sr >= 3 || sym) && now4 >= s.markTick) {
    s.markTick = now4 + 8;
    for (const e of hostiles) safe(() => p.spawnParticle("spidey:sense_mark", V.add(e.location, { x: 0, y: 2.4, z: 0 })));
  }
  if (!danger || s.senseCooldown > now4) return;
  s.senseCooldown = now4 + (projectile ? 16 : 26);
  s.dodgeUntil = now4 + 10 + (sr >= 5 ? 6 : 0) + (sym ? 2 : 0);
  s.dodgeFrom = danger.location;
  particle(p.dimension, "spidey:sense_danger", V.add(p.getHeadLocation(), { x: 0, y: 0.25, z: 0 }));
  psound(p, "spidey.sense", 0.8, rand(0.95, 1.1));
  if (projectile || isBoss(danger)) {
    safe(() => p.camera.fade({ fadeColor: { red: 0.55, green: 0.02, blue: 0.02 }, fadeTime: { fadeInTime: 0.04, holdTime: 0, fadeOutTime: 0.22 } }));
  }
  const dist = Math.round(V.dist(danger.location, p.location));
  actionbar(p, `\xA7c\xA7l\u26A0 ${direction(p, danger.location)} \xA7r\xA7f- JUMP!`);
  s.threats = [{ name: foeName(danger), dist, dir: direction(p, danger.location) }];
  s.threatUntil = now4 + 100;
  s.lastAlert = now4;
}
function sensePulse(p) {
  const d = data(p);
  if (!d.powers) return;
  const s = state(p);
  const now4 = system7.currentTick;
  if (now4 < s.pulseReady) {
    actionbar(p, `\xA76Spider-sense recharging: \xA7f${Math.ceil((s.pulseReady - now4) / 20)}s`);
    return;
  }
  const sym = symbiote(p, d);
  const sr = rank(d, "sense", sym);
  s.pulseReady = now4 + Math.max(80, 200 - sr * 6);
  const radius = senseRange(d, sym) * 1.8 + 6;
  const foes = hostilesNear(p, p.location, radius).sort((a, b) => V.dist(a.location, p.location) - V.dist(b.location, p.location));
  safe(() => p.camera.fade({ fadeColor: { red: 0.6, green: 0.05, blue: 0.02 }, fadeTime: { fadeInTime: 0.06, holdTime: 0.04, fadeOutTime: 0.5 } }));
  psound(p, "spidey.sense", 1, 0.75);
  psound(p, "spidey.heartbeat", 0.8, 1);
  particle(p.dimension, "spidey:sense_danger", V.add(p.getHeadLocation(), { x: 0, y: 0.25, z: 0 }));
  act(p, "thwip_both");
  const slowTicks = 50 + sr * 4;
  for (const e of foes) {
    const top = V.add(e.location, { x: 0, y: 2.4, z: 0 });
    safe(() => p.spawnParticle("spidey:sense_mark", top));
    safe(() => e.addEffect("slowness", slowTicks, { amplifier: sr >= 10 ? 4 : 3, showParticles: false }));
    safe(() => e.addEffect("weakness", slowTicks, { amplifier: 0, showParticles: false }));
  }
  for (let k = 1; k <= 6; k++) {
    system7.runTimeout(() => {
      if (!valid(p)) return;
      for (const e of foes) if (valid(e)) safe(() => p.spawnParticle("spidey:sense_mark", V.add(e.location, { x: 0, y: 2.4, z: 0 })));
    }, k * 10);
  }
  s.dodgeUntil = now4 + 30;
  s.lastAlert = now4;
  addFocus(p, 5);
  if (!foes.length) {
    s.threats = [];
    s.threatUntil = now4 + 100;
    actionbar(p, "\xA76\xA7lSPIDER-SENSE \xA7r\xA77All quiet");
    return;
  }
  s.threats = foes.slice(0, 4).map((e) => ({
    name: foeName(e),
    dist: Math.round(V.dist(e.location, p.location)),
    dir: direction(p, e.location)
  }));
  s.threatUntil = now4 + 200;
  actionbar(p, `\xA7c\xA7l\u26A0 ${foes.length} ENEM${foes.length === 1 ? "Y" : "IES"} \xA7r\xA77slowed`);
  addXp(p, 1);
}
function filterHurt(p, cause, amount, attacker) {
  const d = data(p);
  if (!d.powers) return amount;
  const s = state(p);
  if (cause === "fall") return 0;
  if (system7.currentTick <= s.invulnUntil) return 0;
  if (attacker?.typeId === "spidey:altered_spider" || attacker?.typeId === "spidey:symbiote") return amount;
  const sym = symbiote(p, d);
  const melee = cause === "entityAttack" && !!attacker;
  if (cause === "projectile" || melee) {
    const suit = SUIT_BY_ID[worn(p).full ?? ""];
    const reflex = hasMod(d, "reflex") ? 0.15 : 0;
    const chance = (cause === "projectile" ? Math.min(0.9, (suit?.dodge ?? 0.3) + rank(d, "sense", sym) * 0.02 + (d.hormone >= 3 ? 0.1 : 0)) : autoDodge(d, sym)) + reflex;
    if (Math.random() < chance) {
      const src = attacker && safe(() => attacker.location) || V.add(p.location, yawDir(p.getRotation().y));
      const away = V.norm({ x: p.location.x - src.x, y: 0, z: p.location.z - src.z });
      const sgn = Math.random() < 0.5 ? 1 : -1;
      const dir = V.norm(V.add({ x: -away.z * sgn, y: 0, z: away.x * sgn }, V.mul(away, 0.6)));
      s.invulnUntil = system7.currentTick + 4;
      system7.run(() => {
        if (!valid(p)) return;
        dodgeDash(p, dir, 0.9, 10);
        actionbar(p, "\xA7b\xA7lDODGED! \xA7r\xA77Spider-sense saved you.");
      });
      s.lastAlert = system7.currentTick;
      d.stats.dodges++;
      save(p);
      return 0;
    }
  }
  let cut2 = damageReduction(d, sym);
  if (hasMod(d, "shock") && (cause === "projectile" || cause.includes("xplosion"))) cut2 = Math.min(0.85, cut2 + 0.4);
  if (cause.includes("xplosion") && worn(p).full === "doombreaker") cut2 = Math.min(0.9, cut2 + (1 - cut2) * 0.5);
  return amount * (1 - cut2);
}
function tickLanding(p, s, d) {
  const v = safe(() => p.getVelocity(), V.zero()) ?? V.zero();
  if (!p.isOnGround) {
    s.airborne++;
    s.fallSpeed = Math.min(s.fallSpeed, v.y);
    if (v.y < -0.75 && !s.swing && !s.zip && !s.slam && !s.flight) {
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
    if (!s.swing) s.chain = 0;
    s.kicks = 0;
  }
  s.lastVel = v;
}
function tickSpeedFx(p, s) {
  const v = s.lastVel;
  const speed = V.len(v);
  if (p.isOnGround || speed < 0.85 || !(s.swing || s.zip || s.airborne > 4)) return;
  const dir = V.mul(v, 1 / speed);
  const head2 = p.getHeadLocation();
  const up = Math.abs(dir.y) > 0.95 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const right = V.norm(V.cross(dir, up));
  const upv = V.cross(right, dir);
  const n = speed > 1.45 ? 3 : speed > 1.1 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const ang2 = rand(0, Math.PI * 2);
    const r = rand(1, 2);
    const off = V.add(V.mul(right, Math.cos(ang2) * r), V.mul(upv, Math.sin(ang2) * r * 0.75));
    const a = V.add(head2, V.add(off, V.mul(dir, rand(1.5, 3.5))));
    particleVars(p.dimension, "spidey:wind", a, { d: V.mul(dir, -1), speed: 6 + speed * 8 });
  }
  const now4 = system7.currentTick;
  if (now4 >= s.windAt) {
    s.windAt = now4 + 16;
    sound(p.dimension, "spidey.glide", p.location, clamp((speed - 0.7) * 0.5, 0.15, 0.7), 0.8 + speed * 0.2);
  }
}
function moveInfo(p) {
  const s = state(p);
  return { speed: Math.round(V.len(s.lastVel) * 20), chain: s.chain };
}
var MOVE_STOP = "q.is_in_water || q.is_riding || q.is_gliding || q.is_sleeping";
function canMove(p, d) {
  return d.settings.moves && !p.isInWater && !p.isSwimming && !p.isGliding && !p.isSleeping && !p.isFlying && !p.isClimbing && !safe(() => p.getComponent("minecraft:riding")?.entityRidingOn);
}
function updateGait(p, s, d) {
  const name = poseName(p);
  if (!canMove(p, d)) {
    if (name) clearPose(p);
    return;
  }
  s.gait = p.isSprinting ? Math.min(5, Math.max(0, s.gait) + 1) : Math.max(-5, Math.min(0, s.gait) - 1);
  let want = isMove(name) && (name === "run" || name === "walk") ? name : p.isSprinting ? "run" : "walk";
  if (s.gait >= 2) want = "run";
  else if (s.gait <= -4) want = "walk";
  if (name !== want) pose(p, want, MOVE_STOP, 0.2);
  else if (poseAge(p) > 300 && Math.hypot(s.lastVel.x, s.lastVel.z) < 0.01) repose(p, want, MOVE_STOP, 0.2);
}
function updateJump(p, s, d) {
  const name = poseName(p);
  const landing = name?.startsWith("land_") && poseAge(p) > 8;
  if (name && name !== "walk" && name !== "run" && name !== "stance" && !landing) return;
  if (s.airborne > 6 || s.lastVel.y < 0.2 || !canMove(p, d)) return;
  const fast = p.isSprinting && Math.hypot(s.lastVel.x, s.lastVel.z) > 0.18;
  if (s.lead === "r") pose(p, fast ? "leap_r" : "jump_r", AIR_ONLY, 0.2);
  else pose(p, fast ? "leap_l" : "jump_l", AIR_ONLY, 0.2);
  s.lead = s.lead === "r" ? "l" : "r";
}
var AIR_ONLY = "q.is_on_ground || q.is_in_water || q.is_riding || q.is_gliding";
function updatePose(p, s, d) {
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
    if (name?.startsWith("reach_") && poseAge(p) < 12) return;
    if (s.flight?.dive) {
      pose(p, "dive");
      return;
    }
    const vy = s.lastVel.y;
    if (s.airborne > 8 && vy < -0.45 && name !== "fall" && !p.isFlying && !p.isGliding) pose(p, "fall");
    else updateJump(p, s, d);
    return;
  }
  if (name?.startsWith("land_")) {
    landed(p);
    return;
  }
  if (wantsStance(p, s)) {
    if (name !== "stance") pose(p, "stance", "!q.is_on_ground || q.is_in_water", 0.3);
    return;
  }
  updateGait(p, s, d);
}
function wantsStance(p, s) {
  if (system7.currentTick % 10 !== 0) return poseName(p) === "stance";
  const held = safe(() => p.getComponent("minecraft:inventory")?.container?.getItem(p.selectedSlotIndex)?.typeId);
  s.stance = held === "spidey:ab_strike" && hostilesNear(p, p.location, 10).length > 0;
  return s.stance;
}
function tickPowers(p) {
  const d = data(p);
  const s = state(p);
  if (s.swing) tickSwing(p, s, d);
  else if (s.zip) tickZip(p, s, d);
  else if (s.flight) tickFlight(p, s);
  if (!s.swing && !s.zip && ropes.has(p.id)) clearRope(p);
  if (!d.powers) {
    if (isMove(poseName(p))) clearPose(p);
    return;
  }
  if (s.chainAt && system7.currentTick >= s.chainAt) {
    s.chainAt = 0;
    const held = safe(() => p.getComponent("minecraft:inventory")?.container?.getItem(p.selectedSlotIndex)?.typeId);
    if (!held || !WEB_TOOLS.includes(held)) s.holding = false;
    if (s.holding && !s.swing && !s.zip && !p.isOnGround && !p.isInWater) attach2(p, s.chainOrganic, d, true);
  }
  if (!s.swing && !s.zip && !s.glide) tickCrawl(p, s, d);
  if (s.glide) tickGlide(p, s, d);
  tickLanding(p, s, d);
  tickSpeedFx(p, s);
  updatePose(p, s, d);
  if (system7.currentTick % 4 === 0) tickSense(p, s, d);
  if (s.focus > 0 && system7.currentTick % 40 === 0) s.focus = Math.max(0, s.focus - 1);
}

// src/enemies.ts
var HENCH = [
  { name: "Street Crew Bruiser", short: "Street Crew" },
  { name: "Volt Gang Enforcer", short: "Volt Gang" },
  { name: "Jack Crew Gunner", short: "Jack Crew" },
  { name: "Redline Riot Guard", short: "Redline" },
  { name: "Redline Rifleman", short: "Redline" },
  { name: "Chrono Raider", short: "Chrono Raiders" },
  { name: "Chrono Brute", short: "Chrono Raiders" }
];
var TIERS = [
  { name: "Rookie", col: "\xA77" },
  { name: "Veteran", col: "\xA7a" },
  { name: "Elite", col: "\xA76" },
  { name: "Enhanced", col: "\xA7d" }
];
var TIER_DMG = [1, 1.35, 1.75, 2.3];
var V_STREET = 0;
var V_VOLT = 1;
var V_JACK = 2;
var V_RIOT = 3;
var V_RIFLE = 4;
var V_RAIDER = 5;
var V_BRUTE = 6;
var A_AIM = 3;
var A_STUN = 4;
var A_SMASH = 5;
var A_GUARD = 6;
var A_SLASH = 9;
var A_LUNGE = 11;
var A_THROW = 13;
var POOL_STREET = [V_STREET, V_STREET, V_VOLT, V_VOLT, V_JACK, V_RIOT, V_RIFLE];
var POOL_CITY = [V_RAIDER, V_RAIDER, V_BRUTE, V_STREET, V_VOLT, V_RIFLE];
var brains = /* @__PURE__ */ new Map();
function brain(e) {
  let b = brains.get(e.id);
  if (!b) {
    const t = system8.currentTick;
    b = {
      next: { special: t + 60 + rand(0, 60), blink: t + 80 + rand(0, 60), pulse: t + 160, bash: t + 40, laser: t + 120 },
      animUntil: 0,
      blocks: 0,
      blockAt: 0,
      guardDownUntil: 0,
      rewound: false,
      hist: [],
      far: 0
    };
    brains.set(e.id, b);
  }
  return b;
}
function henchDebug(e) {
  return `loaded=${safe(() => e.dimension.isChunkLoaded(e.location))} tier=${tierOf(e)} v=${variantOf(e)} pending=${pending.has(e.id)} tags=${safe(() => e.getTags().join(","))} at=${Math.round(e.location.x)},${Math.round(e.location.y)},${Math.round(e.location.z)} hp=${healthOf(e)?.currentValue}`;
}
function forgetHench(id) {
  brains.delete(id);
  pending.delete(id);
}
function variantOf(e) {
  return safe(() => e.getProperty("spidey:variant")) ?? 0;
}
function tierOf(e) {
  return safe(() => e.getProperty("spidey:tier")) ?? 0;
}
function henchLabel(v, t) {
  const tier = TIERS[clamp(t, 1, 4) - 1];
  return `${tier.col}${tier.name} \xA7f${HENCH[clamp(v, 0, 6)].name}`;
}
function rollTier(level, bonus = 0) {
  const table = level < 4 ? [70, 30, 0, 0] : level < 9 ? [35, 45, 20, 0] : level < 16 ? [15, 40, 35, 10] : [5, 30, 45, 20];
  let r = Math.random() * 100;
  let t = 1;
  for (let i = 0; i < 4; i++) {
    if (r < table[i]) {
      t = i + 1;
      break;
    }
    r -= table[i];
  }
  return clamp(t + bonus, 1, 4);
}
function nearestPlayer(e, r) {
  const ps = safe(() => e.dimension.getPlayers({
    location: e.location,
    maxDistance: r,
    excludeGameModes: ["Spectator", "Creative"]
  }), []) ?? [];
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
var pending = /* @__PURE__ */ new Map();
function setupHench(e, o = {}) {
  if (!valid(e) || tierOf(e) > 0) return;
  if (pending.has(e.id)) {
    if (Object.keys(o).length) pending.set(e.id, o);
    return;
  }
  pending.set(e.id, o);
  system8.runTimeout(() => applyHench(e), 1);
}
function onHenchSpawn(e) {
  if (!valid(e) || tierOf(e) > 0) return;
  if (!pending.has(e.id)) pending.set(e.id, {});
  applyHench(e);
}
function applyHench(e) {
  if (!valid(e)) return;
  const o = pending.get(e.id);
  if (!o) return;
  pending.delete(e.id);
  if (tierOf(e) > 0) return;
  let code = safe(() => e.getDynamicProperty("spidey:hench"));
  if (!code) {
    const city = safe(() => e.dimension.id) === CITY_DIM;
    const pool = o.pool ?? (city ? POOL_CITY : POOL_STREET);
    const v = clamp(o.variant ?? pool[Math.floor(Math.random() * pool.length)], 0, 6);
    const p = nearestPlayer(e, 96);
    const level = p ? data(p).hero.level : 1;
    const t = clamp(o.tier ?? rollTier(level, (o.bonus ?? 0) + (city ? 1 : 0)), 1, 4);
    code = v * 10 + t;
    safe(() => e.setDynamicProperty("spidey:hench", code));
    if (o.tag) safe(() => e.addTag(o.tag));
  }
  commitHench(e, code);
}
function commitHench(e, code) {
  const v = clamp(Math.floor(code / 10), 0, 6), t = clamp(code % 10, 1, 4);
  safe(() => e.setProperty("spidey:variant", v));
  safe(() => e.setProperty("spidey:tier", t));
  safe(() => e.triggerEvent(`spidey:setup_${v}_${t}`));
  safe(() => e.nameTag = henchLabel(v, t));
  system8.runTimeout(() => {
    const hp = valid(e) && tierOf(e) > 0 ? healthOf(e) : void 0;
    if (hp) safe(() => hp.resetToMaxValue());
  }, 2);
}
function setAnim(e, b, n, ticks) {
  safe(() => e.setProperty("spidey:anim", n));
  b.animUntil = system8.currentTick + ticks;
}
function hurtPlayer(p, e, amount) {
  safe(() => p.applyDamage(amount, { cause: EntityDamageCause2.entityAttack, damagingEntity: e }));
}
function head(e, up = 2.2) {
  return V.add(e.location, { x: 0, y: up, z: 0 });
}
function telegraph(e, p, big = false) {
  particle(e.dimension, "spidey:sense_danger", head(e, big ? 3 : 2.4));
  markAlert(p);
  safe(() => p.playSound("spidey.sense", { volume: 0.5, pitch: big ? 0.7 : 1.1 }));
}
function flat(a, b) {
  return V.norm({ x: b.x - a.x, y: 0, z: b.z - a.z });
}
function push(e, v) {
  safe(() => e.clearVelocity());
  safe(() => e.applyImpulse(v));
}
function stunnedHench(e) {
  const until = safe(() => e.getDynamicProperty("spidey:stun"));
  return !!until && until > system8.currentTick || webbedLevel(e) >= 3;
}
function tickHench(e) {
  const b = brain(e);
  const now4 = system8.currentTick;
  if (tierOf(e) === 0) {
    const code = safe(() => e.getDynamicProperty("spidey:hench"));
    if (!code) setupHench(e);
    else if (now4 % 10 === 0) commitHench(e, code);
    return;
  }
  const v = variantOf(e);
  const t = Math.max(1, tierOf(e));
  if (b.animUntil && now4 > b.animUntil) {
    b.animUntil = 0;
    safe(() => e.setProperty("spidey:anim", 0));
  }
  if (t === 4 && now4 % 8 === 0) particle(e.dimension, "spidey:glow", V.add(e.location, { x: rand(-0.4, 0.4), y: rand(0.4, 2), z: rand(-0.4, 0.4) }));
  if ((v === V_RAIDER || v === V_BRUTE) && now4 % 30 === 0) particle(e.dimension, "spidey:glitch", head(e, 1.2));
  if (now4 % 10 === 0) {
    b.hist.push(e.location);
    if (b.hist.length > 6) b.hist.shift();
  }
  const p = nearestPlayer(e, 26);
  if (!p) {
    if (now4 % 100 === 0 && !safe(() => e.hasTag("spidey_crime"), false)) {
      if (!nearestPlayer(e, 72) && ++b.far >= (safe(() => e.hasTag("spidey_story"), false) ? 18 : 6)) safe(() => e.remove());
    }
    return;
  }
  b.far = 0;
  if (stunnedHench(e)) return;
  const dist = V.dist(p.location, e.location);
  const cd = [1, 0.85, 0.7, 0.55][t - 1];
  const dmg = TIER_DMG[t - 1];
  if (t === 4 && now4 % 40 === 0) {
    const hp = healthOf(e);
    if (hp && hp.currentValue < hp.effectiveMax * 0.5) effect(e, "speed", 60, 0);
  }
  switch (v) {
    case V_STREET:
      if (t >= 2 && now4 > b.next.special && dist < 4.5) {
        b.next.special = now4 + Math.floor(rand(140, 200) * cd);
        telegraph(e, p);
        setAnim(e, b, A_SLASH, 16);
        system8.runTimeout(() => {
          if (!valid(e) || !valid(p) || stunnedHench(e)) return;
          if (V.dist(p.location, e.location) < 3.4) {
            hurtPlayer(p, e, 5 * dmg);
            const d = flat(e.location, p.location);
            setVelocity(p, { x: d.x * 1.4, y: 0.45, z: d.z * 1.4 });
            sound(e.dimension, "spidey.heavy_impact", p.location, 1, 1.1);
            particle(e.dimension, "spidey:hit_spark", head(p, 1.2));
          }
        }, 10);
      }
      break;
    case V_VOLT:
      if (t >= 2 && now4 > b.next.special && dist > 3 && dist < 10) {
        b.next.special = now4 + Math.floor(rand(160, 220) * cd);
        telegraph(e, p);
        for (let i = 0; i < 4; i++) system8.runTimeout(() => valid(e) && particle(e.dimension, "spidey:rift_spark", head(e, 1.3)), i * 2);
        system8.runTimeout(() => {
          if (!valid(e) || !valid(p) || stunnedHench(e)) return;
          setAnim(e, b, A_LUNGE, 12);
          const d = flat(e.location, p.location);
          push(e, { x: d.x * 1.6, y: 0.25, z: d.z * 1.6 });
          sound(e.dimension, "spidey.zap", e.location, 1, 1.3);
          let landed2 = false;
          for (let k = 1; k <= 8; k++) {
            system8.runTimeout(() => {
              if (landed2 || !valid(e) || !valid(p)) return;
              particle(e.dimension, "spidey:rift_spark", head(e, 1.1));
              if (V.dist(p.location, e.location) < 1.9) {
                landed2 = true;
                hurtPlayer(p, e, 4 * dmg);
                effect(p, "slowness", 60, 1);
                particle(e.dimension, "spidey:rift_spark", head(p, 1.2));
              }
            }, k);
          }
        }, 9);
      }
      break;
    case V_JACK:
      if (dist < 22) setAnim(e, b, A_AIM, 12);
      if (dist < 3.2 && now4 > b.next.bash) {
        b.next.bash = now4 + 60;
        setAnim(e, b, A_THROW, 10);
        system8.runTimeout(() => {
          if (!valid(e) || !valid(p) || V.dist(p.location, e.location) > 3.4) return;
          hurtPlayer(p, e, 3 * dmg);
          const d = flat(e.location, p.location);
          setVelocity(p, { x: d.x * 1.6, y: 0.35, z: d.z * 1.6 });
        }, 5);
      }
      break;
    case V_RIOT:
      if (dist < 2.8 && now4 > b.next.bash && now4 > b.guardDownUntil) {
        b.next.bash = now4 + Math.floor(100 * cd);
        setAnim(e, b, A_GUARD, 10);
        system8.runTimeout(() => {
          if (!valid(e) || !valid(p) || V.dist(p.location, e.location) > 3.2) return;
          hurtPlayer(p, e, 2.5 * dmg);
          const d = flat(e.location, p.location);
          setVelocity(p, { x: d.x * 1.9, y: 0.3, z: d.z * 1.9 });
          sound(e.dimension, "spidey.heavy_impact", e.location, 0.8, 1.4);
        }, 4);
      } else if (t >= 3 && now4 > b.next.special && dist > 5 && dist < 12) {
        b.next.special = now4 + Math.floor(rand(180, 240) * cd);
        telegraph(e, p);
        system8.runTimeout(() => {
          if (!valid(e) || !valid(p)) return;
          const d = flat(e.location, p.location);
          setAnim(e, b, A_GUARD, 14);
          for (let k = 0; k < 6; k++) system8.runTimeout(() => valid(e) && push(e, { x: d.x * 0.7, y: 0, z: d.z * 0.7 }), k * 2);
          system8.runTimeout(() => {
            if (valid(e) && valid(p) && V.dist(p.location, e.location) < 2.4) {
              hurtPlayer(p, e, 4 * dmg);
              setVelocity(p, { x: d.x * 2.2, y: 0.4, z: d.z * 2.2 });
            }
          }, 12);
        }, 8);
      }
      break;
    case V_RIFLE:
      if (dist < 18) setAnim(e, b, A_AIM, 12);
      if (t >= 3 && now4 > b.next.laser && dist < 18) {
        b.next.laser = now4 + Math.floor(rand(200, 260) * cd);
        telegraph(e, p);
        for (let k = 0; k < 6; k++) {
          system8.runTimeout(() => {
            if (valid(e) && valid(p)) line(e.dimension, "spidey:sense_mark", head(e, 1.5), head(p, 1.1), 1.2, 20);
          }, k * 3);
        }
        for (let i = 0; i < 6; i++) system8.runTimeout(() => valid(e) && valid(p) && fireBullet(e, p), 20 + i * 3);
      }
      break;
    case V_RAIDER:
      raider(e, b, p, dist, t, cd, dmg);
      break;
    case V_BRUTE:
      brute(e, b, p, dist, t, cd, dmg);
      break;
  }
}
function fireBullet(e, target) {
  fireAmmo(e, target, "spidey:hench_bullet", 3);
}
var SPREAD = [7, 4.5, 3, 1.8];
function fireAmmo(e, target, type, spread) {
  const rocket = type === "spidey:rocket";
  const speed = rocket ? 1.05 : 2.6;
  const from = head(e, rocket ? 1.75 : 1.45);
  const chest4 = V.add(target.location, { x: 0, y: 1.1, z: 0 });
  const ticks = Math.min(V.dist(from, chest4) / speed, 30);
  const v = safe(() => target.getVelocity()) ?? { x: 0, y: 0, z: 0 };
  const lead = V.clampLen({ x: v.x * ticks * 0.5, y: 0, z: v.z * ticks * 0.5 }, 1.5);
  if (rocket) lead.y = 6e-3 * ticks * ticks;
  const aim = V.norm(V.sub(V.add(chest4, lead), from));
  const inWay = safe(() => e.dimension.getEntitiesFromRay(from, aim, { maxDistance: V.dist(from, chest4), type: "spidey:thug" }), []) ?? [];
  if (inWay.some((h) => h.entity.id !== e.id)) return;
  const shot = safe(() => e.dimension.spawnEntity(type, V.add(from, V.mul(aim, 0.9))));
  if (!shot) return;
  safe(() => shot.addTag("spidey_aimed"));
  const proj = safe(() => shot.getComponent("minecraft:projectile"));
  if (proj) {
    proj.owner = e;
    safe(() => proj.shoot(V.mul(aim, speed), { uncertainty: spread }));
  }
  if (rocket) {
    rockets.set(shot, system8.currentTick);
    sound(e.dimension, "spidey.whoosh", from, 1.2, 0.6);
  }
  particle(e.dimension, "spidey:muzzle", V.add(from, V.mul(aim, 0.7)));
  if (!rocket) sound(e.dimension, "spidey.gunshot", from, 1.2, rand(1, 1.3));
}
function raider(e, b, p, dist, t, cd, dmg) {
  const now4 = system8.currentTick;
  const hp = healthOf(e);
  if (t >= 3 && !b.rewound && hp && hp.currentValue > 0 && hp.currentValue < hp.effectiveMax * 0.35 && b.hist.length) {
    b.rewound = true;
    const back = b.hist[0];
    line(e.dimension, "spidey:glitch", e.location, back, 0.6, 30);
    sound(e.dimension, "spidey.rift", e.location, 0.8, 1.6);
    safe(() => e.teleport(back));
    safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + hp.effectiveMax * 0.35)));
    particle(e.dimension, "spidey:portal_swirl", head(e, 1));
    actionbar(p, "\xA7bThe Chrono Raider rewinds time!");
    return;
  }
  if (now4 > b.next.blink && dist > 3 && dist < 14) {
    b.next.blink = now4 + Math.floor(rand(150, 210) * cd);
    telegraph(e, p);
    system8.runTimeout(() => {
      if (!valid(e) || !valid(p) || stunnedHench(e)) return;
      const yaw = (safe(() => p.getRotation().y, 0) ?? 0) * Math.PI / 180;
      const behind = { x: p.location.x + Math.sin(yaw) * 1.8, y: p.location.y, z: p.location.z - Math.cos(yaw) * 1.8 };
      particle(e.dimension, "spidey:portal_swirl", head(e, 1));
      safe(() => e.teleport(behind, { facingLocation: p.location }));
      particle(e.dimension, "spidey:portal_swirl", head(e, 1));
      sound(e.dimension, "spidey.teleport", behind, 1, 1.4);
      setAnim(e, b, A_SLASH, 10);
      system8.runTimeout(() => {
        if (valid(e) && valid(p) && V.dist(p.location, e.location) < 2.8) {
          hurtPlayer(p, e, 4 * dmg);
          particle(e.dimension, "spidey:katana_slash", head(p, 1.2));
          sound(e.dimension, "spidey.slash", p.location, 1, 1.2);
        }
      }, 6);
    }, 8);
    return;
  }
  if (t >= 2 && now4 > b.next.pulse && dist < 5) {
    b.next.pulse = now4 + Math.floor(rand(220, 280) * cd);
    telegraph(e, p);
    setAnim(e, b, A_THROW, 12);
    system8.runTimeout(() => {
      if (!valid(e)) return;
      sound(e.dimension, "spidey.surge", e.location, 1, 0.6);
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * Math.PI * 2;
        particle(e.dimension, "spidey:glitch", V.add(e.location, { x: Math.cos(a) * 3, y: 0.6, z: Math.sin(a) * 3 }));
      }
      for (const q of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 5 }), []) ?? []) {
        effect(q, "slowness", 70, 2);
        effect(q, "mining_fatigue", 70, 1);
        actionbar(q, "\xA7bTime slows around you...");
      }
    }, 8);
  }
}
function brute(e, b, p, dist, t, cd, dmg) {
  const now4 = system8.currentTick;
  if (now4 > b.next.special && dist < 4.5) {
    b.next.special = now4 + Math.floor(rand(130, 180) * cd);
    telegraph(e, p, true);
    setAnim(e, b, A_SMASH, 22);
    system8.runTimeout(() => {
      if (!valid(e) || stunnedHench(e)) return;
      const r = 3.5 + t * 0.3;
      sound(e.dimension, "spidey.heavy_impact", e.location, 1.4, 0.7);
      particle(e.dimension, "spidey:shockwave", V.add(e.location, { x: 0, y: 0.2, z: 0 }));
      for (let k = 0; k < 14; k++) {
        const a = k / 14 * Math.PI * 2;
        particle(e.dimension, "spidey:rift_debris", V.add(e.location, { x: Math.cos(a) * r * 0.8, y: 0.3, z: Math.sin(a) * r * 0.8 }));
      }
      for (const q of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: r }), []) ?? []) {
        hurtPlayer(q, e, 6 * dmg);
        const d = flat(e.location, q.location);
        setVelocity(q, { x: d.x * 1, y: 0.75, z: d.z * 1 });
        effect(q, "slowness", 60, 1);
      }
    }, 12);
    return;
  }
  if (t >= 2 && now4 > b.next.blink && dist > 6 && dist < 16) {
    b.next.blink = now4 + Math.floor(rand(200, 260) * cd);
    telegraph(e, p, true);
    system8.runTimeout(() => {
      if (!valid(e) || !valid(p)) return;
      const d = flat(e.location, p.location);
      setAnim(e, b, A_LUNGE, 16);
      sound(e.dimension, "spidey.roar", e.location, 0.8, 1.3);
      for (let k = 0; k < 8; k++) system8.runTimeout(() => valid(e) && push(e, { x: d.x * 0.8, y: 0, z: d.z * 0.8 }), k * 2);
      let landed2 = false;
      for (let k = 2; k <= 16; k += 2) {
        system8.runTimeout(() => {
          if (landed2 || !valid(e) || !valid(p) || V.dist(p.location, e.location) > 2.2) return;
          landed2 = true;
          hurtPlayer(p, e, 5 * dmg);
          setVelocity(p, { x: d.x * 2.4, y: 0.55, z: d.z * 2.4 });
        }, k);
      }
    }, 10);
  }
}
function onHenchHurt(e, attacker, amount) {
  if (variantOf(e) !== V_RIOT || amount <= 0 || !attacker || attacker.typeId !== "minecraft:player") return;
  const b = brain(e);
  const now4 = system8.currentTick;
  if (now4 < b.guardDownUntil || stunnedHench(e) || webbedLevel(e) >= 1) return;
  if (attacker.location.y > e.location.y + 1) return;
  const yaw = (safe(() => e.getRotation().y, 0) ?? 0) * Math.PI / 180;
  const facing = { x: -Math.sin(yaw), y: 0, z: Math.cos(yaw) };
  const to = flat(e.location, attacker.location);
  if (V.dot(facing, to) < 0.35) return;
  const hp = healthOf(e);
  if (!hp || hp.currentValue <= 0) return;
  safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount * 0.85)));
  sound(e.dimension, "spidey.heavy_impact", e.location, 0.7, 1.8);
  particle(e.dimension, "spidey:hit_spark", V.add(e.location, { x: to.x * 0.7, y: 1.2, z: to.z * 0.7 }));
  b.blocks = now4 - b.blockAt < 80 ? b.blocks + 1 : 1;
  b.blockAt = now4;
  const p = attacker;
  if (b.blocks >= 4) {
    b.blocks = 0;
    b.guardDownUntil = now4 + 80;
    setAnim(e, b, A_STUN, 50);
    safe(() => e.setDynamicProperty("spidey:stun", now4 + 50));
    actionbar(p, "\xA7a\xA7lGUARD BROKEN! \xA7r\xA77Hit him now.");
    sound(e.dimension, "spidey.kick_hit", e.location, 1, 0.6);
  } else {
    actionbar(p, "\xA7e\xA7lBLOCKED! \xA7r\xA77Web him, jump-attack, hit from behind, or keep hitting to break the shield.");
  }
}
function onHenchHit(p, e) {
  const v = variantOf(e);
  if (v === V_VOLT) {
    effect(p, "slowness", 30, 0);
    particle(p.dimension, "spidey:rift_spark", V.add(p.location, { x: 0, y: 1.2, z: 0 }));
    safe(() => p.playSound("spidey.zap", { volume: 0.6, pitch: 1.5 }));
  } else if (v === V_BRUTE) {
    effect(p, "slowness", 30, 1);
  }
}
var rockets = /* @__PURE__ */ new Map();
function onAmmoSpawn(e) {
  system8.run(() => {
    if (!valid(e) || safe(() => e.hasTag("spidey_aimed"))) return;
    const type = e.typeId;
    const owner = safe(() => e.getComponent("minecraft:projectile")?.owner);
    if (!owner || !valid(owner) || owner.typeId !== "spidey:thug") return;
    const p = nearestPlayer(owner, 48);
    if (!p) return;
    safe(() => e.remove());
    fireAmmo(owner, p, type, SPREAD[Math.max(1, tierOf(owner)) - 1]);
  });
}
function tickRockets() {
  const now4 = system8.currentTick;
  for (const [r, born] of rockets) {
    if (!valid(r)) {
      rockets.delete(r);
      continue;
    }
    const at3 = r.location;
    particle(r.dimension, "spidey:smoke", at3);
    particle(r.dimension, "spidey:ember", at3);
    const near2 = now4 - born > 3 && (safe(() => r.dimension.getPlayers({ location: at3, maxDistance: 1.4 }), []) ?? []).length > 0;
    if (near2 || now4 - born > 60) {
      rockets.delete(r);
      const owner = safe(() => r.getComponent("minecraft:projectile")?.owner);
      const dim = r.dimension;
      safe(() => r.remove());
      onHenchAmmo("spidey:rocket", owner, dim, void 0, at3);
    }
  }
}
function onHenchAmmo(type, source, dim, hit, at3) {
  const t = source && valid(source) ? Math.max(1, tierOf(source)) : 1;
  const dmg = TIER_DMG[t - 1];
  if (type === "spidey:hench_bullet") {
    if (!hit || !valid(hit) || hit.typeId === "spidey:thug") return;
    safe(() => hit.applyDamage(3 * dmg, source && valid(source) ? { cause: EntityDamageCause2.entityAttack, damagingEntity: source } : { cause: EntityDamageCause2.entityAttack }));
    return;
  }
  if (type === "spidey:rocket") {
    const r = 2.6 + t * 0.3;
    sound(dim, "spidey.web_bomb", at3, 1.4, 0.6);
    safe(() => dim.playSound("random.explode", at3, { volume: 2.5, pitch: rand(0.85, 1.05) }));
    particle(dim, "minecraft:large_explosion", at3);
    particle(dim, "spidey:shockwave", at3);
    particle(dim, "spidey:smoke", at3);
    particle(dim, "spidey:ember", at3);
    const near2 = safe(() => dim.getEntities({
      location: at3,
      maxDistance: r + 1,
      excludeTypes: ["spidey:thug"],
      excludeFamilies: ["inanimate", "projectile", "spidey_fx"]
    }), []) ?? [];
    for (const q of near2) {
      if (!valid(q)) continue;
      const c = V.add(q.location, { x: 0, y: 0.9, z: 0 });
      const f = 1 - clamp(V.dist(at3, c) / r, 0, 1);
      if (f <= 0) continue;
      safe(() => q.applyDamage((4 + 3 * t) * (0.35 + 0.65 * f), source && valid(source) ? { cause: EntityDamageCause2.entityExplosion, damagingEntity: source } : { cause: EntityDamageCause2.entityExplosion }));
      const out = V.norm({ x: c.x - at3.x, y: 0, z: c.z - at3.z });
      safe(() => q.applyKnockback({ x: out.x * 1.4 * f, z: out.z * 1.4 * f }, 0.25 + 0.35 * f));
    }
  }
}

// src/bosses.ts
var brains2 = /* @__PURE__ */ new Map();
function brain2(e) {
  let b = brains2.get(e.id);
  if (!b) {
    const t = system9.currentTick;
    b = {
      next: {
        leap: t + 80,
        gun: t + 60,
        blink: t + 200,
        pull: t + 100,
        roar: t + 40,
        spawn: t + 60,
        pulse: t + 80,
        combo: t + 20,
        lunge: t + 50,
        nade: t + 140,
        dance: t + 300,
        toss: t + 60,
        counter: t + 140,
        charge: t + 90,
        dive: t + 170,
        snipe: t + 120,
        dash: t + 70,
        smoke: t + 190,
        spinshot: t + 150,
        sticky: t + 210,
        spikes: t + 60,
        pounce: t + 100,
        shriek: t + 220,
        devour: t + 160
      },
      lastHurt: 0,
      phase: 0,
      animUntil: 0,
      leaping: 0,
      quipAt: t + 300,
      combo: 0,
      comboAt: 0,
      lunging: 0,
      surged: false,
      snack: 0,
      snacked: false,
      dance: 0,
      busy: 0,
      guardUntil: 0,
      grab: 0,
      grabId: "",
      grabHits: 0
    };
    brains2.set(e.id, b);
  }
  return b;
}
function forgetBrain(id) {
  brains2.delete(id);
  forgetHench(id);
}
function nearestPlayer2(e, r) {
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
  b.animUntil = system9.currentTick + ticks;
}
function stunned(e) {
  const until = safe(() => e.getDynamicProperty("spidey:stun"));
  return !!until && until > system9.currentTick;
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
  b.leaping = system9.currentTick;
}
function slam(e, b, dmg, r) {
  anim(e, b, 5, 10);
  particle(e.dimension, "spidey:shockwave", e.location);
  sound(e.dimension, "spidey.rumble", e.location, 1, 1.2);
  for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: r }), []) ?? []) {
    safe(() => p.applyDamage(dmg, { cause: EntityDamageCause3.entityAttack, damagingEntity: e }));
    const away = V.norm(V.sub(p.location, e.location));
    setVelocity(p, { x: away.x * 0.9, y: 0.5, z: away.z * 0.9 });
  }
}
var DEADPOOL_QUIPS = {
  fresh: [
    "Hello, person holding the phone! Yes, you. Sit up straight.",
    "Swinging? Show-off. I have a teleporter belt. It's cheating. I love it.",
    "I wrote this fight myself. In crayon. You're welcome.",
    "Quick question before the stabbing: do you do birthday parties?",
    "Everything here is cubes. I'm cubes. Do NOT think about it too long.",
    "Nothing personal, kid. Somebody has to lose an Earth and I just did my laundry on mine."
  ],
  worn: [
    "Ow! Okay! The spider bites!",
    "I'm not losing, I'm building suspense.",
    "You hit like someone who spent their stat points. RESPECT.",
    "If you web my mouth shut I'll just narrate in my head. LOUDER.",
    "Hang on, is that a boss health bar up there? Is that MINE? Why is it going DOWN?"
  ],
  hurt: [
    "Plot twist: I've grown fond of my organs.",
    "My big hairy friend is going to be SO smug about this.",
    "You know there's a second boss, right? He's grumpier. And he smells like wet dog.",
    "Fine! Take the Earth! Mine had bad reviews anyway!"
  ],
  suit: {
    black: ["Ooh, the goth phase. We've all had one.", "Your outfit just licked its lips. Did anyone else see that?"],
    homemade: ["Did your aunt knit that? It's adorable. I'm still going to stab it."],
    cosmic: ["You brought the entire galaxy to a sword fight. Overdressed."],
    doombreaker: ["Metal AND a cape budget? Who is your tailor, a dictator?"]
  }
};
var WOLVERINE_QUIPS = {
  fresh: [
    "Hold still, bub.",
    "Kid put down the mouth. Now you get me.",
    "I've buried more teams than you've had birthdays.",
    "You got ten seconds to swing home. Nine.",
    "Quit bouncin'. You're makin' me dizzy."
  ],
  worn: [
    "Not bad. Not good. Not bad.",
    "That one's already healed. Got another?",
    "You fight like you got somethin' to lose. Good. So do I.",
    "Webs. In my hair. You're gonna regret that."
  ],
  hurt: [
    "I ain't doin' this because I hate you, kid. There's people on my side too.",
    "Everybody I know is on that other Earth. You get that? EVERYBODY.",
    "Bones don't break. Rest of me's startin' to complain.",
    "Finish it or get outta my way."
  ],
  suit: {
    black: ["That thing on you stinks. Take it off before it takes you.", "I can smell two heartbeats. Only one of 'em's yours."],
    doombreaker: ["I know that metal. Never liked the guy who wore it."]
  }
};
var VENOM_QUIPS = {
  fresh: ["WE REMEMBER YOUR HEARTBEAT.", "WE KNOW EVERY PLACE YOU HIDE, SPIDER.", "YOU THREW US AWAY."],
  worn: ["YES. FIGHT. IT MAKES YOU TASTE BETTER.", "YOU WERE NOTHING WITHOUT US.", "WE WERE PERFECT TOGETHER."],
  hurt: ["YOU CANNOT KILL A HUNGER!", "NO MORE BELLS. NO MORE FIRE. ONLY US!", "COME BACK TO US!"],
  suit: {
    black: ["OUR CHILD IS WEARING YOU.", "IT WHISPERS TO US. IT TELLS US YOU ARE AFRAID."],
    antivenom: ["THE WHITE ONE BURNS. TAKE IT OFF!"]
  }
};
function quip(e, b, lines, who, target) {
  if (system9.currentTick < b.quipAt) return;
  b.quipAt = system9.currentTick + 400 + Math.floor(rand(0, 300));
  const left = hpFrac(e);
  let set = left > 0.66 ? lines.fresh : left > 0.33 ? lines.worn : lines.hurt;
  if (lines.suit && target && Math.random() < 0.3) {
    const suit = worn(target).full;
    set = (suit && lines.suit[suit]) ?? set;
  }
  const msg = `${who}\xA7f "${pick(set)}"`;
  for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
    safe(() => p.sendMessage(msg));
  }
  if (e.typeId === "spidey:deadpool") anim(e, b, 7, 30);
}
var A_ROAR = 2;
var A_GUARD2 = 6;
var A_TAUNT = 7;
var A_SLASH2 = 9;
var A_UPPER = 10;
var A_LUNGE2 = 11;
var A_SPIN = 12;
var A_THROW2 = 13;
var A_GUNS = 14;
var A_DANCE = 15;
var BUFF = 1.6;
function holdBoss(e, ticks) {
  const b = brain2(e);
  const t = system9.currentTick;
  b.busy = Math.max(b.busy, t + ticks);
  for (const k of Object.keys(b.next)) b.next[k] = Math.max(b.next[k], t + ticks);
  effect(e, "slowness", ticks, 255, false);
  effect(e, "weakness", ticks, 9, false);
}
function bossEntrance(e) {
  const b = brain2(e);
  const t = system9.currentTick;
  for (const k of Object.keys(b.next)) b.next[k] = Math.max(b.next[k], t + 50);
  if (e.typeId === "spidey:wolverine") {
    b.leaping = t;
    anim(e, b, 1, 40);
  } else {
    anim(e, b, A_TAUNT, 40);
  }
}
function say(e, who, msg) {
  for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
    safe(() => p.sendMessage(`${who}\xA7f "${msg}"`));
  }
}
function pressOn(e, target, push2 = 0.12) {
  const to = V.sub(target.location, e.location);
  const h = Math.hypot(to.x, to.z) || 1;
  safe(() => e.teleport(e.location, { facingLocation: V.add(target.location, { x: 0, y: 1.2, z: 0 }) }));
  if (h > 1.6) safe(() => e.applyImpulse({ x: to.x / h * push2, y: 0, z: to.z / h * push2 }));
}
function strike(e, target, dmg, reach, push2, lift, fx) {
  if (!valid(target) || !valid(e)) return false;
  const to = V.sub(target.location, e.location);
  if (V.len(to) > reach) return false;
  safe(() => target.applyDamage(dmg, { cause: EntityDamageCause3.entityAttack, damagingEntity: e }));
  const h = Math.hypot(to.x, to.z) || 1;
  if (push2 || lift) setVelocity(target, { x: to.x / h * push2, y: lift, z: to.z / h * push2 });
  const at3 = V.add(target.location, { x: 0, y: 1.1, z: 0 });
  particle(e.dimension, fx, at3);
  particle(e.dimension, "spidey:hit_spark", at3);
  return true;
}
var bdebug = { on: false };
var VBUFF = 1.5;
function ready(b, key, t) {
  return t > (b.next[key] ?? 0);
}
function cool(b, key, base, mult = 1) {
  if (bdebug.on) console.warn(`[spidey] boss move ${key}`);
  b.next[key] = system9.currentTick + Math.floor((base + rand(0, base * 0.3)) * mult);
}
function hurt(e, p, dmg) {
  safe(() => p.applyDamage(dmg, { cause: EntityDamageCause3.entityAttack, damagingEntity: e }));
}
function flatTo(from, to) {
  return V.norm({ x: to.x - from.x, y: 0, z: to.z - from.z });
}
function playersNear(dim, at3, r) {
  return safe(() => dim.getPlayers({ location: at3, maxDistance: r }), []) ?? [];
}
function telegraph2(dim, at3, pitch = 1) {
  particle(dim, "spidey:telegraph", V.add(at3, { x: 0, y: 0.1, z: 0 }));
  sound(dim, "spidey.sense", at3, 0.8, pitch);
}
function dangerLine(dim, from, dir, len) {
  for (let k = 1; k <= len; k++) particle(dim, "spidey:sense_danger", V.add(from, { x: dir.x * k, y: 0.25, z: dir.z * k }));
}
function groundAt(dim, at3) {
  for (let dy = 0; dy < 12; dy++) {
    const b = safe(() => dim.getBlock({ x: at3.x, y: at3.y - dy - 0.5, z: at3.z }));
    if (b && !b.isAir && !b.isLiquid) return { x: at3.x, y: Math.floor(at3.y - dy - 0.5) + 1, z: at3.z };
  }
  return at3;
}
function dodging(p) {
  return safe(() => state(p).invulnUntil > system9.currentTick, false) ?? false;
}
function rush(e, dir, steps, stride, reach, hit, wall, fx = "spidey:trail") {
  const dim = e.dimension;
  const done = /* @__PURE__ */ new Set();
  let stopped = false;
  for (let i = 0; i < steps; i++) {
    system9.runTimeout(() => {
      if (stopped || !valid(e)) return;
      let next = V.add(e.location, { x: dir.x * stride, y: 0, z: dir.z * stride });
      const below = safe(() => dim.getBlock({ x: next.x, y: next.y - 0.5, z: next.z }));
      if (below && below.isAir) {
        const deeper = safe(() => dim.getBlock({ x: next.x, y: next.y - 1.5, z: next.z }));
        if (!deeper || deeper.isAir) {
          stopped = true;
          return;
        }
        next = V.add(next, { x: 0, y: -1, z: 0 });
      }
      const face3 = V.add(next, { x: dir.x * 3, y: 1.4, z: dir.z * 3 });
      let ok = safe(() => e.tryTeleport(next, { checkForBlocks: true, keepVelocity: false, facingLocation: face3 }));
      if (!ok) {
        next = V.add(next, { x: 0, y: 1, z: 0 });
        ok = safe(() => e.tryTeleport(next, { checkForBlocks: true, keepVelocity: false, facingLocation: face3 }));
      }
      if (!ok) {
        stopped = true;
        wall?.();
        return;
      }
      particle(dim, fx, V.add(next, { x: 0, y: 1, z: 0 }));
      particle(dim, "spidey:smoke", V.add(next, { x: 0, y: 0.1, z: 0 }));
      for (const p of playersNear(dim, next, reach + 1)) {
        if (done.has(p.id) || V.dist(p.location, next) > reach) continue;
        done.add(p.id);
        hit(p);
      }
    }, i);
  }
}
function tickWolverine(e) {
  const b = brain2(e);
  const t = system9.currentTick;
  const target = nearestPlayer2(e, 40);
  if (b.animUntil && t > b.animUntil) {
    safe(() => e.setProperty("spidey:anim", 0));
    b.animUntil = 0;
  }
  if (stunned(e)) return;
  const berserk = b.phase === 1;
  if (t - b.lastHurt > 50 && t % 10 === 0) {
    heal(e, berserk ? 3 : 2);
    if (hpFrac(e) < 1) particle(e.dimension, "spidey:glow", V.add(e.location, { x: 0, y: 1, z: 0 }));
  }
  if (!b.surged && hpFrac(e) < 0.15) {
    b.surged = true;
    heal(e, (healthOf(e)?.effectiveMax ?? 100) * 0.3);
    anim(e, b, A_ROAR, 30);
    sound(e.dimension, "spidey.roar", e.location, 2, 1.1);
    for (let i = 0; i < 5; i++) particle(e.dimension, "spidey:glow", V.add(e.location, { x: 0, y: 0.4 + i * 0.4, z: 0 }));
    say(e, "\xA7eWolverine:", "Healin' factor, bub. I don't stay down.");
  }
  if (b.phase === 0 && hpFrac(e) < 0.5) {
    b.phase = 1;
    anim(e, b, A_ROAR, 40);
    sound(e.dimension, "spidey.roar", e.location, 2, 1.25);
    effect(e, "speed", 99999, 1, false);
    effect(e, "strength", 99999, 1, false);
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
      safe(() => p.onScreenDisplay.setTitle("", { subtitle: "\xA76Wolverine goes \xA7lBERSERK", fadeInDuration: 5, stayDuration: 40, fadeOutDuration: 10 }));
    }
  }
  if (!target) return;
  quip(e, b, WOLVERINE_QUIPS, "\xA7eWolverine:", target);
  const dist = V.dist(target.location, e.location);
  const dmg = (berserk ? 1.4 : 1) * BUFF;
  if (b.combo > 0) {
    pressOn(e, target, 0.1);
    if (t < b.comboAt) return;
    const step = b.combo;
    if (step <= 2) {
      anim(e, b, A_SLASH2, 7);
      sound(e.dimension, "spidey.slash", e.location, 1.3, step === 1 ? 1 : 1.15);
      strike(e, target, 4 * dmg, 3.4, 0.35, 0.1, "spidey:claw_slash");
      b.combo++;
      b.comboAt = t + (berserk ? 5 : 7);
    } else {
      anim(e, b, A_UPPER, 9);
      sound(e.dimension, "spidey.snikt", e.location, 1.5, 0.9);
      if (strike(e, target, 5 * dmg, 3.4, 0.25, 0.75, "spidey:claw_slash")) effect(target, "wither", 40, 0);
      b.combo = 0;
    }
    return;
  }
  if (b.lunging) {
    if (dist < 2.3) {
      b.lunging = 0;
      effect(target, "slowness", 25, 5, true);
      say(e, "\xA7eWolverine:", "Gotcha.");
      for (let i = 0; i < 4; i++) {
        system9.runTimeout(() => {
          if (!valid(e) || !valid(target)) return;
          anim(e, b, A_SLASH2, 4);
          sound(e.dimension, "spidey.slash", e.location, 1.2, 1 + i * 0.08);
          strike(e, target, 2.5 * dmg, 3.2, 0.1, 0, "spidey:claw_slash");
        }, 3 + i * 4);
      }
      b.next.combo = t + 30;
    } else if (t - b.lunging > 12) {
      b.lunging = 0;
    }
    return;
  }
  if (b.leaping) {
    if (t - b.leaping > 6 && safe(() => e.isOnGround)) {
      b.leaping = 0;
      slam(e, b, (berserk ? 8 : 6) * BUFF, 4);
      sound(e.dimension, "spidey.slash", e.location, 1.5, 0.9);
    }
    return;
  }
  if (b.guardUntil > t) {
    pressOn(e, target, 0);
    if (t % 6 === 0) particle(e.dimension, "spidey:hit_spark", V.add(e.location, { x: 0, y: 1.4, z: 0 }));
    return;
  }
  if (t < b.busy) return;
  if (wolverineSpecials(e, b, target, dist, t, berserk, dmg)) return;
  if (berserk && dist < 7 && t > (b.next.cyclone ?? 0)) {
    b.next.cyclone = t + 160 + Math.floor(rand(0, 60));
    b.next.combo = t + 40;
    say(e, "\xA7eWolverine:", pick(["RRRAAAGH!", "Get over here!", "Snikt, bub."]));
    sound(e.dimension, "spidey.roar", e.location, 2, 1.3);
    for (let i = 0; i < 6; i++) {
      system9.runTimeout(() => {
        if (!valid(e)) return;
        anim(e, b, A_SPIN, 6);
        sound(e.dimension, "spidey.slash", e.location, 1.4, 0.9 + i * 0.07);
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * Math.PI * 2 + i;
          particle(e.dimension, "spidey:claw_slash", V.add(e.location, { x: Math.cos(a) * 2.2, y: 1, z: Math.sin(a) * 2.2 }));
        }
        for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 7 }), []) ?? []) {
          const d = V.dist(p.location, e.location);
          if (d < 3.2) strike(e, p, 2.5 * BUFF, 3.4, 0.15, 0.05, "spidey:claw_slash");
          else {
            const to = V.norm(V.sub(e.location, p.location));
            setVelocity(p, { x: to.x * 0.55, y: 0.05, z: to.z * 0.55 });
          }
        }
      }, 4 + i * 4);
    }
    return;
  }
  if (dist < 3 && t > b.next.combo) {
    b.combo = 1;
    b.comboAt = t + 4;
    b.next.combo = t + (berserk ? 26 : 44) + Math.floor(rand(0, 15));
    sound(e.dimension, "spidey.snikt", e.location, 1.4, rand(0.95, 1.1));
    return;
  }
  if (dist > 4.5 && dist < 12 && t > b.next.lunge) {
    b.next.lunge = t + (berserk ? 60 : 90) + Math.floor(rand(0, 30));
    const to = V.sub(target.location, e.location);
    const h = Math.hypot(to.x, to.z) || 1;
    anim(e, b, A_LUNGE2, 14);
    sound(e.dimension, "spidey.snikt", e.location, 2, 1.05);
    if (Math.random() < 0.4) say(e, "\xA7eWolverine:", "C'mere, bub!");
    safe(() => e.applyImpulse({ x: to.x / h * 1.45, y: 0.28, z: to.z / h * 1.45 }));
    b.lunging = t;
    return;
  }
  if (t > b.next.leap && dist > 6 && dist < 18) {
    b.next.leap = t + (berserk ? 80 : 120) + Math.floor(rand(0, 40));
    sound(e.dimension, "spidey.snikt", e.location, 2, rand(0.9, 1.1));
    leap(e, b, target.location);
  }
}
function wolverineSpecials(e, b, target, dist, t, berserk, dmg) {
  const dim = e.dimension;
  const cd = berserk ? 0.7 : 1;
  if (dist < 2.6 && ready(b, "toss", t)) {
    cool(b, "toss", 220, cd);
    b.busy = t + 24;
    anim(e, b, A_THROW2, 20);
    sound(dim, "spidey.snikt", e.location, 1.2, 0.8);
    system9.runTimeout(() => {
      if (!valid(e) || !valid(target) || V.dist(e.location, target.location) > 3.2 || dodging(target)) return;
      effect(target, "slowness", 14, 6, true);
      hurt(e, target, 4 * dmg);
      particle(dim, "spidey:hit_spark", V.add(target.location, { x: 0, y: 1.2, z: 0 }));
      say(e, "\xA7eWolverine:", pick(["Outta my face!", "Fly, bug!", "Up ya go, bub."]));
      system9.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        const f = flatTo(e.location, target.location);
        setVelocity(target, { x: f.x * 1.7, y: 0.75, z: f.z * 1.7 });
        sound(dim, "spidey.whoosh", target.location, 1.2, 0.8);
        particle(dim, "spidey:impact_flash", V.add(target.location, { x: 0, y: 1, z: 0 }));
      }, 8);
    }, 6);
    return true;
  }
  if (dist < 6 && t - b.lastHurt < 60 && ready(b, "counter", t)) {
    cool(b, "counter", 280, cd);
    b.guardUntil = t + 34;
    b.busy = t + 36;
    anim(e, b, A_GUARD2, 34);
    sound(dim, "spidey.snikt", e.location, 1.5, 1.7);
    say(e, "\xA7eWolverine:", pick(["Go on. Take a swing.", "C'mon, kid. Hit me.", "I'm waitin'."]));
    return true;
  }
  if (dist > 6 && dist < 16 && ready(b, "charge", t)) {
    cool(b, "charge", 220, cd);
    b.busy = t + 36;
    const dir = flatTo(e.location, target.location);
    anim(e, b, A_ROAR, 14);
    sound(dim, "spidey.roar", e.location, 2, 1.2);
    dangerLine(dim, e.location, dir, Math.min(18, Math.ceil(dist) + 4));
    system9.runTimeout(() => {
      if (!valid(e)) return;
      anim(e, b, A_LUNGE2, 16);
      sound(dim, "spidey.whoosh", e.location, 1.6, 0.7);
      rush(e, dir, 16, 1.25, 1.9, (p) => {
        hurt(e, p, 7 * dmg);
        setVelocity(p, { x: dir.x * 1.2, y: 0.85, z: dir.z * 1.2 });
        particle(dim, "spidey:impact_flash", V.add(p.location, { x: 0, y: 1, z: 0 }));
        sound(dim, "spidey.heavy_impact", p.location, 1.6, 0.9);
      }, () => {
        if (!valid(e)) return;
        safe(() => e.setDynamicProperty("spidey:stun", system9.currentTick + 40));
        anim(e, b, 4, 40);
        particle(dim, "spidey:shockwave", e.location);
        sound(dim, "spidey.heavy_impact", e.location, 1.6, 0.6);
        say(e, "\xA7eWolverine:", "Ow. Who put a wall there?");
      }, "spidey:claw_slash");
    }, 14);
    return true;
  }
  if (dist > 5 && dist < 20 && ready(b, "dive", t)) {
    cool(b, "dive", 300, cd);
    b.busy = t + 42;
    say(e, "\xA7eWolverine:", pick(["Heads up, bub!", "Look out below!"]));
    anim(e, b, 1, 26);
    sound(dim, "spidey.snikt", e.location, 2, 0.8);
    safe(() => e.applyImpulse({ x: 0, y: 1.5, z: 0 }));
    system9.runTimeout(() => {
      if (!valid(e) || !valid(target)) return;
      const spot = groundAt(dim, target.location);
      for (let i = 0; i < 4; i++) system9.runTimeout(() => telegraph2(dim, spot, 1 + i * 0.15), i * 4);
      system9.runTimeout(() => {
        if (!valid(e)) return;
        line(dim, "spidey:claw_slash", V.add(e.location, { x: 0, y: 1, z: 0 }), V.add(spot, { x: 0, y: 1, z: 0 }), 1.2, 20);
        if (!safe(() => e.tryTeleport(spot, { checkForBlocks: true, keepVelocity: false }))) return;
        anim(e, b, 5, 12);
        particle(dim, "spidey:shockwave", spot);
        particle(dim, "spidey:impact_flash", V.add(spot, { x: 0, y: 0.6, z: 0 }));
        sound(dim, "spidey.heavy_impact", spot, 2, 0.7);
        sound(dim, "spidey.slash", spot, 1.6, 0.8);
        for (let k = 0; k < 10; k++) {
          const a = k / 10 * Math.PI * 2;
          particle(dim, "spidey:claw_slash", V.add(spot, { x: Math.cos(a) * 2.4, y: 0.6, z: Math.sin(a) * 2.4 }));
        }
        for (const p of playersNear(dim, spot, 3.4)) {
          hurt(e, p, 9 * dmg);
          effect(p, "wither", 60, 0);
          const away = flatTo(spot, p.location);
          setVelocity(p, { x: away.x, y: 0.6, z: away.z });
        }
      }, 16);
    }, 10);
    return true;
  }
  return false;
}
function wolverineCounter(e, b, p) {
  const dim = e.dimension;
  b.guardUntil = 0;
  b.busy = system9.currentTick + 16;
  if (bdebug.on) console.warn("[spidey] boss move counter-hit");
  if (V.dist(e.location, p.location) > 3.5) {
    const to = V.add(p.location, V.mul(flatTo(p.location, e.location), 1.5));
    particle(dim, "spidey:trail", V.add(e.location, { x: 0, y: 1, z: 0 }));
    safe(() => e.tryTeleport(to, { checkForBlocks: true, keepVelocity: false, facingLocation: p.location }));
  }
  anim(e, b, A_UPPER, 10);
  sound(dim, "spidey.snikt", e.location, 1.6, 1.4);
  sound(dim, "spidey.heavy_impact", e.location, 1.2, 1.1);
  if (strike(e, p, 7 * BUFF * (b.phase ? 1.4 : 1), 4.5, 0.6, 0.85, "spidey:claw_slash")) effect(p, "wither", 60, 0);
  safe(() => p.onScreenDisplay.setTitle(" ", { subtitle: "\xA76COUNTERED", fadeInDuration: 0, stayDuration: 20, fadeOutDuration: 6 }));
  say(e, "\xA7eWolverine:", pick(["Too slow.", "Nice try, kid.", "Read ya like a book."]));
}
function tickDeadpool(e) {
  const b = brain2(e);
  const t = system9.currentTick;
  const target = nearestPlayer2(e, 40);
  if (b.animUntil && t > b.animUntil) {
    safe(() => e.setProperty("spidey:anim", 0));
    b.animUntil = 0;
  }
  if (stunned(e)) return;
  if (t - b.lastHurt > 80 && t % 20 === 0) heal(e, 2);
  const max = b.phase === 1;
  if (b.phase === 0 && hpFrac(e) < 0.5) {
    b.phase = 1;
    anim(e, b, A_TAUNT, 30);
    effect(e, "speed", 99999, 1, false);
    say(e, "\xA7cDeadpool:", "Okay! Safety's off! ...There was a safety?");
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
      safe(() => p.onScreenDisplay.setTitle("", { subtitle: "\xA7cDeadpool stops holding back", fadeInDuration: 5, stayDuration: 40, fadeOutDuration: 10 }));
    }
  }
  if (b.snack) {
    if (t >= b.snack) {
      b.snack = 0;
      heal(e, (healthOf(e)?.effectiveMax ?? 100) * 0.25);
      particle(e.dimension, "spidey:glow", V.add(e.location, { x: 0, y: 1, z: 0 }));
      say(e, "\xA7cDeadpool:", "Mmm. Cube-shaped chimichanga. Ten out of ten.");
    }
    return;
  }
  if (!b.snacked && hpFrac(e) < 0.2) {
    b.snacked = true;
    b.snack = t + 50;
    anim(e, b, A_TAUNT, 50);
    say(e, "\xA7cDeadpool:", "Time out! Snack break. Nobody hit me. ...Please?");
    return;
  }
  if (b.dance) {
    if (t >= b.dance) b.dance = 0;
    return;
  }
  if (!target) return;
  quip(e, b, DEADPOOL_QUIPS, "\xA7cDeadpool:", target);
  const dist = V.dist(target.location, e.location);
  const cd = max ? 0.65 : 1;
  if (b.combo > 0) {
    pressOn(e, target, 0.12);
    if (t < b.comboAt) return;
    if (b.combo <= 2) {
      anim(e, b, A_SLASH2, 7);
      sound(e.dimension, "spidey.slash", e.location, 1.2, b.combo === 1 ? 1.2 : 1.35);
      strike(e, target, 3.5 * BUFF, 3.3, 0.3, 0.05, "spidey:katana_slash");
      b.combo++;
      b.comboAt = t + 6;
    } else {
      anim(e, b, A_SPIN, 12);
      sound(e.dimension, "spidey.whoosh", e.location, 1.3, 0.8);
      sound(e.dimension, "spidey.slash", e.location, 1.4, 0.9);
      for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 3.6 }), []) ?? []) {
        strike(e, p, 5 * BUFF, 3.6, 0.9, 0.4, "spidey:katana_slash");
      }
      b.combo = 0;
    }
    return;
  }
  if (dist < 3 && t > b.next.combo) {
    b.combo = 1;
    b.comboAt = t + 3;
    b.next.combo = t + Math.floor((45 + rand(0, 20)) * cd);
    return;
  }
  if (max && t > (b.next.chain ?? 0) && dist < 16) {
    b.next.chain = t + 220 + Math.floor(rand(0, 60));
    b.next.combo = t + 50;
    say(e, "\xA7cDeadpool:", pick(["Teleport combo! I've been saving this one.", "Bamf! Bamf! Bamf! ...Wrong guy. Still cool."]));
    for (let i = 0; i < 3; i++) {
      system9.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        const a = rand(0, Math.PI * 2);
        const to = V.add(target.location, { x: Math.cos(a) * 1.8, y: 0, z: Math.sin(a) * 1.8 });
        particle(e.dimension, "spidey:glitch", e.location);
        sound(e.dimension, "spidey.teleport", e.location, 1.2, 1.4 + i * 0.1);
        if (!safe(() => e.tryTeleport(to, { checkForBlocks: true, keepVelocity: false, facingLocation: target.location }))) return;
        particle(e.dimension, "spidey:glitch", to);
        anim(e, b, A_SLASH2, 6);
        sound(e.dimension, "spidey.slash", to, 1.3, 1.2);
        strike(e, target, 3 * BUFF, 3.4, 0.4, i === 2 ? 0.6 : 0.1, "spidey:katana_slash");
      }, 2 + i * 8);
    }
    return;
  }
  if (t < b.busy) return;
  if (deadpoolSpecials(e, b, target, dist, t, cd)) return;
  if (t > b.next.blink && dist < 24 && dist > 3) {
    b.next.blink = t + Math.floor((160 + rand(0, 80)) * cd);
    const back = V.norm({ x: target.getViewDirection().x, y: 0, z: target.getViewDirection().z });
    const behind = V.sub(target.location, V.mul(back, 2));
    particle(e.dimension, "spidey:glitch", e.location);
    sound(e.dimension, "spidey.teleport", e.location, 1.5, 1.3);
    if (safe(() => e.tryTeleport(behind, { checkForBlocks: true, keepVelocity: false }))) {
      particle(e.dimension, "spidey:glitch", behind);
      if (Math.random() < 0.5) say(e, "\xA7cDeadpool:", pick(["Peekaboo!", "Behind you! Classic.", "Knock knock."]));
      b.combo = 1;
      b.comboAt = t + 6;
    }
    return;
  }
  if (t > b.next.nade && dist > 5 && dist < 20) {
    b.next.nade = t + Math.floor((200 + rand(0, 80)) * cd);
    anim(e, b, A_THROW2, 12);
    say(e, "\xA7cDeadpool:", "Fire in the hole!");
    const n = max ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const aim = V.add(target.location, i ? { x: rand(-3, 3), y: 0, z: rand(-3, 3) } : V.zero());
      system9.runTimeout(() => valid(e) && grenade(e, aim), 6 + i * 4);
    }
    return;
  }
  if (t > b.next.dance && dist > 8 && Math.random() < 0.02) {
    b.next.dance = t + 600;
    b.dance = t + 40;
    anim(e, b, A_DANCE, 40);
    say(e, "\xA7cDeadpool:", pick(["Hit it!", "Gimme a beat!", "You may now applaud."]));
    return;
  }
  if (t > b.next.gun && dist > 4 && dist < 30) {
    b.next.gun = t + Math.floor((70 + rand(0, 40)) * cd);
    anim(e, b, A_GUNS, 30);
    const shots = max ? 8 : 6;
    for (let i = 0; i < shots; i++) {
      system9.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        const yaw = safe(() => e.getRotation().y, 0) ?? 0;
        const r = yaw * Math.PI / 180;
        const side2 = i % 2 ? 0.35 : -0.35;
        const from = V.add(e.location, { x: -Math.cos(r) * side2, y: 1.45, z: -Math.sin(r) * side2 });
        const aim = V.norm(V.sub(V.add(target.location, { x: rand(-0.4, 0.4), y: 1, z: rand(-0.4, 0.4) }), from));
        const bullet = safe(() => e.dimension.spawnEntity("spidey:bullet", V.add(from, V.mul(aim, 0.9))));
        const proj = bullet && safe(() => bullet.getComponent("minecraft:projectile"));
        if (proj) {
          proj.owner = e;
          proj.shoot(V.mul(aim, 2.6), { uncertainty: 2 });
        }
        particle(e.dimension, "spidey:muzzle", V.add(from, V.mul(aim, 0.7)));
        sound(e.dimension, "spidey.gunshot", from, 1.4, rand(0.9, 1.2));
      }, 4 + i * 3);
    }
  }
}
function fireBullet2(e, from, dir, speed = 2.4, spread = 1.5) {
  const bullet = safe(() => e.dimension.spawnEntity("spidey:bullet", V.add(from, V.mul(dir, 0.9))));
  const proj = bullet && safe(() => bullet.getComponent("minecraft:projectile"));
  if (proj) {
    proj.owner = e;
    proj.shoot(V.mul(dir, speed), { uncertainty: spread });
  }
  particle(e.dimension, "spidey:muzzle", V.add(from, V.mul(dir, 0.7)));
  sound(e.dimension, "spidey.gunshot", from, 1.3, rand(0.9, 1.2));
}
function deadpoolSpecials(e, b, target, dist, t, cd) {
  const dim = e.dimension;
  if (dist > 12 && dist < 40 && ready(b, "snipe", t)) {
    cool(b, "snipe", 340, cd);
    b.busy = t + 40;
    anim(e, b, A_GUNS, 38);
    say(e, "\xA7cDeadpool:", pick(["Sniper mode. Hold still, this is a one-take shot.", "Red dot means you're special!"]));
    let aim = V.add(target.location, { x: 0, y: 1, z: 0 });
    const muzzle = () => V.add(e.location, { x: 0, y: 1.5, z: 0 });
    for (let i = 0; i <= 30; i += 2) {
      system9.runTimeout(() => {
        if (!valid(e)) return;
        if (i < 22 && valid(target)) aim = V.add(target.location, { x: 0, y: 1, z: 0 });
        const from = muzzle();
        const dir = V.norm(V.sub(aim, from));
        line(dim, "spidey:sense_danger", from, V.add(from, V.mul(dir, Math.min(42, V.dist(from, aim) + 3))), 0.7, 64);
        if (i === 22) sound(dim, "spidey.sense", from, 1.4, 2);
        safe(() => e.teleport(e.location, { facingLocation: aim }));
      }, i);
    }
    system9.runTimeout(() => {
      if (!valid(e)) return;
      const from = muzzle();
      const dir = V.norm(V.sub(aim, from));
      const block = safe(() => dim.getBlockFromRay(from, dir, { maxDistance: 45, includePassableBlocks: false }));
      const reach = block ? V.dist(from, block.block.location) : 45;
      line(dim, "spidey:trail", from, V.add(from, V.mul(dir, reach)), 0.6, 80);
      particle(dim, "spidey:muzzle", V.add(from, V.mul(dir, 0.8)));
      sound(dim, "spidey.gunshot", from, 3, 0.55);
      sound(dim, "spidey.heavy_impact", from, 1.2, 1.6);
      for (const p of playersNear(dim, from, 46)) {
        const rel = V.sub(V.add(p.location, { x: 0, y: 1, z: 0 }), from);
        const along = V.dot(rel, dir);
        if (along < 0 || along > reach) continue;
        if (V.len(V.sub(rel, V.mul(dir, along))) > 1.1) continue;
        hurt(e, p, 7 * BUFF);
        setVelocity(p, { x: dir.x * 0.8, y: 0.3, z: dir.z * 0.8 });
        particle(dim, "spidey:impact_flash", V.add(p.location, { x: 0, y: 1, z: 0 }));
      }
    }, 32);
    return true;
  }
  if (dist > 4 && dist < 12 && ready(b, "dash", t)) {
    cool(b, "dash", 180, cd);
    b.busy = t + 22;
    const dir = flatTo(e.location, target.location);
    const total = dist + 3;
    anim(e, b, A_LUNGE2, 14);
    sound(dim, "spidey.snikt", e.location, 1.4, 1.8);
    dangerLine(dim, e.location, dir, Math.ceil(total));
    system9.runTimeout(() => {
      if (!valid(e)) return;
      if (Math.random() < 0.4) say(e, "\xA7cDeadpool:", pick(["Zoom zoom!", "Swish! Did it look cool? Tell me it looked cool."]));
      sound(dim, "spidey.whoosh", e.location, 1.5, 1.2);
      rush(e, dir, 6, total / 6, 1.8, (p) => {
        hurt(e, p, 6 * BUFF);
        effect(p, "wither", 40, 0);
        sound(dim, "spidey.slash", p.location, 1.4, 1.1);
      }, void 0, "spidey:katana_slash");
      system9.runTimeout(() => valid(e) && anim(e, b, A_SLASH2, 8), 6);
    }, 8);
    return true;
  }
  if (dist < 7 && ready(b, "smoke", t)) {
    cool(b, "smoke", 320, cd);
    b.busy = t + 40;
    say(e, "\xA7cDeadpool:", pick(["Ninja vanish!", "Smoke bomb! Very ninja. Much stealth."]));
    sound(dim, "spidey.web_bomb", e.location, 1.5, 0.5);
    for (let i = 0; i < 14; i++) {
      particle(dim, "spidey:smoke", V.add(e.location, { x: rand(-2.5, 2.5), y: rand(0.2, 2.2), z: rand(-2.5, 2.5) }));
    }
    for (const p of playersNear(dim, e.location, 6)) {
      effect(p, "blindness", 50, 0);
      effect(p, "slowness", 30, 0);
    }
    effect(e, "invisibility", 40, 0);
    system9.runTimeout(() => {
      if (!valid(e)) return;
      safe(() => e.removeEffect("invisibility"));
      if (!valid(target)) return;
      const back = V.norm({ x: target.getViewDirection().x, y: 0, z: target.getViewDirection().z });
      const behind = V.sub(target.location, V.mul(back, 2));
      if (safe(() => e.tryTeleport(behind, { checkForBlocks: true, keepVelocity: false, facingLocation: target.location }))) {
        particle(dim, "spidey:smoke", V.add(behind, { x: 0, y: 1, z: 0 }));
        sound(dim, "spidey.teleport", behind, 1.2, 1.5);
        say(e, "\xA7cDeadpool:", "Surprise!");
        b.combo = 1;
        b.comboAt = system9.currentTick + 4;
      }
    }, 30);
    return true;
  }
  if (dist < 10 && ready(b, "spinshot", t)) {
    cool(b, "spinshot", 260, cd);
    b.busy = t + 32;
    say(e, "\xA7cDeadpool:", pick(["Bullet ballet!", "Everybody get down! ...Or up. Up works."]));
    anim(e, b, A_SPIN, 28);
    for (let i = 0; i < 16; i++) {
      system9.runTimeout(() => {
        if (!valid(e)) return;
        const a = i * (Math.PI / 4) + i * 0.2;
        const dir = { x: Math.cos(a), y: 0, z: Math.sin(a) };
        fireBullet2(e, V.add(e.location, { x: 0, y: 1.4, z: 0 }), dir, 2.2, 1);
      }, 4 + Math.floor(i * 1.5));
    }
    return true;
  }
  if (dist > 4 && dist < 18 && ready(b, "sticky", t)) {
    cool(b, "sticky", 300, cd);
    b.busy = t + 16;
    anim(e, b, A_THROW2, 12);
    say(e, "\xA7cDeadpool:", pick(["Sticky bomb! It's like a hug, but it explodes.", "Catch!"]));
    const from = V.add(e.location, { x: 0, y: 1.8, z: 0 });
    for (let i = 1; i <= 10; i++) {
      system9.runTimeout(() => {
        if (!valid(target)) return;
        const k = i / 10;
        const to = V.add(target.location, { x: 0, y: 1.1, z: 0 });
        particle(dim, "spidey:grenade", V.add(V.lerp(from, to, k), { x: 0, y: Math.sin(k * Math.PI) * 2.5, z: 0 }));
      }, i);
    }
    let stuck = true;
    let pos = target.location;
    system9.runTimeout(() => {
      if (!valid(target)) return;
      if (dodging(target)) stuck = false;
      pos = target.location;
      safe(() => target.onScreenDisplay.setTitle(" ", { subtitle: stuck ? "\xA7cSTICKY BOMB! \xA77Dodge!" : "\xA7aDodged!", fadeInDuration: 0, stayDuration: 30, fadeOutDuration: 6 }));
    }, 10);
    for (let k = 12; k <= 50; k += 3) {
      system9.runTimeout(() => {
        if (valid(target) && stuck) {
          if (dodging(target)) {
            stuck = false;
            sound(dim, "spidey.whoosh", target.location, 1, 1.6);
            safe(() => target.onScreenDisplay.setTitle(" ", { subtitle: "\xA7aShook it off!", fadeInDuration: 0, stayDuration: 16, fadeOutDuration: 6 }));
          } else {
            pos = target.location;
          }
        }
        particle(dim, "spidey:grenade", V.add(pos, { x: 0, y: stuck ? 1.1 : 0.15, z: 0 }));
        sound(dim, "spidey.sense", pos, 0.6, 1 + (k - 12) / 30);
      }, k);
    }
    system9.runTimeout(() => {
      const at3 = V.add(pos, { x: 0, y: 0.5, z: 0 });
      particle(dim, "spidey:shockwave", pos);
      particle(dim, "spidey:impact_flash", at3);
      particle(dim, "spidey:smoke", at3);
      sound(dim, "spidey.heavy_impact", pos, 2, 0.6);
      for (const p of playersNear(dim, pos, 3.2)) {
        if (dodging(p)) continue;
        hurt(e, p, 5 * BUFF);
        const away = flatTo(pos, p.location);
        setVelocity(p, { x: away.x * 0.6, y: 0.8, z: away.z * 0.6 });
      }
    }, 52);
    return true;
  }
  return false;
}
function grenade(e, to) {
  const dim = e.dimension;
  const from = V.add(e.location, { x: 0, y: 1.8, z: 0 });
  const flight = 16;
  for (let i = 1; i <= flight; i++) {
    system9.runTimeout(() => {
      const k = i / flight;
      const pos = V.add(V.lerp(from, to, k), { x: 0, y: Math.sin(k * Math.PI) * 3.5 + (1 - k) * 0.2, z: 0 });
      particle(dim, "spidey:grenade", pos);
    }, i);
  }
  for (let i = 0; i < 4; i++) system9.runTimeout(() => particle(dim, "spidey:grenade", V.add(to, { x: 0, y: 0.15, z: 0 })), flight + i * 4);
  system9.runTimeout(() => {
    particle(dim, "spidey:shockwave", to);
    particle(dim, "spidey:smoke", V.add(to, { x: 0, y: 0.5, z: 0 }));
    sound(dim, "spidey.heavy_impact", to, 2, 0.6);
    safe(() => dim.createExplosion(V.add(to, { x: 0, y: 0.3, z: 0 }), 2.8, { breaksBlocks: false, causesFire: false, source: valid(e) ? e : void 0 }));
  }, flight + 16);
}
function tickVenom(e) {
  const b = brain2(e);
  const t = system9.currentTick;
  if (b.animUntil && t > b.animUntil && !stunned(e)) {
    safe(() => e.setProperty("spidey:anim", 0));
    b.animUntil = 0;
  }
  if (stunned(e)) {
    if (t % 6 === 0) particle(e.dimension, "spidey:goo", V.add(e.location, { x: 0, y: 2, z: 0 }));
    b.animUntil = t + 2;
    return;
  }
  const target = nearestPlayer2(e, 40);
  if (!target) return;
  quip(e, b, VENOM_QUIPS, "\xA78Venom:", target);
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
      safe(() => p.onScreenDisplay.setTitle(" ", { subtitle: "\xA78Venom \xA7lRAGES", fadeInDuration: 5, stayDuration: 40, fadeOutDuration: 10 }));
    }
    effect(e, "speed", 99999, 1, false);
    effect(e, "strength", 99999, 1, false);
  }
  const rage = b.phase === 1;
  if (rage && t % 8 === 0) particle(e.dimension, "spidey:goo_spiral", V.add(e.location, { x: 0, y: 0.2, z: 0 }));
  if (b.grab) {
    devourTick(e, b, t, rage);
    return;
  }
  if (b.leaping) {
    if (t - b.leaping > 6 && safe(() => e.isOnGround)) {
      b.leaping = 0;
      slam(e, b, 7 * VBUFF * (rage ? 1.3 : 1), 4);
    }
    return;
  }
  if (t < b.busy) return;
  if (venomSpecials(e, b, target, dist, t, rage)) return;
  if (t > b.next.pull && dist > 5 && dist < 18) {
    b.next.pull = t + Math.floor((120 + rand(0, 60)) * (rage ? 0.7 : 1));
    anim(e, b, 3, 16);
    sound(e.dimension, "spidey.symbiote", e.location, 2, 0.8);
    for (let i = 0; i < 6; i++) {
      system9.runTimeout(() => {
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
function venomSpecials(e, b, target, dist, t, rage) {
  const dim = e.dimension;
  const cd = rage ? 0.7 : 1;
  const dmg = VBUFF * (rage ? 1.3 : 1);
  if (dist < 2.8 && ready(b, "devour", t)) {
    cool(b, "devour", 320, cd);
    b.grab = t + 50;
    b.grabId = target.id;
    b.grabHits = 0;
    b.busy = t + 54;
    anim(e, b, 3, 50);
    sound(dim, "spidey.symbiote", e.location, 2, 0.6);
    sound(dim, "spidey.hiss", e.location, 1.6, 0.8);
    say(e, "\xA78Venom:", pick(["WE ARE SO... HUNGRY.", "Mmm. Brave little spider.", "WE WILL EAT YOUR WEBS FIRST."]));
    safe(() => target.onScreenDisplay.setTitle(" ", { subtitle: "\xA7fHit Venom to break free!", fadeInDuration: 0, stayDuration: 40, fadeOutDuration: 6 }));
    return true;
  }
  if (dist > 2.5 && dist < 14 && ready(b, "spikes", t)) {
    cool(b, "spikes", 150, cd);
    b.busy = t + 28;
    anim(e, b, 5, 12);
    sound(dim, "spidey.rumble", e.location, 1.5, 0.7);
    sound(dim, "spidey.symbiote", e.location, 1.5, 0.9);
    const dir = flatTo(e.location, target.location);
    const start = e.location;
    dangerLine(dim, start, dir, 14);
    const done = /* @__PURE__ */ new Set();
    for (let k = 1; k <= 11; k++) {
      system9.runTimeout(() => {
        const at3 = V.add(start, { x: dir.x * k * 1.3, y: 0, z: dir.z * k * 1.3 });
        particle(dim, "spidey:tendril", V.add(at3, { x: 0, y: 0.2, z: 0 }));
        particle(dim, "spidey:goo", V.add(at3, { x: 0, y: 0.9, z: 0 }));
        if (k % 3 === 0) particle(dim, "spidey:shockwave_dark", at3);
        if (k % 2 === 0) sound(dim, "spidey.tendril", at3, 0.9, rand(0.8, 1.1));
        for (const p of playersNear(dim, at3, 2.6)) {
          if (done.has(p.id)) continue;
          if (Math.hypot(p.location.x - at3.x, p.location.z - at3.z) > 1.6 || Math.abs(p.location.y - at3.y) > 2.5) continue;
          done.add(p.id);
          hurt(e, p, 5 * dmg);
          setVelocity(p, { x: dir.x * 0.3, y: 0.85, z: dir.z * 0.3 });
          particle(dim, "spidey:hit_spark_dark", V.add(p.location, { x: 0, y: 1, z: 0 }));
        }
      }, 4 + k * 2);
    }
    return true;
  }
  if (dist > 7 && dist < 22 && ready(b, "pounce", t)) {
    cool(b, "pounce", 180, cd);
    b.busy = t + 32;
    anim(e, b, 3, 10);
    sound(dim, "spidey.thwip", e.location, 1.4, 0.6);
    for (let i = 0; i < 5; i++) {
      system9.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        line(dim, "spidey:web_dot_dark", V.add(e.location, { x: 0, y: 2.2, z: 0 }), V.add(target.location, { x: 0, y: 1, z: 0 }), 0.45, 60);
      }, i * 2);
    }
    system9.runTimeout(() => {
      if (!valid(e) || !valid(target)) return;
      const dir = flatTo(e.location, target.location);
      const d = Math.hypot(target.location.x - e.location.x, target.location.z - e.location.z);
      anim(e, b, A_LUNGE2, 8);
      sound(dim, "spidey.zip", e.location, 1.4, 0.7);
      rush(e, dir, 5, Math.max(0, (d - 1.8) / 5), 0, () => void 0, void 0, "spidey:hit_spark_dark");
      for (let i = 0; i < 2; i++) {
        system9.runTimeout(() => {
          if (!valid(e) || !valid(target)) return;
          anim(e, b, A_SLASH2, 6);
          sound(dim, "spidey.slash", e.location, 1.4, 0.7 + i * 0.1);
          strike(e, target, 4 * dmg, 3.6, 0.4, i ? 0.6 : 0.15, "spidey:claw_slash");
        }, 7 + i * 6);
      }
    }, 9);
    return true;
  }
  if (dist < 8 && ready(b, "shriek", t)) {
    cool(b, "shriek", 300, cd);
    b.busy = t + 30;
    anim(e, b, 2, 30);
    sound(dim, "spidey.roar", e.location, 3, 0.55);
    sound(dim, "spidey.hiss", e.location, 2, 0.7);
    for (let i = 0; i < 3; i++) system9.runTimeout(() => valid(e) && particle(dim, "spidey:shockwave_dark", e.location), i * 4);
    for (const p of playersNear(dim, e.location, 8)) {
      hurt(e, p, 3 * dmg);
      const away = flatTo(e.location, p.location);
      setVelocity(p, { x: away.x * 1.3, y: 0.5, z: away.z * 1.3 });
      effect(p, "nausea", 80, 0);
      effect(p, "slowness", 40, 1);
    }
    return true;
  }
  return false;
}
function devourTick(e, b, t, rage) {
  const dim = e.dimension;
  const p = safe(() => world3.getEntity(b.grabId));
  const f = safe(() => flatTo(e.location, V.add(e.location, e.getViewDirection())), { x: 0, y: 0, z: 1 }) ?? { x: 0, y: 0, z: 1 };
  if (!p || !valid(p) || V.dist(p.location, e.location) > 7 || t >= b.grab) {
    b.grab = 0;
    anim(e, b, A_THROW2, 10);
    if (p && valid(p) && V.dist(p.location, e.location) <= 7) {
      hurt(e, p, 4 * VBUFF);
      setVelocity(p, { x: f.x * 1.4, y: 0.6, z: f.z * 1.4 });
      sound(dim, "spidey.whoosh", p.location, 1.2, 0.7);
    }
    return;
  }
  if (t % 2 === 0) {
    const at3 = V.add(e.location, { x: f.x * 1.7, y: 1.2, z: f.z * 1.7 });
    const look = V.add(e.location, { x: 0, y: 2.4, z: 0 });
    if (!safe(() => p.tryTeleport(at3, { facingLocation: look, checkForBlocks: true }), false)) {
      safe(() => p.tryTeleport(V.add(e.location, { x: 0, y: 0.2, z: 0 }), { facingLocation: look, checkForBlocks: true }));
    }
  }
  if ((b.grab - t) % 12 === 0) {
    hurt(e, p, 3 * VBUFF * (rage ? 1.3 : 1));
    heal(e, 8);
    particle(dim, "spidey:goo", V.add(p.location, { x: 0, y: 1.2, z: 0 }));
    particle(dim, "spidey:hit_spark_dark", V.add(p.location, { x: 0, y: 1.2, z: 0 }));
    sound(dim, "spidey.hiss", e.location, 1.4, rand(0.8, 1));
  }
}
function tickCore(e) {
  const b = brain2(e);
  const t = system9.currentTick;
  const shield = safe(() => e.getProperty("spidey:shield"));
  if (t % 8 === 0) particle(e.dimension, "spidey:rift_spark", V.add(e.location, { x: 0, y: 1.5, z: 0 }));
  if (t % 80 === 0) sound(e.dimension, "spidey.core_hum", e.location, 1.5, shield ? 1 : 0.7);
  if (t % 20 === 0) {
    const home = safe(() => e.getDynamicProperty("spidey:home"));
    if (!home) safe(() => e.setDynamicProperty("spidey:home", e.location));
    else if (V.dist(home, e.location) > 0.5) safe(() => e.teleport(home));
  }
  if (shield) return;
  if (t > b.next.pulse) {
    b.next.pulse = t + 50;
    particle(e.dimension, "spidey:shockwave", V.add(e.location, { x: 0, y: 1, z: 0 }));
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 5 }), []) ?? []) {
      safe(() => p.applyDamage(3, { cause: EntityDamageCause3.magic }));
      const away = V.norm(V.sub(p.location, e.location));
      setVelocity(p, { x: away.x * 1.1, y: 0.4, z: away.z * 1.1 });
    }
  }
}
function tickSymbiote(e) {
  const t = system9.currentTick;
  if (t % 20 === 0) particle(e.dimension, "spidey:goo", V.add(e.location, { x: 0, y: 0.4, z: 0 }));
  if (t % 10 !== 0) return;
  const here = safe(() => e.dimension.getBlock(e.location));
  const wet = safe(() => e.isInWater, false) || !!here?.isLiquid || here?.typeId === "minecraft:bubble_column";
  if (!wet) return;
  const dryAt = dryGroundNear(e.dimension, e.location);
  if (dryAt) {
    particle(e.dimension, "spidey:goo", e.location);
    safe(() => e.teleport(dryAt));
    particle(e.dimension, "spidey:goo", dryAt);
  } else {
    safe(() => e.applyImpulse({ x: 0, y: 0.4, z: 0 }));
  }
}
function dryGroundNear(dim, at3) {
  for (let r = 1; r <= 8; r++) {
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2;
      const x = Math.floor(at3.x + Math.cos(a) * r), z = Math.floor(at3.z + Math.sin(a) * r);
      const top = safe(() => dim.getTopmostBlock({ x, z }, Math.floor(at3.y) + 6));
      if (!top || top.isLiquid || top.typeId === "minecraft:magma" || Math.abs(top.location.y - at3.y) > 8) continue;
      const above = safe(() => dim.getBlock({ x, y: top.location.y + 1, z }));
      if (above && (above.isLiquid || !above.isAir)) continue;
      return { x: x + 0.5, y: top.location.y + 1, z: z + 0.5 };
    }
  }
  return void 0;
}
var TICKERS = {
  "spidey:wolverine": tickWolverine,
  "spidey:deadpool": tickDeadpool,
  "spidey:venom": tickVenom,
  "spidey:incursion_core": tickCore,
  "spidey:thug": tickHench,
  "spidey:symbiote": tickSymbiote
};
var DIMS = ["overworld", "nether", "the_end", CITY_DIM, BATTLE_DIM];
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
function onBossHurt(e, attacker, amount = 0) {
  const b = brain2(e);
  b.lastHurt = system9.currentTick;
  const fromPlayer = attacker?.typeId === "minecraft:player";
  if (e.typeId === "spidey:wolverine" && fromPlayer && amount > 0 && b.guardUntil > system9.currentTick) {
    heal(e, amount);
    wolverineCounter(e, b, attacker);
    return;
  }
  if (e.typeId === "spidey:venom" && fromPlayer && b.grab && attacker.id === b.grabId) {
    b.grabHits++;
    particle(e.dimension, "spidey:hit_spark", V.add(e.location, { x: 0, y: 2, z: 0 }));
    if (b.grabHits >= 3) {
      b.grab = 0;
      if (bdebug.on) console.warn("[spidey] boss move broke-free");
      safe(() => e.setDynamicProperty("spidey:stun", system9.currentTick + 40));
      anim(e, b, 4, 40);
      sound(e.dimension, "spidey.roar", e.location, 1.6, 1.4);
      const away = flatTo(e.location, attacker.location);
      setVelocity(attacker, { x: away.x * 0.8, y: 0.4, z: away.z * 0.8 });
      safe(() => attacker.onScreenDisplay.setTitle(" ", { subtitle: "\xA7aBroke free!", fadeInDuration: 0, stayDuration: 20, fadeOutDuration: 6 }));
    }
  }
  if (e.typeId === "spidey:wolverine" && fromPlayer && amount > 0 && !b.combo && !b.lunging && !b.leaping && !stunned(e)) {
    const facing = V.dot(V.norm(V.sub(attacker.location, e.location)), e.getViewDirection()) > 0.3;
    if (facing && Math.random() < (b.phase ? 0.12 : 0.25)) {
      heal(e, amount * 0.7);
      anim(e, b, A_GUARD2, 8);
      sound(e.dimension, "spidey.snikt", e.location, 1.4, 1.6);
      particle(e.dimension, "spidey:hit_spark", V.add(e.location, { x: 0, y: 1.4, z: 0 }));
      if (Math.random() < 0.3) say(e, "\xA7eWolverine:", "Nice try.");
      b.next.combo = system9.currentTick + 4;
    }
  }
  if (e.typeId === "spidey:deadpool") {
    if (b.snack) {
      b.snack = 0;
      say(e, "\xA7cDeadpool:", "RUDE! That was my snack!");
    }
    if (b.dance && amount > 0) {
      const hp = healthOf(e);
      if (hp && hp.currentValue > amount * 0.5) safe(() => hp.setCurrentValue(hp.currentValue - amount * 0.5));
    }
  }
  if (e.typeId === "spidey:deadpool" && attacker?.typeId === "minecraft:player" && Math.random() < 0.08) {
    b.quipAt = 0;
  }
  if (e.typeId === "spidey:venom" && stunned(e)) {
    const hp = healthOf(e);
    if (hp && hp.currentValue > 3) safe(() => hp.setCurrentValue(hp.currentValue - 3));
  }
}
function onBossDeath(type, at3, dim) {
  if (type === "spidey:venom") {
    particle(dim, "spidey:goo", at3);
    sound(dim, "spidey.symbiote", at3, 2, 0.6);
    for (const p of safe(() => dim.getPlayers({ location: at3, maxDistance: 64 }), []) ?? []) {
      tell(p, "\xA7fThe symbiote shrieks and dissolves into the ground. \xA77(For now.)");
      const d = data(p);
      d.stats.bosses++;
    }
  }
  if (type === "spidey:wolverine" || type === "spidey:deadpool") {
    particle(dim, "spidey:glitch", at3);
    for (const p of safe(() => dim.getPlayers({ location: at3, maxDistance: 80 }), []) ?? []) data(p).stats.bosses++;
  }
}

// src/battleworld.ts
import { EntityComponentTypes, EquipmentSlot as EquipmentSlot2, system as system14, world as world6 } from "@minecraft/server";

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
  const solid2 = (x, z) => platformDepth(x, z) > 0;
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
    if (!solid2(x, z) || !solid2(x + 3, z + 3)) continue;
    car(sink, rng, x, z, onX);
  }
  for (let k = 0; k < 40; k++) {
    const x = rng.int(4, SIZE - 5), z = rng.int(4, SIZE - 5);
    if (!solid2(x, z) || Math.hypot(x - info.arrival.x, z - info.arrival.z) < 8) continue;
    rubblePile(sink, rng, x, z, rng.int(2, 4));
  }
  for (let k = 0; k < 9; k++) {
    const x = rng.pick(ROADS) + rng.int(1, 6), z = rng.int(10, SIZE - 10);
    const [cx, cz] = rng.chance(0.5) ? [x, z] : [z, x];
    if (!solid2(cx, cz) || Math.hypot(cx - info.arrival.x, cz - info.arrival.z) < 14) continue;
    if (Math.hypot(cx - info.arena.x, cz - info.arena.z) < info.arenaRadius + 6) continue;
    crater(sink, cx, cz, rng.int(3, 5));
  }
  for (let x = 0; x < SIZE; x++) {
    for (let z = 0; z < SIZE; z++) {
      if (!(isRoad(x) || isRoad(z)) || !solid2(x, z)) continue;
      if (vnoise(x, z, 7, 41) > 0.68 && hash(x, z, 42) > 0.35) sink.set(x, 0, z, B.ash);
    }
  }
  yield 0.8;
  const cracks = [[[20, 40], [60, 52], [70, 30]], [[150, 20], [125, 60], [140, 100]], [[60, 150], [80, 125], [50, 110]]];
  for (const pts of cracks) voidCrack(sink, rng, pts);
  yield 0.86;
  for (let k = 0; k < 20; k++) {
    const ang2 = rng.next() * Math.PI * 2;
    const r = 30 + rng.next() * 42;
    const cx = Math.round(80 + Math.cos(ang2) * r), cz = Math.round(80 + Math.sin(ang2) * r);
    const cy = k < 8 ? rng.int(55, 80) : rng.int(86, 106);
    floatingRock(sink, rng, cx, cy, cz, rng.int(2, 6));
  }
  for (let k = 0; k < 7; k++) {
    const ang2 = k / 7 * Math.PI * 2 + rng.next() * 0.5;
    const r = 44 + rng.next() * 30;
    const cx = Math.round(80 + Math.cos(ang2) * r), cz = Math.round(80 + Math.sin(ang2) * r);
    invertedTower(sink, rng, cx, rng.int(122, 140), cz);
  }
  for (let k = 0; k < 16; k++) {
    const near2 = k < 9;
    const ang2 = rng.next() * Math.PI * 2;
    const r = near2 ? 6 + rng.next() * 18 : 20 + rng.next() * 50;
    const bx = near2 ? info.arena.x : 80, bz = near2 ? info.arena.z : 80;
    const x = Math.round(bx + Math.cos(ang2) * r), z = Math.round(bz + Math.sin(ang2) * r);
    if (x < 2 || z < 2 || x > SIZE - 6 || z > SIZE - 6) continue;
    floatingCar(sink, rng, x, rng.int(near2 ? 16 : 24, near2 ? 34 : 60), z);
  }
  for (let k = 0; k < 24; k++) {
    const ang2 = rng.next() * Math.PI * 2, r = 4 + rng.next() * 16;
    const x = Math.round(info.arena.x + Math.cos(ang2) * r), z = Math.round(info.arena.z + Math.sin(ang2) * r);
    const y = rng.int(12, 40);
    sink.fill(x, y, z, x + rng.int(0, 1), y + rng.int(0, 1), z + rng.int(0, 1), rng.pick([B.rubble, B.concrete, B.brick, B.asphalt, B.crying]));
  }
  for (let k = 0; k < 14; k++) {
    const road = rng.pick(ROADS) + rng.pick([0, ROAD_W - 1]);
    const along = rng.int(6, SIZE - 7);
    const [x, z] = rng.chance(0.5) ? [road, along] : [along, road];
    if (!solid2(x, z) || Math.hypot(x - info.arrival.x, z - info.arrival.z) < 12) continue;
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
      if (!solid2(x, z)) continue;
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
  const cut2 = (x, z) => {
    const slope = (x - x0) / Math.max(1, x1 - x0) * 0.35 + (z - z0) / Math.max(1, z1 - z0) * 0.2;
    return Math.floor(height * (1 - slope * (hash(x0, z0, 5) > 0.4 ? 1 : 0)) - vnoise(x, z, 3, seed) * 6);
  };
  for (let y = 1; y <= height; y += 4) sink.fill(x0, y, z0, x1, y, z1, trim);
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      if (!edge) continue;
      const top = cut2(x, z);
      if (top < height) sink.fill(x, Math.max(1, top + 1), z, x, height + 1, z, B.air);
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
      const top = cut2(x, z);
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
  const W = B.stoneBrick, TRIM = B.chiseled, DARK = B.pillar;
  const nx0 = x0 + 6, nx1 = x0 + 27, nz0 = z0 + 9, nz1 = z0 + 23;
  const cz = Math.floor((nz0 + nz1) / 2);
  const H = 14;
  sink.fill(x0 + 3, 0, z0 + 4, x1 - 1, 0, z1 - 4, B.sidewalk);
  sink.fill(nx1 + 1, 1, cz - 3, nx1 + 2, 1, cz + 3, B.stoneBrick);
  sink.fill(nx1 + 3, 0, cz - 3, nx1 + 3, 0, cz + 3, B.curb);
  sink.fill(nx0, 1, nz0, nx1, H, nz1, W);
  sink.fill(nx0 + 1, 1, nz0 + 1, nx1 - 1, H, nz1 - 1, B.air);
  sink.fill(nx0 + 1, 0, nz0 + 1, nx1 - 1, 0, nz1 - 1, B.deckSlab);
  sink.fill(nx0, 1, nz0, nx1, 1, nz0, DARK);
  sink.fill(nx0, 1, nz1, nx1, 1, nz1, DARK);
  sink.fill(nx0 - 1, H, nz0 - 1, nx1 + 1, H, nz0 - 1, TRIM);
  sink.fill(nx0 - 1, H, nz1 + 1, nx1 + 1, H, nz1 + 1, TRIM);
  for (let x = nx0 + 2; x <= nx1 - 2; x += 4) {
    for (const [wz, out] of [[nz0, -1], [nz1, 1]]) {
      sink.fill(x, 1, wz + out, x, H - 2, wz + out, DARK);
      sink.fill(x, 1, wz + out * 3, x, H - 5, wz + out * 3, W);
      sink.set(x, H - 4, wz + out * 3, TRIM);
      sink.set(x, H - 3, wz + out * 3, B.lantern);
      sink.set(x, H - 5, wz + out * 2, W);
      sink.set(x, H - 4, wz + out * 2, W);
      sink.set(x, H - 3, wz + out, W);
    }
    const wx = x + 2;
    if (wx < nx1 - 1) {
      const glass = wx / 4 % 3 < 1 ? B.redGlass : wx / 4 % 3 < 2 ? B.blueGlass : B.yellowGlass;
      for (const wz of [nz0, nz1]) {
        sink.fill(wx - 1, 3, wz, wx, 9, wz, glass);
        sink.set(wx - 1, 9, wz, W);
        sink.set(wx, 10, wz, glass);
        sink.set(wx - 1, 2, wz, TRIM);
        sink.set(wx, 2, wz, TRIM);
      }
    }
  }
  for (let k = 0; k <= 8; k++) {
    sink.fill(nx0, H + 1 + k, nz0 - 1 + k, nx1, H + 1 + k, nz0 - 1 + k, B.roof);
    sink.fill(nx0, H + 1 + k, nz1 + 1 - k, nx1, H + 1 + k, nz1 + 1 - k, B.roof);
    sink.fill(nx1, H + 1 + k, nz0 + k, nx1, H + 1 + k, nz1 - k, W);
  }
  sink.fill(nx0, H + 9, cz - 1, nx1, H + 9, cz + 1, B.roof);
  sink.fill(nx1, 1, cz - 1, nx1, 5, cz + 1, B.air);
  sink.set(nx1, 6, cz, B.air);
  sink.fill(nx1 + 1, 1, cz - 2, nx1 + 1, 7, cz - 2, TRIM);
  sink.fill(nx1 + 1, 1, cz + 2, nx1 + 1, 7, cz + 2, TRIM);
  sink.set(nx1 + 1, 7, cz - 1, TRIM);
  sink.set(nx1 + 1, 7, cz + 1, TRIM);
  sink.set(nx1 + 1, 8, cz, TRIM);
  const ry = 12;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dz = -3; dz <= 3; dz++) {
      const r = Math.hypot(dy, dz);
      if (r > 3.4) continue;
      const ring = r > 2.5;
      const spoke = dy === 0 || dz === 0 || Math.abs(dy) === Math.abs(dz);
      sink.set(nx1, ry + dy, cz + dz, ring ? TRIM : r < 0.5 ? B.yellowGlass : spoke ? B.redGlass : B.blueGlass);
    }
  }
  for (const pz of [nz0, nz1]) {
    sink.fill(nx1 + 1, 1, pz, nx1 + 1, H + 4, pz, DARK);
    sink.set(nx1 + 1, H + 5, pz, TRIM);
    sink.set(nx1 + 1, H + 6, pz, B.bars);
  }
  for (let x = nx0 + 3; x <= nx1 - 3; x += 4) {
    for (const z of [nz0 + 3, nz1 - 3]) {
      sink.fill(x, 1, z, x, H - 1, z, DARK);
      sink.set(x, H - 2, z + (z < cz ? -1 : 1), W);
      sink.set(x, H - 1, z + (z < cz ? -1 : 1), W);
    }
  }
  for (let x = nx0 + 9; x <= nx1 - 3; x += 2) {
    sink.fill(x, 1, nz0 + 5, x, 1, cz - 1, B.deadLog);
    sink.fill(x, 1, cz + 1, x, 1, nz1 - 5, B.deadLog);
  }
  sink.fill(nx0 + 4, 0, cz, nx1 - 1, 0, cz, B.red);
  sink.fill(nx0 + 1, 1, nz0 + 1, nx0 + 6, 1, nz1 - 1, B.chiseled);
  const e = info.echoes[0].pos;
  sink.fill(Math.floor(e.x) - 1, 1, Math.floor(e.z) - 1, Math.floor(e.x) + 1, 1, Math.floor(e.z) + 1, B.chiseled);
  sink.set(Math.floor(e.x) - 1, 2, Math.floor(e.z) - 1, B.lantern);
  sink.set(Math.floor(e.x) + 1, 2, Math.floor(e.z) + 1, B.lantern);
  for (const [lx, lz] of [[nx0 + 2, nz0 + 2], [nx0 + 2, nz1 - 2]]) sink.set(lx, 2, lz, B.lantern);
  for (let x = nx0 + 5; x <= nx1 - 3; x += 6) sink.set(x, H - 1, cz, B.lantern);
  const bx = info.bell.x, bz = info.bell.z;
  sink.fill(bx - 3, 1, bz - 3, bx + 3, 34, bz + 3, W);
  sink.fill(bx - 2, 1, bz - 2, bx + 2, 34, bz + 2, B.air);
  for (const [cx, czz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) sink.fill(bx + cx, 1, bz + czz, bx + cx, 34, bz + czz, DARK);
  for (let y = 6; y < 26; y += 7) {
    sink.fill(bx - 3, y, bz - 3, bx + 3, y, bz + 3, TRIM);
    sink.fill(bx - 2, y, bz - 2, bx + 2, y, bz + 2, B.air);
  }
  for (let y = 9; y < 25; y += 7) {
    sink.fill(bx, y, bz - 3, bx, y + 2, bz - 3, B.blueGlass);
    sink.fill(bx, y, bz + 3, bx, y + 2, bz + 3, B.blueGlass);
  }
  sink.fill(bx - 2, 27, bz - 3, bx + 2, 30, bz - 3, B.air);
  sink.fill(bx - 2, 27, bz + 3, bx + 2, 30, bz + 3, B.air);
  sink.fill(bx - 3, 27, bz - 2, bx - 3, 30, bz + 2, B.air);
  sink.fill(bx + 3, 27, bz - 2, bx + 3, 30, bz + 2, B.air);
  for (const d of [-2, 2]) {
    sink.set(bx + d, 30, bz - 3, W);
    sink.set(bx + d, 30, bz + 3, W);
    sink.set(bx - 3, 30, bz + d, W);
    sink.set(bx + 3, 30, bz + d, W);
  }
  sink.fill(bx - 3, 26, bz - 3, bx + 3, 26, bz + 3, W);
  sink.set(bx, info.bell.y - 1, bz, W);
  sink.set(bx, info.bell.y, bz, B.bell);
  sink.fill(bx - 4, 34, bz - 4, bx + 4, 34, bz + 4, TRIM);
  for (let k = 0; k < 12; k++) {
    const r = 3 - Math.floor(k / 3);
    if (r < 0) break;
    sink.fill(bx - r, 35 + k, bz - r, bx + r, 35 + k, bz + r, B.roof);
  }
  sink.fill(bx, 47, bz, bx, 49, bz, B.bars);
  sink.set(bx, 50, bz, B.lantern);
  for (const [cx, czz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
    sink.fill(bx + cx, 35, bz + czz, bx + cx, 37, bz + czz, DARK);
    sink.set(bx + cx, 38, bz + czz, B.bars);
  }
  for (let y = 4; y < 26; y += 4) sink.fill(bx - 2, y, bz - 2 + y / 4 % 2 * 3, bx + 2, y, bz - 1 + y / 4 % 2 * 3, W);
  for (let x = x0 + 4; x <= x1 - 2; x++) sink.set(x, 1, z1 - 3, B.bars);
  for (let x = nx0 + 1; x <= nx1 - 1; x += 3) {
    for (const gz of [nz1 + 5, nz1 + 7]) {
      if (gz >= z1 - 3) continue;
      sink.set(x, 1, gz, hash(x, gz, 41) > 0.5 ? B.cracked : B.mossy);
      if (hash(x, gz, 42) > 0.4) sink.set(x, 2, gz, B.stoneBrick);
    }
  }
  sink.fill(x0 + 4, 1, z1 - 6, x0 + 4, 5, z1 - 6, B.deadLog);
  sink.set(x0 + 3, 5, z1 - 6, B.deadLog);
  sink.set(x0 + 5, 4, z1 - 6, B.deadLog);
  blast(sink, nx0 + 15, H + 4, nz0 + 2, 4);
  blast(sink, nx1 - 4, 9, nz0, 3);
  sink.fill(nx0 + 13, 1, nz0 + 2, nx0 + 17, 1, nz0 + 4, B.rubble);
  sink.set(nx0 + 14, 2, nz0 + 3, B.cracked);
  sink.set(nx0 + 16, 2, nz0 + 3, B.rubble);
  smokeFire(sink, nx0 + 18, 1, nz0 - 4);
  sink.set(nx0 + 8, 1, nz0 + 2, B.mossy);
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
function invertedTower(sink, rng, cx, cy, cz) {
  const r = rng.int(5, 8);
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const edge = r - Math.hypot(dx, dz) + hash(cx + dx, cz + dz, 3) * 1.5;
      if (edge <= 0) continue;
      const top = Math.min(4, Math.floor(edge * 0.8) + 1);
      sink.fill(cx + dx, cy + 1, cz + dz, cx + dx, cy + top, cz + dz, hash(dx, dz, 11) > 0.82 ? B.crying : B.deepslate);
      sink.set(cx + dx, cy, cz + dz, Math.abs(dx) < 2 || Math.abs(dz) < 2 ? B.asphalt : B.sidewalk);
    }
  }
  const w = rng.int(2, 3);
  const h = rng.int(10, 22);
  const wall = rng.pick([B.concrete, B.brick, B.stoneBrick, B.andesite, B.white]);
  const glass = rng.pick([B.darkGlass, B.glass, B.blackGlass]);
  sink.fill(cx - w, cy - h, cz - w, cx + w, cy - 1, cz + w, wall);
  for (let y = cy - h + 1; y <= cy - 2; y++) {
    if ((cy - y) % 3 === 0) continue;
    const lit = hash(cx, y, 12) > 0.75 ? B.litWindow : glass;
    sink.fill(cx - w, y, cz - w + 1, cx - w, y, cz + w - 1, lit);
    sink.fill(cx + w, y, cz - w + 1, cx + w, y, cz + w - 1, glass);
    sink.fill(cx - w + 1, y, cz - w, cx + w - 1, y, cz - w, glass);
    sink.fill(cx - w + 1, y, cz + w, cx + w - 1, y, cz + w, hash(cz, y, 13) > 0.7 ? B.litWindow : glass);
  }
  for (let dx = -w; dx <= w; dx++) {
    for (let dz = -w; dz <= w; dz++) {
      const bite = Math.floor(hash(cx + dx, cz + dz, 14) * 4);
      if (bite > 0) sink.fill(cx + dx, cy - h, cz + dz, cx + dx, cy - h + bite - 1, cz + dz, B.air);
    }
  }
  for (let k = 0; k < 6; k++) {
    const a = rng.next() * Math.PI * 2;
    const x = Math.round(cx + Math.cos(a) * (r - 1)), z = Math.round(cz + Math.sin(a) * (r - 1));
    sink.set(x, cy, z, k % 2 ? B.amethyst : B.rift);
    sink.set(x, cy - 1, z, B.rift);
  }
}

// src/battlegen.ts
var CX = 80;
var CZ = 80;
var WALL = 22;
var ARENA = 13;
function battleInfo() {
  return {
    arrival: { x: 14.5, y: 1, z: 80.5 },
    arrivalYaw: -90,
    exitRift: { x: 10.5, y: 1, z: 85.5 },
    patrol: { x: 36.5, y: 1, z: 80.5 },
    gamma: { x: 80.5, y: 1, z: 28.5 },
    time: { x: 132.5, y: 1, z: 80.5 },
    night: { x: 80.5, y: 1, z: 132.5 },
    loom: { x: 80.5, y: 1, z: 148.5 },
    gate: { x: CX - WALL + 0.5, y: 1, z: 80.5 },
    source: { x: 92.5, y: -10, z: 80.5 },
    throne: { x: 97.5, y: 3, z: 80.5 },
    court: { x: 82.5, y: 1, z: 80.5 },
    sun: { x: 80, y: 96, z: 80 },
    statue: { x: 110, y: 1, z: 80 },
    arenaRadius: ARENA,
    courtRadius: 16
  };
}
var P = {
  air: "minecraft:air",
  light: "minecraft:light_block_15",
  stone: "minecraft:stone",
  deep: "minecraft:deepslate",
  cobble: "minecraft:cobbled_deepslate",
  black: "minecraft:blackstone",
  basalt: "minecraft:smooth_basalt",
  tuff: "minecraft:tuff",
  // seams between the pieces
  crying: "minecraft:crying_obsidian",
  obsidian: "minecraft:obsidian",
  seam: "minecraft:magenta_stained_glass",
  amethyst: "minecraft:amethyst_block",
  // Manhattan
  asphalt: "minecraft:gray_concrete",
  walk: "minecraft:smooth_stone",
  lane: "minecraft:yellow_concrete",
  // jungle
  grass: "minecraft:grass_block",
  moss: "minecraft:moss_block",
  podzol: "minecraft:podzol",
  dirt: "minecraft:dirt",
  mud: "minecraft:mud",
  log: "minecraft:jungle_log",
  leaf: "minecraft:jungle_leaves",
  leaf2: "minecraft:azalea_leaves",
  bone: "minecraft:bone_block",
  lime: "minecraft:lime_stained_glass",
  frog: "minecraft:verdant_froglight",
  mossy: "minecraft:mossy_stone_bricks",
  slime: "minecraft:lime_concrete",
  // desert
  sand: "minecraft:sand",
  sandstone: "minecraft:sandstone",
  smooth: "minecraft:smooth_sandstone",
  cut: "minecraft:cut_sandstone",
  chis: "minecraft:chiseled_sandstone",
  gold: "minecraft:gold_block",
  lapis: "minecraft:lapis_block",
  ochre: "minecraft:ochre_froglight",
  terra: "minecraft:orange_terracotta",
  red: "minecraft:red_sandstone",
  // the night domain
  ink: "minecraft:black_concrete",
  inkp: "minecraft:black_concrete_powder",
  sculk: "minecraft:sculk",
  violet: "minecraft:purple_stained_glass",
  pearl: "minecraft:pearlescent_froglight",
  blackGlass: "minecraft:black_stained_glass",
  coal: "minecraft:coal_block",
  // the citadel
  brick: "minecraft:polished_blackstone_bricks",
  pol: "minecraft:polished_blackstone",
  tile: "minecraft:deepslate_tiles",
  dbrick: "minecraft:deepslate_bricks",
  green: "minecraft:green_concrete",
  dgreen: "minecraft:dark_prismarine",
  emerald: "minecraft:emerald_block",
  iron: "minecraft:iron_block",
  gglass: "minecraft:green_stained_glass",
  sea: "minecraft:sea_lantern",
  gildedb: "minecraft:gilded_blackstone",
  quartz: "minecraft:quartz_block",
  lantern: "minecraft:soul_lantern",
  gray: "minecraft:light_gray_concrete",
  // the dead lands
  soul: "minecraft:soul_sand",
  soils: "minecraft:soul_soil",
  crimson: "minecraft:crimson_nylium",
  soulfire: "minecraft:soul_campfire",
  dead: "minecraft:stripped_dark_oak_log",
  grave: "minecraft:cobblestone_wall",
  shroom: "minecraft:shroomlight",
  white: "minecraft:white_concrete"
};
var BATTLE_BLOCKS = P;
var rad = (x, z) => Math.hypot(x - CX, z - CZ);
var ang = (x, z) => Math.atan2(z - CZ, x - CX) * 180 / Math.PI;
function domainAt(x, z) {
  const r = rad(x, z);
  if (r < 34) return "doom";
  const a = ang(x, z) + (vnoise(x, z, 11, 51) - 0.5) * 16;
  if (r > 57 && a > 22 && a < 68) return "dead";
  if (a > -45 && a <= 45) return "time";
  if (a > 45 && a <= 135) return "night";
  if (a > -135 && a <= -45) return "gamma";
  return "city";
}
function battleDepth(x, z) {
  const r = rad(x, z);
  const edge = 73 + (vnoise(x, z, 13, 21) - 0.5) * 9 + (vnoise(x, z, 4, 22) - 0.5) * 4 - r;
  if (edge <= 0) return 0;
  return Math.min(34, 4 + Math.floor(edge * 0.62 + vnoise(x, z, 6, 23) * 7));
}
var flatSpots = [[80, 28, 15], [132, 80, 15], [80, 132, 15], [80, 148, 5], [14, 80, 10], [36, 80, 9]];
function battleHeight(x, z) {
  const r = rad(x, z);
  if (r < 39) return 0;
  let near2 = 99;
  for (const [fx, fz, fr] of flatSpots) near2 = Math.min(near2, Math.hypot(x - fx, z - fz) - fr);
  if (Math.abs(x - CX) < 40 && r < 74) near2 = Math.min(near2, Math.abs(x - CX) - 3);
  if (Math.abs(z - CZ) < 40) near2 = Math.min(near2, Math.abs(z - CZ) - 3);
  if (near2 <= 0) return 0;
  const k = Math.min(1, near2 / 9) * Math.min(1, (r - 39) / 8);
  const dom = domainAt(x, z);
  const n = vnoise(x, z, 14, 31) * 0.7 + vnoise(x, z, 5, 32) * 0.3;
  const amp = dom === "gamma" ? 9 : dom === "time" ? 6 : dom === "night" ? 7 : dom === "dead" ? 4 : 0;
  return Math.floor(n * amp * k);
}
function isRoad2(x, z) {
  const r = rad(x, z);
  if (r >= 35 && r < 39) return true;
  return r >= 35 && (Math.abs(z - CZ) <= 2 && domainAt(x, z) !== "city" || Math.abs(x - CX) <= 2);
}
function topBlock(x, z, dom) {
  const n = hash(x, z, 41);
  if (dom === "city") {
    const street = Math.abs(z - CZ) <= 4 || Math.abs(x - 36) <= 3;
    if (!street) return P.walk;
    if (Math.abs(z - CZ) === 0 && x % 6 < 3 && Math.abs(x - 36) > 3) return P.lane;
    return P.asphalt;
  }
  if (isRoad2(x, z)) return n > 0.86 ? P.gildedb : n > 0.45 ? P.brick : P.pol;
  if (dom === "gamma") return n > 0.7 ? P.moss : n > 0.62 ? P.podzol : P.grass;
  if (dom === "time") return n > 0.93 ? P.smooth : P.sand;
  if (dom === "night") return n > 0.72 ? P.sculk : n > 0.3 ? P.ink : P.basalt;
  if (dom === "dead") return n > 0.6 ? P.soul : n > 0.2 ? P.soils : P.crimson;
  return n > 0.9 ? P.cobble : P.tile;
}
function rock(dom, n) {
  if (dom === "gamma") return n > 0.6 ? P.dirt : P.stone;
  if (dom === "time") return n > 0.5 ? P.sandstone : P.red;
  if (dom === "night") return n > 0.5 ? P.black : P.basalt;
  if (dom === "dead") return n > 0.5 ? P.soils : P.black;
  if (dom === "city") return n > 0.5 ? P.stone : P.tuff;
  return n > 0.5 ? P.deep : P.cobble;
}
function* generateBattleworld(sink) {
  const rng = new Rng(2015);
  for (let x = 0; x < SIZE; x++) {
    for (let z = 0; z < SIZE; z++) {
      const d = battleDepth(x, z);
      if (!d) continue;
      const dom = domainAt(x, z);
      const h = battleHeight(x, z);
      sink.fill(x, -d, z, x, -4, z, hash(x, z, 42) > 0.5 ? P.deep : P.stone);
      sink.fill(x, -3, z, x, h - 1, z, rock(dom, hash(x, z, 43)));
      const seam = [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([dx, dz]) => battleDepth(x + dx, z + dz) > 0 && domainAt(x + dx, z + dz) !== dom);
      if (seam && !isRoad2(x, z)) {
        const n = hash(x, z, 44);
        sink.fill(x, h - 3, z, x, h - 1, z, P.sea);
        sink.set(x, h, z, n > 0.6 ? P.crying : n > 0.3 ? P.seam : P.obsidian);
        if (n > 0.93) sink.fill(x, h + 1, z, x, h + 1 + Math.floor(n * 40) % 4, z, P.amethyst);
      } else sink.set(x, h, z, topBlock(x, z, dom));
    }
    if (x % 8 === 7) yield 0.3 * (x / SIZE);
  }
  manhattan(sink, rng);
  yield 0.38;
  jungle(sink, rng);
  yield 0.5;
  desert(sink, rng);
  yield 0.6;
  nightDomain(sink, rng);
  yield 0.7;
  deadLands(sink, rng);
  yield 0.76;
  yield* citadel(sink);
  yield 0.9;
  statue(sink);
  yield 0.94;
  ball(sink, 80, 96, 80, 7, (d) => d > 6.2 ? P.shroom : P.ochre);
  for (const [x, y, z, r] of [[20, 54, 26, 5], [136, 40, 34, 6], [30, 46, 132, 5], [140, 52, 118, 4], [60, 60, 14, 4], [104, 66, 150, 5], [12, 56, 100, 4]]) {
    floatingRock(sink, rng, x, y, z, r);
  }
  yield 1;
}
function ball(sink, cx, cy, cz, r, mat) {
  for (let dx = -r; dx <= r; dx++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dz = -r; dz <= r; dz++) {
        const d = Math.hypot(dx, dy, dz);
        if (d > r + 0.2 || d < r - 1.4) continue;
        sink.set(cx + dx, cy + dy, cz + dz, mat(d));
      }
    }
  }
}
function manhattan(sink, rng) {
  const lots = [
    [18, 60, 29, 72, 34, 0],
    [20, 90, 30, 101, 42, 5],
    [43, 52, 51, 63, 26, 2],
    [42, 97, 52, 108, 38, 1],
    [22, 108, 31, 118, 22, 5],
    [25, 44, 33, 54, 20, 3]
  ];
  for (const [x0, z0, x1, z1, h, style] of lots) {
    if (!battleDepth(x0, z0) || !battleDepth(x1, z1)) continue;
    tower(sink, rng, x0, z0, x1, z1, h, style);
  }
  for (const [x, z, a] of [[24, 77, 0], [44, 83, 0], [34, 66, 1], [38, 92, 1], [52, 77, 0]]) car(sink, rng, x, z, !!a);
  for (const x of [20, 32, 46]) for (const z of [74, 87]) {
    sink.fill(x, 1, z, x, 5, z, P.iron);
    sink.set(x, 6, z, P.sea);
  }
}
function tree(sink, x, z, h, r) {
  const y0 = battleHeight(x, z);
  sink.fill(x, y0 + 1, z, x + 1, y0 + h, z + 1, P.log);
  for (const [dx, dz] of [[-1, 0], [2, 1], [0, 2], [1, -1]]) sink.fill(x + dx, y0 + 1, z + dz, x + dx, y0 + 2 + h % 2, z + dz, P.log);
  for (let layer = 0; layer < 3; layer++) {
    const y = y0 + h - 3 + layer * 2;
    const rr = r - layer * 1.4;
    for (let dx = -r; dx <= r + 1; dx++) for (let dz = -r; dz <= r + 1; dz++) {
      const d = Math.hypot(dx - 0.5, dz - 0.5) + hash(x + dx, z + dz, 60 + layer) * 1.3;
      if (d <= rr) sink.fill(x + dx, y, z + dz, x + dx, y + 1, z + dz, hash(x + dx, z + dz, 63) > 0.8 ? P.leaf2 : P.leaf);
    }
  }
}
function jungle(sink, rng) {
  for (let k = 0; k < 46; k++) {
    const x = rng.int(28, 130), z = rng.int(8, 52);
    if (!battleDepth(x, z) || !battleDepth(x + 3, z + 3) || domainAt(x, z) !== "gamma" || isRoad2(x, z) || Math.abs(x - 80) < 6) continue;
    if (Math.hypot(x - 80, z - 28) < 19 || rad(x, z) < 42) continue;
    tree(sink, x, z, rng.int(11, 20), rng.int(4, 6));
  }
  for (const [px, pz, r] of [[54, 34, 4], [104, 22, 4], [64, 14, 3], [100, 42, 3]]) {
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.hypot(dx, dz) > r || !battleDepth(px + dx, pz + dz)) continue;
      const h = battleHeight(px + dx, pz + dz);
      sink.set(px + dx, h, pz + dz, Math.hypot(dx, dz) > r - 1 ? P.mossy : P.lime);
      sink.set(px + dx, h - 1, pz + dz, P.frog);
    }
  }
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 + 0.31;
    const bx = 80 + Math.cos(a) * 15, bz = 28 + Math.sin(a) * 15;
    for (let y = 1; y <= 11; y++) {
      const lean = (y / 11) ** 2 * 5;
      const x = Math.round(bx - Math.cos(a) * lean), z = Math.round(bz - Math.sin(a) * lean);
      sink.set(x, y, z, P.bone);
      if (y < 5) sink.set(Math.round(bx - Math.cos(a) * lean + Math.sin(a)), y, Math.round(bz - Math.sin(a) * lean - Math.cos(a)), P.bone);
    }
    sink.set(Math.round(bx + Math.cos(a) * 2), 1, Math.round(bz + Math.sin(a) * 2), P.frog);
  }
}
function desert(sink, rng) {
  const px = 146, pz = 80;
  for (let y = 1; y <= 11; y++) {
    const w = 12 - y;
    for (const [x0, z0, x1, z1] of [[px - w, pz - w, px + w, pz + w]]) {
      sink.fill(x0, y, z0, x1, y, z1, y === 11 ? P.gold : y % 4 === 0 ? P.cut : P.smooth);
    }
  }
  sink.fill(px - 11, 1, pz - 1, px - 6, 4, pz + 1, P.air);
  sink.fill(px - 6, 1, pz - 1, px - 6, 3, pz + 1, P.lapis);
  sink.set(px - 7, 3, pz, P.ochre);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + Math.PI / 8;
    const x = Math.round(132 + Math.cos(a) * 16), z = Math.round(80 + Math.sin(a) * 16);
    if (!battleDepth(x, z) || x > 140) continue;
    const h = 8 + i % 3 * 2;
    sink.fill(x, 1, z, x + 1, h, z + 1, P.cut);
    sink.fill(x, h - 3, z, x + 1, h - 3, z + 1, P.lapis);
    sink.fill(x, h + 1, z, x + 1, h + 1, z + 1, P.gold);
    sink.set(x, 1, z, P.ochre);
  }
  for (let k = 0; k < 16; k++) {
    const x = rng.int(112, 148), z = rng.int(44, 112);
    if (!battleDepth(x, z) || domainAt(x, z) !== "time" || Math.hypot(x - 132, z - 80) < 19 || rad(x, z) < 42) continue;
    const h = battleHeight(x, z);
    sink.fill(x, h + 1, z, x, h + rng.int(2, 7), z, rng.chance(0.5) ? P.chis : P.smooth);
  }
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * Math.PI * 2;
    const y = Math.round(8 + Math.sin(a) * 8), z = Math.round(58 + Math.cos(a) * 8);
    const h = battleHeight(128, 58);
    if (h + y < h) continue;
    sink.set(128, h + y, z, i % 4 === 0 ? P.gold : P.terra);
    sink.set(129, h + y, z, P.terra);
  }
}
function spike(sink, x, z, h, lean) {
  const y0 = battleHeight(x, z);
  for (let y = 0; y <= h; y++) {
    const w = Math.max(0, Math.round((1 - y / h) * 2.4));
    const cx = Math.round(x + lean[0] * y), cz = Math.round(z + lean[1] * y);
    for (let dx = -w; dx <= w; dx++) for (let dz = -w; dz <= w; dz++) {
      if (Math.abs(dx) + Math.abs(dz) > w + 0.5) continue;
      const n = hash(cx + dx, cz + dz, y);
      sink.set(cx + dx, y0 + y, cz + dz, n > 0.9 ? P.violet : n > 0.6 ? P.blackGlass : n > 0.3 ? P.ink : P.coal);
    }
  }
}
function nightDomain(sink, rng) {
  for (let k = 0; k < 34; k++) {
    const x = rng.int(34, 126), z = rng.int(110, 152);
    if (!battleDepth(x, z) || domainAt(x, z) !== "night" || Math.abs(x - 80) < 6 || rad(x, z) < 43) continue;
    if (Math.hypot(x - 80, z - 132) < 18 || Math.hypot(x - 80, z - 148) < 8) continue;
    spike(sink, x, z, rng.int(5, 17), [rng.int(-3, 3) / 12, rng.int(-3, 3) / 12]);
    if (rng.chance(0.4)) sink.set(x + 3, battleHeight(x + 3, z) + 1, z, P.pearl);
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + 0.52;
    for (let s = 0; s <= 26; s++) {
      const t = s / 26;
      const r = 16 - t * 13;
      const x = Math.round(80 + Math.cos(a + t * 0.9) * r), z = Math.round(132 + Math.sin(a + t * 0.9) * r);
      const y = Math.round(Math.sin(t * Math.PI * 0.62) * 13) + 1;
      sink.fill(x, y, z, x + 1, y + (t < 0.4 ? 1 : 0), z + 1, s % 7 === 3 ? P.violet : P.ink);
    }
  }
  sink.set(80, 13, 132, P.pearl);
  for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) {
    const d = Math.hypot(dx, dz);
    if (d <= 4.3) sink.set(80 + dx, 0, 148 + dz, d > 3.4 ? P.crying : d > 2.4 ? P.violet : P.obsidian);
  }
  for (const [dx, dz] of [[-4, -2], [4, -2], [-4, 3], [4, 3]]) {
    sink.fill(80 + dx, 1, 148 + dz, 80 + dx, 4, 148 + dz, P.obsidian);
    sink.set(80 + dx, 5, 148 + dz, P.pearl);
  }
}
function deadLands(sink, rng) {
  for (let a = 20; a <= 70; a += 0.35) {
    for (const r of [56, 57]) {
      const x = Math.round(CX + Math.cos(a * Math.PI / 180) * r), z = Math.round(CZ + Math.sin(a * Math.PI / 180) * r);
      if (!battleDepth(x, z)) continue;
      const h = battleHeight(x, z);
      sink.fill(x, h - 1, z, x, 15, z, hash(x, z, 71) > 0.8 ? P.cobble : P.dbrick);
      if (r === 57 && Math.floor(a / 1.4) % 2) sink.set(x, 16, z, P.dbrick);
      if (Math.floor(a) % 9 === 0 && r === 56) sink.set(x, 11, z, P.sea);
    }
  }
  for (let k = 0; k < 26; k++) {
    const x = rng.int(110, 148), z = rng.int(108, 146);
    if (!battleDepth(x, z) || domainAt(x, z) !== "dead" || rad(x, z) < 60) continue;
    const h = battleHeight(x, z);
    if (k % 3 === 0) {
      const t = rng.int(4, 7);
      sink.fill(x, h + 1, z, x, h + t, z, P.dead);
      sink.set(x + 1, h + t - 1, z, P.dead);
      sink.set(x - 1, h + t, z, P.dead);
    } else if (k % 5 === 0) sink.set(x, h + 1, z, P.soulfire);
    else sink.fill(x, h + 1, z, x, h + rng.int(1, 2), z, P.grave);
  }
}
function* citadel(sink) {
  const x0 = CX - WALL, x1 = CX + WALL, z0 = CZ - WALL, z1 = CZ + WALL;
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      const r = Math.hypot(x - 82, z - 80);
      const spoke = r > 7 && r < 14 && [0, 1, 2, 3, 4, 5, 6, 7].some((i) => Math.abs(Math.atan2(z - 80, x - 82) - (i * Math.PI / 4 - Math.PI + 0.39)) < 0.5 / r);
      sink.set(x, 0, z, Math.abs(r - 14) < 0.6 || Math.abs(r - 6.5) < 0.6 ? P.emerald : spoke ? P.dgreen : (x + z) % 2 ? P.pol : P.tile);
    }
  }
  yield 0.8;
  for (let k = -WALL; k <= WALL; k++) {
    const but = Math.abs(k) % 6 === 0;
    for (const [x, z, ox, oz] of [[CX + k, z0, 0, -1], [CX + k, z1, 0, 1], [x0, CZ + k, -1, 0], [x1, CZ + k, 1, 0]]) {
      for (let w = 0; w < 3; w++) sink.fill(x - ox * w, 1, z - oz * w, x - ox * w, w === 1 ? 14 : 15, z - oz * w, w ? P.dbrick : P.brick);
      if (but) sink.fill(x + ox, 1, z + oz, x + ox, 17, z + oz, P.pol);
      if (but) sink.set(x + ox, 18, z + oz, P.lantern);
      if (!but && Math.abs(k) % 3 === 0) sink.fill(x, 6, z, x, 9, z, P.gglass);
      if (k % 2 === 0) sink.set(x, 16, z, P.pol);
    }
  }
  yield 0.83;
  for (const [tx, tz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
    for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > 4.4) continue;
      sink.fill(tx + dx, 1, tz + dz, tx + dx, 26, tz + dz, d > 3.3 ? P.brick : P.dbrick);
      if (d > 3.3 && (dx + dz) % 2 === 0) sink.set(tx + dx, 27, tz + dz, P.pol);
      const cone = Math.floor((4.4 - d) * 3.6);
      sink.fill(tx + dx, 27, tz + dz, tx + dx, 27 + cone, tz + dz, d < 1 ? P.emerald : P.dgreen);
    }
    for (const y of [9, 16, 22]) for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) sink.fill(tx + dx, y, tz + dz, tx + dx, y + 2, tz + dz, P.gglass);
    sink.fill(tx, 42, tz, tx, 48, tz, P.iron);
  }
  yield 0.86;
  for (let z = CZ - 4; z <= CZ + 4; z++) {
    const h = 11 - Math.floor(Math.abs(z - CZ) * 0.9);
    sink.fill(x0 - 1, 1, z, x0 + 2, h, z, P.air);
    sink.fill(x0 + 1, 1, z, x0 + 1, h, z, P.gglass);
    sink.fill(x0 - 1, h + 1, z, x0 + 2, h + 2, z, P.pol);
  }
  for (const z of [CZ - 6, CZ + 6]) {
    sink.fill(x0 - 3, 1, z - 1, x0 - 2, 12, z + 1, P.brick);
    sink.fill(x0 - 3, 13, z, x0 - 2, 14, z, P.emerald);
  }
  for (let s = 0; s < 3; s++) sink.fill(93 + s * 2, 0, CZ - 6 + s, 99, s, CZ + 6 - s, s === 2 ? P.pol : P.brick);
  sink.fill(98, 3, CZ - 2, 99, 9, CZ + 2, P.pol);
  sink.fill(98, 4, CZ - 1, 98, 12, CZ + 1, P.dgreen);
  sink.fill(97, 3, CZ - 2, 97, 4, CZ - 2, P.iron);
  sink.fill(97, 3, CZ + 2, 97, 4, CZ + 2, P.iron);
  sink.set(98, 13, CZ, P.emerald);
  for (const z of [CZ - 12, CZ + 12]) for (const x of [66, 76, 88]) {
    sink.fill(x, 1, z, x + 1, 9, z + 1, P.brick);
    sink.fill(x, 10, z, x + 1, 10, z + 1, P.emerald);
    sink.set(x, 11, z, P.lantern);
  }
  sink.fill(84, -11, CZ - 6, 98, -4, CZ + 6, P.dbrick);
  sink.fill(85, -10, CZ - 5, 97, -5, CZ + 5, P.air);
  for (let i = 0; i < 11; i++) {
    const x = 68 + i;
    sink.fill(x, -i - 1, CZ + 15, x, -i - 1, CZ + 17, P.pol);
    sink.fill(x, -i, CZ + 15, x, Math.min(3, 4 - i), CZ + 17, P.air);
    sink.fill(x, -i - 1, CZ + 14, x, 0, CZ + 14, P.dbrick);
    sink.fill(x, -i - 1, CZ + 18, x, 0, CZ + 18, P.dbrick);
  }
  sink.fill(79, -11, CZ + 14, 92, -6, CZ + 18, P.dbrick);
  sink.fill(79, -10, CZ + 15, 91, -7, CZ + 17, P.air);
  sink.fill(90, -10, CZ + 5, 91, -7, CZ + 15, P.air);
  sink.fill(89, -11, CZ + 6, 92, -11, CZ + 14, P.dbrick);
  sink.fill(89, -10, CZ + 7, 89, -6, CZ + 13, P.dbrick);
  sink.fill(92, -10, CZ + 7, 92, -6, CZ + 13, P.dbrick);
  sink.fill(90, -6, CZ + 7, 91, -6, CZ + 13, P.dbrick);
  for (const [x, z] of [[86, CZ - 4], [96, CZ - 4], [86, CZ + 4], [96, CZ + 4]]) {
    sink.fill(x, -10, z, x, -6, z, P.quartz);
    sink.set(x, -5, z, P.sea);
  }
  for (const [x, z] of [[82, CZ + 16], [88, CZ + 16], [91, CZ + 10]]) sink.set(x, -11, z, P.sea);
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (Math.hypot(dx, dz) < 2.5) sink.set(92 + dx, -11, CZ + dz, Math.hypot(dx, dz) < 1.2 ? P.sea : P.gold);
  yield 0.89;
}
function statue(sink) {
  const sx = 110, sz = 80;
  sink.fill(sx - 7, 1, sz - 8, sx + 6, 4, sz + 8, P.brick);
  sink.fill(sx - 7, 4, sz - 8, sx + 6, 4, sz + 8, P.pol);
  for (let y = 5; y <= 32; y++) {
    const t = (y - 5) / 27;
    const wz = t < 0.55 ? 6.4 - t * 4.6 : 3.9 + (t - 0.55) * 5.6;
    const wx = t < 0.55 ? 5 - t * 3.4 : 3.1 + (t - 0.55) * 2;
    for (let dx = -7; dx <= 7; dx++) for (let dz = -8; dz <= 8; dz++) {
      const d = (dx / wx) ** 2 + (dz / wz) ** 2;
      if (d > 1 || d < 0.45) continue;
      const fold = Math.floor((Math.atan2(dz, dx) + 4) * 4) % 2;
      const front = dx < 0 && Math.abs(dz) < wz * 0.42;
      const belt = y === 19 || y === 20;
      sink.set(sx + dx, y, sz + dz, belt ? front && Math.abs(dz) < 1 ? P.gold : P.pol : front ? y > 20 ? P.gray : fold ? P.green : P.dgreen : fold ? P.dgreen : P.green);
    }
  }
  for (const dz of [-4, 4]) sink.fill(sx - 4, 30, sz + dz - 1, sx - 3, 31, sz + dz, P.gold);
  for (let dx = -4; dx <= 4; dx++) for (let dy = 0; dy <= 9; dy++) for (let dz = -4; dz <= 4; dz++) {
    const d = Math.hypot(dx * 0.95, (dy - 4.4) * 0.82, dz);
    if (d > 4.3 || d < 2.4) continue;
    const mask = dx <= -2 && Math.abs(dz) <= 2 && dy >= 1 && dy <= 7;
    sink.set(sx + dx, 33 + dy, sz + dz, mask ? dy === 7 ? P.gray : P.iron : P.dgreen);
  }
  const face3 = ["iiiii", "igigi", "cegec", "iigii", "gigig", "icici", "ggggg"];
  face3.forEach((row, i) => [...row].forEach((c, k) => {
    sink.set(sx - 4, 40 - i, sz + k - 2, c === "i" ? P.iron : c === "g" ? P.gray : c === "c" ? P.coal : P.emerald);
  }));
  sink.fill(sx - 5, 41, sz - 2, sx - 4, 41, sz + 2, P.dgreen);
  for (const dz of [-3, 3]) sink.fill(sx - 5, 34, sz + dz, sx - 4, 40, sz + dz, P.dgreen);
  for (let i = 0; i <= 11; i++) {
    sink.fill(sx - 1, 30 - i, sz - 8 - (i < 3 ? 0 : 1), sx + 1, 30 - i, sz - 6 - (i < 3 ? 0 : 1), i > 8 ? P.gray : P.green);
    const x = sx - 1 - i;
    const y = i < 5 ? 28 - i : 23;
    sink.fill(x, y, sz + 6, x + 1, y + 2, sz + 8, i > 7 ? P.gray : P.green);
  }
  ball(sink, sx - 13, 29, sz + 7, 3, (d) => d > 2.9 ? P.sea : P.emerald);
}
function gateBlocks() {
  const out = [];
  for (let z = CZ - 4; z <= CZ + 4; z++) {
    const h = 11 - Math.floor(Math.abs(z - CZ) * 0.9);
    for (let y = 1; y <= h; y++) out.push([CX - WALL + 1, y, z]);
  }
  return out;
}
var GATE_BLOCK = P.gglass;

// src/cinema.ts
import {
  EasingType,
  HudVisibility,
  InputPermissionCategory,
  system as system11
} from "@minecraft/server";

// src/music.ts
import { system as system10 } from "@minecraft/server";
var states2 = /* @__PURE__ */ new Map();
function st(p) {
  let s = states2.get(p.id);
  if (!s) {
    s = { lastSwing: -99999, stingerUntil: 0, since: 0, swingTrack: Math.random() < 0.5 ? "theme" : "rooftops" };
    states2.set(p.id, s);
  }
  return s;
}
var VOLUME = {
  theme: 0.7,
  rooftops: 0.7,
  symbiote: 0.75,
  incursion: 0.8,
  doomsday: 0.75,
  battleworld: 0.8,
  boss: 0.85,
  doom: 0.9,
  farewell: 0.85
};
var TURN = 20 * 130;
function noteSwing(p) {
  st(p).lastSwing = system10.currentTick;
}
function stopMusic(p) {
  const s = st(p);
  if (s.playing) safe(() => p.stopMusic());
  s.playing = void 0;
}
function victoryStinger(p) {
  if (!data(p).settings.music) return;
  const s = st(p);
  s.stingerUntil = system10.currentTick + 220;
  s.playing = void 0;
  safe(() => p.playMusic("spidey.music.victory", { fade: 0.5, loop: false, volume: 0.9 }));
}
function sceneMusic(p, track, ticks) {
  if (!data(p).settings.music) return;
  const s = st(p);
  s.stingerUntil = system10.currentTick + ticks;
  s.playing = track;
  s.since = system10.currentTick;
  safe(() => p.playMusic(`spidey.music.${track}`, { fade: 1.2, loop: true, volume: VOLUME[track] }));
}
function tickMusic(p, ctx) {
  const s = st(p);
  const d = data(p);
  if (!d.settings.music) {
    stopMusic(p);
    return;
  }
  if (system10.currentTick < s.stingerUntil) return;
  let want;
  const swinging = system10.currentTick - s.lastSwing < 1200;
  if (ctx.doom) want = "doom";
  else if (ctx.boss) want = "boss";
  else if (ctx.battle) want = "battleworld";
  else if (ctx.saga === 6) want = "doomsday";
  else if (ctx.city) want = "incursion";
  else if (ctx.symbiote && (ctx.saga === 2 || swinging)) want = "symbiote";
  else if (swinging) {
    if (s.playing === s.swingTrack && system10.currentTick - s.since > TURN) s.swingTrack = s.swingTrack === "theme" ? "rooftops" : "theme";
    want = s.swingTrack;
  }
  if (want === s.playing) return;
  if (!want) {
    stopMusic(p);
    return;
  }
  if ((s.playing === "theme" || s.playing === "rooftops") && !swinging) s.swingTrack = s.playing === "theme" ? "rooftops" : "theme";
  s.playing = want;
  s.since = system10.currentTick;
  safe(() => p.playMusic(`spidey.music.${want}`, { fade: 2.5, loop: true, volume: VOLUME[want] }));
}
function dropMusic(id) {
  states2.delete(id);
}

// src/cinema.ts
var running = /* @__PURE__ */ new Map();
var LOCKS = [InputPermissionCategory.Camera, InputPermissionCategory.LateralMovement, InputPermissionCategory.Jump];
var FLAG = "spidey:cine";
function inCinematic(p) {
  return running.has(p.id);
}
function lock(p, on3) {
  for (const c of LOCKS) safe(() => p.inputPermissions.setPermissionCategory(c, !on3));
  if (on3) boxed.add(p.id);
  else if (boxed.delete(p.id) || safe(() => p.getDynamicProperty(FLAG)) === true) {
    safe(() => p.onScreenDisplay.setTitle(" ", { fadeInDuration: 0, stayDuration: 1, fadeOutDuration: 0 }));
  }
  safe(() => p.onScreenDisplay.setHudVisibility(on3 ? HudVisibility.Hide : HudVisibility.Reset));
  safe(() => p.setDynamicProperty(FLAG, on3 ? true : void 0));
}
function restore(p) {
  lock(p, false);
  cmd(p, "camera @s fov_clear");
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
    start: system11.currentTick,
    steps: [...steps].sort((a, b) => a.at - b.at),
    next: 0,
    length,
    onEnd,
    job: 0,
    sneak: safe(() => p.isSneaking) === true
  };
  running.set(p.id, r);
  lock(p, true);
  title(p, " ", "\xA78(sneak to skip)", length + 20);
  r.job = system11.runInterval(() => tick(p, r), 1);
}
function tick(p, r) {
  if (!valid(p)) {
    system11.clearRun(r.job);
    running.delete(r.pid);
    return;
  }
  const t = system11.currentTick - r.start;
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
  system11.clearRun(r.job);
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
  if (!r || system11.currentTick - r.start < 10) return;
  finish(p, true);
}
function abort(id) {
  const r = running.get(id);
  if (!r) return;
  system11.clearRun(r.job);
  running.delete(id);
}
var E = EasingType;
function clearShot(p, location, facing) {
  const to = V.sub(location, facing);
  const d = V.len(to);
  if (d > 26 || d < 0.4) return location;
  const dir = V.norm(to);
  const hit = safe(() => p.dimension.getBlockFromRay(facing, dir, { maxDistance: d + 0.4, includePassableBlocks: false, includeLiquidBlocks: false }));
  if (!hit) return location;
  const at3 = V.add(hit.block.location, hit.faceLocation);
  return V.add(facing, V.mul(dir, Math.max(0.8, V.dist(facing, at3) - 0.45)));
}
function lens(p, fov, seconds = 0) {
  cmd(p, seconds > 0 ? `camera @s fov_set ${fov} ${seconds} in_out_sine` : `camera @s fov_set ${fov}`);
}
function cut(p, pitch = 1, vol = 0.8) {
  psound(p, "spidey.cine_hit", vol, pitch);
}
function camAt(p, location, facing, ease = 0, type = E.InOutSine) {
  location = clearShot(p, location, facing);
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
  const chest4 = V.add(base, { x: 0, y: 1.25, z: 0 });
  const f = yawDir(yaw);
  const r = side(yaw);
  const hand2 = V.add(chest4, V.add(V.mul(f, 0.5), V.mul(r, 0.25)));
  play(p, "bite", 150, [
    { at: 0, run: (pl) => {
      camAt(pl, V.add(hand2, V.add(V.mul(r, 1.3), { x: 0, y: 0.45, z: 0 })), hand2);
      act(pl, "bitten");
      lens(pl, 34);
      if (bite) {
        psound(pl, "spidey.bite", 1, 1);
        holdSpider(pl, hand2, 26);
      }
      psound(pl, "spidey.heartbeat", 1, 1);
    } },
    { at: 4, run: (pl) => cap(pl, bite ? "\xA77It weighs nothing. You only notice it because it hurts." : "\xA77It tastes like copper. Then it starts to burn.", 60) },
    { at: 36, run: (pl) => cap(pl, "\xA77Somewhere under your skin, two kinds of life are shaking hands.", 60) },
    { at: 72, run: (pl) => cap(pl, "\xA77You can hear a watch ticking. Across the street.", 50) },
    { at: 2, run: (pl) => camAt(pl, V.add(hand2, V.add(V.mul(r, 0.9), { x: 0, y: 0.25, z: 0 })), hand2, 1.2, E.OutCubic) },
    { at: 18, run: (pl) => {
      fade(pl, 0.6, 0, 0, 0.15, 0.05, 0.5);
      psound(pl, "spidey.heartbeat", 1, 1.1);
      particle(pl.dimension, "spidey:dna", hand2);
    } },
    { at: 28, run: (pl) => {
      lens(pl, 50);
      camAt(pl, orbit(chest4, yaw, 25, 2.4, 0.4), chest4, 0.01);
      cut(pl, 1.2, 0.6);
    } },
    { at: 30, run: (pl) => {
      camAt(pl, orbit(chest4, yaw, 110, 2.6, 0.2), chest4, 1.8, E.InOutSine);
      psound(pl, "spidey.heartbeat", 1, 1.2);
    } },
    ...[34, 44, 54, 64, 74].map((at3, i) => ({ at: at3, run: (pl) => {
      safe(() => pl.spawnParticle("spidey:dna", V.add(base, { x: 0, y: 0.2 + i * 0.35, z: 0 })));
      particle(pl.dimension, "spidey:dna", V.add(base, { x: 0, y: 0.6 + i * 0.25, z: 0 }));
    } })),
    { at: 48, run: (pl) => {
      fade(pl, 0.7, 0, 0, 0.1, 0.05, 0.6);
      psound(pl, "spidey.heartbeat", 1, 1.35);
      shake(pl, 0.2, 0.5);
    } },
    { at: 66, run: (pl) => camAt(pl, orbit(chest4, yaw, 200, 3.2, -0.6), V.add(chest4, { x: 0, y: 0.3, z: 0 }), 1.6, E.InOutCubic) },
    { at: 70, run: (pl) => psound(pl, "spidey.heartbeat", 1, 1.5) },
    { at: 92, run: (pl) => {
      act(pl, "surge");
      lens(pl, 84, 0.25);
      fade(pl, 1, 1, 1, 0.08, 0.1, 0.7);
      psound(pl, "spidey.sense", 1, 0.8);
      particle(pl.dimension, "spidey:sense_danger", V.add(base, { x: 0, y: 2.2, z: 0 }));
      particle(pl.dimension, "spidey:shockwave", base);
      shake(pl, 0.3, 0.4);
    } },
    { at: 94, run: (pl) => {
      camAt(pl, orbit(chest4, yaw, 0, 4.2, -0.9), V.add(chest4, { x: 0, y: 0.4, z: 0 }), 0.01);
      psound(pl, "spidey.stinger", 0.9, 1.1);
    } },
    { at: 96, run: (pl) => camAt(pl, orbit(chest4, yaw, 15, 5.5, -0.4), V.add(chest4, { x: 0, y: 0.4, z: 0 }), 2.2, E.OutSine) },
    finishStep(104, finish2)
  ], () => void 0);
}
function cap(p, text, stay = 70) {
  title(p, " ", text, stay);
}
function holdSpider(p, hand2, ticks) {
  const spider = safe(() => p.dimension.getEntities({ type: "spidey:altered_spider", location: p.location, maxDistance: 6, closest: 1 })[0]);
  if (!spider) return;
  let left = ticks;
  const h = system11.runInterval(() => {
    if (!valid(spider) || left-- <= 0) {
      system11.clearRun(h);
      return;
    }
    safe(() => spider.teleport(V.add(hand2, { x: 0, y: 0.08, z: 0 }), { facingLocation: V.add(hand2, { x: 0, y: 0.08, z: 0.01 }), keepVelocity: false }));
  }, 1);
}
function finishStep(at3, fn) {
  let done = false;
  return { at: at3, key: true, run: () => {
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
      lens(pl, 58);
      psound(pl, "spidey.cine_rise", 0.9, 0.7);
      psound(pl, "spidey.rumble", 1, 0.6);
    } },
    { at: 6, run: (pl) => cap(pl, "\xA77That isn't a plane.", 60) },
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
function meteorImpact(p, at3) {
  if (!inCinematic(p)) {
    shake(p, 0.5, 0.8);
    return;
  }
  const yaw = p.getRotation().y;
  const r = side(yaw);
  shake(p, 0.8, 1.2);
  lens(p, 88);
  cut(p, 0.7, 1);
  fade(p, 1, 0.7, 0.4, 0.05, 0.15, 0.9);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    particle(p.dimension, "spidey:fx_fireball", V.add(at3, { x: Math.cos(a) * 2.4, y: 0.6, z: Math.sin(a) * 2.4 }));
  }
  const wide = V.add(at3, V.add(V.mul(r, 11), { x: 0, y: 5, z: 0 }));
  camAt(p, wide, at3);
  system11.runTimeout(() => {
    if (!inCinematic(p)) return;
    camAt(p, V.add(at3, V.add(V.mul(r, 5), { x: 0, y: 2, z: 0 })), V.add(at3, { x: 0, y: 0.4, z: 0 }), 2.2, E.InOutSine);
    lens(p, 48, 2.2);
  }, 6);
  system11.runTimeout(() => {
    if (!inCinematic(p)) return;
    particle(p.dimension, "spidey:goo_spiral", at3);
    psound(p, "spidey.symbiote", 1, 0.8);
    title(p, " ", "\xA78The rock is hollow. The hollow part is breathing.", 50);
  }, 36);
  system11.runTimeout(() => skipQuiet(p), 80);
}
function skipQuiet(p) {
  const r = running.get(p.id);
  if (r?.id === "meteor") finish(p, false);
}
function bondScene(p, applySuit, done) {
  const yaw = p.getRotation().y;
  const base = { ...p.location };
  const chest4 = V.add(base, { x: 0, y: 1.2, z: 0 });
  const steps = [
    { at: 0, run: (pl) => {
      camAt(pl, orbit(chest4, yaw, -40, 1.8, -0.9), V.add(base, { x: 0, y: 0.3, z: 0 }));
      psound(pl, "spidey.bond", 1, 0.9);
      lens(pl, 40);
      act(pl, "bond");
    } },
    { at: 1, run: (pl) => camAt(pl, orbit(chest4, yaw, 60, 2.2, 0.1), chest4, 2.6, E.InOutSine) },
    { at: 6, run: (pl) => cap(pl, "\xA78It is cold for one second. Then it is exactly your temperature.", 55) }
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
      psound(pl, "spidey.stinger", 0.8, 0.8);
    } },
    { at: 36, key: true, run: () => applySuit() },
    { at: 40, run: (pl) => {
      lens(pl, 54);
      camAt(pl, orbit(chest4, yaw, 180, 2.6, 0.6), V.add(chest4, { x: 0, y: 0.3, z: 0 }), 0.01);
      cut(pl, 0.7, 0.8);
    } },
    { at: 42, run: (pl) => camAt(pl, orbit(chest4, yaw, 250, 3, 0.1), chest4, 2, E.InOutSine) },
    { at: 46, run: (pl) => cap(pl, '\xA78"You were alone," says something that uses your own voice.', 55) },
    { at: 78, run: (pl) => cap(pl, `\xA78"Now we aren't."`, 40) },
    { at: 72, run: (pl) => {
      shake(pl, 0.35, 0.5);
      particle(pl.dimension, "spidey:shockwave_dark", base);
      sound(pl.dimension, "spidey.surge", base, 1, 0.8);
    } },
    { at: 74, run: (pl) => {
      lens(pl, 70);
      camAt(pl, orbit(chest4, yaw, 0, 3.4, -1), V.add(chest4, { x: 0, y: 0.5, z: 0 }), 0.01);
      particle(pl.dimension, "spidey:fx_dark_flash", chest4);
      cut(pl, 0.6, 1);
    } },
    { at: 76, run: (pl) => camAt(pl, orbit(chest4, yaw, 10, 4.6, -0.6), V.add(chest4, { x: 0, y: 0.5, z: 0 }), 1.6, E.OutSine) },
    finishStep(92, done)
  );
  play(p, "bond", 112, steps);
}
function arrivalScene(p, a, done) {
  play(p, "arrival", 170, [
    { at: 0, run: (pl) => {
      camAt(pl, a.high, a.planet);
      lens(pl, 46);
      psound(pl, "spidey.horn", 0.7, 0.7);
      psound(pl, "spidey.rumble", 1.5, 0.5);
    } },
    { at: 1, run: (pl) => {
      camAt(pl, V.add(a.high, { x: -14, y: -10, z: 18 }), a.skyline, 4, E.InOutSine);
      lens(pl, 78, 4);
    } },
    { at: 10, key: true, run: (pl) => title(pl, "\xA7c\xA7lEARTH-96283", "\xA77A New York lost to the multiverse", 90) },
    { at: 10, run: (pl) => psound(pl, "spidey.stinger", 1, 0.9) },
    { at: 82, run: (pl) => camAt(pl, a.mid, V.add(a.arrival, { x: 0, y: 1.6, z: 0 }), 2.4, E.InOutCubic) },
    { at: 84, run: (pl) => particle(pl.dimension, "spidey:rift_debris", V.add(a.rift, { x: 0, y: 2, z: 0 })) },
    { at: 104, run: (pl) => cap(pl, "\xA77Same street names. Same skyline. Nobody left to say them.", 45) },
    { at: 132, run: (pl) => camAt(pl, V.add(a.arrival, { x: -4, y: 2.4, z: 0 }), V.add(a.arrival, { x: 8, y: 1.5, z: 0 }), 1.4, E.OutCubic) },
    finishStep(150, done)
  ]);
}
function victoryScene(p, core, planet, done) {
  const yaw = p.getRotation().y;
  play(p, "victory", 150, [
    { at: 0, run: (pl) => {
      camAt(pl, orbit(core, yaw, 160, 14, 6), core);
      lens(pl, 62);
      cut(pl, 0.6, 1);
      shake(pl, 0.6, 1.5);
    } },
    { at: 6, run: (pl) => cap(pl, "\xA77It doesn't explode. It gives up.", 45) },
    { at: 72, run: (pl) => cap(pl, "\xA77Two Earths let go of each other, slowly, like people do.", 60) },
    { at: 1, run: (pl) => camAt(pl, orbit(core, yaw, 200, 18, 9), core, 2.5, E.OutSine) },
    { at: 55, run: (pl) => {
      fade(pl, 1, 1, 1, 0.3, 0.3, 1.2);
    } },
    { at: 66, run: (pl) => {
      camAt(pl, V.add(core, { x: 0, y: 30, z: -30 }), planet);
      psound(pl, "spidey.cine_whoosh", 1, 0.7);
    } },
    { at: 68, run: (pl) => camAt(pl, V.add(core, { x: 0, y: 40, z: -50 }), V.add(planet, { x: 0, y: 30, z: 0 }), 3.5, E.InOutSine) },
    finishStep(140, done)
  ]);
}
function villainIntro(p, villain, name, place, line2, done) {
  const tall = Math.max(1.5, Math.min(3.4, safe(() => villain.getHeadLocation().y - villain.location.y) ?? 1.7));
  const foot = { ...villain.location };
  const head2 = () => valid(villain) ? V.add(villain.location, { x: 0, y: tall, z: 0 }) : V.add(foot, { x: 0, y: tall, z: 0 });
  const toP = V.norm({ x: p.location.x - foot.x, y: 0, z: p.location.z - foot.z });
  const sideV = { x: -toP.z, y: 0, z: toP.x };
  const from = (fwd, across, up) => V.add(foot, V.add(V.mul(toP, fwd), V.add(V.mul(sideV, across), { x: 0, y: up, z: 0 })));
  play(p, "villain_" + villain.typeId, 130, [
    { at: 0, run: (pl) => {
      fade(pl, 0, 0, 0, 0.05, 0.15, 0.7);
      lens(pl, 82);
      camAt(pl, from(-4.5, 2.6, 0.7), from(2, 0, tall * 0.7));
      psound(pl, "spidey.cine_rise", 0.8, 1);
      if (valid(villain)) safe(() => villain.teleport(villain.location, { facingLocation: V.add(pl.location, { x: 0, y: 1.6, z: 0 }) }));
    } },
    { at: 1, run: (pl) => camAt(pl, from(-3.2, 1.7, 1.1), from(2.6, 0, tall * 0.75), 1.9, E.InOutSine) },
    { at: 34, run: (pl) => {
      cut(pl, 1.15);
      lens(pl, 46);
      camAt(pl, from(2.7, 0.9, 0.35), V.add(foot, { x: 0, y: 0.35, z: 0 }));
      particle(pl.dimension, "spidey:fx_dust_ring", V.add(foot, { x: 0, y: 0.1, z: 0 }));
    } },
    { at: 36, run: (pl) => camAt(pl, from(2.7, 0.7, tall * 0.55), head2(), 1.35, E.InOutCubic) },
    { at: 62, key: true, run: (pl) => title(pl, `\xA7c\xA7l${name.toUpperCase()}`, `\xA77${place}`, 46) },
    { at: 62, run: (pl) => {
      cut(pl, 0.85, 1);
      psound(pl, "spidey.stinger", 0.9, 1);
      shake(pl, 0.3, 0.35);
      lens(pl, 38);
      camAt(pl, from(3, -0.8, tall * 0.92), head2());
    } },
    { at: 64, run: (pl) => {
      camAt(pl, from(2.5, -0.45, tall * 0.95), head2(), 2.3, E.OutSine);
      lens(pl, 30, 2.3);
    } },
    { at: 82, run: (pl) => cap(pl, `\xA7f"${line2}"`, 40) },
    { at: 108, run: (pl) => {
      lens(pl, 66, 0.9);
      camAt(pl, V.add(pl.location, V.add(V.mul(toP, 3.4), V.add(V.mul(sideV, 0.7), { x: 0, y: 2.2, z: 0 }))), head2(), 1.05, E.InOutCubic);
      psound(pl, "spidey.cine_whoosh", 0.9, 0.9);
    } },
    finishStep(128, done)
  ]);
}
function doomWinsScene(p, doom, heart, allies, done) {
  const at3 = doom && valid(doom) ? { ...doom.location } : { ...heart };
  const toH = V.norm({ x: heart.x - at3.x + 0.01, y: 0, z: heart.z - at3.z });
  const sd = { x: -toH.z, y: 0, z: toH.x };
  const dHead = () => doom && valid(doom) ? V.add(doom.location, { x: 0, y: 1.5, z: 0 }) : V.add(at3, { x: 0, y: 1.5, z: 0 });
  const pose2 = (n) => doom && valid(doom) && safe(() => doom.setProperty("spidey:anim", n));
  const dim = p.dimension;
  play(p, "doom_wins", 330, [
    { at: 0, run: (pl) => {
      lens(pl, 50);
      camAt(pl, V.add(at3, V.add(V.mul(toH, 3.2), V.add(V.mul(sd, 1.4), { x: 0, y: 0.5, z: 0 }))), V.add(at3, { x: 0, y: 1, z: 0 }));
      pose2(20);
      sceneMusic(pl, "farewell", 420);
      psound(pl, "spidey.doom_hit", 0.8, 0.8);
    } },
    { at: 2, run: (pl) => camAt(pl, V.add(at3, V.add(V.mul(toH, 2.4), V.add(V.mul(sd, 0.8), { x: 0, y: 0.8, z: 0 }))), dHead(), 3.4, E.InOutSine) },
    { at: 10, run: (pl) => cap(pl, '\xA7a"Look at you. Bleeding for a world that is already gone."', 54) },
    { at: 68, run: (pl) => {
      cut(pl);
      pose2(17);
      lens(pl, 34);
      camAt(pl, V.add(at3, V.add(V.mul(toH, 2.1), V.add(V.mul(sd, -0.7), { x: 0, y: 1.2, z: 0 }))), dHead());
      cap(pl, '\xA7a"There were two universes left this morning. I did the arithmetic."', 58);
    } },
    { at: 128, run: (pl) => {
      if (doom && valid(doom)) safe(() => doom.teleport(V.add(heart, V.mul(toH, -1.6)), { facingLocation: V.add(heart, { x: 0, y: 1.4, z: 0 }) }));
      pose2(18);
      particle(dim, "spidey:force_burst", V.add(heart, { x: 0, y: 1.4, z: 0 }));
      psound(pl, "spidey.teleport", 1, 0.6);
      lens(pl, 70);
      camAt(pl, V.add(heart, V.add(V.mul(sd, 6), { x: 0, y: 1, z: 0 })), V.add(heart, { x: 0, y: 1.8, z: 0 }));
    } },
    { at: 130, run: (pl) => camAt(pl, V.add(heart, V.add(V.mul(sd, 9), { x: 0, y: 4.5, z: 0 })), V.add(heart, { x: 0, y: 2.2, z: 0 }), 4, E.InOutSine) },
    ...Array.from({ length: 14 }, (_, i) => ({ at: 132 + i * 6, run: (pl) => {
      particle(dim, "spidey:heart_glow", V.add(heart, { x: 0, y: 1.4, z: 0 }));
      particle(dim, i % 2 ? "spidey:cosmic_gather" : "spidey:force_ring", V.add(heart, { x: 0, y: 0.6 + i * 0.12, z: 0 }));
      if (i % 4 === 0) shake(pl, 0.12 + i * 0.03, 0.8);
      if (i === 2) psound(pl, "spidey.rumble", 1.4, 0.5);
    } })),
    { at: 140, run: (pl) => cap(pl, '\xA7f"Kid. Whatever happens next, you hold on to who you are." \xA77- Wolverine', 56) },
    { at: 200, run: (pl) => cap(pl, '\xA7f"For the record, I hated this ending." \xA77- Deadpool', 46) },
    { at: 216, run: (pl) => {
      cut(pl, 0.7, 1);
      lens(pl, 92);
      const eye = V.add(pl.location, { x: 0, y: 1.6, z: 0 });
      camAt(pl, V.add(eye, { x: 0, y: 0.6, z: 0 }), V.add(eye, { x: toH.x * 6, y: 14, z: toH.z * 6 }));
      psound(pl, "spidey.cine_rise", 1, 0.8);
      for (const a of allies) if (valid(a)) particle(dim, "spidey:battle_mote", V.add(a.location, { x: 0, y: 1, z: 0 }));
    } },
    { at: 222, run: (pl) => cap(pl, "\xA77The two skies touch.", 40) },
    { at: 252, run: (pl) => {
      fade(pl, 0.85, 1, 0.92, 0.9, 1.6, 1.4);
      psound(pl, "spidey.nova", 1, 0.8);
      shake(pl, 0.6, 1);
    } },
    { at: 276, run: (pl) => cap(pl, "\xA78Everything that ever was goes white.", 44) },
    { at: 296, key: true, run: () => doom && valid(doom) && safe(() => doom.remove()) },
    finishStep(300, done)
  ]);
}
function battleArrivalScene(p, a, done) {
  play(p, "battle_arrival", 236, [
    { at: 0, run: (pl) => {
      fade(pl, 1, 1, 1, 0, 0.2, 1.4);
      lens(pl, 60);
      camAt(pl, V.add(a.sun, { x: -16, y: -8, z: -12 }), a.sun);
      psound(pl, "spidey.horn", 1, 1);
    } },
    { at: 1, run: (pl) => camAt(pl, a.high, a.statue, 4.6, E.InOutSine) },
    { at: 16, run: (pl) => cap(pl, "\xA77Every world that ended left a piece behind.", 56) },
    { at: 92, run: (pl) => {
      cut(pl, 0.8, 1);
      lens(pl, 40);
      const face3 = V.add(a.statue, { x: 0, y: 36, z: 0 });
      camAt(pl, V.add(face3, { x: -26, y: -20, z: -9 }), face3);
    } },
    { at: 94, run: (pl) => camAt(pl, V.add(a.statue, { x: -22, y: 28, z: 6 }), V.add(a.statue, { x: 0, y: 35, z: 0 }), 3.2, E.InOutSine) },
    { at: 96, key: true, run: (pl) => title(pl, "\xA7a\xA7lBATTLEWORLD", "\xA77One planet. One god. No exits.", 62) },
    { at: 160, run: (pl) => {
      cut(pl, 1.1);
      lens(pl, 72);
      camAt(pl, a.low, V.add(a.arrival, { x: 6, y: 2, z: 0 }));
    } },
    { at: 162, run: (pl) => camAt(pl, V.add(a.arrival, { x: -3.4, y: 2.3, z: 0.6 }), V.add(a.arrival, { x: 10, y: 3, z: 0 }), 2.9, E.InOutCubic) },
    { at: 168, run: (pl) => cap(pl, "\xA77One of the pieces is your street.", 46) },
    finishStep(222, done)
  ]);
}
function rebirthScene(p, at3, sun, done) {
  const yaw = p.getRotation().y;
  const me = { ...p.location };
  const chest4 = V.add(me, { x: 0, y: 1.3, z: 0 });
  const dim = p.dimension;
  play(p, "rebirth", 340, [
    { at: 0, run: (pl) => {
      lens(pl, 48);
      camAt(pl, V.add(at3, { x: 3.6, y: 0.7, z: 2.4 }), V.add(at3, { x: 0, y: 1.2, z: 0 }));
      sceneMusic(pl, "farewell", 400);
      psound(pl, "spidey.shield_break", 1, 0.6);
      particle(dim, "spidey:cosmic_nova", V.add(at3, { x: 0, y: 1, z: 0 }));
      shake(pl, 0.5, 1);
    } },
    { at: 2, run: (pl) => camAt(pl, V.add(at3, { x: 5.4, y: 2.6, z: 3.6 }), V.add(at3, { x: 0, y: 1.6, z: 0 }), 3, E.OutSine) },
    { at: 8, run: (pl) => cap(pl, '\xA7a"I kept something alive. When nobody else could. Remember that."', 60) },
    { at: 72, run: (pl) => {
      cut(pl, 1.1);
      lens(pl, 40);
      camAt(pl, orbit(chest4, yaw, 20, 2.6, -0.3), chest4);
      act(pl, "surge");
      particle(dim, "spidey:cosmic_gather", chest4);
    } },
    { at: 74, run: (pl) => camAt(pl, orbit(chest4, yaw, 150, 2.9, 0.3), chest4, 4.4, E.InOutSine) },
    ...Array.from({ length: 10 }, (_, i) => ({ at: 76 + i * 9, run: () => {
      particle(dim, "spidey:cosmic_gather", chest4);
      particle(dim, "spidey:battle_mote", V.add(me, { x: 0, y: 1 + i * 0.2, z: 0 }));
    } })),
    { at: 80, run: (pl) => cap(pl, `\xA7e"It's yours for one breath. Anything you want. What do you want?" \xA77- the Source`, 66) },
    { at: 150, run: (pl) => cap(pl, '\xA7f"...I want everybody to go home."', 52) },
    { at: 172, run: (pl) => {
      lens(pl, 84);
      camAt(pl, V.add(me, { x: -9, y: 9, z: -9 }), V.lerp(chest4, sun, 0.12), 2.6, E.InCubic);
      psound(pl, "spidey.cine_rise", 1, 0.9);
    } },
    { at: 222, run: (pl) => {
      fade(pl, 1, 1, 1, 0.5, 1.9, 1.6);
      psound(pl, "spidey.nova", 1, 1);
      particle(dim, "spidey:cosmic_nova", chest4);
    } },
    { at: 246, key: true, run: (pl) => title(pl, " ", "\xA78And then there were worlds again.", 54) },
    finishStep(262, done)
  ]);
}
function echoFarewell(p, done) {
  const yaw = p.getRotation().y;
  const base = { ...p.location };
  const chest4 = V.add(base, { x: 0, y: 1.3, z: 0 });
  const r = side(yaw);
  const ahead = V.add(base, V.mul(yawDir(yaw), 6));
  const allies = () => safe(() => p.dimension.getEntities({ type: "spidey:echo_spider", location: base, maxDistance: 48 }), []) ?? [];
  allies().forEach((a, i) => {
    const spot = V.add(base, V.mul(r, i % 2 ? 1.8 : -1.8));
    safe(() => a.teleport(spot, { facingLocation: V.add(ahead, V.mul(r, i % 2 ? 1.8 : -1.8)), keepVelocity: false }));
  });
  play(p, "echo_farewell", 150, [
    { at: 0, run: (pl) => {
      camAt(pl, orbit(chest4, yaw, 0, 7.5, 0.6), chest4);
      sceneMusic(pl, "farewell", 260);
      psound(pl, "spidey.chapter", 1, 1);
    } },
    { at: 1, run: (pl) => camAt(pl, orbit(chest4, yaw, 18, 4.6, 0.2), chest4, 3, E.InOutSine) },
    { at: 6, run: (pl) => cap(pl, "\xA77None of them says it first, so for a while nobody does.", 55) },
    { at: 50, run: (pl) => {
      camAt(pl, orbit(chest4, yaw, -35, 3.2, -0.9), V.add(chest4, { x: 0, y: 0.6, z: 0 }), 0.01);
      psound(pl, "spidey.cine_whoosh", 0.8, 1);
    } },
    { at: 52, run: (pl) => camAt(pl, orbit(chest4, yaw, -65, 3.8, -0.5), V.add(chest4, { x: 0, y: 0.5, z: 0 }), 2.4, E.InOutSine) },
    { at: 56, run: (pl) => cap(pl, '\xA7b"You ever get tired?" "Every day." "...Okay. Good. Me too."', 45) },
    { at: 92, run: (pl) => {
      for (const a of allies()) {
        particle(pl.dimension, "spidey:portal_swirl", V.add(a.location, { x: 0, y: 1, z: 0 }));
        particle(pl.dimension, "spidey:echo_arrive", V.add(a.location, { x: 0, y: 1, z: 0 }));
      }
      psound(pl, "spidey.echo", 1, 0.9);
      cap(pl, "\xA77Two doors open. Two brothers you never had go home.", 45);
    } },
    finishStep(100, done),
    { at: 104, run: (pl) => camAt(pl, orbit(chest4, yaw, 180, 6, 3), chest4, 2, E.InOutSine) },
    { at: 130, run: (pl) => fade(pl, 0, 0, 0, 0.6, 0.2, 0.6) }
  ]);
}

// src/court.ts
import { EntityDamageCause as EntityDamageCause4, system as system12, world as world4 } from "@minecraft/server";
var COURT = [
  "spidey:doombot",
  "spidey:witch",
  "spidey:doom",
  "spidey:god_doom",
  "spidey:thunder_guard",
  "spidey:gamma_baron",
  "spidey:pharaoh"
];
var COURT_BOSS = {
  "spidey:witch": "Morwenna",
  "spidey:doom": "Doctor Doom",
  "spidey:god_doom": "God Emperor Doom",
  "spidey:gamma_baron": "The Gamma Baron",
  "spidey:pharaoh": "The Time Pharaoh"
};
var VOICE = {
  "spidey:witch": "\xA7d",
  "spidey:doom": "\xA72",
  "spidey:god_doom": "\xA7a",
  "spidey:gamma_baron": "\xA7a",
  "spidey:pharaoh": "\xA76"
};
var SUBDUED = "spidey_subdued";
var A_LEAP = 1;
var A_ROAR2 = 2;
var A_AIM2 = 3;
var A_STUN2 = 4;
var A_SLAM = 5;
var A_UPPER2 = 10;
var A_LUNGE3 = 11;
var A_THROW3 = 13;
var A_CAST = 16;
var A_REGAL = 17;
var A_LEVITATE = 18;
var A_BEAM = 19;
var A_HAMMER = 21;
var A_CRUSH = 23;
var A_POINT = 24;
var brains3 = /* @__PURE__ */ new Map();
var now = () => system12.currentTick;
function brain3(e) {
  let b = brains3.get(e.id);
  if (!b) {
    const t = now();
    b = {
      next: {},
      busy: t + 20,
      held: 0,
      animUntil: 0,
      phase: 0,
      quipAt: t + 260,
      shield: 0,
      shieldUntil: 0,
      leaping: 0,
      rewound: 0,
      hist: [],
      overload: 0,
      seen: t
    };
    for (const k of [
      "volley",
      "runes",
      "beam",
      "blink",
      "shield",
      "storm",
      "summon",
      "stop",
      "wave",
      "boulder",
      "clap",
      "rewind",
      "curse",
      "bolt",
      "charge",
      "slam",
      "jet",
      "sand"
    ]) b.next[k] = t + Math.floor(rand(20, 160));
    brains3.set(e.id, b);
  }
  return b;
}
function forgetCourt(id) {
  brains3.delete(id);
}
function isCourt(e) {
  return !!e && COURT.includes(safe(() => e.typeId) ?? "");
}
function holdCourt(e, ticks) {
  const b = brain3(e);
  b.held = now() + ticks;
  b.busy = Math.max(b.busy, b.held + 10);
  effect(e, "slowness", ticks, 255, false);
  effect(e, "weakness", ticks, 9, false);
}
var cdebug = { on: false };
function targets(dim, at3, r) {
  return safe(() => dim.getPlayers({ location: at3, maxDistance: r, excludeGameModes: ["Spectator", "Creative"] }), []) ?? [];
}
function watchers(dim, at3, r = 64) {
  return safe(() => dim.getPlayers({ location: at3, maxDistance: r, excludeGameModes: ["Spectator"] }), []) ?? [];
}
function nearest(e, r) {
  let best;
  let bd = 1e9;
  for (const p of targets(e.dimension, e.location, r)) {
    const d = V.dist(p.location, e.location);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}
function anim2(e, b, n, ticks) {
  safe(() => e.setProperty("spidey:anim", n));
  b.animUntil = now() + ticks;
}
function ready2(b, key) {
  const t = now();
  return t >= b.busy && t >= (b.next[key] ?? 0);
}
function use(e, b, key, cd, busy) {
  const t = now();
  if (cdebug.on) console.warn(`[spidey] court ${e.typeId.slice(7)} ${key} (phase ${b.phase})`);
  b.next[key] = t + Math.round((cd + rand(0, cd * 0.25)) * (b.phase >= 2 ? 0.65 : b.phase === 1 ? 0.8 : 1));
  b.busy = t + busy;
}
function frac(e) {
  const hp = healthOf(e);
  return hp ? hp.currentValue / hp.effectiveMax : 1;
}
function hurt2(p, e, dmg) {
  safe(() => p.applyDamage(dmg, { cause: EntityDamageCause4.entityAttack, damagingEntity: e }));
}
function knock(p, from, h, v) {
  const to = V.sub(p.location, from);
  const d = Math.hypot(to.x, to.z) || 1;
  setVelocity(p, { x: to.x / d * h, y: v, z: to.z / d * h });
}
var chest = (e) => V.add(e.location, { x: 0, y: 1.2, z: 0 });
var hand = (e, up = 1.5) => {
  const v = safe(() => e.getViewDirection()) ?? { x: 0, y: 0, z: 1 };
  return V.add(e.location, { x: v.x * 0.9, y: up, z: v.z * 0.9 });
};
function face(e, at3) {
  safe(() => e.teleport(e.location, { facingLocation: V.add(at3, { x: 0, y: 1.2, z: 0 }) }));
}
function floorUnder(dim, at3, depth = 14) {
  const hit = safe(() => dim.getBlockFromRay({ x: at3.x, y: at3.y + 1.5, z: at3.z }, { x: 0, y: -1, z: 0 }, { maxDistance: depth, includePassableBlocks: false }));
  return hit ? { x: at3.x, y: hit.block.location.y + 1, z: at3.z } : void 0;
}
function dodging2(p) {
  return safe(() => state(p).invulnUntil > now(), false) ?? false;
}
function say2(e, msg) {
  const who = COURT_BOSS[e.typeId] ?? "Doombot";
  for (const p of watchers(e.dimension, e.location, 56)) safe(() => p.sendMessage(`${VOICE[e.typeId] ?? "\xA77"}${who}:\xA7f "${msg}"`));
}
var QUIPS = {
  "spidey:witch": [
    "The threads of your world are so easy to cut.",
    "I read your ending this morning. It was short.",
    "Hush, little spider. The loom is listening."
  ],
  "spidey:doom": [
    "You swing. Doom ascends.",
    "I have buried better heroes than you, in better worlds.",
    "Every second you resist costs a universe its last sunrise.",
    "Kneel, and I will let you remember their names."
  ],
  "spidey:god_doom": [
    "I wrote the sky you are falling from.",
    "Pray. I will be the one who hears it.",
    "There is no world outside my hand.",
    "You were a footnote. I am striking it out."
  ],
  "spidey:gamma_baron": [
    "LITTLE BUG BRINGS NO TRIBUTE!",
    "Baron's jungle. Baron's rules. SMASHING rules.",
    "Clever once. Angry now. Angry better."
  ],
  "spidey:pharaoh": [
    "We have had this fight nine times. You are improving.",
    "Your past is behind you. So am I.",
    "Sand remembers every footprint, spider."
  ]
};
function quip2(e, b) {
  if (now() < b.quipAt || !QUIPS[e.typeId]) return;
  b.quipAt = now() + 420 + Math.floor(rand(0, 320));
  say2(e, pick(QUIPS[e.typeId]));
}
function blink(e, to, facing) {
  const from = { ...e.location };
  for (const dy of [0, 1, 2]) {
    const ok = safe(() => e.tryTeleport(V.add(to, { x: 0, y: dy, z: 0 }), { facingLocation: V.add(facing, { x: 0, y: 1.2, z: 0 }), checkForBlocks: true }), false);
    if (ok) {
      particle(e.dimension, "spidey:force_burst", V.add(from, { x: 0, y: 1, z: 0 }));
      particle(e.dimension, "spidey:force_burst", chest(e));
      sound(e.dimension, "spidey.teleport", to, 1.2, 0.8);
      return true;
    }
  }
  return false;
}
function warn(dim, at3, fx = "spidey:telegraph", pitch = 1) {
  particle(dim, fx, V.add(at3, { x: 0, y: 0.1, z: 0 }));
  sound(dim, "spidey.sense", at3, 0.7, pitch);
}
function burst(e, at3, r, dmg, push2, lift, tall = 3.2) {
  for (const p of targets(e.dimension, at3, r + 2)) {
    if (Math.hypot(p.location.x - at3.x, p.location.z - at3.z) > r || Math.abs(p.location.y - at3.y) > tall || dodging2(p)) continue;
    hurt2(p, e, dmg);
    knock(p, at3, push2, lift);
  }
}
function bolt(e, from, to, o) {
  const dim = e.dimension;
  let pos = { ...from };
  let dir = V.norm(V.sub(to, from));
  let life = o.life ?? 40;
  const run = system12.runInterval(() => {
    if (--life < 0 || !valid(e)) {
      system12.clearRun(run);
      return;
    }
    if (o.homing && o.at && valid(o.at)) dir = V.norm(V.lerp(dir, V.norm(V.sub(chest(o.at), pos)), o.homing));
    const half = V.mul(dir, o.speed / 2);
    for (let k = 0; k < 2; k++) {
      pos = V.add(pos, half);
      particle(dim, o.trail, pos);
      const hit = targets(dim, V.add(pos, { x: 0, y: -1, z: 0 }), 1.7)[0];
      if (hit && !dodging2(hit) || isSolid(dim, pos)) {
        system12.clearRun(run);
        particle(dim, o.hit, pos);
        sound(dim, o.snd ?? "spidey.heavy_impact", pos, 0.8, 1.4);
        if (hit) {
          hurt2(hit, e, o.dmg);
          knock(hit, V.sub(pos, dir), 0.35, 0.25);
        }
        return;
      }
    }
  }, 1);
}
function beam(e, b, target, o) {
  const dim = e.dimension;
  face(e, target.location);
  anim2(e, b, A_BEAM, o.wind + 16);
  const from = hand(e);
  const dir = V.norm(V.sub(chest(target), from));
  sound(dim, "spidey.sense", from, 1, 0.8);
  for (let i = 0; i < o.wind; i += 3) {
    system12.runTimeout(() => {
      if (!valid(e)) return;
      for (let k = 1; k <= o.len; k += 1.6) particle(dim, "spidey:sense_danger", V.add(from, V.mul(dir, k)));
    }, i);
  }
  system12.runTimeout(() => {
    if (!valid(e)) return;
    sound(dim, "spidey.beam", from, 1.6, 1);
    const done = /* @__PURE__ */ new Set();
    let reach = o.len;
    const wall = safe(() => dim.getBlockFromRay(from, dir, { maxDistance: o.len, includePassableBlocks: false }));
    if (wall) reach = Math.max(1, V.dist(from, V.add(wall.block.location, { x: 0.5, y: 0.5, z: 0.5 })));
    for (let i = 0; i < 10; i++) {
      system12.runTimeout(() => {
        if (!valid(e)) return;
        for (let k = 0.5; k < reach; k += 0.7) particle(dim, o.fx, V.add(from, V.mul(dir, k)));
        if (i % 3 === 0) particle(dim, o.hit, V.add(from, V.mul(dir, reach)));
        for (const p of targets(dim, from, reach + 2)) {
          if (done.has(p.id) || dodging2(p)) continue;
          const rel = V.sub(chest(p), from);
          const along = V.dot(rel, dir);
          if (along < 0 || along > reach) continue;
          if (V.dist(rel, V.mul(dir, along)) > 1.25) continue;
          done.add(p.id);
          hurt2(p, e, o.dmg);
          knock(p, V.sub(p.location, dir), 0.7, 0.35);
        }
      }, i);
    }
  }, o.wind);
}
function rune(e, at3, delay, r, dmg, mark = "spidey:doom_rune", boom = "spidey:force_ring") {
  const dim = e.dimension;
  const g = floorUnder(dim, at3) ?? at3;
  warn(dim, g, mark, 1.1);
  system12.runTimeout(() => {
    if (!valid(e)) return;
    particle(dim, boom, V.add(g, { x: 0, y: 0.15, z: 0 }));
    particle(dim, "spidey:force_burst", V.add(g, { x: 0, y: 1, z: 0 }));
    particle(dim, "spidey:shockwave", g);
    sound(dim, "spidey.heavy_impact", g, 1.1, 0.9);
    burst(e, g, r, dmg, 0.35, 0.6);
  }, delay);
}
function strikeDown(e, at3, delay, dmg, r = 2.2) {
  const dim = e.dimension;
  const g = floorUnder(dim, at3) ?? at3;
  warn(dim, g, "spidey:telegraph", 1.3);
  system12.runTimeout(() => {
    if (!valid(e)) return;
    flashLine(dim, 5, LINE_ZAP, () => ({ at: V.add(g, { x: 0, y: 14, z: 0 }), to: g }), 1);
    particle(dim, "spidey:electric", V.add(g, { x: 0, y: 0.6, z: 0 }));
    particle(dim, "spidey:thunder_spark", V.add(g, { x: 0, y: 0.4, z: 0 }));
    particle(dim, "spidey:shockwave", g);
    sound(dim, "spidey.zap", g, 1.5, 0.9);
    burst(e, g, r, dmg, 0.3, 0.45);
  }, delay);
}
function spawnBot(e, at3) {
  const g = floorUnder(e.dimension, at3) ?? at3;
  const bot = safe(() => e.dimension.spawnEntity("spidey:doombot", g));
  if (!bot) return;
  safe(() => bot.addTag("spidey_minion"));
  particle(e.dimension, "spidey:doom_rune", V.add(g, { x: 0, y: 0.1, z: 0 }));
  particle(e.dimension, "spidey:force_burst", V.add(g, { x: 0, y: 1, z: 0 }));
  sound(e.dimension, "spidey.teleport", g, 1, 1.1);
}
function minions(e) {
  return safe(() => e.dimension.getEntities({ type: "spidey:doombot", location: e.location, maxDistance: 40 }).length, 0) ?? 0;
}
function begin(e, b, r = 44) {
  const t = now();
  b.seen = t;
  if (b.animUntil && t >= b.animUntil) {
    b.animUntil = 0;
    safe(() => e.setProperty("spidey:anim", 0));
  }
  if (t < b.held || safe(() => e.hasTag(SUBDUED), false)) return void 0;
  const p = nearest(e, r);
  if (p) quip2(e, b);
  return p;
}
function tickBot(e) {
  const b = brain3(e);
  const t = now();
  const p = begin(e, b, 36);
  if (b.overload) {
    if (t % 4 === 0) {
      particle(e.dimension, "spidey:doom_spark", chest(e));
      sound(e.dimension, "spidey.sense", e.location, 0.7, 1 + (t - b.overload) / 40);
    }
    if (t - b.overload > 34) {
      const at3 = { ...e.location };
      particle(e.dimension, "spidey:force_ring", V.add(at3, { x: 0, y: 0.2, z: 0 }));
      particle(e.dimension, "spidey:fx_fireball", V.add(at3, { x: 0, y: 1, z: 0 }));
      sound(e.dimension, "random.explode", at3, 1, 1.3);
      burst(e, at3, 3.2, 9, 0.8, 0.4);
      safe(() => e.kill());
    }
    return;
  }
  if (!p) return;
  const dist = V.dist(p.location, e.location);
  if (frac(e) < 0.2 && ready2(b, "overload") && Math.random() < 0.02) {
    b.overload = t;
    anim2(e, b, A_STUN2, 60);
    effect(e, "slowness", 60, 5, false);
    return;
  }
  if (dist < 4.5 && ready2(b, "slam")) {
    use(e, b, "slam", 130, 26);
    face(e, p.location);
    anim2(e, b, A_UPPER2, 12);
    system12.runTimeout(() => {
      if (!valid(e) || !valid(p) || V.dist(p.location, e.location) > 3.4 || dodging2(p)) return;
      hurt2(p, e, 7);
      knock(p, e.location, 0.5, 0.35);
      particle(e.dimension, "spidey:impact_flash", chest(p));
      sound(e.dimension, "spidey.punch", p.location, 1, 0.8);
    }, 6);
  } else if (dist > 6 && dist < 26 && ready2(b, "bolt")) {
    use(e, b, "bolt", 90, 24);
    face(e, p.location);
    anim2(e, b, A_AIM2, 18);
    particle(e.dimension, "spidey:doom_spark", hand(e));
    system12.runTimeout(() => {
      if (!valid(e) || !valid(p)) return;
      sound(e.dimension, "spidey.force", e.location, 0.9, 1.5);
      bolt(e, hand(e), chest(p), { speed: 1.3, dmg: 6, trail: "spidey:doom_bolt", hit: "spidey:force_burst" });
    }, 9);
  } else if (dist > 9 && ready2(b, "jet")) {
    use(e, b, "jet", 180, 22);
    face(e, p.location);
    anim2(e, b, A_LUNGE3, 16);
    const to = V.norm(V.sub(p.location, e.location));
    safe(() => e.applyImpulse({ x: to.x * 1.3, y: 0.55, z: to.z * 1.3 }));
    particle(e.dimension, "spidey:ember", e.location);
    sound(e.dimension, "spidey.whoosh", e.location, 1, 0.7);
  }
}
function tickWitch(e) {
  const b = brain3(e);
  const p = begin(e, b);
  if (!p) return;
  const t = now();
  const dist = V.dist(p.location, e.location);
  if (!b.phase && frac(e) < 0.5) {
    b.phase = 1;
    b.busy = t + 40;
    anim2(e, b, A_LEVITATE, 40);
    particle(e.dimension, "spidey:shockwave_dark", e.location);
    sound(e.dimension, "spidey.rift", e.location, 1.6, 0.6);
    say2(e, "Enough reading. Let me show you the last page.");
    for (const a of [0, 2.1, 4.2]) spawnBot(e, V.add(e.location, { x: Math.cos(a) * 4, y: 0, z: Math.sin(a) * 4 }));
    return;
  }
  if (dist < 5 && ready2(b, "blink")) {
    use(e, b, "blink", 110, 14);
    const a = rand(0, Math.PI * 2);
    const to = floorUnder(e.dimension, V.add(p.location, { x: Math.cos(a) * 11, y: 1, z: Math.sin(a) * 11 }));
    if (to) blink(e, to, p.location);
    return;
  }
  if (ready2(b, "volley") && dist < 30) {
    use(e, b, "volley", 110, 40);
    face(e, p.location);
    anim2(e, b, A_CAST, 34);
    sound(e.dimension, "spidey.echo", e.location, 1, 0.6);
    const n = b.phase ? 5 : 3;
    for (let i = 0; i < n; i++) {
      system12.runTimeout(() => {
        if (!valid(e) || !valid(p)) return;
        const a = i / n * Math.PI * 2;
        const from = V.add(e.location, { x: Math.cos(a) * 1.4, y: 2.2 + Math.sin(a) * 0.6, z: Math.sin(a) * 1.4 });
        bolt(e, from, chest(p), { speed: 0.75, dmg: 6, homing: 0.14, at: p, trail: "spidey:rift_spark", hit: "spidey:hit_spark_dark", life: 60 });
      }, 8 + i * 6);
    }
    return;
  }
  if (ready2(b, "curse")) {
    use(e, b, "curse", 190, 34);
    face(e, p.location);
    anim2(e, b, A_POINT, 24);
    const c = { ...p.location };
    rune(e, c, 26, 2.6, 9);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      rune(e, V.add(c, { x: Math.cos(a) * 4.6, y: 0, z: Math.sin(a) * 4.6 }), 40, 2, 7);
    }
    return;
  }
  if (ready2(b, "stop") && frac(e) < 0.8) {
    use(e, b, "stop", 340, 70);
    anim2(e, b, A_CAST, 60);
    say2(e, "Give me a little of your time. You won't miss it.");
    const hp0 = healthOf(e)?.currentValue ?? 0;
    for (let i = 0; i < 12; i++) {
      system12.runTimeout(() => {
        if (!valid(e) || !valid(p) || V.dist(p.location, e.location) > 14) return;
        const hp = healthOf(e);
        if (!hp || hp.currentValue < hp0 - 1 - i * 5) return;
        const from = chest(p), to = hand(e);
        for (let k = 0; k <= 8; k++) particle(e.dimension, "spidey:siphon_beam", V.lerp(from, to, k / 8));
        hurt2(p, e, 1.5);
        safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 5)));
      }, 10 + i * 5);
    }
  }
}
function raiseShield(e, b, hits, ticks) {
  b.shield = hits;
  b.shieldUntil = now() + ticks;
  sound(e.dimension, "spidey.force", e.location, 1.4, 0.7);
  particle(e.dimension, "spidey:force_burst", chest(e));
}
function onCourtHurt(e, attacker, amount) {
  const b = brain3(e);
  if (attacker?.typeId !== "minecraft:player") return;
  if (b.shield > 0) {
    const hp = healthOf(e);
    if (hp && hp.currentValue > 0) safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount)));
    b.shield--;
    particle(e.dimension, "spidey:force_burst", chest(e));
    sound(e.dimension, "spidey.force", e.location, 0.8, 1.6);
    if (b.shield <= 0) {
      b.shieldUntil = 0;
      b.busy = now() + 60;
      anim2(e, b, A_STUN2, 55);
      effect(e, "slowness", 55, 6, false);
      particle(e.dimension, "spidey:force_ring", V.add(e.location, { x: 0, y: 0.3, z: 0 }));
      particle(e.dimension, "spidey:cosmic_spark", chest(e));
      sound(e.dimension, "spidey.shield_break", e.location, 1.6, 1);
      safe(() => attacker.onScreenDisplay.setTitle(" ", { subtitle: "\xA7aShield shattered!", fadeInDuration: 0, stayDuration: 24, fadeOutDuration: 8 }));
    }
    return;
  }
  if (e.typeId === "spidey:gamma_baron") b.next.clap = Math.min(b.next.clap ?? 0, now() + 40);
}
function tickDoom(e) {
  const b = brain3(e);
  const god = e.typeId === "spidey:god_doom";
  const p = begin(e, b, 54);
  const t = now();
  if (b.shield > 0) {
    if (t > b.shieldUntil) b.shield = 0;
    else if (t % 6 === 0) particle(e.dimension, "spidey:force_burst", chest(e));
  }
  if (!p) return;
  const dist = V.dist(p.location, e.location);
  const k = god ? 1.25 : 1;
  const f = frac(e);
  const want = f < 0.33 ? 2 : f < 0.66 ? 1 : 0;
  if (want > b.phase) {
    b.phase = want;
    b.busy = t + 50;
    anim2(e, b, A_LEVITATE, 46);
    particle(e.dimension, "spidey:force_ring", V.add(e.location, { x: 0, y: 0.2, z: 0 }));
    particle(e.dimension, god ? "spidey:cosmic_nova" : "spidey:shockwave", e.location);
    sound(e.dimension, "spidey.rumble", e.location, 1.8, 0.7);
    burst(e, e.location, 6, 6, 1.3, 0.5);
    raiseShield(e, b, god ? 8 : 6, 260);
    say2(e, god ? want === 1 ? "You break a shield. I will break the idea of you." : "NO. I held eight worlds together with these hands. I will NOT let go!" : want === 1 ? "Good. A lesser insect would already be dust." : "You think you are saving them? I am the only one who can!");
    return;
  }
  if (dist < 4.2 && ready2(b, "slam")) {
    use(e, b, "slam", 90, 36);
    face(e, p.location);
    [[A_UPPER2, 4, 7], [A_LUNGE3, 13, 7], [A_THROW3, 24, 11]].forEach(([a, at3, dmg], i) => system12.runTimeout(() => {
      if (!valid(e) || !valid(p)) return;
      face(e, p.location);
      anim2(e, b, a, 10);
      if (V.dist(p.location, e.location) > 3.9 || dodging2(p)) return;
      hurt2(p, e, dmg * k);
      knock(p, e.location, i === 2 ? 1.3 : 0.15, i === 2 ? 0.45 : 0.08);
      particle(e.dimension, i === 2 ? "spidey:force_burst" : "spidey:impact_flash", chest(p));
      sound(e.dimension, i === 2 ? "spidey.force" : "spidey.punch", p.location, 1.1, 0.8);
    }, at3));
    return;
  }
  if (god && ready2(b, "wave") && dist < 24) {
    use(e, b, "wave", 230, 50);
    anim2(e, b, A_HAMMER, 26);
    warn(e.dimension, e.location, "spidey:telegraph", 0.8);
    system12.runTimeout(() => {
      if (!valid(e)) return;
      const c = { ...e.location };
      sound(e.dimension, "spidey.heavy_impact", c, 2, 0.5);
      const done = /* @__PURE__ */ new Set();
      for (let i = 1; i <= 16; i++) {
        system12.runTimeout(() => {
          if (!valid(e)) return;
          const r = i * 1.3;
          const many = Math.min(26, 6 + i * 2);
          for (let q = 0; q < many; q++) {
            const a = q / many * Math.PI * 2 + i;
            particle(e.dimension, "spidey:doom_spark", { x: c.x + Math.cos(a) * r, y: c.y + 0.4, z: c.z + Math.sin(a) * r });
          }
          for (const q of targets(e.dimension, c, r + 2)) {
            const d = Math.hypot(q.location.x - c.x, q.location.z - c.z);
            if (done.has(q.id) || Math.abs(d - r) > 1.2 || q.location.y - c.y > 1.1 || dodging2(q)) continue;
            done.add(q.id);
            hurt2(q, e, 14);
            setVelocity(q, { x: 0, y: 0.8, z: 0 });
          }
        }, i * 2);
      }
    }, 18);
    return;
  }
  if (god && b.phase >= 1 && ready2(b, "stop")) {
    use(e, b, "stop", 380, 74);
    anim2(e, b, A_REGAL, 60);
    say2(e, "Stop.");
    sound(e.dimension, "spidey.echo", e.location, 1.6, 0.4);
    for (const q of targets(e.dimension, e.location, 30)) {
      effect(q, "slowness", 34, 3, false);
      safe(() => q.camera.fade({ fadeColor: { red: 0.5, green: 1, blue: 0.75 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.05, fadeOutTime: 0.8 } }));
    }
    const spots = Array.from({ length: 9 }, (_, i) => {
      const a = i / 9 * Math.PI * 2;
      return V.add(p.location, { x: Math.cos(a) * 7, y: 3.2, z: Math.sin(a) * 7 });
    });
    for (let i = 0; i < 34; i += 3) system12.runTimeout(() => valid(e) && spots.forEach((s) => particle(e.dimension, "spidey:doom_bolt", s)), i);
    system12.runTimeout(() => {
      if (!valid(e) || !valid(p)) return;
      sound(e.dimension, "spidey.force", p.location, 1.4, 0.9);
      const aim = chest(p);
      for (const s of spots) bolt(e, s, aim, { speed: 1.1, dmg: 6, trail: "spidey:doom_bolt", hit: "spidey:force_burst", life: 16 });
    }, 38);
    return;
  }
  if (ready2(b, "volley") && dist > 4) {
    use(e, b, "volley", 95, 34);
    face(e, p.location);
    anim2(e, b, A_CAST, 30);
    const n = 3 + b.phase + (god ? 1 : 0);
    for (let i = 0; i < n; i++) {
      system12.runTimeout(() => {
        if (!valid(e) || !valid(p)) return;
        face(e, p.location);
        sound(e.dimension, "spidey.force", e.location, 1, 1.2 + i * 0.08);
        const v = safe(() => p.getVelocity()) ?? V.zero();
        const aim = V.add(chest(p), V.mul(v, i % 2 ? dist / 1.5 : 0));
        bolt(e, hand(e), aim, { speed: 1.5, dmg: 7 * k, homing: 0.03, at: p, trail: "spidey:doom_bolt", hit: "spidey:force_burst" });
      }, 8 + i * 5);
    }
    return;
  }
  if (ready2(b, "runes")) {
    use(e, b, "runes", 170, 40);
    anim2(e, b, A_POINT, 26);
    for (let i = 0; i < 3 + b.phase; i++) system12.runTimeout(() => valid(e) && valid(p) && rune(e, p.location, 22, 2.6, 10 * k), i * 13);
    return;
  }
  if (b.phase >= 1 && ready2(b, "beam") && dist > 6) {
    use(e, b, "beam", 200, 48);
    beam(e, b, p, { len: 30, wind: 22, dmg: 15 * k, fx: "spidey:siphon_beam", hit: "spidey:force_burst" });
    return;
  }
  if (ready2(b, "blink") && dist > 13) {
    use(e, b, "blink", 150, 22);
    const back = V.norm(V.sub(p.location, e.location));
    const to = floorUnder(e.dimension, V.add(p.location, V.add(V.mul({ x: back.x, y: 0, z: back.z }, 2.6), { x: 0, y: 1, z: 0 })));
    if (to && blink(e, to, p.location)) {
      warn(e.dimension, to, "spidey:telegraph", 1.5);
      b.next.slam = 0;
    }
    return;
  }
  if (!god && b.phase >= 1 && ready2(b, "summon") && minions(e) < 2) {
    use(e, b, "summon", 420, 40);
    anim2(e, b, A_REGAL, 34);
    say2(e, "To me.");
    for (const s of [-1, 1]) spawnBot(e, V.add(e.location, { x: s * 4, y: 0, z: 2 }));
    return;
  }
  if (god && b.phase >= 1 && ready2(b, "storm")) {
    use(e, b, "storm", 260, 60);
    anim2(e, b, A_LEVITATE, 54);
    for (let i = 0; i < 9 + b.phase * 3; i++) {
      system12.runTimeout(() => {
        if (!valid(e) || !valid(p)) return;
        const at3 = i % 3 === 0 ? p.location : V.add(p.location, { x: rand(-8, 8), y: 0, z: rand(-8, 8) });
        strikeDown(e, at3, 20, 9 * k, 2.1);
      }, 6 + i * 5);
    }
  }
}
function tickGuard(e) {
  const b = brain3(e);
  const p = begin(e, b, 34);
  if (!p) return;
  const dist = V.dist(p.location, e.location);
  if (dist < 5 && ready2(b, "slam")) {
    use(e, b, "slam", 120, 32);
    face(e, p.location);
    anim2(e, b, A_HAMMER, 24);
    const at3 = V.add(e.location, V.mul(V.norm(V.sub(p.location, e.location)), 1.8));
    warn(e.dimension, floorUnder(e.dimension, at3) ?? at3);
    system12.runTimeout(() => {
      if (!valid(e)) return;
      const g = floorUnder(e.dimension, at3) ?? at3;
      particle(e.dimension, "spidey:shockwave", g);
      particle(e.dimension, "spidey:thunder_spark", V.add(g, { x: 0, y: 0.5, z: 0 }));
      sound(e.dimension, "spidey.heavy_impact", g, 1.4, 0.8);
      burst(e, g, 3, 10, 0.7, 0.5);
    }, 15);
  } else if (dist > 6 && ready2(b, "storm")) {
    use(e, b, "storm", 200, 34);
    face(e, p.location);
    anim2(e, b, A_POINT, 24);
    for (let i = 0; i < 3; i++) system12.runTimeout(() => valid(e) && valid(p) && strikeDown(e, p.location, 18, 8), i * 10);
  } else if (dist > 7 && ready2(b, "charge")) {
    use(e, b, "charge", 170, 26);
    face(e, p.location);
    anim2(e, b, A_LUNGE3, 18);
    const to = V.norm(V.sub(p.location, e.location));
    safe(() => e.applyImpulse({ x: to.x * 1.5, y: 0.3, z: to.z * 1.5 }));
    sound(e.dimension, "spidey.zap", e.location, 1, 0.7);
    system12.runTimeout(() => valid(e) && burst(e, e.location, 2.6, 8, 0.9, 0.35), 9);
  }
}
function tickBaron(e) {
  const b = brain3(e);
  const t = now();
  const p = begin(e, b);
  if (b.leaping && t - b.leaping > 8 && safe(() => e.isOnGround, true)) {
    b.leaping = 0;
    anim2(e, b, A_SLAM, 12);
    particle(e.dimension, "spidey:shockwave", e.location);
    particle(e.dimension, "spidey:gamma_ring", V.add(e.location, { x: 0, y: 0.2, z: 0 }));
    particle(e.dimension, "spidey:gamma_spark", e.location);
    sound(e.dimension, "spidey.heavy_impact", e.location, 2, 0.6);
    for (const q of watchers(e.dimension, e.location, 18)) cmd(q, "camerashake add @s 0.4 0.35 positional");
    burst(e, e.location, 4.6, 13, 0.9, 0.65);
  }
  if (!p) return;
  const dist = V.dist(p.location, e.location);
  if (!b.phase && frac(e) < 0.5) {
    b.phase = 1;
    b.busy = t + 50;
    anim2(e, b, A_ROAR2, 46);
    say2(e, "BARON. IS. ANGRY.");
    sound(e.dimension, "spidey.roar", e.location, 2, 0.6);
    particle(e.dimension, "spidey:gamma_ring", V.add(e.location, { x: 0, y: 0.2, z: 0 }));
    effect(e, "speed", 1200, 1, false);
    return;
  }
  if (dist < 6 && ready2(b, "clap")) {
    use(e, b, "clap", 140, 30);
    face(e, p.location);
    anim2(e, b, A_CRUSH, 22);
    system12.runTimeout(() => {
      if (!valid(e)) return;
      const v = e.getViewDirection();
      sound(e.dimension, "spidey.heavy_impact", e.location, 2, 1.2);
      for (let i = 2; i < 10; i += 2) particle(e.dimension, "spidey:gamma_ring", V.add(e.location, { x: v.x * i, y: 0.4, z: v.z * i }));
      for (const q of targets(e.dimension, e.location, 10)) {
        const to = V.norm(V.sub(q.location, e.location));
        if (V.dot(to, V.norm({ x: v.x, y: 0, z: v.z })) < 0.45 || dodging2(q)) continue;
        hurt2(q, e, 10);
        knock(q, e.location, 1.7, 0.6);
      }
    }, 13);
    return;
  }
  if (dist > 7 && ready2(b, "boulder")) {
    use(e, b, "boulder", 130, 36);
    face(e, p.location);
    anim2(e, b, A_THROW3, 26);
    const n = b.phase ? 3 : 1;
    for (let i = 0; i < n; i++) {
      system12.runTimeout(() => {
        if (!valid(e) || !valid(p)) return;
        const from = V.add(e.location, { x: 0, y: 3.4, z: 0 });
        const land = floorUnder(e.dimension, V.add(p.location, { x: rand(-1, 1) * i, y: 0, z: rand(-1, 1) * i })) ?? { ...p.location };
        warn(e.dimension, land);
        for (let s = 0; s <= 16; s++) {
          system12.runTimeout(() => {
            if (!valid(e)) return;
            const q = V.lerp(from, land, s / 16);
            q.y += Math.sin(s / 16 * Math.PI) * 4;
            particle(e.dimension, "spidey:fx_chips", q);
            particle(e.dimension, "spidey:gamma_spark", q);
            if (s < 16) return;
            particle(e.dimension, "spidey:shockwave", land);
            sound(e.dimension, "spidey.heavy_impact", land, 1.6, 0.7);
            burst(e, land, 3, 11, 0.6, 0.5);
          }, s);
        }
      }, 12 + i * 9);
    }
    return;
  }
  if (dist > 5 && ready2(b, "charge")) {
    use(e, b, "charge", 120, 34);
    face(e, p.location);
    anim2(e, b, A_LEAP, 30);
    const to = V.sub(p.location, e.location);
    const h = Math.hypot(to.x, to.z) || 1;
    const sp = Math.min(1.7, h / 8);
    warn(e.dimension, p.location, "spidey:telegraph", 0.9);
    safe(() => e.applyImpulse({ x: to.x / h * sp, y: 0.85, z: to.z / h * sp }));
    b.leaping = t;
  }
}
function tickPharaoh(e) {
  const b = brain3(e);
  const t = now();
  const p = begin(e, b);
  const hp = healthOf(e);
  if (hp && t % 20 === 0) {
    b.hist.push(hp.currentValue);
    if (b.hist.length > 9) b.hist.shift();
  }
  if (!p) return;
  const dist = V.dist(p.location, e.location);
  if (hp && b.rewound < 2 && frac(e) < (b.rewound ? 0.3 : 0.6) && t >= b.busy) {
    b.rewound++;
    b.phase = 1;
    b.busy = t + 60;
    anim2(e, b, A_REGAL, 56);
    raiseShield(e, b, 4, 50);
    say2(e, b.rewound === 1 ? "That did not happen." : "Neither did that.");
    sound(e.dimension, "spidey.echo", e.location, 1.8, 0.5);
    const goal = Math.min(hp.effectiveMax, Math.max(...b.hist, hp.currentValue));
    for (let i = 0; i < 9; i++) system12.runTimeout(() => valid(e) && particle(e.dimension, "spidey:time_rune", V.add(e.location, { x: 0, y: 0.2 + i * 0.25, z: 0 })), i * 5);
    system12.runTimeout(() => {
      if (!valid(e)) return;
      if (b.shield <= 0) {
        say2(e, "My... my sand...!");
        return;
      }
      b.shield = 0;
      const h = healthOf(e);
      if (h) safe(() => h.setCurrentValue(Math.min(goal, h.currentValue + 110)));
      particle(e.dimension, "spidey:time_sand", chest(e));
    }, 50);
    return;
  }
  if (ready2(b, "sand") && dist < 26) {
    use(e, b, "sand", 200, 30);
    face(e, p.location);
    anim2(e, b, A_HAMMER, 24);
    const c = floorUnder(e.dimension, p.location) ?? { ...p.location };
    particle(e.dimension, "spidey:time_rune", V.add(c, { x: 0, y: 0.1, z: 0 }));
    sound(e.dimension, "spidey.sense", c, 1, 0.6);
    for (let i = 0; i < 9; i++) {
      system12.runTimeout(() => {
        if (!valid(e)) return;
        particle(e.dimension, "spidey:time_rune", V.add(c, { x: 0, y: 0.1, z: 0 }));
        particle(e.dimension, "spidey:time_sand", V.add(c, { x: rand(-3, 3), y: 0.4, z: rand(-3, 3) }));
        for (const q of targets(e.dimension, c, 4.4)) effect(q, "slowness", 10, 2, false);
        if (i === 8) {
          particle(e.dimension, "spidey:shockwave", c);
          sound(e.dimension, "spidey.heavy_impact", c, 1.4, 1.2);
          burst(e, c, 4.4, 11, 0.5, 0.6);
        }
      }, 8 + i * 5);
    }
    return;
  }
  if (ready2(b, "beam") && dist > 5) {
    use(e, b, "beam", 150, 44);
    beam(e, b, p, { len: 28, wind: b.phase ? 16 : 22, dmg: 12, fx: "spidey:time_sand", hit: "spidey:hit_spark" });
    return;
  }
  if (ready2(b, "blink")) {
    use(e, b, "blink", 130, 26);
    const v = safe(() => p.getViewDirection()) ?? { x: 0, y: 0, z: 1 };
    const to = floorUnder(e.dimension, V.add(p.location, { x: -v.x * 2.4, y: 1, z: -v.z * 2.4 }));
    if (to && blink(e, to, p.location)) {
      anim2(e, b, A_UPPER2, 18);
      system12.runTimeout(() => {
        if (!valid(e) || !valid(p) || V.dist(p.location, e.location) > 3.6 || dodging2(p)) return;
        hurt2(p, e, 10);
        knock(p, e.location, 0.7, 0.4);
        particle(e.dimension, "spidey:katana_slash", chest(p));
      }, 12);
    }
  }
}
var TICK = {
  "spidey:doombot": tickBot,
  "spidey:witch": tickWitch,
  "spidey:doom": tickDoom,
  "spidey:god_doom": tickDoom,
  "spidey:thunder_guard": tickGuard,
  "spidey:gamma_baron": tickBaron,
  "spidey:pharaoh": tickPharaoh
};
function tickCourt() {
  for (const id of ["overworld", CITY_DIM, BATTLE_DIM]) {
    const dim = safe(() => world4.getDimension(id));
    if (!dim) continue;
    for (const e of safe(() => dim.getEntities({ families: ["spidey_doom"] }), []) ?? []) {
      try {
        TICK[e.typeId]?.(e);
      } catch (err) {
        console.warn(`[spidey] ${e.typeId} brain error: ${err}`);
      }
    }
  }
}
var slots = /* @__PURE__ */ new Map();
function keepBoss(key, dim, type, home, o) {
  let s = slots.get(key);
  if (!s) {
    s = { type, gone: 0, next: 0 };
    slots.set(key, s);
  }
  const t = now();
  const list = safe(() => dim.getEntities({ type, location: home, maxDistance: 120 }), []) ?? [];
  const e = list[0];
  for (const extra of list.slice(1)) safe(() => extra.remove());
  const inside = o.hunters.filter((p) => valid(p) && p.dimension.id === dim.id && V.dist(p.location, home) < o.leash + 14);
  if (!e) {
    if (t < s.next || !inside.some((p) => V.dist(p.location, home) < o.near)) return void 0;
    const spot = floorUnder(dim, V.add(home, { x: 0, y: 1, z: 0 })) ?? home;
    const fresh = safe(() => dim.spawnEntity(type, spot));
    if (!fresh) return void 0;
    s.next = t + 60;
    s.gone = 0;
    const first = !s.id;
    s.id = fresh.id;
    safe(() => fresh.addTag("spidey_story"));
    o.arrive(fresh, first);
    return fresh;
  }
  const l = e.location;
  if (Math.hypot(l.x - home.x, l.z - home.z) > o.leash || l.y < home.y - 12) {
    const back = floorUnder(dim, V.add(home, { x: 0, y: 1, z: 0 })) ?? home;
    particle(dim, "spidey:force_burst", V.add(l, { x: 0, y: 1, z: 0 }));
    safe(() => e.teleport(back));
    particle(dim, "spidey:force_burst", V.add(back, { x: 0, y: 1, z: 0 }));
  }
  if (inside.length) s.gone = 0;
  else if (!s.gone) s.gone = t;
  else if (t - s.gone > 160) {
    s.gone = 0;
    safe(() => e.remove());
  }
  return e;
}
function clearSlot(key) {
  slots.delete(key);
}

// src/incursion.ts
import {
  BlockPermutation,
  BlockVolume,
  system as system13,
  world as world5
} from "@minecraft/server";
var ORIGIN = { x: 0, y: 100, z: 0 };
var END = CITY_DIM;
var CITY_VERSION = 6;
var INFO = cityInfo();
var toWorld = (v) => ({ x: ORIGIN.x + v.x, y: ORIGIN.y + v.y, z: ORIGIN.z + v.z });
function endDim() {
  return world5.getDimension(CITY_DIM);
}
function inCity(p) {
  if (p.dimension.id !== END) return false;
  const l = p.location;
  return l.x > ORIGIN.x - 60 && l.x < ORIGIN.x + SIZE + 60 && l.z > ORIGIN.z - 60 && l.z < ORIGIN.z + SIZE + 60;
}
var building = false;
var buildPct = 0;
var waiting = [];
function arenaInfo() {
  const core = theCore();
  const g = guardians().map((e) => `${e.typeId.slice(7)} hp=${Math.round(safe(() => e.getComponent("minecraft:health")?.currentValue, 0) ?? 0)} at ${Math.round(e.location.x)},${Math.round(e.location.y)},${Math.round(e.location.z)}`);
  const w = wdata();
  return `stage=${arenaStage()} dp=${w.dpBeaten} wv=${w.wvBeaten} coreGone=${w.coreDestroyed} v2=${w.arenaV2} core=${core ? `shield:${safe(() => core.getProperty("spidey:shield"))}` : "none"} guardians=[${g.join("; ")}] cores=${safe(() => endDim().getEntities({ type: "spidey:incursion_core" }).length, -1)}`;
}
function cityStatus() {
  if (building) return `forming ${Math.round(buildPct * 100)}%`;
  return wdata().cityBuilt ? "stable" : "not yet formed";
}
var solid = /* @__PURE__ */ new Map();
function placed(block) {
  let b = solid.get(block);
  if (b === void 0) {
    b = block.endsWith("_leaves") ? safe(() => BlockPermutation.resolve(block, { persistent_bit: true })) ?? block : block;
    solid.set(block, b);
  }
  return b;
}
var WorldSink = class {
  constructor(dim, o = ORIGIN) {
    this.dim = dim;
    this.o = o;
    this.failures = 0;
  }
  at(v) {
    return { x: this.o.x + v.x, y: this.o.y + v.y, z: this.o.z + v.z };
  }
  fill(x0, y0, z0, x1, y1, z1, block) {
    const ax = Math.max(0, Math.min(x0, x1)), bx = Math.min(SIZE - 1, Math.max(x0, x1));
    const ay = Math.min(y0, y1), by = Math.min(Math.max(y0, y1), 255 - this.o.y);
    const az = Math.max(0, Math.min(z0, z1)), bz = Math.min(SIZE - 1, Math.max(z0, z1));
    if (ax > bx || az > bz || ay > by) return;
    const dx = bx - ax + 1, dz = bz - az + 1;
    const layers = Math.max(1, Math.floor(32768 / (dx * dz)));
    for (let y = ay; y <= by; y += layers) {
      const yy = Math.min(by, y + layers - 1);
      try {
        this.dim.fillBlocks(
          new BlockVolume(this.at({ x: ax, y, z: az }), this.at({ x: bx, y: yy, z: bz })),
          placed(block),
          { ignoreChunkBoundErrors: true }
        );
      } catch (e) {
        this.failures++;
        if (this.failures < 5) console.warn(`[spidey] fill ${block} failed: ${e}`);
      }
    }
  }
  set(x, y, z, block) {
    if (x < 0 || z < 0 || x >= SIZE || z >= SIZE || y > 255 - this.o.y) return;
    try {
      const b = placed(block);
      if (typeof b === "string") this.dim.setBlockType(this.at({ x, y, z }), b);
      else this.dim.setBlockPermutation(this.at({ x, y, z }), b);
    } catch (e) {
      this.failures++;
      if (this.failures < 5) console.warn(`[spidey] set ${block} failed: ${e}`);
    }
  }
};
function areaLoaded(dim, o = ORIGIN) {
  for (const [x, z] of [[0, 0], [SIZE - 1, 0], [0, SIZE - 1], [SIZE - 1, SIZE - 1], [80, 80]]) {
    if (!safe(() => dim.isChunkLoaded({ x: o.x + x, y: o.y, z: o.z + z }), false)) return false;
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
  const dim = endDim();
  cmd(dim, `tickingarea add ${ORIGIN.x} ${ORIGIN.y} ${ORIGIN.z} ${ORIGIN.x + SIZE - 1} ${ORIGIN.y} ${ORIGIN.z + SIZE - 1} spidey_city true`);
  let waited = 0;
  const poll = system13.runInterval(() => {
    waited++;
    if (!areaLoaded(dim) && waited < 60) return;
    system13.clearRun(poll);
    console.warn(`[spidey] city chunks ready after ${waited}s (loaded=${areaLoaded(dim)})`);
    system13.runJob(job(dim));
  }, 20);
}
function* job(dim) {
  const sink = new WorldSink(dim);
  const t0 = Date.now();
  if (wdata().cityVersion >= 3) {
    for (let y = 255 - ORIGIN.y; y >= -30; y--) {
      sink.fill(0, y, 0, SIZE - 1, y, SIZE - 1, "minecraft:air");
      if (y % 3 === 0) yield;
    }
  }
  for (const pct2 of generateCity(sink)) {
    buildPct = pct2;
    yield;
  }
  console.warn(`[spidey] city generated in ${Date.now() - t0} ms with ${sink.failures} failures`);
  building = false;
  const w = wdata();
  w.cityBuilt = true;
  w.cityVersion = CITY_VERSION;
  wsave();
  system13.runTimeout(() => {
    ensureCityEntities();
    const cbs = waiting.splice(0);
    for (const cb of cbs) safe(cb);
  }, 5);
}
function findNear(type, at3, r) {
  return safe(() => endDim().getEntities({ type, location: at3, maxDistance: r }), []) ?? [];
}
function ensure(type, rel, r = 4) {
  const at3 = toWorld(rel);
  const have = findNear(type, at3, r);
  if (have.length) {
    for (const extra of have.slice(1)) safe(() => extra.remove());
    return have[0];
  }
  return safe(() => endDim().spawnEntity(type, at3));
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
  migrateArena();
  if (!wdata().coreDestroyed) syncCore(ensure("spidey:incursion_core", INFO.core, 12));
}
var fogged = /* @__PURE__ */ new Set();
var travelCooldown = /* @__PURE__ */ new Map();
function holdTravel(p, ticks) {
  travelCooldown.set(p.id, system13.currentTick + ticks);
}
var riftComing = /* @__PURE__ */ new Set();
function beginIncursionSaga(p) {
  tell(p, `\xA7fThe sky over you \xA7ccracks like glass\xA7f. Spider-OS: "Two universes are touching. Stay back." \xA77(You won't.)`);
  sound(p.dimension, "spidey.rumble", p.location, 1.5, 0.6);
  if (!wdata().cityBuilt) actionbar(p, "\xA75The other universe is bleeding through...");
  if (riftComing.has(p.id)) return;
  riftComing.add(p.id);
  buildCity(() => {
    riftComing.delete(p.id);
    const pl = world5.getEntity(p.id);
    if (valid(pl)) openRiftNear(pl);
  });
}
var doors = /* @__PURE__ */ new Map();
function onRiftTo(to, enter) {
  doors.set(to, enter);
}
function openRiftNear(p, to, head2 = "\xA75\xA7lINCURSION", sub = "\xA7fA rift has opened. Step through.") {
  const f = yawDir(p.getRotation().y);
  const at3 = { x: p.location.x + f.x * 7, y: p.location.y + 0.2, z: p.location.z + f.z * 7 };
  const r = safe(() => p.dimension.spawnEntity("spidey:incursion_rift", at3));
  if (!r) return;
  safe(() => r.setDynamicProperty("spidey:expire", Date.now() + 18e4));
  if (to) safe(() => r.setDynamicProperty("spidey:to", to));
  safe(() => r.setRotation({ x: 0, y: p.getRotation().y + 180 }));
  sound(p.dimension, "spidey.rift", at3, 2, 1);
  particle(p.dimension, "spidey:rift_spark", V.add(at3, { x: 0, y: 1.5, z: 0 }));
  title(p, head2, sub, 60);
}
function enterCity(p) {
  const w = wdata();
  const outdated = w.cityBuilt && w.cityVersion !== CITY_VERSION && !players().some((q) => inCity(q));
  if (!w.cityBuilt || outdated || building) {
    actionbar(p, `\xA75The rift is still stabilising... ${cityStatus()}`);
    buildCity();
    return;
  }
  const d = data(p);
  if (!inCity(p)) {
    d.home = { x: p.location.x, y: p.location.y, z: p.location.z, dim: p.dimension.id };
    save(p);
  }
  travelCooldown.set(p.id, system13.currentTick + 80);
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.4, holdTime: 0.9, fadeOutTime: 1.2 }, fadeColor: { red: 0.9, green: 0.45, blue: 0.1 } }));
  sound(p.dimension, "spidey.teleport", p.location, 1.5, 0.8);
  system13.runTimeout(() => {
    if (!valid(p)) return;
    const arrival = toWorld(INFO.arrival);
    safe(() => p.teleport(arrival, { dimension: endDim(), rotation: { x: 0, y: INFO.arrivalYaw } }));
    system13.runTimeout(() => {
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
    tell(p, "\xA7fThis is \xA7cEarth-96283\xA7f \u2014 or what's left of it. Another Earth hangs in the sky. " + (d.saga === 4 ? "Find the \xA7bEcho Fragments\xA7f, then the \xA7dIncursion Core\xA7f." : d.saga === 6 ? "Get to the \xA7acrater arena\xA7f: that's where the heart is." : "The rift on the bridge leads home."));
  });
}
function exitCity(p) {
  const d = data(p);
  travelCooldown.set(p.id, system13.currentTick + 80);
  const home = d.home;
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.4, holdTime: 0.6, fadeOutTime: 1 }, fadeColor: { red: 1, green: 1, blue: 1 } }));
  sound(p.dimension, "spidey.teleport", p.location, 1.5, 1.2);
  system13.runTimeout(() => {
    if (!valid(p)) return;
    removeFog(p);
    stopMusic(p);
    if (home) {
      safe(() => p.teleport({ x: home.x, y: home.y + 0.2, z: home.z }, { dimension: world5.getDimension(home.dim) }));
    } else {
      const sp = safe(() => p.getSpawnPoint());
      const ow2 = world5.getDimension("overworld");
      const ds = world5.getDefaultSpawnLocation();
      if (sp) safe(() => p.teleport(sp, { dimension: sp.dimension }));
      else {
        safe(() => p.addEffect("slow_falling", 600, { showParticles: false }));
        safe(() => p.teleport({ x: ds.x + 0.5, y: Math.min(ds.y, 200), z: ds.z + 0.5 }, { dimension: ow2 }));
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
  const now4 = Date.now();
  for (const dimId of ["overworld", "nether", "the_end", CITY_DIM, BATTLE_DIM]) {
    const dim = world5.getDimension(dimId);
    const rifts = safe(() => dim.getEntities({ type: "spidey:incursion_rift" }), []) ?? [];
    for (const r of rifts) {
      const exp = safe(() => r.getDynamicProperty("spidey:expire"));
      if (exp && now4 > exp) {
        particle(dim, "spidey:rift_spark", V.add(r.location, { x: 0, y: 1.5, z: 0 }));
        safe(() => r.remove());
        continue;
      }
      const center3 = V.add(r.location, { x: 0, y: 1.6, z: 0 });
      particle(dim, "spidey:vortex", center3);
      if (system13.currentTick % 10 === 0) particle(dim, "spidey:portal_swirl", center3);
      if (system13.currentTick % 15 === 0) particle(dim, "spidey:rift_debris", center3);
      if (system13.currentTick % 20 === 0) particle(dim, "spidey:rift_spark", V.add(center3, { x: rand(-1.5, 1.5), y: rand(-1.5, 1.5), z: rand(-1.5, 1.5) }));
      if (system13.currentTick % 60 === 0) sound(dim, "spidey.rift", center3, 0.6, rand(0.9, 1.1));
      for (const p of safe(() => dim.getPlayers({ location: center3, maxDistance: 2.2 }), []) ?? []) {
        if ((travelCooldown.get(p.id) ?? 0) > system13.currentTick) continue;
        const to = safe(() => r.getDynamicProperty("spidey:to"));
        travelCooldown.set(p.id, system13.currentTick + 60);
        if (to && doors.has(to)) doors.get(to)(p);
        else if (inCity(p) || dimId === BATTLE_DIM) exitCity(p);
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
var nextSky = /* @__PURE__ */ new Map();
function skyEvents(p, t) {
  let n = nextSky.get(p.id);
  if (!n) {
    n = { streak: t + 100, pulse: t + 500, glitch: t + 300 };
    nextSky.set(p.id, n);
  }
  const dim = p.dimension;
  const at3 = p.location;
  if (t >= n.streak) {
    n.streak = t + Math.floor(rand(120, 260));
    const ang2 = rand(0, Math.PI * 2);
    const far = rand(40, 70);
    const end = { x: at3.x + Math.cos(ang2) * far, y: ORIGIN.y + rand(0, 6), z: at3.z + Math.sin(ang2) * far };
    const side2 = ang2 + rand(-1.2, 1.2);
    const start = { x: end.x + Math.cos(side2) * 35, y: end.y + rand(45, 65), z: end.z + Math.sin(side2) * 35 };
    for (let i = 0; i <= 14; i++) {
      system13.runTimeout(() => {
        if (!valid(p)) return;
        const q = V.lerp(start, end, i / 14);
        particle(dim, "spidey:ember", q);
        particle(dim, "spidey:smoke", q);
        if (i === 14) {
          particle(dim, "minecraft:huge_explosion_emitter", end);
          sound(dim, "spidey.heavy_impact", end, 3, 0.55);
        }
      }, i);
    }
  }
  if (t >= n.pulse) {
    n.pulse = t + Math.floor(rand(700, 1100));
    sound(dim, "spidey.core_hum", at3, 1, 0.5);
    sound(dim, "spidey.rumble", at3, 0.8, 0.6);
    cmd(p, "camerashake add @s 0.12 1.8 rotational");
    for (let i = 0; i < 10; i++) {
      particle(dim, "spidey:rift_debris", { x: at3.x + rand(-12, 12), y: at3.y + rand(0, 6), z: at3.z + rand(-12, 12) });
    }
    actionbar(p, "\xA76\xA7lINCURSION PULSE \xA7r\xA77- the other Earth is getting closer");
  }
  if (t >= n.glitch) {
    n.glitch = t + Math.floor(rand(400, 800));
    const g = { x: at3.x + rand(-6, 6), y: at3.y + rand(1, 4), z: at3.z + rand(-6, 6) };
    for (let i = 0; i < 4; i++) particle(dim, "spidey:glitch", V.add(g, { x: rand(-1, 1), y: rand(-1, 1), z: rand(-1, 1) }));
    particle(dim, "spidey:rift_spark", g);
    sound(dim, "spidey.rift", g, 0.5, rand(1.4, 1.8));
  }
}
function inOldCity(p) {
  if (p.dimension.id !== "minecraft:the_end") return false;
  const l = p.location;
  return l.x > 29900 && l.x < 30300 && l.z > 29900 && l.z < 30300;
}
function tickCityPlayer(p) {
  if (system13.currentTick % 40 === 0 && inOldCity(p) && (travelCooldown.get(p.id) ?? 0) <= system13.currentTick) {
    tell(p, "\xA77The ruined city has moved into its own dimension. Taking you home - step through a rift to go back.");
    exitCity(p);
    return;
  }
  if (p.dimension.id === END && (p.location.y < ORIGIN.y - 48 || !inCity(p) && system13.currentTick % 20 === 0)) {
    safe(() => p.teleport(toWorld(INFO.arrival), { rotation: { x: 0, y: INFO.arrivalYaw } }));
    title(p, "", "\xA77The void spits you back out...", 40);
    safe(() => p.addEffect("slow_falling", 60, { showParticles: false }));
    return;
  }
  if (!inCity(p)) {
    if (fogged.has(p.id)) removeFog(p);
    nextSky.delete(p.id);
    return;
  }
  if (!fogged.has(p.id)) applyFog(p);
  const t = system13.currentTick;
  const d = data(p);
  if (t % 20 === 0) {
    particle(p.dimension, "spidey:ash", V.add(p.location, { x: 0, y: 6, z: 0 }));
    if (Math.random() < 0.5) particle(p.dimension, "spidey:ember", p.location);
    if (Math.random() < 0.35) {
      particle(p.dimension, "spidey:smoke", V.add(p.location, { x: rand(-14, 14), y: rand(2, 10), z: rand(-14, 14) }));
    }
  }
  skyEvents(p, t);
  if (t % 30 === 0) {
    const r = toWorld(INFO.arena);
    particle(p.dimension, "spidey:rift_debris", { x: r.x + rand(-20, 20), y: r.y + rand(5, 30), z: r.z + rand(-20, 20) });
  }
  if (t % 10 !== 0) return;
  for (const e of INFO.echoes) {
    const at3 = toWorld(e.pos);
    const dist = V.dist(at3, p.location);
    if (!d.echoes.includes(e.id) && dist < 120 && t % 20 === 0) particle(p.dimension, "spidey:echo_beam", at3);
    if (dist > 3) continue;
    if (d.echoes.includes(e.id)) {
      if (t % 100 === 0) actionbar(p, `\xA7b${e.title}\xA77 \u2014 you already carry this echo.`);
      continue;
    }
    d.echoes.push(e.id);
    save(p);
    giveReward(p, "spidey:echo_fragment");
    echoPickupFx(p, at3);
    title(p, `\xA7b\xA7lECHO ${d.echoes.length}/3`, `\xA7f${e.title}`, 60);
    tell(p, `\xA7b\u2726 Echo \u2014 ${e.title}: \xA77\xA7o${ECHO_TEXT[e.id]}`);
    progress(p, "echo");
  }
  const arena2 = toWorld(INFO.arena);
  if (Math.hypot(p.location.x - arena2.x, p.location.z - arena2.z) < INFO.arenaRadius + 4 && Math.abs(p.location.y - arena2.y) < 14) {
    triggerArena(p);
  }
}
function echoPickupFx(p, at3) {
  particle(p.dimension, "spidey:echo_burst", at3);
  particle(p.dimension, "spidey:gold", at3);
  sound(p.dimension, "spidey.echo", at3, 1.2, 1);
  psound(p, "spidey.chapter", 0.5, 1.4);
  safe(() => p.camera.fade({
    fadeTime: { fadeInTime: 0.05, holdTime: 0.1, fadeOutTime: 0.6 },
    fadeColor: { red: 0.55, green: 0.9, blue: 1 }
  }));
}
function riftNear(p, r = 48) {
  return (safe(() => p.dimension.getEntities({ location: p.location, maxDistance: r, type: "spidey:incursion_rift" }), []) ?? []).length > 0;
}
var CITY_ALLOWED = /* @__PURE__ */ new Set(["spidey:deadpool", "spidey:wolverine", "spidey:incursion_core", "minecraft:armor_stand"]);
var DOOM_CAST = /* @__PURE__ */ new Set(["spidey:doombot", "spidey:doom", "spidey:echo_spider", "spidey:world_heart"]);
var doomInCity = () => false;
function setDoomCheck(fn) {
  doomInCity = fn;
}
var freeCity = false;
function setFreeCity(v) {
  freeCity = v;
}
function unwelcomeInCity(e) {
  if (freeCity) return false;
  const type = safe(() => e.typeId) ?? "";
  if (type === "minecraft:player" || CITY_ALLOWED.has(type)) return false;
  if (DOOM_CAST.has(type) && doomInCity()) return false;
  return !!safe(() => e.matches({ families: ["mob"] }), false);
}
function sweepCity() {
  if (!wdata().cityBuilt) return;
  for (const e of safe(() => endDim().getEntities({ families: ["mob"] }), []) ?? []) {
    if (unwelcomeInCity(e)) safe(() => e.remove());
  }
}
function cityPlayers() {
  return players().filter(inCity);
}
var GUARDIANS = ["spidey:deadpool", "spidey:wolverine"];
var LEASH = INFO.arenaRadius + 12;
var PRESENCE = INFO.arenaRadius + 26;
var fightWanted = () => false;
function setFightCheck(fn) {
  fightWanted = fn;
}
function arenaStage() {
  const w = wdata();
  if (w.coreDestroyed) return "done";
  if (w.wvBeaten) return "core";
  if (w.dpBeaten) return "wolverine";
  return "deadpool";
}
function resetArena() {
  const w = wdata();
  w.dpBeaten = false;
  w.wvBeaten = false;
  w.coreDestroyed = false;
  wsave();
  for (const g of guardians()) safe(() => g.remove());
  if (w.cityBuilt) ensureCityEntities();
}
function guardians() {
  const dim = endDim();
  return GUARDIANS.flatMap((type) => safe(() => dim.getEntities({ type }), []) ?? []);
}
function theCore() {
  return findNear("spidey:incursion_core", toWorld(INFO.core), 16)[0];
}
function syncCore(core) {
  if (!core) return;
  const up = !wdata().wvBeaten;
  if (safe(() => core.getProperty("spidey:shield")) !== up) safe(() => core.setProperty("spidey:shield", up));
  const tag = up ? "Incursion Core" : "Incursion Core (Exposed)";
  if (safe(() => core.nameTag) !== tag) safe(() => {
    core.nameTag = tag;
  });
}
function migrateArena() {
  const w = wdata();
  if (w.arenaV2) return;
  const core = theCore();
  if (core) {
    if (safe(() => core.getProperty("spidey:shield")) === false) {
      w.dpBeaten = true;
      w.wvBeaten = true;
    }
  } else if (w.arenaClearTick > -99999) {
    w.dpBeaten = true;
    w.wvBeaten = true;
    w.coreDestroyed = true;
  } else {
    return;
  }
  for (const g of guardians()) safe(() => g.remove());
  w.arenaV2 = true;
  wsave();
}
var nextGuardianAt = 0;
var emptySince = -1;
var lastPolice = 0;
function inArena(p, r = INFO.arenaRadius + 4) {
  const arena2 = toWorld(INFO.arena);
  return Math.hypot(p.location.x - arena2.x, p.location.z - arena2.z) < r && Math.abs(p.location.y - arena2.y) < 14;
}
function triggerArena(p) {
  progress(p, "arena");
  migrateArena();
  const st2 = arenaStage();
  if (st2 === "done") return;
  const core = theCore();
  if (!core) {
    ensureCityEntities();
    return;
  }
  syncCore(core);
  if (st2 === "core") return;
  if (guardians().length || system13.currentTick < nextGuardianAt || !fightWanted(p)) return;
  spawnGuardian(st2 === "deadpool" ? "spidey:deadpool" : "spidey:wolverine");
}
var seenIntro = /* @__PURE__ */ new Set();
function spawnGuardian(type) {
  const dp = type === "spidey:deadpool";
  const home = toWorld(dp ? INFO.deadpool : INFO.wolverine);
  const at3 = dp ? home : V.add(home, { x: 0, y: 16, z: 0 });
  const e = safe(() => endDim().spawnEntity(type, at3));
  if (!e) return;
  safe(() => e.setDynamicProperty("spidey:home", home));
  bossEntrance(e);
  const dim = endDim();
  for (let i = 0; i < 6; i++) particle(dim, "spidey:glitch", V.add(home, { x: rand(-1.5, 1.5), y: rand(0, 2.5), z: rand(-1.5, 1.5) }));
  particle(dim, "spidey:shockwave", home);
  sound(dim, dp ? "spidey.teleport" : "spidey.snikt", home, 2.5, dp ? 1.1 : 0.9);
  sound(dim, "spidey.rumble", home, 1.5, 0.7);
  const again = seenIntro.has(type);
  seenIntro.add(type);
  for (const pl of cityPlayers()) {
    cmd(pl, "camerashake add @s 0.25 0.8 positional");
    if (again) {
      title(pl, dp ? "\xA7c\xA7lDEADPOOL" : "\xA7e\xA7lWOLVERINE", dp ? "\xA7fBoss fight 1 of 2" : "\xA7fBoss fight 2 of 2", 70);
    }
  }
  if (!again) {
    holdBoss(e, dp ? 150 : 175);
    system13.runTimeout(() => {
      if (!valid(e)) return;
      for (const pl of cityPlayers().filter((q) => inArena(q, PRESENCE))) {
        villainIntro(
          pl,
          e,
          dp ? "Deadpool" : "Wolverine",
          dp ? "Boss fight 1 of 2 \xB7 the Merc with a Mouth" : "Boss fight 2 of 2 \xB7 adamantium and a bad temper",
          dp ? "Hi! Big fan. Let's ruin this nice ruined city." : "You beat Wade? Lucky shot, bub.",
          () => void 0
        );
      }
    }, dp ? 4 : 28);
  }
  const lines = dp ? again ? [[30, '\xA7cDeadpool:\xA7f "Round two! I had a nap. And a chimichanga. Mostly the chimichanga."']] : [
    [30, '\xA7cDeadpool:\xA7f "Oh good, a Spider-Man. Do you know how hard it is to get a cameo in a block game?"'],
    [110, `\xA7cDeadpool:\xA7f "Logan's up next, but he called dibs on 'brooding in the corner'. So it's you and me, Spidey."`]
  ] : again ? [[30, '\xA7eWolverine:\xA7f "Back for more, bub?"']] : [
    [25, '\xA7eWolverine:\xA7f "Wade went down to a kid in pyjamas? ...Figures."'],
    [95, '\xA7eWolverine:\xA7f "My turn. Try not to bleed on the claws."']
  ];
  for (const [delay, msg] of lines) system13.runTimeout(() => cityPlayers().forEach((pl) => tell(pl, msg)), delay);
}
function tickArena() {
  const t = system13.currentTick;
  if (t - lastPolice < 20) return;
  lastPolice = t;
  if (!wdata().cityBuilt || freeCity) return;
  const st2 = arenaStage();
  const want = st2 === "deadpool" ? "spidey:deadpool" : st2 === "wolverine" ? "spidey:wolverine" : void 0;
  const list = guardians();
  let kept;
  for (const g of list) {
    if (g.typeId !== want || kept) {
      particle(g.dimension, "spidey:glitch", g.location);
      safe(() => g.remove());
      continue;
    }
    kept = g;
  }
  syncCore(theCore());
  if (!kept) {
    emptySince = -1;
    return;
  }
  const arena2 = toWorld(INFO.arena);
  const home = safe(() => kept.getDynamicProperty("spidey:home")) ?? arena2;
  const l = kept.location;
  if (Math.hypot(l.x - arena2.x, l.z - arena2.z) > LEASH || l.y < arena2.y - 8 || l.y > arena2.y + 30) {
    particle(kept.dimension, "spidey:glitch", l);
    safe(() => kept.teleport(home));
    particle(kept.dimension, "spidey:glitch", home);
  }
  const anyone = cityPlayers().some((pl) => inArena(pl, PRESENCE));
  if (anyone) {
    emptySince = -1;
    return;
  }
  if (emptySince < 0) emptySince = t;
  if (t - emptySince > 160) {
    particle(kept.dimension, "spidey:glitch", kept.location);
    safe(() => kept.remove());
    emptySince = -1;
  }
}
function onCityDeath(type, where) {
  const w = wdata();
  if (type === "spidey:deadpool" && !w.dpBeaten) {
    w.dpBeaten = true;
    wsave();
    nextGuardianAt = system13.currentTick + 120;
    for (const pl of cityPlayers()) {
      progress(pl, "deadpool_dead");
      title(pl, "\xA7a\xA7lDEADPOOL DOWN", "\xA77...something is coming", 60);
      tell(pl, `\xA7cDeadpool:\xA7f "Tell my agent... I want... a sequel..." \xA77(He'll be fine. He always is.)`);
    }
    system13.runTimeout(() => {
      for (const pl of cityPlayers()) {
        sound(pl.dimension, "spidey.snikt", pl.location, 1.5, 0.85);
        tell(pl, "\xA77A metal \xA7fSNIKT\xA77 echoes off the girders above you.");
      }
    }, 70);
  }
  if (type === "spidey:wolverine" && !w.wvBeaten) {
    w.wvBeaten = true;
    wsave();
    for (const pl of cityPlayers()) {
      progress(pl, "wolverine_dead");
      tell(pl, `\xA7eWolverine:\xA7f "...Not bad, kid. Now finish it." \xA77(He'll heal. Eventually.)`);
    }
    system13.runTimeout(() => {
      const core = theCore();
      if (!core) return;
      syncCore(core);
      sound(endDim(), "spidey.core_hum", core.location, 2, 0.6);
      particle(endDim(), "spidey:shockwave", core.location);
      for (const pl of cityPlayers()) title(pl, "\xA7d\xA7lSHIELD DOWN", "\xA7fDestroy the Incursion Core!", 70);
    }, 30);
  }
  if (type === "spidey:incursion_core") {
    w.coreDestroyed = true;
    w.arenaClearTick = system13.currentTick;
    wsave();
    particle(endDim(), "spidey:shockwave", where);
    for (let i = 0; i < 6; i++) {
      system13.runTimeout(() => {
        particle(endDim(), "spidey:rift_spark", V.add(where, { x: rand(-3, 3), y: rand(-2, 3), z: rand(-3, 3) }));
        particle(endDim(), "minecraft:huge_explosion_emitter", V.add(where, { x: rand(-3, 3), y: rand(-2, 3), z: rand(-3, 3) }));
        sound(endDim(), "random.explode", where, 2, rand(0.6, 0.9));
      }, i * 6);
    }
    for (const pl of cityPlayers()) {
      victoryStinger(pl);
      victoryScene(pl, where, toWorld(INFO.planet), () => void 0);
      title(pl, "\xA76\xA7lVICTORY", "\xA7fThe two Earths drift apart", 100);
      progress(pl, "core_dead");
      const d = data(pl);
      d.stats.bosses++;
      save(pl);
      system13.runTimeout(() => tell(pl, "\xA7fThe city is quiet for the first time in years. The rift on the bridge will take you home."), 120);
    }
  }
}

// src/battleworld.ts
var SAGA = 7;
var VERSION = 1;
var BATTLE_ORIGIN = { x: 0, y: 100, z: 0 };
var BINFO = battleInfo();
var at = (v) => ({ x: BATTLE_ORIGIN.x + v.x, y: BATTLE_ORIGIN.y + v.y, z: BATTLE_ORIGIN.z + v.z });
var bdim = () => world6.getDimension(BATTLE_DIM);
function inBattle(p) {
  return p.dimension.id === BATTLE_DIM;
}
var building2 = false;
var pct = 0;
var waiting2 = [];
function battleBuilt() {
  return wdata().battleVersion === VERSION;
}
function battleStatus() {
  if (building2) return `forming ${Math.round(pct * 100)}%`;
  return battleBuilt() ? "stable" : "not yet formed";
}
var awake;
function wake() {
  const o = BATTLE_ORIGIN;
  if (awake) return;
  awake = true;
  cmd(bdim(), `tickingarea add ${o.x} ${o.y} ${o.z} ${o.x + SIZE - 1} ${o.y} ${o.z + SIZE - 1} spidey_battle true`);
}
var idleSince = 0;
function rest() {
  const t = system14.currentTick;
  if (building2 || waiting2.length || players().some((p) => valid(p) && inBattle(p))) {
    idleSince = t;
    wake();
  } else if (t - idleSince > 1200 && awake !== false) {
    awake = false;
    cmd(bdim(), "tickingarea remove spidey_battle");
  }
}
function buildBattle(then) {
  if (battleBuilt() && !building2) {
    then?.();
    return;
  }
  if (then) waiting2.push(then);
  if (building2) return;
  building2 = true;
  pct = 0;
  const dim = bdim();
  const o = BATTLE_ORIGIN;
  wake();
  let waited = 0;
  const poll = system14.runInterval(() => {
    waited++;
    if (!areaLoaded(dim, o) && waited < 60) return;
    system14.clearRun(poll);
    system14.runJob(job2(dim));
  }, 20);
}
function* job2(dim) {
  const sink = new WorldSink(dim, BATTLE_ORIGIN);
  const t0 = Date.now();
  if (wdata().battleVersion > 0) {
    for (const type of ["spidey:loom", "spidey:source", "spidey:incursion_rift", "minecraft:item"]) {
      for (const e of safe(() => dim.getEntities({ type }), []) ?? []) safe(() => e.remove());
    }
    for (let y = 120; y >= -46; y--) {
      sink.fill(0, y, 0, SIZE - 1, y, SIZE - 1, BATTLE_BLOCKS.air);
      if (y % 3 === 0) yield;
    }
  }
  for (const f of generateBattleworld(sink)) {
    pct = f;
    yield;
  }
  console.warn(`[spidey] battleworld generated in ${Date.now() - t0} ms with ${sink.failures} failures`);
  const w = wdata();
  w.battleVersion = VERSION;
  w.gateOpen = false;
  wsave();
  building2 = false;
  system14.runTimeout(() => {
    ensureProps();
    for (const cb of waiting2.splice(0)) safe(cb);
  }, 5);
}
function one(type, where, r = 6) {
  const dim = bdim();
  const list = safe(() => dim.getEntities({ type, location: where, maxDistance: r }), []) ?? [];
  for (const extra of list.slice(1)) safe(() => extra.remove());
  return list[0] ?? safe(() => dim.spawnEntity(type, where));
}
function ensureProps() {
  if (!battleBuilt() || !areaLoaded(bdim(), BATTLE_ORIGIN)) return;
  const rift = one("spidey:incursion_rift", at(BINFO.exitRift));
  if (rift) safe(() => rift.setRotation({ x: 0, y: 90 }));
  const loom = one("spidey:loom", at(BINFO.loom));
  if (loom) safe(() => {
    loom.nameTag = "\xA75The Loom";
  });
  const src = one("spidey:source", at(BINFO.source));
  if (src) safe(() => {
    src.nameTag = "\xA7eThe Source";
  });
}
var coming = /* @__PURE__ */ new Set();
function beginBattle(p) {
  if (coming.has(p.id)) return;
  coming.add(p.id);
  if (!battleBuilt()) actionbar(p, "\xA72What is left of everything is being stitched together...");
  sound(p.dimension, "spidey.rumble", p.location, 1.4, 0.6);
  buildBattle(() => {
    coming.delete(p.id);
    const pl = world6.getEntity(p.id);
    if (valid(pl)) openBattleRift(pl);
  });
}
function openBattleRift(p) {
  openRiftNear(p, "battleworld", "\xA7a\xA7lBATTLEWORLD", "\xA7fA rift has opened. Step through.");
}
onRiftTo("battleworld", (p) => enterBattle(p));
function enterBattle(p) {
  if (!battleBuilt() || building2) {
    actionbar(p, `\xA72Battleworld is still forming... ${battleStatus()}`);
    buildBattle();
    return;
  }
  const d = data(p);
  if (!inCity(p) && !inBattle(p)) {
    d.home = { x: p.location.x, y: p.location.y, z: p.location.z, dim: p.dimension.id };
    save(p);
  }
  holdTravel(p, 100);
  wake();
  idleSince = system14.currentTick;
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.4, holdTime: 0.9, fadeOutTime: 1.2 }, fadeColor: { red: 0.8, green: 1, blue: 0.85 } }));
  sound(p.dimension, "spidey.teleport", p.location, 1.5, 0.7);
  system14.runTimeout(() => {
    if (!valid(p)) return;
    const a = at(BINFO.arrival);
    safe(() => p.teleport(a, { dimension: bdim(), rotation: { x: 0, y: BINFO.arrivalYaw } }));
    system14.runTimeout(() => {
      if (!valid(p) || !inBattle(p)) return;
      ensureProps();
      applyFog2(p);
      battleArrivalScene(p, {
        arrival: a,
        sun: at(BINFO.sun),
        statue: at(BINFO.statue),
        high: at({ x: -8, y: 74, z: 28 }),
        low: at({ x: 4, y: 9, z: 72 })
      }, () => {
        if (!valid(p)) return;
        tell(p, data(p).saga === SAGA ? "\xA7fA street, a jungle, a desert and a piece of night, stapled together under a \xA7agreen sun\xA7f. Everyone here kneels to the same man." : "\xA7fWelcome back to \xA7aBattleworld\xA7f. The rift behind you leads home.");
      });
      progress(p, "battle_enter");
    }, 10);
  }, 14);
}
var fogged2 = /* @__PURE__ */ new Set();
function applyFog2(p) {
  cmd(p, "fog @s remove spidey_battle");
  if (cmd(p, "fog @s push spidey:battle_fog spidey_battle")) fogged2.add(p.id);
}
var DOMAIN_NAME = {
  city: "\xA7bTHE LAST BLOCK \xA77of Manhattan",
  gamma: "\xA7aTHE GAMMA JUNGLE \xA77\xB7 Baron's land",
  time: "\xA76THE LONG DESERT \xA77\xB7 where it is always yesterday",
  night: "\xA75THE NIGHT DOMAIN \xA77\xB7 it is looking back at you",
  dead: "\xA74THE DEAD LANDS \xA77\xB7 behind the wall. Stay out",
  doom: "\xA72THE CITADEL OF DOOM"
};
var lastDomain = /* @__PURE__ */ new Map();
function tickBattlePlayer(p) {
  if (!inBattle(p)) {
    if (fogged2.has(p.id)) {
      cmd(p, "fog @s remove spidey_battle");
      fogged2.delete(p.id);
      lastDomain.delete(p.id);
    }
    return;
  }
  const t = system14.currentTick;
  if (!fogged2.has(p.id)) applyFog2(p);
  const l = p.location;
  if (l.y < BATTLE_ORIGIN.y - 48) {
    safe(() => p.teleport(at(BINFO.arrival), { rotation: { x: 0, y: BINFO.arrivalYaw } }));
    title(p, "", "\xA77There is nothing below Battleworld. It puts you back.", 44);
    effect(p, "slow_falling", 60, 0, false);
    return;
  }
  if (t % 20 !== 0) return;
  const rx = Math.floor(l.x - BATTLE_ORIGIN.x), rz = Math.floor(l.z - BATTLE_ORIGIN.z);
  const dom = domainAt(rx, rz);
  particle(p.dimension, "spidey:battle_mote", V.add(l, { x: rand(-8, 8), y: rand(1, 5), z: rand(-8, 8) }));
  if (dom === "gamma") particle(p.dimension, "spidey:gamma_spark", V.add(l, { x: rand(-10, 10), y: rand(0, 3), z: rand(-10, 10) }));
  else if (dom === "time") particle(p.dimension, "spidey:time_sand", V.add(l, { x: rand(-9, 9), y: rand(0, 2), z: rand(-9, 9) }));
  else if (dom === "night") particle(p.dimension, "spidey:sym_drip", V.add(l, { x: rand(-7, 7), y: rand(2, 5), z: rand(-7, 7) }));
  else if (dom === "dead") particle(p.dimension, "spidey:ash", V.add(l, { x: 0, y: 5, z: 0 }));
  else if (dom === "doom" && Math.random() < 0.4) particle(p.dimension, "spidey:doom_spark", V.add(l, { x: rand(-9, 9), y: rand(1, 6), z: rand(-9, 9) }));
  if (lastDomain.get(p.id) !== dom) {
    const first = !lastDomain.has(p.id);
    lastDomain.set(p.id, dom);
    if (!first) actionbar(p, DOMAIN_NAME[dom]);
  }
}
function unwelcomeInBattle(e) {
  const type = safe(() => e.typeId) ?? "";
  if (type === "minecraft:player" || type === "spidey:venom" || COURT.includes(type)) return false;
  return !!safe(() => e.matches({ families: ["mob"] }), false);
}
function sweepBattle() {
  if (!battleBuilt()) return;
  for (const e of safe(() => bdim().getEntities({ families: ["mob"] }), []) ?? []) if (unwelcomeInBattle(e)) safe(() => e.remove());
}
var deadPlayer = (p) => (safe(() => p.getComponent("minecraft:health")?.currentValue) ?? 1) <= 0;
var on = (kind) => players().filter((p) => valid(p) && inBattle(p) && !deadPlayer(p) && quest.kind(p) === kind);
function meet(key, type, home, hunters, o) {
  if (!hunters.length) return;
  const dim = bdim();
  keepBoss(key, dim, type, home, {
    near: o.near ?? 24,
    leash: o.leash ?? 19,
    hunters,
    arrive: (e, first) => {
      particle(dim, "spidey:force_ring", V.add(e.location, { x: 0, y: 0.2, z: 0 }));
      sound(dim, "spidey.doom_hit", e.location, 1.8, 1.1);
      const speak = (m) => type === "spidey:venom" ? hunters.forEach((p) => valid(p) && safe(() => p.sendMessage(`\xA75The Night Baron:\xA7f "${m}"`))) : say2(e, m);
      if (!first) {
        speak(o.again);
        return;
      }
      if (type === "spidey:venom") holdBoss(e, 146);
      else holdCourt(e, 146);
      system14.runTimeout(() => {
        for (const p of hunters) if (valid(p) && valid(e)) villainIntro(p, e, o.name, o.place, o.line, () => void 0);
      }, 4);
    }
  });
}
var nextGuard = 0;
function tickPatrol(t) {
  const hunters = on("thunder_guard");
  if (!hunters.length || t < nextGuard) return;
  const home = at(BINFO.patrol);
  if (!hunters.some((p) => V.dist(p.location, home) < 32)) return;
  const dim = bdim();
  const alive2 = (safe(() => dim.getEntities({ type: "spidey:thunder_guard" }), []) ?? []).length;
  const left = 4 - Math.min(...hunters.map((p) => Math.floor(quest.at(p).prog)));
  if (alive2 >= Math.min(2, left)) return;
  nextGuard = t + 50;
  const spot = floorUnder(dim, V.add(home, { x: rand(-4, 5), y: 3, z: rand(-4, 4) })) ?? home;
  particle(dim, "spidey:telegraph", V.add(spot, { x: 0, y: 0.1, z: 0 }));
  system14.runTimeout(() => {
    const g = safe(() => dim.spawnEntity("spidey:thunder_guard", spot));
    if (!g) return;
    safe(() => g.addTag("spidey_story"));
    particle(dim, "spidey:electric", V.add(spot, { x: 0, y: 1, z: 0 }));
    particle(dim, "spidey:thunder_spark", V.add(spot, { x: 0, y: 0.5, z: 0 }));
    particle(dim, "spidey:shockwave", spot);
    sound(dim, "spidey.zap", spot, 1.8, 0.7);
  }, 14);
}
function gateWanted() {
  return !players().some((p) => valid(p) && inBattle(p) && quest.at(p).saga === SAGA && quest.at(p).obj <= STEP.loom);
}
var STEP = { enter: 0, guard: 1, gamma: 2, time: 3, night: 4, loom: 5, source: 6, god: 7 };
function tickGate() {
  if (!battleBuilt()) return;
  if (!players().some((p) => valid(p) && inBattle(p))) return;
  const want = gateWanted();
  const w = wdata();
  if (w.gateOpen === want) return;
  setGate(want);
}
function setGate(open) {
  const dim = bdim();
  const w = wdata();
  let ok = true;
  for (const [x, y, z] of gateBlocks()) {
    const b = at({ x, y, z });
    const done = safe(() => {
      dim.setBlockType(b, open ? BATTLE_BLOCKS.air : GATE_BLOCK);
      return true;
    }, false);
    if (!done) ok = false;
    else if (open && (y + z) % 3 === 0) particle(dim, "spidey:doom_spark", V.add(b, { x: 0.5, y: 0.5, z: 0.5 }));
  }
  if (!ok) return;
  w.gateOpen = open;
  wsave();
  sound(dim, open ? "spidey.shield_break" : "spidey.force", at(BINFO.gate), 2.5, open ? 0.7 : 0.6);
}
var loomBusy = /* @__PURE__ */ new Map();
function onLoomUse(p) {
  const t = system14.currentTick;
  if ((loomBusy.get(p.id) ?? 0) > t) return;
  const story = quest.kind(p) === "loom";
  loomBusy.set(p.id, t + (story ? 200 : 2400));
  const dim = p.dimension;
  const loom = at(BINFO.loom);
  sound(dim, "spidey.loom", loom, 1.6, 1);
  for (let i = 0; i < 12; i++) {
    system14.runTimeout(() => {
      if (!valid(p)) return;
      particle(dim, "spidey:goo_spiral", V.add(p.location, { x: 0, y: i % 6 * 0.35, z: 0 }));
      particle(dim, "spidey:cosmic_spark", V.lerp(V.add(loom, { x: 0, y: 1.4, z: 0 }), V.add(p.location, { x: 0, y: 1.2, z: 0 }), i % 6 / 6));
    }, i * 5);
  }
  system14.runTimeout(() => {
    if (!valid(p)) return;
    mend(p);
    particle(dim, "spidey:fx_dark_flash", V.add(p.location, { x: 0, y: 1.1, z: 0 }));
    sound(dim, "spidey.symbiote", p.location, 1, 1.2);
    if (!story) {
      actionbar(p, "\xA75The loom mends your suit. It still remembers your size.");
      return;
    }
    tell(p, "\xA75The machine is not from any of these worlds.\xA7f It mends every tear in your suit, then holds up a black thread and waits.");
    tell(p, "\xA7fYou say no, thank you. \xA77It looks almost hurt.");
    progress(p, "loom");
    system14.runTimeout(() => {
      if (!valid(p)) return;
      title(p, "\xA7a\xA7lTHE GATE IS OPEN", "\xA7fAll three sigils answered the loom", 56);
      psound(p, "spidey.horn", 1, 0.8);
    }, 30);
  }, 64);
}
function mend(p) {
  const eq = safe(() => p.getComponent(EntityComponentTypes.Equippable));
  if (!eq) return;
  for (const slot of [EquipmentSlot2.Head, EquipmentSlot2.Chest, EquipmentSlot2.Legs, EquipmentSlot2.Feet]) {
    safe(() => {
      const it = eq.getEquipment(slot);
      const dur = it?.getComponent("minecraft:durability");
      if (!it || !dur || !dur.damage) return;
      dur.damage = 0;
      eq.setEquipment(slot, it);
    });
  }
  effect(p, "regeneration", 100, 1, false);
}
var FOOD = /bread|apple|carrot|potato|cooked_|beef|chicken|porkchop|mutton|rabbit|cod|salmon|cookie|pie|cake|melon_slice|berries|stew|soup|beetroot$|kelp$|honey_bottle|chorus_fruit$/;
function isFood(it) {
  if (!it) return false;
  return !!safe(() => it.getComponent("minecraft:food")) || FOOD.test(it.typeId);
}
var CAKES = "spidey:wheat_cakes";
function holdsFood(p) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  for (let i = 0; inv && i < inv.size; i++) if (isFood(safe(() => inv.getItem(i)))) return true;
  return false;
}
function ensureFood(p) {
  if (holdsFood(p) || haveItem(p, CAKES)) return;
  giveReward(p, CAKES, 1);
  tell(p, "\xA77You find a wrapped stack of \xA7eWheat Cakes\xA77 at the bottom of your bag. Of course you do.");
}
var srcBusy = /* @__PURE__ */ new Map();
function onSourceUse(p) {
  const t = system14.currentTick;
  if ((srcBusy.get(p.id) ?? 0) > t) return;
  srcBusy.set(p.id, t + 40);
  const src = (safe(() => bdim().getEntities({ type: "spidey:source", location: at(BINFO.source), maxDistance: 6 }), []) ?? [])[0];
  const talk = (m) => valid(p) && safe(() => p.sendMessage(`\xA7eThe Source:\xA7f "${m}"`));
  if (quest.kind(p) !== "source") {
    talk(quest.at(p).saga === SAGA && quest.at(p).obj > STEP.source ? "Go on. He's upstairs, pretending he isn't scared." : "Mm. You smell like a world that still has weather. That's nice.");
    return;
  }
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const slot = p.selectedSlotIndex;
  const it = safe(() => inv?.getItem(slot));
  const packed = !isFood(it) && !holdsFood(p) && haveItem(p, CAKES) > 0;
  if (!inv || !isFood(it) && !packed) {
    talk("He asks me for suns and oceans. Nobody ever asks if I've eaten.");
    actionbar(p, "\xA77Hold any \xA7efood\xA77 and use it on the Source.");
    return;
  }
  srcBusy.set(p.id, t + 400);
  const left = packed ? 0 : it.amount - 1;
  safe(() => {
    if (packed) spendItem(p, CAKES, 1);
    else if (left > 0) {
      it.amount = left;
      inv.setItem(slot, it);
    } else inv.setItem(slot, void 0);
  });
  if (src) {
    safe(() => src.setProperty("spidey:anim", 18));
    system14.runTimeout(() => valid(src) && safe(() => src.setProperty("spidey:anim", 0)), 150);
    for (let i = 0; i < 8; i++) system14.runTimeout(() => valid(src) && particle(src.dimension, "spidey:cosmic_gather", V.add(src.location, { x: 0, y: 1.2, z: 0 })), i * 16);
  }
  sound(p.dimension, "random.eat", p.location, 1, 1);
  system14.runTimeout(() => talk("...Huh. You shared. You had one thing and you shared it."), 24);
  system14.runTimeout(() => talk("Everything up there runs on me. His sun. His sky. His being right all the time."), 74);
  system14.runTimeout(() => talk("I'm going to stop helping him now. Just him. Go and see."), 130);
  system14.runTimeout(() => {
    if (!valid(p)) return;
    particle(p.dimension, "spidey:cosmic_nova", V.add(p.location, { x: 0, y: 1, z: 0 }));
    psound(p, "spidey.nova", 0.9, 1.3);
    gift(p);
    progress(p, "source");
  }, 176);
}
function gift(p) {
  effect(p, "absorption", 2400, 3, false);
  effect(p, "regeneration", 200, 1, false);
  effect(p, "resistance", 1200, 0, false);
  actionbar(p, "\xA7eThe Source is on your side: \xA7fextra hearts and resistance.");
}
var endingUntil = 0;
function tickGod(t) {
  if (t < endingUntil) return;
  const hunters = on("god_doom");
  if (!hunters.length) return;
  const court = at(BINFO.court);
  meet("god_doom", "spidey:god_doom", court, hunters, {
    name: "God Emperor Doom",
    place: "He made this world. He will not share it",
    near: 17,
    leash: 22,
    line: "I saved all of this. Every stone, every breath. And you came to thank me with your fists.",
    again: "You died. I noticed. I allowed you back, so that you would understand it."
  });
}
var nextRift = /* @__PURE__ */ new Map();
var sweptAt = 0;
function tickBattleworld() {
  const t = system14.currentTick;
  const mine = players().filter((p) => valid(p) && quest.at(p).saga === SAGA);
  if (t - sweptAt >= 100) {
    sweptAt = t;
    sweepBattle();
    if (players().some((p) => valid(p) && inBattle(p))) ensureProps();
    if (!mine.length) clearCourt();
  }
  if (t % 200 === 0) rest();
  if (t % 20 !== 0) return;
  tickGate();
  if (!mine.length) return;
  tickPatrol(t);
  meet("gamma", "spidey:gamma_baron", at(BINFO.gamma), on("sigil_gamma"), {
    name: "The Gamma Baron",
    place: "He ate the last baron of the jungle",
    line: "NEW BUG! BARON WAS SO BORED!",
    again: "BUG CAME BACK! GOOD BUG!"
  });
  meet("time", "spidey:pharaoh", at(BINFO.time), on("sigil_time"), {
    name: "The Time Pharaoh",
    place: "Ruler of one endless afternoon",
    line: "You are late. You are always late. Sit. Watch yourself lose.",
    again: "And here you are again. I did say."
  });
  meet("night", "spidey:venom", at(BINFO.night), on("sigil_night"), {
    name: "The Night Baron",
    place: "A symbiote with a kingdom to feed",
    line: "Doom gave us a country, little spider. All it needs is a heart. YOURS will do.",
    again: "We could taste you coming."
  });
  tickGod(t);
  for (const p of mine) {
    if (inBattle(p) || inCity(p) || deadPlayer(p) || t < endingUntil || quest.at(p).obj < STEP.guard) {
      nextRift.set(p.id, t + 120);
      continue;
    }
    if (!nextRift.has(p.id)) nextRift.set(p.id, t + 120);
    if (t < nextRift.get(p.id) || riftNear(p)) continue;
    nextRift.set(p.id, t + 400);
    if (battleBuilt()) openBattleRift(p);
    else beginBattle(p);
  }
}
function clearCourt() {
  if (!battleBuilt()) return;
  const dim = bdim();
  for (const type of [...COURT, "spidey:venom"]) {
    for (const e of safe(() => dim.getEntities({ type, tags: ["spidey_story"] }), []) ?? []) safe(() => e.remove());
  }
  for (const k of ["gamma", "time", "night", "god_doom"]) clearSlot(k);
}
var SIGIL = {
  "spidey:gamma_baron": { key: "gamma", kind: "sigil_gamma", name: "\xA7aGAMMA SIGIL", last: '\xA7aThe Gamma Baron:\xA7f "Baron... sleepy. Bug can have the shiny."' },
  "spidey:pharaoh": { key: "time", kind: "sigil_time", name: "\xA76TIME SIGIL", last: '\xA76The Time Pharaoh:\xA7f "Ah. So this is the tenth time."' },
  "spidey:venom": { key: "night", kind: "sigil_night", name: "\xA75NIGHT SIGIL", last: '\xA75The Night Baron:\xA7f "It was cold here anyway..."' }
};
function onBattleDeath(type, where, dim) {
  if (dim.id !== BATTLE_DIM) return;
  const near2 = (kind) => on(kind).filter((p) => V.dist(p.location, where) < 80);
  if (type === "spidey:thunder_guard") {
    particle(dim, "spidey:thunder_spark", V.add(where, { x: 0, y: 0.6, z: 0 }));
    for (const p of near2("thunder_guard")) progress(p, "thunder_guard");
    return;
  }
  const s = SIGIL[type];
  if (s) {
    clearSlot(s.key);
    particle(dim, "spidey:cosmic_nova", V.add(where, { x: 0, y: 1.2, z: 0 }));
    sound(dim, "spidey.nova", where, 1.4, 1.1);
    for (const p of near2(s.kind)) {
      safe(() => p.sendMessage(s.last));
      const d = data(p);
      if (type !== "spidey:venom") d.stats.bosses++;
      save(p);
      title(p, `\xA7l${s.name}`, "\xA7fThe baron's seal is yours", 50);
      progress(p, s.kind);
    }
    return;
  }
  if (type === "spidey:god_doom") {
    const team = on("god_doom");
    clearSlot("god_doom");
    if (!team.length) return;
    endingUntil = system14.currentTick + 400;
    for (const p of team) {
      rebirthScene(p, where, at(BINFO.sun), () => {
        if (!valid(p)) return;
        const d = data(p);
        d.stats.bosses++;
        save(p);
        exitCity(p);
        system14.runTimeout(() => {
          if (!valid(p)) return;
          tell(p, "\xA7fYour own bed. Your own street. Somebody is burning toast two floors down. \xA77It smells wonderful.");
          progress(p, "god_doom");
        }, 40);
      });
    }
  }
}
function battleTarget(p, kind) {
  if (!kind || !inBattle(p)) return void 0;
  switch (kind) {
    case "thunder_guard":
      return { name: "Thunder Guard", at: at(BINFO.patrol) };
    case "sigil_gamma":
      return { name: "Gamma Jungle", at: at(BINFO.gamma) };
    case "sigil_time":
      return { name: "Long Desert", at: at(BINFO.time) };
    case "sigil_night":
      return { name: "Night Domain", at: at(BINFO.night) };
    case "loom":
      return { name: "The Loom", at: at(BINFO.loom) };
    case "source":
      return { name: "The Crypt", at: at(BINFO.source) };
    case "god_doom":
      return { name: "The Court", at: at(BINFO.court) };
    default:
      return void 0;
  }
}
function dropBattle(id) {
  loomBusy.delete(id);
  srcBusy.delete(id);
  nextRift.delete(id);
  lastDomain.delete(id);
  fogged2.delete(id);
  coming.delete(id);
}
function resetBattle() {
  for (const k of ["gamma", "time", "night", "god_doom"]) clearSlot(k);
}

// src/doomsday.ts
import { EntityDamageCause as EntityDamageCause5, system as system15, world as world7 } from "@minecraft/server";
var SAGA2 = 6;
var ORBIT = "spidey:siphon";
var on2 = (kind) => players().filter((p) => valid(p) && quest.kind(p) === kind);
var deadPlayer2 = (p) => (safe(() => p.getComponent("minecraft:health")?.currentValue) ?? 1) <= 0;
function groundNear(p, minR, maxR) {
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = rand(minR, maxR);
    const x = Math.floor(p.location.x + Math.cos(a) * r) + 0.5;
    const z = Math.floor(p.location.z + Math.sin(a) * r) + 0.5;
    const top = safe(() => p.dimension.getTopmostBlock({ x, z }, Math.floor(p.location.y) + 24));
    if (!top || top.isLiquid || Math.abs(top.location.y - p.location.y) > 22) continue;
    return { x, y: top.location.y + 1, z };
  }
  return void 0;
}
function dropBot(dim, at3, tag) {
  particle(dim, "spidey:telegraph", V.add(at3, { x: 0, y: 0.1, z: 0 }));
  const lean = { x: rand(-14, 14), y: 38, z: rand(-14, 14) };
  for (let i = 0; i <= 14; i++) {
    system15.runTimeout(() => {
      const q = V.add(at3, V.mul(lean, 1 - i / 14));
      particle(dim, "spidey:meteor_trail", q);
      particle(dim, "spidey:doom_spark", q);
      if (i === 4) sound(dim, "spidey.whoosh", at3, 1.4, 0.6);
      if (i < 14) return;
      const bot = safe(() => dim.spawnEntity("spidey:doombot", at3));
      if (!bot) return;
      safe(() => bot.addTag(tag));
      safe(() => bot.setProperty("spidey:anim", 5));
      system15.runTimeout(() => valid(bot) && safe(() => bot.setProperty("spidey:anim", 0)), 12);
      particle(dim, "spidey:shockwave", at3);
      particle(dim, "spidey:force_burst", V.add(at3, { x: 0, y: 1, z: 0 }));
      sound(dim, "spidey.heavy_impact", at3, 1.3, 0.8);
      sound(dim, "spidey.doom_step", at3, 1.4, 0.8);
    }, i + 8);
  }
}
function botsNear(dim, at3, r) {
  return (safe(() => dim.getEntities({ type: "spidey:doombot", location: at3, maxDistance: r }), []) ?? []).filter(valid);
}
function atHome(p) {
  return p.dimension.id !== CITY_DIM && p.dimension.id !== BATTLE_DIM;
}
var nextBot = /* @__PURE__ */ new Map();
function tickBots(t) {
  for (const p of on2("doombot")) {
    if (deadPlayer2(p)) continue;
    if (!atHome(p)) {
      if (t % 100 === 0) actionbar(p, "\xA77The Doombots are falling on your own world. Go home first.");
      continue;
    }
    const want = Math.min(3, 8 - Math.floor(quest.at(p).prog)) - botsNear(p.dimension, p.location, 48).length;
    if (want <= 0 || t < (nextBot.get(p.id) ?? 0)) continue;
    const at3 = groundNear(p, 8, 16);
    nextBot.set(p.id, t + (at3 ? 70 : 100));
    if (at3) dropBot(p.dimension, at3, "spidey_story");
    else actionbar(p, "\xA77Get out in the open: the machines are looking for you.");
  }
}
function spotOf(p) {
  const raw = safe(() => p.getDynamicProperty(ORBIT));
  if (typeof raw !== "string") return void 0;
  return safe(() => JSON.parse(raw));
}
function setSpot(p, s) {
  safe(() => p.setDynamicProperty(ORBIT, s ? JSON.stringify(s) : void 0));
}
var siphonAt = /* @__PURE__ */ new Map();
function siphonNear(dim, at3, r = 8) {
  return (safe(() => dim.getEntities({ type: "spidey:siphon", location: at3, maxDistance: r }), []) ?? [])[0];
}
function tickSiphons(t) {
  for (const p of on2("siphon")) {
    if (deadPlayer2(p) || !atHome(p)) continue;
    const dim = p.dimension;
    let s = spotOf(p);
    if (!s || s.dim !== dim.id || Math.hypot(s.x - p.location.x, s.z - p.location.z) > 260) {
      const at3 = groundNear(p, 36, 58) ?? groundNear(p, 18, 32);
      if (!at3) {
        actionbar(p, "\xA77No open ground for the siphon here. Head somewhere open.");
        continue;
      }
      s = { ...at3, dim: dim.id };
      setSpot(p, s);
      tell(p, "\xA72Reality Siphon\xA7f detected. \xA77Follow the \u27A4 on the sidebar, or the green light in the sky.");
      psound(p, "spidey.horn", 0.7, 1.2);
    }
    const d = Math.hypot(s.x - p.location.x, s.z - p.location.z);
    if (d < 90) for (let y = 3; y < 44; y += 4) particle(dim, "spidey:siphon_beam", { x: s.x, y: s.y + y, z: s.z });
    if (d > 32) continue;
    let e = siphonNear(dim, s);
    if (!e) {
      if (t - (siphonAt.get(p.id) ?? -999) < 60) continue;
      siphonAt.set(p.id, t);
      const g = floorUnder(dim, V.add(s, { x: 0, y: 6, z: 0 }), 24) ?? s;
      e = safe(() => dim.spawnEntity("spidey:siphon", g));
      if (!e) continue;
      setSpot(p, { x: g.x, y: g.y, z: g.z, dim: dim.id });
      safe(() => {
        e.nameTag = "\xA72Reality Siphon";
      });
      particle(dim, "spidey:force_ring", V.add(g, { x: 0, y: 0.2, z: 0 }));
      sound(dim, "spidey.force", g, 1.6, 0.6);
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * Math.PI * 2 + 0.4;
        const at3 = floorUnder(dim, { x: g.x + Math.cos(a) * 5, y: g.y + 3, z: g.z + Math.sin(a) * 5 }, 16);
        if (at3) dropBot(dim, at3, "spidey_story");
      }
      tell(p, "\xA7fIts shield feeds on its guards. \xA77Break the \xA72Doombots\xA77, then the siphon.");
      continue;
    }
    if (t - (siphonAt.get(p.id) ?? -999) < 60) continue;
    siphonAt.delete(p.id);
    const guards = botsNear(dim, e.location, 26).length;
    const up = guards > 0;
    if (safe(() => e.getProperty("spidey:shield")) !== up) {
      safe(() => e.setProperty("spidey:shield", up));
      if (!up) {
        sound(dim, "spidey.shield_break", e.location, 1.6, 1);
        particle(dim, "spidey:force_burst", V.add(e.location, { x: 0, y: 1.4, z: 0 }));
        title(p, "", "\xA7aShield down. Smash the siphon!", 46);
      }
    }
    if (up) for (const b of botsNear(dim, e.location, 26)) flashLine(dim, 16, LINE_ZAP, () => valid(b) && valid(e) ? { at: V.add(b.location, { x: 0, y: 1.3, z: 0 }), to: V.add(e.location, { x: 0, y: 1.8, z: 0 }) } : void 0, 4);
  }
}
var witchHome;
function tickWitch2() {
  const hunters = on2("witch").filter((p) => atHome(p) && !deadPlayer2(p));
  if (!hunters.length) return;
  const lead = hunters[0];
  if (!witchHome) {
    const e = (safe(() => lead.dimension.getEntities({ type: "spidey:witch", location: lead.location, maxDistance: 80 }), []) ?? [])[0];
    if (e) witchHome = { dim: lead.dimension.id, at: { ...e.location } };
  }
  if (!witchHome || !hunters.some((p) => p.dimension.id === witchHome.dim && V.dist(p.location, witchHome.at) < 90)) {
    const at3 = groundNear(lead, 14, 22);
    if (!at3) {
      actionbar(lead, "\xA77She is waiting under the open sky.");
      return;
    }
    witchHome = { dim: lead.dimension.id, at: at3 };
  }
  const dim = world7.getDimension(witchHome.dim);
  keepBoss("witch", dim, "spidey:witch", witchHome.at, {
    near: 44,
    leash: 30,
    hunters,
    arrive: (e, first) => {
      particle(dim, "spidey:shockwave_dark", e.location);
      sound(dim, "spidey.rift", e.location, 1.6, 0.7);
      if (!first) {
        say2(e, "You came back. The page said you would.");
        return;
      }
      holdCourt(e, 146);
      system15.runTimeout(() => {
        for (const p of hunters) {
          if (valid(p) && valid(e)) {
            villainIntro(
              p,
              e,
              "Morwenna",
              "The witch who reads the last page first",
              "He told me you would come. He told me how it ends, too.",
              () => void 0
            );
          }
        }
      }, 4);
    }
  });
}
var HEART = () => V.add(toWorld(INFO.arena), { x: 0.5, y: 0, z: 0.5 });
var fight;
var endingUntil2 = 0;
function inDoomCity(p) {
  const q = quest.at(p);
  return q.saga === SAGA2 && q.obj >= 4 && inCity(p);
}
setDoomCheck(() => players().some((p) => valid(p) && quest.at(p).saga === SAGA2 && quest.at(p).obj >= 3 && inCity(p)));
var FRIENDS = [
  { v: 2, name: "\xA7eWolverine", hello: "You look like hell, kid. Good. Means you're paying attention." },
  { v: 3, name: "\xA7cDeadpool", hello: "Team-up! I'm contractually obligated to say I was never really a villain." }
];
var friendNext = /* @__PURE__ */ new Map();
function heartEntity(dim) {
  return (safe(() => dim.getEntities({ type: "spidey:world_heart", location: HEART(), maxDistance: 12 }), []) ?? [])[0];
}
function friends(dim) {
  return (safe(() => dim.getEntities({ type: "spidey:echo_spider" }), []) ?? []).filter(valid);
}
function clearCity() {
  const dim = world7.getDimension(CITY_DIM);
  for (const type of ["spidey:world_heart", "spidey:echo_spider", "spidey:doombot", "spidey:doom"]) {
    for (const e of safe(() => dim.getEntities({ type }), []) ?? []) {
      particle(dim, "spidey:force_burst", V.add(e.location, { x: 0, y: 1, z: 0 }));
      safe(() => e.remove());
    }
  }
  fight = void 0;
  clearSlot("doom");
}
var cleared = false;
function tickHeart(t) {
  const here = players().filter((p) => valid(p) && inDoomCity(p));
  if (!here.length) {
    if (!cleared && t > endingUntil2) {
      clearCity();
      cleared = true;
    }
    return;
  }
  cleared = false;
  if (t < endingUntil2) return;
  const dim = world7.getDimension(CITY_DIM);
  const heartPos = HEART();
  const near2 = here.filter((p) => V.dist(p.location, heartPos) < 34 && !deadPlayer2(p));
  if (here.some((p) => V.dist(p.location, heartPos) < 60) && !heartEntity(dim)) {
    const g = floorUnder(dim, V.add(heartPos, { x: 0, y: 4, z: 0 })) ?? heartPos;
    const h = safe(() => dim.spawnEntity("spidey:world_heart", g));
    if (h) safe(() => {
      h.nameTag = "\xA7aThe World Heart";
    });
  }
  const heart = heartEntity(dim);
  if (near2.length && heart) ensureFriends(dim, near2);
  tickFriends(dim, t);
  if (heart && t % 20 === 0) particle(dim, "spidey:heart_glow", V.add(heart.location, { x: 0, y: 1, z: 0 }));
  const defenders = near2.filter((p) => quest.kind(p) === "heart_wave");
  if (defenders.length && heart) tickWave(dim, heart, defenders, t);
  const fighters = here.filter((p) => quest.kind(p) === "doom_down");
  if (fighters.length && heart) tickDoomFight(dim, heart, fighters);
}
function ensureFriends(dim, near2) {
  const have = new Set(friends(dim).map((e) => safe(() => e.getProperty("spidey:variant"))));
  for (const f of FRIENDS) {
    if (have.has(f.v)) continue;
    const at3 = floorUnder(dim, V.add(HEART(), { x: f.v === 2 ? -4 : 4, y: 3, z: 3 })) ?? HEART();
    const e = safe(() => dim.spawnEntity("spidey:echo_spider", at3));
    if (!e) continue;
    safe(() => e.setProperty("spidey:variant", f.v));
    safe(() => {
      e.nameTag = f.name;
    });
    particle(dim, "spidey:echo_arrive", V.add(at3, { x: 0, y: 1, z: 0 }));
    sound(dim, f.v === 2 ? "spidey.snikt" : "spidey.teleport", at3, 1.2, 1);
    system15.runTimeout(() => near2.forEach((p) => valid(p) && safe(() => p.sendMessage(`${f.name}\xA7f: "${f.hello}"`))), 20 + f.v * 24);
  }
}
function tickFriends(dim, t) {
  const home = HEART();
  for (const e of friends(dim)) {
    if (V.dist(e.location, home) > 22) {
      particle(dim, "spidey:glitch", V.add(e.location, { x: 0, y: 1, z: 0 }));
      safe(() => e.teleport(floorUnder(dim, V.add(home, { x: rand(-5, 5), y: 3, z: rand(-5, 5) })) ?? home));
    }
    if ((friendNext.get(e.id) ?? 0) > t) continue;
    const logan = safe(() => e.getProperty("spidey:variant")) === 2;
    const reach = logan ? 3.6 : 16;
    const foe = (safe(() => dim.getEntities({ families: ["spidey_doom"], location: e.location, maxDistance: reach, closest: 1, excludeTags: [SUBDUED] }), []) ?? [])[0];
    if (!foe) continue;
    friendNext.set(e.id, t + (logan ? 24 : 34) + Math.floor(rand(0, 14)));
    const body = V.add(foe.location, { x: 0, y: 1.2, z: 0 });
    safe(() => e.teleport(e.location, { facingLocation: body }));
    safe(() => e.setProperty("spidey:anim", logan ? 9 : 14));
    system15.runTimeout(() => valid(e) && safe(() => e.setProperty("spidey:anim", 0)), 12);
    if (logan) {
      particle(dim, "spidey:claw_slash", body);
      sound(dim, "spidey.slash", body, 1, 0.9);
    } else {
      particle(dim, "spidey:muzzle", V.add(e.location, { x: 0, y: 1.4, z: 0 }));
      particle(dim, "spidey:hit_spark", body);
      sound(dim, "spidey.gunshot", e.location, 0.8, 1);
    }
    safe(() => foe.applyDamage(logan ? 9 : 6, { cause: EntityDamageCause5.entityAttack, damagingEntity: e }));
  }
}
function tickWave(dim, heart, team, t) {
  const wave = Math.min(...team.map((p) => Math.floor(quest.at(p).prog))) + 1;
  if (!fight || fight.wave !== wave) {
    fight = { wave, hp: Math.min(100, (fight?.hp ?? 100) + 30), left: 3 + wave, nextDrop: 0, pauseUntil: t + 70, low: false };
    for (const p of team) {
      title(p, `\xA7a\xA7lWAVE ${wave}/3`, "\xA7fKeep them off the World Heart", 50);
      psound(p, "spidey.horn", 0.8, 0.9 + wave * 0.08);
    }
    return;
  }
  if (t < fight.pauseUntil) return;
  const home = heart.location;
  if (fight.left > 0 && t >= fight.nextDrop) {
    const a = Math.random() * Math.PI * 2;
    const at3 = floorUnder(dim, { x: home.x + Math.cos(a) * 11, y: home.y + 6, z: home.z + Math.sin(a) * 11 }, 18);
    fight.nextDrop = t + 34 - wave * 4;
    if (at3) {
      fight.left--;
      dropBot(dim, at3, "spidey_story");
      fight.pauseUntil = Math.max(fight.pauseUntil, t);
      lastDrop = t;
    }
  }
  const bots = botsNear(dim, home, 40);
  const draining = bots.filter((b) => V.dist(b.location, home) < 4.6);
  if (draining.length) {
    fight.hp = Math.max(0, fight.hp - draining.length * 0.6);
    for (const b of draining) flashLine(dim, 8, LINE_ZAP, () => valid(b) ? { at: V.add(b.location, { x: 0, y: 1.3, z: 0 }), to: V.add(home, { x: 0, y: 1.2, z: 0 }) } : void 0, 3);
    if (t % 20 === 0) sound(dim, "spidey.core_hum", home, 1.2, 1.4);
    if (fight.hp < 40 && !fight.low) {
      fight.low = true;
      for (const p of team) title(p, "", "\xA7cThe heart is failing! Get them off it!", 46);
    }
  }
  if (fight.hp <= 0) {
    for (const b of bots) {
      particle(dim, "spidey:force_burst", V.add(b.location, { x: 0, y: 1, z: 0 }));
      safe(() => b.remove());
    }
    particle(dim, "spidey:force_ring", V.add(home, { x: 0, y: 0.3, z: 0 }));
    sound(dim, "spidey.shield_break", home, 2, 0.6);
    fight = { wave, hp: 100, left: 3 + wave, nextDrop: 0, pauseUntil: t + 100, low: false };
    for (const p of team) {
      title(p, "\xA7c\xA7lHEART OVERLOAD", "\xA7fIt threw them back. Hold the line again.", 60);
      tell(p, '\xA7eWolverine:\xA7f "On your feet. We go again."');
    }
    return;
  }
  if (fight.left <= 0 && !bots.length && t - lastDrop > 40) {
    particle(dim, "spidey:cosmic_spark", V.add(home, { x: 0, y: 1.4, z: 0 }));
    sound(dim, "spidey.cine_hit", home, 1.2, 1.2);
    const said = [
      `\xA7cDeadpool:\xA7f "That's one! Do we get a jingle? We should get a jingle."`,
      `\xA7eWolverine:\xA7f "They're testing us. The real thing's still up there."`,
      `\xA7eWolverine:\xA7f "...You smell that? Ozone. And cheap theatrics. He's here."`
    ];
    for (const p of team) {
      safe(() => p.sendMessage(said[Math.min(2, wave - 1)]));
      progress(p, "heart_wave");
    }
  }
}
var lastDrop = 0;
function tickDoomFight(dim, heart, fighters) {
  const home = V.add(heart.location, { x: 0, y: 0, z: -7 });
  const e = keepBoss("doom", dim, "spidey:doom", home, {
    near: 30,
    leash: 24,
    hunters: fighters.filter((p) => !deadPlayer2(p)),
    arrive: (d, first) => {
      particle(dim, "spidey:force_ring", V.add(d.location, { x: 0, y: 0.2, z: 0 }));
      particle(dim, "spidey:doom_rune", V.add(d.location, { x: 0, y: 0.1, z: 0 }));
      sound(dim, "spidey.doom_hit", d.location, 2, 1);
      if (!first) {
        say2(d, "Again? Very well. Doom has time. You do not.");
        return;
      }
      holdCourt(d, 146);
      system15.runTimeout(() => {
        for (const p of fighters) {
          if (valid(p) && valid(d)) {
            villainIntro(
              p,
              d,
              "Doctor Doom",
              "Sovereign of the last two universes",
              "Step away from it, child. One of us knows what it is for.",
              () => void 0
            );
          }
        }
      }, 4);
    }
  });
  if (e && frac(e) <= 0.15) doomFalls(e);
}
function onDoomHurt(e) {
  if (e.dimension.id !== CITY_DIM || system15.currentTick < endingUntil2) return;
  if (frac(e) <= 0.15 && on2("doom_down").some((p) => inCity(p))) doomFalls(e);
}
function doomFalls(e) {
  const t = system15.currentTick;
  if (t < endingUntil2) return;
  endingUntil2 = t + 380;
  const dim = world7.getDimension(CITY_DIM);
  if (e && valid(e)) {
    safe(() => e.addTag(SUBDUED));
    safe(() => e.setProperty("spidey:anim", 20));
    effect(e, "slowness", 400, 255, false);
    effect(e, "weakness", 400, 9, false);
  }
  for (const b of botsNear(dim, HEART(), 60)) safe(() => b.remove());
  const heart = heartEntity(dim)?.location ?? HEART();
  const team = on2("doom_down").filter((p) => inCity(p));
  for (const p of team) {
    doomWinsScene(p, e, heart, friends(dim), () => {
      if (!valid(p)) return;
      const d = data(p);
      d.stats.bosses++;
      save(p);
      exitCity(p);
      system15.runTimeout(() => {
        if (!valid(p)) return;
        tell(p, "\xA77You wake up at home. The clocks have all stopped at the same second, and the stars are in the wrong places.");
        progress(p, "doom_down");
      }, 40);
    });
  }
}
function ensureDoomRift(p) {
  if (inCity(p) || riftNear(p) || deadPlayer2(p)) return;
  if (wdata().cityBuilt) openRiftNear(p, void 0, "\xA72\xA7lDOOMSDAY", "\xA7fThe rift is open. The heart is on the other side.");
  else beginIncursionSaga(p);
}
var nextRift2 = /* @__PURE__ */ new Map();
function tickDoomsday() {
  const t = system15.currentTick;
  const any = players().some((p) => valid(p) && quest.at(p).saga === SAGA2);
  if (t % 200 === 0) sweepStrays();
  if (!any) {
    if (!cleared && t > endingUntil2) {
      clearCity();
      cleared = true;
    }
    return;
  }
  if (t % 20 === 0) {
    tickBots(t);
    tickSiphons(t);
    tickWitch2();
    for (const p of [...on2("heart_wave"), ...on2("doom_down")]) {
      if (inCity(p) || deadPlayer2(p) || t < endingUntil2) {
        nextRift2.set(p.id, t + 120);
        continue;
      }
      if (t < (nextRift2.get(p.id) ?? (nextRift2.set(p.id, t + 120), t + 120))) continue;
      nextRift2.set(p.id, t + 400);
      ensureDoomRift(p);
    }
  }
  tickHeart(t);
}
function sweepStrays() {
  for (const id of ["overworld", "nether", "the_end"]) {
    const dim = safe(() => world7.getDimension(id));
    if (!dim) continue;
    for (const type of ["spidey:doombot", "spidey:siphon", "spidey:witch"]) {
      for (const e of safe(() => dim.getEntities({ type }), []) ?? []) {
        if (type !== "spidey:siphon" && !e.hasTag("spidey_story") && !e.hasTag("spidey_minion")) continue;
        const wanted2 = players().some((p) => valid(p) && p.dimension.id === e.dimension.id && V.dist(p.location, e.location) < 120 && quest.at(p).saga === SAGA2);
        if (wanted2) continue;
        particle(dim, "spidey:force_burst", V.add(e.location, { x: 0, y: 1, z: 0 }));
        safe(() => e.remove());
      }
    }
  }
}
function onDoomDeath(type, where, dim) {
  const near2 = (kind, r) => on2(kind).filter((p) => p.dimension.id === dim.id && V.dist(p.location, where) < r);
  if (type === "spidey:doombot") {
    particle(dim, "spidey:doom_spark", V.add(where, { x: 0, y: 1, z: 0 }));
    particle(dim, "spidey:fx_metal", V.add(where, { x: 0, y: 0.8, z: 0 }));
    for (const p of near2("doombot", 56)) progress(p, "doombot");
  } else if (type === "spidey:siphon") {
    particle(dim, "spidey:force_ring", V.add(where, { x: 0, y: 0.3, z: 0 }));
    particle(dim, "spidey:fx_fireball", V.add(where, { x: 0, y: 1.4, z: 0 }));
    particle(dim, "spidey:cosmic_spark", V.add(where, { x: 0, y: 1.4, z: 0 }));
    sound(dim, "spidey.nova", where, 1.4, 1.3);
    for (const p of near2("siphon", 72)) {
      cmd(p, "camerashake add @s 0.35 0.5 positional");
      setSpot(p, void 0);
      siphonAt.delete(p.id);
      progress(p, "siphon");
    }
  } else if (type === "spidey:witch") {
    witchHome = void 0;
    clearSlot("witch");
    particle(dim, "spidey:shockwave_dark", where);
    particle(dim, "spidey:cosmic_nova", V.add(where, { x: 0, y: 1, z: 0 }));
    sound(dim, "spidey.echo", where, 1.6, 0.5);
    for (const p of near2("witch", 110)) {
      safe(() => p.sendMessage('\xA7dMorwenna:\xA7f "This... is not the page I read..."'));
      const d = data(p);
      d.stats.bosses++;
      save(p);
      progress(p, "witch");
    }
  } else if (type === "spidey:doom" && dim.id === CITY_DIM) {
    doomFalls(void 0);
  }
}
function doomTarget(p, kind) {
  if (kind === "siphon") {
    const s = spotOf(p);
    return s && s.dim === p.dimension.id ? { name: "Siphon", at: s } : void 0;
  }
  if (kind === "witch" && witchHome && witchHome.dim === p.dimension.id) return { name: "Morwenna", at: witchHome.at };
  if ((kind === "heart_wave" || kind === "doom_down") && inCity(p)) return { name: "World Heart", at: HEART() };
  return void 0;
}
function heartLines(p) {
  if (!fight || quest.kind(p) !== "heart_wave" || !inCity(p)) return [];
  const n = Math.max(0, Math.min(10, Math.round(fight.hp / 10)));
  const c = fight.hp > 60 ? "\xA7a" : fight.hp > 30 ? "\xA7e" : "\xA7c";
  return [`\xA7a\xA7lHEART \xA7r${c}${"|".repeat(n)}\xA78${"|".repeat(10 - n)} \xA7f${Math.ceil(fight.hp)}%`];
}
function resetDoomsday(p) {
  setSpot(p, void 0);
  siphonAt.delete(p.id);
  nextBot.delete(p.id);
  witchHome = void 0;
  clearSlot("witch");
  clearSlot("doom");
  fight = void 0;
}
function dropDoomsday(id) {
  siphonAt.delete(id);
  nextBot.delete(id);
  nextRift2.delete(id);
}

// src/villains.ts
import { EntityDamageCause as EntityDamageCause6, system as system16, world as world8 } from "@minecraft/server";
var VILLAIN_IDS = ["spidey:doc_ock", "spidey:sandman", "spidey:electro", "spidey:lizard", "spidey:goblin"];
var VILLAIN_NAMES = {
  "spidey:doc_ock": "Doctor Octopus",
  "spidey:sandman": "Sandman",
  "spidey:electro": "Electro",
  "spidey:lizard": "Lizard",
  "spidey:goblin": "Green Goblin"
};
var SUBDUED2 = "spidey_subdued";
var VBUFF2 = 1.5;
var SUBDUE_AT = 0.12;
var SUBDUE_TICKS = 600;
var A_LEAP2 = 1;
var A_ROAR3 = 2;
var A_AIM3 = 3;
var A_STUN3 = 4;
var A_SLAM2 = 5;
var A_SLASH3 = 9;
var A_UPPER3 = 10;
var A_LUNGE4 = 11;
var A_SPIN2 = 12;
var A_THROW4 = 13;
var brains4 = /* @__PURE__ */ new Map();
function brain4(e) {
  let b = brains4.get(e.id);
  if (!b) {
    const t = system16.currentTick;
    b = {
      next: {},
      busyUntil: t + 40,
      animUntil: 0,
      lastHurt: 0,
      phase: 0,
      subduedUntil: 0,
      curing: false,
      leaping: 0,
      quipAt: t + 200,
      orbit: rand(0, Math.PI * 2),
      storm: 0,
      hover: 0
    };
    if (safe(() => e.hasTag(SUBDUED2), false)) {
      b.subduedUntil = t + SUBDUE_TICKS;
      b.animUntil = b.subduedUntil;
      if (e.typeId === "spidey:goblin") b.phase = 2;
      safe(() => e.setProperty("spidey:anim", A_STUN3));
      for (const p of allNear(e.dimension, e.location, 48)) if (!hasCure(p)) giveReward(p, "spidey:cure_kit", 1);
    }
    b.home = safe(() => e.getDynamicProperty("spidey:home"));
    brains4.set(e.id, b);
  }
  return b;
}
function forgetVillain(id) {
  brains4.delete(id);
}
function isVillain(e) {
  return !!e && VILLAIN_IDS.includes(e.typeId);
}
function now2() {
  return system16.currentTick;
}
function nearestPlayer3(e, r) {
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
function playersNear2(dim, at3, r) {
  return safe(() => dim.getPlayers({ location: at3, maxDistance: r, excludeGameModes: ["Spectator", "Creative"] }), []) ?? [];
}
function allNear(dim, at3, r) {
  return safe(() => dim.getPlayers({ location: at3, maxDistance: r, excludeGameModes: ["Spectator"] }), []) ?? [];
}
function blink2(e, to, facing) {
  for (const dy of [0, 1, 2]) {
    const ok = safe(() => e.tryTeleport(V.add(to, { x: 0, y: dy, z: 0 }), { facingLocation: facing, checkForBlocks: true }), false);
    if (ok) return true;
  }
  return false;
}
function anim3(e, b, n, ticks) {
  safe(() => e.setProperty("spidey:anim", n));
  b.animUntil = now2() + ticks;
}
function setPhase(e, n) {
  safe(() => e.setProperty("spidey:phase", n));
}
function ready3(b, key) {
  const t = now2();
  return t >= b.busyUntil && t >= (b.next[key] ?? 0);
}
var vdebug = { on: false };
function use2(b, key, cd, busy) {
  const t = now2();
  if (vdebug.on) console.warn(`[spidey] villain move ${key} (phase ${b.phase})`);
  b.next[key] = t + Math.round(cd * (b.phase >= 1 ? 0.75 : 1));
  b.busyUntil = t + busy;
}
function hpFrac2(e) {
  const hp = healthOf(e);
  return hp ? hp.currentValue / hp.effectiveMax : 1;
}
function heal2(e, amount) {
  const hp = healthOf(e);
  if (hp && hp.currentValue > 0) safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount)));
}
function hurtP(p, e, dmg) {
  safe(() => p.applyDamage(dmg * VBUFF2, { cause: EntityDamageCause6.entityAttack, damagingEntity: e }));
}
function knock2(p, from, h, v) {
  const to = V.sub(p.location, from);
  const d = Math.hypot(to.x, to.z) || 1;
  setVelocity(p, { x: to.x / d * h, y: v, z: to.z / d * h });
}
function face2(e, at3) {
  safe(() => e.teleport(e.location, { facingLocation: V.add(at3, { x: 0, y: 1.2, z: 0 }) }));
}
function center(e) {
  return V.add(e.location, { x: 0, y: 1.1, z: 0 });
}
function telegraph3(dim, at3, pitch = 1) {
  particle(dim, "spidey:telegraph", V.add(at3, { x: 0, y: 0.1, z: 0 }));
  sound(dim, "spidey.sense", at3, 0.8, pitch);
}
function say3(e, msg) {
  const who = VILLAIN_NAMES[e.typeId] ?? "Villain";
  for (const p of allNear(e.dimension, e.location, 48)) safe(() => p.sendMessage(`\xA7c${who}:\xA7f "${msg}"`));
}
var QUIPS2 = {
  "spidey:doc_ock": [
    "Every variable accounted for. Except you, and you are about to be rounded down.",
    "Four arms, one brain. You never stood a chance.",
    "Stop jumping around! I am trying to do science!"
  ],
  "spidey:sandman": [
    "You can't punch the beach, kid.",
    "I just want to go home. You're making it hard.",
    "Every grain of me remembers how to hit back."
  ],
  "spidey:electro": [
    "I can feel every power line in this city.",
    "You want a spark? I'm the whole storm.",
    "Nobody ignores me now."
  ],
  "spidey:lizard": [
    "No more weakness. No more pain!",
    "Evolution doesn't wait for you to catch up.",
    "Hssss... come closer."
  ],
  "spidey:goblin": [
    "Little spider, you look so tired!",
    "Is it past your bedtime? Let me tuck you in!",
    "Oh, we're going to have SO much fun!"
  ]
};
function quip3(e, b) {
  if (now2() < b.quipAt) return;
  b.quipAt = now2() + 400 + Math.floor(rand(0, 300));
  say3(e, pick(QUIPS2[e.typeId] ?? ["..."]));
}
function lob(e, to, fx, dmg, r, flight = 14, boom = "spidey.heavy_impact") {
  const dim = e.dimension;
  const from = V.add(e.location, { x: 0, y: 2.2, z: 0 });
  for (let i = 1; i <= flight; i++) {
    system16.runTimeout(() => {
      const k = i / flight;
      particle(dim, fx, V.add(V.lerp(from, to, k), { x: 0, y: Math.sin(k * Math.PI) * 3.5, z: 0 }));
    }, i);
  }
  telegraph3(dim, to, 1.3);
  system16.runTimeout(() => {
    particle(dim, "spidey:shockwave", to);
    particle(dim, "spidey:smoke", V.add(to, { x: 0, y: 0.5, z: 0 }));
    sound(dim, boom, to, 2, 0.7);
    for (const p of playersNear2(dim, to, r)) {
      if (valid(e)) hurtP(p, e, dmg);
      knock2(p, to, 0.8, 0.45);
    }
  }, flight + 2);
}
function onVillainHurt(e, attacker) {
  const b = brain4(e);
  b.lastHurt = now2();
  if (b.subduedUntil || b.curing) return;
  const f = hpFrac2(e);
  if (f < 0.3) effect(e, "resistance", 60, 2, false);
  if (f > SUBDUE_AT) {
    if (attacker?.typeId === "minecraft:player" && Math.random() < 0.06) b.quipAt = 0;
    return;
  }
  subdue(e, b);
}
function subdue(e, b) {
  safe(() => e.addTag(SUBDUED2));
  b.subduedUntil = now2() + SUBDUE_TICKS;
  b.storm = 0;
  setPhase(e, e.typeId === "spidey:goblin" ? 2 : 0);
  anim3(e, b, A_STUN3, SUBDUE_TICKS);
  effect(e, "slowness", SUBDUE_TICKS, 6, false);
  effect(e, "weakness", SUBDUE_TICKS, 6, false);
  safe(() => e.clearVelocity());
  sound(e.dimension, "spidey.chapter", e.location, 1.2, 0.8);
  particle(e.dimension, "spidey:echo_burst", center(e));
  const name = VILLAIN_NAMES[e.typeId] ?? "Villain";
  for (const p of allNear(e.dimension, e.location, 48)) {
    title(p, "\xA7e\xA7lSUBDUED!", `\xA7fUse an \xA7bEcho Cure\xA7f on ${name}`, 70);
    tell(p, `\xA7e${name} is down! \xA7fHold an \xA7bEcho Cure\xA7f and press use within 8 blocks to send them home. \xA77(You have 30 seconds.)`);
    if (!hasCure(p)) {
      giveReward(p, "spidey:cure_kit", 1);
      if (countItem(p, "spidey:cure_kit")) tell(p, "\xA77An Echo Cure was added to your inventory.");
    }
    if (!countItem(p, "spidey:cure_kit")) tell(p, `\xA7eYour inventory is full: \xA7fhit ${name} to use the Echo Cure from your locker.`);
  }
}
function hasCure(p) {
  return haveItem(p, "spidey:cure_kit") > 0;
}
function cureByHit(p, e) {
  if (!isVillain(e) || !safe(() => e.hasTag(SUBDUED2), false)) return;
  if (!countItem(p, "spidey:cure_kit") && hasCure(p)) useCure(p);
}
function recover(e, b) {
  safe(() => e.removeTag(SUBDUED2));
  b.subduedUntil = 0;
  safe(() => e.removeEffect("slowness"));
  safe(() => e.removeEffect("weakness"));
  const hp = healthOf(e);
  if (hp) safe(() => hp.setCurrentValue(hp.effectiveMax * 0.35));
  anim3(e, b, A_ROAR3, 30);
  sound(e.dimension, "spidey.roar", e.location, 1.5, 1);
  say3(e, "Not... yet!");
  for (const p of allNear(e.dimension, e.location, 48)) actionbar2(p, "\xA7cThey got back up! \xA7fSubdue them again.");
}
function actionbar2(p, t) {
  safe(() => p.onScreenDisplay.setActionBar(t));
}
function useCure(p) {
  const near2 = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 8, tags: [SUBDUED2] }), []) ?? [];
  const e = near2.find((x) => isVillain(x));
  if (!e) {
    actionbar2(p, "\xA77Bring a villain down to \xA7e12% health\xA77 first, then use the \xA7bEcho Cure\xA77 next to them.");
    return false;
  }
  const b = brain4(e);
  if (b.curing) return false;
  b.curing = true;
  cureSequence(p, e, b);
  return true;
}
function cureSequence(p, e, b) {
  const dim = e.dimension;
  const at3 = e.location;
  const name = VILLAIN_NAMES[e.typeId] ?? "Villain";
  const type = e.typeId;
  sound(dim, "spidey.cure", at3, 1.5, 1);
  flashLine(dim, 30, LINE_WEB, () => valid(p) && valid(e) ? { at: V.add(p.location, { x: 0, y: 1.3, z: 0 }), to: center(e) } : void 0, 4);
  for (let k = 0; k < 6; k++) system16.runTimeout(() => valid(e) && particle(dim, "spidey:cure_swirl", e.location), k * 8);
  system16.runTimeout(() => {
    particle(dim, "spidey:cure_beam", at3);
    particle(dim, "spidey:echo_arrive", V.add(at3, { x: 0, y: 1, z: 0 }));
    sound(dim, "spidey.rift", at3, 1.2, 1.4);
    sound(dim, "spidey.echo", at3, 1.2, 0.9);
    if (valid(p)) spendItem(p, "spidey:cure_kit", 1);
    const id = safe(() => e.id);
    if (valid(e)) safe(() => e.remove());
    if (id) brains4.delete(id);
    cured(type, at3, dim, name);
  }, 52);
}
var lastCured = /* @__PURE__ */ new Map();
function cured(type, at3, dim, name) {
  if (now2() - (lastCured.get(type) ?? -9999) < 100) return;
  lastCured.set(type, now2());
  const key = "cure_" + type.slice(7);
  for (const p of allNear(dim, at3, 64)) {
    title(p, "\xA7b\xA7lCURED", `\xA7f${name} \xA77goes home`, 70);
    tell(p, `\xA7b${name} is cured\xA7f and back in their own universe. \xA76+3 Suit Tokens\xA7f, \xA7e+200 XP`);
    giveReward(p, "spidey:suit_token", 3);
    if (type === "spidey:electro") giveReward(p, "spidey:electro_core", 4);
    if (type === "spidey:goblin") giveReward(p, "spidey:goblin_tech", 4);
    addXp(p, 200, "Villain cured");
    const d = data(p);
    d.stats.bosses++;
    save(p);
    progress(p, key);
  }
  if (type === "spidey:goblin") {
    system16.runTimeout(() => {
      const near2 = allNear(dim, at3, 64);
      if (!near2.length) removeAllies(dim, at3);
      for (const p of near2) echoFarewell(p, () => removeAllies(dim, at3));
    }, 70);
    system16.runTimeout(() => removeAllies(dim, at3), 260);
  }
}
function onVillainDeath(type, at3, dim) {
  if (!VILLAIN_IDS.includes(type)) return;
  particle(dim, "spidey:echo_arrive", V.add(at3, { x: 0, y: 1, z: 0 }));
  cured(type, at3, dim, VILLAIN_NAMES[type]);
}
function common(e, b) {
  const t = now2();
  if (b.animUntil && t > b.animUntil && !b.subduedUntil) {
    safe(() => e.setProperty("spidey:anim", 0));
    b.animUntil = 0;
  }
  if (b.curing) return void 0;
  if (b.subduedUntil) {
    if (t % 10 === 0) {
      particle(e.dimension, "spidey:echo_beam", e.location);
      const left = Math.ceil((b.subduedUntil - t) / 20);
      for (const p of allNear(e.dimension, e.location, 24)) actionbar2(p, `\xA7e${VILLAIN_NAMES[e.typeId]} subdued \xA77\xB7 \xA7bEcho Cure\xA7f: \xA7e${left}s`);
    }
    if (t >= b.subduedUntil) recover(e, b);
    return void 0;
  }
  const target = nearestPlayer3(e, 40);
  if (target) quip3(e, b);
  return target;
}
function tickOck(e) {
  const dim = e.dimension;
  const b = brain4(e);
  const target = common(e, b);
  if (!target) return;
  const t = now2();
  const dist = V.dist(e.location, target.location);
  if (b.phase === 0 && hpFrac2(e) < 0.5) {
    b.phase = 1;
    anim3(e, b, A_ROAR3, 30);
    say3(e, "It is stable! Look at it! It is STABLE!");
    sound(dim, "spidey.electric_hum", e.location, 1.5, 0.6);
    b.busyUntil = t + 30;
    return;
  }
  if (b.leaping && t - b.leaping > 8 && safe(() => e.isOnGround)) {
    b.leaping = 0;
    anim3(e, b, A_SLAM2, 14);
    particle(dim, "spidey:shockwave", e.location);
    sound(dim, "spidey.heavy_impact", e.location, 2, 0.6);
    cmd(e, "camerashake add @a[r=12] 0.5 0.4 positional");
    for (const p of playersNear2(dim, e.location, 5)) {
      hurtP(p, e, 9);
      knock2(p, e.location, 1, 0.6);
    }
    return;
  }
  if (b.phase >= 1 && ready3(b, "reactor") && dist < 14) {
    use2(b, "reactor", 360, 70);
    anim3(e, b, A_ROAR3, 60);
    say3(e, "Feel the heat of a star!");
    for (let k = 0; k < 12; k++) {
      system16.runTimeout(() => {
        if (!valid(e)) return;
        const c = V.add(e.location, { x: 0, y: 3.2, z: 0 });
        particle(dim, "spidey:reactor", c);
        if (k % 3 === 0) sound(dim, "spidey.electric_hum", c, 1.2, 0.5 + k * 0.05);
        for (const p of playersNear2(dim, c, 12)) {
          const to = V.sub(c, p.location);
          const d = Math.max(1, V.len(to));
          setVelocity(p, { x: to.x / d * 0.45, y: 0.12, z: to.z / d * 0.45 });
          if (d < 3 && k % 3 === 0) hurtP(p, e, 3);
        }
      }, k * 5);
    }
    return;
  }
  if (dist < 7 && ready3(b, "smash")) {
    use2(b, "smash", 60, 22);
    face2(e, target.location);
    anim3(e, b, A_SLAM2, 18);
    const spot = target.location;
    telegraph3(dim, spot);
    sound(dim, "spidey.servo", e.location, 1.2, 1);
    system16.runTimeout(() => {
      if (!valid(e)) return;
      particle(dim, "spidey:shockwave", spot);
      sound(dim, "spidey.heavy_impact", spot, 1.6, 0.8);
      for (const p of playersNear2(dim, spot, 2.6)) {
        hurtP(p, e, 9);
        knock2(p, spot, 0.6, 0.7);
      }
    }, 11);
    return;
  }
  if (dist < 10 && ready3(b, "grab")) {
    use2(b, "grab", 150, 34);
    face2(e, target.location);
    anim3(e, b, A_AIM3, 14);
    sound(dim, "spidey.servo", e.location, 1.2, 1.3);
    flashLine(dim, 12, LINE_ZAP, () => valid(e) && valid(target) ? { at: V.add(e.location, { x: 0, y: 2.2, z: 0 }), to: center(target) } : void 0, 2);
    for (let k = 0; k < 8; k++) {
      system16.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        const to = V.sub(V.add(e.location, { x: 0, y: 2, z: 0 }), target.location);
        const d = Math.max(1, V.len(to));
        setVelocity(target, { x: to.x / d * 0.6, y: to.y / d * 0.4 + 0.1, z: to.z / d * 0.6 });
      }, k);
    }
    system16.runTimeout(() => {
      if (!valid(e) || !valid(target)) return;
      anim3(e, b, A_THROW4, 14);
      sound(dim, "spidey.whoosh", e.location, 1.2, 0.8);
      hurtP(target, e, 7);
      const look = e.getViewDirection();
      setVelocity(target, { x: look.x * 1.6, y: 0.75, z: look.z * 1.6 });
    }, 12);
    return;
  }
  if (dist >= 6 && dist < 22 && ready3(b, "debris")) {
    use2(b, "debris", 150, 26);
    face2(e, target.location);
    anim3(e, b, A_THROW4, 16);
    sound(dim, "spidey.servo", e.location, 1, 0.9);
    const lead = V.add(target.location, V.mul(safe(() => target.getVelocity(), V.zero()) ?? V.zero(), 10));
    system16.runTimeout(() => valid(e) && lob(e, lead, "spidey:smoke", 8, 2.8, 14), 6);
    return;
  }
  if (dist < 5 && ready3(b, "spin")) {
    use2(b, "spin", 220, 40);
    anim3(e, b, A_SPIN2, 34);
    telegraph3(dim, e.location, 0.8);
    for (let k = 1; k <= 6; k++) {
      system16.runTimeout(() => {
        if (!valid(e)) return;
        sound(dim, "spidey.whoosh", e.location, 1, 0.7 + k * 0.05);
        for (const p of playersNear2(dim, e.location, 4.6)) {
          hurtP(p, e, 3);
          knock2(p, e.location, 0.7, 0.3);
        }
      }, 4 + k * 5);
    }
    return;
  }
  if (dist > 8 && ready3(b, "climb")) {
    use2(b, "climb", 320, 30);
    anim3(e, b, A_LEAP2, 30);
    sound(dim, "spidey.servo", e.location, 1.4, 0.8);
    const to = V.sub(target.location, e.location);
    const h = Math.hypot(to.x, to.z) || 1;
    safe(() => e.applyImpulse({ x: to.x / h * Math.min(1.8, h / 8), y: 1.25, z: to.z / h * Math.min(1.8, h / 8) }));
    b.leaping = t;
    telegraph3(dim, target.location, 0.9);
  }
}
function tickSandman(e) {
  const dim = e.dimension;
  const b = brain4(e);
  const target = common(e, b);
  if (!target) {
    if (b.storm && now2() > b.storm) endStorm(e, b);
    return;
  }
  const t = now2();
  const dist = V.dist(e.location, target.location);
  if (b.phase === 0 && hpFrac2(e) < 0.5) {
    b.phase = 1;
    setPhase(e, 2);
    anim3(e, b, A_ROAR3, 40);
    sound(dim, "spidey.sand", e.location, 2, 0.5);
    sound(dim, "spidey.roar", e.location, 1.5, 0.6);
    particle(dim, "spidey:sand_storm", e.location);
    say3(e, "You want big? I'll give you big.");
    effect(e, "resistance", 99999, 0, false);
    b.busyUntil = t + 40;
    return;
  }
  const giant = b.phase >= 1;
  if (b.storm) {
    if (t > b.storm) endStorm(e, b);
    else if (t % 10 === 0) {
      particle(dim, "spidey:sand_storm", e.location);
      heal2(e, 4);
      for (const p of playersNear2(dim, e.location, 10)) {
        effect(p, "blindness", 30, 0, false);
        if (t % 20 === 0) hurtP(p, e, 1.5);
      }
    }
  }
  if (dist < (giant ? 6 : 4.5) && ready3(b, "hammer")) {
    use2(b, "hammer", 70, 24);
    face2(e, target.location);
    anim3(e, b, A_SLAM2, 20);
    const spot = V.add(e.location, V.mul(V.norm({ x: target.location.x - e.location.x, y: 0, z: target.location.z - e.location.z }), 2.2));
    telegraph3(dim, spot, 0.8);
    sound(dim, "spidey.sand", e.location, 1.4, 1.2);
    system16.runTimeout(() => {
      if (!valid(e)) return;
      particle(dim, "spidey:sand_burst", spot);
      particle(dim, "spidey:shockwave", spot);
      sound(dim, "spidey.heavy_impact", spot, 2, 0.5);
      cmd(e, "camerashake add @a[r=10] 0.4 0.3 positional");
      for (const p of playersNear2(dim, spot, giant ? 4.5 : 3.2)) {
        hurtP(p, e, giant ? 13 : 10);
        knock2(p, spot, 0.9, 0.5);
      }
    }, 12);
    return;
  }
  if (dist < 3.6 && ready3(b, "upper")) {
    use2(b, "upper", 100, 16);
    face2(e, target.location);
    anim3(e, b, A_UPPER3, 14);
    sound(dim, "spidey.sand", e.location, 1.2, 1.4);
    system16.runTimeout(() => {
      if (!valid(e) || !valid(target) || V.dist(e.location, target.location) > 4.2) return;
      hurtP(target, e, 8);
      setVelocity(target, { x: 0, y: 1.15, z: 0 });
      particle(dim, "spidey:sand_burst", center(target));
    }, 7);
    return;
  }
  if (dist >= 5 && dist < 20 && ready3(b, "wave")) {
    use2(b, "wave", 160, 26);
    face2(e, target.location);
    anim3(e, b, A_LUNGE4, 16);
    const from = e.location;
    const dir = V.norm({ x: target.location.x - from.x, y: 0, z: target.location.z - from.z });
    sound(dim, "spidey.sand", from, 2, 0.8);
    const hit = /* @__PURE__ */ new Set();
    for (let k = 1; k <= 14; k++) {
      system16.runTimeout(() => {
        if (!valid(e)) return;
        const at3 = V.add(from, V.mul(dir, k * 1.5));
        particle(dim, "spidey:sand_burst", at3);
        for (const p of playersNear2(dim, at3, 2.2)) {
          if (hit.has(p.id) || Math.abs(p.location.y - at3.y) > 2.5) continue;
          hit.add(p.id);
          hurtP(p, e, 8);
          knock2(p, from, 1.1, 0.55);
        }
      }, k);
    }
    return;
  }
  if (!b.storm && dist < 12 && ready3(b, "storm")) {
    use2(b, "storm", 420, 30);
    b.storm = t + 120;
    setPhase(e, giant ? 2 : 1);
    anim3(e, b, A_ROAR3, 26);
    sound(dim, "spidey.sand", e.location, 2, 0.6);
    say3(e, "Can't hit what you can't see.");
    for (const p of playersNear2(dim, e.location, 24)) actionbar2(p, "\xA76SANDSTORM! \xA7fGet out of the storm (10 blocks)");
    return;
  }
  if (!giant && dist > 6 && ready3(b, "burrow")) {
    use2(b, "burrow", 280, 50);
    setPhase(e, 1);
    effect(e, "invisibility", 34, 0, false);
    particle(dim, "spidey:sand_burst", e.location);
    sound(dim, "spidey.sand", e.location, 1.5, 0.7);
    system16.runTimeout(() => {
      if (!valid(e) || !valid(target)) return;
      const under = target.location;
      telegraph3(dim, under, 1.2);
      particle(dim, "spidey:sand_puff", under);
      system16.runTimeout(() => {
        if (!valid(e)) return;
        safe(() => e.teleport(under));
        setPhase(e, 0);
        safe(() => e.removeEffect("invisibility"));
        anim3(e, b, A_UPPER3, 14);
        particle(dim, "spidey:sand_burst", under);
        sound(dim, "spidey.heavy_impact", under, 1.5, 1.1);
        for (const p of playersNear2(dim, under, 2.4)) {
          hurtP(p, e, 10);
          setVelocity(p, { x: 0, y: 1.2, z: 0 });
        }
      }, 16);
    }, 18);
  }
}
function endStorm(e, b) {
  b.storm = 0;
  setPhase(e, b.phase >= 1 ? 2 : 0);
}
function tickElectro(e) {
  const dim = e.dimension;
  const b = brain4(e);
  const target = common(e, b);
  if (!target) return;
  const t = now2();
  const dist = V.dist(e.location, target.location);
  if (t % 20 === 0 && safe(() => e.isInWater)) {
    safe(() => e.applyDamage(6));
    particle(dim, "spidey:electric_ring", e.location);
    sound(dim, "spidey.zap", e.location, 1.2, 0.6);
  }
  if (b.phase === 0 && hpFrac2(e) < 0.5) {
    b.phase = 1;
    anim3(e, b, A_ROAR3, 30);
    say3(e, "Let's see how you do against the WHOLE grid!");
    sound(dim, "spidey.thunder", e.location, 2, 1);
    particle(dim, "spidey:electric_ring", e.location);
    b.busyUntil = t + 30;
    return;
  }
  if (b.phase >= 1 && t % 2 === 0) {
    const ground = safe(() => dim.getTopmostBlock({ x: Math.floor(e.location.x), z: Math.floor(e.location.z) }, Math.floor(e.location.y) + 1));
    const want = (ground ? ground.location.y + 1 : e.location.y) + 3.2 + Math.sin(t * 0.08) * 0.4;
    if (e.location.y < want) safe(() => e.applyImpulse({ x: 0, y: Math.min(0.12, (want - e.location.y) * 0.08), z: 0 }));
    effect(e, "slow_falling", 30, 0, false);
    if (t % 6 === 0) particle(dim, "spidey:electric", V.add(e.location, { x: 0, y: -0.2, z: 0 }));
  }
  const hand2 = () => V.add(e.location, { x: 0, y: 1.6, z: 0 });
  if (dist < 26 && ready3(b, "bolt")) {
    use2(b, "bolt", 40, 14);
    face2(e, target.location);
    anim3(e, b, A_AIM3, 12);
    particle(dim, "spidey:electric", hand2());
    sound(dim, "spidey.electric_hum", e.location, 0.8, 1.6);
    system16.runTimeout(() => {
      if (!valid(e) || !valid(target)) return;
      flashLine(dim, 5, LINE_ZAP, () => valid(e) && valid(target) ? { at: hand2(), to: center(target) } : void 0, 1);
      sound(dim, "spidey.zap", target.location, 1.2, 1);
      particle(dim, "spidey:electric", center(target));
      hurtP(target, e, 6);
      effect(target, "slowness", 20, 1, false);
    }, 7);
    return;
  }
  if (dist < 18 && ready3(b, "chain")) {
    use2(b, "chain", 150, 24);
    face2(e, target.location);
    anim3(e, b, A_AIM3, 16);
    sound(dim, "spidey.electric_hum", e.location, 1, 1.2);
    const hits = playersNear2(dim, target.location, 10).slice(0, 3);
    if (hits.length === 1) hits.push(hits[0]);
    hits.forEach((p, k) => {
      system16.runTimeout(() => {
        if (!valid(e) || !valid(p)) return;
        const from = k === 0 ? hand2() : center(hits[k - 1]);
        flashLine(dim, 5, LINE_ZAP, () => ({ at: from, to: center(p) }), 1);
        sound(dim, "spidey.zap", p.location, 1, 1.2 + k * 0.1);
        hurtP(p, e, 5);
      }, 8 + k * 5);
    });
    return;
  }
  if (dist > 5 && dist < 20 && ready3(b, "dash")) {
    use2(b, "dash", 170, 20);
    const from = e.location;
    const behind = V.add(target.location, V.mul(V.norm({ x: target.location.x - from.x, y: 0, z: target.location.z - from.z }), 2.2));
    line(dim, "spidey:electric", V.add(from, { x: 0, y: 1, z: 0 }), V.add(behind, { x: 0, y: 1, z: 0 }), 0.8, 30);
    sound(dim, "spidey.thunder", from, 1, 1.6);
    if (!blink2(e, behind, target.location)) blink2(e, V.lerp(from, target.location, 0.8), target.location);
    system16.runTimeout(() => {
      if (!valid(e) || !valid(target) || V.dist(e.location, target.location) > 3.5) return;
      anim3(e, b, A_SLASH3, 8);
      hurtP(target, e, 7);
      knock2(target, e.location, 0.8, 0.4);
      particle(dim, "spidey:electric", center(target));
    }, 5);
    return;
  }
  if (dist < 7 && ready3(b, "ring")) {
    use2(b, "ring", 220, 34);
    anim3(e, b, A_ROAR3, 24);
    telegraph3(dim, e.location, 1.5);
    sound(dim, "spidey.electric_hum", e.location, 1.6, 0.8);
    system16.runTimeout(() => {
      if (!valid(e)) return;
      particle(dim, "spidey:electric_ring", e.location);
      sound(dim, "spidey.thunder", e.location, 1.6, 1.2);
      for (const p of playersNear2(dim, e.location, 6.5)) {
        hurtP(p, e, 10);
        knock2(p, e.location, 1.2, 0.5);
      }
    }, 20);
    return;
  }
  if (dist < 24 && ready3(b, "storm")) {
    use2(b, "storm", 300, 40);
    anim3(e, b, A_ROAR3, 30);
    say3(e, "Look up!");
    const spots = [
      target.location,
      V.add(target.location, { x: rand(-3, 3), y: 0, z: rand(-3, 3) }),
      V.add(target.location, { x: rand(-4, 4), y: 0, z: rand(-4, 4) })
    ];
    spots.forEach((s, k) => {
      system16.runTimeout(() => valid(e) && telegraph3(dim, s, 1.6), k * 4);
      system16.runTimeout(() => {
        if (!valid(e)) return;
        line(dim, "spidey:electric", V.add(s, { x: 0, y: 14, z: 0 }), s, 0.7, 24);
        particle(dim, "spidey:electric_ring", s);
        sound(dim, "spidey.thunder", s, 2, 1);
        for (const p of playersNear2(dim, s, 2.3)) hurtP(p, e, 9);
      }, 26 + k * 4);
    });
  }
}
function tickLizard(e) {
  const dim = e.dimension;
  const b = brain4(e);
  const target = common(e, b);
  if (!target) return;
  const t = now2();
  const dist = V.dist(e.location, target.location);
  if (t - b.lastHurt > 80 && t % 20 === 0 && hpFrac2(e) < 1) {
    heal2(e, 6);
    particle(dim, "spidey:lizard_goo", center(e));
  }
  if (b.phase === 0 && hpFrac2(e) < 0.5) {
    b.phase = 1;
    anim3(e, b, A_ROAR3, 30);
    sound(dim, "spidey.hiss", e.location, 2, 0.7);
    effect(e, "speed", 99999, 1, false);
    say3(e, "Hssss... I am the next step!");
    b.busyUntil = t + 30;
    return;
  }
  if (b.leaping && t - b.leaping > 6 && safe(() => e.isOnGround)) {
    b.leaping = 0;
    anim3(e, b, A_SLAM2, 10);
    particle(dim, "spidey:shockwave", e.location);
    for (const p of playersNear2(dim, e.location, 3)) {
      hurtP(p, e, 9);
      knock2(p, e.location, 0.5, 0.3);
      effect(p, "slowness", 30, 2, false);
    }
    return;
  }
  if (dist < 3.8 && ready3(b, "claws")) {
    use2(b, "claws", 50, 26);
    for (let k = 0; k < 3; k++) {
      system16.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        face2(e, target.location);
        anim3(e, b, k === 2 ? A_UPPER3 : A_SLASH3, 6);
        sound(dim, "spidey.slash", e.location, 1, 0.8 + k * 0.1);
        if (V.dist(e.location, target.location) < 4) {
          hurtP(target, e, 5);
          particle(dim, "spidey:claw_slash", center(target));
          if (k === 2) knock2(target, e.location, 0.7, 0.5);
        }
      }, k * 7);
    }
    return;
  }
  if (dist < 5.5 && ready3(b, "tail")) {
    use2(b, "tail", 120, 22);
    anim3(e, b, A_SPIN2, 18);
    telegraph3(dim, e.location, 0.7);
    sound(dim, "spidey.whoosh", e.location, 1.4, 0.6);
    system16.runTimeout(() => {
      if (!valid(e)) return;
      for (const p of playersNear2(dim, e.location, 5.2)) {
        hurtP(p, e, 8);
        knock2(p, e.location, 1.4, 0.45);
      }
    }, 9);
    return;
  }
  if (dist >= 5 && dist < 16 && ready3(b, "pounce")) {
    use2(b, "pounce", 140, 24);
    face2(e, target.location);
    anim3(e, b, A_LEAP2, 20);
    sound(dim, "spidey.hiss", e.location, 1.4, 1.2);
    const to = V.sub(target.location, e.location);
    const h = Math.hypot(to.x, to.z) || 1;
    safe(() => e.applyImpulse({ x: to.x / h * Math.min(1.7, h / 7), y: 0.7, z: to.z / h * Math.min(1.7, h / 7) }));
    b.leaping = t;
    return;
  }
  if (dist < 12 && ready3(b, "roar")) {
    use2(b, "roar", 280, 30);
    anim3(e, b, A_ROAR3, 28);
    sound(dim, "spidey.hiss", e.location, 2, 0.5);
    sound(dim, "spidey.roar", e.location, 1.5, 0.8);
    for (const p of playersNear2(dim, e.location, 11)) {
      effect(p, "slowness", 80, 1, false);
      effect(p, "weakness", 80, 0, false);
      safe(() => p.camera.fade({ fadeColor: { red: 0.1, green: 0.3, blue: 0.05 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.05, fadeOutTime: 0.4 } }));
    }
  }
}
function tickGoblin(e) {
  const dim = e.dimension;
  const b = brain4(e);
  const target = common(e, b);
  if (!target) return;
  const t = now2();
  const dist = V.dist(e.location, target.location);
  if (b.phase === 0 && hpFrac2(e) < 0.45) {
    b.phase = 2;
    setPhase(e, 2);
    anim3(e, b, A_ROAR3, 30);
    particle(dim, "spidey:shockwave", e.location);
    particle(dim, "spidey:smoke", e.location);
    sound(dim, "spidey.shatter", e.location, 2, 0.8);
    sound(dim, "spidey.cackle", e.location, 2, 0.9);
    say3(e, "My glider! Oh, you'll pay for that. In pieces!");
    effect(e, "speed", 99999, 1, false);
    b.busyUntil = t + 30;
    return;
  }
  const flying = b.phase === 0;
  if (dist < 22 && ready3(b, "pumpkin")) {
    use2(b, "pumpkin", flying ? 50 : 70, 14);
    face2(e, target.location);
    anim3(e, b, A_THROW4, 12);
    if (Math.random() < 0.3) sound(dim, "spidey.cackle", e.location, 1.6, 1.1);
    const lead = V.add(target.location, V.mul(safe(() => target.getVelocity(), V.zero()) ?? V.zero(), 8));
    system16.runTimeout(() => {
      if (!valid(e)) return;
      lob(e, lead, "spidey:pumpkin", 7, 3.2, 12);
      system16.runTimeout(() => particle(dim, "spidey:pumpkin_flash", V.add(lead, { x: 0, y: 0.5, z: 0 })), 14);
    }, 5);
    return;
  }
  if (dist < 20 && ready3(b, "bats")) {
    use2(b, "bats", 170, 20);
    anim3(e, b, A_THROW4, 14);
    sound(dim, "spidey.cackle", e.location, 1.4, 1.3);
    for (let n = 0; n < 5; n++) {
      const off = { x: rand(-1.5, 1.5), y: rand(-0.5, 1), z: rand(-1.5, 1.5) };
      const from = V.add(e.location, { x: 0, y: 1.6, z: 0 });
      const hit = { done: false };
      for (let k = 1; k <= 16; k++) {
        system16.runTimeout(() => {
          if (!valid(target) || hit.done) return;
          const to = V.add(center(target), off);
          const at3 = V.lerp(from, to, k / 16);
          particle(dim, "spidey:razor_bat", at3);
          if (V.dist(at3, center(target)) < 1.6) {
            hit.done = true;
            if (valid(e)) hurtP(target, e, 2.5);
            effect(target, "wither", 30, 0, false);
            sound(dim, "spidey.slash", at3, 0.8, 1.6);
          }
        }, n * 3 + k);
      }
    }
    return;
  }
  if (flying && dist > 4 && dist < 22 && ready3(b, "ram")) {
    use2(b, "ram", 200, 30);
    const from = e.location;
    const end = V.add(target.location, { x: 0, y: 0.5, z: 0 });
    telegraph3(dim, target.location, 1.2);
    line(dim, "spidey:goblin_jet", from, end, 1.2, 20);
    sound(dim, "spidey.glider_jet", from, 2, 1.1);
    b.hover = t + 26;
    for (let k = 1; k <= 12; k++) {
      system16.runTimeout(() => {
        if (!valid(e)) return;
        const at3 = V.lerp(from, end, k / 12);
        safe(() => e.teleport(at3, { facingLocation: end }));
        particle(dim, "spidey:goblin_jet", at3);
        if (k === 12) {
          for (const p of playersNear2(dim, at3, 2.4)) {
            hurtP(p, e, 10);
            knock2(p, from, 1.3, 0.6);
          }
        }
      }, 8 + k);
    }
    return;
  }
  if (dist < 4 && ready3(b, "shock")) {
    use2(b, "shock", flying ? 120 : 80, 16);
    face2(e, target.location);
    anim3(e, b, A_SLASH3, 10);
    sound(dim, "spidey.zap", e.location, 1.2, 0.8);
    system16.runTimeout(() => {
      if (!valid(e) || !valid(target) || V.dist(e.location, target.location) > 4.5) return;
      flashLine(dim, 4, LINE_ZAP, () => valid(e) && valid(target) ? { at: V.add(e.location, { x: 0, y: 1.2, z: 0 }), to: center(target) } : void 0, 1);
      hurtP(target, e, 6);
      effect(target, "slowness", 25, 4, false);
      particle(dim, "spidey:electric", center(target));
    }, 5);
    return;
  }
  if (!flying && dist < 3.5 && ready3(b, "combo")) {
    use2(b, "combo", 60, 22);
    for (let k = 0; k < 3; k++) {
      system16.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        face2(e, target.location);
        anim3(e, b, k === 2 ? A_UPPER3 : A_SLASH3, 6);
        sound(dim, "spidey.punch", e.location, 1, 0.8 + k * 0.1);
        if (V.dist(e.location, target.location) < 3.8) {
          hurtP(target, e, k === 2 ? 7 : 4);
          if (k === 2) knock2(target, e.location, 0.8, 0.6);
        }
      }, k * 7);
    }
    return;
  }
  if (!flying && dist > 6 && dist < 16 && ready3(b, "leap")) {
    use2(b, "leap", 160, 22);
    anim3(e, b, A_LEAP2, 20);
    sound(dim, "spidey.cackle", e.location, 1.2, 1.4);
    const to = V.sub(target.location, e.location);
    const h = Math.hypot(to.x, to.z) || 1;
    safe(() => e.applyImpulse({ x: to.x / h * Math.min(1.6, h / 7), y: 0.8, z: to.z / h * Math.min(1.6, h / 7) }));
  }
}
function flyGoblin(e) {
  const b = brain4(e);
  if (b.phase !== 0 || b.subduedUntil || b.curing || now2() < b.hover) return;
  const target = nearestPlayer3(e, 48);
  const t = now2();
  b.home ?? (b.home = e.location);
  const base = target ? target.location : b.home;
  b.orbit += 0.025;
  const ground = safe(() => e.dimension.getTopmostBlock({ x: Math.floor(base.x), z: Math.floor(base.z) }, Math.floor(base.y) + 10));
  const floorY = ground ? ground.location.y + 1 : base.y;
  const want = {
    x: base.x + Math.cos(b.orbit) * 9,
    y: Math.min(Math.max(floorY, base.y), base.y + 14) + (target ? 6 : 4) + Math.sin(t * 0.07) * 0.8,
    z: base.z + Math.sin(b.orbit) * 9
  };
  const to = V.sub(want, e.location);
  const d = V.len(to);
  const step = d > 0.05 ? V.mul(to, Math.min(1, 0.55 / d)) : V.zero();
  const next = V.add(e.location, step);
  const look = target ? V.add(target.location, { x: 0, y: 1, z: 0 }) : V.add(next, step);
  const solid2 = isSolid(e.dimension, V.add(next, { x: 0, y: 0.5, z: 0 }));
  const to2 = solid2 ? V.add(e.location, { x: 0, y: 0.55, z: 0 }) : next;
  safe(() => e.teleport(to2, { facingLocation: look }));
  if (t % 3 === 0) particle(e.dimension, "spidey:goblin_jet", V.add(next, { x: 0, y: -0.2, z: 0 }));
  if (t % 40 === 0) sound(e.dimension, "spidey.glider_jet", next, 0.7, 1);
}
var TICK2 = {
  "spidey:doc_ock": tickOck,
  "spidey:sandman": tickSandman,
  "spidey:electro": tickElectro,
  "spidey:lizard": tickLizard,
  "spidey:goblin": tickGoblin
};
function tickVillains() {
  const dim = world8.getDimension("overworld");
  const t = now2();
  for (const type of VILLAIN_IDS) {
    for (const e of safe(() => dim.getEntities({ type }), []) ?? []) {
      try {
        if (type === "spidey:goblin") flyGoblin(e);
        if (t % 2 === 0) TICK2[type](e);
      } catch (err) {
        console.warn(`[spidey] ${type} brain error: ${err}`);
      }
    }
  }
  if (t % 4 === 0) tickAllies(dim);
}
var ALLY_NAMES = ["\xA7cSpider-Man \xA77(Earth-96283)", "\xA7cSpider-Man \xA77(Earth-120703)"];
var ALLY_LINES = [
  ["Hey. Nice suit. I make my own webs, by the way.", "Okay, Goblin. Let's finish this, the right way."],
  ["Breathe. I still get nervous too, and I've been doing this for years.", "Remember: we cure them. We don't kill them."]
];
var allyNext = /* @__PURE__ */ new Map();
var allyWanted = /* @__PURE__ */ new Map();
var onFinale = () => false;
function setFinaleCheck(fn) {
  onFinale = fn;
}
function spawnAllies(p, at3) {
  for (let v = 0; v < 2; v++) {
    const pos = V.add(at3, { x: v ? 2 : -2, y: 0, z: 1.5 });
    const e = safe(() => p.dimension.spawnEntity("spidey:echo_spider", pos));
    if (!e) continue;
    safe(() => e.setProperty("spidey:variant", v));
    safe(() => e.nameTag = ALLY_NAMES[v]);
    particle(p.dimension, "spidey:echo_arrive", V.add(pos, { x: 0, y: 1, z: 0 }));
    sound(p.dimension, "spidey.rift", pos, 1, 1.5);
    system16.runTimeout(() => valid(e) && safe(() => p.sendMessage(`${ALLY_NAMES[v]}\xA7f: "${ALLY_LINES[v][0]}"`)), 30 + v * 40);
  }
}
function removeAllies(dim, at3) {
  for (const e of safe(() => dim.getEntities({ type: "spidey:echo_spider", location: at3, maxDistance: 96 }), []) ?? []) {
    particle(dim, "spidey:echo_arrive", V.add(e.location, { x: 0, y: 1, z: 0 }));
    safe(() => e.remove());
  }
}
function tickAllies(dim) {
  const t = now2();
  if (t % 100 === 0) {
    for (const g of safe(() => dim.getEntities({ type: "spidey:goblin" }), []) ?? []) {
      const b = brain4(g);
      if (t < b.hover + 60 || b.curing) continue;
      const p = allNear(dim, g.location, 60).find((x) => onFinale(x));
      if (!p) continue;
      const have = safe(() => dim.getEntities({ type: "spidey:echo_spider", location: p.location, maxDistance: 96 }).length, 1) ?? 1;
      if (!have) spawnAllies(p, p.location);
    }
  }
  for (const e of safe(() => dim.getEntities({ type: "spidey:echo_spider" }), []) ?? []) {
    const v = safe(() => e.getProperty("spidey:variant")) ?? 0;
    if (v < 2 && t % 20 === 0) {
      if (allNear(dim, e.location, 96).some((x) => onFinale(x)) || !allyWanted.has(e.id)) allyWanted.set(e.id, t);
      else if (t - (allyWanted.get(e.id) ?? t) > 400) {
        particle(dim, "spidey:echo_arrive", V.add(e.location, { x: 0, y: 1, z: 0 }));
        allyWanted.delete(e.id);
        safe(() => e.remove());
        continue;
      }
    }
    const p = (safe(() => dim.getPlayers({ location: e.location, maxDistance: 96, closest: 1, excludeGameModes: ["Spectator"] }), []) ?? [])[0];
    if (!p) {
      safe(() => e.remove());
      continue;
    }
    if (V.dist(e.location, p.location) > 18) {
      const to = V.add(p.location, { x: rand(-2, 2), y: 0.5, z: rand(-2, 2) });
      line(dim, "spidey:web_burst", e.location, to, 3, 6);
      safe(() => e.teleport(to));
    }
    if ((allyNext.get(e.id) ?? 0) > t) continue;
    const foes = (safe(() => dim.getEntities({ location: e.location, maxDistance: 20, families: ["spidey_villain"] }), []) ?? []).filter((x) => !x.hasTag(SUBDUED2));
    const f = foes[0];
    if (!f) continue;
    allyNext.set(e.id, t + 30 + Math.floor(rand(0, 20)));
    safe(() => e.teleport(e.location, { facingLocation: center(f) }));
    safe(() => e.setProperty("spidey:anim", A_AIM3));
    system16.runTimeout(() => valid(e) && safe(() => e.setProperty("spidey:anim", 0)), 10);
    flashLine(dim, 6, LINE_WEB, () => valid(e) && valid(f) ? { at: V.add(e.location, { x: 0, y: 1.3, z: 0 }), to: center(f) } : void 0, 2);
    sound(dim, "spidey.thwip", e.location, 0.8, 1.1);
    safe(() => f.applyDamage(5, { cause: EntityDamageCause6.entityAttack, damagingEntity: e }));
    effect(f, "slowness", 30, 1, false);
  }
}
var ENTRANCE = {
  "spidey:doc_ock": "You're not from around here. Neither am I. Shall we?",
  "spidey:sandman": "I don't want to fight you, kid. But I will.",
  "spidey:electro": "Hey, Spider-Man. Remember me? No? You will.",
  "spidey:lizard": "You can't cure what isn't broken, Peter!",
  "spidey:goblin": "There you are! Two more spiders came to watch you lose!"
};
function spawnVillainFor(p, type, at3, place) {
  const dim = p.dimension;
  let e;
  try {
    e = dim.spawnEntity(type, at3);
  } catch (err) {
    console.warn(`[spidey] could not spawn ${type} at ${Math.floor(at3.x)} ${Math.floor(at3.y)} ${Math.floor(at3.z)}: ${err}`);
    return;
  }
  safe(() => e.addTag("spidey_story"));
  particle(dim, "spidey:echo_arrive", V.add(at3, { x: 0, y: 1, z: 0 }));
  particle(dim, "spidey:shockwave", at3);
  sound(dim, "spidey.rift", at3, 1.6, 0.8);
  const b = brain4(e);
  b.busyUntil = now2() + 146;
  b.quipAt = now2() + 600;
  b.hover = now2() + 140;
  b.home = at3;
  safe(() => e.setDynamicProperty("spidey:home", at3));
  effect(e, "slowness", 140, 255, false);
  effect(e, "weakness", 140, 9, false);
  safe(() => e.teleport(at3, { facingLocation: V.add(p.location, { x: 0, y: 1.6, z: 0 }) }));
  system16.runTimeout(() => valid(e) && anim3(e, b, A_ROAR3, 40), 66);
  const name = VILLAIN_NAMES[type] ?? "Villain";
  const line2 = ENTRANCE[type] ?? "...";
  const start = () => {
    if (type === "spidey:goblin" && valid(p)) spawnAllies(p, p.location);
    for (const q of allNear(dim, at3, 64)) {
      safe(() => q.sendMessage(`\xA7c${name}:\xA7f "${line2}"`));
      if (q.id !== p.id) title(q, `\xA7c\xA7l${name.toUpperCase()}`, `\xA77${place}`, 60);
    }
    for (const q of allNear(dim, at3, 64)) {
      tell(q, "\xA77Bring them down to \xA7e12% health\xA77, then use an \xA7bEcho Cure\xA77 next to them to send them home.");
    }
  };
  villainIntro(p, e, name, place, line2, start);
}

// src/landmarks.ts
import {
  BlockPermutation as BlockPermutation2,
  BlockVolume as BlockVolume2,
  ItemStack as ItemStack5,
  system as system17,
  world as world9
} from "@minecraft/server";

// src/structgen.ts
var SITE_NAMES = {
  apartment: "Parker Apartments",
  trainyard: "Train Yard",
  quarry: "Sand Quarry",
  powerstation: "Power Station",
  sewerlab: "Sewer Lab",
  tower: "Osborn Tower"
};
var VILLAIN_OF = {
  apartment: "",
  trainyard: "spidey:doc_ock",
  quarry: "spidey:sandman",
  powerstation: "spidey:electro",
  sewerlab: "spidey:lizard",
  tower: "spidey:goblin"
};
var A = "minecraft:air";
var S = {
  brick: "minecraft:brick_block",
  sbrick: "minecraft:stone_bricks",
  mossy: "minecraft:mossy_stone_bricks",
  cracked: "minecraft:cracked_stone_bricks",
  chisel: "minecraft:chiseled_stone_bricks",
  smooth: "minecraft:smooth_stone",
  andesite: "minecraft:polished_andesite",
  stone: "minecraft:stone",
  dirt: "minecraft:dirt",
  grass: "minecraft:grass_block",
  gravel: "minecraft:gravel",
  pane: "minecraft:glass_pane",
  glass: "minecraft:glass",
  bars: "minecraft:iron_bars",
  iron: "minecraft:iron_block",
  oak: "minecraft:oak_planks",
  spruce: "minecraft:spruce_planks",
  dark: "minecraft:dark_oak_planks",
  fence: "minecraft:spruce_fence",
  log: "minecraft:stripped_spruce_log",
  oakLog: "minecraft:oak_log",
  leaves: "minecraft:oak_leaves[persistent_bit=true]",
  lantern: "minecraft:lantern",
  hang: "minecraft:lantern[hanging=true]",
  wallPost: "minecraft:polished_blackstone_wall",
  black: "minecraft:black_concrete",
  gray: "minecraft:gray_concrete",
  lgray: "minecraft:light_gray_concrete",
  white: "minecraft:white_concrete",
  red: "minecraft:red_concrete",
  blue: "minecraft:blue_concrete",
  yellow: "minecraft:yellow_concrete",
  orange: "minecraft:orange_concrete",
  green: "minecraft:green_concrete",
  lime: "minecraft:lime_concrete",
  redWool: "minecraft:red_wool",
  blueWool: "minecraft:blue_wool",
  whiteWool: "minecraft:white_wool",
  grayWool: "minecraft:gray_wool",
  shelf: "minecraft:bookshelf",
  table: "minecraft:crafting_table",
  furnace: "minecraft:furnace",
  cauldron: "minecraft:cauldron",
  brewing: "minecraft:brewing_stand",
  barrelUp: "minecraft:barrel[facing_direction=1]",
  seaLantern: "minecraft:sea_lantern",
  shroom: "minecraft:shroomlight",
  froglight: "minecraft:verdant_froglight",
  lamp: "minecraft:redstone_lamp",
  quartz: "minecraft:quartz_block",
  qpillar: "minecraft:quartz_pillar",
  smoothQuartz: "minecraft:smooth_quartz",
  cyanGlass: "minecraft:cyan_stained_glass",
  lgrayGlass: "minecraft:light_gray_stained_glass",
  limeGlass: "minecraft:lime_stained_glass",
  greenGlass: "minecraft:green_stained_glass",
  grayGlass: "minecraft:gray_stained_glass",
  water: "minecraft:water",
  sand: "minecraft:sand",
  sandstone: "minecraft:sandstone",
  smoothSand: "minecraft:smooth_sandstone",
  cutSand: "minecraft:cut_sandstone",
  chiselSand: "minecraft:chiseled_sandstone",
  copper: "minecraft:waxed_copper",
  oxCopper: "minecraft:waxed_oxidized_copper",
  rod: "minecraft:lightning_rod[facing_direction=1]",
  endRod: "minecraft:end_rod[facing_direction=1]",
  slime: "minecraft:slime",
  moss: "minecraft:moss_block",
  mossyCobble: "minecraft:mossy_cobblestone",
  cobble: "minecraft:cobblestone",
  hay: "minecraft:hay_block",
  terracotta: "minecraft:orange_terracotta",
  railX: "minecraft:rail[rail_direction=1]",
  coal: "minecraft:coal_block",
  deepTiles: "minecraft:deepslate_tiles",
  polDeep: "minecraft:polished_deepslate",
  blackstoneBricks: "minecraft:polished_blackstone_bricks",
  pot: "minecraft:flower_pot"
};
function ladder(facing) {
  return `minecraft:ladder[facing_direction=${facing}]`;
}
function chest2(dir) {
  return `minecraft:chest["minecraft:cardinal_direction"=${dir}]`;
}
function stairs(id, dir, upside = false) {
  return `minecraft:${id}[weirdo_direction=${dir},upside_down_bit=${upside}]`;
}
function trapdoorFloor(id = "iron_trapdoor") {
  return `minecraft:${id}[direction=0,open_bit=false,upside_down_bit=true]`;
}
function slab(id, top = false) {
  return `minecraft:${id}["minecraft:vertical_half"=${top ? "top" : "bottom"}]`;
}
var Rng2 = class {
  constructor(s) {
    this.s = s;
    this.s = Math.abs(s) % 2147483646 + 1;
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
function box(s, x0, y0, z0, x1, y1, z1, wall, inside = A) {
  s.fill(x0, y0, z0, x1, y1, z1, wall);
  if (x1 - x0 >= 2 && z1 - z0 >= 2 && y1 - y0 >= 2) s.fill(x0 + 1, y0 + 1, z0 + 1, x1 - 1, y1 - 1, z1 - 1, inside);
}
function streetLamp(s, x, y, z, h = 4) {
  s.fill(x, y, z, x, y + h - 1, z, S.wallPost);
  s.set(x, y + h, z, S.blackstoneBricks);
  s.set(x, y + h - 1, z + 1, S.hang);
  s.set(x, y + h, z + 1, S.blackstoneBricks);
}
function tree2(s, x, y, z, h = 4, r = 2) {
  s.fill(x - r, y + h - 1, z - r, x + r, y + h, z + r, S.leaves);
  s.fill(x - 1, y + h + 1, z - 1, x + 1, y + h + 1, z + 1, S.leaves);
  s.set(x, y + h + 2, z, S.leaves);
  if (r >= 2) for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) s.set(x + dx, y + h, z + dz, A);
  s.fill(x, y, z, x, y + h, z, S.oakLog);
}
function parkedCar(s, x, y, z, color, alongX = true) {
  const [lx, lz] = alongX ? [4, 1] : [1, 4];
  s.fill(x, y, z, x + lx, y, z + lz, color);
  s.fill(x + (alongX ? 1 : 0), y + 1, z + (alongX ? 0 : 1), x + lx - (alongX ? 1 : 0), y + 1, z + lz - (alongX ? 0 : 1), S.grayGlass);
  s.set(x, y, z, S.black);
  s.set(x + lx, y, z + lz, S.black);
  s.set(x + (alongX ? lx : 0), y, z + (alongX ? 0 : lz), S.black);
  s.set(x + (alongX ? 0 : lx), y, z + (alongX ? lz : 0), S.black);
}
var AP_W = 25;
var AP_D = 22;
function* apartment(s) {
  s.fill(0, 0, 0, AP_W - 1, 0, AP_D - 1, S.smooth);
  s.fill(0, 0, 0, AP_W - 1, 0, 1, S.gray);
  s.fill(0, 0, 2, AP_W - 1, 0, 2, S.sbrick);
  for (let x = 2; x < AP_W - 2; x += 6) s.set(x, 0, 0, S.yellow);
  const x0 = 2, x1 = 22, z0 = 5, z1 = 18;
  const FLOORS = 5, FH = 4;
  const top = FLOORS * FH;
  s.fill(x0, 1, z0, x1, top, z1, S.brick);
  s.fill(x0 + 1, 1, z0 + 1, x1 - 1, top, z1 - 1, A);
  for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) s.fill(cx, 1, cz, cx, top, cz, S.sbrick);
  for (let f = 1; f <= FLOORS; f++) {
    const y = f * FH;
    s.fill(x0, y, z0, x1, y, z0, S.sbrick);
    s.fill(x0, y, z1, x1, y, z1, S.sbrick);
    s.fill(x0, y, z0, x0, y, z1, S.sbrick);
    s.fill(x1, y, z0, x1, y, z1, S.sbrick);
    if (f < FLOORS) s.fill(x0 + 1, y, z0 + 1, x1 - 1, y, z1 - 1, S.oak);
  }
  s.fill(x0, top + 1, z0, x1, top + 1, z1, S.sbrick);
  s.fill(x0 + 1, top + 1, z0 + 1, x1 - 1, top + 1, z1 - 1, S.polDeep);
  s.fill(x0, top + 2, z0, x1, top + 2, z1, S.brick);
  s.fill(x0 + 1, top + 2, z0 + 1, x1 - 1, top + 2, z1 - 1, A);
  s.fill(x0 - 1, top, z0 - 1, x1 + 1, top, z0 - 1, slab("stone_brick_slab", true));
  s.fill(x0 + 1, 0, z0 + 1, x1 - 1, 0, z1 - 1, S.andesite);
  s.fill(11, 1, z0, 13, 3, z0, A);
  s.fill(11, 1, z0, 11, 3, z0, S.pane);
  s.fill(13, 1, z0, 13, 3, z0, S.pane);
  s.fill(10, 4, z0 - 1, 14, 4, z0 - 1, slab("dark_oak_slab", false));
  s.set(12, 3, z0 - 1, S.hang);
  s.set(12, 0, z0 - 1, S.sbrick);
  for (const wx of [4, 7, 17, 20]) s.fill(wx - 1, 1, z0, wx + 1, 3, z0, S.pane);
  yield 0.15;
  for (let f = 1; f < FLOORS; f++) {
    const y = f * FH + 1;
    for (let wx = x0 + 2; wx <= x1 - 2; wx += 3) {
      for (const wz of [z0, z1]) {
        s.fill(wx, y, wz, wx, y + 1, wz, S.pane);
        s.set(wx, y + 2, wz, S.sbrick);
      }
      s.set(wx, y - 1, z0 - 1, slab("stone_brick_slab", true));
    }
    for (let wz = z0 + 3; wz <= z1 - 3; wz += 4) {
      for (const wx of [x0, x1]) s.fill(wx, y, wz, wx, y + 1, wz, S.pane);
    }
  }
  yield 0.3;
  for (let f = 1; f <= FLOORS; f++) s.set(x0 + 1, f * FH, z1 - 1, A);
  s.set(x0 + 1, top + 1, z1 - 1, trapdoorFloor("spruce_trapdoor"));
  s.fill(x0 + 1, 1, z1 - 1, x0 + 1, top, z1 - 1, ladder(2));
  for (let f = 1; f < FLOORS; f++) {
    const y = f * FH + 1;
    s.fill(12, y, z0 + 1, 12, y + 2, z1 - 4, S.white);
    s.fill(x0 + 1, y, z1 - 4, x1 - 1, y + 2, z1 - 4, S.white);
    s.fill(6, y, z1 - 4, 7, y + 1, z1 - 4, A);
    s.fill(17, y, z1 - 4, 18, y + 1, z1 - 4, A);
    s.set(12, y + 2, z1 - 2, S.hang);
    s.set(7, y + 2, z0 + 4, S.hang);
    s.set(17, y + 2, z0 + 4, S.hang);
  }
  yield 0.45;
  const flat2 = (f, left, k) => {
    const y = f * FH + 1;
    const ax = left ? x0 + 1 : 13, bx = left ? 11 : x1 - 1;
    s.fill(ax, y, z1 - 5, ax + 3, y, z1 - 5, S.dark);
    s.set(ax, y, z1 - 5, S.furnace);
    s.set(ax + 1, y, z1 - 5, S.cauldron);
    s.fill(bx - 3, y, z0 + 1, bx - 1, y, z0 + 1, k % 2 ? S.grayWool : S.blueWool);
    s.fill(ax + 3, y, z0 + 3, bx - 3, y, z0 + 5, k % 2 ? "minecraft:red_carpet" : "minecraft:light_gray_carpet");
    s.set(bx - 1, y, z1 - 6, S.redWool.replace("red", k % 2 ? "cyan" : "brown"));
    s.set(bx - 2, y, z1 - 6, S.whiteWool);
    s.set(ax + 1, y, z0 + 1, S.pot);
  };
  for (const f of [1, 2, 4]) {
    flat2(f, true, f);
    flat2(f, false, f + 1);
  }
  {
    const y = 3 * FH + 1;
    flat2(3, true, 3);
    s.fill(14, y, z0 + 1, 15, y, z0 + 1, S.redWool);
    s.set(16, y, z0 + 1, S.whiteWool);
    s.fill(13, y, z0 + 3, 17, y, z0 + 4, "minecraft:blue_carpet");
    s.fill(19, y, z0 + 1, 21, y, z0 + 1, S.dark);
    s.set(20, y + 1, z0 + 1, S.black);
    s.set(21, y + 1, z0 + 1, S.lantern);
    s.set(19, y + 1, z0 + 1, S.pot);
    s.fill(x1 - 1, y, z0 + 3, x1 - 1, y + 2, z0 + 6, S.shelf);
    s.set(14, y + 2, z0 + 1, S.red);
    s.set(15, y + 2, z0 + 1, S.blue);
    s.fill(17, y, z0, 17, y + 1, z0, A);
    s.fill(13, y, z1 - 6, 14, y + 2, z1 - 6, S.spruce);
    s.set(13, y, z1 - 5, chest2("south"));
    s.set(x1 - 1, y, z1 - 5, S.table);
  }
  yield 0.6;
  const fx0 = 15, fx1 = 20, fz = z0 - 2;
  for (let f = 1; f < FLOORS; f++) {
    const y = f * FH;
    s.fill(fx0, y, fz, fx1, y, fz + 1, trapdoorFloor());
    s.fill(fx0, y + 1, fz, fx1, y + 1, fz, S.bars);
    s.set(fx0, y + 1, fz + 1, S.bars);
    s.set(fx1, y + 1, fz + 1, S.bars);
  }
  for (let f = 1; f < FLOORS - 1; f++) s.fill(fx1 - 1, f * FH + 1, fz + 1, fx1 - 1, (f + 1) * FH, fz + 1, ladder(2));
  s.fill(fx0 + 1, 1, fz + 1, fx0 + 1, FH, fz + 1, ladder(2));
  yield 0.7;
  const tx = 7, tz = 12, ty = top + 2;
  for (const [lx, lz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) s.fill(tx + lx, ty, tz + lz, tx + lx, ty + 3, tz + lz, S.fence);
  s.fill(tx - 2, ty + 4, tz - 2, tx + 2, ty + 4, tz + 2, S.spruce);
  for (let y = ty + 5; y <= ty + 9; y++) {
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        const r = Math.hypot(dx, dz);
        if (r <= 3.2 && r > 2.2) s.set(tx + dx, y, tz + dz, y === ty + 7 ? S.log : S.spruce);
      }
    }
  }
  for (let k = 0; k < 3; k++) {
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        const r = Math.hypot(dx, dz);
        if (r <= 3.2 - k * 1.2) s.set(tx + dx, ty + 10 + k, tz + dz, k === 2 ? S.spruce : S.dark);
      }
    }
  }
  s.fill(17, ty, 9, 18, ty + 1, 10, S.iron);
  s.fill(20, ty, 15, 20, ty + 6, 15, S.bars);
  s.set(20, ty + 7, 15, S.endRod);
  s.set(15, ty, 15, S.barrelUp);
  s.set(16, ty, 16, stairs("dark_oak_stairs", 1));
  yield 0.85;
  streetLamp(s, 1, 1, 3);
  streetLamp(s, AP_W - 1, 1, 3);
  for (const x of [6, 22]) {
    s.fill(x - 1, 0, 3, x + 1, 0, 3, S.grass);
    tree2(s, x, 1, 3, 4, 1);
  }
  s.set(9, 1, 3, S.red);
  s.set(9, 2, 3, slab("red_sandstone_slab"));
  s.set(14, 1, 4, S.cauldron);
  s.set(10, 1, 4, S.cauldron);
  parkedCar(s, 13, 1, 0, S.yellow);
  s.fill(4, 1, z1 + 1, 6, 2, z1 + 2, S.green);
  s.fill(4, 3, z1 + 1, 6, 3, z1 + 2, slab("dark_oak_slab"));
  s.fill(15, 1, z1, 16, 2, z1, A);
  yield 1;
}
function apartmentInfo() {
  return {
    kind: "apartment",
    name: SITE_NAMES.apartment,
    w: AP_W,
    d: AP_D,
    h: 36,
    below: 0,
    arena: { x: 12, y: 1, z: 3 },
    chests: [
      { pos: { x: 13, y: 13, z: 13 }, table: "stash" }
    ],
    packs: [{ x: 15, y: 22, z: 15 }],
    villain: ""
  };
}
var TY_W = 44;
var TY_D = 30;
function subwayCar(s, x, y, z, len, wrecked = false) {
  box(s, x, y, z, x + len - 1, y + 3, z + 3, S.lgray);
  s.fill(x, y + 3, z, x + len - 1, y + 3, z + 3, S.iron);
  s.fill(x, y + 1, z, x + len - 1, y + 1, z, S.red);
  s.fill(x, y + 1, z + 3, x + len - 1, y + 1, z + 3, S.red);
  for (let k = 2; k < len - 2; k += 3) {
    s.fill(x + k, y + 2, z, x + k + 1, y + 2, z, S.grayGlass);
    s.fill(x + k, y + 2, z + 3, x + k + 1, y + 2, z + 3, S.grayGlass);
  }
  s.fill(x + Math.floor(len / 2), y + 1, z, x + Math.floor(len / 2), y + 2, z, A);
  s.set(x, y + 1, z + 1, S.seaLantern);
  s.set(x, y + 1, z + 2, S.seaLantern);
  s.fill(x + 1, y - 1, z, x + 2, y - 1, z, S.black);
  s.fill(x + len - 3, y - 1, z, x + len - 2, y - 1, z, S.black);
  s.fill(x + 1, y - 1, z + 3, x + 2, y - 1, z + 3, S.black);
  s.fill(x + len - 3, y - 1, z + 3, x + len - 2, y - 1, z + 3, S.black);
  if (wrecked) {
    s.fill(x + len - 4, y + 2, z, x + len - 1, y + 3, z + 1, A);
    s.set(x + len - 2, y + 1, z, S.coal);
  }
}
function* trainyard(s) {
  const r = new Rng2(7);
  s.fill(0, 0, 0, TY_W - 1, 0, TY_D - 1, S.gravel);
  for (let x = 0; x < TY_W; x++) for (let z = 0; z < TY_D; z++) if (r.chance(0.12)) s.set(x, 0, z, S.andesite);
  for (const tz of [5, 12, 22]) {
    for (let x = 0; x < TY_W; x += 2) s.fill(x, 0, tz - 1, x, 0, tz + 1, S.spruce);
    s.fill(0, 1, tz, TY_W - 1, 1, tz, S.railX);
  }
  yield 0.2;
  subwayCar(s, 6, 2, 3, 13);
  subwayCar(s, 20, 2, 3, 13);
  s.fill(19, 2, 4, 19, 2, 5, S.black);
  box(s, 24, 1, 19, 37, 4, 24, S.lgray);
  s.fill(24, 2, 19, 37, 2, 19, S.red);
  for (let k = 26; k < 36; k += 3) s.fill(k, 3, 24, k + 1, 3, 24, S.grayGlass);
  s.fill(24, 3, 19, 27, 4, 22, A);
  for (const [cx, cz] of [[38, 18], [39, 20], [38, 22], [40, 19]]) {
    s.fill(cx, 1, cz, cx + 1, 2, cz + 1, S.log);
  }
  s.fill(39, 3, 19, 39, 3, 20, S.log);
  yield 0.45;
  s.fill(2, 0, 8, TY_W - 3, 1, 9, S.smooth);
  s.fill(2, 1, 8, TY_W - 3, 1, 8, S.yellow);
  for (let x = 4; x < TY_W - 3; x += 6) {
    s.fill(x, 2, 9, x, 5, 9, S.blackstoneBricks);
  }
  s.fill(2, 6, 8, TY_W - 3, 6, 10, slab("blackstone_slab"));
  for (let x = 4; x < TY_W - 3; x += 6) s.set(x, 5, 8, S.hang);
  for (let x = 7; x < TY_W - 3; x += 12) s.set(x, 1, 10, stairs("stone_brick_stairs", 3));
  yield 0.6;
  box(s, 2, 1, 15, 7, 5, 19, S.brick);
  s.fill(3, 5, 16, 6, 5, 18, S.dark);
  s.fill(2, 1, 17, 2, 2, 17, A);
  s.fill(4, 3, 15, 5, 3, 15, S.pane);
  s.fill(7, 3, 16, 7, 3, 18, S.pane);
  s.set(6, 1, 18, chest2("west"));
  s.set(3, 1, 18, S.table);
  s.set(5, 4, 17, S.hang);
  for (const sx of [12, 32]) {
    s.fill(sx, 1, 15, sx, 5, 15, S.wallPost);
    s.set(sx, 6, 15, S.red);
    s.set(sx, 7, 15, S.lamp);
  }
  for (const [lx, lz] of [[1, 1], [TY_W - 2, 1], [1, TY_D - 2], [TY_W - 2, TY_D - 2]]) {
    s.fill(lx, 1, lz, lx, 7, lz, S.bars);
    s.fill(lx, 8, lz, lx, 8, lz, S.seaLantern);
  }
  for (const [bx, bz] of [[30, 15], [31, 15], [30, 16], [14, 26], [15, 27]]) s.set(bx, 1, bz, S.barrelUp);
  s.set(10, 1, 27, S.coal);
  s.fill(40, 1, 6, 40, 1, 12, S.wallPost.replace("polished_blackstone_wall", "cobblestone_wall"));
  yield 1;
}
function trainyardInfo() {
  return {
    kind: "trainyard",
    name: SITE_NAMES.trainyard,
    w: TY_W,
    d: TY_D,
    h: 14,
    below: 0,
    arena: { x: 22, y: 1, z: 16 },
    chests: [{ pos: { x: 6, y: 1, z: 18 }, table: "site" }],
    packs: [{ x: 31, y: 1, z: 16 }],
    villain: VILLAIN_OF.trainyard
  };
}
var QY_W = 40;
var QY_D = 40;
function* quarry(s) {
  const r = new Rng2(11);
  const cx = 20, cz = 20;
  s.fill(0, 0, 0, QY_W - 1, 0, QY_D - 1, S.sand);
  const dist = (x, z) => {
    const m = Math.max(Math.abs(x - cx), Math.abs(z - cz));
    return m * 0.6 + Math.hypot(x - cx, z - cz) * 0.4;
  };
  for (let k = 1; k <= 6; k++) {
    const rad2 = 18 - k * 2;
    for (let x = 0; x < QY_W; x++) {
      for (let z = 0; z < QY_D; z++) {
        const d = dist(x, z);
        if (d > rad2) continue;
        s.fill(x, -k + 1, z, x, 0, z, A);
        s.set(x, -k, z, d > rad2 - 1 ? S.cutSand : k % 2 ? S.smoothSand : S.sandstone);
      }
    }
    yield k * 0.07;
  }
  for (let x = cx - 6; x <= cx + 6; x++) {
    for (let z = cz - 6; z <= cz + 6; z++) s.set(x, -6, z, r.chance(0.2) ? S.terracotta : S.sand);
  }
  for (let n = 0; n < 9; n++) {
    const a = n / 9 * Math.PI * 2;
    const dx = Math.round(cx + Math.cos(a) * 17), dz = Math.round(cz + Math.sin(a) * 17);
    const h = r.int(1, 2);
    for (let y = 1; y <= h; y++) {
      const rr = h - y + 1;
      s.fill(dx - rr, y, dz - rr, dx + rr, y, dz + rr, S.sand);
    }
  }
  yield 0.5;
  const kx = 4, kz = 4;
  for (let y = 1; y <= 22; y++) {
    for (const [dx, dz] of [[0, 0], [2, 0], [0, 2], [2, 2]]) s.set(kx + dx, y, kz + dz, S.yellow);
    if (y % 3 === 0) {
      s.fill(kx, y, kz, kx + 2, y, kz, S.bars);
      s.fill(kx, y, kz + 2, kx + 2, y, kz + 2, S.bars);
    }
  }
  s.fill(kx - 1, 23, kz - 1, kx + 3, 24, kz + 3, S.yellow);
  s.fill(kx, 25, kz + 1, kx + 1, 25, kz + 1, S.orange);
  for (let k = 0; k < 18; k++) s.set(kx + 3 + k, 24, kz + 3 + k, S.yellow);
  for (let k = 0; k < 3; k++) s.set(kx - 1 - k, 24, kz - 1 - k, S.yellow);
  s.fill(0, 22, 0, 1, 23, 1, S.iron);
  s.fill(21, 14, 21, 21, 23, 21, S.bars);
  s.fill(20, 11, 20, 22, 13, 22, S.iron);
  s.fill(21, 13, 21, 21, 13, 21, S.sand);
  yield 0.7;
  box(s, 30, 1, 2, 37, 4, 6, S.white);
  s.fill(30, 4, 2, 37, 4, 6, S.gray);
  s.fill(33, 1, 2, 33, 2, 2, A);
  s.fill(35, 2, 2, 36, 2, 2, S.pane);
  s.set(36, 1, 5, chest2("west"));
  s.set(31, 1, 5, S.table);
  s.set(34, 3, 4, S.hang);
  for (const [bx, bz] of [[3, 34], [4, 34], [3, 35], [36, 35]]) s.set(bx, 1, bz, S.hay);
  s.set(5, 1, 35, S.barrelUp);
  for (const [lx, lz] of [[1, 18], [38, 18], [18, 38]]) {
    s.fill(lx, 1, lz, lx, 6, lz, S.wallPost);
    s.set(lx, 7, lz, S.seaLantern);
  }
  yield 1;
}
function quarryInfo() {
  return {
    kind: "quarry",
    name: SITE_NAMES.quarry,
    w: QY_W,
    d: QY_D,
    h: 28,
    below: 8,
    arena: { x: 20, y: -5, z: 20 },
    chests: [{ pos: { x: 36, y: 1, z: 5 }, table: "site" }],
    packs: [{ x: 5, y: 1, z: 35 }],
    villain: VILLAIN_OF.quarry
  };
}
var PS_W = 38;
var PS_D = 32;
function transformer(s, x, z) {
  s.fill(x, 1, z, x + 3, 3, z + 2, S.lgray);
  s.fill(x, 2, z - 1, x + 3, 2, z - 1, S.iron);
  for (let k = 0; k < 4; k++) s.set(x + k, 4, z + 1, k % 2 ? S.copper : S.oxCopper);
  s.set(x, 5, z + 1, S.rod);
  s.set(x + 3, 5, z + 1, S.rod);
  s.fill(x + 1, 1, z + 3, x + 2, 1, z + 3, S.yellow);
}
function pylon(s, x, z, h) {
  for (let y = 1; y <= h; y++) {
    const w = y < h * 0.5 ? 1 : 0;
    for (const [dx, dz] of [[-w, -w], [w, -w], [-w, w], [w, w]]) s.set(x + dx, y, z + dz, S.bars);
  }
  s.fill(x - 3, h, z, x + 3, h, z, S.iron);
  s.set(x - 3, h - 1, z, S.endRod.replace("facing_direction=1", "facing_direction=0"));
  s.set(x + 3, h - 1, z, S.endRod.replace("facing_direction=1", "facing_direction=0"));
}
function* powerstation(s) {
  s.fill(0, 0, 0, PS_W - 1, 0, PS_D - 1, S.gravel);
  s.fill(3, 0, 3, PS_W - 4, 0, PS_D - 4, S.lgray);
  for (let x = 3; x <= PS_W - 4; x++) {
    s.set(x, 0, 3, x % 2 ? S.yellow : S.black);
    s.set(x, 0, PS_D - 4, x % 2 ? S.yellow : S.black);
  }
  for (let x = 1; x < PS_W - 1; x++) {
    s.fill(x, 1, 1, x, 3, 1, S.bars);
    s.fill(x, 1, PS_D - 2, x, 3, PS_D - 2, S.bars);
  }
  for (let z = 1; z < PS_D - 1; z++) {
    s.fill(1, 1, z, 1, 3, z, S.bars);
    s.fill(PS_W - 2, 1, z, PS_W - 2, 3, z, S.bars);
  }
  for (let x = 1; x < PS_W - 1; x += 6) s.fill(x, 1, 1, x, 4, 1, S.wallPost);
  s.fill(17, 1, 1, 20, 3, 1, A);
  yield 0.25;
  for (const tx of [6, 12, 24, 30]) {
    transformer(s, tx, 6);
    transformer(s, tx, 22);
  }
  yield 0.5;
  const cx = 19, cz = 15;
  s.fill(cx - 2, 1, cz - 2, cx + 2, 1, cz + 2, S.copper);
  s.fill(cx - 1, 2, cz - 1, cx + 1, 3, cz + 1, S.oxCopper);
  s.fill(cx, 4, cz, cx, 9, cz, S.iron);
  for (let y = 5; y <= 9; y += 2) {
    s.set(cx - 1, y, cz, S.copper);
    s.set(cx + 1, y, cz, S.copper);
    s.set(cx, y, cz - 1, S.copper);
    s.set(cx, y, cz + 1, S.copper);
  }
  s.fill(cx - 1, 10, cz - 1, cx + 1, 10, cz + 1, S.seaLantern);
  s.set(cx, 11, cz, S.rod);
  yield 0.65;
  box(s, 26, 1, 12, 34, 6, 18, S.white);
  s.fill(26, 6, 12, 34, 6, 18, S.gray);
  s.fill(26, 1, 15, 26, 3, 15, A);
  for (let z = 13; z <= 17; z += 2) s.set(34, 3, z, S.pane);
  s.fill(28, 3, 12, 32, 3, 12, S.pane);
  s.fill(29, 1, 17, 32, 1, 17, S.lamp);
  s.fill(29, 2, 17, 32, 2, 17, S.grayGlass);
  s.set(33, 1, 13, chest2("west"));
  s.set(30, 5, 15, S.hang);
  pylon(s, 4, 15, 14);
  pylon(s, 9, 28, 12);
  for (const [lx, lz] of [[3, 3], [PS_W - 4, 3], [3, PS_D - 4], [PS_W - 4, PS_D - 4]]) {
    s.fill(lx, 1, lz, lx, 5, lz, S.wallPost);
    s.set(lx, 6, lz, S.seaLantern);
  }
  s.set(16, 2, 1, S.yellow);
  s.set(21, 2, 1, S.yellow);
  s.set(10, 1, 14, S.barrelUp);
  yield 1;
}
function powerInfo() {
  return {
    kind: "powerstation",
    name: SITE_NAMES.powerstation,
    w: PS_W,
    d: PS_D,
    h: 18,
    below: 0,
    arena: { x: 18, y: 1, z: 11 },
    chests: [{ pos: { x: 33, y: 1, z: 13 }, table: "site" }],
    packs: [{ x: 10, y: 1, z: 14 }],
    villain: VILLAIN_OF.powerstation
  };
}
var SL_W = 30;
var SL_D = 24;
var SL_DEPTH = 14;
function* sewerlab(s) {
  const r = new Rng2(23);
  s.fill(1, 0, 1, 11, 0, 11, S.gray);
  s.fill(2, 0, 2, 10, 0, 10, S.smooth);
  streetLamp(s, 2, 1, 2, 4);
  s.fill(9, 1, 9, 10, 2, 10, S.green);
  s.set(10, 1, 2, S.cauldron);
  box(s, 4, 0, 4, 8, 5, 8, S.brick);
  s.fill(5, 5, 5, 7, 5, 7, S.sbrick);
  s.fill(6, 1, 4, 6, 3, 4, A);
  s.set(6, 4, 4, S.seaLantern);
  s.set(6, 4, 6, S.hang);
  const by = -SL_DEPTH;
  yield 0.2;
  const y0 = by - 1, y1 = by + 7;
  s.fill(1, y0, 2, SL_W - 2, y1, SL_D - 3, S.sbrick);
  s.fill(2, y0 + 1, 3, SL_W - 3, y1 - 1, SL_D - 4, A);
  for (let x = 1; x < SL_W - 1; x++) for (let z = 2; z < SL_D - 2; z++) {
    if (r.chance(0.18)) s.set(x, y0, z, S.mossy);
    if (r.chance(0.08)) s.set(x, y1, z, S.cracked);
  }
  s.fill(5, y1, 5, 7, -1, 7, S.sbrick);
  s.fill(6, y0 + 1, 5, 6, y1 - 1, 5, S.sbrick);
  s.fill(6, y1, 6, 6, 0, 6, A);
  s.fill(6, y0 + 1, 6, 6, 0, 6, ladder(3));
  yield 0.45;
  s.fill(2, y0, 11, SL_W - 3, y0, 13, S.sbrick);
  s.fill(2, y0 - 1, 11, SL_W - 3, y0 - 1, 13, S.sbrick);
  s.fill(2, y0, 11, SL_W - 3, y0, 13, S.water);
  for (const bx of [9, 20]) s.fill(bx, y0 + 1, 11, bx + 1, y0 + 1, 13, slab("stone_brick_slab"));
  for (let x = 4; x < SL_W - 3; x += 5) {
    s.fill(x, y0 + 1, 3, x, y1 - 1, 3, S.chisel);
    s.fill(x, y0 + 1, SL_D - 4, x, y1 - 1, SL_D - 4, S.chisel);
    s.set(x, y1 - 1, 4, S.seaLantern);
    s.set(x, y1 - 1, SL_D - 5, S.seaLantern);
  }
  yield 0.6;
  for (const tx of [14, 18, 22]) {
    s.fill(tx, y0 + 1, 16, tx + 1, y0 + 3, 17, S.greenGlass);
    s.fill(tx, y0 + 1, 16, tx, y0 + 2, 16, S.slime);
    s.fill(tx, y0 + 4, 16, tx + 1, y0 + 4, 17, S.iron);
    s.set(tx, y0, 16, S.froglight);
  }
  s.fill(12, y0 + 1, 5, 24, y0 + 1, 5, S.dark);
  for (let x = 13; x <= 23; x += 3) s.set(x, y0 + 2, 5, S.brewing);
  s.set(16, y0 + 2, 5, S.cauldron);
  s.fill(24, y0 + 1, 8, 26, y0 + 4, 9, S.bars);
  s.set(25, y0 + 1, 8, A);
  s.set(25, y0 + 1, 9, S.moss);
  s.set(3, y0 + 1, 18, chest2("east"));
  s.set(3, y0 + 1, 16, S.table);
  s.set(26, y0 + 1, 18, S.barrelUp);
  for (let n = 0; n < 30; n++) {
    const x = r.int(2, SL_W - 3), z = r.int(3, SL_D - 4);
    if (z >= 11 && z <= 13) continue;
    s.set(x, y0, z, r.chance(0.5) ? S.moss : S.mossyCobble);
  }
  yield 1;
}
function sewerInfo() {
  const y = -SL_DEPTH;
  return {
    kind: "sewerlab",
    name: SITE_NAMES.sewerlab,
    w: SL_W,
    d: SL_D,
    h: 8,
    below: SL_DEPTH + 3,
    surface: [1, 1, 11, 11],
    arena: { x: 16, y, z: 8 },
    chests: [{ pos: { x: 3, y, z: 18 }, table: "site" }],
    packs: [{ x: 26, y, z: 18 }],
    villain: VILLAIN_OF.sewerlab
  };
}
var OT_W = 36;
var OT_D = 38;
function* tower2(s) {
  s.fill(0, 0, 0, OT_W - 1, 0, OT_D - 1, S.andesite);
  for (let x = 0; x < OT_W; x += 4) for (let z = 0; z < OT_D; z += 4) s.set(x, 0, z, S.smoothQuartz);
  const fx = 18, fz = 10;
  for (let x = fx - 4; x <= fx + 4; x++) {
    for (let z = fz - 4; z <= fz + 4; z++) {
      const d = Math.hypot(x - fx, z - fz);
      if (d <= 4.4 && d > 3.4) s.set(x, 1, z, S.quartz);
      else if (d <= 3.4) s.set(x, 0, z, S.water);
    }
  }
  s.fill(fx, 1, fz, fx, 3, fz, S.qpillar);
  s.set(fx, 4, fz, S.seaLantern);
  for (const [tx, tz] of [[4, 4], [OT_W - 5, 4], [4, 15], [OT_W - 5, 15]]) {
    s.fill(tx - 1, 1, tz - 1, tx + 1, 1, tz + 1, S.smoothQuartz);
    s.set(tx, 1, tz, S.grass);
    tree2(s, tx, 2, tz, 4);
  }
  for (const lx of [9, 27]) streetLamp(s, lx, 1, 2, 5);
  yield 0.15;
  const x0 = 11, x1 = 25, z0 = 21, z1 = 35, H = 44;
  s.fill(x0, 1, z0, x1, H, z1, S.cyanGlass);
  s.fill(x0 + 1, 1, z0 + 1, x1 - 1, H, z1 - 1, A);
  for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) s.fill(cx, 1, cz, cx, H + 2, cz, S.qpillar);
  for (let k = x0 + 4; k <= x1 - 4; k += 4) {
    s.fill(k, 1, z0, k, H, z0, S.lgrayGlass);
    s.fill(k, 1, z1, k, H, z1, S.lgrayGlass);
  }
  for (let y = 4; y <= H; y += 4) {
    s.fill(x0, y, z0, x1, y, z1, S.smoothQuartz);
    if (y < H) s.fill(x0 + 1, y, z0 + 1, x1 - 1, y, z1 - 1, S.quartz);
    yield 0.15 + y / H * 0.5;
  }
  s.fill(16, 1, z0, 20, 3, z0, A);
  s.fill(15, 1, z0 + 4, 21, 1, z0 + 4, S.smoothQuartz);
  s.set(18, 2, z0 + 4, S.lime);
  s.set(22, 1, z0 + 10, chest2("west"));
  s.fill(13, 1, z0 + 11, 13, 3, z0 + 11, S.qpillar);
  s.set(13, 4, z0 + 11, S.green);
  for (let y = 3; y < H; y += 4) s.set(18, y, 28, S.hang);
  s.fill(x1 - 1, 1, z1, x1 - 1, H, z1, S.qpillar);
  for (let y = 4; y <= H; y += 4) s.set(x1 - 1, y, z1 - 1, A);
  s.fill(x1 - 1, 1, z1 - 1, x1 - 1, H, z1 - 1, ladder(2));
  yield 0.75;
  s.fill(x0 - 1, H + 1, z0 - 1, x1 + 1, H + 1, z1 + 1, S.smoothQuartz);
  s.fill(x0, H + 2, z0, x1, H + 2, z1, S.limeGlass);
  s.fill(x0 + 1, H + 2, z0 + 1, x1 - 1, H + 2, z1 - 1, A);
  s.fill(x0 + 1, H + 1, z0 + 1, x1 - 1, H + 1, z1 - 1, S.gray);
  s.set(x1 - 1, H + 1, z1 - 1, trapdoorFloor("spruce_trapdoor"));
  const hx = 18, hz = 28;
  s.fill(hx - 2, H + 1, hz - 3, hx - 2, H + 1, hz + 3, S.yellow);
  s.fill(hx + 2, H + 1, hz - 3, hx + 2, H + 1, hz + 3, S.yellow);
  s.fill(hx - 2, H + 1, hz, hx + 2, H + 1, hz, S.yellow);
  for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) s.set(cx, H + 3, cz, S.seaLantern);
  for (let y = 6; y < H; y += 8) {
    for (const [cx, cz] of [[x0 - 1, z0], [x1 + 1, z0], [x0 - 1, z1], [x1 + 1, z1]]) s.set(cx, y, cz, S.froglight);
  }
  s.set(30, 1, 30, S.barrelUp);
  yield 1;
}
function towerInfo() {
  return {
    kind: "tower",
    name: SITE_NAMES.tower,
    w: OT_W,
    d: OT_D,
    h: 50,
    below: 0,
    arena: { x: 18, y: 1, z: 15 },
    chests: [{ pos: { x: 22, y: 1, z: 31 }, table: "tower" }],
    packs: [{ x: 30, y: 1, z: 30 }],
    villain: VILLAIN_OF.tower
  };
}
var GEN = {
  apartment,
  trainyard,
  quarry,
  powerstation,
  sewerlab,
  tower: tower2
};
var INFO2 = {
  apartment: apartmentInfo,
  trainyard: trainyardInfo,
  quarry: quarryInfo,
  powerstation: powerInfo,
  sewerlab: sewerInfo,
  tower: towerInfo
};
var SITE_KINDS = ["apartment", "trainyard", "quarry", "powerstation", "sewerlab", "tower"];
function siteInfo(kind) {
  return INFO2[kind]();
}
function generateSite(kind, s) {
  return GEN[kind](s);
}

// src/landmarks.ts
var KEY2 = "spidey_sites";
var store2;
function db() {
  if (store2) return store2;
  store2 = { sites: [], skip: [] };
  try {
    const raw = world9.getDynamicProperty(KEY2);
    if (typeof raw === "string") {
      const s = JSON.parse(raw);
      store2 = { sites: Array.isArray(s.sites) ? s.sites : [], skip: Array.isArray(s.skip) ? s.skip : [] };
    }
  } catch {
  }
  return store2;
}
function persist() {
  const s = db();
  if (s.skip.length > 1500) s.skip.splice(0, s.skip.length - 1500);
  safe(() => world9.setDynamicProperty(KEY2, JSON.stringify(s)));
}
function allSites() {
  return db().sites;
}
var ow = () => world9.getDimension("overworld");
function siteCenter(s) {
  const i = siteInfo(s.k);
  return { x: s.x + i.w / 2, y: s.y + 1, z: s.z + i.d / 2 };
}
function siteArena(s) {
  const a = siteInfo(s.k).arena;
  return { x: s.x + a.x + 0.5, y: s.y + a.y, z: s.z + a.z + 0.5 };
}
function nearestSite(at3, kind, maxDist = 1e9) {
  let best;
  let bd = maxDist;
  for (const s of db().sites) {
    if (kind && s.k !== kind) continue;
    const d = V.dist(siteCenter(s), at3);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}
var WorldStructSink = class {
  constructor(dim, o) {
    this.dim = dim;
    this.o = o;
    this.failures = 0;
  }
  perm(b) {
    const k = b.indexOf("[");
    if (k < 0) return b;
    const id = b.slice(0, k);
    const states3 = {};
    for (const part of b.slice(k + 1, -1).split(",")) {
      const [rk, rv] = part.split("=");
      const key = rk.replace(/"/g, "").trim();
      const v = rv.replace(/"/g, "").trim();
      states3[key] = v === "true" ? true : v === "false" ? false : /^-?\d+$/.test(v) ? Number(v) : v;
    }
    try {
      return BlockPermutation2.resolve(id, states3);
    } catch {
      return id;
    }
  }
  fill(x0, y0, z0, x1, y1, z1, block) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), az = Math.min(z0, z1), bz = Math.max(z0, z1);
    const ay = Math.max(-63 - this.o.y, Math.min(y0, y1)), by = Math.min(318 - this.o.y, Math.max(y0, y1));
    if (ay > by) return;
    const b = this.perm(block);
    const dx = bx - ax + 1, dz = bz - az + 1;
    const layers = Math.max(1, Math.floor(32768 / (dx * dz)));
    for (let y = ay; y <= by; y += layers) {
      const yy = Math.min(by, y + layers - 1);
      try {
        this.dim.fillBlocks(
          new BlockVolume2(
            { x: this.o.x + ax, y: this.o.y + y, z: this.o.z + az },
            { x: this.o.x + bx, y: this.o.y + yy, z: this.o.z + bz }
          ),
          b,
          { ignoreChunkBoundErrors: true }
        );
      } catch (e) {
        if (++this.failures < 6) console.warn(`[spidey] site fill ${block} failed: ${e}`);
      }
    }
  }
  set(x, y, z, block) {
    const b = this.perm(block);
    const at3 = { x: this.o.x + x, y: this.o.y + y, z: this.o.z + z };
    try {
      if (typeof b === "string") this.dim.setBlockType(at3, b);
      else this.dim.setBlockPermutation(at3, b);
    } catch (e) {
      if (++this.failures < 6) console.warn(`[spidey] site set ${block} failed: ${e}`);
    }
  }
};
var MADE = /cobblestone|stonebrick|stone_bricks|_wall$|trapdoor|button|lever|pressure_plate|redstone|repeater|hopper|farmland|grass_path|dirt_path|hay_block|polished|smooth_stone|scaffolding|enchanting|beacon|shulker|banner|stripped|glazed|flower_pot|frame|jukebox|noteblock|piston|observer|loom|stonecutter|grindstone|cauldron|brewing|end_rod|planks|glass|_bed$|^minecraft:bed|chest|barrel|door|torch|lantern|wool|concrete|_bricks|brick_block|crafting_table|furnace|fence|_slab|stairs|carpet|bookshelf|ladder|rail|sign|terracotta|quartz|bell|anvil|smoker|lectern|composter|campfire/;
function surfaceOf(info) {
  return info.surface ?? [0, 0, info.w - 1, info.d - 1];
}
function loaded(dim, x0, z0, x1, z1) {
  for (let x = x0; x <= x1 + 15; x += 16) {
    for (let z = z0; z <= z1 + 15; z += 16) {
      if (!safe(() => dim.isChunkLoaded({ x: Math.min(x, x1), y: 64, z: Math.min(z, z1) }), false)) return false;
    }
  }
  return true;
}
function nearHome(x, z) {
  const ds = safe(() => world9.getDefaultSpawnLocation());
  if (ds && Math.hypot(ds.x - x, ds.z - z) < 48) return true;
  return world9.getAllPlayers().some((p) => {
    const sp = safe(() => p.getSpawnPoint());
    return !!sp && sp.dimension.id === "minecraft:overworld" && Math.hypot(sp.x - x, sp.z - z) < 48;
  });
}
function survey(dim, x, z, info, relaxed = false) {
  const [sx0, sz0, sx1, sz1] = surfaceOf(info);
  const pts = [[(sx0 + sx1) / 2, (sz0 + sz1) / 2], [sx0, sz0], [sx1, sz0], [sx0, sz1], [sx1, sz1]];
  const hs = [];
  for (const [px, pz] of pts) {
    const top = safe(() => dim.getTopmostBlock({ x: x + Math.floor(px), z: z + Math.floor(pz) }));
    if (!top || top.location.y > 300) return { ok: false, y: 0, why: "unloaded" };
    if (!relaxed && (top.isLiquid || top.typeId.includes("ice"))) return { ok: false, y: 0, why: "water" };
    let y = top.location.y;
    for (let k = 0; k < 24; k++) {
      const b = safe(() => dim.getBlock({ x: top.location.x, y, z: top.location.z }));
      const id = b?.typeId ?? "";
      if (/leaves|log|vine|air|grass$|short_grass|tall_grass|fern|flower|bush|snow_layer|azalea|mangrove_roots/.test(id) || id === "") y--;
      else break;
    }
    hs.push(y);
  }
  const cy = relaxed ? [...hs].sort((a, b) => a - b)[2] : hs[0];
  if (Math.max(...hs) - Math.min(...hs) > (relaxed ? 40 : 10)) return { ok: false, y: cy, why: "steep" };
  for (let px = sx0; px <= sx1; px += 2) {
    for (let pz = sz0; pz <= sz1; pz += 2) {
      for (let dy = -1; dy <= 13; dy += 2) {
        const id = safe(() => dim.getBlock({ x: x + px, y: cy + dy, z: z + pz }))?.typeId ?? "";
        if (MADE.test(id)) return { ok: false, y: cy, why: "built" };
      }
    }
  }
  return { ok: true, y: cy };
}
var building3 = /* @__PURE__ */ new Set();
function liftFor(info, ground) {
  return Math.max(0, -62 + info.below - ground);
}
function build(dim, kind, x, ground, z, then, redo) {
  const key = `${kind}@${x},${z}`;
  if (building3.has(key)) return;
  building3.add(key);
  const info = siteInfo(kind);
  const lift = redo ? redo.lift ?? 0 : liftFor(info, ground);
  const y = redo ? redo.y : ground + lift;
  const site = redo ?? { k: kind, x, y, z, done: false, ...lift ? { lift } : {} };
  if (!redo) db().sites.push(site);
  persist();
  system17.runJob((function* () {
    const sink = new WorldStructSink(dim, { x, y, z });
    const [sx0, sz0, sx1, sz1] = surfaceOf(info);
    for (let yy = 1; yy <= info.h; yy += 4) {
      sink.fill(sx0, yy, sz0, sx1, Math.min(info.h, yy + 3), sz1, "minecraft:air");
      yield;
    }
    for (let k = 1; k <= lift; k++) {
      sink.fill(sx0 - k, -k, sz0 - k, sx1 + k, -k, sz1 + k, "minecraft:grass_block");
      if (k % 4 === 0) yield;
    }
    sink.fill(sx0, -3, sz0, sx1, -1, sz1, "minecraft:stone");
    sink.fill(sx0, 0, sz0, sx1, 0, sz1, "minecraft:grass_block");
    for (const [px, pz] of [[sx0, sz0], [sx1 - 1, sz0], [sx0, sz1 - 1], [sx1 - 1, sz1 - 1]]) {
      const under = safe(() => dim.getBlock({ x: x + px, y: y - 4, z: z + pz }));
      if (under?.isLiquid || under?.isAir) sink.fill(px, -18, pz, px + 1, -4, pz + 1, "minecraft:stone");
    }
    yield;
    for (const _ of generateSite(kind, sink)) yield;
    const loot = stock(dim, site, info);
    site.done = true;
    persist();
    building3.delete(key);
    console.warn(`[spidey] built ${kind} at ${x} ${y} ${z} (${sink.failures} failures, ${loot})`);
    then?.(site);
  })());
}
function finishSites() {
  if (building3.size) return;
  const dim = ow();
  for (const s of db().sites) {
    if (s.done !== false) continue;
    const info = siteInfo(s.k);
    if (!world9.getAllPlayers().some((p) => p.dimension.id === dim.id && Math.hypot(p.location.x - s.x, p.location.z - s.z) < 120)) continue;
    if (!loaded(dim, s.x, s.z, s.x + info.w - 1, s.z + info.d - 1)) continue;
    build(dim, s.k, s.x, s.y, s.z, void 0, s);
    return;
  }
}
var LOOT = {
  stash: [
    ["spidey:suit_token", 4, 5],
    ["spidey:cure_kit", 2, 2],
    ["spidey:spider_dna", 3, 5],
    ["spidey:web_fluid", 8, 12],
    ["spidey:hormone_suppressant", 1, 1],
    ["spidey:wheat_cakes", 3, 5],
    ["minecraft:golden_apple", 1, 2],
    ["minecraft:iron_ingot", 4, 8]
  ],
  site: [
    ["spidey:suit_token", 2, 3],
    ["spidey:cure_kit", 1, 1],
    ["spidey:spider_dna", 1, 3],
    ["spidey:web_fluid", 4, 8],
    ["minecraft:iron_ingot", 3, 7],
    ["minecraft:gold_ingot", 1, 4],
    ["minecraft:cooked_beef", 4, 8],
    ["minecraft:ender_pearl", 1, 2],
    ["minecraft:redstone", 4, 10]
  ],
  tower: [
    ["spidey:goblin_tech", 2, 2],
    ["spidey:suit_token", 3, 4],
    ["spidey:cure_kit", 1, 2],
    ["minecraft:diamond", 1, 3],
    ["minecraft:golden_carrot", 4, 8],
    ["minecraft:emerald", 2, 5]
  ]
};
function rint(a, b) {
  return a + Math.floor(Math.random() * (b - a + 1));
}
function fillChest(dim, at3, table) {
  const inv = safe(() => dim.getBlock(at3)?.getComponent("minecraft:inventory"))?.container;
  if (!inv) return false;
  let slot = 0;
  for (const [id, a, b] of LOOT[table] ?? LOOT.site) {
    const n = rint(a, b);
    if (n <= 0) continue;
    safe(() => inv.setItem(slot, new ItemStack5(id, n)));
    slot += rint(1, 3);
    if (slot >= inv.size) break;
  }
  return true;
}
function stock(dim, s, info) {
  let chests = 0, packs = 0;
  for (const c of info.chests) if (fillChest(dim, { x: s.x + c.pos.x, y: s.y + c.pos.y, z: s.z + c.pos.z }, c.table)) chests++;
  for (const p of info.packs) {
    const at3 = { x: s.x + p.x, y: s.y + p.y, z: s.z + p.z };
    safe(() => dim.setBlockPermutation(at3, BlockPermutation2.resolve("minecraft:barrel", { facing_direction: 1 })));
    const inv = safe(() => dim.getBlock(at3)?.getComponent("minecraft:inventory"))?.container;
    try {
      if (inv) {
        inv.setItem(4, new ItemStack5("spidey:backpack", 1));
        packs++;
      }
    } catch {
    }
  }
  return `chests ${chests}/${info.chests.length}, backpacks ${packs}/${info.packs.length}`;
}
var CELL = 288;
var WEIGHTS = [
  ["apartment", 0.4],
  ["trainyard", 0.12],
  ["quarry", 0.12],
  ["powerstation", 0.12],
  ["sewerlab", 0.12],
  ["tower", 0.12]
];
function hash2(x, z, s) {
  let n = x * 374761393 + z * 668265263 + s * 1442695041 | 0;
  n = Math.imul(n ^ n >>> 13, 1274126177);
  n = n ^ n >>> 16;
  return (n >>> 0) / 4294967295;
}
function cellPlan(cx, cz) {
  if (hash2(cx, cz, 1) > 0.5) return void 0;
  let r = hash2(cx, cz, 2);
  let kind = "apartment";
  for (const [k, w] of WEIGHTS) {
    if (r < w) {
      kind = k;
      break;
    }
    r -= w;
  }
  const info = siteInfo(kind);
  const x = cx * CELL + 40 + Math.floor(hash2(cx, cz, 3) * (CELL - 80 - info.w));
  const z = cz * CELL + 40 + Math.floor(hash2(cx, cz, 4) * (CELL - 80 - info.d));
  return { kind, x, z };
}
function tooClose(x, z, minD) {
  return db().sites.some((s) => Math.hypot(s.x - x, s.z - z) < minD);
}
function tryNatural(p) {
  const dim = p.dimension;
  const cx0 = Math.floor(p.location.x / CELL), cz0 = Math.floor(p.location.z / CELL);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const cx = cx0 + dx, cz = cz0 + dz;
      const key = `${cx},${cz}`;
      if (db().skip.includes(key)) continue;
      const plan = cellPlan(cx, cz);
      if (!plan) {
        db().skip.push(key);
        continue;
      }
      const info = siteInfo(plan.kind);
      const c = { x: plan.x + info.w / 2, z: plan.z + info.d / 2 };
      const dist = Math.hypot(c.x - p.location.x, c.z - p.location.z);
      if (dist > 100 || dist < Math.max(info.w, info.d) / 2 + 14) continue;
      if (Math.hypot(plan.x, plan.z) < 96) {
        db().skip.push(key);
        continue;
      }
      if (db().sites.some((s) => s.x === plan.x && s.z === plan.z) || tooClose(plan.x, plan.z, 100)) {
        db().skip.push(key);
        continue;
      }
      if (!loaded(dim, plan.x, plan.z, plan.x + info.w - 1, plan.z + info.d - 1)) continue;
      const sv = survey(dim, plan.x, plan.z, info);
      db().skip.push(key);
      if (!sv.ok || nearHome(plan.x, plan.z)) {
        persist();
        continue;
      }
      build(dim, plan.kind, plan.x, sv.y, plan.z);
      return;
    }
  }
}
var pendingSites = /* @__PURE__ */ new Map();
var scanAgain = /* @__PURE__ */ new Map();
var areaN = 0;
function ensureSite(p, kind) {
  const have = nearestSite(p.location, kind, 900);
  if (have) return have;
  if (!pendingSites.has(kind) && system17.currentTick >= (scanAgain.get(kind) ?? 0)) {
    pendingSites.set(kind, { kind, pid: p.id, tries: 0, seen: system17.currentTick });
    tell(p, `\xA7bSpider-OS:\xA7f scanning for the ${SITE_NAMES[kind]}...`);
  }
  return void 0;
}
function tickPending() {
  const dim = ow();
  for (const pd of pendingSites.values()) {
    const p = world9.getAllPlayers().find((x) => x.id === pd.pid && x.dimension.id === "minecraft:overworld");
    if (!p) {
      if (system17.currentTick - pd.seen > 600) {
        if (pd.cand) cmd(dim, `tickingarea remove ${pd.cand.area}`);
        pendingSites.delete(pd.kind);
      }
      continue;
    }
    pd.seen = system17.currentTick;
    const info = siteInfo(pd.kind);
    if (!pd.cand) {
      if (pd.tries++ > 26) {
        pendingSites.delete(pd.kind);
        scanAgain.set(pd.kind, system17.currentTick + 1200);
        tell(p, `\xA77Spider-OS found no free ground for the ${SITE_NAMES[pd.kind]}. \xA7fHead away from your builds: it scans again in a minute.`);
        continue;
      }
      const look = p.getViewDirection();
      const yaw = Math.atan2(look.z, look.x) + (Math.random() - 0.5) * 2.2;
      const r = 70 + Math.random() * (40 + pd.tries * 3);
      const x = Math.floor(p.location.x + Math.cos(yaw) * r - info.w / 2);
      const z = Math.floor(p.location.z + Math.sin(yaw) * r - info.d / 2);
      if (tooClose(x, z, 80) || nearHome(x, z)) continue;
      const area = `spidey_site_${areaN++ % 4}`;
      cmd(dim, `tickingarea remove ${area}`);
      cmd(dim, `tickingarea add ${x - 16} 64 ${z - 16} ${x + info.w + 15} 64 ${z + info.d + 15} ${area} true`);
      pd.cand = { x, z, area, since: system17.currentTick };
      continue;
    }
    const c = pd.cand;
    const ready5 = loaded(dim, c.x, c.z, c.x + info.w - 1, c.z + info.d - 1);
    if (!ready5 && system17.currentTick - c.since < 400) continue;
    const sv = ready5 ? survey(dim, c.x, c.z, info, pd.tries > 9) : { ok: false, y: 0, why: "unloaded" };
    if (!sv.ok) {
      cmd(dim, `tickingarea remove ${c.area}`);
      pd.cand = void 0;
      continue;
    }
    pendingSites.delete(pd.kind);
    build(dim, pd.kind, c.x, sv.y, c.z, (s) => {
      system17.runTimeout(() => cmd(dim, `tickingarea remove ${c.area}`), 40);
      const c2 = siteCenter(s);
      for (const pl of world9.getAllPlayers()) {
        if (pl.dimension.id !== "minecraft:overworld") continue;
        tell(pl, `\xA7bSpider-OS:\xA7f found the \xA7e${SITE_NAMES[s.k]}\xA7f, ${Math.round(V.dist(pl.location, c2))} blocks ${dirWord(pl, c2)}. \xA77Follow the \u27A4 on the sidebar.`);
      }
    });
  }
}
var OBJ_SITE = {
  site_apartment: "apartment",
  cure_doc_ock: "trainyard",
  cure_sandman: "quarry",
  cure_electro: "powerstation",
  cure_lizard: "sewerlab",
  cure_goblin: "tower"
};
function navTarget(p, objKind) {
  if (!objKind) return void 0;
  const k = OBJ_SITE[objKind];
  if (!k || p.dimension.id !== "minecraft:overworld") return void 0;
  const s = nearestSite(p.location, k, 2e3);
  if (!s) return void 0;
  return { name: SITE_NAMES[k], at: k === "apartment" ? siteCenter(s) : siteArena(s) };
}
function dirWord(p, at3) {
  const a = Math.atan2(at3.z - p.location.z, at3.x - p.location.x) * 180 / Math.PI;
  const names = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"];
  return names[(Math.round(a / 45) % 8 + 8) % 8];
}
var spawnVillain;
var currentObjKind = () => void 0;
function hookLandmarks(objKind, spawner) {
  currentObjKind = objKind;
  spawnVillain = spawner;
}
var lastSpawn = /* @__PURE__ */ new Map();
function storyTick(p) {
  const ok = currentObjKind(p);
  if (!ok) return;
  const k = OBJ_SITE[ok];
  if (!k || p.dimension.id !== "minecraft:overworld") return;
  const s = nearestSite(p.location, k, 900) ?? ensureSite(p, k);
  if (!s) return;
  if (k === "apartment") {
    if (V.dist(p.location, siteCenter(s)) < 18) progress(p, "site_apartment");
    return;
  }
  const arena2 = siteArena(s);
  if (V.dist(p.location, arena2) > 34) return;
  const info = siteInfo(k);
  const there = safe(() => ow().getEntities({ type: info.villain, location: arena2, maxDistance: 96 }), []) ?? [];
  if (there.length) return;
  const key = `${k}@${s.x},${s.z}`;
  if (system17.currentTick - (lastSpawn.get(key) ?? -9999) < 200) return;
  lastSpawn.set(key, system17.currentTick);
  spawnVillain?.(p, info.villain, arena2, SITE_NAMES[k]);
}
var PACK_LORE = [
  "A crumpled photo booth strip: two teenagers pulling faces, one wearing a lab badge.",
  "A notebook full of web-fluid formulas. Half are crossed out. One is circled three times.",
  "A camera with a cracked lens. The last photo is a blurry red-and-blue shape on a rooftop.",
  'A science fair ribbon, second place, and a note: "next year, first."',
  "A pizza delivery cap with a hole burned through the top.",
  "Mechanical web-shooter blueprints, drawn on the back of a library card.",
  "A tiny jar of homemade adhesive. It is still sticky after all these years.",
  'A ticket stub from a school dance, with "sorry I left early" written on the back.',
  "A spare mask, hand-stitched, with uneven eyes.",
  "A watch that is stuck at the moment two universes touched."
];
function openBackpack(p) {
  if (!takeItem(p, "spidey:backpack", 1)) return;
  const d = data(p);
  const n = (d.packs ?? 0) + 1;
  d.packs = n;
  save(p);
  psound(p, "random.chestopen", 1, 1.2);
  particle(p.dimension, "spidey:gold", p.location);
  giveReward(p, "spidey:suit_token", 1 + (n % 3 === 0 ? 1 : 0));
  giveReward(p, pick(["spidey:spider_dna", "spidey:web_fluid", "spidey:wheat_cakes"]), 2);
  addXp(p, 60, "Backpack");
  title(p, `\xA76\xA7lBACKPACK ${n}`, "\xA77Something from another life", 60);
  tell(p, `\xA76Backpack ${n}:\xA7f ${PACK_LORE[(n - 1) % PACK_LORE.length]} \xA77(+Suit Token, +60 XP)`);
  progress(p, "backpack");
}
var lastNatural = /* @__PURE__ */ new Map();
function tickLandmarks() {
  const t = system17.currentTick;
  if (t % 20 === 0) safe(tickPending);
  if (t % 100 === 0) safe(finishSites);
  for (const p of world9.getAllPlayers()) {
    if (p.dimension.id !== "minecraft:overworld") continue;
    try {
      if (t % 20 === 0) storyTick(p);
      if (t - (lastNatural.get(p.id) ?? 0) >= 60 && data(p).settings.landmarks !== false) {
        lastNatural.set(p.id, t);
        if (!building3.size) tryNatural(p);
      }
    } catch (e) {
      console.warn(`[spidey] landmarks: ${e}`);
    }
  }
}
function buildHere(p, kind) {
  const info = siteInfo(kind);
  const look = p.getViewDirection();
  const x = Math.floor(p.location.x + look.x * (info.w / 2 + 8) - info.w / 2);
  const z = Math.floor(p.location.z + look.z * (info.d / 2 + 8) - info.d / 2);
  const dim = p.dimension;
  const area = `spidey_site_${areaN++ % 4}`;
  cmd(dim, `tickingarea remove ${area}`);
  cmd(dim, `tickingarea add ${x} 64 ${z} ${x + info.w - 1} 64 ${z + info.d - 1} ${area} true`);
  let tries = 0;
  const job3 = system17.runInterval(() => {
    tries++;
    if (!loaded(dim, x, z, x + info.w - 1, z + info.d - 1) && tries < 30) return;
    system17.clearRun(job3);
    const sv = survey(dim, x, z, { ...info, surface: [Math.floor(info.w / 2), Math.floor(info.d / 2), Math.floor(info.w / 2), Math.floor(info.d / 2)] });
    if (sv.why === "unloaded") {
      cmd(dim, `tickingarea remove ${area}`);
      tell(p, "\xA7cThat ground never loaded. Try again.");
      return;
    }
    build(dim, kind, x, sv.y, z, () => {
      system17.runTimeout(() => cmd(dim, `tickingarea remove ${area}`), 40);
      if (p.isValid) tell(p, `\xA7aBuilt the ${SITE_NAMES[kind]}.`);
    });
    sound(dim, "spidey.chapter", p.location, 1, 1);
  }, 10);
}
function clearSites() {
  store2 = { sites: [], skip: [] };
  persist();
}

// src/buffs.ts
import { system as system18 } from "@minecraft/server";
var rageUntil = /* @__PURE__ */ new Map();
var instinctUntil = /* @__PURE__ */ new Map();
var overdriveUntil = /* @__PURE__ */ new Map();
function raging(p) {
  return (rageUntil.get(p.id) ?? 0) > system18.currentTick;
}
function damageMult(p, d, target) {
  let m = 1;
  if (hasMod(d, "heavy")) m *= 1.2;
  if (hasMod(d, "air") && !p.isOnGround) m *= 1.3;
  if (raging(p)) m *= 1.5;
  if ((overdriveUntil.get(p.id) ?? 0) > system18.currentTick) m *= 1.5;
  if (target && (target.typeId === "spidey:venom" || target.typeId === "spidey:symbiote") && antiVenomOn(p)) m *= 2;
  return m;
}
function antiVenomOn(p) {
  return worn(p).full === "antivenom";
}
function dropBuffs(id) {
  rageUntil.delete(id);
  instinctUntil.delete(id);
  overdriveUntil.delete(id);
}

// src/combat.ts
import { EntityDamageCause as EntityDamageCause7, system as system19 } from "@minecraft/server";
var combos = /* @__PURE__ */ new Map();
var comboWindow = (d) => hasSkill(d, "combo_master") ? 54 : 36;
function comboCount(p) {
  const c = combos.get(p.id);
  if (!c) return 0;
  return system19.currentTick - c.last > comboWindow(data(p)) ? 0 : c.n;
}
var GROUND = ["jab", "hook", "kick", "jab", "spin_kick", "uppercut"];
var AIR = ["kick", "spin_kick", "hook", "kick"];
function symbiote2(p, d) {
  return symActive(p, d);
}
function hpOf(e) {
  const h = safe(() => e.getComponent("minecraft:health"));
  return h ? { cur: h.currentValue, max: h.effectiveMax } : void 0;
}
function isBoss2(e) {
  return safe(() => e.matches({ families: ["spidey_boss"] }), false) === true || e.typeId === "spidey:venom";
}
function popup(e, amount, color = "\xA7f") {
  const dim = safe(() => e.dimension);
  const at3 = safe(() => e.location);
  if (!dim || !at3) return;
  const h = safe(() => e.getComponent("minecraft:collision_box"));
  void h;
  const start = V.add(at3, { x: rand(-0.4, 0.4), y: 2.1, z: rand(-0.4, 0.4) });
  const tag = safe(() => dim.spawnEntity("spidey:popup", start));
  if (!tag) return;
  safe(() => tag.nameTag = `${color}\xA7l${amount >= 10 ? Math.round(amount) : Math.round(amount * 10) / 10}`);
  let t = 0;
  const id = system19.runInterval(() => {
    t++;
    if (!valid(tag) || t > 14) {
      system19.clearRun(id);
      if (valid(tag)) safe(() => tag.remove());
      return;
    }
    safe(() => tag.teleport(V.add(start, { x: 0, y: t * 0.06, z: 0 })));
  }, 1);
}
function hurt3(p, e, amount, color = "\xA7e") {
  if (amount <= 0) return;
  const ok = safe(() => e.applyDamage(amount, { cause: EntityDamageCause7.entityAttack, damagingEntity: p }), false);
  if (ok) popup(e, amount, color);
}
function hurtLater(p, e, amount, ticks = 10, color = "\xA7e") {
  system19.runTimeout(() => {
    if (valid(e) && valid(p)) hurt3(p, e, amount, color);
  }, ticks);
}
function knock3(e, dir, h, v) {
  system19.run(() => {
    if (valid(e)) safe(() => e.applyKnockback({ x: dir.x * h, z: dir.z * h }, v));
  });
}
function heavyImpact(p, target, at3, sym, launch, shake2 = 0.22) {
  particle(p.dimension, "spidey:impact_flash", at3);
  particle(p.dimension, sym ? "spidey:hit_spark_dark" : "spidey:hit_spark", at3);
  particle(p.dimension, sym ? "spidey:shockwave_dark" : "spidey:shockwave", target.location);
  sound(p.dimension, "spidey.heavy_impact", at3, 1, rand(1, 1.25));
  safe(() => cmd(p, `camerashake add @s ${shake2} 0.14 positional`));
  if (valid(target)) {
    safe(() => target.clearVelocity());
    effect(target, "slowness", 3, 9);
  }
  system19.runTimeout(launch, 2);
}
function onMeleeHit(p, target, o = {}) {
  const d = data(p);
  if (!d.powers || !valid(target) || !isShootable(target)) return;
  const s = state(p);
  const now4 = system19.currentTick;
  let c = combos.get(p.id);
  if (!c || now4 - c.last > comboWindow(d)) c = { n: 0, last: now4 };
  c.n++;
  c.last = now4;
  c.target = target.id;
  combos.set(p.id, c);
  const sym = symbiote2(p, d);
  const counter = now4 <= s.counterUntil;
  if (counter) s.counterUntil = 0;
  const bonus = meleeBonus(d, sym) * damageMult(p, d, target) * (counter ? 1.6 : 1);
  const kbScale = knockScale(d, sym);
  const dir = V.norm({ x: target.location.x - p.location.x, y: 0, z: target.location.z - p.location.z });
  const hp = hpOf(target);
  const boss = isBoss2(target);
  const spark = sym ? "spidey:hit_spark_dark" : "spidey:hit_spark";
  const hitAt = V.add(target.location, { x: 0, y: 1.1, z: 0 });
  const color = sym ? "\xA75" : "\xA7e";
  const deal = (mult, delay = 10) => {
    const amount = bonus * mult * (o.strike ? 2 : 1) + (o.ability ? 1 : 0) + (o.strike ? 2 : 0);
    if (o.ability) hurt3(p, target, amount, color);
    else hurtLater(p, target, amount, delay, color);
  };
  const sneak = o.launcher ?? p.isSneaking;
  const need = hasSkill(d, "takedown_plus") ? 75 : 100;
  if (sneak && s.focus >= need && hp && hp.cur <= hp.max * 0.5) {
    s.focus -= need;
    takedown(p, target, d, boss, dir);
    return;
  }
  if (sneak && webbedLevel(target) >= 3 && !boss) {
    act(p, "throw");
    const f = yawDir(p.getRotation().y);
    knock3(target, f, 2.4 * kbScale, 0.6);
    deal(1.6, 14);
    sound(p.dimension, "spidey.whoosh", p.location, 1, 0.8);
    particle(p.dimension, "spidey:wrap", hitAt);
    addFocus(p, 10);
    comboText(p, c.n, "WEB THROW");
    return;
  }
  if (sneak && p.isOnGround) {
    act(p, "uppercut");
    const big = hasSkill(d, "launcher_plus");
    knock3(target, dir, 0.15, boss ? 0.45 : big ? 1.25 : 1.05);
    deal(0.8, 4);
    if (big) hurtLater(p, target, 4, 12, color);
    system19.runTimeout(() => {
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
    if (finisher || counter) {
      deal(1.5);
      heavyImpact(p, target, hitAt, sym, () => knock3(target, dir, 1.4 * kbScale, -0.9));
    } else {
      knock3(target, dir, 0.12, boss ? 0.1 : 0.32);
      deal(0.8);
      system19.run(() => {
        if (valid(p)) setVelocity(p, { x: dir.x * 0.05, y: 0.3, z: dir.z * 0.05 });
      });
      sound(p.dimension, "spidey.kick_hit", hitAt, 0.9, rand(1, 1.2));
    }
    particle(p.dimension, spark, hitAt);
    addFocus(p, 6);
    comboText(p, c.n, counter ? "COUNTER" : finisher ? "SPIKE" : "AIR");
    return;
  }
  const move = GROUND[(c.n - 1) % GROUND.length];
  act(p, move);
  if (move === "uppercut" || counter) {
    deal(1.6);
    heavyImpact(p, target, hitAt, sym, () => knock3(target, dir, 0.9 * kbScale, boss ? 0.35 : 0.75));
    addFocus(p, counter ? 15 : 8);
    addXp(p, counter ? 3 : 1);
  } else if (move === "spin_kick") {
    knock3(target, dir, 1 * kbScale, 0.3);
    deal(1.3);
    particle(p.dimension, "spidey:fx_slash_white", hitAt);
    particle(p.dimension, "spidey:impact_flash", hitAt);
    particle(p.dimension, spark, hitAt);
    sound(p.dimension, "spidey.kick_hit", hitAt, 1, 0.85);
    sound(p.dimension, "spidey.whoosh", p.location, 0.6, 1.3);
    addFocus(p, 6);
  } else {
    knock3(target, dir, (move === "kick" ? 0.75 : 0.4) * kbScale, 0.2);
    deal(move === "kick" ? 1.2 : 1);
    particle(p.dimension, spark, hitAt);
    sound(p.dimension, move === "kick" ? "spidey.kick_hit" : "spidey.punch", hitAt, 0.9, rand(0.95, 1.15));
    addFocus(p, 5);
  }
  comboText(p, c.n, counter ? "COUNTER" : void 0);
}
var strikeBusy = /* @__PURE__ */ new Map();
function strikePress(p) {
  const d = data(p);
  if (!d.powers) return;
  const now4 = system19.currentTick;
  if ((strikeBusy.get(p.id) ?? 0) > now4) return;
  strikeBusy.set(p.id, now4 + 6);
  const target = aimTarget(p, 11, 0.55) ?? hostilesNear(p, p.location, 4).sort((a, b) => V.dist(a.location, p.location) - V.dist(b.location, p.location))[0];
  const sneak = p.isSneaking;
  if (!target) {
    if (!p.isOnGround && diveSlam(p)) return;
    const f = yawDir(p.getRotation().y);
    if (p.isOnGround) setVelocity(p, { x: f.x * 0.6, y: 0.12, z: f.z * 0.6 });
    act(p, sneak ? "uppercut" : "jab");
    actionbar(p, "\xA77No target in reach");
    return;
  }
  const dist = V.dist(target.location, p.location);
  const hitNow = () => {
    if (!valid(target) || !valid(p)) return;
    if (V.dist(target.location, p.location) > 4.2) return;
    onMeleeHit(p, target, { ability: true, launcher: sneak });
  };
  if (dist <= 3.2) {
    hitNow();
    return;
  }
  const to = V.norm(V.sub(target.location, p.location));
  const speed = Math.min(1.6, 0.7 + dist * 0.09);
  setVelocity(p, { x: to.x * speed, y: Math.max(0.15, to.y * speed + 0.12), z: to.z * speed });
  act(p, dist > 6 ? "web_strike" : "kick");
  sound(p.dimension, "spidey.whoosh", p.location, 0.9, 1.1);
  particle(p.dimension, "spidey:trail", V.add(p.location, { x: 0, y: 1, z: 0 }));
  const ticks = Math.max(3, Math.min(10, Math.round((dist - 2.2) / speed)));
  strikeBusy.set(p.id, now4 + ticks + 2);
  system19.runTimeout(hitNow, ticks);
}
function comboText(p, n, move) {
  if (n < 2 && !move) return;
  const s = state(p);
  const color = n >= 15 ? "\xA76" : n >= 8 ? "\xA7e" : "\xA7f";
  const focus = Math.floor(s.focus / 10);
  const bar2 = "\uE602".repeat(focus) + "\uE606".repeat(10 - focus);
  actionbar(p, `${color}\xA7l${n}x COMBO${move ? ` \xA7r\xA7c${move}` : ""} \xA7r\xA77FOCUS ${bar2}`);
  s.lastAlert = system19.currentTick;
  if (n > 0 && n % 10 === 0) {
    psound(p, "spidey.combo", 0.8, 1 + Math.min(0.5, n / 60));
    addXp(p, 3);
  }
}
function takedown(p, target, d, boss, dir) {
  const sym = symbiote2(p, d);
  const bonus = meleeBonus(d, sym);
  act(p, "takedown");
  sound(p.dimension, "spidey.combo", p.location, 1, 0.8);
  safe(() => p.camera.fade({ fadeColor: { red: 1, green: 1, blue: 1 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.05, fadeOutTime: 0.3 } }));
  setVelocity(p, { x: 0, y: 0.55, z: 0 });
  knock3(target, dir, 0.1, 0.8);
  system19.runTimeout(() => {
    if (!valid(target) || !valid(p)) return;
    const at3 = target.location;
    const hp = hpOf(target);
    const dmg = boss ? 14 + bonus * 3 : (hp?.cur ?? 40) + 20;
    hurt3(p, target, dmg, "\xA76");
    safe(() => target.applyKnockback({ x: dir.x * 1.2, z: dir.z * 1.2 }, -1.2));
    particle(p.dimension, sym ? "spidey:shockwave_dark" : "spidey:shockwave", at3);
    particle(p.dimension, sym ? "spidey:hit_spark_dark" : "spidey:hit_spark", V.add(at3, { x: 0, y: 1, z: 0 }));
    particle(p.dimension, "spidey:web_burst", at3);
    sound(p.dimension, "spidey.heavy_impact", at3, 1.3, 0.8);
    cmd(p, "camerashake add @s 0.4 0.3 positional");
    actionbar(p, "\xA76\xA7lTAKEDOWN!");
    state(p).lastAlert = system19.currentTick;
    addXp(p, 10, "Takedown");
    if (hasSkill(d, "finisher_heal")) {
      const php = safe(() => p.getComponent("minecraft:health"));
      if (php) safe(() => php.setCurrentValue(Math.min(php.effectiveMax, php.currentValue + 6)));
      particle(p.dimension, "spidey:focus", p.location);
    }
  }, 9);
}
function dropCombat(id) {
  combos.delete(id);
  strikeBusy.delete(id);
}
function killXp(p, dead, maxHp, boss) {
  void dead;
  const xp = boss ? 150 : 5 + maxHp / 4;
  addXp(p, xp, boss ? "Boss defeated" : void 0);
  addFocus(p, boss ? 30 : 6);
}

// src/crimes.ts
import { system as system22 } from "@minecraft/server";

// src/story.ts
import { system as system21, world as world10 } from "@minecraft/server";

// src/mutation.ts
import { system as system20 } from "@minecraft/server";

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

// src/mutation.ts
var STAGE_NAMES = ["Human", "Bitten", "Mutating", "Full Mutation"];
function grantPowers(p, source) {
  const d = data(p);
  if (d.powers) return;
  d.powers = true;
  d.hormone = Math.max(d.hormone, 1);
  save(p);
  progress(p, "bitten");
  if (!ownedSuits(p).length) giveSuit(p, "homemade");
  const reveal = () => {
    if (!valid(p)) return;
    title(p, "\xA7c\xA7lAWAKENED", source === "bite" ? "\xA7fThe spider's venom rewrites your DNA" : source === "hormone" ? "\xA7fArachnid hormones flood your system" : "\xA7fNothing feels ordinary any more", 80);
    ensureAbilities(p);
    tell(p, `\xA7fYour abilities are in your hotbar now: \xA7bhold Web Swing\xA7f to swing, \xA7cSpider Strike\xA7f to fight. You can \xA7ecrawl walls\xA7f, feel \xA7espider-sense\xA7f and survive any fall. You have \xA7e${data(p).hero.points} stat points\xA7f: spend them in \xA7cSpider Wheel > Stats\xA7f.`);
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
    title(p, "\xA7d\xA7lSTAGE 2", "\xA7fYou make your own webs now", 80);
    giveOrganicWebs(p);
    tell(p, "\xA7fNew power: \xA7dOrganic Webs\xA7f \u2014 no shooters, no fluid. Overusing them destabilises your DNA.");
  } else if (d.hormone === 3 && before < 3) {
    title(p, "\xA75\xA7lFULL MUTATION", "\xA7fStronger, faster, less stable", 80);
  } else {
    actionbar(p, `\xA7dDNA instability rises: ${Math.round(d.instability)}%`);
  }
  progress(p, "hormone");
}
function giveOrganicWebs(p) {
  ensureAbilities(p);
}
function drinkSuppressant(p) {
  const d = data(p);
  sound(p.dimension, "spidey.hormone", p.location, 1, 0.7);
  if (d.instability < 20 && d.hormone >= 2) {
    d.hormone--;
    title(p, "\xA7b\xA7lSTABILISED", `\xA7fBack to stage ${d.hormone}`, 60);
  } else {
    d.instability = clamp(d.instability - 60, 0, 100);
    actionbar(p, `\xA7bDNA stabilised. Instability ${Math.round(d.instability)}%`);
  }
  if (d.episodeUntil > system20.currentTick) endEpisode(p, d);
  save(p);
  progress(p, "suppress");
}
function startEpisode(p, d) {
  d.episodeUntil = system20.currentTick + 300;
  d.stats.episodes++;
  save(p);
  title(p, "\xA74\xA7lMUTATING", "\xA7fDrink a Suppressant Serum!", 70);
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
    const ball2 = safe(() => p.dimension.spawnEntity("spidey:web_ball", V.add(p.getHeadLocation(), dir)));
    const proj = ball2 && safe(() => ball2.getComponent("minecraft:projectile"));
    if (proj) {
      proj.owner = p;
      proj.shoot(V.mul(dir, 1.6));
    }
    sound(p.dimension, "spidey.thwip", p.location, 0.8, rand(0.6, 0.9));
  }
  particle(p.dimension, "spidey:glitch", p.location);
  if (system20.currentTick >= d.episodeUntil) endEpisode(p, d);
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
  d.corruption = Math.max(d.corruption, 1);
  save(p);
  sound(p.dimension, "spidey.bond", p.location);
  const wear = () => {
    if (!valid(p)) return;
    forceWear(p, "black");
    ensureAbilities(p);
    particle(p.dimension, "spidey:goo", V.add(p.location, { x: 0, y: 1, z: 0 }));
  };
  const done = () => {
    if (!valid(p)) return;
    title(p, "\xA7f\xA7lBONDED", "\xA77Stronger than any suit on Earth", 80);
    tell(p, "\xA7fThe symbiote has taken hold. While you wear the full \xA78Symbiote Suit\xA7f you get its strength, its healing and the \xA78Symbiote\xA7f ability (in your hotbar, next to the others). It is still settling in: darkness comes and goes until the \xA75bond\xA7f reaches 100%, then it stops. Take the suit off and its powers go with it.");
  };
  bondScene(p, wear, done);
  progress(p, "bond");
}
function giveItemOnce(p, id) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  if (!inv) return;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === id) return;
  if (data(p).locker[id]) return;
  giveReward(p, id);
}
function onBellRung(p, block) {
  const d = data(p);
  const w = worn(p);
  const wearingBlack = (w.counts["black"] ?? 0) > 0;
  stunVenomNear(block);
  if (!wearingBlack && !d.bonded) return false;
  if (!(d.saga === 2 && d.obj === 3)) {
    if (!wearingBlack) return false;
    stripSuit(p, "black", true);
    effect(p, "slowness", 40, 1);
    sound(p.dimension, "spidey.symbiote", p.location, 1.2, 0.7);
    for (let i = 0; i < 4; i++) particle(p.dimension, "spidey:goo", V.add(p.location, { x: 0, y: 1 + i * 0.4, z: 0 }));
    title(p, "\xA7f\xA7lRATTLED", "\xA77The bell shook the suit off you", 60);
    tell(p, "\xA78The symbiote hates that sound. \xA77The suit is in your inventory: put it back on any time.");
    return true;
  }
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
    safe(() => v.setDynamicProperty("spidey:stun", system20.currentTick + 100));
    sound(v.dimension, "spidey.roar", v.location, 1, 1.4);
  }
}
function tickMutation(p) {
  const d = data(p);
  const w = worn(p);
  const t = system20.currentTick;
  if (d.episodeUntil > t + 300) d.episodeUntil = t + 300;
  const want = wantedEffects(d, w.full);
  if (d.powers && rushing(p)) want.speed = Math.min(6, (want.speed ?? -1) + 3);
  syncEffects(p, want);
  if (d.powers && d.hormone >= 2) {
    d.instability = clamp(d.instability + (d.hormone >= 3 ? 0.025 : 9e-3), 0, 100);
    if (d.episodeUntil > t) episodeTick(p, d);
    else if (d.instability >= 100) startEpisode(p, d);
  } else if (d.episodeUntil > t) {
    episodeTick(p, d);
  }
  if (w.full === "black" && d.powers && d.corruption < 100) {
    d.corruption = clamp(d.corruption + 1.25, 0, 100);
    if (d.corruption >= 100) {
      safe(() => p.removeEffect("darkness"));
      sound(p.dimension, "spidey.bond", p.location, 1, 1.2);
      title(p, "\xA75\xA7lFULLY BONDED", "\xA77The darkness lifts", 70);
      save(p);
    } else if (t % 300 < 20) {
      effect(p, "darkness", 50, 0);
      psound(p, "spidey.heartbeat", 0.8, 0.8);
      actionbar(p, `\xA78\xA7o"${pick(WHISPERS)}" \xA7r\xA75Bond ${Math.floor(d.corruption)}%`);
      markAlert(p);
    } else if (Math.random() < 0.05) {
      actionbar(p, `\xA78\xA7o"${pick(WHISPERS)}"`);
    }
  }
  if (t % 100 < 20) save(p);
}
function wantedEffects(d, full) {
  const suit = SUIT_BY_ID[full ?? ""];
  const want = {};
  if (!d.powers && !suit) return want;
  const sym = d.powers && full === "black";
  const r = (k) => d.powers ? rank(d, k, sym) : 0;
  want.speed = Math.max(speedAmp(d, sym), suit?.speed ?? -1);
  want.jump_boost = Math.max(d.powers ? 1 : -1, suit?.jump ?? -1, r("speed") >= 10 ? 2 : -1);
  want.strength = Math.max(strengthAmp(d, sym), suit?.strength ?? -1, d.powers && d.hormone >= 3 ? 1 : -1);
  want.resistance = Math.min(3, Math.max(resistAmp(d, sym), suit?.resist ?? -1));
  want.health_boost = extraHearts(d, sym) / 2 - 1;
  want.regeneration = Math.max(regenLevel(d, sym), sym ? 0 : -1);
  want.night_vision = d.powers && d.hormone >= 3 || full === "multiverse" || sym ? 0 : -1;
  if (full === "antivenom") want.regeneration = Math.max(want.regeneration ?? -1, 0);
  if (full === "integrated" || full === "doombreaker") want.fire_resistance = 0;
  if (full === "cosmic") {
    want.regeneration = Math.max(want.regeneration ?? -1, 0);
    want.night_vision = 0;
  }
  for (const k of Object.keys(want)) if (want[k] < 0) delete want[k];
  return want;
}

// src/story.ts
function give(p, id, n = 1) {
  giveReward(p, id, n);
}
function near(p, type, r) {
  return (safe(() => p.dimension.getEntities({ location: p.location, maxDistance: r, type }), []) ?? []).length;
}
function countItem2(p, ids) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  let n = 0;
  for (let i = 0; inv && i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it && ids.includes(it.typeId)) n += it.amount;
  }
  for (const id of ids) n += data(p).locker[id] ?? 0;
  return n;
}
var HORMONE = "spidey:arachnid_hormone";
function ensureHormone(p, d) {
  if (d.hormone >= 2 || countItem2(p, [HORMONE])) return;
  give(p, HORMONE);
  tell(p, "\xA7dSpider-OS synthesised another Arachnid Hormone. \xA77This step needs mutation stage 2: drink it.");
}
function ensureSymbiote(p, d, why) {
  if (worn(p).full === "black") return;
  if (d.bonded) {
    if (ownedSuits(p).includes("black")) {
      actionbar(p, "\xA78Put the whole Symbiote Suit on: \xA7fSpider Wheel > Suits");
      return;
    }
    giveSuit(p, "black");
    tell(p, "\xA78The symbiote found its way back to you. \xA77Spider Wheel > Suits puts it on.");
    return;
  }
  if (!d.powers) {
    tell(p, "\xA78The symbiote only bonds with someone who has spider powers. \xA77Finish Saga 1 or use Quick Start first.");
    return;
  }
  if (near(p, "spidey:symbiote", 40) || meteorPending(p)) return;
  spawnNear(p, "spidey:symbiote", 7, 11);
  tell(p, `\xA78${why} \xA77Let it touch you.`);
}
function onSymbioteLost(at3, dimId) {
  system21.runTimeout(() => {
    for (const p of world10.getAllPlayers()) {
      if (p.dimension.id !== dimId || V.dist(p.location, at3) > 96) continue;
      const d = data(p);
      if (d.saga !== 2 || d.bonded || worn(p).full === "black") continue;
      ensureSymbiote(p, d, "The symbiote reformed from the goo.");
    }
  }, 60);
}
var SAGAS = [
  {
    id: 1,
    title: "With Great Power",
    tag: "Origin",
    icon: "textures/spidey/items/altered_spider_jar",
    intro: 'Last night a lab across town lost a jar. This morning they are calling it "nothing to worry about", very loudly, with torches, in your neighbourhood.',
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
          tell(p, `\xA7fLab channel, intercepted: \xA7c"Forty-two is out. No, don't tell anyone. Find a glass or something."`);
        },
        ensure: (p, d) => {
          if (d.powers || near(p, "spidey:altered_spider", 40) || countItem2(p, ["spidey:altered_spider_jar", HORMONE])) return;
          spawnNear(p, "spidey:altered_spider", 9, 14);
          actionbar(p, "\xA7cLab alert: \xA7fanother altered spider is crawling near you.");
        }
      },
      {
        text: "Point-launch 3 times",
        goal: 3,
        kind: "zip",
        hint: "Your abilities are in your hotbar. Look at a high spot, then SNEAK + use Web Swing to launch there."
      },
      {
        text: "Web-swing 150 blocks",
        goal: 150,
        kind: "swing",
        hint: "Select Web Swing and HOLD use: you swing, and keep chaining while you hold. Let go to fling forward."
      },
      {
        text: "Stop 5 thugs",
        goal: 5,
        kind: "thug",
        hint: "A few just appeared near you. Spider Strike dashes in and hits; keep using it for a full combo.",
        start: (p) => {
          for (let i = 0; i < 3; i++) setupHench(spawnNear(p, "spidey:thug", 12, 20), FIRST_FIGHT);
          tell(p, '\xA7fPolice scanner: \xA7c"...three of them, shaking down the corner shop. Nearest car is twenty minutes out."\xA7f You are twenty seconds out.');
        },
        // the goal is 5: keep a few around until it's reached
        ensure: (p, d) => {
          const want = Math.min(3, 5 - Math.floor(d.prog)) - near(p, "spidey:thug", 40);
          for (let i = 0; i < want; i++) setupHench(spawnNear(p, "spidey:thug", 12, 20), FIRST_FIGHT);
          if (want > 0) actionbar(p, "\xA7cScanner: \xA7fmore thugs showing up nearby.");
        }
      },
      {
        text: "Suit up: wear a full Homemade or Classic suit",
        goal: 1,
        kind: "wear",
        suits: ["homemade", "classic"],
        hint: "You got the Homemade Suit when you were bitten. Spider Wheel > Suits puts it on.",
        ensure: (p) => {
          if (ownedSuits(p).some((s) => s === "homemade" || s === "classic")) return;
          giveSuit(p, "homemade");
          tell(p, "\xA7fYou had no suit on you, so here's a fresh \xA7eHomemade Suit\xA7f. Spider Wheel > Suits puts it on.");
        }
      }
    ],
    reward: "Classic Suit, +3 stat points, Web Shooters, 4 Wheat Cakes",
    give: (p) => {
      giveSuit(p, "classic");
      bonusPoints(p, 3);
      giveItemOnce(p, "spidey:web_shooter");
      give(p, "spidey:wheat_cakes", 4);
    }
  },
  {
    id: 2,
    title: "Back in Black",
    tag: "Symbiote",
    icon: "textures/spidey/items/symbiote_sample",
    intro: "Something fell out of the sky tonight, and it aimed. It crossed four galaxies in the dark, all alone, looking for somebody exactly like you.",
    requires: [1],
    objectives: [
      {
        text: "Investigate the meteor crash",
        goal: 1,
        kind: "meteor_found",
        hint: "Look up! Follow the smoke trail to the crater.",
        start: (p) => startMeteor(p),
        // the symbiote can reach you before you reach the crater: then you've found it
        met: (p, d) => d.bonded || worn(p).full === "black",
        ensure: (p) => ensureMeteor(p)
      },
      {
        text: "Let the symbiote bond with you",
        goal: 1,
        kind: "bond",
        hint: "The black goo crawls toward you. Stand still and let it touch you.",
        met: (p, d) => d.bonded || worn(p).full === "black",
        ensure: (p, d) => ensureSymbiote(p, d, "The symbiote is crawling toward you again.")
      },
      {
        text: "Defeat 10 hostile mobs in the Black Suit",
        goal: 10,
        kind: "kill_black",
        hint: "Its powers work only while you wear the whole suit. Darkness comes and goes until the bond is full.",
        ensure: (p, d) => ensureSymbiote(p, d, "The symbiote slipped off you... it is crawling back.")
      },
      {
        text: "Break free: ring the church bell",
        goal: 1,
        kind: "bell_venom",
        hint: "A bell tower rose nearby. Climb it and ring the bell (interact) while wearing the suit.",
        start: (p) => buildBellTower(p),
        ensure: (p) => ensureBellTower(p)
      },
      {
        text: "Defeat Venom",
        goal: 1,
        kind: "venom_dead",
        hint: "The symbiote found a new host. Ring the bell again to stun Venom!",
        ensure: (p) => {
          if (!near(p, "spidey:venom", 80)) spawnVenomFor(p);
        }
      }
    ],
    reward: "Symbiote Suit (keep it!), the Symbiote ability, +3 stat points, 3 Symbiote Samples",
    give: (p) => {
      giveSuit(p, "black");
      ensureAbilities(p);
      bonusPoints(p, 3);
      give(p, "spidey:symbiote_sample", 3);
    }
  },
  {
    id: 3,
    title: "Brand New Day",
    tag: "Mutation",
    icon: "textures/spidey/items/arachnid_hormone",
    intro: "You woke up stuck to the ceiling, and you hadn't done it on purpose. The spider in your blood is still writing. Before it finishes the sentence, you need to decide which words are yours.",
    requires: [1],
    objectives: [
      {
        text: "Reach mutation stage 2 (drink the Arachnid Hormone)",
        goal: 2,
        kind: "stage",
        hint: "Drink the vial Spider-OS just synthesised for you.",
        start: (p, d) => give(p, HORMONE, d.hormone >= 1 ? 1 : 2),
        ensure: ensureHormone
      },
      {
        text: "Use your Organic Webs 25 times",
        goal: 25,
        kind: "organic_web",
        hint: "Your Web Swing and Web Shot are organic now: swing, launch or shoot 25 times.",
        start: (p, d) => {
          if (d.hormone >= 2) ensureAbilities(p);
        },
        ensure: (p, d) => {
          ensureHormone(p, d);
          if (d.hormone >= 2) ensureAbilities(p);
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
        },
        // episodes only happen at stage 2+, and a serum resets the instability
        ensure: (p, d) => {
          ensureHormone(p, d);
          if (d.hormone >= 2 && d.episodeUntil <= system21.currentTick && d.instability < 99) {
            d.instability = 99.6;
            save(p);
          }
        }
      },
      {
        text: "Stabilise: drink a Suppressant Serum",
        goal: 1,
        kind: "suppress",
        hint: "Craft it: Spider DNA + honey bottle + golden carrot. (You were given some DNA.)",
        start: (p) => give(p, "spidey:spider_dna", 2),
        ensure: (p) => {
          if (countItem2(p, ["spidey:hormone_suppressant", "spidey:spider_dna"])) return;
          give(p, "spidey:spider_dna", 2);
          tell(p, "\xA7bSpider-OS: \xA7fhere's more Spider DNA for the serum \xA77(DNA + honey bottle + golden carrot).");
        }
      },
      {
        text: "Brand new day: defeat 8 hostile mobs",
        goal: 8,
        kind: "kill",
        hint: "Go out and be somebody's good luck tonight."
      }
    ],
    reward: "Brand New Day Suit, +3 stat points, 2 Suppressant Serums",
    give: (p) => {
      giveSuit(p, "bnd");
      bonusPoints(p, 3);
      give(p, "spidey:hormone_suppressant", 2);
    }
  },
  {
    id: 4,
    title: "Incursion",
    tag: "Multiverse",
    icon: "textures/spidey/ui/icons/rift",
    intro: "There is a second sun in the sky, and it has streetlights. Another Earth is leaning on yours, and a rift has torn open between them. On the far side is a New York that already lost its Spider-Man, and two men who were paid to make sure nobody closes the door.",
    requires: [1],
    objectives: [
      {
        text: "Enter the incursion rift",
        goal: 1,
        kind: "rift_enter",
        hint: "A rift is opening near you. Walk into it.",
        start: (p) => beginIncursionSaga(p),
        met: (p) => inCity(p),
        // a rift closes after 3 minutes: open a new one if you missed it
        ensure: (p) => {
          if (inCity(p) || riftNear(p)) return;
          if (wdata().cityBuilt) openRiftNear(p);
          else beginIncursionSaga(p);
        }
      },
      {
        text: "Collect 3 Echo Fragments",
        goal: 3,
        kind: "echo",
        hint: "Echoes glow at the Church (west), the Train (north-east) and the House in Queens (south-east).",
        count: (_p, d) => d.echoes.length
      },
      {
        text: "Find the Incursion Core",
        goal: 1,
        kind: "arena",
        hint: "Head for the construction site in the south-east, under the glowing crystal."
      },
      {
        text: "Boss fight 1: defeat Deadpool",
        goal: 1,
        kind: "deadpool_dead",
        hint: "One-on-one in the arena. He teleports behind you and heals if you let him snack: keep the pressure on.",
        // beaten earlier (or by a friend) still counts
        met: () => arenaStage() !== "deadpool"
      },
      {
        text: "Boss fight 2: defeat Wolverine",
        goal: 1,
        kind: "wolverine_dead",
        hint: "He drops in once Deadpool is down. Dodge the pounce, punish his combos, don't let him heal.",
        met: () => arenaStage() === "core" || arenaStage() === "done"
      },
      {
        text: "Destroy the Incursion Core",
        goal: 1,
        kind: "core_dead",
        met: () => arenaStage() === "done",
        hint: "With its guardians gone the core's shield is down. Hit it!"
      }
    ],
    reward: "Multiverse Suit, +5 stat points, 4 Incursion Shards, rift travel",
    give: (p) => {
      giveSuit(p, "multiverse");
      bonusPoints(p, 5);
      give(p, "spidey:incursion_shard", 4);
    }
  },
  {
    id: 5,
    title: "Web of Echoes",
    tag: "Spider-Verse",
    icon: "textures/spidey/items/echo_fragment",
    intro: "You shut the door, but three other worlds had their fingers in it. Five men came through who each lost to a Spider-Man you have never met. Every one of them was somebody's friend, once. Beat them, cure them, send them home alive. You won't be alone at the end.",
    requires: [4],
    objectives: [
      {
        text: "Go to the Parker Apartments in Queens",
        goal: 1,
        kind: "site_apartment",
        hint: "Follow the \u27A4 on the sidebar. Peter's stash is in the closet of his room (third floor up, fire escape side).",
        start: (p) => {
          give(p, "spidey:cure_kit", 2);
          ensureSite(p, "apartment");
        },
        met: (p) => {
          const s = nearestSite(p.location, "apartment", 18);
          return !!s && p.dimension.id === "minecraft:overworld";
        }
      },
      {
        text: "Cure Doctor Octopus at the Train Yard",
        goal: 1,
        kind: "cure_doc_ock",
        hint: "He grabs and throws you, smashes the ground (red rings) and leaps. Bring him to 12%, then use an Echo Cure.",
        start: (p) => ensureSite(p, "trainyard")
      },
      {
        text: "Cure Sandman at the Sand Quarry",
        goal: 1,
        kind: "cure_sandman",
        hint: "Get out of his sandstorm (it heals him). At half health he turns giant: keep moving.",
        start: (p) => ensureSite(p, "quarry")
      },
      {
        text: "Cure Electro at the Power Station",
        goal: 1,
        kind: "cure_electro",
        hint: "Dodge the bolts, watch the sky for lightning markers. Water shorts him out.",
        start: (p) => ensureSite(p, "powerstation")
      },
      {
        text: "Cure the Lizard in the Sewer Lab",
        goal: 1,
        kind: "cure_lizard",
        hint: "Go down the manhole in the brick kiosk. Keep hitting him: he regenerates when left alone.",
        start: (p) => ensureSite(p, "sewerlab")
      },
      {
        text: "Final battle: cure the Green Goblin at Osborn Tower",
        goal: 1,
        kind: "cure_goblin",
        hint: "Two Spider-Men from other worlds fight beside you. Wreck his glider (45%), then finish it on the ground.",
        start: (p) => ensureSite(p, "tower")
      }
    ],
    reward: "Amazing Suit, Black & Gold Suit, +6 stat points, 3 Echo Cures",
    give: (p) => {
      giveSuit(p, "amazing");
      giveSuit(p, "integrated");
      bonusPoints(p, 6);
      give(p, "spidey:cure_kit", 3);
    }
  },
  {
    id: 6,
    title: "Doomsday",
    tag: "Doom",
    icon: "textures/spidey/items/doom_alloy",
    intro: "It started as rain, and then the rain had faces. Someone has been keeping count of the universes, and he is down to two: yours, and the ruined one you closed the door on. He intends to be left with one. His name is \xA72Victor von Doom\xA7f, and the worst part is that he may be right.",
    requires: [5],
    objectives: [
      {
        text: "Destroy 8 Doombots",
        goal: 8,
        kind: "doombot",
        hint: "They fall from the sky around you. A broken one overloads: finish it or get clear.",
        start: (p) => {
          resetDoomsday(p);
          tell(p, '\xA72A voice, from every one of them at once:\xA7f "This world is now an asset. Do not damage the asset."');
        }
      },
      {
        text: "Shut down 3 Reality Siphons",
        goal: 3,
        kind: "siphon",
        hint: "Follow the \u27A4 to the green light. Its guards feed the shield: break them first, then the siphon.",
        start: (p) => tell(p, "\xA7fThe sky is a shade paler than yesterday. \xA77Something is drinking it.")
      },
      {
        text: "Defeat Morwenna, Doom's Witch",
        goal: 1,
        kind: "witch",
        hint: "Dodge the homing bolts and step off the runes. When she ties a thread to you, hit her or run.",
        start: (p) => tell(p, "\xA7dSomeone hums nearby, a tune you don't know yet. \xA77Follow the \u27A4.")
      },
      {
        text: "Follow the trail to the ruined city",
        goal: 1,
        kind: "rift_enter",
        hint: "The siphons all pumped into one place: Earth-96283. A rift is opening. Step through.",
        start: (p) => ensureDoomRift(p),
        met: (p) => inCity(p),
        ensure: (p) => ensureDoomRift(p)
      },
      {
        text: "Defend the World Heart: 3 waves",
        goal: 3,
        kind: "heart_wave",
        hint: "It beats in the crater arena. Keep the Doombots off it. Two old enemies are already there, on your side.",
        start: (p) => tell(p, "\xA7fTwo universes left, one heart between them. \xA77If it stops, so does everybody.")
      },
      {
        text: "Stop Doctor Doom",
        goal: 1,
        kind: "doom_down",
        hint: "Break his force field with fast hits, dodge the runes and the beam. Bring him to his knees."
      }
    ],
    reward: "Doombreaker Suit, +7 stat points, 8 Latverian Alloy... and a world that isn't yours any more",
    give: (p) => {
      giveSuit(p, "doombreaker");
      bonusPoints(p, 7);
      give(p, "spidey:doom_alloy", 8);
    }
  },
  {
    id: 7,
    title: "Secret Wars",
    tag: "Battleworld",
    icon: "textures/spidey/items/cosmic_shard",
    intro: "Everything died. Then somebody swept up the pieces, glued them into one planet and called himself God. On \xA7aBattleworld\xA7f nobody remembers there was ever anything else. Nobody but you, because you were holding on to somebody's hand when the sky went white.",
    requires: [6],
    objectives: [
      {
        text: "Cross over to Battleworld",
        goal: 1,
        kind: "battle_enter",
        hint: "A rift opens as soon as the patchwork planet has formed. Step through.",
        start: (p) => {
          resetBattle();
          beginBattle(p);
        },
        met: (p) => inBattle(p),
        ensure: (p) => {
          if (inBattle(p) || riftNear(p)) return;
          if (battleBuilt()) openBattleRift(p);
          else beginBattle(p);
        }
      },
      {
        text: "Get past the Thunder Guard",
        goal: 4,
        kind: "thunder_guard",
        hint: "Doom's police hold the street to the citadel. Watch the hammers, dodge the lightning rings.",
        start: (p) => tell(p, '\xA7b"HALT. Name your baron." \xA7f...\xA7b "He has no baron. HE HAS NO BARON!"')
      },
      {
        text: "Gamma Sigil: beat the Gamma Baron",
        goal: 1,
        kind: "sigil_gamma",
        hint: "North, in the jungle. When he leaps, leave the ring on the ground. He gets faster at half health.",
        start: (p) => tell(p, "\xA7fThree barons, three sigils, one gate. \xA77The jungle is north of the ring road.")
      },
      {
        text: "Time Sigil: beat the Time Pharaoh",
        goal: 1,
        kind: "sigil_time",
        hint: "East, in the desert. When he starts to rewind, hit him four times fast or he undoes your work."
      },
      {
        text: "Night Sigil: beat the Night Baron",
        goal: 1,
        kind: "sigil_night",
        hint: "South, where the ground is black. You know this one. He has had a whole country to eat since."
      },
      {
        text: "Wake the Loom",
        goal: 1,
        kind: "loom",
        hint: "An alien machine stands south of the night arena. Use it: the sigils open the citadel through it."
      },
      {
        text: "Feed the Source",
        goal: 1,
        kind: "source",
        hint: "Through the open gate and down the stairs in the court. Hold any food and use it on him.",
        start: (p) => ensureFood(p),
        ensure: (p) => ensureFood(p)
      },
      {
        text: "Defeat God Emperor Doom",
        goal: 1,
        kind: "god_doom",
        hint: "In the court of the citadel. Jump the ring that rolls along the floor, and move the second time starts again."
      }
    ],
    reward: "Cosmic Suit, +10 stat points, 6 Cosmic Shards, Battleworld travel, and every world back where it belongs",
    give: (p) => {
      giveSuit(p, "cosmic");
      bonusPoints(p, 10);
      give(p, "spidey:cosmic_shard", 6);
    }
  }
];
hookLandmarks((p) => {
  const d = data(p);
  if (d.saga !== 5 || pending2.has(p.id)) return void 0;
  return currentObjective(d)?.kind;
}, spawnVillainFor);
setFinaleCheck((p) => {
  const d = data(p);
  return d.saga === 5 && currentObjective(d)?.kind === "cure_goblin";
});
var SAGA_BY_ID = Object.fromEntries(SAGAS.map((s) => [s.id, s]));
quest.kind = (p) => pending2.has(p.id) ? void 0 : currentObjective(data(p))?.kind;
quest.at = (p) => {
  const d = data(p);
  return { saga: d.saga, obj: d.obj, prog: d.prog };
};
function unlocked(d, s) {
  return d.settings.unlockAll || s.requires.every((r) => d.done.includes(r));
}
var pending2 = /* @__PURE__ */ new Set();
var begunAt = /* @__PURE__ */ new Map();
var lastEnsure = /* @__PURE__ */ new Map();
function onFightStep(p) {
  const d = data(p);
  const o = currentObjective(d);
  return d.saga === 4 && (o?.kind === "deadpool_dead" || o?.kind === "wolverine_dead" || o?.kind === "core_dead");
}
function startSaga(p, id) {
  const s = SAGA_BY_ID[id];
  const d = data(p);
  if (!s || !unlocked(d, s)) return;
  d.saga = id;
  d.obj = 0;
  d.prog = 0;
  if (id === 4 && d.done.includes(4)) d.echoes = [];
  if (id === 4 && (d.done.includes(4) || arenaStage() === "done")) resetArena();
  save(p);
  psound(p, "spidey.chapter", 1, 1);
  title(p, `\xA7c\xA7lSAGA ${id}`, `\xA7f${s.title}`, 70);
  pending2.add(p.id);
  system21.runTimeout(() => {
    pending2.delete(p.id);
    if (!valid(p)) return;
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
  pending2.delete(p.id);
  if (!valid(p)) return;
  const d = data(p);
  const o = currentObjective(d);
  if (!o) return;
  begunAt.set(p.id, system21.currentTick);
  if (isMet(p, d, o)) {
    tell(p, `\xA76\u25B6 Objective:\xA7f ${o.text} \xA7a(already done)`);
    completeObjective(p);
    return;
  }
  tell(p, `\xA76\u25B6 Objective:\xA7f ${o.text}
\xA77${o.hint}`);
  safe(() => o.start?.(p, d));
}
function isMet(p, d, o) {
  if (o.count) {
    const n = Math.min(o.goal, Math.max(0, safe(() => o.count(p, d), 0) ?? 0));
    if (n !== d.prog) {
      d.prog = n;
      save(p);
    }
  }
  if (d.prog >= o.goal) return true;
  if (safe(() => o.met?.(p, d), false)) return true;
  if (o.kind === "bitten") return d.powers;
  if (o.kind === "stage") return d.hormone >= o.goal;
  if (o.kind === "wear") return !!o.suits?.includes(worn(p).full);
  if (o.kind === "have") return countItem2(p, o.item ?? []) > 0;
  return false;
}
function completeObjective(p) {
  if (pending2.has(p.id)) return;
  const d = data(p);
  const s = SAGA_BY_ID[d.saga];
  if (!s) return;
  const o = s.objectives[d.obj];
  if (!o) return;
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
  pending2.add(p.id);
  system21.runTimeout(() => beginObjective(p), 50);
}
function finishSaga(p, s, d) {
  const replay = d.done.includes(s.id);
  if (!replay) d.done.push(s.id);
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
  const tokens = replay ? 2 : 4;
  safe(() => s.give(p));
  safe(() => p.addLevels(s.id * 3));
  giveReward(p, "spidey:suit_token", tokens);
  system21.runTimeout(() => {
    if (!valid(p)) return;
    victoryStinger(p);
    title(p, "\xA76\xA7lSAGA COMPLETE", `\xA7f${s.title}`, 90);
    particle(p.dimension, "spidey:gold", p.location);
    addXp(p, replay ? 100 : 300, "Saga complete");
    tell(p, `\xA7aSaga complete! \xA7fReward: \xA7e${s.reward}\xA7f, \xA76${tokens} Suit Tokens\xA7f. Open the Spider Wheel to start the next one (you can replay any saga).`);
  }, 40);
}
onProgress((p, kind, amount) => {
  const d = data(p);
  if (!d.saga) return;
  const o = currentObjective(d);
  if (!o || o.kind !== kind || o.count) return;
  d.prog = Math.min(o.goal, d.prog + amount);
  save(p);
  if (pending2.has(p.id)) return;
  if (d.prog >= o.goal) completeObjective(p);
  else if (o.goal > 1) {
    safe(() => p.onScreenDisplay.setActionBar(`\xA76${o.text}: \xA7f${Math.floor(d.prog)}/${o.goal}`));
  }
});
function checkState(p) {
  if (pending2.has(p.id)) return;
  const d = data(p);
  const o = currentObjective(d);
  if (!o) return;
  if (isMet(p, d, o)) {
    d.prog = o.goal;
    completeObjective(p);
    return;
  }
  const t = system21.currentTick;
  if (!begunAt.has(p.id)) begunAt.set(p.id, t);
  if (!o.ensure || t - (begunAt.get(p.id) ?? t) < 400 || t - (lastEnsure.get(p.id) ?? -99999) < 600) return;
  lastEnsure.set(p.id, t);
  safe(() => o.ensure(p, d));
}
function skipObjective(p) {
  const d = data(p);
  const o = currentObjective(d);
  if (!o || pending2.has(p.id)) return;
  d.prog = o.goal;
  completeObjective(p);
}
function dropSaga(id) {
  pending2.delete(id);
  begunAt.delete(id);
  lastEnsure.delete(id);
}
var FIRST_FIGHT = { pool: [0, 0, 1], tier: 1, tag: "spidey_story" };
function spawnNear(p, type, minR, maxR) {
  for (let tries = 0; tries < 12; tries++) {
    const ang2 = Math.random() * Math.PI * 2;
    const r = rand(minR, maxR);
    const x = p.location.x + Math.cos(ang2) * r;
    const z = p.location.z + Math.sin(ang2) * r;
    const top = safe(() => p.dimension.getTopmostBlock({ x, z }, Math.floor(p.location.y) + 12));
    if (!top || top.isLiquid || Math.abs(top.location.y - p.location.y) > 14) continue;
    const at3 = { x, y: top.location.y + 1, z };
    const e = safe(() => p.dimension.spawnEntity(type, at3));
    if (e) {
      particle(p.dimension, "spidey:glitch", at3);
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
    saveCrash(p, target);
    title(p, "\xA76\xA7lIMPACT", "\xA7fSomething crashed nearby. Go look!", 60);
    return;
  }
  meteors.push({ id: m.id, target, dim: p.dimension, owner: p.id, t: 0 });
  saveCrash(p, target);
  title(p, "\xA76\xA7lLOOK UP", "\xA7fSomething is falling from the sky...", 60);
  sound(p.dimension, "spidey.rumble", p.location, 1, 0.7);
  meteorScene(p, m, target);
}
var crashSites = [];
function saveCrash(p, at3) {
  safe(() => p.setDynamicProperty("spidey:crash", JSON.stringify({ x: at3.x, y: at3.y, z: at3.z, dim: p.dimension.id })));
}
function loadCrash(p) {
  const raw = safe(() => p.getDynamicProperty("spidey:crash"));
  if (!raw) return void 0;
  try {
    const c = JSON.parse(raw);
    return { pos: { x: c.x, y: c.y, z: c.z }, dim: c.dim };
  } catch {
    return void 0;
  }
}
function meteorPending(p) {
  return meteors.some((m) => m.owner === p.id);
}
function ensureMeteor(p) {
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
  const dirs = ["S", "SW", "W", "NW", "N", "NE", "E", "SE"];
  const dir = dirs[Math.round((Math.atan2(-to.x, to.z) * 180 / Math.PI + 360) % 360 / 45) % 8];
  actionbar(p, `\xA76Crash site: \xA7f${Math.round(V.len(to))}m ${dir}`);
}
function tickMeteors() {
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i];
    const e = world10.getEntity(m.id);
    if (!valid(e)) {
      meteors.splice(i, 1);
      continue;
    }
    m.t++;
    const to = V.sub(m.target, e.location);
    const d = V.len(to);
    if (d < 2.2 || m.t > 400) {
      meteors.splice(i, 1);
      const at3 = e.location;
      safe(() => e.remove());
      safe(() => m.dim.createExplosion(at3, 3.2, { breaksBlocks: true, causesFire: false }));
      particle(m.dim, "spidey:shockwave", at3);
      particle(m.dim, "spidey:ember", at3);
      particle(m.dim, "spidey:smoke", at3);
      particle(m.dim, "minecraft:huge_explosion_emitter", at3);
      sound(m.dim, "spidey.rumble", at3, 2, 0.6);
      sound(m.dim, "random.explode", at3, 2, 0.6);
      const owner = world10.getEntity(m.owner);
      if (valid(owner)) meteorImpact(owner, at3);
      cmd(m.dim, `fill ${Math.floor(at3.x) - 1} ${Math.floor(at3.y) - 2} ${Math.floor(at3.z) - 1} ${Math.floor(at3.x) + 1} ${Math.floor(at3.y) - 2} ${Math.floor(at3.z) + 1} blackstone replace`);
      cmd(m.dim, `setblock ${Math.floor(at3.x)} ${Math.floor(at3.y) - 2} ${Math.floor(at3.z)} crying_obsidian`);
      system21.runTimeout(() => {
        safe(() => m.dim.spawnEntity("spidey:symbiote", { x: at3.x, y: at3.y + 0.5, z: at3.z }));
        crashSites.push({ pos: at3, dim: m.dim.id, owner: m.owner });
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
    for (const p of world10.getAllPlayers()) {
      if (p.dimension.id !== c.dim || V.dist(p.location, c.pos) > 7) continue;
      crashSites.splice(i, 1);
      safe(() => p.setDynamicProperty("spidey:crash", void 0));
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
  safe(() => p.setDynamicProperty("spidey:bell_dim", dim.id));
}
function ensureBellTower(p) {
  const bell = safe(() => p.getDynamicProperty("spidey:bell"));
  const dim = safe(() => p.getDynamicProperty("spidey:bell_dim"));
  if (!bell || dim && dim !== p.dimension.id || V.dist(bell, p.location) > 200) {
    buildBellTower(p);
    tell(p, "\xA7fA bell tower rose near you. \xA77Climb it and ring the bell.");
    return;
  }
  const block = safe(() => p.dimension.getBlock(bell));
  if (block && block.typeId !== "minecraft:bell") {
    buildBellTower(p);
    tell(p, "\xA7fThe bell was gone, so a new bell tower rose near you.");
  }
}
function spawnVenomFor(p) {
  const bell = safe(() => p.getDynamicProperty("spidey:bell"));
  const base = bell ? { x: bell.x + 4, y: p.location.y, z: bell.z + 4 } : V.add(p.location, { x: 6, y: 0, z: 6 });
  const top = safe(() => p.dimension.getTopmostBlock({ x: base.x, z: base.z }, Math.floor(p.location.y) + 20));
  const at3 = { x: base.x + 0.5, y: (top?.location.y ?? p.location.y) + 1, z: base.z + 0.5 };
  system21.runTimeout(() => {
    const v = safe(() => p.dimension.spawnEntity("spidey:venom", at3));
    if (!v) return;
    particle(p.dimension, "spidey:goo", at3);
    sound(p.dimension, "spidey.roar", at3, 2, 0.9);
    safe(() => v.setProperty("spidey:anim", 2));
    system21.runTimeout(() => safe(() => v.setProperty("spidey:anim", 0)), 40);
    holdBoss(v, 140);
    villainIntro(p, v, "Venom", "The symbiote found a new host", "You threw us away, little spider. Now we are HUNGRY.", () => void 0);
  }, 60);
}
function randomThugNight() {
  const time = world10.getTimeOfDay();
  if (time < 13e3 || time > 23e3) return;
  for (const p of world10.getAllPlayers()) {
    if (p.dimension.id !== "minecraft:overworld") continue;
    if (!data(p).powers || Math.random() > 0.25) continue;
    const near2 = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 40, type: "spidey:thug" }), []) ?? [];
    if (near2.length >= 3) continue;
    setupHench(spawnNear(p, "spidey:thug", 18, 30));
    void randInt;
  }
}
function completeAll(p) {
  const d = data(p);
  if (!d.powers) grantPowers(p, "skip");
  d.hormone = Math.max(d.hormone, 2);
  giveOrganicWebs(p);
  giveItemOnce(p, "spidey:web_shooter");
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
    give(p, "spidey:echo_fragment");
  }
  d.saga = 0;
  d.obj = 0;
  d.prog = 0;
  save(p);
  if (xp) addXp(p, xp, "All sagas");
  victoryStinger(p);
  title(p, "\xA76\xA7lCOMPLETE!", "\xA7fEvery reward unlocked", 90);
  particle(p.dimension, "spidey:gold", p.location);
  tell(p, "\xA7aAll seven sagas are marked complete and every reward is yours \xA77(Classic, Symbiote, Brand New Day, Multiverse, Amazing, Black & Gold, Doombreaker and Cosmic suits, every ability incl. the Symbiote, organic webs, stat points, echoes and more)\xA7a. \xA7eYour new suits are in Spider Wheel > Suits: pick one and tap Equip.\xA7a Rift travel is unlocked. Open \xA7eSpider Wheel > Sagas\xA7a any time to replay a story.");
}

// src/crimes.ts
var KINDS = [
  { name: "Mugging", pool: [0, 0], n: [2, 3], minLevel: 1, blurb: "Street Crew thugs are robbing someone." },
  { name: "Armed Robbery", pool: [0, 0, 4], n: [3, 4], minLevel: 1, blurb: "A Street Crew job with hired guns." },
  { name: "Gang Turf War", pool: [0, 1, 1], n: [3, 5], minLevel: 2, blurb: "The Volt Gang is taking over a block." },
  { name: "Jack Crew Heist", pool: [2, 2, 0], n: [3, 4], minLevel: 3, blurb: "Pumpkin-masked crooks with rocket launchers." },
  { name: "Redline Convoy", pool: [3, 3, 4, 4], n: [3, 5], minLevel: 5, blurb: "Redline mercs guarding stolen tech." },
  { name: "Time-Rift Raid", pool: [5, 5, 6], n: [3, 4], minLevel: 7, blurb: "Chrono Raiders came through a time rift to loot." }
];
var crimes = /* @__PURE__ */ new Map();
function alive(e) {
  return valid(e) && (safe(() => e.getComponent("minecraft:health")?.currentValue, 1) ?? 1) > 0;
}
var nextAt = /* @__PURE__ */ new Map();
function activeCrime(p) {
  const c = crimes.get(p.id);
  if (!c) return void 0;
  const left = c.crooks.filter(alive);
  const t = TIERS[c.threat - 1];
  return {
    kind: c.kind.name,
    blurb: c.kind.blurb,
    threat: c.threat,
    threatName: `${t.col}${t.name}`,
    dist: Math.round(V.dist(p.location, c.pos)),
    dir: compass(p.location, c.pos),
    rel: relDir(p, c.pos),
    left: left.length,
    total: c.total,
    secs: Math.max(0, Math.ceil((c.until - system22.currentTick) / 20)),
    pos: c.pos,
    crooks: left
  };
}
function compass(from, to) {
  const a = Math.atan2(to.x - from.x, -(to.z - from.z)) * 180 / Math.PI;
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round((a + 360) % 360 / 45) % 8];
}
function relDir(p, at3) {
  const to = V.sub(at3, p.location);
  const ang2 = (Math.atan2(-to.x, to.z) * 180 / Math.PI - p.getRotation().y + 540) % 360 - 180;
  const a = Math.abs(ang2);
  const side2 = ang2 > 0 ? "RIGHT" : "LEFT";
  if (a < 22.5) return "\xA7a\u25B2 AHEAD";
  if (a < 67.5) return `\xA7e\u25B2 AHEAD ${side2}`;
  if (a < 112.5) return ang2 > 0 ? "\xA7e\u25B6 RIGHT" : "\xA7e\u25C0 LEFT";
  if (a < 157.5) return `\xA76\u25BC BEHIND ${side2}`;
  return "\xA76\u25BC BEHIND";
}
function pickKind(level, want) {
  if (want) {
    const k = KINDS.find((x) => x.name.toLowerCase().startsWith(want.toLowerCase()));
    if (k) return k;
  }
  const ok = KINDS.filter((k) => level >= k.minLevel);
  return ok[Math.floor(Math.random() * ok.length)] ?? KINDS[0];
}
function startCrime(p, want) {
  if (crimes.has(p.id)) return false;
  const d = data(p);
  const kind = pickKind(d.hero.level, want);
  const threat = rollTier(d.hero.level);
  const n = randInt(kind.n[0], kind.n[1]);
  const crooks = [];
  const first = spawnNear(p, "spidey:thug", 22, 36);
  if (!first) return false;
  crooks.push(first);
  for (let i = 1; i < n; i++) {
    const at3 = V.add(first.location, { x: rand(-3, 3), y: 0, z: rand(-3, 3) });
    const e = safe(() => p.dimension.spawnEntity("spidey:thug", at3));
    if (e) crooks.push(e);
  }
  crooks.forEach((e, i) => {
    const tier = i === 0 ? threat : clamp(threat + (Math.random() < 0.35 ? -1 : 0), 1, 4);
    setupHench(e, { pool: kind.pool, tier, tag: "spidey_crime" });
  });
  if (kind.name === "Time-Rift Raid") {
    sound(p.dimension, "spidey.rift", first.location, 1.5, 1.3);
    for (let i = 0; i < 6; i++) particle(p.dimension, "spidey:portal_swirl", V.add(first.location, { x: 0, y: 1 + i * 0.5, z: 0 }));
  }
  const now4 = system22.currentTick;
  const c = {
    kind,
    threat,
    dim: p.dimension,
    pos: first.location,
    crooks,
    until: now4 + 3600,
    total: crooks.length,
    remindAt: now4 + 600
  };
  crimes.set(p.id, c);
  alert(p, c);
  return true;
}
function alert(p, c) {
  const info = activeCrime(p);
  if (!info) return;
  psound(p, "spidey.sense", 1, 0.8);
  system22.runTimeout(() => valid(p) && psound(p, "spidey.ui_open", 0.9, 1.6), 4);
  system22.runTimeout(() => valid(p) && psound(p, "spidey.ui_open", 0.9, 1.6), 10);
  title(p, "\xA7c\xA7lCRIME!", `\xA7f${c.kind.name} \xA77\xB7 ${info.threatName} \xA77\xB7 \xA7f${info.dist}m`, 50);
  tell(p, `\xA7c\uE629 \xA7lCRIME ALERT\xA7r \xA7f${c.kind.name} \xA77(${info.threatName}\xA77 threat): ${c.kind.blurb} \xA7f${info.dist}m ${info.rel}\xA77. \xA78Spider Wheel > Radar shows where.`);
}
function endCrime(p, c, won) {
  crimes.delete(p.id);
  nextAt.set(p.id, system22.currentTick + randInt(2400, 4800));
  if (won) {
    const d = data(p);
    d.stats.crimes = (d.stats.crimes ?? 0) + 1;
    save(p);
    const xp = 30 + c.threat * 30;
    sound(p.dimension, "spidey.chapter", p.location, 0.8, 1.2);
    const tokens = c.threat >= 3 ? 2 : 1;
    title(p, "\xA7a\xA7lSTOPPED!", `\xA7e+${xp} XP \xA77\xB7 \xA76+${tokens} Suit Token${tokens > 1 ? "s" : ""}`, 50);
    addXp(p, xp);
    giveReward(p, "spidey:suit_token", tokens);
    addFocus(p, 20 + c.threat * 10);
    return;
  }
  for (const e of c.crooks) if (valid(e)) safe(() => e.remove());
  tell(p, "\xA77The crooks got away. Another crime will turn up.");
}
function releaseStrays(dim) {
  const active2 = /* @__PURE__ */ new Set();
  for (const c of crimes.values()) for (const e of c.crooks) if (valid(e)) active2.add(e.id);
  for (const e of safe(() => dim.getEntities({ type: "spidey:thug", tags: ["spidey_crime"] }), []) ?? []) {
    if (!active2.has(e.id)) safe(() => e.removeTag("spidey_crime"));
  }
}
function tickCrimes(p) {
  const d = data(p);
  const c = crimes.get(p.id);
  if (c) {
    const left = c.crooks.filter(alive);
    if (!left.length) {
      endCrime(p, c, true);
      return;
    }
    const far = p.dimension.id !== c.dim.id || V.dist(p.location, c.pos) > 160;
    if (far || system22.currentTick > c.until || !d.settings.crimes) {
      endCrime(p, c, false);
      return;
    }
    const lead = left[0];
    for (let y = 3; y <= 13; y += 2) particle(c.dim, "spidey:sense_mark", V.add(lead.location, { x: 0, y, z: 0 }));
    c.pos = lead.location;
    const dist = V.dist(p.location, c.pos);
    if (system22.currentTick > c.remindAt && dist > 24) {
      c.remindAt = system22.currentTick + 600;
      const info = activeCrime(p);
      if (info) tell(p, `\xA7c\uE629 \xA7fStill going: ${c.kind.name} \xA77\xB7 ${info.dist}m ${info.rel} \xA77\xB7 ${info.secs}s left`);
      psound(p, "spidey.ui_open", 0.7, 1.6);
    }
    return;
  }
  if (!d.powers || !d.settings.crimes) return;
  if (p.dimension.id !== "minecraft:overworld" || inCity(p)) return;
  const at3 = nextAt.get(p.id);
  if (at3 === void 0) {
    nextAt.set(p.id, system22.currentTick + randInt(1800, 3600));
    return;
  }
  if (system22.currentTick < at3) return;
  if (!startCrime(p)) nextAt.set(p.id, system22.currentTick + 600);
}
function dropCrime(id) {
  const c = crimes.get(id);
  if (c) {
    for (const e of c.crooks) if (valid(e)) safe(() => e.remove());
  }
  crimes.delete(id);
  nextAt.delete(id);
}
function radarBlips(p, range) {
  const c = crimes.get(p.id);
  const crew = new Set((c?.crooks ?? []).filter(alive).map((e) => e.id));
  const list = safe(() => p.dimension.getEntities({ type: "spidey:thug", location: p.location, maxDistance: range }), []) ?? [];
  const out = [];
  for (const e of list) {
    if (!alive(e)) continue;
    const t = TIERS[clamp(tierOf(e) || 1, 1, 4) - 1];
    out.push({
      e,
      crime: crew.has(e.id),
      label: `${t.col}${t.name} \xA7f${HENCH[variantOf(e)].name}`,
      dist: Math.round(V.dist(p.location, e.location))
    });
  }
  for (const e of c?.crooks ?? []) {
    if (!alive(e) || out.some((b) => b.e.id === e.id)) continue;
    const t = TIERS[clamp(tierOf(e) || 1, 1, 4) - 1];
    out.push({
      e,
      crime: true,
      label: `${t.col}${t.name} \xA7f${HENCH[variantOf(e)].name}`,
      dist: Math.round(V.dist(p.location, e.location))
    });
  }
  out.sort((a, b) => a.crime === b.crime ? a.dist - b.dist : a.crime ? -1 : 1);
  return out;
}
function radarGrid(p, blips, cols = 11, rows = 7) {
  const c = crimes.get(p.id);
  let reach = 24;
  for (const b of blips) reach = Math.max(reach, Math.min(160, b.dist + 4));
  if (c) reach = Math.max(reach, Math.min(160, V.dist(p.location, c.pos) + 4));
  const half = Math.floor(cols / 2);
  const halfR = Math.floor(rows / 2);
  const ROW = 1.45;
  const scale = Math.max(2, Math.ceil(Math.max(reach / half, reach / (halfR * ROW))));
  const yaw = p.getRotation().y * Math.PI / 180;
  const fx = -Math.sin(yaw), fz = Math.cos(yaw);
  const rx = -Math.cos(yaw), rz = -Math.sin(yaw);
  const grid = [];
  for (let r = 0; r < rows; r++) {
    grid.push([]);
    for (let k = 0; k < cols; k++) {
      const ring = Math.round(Math.hypot(k - half, (r - halfR) * ROW));
      grid[r].push(ring > 0 && ring % 3 === 0 ? "\xA78" : "\xA70");
    }
  }
  const place = (at3, col) => {
    const dx = at3.x - p.location.x, dz = at3.z - p.location.z;
    const right = (dx * rx + dz * rz) / scale;
    const fwd = (dx * fx + dz * fz) / scale;
    const k = clamp(Math.round(half + right), 0, cols - 1);
    const r = clamp(Math.round(halfR - fwd / ROW), 0, rows - 1);
    if (grid[r][k] !== "\xA7c") grid[r][k] = col;
  };
  for (const b of blips) if (!b.crime) place(b.e.location, "\xA76");
  if (c) place(c.pos, "\xA7e");
  for (const b of blips) if (b.crime) place(b.e.location, "\xA7c");
  grid[halfR][half] = "\xA7a";
  return { lines: grid.map((row) => row.map((col) => `${col}\u25A0`).join("")), scale };
}

// src/hud.ts
import { system as system24 } from "@minecraft/server";

// src/kit.ts
import { system as system23 } from "@minecraft/server";
var kits = /* @__PURE__ */ new Map();
function kit(p) {
  let k = kits.get(p.id);
  if (!k) {
    k = { ammo: ammoMax(data(p)), lastShot: 0, regenAt: 0, ready: {}, cdLen: {}, rageLines: [], drones: [], dronesUntil: 0, traps: [] };
    kits.set(p.id, k);
  }
  return k;
}
function symbiote3(p, d) {
  return symActive(p, d);
}
function symbioteReady(p, d) {
  return symActive(p, d);
}
var now3 = () => system23.currentTick;
function ready4(k, key) {
  return now3() >= (k.ready[key] ?? 0);
}
function startCd(k, key, ticks, p, category) {
  k.ready[key] = now3() + ticks;
  k.cdLen[key] = ticks;
  if (p && category) sweep(p, category, ticks);
}
function sweep(p, category, ticks) {
  if (ticks > 2) safe(() => p.startItemCooldown(category, ticks));
}
function cooldown(p, key) {
  const k = kit(p);
  const end = k.ready[key] ?? 0;
  const len = k.cdLen[key] ?? 1;
  const left = Math.max(0, end - now3());
  return { left: Math.ceil(left / 20), frac: left <= 0 ? 1 : 1 - left / len };
}
function chest3(p) {
  const back = yawDir(p.getRotation().y);
  return V.add(p.location, { x: -back.x * 0.25, y: 1.3, z: -back.z * 0.25 });
}
var center2 = (e) => bodyCenter(e);
function ammoMax(d) {
  return 20 + Math.floor(rank(d, "webs") / 2) * 2;
}
function ammo(p) {
  const k = kit(p);
  const max = ammoMax(data(p));
  if (k.ammo > max) k.ammo = max;
  return { cur: k.ammo, max };
}
function webShotAbility(p, item) {
  const k = kit(p);
  const need = p.isSneaking ? 2 : 1;
  if (k.ammo < need) {
    actionbar(p, "\xA7cOut of webs! \xA77Reloading...");
    psound(p, "random.click", 0.6, 1.6);
    return;
  }
  if (shotPress(p, item)) {
    k.ammo -= need;
    k.lastShot = now3();
  }
}
function tickAmmo(p, k, d) {
  const max = ammoMax(d);
  if (k.ammo >= max || now3() - k.lastShot < 16 || now3() < k.regenAt) return;
  k.ammo++;
  const base = hasMod(d, "websaver") ? 3 : 6;
  k.regenAt = now3() + Math.max(2, Math.round(base - rank(d, "webs") * 0.12));
}
var GADGETS = [
  { id: "bomb", name: "Web Bomb", level: 1, cd: 100, desc: "A thrown web grenade that webs everyone it bursts on." },
  { id: "electric", name: "Electric Web", level: 1, cd: 140, desc: "A shocking web: stuns its target and jumps to enemies close by." },
  { id: "impact", name: "Impact Web", level: 3, cd: 70, desc: "A heavy web that knocks an enemy away and pins them to walls." },
  { id: "burst", name: "Web Burst", level: 5, cd: 260, desc: "Leap up and web every enemy around you." },
  { id: "trap", name: "Web Trap", level: 7, cd: 160, desc: "A web mine. When an enemy walks close, everyone near is webbed and pulled in." },
  { id: "drones", name: "Spider-Drones", level: 9, cd: 600, desc: "Robot spiders fly with you for 20 seconds and zap your enemies." },
  { id: "shield", name: "Web Shield", level: 12, cd: 500, desc: "A dome of webbing around you that soaks up 10 hits." },
  { id: "gravity", name: "Gravity Web", level: 15, cd: 400, desc: "Lifts every enemy around you helplessly into the air." },
  { id: "blast", name: "Air Blast", level: 18, cd: 320, desc: "Compressed air that throws back every enemy in front of you." }
];
function gadgetUnlocked(d, g) {
  return d.hero.level >= g.level || d.settings.unlockAll;
}
function gadgetLevel(d) {
  return Math.min(4, Math.floor(rank(d, "webs") / 5));
}
function selectedGadget(d) {
  const g = GADGETS.find((x) => x.id === d.gadget);
  return g && gadgetUnlocked(d, g) ? g : GADGETS[0];
}
function selectGadget(p, id) {
  const d = data(p);
  d.gadget = id;
  save(p);
}
function cdFactor(d) {
  let f = gadgetCooldown(d);
  if (hasMod(d, "gadgeteer")) f *= 0.75;
  if (hasSkill(d, "gadget_overclock")) f *= 0.85;
  return f;
}
function useGadget(p) {
  const d = data(p);
  if (!d.powers) {
    actionbar(p, "\xA77You need spider powers first.");
    return;
  }
  const k = kit(p);
  if (p.isSneaking) {
    const list = GADGETS.filter((g2) => gadgetUnlocked(d, g2));
    const i = list.findIndex((g2) => g2.id === selectedGadget(d).id);
    const next = list[(i + 1) % list.length];
    selectGadget(p, next.id);
    const left = (k.ready["g:" + next.id] ?? 0) - now3();
    if (left > 2) sweep(p, "spidey_ab_gadgets", left);
    psound(p, "random.click", 0.7, 1.4);
    actionbar(p, `\xA7eGadget: \xA7f${next.name}  \xA77(${list.length} unlocked \xB7 sneak + use to switch)`);
    return;
  }
  const g = selectedGadget(d);
  const key = "g:" + g.id;
  if (!ready4(k, key)) {
    actionbar(p, `\xA77${g.name} recharging: \xA7f${cooldown(p, key).left}s`);
    return;
  }
  if (fireGadget(p, d, k, g)) {
    startCd(k, key, Math.round(g.cd * cdFactor(d)), p, "spidey_ab_gadgets");
    addXp(p, 2);
  }
}
function fireGadget(p, d, k, g) {
  switch (g.id) {
    case "bomb":
      return throwWebBomb(p);
    case "burst":
      return webBurst(p);
    case "electric":
      return electricWeb(p, d);
    case "impact":
      return impactWeb(p, d);
    case "trap":
      return webTrap(p, k);
    case "drones":
      return launchDrones(p, d, k);
    case "shield":
      return raiseShield2(p, d, k);
    case "gravity":
      return gravityWeb(p, d);
    case "blast":
      return airBlast(p, d);
  }
  return false;
}
function noTarget(p, what) {
  actionbar(p, `\xA77No target in sight \xA78(${what})`);
  return false;
}
function electricWeb(p, d) {
  const first = aimTarget(p, webRange(d));
  if (!first) return noTarget(p, "Electric Web");
  const chain = [first];
  const extra = hasSkill(d, "shock_web") ? 5 : 2;
  let last = first;
  for (let i = 0; i < extra; i++) {
    const next = hostilesNear(p, last.location, 6).filter((e) => !chain.includes(e)).sort((a, b) => V.dist(a.location, last.location) - V.dist(b.location, last.location))[0];
    if (!next) break;
    chain.push(next);
    last = next;
  }
  act(p, "thwip_r");
  sound(p.dimension, "spidey.zap", p.location, 1, rand(0.9, 1.1));
  const dmg = 4 + rank(d, "webs") * 0.25;
  chain.forEach((e, i) => {
    system23.runTimeout(() => {
      if (!valid(e) || !valid(p)) return;
      if (i === 0) flashPlayerLine(p, 6, LINE_ZAP, () => valid(e) ? center2(e) : void 0, 1, FROM_RHAND);
      else {
        const prev = chain[i - 1];
        flashLine(p.dimension, 6, LINE_ZAP, () => valid(e) ? { at: valid(prev) ? center2(prev) : center2(e), to: center2(e) } : void 0, 1);
      }
      hurt3(p, e, i === 0 ? dmg : dmg * 0.7, "\xA7b");
      webEntity(e, 1, p);
      effect(e, "slowness", 70, 3, false);
      effect(e, "weakness", 70, 0, false);
      particle(e.dimension, "spidey:hit_spark", center2(e));
      particle(e.dimension, "spidey:rift_spark", center2(e));
      sound(e.dimension, "spidey.zap", e.location, 0.7, 1.3);
    }, i * 3);
  });
  addFocus(p, 6);
  return true;
}
function impactWeb(p, d) {
  const t = aimTarget(p, webRange(d));
  if (!t) return noTarget(p, "Impact Web");
  act(p, "thwip_both");
  sound(p.dimension, "spidey.thwip", p.location, 1, 0.8);
  flashPlayerLine(p, 4, LINE_WEB, () => valid(t) ? center2(t) : void 0, 1, FROM_RHAND);
  const dir = V.norm({ x: t.location.x - p.location.x, y: 0, z: t.location.z - p.location.z });
  hurt3(p, t, 3 + rank(d, "webs") * 0.2, "\xA7f");
  safe(() => t.applyKnockback({ x: dir.x * 2.2, z: dir.z * 2.2 }, 0.3));
  system23.runTimeout(() => {
    if (!valid(t)) return;
    const behind = V.add(t.location, { x: dir.x * 0.9, y: 1, z: dir.z * 0.9 });
    const pinned = isSolid(t.dimension, V.floor(behind));
    webEntity(t, pinned ? 3 : 2, p);
    particle(t.dimension, "spidey:web_splat", center2(t));
    if (pinned) {
      effect(t, "slowness", 120, 9, false);
      particle(t.dimension, "spidey:wrap", center2(t));
      sound(t.dimension, "spidey.wrap", t.location, 1, 0.9);
      actionbar(p, "\xA7fPINNED TO THE WALL!");
    }
  }, 6);
  addFocus(p, 5);
  return true;
}
function webTrap(p, k) {
  const hit = safe(() => p.dimension.getBlockFromRay(p.getHeadLocation(), p.getViewDirection(), {
    maxDistance: 14,
    includePassableBlocks: false,
    includeLiquidBlocks: false
  }));
  const pos = hit ? V.add(hit.block.location, { x: 0.5, y: 1.05, z: 0.5 }) : V.add(p.location, { x: 0, y: 0.05, z: 0 });
  k.traps.push({ dim: p.dimension, pos, until: now3() + 1200 });
  if (k.traps.length > 3) k.traps.shift();
  act(p, "throw");
  sound(p.dimension, "spidey.thwip", p.location, 1, 0.6);
  particle(p.dimension, "spidey:web_splat", pos);
  actionbar(p, `\xA7fWeb Trap set \xA77(${k.traps.length}/3 active)`);
  return true;
}
function tickTraps(p, k) {
  if (!k.traps.length) return;
  k.traps = k.traps.filter((t) => {
    if (now3() > t.until) return false;
    if (now3() % 20 === 0) particle(t.dim, "spidey:web_dot", t.pos);
    if (t.dim.id !== p.dimension.id) return true;
    if (!hostilesNear(p, t.pos, 2.6).length) return true;
    particle(t.dim, "spidey:web_burst", t.pos);
    sound(t.dim, "spidey.web_bomb", t.pos, 1.2, 1.1);
    for (const e of hostilesNear(p, t.pos, 5.5)) {
      const to = V.norm(V.sub(t.pos, e.location));
      safe(() => e.applyKnockback({ x: to.x * 1.2, z: to.z * 1.2 }, 0.2));
      webEntity(e, 3, p);
      hurt3(p, e, 3, "\xA7f");
      flashLine(t.dim, 8, LINE_WEB, () => valid(e) ? { at: t.pos, to: center2(e) } : void 0);
    }
    addXp(p, 3);
    return false;
  });
}
function launchDrones(p, d, k) {
  clearDrones(k);
  const n = 2 + (rank(d, "webs") >= 10 ? 1 : 0) + (hasSkill(d, "double_drones") ? 2 : 0);
  for (let i = 0; i < n; i++) {
    const e = safe(() => p.dimension.spawnEntity("spidey:spider_drone", V.add(p.location, { x: 0, y: 2.2, z: 0 })));
    if (!e) continue;
    KEEP.add(e.id);
    safe(() => e.setProperty("spidey:slot", Math.round(i * 5 / n) % 5));
    const mounted = attach(p, e);
    safe(() => e.setProperty("spidey:mounted", mounted));
    k.drones.push({ e, phase: i / n * Math.PI * 2, next: now3() + 12 + i * 5 });
  }
  k.dronesUntil = now3() + 400;
  sound(p.dimension, "spidey.drone", p.location, 1, 1);
  act(p, "throw");
  actionbar(p, `\xA7b${k.drones.length} Spider-Drones deployed \xA77(20s)`);
  return k.drones.length > 0;
}
function clearDrones(k) {
  for (const dr of k.drones) {
    KEEP.delete(dr.e.id);
    if (valid(dr.e)) {
      particle(dr.e.dimension, "spidey:smoke", dr.e.location);
      safe(() => dr.e.remove());
    }
  }
  k.drones = [];
}
function tickDrones(p, k, d) {
  if (!k.drones.length) return;
  if (now3() > k.dronesUntil || !valid(p)) {
    clearDrones(k);
    return;
  }
  const foes = now3() % 4 === 0 ? hostilesNear(p, p.location, 13) : void 0;
  const base = V.add(p.location, { x: 0, y: 2.3, z: 0 });
  k.drones = k.drones.filter((dr) => valid(dr.e));
  for (const dr of k.drones) {
    const a = now3() * 0.07 + dr.phase;
    const mounted = isAttached(dr.e);
    const pos = V.add(base, { x: Math.cos(a) * 1.6, y: Math.sin(now3() * 0.11 + dr.phase) * 0.3, z: Math.sin(a) * 1.6 });
    if (!mounted) safe(() => dr.e.teleport(V.add(pos, { x: 0, y: 1.42, z: 0 })));
    let face3 = { x: -Math.sin(a), y: 0, z: Math.cos(a) };
    if (foes && foes.length && now3() >= dr.next) {
      const target = foes.sort((x, y) => V.dist(x.location, pos) - V.dist(y.location, pos))[0];
      face3 = V.norm(V.sub(target.location, pos));
      dr.next = now3() + 16;
      const zapFrom = () => {
        const to = V.norm({ x: target.location.x - p.location.x, y: 0, z: target.location.z - p.location.z });
        return V.add(p.location, { x: to.x * 1.3, y: 2.2, z: to.z * 1.3 });
      };
      flashLine(p.dimension, 4, LINE_ZAP, () => valid(p) && valid(target) ? { at: zapFrom(), to: center2(target) } : void 0, 1);
      hurt3(p, target, 2 + rank(d, "webs") * 0.12, "\xA7b");
      particle(target.dimension, "spidey:hit_spark", center2(target));
      if (Math.random() < 0.3) webEntity(target, 1, p);
      sound(p.dimension, "spidey.zap", pos, 0.5, 1.6);
    }
    safe(() => {
      dr.e.setProperty("spidey:fx", Math.round(face3.x * 100) / 100);
      dr.e.setProperty("spidey:fz", Math.round(face3.z * 100) / 100);
    });
  }
}
function raiseShield2(p, d, k) {
  dropShield(k, false);
  const max = 10 + (hasSkill(d, "shield_plus") ? 6 : 0);
  const e = safe(() => p.dimension.spawnEntity("spidey:web_shield", p.location));
  if (e) {
    KEEP.add(e.id);
    attach(p, e);
  }
  k.shield = { e, hits: max, max, until: now3() + 300 };
  effect(p, "resistance", 300, 1, false);
  act(p, "blossom");
  sound(p.dimension, "spidey.wrap", p.location, 1.2, 0.8);
  particle(p.dimension, "spidey:web_burst", V.add(p.location, { x: 0, y: 1, z: 0 }));
  return true;
}
function dropShield(k, burst2) {
  const sh = k.shield;
  if (!sh) return;
  k.shield = void 0;
  if (sh.e) {
    KEEP.delete(sh.e.id);
    if (valid(sh.e)) {
      if (burst2) {
        particle(sh.e.dimension, "spidey:web_burst", V.add(sh.e.location, { x: 0, y: 1, z: 0 }));
        sound(sh.e.dimension, "spidey.web_bomb", sh.e.location, 1, 1.4);
      }
      safe(() => sh.e.remove());
    }
  }
}
function shieldState(p) {
  const sh = kits.get(p.id)?.shield;
  return sh ? { hits: sh.hits, max: sh.max } : void 0;
}
function tickShield(p, k) {
  const sh = k.shield;
  if (!sh) return;
  if (now3() > sh.until) {
    dropShield(k, true);
    return;
  }
  if (sh.e && valid(sh.e) && !isAttached(sh.e)) safe(() => sh.e.teleport(V.add(p.location, { x: 0, y: 1.42, z: 0 })));
}
function absorbHit(p, amount, cause) {
  if (cause === "fall" || cause === "void" || cause === "suicide" || amount <= 0) return false;
  const k = kit(p);
  if (k.shield) {
    k.shield.hits--;
    system23.run(() => {
      if (!valid(p)) return;
      particle(p.dimension, "spidey:web_dot", V.add(p.location, { x: rand(-1, 1), y: rand(0.5, 2), z: rand(-1, 1) }));
      sound(p.dimension, "spidey.wrap", p.location, 0.6, 1.5);
      if (k.shield && k.shield.hits <= 0) {
        dropShield(k, true);
        actionbar(p, "\xA7cWeb Shield broken!");
      }
    });
    return true;
  }
  if ((instinctUntil.get(p.id) ?? 0) > now3()) {
    const side2 = V.rotY(yawDir(p.getRotation().y), Math.random() < 0.5 ? 90 : -90);
    system23.run(() => {
      if (!valid(p)) return;
      dodgeDash(p, side2, 0.9, 8);
      actionbar(p, "\xA7b\xA7lINSTINCT DODGE");
    });
    return true;
  }
  return false;
}
function gravityWeb(p, d) {
  const foes = hostilesNear(p, p.location, 9 + rank(d, "webs") * 0.15);
  if (!foes.length) {
    actionbar(p, "\xA77No enemies close enough for the Gravity Web.");
    return false;
  }
  act(p, "blossom");
  sound(p.dimension, "spidey.blossom", p.location, 1, 0.7);
  particle(p.dimension, "spidey:vortex", V.add(p.location, { x: 0, y: 1, z: 0 }));
  for (const e of foes) {
    flashPlayerLine(p, 7, LINE_WEB, () => valid(e) ? center2(e) : void 0, 3, FROM_CHEST);
    effect(e, "levitation", 55, 1, false);
    webEntity(e, 2, p);
    hurt3(p, e, 2, "\xA7f");
    system23.runTimeout(() => {
      if (valid(e)) effect(e, "slowness", 60, 2, false);
    }, 55);
  }
  addFocus(p, 8);
  return true;
}
function airBlast(p, d) {
  const look = p.getViewDirection();
  const flat2 = V.norm({ x: look.x, y: 0, z: look.z });
  act(p, "throw");
  sound(p.dimension, "spidey.heavy_impact", p.location, 1.2, 1.5);
  sound(p.dimension, "spidey.whoosh", p.location, 1, 0.6);
  for (let i = 1; i <= 6; i++) particle(p.dimension, "spidey:smoke", V.add(p.location, { x: flat2.x * i * 1.4, y: 1.1, z: flat2.z * i * 1.4 }));
  particle(p.dimension, "spidey:shockwave", V.add(p.location, { x: flat2.x * 2, y: 0.2, z: flat2.z * 2 }));
  cmd(p, "camerashake add @s 0.3 0.25 positional");
  for (const e of hostilesNear(p, p.location, 10)) {
    const to = V.sub(e.location, p.location);
    const dir = V.norm({ x: to.x, y: 0, z: to.z });
    if (V.dot(dir, flat2) < 0.45) continue;
    safe(() => e.applyKnockback({ x: dir.x * 3, z: dir.z * 3 }, 0.6));
    hurt3(p, e, 5 + rank(d, "webs") * 0.3, "\xA7f");
    effect(e, "weakness", 80, 0, false);
  }
  setVelocity(p, { x: -flat2.x * 0.35, y: 0.15, z: -flat2.z * 0.35 });
  return true;
}
var SYM_POWERS = [
  { id: "lash", name: "Tendril Lash", cd: 20, desc: "Keep pressing for a chain: whip, cross-cut, then a skewer that hits twice as hard." },
  { id: "yank", name: "Symbiote Yank", cd: 100, desc: "A tendril grabs an enemy, drags them to you and slams them." },
  { id: "spikes", name: "Abyss Spikes", cd: 170, desc: "Black spikes tear up through the ground in a line ahead of you and throw enemies into the air." },
  { id: "explosion", name: "Symbiote Explosion", cd: 500, desc: "The symbiote bursts out in every direction and throws everything back." },
  { id: "rage", name: "Venom Rage", cd: 2400, desc: "20 seconds of fury: +50% damage, faster, tougher, healing, and tendrils that strike everyone close by." }
];
function selectedSym(d) {
  return SYM_POWERS.find((s) => s.id === d.symPower) ?? SYM_POWERS[0];
}
function useSymbiote(p) {
  const d = data(p);
  if (!d.powers || !symbioteReady(p, d)) {
    actionbar(p, "\xA78Nothing answers. \xA77(Symbiote powers work only while you wear the full Symbiote Suit.)");
    return;
  }
  const k = kit(p);
  if (p.isSneaking) {
    const i = SYM_POWERS.findIndex((s) => s.id === selectedSym(d).id);
    const next = SYM_POWERS[(i + 1) % SYM_POWERS.length];
    d.symPower = next.id;
    save(p);
    const left = (k.ready["s:" + next.id] ?? 0) - now3();
    if (left > 2) sweep(p, "spidey_ab_symbiote", left);
    psound(p, "spidey.symbiote", 0.5, 1.4);
    actionbar(p, `\xA75Symbiote: \xA7f${next.name}  \xA77(sneak + use to switch)`);
    return;
  }
  const pw = selectedSym(d);
  const key = "s:" + pw.id;
  if (!ready4(k, key)) {
    if (pw.cd > 40) actionbar(p, `\xA78${pw.name} recharging: \xA7f${cooldown(p, key).left}s`);
    return;
  }
  let ok = false;
  if (pw.id === "lash") ok = tendrilLash(p, d);
  else if (pw.id === "yank") ok = symbioteYank(p, d);
  else if (pw.id === "spikes") ok = abyssSpikes(p, d);
  else if (pw.id === "explosion") ok = symbioteExplosion(p, d);
  else if (pw.id === "rage") ok = venomRage(p, k);
  if (ok) {
    startCd(k, key, pw.cd, p, "spidey_ab_symbiote");
    d.corruption = Math.min(100, d.corruption + (pw.id === "lash" ? 0.3 : 2));
    save(p);
  }
}
function tendril(p, ticks, to, from = FROM_BACK, retract = 3) {
  flashPlayerLine(p, ticks, LINE_TENDRIL, to, retract, from);
}
function symWear(p, mode, ticks) {
  const e = safe(() => p.dimension.spawnEntity("spidey:sym_aura", p.location));
  if (!e) return void 0;
  safe(() => e.setProperty("spidey:mode", mode));
  KEEP.add(e.id);
  if (!attach(p, e)) {
    KEEP.delete(e.id);
    safe(() => e.remove());
    return void 0;
  }
  system23.runTimeout(() => {
    KEEP.delete(e.id);
    if (valid(e)) safe(() => e.remove());
  }, ticks);
  return e;
}
function symHit(p, e, dmg, push2, lift) {
  if (!valid(e)) return;
  hurt3(p, e, dmg, "\xA75");
  particle(e.dimension, "spidey:hit_spark_dark", center2(e));
  const out = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
  if (push2 || lift) safe(() => e.applyKnockback({ x: out.x * push2, z: out.z * push2 }, lift));
}
function groundAt2(p, x, y, z) {
  const hit = safe(() => p.dimension.getBlockFromRay({ x, y: y + 2.5, z }, { x: 0, y: -1, z: 0 }, { maxDistance: 7, includePassableBlocks: false }));
  return hit ? hit.block.location.y + 1 : void 0;
}
function abyssSpikes(p, d) {
  if (!p.isOnGround) {
    setVelocity(p, { x: 0, y: -1.4, z: 0 });
  }
  act(p, "slam");
  sound(p.dimension, "spidey.surge", p.location, 1.1, 1.2);
  const look = p.getViewDirection();
  const flat2 = V.norm({ x: look.x, y: 0, z: look.z });
  const bonus = meleeBonus(d, true);
  const hit = /* @__PURE__ */ new Set();
  system23.runTimeout(() => {
    if (!valid(p)) return;
    let y = p.location.y;
    const from = { ...p.location };
    particle(p.dimension, "spidey:shockwave_dark", from);
    cmd(p, "camerashake add @s 0.35 0.45 positional");
    for (let i = 1; i <= 10; i++) {
      system23.runTimeout(() => {
        if (!valid(p)) return;
        const at3 = V.add(from, V.mul(flat2, i * 1.35));
        const g = groundAt2(p, at3.x, y, at3.z);
        if (g === void 0) return;
        y = g;
        at3.y = g;
        particle(p.dimension, "spidey:fx_spikes", at3);
        particle(p.dimension, "spidey:fx_goo_chunks", at3);
        if (i % 2) sound(p.dimension, "spidey.tendril", at3, 1, 0.55 + i * 0.05);
        for (const e of hostilesNear(p, at3, 2)) {
          if (hit.has(e.id)) continue;
          hit.add(e.id);
          symHit(p, e, 9 + bonus * 1.4, 0.35, 0.85);
          effect(e, "slowness", 40, 2, false);
          sound(e.dimension, "spidey.kick_hit", e.location, 0.9, 0.7);
        }
      }, i);
    }
    system23.runTimeout(() => valid(p) && addFocus(p, 4 + hit.size * 3), 12);
  }, 6);
  return true;
}
var lashChain = /* @__PURE__ */ new Map();
function tendrilLash(p, d) {
  const c = lashChain.get(p.id);
  const n = c && now3() - c.at < 45 ? (c.n + 1) % 3 : 0;
  lashChain.set(p.id, { n, at: now3() });
  if (n === 2) return skewer(p, d);
  act(p, n ? "throw" : "tendril_lash");
  sound(p.dimension, "spidey.tendril", p.location, 1.2, rand(0.85, 1));
  sound(p.dimension, "spidey.whoosh", p.location, 0.8, 0.7);
  const look = p.getViewDirection();
  const flat2 = V.norm({ x: look.x, y: 0, z: look.z });
  const targets2 = hostilesNear(p, p.location, 8).filter((e) => {
    const to = V.norm(V.sub(e.location, p.location));
    return V.dot({ x: to.x, y: 0, z: to.z }, flat2) > -0.25;
  }).slice(0, 6);
  const bonus = meleeBonus(d, true);
  if (!targets2.length) {
    [-36, -12, 12, 36].forEach((off, i) => {
      const dir = V.rotY(flat2, off);
      system23.runTimeout(() => {
        if (valid(p)) tendril(p, 6, () => V.add(bodyPoint(p, FROM_CHEST), V.add(V.mul(dir, 5.5), { x: 0, y: 0.5 - i * 0.2, z: 0 })));
      }, i);
    });
    return true;
  }
  targets2.forEach((e, i) => {
    system23.runTimeout(() => {
      if (!valid(p) || !valid(e)) return;
      tendril(p, 7, () => valid(e) ? center2(e) : void 0);
      system23.runTimeout(() => {
        if (!valid(p) || !valid(e)) return;
        const far = Math.hypot(e.location.x - p.location.x, e.location.z - p.location.z);
        symHit(p, e, 5 + bonus, clamp((3 - far) * 0.35, -1.3, 0.3), n ? 0.42 : 0.24);
        sound(e.dimension, "spidey.kick_hit", e.location, 0.8, rand(0.7, 0.85));
      }, 2);
    }, i);
  });
  cmd(p, "camerashake add @s 0.18 0.15 positional");
  addFocus(p, 4 + targets2.length * 2);
  return true;
}
function skewer(p, d) {
  act(p, "yank");
  const t = aimTarget(p, 11, 0.5);
  const look = p.getViewDirection();
  const tip = () => t && valid(t) ? center2(t) : V.add(bodyPoint(p, FROM_CHEST), V.mul(look, 7));
  sound(p.dimension, "spidey.tendril", p.location, 1.4, 0.6);
  sound(p.dimension, "spidey.symbiote", p.location, 0.8, 1.3);
  for (const from of [FROM_BACK, FROM_CHEST, FROM_RHAND]) tendril(p, 9, tip, from, 3);
  system23.runTimeout(() => {
    if (!valid(p)) return;
    const at3 = tip();
    const dmg = 10 + meleeBonus(d, true) * 2;
    particle(p.dimension, "spidey:hit_spark_dark", at3);
    particle(p.dimension, "spidey:fx_dark_flash", at3);
    particle(p.dimension, "spidey:fx_goo_chunks", at3);
    sound(p.dimension, "spidey.heavy_impact", at3, 1.2, 0.85);
    cmd(p, "camerashake add @s 0.28 0.2 positional");
    if (t && valid(t)) symHit(p, t, dmg, 2.2, 0.5);
    for (const e of hostilesNear(p, at3, 3)) if (e.id !== t?.id) symHit(p, e, dmg * 0.6, 1.6, 0.4);
    addFocus(p, 10);
  }, 3);
  return true;
}
function symbioteYank(p, d) {
  const t = aimTarget(p, 18, 0.7);
  if (!t) {
    actionbar(p, "\xA78No enemy to grab. \xA77Look at an enemy (up to 18 blocks).");
    return false;
  }
  act(p, "yank");
  sound(p.dimension, "spidey.tendril", p.location, 1.3, 0.75);
  tendril(p, 14, () => valid(t) ? center2(t) : void 0, FROM_RHAND, 3);
  const boss = safe(() => t.matches({ families: ["spidey_boss"] }), false) === true || t.typeId === "spidey:venom";
  for (let i = 2; i <= 8; i += 2) {
    system23.runTimeout(() => {
      if (!valid(t) || !valid(p)) return;
      const to = V.norm({ x: p.location.x - t.location.x, y: 0, z: p.location.z - t.location.z });
      if (V.dist(t.location, p.location) > 2.2) safe(() => t.applyKnockback({ x: to.x * (boss ? 0.5 : 1.6), z: to.z * (boss ? 0.5 : 1.6) }, 0.22));
    }, i);
  }
  system23.runTimeout(() => {
    if (!valid(t) || !valid(p)) return;
    safe(() => t.applyKnockback({ x: 0, z: 0 }, boss ? 0.4 : 0.9));
    tendril(p, 8, () => valid(t) ? V.add(t.location, { x: 0, y: 1.6, z: 0 }) : void 0);
    sound(p.dimension, "spidey.whoosh", p.location, 1, 0.6);
  }, 10);
  system23.runTimeout(() => {
    if (!valid(t) || !valid(p)) return;
    safe(() => t.applyKnockback({ x: 0, z: 0 }, -1.6));
  }, 15);
  system23.runTimeout(() => {
    if (!valid(t) || !valid(p)) return;
    hurt3(p, t, 8 + meleeBonus(d, true) * 1.2, "\xA75");
    particle(t.dimension, "spidey:hit_spark_dark", center2(t));
    particle(t.dimension, "spidey:shockwave_dark", t.location);
    sound(t.dimension, "spidey.heavy_impact", t.location, 1.2, 0.75);
    cmd(p, "camerashake add @s 0.35 0.25 positional");
    for (const e of hostilesNear(p, t.location, 3.5)) if (e.id !== t.id) symHit(p, e, 3, 1.2, 0.4);
    addFocus(p, 8);
  }, 18);
  return true;
}
function symbioteExplosion(p, d) {
  act(p, "surge");
  sound(p.dimension, "spidey.surge", p.location, 1.3, 0.9);
  setVelocity(p, { x: 0, y: 0.4, z: 0 });
  particle(p.dimension, "spidey:goo_spiral", p.location);
  system23.runTimeout(() => {
    if (!valid(p)) return;
    symWear(p, 1, 16);
    const bonus = meleeBonus(d, true);
    const reach = 8 + rank(d, "strength", true) * 0.15;
    const foes = hostilesNear(p, p.location, reach);
    foes.slice(0, 6).forEach((e) => tendril(p, 8, () => valid(e) ? center2(e) : void 0, FROM_CHEST, 4));
    particle(p.dimension, "spidey:shockwave_dark", p.location);
    particle(p.dimension, "spidey:shockwave_dark", chest3(p));
    sound(p.dimension, "spidey.heavy_impact", p.location, 1.6, 0.55);
    sound(p.dimension, "spidey.roar", p.location, 0.7, 1.3);
    cmd(p, "camerashake add @s 0.55 0.5 positional");
    safe(() => p.camera.fade({ fadeColor: { red: 0.05, green: 0, blue: 0.08 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.05, fadeOutTime: 0.35 } }));
    for (const e of foes) {
      symHit(p, e, 12 + bonus * 2, 2.6, 0.9);
      effect(e, "weakness", 100, 1, false);
    }
    particle(p.dimension, "spidey:fx_dark_flash", p.location);
    const mid = { ...p.location };
    const caught = new Set(foes.map((e) => e.id));
    [3.2, 6].forEach((r, ring) => {
      system23.runTimeout(() => {
        if (!valid(p)) return;
        const many = ring ? 14 : 9;
        for (let i = 0; i < many; i++) {
          const a = i / many * Math.PI * 2;
          const x = mid.x + Math.cos(a) * r, z = mid.z + Math.sin(a) * r;
          const g = groundAt2(p, x, mid.y, z);
          if (g !== void 0) particle(p.dimension, "spidey:fx_spikes", { x, y: g, z });
        }
        sound(p.dimension, "spidey.tendril", mid, 1.2, 0.6 + ring * 0.15);
        for (const e of hostilesNear(p, mid, r + 1.6)) {
          if (caught.has(e.id)) continue;
          caught.add(e.id);
          symHit(p, e, 8 + bonus, 1.2, 0.8);
        }
      }, 3 + ring * 4);
    });
    addXp(p, 4);
  }, 8);
  return true;
}
function venomRage(p, k) {
  rageUntil.set(p.id, now3() + 400);
  effect(p, "strength", 400, 2, false);
  effect(p, "speed", 400, 1, false);
  effect(p, "resistance", 400, 1, false);
  effect(p, "regeneration", 400, 1, false);
  sound(p.dimension, "spidey.roar", p.location, 1.5, 0.75);
  sound(p.dimension, "spidey.surge", p.location, 1, 0.7);
  safe(() => p.camera.fade({ fadeColor: { red: 0.25, green: 0, blue: 0.05 }, fadeTime: { fadeInTime: 0.1, holdTime: 0.25, fadeOutTime: 0.6 } }));
  cmd(p, "camerashake add @s 0.4 0.6 positional");
  act(p, "roar");
  particle(p.dimension, "spidey:goo_spiral", p.location);
  killRage(k);
  k.symFx = symWear(p, 0, 400);
  actionbar(p, "\xA74\xA7lVENOM RAGE \xA7r\xA77+50% damage for 20 seconds");
  return true;
}
function killRage(k) {
  for (const e of k.rageLines) killLine(e);
  k.rageLines = [];
  if (k.symFx) {
    KEEP.delete(k.symFx.id);
    if (valid(k.symFx)) safe(() => k.symFx.remove());
    k.symFx = void 0;
  }
}
function tickRage(p, k) {
  if (!k.symFx) return;
  if (!raging(p) || !valid(k.symFx) || !symActive(p, data(p))) {
    killRage(k);
    if (raging(p)) rageUntil.delete(p.id);
    return;
  }
  if (now3() % 15 !== 0) return;
  const d = data(p);
  hostilesNear(p, p.location, 8).slice(0, 3).forEach((e, i) => {
    system23.runTimeout(() => {
      if (!valid(p) || !valid(e)) return;
      tendril(p, 6, () => valid(e) ? center2(e) : void 0);
      system23.runTimeout(() => {
        if (!valid(p) || !valid(e)) return;
        symHit(p, e, 4 + meleeBonus(d, true) * 0.5, 0.9, 0.25);
        sound(p.dimension, "spidey.tendril", e.location, 0.6, rand(0.8, 1.1));
      }, 2);
    }, i * 2);
  });
}
var SUIT_POWERS = {
  homemade: { name: "Underdog", cd: 1200, desc: "Heal, fill half your Focus and get a burst of speed and toughness." },
  classic: { name: "Web Blast", cd: 1200, desc: "Webs fly from you in every direction and wrap up every enemy around." },
  bnd: { name: "Arachnid Instinct", cd: 1500, desc: "15 seconds where the hormone takes over: you dodge every hit and move faster." },
  black: { name: "Dark Surge", cd: 1200, desc: "Tendrils grab every enemy around you, drag them in and slam them down." },
  multiverse: { name: "Echo Strike", cd: 1400, desc: "Echoes from other universes strike every enemy around you three times." },
  amazing: { name: "Web Lattice", cd: 1100, desc: "A huge web net fires ahead of you: every enemy in front is pulled together and stuck." },
  antivenom: { name: "Purge", cd: 1300, desc: "A white shockwave: heals you, clears bad effects and burns enemies (triple damage to symbiotes)." },
  integrated: { name: "Golden Overdrive", cd: 1500, desc: "12 seconds of golden tech: faster, harder hits, and a golden web shock around you." },
  doombreaker: { name: "Tyrant's Volley", cd: 1400, desc: "A force field goes up and green beams lash out at every enemy around you, three times over." },
  cosmic: { name: "Supernova", cd: 1700, desc: "Gravity lets go of every enemy around you, holds them in the air, then a star goes off." }
};
function suitPowerKey(p) {
  const full = worn(p).full;
  return full ? "p:" + full : void 0;
}
function useSuitPower(p) {
  const d = data(p);
  if (!d.powers) {
    actionbar(p, "\xA77You need spider powers first.");
    return;
  }
  const full = worn(p).full;
  if (!full) {
    actionbar(p, "\xA77Suit Power needs a \xA7fcomplete suit\xA77: mask, chest, legs and boots of the same suit.");
    return;
  }
  const k = kit(p);
  const key = "p:" + full;
  const sp = SUIT_POWERS[full];
  if (!ready4(k, key)) {
    actionbar(p, `\xA76${sp.name} \xA77recharging: \xA7f${cooldown(p, key).left}s`);
    return;
  }
  startCd(k, key, sp.cd, p, "spidey_ab_power");
  sound(p.dimension, "spidey.levelup", p.location, 0.8, 1.3);
  safe(() => p.onScreenDisplay.setTitle("\xA76" + sp.name, { subtitle: "\xA77SUIT POWER", fadeInDuration: 2, stayDuration: 20, fadeOutDuration: 8 }));
  const foes = hostilesNear(p, p.location, 14);
  const bonus = meleeBonus(d, symbiote3(p, d));
  const c = V.add(p.location, { x: 0, y: 1.2, z: 0 });
  switch (full) {
    case "homemade": {
      const hp = safe(() => p.getComponent("minecraft:health"));
      if (hp) safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 10)));
      addFocus(p, 50);
      effect(p, "speed", 200, 2, false);
      effect(p, "resistance", 200, 1, false);
      particle(p.dimension, "spidey:focus", p.location);
      break;
    }
    case "classic":
      act(p, "blossom");
      setVelocity(p, { x: 0, y: 0.6, z: 0 });
      sound(p.dimension, "spidey.blossom", p.location, 1.2, 1);
      system23.runTimeout(() => {
        if (!valid(p)) return;
        particle(p.dimension, "spidey:web_burst", c);
        for (const e of foes) {
          if (!valid(e)) continue;
          flashPlayerLine(p, 9, LINE_WEB, () => valid(e) ? center2(e) : void 0, 3, FROM_CHEST);
          webEntity(e, 3, p);
          hurt3(p, e, 4 + bonus * 0.5, "\xA7f");
        }
      }, 6);
      break;
    case "bnd":
      instinctUntil.set(p.id, now3() + 300);
      effect(p, "speed", 300, 2, false);
      effect(p, "jump_boost", 300, 2, false);
      effect(p, "night_vision", 320, 0, false);
      particle(p.dimension, "spidey:sense", c);
      sound(p.dimension, "spidey.hormone", p.location, 1, 1.2);
      break;
    case "black":
      act(p, "surge");
      sound(p.dimension, "spidey.symbiote", p.location, 1.4, 0.7);
      for (const e of foes) {
        tendril(p, 10, () => valid(e) ? center2(e) : void 0);
        for (let i = 1; i <= 7; i += 2) {
          system23.runTimeout(() => {
            if (!valid(e) || !valid(p)) return;
            const to = V.norm({ x: p.location.x - e.location.x, y: 0, z: p.location.z - e.location.z });
            if (V.dist(e.location, p.location) > 2) safe(() => e.applyKnockback({ x: to.x * 1.3, z: to.z * 1.3 }, 0.2));
          }, i);
        }
      }
      system23.runTimeout(() => {
        if (!valid(p)) return;
        particle(p.dimension, "spidey:shockwave_dark", p.location);
        sound(p.dimension, "spidey.heavy_impact", p.location, 1.5, 0.5);
        cmd(p, "camerashake add @s 0.6 0.5 positional");
        symWear(p, 1, 16);
        for (const e of hostilesNear(p, p.location, 6)) {
          hurt3(p, e, 10 + bonus, "\xA75");
          safe(() => e.applyKnockback({ x: 0, z: 0 }, 0.9));
        }
      }, 11);
      break;
    case "amazing": {
      act(p, "thwip_both");
      sound(p.dimension, "spidey.web_bomb", p.location, 1.2, 0.8);
      const look = p.getViewDirection();
      const flat2 = V.norm({ x: look.x, y: 0, z: look.z });
      const ahead = V.add(p.location, V.mul(flat2, 6));
      const caught = hostilesNear(p, p.location, 16).filter((e) => {
        const to = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
        return V.dot(to, flat2) > 0.45;
      });
      particle(p.dimension, "spidey:web_burst", V.add(ahead, { x: 0, y: 1, z: 0 }));
      for (const e of caught) {
        flashPlayerLine(p, 10, LINE_WEB, () => valid(e) ? center2(e) : void 0, 3, FROM_CHEST);
        system23.runTimeout(() => {
          if (!valid(e)) return;
          const to = V.sub(ahead, e.location);
          const dd = Math.max(1, V.len(to));
          safe(() => e.applyKnockback({ x: to.x / dd * Math.min(2.2, dd * 0.35), z: to.z / dd * Math.min(2.2, dd * 0.35) }, 0.25));
          webEntity(e, 3, p);
          hurt3(p, e, 5 + bonus * 0.5, "\xA7f");
          particle(e.dimension, "spidey:web_burst", center2(e));
        }, 4);
      }
      break;
    }
    case "antivenom": {
      act(p, "surge");
      sound(p.dimension, "spidey.cure", p.location, 1.2, 1.1);
      sound(p.dimension, "spidey.heavy_impact", p.location, 1, 1.2);
      particle(p.dimension, "spidey:cure_swirl", p.location);
      particle(p.dimension, "spidey:echo_burst", c);
      const hp = safe(() => p.getComponent("minecraft:health"));
      if (hp) safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 8)));
      for (const bad of ["poison", "wither", "weakness", "slowness", "blindness", "darkness", "nausea", "mining_fatigue", "hunger"]) {
        safe(() => p.removeEffect(bad));
      }
      for (const e of hostilesNear(p, p.location, 9)) {
        const sym = e.typeId === "spidey:venom" || e.typeId === "spidey:symbiote" || e.typeId.includes("symbiote");
        hurt3(p, e, (sym ? 3 : 1) * (8 + bonus * 0.6), "\xA7f");
        particle(e.dimension, "spidey:cure_swirl", e.location);
        const to = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
        safe(() => e.applyKnockback({ x: to.x * 1.6, z: to.z * 1.6 }, 0.45));
      }
      break;
    }
    case "integrated": {
      overdriveUntil.set(p.id, now3() + 240);
      effect(p, "speed", 240, 2, false);
      effect(p, "strength", 240, 2, false);
      effect(p, "haste", 240, 1, false);
      sound(p.dimension, "spidey.electric_hum", p.location, 1, 1.3);
      sound(p.dimension, "spidey.levelup", p.location, 0.8, 0.8);
      particle(p.dimension, "spidey:gold", c);
      for (let k2 = 0; k2 < 4; k2++) {
        system23.runTimeout(() => {
          if (!valid(p)) return;
          particle(p.dimension, "spidey:electric_ring", p.location);
          sound(p.dimension, "spidey.zap", p.location, 0.7, 1.4);
          for (const e of hostilesNear(p, p.location, 7)) {
            hurt3(p, e, 4 + bonus * 0.4, "\xA76");
            particle(e.dimension, "spidey:electric", center2(e));
            effect(e, "slowness", 40, 3, false);
          }
        }, k2 * 15);
      }
      break;
    }
    case "doombreaker": {
      act(p, "surge");
      effect(p, "resistance", 160, 2, false);
      sound(p.dimension, "spidey.electric_hum", p.location, 1.2, 0.7);
      for (let w = 0; w < 3; w++) {
        system23.runTimeout(() => {
          if (!valid(p)) return;
          particle(p.dimension, "spidey:force_ring", p.location);
          sound(p.dimension, "spidey.zap", p.location, 1, 0.7 + w * 0.15);
          for (const e of hostilesNear(p, p.location, 14).slice(0, 8)) {
            flashPlayerLine(p, 6, LINE_ZAP, () => valid(e) ? center2(e) : void 0, 2, FROM_CHEST);
            particle(e.dimension, "spidey:force_burst", center2(e));
            hurt3(p, e, 6 + bonus * 0.6, "\xA7a");
            const to = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
            safe(() => e.applyKnockback({ x: to.x * 0.6, z: to.z * 0.6 }, 0.2));
          }
        }, 4 + w * 12);
      }
      break;
    }
    case "cosmic": {
      act(p, "blossom");
      sound(p.dimension, "spidey.rift", p.location, 1, 0.6);
      sound(p.dimension, "spidey.echo", p.location, 1, 0.6);
      particle(p.dimension, "spidey:cosmic_gather", c);
      const held = hostilesNear(p, p.location, 13).slice(0, 14);
      for (const e of held) effect(e, "levitation", 26, 2, false);
      system23.runTimeout(() => {
        if (!valid(p)) return;
        particle(p.dimension, "spidey:cosmic_nova", V.add(p.location, { x: 0, y: 1.4, z: 0 }));
        sound(p.dimension, "spidey.nova", p.location, 1.6, 1);
        cmd(p, "camerashake add @s 0.6 0.5 positional");
        const hp = safe(() => p.getComponent("minecraft:health"));
        if (hp) safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 6)));
        for (const e of held) {
          if (!valid(e) || V.dist(e.location, p.location) > 20) continue;
          safe(() => e.removeEffect("levitation"));
          particle(e.dimension, "spidey:cosmic_spark", center2(e));
          hurt3(p, e, 14 + bonus, "\xA7b");
          const to = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
          safe(() => e.applyKnockback({ x: to.x * 1.8, z: to.z * 1.8 }, 0.4));
        }
      }, 26);
      break;
    }
    case "multiverse":
      for (let w = 0; w < 3; w++) {
        system23.runTimeout(() => {
          if (!valid(p)) return;
          sound(p.dimension, "spidey.rift", p.location, 0.7, 1.4 + w * 0.2);
          for (const e of hostilesNear(p, p.location, 14)) {
            particle(e.dimension, "spidey:glitch", center2(e));
            particle(e.dimension, "spidey:gold", center2(e));
            hurt3(p, e, 6 + bonus * 0.6, "\xA76");
          }
        }, w * 10);
      }
      break;
  }
  addXp(p, 5);
}
function tickKit(p) {
  const k = kits.get(p.id);
  const d = data(p);
  if (!k) {
    if (d.powers) kit(p);
    return;
  }
  tickAmmo(p, k, d);
  if (system23.currentTick % 5 === 0) tickTraps(p, k);
  tickDrones(p, k, d);
  tickShield(p, k);
  tickRage(p, k);
  if (hasMod(d, "recovery") && system23.currentTick % 60 === 0 && state(p).focus > 0) effect(p, "regeneration", 50, 0, false);
}
function resetCooldowns(p) {
  const k = kit(p);
  k.ready = {};
  k.ammo = ammoMax(data(p));
}
function onKitDeath(id) {
  rageUntil.delete(id);
  const k = kits.get(id);
  if (!k) return;
  killRage(k);
  clearDrones(k);
  dropShield(k, false);
}
function dropKit(id) {
  lashChain.delete(id);
  const k = kits.get(id);
  if (!k) return;
  clearDrones(k);
  dropShield(k, false);
  killRage(k);
  kits.delete(id);
}
function focusHeal(p) {
  const s = state(p);
  if (!data(p).powers) return;
  if (s.focus < 50) {
    actionbar(p, "\xA77Focus Heal needs \xA76half a Focus bar\xA77. Land some hits first.");
    return;
  }
  const hp = safe(() => p.getComponent("minecraft:health"));
  if (!hp) return;
  s.focus -= 50;
  safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 8)));
  act(p, "breathe");
  particle(p.dimension, "spidey:focus", p.location);
  sound(p.dimension, "spidey.levelup", p.location, 0.6, 1.6);
  actionbar(p, "\xA7a\xA7lFOCUS HEAL \xA7r\xA77+8 health");
}

// src/hud.ts
var G = {
  green: "\uE600",
  red: "\uE601",
  gold: "\uE602",
  cyan: "\uE603",
  purple: "\uE604",
  white: "\uE605",
  empty: "\uE606",
  blue: "\uE607",
  swing: "\uE610",
  webs: "\uE611",
  strike: "\uE612",
  gadgets: "\uE613",
  sense: "\uE614",
  symbiote: "\uE615",
  power: "\uE616",
  organic: "\uE617",
  wheel: "\uE618",
  heart: "\uE620",
  shield: "\uE621",
  bolt: "\uE622",
  star: "\uE623",
  alert: "\uE624",
  dot: "\uE625",
  cross: "\uE626",
  arrow: "\uE627",
  fist: "\uE628",
  crime: "\uE629"
};
function segBar(frac2, on3, n = 10) {
  const k = Math.round(clamp(frac2, 0, 1) * n);
  return "\xA7f" + on3.repeat(k) + G.empty.repeat(n - k);
}
var preview = /* @__PURE__ */ new Map();
var lastSlot = /* @__PURE__ */ new Map();
var POPUP_TICKS = 44;
function swingLine(p) {
  const s = state(p);
  const len = webLength(p);
  const sb = data(p).settings.sidebar !== false;
  const mi = moveInfo(p);
  const fast = sb ? "" : `\xA77\xB7 \xA7b${mi.speed} m/s${mi.chain >= 2 ? ` \xA77\xB7 \xA76x${mi.chain}` : ""}`;
  if (s.swing && len !== void 0) return `\xA7f${G.dot} \xA7aWeb Connected \xA77\xB7 \xA7f${len}m ${fast}
\xA78jump at the top: \xA7bPerfect Release`;
  if (s.zip && len !== void 0) return `\xA7f${G.dot} \xA7aWeb Zip \xA77\xB7 \xA7f${len}m ${fast}`;
  let c = preview.get(p.id);
  if (!c || system24.currentTick - c.at >= 8) {
    c = { at: system24.currentTick, v: safe(() => swingPreview(p)) };
    preview.set(p.id, c);
  }
  const v = c.v;
  if (v && !v.sky) return `\xA7f${G.arrow} \xA7bSwing Point \xA7f${v.dist} blocks`;
  if (v && v.sky) return `\xA7f${G.arrow} \xA77Sky web \xA78(no building in reach)`;
  return `\xA7f${G.cross} \xA7cNo Swing Point: \xA77max. ${swingRange(p)} blocks`;
}
function focusLine(p) {
  const f = Math.round(state(p).focus);
  const combo = comboCount(p);
  return `\xA7cFOCUS \xA7f${f}/100 ${segBar(f / 100, G.red)}${combo >= 2 ? `  \xA76\xA7l${combo}x` : ""}`;
}
function cdText(left) {
  return left <= 0 ? "\xA7aReady" : `\xA7f${left}s`;
}
function panel(p, key) {
  const d = data(p);
  switch (key) {
    case "swing": {
      const s = state(p);
      return s.focus > 0 ? `${swingLine(p)}
${focusLine(p)}` : swingLine(p);
    }
    case "webs": {
      const a = ammo(p);
      const name = d.hormone >= 2 ? "Organic Web" : "Web Cartridge";
      return `\xA7f${d.hormone >= 2 ? G.organic : G.webs} \xA7a${name} \xA7f${a.cur}/${a.max}
${segBar(a.cur / a.max, G.green)}`;
    }
    case "strike":
      return `\xA7f${G.strike} ${focusLine(p)}`;
    case "gadgets": {
      const g = selectedGadget(d);
      const c = cooldown(p, "g:" + g.id);
      const sh = shieldState(p);
      const extra = sh ? `  \xA7f${G.shield} \xA7b${sh.hits}/${sh.max}` : "";
      return `\xA7f${G.gadgets} \xA7e${g.name} \xA77Lv.${gadgetLevel(d)} \xA7r${cdText(c.left)}${extra}
${segBar(c.frac, G.cyan)}`;
    }
    case "sense": {
      const s = state(p);
      const left = Math.max(0, Math.ceil((s.pulseReady - system24.currentTick) / 20));
      return `\xA7f${G.sense} \xA76Spider-Sense \xA7r${cdText(left)}  \xA77sneak: \xA7fFocus Heal
${focusLine(p)}`;
    }
    case "symbiote": {
      const pw = selectedSym(d);
      const c = cooldown(p, "s:" + pw.id);
      const rage = raging(p) ? "  \xA74\xA7lRAGE" : "";
      return `\xA7f${G.symbiote} \xA75${pw.name} \xA7r${cdText(c.left)}${rage}
${segBar(c.frac, G.purple)}`;
    }
    case "toggle_hide":
      return "\xA7c\u2716 \xA7fTap: \xA7cput abilities away\xA77 (your items come back)\n\xA77Sneak + tap: \xA7fSpider Wheel";
    case "toggle_show":
      return "\xA7e\u2726 \xA7fTap: \xA7ebring abilities back\n\xA77Sneak + tap: \xA7fSpider Wheel";
    case "power": {
      const k = suitPowerKey(p);
      const full = worn(p).full;
      if (!k || !full) return `\xA7f${G.power} \xA76Suit Power \xA77\xB7 wear a complete suit`;
      const c = cooldown(p, k);
      return `\xA7f${G.power} \xA76${SUIT_POWERS[full].name} \xA7r${cdText(c.left)}
${segBar(c.frac, G.gold)}`;
    }
  }
  return void 0;
}
function tickHud(p) {
  const d = data(p);
  if (!d.settings.hud || inCinematic(p)) return;
  if (noteAge(p) < 40) return;
  const slot = p.selectedSlotIndex;
  const ls = lastSlot.get(p.id);
  if (!ls || ls.slot !== slot) {
    lastSlot.set(p.id, { slot, at: system24.currentTick });
    if (ls) hudBar(p, "");
    return;
  }
  if (system24.currentTick - ls.at < POPUP_TICKS) return;
  const held = safe(() => p.getComponent("minecraft:inventory")?.container?.getItem(p.selectedSlotIndex)?.typeId);
  const key = !held ? void 0 : WEB_TOOLS.includes(held) ? "swing" : held === TOGGLE_HIDE ? "toggle_hide" : held === TOGGLE_SHOW ? "toggle_show" : abilityOf(held)?.key;
  let text = d.powers ? panel(p, key) : void 0;
  const crime = d.settings.sidebar === false ? activeCrime(p) : void 0;
  if (crime) {
    const line2 = `\xA7f${G.crime} \xA7cCRIME \xA7f${crime.kind} ${crime.threatName} \xA7f${crime.dist}m ${crime.rel} \xA77(${crime.left}/${crime.total})`;
    text = text ? `${line2}
${text}` : line2;
  }
  if (!text && d.powers && state(p).focus > 0 && comboCount(p) >= 2) text = focusLine(p);
  if (text) hudBar(p, text);
}
function dropHud(id) {
  preview.delete(id);
  lastSlot.delete(id);
}

// src/sidebar.ts
import { DisplaySlotId, ObjectiveSortOrder, system as system25, world as world11 } from "@minecraft/server";
var OBJ = "spidey_os";
var TITLE = "\xA7c\xA7l\u2726 \xA7fSPIDER\xA7c-\xA7fOS \xA7c\u2726";
var WIDTH = 24;
var shown = [];
var claimed = false;
function objective() {
  return safe(() => world11.scoreboard.getObjective(OBJ) ?? world11.scoreboard.addObjective(OBJ, TITLE));
}
function fit(t, max = WIDTH) {
  let out = "";
  let n = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === "\xA7" && i + 1 < t.length) {
      out += c + t[i + 1];
      i++;
      continue;
    }
    if (n >= max) return out + ".";
    out += c;
    n++;
  }
  return out;
}
function wrap2(t, max = WIDTH - 2) {
  const words = t.split(" ");
  const lines = [""];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    if (!cur.length) lines[lines.length - 1] = w;
    else if (cur.length + 1 + w.length <= max) lines[lines.length - 1] = cur + " " + w;
    else if (lines.length < 2) lines.push(w);
    else {
      lines[1] = fit(lines[1] + " " + w, max);
      break;
    }
  }
  return lines.map((l) => fit(l, max));
}
function arrow(dir) {
  return dir.startsWith("\u25B2") ? "\xA7a\u25B2" : dir.startsWith("\u25BC") ? "\xA76\u25BC" : dir.startsWith("\u25B6") ? "\xA7e\u25B6" : "\xA7e\u25C0";
}
function bossNear(p) {
  const list = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 64, families: ["spidey_boss"] }), []) ?? [];
  const venom = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 64, type: "spidey:venom" }), []) ?? [];
  let best;
  let bd = 1e9;
  for (const e of [...list, ...venom]) {
    if (e.typeId === "spidey:incursion_core" && safe(() => e.getProperty("spidey:shield")) !== false) continue;
    const dd = V.dist(e.location, p.location);
    if (dd < bd) {
      bd = dd;
      best = e;
    }
  }
  return best;
}
function hpPct(e) {
  const h = safe(() => e.getComponent("minecraft:health"));
  if (!h || h.effectiveMax <= 0) return 0;
  return Math.max(0, Math.round(h.currentValue / h.effectiveMax * 100));
}
function enemyLines(p, max) {
  const s = state(p);
  const now4 = system25.currentTick;
  if (s.threatUntil > now4 && s.threats.length) {
    return {
      count: s.threats.length,
      lines: s.threats.slice(0, max).map((t) => fit(` \xA7c\xBB \xA7f${t.name} \xA77${t.dist}m ${arrow(t.dir)}`))
    };
  }
  const foes = (safe(() => hostilesNear(p, p.location, 28), []) ?? []).filter((e) => e.typeId !== "spidey:incursion_core").map((e) => ({ e, d: V.dist(e.location, p.location) })).sort((a, b) => a.d - b.d);
  return {
    count: foes.length,
    lines: foes.slice(0, max).map(({ e, d }) => fit(` \xA7c\xBB \xA7f${foeName(e)} \xA77${Math.round(d)}m ${arrow(direction(p, e.location))}`))
  };
}
function swingLine2(p) {
  const s = state(p);
  const mi = moveInfo(p);
  const len = webLength(p);
  const chain = mi.chain >= 2 ? ` \xA76x${mi.chain}` : "";
  if (s.swing && len !== void 0) return `\xA7b\xA7lSWING \xA7r\xA7f${mi.speed} \xA77m/s \xA7a${len}m${chain}`;
  if (s.zip) return `\xA7b\xA7lZIP \xA7r\xA7f${mi.speed} \xA77m/s${chain}`;
  if (s.glide) return `\xA7b\xA7lGLIDE \xA7r\xA7f${mi.speed} \xA77m/s${chain}`;
  return `\xA7b\xA7lSPEED \xA7r\xA7f${mi.speed} \xA77m/s${chain}`;
}
function soloLines(p) {
  const d = data(p);
  const out = [];
  const h = d.hero;
  const pct2 = Math.floor(h.xp / xpToNext(h.level) * 100);
  out.push(`\xA76\xA7lHERO \xA7r\xA7eLv.${h.level} \xA77XP \xA7f${pct2}%${h.points ? ` \xA7a+${h.points}` : ""}`);
  if (d.powers) {
    out.push(swingLine2(p));
    const a = ammo(p);
    out.push(`\xA7a\xA7lWEBS \xA7r\xA7f${a.cur}\xA77/${a.max}`);
  }
  const boss = bossNear(p);
  if (boss) {
    out.push("");
    out.push(fit(`\xA75\xA7lBOSS \xA7r\xA7f${foeName(boss)} \xA7c${hpPct(boss)}%`));
  }
  const en = enemyLines(p, boss ? 2 : 3);
  out.push("");
  out.push(en.count ? `\xA7c\xA7lENEMIES \xA7r\xA7f${en.count}` : "\xA7c\xA7lENEMIES \xA7r\xA77none near");
  out.push(...en.lines);
  const crime = activeCrime(p);
  if (crime) {
    out.push("");
    out.push(fit(`\xA74\xA7lCRIME \xA7r\xA7f${crime.kind}`));
    out.push(fit(` \xA7e${crime.dist}m ${crime.dir} \xA77${crime.left}/${crime.total} left`));
  }
  const o = currentObjective(d);
  if (o) {
    out.push("");
    out.push("\xA7e\xA7lMISSION");
    for (const l of wrap2(o.text)) out.push(` \xA7f${l}`);
    if (o.goal > 1) out.push(` \xA77Progress \xA7f${Math.min(d.prog, o.goal)}\xA77/${o.goal}`);
    out.push(...heartLines(p));
    const nav = navTarget(p, o.kind) ?? doomTarget(p, o.kind) ?? battleTarget(p, o.kind);
    if (nav) {
      const dist = Math.round(V.dist(p.location, nav.at));
      out.push(fit(` \xA7b\u27A4 ${nav.name} \xA7f${dist}m ${arrow(direction(p, nav.at))}`));
    }
  }
  if (worn(p).full === "black" && d.corruption < 100) out.push(`\xA7d\xA7lBOND \xA7r\xA7f${Math.floor(d.corruption)}%`);
  return out;
}
function multiLines(list) {
  const out = [];
  for (const p of list.slice(0, 4)) {
    const d = data(p);
    const en = enemyLines(p, 1);
    out.push(fit(`\xA7b\xA7l${p.name} \xA7r\xA7eLv.${d.hero.level}`));
    out.push(fit(` \xA7f${moveInfo(p).speed} \xA77m/s \xA7c${en.count} foe${en.count === 1 ? "" : "s"}`));
    if (en.lines[0]) out.push(en.lines[0]);
    const crime = activeCrime(p);
    if (crime) out.push(fit(` \xA74CRIME \xA7e${crime.dist}m ${crime.dir}`));
  }
  return out;
}
function unique(lines) {
  const hex = "0123456789abcdef";
  return lines.map((l, i) => `${l}\xA7r${"\xA7" + hex[i % 16]}${i >= 16 ? "\xA7" + hex[(i >> 4) % 16] : ""}`);
}
function wanted(list) {
  return list.some((p) => data(p).settings.sidebar !== false);
}
function clearSidebar() {
  const obj = safe(() => world11.scoreboard.getObjective(OBJ));
  if (!obj) return;
  for (const n of shown) safe(() => obj.removeParticipant(n));
  shown = [];
  const cur = safe(() => world11.scoreboard.getObjectiveAtDisplaySlot(DisplaySlotId.Sidebar));
  if (cur?.objective?.id === OBJ) safe(() => world11.scoreboard.clearObjectiveAtDisplaySlot(DisplaySlotId.Sidebar));
  claimed = false;
}
function claimSidebar(force = false) {
  const obj = objective();
  if (!obj) return;
  const cur = safe(() => world11.scoreboard.getObjectiveAtDisplaySlot(DisplaySlotId.Sidebar));
  if (!force && cur && cur.objective && cur.objective.id !== OBJ) return;
  if (cur?.objective?.id === OBJ && claimed) return;
  safe(() => world11.scoreboard.setObjectiveAtDisplaySlot(DisplaySlotId.Sidebar, { objective: obj, sortOrder: ObjectiveSortOrder.Descending }));
  claimed = true;
}
var forced = false;
var swept = false;
function tickSidebar() {
  const list = players().filter(valid);
  if (!list.length) return;
  if (!swept) {
    swept = true;
    const obj2 = objective();
    for (const part of safe(() => obj2?.getParticipants(), []) ?? []) safe(() => obj2?.removeParticipant(part));
  }
  if (!wanted(list)) {
    if (shown.length || claimed) clearSidebar();
    return;
  }
  if (list.length === 1 && inCinematic(list[0])) {
    if (shown.length) clearSidebar();
    return;
  }
  claimSidebar(!forced);
  forced = true;
  const obj = objective();
  if (!obj) return;
  const rows = unique(list.length === 1 ? soloLines(list[0]) : multiLines(list));
  const keep = new Set(rows);
  for (const n of shown) if (!keep.has(n)) safe(() => obj.removeParticipant(n));
  rows.forEach((r, i) => safe(() => obj.setScore(r, rows.length - i)));
  shown = rows;
}
function resetSidebarClaim() {
  forced = false;
  claimed = false;
}

// src/ui.ts
import { system as system26 } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";
function at2(p, key) {
  const d = data(p);
  const n = slotOf(p, d, key);
  if (n !== void 0) return `slot ${n + 1}`;
  if (d.powers && !d.abilitiesOpen) return "put away: tap slot 9 to bring it back";
  return "not in your hotbar";
}
var TAG = "\xA7s\xA7p\xA7d\xA7r";
var WHEEL = "\xA7w\xA7h\xA7e\xA7l";
var ICON = "textures/spidey/ui/icons/";
var MENU = "textures/spidey/ui/menu/";
var Menu = class {
  constructor(title2, wheel = false) {
    this.form = new ActionFormData();
    this.actions = [];
    this.form.title(TAG + (wheel ? WHEEL : "") + title2);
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
          system26.runTimeout(() => this.show(p, tries + 1), 10);
        }
        return;
      }
      const fn = this.actions[r.selection ?? -1];
      if (fn) system26.run(() => safe(fn));
    }).catch(() => void 0);
  }
};
var riftCooldown = /* @__PURE__ */ new Map();
function brief(text, max = 62) {
  if (text.length <= max) return text;
  const cut2 = text.slice(0, max - 1);
  return cut2.slice(0, Math.max(cut2.lastIndexOf(" "), max - 12)).replace(/[ ,:;.]+$/, "") + "...";
}
function homeLines(p) {
  const d = data(p);
  const w = worn(p);
  const suit = w.full ? SUIT_BY_ID[w.full] : void 0;
  const o = currentObjective(d);
  const saga = SAGAS.find((x) => x.id === d.saga);
  const lines = [badge(p)];
  lines.push(`\xA77${STAGE_NAMES[d.hormone]}${suit ? ` \xB7 ${suit.color}${suit.name}` : ""}`);
  if (d.hormone >= 2) lines.push(`\xA7dDNA ${segBar(d.instability / 100, G.purple, 10)}`);
  if (w.full === "black" && d.corruption < 100) lines.push(`\xA75BOND ${segBar(d.corruption / 100, G.purple, 10)} \xA77${Math.floor(d.corruption)}%`);
  if (saga && o) lines.push(`\xA76Saga ${saga.id}: \xA7f${o.text} \xA77(${Math.floor(d.prog)}/${o.goal})`);
  const c = activeCrime(p);
  if (c) lines.push(`\xA7c\uE629 CRIME: \xA7f${c.kind} ${c.threatName} \xA7f${c.dist}m ${c.rel}`);
  return lines;
}
function badge(p) {
  const d = data(p);
  if (!d.powers) return "\xA78No powers yet - use Quick Start or play Saga 1";
  const pts = d.hero.points;
  const sp = skillPoints(d);
  return `\xA7b\xA7lLV ${d.hero.level}\xA7r  \xA7e\uE623 ${pts} stat point${pts === 1 ? "" : "s"}  \xA7a\uE622 ${sp} skill point${sp === 1 ? "" : "s"}`;
}
function riftOpen(p) {
  const d = data(p);
  return inCity(p) || inBattle(p) || d.done.includes(4) || d.settings.unlockAll || d.saga === 4 && d.obj >= 1;
}
function openWheel(p) {
  psound(p, "spidey.ui_open", 0.6, 1);
  const d = data(p);
  const pts = d.hero.points;
  const sp = skillPoints(d);
  const m = new Menu("SPIDER WHEEL", true).body(homeLines(p).join("\n"));
  if (d.powers) m.button(`Stats${pts ? ` \xA7e(${pts})` : ""}`, ICON + "upgrade", () => openUpgrades(p));
  else m.button("\xA7eQuick Start", ICON + "play", () => quickStart(p));
  m.button(`Skills${d.powers && sp ? ` \xA7a(${sp})` : ""}`, MENU + "b_fighter", () => openSkills(p));
  m.button("Suits", "textures/spidey/items/bnd_mask", () => openSuits(p));
  m.button("Gadgets", MENU + "g_bomb", () => openGadgets(p));
  m.button("Sagas", ICON + "sagas", () => openSagas(p));
  m.button(activeCrime(p) ? "\xA7cRadar \xA7l!" : "Radar", MENU + "m_reflex", () => openCrimes(p));
  m.button(
    riftOpen(p) ? "Rift Travel" : "Records",
    ICON + (riftOpen(p) ? "rift" : "stats"),
    () => riftOpen(p) ? openRift(p) : openStats(p)
  );
  m.button("More", ICON + "guide", () => openHome(p));
  m.show(p);
}
function openHome(p) {
  psound(p, "spidey.ui_open", 0.6, 1);
  const d = data(p);
  const o = currentObjective(d);
  const saga = SAGAS.find((x) => x.id === d.saga);
  const lines = [`\xA7fHey, \xA7e${p.name}\xA7f.`, ...homeLines(p)];
  if (saga && o) lines.push(`\xA78${o.hint}`);
  else lines.push("\xA77No active saga. Open \xA7fSagas\xA77 to start a story.");
  const m = new Menu("SPIDER-OS").body(lines.join("\n"));
  if (!d.powers) m.button("\xA7eQuick Start\n\xA77Skip the origin, get powers now", ICON + "play", () => quickStart(p));
  if (d.powers) {
    const pts = d.hero.points;
    m.button(
      `Stats${pts ? ` \xA76(${pts} point${pts === 1 ? "" : "s"})` : ""}
\xA77Strength, Durability, Health, Speed...`,
      ICON + "upgrade",
      () => openUpgrades(p)
    );
    m.button(
      `Skills${skillPoints(d) ? ` \xA7a(${skillPoints(d)})` : ""}
\xA77Fighter, Tech and Traversal trees`,
      MENU + "b_fighter",
      () => openSkills(p)
    );
  }
  m.button("Suits\n\xA77Suits, suit mods, suit powers", "textures/spidey/items/bnd_mask", () => openSuits(p));
  m.button("Gadgets\n\xA77Pick the gadget Web Gadgets fires", MENU + "g_bomb", () => openGadgets(p));
  m.button("Symbiote\n\xA77Tendril powers and Venom Rage", "textures/spidey/items/ab_symbiote", () => openSymbiote(p));
  m.button("Abilities\n\xA77Your hotbar abilities", "textures/spidey/items/ab_swing", () => openAbilities(p));
  m.button("Sagas\n\xA77Stories & objectives", ICON + "sagas", () => openSagas(p));
  m.button(`${activeCrime(p) ? "\xA7c" : ""}Crime Radar
\xA77Crimes and henchmen near you`, MENU + "m_reflex", () => openCrimes(p));
  m.button("Moves & Controls\n\xA77Swinging, combat, gadgets", ICON + "powers", () => openPowers(p));
  if (riftOpen(p)) m.button("Multiverse Rift\n\xA77Travel between Earths", ICON + "rift", () => openRift(p));
  m.button("Records\n\xA77Your hero stats so far", ICON + "stats", () => openStats(p));
  m.button("Settings", ICON + "settings", () => openSettings(p));
  m.button("Spider Wheel", ICON + "back", () => openWheel(p));
  m.show(p);
}
function openSkills(p) {
  const d = data(p);
  if (!d.powers) return noPowers(p, "SKILLS");
  const lines = [
    badge(p),
    "",
    "\xA77Skill points come from levels (1 each) and finished sagas (2 each). Each tree goes from the top down:",
    "\xA77learn a skill to open the next one."
  ];
  const m = new Menu("SKILLS").body(lines.join("\n"));
  for (const b of BRANCHES) {
    const list = SKILLS.filter((k) => k.branch === b.id);
    const got = list.filter((k) => hasSkill(d, k.id)).length;
    m.button(
      `${b.color}\xA7l${b.name.toUpperCase()}\xA7r  \xA7f${got}\xA77/${list.length}
\xA77${b.blurb}`,
      MENU + "b_" + b.id,
      () => openBranch(p, b.id)
    );
  }
  m.button("Back", ICON + "back", () => openWheel(p));
  m.show(p);
}
function openBranch(p, branch) {
  const d = data(p);
  const b = BRANCHES.find((x) => x.id === branch);
  const list = SKILLS.filter((k) => k.branch === branch).sort((a, c) => a.tier - c.tier);
  const lines = [badge(p), "", `${b.color}\xA7l${b.name.toUpperCase()} TREE\xA7r`, `\xA77${b.blurb}`, ""];
  for (const k of list) {
    const mark = hasSkill(d, k.id) ? "\xA7a\u2714" : canLearn(d, k).ok ? "\xA7e\u25B6" : "\xA78\u25CB";
    lines.push(`${mark} \xA7f${k.name}\xA77 - ${k.desc}`);
  }
  const m = new Menu(b.name.toUpperCase() + " SKILLS").body(lines.join("\n"));
  for (const k of list) {
    const c = canLearn(d, k);
    const state2 = hasSkill(d, k.id) ? "\xA7aLEARNED" : c.ok ? "\xA7eLEARN \xB7 1 point" : c.why === "No skill points" ? "\xA78NO POINTS" : "\xA78LOCKED";
    m.button(`\xA7l${k.name}\xA7r  ${state2}
\xA77${brief(k.desc)}`, hasSkill(d, k.id) || c.ok ? MENU + "b_" + branch : ICON + "lock", () => {
      const now4 = canLearn(data(p), k);
      if (now4.ok) {
        data(p).skills.push(k.id);
        save(p);
        psound(p, "spidey.levelup", 0.7, 1.2);
        tell(p, `\xA7aSkill learned: \xA7f${k.name}\xA77 - ${k.desc}`);
      } else if (!hasSkill(d, k.id)) {
        psound(p, "note.bass", 0.6, 0.8);
      }
      openBranch(p, branch);
    });
  }
  m.button("Back", ICON + "back", () => openSkills(p));
  m.show(p);
}
function suitHow(id) {
  const fab = FAB_COST[id] ? ` Or ${FAB_COST[id]} Suit Tokens.` : "";
  switch (id) {
    case "homemade":
      return "Craft it, or use Quick Start." + fab;
    case "classic":
      return "Saga 1 reward, or craft it." + fab;
    case "black":
      return "Saga 2: bond with the symbiote. It only comes from the meteor.";
    case "bnd":
      return "Saga 3 reward, or craft it." + fab;
    case "amazing":
      return "Saga 5 reward, or craft it with an Overcharged Core." + fab;
    case "antivenom":
      return "Craft it with an Echo Cure and a Symbiote Sample." + fab;
    case "integrated":
      return "Saga 5 reward, or craft it with Goblin Tech." + fab;
    case "doombreaker":
      return "Saga 6 reward, or craft it with Latverian Alloy from Doombots." + fab;
    case "cosmic":
      return "Saga 7 reward, or craft it with Cosmic Shards from Battleworld." + fab;
    default:
      return "Saga 4 reward, or craft it." + fab;
  }
}
var FAB_COST = {
  homemade: 2,
  classic: 4,
  bnd: 6,
  amazing: 6,
  antivenom: 8,
  multiverse: 10,
  integrated: 10,
  doombreaker: 14,
  cosmic: 18
};
var TOKEN = "spidey:suit_token";
function fabricate(p, id) {
  const cost = FAB_COST[id];
  if (!cost) return;
  const have = haveItem(p, TOKEN);
  if (have < cost) {
    tell(p, `\xA77You need \xA7e${cost} Suit Tokens\xA77 (you have ${have}). Stop crimes, open backpacks and finish sagas to earn them.`);
    return;
  }
  spendItem(p, TOKEN, cost);
  giveSuit(p, id);
  psound(p, "spidey.levelup", 1, 1.1);
  psound(p, "spidey.servo", 0.8, 1.2);
  tell(p, `\xA7aFabricated: ${SUIT_BY_ID[id].color}\xA7l${SUIT_BY_ID[id].name}\xA7r\xA7a. Tap Equip to put it on.`);
}
function openSuits(p) {
  const d = data(p);
  const w = worn(p);
  const owned2 = ownedSuits(p);
  const parts = suitPieces(p);
  const cur = w.full ? SUIT_BY_ID[w.full] : void 0;
  const lines = [badge(p), ""];
  if (cur) {
    const sp = SUIT_POWERS[cur.id];
    lines.push(
      `\xA77EQUIPPED: ${cur.color}\xA7l${cur.name}\xA7r`,
      `\xA7f${cur.blurb}`,
      `\xA77Perks: \xA7a${cur.perks.join("\xA77, \xA7a")}`,
      `\xA76Suit Power: \xA7f${sp.name}\xA77 - ${sp.desc}`
    );
  } else {
    lines.push("\xA77No full suit on. Wear all four pieces of one suit for its perks and its \xA76Suit Power\xA77.");
  }
  const mods = d.mods.map((id) => MODS.find((x) => x.id === id)?.name).filter(Boolean);
  lines.push("", `\xA7bSuit mods (${mods.length}/${MOD_SLOTS}): \xA7f${mods.length ? mods.join(", ") : "none"}`);
  const m = new Menu("SUITS").body(lines.join("\n"));
  m.button(`\xA7bSuit Mods\xA7r  \xA7f${mods.length}\xA77/${MOD_SLOTS}
\xA77Two passive perks for any suit`, MENU + "m_heavy", () => openMods(p));
  const kept = lockerCount(p);
  if (kept) m.button(`\xA76Locker\xA7r  \xA7f${kept}\xA77 ${kept === 1 ? "item" : "items"}
\xA77Rewards kept safe: take out all that fits`, "textures/spidey/items/suit_token", () => {
    const n = emptyLocker(p);
    const left = lockerCount(p);
    psound(p, "armor.equip_leather", 1, 1.1);
    tell(p, n ? `\xA7aTook ${n} out of the locker.${left ? ` \xA77${left} more will fit once you make room.` : ""}` : "\xA77Your inventory is full. Make room first; nothing in the locker gets lost.");
  });
  m.button("\xA76Suit Powers\n\xA77The special move of each suit", "textures/spidey/items/ab_power", () => openSuitPowers(p));
  for (const s of SUITS) {
    const have = owned2.includes(s.id);
    const on3 = w.full === s.id;
    const state2 = on3 ? "\xA7aEQUIPPED" : have ? "\xA7fREADY" : parts[s.id] ? `\xA7e${parts[s.id]}/4 PIECES` : "\xA78LOCKED";
    m.button(
      `${have ? s.color : "\xA78"}\xA7l${s.name}\xA7r  ${state2}
\xA77${have ? s.perks.slice(0, 2).join(", ") : suitHow(s.id)}`,
      have ? `textures/spidey/items/${s.id}_mask` : ICON + "lock",
      () => openSuit(p, s.id)
    );
  }
  m.button("Back", ICON + "back", () => openWheel(p));
  m.show(p);
}
function openSuit(p, id) {
  const s = SUIT_BY_ID[id];
  const have = ownedSuits(p).includes(id);
  const on3 = worn(p).full === id;
  const sp = SUIT_POWERS[id];
  const m = new Menu(s.name.toUpperCase()).body([
    `${s.color}\xA7l${s.name}\xA7r  ${on3 ? "\xA7aEQUIPPED" : have ? "\xA7fREADY" : "\xA78LOCKED"}`,
    `\xA7f${s.blurb}`,
    "",
    `\xA77Perks: \xA7a${s.perks.join("\xA77, \xA7a")}`,
    `\xA76Suit Power: \xA7f${sp.name}\xA77 (${Math.round(sp.cd / 20)}s) - ${sp.desc}`,
    "",
    have ? "\xA77Tap Equip to suit up." : `\xA78${suitHow(id)}`
  ].join("\n"));
  const cost = FAB_COST[id];
  if (cost) {
    const tokens = haveItem(p, TOKEN);
    m.button(
      `\xA7eFabricate\xA7r  \xA7f${tokens}\xA77/${cost} tokens
\xA77Build a new set from Suit Tokens`,
      "textures/spidey/items/suit_token",
      () => fabricate(p, id)
    );
  }
  if (have && !on3) {
    m.button("\xA7aEquip", ICON + "check", () => {
      const n = equipFromInventory(p, id);
      psound(p, "armor.equip_leather", 1, 1);
      tell(p, n === 4 ? `\xA7fSuited up: ${s.color}${s.name}\xA7f. Suit Power: \xA76${sp.name}\xA7f (Suit Power ability in your hotbar).` : `\xA77Equipped ${n}/4 pieces of the ${s.name}. Make room in your inventory for what you're wearing, then try again.`);
    });
  }
  m.button("Back", ICON + "back", () => openSuits(p));
  m.show(p);
}
function openMods(p) {
  const d = data(p);
  if (!d.powers) return noPowers(p, "SUIT MODS");
  const lines = [badge(p), "", `\xA7bSuit mods work with every suit. Equip up to ${MOD_SLOTS}. New mods unlock as you level up.`];
  const m = new Menu("SUIT MODS").body(lines.join("\n"));
  for (const mod of MODS) {
    const open = modUnlocked(d, mod) || d.settings.unlockAll;
    const on3 = hasMod(d, mod.id);
    const state2 = on3 ? "\xA7aEQUIPPED" : open ? "\xA7fREADY" : `\xA78LOCKED \xB7 LV ${mod.level}`;
    m.button(`\xA7l${mod.name}\xA7r  ${state2}
\xA77${brief(mod.desc)}`, open ? mod.icon : ICON + "lock", () => {
      const dd = data(p);
      if (on3) {
        dd.mods = dd.mods.filter((x) => x !== mod.id);
        psound(p, "random.click", 0.6, 0.9);
      } else if (open) {
        if (dd.mods.length >= MOD_SLOTS) {
          const out = dd.mods.shift();
          tell(p, `\xA77Swapped out \xA7f${MODS.find((x) => x.id === out)?.name}\xA77.`);
        }
        dd.mods.push(mod.id);
        psound(p, "armor.equip_iron", 0.8, 1.3);
      } else {
        psound(p, "note.bass", 0.6, 0.8);
      }
      save(p);
      openMods(p);
    });
  }
  m.button("Back", ICON + "back", () => openSuits(p));
  m.show(p);
}
function openSuitPowers(p) {
  const owned2 = ownedSuits(p);
  const full = worn(p).full;
  const lines = ["\xA76Every suit has its own Suit Power. Wear the full suit, then use the \xA7fSuit Power\xA76 ability in your hotbar.", ""];
  for (const s of SUITS) {
    const sp = SUIT_POWERS[s.id];
    const cd = cooldown(p, "p:" + s.id);
    const st2 = full === s.id ? cd.left ? `\xA77${cd.left}s` : "\xA7aREADY" : owned2.includes(s.id) ? "\xA77suit owned" : "\xA78locked";
    lines.push(`${s.color}\xA7l${sp.name}\xA7r \xA78(${s.name}) ${st2}`, `\xA77  ${sp.desc}`);
  }
  new Menu("SUIT POWERS").body(lines.join("\n")).button("Back", ICON + "back", () => openSuits(p)).show(p);
}
var GADGET_ICON = (id) => MENU + "g_" + id;
function openGadgets(p) {
  const d = data(p);
  if (!d.powers) return noPowers(p, "GADGETS");
  const sel = selectedGadget(d);
  const lines = [
    badge(p),
    "",
    `\xA7eSelected: \xA7f\xA7l${sel.name}\xA7r`,
    `\xA77${sel.desc}`,
    "",
    `\xA77Use \xA7fWeb Gadgets\xA77 (${at2(p, "gadgets")}) to fire the selected gadget. \xA7fSneak + use\xA77 cycles through them.`,
    "\xA77Web Power stat makes gadgets recharge faster."
  ];
  const m = new Menu("GADGETS").body(lines.join("\n"));
  for (const g of GADGETS) {
    const open = gadgetUnlocked(d, g);
    const cd = cooldown(p, "g:" + g.id);
    const state2 = !open ? `\xA78LOCKED \xB7 LV ${g.level}` : g.id === sel.id ? "\xA7aSELECTED" : cd.left ? `\xA77${cd.left}s` : "\xA7fREADY";
    m.button(`\xA7l${g.name}\xA7r  ${state2}
\xA77${brief(g.desc)}`, open ? GADGET_ICON(g.id) : ICON + "lock", () => {
      if (open) {
        selectGadget(p, g.id);
        psound(p, "random.click", 0.7, 1.4);
        tell(p, `\xA7eGadget: \xA7f${g.name}\xA77 - fire it with Web Gadgets (${at2(p, "gadgets")}).`);
      } else {
        psound(p, "note.bass", 0.6, 0.8);
      }
      openGadgets(p);
    });
  }
  m.button("Back", ICON + "back", () => openWheel(p));
  m.show(p);
}
function openSymbiote(p) {
  const d = data(p);
  const bonded = symbioteReady(p, d);
  const sel = selectedSym(d);
  const lines = [badge(p), ""];
  if (bonded) {
    lines.push(
      `\xA75Symbiote power: \xA7f\xA7l${sel.name}\xA7r`,
      `\xA77${sel.desc}`,
      "",
      `\xA77Use \xA7fSymbiote\xA77 (${at2(p, "symbiote")}). \xA7fSneak + use\xA77 cycles powers.`,
      d.corruption >= 100 ? "\xA75\xA7lFULLY BONDED\xA7r\xA77 - no more darkness. A ringing bell still tears it off." : `\xA75Bond ${segBar(d.corruption / 100, G.purple, 14)} \xA7f${Math.floor(d.corruption)}%\xA77 - darkness comes and goes until it is complete.`
    );
  } else {
    lines.push("\xA78Nothing answers.\xA77 Symbiote powers work only while you wear the \xA7ffull Symbiote Suit\xA77 (mask, chest, legs, boots). Find it in Saga 2 (Back in Black).");
  }
  const m = new Menu("SYMBIOTE").body(lines.join("\n"));
  for (const s of SYM_POWERS) {
    const cd = cooldown(p, "s:" + s.id);
    const state2 = !bonded ? "\xA78LOCKED" : s.id === sel.id ? "\xA7aSELECTED" : cd.left ? `\xA77${cd.left}s` : "\xA7fREADY";
    m.button(`\xA75\xA7l${s.name}\xA7r  ${state2}
\xA77${brief(s.desc)}`, bonded ? MENU + "s_" + s.id : ICON + "lock", () => {
      if (bonded) {
        data(p).symPower = s.id;
        save(p);
        psound(p, "spidey.symbiote", 0.5, 1.4);
      }
      openSymbiote(p);
    });
  }
  m.button("Back", ICON + "back", () => openHome(p));
  m.show(p);
}
function openCrimes(p) {
  const d = data(p);
  const c = activeCrime(p);
  const blips = radarBlips(p, 64);
  const grid = radarGrid(p, blips);
  const lines = [badge(p), ""];
  if (c) {
    lines.push(`\xA7c\uE629 \xA7l${c.kind.toUpperCase()}\xA7r \xA77\xB7 ${c.threatName}\xA77 threat`);
    lines.push(`\xA7f${c.dist}m ${c.rel} \xA77(${c.dir}) \xB7 \xA7f${c.left}/${c.total}\xA77 left \xB7 \xA7f${c.secs}s`);
    lines.push(`\xA78${c.blurb}`);
  } else {
    lines.push("\xA77No crime right now. Scanning the streets...");
  }
  lines.push("", ...grid.lines);
  lines.push(`\xA7a\u25A0\xA77 you  \xA7c\u25A0\xA77 crew  \xA76\u25A0\xA77 others  \xA78(1 square = ${grid.scale}m)`);
  if (blips.length) {
    lines.push("", "\xA7fHENCHMEN");
    for (const b of blips.slice(0, 6)) lines.push(`${b.crime ? "\xA7c\u25CF" : "\xA76\u25CF"} ${b.label} \xA77${b.dist}m ${relDir(p, b.e.location)}`);
    if (blips.length > 6) lines.push(`\xA78+${blips.length - 6} more`);
  }
  lines.push("", `\xA77Crimes stopped: \xA7f${d.stats.crimes}  \xA77Random crimes: ${d.settings.crimes ? "\xA7aON" : "\xA7cOFF"}`);
  lines.push("\xA78Tiers: \xA77Rookie \xA7aVeteran \xA76Elite \xA7dEnhanced");
  const m = new Menu("CRIME RADAR").body(lines.join("\n"));
  m.button("Refresh\n\xA77Update the radar", ICON + "stats", () => openCrimes(p));
  if (!c && d.powers) {
    m.button("Find a crime now\n\xA77Start one nearby", MENU + "m_reflex", () => {
      if (!startCrime(p)) tell(p, "\xA77No crime could start here. Try in an open area in the Overworld.");
    });
  }
  m.button(
    `Random crimes: ${d.settings.crimes ? "\xA7aON" : "\xA7cOFF"}
\xA77Toggle crimes starting by themselves`,
    ICON + (d.settings.crimes ? "check" : "close"),
    () => {
      data(p).settings.crimes = !data(p).settings.crimes;
      save(p);
      openCrimes(p);
    }
  );
  m.button("Back", ICON + "back", () => openHome(p));
  m.show(p);
}
function noPowers(p, title2) {
  new Menu(title2).body("\xA7cNo powers yet.\xA77 Get bitten by the Altered Spider (Saga 1) or use Quick Start.").button("\xA7eQuick Start", ICON + "play", () => quickStart(p)).button("Back", ICON + "back", () => openWheel(p)).show(p);
}
function openAbilities(p) {
  const d = data(p);
  const m = new Menu("ABILITIES").body(d.powers ? "\xA77Your abilities live in your hotbar, locked in place (red corner) and kept when you die. Tap one to read how it works or to take it off the hotbar." : "\xA7cNo powers yet.\xA77 Get bitten by the Altered Spider (Sagas) or use Quick Start, and every ability appears in your hotbar.");
  for (const a of ABILITIES) {
    if (a.key === "wheel") continue;
    const have = a.owned(d, p);
    const on3 = abilityShown(d, a.key);
    const state2 = !have ? "\xA78LOCKED" : on3 ? "\xA7aIN HOTBAR" : "\xA77HIDDEN";
    m.button(`${a.color}\xA7l${a.name}\xA7r  ${state2}
\xA77${a.short}`, `textures/spidey/items/${a.ids[0].slice(7)}`, () => {
      const page = new Menu(a.name.toUpperCase()).body([
        `${a.color}\xA7l${a.name}\xA7r`,
        ...a.lore.slice(1),
        "",
        have ? on3 ? `\xA7aIn your hotbar: ${at2(p, a.key)}.` : "\xA77Hidden from your hotbar." : a.key === "symbiote" ? "\xA78Unlocks when you bond with the symbiote (Saga 2)." : "\xA78Unlocks with your powers."
      ].join("\n"));
      if (have && a.optional) {
        page.button(on3 ? "Take it off my hotbar" : "Put it back in my hotbar", ICON + (on3 ? "close" : "check"), () => {
          setAbilityShown(p, a.key, !on3);
          openAbilities(p);
        });
      }
      page.button("Back", ICON + "back", () => openAbilities(p)).show(p);
    });
  }
  m.button("Back", ICON + "back", () => openWheel(p));
  m.show(p);
}
function quickStart(p) {
  grantPowers(p, "skip");
  giveReward(p, "spidey:web_shooter");
  ensureAbilities(p);
  const d = data(p);
  if (!d.done.includes(1)) d.done.push(1);
  if (d.saga === 1) abandonSaga(p);
  save(p);
  tell(p, "\xA7fOrigin skipped: powers, every ability, Web Shooters and the Homemade Suit are yours. \xA7eSagas 2, 3 and 4\xA7f are open; each later one opens when the one before it is done.");
}
function sagaState(p, s) {
  const d = data(p);
  if (d.saga === s.id) return { label: "\xA7e\u25B6 IN PROGRESS", icon: ICON + "play" };
  if (d.done.includes(s.id)) return { label: "\xA7a\u2714 COMPLETE", icon: ICON + "check" };
  if (!unlocked(d, s)) return { label: "\xA78LOCKED", icon: ICON + "lock" };
  return { label: "\xA77Available", icon: s.icon };
}
function openSagas(p) {
  const m = new Menu("SAGAS").body("\xA77Seven stories, one Spider-Man. They tell one long tale: play them in order the first time.");
  for (const s of SAGAS) {
    const st2 = sagaState(p, s);
    m.button(`\xA7l${s.id}. ${s.title}\xA7r
${st2.label} \xA78\xB7 ${s.tag}`, st2.icon, () => openSaga(p, s));
  }
  m.button("Back", ICON + "back", () => openWheel(p));
  m.show(p);
}
function openSaga(p, s) {
  const d = data(p);
  const active2 = d.saga === s.id;
  const lines = [`\xA7f${s.intro}`, ""];
  s.objectives.forEach((o, i) => {
    let mark = "\xA78\u25CB";
    if (d.done.includes(s.id) && !active2) mark = "\xA7a\u2714";
    if (active2 && i < d.obj) mark = "\xA7a\u2714";
    if (active2 && i === d.obj) mark = "\xA7e\u25B6";
    const prog = active2 && i === d.obj && o.goal > 1 ? ` \xA77(${Math.floor(d.prog)}/${o.goal})` : "";
    lines.push(`${mark} \xA7f${o.text}${prog}`);
  });
  lines.push("", `\xA76Reward: \xA7f${s.reward}`);
  const m = new Menu(s.title.toUpperCase()).body(lines.join("\n"));
  if (!unlocked(d, s)) {
    const need = SAGAS.find((x) => s.requires.includes(x.id) && !d.done.includes(x.id));
    m.button(`\xA78Locked
\xA77Finish "${need?.title ?? "With Great Power"}" first`, ICON + "lock", () => openSaga(p, s));
  } else if (active2) {
    const o = s.objectives[d.obj];
    m.button(`Current objective
\xA77${o?.text ?? ""}`, ICON + "guide", () => tell(p, `\xA76\u25B6 ${o?.text}
\xA77${o?.hint}`));
    m.button("Skip this step\n\xA77Only if it is stuck", ICON + "play", () => {
      skipObjective(p);
      tell(p, `\xA77Skipped: \xA7f${o?.text ?? ""}`);
    });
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
function hotbarLine(p) {
  const d = data(p);
  if (!d.powers) return "\xA78Slot 9: Spider Wheel. Abilities appear once you have powers.";
  if (!d.abilitiesOpen) return "\xA7eAbilities put away\xA77 - tap slot 9 to bring them back.";
  const parts = layout(p, d).map((a, i) => `\xA7fSlot ${i + 1} ${a.color}${a.name}`);
  parts.push(`\xA7fSlot ${TOGGLE_SLOT + 1} \xA7cPut Away`);
  return parts.join("  ");
}
function openPowers(p) {
  const m = new Menu("MOVES & CONTROLS").body([
    badge(p),
    "",
    "\xA77Your abilities sit together in the hotbar from slot 1, locked in place and kept when you die.",
    "\xA77Slot 9 is the toggle: \xA7ctap the X\xA77 to put them away (your items come back), \xA7etap again\xA77 to bring them back.",
    "\xA77Sneak + tap slot 9: Spider Wheel. The Symbiote ability appears only while you wear the full Symbiote Suit.",
    hotbarLine(p)
  ].join("\n"));
  const page = (title2, lines) => () => new Menu(title2).body(lines.join("\n")).button("Back", ICON + "back", () => openPowers(p)).show(p);
  m.button("Traversal\n\xA77Swing, chain, launch, glide, crawl, dive", "textures/spidey/items/ab_swing", page("TRAVERSAL", [
    `\xA7bWEB SWING \xA77(${at2(p, "swing")})`,
    "\xA7f\u2022 \xA7eHold use\xA7f: a web line shoots from your hand to the best building ahead and you swing.",
    "\xA7f  The HUD shows \xA7aSwing Point\xA7f and its distance before you fire.",
    "\xA7f\u2022 Keep holding: at the bottom of the arc you speed up; at the end you let go with a flip and",
    "\xA7f  the next web fires by itself, so you chain swings down the street.",
    "\xA7f\u2022 \xA7eLet go\xA7f to fling forward. Steer by looking, \xA7estrafe\xA7f for tight corners. \xA7eSneak\xA7f drops the web.",
    "\xA7f\u2022 \xA7eJump\xA7f while swinging: let go with a launch. \xA7bPerfect Release\xA7f: jump as you climb to the",
    "\xA7f  top of the arc for the biggest boost (still holding use, the next web fires by itself).",
    "\xA7f\u2022 Webs in a row without touching the ground make a \xA76Chain\xA7f (the HUD shows it and your speed).",
    "\xA7f\u2022 \xA7eSneak + use\xA7f: \xA76Point Launch\xA7f to the spot you look at.",
    "",
    "\xA76WEB WINGS: \xA7epress jump in mid-air\xA7f to glide. Look down to dive.",
    "\xA76DIVE SLAM: \xA7epress sneak high in the air\xA7f to dive down and smash everyone where you land.",
    "\xA76SUPER LEAP: \xA7ehold sneak\xA7f a moment, then \xA7ejump\xA7f.",
    "\xA76WALL-CRAWL / WALL-RUN: \xA7fwalk or run into a wall. Jump kicks off, sneak lets go.",
    "\xA76LANDING: \xA7fno fall damage. Land hard for a superhero landing, fast for a roll."
  ]));
  m.button("Combat\n\xA77Combos, launcher, air combo, takedowns", "textures/spidey/items/ab_strike", page("COMBAT", [
    `\xA7cSPIDER STRIKE \xA77(${at2(p, "strike")})`,
    "\xA7f\u2022 \xA7eattack\xA7f a mob while holding it: a \xA7cStrike\xA7f hit at \xA7edouble damage\xA7f. Keep attacking",
    "\xA7f  for the combo: jab, hook, kick, jab, spin kick, uppercut (plain punches build the combo too).",
    "\xA7f\u2022 \xA7euse\xA7f: dash to the enemy nearest to where you look and hit.",
    "\xA7f\u2022 \xA7esneak + attack\xA7f (or sneak + use): \xA76Launcher\xA7f (knock them up and follow them).",
    "\xA7f\u2022 in the air: \xA76Air Combo\xA7f, every 4th hit spikes them down.",
    "\xA7f\u2022 Hits fill your \xA76FOCUS\xA7f bar. Full Focus + \xA7esneak + use\xA7f on a weakened enemy: \xA76TAKEDOWN\xA7f.",
    "\xA7f\u2022 Focus Heal: \xA7esneak + use Spider-Sense\xA7f spends half a Focus bar for +8 health.",
    "",
    `\xA7fWEB SHOT \xA77(${at2(p, "webs")}): \xA7euse\xA7f = web shot (3 shots = webbed up), \xA7esneak + use\xA7f = Web Strike`,
    "\xA7f(zip in with a flying kick). Shots use ammo: \xA7a20+\xA7f webs that reload by themselves.",
    "\xA76PERFECT DODGE: \xA7fwhen Spider-Sense flashes \xA7c\u26A0\xA7f, press \xA7ejump\xA7f. Hit back within 2 seconds",
    "\xA7ffor a \xA76COUNTER\xA7f (heavier, always staggers). \xA7eDouble-tap sneak\xA7f on the ground: quick dodge.",
    "\xA7fEvery hit adds your \xA7cStrength\xA7f bonus. Upgrade it in \xA7eStats\xA7f."
  ]));
  m.button("Gadgets\n\xA77Nine web gadgets", MENU + "g_bomb", page("GADGETS", [
    `\xA7eWEB GADGETS \xA77(${at2(p, "gadgets")}): \xA7euse\xA7f fires the selected gadget, \xA7esneak + use\xA7f switches gadget.`,
    "\xA7fPick one in \xA7eSpider Wheel > Gadgets\xA7f. New gadgets unlock as you level up:",
    ...GADGETS.map((g) => `\xA7e${g.name} \xA78(LV ${g.level})\xA77 - ${g.desc}`)
  ]));
  m.button("Spider-Sense\n\xA77Warnings, pulse, Focus Heal", "textures/spidey/items/ab_sense", page("SPIDER-SENSE", [
    `\xA76SPIDER-SENSE \xA77(${at2(p, "sense")})`,
    "\xA7f\u2022 Always on: your head tingles \xA7c\u26A0\xA7f before a hit lands - press \xA7ejump\xA7f to dodge.",
    "\xA7f\u2022 \xA7euse\xA7f: sense pulse. Every enemy around you glows through walls and slows down.",
    "\xA7f\u2022 \xA7esneak + use\xA7f: Focus Heal.",
    "\xA7f\u2022 The \xA7eSpider-Sense\xA7f stat gives earlier warnings, a bigger pulse and auto-dodges."
  ]));
  m.button("Symbiote & Suit Powers\n\xA77Tendrils, Venom Rage, suit specials", "textures/spidey/items/ab_symbiote", page("SYMBIOTE & SUIT POWERS", [
    "\xA75SYMBIOTE \xA77(only with the full Symbiote Suit on): \xA7euse\xA7f = selected power, \xA7esneak + use\xA7f = next power.",
    ...SYM_POWERS.map((x) => `\xA75${x.name}\xA77 (${Math.round(x.cd / 20)}s) - ${x.desc}`),
    "\xA7fThe symbiote is alien: it beats every suit made on Earth (+8 Strength, +8 Durability,",
    "\xA7f+6 Health ranks) and heals you. It bonds while you wear it: darkness comes and goes until the bond is full.",
    "",
    "\xA76SUIT POWER \xA77(only with a full suit on): use it for the suit's special.",
    ...SUITS.map((x) => `${x.color}${SUIT_POWERS[x.id].name}\xA78 (${x.name})\xA77 - ${SUIT_POWERS[x.id].desc}`)
  ]));
  m.button("Mutation\n\xA77Hormone, instability", "textures/spidey/items/arachnid_hormone", page("MUTATION", [
    "\xA7dARACHNID HORMONE: \xA7fdrink to mutate. Stage 2: your webs turn organic (no shooters).",
    "\xA7fStage 3: full mutation, night vision, stronger.",
    "\xA7fHigh DNA instability triggers episodes; the \xA7bSuppressant Serum\xA7f calms it."
  ]));
  m.button("Back", ICON + "back", () => openWheel(p));
  m.show(p);
}
var STAT_SEG = {
  strength: G.red,
  durability: G.gold,
  health: G.green,
  speed: G.blue,
  sense: G.purple,
  webs: G.cyan
};
var RATINGS = [
  [0, "\xA77Rookie"],
  [15, "\xA7fFriendly"],
  [35, "\xA7aAmazing"],
  [60, "\xA7bSpectacular"],
  [90, "\xA76Superior"],
  [120, "\xA7dUnlimited"]
];
function heroRating(p) {
  const d = data(p);
  const sym = symActive(p, d);
  const value = STATS.reduce((n, st2) => n + rank(d, st2.key, sym), 0) + Math.floor(d.hero.level / 2);
  let title2 = RATINGS[0][1];
  for (const [min, t] of RATINGS) if (value >= min) title2 = t;
  return { value, title: title2 };
}
function openUpgrades(p) {
  const d = data(p);
  const h = d.hero;
  if (!d.powers) {
    return noPowers(p, "STATS");
  }
  const sym = symActive(p, d);
  const next = h.level >= MAX_LEVEL ? 1 : h.xp / xpToNext(h.level);
  const hr = heroRating(p);
  const lines = [
    `\xA76\xA7lLEVEL ${h.level}\xA7r \xA77/ ${MAX_LEVEL}  ${segBar(next, G.gold, 12)} \xA77${h.level >= MAX_LEVEL ? "MAX" : `${h.xp}/${xpToNext(h.level)} XP`}`,
    `\xA7fHERO RATING \xA7l${hr.value}\xA7r ${hr.title}`,
    h.points ? `\xA7e\xA7l${h.points} POINT${h.points === 1 ? "" : "S"} TO SPEND\xA7r \xA77- tap a stat to add a point` : "\xA77No points left. Fights, swings, dodges and sagas earn XP; every level = 2 points.",
    sym ? "\xA75Symbiote Suit on: \xA7d+8 Strength, +8 Durability, +6 Health, +4 Speed, +3 Sense" : ""
  ].filter(Boolean);
  const m = new Menu("STATS").body(lines.join("\n"));
  for (const st2 of STATS) {
    const r = h.ranks[st2.key];
    const eff = rank(d, st2.key, sym);
    m.button(`${st2.color}\xA7l${st2.name}\xA7r \xA7f${r}\xA77/${MAX_RANK}${eff !== r ? ` \xA75+${eff - r}` : ""} ${segBar(r / MAX_RANK, STAT_SEG[st2.key], 10)}
\xA77${statEffect(d, st2.key, sym)}`, st2.icon, () => openStat(p, st2.key));
  }
  if (totalSpent(h) > 0) {
    m.button("Reset points\n\xA77Get every point back to spend again", ICON + "close", () => {
      respec(p);
      openUpgrades(p);
    });
  }
  m.button("Back", ICON + "back", () => openWheel(p));
  m.show(p);
}
function openStat(p, key) {
  const d = data(p);
  const h = d.hero;
  const st2 = STATS.find((x) => x.key === key);
  const sym = symActive(p, d);
  const r = h.ranks[key];
  const now4 = statEffect(d, key, sym);
  const preview2 = { ...d, hero: { ...h, ranks: { ...h.ranks, [key]: Math.min(MAX_RANK, r + 1) } } };
  const after = statEffect(preview2, key, sym);
  const m = new Menu(st2.name.toUpperCase()).body([
    `${st2.color}\xA7l${st2.name}\xA7r  \xA7f${r}\xA77/${MAX_RANK}`,
    segBar(r / MAX_RANK, STAT_SEG[st2.key], 20),
    `\xA77${st2.desc}.`,
    "",
    `\xA7fNow: ${st2.color}${now4}`,
    r < MAX_RANK ? `\xA7fWith one more point: \xA7a${after}` : "\xA7a\xA7lMAXED OUT",
    "",
    `\xA77Points to spend: \xA7e${h.points}`
  ].join("\n"));
  if (r < MAX_RANK && h.points > 0) {
    m.button(`\xA7a+1 ${st2.name}`, ICON + "upgrade", () => {
      spend(p, key, 1);
      openStat(p, key);
    });
    if (h.points >= 2 && r < MAX_RANK - 1) {
      const n = Math.min(5, h.points, MAX_RANK - r);
      m.button(`\xA7a+${n} ${st2.name}`, ICON + "upgrade", () => {
        spend(p, key, n);
        openStat(p, key);
      });
    }
  }
  m.button("Back to Stats", ICON + "back", () => openUpgrades(p));
  m.show(p);
}
function openRift(p) {
  const m = new Menu("MULTIVERSE RIFT");
  const here = inCity(p);
  m.body(inBattle(p) ? "\xA7fYou are on \xA7aBattleworld\xA7f. The rift on the street where you arrived leads home, or jump now." : here ? "\xA7fYou are on \xA7cEarth-96283\xA7f. The rift on the broken bridge leads home, or jump now." : `\xA7fRift travel to \xA7cEarth-96283\xA7f (ruined New York).
\xA77City status: \xA7f${cityStatus()}`);
  const bw = data(p).done.includes(7) || data(p).settings.unlockAll || data(p).saga === 7 && data(p).obj >= 1;
  if (here || inBattle(p)) {
    m.button("Return home", ICON + "home", () => exitCity(p));
  } else {
    m.button("Open a rift here", ICON + "rift", () => {
      const until = riftCooldown.get(p.id) ?? 0;
      if (system26.currentTick < until) {
        tell(p, `\xA77The rift is recharging (${Math.ceil((until - system26.currentTick) / 20)}s).`);
        return;
      }
      riftCooldown.set(p.id, system26.currentTick + 600);
      buildCity(() => openRiftNear(p));
    });
    if (bw) {
      m.button(`Rift to Battleworld
\xA77${battleStatus()}`, "textures/spidey/items/cosmic_shard", () => {
        const until = riftCooldown.get(p.id) ?? 0;
        if (system26.currentTick < until) {
          tell(p, `\xA77The rift is recharging (${Math.ceil((until - system26.currentTick) / 20)}s).`);
          return;
        }
        riftCooldown.set(p.id, system26.currentTick + 600);
        beginBattle(p);
      });
    }
  }
  m.button("Back", ICON + "back", () => openWheel(p));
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
    `\xA77Street crimes stopped: \xA7f${s.crimes}`,
    `\xA77Sagas complete: \xA7f${d.done.length}/${SAGAS.length}`,
    `\xA77Skills learned: \xA7f${d.skills.length}/${SKILLS.length}`
  ];
  new Menu("RECORDS").body(text.join("\n")).button("Back", ICON + "back", () => openWheel(p)).show(p);
}
var SETTINGS = [
  ["music", "Soundtrack", "Original score while swinging, in the city and in boss fights"],
  ["cinematics", "Cutscenes", "Camera scenes for the bite, meteor, symbiote and rift"],
  ["tricks", "Flips & tricks", "Flips and spins when you let go of a web"],
  ["moves", "Spider moves", "Your own way of walking, running and jumping"],
  ["sense", "Spider-sense alerts", "Warnings + sound when danger is near"],
  ["skyAnchor", "Sky webs", "Swing even when no building is in reach"],
  ["cling", "Auto wall-cling", "Grab walls when you fall against them"],
  ["hud", "Combat HUD", "Focus, ammo, cooldown and swing panels above the hotbar"],
  ["sidebar", "SPIDER-OS sidebar", "Speed, enemies, crime and mission on the right"],
  ["landmarks", "New landmarks", "Apartments and saga sites appear as you explore (never on your builds)"],
  ["crimes", "Street crimes", "Crimes break out near you every few minutes"],
  ["unlockAll", "Unlock everything", "Play stories in any order, every gadget and mod open"]
];
function openSettings(p) {
  const d = data(p);
  const m = new Menu("SETTINGS").body("\xA77Tap a setting to toggle it.");
  for (const [k, name, desc] of SETTINGS) {
    const on3 = d.settings[k];
    m.button(`${name}: ${on3 ? "\xA7aON" : "\xA7cOFF"}
\xA77${desc}`, ICON + (on3 ? "check" : "close"), () => {
      d.settings[k] = !d.settings[k];
      if (k === "sidebar" && d.settings.sidebar) resetSidebarClaim();
      save(p);
      openSettings(p);
    });
  }
  m.button("\xA76Complete all sagas\n\xA77Unlock every reward, keep replaying", ICON + "trophy", () => confirmCompleteAll(p));
  m.button("Fix my swinging\n\xA77If webs throw you around: measure the physics again", "textures/spidey/items/ab_swing", () => {
    resetCalibration();
    tell(p, "\xA7aSwing physics reset. \xA77Take two or three normal swings and it tunes itself again.");
  });
  m.button("\xA7cReset my progress", ICON + "close", () => confirmReset(p));
  m.button("Back", ICON + "back", () => openWheel(p));
  m.show(p);
}
function confirmCompleteAll(p) {
  new Menu("COMPLETE ALL?").body("\xA7fMarks all seven sagas complete and gives you everything they reward: powers, organic webs, the Classic, Symbiote, Brand New Day, Multiverse, Amazing, Black & Gold, Doombreaker and Cosmic suits, the symbiote and its powers, echoes, items, stat points, skill points and Hero XP. Rift travel unlocks. \xA77You can still replay every saga.").button("\xA76Yes, complete everything", ICON + "trophy", () => {
    completeAll(p);
    resetCooldowns(p);
  }).button("No, go back", ICON + "back", () => openSettings(p)).show(p);
}
function confirmReset(p) {
  new Menu("RESET?").body("\xA7cThis wipes your powers, mutation, sagas and stats. Items stay. Are you sure?").button("\xA7cYes, reset everything", ICON + "close", () => {
    reset(p);
    tell(p, "\xA77Progress reset.");
  }).button("No, go back", ICON + "back", () => openSettings(p)).show(p);
}

// src/main.ts
setFightCheck(onFightStep);
var NOT_ENEMIES = NOT_TARGETS;
var HOSTILE_EXTRA = /* @__PURE__ */ new Set(["minecraft:slime", "minecraft:magma_cube", "minecraft:ghast", "minecraft:phantom", "minecraft:shulker"]);
var lastUse = /* @__PURE__ */ new Map();
var ADDON_VERSION = "3.0.0";
var HUD_ITEMS = [.../* @__PURE__ */ new Set([...WEB_TOOLS, ...ABILITY_ITEMS, ...TOGGLES])];
function handleUse(p, item, source = "use") {
  if (!item) return;
  if (inCinematic(p)) return;
  if (WEB_TOOLS.includes(item.typeId)) {
    webPress(p, item, source);
    return;
  }
  const t = system27.currentTick;
  const key = p.id + item.typeId;
  if ((lastUse.get(key) ?? -9) >= t - 2) return;
  lastUse.set(key, t);
  if (item.typeId === "spidey:altered_spider_jar") {
    useJar(p);
    return;
  }
  if (item.typeId === "spidey:cure_kit") {
    useCure(p);
    return;
  }
  if (item.typeId === "spidey:backpack") {
    openBackpack(p);
    return;
  }
  if (TOGGLES.includes(item.typeId)) {
    if (p.isSneaking) return openWheel(p);
    const closing = item.typeId === TOGGLE_HIDE;
    if (closing && state(p).swing) release(p, false);
    if (setAbilitiesOpen(p, !closing)) {
      actionbar(p, closing ? "\xA77Abilities put away \xB7 \xA7eslot 9\xA77 brings them back" : "\xA7aAbilities out \xB7 \xA7cslot 9\xA77 puts them away");
    }
    return;
  }
  switch (abilityOf(item.typeId)?.key) {
    case "webs":
      return webShotAbility(p, item);
    case "strike":
      return strikePress(p);
    case "gadgets":
      return useGadget(p);
    case "sense":
      return p.isSneaking ? focusHeal(p) : sensePulse(p);
    case "symbiote":
      return useSymbiote(p);
    case "power":
      return useSuitPower(p);
    case "wheel":
      return p.isSneaking ? openHome(p) : openWheel(p);
  }
}
world12.afterEvents.itemUse.subscribe((ev) => handleUse(ev.source, ev.itemStack));
world12.afterEvents.itemStartUse.subscribe((ev) => {
  if (!WEB_TOOLS.includes(ev.itemStack.typeId) || inCinematic(ev.source)) return;
  webPress(ev.source, ev.itemStack, "start");
});
world12.afterEvents.itemStopUse.subscribe((ev) => {
  if (ev.itemStack && WEB_TOOLS.includes(ev.itemStack.typeId)) webRelease(ev.source);
});
world12.afterEvents.itemReleaseUse.subscribe((ev) => {
  if (ev.itemStack && WEB_TOOLS.includes(ev.itemStack.typeId)) webRelease(ev.source);
});
function buttonInput(p, button, st2) {
  if (inCinematic(p)) {
    if (button === InputButton2.Sneak && st2 === ButtonState2.Pressed) skip(p);
    return;
  }
  onButton(p, button, st2);
}
world12.afterEvents.playerButtonInput.subscribe((ev) => buttonInput(ev.player, ev.button, ev.newButtonState));
world12.afterEvents.entityHitEntity.subscribe((ev) => {
  const a = ev.damagingEntity;
  if (a?.typeId !== "minecraft:player") return;
  const p = a;
  if (ev.hitEntity.typeId === "spidey:loom") return onLoomUse(p);
  if (ev.hitEntity.typeId === "spidey:source") return onSourceUse(p);
  if (ev.hitEntity.typeId === "spidey:altered_spider" && catchSpider(p, ev.hitEntity)) return;
  cureByHit(p, ev.hitEntity);
  const held = safe(() => p.getComponent("minecraft:inventory")?.container?.getItem(p.selectedSlotIndex)?.typeId);
  onMeleeHit(p, ev.hitEntity, { strike: held === "spidey:ab_strike" });
});
world12.afterEvents.playerInteractWithBlock.subscribe((ev) => {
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
function catchSpider(p, spider) {
  const inv = safe(() => p.getComponent("minecraft:inventory"))?.container;
  const it = inv?.getItem(p.selectedSlotIndex);
  if (!inv || it?.typeId !== "minecraft:glass_bottle" || !valid(spider)) return false;
  if (it.amount > 1) {
    it.amount--;
    inv.setItem(p.selectedSlotIndex, it);
    giveReward(p, "spidey:altered_spider_jar");
  } else {
    inv.setItem(p.selectedSlotIndex, new ItemStack7("spidey:altered_spider_jar", 1));
  }
  particle(p.dimension, "spidey:glitch", spider.location);
  safe(() => spider.remove());
  actionbar(p, "\xA7fYou trapped the \xA7cAltered Spider\xA7f in a jar. Use it to... let it bite you?");
  return true;
}
world12.afterEvents.dataDrivenEntityTrigger.subscribe((ev) => {
  const e = ev.entity;
  if (!valid(e)) return;
  const near2 = safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 8 }), []) ?? [];
  near2.sort((a, b) => V.dist(a.location, e.location) - V.dist(b.location, e.location));
  for (const p of near2) if (catchSpider(p, e)) return;
}, { entityTypes: ["spidey:altered_spider"], eventTypes: ["spidey:bottled"] });
world12.afterEvents.playerInteractWithEntity.subscribe((ev) => {
  const p = ev.player;
  if (ev.target.typeId === "spidey:loom") return onLoomUse(p);
  if (ev.target.typeId === "spidey:source") return onSourceUse(p);
  if (ev.target.typeId === "spidey:altered_spider") catchSpider(p, ev.target);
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
world12.afterEvents.itemCompleteUse.subscribe((ev) => {
  const p = ev.source;
  if (ev.itemStack.typeId === "spidey:arachnid_hormone") drinkHormone(p);
  else if (ev.itemStack.typeId === "spidey:hormone_suppressant") drinkSuppressant(p);
  else if (ev.itemStack.typeId === "spidey:wheat_cakes") {
    effect(p, "regeneration", 100, 0, false);
    actionbar(p, "\xA76Wheat cakes. Just like she used to make.");
  }
});
var ALWAYS_HURTS = /* @__PURE__ */ new Set(["void", "override", "selfDestruct", "suicide"]);
world12.beforeEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  if (e?.typeId !== "minecraft:player") return;
  const cause = ev.damageSource.cause;
  if (ALWAYS_HURTS.has(cause)) return;
  const p = e;
  try {
    const attacker = ev.damageSource.damagingEntity;
    const story = attacker?.typeId === "spidey:altered_spider" || attacker?.typeId === "spidey:symbiote";
    if (inCinematic(p)) {
      ev.cancel = true;
      return;
    }
    if (!story && absorbHit(p, ev.damage, cause)) {
      ev.cancel = true;
      return;
    }
    const left = filterHurt(p, cause, ev.damage, attacker);
    if (left <= 0) ev.cancel = true;
    else if (left < ev.damage) ev.damage = left;
  } catch (err) {
    console.warn(`[spidey] hurt filter: ${err}`);
  }
});
world12.afterEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  if (!valid(e)) return;
  const src = ev.damageSource;
  const attacker = src.damagingEntity && valid(src.damagingEntity) ? src.damagingEntity : void 0;
  if (e.typeId === "minecraft:player") {
    const p = e;
    if (attacker?.typeId === "spidey:altered_spider") {
      sound(p.dimension, "spidey.bite", p.location, 1, 1);
      if (!data(p).powers) {
        grantPowers(p, "bite");
        const spider = attacker;
        system27.runTimeout(() => {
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
    if (attacker?.typeId === "spidey:thug") onHenchHit(p, attacker);
    return;
  }
  if (e.typeId === "spidey:thug") onHenchHurt(e, attacker, ev.damage);
  if (isVillain(e)) onVillainHurt(e, attacker);
  if (isCourt(e)) {
    onCourtHurt(e, attacker, ev.damage);
    if (e.typeId === "spidey:doom") onDoomHurt(e);
  } else if (safe(() => e.matches({ families: ["spidey_boss"] }), false) || e.typeId === "spidey:venom") onBossHurt(e, attacker, ev.damage);
});
function killer(src) {
  const k = src.damagingEntity;
  if (k?.typeId === "minecraft:player") return k;
  return void 0;
}
world12.afterEvents.entityDie.subscribe((ev) => {
  const dead = ev.deadEntity;
  const type = safe(() => dead.typeId) ?? "";
  const where = safe(() => dead.location) ?? V.zero();
  const dim = safe(() => dead.dimension);
  forgetBrain(safe(() => dead.id) ?? "");
  forgetVillain(safe(() => dead.id) ?? "");
  forgetCourt(safe(() => dead.id) ?? "");
  if (type === "minecraft:player") {
    onKitDeath(safe(() => dead.id) ?? "");
    dropAttach(safe(() => dead.id) ?? "");
  }
  if (dim) {
    if (type === "spidey:venom" || type === "spidey:wolverine" || type === "spidey:deadpool") onBossDeath(type, where, dim);
    onVillainDeath(type, where, dim);
    onDoomDeath(type, where, dim);
    onBattleDeath(type, where, dim);
    if (type === "spidey:venom") {
      for (const p2 of safe(() => dim.getPlayers({ location: where, maxDistance: 64 }), []) ?? []) progress(p2, "venom_dead");
    }
  }
  if (dim?.id === CITY_DIM) onCityDeath(type, where);
  if (type === "spidey:symbiote" && dim) onSymbioteLost(where, dim.id);
  const p = killer(ev.damageSource);
  if (!p) return;
  const d = data(p);
  const hostile = type.startsWith("spidey:") ? !NOT_ENEMIES.has(type) : safe(() => dead.matches({ families: ["monster"] }), false) || HOSTILE_EXTRA.has(type);
  if (!hostile) return;
  d.stats.kills++;
  save(p);
  const boss = type === "spidey:venom" || type === "spidey:wolverine" || type === "spidey:deadpool" || type === "spidey:incursion_core" || !!COURT_BOSS[type];
  killXp(p, dead, safe(() => dead.getComponent("minecraft:health")?.effectiveMax) ?? 20, boss);
  progress(p, "kill");
  if (type === "spidey:thug") progress(p, "thug");
  const w = worn(p);
  if (w.full === "black") {
    progress(p, "kill_black");
    if (d.corruption < 100) d.corruption = Math.min(100, d.corruption + 2);
  }
  if (w.full === "multiverse") effect(p, "regeneration", 60, 1);
});
world12.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  const type = safe(() => e.typeId);
  if (safe(() => e.dimension.id) === CITY_DIM && unwelcomeInCity(e)) {
    safe(() => e.remove());
    return;
  }
  if (safe(() => e.dimension.id) === BATTLE_DIM && unwelcomeInBattle(e)) {
    safe(() => e.remove());
    return;
  }
  if (type === "spidey:thug") {
    onHenchSpawn(e);
  } else if (type === "spidey:rocket" || type === "spidey:hench_bullet") onAmmoSpawn(e);
});
var HENCH_AMMO = /* @__PURE__ */ new Set(["spidey:hench_bullet", "spidey:rocket"]);
world12.afterEvents.projectileHitEntity.subscribe((ev) => {
  const type = safe(() => ev.projectile.typeId) ?? "";
  if (HENCH_AMMO.has(type)) {
    onHenchAmmo(type, ev.source, ev.dimension, safe(() => ev.getEntityHit().entity), ev.location);
    return;
  }
  if (type !== "spidey:web_ball") return;
  const hit = safe(() => ev.getEntityHit().entity);
  onWebBallHit(safe(() => ev.projectile.id) ?? "", ev.source, ev.dimension, hit, ev.location);
});
world12.afterEvents.projectileHitBlock.subscribe((ev) => {
  const type = safe(() => ev.projectile.typeId) ?? "";
  if (HENCH_AMMO.has(type)) {
    onHenchAmmo(type, ev.source, ev.dimension, void 0, ev.location);
    return;
  }
  if (type !== "spidey:web_ball") return;
  onWebBallHit(safe(() => ev.projectile.id) ?? "", ev.source, ev.dimension, void 0, ev.location);
});
function freshBody(p) {
  const id = p.id;
  dropPose(id);
  for (const wait of [30, 80]) system27.runTimeout(() => valid(p) && p.isOnGround && dropPose(id), wait);
}
world12.afterEvents.playerDimensionChange.subscribe((ev) => freshBody(ev.player));
world12.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  freshBody(p);
  restoreIfStuck(p);
  if (!inCity(p)) removeFog(p);
  const d = data(p);
  if (ev.initialSpawn && !d.welcomed) {
    d.welcomed = true;
    save(p);
    system27.runTimeout(() => {
      if (!valid(p)) return;
      ensureAbilities(p);
      title(p, "\xA7c\xA7lSPIDER-MAN", `\xA76\xA7lINCURSION\xA7r \xA77v${ADDON_VERSION}`, 90);
      tell(p, "\xA7fWelcome! The \xA7cSpider Wheel\xA7f in your hotbar is your menu: start the sagas, or pick \xA7eQuick Start\xA7f to get your powers and every ability right away.");
    }, 60);
  }
  if (ev.initialSpawn) {
    system27.runTimeout(() => {
      if (!valid(p)) return;
      ensureAbilities(p, false);
      sweepProps(p.dimension, p.location);
      p.sendMessage(`\xA7c\xA7lSpider-Man: Incursion \xA7r\xA7ev${ADDON_VERSION}\xA7a loaded.\xA77 Abilities: hotbar from slot 1 \xB7 slot 9: put away / bring back (sneak: Spider Wheel).`);
    }, 40);
  } else {
    system27.runTimeout(() => valid(p) && ensureAbilities(p, false), 5);
  }
});
world12.beforeEvents.playerLeave.subscribe((ev) => {
  const id = ev.player.id;
  flush(ev.player);
  system27.run(() => {
    abort(id);
    dropState(id);
    dropPose(id);
    dropCombat(id);
    dropKit(id);
    dropBuffs(id);
    dropHud(id);
    dropCrime(id);
    dropSaga(id);
    dropDoomsday(id);
    dropBattle(id);
    dropAttach(id);
    lastSuit.delete(id);
    dropMusic(id);
    forgetEffects(id);
    forget(id);
  });
});
var lastSuit = /* @__PURE__ */ new Map();
system27.runInterval(() => {
  const t = system27.currentTick;
  for (const p of players()) {
    try {
      tickPowers(p);
      tickKit(p);
      if (state(p).swing) noteSwing(p);
      tickCityPlayer(p);
      tickBattlePlayer(p);
      if (t % 20 === 0) {
        tickMutation(p);
        if (worn(p).full === "antivenom") {
          safe(() => p.removeEffect("poison"));
          safe(() => p.removeEffect("wither"));
        }
      }
      if (t % 40 === 0) {
        checkState(p);
        music(p);
        ensureAbilities(p);
      }
      if (t % 4 === 0) tickHud(p);
      tickAttach(p);
      if (t % 5 === 0) {
        const full = worn(p).full ?? "";
        if (lastSuit.get(p.id) !== full) {
          lastSuit.set(p.id, full);
          ensureAbilities(p);
        }
      }
      if (t % 20 === 0) tickCrimes(p);
    } catch (e) {
      console.warn(`[spidey] player tick: ${e}`);
    }
  }
  if (t % 2 === 0) {
    tickBosses();
    tickCourt();
  }
  if (t % 10 === 0) {
    try {
      tickDoomsday();
      tickBattleworld();
    } catch (e) {
      console.warn(`[spidey] story tick: ${e}`);
    }
  }
  try {
    tickVillains();
  } catch (e) {
    console.warn(`[spidey] villains: ${e}`);
  }
  try {
    tickLandmarks();
  } catch (e) {
    console.warn(`[spidey] landmarks tick: ${e}`);
  }
  if (t % 5 === 0) {
    try {
      tickSidebar();
    } catch (e) {
      console.warn(`[spidey] sidebar: ${e}`);
    }
  }
  tickArena();
  if (t % 100 === 0) sweepCity();
  if (t % 5 === 0) tickRifts();
  tickMeteors();
  tickRockets();
  if (t % 1200 === 0) randomThugNight();
  if (t % 200 === 0) safe(() => releaseStrays(world12.getDimension("overworld")));
}, 1);
function music(p) {
  const d = data(p);
  const near2 = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 48, families: ["spidey_boss"] }), []) ?? [];
  const venom = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 48, type: "spidey:venom" }), []) ?? [];
  const boss = [...near2, ...venom].some((e) => e.typeId !== "spidey:incursion_core" || safe(() => e.getProperty("spidey:shield")) === false);
  const doom = near2.some((e) => e.typeId === "spidey:doom" || e.typeId === "spidey:god_doom");
  tickMusic(p, { boss, doom, city: inCity(p), battle: inBattle(p), symbiote: symActive(p, d), saga: d.saga });
}
system27.afterEvents.scriptEventReceive.subscribe((ev) => {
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
    case "hench": {
      if (!p) return;
      const v = Number(args[0] ?? 0), t = Number(args[1] ?? 1), dist = Number(args[2] ?? 6);
      const f = yawDir(p.getRotation().y);
      const e = p.dimension.spawnEntity("spidey:thug", V.add(p.location, { x: f.x * dist, y: 0.2, z: f.z * dist }));
      setupHench(e, { variant: v, tier: t });
      system27.runTimeout(() => {
        if (!valid(e)) return log("hench gone");
        const hp = e.getComponent("minecraft:health");
        log(`hench v=${e.getProperty("spidey:variant")} t=${e.getProperty("spidey:tier")} hp=${hp?.currentValue}/${hp?.effectiveMax} name=${e.nameTag} speed=${e.getComponent("minecraft:movement")?.defaultValue} id=${e.id}`);
      }, 5);
      return;
    }
    case "radar": {
      if (!p) return;
      const blips = radarBlips(p, 64);
      const g = radarGrid(p, blips);
      const c = activeCrime(p);
      log(`radar crime=${c ? `${c.kind} threat=${c.threat} ${c.dist}m ${c.rel} ${c.left}/${c.total} ${c.secs}s` : "none"} blips=${blips.length} scale=${g.scale}`);
      for (const l of g.lines) log("  " + l.replace(/§0■/g, ".").replace(/§8■/g, ":").replace(/§a■/g, "P").replace(/§c■/g, "X").replace(/§6■/g, "o").replace(/§e■/g, "*"));
      for (const b of blips.slice(0, 8)) log(`  ${b.crime ? "CREW" : "other"} ${b.label} ${b.dist}m ${henchDebug(b.e)}`);
      log(`crimes stopped=${data(p).stats.crimes}`);
      return;
    }
    case "city": {
      const t0 = Date.now();
      buildCity(() => log(`city ready after ${Date.now() - t0} ms`));
      log("city build requested");
      return;
    }
    case "battle": {
      const t0 = Date.now();
      if (args[0] === "reset") {
        wdata().battleVersion = 0.5;
        wsave();
      }
      buildBattle(() => log(`battleworld ready after ${Date.now() - t0} ms`));
      return log(`battleworld build requested (${battleStatus()})`);
    }
    case "battlego":
      if (p) enterBattle(p);
      return log("enter battleworld");
    case "battlecheck": {
      const dim = world12.getDimension(BATTLE_DIM);
      for (const [name, v] of Object.entries(BINFO)) {
        if (typeof v !== "object") continue;
        const q = { x: Math.floor(v.x), y: 100 + Math.floor(v.y), z: Math.floor(v.z) };
        const b = (dy) => safe(() => dim.getBlock({ ...q, y: q.y + dy })?.typeId.replace("minecraft:", "")) ?? "unloaded";
        log(`${name} ${JSON.stringify(q)}: under=${b(-1)} feet=${b(0)} head=${b(1)}`);
      }
      const types = {};
      for (const e of safe(() => dim.getEntities({}), []) ?? []) types[e.typeId] = (types[e.typeId] ?? 0) + 1;
      const drops = {};
      for (const e of safe(() => dim.getEntities({ type: "minecraft:item" }), []) ?? []) {
        const id = safe(() => e.getComponent("minecraft:item")?.itemStack.typeId) ?? "?";
        drops[id] = (drops[id] ?? 0) + 1;
      }
      log(`drops ${JSON.stringify(drops)}`);
      return log(`entities ${JSON.stringify(types)} gate=${wdata().gateOpen}`);
    }
    case "court": {
      if (!p) return;
      const f = yawDir(p.getRotation().y);
      const dist = Number(args[1] ?? 9);
      const e = p.dimension.spawnEntity(`spidey:${args[0] ?? "doombot"}`, V.add(p.location, { x: f.x * dist, y: 0.2, z: f.z * dist }));
      if (args[2] === "hold") holdCourt(e, 100);
      return log(`court ${e.typeId} hp=${e.getComponent("minecraft:health")?.currentValue}`);
    }
    case "where6":
    case "goto6": {
      if (!p) return;
      const target = doomTarget(p, currentObjective(data(p))?.kind);
      log(`doom target ${target ? `${target.name} ${JSON.stringify(target.at)} dist=${V.dist(target.at, p.location).toFixed(0)}` : "none"}`);
      if (cmd2 === "goto6" && target) p.teleport(V.add(target.at, { x: 12, y: 0.5, z: 7 }));
      return;
    }
    case "heart":
      if (p) log(`heart ${heartLines(p).join(" ") || "-"} obj=${data(p).obj} prog=${data(p).prog}`);
      return;
    case "cityreset": {
      const w = wdata();
      w.cityBuilt = false;
      w.cityVersion = Number(args[0] ?? 0);
      wsave();
      log("city flagged for rebuild");
      return;
    }
    case "arena":
      return log(arenaInfo());
    case "citymobs":
      setFreeCity(args[0] === "allow");
      return log(`city mobs ${args[0] === "allow" ? "allowed (debug)" : "blocked"}`);
    case "citycheck": {
      const end = endDim();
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
      const dim = p?.dimension ?? world12.getDimension("overworld");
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
        "spidey:meteor",
        "spidey:doombot",
        "spidey:witch",
        "spidey:doom",
        "spidey:god_doom",
        "spidey:thunder_guard",
        "spidey:gamma_baron",
        "spidey:pharaoh",
        "spidey:siphon",
        "spidey:world_heart",
        "spidey:loom",
        "spidey:source",
        "spidey:doc_ock",
        "spidey:sandman",
        "spidey:electro",
        "spidey:lizard",
        "spidey:goblin",
        "spidey:echo_spider"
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
        "web_fluid",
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
        ...ABILITY_ITEMS.map((i) => i.slice(7))
      ];
      for (const s of ["homemade", "classic", "bnd", "black", "multiverse", "amazing", "antivenom", "integrated", "doombreaker", "cosmic"]) for (const k of ["mask", "chest", "legs", "boots"]) ids.push(`${s}_${k}`);
      ids.push("suit_token", "cure_kit", "electro_core", "goblin_tech", "backpack", "doom_alloy", "cosmic_shard");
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
      const dim = world12.getDimension("overworld");
      const at3 = { x: 0, y: 200, z: 0 };
      const ids = (args[0] ?? "").split(",").filter(Boolean);
      for (const id of ids) {
        try {
          dim.setBlockType(at3, id);
          log(`block ${id}: ok`);
        } catch (err) {
          log(`block ${id}: FAILED ${err}`);
        }
      }
      safe(() => dim.setBlockType(at3, "minecraft:air"));
      return;
    }
    case "kb": {
      if (!p) return log("kb needs a player");
      const v0 = p.getVelocity();
      setVelocity(p, { x: 0.5, y: 0.4, z: 0 });
      log(`kb mode=${wdata().kbMode || "set"} v0=${JSON.stringify(v0)}`);
      system27.runTimeout(() => log(`kb v1=${JSON.stringify(p.getVelocity())}`), 1);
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
    case "wheel":
      if (p) openWheel(p);
      return log("wheel opened");
    case "abilities":
      if (p) {
        if (data(p).powers && !data(p).abilitiesOpen) setAbilitiesOpen(p, true);
        else ensureAbilities(p, true);
      }
      return log("abilities placed");
    case "spend":
      if (p) {
        const n = spend(p, args[0] ?? "strength", Number(args[1] ?? 1));
        log(`spent ${n} on ${args[0]}: ranks=${JSON.stringify(data(p).hero.ranks)} points=${data(p).hero.points}`);
      }
      return;
    case "learn":
      if (p) {
        const d = data(p);
        if (!d.skills.includes(args[0])) d.skills.push(args[0]);
        save(p);
        log(`skills=${d.skills.join(",")}`);
      }
      return;
    case "mod":
      if (p) {
        const d = data(p);
        d.mods = args.slice(0, 2);
        save(p);
        log(`mods=${d.mods.join(",")}`);
      }
      return;
    case "hp":
      if (p) {
        const h = p.getComponent("minecraft:health");
        log(`hp ${h?.currentValue}/${h?.effectiveMax} effects=${p.getEffects().map((e) => `${e.typeId}:${e.amplifier}`).join(",")}`);
      }
      return;
    case "kbmode": {
      wdata().kbMode = args[0] ?? "";
      wsave();
      log(`kbMode=${wdata().kbMode}`);
      return;
    }
    case "powers":
      if (p) grantPowers(p, "skip");
      return log("powers granted");
    case "site":
      if (args[0] === "list") return log(`sites: ${allSites().map((x) => `${x.k}@${x.x},${x.y},${x.z}`).join(" ")}`);
      if (args[0] === "clear") {
        clearSites();
        return log("site records cleared");
      }
      if (p && SITE_KINDS.includes(args[0])) buildHere(p, args[0]);
      return log(`building ${args[0]}`);
    case "sitecheck": {
      const ow2 = world12.getDimension("overworld");
      for (const st2 of allSites()) {
        const info = siteInfo(st2.k);
        const chests = info.chests.map((c) => {
          const b = safe(() => ow2.getBlock({ x: st2.x + c.pos.x, y: st2.y + c.pos.y, z: st2.z + c.pos.z }));
          const inv = safe(() => b?.getComponent("minecraft:inventory"))?.container;
          let n = 0;
          for (let i = 0; inv && i < inv.size; i++) n += inv.getItem(i)?.amount ?? 0;
          return `${b?.typeId ?? "?"}:${n}`;
        });
        const packs = info.packs.map((c) => {
          const b = safe(() => ow2.getBlock({ x: st2.x + c.x, y: st2.y + c.y, z: st2.z + c.z }));
          const inv = safe(() => b?.getComponent("minecraft:inventory"))?.container;
          return `${b?.typeId ?? "?"}:${inv?.getItem(4)?.typeId ?? "empty"}`;
        });
        log(`site ${st2.k} @${st2.x},${st2.y},${st2.z} chests=[${chests.join(" ")}] packs=[${packs.join(" ")}]`);
      }
      return;
    }
    case "locker": {
      if (!p) return;
      if (args[0] === "take") log(`took ${emptyLocker(p)}`);
      if (args[0] === "equip") log(`equipped ${equipFromInventory(p, args[1])}/4`);
      return log(`locker ${lockerCount(p)}: ${JSON.stringify(data(p).locker)} full=${worn(p).full}`);
    }
    case "poselog":
      poseLog.on = args[0] !== "off";
      swingLog.on = args[0] === "swing";
      return log(`pose log ${poseLog.on ? "on" : "off"}`);
    case "vdebug":
      vdebug.on = args[0] !== "off";
      bdebug.on = vdebug.on;
      cdebug.on = vdebug.on;
      return log(`villain move log ${vdebug.on ? "on" : "off"}`);
    case "villain": {
      if (!p) return;
      const type = "spidey:" + (args[0] ?? "doc_ock");
      if (!VILLAIN_IDS.includes(type)) return log(`no villain ${type}`);
      const near2 = allSites().find((x) => V.dist(siteArena(x), p.location) < 80);
      const at3 = near2 ? siteArena(near2) : V.add(p.location, V.mul(p.getViewDirection(), 8));
      spawnVillainFor(p, type, at3, near2 ? near2.k : "here");
      return log(`spawned ${type}`);
    }
    case "complete_all":
      if (p) {
        completeAll(p);
        resetCooldowns(p);
      }
      return log("all sagas complete");
    case "crime":
      if (p) log(`crime started: ${startCrime(p, args.join(" ") || void 0)} ${JSON.stringify(activeCrime(p) ? { ...activeCrime(p), crooks: activeCrime(p)?.crooks.length } : null)}`);
      return;
    case "use": {
      if (!p) return;
      const a = ABILITIES.find((x) => x.key === args[0]);
      if (!a) return log(`no ability ${args[0]}`);
      const id = a.variant(data(p));
      lastUse.delete(p.id + id);
      handleUse(p, new ItemStack7(id, 1));
      return log(`used ${a.key} (${id})`);
    }
    case "gadget":
      if (p) {
        selectGadget(p, args[0] ?? "bomb");
        log(`gadget ${selectedGadget(data(p)).id}`);
      }
      return;
    case "sym":
      if (p) {
        data(p).symPower = args[0] ?? "lash";
        save(p);
        log(`symbiote power ${selectedSym(data(p)).id}`);
      }
      return;
    case "aim":
      if (p) {
        const t = aimTarget(p, Number(args[0] ?? 28));
        log(`aim target: ${t ? `${t.typeId} at ${JSON.stringify(V.floor(t.location))}` : "none"}`);
      }
      return;
    case "focusheal":
      if (p) {
        state(p).focus = Number(args[0] ?? 100);
        const h = p.getComponent("minecraft:health");
        const before = h?.currentValue;
        focusHeal(p);
        log(`focus heal: hp ${before} -> ${h?.currentValue}, focus now ${state(p).focus}`);
      }
      return;
    case "cdreset":
      if (p) resetCooldowns(p);
      return log("cooldowns reset");
    case "kit":
      if (p) {
        const a = ammo(p);
        log(`ammo ${a.cur}/${a.max} gadget=${selectedGadget(data(p)).id} cd=${JSON.stringify(cooldown(p, "g:" + selectedGadget(data(p)).id))} shield=${JSON.stringify(shieldState(p))} crime=${JSON.stringify(activeCrime(p))}`);
      }
      return;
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
      if (p && args[0] === "farewell") {
        spawnAllies(p, p.location);
        system27.runTimeout(() => valid(p) && echoFarewell(p, () => {
          removeAllies(p.dimension, p.location);
          log("farewell scene done");
        }), 10);
      }
      if (p && args[0] === "status") return log(`in cinematic: ${inCinematic(p)}`);
      return log(`cine ${args[0]}`);
    case "press":
      if (p) {
        const it = new ItemStack7("spidey:ab_swing", 1);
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
    case "wear":
      if (p) forceWear(p, args[0] ?? "black");
      return log(`wearing ${args[0] ?? "black"}`);
    case "strip":
      if (p) log(`took off ${stripSuit(p, args[0] ?? "black", true)} pieces`);
      return;
    case "bondpct":
      if (p) {
        const d = data(p);
        if (args[0]) {
          d.corruption = Number(args[0]);
          save(p);
        }
        log(`bond=${d.corruption.toFixed(1)} symActive=${symActive(p, d)} darkness=${!!p.getEffect("darkness")} symItem=${(() => {
          const inv = p.getComponent("minecraft:inventory")?.container;
          if (!inv) return false;
          for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === "spidey:ab_symbiote") return true;
          return false;
        })()}`);
      }
      return;
    case "riders": {
      if (!p) return;
      const yaw = p.getRotation().y;
      const yr = yaw * Math.PI / 180;
      const list = p.dimension.getEntities({ location: p.location, maxDistance: 6, families: ["spidey_fx"] }).concat(p.dimension.getEntities({ location: p.location, maxDistance: 6, families: ["aura"] }));
      for (const e of list) {
        const dx = e.location.x - p.location.x;
        const dz = e.location.z - p.location.z;
        const right = -(dx * Math.cos(yr) + dz * Math.sin(yr));
        const fwd = -dx * Math.sin(yr) + dz * Math.cos(yr);
        const on3 = e.getComponent("minecraft:riding")?.entityRidingOn;
        log(`${e.typeId} right=${right.toFixed(2)} up=${(e.location.y - p.location.y).toFixed(2)} fwd=${fwd.toFixed(2)} yaw=${e.getRotation().y.toFixed(0)} (player ${yaw.toFixed(0)}) on=${on3?.typeId ?? "none"}`);
      }
      if (!list.length) log("no effects near the player");
      return;
    }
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
    case "obj":
      if (p) {
        const d = data(p);
        const o = currentObjective(d);
        log(`saga=${d.saga} obj=${d.obj} prog=${d.prog}/${o?.goal ?? "-"} ${o?.text ?? "(none)"} bonded=${d.bonded} done=${d.done.join(",")}`);
      }
      return;
    case "unbond":
      if (p) {
        const d = data(p);
        d.bonded = false;
        save(p);
        stripSuit(p, "black", false);
      }
      return log("unbonded");
    case "enter":
      if (p) enterCity(p);
      return log("enter city");
    case "exit":
      if (p) exitCity(p);
      return log("exit city");
    case "swing":
      if (p) {
        const it = new ItemStack7("spidey:ab_swing", 1);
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
console.warn(`[spidey] Spider-Man: Incursion v${ADDON_VERSION} scripts loaded`);
export {
  ADDON_VERSION
};
