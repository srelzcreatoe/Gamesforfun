// REALM FOLK - the named villagers of the Tidewake Sea and the Glowscar Wastes. Talking to one opens
// their own menu instead of the trade screen: lore about the realm's kaiju, directions to its arena and
// vault, survival tips for the fight, and a trade that forges the boss's summoning item.
// Harbor Master Maren (harbor towns of the Tidewake Sea) and Warden Kessa Vane (the Glowscar survivor camp).
import { world, system, ItemStack, GameMode } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";
import { NS, SITES, V, add, safe, valid, sound, particle, slainCount } from "./lib.js";
import { STRUCTS2 } from "./realm2_data.js";

const UI = "vtxui";                    // title marker: the resource pack restyles forms that carry it
const ITEM_ICON = (n) => `textures/items/${NS}_${n}`;

function centreOf(site) {
  const s = STRUCTS2[site.struct] ?? [32, 32, 32];
  return site.spot ?? V(site.origin.x + s[0] / 2, site.origin.y + s[1] / 2, site.origin.z + s[2] / 2);
}
function compass(dx, dz) {
  const names = ["south", "south-west", "west", "north-west", "north", "north-east", "east", "south-east"];
  const a = Math.atan2(-dx, dz);                    // 0 = south (+z), clockwise through west
  return names[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}
function directions(p, label, site) {
  const c = centreOf(site);
  const dx = c.x - p.location.x, dz = c.z - p.location.z;
  const d = Math.round(Math.hypot(dx, dz));
  const line = d < 24 ? `${label}§7 is right here.`
    : `${label}§7 lies §f${d}§7 blocks to the §f${compass(dx, dz)}§7 (§f${Math.floor(c.x)}§7, §f${Math.floor(c.z)}§7).`;
  safe(() => p.sendMessage(line));
  safe(() => p.onScreenDisplay.setActionBar(line));
}

// ---------------------------------------------------------------- inventory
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
function give(p, id, n = 1) {
  const st = safe(() => new ItemStack(id, n));
  if (!st) return false;
  const left = safe(() => container(p)?.addItem(st));
  if (left) safe(() => p.dimension.spawnItem(left, p.location));
  return true;
}
/** a trade: `cost` = [[item id, amount, name]...]; returns true when paid (creative pays nothing) */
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
  const f = new ActionFormData().title(`${UI}${title}`).body(body).button("§lBack");
  const r = await show(p, f);
  if (r && !r.canceled && back) back();
}

// ---------------------------------------------------------------- the folk
const COST_BELL = [["minecraft:heart_of_the_sea", 1, "Heart of the Sea"], ["minecraft:prismarine_shard", 16, "Prismarine Shard"],
  ["minecraft:gold_ingot", 4, "Gold Ingot"]];
const COST_LURE = [[`${NS}:fission_crystal`, 8, "Fission Crystal"], ["minecraft:echo_shard", 2, "Echo Shard"],
  ["minecraft:iron_ingot", 6, "Iron Ingot"]];
const costText = (c) => c.map(([, n, name]) => `${n} ${name}`).join(" + ");

/** role -> { title, body(p), options: [[label, icon, fn(p, back)]...] }; realm4_folk.js adds the newer folk */
export const FOLK = {
  harbor_master: {
    title: "§lHarbor Master Maren",
    body(p) {
      const n = slainCount("cinderwake");
      return n > 0
        ? `§7The sea has been calm since you brought down §bCinderwake§7 (§f${n}§7 ${n === 1 ? "time" : "times"}). `
          + "But the reef is still warm. Ring another bell and it will rise again - the old ones always do.\n\n"
          + "§7Bring me a Heart of the Sea and I will forge you a bell."
        : "§7Some nights the bells of the Tidewake ring on their own, traveler.\n\n"
          + "§7Out past the reef ring sleeps the §bReef Leviathan§7 - §b§lCinderwake§r§7. Its back is a reef, its vents boil "
          + "the sea, and its breath is a lance of blue fire.\n\n"
          + "§7Ring a §bSunken Bell§7 at the Bell Altar of the Leviathan Reef to wake it. I can forge you one, "
          + "or you can brave the drowned halls of the §3Sunken Citadel§7.";
    },
    options: [
      ["§3The Leviathan Reef\n§8where the Bell Altar stands", ITEM_ICON("sunken_bell"), (p) => directions(p, "§bThe Leviathan Reef", SITES.reefArena)],
      ["§3The Sunken Citadel\n§8a drowned vault", ITEM_ICON("tide_key"), (p) => directions(p, "§3The Sunken Citadel", SITES.sunkenCitadel)],
      [`§bForge a Sunken Bell\n§8${costText(COST_BELL)}`, ITEM_ICON("leviathan_pearl"), (p) => {
        if (!pay(p, COST_BELL)) return;
        give(p, `${NS}:sunken_bell`, 1);
        sound(p.dimension, "random.anvil_use", p.location, 0.8, 1.2);
        sound(p.dimension, "vorthanax.cw.bell", p.location, 0.4, 1.4);
        safe(() => p.sendMessage("§b\"Mind the clapper. It remembers the deep.\" §7- you receive a §bSunken Bell§7."));
      }],
      ["§7Fighting the Leviathan\n§8hard-won advice", ITEM_ICON("cinder_lance"), (p, back) => page(p, "§lFighting the Leviathan",
        "§b- §7Its §bthroat sac§7 glows when it breathes. Strike there: it bleeds twice as hard.\n"
        + "§b- §7When its back vents light up one by one, the §bCinder Lance§7 is coming. Get out of its line - fast.\n"
        + "§b- §7Steam bubbling up under your feet means a geyser. Move.\n"
        + "§b- §7Stand behind it and the tail will find you.\n"
        + "§b- §7In deep water it swims fast. On the reef it is slower - fight it from high ground.\n"
        + "§b- §7Bring potions of Water Breathing and Fire Resistance, and a good bow.", back)],
      ["§7Tales of the Tidewake\n§8the harbor's story", ITEM_ICON("tide_scale"), (p, back) => page(p, "§lTales of the Tidewake",
        "§7Before the harbors, there was only the reef. The first fishers built on its stones and called it lucky - "
        + "fish crowded its warm water, and the coral never died.\n\n"
        + "§7Then one winter the reef §bbreathed§7. Steam rose from its stones, the lighthouse went dark, and the "
        + "Sunken Citadel slid beneath the waves with its bells still ringing.\n\n"
        + "§7We learned to live with it. We cast bells, we keep the lights lit, and we don't fish past the ring.", back)],
    ],
  },
  outpost_warden: {
    title: "§lWarden Kessa Vane",
    body(p) {
      const n = slainCount("skarnox");
      return n > 0
        ? `§7You put down §aSkarnox§7 (§f${n}§7 ${n === 1 ? "time" : "times"}) and walked back out. I've stopped betting against you.\n\n`
          + "§7The crater is already growing new crystals. Bring me salvage and I'll rig you another lure."
        : "§7You came out here on purpose? Then listen.\n\n"
          + "§7When the reactor went critical, something was born in the §aGround Zero§7 crater - §a§lSkarnox§r§7, the "
          + "Glowscar Tyrant. Fission crystals grow out of its spine, and when they light up in a wave, you run.\n\n"
          + "§7A §aTyrant Lure§7 dropped at the crater's altar wakes it. I can rig one from salvage, "
          + "or you can raid the §2Reactor Vault§7.";
    },
    options: [
      ["§2Ground Zero\n§8the crater altar", ITEM_ICON("tyrant_lure"), (p) => directions(p, "§aGround Zero", SITES.groundZero)],
      ["§2The Reactor Vault\n§8sealed salvage", ITEM_ICON("scar_key"), (p) => directions(p, "§2The Reactor Vault", SITES.reactorVault)],
      [`§aRig a Tyrant Lure\n§8${costText(COST_LURE)}`, ITEM_ICON("fission_core"), (p) => {
        if (!pay(p, COST_LURE)) return;
        if (!give(p, `${NS}:tyrant_lure`, 1)) return;
        sound(p.dimension, "random.anvil_use", p.location, 0.8, 0.9);
        sound(p.dimension, "vorthanax.fission_blast", p.location, 0.4, 1.6);
        safe(() => p.sendMessage("§a\"Don't hold it near your face.\" §7- you receive a §aTyrant Lure§7."));
      }],
      ["§7Fighting the Tyrant\n§8hard-won advice", ITEM_ICON("tyrant_cleaver"), (p, back) => page(p, "§lFighting the Tyrant",
        "§a- §7The glowing §afissures on its chest and throat§7 are soft. Everything else is armour - the crystals most of all.\n"
        + "§a- §7When the crystals light up from tail to head, the §afission beam§7 follows. Break line of sight.\n"
        + "§a- §7A line of green cracks racing toward you means crystals are about to burst out of the ground.\n"
        + "§a- §7Late in the fight it pulses: every crystal flares, then everything nearby burns. Back off when they flare.\n"
        + "§a- §7Fission burns linger. Bring milk, healing potions and a shield.", back)],
      ["§7Tales of the Wastes\n§8how it all burned", ITEM_ICON("tyrant_scale"), (p, back) => page(p, "§lTales of the Wastes",
        "§7This was farmland once. Then they built the reactor and the towers, and for a while the lights never went out.\n\n"
        + "§7Nobody agrees what happened the night it went critical. The survivors agree on one thing: the crater kept "
        + "glowing long after the fires died, and something in it was §agrowing§7.\n\n"
        + "§7We salvage what we can and keep the camp lit. The sludge pools will kill you. So will the Tyrant.", back)],
    ],
  },
};

// the helpers the other folk modules build their menus from
export { ITEM_ICON, directions, count, give, pay, page, costText, isCreative };

async function talk(p, npc, role) {
  const F = FOLK[role];
  if (!F || !valid(p)) return;
  if (valid(npc)) sound(npc.dimension, "mob.villager.haggle", npc.location, 1, 1);
  const f = new ActionFormData().title(`${UI}${F.title}`).body(F.body(p));
  for (const [label, icon] of F.options) f.button(label, icon);
  f.button("§lFarewell");
  const r = await show(p, f);
  if (!r || r.canceled || r.selection === undefined || r.selection >= F.options.length) return;
  F.options[r.selection][2](p, () => talk(p, npc, role));
}

world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
  const t = ev.target;
  const role = (safe(() => t.getTags()) ?? []).find((x) => x.startsWith("vtx_npc:"))?.slice(8);
  if (!role || !FOLK[role]) return;
  ev.cancel = true;                       // our menu instead of the trade screen
  const p = ev.player;
  system.run(() => {
    if (valid(t)) particle(t.dimension, "minecraft:villager_happy", add(t.location, V(0, 2.1, 0)));
    talk(p, t, role);
  });
});
