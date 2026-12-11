// THE WITHER LORD ARMOR - the Crown-Helm, Cuirass, Greaves and Sabatons, forged from the Dread Plate the Wither Lord
// drops (one piece drops with him: the Crown-Helm the first time). The set bonus counts the pieces worn:
//   2+ pieces  Witherproof: Wither never hurts you (the damage is cancelled and the effect cleared)
//   4 pieces   + Resistance I
//              + Soulfire Aura: every second, monsters within 4 blocks take 3 damage and burn for 2 s
//                (never players, pets, villagers, the realm folk or anything tamed)
//              + Last Rite: dropping under 3 hearts releases a soul nova - everything close is hurled back and
//                burned, and you get Absorption II (10 s) and Regeneration II (5 s). Once every 2 minutes.
// Pieces can be mixed with the Hydra armor (the Hydra's own bonus needs all four of its pieces).
import { world, system, EquipmentSlot, EntityDamageCause } from "@minecraft/server";
import { NS, V, add, safe, valid, particle, sound, dist } from "./lib.js";
import { knock } from "./kaiju_core.js";
import { registerCodexPage, recipeText, nameOf } from "./codex.js";

export const WL_ARMOR = ["helmet", "chestplate", "leggings", "boots"].map((p) => `${NS}:witherlord_${p}`);
const SLOTS = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet];
export const AURA = { r: 4, dmg: 3, fire: 2 };
export const RITE = { below: 6, cooldown: 2400, r: 6, dmg: 6 };
/** how many Wither Lord pieces a player wears */
export function wlPieces(p) {
  const eq = safe(() => p.getComponent("minecraft:equippable"));
  if (!eq) return 0;
  let n = 0;
  SLOTS.forEach((s, i) => { if (safe(() => eq.getEquipment(s)?.typeId) === WL_ARMOR[i]) n++; });
  return n;
}
const riteReady = new Map();   // player id -> tick Last Rite is ready again
export function riteCooldown(p) { return Math.max(0, (riteReady.get(p.id) ?? 0) - system.currentTick); }

function friendly(e) {
  const tags = safe(() => e.getTags()) ?? [];
  if (tags.some((t) => t === "vtx_resident" || t.startsWith("vtx_npc:") || t === "vtxpet")) return true;
  return !!safe(() => e.getComponent("minecraft:tameable")?.isTamed);
}
function aura(p) {
  const dim = p.dimension;
  const l = p.location;
  let hit = 0;
  for (const e of safe(() => dim.getEntities({ location: l, maxDistance: AURA.r + 0.5, families: ["monster"] })) ?? []) {
    if (!valid(e) || e.typeId === "minecraft:player" || friendly(e)) continue;
    if (dist(e.location, l) > AURA.r) continue;
    if (safe(() => e.applyDamage(AURA.dmg, { cause: EntityDamageCause.magic, damagingEntity: p }))) {
      safe(() => e.setOnFire(AURA.fire, true));
      hit++;
    }
  }
  particle(dim, `${NS}:soul_ward`, add(l, V(0, 0.2, 0)));
  if (hit) sound(dim, "vorthanax.wl.aura", l, 0.5, 1.6);
}
function lastRite(p) {
  const now = system.currentTick;
  riteReady.set(p.id, now + RITE.cooldown);
  const dim = p.dimension;
  const l = p.location;
  particle(dim, `${NS}:wl_flare_small`, add(l, V(0, 1, 0)));
  particle(dim, `${NS}:wl_ring`, add(l, V(0, 0.2, 0)));
  particle(dim, `${NS}:soul_cleanse_ring`, add(l, V(0, 0.1, 0)));
  sound(dim, "vorthanax.wl.blast", l, 2, 1.3);
  for (const e of safe(() => dim.getEntities({ location: l, maxDistance: RITE.r, excludeTypes: ["minecraft:player", "minecraft:item", "minecraft:xp_orb"] })) ?? []) {
    if (!valid(e) || friendly(e) || !safe(() => e.getComponent("minecraft:health"))) continue;
    if (safe(() => e.matches({ families: ["inanimate"] }))) continue;
    knock(e, l, 2.0, 0.6);
    safe(() => e.applyDamage(RITE.dmg, { cause: EntityDamageCause.magic, damagingEntity: p }));
    safe(() => e.setOnFire(3, true));
  }
  safe(() => p.addEffect("absorption", 200, { amplifier: 1 }));
  safe(() => p.addEffect("regeneration", 100, { amplifier: 1 }));
  safe(() => p.onScreenDisplay.setActionBar("§3§lLast Rite§r§b - the soul fire answers. §7(ready again in 2 minutes)"));
}

let beat = 0;              // (the tick runs every 5 ticks from world load: count its own beats)
function tick() {
  const t = system.currentTick;
  beat += 5;
  for (const p of world.getAllPlayers()) {
    if (!valid(p)) continue;
    const n = wlPieces(p);
    if (n < 2) continue;
    safe(() => p.removeEffect("wither"));
    if (n < 4) continue;
    if (beat % 20 === 0) {
      safe(() => p.addEffect("resistance", 60, { amplifier: 0, showParticles: false }));
      aura(p);
    }
    const hp = safe(() => p.getComponent("minecraft:health")?.currentValue) ?? 20;
    if (hp > 0 && hp < RITE.below && t >= (riteReady.get(p.id) ?? 0)) lastRite(p);
  }
}
world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { tick(); } catch (_) { } }, 5);
});
// Witherproof: the damage itself never lands
world.beforeEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  if (ev.damageSource.cause !== EntityDamageCause.wither || e.typeId !== "minecraft:player") return;
  if (wlPieces(e) >= 2) ev.cancel = true;
});
world.afterEvents.playerLeave.subscribe((ev) => riteReady.delete(ev.playerId));

registerCodexPage("gear", { id: "gear:witherlord", title: "Wither Lord Armor", icon: `textures/items/${NS}_witherlord_chestplate`, body: () =>
  "§7Black court plate with soul-fire inlays, forged from the §3Dread Plate§7 the Wither Lord drops (one piece drops "
  + "with him - the Crown-Helm the first time). As protective as the Hydra armor, sturdier, and it never burns.\n\n"
  + "§3§lTwo or more pieces:§r§7 §3Witherproof§7 - Wither never hurts you.\n"
  + "§3§lAll four:§r§7 also §3Resistance I§7, a §3Soulfire Aura§7 (monsters within 4 blocks take 3 damage and burn every "
  + "second) and §3Last Rite§7: under 3 hearts, a soul nova hurls back and burns everything close and you gain Absorption II "
  + "and Regeneration II (once every 2 minutes).\n\n"
  + "§7The pieces mix with the Hydra armor; the Hydra's own bonus still needs all four Hydra pieces.\n\n"
  + WL_ARMOR.map((id) => `§3§l${nameOf(id)}§r\n${recipeText(id)}`).join("\n\n") });
