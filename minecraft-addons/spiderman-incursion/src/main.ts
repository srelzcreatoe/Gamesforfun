import {
  ButtonState, Entity, InputButton, ItemStack, Player, ScriptEventSource, system, Vector3, world,
} from '@minecraft/server';
import { abilityOf, ABILITIES, ABILITY_ITEMS, ensureAbilities, setAbilitiesOpen, TOGGLE_HIDE, TOGGLES } from './abilities';
import { bdebug, onBossDeath, onBossHurt, forgetBrain, tickBosses } from './bosses';
import { dropBattle, enterBattle, onBattleDeath, onLoomUse, onSourceUse, tickBattleworld, tickBattlePlayer, unwelcomeInBattle, inBattle, buildBattle, battleStatus, BINFO } from './battleworld';
import { cdebug, COURT_BOSS, forgetCourt, holdCourt, isCourt, onCourtHurt, tickCourt } from './court';
import { BATTLE_DIM } from './dims';
import { doomTarget, dropDoomsday, heartLines, onDoomDeath, onDoomHurt, tickDoomsday } from './doomsday';
import { cureByHit, forgetVillain, isVillain, onVillainDeath, onVillainHurt, removeAllies, spawnAllies, spawnVillainFor, tickVillains, useCure, vdebug, VILLAIN_IDS } from './villains';
import { allSites, buildHere, clearSites, openBackpack, siteArena, tickLandmarks } from './landmarks';
import { siteInfo, SITE_KINDS, SiteKind } from './structgen';
import { progress } from './bus';
import { abort as abortCinematic, biteScene, echoFarewell, inCinematic, restoreIfStuck, skip as skipCinematic, victoryScene } from './cinema';
import { dropBuffs } from './buffs';
import { dropCombat, killXp, onMeleeHit, strikePress } from './combat';
import { activeCrime, dropCrime, radarBlips, radarGrid, releaseStrays, startCrime, tickCrimes } from './crimes';
import { henchDebug, onAmmoSpawn, onHenchAmmo, onHenchHit, onHenchHurt, onHenchSpawn, setupHench, tickRockets } from './enemies';
import { dropHud, tickHud } from './hud';
import {
  absorbHit, onKitDeath, ammo, cooldown, dropKit, focusHeal, resetCooldowns, selectedGadget, selectedSym, selectGadget, shieldState,
  tickKit, useGadget, useSuitPower, useSymbiote, webShotAbility,
} from './kit';
import { dropAttach, sweepProps, tickAttach } from './lines';
import { forgetEffects } from './effects';
import { dropMusic, noteSwing, tickMusic } from './music';
import { dropPose, poseLog } from './pose';
import { addXp, spend } from './stats';
import { data, flush, forget, save, StatKey, wdata, wsave } from './data';
import {
  buildCity, CITY_DIM, endDim, enterCity, ensureCityEntities, exitCity, inCity, onCityDeath, removeFog, sweepCity, tickArena,
  arenaInfo, setFightCheck, setFreeCity, tickCityPlayer, tickRifts, toWorld, ORIGIN, unwelcomeInCity,
} from './incursion';
import {
  bondSymbiote, drinkHormone, drinkSuppressant, grantPowers, onBellRung, tickMutation,
} from './mutation';
import {
  aimTarget, dropState, NOT_TARGETS, onButton, filterHurt, onWebBallHit, release, sensePulse, setVelocity, state, swingLog, tickPowers,
  useWebTool, WEB_TOOLS, webPress, webRelease,
} from './powers';
import {
  checkState, completeAll, currentObjective, dropSaga, onFightStep, randomThugNight, spawnVenomFor, startSaga, tickMeteors,
} from './story';
import { onSymbioteLost } from './story';
import { tickSidebar } from './sidebar';
import { emptyLocker, equipFromInventory, forceWear, giveReward, giveSuit, lockerCount, stripSuit, SuitId, symActive, worn } from './suits';
import { openHome, openWheel } from './ui';
import { actionbar, effect, particle, players, psound, safe, sound, tell, title, V, valid, yawDir } from './util';

// the arena (incursion.ts) spawns a guardian only for a player on the saga's fight steps
setFightCheck(onFightStep);

const NOT_ENEMIES = NOT_TARGETS;
const HOSTILE_EXTRA = new Set(['minecraft:slime', 'minecraft:magma_cube', 'minecraft:ghast', 'minecraft:phantom', 'minecraft:shulker']);

// ------------------------------------------------------------------ item use
const lastUse = new Map<string, number>();

/** Shown in chat when you join: if you don't see it, the world is running an older copy of the add-on. */
export const ADDON_VERSION = '3.0.0';

const HUD_ITEMS = [...new Set([...WEB_TOOLS, ...ABILITY_ITEMS, ...TOGGLES])];

function handleUse(p: Player, item: ItemStack | undefined, source: 'use' | 'block' = 'use') {
  if (!item) return;
  if (inCinematic(p)) return;
  if (WEB_TOOLS.includes(item.typeId)) {
    webPress(p, item, source);
    return;
  }
  const t = system.currentTick;
  const key = p.id + item.typeId;
  if ((lastUse.get(key) ?? -9) >= t - 2) return;
  lastUse.set(key, t);
  if (item.typeId === 'spidey:altered_spider_jar') {
    useJar(p);
    return;
  }
  if (item.typeId === 'spidey:cure_kit') {
    useCure(p);
    return;
  }
  if (item.typeId === 'spidey:backpack') {
    openBackpack(p);
    return;
  }
  if (TOGGLES.includes(item.typeId)) {
    if (p.isSneaking) return openWheel(p);
    const closing = item.typeId === TOGGLE_HIDE;
    if (closing && state(p).swing) release(p, false);
    if (setAbilitiesOpen(p, !closing)) {
      actionbar(p, closing ? '§7Abilities put away · §eslot 9§7 brings them back' : '§aAbilities out · §cslot 9§7 puts them away');
    }
    return;
  }
  switch (abilityOf(item.typeId)?.key) {
    case 'webs': return webShotAbility(p, item);
    case 'strike': return strikePress(p);
    case 'gadgets': return useGadget(p);
    case 'sense': return p.isSneaking ? focusHeal(p) : sensePulse(p);
    case 'symbiote': return useSymbiote(p);
    case 'power': return useSuitPower(p);
    case 'wheel': return p.isSneaking ? openHome(p) : openWheel(p);
  }
}

world.afterEvents.itemUse.subscribe((ev) => handleUse(ev.source, ev.itemStack));

// web tools can be held down: press = shoot a web, let go = release the swing
world.afterEvents.itemStartUse.subscribe((ev) => {
  if (!WEB_TOOLS.includes(ev.itemStack.typeId) || inCinematic(ev.source)) return;
  webPress(ev.source, ev.itemStack, 'start');
});
world.afterEvents.itemStopUse.subscribe((ev) => {
  if (ev.itemStack && WEB_TOOLS.includes(ev.itemStack.typeId)) webRelease(ev.source);
});
world.afterEvents.itemReleaseUse.subscribe((ev) => {
  if (ev.itemStack && WEB_TOOLS.includes(ev.itemStack.typeId)) webRelease(ev.source);
});

function buttonInput(p: Player, button: InputButton, st: ButtonState) {
  if (inCinematic(p)) {
    if (button === InputButton.Sneak && st === ButtonState.Pressed) skipCinematic(p);
    return;
  }
  onButton(p, button, st);
}

world.afterEvents.playerButtonInput.subscribe((ev) => buttonInput(ev.player, ev.button, ev.newButtonState));

world.afterEvents.entityHitEntity.subscribe((ev) => {
  const a = ev.damagingEntity;
  if (a?.typeId !== 'minecraft:player') return;
  const p = a as Player;
  // tapping the loom or the Source works like touching them
  if (ev.hitEntity.typeId === 'spidey:loom') return onLoomUse(p);
  if (ev.hitEntity.typeId === 'spidey:source') return onSourceUse(p);
  if (ev.hitEntity.typeId === 'spidey:altered_spider' && catchSpider(p, ev.hitEntity)) return;
  cureByHit(p, ev.hitEntity);
  // attacking with Spider Strike in hand is a Strike hit: the combo moves at double damage
  const held = safe(() => p.getComponent('minecraft:inventory')?.container?.getItem(p.selectedSlotIndex)?.typeId);
  onMeleeHit(p, ev.hitEntity, { strike: held === 'spidey:ab_strike' });
});

world.afterEvents.playerInteractWithBlock.subscribe((ev) => {
  const p = ev.player;
  if (ev.block.typeId === 'minecraft:bell') {
    const d = data(p);
    const venomCue = d.saga === 2 && d.obj === 3;
    const freed = onBellRung(p, ev.block);
    if (venomCue) {
      if (!freed) {
        tell(p, '§fThe bell\'s toll echoes for miles. Somewhere nearby, the symbiote screams... and finds a new host.');
        progress(p, 'bell_venom');
      }
      spawnVenomFor(p);
    }
    return;
  }
  if (ev.isFirstEvent && ev.itemStack && HUD_ITEMS.includes(ev.itemStack.typeId)) {
    handleUse(p, ev.itemStack, 'block');
  }
});

/** Traps the Altered Spider in the glass bottle the player is holding. */
function catchSpider(p: Player, spider: Entity): boolean {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  const it = inv?.getItem(p.selectedSlotIndex);
  if (!inv || it?.typeId !== 'minecraft:glass_bottle' || !valid(spider)) return false;
  if (it.amount > 1) {
    it.amount--;
    inv.setItem(p.selectedSlotIndex, it);
    giveReward(p, 'spidey:altered_spider_jar');
  } else {
    inv.setItem(p.selectedSlotIndex, new ItemStack('spidey:altered_spider_jar', 1));
  }
  particle(p.dimension, 'spidey:glitch', spider.location);
  safe(() => spider.remove());
  actionbar(p, '§fYou trapped the §cAltered Spider§f in a jar. Use it to... let it bite you?');
  return true;
}

// the "Catch it" button fires this event on the spider: the player is the one close by with a bottle in hand
world.afterEvents.dataDrivenEntityTrigger.subscribe((ev) => {
  const e = ev.entity;
  if (!valid(e)) return;
  const near = safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 8 }), []) ?? [];
  near.sort((a, b) => V.dist(a.location, e.location) - V.dist(b.location, e.location));
  for (const p of near) if (catchSpider(p, e)) return;
}, { entityTypes: ['spidey:altered_spider'], eventTypes: ['spidey:bottled'] });

world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
  const p = ev.player;
  if (ev.target.typeId === 'spidey:loom') return onLoomUse(p);
  if (ev.target.typeId === 'spidey:source') return onSourceUse(p);
  if (ev.target.typeId === 'spidey:altered_spider') catchSpider(p, ev.target);
});

function useJar(p: Player) {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  if (!inv) return;
  inv.setItem(p.selectedSlotIndex, new ItemStack('minecraft:glass_bottle', 1));
  sound(p.dimension, 'spidey.bite', p.location, 1, 1);
  if (data(p).powers) {
    actionbar(p, '§7The spider bites, but you already have its powers. It scuttles off.');
    return;
  }
  grantPowers(p, 'bite');
}

world.afterEvents.itemCompleteUse.subscribe((ev) => {
  const p = ev.source;
  if (ev.itemStack.typeId === 'spidey:arachnid_hormone') drinkHormone(p);
  else if (ev.itemStack.typeId === 'spidey:hormone_suppressant') drinkSuppressant(p);
  else if (ev.itemStack.typeId === 'spidey:wheat_cakes') {
    effect(p, 'regeneration', 100, 0, false);
    actionbar(p, '§6Wheat cakes. Just like she used to make.');
  }
});

// ------------------------------------------------------------------ combat
// Decided before the damage lands (read-only: anything visible waits a tick), so a killing blow can
// be dodged, blocked by the Web Shield or ignored during a cutscene.
const ALWAYS_HURTS = new Set(['void', 'override', 'selfDestruct', 'suicide']);
world.beforeEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  if (e?.typeId !== 'minecraft:player') return;
  const cause = ev.damageSource.cause as string;
  if (ALWAYS_HURTS.has(cause)) return;
  const p = e as Player;
  try {
    const attacker = ev.damageSource.damagingEntity;
    const story = attacker?.typeId === 'spidey:altered_spider' || attacker?.typeId === 'spidey:symbiote';
    if (inCinematic(p)) {
      ev.cancel = true;
      return;
    }
    if (!story && absorbHit(p, ev.damage, cause)) {
      ev.cancel = true;
      return;
    }
    const left = filterHurt(p, cause, ev.damage, attacker);
    if (left <= 0) ev.cancel = true;
    else if (left < ev.damage) ev.damage = left;
  } catch (err) {
    console.warn(`[spidey] hurt filter: ${err}`);
  }
});

world.afterEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  // a player who just left (or a mob just removed) can still have a hurt event queued
  if (!valid(e)) return;
  const src = ev.damageSource;
  // the attacker may already be gone (a bullet that hit, a boss that just died): treat it as no attacker
  const attacker = src.damagingEntity && valid(src.damagingEntity) ? src.damagingEntity : undefined;
  if (e.typeId === 'minecraft:player') {
    const p = e as Player;
    if (attacker?.typeId === 'spidey:altered_spider') {
      sound(p.dimension, 'spidey.bite', p.location, 1, 1);
      if (!data(p).powers) {
        grantPowers(p, 'bite');
        const spider = attacker;
        system.runTimeout(() => {
          if (!valid(spider)) return;
          particle(spider.dimension, 'spidey:glitch', spider.location);
          safe(() => spider.remove());
        }, 30);
      }
    } else if (attacker?.typeId === 'spidey:symbiote') {
      if (data(p).powers) bondSymbiote(p, attacker);
      else {
        effect(p, 'darkness', 80, 0);
        actionbar(p, '§8The goo recoils from you. It wants someone... special.');
      }
    }
    if (attacker?.typeId === 'spidey:thug') onHenchHit(p, attacker);
    return;
  }
  if (e.typeId === 'spidey:thug') onHenchHurt(e, attacker, ev.damage);
  if (isVillain(e)) onVillainHurt(e, attacker);
  if (isCourt(e)) {
    onCourtHurt(e, attacker, ev.damage);
    if (e.typeId === 'spidey:doom') onDoomHurt(e);
  } else if (safe(() => e.matches({ families: ['spidey_boss'] }), false) || e.typeId === 'spidey:venom') onBossHurt(e, attacker, ev.damage);
});

function killer(src: { damagingEntity?: Entity; damagingProjectile?: Entity }): Player | undefined {
  const k = src.damagingEntity;
  if (k?.typeId === 'minecraft:player') return k as Player;
  return undefined;
}

world.afterEvents.entityDie.subscribe((ev) => {
  const dead = ev.deadEntity;
  const type = safe(() => dead.typeId) ?? '';
  const where: Vector3 = safe(() => dead.location) ?? V.zero();
  const dim = safe(() => dead.dimension);
  forgetBrain(safe(() => dead.id) ?? '');
  forgetVillain(safe(() => dead.id) ?? '');
  forgetCourt(safe(() => dead.id) ?? '');
  if (type === 'minecraft:player') {
    onKitDeath(safe(() => dead.id) ?? '');
    dropAttach(safe(() => dead.id) ?? '');
  }
  if (dim) {
    if (type === 'spidey:venom' || type === 'spidey:wolverine' || type === 'spidey:deadpool') onBossDeath(type, where, dim);
    onVillainDeath(type, where, dim);
    onDoomDeath(type, where, dim);
    onBattleDeath(type, where, dim);
    if (type === 'spidey:venom') {
      for (const p of safe(() => dim.getPlayers({ location: where, maxDistance: 64 }), []) ?? []) progress(p, 'venom_dead');
    }
  }
  if (dim?.id === CITY_DIM) onCityDeath(type, where);
  if (type === 'spidey:symbiote' && dim) onSymbioteLost(where, dim.id);
  const p = killer(ev.damageSource);
  if (!p) return;
  const d = data(p);
  const hostile = type.startsWith('spidey:') ? !NOT_ENEMIES.has(type) :
    (safe(() => dead.matches({ families: ['monster'] }), false) || HOSTILE_EXTRA.has(type));
  if (!hostile) return;
  d.stats.kills++;
  save(p);
  const boss = type === 'spidey:venom' || type === 'spidey:wolverine' || type === 'spidey:deadpool' || type === 'spidey:incursion_core' || !!COURT_BOSS[type];
  killXp(p, dead, safe(() => dead.getComponent('minecraft:health')?.effectiveMax) ?? 20, boss);
  progress(p, 'kill');
  if (type === 'spidey:thug') progress(p, 'thug');
  const w = worn(p);
  if (w.full === 'black') {
    progress(p, 'kill_black');
    if (d.corruption < 100) d.corruption = Math.min(100, d.corruption + 2);
  }
  if (w.full === 'multiverse') effect(p, 'regeneration', 60, 1);
});

// the projectile may already be gone when these fire: only read what the event itself carries
// henchmen: a fresh one gets a look and a tier (spawners that pick their own set them first); rockets get trails
world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  const type = safe(() => e.typeId);
  // the ruined city belongs to Deadpool and Wolverine: no other mobs, henchmen or monsters spawn there
  if (safe(() => e.dimension.id) === CITY_DIM && unwelcomeInCity(e)) {
    safe(() => e.remove());
    return;
  }
  if (safe(() => e.dimension.id) === BATTLE_DIM && unwelcomeInBattle(e)) {
    safe(() => e.remove());
    return;
  }
  if (type === 'spidey:thug') {
    onHenchSpawn(e);
  } else if (type === 'spidey:rocket' || type === 'spidey:hench_bullet') onAmmoSpawn(e);
});

const HENCH_AMMO = new Set(['spidey:hench_bullet', 'spidey:rocket']);

world.afterEvents.projectileHitEntity.subscribe((ev) => {
  const type = safe(() => ev.projectile.typeId) ?? '';
  if (HENCH_AMMO.has(type)) {
    onHenchAmmo(type, ev.source, ev.dimension, safe(() => ev.getEntityHit().entity), ev.location);
    return;
  }
  if (type !== 'spidey:web_ball') return;
  const hit = safe(() => ev.getEntityHit().entity);
  onWebBallHit(safe(() => ev.projectile.id) ?? '', ev.source, ev.dimension, hit, ev.location);
});

world.afterEvents.projectileHitBlock.subscribe((ev) => {
  const type = safe(() => ev.projectile.typeId) ?? '';
  if (HENCH_AMMO.has(type)) {
    onHenchAmmo(type, ev.source, ev.dimension, undefined, ev.location);
    return;
  }
  if (type !== 'spidey:web_ball') return;
  onWebBallHit(safe(() => ev.projectile.id) ?? '', ev.source, ev.dimension, undefined, ev.location);
});

// ------------------------------------------------------------------ players
/** After (re)spawning or changing dimension the game may have dropped our animation: play it again. */
function freshBody(p: Player) {
  const id = p.id;
  dropPose(id);
  for (const wait of [30, 80]) system.runTimeout(() => valid(p) && p.isOnGround && dropPose(id), wait);
}
world.afterEvents.playerDimensionChange.subscribe((ev) => freshBody(ev.player));

world.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  freshBody(p);
  restoreIfStuck(p);
  if (!inCity(p)) removeFog(p);
  const d = data(p);
  if (ev.initialSpawn && !d.welcomed) {
    d.welcomed = true;
    save(p);
    system.runTimeout(() => {
      if (!valid(p)) return;
      ensureAbilities(p);
      title(p, '§c§lSPIDER-MAN', `§6§lINCURSION§r §7v${ADDON_VERSION}`, 90);
      tell(p, '§fWelcome! The §cSpider Wheel§f in your hotbar is your menu: start the sagas, or pick ' +
        '§eQuick Start§f to get your powers and every ability right away.');
    }, 60);
  }
  if (ev.initialSpawn) {
    system.runTimeout(() => {
      if (!valid(p)) return;
      ensureAbilities(p, false);
      sweepProps(p.dimension, p.location);
      p.sendMessage(`§c§lSpider-Man: Incursion §r§ev${ADDON_VERSION}§a loaded.§7 Abilities: hotbar from slot 1 · slot 9: put away / bring back (sneak: Spider Wheel).`);
    }, 40);
  } else {
    system.runTimeout(() => valid(p) && ensureAbilities(p, false), 5);
  }
});

world.beforeEvents.playerLeave.subscribe((ev) => {
  const id = ev.player.id;
  // write the last seconds of progress now, while the player still exists
  flush(ev.player);
  system.run(() => {
    abortCinematic(id);
    dropState(id);
    dropPose(id);
    dropCombat(id);
    dropKit(id);
    dropBuffs(id);
    dropHud(id);
    dropCrime(id);
    dropSaga(id);
    dropDoomsday(id);
    dropBattle(id);
    dropAttach(id);
    lastSuit.delete(id);
    dropMusic(id);
    forgetEffects(id);
    forget(id);
  });
});

// ------------------------------------------------------------------ main loop
const lastSuit = new Map<string, string>();
system.runInterval(() => {
  const t = system.currentTick;
  for (const p of players()) {
    try {
      tickPowers(p);
      tickKit(p);
      if (state(p).swing) noteSwing(p);
      tickCityPlayer(p);
      tickBattlePlayer(p);
      if (t % 20 === 0) {
        tickMutation(p);
        // the Anti-Venom suit burns poison away
        if (worn(p).full === 'antivenom') {
          safe(() => p.removeEffect('poison'));
          safe(() => p.removeEffect('wither'));
        }
      }
      if (t % 40 === 0) {
        checkState(p);
        music(p);
        ensureAbilities(p);
      }
      if (t % 4 === 0) tickHud(p);
      tickAttach(p);
      // putting a full suit on or taking it off changes the abilities (the symbiote's): update at once
      if (t % 5 === 0) {
        const full = worn(p).full ?? '';
        if (lastSuit.get(p.id) !== full) {
          lastSuit.set(p.id, full);
          ensureAbilities(p);
        }
      }
      if (t % 20 === 0) tickCrimes(p);
    } catch (e) {
      console.warn(`[spidey] player tick: ${e}`);
    }
  }
  if (t % 2 === 0) {
    tickBosses();
    tickCourt();
  }
  if (t % 10 === 0) {
    try {
      tickDoomsday();
      tickBattleworld();
    } catch (e) {
      console.warn(`[spidey] story tick: ${e}`);
    }
  }
  try {
    tickVillains();
  } catch (e) {
    console.warn(`[spidey] villains: ${e}`);
  }
  try {
    tickLandmarks();
  } catch (e) {
    console.warn(`[spidey] landmarks tick: ${e}`);
  }
  if (t % 5 === 0) {
    try {
      tickSidebar();
    } catch (e) {
      console.warn(`[spidey] sidebar: ${e}`);
    }
  }
  tickArena();
  if (t % 100 === 0) sweepCity();
  if (t % 5 === 0) tickRifts();
  tickMeteors();
  tickRockets();
  if (t % 1200 === 0) randomThugNight();
  if (t % 200 === 0) safe(() => releaseStrays(world.getDimension('overworld')));
}, 1);

function music(p: Player) {
  const d = data(p);
  const near = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 48, families: ['spidey_boss'] }), []) ?? [];
  const venom = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 48, type: 'spidey:venom' }), []) ?? [];
  const boss = [...near, ...venom].some((e) => e.typeId !== 'spidey:incursion_core' ||
    safe(() => e.getProperty('spidey:shield')) === false);
  const doom = near.some((e) => e.typeId === 'spidey:doom' || e.typeId === 'spidey:god_doom');
  tickMusic(p, { boss, doom, city: inCity(p), battle: inBattle(p), symbiote: symActive(p, d), saga: d.saga });
}

// ------------------------------------------------------------------ debug / test commands
// /scriptevent spidey:<cmd> [args]   (needs cheats; used for testing on a dedicated server)
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (!ev.id.startsWith('spidey:')) return;
  const cmd = ev.id.slice(7);
  const args = ev.message.trim().split(/\s+/).filter(Boolean);
  const src = ev.sourceType === ScriptEventSource.Entity && ev.sourceEntity?.typeId === 'minecraft:player'
    ? ev.sourceEntity as Player : players()[0];
  const log = (m: string) => {
    console.warn(`[spidey:test] ${m}`);
    if (src) safe(() => src.sendMessage(`§7[test] ${m}`));
  };
  try {
    runDebug(cmd, args, src, log);
  } catch (e) {
    log(`ERROR ${cmd}: ${e}`);
  }
});

function runDebug(cmd: string, args: string[], p: Player | undefined, log: (m: string) => void) {
  switch (cmd) {
    case 'hench': {
      // spawn a henchman: hench <variant 0-6> <tier 1-4> [distance]
      if (!p) return;
      const v = Number(args[0] ?? 0), t = Number(args[1] ?? 1), dist = Number(args[2] ?? 6);
      const f = yawDir(p.getRotation().y);
      const e = p.dimension.spawnEntity('spidey:thug', V.add(p.location, { x: f.x * dist, y: 0.2, z: f.z * dist }));
      setupHench(e, { variant: v, tier: t });
      system.runTimeout(() => {
        if (!valid(e)) return log('hench gone');
        const hp = e.getComponent('minecraft:health');
        log(`hench v=${e.getProperty('spidey:variant')} t=${e.getProperty('spidey:tier')} hp=${hp?.currentValue}/${hp?.effectiveMax} ` +
          `name=${e.nameTag} speed=${e.getComponent('minecraft:movement')?.defaultValue} id=${e.id}`);
      }, 5);
      return;
    }
    case 'radar': {
      if (!p) return;
      const blips = radarBlips(p, 64);
      const g = radarGrid(p, blips);
      const c = activeCrime(p);
      log(`radar crime=${c ? `${c.kind} threat=${c.threat} ${c.dist}m ${c.rel} ${c.left}/${c.total} ${c.secs}s` : 'none'} blips=${blips.length} scale=${g.scale}`);
      for (const l of g.lines) log('  ' + l.replace(/§0■/g, '.').replace(/§8■/g, ':').replace(/§a■/g, 'P').replace(/§c■/g, 'X').replace(/§6■/g, 'o').replace(/§e■/g, '*'));
      for (const b of blips.slice(0, 8)) log(`  ${b.crime ? 'CREW' : 'other'} ${b.label} ${b.dist}m ${henchDebug(b.e)}`);
      log(`crimes stopped=${data(p).stats.crimes}`);
      return;
    }
    case 'city': {
      const t0 = Date.now();
      buildCity(() => log(`city ready after ${Date.now() - t0} ms`));
      log('city build requested');
      return;
    }
    case 'battle': {
      // battle [reset]: form Battleworld (reset: wipe the old one first)
      const t0 = Date.now();
      if (args[0] === 'reset') {
        wdata().battleVersion = 0.5;
        wsave();
      }
      buildBattle(() => log(`battleworld ready after ${Date.now() - t0} ms`));
      return log(`battleworld build requested (${battleStatus()})`);
    }
    case 'battlego':
      if (p) enterBattle(p);
      return log('enter battleworld');
    case 'battlecheck': {
      const dim = world.getDimension(BATTLE_DIM);
      for (const [name, v] of Object.entries(BINFO)) {
        if (typeof v !== 'object') continue;
        const q = { x: Math.floor(v.x), y: 100 + Math.floor(v.y), z: Math.floor(v.z) };
        const b = (dy: number) => safe(() => dim.getBlock({ ...q, y: q.y + dy })?.typeId.replace('minecraft:', '')) ?? 'unloaded';
        log(`${name} ${JSON.stringify(q)}: under=${b(-1)} feet=${b(0)} head=${b(1)}`);
      }
      const types: Record<string, number> = {};
      for (const e of safe(() => dim.getEntities({}), []) ?? []) types[e.typeId] = (types[e.typeId] ?? 0) + 1;
      const drops: Record<string, number> = {};
      for (const e of safe(() => dim.getEntities({ type: 'minecraft:item' }), []) ?? []) {
        const id = safe(() => e.getComponent('minecraft:item')?.itemStack.typeId) ?? '?';
        drops[id] = (drops[id] ?? 0) + 1;
      }
      log(`drops ${JSON.stringify(drops)}`);
      return log(`entities ${JSON.stringify(types)} gate=${wdata().gateOpen}`);
    }
    case 'court': {
      // spawn one of Doom's court: court <doombot|witch|doom|god_doom|thunder_guard|gamma_baron|pharaoh> [distance]
      if (!p) return;
      const f = yawDir(p.getRotation().y);
      const dist = Number(args[1] ?? 9);
      const e = p.dimension.spawnEntity(`spidey:${args[0] ?? 'doombot'}`, V.add(p.location, { x: f.x * dist, y: 0.2, z: f.z * dist }));
      if (args[2] === 'hold') holdCourt(e, 100);
      return log(`court ${e.typeId} hp=${e.getComponent('minecraft:health')?.currentValue}`);
    }
    case 'where6':
    case 'goto6': {
      // where the Doomsday step is (goto6: stand 14 blocks from it)
      if (!p) return;
      const target = doomTarget(p, currentObjective(data(p))?.kind);
      log(`doom target ${target ? `${target.name} ${JSON.stringify(target.at)} dist=${V.dist(target.at, p.location).toFixed(0)}` : 'none'}`);
      if (cmd === 'goto6' && target) p.teleport(V.add(target.at, { x: 12, y: 0.5, z: 7 }));
      return;
    }
    case 'heart':
      if (p) log(`heart ${heartLines(p).join(' ') || '-'} obj=${data(p).obj} prog=${data(p).prog}`);
      return;
    case 'cityreset': {
      const w = wdata();
      w.cityBuilt = false;
      w.cityVersion = Number(args[0] ?? 0); // 3 or more: an older city is standing, so it gets wiped first
      wsave();
      log('city flagged for rebuild');
      return;
    }
    case 'arena':
      return log(arenaInfo());
    case 'citymobs':
      // debug: allow lets mobs exist in the city (for test bots); block is the normal rule
      setFreeCity(args[0] === 'allow');
      return log(`city mobs ${args[0] === 'allow' ? 'allowed (debug)' : 'blocked'}`);
    case 'citycheck': {
      const end = endDim();
      const probes: [string, Vector3][] = [
        ['street', { x: 40, y: 0, z: 40 }], ['arrival', { x: 6, y: 0, z: 75 }], ['bridge', { x: 6, y: 0, z: 76 }],
        ['arena', { x: 96, y: 0, z: 96 }], ['church', { x: 8, y: 30, z: 96 }], ['bell', { x: 8, y: 31, z: 96 }],
        ['light', { x: 37, y: 3, z: 2 }], ['deep', { x: 80, y: -10, z: 80 }],
      ];
      for (const [name, rel] of probes) {
        const b = safe(() => end.getBlock(toWorld(rel)));
        log(`${name} ${JSON.stringify(toWorld(rel))}: ${b ? b.typeId : 'unloaded'}`);
      }
      ensureCityEntities();
      for (const type of ['spidey:incursion_planet', 'spidey:incursion_rift', 'spidey:echo_fragment', 'spidey:incursion_core']) {
        const n = safe(() => end.getEntities({ type, location: toWorld({ x: 80, y: 0, z: 80 }), maxDistance: 200 }).length, -1);
        log(`${type}: ${n}`);
      }
      return;
    }
    case 'entities': {
      // spawn every custom entity once, poke its properties, remove it
      const dim = p?.dimension ?? world.getDimension('overworld');
      const base = p?.location ?? { x: 0, y: 100, z: 0 };
      const types = ['spidey:altered_spider', 'spidey:thug', 'spidey:symbiote', 'spidey:venom', 'spidey:wolverine',
        'spidey:deadpool', 'spidey:web_ball', 'spidey:bullet', 'spidey:incursion_rift', 'spidey:incursion_core',
        'spidey:incursion_planet', 'spidey:echo_fragment', 'spidey:meteor', 'spidey:doombot', 'spidey:witch', 'spidey:doom',
        'spidey:god_doom', 'spidey:thunder_guard', 'spidey:gamma_baron', 'spidey:pharaoh', 'spidey:siphon', 'spidey:world_heart',
        'spidey:loom', 'spidey:source', 'spidey:doc_ock', 'spidey:sandman', 'spidey:electro', 'spidey:lizard', 'spidey:goblin', 'spidey:echo_spider'];
      for (const type of types) {
        try {
          const e = dim.spawnEntity(type, V.add(base, { x: 3, y: 1, z: 3 }));
          const hp = safe(() => e.getComponent('minecraft:health'));
          let prop = '';
          if (['spidey:thug', 'spidey:venom', 'spidey:wolverine', 'spidey:deadpool'].includes(type)) {
            e.setProperty('spidey:anim', 3);
            prop = ` anim=${e.getProperty('spidey:anim')}`;
          }
          if (type === 'spidey:incursion_core') prop = ` shield=${e.getProperty('spidey:shield')}`;
          log(`${type}: ok hp=${hp?.currentValue}/${hp?.effectiveMax}${prop}`);
          e.remove();
        } catch (err) {
          log(`${type}: FAILED ${err}`);
        }
      }
      return;
    }
    case 'items': {
      const ids = ['web_shooter', 'web_fluid', 'arachnid_hormone', 'hormone_suppressant',
        'spider_dna', 'wheat_cakes', 'symbiote_sample', 'adamantium_claws', 'katana', 'incursion_shard', 'echo_fragment',
        'altered_spider_jar', ...ABILITY_ITEMS.map((i) => i.slice(7))];
      for (const s of ['homemade', 'classic', 'bnd', 'black', 'multiverse', 'amazing', 'antivenom', 'integrated', 'doombreaker', 'cosmic']) for (const k of ['mask', 'chest', 'legs', 'boots']) ids.push(`${s}_${k}`);
      ids.push('suit_token', 'cure_kit', 'electro_core', 'goblin_tech', 'backpack', 'doom_alloy', 'cosmic_shard');
      let ok = 0;
      for (const id of ids) {
        try {
          const it = new ItemStack('spidey:' + id, 1);
          void it;
          ok++;
        } catch (err) {
          log(`item spidey:${id} FAILED ${err}`);
        }
      }
      log(`items ok: ${ok}/${ids.length}`);
      return;
    }
    case 'blocks': {
      const dim = world.getDimension('overworld');
      const at = { x: 0, y: 200, z: 0 };
      const ids = (args[0] ?? '').split(',').filter(Boolean);
      for (const id of ids) {
        try {
          dim.setBlockType(at, id);
          log(`block ${id}: ok`);
        } catch (err) {
          log(`block ${id}: FAILED ${err}`);
        }
      }
      safe(() => dim.setBlockType(at, 'minecraft:air'));
      return;
    }
    case 'kb': {
      // velocity semantics probe: knock a test entity twice in one tick and read the result
      if (!p) return log('kb needs a player');
      const v0 = p.getVelocity();
      setVelocity(p, { x: 0.5, y: 0.4, z: 0 });
      log(`kb mode=${wdata().kbMode || 'set'} v0=${JSON.stringify(v0)}`);
      system.runTimeout(() => log(`kb v1=${JSON.stringify(p.getVelocity())}`), 1);
      return;
    }
    case 'kbraw': {
      if (!p) return log('kbraw needs a player');
      const [x, z, y, n] = [Number(args[0] ?? 0.5), Number(args[1] ?? 0), Number(args[2] ?? 0.4), Number(args[3] ?? 1)];
      for (let i = 0; i < n; i++) p.applyKnockback({ x, z }, y);
      log(`kbraw applied ${n}x (${x},${z},${y})`);
      return;
    }
    case 'form':
      if (p) openHome(p);
      return log('form opened');
    case 'wheel':
      if (p) openWheel(p);
      return log('wheel opened');
    case 'abilities':
      // /function spidey/abilities: every ability back in the hotbar (brings them out if put away)
      if (p) {
        if (data(p).powers && !data(p).abilitiesOpen) setAbilitiesOpen(p, true);
        else ensureAbilities(p, true);
      }
      return log('abilities placed');
    case 'spend':
      // spend <stat> [n]
      if (p) {
        const n = spend(p, (args[0] ?? 'strength') as StatKey, Number(args[1] ?? 1));
        log(`spent ${n} on ${args[0]}: ranks=${JSON.stringify(data(p).hero.ranks)} points=${data(p).hero.points}`);
      }
      return;
    case 'learn':
      if (p) {
        const d = data(p);
        if (!d.skills.includes(args[0])) d.skills.push(args[0]);
        save(p);
        log(`skills=${d.skills.join(',')}`);
      }
      return;
    case 'mod':
      if (p) {
        const d = data(p);
        d.mods = args.slice(0, 2);
        save(p);
        log(`mods=${d.mods.join(',')}`);
      }
      return;
    case 'hp':
      if (p) {
        const h = p.getComponent('minecraft:health');
        log(`hp ${h?.currentValue}/${h?.effectiveMax} effects=${p.getEffects().map((e) => `${e.typeId}:${e.amplifier}`).join(',')}`);
      }
      return;
    case 'kbmode': {
      wdata().kbMode = args[0] ?? '';
      wsave();
      log(`kbMode=${wdata().kbMode}`);
      return;
    }
    case 'powers':
      if (p) grantPowers(p, 'skip');
      return log('powers granted');
    case 'site':
      // site <kind>: build a landmark in front of you; site list: where they are
      if (args[0] === 'list') return log(`sites: ${allSites().map((x) => `${x.k}@${x.x},${x.y},${x.z}`).join(' ')}`);
      if (args[0] === 'clear') {
        clearSites();
        return log('site records cleared');
      }
      if (p && SITE_KINDS.includes(args[0] as SiteKind)) buildHere(p, args[0] as SiteKind);
      return log(`building ${args[0]}`);
    case 'sitecheck': {
      // every site: chest contents and the backpack barrel
      const ow = world.getDimension('overworld');
      for (const st of allSites()) {
        const info = siteInfo(st.k);
        const chests = info.chests.map((c) => {
          const b = safe(() => ow.getBlock({ x: st.x + c.pos.x, y: st.y + c.pos.y, z: st.z + c.pos.z }));
          const inv = safe(() => b?.getComponent('minecraft:inventory'))?.container;
          let n = 0;
          for (let i = 0; inv && i < inv.size; i++) n += inv.getItem(i)?.amount ?? 0;
          return `${b?.typeId ?? '?'}:${n}`;
        });
        const packs = info.packs.map((c) => {
          const b = safe(() => ow.getBlock({ x: st.x + c.x, y: st.y + c.y, z: st.z + c.z }));
          const inv = safe(() => b?.getComponent('minecraft:inventory'))?.container;
          return `${b?.typeId ?? '?'}:${inv?.getItem(4)?.typeId ?? 'empty'}`;
        });
        log(`site ${st.k} @${st.x},${st.y},${st.z} chests=[${chests.join(' ')}] packs=[${packs.join(' ')}]`);
      }
      return;
    }
    case 'locker': {
      // locker [take | equip <suit>]
      if (!p) return;
      if (args[0] === 'take') log(`took ${emptyLocker(p)}`);
      if (args[0] === 'equip') log(`equipped ${equipFromInventory(p, args[1] as SuitId)}/4`);
      return log(`locker ${lockerCount(p)}: ${JSON.stringify(data(p).locker)} full=${worn(p).full}`);
    }
    case 'poselog':
      poseLog.on = args[0] !== 'off';
      swingLog.on = args[0] === 'swing';
      return log(`pose log ${poseLog.on ? 'on' : 'off'}`);
    case 'vdebug':
      vdebug.on = args[0] !== 'off';
      bdebug.on = vdebug.on;
      cdebug.on = vdebug.on;
      return log(`villain move log ${vdebug.on ? 'on' : 'off'}`);
    case 'villain': {
      // villain <id>: spawn a saga 5 villain (with its entrance) at the nearest site arena, or in front of you
      if (!p) return;
      const type = 'spidey:' + (args[0] ?? 'doc_ock');
      if (!VILLAIN_IDS.includes(type)) return log(`no villain ${type}`);
      const near = allSites().find((x) => V.dist(siteArena(x), p.location) < 80);
      const at = near ? siteArena(near) : V.add(p.location, V.mul(p.getViewDirection(), 8));
      spawnVillainFor(p, type, at, near ? near.k : 'here');
      return log(`spawned ${type}`);
    }
    case 'complete_all':
      if (p) {
        completeAll(p);
        resetCooldowns(p);
      }
      return log('all sagas complete');
    case 'crime':
      if (p) log(`crime started: ${startCrime(p, args.join(' ') || undefined)} ${JSON.stringify(activeCrime(p) ? { ...activeCrime(p), crooks: activeCrime(p)?.crooks.length } : null)}`);
      return;
    case 'use': {
      // use an ability by key: use webs|strike|gadgets|sense|symbiote|power [sneak]
      if (!p) return;
      const a = ABILITIES.find((x) => x.key === args[0]);
      if (!a) return log(`no ability ${args[0]}`);
      const id = a.variant(data(p));
      lastUse.delete(p.id + id);
      handleUse(p, new ItemStack(id, 1));
      return log(`used ${a.key} (${id})`);
    }
    case 'gadget':
      if (p) {
        selectGadget(p, args[0] ?? 'bomb');
        log(`gadget ${selectedGadget(data(p)).id}`);
      }
      return;
    case 'sym':
      if (p) {
        data(p).symPower = args[0] ?? 'lash';
        save(p);
        log(`symbiote power ${selectedSym(data(p)).id}`);
      }
      return;
    case 'aim':
      if (p) {
        const t = aimTarget(p, Number(args[0] ?? 28));
        log(`aim target: ${t ? `${t.typeId} at ${JSON.stringify(V.floor(t.location))}` : 'none'}`);
      }
      return;
    case 'focusheal':
      if (p) {
        state(p).focus = Number(args[0] ?? 100);
        const h = p.getComponent('minecraft:health');
        const before = h?.currentValue;
        focusHeal(p);
        log(`focus heal: hp ${before} -> ${h?.currentValue}, focus now ${state(p).focus}`);
      }
      return;
    case 'cdreset':
      if (p) resetCooldowns(p);
      return log('cooldowns reset');
    case 'kit':
      if (p) {
        const a = ammo(p);
        log(`ammo ${a.cur}/${a.max} gadget=${selectedGadget(data(p)).id} cd=${JSON.stringify(cooldown(p, 'g:' + selectedGadget(data(p)).id))} shield=${JSON.stringify(shieldState(p))} crime=${JSON.stringify(activeCrime(p))}`);
      }
      return;
    case 'xp':
      if (p) addXp(p, Number(args[0] ?? 100), 'debug');
      return log(`level ${p ? data(p).hero.level : '?'} points ${p ? data(p).hero.points : '?'}`);
    case 'cine':
      if (p && args[0] === 'bite') biteScene(p, () => log('bite scene done'));
      if (p && args[0] === 'bond') bondSymbiote(p);
      if (p && args[0] === 'victory') {
        const f = p.getViewDirection();
        const core = { x: p.location.x + f.x * 6, y: p.location.y + 2, z: p.location.z + f.z * 6 };
        victoryScene(p, core, { x: core.x + f.x * 80, y: core.y + 60, z: core.z + f.z * 80 }, () => log('victory scene done'));
      }
      if (p && args[0] === 'farewell') {
        spawnAllies(p, p.location);
        system.runTimeout(() => valid(p) && echoFarewell(p, () => {
          removeAllies(p.dimension, p.location);
          log('farewell scene done');
        }), 10);
      }
      if (p && args[0] === 'status') return log(`in cinematic: ${inCinematic(p)}`);
      return log(`cine ${args[0]}`);
    case 'press':
      // simulate pressing/holding use with web shooters: press | hold | let
      if (p) {
        const it = new ItemStack('spidey:ab_swing', 1);
        if (args[0] === 'let') webRelease(p);
        else webPress(p, it, args[0] === 'hold' ? 'start' : 'use');
        log(`swinging=${!!state(p).swing} held=${state(p).swing?.held} anchor=${JSON.stringify(state(p).swing?.anchor)}`);
      }
      return;
    case 'btn':
      // simulate a button press: btn jump|sneak [press|release]
      if (p) {
        buttonInput(p, args[0] === 'sneak' ? InputButton.Sneak : InputButton.Jump,
          args[1] === 'release' ? ButtonState.Released : ButtonState.Pressed);
        const s = state(p);
        log(`after btn ${args[0]}: glide=${s.glide} slam=${s.slam} airborne=${s.airborne}`);
      }
      return;
    case 'state':
      if (p) {
        const s = state(p);
        const sw = s.swing;
        const f1 = (n: number) => n.toFixed(1);
        const sws = sw ? ` pivot=(${f1(sw.anchor.x)},${f1(sw.anchor.y)},${f1(sw.anchor.z)}) len=${f1(sw.len)} engaged=${sw.engaged} sky=${sw.sky}` : '';
        log(`swing=${!!sw}${sws} zip=${!!s.zip} crawl=${s.crawl} glide=${s.glide} focus=${s.focus} v=${JSON.stringify(p.getVelocity())}`);
      }
      return;
    case 'suit':
      if (p) giveSuit(p, (args[0] ?? 'bnd') as SuitId);
      return log('suit given');
    case 'wear':
      if (p) forceWear(p, (args[0] ?? 'black') as SuitId);
      return log(`wearing ${args[0] ?? 'black'}`);
    case 'strip':
      if (p) log(`took off ${stripSuit(p, (args[0] ?? 'black') as SuitId, true)} pieces`);
      return;
    case 'bondpct':
      if (p) {
        const d = data(p);
        if (args[0]) {
          d.corruption = Number(args[0]);
          save(p);
        }
        log(`bond=${d.corruption.toFixed(1)} symActive=${symActive(p, d)} darkness=${!!p.getEffect('darkness')} ` +
          `symItem=${(() => { const inv = p.getComponent('minecraft:inventory')?.container; if (!inv) return false; for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === 'spidey:ab_symbiote') return true; return false; })()}`);
      }
      return;
    case 'riders': {
      // every effect near the player: where it sits in the player's frame, how it is turned, what it rides
      if (!p) return;
      const yaw = p.getRotation().y;
      const yr = yaw * Math.PI / 180;
      const list = p.dimension.getEntities({ location: p.location, maxDistance: 6, families: ['spidey_fx'] })
        .concat(p.dimension.getEntities({ location: p.location, maxDistance: 6, families: ['aura'] }));
      for (const e of list) {
        const dx = e.location.x - p.location.x;
        const dz = e.location.z - p.location.z;
        const right = -(dx * Math.cos(yr) + dz * Math.sin(yr));
        const fwd = -dx * Math.sin(yr) + dz * Math.cos(yr);
        const on = e.getComponent('minecraft:riding')?.entityRidingOn;
        log(`${e.typeId} right=${right.toFixed(2)} up=${(e.location.y - p.location.y).toFixed(2)} fwd=${fwd.toFixed(2)} ` +
          `yaw=${e.getRotation().y.toFixed(0)} (player ${yaw.toFixed(0)}) on=${on?.typeId ?? 'none'}`);
      }
      if (!list.length) log('no effects near the player');
      return;
    }
    case 'saga':
      if (p) {
        startSaga(p, Number(args[0] ?? 1));
        const d = data(p);
        if (args[1]) {
          d.obj = Number(args[1]);
          save(p);
        }
      }
      return log(`saga ${args[0]}`);
    case 'obj':
      // the saga step you're on: obj
      if (p) {
        const d = data(p);
        const o = currentObjective(d);
        log(`saga=${d.saga} obj=${d.obj} prog=${d.prog}/${o?.goal ?? '-'} ${o?.text ?? '(none)'} bonded=${d.bonded} done=${d.done.join(',')}`);
      }
      return;
    case 'unbond':
      // the symbiote slips off without a bell (tests the saga keeping itself possible)
      if (p) {
        const d = data(p);
        d.bonded = false;
        save(p);
        stripSuit(p, 'black', false);
      }
      return log('unbonded');
    case 'enter':
      if (p) enterCity(p);
      return log('enter city');
    case 'exit':
      if (p) exitCity(p);
      return log('exit city');
    case 'swing':
      if (p) {
        const it = new ItemStack('spidey:ab_swing', 1);
        useWebTool(p, it);
        log(`swinging=${!!state(p).swing} anchor=${JSON.stringify(state(p).swing?.anchor)}`);
      }
      return;
    case 'release':
      if (p) release(p, true);
      return;
    case 'data':
      if (p) log(JSON.stringify(data(p)));
      return;
    case 'flush':
      if (p) flush(p);
      return log('flushed');
    case 'bond':
      if (p) bondSymbiote(p);
      return log('bonded');
    case 'hormone':
      if (p) drinkHormone(p);
      return log('hormone');
    case 'where':
      if (p) log(`${p.dimension.id} ${JSON.stringify(p.location)} inCity=${inCity(p)} origin=${JSON.stringify(ORIGIN)}`);
      return;
    default:
      log(`unknown command ${cmd}`);
  }
}

console.warn(`[spidey] Spider-Man: Incursion v${ADDON_VERSION} scripts loaded`);
void psound;
