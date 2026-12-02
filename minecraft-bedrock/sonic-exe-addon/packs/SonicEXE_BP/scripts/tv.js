// The Small TV: put the cursed cartridge in and he crawls out into your world.
import { world } from "@minecraft/server";
import {
  EXE_ID, CARTRIDGE_ID, now, safe, after, isValid, pick, sound, soundAt, voice, title, exeSays, effect, fade, redFlash,
  glitchBurst, particle, playersIn, moveTo, giveItem, allPlayers,
} from "./util.js";
import { config, worldState, saveWorld } from "./store.js";
import { scenes, setAction, vanish } from "./exe.js";
import { delayPlayer, riftInterval, tvTalk } from "./director.js";

const ceremonies = new Set();

function nearest(tv, r) {
  const l = safe(() => tv.dimension.getPlayers({ location: tv.location, maxDistance: r, closest: 1 }), []);
  return l && l.length ? l[0] : undefined;
}

/** Called when the TV's interact component swallows a cartridge. */
export function onTvInsert(tv) {
  if (!isValid(tv) || ceremonies.has(tv.id)) return;
  const player = nearest(tv, 10);
  if (safe(() => tv.hasTag("sonicexe:exit"), false)) {
    if (player) {
      exeSays(player, "Nice try.");
      giveItem(player, CARTRIDGE_ID, 1);
    }
    return;
  }
  const ws = worldState();
  if (ws.awakened) {
    if (player) {
      exeSays(player, "You already let me in.", "let_me_in");
      giveItem(player, CARTRIDGE_ID, 1);
    }
    tvTalk(tv, player);
    return;
  }
  ceremony(tv, player);
}

function ceremony(tv, player) {
  ceremonies.add(tv.id);
  const dim = tv.dimension;
  const at = () => safe(() => tv.location, undefined);
  const near = () => (at() ? playersIn(dim, at(), 24) : []);
  const screen = (s) => safe(() => tv.setProperty("sonicexe:screen", s));

  screen("static");
  soundAt(dim, "sonicexe.fx.tv_on", at(), 1, 1);
  soundAt(dim, "sonicexe.music.tv_jingle", at(), 1, 1);
  for (const p of near()) {
    effect(p, "darkness", 320);
    safe(() => p.stopMusic());
  }

  after(60, () => {
    screen("face");
    for (const p of near()) {
      title(p, "§4HELLO.", "", 40);
      voice(p, "hello", at());
    }
  });
  after(120, () => {
    for (const p of near()) {
      exeSays(p, "Do you want to play with me?");
      voice(p, "play_with_me", at());
    }
  });
  let exe;
  after(190, () => {
    const loc = at();
    if (!loc) return;
    const yaw = safe(() => tv.getRotation().y, 0) * Math.PI / 180;
    const front = { x: loc.x - Math.sin(yaw) * 1.8, y: loc.y, z: loc.z + Math.cos(yaw) * 1.8 };
    for (const p of near()) {
      fade(p, 1, 1, 1, 0.05, 0.15, 0.4);
      sound(p, "ambient.weather.thunder", 0.8, 1);
      after(8, () => redFlash(p));
    }
    particle(dim, "sonicexe:glitch_burst", loc);
    exe = safe(() => dim.spawnEntity(EXE_ID, front));
    if (exe) {
      const target = player && isValid(player) ? player.getHeadLocation() : loc;
      moveTo(exe, front, dim, target);
      scenes.set(exe.id, { kind: "ceremony", playerId: player?.id ?? "", until: now() + 200 });
      setAction(exe, "glitch", 30);
      after(30, () => isValid(exe) && setAction(exe, "laugh", 60));
      for (const p of near()) sound(p, "sonicexe.laugh", 1, 1, front);
    }
  });
  after(290, () => {
    if (isValid(exe)) setAction(exe, "point", 60);
    for (const p of near()) {
      title(p, "§4I AM GOD", "§8and now I'm in your world", 50);
      voice(p, "i_am_god", at());
    }
  });
  after(370, () => {
    if (isValid(exe)) vanish(exe, true);
    screen("static");
  });
  after(420, () => {
    screen("off");
    ceremonies.delete(tv.id);
    const ws = worldState();
    ws.awakened = true;
    ws.awakenedAt = safe(() => world.getDay(), 0) * 24000;
    ws.banishTicks = 0;
    ws.riftCountdown = config().riftMinutes > 0 ? riftInterval() : 0;
    saveWorld();
    for (const p of allPlayers()) {
      p.sendMessage("§4He's in your world now. He is everywhere.");
      p.sendMessage("§7(Use the §cEXE Config Wheel§7 to change how he haunts you.)");
      delayPlayer(p, 20 * 45);
    }
  });
}
