// Things he says. {name}, {x}... are filled in from what he knows about you.
import { world } from "@minecraft/server";
import { safe, pick, prettyItem, allPlayers } from "./util.js";
import { pdata, worldState } from "./store.js";

export function knowledge(player) {
  const d = pdata(player);
  const loc = player.location;
  const held = safe(() => player.getComponent("minecraft:equippable").getEquipment("Mainhand"));
  const hp = safe(() => player.getComponent("minecraft:health").currentValue, 20);
  const spawn = safe(() => player.getSpawnPoint());
  const others = allPlayers().filter((p) => p.id !== player.id).map((p) => p.name);
  return {
    name: player.name,
    x: Math.round(loc.x), y: Math.round(loc.y), z: Math.round(loc.z),
    held: held ? prettyItem(held.typeId) : "",
    hp: Math.ceil(hp),
    deaths: d.deaths ?? 0,
    exeDeaths: d.exeDeaths ?? 0,
    mined: d.mined ?? 0,
    placed: d.placed ?? 0,
    kills: d.kills ?? 0,
    day: safe(() => world.getDay(), 0),
    since: Math.max(0, safe(() => world.getDay(), 0) - Math.floor((worldState().awakenedAt ?? 0) / 24000)),
    bed: spawn ? `${Math.round(spawn.x)} ${Math.round(spawn.z)}` : "",
    other: others.length ? pick(others) : "",
    alone: others.length === 0,
    underground: loc.y < 45,
    dim: player.dimension.id.replace("minecraft:", ""),
  };
}

const fill = (s, k) => s.replace(/\{(\w+)\}/g, (_, key) => String(k[key] ?? ""));

/** A chat line that proves he is watching. */
export function omniscientLine(player) {
  const k = knowledge(player);
  const lines = [
    "I see you, {name}.",
    "Nice place at {x} {y} {z}.",
    "Turn around, {name}.",
    "Why did you let me in?",
    "You can't close the game. I am the game.",
    "{name}. {name}. {name}.",
    "I'm closer than you think.",
    "Do you hear that? That's me.",
    "Stop running. It only makes it more fun.",
    "Day {day}. I haven't blinked once.",
    "Your heart is beating so fast.",
    "Don't look behind you.",
  ];
  if (k.held) lines.push("That {held} won't save you.", "Put the {held} down. It won't help.");
  if (k.deaths > 0) lines.push("You've died {deaths} times. Want to try again?");
  if (k.exeDeaths > 0) lines.push("I've killed you {exeDeaths} times. I counted.");
  if (k.mined > 30) lines.push("{mined} blocks mined... are you digging your own grave?");
  if (k.placed > 30) lines.push("{placed} blocks placed. Walls won't keep me out.");
  if (k.kills > 5) lines.push("{kills} things killed. You're just like me.");
  if (k.hp <= 8) lines.push("Only {hp} health left. Shame.");
  if (k.bed) lines.push("Your bed is at {bed}. I like it there.", "I sat on your bed at {bed}. It's still warm.");
  if (k.underground) lines.push("It's so dark down there, isn't it?", "Hiding underground? I can see through stone.");
  if (k.other) lines.push("I can see {other} too.", "{other} can't help you.");
  if (k.alone) lines.push("You're all alone, {name}.", "Nobody is coming to save you.");
  if (k.dim === "nether") lines.push("You think fire scares me?");
  if (k.since > 0) lines.push("I've been with you for {since} days now.");
  return fill(pick(lines), k);
}

export const WHISPERS = ["behind you", "i see you", "come closer", "join me", "you are not alone", "why are you running", "look at me", "it's too late", "hello"];

export const SIGN_TEXTS = [
  "I SEE YOU\n{name}",
  "HELLO.\n{name}",
  "YOU'RE TOO\nSLOW",
  "I AM\nGOD",
  "TURN\nAROUND",
  "WANT TO\nPLAY?",
  "NO\nESCAPE",
  "I WAS\nHERE",
];

export function signText(player) {
  return fill(pick(SIGN_TEXTS), knowledge(player));
}

/**
 * Questions. Each answer names an outcome the director carries out.
 * Outcomes: hunt, rift, tentacles, illusions, possess, gift, laugh, nothing,
 *           game, glitch, scare, liar, heal_wither.
 */
export function questions(player) {
  const k = knowledge(player);
  const qs = [
    { q: "Do you want to play with me?", a: [["Yes", "game", "Good. Let's play."], ["No", "hunt", "That wasn't a question."]] },
    { q: "Are you scared?", a: [["Yes", "laugh", "You should be."], ["No", "scare", "Let's change that."]] },
    { q: "Why are you running?", a: [["I'm not.", "illusions", "Liar."], ["Leave me alone!", "glitch", "Never."]] },
    { q: "Can you hear me?", a: [["Yes", "scare", "Good. Then listen: I'm right behind you."], ["...", "possess", "Look at me when I talk to you."]] },
    { q: "Do you trust me?", a: [["Yes", "heal_wither", "You shouldn't."], ["No", "nothing", "Smart. For now."]] },
    { q: "Which hand?", a: [["Left", Math.random() < 0.5 ? "gift" : "tentacles", "Hehe..."], ["Right", Math.random() < 0.5 ? "gift" : "tentacles", "Hehe..."]] },
    { q: "Want to see my world?", a: [["Yes", "rift", "Welcome."], ["No", "rift", "I wasn't asking."]] },
    { q: "What's your name?", a: [[k.name, "laugh", `I know, ${k.name}. I've always known.`], ["I won't tell you.", "laugh", `You don't have to, ${k.name}.`]] },
    { q: "Is anyone with you?", a: [["Yes", k.alone ? "liar" : "laugh", k.alone ? "Liar. You're all alone." : `I know. I can see ${k.other}.`],
      ["No", k.alone ? "laugh" : "liar", k.alone ? "I know." : `Liar. I can see ${k.other}.`]] },
    { q: "Isn't this fun?", a: [["Yes", "game", "Then let's keep going."], ["No", "hunt", "Then let me make it fun."]] },
  ];
  return qs;
}
