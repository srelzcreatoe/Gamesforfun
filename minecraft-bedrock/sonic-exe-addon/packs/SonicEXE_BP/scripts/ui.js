// The EXE Config Wheel: settings, status and a few emergency levers.
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { safe, after, isValid, exeSays, sound, giveItem, allPlayers, CARTRIDGE_ID } from "./util.js";
import { config, saveConfig, worldState, saveWorld, pdata, DEFAULT_CONFIG } from "./store.js";
import { startHunt, clearAll } from "./exe.js";
import { openRiftNear, closeAllPortals } from "./rift.js";

function show(player, form, cb, tries = 0) {
  form.show(player).then((res) => {
    if (res.canceled && res.cancelationReason === "UserBusy" && tries < 4) {
      after(20, () => isValid(player) && show(player, form, cb, tries + 1));
      return;
    }
    if (!res.canceled) safe(() => cb(res));
  }).catch(() => {});
}

function status(player) {
  const ws = worldState();
  const c = config();
  const lines = [];
  if (!ws.awakened) lines.push("§7Status: §8sleeping", "§7Put the §4Cursed Cartridge§7 into a §fSmall TV§7 to let him in.",
    "§8(Small TV = iron ingot + redstone dust)");
  else if ((ws.banishTicks ?? 0) > 0) lines.push(`§7Status: §6banished §7(${Math.ceil(ws.banishTicks / 1200)} min left)`);
  else lines.push("§7Status: §4AWAKE. He is everywhere.");
  if (ws.awakened && c.riftMinutes > 0) lines.push(`§7Next rift: about ${Math.max(0, Math.ceil((ws.riftCountdown ?? 0) / 1200))} min`);
  if (!c.enabled) lines.push("§c(The haunting is switched off.)");
  lines.push(`§7Times he has killed you: §4${pdata(player).exeDeaths ?? 0}`);
  return lines.join("\n");
}

export function openConfig(player) {
  const form = new ActionFormData()
    .title("§4EXE Config Wheel")
    .body(status(player))
    .button("Settings")
    .button("Open a rift now")
    .button("Make him hunt me now")
    .button("Banish him (30 min)")
    .button("§4End the curse")
    .button("Close");
  show(player, form, (res) => {
    const ws = worldState();
    switch (res.selection) {
      case 0:
        return settings(player);
      case 1:
        if (!ws.awakened) return player.sendMessage("§7He isn't here yet. Insert the cartridge into a Small TV.");
        if (!openRiftNear(player)) player.sendMessage("§7No room for a rift here. Try somewhere more open.");
        return;
      case 2:
        if (!ws.awakened) return player.sendMessage("§7He isn't here yet. Insert the cartridge into a Small TV.");
        return startHunt(player);
      case 3:
        if (!ws.awakened) return player.sendMessage("§7He isn't here yet.");
        ws.banishTicks = 20 * 60 * 30;
        saveWorld();
        clearAll();
        closeAllPortals();
        exeSays(player, "...Fine. Thirty minutes.");
        return;
      case 4:
        return endCurse(player);
      default:
        return;
    }
  });
}

function settings(player) {
  const c = config();
  const form = new ModalFormData()
    .title("§4EXE Settings")
    .toggle("Haunting enabled", c.enabled)
    .slider("How often he does things (1 rare - 5 relentless)", 1, 5, 1, c.frequency)
    .slider("Brutality (1 mild - 5 merciless)", 1, 5, 1, c.brutality)
    .slider("Rift every N minutes (0 = never)", 0, 60, 5, c.riftMinutes)
    .toggle("Chat messages", c.chat)
    .toggle("Questions (pop-ups)", c.questions)
    .toggle("Jump scares", c.jumpscares)
    .toggle("Tentacles", c.tentacles)
    .toggle("World manipulation (torches, doors, signs, time)", c.manipulation)
    .toggle("Inventory pranks", c.pranks)
    .toggle("Music", c.music)
    .toggle("Fake join / death messages", c.fakeMessages)
    .toggle("Reset everything to defaults", false);
  show(player, form, (res) => {
    const v = res.formValues ?? [];
    if (v[12] === true) {
      saveConfig({ ...DEFAULT_CONFIG });
      player.sendMessage("§7Settings reset.");
      return;
    }
    const next = saveConfig({
      enabled: !!v[0], frequency: v[1], brutality: v[2], riftMinutes: v[3], chat: !!v[4], questions: !!v[5],
      jumpscares: !!v[6], tentacles: !!v[7], manipulation: !!v[8], pranks: !!v[9], music: !!v[10], fakeMessages: !!v[11],
    });
    const ws = worldState();
    if (next.riftMinutes > 0 && (ws.riftCountdown ?? 0) > next.riftMinutes * 1200) {
      ws.riftCountdown = next.riftMinutes * 1200;
      saveWorld();
    }
    if (!next.music) for (const p of allPlayers()) safe(() => p.stopMusic());
    if (!next.enabled) clearAll();
    player.sendMessage("§7Settings saved.");
  });
}

function endCurse(player) {
  const form = new ActionFormData()
    .title("§4End the curse?")
    .body("He leaves your world. Everything goes quiet.\nThe cartridge comes back to you, in case you want him again.")
    .button("§4Yes, end it")
    .button("No");
  show(player, form, (res) => {
    if (res.selection !== 0) return;
    const ws = worldState();
    ws.awakened = false;
    ws.banishTicks = 0;
    ws.riftCountdown = 0;
    saveWorld();
    clearAll();
    closeAllPortals();
    for (const p of allPlayers()) safe(() => p.stopMusic());
    exeSays(player, "You'll let me back in. They always do.");
    sound(player, "sonicexe.laugh", 1, 0.8);
    giveItem(player, CARTRIDGE_ID, 1);
  });
}
