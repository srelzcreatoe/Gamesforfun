// The EXE Config Wheel: settings, status and a few emergency levers.
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { safe, after, isValid, exeSays, sound, giveItem, allPlayers, CARTRIDGE_ID } from "./util.js";
import { config, saveConfig, worldState, saveWorld, pdata, DEFAULT_CONFIG } from "./store.js";
import { startHunt, clearAll } from "./exe.js";
import { openRiftNear, closeAllPortals } from "./rift.js";
import { xHunt, clearAllX, xSays } from "./xoniezer.js";
import { dreadOf, stageOf, addDread, setDread } from "./dread.js";
import { nearestZone } from "./zones.js";
const DISC_ID = "sonicexe:xoniezer_disc";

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
  if (!ws.xAwakened) lines.push("§7Xoniezer: §8sleeping §7(play §5his disc§7 in a Small TV)");
  else if ((ws.xBanishTicks ?? 0) > 0) lines.push(`§7Xoniezer: §6banished §7(${Math.ceil(ws.xBanishTicks / 1200)} min left)`);
  else lines.push(c.xEnabled ? "§7Xoniezer: §5LOOSE. Every dimension is his." : "§7Xoniezer: §8switched off");
  lines.push(`§7Times Sonic.exe killed you: §4${pdata(player).exeDeaths ?? 0}§7   Xoniezer: §5${pdata(player).xDeaths ?? 0}`);
  if (c.zones !== false) {
    const z = safe(() => nearestZone(player));
    if (z) lines.push(`§7Nearest zone: ${z.zo.type === "x" ? "§5Xoniezer's" : "§4Sonic.exe's"} ${z.zo.name}§7, about ${Math.round(z.d / 10) * 10} blocks ${z.dir}.`);
  }
  if (ws.awakened || ws.xAwakened) {
    const st = stageOf(player);
    lines.push(`§7Dread: ${["", "§8stage 1 - they keep their distance", "§6stage 2 - they're getting closer", "§4stage 3 - they're done hiding"][st]} §8(${Math.round(dreadOf(player))}%)`);
  }
  return lines.join("\n");
}

export function openConfig(player) {
  const form = new ActionFormData()
    .title("§4EXE Config Wheel")
    .body(status(player))
    .button("Settings")
    .button("Open a rift to his world")
    .button("Open Xoniezer's gateway")
    .button("Sonic.exe hunts me now")
    .button("Xoniezer hunts me now")
    .button("Banish them (30 min)")
    .button("§4End the curse")
    .button("Close");
  show(player, form, (res) => {
    const ws = worldState();
    switch (res.selection) {
      case 0:
        return settings(player);
      case 1:
        if (!ws.awakened) return player.sendMessage("§7He isn't here yet. Insert the cartridge into a Small TV.");
        if (!openRiftNear(player, "exe")) player.sendMessage("§7No room for a rift here (or you're already in a world). Try somewhere open.");
        return;
      case 2:
        if (!ws.xAwakened) return player.sendMessage("§7Xoniezer isn't loose yet. Play his disc in a Small TV.");
        if (!openRiftNear(player, "x")) player.sendMessage("§7No room for his gateway here (or you're already in a world). Try somewhere open.");
        return;
      case 3:
        if (!ws.awakened) return player.sendMessage("§7He isn't here yet. Insert the cartridge into a Small TV.");
        return startHunt(player);
      case 4:
        if (!ws.xAwakened) return player.sendMessage("§7Xoniezer isn't loose yet. Play his disc in a Small TV.");
        return xHunt(player);
      case 5:
        if (!ws.awakened && !ws.xAwakened) return player.sendMessage("§7Nobody is here yet.");
        ws.banishTicks = ws.awakened ? 20 * 60 * 30 : 0;
        ws.xBanishTicks = ws.xAwakened ? 20 * 60 * 30 : 0;
        saveWorld();
        clearAll();
        clearAllX();
        closeAllPortals();
        for (const p of allPlayers()) addDread(p, -20);
        if (ws.awakened) exeSays(player, "...Fine. Thirty minutes. Then I come back hungry.");
        if (ws.xAwakened) xSays(player, "Thirty minutes. A god can wait.");
        return;
      case 6:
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
    .toggle("Haunting enabled", { defaultValue: c.enabled })
    .slider("How often he does things (1 rare - 5 relentless)", 1, 5, { valueStep: 1, defaultValue: c.frequency })
    .slider("Brutality (1 mild - 5 merciless)", 1, 5, { valueStep: 1, defaultValue: c.brutality })
    .slider("Rift every N minutes (0 = never)", 0, 60, { valueStep: 5, defaultValue: c.riftMinutes })
    .toggle("Chat messages", { defaultValue: c.chat })
    .toggle("Questions (pop-ups)", { defaultValue: c.questions })
    .toggle("Jump scares", { defaultValue: c.jumpscares })
    .toggle("Tentacles", { defaultValue: c.tentacles })
    .toggle("World manipulation (torches, doors, signs, time)", { defaultValue: c.manipulation })
    .toggle("Inventory pranks", { defaultValue: c.pranks })
    .toggle("Music", { defaultValue: c.music })
    .toggle("Fake join / death messages", { defaultValue: c.fakeMessages })
    .toggle("Xoniezer (once his disc is played)", { defaultValue: c.xEnabled })
    .toggle("Their zones in the Overworld", { defaultValue: c.zones !== false })
    .toggle("Flashing lights (turn off if flashing bothers you)", { defaultValue: c.flashes !== false })
    .toggle("Reset everything to defaults", { defaultValue: false });
  show(player, form, (res) => {
    const v = res.formValues ?? [];
    if (v[15] === true) {
      saveConfig({ ...DEFAULT_CONFIG });
      player.sendMessage("§7Settings reset.");
      return;
    }
    const next = saveConfig({
      enabled: !!v[0], frequency: v[1], brutality: v[2], riftMinutes: v[3], chat: !!v[4], questions: !!v[5],
      jumpscares: !!v[6], tentacles: !!v[7], manipulation: !!v[8], pranks: !!v[9], music: !!v[10], fakeMessages: !!v[11],
      xEnabled: !!v[12], zones: !!v[13], flashes: !!v[14],
    });
    const ws = worldState();
    if (next.riftMinutes > 0 && (ws.riftCountdown ?? 0) > next.riftMinutes * 1200) {
      ws.riftCountdown = next.riftMinutes * 1200;
      saveWorld();
    }
    if (!next.music) for (const p of allPlayers()) safe(() => p.stopMusic());
    if (!next.enabled) clearAll();
    if (!next.enabled || !next.xEnabled) clearAllX();
    player.sendMessage("§7Settings saved.");
  });
}

function endCurse(player) {
  const form = new ActionFormData()
    .title("§4End the curse?")
    .body("They leave your world. Everything goes quiet.\nThe cartridge (and the disc) come back to you, in case you want them again.")
    .button("§4Yes, end it")
    .button("No");
  show(player, form, (res) => {
    if (res.selection !== 0) return;
    const ws = worldState();
    const hadX = ws.xAwakened;
    ws.awakened = false;
    ws.banishTicks = 0;
    ws.riftCountdown = 0;
    ws.xAwakened = false;
    ws.xBanishTicks = 0;
    saveWorld();
    clearAll();
    clearAllX();
    if (hadX) {
      xSays(player, "Strings can be tied again, mortal.");
      giveItem(player, DISC_ID, 1);
    }
    closeAllPortals();
    for (const p of allPlayers()) {
      safe(() => p.stopMusic());
      setDread(p, 0);
    }
    exeSays(player, "You'll let me back in. They always do.");
    sound(player, "sonicexe.laugh", 1, 0.8);
    giveItem(player, CARTRIDGE_ID, 1);
  });
}
