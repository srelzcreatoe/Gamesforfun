// DBMon - entry point. Wires world events, ticks and custom commands to the gameplay modules.
import {
  world, system, Player, Entity, CommandPermissionLevel, CustomCommandStatus, CustomCommandParamType, CustomCommandOrigin, InputPermissionCategory,
} from '@minecraft/server';
import { SPECIES_BY_KEY, ITEM_BY_KEY } from './core/data';
import { makeMon } from './core/mon';
import { getData, saveData, flushAll, forget, markDirty } from './game/store';
import { openPad, monMenu, useItemOn, pcMenu, partyMenu } from './game/menus';
import { startBattle, inBattle, addCaughtMon, entityInBattle } from './game/battle';
import { throwCapsule, isCapsuleProjectile, onCapsuleHitBlock, onCapsuleHitEntity, CAPSULE_ORDER_KEYS } from './game/capsules';
import { isDbMon, isWild, ownerIdOf, partyIndexByUid, recall, cleanupOwned, refreshOut, monOf } from './game/mons';
import { hudTick, hudForget, hudRefresh, cobbleUI } from './game/hud';
import { spawnTick } from './game/spawn';
import { initSites, worldTick, setStructures, rebuildSite, allSites, labLocation, setHouseBlocker } from './game/world';
import { initGroves, groveTick, groveForget, regrowGrove, nearestGrove, allGroves } from './game/grove';
import { onNpcInteract, routeTick, routeCleanup, healParty } from './game/npc';
import { bondTick, bondForget } from './game/bond';
import { waypointTick, waypointForget, setStoryTarget } from './game/waypoints';
import { storyTarget, storyTick, storyCleanup, storyOf, storyOn, setQuest, QUEST_IDS, inScene, storyGoalText, SCENE_TAG } from './game/story';
import { castLure, rideTick } from './game/field';
import { choose, setMenuStyle } from './game/forms';
import { giveItem, countItem } from './game/inventory';
import { msg, actionbar, errorLog, onlinePlayers, isValid, psound } from './game/util';

setStoryTarget(storyTarget);
setMenuStyle(cobbleUI);

const CAPS = new Set(CAPSULE_ORDER_KEYS.map((k) => `dbmon:${k}`));
const USE_ON_MON = new Set(['medicine', 'berry', 'candy', 'crystal']);

// ------------------------------------------------------------------------------------- commands
const asPlayer = (o: CustomCommandOrigin): Player | undefined => {
  const e = o.initiator ?? o.sourceEntity;
  return e && e.typeId === 'minecraft:player' ? (e as Player) : undefined;
};
const ok = (message?: string) => ({ status: CustomCommandStatus.Success, message });
const fail = (message: string) => ({ status: CustomCommandStatus.Failure, message });

system.beforeEvents.startup.subscribe((ev) => {
  const r = ev.customCommandRegistry;
  try {
    r.registerEnum('dbmon:onoff', ['on', 'off']);
    r.registerCommand({ name: 'dbmon:pad', description: 'Open your DBMon Pad (party, PC, Dex, bag, map).', permissionLevel: CommandPermissionLevel.Any }, (o) => {
      const p = asPlayer(o);
      if (!p) return fail('Players only.');
      system.run(() => void openPad(p));
      return ok();
    });
    r.registerCommand({ name: 'dbmon:party', description: 'Open your DBMon party.', permissionLevel: CommandPermissionLevel.Any }, (o) => {
      const p = asPlayer(o);
      if (!p) return fail('Players only.');
      system.run(() => void partyMenu(p));
      return ok();
    });
    r.registerCommand({ name: 'dbmon:heal', description: 'Fully heal your DBMon party.', permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: true }, (o) => {
      const p = asPlayer(o);
      if (!p) return fail('Players only.');
      system.run(() => healParty(p));
      return ok('Party healed.');
    });
    r.registerCommand({
      name: 'dbmon:givemon', description: 'Give yourself a DBMon.', permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: true,
      mandatoryParameters: [{ name: 'species', type: CustomCommandParamType.String }], optionalParameters: [{ name: 'level', type: CustomCommandParamType.Integer }, { name: 'shiny', type: CustomCommandParamType.Boolean }],
    }, (o, species: string, level?: number, shiny?: boolean) => {
      const p = asPlayer(o);
      if (!p) return fail('Players only.');
      const key = String(species).toLowerCase().replace(/^dbmon:/, '');
      if (!SPECIES_BY_KEY[key]) return fail(`Unknown DBMon '${species}'.`);
      system.run(() => {
        const m = makeMon(key, Math.max(1, Math.min(100, level ?? 5)), { ot: p.name, shiny: shiny ?? false });
        void addCaughtMon(p, m, 'capsule');
      });
      return ok();
    });
    r.registerCommand({ name: 'dbmon:coins', description: 'Add coins.', permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: true, mandatoryParameters: [{ name: 'amount', type: CustomCommandParamType.Integer }] }, (o, amount: number) => {
      const p = asPlayer(o);
      if (!p) return fail('Players only.');
      system.run(() => { const d = getData(p); d.coins = Math.max(0, d.coins + amount); markDirty(p); saveData(p); hudRefresh(p); });
      return ok(`Coins changed by ${amount}.`);
    });
    r.registerCommand({ name: 'dbmon:badges', description: 'Set your gym badge count (0-8).', permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: true, mandatoryParameters: [{ name: 'count', type: CustomCommandParamType.Integer }] }, (o, count: number) => {
      const p = asPlayer(o);
      if (!p) return fail('Players only.');
      system.run(() => { const d = getData(p); d.badges = (1 << Math.max(0, Math.min(8, count))) - 1; markDirty(p); saveData(p); });
      return ok(`Badges set to ${count}.`);
    });
    r.registerCommand({ name: 'dbmon:structures', description: 'Turn automatic gym/town building on or off.', permissionLevel: CommandPermissionLevel.GameDirectors, mandatoryParameters: [{ name: 'dbmon:onoff', type: CustomCommandParamType.Enum }] }, (_o, v: string) => {
      system.run(() => setStructures(v === 'on'));
      return ok(`Structures ${v}.`);
    });
    r.registerCommand({ name: 'dbmon:rebuild', description: 'Rebuild a structure (lab, center_0, gym_0..gym_7, elite_0..3, champion).', permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: true, mandatoryParameters: [{ name: 'site', type: CustomCommandParamType.String }] }, (_o, id: string) => {
      system.run(() => { if (!rebuildSite(id)) world.sendMessage(`§cUnknown site '${id}'. Sites: ${allSites().map((s) => s.id).join(', ')}`); });
      return ok();
    });
    r.registerCommand({ name: 'dbmon:story', description: 'Jump to a story quest (id or number) for testing. Without an argument, lists the quests.', permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: true, optionalParameters: [{ name: 'quest', type: CustomCommandParamType.String }] }, (o, q?: string) => {
      const p = asPlayer(o);
      if (!p) return fail('Players only.');
      if (!q) return ok(`Quests: ${QUEST_IDS.map((id, i) => `${i}:${id}`).join(' ')}`);
      system.run(() => { if (!setQuest(p, q)) msg(p, `§cUnknown quest '${q}'.`); else msg(p, `§6Story set to ${q}.`); });
      return ok();
    });
    r.registerCommand({ name: 'dbmon:grove', description: 'Teleport to the nearest Dreamroot Grove (or regrow one: grove_0..2 / all).', permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: true, optionalParameters: [{ name: 'regrow', type: CustomCommandParamType.String }] }, (o, id?: string) => {
      const p = asPlayer(o);
      system.run(() => {
        if (id) { if (!regrowGrove(id)) world.sendMessage(`§cUnknown grove '${id}'. Groves: ${allGroves().map((g) => g.id).join(', ')}, all`); return; }
        const g = p && nearestGrove(p.location);
        if (!p || !g) return;
        p.teleport({ x: g.cx + 0.5, y: g.gy !== undefined ? g.gy + 2 : 160, z: g.cz - 3.5 });
        if (g.gy === undefined) p.addEffect('slow_falling', 600, { showParticles: false });
      });
      return ok();
    });
  } catch (e) { console.warn(`[DBMon] command registration failed: ${e}`); }
});

// ------------------------------------------------------------------------------------- world start
let started = false;
function start() {
  if (started) return;
  started = true;
  try { initSites(); } catch (e) { errorLog('initSites', e); }
  try { initGroves(); } catch (e) { errorLog('initGroves', e); }
  // no cottages inside or right next to a Dreamroot Grove
  setHouseBlocker((x, z) => { const g = nearestGrove({ x, y: 0, z }); return !!g && Math.hypot(g.cx - x, g.cz - z) < g.r + 30; });
  for (const p of onlinePlayers()) welcome(p, false);
}
world.afterEvents.worldLoad.subscribe(() => start());
system.runTimeout(() => start(), 40);

function welcome(p: Player, first: boolean) {
  const d = getData(p);
  // a battle or cutscene can't survive a rejoin: never leave the player frozen or with a locked camera
  if (first) { try { p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, true); p.camera.clear(); p.removeTag(SCENE_TAG); } catch { /* */ } }
  if (countItem(p, 'db_pad') === 0) giveItem(p, 'db_pad', 1);
  refreshOut(p);
  hudRefresh(p);
  if (d.starter) {
    storyOf(p);
    const g = storyGoalText(p);
    if (g && storyOn(p)) system.runTimeout(() => { if (isValid(p)) msg(p, `§6§l[Story]§r ${g.replace(/\n/g, ' - ')}`); }, 60);
  }
  if (!d.starter) {
    const lab = labLocation();
    msg(p, `§b§lWelcome to DBMon!§r §7Visit §eProfessor Ada Quill§7 at the lab (${Math.round(lab.x)}, ${Math.round(lab.y)}, ${Math.round(lab.z)}) to choose your first partner. Open your §bDBMon Pad§7 any time for the guide and map.`);
    if (first) try { p.onScreenDisplay.setTitle('§b§lDBMon', { subtitle: 'Find the Professor\'s lab to begin!', fadeInDuration: 10, stayDuration: 60, fadeOutDuration: 20 }); } catch { /* */ }
  }
}

world.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  system.runTimeout(() => { if (isValid(p)) welcome(p, ev.initialSpawn); else return; refreshOut(p); }, 30);
});

world.beforeEvents.playerLeave.subscribe((ev) => {
  const p = ev.player;
  const id = p.id;
  try { saveData(p); } catch { /* */ }
  system.run(() => { hudForget(id); forget(id); groveForget(id); bondForget(id); waypointForget(id); });
});

// ------------------------------------------------------------------------------------- items
world.afterEvents.itemUse.subscribe((ev) => {
  const p = ev.source;
  const id = ev.itemStack.typeId;
  if (!id.startsWith('dbmon:')) return;
  const key = id.slice(6);
  if (inBattle(p)) return; // battle menus handle items
  if (p.hasTag(SCENE_TAG)) return; // no items while a story scene plays
  try {
    if (key === 'db_pad') { void openPad(p); return; }
    if (CAPS.has(id)) { throwCapsule(p, key); return; }
    if (key === 'lure_rod') { void castLure(p); return; }
    const it = ITEM_BY_KEY[key];
    if (it && USE_ON_MON.has(it.cat)) {
      const d = getData(p);
      if (!d.party.length) { actionbar(p, '§7You have no DBMon to use this on.'); return; }
      void (async () => {
        const i = await choose(p, `Use ${it.name}`, `${it.desc}\n\nOn which DBMon?`, d.party.map((m) => ({ text: `${m.nick || SPECIES_BY_KEY[m.sp].name} Lv${m.lv}\n§8HP ${m.hp}`, icon: `textures/dbm/p/${m.sp}` })));
        if (i >= 0) await useItemOn(p, i, key);
      })();
    }
  } catch (e) { errorLog('itemUse', e); }
});

// ------------------------------------------------------------------------------------- capsules
world.afterEvents.projectileHitEntity.subscribe((ev) => {
  const proj = ev.projectile;
  let pid: string;
  try { if (!isCapsuleProjectile(proj)) return; pid = proj.id; } catch { return; }
  const hit = ev.getEntityHit().entity;
  try { proj.remove(); } catch { /* */ }
  if (!hit) { onCapsuleHitBlock(pid, ev.location, ev.dimension); return; }
  void onCapsuleHitEntity(pid, hit, (pl, target) => startBattle(pl, { wild: target }), addCaughtMon);
});
world.afterEvents.projectileHitBlock.subscribe((ev) => {
  const proj = ev.projectile;
  try {
    if (!isCapsuleProjectile(proj)) return;
    const pid = proj.id;
    try { proj.remove(); } catch { /* */ }
    onCapsuleHitBlock(pid, ev.location, ev.dimension);
  } catch { /* */ }
});

// ------------------------------------------------------------------------------------- battles from the field
async function tryWildBattle(p: Player, e: Entity) {
  if (inBattle(p) || inScene(p) || entityInBattle(e) || !isWild(e) || e.hasTag('dbm_story_temp')) return;
  const d = getData(p);
  if (!d.party.length) { actionbar(p, '§eYou need a DBMon to battle! Visit the Professor\'s lab.'); return; }
  if (!d.party.some((m) => m.hp > 0)) { actionbar(p, '§cAll your DBMon have fainted! Heal them first.'); return; }
  recall(p, true);
  await startBattle(p, { wild: e });
}

world.afterEvents.entityHitEntity.subscribe((ev) => {
  const p = ev.damagingEntity;
  if (!(p instanceof Player)) return;
  const e = ev.hitEntity;
  try {
    if (isDbMon(e) && isWild(e)) void tryWildBattle(p, e);
    else if (e.typeId === 'dbmon:npc') void onNpcInteract(p, e);
  } catch (err) { errorLog('hit', err); }
});

world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
  const p = ev.player, e = ev.target;
  try {
    if (e.typeId === 'dbmon:npc') { void onNpcInteract(p, e); return; }
    if (!isDbMon(e)) return;
    if (isWild(e)) { if (!p.isSneaking) void tryWildBattle(p, e); return; }
    if (ownerIdOf(e) === p.id && p.isSneaking && !inBattle(p)) {
      const mon = monOf(e);
      const i = mon ? partyIndexByUid(p, mon.uid) : -1;
      if (i >= 0) void monMenu(p, i);
      else void partyMenu(p);
    }
  } catch (err) { errorLog('interact', err); }
});

world.afterEvents.playerInteractWithBlock.subscribe((ev) => {
  if (!ev.isFirstEvent) return;
  const p = ev.player, b = ev.block;
  if (inBattle(p)) return;
  try {
    if (b.typeId === 'dbmon:healing_station') {
      if (!getData(p).party.length) { actionbar(p, '§7No DBMon to heal yet.'); return; }
      healParty(p, b.center());
      actionbar(p, '§d§lYour DBMon are fully healed!');
    } else if (b.typeId === 'dbmon:pc_terminal') {
      psound(p, 'dbmon.sfx.ui_open');
      void pcMenu(p);
    }
  } catch (err) { errorLog('block', err); }
});

// ------------------------------------------------------------------------------------- ticks
let tick = 0;
system.runInterval(() => {
  tick++;
  if (!started) return;
  try { rideTick(); } catch (e) { errorLog('rideTick', e); }
  const players = onlinePlayers();
  if (tick % 10 === 0) for (const p of players) { try { hudTick(p); } catch (e) { errorLog('hud', e); } }
  if (tick % 10 === 5) for (const p of players) routeTick(p);
  if (tick % 10 === 3) for (const p of players) { try { storyTick(p); } catch (e) { errorLog('storyTick', e); } }
  if (tick % 20 === 0) { try { worldTick(); } catch (e) { errorLog('worldTick', e); } }
  if (tick % 15 === 3) { try { groveTick(); } catch (e) { errorLog('groveTick', e); } }
  if (tick % 50 === 21) for (const p of players) { try { bondTick(p); } catch (e) { errorLog('bondTick', e); } }
  if (tick % 20 === 13) for (const p of players) waypointTick(p);
  if (tick % 30 === 7) for (const p of players) if (!inBattle(p)) spawnTick(p);
  if (tick % 100 === 50) { routeCleanup(); try { storyCleanup(); } catch (e) { errorLog('storyCleanup', e); } try { cleanupOwned(world.getDimension('overworld'), new Set(players.map((p) => p.id))); } catch { /* */ } }
  if (tick % 300 === 0) { try { flushAll(); } catch (e) { errorLog('flush', e); } }
  if (tick % 600 === 0) for (const p of players) { const d = getData(p); d.play++; markDirty(p); }
}, 2);

console.log('[DBMon] scripts loaded');
