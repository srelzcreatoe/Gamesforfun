// Persistent settings and state, kept in dynamic properties as JSON.
import { world } from "@minecraft/server";
import { safe } from "./util.js";

const CFG_KEY = "sonicexe:config";
const WORLD_KEY = "sonicexe:world";
const PLAYER_KEY = "sonicexe:p";

export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,      // master switch for the haunting
  frequency: 3,       // 1 (rare) .. 5 (relentless)
  brutality: 3,       // 1 (mild) .. 5 (merciless)
  riftMinutes: 20,    // 0 = rifts off
  chat: true,         // chat messages
  questions: true,    // pop-up questions
  jumpscares: true,
  tentacles: true,
  manipulation: true, // torches, doors, signs, time of day
  pranks: true,       // shuffling your hotbar
  music: true,
  fakeMessages: true, // fake joins / fake deaths
  xEnabled: true,     // Xoniezer haunts too (once his disc is played)
  zones: true,        // their zones rot pieces of the Overworld
  flashes: true,      // strobing screen flashes (turn off for photosensitivity)
});

const DEFAULT_WORLD = { awakened: false, awakenedAt: 0, banishTicks: 0, riftCountdown: 0, riftVersion: 0, defeats: 0,
  xAwakened: false, xBanishTicks: 0, xDefeats: 0, structures: {} };
const DEFAULT_PLAYER = {
  gifted: false, deaths: 0, exeDeaths: 0, mined: 0, placed: 0, kills: 0,
  inRift: false, ret: null, lastBig: 0, seen: 0,
};

let cfg;
let ws;
const players = new Map();
const dirty = new Set();

function readJson(holder, key, def) {
  const raw = safe(() => holder.getDynamicProperty(key));
  if (typeof raw !== "string") return { ...def };
  const parsed = safe(() => JSON.parse(raw));
  return parsed && typeof parsed === "object" ? { ...def, ...parsed } : { ...def };
}

export function config() {
  if (!cfg) cfg = readJson(world, CFG_KEY, DEFAULT_CONFIG);
  return cfg;
}

export function saveConfig(next) {
  cfg = { ...DEFAULT_CONFIG, ...next };
  cfg.frequency = Math.max(1, Math.min(5, Math.round(cfg.frequency)));
  cfg.brutality = Math.max(1, Math.min(5, Math.round(cfg.brutality)));
  cfg.riftMinutes = Math.max(0, Math.min(60, Math.round(cfg.riftMinutes)));
  safe(() => world.setDynamicProperty(CFG_KEY, JSON.stringify(cfg)));
  return cfg;
}

export function worldState() {
  if (!ws) ws = readJson(world, WORLD_KEY, DEFAULT_WORLD);
  return ws;
}

export function saveWorld() {
  safe(() => world.setDynamicProperty(WORLD_KEY, JSON.stringify(worldState())));
}

export function pdata(player) {
  let d = players.get(player.id);
  if (!d) {
    d = readJson(player, PLAYER_KEY, DEFAULT_PLAYER);
    players.set(player.id, d);
  }
  return d;
}

export function markDirty(player) {
  dirty.add(player.id);
}

export function savePlayer(player) {
  const d = players.get(player.id);
  if (!d) return;
  safe(() => player.setDynamicProperty(PLAYER_KEY, JSON.stringify(d)));
  dirty.delete(player.id);
}

export function flushPlayers() {
  for (const p of world.getAllPlayers()) {
    if (dirty.has(p.id)) savePlayer(p);
  }
}

export function forgetPlayer(id) {
  players.delete(id);
  dirty.delete(id);
}

/** World time in ticks that survives reloads. */
export function absTime() {
  return safe(() => world.getAbsoluteTime(), 0);
}

export function isNight() {
  const t = safe(() => world.getTimeOfDay(), 6000);
  return t > 12500 && t < 23500;
}
