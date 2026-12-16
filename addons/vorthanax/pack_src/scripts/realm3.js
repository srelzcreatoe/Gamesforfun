// REALM LANDS III - the Shattered Rift's and the Ember Abyss's bigger lands (data: realm3_data.js, built by
// build/gen_realm3.py). Each arrival plaza now sits in a ring of eight more tiles of land; further out stand a
// village (Veilhaven of the Riftkin, Kilnreach of the Cinderfolk), a city (the spires of Spirehold, the forge-fortress
// Dravkhar) and a great vessel (the Void Galleon off Spirehold's sky dock, the dreadnought moored in the Molten Sea).
// realm.js places every tile through its one-at-a-time job queue (each inside its own ticking area); the far sites
// only once an explorer comes within `near` blocks of them, the arrival ring right after the arrival plaza.
// This module then fills the tiles' chests from the realm loot tables, settles each village's folk (they talk, trade
// and keep to their towns; lost ones are sent home or replaced) and marks the villages and arrival plazas as
// spawn-safe zones. It also owns what rift_life.js and abyss_life.js share: the ride engine (ender currents and
// geyser catapults carry a player along a curve, waiting at the end until the far site is built, never dropping
// them into the void), fall protection, the realm-mob tempo and the scanned scatter-isle fields.
import { world, system, ItemStack, GameMode, StructureRotation, BlockVolume, EntityDamageCause, EquipmentSlot } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";
import { NS, RIFT, ABYSS, SITES, V, add, sub, mul, len, hdist, clamp, safe, valid, particle, sound, randInt, rand } from "./lib.js";
import { registerRealmSites, onStructurePlaced, fillChest, ensureSites, LOOK } from "./realm.js";
import { registerSafeZone } from "./realm_spawns.js";
import { inArena } from "./arena_guard.js";
import { registerCodexPage, recipeText } from "./codex.js";
import { STRUCTS3, SITES3, META3, SCATTER3 } from "./realm3_data.js";

const UI = "vtxui";
const ITEM_ICON = (n) => `textures/items/${NS}_${n}`;
export const DIM3 = { rift: RIFT, abyss: ABYSS };
const P3 = (a) => V(a[0], a[1], a[2]);
const at3 = (v) => `${Math.floor(v.x)}, ${Math.floor(v.y)}, ${Math.floor(v.z)}`;

// ---------------------------------------------------------------- the sites
/** id -> site (realm3_data.js) plus dim, at (its centre) and the world positions the scripts use */
export const SITE3 = {};
const TILE_SITE = {};          // tile name -> site id
for (const [realm, list] of Object.entries(SITES3)) {
  const dimId = DIM3[realm];
  const first = [], rest = [];
  for (const S of list) {
    const c = S.centre ? P3(S.centre) : V((S.box[0] + S.box[2]) / 2, 80, (S.box[1] + S.box[3]) / 2);
    SITE3[S.id] = { ...S, dim: dimId, at: c };
    for (const [struct, o] of S.tiles) {
      TILE_SITE[struct] = S.id;
      (S.first ? first : rest).push({ struct, origin: P3(o), near: S.near, at: c, site: S.id });
    }
  }
  registerRealmSites(dimId, first, STRUCTS3, true);
  registerRealmSites(dimId, rest, STRUCTS3, false);
}
/** the vent pads of the sites: `${dim}|${x}|${z}` for each of a pad's nine blocks -> { x, y (stand), z, kind, top } */
const VENTS = new Map();
for (const S of Object.values(SITE3)) {
  for (const [x, y, z, kind, top] of S.vents ?? []) {
    const v = { x, y, z, kind, top, site: S.id };
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) VENTS.set(`${S.dim}|${x + dx}|${z + dz}`, v);
  }
}
/** the pad a vent block belongs to (undefined for vents players laid themselves) */
export function ventInfo(dimId, x, z) { return VENTS.get(`${dimId}|${Math.floor(x)}|${Math.floor(z)}`); }
/** is every tile of site `id` down? (realm.js sets vtx:site:<tile> once a tile is placed) */
export function sitePlaced3(id) {
  const S = SITE3[id];
  if (!S) return true;
  return S.tiles.every(([struct]) => !!safe(() => world.getDynamicProperty(`vtx:site:${struct}`)));
}
/** ask realm.js to build whatever lies around `loc` (a ride is about to carry a player there) */
export function prepareSite(dimId, loc) { safe(() => ensureSites(dimId, { location: loc }, true)); }

// the larger scatter isles and cloud banks join the old ones (and are drawn more often)
for (const [realm, dimId] of Object.entries(DIM3)) {
  const L = LOOK[dimId], X = SCATTER3[realm];
  if (!L || !X) continue;
  L.isleW = L.isleW.map((w) => Math.max(1, Math.round(w * 0.6)));
  L.isles.push(...X.isles);
  L.isleW.push(...X.isles.map(() => 3));
  L.clouds.push(...X.clouds);
}

// ---------------------------------------------------------------- spawn-safe towns and plazas
for (const S of Object.values(SITE3)) {
  if (S.kind === "village") registerSafeZone(S.dim, S.at, S.radius ?? 60);
}
registerSafeZone(RIFT, SITES.riftArrival.spot ?? V(0, 81, 0), 22);
registerSafeZone(ABYSS, SITES.abyssArrival.spot ?? V(0, 81, 0), 22);

// ---------------------------------------------------------------- fields found in scatter isles (drift crystals)
const FIELD_KEY = "vtx:r3:fields";
let fieldCache;
/** [{ k: kind, d: dim, x, y, z }] */
export function fields() {
  if (!fieldCache) {
    const raw = safe(() => world.getDynamicProperty(FIELD_KEY));
    fieldCache = (typeof raw === "string" && safe(() => JSON.parse(raw))) || [];
  }
  return fieldCache;
}
function addField(kind, dimId, loc) {
  const F = fields();
  if (F.some((f) => f.k === kind && f.d === dimId && Math.hypot(f.x - loc.x, f.z - loc.z) < 8)) return;
  F.push({ k: kind, d: dimId, x: Math.round(loc.x), y: Math.round(loc.y), z: Math.round(loc.z) });
  while (F.length > 96) F.shift();
  safe(() => world.setDynamicProperty(FIELD_KEY, JSON.stringify(F)));
}

function locations(dim, from, to, type) {
  const vol = safe(() => dim.getBlocks(new BlockVolume(from, to), { includeTypes: [type] }, true));
  const out = [];
  const it = vol && safe(() => vol.getBlockLocationIterator());
  if (it) for (const l of it) out.push(l);
  return out;
}

// ---------------------------------------------------------------- filling and settling placed tiles
onStructurePlaced((dim, struct, origin, rot) => {
  const M = META3[struct];
  if (M) {
    for (const c of M.chests ?? []) {
      const b = safe(() => dim.getBlock(V(c[0], c[1], c[2])));
      if (b) fillChest(b, c[3]);
    }
    for (const f of M.folk ?? []) spawnFolk(dim, f, TILE_SITE[struct]);
    return;
  }
  // a scatter isle (placed at any rotation): find its chests and drift crystals in the placed box
  const realm = dim.id === RIFT ? "rift" : dim.id === ABYSS ? "abyss" : undefined;
  const X = realm && SCATTER3[realm];
  if (!X || !(X.isles.includes(struct) || X.clouds.includes(struct))) return;
  const s = STRUCTS3[struct] ?? [32, 32, 32];
  const turned = rot === StructureRotation.Rotate90 || rot === StructureRotation.Rotate270;
  const to = V(origin.x + (turned ? s[2] : s[0]) - 1, origin.y + s[1] - 1, origin.z + (turned ? s[0] : s[2]) - 1);
  const table = X.chests[struct];
  if (table) for (const l of locations(dim, origin, to, "minecraft:chest")) {
    const b = safe(() => dim.getBlock(l));
    if (b) fillChest(b, table);
  }
  if (realm === "rift") {
    const pts = locations(dim, origin, to, `${NS}:drift_crystal`);
    if (pts.length) {
      const c = pts.reduce((a, l) => add(a, l), V(0, 0, 0));
      addField("drift", dim.id, mul(c, 1 / pts.length));
    }
  }
});

// ---------------------------------------------------------------- folk
const RIFTKIN = `${NS}:riftkin`, CINDERFOLK = `${NS}:cinderfolk`;
export const FOLK_TYPES = [RIFTKIN, CINDERFOLK];
const ROLES = {
  riftkin: { type: RIFTKIN, variant: "riftkin" },
  rift_elder: { type: RIFTKIN, variant: "elder", name: "§dElder Ilvaen" },
  rift_weaver: { type: RIFTKIN, variant: "weaver", name: "§5Weaver Oss" },
  rift_lanternkeeper: { type: RIFTKIN, variant: "lanternkeeper", name: "§bLanternkeeper Tiel" },
  cinderfolk: { type: CINDERFOLK, variant: "cinderfolk" },
  abyss_forgemother: { type: CINDERFOLK, variant: "forgemother", name: "§6Forgemother Hessk" },
  abyss_trader: { type: CINDERFOLK, variant: "cinderfolk", name: "§eTrader Brannoc" },
  abyss_quenchwarden: { type: CINDERFOLK, variant: "quenchwarden", name: "§3Quenchwarden Ilsa" },
  abyss_ashsmith: { type: CINDERFOLK, variant: "ashsmith", name: "§cAshsmith Doru" },
};
const roleOf = (e) => (safe(() => e.getTags()) ?? []).find((t) => t.startsWith("vtx_folk:"))?.slice(9);
function spawnFolk(dim, f, siteId) {
  const R = ROLES[f[3]];
  if (!R) return undefined;
  const e = safe(() => dim.spawnEntity(R.type, V(f[0] + 0.5, f[1], f[2] + 0.5)));
  if (!e) return undefined;
  safe(() => e.triggerEvent(`${NS}:variant_${R.variant}`));
  for (const t of ["vtx_resident", `vtx_folk:${f[3]}`, `vtx_home:${siteId}`]) safe(() => e.addTag(t));
  if (R.name) safe(() => { e.nameTag = R.name; });
  safe(() => e.setDynamicProperty("vtx:home", `${f[0]},${f[1]},${f[2]}`));
  particle(dim, `${NS}:rl_${dim.id === RIFT ? "rift" : "abyss"}_aura`, V(f[0] + 0.5, f[1] + 1, f[2] + 0.5));
  return e;
}
/** the folk each village should have: [x, y, z, role] */
function census(siteId) {
  return (SITE3[siteId]?.tiles ?? []).flatMap(([t]) => META3[t]?.folk ?? []);
}
const missingSince = new Map();   // `${site}|${role}` -> census passes it has been short
function keepFolk() {
  for (const S of Object.values(SITE3)) {
    if (S.kind !== "village") continue;
    const dim = safe(() => world.getDimension(S.dim));
    if (!dim) continue;
    const players = (safe(() => dim.getPlayers()) ?? []).filter((p) => valid(p));
    if (!players.some((p) => hdist(p.location, S.at) < 110) || !sitePlaced3(S.id)) continue;
    const folk = (safe(() => dim.getEntities({ tags: [`vtx_home:${S.id}`], location: S.at, maxDistance: 160 })) ?? []).filter((e) => valid(e));
    // wanderers and fallers go home
    for (const e of folk) {
      const far = hdist(e.location, S.at) > (S.radius ?? 60) + 6 || e.location.y < S.at.y - 16;
      if (!far) continue;
      const h = String(safe(() => e.getDynamicProperty("vtx:home")) ?? "").split(",").map(Number);
      const home = h.length === 3 && h.every(Number.isFinite) ? V(h[0] + 0.5, h[1], h[2] + 0.5) : S.at;
      safe(() => e.teleport(home));
    }
    // a census only while someone stands in the middle of town (everyone's chunks are loaded then)
    if (!players.some((p) => hdist(p.location, S.at) < 24)) continue;
    const want = census(S.id);
    const have = new Map();
    for (const e of folk) { const r = roleOf(e); have.set(r, (have.get(r) ?? 0) + 1); }
    const need = new Map();
    for (const f of want) need.set(f[3], (need.get(f[3]) ?? 0) + 1);
    for (const [role, n] of need) {
      const key = `${S.id}|${role}`;
      if ((have.get(role) ?? 0) >= n) { missingSince.delete(key); continue; }
      const k = (missingSince.get(key) ?? 0) + 1;
      missingSince.set(key, k);
      if (k < 3) continue;        // short three passes running: really gone
      const spot = want.filter((f) => f[3] === role)[have.get(role) ?? 0] ?? want.find((f) => f[3] === role);
      if (spot && !players.some((p) => hdist(p.location, P3(spot)) < 3)) spawnFolk(dim, spot, S.id);
      missingSince.delete(key);
      break;                      // one at a time
    }
  }
}
export function folkCount(siteId) {
  const S = SITE3[siteId];
  const dim = S && safe(() => world.getDimension(S.dim));
  return dim ? (safe(() => dim.getEntities({ tags: [`vtx_home:${siteId}`] })) ?? []).filter((e) => valid(e)).length : 0;
}

// ---------------------------------------------------------------- inventory and trades
function container(p) { return safe(() => p.getComponent("minecraft:inventory")?.container); }
function isCreative(p) { return safe(() => p.getGameMode()) === GameMode.Creative; }
function count(p, id) {
  const inv = container(p);
  let n = 0;
  if (inv) for (let i = 0; i < inv.size; i++) { const it = safe(() => inv.getItem(i)); if (it?.typeId === id) n += it.amount; }
  return n;
}
function take(p, id, n) {
  const inv = container(p);
  if (!inv) return;
  for (let i = 0; i < inv.size && n > 0; i++) {
    const it = safe(() => inv.getItem(i));
    if (it?.typeId !== id) continue;
    const k = Math.min(n, it.amount);
    n -= k;
    if (it.amount > k) { it.amount -= k; safe(() => inv.setItem(i, it)); } else safe(() => inv.setItem(i, undefined));
  }
}
export function give(p, id, n = 1) {
  const st = safe(() => new ItemStack(id, n));
  if (!st) return false;
  const left = safe(() => container(p)?.addItem(st));
  if (left) safe(() => p.dimension.spawnItem(left, p.location));
  return true;
}
function pay(p, cost) {
  if (isCreative(p)) return true;
  const missing = cost.filter(([id, n]) => count(p, id) < n);
  if (missing.length) {
    safe(() => p.sendMessage(`§7You still need: ${missing.map(([id, n, name]) => `§f${n - count(p, id)}x ${name}`).join("§7, ")}`));
    sound(p.dimension, "mob.villager.no", p.location, 1, 1);
    return false;
  }
  for (const [id, n] of cost) take(p, id, n);
  return true;
}
const costText = (c) => c.map(([, n, name]) => `${n} ${name}`).join(" + ");
const I = (n) => `${NS}:${n}`;
const C = {
  shard: [I("rift_shard"), "Rift Shard"], eye: [I("obelith_eye"), "Obelith Eye"], silk: [I("void_silk"), "Void Silk"],
  fang: [I("blink_fang"), "Blink Fang"], carapace: [I("shard_carapace"), "Shard Carapace"],
  ember: [I("ember_crystal"), "Ember Crystal"], slag: [I("slag_plate"), "Slag Plate"], gland: [I("scorch_gland"), "Scorch Gland"],
  dust: [I("pyre_dust"), "Pyre Dust"], ash: [I("ash_essence"), "Ash Essence"], bottle: ["minecraft:glass_bottle", "Glass Bottle"],
};
const cost = (...l) => l.map(([k, n]) => [C[k][0], n, C[k][1]]);
/** a trade button: [label, icon, handler] */
function trade(label, icon, price, goods, line, fx = "random.anvil_use") {
  return [`${label}\n§8${costText(price)}`, icon, (p) => {
    if (!pay(p, price)) return;
    for (const [id, n] of goods) give(p, id, n);
    sound(p.dimension, fx, p.location, 0.8, 1.2);
    safe(() => p.sendMessage(line));
  }];
}

async function show(p, form) {
  for (let i = 0; i < 4; i++) {
    const r = await form.show(p);
    if (r.canceled && r.cancelationReason === FormCancelationReason.UserBusy) {
      await new Promise((res) => system.runTimeout(() => res(undefined), 8));
      continue;
    }
    return r;
  }
  return undefined;
}
async function page(p, title, body, back) {
  const r = await show(p, new ActionFormData().title(`${UI}${title}`).body(body).button("§lBack"));
  if (r && !r.canceled && back) back();
}
function compass(dx, dz) {
  const names = ["south", "south-west", "west", "north-west", "north", "north-east", "east", "south-east"];
  return names[((Math.round(Math.atan2(-dx, dz) / (Math.PI / 4)) % 8) + 8) % 8];
}
function directions(p, label, loc) {
  const dx = loc.x - p.location.x, dz = loc.z - p.location.z;
  const d = Math.round(Math.hypot(dx, dz));
  const line = d < 24 ? `${label}§7 is right here.`
    : `${label}§7 lies §f${d}§7 blocks to the §f${compass(dx, dz)}§7 (§f${Math.floor(loc.x)}§7, §f${Math.floor(loc.z)}§7).`;
  safe(() => p.sendMessage(line));
  safe(() => p.onScreenDisplay.setActionBar(line));
}
const go = (label, icon, siteId, field = "at") => [label, icon, (p) => {
  const S = SITE3[siteId];
  const loc = S && (S[field] ? (Array.isArray(S[field]) ? P3(S[field]) : S[field]) : S.at);
  if (loc) directions(p, label.split("\n")[0], loc);
}];
const goSite = (label, icon, site) => [label, icon, (p) => directions(p, label.split("\n")[0], site.altar ?? site.spot ?? V(site.origin.x, site.origin.y, site.origin.z))];

// ---------------------------------------------------------------- the folk's words and wares
const RIFT_TALES = "§7Before the Hydra woke, the Rift was one land. We kept its lights. When the land broke, we "
  + "moved our houses onto the pieces and learned to walk the §bcurrents§7 between them.\n\n"
  + "§7The §dspires of Spirehold§7 were our city. The sentinels you see there now - the §dObeliths§7 - are not ours. "
  + "They watch for something, and we do not ask what.\n\n"
  + "§7Our grandmothers' ship, the §5Void Galleon§7, is still moored off Spirehold's sky dock. Its hold was never emptied.";
const RIFT_TIPS = "§b- §7A §bcurrent gate§7 is a round platform under a purple arch. Stand on its crying heart and "
  + "the current takes you to the next gate.\n"
  + "§b- §7A §bvent§7 of pale stone blows upward. Stand on it to rise; sneak to drift back down.\n"
  + "§b- §7Near §bdrift crystals§7 you weigh almost nothing. Jump - you will see.\n"
  + "§b- §7Blinkhounds hunt in packs and step through space. Keep your back to a wall.\n"
  + "§b- §7Shardbacks throw their back-shards before they charge. Strafe sideways.\n"
  + "§b- §7Leave the Driftrays alone and they leave you alone.";
const ABYSS_TALES = "§7We were miners, once, under a mountain that no longer exists. When the Caldera opened, "
  + "the mountain fell in and we fell with it - and found the fire would not burn us.\n\n"
  + "§7§6Dravkhar§7 was the forge-city of the old smith-lords. Its Slagbacks still guard the halls though the smiths "
  + "are long gone, and its vaults are still full.\n\n"
  + "§7Out on the §cMolten Sea§7 lies the dreadnought they built to sail the lava. It never sailed. "
  + "The runes along the shore raise §8obsidian bridges§7 - step on one and keep walking.";
const ABYSS_TIPS = "§6- §7Pads of glowing vent stone are §6geysers§7. They rumble, then throw you - the ones with a "
  + "beacon of ember lanterns throw you all the way to the next town.\n"
  + "§6- §7When the sky goes brown, an §8ash storm§7 is coming. Out in it you heat up: get under a roof, into water, "
  + "or drink a §bQuench Tonic§7.\n"
  + "§6- §7Ash Shades only walk in the storm. When it passes, so do they.\n"
  + "§6- §7Fall in the lava and the Abyss may spit you back out - once. Don't count on twice.\n"
  + "§6- §7A Slagback's slam knocks you flat. Back off when its back glows.";

const FOLK = {
  riftkin: {
    title: "§lRiftkin", sound: "vorthanax.riftkin",
    body: () => "§7\"The lanterns hold, the ward hums. Stay a while, walker - nothing hungry comes inside the ring.\"",
    options: [
      ["§5Tales of the Rift\n§8how the land broke", ITEM_ICON("rift_shard"), (p, back) => page(p, "§lTales of the Rift", RIFT_TALES, back)],
      ["§5Walking the Rift\n§8advice", ITEM_ICON("void_silk"), (p, back) => page(p, "§lWalking the Rift", RIFT_TIPS, back)],
      trade("§dRiftfruit", ITEM_ICON("riftfruit"), cost(["shard", 6]), [[I("riftfruit"), 2]],
        "§d\"Picked this morning, on the far side of the sky.\" §7- you receive §d2 Riftfruit§7.", "random.pop"),
    ],
  },
  rift_elder: {
    title: "§lElder Ilvaen", sound: "vorthanax.riftkin",
    body: () => "§7\"You came through the Hydra's gate and you still have all your fingers. Good. Sit.\"\n\n"
      + "§7\"Three things are worth your time in the Rift: the city of §dSpirehold§7 to the west, the §5Void Galleon§7 "
      + "moored off its sky dock, and the §5Throne§7 where the Hydra sleeps. The first two have treasure. "
      + "The third has teeth.\"",
    options: [
      go("§dSpirehold\n§8the spire city", ITEM_ICON("obelith_eye"), "spirehold"),
      go("§5The Void Galleon\n§8a ship with a full hold", ITEM_ICON("void_silk"), "rift_galleon", "deck"),
      goSite("§5The Throne of Vorthanax\n§8the Hydra's arena", ITEM_ICON("rift_key"), SITES.riftThrone),
      trade("§dWard Charm", "textures/items/totem", cost(["eye", 2], ["shard", 16]), [["minecraft:totem_of_undying", 1]],
        "§d\"It kept my mother alive through the Breaking. Keep it close.\" §7- you receive a §eTotem of Undying§7."),
      ["§5Tales of the Rift\n§8how the land broke", ITEM_ICON("rift_shard"), (p, back) => page(p, "§lTales of the Rift", RIFT_TALES, back)],
    ],
  },
  rift_weaver: {
    title: "§lWeaver Oss", sound: "vorthanax.riftkin",
    body: () => "§7\"Driftray silk. Light as a thought, strong as a promise. Bring me the raw threads and I'll "
      + "weave you something useful.\"",
    options: [
      trade("§5Sail-cloth", "textures/items/phantom_membrane", cost(["silk", 4], ["shard", 2]), [["minecraft:phantom_membrane", 3]],
        "§5\"Mend your wings with it.\" §7- you receive §f3 Phantom Membrane§7.", "dig.cloth"),
      trade("§5Silk leads", "textures/items/lead", cost(["silk", 2]), [["minecraft:lead", 2]],
        "§5\"For the beasts that would rather float away.\" §7- you receive §f2 Leads§7.", "dig.cloth"),
      trade("§5Carapace satchel", "textures/items/shulker_shell", cost(["carapace", 4], ["silk", 3]), [["minecraft:shulker_shell", 1]],
        "§5\"A Shardback's back-plate, lined with silk.\" §7- you receive a §fShulker Shell§7."),
      ["§5Walking the Rift\n§8advice", ITEM_ICON("void_silk"), (p, back) => page(p, "§lWalking the Rift", RIFT_TIPS, back)],
    ],
  },
  rift_lanternkeeper: {
    title: "§lLanternkeeper Tiel", sound: "vorthanax.riftkin",
    body: () => "§7\"Every lantern in Veilhaven is mine to keep lit. And every vent - who do you think lays the stones "
      + "that blow you up into the sky?\"",
    options: [
      trade("§bVoid Lanterns", ITEM_ICON("rift_shard"), cost(["shard", 4]), [[I("void_lantern"), 4]],
        "§b\"They never go out. Mostly.\" §7- you receive §b4 Void Lanterns§7.", "random.orb"),
      trade("§bUpdraft Vent", ITEM_ICON("rift_shard"), cost(["shard", 12], ["eye", 1]), [[I("updraft_vent"), 1]],
        "§b\"Lay it anywhere. Stand on it. Up you go.\" §7- you receive an §bUpdraft Vent§7.", "random.orb"),
      trade("§bPearls", "textures/items/ender_pearl", cost(["fang", 3], ["shard", 2]), [["minecraft:ender_pearl", 3]],
        "§b\"A Blinkhound's fang remembers how to jump.\" §7- you receive §f3 Ender Pearls§7.", "mob.endermen.portal"),
      ["§5Walking the Rift\n§8advice", ITEM_ICON("void_silk"), (p, back) => page(p, "§lWalking the Rift", RIFT_TIPS, back)],
    ],
  },
  cinderfolk: {
    title: "§lCinderfolk", sound: "vorthanax.cinderfolk",
    body: () => "§7\"Mind the troughs, they're hotter than they look. Everything here is hotter than it looks.\"",
    options: [
      ["§6Tales of the Abyss\n§8how we came here", ITEM_ICON("ember_crystal"), (p, back) => page(p, "§lTales of the Abyss", ABYSS_TALES, back)],
      ["§6Living in the Abyss\n§8advice", ITEM_ICON("quench_tonic"), (p, back) => page(p, "§lLiving in the Abyss", ABYSS_TIPS, back)],
      trade("§6Ash-baked potatoes", "textures/items/potato_baked", cost(["ember", 2]), [["minecraft:baked_potato", 4]],
        "§6\"Cooked in the forge. Don't ask which one.\" §7- you receive §f4 Baked Potatoes§7.", "random.pop"),
    ],
  },
  abyss_forgemother: {
    title: "§lForgemother Hessk", sound: "vorthanax.cinderfolk",
    body: () => "§7\"So the Rift sent us another one. Good - the Abyss eats the weak and you look chewy.\"\n\n"
      + "§7\"East and south lies §6Dravkhar§7, the forge-city. North past the shore, the §cMolten Sea§7 and its "
      + "dreadnought. And at the heart of the Abyss, the §6Caldera§7 - where Pyrathrax keeps the old fire.\"",
    options: [
      go("§6Dravkhar\n§8the forge-fortress", ITEM_ICON("slag_plate"), "dravkhar"),
      go("§cThe Molten Sea\n§8and its dreadnought", ITEM_ICON("scorch_gland"), "molten_sea"),
      goSite("§6The Caldera\n§8Pyrathrax's arena", ITEM_ICON("cinder_key"), SITES.abyssCaldera),
      trade("§6Upgrade Template", "textures/items/netherite_upgrade_smithing_template", cost(["slag", 8], ["ash", 2], ["ember", 6]),
        [["minecraft:netherite_upgrade_smithing_template", 1]],
        "§6\"The old smith-lords' pattern. Don't waste it.\" §7- you receive a §fNetherite Upgrade§7 template."),
      ["§6Tales of the Abyss\n§8how we came here", ITEM_ICON("ember_crystal"), (p, back) => page(p, "§lTales of the Abyss", ABYSS_TALES, back)],
    ],
  },
  abyss_trader: {
    title: "§lTrader Brannoc", sound: "vorthanax.cinderfolk",
    body: () => "§7\"Everything's for sale. Some of it's even mine.\"",
    options: [
      trade("§eBlasting powder", "textures/items/gunpowder", cost(["dust", 3]), [["minecraft:gunpowder", 6]],
        "§e\"Pyre dust and saltpetre. Keep it away from the forges.\" §7- you receive §f6 Gunpowder§7.", "random.pop"),
      trade("§eQuartz", "textures/items/quartz", cost(["ember", 4]), [["minecraft:quartz", 8]],
        "§e\"Fresh from the lava-mines.\" §7- you receive §f8 Nether Quartz§7.", "random.pop"),
      trade("§eQuench Tonics", ITEM_ICON("quench_tonic"), cost(["gland", 2], ["ember", 2]), [[I("quench_tonic"), 2]],
        "§e\"Two for the road.\" §7- you receive §b2 Quench Tonics§7.", "random.bottle"),
    ],
  },
  abyss_quenchwarden: {
    title: "§lQuenchwarden Ilsa", sound: "vorthanax.cinderfolk",
    body: () => "§7\"The well is the only cold thing for a thousand blocks. I keep it that way.\"\n\n"
      + "§7\"When the §8ash storms§7 come, step under a roof, stand in water, or drink one of my tonics. "
      + "Heat won't kill you - but it will make you wish it had.\"",
    options: [
      trade("§bQuench Tonic", ITEM_ICON("quench_tonic"), cost(["gland", 1], ["bottle", 1]), [[I("quench_tonic"), 1]],
        "§b\"Drink it when the sky turns brown.\" §7- you receive a §bQuench Tonic§7.", "random.bottle"),
      ["§bA cup from the well\n§8once a day, free", ITEM_ICON("quench_tonic"), (p) => {
        const day = safe(() => world.getDay()) ?? 0;
        if (safe(() => p.getDynamicProperty("vtx:r3:well")) === day) {
          safe(() => p.sendMessage("§b\"One a day, walker. Come back tomorrow.\""));
          return;
        }
        safe(() => p.setDynamicProperty("vtx:r3:well", day));
        give(p, I("quench_tonic"), 1);
        sound(p.dimension, "random.bottle", p.location, 0.8, 1);
        safe(() => p.sendMessage("§b\"On the house.\" §7- you receive a §bQuench Tonic§7."));
      }],
      ["§6Living in the Abyss\n§8advice", ITEM_ICON("quench_tonic"), (p, back) => page(p, "§lLiving in the Abyss", ABYSS_TIPS, back)],
    ],
  },
  abyss_ashsmith: {
    title: "§lAshsmith Doru", sound: "vorthanax.cinderfolk",
    body: () => "§7\"Bring me slag and ash and I'll put an edge back on anything you carry.\"",
    options: [
      [`§cMend held item\n§8${costText(cost(["slag", 3], ["ash", 1]))}`, "textures/items/iron_pickaxe", (p) => mendHeld(p)],
      trade("§cEmber Lanterns", ITEM_ICON("ember_crystal"), cost(["ember", 3]), [[I("ember_lantern"), 4]],
        "§c\"Cinder-glass and a spark.\" §7- you receive §64 Ember Lanterns§7.", "random.orb"),
      trade("§cFire charges", "textures/items/fireball", cost(["dust", 2], ["ember", 1]), [["minecraft:fire_charge", 4]],
        "§c\"Light the forge, light your enemies.\" §7- you receive §f4 Fire Charges§7."),
    ],
  },
};
function mendHeld(p) {
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  const it = eq && safe(() => eq.getEquipment(EquipmentSlot.Mainhand));
  const dur = it && safe(() => it.getComponent("minecraft:durability"));
  if (!it || !dur) { safe(() => p.sendMessage("§c\"Hold the thing you want mended, walker.\"")); return; }
  if (!dur.damage) { safe(() => p.sendMessage("§c\"That's already as good as it gets.\"")); return; }
  if (!pay(p, cost(["slag", 3], ["ash", 1]))) return;
  safe(() => { dur.damage = 0; });
  safe(() => eq.setEquipment(EquipmentSlot.Mainhand, it));
  sound(p.dimension, "random.anvil_use", p.location, 0.9, 0.9);
  particle(p.dimension, `${NS}:rl_abyss_sparks`, add(p.location, V(0, 1.2, 0)));
  safe(() => p.sendMessage("§c\"Good as new. Better, maybe.\" §7- your item is mended."));
}

async function talk(p, npc, role) {
  const F = FOLK[role];
  if (!F || !valid(p)) return;
  const f = new ActionFormData().title(`${UI}${F.title}`).body(F.body(p));
  for (const [label, icon] of F.options) f.button(label, icon);
  f.button("§lFarewell");
  const r = await show(p, f);
  if (!r || r.canceled || r.selection === undefined || r.selection >= F.options.length) return;
  F.options[r.selection][2](p, () => talk(p, npc, role));
}
world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
  const t = ev.target;
  if (!FOLK_TYPES.includes(t?.typeId)) return;
  const role = roleOf(t) ?? (t.typeId === RIFTKIN ? "riftkin" : "cinderfolk");
  if (!FOLK[role]) return;
  ev.cancel = true;
  const p = ev.player;
  system.run(() => {
    if (valid(t)) {
      safe(() => t.setProperty(`${NS}:act`, 1));
      system.runTimeout(() => { if (valid(t)) safe(() => t.setProperty(`${NS}:act`, 0)); }, 30);
      sound(t.dimension, FOLK[role].sound, t.location, 1, rand(0.9, 1.1));
      particle(t.dimension, `${NS}:rl_${t.typeId === RIFTKIN ? "rift" : "abyss"}_aura`, add(t.location, V(0, 1.6, 0)));
    }
    talk(p, t, role).catch(() => { });
  });
});

// ---------------------------------------------------------------- rides: ender currents and geyser catapults
// A ride carries a player along a quadratic curve a -> b (control point c) at `speed` blocks a tick. Every tick the
// script sends the whole velocity toward the next point of the curve (Bedrock players take applyKnockback as their
// new motion), so a late push is corrected by the next one. Slow falling is kept on, fall damage is cancelled until
// the player lands, and if the site at the far end is not built yet the ride holds near its end - and turns back
// after 15 s rather than drop anyone into the void. A player pushed off the curve (a wall) is set back on it.
const rides = new Map();      // player id -> ride
const guarded = new Map();    // player id -> tick until which fall damage is cancelled
export function protectFall(p, ticks) { guarded.set(p.id, Math.max(guarded.get(p.id) ?? 0, system.currentTick + ticks)); }
export function riding(p) { return rides.has(p.id); }
const bez = (a, c, b, u) => add(add(mul(a, (1 - u) * (1 - u)), mul(c, 2 * u * (1 - u))), mul(b, u * u));
/** start a ride: { a, b, lift (control height over the midpoint), speed, kind, site (built before arriving), fx(p, pos, u), land(p) } */
export function startRide(p, o) {
  const a = o.a ?? V(p.location.x, p.location.y, p.location.z);
  const mid = mul(add(a, o.b), 0.5);
  const c = add(mid, V(0, o.lift ?? 16, 0));
  let L = 0, prev = a;
  for (let i = 1; i <= 24; i++) { const q = bez(a, c, o.b, i / 24); L += len(sub(q, prev)); prev = q; }
  const R = { ...o, a, c, ticks: Math.max(10, Math.ceil(L / (o.speed ?? 1))), t: 0, hold: 0, off: 0 };
  rides.set(p.id, R);
  if (o.site && !sitePlaced3(o.site)) prepareSite(p.dimension.id, o.b);
  protectFall(p, R.ticks + 200);
  safe(() => p.addEffect("slow_falling", 60, { amplifier: 0, showParticles: false }));
  return R;
}
function rideTick(p, R) {
  R.t++;
  const ease = (x) => x * x * (3 - 2 * x);
  let u = ease(Math.min(1, R.t / R.ticks));
  const waiting = R.site && !sitePlaced3(R.site);
  if (waiting && u > 0.82) {
    R.t--; u = 0.82; R.hold++;
    if (R.hold === 1) safe(() => p.onScreenDisplay.setActionBar("§7The way ahead is still forming..."));
    if (R.hold > 300) {         // the far end never came: go back where we started
      rides.delete(p.id);
      startRide(p, { ...R, a: undefined, b: R.a, site: undefined, lift: (R.lift ?? 16) * 0.5 });
      return;
    }
  }
  const next = bez(R.a, R.c, R.b, ease(Math.min(1, (R.t + 1) / R.ticks)));
  const pos = p.location;
  let v = sub(next, pos);
  const off = len(sub(bez(R.a, R.c, R.b, u), pos));
  R.off = off > 6 ? R.off + 1 : 0;
  if (R.off > 10) { safe(() => p.teleport(bez(R.a, R.c, R.b, u), { keepVelocity: false })); R.off = 0; v = sub(next, bez(R.a, R.c, R.b, u)); }
  const m = len(v), MAX = (R.speed ?? 1) * 2.2;
  if (m > MAX) v = mul(v, MAX / m);
  safe(() => p.applyKnockback({ x: v.x, z: v.z }, v.y));
  if (R.t % 20 === 0) safe(() => p.addEffect("slow_falling", 60, { amplifier: 0, showParticles: false }));
  if (R.fx) safe(() => R.fx(p, pos, u, R));
  if (u >= 1 && !waiting) {
    rides.delete(p.id);
    safe(() => p.applyKnockback({ x: 0, z: 0 }, 0));
    safe(() => p.addEffect("slow_falling", 40, { amplifier: 0, showParticles: false }));
    protectFall(p, 120);
    if (R.land) safe(() => R.land(p, R));
  }
}
system.runInterval(() => {
  for (const [id, R] of [...rides]) {
    const p = safe(() => world.getEntity(id));
    if (!valid(p)) { rides.delete(id); continue; }
    try { rideTick(p, R); } catch (_) { rides.delete(id); }
  }
}, 1);
world.beforeEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  if (ev.damageSource.cause !== EntityDamageCause.fall || e.typeId !== "minecraft:player") return;
  if (rides.has(e.id) || (guarded.get(e.id) ?? 0) >= system.currentTick) ev.cancel = true;
});
world.afterEvents.playerLeave.subscribe((ev) => { rides.delete(ev.playerId); guarded.delete(ev.playerId); });

// ---------------------------------------------------------------- realm-mob tempo
// The shared spawner tries every 4 s per player. The Rift's and the Abyss's creatures only get every other try or
// so: tempo() switches their weights on and off at random, so they come in ones and twos with quiet spells between.
export function tempo(entries, duty, gate = (_m) => true) {
  for (const m of entries) m.base = m.weight;
  system.runInterval(() => {
    const open = Math.random() < duty;
    for (const m of entries) m.weight = open && gate(m) ? m.base : 0;
  }, 80);
}

// ---------------------------------------------------------------- creature helpers (rift_life.js, abyss_life.js)
/** a player this creature may go after: the nearest one in survival or adventure within r (and, with `sight`, in
 *  plain view of `from`). Nobody inside a kaiju arena: that fight belongs to the kaiju. */
export function preyOf(e, r, sight = false) {
  const dim = e.dimension, from = add(e.location, V(0, 1, 0));
  let best, bd = r;
  for (const p of safe(() => dim.getPlayers({ location: e.location, maxDistance: r })) ?? []) {
    if (!valid(p)) continue;
    const gm = safe(() => p.getGameMode());
    if (gm === GameMode.Creative || gm === GameMode.Spectator) continue;
    if (inArena(dim.id, p.location)) continue;
    const d = len(sub(p.location, e.location));
    if (d >= bd) continue;
    if (sight && !clearLine(dim, from, add(p.location, V(0, 1.2, 0)))) continue;
    best = p; bd = d;
  }
  return best;
}
export function clearLine(dim, a, b) {
  const d = sub(b, a), L = len(d);
  if (L < 0.5) return true;
  const hit = safe(() => dim.getBlockFromRay(a, mul(d, 1 / L), { maxDistance: L, includeLiquidBlocks: false, includePassableBlocks: false }));
  return !hit;
}
/** play the creature's attack (1) or special (2) animation for `ticks` */
export function act(e, k, ticks = 12) {
  safe(() => e.setProperty(`${NS}:act`, k));
  system.runTimeout(() => { if (valid(e) && safe(() => e.getProperty(`${NS}:act`)) === k) safe(() => e.setProperty(`${NS}:act`, 0)); }, ticks);
}
/** script projectiles: o = { dim, pos, vel, gravity, life, radius, owner, homing (entity), turn, trail: [[id, every]],
 *  hit(target, pos), land(pos) } - they stop at the first solid block or creature-free player hit */
const shots = [];
export function shoot(o) { shots.push({ t: 0, gravity: 0, life: 40, radius: 0.9, trail: [], ...o, pos: { ...o.pos }, vel: { ...o.vel } }); }
function shotTick() {
  for (let i = shots.length - 1; i >= 0; i--) {
    const S = shots[i];
    S.t++;
    let done = S.t > S.life;
    if (!done && S.homing && valid(S.homing)) {
      const want = mul(norm3(sub(add(S.homing.location, V(0, 1.1, 0)), S.pos)), len(S.vel));
      S.vel = add(mul(S.vel, 1 - (S.turn ?? 0.1)), mul(want, S.turn ?? 0.1));
    }
    S.vel = V(S.vel.x, S.vel.y - S.gravity, S.vel.z);
    const steps = Math.max(1, Math.ceil(len(S.vel) / 0.5));
    for (let k = 0; k < steps && !done; k++) {
      S.pos = add(S.pos, mul(S.vel, 1 / steps));
      const b = safe(() => S.dim.getBlock(S.pos));
      if (b && !b.isAir && !b.isLiquid) { done = true; if (S.land) safe(() => S.land(S.pos)); break; }
      for (const p of safe(() => S.dim.getPlayers({ location: S.pos, maxDistance: S.radius + 1.2 })) ?? []) {
        if (!valid(p) || Math.abs(p.location.y + 0.9 - S.pos.y) > S.radius + 1.0) continue;
        if (Math.hypot(p.location.x - S.pos.x, p.location.z - S.pos.z) > S.radius + 0.35) continue;
        done = true;
        if (S.hit) safe(() => S.hit(p, S.pos));
        break;
      }
    }
    if (!done) for (const [id, every] of S.trail) if (S.t % every === 0) particle(S.dim, id, S.pos);
    if (done) shots.splice(i, 1);
  }
}
const norm3 = (v) => { const L = len(v); return L > 1e-6 ? mul(v, 1 / L) : V(0, 0, 0); };
system.runInterval(() => { try { shotTick(); } catch (_) { shots.length = 0; } }, 1);
export function shotCount() { return shots.length; }

/** a site's standing guard: `type` at each post, topped up (at most every five minutes) while a player is near */
const garrisons = [];
export function garrison(siteId, type, posts) { garrisons.push({ siteId, type, posts, last: -1e9 }); }
function keepGarrisons() {
  for (const G of garrisons) {
    const S = SITE3[G.siteId];
    const dim = S && safe(() => world.getDimension(S.dim));
    if (!dim || !sitePlaced3(G.siteId)) continue;
    const players = (safe(() => dim.getPlayers({ location: S.at, maxDistance: 64 })) ?? []).filter((p) => valid(p));
    if (!players.length || system.currentTick - G.last < 6000) continue;
    const have = (safe(() => dim.getEntities({ tags: [`vtx_garrison:${G.siteId}`], location: S.at, maxDistance: 140 })) ?? []).filter((e) => valid(e)).length;
    let n = G.posts.length - have;
    if (n <= 0) continue;
    G.last = system.currentTick;
    for (const post of G.posts) {
      if (n <= 0) break;
      const at = V(post[0] + 0.5, post[1], post[2] + 0.5);
      if (players.some((p) => len(sub(p.location, at)) < 12)) continue;
      const e = safe(() => dim.spawnEntity(G.type, at));
      if (!e) continue;
      safe(() => e.addTag("vtx_realm_mob"));
      safe(() => e.addTag(`vtx_garrison:${G.siteId}`));
      particle(dim, `${NS}:rl_${S.realm}_flash`, add(at, V(0, 1, 0)));
      n--;
    }
  }
}
system.runInterval(() => { try { keepGarrisons(); } catch (_) { } }, 200);

/** the village wards: a hostile realm creature that wanders inside is shoved back out with a pulse of light (one
 *  found deep inside is unmade) */
function wards() {
  for (const S of Object.values(SITE3)) {
    if (S.kind !== "village") continue;
    const dim = safe(() => world.getDimension(S.dim));
    if (!dim || !(safe(() => dim.getPlayers({ location: S.at, maxDistance: 140 })) ?? []).length) continue;
    const r = S.radius ?? 60;
    for (const e of safe(() => dim.getEntities({ families: ["vtx_realm_hostile"], location: S.at, maxDistance: r + 24 })) ?? []) {
      if (!valid(e) || hdist(e.location, S.at) > r) continue;
      const out = norm3(V(e.location.x - S.at.x, 0, e.location.z - S.at.z));
      safe(() => e.applyKnockback({ x: out.x * 1.6, z: out.z * 1.6 }, 0.45));
      particle(dim, `${NS}:rl_${S.realm}_ring_air`, add(e.location, V(0, 1, 0)));
      particle(dim, `${NS}:rl_${S.realm}_sparks`, add(e.location, V(0, 1, 0)));
      if (hdist(e.location, S.at) < r - 12) {          // deep inside: the ward unmakes it
        particle(dim, `${NS}:rl_${S.realm}_flash`, add(e.location, V(0, 1, 0)));
        safe(() => e.remove());
      }
    }
  }
}
system.runInterval(() => { try { wards(); } catch (_) { } }, 40);

// ---------------------------------------------------------------- structure ambience (near players only)
function ambience() {
  for (const S of Object.values(SITE3)) {
    const dim = safe(() => world.getDimension(S.dim));
    const near = dim && (safe(() => dim.getPlayers()) ?? []).some((p) => valid(p) && hdist(p.location, S.at) < 120);
    if (!near) continue;
    const r = S.realm;
    if (S.ward && Math.random() < 0.5) {
      const w = P3(S.ward);
      particle(dim, `${NS}:rl_${r}_ward`, w);
      particle(dim, `${NS}:rl_${r === "rift" ? "rift_motes" : "embers"}`, add(w, V(0, 3, 0)));
      if (Math.random() < 0.3) sound(dim, "vorthanax.ward", w, 0.5, rand(0.9, 1.1));
    }
    for (const v of S.vents ?? []) {
      const loc = V(v[0] + 0.5, v[1] - 0.4, v[2] + 0.5);
      if (v[3] === "u") { particle(dim, `${NS}:rl_updraft`, loc); particle(dim, `${NS}:rl_updraft_motes`, loc); }
      else if (Math.random() < 0.5) particle(dim, `${NS}:rl_embers`, loc);
    }
  }
}
system.runInterval(() => { try { ambience(); } catch (_) { } }, 30);
system.runInterval(() => { try { keepFolk(); } catch (_) { } }, 100);

// ---------------------------------------------------------------- codex
const S3 = (id) => SITE3[id];
const where = (id, field) => { const S = S3(id); const v = S && (S[field] ? P3(S[field]) : S.at); return v ? at3(v) : "?"; };
registerCodexPage("realms", { id: "realms:rift", title: "The Shattered Rift", icon: ITEM_ICON("rift_key"), order: 0, body: () =>
  "§7Floating isles of voidstone and riftwood under a violet sky, where the Ender Hydra was born. "
  + "§bRift Crystal§7 clusters break into 2-4 Rift Shards, §6Ember Crystal Ore§7 into 1-3 Ember Crystals, and one "
  + "Riftwood Leaves block in eight drops a §dRiftfruit§7 (Regeneration II for 10 s, Slow Falling for 20 s).\n\n"
  + `§f§lArrival isles§r§7 around ${at3(SITES.riftArrival.spot)} - the gateway leads home; current gates east and west, `
  + "an updraft north to the Skyward isle, a drift field to the north-east.\n"
  + `§f§lVeilhaven§r§7 (Riftkin village, safe) around ${where("veilhaven", "centre")}.\n`
  + `§f§lSpirehold§r§7 (spire city) around ${where("spirehold", "centre")}.\n`
  + `§f§lThe Void Galleon§r§7 around ${where("rift_galleon", "deck")}, off Spirehold's sky dock.\n`
  + `§f§lThrone of Vorthanax§r§7 around ${at3(SITES.riftThrone.altar)}.\n\n`
  + "§7Endermen are welcome here; vanilla monsters are kept out. The Rift's own creatures are not.\n\n"
  + "§d§lRift Key§r\n" + recipeText(`${NS}:rift_key`) });
registerCodexPage("realms", { id: "realms:rift_ways", title: "Rift: Currents, Vents, Drift", icon: ITEM_ICON("void_silk"), order: 0.1, body: () =>
  "§b§lEnder currents.§r §7A current gate is a round platform under a purple arch with a crying-obsidian heart. "
  + "Stand on the heart for a moment and the current carries you to the gate at the other end:\n"
  + "§f- §7Arrival (east) <-> Veilhaven\n§f- §7Arrival (west) <-> Spirehold\n§f- §7Spirehold's sky dock <-> the Void Galleon\n"
  + "§7If the far side is still being built, the current waits for it; it never drops you.\n\n"
  + "§b§lUpdraft vents.§r §7Pale stone pads that blow upward: stand on one to rise (the spires' lift shafts, the "
  + "Skyward isle, the galleon's hold). Sneak to sink. You never take fall damage from an updraft.\n\n"
  + "§b§lDrift fields.§r §7Around clusters of drift crystals you weigh almost nothing: high jumps, slow falls.\n\n"
  + "§7Lanternkeeper Tiel of Veilhaven sells Updraft Vents: they work wherever you lay them." });
registerCodexPage("realms", { id: "realms:rift_beasts", title: "Rift: Creatures", icon: ITEM_ICON("shard_carapace"), order: 0.2, body: () =>
  "§7The Rift's creatures come in ones and twos, never inside Veilhaven, on the arrival plaza or in the Throne.\n\n"
  + "§d§lShardback§r §7- a crystal-backed brute. Throws a fan of back-shards, then charges. §8Drops Shard Carapace.\n"
  + "§d§lBlinkhound§r §7- hunts in packs of two or three and blinks behind you. §8Drops Blink Fangs.\n"
  + "§d§lDriftray§r §7- a gliding void-manta. Harmless unless struck; then it dives. §8Drops Void Silk.\n"
  + "§d§lObelith§r §7- a floating sentinel that guards Spirehold and fires slowing void bolts. §8Drops Obelith Eyes.\n\n"
  + "§7Carapace + Obelith Eye make Shulker Shells; Blink Fangs make Ender Pearls; Void Silk makes Phantom Membrane." });
registerCodexPage("realms", { id: "realms:abyss", title: "The Ember Abyss", icon: ITEM_ICON("cinder_key"), order: 1, body: () =>
  "§7Basalt plateaus and cinder isles over a burning void, the forge of the Caldera Hydra. Ember Crystal clusters "
  + "break into 2-4 Ember Crystals.\n\n"
  + `§f§lArrival plateau§r§7 around ${at3(SITES.abyssArrival.spot)} - its cinder gateway leads back to the Rift portal you came through. `
  + "Geyser catapults west (Kilnreach) and south (Dravkhar); a geyser up to the Ashcrown mesa.\n"
  + `§f§lKilnreach§r§7 (Cinderfolk village, safe) around ${where("kilnreach", "centre")}.\n`
  + `§f§lDravkhar§r§7 (forge-fortress) around ${where("dravkhar", "centre")}.\n`
  + `§f§lThe Molten Sea§r§7 and its dreadnought around ${where("molten_sea", "centre")}.\n`
  + `§f§lThe Caldera§r§7 around ${at3(SITES.abyssCaldera.altar)}: Pyrathrax.\n`
  + `§f§lThe Colossus Pit§r§7 around ${at3(SITES.colossusPit.altar)}: Gorgauth.\n\n`
  + "§6§lCinder Key§r §7(raises its gateway only inside the Shattered Rift)\n" + recipeText(`${NS}:cinder_key`) });
registerCodexPage("realms", { id: "realms:abyss_ways", title: "Abyss: Geysers, Bridges, Storms", icon: ITEM_ICON("quench_tonic"), order: 1.1, body: () =>
  "§6§lGeysers.§r §7Pads of glowing vent stone. Step on one: it rumbles for a moment, then erupts and throws you "
  + "straight up (the towers of Dravkhar, the dreadnought's shaft). §6Catapults§7 - pads ringed with ember lanterns - "
  + "throw you in a long arc to another catapult:\n"
  + "§f- §7Arrival (west) <-> Kilnreach\n§f- §7Arrival (south) <-> Dravkhar\n§f- §7Kilnreach (north) <-> the Molten Sea\n"
  + "§f- §7Arrival (east) -> the Ashcrown mesa\n§7Sneak to stay put. No fall damage on landing.\n\n"
  + "§8§lObsidian bridges.§r §7Step on a bridge rune by the Molten Sea and an obsidian bridge grows to the rune on the "
  + "far shore. It cools back into the lava a minute later - but never while anyone is standing on it.\n\n"
  + "§8§lAsh storms.§r §7Every few minutes the sky turns brown. Out in the open you heat up (the bar above your hotbar): "
  + "at high heat you slow and weaken, and at full heat it hurts - though it never kills. Get under a roof, stand in "
  + "water, or drink a §bQuench Tonic§7 (cool for three minutes). Ash Shades walk only in the storm.\n\n"
  + "§c§lLava.§r §7Fall into lava and the Abyss heaves you back out to where you last stood - once every 90 s." });
registerCodexPage("realms", { id: "realms:abyss_beasts", title: "Abyss: Creatures", icon: ITEM_ICON("slag_plate"), order: 1.2, body: () =>
  "§7The Abyss's creatures come in ones and twos, never inside Kilnreach, on the arrival plaza or in an arena.\n\n"
  + "§6§lSlagback§r §7- a slow slag brute that guards Dravkhar. Its slam knocks everything flat. §8Drops Slag Plates.\n"
  + "§6§lScorch Skink§r §7- a quick lava lizard that spits fire. §8Drops Scorch Glands.\n"
  + "§6§lPyremoth§r §7- drops burning dust from above. §8Drops Pyre Dust.\n"
  + "§6§lAsh Shade§r §7- walks only in ash storms; its touch heats you. §8Drops Ash Essence.\n\n"
  + "§7Slag Plates + Gold make Netherite Scrap; Scorch Glands make Quench Tonics and Magma Cream; "
  + "Pyre Dust makes Fire Charges and Blaze Powder; Ash Essence makes Bottles o' Enchanting." });
registerCodexPage("folk", { id: "folk:riftkin", title: "Veilhaven's Riftkin", icon: ITEM_ICON("void_silk"), body: () =>
  `§7The Riftkin's village of Veilhaven lies around ${where("veilhaven", "centre")}. Nothing hostile spawns inside its ward.\n\n`
  + "§dElder Ilvaen§7 - directions to Spirehold, the Galleon and the Throne; a Ward Charm (Totem of Undying).\n"
  + "§5Weaver Oss§7 - Void Silk into Phantom Membrane, leads and Shulker Shells.\n"
  + "§bLanternkeeper Tiel§7 - Void Lanterns, Ender Pearls and Updraft Vents.\n"
  + "§7Any Riftkin - tales, advice and Riftfruit." });
registerCodexPage("folk", { id: "folk:cinderfolk", title: "Kilnreach's Cinderfolk", icon: ITEM_ICON("slag_plate"), body: () =>
  `§7The Cinderfolk's village of Kilnreach lies around ${where("kilnreach", "centre")}. Nothing hostile spawns inside it.\n\n`
  + "§6Forgemother Hessk§7 - directions to Dravkhar, the Molten Sea and the Caldera; Netherite Upgrade templates.\n"
  + "§eTrader Brannoc§7 - gunpowder, quartz and Quench Tonics.\n"
  + "§3Quenchwarden Ilsa§7 - Quench Tonics (one free a day) and storm advice. Her well cools you.\n"
  + "§cAshsmith Doru§7 - mends the item in your hand; Ember Lanterns and Fire Charges.\n"
  + "§7Any Cinderfolk - tales, advice and food." });
