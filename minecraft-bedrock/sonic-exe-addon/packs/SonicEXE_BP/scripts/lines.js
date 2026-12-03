// Things he says. {name}, {x}... are filled in from what he knows about you.
import { world, system } from "@minecraft/server";
import { safe, pick, prettyItem, allPlayers } from "./util.js";

/** Things they noticed recently, per player: memory.get(playerId)[key] = value. */
const memory = new Map();
export function remember(playerId, key, value) {
  if (!memory.has(playerId)) memory.set(playerId, {});
  memory.get(playerId)[key] = value;
}
const recall = (playerId, key) => memory.get(playerId)?.[key];

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const VALUABLE = /^minecraft:(diamond|emerald|netherite_ingot|gold_ingot|iron_ingot|totem_of_undying|enchanted_golden_apple|golden_apple|ender_pearl)$/;
const FOOD = /(bread|beef|porkchop|chicken|mutton|cod|salmon|apple|carrot|potato|stew|cookie|melon_slice|pie|berries|kelp|rabbit)/;

function inventoryOf(player) {
  const out = { valuables: {}, food: 0, totems: 0 };
  const c = safe(() => player.getComponent("minecraft:inventory").container);
  if (!c) return out;
  for (let i = 0; i < (safe(() => c.size, 0) ?? 0); i++) {
    const it = safe(() => c.getItem(i));
    if (!it) continue;
    if (VALUABLE.test(it.typeId)) out.valuables[prettyItem(it.typeId)] = (out.valuables[prettyItem(it.typeId)] ?? 0) + it.amount;
    if (FOOD.test(it.typeId)) out.food += it.amount;
    if (it.typeId === "minecraft:totem_of_undying") out.totems += it.amount;
  }
  return out;
}

/** The real world: their clock, their device, how they hold it. */
function realWorld(player) {
  const d = new Date();
  const h = d.getHours(), m = d.getMinutes();
  const time = `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  return {
    time, hour: h, weekday: DAYS[d.getDay()],
    platform: safe(() => String(player.clientSystemInfo.platformType), ""),
    input: safe(() => String(player.inputInfo.lastInputModeUsed), ""),
  };
}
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
    biome: safe(() => player.dimension.getBiome(loc).id.replace(/^minecraft:/, "").replace(/_/g, " "), ""),
    light: safe(() => player.dimension.getLightLevel({ x: Math.floor(loc.x), y: Math.floor(loc.y + 1), z: Math.floor(loc.z) }), 15) ?? 15,
    armor: safe(() => {
      const id = player.getComponent("minecraft:equippable").getEquipment("Chest")?.typeId ?? "";
      return /_chestplate$/.test(id) ? id.replace(/^minecraft:/, "").replace(/_chestplate$/, "") : "";
    }, "") ?? "",
    minutes: Math.floor((system.currentTick - (recall(player.id, "joined") ?? system.currentTick)) / 1200),
    chest: recall(player.id, "chest"),
    inv: inventoryOf(player),
    ...realWorld(player),
  };
}

/** Lines only something omniscient could say. Shared by both of them. */
function knowingLines(k) {
  const lines = [];
  if (k.hour >= 0 && k.hour < 5) lines.push("It's {time}. Why are you still awake, {name}?", "{time}. Everyone else is asleep. It's just us.");
  else if (k.hour < 12) lines.push("Good morning, {name}. It's {time} where you are.", "{time}. I watched you wake up.");
  else if (k.hour < 18) lines.push("It's {time}. Broad daylight won't help you.", "{time} on a {weekday}. You should be outside, {name}.");
  else lines.push("It's {time}. It's getting dark where you are too, isn't it?", "{time}. Lock your door. Your real one.");
  lines.push("Happy {weekday}, {name}.");
  if (k.platform === "Mobile") lines.push("Playing on your phone in the dark? Look up from the screen.", "Your screen is so small. I'm right behind it.");
  if (k.platform === "Desktop") lines.push("I can see you through your monitor.", "Don't look at the reflection in your screen.");
  if (k.platform === "Console") lines.push("Put the controller down. Look behind your TV.", "Your TV is on. So am I.");
  if (k.input === "Touch") lines.push("Your thumb is shaking.");
  if (k.input === "KeyboardAndMouse") lines.push("Take your hand off the mouse.");
  if (k.input === "Gamepad") lines.push("I can feel the controller shaking.");
  if (k.biome) lines.push("This {biome} used to be pretty.", "I like this {biome}. Quiet. Nobody will hear you.");
  if (k.light <= 4) lines.push("You're standing in the dark. Good.", "It's so dark where you are. I like it.");
  if (k.armor) lines.push("{armor} armor? Cute.", "I'll go through that {armor} like paper.");
  if (k.minutes >= 10) lines.push("You've been playing for {minutes} minutes. Take a break. I won't.");
  const vals = Object.entries(k.inv?.valuables ?? {}).sort((a, b) => b[1] - a[1]);
  if (vals.length) lines.push(`${vals[0][1]} ${vals[0][0]} in your pockets. Count them again.`, `Nice ${vals[0][0]}. I'll take it off your body.`);
  if (k.inv && k.inv.food === 0) lines.push("No food left? You must be so hungry, {name}.");
  if (k.inv?.totems) lines.push("A totem won't bring you back from me.");
  if (k.chest && k.chest.item) lines.push(`${k.chest.n} ${k.chest.item} in that chest at ${k.chest.x} ${k.chest.y} ${k.chest.z}. I counted.`);
  else if (k.chest) lines.push(`I saw you open that chest at ${k.chest.x} ${k.chest.y} ${k.chest.z}.`);
  return lines;
}

const fill = (s, k) => s.replace(/\{(\w+)\}/g, (_, key) => String(k[key] ?? ""));

/** A chat line that proves he is watching. */
export function omniscientLine(player) {
  const k = knowledge(player);
  // Lord X: short, slow, close to your ear
  const lines = [
    "I see you, {name}.",
    "{x} {y} {z}. Nice place. Thin walls.",
    "Turn around, {name}.",
    "You let me in. Mistake.",
    "You can't close the game. I am the game.",
    "{name}. {name}. {name}.",
    "Closer than you think.",
    "Hear that? Your heart. Racing.",
    "Run. It makes the meat tender.",
    "Day {day}. I haven't blinked.",
    "Your pulse. I can taste it from here.",
    "Don't look behind you.",
    "I can smell you.",
    "So fragile.",
    "I'll wear your bones.",
    "None of this is real. Except me.",
    "I'm in every shadow.",
    "Watching. Always.",
  ];
  if (k.held) lines.push("That {held} won't save you.", "Drop the {held}. It's embarrassing.");
  if (k.deaths > 0) lines.push("Died {deaths} times. Again? Bleed slower this time.");
  if (k.exeDeaths > 0) lines.push("I've opened you up {exeDeaths} times. I counted every one.");
  if (k.mined > 30) lines.push("{mined} blocks dug. Dig one more. Your size.");
  if (k.placed > 30) lines.push("{placed} blocks placed. Walls. Cute.");
  if (k.kills > 5) lines.push("{kills} kills. You're starting to look like me.");
  if (k.hp <= 8) lines.push("{hp} health. I can smell the blood.");
  if (k.bed) lines.push("Your bed is at {bed}. I sleep there when you don't.", "I sat on your bed at {bed}. It's still warm.");
  if (k.underground) lines.push("Dark down there. Good. Nobody hears you.", "Hiding in stone? I can smell you through it.");
  if (k.other) lines.push("I can see {other} too.", "{other} can't help you. {other} can't even help themself.");
  if (k.alone) lines.push("All alone, {name}.", "Nobody's coming.");
  if (k.dim === "nether") lines.push("Fire? I was born in worse.");
  if (k.since > 0) lines.push("{since} days together. I haven't left once.");
  // half the time, something only he could possibly know
  const knowing = knowingLines(k);
  return fill(pick(Math.random() < 0.5 && knowing.length ? knowing : lines), k);
}

/** Xoniezer's version: colder, and he knows the same things. */
export function xOmniscientLine(player) {
  const k = knowledge(player);
  // Goku Black: calm, elegant, a god looking down at an insect
  const lines = knowingLines(k).concat([
    "I know where you sleep, {name}. Mortals always sleep.", "{x} {y} {z}. Such a small world you've built.",
    "Every save file. Every world. Every dimension. Mine.", "Your heart stopped {deaths} times, {name}. Each time, I watched.",
    "Close the game, mortal. My strings reach further than that.", "A world without mortals. How ideal.",
    "Your existence is the sin, {name}.", "I watch you the way you watch ants.",
  ]);
  return fill(pick(lines), k);
}

export const WHISPERS = ["behind you", "i see you", "come closer", "join the others", "never alone", "why run", "look. at. me.", "too late", "hello",
  "i can smell you", "so fragile", "your bones", "open up"];

export const SIGN_TEXTS = [
  "I SEE YOU\n{name}",
  "HELLO.\n{name}",
  "YOU'RE TOO\nSLOW",
  "I AM\nGOD",
  "TURN\nAROUND",
  "WANT TO\nPLAY?",
  "NO\nESCAPE",
  "I WAS\nHERE",
  "MY WORLD\nYOUR GRAVE",
  "I'LL WEAR\nYOUR BONES",
  "ONLY\nTHROUGH ME",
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
    { q: "Play with me.", a: [["Yes", "game", "Good. Don't break too fast."], ["No", "hunt", "That wasn't a question."]] },
    { q: "Are you scared?", a: [["Yes", "laugh", "Good. Fear makes the meat tender."], ["No", "scare", "We'll fix that."]] },
    { q: "Why run? You'll just die tired.", a: [["I'm not running.", "illusions", "Liar."], ["Leave me alone!", "glitch", "Never."]] },
    { q: "Hear that? Your heart. Racing.", a: [["...yes", "scare", "Now hear this."], ["I don't hear anything.", "possess", "Liar. Look. At. Me."]] },
    { q: "Do you trust me?", a: [["Yes", "heal_wither", "You shouldn't."], ["No", "nothing", "Smart. It won't save you."]] },
    { q: "Which hand?", a: [["Left", Math.random() < 0.5 ? "gift" : "tentacles", "Hehe..."], ["Right", Math.random() < 0.5 ? "gift" : "tentacles", "Hehe..."]] },
    { q: "Want to see my world? My world. Your grave.", a: [["Yes", "rift", "Welcome home."], ["No", "rift", "I wasn't asking."]] },
    { q: "What's your name?", a: [[k.name, "laugh", `I know, ${k.name}. I'll carve it somewhere.`], ["I won't tell you.", "laugh", `You don't have to, ${k.name}.`]] },
    { q: "Is anyone with you?", a: [["Yes", k.alone ? "liar" : "laugh", k.alone ? "Liar. You're all alone." : `I know. I can see ${k.other}.`],
      ["No", k.alone ? "laugh" : "liar", k.alone ? "I know. Nobody's coming." : `Liar. I can see ${k.other}.`]] },
    { q: "Fun, isn't it?", a: [["Yes", "game", "Then let's keep going."], ["No", "hunt", "Then scream. It helps. Me."]] },
  ];
  return qs;
}
