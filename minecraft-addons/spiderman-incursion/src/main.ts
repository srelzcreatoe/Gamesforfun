import {
  ButtonState, Entity, InputButton, ItemStack, Player, ScriptEventSource, system, Vector3, world,
} from '@minecraft/server';
import { abilityOf, ABILITIES, ABILITY_ITEMS, ensureAbilities } from './abilities';
import { onBossDeath, onBossHurt, forgetBrain, tickBosses } from './bosses';
import { progress } from './bus';
import { abort as abortCinematic, biteScene, inCinematic, restoreIfStuck, skip as skipCinematic, victoryScene } from './cinema';
import { dropBuffs } from './buffs';
import { dropCombat, killXp, onMeleeHit, strikePress } from './combat';
import { activeCrime, dropCrime, startCrime, tickCrimes } from './crimes';
import { dropHud, tickHud } from './hud';
import {
  absorbHit, onKitDeath, ammo, cooldown, dropKit, focusHeal, resetCooldowns, selectedGadget, selectedSym, selectGadget, shieldState,
  tickKit, useGadget, useSuitPower, useSymbiote, webShotAbility,
} from './kit';
import { sweepProps } from './lines';
import { forgetEffects } from './effects';
import { dropMusic, noteSwing, tickMusic } from './music';
import { dropPose } from './pose';
import { addXp, spend } from './stats';
import { data, flush, forget, save, StatKey, wdata, wsave } from './data';
import {
  buildCity, enterCity, ensureCityEntities, exitCity, inCity, onCityDeath, removeFog, tickCityPlayer, tickRifts,
  toWorld, ORIGIN,
} from './incursion';
import {
  bondSymbiote, drinkHormone, drinkSuppressant, grantPowers, onBellRung, tickMutation,
} from './mutation';
import {
  aimTarget, dropState, NOT_TARGETS, onButton, onPlayerHurt, onWebBallHit, release, sensePulse, setVelocity, state, tickPowers,
  useWebTool, WEB_TOOLS, webPress, webRelease,
} from './powers';
import { checkState, completeAll, randomThugNight, spawnVenomFor, startSaga, tickMeteors } from './story';
import { giveSuit, SuitId, worn } from './suits';
import { openHome, openWheel } from './ui';
import { actionbar, effect, particle, players, psound, safe, sound, tell, title, V, valid } from './util';

const NOT_ENEMIES = NOT_TARGETS;
const HOSTILE_EXTRA = new Set(['minecraft:slime', 'minecraft:magma_cube', 'minecraft:ghast', 'minecraft:phantom', 'minecraft:shulker']);

// ------------------------------------------------------------------ item use
const lastUse = new Map<string, number>();

/** Shown in chat when you join: if you don't see it, the world is running an older copy of the add-on. */
export const ADDON_VERSION = '2.0.1';

const HUD_ITEMS = [...new Set([...WEB_TOOLS, ...ABILITY_ITEMS])];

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

world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
  const p = ev.player;
  if (ev.target.typeId === 'spidey:altered_spider' && ev.beforeItemStack?.typeId === 'minecraft:glass_bottle') {
    const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
    const it = inv?.getItem(p.selectedSlotIndex);
    if (!inv || it?.typeId !== 'minecraft:glass_bottle') return;
    if (it.amount > 1) {
      it.amount--;
      inv.setItem(p.selectedSlotIndex, it);
      const left = inv.addItem(new ItemStack('spidey:altered_spider_jar', 1));
      if (left) p.dimension.spawnItem(left, p.location);
    } else {
      inv.setItem(p.selectedSlotIndex, new ItemStack('spidey:altered_spider_jar', 1));
    }
    particle(p.dimension, 'spidey:glitch', ev.target.location);
    safe(() => ev.target.remove());
    actionbar(p, '§fYou trapped the §cAltered Spider§f in a jar. Use it to... let it bite you?');
  }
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
world.afterEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  const src = ev.damageSource;
  const attacker = src.damagingEntity;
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
    if (absorbHit(p, ev.damage, src.cause)) return;
    onPlayerHurt(p, src.cause, ev.damage, attacker);
    return;
  }
  if (safe(() => e.matches({ families: ['spidey_boss'] }), false) || e.typeId === 'spidey:venom') onBossHurt(e, attacker);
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
  if (type === 'minecraft:player') onKitDeath(safe(() => dead.id) ?? '');
  if (dim) {
    if (type === 'spidey:venom' || type === 'spidey:wolverine' || type === 'spidey:deadpool') onBossDeath(type, where, dim);
    if (type === 'spidey:venom') {
      for (const p of safe(() => dim.getPlayers({ location: where, maxDistance: 64 }), []) ?? []) progress(p, 'venom_dead');
    }
  }
  if (dim?.id === 'minecraft:the_end') onCityDeath(type, where);
  const p = killer(ev.damageSource);
  if (!p) return;
  const d = data(p);
  const hostile = type.startsWith('spidey:') ? !NOT_ENEMIES.has(type) :
    (safe(() => dead.matches({ families: ['monster'] }), false) || HOSTILE_EXTRA.has(type));
  if (!hostile) return;
  d.stats.kills++;
  save(p);
  const boss = type === 'spidey:venom' || type === 'spidey:wolverine' || type === 'spidey:deadpool' || type === 'spidey:incursion_core';
  killXp(p, dead, safe(() => dead.getComponent('minecraft:health')?.effectiveMax) ?? 20, boss);
  progress(p, 'kill');
  if (type === 'spidey:thug') progress(p, 'thug');
  const w = worn(p);
  if (w.full === 'black' || d.bonded) {
    progress(p, 'kill_black');
    d.corruption = Math.min(100, d.corruption + 2);
  }
  if (w.full === 'multiverse') effect(p, 'regeneration', 60, 1);
});

// the projectile may already be gone when these fire: only read what the event itself carries
world.afterEvents.projectileHitEntity.subscribe((ev) => {
  if (safe(() => ev.projectile.typeId) !== 'spidey:web_ball') return;
  const hit = safe(() => ev.getEntityHit().entity);
  onWebBallHit(safe(() => ev.projectile.id) ?? '', ev.source, ev.dimension, hit, ev.location);
});

world.afterEvents.projectileHitBlock.subscribe((ev) => {
  if (safe(() => ev.projectile.typeId) !== 'spidey:web_ball') return;
  onWebBallHit(safe(() => ev.projectile.id) ?? '', ev.source, ev.dimension, undefined, ev.location);
});

// ------------------------------------------------------------------ players
world.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  restoreIfStuck(p);
  if (!inCity(p)) removeFog(p);
  const d = data(p);
  if (ev.initialSpawn && !d.welcomed) {
    d.welcomed = true;
    save(p);
    system.runTimeout(() => {
      if (!valid(p)) return;
      ensureAbilities(p);
      title(p, '§c§lSPIDER-MAN', `§6§lINCURSION§r §7v${ADDON_VERSION} · unofficial fan add-on`, 90);
      tell(p, '§fWelcome! The §cSpider Wheel§f in your hotbar is your menu: start the sagas, or pick ' +
        '§eQuick Start§f to get your powers and every ability right away.');
    }, 60);
  }
  if (ev.initialSpawn) {
    system.runTimeout(() => {
      if (!valid(p)) return;
      ensureAbilities(p, false);
      sweepProps(p.dimension, p.location);
      p.sendMessage(`§c§lSpider-Man: Incursion §r§ev${ADDON_VERSION}§a loaded.§7 Abilities: hotbar slots 1-7 · menu: Spider Wheel (slot 9).`);
    }, 40);
  } else {
    system.runTimeout(() => valid(p) && ensureAbilities(p, false), 5);
  }
});

world.beforeEvents.playerLeave.subscribe((ev) => {
  const id = ev.player.id;
  system.run(() => {
    abortCinematic(id);
    dropState(id);
    dropPose(id);
    dropCombat(id);
    dropKit(id);
    dropBuffs(id);
    dropHud(id);
    dropCrime(id);
    dropMusic(id);
    forgetEffects(id);
    forget(id);
  });
});

// ------------------------------------------------------------------ main loop
system.runInterval(() => {
  const t = system.currentTick;
  for (const p of players()) {
    try {
      tickPowers(p);
      tickKit(p);
      if (state(p).swing) noteSwing(p);
      tickCityPlayer(p);
      if (t % 20 === 0) tickMutation(p);
      if (t % 40 === 0) {
        checkState(p);
        music(p);
        ensureAbilities(p);
      }
      if (t % 4 === 0) tickHud(p);
      if (t % 20 === 0) tickCrimes(p);
    } catch (e) {
      console.warn(`[spidey] player tick: ${e}`);
    }
  }
  if (t % 2 === 0) tickBosses();
  if (t % 5 === 0) tickRifts();
  tickMeteors();
  if (t % 1200 === 0) randomThugNight();
}, 1);

function music(p: Player) {
  const d = data(p);
  const near = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 48, families: ['spidey_boss'] }), []) ?? [];
  const venom = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 48, type: 'spidey:venom' }), []) ?? [];
  const boss = [...near, ...venom].some((e) => e.typeId !== 'spidey:incursion_core' ||
    safe(() => e.getProperty('spidey:shield')) === false);
  tickMusic(p, { boss, city: inCity(p), symbiote: d.bonded || worn(p).full === 'black', saga: d.saga });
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
    case 'city': {
      const t0 = Date.now();
      buildCity(() => log(`city ready after ${Date.now() - t0} ms`));
      log('city build requested');
      return;
    }
    case 'cityreset': {
      const w = wdata();
      w.cityBuilt = false;
      w.cityVersion = 0;
      wsave();
      log('city flagged for rebuild');
      return;
    }
    case 'citycheck': {
      const end = world.getDimension('the_end');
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
        'spidey:incursion_planet', 'spidey:echo_fragment', 'spidey:meteor'];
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
      for (const s of ['homemade', 'classic', 'bnd', 'black', 'multiverse']) for (const k of ['mask', 'chest', 'legs', 'boots']) ids.push(`${s}_${k}`);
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
      if (p) ensureAbilities(p, true);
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
    case 'complete_all':
      if (p) {
        completeAll(p);
        resetCooldowns(p);
      }
      return log('all sagas complete');
    case 'crime':
      if (p) log(`crime started: ${startCrime(p)}`);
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
