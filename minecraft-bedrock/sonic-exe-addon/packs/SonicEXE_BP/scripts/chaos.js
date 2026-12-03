// The Corrupted Chaos Emerald: his power, in your hand. It grows every time you use it (and every time
// you kill with it), one new power per level, all the way up to omnipotence. He feels every use.
//   1 Super Form      45 s of god-mode
//   2 Chaos Blink     black smoke: you are wherever you look
//   3 Hallucinate     monsters see him in each other and tear each other apart
//   4 Chaos Control   time stops for everything but you
//   5 Soul Drain      the souls of everything near you, into you
//   6 Smoke Flight    fly where you look
//   7 Reality Rend    tear the world open where you look
//   8 Omnipotence     look at something and it dies. Then he comes to take it back.
// Use: the chosen power. Sneak + use: choose a power.
import { world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import {
  pick, chance, now, safe, after, isValid, dist, flatDir, isWatching, lineOfSight, sound, title, actionBar, exeSays,
  effect, clearEffect, fade, particle, knock, shake, cmd, playersIn,
} from "./util.js";
import { pdata, markDirty, savePlayer } from "./store.js";

const EMERALD = "sonicexe:dark_emerald";
const BOSSES = /^sonicexe:(sonic_exe|xoniezer)$/;
const XP_FOR = [0, 15, 40, 80, 140, 220, 320, 450]; // total xp for level 1..8
const POWERS = [
  { id: "super", name: "Super Form", lvl: 1, cd: 240, xp: 12, dread: 8, desc: "45 seconds of god-mode." },
  { id: "blink", name: "Chaos Blink", lvl: 2, cd: 5, xp: 3, dread: 1, desc: "Black smoke. You are wherever you look." },
  { id: "hallucinate", name: "Hallucinate", lvl: 3, cd: 45, xp: 8, dread: 3, desc: "Monsters see him in each other." },
  { id: "control", name: "Chaos Control", lvl: 4, cd: 90, xp: 12, dread: 4, desc: "Time stops for everything but you." },
  { id: "drain", name: "Soul Drain", lvl: 5, cd: 60, xp: 10, dread: 4, desc: "Their souls, into you." },
  { id: "flight", name: "Smoke Flight", lvl: 6, cd: 60, xp: 8, dread: 3, desc: "Fly where you look. Sneak to sink." },
  { id: "rend", name: "Reality Rend", lvl: 7, cd: 30, xp: 10, dread: 3, desc: "Tear the world open where you look." },
  { id: "omni", name: "Omnipotence", lvl: 8, cd: 900, xp: 0, dread: 20, desc: "Become what he is. He will want it back." },
];
const cds = new Map(); // `${player id}:${power}` -> tick it was used
const auras = new Map(); // player id -> { kind, until, lvl, next, ... }
const windows = new Map(); // player id -> tick until which kills feed the emerald

// ---------------------------------------------------------------- levels
function chaosOf(player) {
  const d = pdata(player);
  if (!d.chaos || typeof d.chaos !== "object") d.chaos = { xp: 0, sel: "super" };
  return d.chaos;
}

export function chaosLevel(xp) {
  let l = 1;
  for (let i = 0; i < XP_FOR.length; i++) if (xp >= XP_FOR[i]) l = i + 1;
  return l;
}

function gainXp(player, n) {
  if (!(n > 0)) return;
  const c = chaosOf(player);
  const before = chaosLevel(c.xp);
  c.xp += n;
  markDirty(player);
  const lvl = chaosLevel(c.xp);
  if (lvl <= before) return;
  const pw = POWERS.find((p) => p.lvl === lvl);
  c.sel = pw?.id ?? c.sel;
  savePlayer(player);
  title(player, `§4CHAOS EMERALD §7Lv ${lvl}`, pw ? `§cnew power: ${pw.name}` : "", 50);
  sound(player, "sonicexe.fx.chaos", 0.8, 1);
  shake(player, 0.4, 0.8);
  const line = {
    3: "It likes you. That's not a good thing.",
    4: "You're starting to look like me.",
    6: "Fly, little god. I can see you from everywhere.",
    8: "Now you know how God feels. Enjoy it. It's mine.",
  }[lvl];
  if (line) after(50, () => isValid(player) && exeSays(player, line));
}

/** Rewrite the lore on every emerald the player carries. */
function refreshLore(player) {
  const c = chaosOf(player);
  const lvl = chaosLevel(c.xp);
  const pw = POWERS.find((p) => p.id === c.sel) ?? POWERS[0];
  const next = XP_FOR[lvl];
  const lore = [
    `§7Level §c${lvl}§7/8  §8${next !== undefined ? `${c.xp}/${next} xp` : "MAX"}`,
    `§7Power: §c${pw.name}`,
    "§8Use: unleash it. Sneak + use: choose.",
    "§4Every use, he gets closer.",
  ];
  const inv = safe(() => player.getComponent("minecraft:inventory")?.container);
  if (!inv) return;
  const size = safe(() => inv.size, 36) ?? 36;
  for (let i = 0; i < size; i++) {
    const it = safe(() => inv.getItem(i));
    if (it?.typeId !== EMERALD) continue;
    safe(() => {
      it.setLore(lore);
      inv.setItem(i, it);
    });
  }
}

// ---------------------------------------------------------------- using it
/** hooks: addDread(player, n), summonBehind(player, who), hunt(player) */
export function useChaosEmerald(player, hooks = {}) {
  const c = chaosOf(player);
  if (safe(() => player.isSneaking, false)) return chooseMenu(player);
  const lvl = chaosLevel(c.xp);
  let pw = POWERS.find((p) => p.id === c.sel);
  if (!pw || pw.lvl > lvl) pw = POWERS[0];
  const key = `${player.id}:${pw.id}`;
  const left = (cds.get(key) ?? -1e9) + pw.cd * 20 - now();
  if (left > 0) return actionBar(player, `§8${pw.name} isn't ready. ${Math.ceil(left / 20)}s.`);
  if (auras.has(player.id) && pw.id !== "blink" && pw.id !== "rend") return actionBar(player, "§8It's already running through you.");
  const ok = safe(() => RUN[pw.id](player, lvl, hooks), false);
  if (ok === false) return;
  cds.set(key, now());
  windows.set(player.id, now() + 20 * 60);
  gainXp(player, pw.xp);
  hooks.addDread?.(player, pw.dread);
  if (pw.id !== "blink" && chance(0.2)) {
    after(40, () => isValid(player) && exeSays(player, pick([
      "Do you feel it? That's me, inside you.", "Power has a price. I'll collect it later.", "Every time you use it, I get a little closer.",
      "Go on. Play god. I'll be watching.", "That's MY power. Borrowed. Not given.",
    ])));
  }
  if (pw.id !== "omni" && chance(0.02 + lvl * 0.01)) after(200, () => isValid(player) && hooks.summonBehind?.(player, "exe"));
  refreshLore(player);
}

function chooseMenu(player) {
  const c = chaosOf(player);
  const lvl = chaosLevel(c.xp);
  const next = XP_FOR[lvl];
  const form = new ActionFormData()
    .title("§4Corrupted Chaos Emerald")
    .body(`§7Level §c${lvl}§7/8  ${next !== undefined ? `§8(${c.xp}/${next} xp)` : "§4MAX"}\n§8It grows when you use it, and when you kill with it.`);
  for (const p of POWERS) {
    form.button(p.lvl <= lvl ? `${p.id === c.sel ? "§4> " : "§c"}${p.name}\n§8${p.desc}` : `§8??? §7(level ${p.lvl})`);
  }
  form.show(player).then((res) => {
    if (!isValid(player) || res.canceled || res.selection === undefined) return;
    const p = POWERS[res.selection];
    if (!p) return;
    if (p.lvl > lvl) return actionBar(player, "§8Not yet. It hasn't grown enough.");
    c.sel = p.id;
    markDirty(player);
    actionBar(player, `§cPower: ${p.name}`);
    sound(player, "sonicexe.fx.glitch", 1.4, 0.4);
    refreshLore(player);
  }).catch(() => {});
}

// ---------------------------------------------------------------- the powers
function monstersNear(player, loc, r) {
  return (safe(() => player.dimension.getEntities({ location: loc, maxDistance: r, families: ["monster"] }), []) ?? []).filter((m) => isValid(m));
}

function lookTarget(player, range) {
  const head = player.getHeadLocation();
  const dir = player.getViewDirection();
  const hit = safe(() => player.getBlockFromViewDirection({ maxDistance: range }));
  if (hit?.block) {
    const b = hit.block.location;
    const off = { Up: [0, 1, 0], Down: [0, -2, 0], North: [0, 0, -1], South: [0, 0, 1], East: [1, 0, 0], West: [-1, 0, 0] }[hit.face] ?? [0, 1, 0];
    return { x: b.x + 0.5 + off[0], y: b.y + off[1], z: b.z + 0.5 + off[2] };
  }
  return { x: head.x + dir.x * range, y: head.y + dir.y * range - 1.6, z: head.z + dir.z * range };
}

function heal(player, n) {
  safe(() => {
    const h = player.getComponent("minecraft:health");
    h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + n));
  });
}

function superForm(player, lvl, hooks) {
  const t = 20 * (45 + (lvl - 1) * 3);
  effect(player, "strength", t, lvl >= 5 ? 3 : 2);
  effect(player, "speed", t, 2);
  effect(player, "resistance", t, lvl >= 6 ? 2 : 1);
  effect(player, "regeneration", t, 1);
  effect(player, "jump_boost", t, 1);
  effect(player, "fire_resistance", t, 0);
  effect(player, "night_vision", t, 0);
  fade(player, 0.55, 0, 0, 0.05, 0.2, 0.8);
  sound(player, "sonicexe.fx.chaos", 1, 1);
  title(player, "§4SUPER", "§8it has a price", 30);
  auras.set(player.id, { kind: "super", until: now() + t, lvl, next: now() });
  after(t + 10, () => {
    if (!isValid(player)) return;
    sound(player, "sonicexe.giggle", 0.8, 1);
    if (chance(0.25)) hooks.summonBehind?.(player, "exe");
  });
  return true;
}

function blink(player, lvl) {
  const dim = player.dimension;
  const to = lookTarget(player, 24 + lvl * 4);
  particle(dim, "sonicexe:black_smoke", player.location);
  sound(player, "sonicexe.fx.smoke", 1.2, 0.8);
  safe(() => player.teleport(to, { dimension: dim, keepVelocity: false }));
  particle(dim, "sonicexe:black_smoke", to);
  effect(player, "slow_falling", 40);
  if (lvl >= 4) effect(player, "invisibility", 40);
  return true;
}

function hallucinate(player, lvl) {
  const list = monstersNear(player, player.location, 16 + lvl).filter((m) => !m.typeId.startsWith("sonicexe:"));
  if (!list.length) {
    actionBar(player, "§8Nothing here to break.");
    return false;
  }
  auras.set(player.id, { kind: "hallucinate", until: now() + 20 * 10, lvl, next: now(), ids: list.slice(0, 16).map((m) => m.id) });
  sound(player, "sonicexe.giggle", 0.7, 1);
  sound(player, "sonicexe.fx.whispers", 1, 0.8);
  actionBar(player, "§4They see him. In each other.");
  return true;
}

function hallucinateStep(player, a) {
  const list = a.ids.map((id) => world.getEntity(id)).filter(isValid);
  if (list.length < 1) return endAura(player);
  for (const m of list) {
    particle(m.dimension, "sonicexe:eyes_red", { x: m.location.x, y: m.location.y + 1.6, z: m.location.z });
    if (list.length === 1) {
      // alone, it just sees him everywhere
      effect(m, "slowness", 60, 3);
      effect(m, "weakness", 60, 2);
      const d = flatDir(player.location, m.location);
      knock(m, d.x, d.z, 0.8, 0.2);
      continue;
    }
    const others = list.filter((o) => o !== m);
    const near = others.sort((x, y) => dist(x.location, m.location) - dist(y.location, m.location))[0];
    safe(() => m.applyDamage(1, { cause: "entityAttack", damagingEntity: near }));
  }
}

function chaosControl(player, lvl, hooks) {
  const r = 20 + lvl * 2;
  const t = 20 * (5 + lvl);
  const list = (safe(() => player.dimension.getEntities({ location: player.location, maxDistance: r, excludeTypes: ["minecraft:player", "minecraft:item"] }), []) ?? [])
    .filter((e) => safe(() => !!e.getComponent("minecraft:health"), false));
  let boss;
  for (const e of list) {
    if (BOSSES.test(e.typeId)) {
      boss = e;
      continue;
    }
    if (e.typeId.startsWith("sonicexe:")) continue;
    effect(e, "slowness", t, 255);
    effect(e, "weakness", t, 255);
  }
  effect(player, "speed", t, 2);
  cmd(player, "fog @s push sonicexe:x_zone_fog sonicexe_chaos");
  after(t, () => isValid(player) && cmd(player, "fog @s remove sonicexe_chaos"));
  fade(player, 1, 1, 1, 0.05, 0.1, 0.5);
  sound(player, "sonicexe.fx.time_stop", 1, 1);
  title(player, "§4CHAOS CONTROL", "", 30);
  if (boss) {
    after(30, () => {
      if (!isValid(player)) return;
      if (boss.typeId === "sonicexe:xoniezer") player.sendMessage("§5<Xoniezer>§r You would stop time... in front of a god?");
      else exeSays(player, "Cute. You're using MY power. On ME.");
    });
  }
  return true;
}

function soulDrain(player, lvl) {
  auras.set(player.id, { kind: "drain", until: now() + 20 * 8, lvl, next: now() });
  sound(player, "sonicexe.fx.soul", 0.8, 1);
  actionBar(player, "§bTheir souls, into you.");
  return true;
}

function drainStep(player, a) {
  const list = monstersNear(player, player.location, 10 + a.lvl).filter((m) => !BOSSES.test(m.typeId)).slice(0, 6);
  for (const m of list) {
    safe(() => m.applyDamage(1.5 + a.lvl * 0.25, { cause: "entityAttack", damagingEntity: player }));
    heal(player, 0.5);
    const from = { x: m.location.x, y: m.location.y + 1, z: m.location.z }, to = { x: player.location.x, y: player.location.y + 1, z: player.location.z };
    for (const k of [0.25, 0.5, 0.75]) {
      particle(player.dimension, "sonicexe:soul_wisp", { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k });
    }
  }
}

function smokeFlight(player, lvl) {
  const t = 20 * (12 + lvl);
  auras.set(player.id, { kind: "flight", until: now() + t, lvl, next: now() });
  effect(player, "slow_falling", t + 60);
  knock(player, 0, 0, 0, 1.0);
  particle(player.dimension, "sonicexe:black_smoke", player.location);
  sound(player, "sonicexe.fx.smoke", 0.8, 1);
  actionBar(player, "§8Look where you want to go. Sneak to sink.");
  return true;
}

function flyStep(player, a) {
  if (safe(() => player.isSneaking, false)) return;
  const onGround = safe(() => player.isOnGround, true);
  if (onGround && !safe(() => player.isJumping, false)) return;
  const v = safe(() => player.getViewDirection());
  if (!v) return;
  const h = Math.hypot(v.x, v.z) || 1;
  knock(player, v.x / h, v.z / h, (0.55 + a.lvl * 0.03) * Math.min(1, h + 0.2), v.y * 0.7 + 0.12);
  particle(player.dimension, "sonicexe:smoke_trail", player.location);
}

function realityRend(player, lvl) {
  const dim = player.dimension;
  const to = lookTarget(player, 40);
  const from = player.getHeadLocation();
  for (let i = 1; i <= 6; i++) {
    const k = i / 6;
    after(i, () => particle(dim, "sonicexe:glitch_burst", { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k }));
  }
  sound(player, "sonicexe.fx.warp", 1.2, 1);
  after(8, () => {
    if (!isValid(player)) return;
    particle(dim, "sonicexe:rift_flash", to);
    particle(dim, "sonicexe:red_pulse", to);
    safe(() => dim.createExplosion(to, 2.5 + lvl * 0.2, { breaksBlocks: false, causesFire: false, source: player }));
    for (const m of monstersNear(player, to, 6)) {
      safe(() => m.applyDamage(8 + lvl * 2, { cause: "entityAttack", damagingEntity: player }));
      const d = flatDir(to, m.location);
      knock(m, d.x, d.z, 0.6, 0.6);
    }
    for (const p of playersIn(dim, to, 24)) shake(p, 0.6, 0.5);
  });
  return true;
}

function omnipotence(player, lvl, hooks) {
  const t = 20 * 30;
  for (const [id, amp] of [["resistance", 4], ["strength", 4], ["speed", 2], ["regeneration", 3], ["fire_resistance", 0], ["night_vision", 0], ["jump_boost", 2]]) {
    effect(player, id, t, amp);
  }
  effect(player, "slow_falling", t + 60);
  auras.set(player.id, { kind: "omni", until: now() + t, lvl, next: now(), hooks });
  fade(player, 0.6, 0, 0, 0.1, 0.6, 1.2);
  sound(player, "sonicexe.fx.chaos", 0.6, 1);
  shake(player, 1.2, 1.5);
  title(player, "§4I AM GOD", "§8for now", 60);
  return true;
}

function omniStep(player, a) {
  flyStep(player, a);
  if (now() < a.next) return;
  a.next = now() + 10;
  particle(player.dimension, "sonicexe:red_pulse", player.location);
  // look at something and it dies
  const eye = player.getHeadLocation();
  for (const m of monstersNear(player, player.location, 32)) {
    if (BOSSES.test(m.typeId)) continue;
    const head = { x: m.location.x, y: m.location.y + 1, z: m.location.z };
    if (!isWatching(player, head, 0.985) || !lineOfSight(player.dimension, eye, head)) continue;
    particle(m.dimension, "sonicexe:gore_burst", head);
    particle(m.dimension, "sonicexe:blood_drip", head);
    sound(player, "sonicexe.fx.flesh", 1, 0.8, m.location);
    safe(() => m.applyDamage(9999, { cause: "entityAttack", damagingEntity: player }));
  }
}

const RUN = { super: superForm, blink, hallucinate, control: chaosControl, drain: soulDrain, flight: smokeFlight, rend: realityRend, omni: omnipotence };

// ---------------------------------------------------------------- auras
function endAura(player) {
  const a = auras.get(player.id);
  auras.delete(player.id);
  if (!a || !isValid(player)) return;
  if (a.kind === "omni") {
    fade(player, 0, 0, 0, 0.3, 1.0, 1.0);
    title(player, "", "§8The power leaves you.", 40);
    after(40, () => isValid(player) && exeSays(player, "Gods don't share. Give it back."));
    after(80, () => isValid(player) && a.hooks?.hunt?.(player));
  }
}

/** Runs every 2 ticks. */
export function chaosFastTick() {
  for (const [pid, a] of [...auras]) {
    const p = world.getEntity(pid);
    if (!isValid(p)) {
      auras.delete(pid);
      continue;
    }
    if (now() >= a.until) {
      endAura(p);
      continue;
    }
    if (a.kind === "flight") flyStep(p, a);
    else if (a.kind === "omni") omniStep(p, a);
    else if (now() >= a.next) {
      a.next = now() + (a.kind === "hallucinate" ? 40 : 10);
      if (a.kind === "drain") drainStep(p, a);
      else if (a.kind === "hallucinate") hallucinateStep(p, a);
      else if (a.kind === "super") particle(p.dimension, "sonicexe:red_pulse", p.location);
    }
  }
}

export function releaseChaosFor(player) {
  auras.delete(player.id);
  windows.delete(player.id);
  cmd(player, "fog @s remove sonicexe_chaos");
}

export function clearChaos() {
  auras.clear();
  windows.clear();
}

// Kills feed it. Killing one of THEM with their own power feeds it a lot.
safe(() => world.afterEvents.entityDie.subscribe((ev) => {
  const p = ev.damageSource?.damagingEntity;
  if (p?.typeId !== "minecraft:player" || (windows.get(p.id) ?? 0) < now()) return;
  const dead = ev.deadEntity;
  const boss = BOSSES.test(safe(() => dead.typeId, "") ?? "");
  gainXp(p, boss ? 40 : 2);
  if (boss) after(20, () => isValid(p) && refreshLore(p));
}));
