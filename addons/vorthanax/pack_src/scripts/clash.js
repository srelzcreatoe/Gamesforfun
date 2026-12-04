// KAIJU RIVALRY - the Clash Horn. Blow it and every boss of the add-on turns on the others: hydras, the
// colossus, the leviathan and the tyrant hunt each other down (and the one-boss rule is lifted so you can
// summon a second titan right next to the first). Blow it again for peace. Works in creative worlds, where
// the bosses ignore players and fight only each other, and in survival, where you are caught in between.
// Also: /scriptevent vorthanax:rivalry on|off|toggle
import { world, system, Player } from "@minecraft/server";
import { NS, V, add, safe, valid, particle, sound, rivalryOn, setRivalry, liveBosses } from "./lib.js";

const HORN = `${NS}:clash_horn`;
const cool = new Map();

function announce(on, by) {
  const n = liveBosses().length;
  for (const p of world.getAllPlayers()) {
    safe(() => p.onScreenDisplay.setTitle(on ? "§6§lKAIJU RIVALRY" : "§7§lRIVALRY ENDS", {
      subtitle: on ? `§eThe titans turn on each other${n > 1 ? ` §7(${n} awake)` : ""}` : "§7The titans return to hunting you",
      fadeInDuration: 6, stayDuration: 50, fadeOutDuration: 16 }));
    safe(() => p.sendMessage(on
      ? `§6${by ? by + " blew the Clash Horn" : "Kaiju Rivalry"}§e: every boss now hunts the others, and more than one may be summoned at a time.`
      : `§7${by ? by + " sounded the horn again" : "Kaiju Rivalry ended"}: the bosses ignore each other once more.`));
  }
}
export function setRivalryAnnounced(on, by) {
  if (rivalryOn() === !!on) return false;
  setRivalry(on);
  announce(!!on, by);
  return true;
}

world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== HORN) return;
  const p = ev.source;
  if (!valid(p)) return;
  const now = system.currentTick;
  if ((cool.get(p.id) ?? -999) > now - 60) return;
  cool.set(p.id, now);
  system.run(() => {
    const on = !rivalryOn();
    setRivalryAnnounced(on, p.name);
    sound(p.dimension, "raid.horn", p.location, 3, on ? 0.8 : 1.2);
    sound(p.dimension, on ? "vorthanax.roar_alpha" : "vorthanax.gateway_open", p.location, 1.5, on ? 0.6 : 1.4);
    particle(p.dimension, `${NS}:gear_ring`, add(p.location, V(0, 0.1, 0)));
  });
});

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.id !== `${NS}:rivalry`) return;
  const m = (ev.message || "").trim().toLowerCase();
  const on = m === "on" ? true : m === "off" ? false : !rivalryOn();
  const src = ev.sourceEntity;
  if (!setRivalryAnnounced(on) && src instanceof Player) safe(() => src.sendMessage(`§7Kaiju Rivalry is already ${on ? "on" : "off"}.`));
});
