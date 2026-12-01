// @ts-check
// Developer and operator controls. Separate from normal play: the gameplay commands require
// cheats; settings/status require operator permission.
//
//   /observer:status [player]                 director + memory summary
//   /observer:trigger <encounter> [player]     force an encounter (bypasses timers/stage)
//   /observer:stage <0-5> [player]             set a player's stage
//   /observer:skipgrace [player]               end the grace period now
//   /observer:reset [player]                   forget everything about a player
//   /observer:restore                          restore every recorded world change now
//   /observer:abort                            abort running encounters
//   /observer:debug <on>                       dev tracing to the content log
//   /observer:preset <preset>                  apply a preset
//   /observer:settings                         open the settings form
//   /observer:journal                          open the Field Notes without the item
//   /observer:tools [player]                   give the tool set (testing)
// Script events only: mirepage <0-7|all|clear> [player] (a Weeping Mire torn page, read without the form),
// weights [player] (what the director would choose from here), standoff off|short|auto, stalk hang|ledge|tree|ground|auto,
// charge attack|vanish|auto, profile <habit> <count> [player], paralysis always|never|auto, whisper always|never|auto, animals (what is reacting),
// notyours always|never|auto, creature [<type id> kin|rival|puppet|ignore|default], possess always|never|auto,
// herald always|never|auto|<encounter>, puppet take|release|lurk|follow|hunt|mirror|stand|orphan|recover|status|kinds|forgetkinds|pack,
// night, mine always|never|auto, procession [player], mireat <x> <z>|clear,
// like the other test switches in run().
// Each also works as /scriptevent observer:<name> <args...> (console, command blocks, tests).
import { world, system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, ItemStack } from "@minecraft/server";
import { ps, W, now, resetPlayer, markPlayerDirty, markWorldDirty, warp } from "../core/state.js";
import { S, updateSettings, PRESETS } from "../core/settings.js";
import { DEBUG, safe, V, dimIndex, allPlayers, emit } from "../core/util.js";
import { ITEMS } from "../core/constants.js";
import * as soundTest from "../ui/sounds.js";
import * as realm from "../rift/realm.js";
import * as riftTrue from "../rift/true_form.js";
import * as riftNightmare from "../rift/nightmare.js";
import * as riftPortal from "../rift/portal.js";
import * as riftHunt from "../rift/hunt.js";
import * as riftDim from "../rift/dimension.js";
import * as dwellerLink from "../link/dwellers.js";
import * as channel from "../link/shared.js";
import { DISCOVERIES } from "../progression/discoveries.js";
import * as director from "../director/director.js";
import * as talk from "../observer/talk.js";
import { corrupt } from "../observer/corrupt.js";
import * as illusions from "../observer/illusions.js";
import * as ledger from "../world/ledger.js";
import * as body from "../observer/body.js";
import { primaryHaunt, dominantHabit, routeFamiliarity } from "../observer/memory.js";
import { openSettings, openJournal, showLater } from "../ui/forms.js";
import { validateWards } from "../progression/items.js";
import * as animals from "../observer/animals.js";
import * as dominion from "../observer/dominion.js";
import * as puppets from "../observer/puppets.js";
import * as possession from "../observer/possession.js";
import * as herald from "../observer/herald.js";
import * as flare from "../progression/flare.js";
import * as learn from "../observer/learn.js";
import * as hush from "../observer/hush.js";
import * as pages from "../observer/pages.js";
import * as returns from "../observer/returns.js";
import * as mire from "../mire/mire.js";
import { context, effectiveStage, moodFactor } from "../director/context.js";

/** @typedef {import("@minecraft/server").Player} Player */

export function status(p) {
  const s = ps(p);
  const t = now();
  const h = primaryHaunt(p);
  const enc = director.encounterFor(p.id);
  return [
    `§7[Observer] §f${p.name}: stage ${s.stage} exposure ${s.exposure.toFixed(0)} tension ${s.tension.toFixed(0)} encounters ${s.encCount}`,
    `§7 timers: next ${Math.max(0, s.nextAt - t).toFixed(0)}s quiet ${Math.max(0, s.quietUntil - t).toFixed(0)}s recovery ${Math.max(0, s.recoveryUntil - t).toFixed(0)}s play ${s.play.toFixed(0)}s (grace ${S().graceMinutes}m)`,
    `§7 pages ${s.disc.length}: ${s.disc.join(", ") || "-"}`,
    `§7 memory: haunt ${h ? V.str(h.center) : "-"} habit ${dominantHabit(p) ?? "-"} route ${routeFamiliarity(p)} crumbs ${s.crumbs.length} bearing ${s.bearing || "-"} attn ${s.attn.toFixed(2)}`,
    `§7 world: active ${enc ? `${enc.def.id}#${enc.id}` : "-"} body ${body.exists() ? "yes" : "no"} ledger ${ledger.count()} wards ${W.wards.length} preset ${S().preset}`,
    `§7 recent: ${s.hist.slice(-5).map((x) => `${x[0]}:${x[2]}`).join(" ") || "-"}`,
    `§7 learned: ${s.adapt || "-"} ${JSON.stringify(s.escapes ?? {})} pages ${s.its?.length ?? 0} quiet ${hush.isSilenced(p.id) ? "yes" : "no"} flares ${flare.active()}`,
  ].join("\n");
}

/** @param {string} name @param {string[]} args @param {Player|undefined} caller @returns {string} */
export function run(name, args, caller) {
  const findPlayer = (n) => allPlayers().find((x) => x.name === n);
  const pick = (idx) => (args[idx] ? findPlayer(args[idx]) : caller ?? allPlayers()[0]);
  switch (name) {
    case "status": {
      const p = pick(0);
      return p ? status(p) : "no player";
    }
    case "trigger": {
      const def = director.byId(args[0]);
      const p = pick(1);
      if (!def || !p) return `usage: trigger <${director.REGISTRY.map((d) => d.id).join("|")}> [player]`;
      const enc = director.start(def, p, undefined, true);
      return enc ? `started ${def.id}#${enc.id} for ${p.name}` : "could not start";
    }
    case "stage": {
      const p = pick(1);
      const n = Math.max(0, Math.min(5, parseInt(args[0], 10) || 0));
      if (!p) return "no player";
      const s = ps(p);
      s.stage = n;
      if (n > 0 && s.play < S().graceMinutes * 60) s.play = S().graceMinutes * 60;
      markPlayerDirty(p);
      return `${p.name} stage=${n}`;
    }
    case "skipgrace": {
      const p = pick(0);
      if (!p) return "no player";
      const s = ps(p);
      s.play = Math.max(s.play, S().graceMinutes * 60);
      s.nextAt = now();
      markPlayerDirty(p);
      return `${p.name}: grace skipped`;
    }
    case "reset": {
      const p = pick(0);
      if (!p) return "no player";
      director.abortFor(p.id, "dev");
      resetPlayer(p);
      return `${p.name}: state reset`;
    }
    case "restore": {
      const r = ledger.restoreAll();
      return `restored ${r.restored}, pending (unloaded) ${r.pending}`;
    }
    case "pause":
      director.control.paused = args[0] !== "off";
      return `director ${director.control.paused ? "paused" : "running"}`;
    case "abort":
      director.abortAll("dev");
      return "aborted";
    case "sounds": {
      // sounds track <i> | sounds sound <i> | sounds stop | sounds list — the Sound Test, without its page (1.5.1);
      // (1.7.0) sounds of <creature> track|sound <i> [name] | sounds all <creature> [name]: any creature's page
      if (args[0] === "of" || args[0] === "all") {
        const q = pick(args[0] === "of" ? 4 : 2);
        if (!q) return "no player";
        if (args[0] === "all") return `playlist ${soundTest.playAll(q, args[1])}`;
        const i = parseInt(args[3], 10) || 0;
        return args[2] === "sound" ? `sound ${soundTest.playEffectOf(q, args[1], i)}` : `track ${soundTest.playTrackOf(q, args[1], i)}`;
      }
      const p = pick(2);
      if (!p) return "no player";
      if (args[0] === "track") return `track ${soundTest.playTrack(p, parseInt(args[1], 10) || 0)}`;
      if (args[0] === "sound") return `sound ${soundTest.playEffect(p, parseInt(args[1], 10) || 0)}`;
      if (args[0] === "stop") {
        soundTest.stop(p);
        return "stopped";
      }
      return soundTest.CREATURES.map((c) => `${c.key}: ${c.tracks.length} tracks, ${c.effects.length} sounds`).join("; ");
    }
    case "debug":
      updateSettings({ dev: args[0] === "on" || args[0] === "true" });
      DEBUG.trace = S().dev;
      return `debug ${S().dev ? "on" : "off"}`;
    case "illusion": {
      const p = pick(0);
      if (!p) return "no player";
      return illusions.spawnFor(p, { force: true }) ? `shadow placed for ${p.name}` : "no place for a shadow";
    }
    case "flare": {
      // flare [dist] [player]: light a flare on the ground this many blocks ahead of the player (default 3)
      const p = pick(1);
      if (!p) return "no player";
      const d = Number(args[0]) || 3;
      const at = V.add(p.location, V.scale(V.flat(p.getViewDirection()), d));
      return flare.igniteAt(p, { x: at.x, y: p.location.y + 0.2, z: at.z }) ? `flare lit ${d} blocks ahead of ${p.name}` : "no flare";
    }
    case "learn": {
      // learn <method> [times] [player]: count a way out (tests)
      const p = pick(2);
      if (!p || !learn.METHODS.includes(args[0])) return `usage: learn <${learn.METHODS.join("|")}> [times] [player]`;
      for (let i = 0; i < (Number(args[1]) || 1); i++) learn.note(p, args[0]);
      return `${p.name}: escapes ${JSON.stringify(ps(p).escapes)} adapt=${ps(p).adapt || "-"}`;
    }
    case "unlearn": {
      const p = pick(0);
      if (!p) return "no player";
      ps(p).escapes = {};
      ps(p).escapeAt = {};
      ps(p).adapt = "";
      markPlayerDirty(p);
      return `${p.name}: escapes cleared`;
    }
    case "page": {
      // page [key] [player]: write one of its pages now
      const p = pick(1);
      if (!p) return "no player";
      ps(p).notesGiven = true;
      const k = args[0] && args[0] !== "any" ? pages.write(p, { key: args[0] }) : pages.write(p);
      return k ? `${p.name}: page ${k}` : "no page fits";
    }
    case "tally": {
      // tally <key> <n> [player]
      const p = pick(2);
      if (!p) return "no player";
      const s = ps(p);
      if (!s.tally) s.tally = {};
      s.tally[args[0]] = Number(args[1]) || 0;
      markPlayerDirty(p);
      return `${p.name}: tally ${JSON.stringify(s.tally)}`;
    }
    case "hush": {
      // hush [seconds] [player]: a false-alarm silence (tests)
      const p = pick(1);
      if (!p) return "no player";
      hush.begin(p, "", now(), { seconds: Number(args[0]) || 10, falseAlarm: true, test: true });
      return `${p.name}: quiet`;
    }
    case "returnnow": {
      const p = pick(0);
      if (!p) return "no player";
      return returns.returnNow(p) ? "returned" : `nothing to return (tracked ${returns.tracked(p.id)})`;
    }
    case "hushmode":
      DEBUG.hush = args[0] === "real" || args[0] === "false" ? args[0] : "auto";
      return `hush ${DEBUG.hush}`;
    case "nearstrike":
      DEBUG.nearStrike = args[0] === "always" || args[0] === "never" ? args[0] : "auto";
      return `near strike ${DEBUG.nearStrike}`;
    case "lunge":
      DEBUG.lunge = args[0] === "always" || args[0] === "never" ? args[0] : "auto";
      return `lunge ${DEBUG.lunge}`;
    case "charge":
      // charge attack|vanish|auto: what it does when it is charged
      DEBUG.charge = args[0] === "attack" || args[0] === "vanish" ? args[0] : "auto";
      return `charge ${DEBUG.charge}`;
    case "profile": {
      // profile <habit> <count> [player]: what it has seen this player do (tests); "profile clear" forgets it all
      const p = pick(args[0] === "clear" ? 1 : 2);
      if (!p) return "no player";
      const s = ps(p);
      if (args[0] === "clear") {
        s.profile = {};
        s.effect = {};
      } else (s.profile ??= {})[args[0]] = Number(args[1]) || 0;
      markPlayerDirty(p);
      return `${p.name}: profile ${JSON.stringify(s.profile)}`;
    }
    case "standoff":
      // standoff off|short|auto: off = a moment's stare and the encounter ends (tests of other things)
      DEBUG.standoff = args[0] === "off" || args[0] === "short" ? args[0] : "auto";
      return `standoff ${DEBUG.standoff}`;
    case "stalk":
      // stalk hang|ledge|tree|ground|auto: where The Figure at the Edge stands
      DEBUG.stalk = ["hang", "ledge", "tree", "ground"].includes(args[0]) ? args[0] : "auto";
      return `stalk ${DEBUG.stalk}`;
    case "trace":
      DEBUG.trace = args[0] !== "off";
      return `trace ${DEBUG.trace ? "on" : "off"}`;
    case "preset":
      if (!PRESETS[args[0]]) return `presets: ${Object.keys(PRESETS).join(", ")}`;
      updateSettings({ preset: args[0] });
      return `preset ${args[0]}`;
    case "set": {
      // set <key> <value> (tests): numeric/boolean settings; "set off a,b,c" switches encounter types off
      const k = args[0];
      if (k === "off") {
        updateSettings({ off: (args[1] ?? "").split(",").filter(Boolean) });
        return `off=${S().off.join(",")}`;
      }
      const v = args[1] === "true" ? true : args[1] === "false" ? false : Number(args[1]);
      updateSettings({ [k]: v, preset: "custom" });
      return `${k}=${S()[k]}`;
    }
    case "settings":
      if (caller) showLater(() => openSettings(caller));
      return "";
    case "journal":
      if (caller) showLater(() => openJournal(caller, (pl) => director.start(director.byId("vigil"), pl, undefined, true)));
      return "";
    case "tools": {
      const p = pick(0);
      if (!p) return "no player";
      const inv = p.getComponent("minecraft:inventory")?.container;
      /** @type {[string, number][]} */
      const kit = [[ITEMS.notes, 1], [ITEMS.chalk, 16], [ITEMS.lens, 1], [ITEMS.ward, 2], [ITEMS.vestige, 4]];
      for (const [id, n] of kit) safe(() => inv?.addItem(new ItemStack(id, n)));
      return `tools given to ${p.name}`;
    }
    case "sethaunt": {
      // sethaunt [x y z] [player]: make a location the player's home (testing home visits / the vigil)
      const hasXYZ = args.length >= 3 && !isNaN(Number(args[0]));
      const p = pick(hasXYZ ? 3 : 0);
      if (!p) return "no player";
      const l = hasXYZ ? { x: Number(args[0]), y: Number(args[1]), z: Number(args[2]) } : p.location;
      const s = ps(p);
      const d = dimIndex(p.dimension.id);
      s.haunts = s.haunts.filter((h) => !(h[0] === d && h[1] === Math.floor(l.x / 16) && h[2] === Math.floor(l.z / 16)));
      s.haunts.unshift([d, Math.floor(l.x / 16), Math.floor(l.z / 16), 5000, now() - 900, Math.floor(l.y)]);
      markPlayerDirty(p);
      return `${p.name}: haunt at ${V.str(l)}`;
    }
    case "grantpages": {
      const p = pick(1);
      if (!p) return "no player";
      const s = ps(p);
      const n = Math.min(DISCOVERIES.length, parseInt(args[0], 10) || 0);
      for (const id of DISCOVERIES) if (s.disc.length < n && !s.disc.includes(id)) s.disc.push(id);
      markPlayerDirty(p);
      return `${p.name}: ${s.disc.length} pages`;
    }
    case "timewarp": {
      const sec = Number(args[0]) || 0;
      warp(sec);
      return `clock advanced ${sec}s`;
    }
    case "animals":
      // animals: which animals are reacting to it right now, and how (observer/animals.js)
      return `animals: ${animals.status()}`;
    case "notyours":
      // notyours always|never|auto: whether it comes for a creature that hurt you (tests)
      DEBUG.notYours = args[0] === "always" || args[0] === "never" ? args[0] : "auto";
      return `notyours ${DEBUG.notYours}`;
    case "creature": {
      // creature <type id> kin|rival|ignore|default: what a kind of creature is to it (Config Wheel → Other creatures)
      const marks = { ...(S().marks ?? {}) };
      if (!args[0]) return `marks: ${JSON.stringify(marks)}; answering now: ${dominion.status()}`;
      if (["kin", "rival", "ignore", "puppet"].includes(args[1])) marks[args[0]] = /** @type {any} */ (args[1]);
      else delete marks[args[0]];
      updateSettings({ marks });
      return `${args[0]}: ${marks[args[0]] ?? "default"}`;
    }
    case "possess":
      // possess always|never|auto: its puppets' chances (and, "always", shorter waits) (tests)
      DEBUG.possess = args[0] === "always" || args[0] === "never" ? args[0] : "auto";
      return `possess ${DEBUG.possess}`;
    case "herald": {
      // herald always|never|auto — or herald <encounter id> [player]: send a herald ahead of that encounter now
      if (["always", "never", "auto"].includes(args[0])) {
        DEBUG.herald = /** @type {any} */ (args[0]);
        return `herald ${DEBUG.herald}`;
      }
      const p = pick(1);
      if (!p || !director.byId(args[0])) return "usage: herald always|never|auto | herald <encounter> [player]";
      return herald.begin(p, args[0], now()) ? `herald sent for ${args[0]}` : "no creature to send";
    }
    case "puppet": {
      // puppet take [player] (the nearest creature within 16 blocks, standing), release, lurk, hunt, status
      const p = pick(1);
      if (args[0] === "status" || !args[0]) {
        emit("puppet", { what: "status", ids: puppets.all().map((pp) => pp.id), modes: puppets.all().map((pp) => pp.mode) });
        return `puppets: ${puppets.status()}`;
      }
      if (args[0] === "release") {
        puppets.releaseAll("home");
        return "released";
      }
      // tests: as if the game stopped with them held (orphan), then started again (recover)
      if (args[0] === "orphan") return `forgot ${puppets.forgetAll()}`;
      if (args[0] === "recover") return `recovered ${puppets.recoverLoaded()}`;
      // what it has learned of each kind (1.4.0), and forgetting it (tests)
      if (args[0] === "kinds") {
        const k = puppets.kinds();
        const out = Object.fromEntries(Object.entries(k).map(([t, v]) => [t, { ...v, strict: puppets.strict(t), below: puppets.keepBelow(t) }]));
        emit("puppet", { what: "kinds", kinds: out });
        return `kinds: ${JSON.stringify(out)}`;
      }
      if (args[0] === "forgetkinds") {
        puppets.forgetKinds();
        return "forgot the kinds";
      }
      if (!p) return "no player";
      if (args[0] === "pack") {
        // its pack, now: the creatures that answer to it within 24 blocks hunt them as one (tests)
        const ents = (safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 24, families: ["monster"] }), []) ?? [])
          .filter((x) => !x.typeId.startsWith("observer:") && !puppets.isPuppet(x));
        return `pack of ${possession.packHunt(p, ents)}`;
      }
      if (args[0] === "take") {
        const e = (safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 16, excludeTypes: ["minecraft:player", "minecraft:item"] }), []) ?? [])
          .filter((x) => !x.typeId.startsWith("observer:") && !puppets.isPuppet(x))
          .sort((a, b) => V.dist(a.location, p.location) - V.dist(b.location, p.location))[0];
        const pp = e && puppets.take(e, "dev", { p, mode: "stand", seconds: 120 });
        return pp ? `took ${e.typeId}` : "nothing to take";
      }
      for (const pp of puppets.all()) if (["lurk", "hunt", "follow", "mirror", "stand"].includes(args[0])) puppets.setMode(pp, /** @type {any} */ (args[0]), { keep: 8 });
      return `puppets: ${puppets.status()}`;
    }
    case "night": {
      // night [player]: the night they all turn, now (stage 5, at home)
      const p = pick(0);
      if (!p) return "no player";
      return possession.nightNow(p) ? "they turn" : "not here (stage 5, home needed)";
    }
    case "talk": {
      // talk always|never|auto | talk say <key> [player] | talk ask [index] [player] | talk fourth <joined|own_name|static> [player]
      // | talk act <show|angry|inside|knock|calm> [player]   (1.5.0)
      if (["always", "never", "auto"].includes(args[0])) {
        DEBUG.talk = /** @type {any} */ (args[0]);
        return `talk ${DEBUG.talk}`;
      }
      const p = pick(2);
      if (!p) return "no player";
      if (args[0] === "say") return talk.say(p, /** @type {any} */ (args[1] ?? "low")) ? "said" : "nothing said";
      if (args[0] === "ask") {
        talk.ask(p, args[1] !== undefined ? Number(args[1]) : undefined).catch(() => {});
        return "asked";
      }
      if (args[0] === "fourth") return talk.fourth(p, /** @type {any} */ (args[1])) ? "done" : "off";
      if (args[0] === "act") {
        safe(() => talk.hooks.act?.(p, args[1] ?? "show"));
        return `acted ${args[1]}`;
      }
      return "usage: talk always|never|auto | say <key> | ask [i] | fourth <kind> | act <what>";
    }
    case "takeover": {
      // takeover [player]: every creature around them is its, at once (1.5.0)
      const p = pick(0);
      if (!p) return "no player";
      return `took ${possession.takeoverFor(p)}`;
    }
    case "corrupt": {
      // corrupt [player]: the ground around them breaks up for a moment (1.5.0)
      const p = pick(0);
      if (!p) return "no player";
      return `corrupted ${corrupt(p)}`;
    }
    case "ahead":
      // ahead auto|never: cutting ahead of someone running, and glitching along its route when stuck (tests)
      DEBUG.ahead = args[0] === "never" ? "never" : "auto";
      return `ahead ${DEBUG.ahead}`;
    case "dwellers": {
      // dwellers on|off [name|all] | status | send <name> [player] (1.6.0) | sb_wits | sb_escaped (1.7.0)
      const sub = args[0] ?? "status";
      if (sub === "on" || sub === "off") {
        const names = !args[1] || args[1] === "all" ? dwellerLink.DWELLERS.map((d) => d.name) : [args[1]];
        for (const n of names) dwellerLink.setOn(n, sub === "on");
        return `dwellers ${sub}: ${names.join(",")}`;
      }
      if (sub === "seen") {
        const seen = dwellerLink.seen(args[1]);
        emit("dweller", { what: "seen", name: args[1], players: seen });
        return `seen ${args[1]}: ${seen.join(",") || "nobody"}`;
      }
      if (sub === "send") {
        const p = pick(2);
        if (!p) return "no player";
        return `send ${args[1]}: ${String(dwellerLink.sendNow(args[1], p))}`;
      }
      if (sub === "brine_entrance") {
        // dwellers brine_entrance [player] (1.7.1, tests): a way down into the Stillwater Caves near them, now
        const p = pick(1);
        if (!p) return "no player";
        return `brinesleeper entrance: ${String(dwellerLink.brEntrance(p))}`;
      }
      if (sub === "brine_scene") {
        // dwellers brine_scene <name> [player] (1.7.1, tests): one of the Brinesleeper's scenes, staged now
        const p = pick(2);
        if (!p) return "no player";
        return `brinesleeper scene ${args[1]}: ${String(dwellerLink.brScene(p, args[1]))}`;
      }
      if (sub === "sb_nograce") {
        // dwellers sb_nograce [player] (1.8.0, tests): its grace after they spawned is over
        const p = pick(1);
        if (!p) return "no player";
        dwellerLink.sbNoGrace(p);
        return `shaftbreaker: no grace for ${p.name}`;
      }
      if (sub === "sb_orphan") {
        // dwellers sb_orphan <dist> [player] (1.8.0, tests): one of its own with nothing driving it, as after a restart
        const p = pick(2);
        if (!p) return "no player";
        return `shaftbreaker orphan: ${dwellerLink.sbOrphan(p, parseFloat(args[1]) || 10)}`;
      }
      if (sub === "sb_stop") {
        // dwellers sb_stop (1.7.0, tests): whatever the Shaftbreaker is doing ends, and it is gone
        dwellerLink.sbStop();
        return "shaftbreaker stopped";
      }
      if (sub === "sb_wits" || sub === "sb_escaped") {
        // dwellers sb_wits [player] | sb_escaped <n> [player] (1.7.0, tests): the Shaftbreaker and the surface
        const p = pick(sub === "sb_wits" ? 1 : 2);
        if (!p) return "no player";
        const w = sub === "sb_wits" ? dwellerLink.sbWits(p) : dwellerLink.sbEscaped(p, parseInt(args[1], 10) || 0);
        emit("dweller", { what: "sb_wits", name: "shaftbreaker", player: p.name, ...w });
        return `shaftbreaker and ${p.name}: ${JSON.stringify(w)}`;
      }
      return dwellerLink.DWELLERS.map((d) => `${d.name}=${dwellerLink.isOn(d) ? "on" : "off"} often=${d.getOften()} danger=${d.getDanger()}`).join(" ");
    }
    case "channel": {
      // channel play <src> <track> | stop <src> | take | release [player] — the shared music channel (1.6.0, tests)
      const p = pick(args[0] === "play" ? 3 : args[0] === "stop" ? 2 : 1);
      if (!p) return "no player";
      if (args[0] === "play") channel.musicPlay(args[1], p, args[2], { loop: true, fade: 0.5 });
      else if (args[0] === "stop") channel.musicStop(args[1], p);
      else if (args[0] === "take") channel.observerTake(p);
      else if (args[0] === "release") channel.observerRelease(p);
      return `channel ${args.join(" ")}`;
    }
    case "rift": {
      // rift build | open [player] | skydown | blink|jumpscare|nightmare [player] | blood | close | enter [player] | leave [player] | hunt [player] | hunting on|auto | status
      // (1.6.0): lay the realm out again; a rift opened near them now; shut; through it and back at once; its next
      // round in there now; its hunt going on while the director is paused (tests); where things stand
      const sub = args[0] ?? "status";
      const p = pick(1);
      if (sub === "build") {
        realm.build().then((ok) => emit("rift", { what: "build_done", ok }));
        return "rift: laying it out";
      }
      if (sub === "open") {
        if (!p) return "no player";
        riftPortal.openNear(p, { force: true }).then((r) => emit("rift", { what: "open_result", result: r }));
        return `rift: opening near ${p.name}`;
      }
      if (sub === "blink" || sub === "jumpscare" || sub === "nightmare") {
        // rift blink|jumpscare|nightmare [player] (1.8.0, tests): its true form blinks toward them / is in their face;
        // their figures in the mist, a flicker and a far-off sound now
        if (!p) return "no player";
        if (sub === "blink") return `rift blink: ${riftTrue.blink(p)}`;
        if (sub === "jumpscare") return `rift jumpscare: ${riftTrue.jumpscare(p, true)}`;
        riftNightmare.hurry(p);
        return `rift nightmare for ${p.name}`;
      }
      if (sub === "blood") {
        // rift blood (1.8.0, tests): the rain red now
        riftNightmare.hurryBlood();
        return "rift: blood rain";
      }
      if (sub === "skydown") {
        // (1.8.0) take the 1.7.1 sky box down (tests: whether or not this world had it)
        realm.takeSkyDown(true).then((ok) => emit("rift", { what: "skydown_done", ok }));
        return "rift: taking the sky box down";
      }
      if (sub === "close") {
        riftPortal.close("command");
        return "rift: closed";
      }
      if (sub === "enter") return p ? `rift enter: ${riftPortal.testEnter(p)}` : "no player";
      if (sub === "leave") return p ? `rift leave: ${riftPortal.testLeave(p)}` : "no player";
      if (sub === "hunt") {
        if (!p) return "no player";
        riftHunt.hurry(p);
        return `rift: its next round for ${p.name} now`;
      }
      if (sub === "hunting") {
        DEBUG.riftHunt = args[1] === "on" ? "on" : "auto";
        return `rift hunting ${DEBUG.riftHunt}`;
      }
      const r = realm.current();
      const st = riftPortal.status();
      emit("rift", { what: "status", ...st, level: riftHunt.level(), setting: S().rift, gen: r?.gen ?? 0, church: r?.church, castle: r?.castle, places: r?.places });
      return `rift: open ${st.open} phase ${st.phase} next ${st.next}s; realm gen ${r?.gen ?? "-"} church ${JSON.stringify(r?.church)} castle ${JSON.stringify(r?.castle)} building ${realm.isBuilding()}`;
    }
    case "riftprobe": {
      // riftprobe: is the rift dimension there? (1.6.0)
      const d = riftDim.rift();
      return d ? `rift ok ${d.id}` : `rift missing ${riftDim.riftFailure()}`;
    }
    case "eyes":
      // eyes always|never|auto: the Mire's eyeblooms watching players anywhere / not at all / in the Mire (1.5.1)
      DEBUG.eyes = args[0] === "always" ? "always" : args[0] === "never" ? "never" : "auto";
      return `eyes ${DEBUG.eyes}`;
    case "pace":
      // pace auto|off|<movement value>: its speed coming at someone follows theirs; off: the old fixed speeds;
      // a number: that movement value (calibration) (1.5.1)
      DEBUG.pace = args[0] === "off" ? "off" : Number(args[0]) > 0 ? String(Number(args[0])) : "auto";
      return `pace ${DEBUG.pace}`;
    case "ambient":
      // ambient auto|never: the world breaking up and the takeover on their own (tests)
      DEBUG.ambient = args[0] === "never" ? "never" : "auto";
      return `ambient ${DEBUG.ambient}`;
    case "glitch":
      // glitch always|never|auto: its puppets' glitches (tests)
      DEBUG.glitch = args[0] === "always" || args[0] === "never" ? args[0] : "auto";
      return `glitch ${DEBUG.glitch}`;
    case "hideout": {
      // hideout [player] | hideout clear [player]: where they got away from it (it waits there) (1.5.0)
      const clear = args[0] === "clear";
      const p = pick(clear ? 1 : 0);
      if (!p) return "no player";
      const s = ps(p);
      if (clear) s.hideouts = [];
      else s.hideouts = [...(s.hideouts ?? []), [dimIndex(p.dimension.id), Math.round(p.location.x), Math.round(p.location.y), Math.round(p.location.z), Math.round(now())]].slice(-4);
      markPlayerDirty(p);
      return `hideouts ${JSON.stringify(s.hideouts)}`;
    }
    case "bringback":
      // bringback on|off: whether it brings back a puppet something else removed (tests clear creatures away)
      DEBUG.bringBack = args[0] === "off" ? "off" : "on";
      return `bringback ${DEBUG.bringBack}`;
    case "mine":
      // mine always|never|auto: whether it stops another creature coming for you (1.4.0, tests)
      DEBUG.mine = args[0] === "always" || args[0] === "never" ? args[0] : "auto";
      return `mine ${DEBUG.mine}`;
    case "procession": {
      // procession [player]: the villagers near them walk out and stand in a line, now (1.4.0)
      const p = pick(0);
      if (!p) return "no player";
      return possession.processionNow(p) ? "they walk out" : "not here (three villagers within 64 blocks needed)";
    }
    case "mireat": {
      // mireat <x> <z> | clear: where it thinks its home is (the procession faces it) (tests)
      if (args[0] === "clear") delete W.mireAt;
      else if (args.length >= 2) W.mireAt = [Number(args[0]), Number(args[1])];
      markWorldDirty();
      return `mire at ${JSON.stringify(W.mireAt ?? null)}`;
    }
    case "whisper":
      // whisper always|never|auto: whether it whispers when it is close and unseen (tests)
      DEBUG.whisper = args[0] === "always" || args[0] === "never" ? args[0] : "auto";
      return `whisper ${DEBUG.whisper}`;
    case "paralysis":
      // paralysis always|never|auto: whether a sleeping player wakes unable to move (tests)
      DEBUG.paralysis = args[0] === "always" || args[0] === "never" ? args[0] : "auto";
      return `paralysis ${DEBUG.paralysis}`;
    case "wards": {
      validateWards();
      return `wards ${W.wards.length}: ` + W.wards.map((w) => w.join(",")).join(" ");
    }
    case "ledger": {
      return `ledger ${ledger.count()}: ` + ledger.all().slice(0, 12).map((e) => `${e.kind}@${e.x},${e.y},${e.z}#${e.enc}`).join(" ");
    }
    case "mirepage": {
      // mirepage <0-7|all|clear> [player]: read a Weeping Mire torn page without the form
      const p = pick(1);
      if (!p) return "no player";
      const how = args[0] === "all" || args[0] === "clear" ? args[0] : "page";
      const idx = how === "page" ? Math.max(0, Math.min(7, parseInt(args[0], 10) || 0)) : 7;
      const r = mire.readNow(p, idx, how);
      return `${p.name}: torn pages ${r.found}/8${r.all ? " (all)" : ""}`;
    }
    case "weights": {
      // weights [player]: what the director would choose from here, and why
      const p = pick(0);
      if (!p) return "no player";
      const c = context(p);
      const s = ps(p);
      /** @type {Record<string, number>} */
      const w = {};
      for (const d of director.REGISTRY) {
        const x = director.eligibleWeight(d, s, c);
        if (x > 0) w[d.id] = Math.round(x * 10) / 10;
      }
      const eff = effectiveStage(s, c);
      emit("weights", { player: p.name, mire: c.mire, stage: s.stage, eff, mood: moodFactor(c), weights: w });
      return `${p.name}: mire ${c.mire} stage ${s.stage} (acts as ${eff}) mood ${moodFactor(c).toFixed(2)} ${JSON.stringify(w)}`;
    }
    case "dump": {
      const p = pick(0);
      return p ? JSON.stringify(ps(p)).slice(0, 1500) : "no player";
    }
    default:
      return `unknown command ${name}`;
  }
}

function reply(caller, msg) {
  if (!msg) return;
  if (caller) safe(() => caller.sendMessage(msg));
  console.warn(`[Observer] ${msg.replace(/§./g, "")}`);
}

export function register() {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (!ev.id.startsWith("observer:")) return;
    const name = ev.id.slice("observer:".length);
    const args = ev.message.trim().length ? ev.message.trim().split(/\s+/) : [];
    const caller = ev.sourceEntity && ev.sourceEntity.typeId === "minecraft:player" ? /** @type {Player} */ (ev.sourceEntity) : undefined;
    const t0 = Date.now();
    reply(caller, run(name, args, caller));
    if (DEBUG.trace && Date.now() - t0 >= 25) console.warn(`[Observer] slow command ${name}: ${Date.now() - t0} ms`);
  });
}

const DESCRIPTIONS = {
  "status": "Show The Observer's state for a player",
  "trigger": "Force a specific encounter (testing)",
  "stage": "Set a player's Observer stage (testing)",
  "skipgrace": "End a player's grace period now (testing)",
  "reset": "Forget everything The Observer knows about a player",
  "restore": "Restore every block The Observer changed",
  "abort": "Abort running encounters",
  "debug": "Toggle developer tracing",
  "preset": "Apply a settings preset",
  "settings": "Open The Observer settings",
  "journal": "Open your Field Notes",
  "tools": "Give The Observer tool set (testing)"
};

/** Custom slash commands (registered during startup). */
export function registerCommands(registry) {
  registry.registerEnum("observer:encounter", director.REGISTRY.map((d) => d.id));
  registry.registerEnum("observer:preset", Object.keys(PRESETS));
  const P = CustomCommandParamType;
  const defs = [
    { name: "status", cheats: false, opt: [{ name: "player", type: P.PlayerSelector }] },
    { name: "trigger", cheats: true, man: [{ name: "observer:encounter", type: P.Enum }], opt: [{ name: "player", type: P.PlayerSelector }] },
    { name: "stage", cheats: true, man: [{ name: "stage", type: P.Integer }], opt: [{ name: "player", type: P.PlayerSelector }] },
    { name: "skipgrace", cheats: true, opt: [{ name: "player", type: P.PlayerSelector }] },
    { name: "reset", cheats: true, opt: [{ name: "player", type: P.PlayerSelector }] },
    { name: "restore", cheats: false },
    { name: "abort", cheats: true },
    { name: "debug", cheats: true, man: [{ name: "enabled", type: P.Boolean }] },
    { name: "preset", cheats: false, man: [{ name: "observer:preset", type: P.Enum }] },
    { name: "settings", cheats: false },
    { name: "journal", cheats: false, perm: CommandPermissionLevel.Any },
    { name: "tools", cheats: true, opt: [{ name: "player", type: P.PlayerSelector }] },
  ];
  for (const d of defs) {
    registry.registerCommand({
      name: `observer:${d.name}`,
      description: DESCRIPTIONS[d.name] ?? d.name,
      permissionLevel: d.perm ?? CommandPermissionLevel.GameDirectors,
      cheatsRequired: d.cheats,
      mandatoryParameters: d.man ?? [],
      optionalParameters: d.opt ?? [],
    }, (origin, ...vals) => {
      const caller = origin.sourceEntity && origin.sourceEntity.typeId === "minecraft:player" ? /** @type {Player} */ (origin.sourceEntity) : undefined;
      const args = vals.map((v) => (Array.isArray(v) ? (v[0]?.name ?? "") : typeof v === "boolean" ? (v ? "on" : "off") : String(v)));
      system.run(() => reply(caller, run(d.name, args, caller)));
      return { status: CustomCommandStatus.Success };
    });
  }
}
